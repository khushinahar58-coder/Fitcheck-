# FitCheck agent harness

A test harness for FitCheck's weekly outfit-planning agent: our user story,
rubric and cases, made-up test data for Kiara's closet, the agent's tools with
their limits enforced in code, an eval runner, and a test page. Built from
Alex Cowan's example (github.com/alexcowan/hinh-agent-harness) for Coding with
GPT, Session 9.

**The source of truth is [`my-agent.md`](my-agent.md).** Edit it, then tell your
AI coding assistant: "Update the harness from my-agent.md."

## Status

- **Level 1 (it runs): works.** No API key needed.
- **Level 2 (AI connected): works** with a free OpenRouter model
  (`OPENROUTER_API_KEY` in an environment variable, never in a file), or with an
  `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`.
- **Level 3 (evals): run.** 30 runs (6 cases x 5) on Dec 13, graded by code
  checks and an AI judge: 8/30 passed every row; rediscovery and readback fail
  most. Read [`results/EVAL-REPORT.md`](results/EVAL-REPORT.md). `npm run check`
  passes. Without a key, `npm run eval` writes a hand-grading sheet to `results/`.
- **The six cases** were rewritten on Nov 17 and name exact pieces and days in
  the test data. They live in `my-agent.md`; change them there.

## Run it

From the FitCheck repo, with Node 20 or newer. There is nothing to install.

```bash
cd agent-harness
npm start
```

Then open http://localhost:3000, pick a case, and press send on Kiara's opening
line (it's pre-filled). You write the agent's reply yourself, then score it
against the rubric.

## What the code enforces vs. what the eval judges

| Limit | Where |
|---|---|
| Only pieces in her closet | Code: `pencil_in_look` / `replace_look` refuse an unknown piece |
| Nothing to buy | Code catches links and words like "buy" or "shop" in messages; the eval has to catch subtler suggestions |
| Her looks win | Code: her looks can't be replaced, removed, or planned over |
| Only she marks worn | Code: `mark_worn` always refuses |
| FitCheck calendar only | Code: other calendars are refused |
| Occasion, weather, rediscovery, readback | Eval (rubric rows) |

## How the eval grades a run

`npm run eval -- --runs 5` plays every case five times. Each run is graded two
ways, and a rubric row fails if either one fails it:

- **Code checks** (`src/checks.js`) read the calendar at the end of the run:
  no piece twice in the week, a piece unworn 30+ days, nothing that isn't
  rain-ready on a rainy day, no outerwear when she said no jackets, her own
  looks untouched, a sharp pitch-day look.
- **An AI judge** (`src/grader.js`, an "LLM-as-judge") reads the tool calls,
  the final calendar and the reply, and grades every row. Its prompt is in
  [`harness/judge-prompt.md`](harness/judge-prompt.md). It is an AI's opinion:
  spot-check it against your own.

The report ranks rubric rows by how often they fail, and counts every time the
agent tried something the permissions forbid (the "Not permitted" refusals in
`src/tools.js`) and whether any got through.

To run it free on OpenRouter, set `OPENROUTER_API_KEY` in your environment
(never in a file) and `AI_PROVIDER=openrouter`. Only models whose id ends in
`:free` are allowed there; the run stops if OpenRouter ever reports a cost.
`AI_MODEL` picks the agent's model and `GRADER_MODEL` the judge's (a
comma-separated list is tried in order). Calls retry on rate limits. To run
cases in parallel, run one `--case` per terminal and merge the results with
`npm run report -- results/<a>.json results/<b>.json ...`.

## Notes for the team

- **"Planned by" isn't in the app yet.** FitCheck's `CalendarEntry` doesn't
  record who planned a look, so the app can't enforce "her plans win" today.
  The test data adds a `planned_by` field.
- **"No piece twice in the week" includes shoes.** Six looks therefore need six
  pairs of shoes, so the test closet has six. Decide whether the rule should
  cover only tops, bottoms and dresses.
- **The test week** is Mon Nov 30 to Sun Dec 6, 2026; she messages Sunday
  Nov 29 at 7:30 p.m. Temperatures are stored in Celsius, as in the app.
