// Free 512 MB instance: stop the restart / cache-wipe loop that made sheets fail to load.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const server = read('server.js');
const pkg = JSON.parse(read('package.json'));

test('start script limits malloc arenas and young-generation size', () => {
  assert.match(pkg.scripts.start, /MALLOC_ARENA_MAX=2/);
  assert.match(pkg.scripts.start, /--max-semi-space-size=8/);
  assert.match(pkg.scripts.start, /--expose-gc/);
});

// 17 Dec — RSS sat at 470 MB with nothing running (GC freed nothing: heap 116, external 73) → idle clean restart at 3:24 PM IST.
// glibc kept the freed memory of big Google answers inside its heap. A fixed mmap threshold sends every block of
// 256 KB+ to its own mapping, which goes back to the system the moment it is freed; the trim threshold returns the
// free top of the heap sooner. Local load test (same server, mock sheets): peak RSS 23–33 MB lower.
test('start script returns big freed blocks to the system (fixed mmap + trim thresholds)', () => {
  assert.match(pkg.scripts.start, /MALLOC_MMAP_THRESHOLD_=262144/);
  // 17 Dec: smaller V8 heap growth keeps old garbage from piling up (harsh-test peak 466 -> 401 MB alone)
  assert.match(pkg.scripts.start, /--optimize-for-size/);
  assert.match(pkg.scripts.start, /--expose-gc/);
  assert.match(pkg.scripts.start, /MALLOC_TRIM_THRESHOLD_=1048576/);
});

test('soft memory trim runs gc first and keeps the gviz cache unless RSS stays high', () => {
  assert.match(server, /MEM_CACHE_TRIM_MB/);
  assert.match(server, /function softTrim\(opts\)/);
  assert.match(server, /gc only \(cache kept\)/);
  assert.match(server, /function memBreakdown\(\)/);
});

test('boot warm-ups are staggered behind the first user loads', () => {
  assert.match(server, /stockAgeIndex\(false\)[^\n]*45e3/);
  assert.match(server, /warmDelays = \[150e3, 4 \* 60e3, 8 \* 60e3\]/);
  assert.match(server, /gvAgentCommission\(\)\.catch\(\(\) => \{\}\), 120e3\)/);
  assert.match(server, /warmPersonalLinks\(\)\.catch\(\(\) => \{\}\), 10 \* 60e3\)/);
});

// 17 Dec — the census now shows memory outside the JS heap ("native"), split into private memory and program files, so a
// rise there (the C allocator keeping freed blocks) shows in the log instead of hiding in the gap between rss and heap.
test('memory census shows native memory (rss − heap − external) with the anon / file split', () => {
  assert.match(server, /native \$\{mb\(Math\.max\(0, m\.rss - m\.heapTotal - m\.external\)\)\}\$\{nativeSplit\(\)\}/);
  assert.match(server, /readFileSync\('\/proc\/self\/smaps_rollup', 'utf8'\)/);
});
