import { readFile } from "node:fs/promises";
import ts from "typescript";
import type { DesignToken, TokenCategory } from "../types.js";

function getPropertyKeyName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name)) return name.text;
  if (ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name)) return name.text;
  if (ts.isNumericLiteral(name)) return name.text;
  return null;
}

function getStaticStringValue(expr: ts.Expression): string | null {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
    return expr.text;
  }
  if (ts.isNumericLiteral(expr)) {
    return expr.text;
  }
  if (ts.isArrayLiteralExpression(expr)) {
    const items: string[] = [];
    for (const el of expr.elements) {
      const s = getStaticStringValue(el);
      if (s === null) return null;
      items.push(s.includes(" ") ? `"${s}"` : s);
    }
    return items.join(", ");
  }
  return null;
}

function sectionToCategory(section: string): { prefix: string; category: TokenCategory; utilityPrefix?: string } | null {
  switch (section) {
    case "colors":
    case "backgroundColor":
    case "textColor":
    case "borderColor":
      return { prefix: "--color", category: "color", utilityPrefix: "bg" };
    case "spacing":
    case "padding":
    case "margin":
    case "gap":
      return { prefix: "--spacing", category: "spacing", utilityPrefix: "p" };
    case "borderRadius":
      return { prefix: "--radius", category: "radius", utilityPrefix: "rounded" };
    case "fontFamily":
    case "fontSize":
      return { prefix: "--font", category: "font", utilityPrefix: "font" };
    case "boxShadow":
      return { prefix: "--shadow", category: "shadow", utilityPrefix: "shadow" };
    default:
      return null;
  }
}

function extractObjectSection(
  obj: ts.ObjectLiteralExpression,
  section: string,
  sourceFile: ts.SourceFile,
  relPath: string,
  pathPrefix: string[],
  out: DesignToken[],
): void {
  const mapping = sectionToCategory(section);
  if (!mapping) return;

  for (const prop of obj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = getPropertyKeyName(prop.name);
    if (!key) continue;

    const currentPath = key === "DEFAULT" ? pathPrefix : [...pathPrefix, key];
    if (ts.isObjectLiteralExpression(prop.initializer)) {
      extractObjectSection(prop.initializer, section, sourceFile, relPath, currentPath, out);
      continue;
    }

    const value = getStaticStringValue(prop.initializer);
    if (value === null) continue;

    const slug = currentPath.join("-").toLowerCase().replace(/[^a-z0-9_-]/g, "-");
    if (!slug) continue;

    const { line } = sourceFile.getLineAndCharacterOfPosition(prop.getStart(sourceFile));
    const token: DesignToken = {
      name: `${mapping.prefix}-${slug}`,
      value,
      theme: "theme",
      category: mapping.category,
      source: relPath,
      line: line + 1,
    };

    if (mapping.category === "color") {
      token.utility = `bg-${slug} / text-${slug}`;
    } else if (mapping.utilityPrefix) {
      token.utility = `${mapping.utilityPrefix}-${slug}`;
    }

    out.push(token);
  }
}

function findConfigObject(sourceFile: ts.SourceFile): ts.ObjectLiteralExpression | null {
  let found: ts.ObjectLiteralExpression | null = null;

  const unwrap = (expr: ts.Expression): ts.Expression => {
    if (ts.isParenthesizedExpression(expr)) return unwrap(expr.expression);
    if (ts.isAsExpression(expr)) return unwrap(expr.expression);
    if (ts.isSatisfiesExpression(expr)) return unwrap(expr.expression);
    return expr;
  };

  const visit = (node: ts.Node): void => {
    if (found) return;

    // export default { ... }
    if (ts.isExportAssignment(node)) {
      const expr = unwrap(node.expression);
      if (ts.isObjectLiteralExpression(expr)) {
        found = expr;
        return;
      }
      if (ts.isIdentifier(expr)) {
        for (const stmt of sourceFile.statements) {
          if (ts.isVariableStatement(stmt)) {
            for (const decl of stmt.declarationList.declarations) {
              if (
                ts.isIdentifier(decl.name) &&
                decl.name.text === expr.text &&
                decl.initializer
              ) {
                const init = unwrap(decl.initializer);
                if (ts.isObjectLiteralExpression(init)) {
                  found = init;
                  return;
                }
              }
            }
          }
        }
      }
    }

    // module.exports = { ... }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      node.left.getText(sourceFile) === "module.exports"
    ) {
      const expr = unwrap(node.right);
      if (ts.isObjectLiteralExpression(expr)) {
        found = expr;
        return;
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return found;
}

/**
 * Safely extracts static design tokens from `tailwind.config.{js,ts,mjs,cjs}`
 * using the TypeScript compiler API without evaluating code.
 */
export function extractTokensFromTailwindConfigText(
  code: string,
  sourcePath: string,
): DesignToken[] {
  const scriptKind = sourcePath.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS;
  const sourceFile = ts.createSourceFile(sourcePath, code, ts.ScriptTarget.Latest, true, scriptKind);
  const configObj = findConfigObject(sourceFile);
  if (!configObj) return [];

  const tokens: DesignToken[] = [];

  const walkTheme = (themeObj: ts.ObjectLiteralExpression): void => {
    for (const prop of themeObj.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const key = getPropertyKeyName(prop.name);
      if (!key || !ts.isObjectLiteralExpression(prop.initializer)) continue;

      if (key === "extend") {
        walkTheme(prop.initializer);
      } else {
        extractObjectSection(prop.initializer, key, sourceFile, sourcePath, [], tokens);
      }
    }
  };

  for (const prop of configObj.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = getPropertyKeyName(prop.name);
    if (key === "theme" && ts.isObjectLiteralExpression(prop.initializer)) {
      walkTheme(prop.initializer);
    }
  }

  return tokens;
}

export async function extractTokensFromTailwindConfig(
  absolutePath: string,
  relativePath: string,
): Promise<DesignToken[]> {
  const code = await readFile(absolutePath, "utf8");
  return extractTokensFromTailwindConfigText(code, relativePath);
}
