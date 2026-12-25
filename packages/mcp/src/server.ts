import fs from "node:fs/promises";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  OPEN_REGISTRIES,
  adaptAllPatterns,
  adaptPatternToTokens,
  auditComponentQuality,
  auditProjectQuality,
  contrastRatio,
  findNearestColorToken,
  generateAgentRules,
  generateDesignMd,
  generateMcpPromptMessages,
  getPattern,
  listPatterns,
  loadConfig,
  lookupRegistry,
  parseColor,
  readLockfile,
  resolveColorToHex,
  rgbToHex,
  scanProject,
  searchPatterns,
  suggestAccessibleForeground,
  validateSnippet,
  type ComponentContract,
  type DesignToken,
  type Lockfile,
  type PatternCategory,
  type QualityFinding,
  type QualityRuleId,
  type QualitySummary,
  type RgbaColor,
  type ScanResult,
} from "@mujtabazadaii/tokenlock-core";
import { z } from "zod";

const SERVER_NAME = "tokenlock";
const SERVER_VERSION = "0.1.0";
const PATTERN_CATEGORIES = [
  "action",
  "form",
  "data",
  "navigation",
  "feedback",
  "overlay",
  "layout",
] as const;

export interface TokenLockSnapshot {
  locked: boolean;
  projectDir: string;
  lockfile: Lockfile;
  scan?: ScanResult;
}

function jsonToolResponse(payload: unknown, isError = false) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
    ...(isError ? { isError: true } : {}),
  };
}

function roundRatio(ratio: number): number {
  return Math.round(ratio * 100) / 100;
}

function resolveColorOrToken(
  input: string,
  tokens: DesignToken[],
  theme?: string,
): { color: RgbaColor; hex: string; token?: DesignToken; rawInput: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const direct = parseColor(trimmed);
  if (direct) {
    return {
      color: direct,
      hex: rgbToHex(direct, false),
      rawInput: trimmed,
    };
  }

  const normalized = trimmed.startsWith("--") ? trimmed : `--${trimmed}`;
  const candidates = tokens.filter(
    (t) => t.category === "color" && (t.name === trimmed || t.name === normalized),
  );
  if (candidates.length === 0) return null;

  const selected =
    (theme ? candidates.find((t) => t.theme === theme) : undefined) ??
    candidates.find((t) => t.theme === "default" || t.theme === "root" || t.theme === ":root") ??
    candidates[0];

  if (!selected) return null;

  const parsed = parseColor(selected.resolvedValue ?? selected.value);
  if (!parsed) return null;

  return {
    color: parsed,
    hex: rgbToHex(parsed, false),
    token: selected,
    rawInput: trimmed,
  };
}

function buildLockfileFromScan(scan: ScanResult): Lockfile {
  return {
    schemaVersion: 1,
    hash: scan.hash,
    generatedAt: new Date().toISOString(),
    source: scan.dir,
    themes: scan.themes,
    tokens: scan.tokens,
    components: scan.components,
  };
}

async function loadSnapshot(projectDir: string): Promise<TokenLockSnapshot> {
  const resolvedDir = path.resolve(projectDir);
  const existing = await readLockfile(resolvedDir);
  if (existing) {
    return {
      locked: true,
      projectDir: resolvedDir,
      lockfile: existing,
    };
  }

  const scan = await scanProject(resolvedDir);
  return {
    locked: false,
    projectDir: resolvedDir,
    lockfile: buildLockfileFromScan(scan),
    scan,
  };
}

async function loadDesignMd(snapshot: TokenLockSnapshot): Promise<string> {
  if (snapshot.locked) {
    const designMdPath = path.join(snapshot.projectDir, "DESIGN.md");
    try {
      const content = await fs.readFile(designMdPath, "utf8");
      if (content.trim().length > 0) return content;
    } catch {
      // Fall back to generating from the lockfile if DESIGN.md is absent.
    }
  }
  return generateDesignMd(snapshot.lockfile, snapshot.scan?.contrast);
}

function formatTokenSummary(token: DesignToken) {
  const resolvedHex = token.category === "color"
    ? resolveColorToHex(token.resolvedValue ?? token.value) ?? undefined
    : undefined;
  return {
    name: token.name,
    category: token.category,
    theme: token.theme,
    value: token.value,
    ...(token.resolvedValue && token.resolvedValue !== token.value
      ? { resolvedValue: token.resolvedValue }
      : {}),
    ...(resolvedHex ? { hex: resolvedHex } : {}),
    ...(token.utility ? { utility: token.utility } : {}),
    source: token.source,
    line: token.line,
  };
}

function formatComponentContract(component: ComponentContract) {
  return {
    name: component.name,
    file: component.file,
    line: component.line,
    exportType: component.exportType,
    props: component.props.map((prop) => ({
      name: prop.name,
      type: prop.type,
      required: prop.required,
      ...(prop.values && prop.values.length > 0 ? { values: prop.values } : {}),
      ...(prop.defaultValue !== undefined ? { defaultValue: prop.defaultValue } : {}),
      ...(prop.description ? { description: prop.description } : {}),
    })),
  };
}

function extractDependencies(code: string): string[] {
  const deps = new Set<string>();
  const importRe = /\bfrom\s+["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = importRe.exec(code)) !== null) {
    const spec = match[1];
    if (spec && !spec.startsWith(".") && !spec.startsWith("/")) {
      deps.add(spec);
    }
  }
  return [...deps].sort();
}

function summarizeQualityFindings(
  findings: QualityFinding[],
  filesScanned: number,
): QualitySummary {
  let errors = 0;
  let warnings = 0;
  let info = 0;
  const byRule: Partial<Record<QualityRuleId, number>> = {};

  for (const finding of findings) {
    if (finding.severity === "error") errors += 1;
    else if (finding.severity === "warn") warnings += 1;
    else info += 1;
    byRule[finding.rule] = (byRule[finding.rule] ?? 0) + 1;
  }

  const score = Math.max(
    0,
    Math.min(100, Math.round(100 - (errors * 5 + warnings * 2 + info * 0.5))),
  );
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

export function createTokenLockMcpServer(projectDir: string): McpServer {
  const resolvedDir = path.resolve(projectDir);

  const server = new McpServer(
    {
      name: SERVER_NAME,
      version: SERVER_VERSION,
      title: "TokenLock (MujtabaZadaii)",
      description:
        "Lock design tokens, component prop contracts, and WCAG 2.1 contrast rules against drift. Maintained by MujtabaZadaii.",
      websiteUrl: "https://github.com/MujtabaZadaii/tokenlock",
    },
    {
      instructions:
        "TokenLock MCP server by MujtabaZadaii. Never invent barebones UI from scratch: read tokenlock://agent-rules, run search_component_patterns / get_component_blueprint (or 21st.dev / shadcn registries), bind locked tokens, and verify with validate_snippet + audit_component_quality until 0 errors and score >= 95.",
    },
  );

  server.registerResource(
    "design-md",
    "tokenlock://design-md",
    {
      title: "DESIGN.md Contract",
      description: "Design token tables, component prop contracts, and enforcement rules.",
      mimeType: "text/markdown",
    },
    async (uri) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const markdown = await loadDesignMd(snapshot);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/markdown",
            text: markdown,
          },
        ],
      };
    },
  );

  server.registerResource(
    "tokens-lock",
    "tokenlock://tokens-lock",
    {
      title: "tokens.lock.json",
      description: "Canonical locked token and component snapshot (or live fallback when unlocked).",
      mimeType: "application/json",
    },
    async (uri) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const payload = {
        locked: snapshot.locked,
        ...snapshot.lockfile,
      };
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(payload, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    "components",
    "tokenlock://components",
    {
      title: "Component Contracts",
      description: "Extracted component props, types, union values, and defaults.",
      mimeType: "application/json",
    },
    async (uri) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const payload = {
        locked: snapshot.locked,
        hash: snapshot.lockfile.hash,
        count: snapshot.lockfile.components.length,
        components: snapshot.lockfile.components.map(formatComponentContract),
      };
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(payload, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    "patterns",
    "tokenlock://patterns",
    {
      title: "Modern Component Patterns",
      description:
        "Curated modern UI component blueprints adapted to the project's locked design tokens, plus open registry metadata.",
      mimeType: "application/json",
    },
    async (uri) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const adapted = adaptAllPatterns(snapshot.lockfile.tokens);
      const payload = {
        locked: snapshot.locked,
        hash: snapshot.lockfile.hash,
        themes: snapshot.lockfile.themes,
        registries: OPEN_REGISTRIES,
        count: adapted.length,
        patterns: adapted,
      };
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "application/json",
            text: JSON.stringify(payload, null, 2),
          },
        ],
      };
    },
  );

  server.registerResource(
    "agent-rules",
    "tokenlock://agent-rules",
    {
      title: "Agent Enforcement Rules",
      description:
        "Managed Markdown enforcement block with project snapshot, required MCP/CLI workflow, component blueprint table, and hard UI constraints.",
      mimeType: "text/markdown",
    },
    async (uri) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const markdown = generateAgentRules({
        lockfile: snapshot.lockfile,
        patterns: adaptAllPatterns(snapshot.lockfile.tokens),
        registries: OPEN_REGISTRIES,
        hasMcp: true,
      });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: "text/markdown",
            text: markdown,
          },
        ],
      };
    },
  );

  server.registerTool(
    "get_design_tokens",
    {
      title: "Get Design Tokens",
      description:
        "Return design tokens filtered by category and optional theme, with CSS custom property names and Tailwind utilities.",
      inputSchema: {
        category: z
          .enum(["color", "spacing", "radius", "font", "shadow", "other", "all"])
          .default("all")
          .describe("Token category filter."),
        theme: z
          .string()
          .optional()
          .describe("Optional theme scope filter (e.g. default, light, dark)."),
      },
    },
    async ({ category, theme }) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const tokens = snapshot.lockfile.tokens.filter((token) => {
        if (category !== "all" && token.category !== category) return false;
        if (theme && token.theme !== theme) return false;
        return true;
      });

      return jsonToolResponse({
        locked: snapshot.locked,
        hash: snapshot.lockfile.hash,
        themes: snapshot.lockfile.themes,
        category,
        theme: theme ?? null,
        count: tokens.length,
        tokens: tokens.map(formatTokenSummary),
      });
    },
  );

  server.registerTool(
    "find_nearest_token",
    {
      title: "Find Nearest Color Token",
      description:
        "Match a CSS color (hex, rgb, hsl, oklch) to an exact or perceptually nearest color token using CIEDE2000 Delta-E.",
      inputSchema: {
        color: z.string().min(1).describe("Input color string (e.g. #171a1e, oklch(0.68 0.16 218))."),
        theme: z.string().optional().describe("Optional theme scope to prefer when matching."),
      },
    },
    async ({ color, theme }) => {
      if (!parseColor(color)) {
        return jsonToolResponse(
          {
            error: `Unrecognized color format: "${color}". Expected hex, rgb(), hsl(), or oklch().`,
          },
          true,
        );
      }

      const snapshot = await loadSnapshot(resolvedDir);

      const match = findNearestColorToken(color, snapshot.lockfile.tokens, theme);
      if (!match) {
        return jsonToolResponse(
          {
            error: "No color tokens available to match against.",
          },
          true,
        );
      }

      return jsonToolResponse({
        locked: snapshot.locked,
        input: color,
        exact: match.exact,
        deltaE: match.deltaE,
        hex: match.hex,
        cssVar: match.token.name,
        utility: match.token.utility ?? null,
        theme: match.token.theme,
        value: match.token.value,
        ...(match.token.resolvedValue ? { resolvedValue: match.token.resolvedValue } : {}),
        token: formatTokenSummary(match.token),
      });
    },
  );

  server.registerTool(
    "get_component_contract",
    {
      title: "Get Component Contract",
      description:
        "Return exact props, types, required flags, allowed string union values, and defaults for one or all components.",
      inputSchema: {
        name: z.string().optional().describe("Optional component name (e.g. Button, Panel)."),
      },
    },
    async ({ name }) => {
      const snapshot = await loadSnapshot(resolvedDir);
      if (name) {
        const component = snapshot.lockfile.components.find(
          (c) => c.name === name || c.name.toLowerCase() === name.toLowerCase(),
        );
        if (!component) {
          return jsonToolResponse(
            {
              locked: snapshot.locked,
              error: `Component "${name}" not found.`,
              available: snapshot.lockfile.components.map((c) => c.name),
            },
            true,
          );
        }
        return jsonToolResponse({
          locked: snapshot.locked,
          component: formatComponentContract(component),
        });
      }

      return jsonToolResponse({
        locked: snapshot.locked,
        count: snapshot.lockfile.components.length,
        components: snapshot.lockfile.components.map(formatComponentContract),
      });
    },
  );

  server.registerTool(
    "validate_snippet",
    {
      title: "Validate Code Snippet",
      description:
        "Check JSX/TSX/CSS code against the project token and component contracts for raw colors, arbitrary values, fabricated CSS vars, unknown props, and invalid prop values.",
      inputSchema: {
        code: z.string().describe("Source code snippet to validate."),
        filename: z
          .string()
          .default("snippet.tsx")
          .describe("Virtual filename determining parser mode (e.g. component.tsx, styles.css)."),
      },
    },
    async ({ code, filename }) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const violations = validateSnippet(code, filename, snapshot.lockfile);
      const errors = violations.filter((v) => v.severity === "error").length;
      const warnings = violations.filter((v) => v.severity === "warn").length;

      return jsonToolResponse({
        locked: snapshot.locked,
        filename,
        valid: violations.length === 0,
        summary: {
          total: violations.length,
          errors,
          warnings,
          autoFixable: violations.filter((v) => v.autoFixable).length,
        },
        violations,
      });
    },
  );

  server.registerTool(
    "check_contrast",
    {
      title: "Check WCAG Contrast",
      description:
        "Compute WCAG 2.1 contrast ratio between a foreground and background token name or raw color, report AA/AAA pass/fail, and suggest a compliant locked foreground token.",
      inputSchema: {
        foreground: z
          .string()
          .min(1)
          .describe("Foreground token name (e.g. --text-muted) or raw CSS color."),
        background: z
          .string()
          .min(1)
          .describe("Background token name (e.g. --bg-surface) or raw CSS color."),
        level: z
          .enum(["AA", "AAA"])
          .default("AA")
          .describe("Target WCAG conformance level for normal text suggestions."),
        theme: z
          .string()
          .optional()
          .describe("Optional theme scope to resolve token names against (e.g. default, light, dark)."),
      },
    },
    async ({ foreground, background, level, theme }) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const fg = resolveColorOrToken(foreground, snapshot.lockfile.tokens, theme);
      if (!fg) {
        return jsonToolResponse(
          {
            error: `Could not resolve foreground color or token: "${foreground}".`,
          },
          true,
        );
      }

      const bg = resolveColorOrToken(background, snapshot.lockfile.tokens, theme ?? fg.token?.theme);
      if (!bg) {
        return jsonToolResponse(
          {
            error: `Could not resolve background color or token: "${background}".`,
          },
          true,
        );
      }

      const ratio = roundRatio(contrastRatio(fg.color, bg.color));
      const aaNormal = ratio >= 4.5;
      const aaLarge = ratio >= 3.0;
      const aaaNormal = ratio >= 7.0;
      const aaaLarge = ratio >= 4.5;
      const minRatio = level === "AAA" ? 7.0 : 4.5;
      const passes = ratio >= minRatio;

      let suggestedFg: string | null = null;
      if (!passes) {
        const themeCandidates = fg.token
          ? snapshot.lockfile.tokens.filter((t) => t.theme === fg.token?.theme)
          : snapshot.lockfile.tokens;
        suggestedFg =
          suggestAccessibleForeground(
            fg.hex,
            bg.hex,
            minRatio,
            themeCandidates.length > 0 ? themeCandidates : snapshot.lockfile.tokens,
          ) ??
          suggestAccessibleForeground(fg.hex, bg.hex, minRatio, snapshot.lockfile.tokens) ??
          null;
      }

      return jsonToolResponse({
        locked: snapshot.locked,
        foreground: fg.token?.name ?? fg.rawInput,
        foregroundHex: fg.hex,
        background: bg.token?.name ?? bg.rawInput,
        backgroundHex: bg.hex,
        level,
        ratio,
        passes,
        aaNormal,
        aaLarge,
        aaaNormal,
        aaaLarge,
        suggestedFg,
      });
    },
  );

  server.registerTool(
    "scan_project",
    {
      title: "Scan Project Drift",
      description:
        "Run a live TokenLock scan on the project and return driftScore, summary counts, and top violations.",
      inputSchema: {
        includeWarnings: z
          .boolean()
          .default(true)
          .describe("Include warning-level violations in the returned list."),
      },
    },
    async ({ includeWarnings }) => {
      const scan = await scanProject(resolvedDir);
      const locked = (await readLockfile(resolvedDir)) !== null;
      const filtered = includeWarnings
        ? scan.violations
        : scan.violations.filter((v) => v.severity === "error");

      return jsonToolResponse({
        locked,
        dir: scan.dir,
        hash: scan.hash,
        themes: scan.themes,
        driftScore: scan.summary.driftScore,
        summary: scan.summary,
        totalReturned: Math.min(filtered.length, 50),
        truncated: filtered.length > 50,
        violations: filtered.slice(0, 50),
      });
    },
  );

  server.registerTool(
    "search_component_patterns",
    {
      title: "Search Component Patterns",
      description:
        "Search curated modern UI component patterns adapted to project tokens, with optional open registry discovery (shadcn, 21st.dev, Magic UI).",
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe("Search query matching pattern id, name, tags, or description."),
        category: z
          .enum(["action", "form", "data", "navigation", "feedback", "overlay", "layout", "all"])
          .optional()
          .describe("Optional pattern category filter."),
        theme: z
          .string()
          .optional()
          .describe("Optional theme scope for adapting pattern tokens."),
        includeRegistry: z
          .boolean()
          .optional()
          .describe("Include registry lookup results (live only when config.registry.offline is false)."),
      },
    },
    async ({ query, category, theme, includeRegistry }) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const searchQuery = query ?? "";
      const resolvedCategory: PatternCategory | undefined =
        category && category !== "all" ? category : undefined;
      const matched = searchPatterns(searchQuery, resolvedCategory);

      const patterns = matched.map((pattern) => {
        const adapted = adaptPatternToTokens(pattern, snapshot.lockfile.tokens, theme);
        const matchedTokens = adapted.resolvedTokens.filter((t) => t.matched).length;
        return {
          id: adapted.patternId,
          name: adapted.name,
          category: adapted.category,
          theme: adapted.theme,
          description: pattern.description,
          tags: pattern.tags,
          matchedTokens,
          totalTokens: adapted.resolvedTokens.length,
          missingSlots: adapted.missingSlots,
          contrastWarningCount: adapted.contrastWarnings.length,
          states: adapted.states,
          registryRefs: adapted.registryRefs,
          accessibilitySummary: adapted.accessibilityNotes[0] ?? "",
          accessibilityNotes: adapted.accessibilityNotes,
        };
      });

      let registry: {
        query: string;
        liveUsed: boolean;
        offlineFallback: boolean;
        matches: unknown[];
        errors: string[];
        discoveryCommands: string[];
      } | null = null;

      if (includeRegistry === true) {
        const config = await loadConfig(resolvedDir);
        const lookup = await lookupRegistry(searchQuery, {
          category: resolvedCategory,
          config: config.registry,
          live: config.registry?.offline === false,
        });
        registry = {
          query: lookup.query,
          liveUsed: lookup.liveUsed,
          offlineFallback: lookup.offlineFallback,
          matches: lookup.matches,
          errors: lookup.errors,
          discoveryCommands: lookup.discoveryCommands,
        };
      }

      return jsonToolResponse({
        locked: snapshot.locked,
        hash: snapshot.lockfile.hash,
        themes: snapshot.lockfile.themes,
        query: searchQuery,
        category: resolvedCategory ?? "all",
        count: patterns.length,
        patterns,
        registry,
      });
    },
  );

  server.registerTool(
    "get_component_blueprint",
    {
      title: "Get Component Blueprint",
      description:
        "Return a full token-adapted TSX blueprint, resolved tokens, missing slots, contrast warnings, states, accessibility notes, registry references, and dependencies for a pattern ID.",
      inputSchema: {
        id: z.string().min(1).describe("Pattern ID (e.g. button, data-table, command-palette)."),
        theme: z
          .string()
          .optional()
          .describe("Optional theme scope for adapting pattern tokens."),
      },
    },
    async ({ id, theme }) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const pattern = getPattern(id);
      if (!pattern) {
        return jsonToolResponse(
          {
            locked: snapshot.locked,
            error: `Pattern "${id}" not found.`,
            available: listPatterns().map((p) => p.id),
          },
          true,
        );
      }

      const adapted = adaptPatternToTokens(pattern, snapshot.lockfile.tokens, theme);
      return jsonToolResponse({
        locked: snapshot.locked,
        id: adapted.patternId,
        name: adapted.name,
        category: adapted.category,
        description: pattern.description,
        tags: pattern.tags,
        useWhen: pattern.useWhen,
        avoidWhen: pattern.avoidWhen,
        theme: adapted.theme,
        adaptedTsx: adapted.code,
        resolvedTokens: adapted.resolvedTokens,
        missingSlots: adapted.missingSlots,
        contrastWarnings: adapted.contrastWarnings,
        states: adapted.states,
        accessibility: adapted.accessibilityNotes,
        registryRefs: adapted.registryRefs,
        dependencies: extractDependencies(adapted.code),
      });
    },
  );

  server.registerTool(
    "audit_component_quality",
    {
      title: "Audit Component Quality",
      description:
        "Run modern UI craft and accessibility quality checks on a TSX/JSX code snippet or across the entire project when code is omitted.",
      inputSchema: {
        code: z
          .string()
          .optional()
          .describe("Optional TSX/JSX source snippet to audit. Omit to audit the whole project."),
        filename: z
          .string()
          .optional()
          .describe("Virtual filename for snippet auditing (defaults to snippet.tsx)."),
      },
    },
    async ({ code, filename }) => {
      const config = await loadConfig(resolvedDir);
      const snapshot = await loadSnapshot(resolvedDir);

      if (code !== undefined) {
        const targetFile = filename ?? "snippet.tsx";
        const findings = auditComponentQuality(code, targetFile, {
          themes: snapshot.lockfile.themes,
          ...(config.quality?.rules ? { rules: config.quality.rules } : {}),
        });
        const summary = summarizeQualityFindings(findings, 1);

        return jsonToolResponse({
          locked: snapshot.locked,
          mode: "snippet",
          filename: targetFile,
          themes: snapshot.lockfile.themes,
          score: summary.score,
          summary,
          findings,
        });
      }

      const result = await auditProjectQuality(resolvedDir, {
        config,
        themes: snapshot.lockfile.themes,
      });

      return jsonToolResponse({
        locked: snapshot.locked,
        mode: "project",
        dir: result.dir,
        themes: result.themes,
        score: result.summary.score,
        summary: result.summary,
        totalReturned: Math.min(result.findings.length, 100),
        truncated: result.findings.length > 100,
        findings: result.findings.slice(0, 100),
      });
    },
  );

  server.registerPrompt(
    "build_ui_component",
    {
      title: "Build UI Component",
      description:
        "Assemble a token-bound UI component prompt grounded in matched blueprints, locked tokens, and verification steps.",
      argsSchema: {
        goal: z.string().describe("Target component goal or user requirement (e.g. billing table)."),
        category: z
          .enum(PATTERN_CATEGORIES)
          .optional()
          .describe("Optional component pattern category filter."),
        theme: z
          .string()
          .optional()
          .describe("Optional theme scope for adapting pattern tokens."),
      },
    },
    async ({ goal, category, theme }) => {
      const snapshot = await loadSnapshot(resolvedDir);
      const matched = searchPatterns(goal, category);
      const selected =
        matched.length > 0
          ? matched.slice(0, 5)
          : category
            ? searchPatterns("", category).slice(0, 3)
            : [];
      const patterns = selected.map((pattern) =>
        adaptPatternToTokens(pattern, snapshot.lockfile.tokens, theme),
      );
      const text = generateMcpPromptMessages("build", {
        goal,
        ...(category ? { category } : {}),
        ...(theme ? { theme } : {}),
        patterns,
        lockfile: snapshot.lockfile,
      });
      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text,
            },
          },
        ],
      };
    },
  );

  server.registerPrompt(
    "upgrade_legacy_component",
    {
      title: "Upgrade Legacy Component",
      description:
        "Audit a legacy UI component and generate a modernization prompt grounded in matched blueprints and locked tokens.",
      argsSchema: {
        code: z.string().describe("Existing JSX/TSX component source code to upgrade."),
        filename: z
          .string()
          .optional()
          .describe("Optional target filename (defaults to LegacyComponent.tsx)."),
        theme: z
          .string()
          .optional()
          .describe("Optional theme scope for adapting pattern tokens."),
      },
    },
    async ({ code, filename, theme }) => {
      const config = await loadConfig(resolvedDir);
      const snapshot = await loadSnapshot(resolvedDir);
      const targetFile = filename ?? "LegacyComponent.tsx";
      const findings = auditComponentQuality(code, targetFile, {
        themes: snapshot.lockfile.themes,
        ...(config.quality?.rules ? { rules: config.quality.rules } : {}),
      });

      const adaptedAll = adaptAllPatterns(snapshot.lockfile.tokens, theme);
      const adaptedById = new Map(adaptedAll.map((p) => [p.patternId, p]));

      const matchedIds = new Set<string>();
      for (const finding of findings) {
        const candidateId = (finding as { patternId?: unknown }).patternId;
        if (typeof candidateId === "string" && adaptedById.has(candidateId)) {
          matchedIds.add(candidateId);
        }
      }

      let patterns = [...matchedIds]
        .map((id) => adaptedById.get(id))
        .filter((p): p is NonNullable<typeof p> => p !== undefined);

      if (patterns.length === 0) {
        patterns = adaptedAll.slice(0, 3);
      }

      const text = generateMcpPromptMessages("upgrade", {
        code,
        filename: targetFile,
        ...(theme ? { theme } : {}),
        patterns,
        lockfile: snapshot.lockfile,
      });
      return {
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text,
            },
          },
        ],
      };
    },
  );

  return server;
}

export async function startTokenLockMcpServer(projectDir: string): Promise<McpServer> {
  const server = createTokenLockMcpServer(projectDir);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  return server;
}
