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
