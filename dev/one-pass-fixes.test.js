// 20 Dec — one pass over the recurring freezes on the 512 MB / 0.1 CPU plan.
// 1. The entity watch (every 10 min) re-read and re-parsed 3 months of EIR counts each time: 8–10 s frozen server on Render.
//    The counts are now kept until the EIR sheet version or the day changes (max 1 h), and the GV Master month counts are
//    reused when Google sends back the same answer.
// 2. The 10-min EIR header check only runs again when EIR has new data (or after 6 h).
// 3. The sheet copy stops walking rows once a "limit" query without "order" has its answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEngine, buildColumn, parse } from '../sheet-mirror.js';

const srv = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const fnBody = (name) => {
  const i = srv.indexOf(`async function ${name}(`);
  assert.ok(i > 0, `${name} not found`);
  const j = srv.indexOf('\nasync function ', i + 10);
  const k = srv.indexOf('\nfunction ', i + 10);
  return srv.slice(i, Math.min(j > 0 ? j : Infinity, k > 0 ? k : Infinity));
};

test('EIR issuance counts are kept while the EIR version and the day are unchanged', () => {
  const body = fnBody('overlayDispatchEirIssuance');
  assert.match(body, /dailySig\(t\.key\)/, 'memo must be keyed on the EIR sheet version');
  assert.match(body, /const memoKey = eirSig \? `\$\{params\.toString\(\)\}\|\$\{gvId\}\|\$\{today\}\|\$\{eirSig\}` : ''/);
  assert.match(body, /dispatchEirMemo\.key === memoKey && Date\.now\(\) - dispatchEirMemo\.at < DISPATCH_EIR_MEMO_MS/);
  // on a memo hit no sheet read and no parse happen
  const hit = body.slice(body.indexOf('if (memoKey && dispatchEirMemo.key'), body.indexOf('} else {'));
  assert.doesNotMatch(hit, /fetchUpstream|parseGvizServer/);
  assert.match(body, /if \(memoKey\) Object\.assign\(dispatchEirMemo, \{ key: memoKey, at: Date\.now\(\), maps, basis \}\)/);
  assert.match(srv, /const DISPATCH_EIR_MEMO_MS = Math\.max\(60e3, Number\(process\.env\.DISPATCH_EIR_MEMO_MS\) \|\| 60 \* 60e3\);/);
});

test('GV Master month counts are reused when Google sends the same answer', () => {
  const body = fnBody('dispatchGvMasterMonths');
  assert.match(body, /createHash\('sha1'\)\.update\(String\(out\.body \|\| ''\)\)/);
  assert.match(body, /if \(memo && memo\.hash === bodyHash\) return memo\.map;/);
  assert.ok(body.indexOf('memo.hash === bodyHash') < body.indexOf('parseGvizServer(out.body)'), 'memo is checked before parsing');
  assert.match(body, /gvMonthsMemo\.size > 6/);
});

test('the 10-min EIR header check skips when EIR has no new data', () => {
  const body = fnBody('eirAutoDetect');
  assert.match(body, /opts && opts\.loop && eirAuto\.ok && sig && eirAuto\.sig === sig && Date\.now\(\) - eirAuto\.at < 6 \* 3600e3/);
  assert.match(body, /eirAuto\.sig = sig;/);
  assert.match(srv, /setInterval\(\(\) => \{ eirAutoDetect\(\{ auto: true, loop: true \}\)/);
  assert.match(srv, /setTimeout\(\(\) => \{ eirAutoDetect\(\{ auto: true \}\)/, 'boot check still always runs');
});

function table(n) {
  const a = [], b = [];
  for (let i = 0; i < n; i++) { a.push(`T${i}`); b.push(String(i % 10)); }
  return { n, cols: { 0: buildColumn(a, 'string', 'Tag'), 1: buildColumn(b, 'number', 'Qty') } };
}

test('sheet copy: limit without order gives the same answer as a full walk', () => {
  const t = table(5000), eng = createEngine(t);
  const ids = (out) => out.rows.map((r) => r.c[0].v);
  assert.deepEqual(ids(eng.run(parse('select A, B limit 3'))), ['T0', 'T1', 'T2']);
  assert.deepEqual(ids(eng.run(parse('select A where B = 7 limit 4 offset 2'))), ['T27', 'T37', 'T47', 'T57']);
  assert.deepEqual(ids(eng.run(parse('select A where B = 9 limit 2'))), ['T9', 'T19']);
  assert.equal(eng.run(parse('select A where B = 3 limit 10000')).rows.length, 500, 'limit larger than matches returns all matches');
  // with order the whole copy is still sorted first
  assert.deepEqual(ids(eng.run(parse('select A, B order by B desc limit 2'))), ['T9', 'T19']);
});

test('sheet copy: a limit query stops walking rows once it has its answer', () => {
  const t = table(50000);
  let reads = 0;
  const col = t.cols[1], orig = col.codes;
  // count how many rows the where clause looks at
  t.cols[1] = new Proxy(col, { get(o, k) { if (k === 'codes') { return new Proxy(orig, { get(a, i) { if (typeof i === 'string' && /^\d+$/.test(i)) reads++; return Reflect.get(a, i); } }); } return Reflect.get(o, k); } });
  const eng = createEngine(t);
  const out = eng.run(parse('select A where B = 1 limit 5'));
  assert.equal(out.rows.length, 5);
  assert.ok(reads < 1000, `looked at ${reads} rows for 5 answers`);
});
