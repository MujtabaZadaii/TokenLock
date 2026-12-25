import assert from "node:assert/strict";
import { cp, mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import {
  applyAutoFixes,
  checkContrast,
  checkContrastPairs,
  contrastRatio,
  createLockfile,
  deltaE2000,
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
  rgbToLab,
  scanProject,
  stripCssComments,
  validateSnippet,
} from "../dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEMO_APP_DIR = path.resolve(__dirname, "../../../fixtures/demo-app");

describe("color parser edge cases", () => {
  it("parses 3-digit, 4-digit, 6-digit, 8-digit, and uppercase hex colors", () => {
    assert.deepEqual(parseColor("#fff"), { r: 255, g: 255, b: 255, a: 1 });
    assert.deepEqual(parseColor("#AABBCC"), { r: 170, g: 187, b: 204, a: 1 });
    assert.deepEqual(parseColor("  #0F0  "), { r: 0, g: 255, b: 0, a: 1 });

    const hex4 = parseColor("#f088");
    assert.ok(hex4);
    assert.equal(hex4.r, 255);
    assert.equal(hex4.g, 0);
    assert.equal(hex4.b, 136);
    assert.ok(Math.abs(hex4.a - 0x88 / 255) < 0.005);

    const hex8 = parseColor("#11223380");
    assert.ok(hex8);
    assert.equal(hex8.r, 0x11);
    assert.equal(hex8.g, 0x22);
    assert.equal(hex8.b, 0x33);
    assert.ok(Math.abs(hex8.a - 0x80 / 255) < 0.005);
    assert.equal(rgbToHex(hex8, true), "#11223380");
    assert.equal(rgbToHex(hex8, false), "#112233");
  });

  it("parses space-separated rgb, hsl, and oklch with optional slash alpha", () => {
    const rgb = parseColor("rgb(255 0 128 / 50%)");
    assert.ok(rgb);
    assert.deepEqual({ r: rgb.r, g: rgb.g, b: rgb.b }, { r: 255, g: 0, b: 128 });
    assert.equal(rgb.a, 0.5);

    const rgbPct = parseColor("rgb(100% 0% 50% / 0.25)");
    assert.ok(rgbPct);
    assert.equal(rgbPct.r, 255);
    assert.equal(rgbPct.g, 0);
    assert.equal(rgbPct.b, 128);
    assert.equal(rgbPct.a, 0.25);

    const hsl = parseColor("hsl(200 50% 40%)");
    assert.ok(hsl);
    assert.equal(hsl.a, 1);
    assert.ok(hsl.b > hsl.g && hsl.g > hsl.r);

    const hslTurns = parseColor("hsl(0.5turn 100% 50% / 75%)");
    assert.ok(hslTurns);
    assert.equal(rgbToHex(hslTurns), "#00ffff");
    assert.equal(hslTurns.a, 0.75);

    const oklch = parseColor("oklch(0.68 0.16 218 / 0.9)");
    assert.ok(oklch);
    assert.ok(Math.abs(oklch.a - 0.9) < 0.001);
    assert.ok(oklch.b > oklch.g && oklch.g > oklch.r);

    const oklchNoneHue = parseColor("oklch(50% 0 none)");
    assert.ok(oklchNoneHue);
    assert.ok(Math.abs(oklchNoneHue.r - oklchNoneHue.g) <= 1);
    assert.ok(Math.abs(oklchNoneHue.g - oklchNoneHue.b) <= 1);
  });

  it("clamps out-of-gamut OKLCH and out-of-range RGB values to valid sRGB bytes", () => {
    const oob = parseColor("oklch(0.95 0.4 150)");
    assert.ok(oob);
    for (const ch of [oob.r, oob.g, oob.b]) {
      assert.ok(Number.isInteger(ch), `expected integer channel, got ${ch}`);
      assert.ok(ch >= 0 && ch <= 255, `channel out of [0,255]: ${ch}`);
    }
    assert.ok(oob.a >= 0 && oob.a <= 1);
    assert.equal(resolveColorToHex("oklch(0.95 0.4 150)"), rgbToHex(oob));

    const extreme = parseColor("oklch(2.5 1.5 -720)");
    assert.ok(extreme);
    assert.ok(extreme.r >= 0 && extreme.r <= 255);
    assert.ok(extreme.g >= 0 && extreme.g <= 255);
    assert.ok(extreme.b >= 0 && extreme.b <= 255);

    const clampedRgb = parseColor("rgb(999 -50 128 / 2.5)");
    assert.ok(clampedRgb);
    assert.deepEqual(clampedRgb, { r: 255, g: 0, b: 128, a: 1 });
  });

  it("returns null for garbage, keywords, and malformed inputs", () => {
    const invalids = [
      "not-a-color",
      "transparent",
      "",
      "   ",
      "currentColor",
      "inherit",
      "var(--bg-canvas)",
      "#12",
      "#12345",
      "#1234567",
      "#123456789",
      "#gggggg",
      "rgb()",
      "rgb(1, 2)",
      "rgb(1, 2, 3, 4, 5)",
      "hsl(NaN 50% 50%)",
      "oklch(0.5 0.2)",
      "rgb(255 0 128 / 0.5 / 0.2)",
      "rgb(255 0 128 / 0.5foo)",
      "rgb(255 0 128 / )",
      "hsl(200degfoo 50% 50%)",
      "rgb(255abc 0 128)",
    ];
    for (const input of invalids) {
      assert.equal(parseColor(input), null, `Expected parseColor(${JSON.stringify(input)}) to return null`);
    }
  });

  it("handles translucent foreground contrast and zero delta-E identity", () => {
    const semiWhite = parseColor("rgba(255, 255, 255, 0.5)");
    const black = parseColor("#000000");
    assert.ok(semiWhite && black);
    const ratio = contrastRatio(semiWhite, black);
    assert.ok(ratio > 4.0 && ratio < 6.0, `Expected mid-gray vs black ~5.3:1, got ${ratio}`);
    assert.equal(deltaE2000(rgbToLab(black), rgbToLab(black)), 0);
  });

  it("returns null when finding nearest color for invalid input or empty token list", () => {
    assert.equal(findNearestColorToken("not-a-color", []), null);
    assert.equal(findNearestColorToken("#112233", []), null);
  });
});

describe("CSS extractor edge cases", () => {
  it("terminates safely on cyclic custom property references", () => {
    const css = `
:root {
  --a: var(--b);
  --b: var(--a);
  --self: var(--self);
  --tri-1: var(--tri-2);
  --tri-2: var(--tri-3);
  --tri-3: var(--tri-1);
  --ok: var(--fallback-missing, #123456);
}
`;
    const tokens = extractTokensFromCssText(css, "cycles.css");
    assert.ok(tokens.some((t) => t.name === "--a"));
    assert.ok(tokens.some((t) => t.name === "--b"));
    assert.ok(tokens.some((t) => t.name === "--self"));
    const ok = tokens.find((t) => t.name === "--ok");
    assert.ok(ok);
    assert.equal(ok.resolvedValue, "#123456");
  });

  it("handles unclosed CSS comments without crashing or hanging", () => {
    const css = `:root { --keep: #112233; } /* unclosed comment\n--hidden: #ffffff;`;
    const stripped = stripCssComments(css);
    assert.ok(stripped.includes("--keep: #112233;"));
    assert.ok(!stripped.includes("--hidden"));
    const tokens = extractTokensFromCssText(css, "unclosed.css");
    assert.equal(tokens.length, 1);
    assert.equal(tokens[0].name, "--keep");
  });

  it("parses nested @media, :root, .dark, @theme inline, and @theme static", () => {
    const css = `
:root {
  --bg-canvas: #ffffff;
  --text-primary: #111111;
}
.dark {
  --bg-canvas: #0b0c0e;
}
@media (prefers-color-scheme: dark) {
  :root {
    --text-primary: #f5f5f5;
  }
}
@supports (color: oklch(0 0 0)) {
  @media (prefers-color-scheme: light) {
    :root {
      --accent-primary: oklch(0.6 0.15 220);
    }
  }
}
@theme inline {
  --color-canvas: var(--bg-canvas);
}
@theme static {
  --radius-card: 10px;
}
`;
    const tokens = extractTokensFromCssText(css, "themes.css");
    assert.ok(tokens.some((t) => t.theme === "default" && t.name === "--bg-canvas" && t.value === "#ffffff"));
    assert.ok(tokens.some((t) => t.theme === "dark" && t.name === "--bg-canvas" && t.value === "#0b0c0e"));
    assert.ok(tokens.some((t) => t.theme === "dark" && t.name === "--text-primary" && t.value === "#f5f5f5"));
    assert.ok(tokens.some((t) => t.theme === "light" && t.name === "--accent-primary"));
    assert.ok(tokens.some((t) => t.theme === "theme" && t.name === "--color-canvas" && t.resolvedValue === "#ffffff"));
    assert.ok(tokens.some((t) => t.theme === "theme" && t.name === "--radius-card" && t.value === "10px"));
  });

  it("extracts multi-line CSS custom property values cleanly", () => {
    const css = `
:root {
  --shadow-card:
    0 1px 2px rgba(0, 0, 0, 0.05),
    0 4px 12px rgba(0, 0, 0, 0.1);
  --font-sans: "Instrument Sans",
    "Inter",
    sans-serif;
}
`;
    const tokens = extractTokensFromCssText(css, "multiline.css");
    const shadow = tokens.find((t) => t.name === "--shadow-card");
    const font = tokens.find((t) => t.name === "--font-sans");
    assert.ok(shadow, "Expected multi-line --shadow-card token to be extracted");
    assert.ok(shadow.value.includes("0 4px 12px"), `Expected full multi-line shadow value, got: ${shadow.value}`);
    assert.ok(font, "Expected multi-line --font-sans token to be extracted");
    assert.ok(font.value.includes("sans-serif"), `Expected full multi-line font value, got: ${font.value}`);
  });

  it("keeps duplicate token declarations across distinct themes isolated", () => {
    const css = `
:root { --surface: #ffffff; }
.dark { --surface: #111111; }
[data-theme="high-contrast"] { --surface: #000000; }
`;
    const tokens = extractTokensFromCssText(css, "dups.css");
    const surfaces = tokens.filter((t) => t.name === "--surface");
    assert.equal(surfaces.length, 3);
    assert.equal(surfaces.find((t) => t.theme === "default")?.value, "#ffffff");
    assert.equal(surfaces.find((t) => t.theme === "dark")?.value, "#111111");
    assert.equal(surfaces.find((t) => t.theme === "high-contrast")?.value, "#000000");
  });
});

describe("Tailwind config extractor security & resilience", () => {
  it("does not crash on malformed syntax", () => {
    const broken = `
export default {
  theme: {
    extend: {
      colors: {
        broken: "#fff",
        unclosed: { a:
`;
    assert.doesNotThrow(() => {
      const res = extractTokensFromTailwindConfigText(broken, "tailwind.config.ts");
      assert.ok(Array.isArray(res));
    });
  });

  it("never executes arbitrary JS code inside tailwind config text", () => {
    const malicious = `
process.exit(1);
throw new Error("SHOULD_NOT_EXECUTE");
globalThis.__TOKENLOCK_PWNED__ = true;
export default {
  theme: {
    colors: {
      safe: "#123456",
      evalTrap: (() => { process.exit(99); return "#ff0000"; })(),
    },
  },
};
`;
    const tokens = extractTokensFromTailwindConfigText(malicious, "tailwind.config.js");
    assert.equal(globalThis.__TOKENLOCK_PWNED__, undefined);
    assert.ok(tokens.some((t) => t.name === "--color-safe" && t.value === "#123456"));
    assert.ok(!tokens.some((t) => t.name === "--color-evaltrap"));
  });

  it("supports CommonJS module.exports configs and skips dynamic expressions", () => {
    const cjs = `
const dynamic = "#00ff00";
module.exports = {
  theme: {
    colors: {
      primary: "#0d7490",
      dynamic,
    },
  },
};
`;
    const tokens = extractTokensFromTailwindConfigText(cjs, "tailwind.config.cjs");
    assert.ok(tokens.some((t) => t.name === "--color-primary" && t.value === "#0d7490"));
    assert.ok(!tokens.some((t) => t.name === "--color-dynamic"));
  });
});

describe("component extractor edge cases", () => {
  it("extracts arrow functions, forwardRef, default exports, optional props, nested generics, and defaults", () => {
    const source = `
import React from "react";

export interface CardProps<T extends { id: string } = { id: string }> {
  title: string;
  tone?: "neutral" | "accent";
  items?: Array<Map<string, T>>;
  onSelect?: (item: T) => void;
}

export const ArrowCard = ({ title, tone = "neutral" }: CardProps) => <div>{title}:{tone}</div>;

export interface InputProps {
  size?: "sm" | "md" | "lg";
  disabled?: boolean;
}

export const ForwardInput = React.forwardRef<HTMLInputElement, InputProps>(
  ({ size = "md", disabled = false }, ref) => <input ref={ref} disabled={disabled} data-size={size} />,
);

export default function DefaultBanner({ label = "hi" }: { label?: string; level: "info" | "warn" }) {
  return <section>{label}</section>;
}
`;
    const contracts = extractComponentsFromSource(source, "src/components/Complex.tsx");
    const byName = new Map(contracts.map((c) => [c.name, c]));

    const arrow = byName.get("ArrowCard");
    assert.ok(arrow, "Expected ArrowCard to be extracted");
    assert.equal(arrow.exportType, "named-const");
    assert.equal(arrow.props.find((p) => p.name === "title")?.required, true);
    assert.equal(arrow.props.find((p) => p.name === "tone")?.defaultValue, '"neutral"');
    assert.deepEqual(arrow.props.find((p) => p.name === "tone")?.values, ["neutral", "accent"]);
    assert.ok(arrow.props.find((p) => p.name === "items")?.type.includes("Array<Map<string, T>>"));

    const fwd = byName.get("ForwardInput");
    assert.ok(fwd, "Expected ForwardInput to be extracted");
    assert.deepEqual(fwd.props.find((p) => p.name === "size")?.values, ["sm", "md", "lg"]);
    assert.equal(fwd.props.find((p) => p.name === "size")?.defaultValue, '"md"');
    assert.equal(fwd.props.find((p) => p.name === "disabled")?.defaultValue, "false");

    const def = byName.get("DefaultBanner");
    assert.ok(def, "Expected DefaultBanner to be extracted");
    assert.equal(def.exportType, "default-function");
    assert.equal(def.props.find((p) => p.name === "label")?.required, false);
    assert.equal(def.props.find((p) => p.name === "label")?.defaultValue, '"hi"');
    assert.deepEqual(def.props.find((p) => p.name === "level")?.values, ["info", "warn"]);
  });

  it("extracts default-exported identifier components (const Foo = ...; export default Foo;)", () => {
    const source = `
import React from "react";
interface PillProps {
  tone?: "ok" | "err";
}
const Pill = ({ tone = "ok" }: PillProps) => <span>{tone}</span>;
export default Pill;
`;
    const contracts = extractComponentsFromSource(source, "src/components/Pill.tsx");
    const pill = contracts.find((c) => c.name === "Pill");
    assert.ok(pill, "Expected default-exported identifier component Pill to be extracted");
  });

  it("gracefully handles TypeScript/JSX syntax errors without throwing", () => {
    const broken = `
export function BrokenComponent(props: { tone?: "a" | }) {
  return <div className={
`;
    assert.doesNotThrow(() => {
      const contracts = extractComponentsFromSource(broken, "Broken.tsx");
      assert.ok(Array.isArray(contracts));
    });
  });
});

describe("scanner & auto-fix round-trip", () => {
  it("improves drift score, eliminates auto-fixable raw-color violations, and keeps TSX parseable", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "tokenlock-qa-roundtrip-"));
    try {
      await cp(DEMO_APP_DIR, tmpDir, { recursive: true });

      const scanBefore = await scanProject(tmpDir);
      const scoreBefore = scanBefore.summary.driftScore;
      const autoFixableRawBefore = scanBefore.violations.filter(
        (v) => v.rule === "raw-color" && v.autoFixable,
      ).length;
      assert.ok(autoFixableRawBefore > 0, "Expected auto-fixable raw-color violations before fix");

      const fixResult = await applyAutoFixes(tmpDir, { dryRun: false });
      assert.ok(fixResult.replacements > 0);
      assert.ok(fixResult.filesModified > 0);

      const scanAfter = await scanProject(tmpDir);
      const scoreAfter = scanAfter.summary.driftScore;
      const autoFixableRawAfter = scanAfter.violations.filter(
        (v) => v.rule === "raw-color" && v.autoFixable,
      ).length;

      assert.ok(
        scoreAfter > scoreBefore,
        `Expected scoreAfter (${scoreAfter}) > scoreBefore (${scoreBefore})`,
      );
      assert.equal(
        autoFixableRawAfter,
        0,
        `Expected 0 auto-fixable raw-color violations after fix, got ${autoFixableRawAfter}`,
      );

      // Verify modified TSX files remain syntactically valid
      const modifiedFiles = [...new Set(fixResult.changes.map((c) => c.file))];
      for (const rel of modifiedFiles) {
        const content = await readFile(path.join(tmpDir, rel), "utf8");
        const sf = ts.createSourceFile(
          rel,
          content,
          ts.ScriptTarget.Latest,
          true,
          rel.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
        );
        const syntaxDiags = sf.parseDiagnostics ?? [];
        assert.equal(
          syntaxDiags.length,
          0,
          `Modified file ${rel} has syntax errors: ${syntaxDiags.map((d) => d.messageText).join("; ")}`,
        );
      }
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });

  it("round-trips auto-fixes cleanly on a synthetic drifted project", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "tokenlock-qa-synth-fix-"));
    try {
      await mkdir(path.join(tmpDir, "src/app"), { recursive: true });
      await mkdir(path.join(tmpDir, "src/components"), { recursive: true });
      await mkdir(path.join(tmpDir, "src/pages"), { recursive: true });

      await writeFile(
        path.join(tmpDir, "src/app/globals.css"),
        `:root {\n  --bg-canvas: #0e1012;\n  --bg-surface: #16191d;\n  --text-primary: #f2f4f7;\n  --border-subtle: #2b313a;\n}\n@theme inline {\n  --color-canvas: var(--bg-canvas);\n  --color-surface: var(--bg-surface);\n}\n`,
        "utf8",
      );
      await writeFile(
        path.join(tmpDir, "src/components/Button.tsx"),
        `import React from "react";\nexport interface ButtonProps { variant?: "primary" | "ghost"; loading?: boolean; }\nexport function Button({ variant = "primary", loading = false }: ButtonProps) { return <button data-v={variant} disabled={loading} />; }\n`,
        "utf8",
      );
      await writeFile(
        path.join(tmpDir, "src/pages/Demo.tsx"),
        `import React from "react";\nimport { Button } from "../components/Button";\nexport function Demo() {\n  return (\n    <div className="bg-[#0f1114] border border-[#2d343d]" style={{ backgroundColor: "#171a1e", color: "#f1f3f6" }}>\n      <Button variant="primary" isLoading>Go</Button>\n    </div>\n  );\n}\n`,
        "utf8",
      );

      const scanBefore = await scanProject(tmpDir);
      const rawAutoBefore = scanBefore.violations.filter((v) => v.rule === "raw-color" && v.autoFixable).length;
      assert.ok(rawAutoBefore >= 4, `Expected >=4 auto-fixable raw colors, got ${rawAutoBefore}`);

      const fixResult = await applyAutoFixes(tmpDir, { dryRun: false });
      assert.ok(fixResult.replacements >= 5);

      const scanAfter = await scanProject(tmpDir);
      const rawAutoAfter = scanAfter.violations.filter((v) => v.rule === "raw-color" && v.autoFixable).length;
      assert.ok(
        scanAfter.summary.driftScore > scanBefore.summary.driftScore,
        `Expected scoreAfter (${scanAfter.summary.driftScore}) > scoreBefore (${scanBefore.summary.driftScore})`,
      );
      assert.equal(rawAutoAfter, 0);

      const fixedTsx = await readFile(path.join(tmpDir, "src/pages/Demo.tsx"), "utf8");
      const sf = ts.createSourceFile("src/pages/Demo.tsx", fixedTsx, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      assert.equal(sf.parseDiagnostics.length, 0);
      assert.ok(fixedTsx.includes("loading>Go</Button>"));
      assert.ok(fixedTsx.includes("bg-canvas"));
      assert.ok(fixedTsx.includes("var(--bg-surface)"));
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("empty & missing directories", () => {
  it("returns clean zero-token result for an empty directory", async () => {
    const emptyDir = await mkdtemp(path.join(os.tmpdir(), "tokenlock-qa-empty-"));
    try {
      const scan = await scanProject(emptyDir);
      assert.equal(scan.tokens.length, 0);
      assert.equal(scan.components.length, 0);
      assert.equal(scan.violations.length, 0);
      assert.equal(scan.summary.filesScanned, 0);
      assert.equal(scan.summary.driftScore, 100);
    } finally {
      await rm(emptyDir, { recursive: true, force: true });
    }
  });

  it("handles a non-existent directory without throwing", async () => {
    const missingDir = path.join(os.tmpdir(), `tokenlock-does-not-exist-${Date.now()}`);
    const scan = await scanProject(missingDir);
    assert.equal(scan.tokens.length, 0);
    assert.equal(scan.summary.filesScanned, 0);
    assert.equal(scan.summary.driftScore, 100);
  });
});

describe("XSS & escaping safety", () => {
  it("produces valid parseable SARIF JSON and safe report strings for <script> payloads", () => {
    const payload = `<script>alert(1)</script>`;
    const evilToken = {
      name: `--${payload}`,
      value: `#123456`,
      theme: `default"|${payload}`,
      category: "color",
      source: `src/${payload}.css`,
      line: 1,
      utility: `bg-${payload}`,
    };
    const evilComponent = {
      name: `Comp${payload}`,
      file: `src/${payload}.tsx`,
      line: 1,
      exportType: "named-function",
      props: [
        {
          name: `prop${payload}`,
          type: `"${payload}"`,
          required: true,
          values: [payload],
          defaultValue: `"${payload}"`,
        },
      ],
    };
    const lock = createLockfile({
      source: `app/${payload}`,
      themes: [evilToken.theme],
      tokens: [evilToken],
      components: [evilComponent],
    });
    const scan = {
      dir: `/tmp/${payload}`,
      config: {
        include: ["src/**/*"],
        exclude: [],
        tokenFiles: [],
        componentDirs: [],
        allowRawColorsIn: [],
        rules: {
          rawColor: "error",
          arbitraryValue: "warn",
          fabricatedVar: "error",
          unknownProp: "error",
          invalidPropValue: "error",
          contrast: "warn",
        },
        minContrastAA: 4.5,
        maxDeltaE: 12,
      },
      hash: lock.hash,
      themes: lock.themes,
      tokens: lock.tokens,
      components: lock.components,
      violations: [
        {
          rule: "raw-color",
          severity: "error",
          file: `src/${payload}"\nfile.tsx`,
          line: 1,
          column: 1,
          message: `Found ${payload} "quoted" \\ slash`,
          found: `#123456|${payload}`,
          replacement: `var(--${payload})`,
          autoFixable: true,
        },
      ],
      contrast: [
        {
          theme: evilToken.theme,
          fgToken: evilToken.name,
          fgValue: "#777777",
          bgToken: "--bg",
          bgValue: "#888888",
          ratio: 1.2,
          aaNormal: false,
          aaLarge: false,
          aaaNormal: false,
          aaaLarge: false,
          suggestedFg: evilToken.name,
        },
      ],
      summary: {
        errors: 1,
        warnings: 0,
        totalViolations: 1,
        autoFixable: 1,
        filesScanned: 1,
        contrastFailures: 1,
        driftScore: 96,
      },
    };

    const sarifStr = formatSarif(scan);
    const sarif = JSON.parse(sarifStr);
    assert.equal(sarif.version, "2.1.0");
    assert.equal(sarif.runs[0].results.length, 1);
    assert.ok(sarif.runs[0].results[0].locations[0].physicalLocation.artifactLocation.uri.includes(payload));

    const jsonStr = formatJson(scan);
    const parsedJson = JSON.parse(jsonStr);
    assert.equal(parsedJson.violations.length, 1);

    const diff = diffAgainstLockfile(lock, [
      { ...evilToken, value: "#654321" },
    ], lock.components, lock.themes);

    const md = generateDesignMd(lock, scan.contrast);
    assert.ok(md.includes("# DESIGN.md"));
    // Verify Markdown pipe inside theme/found/value doesn't corrupt columns unexpectedly when escaped
    assert.ok(!md.includes(`\`default"|${payload}\``), "Unescaped pipe in DESIGN.md theme cell");

    const prMd = formatMarkdownPR(scan, diff);
    assert.ok(prMd.includes("## TokenLock Check: FAIL"));
    assert.ok(prMd.includes("\\|"));

    const term = formatTerminal(scan);
    assert.ok(term.includes("tokenlock check"));
  });

  it("handles validateSnippet with empty string and checkContrast edge cases", () => {
    const emptyLock = { tokens: [], components: [] };
    assert.deepEqual(validateSnippet("", "empty.tsx", emptyLock), []);
    assert.equal(checkContrast("not-a-color", "#ffffff", []), null);
    assert.deepEqual(checkContrastPairs([]), []);
  });
});

describe("performance sanity", () => {
  it("scans 50 synthetic TSX files in under 3 seconds", async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), "tokenlock-qa-perf-"));
    try {
      const srcDir = path.join(tmpDir, "src");
      const compDir = path.join(srcDir, "components");
      const pagesDir = path.join(srcDir, "pages");
      await mkdir(compDir, { recursive: true });
      await mkdir(pagesDir, { recursive: true });

      await writeFile(
        path.join(srcDir, "globals.css"),
        `:root {\n  --bg-canvas: #0e1012;\n  --bg-surface: #16191d;\n  --text-primary: #f2f4f7;\n  --accent-primary: #2fb4c8;\n}\n`,
        "utf8",
      );
      await writeFile(
        path.join(compDir, "Button.tsx"),
        `import React from "react";\nexport interface ButtonProps { variant?: "primary" | "ghost"; loading?: boolean; }\nexport function Button({ variant = "primary", loading = false }: ButtonProps) { return <button data-v={variant} disabled={loading} />; }\n`,
        "utf8",
      );

      for (let i = 0; i < 50; i += 1) {
        const tsx = `
import React from "react";
import { Button } from "../components/Button";
export function Page${i}() {
  return (
    <div style={{ background: "#171a1e", color: "var(--text-primary)" }} className="p-[13px] rounded-[6px]">
      <Button variant="primary" isLoading>Save ${i}</Button>
      <span style={{ borderColor: "var(--missing-${i})" }}>Item ${i}</span>
    </div>
  );
}
`;
        await writeFile(path.join(pagesDir, `Page${i}.tsx`), tsx, "utf8");
      }

      const start = performance.now();
      const scan = await scanProject(tmpDir, {
        config: {
          include: ["src/**/*"],
          exclude: ["node_modules/**"],
          tokenFiles: ["src/globals.css"],
          componentDirs: ["src/components"],
          allowRawColorsIn: [],
          rules: {
            rawColor: "error",
            arbitraryValue: "warn",
            fabricatedVar: "error",
            unknownProp: "error",
            invalidPropValue: "error",
            contrast: "warn",
          },
          minContrastAA: 4.5,
          maxDeltaE: 12,
        },
      });
      const elapsedMs = performance.now() - start;

      assert.ok(scan.summary.filesScanned >= 50, `Expected >=50 scanned files, got ${scan.summary.filesScanned}`);
      assert.ok(scan.violations.length >= 150);
      assert.ok(elapsedMs < 3000, `Expected 50-file scan < 3000ms, took ${elapsedMs.toFixed(1)}ms`);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});
