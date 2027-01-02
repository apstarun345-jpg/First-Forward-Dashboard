/* v3.125.1138 — same vehicle two tags · forecast check · stock used %. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findTwice, vrnKey } from '../vrn-twice.js';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const c = (v) => ({ v });
const row = (date, tag, vrn, type, name, id, master = '1', gvName = '', gvId = '', tl = 'TL A') => [c(date), c(tag), c(vrn), c('VC4'), c(type), c(''), c('ACTIVE'), c(name), c(id), c(tl), c(master), c(gvName), c(gvId)];

test('vrn key ignores blanks, junk and short values', () => {
  assert.equal(vrnKey('rj 14 ab 1234'), 'RJ14AB1234');
  for (const v of ['', 'NA', '000000', 'NEW123', 'RJ14']) assert.equal(vrnKey(v), '');
});

test('two new tags on one vehicle is the alert; a replacement is apart; the same tag twice is one tag', () => {
  const rows = [
    row('2026-12-02', 'T1', 'RJ14AB1234', 'ISSUANCE', 'AMIT', '11'),
    row('2026-12-20', 'T2', 'RJ-14-AB-1234', 'ISSUANCE', 'RAVI', '22'),
    row('2026-12-05', 'T3', 'RJ27CD5678', 'ISSUANCE', 'AMIT', '11'),
    row('2026-12-09', 'T4', 'RJ27CD5678', 'REPLACEMENT', 'AMIT', '11'),
    row('2026-12-10', 'T5', 'RJ01XY0001', 'ISSUANCE', 'SEEMA', '33'),
    row('2026-12-10', 'T5', 'RJ01XY0001', 'ISSUANCE', 'SEEMA', '33'),
    row('2026-12-11', 'T6', 'RJ02GV0002', 'ISSUANCE', 'x', '', '5845036', 'GV AGENT', '77'),
    row('2026-12-12', 'T7', 'RJ02GV0002', 'ISSUANCE', 'x', '', '5845036', 'GV AGENT', '77')
  ];
  const r = findTwice(rows, { dayOf: (x) => x.v });
  assert.equal(r.twice, 2); assert.equal(r.repl, 1);
  const a = r.groups.find((g) => g.vrn === 'RJ14AB1234');
  assert.equal(a.kind, 'twice'); assert.equal(a.sameAgent, false); assert.deepEqual(a.tags.map((t) => t.tag), ['T1', 'T2']);
  const gv = r.groups.find((g) => g.vrn === 'RJ02GV0002');
  assert.equal(gv.tags[0].ch, 'gv'); assert.equal(gv.tags[0].agent, 'GV AGENT'); assert.equal(gv.sameAgent, true);
  assert.equal(r.groups[r.groups.length - 1].kind, 'repl');
  assert.ok(!r.groups.some((g) => g.vrn === 'RJ01XY0001'));
  assert.deepEqual(r.byAgent.map((w) => w.name).sort(), ['GV AGENT', 'RAVI']);
});

test('forecast check: every past day, morning / 12 PM / 4 PM, all days, three times', () => {
  globalThis.window = globalThis; globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
  globalThis.location = { hash: '#/home', href: '' };
  globalThis.document = { documentElement: { dataset: {}, style: { setProperty() {} } }, hidden: false, body: { appendChild() {}, classList: { add() {}, remove() {} } }, addEventListener() {}, createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }), querySelector: () => null, querySelectorAll: () => [], head: { appendChild() {} } };
  const require = createRequire(import.meta.url);
  ['config', 'util', 'data', 'model'].forEach((f) => require(path.join(ROOT, `${f}.js`)));
  const M = globalThis.FF.model;
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const rows = []; const end = new Date('2026-12-31T00:00:00Z');
  for (let i = 80; i >= 1; i--) { const d = new Date(end); d.setUTCDate(d.getUTCDate() - i); const key = d.toISOString().slice(0, 10); const n = Math.round(40 * (0.9 + rnd() * 0.2)); for (let j = 0; j < n; j++) rows.push({ key, mins: Math.round(420 + ((rnd() + rnd()) / 2) * 840) }); }
  const F = M.gvForecastCheck(rows, '2026-12-31', { days: 30 });
  assert.equal(F.days.length, 30); assert.deepEqual(F.cuts, [0, 720, 960]);
  assert.ok(F.days.every((d) => d.at.length === 3 && d.at[2].expected >= d.at[2].soFar));
  assert.ok(F.avg.every((a) => a > 80), String(F.avg));
  assert.ok(F.avg[2] > 80);
});

test('stock used column: issued 30 d ÷ (issued 30 d + stock), sortable, low first', () => {
  const src = fs.readFileSync(path.join(ROOT, 'aiStockIssuance.js'), 'utf8');
  assert.match(src, /const usedOf = \(w\) => \{ const t = \(Number\(w\.i30\) \|\| 0\) \+ \(Number\(w\.stock\) \|\| 0\); return t > 0 \? \(Number\(w\.i30\) \|\| 0\) \/ t : null; \}/);
  assert.match(src, /th\('used', 'Used · 30 d'\)/);
  assert.match(src, /k === 'used' \? 'asc' : 'desc'/);
  const ai = fs.readFileSync(path.join(ROOT, 'aiAnalyst.js'), 'utf8');
  assert.match(ai, /\['alerts', 'Alerts'\]/);
});
after(() => { setTimeout(() => process.exit(process.exitCode || 0), 200).unref?.(); });   // model.js keeps timers running
