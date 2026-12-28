// v3.125.1057 — rules of callList.js (who is phoned today and why) and speedMeter.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const box = {}; new Function('window', 'document', read('callList.js'))(box, undefined); new Function('window', read('speedMeter.js'))(box); const R = box.FF.callList.rules;
const now = Date.parse('2026-12-21T06:00:00Z'), A = (name, o) => ({ ch: 'FF', name, id: name, tl: '', direct: true, cur: 0, last: 0, stock: 0, rate: 0, ...o }), go = (rows, o) => R.build({ rows, now, ...o });

test('an agent under a TL is never on the list, his TL is, with the figures of the whole team', () => {
  const L = go([A('Raju', { direct: false, tl: 'Ashok Sen', cur: 0, last: 80 }), A('Mohit', { direct: false, tl: 'ASHOK SEN', cur: 0, last: 40 }), A('Ashok Sen', { stock: 30 })]);
  assert.equal(L.length, 1); assert.equal(L[0].kind, 'tl'); assert.equal(L[0].team, 2); assert.match(L[0].why[0], /120 tags last month/); assert.match(L[0].ask, /^30 tags/);
});
test('reasons: no stock, stopped, drop, KYC; a healthy agent is left alone', () => {
  const L = go([A('Out', { cur: 100, last: 100, rate: 5 }), A('Stop', { last: 90, stock: 5 }), A('Drop', { cur: 10, last: 300, stock: 400, rate: 0.5 }), A('Kyc', { cur: 60, last: 60, stock: 500, rate: 3 }), A('Fine', { cur: 60, last: 60, stock: 500, rate: 3 })], { kyc: [{ ch: 'ff', name: 'KYC', n: 60, full: 6 }] });
  assert.deepEqual(L.map((x) => [x.name, x.k]).sort(), [['Drop', 'drop'], ['Kyc', 'kyc'], ['Out', 'out'], ['Stop', 'stopped']]); assert.equal(L.find((x) => x.name === 'Out').send, 75); assert.match(L.find((x) => x.name === 'Kyc').why[0], /10% \(6 of 60/);
});
test('never more than ten, and not ten of one kind while others wait', () => {
  const rows = [...Array(20)].map((_, i) => A(`O${i}`, { cur: 900 + i, last: 900, rate: 30 })).concat([...Array(4)].map((_, i) => A(`S${i}`, { last: 50 }))); const L = go(rows); assert.equal(L.length, 10); assert.equal(L.filter((x) => x.t === 'work').length, 4);
});
test('whom he spoke to in the last three days waits; later he comes back with what he said', () => {
  const rows = [A('Raju', { last: 90 })], m = (d) => [{ name: 'RAJU', ch: 'ff', at: now - d * 864e5, said: 'kal se' }]; assert.equal(go(rows, { memos: m(1) }).length, 0); const L = go(rows, { memos: m(4) }); assert.equal(L.length, 1); assert.equal(L[0].again, 'You spoke 4 days ago: “kal se”');
});
test('in the first days of a month nobody is called for having no tags yet', () => { assert.equal(R.build({ rows: [A('Raju', { last: 90, stock: 80 })], now: Date.parse('2026-12-03T06:00:00Z') }).length, 0); });
test('the question about today is told apart from the one about earlier calls', () => {
  for (const q of ['aaj kisko call karna hai', 'aaj kis kis ko phone karu', 'aaj ke 10 call dikhao', 'call list dikhao']) assert.ok(R.asks(q), q);
  for (const q of ['kisko kisko call kiya tha', 'main call par hu', 'Prakhar ko phone kar diya', 'Raju ka stock']) assert.ok(!R.asks(q), q);
});
test('speed meter: adds days and sites, slowest first, says what it waited for', () => {
  const D = [{ day: 'a', site: 'mac', v: { 'home|phone': [2, 1000, 700, 0, 0, 0, 0], 'stock|phone': [2, 9000, 5000, 2, 2, 0, 0] } }, { day: 'a', site: 'live', v: { 'home|computer': [2, 3000, 2000, 0, 0, 0, 0] } }], L = box.FF.speedMeter.rows(D, { site: '', dev: '' });
  assert.deepEqual(L.map((x) => [x.p, x.n, x.avg, x.why]), [['stock', 2, 4500, 'api'], ['home', 4, 1000, '']]); assert.equal(box.FF.speedMeter.rows(D, { site: 'mac', dev: 'computer' }).length, 0);
});
test('list, marks and page times go to both sites', () => { assert.match(read('live-sync.js'), /'callDay', 'speedLog'/); });
