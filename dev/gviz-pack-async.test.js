// 19 Dec — big Google answers are gzipped off the main thread (Tag Request froze the site for 12 s while 2–3 full tabs packed).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gvizShapeOf } from '../gviz-gate.js';
const server = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('a fresh Google answer is cached through the async pack, not gzipSync on the request path', () => {
  assert.match(server, /const GVIZ_PACK_ASYNC_MIN = 512 \* 1024;/);
  assert.match(server, /static async packAsync\(entry\) \{[\s\S]{0,400}await gzipAsync\(raw, \{ level: 6 \}\)/);
  assert.match(server, /sendCached\(req, res, await rememberAsync\(url, body, status\), 'MISS'\)/);
  assert.match(server, /return \{ entry: await rememberAsync\(url, body, status\) \}/);
  assert.match(server, /typeof cache\.setAsync === 'function' \? cache\.setAsync\(url, e\)/);
});

test('a newer cache write wins over a late async pack of the same key', () => {
  assert.match(server, /if \(this\.pending\.get\(key\) !== token\) return this\.get\(key\) \|\| packed;/);
  assert.match(server, /if \(this\.pending && this\.pending\.has\(key\) && !\(entry && entry\.gz\)\) this\.pending\.delete\(key\);/);
});

test('the read-size check samples the start of a big answer instead of scanning all of it', () => {
  const cols = Array.from({ length: 24 }, (_, j) => ({ id: `C${j}`, label: '', type: 'string' }));
  const rows = Array.from({ length: 40000 }, (_, i) => ({ c: cols.map((_, j) => ({ v: `v${(i * 31 + j) % 9973}` })) }));
  const body = `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ status: 'ok', table: { cols, rows } })});`;
  body.indexOf('zzz');
  const t = process.hrtime.bigint();
  const sh = gvizShapeOf(body);
  const ms = Number(process.hrtime.bigint() - t) / 1e6;
  assert.equal(sh.cols, 24);
  assert.ok(Math.abs(sh.rows - 40000) / 40000 < 0.03, `rows ~40000 (got ${sh.rows})`);
  assert.ok(Math.abs(sh.bpc - body.length / (40000 * 24)) / sh.bpc < 0.05);
  assert.ok(ms < 15, `took ${ms} ms`);
});

// 19 Dec — big JSON / text answers (EIR raw rows 5–15 MB) were brotli-compressed on the main thread.
test('sendJson and sendMaybeCompressed compress big bodies in the thread pool', () => {
  assert.match(server, /const SEND_ASYNC_MIN = 256 \* 1024;/);
  assert.match(server, /body\.length >= SEND_ASYNC_MIN[\s\S]{0,300}return compressAsync\(Buffer\.from\(body\), encoding, 4\)/);
  assert.match(server, /buf\.length >= SEND_ASYNC_MIN && !\(memo && memo\[encoding\] !== undefined\)\) \{[\s\S]{0,200}return compressAsync\(buf, encoding, quality\)/);
  assert.match(server, /^function compressAsync\(buf, encoding, quality\) \{/m);
});
