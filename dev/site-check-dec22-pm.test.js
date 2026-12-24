// 22 Dec (6-hourly check, 12:47 UTC): invalid presave queries, busy sheet writes, manifest behind a busy main thread, Mac copy.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { WRITE_ATTEMPTS as CMP_ATTEMPTS } from '../complaints-sheet.js';
import { WRITE_ATTEMPTS as TIH_ATTEMPTS } from '../tih-sheet.js';

const src = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');

test('sheet column writes get 6 tries on "busy, retry" (Bank complaints + TIH)', () => {
  assert.equal(CMP_ATTEMPTS, 6); assert.equal(TIH_ATTEMPTS, 6);
  assert.match(src('complaints-sheet.js'), /writes \}, \{ timeoutMs: 150e3, attempts: WRITE_ATTEMPTS \}\)/);
  assert.match(src('tih-sheet.js'), /writes \}, \{ timeoutMs: 150e3, attempts: WRITE_ATTEMPTS \}\)/);
  const s = src('server.js');
  assert.match(s, /function bankCmpRun\(again\)/);
  assert.match(s, /\/busy\/i\.test\(String\(r\.error\)\) && !again && !bankCmpRetry/);
  assert.match(s, /setInterval\(\(\) => \{ bankCmpRun\(\); \}, 30 \* 60e3\)/);
});

test('a query Google calls invalid is remembered and never marked hot / warmed again', () => {
  const s = src('server.js');
  const mh = s.slice(s.indexOf('function markHot(url)'), s.indexOf('function markHot(url)') + 120);
  assert.match(mh, /if \(hotIsDead\(url\)\) return;/);
  const hf = s.slice(s.indexOf('function hotForget(urls)'), s.indexOf('async function hotWarm('));
  assert.match(hf, /hotMarkDead\(urls\);/);
  assert.match(s, /return !hotIsDead\(u\) && \(dailyKeyOfUrl\(u\) \|\| GVIZ_PRIORITY_URLS\.has\(u\)\)/);
  const hw = s.slice(s.indexOf('async function hotWarm('), s.indexOf('async function hotWarm(') + 1500);
  assert.match(hw, /if \(hotIsDead\(u\)\) \{ hotState\.skipped\+\+; continue; \}/);
  assert.match(s, /const HOT_DEAD_MS = 7 \* 24 \* 3600e3;/);
  assert.match(s, /\.slice\(0, 300\);\s*\n\s*db\.settings\.hotDead = /);
});

test('hot dead marks: keyed, capped and expiring (logic copied from server.js)', () => {
  const s = src('server.js');
  const start = s.indexOf('const HOT_DEAD_MS'), end = s.indexOf('function markHot(url)');
  const db = { settings: {} };
  const crypto = { createHash: (a) => { const h = (globalThis.__nodeCrypto).createHash(a); return h; } };
  return import('node:crypto').then((nc) => {
    globalThis.__nodeCrypto = nc.default;
    const fn = new Function('db', 'crypto', `${s.slice(start, end)}; return { hotIsDead, hotMarkDead, hotDeadMap };`);
    const h = fn(db, crypto);
    const u = 'https://docs.google.com/spreadsheets/d/x/gviz/tq?tq=select+M';
    assert.equal(h.hotIsDead(u), false);
    h.hotMarkDead(new Set([u]));
    assert.equal(h.hotIsDead(u), true);
    db.settings.hotDead[Object.keys(db.settings.hotDead)[0]] = Date.now() - 8 * 24 * 3600e3;
    assert.equal(h.hotIsDead(u), false, 'expires after 7 days');
    h.hotMarkDead(new Set(Array.from({ length: 400 }, (_, i) => `${u}&n=${i}`)));
    assert.ok(Object.keys(db.settings.hotDead).length <= 300);
  });
});

test('front door answers the app manifest and icons from its copy when the main thread is slow', () => {
  const f = src('front.js');
  assert.match(f, /\/\^\\\/api\\\/pwa\\\/\(manifest\|icon\\\/\\d\+\)\$\//);
  const blk = f.slice(f.indexOf('2b) 22 Dec'), f.indexOf('// 3) other static files'));
  assert.match(blk, /setTimeout\(\(\) => r\('slow'\), 1200\)/);
  assert.match(blk, /STATIC\.get\(key\)/);
});

test('Mac copy: no boot read cap and no wait for the saved answers', () => {
  const s = src('server.js');
  assert.match(s, /SITE_COPY \? Infinity : gvizBootLimitFor\(process\.uptime\(\)\)/);
  assert.match(s, /if \(SITE_COPY \|\| process\.env\.GVIZ_SNAP_WAIT === '0' \|\| !gvizSnapExpected/);
});
