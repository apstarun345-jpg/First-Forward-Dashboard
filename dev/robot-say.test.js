// v3.125.1054 — robotSay.js: the robot tells news in whole Hindi sentences; no English text of a notification is ever read out.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { forVoice } from '../hindi-names.js';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const box = {}; new Function('window', read('robotSay.js'))(box); const S = () => box.FF.robotSay.create({ nm: (x) => `⟪${x}⟫`, me: () => 'admin' });
const bare = (s) => s.replace(/⟪[^⟫]*⟫/g, '').replace(/VC\d+\+?/g, ''), clean = (s) => assert.doesNotMatch(bare(s), /[A-Za-z]|undefined|NaN|नई/, s);
const act = (o, data) => ({ at: '2026-12-28T06:00:00Z', actor: 'admin', who: 'Admin', action: 'tag_request_updated', target: '1', note: 'approved · 60 tags', data, ...o });

test('his own approval: "Boss, you …", with the name, the tags and what is left', () => {
  const s = S(); for (let i = 0; i < 6; i++) { const r = s.audit(act({}, { did: 'approved', names: ['RAHUL SHARMA'], total: 60, left: 3, many: 1 })); clean(r.say); assert.match(r.say, /^बॉस, /); assert.match(r.say, /RAHUL SHARMA/); assert.match(r.say, /60 टैग/); assert.match(r.say, /3 (और )?रिक्वेस्ट/); assert.doesNotMatch(r.say, /admin/i); assert.equal(r.title, 'Request approved'); assert.match(r.head, /^You approved the request of RAHUL SHARMA/); }
  assert.match(s.audit(act({}, { did: 'approved', names: ['A'], total: 5, left: 0 })).say, /कोई रिक्वेस्ट बाकी नहीं/); assert.match(s.audit(act({ actor: 'ravi', who: 'Ravi Kumar' }, { did: 'rejected', names: ['A'], total: 5 })).say, /Ravi Kumar⟫ ने/);
});
test('a change without a new status is not called an approval', () => { const r = S().audit(act({}, { did: '', names: ['RAHUL'], total: 60 })); assert.match(r.say, /बदलाव किया है/); assert.doesNotMatch(r.say, /अप्रूव/); });
test('several approvals in a row are told once, together', () => {
  const s = S(), L = s.gather([1, 2, 3].map((n) => act({ at: `2026-12-28T06:0${n}:00Z`, target: String(n) }, { did: 'approved', names: [`N${n}`], total: 10, left: 3 - n, many: 1 }))); assert.equal(L.length, 1); assert.equal(L[0].data.total, 30); assert.equal(L[0].data.many, 3); const r = s.audit(L[0]); assert.match(r.say, /3 रिक्वेस्ट/); assert.match(r.say, /30 टैग/); clean(r.say);
  assert.equal(s.gather([act({}, { did: 'approved', names: ['A'] }), act({}, { did: 'rejected', names: ['B'] })]).length, 2);
});
test('requests: who sent it, for whom, how many; the second copy of the same news is silent', () => {
  const s = S(), x = { type: 'request', title: '🏷️ Tag request · Pooja Verma', body: '2 agents · 90 tags — MANOJ JAIN 60 (📮302001), NEHA 30', meta: { username: 'pooja', total: 90 } }; for (let i = 0; i < 3; i++) { const r = s.note(x); clean(r.say); assert.match(r.say, /Pooja Verma/); assert.match(r.say, /MANOJ JAIN⟫ और ⟪NEHA/); assert.match(r.say, /90 टैग/); }
  const own = s.note({ ...x, title: '🏷️ Tag request · Admin', meta: { username: 'admin', total: 90 } }).say; clean(own); assert.match(own, /आपकी रिक्वेस्ट/); assert.equal(s.note({ type: 'request', title: '✅ Tag request has been sent', body: '1 agent · 5 tags' }).quiet, true);
});
test('every kind of notification has its own sentence, and an unknown one is not read out', () => {
  const s = S(); let now = 1e12; const n = (o) => { now += 3600e3; const r = s.note({ type: 'info', body: '', meta: {}, ...o }, now).say; clean(r); assert.ok(r, JSON.stringify(o)); return r; }, other = n({ title: 'Something new' });
  for (const o of [{ type: 'alert', title: '⏰ 3 tag requests waiting for approval' }, { title: 'x', meta: { dataArrival: true, rows: [{ source: 'GV Master', delta: 15, now: 144 }] } }, { title: 'x', meta: { dataArrival: true, rows: [{ source: 'EIR', delta: 1240 }, { source: 'Toll Debit', delta: 5, sub: '27 Dec · ₹12,34,567' }] } }, { title: 'x', meta: { source: 'stock-out', alertCard: { rows: [{ name: 'A · FF direct' }] } } }, { title: 'x', meta: { source: 'eir-late' } }, { title: '🆕 New agent in Sheet4 · RAVI', meta: { source: 'new-agents' } },
    { title: 'RAVI · New tag', meta: { source: 'entity-update', entityName: 'RAVI', entityKind: 'agent', tags: [{ cls: 'VC4', type: 'Replacement', comm: 85 }] } }, { title: 'RAVI · Stock update', body: 'GV Direct · Stock -5, now 40', meta: { source: 'entity-update', entityName: 'RAVI', entityKind: 'tl' } }, { title: '🔍 Pooja · Searched raju', meta: { live: true } }, { title: '🔍 RAVI · Searched', meta: { personalLinkId: 1 } }, { title: '👤 Ravi ne Tag Request form open kiya', meta: { employeeName: 'Ravi' } },
    { type: 'login', title: '🔐 User login', body: 'Mohit logged in via x.', meta: { username: 'mohit' } }, { type: 'signup', title: '🆕 New signup', meta: { name: 'Mohit' } }, { title: 'VC4 stock cover ≈ 9 days', meta: { band: 'red', cover: 9 } }, { type: 'digest', title: 'Daily digest', meta: { ffMtd: 5, gvMtd: 6 } }, { type: 'alert', title: '📉 Agent anomaly · 4 agent 50%+ down', body: 'RAVI (1 vs avg 9)', meta: { count: 4 } }, { title: '⏰ Follow-up · 5 agent(s) silent for 7+ days', meta: { count: 5, days: 7 } }, { type: 'alert', title: '📗 2 request Google Sheet entries are stuck' }]) assert.notEqual(n(o), other, JSON.stringify(o));
});
test('the same visitor is told once in ten minutes', () => { const s = S(), x = { type: 'activity', title: '👆 Pooja · Stock', meta: { live: true } }; assert.ok(s.note(x, 1e12).say); assert.equal(s.note(x, 1e12 + 6e4).say, ''); assert.ok(s.note(x, 1e12 + 11 * 6e4).say); });
test('daily lines and alerts of the operations module', () => {
  const s = S(), rows = [{ name: 'ANIL KUMAR (TL RAVI) · FF', val: 'stock 12 · 3.1/day' }]; for (const [k, t] of [['stzero', '🚫 Working'], ['stlow', 'x'], ['need', '🎯 To pass last month (5,000) you need 200 per day'], ['rr', '⚡ Run-rate 99/day · forecast 3,083'], ['inactive', '😴 12 agents'], ['spot', '👤 #3 RAVI (TL X) · FF'], ['todo', '📋 5 things']]) { const r = s.feed(`srv:${k}:2026`, t, rows); clean(r); assert.match(r, /^बॉस/); } assert.equal(s.feed('srv:unknown:1', 'x', rows), '');
  for (const t of ['nostock', 'lowcover', 'deadstock', 'lowissue', 'crash', 'stale', 'degrowth', 'growth', 'odd']) clean(s.ops({ type: t, a: { name: 'RAVI' }, ag: { stock: 5, cur: 9 } }));
});
test('common English words of names and firms are read as words', () => { assert.equal(forVoice('approved Corporation'), 'अप्रूव कॉर्पोरेशन'); assert.match(read('mascot.js'), /'robotSay', 'robotPlus'/); });
test('the sign behind a name is said letter by letter, a surname stays a name', () => {
  const sp = box.FF.robotSay.spell; for (const [a, b] of [['PRAKHAR SINGH US', 'PRAKHAR SINGH U S'], ['AMAN KUMAR APS', 'AMAN KUMAR A P S'], ['RAKESH NAYAK NH', 'RAKESH NAYAK N H'], ['SUNIL AM', 'SUNIL A M'], ['RAVI-TOC', 'RAVI T O C']]) assert.equal(sp(a), b);
  for (const n of ['GOVIND SEN', 'RAVI DAS', 'IMRAN ALI', 'PANKAJ RAO', 'SITA RAM', 'MD ALI', 'ABC PVT LTD', 'US', 'RAJ', 'ANIL ROY']) assert.equal(sp(n), n);
  assert.equal(forVoice('⟪Prakhar Singh U S⟫ का'), 'प्रखर सिंह यू·एस का'); assert.equal(forVoice('Aman A P S, Rakesh N H'), 'अमन ए·पी·एस, राकेश एन·एच');
});
test('frequent agent names are read right', () => { for (const [a, b] of [['NAYAK', 'नायक'], ['SWAMI', 'स्वामी'], ['PATHAN', 'पठान'], ['RAHMAN', 'रहमान'], ['GOSWAMI', 'गोस्वामी'], ['SAHNI', 'साहनी'], ['MITHLESH', 'मिथिलेश']]) assert.equal(forVoice(a), b); });
test('the robot\'s own news speaks to him, without stiff words', () => { const m = read('mascot.js'); assert.match(m, /के वाई सी देखना पड़ेगा/); assert.doesNotMatch(m, /ज़्यादा ग्रोथ दी है|कमबैक!|डिस्पैच का असर|फ़ुल के वाई सी सिर्फ़/); });
