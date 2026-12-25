import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  COMPONENT_PATTERNS,
  OPEN_REGISTRIES,
  adaptAllPatterns,
  adaptPatternToTokens,
  auditComponentQuality,
  auditProjectQuality,
  buildComponentsJsonSnippet,
  createLockfile,
  generateDesignMd,
  generatePatternsMd,
  getPattern,
  getRegistryStatus,
  listPatterns,
  lookupRegistry,
  searchPatterns,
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

  { name: "--bg-surface", value: "#ffffff", resolvedValue: "#ffffff", theme: "light", category: "color", source: "globals.css", line: 20 },
  { name: "--text-primary", value: "#111827", resolvedValue: "#111827", theme: "light", category: "color", source: "globals.css", line: 21 },
];

const EXPECTED_IDS = [
  "button",
  "form-field",
  "data-table",
  "command-palette",
  "empty-state",
  "error-card",
  "dialog",
  "stats-card",
  "tabs",
  "skeleton-loader",
  "filter-toolbar",
  "toast",
];

describe("pattern catalog", () => {
  it("exposes all 12 curated blueprints with valid categories and verified registry URLs", () => {
    const all = listPatterns();
    assert.equal(all.length, 12);
    assert.equal(COMPONENT_PATTERNS.length, 12);
    const ids = all.map((p) => p.id);
    for (const id of EXPECTED_IDS) {
      assert.ok(ids.includes(id), `Missing blueprint ${id}`);
      const p = getPattern(id);
      assert.ok(p, `getPattern(${id}) should return blueprint`);
      assert.ok(p.templateTsx.length > 50);
      assert.ok(p.registryRefs.length >= 1);
      for (const ref of p.registryRefs) {
        assert.ok(ref.url.startsWith("https://"), `Expected https URL on ${id}`);
        assert.equal(
          /21st\.dev\/r\/(?!<user>)/.test(ref.url),
          false,
          `Hardcoded fake 21st.dev/r/ URL found on ${id}: ${ref.url}`,
        );
        assert.equal(
          /21st\.dev\/r\/(?!<user>)/.test(ref.installCommand),
          false,
          `Hardcoded fake 21st.dev/r/ command found on ${id}: ${ref.installCommand}`,
        );
      }
    }
  });

  it("filters and searches patterns by category and query", () => {
    const feedback = listPatterns({ category: "feedback" });
    assert.ok(feedback.length >= 3);
    assert.ok(feedback.every((p) => p.category === "feedback"));

    const results = searchPatterns("table");
    assert.equal(results[0]?.id, "data-table");

    const scoped = searchPatterns("search", "navigation");
    assert.ok(scoped.some((p) => p.id === "command-palette"));
  });

  it("exports verified OPEN_REGISTRIES ecosystems", () => {
    const ids = OPEN_REGISTRIES.map((r) => r.id);
    for (const expected of ["shadcn", "21st-dev", "magic-ui", "origin-ui", "aceternity", "react-bits"]) {
      assert.ok(ids.includes(expected));
    }
  });
});

describe("pattern adapter", () => {
  it("replaces all slots with project CSS vars and reports missing slots", () => {
    const button = getPattern("button");
    assert.ok(button);
    const adapted = adaptPatternToTokens(button, SAMPLE_TOKENS, "dark");

    assert.equal(adapted.missingSlots.length, 0);
    assert.equal(adapted.code.includes("{{"), false, "No unresolved {{slot}} placeholders should remain");
    assert.ok(adapted.code.includes("var(--accent-primary)"));
    assert.ok(adapted.code.includes("var(--accent-ink)"));
    assert.equal(adapted.contrastWarnings.length, 0);

    const partial = adaptPatternToTokens(button, SAMPLE_TOKENS.slice(0, 2), "dark");
    assert.ok(partial.missingSlots.includes("accent.primary"));
    assert.ok(partial.resolvedTokens.some((t) => t.slot === "accent.primary" && !t.matched));
  });

  it("prefers requested theme tokens and emits contrast warnings for failing pairs", () => {
    const card = getPattern("stats-card");
    assert.ok(card);
    const light = adaptPatternToTokens(card, SAMPLE_TOKENS, "light");
    const bgTok = light.resolvedTokens.find((t) => t.slot === "bg.surface");
    assert.equal(bgTok?.theme, "light");
    assert.equal(bgTok?.resolvedValue, "#ffffff");

    const badContrastTokens = [
      { name: "--bg-surface", value: "#777777", resolvedValue: "#777777", theme: "default", category: "color", source: "a.css", line: 1 },
      { name: "--text-primary", value: "#888888", resolvedValue: "#888888", theme: "default", category: "color", source: "a.css", line: 2 },
    ];
    const warned = adaptPatternToTokens(card, badContrastTokens, "default");
    assert.ok(warned.contrastWarnings.length >= 1);
    assert.ok(warned.contrastWarnings[0].ratio < 4.5);
  });

  it("adapts all patterns and renders generatePatternsMd without altering generateDesignMd", () => {
    const adaptedAll = adaptAllPatterns(SAMPLE_TOKENS, "dark");
    assert.equal(adaptedAll.length, 12);
    const md = generatePatternsMd(adaptedAll.slice(0, 2));
    assert.ok(md.includes("# Token-Bound Component Patterns"));
    assert.ok(md.includes("## Button"));
    assert.ok(md.includes("```tsx"));

    const lockfile = createLockfile({ source: "test", themes: ["dark"], tokens: SAMPLE_TOKENS, components: [] });
    const designMd = generateDesignMd(lockfile, []);
    assert.ok(designMd.startsWith("# DESIGN.md\n"));
    assert.equal(designMd.includes("Token-Bound Component Patterns"), false);
  });
});

describe("quality audit", () => {
  it("reports zero findings on a clean token-bound element", () => {
    const code = `export function Hello() {
      return <div className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Hello</div>;
    }`;
    const findings = auditComponentQuality(code, "Hello.tsx");
    assert.equal(findings.length, 0);
  });

  it("triggers all 9 modern UI craft rules on targeted violations", () => {
    const badSamples = [
      {
        rule: "unstyled-raw-control",
        code: `export const A = () => <button onClick={() => {}}>Save</button>;`,
      },
      {
        rule: "missing-focus-visible",
        code: `export const B = () => <button className="px-3 outline-none">Go</button>;`,
      },
      {
        rule: "missing-disabled-state",
        code: `export const C = () => <button disabled className="px-3 bg-[var(--accent-primary)]">Go</button>;`,
      },
      {
        rule: "missing-loading-state",
        code: `export function D({ isLoading }: { isLoading: boolean }) { return <div className="p-2">{isLoading ? null : "ok"}</div>; }`,
      },
      {
        rule: "missing-empty-state",
        code: `export function E({ items }: { items: string[] }) { return <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>; }`,
      },
      {
        rule: "missing-error-state",
        code: `export function F({ error }: { error?: string }) { if (error) console.warn(error); return <div>Done</div>; }`,
      },
      {
        rule: "inline-layout-hack",
        code: `export const G = () => <div style={{ display: "flex", gap: 12 }}>Hi</div>;`,
      },
      {
        rule: "missing-aria-label",
        code: `export const H = () => <button className="p-2"><svg viewBox="0 0 16 16" /></button>;`,
      },
      {
        rule: "missing-dark-mode-token",
        code: `export const I = () => <div className="bg-white text-gray-900">Card</div>;`,
        themes: ["light", "dark"],
      },
    ];

    for (const sample of badSamples) {
      const findings = auditComponentQuality(sample.code, "src/Sample.tsx", {
        themes: sample.themes,
      });
      assert.ok(
        findings.some((f) => f.rule === sample.rule),
        `Expected rule ${sample.rule} to trigger, got: ${findings.map((f) => f.rule).join(", ")}`,
      );
    }
  });

  it("skips unstyled-raw-control inside components/ui and keeps curated blueprints clean", () => {
    const rawInUi = auditComponentQuality(
      `export const Primitive = () => <button>Click</button>;`,
      "src/components/ui/button.tsx",
    );
    assert.equal(rawInUi.some((f) => f.rule === "unstyled-raw-control"), false);

    for (const pattern of COMPONENT_PATTERNS) {
      const findings = auditComponentQuality(pattern.templateTsx, `src/${pattern.id}.tsx`, {
        themes: ["light", "dark"],
      });
      assert.equal(
        findings.length,
        0,
        `Blueprint ${pattern.id} triggered unexpected quality findings: ${JSON.stringify(findings)}`,
      );
    }
  });

  it("audits a project directory and calculates summary score", async () => {
    const temp = await mkdtemp(path.join(os.tmpdir(), "tokenlock-quality-"));
    try {
      await mkdir(path.join(temp, "src"), { recursive: true });
      await writeFile(
        path.join(temp, "src/Bad.tsx"),
        `export const Bad = () => <button>Raw</button>;`,
        "utf8",
      );
      await writeFile(
        path.join(temp, "src/Good.tsx"),
        `export const Good = () => <div className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Ok</div>;`,
        "utf8",
      );
      const result = await auditProjectQuality(temp, { themes: ["light", "dark"] });
      assert.equal(result.summary.filesScanned, 2);
      assert.ok(result.summary.warnings >= 1);
      assert.ok(result.summary.score < 100 && result.summary.score >= 0);
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });
});

describe("registry client", () => {
  it("never leaks API key values from getRegistryStatus", () => {
    const envVar = "TEST_TOKENLOCK_21ST_KEY";
    const secret = "sk-super-secret-value-12345";
    process.env[envVar] = secret;
    try {
      const status = getRegistryStatus({ apiKeyEnvVar: envVar });
      assert.equal(status.configured, true);
      assert.equal(status.envVar, envVar);
      assert.equal(status.offline, true);
      assert.equal(JSON.stringify(status).includes(secret), false);
    } finally {
      delete process.env[envVar];
    }
  });

  it("defaults to offline mode and never calls fetch", async () => {
    let called = false;
    const res = await lookupRegistry("table", {
      live: true,
      fetchImpl: async () => {
        called = true;
        throw new Error("Should not be called in offline mode");
      },
    });
    assert.equal(called, false);
    assert.equal(res.liveUsed, false);
    assert.equal(res.offlineFallback, true);
    assert.ok(res.matches.some((m) => m.id === "data-table"));
  });

  it("rejects SSRF / non-HTTPS URLs and falls back cleanly", async () => {
    for (const badUrl of [
      "http://ui.shadcn.com/r/registries.json",
      "file:///etc/passwd",
      "https://localhost/r/registries.json",
      "https://127.0.0.1/r/registries.json",
      "https://192.168.1.5/r/registries.json",
      "https://10.0.0.1/r/registries.json",
    ]) {
      const res = await lookupRegistry("card", {
        live: true,
        config: { offline: false, shadcnRegistryUrl: badUrl },
        fetchImpl: async () => {
          throw new Error("fetch should never be called for blocked URL");
        },
      });
      assert.equal(res.liveUsed, false);
      assert.equal(res.offlineFallback, true);
      assert.ok(res.errors.length >= 1);
    }
  });

  it("queries mock live shadcn registry index and handles errors gracefully", async () => {
    const okRes = await lookupRegistry("magic", {
      live: true,
      config: { offline: false, shadcnRegistryUrl: "https://example.com/registries.json" },
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            "@magicui": "https://magicui.design/r/{name}.json",
            "@other": "https://other.example/r/{name}.json",
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    });
    assert.equal(okRes.liveUsed, true);
    assert.equal(okRes.offlineFallback, false);
    assert.ok(okRes.matches.some((m) => m.source === "shadcn" && m.id === "@magicui"));

    const failRes = await lookupRegistry("table", {
      live: true,
      config: { offline: false, shadcnRegistryUrl: "https://example.com/registries.json", timeoutMs: 200 },
      fetchImpl: async () => {
        throw new Error("network timeout");
      },
    });
    assert.equal(failRes.liveUsed, false);
    assert.equal(failRes.offlineFallback, true);
    assert.ok(failRes.errors.some((e) => e.includes("network timeout")));
    assert.ok(failRes.patterns.some((p) => p.id === "data-table"));
  });

  it("builds a clean components.json snippet with verified namespaces", () => {
    const snippet = buildComponentsJsonSnippet(["magicui", "originui"]);
    assert.deepEqual(snippet, {
      registries: {
        "@magicui": "https://magicui.design/r/{name}.json",
        "@originui": "https://originui.com/r/{name}.json",
      },
    });
  });
});
