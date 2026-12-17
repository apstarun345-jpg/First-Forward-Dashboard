// 17 Dec — local answers are written straight to text (no row objects). These tests prove the bytes are exactly what the
// old way (build row objects, then JSON.stringify the whole reply) produced, for the EIR / StockDataa copies and Tag Assignment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, buildColumn, parse, gvizBodyText, rowsJsonOf } from '../sheet-mirror.js';
import { createGvTagApi } from '../gv-tag-api.js';

const oldBody = (sig, table) => `/*O_o*/\ngoogle.visualization.Query.setResponse(${JSON.stringify({ version: '0.6', reqId: '0', status: 'ok', sig, table })});`;

function sampleTable(n) {
  const a = [], b = [], c = [], d = [];
  for (let i = 0; i < n; i++) {
    a.push(i % 7 === 0 ? '' : `Agent "${i % 13}" \\ é ${i % 5}`);
    b.push(i % 11 === 0 ? '' : String((i * 37) % 1000));
    c.push(i % 9 === 0 ? 'bad' : `2026-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`);
    d.push(i % 3 ? 'Active' : 'Blocked\nline');
  }
  return { n, cols: { 0: buildColumn(a, 'string', 'Name'), 1: buildColumn(b, 'number', 'Qty'), 2: buildColumn(c, 'date', 'Day'), 3: buildColumn(d, 'string', 'Status') } };
}

test('rowsJsonOf joins blocks exactly like JSON.stringify of the row list', () => {
  for (const n of [0, 1, 1999, 2000, 2001, 4500]) {
    const cells = (i) => [i % 4 ? { v: i } : null, { v: `x${i}` }, i % 5 ? {} : { v: undefined }];
    const want = JSON.stringify(Array.from({ length: n }, (_, i) => ({ c: cells(i) }))).slice(1, -1);
    assert.equal(rowsJsonOf(n, cells), want, `n=${n}`);
  }
});

test('copy engine: text answers are byte-identical to the old object answers', () => {
  const eng = createEngine(sampleTable(6100));
  const qs = [
    'select *', 'select A,B,C,D limit 3000 offset 100', 'select A,B where B > 500', 'select D, count(A) group by D',
    'select C, sum(B) group by C order by C desc', 'select A where A contains "1" order by A limit 50', 'select year(C), count(B) group by year(C)',
    'select A,D where D = "Active" and B < 100 order by B desc'
  ];
  let checked = 0;
  for (const q of qs) {
    let objs; try { objs = eng.run(parse(q)); } catch { continue; }
    const txt = eng.run(parse(q), { text: true });
    assert.equal(typeof txt.rowsJson, 'string', q);
    assert.equal(gvizBodyText('m123', txt), oldBody('m123', objs), q);
    checked++;
  }
  assert.ok(checked >= 6, `only ${checked} queries ran`);
});

test('Tag Assignment: text answers are byte-identical to the old object answers', () => {
  const api = createGvTagApi({});
  const n = 5000, cols = Array.from({ length: 8 }, () => []);
  for (let i = 0; i < n; i++) {
    cols[0].push(['VC4', 'VC5', 'VC12'][i % 3]); cols[1].push(`34161FA82032${i}`); cols[2].push(i % 17 ? `608${i}` : '');
    cols[3].push(i % 4 ? 'ASSIGNED' : 'UNASSIGNED'); cols[4].push(`AG${i % 40}`); cols[5].push(`Name "${i % 40}"`);
    cols[6].push(`TL${i % 6}`); cols[7].push(`TL Name ${i % 6}`);
  }
  api._state.store = { n, cols, hash: 'abc123', at: Date.now(), ms: 1, day: '2026-12-17' };
  const qs = ['select A,B,C,D,E,F,G,H', 'select B,C where E = "AG3"', 'select E, count(B) group by E', 'select G, D, count(B) group by G, D', 'select A,B limit 100 offset 20'];
  let checked = 0;
  for (const q of qs) {
    let objs; try { objs = api._run(api._parse(q)); } catch { continue; }
    const txt = api._run(api._parse(q), { text: true });
    assert.equal(gvizBodyText('abc123', txt), oldBody('abc123', objs), q);
    checked++;
  }
  assert.ok(checked >= 3, `only ${checked} queries ran`);
});
