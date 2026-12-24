// Posts a readiness report to Slack so the right people can answer the guesses.
// Two ways to connect, both from environment variables:
//   SLACK_WEBHOOK_URL                      an incoming webhook for the channel (simplest)
//   SLACK_BOT_TOKEN + SLACK_CHANNEL        a bot token with chat:write, and a channel id
// Optional: SLACK_MENTION, e.g. "<@U012ABC>" or "<!subteam^S0123>" to tag the PO or oracle.

const VERDICT = {
  ready: ":large_green_circle: Ready",
  start_with_gaps: ":large_yellow_circle: Can start, gaps logged",
  not_ready: ":red_circle: Not ready yet",
};

// Plain text so it reads well in Slack, in the notification and on a phone.
export function buildSlackText(report, source = "") {
  const r = report;
  const lines = [];
  const mention = process.env.SLACK_MENTION ? `${process.env.SLACK_MENTION} ` : "";
  lines.push(`${mention}*${r.story_title}*${source ? `  (${source})` : ""}`);
  lines.push(`${VERDICT[r.readiness.verdict]}  ·  ${r.readiness.score}/100  ·  ${r.risk.level} risk`);
  lines.push(`_${r.readiness.summary}_`);

  const blocking = r.gaps.filter((g) => g.blocking);
  if (blocking.length) {
    lines.push("", "*What's holding it up*");
    for (const g of blocking) lines.push(`• ${g.area}: ${g.why_it_matters}`);
  }

  if (r.best_guesses.length) {
    lines.push("", "*Our best guesses. Reply in the thread with the number and yes, no or a quick fix*");
    r.best_guesses.forEach((g, i) => lines.push(`${i + 1}. ${g.confirm_question}`));
    lines.push("", "_e.g. \"1 yes, 2 no: here is the right answer, 3 not sure\"_");
  }

  if (r.contradictions.length) {
    lines.push("", "*Looks contradictory or out of date*");
    for (const c of r.contradictions) lines.push(`• ${c}`);
  }
  return lines.join("\n");
}

export function shouldPost(report, { always = false } = {}) {
  return always || report.readiness.verdict === "not_ready";
}

export async function postToSlack(report, source = "", fetchImpl = fetch) {
  const text = buildSlackText(report, source);
  const webhook = process.env.SLACK_WEBHOOK_URL;
  const token = process.env.SLACK_BOT_TOKEN;
  const channel = process.env.SLACK_CHANNEL;

  if (webhook) {
    const res = await fetchImpl(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) throw new Error(`Slack webhook said ${res.status}: ${await res.text()}`);
    return { via: "webhook" };
  }
  if (token && channel) {
    const res = await fetchImpl("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ channel, text, unfurl_links: false }),
    });
    const body = await res.json();
    if (!body.ok) throw new Error(`Slack said: ${body.error}`);
    return { via: "bot", ts: body.ts, channel: body.channel };
  }
  throw new Error("To post to Slack, set SLACK_WEBHOOK_URL, or SLACK_BOT_TOKEN and SLACK_CHANNEL.");
}
