import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLiveMirror } from '../live-mirror.js';
import { createEngine, buildColumn, parse } from '../sheet-mirror.js';
const day = (i) => `2026-12-${String(1 + (i % 28)).padStart(2, '0')}`;
function sheet(n) {
  const rows = []; const add = (k) => { for (let i = 0; i < k; i++) { const j = rows.length; rows.push([`TAG${j}`, j % 3 === 0, day(j), j % 7, `Agent ${j % 5}`, [10, j % 60, 0, 0]]); } }; add(n);
  const cols = [['A', 'string', 'Tag'], ['B', 'boolean', 'KYC'], ['C', 'date', 'Date'], ['D', 'number', 'Qty'], ['E', 'string', 'Agent'], ['F', 'timeofday', 'Time']].map(([id, type, label]) => ({ id, type, label }));
  const cell = (v, i) => (v === null ? null : i === 1 ? { v, f: v ? 'TRUE' : 'FALSE' } : i === 2 ? { v: `Date(${v.slice(0, 4)},${Number(v.slice(5, 7)) - 1},${Number(v.slice(8))})`, f: v } : i === 5 ? { v, f: v.slice(0, 3).join(':') } : { v });
  let reads = 0, wrong = false;
  const read = async (tq) => { reads++; const m = /^select \*(?: limit (\d+))?(?: offset (\d+))?$/.exec(tq);
    if (m) { const from = Number(m[2] || 0); return { cols, rows: rows.slice(from, m[1] ? from + Number(m[1]) : undefined).map((r) => ({ c: r.map(cell) })) }; }
    const T = { n: rows.length, headers: 1, cols: Object.fromEntries(['string', 'boolean', 'date', 'number', 'string'].map((t, i) => [i, buildColumn(rows.map((r) => String(r[i])), t, cols[i].label)])) };
    const out = createEngine(T).run(parse(tq)); if (wrong) out.rows.pop(); return out; };
  return { rows, add, read, reads: () => reads, lie: () => { wrong = true; } };
}
const url = (q) => `https://docs.google.com/spreadsheets/d/S1/gviz/tq?tqx=out:json&sheet=T&tq=${encodeURIComponent(q)}`;
const body = (a) => JSON.parse(a.body.slice(a.body.indexOf('{'), a.body.lastIndexOf('}') + 1)).table;
const make = (g, more = {}) => createLiveMirror({ name: 'T', dir: more.dir || fs.mkdtempSync(path.join(os.tmpdir(), 'lm-')), target: () => ({ id: 'S1', tab: 'T', gid: '' }), read: g.read, pageRows: 1000, tail: 50, tailMs: 0, log: () => {}, ...more });

test('a growing tab: whole table, KYC (yes/no) and time columns, new rows at the end', async () => {
  const g = sheet(4321), m = make(g); assert.equal(await m.answer(url('select A')), null);
  await m.step(); assert.equal(m.status().rows, 4321); assert.equal(m.status().columns, 6);
  let t = body(await m.answer(url("select A, B, F where upper(A) matches '(TAG3|TAG4)'")));
  assert.deepEqual(t.rows.map((r) => r.c), [[{ v: 'TAG3' }, { v: true, f: 'TRUE' }, { v: [10, 3, 0, 0], f: '10:3:0' }], [{ v: 'TAG4' }, { v: false, f: 'FALSE' }, { v: [10, 4, 0, 0], f: '10:4:0' }]]);
  g.add(70); g.rows[4320][4] = 'Changed'; const before = g.reads(); await new Promise((r) => setTimeout(r, 5)); await m.step(); assert.equal(g.reads(), before + 1);
  assert.equal(body(await m.answer(url('select count(A)'))).rows[0].c[0].v, 4391); assert.equal(body(await m.answer(url("select count(A) where E = 'Changed'"))).rows[0].c[0].v, 1);
  t = body(await m.answer(url(''))); assert.equal(t.rows.length, 4391); assert.equal(t.cols.length, 6);
  assert.equal(await m.answer(url("select A where F > '10'")), null); assert.equal(await m.answer(url('select F order by F')), null); assert.equal(await m.answer(url('select max(F)')), null);
  g.rows.length = 100; await new Promise((r) => setTimeout(r, 5)); await m.step(); assert.equal(m.status().rows, 100);
});
test('a tab with a version: strict answers only when current; back from disk after a start', async () => {
  const g = sheet(2500), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lm-')); let ver = ''; const sig = () => ver, m = make(g, { sig, dir });
  assert.equal(m.step(), null); ver = 'v1'; await m.step(); const q = url('select E, count(A) group by E');
  assert.ok(await m.answer(q, true)); ver = 'v2'; assert.equal(await m.answer(q, true), null); assert.ok(await m.answer(q));
  g.add(10); await m.step(); assert.ok(await m.answer(q, true)); assert.equal(m.status().rows, 2510);
  const again = make(g, { sig, dir }); assert.equal(again.load(), true); assert.equal(again.status().rows, 2510); assert.deepEqual(body(await again.answer(q, true)), body(await m.answer(q)));
  assert.equal(make(g, { sig, dir, target: () => ({ id: 'S2', tab: 'T', gid: '' }) }).load(), false);
});
test('each kind of question is compared with Google; one that differs goes to Google', async () => {
  const g = sheet(500), m = make(g, { sig: () => 'v1' }); await m.step(); const q = (n) => url(`select E, sum(D) where D > ${n} group by E`);
  await m.answer(q(1)); await m.check(); assert.equal(m.status().checked, 1); await m.answer(q(2)); assert.equal(m.status().waiting, 0);
  g.lie(); const w = url('select A, D where D = 3'); assert.ok(await m.answer(w)); for (let i = 0; i < 3; i++) await m.check(); assert.equal(m.status().different, 1); assert.equal(await m.answer(w), null);
});
test('a daily tab: an old copy is read again although the version text is the same', async () => {
  const g = sheet(500), m = createLiveMirror({ name: 'D', dir: fs.mkdtempSync(path.join(os.tmpdir(), 'lm-')), target: () => ({ id: 'S1', tab: 'T', gid: '' }), read: g.read, sig: () => 'same', maxAgeMs: 30, log: () => {} });
  await m.step(); g.rows[3][4] = 'Moved'; assert.equal(body(await m.answer(url("select count(A) where E = 'Moved'"))).rows[0].c[0].v, 0);
  await new Promise((r) => setTimeout(r, 50)); await m.step(); assert.equal(body(await m.answer(url("select count(A) where E = 'Moved'"))).rows[0].c[0].v, 1);
});
