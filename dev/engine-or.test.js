import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, parse } from '../sheet-mirror.js';
const n = 50000, dict = [null], codes = new Uint32Array(n), cls = [null, 'VC4', 'VC5'], c2 = new Uint32Array(n), num = [null, 1, 2, 3], c3 = new Uint32Array(n);
for (let i = 0; i < n; i++) { dict.push(`TAG${i}`); codes[i] = i % 97 ? i + 1 : 0; c2[i] = i % 3; c3[i] = i % 4; }
const eng = createEngine({ n, headers: 1, cols: { 0: { type: 'string', label: 'a', dict, codes }, 1: { type: 'string', label: 'b', dict: cls, codes: c2 }, 2: { type: 'number', label: 'c', dict: num, codes: c3 } } });
const rows = (q) => eng.run(parse(q)).rows.map((r) => (r.c[0] ? r.c[0].v : null));
test('a long list of = or = gives the same rows as a plain check, and is quick', () => {
  const ids = Array.from({ length: 60 }, (_, i) => `TAG${i * 700 + 3}`), want = ids.filter((t) => Number(t.slice(3)) % 97);
  const q = `select A where ${ids.map((t) => `A = '${t}'`).join(' or ')} limit 3000`;
  assert.deepEqual(rows(q).sort(), want.sort());
  const t = performance.now(); for (let i = 0; i < 40; i++) rows(q); const ms = (performance.now() - t) / 40;
  assert.ok(ms < 40, `${ms} ms`);
});
test('mixed columns, other tests and nested parts', () => {
  const f = (p) => { const o = []; for (let i = 0; i < n; i++) if (p(dict[codes[i]], cls[c2[i]], num[c3[i]])) o.push(dict[codes[i]]); return o; };
  assert.deepEqual(rows("select A where A = 'TAG5' or C = 2 and B = 'VC4' or A = 'TAG7' or A = 'TAG99999'"), f((a, b, c) => a === 'TAG5' || a === 'TAG7' || (c === 2 && b === 'VC4')));
  assert.deepEqual(rows("select A where B = 'VC4' and (C = 1 or C = 3 or A is null) and not (A = 'TAG1' or A = 'TAG25')"), f((a, b, c) => b === 'VC4' && (c === 1 || c === 3 || a === null) && !(a === 'TAG1' || a === 'TAG25')));
  assert.throws(() => rows("select A where C = 1 or C = '2'"));
});
