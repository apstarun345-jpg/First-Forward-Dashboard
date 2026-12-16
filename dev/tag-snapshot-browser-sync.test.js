/* v3.125.905 — the server idles above its 280 MB limit for the agent snapshot build, so the nightly sync stopped for days and the
   "Agent data snapshot is old" alert fired. An admin's Sync now / page open now builds the snapshot in the browser and saves it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
const read = (f) => fs.readFile(path.join(ROOT, f), 'utf8');

async function load({ admin = true } = {}) {
  const store = new Map();
  let sheetLoads = 0;
  const ctx = vm.createContext({ console, URL, URLSearchParams, setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); t.unref(); return t; }, clearTimeout,
    setInterval: () => ({ unref() {} }), addEventListener() {}, removeEventListener() {},
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
    fetch: async () => ({ ok: false, json: async () => null })
  });
  ctx.window = ctx;
  for (const name of ['config', 'util', 'tagRequest']) new vm.Script(await read(name + '.js')).runInContext(ctx);
  const F = ctx.FF;
  F.auth = { user: { role: admin ? 'admin' : 'user' }, can: () => true, api: async () => ({ ok: true }) };
  F.util.toast = () => {};
  // Any sheet load means a browser rebuild started; fail it quickly so the test stays offline.
  F.store = { need: () => { sheetLoads++; return Promise.reject(new Error('offline')); }, get: () => null, error: () => '' };
  F.pages.performance = { agents: () => [] };
  F.lazy = null;
  return { F, api: F.pages.tagRequest._test, loads: () => sheetLoads, store };
}
const settle = () => new Promise((r) => setTimeout(r, 30));

test('admin page open with a fresh snapshot does not rebuild in the browser', async () => {
  const t = await load();
  t.api.autoBrowserSync({ running: false, at: Date.now() - 3600e3 });
  await settle();
  assert.equal(t.loads(), 0);
});

test('admin page open with an old snapshot rebuilds once, then waits 6 hours', async () => {
  const t = await load();
  t.api.autoBrowserSync({ running: false, at: Date.now() - 72 * 3600e3 });
  await settle();
  assert.ok(t.loads() > 0, 'old snapshot starts a browser rebuild');
  const n = t.loads();
  t.api.autoBrowserSync({ running: false, at: Date.now() - 72 * 3600e3 });
  await settle();
  assert.equal(t.loads(), n, 'no second rebuild within 6 hours');
});

test('no browser rebuild for a non-admin or while the server sync runs', async () => {
  const user = await load({ admin: false });
  user.api.autoBrowserSync({ running: false, at: 0 });
  const admin = await load();
  admin.api.autoBrowserSync({ running: true, at: 0 });
  await settle();
  assert.equal(user.loads(), 0);
  assert.equal(admin.loads(), 0);
});

test('a failed browser rebuild saves nothing', async () => {
  const t = await load();
  const posts = [];
  t.F.auth.api = async (url, method) => { if (method === 'POST') posts.push(url); return { ok: true }; };
  await assert.rejects(t.api.browserSync(), /Incomplete source data|offline/);
  assert.deepEqual(posts, []);
});

test('Sync now falls back to the browser build; the server reports memory and says why it waits', async () => {
  const client = await read('tagRequest.js'), server = await read('server.js');
  assert.match(client, /status && status\.memoryHigh && !status\.running\) \{\s*await browserSync\(\);/);
  assert.match(client, /if \(out\.error\) \{ await browserSync\(\); out = \{ running: false \}; \}/);
  assert.match(client, /autoBrowserSync\(out\)/);
  assert.match(server, /memoryHigh: rssMB\(\) > TAG_SYNC_MAX_RSS_MB/);
  assert.match(server, /tagSync\.memWarnWindow !== nightlyWindow\(\)/);
  assert.match(server, /tagAgentsSnap = snap; tagSync\.at = snap\.at; tagSync\.error = '';/);
});
