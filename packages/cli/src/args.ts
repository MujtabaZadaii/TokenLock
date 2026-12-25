export type OutputFormat = "text" | "json" | "sarif" | "md" | "tsx";

export interface ParsedArgs {
  command: string;
  subarg?: string;
  positionals: string[];
  dir?: string;
  url?: string;
  format?: OutputFormat;
  category?: string;
  query?: string;
  theme?: string;
  offline: boolean;
  live: boolean;
  strict: boolean;
  dryRun: boolean;
  agents: boolean;
  force: boolean;
  port?: number;
  out?: string;
  failOnDrift: boolean;
  help: boolean;
  version: boolean;
  errors: string[];
}

const VALID_FORMATS = new Set<OutputFormat>(["text", "json", "sarif", "md", "tsx"]);

const VALUE_FLAGS = new Set([
  "--dir",
  "--url",
  "--format",
  "--port",
  "--out",
  "--category",
  "--query",
  "--theme",
]);

const BOOLEAN_FLAGS = new Set([
  "--strict",
  "--dry-run",
  "--agents",
  "--force",
  "--fail-on-drift",
  "--offline",
  "--live",
  "--help",
  "-h",
  "--version",
  "-v",
]);

function splitFlag(arg: string): { name: string; inlineValue?: string } {
  const eq = arg.indexOf("=");
  if (eq === -1) {
    return { name: arg };
  }
  return {
    name: arg.slice(0, eq),
    inlineValue: arg.slice(eq + 1),
  };
}

export function parseArgs(argv: string[]): ParsedArgs {
  const result: ParsedArgs = {
    command: "",
    positionals: [],
    offline: false,
    live: false,
    strict: false,
    dryRun: false,
    agents: false,
    force: false,
    failOnDrift: false,
    help: false,
    version: false,
    errors: [],
  };

  let afterDoubleDash = false;

  for (let i = 0; i < argv.length; i++) {
    const raw = argv[i];
    if (raw === undefined) continue;

    if (afterDoubleDash) {
      result.positionals.push(raw);
      continue;
    }

    if (raw === "--") {
      afterDoubleDash = true;
      continue;
    }

    if (raw.startsWith("-")) {
      const { name, inlineValue } = splitFlag(raw);

      if (BOOLEAN_FLAGS.has(name)) {
        if (inlineValue !== undefined) {
          result.errors.push(`Flag ${name} does not accept a value.`);
          continue;
        }
        switch (name) {
          case "--strict":
            result.strict = true;
            break;
          case "--dry-run":
            result.dryRun = true;
            break;
          case "--agents":
            result.agents = true;
            break;
          case "--force":
            result.force = true;
            break;
          case "--fail-on-drift":
            result.failOnDrift = true;
            break;
          case "--offline":
            result.offline = true;
            break;
          case "--live":
            result.live = true;
            break;
          case "--help":
          case "-h":
            result.help = true;
            break;
          case "--version":
          case "-v":
            result.version = true;
            break;
        }
        continue;
      }

      if (VALUE_FLAGS.has(name)) {
        let value = inlineValue;
        if (value === undefined) {
          const next = argv[i + 1];
          if (next === undefined || next.startsWith("-")) {
            result.errors.push(`Flag ${name} requires a value.`);
            continue;
          }
          value = next;
          i++;
        }

        if (value.length === 0) {
          result.errors.push(`Flag ${name} requires a non-empty value.`);
          continue;
        }

        switch (name) {
          case "--dir":
            result.dir = value;
            break;
          case "--url":
            result.url = value;
            break;
          case "--category":
            result.category = value;
            break;
          case "--query":
            result.query = value;
            break;
          case "--theme":
            result.theme = value;
            break;
          case "--format":
            if (!VALID_FORMATS.has(value as OutputFormat)) {
              result.errors.push(
                `Invalid --format value "${value}". Expected one of: text, json, sarif, md, tsx.`,
              );
            } else {
              result.format = value as OutputFormat;
            }
            break;
          case "--port": {
            const parsed = Number.parseInt(value, 10);
            if (!Number.isInteger(parsed) || String(parsed) !== value || parsed < 0 || parsed > 65535) {
              result.errors.push(`Invalid --port value "${value}". Expected an integer between 0 and 65535.`);
            } else {
              result.port = parsed;
            }
            break;
          }
          case "--out":
            result.out = value;
            break;
        }
        continue;
      }

      result.errors.push(`Unknown flag: ${name}`);
      continue;
    }

    result.positionals.push(raw);
  }

  result.command = result.positionals[0] ?? "";
  if (result.positionals.length > 0) {
    result.positionals = result.positionals.slice(1);
  }
  if (result.positionals.length > 0) {
    result.subarg = result.positionals[0];
  }

  return result;
}
