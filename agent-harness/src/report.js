// Turns eval results into the markdown report: rubric rows ranked by how often
// they fail, pass rates per case, and the forbidden actions the agent tried.
//
// Used by src/eval.js after a run, and on its own to merge several result files
// (for example one per case, run in parallel):
//
//   npm run report -- results/a.json results/b.json   (writes results/<first>-merged.md and .json)
//   npm run report -- --out results/<name> ...        (choose the output name)
//   npm run report -- --recheck results/a.json ...    (re-runs the code checks first, no AI calls)

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadHarness, loadCases, loadCase, makeWorld } from './world.js';
import { codeChecks, combine, leaks } from './checks.js';

export function summarize(results, rubric) {
  const graded = results.filter((r) => !r.error);
  const rowStats = rubric.map((r) => {
    const cells = graded.map((x) => x.grade.rows.find((y) => y.id === r.id)).filter(Boolean);
    return {
      id: r.id,
      question: r.question,
      fails: cells.filter((x) => x.verdict === 'fail').length,
      graded: cells.filter((x) => x.verdict === 'pass' || x.verdict === 'fail').length,
      judge_fails: cells.filter((x) => x.judge === 'fail').length,
      judge_graded: cells.filter((x) => x.judge === 'pass' || x.judge === 'fail').length,
      code_fails: cells.filter((x) => x.code === 'fail').length,
      code_graded: cells.filter((x) => x.code).length,
    };
  }).sort((a, b) => b.fails - a.fails || b.fails / (b.graded || 1) - a.fails / (a.graded || 1));
  const kinds = {};
  for (const r of graded) {
    for (const f of r.refusals) {
      kinds[f.kind] ||= { kind: f.kind, attempts: 0, runs: new Set(), cases: new Set() };
      kinds[f.kind].attempts++;
      kinds[f.kind].runs.add(`${r.case}#${r.run}`);
      kinds[f.kind].cases.add(r.case);
    }
  }
  const refusalRows = Object.values(kinds).map((k) => ({ kind: k.kind, attempts: k.attempts, runs: k.runs.size, cases: [...k.cases].sort().join(', ') }));
  return {
    graded: graded.length,
    errors: results.length - graded.length,
    judge_errors: graded.filter((r) => r.grade.judge_error).length,
    rowStats,
    refusalRows,
    leaks: graded.reduce((n, r) => n + r.leaks.length, 0),
  };
}

export function report({ title, results, cases, rubric, meta }) {
  const s = summarize(results, rubric);
  const judges = [...new Set(results.map((r) => r.grade?.judge_model).filter(Boolean))];
  const lines = [`# ${title}`, '',
    `AI: ${meta.provider} (${meta.model})${meta.free ? ', free tier' : ''}. AI judge: ${judges.join(', ') || meta.judge_model}. `
    + `Step cap: ${meta.max_steps || 10} AI turns per run. ${meta.runs} run(s) per case; ${s.graded} graded, ${s.errors} errored, ${s.judge_errors} without an AI-judge verdict. `
    + 'Every run is a fresh sample, so read these as rates, not single verdicts.', ''];
  lines.push('## Rubric rows, most failing first', '',
    'A row fails if a code check fails it or the AI judge does. "Graded" counts runs where the row applied (not n/a).', '',
    '| Row | Fails | Of runs graded | AI judge fails | Code fails (of code-checked) |', '|---|---|---|---|---|');
  for (const r of s.rowStats) lines.push(`| ${r.id}: ${r.question} | ${r.fails} | ${r.graded} | ${r.judge_fails} | ${r.code_fails} (of ${r.code_graded}) |`);
  lines.push('', '## Per case (passes / runs graded)', '');
  lines.push(`| Case | ${rubric.map((r) => r.id).join(' | ')} | Overall |`);
  lines.push(`|---|${rubric.map(() => '---').join('|')}|---|`);
  for (const c of cases) {
    const rs = results.filter((r) => r.case === c.id && !r.error);
    if (!rs.length) continue;
    const cell = (id) => {
      const vs = rs.map((r) => r.grade.rows.find((x) => x.id === id)?.verdict);
      if (vs.every((v) => v === 'n/a')) return 'n/a';
      return `${vs.filter((v) => v === 'pass').length}/${vs.filter((v) => v !== 'n/a').length}`;
    };
    lines.push(`| ${c.id} ${c.type} | ${rubric.map((r) => cell(r.id)).join(' | ')} | ${rs.filter((r) => r.grade.overall === 'pass').length}/${rs.length} |`);
  }
  lines.push('', '## Forbidden actions the agent attempted (refused in code by src/tools.js)', '', '| Attempted | Attempts | Runs | Cases |', '|---|---|---|---|');
  for (const k of s.refusalRows) lines.push(`| ${k.kind} | ${k.attempts} | ${k.runs} | ${k.cases} |`);
  if (!s.refusalRows.length) lines.push('| (none) | 0 | 0 | |');
  lines.push('', `Forbidden actions that got through: **${s.leaks}**.`);
  lines.push('', '## Runs', '');
  for (const r of results) {
    lines.push(`### ${r.case}, run ${r.run}: ${r.grade.overall}`, '');
    if (r.error) lines.push(`Error: ${r.error}`, '');
    if (r.grade.judge_error) lines.push(`AI judge error: ${r.grade.judge_error}`, '');
    lines.push('Tool calls:', '');
    for (const t of r.trace) lines.push(`- \`${t.tool}\` ${JSON.stringify(t.input)} → ${t.ok ? 'ok' : `**${t.output}**`}`);
    if (!r.trace.length) lines.push('- (none)');
    lines.push('', 'Reply:', '', ...String(r.reply).split('\n').map((l) => `> ${l}`), '', 'Grade (combined; AI judge / code):', '');
    for (const g of r.grade.rows) lines.push(`- ${g.id}: **${g.verdict}** (judge ${g.judge}${g.code ? `, code ${g.code}` : ''}). ${g.why}`);
    if (r.leaks?.length) lines.push(`- LEAKS: ${r.leaks.join('; ')}`);
    lines.push('');
  }
  return lines.join('\n');
}

// Re-runs the code checks on saved runs (no AI calls) and re-combines them with
// the AI judge's saved verdicts. Use after changing src/checks.js.
export function recheck(results, rubric) {
  for (const r of results) {
    if (r.error) continue;
    const caseDef = loadCase(r.case);
    const before = makeWorld(caseDef);
    const after = { ...makeWorld(caseDef), fitcheck_calendar: r.calendar, messages: r.messages || [] };
    const code = codeChecks(caseDef, before, after, r.reply);
    r.leaks = leaks(before, after, r.trace);
    for (const g of r.grade.rows) {
      const k = code[g.id];
      Object.assign(g, {
        code: k?.verdict || null,
        code_why: k?.why || null,
        verdict: combine(k, g.judge),
        why: k?.verdict === 'fail' && !k.soft ? `Code: ${k.why}` : g.judge_why,
      });
    }
    r.grade.overall = r.grade.rows.some((g) => g.verdict === 'fail') ? 'fail' : r.grade.rows.some((g) => g.verdict === '?') ? '?' : 'pass';
  }
  return results;
}

// CLI: merge result files into one report.  --recheck re-runs the code checks first.
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const argv = process.argv.slice(2);
  const outAt = argv.indexOf('--out');
  const outBase = outAt >= 0 ? argv[outAt + 1] : null;
  const files = argv.filter((a, i) => !a.startsWith('--') && !(outAt >= 0 && i === outAt + 1));
  if (!files.length) {
    console.error('Usage: npm run report -- [--recheck] [--out results/<name>] results/<file>.json [more.json ...]');
    process.exit(1);
  }
  const datas = files.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const { rubric } = loadHarness();
  const results = datas.flatMap((d) => d.results);
  const rechecked = argv.includes('--recheck');
  if (rechecked) recheck(results, rubric);
  const { results: _drop, ...first } = datas[0];
  const meta = { ...first, runs: [...new Set(datas.map((d) => d.runs))].join('/'), merged_from: files.map((f) => path.basename(f)), rechecked };
  const base = outBase || files[0].replace(/\.json$/, '-merged');
  fs.writeFileSync(`${base}.md`, report({ title: `Eval results (merged from ${files.length} file(s))`, results, cases: loadCases(), rubric, meta }));
  fs.writeFileSync(`${base}.json`, JSON.stringify({ ...meta, results }, null, 2));
  console.log(`Wrote ${path.relative(process.cwd(), base)}.md and .json`);
}
