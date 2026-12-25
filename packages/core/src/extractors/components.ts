import { readFile } from "node:fs/promises";
import ts from "typescript";
import type { ComponentContract, ComponentProp } from "../types.js";

function hasExportModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  const modifiers = ts.getModifiers(node);
  return modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
}

function hasDefaultModifier(node: ts.Node): boolean {
  if (!ts.canHaveModifiers(node)) return false;
  const modifiers = ts.getModifiers(node);
  return modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) ?? false;
}

function isPascalCase(name: string): boolean {
  return /^[A-Z][A-Za-z0-9]*$/.test(name);
}

function extractStringUnionValues(typeNode: ts.TypeNode | undefined): string[] | undefined {
  if (!typeNode) return undefined;

  if (ts.isLiteralTypeNode(typeNode) && ts.isStringLiteral(typeNode.literal)) {
    return [typeNode.literal.text];
  }

  if (ts.isParenthesizedTypeNode(typeNode)) {
    return extractStringUnionValues(typeNode.type);
  }

  if (!ts.isUnionTypeNode(typeNode)) return undefined;

  const values: string[] = [];
  for (const member of typeNode.types) {
    if (ts.isLiteralTypeNode(member) && ts.isStringLiteral(member.literal)) {
      values.push(member.literal.text);
    } else if (
      member.kind === ts.SyntaxKind.UndefinedKeyword ||
      member.kind === ts.SyntaxKind.NullKeyword
    ) {
      continue;
    } else {
      // Contains a non-literal member (e.g. `string`), so not a closed union.
      return undefined;
    }
  }

  return values.length > 0 ? values : undefined;
}

function getMemberName(name: ts.PropertyName): string | null {
  if (ts.isIdentifier(name)) return name.text;
  if (ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return null;
}

function getJsDocSummary(node: ts.Node): string | undefined {
  const docs = ts.getJSDocCommentsAndTags(node);
  for (const doc of docs) {
    if (ts.isJSDoc(doc) && typeof doc.comment === "string") {
      const cleaned = doc.comment.trim();
      if (cleaned.length > 0) return cleaned;
    }
  }
  return undefined;
}

function extractPropsFromMembers(
  members: ts.NodeArray<ts.TypeElement>,
  sourceFile: ts.SourceFile,
): ComponentProp[] {
  const props: ComponentProp[] = [];
  for (const member of members) {
    if (!ts.isPropertySignature(member)) continue;
    const name = getMemberName(member.name);
    if (!name) continue;

    const typeText = member.type ? member.type.getText(sourceFile).replace(/\s+/g, " ").trim() : "unknown";
    const required = member.questionToken === undefined;
    const values = extractStringUnionValues(member.type);
    const description = getJsDocSummary(member);

    const prop: ComponentProp = {
      name,
      type: typeText,
      required,
    };
    if (values) prop.values = values;
    if (description) prop.description = description;
    props.push(prop);
  }
  return props;
}

function extractDefaultValuesFromParam(
  param: ts.ParameterDeclaration | undefined,
  sourceFile: ts.SourceFile,
): Map<string, string> {
  const defaults = new Map<string, string>();
  if (!param || !ts.isObjectBindingPattern(param.name)) return defaults;

  for (const element of param.name.elements) {
    if (!element.initializer) continue;
    const propName = element.propertyName
      ? element.propertyName.getText(sourceFile)
      : ts.isIdentifier(element.name)
        ? element.name.text
        : null;
    if (!propName) continue;
    defaults.set(propName, element.initializer.getText(sourceFile).trim());
  }

  return defaults;
}

function resolveTypeNodeToProps(
  typeNode: ts.TypeNode | undefined,
  sourceFile: ts.SourceFile,
  typeMap: Map<string, ts.TypeElement[]>,
  visited = new Set<string>(),
): ComponentProp[] {
  if (!typeNode) return [];

  if (ts.isTypeLiteralNode(typeNode)) {
    return extractPropsFromMembers(typeNode.members, sourceFile);
  }

  if (ts.isTypeReferenceNode(typeNode) && ts.isIdentifier(typeNode.typeName)) {
    const refName = typeNode.typeName.text;
    if (visited.has(refName)) return [];
    visited.add(refName);

    const members = typeMap.get(refName);
    if (members) {
      return extractPropsFromMembers(ts.factory.createNodeArray(members), sourceFile);
    }
  }

  if (ts.isIntersectionTypeNode(typeNode)) {
    const merged: ComponentProp[] = [];
    const seen = new Set<string>();
    for (const part of typeNode.types) {
      for (const prop of resolveTypeNodeToProps(part, sourceFile, typeMap, visited)) {
        if (!seen.has(prop.name)) {
          seen.add(prop.name);
          merged.push(prop);
        }
      }
    }
    return merged;
  }

  return [];
}

/**
 * Collects interface and object type alias members in a file.
 */
function collectTypeDefinitions(sourceFile: ts.SourceFile): Map<string, ts.TypeElement[]> {
  const map = new Map<string, ts.TypeElement[]>();

  const collect = (node: ts.Node): void => {
    if (ts.isInterfaceDeclaration(node)) {
      map.set(node.name.text, [...node.members]);
    } else if (ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type)) {
      map.set(node.name.text, [...node.type.members]);
    }
  };

  for (const stmt of sourceFile.statements) {
    collect(stmt);
  }

  // Second pass: resolve `interface FooProps extends BarProps`.
  for (const stmt of sourceFile.statements) {
    if (ts.isInterfaceDeclaration(stmt) && stmt.heritageClauses) {
      const baseMembers: ts.TypeElement[] = [];
      for (const clause of stmt.heritageClauses) {
        if (clause.token !== ts.SyntaxKind.ExtendsKeyword) continue;
        for (const expr of clause.types) {
          if (ts.isIdentifier(expr.expression)) {
            const parent = map.get(expr.expression.text);
            if (parent) baseMembers.push(...parent);
          }
        }
      }
      if (baseMembers.length > 0) {
        const own = map.get(stmt.name.text) ?? [];
        map.set(stmt.name.text, [...baseMembers, ...own]);
      }
    }
  }

  return map;
}

function getScriptKind(filePath: string): ts.ScriptKind {
  if (filePath.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (filePath.endsWith(".jsx")) return ts.ScriptKind.JSX;
  if (filePath.endsWith(".js") || filePath.endsWith(".mjs")) return ts.ScriptKind.JS;
  return ts.ScriptKind.TS;
}

/**
 * Extracts exported React component contracts from a TypeScript/JSX source string.
 */
export function extractComponentsFromSource(
  code: string,
  relativePath: string,
): ComponentContract[] {
  const sourceFile = ts.createSourceFile(
    relativePath,
    code,
    ts.ScriptTarget.Latest,
    true,
    getScriptKind(relativePath),
  );

  const typeMap = collectTypeDefinitions(sourceFile);
  const contracts: ComponentContract[] = [];
  const seen = new Set<string>();

  const addContract = (
    name: string,
    node: ts.Node,
    param: ts.ParameterDeclaration | undefined,
    exportType: ComponentContract["exportType"],
    explicitPropsType?: ts.TypeNode,
  ): void => {
    if (!isPascalCase(name) || seen.has(name)) return;
    seen.add(name);

    let props = resolveTypeNodeToProps(param?.type ?? explicitPropsType, sourceFile, typeMap);
    if (props.length === 0) {
      const conventional = typeMap.get(`${name}Props`);
      if (conventional) {
        props = extractPropsFromMembers(ts.factory.createNodeArray(conventional), sourceFile);
      }
    }

    const defaults = extractDefaultValuesFromParam(param, sourceFile);
    props = props.map((prop) => {
      const def = defaults.get(prop.name);
      if (def !== undefined) {
        return { ...prop, defaultValue: def };
      }
      return prop;
    });

    const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
    contracts.push({
      name,
      file: relativePath,
      line: line + 1,
      props,
      exportType,
    });
  };

  const localDeclarations = new Map<
    string,
    {
      node: ts.Node;
      param: ts.ParameterDeclaration | undefined;
      exportType: ComponentContract["exportType"];
      explicitPropsType?: ts.TypeNode;
    }
  >();

  const unwrapComponentDecl = (
    decl: ts.VariableDeclaration,
  ): { param: ts.ParameterDeclaration | undefined; explicitPropsType?: ts.TypeNode } | null => {
    if (!decl.initializer) return null;
    let init: ts.Expression = decl.initializer;
    let explicitPropsType: ts.TypeNode | undefined;

    if (
      decl.type &&
      ts.isTypeReferenceNode(decl.type) &&
      decl.type.typeArguments &&
      decl.type.typeArguments[0]
    ) {
      explicitPropsType = decl.type.typeArguments[0];
    }

    if (ts.isCallExpression(init)) {
      const calleeText = init.expression.getText(sourceFile);
      if (
        (calleeText.includes("forwardRef") || calleeText.includes("memo")) &&
        init.arguments[0]
      ) {
        if (calleeText.includes("forwardRef") && init.typeArguments?.[1]) {
          explicitPropsType = init.typeArguments[1];
        }
        init = init.arguments[0];
      }
    }

    if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
      return { param: init.parameters[0], explicitPropsType };
    }
    return null;
  };

  for (const stmt of sourceFile.statements) {
    // function Pill(...) {} or export function Button(props: ButtonProps) {}
    if (ts.isFunctionDeclaration(stmt) && stmt.name && isPascalCase(stmt.name.text)) {
      if (hasExportModifier(stmt)) {
        const exportType: ComponentContract["exportType"] = hasDefaultModifier(stmt)
          ? "default-function"
          : "named-function";
        addContract(stmt.name.text, stmt, stmt.parameters[0], exportType);
      } else {
        localDeclarations.set(stmt.name.text, {
          node: stmt,
          param: stmt.parameters[0],
          exportType: "default-function",
        });
      }
      continue;
    }

    // const Pill = ... or export const Button = ...
    if (ts.isVariableStatement(stmt)) {
      const isExported = hasExportModifier(stmt);
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const name = decl.name.text;
        if (!isPascalCase(name)) continue;
        const unwrapped = unwrapComponentDecl(decl);
        if (!unwrapped) continue;

        if (isExported) {
          addContract(name, decl, unwrapped.param, "named-const", unwrapped.explicitPropsType);
        } else {
          localDeclarations.set(name, {
            node: decl,
            param: unwrapped.param,
            exportType: "named-const",
            explicitPropsType: unwrapped.explicitPropsType,
          });
        }
      }
      continue;
    }

    // export default Pill;
    if (ts.isExportAssignment(stmt) && !stmt.isExportEquals && ts.isIdentifier(stmt.expression)) {
      const target = localDeclarations.get(stmt.expression.text);
      if (target) {
        addContract(
          stmt.expression.text,
          target.node,
          target.param,
          target.exportType,
          target.explicitPropsType,
        );
      }
    }
  }

  return contracts;
}

/**
 * Extracts component contracts from a list of files.
 */
export async function extractComponentsFromFiles(
  files: Array<{ absolutePath: string; relativePath: string }>,
): Promise<ComponentContract[]> {
  const contracts: ComponentContract[] = [];
  for (const file of files) {
    const code = await readFile(file.absolutePath, "utf8");
    contracts.push(...extractComponentsFromSource(code, file.relativePath));
  }
  return contracts.sort((a, b) => a.name.localeCompare(b.name));
}
