// 20 Dec — the four slow spots left on the 512 MB / 0.1 CPU plan:
// 1. big copy answers (EIR daily, GV stock groups) froze the whole server ~10 s: now worked out in short slices, one at a time
// 2. the EIR day cache unzipped / zipped every day in one go after each start and each new EIR data: now in slices
// 3. the 10-minute check's EIR read goes through the sliced path
// 4. the nightly agent list read one ~22 MB answer whole and never fit: now such an answer is read in pages
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEngine, buildColumn, parse, withLocalGate } from '../sheet-mirror.js';
import { createGvTagApi } from '../gv-tag-api.js';
import { readPaged, pageable, canShrink, leanParseGviz } from '../tag-snapshot-builder.js';

const srv = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');

function bigTable(n) {
  const a = [], b = [], c = [], d = [];
  for (let i = 0; i < n; i++) { a.push(`Agent${i % 3000}`); b.push(['VC4', 'VC5', 'VC7'][i % 3]); c.push(`2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`); d.push(`T${i}`); }
  return { n, cols: { 0: buildColumn(a, 'string', 'A'), 1: buildColumn(b, 'string', 'B'), 2: buildColumn(c, 'date', 'C'), 3: buildColumn(d, 'string', 'D') } };
}

test('copy engine: the sliced answer is the same as the one-go answer and never holds the server long', async () => {
  const eng = createEngine(bigTable(200000));
  for (const q of ['select C, B, A, count(D) where C is not null group by C, B, A order by C', 'select A, D where B = "VC5"', 'select A limit 5']) {
    const want = eng.run(parse(q), { text: true });
    let longest = 0, last = Date.now();
    const iv = setInterval(() => { const now = Date.now(); longest = Math.max(longest, now - last); last = now; }, 2);
    const got = await eng.runAsync(parse(q), { text: true });
    clearInterval(iv);
    assert.deepEqual(got, want, q);
    assert.ok(longest < 400, `${q}: held the server ${longest} ms`);
  }
});

test('GV stock table: the sliced answer is the same as the one-go answer', async () => {
  const api = createGvTagApi({});
  const n = 30000, cols = Array.from({ length: 8 }, () => []);
  for (let i = 0; i < n; i++) {
    cols[0].push(['VC4', 'VC5', 'VC12'][i % 3]); cols[1].push(`34161FA82032${i}`); cols[2].push(i % 17 ? `608${i}` : '');
    cols[3].push(i % 4 ? 'ASSIGNED' : 'UNASSIGNED'); cols[4].push(`AG${i % 40}`); cols[5].push(`Name ${i % 40}`);
    cols[6].push(`TL${i % 6}`); cols[7].push(`TL Name ${i % 6}`);
  }
  api._state.store = { n, cols, hash: 'abc', at: Date.now(), ms: 1, day: '2026-12-20' };
  for (const q of ['select E, count(B) group by E', 'select A, D, count(B) group by A, D', 'select B, C where E = "AG3"', 'select A,B limit 100 offset 20']) {
    assert.deepEqual(await api._runAsync(api._parse(q), { text: true }), api._run(api._parse(q), { text: true }), q);
  }
});

test('sliced local answers run one at a time', async () => {
  let inside = 0, most = 0;
  const job = () => withLocalGate(async () => { inside++; most = Math.max(most, inside); await new Promise((r) => setTimeout(r, 5)); inside--; return 1; });
  const out = await Promise.all([job(), job(), job(), job()]);
  assert.deepEqual(out, [1, 1, 1, 1]);
  assert.equal(most, 1);
});

test('server: copy and GV stock answers use the sliced path', () => {
  assert.match(srv, /await m\.answerAsync\(url\)/);
  assert.match(srv, /await gvTagApi\.answerAsync\(url\)/);
});

test('EIR day cache: rows sorted into days in slices, days zipped off the main thread, cold day files read one per turn', () => {
  const i = srv.indexOf('async function eirRawFetchSpan('), body = srv.slice(i, srv.indexOf('\nasync function eirRawRows(', i));
  assert.match(body, /if \(i && i % 5000 === 0\) await new Promise/);
  assert.match(body, /await gzipAsync\(Buffer\.from\(JSON\.stringify\(ent\)\)\)/);
  assert.doesNotMatch(body, /gzipSync/);
  assert.match(srv, /const cold = !EIR_RAW_META\.has\(d\); if \(eirRawHas\(d, cfg\)\) out\.set\(d, null\); else missing\.push\(d\); if \(cold\) await new Promise/);
});

const gviz = (rows) => `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ version: '0.6', reqId: '0', status: 'ok', sig: '1', table: { cols: [{ id: 'A', label: 'Agent', type: 'string' }, { id: 'B', label: 'n', type: 'number' }], rows: rows.map((r) => ({ c: [{ v: r[0] }, { v: r[1] }] })), parsedNumHeaders: 1 } })});`;
const appParse = (t) => { throw new Error(`app parser: ${String(t).slice(0, 40)}`); };

test('agent list: an answer too big to read whole is read in pages, same rows in the same order', async () => {
  const all = Array.from({ length: 23456 }, (_, i) => [`AG${i % 500}`, i]);
  const asked = [];
  const readSheet = async (p) => {
    const tq = p.get('tq'); asked.push(tq);
    const m = / limit (\d+)(?: offset (\d+))?$/.exec(tq);
    if (!m) throw new Error('page: 66 MB answer');
    const lim = Number(m[1]), off = Number(m[2] || 0);
    return gviz(all.slice(off, off + lim));
  };
  const params = new URLSearchParams({ id: 'x', sheet: 'GV Master', tq: 'select A, count(B) group by A' });
  const t = await readPaged(params, readSheet, appParse, 5000);
  assert.equal(t.rows.length, all.length);
  assert.deepEqual(t.rows.map((r) => [r[0].v, r[1].v]), all);
  assert.equal(asked[0], 'select A, count(B) group by A');
  assert.equal(asked[1], 'select A, count(B) group by A limit 5000');
  assert.equal(asked[2], 'select A, count(B) group by A limit 5000 offset 5000');
  assert.equal(asked.length, 1 + 5);
  assert.deepEqual(t.cols, leanParseGviz(gviz([]), appParse).cols);
});

test('agent list: the whole tab (no query) pages as limit/offset and shrinks a page that is still too big', async () => {
  const all = Array.from({ length: 9000 }, (_, i) => [`AG${i}`, i]);
  const asked = [];
  const readSheet = async (p) => {
    const tq = p.get('tq'); asked.push(tq);
    const m = /^limit (\d+)(?: offset (\d+))?$/.exec(tq);
    if (!m) throw new Error('page: whole tab');
    const lim = Number(m[1]), off = Number(m[2] || 0);
    if (lim > 3000) throw new Error('page: page too big');
    return gviz(all.slice(off, off + lim));
  };
  const t = await readPaged(new URLSearchParams({ id: 'x', sheet: 'GV Master' }), readSheet, appParse, 12000);
  assert.deepEqual(t.rows.map((r) => [r[0].v, r[1].v]), all);
  assert.equal(asked[0], null, 'first the whole tab, as before');
  assert.deepEqual(asked.slice(1, 4), ['limit 12000', 'limit 6000', 'limit 3000']);
  assert.equal(asked.at(-1), 'limit 3000 offset 9000');
});

test('agent list: a small answer comes whole, and other errors are not turned into pages', async () => {
  const params = new URLSearchParams({ tq: 'select A, B' });
  const t = await readPaged(params, async () => gviz([['a', 1], ['b', 2]]), appParse);
  assert.equal(t.rows.length, 2);
  await assert.rejects(readPaged(params, async () => { throw new Error('Sheet read failed'); }, appParse), /Sheet read failed/);
  await assert.rejects(readPaged(new URLSearchParams({ tq: 'select A limit 10' }), async () => { throw new Error('page: 70 MB'); }, appParse), /page:/);
});

test('agent list: which queries can be read in pages', () => {
  assert.equal(pageable('select A, count(B) group by A order by A'), true);
  assert.equal(pageable('select A where B contains "limit"'), true);
  assert.equal(pageable(''), true, 'the whole tab pages as "limit … offset …"');
  for (const q of ['select A limit 5', 'select A offset 3', 'select A label A "x"', "select A format A 'x'", 'select A pivot B']) assert.equal(pageable(q), false, q);
  assert.equal(canShrink('limit 15000 offset 30000'), true);
  assert.equal(canShrink('select A group by A limit 15000'), true);
  assert.equal(canShrink('select A limit 2000'), false);
  assert.equal(canShrink('select A limit 60000 label A "x"'), false);
});

test('server: big agent list answers are sent back as "page:" instead of stopping the sync', () => {
  assert.match(srv, /if \(need > 20 && tagSyncPageable\(params\.get\('tq'\)\)\) throw new Error\(`page: \$\{need\} MB answer`\);/);
  assert.match(srv, /reply = \{ type: 'body', id: m\.id, error: `page: \$\{need\} MB answer` \}/);
});
