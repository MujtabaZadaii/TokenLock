import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type {
  ComponentContract,
  DesignToken,
  Lockfile,
  TokenDiff,
  TokenDiffItem,
} from "./types.js";

export const LOCKFILE_FILENAME = "tokens.lock.json";

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      const val = record[key];
      if (val !== undefined) {
        sorted[key] = canonicalize(val);
      }
    }
    return sorted;
  }
  return value;
}

/**
 * Deterministic canonical JSON stringification with recursively sorted object keys.
 */
export function canonicalJson(value: unknown, pretty = false): string {
  return JSON.stringify(canonicalize(value), null, pretty ? 2 : 0);
}

function sortTokens(tokens: DesignToken[]): DesignToken[] {
  return [...tokens].sort((a, b) => {
    const t = a.theme.localeCompare(b.theme);
    if (t !== 0) return t;
    const n = a.name.localeCompare(b.name);
    if (n !== 0) return n;
    return a.source.localeCompare(b.source);
  });
}

function sortComponents(components: ComponentContract[]): ComponentContract[] {
  return [...components]
    .map((c) => ({
      ...c,
      props: [...c.props].sort((a, b) => a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Computes a deterministic SHA-256 hash over themes, tokens, and component contracts.
 * Line numbers and timestamps are excluded so harmless formatting shifts do not break the lock.
 */
export function computeTokenHash(
  tokens: DesignToken[],
  components: ComponentContract[] = [],
  themes: string[] = [],
): string {
  const normalizedTokens = sortTokens(tokens).map((t) => ({
    name: t.name,
    value: t.value,
    resolvedValue: t.resolvedValue,
    theme: t.theme,
    category: t.category,
    utility: t.utility,
  }));

  const normalizedComponents = sortComponents(components).map((c) => ({
    name: c.name,
    exportType: c.exportType,
    props: c.props.map((p) => ({
      name: p.name,
      type: p.type,
      required: p.required,
      values: p.values ? [...p.values].sort() : undefined,
      defaultValue: p.defaultValue,
    })),
  }));

  const normalizedThemes = [...new Set(themes)].sort();

  const payload = canonicalJson({
    themes: normalizedThemes,
    tokens: normalizedTokens,
    components: normalizedComponents,
  });

  return createHash("sha256").update(payload, "utf8").digest("hex");
}

export function createLockfile(params: {
  source: string;
  themes: string[];
  tokens: DesignToken[];
  components: ComponentContract[];
  generatedAt?: string;
}): Lockfile {
  const sortedThemes = [...new Set(params.themes)].sort();
  const sortedTokens = sortTokens(params.tokens);
  const sortedComponents = sortComponents(params.components);
  const hash = computeTokenHash(sortedTokens, sortedComponents, sortedThemes);

  return {
    schemaVersion: 1,
    hash,
    generatedAt: params.generatedAt ?? new Date().toISOString(),
    source: params.source,
    themes: sortedThemes,
    tokens: sortedTokens,
    components: sortedComponents,
  };
}

export async function writeLockfile(dir: string, lockfile: Lockfile): Promise<string> {
  const target = path.join(dir, LOCKFILE_FILENAME);
  const content = `${canonicalJson(lockfile, true)}\n`;
  await writeFile(target, content, "utf8");
  return target;
}

export async function readLockfile(dir: string): Promise<Lockfile | null> {
  const target = path.join(dir, LOCKFILE_FILENAME);
  try {
    const raw = await readFile(target, "utf8");
    const parsed = JSON.parse(raw) as Partial<Lockfile>;
    if (
      parsed.schemaVersion !== 1 ||
      typeof parsed.hash !== "string" ||
      !Array.isArray(parsed.tokens) ||
      !Array.isArray(parsed.components)
    ) {
      throw new Error(`Invalid lockfile schema in ${target}`);
    }
    return parsed as Lockfile;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

/**
 * Diffs live extracted tokens against a saved lockfile.
 */
export function diffAgainstLockfile(
  lockfile: Lockfile,
  currentTokens: DesignToken[],
  currentComponents: ComponentContract[] = lockfile.components,
  currentThemes: string[] = [...new Set(currentTokens.map((t) => t.theme))],
): TokenDiff {
  const currentHash = computeTokenHash(currentTokens, currentComponents, currentThemes);
  const hashMatch = currentHash === lockfile.hash;

  const keyFor = (t: DesignToken): string => `${t.theme}::${t.name}`;
  const lockedMap = new Map<string, DesignToken>();
  const currentMap = new Map<string, DesignToken>();

  for (const t of lockfile.tokens) lockedMap.set(keyFor(t), t);
  for (const t of currentTokens) currentMap.set(keyFor(t), t);

  const items: TokenDiffItem[] = [];
  let added = 0;
  let removed = 0;
  let changed = 0;

  for (const [key, curr] of currentMap) {
    const prev = lockedMap.get(key);
    if (!prev) {
      added += 1;
      items.push({
        status: "added",
        name: curr.name,
        theme: curr.theme,
        after: curr.resolvedValue ?? curr.value,
        category: curr.category,
      });
    } else {
      const prevVal = prev.resolvedValue ?? prev.value;
      const currVal = curr.resolvedValue ?? curr.value;
      if (prev.value !== curr.value || prevVal !== currVal) {
        changed += 1;
        items.push({
          status: "changed",
          name: curr.name,
          theme: curr.theme,
          before: prevVal,
          after: currVal,
          category: curr.category,
        });
      }
    }
  }

  for (const [key, prev] of lockedMap) {
    if (!currentMap.has(key)) {
      removed += 1;
      items.push({
        status: "removed",
        name: prev.name,
        theme: prev.theme,
        before: prev.resolvedValue ?? prev.value,
        category: prev.category,
      });
    }
  }

  items.sort((a, b) => {
    const s = a.status.localeCompare(b.status);
    if (s !== 0) return s;
    const t = a.theme.localeCompare(b.theme);
    if (t !== 0) return t;
    return a.name.localeCompare(b.name);
  });

  return {
    hashMatch,
    lockedHash: lockfile.hash,
    currentHash,
    items,
    summary: { added, removed, changed },
  };
}
