import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import {
  contrastRatio,
  findNearestColorToken,
  parseColor,
  resolveColorToHex,
  suggestAccessibleForeground,
} from "./color.js";
import { extractComponentsFromFiles } from "./extractors/components.js";
import { extractTokensFromCssFiles, extractTokensFromUrl } from "./extractors/css.js";
import { extractTokensFromTailwindConfig } from "./extractors/tailwind.js";
import { computeTokenHash } from "./lockfile.js";
import type {
  ComponentContract,
  ContrastResult,
  DesignToken,
  FixChange,
  FixOptions,
  FixResult,
  Lockfile,
  ScanOptions,
  ScanResult,
  TokenLockConfig,
  Violation,
} from "./types.js";

export const CONFIG_FILENAME = "tokenlock.config.json";

const DEFAULT_EXCLUDES = [
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "coverage",
  ".turbo",
  "out",
];

const SOURCE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".css", ".scss"]);
const JSX_EXTENSIONS = new Set([".tsx", ".jsx", ".ts", ".js"]);
const COMPONENT_EXTENSIONS = new Set([".tsx", ".jsx", ".ts"]);

const STANDARD_JSX_PROPS = new Set([
  "key",
  "ref",
  "className",
  "style",
  "id",
  "children",
  "role",
  "tabIndex",
  "title",
  "slot",
  "hidden",
  "draggable",
  "dir",
  "lang",
  "dangerouslySetInnerHTML",
  "suppressHydrationWarning",
  "suppressContentEditableWarning",
]);

export function levenshtein(a: string, b: string): number {
  const al = a.length;
  const bl = b.length;
  if (al === 0) return bl;
  if (bl === 0) return al;

  const dp: number[] = Array.from({ length: bl + 1 }, (_, i) => i);
  for (let i = 1; i <= al; i++) {
    let prev = dp[0] ?? 0;
    dp[0] = i;
    for (let j = 1; j <= bl; j++) {
      const temp = dp[j] ?? 0;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const del = temp + 1;
      const ins = (dp[j - 1] ?? 0) + 1;
      const sub = prev + cost;
      dp[j] = Math.min(del, ins, sub);
      prev = temp;
    }
  }
  return dp[bl] ?? Math.max(al, bl);
}

function normalizeSlash(p: string): string {
  return p.replace(/\\/g, "/");
}

function matchesGlob(filePath: string, pattern: string): boolean {
  const normPath = normalizeSlash(filePath);
  const normPat = normalizeSlash(pattern);
  if (normPath === normPat) return true;
  if (normPath.startsWith(`${normPat.replace(/\/+$/, "")}/`)) return true;

  let re = "^";
  let i = 0;
  while (i < normPat.length) {
    const ch = normPat[i];
    if (ch === "*" && normPat[i + 1] === "*") {
      if (normPat[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 3;
      } else {
        re += ".*";
        i += 2;
      }
      continue;
    }
    if (ch === "*") {
      re += "[^/]*";
      i += 1;
      continue;
    }
    if (ch === "?") {
      re += "[^/]";
      i += 1;
      continue;
    }
    if (ch && /[.+^${}()|[\]\\]/.test(ch)) {
      re += `\\${ch}`;
    } else if (ch) {
      re += ch;
    }
    i += 1;
  }
  re += "$";
  return new RegExp(re).test(normPath);
}

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p);
    return true;
  } catch {
    return false;
  }
}

async function walkFiles(
  rootDir: string,
  currentDir: string,
  excludeDirs: Set<string>,
  out: Array<{ absolutePath: string; relativePath: string }>,
): Promise<void> {
  let entries;
  try {
    entries = await readdir(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (excludeDirs.has(entry.name)) continue;
      await walkFiles(rootDir, path.join(currentDir, entry.name), excludeDirs, out);
      continue;
    }
    if (!entry.isFile()) continue;
    const abs = path.join(currentDir, entry.name);
    const rel = normalizeSlash(path.relative(rootDir, abs));
    out.push({ absolutePath: abs, relativePath: rel });
  }
}

export function createDefaultConfig(): TokenLockConfig {
  return {
    include: ["src/**/*", "app/**/*", "components/**/*", "pages/**/*"],
    exclude: ["node_modules/**", "dist/**", "build/**", ".next/**", "**/*.test.*", "**/*.spec.*"],
    tokenFiles: [],
    componentDirs: [],
    allowRawColorsIn: [],
    rules: {
      rawColor: "error",
      arbitraryValue: "warn",
      fabricatedVar: "error",
      unknownProp: "error",
      invalidPropValue: "error",
      contrast: "warn",
    },
    minContrastAA: 4.5,
    maxDeltaE: 12,
  };
}

/**
 * Loads `tokenlock.config.json` from `dir` (if present) and merges auto-detected
 * token files and component directories.
 */
export async function loadConfig(dir: string): Promise<TokenLockConfig> {
  const defaults = createDefaultConfig();
  const configPath = path.join(dir, CONFIG_FILENAME);
  let userConfig: Partial<TokenLockConfig> = {};

  if (await exists(configPath)) {
    const raw = await readFile(configPath, "utf8");
    userConfig = JSON.parse(raw) as Partial<TokenLockConfig>;
  }

  const merged: TokenLockConfig = {
    include: userConfig.include ?? defaults.include,
    exclude: userConfig.exclude ?? defaults.exclude,
    tokenFiles: userConfig.tokenFiles ? [...userConfig.tokenFiles] : [],
    componentDirs: userConfig.componentDirs ? [...userConfig.componentDirs] : [],
    allowRawColorsIn: userConfig.allowRawColorsIn ? [...userConfig.allowRawColorsIn] : [],
    rules: {
      ...defaults.rules,
      ...(userConfig.rules ?? {}),
    },
    minContrastAA: userConfig.minContrastAA ?? defaults.minContrastAA,
    maxDeltaE: userConfig.maxDeltaE ?? defaults.maxDeltaE,
    ...(userConfig.url ? { url: userConfig.url } : {}),
    ...(userConfig.registry ? { registry: userConfig.registry } : {}),
    ...(userConfig.quality ? { quality: userConfig.quality } : {}),
  };

  if (merged.tokenFiles.length === 0) {
    const candidates = [
      "src/app/globals.css",
      "app/globals.css",
      "src/styles/globals.css",
      "src/styles/tokens.css",
      "styles/globals.css",
      "styles/tokens.css",
      "src/index.css",
      "globals.css",
      "tokens.css",
      "tailwind.config.ts",
      "tailwind.config.js",
      "tailwind.config.mjs",
      "tailwind.config.cjs",
    ];
    for (const rel of candidates) {
      if (await exists(path.join(dir, rel))) {
        merged.tokenFiles.push(rel);
      }
    }
  }

  if (merged.componentDirs.length === 0) {
    const candidates = ["src/components", "components", "app/components", "src/ui"];
    for (const rel of candidates) {
      if (await exists(path.join(dir, rel))) {
        merged.componentDirs.push(rel);
      }
    }
  }

  return merged;
}

function getEffectiveTokensForTheme(tokens: DesignToken[], theme: string): DesignToken[] {
  const byName = new Map<string, DesignToken>();
  for (const t of tokens) {
    if (t.theme === "default") byName.set(t.name, t);
  }
  if (theme !== "default") {
    for (const t of tokens) {
      if (t.theme === theme) byName.set(t.name, t);
    }
  }
  return [...byName.values()];
}

const BG_NAMES = [
  "--bg-canvas",
  "--bg-surface",
  "--bg-elevated",
  "--background",
  "--surface",
  "--card",
  "--popover",
];

const FG_NAMES = [
  "--text-primary",
  "--text-secondary",
  "--text-muted",
  "--ink",
  "--foreground",
  "--card-foreground",
  "--muted-foreground",
];

const ACCENT_PAIRS: Array<[string, string]> = [
  ["--accent-primary", "--accent-ink"],
  ["--primary", "--primary-foreground"],
  ["--color-primary", "--accent-ink"],
  ["--color-primary", "--primary-foreground"],
];

/**
 * Evaluates WCAG 2.1 contrast across semantic background/foreground token pairs per theme.
 */
export function checkContrastPairs(
  tokens: DesignToken[],
  minContrastAA = 4.5,
): ContrastResult[] {
  const themes = [...new Set(tokens.map((t) => t.theme).filter((t) => t !== "theme"))];
  if (themes.length === 0) themes.push("default");

  const results: ContrastResult[] = [];
  const seen = new Set<string>();

  for (const theme of themes) {
    const effective = getEffectiveTokensForTheme(tokens, theme);
    const byName = new Map<string, DesignToken>();
    for (const t of effective) byName.set(t.name, t);

    const evaluate = (bgName: string, fgName: string): void => {
      const bgTok = byName.get(bgName);
      const fgTok = byName.get(fgName);
      if (!bgTok || !fgTok) return;
      const key = `${theme}::${bgName}::${fgName}`;
      if (seen.has(key)) return;
      seen.add(key);

      const bgHex = resolveColorToHex(bgTok.resolvedValue ?? bgTok.value);
      const fgHex = resolveColorToHex(fgTok.resolvedValue ?? fgTok.value);
      if (!bgHex || !fgHex) return;

      const bgRgb = parseColor(bgHex);
      const fgRgb = parseColor(fgHex);
      if (!bgRgb || !fgRgb) return;

      const rawRatio = contrastRatio(fgRgb, bgRgb);
      const ratio = Math.round(rawRatio * 100) / 100;
      const aaNormal = ratio >= minContrastAA;
      const aaLarge = ratio >= 3.0;
      const aaaNormal = ratio >= 7.0;
      const aaaLarge = ratio >= 4.5;

      const result: ContrastResult = {
        theme,
        fgToken: fgName,
        fgValue: fgHex,
        bgToken: bgName,
        bgValue: bgHex,
        ratio,
        aaNormal,
        aaLarge,
        aaaNormal,
        aaaLarge,
      };

      if (!aaNormal) {
        const candidatePool = effective.filter(
          (t) =>
            t.category === "color" &&
            (t.name.includes("text") ||
              t.name.includes("ink") ||
              t.name.includes("foreground") ||
              t.name === fgName),
        );
        const suggested = suggestAccessibleForeground(
          fgHex,
          bgHex,
          minContrastAA,
          candidatePool.length > 0 ? candidatePool : effective,
        );
        if (suggested && suggested !== fgName) {
          result.suggestedFg = suggested;
        }
      }

      results.push(result);
    };

    for (const bgName of BG_NAMES) {
      for (const fgName of FG_NAMES) {
        evaluate(bgName, fgName);
      }
    }

    for (const [bgName, fgName] of ACCENT_PAIRS) {
      evaluate(bgName, fgName);
    }
  }

  return results;
}

/**
 * Checks contrast for a single foreground/background token name or raw color string.
 */
export function checkContrast(
  foreground: string,
  background: string,
  tokens: DesignToken[],
  minContrastAA = 4.5,
  theme = "default",
): ContrastResult | null {
  const effective = getEffectiveTokensForTheme(tokens, theme);
  const byName = new Map<string, DesignToken>();
  for (const t of effective) byName.set(t.name, t);

  const resolveInput = (input: string): { label: string; hex: string } | null => {
    const trimmed = input.trim();
    const tok = byName.get(trimmed) ?? byName.get(trimmed.startsWith("--") ? trimmed : `--${trimmed}`);
    if (tok) {
      const hex = resolveColorToHex(tok.resolvedValue ?? tok.value);
      if (hex) return { label: tok.name, hex };
    }
    const hex = resolveColorToHex(trimmed);
    if (hex) return { label: trimmed, hex };
    return null;
  };

  const fg = resolveInput(foreground);
  const bg = resolveInput(background);
  if (!fg || !bg) return null;

  const fgRgb = parseColor(fg.hex);
  const bgRgb = parseColor(bg.hex);
  if (!fgRgb || !bgRgb) return null;

  const ratio = Math.round(contrastRatio(fgRgb, bgRgb) * 100) / 100;
  const aaNormal = ratio >= minContrastAA;

  const result: ContrastResult = {
    theme,
    fgToken: fg.label,
    fgValue: fg.hex,
    bgToken: bg.label,
    bgValue: bg.hex,
    ratio,
    aaNormal,
    aaLarge: ratio >= 3.0,
    aaaNormal: ratio >= 7.0,
    aaaLarge: ratio >= 4.5,
  };

  if (!aaNormal) {
    const suggested = suggestAccessibleForeground(fg.hex, bg.hex, minContrastAA, effective);
    if (suggested) result.suggestedFg = suggested;
  }

  return result;
}

function getLineAndCol(text: string, index: number): { line: number; column: number } {
  let line = 1;
  let lastNl = -1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === "\n") {
      line += 1;
      lastNl = i;
    }
  }
  return { line, column: index - lastNl };
}

function getSnippetLine(lines: string[], lineNum: number): string {
  return (lines[lineNum - 1] ?? "").trim().slice(0, 140);
}

/**
 * Masks comments in JS/TS/JSX/CSS while preserving string lengths and newlines
 * so line/column offsets stay identical to the original source.
 */
function maskComments(code: string, isCss: boolean): string {
  let out = "";
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  while (i < code.length) {
    const ch = code[i];
    const next = code[i + 1];

    if (inSingle || inDouble || inTemplate) {
      out += ch;
      if (ch === "\\" && next !== undefined) {
        out += next;
        i += 2;
        continue;
      }
      if (inSingle && ch === "'") inSingle = false;
      else if (inDouble && ch === '"') inDouble = false;
      else if (inTemplate && ch === "`") inTemplate = false;
      i += 1;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      out += ch;
      i += 1;
      continue;
    }
    if (!isCss && ch === "`") {
      inTemplate = true;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < code.length) {
        const c = code[i];
        const n = code[i + 1];
        if (c === "*" && n === "/") {
          out += "  ";
          i += 2;
          break;
        }
        out += c === "\n" ? "\n" : " ";
        i += 1;
      }
      continue;
    }

    if (!isCss && ch === "/" && next === "/") {
      while (i < code.length && code[i] !== "\n") {
        out += " ";
        i += 1;
      }
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

function buildTailwindColorUtilityMap(tokens: DesignToken[]): Map<string, string> {
  // Maps underlying semantic token name (e.g. "--bg-canvas") -> Tailwind slug ("canvas")
  const aliasMap = new Map<string, string>();
  for (const t of tokens) {
    if (t.name.startsWith("--color-")) {
      const slug = t.name.slice("--color-".length);
      aliasMap.set(t.name, slug);
      const refMatch = /^var\(\s*(--[a-zA-Z0-9_-]+)\s*\)$/.exec(t.value.trim());
      if (refMatch && refMatch[1]) {
        aliasMap.set(refMatch[1], slug);
      }
    }
  }
  return aliasMap;
}

function parsePx(raw: string): number | null {
  const m = /^(\d+(?:\.\d+)?)px$/i.exec(raw.trim());
  if (!m || !m[1]) return null;
  return Number.parseFloat(m[1]);
}

function suggestTailwindScaleReplacement(
  prefix: string,
  bracketValue: string,
  tokens: DesignToken[],
): string | undefined {
  const px = parsePx(bracketValue);
  if (px === null) return undefined;

  if (prefix.startsWith("rounded")) {
    let best: { name: string; diff: number } | null = null;
    for (const t of tokens) {
      if (t.category !== "radius") continue;
      const tPx = parsePx(t.resolvedValue ?? t.value);
      if (tPx === null) continue;
      const diff = Math.abs(tPx - px);
      const slug = t.name.replace(/^--radius-/, "");
      if (!best || diff < best.diff) {
        best = { name: `${prefix}-${slug}`, diff };
      }
    }
    if (best && best.diff <= 4) return best.name;
    return undefined;
  }

  if (
    prefix === "p" ||
    prefix === "px" ||
    prefix === "py" ||
    prefix === "pt" ||
    prefix === "pr" ||
    prefix === "pb" ||
    prefix === "pl" ||
    prefix === "m" ||
    prefix === "mx" ||
    prefix === "my" ||
    prefix === "mt" ||
    prefix === "mr" ||
    prefix === "mb" ||
    prefix === "ml" ||
    prefix === "gap" ||
    prefix === "gap-x" ||
    prefix === "gap-y"
  ) {
    // Tailwind standard 4px scale step.
    const step = Math.round(px / 4);
    if (step >= 0 && step <= 16) {
      return `${prefix}-${step}`;
    }
  }

  if (prefix === "text") {
    const scale: Array<[string, number]> = [
      ["text-xs", 12],
      ["text-sm", 14],
      ["text-base", 16],
      ["text-lg", 18],
      ["text-xl", 20],
    ];
    let best: { name: string; diff: number } | null = null;
    for (const [name, size] of scale) {
      const diff = Math.abs(size - px);
      if (!best || diff < best.diff) {
        best = { name, diff };
      }
    }
    if (best) return best.name;
  }

  return undefined;
}

function findClosestName(target: string, candidates: string[]): { name: string; distance: number } | null {
  let best: { name: string; distance: number } | null = null;
  const lower = target.toLowerCase();
  for (const cand of candidates) {
    let dist = levenshtein(lower, cand.toLowerCase());
    // Reward substring / prefix relationships (e.g. isLoading -> loading).
    if (lower.includes(cand.toLowerCase()) || cand.toLowerCase().includes(lower)) {
      dist = Math.min(dist, Math.abs(lower.length - cand.length));
    }
    if (!best || dist < best.distance) {
      best = { name: cand, distance: dist };
    }
  }
  return best;
}

function isUrlOrIdHash(source: string, index: number): boolean {
  const before = source.slice(Math.max(0, index - 24), index);
  if (/https?:\/\/[^\s"'`)]*$/i.test(before)) return true;
  if (/url\(\s*['"]?$/i.test(before)) return true;
  if (/(?:href|xlink:href|src|htmlFor|for)\s*=\s*['"]$/i.test(before)) return true;
  return false;
}

const TW_COLOR_ARBITRARY_RE =
  /\b(bg|text|border|border-[trblxy]|ring|fill|stroke|outline|from|via|to|placeholder|decoration|accent|caret|divide)-\[\s*(#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?|oklch)\([^\]\r\n]+\))\s*\]/g;

const RAW_COLOR_RE =
  /(?<![a-zA-Z0-9_&-])(#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?|oklch)\([^()\r\n]+\))(?![a-zA-Z0-9_-])/g;

const TW_ARBITRARY_VALUE_RE =
  /\b(p|px|py|pt|pr|pb|pl|m|mx|my|mt|mr|mb|ml|gap|gap-x|gap-y|space-x|space-y|w|h|min-w|max-w|min-h|max-h|text|leading|tracking|rounded|rounded-[trbl]{1,2}|border|shadow|top|right|bottom|left|inset|z)-\[([^\]\r\n]+)\]/g;

const CSS_VAR_REF_RE = /var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,[^)]*)?\)/g;

function getScriptKindForFile(filename: string): ts.ScriptKind {
  if (filename.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (filename.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (filename.endsWith(".js") || filename.endsWith(".mjs") || filename.endsWith(".cjs")) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function scanCodeContent(
  code: string,
  relFile: string,
  tokens: DesignToken[],
  components: ComponentContract[],
  config: TokenLockConfig,
): Violation[] {
  const violations: Violation[] = [];
  const isCss = relFile.endsWith(".css") || relFile.endsWith(".scss");
  const masked = maskComments(code, isCss);
  const lines = code.split(/\r?\n/);
  const colorSlugMap = buildTailwindColorUtilityMap(tokens);
  const knownVars = new Set(tokens.map((t) => t.name));
  const knownVarList = [...knownVars];
  const colorTokens = tokens.filter((t) => t.category === "color");

  const allowRawColors = config.allowRawColorsIn.some((pat) => matchesGlob(relFile, pat));
  const coveredRanges: Array<[number, number]> = [];

  const isCovered = (start: number, end: number): boolean =>
    coveredRanges.some(([s, e]) => start >= s && end <= e);

  // 1. Tailwind arbitrary color classes: bg-[#0f1114], text-[#5c6570], border-[#2d343d]
  if (!isCss && !allowRawColors && config.rules.rawColor !== "off") {
    TW_COLOR_ARBITRARY_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TW_COLOR_ARBITRARY_RE.exec(masked)) !== null) {
      const full = m[0];
      const prefix = m[1] ?? "bg";
      const colorVal = m[2] ?? "";
      const start = m.index;
      const end = start + full.length;
      if (!parseColor(colorVal)) continue;

      coveredRanges.push([start, end]);
      const { line, column } = getLineAndCol(code, start);
      const nearest = findNearestColorToken(colorVal, colorTokens, "default");

      let replacement: string | undefined;
      let suggestion: string | undefined;
      let autoFixable = false;
      let deltaE: number | undefined;

      if (nearest) {
        deltaE = nearest.deltaE;
        const slug = colorSlugMap.get(nearest.token.name);
        if (slug) {
          replacement = `${prefix}-${slug}`;
        } else {
          replacement = `${prefix}-[var(${nearest.token.name})]`;
        }
        suggestion = `Use ${nearest.token.name} (${nearest.hex}, dE=${nearest.deltaE.toFixed(2)})`;
        autoFixable = nearest.exact || nearest.deltaE <= config.maxDeltaE;
      }

      const violation: Violation = {
        rule: "raw-color",
        severity: config.rules.rawColor,
        file: relFile,
        line,
        column,
        message: nearest
          ? `Raw color ${colorVal} in ${full} is ${nearest.exact ? "an exact match for" : `close to (dE=${nearest.deltaE.toFixed(2)})`} ${nearest.token.name}`
          : `Raw color ${colorVal} in ${full} bypasses locked color tokens`,
        found: full,
        snippet: getSnippetLine(lines, line),
        autoFixable,
      };
      if (suggestion) violation.suggestion = suggestion;
      if (replacement) violation.replacement = replacement;
      if (deltaE !== undefined) violation.deltaE = deltaE;
      violations.push(violation);
    }
  }

  // 2. Standalone raw colors: #171a1e, rgb(...), hsl(...), oklch(...)
  if (!allowRawColors && config.rules.rawColor !== "off") {
    RAW_COLOR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = RAW_COLOR_RE.exec(masked)) !== null) {
      const found = m[1];
      if (!found) continue;
      const start = m.index;
      const end = start + found.length;
      if (isCovered(start, end)) continue;
      if (isUrlOrIdHash(masked, start)) continue;
      if (found.startsWith("#") && ![4, 5, 7, 9].includes(found.length)) continue;
      if (!parseColor(found)) continue;

      const { line, column } = getLineAndCol(code, start);
      const nearest = findNearestColorToken(found, colorTokens, "default");

      const violation: Violation = {
        rule: "raw-color",
        severity: config.rules.rawColor,
        file: relFile,
        line,
        column,
        message: nearest
          ? `Raw color ${found} is ${nearest.exact ? "an exact match for" : `near (dE=${nearest.deltaE.toFixed(2)})`} locked token ${nearest.token.name}`
          : `Raw color ${found} is not a locked design token`,
        found,
        snippet: getSnippetLine(lines, line),
        autoFixable: false,
      };

      if (nearest) {
        violation.deltaE = nearest.deltaE;
        violation.replacement = `var(${nearest.token.name})`;
        violation.suggestion = `Replace with var(${nearest.token.name}) (${nearest.hex})`;
        violation.autoFixable = nearest.exact || nearest.deltaE <= config.maxDeltaE;
      }

      violations.push(violation);
    }
  }

  // 3. Tailwind arbitrary bracket values (excluding color brackets already flagged above)
  if (!isCss && config.rules.arbitraryValue !== "off") {
    TW_ARBITRARY_VALUE_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = TW_ARBITRARY_VALUE_RE.exec(masked)) !== null) {
      const full = m[0];
      const prefix = m[1] ?? "";
      const bracketVal = (m[2] ?? "").trim();
      const start = m.index;
      const end = start + full.length;
      if (isCovered(start, end)) continue;
      // Skip arbitrary colors handled by rule 1 or var() references.
      if (parseColor(bracketVal) !== null || bracketVal.startsWith("var(")) continue;

      const { line, column } = getLineAndCol(code, start);
      const replacement = suggestTailwindScaleReplacement(prefix, bracketVal, tokens);

      const violation: Violation = {
        rule: "arbitrary-value",
        severity: config.rules.arbitraryValue,
        file: relFile,
        line,
        column,
        message: `Arbitrary Tailwind value ${full} bypasses the locked scale`,
        found: full,
        snippet: getSnippetLine(lines, line),
        autoFixable: false,
      };
      if (replacement) {
        violation.replacement = replacement;
        violation.suggestion = `Replace with locked utility ${replacement}`;
      }
      violations.push(violation);
    }
  }

  // 4. Fabricated CSS custom properties: var(--does-not-exist)
  if (config.rules.fabricatedVar !== "off") {
    CSS_VAR_REF_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = CSS_VAR_REF_RE.exec(masked)) !== null) {
      const varName = m[1];
      if (!varName) continue;
      if (varName.startsWith("--tw-")) continue;
      if (knownVars.has(varName)) continue;

      const { line, column } = getLineAndCol(code, m.index);
      const closest = findClosestName(varName, knownVarList);
      const goodSuggestion = closest && closest.distance <= 5 ? closest.name : undefined;

      const violation: Violation = {
        rule: "fabricated-var",
        severity: config.rules.fabricatedVar,
        file: relFile,
        line,
        column,
        message: `Undefined CSS variable ${varName} is absent from locked tokens`,
        found: varName,
        snippet: getSnippetLine(lines, line),
        autoFixable: false,
      };
      if (goodSuggestion) {
        violation.replacement = goodSuggestion;
        violation.suggestion = `Did you mean ${goodSuggestion}?`;
      }
      violations.push(violation);
    }
  }

  // 5. Component prop contracts (unknown-prop & invalid-prop-value) via TS AST
  const ext = path.extname(relFile).toLowerCase();
  if (
    !isCss &&
    JSX_EXTENSIONS.has(ext) &&
    components.length > 0 &&
    (config.rules.unknownProp !== "off" || config.rules.invalidPropValue !== "off")
  ) {
    const contractMap = new Map<string, ComponentContract>();
    for (const c of components) contractMap.set(c.name, c);

    const sourceFile = ts.createSourceFile(
      relFile,
      code,
      ts.ScriptTarget.Latest,
      true,
      getScriptKindForFile(relFile),
    );

    const checkElement = (
      tagName: ts.JsxTagNameExpression,
      attributes: ts.JsxAttributes,
    ): void => {
      const compName = tagName.getText(sourceFile);
      const contract = contractMap.get(compName);
      if (!contract || contract.props.length === 0) return;

      const propMap = new Map(contract.props.map((p) => [p.name, p]));
      const propNames = contract.props.map((p) => p.name);

      for (const attr of attributes.properties) {
        if (!ts.isJsxAttribute(attr)) continue;
        const propName = attr.name.getText(sourceFile);
        if (
          STANDARD_JSX_PROPS.has(propName) ||
          propName.startsWith("aria-") ||
          propName.startsWith("data-")
        ) {
          continue;
        }

        const spec = propMap.get(propName);
        if (!spec) {
          if (config.rules.unknownProp === "off") continue;
          const pos = attr.name.getStart(sourceFile);
          const { line, character } = sourceFile.getLineAndCharacterOfPosition(pos);
          const closest = findClosestName(propName, propNames);
          const isClose = closest !== null && closest.distance <= 3;

          const violation: Violation = {
            rule: "unknown-prop",
            severity: config.rules.unknownProp,
            file: relFile,
            line: line + 1,
            column: character + 1,
            message: isClose
              ? `Unknown prop "${propName}" on <${compName}>. Did you mean "${closest.name}"?`
              : `Unknown prop "${propName}" on <${compName}>. Allowed: ${propNames.join(", ")}`,
            found: propName,
            snippet: getSnippetLine(lines, line + 1),
            autoFixable: isClose,
          };
          if (isClose && closest) {
            violation.replacement = closest.name;
            violation.suggestion = `Replace prop "${propName}" with "${closest.name}"`;
          }
          violations.push(violation);
          continue;
        }

        // Check closed string union prop values
        if (
          config.rules.invalidPropValue !== "off" &&
          spec.values &&
          spec.values.length > 0 &&
          attr.initializer
        ) {
          let literalValue: string | null = null;
          let valueNode: ts.Node = attr.initializer;

          if (ts.isStringLiteral(attr.initializer)) {
            literalValue = attr.initializer.text;
          } else if (
            ts.isJsxExpression(attr.initializer) &&
            attr.initializer.expression &&
            ts.isStringLiteral(attr.initializer.expression)
          ) {
            literalValue = attr.initializer.expression.text;
            valueNode = attr.initializer.expression;
          }

          if (literalValue !== null && !spec.values.includes(literalValue)) {
            const pos = valueNode.getStart(sourceFile);
            const { line, character } = sourceFile.getLineAndCharacterOfPosition(pos);
            const closest = findClosestName(literalValue, spec.values);

            const violation: Violation = {
              rule: "invalid-prop-value",
              severity: config.rules.invalidPropValue,
              file: relFile,
              line: line + 1,
              column: character + 1,
              message: `Invalid value "${literalValue}" for <${compName} ${propName}>. Allowed: ${spec.values.join(" | ")}`,
              found: `"${literalValue}"`,
              snippet: getSnippetLine(lines, line + 1),
              autoFixable: false,
            };
            if (closest) {
              violation.suggestion = `Use "${closest.name}" (valid: ${spec.values.join(", ")})`;
              violation.replacement = `"${closest.name}"`;
            }
            violations.push(violation);
          }
        }
      }
    };

    const visit = (node: ts.Node): void => {
      if (ts.isJsxOpeningElement(node)) {
        checkElement(node.tagName, node.attributes);
      } else if (ts.isJsxSelfClosingElement(node)) {
        checkElement(node.tagName, node.attributes);
      }
      ts.forEachChild(node, visit);
    };

    visit(sourceFile);
  }

  return violations;
}

/**
 * Validates an arbitrary TSX, JSX, TS, JS, or CSS snippet against a lockfile.
 */
export function validateSnippet(
  code: string,
  filename = "snippet.tsx",
  lockfile: Pick<Lockfile, "tokens" | "components">,
  configOverrides?: Partial<TokenLockConfig>,
): Violation[] {
  const base = createDefaultConfig();
  const config: TokenLockConfig = {
    ...base,
    ...(configOverrides ?? {}),
    rules: {
      ...base.rules,
      ...(configOverrides?.rules ?? {}),
    },
  };
  return scanCodeContent(code, filename, lockfile.tokens, lockfile.components, config);
}

function computeDriftScore(errors: number, warnings: number): number {
  const penalty = errors * 4 + warnings * 1.5;
  return Math.max(0, Math.min(100, Math.round(100 - penalty)));
}

/**
 * Scans a project directory for design tokens, component contracts, contrast failures,
 * and drift violations.
 */
export async function scanProject(dir: string, options: ScanOptions = {}): Promise<ScanResult> {
  const absDir = path.resolve(dir);
  const loaded = await loadConfig(absDir);
  const config: TokenLockConfig = {
    ...loaded,
    ...(options.config ?? {}),
    rules: {
      ...loaded.rules,
      ...(options.config?.rules ?? {}),
    },
  };

  const allFiles: Array<{ absolutePath: string; relativePath: string }> = [];
  await walkFiles(absDir, absDir, new Set(DEFAULT_EXCLUDES), allFiles);

  // Extract tokens from URL or local token files
  let tokens: DesignToken[] = [];
  const targetUrl = options.url ?? config.url;
  if (targetUrl) {
    tokens = await extractTokensFromUrl(targetUrl);
  } else {
    const cssFiles: Array<{ absolutePath: string; relativePath: string }> = [];
    const twFiles: Array<{ absolutePath: string; relativePath: string }> = [];

    for (const rel of config.tokenFiles) {
      const abs = path.join(absDir, rel);
      if (!(await exists(abs))) continue;
      if (rel.endsWith(".css") || rel.endsWith(".scss")) {
        cssFiles.push({ absolutePath: abs, relativePath: normalizeSlash(rel) });
      } else if (/tailwind\.config\.[cm]?[jt]s$/.test(rel)) {
        twFiles.push({ absolutePath: abs, relativePath: normalizeSlash(rel) });
      }
    }

    if (cssFiles.length > 0) {
      tokens.push(...(await extractTokensFromCssFiles(cssFiles)));
    }
    for (const tw of twFiles) {
      tokens.push(...(await extractTokensFromTailwindConfig(tw.absolutePath, tw.relativePath)));
    }
  }

  // Extract component contracts
  const componentFiles = allFiles.filter((f) => {
    const ext = path.extname(f.relativePath).toLowerCase();
    if (!COMPONENT_EXTENSIONS.has(ext)) return false;
    return config.componentDirs.some((d) => matchesGlob(f.relativePath, d));
  });
  const components = await extractComponentsFromFiles(componentFiles);

  const themes = [...new Set(tokens.map((t) => t.theme))].sort();
  const hash = computeTokenHash(tokens, components, themes);

  // Use lockfile tokens/components for scanning rules when provided
  const activeTokens = options.lockfile ? options.lockfile.tokens : tokens;
  const activeComponents = options.lockfile ? options.lockfile.components : components;

  const tokenFileSet = new Set(config.tokenFiles.map(normalizeSlash));
  const scannableFiles = allFiles.filter((f) => {
    const ext = path.extname(f.relativePath).toLowerCase();
    if (!SOURCE_EXTENSIONS.has(ext)) return false;
    if (tokenFileSet.has(f.relativePath)) return false;
    if (config.exclude.some((pat) => matchesGlob(f.relativePath, pat))) return false;
    if (config.include.length > 0) {
      return config.include.some((pat) => matchesGlob(f.relativePath, pat));
    }
    return true;
  });

  const violations: Violation[] = [];
  for (const file of scannableFiles) {
    const content = await readFile(file.absolutePath, "utf8");
    const fileViolations = scanCodeContent(
      content,
      file.relativePath,
      activeTokens,
      activeComponents,
      config,
    );
    violations.push(...fileViolations);
  }

  // Contrast audit
  const contrast = checkContrastPairs(activeTokens, config.minContrastAA);
  const contrastFailures = contrast.filter((c) => !c.aaNormal);

  if (config.rules.contrast !== "off") {
    for (const c of contrastFailures) {
      const fgTok = activeTokens.find((t) => t.theme === c.theme && t.name === c.fgToken) ??
        activeTokens.find((t) => t.name === c.fgToken);
      violations.push({
        rule: "contrast",
        severity: config.rules.contrast,
        file: fgTok?.source ?? "tokens",
        line: fgTok?.line ?? 1,
        column: 1,
        message: `Contrast ${c.ratio.toFixed(2)}:1 (< ${config.minContrastAA}:1) for ${c.fgToken} (${c.fgValue}) on ${c.bgToken} (${c.bgValue}) [${c.theme}]`,
        found: `${c.fgToken} on ${c.bgToken}`,
        ...(c.suggestedFg
          ? { suggestion: `Use ${c.suggestedFg} for WCAG AA compliance`, replacement: c.suggestedFg }
          : {}),
        autoFixable: false,
      });
    }
  }

  violations.sort((a, b) => {
    const f = a.file.localeCompare(b.file);
    if (f !== 0) return f;
    if (a.line !== b.line) return a.line - b.line;
    return a.column - b.column;
  });

  const errors = violations.filter((v) => v.severity === "error").length;
  const warnings = violations.filter((v) => v.severity === "warn").length;
  const autoFixable = violations.filter((v) => v.autoFixable && v.replacement !== undefined).length;
  const driftScore = computeDriftScore(errors, warnings);

  return {
    dir: absDir,
    config,
    hash,
    themes,
    tokens,
    components,
    violations,
    contrast,
    summary: {
      errors,
      warnings,
      totalViolations: violations.length,
      autoFixable,
      filesScanned: scannableFiles.length,
      contrastFailures: contrastFailures.length,
      driftScore,
    },
  };
}

/**
 * Applies safe deterministic replacements for `autoFixable` violations.
 */
export async function applyAutoFixes(
  dir: string,
  options: FixOptions = {},
): Promise<FixResult> {
  const absDir = path.resolve(dir);
  const scan = await scanProject(absDir, {
    config: options.config,
    lockfile: options.lockfile,
  });

  const byFile = new Map<string, Violation[]>();
  for (const v of scan.violations) {
    if (!v.autoFixable || !v.replacement) continue;
    const list = byFile.get(v.file) ?? [];
    list.push(v);
    byFile.set(v.file, list);
  }

  const changes: FixChange[] = [];
  let filesModified = 0;

  for (const [relFile, list] of byFile) {
    const absFile = path.join(absDir, relFile);
    const original = await readFile(absFile, "utf8");
    const eol = original.includes("\r\n") ? "\r\n" : "\n";
    const lines = original.split(eol);

    // Sort descending by line and column so earlier replacements do not shift offsets.
    const sorted = [...list].sort((a, b) => {
      if (a.line !== b.line) return b.line - a.line;
      return b.column - a.column;
    });

    let fileChanged = false;
    for (const v of sorted) {
      const lineIdx = v.line - 1;
      const lineStr = lines[lineIdx];
      if (lineStr === undefined || !v.replacement) continue;

      const colIdx = Math.max(0, v.column - 1);
      const slice = lineStr.slice(colIdx, colIdx + v.found.length);
      if (slice === v.found) {
        lines[lineIdx] =
          lineStr.slice(0, colIdx) + v.replacement + lineStr.slice(colIdx + v.found.length);
        fileChanged = true;
        changes.push({
          file: relFile,
          line: v.line,
          from: v.found,
          to: v.replacement,
          rule: v.rule,
        });
      }
    }

    if (fileChanged) {
      filesModified += 1;
      if (!options.dryRun) {
        await writeFile(absFile, lines.join(eol), "utf8");
      }
    }
  }

  changes.sort((a, b) => {
    const f = a.file.localeCompare(b.file);
    if (f !== 0) return f;
    return a.line - b.line;
  });

  return {
    filesModified,
    replacements: changes.length,
    changes,
  };
}
