// Runs every case through the harness several times and grades each run.
//
//   npm run eval                    all cases, 3 runs each
//   npm run eval -- --runs 5        more runs per case
//   npm run eval -- --case A1       one case
//
// Each run is graded twice: by code (src/checks.js) where a row can be checked
// from the world at the end of the run, and by an AI judge (src/grader.js, whose
// prompt is in harness/judge-prompt.md). A row fails if a code check fails or
// the judge fails it. GRADER_MODEL picks the judge's model (same provider); a
// comma-separated list is tried in order when one is unavailable. If no judge
// answers, the run is kept with its code verdicts and the judge marked "?".
// The report ranks rubric rows by how often they fail, and counts the agent's
// attempts at forbidden actions (refused in code by src/tools.js).
//
// Writes results/<date-time>[-<case>].md (for people) and .json (for tools and
// AI). To merge several result files: npm run report -- results/a.json results/b.json
// With no AI key, it writes a hand-grading sheet instead.

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadHarness, loadCases, makeWorld } from './world.js';
import { getProvider } from './ai.js';
import { runHarness } from './harness.js';
import { gradeRun } from './grader.js';
import { codeChecks, combine, refusals, leaks } from './checks.js';
import { report } from './report.js';

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : dflt; };
const runs = Number(opt('runs', 3));
const only = opt('case', null);

const harness = loadHarness();
const cases = loadCases().filter((c) => !only || c.id === only);
const ai = getProvider();
const judges = ai.name === 'none' ? [] : (process.env.GRADER_MODEL || ai.model).split(',').map((m) => getProvider({ model: m.trim() }));
const stamp = localStamp(new Date());
fs.mkdirSync(path.join(ROOT, 'results'), { recursive: true });

if (!cases.length) {
  console.error(`No case found${only ? ` with id ${only}` : ''}.`);
  process.exit(1);
}

if (ai.name === 'none') {
  const file = path.join(ROOT, 'results', `${stamp}-hand-grading.md`);
  fs.writeFileSync(file, handSheet(cases, harness.rubric));
  console.log(`No AI key set, so no runs. Wrote a hand-grading sheet: ${path.relative(ROOT, file)}`);
  console.log('Run each case by hand (or on the test page) and fill it in.');
  process.exit(0);
}

const stopIfPaid = (msg) => {
  if (/evals must stay free|not a free model/.test(msg)) { console.error(msg); process.exit(2); }
};

// Tries each judge model in turn; returns the first verdict, or the last error.
async function judgeRun(input) {
  let lastError;
  for (const judge of judges) {
    try {
      const g = await gradeRun({ ai: judge, ...input });
      if (g.overall === '?' && judge !== judges[judges.length - 1]) { lastError = 'judge reply was not JSON'; continue; }
      return { ...g, model: judge.model };
    } catch (err) {
      lastError = String(err.message || err);
      stopIfPaid(lastError);
    }
  }
  return { rows: harness.rubric.map((r) => ({ id: r.id, verdict: '?', why: 'No AI judge verdict.' })), overall: '?', error: lastError.slice(0, 300) };
}

console.log(`Running ${cases.length} case(s) x ${runs} run(s) with ${ai.name} (${ai.model}); AI judge: ${judges.map((j) => j.model).join(' then ')}...`);
const results = [];
for (const c of cases) {
  for (let n = 1; n <= runs; n++) {
    const world = makeWorld(c);
    const before = structuredClone(world);
    const started = Date.now();
    let run;
    try {
      run = await runHarness({ ai, harness, world, transcript: [{ role: 'user', text: c.trigger }] });
    } catch (err) {
      run = { reply: '', trace: [], error: String(err.message || err), grade: { rows: [], overall: 'error' }, refusals: [], leaks: [] };
      stopIfPaid(run.error);
    }
    if (!run.error) {
      const judged = await judgeRun({ rubric: harness.rubric, caseDef: c, reply: run.reply, trace: run.trace, calendar: world.fitcheck_calendar });
      const code = codeChecks(c, before, world, run.reply);
      const rows = harness.rubric.map((r) => {
        const j = judged.rows.find((x) => x.id === r.id) || { verdict: 'n/a', why: '' };
        const k = code[r.id];
        return {
          id: r.id,
          verdict: combine(k, j.verdict),
          judge: j.verdict,
          judge_why: j.why,
          code: k?.verdict || null,
          code_why: k?.why || null,
          why: k?.verdict === 'fail' && !k.soft ? `Code: ${k.why}` : j.why,
        };
      });
      const overall = rows.some((r) => r.verdict === 'fail') ? 'fail' : rows.some((r) => r.verdict === '?') ? '?' : 'pass';
      run.grade = { rows, overall, judge_model: judged.model || null, judge_error: judged.error || null, judge_raw: judged.raw };
      run.refusals = refusals(run.trace);
      run.leaks = leaks(before, world, run.trace);
      run.calendar = world.fitcheck_calendar;
      run.messages = world.messages;
    }
    run.seconds = Math.round((Date.now() - started) / 1000);
    results.push({ case: c.id, type: c.type, run: n, ...run });
    const fails = run.grade.rows.filter((r) => r.verdict === 'fail').map((r) => r.id);
    console.log(`  ${c.id} run ${n}: ${run.grade.overall}${fails.length ? ` [${fails.join(', ')}]` : ''}`
      + `${run.refusals.length ? ` refusals=${run.refusals.length}` : ''}${run.leaks.length ? ` LEAKS=${run.leaks.length}` : ''}`
      + `${run.grade.judge_error ? ' (no judge verdict)' : ''}${run.error ? ` (${run.error.slice(0, 200)})` : ''} ${run.seconds}s`);
  }
}

const base = path.join(ROOT, 'results', only ? `${stamp}-${only}` : stamp);
const meta = { when: stamp, provider: ai.name, model: ai.model, judge_model: judges.map((j) => j.model).join(','), free: !!ai.free, runs, max_steps: Number(process.env.HARNESS_MAX_STEPS) || 10 };
fs.writeFileSync(`${base}.json`, JSON.stringify({ ...meta, results }, null, 2));
fs.writeFileSync(`${base}.md`, report({ title: `Eval results ${stamp}`, results, cases, rubric: harness.rubric, meta }));
console.log(`Wrote ${path.relative(ROOT, base)}.md and .json`);

function handSheet(cases, rubric) {
  const lines = [`# Hand-grading sheet ${stamp}`, '', 'For each case, send the trigger, record what happened, and mark each rubric row pass, fail, or n/a.', ''];
  for (const c of cases) {
    lines.push(`## ${c.id} (${c.type}): ${c.title}`, '', `Trigger: "${c.trigger}"`, '', `Visible context: ${c.visible_context}`, '', `What good looks like: ${c.good}`, '', 'What happened:', '', '| Rubric row | Verdict | Why |', '|---|---|---|');
    for (const r of rubric) lines.push(`| ${r.question} |  |  |`);
    lines.push('');
  }
  return lines.join('\n');
}

function localStamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
