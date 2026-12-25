// TokenLock public site script
// Vanilla ES module, no runtime dependencies.

const THEME_KEY = "tokenlock-theme";

const BASELINE_SIM = {
  project: "fixtures/demo-app",
  sourceNote: "Pre-fix fixture snapshot · 4 source files scanned",
  before: {
    score: 31,
    errors: 14,
    warnings: 9,
    autoFixable: 9,
    contrastFailures: 6,
    totalViolations: 23,
  },
  after: {
    score: 67,
    errors: 5,
    warnings: 9,
    autoFixable: 0,
    contrastFailures: 6,
    totalViolations: 14,
  },
  fixes: [
    {
      loc: "BillingPage.tsx:12",
      rule: "raw-color",
      from: "#171a1e",
      fromSwatch: "#171a1e",
      to: "var(--bg-surface)",
      toSwatch: "#16191d",
      meta: "ΔE 0.31",
    },
    {
      loc: "BillingPage.tsx:13",
      rule: "raw-color",
      from: "#f0f3f7",
      fromSwatch: "#f0f3f7",
      to: "var(--text-primary)",
      toSwatch: "#f2f4f7",
      meta: "ΔE 0.63",
    },
    {
      loc: "BillingPage.tsx:16",
      rule: "raw-color",
      from: "text-[#5c6570]",
      fromSwatch: "#5c6570",
      to: "text-muted",
      toSwatch: "#5c6570",
      meta: "ΔE 0.00",
    },
    {
      loc: "BillingPage.tsx:16",
      rule: "raw-color",
      from: "border-[#2d343d]",
      fromSwatch: "#2d343d",
      to: "border-border",
      toSwatch: "#2b3138",
      meta: "ΔE 1.44",
    },
    {
      loc: "BillingPage.tsx:18",
      rule: "raw-color",
      from: "#dc5252",
      fromSwatch: "#dc5252",
      to: "var(--status-danger)",
      toSwatch: "#d94f4f",
      meta: "ΔE 1.01",
    },
    {
      loc: "BillingPage.tsx:19",
      rule: "unknown-prop",
      from: "isLoading={true}",
      to: "loading={true}",
      meta: "fuzzy 1",
    },
    {
      loc: "CheckoutCard.tsx:8",
      rule: "raw-color",
      from: "#a1aab5",
      fromSwatch: "#a1aab5",
      to: "var(--text-secondary)",
      toSwatch: "#a1aab5",
      meta: "ΔE 0.00",
    },
    {
      loc: "CheckoutCard.tsx:8",
      rule: "raw-color",
      from: "#16191d",
      fromSwatch: "#16191d",
      to: "var(--bg-surface)",
      toSwatch: "#16191d",
      meta: "ΔE 0.00",
    },
    {
      loc: "CheckoutCard.tsx:11",
      rule: "raw-color",
      from: "bg-[#0f1114]",
      fromSwatch: "#0f1114",
      to: "bg-canvas",
      toSwatch: "#0e1012",
      meta: "ΔE 0.73",
    },
  ],
};

const HERO_DIAGNOSTICS = {
  surface: {
    rule: "raw-color",
    severity: "error",
    loc: "BillingPage.tsx:12",
    message: "Raw hex #171a1e is ΔE 0.31 from locked token --bg-surface (#16191d).",
    from: 'backgroundColor: "#171a1e"',
    to: 'backgroundColor: "var(--bg-surface)"',
    meta: "CIEDE2000 ΔE = 0.31 · auto-fixable",
  },
  border: {
    rule: "raw-color",
    severity: "error",
    loc: "BillingPage.tsx:16",
    message: "Arbitrary hex utility border-[#2d343d] drifts from @theme inline token --color-border (#2b3138).",
    from: "border-[#2d343d]",
    to: "border-border",
    meta: "CIEDE2000 ΔE = 1.44 · auto-fixable",
  },
  fabvar: {
    rule: "fabricated-var",
    severity: "error",
    loc: "BillingPage.tsx:14",
    message: "Undefined CSS variable --brand-glow is absent from tokens.lock.json (48 locked tokens).",
    from: "var(--brand-glow)",
    to: "Select a locked token (e.g. var(--border-subtle))",
    meta: "manual review required",
  },
  danger: {
    rule: "raw-color",
    severity: "error",
    loc: "BillingPage.tsx:18",
    message: "Raw hex #dc5252 is ΔE 1.01 from locked token --status-danger (#d94f4f).",
    from: 'color: "#dc5252"',
    to: 'color: "var(--status-danger)"',
    meta: "CIEDE2000 ΔE = 1.01 · auto-fixable",
  },
  prop: {
    rule: "unknown-prop",
    severity: "error",
    loc: "BillingPage.tsx:19",
    message: 'Unknown prop "isLoading" on <Button>. Contract defines: children, disabled, loading, onClick, size, variant.',
    from: "isLoading={true}",
    to: "loading={true}",
    meta: "edit distance = 1 · auto-fixable",
  },
  radius: {
    rule: "arbitrary-value",
    severity: "warn",
    loc: "BillingPage.tsx:16",
    message: "Arbitrary Tailwind value rounded-[9px] bypasses locked radius scale (--radius-md = 8px).",
    from: "rounded-[9px]",
    to: "rounded-md",
    meta: "nearest locked scale utility",
  },
};

let toastTimer = null;
let simState = structuredClone(BASELINE_SIM);
let simFixed = false;
const animFrames = new WeakMap();

function $(id) {
  return document.getElementById(id);
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(message) {
  const el = $("toast");
  if (!el) return;
  el.textContent = message;
  el.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.classList.remove("show");
  }, 1900);
}

async function copyText(text, btn) {
  let ok = false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      ok = true;
    }
  } catch {
    ok = false;
  }

  if (!ok) {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      ok = document.execCommand("copy");
      document.body.removeChild(area);
    } catch {
      ok = false;
    }
  }

  if (!ok) {
    showToast("Copy blocked by browser");
    return;
  }

  if (btn) {
    const prev = btn.dataset.label || btn.textContent.trim();
    btn.dataset.label = prev;
    btn.dataset.copied = "true";
    btn.textContent = "Copied";
    setTimeout(() => {
      btn.dataset.copied = "false";
      btn.textContent = prev;
    }, 1500);
  }
  showToast("Copied to clipboard");
}

/* Theme toggle */
function readSavedTheme() {
  try {
    const val = localStorage.getItem(THEME_KEY);
    if (val === "light" || val === "dark") return val;
  } catch {
    // Ignore storage access errors
  }
  return "dark";
}

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Ignore storage access errors
  }
  const btn = $("theme-toggle");
  if (btn) {
    btn.setAttribute(
      "aria-label",
      next === "dark" ? "Switch to light theme" : "Switch to dark theme",
    );
  }
}

function initTheme() {
  applyTheme(readSavedTheme());
  const btn = $("theme-toggle");
  if (btn) {
    btn.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
      applyTheme(current === "dark" ? "light" : "dark");
    });
  }
}

/* Mobile drawer with inert background + Tab focus trap */
function initDrawer() {
  const openBtn = $("mobile-menu-btn");
  const closeBtn = $("drawer-close-btn");
  const drawer = $("mobile-drawer");
  const backdrop = $("drawer-backdrop");
  if (!openBtn || !drawer || !backdrop) return;

  const backgroundEls = Array.from(document.querySelectorAll("header, main, footer"));
  let lastFocus = null;

  function getFocusable() {
    return Array.from(
      drawer.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    );
  }

  function setOpen(isOpen) {
    drawer.classList.toggle("open", isOpen);
    backdrop.classList.toggle("open", isOpen);
    drawer.setAttribute("aria-hidden", isOpen ? "false" : "true");
    openBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
    document.body.style.overflow = isOpen ? "hidden" : "";
    for (const el of backgroundEls) {
      el.inert = isOpen;
    }
    if (isOpen) {
      lastFocus = document.activeElement;
      closeBtn?.focus();
    } else if (lastFocus instanceof HTMLElement) {
      lastFocus.focus();
      lastFocus = null;
    }
  }

  openBtn.addEventListener("click", () => setOpen(true));
  closeBtn?.addEventListener("click", () => setOpen(false));
  backdrop.addEventListener("click", () => setOpen(false));

  drawer.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", () => setOpen(false));
  });

  document.addEventListener("keydown", (event) => {
    if (!drawer.classList.contains("open")) return;
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "Tab") {
      const items = getFocusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  const mq = window.matchMedia("(min-width: 768px)");
  mq.addEventListener("change", (event) => {
    if (event.matches && drawer.classList.contains("open")) {
      setOpen(false);
    }
  });
}

/* Generic accessible tab switcher */
function initTabGroup(containerSelector, tabSelector, panelAttr) {
  const root = document.querySelector(containerSelector);
  if (!root) return;
  const tabs = Array.from(root.querySelectorAll(tabSelector));
  if (tabs.length === 0) return;

  function activate(tab) {
    const targetId = tab.getAttribute(panelAttr);
    for (const item of tabs) {
      const selected = item === tab;
      item.setAttribute("aria-selected", selected ? "true" : "false");
      item.tabIndex = selected ? 0 : -1;
      const pid = item.getAttribute(panelAttr);
      const panel = pid ? document.getElementById(pid) : null;
      if (panel) panel.hidden = !selected;
    }
    if (targetId) {
      const activePanel = document.getElementById(targetId);
      if (activePanel) activePanel.hidden = false;
    }
    tab.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "nearest", inline: "nearest" });
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => activate(tab));
    tab.addEventListener("keydown", (event) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        const next = tabs[(index + 1) % tabs.length];
        next.focus();
        activate(next);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        const prev = tabs[(index - 1 + tabs.length) % tabs.length];
        prev.focus();
        activate(prev);
      } else if (event.key === "Home") {
        event.preventDefault();
        tabs[0].focus();
        activate(tabs[0]);
      } else if (event.key === "End") {
        event.preventDefault();
        tabs[tabs.length - 1].focus();
        activate(tabs[tabs.length - 1]);
      }
    });
  });
}

/* Hero BillingPage diagnostic inspector */
function renderDiagnostic(key, { announce = false } = {}) {
  const info = HERO_DIAGNOSTICS[key];
  const box = $("inspector-diag");
  if (!info || !box) return;

  box.setAttribute("aria-live", announce ? "polite" : "off");
  const badgeClass = info.severity === "error" ? "tag-error" : "tag-warn";
  box.innerHTML = `
    <div class="diag-head">
      <div class="diag-rule-group">
        <span class="tag ${badgeClass}">${escapeHtml(info.severity)}</span>
        <span class="diag-rule-name mono">${escapeHtml(info.rule)}</span>
        <span class="diag-loc">${escapeHtml(info.loc)}</span>
      </div>
      <span class="diag-meta">${escapeHtml(info.meta)}</span>
    </div>
    <p class="diag-message">${escapeHtml(info.message)}</p>
    <div class="diag-patch">
      <span class="patch-from">${escapeHtml(info.from)}</span>
      <span class="patch-arrow" aria-hidden="true">→</span>
      <span class="patch-to">${escapeHtml(info.to)}</span>
    </div>
  `;

  document.querySelectorAll(".diag-mark").forEach((el) => {
    el.setAttribute("aria-expanded", el.dataset.diag === key ? "true" : "false");
  });
  document.querySelectorAll(".diag-chip").forEach((el) => {
    el.classList.toggle("is-active", el.dataset.diag === key);
  });
}

function initHeroDiagnostics() {
  document.querySelectorAll("[data-diag]").forEach((el) => {
    el.addEventListener("click", () => {
      const key = el.getAttribute("data-diag");
      if (key) renderDiagnostic(key, { announce: true });
    });
    el.addEventListener("mouseenter", () => {
      const key = el.getAttribute("data-diag");
      if (key && el.classList.contains("diag-mark")) {
        renderDiagnostic(key, { announce: false });
      }
    });
  });
  renderDiagnostic("surface", { announce: false });
}

/* Copy buttons */
function initCopyButtons() {
  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-copy-target");
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      const value = target.dataset.copyValue ?? target.textContent ?? "";
      copyText(value.trim(), btn);
    });
  });

  document.querySelectorAll("[data-copy-literal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const value = btn.getAttribute("data-copy-literal") ?? "";
      copyText(value, btn);
    });
  });
}

/* Fix simulator */
function scoreTone(score) {
  if (score >= 80) return "ok";
  if (score >= 55) return "warn";
  return "danger";
}

function scoreColorVar(score) {
  if (score >= 80) return "var(--ok)";
  if (score >= 55) return "var(--warn)";
  return "var(--danger)";
}

function computeProjectedScore(errors, warnings) {
  return Math.max(0, Math.min(100, Math.round(100 - (errors * 4 + warnings * 1.5))));
}

function animateNumber(el, from, to, suffix = "") {
  if (!el) return;
  const prevId = animFrames.get(el);
  if (prevId) cancelAnimationFrame(prevId);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduced || from === to) {
    el.innerHTML = `${to}${suffix}`;
    animFrames.delete(el);
    return;
  }
  const duration = 380;
  const start = performance.now();
  function tick(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const current = Math.round(from + (to - from) * eased);
    el.innerHTML = `${current}${suffix}`;
    if (t < 1) {
      animFrames.set(el, requestAnimationFrame(tick));
    } else {
      animFrames.delete(el);
    }
  }
  animFrames.set(el, requestAnimationFrame(tick));
}

function renderSimRows() {
  const list = $("sim-list");
  if (!list) return;

  list.innerHTML = simState.fixes
    .map((item) => {
      const fromSwatch = item.fromSwatch
        ? `<span class="diag-swatch" style="background:${escapeHtml(item.fromSwatch)}" aria-hidden="true"></span>`
        : "";
      const toSwatch = item.toSwatch
        ? `<span class="diag-swatch" style="background:${escapeHtml(item.toSwatch)}" aria-hidden="true"></span>`
        : "";
      const tagClass = item.rule === "arbitrary-value" || item.rule === "contrast" ? "tag-warn" : "tag-error";
      return `
        <div class="sim-row${simFixed ? " is-fixed" : ""}">
          <span class="sim-loc">${escapeHtml(item.loc)}</span>
          <span><span class="tag ${tagClass}">${escapeHtml(item.rule)}</span></span>
          <span class="sim-diff">
            <span class="sim-from">${fromSwatch}<code>${escapeHtml(item.from)}</code></span>
            <span class="patch-arrow" aria-hidden="true">→</span>
            <span class="sim-to">${toSwatch}<code>${escapeHtml(item.to)}</code></span>
          </span>
          <span class="sim-delta">${escapeHtml(item.meta)}</span>
        </div>
      `;
    })
    .join("");
}

function applySimState(fixed, animate = true) {
  const prev = simFixed ? simState.after : simState.before;
  simFixed = fixed;
  const target = fixed ? simState.after : simState.before;

  const projectEl = $("sim-project-name");
  const noteEl = $("sim-source-note");
  const scoreEl = $("sim-score");
  const barEl = $("sim-score-bar");
  const errorsEl = $("sim-errors");
  const warningsEl = $("sim-warnings");
  const fixableEl = $("sim-fixable");
  const contrastEl = $("sim-contrast");
  const toggleBtn = $("sim-toggle-btn");
  const beforeBtn = $("sim-btn-before");
  const afterBtn = $("sim-btn-after");
  const studioLink = $("sim-studio-link");
  const summaryEl = $("sim-footer-summary");

  if (projectEl) projectEl.textContent = simState.project;
  if (noteEl) noteEl.textContent = simState.sourceNote;

  const tone = scoreTone(target.score);
  if (scoreEl) scoreEl.dataset.tone = tone;
  if (barEl) {
    barEl.style.width = `${target.score}%`;
    barEl.style.backgroundColor = scoreColorVar(target.score);
  }
  if (errorsEl) errorsEl.dataset.tone = target.errors > 0 ? "danger" : "ok";
  if (fixableEl) fixableEl.dataset.tone = target.autoFixable > 0 ? "accent" : "ok";

  if (animate) {
    animateNumber(scoreEl, prev.score, target.score, " <small>/ 100</small>");
    animateNumber(errorsEl, prev.errors, target.errors);
    animateNumber(warningsEl, prev.warnings, target.warnings);
    animateNumber(fixableEl, prev.autoFixable, target.autoFixable);
    animateNumber(contrastEl, prev.contrastFailures, target.contrastFailures);
  } else {
    if (scoreEl) scoreEl.innerHTML = `${target.score} <small>/ 100</small>`;
    if (errorsEl) errorsEl.textContent = String(target.errors);
    if (warningsEl) warningsEl.textContent = String(target.warnings);
    if (fixableEl) fixableEl.textContent = String(target.autoFixable);
    if (contrastEl) contrastEl.textContent = String(target.contrastFailures);
  }

  if (toggleBtn) {
    toggleBtn.textContent = fixed ? "Reset to Before" : "Simulate tokenlock fix";
  }
  if (beforeBtn) beforeBtn.setAttribute("aria-pressed", fixed ? "false" : "true");
  if (afterBtn) afterBtn.setAttribute("aria-pressed", fixed ? "true" : "false");

  const deltaPts = simState.after.score - simState.before.score;
  const fixedCount = simState.before.autoFixable;
  if (summaryEl) {
    summaryEl.textContent = fixed
      ? `Applied ${fixedCount} safe replacements (+${deltaPts} pts). ${target.totalViolations} items remain for manual review (fabricated vars, arbitrary scales, WCAG pairs).`
      : `${fixedCount} of ${simState.before.totalViolations} violations resolve safely without altering design intent.`;
  }
  if (studioLink) {
    studioLink.textContent = `Inspect all ${simState.before.totalViolations} violations in Studio →`;
  }

  renderSimRows();
}

function initSimulator() {
  const toggleBtn = $("sim-toggle-btn");
  const beforeBtn = $("sim-btn-before");
  const afterBtn = $("sim-btn-after");

  toggleBtn?.addEventListener("click", () => applySimState(!simFixed, true));
  beforeBtn?.addEventListener("click", () => applySimState(false, true));
  afterBtn?.addEventListener("click", () => applySimState(true, true));

  applySimState(false, false);
}

/* Hydrate with live GET /api/state when served by tokenlock studio */
function hydrateLiveState(data) {
  if (!data || !data.scan || !data.scan.summary) return;

  const { scan, mcpConfig } = data;
  const sum = scan.summary;
  const hashEl = $("hero-lock-hash");
  if (hashEl && scan.hash) {
    hashEl.textContent = String(scan.hash).slice(0, 12);
  }

  const tokensEl = $("hero-token-count");
  if (tokensEl && Array.isArray(scan.tokens)) {
    tokensEl.textContent = String(scan.tokens.length);
  }

  // Update MCP config snippets to match the live local workspace path.
  if (mcpConfig) {
    const cursorCode = $("code-cursor");
    const claudeCode = $("code-claude");
    const codexCode = $("code-codex");
    if (cursorCode && mcpConfig.cursor) {
      cursorCode.textContent = JSON.stringify(mcpConfig.cursor, null, 2);
    }
    if (claudeCode && mcpConfig.claudeCode) {
      claudeCode.textContent = JSON.stringify(mcpConfig.claudeCode, null, 2);
    }
    if (codexCode && typeof mcpConfig.codex === "string") {
      codexCode.textContent = mcpConfig.codex;
    }
  }

  const liveFixes = Array.isArray(scan.violations)
    ? scan.violations.filter((v) => v.autoFixable && v.replacement)
    : [];

  if (liveFixes.length > 0) {
    const fixedErrors = liveFixes.filter((v) => v.severity === "error").length;
    const fixedWarnings = liveFixes.filter((v) => v.severity === "warn").length;
    const afterErrors = Math.max(0, sum.errors - fixedErrors);
    const afterWarnings = Math.max(0, sum.warnings - fixedWarnings);

    simState = {
      project: String(data.dir || "live workspace").split(/[/\\]/).filter(Boolean).slice(-2).join("/"),
      sourceNote: `Live /api/state · ${sum.filesScanned} source files scanned`,
      before: {
        score: sum.driftScore,
        errors: sum.errors,
        warnings: sum.warnings,
        autoFixable: liveFixes.length,
        contrastFailures: sum.contrastFailures,
        totalViolations: sum.totalViolations,
      },
      after: {
        score: computeProjectedScore(afterErrors, afterWarnings),
        errors: afterErrors,
        warnings: afterWarnings,
        autoFixable: 0,
        contrastFailures: sum.contrastFailures,
        totalViolations: Math.max(0, sum.totalViolations - liveFixes.length),
      },
      fixes: liveFixes.slice(0, 12).map((v) => ({
        loc: `${String(v.file).split(/[/\\]/).filter(Boolean).pop() || v.file}:${v.line}`,
        rule: v.rule,
        from: v.found,
        fromSwatch: /^#[0-9a-f]{3,8}$/i.test(v.found) ? v.found : "",
        to: v.replacement,
        toSwatch: "",
        meta: typeof v.deltaE === "number" ? `ΔE ${v.deltaE.toFixed(2)}` : "auto-fix",
      })),
    };
    applySimState(false, false);
  } else {
    // Keep pre-fix demo baseline so the simulator remains interactive, and note live workspace state.
    const dirLabel = String(data.dir || "").split(/[/\\]/).filter(Boolean).slice(-2).join("/");
    simState.sourceNote = `Pre-fix fixture baseline · Live ${dirLabel || "workspace"} currently at ${sum.driftScore}/100 (${sum.autoFixable} auto-fixable)`;
    const noteEl = $("sim-source-note");
    if (noteEl) noteEl.textContent = simState.sourceNote;
  }
}

async function fetchLiveState() {
  if (location.protocol === "file:") return;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2200);
    const res = await fetch("/api/state", {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return;
    const data = await res.json();
    hydrateLiveState(data);
  } catch {
    // Static fallback already rendered; stay quiet when offline/standalone.
  }
}

/* Edge fade hints for horizontal scrollers */
function initScrollHints() {
  const pairs = [
    { scroller: document.querySelector(".patterns-tabs"), frame: document.querySelector(".patterns-bar") },
    { scroller: document.querySelector(".integrations-tabs"), frame: document.querySelector(".integrations-bar") },
    { scroller: document.querySelector(".pipeline-diagram-wrap"), frame: document.querySelector(".pipeline-diagram-frame") },
  ];

  for (const { scroller, frame } of pairs) {
    if (!scroller || !frame) continue;
    const update = () => {
      const max = scroller.scrollWidth - scroller.clientWidth;
      frame.dataset.scrollLeft = scroller.scrollLeft > 2 ? "true" : "false";
      frame.dataset.scrollRight = max - scroller.scrollLeft > 2 ? "true" : "false";
    };
    scroller.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update, { passive: true });
    update();
  }
}

/* Scroll progress bar (compositor-only scaleX via rAF) */
function initScrollProgress() {
  const bar = document.querySelector(".scroll-progress");
  if (!bar) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  let ticking = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    bar.style.transform = `scaleX(${ratio.toFixed(4)}) translateZ(0)`;
    ticking = false;
  };
  window.addEventListener(
    "scroll",
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  window.addEventListener("resize", () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(update);
    }
  }, { passive: true });
  update();
}

/* Smooth interruptible FAQ accordion (zero snap on open/close) */
function initFaqAccordion() {
  const items = Array.from(document.querySelectorAll(".faq-item"));
  if (items.length === 0) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

  const activeAnims = new WeakMap();

  function clearAnim(item) {
    const prev = activeAnims.get(item);
    if (prev) {
      prev.cancel();
      activeAnims.delete(item);
    }
  }

  for (const item of items) {
    const summary = item.querySelector(".faq-q");
    const panel = item.querySelector(".faq-a");
    if (!summary || !panel) continue;

    item.classList.add("is-ready");
    if (item.open) item.classList.add("is-open");

    summary.addEventListener("click", (event) => {
      if (reduced.matches) return;
      event.preventDefault();

      const currentlyOpening = item.classList.contains("is-open") && !item.classList.contains("is-closing");
      clearAnim(item);

      const cs = getComputedStyle(panel);
      const targetPadBottom = parseFloat(cs.paddingBottom) || 20;

      if (currentlyOpening) {
        // Animate closed smoothly from current rendered height
        const startHeight = panel.getBoundingClientRect().height;
        const startOpacity = parseFloat(cs.opacity) || 1;
        item.classList.remove("is-open");
        item.classList.add("is-closing");

        const anim = panel.animate(
          [
            { height: `${startHeight}px`, paddingBottom: cs.paddingBottom, opacity: startOpacity },
            { height: "0px", paddingBottom: "0px", opacity: 0 },
          ],
          { duration: 240, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
        );
        activeAnims.set(item, anim);
        anim.onfinish = () => {
          item.open = false;
          item.classList.remove("is-closing");
          anim.cancel();
          activeAnims.delete(item);
        };
      } else {
        // Measure natural target height cleanly while preserving any mid-close position
        const wasClosed = !item.open;
        const startHeight = wasClosed ? 0 : panel.getBoundingClientRect().height;
        const startPadBottom = wasClosed ? 0 : parseFloat(cs.paddingBottom) || 0;
        const startOpacity = wasClosed ? 0 : parseFloat(cs.opacity) || 0;

        item.classList.remove("is-closing");
        item.classList.add("is-open");
        item.open = true;

        // Temporarily reset to measure full height accurately
        panel.style.height = "auto";
        panel.style.paddingBottom = `${targetPadBottom}px`;
        const endHeight = panel.getBoundingClientRect().height;
        panel.style.height = "";
        panel.style.paddingBottom = "";

        const anim = panel.animate(
          [
            { height: `${startHeight}px`, paddingBottom: `${startPadBottom}px`, opacity: startOpacity },
            { height: `${endHeight}px`, paddingBottom: `${targetPadBottom}px`, opacity: 1 },
          ],
          { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
        );
        activeAnims.set(item, anim);
        anim.onfinish = () => {
          anim.cancel();
          activeAnims.delete(item);
        };
      }
    });
  }
}

/* Smooth anchor link scrolling without fighting native wheel scroll */
function initSmoothAnchors() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener("click", (event) => {
      const href = link.getAttribute("href");
      if (!href || href === "#") return;
      const target = document.querySelector(href);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({ behavior: reduced.matches ? "auto" : "smooth", block: "start" });
      history.replaceState(null, "", href);
    });
  });
}

/* One-shot subtle entrance reveal for below-fold cards (zero scroll jitter) */
function initRevealOnce() {
  if (typeof IntersectionObserver === "undefined") return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  const targets = Array.from(document.querySelectorAll(".pipeline-step, .price-col"));
  const foldY = window.innerHeight * 0.96;

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        el.classList.remove("reveal-pending");
        el.classList.add("reveal-in");
        observer.unobserve(el);
      }
    },
    { threshold: 0.08, rootMargin: "0px 0px -24px 0px" },
  );

  for (const el of targets) {
    const rect = el.getBoundingClientRect();
    if (rect.top > foldY) {
      el.classList.add("reveal-pending");
      observer.observe(el);
    }
  }
}

function init() {
  initTheme();
  initDrawer();
  initTabGroup(".inspector", ".inspector-tab", "aria-controls");
  initTabGroup(".patterns-shell", ".pattern-tab", "aria-controls");
  initTabGroup(".integrations-shell", ".int-tab", "aria-controls");
  initHeroDiagnostics();
  initCopyButtons();
  initSimulator();
  initFaqAccordion();
  initSmoothAnchors();
  initRevealOnce();
  initScrollHints();
  initScrollProgress();
  fetchLiveState();
}

init();
