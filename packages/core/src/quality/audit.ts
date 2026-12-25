import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { loadConfig } from "../scanner.js";
import type {
  QualityAuditResult,
  QualityFinding,
  QualityRuleId,
  QualityRuleSeverity,
  QualitySummary,
  TokenLockConfig,
} from "../types.js";

const DEFAULT_EXCLUDES = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "coverage",
  ".turbo",
  "out",
]);

const UI_EXTENSIONS = new Set([".tsx", ".jsx"]);

const DEFAULT_RULE_SEVERITIES: Record<QualityRuleId, QualityRuleSeverity> = {
  "unstyled-raw-control": "warn",
  "missing-focus-visible": "warn",
  "missing-disabled-state": "info",
  "missing-loading-state": "warn",
  "missing-empty-state": "warn",
  "missing-error-state": "info",
  "inline-layout-hack": "warn",
  "missing-aria-label": "warn",
  "missing-dark-mode-token": "info",
};

const RAW_CONTROLS = new Set(["button", "input", "select", "textarea", "table"]);
const INTERACTIVE_TAGS = new Set(["button", "a", "input", "select", "textarea"]);
const LAYOUT_STYLE_PROPS = new Set([
  "display",
  "gridTemplateColumns",
  "flexDirection",
  "gap",
  "margin",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "fontSize",
  "borderRadius",
  "boxShadow",
]);

const HARDCODED_NEUTRAL_CLASS_RE =
  /\b(?:bg-white|text-white|bg-black|text-black|border-white|border-black|(?:bg|text|border)-(?:gray|neutral|zinc|slate)-(?:50|100|200|300|400|500|600|700|800|900|950))\b/;

const LOADING_IDENTIFIERS = new Set(["isLoading", "loading", "isPending", "isFetching"]);
const LOADING_UI_RE =
  /\b(?:aria-busy|animate-pulse|animate-spin|Skeleton|Loader|Spinner|Loading)\b|loading\s*=/;
const EMPTY_GUARD_RE =
  /\.length\s*===?\s*0|!\s*[a-zA-Z0-9_?.]+\.length\b|===?\s*0\b|\bempty\b|EmptyState|no\s+results|no\s+data|nothing|no\s+matching/i;
const ERROR_UI_RE =
  /role\s*=\s*["'{]\s*alert|aria-live|aria-invalid|ErrorState|ErrorCard|danger|destructive|status\.danger|status-danger|text-red-|border-red-/i;

function normalizeSlash(p: string): string {
  return p.replace(/\\/g, "/");
}

function getScriptKind(filename: string): ts.ScriptKind {
  if (filename.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (filename.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (filename.endsWith(".js") || filename.endsWith(".mjs") || filename.endsWith(".cjs")) {
    return ts.ScriptKind.JS;
  }
  return ts.ScriptKind.TS;
}

function matchesSimpleGlob(filePath: string, pattern: string): boolean {
  const normPath = normalizeSlash(filePath);
  const normPat = normalizeSlash(pattern);
  if (normPath === normPat) return true;
  if (normPath.startsWith(`${normPat.replace(/\/+$/, "")}/`)) return true;

  let re = "^";
  for (let i = 0; i < normPat.length; i++) {
    const ch = normPat[i];
    if (ch === "*" && normPat[i + 1] === "*") {
      if (normPat[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
      continue;
    }
    if (ch === "*") {
      re += "[^/]*";
      continue;
    }
    if (ch === "?") {
      re += "[^/]";
      continue;
    }
    if (ch && /[.+^${}()|[\]\\]/.test(ch)) re += `\\${ch}`;
    else if (ch) re += ch;
  }
  re += "$";
  return new RegExp(re).test(normPath);
}

function hasLightAndDarkThemes(themes?: string[]): boolean {
  if (!themes || themes.length < 2) return false;
  const set = new Set(themes.map((t) => t.toLowerCase()));
  const hasDark = [...set].some((t) => t.includes("dark"));
  const hasLightOrDefault = [...set].some(
    (t) => t.includes("light") || t === "default" || t === "root" || t === ":root",
  );
  return hasDark && hasLightOrDefault;
}

function extractClassNameInfo(attributes: ts.JsxAttributes): {
  attr: ts.JsxAttribute | null;
  text: string | null;
  isEmpty: boolean;
} {
  for (const prop of attributes.properties) {
    if (!ts.isJsxAttribute(prop)) continue;
    if (prop.name.getText() !== "className") continue;
    if (!prop.initializer) return { attr: prop, text: "", isEmpty: true };
    if (ts.isStringLiteral(prop.initializer)) {
      const val = prop.initializer.text;
      return { attr: prop, text: val, isEmpty: val.trim().length === 0 };
    }
    if (ts.isJsxExpression(prop.initializer) && prop.initializer.expression) {
      const expr = prop.initializer.expression;
      if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
        const val = expr.text;
        return { attr: prop, text: val, isEmpty: val.trim().length === 0 };
      }
      return { attr: prop, text: expr.getText(), isEmpty: false };
    }
    return { attr: prop, text: "", isEmpty: true };
  }
  return { attr: null, text: null, isEmpty: true };
}

function hasJsxAttribute(attributes: ts.JsxAttributes, name: string): boolean {
  return attributes.properties.some(
    (prop) => ts.isJsxAttribute(prop) && prop.name.getText() === name,
  );
}

function getLineSnippet(lines: string[], lineNum: number): string {
  return (lines[lineNum - 1] ?? "").trim().slice(0, 140);
}

function isInComponentsUiDir(filename: string): boolean {
  const norm = normalizeSlash(filename).toLowerCase();
  return norm.includes("components/ui/") || norm.startsWith("ui/");
}

function hasIconOnlyButtonChildren(element: ts.JsxElement): boolean {
  const meaningful = element.children.filter((child) => {
    if (ts.isJsxText(child)) return child.getText().trim().length > 0;
    return true;
  });
  if (meaningful.length === 0) return true;
  return meaningful.every((child) => {
    if (ts.isJsxText(child)) return false;
    if (ts.isJsxExpression(child)) {
      // Dynamic content like {label}, {children}, or text expressions is not considered icon-only.
      return false;
    }
    return ts.isJsxSelfClosingElement(child) || ts.isJsxElement(child);
  });
}

function containsJsx(node: ts.Node): boolean {
  let found = false;
  const walk = (n: ts.Node): void => {
    if (found) return;
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) {
      found = true;
      return;
    }
    ts.forEachChild(n, walk);
  };
  walk(node);
  return found;
}

function getJsxTextBundle(node: ts.Node, sourceFile: ts.SourceFile): string {
  const parts: string[] = [];
  const walk = (n: ts.Node): void => {
    if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n) || ts.isJsxFragment(n)) {
      parts.push(n.getText(sourceFile));
      return;
    }
    ts.forEachChild(n, walk);
  };
  walk(node);
  return parts.join("\n");
}

function isOptionOrColumnMap(call: ts.CallExpression, sourceFile: ts.SourceFile): boolean {
  if (ts.isPropertyAccessExpression(call.expression)) {
    const targetText = call.expression.expression.getText(sourceFile);
    const targetName = targetText.toLowerCase();
    if (targetName.endsWith("columns") || targetName.endsWith("options")) {
      return true;
    }
    if (/^Array\.from\s*\(\s*\{\s*length\s*:/i.test(targetText)) {
      return true;
    }
  }
  const bodyText = call.arguments[0]?.getText(sourceFile) ?? "";
  if (/<option\b|<th\b/i.test(bodyText)) return true;
  return false;
}

/**
 * Runs 9 modern UI craft and accessibility quality rules over a single TSX/JSX source file.
 */
export function auditComponentQuality(
  code: string,
  filename: string,
  options?: {
    themes?: string[];
    rules?: Partial<Record<QualityRuleId, QualityRuleSeverity>>;
  },
): QualityFinding[] {
  const findings: QualityFinding[] = [];
  const relFile = normalizeSlash(filename);
  const lines = code.split(/\r?\n/);
  const checkDarkMode = hasLightAndDarkThemes(options?.themes);
  const skipRawControl = isInComponentsUiDir(relFile);

  const severityFor = (rule: QualityRuleId): QualityRuleSeverity =>
    options?.rules?.[rule] ?? DEFAULT_RULE_SEVERITIES[rule];

  const sourceFile = ts.createSourceFile(
    relFile,
    code,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(relFile),
  );

  const pushFinding = (
    rule: QualityRuleId,
    node: ts.Node,
    message: string,
    found: string,
    suggestion: string,
  ): void => {
    const sev = severityFor(rule);
    if (sev === "off") return;
    const pos = node.getStart(sourceFile);
    const { line, character } = sourceFile.getLineAndCharacterOfPosition(pos);
    findings.push({
      rule,
      severity: sev,
      file: relFile,
      line: line + 1,
      column: character + 1,
      message,
      found,
      suggestion,
      snippet: getLineSnippet(lines, line + 1),
    });
  };

  const inspectElement = (
    tagName: ts.JsxTagNameExpression,
    attributes: ts.JsxAttributes,
    fullElement: ts.JsxElement | ts.JsxSelfClosingElement,
  ): void => {
    const tag = tagName.getText(sourceFile);
    const classInfo = extractClassNameInfo(attributes);
    const hasSpread = attributes.properties.some((p) => ts.isJsxSpreadAttribute(p));

    // 1. unstyled-raw-control
    if (
      !skipRawControl &&
      RAW_CONTROLS.has(tag) &&
      !hasSpread &&
      (classInfo.attr === null || classInfo.isEmpty)
    ) {
      pushFinding(
        "unstyled-raw-control",
        tagName,
        `Raw <${tag}> element has no className styling.`,
        `<${tag}>`,
        `Use a token-styled primitive or add semantic Tailwind classes using project tokens.`,
      );
    }

    // 2. missing-focus-visible
    const isInteractive =
      INTERACTIVE_TAGS.has(tag) ||
      hasJsxAttribute(attributes, "onClick") ||
      attributes.properties.some(
        (p) =>
          ts.isJsxAttribute(p) &&
          p.name.getText() === "role" &&
          p.initializer &&
          ts.isStringLiteral(p.initializer) &&
          p.initializer.text === "button",
      );
    if (
      isInteractive &&
      classInfo.text &&
      /\b(?:focus:)?outline-none\b/.test(classInfo.text) &&
      !/focus-visible:|ring-/.test(classInfo.text)
    ) {
      pushFinding(
        "missing-focus-visible",
        classInfo.attr ?? tagName,
        `<${tag}> removes outline without providing a focus-visible or ring indicator.`,
        "outline-none",
        "Add focus-visible:ring-2 and a contrasting ring color token.",
      );
    }

    // 3. missing-disabled-state
    if (
      (tag === "button" || tag === "Button") &&
      hasJsxAttribute(attributes, "disabled") &&
      classInfo.text !== null &&
      !classInfo.isEmpty &&
      !classInfo.text.includes("disabled:")
    ) {
      pushFinding(
        "missing-disabled-state",
        tagName,
        `<${tag}> sets disabled without a disabled: visual state class.`,
        `<${tag} disabled>`,
        "Add disabled:opacity-50 disabled:cursor-not-allowed to the className.",
      );
    }

    // 7. inline-layout-hack
    for (const prop of attributes.properties) {
      if (!ts.isJsxAttribute(prop) || prop.name.getText() !== "style") continue;
      if (!prop.initializer || !ts.isJsxExpression(prop.initializer)) continue;
      const expr = prop.initializer.expression;
      if (!expr || !ts.isObjectLiteralExpression(expr)) continue;

      for (const styleProp of expr.properties) {
        if (!ts.isPropertyAssignment(styleProp)) continue;
        const propName = styleProp.name.getText(sourceFile).replace(/^['"]|['"]$/g, "");
        if (propName.startsWith("--")) continue;
        if (!LAYOUT_STYLE_PROPS.has(propName)) continue;

        const init = styleProp.initializer;
        const isLiteral =
          ts.isStringLiteral(init) ||
          ts.isNumericLiteral(init) ||
          ts.isNoSubstitutionTemplateLiteral(init);
        if (!isLiteral) continue;

        pushFinding(
          "inline-layout-hack",
          styleProp,
          `Inline style sets hardcoded layout/typography property "${propName}".`,
          styleProp.getText(sourceFile),
          `Move "${propName}" into Tailwind utilities or CSS classes bound to locked tokens.`,
        );
      }
    }

    // 8. missing-aria-label
    if (
      tag === "button" &&
      !hasJsxAttribute(attributes, "aria-label") &&
      !hasJsxAttribute(attributes, "aria-labelledby") &&
      !hasJsxAttribute(attributes, "title")
    ) {
      const iconOnly = ts.isJsxSelfClosingElement(fullElement)
        ? true
        : hasIconOnlyButtonChildren(fullElement);
      if (iconOnly) {
        pushFinding(
          "missing-aria-label",
          tagName,
          "Icon-only or empty <button> lacks an accessible name.",
          `<button>`,
          'Add aria-label="Describe action" (or aria-labelledby / title) to the button.',
        );
      }
    }

    // 9. missing-dark-mode-token
    if (
      checkDarkMode &&
      classInfo.text &&
      HARDCODED_NEUTRAL_CLASS_RE.test(classInfo.text) &&
      !classInfo.text.includes("dark:")
    ) {
      const match = HARDCODED_NEUTRAL_CLASS_RE.exec(classInfo.text);
      if (match) {
        pushFinding(
          "missing-dark-mode-token",
          classInfo.attr ?? tagName,
          `Hardcoded neutral class "${match[0]}" has no dark: counterpart.`,
          match[0],
          "Use semantic token utilities (e.g. bg-[var(--bg-surface)]) or add a dark: variant.",
        );
      }
    }
  };

  const inspectFunction = (
    fnNode: ts.FunctionDeclaration | ts.FunctionExpression | ts.ArrowFunction,
  ): void => {
    if (!fnNode.body || !containsJsx(fnNode.body)) return;

    const fullText = fnNode.body.getText(sourceFile);
    const jsxText = getJsxTextBundle(fnNode.body, sourceFile);

    // 4. missing-loading-state
    let loadingRef: ts.Node | null = null;
    const findLoadingSignal = (n: ts.Node): void => {
      if (loadingRef) return;
      if (ts.isFunctionLike(n) && n !== fnNode) return;
      if (ts.isIdentifier(n) && LOADING_IDENTIFIERS.has(n.text)) {
        // Ignore type annotation positions
        if (n.parent && (ts.isTypeReferenceNode(n.parent) || ts.isPropertySignature(n.parent))) {
          return;
        }
        loadingRef = n;
        return;
      }
      if (
        ts.isAwaitExpression(n) &&
        ts.isCallExpression(n.expression) &&
        ts.isIdentifier(n.expression.expression) &&
        n.expression.expression.text === "fetch"
      ) {
        loadingRef = n;
        return;
      }
      ts.forEachChild(n, findLoadingSignal);
    };
    findLoadingSignal(fnNode.body);

    if (loadingRef && !LOADING_UI_RE.test(jsxText)) {
      pushFinding(
        "missing-loading-state",
        loadingRef,
        "Component references async/loading state without rendering a loading indicator.",
        (loadingRef as ts.Node).getText(sourceFile).slice(0, 40),
        "Render a skeleton, spinner, aria-busy attribute, or loading text while pending.",
      );
    }

    // 5. missing-empty-state
    let unguardedMap: ts.CallExpression | null = null;
    const findMapCall = (n: ts.Node): void => {
      if (unguardedMap) return;
      if (ts.isFunctionLike(n) && n !== fnNode) {
        // Allow arrow callbacks inside JSX .map() to be visited normally without losing enclosing scope.
        const isCallback = n.parent && ts.isCallExpression(n.parent);
        if (!isCallback) return;
      }
      if (
        ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        n.expression.name.text === "map" &&
        !isOptionOrColumnMap(n, sourceFile)
      ) {
        // Only count .map() inside JSX expressions
        let cur: ts.Node | undefined = n.parent;
        let insideJsx = false;
        while (cur && cur !== fnNode) {
          if (ts.isJsxExpression(cur)) {
            insideJsx = true;
            break;
          }
          cur = cur.parent;
        }
        if (insideJsx && !EMPTY_GUARD_RE.test(fullText)) {
          unguardedMap = n;
          return;
        }
      }
      ts.forEachChild(n, findMapCall);
    };
    findMapCall(fnNode.body);

    if (unguardedMap) {
      pushFinding(
        "missing-empty-state",
        unguardedMap,
        "JSX renders a list via .map() without an empty-state guard.",
        (unguardedMap as ts.CallExpression).expression.getText(sourceFile).slice(0, 40),
        "Check for .length === 0 and render an EmptyState component or fallback message.",
      );
    }

    // 6. missing-error-state
    let errorRef: ts.Node | null = null;
    const findErrorSignal = (n: ts.Node): void => {
      if (errorRef) return;
      if (ts.isFunctionLike(n) && n !== fnNode) return;
      if (ts.isTryStatement(n) && n.catchClause) {
        errorRef = n.catchClause;
        return;
      }
      if (
        ts.isCallExpression(n) &&
        ts.isPropertyAccessExpression(n.expression) &&
        n.expression.name.text === "catch"
      ) {
        errorRef = n;
        return;
      }
      if (ts.isIdentifier(n) && (n.text === "isError" || n.text === "error")) {
        if (n.parent && (ts.isTypeReferenceNode(n.parent) || ts.isPropertySignature(n.parent))) {
          return;
        }
        errorRef = n;
        return;
      }
      ts.forEachChild(n, findErrorSignal);
    };
    findErrorSignal(fnNode.body);

    if (errorRef) {
      const rendersError =
        ERROR_UI_RE.test(jsxText) || /\{[^}]*\berror\b[^}]*\}/i.test(jsxText);
      if (!rendersError) {
        pushFinding(
          "missing-error-state",
          errorRef,
          "Component handles errors or error state without rendering error feedback in JSX.",
          (errorRef as ts.Node).getText(sourceFile).slice(0, 40),
          'Render an inline error card or message with role="alert" when an error occurs.',
        );
      }
    }
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node)) {
      inspectElement(node.openingElement.tagName, node.openingElement.attributes, node);
    } else if (ts.isJsxSelfClosingElement(node)) {
      inspectElement(node.tagName, node.attributes, node);
    } else if (
      ts.isFunctionDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node)
    ) {
      inspectFunction(node);
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);

  findings.sort((a, b) => {
    if (a.line !== b.line) return a.line - b.line;
    if (a.column !== b.column) return a.column - b.column;
    return a.rule.localeCompare(b.rule);
  });

  return findings;
}

function summarizeQuality(findings: QualityFinding[], filesScanned: number): QualitySummary {
  let errors = 0;
  let warnings = 0;
  let info = 0;
  const byRule: Partial<Record<QualityRuleId, number>> = {};

  for (const f of findings) {
    if (f.severity === "error") errors += 1;
    else if (f.severity === "warn") warnings += 1;
    else info += 1;
    byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
  }

  const score = Math.max(0, Math.min(100, Math.round(100 - (errors * 5 + warnings * 2 + info * 0.5))));
  return {
    score,
    errors,
    warnings,
    info,
    totalFindings: findings.length,
    filesScanned,
    byRule,
  };
}

async function walkUiFiles(
  rootDir: string,
  currentDir: string,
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
      if (DEFAULT_EXCLUDES.has(entry.name)) continue;
      await walkUiFiles(rootDir, path.join(currentDir, entry.name), out);
      continue;
    }
    if (!entry.isFile()) continue;
    const abs = path.join(currentDir, entry.name);
    const rel = normalizeSlash(path.relative(rootDir, abs));
    out.push({ absolutePath: abs, relativePath: rel });
  }
}

/**
 * Audits all TSX/JSX files in a project directory for modern UI craft and accessibility issues.
 */
export async function auditProjectQuality(
  dir: string,
  options?: {
    config?: TokenLockConfig;
    themes?: string[];
  },
): Promise<QualityAuditResult> {
  const absDir = path.resolve(dir);
  const config = options?.config ?? (await loadConfig(absDir));
  const themes = options?.themes ?? [];
  const include = config.quality?.include ?? config.include;
  const exclude = config.quality?.exclude ?? config.exclude;
  const rules = config.quality?.rules;

  const allFiles: Array<{ absolutePath: string; relativePath: string }> = [];
  await walkUiFiles(absDir, absDir, allFiles);

  const targets = allFiles.filter((f) => {
    const ext = path.extname(f.relativePath).toLowerCase();
    if (!UI_EXTENSIONS.has(ext)) return false;
    if (exclude.some((pat) => matchesSimpleGlob(f.relativePath, pat))) return false;
    if (include.length > 0 && !include.some((pat) => matchesSimpleGlob(f.relativePath, pat))) {
      return false;
    }
    return true;
  });

  const findings: QualityFinding[] = [];
  for (const file of targets) {
    const content = await readFile(file.absolutePath, "utf8");
    findings.push(
      ...auditComponentQuality(content, file.relativePath, {
        themes,
        ...(rules ? { rules } : {}),
      }),
    );
  }

  findings.sort((a, b) => {
    const f = a.file.localeCompare(b.file);
    if (f !== 0) return f;
    if (a.line !== b.line) return a.line - b.line;
    return a.column - b.column;
  });

  return {
    dir: absDir,
    themes,
    findings,
    summary: summarizeQuality(findings, targets.length),
  };
}
