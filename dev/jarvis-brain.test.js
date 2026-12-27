// v3.125.1043 — the free AI brain on the Mac and what JARVIS keeps in mind.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createBrain, cleanReply, cleanAsk, promptOf, mindWrite, mindKey, removeBrain, ENGINE, MODELS } from '../jarvis-brain.js';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('answers of the model are taken only in the agreed form', () => {
  assert.deepEqual(cleanReply('{"kind":"ask","q":"total <b>stock"}'), { kind: 'ask', q: 'total bstock' });
  assert.equal(cleanReply('{"kind":"chat","hi":"hello","en":"x"}'), null); assert.equal(cleanReply('not json'), null); assert.equal(cleanReply('{"kind":"delete","q":"x"}'), null);
  assert.equal(cleanReply('{"kind":"chat","hi":"जी बॉस","en":"Yes"}').hi, 'जी बॉस');
  const a = cleanAsk({ text: 'x'.repeat(900), talk: Array(20).fill({ me: true, t: 'a' }), evil: 1 }); assert.equal(a.text.length, 400); assert.equal(a.talk.length, 6); assert.equal(a.evil, undefined); assert.match(promptOf(a), /LAST SENTENCE/);
});
test('a running engine: the model is found, asked and its answer comes back; thinking is off', async () => {
  let body = null; const srv = http.createServer((q, r) => { let t = ''; q.on('data', (c) => { t += c; }); q.on('end', () => { r.setHeader('content-type', 'application/json'); if (q.url === '/api/version') return r.end('{"version":"0.40"}'); if (q.url === '/api/tags') return r.end(JSON.stringify({ models: [{ name: MODELS.small.tag }] })); if (q.url === '/api/chat') { body = JSON.parse(t); return r.end(JSON.stringify({ message: { content: '{"kind":"ask","q":"inactive agents"}' } })); } r.statusCode = 404; r.end(); }); });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brain-'));
  const b = createBrain({ dir, base: `http://127.0.0.1:${srv.address().port}`, manage: false }); await assert.rejects(b.think({ text: 'x' })); await b.start();
  assert.equal(b.status().state, 'ready'); assert.deepEqual(await b.think({ text: 'kaun so raha hai' }), { kind: 'ask', q: 'inactive agents' }); assert.equal(body.think, false); assert.equal(body.stream, false); assert.ok(body.format); srv.close();
});
test('the engine is an exact version with its checksum', () => { assert.match(ENGINE.url, /^https:\/\/github\.com\/ollama\/ollama\/releases\/download\/v[\d.]+\//); assert.match(ENGINE.sha256, /^[0-9a-f]{64}$/); });
test('memory: only known kinds, small values, the oldest go first', () => {
  for (const k of ['n:raju', 's:kaun so raha', 'f:1798432200000', 'd:2026-12-27', 'm:कौन']) assert.equal(mindKey(k), true, k); for (const k of ['x:a', '__proto__', 'n:', 's:<b>', 'constructor']) assert.equal(mindKey(k), false, k);
  const m = {}; assert.equal(mindWrite(m, { set: { 'n:raju': { name: 'A' }, 'z:1': { a: 1 }, 's:big': { q: 'x'.repeat(5000) }, 'n:bad': 'text' } }), 1); assert.equal(mindWrite(m, { del: ['n:raju', 'n:none'] }), 1);
  for (let i = 0; i < 250; i++) mindWrite(m, { set: { [`m:q ${i}`]: { q: 'x', at: 1000 + i } } }); assert.equal(Object.keys(m).length, 200); assert.equal(m['m:q 0'], undefined); assert.ok(m['m:q 249']);
});
test('the site: private files, kept the same on both sites, the user confirms a request', () => {
  const s = read('server.js'); assert.ok(s.match(/BLOCKED_FILES = new Set\(\[[^\]]*/)[0].includes("'jarvis-brain.js'")); assert.match(read('live-sync.js'), /'jarvisMind'/); assert.match(read('jarvisTalk.js'), /strict: true, req:/); assert.doesNotMatch(read('jarvisExamples.js'), /[\u0900-\u097f]/);
});
test('v3.125.1044: off unless switched on; a left-over engine is stopped and its folder removed, other programs stay', async () => {
  const s = read('server.js'); assert.match(s, /JARVIS_BRAIN === 'on' \? createBrain/); assert.match(s, /SITE_COPY && !jarvisBrain\) setTimeout\(\(\) => \{ void removeBrain/);
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'with space ')), dir = path.join(top, 'jarvis-brain'), own = path.join(top, 'ollama');
  fs.mkdirSync(path.join(dir, 'ollama'), { recursive: true }); fs.copyFileSync('/bin/sleep', path.join(dir, 'ollama', 'ollama')); fs.copyFileSync('/bin/sleep', own); fs.chmodSync(path.join(dir, 'ollama', 'ollama'), 0o755); fs.chmodSync(own, 0o755);
  const a = spawn(path.join(dir, 'ollama', 'ollama'), ['60']), b = spawn(own, ['60']); await new Promise((ok) => setTimeout(ok, 300));
  assert.equal(await removeBrain(top), false); assert.equal(await removeBrain(dir), true); assert.equal(fs.existsSync(dir), false); assert.ok(a.signalCode); assert.equal(b.signalCode, null); b.kill(); assert.equal(await removeBrain(dir), false);
});
