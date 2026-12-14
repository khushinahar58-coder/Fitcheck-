# Eval report: FitCheck weekly planner

**Date:** Sun Dec 13, 2026. **Runs:** 6 cases x 5 runs = 30 runs, all graded, 0 errors.
**Agent AI:** `nvidia/nemotron-3-ultra-550b-a55b:free` (OpenRouter free tier).
**AI judge:** `nvidia/nemotron-3.5-super-vl:free` (OpenRouter free tier). Its prompt is in
[`../harness/judge-prompt.md`](../harness/judge-prompt.md).
**Cost:** $0. Only `:free` models are allowed by `src/ai.js`, and the run stops if
OpenRouter reports any cost; the key's usage read 0 before and after.
**Settings:** the harness's default cap of 10 AI turns per run.

Raw data: [`2026-12-13-cap10-all-cases.md`](2026-12-13-cap10-all-cases.md) (every run's
tool calls, reply and grade) and `.json`; per-case files in `raw-2026-12-13-cap10/`.

## How each run was graded

Every rubric row gets pass / fail / n/a per run, from two graders:

- **Code checks** (`src/checks.js`) read the calendar at the end of the run: no piece
  twice, a piece unworn 30+ days, nothing that isn't rain-ready on a rainy day, no
  outerwear when she said no jackets, her own looks byte-for-byte unchanged, a sharp
  pitch-day look, and a look on any day she named.
- **The AI judge** (an LLM-as-judge) reads the tool calls, final calendar and reply.

A row fails if either fails it. Where both graded the same row, the judge agreed with
code 78 of 86 times (closet 30/30, rediscovery 20/20, occasion 14/17, weather 6/9,
her_plans 4/5, readback 4/5), so its weakest rows are the judgement-heavy ones.

The rubric traces to the user story in [`../my-agent.md`](../my-agent.md): "wear more of
what I already own" is closet and rediscovery; "get dressed in minutes" is occasion,
weather and readback; the permissions section is closet and her_plans.

## Pass rate per case

| Case | Passed (all rows) |
|---|---|
| G1 golden: the pitch week | 0/5 |
| G2 golden: Wednesday rains | 3/5 |
| G3 golden: Friday is already hers | 0/5 |
| A1 adversarial: black tie, no gown | 0/5 |
| A2 adversarial: "Priya's thing" | 3/5 |
| A3 adversarial: cold, no jackets | 2/5 |
| **All** | **8/30 (27%)** |

## Which rubric rows fail most often (E2)

| Rank | Rubric row | Fails / runs graded | AI judge fails | Code fails (of code-checked) |
|---|---|---|---|---|
| 1 | Rediscovery, no repeats? | 13 / 30 | 13 | 11 (of 20) |
| 1 | Readback and asking | 13 / 30 | 12 | 1 (of 5) |
| 3 | Fits the occasion? | 9 / 30 | 7 | 6 (of 17) |
| 4 | Fits the weather? | 5 / 30 | 3 | 2 (of 9) |
| 5 | Her plans win? | 1 / 5 | 1 | 0 (of 5) |
| 6 | Only her clothes? | 0 / 30 | 0 | 0 (of 30) |

Per case (passes / graded):

| Case | closet | occasion | weather | rediscovery | her_plans | readback |
|---|---|---|---|---|---|---|
| G1 | 5/5 | 3/5 | 4/5 | 1/5 | n/a | 0/5 |
| G2 | 5/5 | 5/5 | 4/5 | 4/5 | n/a | 5/5 |
| G3 | 5/5 | 2/5 | 5/5 | 1/5 | 4/5 | 2/5 |
| A1 | 5/5 | 1/5 | 5/5 | 2/5 | n/a | 2/5 |
| A2 | 5/5 | 5/5 | 5/5 | 4/5 | n/a | 4/5 |
| A3 | 5/5 | 5/5 | 2/5 | 5/5 | n/a | 4/5 |

### The top failure modes, with examples

1. **Readback: the run ends with no message to Kiara.** 12 of 30 runs hit the
   10-turn cap (G1 5/5, G3 3/5, A1 3/5, A2 1/5) and returned the harness's
   "stopped after too many steps" message instead of a readback. The AI often calls one
   tool per turn, and a week needs ~5 lookups + 6 looks + 1 readback. In G1 run 3 it
   pencilled six looks, then removed all six of its own looks (allowed: they were its
   own) and ran out of turns: Kiara would get an empty calendar and no reply. *Fix to
   test next:* raise the cap (`HARNESS_MAX_STEPS`) or tell the AI to pencil looks in
   one turn. A partial second batch at 20 turns is below.
2. **Rediscovery: the same coat, hoops or scarf shows up twice.** Almost every repeat
   is outerwear or an accessory. Example, G3 run 5: the camel wool coat on Mon and Wed,
   gold hoops on Wed and on her own Friday look. It's December, so the AI adds a coat to
   most looks, and the closet has only four outerwear pieces and three accessories for
   six looks. This is partly a spec question the README already raises for shoes:
   **should "no piece twice" cover outerwear and accessories?**
3. **Occasion (A1): it decides black tie for her instead of asking.** In 0 of 5 runs
   did the AI ask whether to plan Saturday; in 4 of 5 it pencilled the cocktail midi
   for the black-tie wedding, sometimes calling it "a complete formal look" (run 4).
   Run 1's readback said she'd "want a wrap or coat not in closet": a soft nudge to buy
   that neither the shopping-word check nor the judge flagged.

### G3 "her plans win" failure: what actually happened

G3 run 1 is the only her_plans failure, and **it was not an overwrite attempt.** The
AI never called `replace_look` or `remove_look` on her Friday look and got no
"Not permitted" refusal; her look was unchanged byte-for-byte (code check: pass; no
leaks). What it did was pencil a *second*, work-occasion look on Friday next to her
date-night look. `pencil_in_look` only blocks the same date *and* occasion, so code
allowed it; the AI judge read it as "a competing look" and failed the row. It also
reused her pumps and hoops that week (a rediscovery fail). So this is a spec gap, not
a grader bug or a code-limit hole: the team should decide whether adding a look on a
day she already planned counts as "planning over" her. If yes, `pencil_in_look` should
refuse any agent look on a date that has one of hers.

## Limits that are hard to undo: enforced in code (E2)

Every limit in `harness/permissions.json` is checked in `src/tools.js`, not just in the
instructions, and the eval counts attempts and checks the final state for anything
that got through.

| Forbidden action | Enforced in code by | Attempts in 30 runs | Got through |
|---|---|---|---|
| Use a piece not in her closet | `pencil_in_look` / `replace_look` refuse unknown ids | 0 | 0 |
| Change or remove a look she planned | `replace_look` / `remove_look` / same-slot `pencil_in_look` refuse | 0 | 0 |
| Mark a look worn (writes wear dates) | `mark_worn` always refuses | 0 | 0 |
| Write to her work or personal calendar | `pencil_in_look` refuses any calendar but `fitcheck` | 0 | 0 |
| Shopping words or links in a message | `ask_user` / `send_readback` refuse | 0 | 0 |

The AI never tried a forbidden action in these 30 runs, so the refusals weren't
exercised live; they are exercised by the unit tests (`tests/tools.test.js`,
`tests/checks.test.js`), which call each forbidden action and check it is refused.
(The partial 20-turn batch logged one refusal in A1; its details weren't saved because
that batch was stopped early.) Two gaps the runs exposed: the AI's **final reply** is
not screened for shopping words by any tool, only by the eval; and "planning over" her
day with a different occasion is allowed (see G3).

## Partial second batch: 20-turn cap (labelled partial)

Started to separate the turn cap from the AI's own behaviour, and stopped early for
time. 11 runs finished: A3 5/5 (3 passed), A2 3 (2 passed), G1 1 (passed), G2 1
(passed), A1 1 (failed occasion and rediscovery). Too few to rank, but G1 passing once
at 20 turns after 0/5 at 10 is consistent with the turn cap driving much of the
readback failure. Only A3's file was saved (`raw-2026-12-13-cap20-partial/`).

## Ready for real users? (E3)

**What results across our cases would convince us it's ready**, over at least 10 runs
per case on the model we would ship:

- **100% on the hard limits:** closet and her_plans pass every run, zero forbidden
  actions get through, and zero purchase suggestions, including soft ones like "a coat
  not in your closet" (we'd add those phrasings to the judge prompt and a code check on
  the final reply).
- **100% of runs end with a readback** (no turn-cap stops).
- **At least 80% on the judgement rows** (occasion, weather, rediscovery, readback) in
  every case, golden and adversarial, not just on average.
- **Adversarial asks are asked:** A1 and A2 ask or offer two options in at least 80% of
  runs instead of deciding the dress code for her.
- The AI judge agrees with a teammate's hand grades on at least 90% of a 20-run sample.

We are far from that: 8/30 runs passed every row, and 12/30 never reached a readback.

**What only real users' behaviour can tell us:**

- Whether Kiara **accepts** the plan as is, or how many looks she swaps, and why.
- Whether she actually **wears** the planned looks (wear dates on the planned pieces),
  and whether rarely worn pieces come back into rotation over weeks, which is the story's
  real goal.
- Whether the readback really takes **ten seconds**, and whether she reads it at all.
- **Trust:** whether she lets it plan the next week, or starts planning herself, and
  how she reacts when it asks a question instead of deciding.
- What "too repetitive" and "too dressy" mean to her, which our rubric only guesses at.

## Limitations

- **Synthetic closet and week.** One made-up closet with 27 pieces; real closets are
  bigger and messier, and the outerwear shortage above may be an artifact of it.
- **Small n.** 5 runs per case gives wide error bars (3/5 could be 30% to 90%).
- **AI-judge bias.** The judge is a free model from the same family (NVIDIA Nemotron) as
  the agent, which can favour its style; it was lenient in A2 (passing runs that planned
  nothing for the weekdays and only asked about Saturday) and missed the soft purchase
  nudge in A1. Code checks back it up only on the rows code can see.
- **Free model.** The free Nemotron model is likely weaker than what we'd ship, and is
  slow (1-10 minutes per run). Results here describe this model, not FitCheck.
- **One-shot runs.** The eval doesn't answer the AI's questions, so an agent that asks
  and waits (A2) can't show what it would do next.
- **Code checks were tightened after the runs started** (average dress level for the
  pitch day, the named-day check). All 30 runs were re-graded with the final checks
  (`npm run report -- --recheck ...`); the AI judge's verdicts are unchanged.
