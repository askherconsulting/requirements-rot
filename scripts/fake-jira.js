#!/usr/bin/env node
// Stand-in for a read-only Jira CLI, for trying the --jira path without Jira.
// Usage: JIRA_VIEW_CMD="node scripts/fake-jira.js {key}" node src/cli.js --jira PROJ-101
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const key = process.argv[2];
const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "examples", "jira");
try {
  process.stdout.write(await readFile(join(dir, `${key}.json`), "utf8"));
} catch {
  console.error(`No example issue called ${key} in examples/jira`);
  process.exit(1);
}
