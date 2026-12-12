import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { readFileSync } from 'node:fs';
import { cacheEntryLine, cacheEntryFromLine } from '../gviz-cache-disk.js';

const NOW = Date.UTC(2026, 11, 12, 16, 0);
const raw = `google.visualization.Query.setResponse(${JSON.stringify({ rows: Array.from({ length: 2000 }, (_, i) => ({ c: [{ v: `agent ${i}` }, { v: i }] })) })});`;

function packed() {
  const e = { at: NOW - 60e3, status: 200, ver: 'v1', etag: 'W/"x"', rawLen: raw.length, gz: zlib.gzipSync(raw) };
  let reads = 0;
  Object.defineProperty(e, 'body', { get() { reads++; return zlib.gunzipSync(e.gz).toString('utf8'); } });
  return { e, reads: () => reads };
}

test('saving a packed entry never unzips it (the body getter is not called) and the line is small', () => {
  const { e, reads } = packed();
  const line = cacheEntryLine('u1', e, NOW, 26 * 3600e3);
  assert.equal(reads(), 0, 'body getter must not run during save');
  assert.ok(line.endsWith('\n'));
  assert.ok(line.length < raw.length / 2, `line ${line.length} should be far smaller than the raw answer ${raw.length}`);
});

test('a saved packed entry loads back as the same gzip bytes and unzips to the same answer', () => {
  const { e } = packed();
  const r = cacheEntryFromLine(cacheEntryLine('u1', e, NOW, Infinity).trim(), NOW, Infinity);
  assert.equal(r.url, 'u1');
  assert.ok(r.gz && Buffer.isBuffer(r.gz.gz));
  assert.deepEqual(r.gz.gz, e.gz);
  assert.equal(zlib.gunzipSync(r.gz.gz).toString('utf8'), raw);
  assert.equal(r.gz.etag, 'W/"x"');
  assert.equal(r.gz.rawLen, raw.length);
});

test('small plain entries, old-format lines, bad status, too old and broken lines', () => {
  const plain = { at: NOW - 1000, status: 200, ver: '', body: 'small' };
  const r = cacheEntryFromLine(cacheEntryLine('p', plain, NOW, Infinity), NOW, Infinity);
  assert.deepEqual(r, { url: 'p', plain: { at: NOW - 1000, body: 'small', status: 200, ver: '' } });
  // old file format ({ b }) still loads
  assert.equal(cacheEntryFromLine(JSON.stringify({ u: 'o', at: NOW, s: 200, v: '', b: 'old' }), NOW, Infinity).plain.body, 'old');
  assert.equal(cacheEntryLine('x', { ...plain, status: 500 }, NOW, Infinity), '');
  assert.equal(cacheEntryLine('x', { ...plain, at: NOW - 27 * 3600e3 }, NOW, 26 * 3600e3), '');
  assert.equal(cacheEntryFromLine(JSON.stringify({ u: 'o', at: NOW - 27 * 3600e3, b: 'x' }), NOW, 26 * 3600e3), null);
  assert.equal(cacheEntryFromLine('{broken', NOW, Infinity), null);
  assert.equal(cacheEntryFromLine('', NOW, Infinity), null);
});

test('server.js disk save goes through cacheEntryLine and no longer reads e.body', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const start = src.indexOf('async function cacheSaveDisk()');
  const body = src.slice(start, src.indexOf('async function cacheLoadDisk()', start));
  assert.ok(body.includes('cacheEntryLine('));
  assert.ok(!/\be\.body\b/.test(body.replace(/\/\/.*$/gm, '')), 'cacheSaveDisk must not touch e.body');
});
