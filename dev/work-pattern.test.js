// v3.125.1037 — working pattern of an agent (Master Search profile): builder, lookup and the numbers shown on the card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createPattern, patternOf, teamOf, weekdayOf } from '../work-pattern.js';

const FROM = '2026-09-28', TO = '2026-12-26';   // 90 days, Monday to Saturday
const day = (n) => new Date(Date.parse(`${FROM}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
function sample() {
  const p = createPattern(FROM, TO);
  for (let i = 0; i < 90; i++) {
    const d = day(i), w = weekdayOf(d);
    for (let k = 0; k < (w === 5 ? 6 : 2); k++) p.add('ff', '101', 'Ravi Kumar', 'UMESH', 'T1', d, 10 + (k % 3));      // day, best on Saturday
    p.add('ff', '102.0', 'Night Point', 'Umesh', 'T1', d, 23); p.add('ff', '102', 'Night Point', 'UMESH', 'T1', d, 0);   // night, across midnight
    p.add('gv', 'G1', 'Sunil Kumar', 'GV TL', 'S1', d, 9); p.add('gv', 'G2', 'Sunil Kumar', 'GV TL', 'S1', d, 21);
  }
  p.add('ff', '103', 'RAVI  KUMAR', 'UMESH', 'T1', day(3), -1);          // same name, second ID, no time
  p.add('ff', '104', 'New Agent', 'APS', '', day(88), 12);
  p.add('ff', '104', 'New Agent', 'APS', '', '2026-12-27', 12);          // outside the window
  return JSON.parse(JSON.stringify(p.pack()));                           // as it comes back from the saved copy
}

test('one agent: tags, weekdays and hours; First Forward joins the IDs of one name, GV does not', () => {
  const d = sample(), a = patternOf(d, { ch: 'ff', id: '101', name: 'Ravi Kumar' });
  assert.equal(a.agents, 2);
  assert.equal(a.total, a.days.reduce((x, y) => x + y, 0)); assert.equal(a.timed, a.total - 1);
  assert.equal(a.days[5], 13 * 6); assert.equal(a.count.reduce((x, y) => x + y, 0), 90); assert.equal(a.count[6], 12);
  const g = patternOf(d, { ch: 'gv', id: 'G1', name: 'Sunil Kumar' });
  assert.equal(g.total, 90); assert.equal(g.grid.every((r) => r[21] === 0), true);
  assert.equal(patternOf(d, { ch: 'gv', id: '', name: 'sunil kumar' }).total, 180);
  assert.equal(patternOf(d, { ch: 'ff', id: '999', name: 'Nobody' }), null);
});

test('a TL has the whole team, and a new agent is measured from his first tag', () => {
  const d = sample(), tl = patternOf(d, { ch: 'ff', name: 'Umesh', tl: true });
  assert.equal(tl.agents, 3); assert.equal(tl.months.prev.ym, '2026-11'); assert.equal(tl.months.cur.ym, '2026-12');
  const n0 = patternOf(d, { ch: 'ff', id: '102', name: 'Night Point' }); assert.equal(n0.months.prev.total, 60); assert.equal(n0.months.cur.total, 52); assert.equal(n0.months.cur.grid.flat().reduce((x, y) => x + y, 0), 52);
  assert.equal(tl.total, patternOf(d, { ch: 'ff', id: '101', name: 'Ravi Kumar' }).total + patternOf(d, { ch: 'ff', id: '102', name: 'x' }).total);
  const team = teamOf(d, { ch: 'ff', name: 'Umesh' }); assert.deepEqual(team.map((x) => x.id).sort(), ['101', '102']);   // 103 issued only in October
  const at23 = (t) => t.split(' ').reduce((n, p) => { const [c, k] = p.split(':'); return n + (parseInt(c, 36) % 24 === 23 ? parseInt(k, 36) : 0); }, 0);
  assert.equal(at23(team.find((x) => x.id === '102').cur), 26); assert.equal(at23(team.find((x) => x.id === '101').cur || '0:0'), 0);
  const n = patternOf(d, { ch: 'ff', id: '104', name: 'New Agent' });
  assert.equal(n.total, 1); assert.equal(n.first, day(88)); assert.equal(n.count.reduce((x, y) => x + y, 0), 2);
});

test('the card: day or night, the best three hours also across midnight, too few tags, plain English', () => {
  const FF = {}; vm.runInNewContext(readFileSync(new URL('../workPattern.js', import.meta.url), 'utf8'), { window: { FF }, URLSearchParams, setTimeout, Date, Map });
  const f = FF.workPattern._facts, d = sample();
  const a = f(patternOf(d, { ch: 'ff', id: '101', name: 'Ravi Kumar' }));
  assert.equal(a.kind, 'day'); assert.equal(a.bi, 5); assert.equal(a.avg[5], 6); assert.equal(a.best.at, 10); assert.equal(a.dayPct, 100);
  const n = f(patternOf(d, { ch: 'ff', id: '102', name: 'Night Point' }));
  assert.equal(n.kind, 'night'); assert.equal(n.nightPct, 100); assert.ok(n.best.at === 22 || n.best.at === 23);
  assert.equal(f(patternOf(d, { ch: 'ff', id: '104', name: 'New Agent' })).state, 'few'); assert.equal(f(null).state, 'none');
  const q = { ch: 'ff', id: '102', name: 'Night Point' }; FF.workPattern._cache.set('ff|a|102|Night Point', { at: Date.now(), state: 'ok', data: patternOf(d, q), day: -1 });
  const h = FF.workPattern.html(q); assert.match(h, /all of November, December to the 26th/); assert.match(h, /<mark title="Average of the last 90 days">Best day: /); assert.match(h, /Last month: <b>30<\/b>/); assert.match(FF.workPattern.badge(q), /Night worker/); assert.doesNotMatch(h, /undefined|NaN/);
});
