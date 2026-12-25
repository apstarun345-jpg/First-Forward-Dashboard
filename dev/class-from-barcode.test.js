import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const src = fs.readFileSync(new URL('../gv.js', import.meta.url), 'utf8');
const a = src.indexOf('function fillClassFromBarcode('), b = src.indexOf('  /** GV Master (issuance log)');
const fill = new Function('classGroup', `${src.slice(a, b)}; return fillClassFromBarcode;`)((c) => (c === 'VC4' || c === 'VC20' ? c : 'VC5+'));
test('an empty class is taken from the neighbouring barcodes; unknown stays when nothing is near', () => {
  const R = (serial, cls) => ({ serial, cls });
  const rows = [R('608116-039-0001000', 'VC4'), R('608116-039-0001001', 'NA'), R('608116-039-0001002', 'VC20'), R('608116-039-0900000', 'VC12'), R('608116-039-0900003', 'NA'), R('608116-039-0500000', 'NA'), R('', 'NA'), R('608116-044-0000001', 'NA')];
  assert.equal(fill(rows), 2); assert.deepEqual(rows.map((r) => r.cls), ['VC4', 'VC4', 'VC20', 'VC12', 'VC12', 'NA', 'NA', 'NA']); assert.equal(rows[4].group, 'VC5+');
});
test('the dispatch card: no Other row, stock is not subtracted', () => { const m = fs.readFileSync(new URL('../masterSearch.js', import.meta.url), 'utf8'); assert.ok(!/needRow\('Other'/.test(m)); assert.ok(!m.includes('to send` : ')); assert.match(m, /Send \$\{U\.fmt\(tNeed\)\}/); });
