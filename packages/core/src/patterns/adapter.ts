import { checkContrast } from "../scanner.js";
import type {
  AdaptedPattern,
  ComponentPattern,
  ContrastResult,
  DesignToken,
  PatternCategory,
  ResolvedPatternToken,
} from "../types.js";
import { listPatterns } from "./catalog.js";

function findBestToken(
  candidates: string[],
  tokens: DesignToken[],
  preferredTheme?: string,
): DesignToken | undefined {
  const tiers: Array<(t: DesignToken) => boolean> = [];
  if (preferredTheme) {
    tiers.push((t) => t.theme === preferredTheme);
  }
  tiers.push((t) => t.theme === "default" || t.theme === "root" || t.theme === ":root");
  tiers.push((t) => t.theme === "theme");
  tiers.push(() => true);

  for (const matchesTier of tiers) {
    const tierTokens = tokens.filter(matchesTier);
    if (tierTokens.length === 0) continue;
    for (const name of candidates) {
      const exact = tierTokens.find((t) => t.name === name);
      if (exact) return exact;
    }
  }
  return undefined;
}

/**
 * Adapts a component pattern blueprint to a project's locked design tokens.
 * Replaces every `{{slot}}` placeholder with `var(--token-name)` (or a CSS variable
 * fallback when unmatched), records missing slots, and flags AA contrast warnings.
 */
export function adaptPatternToTokens(
  pattern: ComponentPattern,
  tokens: DesignToken[],
  theme?: string,
): AdaptedPattern {
  const effectiveTheme =
    theme ??
    tokens.find((t) => t.theme === "default" || t.theme === "root" || t.theme === ":root")?.theme ??
    tokens[0]?.theme ??
    "default";

  const resolvedTokens: ResolvedPatternToken[] = [];
  const missingSlots: string[] = [];
  const slotToVar = new Map<string, string>();
  const slotToResolved = new Map<string, ResolvedPatternToken>();

  for (const binding of pattern.tokenBindings) {
    const matched = findBestToken(binding.candidates, tokens, theme);
    if (matched) {
      const cssVar = `var(${matched.name})`;
      const entry: ResolvedPatternToken = {
        slot: binding.slot,
        tokenName: matched.name,
        cssVar,
        value: matched.value,
        resolvedValue: matched.resolvedValue ?? matched.value,
        theme: matched.theme,
        matched: true,
      };
      resolvedTokens.push(entry);
      slotToVar.set(binding.slot, cssVar);
      slotToResolved.set(binding.slot, entry);
    } else {
      const entry: ResolvedPatternToken = {
        slot: binding.slot,
        tokenName: null,
        cssVar: binding.fallback,
        value: null,
        resolvedValue: null,
        theme: null,
        matched: false,
      };
      resolvedTokens.push(entry);
      missingSlots.push(binding.slot);
      slotToVar.set(binding.slot, binding.fallback);
      slotToResolved.set(binding.slot, entry);
    }
  }

  const code = pattern.templateTsx.replace(/\{\{([a-zA-Z0-9._-]+)\}\}/g, (full, slot: string) => {
    return slotToVar.get(slot) ?? full;
  });

  const contrastWarnings: ContrastResult[] = [];
  const pairs = pattern.contrastPairs ?? [];
  for (const pair of pairs) {
    const fg = slotToResolved.get(pair.fgSlot);
    const bg = slotToResolved.get(pair.bgSlot);
    if (!fg?.matched || !bg?.matched || !fg.tokenName || !bg.tokenName) continue;
    const result = checkContrast(fg.tokenName, bg.tokenName, tokens, 4.5, effectiveTheme);
    if (result && !result.aaNormal) {
      contrastWarnings.push(result);
    }
  }

  return {
    patternId: pattern.id,
    name: pattern.name,
    category: pattern.category,
    theme: effectiveTheme,
    code,
    resolvedTokens,
    missingSlots,
    contrastWarnings,
    registryRefs: pattern.registryRefs,
    accessibilityNotes: pattern.accessibilityNotes,
    states: pattern.states,
  };
}

/**
 * Adapts all matching curated patterns to the provided project tokens.
 */
export function adaptAllPatterns(
  tokens: DesignToken[],
  theme?: string,
  filter?: { category?: PatternCategory; query?: string },
): AdaptedPattern[] {
  return listPatterns(filter).map((pattern) => adaptPatternToTokens(pattern, tokens, theme));
}
