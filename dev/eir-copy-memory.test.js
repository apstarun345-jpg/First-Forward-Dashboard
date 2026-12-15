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
  assert.match(src, /canContinue: \(\) => rssMB\(\) < MEM_SOFT_MB && heapMB\(\) < MEM_HEAP_SOFT_MB/);
  assert.match(src, /colsPerRead: 1/);
  assert.doesNotMatch(src, /rssMB\(\) >= 320 \|\| process\.uptime\(\) < 600/);
  assert.doesNotMatch(src, /canBuild: \(\) => rssMB\(\) < 320/);
  assert.match(src, /copy waiting: memory rss/);
});

test('a copy lost to the Apps Script lock retries sooner and the read is repeated more times', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /columns: letters \}, \{ timeoutMs: 170000, attempts: 5 \}/);
  assert.match(src, /busy, retry\/i\.test\(String\(m\.status\(\)\.error/);
  assert.match(src, /until: Date\.now\(\) \+ 10 \* 60e3/);
});
