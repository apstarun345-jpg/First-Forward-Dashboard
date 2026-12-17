import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gvizLimitFor, gvizPriorityMayBypass } from '../gviz-gate.js';

test('gviz gate: fewer Google reads together as memory nears the restart line', () => {
  assert.equal(gvizLimitFor(300, 4), 4);
  assert.equal(gvizLimitFor(380, 4), 3);
  assert.equal(gvizLimitFor(420, 4), 2);
  assert.equal(gvizLimitFor(463, 4), 1);   // 13 Dec 16:53 IST: four reads ran at 463 MB → restart at 482 MB
  assert.equal(gvizLimitFor(300, 1), 1);
});

test('gviz gate: page reads skip the limit only while memory is fine', () => {
  assert.equal(gvizPriorityMayBypass(350), true);
  assert.equal(gvizPriorityMayBypass(463), false);
});

test('server uses the gate for both the limit and the priority lane', () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /return Math\.min\(gvizLimitFor\(rss, ffCopyBuildingNow \? Math\.min\(2, GVIZ_CONCURRENCY\) : GVIZ_CONCURRENCY\), gvizCopyLimitFor\(rss, ffCopyBuildingNow, /);
  assert.match(src, /priority && gvizGate\.active < GVIZ_CONCURRENCY && gvizPriorityMayBypass\(/);
  assert.match(src, /'gviz-gate\.js'/, 'module is not served as a static file');
});
