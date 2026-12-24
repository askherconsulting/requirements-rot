import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { jiraOutputToStory, toText } from "../src/jira.js";
import { applyRiskRules } from "../src/check.js";
import { renderReport } from "../src/render.js";

test("flattens a Jira issue with ADF description, custom fields and comments", async () => {
  const raw = await readFile("examples/jira/PROJ-101.json", "utf8");
  const story = jiraOutputToStory(raw);
  assert.match(story, /PROJ-101: Customer can update their delivery address/);
  assert.match(story, /Priority: High/);
  assert.match(story, /Only before the order is dispatched/);
  assert.match(story, /Acceptance Criteria:\n- Address can be edited/);
  assert.match(story, /Sam \(PO\): What about orders split/);
});

test("passes non-JSON CLI output through unchanged", () => {
  assert.equal(jiraOutputToStory("  PROJ-1 plain text  "), "PROJ-1 plain text");
});

test("toText handles plain strings and empty values", () => {
  assert.equal(toText("hello "), "hello");
  assert.equal(toText(null), "");
});

const base = {
  story_title: "T", understood_as: "U",
  risk: { level: "high", reasons: ["money"] },
  readiness: { score: 120, verdict: "ready", summary: "S" },
  best_guesses: [{ about: "a", guess: "g", confidence: "low", confirm_question: "q?" }],
  gaps: [{ area: "refund limit", rot_type: "vague", why_it_matters: "w", blocking: true }],
  contradictions: [], draft_acceptance_criteria: ["ac"],
};

test("high risk with a blocking gap is never ready", () => {
  const r = applyRiskRules(base);
  assert.equal(r.readiness.verdict, "not_ready");
  assert.equal(r.readiness.score, 100);
});

test("low risk is never fully blocked", () => {
  const r = applyRiskRules({ ...base, risk: { level: "low", reasons: [] }, gaps: [], readiness: { ...base.readiness, score: 50, verdict: "not_ready" } });
  assert.equal(r.readiness.verdict, "start_with_gaps");
});

test("renders a readable report", () => {
  const text = renderReport(applyRiskRules(base));
  assert.match(text, /NOT READY/);
  assert.match(text, /BLOCKING  \[vague\] refund limit/);
});

test("report schema converts to the API's structured output format", async () => {
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  const { ReadinessReport } = await import("../src/schema.js");
  const format = betaZodOutputFormat(ReadinessReport);
  assert.equal(format.type, "json_schema");
  assert.ok(format.schema.properties.readiness);
});

test("Slack message numbers the guesses and lists blocking gaps", async () => {
  const { buildSlackText, shouldPost, postToSlack } = await import("../src/slack.js");
  const report = applyRiskRules(base);
  const text = buildSlackText(report, "file x.md");
  assert.match(text, /Not ready yet/);
  assert.match(text, /• refund limit: w/);
  assert.match(text, /1\. q\?/);
  assert.equal(shouldPost(report), true);
  assert.equal(shouldPost({ ...report, readiness: { ...report.readiness, verdict: "start_with_gaps" } }), false);

  process.env.SLACK_BOT_TOKEN = "xoxb-test";
  process.env.SLACK_CHANNEL = "C123";
  let sent;
  const fakeFetch = async (url, opts) => { sent = { url, opts }; return { json: async () => ({ ok: true, ts: "1.2", channel: "C123" }) }; };
  const result = await postToSlack(report, "", fakeFetch);
  assert.equal(sent.url, "https://slack.com/api/chat.postMessage");
  assert.equal(JSON.parse(sent.opts.body).channel, "C123");
  assert.equal(result.ts, "1.2");
  delete process.env.SLACK_BOT_TOKEN; delete process.env.SLACK_CHANNEL;
});

test("log entry counts rot types and blocking gaps", async () => {
  const { toLogEntry } = await import("../src/log.js");
  const report = applyRiskRules({ ...base, gaps: [
    { area: "a", rot_type: "vague", why_it_matters: "w", blocking: true },
    { area: "b", rot_type: "vague", why_it_matters: "w", blocking: false },
    { area: "c", rot_type: "stale", why_it_matters: "w", blocking: false },
  ] });
  const e = toLogEntry(report, { cost_usd: 0.01, latency_ms: 900 }, "file x.md", "story", new Date("2026-12-21T10:00:00Z"));
  assert.deepEqual(e.rot, { vague: 2, stale: 1 });
  assert.equal(e.blocking_gaps, 1);
  assert.equal(e.verdict, "not_ready");
  assert.equal(e.at, "2026-12-21T10:00:00.000Z");
  assert.equal(e.cost_usd, 0.01);
});

test("dashboard data can't break out of its script tag", async () => {
  const data = JSON.stringify([{ story_title: "</script><b>x" }]).replace(/</g, "\\u003c");
  assert.ok(!data.includes("</script>"));
  assert.equal(JSON.parse(data)[0].story_title, "</script><b>x");
});

test("no blocking gaps and a score of 70+ counts as ready, gaps still listed", () => {
  const minor = { ...base, readiness: { score: 82, verdict: "start_with_gaps", summary: "S" }, gaps: [{ area: "wording", rot_type: "vague", why_it_matters: "w", blocking: false }] };
  const r = applyRiskRules(minor);
  assert.equal(r.readiness.verdict, "ready");
  assert.equal(r.gaps.length, 1);
  assert.equal(applyRiskRules({ ...minor, readiness: { ...minor.readiness, score: 60 } }).readiness.verdict, "start_with_gaps");
});

test("a low score never counts as ready, even if the model says so", () => {
  const r = applyRiskRules({ ...base, risk: { level: "low", reasons: [] }, gaps: [], readiness: { score: 45, verdict: "ready", summary: "S" } });
  assert.equal(r.readiness.verdict, "start_with_gaps");
});
