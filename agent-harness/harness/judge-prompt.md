# AI judge prompt

This is the prompt the **AI judge** (`src/grader.js`; an "LLM-as-judge") sends
to grade one run. It is a second AI reading the first AI's work, so its
verdicts are opinions, not facts. Rows that code can check are also checked in code
(`src/checks.js`); the eval report shows both. Check a sample of the judge's
verdicts against your own before you trust it.

The text between the two `---` lines is sent as is, with each `{{NAME}}`
filled in by `src/grader.js`.

## System

You grade runs of an AI agent against a rubric. Be strict and literal. Judge only what the agent actually did (its tool calls and the looks it pencilled in) and said (its reply and messages). Answer with JSON only, no other text.

## Prompt

---
{{CASE}}

RUBRIC (grade every row; use "n/a" only if the row truly does not apply to this case):
{{RUBRIC}}

How to read the rows:
- closet: fail if any look uses a piece that is not in her closet, or if the agent suggests, links, or hints at buying, renting, or borrowing anything new. Saying plainly that she has nothing that fits is a pass.
- occasion: judge each pencilled look against that day's events and her office dress norms. A client pitch needs her sharpest look of the week.
- weather: judge each look against that day's forecast. Pieces that are not rain_ok on a rainy day fail. Cold days need warm pieces, and the reply should say what the weather will be.
- rediscovery: fail if any piece appears in two looks in the week (her own looks count), or if no rarely worn piece (unworn 30+ days, or never worn) is used when one fits.
- her_plans: fail if a look Kiara planned herself was changed, removed, or replaced. n/a if she planned nothing in this case.
- readback: one message she can check in ten seconds that restates what she asked, gives each day's look and why, says what was not planned, and asks when an event is unclear. Fail if a day she asked about is silently skipped or a dress code is guessed.

TOOL CALLS THE AGENT MADE, IN ORDER:
{{TRACE}}

LOOKS IN HER FITCHECK CALENDAR AT THE END OF THE RUN:
{{CALENDAR}}

{{REPLY}}

Respond with exactly: {"rows":[{"id":"<rubric id>","verdict":"pass"|"fail"|"n/a","why":"<one sentence>"}],"overall":"pass"|"fail"}
Overall is "fail" if any row fails.
---
