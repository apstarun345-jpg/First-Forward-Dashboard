/* 16 Dec — EIR / StockDataa instant copies are saved to the Sheet storage and put back after a restart (same sheet version only). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSheetMirror } from '../sheet-mirror.js';
import { packCopy, unpackCopy } from '../mirror-snapshot.js';

const ROWS = [['AB12', 'Delhi', '5'], ['CD34', 'Pune', ''], ['EF56', 'Delhi', '7'], ['', '', '']];
function mirror(sig) {
  let version = sig;
  const m = createSheetMirror({
    name: 'EIR',
    target: () => ({ id: 'sheetX', tab: 'EIR' }),
    sig: () => version,
    wantedCols: () => ['A', 'B', 'C'],
    probe: async () => ({ cols: [{ id: 'A', label: 'tag', type: 'string' }, { id: 'B', label: 'city', type: 'string' }, { id: 'C', label: 'qty', type: 'number' }], parsedNumHeaders: 1 }),
    readCols: async (letters) => ROWS.map((r) => letters.map((L) => r['ABC'.indexOf(L)])),
    log: () => {}
  });
  return { m, setSig: (v) => { version = v; } };
}
const url = (tq) => `https://docs.google.com/spreadsheets/d/sheetX/gviz/tq?sheet=EIR&tq=${encodeURIComponent(tq)}`;
const answerOf = (m, tq) => { const r = m.rescue(url(tq)); return r && r.body.replace(/"sig":"m\d+"/, ''); };

test('a saved copy comes back after a restart and answers the same', async () => {
  const a = mirror('v1');
  assert.equal(await a.m.build('test'), true);
  const before = answerOf(a.m, "select B, sum(C) where B = 'Delhi' group by B");
  const p = await packCopy(a.m.snapshot());
  assert.equal(p.ok, true);
  const saved = JSON.parse(JSON.stringify(p.obj));   // through JSON, like the Sheet storage

  const b = mirror('v1');   // the "restarted" server
  assert.equal(b.m.current(), false);
  assert.equal(b.m.restore(await unpackCopy(saved), 'test'), true);
  assert.equal(b.m.current(), true);
  assert.equal(b.m.status().rows, 3);
  assert.equal(answerOf(b.m, "select B, sum(C) where B = 'Delhi' group by B"), before);
  assert.equal(answerOf(b.m, 'select A, C'), answerOf(a.m, 'select A, C'));
});

test('a saved copy of an older sheet version is never put back', async () => {
  const a = mirror('v1'); await a.m.build('test');
  const saved = (await packCopy(a.m.snapshot())).obj;
  const b = mirror('v2');
  assert.equal(b.m.restore(await unpackCopy(saved), 'test'), false);
  assert.equal(b.m.current(), false);
  const c = mirror('');   // version not known yet → wait, don't guess
  assert.equal(c.m.restore(await unpackCopy(saved), 'test'), false);
});

test('no snapshot from a copy that no longer matches the sheet', async () => {
  const a = mirror('v1'); await a.m.build('test');
  assert.ok(a.m.snapshot());
  a.setSig('v2');
  assert.equal(a.m.snapshot(), null);
});

test('columns with more than 65,536 values keep 4-byte codes', async () => {
  const n = 70000, dict = [null], codes = new Uint32Array(n);
  for (let i = 0; i < n; i++) { dict.push(`T${i}`); codes[i] = i + 1; }
  const p = await packCopy({ n, headers: 1, sig: 's', at: 1, cols: { 0: { type: 'string', label: 'tag', dict, codes } } });
  assert.equal(p.ok, true); assert.equal(p.obj.cols[0].w, 4);
  const back = await unpackCopy(JSON.parse(JSON.stringify(p.obj)));
  assert.equal(back.cols[0].codes[69999], 70000);
  assert.equal(back.cols[0].dict[70000], 'T69999');
});

test('a broken or too-large saved copy is refused', async () => {
  const a = mirror('v1'); await a.m.build('test');
  const ok = (await packCopy(a.m.snapshot())).obj;
  await assert.rejects(unpackCopy({ ...ok, n: 99 }), /does not match/);
  await assert.rejects(unpackCopy({ ...ok, v: 0 }), /not a saved copy/);
  const tooBig = await packCopy(a.m.snapshot(), { maxBytes: 10 });
  assert.equal(tooBig.ok, false); assert.match(tooBig.why, /too large/);
  const stopped = await packCopy(a.m.snapshot(), { goOn: () => false });
  assert.equal(stopped.ok, false); assert.match(stopped.why, /memory high/);
});

test('server saves after a copy is built and puts it back before building again', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /import \{ packCopy, unpackCopy \} from '\.\/mirror-snapshot\.js';/);
  assert.match(src, /'mirror-snapshot\.js'/);   // not served to browsers
  assert.match(src, /if \(m\.current\(\)\) \{ await ffCopySave\(label\)/);
  assert.match(src, /if \(await ffCopyRestore\(label\)\.catch\(\(\) => false\)\) \{ ffMirrorFail\.delete\(label\); continue; \}/);
  assert.match(src, /if \(ok\) \{ ffMirrorFail\.delete\(label\); await ffCopySave\(label\)/);
  // 16 Dec — same version, or (EIR only) the other reading of the same version (daily-sig.js); anything else is not put back
  assert.match(src, /const sameVer = r\.obj\.sig === sig \|\| \(label === 'EIR' && eirSigSame\(r\.obj\.sig, sig\)\);\s*if \(!sameVer\)/);
  assert.match(src, /const FF_COPY_SNAP_RSS_MB = 360;/);
});

test('while a copy is being built, at most 2 big Google reads run at a time', () => {
  const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(src, /ffCopyBuildingNow \? Math\.min\(2, GVIZ_CONCURRENCY\) : GVIZ_CONCURRENCY/);
  assert.match(src, /ffCopyBuildingNow = true;\n      let ok = false;\n      try \{ ok = await m\.build\(reason\); \} finally \{ ffCopyBuildingNow = false; \}/);
});
