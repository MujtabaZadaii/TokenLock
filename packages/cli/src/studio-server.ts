import fs from "node:fs/promises";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CONFIG_FILENAME,
  OPEN_REGISTRIES,
  adaptAllPatterns,
  adaptPatternToTokens,
  applyAutoFixes,
  auditComponentQuality,
  auditProjectQuality,
  buildComponentsJsonSnippet,
  checkContrast,
  checkContrastPairs,
  createLockfile,
  diffAgainstLockfile,
  extractTokensFromCssText,
  findNearestColorToken,
  formatMarkdownPR,
  formatSarif,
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
  scanProject,
  validateSnippet,
  writeLockfile,
  type ContrastResult,
  type Lockfile,
  type PatternCategory,
  type QualityAuditResult,
  type QualityFinding,
  type QualityRuleId,
  type QualitySummary,
  type RegistryStatus,
  type ScanResult,
  type TokenDiff,
} from "@mujtabazadaii/tokenlock-core";

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

export interface StudioState {
  dir: string;
  lockfile: Lockfile | null;
  scan: ScanResult;
  diff: TokenDiff | null;
  designMd: string;
  patternsMd: string;
  agentRulesMd: string;
  cursorRuleMdc: string;
  quality: QualityAuditResult;
  registryStatus: RegistryStatus;
  mcpConfig: {
    cursor: Record<string, unknown>;
    claudeCode: Record<string, unknown>;
    codex: string;
  };
  sarif: Record<string, unknown>;
  markdown: string;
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

function summarizeQualityFindings(findings: QualityFinding[], filesScanned: number): QualitySummary {
  let errors = 0;
  let warnings = 0;
  let info = 0;
  const byRule: Partial<Record<QualityRuleId, number>> = {};

  for (const f of findings) {
    if (f.severity === "error") errors += 1;
    else if (f.severity === "warn") warnings += 1;
    else info += 1;
    byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
  }

  const score = Math.max(0, Math.min(100, Math.round(100 - (errors * 5 + warnings * 2 + info * 0.5))));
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

export interface StudioServerOptions {
  dir: string;
  port?: number;
  host?: string;
}

export interface StudioServerHandle {
  server: http.Server;
  url: string;
  port: number;
  close: () => Promise<void>;
}

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const CLI_ENTRY_PATH = path.resolve(MODULE_DIR, "index.js");

async function resolveStudioPublicDir(): Promise<string> {
  const candidates: string[] = [];
  try {
    const req = createRequire(import.meta.url);
    const studioPkg = req.resolve("@mujtabazadaii/tokenlock-studio/package.json");
    candidates.push(path.join(path.dirname(studioPkg), "public"));
  } catch {
    // Fall back to relative workspace paths below.
  }
  candidates.push(
    path.resolve(MODULE_DIR, "../../studio/public"),
    path.resolve(MODULE_DIR, "../../../packages/studio/public"),
  );

  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate);
      if (stat.isDirectory()) {
        return candidate;
      }
    } catch {
      // Try next candidate
    }
  }

  return candidates[0]!;
}

function buildMcpConfig(projectDir: string): StudioState["mcpConfig"] {
  const entry = {
    mcpServers: {
      tokenlock: {
        command: "node",
        args: [CLI_ENTRY_PATH, "mcp", "--dir", projectDir],
      },
    },
  };

  const codex = [
    "[mcp_servers.tokenlock]",
    'command = "node"',
    `args = ${JSON.stringify([CLI_ENTRY_PATH, "mcp", "--dir", projectDir])}`,
  ].join("\n");

  return {
    cursor: entry,
    claudeCode: entry,
    codex,
  };
}

function applyCorsHeaders(req: IncomingMessage, res: ServerResponse): void {
  const origin = req.headers.origin;
  if (typeof origin === "string" && LOCALHOST_ORIGIN_RE.test(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
}

function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
}

function sendJson(req: IncomingMessage, res: ServerResponse, status: number, payload: unknown): void {
  applySecurityHeaders(res);
  applyCorsHeaders(req, res);
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Content-Length": Buffer.byteLength(body, "utf8"),
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      const err = new Error("Request body exceeds 2 MB limit.") as Error & { statusCode?: number };
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return {};
  }

  const text = Buffer.concat(chunks).toString("utf8").trim();
  if (!text) {
    return {};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    const err = new Error("Invalid JSON request body.") as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const err = new Error("JSON request body must be an object.") as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }

  return parsed as Record<string, unknown>;
}

function resolveTargetDir(defaultDir: string, requested?: string | null): string {
  if (!requested || requested.trim().length === 0) {
    return defaultDir;
  }
  return path.resolve(defaultDir, requested.trim());
}

export async function buildStudioState(targetDir: string): Promise<StudioState> {
  const resolvedDir = path.resolve(targetDir);
  const lockfile = await readLockfile(resolvedDir);
  const scan = await scanProject(resolvedDir, lockfile ? { lockfile } : undefined);
  const diff = lockfile
    ? diffAgainstLockfile(lockfile, scan.tokens, scan.components, scan.themes)
    : null;

  const activeLockfile =
    lockfile ??
    createLockfile({
      source: scan.config.url ?? resolvedDir,
      themes: scan.themes,
      tokens: scan.tokens,
      components: scan.components,
    });

  const designMd = generateDesignMd(activeLockfile, scan.contrast);
  const adaptedPatterns = adaptAllPatterns(activeLockfile.tokens);
  const patternsMd = generatePatternsMd(adaptedPatterns);
  const agentRulesInput = {
    lockfile: activeLockfile,
    patterns: adaptedPatterns,
    registries: OPEN_REGISTRIES,
    hasMcp: true,
  };
  const agentRulesMd = generateAgentRules(agentRulesInput);
  const cursorRuleMdc = generateCursorMdc(agentRulesInput);
  const quality = await auditProjectQuality(resolvedDir, {
    config: scan.config,
    themes: scan.themes,
  });
  const registryStatus = getRegistryStatus(scan.config.registry);
  const sarif = JSON.parse(formatSarif(scan)) as Record<string, unknown>;
  const markdown = formatMarkdownPR(scan, diff ?? undefined);
  const mcpConfig = buildMcpConfig(resolvedDir);

  return {
    dir: resolvedDir,
    lockfile,
    scan,
    diff,
    designMd,
    patternsMd,
    agentRulesMd,
    cursorRuleMdc,
    quality,
    registryStatus,
    mcpConfig,
    sarif,
    markdown,
  };
}

async function getActiveTokensAndConfig(targetDir: string) {
  const config = await loadConfig(targetDir);
  const lockfile = await readLockfile(targetDir);
  if (lockfile) {
    return { config, lockfile, tokens: lockfile.tokens };
  }
  const scan = await scanProject(targetDir, { config });
  const transient = createLockfile({
    source: scan.config.url ?? targetDir,
    themes: scan.themes,
    tokens: scan.tokens,
    components: scan.components,
  });
  return { config: scan.config, lockfile: transient, tokens: scan.tokens };
}

function hasTraversalAttempt(rawPath: string): { badRequest?: boolean; forbidden?: boolean } {
  if (rawPath.includes("\0") || /%00/i.test(rawPath)) {
    return { badRequest: true };
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return { badRequest: true };
  }

  if (decoded.includes("\0")) {
    return { badRequest: true };
  }

  if (
    /%2e%2e/i.test(rawPath) ||
    /%5c/i.test(rawPath) ||
    rawPath.includes("\\") ||
    decoded.includes("\\") ||
    /(^|\/)\.\.(\/|$)/.test(rawPath) ||
    /(^|\/)\.\.(\/|$)/.test(decoded)
  ) {
    return { forbidden: true };
  }

  return {};
}

function sendText(res: ServerResponse, status: number, message: string): void {
  applySecurityHeaders(res);
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(message);
}

async function serveStatic(staticDir: string, rawPath: string, res: ServerResponse): Promise<void> {
  const traversalCheck = hasTraversalAttempt(rawPath);
  if (traversalCheck.badRequest) {
    sendText(res, 400, "Bad request");
    return;
  }
  if (traversalCheck.forbidden) {
    sendText(res, 403, "Forbidden");
    return;
  }

  const decodedPath = decodeURIComponent(rawPath);

  let relativePath: string;
  if (decodedPath === "/" || decodedPath === "/index.html") {
    relativePath = "index.html";
  } else if (decodedPath === "/studio" || decodedPath === "/studio/" || decodedPath === "/studio.html") {
    relativePath = "studio.html";
  } else {
    relativePath = decodedPath.replace(/^\/+/, "");
  }

  const resolved = path.resolve(staticDir, relativePath);

  if (resolved !== staticDir && !resolved.startsWith(staticDir + path.sep)) {
    sendText(res, 403, "Forbidden");
    return;
  }

  let filePath = resolved;
  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      filePath = path.join(filePath, "index.html");
    }
  } catch {
    // Serve index.html only for extensionless non-studio routes
    if (path.extname(relativePath) === "") {
      filePath = path.join(staticDir, relativePath.startsWith("studio/") ? "studio.html" : "index.html");
    } else {
      sendText(res, 404, "Not found");
      return;
    }
  }

  try {
    const content = await fs.readFile(filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? "application/octet-stream";
    applySecurityHeaders(res);
    res.writeHead(200, {
      "Content-Type": contentType,
      "Content-Length": content.length,
      "Cache-Control": ext === ".html" ? "no-store" : "no-cache",
    });
    res.end(content);
  } catch {
    sendText(res, 404, "Not found");
  }
}

export async function startStudioServer(options: StudioServerOptions): Promise<StudioServerHandle> {
  const defaultDir = path.resolve(options.dir);
  const host = options.host ?? "127.0.0.1";
  const requestedPort = options.port ?? 4173;
  const staticDir = await resolveStudioPublicDir();

  const server = http.createServer(async (req, res) => {
    applySecurityHeaders(res);
    const method = req.method ?? "GET";
    const rawUrl = req.url ?? "/";
    const rawPath = rawUrl.split(/[?#]/, 1)[0] ?? "/";

    const traversalCheck = hasTraversalAttempt(rawPath);
    if (traversalCheck.badRequest) {
      sendText(res, 400, "Bad request");
      return;
    }
    if (traversalCheck.forbidden) {
      sendText(res, 403, "Forbidden");
      return;
    }

    const reqUrl = new URL(rawUrl, `http://${host}:${requestedPort || 80}`);
    const pathname = reqUrl.pathname;

    try {
      if (pathname.startsWith("/api/")) {
        if (method === "OPTIONS") {
          applyCorsHeaders(req, res);
          res.writeHead(204);
          res.end();
          return;
        }

        if (pathname === "/api/health" && method === "GET") {
          sendJson(req, res, 200, { ok: true });
          return;
        }

        if (pathname === "/api/state" && method === "GET") {
          const targetDir = resolveTargetDir(defaultDir, reqUrl.searchParams.get("dir"));
          const state = await buildStudioState(targetDir);
          sendJson(req, res, 200, state);
          return;
        }

        if (pathname === "/api/lock" && method === "POST") {
          const body = await readJsonBody(req);
          const requestedDir = typeof body.dir === "string" ? body.dir : undefined;
          const targetDir = resolveTargetDir(defaultDir, requestedDir);
          const config = await loadConfig(targetDir);
          const scan = await scanProject(targetDir, { config });
          const lockfile = createLockfile({
            source: scan.config.url ?? targetDir,
            themes: scan.themes,
            tokens: scan.tokens,
            components: scan.components,
          });

          await fs.mkdir(targetDir, { recursive: true });
          await fs.writeFile(
            path.join(targetDir, CONFIG_FILENAME),
            `${JSON.stringify(scan.config, null, 2)}\n`,
            "utf8",
          );
          await writeLockfile(targetDir, lockfile);
          await fs.writeFile(
            path.join(targetDir, "DESIGN.md"),
            generateDesignMd(lockfile, scan.contrast),
            "utf8",
          );

          const state = await buildStudioState(targetDir);
          sendJson(req, res, 200, state);
          return;
        }

        if (pathname === "/api/validate-snippet" && method === "POST") {
          const body = await readJsonBody(req);
          const code = body.code;
          const filename = typeof body.filename === "string" ? body.filename : "snippet.tsx";
          const requestedDir = typeof body.dir === "string" ? body.dir : undefined;

          if (typeof code !== "string") {
            sendJson(req, res, 400, { error: "Field \"code\" must be a string." });
            return;
          }

          const targetDir = resolveTargetDir(defaultDir, requestedDir);
          const { config, lockfile } = await getActiveTokensAndConfig(targetDir);
          const violations = validateSnippet(code, filename, lockfile, config);

          let contrast: ContrastResult[] = [];
          if (filename.toLowerCase().endsWith(".css")) {
            const snippetTokens = extractTokensFromCssText(code, filename);
            if (snippetTokens.length > 0) {
              contrast = checkContrastPairs(snippetTokens, config.minContrastAA);
            }
          }

          sendJson(req, res, 200, { violations, contrast });
          return;
        }

        if (pathname === "/api/contrast" && method === "POST") {
          const body = await readJsonBody(req);
          const foreground = body.foreground;
          const background = body.background;
          const theme = typeof body.theme === "string" && body.theme.length > 0 ? body.theme : undefined;
          const requestedDir = typeof body.dir === "string" ? body.dir : undefined;

          if (typeof foreground !== "string" || typeof background !== "string") {
            sendJson(req, res, 400, { error: "Fields \"foreground\" and \"background\" must be strings." });
            return;
          }

          const targetDir = resolveTargetDir(defaultDir, requestedDir);
          const { config, tokens } = await getActiveTokensAndConfig(targetDir);
          const result = checkContrast(foreground, background, tokens, config.minContrastAA, theme);

          if (!result) {
            sendJson(req, res, 400, { error: "Unable to parse foreground or background color." });
            return;
          }

          sendJson(req, res, 200, result);
          return;
        }

        if (pathname === "/api/nearest-token" && method === "POST") {
          const body = await readJsonBody(req);
          const color = body.color;
          const theme = typeof body.theme === "string" && body.theme.length > 0 ? body.theme : undefined;
          const requestedDir = typeof body.dir === "string" ? body.dir : undefined;

          if (typeof color !== "string" || color.trim().length === 0) {
            sendJson(req, res, 400, { error: "Field \"color\" must be a non-empty string." });
            return;
          }

          const targetDir = resolveTargetDir(defaultDir, requestedDir);
          const { tokens } = await getActiveTokensAndConfig(targetDir);
          const match = findNearestColorToken(color, tokens, theme);

          if (!match) {
            sendJson(req, res, 400, { error: "Unable to parse color or no color tokens found." });
            return;
          }

          sendJson(req, res, 200, match);
          return;
        }

        if (pathname === "/api/fix" && method === "POST") {
          const body = await readJsonBody(req);
          const dryRun = Boolean(body.dryRun);
          const requestedDir = typeof body.dir === "string" ? body.dir : undefined;
          const targetDir = resolveTargetDir(defaultDir, requestedDir);
          const lockfile = await readLockfile(targetDir);

          const fixResult = await applyAutoFixes(targetDir, {
            dryRun,
            lockfile: lockfile ?? undefined,
          });
          const state = await buildStudioState(targetDir);

          sendJson(req, res, 200, { ...fixResult, state });
          return;
        }

        if (pathname === "/api/patterns" && method === "GET") {
          const q = reqUrl.searchParams.get("q") ?? "";
          const categoryParam = reqUrl.searchParams.get("category")?.trim() || undefined;
          const theme = reqUrl.searchParams.get("theme")?.trim() || undefined;
          const live = reqUrl.searchParams.get("live");
          const targetDir = resolveTargetDir(defaultDir, reqUrl.searchParams.get("dir"));

          if (categoryParam && !VALID_PATTERN_CATEGORIES.has(categoryParam as PatternCategory)) {
            sendJson(req, res, 400, {
              error: `Invalid category "${categoryParam}".`,
              available: [...VALID_PATTERN_CATEGORIES],
            });
            return;
          }

          const { config, tokens } = await getActiveTokensAndConfig(targetDir);
          const shouldLookupLive = live === "1" && config.registry?.offline === false;
          const lookup = await lookupRegistry(q, {
            category: categoryParam as PatternCategory | undefined,
            config: config.registry,
            live: shouldLookupLive,
          });
          const patterns = lookup.patterns.map((pattern) =>
            adaptPatternToTokens(pattern, tokens, theme),
          );

          sendJson(req, res, 200, {
            patterns,
            registries: OPEN_REGISTRIES,
            componentsJson: buildComponentsJsonSnippet(),
            registryStatus: getRegistryStatus(config.registry),
            lookup,
          });
          return;
        }

        if (pathname.startsWith("/api/patterns/") && method === "GET") {
          const rawId = pathname.slice("/api/patterns/".length);
          const available = listPatterns().map((p) => p.id);
          if (!rawId || rawId.includes("/")) {
            sendJson(req, res, 404, { error: `Pattern "${rawId}" not found.`, available });
            return;
          }

          let decodedId: string;
          try {
            decodedId = decodeURIComponent(rawId);
          } catch {
            sendJson(req, res, 400, { error: "Invalid pattern id encoding." });
            return;
          }

          if (/[\/\\\0]/.test(decodedId) || decodedId.includes("..")) {
            sendJson(req, res, 403, { error: "Invalid pattern id." });
            return;
          }

          const pattern = getPattern(decodedId);
          if (!pattern) {
            sendJson(req, res, 404, { error: `Pattern "${decodedId}" not found.`, available });
            return;
          }

          const theme = reqUrl.searchParams.get("theme")?.trim() || undefined;
          const targetDir = resolveTargetDir(defaultDir, reqUrl.searchParams.get("dir"));
          const { tokens } = await getActiveTokensAndConfig(targetDir);
          sendJson(req, res, 200, adaptPatternToTokens(pattern, tokens, theme));
          return;
        }

        if (pathname === "/api/audit-quality" && method === "POST") {
          const body = await readJsonBody(req);
          const requestedDir = typeof body.dir === "string" ? body.dir : undefined;
          const targetDir = resolveTargetDir(defaultDir, requestedDir);

          if (body.code !== undefined && typeof body.code !== "string") {
            sendJson(req, res, 400, { error: "Field \"code\" must be a string when provided." });
            return;
          }

          const { config, lockfile } = await getActiveTokensAndConfig(targetDir);
          if (typeof body.code === "string") {
            const filename =
              typeof body.filename === "string" && body.filename.trim().length > 0
                ? body.filename
                : "snippet.tsx";
            const findings = auditComponentQuality(body.code, filename, {
              themes: lockfile.themes,
              ...(config.quality?.rules ? { rules: config.quality.rules } : {}),
            });
            const summary = summarizeQualityFindings(findings, 1);
            sendJson(req, res, 200, {
              dir: targetDir,
              themes: lockfile.themes,
              findings,
              summary,
            });
            return;
          }

          const result = await auditProjectQuality(targetDir, {
            config,
            themes: lockfile.themes,
          });
          sendJson(req, res, 200, result);
          return;
        }

        if (pathname === "/api/registry/status" && method === "GET") {
          const targetDir = resolveTargetDir(defaultDir, reqUrl.searchParams.get("dir"));
          const config = await loadConfig(targetDir);
          sendJson(req, res, 200, getRegistryStatus(config.registry));
          return;
        }

        if (pathname === "/api/agent-rules" && method === "GET") {
          const targetDir = resolveTargetDir(defaultDir, reqUrl.searchParams.get("dir"));
          const { lockfile } = await getActiveTokensAndConfig(targetDir);
          const adaptedPatterns = adaptAllPatterns(lockfile.tokens);
          const agentRulesInput = {
            lockfile,
            patterns: adaptedPatterns,
            registries: OPEN_REGISTRIES,
            hasMcp: true,
          };
          sendJson(req, res, 200, {
            agentsMd: generateAgentRules(agentRulesInput),
            cursorRuleMdc: generateCursorMdc(agentRulesInput),
            patternsMd: generatePatternsMd(adaptedPatterns),
          });
          return;
        }

        sendJson(req, res, 404, { error: `Unknown API route: ${method} ${pathname}` });
        return;
      }

      if (method !== "GET" && method !== "HEAD") {
        sendText(res, 405, "Method not allowed");
        return;
      }

      await serveStatic(staticDir, rawPath, res);
    } catch (error) {
      const err = error as Error & { statusCode?: number };
      const status = typeof err.statusCode === "number" ? err.statusCode : 500;
      sendJson(req, res, status, { error: err.message || "Internal server error" });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(requestedPort, host, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort = typeof address === "object" && address !== null ? address.port : requestedPort;
  const displayHost = host === "0.0.0.0" ? "localhost" : host;
  const url = `http://${displayHost}:${actualPort}`;

  const close = () =>
    new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) reject(err);
        else resolve();
      });
    });

  return { server, url, port: actualPort, close };
}
