import { appendFile, mkdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";

// Every readiness run is appended as one JSON line to runs/runs.jsonl (local only).
// The dashboard is built from this file. Turn off with --no-log.
export const LOG_DIR = process.env.READINESS_LOG_DIR || "runs";
export const LOG_FILE = join(LOG_DIR, "runs.jsonl");

export function toLogEntry(report, meta, source, story, now = new Date()) {
  const rot = {};
  for (const g of report.gaps) rot[g.rot_type || "unknown"] = (rot[g.rot_type || "unknown"] || 0) + 1;
  return {
    at: now.toISOString(),
    source,
    story_id: createHash("sha1").update(source).digest("hex").slice(0, 10),
    story_hash: createHash("sha1").update(story).digest("hex").slice(0, 10),
    story_title: report.story_title,
    risk: report.risk.level,
    score: report.readiness.score,
    verdict: report.readiness.verdict,
    gaps: report.gaps.length,
    blocking_gaps: report.gaps.filter((g) => g.blocking).length,
    guesses: report.best_guesses.length,
    contradictions: report.contradictions.length,
    rot,
    blocking_areas: report.gaps.filter((g) => g.blocking).map((g) => g.area),
    ...meta,
  };
}

export async function logRun(entry) {
  await mkdir(LOG_DIR, { recursive: true });
  await appendFile(LOG_FILE, JSON.stringify(entry) + "\n");
}

export async function readRuns(file = LOG_FILE) {
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch {
    return [];
  }
  return text
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => {
      try { return JSON.parse(l); } catch { return null; }
    })
    .filter(Boolean);
}
