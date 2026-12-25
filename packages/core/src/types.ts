export type TokenCategory =
  | "color"
  | "spacing"
  | "radius"
  | "font"
  | "shadow"
  | "other";

export type RuleSeverity = "error" | "warn" | "off";

export type ViolationRule =
  | "raw-color"
  | "arbitrary-value"
  | "fabricated-var"
  | "unknown-prop"
  | "invalid-prop-value"
  | "contrast";

export interface DesignToken {
  name: string;
  value: string;
  resolvedValue?: string;
  theme: string;
  category: TokenCategory;
  source: string;
  line: number;
  utility?: string;
}

export interface ComponentProp {
  name: string;
  type: string;
  required: boolean;
  values?: string[];
  defaultValue?: string;
  description?: string;
}

export interface ComponentContract {
  name: string;
  file: string;
  line: number;
  props: ComponentProp[];
  exportType: "named-function" | "named-const" | "default-function" | "default-const";
}

export interface Lockfile {
  schemaVersion: 1;
  hash: string;
  generatedAt: string;
  source: string;
  themes: string[];
  tokens: DesignToken[];
  components: ComponentContract[];
}

export interface TokenLockRules {
  rawColor: RuleSeverity;
  arbitraryValue: RuleSeverity;
  fabricatedVar: RuleSeverity;
  unknownProp: RuleSeverity;
  invalidPropValue: RuleSeverity;
  contrast: RuleSeverity;
}

export interface TokenLockConfig {
  include: string[];
  exclude: string[];
  tokenFiles: string[];
  componentDirs: string[];
  allowRawColorsIn: string[];
  rules: TokenLockRules;
  minContrastAA: number;
  maxDeltaE: number;
  url?: string;
  registry?: RegistryConfig;
  quality?: ComponentQualityConfig;
}

export interface Violation {
  rule: ViolationRule;
  severity: "error" | "warn";
  file: string;
  line: number;
  column: number;
  message: string;
  found: string;
  suggestion?: string;
  replacement?: string;
  deltaE?: number;
  snippet?: string;
  autoFixable: boolean;
}

export interface ContrastResult {
  theme: string;
  fgToken: string;
  fgValue: string;
  bgToken: string;
  bgValue: string;
  ratio: number;
  aaNormal: boolean;
  aaLarge: boolean;
  aaaNormal: boolean;
  aaaLarge: boolean;
  suggestedFg?: string;
}

export interface TokenDiffItem {
  status: "added" | "removed" | "changed";
  name: string;
  theme: string;
  before?: string;
  after?: string;
  category: TokenCategory;
}

export interface TokenDiff {
  hashMatch: boolean;
  lockedHash: string;
  currentHash: string;
  items: TokenDiffItem[];
  summary: {
    added: number;
    removed: number;
    changed: number;
  };
}

export interface ScanSummary {
  errors: number;
  warnings: number;
  totalViolations: number;
  autoFixable: number;
  filesScanned: number;
  contrastFailures: number;
  driftScore: number;
}

export interface ScanResult {
  dir: string;
  config: TokenLockConfig;
  hash: string;
  themes: string[];
  tokens: DesignToken[];
  components: ComponentContract[];
  violations: Violation[];
  contrast: ContrastResult[];
  summary: ScanSummary;
}

export interface FixChange {
  file: string;
  line: number;
  from: string;
  to: string;
  rule: ViolationRule;
}

export interface FixResult {
  filesModified: number;
  replacements: number;
  changes: FixChange[];
}

export interface RgbaColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface LabColor {
  L: number;
  a: number;
  b: number;
}

export interface NearestColorMatch {
  token: DesignToken;
  hex: string;
  deltaE: number;
  exact: boolean;
}

export interface ScanOptions {
  config?: Partial<TokenLockConfig>;
  lockfile?: Lockfile;
  url?: string;
}

export interface FixOptions {
  dryRun?: boolean;
  config?: Partial<TokenLockConfig>;
  lockfile?: Lockfile;
}

export type PatternCategory =
  | "action"
  | "form"
  | "data"
  | "navigation"
  | "feedback"
  | "overlay"
  | "layout";

export type PatternEcosystem =
  | "shadcn"
  | "21st-dev"
  | "magic-ui"
  | "origin-ui"
  | "aceternity"
  | "react-bits";

export interface PatternRegistryRef {
  ecosystem: PatternEcosystem;
  name: string;
  installCommand: string;
  url: string;
  note?: string;
}

export interface OpenRegistryInfo {
  id: PatternEcosystem;
  name: string;
  url: string;
  registryUrlPattern: string;
  namespace: string;
  componentsJsonEntry: string | { url: string; headers?: Record<string, string> };
  mcpInitCommand?: string;
  cliDiscoveryCommand?: string;
  note: string;
}

export interface PatternTokenBinding {
  slot: string;
  candidates: string[];
  fallback: string;
  category: TokenCategory;
  description: string;
}

export interface PatternContrastPair {
  fgSlot: string;
  bgSlot: string;
}

export interface ComponentPattern {
  id: string;
  name: string;
  category: PatternCategory;
  description: string;
  tags: string[];
  useWhen: string;
  avoidWhen: string;
  accessibilityNotes: string[];
  states: string[];
  tokenBindings: PatternTokenBinding[];
  contrastPairs?: PatternContrastPair[];
  registryRefs: PatternRegistryRef[];
  templateTsx: string;
}

export interface ResolvedPatternToken {
  slot: string;
  tokenName: string | null;
  cssVar: string;
  value: string | null;
  resolvedValue: string | null;
  theme: string | null;
  matched: boolean;
}

export interface AdaptedPattern {
  patternId: string;
  name: string;
  category: PatternCategory;
  theme: string;
  code: string;
  resolvedTokens: ResolvedPatternToken[];
  missingSlots: string[];
  contrastWarnings: ContrastResult[];
  registryRefs: PatternRegistryRef[];
  accessibilityNotes: string[];
  states: string[];
}

export type QualityRuleId =
  | "unstyled-raw-control"
  | "missing-focus-visible"
  | "missing-disabled-state"
  | "missing-loading-state"
  | "missing-empty-state"
  | "missing-error-state"
  | "inline-layout-hack"
  | "missing-aria-label"
  | "missing-dark-mode-token";

export type QualitySeverity = "error" | "warn" | "info";

export type QualityRuleSeverity = RuleSeverity | "info";

export interface QualityFinding {
  rule: QualityRuleId;
  severity: QualitySeverity;
  file: string;
  line: number;
  column: number;
  message: string;
  found: string;
  suggestion: string;
  snippet?: string;
}

export interface QualitySummary {
  score: number;
  errors: number;
  warnings: number;
  info: number;
  totalFindings: number;
  filesScanned: number;
  byRule: Partial<Record<QualityRuleId, number>>;
}

export interface QualityAuditResult {
  dir: string;
  themes: string[];
  findings: QualityFinding[];
  summary: QualitySummary;
}

export interface ComponentQualityConfig {
  rules?: Partial<Record<QualityRuleId, QualityRuleSeverity>>;
  include?: string[];
  exclude?: string[];
}

export interface RegistryConfig {
  offline?: boolean;
  timeoutMs?: number;
  shadcnRegistryUrl?: string;
  twentyFirstEnabled?: boolean;
  apiKeyEnvVar?: string;
}

export interface RegistryStatus {
  configured: boolean;
  envVar: string;
  offline: boolean;
  shadcnRegistryUrl: string;
  twentyFirstEnabled: boolean;
}

export interface RegistryMatch {
  source: "catalog" | "shadcn" | "21st-dev";
  id: string;
  name: string;
  description: string;
  url?: string;
  installCommand?: string;
  namespace?: string;
  category?: PatternCategory;
}

export interface RegistryLookupResult {
  query: string;
  liveUsed: boolean;
  offlineFallback: boolean;
  matches: RegistryMatch[];
  patterns: ComponentPattern[];
  errors: string[];
  discoveryCommands: string[];
}
