/* EIR / StockDataa instant copy: the memory checks must let a copy finish on a server that idles at 340–375 MB. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSheetMirror } from '../sheet-mirror.js';

function mirror(extra) {
  const reads = [];
  const m = createSheetMirror({
    name: 'EIR',
    target: () => ({ id: 'x', tab: 'EIR' }),
    sig: () => 'v1',
    wantedCols: () => ['A', 'B', 'C'],
    probe: async () => ({ cols: [{ id: 'A', label: 'a', type: 'string' }, { id: 'B', label: 'b', type: 'string' }, { id: 'C', label: 'c', type: 'number' }], parsedNumHeaders: 1 }),
    readCols: async (letters) => { reads.push(letters.join('')); return [letters.map(() => '1'), letters.map(() => '2')]; },
    log: () => {},
    ...extra
  });
  return { m, reads };
}

test('a copy keeps going while canContinue is true, even after canBuild turns false', async () => {
  let started = false;
  const { m, reads } = mirror({ canBuild: () => !started, canContinue: () => true, colsPerRead: 1, readCols: async (letters) => { started = true; reads.push(letters.join('')); return [letters.map(() => '1')]; } });
  assert.equal(await m.build('test'), true);
  assert.deepEqual(reads, ['A', 'B', 'C']);   // one column per read
  assert.equal(m.current(), true);
});

test('a copy stops when canContinue turns false', async () => {
  let n = 0;
  const { m } = mirror({ canBuild: () => true, canContinue: () => ++n < 2, colsPerRead: 1 });
  assert.equal(await m.build('test'), false);
  assert.match(m.status().error, /memory went high while copying/);
});

test('without canContinue the old canBuild check still applies between reads', async () => {
  let n = 0;
  const { m } = mirror({ canBuild: () => ++n < 3 });
  assert.equal(await m.build('test'), false);
});

test('server gates: start below 380 MB / heap 150 MB, stop only at the 400 MB trim line, log skipped retries', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /FF_MIRROR_START_RSS_MB = Number\(process\.env\.FF_MIRROR_START_RSS_MB\) \|\| MEM_SOFT_MB - 20/);
  assert.match(src, /canContinue: \(\) => rssMB\(\) < MEM_SOFT_MB && heapMB\(\) < FF_MIRROR_GOON_HEAP_MB/);
  assert.match(src, /colsPerRead: 1/);
  assert.doesNotMatch(src, /rssMB\(\) >= 320 \|\| process\.uptime\(\) < 600/);
  assert.doesNotMatch(src, /canBuild: \(\) => rssMB\(\) < 320/);
  assert.match(src, /text: `memory rss \$\{rss\} MB · heap \$\{heap\} MB/);
  assert.match(src, /copy waiting: \$\{wait\.text\}/);
});

test('a copy lost to the Apps Script lock retries sooner and the read is repeated more times', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /columns: letters \}, \{ timeoutMs: 170000, attempts: 5 \}/);
  assert.match(src, /busy, retry\/i\.test\(String\(m\.status\(\)\.error/);
  assert.match(src, /until: Date\.now\(\) \+ 10 \* 60e3/);
});

test('a short memory spike pauses the copy instead of stopping it, and the columns already read are kept', async () => {
  let checks = 0, relieved = 0; const logs = [];
  const { m, reads } = mirror({ canBuild: () => true, canContinue: () => { checks++; return checks !== 1 && checks !== 2; }, colsPerRead: 1, pauseMaxMs: 50, pauseStepMs: 10, relieve: () => { relieved++; }, log: (x) => logs.push(x) });
  assert.equal(await m.build('test'), true);
  assert.deepEqual(reads, ['A', 'B', 'C']);   // no column read twice
  assert.equal(relieved, 1);
  assert.ok(logs.some((x) => /paused \d+ s for memory, going on/.test(x)));
  assert.equal(m.current(), true);
});

test('memory that stays high still stops the copy after the pause', async () => {
  let relieved = 0;
  const { m } = mirror({ canBuild: () => true, canContinue: () => false, colsPerRead: 1, pauseMaxMs: 30, pauseStepMs: 10, relieve: () => { relieved++; } });
  assert.equal(await m.build('test'), false);
  assert.equal(relieved, 1);
  assert.match(m.status().error, /memory went high while copying/);
});

test('server: EIR / StockDataa copies pause up to 3 min with at most one clean-up a minute', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /pauseMaxMs: 3 \* 60e3/);
  assert.match(src, /relieve: \(\) => \{ if \(gcSince\(\) > 60e3\) gcNow\(/);
});

test('a paused copy stops at once when memory nears the restart line, instead of waiting', async () => {
  let reads = 0;
  const { m } = mirror({ canBuild: () => true, canContinue: () => reads < 1, giveUp: () => true, pauseMaxMs: 60e3, pauseStepMs: 10, colsPerRead: 1,
    readCols: async (letters) => { reads++; return [letters.map(() => '1')]; } });
  const t0 = Date.now();
  assert.equal(await m.build('test'), false);
  assert.ok(Date.now() - t0 < 1000, 'did not wait out the pause');
  assert.match(m.status().error, /near the restart line/);
  assert.equal(m.current(), false);
});

test('server: a paused copy gives up at 430 MB (40 MB under the restart line)', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /FF_MIRROR_GIVEUP_RSS_MB = Number\(process\.env\.FF_MIRROR_GIVEUP_RSS_MB\) \|\| MEM_HARD_MB - 40/);
  assert.match(src, /giveUp: \(\) => rssMB\(\) >= FF_MIRROR_GIVEUP_RSS_MB/);
});

test('17 Dec: one high memory reading does not stop a copy, memory must stay high for 3 checks in a row', async () => {
  let reads = 0, checks = 0;
  const { m } = mirror({ canBuild: () => true, canContinue: () => checks > 2, giveUp: () => { checks++; return checks === 1; },
    pauseMaxMs: 60e3, pauseStepMs: 10, colsPerRead: 1,
    readCols: async (letters) => { reads++; return [letters.map(() => '1')]; } });
  assert.equal(await m.build('test'), true);
});

// 19 Dec — heap settles at ~160–200 MB in production, so a 150 MB start line kept the EIR copy waiting for hours.
test('copy heap lines sit above the settled heap and below the 400 MB heap limit; a long wait gets one clean-up', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const start = Number(/FF_MIRROR_START_HEAP_MB = Number\(process\.env\.FF_MIRROR_START_HEAP_MB\) \|\| (\d+)/.exec(src)[1]);
  const goOn = Number(/FF_MIRROR_GOON_HEAP_MB = Number\(process\.env\.FF_MIRROR_GOON_HEAP_MB\) \|\| (\d+)/.exec(src)[1]);
  assert.ok(start >= 220 && start < goOn && goOn <= 340);
  assert.match(src, /Date\.now\(\) - ffMirrorMemWaitSince > 2 \* 3600e3 && Date\.now\(\) - ffMirrorLongGcAt > 3600e3/);
  assert.match(src, /gcNow\(`\$\{label\} copy waited 2 h`\); wait = ffMirrorWaitReason\(\);/);
});
