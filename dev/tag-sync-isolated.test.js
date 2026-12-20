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
  assert.ok(kill < 470);   // 19 Dec — 455 since the lean parser (the memory guard restarts at 470)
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
  // a sync that never started retries in 10 min; one stopped for memory waits for the next start / night (19 Dec evening)
  assert.match(server, /if \(\/sync postponed\/i\.test\(tagSync\.error\)\) \{ tagSync\.attemptedWindow = 0; tagSync\.retryAt = Date\.now\(\) \+ 10 \* 60e3; \}/);
  assert.match(server, /else if \(\/memory\|needed more than\/i\.test\(tagSync\.error\)\) \{ tagSync\.attemptedWindow = nightlyWindow\(\); tagSync\.retryAt = 0; \}/);
  // 20 Dec — answers go through readPaged (whole when they fit, in pages when too big), still unpacked by leanParseGviz
  const builder = fs.readFileSync(new URL('../tag-snapshot-builder.js', import.meta.url), 'utf8');
  assert.match(builder, /readPaged\(params, readSheet, F\.data\.parseGviz\)/);
  assert.match(builder, /return leanParseGviz\(await readSheet\(params\), appParse\);/);
});

// 19 Dec — the build still did not fit next to a running server (+210 MB): answers are now unpacked row by row with
// shared cells, and the thread clears up before each sheet. Same table as the app parser.
test('lean parser: row by row, shared cells, same values as the app parser (brackets / escapes in text too)', async () => {
  const { leanParseGviz } = await import('../tag-snapshot-builder.js');
  const app = (t) => { const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); const tb = j.table; return { cols: tb.cols.map((c) => ({ id: c.id, label: c.label || '', type: c.type || 'string', pattern: c.pattern || '' })), rows: tb.rows.map((r) => (r.c || []).map((c) => (c ? { v: c.v, f: c.f } : null))), headers: tb.parsedNumHeaders || 0, warnings: j.warnings || [] }; };
  const rows = [];
  for (let i = 0; i < 500; i++) rows.push({ c: [{ v: `Agent ${i % 7}` }, { v: i % 3, f: String(i % 3) }, i % 11 ? { v: 'Date(2026,11,1)', f: '01-12-2026' } : null, { v: i % 5 ? 'plain' : 'x]}{"\\\n' }] });
  const body = `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ version: '0.6', status: 'ok', table: { cols: [{ id: 'A', label: 'Agent', type: 'string' }, { id: 'B', type: 'number' }, { id: 'C', type: 'date' }, { id: 'D', type: 'string' }], rows, parsedNumHeaders: 1 } })});`;
  const lean = leanParseGviz(body, app);
  assert.deepEqual(JSON.parse(JSON.stringify(lean)), JSON.parse(JSON.stringify(app(body))));
  assert.equal(lean.rows[0][0], lean.rows[7][0]);   // one shared cell object for the same value
  assert.notEqual(lean.rows[0][0], lean.rows[1][0]);
  const empty = `google.visualization.Query.setResponse({"version":"0.6","status":"ok","table":{"cols":[{"id":"A","type":"string"}],"rows":[]}});`;
  assert.deepEqual(leanParseGviz(empty, app).rows, []);
  assert.match(worker, /typeof globalThis\.gc === 'function'\) \{ try \{ globalThis\.gc\(\);/);
  assert.match(server, /const TAG_SYNC_READ_FACTOR = 3;/);
  assert.ok(Number(/TAG_SYNC_MAX_RSS_MB\) \|\| (\d+)/.exec(server)[1]) <= 330);
});
