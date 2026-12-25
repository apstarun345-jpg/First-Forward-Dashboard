import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
test('stock with nobody does not count for the days left', () => {
  const code = cut(src('model.js'), '  function heldStock(rows) {', '  FF.model = {');
  const held = new Function('classGroup', `${code}; return heldStock;`)((c) => (c === 'VC4' ? 'VC4' : c === 'VC20' ? 'VC20' : 'VC5+'));
  const o = held([{ agentName: 'A', cls: 'VC4', n: 10 }, { agentName: '—', tlName: '', cls: 'VC4', n: 50 }, { agentName: '', tlName: 'TL', cls: 'VC7', n: 5 }]);
  assert.deepEqual([o.n, o.free, o.core, o.comm], [15, 50, 10, 5]);
});
test('one row for a person with two IDs: need once, both stocks', () => {
  const code = cut(src('tagRequest.js'), '  function onePerPerson(rows) {', '  async function loadNeeds(force) {');
  const f = new Function('norm', 'num', 'basisDays', `${code}; return onePerPerson;`)((x) => String(x).trim().toUpperCase(), (x) => Number(x) || 0, () => 24);
  const r = f([{ ch: 'ff', kind: 'agent', name: 'Dinesh', id: '1', stock: 1, cover: 0.1, need: 157, mtd: 240, priority: 'High' }, { ch: 'ff', kind: 'agent', name: 'DINESH ', id: '2', stock: 2, cover: 0.2, need: 157, mtd: 240, priority: 'High' }, { ch: 'gv', kind: 'agent', name: 'Dinesh', id: '3', stock: 0, need: 5, mtd: 9, priority: 'High' }]);
  assert.equal(r.length, 2); assert.deepEqual([r[0].stock, r[0].need, r[0].cover, r[0].ids], [3, 157, 0.3, ['1', '2']]);
});
test('planner growth compares a day with a day', () => {
  const code = cut(src('dispatchPlanner.js'), '  function lastDays(ch) {', '  /** Row + calc');
  const pace = new Function('chBasis', 'U', `${code}; return pace;`)(() => ({ ym: '2026-12' }), { reportYm: () => '2026-12', prevMonthKey: () => '2026-11' });
  assert.equal(Math.round(pace(25843 / 24, 37173, 'ff')), -13); assert.equal(pace(1, 0, 'ff'), null);
});
