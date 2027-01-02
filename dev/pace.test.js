import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'pace.js'), 'utf8');
const ctx = { window: { FF: {} } }; vm.createContext(ctx); vm.runInContext(src, ctx);
const P = ctx.window.FF.pace;
const days = (from, to, n) => { const m = new Map(); for (let k = from; k <= to; k = P.addDays(k, 1)) m.set(k, typeof n === 'function' ? n(k) : n); return m; };

test('an agent who started mid-month is judged from his first sale, not from the 1st', () => {
  const s = days('2026-12-20', '2026-12-30', 5);
  const p = P.pace(s, '2026-12-30', { dataStart: '2026-11-01' });
  assert.equal(p.since, 'new'); assert.equal(p.start, '2026-12-20');
  assert.ok(Math.abs(p.rate - 5) < 1e-9);   // old way: 55 ÷ 30 days = 1.8/day
});

test('on the 1st the pace comes from the last 28 days, and the month is expected in full', () => {
  const s = days('2026-11-01', '2026-12-31', 4);
  const p = P.pace(s, '2026-12-31', { dataStart: '2026-11-01' });
  assert.equal(p.since, 'old'); assert.ok(Math.abs(p.rate - 4) < 1e-9);
  const e = P.expectMonth(p, 0, '2026-12-31', '2027-01', null);
  assert.equal(e.daysLeft, 31); assert.equal(e.expected, 124);
});

test('a restart after 14+ quiet days starts the count again; the last 7 days count double', () => {
  const s = new Map([...days('2026-11-01', '2026-11-20', 10), ...days('2026-12-10', '2026-12-30', 2)]);
  const p = P.pace(s, '2026-12-30', { dataStart: '2026-11-01' });
  assert.equal(p.since, 'restart'); assert.equal(p.start, '2026-12-10');
  const up = days('2026-12-01', '2026-12-30', (k) => (k >= '2026-12-24' ? 10 : 2));
  const q = P.pace(up, '2026-12-30', {});
  assert.ok(q.rate > q.rate28 && q.rate7 === 10);
});

test('Sundays weigh less in the days left; the range holds the expected number', () => {
  const tot = days('2026-11-16', '2026-12-27', (k) => (new Date(`${k}T00:00:00Z`).getUTCDay() === 0 ? 20 : 100));
  const w = P.weekdayWeights(tot, '2026-12-27', 6);
  assert.ok(w[0] < 0.4 && w[1] > 1);
  const e = P.expectMonth({ rate: 10, rate7: 12, rate28: 8 }, 100, '2026-12-27', '2026-12', w);
  assert.equal(e.daysLeft, 4); assert.ok(e.low <= e.expected && e.expected <= e.high);
});

test('no sale yet → no pace (the old way stays)', () => {
  assert.equal(P.pace(new Map(), '2026-12-30').rate, 0);
});
test('a few stray old rows do not move the start of the data', () => {
  const days = ['2026-09-02', '2026-09-14']; for (let d = '2026-09-29'; d <= '2026-10-20'; d = P.addDays(d, 1)) days.push(d);
  assert.equal(P.dataStartOf(days), '2026-09-29'); assert.equal(P.dataStartOf([]), '');
});
