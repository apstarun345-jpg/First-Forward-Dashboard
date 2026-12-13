import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tagSyncShouldQueue, nightlyWindow } from '../nightly-window.js';

const now = Date.UTC(2026, 11, 13, 1, 33);   // 07:03 IST, the morning of the restart loop
const base = { running: false, snapshotAt: 0, attemptedWindow: 0, retryAt: 0, uptimeSec: 3600, safeMode: false, rssMB: 200, now };

test('tag sync: runs when due, memory low, server settled', () => {
  assert.equal(tagSyncShouldQueue(base), true);
});

test('tag sync: never right after a restart, in safe mode, or with memory high', () => {
  assert.equal(tagSyncShouldQueue({ ...base, uptimeSec: 133 }), false);
  assert.equal(tagSyncShouldQueue({ ...base, safeMode: true }), false);
  assert.equal(tagSyncShouldQueue({ ...base, rssMB: 300 }), false);
  assert.equal(tagSyncShouldQueue({ ...base, running: true }), false);
});

test('tag sync: waits for the retry time after a postponement, and stops once done for the night', () => {
  assert.equal(tagSyncShouldQueue({ ...base, retryAt: now + 60e3 }), false);
  assert.equal(tagSyncShouldQueue({ ...base, snapshotAt: nightlyWindow(now) + 1 }), false);
  assert.equal(tagSyncShouldQueue({ ...base, attemptedWindow: nightlyWindow(now) }), false);
});

test('server: boot only loads the agent snapshot; the sync goes through the memory queue', () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /setInterval\(tagAgentsNightly,/);
  assert.doesNotMatch(src, /loadTagAgentsDurable\(\)\.then\(\(\) => tagAgentsNightly\(\)\)/);
  assert.match(src, /bgQ\('tagAgentsNightly', \(\) => tagAgentsNightly\(\)\)/);
  assert.match(src, /tagSync\.attemptedWindow = 0; tagSync\.retryAt = Date\.now\(\) \+ 10 \* 60e3;/);
});
