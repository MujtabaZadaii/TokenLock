import { COMPONENT_PATTERNS, OPEN_REGISTRIES } from "./patterns/catalog.js";
import type {
  AdaptedPattern,
  Lockfile,
  OpenRegistryInfo,
  PatternRegistryRef,
} from "./types.js";

export const TOKENLOCK_BLOCK_START = "<!-- tokenlock:start -->";
export const TOKENLOCK_BLOCK_END = "<!-- tokenlock:end -->";

const CURSOR_MDC_FRONTMATTER = [
  "---",
  "description: TokenLock design token, component blueprint, and UI quality enforcement",
  "globs: **/*.{tsx,jsx,ts,js,css}",
  "alwaysApply: true",
  "---",
].join("\n");

export interface GenerateAgentRulesInput {
  lockfile: Lockfile;
  patterns?: AdaptedPattern[];
  registries?: readonly OpenRegistryInfo[];
  hasMcp?: boolean;
}

export interface GenerateMcpPromptArgs {
  goal?: string;
  code?: string;
  filename?: string;
  category?: string;
  theme?: string;
  patterns: AdaptedPattern[];
  lockfile: Lockfile;
}

interface PatternRow {
  id: string;
  category: string;
  states: string[];
  registryRefs: PatternRegistryRef[];
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/`/g, "\\`").replace(/\r?\n/g, " ");
}

function normalizeEol(text: string, eol: "\n" | "\r\n"): string {
  const lf = text.replace(/\r\n/g, "\n");
  return eol === "\r\n" ? lf.replace(/\n/g, "\r\n") : lf;
}

function formatRegistryCommands(refs: PatternRegistryRef[]): string {
  const shadcn = refs.find((r) => r.ecosystem === "shadcn");
  const twentyFirst = refs.find((r) => r.ecosystem === "21st-dev");
  const parts: string[] = [];
  if (shadcn) parts.push(`\`${escapeCell(shadcn.installCommand)}\``);
  if (twentyFirst) parts.push(`\`${escapeCell(twentyFirst.installCommand)}\``);
  if (parts.length === 0 && refs[0]) {
    parts.push(`\`${escapeCell(refs[0].installCommand)}\``);
  }
  return parts.length > 0 ? parts.join(" / ") : "-";
}

function summarizeComponents(lockfile: Lockfile): string {
  if (lockfile.components.length === 0) return "none locked";
  const limit = 20;
  const shown = lockfile.components.slice(0, limit).map((c) => `\`${escapeCell(c.name)}\``);
  const extra = lockfile.components.length - shown.length;
  return extra > 0 ? `${shown.join(", ")} (+${extra} more)` : shown.join(", ");
}

function summarizeTokenNames(lockfile: Lockfile, limit = 16): string {
  const uniqueNames = Array.from(new Set(lockfile.tokens.map((t) => t.name)));
  if (uniqueNames.length === 0) return "none locked";
  const shown = uniqueNames.slice(0, limit).map((n) => `\`${n}\``);
  const extra = uniqueNames.length - shown.length;
  return extra > 0 ? `${shown.join(", ")} (+${extra} more)` : shown.join(", ");
}

function toPatternRows(patterns?: AdaptedPattern[]): PatternRow[] {
  if (patterns && patterns.length > 0) {
    return patterns.map((p) => ({
      id: p.patternId,
      category: p.category,
      states: p.states,
      registryRefs: p.registryRefs,
    }));
  }
  return COMPONENT_PATTERNS.map((p) => ({
    id: p.id,
    category: p.category,
    states: p.states,
    registryRefs: p.registryRefs,
  }));
}

/**
 * Converts a kebab-case pattern id (for example `data-table`) into a
 * PascalCase TSX filename (for example `DataTable.tsx`).
 */
export function resolvePatternFilename(patternId: string): string {
  const cleaned = patternId.trim().replace(/\.tsx$/i, "");
  const parts = cleaned.split(/[^a-zA-Z0-9]+/).filter(Boolean);
  if (parts.length === 0) return "Component.tsx";
  const pascal = parts
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join("");
  return `${pascal}.tsx`;
}

/**
 * Generates the single-source-of-truth Markdown enforcement block wrapped in
 * TokenLock managed section markers for AGENTS.md, CLAUDE.md, and rule files.
 */
export function generateAgentRules(input: GenerateAgentRulesInput): string {
  const { lockfile } = input;
  const rows = toPatternRows(input.patterns);
  const registries =
    input.registries && input.registries.length > 0 ? input.registries : OPEN_REGISTRIES;
  const registryNames = registries.map((r) => r.name).join(", ");
  const hasMcp = input.hasMcp ?? true;
  const themes = lockfile.themes.length > 0 ? lockfile.themes.map((t) => `\`${escapeCell(t)}\``).join(", ") : "`default`";
  const hashPrefix = lockfile.hash.slice(0, 12);

  const mcpHeading = hasMcp
    ? "- **MCP loop (use first when connected):**"
    : "- **MCP loop (if `@mujtabazadaii/tokenlock-mcp` is connected later):**";

  const lines: string[] = [
    TOKENLOCK_BLOCK_START,
    "## TokenLock Design System Enforcement",
    "",
    "Never build barebones or generic UI from scratch. Inspect locked contracts in `DESIGN.md` and `PATTERNS.md`, then start from the researched component blueprints below or verified registries (" +
      registryNames +
      ").",
    "",
    "### Project Snapshot",
    `- Lock hash: \`${hashPrefix}\``,
    `- Themes: ${themes}`,
    `- Tokens: ${lockfile.tokens.length} locked`,
    `- Components (${lockfile.components.length}): ${summarizeComponents(lockfile)}`,
    "- Reference docs: `DESIGN.md` (locked tokens and prop contracts), `PATTERNS.md` (full token-adapted TSX blueprints)",
    "",
    "### Required Workflow",
    `${mcpHeading} call \`get_design_tokens\` -> \`search_component_patterns\` / \`get_component_blueprint\` -> adapt strictly to locked tokens -> verify with \`validate_snippet\` and \`audit_component_quality\` (target: 0 drift errors, quality score >= 95).`,
    "- **CLI fallback:** `tokenlock add <id> --dir .` (scaffolds token-bound `.tsx` into `src/components/`), `tokenlock patterns`, `tokenlock pattern <id>`, `tokenlock check --dir .`, `tokenlock quality --dir .`.",
    '- **External registries:** `npx shadcn@latest add <name>` and `npx @21st-dev/cli@latest find "<query>"` (or browse `https://21st.dev/community/components?q=<query>`). Keep `TWENTY_FIRST_API_KEY` in environment variables only; never commit secrets.',
    "",
    "### Component Blueprints",
    "| ID | Category | File | Registry Command (shadcn / 21st.dev) | Required States |",
    "| --- | --- | --- | --- | --- |",
  ];

  for (const row of rows) {
    const file = resolvePatternFilename(row.id);
    const states = row.states.map((s) => `\`${escapeCell(s)}\``).join(", ");
    lines.push(
      `| \`${escapeCell(row.id)}\` | \`${escapeCell(row.category)}\` | \`${file}\` | ${formatRegistryCommands(row.registryRefs)} | ${states} |`,
    );
  }

  lines.push(
    "",
    "### Hard Rules",
    "- No raw hex, `rgb()`, `hsl()`, or `oklch()` color literals outside token source files.",
    "- No fabricated `var(--name)` custom properties missing from `tokens.lock.json`.",
    "- No Tailwind arbitrary bracket values (for example `p-[17px]`, `rounded-[9px]`, `bg-[#...]`).",
    "- Pass only declared component props and listed union values.",
    "- Maintain WCAG 2.1 AA contrast (>= 4.5:1 normal text, >= 3.0:1 large text) across themes.",
    "- Never use `outline-none` without `focus-visible:ring-2`.",
    "- Include loading, empty, and error states where relevant.",
    "- Set `aria-label` on icon-only buttons.",
    "- No purple/pink SaaS glows and no inline layout hacks (`style={{ display: \"flex\", ... }}`).",
    TOKENLOCK_BLOCK_END,
  );

  return lines.join("\n");
}

/**
 * Wraps the TokenLock agent rule block in Cursor `.cursor/rules/tokenlock.mdc`
 * YAML frontmatter with `alwaysApply: true`.
 */
export function generateCursorMdc(input: GenerateAgentRulesInput): string {
  return `${CURSOR_MDC_FRONTMATTER}\n\n${generateAgentRules(input)}\n`;
}

/**
 * Inserts or replaces the managed TokenLock block inside an existing markdown
 * or rule file while preserving surrounding content and line endings verbatim.
 */
export function upsertManagedSection(existingContent: string, newBlock: string): string {
  const usesCrlf = existingContent.includes("\r\n");
  const eol: "\n" | "\r\n" = usesCrlf ? "\r\n" : "\n";

  const rawBlock =
    newBlock.includes(TOKENLOCK_BLOCK_START) && newBlock.includes(TOKENLOCK_BLOCK_END)
      ? newBlock.trim()
      : `${TOKENLOCK_BLOCK_START}\n${newBlock.trim()}\n${TOKENLOCK_BLOCK_END}`;
  const block = normalizeEol(rawBlock, eol);

  if (existingContent.trim().length === 0) {
    return `${block}\n`;
  }

  const startIdx = existingContent.indexOf(TOKENLOCK_BLOCK_START);
  const endIdx =
    startIdx === -1
      ? -1
      : existingContent.indexOf(TOKENLOCK_BLOCK_END, startIdx + TOKENLOCK_BLOCK_START.length);

  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existingContent.slice(0, startIdx);
    const after = existingContent.slice(endIdx + TOKENLOCK_BLOCK_END.length);
    return `${before}${block}${after}`;
  }

  if (existingContent.endsWith(`${eol}${eol}`)) {
    return `${existingContent}${block}${eol}`;
  }
  if (existingContent.endsWith(eol)) {
    return `${existingContent}${eol}${block}${eol}`;
  }
  return `${existingContent}${eol}${eol}${block}${eol}`;
}

/**
 * Builds structured prompt instructions for MCP `build_ui_component` and
 * `upgrade_legacy_component` prompts grounded in matched blueprints and tokens.
 */
export function generateMcpPromptMessages(
  kind: "build" | "upgrade",
  args: GenerateMcpPromptArgs,
): string {
  const { lockfile, patterns } = args;
  const themeLabel = args.theme ?? (lockfile.themes[0] || "default");
  const hashPrefix = lockfile.hash.slice(0, 12);

  const header =
    kind === "build"
      ? "Task: Build a new token-bound UI component (`build_ui_component`)."
      : "Task: Upgrade an existing legacy UI component to TokenLock standards (`upgrade_legacy_component`).";

  const lines: string[] = [header, ""];

  if (args.goal) {
    lines.push(`Goal: ${args.goal.trim()}`);
  }
  if (args.filename) {
    lines.push(`Target file: \`${args.filename.trim()}\``);
  }
  if (args.category) {
    lines.push(`Category: \`${args.category.trim()}\``);
  }
  lines.push(`Active theme: \`${themeLabel}\``);
  lines.push("");

  lines.push(
    "Locked Design System Snapshot:",
    `- Lock hash: \`${hashPrefix}\``,
    `- Themes: ${lockfile.themes.length > 0 ? lockfile.themes.map((t) => `\`${t}\``).join(", ") : "`default`"}`,
    `- Tokens (${lockfile.tokens.length}): ${summarizeTokenNames(lockfile)}`,
    `- Locked components: ${summarizeComponents(lockfile)}`,
    "",
  );

  lines.push("Matched Blueprints:");
  if (patterns.length === 0) {
    lines.push(
      "- No exact blueprint matched. Run `search_component_patterns` or check `npx shadcn@latest add <name>` / `npx @21st-dev/cli@latest find \"<query>\"`.",
    );
  } else {
    for (const p of patterns) {
      const file = resolvePatternFilename(p.patternId);
      const tokenVars = p.resolvedTokens
        .slice(0, 6)
        .map((t) => `\`${t.cssVar}\``)
        .join(", ");
      const refs = formatRegistryCommands(p.registryRefs);
      lines.push(
        `- \`${p.patternId}\` (${p.name}, category \`${p.category}\`, file \`${file}\`): states [${p.states.join(", ")}]; tokens [${tokenVars}]; registry ${refs}.`,
      );
      if (p.accessibilityNotes.length > 0) {
        lines.push(`  Accessibility: ${p.accessibilityNotes.join(" ")}`);
      }
      if (p.missingSlots.length > 0) {
        lines.push(`  Missing slots to confirm: ${p.missingSlots.join(", ")}`);
      }
    }
  }
  lines.push("");

  if (kind === "upgrade" && args.code) {
    lines.push(
      "Existing Component Source:",
      "```tsx",
      args.code.trimEnd(),
      "```",
      "",
      "Upgrade instructions:",
      "- Replace raw colors, arbitrary Tailwind values, inline layout hacks, and fabricated CSS variables with locked tokens.",
      "- Preserve component public behavior while bringing props, ARIA labels, focus-visible rings, and loading/empty/error states up to blueprint quality.",
      "",
    );
  } else if (kind === "build") {
    lines.push(
      "Build instructions:",
      "- Start from the closest matched blueprint above (or install via shadcn/ui / 21st.dev) instead of writing a barebones element.",
      "- Use only locked CSS variables and declared component props; include loading, empty, error, disabled, and focus-visible states where relevant.",
      "- Add `aria-label` on icon-only buttons, avoid purple/pink SaaS glows, and target WCAG 2.1 AA contrast (>= 4.5:1).",
      "",
    );
  }

  lines.push(
    "Verification (required before finishing):",
    "1. Call `validate_snippet` on the final TSX code and resolve every drift error (target: 0 errors).",
    "2. Call `audit_component_quality` on the final TSX code and resolve findings until score >= 95.",
    "3. CLI fallback if MCP is unavailable: run `tokenlock check --dir .` and `tokenlock quality --dir .`.",
  );

  return lines.join("\n");
}
