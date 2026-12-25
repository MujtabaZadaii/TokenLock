import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  COMPONENT_PATTERNS,
  TOKENLOCK_BLOCK_END,
  TOKENLOCK_BLOCK_START,
  adaptAllPatterns,
  createLockfile,
  generateAgentRules,
  generateCursorMdc,
  generateMcpPromptMessages,
  resolvePatternFilename,
  upsertManagedSection,
} from "../dist/index.js";

const SAMPLE_TOKENS = [
  { name: "--bg-canvas", value: "#0b0d10", resolvedValue: "#0b0d10", theme: "dark", category: "color", source: "globals.css", line: 1 },
  { name: "--bg-surface", value: "#14171c", resolvedValue: "#14171c", theme: "dark", category: "color", source: "globals.css", line: 2 },
  { name: "--bg-elevated", value: "#1d2229", resolvedValue: "#1d2229", theme: "dark", category: "color", source: "globals.css", line: 3 },
  { name: "--text-primary", value: "#f3f4f6", resolvedValue: "#f3f4f6", theme: "dark", category: "color", source: "globals.css", line: 4 },
  { name: "--text-secondary", value: "#a1a8b3", resolvedValue: "#a1a8b3", theme: "dark", category: "color", source: "globals.css", line: 5 },
  { name: "--text-muted", value: "#8b93a0", resolvedValue: "#8b93a0", theme: "dark", category: "color", source: "globals.css", line: 6 },
  { name: "--border-subtle", value: "#262c36", resolvedValue: "#262c36", theme: "dark", category: "color", source: "globals.css", line: 7 },
  { name: "--border-strong", value: "#37404e", resolvedValue: "#37404e", theme: "dark", category: "color", source: "globals.css", line: 8 },
  { name: "--accent-primary", value: "#2563eb", resolvedValue: "#2563eb", theme: "dark", category: "color", source: "globals.css", line: 9 },
  { name: "--accent-ink", value: "#ffffff", resolvedValue: "#ffffff", theme: "dark", category: "color", source: "globals.css", line: 10 },
  { name: "--status-danger", value: "#dc2626", resolvedValue: "#dc2626", theme: "dark", category: "color", source: "globals.css", line: 11 },
  { name: "--status-ok", value: "#16a34a", resolvedValue: "#16a34a", theme: "dark", category: "color", source: "globals.css", line: 12 },
  { name: "--radius-md", value: "8px", resolvedValue: "8px", theme: "dark", category: "radius", source: "globals.css", line: 13 },
];

const SAMPLE_COMPONENTS = [
  {
    name: "PrimaryButton",
    file: "src/components/PrimaryButton.tsx",
    line: 3,
    exportType: "named-function",
    props: [{ name: "variant", type: '"solid" | "ghost"', required: false, values: ["solid", "ghost"] }],
  },
];

function makeLockfile() {
  return createLockfile({
    source: "globals.css",
    themes: ["dark", "light"],
    tokens: SAMPLE_TOKENS,
    components: SAMPLE_COMPONENTS,
  });
}

describe("resolvePatternFilename", () => {
  it("converts kebab-case pattern IDs to PascalCase .tsx filenames", () => {
    assert.equal(resolvePatternFilename("button"), "Button.tsx");
    assert.equal(resolvePatternFilename("data-table"), "DataTable.tsx");
    assert.equal(resolvePatternFilename("command-palette"), "CommandPalette.tsx");
    assert.equal(resolvePatternFilename("empty-state"), "EmptyState.tsx");
    assert.equal(resolvePatternFilename("error-card"), "ErrorCard.tsx");
    assert.equal(resolvePatternFilename("skeleton-loader"), "SkeletonLoader.tsx");
    assert.equal(resolvePatternFilename("filter-toolbar"), "FilterToolbar.tsx");
    assert.equal(resolvePatternFilename("data-table.tsx"), "DataTable.tsx");
  });

  it("handles whitespace and empty inputs safely", () => {
    assert.equal(resolvePatternFilename("  form_field  "), "FormField.tsx");
    assert.equal(resolvePatternFilename("   "), "Component.tsx");
  });
});

describe("generateAgentRules", () => {
  it("includes managed markers, all 12 blueprint IDs, CLI, registries, MCP tools, snapshot, and no em-dashes", () => {
    const lockfile = makeLockfile();
    const patterns = adaptAllPatterns(SAMPLE_TOKENS, "dark");
    const md = generateAgentRules({ lockfile, patterns, hasMcp: true });

    assert.ok(md.startsWith(TOKENLOCK_BLOCK_START));
    assert.ok(md.endsWith(TOKENLOCK_BLOCK_END));
    assert.equal(md.includes("\u2014"), false, "Must not contain em-dashes");

    for (const pattern of COMPONENT_PATTERNS) {
      assert.ok(md.includes(`\`${pattern.id}\``), `Missing pattern id ${pattern.id}`);
    }

    for (const expected of [
      "tokenlock add <id> --dir .",
      "tokenlock patterns",
      "tokenlock pattern <id>",
      "tokenlock check --dir .",
      "tokenlock quality --dir .",
      "21st.dev",
      "TWENTY_FIRST_API_KEY",
      "shadcn",
      "get_design_tokens",
      "search_component_patterns",
      "get_component_blueprint",
      "validate_snippet",
      "audit_component_quality",
      "DESIGN.md",
      "PATTERNS.md",
      lockfile.hash.slice(0, 12),
      "PrimaryButton",
      "dark",
      "light",
    ]) {
      assert.ok(md.includes(expected), `Expected output to include: ${expected}`);
    }
  });

  it("falls back to catalog blueprints when patterns are omitted and notes when MCP is disconnected", () => {
    const lockfile = makeLockfile();
    const md = generateAgentRules({ lockfile, hasMcp: false });
    assert.equal(COMPONENT_PATTERNS.length, 12);
    for (const pattern of COMPONENT_PATTERNS) {
      assert.ok(md.includes(`\`${pattern.id}\``));
    }
    assert.ok(md.includes("connected later"));
    assert.equal(md.includes("\u2014"), false);
  });
});

describe("generateCursorMdc", () => {
  it("wraps rule block with valid YAML frontmatter and alwaysApply: true", () => {
    const lockfile = makeLockfile();
    const mdc = generateCursorMdc({ lockfile });

    assert.ok(mdc.startsWith("---\n"));
    assert.ok(mdc.includes("description: TokenLock design token, component blueprint, and UI quality enforcement"));
    assert.ok(mdc.includes("globs: **/*.{tsx,jsx,ts,js,css}"));
    assert.ok(mdc.includes("alwaysApply: true"));
    assert.ok(mdc.includes("\n---\n\n" + TOKENLOCK_BLOCK_START));
    assert.ok(mdc.trimEnd().endsWith(TOKENLOCK_BLOCK_END));
    assert.equal(mdc.includes("\u2014"), false);
  });
});

describe("upsertManagedSection", () => {
  const blockV1 = `${TOKENLOCK_BLOCK_START}\nrule v1\n${TOKENLOCK_BLOCK_END}`;
  const blockV2 = `${TOKENLOCK_BLOCK_START}\nrule v2\nline 2\n${TOKENLOCK_BLOCK_END}`;

  it("creates a fresh file when existing content is empty or whitespace", () => {
    assert.equal(upsertManagedSection("", blockV1), `${blockV1}\n`);
    assert.equal(upsertManagedSection("   \n\t", blockV1), `${blockV1}\n`);
  });

  it("appends managed block while preserving existing prose verbatim", () => {
    const existing = "# Project Notes\n\nKeep this paragraph intact.";
    const result = upsertManagedSection(existing, blockV1);
    assert.equal(result, `${existing}\n\n${blockV1}\n`);
    assert.equal(upsertManagedSection(result, blockV1), result);
  });

  it("replaces managed block in-place preserving surrounding LF prose and is idempotent", () => {
    const existing = `# Top\n\nBefore note.\n\n${blockV1}\n\nAfter note.\n`;
    const updated = upsertManagedSection(existing, blockV2);
    assert.equal(updated, `# Top\n\nBefore note.\n\n${blockV2}\n\nAfter note.\n`);
    assert.equal(upsertManagedSection(updated, blockV2), updated);
  });

  it("replaces managed block in-place preserving CRLF line endings", () => {
    const existing = `# Top\r\n\r\nBefore.\r\n\r\n${TOKENLOCK_BLOCK_START}\r\nold\r\n${TOKENLOCK_BLOCK_END}\r\n\r\nAfter.\r\n`;
    const updated = upsertManagedSection(existing, blockV2);
    const expected = `# Top\r\n\r\nBefore.\r\n\r\n${TOKENLOCK_BLOCK_START}\r\nrule v2\r\nline 2\r\n${TOKENLOCK_BLOCK_END}\r\n\r\nAfter.\r\n`;
    assert.equal(updated, expected);
    assert.equal(upsertManagedSection(updated, blockV2), updated);
  });
});

describe("generateMcpPromptMessages", () => {
  it("generates grounded build instructions with blueprints, tokens, registry refs, and verification steps", () => {
    const lockfile = makeLockfile();
    const patterns = adaptAllPatterns(SAMPLE_TOKENS, "dark").filter(
      (p) => p.patternId === "data-table" || p.patternId === "filter-toolbar",
    );
    const prompt = generateMcpPromptMessages("build", {
      goal: "Build a billing invoices table with search",
      category: "data",
      theme: "dark",
      patterns,
      lockfile,
    });

    assert.ok(prompt.includes("build_ui_component"));
    assert.ok(prompt.includes("Build a billing invoices table with search"));
    assert.ok(prompt.includes("`data-table`"));
    assert.ok(prompt.includes("DataTable.tsx"));
    assert.ok(prompt.includes("`filter-toolbar`"));
    assert.ok(prompt.includes("npx shadcn@latest add table"));
    assert.ok(prompt.includes("21st-dev/cli"));
    assert.ok(prompt.includes(lockfile.hash.slice(0, 12)));
    assert.ok(prompt.includes("validate_snippet"));
    assert.ok(prompt.includes("audit_component_quality"));
    assert.equal(prompt.includes("\u2014"), false);
  });

  it("generates grounded upgrade instructions including source code and filename", () => {
    const lockfile = makeLockfile();
    const patterns = adaptAllPatterns(SAMPLE_TOKENS, "dark").filter(
      (p) => p.patternId === "button",
    );
    const legacyCode = `export const OldBtn = () => <button style={{ background: "#ff00ff" }}>Go</button>;`;
    const prompt = generateMcpPromptMessages("upgrade", {
      filename: "src/components/OldBtn.tsx",
      code: legacyCode,
      patterns,
      lockfile,
    });

    assert.ok(prompt.includes("upgrade_legacy_component"));
    assert.ok(prompt.includes("src/components/OldBtn.tsx"));
    assert.ok(prompt.includes(legacyCode));
    assert.ok(prompt.includes("`button`"));
    assert.ok(prompt.includes("Button.tsx"));
    assert.ok(prompt.includes("validate_snippet"));
    assert.ok(prompt.includes("audit_component_quality"));
    assert.equal(prompt.includes("\u2014"), false);
  });
});
