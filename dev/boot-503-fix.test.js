// 20 Dec — after each start /api/gv-agent-commission and /api/agent-aliases waited over 45 s for their first build and the
// 504 guard sent a 503; the freshness check lost its import times when one IMPORT_LOG read took over 12 s.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const srv = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');

test('raceSlowStart gives the answer when ready, SLOW_START after the wait, and leaves the job running', async () => {
  const i = srv.indexOf('const SLOW_START = Symbol'), j = srv.indexOf('\n}\n', srv.indexOf('function raceSlowStart', i)) + 2;
  const code = srv.slice(i, j);
  const { SLOW_START, raceSlowStart } = new Function('process', `${code}; return { SLOW_START, raceSlowStart };`)({ env: {} });
  assert.equal(await raceSlowStart(Promise.resolve(5), 50), 5);
  let done = false;
  const slow = new Promise((r) => setTimeout(() => { done = true; r(7); }, 120));
  assert.equal(await raceSlowStart(slow, 30), SLOW_START);
  assert.equal(await slow, 7); assert.ok(done);
  await assert.rejects(raceSlowStart(Promise.reject(new Error('boom')), 50), /boom/);
  const late = new Promise((_, no) => setTimeout(() => no(new Error('late')), 60));
  assert.equal(await raceSlowStart(late, 10), SLOW_START);   // a late failure after the wait is handled (no unhandled rejection)
  await new Promise((r) => setTimeout(r, 80));
});

test('GV commission and agent aliases answer 503 "loading" within the wait instead of hanging to the 504 guard', () => {
  assert.match(srv, /const out = await raceSlowStart\(job\);\n\s*if \(out === SLOW_START\) return sendJson\(res, 503, \{ ok: false, pending: true/);
  assert.match(srv, /rows = await raceSlowStart\(loadRegistryFull\(fresh\)\)/);
  assert.match(srv, /if \(rows === SLOW_START\) return sendJson\(res, 503, \{ ok: false, pending: true/);
  // the app's api() retries a 503 on GET by itself
  assert.match(fs.readFileSync(new URL('../auth.js', import.meta.url), 'utf8'), /const transient = st === 502 \|\| st === 503 \|\| st === 504/);
});

test('Sheet4 list: a copy under 6 h old answers at once while it refreshes behind', () => {
  assert.match(srv, /const stale = !fresh && regFullState\.rows && regFullState\.key === key && Date\.now\(\) - regFullState\.at < 6 \* 3600e3 \? regFullState\.rows : null;/);
  assert.match(srv, /return stale \|\| regFullState\.promise;/);
});

test('IMPORT_LOG: one more try with 25 s, then the last good read (max 6 h)', () => {
  assert.match(srv, /async function gvizQuick\(params, sheet, timeoutMs = 12000\)/);
  assert.match(srv, /r = await gvizQuick\(q\(\), 'IMPORT_LOG', 25000\)/);
  assert.match(srv, /const last = importLogLast\.get\(src\); if \(last && Date\.now\(\) - last\.at < 6 \* 3600e3\) r = \{ rows: last\.rows, stale: true \}; else throw e2;/);
  assert.match(srv, /if \(!r\.stale\) importLogLast\.set\(src, \{ at: Date\.now\(\), rows: r\.rows \|\| \[\] \}\);/);
});

test('21 Dec — GV commission: a big answer is unpacked in slices (same table), and the same answer is not unpacked again', async () => {
  const { scanRows } = await import('../tag-snapshot-builder.js');
  const grab = (start) => { const i = srv.indexOf(start); return srv.slice(i, srv.indexOf('\n}\n', i) + 2); };
  const code = grab('function parseGvizServer(text)') + grab('async function parseGvizServerSliced(text)');
  const { parseGvizServer, parseGvizServerSliced } = new Function('scanRows', `${code}; return { parseGvizServer, parseGvizServerSliced };`)(scanRows);
  const rows = Array.from({ length: 40000 }, (_, i) => ({ c: [{ v: `AG${i}` }, { v: i % 7 ? 12.5 : null }, null, { v: 'Date(2026,11,1)', f: '1 Dec "x" \\ y' }] }));
  const text = `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ version: '0.6', status: 'ok', table: { cols: [{ id: 'A' }, { id: 'M' }, { id: 'B' }, { id: 'P' }], rows, parsedNumHeaders: 1 } })});`;
  assert.ok(text.length > 2e6);
  assert.deepEqual(await parseGvizServerSliced(text), parseGvizServer(text));
  const small = text.replace(JSON.stringify(rows), JSON.stringify(rows.slice(0, 3)));
  assert.deepEqual(await parseGvizServerSliced(small), parseGvizServer(small));
  const b = grab('async function buildGvAgentCommission(cfg, id)');
  assert.match(b, /if \(gvcBuildMemo\.key === memoKey && gvcBuildMemo\.hash === hash && gvcBuildMemo\.result\) return gvcBuildMemo\.result;/);
  assert.match(b, /const t = await parseGvizServerSliced\(String\(out\.body \|\| ''\)\);/);
  assert.match(b, /if \(\+\+nRow % 5000 === 0\) await new Promise/);
});

test('21 Dec — tag data backup: unpacked once per backup, zipped off the main thread, shown in the logs', () => {
  const get = srv.slice(srv.indexOf('function tagBackupGet()'), srv.indexOf('\n}\n', srv.indexOf('function tagBackupGet()')));
  assert.match(get, /if \(tagBackupUnpacked\.gz !== bk\.gz\) \{ tagBackupUnpacked\.text = zlib\.gunzipSync/);
  assert.match(get, /const o = JSON\.parse\(tagBackupUnpacked\.text\);/);   // a fresh copy for each caller
  const save = srv.slice(srv.indexOf('async function tagBackupSave()'), srv.indexOf('\nfunction tagBackupSchedule('));
  assert.match(save, /const gz = \(await gzipAsync\(Buffer\.from\(payload, 'utf8'\)\)\)\.toString\('base64'\);/);
  assert.doesNotMatch(save, /zlib\.gzipSync/);
  assert.match(srv, /tagBackupSave = bgWrap\('tagBackupSave', tagBackupSave\);/);
});
