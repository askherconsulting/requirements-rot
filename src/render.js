const VERDICT = {
  ready: "READY",
  start_with_gaps: "START, WITH GAPS LOGGED",
  not_ready: "NOT READY",
};

export function renderReport(r) {
  const out = [];
  out.push(`${r.story_title}`);
  out.push("=".repeat(Math.min(r.story_title.length, 70)));
  out.push(`Readiness: ${r.readiness.score}/100  ${VERDICT[r.readiness.verdict]}`);
  out.push(`Risk: ${r.risk.level.toUpperCase()} (${r.risk.reasons.join("; ")})`);
  out.push("", r.readiness.summary);
  out.push("", `We read this as: ${r.understood_as}`);

  if (r.best_guesses.length) {
    out.push("", "Our best guesses (just correct the wrong ones):");
    r.best_guesses.forEach((g, i) => out.push(`  ${i + 1}. ${g.confirm_question}  [${g.confidence} confidence]`));
  }
  if (r.gaps.length) {
    out.push("", "Gaps we couldn't guess:");
    for (const g of r.gaps) out.push(`  ${g.blocking ? "BLOCKING" : "logged  "}  [${g.rot_type || "?"}] ${g.area}: ${g.why_it_matters}`);
  }
  if (r.contradictions.length) {
    out.push("", "Contradictions or stale bits:");
    for (const c of r.contradictions) out.push(`  - ${c}`);
  }
  if (r.draft_acceptance_criteria.length) {
    out.push("", "Draft acceptance criteria (edit freely):");
    for (const a of r.draft_acceptance_criteria) out.push(`  - ${a}`);
  }
  return out.join("\n");
}
