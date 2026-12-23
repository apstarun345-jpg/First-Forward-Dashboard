import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const window = { FF: { util: { colLetter: (i) => String.fromCharCode(65 + i), downloadBlob() {} } } };
const src = readFileSync(new URL('../xlsx.js', import.meta.url), 'utf8'); new Function('window', src)(window);
test('ageing headers go from green to red, no purple in any download', async () => {
  const s = { name: 'x', header: ['Agent', 'VC4', 'Total', 'Age · 0–1 month', 'Age · 1–3 months', 'Age · 3–5 months', 'Age · 5–6 months', 'Age · 6 months +', 'Age · No date', 'Age · 6 months + %'], rows: [['A', 5, 5, 0, 1, 1, 1, 2, 0, 0.4], ['TOTAL', 5, 5, 0, 1, 1, 1, 2, 0, 0.4]] };
  await window.FF.xlsx.build([s]).arrayBuffer();
  assert.deepEqual(s.header.map((_, c) => s.headStyleOf(c)), ['', 'hCls', 'hTotal', 'hAge0', 'hAge1', 'hAge2', 'hAge3', 'hAge4', 'hAgeN', 'hAge4']);
  assert.deepEqual(s.rows[0].map((v, c) => s.styleOf(0, c, v)).slice(3), ['zero', 'age1', 'age2', 'age3', 'age4', 'zero', 'age4p']);
  assert.equal(s.styleOf(1, 9, 0.4), 'rowTotalP'); assert.equal(s.styleOf(1, 7, 2), 'rowTotal'); assert.equal(s.styleOf(0, 0, 'A'), '');
  assert.doesNotMatch(src, /FF4F46E5|FF7C3AED|FFEDE9FE|FFF5F3FF|FFFDF2F8/);
});
