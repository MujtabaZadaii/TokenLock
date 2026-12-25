import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mcpDir = path.resolve(__dirname, "..");
const binPath = path.join(mcpDir, "dist", "bin.js");
const fixtureDir = path.resolve(mcpDir, "..", "..", "fixtures", "demo-app");

function parseJsonText(result) {
  assert.ok(Array.isArray(result.content), "Expected tool content array");
  assert.ok(result.content.length > 0, "Expected non-empty content");
  const first = result.content[0];
  assert.equal(first.type, "text");
  return JSON.parse(first.text);
}

describe("@mujtabazadaii/tokenlock-mcp stdio stdout cleanliness", () => {
  it("emits ONLY valid JSON-RPC messages on stdout with zero stray logs", async () => {
    const child = spawn(process.execPath, [binPath, "--dir", fixtureDir], {
      stdio: ["pipe", "pipe", "pipe"],
    });

    const stdoutLines = [];
    let buffer = "";
    let stderrText = "";

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderrText += chunk;
    });

    const responses = new Map();
    child.stdout.on("data", (chunk) => {
      buffer += chunk;
      let idx;
      while ((idx = buffer.indexOf("\n")) !== -1) {
        const line = buffer.slice(0, idx).trim();
        buffer = buffer.slice(idx + 1);
        if (!line) continue;
        stdoutLines.push(line);
        const parsed = JSON.parse(line);
        if (parsed.id !== undefined) {
          responses.set(parsed.id, parsed);
        }
      }
    });

    const send = (obj) => {
      child.stdin.write(`${JSON.stringify(obj)}\n`);
    };

    const waitForId = async (id, timeoutMs = 4000) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        if (responses.has(id)) return responses.get(id);
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error(`Timed out waiting for JSON-RPC response id=${id}`);
    };

    try {
      send({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "qa-raw-stdio", version: "0.1.0" },
        },
      });
      const initRes = await waitForId(1);
      assert.equal(initRes.jsonrpc, "2.0");
      assert.ok(initRes.result);

      send({ jsonrpc: "2.0", method: "notifications/initialized" });
      send({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
      const toolsRes = await waitForId(2);
      assert.equal(toolsRes.jsonrpc, "2.0");
      assert.equal(toolsRes.result.tools.length, 9);

      assert.ok(stdoutLines.length >= 2);
      for (const line of stdoutLines) {
        const msg = JSON.parse(line);
        assert.equal(msg.jsonrpc, "2.0", `Non-JSON-RPC line emitted on stdout: ${line}`);
      }
      assert.equal(stderrText.trim(), "", `Unexpected stderr output: ${stderrText}`);
    } finally {
      child.kill("SIGTERM");
    }
  });
});

describe("@mujtabazadaii/tokenlock-mcp adversarial edge cases", () => {
  let client;
  let transport;

  before(async () => {
    transport = new StdioClientTransport({
      command: process.execPath,
      args: [binPath, "--dir", fixtureDir],
      stderr: "pipe",
    });
    client = new Client(
      { name: "tokenlock-mcp-qa-edge", version: "0.1.0" },
      { capabilities: {} },
    );
    await client.connect(transport);
  });

  after(async () => {
    if (client) {
      await client.close();
    }
  });

  it("returns structured error for find_nearest_token with invalid color", async () => {
    const res = await client.callTool({
      name: "find_nearest_token",
      arguments: { color: "notacolor" },
    });
    assert.equal(res.isError, true);
    const data = parseJsonText(res);
    assert.ok(typeof data.error === "string" && data.error.includes("notacolor"));
  });

  it("handles find_nearest_token with whitespace and transparent gracefully", async () => {
    const res = await client.callTool({
      name: "find_nearest_token",
      arguments: { color: "transparent" },
    });
    assert.equal(res.isError, true);
    const data = parseJsonText(res);
    assert.ok(data.error);
  });

  it("returns structured error for nonexistent component in get_component_contract", async () => {
    const res = await client.callTool({
      name: "get_component_contract",
      arguments: { name: "DoesNotExist" },
    });
    assert.equal(res.isError, true);
    const data = parseJsonText(res);
    assert.match(data.error, /DoesNotExist/);
    assert.ok(Array.isArray(data.available) && data.available.includes("Button"));
  });

  it("returns structured error for missing/invalid tokens in check_contrast", async () => {
    const badFg = await client.callTool({
      name: "check_contrast",
      arguments: { foreground: "--totally-missing-fg", background: "#ffffff" },
    });
    assert.equal(badFg.isError, true);
    const badFgData = parseJsonText(badFg);
    assert.match(badFgData.error, /foreground/i);

    const badBg = await client.callTool({
      name: "check_contrast",
      arguments: { foreground: "#ffffff", background: "not-a-color-or-token" },
    });
    assert.equal(badBg.isError, true);
    const badBgData = parseJsonText(badBg);
    assert.match(badBgData.error, /background/i);
  });

  it("handles validate_snippet with empty string and 20KB snippet", async () => {
    const emptyRes = await client.callTool({
      name: "validate_snippet",
      arguments: { code: "", filename: "empty.tsx" },
    });
    assert.equal(emptyRes.isError, undefined);
    const emptyData = parseJsonText(emptyRes);
    assert.equal(emptyData.valid, true);
    assert.equal(emptyData.summary.total, 0);

    const block = `<div style={{ color: "#123456" }} className="p-[13px]">hello</div>\n`;
    const huge = `export function Huge() { return (<>\n${block.repeat(320)}</>); }\n`;
    assert.ok(huge.length >= 20_000, `Expected >=20KB snippet, got ${huge.length}`);

    const hugeRes = await client.callTool({
      name: "validate_snippet",
      arguments: { code: huge, filename: "Huge.tsx" },
    });
    assert.equal(hugeRes.isError, undefined);
    const hugeData = parseJsonText(hugeRes);
    assert.equal(hugeData.valid, false);
    assert.ok(hugeData.summary.total >= 600);
  });

  it("returns empty token list cleanly for unknown theme in get_design_tokens", async () => {
    const res = await client.callTool({
      name: "get_design_tokens",
      arguments: { category: "all", theme: "nonexistent-theme-xyz" },
    });
    assert.equal(res.isError, undefined);
    const data = parseJsonText(res);
    assert.equal(data.count, 0);
    assert.deepEqual(data.tokens, []);
    assert.ok(Array.isArray(data.themes) && data.themes.length > 0);
  });

  it("returns structured error with available list for unknown pattern ID in get_component_blueprint", async () => {
    const res = await client.callTool({
      name: "get_component_blueprint",
      arguments: { id: "does-not-exist-pattern" },
    });
    assert.equal(res.isError, true);
    const data = parseJsonText(res);
    assert.match(data.error, /does-not-exist-pattern/);
    assert.ok(Array.isArray(data.available) && data.available.includes("button"));
  });

  it("returns score 100 for empty snippet in audit_component_quality", async () => {
    const res = await client.callTool({
      name: "audit_component_quality",
      arguments: { code: "", filename: "empty.tsx" },
    });
    assert.equal(res.isError, undefined);
    const data = parseJsonText(res);
    assert.equal(data.mode, "snippet");
    assert.equal(data.summary.score, 100);
    assert.equal(data.summary.totalFindings, 0);
    assert.deepEqual(data.findings, []);
  });

  it("keeps server alive and responding normally after multiple error calls", async () => {
    const res = await client.callTool({
      name: "find_nearest_token",
      arguments: { color: "#171a1e" },
    });
    assert.equal(res.isError, undefined);
    const data = parseJsonText(res);
    assert.equal(data.cssVar, "--bg-surface");

    const contractRes = await client.callTool({
      name: "get_component_contract",
      arguments: { name: "Button" },
    });
    assert.equal(contractRes.isError, undefined);
    const contractData = parseJsonText(contractRes);
    assert.equal(contractData.component.name, "Button");
  });
});
