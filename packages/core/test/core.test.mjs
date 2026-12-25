import assert from "node:assert/strict";
import { describe, it } from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  applyAutoFixes,
  checkContrast,
  checkContrastPairs,
  colorDeltaE,
  computeTokenHash,
  contrastRatio,
  createLockfile,
  diffAgainstLockfile,
  extractComponentsFromSource,
  extractTokensFromCssText,
  extractTokensFromTailwindConfigText,
  findNearestColorToken,
  formatJson,
  formatMarkdownPR,
  formatSarif,
  formatTerminal,
  generateDesignMd,
  parseColor,
  resolveColorToHex,
  rgbToHex,
  scanProject,
  stripCssComments,
  suggestAccessibleForeground,
  validateSnippet,
} from "../dist/index.js";
import { cp, mkdtemp, rm, readFile } from "node:fs/promises";
import os from "node:os";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_APP_DIR = path.resolve(__dirname, "../../../fixtures/demo-app");

describe("color math", () => {
  it("parses hex, rgb, hsl, and oklch color syntaxes", () => {
    assert.deepEqual(parseColor("#fff"), { r: 255, g: 255, b: 255, a: 1 });
    assert.deepEqual(parseColor("#16191d"), { r: 22, g: 25, b: 29, a: 1 });

    const hex8 = parseColor("#00000080");
    assert.ok(hex8);
    assert.equal(hex8.r, 0);
    assert.ok(Math.abs(hex8.a - 128 / 255) < 0.01);

    assert.deepEqual(parseColor("rgb(22, 25, 29)"), { r: 22, g: 25, b: 29, a: 1 });
    const modernRgb = parseColor("rgb(255 0 128 / 50%)");
    assert.ok(modernRgb);
    assert.equal(modernRgb.r, 255);
    assert.equal(modernRgb.g, 0);
    assert.equal(modernRgb.b, 128);
    assert.equal(modernRgb.a, 0.5);

    const hsl = parseColor("hsl(0, 100%, 50%)");
    assert.ok(hsl);
    assert.equal(rgbToHex(hsl), "#ff0000");

    const hsla = parseColor("hsla(240 100% 50% / 0.5)");
    assert.ok(hsla);
    assert.equal(rgbToHex(hsla), "#0000ff");
    assert.equal(hsla.a, 0.5);

    const oklchWhite = parseColor("oklch(1 0 0)");
    assert.ok(oklchWhite);
    assert.equal(rgbToHex(oklchWhite), "#ffffff");

    const oklchAccent = parseColor("oklch(0.68 0.16 218)");
    assert.ok(oklchAccent);
    // Should be a saturated cyan-blue (blue > green > red)
    assert.ok(oklchAccent.b > oklchAccent.g && oklchAccent.g > oklchAccent.r);
  });

  it("computes WCAG 2.1 contrast ratios accurately", () => {
    const black = parseColor("#000000");
    const white = parseColor("#ffffff");
    assert.ok(black && white);
    assert.equal(Math.round(contrastRatio(black, white) * 100) / 100, 21);
    assert.equal(Math.round(contrastRatio(white, white) * 100) / 100, 1);

    const mutedLight = parseColor("#8a7f73");
    assert.ok(mutedLight);
    const ratio = contrastRatio(mutedLight, white);
    assert.ok(ratio > 3.85 && ratio < 4.0, `Expected ~3.92:1, got ${ratio}`);
  });

  it("finds nearest locked token with CIEDE2000 delta-E", () => {
    const tokens = [
      {
        name: "--bg-canvas",
        value: "#0e1012",
        theme: "default",
        category: "color",
        source: "globals.css",
        line: 4,
      },
      {
        name: "--bg-surface",
        value: "#16191d",
        theme: "default",
        category: "color",
        source: "globals.css",
        line: 5,
      },
      {
        name: "--text-muted",
        value: "#5c6570",
        theme: "default",
        category: "color",
        source: "globals.css",
        line: 11,
      },
    ];

    const exact = findNearestColorToken("#5c6570", tokens, "default");
    assert.ok(exact);
    assert.equal(exact.token.name, "--text-muted");
    assert.equal(exact.exact, true);
    assert.equal(exact.deltaE, 0);

    const nearSurface = findNearestColorToken("#171a1e", tokens, "default");
    assert.ok(nearSurface);
    assert.equal(nearSurface.token.name, "--bg-surface");
    assert.equal(nearSurface.exact, false);
    assert.ok(nearSurface.deltaE > 0 && nearSurface.deltaE < 2);

    const c1 = parseColor("#0e1012");
    const c2 = parseColor("#ffffff");
    assert.ok(c1 && c2);
    assert.ok(colorDeltaE(c1, c2) > 50);
  });

  it("suggests an accessible foreground token when contrast fails", () => {
    const candidates = [
      { name: "--text-muted", value: "#8a7f73", theme: "light", category: "color", source: "a", line: 1 },
      { name: "--text-secondary", value: "#525963", theme: "light", category: "color", source: "a", line: 2 },
      { name: "--text-primary", value: "#141619", theme: "light", category: "color", source: "a", line: 3 },
    ];
    const suggested = suggestAccessibleForeground("#8a7f73", "#ffffff", 4.5, candidates);
    assert.equal(suggested, "--text-secondary");
  });
});

describe("extractors", () => {
  it("strips CSS comments while preserving line numbers", () => {
    const css = "/* line 1\nline 2 */\n:root {\n  --a: #fff;\n}\n";
    const stripped = stripCssComments(css);
    assert.equal(stripped.split("\n").length, css.split("\n").length);
    assert.ok(!stripped.includes("line 2"));
    assert.ok(stripped.includes("--a: #fff;"));
  });

  it("extracts Tailwind v4 @theme inline aliases and resolves var() chains", () => {
    const css = `
:root {
  --accent-primary: oklch(0.68 0.16 218);
  --cycle-a: var(--cycle-b);
  --cycle-b: var(--cycle-a);
}
[data-theme="light"] {
  --accent-primary: #0d7490;
}
.dark {
  --bg-canvas: #090a0c;
}
@theme inline {
  --color-primary: var(--accent-primary);
}
`;
    const tokens = extractTokensFromCssText(css, "globals.css");
    const primaryAlias = tokens.find((t) => t.theme === "theme" && t.name === "--color-primary");
    assert.ok(primaryAlias);
    assert.equal(primaryAlias.value, "var(--accent-primary)");
    assert.equal(primaryAlias.resolvedValue, "oklch(0.68 0.16 218)");
    assert.equal(primaryAlias.utility, "bg-primary / text-primary");
    assert.ok(resolveColorToHex(primaryAlias.resolvedValue ?? ""));

    const lightAccent = tokens.find((t) => t.theme === "light" && t.name === "--accent-primary");
    assert.ok(lightAccent);
    assert.equal(lightAccent.value, "#0d7490");

    const darkBg = tokens.find((t) => t.theme === "dark" && t.name === "--bg-canvas");
    assert.ok(darkBg);
    assert.equal(darkBg.value, "#090a0c");
  });

  it("extracts static tokens from tailwind.config without eval", () => {
    const config = `
export default {
  theme: {
    extend: {
      colors: {
        brand: {
          DEFAULT: "#0d7490",
          hover: "#0e8aa8",
        },
      },
      borderRadius: {
        card: "8px",
      },
    },
  },
};
`;
    const tokens = extractTokensFromTailwindConfigText(config, "tailwind.config.ts");
    assert.ok(tokens.some((t) => t.name === "--color-brand" && t.value === "#0d7490"));
    assert.ok(tokens.some((t) => t.name === "--color-brand-hover" && t.value === "#0e8aa8"));
    assert.ok(tokens.some((t) => t.name === "--radius-card" && t.value === "8px"));
  });

  it("extracts exported React component contracts, unions, and defaults", () => {
    const source = `
import React from "react";
export interface BadgeProps {
  tone?: "neutral" | "ok" | "danger";
  label: string;
}
export const Badge = ({ tone = "neutral", label }: BadgeProps) => <span>{label}</span>;
`;
    const contracts = extractComponentsFromSource(source, "src/components/Badge.tsx");
    assert.equal(contracts.length, 1);
    const badge = contracts[0];
    assert.ok(badge);
    assert.equal(badge.name, "Badge");
    assert.equal(badge.exportType, "named-const");
    const toneProp = badge.props.find((p) => p.name === "tone");
    assert.ok(toneProp);
    assert.equal(toneProp.required, false);
    assert.deepEqual(toneProp.values, ["neutral", "ok", "danger"]);
    assert.equal(toneProp.defaultValue, '"neutral"');
    const labelProp = badge.props.find((p) => p.name === "label");
    assert.ok(labelProp);
    assert.equal(labelProp.required, true);
  });
});

describe("scanner, lockfile, design-md, and reports on demo-app", () => {
  it("detects expected drift violations and contrast failures on fixtures/demo-app", async () => {
    const scan = await scanProject(DEMO_APP_DIR);

    assert.ok(scan.tokens.length >= 25);
    assert.ok(scan.themes.includes("default"));
    assert.ok(scan.themes.includes("light"));
    assert.ok(scan.themes.includes("theme"));
    assert.deepEqual(
      scan.components.map((c) => c.name).sort(),
      ["Button", "Panel"],
    );

    const rules = new Set(scan.violations.map((v) => v.rule));
    assert.ok(rules.has("raw-color"));
    assert.ok(rules.has("arbitrary-value"));
    assert.ok(rules.has("fabricated-var"));
    assert.ok(rules.has("unknown-prop"));
    assert.ok(rules.has("invalid-prop-value"));
    assert.ok(rules.has("contrast"));

    // Verify no duplicate arbitrary-value violation on bg-[#0f1114]
    const dupArbitraryHex = scan.violations.filter(
      (v) => v.rule === "arbitrary-value" && v.found === "bg-[#0f1114]",
    );
    assert.equal(dupArbitraryHex.length, 0);

    // Verify isLoading suggests loading
    const isLoadingV = scan.violations.find(
      (v) => v.rule === "unknown-prop" && v.found === "isLoading",
    );
    assert.ok(isLoadingV);
    assert.equal(isLoadingV.replacement, "loading");

    // Verify Button variant="solid" flagged
    const solidV = scan.violations.find(
      (v) => v.rule === "invalid-prop-value" && v.found === '"solid"',
    );
    assert.ok(solidV);

    // Verify light theme --text-muted (#8a7f73) on --bg-surface (#ffffff) fails AA
    const mutedFail = scan.contrast.find(
      (c) => c.theme === "light" && c.fgToken === "--text-muted" && c.bgToken === "--bg-surface",
    );
    assert.ok(mutedFail);
    assert.equal(mutedFail.aaNormal, false);
    assert.equal(mutedFail.aaLarge, true);
    assert.ok(mutedFail.ratio > 3.85 && mutedFail.ratio < 4.0);
    assert.ok(mutedFail.suggestedFg);

    // Verify drift score bounded [0, 100]
    assert.ok(scan.summary.driftScore >= 0 && scan.summary.driftScore < 100);
    assert.ok(scan.summary.autoFixable > 0);
  });

  it("checks single contrast pairs by token name or hex", async () => {
    const scan = await scanProject(DEMO_APP_DIR);
    const res = checkContrast("#8a7f73", "#ffffff", scan.tokens, 4.5, "light");
    assert.ok(res);
    assert.equal(res.aaNormal, false);
    assert.ok(res.ratio > 3.85 && res.ratio < 4.0);

    const tokenRes = checkContrast("--text-primary", "--bg-surface", scan.tokens, 4.5, "light");
    assert.ok(tokenRes);
    assert.equal(tokenRes.aaNormal, true);
    assert.ok(tokenRes.ratio > 15);
  });

  it("validates arbitrary JSX and CSS snippets", async () => {
    const scan = await scanProject(DEMO_APP_DIR);
    const lock = createLockfile({
      source: "fixtures/demo-app",
      themes: scan.themes,
      tokens: scan.tokens,
      components: scan.components,
    });

    const jsxViolations = validateSnippet(
      `export function Demo() {
        return <Button isLoading={true} variant="solid" style={{ color: "#171a1e", borderColor: "var(--fake-var)" }} className="p-[17px]" />;
      }`,
      "Demo.tsx",
      lock,
    );
    const rules = new Set(jsxViolations.map((v) => v.rule));
    assert.ok(rules.has("unknown-prop"));
    assert.ok(rules.has("invalid-prop-value"));
    assert.ok(rules.has("raw-color"));
    assert.ok(rules.has("fabricated-var"));
    assert.ok(rules.has("arbitrary-value"));
  });

  it("hashes deterministically and diffs lockfiles accurately", async () => {
    const scan = await scanProject(DEMO_APP_DIR);
    const lockA = createLockfile({
      source: "fixtures/demo-app",
      themes: scan.themes,
      tokens: scan.tokens,
      components: scan.components,
      generatedAt: "2026-01-01T00:00:00.000Z",
    });
    const lockB = createLockfile({
      source: "fixtures/demo-app",
      themes: [...scan.themes].reverse(),
      tokens: [...scan.tokens].reverse(),
      components: [...scan.components].reverse(),
      generatedAt: "2026-12-25T00:00:00.000Z",
    });

    assert.equal(lockA.hash, lockB.hash);
    assert.equal(
      computeTokenHash(scan.tokens, scan.components, scan.themes),
      lockA.hash,
    );

    const sameDiff = diffAgainstLockfile(lockA, scan.tokens, scan.components, scan.themes);
    assert.equal(sameDiff.hashMatch, true);
    assert.equal(sameDiff.items.length, 0);

    const modifiedTokens = scan.tokens
      .filter((t) => t.name !== "--space-1")
      .map((t) => (t.name === "--bg-canvas" && t.theme === "default" ? { ...t, value: "#000000" } : t));
    modifiedTokens.push({
      name: "--accent-extra",
      value: "#123456",
      theme: "default",
      category: "color",
      source: "globals.css",
      line: 99,
    });

    const diff = diffAgainstLockfile(lockA, modifiedTokens, scan.components, scan.themes);
    assert.equal(diff.hashMatch, false);
    assert.equal(diff.summary.added, 1);
    assert.equal(diff.summary.removed, 1);
    assert.equal(diff.summary.changed, 1);
  });

  it("applies auto-fixes safely in dry-run and real mode on a temp copy", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "tokenlock-fix-test-"));
    try {
      await cp(DEMO_APP_DIR, tmpDir, { recursive: true });
      const before = await readFile(path.join(tmpDir, "src/pages/BillingPage.tsx"), "utf8");

      const dry = await applyAutoFixes(tmpDir, { dryRun: true });
      assert.ok(dry.replacements > 0);
      assert.ok(dry.filesModified > 0);
      const afterDry = await readFile(path.join(tmpDir, "src/pages/BillingPage.tsx"), "utf8");
      assert.equal(afterDry, before);

      const applied = await applyAutoFixes(tmpDir, { dryRun: false });
      assert.equal(applied.replacements, dry.replacements);
      const afterReal = await readFile(path.join(tmpDir, "src/pages/BillingPage.tsx"), "utf8");
      assert.notEqual(afterReal, before);
      assert.ok(afterReal.includes("var(--bg-surface)"));
      assert.ok(afterReal.includes("loading={true}"));
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("generates crisp DESIGN.md and valid terminal/JSON/markdown/SARIF reports", async () => {
    const scan = await scanProject(DEMO_APP_DIR);
    const lock = createLockfile({
      source: "fixtures/demo-app",
      themes: scan.themes,
      tokens: scan.tokens,
      components: scan.components,
    });
    const contrast = checkContrastPairs(scan.tokens, 4.5);

    const md = generateDesignMd(lock, contrast);
    assert.ok(md.includes("# DESIGN.md"));
    assert.ok(md.includes("## Enforcement Rules"));
    assert.ok(md.includes("## Color Tokens"));
    assert.ok(md.includes("## Component Contracts"));
    assert.ok(md.includes("Button"));
    assert.ok(md.includes("## Contrast Warnings"));

    const term = formatTerminal(scan);
    assert.ok(term.includes("tokenlock check"));
    assert.ok(term.includes("[raw-color]"));

    const json = JSON.parse(formatJson(scan));
    assert.equal(json.hash, scan.hash);

    const prMd = formatMarkdownPR(scan, diffAgainstLockfile(lock, scan.tokens, scan.components, scan.themes));
    assert.ok(prMd.includes("## TokenLock Check: FAIL"));
    assert.ok(prMd.includes("### Violations"));

    const sarif = JSON.parse(formatSarif(scan));
    assert.equal(sarif.version, "2.1.0");
    assert.ok(Array.isArray(sarif.runs) && sarif.runs.length === 1);
    assert.ok(sarif.runs[0].tool.driver.rules.length === 6);
    assert.ok(sarif.runs[0].results.length === scan.violations.length);
  });
});
