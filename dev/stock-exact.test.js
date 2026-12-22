import test from 'node:test';
import assert from 'node:assert/strict';
import { compactRaw } from '../stock-age.js';

test('exact() gives the same row as the text search, also for missing and repeated barcodes', () => {
  const raw = [];
  for (let i = 0; i < 100000; i++) raw.push([`34161FA820328${i.toString(16).toUpperCase().padStart(6, '0')}`, `608116-0${10 + (i % 7)}-${String(1000000 + (i * 37) % 900001)}`, 'VC4', '', `A${i}`, 'ID', 'TL', 1]);
  raw.push(['X1', raw[5][1], 'VC5', '', 'again', '', '', 1], ['X2', '', 'VC4', '', 'no barcode', '', '', 1], ['X3', '0012345678', 'VC4', '', 'zeros', '', '', 1]);
  const c = compactRaw({ raw: raw.map((r) => [...r]) });
  const dg = (v) => String(v).replace(/\D/g, '');
  const slow = (d) => (c.find(d, 3) || []).find((r) => dg(r[1]) === d) || null;
  for (const d of [...[0, 5, 99, 51234, 99999, 100002].map((i) => dg(raw[i][1])), '6081160109999999', '12345678', '6081160', '9999999999999999']) assert.deepEqual(c.exact(d), slow(d), d);
  const t = performance.now(); for (let i = 0; i < 2000; i++) c.exact(String(6081160199000000 + i));
  assert.ok(performance.now() - t < 200);
});
