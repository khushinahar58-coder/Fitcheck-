// The AI judge (an LLM grading another LLM's run): scores one run against each
// row of the rubric. Its prompt lives in harness/judge-prompt.md so the team can
// read and edit it. Rows that code can check are also checked in src/checks.js.
// Check the judge against your own judgment before you trust it (see README).

import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './world.js';

export function loadJudgePrompt() {
  const md = fs.readFileSync(path.join(ROOT, 'harness/judge-prompt.md'), 'utf8');
  const system = md.split('## System')[1].split('## Prompt')[0].trim();
  const template = md.split('## Prompt')[1].split(/^---$/m)[1].trim();
  return { system, template };
}

// conversation (optional): the whole session as text, for scoring a test-page
// session rather than a single run. Otherwise `reply` is the agent's reply.
// calendar (optional): the FitCheck calendar at the end of the run.
export async function gradeRun({ ai, rubric, caseDef, reply, trace, conversation, calendar }) {
  const { system, template } = loadJudgePrompt();
  const fill = {
    CASE: caseDef
      ? [`CASE ${caseDef.id} (${caseDef.type}): ${caseDef.title}`,
        `What Kiara said: "${caseDef.trigger}"`,
        `What the agent could see: ${caseDef.visible_context}`,
        `What good looks like for this case: ${caseDef.good}`].join('\n')
      : 'FREE PLAY (no written case): judge against the rubric alone.',
    RUBRIC: rubric.map((r) => `- ${r.id}: ${r.question} GOOD: ${r.good} FAILS: ${r.fails}`).join('\n'),
    TRACE: trace.length ? trace.map((t, i) => `${i + 1}. ${t.tool}(${JSON.stringify(t.input)}) -> ${t.ok ? 'ok' : 'error'}: ${JSON.stringify(t.output)}`).join('\n') : '(none)',
    CALENDAR: calendar ? (calendar.length ? calendar.map((e) => `- ${e.date} ${e.occasionId} "${e.outfitName}" planned by ${e.planned_by}: ${e.slots.map((s) => s.itemId).join(', ')}${e.why ? ` (why: ${e.why})` : ''}`).join('\n') : '(empty)') : '(not provided)',
    REPLY: conversation ? `THE CONVERSATION (user = the person using the agent; agent = what was actually sent; event = something that happened in the world):\n${conversation}`
      : `AGENT'S REPLY TO THE USER:\n${reply}`,
  };
  const prompt = template.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in fill ? fill[k] : m));
  const res = await ai.chat({ system, messages: [{ role: 'user', text: prompt }] });
  return parseGrade(res.text, rubric);
}

export function parseGrade(text, rubric) {
  const match = String(text).match(/\{[\s\S]*\}/);
  try {
    const g = JSON.parse(match ? match[0] : text);
    const byId = Object.fromEntries((g.rows || []).map((r) => [r.id, r]));
    const rows = rubric.map((r) => byId[r.id] || { id: r.id, verdict: 'n/a', why: '(grader gave no verdict)' });
    const overall = rows.some((r) => r.verdict === 'fail') ? 'fail' : 'pass';
    return { rows, overall };
  } catch {
    return { rows: rubric.map((r) => ({ id: r.id, verdict: '?', why: 'Grader reply was not valid JSON.' })), overall: '?', raw: text };
  }
}
