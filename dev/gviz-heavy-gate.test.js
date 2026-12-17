/* 🧱 16 Dec: five 25,000-row page reads together (5:15 PM IST) and a GV Master full-tab read right after boot
   (5:20 PM IST) each pushed memory to 470 MB → clean restarts. Big reads now pass their own gate. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gvizIsHeavy, gvizHeavyLimitFor } from '../gviz-gate.js';

test('what counts as a big read', () => {
  assert.equal(gvizIsHeavy(''), true, 'full tab');
  assert.equal(gvizIsHeavy(null), true, 'full tab');
  assert.equal(gvizIsHeavy('select A, AA, J where J is null limit 25000 offset 50000'), true);
  assert.equal(gvizIsHeavy('select I where I is not null limit 25000 offset 0'), true);
  assert.equal(gvizIsHeavy("select AA, A, B where toDate(AA) >= date '2026-12-01' order by AA desc limit 60000"), true);
  assert.equal(gvizIsHeavy('select A, B, J, L where A is not null'), true, 'plain select, no limit');
  assert.equal(gvizIsHeavy('select * limit 5'), false);
  assert.equal(gvizIsHeavy('select A, B limit 500'), false);
  assert.equal(gvizIsHeavy("select P, G, F, count(I) where P >= date '2026-11-17' group by P, G, F"), false);
  assert.equal(gvizIsHeavy('select max(AA)'), false);
  assert.equal(gvizIsHeavy('select count(G)'), false);
});

test('one big read at a time above 400 MB, two below', () => {
  assert.equal(gvizHeavyLimitFor(350), 2);
  assert.equal(gvizHeavyLimitFor(400), 2);
  assert.equal(gvizHeavyLimitFor(401), 1);
  assert.equal(gvizHeavyLimitFor(470), 1);
});

test('server passes every Google read through the big-read gate before the general gate', () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const start = src.indexOf('async function fetchUpstreamGoogle(url, opts) {');
  const body = src.slice(start, src.indexOf('async function fetchUpstreamGoogleGated', start));
  assert.match(body, /const heavy = gvizUrlIsHeavy\(url\);/);
  assert.match(body, /if \(heavy\) await gvizHeavyAcquire\(\);/);
  assert.match(body, /finally \{ if \(heavy\) gvizHeavyRelease\(\); \}/);
  assert.match(src, /async function fetchUpstreamGoogleGated\(url, opts\) \{\n  await gvizAcquire\(gvizPriority\(url\)\);/);
  assert.match(src, /gvizHeavy\.active < gvizHeavyLimitFor\(process\.memoryUsage\(\)\.rss \/ 1048576, ffCopyBuildingNow\)/);
});
