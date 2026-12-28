// v3.125.1058 — robotMate.js: opinion, a word about the work done, the day in a few sentences.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const box = {}; new Function('window', fs.readFileSync(new URL('../robotMate.js', import.meta.url), 'utf8'))(box); const M = box.FF.robotMate, nm = (n) => n, now = Date.parse('2026-12-28T06:00:00Z');
const x = (o) => ({ nm, now, pend: [], open: [], out: [], calls: [], ...o });
test('what is a question for an opinion or the day', () => {
  for (const q of ['tumhari kya raay hai', 'pehle kya karu', 'aaj mujhe kya karna chahiye', 'kahan se shuru karu', 'tumhare hisab se kya kare']) assert.equal(M.asks(q), 'opinion', q);
  for (const q of ['aaj ka din kaisa raha', 'din kaisa gaya']) assert.equal(M.asks(q), 'day', q); for (const q of ['Raju ka stock', 'aaj kitne tag lage', 'aaj ka stock kaisa raha', 'kisko call karna hai']) assert.equal(M.asks(q), '', q);
});
test('an old request comes first, then stock, then the call; each with its reason', () => {
  const O = M.opinion(x({ pend: [{ name: 'Raju', at: now - 26 * 3600e3 }, { name: 'B', at: now }], out: [{ name: 'Mohit', rate: 6, send: 90 }], calls: [{ name: 'Mohit', k: 'out' }, { name: 'Amit', k: 'stopped' }] }));
  assert.deepEqual(O.S.map((s) => [s.k, s.name]), [['req', 'Raju'], ['out', 'Mohit'], ['call', 'Amit']]); assert.match(O.say, /^मेरे हिसाब से पहले रिक्वेस्ट निपटा लीजिए।.*Raju की तो कल से.*उसके बाद Mohit को स्टॉक भेज दीजिए।$/);
});
test('no advice to send stock when a request is already on its way; nothing to do is said plainly', () => { assert.equal(M.steps(x({ out: [{ name: 'Mohit', rate: 6 }], open: ['MOHIT'], calls: [{ name: 'Mohit', k: 'out' }] })).length, 0); assert.match(M.opinion(x({})).say, /रुका हुआ नहीं है/); });
test('a talk without result: something else this time', () => { assert.match(M.again({ how: 'wa' }, { state: 'quiet' }), /सीधे फ़ोन/); assert.match(M.again({ how: 'call', said: 'kal' }, { state: 'quiet' }), /पक्की तारीख़/); assert.match(M.again({ how: 'call' }, { state: 'better' }), /असर/); assert.equal(M.again({}, { state: 'open' }), ''); });
test('praise only for work that was done, once a day', () => { assert.equal(M.cheer({ calls: 0, callN: 0, req: 0, pend: 0 }), null); assert.equal(M.cheer({ calls: 5, callN: 10, req: 0, pend: 2 }).k, 'half'); assert.equal(M.cheer({ calls: 6, callN: 10, req: 0, pend: 2 }, ['half']), null); assert.equal(M.cheer({ calls: 10, callN: 10, req: 0, pend: 2 }, ['half']).k, 'calls'); assert.equal(M.cheer({ calls: 0, callN: 0, req: 3, pend: 0 }).k, 'req'); assert.equal(M.cheer({ calls: 0, callN: 0, req: 3, pend: -1 }), null); });
test('the day: good, usual or slow by the usual day, his own work, tomorrow first', () => {
  const S = [{ next: 'Mohit को स्टॉक भेज दीजिए' }]; assert.match(M.day({ gv: 120, avg: 100, calls: 7, req: 5, S, evening: true }), /अच्छा रहा.*20 ज़्यादा।.*7 लोगों से बात की और 5 रिक्वेस्ट निपटाईं। कल सुबह सबसे पहले Mohit/);
  assert.match(M.day({ gv: 50, avg: 100, S: [], evening: true, over: true }), /धीमा.*आराम कीजिए/); assert.doesNotMatch(M.day({ gv: 50, avg: 100, S: [] }), /आपने आज|धीमा/);
});
