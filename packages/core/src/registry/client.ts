import { OPEN_REGISTRIES, searchPatterns } from "../patterns/catalog.js";
import type {
  PatternCategory,
  RegistryConfig,
  RegistryLookupResult,
  RegistryMatch,
  RegistryStatus,
} from "../types.js";

const DEFAULT_SHADCN_REGISTRY_URL = "https://ui.shadcn.com/r/registries.json";
const DEFAULT_API_KEY_ENV_VAR = "TWENTY_FIRST_API_KEY";
const DEFAULT_TIMEOUT_MS = 4000;
const MAX_RESPONSE_BYTES = 1_048_576; // 1 MB

function isPrivateOrLocalHost(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower === "::1" ||
    lower === "0.0.0.0" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local")
  ) {
    return true;
  }

  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
  }

  if (lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80:")) {
    return true;
  }

  return false;
}

function validateRegistryUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: `Invalid registry URL: ${rawUrl}` };
  }
  if (parsed.protocol !== "https:") {
    return { ok: false, reason: `Blocked non-HTTPS registry URL protocol: ${parsed.protocol}` };
  }
  if (isPrivateOrLocalHost(parsed.hostname)) {
    return { ok: false, reason: `Blocked private or local registry host: ${parsed.hostname}` };
  }
  return { ok: true, url: parsed };
}

async function readTextWithLimit(response: Response, maxBytes: number): Promise<string> {
  const contentLength = response.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) {
    throw new Error(`Registry response exceeded ${maxBytes} bytes limit.`);
  }

  if (!response.body) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new Error(`Registry response exceeded ${maxBytes} bytes limit.`);
    }
    return text;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new Error(`Registry response exceeded ${maxBytes} bytes limit.`);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Returns safe registry configuration status without ever exposing environment secret values.
 */
export function getRegistryStatus(config?: RegistryConfig): RegistryStatus {
  const envVar = config?.apiKeyEnvVar ?? DEFAULT_API_KEY_ENV_VAR;
  const rawSecret = process.env[envVar];
  const configured = typeof rawSecret === "string" && rawSecret.trim().length > 0;

  return {
    configured,
    envVar,
    offline: config?.offline ?? true,
    shadcnRegistryUrl: config?.shadcnRegistryUrl ?? DEFAULT_SHADCN_REGISTRY_URL,
    twentyFirstEnabled: config?.twentyFirstEnabled ?? false,
  };
}

/**
 * Generates a ready-to-merge `components.json` `registries` snippet using verified ecosystems.
 */
export function buildComponentsJsonSnippet(registries?: string[]): Record<string, unknown> {
  const wanted = registries
    ? new Set(registries.map((r) => r.trim().toLowerCase().replace(/^@/, "")))
    : new Set(["magicui", "originui", "aceternity", "react-bits", "21st"]);

  const entries: Record<string, string | { url: string; headers?: Record<string, string> }> = {};
  for (const reg of OPEN_REGISTRIES) {
    const cleanNs = reg.namespace.replace(/^@/, "").toLowerCase();
    if (wanted.has(cleanNs) || wanted.has(reg.id.toLowerCase())) {
      entries[reg.namespace] = reg.componentsJsonEntry;
    }
  }

  return { registries: entries };
}

function parseShadcnIndexMatches(payload: unknown, query: string): RegistryMatch[] {
  const q = query.trim().toLowerCase();
  const terms = q.split(/\s+/).filter(Boolean);
  const matches: RegistryMatch[] = [];

  if (Array.isArray(payload)) {
    for (const item of payload) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const name = typeof rec.name === "string" ? rec.name : "";
      const description = typeof rec.description === "string" ? rec.description : "";
      const url = typeof rec.homepage === "string"
        ? rec.homepage
        : typeof rec.url === "string"
          ? rec.url
          : undefined;
      const haystack = `${name} ${description} ${url ?? ""}`.toLowerCase();
      if (terms.length > 0 && !terms.every((t) => haystack.includes(t))) continue;
      if (!name) continue;
      matches.push({
        source: "shadcn",
        id: name,
        name,
        description,
        ...(url ? { url } : {}),
        namespace: name.startsWith("@") ? name : undefined,
      });
    }
    return matches;
  }

  if (payload && typeof payload === "object") {
    for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
      const valueStr =
        typeof value === "string"
          ? value
          : value && typeof value === "object" && "url" in value && typeof value.url === "string"
            ? value.url
            : "";
      const desc =
        value && typeof value === "object" && "description" in value && typeof value.description === "string"
          ? value.description
          : `Shadcn-compatible registry ${key}`;
      const haystack = `${key} ${desc} ${valueStr}`.toLowerCase();
      if (terms.length > 0 && !terms.every((t) => haystack.includes(t))) continue;
      matches.push({
        source: "shadcn",
        id: key,
        name: key,
        description: desc,
        ...(valueStr.startsWith("https://") ? { url: valueStr } : {}),
        namespace: key.startsWith("@") ? key : undefined,
      });
    }
  }

  return matches;
}

/**
 * Searches curated local component blueprints and optionally queries verified live
 * registries when `live === true` and `config?.offline === false`.
 */
export async function lookupRegistry(
  query: string,
  options?: {
    category?: PatternCategory;
    config?: RegistryConfig;
    live?: boolean;
    fetchImpl?: typeof fetch;
  },
): Promise<RegistryLookupResult> {
  const config = options?.config;
  const offline = config?.offline ?? true;
  const patterns = searchPatterns(query, options?.category);
  const catalogMatches: RegistryMatch[] = patterns.map((p) => ({
    source: "catalog",
    id: p.id,
    name: p.name,
    description: p.description,
    category: p.category,
    installCommand: p.registryRefs[0]?.installCommand,
    url: p.registryRefs[0]?.url,
  }));

  const discoveryCommands = [
    `npx @21st-dev/cli@latest find "${query.trim() || "button"}"`,
    "npx @21st-dev/cli@latest init --client cursor",
    "npx shadcn@latest mcp init --client cursor",
  ];

  const shouldUseLive = options?.live === true && offline === false;
  if (!shouldUseLive) {
    return {
      query,
      liveUsed: false,
      offlineFallback: true,
      matches: catalogMatches,
      patterns,
      errors: [],
      discoveryCommands,
    };
  }

  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = config?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const errors: string[] = [];
  const liveMatches: RegistryMatch[] = [];
  let liveUsed = false;

  const registryUrl = config?.shadcnRegistryUrl ?? DEFAULT_SHADCN_REGISTRY_URL;
  const urlCheck = validateRegistryUrl(registryUrl);
  if (!urlCheck.ok) {
    errors.push(urlCheck.reason);
  } else {
    try {
      const response = await fetchFn(urlCheck.url.toString(), {
        method: "GET",
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`.trim());
      }
      const raw = await readTextWithLimit(response, MAX_RESPONSE_BYTES);
      const parsed = JSON.parse(raw) as unknown;
      liveMatches.push(...parseShadcnIndexMatches(parsed, query));
      liveUsed = true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      errors.push(`shadcn registry lookup failed: ${message}`);
    }
  }

  if (config?.twentyFirstEnabled) {
    const status = getRegistryStatus(config);
    const encoded = encodeURIComponent(query.trim());
    liveMatches.push({
      source: "21st-dev",
      id: `21st-search-${encoded || "all"}`,
      name: `21st.dev discovery: ${query.trim() || "components"}`,
      description: status.configured
        ? `API key detected via ${status.envVar}. Run the 21st.dev CLI or MCP server to browse and install verified component slugs.`
        : `Configure ${status.envVar} or run the 21st.dev CLI to browse community components and install via shadcn.`,
      url: `https://21st.dev/community/components?q=${encoded}`,
      installCommand: `npx @21st-dev/cli@latest find "${query.trim() || "button"}"`,
    });
  }

  return {
    query,
    liveUsed,
    offlineFallback: !liveUsed,
    matches: [...catalogMatches, ...liveMatches],
    patterns,
    errors,
    discoveryCommands,
  };
}
