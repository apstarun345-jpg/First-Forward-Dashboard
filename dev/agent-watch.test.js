import test from 'node:test';
import assert from 'node:assert/strict';
import { agentWatchCalc, byTl } from '../agent-watch.js';

const today = '2026-12-31';
const row = (date, name, n, extra = {}) => ({ date, ch: 'ff', name, tl: 'RAVI', cls: 'vc4', n, ...extra });
const days = (from, to) => { const out = []; for (let t = Date.parse(from); t <= Date.parse(to); t += 864e5) out.push(new Date(t).toISOString().slice(0, 10)); return out; };

test('a regular agent with 0 tags for the last 3 days is quiet; a new or slow one is not', () => {
  const rows = [
    ...days('2026-12-10', '2026-12-26').map((d) => row(d, 'Asha Devi', 3)),          // stopped after the 26th
    ...days('2026-12-10', '2026-12-30').map((d) => row(d, 'Mohan Lal', 2)),          // still working
    row('2026-12-20', 'Slow Singh', 6),                                              // one day only — not regular
    row('2026-12-30', 'Site', 50, { pseudo: true })
  ];
  const r = agentWatchCalc(rows, [], new Map(), today);
  assert.equal(r.last, '2026-12-30');
  assert.deepEqual(r.quiet.map((x) => x.name), ['Asha Devi']);
  assert.equal(r.quiet[0].lastDay, '2026-12-26');
  assert.equal(byTl(r.quiet)[0].tl, 'RAVI');
});

test('today\'s half day is not counted, and the last day comes from the issuance rows', () => {
  const rows = [...days('2026-12-10', '2026-12-27').map((d) => row(d, 'Asha Devi', 3)), row('2026-12-31', 'Asha Devi', 4), row('2026-12-30', 'Mohan Lal', 9)];
  const r = agentWatchCalc(rows, [], new Map(), today);
  assert.equal(r.last, '2026-12-30');
  assert.deepEqual(r.quiet.map((x) => x.name), ['Asha Devi']);
});

test('a delivered parcel with no tag sold since it was sent (7+ days) is idle stock', () => {
  const rows = [...days('2026-12-01', '2026-12-30').map((d) => row(d, 'Mohan Lal', 2)), ...days('2026-12-01', '2026-12-15').map((d) => row(d, 'Asha  devi', 1))];
  const reqs = [
    { id: 'a', no: 1, agent: { name: 'ASHA DEVI' } },        // sent the 18th, nothing since → idle
    { id: 'b', no: 2, agent: { name: 'Mohan Lal' } },        // selling → fine
    { id: 'c', no: 3, agent: { name: 'Asha Devi' } },        // sent 3 days ago → too early
    { id: 'd', no: 4, agent: { name: 'Nobody Known' } },     // not in the issuance → skipped
    { id: 'e', no: 5, agent: { name: 'Asha Devi' } }         // on the way → skipped
  ];
  const pm = new Map([['a', { s: 'delivered', d: '2026-12-18', c: 'DTDC', a: 'X1' }], ['b', { s: 'delivered', d: '2026-12-18' }], ['c', { s: 'delivered', d: '2026-12-27' }], ['d', { s: 'delivered', d: '2026-12-10' }], ['e', { s: 'way', d: '2026-12-10' }]]);
  const r = agentWatchCalc(rows, reqs, pm, today);
  assert.deepEqual(r.idle.map((x) => x.id), ['a']);
  assert.equal(r.idle[0].days, 12);
});
