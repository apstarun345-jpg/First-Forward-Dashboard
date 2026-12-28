// v3.125.1052 — rules of robotPlus.js: commands with a confirmation, follow-up questions, fewer updates.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const box = {}; new Function('window', read('robotPlus.js'))(box); const R = box.FF.robotPlus.rules;
const same = (a, b) => a === b;

test('spoken commands: approve, reject, list, request, WhatsApp; "do not" only shows', () => {
  const c = (q) => { const x = R.command(q); return x && [x.act, x.who, x.no]; };
  assert.deepEqual(c('Raju ki request approve karo'), ['approve', 'raju', '']); assert.deepEqual(c('raaju ki rikvest apruv kar do'), ['approve', 'raaju', '']); assert.deepEqual(c('request 8086 reject karo'), ['reject', '', '8086']);
  assert.equal(c('raju ki request approve mat karo')[0], 'list'); assert.equal(c('raju ki request reject nahi karna')[0], 'list'); assert.equal(c('pending request dikhao')[0], 'list'); assert.equal(R.command('sab request approve karo').all, true);
  assert.deepEqual(c('raju sain ki request banao'), ['request', 'raju sain', '']); assert.deepEqual(c('raju ko whatsapp karo'), ['whatsapp', 'raju', '']);
  for (const q of ['raju ka stock', 'total issuance', 'top agents', 'briefing do', 'kisko stock bhejna hai']) assert.equal(c(q), null, q);
});
test('yes or no: a sentence with both is a no, a long sentence is neither', () => {
  for (const q of ['haan', 'haan ji kar do', 'yes', 'ok']) assert.equal(R.yesNo(q), 'yes', q); for (const q of ['nahi', 'na', 'ruko', 'haan nahi rehne do', 'cancel']) assert.equal(R.yesNo(q), 'no', q); for (const q of ['raju ka stock', 'haan lekin pehle mujhe raju ka stock batao phir dekhte']) assert.equal(R.yesNo(q), '', q);
});
test('requests are found by name or number, only pending ones', () => {
  const L = [{ id: '1', status: 'pending', agent: { name: 'RAJU SAIN' } }, { id: '2', status: 'pending', agent: { name: 'RAJU MEENA' } }, { id: '8086', no: 12, agent: { name: 'AMIT' } }, { id: '4', status: 'approved', agent: { name: 'RAJU SAIN' } }], f = (who, no) => R.findRequests(L, { who: who || '', no: no || '' }, same).map((r) => r.id);
  assert.deepEqual(f('raju'), ['1', '2']); assert.deepEqual(f('raju sain'), ['1']); assert.deepEqual(f('', '8086'), ['8086']); assert.deepEqual(f('mohan'), []); assert.deepEqual(f(''), ['1', '2', '8086']);
  assert.notEqual(R.signOf({ total: 5, rows: [{ cls: 'VC4', approved: 5 }] }), R.signOf({ total: 6, rows: [{ cls: 'VC4', approved: 6 }] }));
});
test('a short question goes on with the person or the topic from before', () => {
  const names = (q) => /raju|mohit/.test(q.toLowerCase()), T = 1e12; let m = R.remember(null, 'Raju ka stock', 'RAJU SAIN', T); const f = (q, at) => R.followUp(q, m, names, at || T + 1000);
  assert.equal(f('aur issuance?'), 'RAJU SAIN ka issuance'); assert.equal(f('uska kyc'), 'RAJU SAIN ka kyc'); assert.equal(f('aur Mohit?'), 'aur Mohit? ka stock'); assert.equal(f('Mohit ka issuance'), 'Mohit ka issuance');
  for (const q of ['total stock kitna hai', 'top agents', 'stock kiska khatam', 'pending request', 'namaste', 'gv ka stock kitna hai']) assert.equal(f(q), q, q);
  assert.equal(f('aur issuance?', T + 11 * 60e3), 'aur issuance?'); m = R.remember(m, 'total issuance', '', T); assert.equal(f('aur gv ka?'), 'gv total issuance'); m = R.remember(m, 'gv total issuance', '', T); assert.equal(f('aur ff ka'), 'ff total issuance');
});
test('news: urgent first, the same thing again only when it changed, a person not twice in a row', () => {
  const it = (key, name, val) => ({ key, title: key, rows: [{ name, val }] }), tier = (x) => (/nostock|stockend/.test(x.key) ? 3 : 2), told = {}, people = {}; let t = 1e12; const L = [it('top', 'A', '100'), it('stockend', 'B', 'Ends 2 Jan'), it('nostock', 'C', 'Send 50'), it('vc4', 'C', '40')];
  const next = () => { const x = R.pickNews(L, tier, told, people, t); if (x) R.noteNews(x, told, people, t); return x && x.key; }; assert.deepEqual([next(), next(), next(), next()], ['nostock', 'stockend', 'top', null]);   // C was just named: "vc4" waits
  t += 2 * 3600e3; assert.equal(next(), null); L[0] = it('top', 'A', '105'); assert.equal(next(), null); L[0] = it('top', 'A', '140'); t += 2 * 3600e3; assert.deepEqual([next(), next(), next()], ['vc4', 'top', null]); t += 6 * 3600e3; assert.equal(next(), 'nostock');
  assert.ok(R.pace(0) < R.pace(5) && R.pace(5) < R.pace(20));
});
test('the robot and the site use it', () => {
  const m = read('mascot.js'), s = read('server.js'), c = read('settings.js'); assert.match(m, /P\.answer\(text, voice\)/); assert.match(m, /cfg\.calm !== false\) return P\.next/); for (const k of ['evening', 'calm', 'macOff']) assert.ok(c.includes(`data-mcs="${k}"`), k);
  assert.match(s, /robotLines\(text\)/); const ix = JSON.parse(read('voice-data/robot-lines.json')), size = fs.statSync(new URL('../voice-data/robot-lines.bin', import.meta.url)).size, L = Object.values(ix); assert.ok(L.length > 40); for (const [a, n] of L) assert.ok(a + n <= size && n > 500);
  const p = read('robotPlus.js'); assert.equal((p.match(/'PUT'/g) || []).length, 1); assert.ok(p.indexOf("signOf(r) !== p.sig") < p.indexOf("'PUT'"));
});
