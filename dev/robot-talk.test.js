// v3.125.1053 — rules of robotTalk.js, robot-ask.js: requests by voice, waking, open questions, only known figures.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { known, figures, readAnswer, robotAsk } from '../robot-ask.js';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const box = {}; new Function('window', read('robotTalk.js'))(box); const R = box.FF.robotTalk.rules;
const src = read('mascot.js'), deva = new Function(`${src.slice(src.indexOf('  const DV_WORDS'), src.indexOf('  // 👤 v3.125.166'))};return deva;`)();
const o = (q) => R.orderOf(deva(q));

test('a request by voice: name, classes and quantities, in Latin or Devanagari', () => {
  assert.deepEqual(o('Raju ko 50 VC4 aur 10 VC12 ki request banao'), { who: 'raju', q: { VC4: 50, VC12: 10 }, ch: '' });
  assert.deepEqual(o('राजू को पचास वीसी फोर और दस वीसी बारह की रिक्वेस्ट बनाओ').q, { VC4: 50, VC12: 10 });
  assert.deepEqual(o('राजू को डेढ़ सौ वीसी 4 की रिक्वेस्ट').q, { VC4: 150 }); assert.deepEqual(o('raju ko do sau vc4 bhejo').q, { VC4: 200 });
  assert.deepEqual(o('VC4 100 VC12 20 raju sain ko dispatch karo'), { who: 'raju sain', q: { VC4: 100, VC12: 20 }, ch: '' });
  assert.deepEqual(o('राजू को 30 वीसी फाइव और 40 वीसी सेवन भेजना है'), { who: 'raju', q: { VC5: 30, VC7: 40 }, ch: '' });
  assert.equal(o('gv ke raju ko 20 vc4 bhejo').ch, 'GV'); assert.deepEqual(o('raju ko 20 vc20 bhejo').q, { VC4: 20 });
});
test('no request is made out of questions, the past, approvals or a missing quantity', () => {
  for (const q of ['raju ne 50 vc4 lagaye', 'raju ko 50 vc4 bheje the kya', 'raju ki 50 vc4 wali request approve karo', 'raju ko kitne vc4 bheje', 'raju ko vc4 bhej do', 'raju ka stock', '50 vc4 bhejo']) assert.equal(o(q), null, q);
});
test('"Hey Robot" and its own name wake it, other talk does not', () => {
  assert.equal(R.woken('hey robot raju ka stock', ''), 'raju ka stock'); assert.equal(R.woken('हे रोबोट', ''), ''); assert.equal(R.woken('hey chitti kya haal', 'Chitti'), 'kya haal');
  for (const q of ['robot', 'kal robot dekha tha', 'raju ka stock', 'hey raju']) assert.equal(R.woken(q, 'Chitti'), null, q);
});
test('what kind of sentence', () => {
  assert.equal(R.kind(deva('इस महीने जीवी क्यों गिरा')), 'open'); assert.equal(R.kind(deva('राजू कहाँ है')), 'where'); assert.equal(R.kind(deva('मीटिंग मोड शुरू करो')), 'meeting'); assert.equal(R.kind('raju ka stock'), '');
  for (const q of ['बस', 'ठीक है बस', 'धन्यवाद']) assert.ok(R.isBye(deva(q)), q); assert.ok(!R.isBye('raju ka stock bas ek baar aur batao'));
});
test('a figure that is not in the data never comes through', () => {
  const K = new Set(figures('{"now":345,"before":297,"day":"14/12"}')); assert.ok(known('जी वी में ३४५ टैग हैं।', K)); assert.ok(known('VC4 now 345 in 7 days', K)); assert.ok(!known('about 350 tags', K)); assert.ok(!known('5 agents stopped', K));
  const a = readAnswer('```json\n{"title":"GV","say":"अभी 345 टैग हैं। शायद 999 और लगेंगे।","points":["Now 345, before 297","Lost 48"],"next":["kaun gira?"]}\n```', '{"now":345,"before":297}');
  assert.equal(a.say, 'अभी 345 टैग हैं।'); assert.deepEqual(a.points, ['Now 345, before 297']); assert.equal(a.dropped, 2); assert.equal(readAnswer('nonsense', '{}'), null);
});
test('the AI is asked once more when it made figures up; without an AI there is no answer', async () => {
  const facts = { GV: { thisMonth: 345, lastMonthSameDays: 297 }, note: 'long enough for a question' }; let n = 0;
  const r = await robotAsk(async () => (n++ ? '{"say":"345 टैग हैं।","points":["GV 345"]}' : '{"say":"400 टैग हैं। 345 टैग हैं।","points":["GV 345"]}'), { q: 'gv kyun', facts }, '2026-12-28'); assert.equal(n, 2); assert.equal(r.say, '345 टैग हैं।');
  assert.deepEqual(await robotAsk(async () => null, { q: 'x', facts }, ''), { ok: false }); assert.deepEqual(await robotAsk(async () => 'x', { q: '', facts }, ''), { ok: false });
});
test('sent only after a yes; the wake word is off until it is switched on; no purple or pink', () => {
  const t = read('robotTalk.js'); assert.match(t, /y === 'yes'\) return \{ item: await send\(\) \}/); assert.equal((t.match(/form\(\)\.send\(\)/g) || []).length, 1); assert.match(t, /sigOf\(c\) !== o\.sig/); assert.match(t, /cfg\.wake === true/); assert.match(read('server.js'), /'robot-ask\.js'/);
  for (const f of ['styles-robotTalk.css', 'robotMeet.js', 'robotTalk.js']) assert.ok(!/purple|pink|violet|magenta|#(?:8b5cf6|a855f7|ec4899|7c3aed)/i.test(read(f)), f);
});
