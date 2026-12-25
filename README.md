# TokenLock

Lock design tokens, component prop contracts, and WCAG 2.1 contrast rules against drift from AI coding tools and manual edits.

TokenLock extracts CSS custom properties (including Tailwind v4 `@theme inline` aliases), optional Tailwind configs, and TypeScript component prop interfaces into a deterministic `tokens.lock.json` snapshot plus a machine-readable `DESIGN.md`. It ships a CLI, an MCP server, a local Studio UI, and a composite GitHub Action.

## Requirements

- Node.js `>=20.0.0`

## Install

From GitHub Packages (add your registry line to `.npmrc` first):

```ini
@mujtabazadaii:registry=https://npm.pkg.github.com
```

```bash
npm install -g @mujtabazadaii/tokenlock-cli
```

From this repository:

```bash
npm ci
npm run build
npm test
```

Run the CLI directly from the workspace:

```bash
node packages/cli/dist/index.js help
```

Or via npm scripts:

```bash
npm run tokenlock -- help
```

## Quickstart

Initialize a lockfile and `DESIGN.md` in a target project:

```bash
tokenlock init --dir ./my-app
```

Extract tokens from a live URL instead of local stylesheets:

```bash
tokenlock init --dir ./my-app --url https://example.com
```

Check for drift:

```bash
tokenlock check --dir ./my-app
```

Audit WCAG 2.1 contrast pairs across extracted themes:

```bash
tokenlock audit --dir ./my-app
```

Preview safe auto-fixes without mutating files:

```bash
tokenlock fix --dir ./my-app --dry-run
```

Apply safe auto-fixes:

```bash
tokenlock fix --dir ./my-app
```

Launch the local web page and Studio workbench:

```bash
tokenlock studio --dir ./my-app --port 4173
```

- `http://127.0.0.1:4173/` serves the public TokenLock web page (`index.html`).
- `http://127.0.0.1:4173/studio` serves the TokenLock Studio dashboard (`studio.html`).

## CLI Commands

| Command | Flags | Behavior |
| --- | --- | --- |
| `init` | `--dir <path>`, `--url <url>`, `--agents` | Extracts tokens and component contracts; writes `tokenlock.config.json`, `tokens.lock.json`, `DESIGN.md`, and `PATTERNS.md`. With `--agents`, also writes/updates `AGENTS.md`, `CLAUDE.md`, and `.cursor/rules/tokenlock.mdc`. |
| `setup` | `--dir <path>` | Writes `PATTERNS.md` and `.cursor/rules/tokenlock.mdc`, and non-destructively upserts the TokenLock managed section in `AGENTS.md` and `CLAUDE.md`. |
| `add` | `<id\|all>`, `--dir <path>`, `--theme <name>`, `--out <file>`, `--dry-run`, `--force` | Scaffolds token-bound component TSX file(s) from researched blueprints into `src/components/`. Refuses to overwrite existing files unless `--force` is passed. |
| `check` | `--dir <path>`, `--format text\|json\|sarif\|md`, `--strict`, `--out <file>` | Scans source files and compares against `tokens.lock.json`. Exits `0` when clean, `1` on errors (or warnings with `--strict`). |
| `diff` | `--dir <path>` | Compares live tokens and components against `tokens.lock.json`. Exits `1` if the hash or entries differ. |
| `audit` | `--dir <path>`, `--format text\|json` | Evaluates WCAG 2.1 contrast ratios for semantic bg/fg pairs per theme and suggests passing foreground tokens. |
| `fix` | `--dir <path>`, `--dry-run` | Applies deterministic nearest-token replacements for `autoFixable` violations. |
| `patterns` | `--dir <path>`, `--category <name>`, `--query <text>`, `--theme <name>`, `--offline`, `--live`, `--format text\|json` | Lists or searches curated modern UI component blueprints adapted to project tokens, with open registry links. Optional positional `<query>` is also accepted. |
| `pattern` | `<id>`, `--dir <path>`, `--theme <name>`, `--format text\|json\|tsx` | Prints one token-adapted component blueprint, token bindings, accessibility notes, contrast warnings, and registry install commands. |
| `quality` | `--dir <path>`, `--format text\|json`, `--strict` | Audits React/TSX components for focus rings, disabled/loading/empty/error states, ARIA labels, raw controls, inline layout hacks, and dark-mode token usage. Exits `1` on errors (or warnings with `--strict`). |
| `mcp` | `--dir <path>` | Starts the TokenLock MCP server over stdio. Prints nothing to stdout before JSON-RPC traffic begins. |
| `studio` | `--dir <path>`, `--port <num>` | Starts the local HTTP server (default port `4173`) serving `/` (Web), `/studio` (Dashboard), and `/api/*` backed by `@mujtabazadaii/tokenlock-core`. |
| `help` | `-h`, `--help` | Prints usage and exits `0`. |
| `--version` | `-v` | Prints the CLI version and exits `0`. |

## Rules

| Rule | Default | Description |
| --- | --- | --- |
| `raw-color` | `error` | Flags raw `#hex`, `rgb()`, `hsl()`, and `oklch()` literals outside token definition files and `allowRawColorsIn`. Suggests the nearest locked token by perceptual Delta-E. |
| `arbitrary-value` | `warn` | Flags Tailwind arbitrary bracket values such as `p-[17px]`, `rounded-[9px]`, or `text-[15px]`. |
| `fabricated-var` | `error` | Flags `var(--name)` references whose custom property does not exist in extracted tokens. |
| `unknown-prop` | `error` | Flags JSX props not declared on the locked component contract, with Levenshtein suggestions for typos. |
| `invalid-prop-value` | `error` | Flags string literal JSX prop values outside the component prop's locked union values. |
| `contrast` | `warn` | Flags semantic foreground/background token pairs failing the configured `minContrastAA` ratio (default `4.5`). |

## Open Registries and `components.json`

TokenLock keeps curated blueprints usable offline by default (`registry.offline: true` in `tokenlock.config.json`). Live registry lookups run only when you pass `--live` (or `live=1` in Studio) and explicitly set `"offline": false` under `registry` in `tokenlock.config.json`.

Supported registry ecosystems:

- **shadcn/ui**: `https://ui.shadcn.com/r/{name}.json` (`@shadcn`)
- **21st.dev**: `https://21st.dev/r/<user>/<slug>` (`@21st`)
- **Magic UI**: `https://magicui.design/r/{name}.json` (`@magicui`)
- **Origin UI**: `https://originui.com/r/{name}.json` (`@originui`)
- **React Bits**: `https://reactbits.dev/r/{name}.json` (`@react-bits`)
- **Aceternity UI**: `https://ui.aceternity.com/registry/{name}.json` (`@aceternity`)

Merge the snippet returned by `tokenlock patterns --format json` (or `GET /api/patterns`) into your `components.json`:

```json
{
  "registries": {
    "@21st": {
      "url": "https://21st.dev/r/{name}"
    },
    "@magicui": "https://magicui.design/r/{name}.json",
    "@originui": "https://originui.com/r/{name}.json",
    "@aceternity": "https://ui.aceternity.com/registry/{name}.json",
    "@react-bits": "https://reactbits.dev/r/{name}.json"
  }
}
```

### Opt-in Live Registry Configuration

In `tokenlock.config.json`:

```json
{
  "registry": {
    "offline": true,
    "twentyFirstEnabled": false,
    "apiKeyEnvVar": "TWENTY_FIRST_API_KEY"
  }
}
```

Set `TWENTY_FIRST_API_KEY` only as an environment variable in your shell or CI secret store. Never commit API keys into `tokenlock.config.json` or `components.json`. TokenLock status commands (`tokenlock patterns`, `GET /api/registry/status`) report only whether the variable is configured and never return the secret value.

Common discovery commands:

```bash
npx shadcn@latest add button
npx shadcn@latest mcp init --client cursor
npx @21st-dev/cli@latest find "data table"
npx @21st-dev/cli@latest init --client cursor
```

## Make AI agents actually use these blueprints

Run `setup` once per repo so Cursor, Claude Code, Codex, and other AI editors automatically load your locked tokens, blueprint table, and registry commands:

```bash
tokenlock setup --dir .
```

This writes `PATTERNS.md` and `.cursor/rules/tokenlock.mdc` (`alwaysApply: true`), and non-destructively upserts the managed `<!-- tokenlock:start -->` / `<!-- tokenlock:end -->` section into `AGENTS.md` and `CLAUDE.md` while keeping your own instructions intact.

Scaffold a token-bound component straight into your source tree (use `--dry-run` to preview or `--force` to overwrite an existing file):

```bash
tokenlock add data-table --dir .
```

When `@mujtabazadaii/tokenlock-mcp` is connected, agents can read `tokenlock://agent-rules` and invoke the `build_ui_component` or `upgrade_legacy_component` MCP prompts to ground new or refactored UI directly in matched blueprints and locked tokens.

## MCP Setup

The MCP server exposes 9 tools, 5 resources, and 2 prompts over stdio covering the locked token set, component contracts, token-adapted blueprints, agent rules, quality audits, contrast checking, and live scanning.

### Tools

- `get_design_tokens`: list locked tokens filtered by `category` and optional `theme`
- `find_nearest_token`: match a raw color to the nearest locked token with Delta-E
- `get_component_contract`: inspect props, types, union values, and defaults for locked components
- `validate_snippet`: validate JSX, TSX, or CSS snippets against the lockfile
- `check_contrast`: compute WCAG 2.1 ratio, AA/AAA status, and a passing foreground token suggestion
- `scan_project`: run a live project scan and return drift score and violations
- `search_component_patterns`: search curated modern UI component blueprints adapted to project tokens, with optional registry lookup
- `get_component_blueprint`: return a full token-adapted TSX blueprint, bindings, contrast warnings, accessibility notes, and registry references
- `audit_component_quality`: audit a TSX/JSX snippet or the full project for focus rings, states, ARIA labels, raw controls, and inline layout hacks

### Resources

- `tokenlock://design-md`
- `tokenlock://tokens-lock`
- `tokenlock://components`
- `tokenlock://patterns`
- `tokenlock://agent-rules`

### Prompts

- `build_ui_component`: build a new token-bound UI component grounded in matched blueprints, registry commands, and verification steps
- `upgrade_legacy_component`: refactor an existing component to locked tokens, accessible states, and blueprint quality

### Cursor (`.cursor/mcp.json`)

```json
{
  "mcpServers": {
    "tokenlock": {
      "command": "node",
      "args": ["/absolute/path/to/tokenlock/packages/cli/dist/index.js", "mcp", "--dir", "/absolute/path/to/project"]
    }
  }
}
```

### Claude Code (`.mcp.json`)

```json
{
  "mcpServers": {
    "tokenlock": {
      "command": "node",
      "args": ["/absolute/path/to/tokenlock/packages/cli/dist/index.js", "mcp", "--dir", "/absolute/path/to/project"]
    }
  }
}
```

### Codex (`~/.codex/config.toml`)

```toml
[mcp_servers.tokenlock]
command = "node"
args = ["/absolute/path/to/tokenlock/packages/cli/dist/index.js", "mcp", "--dir", "/absolute/path/to/project"]
```

## GitHub Action

Use `action.yml` in a workflow to run checks, emit SARIF 2.1.0 for code scanning, and optionally post a PR comment:

```yaml
name: TokenLock
on:
  pull_request:

permissions:
  contents: read
  pull-requests: write
  security-events: write

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run TokenLock
        id: tokenlock
        uses: ./
        with:
          dir: .
          format: md
          strict: "false"
          fail-on-drift: "true"
          post-comment: "true"
          github-token: ${{ secrets.GITHUB_TOKEN }}
      - name: Upload SARIF
        if: always() && steps.tokenlock.outputs.sarif-file != ''
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: ${{ steps.tokenlock.outputs.sarif-file }}
```

### Action Inputs

| Input | Default | Description |
| --- | --- | --- |
| `dir` | `.` | Project directory to scan. |
| `format` | `md` | Report format printed by the action (`text`, `json`, `sarif`, `md`). |
| `strict` | `false` | Treat warnings as failures. |
| `fail-on-drift` | `true` | Exit non-zero on drift or violations. |
| `post-comment` | `false` | Post or update a PR comment with the Markdown report. |
| `github-token` | `${{ github.token }}` | Token for GitHub API calls when posting PR comments. |

### Action Outputs

| Output | Description |
| --- | --- |
| `drift-score` | Score from `0` to `100` (`100` means zero drift). |
| `errors` | Error violation count. |
| `warnings` | Warning violation count. |
| `sarif-file` | Path to the generated SARIF 2.1.0 report. |

## Architecture

```text
packages/
  core/     Token extractors (CSS, Tailwind config, remote URL), TSX component AST extractor,
            color/Delta-E/WCAG math, scanner, auto-fixer, lockfile hashing/diffing,
            pattern catalog/adapter, UI quality audit, registry bridge client,
            DESIGN.md/patterns generator, terminal/JSON/Markdown/SARIF reporters.
  mcp/      Stdio MCP server exposing 9 tools, 5 resources, and 2 prompts backed by @mujtabazadaii/tokenlock-core.
  cli/      Zero-dep arg parser, CLI entry point, and local Studio HTTP server/REST API.
  studio/   Static HTML/CSS/JS web page (`/`) and Studio dashboard (`/studio`) served by `tokenlock studio`.
fixtures/
  demo-app/ Sample app containing intentional token, prop, and contrast drift.
```

## Development

```bash
npm run build
npm test
npm run studio
```

## Author

Maintained by [MujtabaZadaii](https://github.com/MujtabaZadaii).
