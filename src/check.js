import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ReadinessReport } from "./schema.js";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt.js";

export const MODEL = process.env.READINESS_MODEL || "claude-opus-5-5";

// Claude Opus 5.5 list prices, US$ per million tokens. Used for the dashboard's cost estimate.
const PRICES = { "claude-opus-5-5": { input: 4, output: 20 } };

// Runs one readiness check. Returns the parsed report.
export async function checkStory(story, sourceLabel = "pasted text", client = new Anthropic()) {
  return (await runCheck(story, sourceLabel, client)).report;
}

// Same as checkStory, plus run details (tokens, cost, time) for logging.
export async function runCheck(story, sourceLabel = "pasted text", client = new Anthropic()) {
  const started = Date.now();
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    // If a safety classifier declines, the API retries on a suitable fallback model in the same call.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: {
      effort: process.env.READINESS_EFFORT || "medium",
      format: betaZodOutputFormat(ReadinessReport),
    },
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: buildUserMessage(story, sourceLabel) }],
  });

  if (response.stop_reason === "refusal") {
    throw new Error("The model declined to review this story.");
  }
  if (!response.parsed_output) {
    throw new Error(`No report came back (stop reason: ${response.stop_reason}).`);
  }
  const usage = response.usage || {};
  const price = PRICES[response.model] || PRICES[MODEL];
  const inputTokens = (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0);
  const outputTokens = usage.output_tokens || 0;
  const meta = {
    model: response.model || MODEL,
    input_tokens: inputTokens,
    output_tokens: outputTokens,
    cost_usd: price ? (inputTokens * price.input + outputTokens * price.output) / 1e6 : null,
    latency_ms: Date.now() - started,
  };
  return { report: applyRiskRules(response.parsed_output), meta };
}

// Score at or above which a story with no blocking gaps counts as ready.
export const READY_SCORE = Number(process.env.READINESS_READY_SCORE || 70);

// A small deterministic guard so the verdict always follows the risk rules,
// whatever the model said.
export function applyRiskRules(report) {
  const hasBlocking = report.gaps.some((g) => g.blocking);
  let verdict = report.readiness.verdict;
  if (hasBlocking && verdict === "ready") verdict = "start_with_gaps";
  if (hasBlocking && report.risk.level === "high") verdict = "not_ready";
  if (!hasBlocking && verdict === "not_ready" && report.risk.level === "low") verdict = "start_with_gaps";
  const score = Math.max(0, Math.min(100, report.readiness.score));
  // Beth's rule: only minor (non-blocking) gaps and a decent score counts as ready. Gaps stay listed.
  if (!hasBlocking && score >= READY_SCORE) verdict = "ready";
  if (verdict === "ready" && score < READY_SCORE) verdict = "start_with_gaps";
  return { ...report, readiness: { ...report.readiness, score, verdict } };
}
