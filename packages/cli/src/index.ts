#!/usr/bin/env node
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONFIG_FILENAME,
  LOCKFILE_FILENAME,
  OPEN_REGISTRIES,
  adaptAllPatterns,
  adaptPatternToTokens,
  applyAutoFixes,
  auditProjectQuality,
  buildComponentsJsonSnippet,
  createLockfile,
  diffAgainstLockfile,
  formatJson,
  formatMarkdownPR,
  formatSarif,
  formatTerminal,
  generateAgentRules,
  generateCursorMdc,
  generateDesignMd,
  generatePatternsMd,
  getPattern,
  getRegistryStatus,
  listPatterns,
  loadConfig,
  lookupRegistry,
  readLockfile,
  resolvePatternFilename,
  scanProject,
  upsertManagedSection,
  writeLockfile,
  type AdaptedPattern,
  type ContrastResult,
  type Lockfile,
  type PatternCategory,
  type QualityAuditResult,
} from "@mujtabazadaii/tokenlock-core";
import { startTokenLockMcpServer } from "@mujtabazadaii/tokenlock-mcp";
import { parseArgs, type OutputFormat } from "./args.js";
import { startStudioServer } from "./studio-server.js";

const CLI_DIR = path.dirname(fileURLToPath(import.meta.url));

async function readVersion(): Promise<string> {
  try {
    const pkgPath = path.resolve(CLI_DIR, "../package.json");
    const raw = await fs.readFile(pkgPath, "utf8");
    const parsed = JSON.parse(raw) as { version?: string };
    return parsed.version ?? "0.1.0";
  } catch {
    return "0.1.0";
  }
}

function getHelpText(): string {
  return [
    "Usage: tokenlock <command> [options]",
    "",
    "Commands:",
    "  init       Extract tokens and components; write config, lockfile, DESIGN.md, and PATTERNS.md (--agents)",
    "  setup      Write/update PATTERNS.md, AGENTS.md, CLAUDE.md, and .cursor/rules/tokenlock.mdc",
    "  add        Scaffold token-bound component TSX file(s) from blueprints (add <id|all>)",
    "  check      Scan source files and compare against tokens.lock.json",
    "  diff       Compare live tokens and components against tokens.lock.json",
    "  audit      Evaluate WCAG 2.1 contrast ratios across semantic token pairs",
    "  fix        Apply deterministic nearest-token replacements for autoFixable issues",
    "  patterns   List or search modern UI component blueprints and open registry links",
    "  pattern    Print one token-adapted component blueprint (pattern <id>)",
    "  quality    Audit React/TSX components for focus rings, states, ARIA, and inline hacks",
    "  mcp        Start the TokenLock MCP server over stdio",
    "  studio     Launch the local TokenLock Studio HTTP workbench",
    "  help       Show this help message",
    "",
    "Options:",
    "  --dir <path>                        Target project directory (default: cwd)",
    "  --url <url>                         Extract CSS custom properties from a remote URL (init)",
    "  --agents                            Also write AGENTS.md, CLAUDE.md, and .cursor/rules/tokenlock.mdc (init)",
    "  --format <text|json|sarif|md|tsx>   Output format (check, audit, patterns, pattern, quality)",
    "  --category <name>                   Filter patterns by category (patterns)",
    "  --query <text>                      Search patterns and registries (patterns)",
    "  --theme <name>                      Bind pattern tokens to a theme scope (patterns, pattern, add)",
    "  --offline                           Force offline catalog lookup (patterns)",
    "  --live                              Query live registries when config.registry.offline is false (patterns)",
    "  --strict                            Treat warnings as failures (check, quality)",
    "  --dry-run                           Preview changes without modifying files (fix, add)",
    "  --force                             Overwrite existing component files (add)",
    "  --port <num>                        Port for Studio server (default: 4173)",
    "  --out <file>                        Write output to a file (check, audit, patterns, pattern, quality, add)",
    "  --fail-on-drift                     Exit 1 when tokens.lock.json hash differs (check)",
    "  -h, --help                          Show help",
    "  -v, --version                       Show version",
  ].join("\n");
}

async function writeOutput(content: string, outPath?: string): Promise<void> {
  if (outPath) {
    const resolved = path.resolve(outPath);
    await fs.mkdir(path.dirname(resolved), { recursive: true });
    await fs.writeFile(resolved, content.endsWith("\n") ? content : `${content}\n`, "utf8");
    return;
  }
  process.stdout.write(content.endsWith("\n") ? content : `${content}\n`);
}

function formatContrastTable(results: ContrastResult[]): string {
  if (results.length === 0) {
    return "No semantic contrast pairs evaluated.";
  }

  const lines: string[] = [];
  const failures = results.filter((r) => !r.aaNormal);

  lines.push("THEME     FOREGROUND            BACKGROUND            RATIO   AA    AAA   SUGGESTION");
  for (const r of results) {
    const theme = r.theme.padEnd(9);
    const fg = r.fgToken.padEnd(21);
    const bg = r.bgToken.padEnd(21);
    const ratio = `${r.ratio.toFixed(2)}:1`.padEnd(7);
    const aa = (r.aaNormal ? "PASS" : "FAIL").padEnd(5);
    const aaa = (r.aaaNormal ? "PASS" : "FAIL").padEnd(5);
    const suggestion = r.suggestedFg ? `-> ${r.suggestedFg}` : "-";
    lines.push(`${theme} ${fg} ${bg} ${ratio} ${aa} ${aaa} ${suggestion}`);
  }

  lines.push("");
  lines.push(`Pairs: ${results.length}  AA failures: ${failures.length}`);
  return lines.join("\n");
}

async function writeAgentRuleFiles(
  dir: string,
  lockfile: Lockfile,
  options?: { includePatternsMd?: boolean },
): Promise<Array<{ file: string; action: "created" | "updated" }>> {
  const results: Array<{ file: string; action: "created" | "updated" }> = [];
  const patterns = adaptAllPatterns(lockfile.tokens);
  const ruleInput = {
    lockfile,
    patterns,
    registries: OPEN_REGISTRIES,
    hasMcp: true,
  };

  async function writeFullFile(relPath: string, content: string): Promise<void> {
    const absPath = path.join(dir, relPath);
    let existed = false;
    try {
      await fs.access(absPath);
      existed = true;
    } catch {
      existed = false;
    }
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, content.endsWith("\n") ? content : `${content}\n`, "utf8");
    results.push({ file: relPath, action: existed ? "updated" : "created" });
  }

  async function upsertRuleFile(relPath: string, block: string): Promise<void> {
    const absPath = path.join(dir, relPath);
    let existing = "";
    let existed = false;
    try {
      existing = await fs.readFile(absPath, "utf8");
      existed = true;
    } catch {
      existing = "";
      existed = false;
    }
    const next = upsertManagedSection(existing, block);
    await fs.mkdir(path.dirname(absPath), { recursive: true });
    await fs.writeFile(absPath, next, "utf8");
    results.push({ file: relPath, action: existed ? "updated" : "created" });
  }

  if (options?.includePatternsMd !== false) {
    await writeFullFile("PATTERNS.md", generatePatternsMd(patterns));
  }

  const block = generateAgentRules(ruleInput);
  await upsertRuleFile("AGENTS.md", block);
  await upsertRuleFile("CLAUDE.md", block);
  await writeFullFile(".cursor/rules/tokenlock.mdc", generateCursorMdc(ruleInput));

  return results;
}

async function runInit(dir: string, url?: string, withAgents = false): Promise<number> {
  const config = await loadConfig(dir);
  if (url) {
    config.url = url;
  }

  const scan = await scanProject(dir, { config, url });
  const lockfile = createLockfile({
    source: url ?? config.url ?? dir,
    themes: scan.themes,
    tokens: scan.tokens,
    components: scan.components,
  });

  const patternsMd = generatePatternsMd(adaptAllPatterns(lockfile.tokens));

  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, CONFIG_FILENAME), `${JSON.stringify(scan.config, null, 2)}\n`, "utf8");
  await writeLockfile(dir, lockfile);
  await fs.writeFile(path.join(dir, "DESIGN.md"), generateDesignMd(lockfile, scan.contrast), "utf8");
  await fs.writeFile(path.join(dir, "PATTERNS.md"), patternsMd.endsWith("\n") ? patternsMd : `${patternsMd}\n`, "utf8");

  const wrote = [CONFIG_FILENAME, LOCKFILE_FILENAME, "DESIGN.md", "PATTERNS.md"];
  if (withAgents) {
    const ruleWrites = await writeAgentRuleFiles(dir, lockfile, { includePatternsMd: false });
    for (const entry of ruleWrites) {
      wrote.push(entry.file);
    }
  }

  const lines = [
    `Initialized TokenLock in ${dir}`,
    `  Tokens:            ${lockfile.tokens.length}`,
    `  Components:        ${lockfile.components.length}`,
    `  Themes:            ${lockfile.themes.join(", ") || "default"}`,
    `  Hash:              ${lockfile.hash.slice(0, 12)}`,
    `  Contrast failures: ${scan.summary.contrastFailures}`,
    `  Wrote:             ${wrote.join(", ")}`,
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

async function runSetup(dir: string): Promise<number> {
  const { lockfile } = await loadActiveTokensAndConfig(dir);
  const writes = await writeAgentRuleFiles(dir, lockfile, { includePatternsMd: true });

  const lines = [
    `Configured TokenLock agent rules in ${dir}`,
    ...writes.map((w) => `  ${w.action.padEnd(7)} ${w.file}`),
  ];
  process.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

async function runAdd(
  dir: string,
  patternIdArg: string | undefined,
  opts: {
    theme?: string;
    out?: string;
    dryRun?: boolean;
    force?: boolean;
  },
): Promise<number> {
  const allPatterns = listPatterns();
  const available = allPatterns.map((p) => p.id);

  if (!patternIdArg) {
    process.stderr.write(
      `Missing blueprint id. Usage: tokenlock add <id|all> [--dir <path>] [--theme <name>] [--out <file>] [--dry-run] [--force]\nAvailable: ${available.join(", ")}\n`,
    );
    return 1;
  }

  const isAll = patternIdArg === "all";
  if (isAll && opts.out) {
    process.stderr.write(`Flag --out cannot be used with "tokenlock add all".\n`);
    return 1;
  }

  const selected = isAll ? allPatterns : [getPattern(patternIdArg)].filter((p): p is NonNullable<typeof p> => Boolean(p));
  if (selected.length === 0) {
    process.stderr.write(`Blueprint "${patternIdArg}" not found.\nAvailable: ${available.join(", ")}\n`);
    return 1;
  }

  const { tokens } = await loadActiveTokensAndConfig(dir);
  const dryRun = Boolean(opts.dryRun);
  const force = Boolean(opts.force);

  const written: string[] = [];
  const planned: string[] = [];
  const skipped: string[] = [];
  const lines: string[] = [];

  for (const pattern of selected) {
    const adapted = adaptPatternToTokens(pattern, tokens, opts.theme);
    const targetPath = opts.out
      ? path.resolve(opts.out)
      : path.join(dir, "src", "components", resolvePatternFilename(pattern.id));
    const displayPath = targetPath.startsWith(dir + path.sep)
      ? path.relative(dir, targetPath).replace(/\\/g, "/")
      : targetPath;

    let exists = false;
    try {
      await fs.access(targetPath);
      exists = true;
    } catch {
      exists = false;
    }

    if (exists && !force) {
      skipped.push(displayPath);
      lines.push(`Skipped existing ${displayPath} (pass --force to overwrite)`);
      continue;
    }

    if (dryRun) {
      planned.push(displayPath);
      lines.push(`Would ${exists ? "overwrite" : "write"} ${displayPath} (${pattern.id})`);
    } else {
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      const content = adapted.code.endsWith("\n") ? adapted.code : `${adapted.code}\n`;
      await fs.writeFile(targetPath, content, "utf8");
      written.push(displayPath);
      lines.push(`${exists ? "Overwrote" : "Wrote"} ${displayPath} (${pattern.id})`);
    }

    const shadcn = adapted.registryRefs.find((r) => r.ecosystem === "shadcn");
    const twentyFirst = adapted.registryRefs.find((r) => r.ecosystem === "21st-dev");
    const refParts: string[] = [];
    if (shadcn) refParts.push(`shadcn: ${shadcn.installCommand}`);
    if (twentyFirst) refParts.push(`21st.dev: ${twentyFirst.installCommand}`);
    if (refParts.length > 0) {
      lines.push(`  Registry: ${refParts.join(" | ")}`);
    }
    if (adapted.missingSlots.length > 0) {
      lines.push(`  Missing slots: ${adapted.missingSlots.join(", ")}`);
    }
    if (adapted.contrastWarnings.length > 0) {
      const warnSummary = adapted.contrastWarnings
        .map((w) => `${w.fgToken}/${w.bgToken} ${w.ratio.toFixed(2)}:1`)
        .join(", ");
      lines.push(`  Contrast warnings: ${warnSummary}`);
    }
  }

  if (dryRun) {
    lines.push(`Dry run: ${planned.length} planned, ${skipped.length} skipped.`);
    process.stdout.write(`${lines.join("\n")}\n`);
    return 0;
  }

  lines.push(`Done: ${written.length} written, ${skipped.length} skipped.`);
  if (written.length === 0 && skipped.length > 0 && !isAll) {
    process.stderr.write(`${lines.join("\n")}\n`);
    return 1;
  }

  process.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

async function runCheck(
  dir: string,
  format: OutputFormat,
  strict: boolean,
  failOnDrift: boolean,
  outPath?: string,
): Promise<number> {
  if (format === "tsx") {
    process.stderr.write(`Unsupported check format "${format}". Expected "text", "json", "sarif", or "md".\n`);
    return 1;
  }

  const lockfile = await readLockfile(dir);
  const scan = await scanProject(dir, lockfile ? { lockfile } : undefined);
  const diff = lockfile
    ? diffAgainstLockfile(lockfile, scan.tokens, scan.components, scan.themes)
    : undefined;

  let output: string;
  switch (format) {
    case "json":
      output = formatJson(scan);
      break;
    case "sarif":
      output = formatSarif(scan);
      break;
    case "md":
      output = formatMarkdownPR(scan, diff);
      break;
    case "text":
    default:
      output = formatTerminal(scan);
      break;
  }

  await writeOutput(output, outPath);

  const hasErrors = scan.summary.errors > 0;
  const hasStrictWarnings = strict && scan.summary.warnings > 0;
  const hasHashDrift = failOnDrift && Boolean(diff && !diff.hashMatch);

  return hasErrors || hasStrictWarnings || hasHashDrift ? 1 : 0;
}

async function runDiff(dir: string): Promise<number> {
  const lockfile = await readLockfile(dir);
  if (!lockfile) {
    process.stderr.write(`No ${LOCKFILE_FILENAME} found in ${dir}. Run "tokenlock init" first.\n`);
    return 1;
  }

  const scan = await scanProject(dir, { lockfile });
  const diff = diffAgainstLockfile(lockfile, scan.tokens, scan.components, scan.themes);

  const lines: string[] = [
    `Locked hash:  ${diff.lockedHash.slice(0, 12)}`,
    `Current hash: ${diff.currentHash.slice(0, 12)}`,
    `Status:       ${diff.hashMatch ? "match" : "drift"}`,
  ];

  if (diff.items.length > 0) {
    lines.push("");
    for (const item of diff.items) {
      const marker = item.status === "added" ? "+" : item.status === "removed" ? "-" : "~";
      const detail =
        item.status === "changed"
          ? `${item.before ?? ""} -> ${item.after ?? ""}`
          : item.status === "added"
            ? item.after ?? ""
            : item.before ?? "";
      lines.push(`  ${marker} [${item.theme}] ${item.name} (${item.category}): ${detail}`);
    }
  }

  lines.push("");
  lines.push(
    `Summary: +${diff.summary.added} added, -${diff.summary.removed} removed, ~${diff.summary.changed} changed`,
  );

  process.stdout.write(`${lines.join("\n")}\n`);
  return diff.hashMatch && diff.items.length === 0 ? 0 : 1;
}

async function runAudit(dir: string, format: OutputFormat, outPath?: string): Promise<number> {
  if (format !== "text" && format !== "json") {
    process.stderr.write(`Unsupported audit format "${format}". Expected "text" or "json".\n`);
    return 1;
  }

  const lockfile = await readLockfile(dir);
  const scan = await scanProject(dir, lockfile ? { lockfile } : undefined);
  const output =
    format === "json"
      ? JSON.stringify(
          {
            dir,
            minContrastAA: scan.config.minContrastAA,
            contrastFailures: scan.summary.contrastFailures,
            results: scan.contrast,
          },
          null,
          2,
        )
      : formatContrastTable(scan.contrast);

  await writeOutput(output, outPath);
  return scan.summary.contrastFailures > 0 ? 1 : 0;
}

async function runFix(dir: string, dryRun: boolean): Promise<number> {
  const lockfile = await readLockfile(dir);
  const result = await applyAutoFixes(dir, {
    dryRun,
    lockfile: lockfile ?? undefined,
  });

  const label = dryRun ? "Dry run" : "Applied";
  const lines: string[] = [
    `${label}: ${result.replacements} replacement(s) across ${result.filesModified} file(s).`,
  ];

  for (const change of result.changes) {
    lines.push(`  ${change.file}:${change.line} [${change.rule}] ${change.from} -> ${change.to}`);
  }

  process.stdout.write(`${lines.join("\n")}\n`);
  return 0;
}

const VALID_PATTERN_CATEGORIES = new Set<PatternCategory>([
  "action",
  "form",
  "data",
  "navigation",
  "feedback",
  "overlay",
  "layout",
]);

async function loadActiveTokensAndConfig(dir: string) {
  const config = await loadConfig(dir);
  const lockfile = await readLockfile(dir);
  if (lockfile) {
    return { config, lockfile, tokens: lockfile.tokens, themes: lockfile.themes };
  }
  const scan = await scanProject(dir, { config });
  const transient = createLockfile({
    source: scan.config.url ?? dir,
    themes: scan.themes,
    tokens: scan.tokens,
    components: scan.components,
  });
  return { config: scan.config, lockfile: transient, tokens: scan.tokens, themes: scan.themes };
}

function formatPatternText(adapted: AdaptedPattern): string {
  const lines: string[] = [
    `${adapted.name} (${adapted.patternId})`,
    `  Category: ${adapted.category}`,
    `  Theme:    ${adapted.theme}`,
    `  States:   ${adapted.states.join(", ")}`,
  ];

  if (adapted.missingSlots.length > 0) {
    lines.push(`  Unmatched slots: ${adapted.missingSlots.join(", ")}`);
  }

  if (adapted.resolvedTokens.length > 0) {
    lines.push("", "Token bindings:");
    for (const slot of adapted.resolvedTokens) {
      const value = slot.resolvedValue ? ` = ${slot.resolvedValue}` : "";
      const flag = slot.matched ? "matched" : "fallback";
      lines.push(`  ${slot.slot.padEnd(18)} ${slot.cssVar}${value} (${flag})`);
    }
  }

  if (adapted.contrastWarnings.length > 0) {
    lines.push("", "Contrast warnings:");
    for (const w of adapted.contrastWarnings) {
      const hint = w.suggestedFg ? ` -> ${w.suggestedFg}` : "";
      lines.push(`  ${w.fgToken} on ${w.bgToken}: ${w.ratio.toFixed(2)}:1${hint}`);
    }
  }

  if (adapted.accessibilityNotes.length > 0) {
    lines.push("", "Accessibility:");
    for (const note of adapted.accessibilityNotes) {
      lines.push(`  - ${note}`);
    }
  }

  if (adapted.registryRefs.length > 0) {
    lines.push("", "Registries:");
    for (const ref of adapted.registryRefs) {
      lines.push(`  - ${ref.name} (${ref.ecosystem}): ${ref.installCommand}`);
    }
  }

  lines.push("", "```tsx", adapted.code.trimEnd(), "```");
  return lines.join("\n");
}

function formatQualityText(result: QualityAuditResult): string {
  const lines: string[] = [
    `Quality score: ${result.summary.score}/100`,
    `Files scanned: ${result.summary.filesScanned}`,
    `Findings:      ${result.summary.totalFindings} (${result.summary.errors} errors, ${result.summary.warnings} warnings, ${result.summary.info} info)`,
  ];

  if (result.findings.length > 0) {
    lines.push("");
    for (const finding of result.findings) {
      lines.push(
        `  ${finding.file}:${finding.line}:${finding.column} [${finding.severity}] ${finding.rule}: ${finding.message}`,
      );
      lines.push(`    -> ${finding.suggestion}`);
    }
  }

  return lines.join("\n");
}

async function runPatterns(
  dir: string,
  options: {
    category?: string;
    query?: string;
    theme?: string;
    live: boolean;
    offline: boolean;
    format: OutputFormat;
    outPath?: string;
  },
): Promise<number> {
  if (options.format !== "text" && options.format !== "json") {
    process.stderr.write(`Unsupported patterns format "${options.format}". Expected "text" or "json".\n`);
    return 1;
  }

  let validCategory: PatternCategory | undefined;
  if (options.category) {
    if (!VALID_PATTERN_CATEGORIES.has(options.category as PatternCategory)) {
      process.stderr.write(
        `Invalid --category "${options.category}". Expected one of: ${[...VALID_PATTERN_CATEGORIES].join(", ")}.\n`,
      );
      return 1;
    }
    validCategory = options.category as PatternCategory;
  }

  const { config, tokens } = await loadActiveTokensAndConfig(dir);
  const query = options.query ?? "";
  const liveRequested = options.live && !options.offline;
  const lookup = await lookupRegistry(query, {
    category: validCategory,
    config: config.registry,
    live: liveRequested,
  });
  const adapted = lookup.patterns.map((pattern) =>
    adaptPatternToTokens(pattern, tokens, options.theme),
  );
  const registryStatus = getRegistryStatus(config.registry);
  const componentsJson = buildComponentsJsonSnippet();

  if (options.format === "json") {
    const payload = {
      dir,
      theme: options.theme ?? null,
      category: validCategory ?? null,
      query,
      patterns: adapted,
      registries: OPEN_REGISTRIES,
      componentsJson,
      registryStatus,
      lookup,
    };
    await writeOutput(JSON.stringify(payload, null, 2), options.outPath);
    return 0;
  }

  const lines: string[] = [];
  if (adapted.length === 0) {
    lines.push("No matching component patterns found.");
  } else {
    lines.push("ID                 CATEGORY     NAME                  STATES                                SLOTS");
    for (const p of adapted) {
      const matchedCount = p.resolvedTokens.filter((t) => t.matched).length;
      const totalCount = p.resolvedTokens.length;
      lines.push(
        `${p.patternId.padEnd(18)} ${p.category.padEnd(12)} ${p.name.padEnd(21)} ${p.states.join(",").slice(0, 36).padEnd(37)} ${matchedCount}/${totalCount}`,
      );
    }
  }

  lines.push("", "Open registries:");
  for (const reg of OPEN_REGISTRIES) {
    lines.push(`  - ${reg.name} (${reg.namespace}): ${reg.url}`);
  }

  if (lookup.errors.length > 0) {
    lines.push("", "Registry lookup notices:");
    for (const err of lookup.errors) {
      lines.push(`  - ${err}`);
    }
  }

  lines.push(
    "",
    `Registry mode: ${lookup.liveUsed ? "live" : "offline"} (config.registry.offline=${registryStatus.offline}, apiKey=${registryStatus.configured ? "configured" : "not set"} via ${registryStatus.envVar})`,
  );

  await writeOutput(lines.join("\n"), options.outPath);
  return 0;
}

async function runPattern(
  dir: string,
  id: string | undefined,
  options: {
    theme?: string;
    format: OutputFormat;
    outPath?: string;
  },
): Promise<number> {
  if (options.format !== "text" && options.format !== "json" && options.format !== "tsx") {
    process.stderr.write(`Unsupported pattern format "${options.format}". Expected "text", "json", or "tsx".\n`);
    return 1;
  }

  const available = listPatterns().map((p) => p.id);
  if (!id) {
    process.stderr.write(`Missing pattern id. Usage: tokenlock pattern <id>\nAvailable: ${available.join(", ")}\n`);
    return 1;
  }

  const pattern = getPattern(id);
  if (!pattern) {
    process.stderr.write(`Pattern "${id}" not found.\nAvailable: ${available.join(", ")}\n`);
    return 1;
  }

  const { tokens } = await loadActiveTokensAndConfig(dir);
  const adapted = adaptPatternToTokens(pattern, tokens, options.theme);

  let output: string;
  if (options.format === "tsx") {
    output = adapted.code;
  } else if (options.format === "json") {
    output = JSON.stringify(adapted, null, 2);
  } else {
    output = formatPatternText(adapted);
  }

  await writeOutput(output, options.outPath);
  return 0;
}

async function runQuality(
  dir: string,
  options: {
    format: OutputFormat;
    strict: boolean;
    outPath?: string;
  },
): Promise<number> {
  if (options.format !== "text" && options.format !== "json") {
    process.stderr.write(`Unsupported quality format "${options.format}". Expected "text" or "json".\n`);
    return 1;
  }

  const { config, themes } = await loadActiveTokensAndConfig(dir);
  const result = await auditProjectQuality(dir, { config, themes });

  const output = options.format === "json" ? JSON.stringify(result, null, 2) : formatQualityText(result);
  await writeOutput(output, options.outPath);

  const hasErrors = result.summary.errors > 0;
  const hasStrictWarnings = options.strict && result.summary.warnings > 0;
  return hasErrors || hasStrictWarnings ? 1 : 0;
}

async function runStudio(dir: string, port: number): Promise<number> {
  const handle = await startStudioServer({ dir, port });
  process.stdout.write(
    [
      `TokenLock Web:    ${handle.url}/`,
      `TokenLock Studio: ${handle.url}/studio`,
      `Project:          ${dir}`,
      "",
    ].join("\n"),
  );

  await new Promise<void>((resolve) => {
    const shutdown = () => {
      process.removeListener("SIGINT", shutdown);
      process.removeListener("SIGTERM", shutdown);
      void handle.close().finally(() => resolve());
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  });

  return 0;
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args.errors.length > 0) {
    for (const err of args.errors) {
      process.stderr.write(`Error: ${err}\n`);
    }
    process.stderr.write("Run \"tokenlock help\" for usage.\n");
    process.exitCode = 1;
    return;
  }

  if (args.version) {
    process.stdout.write(`${await readVersion()}\n`);
    return;
  }

  if (args.help || args.command === "" || args.command === "help") {
    process.stdout.write(`${getHelpText()}\n`);
    return;
  }

  const targetDir = path.resolve(args.dir ?? process.cwd());

  switch (args.command) {
    case "init":
      process.exitCode = await runInit(targetDir, args.url, args.agents);
      break;
    case "setup":
      process.exitCode = await runSetup(targetDir);
      break;
    case "add":
      process.exitCode = await runAdd(targetDir, args.subarg, {
        theme: args.theme,
        out: args.out,
        dryRun: args.dryRun,
        force: args.force,
      });
      break;
    case "check":
      process.exitCode = await runCheck(
        targetDir,
        args.format ?? "text",
        args.strict,
        args.failOnDrift,
        args.out,
      );
      break;
    case "diff":
      process.exitCode = await runDiff(targetDir);
      break;
    case "audit":
      process.exitCode = await runAudit(targetDir, args.format ?? "text", args.out);
      break;
    case "fix":
      process.exitCode = await runFix(targetDir, args.dryRun);
      break;
    case "patterns":
      process.exitCode = await runPatterns(targetDir, {
        category: args.category,
        query: args.query ?? args.subarg,
        theme: args.theme,
        live: args.live,
        offline: args.offline,
        format: args.format ?? "text",
        outPath: args.out,
      });
      break;
    case "pattern":
      process.exitCode = await runPattern(targetDir, args.subarg, {
        theme: args.theme,
        format: args.format ?? "text",
        outPath: args.out,
      });
      break;
    case "quality":
      process.exitCode = await runQuality(targetDir, {
        format: args.format ?? "text",
        strict: args.strict,
        outPath: args.out,
      });
      break;
    case "mcp":
      // Zero stdout writes before JSON-RPC stdio transport attaches.
      await startTokenLockMcpServer(targetDir);
      break;
    case "studio":
      process.exitCode = await runStudio(targetDir, args.port ?? 4173);
      break;
    default:
      process.stderr.write(`Unknown command: ${args.command}\n`);
      process.stderr.write("Run \"tokenlock help\" for usage.\n");
      process.exitCode = 1;
      break;
  }
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Error: ${message}\n`);
  process.exitCode = 1;
});
