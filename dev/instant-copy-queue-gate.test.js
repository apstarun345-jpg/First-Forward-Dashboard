/* 16 Dec — the EIR / StockDataa copy tick must not wait behind the background queue's 330 MB check. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBackgroundQueue } from '../background-queue.js';

const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

test('a job with its own check runs while the queue check stays closed; the others keep waiting', async () => {
  const ran = [];
  // after the first look, sleep never ends: 'heavy' waits for memory for the rest of the test
  const q = createBackgroundQueue({ canRun: () => false, sleep: () => (ran.length ? new Promise(() => {}) : Promise.resolve()), gapMs: 0, warn: () => {} });
  q.enqueue('heavy', async () => { ran.push('heavy'); });
  q.enqueue('ffMirror', async () => { ran.push('ffMirror'); }, { canRun: () => true });
  await flush();
  assert.deepEqual(ran, ['ffMirror']);
  assert.deepEqual(q.status().queued, ['heavy']);
});

test('jobs without their own check keep their order and the queue check runs once per look', async () => {
  const ran = []; let checks = 0;
  const q = createBackgroundQueue({ canRun: () => { checks++; return true; }, sleep: async () => {}, gapMs: 0, warn: () => {} });
  q.enqueue('a', async () => { ran.push('a'); });
  q.enqueue('b', async () => { ran.push('b'); });
  q.enqueue('c', async () => { ran.push('c'); });
  await flush();
  assert.deepEqual(ran, ['a', 'b', 'c']);
  assert.equal(checks, 3);
});

test('a job whose own check is closed waits like any other', async () => {
  const ran = []; let open = false, polls = 0;
  const q = createBackgroundQueue({ canRun: () => false, sleep: async () => { if (++polls === 3) open = true; if (polls > 50) throw new Error('stuck'); }, gapMs: 0, warn: () => {} });
  q.enqueue('ffMirror', async () => { ran.push('ffMirror'); }, { canRun: () => open });
  await flush();
  assert.deepEqual(ran, ['ffMirror']);
  assert.ok(polls >= 3);
});

test('server: copy ticks take the next free queue slot; the copy itself still checks memory', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /bootQ\(100e3, 'ffMirror', \(\) => ffMirrorTick\('boot'\), \{ canRun: ffMirrorQueueGate \}\)/);
  assert.match(src, /bgQ\('ffMirror', \(\) => ffMirrorTick\('check'\)\.catch\(\(\) => \{\}\), \{ canRun: ffMirrorQueueGate \}\)/);
  assert.match(src, /let wait = ffMirrorWaitReason\(\);[\s\S]{0,700}?\n      if \(wait\) \{/);   // the tick still waits for 380 MB / heap 250 MB before copying
  assert.match(src, /function bgQ\(name, fn, opts\)/);
});
