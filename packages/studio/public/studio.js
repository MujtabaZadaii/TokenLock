// TokenLock Studio — Vanilla ES Module Client

const THEME_STORAGE_KEY = "tokenlock-theme";
const GAUGE_ARC_LENGTH = 192.68;

const VIEWS = {
  overview: {
    title: "Overview",
    subtitle: "Drift score, rule breakdown, affected files, and lockfile snapshot status.",
  },
  drift: {
    title: "Drift",
    subtitle: "Searchable violations with exact token replacements and safe autofix preview.",
  },
  tokens: {
    title: "Tokens & Diff",
    subtitle: "Extracted CSS tokens, component prop contracts, and SHA-256 lockfile diff.",
  },
  contrast: {
    title: "Contrast",
    subtitle: "WCAG 2.1 ratio checker and scanned semantic foreground/background matrix.",
  },
  sandbox: {
    title: "Sandbox",
    subtitle: "Live snippet validation, modern UI craft audit, and nearest-token lookup.",
  },
  patterns: {
    title: "Patterns & Blueprints",
    subtitle: "Token-adapted UI blueprints, open registries, and copyable MCP setup.",
  },
  exports: {
    title: "Exports",
    subtitle: "Generated DESIGN.md, PATTERNS.md, AGENTS.md, tokenlock.mdc, MCP config, PR Markdown, and SARIF 2.1.0 outputs.",
  },
};

const PATTERN_CATEGORIES = [
  "all",
  "action",
  "form",
  "data",
  "navigation",
  "feedback",
  "overlay",
  "layout",
];

const KNOWN_RULES = [
  "raw-color",
  "arbitrary-value",
  "fabricated-var",
  "unknown-prop",
  "invalid-prop-value",
  "contrast",
];

const CATEGORIES = ["all", "color", "spacing", "radius", "font", "shadow", "other"];

const SAMPLE_JSX = `import React from "react";
import { Button } from "../components/Button";
import { Panel } from "../components/Panel";

export function CheckoutPreview() {
  return (
    <main className="bg-canvas text-ink p-[17px]">
      <Panel title="Invoices" subtitle="Monthly settlement history" cardStyle="flat">
        <div
          style={{
            backgroundColor: "#171a1e",
            color: "#f0f3f6",
            borderColor: "var(--surface-outline-v2)",
          }}
          className="rounded-[9px] text-[#5c6570] border border-[#2d343d]"
        >
          <p style={{ color: "#e5484d" }}>Past due balance: $420.00</p>
          <Button variant="solid" isLoading={true} size="xl">
            Retry charge
          </Button>
        </div>
      </Panel>
    </main>
  );
}
`;

const SAMPLE_CSS = `.invoice-banner {
  background: #171a1e;
  color: #f0f3f6;
  border: 1px solid #2d343d;
  border-radius: 9px;
  padding: 17px;
  box-shadow: var(--elevation-glow);
}

.invoice-banner .status {
  color: #e5484d;
  background-color: #0f1114;
}
`;

const EXPORT_META = {
  designMd: {
    filename: "DESIGN.md",
    mime: "text/markdown;charset=utf-8",
    note: "Machine-readable design token and component contract specification for coding agents.",
  },
  patternsMd: {
    filename: "PATTERNS.md",
    mime: "text/markdown;charset=utf-8",
    note: "Token-adapted component blueprints, state checklists, and open registry guide for agents.",
  },
  agentRulesMd: {
    filename: "AGENTS.md",
    mime: "text/markdown;charset=utf-8",
    note: "Repository-wide instructions enforcing locked tokens, contracts, and modern UI craft for coding agents.",
  },
  cursorRuleMdc: {
    filename: "tokenlock.mdc",
    mime: "text/markdown;charset=utf-8",
    note: ["Place in ", { code: ".cursor/rules/tokenlock.mdc" }, " for automatic Cursor rule injection."],
  },
  mcpConfig: {
    filename: "mcp.json",
    mime: "application/json;charset=utf-8",
    note: "Select a client format above and drop into your workspace config.",
  },
  markdown: {
    filename: "tokenlock-pr-report.md",
    mime: "text/markdown;charset=utf-8",
    note: "Pull request summary formatted for GitHub / GitLab comments.",
  },
  sarif: {
    filename: "tokenlock.sarif.json",
    mime: "application/sarif+json;charset=utf-8",
    note: "SARIF 2.1.0 report compatible with GitHub Code Scanning.",
  },
};

const MCP_CLIENT_META = {
  cursor: {
    filename: "mcp.json",
    mime: "application/json;charset=utf-8",
    note: ["Place in ", { code: ".cursor/mcp.json" }, " inside your repository or home directory."],
  },
  claudeCode: {
    filename: ".mcp.json",
    mime: "application/json;charset=utf-8",
    note: ["Place in ", { code: ".mcp.json" }, " at the repository root for Claude Code."],
  },
  codex: {
    filename: "config.toml",
    mime: "text/plain;charset=utf-8",
    note: ["Append to ", { code: "~/.codex/config.toml" }, " for OpenAI Codex CLI."],
  },
};

const appState = {
  activeView: "overview",
  offline: false,
  demoMode: false,
  loading: false,
  data: null,
  lastFetchedAt: null,

  // Drift filters
  driftRule: "all",
  driftSeverity: "all",
  driftSearch: "",

  // Tokens filters
  tokenTheme: "all",
  tokenCategory: "all",
  tokenSearch: "",
  tokenMode: "split",

  // Contrast state
  contrastTheme: "all",
  contrastFailsOnly: false,
  contrastActiveTheme: null,
  contrastSuggestedFg: null,
  contrastDebounce: null,

  // Sandbox state
  sandboxDiagTab: "drift",
  sandboxViolations: [],
  sandboxContrast: [],
  sandboxQualityFindings: [],
  sandboxQualitySummary: null,
  sandboxDebounce: null,
  sandboxInitialized: false,

  // Patterns state
  patternsQuery: "",
  patternsCategory: "all",
  patternsTheme: "",
  patternsLoaded: false,
  patternsLoading: false,
  patternsDebounce: null,
  patternsData: [],
  patternsCatalogMap: new Map(),
  patternsRegistries: [],
  patternsComponentsJson: null,
  patternsRegistryStatus: null,
  patternsLookup: null,
  patternsComponentsJsonOpen: false,
  activeBlueprint: null,

  // Exports state
  activeExport: "designMd",
  activeMcpClient: "cursor",

  // Fix modal state
  pendingFixCount: 0,
};

// --- DOM Helpers ---

function $(id) {
  return document.getElementById(id);
}

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") {
      node.className = String(v);
    } else if (k === "text") {
      node.textContent = String(v);
    } else if (k === "style" && typeof v === "string") {
      node.setAttribute("style", v);
    } else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (
      k.startsWith("data-") ||
      k.startsWith("aria-") ||
      k === "role" ||
      k === "type" ||
      k === "title" ||
      k === "colspan" ||
      k === "scope" ||
      k === "tabindex"
    ) {
      node.setAttribute(k, v === true ? "" : String(v));
    } else if (v === true) {
      node.setAttribute(k, "");
    } else {
      node.setAttribute(k, String(v));
    }
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

function clearNode(node) {
  while (node && node.firstChild) {
    node.removeChild(node.firstChild);
  }
}

function showToast(message) {
  const region = $("toast-region");
  if (!region) return;
  const toast = el("div", { class: "toast", text: message });
  region.appendChild(toast);
  while (region.children.length > 3) {
    region.removeChild(region.firstChild);
  }
  window.setTimeout(() => {
    if (toast.parentNode === region) region.removeChild(toast);
  }, 2400);
}

async function copyText(text, label = "Copied") {
  if (!text) return;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    showToast(label);
  } catch {
    showToast("Copy failed");
  }
}

// --- Color Math Utilities ---

function looksLikeColor(str) {
  if (!str || typeof str !== "string") return false;
  const s = str.trim();
  return (
    /^#[0-9a-fA-F]{3,8}$/.test(s) ||
    /^rgba?\(/i.test(s) ||
    /^hsla?\(/i.test(s) ||
    /^oklch\(/i.test(s) ||
    /^oklab\(/i.test(s)
  );
}

function extractColorFromText(str) {
  if (!str || typeof str !== "string") return null;
  const s = str.trim();
  if (looksLikeColor(s)) return s;
  const match = s.match(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)|oklch\([^)]+\))/i);
  return match ? match[1] : null;
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c) {
  const v = clamp01(c);
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

function parseColorToRgb(input) {
  if (!input || typeof input !== "string") return null;
  const s = input.trim().toLowerCase();

  if (s.startsWith("#")) {
    const h = s.slice(1);
    if (h.length === 3 || h.length === 4) {
      const r = parseInt(h[0] + h[0], 16);
      const g = parseInt(h[1] + h[1], 16);
      const b = parseInt(h[2] + h[2], 16);
      return { r, g, b };
    }
    if (h.length === 6 || h.length === 8) {
      const r = parseInt(h.slice(0, 2), 16);
      const g = parseInt(h.slice(2, 4), 16);
      const b = parseInt(h.slice(4, 6), 16);
      return { r, g, b };
    }
    return null;
  }

  const rgbMatch = s.match(/^rgba?\(\s*([^)]+)\s*\)$/);
  if (rgbMatch) {
    const parts = rgbMatch[1].split("/")[0].trim().split(/[\s,]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const vals = parts.slice(0, 3).map((p) =>
      p.endsWith("%") ? Math.round((parseFloat(p) / 100) * 255) : Math.round(parseFloat(p))
    );
    if (vals.some((v) => Number.isNaN(v))) return null;
    return {
      r: Math.max(0, Math.min(255, vals[0])),
      g: Math.max(0, Math.min(255, vals[1])),
      b: Math.max(0, Math.min(255, vals[2])),
    };
  }

  const hslMatch = s.match(/^hsla?\(\s*([^)]+)\s*\)$/);
  if (hslMatch) {
    const parts = hslMatch[1].split("/")[0].trim().split(/[\s,]+/).filter(Boolean);
    if (parts.length < 3) return null;
    const h = parseFloat(parts[0]) || 0;
    const sat = clamp01((parseFloat(parts[1]) || 0) / 100);
    const l = clamp01((parseFloat(parts[2]) || 0) / 100);
    const c = (1 - Math.abs(2 * l - 1)) * sat;
    const hp = (((h % 360) + 360) % 360) / 60;
    const x = c * (1 - Math.abs((hp % 2) - 1));
    let r1 = 0;
    let g1 = 0;
    let b1 = 0;
    if (hp < 1) [r1, g1] = [c, x];
    else if (hp < 2) [r1, g1] = [x, c];
    else if (hp < 3) [g1, b1] = [c, x];
    else if (hp < 4) [g1, b1] = [x, c];
    else if (hp < 5) [r1, b1] = [x, c];
    else [r1, b1] = [c, x];
    const m = l - c / 2;
    return {
      r: Math.round(clamp01(r1 + m) * 255),
      g: Math.round(clamp01(g1 + m) * 255),
      b: Math.round(clamp01(b1 + m) * 255),
    };
  }

  const okMatch = s.match(/^oklch\(\s*([^)]+)\s*\)$/);
  if (okMatch) {
    const parts = okMatch[1].split("/")[0].trim().split(/\s+/).filter(Boolean);
    if (parts.length < 3) return null;
    const L = parts[0].endsWith("%") ? parseFloat(parts[0]) / 100 : parseFloat(parts[0]);
    const C = parseFloat(parts[1]);
    let H = parseFloat(parts[2]);
    if (parts[2].endsWith("rad")) H = (H * 180) / Math.PI;
    else if (parts[2].endsWith("turn")) H = H * 360;
    if ([L, C, H].some((n) => Number.isNaN(n))) return null;
    const hRad = (H * Math.PI) / 180;
    const a = C * Math.cos(hRad);
    const b = C * Math.sin(hRad);
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.291485548 * b;
    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const sc = s_ * s_ * s_;
    const rl = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * sc;
    const gl = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * sc;
    const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * sc;
    return {
      r: Math.round(linearToSrgb(rl) * 255),
      g: Math.round(linearToSrgb(gl) * 255),
      b: Math.round(linearToSrgb(bl) * 255),
    };
  }

  return null;
}

function rgbToHex(rgb) {
  if (!rgb) return null;
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${h(rgb.r)}${h(rgb.g)}${h(rgb.b)}`;
}

function relativeLuminance(rgb) {
  const r = srgbToLinear(rgb.r / 255);
  const g = srgbToLinear(rgb.g / 255);
  const b = srgbToLinear(rgb.b / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function computeLocalContrast(fgStr, bgStr) {
  const fgRgb = parseColorToRgb(fgStr);
  const bgRgb = parseColorToRgb(bgStr);
  if (!fgRgb || !bgRgb) return null;
  const l1 = relativeLuminance(fgRgb);
  const l2 = relativeLuminance(bgRgb);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return {
    ratio,
    aaNormal: ratio >= 4.5,
    aaLarge: ratio >= 3.0,
    aaaNormal: ratio >= 7.0,
    aaaLarge: ratio >= 4.5,
  };
}

function resolveColorInput(val, preferredTheme = null) {
  if (!val) return null;
  const trimmed = val.trim();
  if (looksLikeColor(trimmed)) return trimmed;
  const normalized = trimmed.startsWith("--") ? trimmed : `--${trimmed}`;
  const tokens = appState.data?.scan?.tokens || [];
  let found = null;
  if (preferredTheme) {
    found = tokens.find(
      (t) =>
        (t.name === normalized || t.name === trimmed) &&
        (t.theme || "default") === preferredTheme
    );
  }
  if (!found) {
    found = tokens.find((t) => t.name === normalized || t.name === trimmed);
  }
  if (found) {
    return found.resolvedValue || found.value;
  }
  return null;
}

function makeSwatch(colorStr, labelText) {
  const c = extractColorFromText(colorStr);
  if (!c) {
    return el("code", { class: "mono", text: labelText || colorStr || "—" });
  }
  return el("span", { class: "swatch-inline" }, [
    el("span", { class: "swatch-dot", style: `--swatch-color:${c}`, "aria-hidden": "true" }),
    el("code", { class: "mono", text: labelText || colorStr }),
  ]);
}

function formatNumber(n, digits = 0) {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  return n.toFixed(digits);
}

function shortHash(hash) {
  if (!hash) return "—";
  return hash.slice(0, 8);
}

function stringifyExport(val) {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  try {
    return JSON.stringify(val, null, 2);
  } catch {
    return String(val);
  }
}

function safeHttpUrl(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : null;
  } catch {
    return null;
  }
}

function toPascalFilename(name, fallbackId = "Blueprint") {
  const base = String(name || fallbackId)
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
  return `${base || "Blueprint"}.tsx`;
}

// --- API & State Normalization ---

function normalizeState(raw) {
  if (!raw || typeof raw !== "object") return null;
  const scan = raw.scan && typeof raw.scan === "object" ? raw.scan : {};
  const violations = Array.isArray(scan.violations) ? scan.violations : [];
  const contrast = Array.isArray(scan.contrast) ? scan.contrast : [];
  const tokens = Array.isArray(scan.tokens) ? scan.tokens : [];
  const components = Array.isArray(scan.components) ? scan.components : [];
  const themes =
    Array.isArray(scan.themes) && scan.themes.length
      ? scan.themes
      : Array.from(new Set(tokens.map((t) => t.theme).filter(Boolean)));

  const s = scan.summary || {};
  const errors =
    typeof s.errors === "number"
      ? s.errors
      : violations.filter((v) => v.severity === "error").length;
  const warnings =
    typeof s.warnings === "number"
      ? s.warnings
      : violations.filter((v) => v.severity === "warn").length;
  const autoFixable =
    typeof s.autoFixable === "number"
      ? s.autoFixable
      : violations.filter((v) => Boolean(v.autoFixable)).length;
  const contrastFailures =
    typeof s.contrastFailures === "number"
      ? s.contrastFailures
      : contrast.filter((c) => !c.aaNormal).length;
  const filesScanned = typeof s.filesScanned === "number" ? s.filesScanned : 0;
  const totalViolations = typeof s.totalViolations === "number" ? s.totalViolations : violations.length;
  const driftScore =
    typeof s.driftScore === "number"
      ? Math.max(0, Math.min(100, Math.round(s.driftScore)))
      : Math.max(0, 100 - errors * 8 - warnings * 2 - contrastFailures * 5);

  const lockfile = raw.lockfile || null;
  const diffRaw = raw.diff || null;
  const diffItems = Array.isArray(diffRaw?.items) ? diffRaw.items : [];
  const diffSummary = diffRaw?.summary || {
    added: diffItems.filter((i) => i.status === "added").length,
    removed: diffItems.filter((i) => i.status === "removed").length,
    changed: diffItems.filter((i) => i.status === "changed").length,
  };

  return {
    dir: raw.dir || scan.dir || ".",
    lockfile,
    scan: {
      ...scan,
      hash: scan.hash || lockfile?.hash || "",
      themes,
      tokens,
      components,
      violations,
      contrast,
      summary: {
        errors,
        warnings,
        totalViolations,
        autoFixable,
        filesScanned,
        contrastFailures,
        driftScore,
      },
    },
    diff: diffRaw
      ? {
          hashMatch: Boolean(diffRaw.hashMatch),
          lockedHash: diffRaw.lockedHash || lockfile?.hash || "",
          currentHash: diffRaw.currentHash || scan.hash || "",
          items: diffItems,
          summary: diffSummary,
        }
      : {
          hashMatch: Boolean(lockfile?.hash && lockfile.hash === scan.hash),
          lockedHash: lockfile?.hash || "",
          currentHash: scan.hash || "",
          items: [],
          summary: { added: 0, removed: 0, changed: 0 },
        },
    designMd: stringifyExport(raw.designMd),
    patternsMd: stringifyExport(raw.patternsMd),
    agentRulesMd: stringifyExport(raw.agentRulesMd),
    cursorRuleMdc: stringifyExport(raw.cursorRuleMdc),
    mcpConfigRaw: raw.mcpConfig || null,
    mcpConfig: stringifyExport(raw.mcpConfig),
    sarif: stringifyExport(raw.sarif),
    markdown: stringifyExport(raw.markdown),
    quality: raw.quality || null,
    registryStatus: raw.registryStatus || null,
  };
}

async function apiRequest(path, options = {}) {
  const res = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  if (!res.ok) {
    const errMsg = json?.error || json?.message || `HTTP ${res.status}`;
    throw new Error(errMsg);
  }
  return json;
}

function getScrollBehavior() {
  return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
}

function setRescanButtonsDisabled(disabled) {
  const topBtn = $("topbar-rescan-btn");
  const overviewBtn = $("overview-rescan-btn");
  if (topBtn) topBtn.disabled = disabled;
  if (overviewBtn) overviewBtn.disabled = disabled;
}

async function loadState({ silent = false } = {}) {
  if (appState.loading) return;
  appState.loading = true;
  setRescanButtonsDisabled(true);
  if (!silent) {
    setLockStatus("SYNCING", "muted");
  }

  try {
    const raw = await apiRequest("/api/state", { method: "GET" });
    appState.data = normalizeState(raw);
    appState.offline = false;
    appState.demoMode = false;
    appState.lastFetchedAt = new Date();
    $("offline-banner").hidden = true;
    renderAll();
    if (!silent) showToast("Scan updated");
  } catch (err) {
    // Fall back to static demo snapshot when hosted without the local Node API (e.g. Vercel).
    try {
      const demoRes = await fetch("/demo-state.json", { cache: "no-cache" });
      if (!demoRes.ok) throw new Error(`HTTP ${demoRes.status}`);
      const demoRaw = await demoRes.json();
      appState.data = normalizeState(demoRaw);
      appState.offline = false;
      appState.demoMode = true;
      appState.lastFetchedAt = new Date();
      const banner = $("offline-banner");
      const titleEl = banner.querySelector(".offline-banner-title");
      const retryBtn = $("offline-retry-btn");
      banner.hidden = false;
      banner.setAttribute("role", "status");
      if (titleEl) titleEl.textContent = "Read-only demo (fixtures/demo-app)";
      $("offline-detail").textContent = 'Run "tokenlock studio --dir ." locally to scan or fix your own project.';
      if (retryBtn) retryBtn.hidden = true;
      setLockStatus("DEMO", "accent");
      renderAll();
      if (!silent) showToast("Loaded static demo snapshot");
    } catch {
      appState.offline = true;
      appState.demoMode = false;
      const banner = $("offline-banner");
      const titleEl = banner.querySelector(".offline-banner-title");
      const retryBtn = $("offline-retry-btn");
      banner.hidden = false;
      banner.setAttribute("role", "alert");
      if (titleEl) titleEl.textContent = "Studio API unreachable";
      $("offline-detail").textContent = `Could not reach /api/state (${err.message}). Start the local server with "tokenlock studio --dir ." and retry.`;
      if (retryBtn) retryBtn.hidden = false;
      setLockStatus("OFFLINE", "warn");
      renderAll();
    }
  } finally {
    appState.loading = false;
    setRescanButtonsDisabled(false);
  }
}

function setLockStatus(label, tone) {
  const tag = $("lock-status-tag");
  const dot = $("lock-status-dot");
  tag.textContent = label;
  tag.dataset.tone = tone;
  if (dot) {
    dot.dataset.tone = tone;
    dot.title = label;
  }
}

// --- Rendering ---

function renderAll() {
  renderChrome();
  renderOverview();
  renderDrift();
  renderTokensAndDiff();
  renderContrastControls();
  renderContrastMatrix();
  renderNearestThemeOptions();
  renderPatternsControls();
  renderPatternsRegistries();
  renderPatternsGrid();
  renderExports();
}

function renderChrome() {
  const data = appState.data;
  const dirEl = $("project-dir");
  const hashBtn = $("topbar-hash-btn");
  const hashVal = $("topbar-hash-value");
  const driftDot = $("bnav-dot-drift");
  const contrastDot = $("bnav-dot-contrast");

  if (!data) {
    dirEl.textContent = appState.offline ? "offline" : "—";
    dirEl.title = "No active workspace";
    hashBtn.hidden = true;
    $("badge-overview").textContent = "—";
    $("badge-drift").textContent = "0";
    $("badge-tokens").textContent = "0";
    $("badge-contrast").textContent = "0";
    $("badge-patterns").textContent = "0";
    $("meta-lockfile").textContent = "—";
    $("meta-files").textContent = "—";
    $("meta-components").textContent = "—";
    $("meta-themes").textContent = "—";
    driftDot.hidden = true;
    contrastDot.hidden = true;
    return;
  }

  dirEl.textContent = data.dir;
  dirEl.title = data.dir;

  if (data.scan.hash) {
    hashBtn.hidden = false;
    hashVal.textContent = shortHash(data.scan.hash);
    hashBtn.title = `Copy SHA-256: ${data.scan.hash}`;
  } else {
    hashBtn.hidden = true;
  }

  if (appState.offline) {
    setLockStatus("OFFLINE", "warn");
  } else if (appState.demoMode) {
    setLockStatus("DEMO", "accent");
  } else if (!data.lockfile) {
    setLockStatus("UNLOCKED", "warn");
  } else if (!data.diff.hashMatch) {
    setLockStatus("DRIFT", "danger");
  } else {
    setLockStatus("LOCKED", "ok");
  }

  const sum = data.scan.summary;
  $("badge-overview").textContent = String(sum.driftScore);
  $("badge-drift").textContent = String(sum.totalViolations);
  $("badge-drift").dataset.tone = sum.errors > 0 ? "danger" : sum.warnings > 0 ? "warn" : "ok";
  $("badge-tokens").textContent = String(data.scan.tokens.length);
  $("badge-contrast").textContent = String(sum.contrastFailures);
  $("badge-contrast").dataset.tone = sum.contrastFailures > 0 ? "danger" : "ok";
  $("badge-patterns").textContent = appState.patternsLoaded ? String(appState.patternsData.length) : "—";

  driftDot.hidden = sum.totalViolations === 0;
  driftDot.dataset.tone = sum.errors > 0 ? "danger" : "warn";
  contrastDot.hidden = sum.contrastFailures === 0;

  $("meta-lockfile").textContent = data.lockfile ? "present" : "missing";
  $("meta-schema").textContent = `v${data.lockfile?.schemaVersion || 1}`;
  $("meta-files").textContent = String(sum.filesScanned);
  $("meta-components").textContent = String(data.scan.components.length);
  $("meta-themes").textContent = data.scan.themes.length ? data.scan.themes.join(", ") : "default";
}

function scoreTone(score) {
  if (score >= 90) return "ok";
  if (score >= 65) return "warn";
  return "danger";
}

function scoreBandLabel(score) {
  if (score >= 90) return "ALIGNED";
  if (score >= 65) return "MODERATE DRIFT";
  return "HIGH DRIFT";
}

function renderOverview() {
  const data = appState.data;
  const scoreEl = $("metric-score");
  const arcEl = $("score-gauge-arc");
  const ariaEl = $("score-gauge-aria");
  const bandEl = $("metric-score-band");
  const noteEl = $("metric-score-note");
  const rulesBody = $("overview-rules-tbody");
  const filesBody = $("overview-files-tbody");

  clearNode(rulesBody);
  clearNode(filesBody);

  if (!data) {
    scoreEl.textContent = "—";
    delete scoreEl.dataset.tone;
    arcEl.style.strokeDashoffset = String(GAUGE_ARC_LENGTH);
    delete arcEl.dataset.tone;
    ariaEl.setAttribute("aria-label", "Drift score unavailable");
    bandEl.textContent = appState.offline ? "OFFLINE" : "—";
    bandEl.dataset.tone = appState.offline ? "warn" : "muted";
    noteEl.textContent = appState.offline ? "API unreachable" : "Awaiting scan";
    $("metric-errors").textContent = "0";
    $("metric-warnings").textContent = "0";
    $("metric-autofix").textContent = "0";
    $("metric-contrast-fails").textContent = "0";
    $("overview-last-scan").textContent = "No scan loaded";
    rulesBody.appendChild(el("tr", {}, el("td", { colspan: 4, class: "empty-cell", text: "No scan data available." })));
    filesBody.appendChild(el("tr", {}, el("td", { colspan: 4, class: "empty-cell", text: "No scan data available." })));
    $("overview-locked-hash").textContent = "—";
    $("overview-current-hash").textContent = "—";
    $("overview-hash-status").textContent = "—";
    $("overview-hash-status").dataset.tone = "muted";
    $("overview-hash-diff-counts").textContent = "0 added / 0 removed / 0 changed";
    return;
  }

  const { summary, violations } = data.scan;
  const tone = scoreTone(summary.driftScore);
  const dashOffset = GAUGE_ARC_LENGTH * (1 - summary.driftScore / 100);

  scoreEl.textContent = String(summary.driftScore);
  scoreEl.dataset.tone = tone;
  arcEl.style.strokeDashoffset = dashOffset.toFixed(2);
  arcEl.dataset.tone = tone;
  ariaEl.setAttribute("aria-label", `Drift score ${summary.driftScore} out of 100`);
  bandEl.textContent = scoreBandLabel(summary.driftScore);
  bandEl.dataset.tone = tone;
  noteEl.textContent =
    summary.driftScore === 100
      ? "No drift detected"
      : `${summary.totalViolations} violations across ${summary.filesScanned} files`;

  $("metric-errors").textContent = String(summary.errors);
  $("metric-warnings").textContent = String(summary.warnings);
  $("metric-autofix").textContent = String(summary.autoFixable);
  $("metric-contrast-fails").textContent = String(summary.contrastFailures);

  if (appState.lastFetchedAt) {
    $("overview-last-scan").textContent = `Scanned ${appState.lastFetchedAt.toLocaleTimeString()}`;
  }

  // Breakdown by rule
  const ruleCounts = new Map();
  for (const r of KNOWN_RULES) ruleCounts.set(r, { count: 0, fixable: 0 });
  for (const v of violations) {
    const entry = ruleCounts.get(v.rule) || { count: 0, fixable: 0 };
    entry.count += 1;
    if (v.autoFixable) entry.fixable += 1;
    ruleCounts.set(v.rule, entry);
  }
  const sortedRules = Array.from(ruleCounts.entries()).sort((a, b) => b[1].count - a[1].count);
  $("rules-total-meta").textContent = `${violations.length} total`;

  for (const [rule, info] of sortedRules) {
    const pct = violations.length ? Math.round((info.count / violations.length) * 100) : 0;
    const goFilter = () => {
      appState.driftRule = rule;
      appState.driftSearch = "";
      $("drift-search-input").value = "";
      setView("drift");
    };
    const row = el(
      "tr",
      {
        class: "is-clickable",
        tabindex: 0,
        title: `Filter Drift view by ${rule}`,
        onClick: goFilter,
        onKeydown: (e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            goFilter();
          }
        },
      },
      [
        el("td", { "data-label": "Rule" }, el("span", { class: "rule-tag mono", text: rule })),
        el("td", { class: "col-num mono", "data-label": "Count", text: String(info.count) }),
        el("td", { "data-label": "Share" }, [
          el("div", { class: "mini-bar-wrap" }, [
            el("div", { class: "mini-bar-track" }, [
              el("div", { class: "mini-bar-fill", style: `width:${pct}%` }),
            ]),
            el("span", { class: "mini-bar-pct mono", text: `${pct}%` }),
          ]),
        ]),
        el("td", {
          class: "col-num mono",
          "data-label": "Fixable",
          text: info.fixable > 0 ? String(info.fixable) : "—",
        }),
      ]
    );
    rulesBody.appendChild(row);
  }

  // Top affected files
  const fileMap = new Map();
  for (const v of violations) {
    const f = v.file || "(unknown)";
    const entry = fileMap.get(f) || { errors: 0, warnings: 0, total: 0 };
    if (v.severity === "error") entry.errors += 1;
    else entry.warnings += 1;
    entry.total += 1;
    fileMap.set(f, entry);
  }
  const topFiles = Array.from(fileMap.entries())
    .sort((a, b) => b[1].total - a[1].total)
    .slice(0, 8);
  $("files-total-meta").textContent = `${fileMap.size} affected`;

  if (topFiles.length === 0) {
    filesBody.appendChild(el("tr", {}, el("td", { colspan: 4, class: "empty-cell", text: "No violations in scanned files." })));
  } else {
    for (const [file, stats] of topFiles) {
      const goFile = () => {
        appState.driftRule = "all";
        appState.driftSearch = file;
        $("drift-search-input").value = file;
        setView("drift");
      };
      filesBody.appendChild(
        el(
          "tr",
          {
            class: "is-clickable",
            tabindex: 0,
            title: `Filter Drift view by ${file}`,
            onClick: goFile,
            onKeydown: (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                goFile();
              }
            },
          },
          [
            el("td", { class: "mono cell-file", "data-label": "File", text: file }),
            el("td", { class: "col-num mono", "data-label": "Err", text: String(stats.errors) }),
            el("td", { class: "col-num mono", "data-label": "Warn", text: String(stats.warnings) }),
            el("td", { class: "col-num mono", "data-label": "Total", text: String(stats.total) }),
          ]
        )
      );
    }
  }

  // Hash integrity
  const diff = data.diff;
  $("overview-locked-hash").textContent = diff.lockedHash || "not locked";
  $("overview-current-hash").textContent = diff.currentHash || "—";
  const statusTag = $("overview-hash-status");
  if (!data.lockfile) {
    statusTag.textContent = "NO LOCKFILE";
    statusTag.dataset.tone = "warn";
  } else if (diff.hashMatch) {
    statusTag.textContent = "MATCH";
    statusTag.dataset.tone = "ok";
  } else {
    statusTag.textContent = "MISMATCH";
    statusTag.dataset.tone = "danger";
  }
  const ds = diff.summary;
  $("overview-hash-diff-counts").textContent = `${ds.added} added / ${ds.removed} removed / ${ds.changed} changed`;
}

function renderDrift() {
  const data = appState.data;
  const chipWrap = $("drift-rule-chips");
  const tbody = $("drift-tbody");
  clearNode(chipWrap);
  clearNode(tbody);

  const violations = data?.scan?.violations || [];
  const counts = { all: violations.length };
  for (const r of KNOWN_RULES) counts[r] = 0;
  for (const v of violations) {
    counts[v.rule] = (counts[v.rule] || 0) + 1;
  }

  const ruleList = ["all", ...Array.from(new Set([...KNOWN_RULES, ...Object.keys(counts).filter((k) => k !== "all")]))];
  for (const r of ruleList) {
    if (r !== "all" && !counts[r]) continue;
    const chip = el(
      "button",
      {
        type: "button",
        class: `chip mono${appState.driftRule === r ? " is-active" : ""}`,
        "aria-pressed": String(appState.driftRule === r),
        onClick: () => {
          appState.driftRule = r;
          renderDrift();
        },
      },
      [
        el("span", { text: r === "all" ? "All" : r }),
        el("span", { class: "chip-count", text: String(counts[r] || 0) }),
      ]
    );
    chipWrap.appendChild(chip);
  }

  const q = appState.driftSearch.trim().toLowerCase();
  const filtered = violations.filter((v) => {
    if (appState.driftRule !== "all" && v.rule !== appState.driftRule) return false;
    if (appState.driftSeverity !== "all" && v.severity !== appState.driftSeverity) return false;
    if (q) {
      const hay = `${v.file} ${v.line} ${v.rule} ${v.found || ""} ${v.replacement || ""} ${v.suggestion || ""} ${v.message || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  $("drift-result-count").textContent = `${filtered.length} of ${violations.length} violations`;
  const hasFilter = appState.driftRule !== "all" || appState.driftSeverity !== "all" || Boolean(q);
  $("drift-clear-filters-btn").hidden = !hasFilter;
  $("drift-active-filter-note").textContent = hasFilter
    ? `Filtered: ${[
        appState.driftRule !== "all" ? `rule=${appState.driftRule}` : null,
        appState.driftSeverity !== "all" ? `sev=${appState.driftSeverity}` : null,
        q ? `q="${appState.driftSearch.trim()}"` : null,
      ]
        .filter(Boolean)
        .join(" · ")}`
    : "";

  const fixableCount = violations.filter((v) => v.autoFixable).length;
  $("drift-apply-fixes-btn").disabled = appState.offline || !data || fixableCount === 0;
  $("drift-apply-fixes-btn").textContent = fixableCount > 0 ? `Apply Safe Fixes (${fixableCount})` : "Apply Safe Fixes";

  if (!data) {
    tbody.appendChild(el("tr", {}, el("td", { colspan: 8, class: "empty-cell", text: "No scan data loaded." })));
    return;
  }

  if (filtered.length === 0) {
    tbody.appendChild(
      el(
        "tr",
        {},
        el("td", {
          colspan: 8,
          class: "empty-cell",
          text: hasFilter ? "No violations match current filters." : "No drift violations.",
        })
      )
    );
    return;
  }

  for (const v of filtered) {
    const loc = `${v.file || "?"}:${v.line || 0}`;
    const replText = v.replacement || v.suggestion || "";
    const replColor = resolveColorInput(replText) || extractColorFromText(replText) || null;
    const foundCell = el("td", { "data-label": "Found" }, makeSwatch(v.found, v.found || "—"));
    const replCell = el(
      "td",
      { "data-label": "Replacement" },
      replText
        ? replColor
          ? makeSwatch(replColor, replText)
          : el("code", { class: "mono", text: replText })
        : el("span", { class: "muted-text", text: "—" })
    );

    tbody.appendChild(
      el("tr", {}, [
        el("td", { "data-label": "Location" }, [
          el("button", {
            type: "button",
            class: "link-btn mono",
            title: "Copy location",
            text: loc,
            onClick: () => copyText(loc, `Copied ${loc}`),
          }),
        ]),
        el("td", { "data-label": "Rule" }, el("span", { class: "rule-tag mono", text: v.rule })),
        el("td", { "data-label": "Sev" }, el("span", { class: "sev-text mono", "data-sev": v.severity, text: v.severity })),
        foundCell,
        replCell,
        el("td", {
          class: "col-num mono",
          "data-label": "ΔE",
          text: typeof v.deltaE === "number" ? formatNumber(v.deltaE, 2) : "—",
        }),
        el("td", { class: "cell-message col-stack", "data-label": "Message", text: v.message || "—" }),
        el("td", { class: "col-action", "data-label": "Action" }, [
          replText
            ? el("button", {
                type: "button",
                class: "btn btn-xs",
                text: "Copy fix",
                onClick: () => copyText(replText, `Copied fix: ${replText}`),
              })
            : el("span", { class: "muted-text mono", text: "—" }),
        ]),
      ])
    );
  }
}

function renderTokensAndDiff() {
  const data = appState.data;
  const themeSwitcher = $("tokens-theme-switcher");
  const catWrap = $("tokens-category-chips");
  const swatchSection = $("tokens-swatch-section");
  const swatchGrid = $("tokens-swatch-grid");
  const tbody = $("tokens-tbody");
  const componentsList = $("components-list");
  const diffBody = $("diff-tbody");

  clearNode(themeSwitcher);
  clearNode(catWrap);
  clearNode(swatchGrid);
  clearNode(tbody);
  clearNode(componentsList);
  clearNode(diffBody);

  const tokens = data?.scan?.tokens || [];
  const themes = ["all", ...(data?.scan?.themes || [])];

  for (const theme of themes) {
    const isActive = appState.tokenTheme === theme;
    themeSwitcher.appendChild(
      el("button", {
        type: "button",
        class: `seg-btn${isActive ? " is-active" : ""}`,
        "aria-pressed": String(isActive),
        text: theme === "all" ? "All" : theme,
        onClick: () => {
          appState.tokenTheme = theme;
          renderTokensAndDiff();
        },
      })
    );
  }

  for (const cat of CATEGORIES) {
    const isActive = appState.tokenCategory === cat;
    catWrap.appendChild(
      el("button", {
        type: "button",
        class: `chip mono${isActive ? " is-active" : ""}`,
        "aria-pressed": String(isActive),
        text: cat === "all" ? "All" : cat,
        onClick: () => {
          appState.tokenCategory = cat;
          renderTokensAndDiff();
        },
      })
    );
  }

  const q = appState.tokenSearch.trim().toLowerCase();
  const filtered = tokens.filter((t) => {
    if (appState.tokenTheme !== "all" && t.theme !== appState.tokenTheme) return false;
    if (appState.tokenCategory !== "all" && t.category !== appState.tokenCategory) return false;
    if (q) {
      const hay = `${t.name} ${t.value} ${t.resolvedValue || ""} ${t.utility || ""} ${t.source || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const colorTokens = filtered.filter((t) => t.category === "color" && looksLikeColor(t.resolvedValue || t.value));
  swatchSection.hidden = appState.tokenMode === "table" || colorTokens.length === 0;
  $("tokens-swatch-count").textContent = `${colorTokens.length} colors`;

  for (const t of colorTokens) {
    const cssColor = t.resolvedValue || t.value;
    const rgb = parseColorToRgb(cssColor);
    const displayVal =
      t.resolvedValue && t.resolvedValue !== t.value
        ? `${t.resolvedValue}${rgb ? ` (${rgbToHex(rgb)})` : ""}`
        : t.value;
    swatchGrid.appendChild(
      el(
        "button",
        {
          type: "button",
          class: "swatch-tile",
          title: `Copy var(${t.name})`,
          onClick: () => copyText(`var(${t.name})`, `Copied var(${t.name})`),
        },
        [
          el("div", { class: "swatch-color-block", style: `--tile-color:${cssColor}` }),
          el("div", { class: "swatch-tile-meta" }, [
            el("div", { class: "swatch-tile-top" }, [
              el("span", { class: "swatch-tile-name mono", text: t.name }),
              el("span", { class: "swatch-tile-theme mono", text: t.theme }),
            ]),
            el("span", { class: "swatch-tile-val mono", text: displayVal }),
            t.utility ? el("span", { class: "swatch-tile-util mono", text: t.utility }) : null,
          ]),
        ]
      )
    );
  }

  $("tokens-table-count").textContent = `${filtered.length} tokens`;
  if (filtered.length === 0) {
    tbody.appendChild(el("tr", {}, el("td", { colspan: 8, class: "empty-cell", text: "No tokens match current filters." })));
  } else {
    for (const t of filtered) {
      const isColor = t.category === "color";
      const valNode = isColor ? makeSwatch(t.resolvedValue || t.value, t.value) : el("code", { class: "mono", text: t.value });
      const resNode = t.resolvedValue
        ? isColor
          ? makeSwatch(t.resolvedValue, t.resolvedValue)
          : el("code", { class: "mono", text: t.resolvedValue })
        : el("span", { class: "muted-text", text: "—" });
      tbody.appendChild(
        el("tr", {}, [
          el("td", { "data-label": "Token" }, el("code", { class: "mono", text: t.name })),
          el("td", { class: "mono", "data-label": "Theme", text: t.theme }),
          el("td", { "data-label": "Category" }, el("span", { class: "rule-tag mono", text: t.category })),
          el("td", { "data-label": "Value" }, valNode),
          el("td", { "data-label": "Resolved" }, resNode),
          el("td", { class: "mono muted-text", "data-label": "Utility", text: t.utility || "—" }),
          el("td", { class: "mono muted-text", "data-label": "Source", text: t.source ? `${t.source}:${t.line || 0}` : "—" }),
          el("td", { class: "col-action", "data-label": "Copy" }, [
            el("button", {
              type: "button",
              class: "btn btn-xs",
              text: "Copy",
              onClick: () => copyText(`var(${t.name})`, `Copied var(${t.name})`),
            }),
          ]),
        ])
      );
    }
  }

  // Component Contracts
  const components = data?.scan?.components || [];
  $("components-count-meta").textContent = `${components.length} components`;
  if (components.length === 0) {
    componentsList.appendChild(el("div", { class: "empty-state-inline", text: "No exported component contracts detected." }));
  } else {
    for (const comp of components) {
      const propRows = (comp.props || []).map((p) =>
        el("tr", {}, [
          el("td", { "data-label": "Prop" }, el("code", { class: "mono", text: p.name })),
          el("td", { "data-label": "Type" }, el("code", { class: "mono muted-text", text: p.type })),
          el("td", { class: "mono", "data-label": "Required", text: p.required ? "yes" : "no" }),
          el(
            "td",
            { class: "col-stack", "data-label": "Allowed values" },
            Array.isArray(p.values) && p.values.length
              ? el(
                  "div",
                  { class: "union-chips" },
                  p.values.map((val) => el("span", { class: "union-chip mono", text: `"${val}"` }))
                )
              : el("span", { class: "muted-text", text: "—" })
          ),
          el("td", { class: "mono muted-text", "data-label": "Default", text: p.defaultValue || "—" }),
        ])
      );

      componentsList.appendChild(
        el("div", { class: "contract-block" }, [
          el("div", { class: "contract-head" }, [
            el("div", { class: "contract-title" }, [
              el("span", { class: "contract-name mono", text: `<${comp.name} />` }),
              el("span", { class: "contract-file mono", text: `${comp.file}:${comp.line}` }),
            ]),
            el("span", { class: "rule-tag mono", text: comp.exportType || "export" }),
          ]),
          el("div", { class: "table-wrap" }, [
            el("table", { class: "data-table data-table-dense table-cards" }, [
              el("thead", {}, [
                el("tr", {}, [
                  el("th", { scope: "col", text: "Prop" }),
                  el("th", { scope: "col", text: "Type" }),
                  el("th", { scope: "col", text: "Required" }),
                  el("th", { scope: "col", text: "Allowed values" }),
                  el("th", { scope: "col", text: "Default" }),
                ]),
              ]),
              el(
                "tbody",
                {},
                propRows.length
                  ? propRows
                  : el("tr", {}, el("td", { colspan: 5, class: "empty-cell", text: "No props declared." }))
              ),
            ]),
          ]),
        ])
      );
    }
  }

  // Lockfile Hash Diff
  const diff = data?.diff;
  $("diff-locked-hash").textContent = diff?.lockedHash || "not locked";
  $("diff-current-hash").textContent = diff?.currentHash || "—";
  const ds = diff?.summary || { added: 0, removed: 0, changed: 0 };
  $("diff-summary-nums").textContent = `+${ds.added} / -${ds.removed} / ~${ds.changed}`;

  const matchTag = $("diff-match-tag");
  if (!data?.lockfile) {
    matchTag.textContent = "UNLOCKED";
    matchTag.dataset.tone = "warn";
  } else if (diff.hashMatch) {
    matchTag.textContent = "HASH MATCH";
    matchTag.dataset.tone = "ok";
  } else {
    matchTag.textContent = "HASH MISMATCH";
    matchTag.dataset.tone = "danger";
  }

  const items = diff?.items || [];
  if (items.length === 0) {
    diffBody.appendChild(
      el(
        "tr",
        {},
        el("td", {
          colspan: 6,
          class: "empty-cell",
          text: data?.lockfile ? "No token differences from tokens.lock.json." : "Lock a snapshot to track hash diffs.",
        })
      )
    );
  } else {
    for (const item of items) {
      diffBody.appendChild(
        el("tr", {}, [
          el("td", { "data-label": "Status" }, el("span", { class: "diff-badge mono", "data-status": item.status, text: item.status })),
          el("td", { "data-label": "Name" }, el("code", { class: "mono", text: item.name })),
          el("td", { class: "mono", "data-label": "Theme", text: item.theme || "default" }),
          el("td", { "data-label": "Category" }, el("span", { class: "rule-tag mono", text: item.category || "other" })),
          el("td", { "data-label": "Before" }, item.before ? makeSwatch(item.before, item.before) : el("span", { class: "muted-text", text: "—" })),
          el("td", { "data-label": "After" }, item.after ? makeSwatch(item.after, item.after) : el("span", { class: "muted-text", text: "—" })),
        ])
      );
    }
  }
}

function renderContrastControls() {
  const tokens = (appState.data?.scan?.tokens || []).filter((t) => t.category === "color");
  const fgSelect = $("contrast-fg-select");
  const bgSelect = $("contrast-bg-select");
  const prevFg = fgSelect.value;
  const prevBg = bgSelect.value;

  const populate = (select, selectedVal) => {
    clearNode(select);
    select.appendChild(el("option", { value: "", text: "Select color token..." }));
    for (const t of tokens) {
      const val = t.resolvedValue || t.value;
      const optionKey = `${t.theme || "default"}::${t.name}`;
      select.appendChild(el("option", { value: optionKey, text: `${t.name} [${t.theme || "default"}]: ${val}` }));
    }
    if (selectedVal) select.value = selectedVal;
  };

  populate(fgSelect, prevFg);
  populate(bgSelect, prevBg);

  const fgColor = resolveColorInput($("contrast-fg-input").value, appState.contrastActiveTheme);
  const bgColor = resolveColorInput($("contrast-bg-input").value, appState.contrastActiveTheme);
  const fgHex = rgbToHex(parseColorToRgb(fgColor));
  const bgHex = rgbToHex(parseColorToRgb(bgColor));
  if (fgHex) $("contrast-fg-picker").value = fgHex;
  if (bgHex) $("contrast-bg-picker").value = bgHex;
}

function setWcagCell(id, pass) {
  const cell = $(id);
  cell.classList.toggle("is-pass", Boolean(pass));
  cell.classList.toggle("is-fail", pass === false);
  cell.querySelector(".wcag-status").textContent = pass === null || pass === undefined ? "—" : pass ? "PASS" : "FAIL";
}

function updateContrastUI(result, fgInput, bgInput, sourceLabel) {
  const fgResolved = resolveColorInput(fgInput, appState.contrastActiveTheme) || fgInput;
  const bgResolved = resolveColorInput(bgInput, appState.contrastActiveTheme) || bgInput;
  const fgRgb = parseColorToRgb(fgResolved);
  const bgRgb = parseColorToRgb(bgResolved);
  const fgHex = rgbToHex(fgRgb) || fgResolved;
  const bgHex = rgbToHex(bgRgb) || bgResolved;

  const preview = $("contrast-preview-box");
  preview.style.color = fgResolved;
  preview.style.backgroundColor = bgResolved;
  $("contrast-pair-hex").textContent = `${fgHex} / ${bgHex}`;
  $("contrast-source-note").textContent = sourceLabel || "";

  if (!result || typeof result.ratio !== "number") {
    $("contrast-ratio-value").textContent = "—";
    setWcagCell("wcag-aa-normal", null);
    setWcagCell("wcag-aa-large", null);
    setWcagCell("wcag-aaa-normal", null);
    setWcagCell("wcag-aaa-large", null);
    $("contrast-suggestion-row").hidden = true;
    return;
  }

  const ratio = result.ratio;
  const ratioEl = $("contrast-ratio-value");
  ratioEl.textContent = `${ratio.toFixed(2)}:1`;
  ratioEl.style.color = result.aaNormal ? "var(--ok)" : result.aaLarge ? "var(--warn)" : "var(--danger)";

  setWcagCell("wcag-aa-normal", Boolean(result.aaNormal));
  setWcagCell("wcag-aa-large", Boolean(result.aaLarge));
  setWcagCell("wcag-aaa-normal", Boolean(result.aaaNormal));
  setWcagCell("wcag-aaa-large", Boolean(result.aaaLarge));

  const sug = result.suggestedFg;
  const sugRow = $("contrast-suggestion-row");
  if (sug && !result.aaNormal) {
    const sugName = typeof sug === "string" ? sug : sug.name || sug.token || sug.hex || "";
    const sugColor =
      typeof sug === "string"
        ? resolveColorInput(sug, appState.contrastActiveTheme) || sug
        : sug.hex || sug.resolvedValue || sug.value || resolveColorInput(sugName, appState.contrastActiveTheme);
    const sugRatio = typeof sug === "object" && typeof sug.ratio === "number" ? `${sug.ratio.toFixed(2)}:1` : "";
    appState.contrastSuggestedFg = sugName;
    $("contrast-suggested-swatch").style.setProperty("--swatch-color", sugColor || "transparent");
    $("contrast-suggested-token").textContent = sugName;
    $("contrast-suggested-meta").textContent = [sugColor && sugColor !== sugName ? sugColor : "", sugRatio].filter(Boolean).join(" · ");
    sugRow.hidden = false;
  } else {
    appState.contrastSuggestedFg = null;
    sugRow.hidden = true;
  }
}

async function runContrastCheck() {
  const fg = $("contrast-fg-input").value.trim();
  const bg = $("contrast-bg-input").value.trim();
  if (!fg || !bg) return;

  const fgHex = rgbToHex(parseColorToRgb(resolveColorInput(fg, appState.contrastActiveTheme)));
  const bgHex = rgbToHex(parseColorToRgb(resolveColorInput(bg, appState.contrastActiveTheme)));
  if (fgHex) $("contrast-fg-picker").value = fgHex;
  if (bgHex) $("contrast-bg-picker").value = bgHex;

  if (!appState.offline && !appState.demoMode) {
    try {
      const payload = { foreground: fg, background: bg };
      if (appState.contrastActiveTheme) payload.theme = appState.contrastActiveTheme;
      const res = await apiRequest("/api/contrast", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      updateContrastUI(res, fg, bg, "Verified via /api/contrast");
      return;
    } catch {
      // fall through to local WCAG calculation
    }
  }

  const local = computeLocalContrast(
    resolveColorInput(fg, appState.contrastActiveTheme) || fg,
    resolveColorInput(bg, appState.contrastActiveTheme) || bg
  );
  updateContrastUI(local, fg, bg, "Client fallback (WCAG 2.1)");
}

function renderContrastMatrix() {
  const data = appState.data;
  const themeBar = $("contrast-theme-filter");
  const tbody = $("contrast-matrix-tbody");
  clearNode(themeBar);
  clearNode(tbody);

  const pairs = data?.scan?.contrast || [];
  const themes = ["all", ...Array.from(new Set(pairs.map((p) => p.theme).filter(Boolean)))];

  for (const theme of themes) {
    const isActive = appState.contrastTheme === theme;
    themeBar.appendChild(
      el("button", {
        type: "button",
        class: `seg-btn${isActive ? " is-active" : ""}`,
        "aria-pressed": String(isActive),
        text: theme === "all" ? "All" : theme,
        onClick: () => {
          appState.contrastTheme = theme;
          renderContrastMatrix();
        },
      })
    );
  }

  const filtered = pairs.filter((p) => {
    if (appState.contrastTheme !== "all" && p.theme !== appState.contrastTheme) return false;
    if (appState.contrastFailsOnly && p.aaNormal) return false;
    return true;
  });

  if (!data || pairs.length === 0) {
    tbody.appendChild(el("tr", {}, el("td", { colspan: 9, class: "empty-cell", text: "No scanned semantic contrast pairs available." })));
    return;
  }

  if (filtered.length === 0) {
    tbody.appendChild(el("tr", {}, el("td", { colspan: 9, class: "empty-cell", text: "No contrast pairs match current filter." })));
    return;
  }

  const passCell = (label, ok) =>
    el("td", { "data-label": label }, el("span", { class: `pass-tag mono ${ok ? "is-pass" : "is-fail"}`, text: ok ? "PASS" : "FAIL" }));

  for (const p of filtered) {
    const rowTheme = p.theme || "default";
    const fgToken = p.fgToken || p.foreground || "fg";
    const fgVal = p.fgValue || resolveColorInput(fgToken, rowTheme) || fgToken;
    const bgToken = p.bgToken || p.background || "bg";
    const bgVal = p.bgValue || resolveColorInput(bgToken, rowTheme) || bgToken;

    const loadPair = () => {
      appState.contrastActiveTheme = rowTheme;
      $("contrast-fg-input").value = fgToken;
      $("contrast-bg-input").value = bgToken;
      $("contrast-fg-select").value = `${rowTheme}::${fgToken}`;
      $("contrast-bg-select").value = `${rowTheme}::${bgToken}`;
      runContrastCheck();
      window.scrollTo({ top: 0, behavior: getScrollBehavior() });
    };

    tbody.appendChild(
      el(
        "tr",
        {
          class: "is-clickable",
          tabindex: 0,
          title: "Load pair into contrast checker",
          onClick: loadPair,
          onKeydown: (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              loadPair();
            }
          },
        },
        [
          el("td", { class: "mono", "data-label": "Theme", text: rowTheme }),
          el("td", { "data-label": "Foreground" }, [makeSwatch(fgVal, fgToken)]),
          el("td", { "data-label": "Background" }, [makeSwatch(bgVal, bgToken)]),
          el("td", {
            class: "col-num mono",
            "data-label": "Ratio",
            style: `color:${p.aaNormal ? "var(--ok)" : p.aaLarge ? "var(--warn)" : "var(--danger)"}`,
            text: typeof p.ratio === "number" ? `${p.ratio.toFixed(2)}:1` : "—",
          }),
          passCell("AA N", p.aaNormal),
          passCell("AA L", p.aaLarge),
          passCell("AAA N", p.aaaNormal),
          passCell("AAA L", p.aaaLarge),
          el("td", { "data-label": "Suggested FG" }, [
            p.suggestedFg
              ? el("button", {
                  type: "button",
                  class: "btn btn-xs mono",
                  text: p.suggestedFg,
                  onClick: (e) => {
                    e.stopPropagation();
                    appState.contrastActiveTheme = rowTheme;
                    $("contrast-fg-input").value = p.suggestedFg;
                    $("contrast-bg-input").value = bgToken;
                    $("contrast-fg-select").value = `${rowTheme}::${p.suggestedFg}`;
                    $("contrast-bg-select").value = `${rowTheme}::${bgToken}`;
                    runContrastCheck();
                    window.scrollTo({ top: 0, behavior: getScrollBehavior() });
                  },
                })
              : el("span", { class: "muted-text", text: "—" }),
          ]),
        ]
      )
    );
  }
}

// --- Sandbox ---

function syncGutter() {
  const editor = $("sandbox-editor");
  const gutter = $("sandbox-gutter");
  const lines = editor.value.split("\n").length;
  const nums = [];
  for (let i = 1; i <= lines; i++) nums.push(i);
  gutter.textContent = nums.join("\n");
  gutter.scrollTop = editor.scrollTop;
  $("sandbox-editor-stats").textContent = `${lines} ${lines === 1 ? "line" : "lines"} · ${editor.value.length} chars`;
}

function setSandboxDiagTab(tabKey) {
  const key = tabKey === "craft" ? "craft" : "drift";
  appState.sandboxDiagTab = key;
  const driftTab = $("sandbox-tab-drift");
  const craftTab = $("sandbox-tab-craft");
  if (driftTab && craftTab) {
    driftTab.classList.toggle("is-active", key === "drift");
    driftTab.setAttribute("aria-pressed", String(key === "drift"));
    craftTab.classList.toggle("is-active", key === "craft");
    craftTab.setAttribute("aria-pressed", String(key === "craft"));
  }
  const driftPanel = $("sandbox-results");
  const craftPanel = $("sandbox-craft-results");
  if (driftPanel) driftPanel.hidden = key !== "drift";
  if (craftPanel) craftPanel.hidden = key !== "craft";
}

function renderSandboxQualityResults(findings, summary, { errorMessage = null } = {}) {
  const box = $("sandbox-craft-results");
  if (!box) return;
  clearNode(box);
  appState.sandboxQualityFindings = findings;
  appState.sandboxQualitySummary = summary;

  const badge = $("sandbox-craft-badge");
  if (badge) {
    if (errorMessage) {
      badge.textContent = "ERR";
      delete badge.dataset.tone;
    } else if (summary && typeof summary.score === "number") {
      badge.textContent = String(summary.score);
      badge.dataset.tone = scoreTone(summary.score);
    } else {
      badge.textContent = findings.length > 0 ? String(findings.length) : "—";
      delete badge.dataset.tone;
    }
  }

  if (errorMessage) {
    box.appendChild(
      el("div", { class: "diag-item diag-item-error", role: "alert" }, [
        el("div", { class: "diag-top" }, [
          el("span", { class: "sev-text mono", "data-sev": "error", text: "API error" }),
          el("span", { class: "diag-loc mono", text: "POST /api/audit-quality" }),
        ]),
        el("div", { class: "diag-message", text: `UI craft audit failed: ${errorMessage}.` }),
      ])
    );
    return;
  }

  if (summary && typeof summary.score === "number") {
    const tone = scoreTone(summary.score);
    box.appendChild(
      el("div", { class: "craft-score-bar" }, [
        el("div", { class: "craft-score-left" }, [
          el("span", { class: "kpi-label", text: "Craft Score" }),
          el("span", { class: "craft-score-value mono", "data-tone": tone, text: `${summary.score}` }),
          el("span", { class: "score-denom mono", text: "/ 100" }),
        ]),
        el("div", { class: "craft-score-counts mono" }, [
          el("span", { class: "sev-text", "data-sev": "error", text: `${summary.errors || 0} err` }),
          el("span", { class: "sev-text", "data-sev": "warn", text: `${summary.warnings || 0} warn` }),
          el("span", { class: "sev-text", "data-sev": "info", text: `${summary.info || 0} info` }),
        ]),
      ])
    );
  }

  if (!findings || findings.length === 0) {
    box.appendChild(
      el("div", {
        class: "empty-state-inline mono",
        text: "0 craft findings. Snippet passes modern UI craft checks.",
      })
    );
    return;
  }

  for (const f of findings) {
    const sev = f.severity || "info";
    const hasPattern = typeof f.patternId === "string" && f.patternId.trim().length > 0;
    box.appendChild(
      el("div", { class: "diag-item" }, [
        el("div", { class: "diag-top" }, [
          el("div", { class: "diag-left" }, [
            el("span", { class: "diag-loc mono", text: `L${f.line || 0}:${f.column || 0}` }),
            el("span", { class: "rule-tag mono", text: f.rule || "craft" }),
            el("span", { class: "sev-text mono", "data-sev": sev, text: sev }),
          ]),
          hasPattern
            ? el("button", {
                type: "button",
                class: "btn btn-xs",
                text: "Open Blueprint",
                onClick: () => openBlueprintModal(f.patternId),
              })
            : null,
        ]),
        el("div", { class: "diag-message", text: f.message || "UI craft improvement suggested." }),
        f.found ? el("code", { class: "diag-found-code mono", text: f.found }) : null,
        f.suggestion ? el("div", { class: "diag-suggestion", text: f.suggestion }) : null,
      ])
    );
  }
}

function renderSandboxResults(violations, statusText, { errorMessage = null, contrast = [] } = {}) {
  const box = $("sandbox-results");
  clearNode(box);
  $("sandbox-status-meta").textContent = statusText;
  appState.sandboxViolations = violations;
  appState.sandboxContrast = contrast;

  const driftBadge = $("sandbox-drift-badge");
  if (driftBadge) {
    driftBadge.textContent = errorMessage ? "ERR" : String(violations.length);
  }

  const replaceable = violations.filter((v) => v.found && (v.replacement || (v.autoFixable && v.suggestion)));
  $("sandbox-apply-btn").disabled = replaceable.length === 0;
  $("sandbox-apply-btn").textContent =
    replaceable.length > 0 ? `Apply replacements (${replaceable.length})` : "Apply replacements";

  if (errorMessage) {
    box.appendChild(
      el("div", { class: "diag-item diag-item-error", role: "alert" }, [
        el("div", { class: "diag-top" }, [
          el("span", { class: "sev-text mono", "data-sev": "error", text: "API error" }),
          el("span", { class: "diag-loc mono", text: "POST /api/validate-snippet" }),
        ]),
        el("div", { class: "diag-message", text: `Validation request failed: ${errorMessage}. No result recorded.` }),
      ])
    );
    return;
  }

  if (violations.length === 0 && contrast.length === 0) {
    box.appendChild(
      el("div", {
        class: "empty-state-inline mono",
        text: "0 violations. Snippet matches locked design tokens.",
      })
    );
    return;
  }

  for (const v of violations) {
    const repl = v.replacement || v.suggestion || "";
    const replColor = resolveColorInput(repl) || extractColorFromText(repl);
    box.appendChild(
      el("div", { class: "diag-item" }, [
        el("div", { class: "diag-top" }, [
          el("div", { class: "diag-left" }, [
            el("span", { class: "diag-loc mono", text: `L${v.line || 0}:${v.column || 0}` }),
            el("span", { class: "rule-tag mono", text: v.rule }),
            el("span", { class: "sev-text mono", "data-sev": v.severity || "warn", text: v.severity || "warn" }),
            typeof v.deltaE === "number"
              ? el("span", { class: "diag-loc mono", text: `ΔE ${v.deltaE.toFixed(2)}` })
              : null,
          ]),
          el("div", { class: "toolbar-controls" }, [
            repl
              ? el("button", {
                  type: "button",
                  class: "btn btn-xs",
                  text: "Copy",
                  onClick: () => copyText(repl, `Copied ${repl}`),
                })
              : null,
            v.found && repl
              ? el("button", {
                  type: "button",
                  class: "btn btn-xs",
                  text: "Apply",
                  onClick: () => applySingleSandboxReplacement(v.found, repl, v.line, v.column),
                })
              : null,
          ]),
        ]),
        el("div", { class: "diag-message", text: v.message || "Drift detected" }),
        el("div", { class: "diag-diff" }, [
          makeSwatch(v.found, v.found || "—"),
          repl ? el("span", { class: "diag-arrow mono", text: "->" }) : null,
          repl
            ? replColor
              ? makeSwatch(replColor, repl)
              : el("code", { class: "mono", text: repl })
            : null,
        ]),
      ])
    );
  }

  for (const c of contrast) {
    const fgLabel = c.fgToken || c.foreground || "fg";
    const bgLabel = c.bgToken || c.background || "bg";
    box.appendChild(
      el("div", { class: "diag-item diag-item-contrast" }, [
        el("div", { class: "diag-top" }, [
          el("div", { class: "diag-left" }, [
            el("span", { class: "rule-tag mono", text: "contrast" }),
            el("span", { class: `pass-tag mono ${c.aaNormal ? "is-pass" : "is-fail"}`, text: c.aaNormal ? "AA PASS" : "AA FAIL" }),
            el("span", { class: "diag-loc mono", text: typeof c.ratio === "number" ? `${c.ratio.toFixed(2)}:1` : "—" }),
          ]),
        ]),
        el("div", { class: "diag-diff" }, [
          makeSwatch(c.fgValue || fgLabel, fgLabel),
          el("span", { class: "diag-arrow mono", text: "on" }),
          makeSwatch(c.bgValue || bgLabel, bgLabel),
        ]),
      ])
    );
  }
}

async function runSandboxValidation() {
  const code = $("sandbox-editor").value;
  const filename = $("sandbox-filename").value.trim() || "snippet.tsx";
  if (!code.trim()) {
    renderSandboxResults([], "Empty snippet");
    renderSandboxQualityResults([], null);
    return;
  }

  $("sandbox-status-meta").textContent = "Validating...";
  if (appState.demoMode) {
    $("sandbox-status-meta").textContent = "Read-only demo";
    const msg = 'Live AST snippet validation runs on the local Node server ("tokenlock studio --dir .").';
    renderSandboxResults([], "Local API required", { errorMessage: msg });
    renderSandboxQualityResults([], null, { errorMessage: msg });
    return;
  }
  const body = JSON.stringify({ code, filename });

  const [driftSettled, qualitySettled] = await Promise.allSettled([
    apiRequest("/api/validate-snippet", { method: "POST", body }),
    apiRequest("/api/audit-quality", { method: "POST", body }),
  ]);

  let driftCount = 0;
  let driftErr = null;
  if (driftSettled.status === "fulfilled") {
    const res = driftSettled.value;
    if (!res || (!Array.isArray(res.violations) && !Array.isArray(res.result?.violations))) {
      driftErr = "Unexpected response payload";
      renderSandboxResults([], `Error: ${driftErr}`, { errorMessage: driftErr });
    } else {
      const list = Array.isArray(res.violations) ? res.violations : res.result.violations;
      const contrast = Array.isArray(res.contrast) ? res.contrast : [];
      driftCount = list.length;
      renderSandboxResults(
        list,
        `${list.length} ${list.length === 1 ? "violation" : "violations"}`,
        { contrast }
      );
    }
  } else {
    driftErr = driftSettled.reason?.message || "Request failed";
    renderSandboxResults([], `Error: ${driftErr}`, { errorMessage: driftErr });
  }

  if (qualitySettled.status === "fulfilled") {
    const qRes = qualitySettled.value;
    const findings = Array.isArray(qRes?.findings) ? qRes.findings : [];
    const summary = qRes?.summary || null;
    renderSandboxQualityResults(findings, summary);
    if (!driftErr && summary && typeof summary.score === "number") {
      $("sandbox-status-meta").textContent = `${driftCount} drift · craft ${summary.score}/100`;
    }
  } else {
    const qErr = qualitySettled.reason?.message || "Request failed";
    renderSandboxQualityResults([], null, { errorMessage: qErr });
  }
}

function replaceOccurrence(text, from, to, lineNum, columnNum) {
  if (!from || !to) return { text, replaced: false };
  if (typeof lineNum === "number" && lineNum >= 1) {
    const lines = text.split("\n");
    const idx = lineNum - 1;
    if (idx < lines.length) {
      const line = lines[idx];
      let pos = -1;
      if (typeof columnNum === "number" && columnNum >= 1) {
        const colIdx = columnNum - 1;
        if (line.slice(colIdx, colIdx + from.length) === from) {
          pos = colIdx;
        }
      }
      if (pos === -1) pos = line.indexOf(from);
      if (pos !== -1) {
        lines[idx] = line.slice(0, pos) + to + line.slice(pos + from.length);
        return { text: lines.join("\n"), replaced: true };
      }
    }
  }
  const fallbackIdx = text.indexOf(from);
  if (fallbackIdx !== -1) {
    return {
      text: text.slice(0, fallbackIdx) + to + text.slice(fallbackIdx + from.length),
      replaced: true,
    };
  }
  return { text, replaced: false };
}

function applySingleSandboxReplacement(from, to, line, column) {
  const editor = $("sandbox-editor");
  const result = replaceOccurrence(editor.value, from, to, line, column);
  if (!result.replaced) {
    showToast("Target text not found in editor");
    return;
  }
  editor.value = result.text;
  syncGutter();
  showToast(`Replaced ${from}`);
  runSandboxValidation();
}

function applyAllSandboxReplacements() {
  const editor = $("sandbox-editor");
  let text = editor.value;
  let applied = 0;

  const targets = appState.sandboxViolations
    .filter((v) => v.found && (v.replacement || (v.autoFixable && v.suggestion)))
    .slice()
    .sort((a, b) => {
      const lineDiff = (b.line || 0) - (a.line || 0);
      if (lineDiff !== 0) return lineDiff;
      return (b.column || 0) - (a.column || 0);
    });
  const seen = new Set();
  for (const v of targets) {
    const to = v.replacement || v.suggestion;
    const key = `${v.line || 0}:${v.column || 0}:${v.found}=>${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const result = replaceOccurrence(text, v.found, to, v.line, v.column);
    if (result.replaced) {
      text = result.text;
      applied += 1;
    }
  }

  if (applied === 0) {
    showToast("No replacements applied");
    return;
  }
  editor.value = text;
  syncGutter();
  showToast(`Applied ${applied} ${applied === 1 ? "replacement" : "replacements"}`);
  runSandboxValidation();
}

function renderNearestThemeOptions() {
  const select = $("nearest-theme-select");
  const prev = select.value;
  clearNode(select);
  select.appendChild(el("option", { value: "", text: "Any theme" }));
  const themes = appState.data?.scan?.themes || [];
  for (const t of themes) {
    select.appendChild(el("option", { value: t, text: t }));
  }
  if (prev) select.value = prev;
}

async function runNearestLookup() {
  const color = $("nearest-color-input").value.trim();
  const theme = $("nearest-theme-select").value || undefined;
  const out = $("nearest-result");
  if (!color) return;

  const hex = rgbToHex(parseColorToRgb(color));
  if (hex) $("nearest-picker").value = hex;

  clearNode(out);
  out.appendChild(el("span", { class: "muted-text", text: "Matching..." }));

  if (appState.demoMode) {
    clearNode(out);
    const localHex = rgbToHex(parseColorToRgb(color));
    if (localHex) {
      out.appendChild(makeSwatch(localHex, localHex));
    }
    out.appendChild(
      el("span", {
        class: "muted-text",
        text: 'Delta-E token matching runs locally via "tokenlock studio --dir .".',
      })
    );
    return;
  }

  try {
    const res = await apiRequest("/api/nearest-token", {
      method: "POST",
      body: JSON.stringify({ color, ...(theme ? { theme } : {}) }),
    });
    clearNode(out);
    if (!res || !res.token) {
      out.appendChild(el("span", { class: "muted-text", text: "No matching token found." }));
      return;
    }
    const tokenName = typeof res.token === "string" ? res.token : res.token.name;
    const tokenHex = res.hex || (typeof res.token === "object" ? res.token.resolvedValue || res.token.value : "");
    const deltaE = typeof res.deltaE === "number" ? res.deltaE.toFixed(2) : "—";
    out.appendChild(makeSwatch(tokenHex || color, tokenName));
    out.appendChild(el("span", { class: "muted-text", text: tokenHex }));
    out.appendChild(el("span", { class: "rule-tag mono", text: res.exact ? "EXACT" : `ΔE ${deltaE}` }));
    out.appendChild(
      el("button", {
        type: "button",
        class: "btn btn-xs",
        text: "Copy",
        onClick: () => copyText(`var(${tokenName})`, `Copied var(${tokenName})`),
      })
    );
  } catch (err) {
    clearNode(out);
    out.appendChild(el("span", { class: "sev-text mono", "data-sev": "error", text: `Error: ${err.message}` }));
  }
}

// --- Patterns & Blueprints ---

function getEffectiveRegistryStatus() {
  return appState.patternsRegistryStatus || appState.data?.registryStatus || null;
}

function renderPatternsControls() {
  const chipWrap = $("patterns-category-chips");
  const themeSelect = $("patterns-theme-select");
  const modeBadge = $("patterns-registry-mode");
  const liveBtn = $("patterns-live-btn");
  if (!chipWrap || !themeSelect || !modeBadge || !liveBtn) return;

  clearNode(chipWrap);
  for (const cat of PATTERN_CATEGORIES) {
    const isActive = appState.patternsCategory === cat;
    chipWrap.appendChild(
      el("button", {
        type: "button",
        class: `chip mono${isActive ? " is-active" : ""}`,
        "aria-pressed": String(isActive),
        text: cat === "all" ? "all" : cat,
        onClick: () => {
          appState.patternsCategory = cat;
          renderPatternsControls();
          loadPatterns({ live: false });
        },
      })
    );
  }

  const themes = appState.data?.scan?.themes || [];
  const prevTheme = appState.patternsTheme;
  clearNode(themeSelect);
  themeSelect.appendChild(el("option", { value: "", text: "Default theme" }));
  for (const t of themes) {
    themeSelect.appendChild(el("option", { value: t, text: t }));
  }
  themeSelect.value = themes.includes(prevTheme) ? prevTheme : "";

  const status = getEffectiveRegistryStatus();
  const isOfflineMode = !status || status.offline !== false;
  if (appState.offline) {
    modeBadge.textContent = "API OFFLINE";
    modeBadge.dataset.tone = "warn";
    liveBtn.disabled = true;
    liveBtn.title = "Studio API is unreachable. Start tokenlock studio to query registries.";
  } else if (isOfflineMode) {
    modeBadge.textContent = "OFFLINE CATALOG";
    modeBadge.dataset.tone = "muted";
    liveBtn.disabled = true;
    liveBtn.title = "Live lookup disabled (registry.offline is true). Enable online mode in tokenlock.config.json.";
  } else if (appState.patternsLookup?.liveUsed) {
    modeBadge.textContent = "LIVE ACTIVE";
    modeBadge.dataset.tone = "ok";
    liveBtn.disabled = appState.patternsLoading;
    liveBtn.title = "Query shadcn and 21st.dev live registries";
  } else {
    modeBadge.textContent = status.configured ? "LIVE READY (KEY)" : "LIVE READY";
    modeBadge.dataset.tone = "accent";
    liveBtn.disabled = appState.patternsLoading;
    liveBtn.title = "Query open component registries live";
  }
}

function renderPatternsRegistries() {
  const list = $("patterns-registry-list");
  const countMeta = $("registries-count-meta");
  const jsonCode = $("patterns-components-json-code");
  const toggleBtn = $("patterns-toggle-components-json");
  const jsonWrap = $("patterns-components-json-wrap");
  if (!list || !countMeta || !jsonCode || !toggleBtn || !jsonWrap) return;

  clearNode(list);
  const registries = appState.patternsRegistries || [];
  countMeta.textContent = registries.length ? `${registries.length} verified ecosystems` : "Verified ecosystems";

  if (registries.length === 0) {
    list.appendChild(
      el("div", {
        class: "empty-state-inline",
        text: appState.offline
          ? "Connect to TokenLock Studio to inspect verified open registries."
          : "No registries loaded yet.",
      })
    );
  } else {
    for (const reg of registries) {
      const safeUrl = safeHttpUrl(reg.url);
      const copyCmd = reg.mcpInitCommand || reg.cliDiscoveryCommand || "";
      const copyLabel = reg.mcpInitCommand ? "Copy MCP" : "Copy CLI";

      list.appendChild(
        el("article", { class: "registry-item" }, [
          el("div", { class: "registry-item-head" }, [
            safeUrl
              ? el("a", {
                  class: "registry-name",
                  href: safeUrl,
                  target: "_blank",
                  rel: "noopener noreferrer",
                  text: reg.name,
                })
              : el("span", { class: "registry-name", text: reg.name }),
            el("span", { class: "rule-tag mono", text: reg.namespace || reg.id }),
          ]),
          el("p", { class: "registry-note", text: reg.note || "" }),
          copyCmd
            ? el("div", { class: "registry-cmd-row" }, [
                el("code", { class: "registry-cmd mono", text: copyCmd, title: copyCmd }),
                el("button", {
                  type: "button",
                  class: "btn btn-xs",
                  text: copyLabel,
                  onClick: () => copyText(copyCmd, `Copied ${reg.name} command`),
                }),
              ])
            : null,
        ])
      );
    }
  }

  const cjText = appState.patternsComponentsJson ? stringifyExport(appState.patternsComponentsJson) : "";
  jsonCode.textContent = cjText || "// components.json snippet unavailable";
  toggleBtn.setAttribute("aria-expanded", String(appState.patternsComponentsJsonOpen));
  jsonWrap.hidden = !appState.patternsComponentsJsonOpen;
  $("patterns-copy-components-json").disabled = !cjText;
}

function renderPatternsLiveMatches() {
  const pane = $("patterns-live-matches-pane");
  const list = $("patterns-live-matches-list");
  const meta = $("patterns-live-meta");
  if (!pane || !list || !meta) return;

  const lookup = appState.patternsLookup;
  const externalMatches = Array.isArray(lookup?.matches)
    ? lookup.matches.filter((m) => m.source !== "catalog")
    : [];
  const errors = Array.isArray(lookup?.errors) ? lookup.errors : [];

  if (!lookup || (!lookup.liveUsed && externalMatches.length === 0 && errors.length === 0)) {
    pane.hidden = true;
    return;
  }

  pane.hidden = false;
  clearNode(list);
  meta.textContent = `${externalMatches.length} external ${externalMatches.length === 1 ? "match" : "matches"}`;

  for (const errMsg of errors) {
    list.appendChild(
      el("div", { class: "live-match-row live-match-error" }, [
        el("span", { class: "sev-text mono", "data-sev": "warn", text: "NOTICE" }),
        el("span", { class: "diag-message", text: errMsg }),
      ])
    );
  }

  if (externalMatches.length === 0 && errors.length === 0) {
    list.appendChild(
      el("div", {
        class: "empty-state-inline mono",
        text: "Live lookup completed with 0 additional external registry matches.",
      })
    );
    return;
  }

  for (const m of externalMatches) {
    const safeUrl = safeHttpUrl(m.url);
    list.appendChild(
      el("div", { class: "live-match-row" }, [
        el("div", { class: "live-match-info" }, [
          el("div", { class: "live-match-title-row" }, [
            el("span", { class: "rule-tag mono", text: m.source }),
            el("span", { class: "live-match-name", text: m.name }),
            m.namespace ? el("span", { class: "mono muted-text", text: m.namespace }) : null,
          ]),
          m.description ? el("span", { class: "live-match-desc", text: m.description }) : null,
        ]),
        el("div", { class: "live-match-actions" }, [
          m.installCommand
            ? el("button", {
                type: "button",
                class: "btn btn-xs",
                text: "Copy CLI",
                onClick: () => copyText(m.installCommand, `Copied CLI for ${m.name}`),
              })
            : null,
          safeUrl
            ? el("a", {
                class: "btn btn-xs",
                href: safeUrl,
                target: "_blank",
                rel: "noopener noreferrer",
                text: "Open",
              })
            : null,
        ]),
      ])
    );
  }
}

function renderPatternsGrid() {
  const grid = $("patterns-grid");
  const countMeta = $("patterns-count-meta");
  if (!grid || !countMeta) return;

  clearNode(grid);
  renderPatternsLiveMatches();

  if (appState.patternsLoading && !appState.patternsLoaded) {
    countMeta.textContent = "Loading...";
    grid.appendChild(el("div", { class: "empty-state-inline", text: "Loading token-adapted blueprints..." }));
    return;
  }

  const patterns = appState.patternsData || [];
  countMeta.textContent = `${patterns.length} ${patterns.length === 1 ? "blueprint" : "blueprints"}`;
  $("badge-patterns").textContent = appState.patternsLoaded ? String(patterns.length) : "—";

  if (appState.offline && patterns.length === 0) {
    grid.appendChild(
      el("div", {
        class: "empty-state-inline",
        text: "Studio API unreachable. Start tokenlock studio to browse component blueprints.",
      })
    );
    return;
  }

  if (patterns.length === 0) {
    grid.appendChild(
      el("div", {
        class: "empty-state-inline",
        text: "No component blueprints match the current search or category.",
      })
    );
    return;
  }

  for (const p of patterns) {
    const resolved = Array.isArray(p.resolvedTokens) ? p.resolvedTokens : [];
    const matchedCount = resolved.filter((t) => t.matched).length;
    const totalCount = resolved.length;
    const ratioTone =
      totalCount === 0
        ? "muted"
        : matchedCount === totalCount
          ? "ok"
          : matchedCount > 0
            ? "warn"
            : "danger";
    const warnings = Array.isArray(p.contrastWarnings) ? p.contrastWarnings : [];
    const catalogMeta = appState.patternsCatalogMap.get(p.patternId);
    const summaryText =
      catalogMeta?.description ||
      catalogMeta?.useWhen ||
      `${totalCount} semantic token bindings across ${Array.isArray(p.states) ? p.states.length : 0} UI states.`;
    const firstCli = Array.isArray(p.registryRefs)
      ? p.registryRefs.find((r) => r && r.installCommand)?.installCommand || ""
      : "";

    grid.appendChild(
      el("article", { class: "pattern-card" }, [
        el("div", { class: "pattern-card-head" }, [
          el("div", { class: "pattern-card-title-wrap" }, [
            el("h3", { class: "pattern-card-name", text: p.name }),
            el("span", { class: "rule-tag mono", text: p.category }),
          ]),
          el("div", { class: "pattern-card-badges" }, [
            el("span", {
              class: "status-tag mono",
              "data-tone": ratioTone,
              text: `${matchedCount}/${totalCount} tokens`,
            }),
            warnings.length > 0
              ? el("span", {
                  class: "status-tag mono",
                  "data-tone": "danger",
                  text: `${warnings.length} AA`,
                  title: `${warnings.length} contrast warning(s)`,
                })
              : null,
          ]),
        ]),
        el("p", { class: "pattern-card-summary", text: summaryText }),
        Array.isArray(p.states) && p.states.length > 0
          ? el(
              "div",
              { class: "pattern-state-chips", "aria-label": "State coverage" },
              p.states.map((st) => el("span", { class: "state-chip mono", text: st }))
            )
          : null,
        el("div", { class: "pattern-card-actions" }, [
          el("button", {
            type: "button",
            class: "btn btn-sm btn-primary",
            text: "Blueprint",
            onClick: () => openBlueprintModal(p),
          }),
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Copy TSX",
            onClick: () => copyText(p.code, `Copied ${p.name} TSX`),
          }),
          el("button", {
            type: "button",
            class: "btn btn-sm",
            text: "Copy CLI",
            disabled: !firstCli,
            title: firstCli || "No CLI install command listed",
            onClick: () => copyText(firstCli, `Copied ${p.name} CLI command`),
          }),
        ]),
      ])
    );
  }
}

async function loadPatterns({ live = false, silent = false } = {}) {
  appState.patternsLoading = true;
  if (!silent) {
    renderPatternsControls();
    if (!appState.patternsLoaded) renderPatternsGrid();
  }

  const params = new URLSearchParams();
  if (appState.patternsQuery.trim()) params.set("q", appState.patternsQuery.trim());
  if (appState.patternsCategory && appState.patternsCategory !== "all") {
    params.set("category", appState.patternsCategory);
  }
  if (appState.patternsTheme) params.set("theme", appState.patternsTheme);
  params.set("live", live ? "1" : "0");

  try {
    let res;
    if (appState.demoMode) {
      const demoRes = await fetch("/demo-patterns.json", { cache: "no-cache" });
      if (!demoRes.ok) throw new Error(`HTTP ${demoRes.status}`);
      const payload = await demoRes.json();
      const q = appState.patternsQuery.trim().toLowerCase();
      const cat = appState.patternsCategory;
      const all = Array.isArray(payload?.patterns) ? payload.patterns : [];
      const filtered = all.filter((p) => {
        if (cat && cat !== "all" && p.category !== cat) return false;
        if (q) {
          const hay = `${p.name || ""} ${p.patternId || ""} ${p.description || ""} ${(p.tags || []).join(" ")}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
      res = { ...payload, patterns: filtered };
    } else {
      res = await apiRequest(`/api/patterns?${params.toString()}`, { method: "GET" });
    }
    appState.patternsData = Array.isArray(res?.patterns) ? res.patterns : [];
    appState.patternsRegistries = Array.isArray(res?.registries) ? res.registries : [];
    appState.patternsComponentsJson = res?.componentsJson || null;
    if (res?.registryStatus) appState.patternsRegistryStatus = res.registryStatus;
    appState.patternsLookup = res?.lookup || null;

    const catalogList = Array.isArray(res?.lookup?.patterns) ? res.lookup.patterns : [];
    if (catalogList.length > 0) {
      for (const cp of catalogList) {
        if (cp && cp.id) appState.patternsCatalogMap.set(cp.id, cp);
      }
    }

    appState.patternsLoaded = true;
    renderChrome();
    renderPatternsControls();
    renderPatternsRegistries();
    renderPatternsGrid();

    if (live && !silent) {
      const extCount = (appState.patternsLookup?.matches || []).filter((m) => m.source !== "catalog").length;
      showToast(`Live lookup done (${extCount} external matches)`);
    }
  } catch (err) {
    if (!silent) showToast(`Patterns load failed: ${err.message}`);
    renderPatternsControls();
    renderPatternsRegistries();
    renderPatternsGrid();
  } finally {
    appState.patternsLoading = false;
    renderPatternsControls();
  }
}

function renderBlueprintModal(pattern) {
  const body = $("blueprint-modal-body");
  if (!body) return;
  clearNode(body);

  appState.activeBlueprint = pattern;
  $("blueprint-modal-title").textContent = pattern.name || pattern.patternId;
  $("blueprint-modal-category").textContent = pattern.category || "ui";
  $("blueprint-modal-theme").textContent = pattern.theme || "default";
  $("blueprint-modal-copy-tsx").disabled = !pattern.code;
  $("blueprint-modal-send-sandbox").disabled = !pattern.code;

  const catalogMeta = appState.patternsCatalogMap.get(pattern.patternId);

  if (catalogMeta?.description || catalogMeta?.useWhen || catalogMeta?.avoidWhen) {
    body.appendChild(
      el("div", { class: "blueprint-summary-block" }, [
        catalogMeta.description ? el("p", { class: "blueprint-desc", text: catalogMeta.description }) : null,
        catalogMeta.useWhen || catalogMeta.avoidWhen
          ? el("div", { class: "blueprint-guidance-grid" }, [
              catalogMeta.useWhen
                ? el("div", { class: "blueprint-guidance-cell" }, [
                    el("span", { class: "kpi-label", text: "Use when" }),
                    el("p", { text: catalogMeta.useWhen }),
                  ])
                : null,
              catalogMeta.avoidWhen
                ? el("div", { class: "blueprint-guidance-cell" }, [
                    el("span", { class: "kpi-label", text: "Avoid when" }),
                    el("p", { text: catalogMeta.avoidWhen }),
                  ])
                : null,
            ])
          : null,
      ])
    );
  }

  // Contrast warnings
  const warnings = Array.isArray(pattern.contrastWarnings) ? pattern.contrastWarnings : [];
  if (warnings.length > 0) {
    body.appendChild(
      el("section", { class: "blueprint-section blueprint-warning-box", role: "alert" }, [
        el("h3", { class: "blueprint-section-title", text: `Contrast warnings (${warnings.length})` }),
        el(
          "div",
          { class: "blueprint-warnings-list" },
          warnings.map((w) =>
            el("div", { class: "blueprint-warning-row" }, [
              el("div", { class: "diag-diff" }, [
                makeSwatch(w.fgValue || w.fgToken, w.fgToken),
                el("span", { class: "diag-arrow mono", text: "on" }),
                makeSwatch(w.bgValue || w.bgToken, w.bgToken),
              ]),
              el("div", { class: "blueprint-warning-meta mono" }, [
                el("span", {
                  class: "pass-tag is-fail",
                  text: typeof w.ratio === "number" ? `${w.ratio.toFixed(2)}:1 FAIL` : "AA FAIL",
                }),
                w.suggestedFg
                  ? el("span", { class: "muted-text", text: `Suggested FG: ${w.suggestedFg}` })
                  : null,
              ]),
            ])
          )
        ),
      ])
    );
  }

  // CLI scaffold command
  const scaffoldId = pattern.patternId || pattern.id || "";
  if (scaffoldId) {
    const addCmd = `tokenlock add ${scaffoldId} --dir .`;
    body.appendChild(
      el("section", { class: "blueprint-section" }, [
        el("h3", { class: "blueprint-section-title", text: "CLI scaffold" }),
        el("div", { class: "blueprint-ref-item" }, [
          el("div", { class: "blueprint-ref-top" }, [
            el("div", { class: "diag-left" }, [
              el("span", { class: "rule-tag mono", text: "CLI" }),
              el("span", { class: "blueprint-ref-name", text: `Scaffold ${scaffoldId} into src/components/` }),
            ]),
            el("button", {
              type: "button",
              class: "btn btn-xs",
              text: "Copy Add Cmd",
              onClick: () => copyText(addCmd, `Copied "${addCmd}"`),
            }),
          ]),
          el("code", { class: "registry-cmd mono", text: addCmd }),
        ]),
      ])
    );
  }

  // Token bindings table
  const resolved = Array.isArray(pattern.resolvedTokens) ? pattern.resolvedTokens : [];
  body.appendChild(
    el("section", { class: "blueprint-section" }, [
      el("div", { class: "blueprint-section-head" }, [
        el("h3", { class: "blueprint-section-title", text: "Token bindings" }),
        el("span", {
          class: "pane-meta mono",
          text: `${resolved.filter((t) => t.matched).length}/${resolved.length} matched`,
        }),
      ]),
      el("div", { class: "table-wrap modal-table-wrap" }, [
        el("table", { class: "data-table data-table-dense table-cards" }, [
          el("thead", {}, [
            el("tr", {}, [
              el("th", { scope: "col", text: "Slot" }),
              el("th", { scope: "col", text: "Resolved CSS var" }),
              el("th", { scope: "col", text: "Value" }),
              el("th", { scope: "col", text: "Theme / Utility" }),
              el("th", { scope: "col", text: "Status" }),
            ]),
          ]),
          el(
            "tbody",
            {},
            resolved.length
              ? resolved.map((t) => {
                  const valText = t.resolvedValue || t.value || "";
                  const extraText = [t.theme, t.utility].filter(Boolean).join(" · ") || "—";
                  return el("tr", {}, [
                    el("td", { "data-label": "Slot" }, el("code", { class: "mono", text: t.slot })),
                    el("td", { "data-label": "CSS var" }, el("code", { class: "mono", text: t.cssVar })),
                    el(
                      "td",
                      { "data-label": "Value" },
                      valText ? makeSwatch(valText, valText) : el("span", { class: "muted-text", text: "fallback" })
                    ),
                    el("td", { class: "mono muted-text", "data-label": "Theme / Utility", text: extraText }),
                    el("td", { "data-label": "Status" }, [
                      el("span", {
                        class: "status-tag mono",
                        "data-tone": t.matched ? "ok" : "warn",
                        text: t.matched ? "MATCHED" : "FALLBACK",
                      }),
                    ]),
                  ]);
                })
              : el("tr", {}, el("td", { colspan: 5, class: "empty-cell", text: "No token bindings declared." }))
          ),
        ]),
      ]),
    ])
  );

  // Adapted TSX code viewer
  body.appendChild(
    el("section", { class: "blueprint-section" }, [
      el("div", { class: "blueprint-section-head" }, [
        el("h3", { class: "blueprint-section-title", text: "Adapted TSX" }),
        el("div", { class: "toolbar-controls" }, [
          el("button", {
            type: "button",
            class: "btn btn-xs",
            text: "Copy TSX",
            onClick: () => copyText(pattern.code, `Copied ${pattern.name} TSX`),
          }),
          el("button", {
            type: "button",
            class: "btn btn-xs btn-primary",
            text: "Send to Sandbox",
            onClick: () => sendBlueprintToSandbox(pattern),
          }),
        ]),
      ]),
      el("pre", { class: "blueprint-code mono" }, el("code", { text: pattern.code || "" })),
    ])
  );

  // Accessibility & State coverage
  const a11yNotes = Array.isArray(pattern.accessibilityNotes) ? pattern.accessibilityNotes : [];
  const states = Array.isArray(pattern.states) ? pattern.states : [];
  body.appendChild(
    el("div", { class: "blueprint-meta-grid" }, [
      el("section", { class: "blueprint-section" }, [
        el("h3", { class: "blueprint-section-title", text: "Accessibility checklist" }),
        a11yNotes.length > 0
          ? el(
              "ul",
              { class: "blueprint-checklist" },
              a11yNotes.map((note) => el("li", { text: note }))
            )
          : el("p", { class: "muted-text", text: "No accessibility notes listed." }),
      ]),
      el("section", { class: "blueprint-section" }, [
        el("h3", { class: "blueprint-section-title", text: "State coverage" }),
        states.length > 0
          ? el(
              "div",
              { class: "pattern-state-chips" },
              states.map((st) => el("span", { class: "state-chip mono", text: st }))
            )
          : el("p", { class: "muted-text", text: "No state coverage listed." }),
      ]),
    ])
  );

  // Registry install commands
  const refs = Array.isArray(pattern.registryRefs) ? pattern.registryRefs : [];
  if (refs.length > 0) {
    body.appendChild(
      el("section", { class: "blueprint-section" }, [
        el("h3", { class: "blueprint-section-title", text: "Registry install commands" }),
        el(
          "div",
          { class: "blueprint-refs-list" },
          refs.map((ref) => {
            const safeUrl = safeHttpUrl(ref.url);
            return el("div", { class: "blueprint-ref-item" }, [
              el("div", { class: "blueprint-ref-top" }, [
                el("div", { class: "diag-left" }, [
                  el("span", { class: "rule-tag mono", text: ref.ecosystem }),
                  el("span", { class: "blueprint-ref-name", text: ref.name }),
                ]),
                el("div", { class: "toolbar-controls" }, [
                  ref.installCommand
                    ? el("button", {
                        type: "button",
                        class: "btn btn-xs",
                        text: "Copy CLI",
                        onClick: () => copyText(ref.installCommand, `Copied ${ref.ecosystem} install command`),
                      })
                    : null,
                  safeUrl
                    ? el("a", {
                        class: "btn btn-xs",
                        href: safeUrl,
                        target: "_blank",
                        rel: "noopener noreferrer",
                        text: "Docs",
                      })
                    : null,
                ]),
              ]),
              ref.installCommand ? el("code", { class: "registry-cmd mono", text: ref.installCommand }) : null,
              ref.note ? el("span", { class: "blueprint-ref-note", text: ref.note }) : null,
            ]);
          })
        ),
      ])
    );
  }
}

async function openBlueprintModal(patternOrId) {
  const modal = $("blueprint-modal");
  const body = $("blueprint-modal-body");
  if (!modal || !body) return;

  if (typeof modal.showModal === "function" && !modal.open) {
    modal.showModal();
  } else if (!modal.open) {
    modal.setAttribute("open", "");
  }

  if (patternOrId && typeof patternOrId === "object") {
    renderBlueprintModal(patternOrId);
    return;
  }

  const patternId = String(patternOrId || "").trim();
  if (!patternId) return;

  clearNode(body);
  $("blueprint-modal-title").textContent = patternId;
  $("blueprint-modal-copy-tsx").disabled = true;
  $("blueprint-modal-send-sandbox").disabled = true;
  body.appendChild(el("div", { class: "empty-state-inline", text: "Loading blueprint..." }));

  try {
    let pattern;
    if (appState.demoMode) {
      if (!appState.patternsLoaded) await loadPatterns({ live: false, silent: true });
      pattern = appState.patternsData.find((p) => (p.patternId || p.id) === patternId) || null;
    } else {
      const query = appState.patternsTheme ? `?theme=${encodeURIComponent(appState.patternsTheme)}` : "";
      pattern = await apiRequest(`/api/patterns/${encodeURIComponent(patternId)}${query}`, {
        method: "GET",
      });
    }
    if (!pattern || !pattern.patternId) throw new Error("Blueprint not found");
    renderBlueprintModal(pattern);
  } catch (err) {
    clearNode(body);
    body.appendChild(
      el("div", { class: "diag-item diag-item-error", role: "alert" }, [
        el("div", { class: "diag-message", text: `Failed to load blueprint "${patternId}": ${err.message}` }),
      ])
    );
  }
}

function closeBlueprintModal() {
  const modal = $("blueprint-modal");
  if (!modal) return;
  if (typeof modal.close === "function" && modal.open) modal.close();
  else modal.removeAttribute("open");
}

function sendBlueprintToSandbox(pattern) {
  if (!pattern || !pattern.code) return;
  const editor = $("sandbox-editor");
  const filename = $("sandbox-filename");
  filename.value = toPascalFilename(pattern.name, pattern.patternId);
  editor.value = pattern.code;
  appState.sandboxInitialized = true;
  closeBlueprintModal();
  setView("sandbox");
  syncGutter();
  runSandboxValidation();
  showToast(`Loaded ${filename.value} in Sandbox`);
}

// --- Exports ---

function getActiveExportPayload() {
  const key = appState.activeExport;
  const data = appState.data;
  if (key === "mcpConfig" && data?.mcpConfigRaw && typeof data.mcpConfigRaw === "object") {
    const client = appState.activeMcpClient;
    const clientMeta = MCP_CLIENT_META[client] || MCP_CLIENT_META.cursor;
    const rawVal = data.mcpConfigRaw[client];
    return {
      content: stringifyExport(rawVal),
      filename: clientMeta.filename,
      mime: clientMeta.mime,
      note: clientMeta.note,
      showClientSwitcher: true,
    };
  }
  const meta = EXPORT_META[key] || EXPORT_META.designMd;
  return {
    content: data ? data[key] || "" : "",
    filename: meta.filename,
    mime: meta.mime,
    note: meta.note,
    showClientSwitcher: false,
  };
}

function renderExports() {
  const key = appState.activeExport;
  const payload = getActiveExportPayload();

  const exportPanel = $("export-panel");
  document.querySelectorAll(".export-tab").forEach((btn) => {
    const active = btn.dataset.export === key;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
    btn.tabIndex = active ? 0 : -1;
    if (active && exportPanel && btn.id) {
      exportPanel.setAttribute("aria-labelledby", btn.id);
    }
  });

  const switcher = $("mcp-client-switcher");
  switcher.hidden = !payload.showClientSwitcher;
  if (payload.showClientSwitcher) {
    switcher.querySelectorAll(".seg-btn").forEach((btn) => {
      const isActive = btn.dataset.client === appState.activeMcpClient;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  }

  $("export-filename").textContent = payload.filename;
  const lines = payload.content ? payload.content.split("\n").length : 0;
  const bytes = new Blob([payload.content]).size;
  $("export-lines").textContent = `${lines} ${lines === 1 ? "line" : "lines"}`;
  $("export-bytes").textContent = bytes >= 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;

  const note = $("export-note");
  clearNode(note);
  if (payload.note) {
    if (Array.isArray(payload.note)) {
      for (const part of payload.note) {
        note.appendChild(
          typeof part === "string"
            ? document.createTextNode(part)
            : el("code", { text: part.code })
        );
      }
    } else {
      note.textContent = payload.note;
    }
    note.hidden = false;
  } else {
    note.hidden = true;
  }

  $("export-code").textContent =
    payload.content || (appState.offline ? "// Connect to tokenlock studio to generate exports." : "// Empty export.");
  $("export-copy-btn").disabled = !payload.content;
  $("export-download-btn").disabled = !payload.content;
}

function downloadActiveExport() {
  const payload = getActiveExportPayload();
  if (!payload.content) return;
  const blob = new Blob([payload.content], { type: payload.mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = payload.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Downloaded ${payload.filename}`);
}

// --- Lock & Safe Fix Actions ---

async function handleLockSnapshot() {
  if (appState.demoMode) {
    showToast('Read-only demo. Run "tokenlock studio --dir ." locally to lock.');
    return;
  }
  try {
    const res = await apiRequest("/api/lock", {
      method: "POST",
      body: JSON.stringify({}),
    });
    if (res && (res.scan || res.state)) {
      appState.data = normalizeState(res.state || res);
      appState.lastFetchedAt = new Date();
      renderAll();
    } else {
      await loadState({ silent: true });
    }
    showToast("Snapshot locked (tokens.lock.json & DESIGN.md)");
  } catch (err) {
    showToast(`Lock failed: ${err.message}`);
  }
}

async function openFixPreviewModal() {
  if (appState.demoMode) {
    showToast('Read-only demo. Run "tokenlock studio --dir ." locally to preview fixes.');
    return;
  }
  const modal = $("fix-modal");
  const summary = $("fix-modal-summary");
  const tbody = $("fix-modal-tbody");
  const applyBtn = $("fix-modal-apply");

  clearNode(tbody);
  summary.textContent = "Running dry-run preview...";
  applyBtn.disabled = true;
  applyBtn.textContent = "Apply Safe Fixes";
  appState.pendingFixCount = 0;

  if (typeof modal.showModal === "function") {
    modal.showModal();
  } else {
    modal.setAttribute("open", "");
  }

  try {
    const res = await apiRequest("/api/fix", {
      method: "POST",
      body: JSON.stringify({ dryRun: true }),
    });
    const changes = Array.isArray(res?.changes) ? res.changes : [];
    const filesModified =
      typeof res?.filesModified === "number" ? res.filesModified : new Set(changes.map((c) => c.file)).size;
    const replacements = typeof res?.replacements === "number" ? res.replacements : changes.length;

    appState.pendingFixCount = replacements;
    summary.textContent =
      replacements === 0
        ? "No safe auto-fixes available."
        : `${replacements} replacement${replacements === 1 ? "" : "s"} across ${filesModified} file${filesModified === 1 ? "" : "s"}. Review before writing to disk.`;

    applyBtn.disabled = replacements === 0;
    applyBtn.textContent = replacements > 0 ? `Apply ${replacements} Fix${replacements === 1 ? "" : "es"}` : "Apply Safe Fixes";

    if (changes.length === 0) {
      tbody.appendChild(el("tr", {}, el("td", { colspan: 4, class: "empty-cell", text: "0 changes proposed." })));
    } else {
      for (const c of changes) {
        tbody.appendChild(
          el("tr", {}, [
            el("td", { class: "mono cell-file", "data-label": "File:Line", text: `${c.file}:${c.line}` }),
            el("td", { "data-label": "Rule" }, el("span", { class: "rule-tag mono", text: c.rule || "raw-color" })),
            el("td", { "data-label": "From" }, makeSwatch(c.from, c.from)),
            el("td", { "data-label": "To" }, makeSwatch(resolveColorInput(c.to) || c.to, c.to)),
          ])
        );
      }
    }
  } catch (err) {
    summary.textContent = `Dry-run failed: ${err.message}`;
  }
}

async function applyConfirmedFixes() {
  if (appState.demoMode) {
    showToast('Read-only demo. Run "tokenlock studio --dir ." locally to apply fixes.');
    return;
  }
  const applyBtn = $("fix-modal-apply");
  applyBtn.disabled = true;
  applyBtn.textContent = "Applying...";

  try {
    const res = await apiRequest("/api/fix", {
      method: "POST",
      body: JSON.stringify({ dryRun: false }),
    });
    const count = typeof res?.replacements === "number" ? res.replacements : appState.pendingFixCount;
    const files = typeof res?.filesModified === "number" ? res.filesModified : 0;
    if (res?.state) {
      appState.data = normalizeState(res.state);
      appState.lastFetchedAt = new Date();
      renderAll();
    } else {
      await loadState({ silent: true });
    }
    closeFixModal();
    showToast(`Applied ${count} fixes across ${files} files`);
  } catch (err) {
    showToast(`Fix failed: ${err.message}`);
    applyBtn.disabled = false;
    applyBtn.textContent = "Retry Apply";
  }
}

function closeFixModal() {
  const modal = $("fix-modal");
  if (typeof modal.close === "function" && modal.open) modal.close();
  else modal.removeAttribute("open");
}

// --- Routing & Theme ---

function setView(viewKey, { updateHash = true, scrollToId = null } = {}) {
  const key = VIEWS[viewKey] ? viewKey : "overview";
  appState.activeView = key;

  document.querySelectorAll(".nav-item").forEach((btn) => {
    const isActive = btn.dataset.view === key;
    btn.setAttribute("aria-selected", String(isActive));
    btn.tabIndex = isActive ? 0 : -1;
  });

  document.querySelectorAll(".bnav-item").forEach((btn) => {
    const isActive = btn.dataset.view === key;
    if (isActive) {
      btn.setAttribute("aria-current", "page");
    } else {
      btn.removeAttribute("aria-current");
    }
  });

  document.querySelectorAll(".view-panel").forEach((panel) => {
    panel.hidden = panel.id !== `view-${key}`;
  });

  $("view-title").textContent = VIEWS[key].title;
  $("view-subtitle").textContent = VIEWS[key].subtitle;

  if (updateHash && window.location.hash !== `#${key}`) {
    history.replaceState(null, "", `#${key}`);
  }

  if (key === "drift") renderDrift();
  if (key === "tokens") renderTokensAndDiff();
  if (key === "contrast") runContrastCheck();
  if (key === "sandbox") {
    syncGutter();
    if (!appState.sandboxInitialized && appState.data && !appState.offline) {
      appState.sandboxInitialized = true;
      runSandboxValidation();
    }
  }
  if (key === "patterns") {
    renderPatternsControls();
    if (!appState.patternsLoaded && !appState.patternsLoading && !appState.offline) {
      loadPatterns({ live: false });
    }
  }
  if (key === "exports") renderExports();

  if (scrollToId) {
    window.setTimeout(() => {
      const target = $(scrollToId);
      if (target) target.scrollIntoView({ behavior: getScrollBehavior(), block: "start" });
    }, 50);
  } else {
    window.scrollTo(0, 0);
    const mainEl = $("main-content");
    if (mainEl) mainEl.scrollTop = 0;
  }
}

function readTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  return "light";
}

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  const btn = $("theme-toggle-btn");
  btn.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore
  }
}

// --- Event Wiring ---

function bindEvents() {
  // Desktop sidebar & mobile bottom navigation
  const wireTabGroup = (selector) => {
    const buttons = Array.from(document.querySelectorAll(selector));
    buttons.forEach((btn, idx) => {
      btn.addEventListener("click", () => setView(btn.dataset.view));
      btn.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === "ArrowRight") {
          e.preventDefault();
          const next = buttons[(idx + 1) % buttons.length];
          next.focus();
          setView(next.dataset.view);
        } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
          e.preventDefault();
          const prev = buttons[(idx - 1 + buttons.length) % buttons.length];
          prev.focus();
          setView(prev.dataset.view);
        }
      });
    });
  };
  wireTabGroup(".nav-item");
  wireTabGroup(".bnav-item");

  window.addEventListener("hashchange", () => {
    const hash = window.location.hash.replace(/^#/, "");
    if (VIEWS[hash]) setView(hash, { updateHash: false });
  });

  // Escape closes modals
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeFixModal();
      closeBlueprintModal();
    }
  });

  // Theme & Top bar
  $("theme-toggle-btn").addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });

  $("topbar-hash-btn").addEventListener("click", () => {
    const full = appState.data?.scan?.hash;
    if (full) copyText(full, `Copied SHA-256 ${shortHash(full)}`);
  });

  $("topbar-rescan-btn").addEventListener("click", () => loadState());
  $("offline-retry-btn").addEventListener("click", () => loadState());

  // Overview actions
  $("overview-lock-btn").addEventListener("click", handleLockSnapshot);
  $("overview-preview-fix-btn").addEventListener("click", openFixPreviewModal);
  $("overview-rescan-btn").addEventListener("click", () => loadState());
  $("overview-goto-diff-btn").addEventListener("click", () => setView("tokens", { scrollToId: "heading-lockfile-diff" }));

  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = $(btn.dataset.copyTarget);
      if (target && target.textContent && target.textContent !== "—" && target.textContent !== "not locked") {
        copyText(target.textContent.trim(), "Copied SHA-256");
      }
    });
  });

  // Drift controls
  $("drift-severity-filter").addEventListener("change", (e) => {
    appState.driftSeverity = e.target.value;
    renderDrift();
  });
  $("drift-search-input").addEventListener("input", (e) => {
    appState.driftSearch = e.target.value;
    renderDrift();
  });
  $("drift-clear-filters-btn").addEventListener("click", () => {
    appState.driftRule = "all";
    appState.driftSeverity = "all";
    appState.driftSearch = "";
    $("drift-severity-filter").value = "all";
    $("drift-search-input").value = "";
    renderDrift();
  });
  $("drift-apply-fixes-btn").addEventListener("click", openFixPreviewModal);

  // Tokens controls
  $("tokens-search-input").addEventListener("input", (e) => {
    appState.tokenSearch = e.target.value;
    renderTokensAndDiff();
  });
  $("tokens-mode-split").addEventListener("click", () => {
    appState.tokenMode = "split";
    $("tokens-mode-split").classList.add("is-active");
    $("tokens-mode-split").setAttribute("aria-pressed", "true");
    $("tokens-mode-table").classList.remove("is-active");
    $("tokens-mode-table").setAttribute("aria-pressed", "false");
    renderTokensAndDiff();
  });
  $("tokens-mode-table").addEventListener("click", () => {
    appState.tokenMode = "table";
    $("tokens-mode-table").classList.add("is-active");
    $("tokens-mode-table").setAttribute("aria-pressed", "true");
    $("tokens-mode-split").classList.remove("is-active");
    $("tokens-mode-split").setAttribute("aria-pressed", "false");
    renderTokensAndDiff();
  });
  $("diff-lock-now-btn").addEventListener("click", handleLockSnapshot);

  // Contrast controls
  const scheduleContrast = () => {
    if (appState.contrastDebounce) window.clearTimeout(appState.contrastDebounce);
    appState.contrastDebounce = window.setTimeout(runContrastCheck, 180);
  };

  $("contrast-form").addEventListener("submit", (e) => {
    e.preventDefault();
    runContrastCheck();
  });
  $("contrast-fg-input").addEventListener("input", scheduleContrast);
  $("contrast-bg-input").addEventListener("input", scheduleContrast);
  $("contrast-fg-picker").addEventListener("input", (e) => {
    $("contrast-fg-input").value = e.target.value;
    $("contrast-fg-select").value = "";
    appState.contrastActiveTheme = null;
    scheduleContrast();
  });
  $("contrast-bg-picker").addEventListener("input", (e) => {
    $("contrast-bg-input").value = e.target.value;
    $("contrast-bg-select").value = "";
    appState.contrastActiveTheme = null;
    scheduleContrast();
  });
  const applySelectToken = (inputEl, rawVal) => {
    if (!rawVal) return;
    const sep = rawVal.indexOf("::");
    if (sep === -1) {
      inputEl.value = rawVal;
      appState.contrastActiveTheme = null;
    } else {
      const theme = rawVal.slice(0, sep);
      const name = rawVal.slice(sep + 2);
      appState.contrastActiveTheme = theme;
      inputEl.value = name;
    }
    runContrastCheck();
  };
  $("contrast-fg-select").addEventListener("change", (e) => applySelectToken($("contrast-fg-input"), e.target.value));
  $("contrast-bg-select").addEventListener("change", (e) => applySelectToken($("contrast-bg-input"), e.target.value));
  $("contrast-swap-btn").addEventListener("click", () => {
    const fg = $("contrast-fg-input").value;
    const bg = $("contrast-bg-input").value;
    const fgSel = $("contrast-fg-select").value;
    const bgSel = $("contrast-bg-select").value;
    $("contrast-fg-input").value = bg;
    $("contrast-bg-input").value = fg;
    $("contrast-fg-select").value = bgSel;
    $("contrast-bg-select").value = fgSel;
    runContrastCheck();
  });
  $("contrast-apply-suggestion-btn").addEventListener("click", () => {
    if (appState.contrastSuggestedFg) {
      $("contrast-fg-input").value = appState.contrastSuggestedFg;
      runContrastCheck();
    }
  });
  $("contrast-fails-only").addEventListener("change", (e) => {
    appState.contrastFailsOnly = e.target.checked;
    renderContrastMatrix();
  });

  // Sandbox controls
  const editor = $("sandbox-editor");
  editor.value = SAMPLE_JSX;
  syncGutter();

  editor.addEventListener("scroll", () => {
    $("sandbox-gutter").scrollTop = editor.scrollTop;
  });
  editor.addEventListener("input", () => {
    syncGutter();
    if (appState.sandboxDebounce) window.clearTimeout(appState.sandboxDebounce);
    appState.sandboxDebounce = window.setTimeout(runSandboxValidation, 380);
  });
  editor.addEventListener("keydown", (e) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const start = editor.selectionStart;
      const end = editor.selectionEnd;
      editor.value = `${editor.value.slice(0, start)}  ${editor.value.slice(end)}`;
      editor.selectionStart = editor.selectionEnd = start + 2;
      syncGutter();
    }
  });

  $("sandbox-load-jsx-btn").addEventListener("click", () => {
    $("sandbox-filename").value = "CheckoutPreview.tsx";
    editor.value = SAMPLE_JSX;
    syncGutter();
    runSandboxValidation();
  });
  $("sandbox-load-css-btn").addEventListener("click", () => {
    $("sandbox-filename").value = "invoice.css";
    editor.value = SAMPLE_CSS;
    syncGutter();
    runSandboxValidation();
  });
  $("sandbox-clear-btn").addEventListener("click", () => {
    editor.value = "";
    syncGutter();
    renderSandboxResults([], "Cleared");
  });
  $("sandbox-validate-btn").addEventListener("click", runSandboxValidation);
  $("sandbox-apply-btn").addEventListener("click", applyAllSandboxReplacements);

  $("sandbox-tab-drift").addEventListener("click", () => setSandboxDiagTab("drift"));
  $("sandbox-tab-craft").addEventListener("click", () => setSandboxDiagTab("craft"));

  // Patterns & Blueprints controls
  $("patterns-search-input").addEventListener("input", (e) => {
    appState.patternsQuery = e.target.value;
    if (appState.patternsDebounce) window.clearTimeout(appState.patternsDebounce);
    appState.patternsDebounce = window.setTimeout(() => loadPatterns({ live: false }), 240);
  });
  $("patterns-theme-select").addEventListener("change", (e) => {
    appState.patternsTheme = e.target.value;
    loadPatterns({ live: false });
  });
  $("patterns-live-btn").addEventListener("click", () => {
    const status = getEffectiveRegistryStatus();
    if (!status || status.offline !== false || appState.offline) return;
    loadPatterns({ live: true });
  });
  $("patterns-toggle-components-json").addEventListener("click", () => {
    appState.patternsComponentsJsonOpen = !appState.patternsComponentsJsonOpen;
    renderPatternsRegistries();
  });
  $("patterns-copy-components-json").addEventListener("click", () => {
    if (appState.patternsComponentsJson) {
      copyText(stringifyExport(appState.patternsComponentsJson), "Copied components.json");
    }
  });

  // Blueprint modal controls
  $("blueprint-modal-close").addEventListener("click", closeBlueprintModal);
  $("blueprint-modal-cancel").addEventListener("click", closeBlueprintModal);
  $("blueprint-modal-copy-tsx").addEventListener("click", () => {
    if (appState.activeBlueprint?.code) {
      copyText(appState.activeBlueprint.code, `Copied ${appState.activeBlueprint.name} TSX`);
    }
  });
  $("blueprint-modal-send-sandbox").addEventListener("click", () => {
    if (appState.activeBlueprint) sendBlueprintToSandbox(appState.activeBlueprint);
  });
  $("blueprint-modal").addEventListener("click", (e) => {
    if (e.target === $("blueprint-modal")) closeBlueprintModal();
  });

  $("nearest-form").addEventListener("submit", (e) => {
    e.preventDefault();
    runNearestLookup();
  });
  $("nearest-picker").addEventListener("input", (e) => {
    $("nearest-color-input").value = e.target.value;
  });

  // Exports controls
  const exportTabs = Array.from(document.querySelectorAll(".export-tab"));
  exportTabs.forEach((tab, idx) => {
    tab.addEventListener("click", () => {
      appState.activeExport = tab.dataset.export;
      renderExports();
    });
    tab.addEventListener("keydown", (e) => {
      if (e.key === "ArrowRight") {
        e.preventDefault();
        const next = exportTabs[(idx + 1) % exportTabs.length];
        next.focus();
        appState.activeExport = next.dataset.export;
        renderExports();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const prev = exportTabs[(idx - 1 + exportTabs.length) % exportTabs.length];
        prev.focus();
        appState.activeExport = prev.dataset.export;
        renderExports();
      }
    });
  });

  $("mcp-client-switcher").querySelectorAll(".seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      appState.activeMcpClient = btn.dataset.client;
      renderExports();
    });
  });

  $("export-copy-btn").addEventListener("click", () => {
    const payload = getActiveExportPayload();
    copyText(payload.content, `Copied ${payload.filename}`);
  });
  $("export-download-btn").addEventListener("click", downloadActiveExport);

  // Modal controls
  $("fix-modal-close").addEventListener("click", closeFixModal);
  $("fix-modal-cancel").addEventListener("click", closeFixModal);
  $("fix-modal-apply").addEventListener("click", applyConfirmedFixes);
  $("fix-modal").addEventListener("click", (e) => {
    if (e.target === $("fix-modal")) closeFixModal();
  });
}

// --- Boot ---

function init() {
  applyTheme(readTheme());
  bindEvents();

  const initialHash = window.location.hash.replace(/^#/, "");
  const initialView = VIEWS[initialHash] ? initialHash : "overview";
  setView(initialView, { updateHash: false });

  loadState({ silent: true }).then(() => {
    runContrastCheck();
    if (!appState.offline) {
      loadPatterns({ live: false, silent: true });
    }
    if (appState.activeView === "sandbox" && !appState.offline) {
      appState.sandboxInitialized = true;
      runSandboxValidation();
    }
  });
}

init();
