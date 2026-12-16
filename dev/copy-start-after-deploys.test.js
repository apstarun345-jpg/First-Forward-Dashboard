import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recordStart, BOOT_WINDOW_MS } from '../boot-runs.js';

const MIN = 60e3;

test('a run of deploys (new build each time) is not a crash loop', () => {
  let runs = [];
  let r;
  for (const [i, b] of ['a', 'b', 'c', 'd'].entries()) { r = recordStart(runs, 1e12 + i * 5 * MIN, b); runs = r.runs; }
  assert.equal(r.starts, 4);
  assert.equal(r.sameBuild, 1);
});

test('three starts of the same build in 30 min is a crash loop', () => {
  let runs = [];
  let r;
  for (const [i, b] of ['a', 'b', 'b', 'b'].entries()) { r = recordStart(runs, 1e12 + i * 5 * MIN, b); runs = r.runs; }
  assert.equal(r.sameBuild, 3);
});

test('old starts drop out of the 30 min window; a bad saved list is ignored', () => {
  const now = 1e12;
  const r = recordStart([{ t: now - BOOT_WINDOW_MS - 1, b: 'x' }, { t: now - 10 * MIN, b: 'x' }, null, 5, { t: 'no', b: 'x' }], now, 'x');
  assert.equal(r.starts, 2);
  assert.equal(r.sameBuild, 2);
  assert.deepEqual(recordStart('junk', now, 'x').runs, [{ t: now, b: 'x' }]);
});

test('the list keeps at most 6 starts', () => {
  let runs = [];
  for (let i = 0; i < 10; i++) runs = recordStart(runs, 1e12 + i * MIN, `b${i}`).runs;
  assert.equal(runs.length, 6);
  assert.equal(runs[5].b, 'b9');
});

test('server: copies wait for a real crash loop only, and the waiting line names the reason', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /import \{ recordStart \} from '\.\/boot-runs\.js';/);
  assert.match(src, /const BOOT_BUILD = String\(process\.env\.RENDER_GIT_COMMIT \|\| `v\$\{APP_VERSION\}`\)/);
  assert.match(src, /const runs = recordStart\(db\.settings\.bootRuns, now, BOOT_BUILD\);/);
  assert.match(src, /if \(runs\.sameBuild >= 3\) \{ bootLoop\.crashUntil = now \+ 20 \* 60e3;/);
  assert.match(src, /function ffMirrorCanStart\(\) \{ return !ffMirrorWaitReason\(\); \}/);
  const fn = src.slice(src.indexOf('function ffMirrorWaitReason()'), src.indexOf('function ffMirrorCanStart()'));
  assert.match(fn, /bootCrashLoop\(\)/);
  assert.doesNotMatch(fn, /bootSafeMode\(\)/);
  assert.match(fn, /up <= 600/);
  assert.match(src, /'bootTimes', 'bootRuns', 'mirrorShapes'/);   // never rolled back by the config vault
  assert.match(src, /'background-queue\.js', 'boot-runs\.js',/);   // not served to browsers
  // the old safe mode (warm-ups skipped after 3 starts of any kind) is unchanged
  assert.match(src, /if \(recent\.length >= 3\) \{ bootLoop\.safeUntil = now \+ 20 \* 60e3;/);
});
