import assert from "node:assert/strict";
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

describe("@mujtabazadaii/tokenlock-mcp stdio integration", () => {
  let client;
  let transport;

  before(async () => {
    transport = new StdioClientTransport({
      command: process.execPath,
      args: [binPath, "--dir", fixtureDir],
      stderr: "pipe",
    });
    client = new Client(
      { name: "tokenlock-mcp-test", version: "0.1.0" },
      { capabilities: {} },
    );
    await client.connect(transport);
  });

  after(async () => {
    if (client) {
      await client.close();
    }
  });

  it("lists all 9 tools", async () => {
    const res = await client.listTools();
    const names = res.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      "audit_component_quality",
      "check_contrast",
      "find_nearest_token",
      "get_component_blueprint",
      "get_component_contract",
      "get_design_tokens",
      "scan_project",
      "search_component_patterns",
      "validate_snippet",
    ]);
  });

  it("lists all 5 resources", async () => {
    const res = await client.listResources();
    const uris = res.resources.map((r) => r.uri).sort();
    assert.deepEqual(uris, [
      "tokenlock://agent-rules",
      "tokenlock://components",
      "tokenlock://design-md",
      "tokenlock://patterns",
      "tokenlock://tokens-lock",
    ]);
  });

  it("reads tokenlock://agent-rules with enforcement guidelines", async () => {
    const res = await client.readResource({ uri: "tokenlock://agent-rules" });
    assert.ok(res.contents.length > 0);
    const content = res.contents[0];
    assert.equal(content.mimeType, "text/markdown");
    assert.match(content.text, /<!-- tokenlock:start -->/);
    assert.match(content.text, /tokenlock add/);
    assert.match(content.text, /21st\.dev/);
    assert.match(content.text, /shadcn/);
    assert.match(content.text, /search_component_patterns/);
  });

  it("lists build_ui_component and upgrade_legacy_component prompts", async () => {
    const res = await client.listPrompts();
    const names = res.prompts.map((p) => p.name).sort();
    assert.deepEqual(names, [
      "build_ui_component",
      "upgrade_legacy_component",
    ]);
  });

  it("builds prompt messages for build_ui_component", async () => {
    const res = await client.getPrompt({
      name: "build_ui_component",
      arguments: { goal: "billing table", category: "data" },
    });
    assert.ok(Array.isArray(res.messages) && res.messages.length === 1);
    const msg = res.messages[0];
    assert.equal(msg.role, "user");
    assert.equal(msg.content.type, "text");
    assert.match(msg.content.text, /build_ui_component/);
    assert.match(msg.content.text, /billing table/);
    assert.match(msg.content.text, /data-table/);
    assert.match(msg.content.text, /validate_snippet/);
    assert.match(msg.content.text, /audit_component_quality/);
  });

  it("builds prompt messages for upgrade_legacy_component", async () => {
    const code = "<button onClick={() => {}}>Save</button>";
    const res = await client.getPrompt({
      name: "upgrade_legacy_component",
      arguments: { code, filename: "Old.tsx" },
    });
    assert.ok(Array.isArray(res.messages) && res.messages.length === 1);
    const msg = res.messages[0];
    assert.equal(msg.role, "user");
    assert.equal(msg.content.type, "text");
    assert.match(msg.content.text, /upgrade_legacy_component/);
    assert.match(msg.content.text, /Old\.tsx/);
    assert.ok(msg.content.text.includes(code));
    assert.match(msg.content.text, /validate_snippet/);
    assert.match(msg.content.text, /audit_component_quality/);
  });

  it("reads tokenlock://design-md with valid contract content", async () => {
    const res = await client.readResource({ uri: "tokenlock://design-md" });
    assert.ok(res.contents.length > 0);
    const content = res.contents[0];
    assert.equal(content.mimeType, "text/markdown");
    assert.match(content.text, /--bg-surface/);
    assert.match(content.text, /Button/);
  });

  it("reads tokenlock://tokens-lock and tokenlock://components", async () => {
    const lockRes = await client.readResource({ uri: "tokenlock://tokens-lock" });
    const lockData = JSON.parse(lockRes.contents[0].text);
    assert.equal(lockData.locked, false);
    assert.equal(lockData.schemaVersion, 1);
    assert.ok(lockData.tokens.length > 0);
    assert.ok(lockData.components.length >= 2);

    const compRes = await client.readResource({ uri: "tokenlock://components" });
    const compData = JSON.parse(compRes.contents[0].text);
    assert.ok(compData.components.some((c) => c.name === "Button"));
    assert.ok(compData.components.some((c) => c.name === "Panel"));
  });

  it("filters tokens with get_design_tokens", async () => {
    const res = await client.callTool({
      name: "get_design_tokens",
      arguments: { category: "color", theme: "light" },
    });
    const data = parseJsonText(res);
    assert.equal(data.category, "color");
    assert.equal(data.theme, "light");
    assert.ok(data.count > 0);
    assert.ok(data.tokens.every((t) => t.category === "color" && t.theme === "light"));
  });

  it("matches #171a1e to --bg-surface via find_nearest_token", async () => {
    const res = await client.callTool({
      name: "find_nearest_token",
      arguments: { color: "#171a1e" },
    });
    const data = parseJsonText(res);
    assert.equal(res.isError, undefined);
    assert.equal(data.cssVar, "--bg-surface");
    assert.equal(data.hex.toLowerCase(), "#16191d");
    assert.equal(data.exact, false);
    assert.ok(data.deltaE > 0 && data.deltaE < 3);
  });

  it("returns Button prop contract via get_component_contract", async () => {
    const res = await client.callTool({
      name: "get_component_contract",
      arguments: { name: "Button" },
    });
    const data = parseJsonText(res);
    assert.equal(data.component.name, "Button");
    const variant = data.component.props.find((p) => p.name === "variant");
    assert.ok(variant);
    assert.deepEqual(variant.values, ["primary", "secondary", "ghost", "danger"]);
    const loading = data.component.props.find((p) => p.name === "loading");
    assert.ok(loading);
  });

  it("catches raw hex, fabricated var, and isLoading prop via validate_snippet", async () => {
    const snippet = [
      'import React from "react";',
      'import { Button } from "./components/Button";',
      "export function Sample() {",
      "  return (",
      '    <div style={{ color: "#171a1e", borderColor: "var(--surface-outline-v2)" }}>',
      '      <Button variant="primary" isLoading>Save</Button>',
      "    </div>",
      "  );",
      "}",
    ].join("\n");

    const res = await client.callTool({
      name: "validate_snippet",
      arguments: { code: snippet, filename: "Sample.tsx" },
    });
    const data = parseJsonText(res);
    assert.equal(data.valid, false);
    const rules = new Set(data.violations.map((v) => v.rule));
    assert.ok(rules.has("raw-color"), `Expected raw-color in ${[...rules].join(", ")}`);
    assert.ok(rules.has("fabricated-var"), `Expected fabricated-var in ${[...rules].join(", ")}`);
    assert.ok(rules.has("unknown-prop"), `Expected unknown-prop in ${[...rules].join(", ")}`);

    const unknownProp = data.violations.find((v) => v.rule === "unknown-prop");
    assert.equal(unknownProp.found, "isLoading");
    assert.match(String(unknownProp.suggestion ?? unknownProp.message), /loading/);
  });

  it("computes WCAG contrast ratio ~3.92 and aaNormal: false for #8a7f73 on #ffffff", async () => {
    const res = await client.callTool({
      name: "check_contrast",
      arguments: { foreground: "#8a7f73", background: "#ffffff", level: "AA" },
    });
    const data = parseJsonText(res);
    assert.equal(res.isError, undefined);
    assert.ok(Math.abs(data.ratio - 3.92) < 0.05, `Expected ~3.92, got ${data.ratio}`);
    assert.equal(data.aaNormal, false);
    assert.equal(data.aaLarge, true);
    assert.equal(data.passes, false);
    assert.ok(data.suggestedFg, "Expected a compliant foreground token suggestion");
  });

  it("runs scan_project and returns driftScore and violations", async () => {
    const res = await client.callTool({
      name: "scan_project",
      arguments: { includeWarnings: false },
    });
    const data = parseJsonText(res);
    assert.equal(typeof data.driftScore, "number");
    assert.ok(data.driftScore >= 0 && data.driftScore < 100);
    assert.ok(data.summary.errors > 0);
    assert.ok(data.violations.length > 0);
    assert.ok(data.violations.every((v) => v.severity === "error"));
  });

  it("reads tokenlock://patterns with adapted patterns and registries", async () => {
    const res = await client.readResource({ uri: "tokenlock://patterns" });
    assert.ok(res.contents.length > 0);
    const content = res.contents[0];
    assert.equal(content.mimeType, "application/json");
    const data = JSON.parse(content.text);
    assert.equal(data.locked, false);
    assert.ok(typeof data.hash === "string" && data.hash.length > 0);
    assert.ok(Array.isArray(data.themes));
    assert.ok(Array.isArray(data.registries) && data.registries.length >= 6);
    assert.ok(Array.isArray(data.patterns) && data.patterns.length === data.count);
    assert.ok(data.patterns.some((p) => p.patternId === "button"));
  });

  it("searches adapted patterns and offline registry via search_component_patterns", async () => {
    const res = await client.callTool({
      name: "search_component_patterns",
      arguments: { query: "table", category: "data", includeRegistry: true },
    });
    assert.equal(res.isError, undefined);
    const data = parseJsonText(res);
    assert.equal(data.category, "data");
    assert.ok(data.count >= 1);
    const table = data.patterns.find((p) => p.id === "data-table");
    assert.ok(table, "Expected data-table pattern in results");
    assert.equal(typeof table.matchedTokens, "number");
    assert.equal(typeof table.totalTokens, "number");
    assert.ok(Array.isArray(table.states) && table.states.length > 0);
    assert.ok(Array.isArray(table.registryRefs) && table.registryRefs.length > 0);
    assert.equal(typeof table.accessibilitySummary, "string");
    assert.ok(data.registry);
    assert.equal(data.registry.liveUsed, false);
    assert.equal(data.registry.offlineFallback, true);
    assert.ok(Array.isArray(data.registry.matches) && data.registry.matches.length > 0);
  });

  it("returns adapted blueprint via get_component_blueprint", async () => {
    const res = await client.callTool({
      name: "get_component_blueprint",
      arguments: { id: "button" },
    });
    assert.equal(res.isError, undefined);
    const data = parseJsonText(res);
    assert.equal(data.id, "button");
    assert.ok(typeof data.adaptedTsx === "string" && data.adaptedTsx.length > 0);
    assert.ok(!data.adaptedTsx.includes("{{"), "Expected all slot placeholders to be resolved");
    assert.ok(Array.isArray(data.resolvedTokens) && data.resolvedTokens.length > 0);
    assert.ok(Array.isArray(data.missingSlots));
    assert.ok(Array.isArray(data.contrastWarnings));
    assert.ok(Array.isArray(data.states) && data.states.length > 0);
    assert.ok(Array.isArray(data.accessibility) && data.accessibility.length > 0);
    assert.ok(Array.isArray(data.registryRefs) && data.registryRefs.length > 0);
    assert.ok(Array.isArray(data.dependencies) && data.dependencies.includes("react"));
  });

  it("audits bad and clean snippets via audit_component_quality", async () => {
    const badSnippet = [
      "export function BadButton({ items, isLoading }: { items: string[]; isLoading: boolean }) {",
      "  const busy = isLoading;",
      "  return (",
      '    <div data-busy={busy} style={{ display: "flex", gap: "12px" }}>',
      '      <button className="outline-none" />',
      "      {items.map((item) => <span key={item}>{item}</span>)}",
      "    </div>",
      "  );",
      "}",
    ].join("\n");

    const badRes = await client.callTool({
      name: "audit_component_quality",
      arguments: { code: badSnippet, filename: "BadButton.tsx" },
    });
    assert.equal(badRes.isError, undefined);
    const badData = parseJsonText(badRes);
    assert.equal(badData.mode, "snippet");
    assert.ok(badData.summary.score < 100);
    assert.ok(badData.findings.length > 0);
    const rules = new Set(badData.findings.map((f) => f.rule));
    assert.ok(rules.has("inline-layout-hack"));
    assert.ok(rules.has("missing-aria-label"));
    assert.ok(rules.has("missing-focus-visible"));
    assert.ok(rules.has("missing-loading-state"));
    assert.ok(rules.has("missing-empty-state"));

    const cleanSnippet = [
      "export function CleanButton() {",
      "  return (",
      '    <button type="button" className="rounded-md px-3 py-2 focus-visible:ring-2">',
      "      Save",
      "    </button>",
      "  );",
      "}",
    ].join("\n");

    const cleanRes = await client.callTool({
      name: "audit_component_quality",
      arguments: { code: cleanSnippet, filename: "CleanButton.tsx" },
    });
    assert.equal(cleanRes.isError, undefined);
    const cleanData = parseJsonText(cleanRes);
    assert.equal(cleanData.mode, "snippet");
    assert.equal(cleanData.summary.score, 100);
    assert.deepEqual(cleanData.findings, []);
  });
});
