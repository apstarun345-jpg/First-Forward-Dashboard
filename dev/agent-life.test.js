// One rule for new / came back / inactive, over every saved month.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildLife, clipLife, lifeFinder, hadTagsBefore } from '../agent-life.js';
const row = (i, n, x = {}) => ({ i: [].concat(i), n, t: '900001', tn: 'Team One', ...x });
const months = {
  '2026-04': { rows: [row('100001', 'Old Id Agent'), row('100002', 'Stopped Agent'), row(['100007', '55'], 'A'), row(['100008', '55'], 'B')], alias: [] },
  '2026-08': { rows: [row(['200001', '100001'], 'Old Id Agent'), row('100003', 'Comeback Agent')], alias: [['100001', '200001']] },
  '2026-11': { rows: [row('200001', 'Old Id Agent')] },
  '2026-12': [{ rows: [row('200001', 'Old Id Agent')] }, { rows: [row('200001', 'Old Id Agent', { d: '2026-12-30' }), row('100004', 'Dec Starter', { d: '2026-12-20' })] }],
  '2027-01': { rows: [row('100003', 'Comeback Agent', { d: '2027-01-01' }), row('100005', 'Brand New', { d: '2027-01-02' }), row('100004', 'Dec Starter', { d: '2027-01-02' })] }
};
const life = buildLife(months);
test('an agent with a changed ID is one person; a shared ID joins nobody', () => {
  const f = lifeFinder(life);
  assert.equal(f('100001', ''), f('200001', '')); assert.equal(f('0200001', '')[3], '2026-12-30');
  assert.notEqual(f('100007', ''), f('100008', ''));
  assert.equal(hadTagsBefore(life, f('100003', ''), '2026-10'), true); assert.equal(hadTagsBefore(life, f('100005', ''), '2027-01'), false); assert.equal(f('999999', 'Nobody'), null);
  assert.equal(life.t.length, 1);
});
const load = (d) => { const w = { FF: { util: { reportYm: () => '2027-01' } } }; new Function('window', readFileSync(new URL('../agentLife.js', import.meta.url), 'utf8'))(w); if (d) w.FF.life._set(d); return w.FF.life; };
test('status on the Mac: new, back, inactive for how long, never', () => {
  const L = load({ ok: true, ff: life, gv: { from: '', yms: [], a: [], t: [] } }), S = (id, name, now) => L.status('ff', { id, name }, now);
  assert.equal(S('100005', 'Brand New', { cur: 3 }).k, 'new');
  const b = S('100003', 'Comeback Agent', { cur: 2 }); assert.equal(b.k, 'back'); assert.equal(b.text, 'Back after 4 months off');
  assert.equal(S('100004', 'Dec Starter', { cur: 4, last: 2 }).k, 'on'); assert.equal(S('100004', 'Dec Starter', { cur: 4, last: 2 }).sinceText, 'Working since Dec 2026');
  const i = S('100002', 'Stopped Agent', {}); assert.equal(i.k, 'idle'); assert.equal(i.n, 9); assert.match(i.text, /Inactive 9 months · last tag in Apr 2026/);
  const d = S('200001', 'Old Id Agent', { last: 5 }); assert.equal(d.n, 1); assert.match(d.text, /Inactive this month · \d+ days?/);
  assert.equal(S('777777', 'Unknown One', {}).k, 'never'); assert.equal(S('777777', 'Unknown One', { cur: 1 }).k, 'new');
});
test('the live site gets three months and only a mark for older ones', () => {
  const c = clipLife(life, '2027-01'); assert.deepEqual(c.yms, ['2026-11', '2026-12', '2027-01']);
  assert.ok(!/2026-0[1-9]|2026-10/.test(JSON.stringify(c)));
  const L = load({ ok: true, clip: 1, ff: c, gv: { from: '', yms: [], a: [], t: [] } }), S = (id, now) => L.status('ff', { id }, now);
  assert.equal(S('100003', { cur: 2 }).text, 'Back after a long break'); assert.equal(S('100005', { cur: 2 }).k, 'new');
  assert.equal(S('100002', {}).text, 'Inactive 3+ months');
  const again = clipLife(clipLife(life, '2026-12'), '2027-01'); assert.equal(lifeFinder(again)('100003', '')[4], 1);   // a saved copy still works next month
});
test('without the saved months the pages keep working', () => { const L = load(null); assert.equal(L.status('gv', { id: '123456' }, { cur: 1, last: 0 }).k, 'new?'); assert.equal(L.status('gv', { id: '123456' }, { cur: 0, last: 3 }).n, 1); });
