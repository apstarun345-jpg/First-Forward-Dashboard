import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return s.slice(i, j); };
const norm = (x) => String(x || '').trim().toUpperCase();
test('First Forward: one name under three IDs is one row with all the stock', () => {
  const fold = new Function('norm', 'clean', `${cut(src('performance.js'), "  const STOCK_KEYS = [", '  function reconcileAuthoritative() {')}; return foldSameName;`)(norm, (x) => String(x || '').trim());
  const idx = { byName: new Map([['DINESH', { cur: { total: 134 }, last: { total: 422 }, tls: new Set(['KALURAM']) }]]) };
  const rows = [{ name: 'Dinesh', id: '1', tlName: 'NA', stockTotal: 90, stockByClass: { VC4: 90 } }, { name: 'DINESH', agentId: '2', tlName: 'Kaluram', stockTotal: 47, stockByClass: { VC4: 40, VC5: 7 } }, { name: 'Quiet', id: '3', stockTotal: 5 }, { name: 'QUIET', id: '4', stockTotal: 6 }];
  assert.equal(fold(rows, idx), 1);
  assert.deepEqual(rows.map((r) => [r.agentId || r.id, r.stockTotal]), [['2', 137], ['3', 5], ['4', 6]]);
  assert.deepEqual([rows[0].stockByClass, rows[0].sameIds], [{ VC4: 130, VC5: 7 }, ['2', '1']]);
  assert.equal(fold(rows, idx), 0);
});
test('GV: namesakes with their own IDs stay separate in the request list', () => {
  const f = new Function('norm', 'num', 'basisDays', `${cut(src('tagRequest.js'), '  function onePerPerson(rows) {', '  async function loadNeeds(force) {')}; return onePerPerson;`)(norm, (x) => Number(x) || 0, () => 24);
  const r = f([{ ch: 'gv', kind: 'agent', name: 'Sunil Kumar', id: 'A1', need: 5 }, { ch: 'gv', kind: 'agent', name: 'SUNIL KUMAR', id: 'A2', need: 9 }]);
  assert.deepEqual(r.map((x) => x.need), [5, 9]);
});
