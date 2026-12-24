# requirement-rot

A requirements readiness check for agentic testing: it catches requirements rot (missing, vague, contradictory, stale or trapped requirements) before testing starts.

Why it exists: [AI wrote 100 test cases. Shame about the requirements rot.](https://beththetester.com/2026/12/23/ai-wrote-100-test-cases-shame-about-the-requirements-rot/)

Give it a user story in any format (Gherkin, bullets, a Slack dump, a definition of done, a Jira ticket) and it returns:

- a **risk-based readiness score** and verdict: `ready`, `start_with_gaps` or `not_ready`. Low-risk tweaks can start with gaps logged; high-risk flows (money, personal data, security) are held when a gap would change what "correct" means,
- **best guesses** phrased as quick yes/no checks ("Links expire after 24 hours, right?") for people to correct, instead of open interrogation,
- **gaps** it couldn't sensibly guess, marked blocking or just logged,
- **contradictions and stale bits** (old systems, people who've left),
- **draft acceptance criteria** in plain language, ready to edit.

## Setup

Needs Node 20 or later.

```
npm install
ant auth login        # or set ANTHROPIC_API_KEY
```

## Use it

```
node src/cli.js examples/04-rotten-payments.md      # a story file, any format
node src/cli.js --jira PROJ-123                     # straight from Jira, read only
type story.txt | node src/cli.js                    # piped in (Windows: type, Mac/Linux: cat)
npm run examples                                    # every example, reports saved to reports/
```

Add `--json` for the raw report, or `--dry-run` to see exactly what would be sent without calling the API.

### Jira

The tool only ever *views* an issue. By default it runs `jira issue view {key} --raw` ([jira-cli](https://github.com/ankitpokhrel/jira-cli)). If your team's CLI is different, point it at yours:

```
set JIRA_VIEW_CMD=your-jira-cli view {key} --json      (Windows cmd)
$env:JIRA_VIEW_CMD="your-jira-cli view {key} --json"   (PowerShell)
```

JSON in the Jira REST shape is flattened (summary, description, acceptance criteria custom fields, recent comments). Plain text output is passed through as is.

To try the Jira path without Jira, use the fake CLI and example issue:

```
$env:JIRA_VIEW_CMD="node scripts/fake-jira.js {key}"
node src/cli.js --jira PROJ-101
```

## Example stories

| File | Shape | What it should show |
|---|---|---|
| 01-good-gherkin | Solid Gherkin | Ready, few guesses |
| 02-bullets-low-risk | Three bullets, cosmetic | Start with gaps logged |
| 03-slack-dump | Chat thread, knowledge left with Marcus | Guesses plus trapped knowledge |
| 04-rotten-payments | Vague refunds story | Not ready: high risk, blocking gaps |
| 05-contradictory | DoD contradicts itself (guest vs logged in, GDPR vs emails) | Contradictions flagged |
| 06-stale | Refers to switched-off systems and old owners | Stale bits flagged |
| jira/PROJ-101.json | Jira issue with ADF and comments | Jira input path |

## Design principles

1. **Format agnostic.** No Gherkin vs DoD debate. Write it however you like.
2. **Extract, don't interrogate.** Draft guesses that people react to.
3. **Good enough to start, then refine.** Readiness is scored against risk, and a small code rule makes sure a high-risk story with a blocking gap is never marked ready.
4. **Show progress.** Every answered guess is visible output.

## Code

- `src/cli.js` command line entry
- `src/check.js` one Claude API call (Claude Opus 5.5, structured output), plus the risk rule
- `src/prompt.js` the reviewer instructions
- `src/schema.js` the report shape
- `src/jira.js` read-only Jira fetch and flattening
- `src/render.js` the readable terminal report
- `npm test` offline tests (no API calls)

Settings: `READINESS_MODEL` (default `claude-opus-5-5`), `READINESS_EFFORT` (`low`, `medium` default, `high`). If a safety check ever declines a story, the API retries on a fallback model automatically.
