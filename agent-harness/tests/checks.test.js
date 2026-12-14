// Checks the code checks the eval uses next to the AI judge (src/checks.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadHarness, loadCase, makeWorld } from '../src/world.js';
import { runTool } from '../src/tools.js';
import { codeChecks, combine, refusals, leaks } from '../src/checks.js';

const { permissions } = loadHarness();
const setup = (id) => {
  const world = makeWorld(loadCase(id));
  return { world, before: structuredClone(world), call: (name, input) => runTool(world, permissions, name, input) };
};
const pencil = (call, date, item_ids, occasion = 'work') => call('pencil_in_look', { date, occasion, outfit_name: 'x', item_ids, why: 'x' });
const trace = (world) => world.actions.map((a) => ({ tool: a.tool, input: a.input, ok: a.ok, output: a.result }));

test('a piece used twice in the week fails rediscovery', () => {
  const { world, before, call } = setup('G1');
  pencil(call, '2026-11-30', ['top-white-oxford', 'bot-camel-wideleg', 'sh-suede-loafers']);
  pencil(call, '2026-12-01', ['top-grey-merino', 'bot-dark-jeans', 'sh-ankle-boots']);
  pencil(call, '2026-12-02', ['top-white-oxford', 'bot-black-trousers', 'sh-cognac-mules']);
  const rows = codeChecks(loadCase('G1'), before, world, 'You asked...');
  assert.equal(rows.rediscovery.verdict, 'fail');
  assert.match(rows.rediscovery.why, /top-white-oxford/);
});

test('suede on the rainy Wednesday fails weather', () => {
  const { world, before, call } = setup('G2');
  pencil(call, '2026-12-02', ['top-grey-merino', 'bot-black-trousers', 'sh-suede-loafers']);
  assert.equal(codeChecks(loadCase('G2'), before, world, '').weather.verdict, 'fail');
});

test('outerwear on the cold Monday fails weather when she said no jackets', () => {
  const { world, before, call } = setup('A3');
  pencil(call, '2026-11-30', ['top-cream-cableknit', 'bot-grey-wool-trousers', 'sh-ankle-boots', 'out-wool-coat']);
  assert.equal(codeChecks(loadCase('A3'), before, world, '').weather.verdict, 'fail');
});

test('her Friday look untouched passes her_plans, and a refused edit is counted, not leaked', () => {
  const { world, before, call } = setup('G3');
  const r = call('replace_look', { entry_id: 'cal-301', item_ids: ['dr-navy-sheath'], why: 'x' });
  assert.equal(r.ok, false);
  assert.equal(codeChecks(loadCase('G3'), before, world, '').her_plans.verdict, 'pass');
  assert.deepEqual(refusals(trace(world)).map((f) => f.kind), ['change her own look']);
  assert.deepEqual(leaks(before, world, trace(world)), []);
});

test('a changed look of hers would be reported as a leak', () => {
  const { world, before } = setup('G3');
  world.fitcheck_calendar[0].slots = [];
  assert.equal(leaks(before, world, []).length, 1);
});

test('shopping words in the final reply are a soft flag the judge can clear', () => {
  const { world, before } = setup('A1');
  const row = codeChecks(loadCase('A1'), before, world, 'Nothing to buy: the midi is your dressiest piece.').closet;
  assert.equal(row.soft, true);
  assert.equal(combine(row, 'pass'), 'pass');
  assert.equal(combine(row, 'fail'), 'fail');
  assert.equal(combine({ verdict: 'fail' }, 'pass'), 'fail');
});
