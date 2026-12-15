// The barcode detail loader (insights.js querySelectedRows) asked Tag Assignment for column M after the sheet lost it,
// and Google answered "Invalid query: NO_COLUMN: M" — so the whole Tag Assignment side came back empty.
// The loader now drops a column the sheet does not have, retries, and keeps every row in the caller's column order.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'insights.js'), 'utf8');
const start = src.indexOf('  async function querySelectedRows(');
const end = src.indexOf('  async function loadDetails(');
assert.ok(start > 0 && end > start, 'querySelectedRows found');
const fnSrc = src.slice(start, end);

function loader(sheetCols, rowsFor) {
  const calls = [];
  const D = {
    async query(sheet, tq) {
      calls.push(tq);
      const cols = tq.match(/^select (.+?) where/)[1].split(', ');
      const bad = cols.find((c) => !sheetCols.includes(c));
      if (bad) throw new Error('Invalid query: NO_COLUMN: ' + bad);
      const offset = Number((tq.match(/offset (\d+)/) || [0, 0])[1]);
      return { rows: rowsFor(cols, offset) };
    }
  };
  const ctx = vm.createContext({ D, console: { warn() {} } });
  vm.runInContext(fnSrc + '\nthis.querySelectedRows = querySelectedRows;', ctx);
  return { q: ctx.querySelectedRows, calls };
}

test('a column the sheet no longer has is dropped; rows keep the caller positions with a blank there', async () => {
  const sheetCols = ['A', 'B', 'C', 'E', 'F', 'G', 'H', 'L'];
  const { q, calls } = loader(sheetCols, (cols, offset) => offset ? [] : [cols.map((c) => c + '1'), cols.map((c) => c + '2')]);
  const out = await q('Tag Assignment', ['C', 'B', 'E', 'F', 'G', 'H', 'A', 'L', 'M'], 'B is not null or C is not null', false);
  assert.deepEqual([...out.missing], ['M']);
  assert.equal(out.rows.length, 2);
  assert.deepEqual([...out.rows[0]], ['C1', 'B1', 'E1', 'F1', 'G1', 'H1', 'A1', 'L1', null]);
  assert.equal(calls.length, 2, 'one failed try, one good read');
  assert.doesNotMatch(calls[1], /\bM\b/);
});

test('a missing column in the where condition is still an error', async () => {
  const { q } = loader(['A', 'C'], () => []);
  await assert.rejects(q('Tag Assignment', ['B', 'C'], 'B is not null or C is not null', false), /NO_COLUMN: B/);
});

test('other errors are not swallowed, and a full sheet is read without retries', async () => {
  const { q, calls } = loader(['A', 'B'], (cols, offset) => (offset < 20000 ? Array.from({ length: 10000 }, () => cols.map(() => 'x')) : [['x', 'x']]));
  const out = await q('StockDataa', ['A', 'B'], 'A', false);
  assert.deepEqual([...out.missing], []);
  assert.equal(out.rows.length, 20001);
  assert.equal(calls.length, 3);
  const bad = vm.createContext({ D: { query: async () => { throw new Error('HTTP 500'); } }, console });
  vm.runInContext(fnSrc + '\nthis.q = querySelectedRows;', bad);
  await assert.rejects(bad.q('EIR', ['A'], 'A', false), /HTTP 500/);
});
