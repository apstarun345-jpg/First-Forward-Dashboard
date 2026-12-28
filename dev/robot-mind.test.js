// v3.125.1056 — robotMind.js: whom he spoke to, what became of it, the right moment and the short account afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { micInUse, macOnAir, createVoiceFar, ONAIR_PATH } from '../robot-voice.js';
import { collect } from '../live-sync.js';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const box = {}; new Function('window', read('robotMind.js'))(box); const R = box.FF.robotMind.rules;
const src = read('mascot.js'), deva = new Function(`${src.slice(src.indexOf('  const DV_WORDS'), src.indexOf('  // 👤 v3.125.166'))};return deva;`)(), nm = (x) => `⟪${x}⟫`;
const T = (q) => { const x = R.told(deva(q)); return x && [x.who, x.topic, x.how]; }, day = (d, h = 11) => Date.parse(`2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00+05:30`);

test('"I told him": who, about what, how; in Latin and Devanagari', () => {
  assert.deepEqual(T('Prakhar ko KYC ke liye bol diya'), ['prakhar', 'kyc', 'told']); assert.deepEqual(T('राजू को स्टॉक के लिए फोन कर दिया'), ['raju', 'stock', 'call']); assert.deepEqual(T('प्रखर को के वाई सी के लिए बोल दिया है'), ['prakhar', 'kyc', 'told']);
  assert.deepEqual(T('bol diya'), ['', '', 'told']); assert.deepEqual(T('बोल दिया उसको'), ['', '', 'told']); assert.deepEqual(T('mohit se baat ho gayi'), ['mohit', '', 'told']); assert.deepEqual(T('govind sen ko message kar diya'), ['govind sen', '', 'wa']);
  for (const q of ['raju ka stock', 'raju ko bol do', 'raju ko nahi bola tha', 'kisko bola tha', 'raju ko whatsapp karo', 'request approve kar do', 'raju ki request approve kar di kya', 'total issuance']) assert.equal(T(q), null, q);
});
test('"Raju said …" is kept in his words', () => { const h = R.heard('राजू ने बोला कल से शुरू करूँगा', deva); assert.match(h.who, /^ra+ju$/); assert.equal(h.said, 'कल से शुरू करूँगा'); assert.equal(R.heard('Mohit Jain bola kal KYC pura kar dega', deva).topic, 'kyc'); for (const q of ['राजू का स्टॉक बताओ', 'raju ne kitne tag lagaye', 'raju bola kya?']) assert.equal(R.heard(q, deva), null, q); });
test('asking the memory, and forgetting', () => { assert.equal(R.asks('kisko kisko bola tha maine').act, 'list'); assert.deepEqual(R.asks('prakhar ka kya hua'), { act: 'who', who: 'prakhar' }); assert.deepEqual(R.asks(deva('प्रखर वाली बात भूल जाओ')), { act: 'drop', who: 'prakhar' }); assert.equal(R.asks(deva('किसको किसको बोला था')).act, 'list'); assert.equal(R.asks(deva('प्रखर का क्या हुआ')).who, 'prakhar'); assert.deepEqual(R.asks('prakhar wali baat bhool jao'), { act: 'drop', who: 'prakhar' }); assert.equal(R.asks('raju ka stock'), null); });
test('quiet: how long, and back', () => {
  const m = (q) => { const x = R.hush(deva(q)); return x && x.min; }; assert.equal(m('main call par hu'), 30); assert.equal(m('मैं कॉल पर हूँ'), 30); assert.equal(m('20 minute chup raho'), 20); assert.equal(m('ek ghante chup raho'), 60); assert.equal(m('chup raho'), 30); assert.equal(m('disturb mat karo'), 30); assert.equal(m('ab bolo'), 0); assert.equal(m('call khatam'), 0);
  for (const q of ['meeting mode shuru karo', 'aaj chup raho', 'raju ko call karo', 'call kisko karna hai']) assert.equal(m(q), null, q);
});
test('what became of it: better, the same, nothing done', () => {
  const kyc = { topic: 'kyc', base: { ym: '2026-12', n: 638, full: 10 } }; let o = R.outcome(kyc, { ym: '2026-12', n: 650, full: 11 }); assert.equal(o.state, 'same'); assert.match(o.say, /12 में से सिर्फ़ 1 /); o = R.outcome(kyc, { ym: '2026-12', n: 650, full: 21 }); assert.equal(o.state, 'better'); assert.match(o.say, /12 में से 11/); assert.equal(R.outcome(kyc, { ym: '2026-12', n: 638, full: 10 }).state, 'quiet'); assert.equal(R.outcome(kyc, { ym: '2027-01', n: 0, full: 0 }).state, 'open');
  assert.equal(R.outcome({ topic: 'stock', base: { ym: 'a', stock: 0 } }, { ym: 'a', stock: 50 }).state, 'better'); assert.match(R.outcome({ topic: 'work', base: { ym: 'a', cur: 10 } }, { ym: 'a', cur: 10 }).say, /एक भी टैग नहीं/); assert.match(R.outcome({ topic: '', base: { ym: 'a', cur: 10 } }, { ym: 'a', cur: 14 }).say, /4 टैग/);
});
test('it comes back after 1, 3 and 7 days, in the daytime, once a day', () => {
  const m = { at: day(20, 18), status: 'open', told: null }; assert.equal(R.due(m, day(20, 20)), false); assert.equal(R.due(m, day(21, 8)), false); assert.equal(R.due(m, day(21, 10)), true); m.told = { at: day(21, 10), n: 1 }; assert.equal(R.due(m, day(22)), false); assert.equal(R.due(m, day(23)), true); m.told = { at: day(27), n: 3 }; assert.equal(R.due(m, day(30)), false); assert.equal(R.due({ ...m, told: null, status: 'done' }, day(25)), false);
  assert.equal(R.ago(day(20, 23), day(21, 9))[0], 'कल'); assert.match(R.opener({ ...m, name: 'PRAKHAR', topic: 'kyc', how: 'told' }, day(21), nm), /^कल आपने के वाई सी के लिए ⟪PRAKHAR⟫ से बात की थी।$/);
});
test('after a quiet time everything in two lines, what matters first', () => {
  const d = R.digest([{ b: { k: 'gv', n: 5, now: 150 } }, { b: { k: 'req', names: ['RAHUL'], many: 1 } }, { b: { k: 'other' }, title: 'Login' }, { b: { k: 'req', names: ['MOHIT'], many: 1 } }, { b: { k: 'out', names: ['ANIL'] } }, { b: { k: 'gv', n: 9, now: 159 } }], 'call', nm);
  assert.match(d.say, /^बॉस, जब आप कॉल पर थे/); assert.ok(d.say.indexOf('ANIL') < d.say.indexOf('RAHUL')); assert.match(d.say, /2 रिक्वेस्ट आई हैं, ⟪RAHUL⟫ और ⟪MOHIT⟫ की/); assert.match(d.say, /159/); assert.doesNotMatch(d.say, /150|undefined|NaN/); assert.match(d.say, /1 छोटी बात/); assert.doesNotMatch(d.say.replace(/⟪[^⟫]*⟫/g, ''), /[A-Za-z]/); assert.ok(d.rows.length >= 4);
});
test('the microphone: yes or no, unknown when it is no Mac; the live site asks the Mac with a signature', async () => {
  assert.equal(micInUse('  Resources: audio-in BuiltInMicrophoneDevice'), true); assert.equal(micInUse('Resources: audio-out BuiltInSpeakerDevice'), false); assert.equal(await macOnAir(null, Date.now, 'linux'), null); assert.equal(await macOnAir((f, a, o, cb) => cb(null, 'Resources: audio-in X'), Date.now, 'darwin'), true);
  let asked = null; const far = createVoiceFar({ sign: () => 'ab'.repeat(32), fetchIt: async (u, o) => { asked = [u, o.headers['x-ff-sign']]; return { ok: true, json: async () => ({ on: true }) }; } }); assert.equal(await far.onAir(), null); far.heard('macbook-air.tail1.ts.net', 'ready'); assert.equal(await far.onAir(), true); assert.ok(asked[0].endsWith(ONAIR_PATH)); assert.ok(asked[1]);
});
test('the memory goes to both sites and belongs to its user', () => { assert.ok([...collect({ settings: {}, users: [], work: { robotMemo: { mm12345678: { id: 'mm12345678', name: 'A' } } } }).keys()].some((k) => /robotMemo/.test(k))); assert.match(read('server.js'), /M\[id\]\.user !== user\.username/); assert.match(read('settings.js'), /data-mcs="polite"/); });
test('no two functions of one name in the robot: the second would silently replace the first (requests were not told since v942)', () => { const c = {}; for (const m of src.matchAll(/^ {2}(?:async )?function (\w+)\(/gm)) c[m[1]] = (c[m[1]] || 0) + 1; assert.deepEqual(Object.keys(c).filter((k) => c[k] > 1), []); assert.match(src, /it\.grp = grpOf\(x\); it\.at = timeOf\(x\);/); });
