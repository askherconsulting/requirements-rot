#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { runCheck } from "./check.js";
import { logRun, toLogEntry, LOG_FILE } from "./log.js";
import { fetchJiraStory } from "./jira.js";
import { renderReport } from "./render.js";
import { buildSlackText, postToSlack, shouldPost } from "./slack.js";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt.js";

const HELP = `Requirement readiness check

Usage:
  node src/cli.js <story-file>          check a story written in any format
  node src/cli.js --jira PROJ-123       read the story from Jira (read only)
  some-command | node src/cli.js        read the story from stdin

Options:
  --json       print the raw report as JSON
  --dry-run    show the story text and prompt, without calling the API
  --slack      post the report to Slack if the story is not ready
  --slack-always   post it whatever the verdict
  --slack-preview  show what would be posted, without posting
  --no-log     don't add this run to the insights log (runs/runs.jsonl)
  --help       show this help

Environment:
  ANTHROPIC_API_KEY   or sign in with: ant auth login
  JIRA_VIEW_CMD       command that prints an issue, default "jira issue view {key} --raw"
  READINESS_MODEL     default claude-opus-5-5
  READINESS_EFFORT    low | medium | high, default medium
  SLACK_WEBHOOK_URL   incoming webhook for the channel, or
  SLACK_BOT_TOKEN + SLACK_CHANNEL   bot token (chat:write) and channel id
  SLACK_MENTION       optional, e.g. <@U012ABC> to tag the PO`;

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8");
}

async function main(argv) {
  const flags = new Set(argv.filter((a) => a.startsWith("--")));
  if (flags.has("--help")) return console.log(HELP);

  let story;
  let source;
  const jiraIdx = argv.indexOf("--jira");
  if (jiraIdx !== -1) {
    const key = argv[jiraIdx + 1];
    if (!key) throw new Error("--jira needs an issue key, e.g. --jira PROJ-123");
    story = await fetchJiraStory(key);
    source = `Jira issue ${key}`;
  } else {
    const file = argv.find((a, i) => !a.startsWith("--") && argv[i - 1] !== "--jira");
    if (file) {
      story = await readFile(file, "utf8");
      source = `file ${file}`;
    } else if (!process.stdin.isTTY) {
      story = await readStdin();
      source = "pasted text";
    } else {
      return console.log(HELP);
    }
  }

  if (!story.trim()) throw new Error("The story is empty, which is the rottenest requirement of all.");

  if (flags.has("--dry-run")) {
    console.log("--- system prompt ---\n" + SYSTEM_PROMPT);
    console.log("\n--- user message ---\n" + buildUserMessage(story, source));
    return;
  }

  const { report, meta } = await runCheck(story, source);
  if (!flags.has("--no-log")) await logRun(toLogEntry(report, meta, source, story));
  console.log(flags.has("--json") ? JSON.stringify(report, null, 2) : renderReport(report));

  if (flags.has("--slack-preview")) {
    console.log("\n--- Slack preview (not sent) ---\n" + buildSlackText(report, source));
  } else if (flags.has("--slack") || flags.has("--slack-always")) {
    if (shouldPost(report, { always: flags.has("--slack-always") })) {
      await postToSlack(report, source);
      console.log("\nPosted to Slack.");
    } else {
      console.log(`\nNot posted to Slack: the story is "${report.readiness.verdict}". Use --slack-always to post anyway.`);
    }
  }
}

main(process.argv.slice(2)).catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
