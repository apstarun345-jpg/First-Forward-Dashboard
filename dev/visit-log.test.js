import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { createVisitLog, GAP, cleanVisit } from '../visit-log.js';
const T = Date.now() - 6 * 3600e3, M = 60e3;
test('came, stayed, left, came again; logout ends a visit', () => {
  const v = createVisitLog('live', [], T); assert.equal(v.touch('m', 'MANISH', 'home', T), true); for (let i = 1; i <= 17; i++) assert.equal(v.touch('m', 'MANISH', 'stock', T + i * M), false);
  let [x] = v.list(0, T + 18 * M); assert.deepEqual([x.in, x.out, x.on, x.p], [T, T + 17 * M, true, 'stock']); assert.equal(v.list(0, T + 17 * M + GAP)[0].on, false);
  assert.equal(v.touch('m', 'MANISH', 'home', T + 60 * M), true); assert.equal(v.list(0).length, 2); assert.equal(v.end('m', T + 61 * M), true); assert.equal(v.list(0, T + 61 * M)[0].on, false); assert.equal(v.touch('m', 'MANISH', '', T + 62 * M), true);
});
test('a restart goes on with the same visit; the two sites tell each other once', () => {
  const a = createVisitLog('live', [], T); a.touch('m', 'M', '', T); a.touch('m', 'M', '', T + M); const b = createVisitLog('live', a.dump(), T + 2 * M); assert.equal(b.touch('m', 'M', '', T + 2 * M), false); assert.equal(b.list(0).length, 1);
  const mac = createVisitLog('mac', [], T); mac.touch('k', 'K', '', T); assert.equal(mac.merge(b.mine(0), T + 3 * M), 1); assert.equal(mac.merge(b.mine(0), T + 3 * M), 0); assert.equal(mac.merge([{ u: 'z', in: T, out: T, s: 'mac' }], T), 0); assert.equal(mac.list(0).length, 2); assert.equal(mac.mine(0).length, 1); assert.equal(mac.newestOther(), T + 2 * M);
  assert.equal(cleanVisit({ u: '', in: T, out: T }), null); assert.equal(cleanVisit({ u: 'a', in: T, out: T - 1 }), null); assert.equal(cleanVisit({ u: 'a', in: T - 40 * 864e5, out: T - 40 * 864e5 }), null);
});
test('wiring: admin only, server-only module, kept over a restart', () => {
  const s = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8'), f = fs.readFileSync(new URL('../siteVisits.js', import.meta.url), 'utf8');
  assert.match(s, /'\/api\/presence\/visits' && method === 'GET'\) \{\s+if \(!user \|\| user\.role !== 'admin'\)/); assert.match(s, /'visit-log\.js', 'req-inbox\.js'/); assert.match(s, /visits: Array\.isArray\(storedNotify\.visits\)/);
  const FF = { util: { esc: String } }; new Function('window', f)({ FF }); assert.equal(FF.siteVisits.total([{ in: 0, out: 10 }, { in: 5, out: 20 }, { in: 30, out: 31 }]), 21); assert.equal(FF.siteVisits.dur(75 * M), '1 h 15 min');
});

test('an update of the site does not cut a visit; the other site is judged by the last exchange', () => {
  const a = createVisitLog('live', [], T); a.touch('m', 'M', '', T); const kept = a.dump(), t2 = T + 12 * M, b = createVisitLog('live', kept, t2);
  assert.equal(b.list(0, t2 + 5e3)[0].on, true); assert.equal(b.touch('m', 'M', '', t2 + 40e3), false); assert.equal(b.list(0, t2 + M).length, 1); assert.equal(createVisitLog('live', kept, t2).list(0, t2 + 5 * M)[0].on, false); assert.equal(createVisitLog('live', kept, T + 40 * M).touch('m', 'M', '', T + 41 * M), true);
  const mac = createVisitLog('mac', [], t2); mac.merge(b.mine(0), t2 + M); assert.equal(mac.list(0, t2 + 4.5 * M)[0].on, true); mac.merge([], t2 + 5 * M); assert.equal(mac.list(0, t2 + 5 * M)[0].on, false);
});
