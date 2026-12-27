// v3.125.1038 — the robot on stock: nobody without stock gets a "lasts until" date; no stock / high / medium are separate; full sentences.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const FF = {}; const code = readFileSync(new URL('../smartQ.js', import.meta.url), 'utf8');
vm.runInNewContext(code.slice(code.indexOf('/* 📦 v3.125.1038')), { window: { FF }, Date, Map });
const R = FF.robotStock, opt = { days: 15, red: 7, orange: 15, now: Date.parse('2026-12-27T04:30:00Z') };
const rows = [
  { ch: 'GV', name: 'mohd yaseen', cur: 10, stock: 0, rate: 0.4 }, { ch: 'FF', name: 'BIG AGENT', cur: 90, stock: 0, rate: 3.5 },
  { ch: 'FF', name: 'NOT WORKING', cur: 0, stock: 0, rate: 0 }, { ch: 'FF', name: 'SLEEPING', cur: 0, stock: 80, rate: 0 },
  { ch: 'FF', name: 'HIGH ONE', cur: 260, stock: 30, rate: 10 }, { ch: 'GV', name: 'MEDIUM ONE', cur: 130, stock: 50, rate: 5 }, { ch: 'GV', name: 'FINE', cur: 130, stock: 500, rate: 5 },
  { ch: 'FF', name: 'TEAM', cur: 400, stock: 60, rate: 15, agents: 9 }
];

test('no stock, high and medium are three groups; people who do not work are in none', () => {
  const p = R.plan(rows, opt), n = (L) => L.map((x) => x.name).join();
  assert.equal(n(p.out), 'BIG AGENT,mohd yaseen'); assert.equal(n(p.high), 'HIGH ONE,TEAM'); assert.equal(n(p.medium), 'MEDIUM ONE');
  assert.equal(p.out[0].endEn, ''); assert.equal(p.out[0].send, 53); assert.equal(p.high[0].endEn, '30 Dec'); assert.equal(p.high[0].send, 120); assert.equal(p.medium[0].endEn, '6 Jan');
});
test('what is shown: no date without stock, board text is English', () => {
  const p = R.plan(rows, opt), c = R.card('out', p.out);
  assert.equal(c.rows[0].val, 'Send 53'); assert.match(c.head, /have no stock/);
  assert.doesNotMatch(JSON.stringify({ h: c.head, r: c.rows, t: c.title }), /Dec|until|Ends|[\u0900-\u097f]/);
  assert.equal(R.card('high', p.high).rows[0].val, 'Ends 30 Dec'); assert.match(R.card('high', p.high).rows[0].sub, /^send 120 /); assert.equal(R.card('medium', []), null);
});
test('what is said: a complete sentence with what to do', () => {
  const s = (name) => R.sayOne(R.status(rows.find((x) => x.name === name), opt));
  assert.match(s('mohd yaseen'), /एक भी टैग नहीं है.*काम चालू है.*जल्दी से जल्दी स्टॉक भेज/); assert.doesNotMatch(s('mohd yaseen'), /दिसंबर|तक/);
  assert.match(s('HIGH ONE'), /30 दिसंबर को ख़त्म.*हाई प्रायोरिटी.*आज ही करीब 120 टैग/); assert.match(s('MEDIUM ONE'), /6 जनवरी.*मीडियम प्रायोरिटी/);
  assert.match(s('SLEEPING'), /मत भेजिए/); assert.match(s('TEAM'), /टी एल TEAM की टीम/);
  const a = R.answer(R.plan(rows, opt)); assert.match(a.head, /2 without stock · 2 high priority · 1 medium priority/); assert.match(a.say, /एक भी टैग नहीं.*हाई प्रायोरिटी.*मीडियम प्रायोरिटी/);
  assert.equal(R.answer(R.plan([], opt)).title, 'Stock is fine');
});
