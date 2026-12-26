// 17 Dec — Google reads wait for room in a memory budget (gviz-gate.js), so big reads that start together cannot push the
// server past the 470 MB restart line on the 512 MB free plan.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gvizReadCostMB, gvizShapeOf, gvizBudgetFor, gvizBudgetFits, GVIZ_BUDGET_TOP_MB } from '../gviz-gate.js';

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
  // 24 Dec — a whole-tab read takes its own one-slot gate first, then the budget, like every other read
  const fug = src.slice(src.indexOf('async function fetchUpstreamGoogle(url, opts) {'), src.indexOf('async function fetchUpstreamGoogleGated('));
  assert.match(fug, /const cost = gvizUrlCostMB\(url\);\n\s*await gvizBudgetAcquire\(cost, gvizPriority\(url\)\);/);
  assert.ok(fug.indexOf('gvizFullAcquire()') < fug.indexOf('gvizBudgetAcquire('), 'whole-tab slot before the budget');
  assert.match(fug, /return await fetchUpstreamGoogleGated\(url, opts\)/);
  assert.match(src, /finally \{ gvizBudgetRelease\(cost\); \}/);
});

// 17 Dec: optional lower top (GVIZ_BUDGET_TOP_MB) and a full GC after a big read finishes.
test('budget top can be lowered and still never blocks the only read', () => {
  assert.equal(gvizBudgetFor(330, false, 380), 50);
  assert.ok(gvizBudgetFor(330, true, 380) < 50);
  assert.equal(gvizBudgetFits(96, 0, 0, 470, false, 380), true);
  assert.equal(gvizBudgetFits(48, 1, 10, 340, false, 380), false);
});

test('a big Google read is followed by one rate-limited GC before the next read starts', () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('function gvizBudgetRelease(cost)'), src.indexOf('function gvizBudgetRelease(cost)') + 1400);
  assert.match(fn, /FF_GC_AFTER_BIG !== '0'/);
  assert.match(fn, /cost >= 20/);
  assert.match(fn, /Date\.now\(\) - gvizBigGcAt > 30000/);
  assert.match(fn, /global\.gc\(\);[\s\S]*gvizBudgetPump\(\)/);
});

// 17 Dec — reads are priced by each tab's real shape, learned from its own answers.
test('a tab\'s shape is counted from a gviz answer without parsing it', () => {
  const cols = Array.from({ length: 78 }, (_, i) => ({ id: `C${i}`, label: '', type: 'string' }));
  const rows = Array.from({ length: 120 }, (_, r) => ({ c: cols.map((_, i) => ({ v: `r${r}c${i}` })) }));
  const body = `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ status: 'ok', table: { cols, rows } })});`;
  const sh = gvizShapeOf(body);
  assert.equal(sh.cols, 78);
  assert.equal(sh.rows, 120);
  assert.ok(sh.bpc > 5 && sh.bpc < 30);
  assert.equal(gvizShapeOf('{"table":{"cols":[{"id":"A"}],"rows":[]}}'), null);
});
test('a wide tab ("select *" on EIR, ~78 columns) is priced by its real width', () => {
  const guess = gvizReadCostMB('select * limit 26556 offset 18378');
  const eir = gvizReadCostMB('select * limit 26556 offset 18378', { cols: 78, bpc: 8 });
  assert.ok(eir >= 70 && eir <= 90, `EIR page priced ${eir} MB (measured 79)`);
  assert.ok(guess >= eir, 'an unknown tab is priced at least as high');
  assert.equal(gvizReadCostMB('select * limit 23251', { cols: 13, bpc: 21 }), 30);   // StockDataa page, measured 30 MB
  assert.equal(gvizReadCostMB('select D, count(A) group by D', { cols: 78, bpc: 8 }), 1);
});
test('a read grouped by many columns is not priced as a small aggregate, and a seen read keeps its real size', () => {
  const many = 'select AA, D, P, BC, AU, BA, count(A), J, L, AW, AX, AV where AA is not null group by AA, D, P, BC, AU, BA, J, L, AW, AX, AV';
  assert.ok(gvizReadCostMB(many) >= 100);   // measured 144 MB at double data
  assert.equal(gvizReadCostMB(many, null, 30 * 1048576), 150);   // it brought 30 MB of text last time
  assert.equal(gvizReadCostMB(many, null, 1048576), 5);
  assert.equal(gvizReadCostMB('select D, count(A) group by D'), 1);
  assert.equal(gvizReadCostMB('select * limit 200', null, 40 * 1048576), 200);
});
