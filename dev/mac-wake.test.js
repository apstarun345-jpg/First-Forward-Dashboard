// v3.125.1059 — the Mac copy after sleep: dead reads dropped, everything read again as soon as the internet is back, new rows first.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { guardReads, createWake } from '../mac-wake.js';
import { createLiveMirror } from '../live-mirror.js';
import { eirSigSame } from '../daily-sig.js';
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

test('reads from before the sleep are dropped; writes, local calls and newer reads go on', async () => {
  let t = 100; const seen = [], go = (u, o = {}) => { seen.push(o); return new Promise((_, no) => { if (o.signal) o.signal.addEventListener('abort', () => no(o.signal.reason)); }); }, g = guardReads(go, () => t);
  const old = g.fetch('https://docs.google.com/a'); g.fetch('https://x.com/w', { method: 'POST' }); g.fetch('http://127.0.0.1:8092/exec'); t = 200; const fresh = g.fetch('https://docs.google.com/b'); fresh.catch(() => {});
  assert.equal(seen[1].signal, undefined); assert.equal(seen[2].signal, undefined); assert.equal(g.drop(150), 1); await assert.rejects(old, /asleep/); assert.equal(seen[3].signal.aborted, false);
  const own = new AbortController(), p = g.fetch('https://docs.google.com/c', { signal: own.signal }); own.abort(new Error('timeout')); await assert.rejects(p, /timeout/);
});
test('waking: waits for the internet, reads again until everything is there, a second sleep ends the first round', async () => {
  let t = 0, tries = 0, reads = 0; const log = [], w = createWake({ now: () => t, gapMs: 15e3, sleep: async () => {}, drop: () => 3, online: async () => ++tries > 4, catchUp: async () => ++reads >= 2, log: (m) => log.push(m) });
  t = 2e3; assert.equal(w.tick(), null); t = 3602e3; const p = w.tick(); assert.equal(w.busy(), true); await p; assert.equal(tries, 5); assert.equal(reads, 2); assert.equal(w.busy(), false); assert.match(log[0], /60 min · 3 old reads/); assert.match(log[1], /up to date/);
});
function sheet(n) {
  let id = 0; const mk = () => { const j = id++; return [`TAG${j}`, j % 7, `Agent ${j % 5}`]; }, rows = Array.from({ length: n }, mk), qs = []; let failAt = -1;
  const cols = [['A', 'string'], ['B', 'number'], ['C', 'string']].map(([c, type]) => ({ id: c, type, label: c }));
  const read = async (q) => { qs.push(q); if (failAt >= 0 && q.includes(`offset ${failAt}`)) throw new Error('fetch failed'); const m = /^select \*(?: limit (\d+))?(?: offset (\d+))?$/.exec(q), f = Number(m[2] || 0); return { cols, rows: rows.slice(f, m[1] ? f + Number(m[1]) : undefined).map((r) => ({ c: r.map((v) => ({ v })) })) }; };
  return { rows, qs, read, more: (k) => { for (let i = 0; i < k; i++) rows.push(mk()); }, fail: (x) => { failAt = x; } };
}
const mirror = (g, sig, more) => createLiveMirror({ name: 'E', dir: fs.mkdtempSync(path.join(os.tmpdir(), 'mw-')), target: () => ({ id: 'S', tab: 'T', gid: '' }), read: g.read, sig, pageRows: 1000, retryMs: 1, settleMs: 30, log: () => {}, ...more });
const count = async (m, w) => { const a = await m.answer(`https://docs.google.com/spreadsheets/d/S/gviz/tq?tqx=out:json&sheet=T&tq=${encodeURIComponent(`select count(A) where A = '${w}'`)}`, true); return a && (JSON.parse(a.body.slice(a.body.indexOf('{'), a.body.lastIndexOf('}') + 1)).table.rows[0] || { c: [{ v: 0 }] }).c[0].v; };
test('new day: only the end is read, old rows gone at the top are taken away, the whole tab follows', async () => {
  const g = sheet(5000); let v = 'v1'; const m = mirror(g, () => v); await m.step(); g.rows.splice(0, 300); g.more(450); v = 'v2'; g.qs.length = 0; await m.step();
  assert.equal(g.qs.length, 5); assert.equal(m.status().rows, 5150); assert.equal(m.status().upToDate, true); assert.equal(await count(m, 'TAG5449'), 1); assert.equal(await count(m, 'TAG299'), 0); assert.equal(await count(m, 'TAG300'), 1);
  g.rows[2500][2] = 'Moved'; await nap(40); g.qs.length = 0; await m.step(); assert.ok(g.qs.length >= 6); assert.equal(m.step(), null);
});
test('a sheet put in another order is read as a whole', async () => { const g = sheet(5000); let v = 'v1'; const m = mirror(g, () => v); await m.step(); g.rows.splice(2000, 100); g.more(200); v = 'v2'; await m.step(); assert.equal(m.status().rows, 5100); assert.equal(await count(m, 'TAG2050'), 0); });
test('a reading that stopped half-way goes on from there', async () => { const g = sheet(9000), m = mirror(g, () => 'v1'); g.fail(7000); await m.step(); assert.equal(m.status().ready, false); g.fail(-1); g.qs.length = 0; m.nudge(); await m.step(); assert.equal(m.status().rows, 9000); assert.ok(g.qs.length <= 6, String(g.qs.length)); });
test('the two ways of counting EIR are no new data; a new day is', () => { assert.ok(eirSigSame('100263|2026-12-27 17:30:00', '99429|Date(2026,11,27)')); assert.ok(!eirSigSame('100263|2026-12-27 17:30:00', '99900|Date(2026,11,28)')); assert.ok(!eirSigSame('100263|2026-12-27 17:30:00', '100900|2026-12-27 17:30:00')); });
test('work behind the pages waits for the tab that is being read; a page never waits', async () => {
  const alive = setInterval(() => {}, 50), g = sheet(5000); let v = 'v1'; const slow = g.read; let go; const gate = new Promise((r) => { go = r; }); const m2 = mirror({ read: async (q) => { if (v === 'v2') await gate; return slow(q); } }, () => v, { waitStepMs: 2 });
  v = 'v1'; g.rows.length = 5000; await m2.step(); g.more(300); v = 'v2'; const p = m2.step(), u = (w) => `https://docs.google.com/spreadsheets/d/S/gviz/tq?tqx=out:json&sheet=T&tq=${encodeURIComponent(`select count(A) where B = ${w}`)}`;
  assert.ok(await m2.answer(u(1), false)); let done = false; const q = m2.answer(u(2), true).then((a) => { done = true; return a; }); await nap(20); assert.equal(done, false); go(); await p; assert.ok(await q); clearInterval(alive);
});
