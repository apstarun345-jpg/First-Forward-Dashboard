/* 🧯 17 Dec, after the 11:28 AM IST deploy: page reads ran two at a time while the StockDataa and EIR copies were being
   built, memory passed the copy give-up line and both copies were let go, then waited 1 h, 2 h … like a real failure. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gvizCopyLimitFor, gvizHeavyLimitFor, mirrorRetryPlan, MIRROR_MEMORY_RETRY_MS, MIRROR_MEMORY_RETRIES } from '../gviz-gate.js';

test('while a copy is built, other Google reads go one at a time above the copy start line', () => {
  assert.equal(gvizCopyLimitFor(420, false, 380), Infinity, 'no copy → no extra limit');
  assert.equal(gvizCopyLimitFor(300, false, 380), Infinity);
  assert.equal(gvizCopyLimitFor(379, true, 380), 2);
  assert.equal(gvizCopyLimitFor(380, true, 380), 1);
  assert.equal(gvizCopyLimitFor(430, true, 380), 1);
});

test('big reads: one at a time while a copy is built, otherwise as before', () => {
  assert.equal(gvizHeavyLimitFor(350, true), 1);
  assert.equal(gvizHeavyLimitFor(350, false), 2);
  assert.equal(gvizHeavyLimitFor(350), 2);
  assert.equal(gvizHeavyLimitFor(401), 1);
});

test('a copy stopped for memory tries again in 15 min; other failures keep the growing wait', () => {
  const now = 1_000_000;
  let f = mirrorRetryPlan('memory near the restart line while copying — stopped, copy let go', undefined, now);
  assert.deepEqual(f, { n: 0, memN: 1, until: now + MIRROR_MEMORY_RETRY_MS, why: 'memory' });
  f = mirrorRetryPlan('memory went high while copying — stopped', f, now);
  assert.equal(f.why, 'memory'); assert.equal(f.memN, 2); assert.equal(f.n, 0);
  // a real failure: 1 h, then 2 h …
  let g = mirrorRetryPlan('row count changed while reading (5 vs 6)', undefined, now);
  assert.equal(g.why, 'error'); assert.equal(g.n, 1); assert.equal(g.until, now + 3600e3);
  g = mirrorRetryPlan('HTTP 500', g, now);
  assert.equal(g.n, 2); assert.equal(g.until, now + 2 * 3600e3);
  // after 6 memory stops in a row, memory stops wait like failures too
  let h;
  for (let i = 0; i < MIRROR_MEMORY_RETRIES; i++) h = mirrorRetryPlan('memory is high — copy not built now', h, now);
  assert.equal(h.memN, MIRROR_MEMORY_RETRIES);
  h = mirrorRetryPlan('memory is high — copy not built now', h, now);
  assert.equal(h.why, 'error'); assert.equal(h.n, 1); assert.equal(h.until, now + 3600e3);
  for (let i = 0; i < 20; i++) h = mirrorRetryPlan('x', h, now);
  assert.equal(h.until, now + 12 * 3600e3, 'never more than 12 h');
});

test('server wires the copy limits and the retry plan', () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /gvizCopyLimitFor\(rss, ffCopyBuildingNow, ffCopyBuildingNow \? FF_MIRROR_START_RSS_MB : 380\)/);
  assert.equal((src.match(/gvizHeavyLimitFor\(process\.memoryUsage\(\)\.rss \/ 1048576, ffCopyBuildingNow\)/g) || []).length, 2);
  assert.match(src, /const plan = mirrorRetryPlan\(m\.status\(\)\.error, f\);\n        ffMirrorFail\.set\(label, \{ n: plan\.n, memN: plan\.memN, until: plan\.until \}\);/);
});
