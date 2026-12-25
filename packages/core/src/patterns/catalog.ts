import type {
  ComponentPattern,
  OpenRegistryInfo,
  PatternCategory,
  PatternTokenBinding,
} from "../types.js";

const S = {
  bgCanvas: {
    slot: "bg.canvas",
    candidates: ["--bg-canvas", "--background", "--canvas", "--color-background", "--color-canvas"],
    fallback: "var(--bg-canvas)",
    category: "color",
    description: "Page background surface behind cards and panels.",
  },
  bgSurface: {
    slot: "bg.surface",
    candidates: ["--bg-surface", "--surface", "--card", "--color-surface", "--color-card"],
    fallback: "var(--bg-surface)",
    category: "color",
    description: "Primary card, panel, or control surface.",
  },
  bgElevated: {
    slot: "bg.elevated",
    candidates: ["--bg-elevated", "--popover", "--surface-elevated", "--muted", "--color-muted"],
    fallback: "var(--bg-elevated)",
    category: "color",
    description: "Raised surface for hover states, dialogs, menus, and skeleton tracks.",
  },
  textPrimary: {
    slot: "text.primary",
    candidates: ["--text-primary", "--foreground", "--ink", "--card-foreground", "--color-foreground"],
    fallback: "var(--text-primary)",
    category: "color",
    description: "High-contrast primary copy and headings.",
  },
  textSecondary: {
    slot: "text.secondary",
    candidates: ["--text-secondary", "--muted-foreground", "--ink-secondary", "--color-muted-foreground"],
    fallback: "var(--text-secondary)",
    category: "color",
    description: "Supporting body copy, metadata, and table headers.",
  },
  textMuted: {
    slot: "text.muted",
    candidates: ["--text-muted", "--muted-foreground", "--subtle", "--color-subtle"],
    fallback: "var(--text-muted)",
    category: "color",
    description: "Low-emphasis labels, timestamps, and placeholders.",
  },
  borderSubtle: {
    slot: "border.subtle",
    candidates: ["--border-subtle", "--border", "--line", "--color-border"],
    fallback: "var(--border-subtle)",
    category: "color",
    description: "Hairline dividers and default container borders.",
  },
  borderStrong: {
    slot: "border.strong",
    candidates: ["--border-strong", "--input", "--ring", "--border", "--color-border-strong"],
    fallback: "var(--border-strong)",
    category: "color",
    description: "Higher-contrast borders for interactive inputs and hover edges.",
  },
  accentPrimary: {
    slot: "accent.primary",
    candidates: ["--accent-primary", "--primary", "--color-primary", "--accent", "--brand"],
    fallback: "var(--accent-primary)",
    category: "color",
    description: "Primary interactive action fill and focus ring color.",
  },
  accentInk: {
    slot: "accent.ink",
    candidates: ["--accent-ink", "--primary-foreground", "--color-primary-foreground", "--accent-foreground"],
    fallback: "var(--accent-ink)",
    category: "color",
    description: "Readable foreground text placed on top of accent.primary.",
  },
  statusDanger: {
    slot: "status.danger",
    candidates: ["--status-danger", "--destructive", "--danger", "--error", "--color-destructive"],
    fallback: "var(--status-danger)",
    category: "color",
    description: "Error borders, destructive actions, and failure indicators.",
  },
  statusOk: {
    slot: "status.ok",
    candidates: ["--status-ok", "--success", "--ok", "--positive", "--color-success"],
    fallback: "var(--status-ok)",
    category: "color",
    description: "Positive deltas, confirmations, and healthy state indicators.",
  },
  radiusMd: {
    slot: "radius.md",
    candidates: ["--radius-md", "--radius", "--radius-sm", "--radius-lg"],
    fallback: "var(--radius-md)",
    category: "radius",
    description: "Default border radius for controls, inputs, and cards.",
  },
} satisfies Record<string, PatternTokenBinding>;

/**
 * Verified open UI registry ecosystems and setup snippets.
 */
export const OPEN_REGISTRIES: readonly OpenRegistryInfo[] = [
  {
    id: "shadcn",
    name: "shadcn/ui",
    url: "https://ui.shadcn.com",
    registryUrlPattern: "https://ui.shadcn.com/r/registries.json",
    namespace: "@shadcn",
    componentsJsonEntry: "https://ui.shadcn.com/r/{name}.json",
    mcpInitCommand: "npx shadcn@latest mcp init --client cursor",
    cliDiscoveryCommand: "npx shadcn@latest add button",
    note: "Primary accessible primitive baseline built on Radix UI and Tailwind CSS.",
  },
  {
    id: "21st-dev",
    name: "21st.dev",
    url: "https://21st.dev/community/components",
    registryUrlPattern: "https://21st.dev/r/<user>/<slug>",
    namespace: "@21st",
    componentsJsonEntry: {
      url: "https://21st.dev/r/{name}",
    },
    mcpInitCommand: "npx @21st-dev/cli@latest init --client cursor",
    cliDiscoveryCommand: 'npx @21st-dev/cli@latest find "data table"',
    note: "Discover community slugs with the CLI or web search before installing with shadcn.",
  },
  {
    id: "magic-ui",
    name: "Magic UI",
    url: "https://magicui.design",
    registryUrlPattern: "https://magicui.design/r/{name}.json",
    namespace: "@magicui",
    componentsJsonEntry: "https://magicui.design/r/{name}.json",
    cliDiscoveryCommand: "npx shadcn@latest add https://magicui.design/r/magic-card.json",
    note: "High-craft marketing and spotlight card primitives compatible with shadcn CLI.",
  },
  {
    id: "origin-ui",
    name: "Origin UI",
    url: "https://originui.com",
    registryUrlPattern: "https://originui.com/r/{name}.json",
    namespace: "@originui",
    componentsJsonEntry: "https://originui.com/r/{name}.json",
    cliDiscoveryCommand: "npx shadcn@latest add https://originui.com/r/comp-01.json",
    note: "Focused form controls, inputs, and dense application UI patterns.",
  },
  {
    id: "aceternity",
    name: "Aceternity UI",
    url: "https://ui.aceternity.com",
    registryUrlPattern: "https://ui.aceternity.com/registry/{name}.json",
    namespace: "@aceternity",
    componentsJsonEntry: "https://ui.aceternity.com/registry/{name}.json",
    cliDiscoveryCommand: "npx shadcn@latest add https://ui.aceternity.com/registry/3d-card.json",
    note: "Optional showcase motion blocks; avoid on dense operational tables or forms.",
  },
  {
    id: "react-bits",
    name: "React Bits",
    url: "https://reactbits.dev",
    registryUrlPattern: "https://reactbits.dev/r/{name}.json",
    namespace: "@react-bits",
    componentsJsonEntry: "https://reactbits.dev/r/{name}.json",
    cliDiscoveryCommand: "npx shadcn@latest add https://reactbits.dev/r/SpotlightCard-JS-TW.json",
    note: "Optional interactive visual effects that should respect prefers-reduced-motion.",
  },
];

function twentyFirstRef(query: string) {
  return {
    ecosystem: "21st-dev" as const,
    name: `21st.dev search: ${query}`,
    installCommand: `npx @21st-dev/cli@latest find "${query}"`,
    url: `https://21st.dev/community/components?q=${encodeURIComponent(query)}`,
    note: 'Run "npx @21st-dev/cli@latest init --client cursor" for MCP, or install a discovered slug with npx shadcn@latest add "https://21st.dev/r/<user>/<slug>".',
  };
}

export const COMPONENT_PATTERNS: readonly ComponentPattern[] = [
  {
    id: "button",
    name: "Button",
    category: "action",
    description:
      "Accessible action button with primary, secondary, ghost, and danger variants, focus-visible ring, disabled state, and inline loading spinner.",
    tags: ["button", "cta", "action", "loading", "submit"],
    useWhen: "Triggering actions, submitting forms, or navigating with button semantics.",
    avoidWhen: "Linking directly to another route without side effects (use an anchor element).",
    accessibilityNotes: [
      "Always set type='button' unless submitting a form.",
      "Preserve focus-visible ring contrast against both canvas and surface backgrounds.",
      "Set aria-busy and disable interaction while loading to prevent double submits.",
      "Icon-only usage must supply aria-label.",
    ],
    states: ["default", "hover", "focus-visible", "disabled", "loading"],
    tokenBindings: [
      S.accentPrimary,
      S.accentInk,
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.borderSubtle,
      S.statusDanger,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "accent.ink", bgSlot: "accent.primary" },
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Button",
        installCommand: "npx shadcn@latest add button",
        url: "https://ui.shadcn.com/docs/components/button",
      },
      twentyFirstRef("button"),
    ],
    templateTsx: `import type { ButtonHTMLAttributes, ReactNode } from "react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<NonNullable<ButtonProps["variant"]>, string> = {
  primary:
    "bg-[{{accent.primary}}] text-[{{accent.ink}}] border-transparent hover:opacity-90",
  secondary:
    "bg-[{{bg.surface}}] text-[{{text.primary}}] border-[{{border.subtle}}] hover:bg-[{{bg.elevated}}]",
  ghost:
    "bg-transparent text-[{{text.primary}}] border-transparent hover:bg-[{{bg.elevated}}]",
  danger:
    "bg-[{{status.danger}}] text-[{{accent.ink}}] border-transparent hover:opacity-90",
};

const SIZE_CLASSES: Record<NonNullable<ButtonProps["size"]>, string> = {
  sm: "h-8 px-3 text-xs gap-1.5",
  md: "h-9 px-4 text-sm gap-2",
  lg: "h-10 px-5 text-sm gap-2",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  type = "button",
  className = "",
  children,
  ...props
}: ButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={\`inline-flex items-center justify-center rounded-[{{radius.md}}] border font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}] focus-visible:ring-offset-2 focus-visible:ring-offset-[{{bg.surface}}] disabled:cursor-not-allowed disabled:opacity-50 \${VARIANT_CLASSES[variant]} \${SIZE_CLASSES[size]} \${className}\`}
      {...props}
    >
      {loading && (
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none rounded-full border-2 border-current border-t-transparent"
        />
      )}
      <span>{children}</span>
    </button>
  );
}
`,
  },
  {
    id: "form-field",
    name: "Form Field",
    category: "form",
    description:
      "Labeled input wrapper linking htmlFor, hint text, inline validation error with role='alert', and disabled styling.",
    tags: ["input", "form", "field", "label", "validation", "error"],
    useWhen: "Collecting structured text input with label, helper hint, and server/client validation.",
    avoidWhen: "Building compact search bars inside toolbars without vertical label space.",
    accessibilityNotes: [
      "Associate <label htmlFor={id}> with the input id.",
      "Bind helper and error text via aria-describedby.",
      "Set aria-invalid when an error message is present and render it with role='alert'.",
    ],
    states: ["default", "focus-visible", "invalid", "disabled"],
    tokenBindings: [
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.textMuted,
      S.borderSubtle,
      S.borderStrong,
      S.accentPrimary,
      S.statusDanger,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.surface" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Input",
        installCommand: "npx shadcn@latest add input",
        url: "https://ui.shadcn.com/docs/components/input",
      },
      {
        ecosystem: "origin-ui",
        name: "Origin UI comp-01",
        installCommand: "npx shadcn@latest add https://originui.com/r/comp-01.json",
        url: "https://originui.com/r/comp-01.json",
      },
      twentyFirstRef("form input"),
    ],
    templateTsx: `import { useId, type InputHTMLAttributes } from "react";

export interface FormFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string;
}

export function FormField({
  label,
  hint,
  error,
  id,
  required = false,
  disabled = false,
  className = "",
  ...props
}: FormFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const hintId = hint ? \`\${inputId}-hint\` : undefined;
  const errorId = error ? \`\${inputId}-error\` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className="text-sm font-medium text-[{{text.primary}}]"
      >
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-[{{status.danger}}]">
            *
          </span>
        )}
      </label>
      <input
        id={inputId}
        required={required}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={\`h-9 w-full rounded-[{{radius.md}}] border bg-[{{bg.surface}}] px-3 text-sm text-[{{text.primary}}] placeholder:text-[{{text.muted}}] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}] disabled:cursor-not-allowed disabled:bg-[{{bg.elevated}}] disabled:opacity-60 \${error ? "border-[{{status.danger}}]" : "border-[{{border.strong}}]"} \${className}\`}
        {...props}
      />
      {hint && !error && (
        <p id={hintId} className="text-xs text-[{{text.secondary}}]">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-[{{status.danger}}]">
          {error}
        </p>
      )}
    </div>
  );
}
`,
  },
  {
    id: "data-table",
    name: "Data Table",
    category: "data",
    description:
      "Responsive semantic table with sticky column headers, tabular numeric alignment, loading skeleton rows, empty state, and error feedback.",
    tags: ["table", "data", "grid", "rows", "analytics", "tabular"],
    useWhen: "Comparing structured records across multiple aligned columns.",
    avoidWhen: "Displaying fewer than 3 loosely related fields on narrow cards.",
    accessibilityNotes: [
      "Use native <table>, <thead>, <tbody>, and scope='col' on header cells.",
      "Wrap tables in overflow-x-auto to preserve mobile scrollability.",
      "Apply tabular-nums to numeric columns for vertical scannability.",
    ],
    states: ["default", "loading", "empty", "error", "hover"],
    tokenBindings: [
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.borderSubtle,
      S.statusDanger,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.elevated" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Table",
        installCommand: "npx shadcn@latest add table",
        url: "https://ui.shadcn.com/docs/components/table",
      },
      twentyFirstRef("data table"),
    ],
    templateTsx: `import type { ReactNode } from "react";

export interface DataTableColumn<T> {
  key: keyof T & string;
  header: string;
  align?: "left" | "right";
  render?: (row: T) => ReactNode;
}

export interface DataTableProps<T extends { id: string }> {
  columns: DataTableColumn<T>[];
  rows: T[];
  isLoading?: boolean;
  error?: string | null;
  emptyMessage?: string;
}

export function DataTable<T extends { id: string }>({
  columns,
  rows,
  isLoading = false,
  error = null,
  emptyMessage = "No matching records found.",
}: DataTableProps<T>) {
  if (error) {
    return (
      <div
        role="alert"
        className="rounded-[{{radius.md}}] border border-[{{status.danger}}] bg-[{{bg.surface}}] p-4 text-sm text-[{{status.danger}}]"
      >
        {error}
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-[{{radius.md}}] border border-[{{border.subtle}}] bg-[{{bg.surface}}]">
      <table className="w-full border-collapse text-left text-sm">
        <thead className="border-b border-[{{border.subtle}}] bg-[{{bg.elevated}}]">
          <tr>
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={\`px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-[{{text.secondary}}] \${col.align === "right" ? "text-right" : "text-left"}\`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[{{border.subtle}}]">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <tr key={\`skeleton-\${i}\`} aria-busy="true">
                {columns.map((col) => (
                  <td key={col.key} className="px-4 py-3">
                    <div className="h-4 w-3/4 animate-pulse motion-reduce:animate-none rounded-[{{radius.md}}] bg-[{{bg.elevated}}]" />
                  </td>
                ))}
              </tr>
            ))
          ) : rows.length === 0 ? (
            <tr>
              <td
                colSpan={columns.length}
                className="px-4 py-10 text-center text-sm text-[{{text.secondary}}]"
              >
                {emptyMessage}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row.id} className="transition-colors hover:bg-[{{bg.elevated}}]">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={\`px-4 py-3 text-[{{text.primary}}] \${col.align === "right" ? "text-right tabular-nums" : "text-left"}\`}
                  >
                    {col.render ? col.render(row) : String(row[col.key] ?? "")}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
`,
  },
  {
    id: "command-palette",
    name: "Command Palette",
    category: "navigation",
    description:
      "Keyboard-first quick switcher modal with search input, listbox navigation, Escape dismiss, and empty state.",
    tags: ["command", "palette", "search", "cmdk", "keyboard", "quick-switch"],
    useWhen: "Power-user navigation and action execution across large apps.",
    avoidWhen: "Simple single-page tools with fewer than 5 actions.",
    accessibilityNotes: [
      "Render container as role='dialog' aria-modal='true' with a descriptive aria-label.",
      "Bind input to listbox options with role='listbox' and role='option'.",
      "Support ArrowDown, ArrowUp, Enter, and Escape keyboard handling.",
    ],
    states: ["open", "closed", "filtered", "active-option", "empty"],
    tokenBindings: [
      S.bgCanvas,
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.textMuted,
      S.borderSubtle,
      S.borderStrong,
      S.accentPrimary,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.surface" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Command",
        installCommand: "npx shadcn@latest add command",
        url: "https://ui.shadcn.com/docs/components/command",
      },
      twentyFirstRef("command palette"),
    ],
    templateTsx: `import { useEffect, useState } from "react";

export interface CommandItem {
  id: string;
  label: string;
  group?: string;
  shortcut?: string;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  items: CommandItem[];
  onClose: () => void;
  placeholder?: string;
}

export function CommandPalette({
  open,
  items,
  onClose,
  placeholder = "Search commands...",
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const filtered = items.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase()),
  );

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[{{bg.canvas}}]/80 px-4 pt-24 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        className="w-full max-w-lg overflow-hidden rounded-[{{radius.md}}] border border-[{{border.strong}}] bg-[{{bg.surface}}] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && filtered.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev + 1) % filtered.length);
            } else if (e.key === "ArrowUp" && filtered.length > 0) {
              e.preventDefault();
              setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
            } else if (e.key === "Enter" && filtered[activeIndex]) {
              filtered[activeIndex].onSelect();
              onClose();
            }
          }}
          placeholder={placeholder}
          aria-label="Filter commands"
          className="h-12 w-full border-b border-[{{border.subtle}}] bg-transparent px-4 text-sm text-[{{text.primary}}] placeholder:text-[{{text.muted}}] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[{{accent.primary}}]"
        />
        <ul role="listbox" aria-label="Commands" className="max-h-72 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <li className="px-3 py-8 text-center text-sm text-[{{text.secondary}}]">
              No matching commands.
            </li>
          ) : (
            filtered.map((item, idx) => (
              <li key={item.id} role="option" aria-selected={idx === activeIndex}>
                <button
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    item.onSelect();
                    onClose();
                  }}
                  className={\`flex w-full items-center justify-between rounded-[{{radius.md}}] px-3 py-2 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}] \${idx === activeIndex ? "bg-[{{bg.elevated}}] text-[{{text.primary}}]" : "text-[{{text.secondary}}]"}\`}
                >
                  <span>{item.label}</span>
                  {item.shortcut && (
                    <kbd className="rounded-[{{radius.md}}] border border-[{{border.subtle}}] px-1.5 py-0.5 font-mono text-xs text-[{{text.muted}}]">
                      {item.shortcut}
                    </kbd>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
`,
  },
  {
    id: "empty-state",
    name: "Empty State",
    category: "feedback",
    description:
      "Calm, actionable zero-data panel explaining why a list or view is empty and offering one clear primary recovery action.",
    tags: ["empty", "zero-data", "onboarding", "blank", "placeholder"],
    useWhen: "A collection, search result, or filtered table currently has zero records.",
    avoidWhen: "The request is still loading or failed with an error (show skeleton or error card).",
    accessibilityNotes: [
      "Use semantic heading hierarchy appropriate to the surrounding view.",
      "Keep the primary CTA button clearly labeled with the resulting action.",
    ],
    states: ["default", "with-action"],
    tokenBindings: [
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.borderSubtle,
      S.accentPrimary,
      S.accentInk,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.surface" },
      { fgSlot: "accent.ink", bgSlot: "accent.primary" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Card",
        installCommand: "npx shadcn@latest add card",
        url: "https://ui.shadcn.com/docs/components/card",
      },
      twentyFirstRef("empty state"),
    ],
    templateTsx: `import type { ReactNode } from "react";

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  description,
  icon,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <section
      aria-label={title}
      className="flex flex-col items-center justify-center rounded-[{{radius.md}}] border border-dashed border-[{{border.subtle}}] bg-[{{bg.surface}}] px-6 py-12 text-center"
    >
      {icon && (
        <div
          aria-hidden="true"
          className="mb-4 flex h-10 w-10 items-center justify-center rounded-[{{radius.md}}] bg-[{{bg.elevated}}] text-[{{text.secondary}}]"
        >
          {icon}
        </div>
      )}
      <h3 className="text-base font-semibold text-[{{text.primary}}]">{title}</h3>
      <p className="mt-1.5 max-w-sm text-sm text-[{{text.secondary}}]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex h-9 items-center justify-center rounded-[{{radius.md}}] bg-[{{accent.primary}}] px-4 text-sm font-medium text-[{{accent.ink}}] transition-opacity hover:opacity-90 outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}] focus-visible:ring-offset-2 focus-visible:ring-offset-[{{bg.surface}}]"
        >
          {actionLabel}
        </button>
      )}
    </section>
  );
}
`,
  },
  {
    id: "error-card",
    name: "Error Card",
    category: "feedback",
    description:
      "Actionable error boundary or request failure card with role='alert', concise diagnostic detail, and retry trigger.",
    tags: ["error", "alert", "failure", "retry", "boundary"],
    useWhen: "Recoverable data fetching failures, permission denials, or section error boundaries.",
    avoidWhen: "Transient inline form validation errors (render directly under the field).",
    accessibilityNotes: [
      "Use role='alert' so screen readers announce the failure promptly.",
      "Avoid exposing raw stack traces to end users; keep technical codes optional.",
    ],
    states: ["default", "retrying"],
    tokenBindings: [
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.borderSubtle,
      S.statusDanger,
      S.accentPrimary,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.surface" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Card",
        installCommand: "npx shadcn@latest add card",
        url: "https://ui.shadcn.com/docs/components/card",
      },
      twentyFirstRef("error card"),
    ],
    templateTsx: `export interface ErrorCardProps {
  title?: string;
  message: string;
  detail?: string;
  isRetrying?: boolean;
  onRetry?: () => void;
}

export function ErrorCard({
  title = "Unable to load data",
  message,
  detail,
  isRetrying = false,
  onRetry,
}: ErrorCardProps) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-[{{radius.md}}] border border-[{{status.danger}}] bg-[{{bg.surface}}] p-5"
    >
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-[{{text.primary}}]">{title}</h3>
        <p className="text-sm text-[{{text.secondary}}]">{message}</p>
        {detail && (
          <code className="block rounded-[{{radius.md}}] bg-[{{bg.elevated}}] px-2.5 py-1.5 font-mono text-xs text-[{{text.secondary}}]">
            {detail}
          </code>
        )}
      </div>
      {onRetry && (
        <div>
          <button
            type="button"
            disabled={isRetrying}
            aria-busy={isRetrying || undefined}
            onClick={onRetry}
            className="inline-flex h-8 items-center justify-center rounded-[{{radius.md}}] border border-[{{border.subtle}}] bg-[{{bg.elevated}}] px-3 text-xs font-medium text-[{{text.primary}}] transition-colors hover:opacity-90 outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isRetrying ? "Retrying..." : "Try again"}
          </button>
        </div>
      )}
    </div>
  );
}
`,
  },
  {
    id: "dialog",
    name: "Dialog",
    category: "overlay",
    description:
      "Accessible modal dialog with backdrop overlay, aria-labelledby title, close button with aria-label, Escape dismiss, and footer actions.",
    tags: ["modal", "dialog", "overlay", "confirm", "sheet"],
    useWhen: "Focused confirmations, destructive action checks, or short creation flows.",
    avoidWhen: "Long multi-step workflows that deserve a dedicated route.",
    accessibilityNotes: [
      "Use role='dialog', aria-modal='true', and aria-labelledby pointing to the heading.",
      "Dismiss on Escape and restore focus to the trigger element when closing.",
      "Provide an accessible aria-label on the close icon button.",
    ],
    states: ["open", "closed", "focus-visible"],
    tokenBindings: [
      S.bgCanvas,
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.borderSubtle,
      S.borderStrong,
      S.accentPrimary,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.surface" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Dialog",
        installCommand: "npx shadcn@latest add dialog",
        url: "https://ui.shadcn.com/docs/components/dialog",
      },
      twentyFirstRef("dialog modal"),
    ],
    templateTsx: `import { useEffect, useId, type ReactNode } from "react";

export interface DialogProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}

export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
  footer,
}: DialogProps) {
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[{{bg.canvas}}]/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        className="w-full max-w-md rounded-[{{radius.md}}] border border-[{{border.strong}}] bg-[{{bg.surface}}] p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 id={titleId} className="text-base font-semibold text-[{{text.primary}}]">
              {title}
            </h2>
            {description && (
              <p id={descId} className="text-sm text-[{{text.secondary}}]">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[{{radius.md}}] text-[{{text.secondary}}] transition-colors hover:bg-[{{bg.elevated}}] hover:text-[{{text.primary}}] outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}]"
          >
            <svg viewBox="0 0 16 16" className="h-4 w-4" aria-hidden="true">
              <path
                d="M4 4l8 8M12 4l-8 8"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
        <div className="mt-4 text-sm text-[{{text.primary}}]">{children}</div>
        {footer && (
          <div className="mt-6 flex items-center justify-end gap-2 border-t border-[{{border.subtle}}] pt-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
`,
  },
  {
    id: "stats-card",
    name: "Stats Card",
    category: "data",
    description:
      "Metric tile with semantic label, tabular-nums value, optional delta tone (positive/negative/neutral), and skeleton loading state.",
    tags: ["stats", "kpi", "metric", "card", "dashboard", "analytics"],
    useWhen: "Summarizing single key performance indicators in a dashboard grid.",
    avoidWhen: "Showing dense time-series trends without a companion chart.",
    accessibilityNotes: [
      "Render numbers with tabular-nums to prevent layout shift during updates.",
      "Do not rely on color alone for deltas; include explicit +/- prefix or label.",
    ],
    states: ["default", "loading", "positive-delta", "negative-delta"],
    tokenBindings: [
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.textMuted,
      S.borderSubtle,
      S.statusOk,
      S.statusDanger,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.surface" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Card",
        installCommand: "npx shadcn@latest add card",
        url: "https://ui.shadcn.com/docs/components/card",
      },
      {
        ecosystem: "magic-ui",
        name: "Magic UI Magic Card",
        installCommand: "npx shadcn@latest add https://magicui.design/r/magic-card.json",
        url: "https://magicui.design/r/magic-card.json",
        note: "Optional subtle spotlight enhancement for marketing dashboards.",
      },
      {
        ecosystem: "react-bits",
        name: "React Bits SpotlightCard",
        installCommand: "npx shadcn@latest add https://reactbits.dev/r/SpotlightCard-JS-TW.json",
        url: "https://reactbits.dev/r/SpotlightCard-JS-TW.json",
        note: "Optional pointer-reactive card surface.",
      },
      twentyFirstRef("stats card"),
    ],
    templateTsx: `export interface StatsCardProps {
  label: string;
  value: string | number;
  delta?: string;
  deltaTone?: "positive" | "negative" | "neutral";
  hint?: string;
  isLoading?: boolean;
}

const DELTA_CLASSES: Record<NonNullable<StatsCardProps["deltaTone"]>, string> = {
  positive: "text-[{{status.ok}}]",
  negative: "text-[{{status.danger}}]",
  neutral: "text-[{{text.secondary}}]",
};

export function StatsCard({
  label,
  value,
  delta,
  deltaTone = "neutral",
  hint,
  isLoading = false,
}: StatsCardProps) {
  return (
    <article className="flex flex-col gap-2 rounded-[{{radius.md}}] border border-[{{border.subtle}}] bg-[{{bg.surface}}] p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium uppercase tracking-wide text-[{{text.secondary}}]">
          {label}
        </span>
        {delta && !isLoading && (
          <span className={\`text-xs font-medium tabular-nums \${DELTA_CLASSES[deltaTone]}\`}>
            {delta}
          </span>
        )}
      </div>
      {isLoading ? (
        <div
          aria-busy="true"
          className="h-8 w-28 animate-pulse motion-reduce:animate-none rounded-[{{radius.md}}] bg-[{{bg.elevated}}]"
        />
      ) : (
        <p className="text-2xl font-semibold tracking-tight tabular-nums text-[{{text.primary}}]">
          {value}
        </p>
      )}
      {hint && <p className="text-xs text-[{{text.muted}}]">{hint}</p>}
    </article>
  );
}
`,
  },
  {
    id: "tabs",
    name: "Tabs",
    category: "navigation",
    description:
      "Horizontal tablist with keyboard arrow navigation, aria-selected state, focus-visible ring, and associated tabpanel container.",
    tags: ["tabs", "navigation", "segmented", "panel", "switcher"],
    useWhen: "Switching between 2 to 6 closely related views on the same resource.",
    avoidWhen: "Primary app navigation across unrelated sections (use a sidebar or top nav).",
    accessibilityNotes: [
      "Implement role='tablist', role='tab', role='tabpanel', aria-selected, and aria-controls.",
      "Support ArrowLeft/ArrowRight focus movement with roving tabIndex.",
    ],
    states: ["default", "selected", "focus-visible", "disabled"],
    tokenBindings: [
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.borderSubtle,
      S.accentPrimary,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.elevated" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Tabs",
        installCommand: "npx shadcn@latest add tabs",
        url: "https://ui.shadcn.com/docs/components/tabs",
      },
      twentyFirstRef("tabs"),
    ],
    templateTsx: `import { useId, type ReactNode } from "react";

export interface TabItem {
  id: string;
  label: string;
  disabled?: boolean;
  content: ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
}

export function Tabs({
  items,
  activeId,
  onChange,
  ariaLabel = "Sections",
}: TabsProps) {
  const baseId = useId();
  const activeItem = items.find((item) => item.id === activeId) ?? items[0];

  if (items.length === 0) return null;

  const handleKeyDown = (index: number, key: string) => {
    const enabled = items.filter((item) => !item.disabled);
    if (enabled.length === 0) return;
    const current = items[index];
    if (!current) return;
    const enabledPos = enabled.findIndex((item) => item.id === current.id);
    if (key === "ArrowRight") {
      const next = enabled[(enabledPos + 1) % enabled.length];
      if (next) onChange(next.id);
    } else if (key === "ArrowLeft") {
      const prev = enabled[(enabledPos - 1 + enabled.length) % enabled.length];
      if (prev) onChange(prev.id);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div
        role="tablist"
        aria-label={ariaLabel}
        className="inline-flex w-fit items-center gap-1 rounded-[{{radius.md}}] border border-[{{border.subtle}}] bg-[{{bg.elevated}}] p-1"
      >
        {items.map((item, idx) => {
          const selected = activeItem?.id === item.id;
          return (
            <button
              key={item.id}
              id={\`\${baseId}-tab-\${item.id}\`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={\`\${baseId}-panel-\${item.id}\`}
              tabIndex={selected ? 0 : -1}
              disabled={item.disabled}
              onClick={() => onChange(item.id)}
              onKeyDown={(e) => handleKeyDown(idx, e.key)}
              className={\`rounded-[{{radius.md}}] px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}] disabled:cursor-not-allowed disabled:opacity-50 \${selected ? "bg-[{{bg.surface}}] text-[{{text.primary}}] shadow-sm" : "text-[{{text.secondary}}] hover:text-[{{text.primary}}]"}\`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {activeItem && (
        <div
          id={\`\${baseId}-panel-\${activeItem.id}\`}
          role="tabpanel"
          aria-labelledby={\`\${baseId}-tab-\${activeItem.id}\`}
        >
          {activeItem.content}
        </div>
      )}
    </div>
  );
}
`,
  },
  {
    id: "skeleton-loader",
    name: "Skeleton Loader",
    category: "feedback",
    description:
      "Reduced-motion-safe placeholder skeleton block and card stack for async content loading without layout shift.",
    tags: ["skeleton", "loading", "placeholder", "shimmer", "pulse"],
    useWhen: "Initial data loads where the target layout shape is predictable.",
    avoidWhen: "Short inline button submissions (use an inline spinner instead).",
    accessibilityNotes: [
      "Wrap skeleton regions with aria-busy='true' and an sr-only status label.",
      "Disable pulse animation under prefers-reduced-motion via motion-reduce:animate-none.",
    ],
    states: ["loading"],
    tokenBindings: [S.bgSurface, S.bgElevated, S.borderSubtle, S.radiusMd],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Skeleton",
        installCommand: "npx shadcn@latest add skeleton",
        url: "https://ui.shadcn.com/docs/components/skeleton",
      },
      twentyFirstRef("skeleton loader"),
    ],
    templateTsx: `export interface SkeletonLoaderProps {
  lines?: number;
  label?: string;
  showHeader?: boolean;
}

export function SkeletonLoader({
  lines = 3,
  label = "Loading content",
  showHeader = true,
}: SkeletonLoaderProps) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className="flex flex-col gap-3 rounded-[{{radius.md}}] border border-[{{border.subtle}}] bg-[{{bg.surface}}] p-5"
    >
      <span className="sr-only">{label}</span>
      {showHeader && (
        <div className="h-5 w-1/3 animate-pulse motion-reduce:animate-none rounded-[{{radius.md}}] bg-[{{bg.elevated}}]" />
      )}
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className={\`h-4 animate-pulse motion-reduce:animate-none rounded-[{{radius.md}}] bg-[{{bg.elevated}}] \${idx === lines - 1 ? "w-2/3" : "w-full"}\`}
        />
      ))}
    </div>
  );
}
`,
  },
  {
    id: "filter-toolbar",
    name: "Filter Toolbar",
    category: "layout",
    description:
      "Compact toolbar uniting search input, status select filter, result count, and clear-filters control above tables or grids.",
    tags: ["filter", "toolbar", "search", "select", "table-header"],
    useWhen: "Scoping lists, logs, or data tables by keyword and categorical facet.",
    avoidWhen: "Complex query builders needing nested AND/OR rule groups.",
    accessibilityNotes: [
      "Provide explicit aria-label on search and select controls when labels are visually compact.",
      "Display live result counts using tabular-nums and aria-live='polite'.",
    ],
    states: ["default", "filtered", "focus-visible"],
    tokenBindings: [
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.textMuted,
      S.borderSubtle,
      S.borderStrong,
      S.accentPrimary,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.surface" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Input",
        installCommand: "npx shadcn@latest add input",
        url: "https://ui.shadcn.com/docs/components/input",
      },
      twentyFirstRef("filter toolbar"),
    ],
    templateTsx: `export interface FilterOption {
  value: string;
  label: string;
}

export interface FilterToolbarProps {
  query: string;
  onQueryChange: (value: string) => void;
  status: string;
  statusOptions: FilterOption[];
  onStatusChange: (value: string) => void;
  resultCount: number;
  onReset?: () => void;
}

export function FilterToolbar({
  query,
  onQueryChange,
  status,
  statusOptions,
  onStatusChange,
  resultCount,
  onReset,
}: FilterToolbarProps) {
  const hasFilters = query.trim().length > 0 || status !== "all";

  return (
    <div
      role="region"
      aria-label="Filter controls"
      className="flex flex-wrap items-center justify-between gap-3 rounded-[{{radius.md}}] border border-[{{border.subtle}}] bg-[{{bg.surface}}] p-3"
    >
      <div className="flex flex-1 flex-wrap items-center gap-2">
        <input
          type="search"
          aria-label="Search records"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search..."
          className="h-9 min-w-[200px] flex-1 rounded-[{{radius.md}}] border border-[{{border.strong}}] bg-[{{bg.elevated}}] px-3 text-sm text-[{{text.primary}}] placeholder:text-[{{text.muted}}] outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}]"
        />
        <select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => onStatusChange(e.target.value)}
          className="h-9 rounded-[{{radius.md}}] border border-[{{border.strong}}] bg-[{{bg.elevated}}] px-3 text-sm text-[{{text.primary}}] outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}]"
        >
          {statusOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {hasFilters && onReset && (
          <button
            type="button"
            onClick={onReset}
            className="h-9 rounded-[{{radius.md}}] px-3 text-xs font-medium text-[{{text.secondary}}] transition-colors hover:bg-[{{bg.elevated}}] hover:text-[{{text.primary}}] outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}]"
          >
            Reset
          </button>
        )}
      </div>
      <span
        aria-live="polite"
        className="text-xs font-medium tabular-nums text-[{{text.secondary}}]"
      >
        {resultCount} {resultCount === 1 ? "result" : "results"}
      </span>
    </div>
  );
}
`,
  },
  {
    id: "toast",
    name: "Toast",
    category: "feedback",
    description:
      "Compact non-blocking status notification supporting success, error, and neutral tones with accessible live region and dismiss button.",
    tags: ["toast", "notification", "snackbar", "feedback", "alert"],
    useWhen: "Confirming background saves, copies, or recoverable async failures.",
    avoidWhen: "Critical blocking errors that require user acknowledgment before proceeding.",
    accessibilityNotes: [
      "Use role='alert' for error toasts and role='status' with aria-live='polite' otherwise.",
      "Provide an accessible aria-label on the dismiss icon button.",
    ],
    states: ["default", "success", "error", "dismissed"],
    tokenBindings: [
      S.bgSurface,
      S.bgElevated,
      S.textPrimary,
      S.textSecondary,
      S.borderSubtle,
      S.accentPrimary,
      S.statusOk,
      S.statusDanger,
      S.radiusMd,
    ],
    contrastPairs: [
      { fgSlot: "text.primary", bgSlot: "bg.surface" },
      { fgSlot: "text.secondary", bgSlot: "bg.surface" },
    ],
    registryRefs: [
      {
        ecosystem: "shadcn",
        name: "shadcn/ui Sonner",
        installCommand: "npx shadcn@latest add sonner",
        url: "https://ui.shadcn.com/docs/components/sonner",
      },
      twentyFirstRef("toast notification"),
    ],
    templateTsx: `export interface ToastProps {
  title: string;
  description?: string;
  tone?: "default" | "success" | "error";
  onDismiss?: () => void;
}

const TONE_BORDER: Record<NonNullable<ToastProps["tone"]>, string> = {
  default: "border-[{{border.subtle}}]",
  success: "border-[{{status.ok}}]",
  error: "border-[{{status.danger}}]",
};

export function Toast({
  title,
  description,
  tone = "default",
  onDismiss,
}: ToastProps) {
  const isError = tone === "error";

  return (
    <div
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
      className={\`flex w-full max-w-sm items-start justify-between gap-3 rounded-[{{radius.md}}] border bg-[{{bg.surface}}] p-4 shadow-lg \${TONE_BORDER[tone]}\`}
    >
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-[{{text.primary}}]">{title}</p>
        {description && (
          <p className="text-xs text-[{{text.secondary}}]">{description}</p>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          aria-label="Dismiss notification"
          onClick={onDismiss}
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[{{radius.md}}] text-[{{text.secondary}}] transition-colors hover:bg-[{{bg.elevated}}] hover:text-[{{text.primary}}] outline-none focus-visible:ring-2 focus-visible:ring-[{{accent.primary}}]"
        >
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
            <path
              d="M4 4l8 8M12 4l-8 8"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      )}
    </div>
  );
}
`,
  },
];

/**
 * Lists curated component patterns filtered optionally by category and/or search query.
 */
export function listPatterns(filter?: {
  category?: PatternCategory;
  query?: string;
}): ComponentPattern[] {
  if (!filter) return [...COMPONENT_PATTERNS];
  const q = filter.query?.trim().toLowerCase() ?? "";
  return COMPONENT_PATTERNS.filter((pattern) => {
    if (filter.category && pattern.category !== filter.category) return false;
    if (!q) return true;
    const haystack = [
      pattern.id,
      pattern.name,
      pattern.category,
      pattern.description,
      ...pattern.tags,
    ]
      .join(" ")
      .toLowerCase();
    return q.split(/\s+/).every((term) => haystack.includes(term));
  });
}

/**
 * Returns a single pattern blueprint by exact id (case-insensitive).
 */
export function getPattern(id: string): ComponentPattern | undefined {
  const target = id.trim().toLowerCase();
  return COMPONENT_PATTERNS.find((p) => p.id.toLowerCase() === target);
}

/**
 * Searches curated patterns with relevance scoring across id, name, tags, and description.
 */
export function searchPatterns(
  query: string,
  category?: PatternCategory,
): ComponentPattern[] {
  const q = query.trim().toLowerCase();
  if (!q) return listPatterns(category ? { category } : undefined);

  const terms = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ pattern: ComponentPattern; score: number }> = [];

  for (const pattern of COMPONENT_PATTERNS) {
    if (category && pattern.category !== category) continue;
    let score = 0;
    const id = pattern.id.toLowerCase();
    const name = pattern.name.toLowerCase();
    const desc = pattern.description.toLowerCase();
    const tags = pattern.tags.map((t) => t.toLowerCase());

    if (id === q || name === q) score += 100;
    for (const term of terms) {
      if (id.includes(term)) score += 20;
      if (name.includes(term)) score += 15;
      if (tags.some((t) => t === term)) score += 12;
      else if (tags.some((t) => t.includes(term))) score += 6;
      if (pattern.category.includes(term)) score += 5;
      if (desc.includes(term)) score += 2;
    }

    if (score > 0) scored.push({ pattern, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.pattern.name.localeCompare(b.pattern.name))
    .map((entry) => entry.pattern);
}
