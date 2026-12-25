#!/usr/bin/env node
import path from "node:path";
import { startTokenLockMcpServer } from "./server.js";

function parseDirArg(argv: string[]): string {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--dir") {
      const value = argv[i + 1];
      if (!value || value.startsWith("-")) {
        throw new Error("Missing path value for --dir");
      }
      return path.resolve(value);
    }
    if (arg && arg.startsWith("--dir=")) {
      const value = arg.slice("--dir=".length);
      if (!value) {
        throw new Error("Missing path value for --dir");
      }
      return path.resolve(value);
    }
  }
  return process.cwd();
}

async function main(): Promise<void> {
  const dir = parseDirArg(process.argv.slice(2));
  await startTokenLockMcpServer(dir);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`tokenlock-mcp: ${message}`);
  process.exit(1);
});
