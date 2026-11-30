import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import net from 'node:net';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { nightlyWindow, nightlyDue } from '../nightly-window.js';
import { startMockAppsScript } from './mock-apps-script.js';
import { buildTagSnapshot } from '../tag-snapshot-builder.js';
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

test('nightly boundary: 02:00 IST, month/year rollover and same-window stability', () => {
  assert.equal(new Date(nightlyWindow(Date.parse('2026-11-30T20:29:59Z'))).toISOString(), '2026-11-29T20:30:00.000Z');
  assert.equal(new Date(nightlyWindow(Date.parse('2026-11-30T20:30:00Z'))).toISOString(), '2026-11-30T20:30:00.000Z');
  assert.equal(new Date(nightlyWindow(Date.parse('2027-01-01T00:00:00Z'))).toISOString(), '2026-12-31T20:30:00.000Z');
  const now = Date.parse('2026-11-30T21:00:00Z'), boundary = nightlyWindow(now);
  assert.equal(nightlyDue(boundary - 1, 0, now), true);
  assert.equal(nightlyDue(boundary, 0, now), false, 'successful snapshot stops repeated night syncs');
  assert.equal(nightlyDue(0, boundary, now), false, 'failed attempt is not retried on every scheduler tick');
  assert.equal(nightlyDue(boundary, boundary, now + 86400e3), true, 'next night becomes due');
});

test('browser navigation is snapshot-only; request reads reuse cache and dedupe in-flight work', async () => {
  let sheetCalls = 0, snapshotReads = 0, requestReads = 0, empty = false;
  const ctx = vm.createContext({ console, URL, URLSearchParams, setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; }, clearTimeout,
    setInterval: () => ({ unref() {} }), addEventListener() {}, removeEventListener() {},
    localStorage: { getItem: () => null, setItem() {} },
    fetch: async (url) => {
      assert.equal(url, '/api/public/tag-request/agents'); snapshotReads++;
      return { ok: true, json: async () => ({ at: Date.now(), recs: empty ? [] : Array.from({ length: 60 }, (_, i) => [`ff|Agent ${i}`, 'ff', `Agent ${i}`, String(1000 + i), '', 'TL One', 'High', null, [1,0,0,0,0,0], [2,0,0,0,0,0], [3,0,0,0,0,0], [1,2,3,0,0,0], 0]) }) };
    }
  });
  ctx.window = ctx;
  for (const name of ['config', 'util', 'tagRequest']) new vm.Script(await fs.readFile(path.join(ROOT, name + '.js'), 'utf8')).runInContext(ctx);
  const F = ctx.FF;
  F.auth = { user: { role: 'admin' }, can: () => true, api: async (url) => { assert.equal(url, '/api/tag-requests'); requestReads++; return { requests: [] }; } };
  F.store = { need: () => { sheetCalls++; throw new Error('must not load sheets on navigation'); } };
  const api = F.pages.tagRequest._test;
  await Promise.all([api.initIndex(), api.initIndex()]);
  assert.equal(snapshotReads, 1); assert.equal(F.pages.tagRequest.indexInfo().agents, 60); assert.equal(sheetCalls, 0);
  empty = true; api.setIndex(null);
  await api.initIndex(); assert.equal(sheetCalls, 0, 'missing snapshot does not fall back to direct Google reads');
  await Promise.all([api.loadRequests(false), api.loadRequests(false)]);
  assert.equal(requestReads, 1);
  await api.loadRequests(false); assert.equal(requestReads, 1, '30-second request cache is respected');
  await api.loadRequests(true); assert.equal(requestReads, 2, 'explicit request refresh remains live');
});

async function freePort() {
  const s = net.createServer(); s.listen(0, '127.0.0.1'); await once(s, 'listening');
  const port = s.address().port; await new Promise((r) => s.close(r)); return port;
}
async function start(file, env, pattern) {
  const child = spawn(process.execPath, [file], { cwd: ROOT, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let logs = '';
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`startup timeout: ${logs}`)), 15000);
      const read = (b) => { logs += b; if (pattern.test(logs)) { clearTimeout(timer); resolve(); } };
      child.stdout.on('data', read); child.stderr.on('data', read);
      child.once('exit', (code) => { clearTimeout(timer); reject(new Error(`exit ${code}: ${logs}`)); });
    });
    return { child, logs: () => logs };
  } catch (e) { child.kill('SIGKILL'); throw e; }
}
async function stop(p) { if (p && p.child.exitCode === null) { p.child.kill('SIGKILL'); await once(p.child, 'exit'); } }
async function until(fn) {
  for (let i = 0; i < 120; i++) { const result = await fn(); if (result) return result; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('condition timed out');
}

test('canonical snapshot builder + real sync API: reuse, restart, failure safety and permissions', { timeout: 45000 }, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'tag-nightly-'));
  const mockPort = await freePort(); let mock, app, cloud, fail = false, reads = 0;
  const proxy = http.createServer(async (req, res) => {
    reads++;
    if (fail) { res.writeHead(503); res.end('unavailable'); return; }
    try { const r = await fetch(`http://127.0.0.1:${mockPort}${req.url}`); res.writeHead(r.status); res.end(await r.text()); }
    catch { res.writeHead(502); res.end(); }
  });
  proxy.listen(0, '127.0.0.1'); await once(proxy, 'listening');
  const upstream = `http://127.0.0.1:${proxy.address().port}`;
  try {
    mock = await start('dev/mock-gviz.js', { MOCK_PORT: String(mockPort) }, /mock gviz on/);
    const seen = new Set();
    const built = await buildTagSnapshot({}, async (p) => {
      const key = p.toString(); assert.ok(!seen.has(key), 'each distinct sheet query runs only once per build'); seen.add(key);
      return (await fetch(`${upstream}/spreadsheets/d/mock/gviz/tq?${p}`)).text();
    });
    assert.ok(built.recs.length >= 50);
    assert.ok(built.recs.some((r) => r[1] === 'ff' && r[8].some((x) => x > 0)));
    assert.ok(built.recs.some((r) => r[1] === 'gv' && r[8].some((x) => x > 0)));
    assert.ok(Array.isArray(built.needs));
    await assert.rejects(buildTagSnapshot({}, async () => { throw new Error('offline'); }), /Incomplete|source failed/);

    async function boot(overrides = {}) {
      app = await start('server.js', { PORT: '0', DATA_DIR: dir, STORAGE_BACKEND: 'files', ADMIN_USER: 'owner', ADMIN_PASSWORD: 'initial-password', RENDER: '', REQUIRE_DURABLE_CLOUD: '0', APPS_SCRIPT_URL: '', GVIZ_BASE: upstream, ...overrides }, /First Forward Dashboard → http:\/\/0\.0\.0\.0:\d+/);
      const port = /First Forward Dashboard → http:\/\/0\.0\.0\.0:(\d+)/.exec(app.logs())[1];
      const base = `http://127.0.0.1:${port}`;
      const login = await fetch(base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'owner', password: 'initial-password' }) });
      assert.equal(login.status, 200); const cookie = login.headers.get('set-cookie').split(';')[0];
      return { base, call: async (method = 'GET') => {
        const r = await fetch(base + '/api/tag-request/sync', { method, headers: { cookie } }); assert.equal(r.status, 200); return r.json();
      } };
    }
    let client = await boot();
    const denied = await fetch(client.base + '/api/tag-request/sync', { method: 'POST' });
    assert.ok([401, 403].includes(denied.status));
    const [a, b] = await Promise.all([client.call('POST'), client.call('POST')]);
    assert.ok(a.running || b.running);
    const done = await until(async () => { const j = await client.call(); return !j.running && j; });
    assert.equal(done.error, ''); assert.ok(done.at > 0);
    const snapshot = await (await fetch(client.base + '/api/public/tag-request/agents')).json();
    assert.equal(snapshot.at, done.at); assert.ok(snapshot.recs.length >= 50);
    const before = reads;
    for (let i = 0; i < 5; i++) {
      const response = await fetch(client.base + '/api/public/tag-request/agents');
      const saved = await response.json(); assert.equal(saved.at, snapshot.at);
      const unchanged = await fetch(client.base + '/api/public/tag-request/agents', { headers: { 'If-None-Match': response.headers.get('etag') } });
      assert.equal(unchanged.status, 304);
    }
    assert.equal(reads, before, 'reopening saved data never hits Google');
    assert.equal((await client.call('POST')).running, false, 'manual double-click shortly after success is throttled');
    await stop(app); app = null;
    fail = true;
    client = await boot();
    const restored = await (await fetch(client.base + '/api/public/tag-request/agents')).json();
    assert.equal(restored.at, snapshot.at, 'restart restores last good snapshot');
    await client.call('POST');
    const failed = await until(async () => { const j = await client.call(); return !j.running && j; });
    assert.match(failed.error, /Incomplete|source failed/);
    const kept = await (await fetch(client.base + '/api/public/tag-request/agents')).json();
    assert.deepEqual(kept.recs, snapshot.recs); assert.equal(kept.at, snapshot.at);
    // No-disk hosting: restore through the existing durable Apps Script snapshot transport.
    await stop(app); app = null; fail = false;
    cloud = await startMockAppsScript({ secret: 'nightly-test-secret-0123456789' });
    const cloudEnv = { STORAGE_BACKEND: 'appsscript', APPS_SCRIPT_URL: cloud.url, APPS_SCRIPT_SECRET: 'nightly-test-secret-0123456789', APPS_SCRIPT_ALLOW_LOCAL: '1' };
    client = await boot(cloudEnv);
    await client.call('POST');
    const durable = await until(async () => { const j = await client.call(); return !j.running && j; });
    assert.equal(durable.error, '');
    assert.ok(cloud.snapshotCells.has('|CACHE_TAGAGENTS'), 'nightly agents are written to durable cloud storage');
    await stop(app); app = null;
    await fs.rm(path.join(dir, 'tag-agents-snapshot.json'));
    client = await boot(cloudEnv);
    const cloudRestored = await until(async () => {
      const j = await (await fetch(client.base + '/api/public/tag-request/agents')).json(); return j.at === durable.at && j;
    });
    assert.ok(cloudRestored.recs.length >= 50, 'cloud restore survives losing the local snapshot');
  } catch (e) {
    e.message += '\nServer log:\n' + (app && app.logs()); throw e;
  } finally {
    await stop(app); await stop(mock); if (cloud) await cloud.close(); await new Promise((r) => proxy.close(r));
    await fs.rm(dir, { recursive: true, force: true });
  }
});
