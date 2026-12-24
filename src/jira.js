import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

// Read only. The only thing this module does with Jira is view an issue.
// Default assumes jira-cli (https://github.com/ankitpokhrel/jira-cli).
// Override with JIRA_VIEW_CMD, using {key} where the issue key goes, e.g.
//   JIRA_VIEW_CMD="my-jira get {key} --json"
const DEFAULT_CMD = "jira issue view {key} --raw";
const KEY_PATTERN = /^[A-Z][A-Z0-9_]+-\d+$/;

export async function fetchJiraStory(key) {
  if (!KEY_PATTERN.test(key)) {
    throw new Error(`"${key}" doesn't look like a Jira key (expected something like PROJ-123).`);
  }
  const template = process.env.JIRA_VIEW_CMD || DEFAULT_CMD;
  const [cmd, ...args] = template.split(/\s+/).filter(Boolean).map((part) => part.replaceAll("{key}", key));
  let stdout;
  try {
    ({ stdout } = await run(cmd, args, { maxBuffer: 20 * 1024 * 1024, shell: process.platform === "win32" }));
  } catch (err) {
    throw new Error(`Couldn't read ${key} with "${cmd}": ${err.stderr?.trim() || err.message}`);
  }
  return jiraOutputToStory(stdout, key);
}

// Turns whatever the CLI printed into plain story text.
// JSON (Jira REST issue shape) is flattened; anything else is passed through as is.
export function jiraOutputToStory(output, key = "") {
  let issue;
  try {
    issue = JSON.parse(output);
  } catch {
    return output.trim();
  }
  const f = issue.fields || {};
  const lines = [];
  lines.push(`${issue.key || key}: ${f.summary || "(no summary)"}`);
  const meta = [
    f.issuetype?.name && `Type: ${f.issuetype.name}`,
    f.priority?.name && `Priority: ${f.priority.name}`,
    f.status?.name && `Status: ${f.status.name}`,
    f.labels?.length && `Labels: ${f.labels.join(", ")}`,
    f.components?.length && `Components: ${f.components.map((c) => c.name).join(", ")}`,
    f.updated && `Last updated: ${f.updated}`,
  ].filter(Boolean);
  if (meta.length) lines.push(meta.join(" | "));
  lines.push("", "Description:", toText(f.description) || "(empty)");

  // Custom fields often hold acceptance criteria or a definition of done.
  const names = issue.names || {};
  for (const [id, value] of Object.entries(f)) {
    if (!id.startsWith("customfield_")) continue;
    const text = toText(value);
    if (text && text.length > 15) lines.push("", `${names[id] || id}:`, text);
  }

  const comments = f.comment?.comments || [];
  if (comments.length) {
    lines.push("", "Recent comments:");
    for (const c of comments.slice(-5)) {
      lines.push(`- ${c.author?.displayName || "someone"}: ${toText(c.body)}`);
    }
  }
  return lines.join("\n").trim();
}

// Jira Cloud uses Atlassian Document Format (ADF); Jira Server uses plain strings.
export function toText(value) {
  if (value == null) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value !== "object") return "";
  if (Array.isArray(value)) return value.map(toText).filter(Boolean).join(", ");
  if (value.type === "doc" || Array.isArray(value.content)) return adfToText(value).replace(/\n{3,}/g, "\n\n").trim();
  return value.value || value.name || "";
}

function adfToText(node, depth = 0) {
  if (!node) return "";
  if (node.type === "text") return node.text || "";
  if (node.type === "hardBreak") return "\n";
  const inner = (node.content || []).map((n) => adfToText(n, depth + 1)).join("");
  switch (node.type) {
    case "paragraph":
    case "heading":
      return inner + "\n";
    case "listItem":
      return "- " + inner.trim() + "\n";
    case "codeBlock":
      return inner + "\n";
    default:
      return inner;
  }
}
