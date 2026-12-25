import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { startStudioServer } from "../dist/studio-server.js";

const execFileAsync = promisify(execFile);
const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, "../../..");
const CLI_PATH = path.resolve(REPO_ROOT, "packages/cli/dist/index.js");
const DEMO_FIXTURE = path.resolve(REPO_ROOT, "fixtures/demo-app");
const STUDIO_PUBLIC = path.resolve(REPO_ROOT, "packages/studio/public");

function rawGet(port, rawPath) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port, path: rawPath, method: "GET" },
      (res) => {
        res.resume();
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers }));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

async function runCli(args, cwd = REPO_ROOT) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI_PATH, ...args], { cwd });
    return { code: 0, stdout, stderr };
  } catch (err) {
    return {
      code: typeof err.code === "number" ? err.code : 1,
      stdout: err.stdout ?? "",
      stderr: err.stderr ?? "",
    };
  }
}

async function copyDemoFixture(prefix) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  await fs.cp(DEMO_FIXTURE, dir, { recursive: true });
  return dir;
}

describe("tokenlock CLI", () => {
  let demoCopy;
  let cleanDir;

  before(async () => {
    demoCopy = await copyDemoFixture("tokenlock-cli-demo-");
    cleanDir = await fs.mkdtemp(path.join(os.tmpdir(), "tokenlock-cli-clean-"));
    await fs.mkdir(path.join(cleanDir, "src/app"), { recursive: true });
    await fs.mkdir(path.join(cleanDir, "src/pages"), { recursive: true });
    await fs.writeFile(
      path.join(cleanDir, "src/app/globals.css"),
      `:root {\n  --bg-surface: #ffffff;\n  --text-primary: #111827;\n}\n`,
      "utf8",
    );
    await fs.writeFile(
      path.join(cleanDir, "src/pages/Home.tsx"),
      `export function Home() {\n  return <div className="bg-[var(--bg-surface)] text-[var(--text-primary)]">Hello</div>;\n}\n`,
      "utf8",
    );
  });

  after(async () => {
    await fs.rm(demoCopy, { recursive: true, force: true });
    await fs.rm(cleanDir, { recursive: true, force: true });
  });

  it("prints help and version with exit code 0", async () => {
    const helpRes = await runCli(["help"]);
    assert.equal(helpRes.code, 0);
    assert.match(helpRes.stdout, /Usage: tokenlock <command>/);
    assert.match(helpRes.stdout, /\binit\b/);
    assert.match(helpRes.stdout, /\bsetup\b/);
    assert.match(helpRes.stdout, /\badd\b/);
    assert.match(helpRes.stdout, /\bcheck\b/);
    assert.match(helpRes.stdout, /\bpatterns\b/);
    assert.match(helpRes.stdout, /\bpattern\b/);
    assert.match(helpRes.stdout, /\bquality\b/);
    assert.match(helpRes.stdout, /\bstudio\b/);

    const versionRes = await runCli(["--version"]);
    assert.equal(versionRes.code, 0);
    assert.match(versionRes.stdout.trim(), /^\d+\.\d+\.\d+/);
  });

  it("returns exit code 1 on unknown flags or invalid format", async () => {
    const res = await runCli(["check", "--format", "xml"]);
    assert.equal(res.code, 1);
    assert.match(res.stderr, /Invalid --format/);
  });

  it("init writes config, lockfile, and DESIGN.md", async () => {
    const res = await runCli(["init", "--dir", demoCopy]);
    assert.equal(res.code, 0, res.stderr);
    assert.match(res.stdout, /Initialized TokenLock/);

    const [cfg, lock, designMd] = await Promise.all([
      fs.readFile(path.join(demoCopy, "tokenlock.config.json"), "utf8"),
      fs.readFile(path.join(demoCopy, "tokens.lock.json"), "utf8"),
      fs.readFile(path.join(demoCopy, "DESIGN.md"), "utf8"),
    ]);

    const parsedLock = JSON.parse(lock);
    assert.equal(parsedLock.schemaVersion, 1);
    assert.ok(parsedLock.tokens.length > 0);
    assert.ok(parsedLock.components.length >= 2);
    assert.ok(JSON.parse(cfg).rules);
    assert.match(designMd, /DESIGN\.md|Token/i);
  });

  it("check --format json exits 1 on drifted demo copy and returns structured scan", async () => {
    const res = await runCli(["check", "--dir", demoCopy, "--format", "json"]);
    assert.equal(res.code, 1);
    const data = JSON.parse(res.stdout);
    assert.ok(data.summary.errors > 0);
    assert.ok(Array.isArray(data.violations));
    assert.ok(Array.isArray(data.contrast));
    assert.ok(data.summary.driftScore < 100);
  });

  it("check --format sarif exits 1 and emits valid SARIF 2.1.0", async () => {
    const res = await runCli(["check", "--dir", demoCopy, "--format", "sarif"]);
    assert.equal(res.code, 1);
    const sarif = JSON.parse(res.stdout);
    assert.equal(sarif.version, "2.1.0");
    assert.ok(Array.isArray(sarif.runs));
    assert.ok(sarif.runs[0].results.length > 0);
  });

  it("check --format md exits 1 and emits markdown report", async () => {
    const outFile = path.join(demoCopy, "tmp-report.md");
    const res = await runCli(["check", "--dir", demoCopy, "--format", "md", "--out", outFile]);
    assert.equal(res.code, 1);
    const written = await fs.readFile(outFile, "utf8");
    assert.match(written, /TokenLock/i);
    assert.match(written, /#/);
  });

  it("check exits 0 on a clean locked project", async () => {
    const initRes = await runCli(["init", "--dir", cleanDir]);
    assert.equal(initRes.code, 0, initRes.stderr);

    const checkRes = await runCli(["check", "--dir", cleanDir, "--strict", "--fail-on-drift"]);
    assert.equal(checkRes.code, 0, `${checkRes.stdout}\n${checkRes.stderr}`);
  });

  it("audit detects contrast failures and supports json format", async () => {
    const textRes = await runCli(["audit", "--dir", demoCopy]);
    assert.equal(textRes.code, 1);
    assert.match(textRes.stdout, /FAIL/);
    assert.match(textRes.stdout, /--text-muted/);

    const jsonRes = await runCli(["audit", "--dir", demoCopy, "--format", "json"]);
    assert.equal(jsonRes.code, 1);
    const parsed = JSON.parse(jsonRes.stdout);
    assert.ok(parsed.contrastFailures > 0);
    assert.ok(parsed.results.some((r) => !r.aaNormal && r.suggestedFg));
  });

  it("diff exits 0 when unchanged and exits 1 when tokens drift", async () => {
    const okRes = await runCli(["diff", "--dir", demoCopy]);
    assert.equal(okRes.code, 0, okRes.stdout);
    assert.match(okRes.stdout, /Status:\s+match/);

    const cssPath = path.join(demoCopy, "src/app/globals.css");
    const originalCss = await fs.readFile(cssPath, "utf8");
    await fs.writeFile(cssPath, `${originalCss}\n:root { --extra-drift: #123456; }\n`, "utf8");

    const driftRes = await runCli(["diff", "--dir", demoCopy]);
    assert.equal(driftRes.code, 1);
    assert.match(driftRes.stdout, /Status:\s+drift/);
    assert.match(driftRes.stdout, /--extra-drift/);

    // Restore original CSS so later tests see original state
    await fs.writeFile(cssPath, originalCss, "utf8");
  });

  it("fix --dry-run reports changes without modifying files", async () => {
    const checkoutPath = path.join(demoCopy, "src/pages/CheckoutCard.tsx");
    const before = await fs.readFile(checkoutPath, "utf8");

    const res = await runCli(["fix", "--dir", demoCopy, "--dry-run"]);
    assert.equal(res.code, 0, res.stderr);
    assert.match(res.stdout, /Dry run:/);
    assert.match(res.stdout, /replacement\(s\)/);

    const after = await fs.readFile(checkoutPath, "utf8");
    assert.equal(after, before);
  });

  it("patterns --format json returns adapted blueprints and registry metadata", async () => {
    const res = await runCli(["patterns", "--dir", demoCopy, "--format", "json"]);
    assert.equal(res.code, 0, res.stderr);
    const data = JSON.parse(res.stdout);
    assert.ok(Array.isArray(data.patterns) && data.patterns.length > 0);
    assert.ok(Array.isArray(data.registries) && data.registries.length > 0);
    assert.ok(data.componentsJson && data.componentsJson.registries);
    assert.equal(typeof data.registryStatus.offline, "boolean");
    assert.equal(typeof data.registryStatus.configured, "boolean");
    assert.equal(data.lookup.liveUsed, false);
  });

  it("pattern button --format json returns token-adapted Button blueprint", async () => {
    const res = await runCli(["pattern", "button", "--dir", demoCopy, "--format", "json"]);
    assert.equal(res.code, 0, res.stderr);
    const adapted = JSON.parse(res.stdout);
    assert.equal(adapted.patternId, "button");
    assert.equal(typeof adapted.code, "string");
    assert.ok(adapted.code.includes("function Button"));
    assert.ok(Array.isArray(adapted.resolvedTokens) && adapted.resolvedTokens.length > 0);
  });

  it("quality --format json returns project UI quality audit summary", async () => {
    const res = await runCli(["quality", "--dir", demoCopy, "--format", "json"]);
    assert.equal(res.code, 0, res.stderr);
    const result = JSON.parse(res.stdout);
    assert.ok(Array.isArray(result.findings));
    assert.equal(typeof result.summary.score, "number");
    assert.ok(result.summary.filesScanned > 0);
  });

  it("setup writes PATTERNS.md, .cursor/rules/tokenlock.mdc, AGENTS.md, and CLAUDE.md idempotently", async () => {
    const setupDir = await copyDemoFixture("tokenlock-cli-setup-");
    try {
      const agentsPath = path.join(setupDir, "AGENTS.md");
      const claudePath = path.join(setupDir, "CLAUDE.md");
      const aboveText = "# Team Instructions\n\nKeep commits concise.\n";
      const belowText = "\n## Custom Footer\n\nDo not edit generated schemas.\n";
      await fs.writeFile(agentsPath, `${aboveText}`, "utf8");

      const first = await runCli(["setup", "--dir", setupDir]);
      assert.equal(first.code, 0, first.stderr);
      assert.match(first.stdout, /PATTERNS\.md/);
      assert.match(first.stdout, /AGENTS\.md/);
      assert.match(first.stdout, /CLAUDE\.md/);
      assert.match(first.stdout, /\.cursor\/rules\/tokenlock\.mdc/);

      const [patternsMd, cursorMdc, agentsMd, claudeMd] = await Promise.all([
        fs.readFile(path.join(setupDir, "PATTERNS.md"), "utf8"),
        fs.readFile(path.join(setupDir, ".cursor/rules/tokenlock.mdc"), "utf8"),
        fs.readFile(agentsPath, "utf8"),
        fs.readFile(claudePath, "utf8"),
      ]);

      assert.match(patternsMd, /Component Patterns|data-table/i);
      assert.match(cursorMdc, /alwaysApply:\s*true/);
      assert.match(cursorMdc, /<!-- tokenlock:start -->/);
      assert.match(agentsMd, /# Team Instructions/);
      assert.match(agentsMd, /<!-- tokenlock:start -->/);
      assert.match(agentsMd, /<!-- tokenlock:end -->/);
      assert.match(claudeMd, /<!-- tokenlock:start -->/);

      // Append user prose below managed markers and re-run setup
      await fs.writeFile(agentsPath, `${agentsMd}${belowText}`, "utf8");
      const second = await runCli(["setup", "--dir", setupDir]);
      assert.equal(second.code, 0, second.stderr);

      const agentsAfter = await fs.readFile(agentsPath, "utf8");
      assert.ok(agentsAfter.startsWith(aboveText));
      assert.ok(agentsAfter.includes("## Custom Footer\n\nDo not edit generated schemas."));
      assert.equal((agentsAfter.match(/<!-- tokenlock:start -->/g) ?? []).length, 1);
      assert.equal((agentsAfter.match(/<!-- tokenlock:end -->/g) ?? []).length, 1);
    } finally {
      await fs.rm(setupDir, { recursive: true, force: true });
    }
  });

  it("add supports --dry-run, creates token-bound TSX, refuses collision without --force, and overwrites with --force", async () => {
    const addDir = await copyDemoFixture("tokenlock-cli-add-");
    try {
      const targetPath = path.join(addDir, "src/components/DataTable.tsx");

      const dryRunRes = await runCli(["add", "data-table", "--dir", addDir, "--dry-run"]);
      assert.equal(dryRunRes.code, 0, dryRunRes.stderr);
      assert.match(dryRunRes.stdout, /Dry run:/);
      assert.match(dryRunRes.stdout, /DataTable\.tsx/);
      await assert.rejects(fs.access(targetPath));

      const createRes = await runCli(["add", "data-table", "--dir", addDir]);
      assert.equal(createRes.code, 0, createRes.stderr);
      assert.match(createRes.stdout, /Wrote src\/components\/DataTable\.tsx/);
      assert.match(createRes.stdout, /Registry:/);

      const created = await fs.readFile(targetPath, "utf8");
      assert.match(created, /DataTable/);
      assert.match(created, /var\(--/);

      // Mutate file slightly to confirm collision protection and --force overwrite
      await fs.writeFile(targetPath, "// custom stub\n", "utf8");

      const collideRes = await runCli(["add", "data-table", "--dir", addDir]);
      assert.equal(collideRes.code, 1);
      assert.match(`${collideRes.stdout}\n${collideRes.stderr}`, /Skipped existing/);
      assert.equal(await fs.readFile(targetPath, "utf8"), "// custom stub\n");

      const forceRes = await runCli(["add", "data-table", "--dir", addDir, "--force"]);
      assert.equal(forceRes.code, 0, forceRes.stderr);
      assert.match(forceRes.stdout, /Overwrote src\/components\/DataTable\.tsx/);
      const overwritten = await fs.readFile(targetPath, "utf8");
      assert.match(overwritten, /DataTable/);
      assert.match(overwritten, /var\(--/);
    } finally {
      await fs.rm(addDir, { recursive: true, force: true });
    }
  });

  it("studio server serves static UI and REST endpoints backed by @mujtabazadaii/tokenlock-core", async () => {
    const handle = await startStudioServer({ dir: demoCopy, port: 0 });
    try {
      const health = await fetch(`${handle.url}/api/health`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), { ok: true });

      const stateRes = await fetch(`${handle.url}/api/state`, {
        headers: { Origin: "http://localhost:5173" },
      });
      assert.equal(stateRes.status, 200);
      assert.equal(stateRes.headers.get("access-control-allow-origin"), "http://localhost:5173");
      const state = await stateRes.json();
      assert.ok(state.scan.tokens.length > 0);
      assert.ok(state.lockfile);
      assert.ok(state.diff);
      assert.ok(typeof state.designMd === "string");
      assert.ok(typeof state.patternsMd === "string");
      assert.ok(typeof state.agentRulesMd === "string" && state.agentRulesMd.includes("<!-- tokenlock:start -->"));
      assert.ok(typeof state.cursorRuleMdc === "string" && state.cursorRuleMdc.includes("alwaysApply: true"));
      assert.ok(state.quality && typeof state.quality.summary.score === "number");
      assert.ok(state.registryStatus && typeof state.registryStatus.offline === "boolean");
      assert.ok(state.mcpConfig.cursor.mcpServers.tokenlock);
      assert.equal(state.sarif.version, "2.1.0");
      assert.ok(typeof state.markdown === "string");

      // Non-localhost origin must not receive CORS header
      const badOriginRes = await fetch(`${handle.url}/api/health`, {
        headers: { Origin: "https://evil.example" },
      });
      assert.equal(badOriginRes.headers.get("access-control-allow-origin"), null);

      const contrastRes = await fetch(`${handle.url}/api/contrast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ foreground: "#8a7f73", background: "#ffffff" }),
      });
      assert.equal(contrastRes.status, 200);
      const contrast = await contrastRes.json();
      assert.equal(contrast.aaNormal, false);
      assert.ok(contrast.ratio > 3.8 && contrast.ratio < 4.1);

      const nearestRes = await fetch(`${handle.url}/api/nearest-token`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ color: "#171a1e" }),
      });
      assert.equal(nearestRes.status, 200);
      const nearest = await nearestRes.json();
      assert.equal(nearest.token.name, "--bg-surface");

      const snippetRes = await fetch(`${handle.url}/api/validate-snippet`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: "Card.tsx",
          code: `export function Card() { return <Button isLoading variant="solid" className="bg-[#171a1e] text-[var(--nope)]">Hi</Button>; }`,
        }),
      });
      assert.equal(snippetRes.status, 200);
      const snippet = await snippetRes.json();
      assert.ok(snippet.violations.length >= 2);

      const patternsRes = await fetch(`${handle.url}/api/patterns`);
      assert.equal(patternsRes.status, 200);
      const patternsData = await patternsRes.json();
      assert.ok(Array.isArray(patternsData.patterns) && patternsData.patterns.length > 0);
      assert.ok(Array.isArray(patternsData.registries) && patternsData.registries.length > 0);
      assert.ok(patternsData.componentsJson && patternsData.componentsJson.registries);
      assert.equal(typeof patternsData.registryStatus.offline, "boolean");
      assert.equal(patternsData.lookup.liveUsed, false);

      const dataTableRes = await fetch(`${handle.url}/api/patterns/data-table`);
      assert.equal(dataTableRes.status, 200);
      const dataTable = await dataTableRes.json();
      assert.equal(dataTable.patternId, "data-table");
      assert.ok(typeof dataTable.code === "string" && dataTable.code.includes("DataTable"));

      const missingPatternRes = await fetch(`${handle.url}/api/patterns/nope`);
      assert.equal(missingPatternRes.status, 404);
      const missingPattern = await missingPatternRes.json();
      assert.ok(Array.isArray(missingPattern.available) && missingPattern.available.includes("button"));

      const qualitySnippetRes = await fetch(`${handle.url}/api/audit-quality`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: "BadButton.tsx",
          code: `export function BadButton() { return <button><svg /></button>; }`,
        }),
      });
      assert.equal(qualitySnippetRes.status, 200);
      const qualitySnippet = await qualitySnippetRes.json();
      assert.ok(Array.isArray(qualitySnippet.findings) && qualitySnippet.findings.length > 0);
      assert.equal(qualitySnippet.summary.filesScanned, 1);
      assert.equal(typeof qualitySnippet.summary.score, "number");

      const qualityProjectRes = await fetch(`${handle.url}/api/audit-quality`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      assert.equal(qualityProjectRes.status, 200);
      const qualityProject = await qualityProjectRes.json();
      assert.ok(qualityProject.summary.filesScanned > 0);

      const regStatusRes = await fetch(`${handle.url}/api/registry/status`);
      assert.equal(regStatusRes.status, 200);
      const regStatus = await regStatusRes.json();
      assert.equal(typeof regStatus.configured, "boolean");
      assert.equal(typeof regStatus.offline, "boolean");
      assert.equal(typeof regStatus.envVar, "string");
      assert.equal("apiKey" in regStatus, false);

      const agentRulesRes = await fetch(`${handle.url}/api/agent-rules`);
      assert.equal(agentRulesRes.status, 200);
      const agentRules = await agentRulesRes.json();
      assert.ok(typeof agentRules.agentsMd === "string" && agentRules.agentsMd.includes("<!-- tokenlock:start -->"));
      assert.ok(typeof agentRules.cursorRuleMdc === "string" && agentRules.cursorRuleMdc.includes("alwaysApply: true"));
      assert.ok(typeof agentRules.patternsMd === "string" && agentRules.patternsMd.includes("data-table"));

      const expectedIndex = await fs.readFile(path.join(STUDIO_PUBLIC, "index.html"), "utf8");
      const expectedStudio = await fs.readFile(path.join(STUDIO_PUBLIC, "studio.html"), "utf8");

      const htmlRes = await fetch(`${handle.url}/`);
      assert.equal(htmlRes.status, 200);
      assert.match(htmlRes.headers.get("content-type") ?? "", /text\/html/);
      assert.equal(htmlRes.headers.get("x-content-type-options"), "nosniff");
      assert.equal(htmlRes.headers.get("referrer-policy"), "no-referrer");
      assert.equal(await htmlRes.text(), expectedIndex);

      const indexRes = await fetch(`${handle.url}/index.html`);
      assert.equal(indexRes.status, 200);
      assert.equal(await indexRes.text(), expectedIndex);

      for (const studioRoute of ["/studio", "/studio/", "/studio.html"]) {
        const studioRes = await fetch(`${handle.url}${studioRoute}`);
        assert.equal(studioRes.status, 200, studioRoute);
        assert.match(studioRes.headers.get("content-type") ?? "", /text\/html/);
        assert.equal(studioRes.headers.get("x-content-type-options"), "nosniff");
        assert.equal(studioRes.headers.get("referrer-policy"), "no-referrer");
        assert.equal(await studioRes.text(), expectedStudio, studioRoute);
      }

      // Security headers on API responses
      assert.equal(stateRes.headers.get("x-content-type-options"), "nosniff");
      assert.equal(stateRes.headers.get("referrer-policy"), "no-referrer");

      // Strict raw path traversal rejection (unnormalized paths)
      const trav1 = await rawGet(handle.port, "/studio/../../etc/passwd");
      assert.equal(trav1.status, 403);
      assert.equal(trav1.headers["x-content-type-options"], "nosniff");
      assert.equal(trav1.headers["referrer-policy"], "no-referrer");

      const trav2 = await rawGet(handle.port, "/%2e%2e/%2e%2e/package.json");
      assert.equal(trav2.status, 403);

      const trav3 = await rawGet(handle.port, "/%2E%2E/etc/passwd");
      assert.equal(trav3.status, 403);

      const trav4 = await rawGet(handle.port, "/index.html%00.css");
      assert.equal(trav4.status, 400);

      const trav5 = await rawGet(handle.port, "/..\\..\\package.json");
      assert.equal(trav5.status, 403);
    } finally {
      await handle.close();
    }
  });
});
