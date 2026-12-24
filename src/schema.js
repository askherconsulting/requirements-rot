import { z } from "zod/v4";

// What the readiness check returns. Kept deliberately small.
export const ReadinessReport = z.object({
  story_title: z.string().describe("Short title for the story, in plain words"),
  understood_as: z
    .string()
    .describe("One or two sentences: what we think is being asked for, in plain language"),
  risk: z.object({
    level: z.enum(["low", "medium", "high"]),
    reasons: z.array(z.string()).describe("Why this risk level, e.g. money, personal data, security, many users, hard to undo"),
  }),
  readiness: z.object({
    score: z.number().int().describe("0 to 100. How safe it is to start testing from this story, given the risk"),
    verdict: z.enum(["ready", "start_with_gaps", "not_ready"]),
    summary: z.string().describe("One sentence a product owner would accept without feeling told off"),
  }),
  best_guesses: z
    .array(
      z.object({
        about: z.string().describe("The topic, e.g. 'expired links' or 'who can do this'"),
        guess: z.string().describe("Our best guess, phrased so someone can just say yes or correct it"),
        confidence: z.enum(["low", "medium", "high"]),
        confirm_question: z.string().describe("A short yes/no style question, e.g. 'Links expire after 24 hours, right?'"),
      })
    )
    .describe("Drafted guesses for people to correct, instead of open questions"),
  gaps: z
    .array(
      z.object({
        area: z.string(),
        rot_type: z
          .enum(["missing", "vague", "contradictory", "stale", "trapped_knowledge"])
          .describe("missing: not mentioned at all. vague: mentioned but not testable. contradictory: conflicts with another part. stale: out of date. trapped_knowledge: only a person knows, or they've left"),
        why_it_matters: z.string().describe("The test or bug risk if this stays unknown"),
        blocking: z.boolean().describe("True only if testing should not start until this is answered, given the risk"),
      })
    )
    .describe("Things we could not sensibly guess"),
  contradictions: z.array(z.string()).describe("Places where the story disagrees with itself or looks out of date"),
  draft_acceptance_criteria: z
    .array(z.string())
    .describe("Testable acceptance criteria in plain language, including the guesses, for people to edit"),
});
