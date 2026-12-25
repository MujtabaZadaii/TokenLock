import { readFile } from "node:fs/promises";
import { parseColor } from "../color.js";
import type { DesignToken, TokenCategory } from "../types.js";

/**
 * Replaces CSS comments with spaces while preserving newline positions
 * so declaration line numbers remain accurate.
 */
export function stripCssComments(css: string): string {
  let out = "";
  let i = 0;
  let inSingle = false;
  let inDouble = false;

  while (i < css.length) {
    const ch = css[i];
    const next = css[i + 1];

    if (inSingle) {
      out += ch;
      if (ch === "\\" && next !== undefined) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }

    if (inDouble) {
      out += ch;
      if (ch === "\\" && next !== undefined) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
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

    if (ch === "/" && next === "*") {
      out += "  ";
      i += 2;
      while (i < css.length) {
        const c = css[i];
        const n = css[i + 1];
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

    out += ch;
    i += 1;
  }

  return out;
}

export function classifyTokenCategory(name: string, value: string): TokenCategory {
  const n = name.toLowerCase();
  const v = value.trim().toLowerCase();

  if (
    n.includes("color") ||
    n.includes("-bg") ||
    n.startsWith("--bg-") ||
    n.includes("-text-") ||
    n.startsWith("--text-") ||
    n.includes("ink") ||
    n.includes("accent") ||
    n.includes("surface") ||
    n.includes("canvas") ||
    n.includes("foreground") ||
    n.includes("background") ||
    n.includes("muted") ||
    n.includes("primary") ||
    n.includes("secondary") ||
    n.includes("danger") ||
    n.includes("destructive") ||
    n.includes("warning") ||
    n.includes("warn") ||
    n.includes("success") ||
    n.includes("status-") ||
    n.includes("border-subtle") ||
    n.includes("border-strong") ||
    n.startsWith("--border") ||
    n.includes("ring") ||
    parseColor(v) !== null
  ) {
    return "color";
  }

  if (n.includes("radius") || n.includes("rounded")) {
    return "radius";
  }

  if (n.includes("space") || n.includes("spacing") || n.includes("gap") || n.includes("pad")) {
    return "spacing";
  }

  if (n.includes("font") || n.includes("leading") || n.includes("tracking") || n.includes("type-")) {
    return "font";
  }

  if (n.includes("shadow") || n.includes("elevation")) {
    return "shadow";
  }

  return "other";
}

function inferUtility(name: string, theme: string, category: TokenCategory): string | undefined {
  if (theme === "theme") {
    if (name.startsWith("--color-")) {
      const slug = name.slice("--color-".length);
      return `bg-${slug} / text-${slug}`;
    }
    if (name.startsWith("--radius-")) {
      const slug = name.slice("--radius-".length);
      return `rounded-${slug}`;
    }
    if (name.startsWith("--font-")) {
      const slug = name.slice("--font-".length);
      return `font-${slug}`;
    }
    if (name.startsWith("--spacing-")) {
      const slug = name.slice("--spacing-".length);
      return `p-${slug} / gap-${slug}`;
    }
    if (name.startsWith("--shadow-")) {
      const slug = name.slice("--shadow-".length);
      return `shadow-${slug}`;
    }
  }

  if (category === "color" && name.startsWith("--color-")) {
    const slug = name.slice("--color-".length);
    return `bg-${slug} / text-${slug}`;
  }

  if (category === "radius" && name.startsWith("--radius-")) {
    return `rounded-${name.slice("--radius-".length)}`;
  }

  if (category === "spacing" && name.startsWith("--space-")) {
    return `p-${name.slice("--space-".length)} / gap-${name.slice("--space-".length)}`;
  }

  return undefined;
}

function parseThemeSelector(selector: string, mediaContext?: string): string | null {
  const s = selector.trim().replace(/\s+/g, " ");
  if (s.length === 0) return null;

  if (/^@theme(\s+(inline|static))?$/i.test(s)) {
    return "theme";
  }

  const dataThemeMatch = /\[data-theme\s*=\s*["']?([a-zA-Z0-9_-]+)["']?\]/i.exec(s);
  if (dataThemeMatch && dataThemeMatch[1]) {
    return dataThemeMatch[1].toLowerCase();
  }

  if (/(^|[\s,:])\.dark($|[\s,.:])/.test(s)) {
    return "dark";
  }

  if (/(^|[\s,:])\.light($|[\s,.:])/.test(s)) {
    return "light";
  }

  if (
    s === ":root" ||
    s === ":host" ||
    s === "html" ||
    /^:root\s*,/.test(s) ||
    /,\s*:root$/.test(s)
  ) {
    if (mediaContext && /prefers-color-scheme\s*:\s*dark/i.test(mediaContext)) {
      return "dark";
    }
    if (mediaContext && /prefers-color-scheme\s*:\s*light/i.test(mediaContext)) {
      return "light";
    }
    return "default";
  }

  return null;
}

function lineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i++) {
    if (source[i] === "\n") line += 1;
  }
  return line;
}

interface RawBlock {
  selector: string;
  body: string;
  bodyStart: number;
  mediaContext?: string;
}

function collectCssBlocks(css: string, offset = 0, mediaContext?: string): RawBlock[] {
  const blocks: RawBlock[] = [];
  let i = 0;
  let selectorStart = 0;

  while (i < css.length) {
    const ch = css[i];
    if (ch === "{") {
      const selector = css.slice(selectorStart, i).trim();
      const bodyStart = i + 1;
      let depth = 1;
      let j = bodyStart;
      while (j < css.length && depth > 0) {
        const c = css[j];
        if (c === "{") depth += 1;
        else if (c === "}") depth -= 1;
        j += 1;
      }
      const body = css.slice(bodyStart, Math.max(bodyStart, j - 1));

      if (/^@media\b/i.test(selector) || /^@supports\b/i.test(selector) || /^@layer\b/i.test(selector)) {
        const nextMedia = /^@media\b/i.test(selector) ? selector : mediaContext;
        blocks.push(...collectCssBlocks(body, offset + bodyStart, nextMedia));
      } else {
        blocks.push({
          selector,
          body,
          bodyStart: offset + bodyStart,
          mediaContext,
        });
      }

      i = j;
      selectorStart = j;
      continue;
    }

    if (ch === ";" && !css.slice(selectorStart, i).includes("{")) {
      // Skip top-level statements like @import / @charset.
      selectorStart = i + 1;
    }

    i += 1;
  }

  return blocks;
}

const VAR_FUNC_RE = /var\(\s*(--[a-zA-Z0-9_-]+)\s*(?:,\s*([^()]+))?\)/;

/**
 * Resolves `var(--ref)` chains across theme scopes with cycle detection.
 */
export function resolveTokenReferences(tokens: DesignToken[]): DesignToken[] {
  const byTheme = new Map<string, Map<string, string>>();
  const globalMap = new Map<string, string>();

  for (const token of tokens) {
    let map = byTheme.get(token.theme);
    if (!map) {
      map = new Map<string, string>();
      byTheme.set(token.theme, map);
    }
    map.set(token.name, token.value);
    if (token.theme === "default" || !globalMap.has(token.name)) {
      globalMap.set(token.name, token.value);
    }
  }

  const lookup = (name: string, theme: string): string | undefined => {
    const sameTheme = byTheme.get(theme)?.get(name);
    if (sameTheme !== undefined) return sameTheme;
    const defaultTheme = byTheme.get("default")?.get(name);
    if (defaultTheme !== undefined) return defaultTheme;
    return globalMap.get(name);
  };

  const resolveValue = (value: string, theme: string, visited: Set<string>): string => {
    let current = value.trim();
    for (let step = 0; step < 12; step++) {
      const match = VAR_FUNC_RE.exec(current);
      if (!match || !match[1]) break;
      const refName = match[1];
      const fallback = match[2]?.trim();

      if (visited.has(refName)) {
        return current;
      }

      const target = lookup(refName, theme);
      if (target === undefined) {
        if (fallback !== undefined) {
          visited.add(refName);
          current = current.replace(match[0], fallback);
          continue;
        }
        break;
      }

      visited.add(refName);
      current = current.replace(match[0], target);
    }
    return current;
  };

  return tokens.map((token) => {
    const resolved = token.value.includes("var(")
      ? resolveValue(token.value, token.theme, new Set([token.name]))
      : token.value;

    const category =
      token.category === "other" ? classifyTokenCategory(token.name, resolved) : token.category;
    const utility = token.utility ?? inferUtility(token.name, token.theme, category);

    const out: DesignToken = {
      ...token,
      category,
    };
    if (resolved !== token.value) {
      out.resolvedValue = resolved;
    } else if (token.resolvedValue !== undefined) {
      out.resolvedValue = token.resolvedValue;
    }
    if (utility !== undefined) {
      out.utility = utility;
    }
    return out;
  });
}

const DECL_RE = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;}]+?)\s*(?:;|$)/g;

/**
 * Extracts CSS custom properties from a single CSS string.
 */
export function extractTokensFromCssText(css: string, source: string): DesignToken[] {
  const clean = stripCssComments(css);
  const blocks = collectCssBlocks(clean);
  const tokens: DesignToken[] = [];

  for (const block of blocks) {
    const theme = parseThemeSelector(block.selector, block.mediaContext);
    if (!theme) continue;

    DECL_RE.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = DECL_RE.exec(block.body)) !== null) {
      const name = match[1];
      const rawValue = match[2];
      if (!name || !rawValue) continue;
      // Ignore Tailwind internal runtime variables.
      if (name.startsWith("--tw-")) continue;

      const value = rawValue.replace(/\s*!important\s*$/i, "").replace(/\s+/g, " ").trim();
      if (value.length === 0) continue;

      const line = lineNumberAt(clean, block.bodyStart + match.index);
      const category = classifyTokenCategory(name, value);
      const utility = inferUtility(name, theme, category);

      const token: DesignToken = {
        name,
        value,
        theme,
        category,
        source,
        line,
      };
      if (utility !== undefined) {
        token.utility = utility;
      }
      tokens.push(token);
    }
  }

  return resolveTokenReferences(tokens);
}

/**
 * Extracts and cross-resolves tokens from multiple CSS files.
 */
export async function extractTokensFromCssFiles(
  files: Array<{ absolutePath: string; relativePath: string }>,
): Promise<DesignToken[]> {
  const raw: DesignToken[] = [];
  for (const file of files) {
    const content = await readFile(file.absolutePath, "utf8");
    const extracted = extractTokensFromCssText(content, file.relativePath);
    raw.push(...extracted);
  }
  return resolveTokenReferences(raw);
}

const STYLE_TAG_RE = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
const LINK_TAG_RE = /<link\b([^>]*?)>/gi;
const ATTR_RE = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;

function parseHtmlAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  ATTR_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ATTR_RE.exec(raw)) !== null) {
    const key = match[1]?.toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    if (key) attrs[key] = val;
  }
  return attrs;
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "user-agent": "TokenLock/0.1 (+https://github.com/tokenlock)",
        accept: "text/html,text/css;q=0.9,*/*;q=0.1",
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText} fetching ${url}`);
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches an HTML page (or direct CSS URL), extracts inline `<style>` blocks
 * and same-origin `<link rel="stylesheet">` stylesheets, and parses custom properties.
 */
export async function extractTokensFromUrl(
  targetUrl: string,
  timeoutMs = 10_000,
): Promise<DesignToken[]> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    throw new Error(`Invalid URL: ${targetUrl}`);
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new Error(`Unsupported URL protocol: ${parsedUrl.protocol}`);
  }

  const res = await fetchWithTimeout(parsedUrl.href, timeoutMs);
  const contentType = (res.headers.get("content-type") ?? "").toLowerCase();
  const body = await res.text();

  if (contentType.includes("text/css") || parsedUrl.pathname.endsWith(".css")) {
    return extractTokensFromCssText(body, parsedUrl.href);
  }

  const tokens: DesignToken[] = [];

  // Inline <style> blocks
  STYLE_TAG_RE.lastIndex = 0;
  let styleIdx = 0;
  let styleMatch: RegExpExecArray | null;
  while ((styleMatch = STYLE_TAG_RE.exec(body)) !== null) {
    styleIdx += 1;
    const css = styleMatch[1] ?? "";
    tokens.push(...extractTokensFromCssText(css, `${parsedUrl.href}#style-${styleIdx}`));
  }

  // Same-origin <link rel="stylesheet">
  const stylesheetUrls = new Set<string>();
  LINK_TAG_RE.lastIndex = 0;
  let linkMatch: RegExpExecArray | null;
  while ((linkMatch = LINK_TAG_RE.exec(body)) !== null) {
    const attrs = parseHtmlAttributes(linkMatch[1] ?? "");
    const rel = (attrs["rel"] ?? "").toLowerCase();
    const href = attrs["href"];
    if (!href || !rel.split(/\s+/).includes("stylesheet")) continue;

    try {
      const resolved = new URL(href, parsedUrl.href);
      if (resolved.origin === parsedUrl.origin) {
        stylesheetUrls.add(resolved.href);
      }
    } catch {
      // Ignore malformed stylesheet URLs.
    }
  }

  for (const sheetUrl of stylesheetUrls) {
    try {
      const sheetRes = await fetchWithTimeout(sheetUrl, timeoutMs);
      const css = await sheetRes.text();
      tokens.push(...extractTokensFromCssText(css, sheetUrl));
    } catch {
      // Skip individual unreachable stylesheet without failing the entire extraction.
    }
  }

  return resolveTokenReferences(tokens);
}
