// v3.125.1041 — the robot's natural Hindi voice: how lines are prepared, who may ask, and what happens when the Mac is off.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nameInHindi, forVoice } from '../hindi-names.js';
import { pieces, polish, wav, RATE } from '../robot-voice-engine.js';
import { createVoiceFar, createRobotVoice, macLinkOf, PARTS, VOICE_PATH } from '../robot-voice.js';
import { signCopy, verifyCopy } from '../site-copy.js';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('names in English letters become Hindi letters', () => {
  for (const [a, b] of [['Vikas', 'विकास'], ['MISHRA', 'मिश्रा'], ['Lokendra', 'लोकेंद्र'], ['Dharampal', 'धरमपाल'], ['Tikaram', 'टीकाराम'], ['Bhupesh', 'भुपेश'], ['RTO', 'आर टी ओ']]) assert.equal(nameInHindi(a), b);
  for (const w of ['Xyzzy', 'constructor', 'aeiou', 'Qazi', 'a', 'zz']) assert.doesNotMatch(nameInHindi(w), /[A-Za-z]|undefined/);
});
test('figures, letters and the speaker are right for the voice', () => {
  assert.equal(forVoice('1,12,345 और 1,012 टैग, 35.5 प्रतिशत'), '112345 और 1012 टैग, 35.5 प्रतिशत');
  assert.equal(forVoice('मैं बताता हूँ, भेज दूँगा।'), 'मैं बताती हूँ, भेज दूँगी।');
  assert.equal(forVoice('9876543210'), '9 8 7 6 5 4 3 2 1 0');
  assert.doesNotMatch(forVoice('⟪Vikas⟫ Motors & RTO, VRN'), /[A-Za-z⟪⟫&]/);
});
test('a line is cut at its marks, not inside a figure', () => {
  assert.deepEqual(pieces('नमस्ते, 35.5 टैग।'), [{ say: 'नमस्ते' }, { mark: ', ' }, { say: '35.5 टैग।' }]);
});
test('sound: silence is cut, loudness is even, the file is a valid WAV', () => {
  const x = new Float32Array(RATE * 2); for (let i = RATE / 2; i < RATE * 1.5; i++) x[i] = 0.05 * Math.sin(i * 0.05);
  const y = polish(x); assert.ok(y.length < RATE * 1.2 && y.length > RATE); assert.ok(Math.max(...y) > 0.15 && Math.max(...y) <= 0.85);
  assert.equal(polish(new Float32Array(5000)).length, 0);
  const b = wav(y); assert.equal(b.toString('latin1', 0, 4), 'RIFF'); assert.equal(b.readUInt32LE(40), y.length * 2);
});
test('downloads are exact versions with checksums', () => { for (const p of PARTS) { assert.match(p.url, /^https:\/\//); assert.match(p.sum, /^sha(256|512)-[A-Za-z0-9+/]{43,}=*$/); } });
test('only a Tailscale link is taken as the Mac', () => {
  assert.equal(macLinkOf('macbook-air.tail1.ts.net'), 'https://macbook-air.tail1.ts.net');
  for (const h of ['localhost:3000', 'evil.com', 'a.ts.net.evil.com', 'a.b.ts.net/x', 'a@b.c.ts.net', '']) assert.equal(macLinkOf(h), '');
});
test('the live site signs its question; when the Mac is off the browser voice is used', async () => {
  const S = 'secret-secret-secret', T = 1.8e12; let t = T, seen = null, fail = false;
  const far = createVoiceFar({ now: () => t, sign: (a, b) => signCopy(S, a, b), fetchIt: async (u, o) => { seen = { u, o }; if (fail) throw new Error('off'); return new Response(Buffer.from('abc'), { headers: { 'content-type': 'audio/mp4' } }); } });
  assert.equal(far.on(), false); far.heard('https://evil.com', 'ready'); assert.equal(far.on(), false);
  far.heard('https://mac.tail1.ts.net', 'downloading'); assert.equal(far.on(), false);
  far.heard('https://mac.tail1.ts.net', 'ready'); assert.equal(far.on(), true);
  assert.equal((await far.speak('नमस्ते', 1)).type, 'audio/mp4'); assert.equal(seen.u, `https://mac.tail1.ts.net${VOICE_PATH}`);
  assert.equal(verifyCopy(S, seen.o.headers['x-ff-time'], seen.o.body, seen.o.headers['x-ff-sign'], t), true);
  fail = true; await assert.rejects(far.speak('x', 1)); assert.equal(far.on(), false); t += 61e3; assert.equal(far.on(), true);
  t += 7 * 60e3; assert.equal(far.on(), false); assert.equal(far.status().state, 'mac-off');
});
test('before the download is done nothing is started', async () => {
  const v = createRobotVoice({ dir: '/nonexistent', engineFile: 'x', dataDir: 'x' }); assert.equal(v.status().state, 'off'); await assert.rejects(v.speak('नमस्ते', 1));
});
test('the site: server files are private, the robot falls back to the browser voice', () => {
  const s = read('server.js'), m = read('mascot.js');
  for (const f of ['robot-voice.js', 'robot-voice-engine.js', 'hindi-names.js']) assert.ok(s.match(/BLOCKED_FILES = new Set\(\[[^\]]*/)[0].includes(`'${f}'`), f);
  assert.match(s, /BLOCKED_DIRS = new Set\(\['voice-data'/); assert.match(m, /if \(santa \|\| !NV\.want\(\)\) return browserVoice\(\)/); assert.match(m, /if \(how === 'old' && [^;]*\) browserVoice\(\)/); assert.doesNotMatch(m, /parts = parts\.slice/);
});

test('one voice: the first line waits for the natural voice; the old one only when it cannot come', async () => {
  const m = read('mascot.js'), a = m.indexOf('  const NV = {'), code = m.slice(a, m.indexOf('\n  };\n', a) + 5);
  const run = async (answers) => {
    let sayGen = 1; const said = [], asked = [], clock = { t: 1e6 };
    class AC { constructor() { this.state = 'running'; this.destination = {}; } resume() { return Promise.resolve(); } decodeAudioData(raw, ok) { ok({ duration: 0.01, raw }); } createBufferSource() { const n = { connect() {}, stop() {}, start() { said.push(n.buffer.raw); setTimeout(() => n.onended && n.onended(), 1); } }; return n; } }
    const NV = new Function('cfg', 'window', 'PRESET', 'fetch', 'wait', 'el', 'allowed', 'Date', 'sayGen', `${code}; return NV;`)({ on: true, sound: true, voice: {} }, { AudioContext: AC }, { auto: { rate: 0.96 } }, async (u, o) => { const b = JSON.parse(o.body), [state, ok] = answers[Math.min(asked.length, answers.length - 1)]; asked.push(b.text); return { status: ok ? 200 : 204, headers: { get: () => state }, arrayBuffer: async () => b.text }; }, async (ms) => { clock.t += ms; }, null, () => true, { now: () => clock.t }, sayGen);
    return { how: await NV.play(['one.', 'two.'], 1), said, asked };
  };
  let r = await run([['ready', true]]); assert.equal(r.how, 'done'); assert.deepEqual(r.said, ['one.', 'two.']);
  r = await run([['busy', false], ['busy', false], ['ready', true]]); assert.equal(r.how, 'done'); assert.deepEqual(r.said, ['one.', 'two.']);   // still waking up: wait, then speak
  r = await run([['busy', false]]); assert.equal(r.how, 'done'); assert.deepEqual(r.said, []); assert.ok(r.asked.length > 5); r = await run([['starting', false]]); assert.equal(r.how, 'done'); assert.equal(r.asked.length, 1);                // never came: the text on the board is enough
  for (const s of ['mac-off', 'no-mac', 'failed', 'downloading 40']) { r = await run([[s, false]]); assert.equal(r.how, 'old', s); assert.equal(r.asked.length, 1); }
  r = await run([['ready', true], ['mac-off', false]]); assert.equal(r.how, 'done'); assert.deepEqual(r.said, ['one.']);                         // never two voices in one message
  const v = createRobotVoice({ dir: '/nonexistent', engineFile: 'x', dataDir: 'x' }); assert.equal(await v.wake(), false); let t = 1e12; const far = createVoiceFar({ sign: () => '', now: () => t }); assert.equal(far.status().state, 'starting'); t += 8 * 60e3; assert.equal(far.status().state, 'no-mac');
});
