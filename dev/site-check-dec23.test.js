// 23 Dec (6-hourly check 06:47 UTC): OOM after Tag Assignment new data, EIR prewarm right after deploys, busy chassis writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WRITE_ATTEMPTS } from '../chassis-closure.js';

const s = readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('new data on a tab: only small cached reads are refreshed at once, and only while memory is low', () => {
  const loop = s.slice(s.indexOf('let leftStale = 0;'), s.indexOf('let leftStale = 0;') + 1500);
  assert.match(loop, /if \(!arrivalRefreshOk\(u\)\) \{ leftStale\+\+; continue; \}/);
  const fn = s.slice(s.indexOf('function arrivalRefreshOk(url)'), s.indexOf('function arrivalRefreshOk(url)') + 400);
  assert.match(fn, /gvizUrlIsHeavy\(url\) \|\| gvizUrlCostMB\(url\) > ARRIVAL_REFRESH_MAX_MB/);
  assert.match(fn, /return rssMB\(\) < ARRIVAL_REFRESH_RSS_MB;/);
  assert.match(fn, /if \(SITE_COPY\) return true;/);
  assert.match(s, /changed\.some\(\(t\) => t\.label !== 'EIR'\) && \(SITE_COPY \|\| rssMB\(\) < 330\)/);
});

test('arrivalRefreshOk logic (copied from server.js)', () => {
  const src = s.slice(s.indexOf('const ARRIVAL_REFRESH_MAX_MB'), s.indexOf('/** Cache entry abhi bhi theek hai?'));
  const make = (o) => new Function('SITE_COPY', 'gvizUrlIsHeavy', 'gvizUrlCostMB', 'rssMB', `${src}; return arrivalRefreshOk;`)(o.copy, () => o.heavy, () => o.cost, () => o.rss);
  assert.equal(make({ copy: false, heavy: false, cost: 2, rss: 300 })('u'), true);
  assert.equal(make({ copy: false, heavy: true, cost: 2, rss: 300 })('u'), false, 'big page read waits for the next visit');
  assert.equal(make({ copy: false, heavy: false, cost: 20, rss: 300 })('u'), false);
  assert.equal(make({ copy: false, heavy: false, cost: 2, rss: 400 })('u'), false, 'memory high');
  assert.equal(make({ copy: true, heavy: true, cost: 50, rss: 900 })('u'), true, 'Mac copy unchanged');
});

test('EIR prewarm waits until the server has been up 10 minutes (Render only)', () => {
  assert.match(s, /const EIR_PREWARM_AFTER_SEC = 600;/);
  const fn = s.slice(s.indexOf('function eirRawPrewarm(reason) {'), s.indexOf('function eirRawPrewarm(reason) {') + 900);
  assert.match(fn, /if \(!SITE_COPY && process\.uptime\(\) < EIR_PREWARM_AFTER_SEC\)/);
});

test('chassis closure sheet writes get 6 tries on "busy, retry"', () => {
  assert.equal(WRITE_ATTEMPTS, 6);
  assert.match(readFileSync(new URL('../chassis-closure.js', import.meta.url), 'utf8'), /attempts: WRITE_ATTEMPTS \}\)/);
});

test('GV stock API boot load waits 15 min and for the copy jobs; copies wait while it loads (Render only)', () => {
  assert.match(s, /const GV_API_BOOT_AFTER_SEC = 900;/);
  const fn = s.slice(s.indexOf('function gvApiStartOk(maxRss)'), s.indexOf('function gvApiStartOk(maxRss)') + 400);
  assert.match(fn, /if \(!SITE_COPY && \(process\.uptime\(\) < GV_API_BOOT_AFTER_SEC \|\| ffMirrorBusy \|\| ffCopyBuildingNow\)\) return false;/);
  assert.match(fn, /return rssMB\(\) < maxRss && heapMB\(\) < GV_API_HEAP_MAX_MB;/);
  assert.match(s, /if \(gvApiStartOk\(320\)\) \{ gvTagApi\.refresh\('boot'\)/);
  assert.match(s, /if \(!gvApiStartOk\(340\)\) return;/);
  const tick = s.slice(s.indexOf('async function ffMirrorTick(reason)'), s.indexOf('async function ffMirrorTick(reason)') + 800);
  assert.match(tick, /if \(gvTagApi\.status\(\)\.refreshing\) return;/);
  assert.match(readFileSync(new URL('../gv-tag-api.js', import.meta.url), 'utf8'), /refreshing: !!state\.running/);
});

test('24 Dec: whole-tab Google reads go one at a time (Render)', async () => {
  const { gvizIsFullTab, GVIZ_FULL_TAB_LIMIT } = await import('../gviz-gate.js');
  assert.equal(gvizIsFullTab(''), true); assert.equal(gvizIsFullTab('  '), true); assert.equal(gvizIsFullTab(null), true);
  assert.equal(gvizIsFullTab('select A limit 10'), false);
  assert.equal(GVIZ_FULL_TAB_LIMIT, 1);
  const a = s.indexOf('const gvizFull = {'), relAt = s.indexOf('function gvizFullRelease()', a), end = s.indexOf('\n', relAt);
  const g = s.slice(a, end);
  const make = new Function('GVIZ_FULL_TAB_LIMIT', 'gvizIsFullTab', 'ffCopyBuildingNow', `${g}\nreturn { gvizFull, gvizFullAcquire, gvizFullRelease };`);
  const { gvizFull, gvizFullAcquire, gvizFullRelease } = make(1, gvizIsFullTab, false);
  const order = [];
  await gvizFullAcquire(); order.push('a');
  const b = gvizFullAcquire().then(() => order.push('b'));
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(order, ['a'], 'second whole-tab read waits');
  gvizFullRelease(); await b;
  assert.deepEqual(order, ['a', 'b']);
  gvizFullRelease(); assert.equal(gvizFull.active, 0);
  assert.match(s, /const full = !SITE_COPY && gvizUrlIsFullTab\(url\);/);
});

test('25 Dec: the boot warm-up starts after the 5-minute boot window on Render', () => {
  assert.match(s, /const HOT_WARM_BOOT_MS = \(GVIZ_BOOT_WINDOW_SEC \+ 30\) \* 1000;/);
  assert.match(s, /bootQ\(SITE_COPY \? 30e3 : HOT_WARM_BOOT_MS, 'hotWarm'/);
});

test('26 Dec: while a whole-tab read runs, at most 2 Google reads in all (Render)', () => {
  assert.match(s, /const GVIZ_WITH_FULL_TAB = 2;/);
  assert.match(s, /\(!SITE_COPY && globalThis\.__gvizFullActive\) \? GVIZ_WITH_FULL_TAB : Infinity\);/);
  const g = s.slice(s.indexOf('async function gvizFullAcquire()'), s.indexOf('async function gvizFullAcquire()') + 500);
  assert.match(g, /globalThis\.__gvizFullActive = gvizFull\.active; return; \}/);
  assert.match(g, /function gvizFullRelease\(\) \{[^\n]*globalThis\.__gvizFullActive = gvizFull\.active; \}/);
});

test('26 Dec: Agent / TL Summary does not crash when its page area is already gone', () => {
  const a = readFileSync(new URL('../agentSummary.js', import.meta.url), 'utf8');
  const r = a.slice(a.indexOf('async function render(root, params) {'), a.indexOf('async function render(root, params) {') + 400);
  assert.match(r, /if \(!root\) return;/);
  assert.match(a, /function showWaiting\(host, text, onRetry\) \{\n\s*if \(!host\) return \(\) => \{\};/);
});
