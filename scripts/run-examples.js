#!/usr/bin/env node
// Runs the readiness check over every example story and writes the reports to reports/.
import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import { join, basename } from "node:path";
import { runCheck } from "../src/check.js";
import { logRun, toLogEntry } from "../src/log.js";
import { renderReport } from "../src/render.js";

const dir = "examples";
await mkdir("reports", { recursive: true });
const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
const summary = [];
for (const file of files) {
  process.stdout.write(`Checking ${file}... `);
  const story = await readFile(join(dir, file), "utf8");
  const { report, meta } = await runCheck(story, `file ${file}`);
  await logRun(toLogEntry(report, meta, `file ${file}`, story));
  const name = basename(file, ".md");
  await writeFile(join("reports", `${name}.json`), JSON.stringify(report, null, 2));
  await writeFile(join("reports", `${name}.txt`), renderReport(report));
  console.log(`${report.readiness.score}/100 ${report.readiness.verdict} (risk ${report.risk.level})`);
  summary.push({ file, score: report.readiness.score, verdict: report.readiness.verdict, risk: report.risk.level });
}
console.table(summary);
