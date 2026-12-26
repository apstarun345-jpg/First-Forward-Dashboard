/* Forced gc() is a 2–3.5 s pause on the free plan's CPU: the background queue must not force one before every job. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

function load(state) {
  const start = src.indexOf('const GC_QUEUE_GAP_MS');
  const end = src.indexOf('function bgQ(name, fn)');
  const bgEnd = src.indexOf('\nfunction bootQ(', end);
  const body = src.slice(start, bgEnd);
  const f = new Function('rssMB', 'heapMB', 'globalThis', 'Date', 'console', 'createBackgroundQueue',
    `${body}\nreturn { canRun: bootQueue.canRun, bgQ, gcNow };`);
  const fakeDate = { now: () => state.now };
  const g = { gc: () => { state.gcs++; state.heap = Math.min(state.heap, 110); } };
  return { ...f(() => state.rss, () => state.heap, g, fakeDate, { warn: () => {} }, (o) => ({ canRun: o.canRun, enqueue: (n, fn) => fn() })), state };
}

test('queue: no forced clean-up when memory is low', () => {
  const s = { rss: 300, heap: 100, gcs: 0, now: 1e9 };
  const { canRun } = load(s);
  assert.equal(canRun(), true);
  assert.equal(s.gcs, 0);
});

test('queue: at most one forced clean-up every 2 min while RSS stays above 330 MB', () => {
  const s = { rss: 350, heap: 130, gcs: 0, now: 1e9 };
  const { canRun } = load(s);
  for (let i = 0; i < 24; i++) { canRun(); s.now += 5000; }   // 2 min of 5 s polls
  assert.equal(s.gcs, 1);
  // 21 Dec — that clean-up did not get memory under the line, so the next waits 4 min, then 8, at most 10
  for (let i = 0; i < 24; i++) { canRun(); s.now += 5000; }
  assert.equal(s.gcs, 1);
  for (let i = 0; i < 24; i++) { canRun(); s.now += 5000; }
  assert.equal(s.gcs, 2);
  for (let i = 0; i < 12 * 30; i++) { canRun(); s.now += 5000; }   // 30 min more
  assert.ok(s.gcs <= 2 + 4, `${s.gcs} clean-ups`);
  // memory drops by itself → back to every 2 min
  s.rss = 300; s.heap = 100; assert.equal(canRun(), true);
  s.rss = 350; s.heap = 130; s.now += 121e3; canRun();
  const n = s.gcs; s.now += 121e3; canRun();
  assert.equal(s.gcs, n);   // the one before did not help → doubled again
});

test('bgQ: clean-up after a job only when it left a lot of garbage', async () => {
  const s = { rss: 350, heap: 140, gcs: 0, now: 1e9 };
  const { bgQ } = load(s);
  await bgQ('small', async () => {});
  assert.equal(s.gcs, 0);
  s.heap = 200;
  await bgQ('big', async () => {});
  assert.equal(s.gcs, 1);
  s.heap = 200; s.now += 10e3;
  await bgQ('big2', async () => {});
  assert.equal(s.gcs, 1);   // not again within 60 s
});

test('no unconditional gc() left in the queue paths', () => {
  assert.doesNotMatch(src, /heapMB\(\) > 120\) globalThis\.gc\(\)/);
  assert.match(src, /forced memory clean-up took/);
});
