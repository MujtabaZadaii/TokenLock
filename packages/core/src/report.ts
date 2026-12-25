import type { ScanResult, TokenDiff, ViolationRule } from "./types.js";

const RULE_DESCRIPTIONS: Record<ViolationRule, { name: string; help: string }> = {
  "raw-color": {
    name: "NoRawColor",
    help: "Raw color literal used outside token definition files. Replace with a locked token.",
  },
  "arbitrary-value": {
    name: "NoArbitraryValue",
    help: "Tailwind arbitrary bracket value bypasses the locked scale. Replace with a locked utility.",
  },
  "fabricated-var": {
    name: "NoFabricatedVar",
    help: "CSS custom property reference is not declared in locked tokens.",
  },
  "unknown-prop": {
    name: "NoUnknownProp",
    help: "JSX prop is not defined on the locked component contract.",
  },
  "invalid-prop-value": {
    name: "NoInvalidPropValue",
    help: "JSX prop value is outside the locked union type.",
  },
  contrast: {
    name: "ContrastAA",
    help: "Token foreground/background pair falls below WCAG 2.1 AA contrast.",
  },
};

export function formatTerminal(scan: ScanResult): string {
  const lines: string[] = [];
  const { summary } = scan;

  lines.push(
    `tokenlock check  hash=${scan.hash.slice(0, 12)}  score=${summary.driftScore}/100  files=${summary.filesScanned}`,
  );
  lines.push(
    `tokens=${scan.tokens.length}  components=${scan.components.length}  errors=${summary.errors}  warnings=${summary.warnings}  autofix=${summary.autoFixable}`,
  );

  if (scan.violations.length === 0) {
    lines.push("OK: zero drift violations detected.");
    return lines.join("\n");
  }

  lines.push("");
  for (const v of scan.violations) {
    const tag = v.severity === "error" ? "ERR" : "WRN";
    const loc = `${v.file}:${v.line}:${v.column}`;
    const dist =
      v.deltaE !== undefined && !v.message.includes("dE=") ? ` (dE=${v.deltaE.toFixed(2)})` : "";
    lines.push(`${tag}  [${v.rule}] ${loc}  ${v.message}${dist}`);
    if (v.replacement) {
      lines.push(`     replace: ${v.found} -> ${v.replacement}${v.autoFixable ? " [autofix]" : ""}`);
    }
  }

  lines.push("");
  lines.push(
    `Result: ${summary.errors} error(s), ${summary.warnings} warning(s), ${summary.contrastFailures} contrast failure(s).`,
  );

  return lines.join("\n");
}

export function formatJson(scan: ScanResult): string {
  return `${JSON.stringify(scan, null, 2)}\n`;
}

const escapeMdCell = (value: string | undefined): string => {
  if (!value) return "—";
  return value.replace(/\|/g, "\\|").replace(/`/g, "\\`").replace(/\r?\n/g, " ");
};

export function formatMarkdownPR(scan: ScanResult, diff?: TokenDiff): string {
  const { summary } = scan;
  const status = summary.errors === 0 ? "PASS" : "FAIL";
  const lines: string[] = [
    `## TokenLock Check: ${status}`,
    "",
    "| Metric | Value |",
    "| --- | --- |",
    `| Drift Score | \`${summary.driftScore}/100\` |`,
    `| Errors | \`${summary.errors}\` |`,
    `| Warnings | \`${summary.warnings}\` |`,
    `| Auto-fixable | \`${summary.autoFixable}\` |`,
    `| Contrast Failures | \`${summary.contrastFailures}\` |`,
    `| Lock Hash | \`${scan.hash.slice(0, 12)}\` |`,
    "",
  ];

  if (diff) {
    lines.push("### Lockfile Diff", "");
    if (diff.hashMatch) {
      lines.push("Lockfile hash matches current extracted tokens and components.", "");
    } else {
      lines.push(
        `Hash mismatch: locked \`${diff.lockedHash.slice(0, 12)}\` vs current \`${diff.currentHash.slice(0, 12)}\` (+${diff.summary.added} added, -${diff.summary.removed} removed, ~${diff.summary.changed} changed).`,
        "",
      );
      if (diff.items.length > 0) {
        lines.push("| Status | Theme | Token | Before | After |");
        lines.push("| --- | --- | --- | --- | --- |");
        for (const item of diff.items.slice(0, 25)) {
          lines.push(
            `| \`${escapeMdCell(item.status)}\` | \`${escapeMdCell(item.theme)}\` | \`${escapeMdCell(item.name)}\` | \`${escapeMdCell(item.before)}\` | \`${escapeMdCell(item.after)}\` |`,
          );
        }
        lines.push("");
      }
    }
  }

  if (scan.violations.length > 0) {
    lines.push("### Violations", "");
    lines.push("| Severity | Rule | Location | Found | Replacement |");
    lines.push("| --- | --- | --- | --- | --- |");
    for (const v of scan.violations.slice(0, 50)) {
      lines.push(
        `| \`${v.severity}\` | \`${v.rule}\` | \`${escapeMdCell(v.file)}:${v.line}:${v.column}\` | \`${escapeMdCell(v.found)}\` | ${v.replacement ? `\`${escapeMdCell(v.replacement)}\`` : "—"} |`,
      );
    }
    if (scan.violations.length > 50) {
      lines.push("", `_Showing 50 of ${scan.violations.length} violations._`);
    }
    lines.push("");
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

export function formatSarif(scan: ScanResult): string {
  const ruleIds = Object.keys(RULE_DESCRIPTIONS) as ViolationRule[];
  const sarif = {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "TokenLock",
            version: "0.1.0",
            informationUri: "https://github.com/MujtabaZadaii/tokenlock",
            rules: ruleIds.map((id) => ({
              id,
              name: RULE_DESCRIPTIONS[id].name,
              shortDescription: { text: RULE_DESCRIPTIONS[id].help },
              defaultConfiguration: {
                level: id === "arbitrary-value" || id === "contrast" ? "warning" : "error",
              },
            })),
          },
        },
        results: scan.violations.map((v) => ({
          ruleId: v.rule,
          level: v.severity === "error" ? "error" : "warning",
          message: {
            text: v.replacement
              ? `${v.message} Suggested replacement: ${v.replacement}`
              : v.message,
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: {
                  uri: v.file.replace(/\\/g, "/"),
                },
                region: {
                  startLine: Math.max(1, v.line),
                  startColumn: Math.max(1, v.column),
                },
              },
            },
          ],
          ...(v.autoFixable && v.replacement
            ? {
                fixes: [
                  {
                    description: { text: `Replace ${v.found} with ${v.replacement}` },
                    artifactChanges: [
                      {
                        artifactLocation: { uri: v.file.replace(/\\/g, "/") },
                        replacements: [
                          {
                            deletedRegion: {
                              startLine: Math.max(1, v.line),
                              startColumn: Math.max(1, v.column),
                              endLine: Math.max(1, v.line),
                              endColumn: Math.max(1, v.column) + v.found.length,
                            },
                            insertedContent: { text: v.replacement },
                          },
                        ],
                      },
                    ],
                  },
                ],
              }
            : {}),
        })),
      },
    ],
  };

  return `${JSON.stringify(sarif, null, 2)}\n`;
}
