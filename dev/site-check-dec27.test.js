// Dec 27 site check: the 6:14 AM IST restart came while several opened profiles each loaded the saved working pattern.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const start = src.indexOf('const WORK_PATTERN_LOAD_MAX_RSS');
const end = src.indexOf('const sheetFreshBg');
const body = src.slice(start, end);

function make({ rss = 300, siteCopy = false } = {}) {
  const calls = { read: 0, dur: 0 };
  const workPattern = { at: 0, data: null, loading: null };
  const fn = new Function('workPattern', 'rssMB', 'SITE_COPY', 'fs', 'gunzipAsync', 'durLoad', 'WORK_PATTERN_FILE', 'PATTERN_V', 'WORK_PATTERN_TAB',
    `${body}; return workPatternLoad;`);
  const load = fn(workPattern, () => rss, siteCopy,
    { readFile: async () => { calls.read++; await new Promise((r) => setTimeout(r, 20)); throw new Error('no file'); } },
    async (b) => b,
    async () => { calls.dur++; await new Promise((r) => setTimeout(r, 20)); return { head: { at: 5 }, obj: { v: 1, rows: [] } }; },
    '/x', 1, 'T');
  return { load, calls, workPattern };
}

test('working pattern: many requests at once share one load', async () => {
  const { load, calls, workPattern } = make();
  const all = await Promise.all([load({ request: true }), load({ request: true }), load(), load({ request: true })]);
  assert.deepEqual(all, [true, true, true, true]);
  assert.equal(calls.read, 1);
  assert.equal(calls.dur, 1);
  assert.ok(workPattern.data);
  assert.equal(workPattern.loading, null);
});

test('working pattern: on Render a request skips the load while memory is high, the boot load still runs', async () => {
  const hi = make({ rss: 450 });
  assert.equal(await hi.load({ request: true }), false);
  assert.equal(hi.calls.dur, 0);
  assert.equal(await hi.load(), true);
  const copy = make({ rss: 450, siteCopy: true });
  assert.equal(await copy.load({ request: true }), true);
});

test('working pattern: the saved file is unpacked off the main thread', () => {
  assert.ok(!/gunzipSync\(await fs\.readFile\(WORK_PATTERN_FILE/.test(src));
  assert.match(src, /workPatternLoad\(\{ request: true \}\)/);
});

import { createTihSheetService, emptyMonthOk } from '../tih-sheet.js';

test('TIH sheet: an empty month is not written over the sheet (except on the 1st)', async () => {
  assert.equal(emptyMonthOk(Date.parse('2026-12-28T06:00:00Z')), false);
  assert.equal(emptyMonthOk(Date.parse('2027-01-01T06:00:00Z')), true);
  const calls = [];
  const svc = createTihSheetService({ call: async (a) => { calls.push(a); return { values: [] }; }, sheetId: () => 'x', view: async () => ({ rows: [] }) });
  const r = await svc.run();
  if (!emptyMonthOk(Date.now())) {
    assert.equal(r.wrote, false);
    assert.equal(r.rows, 0);
    assert.deepEqual(calls, []);
  }
});

test('whole-tab read waits while a server copy is being built (Render only)', async () => {
  const a = src.indexOf('const GVIZ_FULL_WAIT_COPY_MS');
  const b = src.indexOf('async function gvizFullAcquire');
  const env = { ffCopyBuildingNow: true };
  const fn = new Function('env', src.slice(a, b).replace(/ffCopyBuildingNow/g, 'env.ffCopyBuildingNow') + '; return gvizFullWaitForCopy;');
  const wait = fn(env);
  let done = false;
  const p = wait().then(() => { done = true; });
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(done, false);
  env.ffCopyBuildingNow = false;
  await new Promise((r) => setTimeout(r, 1700));
  await p;
  assert.equal(done, true);
  assert.match(src, /async function gvizFullAcquire\(\) \{\n  await gvizFullWaitForCopy\(\);/);
  assert.match(src, /const full = !SITE_COPY && gvizUrlIsFullTab\(url\);/);
});
