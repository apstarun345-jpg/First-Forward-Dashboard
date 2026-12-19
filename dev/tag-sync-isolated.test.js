// 17 Dec — the Tag agents snapshot is built in its own thread and stopped before it can take the server past 512 MB.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const worker = fs.readFileSync(new URL('../tag-sync-worker.js', import.meta.url), 'utf8');

test('the nightly / Sync-button snapshot is built in a worker thread', () => {
  assert.match(server, /const snap = await buildTagSnapshotIsolated\(settings,/);
  assert.match(server, /new Worker\(new URL\('\.\/tag-sync-worker\.js', import\.meta\.url\)/);
  assert.match(worker, /buildTagSnapshot\(workerData\.settings, readSheet\)/);
});

test('the sync thread is stopped on its own heap cap and on server memory, below the 470 MB restart line', () => {
  const heap = Number(/TAG_SYNC_HEAP_MB\) \|\| (\d+)/.exec(server)[1]);
  const kill = Number(/TAG_SYNC_KILL_RSS_MB\) \|\| (\d+)/.exec(server)[1]);
  assert.ok(heap <= 240);
  assert.ok(kill <= 400);
  assert.match(server, /w\.getHeapStatistics\(\)/);
  assert.match(server, /\}, 100\);/);
});

// 19 Dec — the nightly sync was skipped every night (memory never below 280 MB after 10 min of uptime).
test('the sync reads sheet answers in place (same table as the app parser) and may start 3 min after a start', async () => {
  const { leanParseGviz } = await import('../tag-snapshot-builder.js');
  const { tagSyncShouldQueue, TAG_SYNC_MIN_UPTIME_SEC } = await import('../nightly-window.js');
  const app = (t) => { const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); if (j.status === 'error') throw new Error('Query error'); const tb = j.table; return { cols: tb.cols.map((c) => ({ id: c.id, label: c.label || '', type: c.type || 'string', pattern: c.pattern || '' })), rows: tb.rows.map((r) => (r.c || []).map((c) => (c ? { v: c.v, f: c.f } : null))), headers: tb.parsedNumHeaders || 0, warnings: j.warnings || [] }; };
  const body = `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ version: '0.6', status: 'ok', table: { cols: [{ id: 'A', label: 'X', type: 'string' }, { id: 'B', type: 'number', pattern: '0' }], rows: [{ c: [{ v: 'a', f: 'A' }, { v: 1 }] }, { c: [null, { v: 2, f: '2', p: { x: 1 } }] }], parsedNumHeaders: 1 } })});`;
  assert.deepEqual(JSON.parse(JSON.stringify(leanParseGviz(body, app))), JSON.parse(JSON.stringify(app(body))));
  assert.throws(() => leanParseGviz('google.visualization.Query.setResponse({"status":"error","errors":[]});', app), /Query error/);
  assert.equal(TAG_SYNC_MIN_UPTIME_SEC, 180);
  const base = { snapshotAt: 0, attemptedWindow: 0, retryAt: 0, safeMode: false, rssMB: 200 };
  assert.equal(tagSyncShouldQueue({ ...base, uptimeSec: 200 }), true);
  assert.equal(tagSyncShouldQueue({ ...base, uptimeSec: 200, rssMB: 300 }), false);
  assert.match(server, /if \(\/memory\/i\.test\(tagSync\.error\)\) \{ tagSync\.attemptedWindow = 0; tagSync\.retryAt = Date\.now\(\) \+ 30 \* 60e3; \}/);
  assert.match(fs.readFileSync(new URL('../tag-snapshot-builder.js', import.meta.url), 'utf8'), /leanParseGviz\(body, F\.data\.parseGviz\)/);
});
