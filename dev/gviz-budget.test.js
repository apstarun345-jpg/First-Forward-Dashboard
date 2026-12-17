// 17 Dec — Google reads wait for room in a memory budget (gviz-gate.js), so big reads that start together cannot push the
// server past the 470 MB restart line on the 512 MB free plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gvizReadCostMB, gvizBudgetFor, gvizBudgetFits, GVIZ_BUDGET_TOP_MB } from '../gviz-gate.js';

test('reads are priced by rows × columns', () => {
  assert.equal(gvizReadCostMB('select D, count(A) group by D'), 1);
  assert.equal(gvizReadCostMB('select * limit 200'), 1);
  assert.ok(gvizReadCostMB('select * limit 30000 offset 5') >= 40);
  assert.ok(gvizReadCostMB('select A, B, C, D limit 60000') < gvizReadCostMB('select * limit 30000'));
  assert.ok(gvizReadCostMB('') >= gvizReadCostMB('select * limit 60000'));
});

test('budget is the room below the line, smaller while a copy is being built', () => {
  assert.equal(gvizBudgetFor(330), GVIZ_BUDGET_TOP_MB - 330);
  assert.ok(gvizBudgetFor(330, true) < gvizBudgetFor(330));
  assert.equal(gvizBudgetFor(480), 0);
});

test('one read always goes; more only while they fit', () => {
  assert.equal(gvizBudgetFits(96, 0, 0, 460), true);          // nothing running → never stuck
  assert.equal(gvizBudgetFits(48, 1, 48, 330), true);         // 96 ≤ 100
  assert.equal(gvizBudgetFits(48, 1, 48, 400), false);        // two 30k-row reads at 400 MB wait for each other
  assert.equal(gvizBudgetFits(1, 2, 20, 400), true);          // a small lookup still fits
});

test('every Google read in server.js passes the budget', () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /async function fetchUpstreamGoogle\(url, opts\) \{\n  const cost = gvizUrlCostMB\(url\);\n  await gvizBudgetAcquire\(cost, gvizPriority\(url\)\);/);
  assert.match(src, /finally \{ gvizBudgetRelease\(cost\); \}/);
});
