// 16 Dec 3:01 AM IST memory-guard restart: the entity watch tick started at RSS 442 MB, read the FF and GV agent tables
// (FF and GV side by side) and the server reached 486 MB (restart line 470). The tick now needs room under the restart
// line before it starts, and the two channels are read one after the other.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

function slice(from, to) {
  const a = src.indexOf(from), b = src.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `found ${from}`);
  return src.slice(a, b);
}

function gate({ rss, rssAfterGc = rss, sinceGc = 10 * 60e3 }) {
  const logs = [], gcs = [];
  let current = rss;
  const ctx = vm.createContext({
    process: { env: {} }, MEM_HARD_MB: 470, console: { log: (m) => logs.push(m) }, Date,
    rssMB: () => current, gcSince: () => sinceGc, gcNow: (why) => { gcs.push(why); current = rssAfterGc; return true; }
  });
  vm.runInContext(slice('const ENTITY_WATCH_MAX_RSS_MB', 'async function entityWatchTick(') + '\nthis.canStart = entityWatchCanStart; this.limit = ENTITY_WATCH_MAX_RSS_MB;', ctx);
  return { ctx, logs, gcs };
}

test('tick starts with room under the restart line', () => {
  const { ctx, gcs } = gate({ rss: 380 });
  assert.equal(ctx.limit, 420);
  assert.equal(ctx.canStart(), true);
  assert.equal(gcs.length, 0, 'no forced clean-up when there is room');
});

test('at the 3:01 AM level (442 MB) the tick waits, after one clean-up try, and logs once an hour', () => {
  const { ctx, gcs, logs } = gate({ rss: 442 });
  assert.equal(ctx.canStart(), false);
  assert.equal(ctx.canStart(), false);
  assert.deepEqual([...gcs], ['entity watch', 'entity watch']);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /entity watch waiting: memory rss 442 MB \(runs below 420 MB\)/);
});

test('a clean-up that frees enough lets the tick run; a recent clean-up is not repeated', () => {
  assert.equal(gate({ rss: 440, rssAfterGc: 400 }).ctx.canStart(), true);
  const recent = gate({ rss: 440, sinceGc: 10e3 });
  assert.equal(recent.ctx.canStart(), false);
  assert.equal(recent.gcs.length, 0);
});

test('entityWatchTick checks the gate before loading; loadDispatchAgents reads FF and GV one after the other', () => {
  const tick = slice('async function entityWatchTick(', 'const rows = await loadDispatchAgents(');
  assert.match(tick, /if \(!force && \(feats\(\)\.entityUpdates === false \|\| !entityWatchCanStart\(\)\)\) return null;/);
  const load = slice('async function loadDispatchAgents(', 'return overlayDispatchEirIssuance(');
  assert.doesNotMatch(load, /Promise\.all/);
  assert.match(load, /for \(const job of jobs\) sources\.push\(await job\(\)\);/);
});

test('loadDispatchAgents order: GV starts only after FF has finished', async () => {
  const order = [];
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const ctx = vm.createContext({
    db: { settings: {} }, console,
    dispatchReportTable: async (ch) => { order.push(`start ${ch}`); await delay(ch === 'ff' ? 30 : 1); order.push(`end ${ch}`); return ch; },
    loadFfDispatchRows: (t) => [{ ch: t }], loadGvDispatchRows: (t) => [{ ch: t }],
    liveGvDispatchRows: async () => [], overlayDispatchEirIssuance: (rows) => rows
  });
  vm.runInContext(slice('async function loadDispatchAgents(', '// ---- 🎯 v3.125.358') + '\nthis.load = loadDispatchAgents;', ctx);
  const rows = await ctx.load('all');
  assert.deepEqual([...rows].map((r) => r.ch), ['ff', 'gv']);
  assert.deepEqual(order, ['start ff', 'end ff', 'start gv', 'end gv']);
});
