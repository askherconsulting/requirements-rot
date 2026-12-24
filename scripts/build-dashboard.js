#!/usr/bin/env node
// Builds dashboard/index.html from the run log. Open it in any browser; it has no outside dependencies.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { readRuns, LOG_FILE } from "../src/log.js";
import { applyRiskRules } from "../src/check.js";

const here = dirname(fileURLToPath(import.meta.url));
const logFile = process.argv[2] || LOG_FILE;
const out = resolve(process.argv[3] || join(here, "..", "dashboard", "index.html"));

export function buildHtml(template, runs) {
  // Escape "<" so story text can never close the script tag.
  const data = JSON.stringify(runs).replace(/</g, "\\u003c");
  return template.replace("__RUNS__", () => data);
}

// Re-apply today's verdict rules to every logged run, so a rule change (like the "ready" rule)
// shows across the whole history. The verdict decided at the time is kept as logged_verdict.
export function rescore(entry) {
  const gaps = Array.from({ length: entry.gaps || 0 }, (_, i) => ({ blocking: i < (entry.blocking_gaps || 0) }));
  const r = applyRiskRules({ gaps, risk: { level: entry.risk }, readiness: { score: entry.score, verdict: entry.logged_verdict || entry.verdict } });
  return { ...entry, logged_verdict: entry.logged_verdict || entry.verdict, verdict: r.readiness.verdict };
}

const runs = (await readRuns(logFile)).map(rescore);
const template = await readFile(join(here, "..", "dashboard", "template.html"), "utf8");
await writeFile(out, buildHtml(template, runs));
console.log(`Dashboard built from ${runs.length} runs: ${out}`);
