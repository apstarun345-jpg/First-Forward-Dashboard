// v3.125.1065 — Sheet Guard: the rules for every sheet, the courier sheets, and what the robot says
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dateOf, statusOf, parseCourier, courierState, troubles, missingParcels, tabNames, prevYm, dayRule, importRule, dropRule, masterRule, createGuard, sayOf } from '../sheet-guard.js';
import '../sheetGuard.js';
const R = globalThis.FF.sheetGuard.rules, at = (s) => Date.parse(`${s}+05:30`);

test('dates and statuses the way they are typed', () => {
  assert.deepEqual(['03.12.2026', '12-12-2026', '28-12-26', '1711.2026', '3.11.2026', '2026-12-03', 'soon', '31-02-26'].map(dateOf), ['2026-12-03', '2026-12-12', '2026-12-28', '2026-11-17', '2026-11-03', '2026-12-03', '', '']);
  assert.deepEqual(['DELIVERED', 'Delivered', 'INTRASIT', 'SHIPED', 'OFD', 'RTO AGENT REQUEST', 'Code verified cancellation', '', '53310210024776', 'Undelivered'].map(statusOf), ['delivered', 'delivered', 'way', 'way', 'out', 'back', 'cancelled', 'none', 'odd', 'out']);
});
const DTDC = [['DATE', 'STATUS', 'AWB', 'NAME', 'PIN COAD', 'TO ADD .', 'PIN COA', 'MODE', 'WT', 'COURIER'], ['23-12-26', 'INTRASIT', 'W1', 'RAVI KUMAR', '803101', 'BIHAR', '9000000001', 'EXPRESS', '0.5', 'DTDC'], ['28-12-26', 'INTRASIT', 'W2', 'MUKESH', '491441', 'CG', '9000000002', 'EXPRESS', '0.5', 'DTDC'], ['16-12-26', '53310210024776', 'W3', 'SUNIL', '332001', 'RAJ', '9000000003', 'EXPRESS', '0.5', 'DTDC'], ['09-12-26', 'Delivered', 'W4', 'ANIL', '302001', 'RAJ', '9000000004', 'EXPRESS', '0.5', 'DTDC'], ['', '', '', '', '', '', '', '', '', '']];
test('a courier tab: wrong headings do not matter, stuck parcels and wrong rows are found', () => {
  const p = parseCourier(DTDC, { sheet: 'dtdc', ym: '2026-12' }); assert.equal(p.ok, true); assert.equal(p.rows.length, 4); assert.equal(p.rows[0].mobile, '9000000001'); assert.equal(p.rows[0].pin, '803101'); assert.equal(p.rows[0].row, 2);
  const s = courierState(p.rows, '2026-12-29'); assert.deepEqual([s.total, s.delivered, s.way, s.odd, s.late, s.wrong, s.last], [4, 1, 2, 1, 1, 1, '2026-12-28']); assert.equal(p.rows[0].t[0].t, 'On the way for 6 days'); assert.equal(p.rows[1].t.length, 0);
  assert.equal(parseCourier([['a', 'b'], ['1', '2']]).ok, false);
  assert.deepEqual(troubles({ status: 'none', date: '2026-12-28', dateRaw: '', awb: 'X', mobile: '9', pin: '1', ym: '2026-12' }, '2026-12-29'), []);
});
test('sent on the site but in no courier sheet: by mobile, or pincode and first name', () => {
  const rows = parseCourier(DTDC, { ym: '2026-12' }).rows, q = (id, a, d = '2026-12-23T06:00:00Z') => ({ id, status: 'dispatched', dispatchedAt: d, agent: a });
  assert.deepEqual(missingParcels([q('1', { name: 'Ravi', mobile: '+91 90000 00001' }), q('2', { name: 'Mukesh Sahu', pincode: '491441' }), q('3', { name: 'Nobody', mobile: '9111111111', pincode: '110001' }), q('4', { name: 'Fresh' }, '2026-12-29T05:00:00Z')], rows, at('2026-12-29T15:00')).map((x) => x.id), ['3']);
});
test('issuance by day: late, fallen, fine', () => {
  const days = Array.from({ length: 20 }, (_, i) => ({ d: new Date(Date.UTC(2026, 11, 9 + i)).toISOString().slice(0, 10), n: 100 })), now = at('2026-12-29T15:00');
  assert.equal(dayRule(days, now).state, 'ok'); assert.equal(dayRule(days.slice(0, -1), now).code, 'late'); assert.equal(dayRule(days.slice(0, -1), at('2026-12-29T10:00')).state, 'ok', 'before the hour it is due');
  assert.equal(dayRule([...days.slice(0, -1), { d: '2026-12-28', n: 20 }], now).code, 'fall'); assert.equal(dayRule([], now).code, 'empty');
  assert.equal(dayRule([...days, { d: '2026-12-29', n: 3 }], now, { lag: 0 }).state, 'ok', 'the running day is not a fall');
});
test('morning import, sudden drop, agent master, month tabs', () => {
  assert.equal(importRule(at('2026-12-29T09:20'), at('2026-12-29T15:00')).state, 'ok'); assert.equal(importRule(at('2026-12-28T09:20'), at('2026-12-29T15:00')).code, 'late'); assert.equal(importRule(at('2026-12-28T09:20'), at('2026-12-29T09:00')).state, 'ok');
  assert.equal(dropRule(0, 100).code, 'empty'); assert.equal(dropRule(50, 100).code, 'drop'); assert.equal(dropRule(90, 100), null); assert.equal(dropRule(5, 0), null);
  assert.deepEqual([masterRule([{ id: '1', name: 'A', tlName: 'T', mobile: '9000000001' }, { id: '1', name: 'B', tlName: '', mobile: '' }])].map((m) => [m.n, m.twice, m.noTl, m.noMob])[0], [2, 1, 1, 1]);
  for (const t of ['DEC 2026', 'dec 2026', 'Dec 26', 'December 2026']) assert.ok(tabNames('2026-12').includes(t), t); assert.equal(prevYm('2026-01'), '2025-12');
});
test('the guard: a trouble is news once a day, a failed read is tried three times, a healed sheet is told', async () => {
  let now = at('2026-12-29T15:00'), r = { state: 'bad', last: '', note: 'x', code: 'late' }, err = false; const state = {}, seen = [];
  const g = createGuard({ state, now: () => now, onNews: (L) => seen.push(L.length), checks: [{ key: 'stock', name: 'S', group: 'G', every: 1, run: async () => { if (err) throw new Error('busy'); return r; } }] });
  assert.equal(g.items()[0].state, 'wait'); await g.run(); assert.equal(g.news()[0].key, 'srv:guard:stock:late:2026-12-29'); assert.match(g.news()[0].say, /स्टॉक डेटा/); const since = g.items()[0].since; now += 6e5; await g.run(); assert.equal(g.items()[0].since, since);
  r = { state: 'ok', last: '', note: '' }; now += 6e5; await g.run(); assert.match(g.news()[0].key, /fixed/); err = true; for (let i = 0; i < 2; i++) { now += 6e5; await g.run(); } assert.equal(g.items()[0].state, 'ok'); now += 6e5; await g.run(); assert.equal(g.items()[0].code, 'read');
  for (const c of ['late', 'stuck', 'tab', 'unsent', 'read', 'missing']) assert.doesNotMatch(sayOf('dtdc', c, { n: 3 }), /undefined|NaN/);
});
test('the robot understands and answers', () => {
  assert.equal(R.asks('sab sheet theek hai kya').k, 'sheets'); assert.equal(R.asks('kaunse parcel atke hain').k, 'parcels'); assert.deepEqual(R.asks('Raju ka parcel kahan hai'), { k: 'who', who: 'raju' }); assert.equal(R.asks('raju ka stock'), null); assert.equal(R.asks('parcel bhejna hai'), null);
  const D = { today: '2026-12-29', names: { way: 'On the way', delivered: 'Delivered' }, items: [{ state: 'ok' }, { state: 'watch', name: 'DTDC', note: '22 parcels' }], news: [{ key: 'a', say: 'बॉस, कुछ।', prio: false }], couriers: [{ total: 4, delivered: 1, way: 2, out: 0 }], parcels: [{ n: 'RAJEEV KUMAR', d: '2026-12-23', a: 'W1', c: 'DTDC', st: 'way', t: ['On the way for 6 days'], m: '9000000001', pin: '' }] };
  assert.match(R.answer({ k: 'who', who: 'rajiv' }, D).say, /23 दिसंबर/); assert.equal(R.find(D.parcels, '9000000001').length, 1); assert.equal(R.find(D.parcels, 'mohit').length, 0); assert.match(R.answer({ k: 'parcels' }, D).say, /4 पार्सल/); assert.match(R.answer({ k: 'sheets' }, D).say, /1 शीट ठीक/);
  const p = R.pick(D.news, null, '2026-12-29'); assert.equal(p.list.length, 1); assert.equal(R.pick(D.news, p.told, '2026-12-29'), null); assert.ok(R.pick(D.news, p.told, '2026-12-30'));
});
test('wired', () => { const s = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8'); assert.match(s, /'\/api\/guard'/); assert.match(s, /BLOCKED_FILES = new Set\(\['server.js', 'sheet-guard.js'/); assert.match(fs.readFileSync(new URL('../mascot.js', import.meta.url), 'utf8'), /sheetGuard\.next/); });
