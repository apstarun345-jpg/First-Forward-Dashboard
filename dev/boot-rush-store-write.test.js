// 22 Dec — storage writes off the heap (body built once, base64 straight into a Buffer) + the post-deploy Google read rush.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AppsScriptStore } from '../apps-script-storage.js';
import { gvizBootLimitFor, GVIZ_BOOT_WINDOW_SEC } from '../gviz-gate.js';

const URL0 = 'https://script.google.com/macros/s/test/exec';
const SECRET = 'a-very-long-test-secret-1234567890';

test('encodeRecordBytes gives the same record encode() would, decodable, for a big unicode record', async () => {
  const st = new AppsScriptStore({ url: URL0, secret: SECRET, fetchImpl: async () => { throw new Error('no'); } });
  const value = { items: Array.from({ length: 40000 }, (_, i) => ({ i, t: `टैग ${i} ✅ notification text` })) };
  const raw = JSON.stringify(value);
  let pauses = 0;
  const bytes = await st.encodeRecordBytes('notify', null, raw, async () => { pauses++; });
  assert.ok(Buffer.isBuffer(bytes));
  const rec = JSON.parse(bytes.toString('latin1'));
  assert.equal(rec.v, 'APNAPAYMENT_AS_V1');
  assert.deepEqual(st.decode('notify', rec), value);
  assert.ok(pauses >= 1, 'a multi-MB record yields between chunks');
  // same length as the string path (base64 of the same ciphertext size)
  assert.equal(rec.data.length, st.encode('notify', null, raw).data.length);
});

test('a flush sends ONE prebuilt Buffer body, reused unchanged on every busy retry', async () => {
  const bodies = [];
  let n = 0;
  const fetchImpl = async (_u, init) => {
    bodies.push(init.body); n++;
    if (n < 3) return { status: 200, text: async () => JSON.stringify({ ok: false, error: 'busy, retry' }) };
    return { status: 200, text: async () => JSON.stringify({ ok: true, savedAt: '2026-12-22T00:00:00.000Z' }) };
  };
  const st = new AppsScriptStore({ url: URL0, secret: SECRET, fetchImpl, wait: async () => {}, batchDelay: 1, slowKinds: {} });
  const users = [{ username: 'admin', name: 'Admin' }];
  const p1 = st.save('users', users);
  const p2 = st.save('notify', null, JSON.stringify({ a: 1, msg: 'नया' }));
  await st.flush();
  await Promise.all([p1, p2]);
  assert.equal(bodies.length, 3);
  assert.ok(Buffer.isBuffer(bodies[0]), 'body is bytes, not a heap string');
  assert.ok(bodies[1] === bodies[0] && bodies[2] === bodies[0], 'the same body object on every retry (not rebuilt)');
  const b = JSON.parse(bodies[0]);
  assert.equal(b.action, 'write'); assert.equal(b.secret, SECRET);
  assert.deepEqual(Object.keys(b.records).sort(), ['notify', 'users']);
  assert.deepEqual(st.decode('users', b.records.users), users);
  assert.deepEqual(st.decode('notify', b.records.notify), { a: 1, msg: 'नया' });
  assert.equal(st.lastSavedAt, '2026-12-22T00:00:00.000Z');
});

test('other calls also build their JSON body once', async () => {
  const bodies = [];
  const fetchImpl = async (_u, init) => { bodies.push(init.body); return { status: 503, text: async () => '' }; };
  const st = new AppsScriptStore({ url: URL0, secret: SECRET, fetchImpl, wait: async () => {} });
  await assert.rejects(st.call('ping', {}, { attempts: 3 }));
  assert.equal(bodies.length, 3);
  assert.ok(bodies.every((x) => x === bodies[0]));
  assert.equal(JSON.parse(bodies[0]).action, 'ping');
});

test('first 5 minutes after a start: at most 2 Google reads at a time', () => {
  assert.equal(GVIZ_BOOT_WINDOW_SEC, 300);
  assert.equal(gvizBootLimitFor(10), 2);
  assert.equal(gvizBootLimitFor(299), 2);
  assert.equal(gvizBootLimitFor(300), Infinity);
});

test('server: boot read cap in gvizLimit, page reads wait for the saved answers right after a start', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /gvizBootLimitFor\(process\.uptime\(\)\)/);
  assert.match(src, /process\.uptime\(\) < GVIZ_BOOT_WINDOW_SEC \? Math\.min\(3, GVIZ_CONCURRENCY\)/);
  const hg = src.slice(src.indexOf('async function handleGviz('), src.indexOf('async function handlePublicGviz('));
  assert.match(hg, /gvizSnapPending\(\)/);
  assert.match(hg, /setTimeout\(r, 15000\)/);
  const sl = src.slice(src.indexOf('async function gvizSnapLoad()'), src.indexOf('async function gvizSnapLoadInner()'));
  assert.match(sl, /finally \{[^}]*gvizSnapMarkDone\(\)/, 'waiting pages are released even if the restore fails');
  assert.match(src, /gvizSnapExpected = true;\s*\n\s*bootQ\(3e3, 'gvizSnapLoad'/);
});
