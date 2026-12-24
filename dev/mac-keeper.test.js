import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildStockAgeIndex, compactRaw } from '../stock-age.js';
import { collect, write } from '../live-sync.js';
import { createKeeper, readStock, countStock, compareDays, teamsOf, packItems, planRestore, oldBackups, createWatch, excel } from '../mac-keeper.js';

const ff = (n, agentId, agentName, tl, cls = 'VC4') => ({ tagId: `34161FA${String(n).padStart(8, '0')}`, barcode: `608116-020-${String(n).padStart(7, '0')}`, cls, agentName, agentId, tl, agentDate: '2026-12-01' });
const gv = (n, id, name, tl, cls = 'VC4') => ({ tagId: `34161FA${String(n).padStart(8, '0')}`, serial: `608116-020-${String(n).padStart(7, '0')}`, cls, agentId: id, agentName: name, tlName: tl, status: 'ASSIGNED' });
const span = (a, n, f) => Array.from({ length: n }, (_, i) => f(a + i));
const OFFICE = ['5845036', 'ApnaPayment', 'ApnaPayment Pvt. Ltd.'];
const world = (o = {}) => { const ix = buildStockAgeIndex({ ffRows: [...span(1, 100, (n) => ff(n, '111', 'RAVI', 'SHARMA UMESH')), ...span(101, o.own ?? 30, (n) => ff(n, '41110975', 'UMESH', 'APS', 'VC5')), ...span(201, o.direct ?? 50, (n) => ff(n, '222', 'DIRECT ONE', 'APS')), ...span(301, 80, (n) => ff(n, ...OFFICE, 'VC20')), ...(o.more || [])], gvRows: span(301, o.gv ?? 40, (n) => gv(n, 'APS1', 'GV AGENT', 'GV TL')), todayDay: 20811 }); compactRaw(ix.ff); compactRaw(ix.gv); return ix; };
const direct = (r) => !r.tlName || r.tlName === 'APS';

test('every tag once, with its real holder; VC20 counts as VC4 in stock', async () => {
  const d = await readStock(world(), direct), { list, all } = countStock(d), by = Object.fromEntries(d.holders.map((h, i) => [h[2], list[i].n]));
  assert.deepEqual(by, { 'Office stock': 40, RAVI: 100, UMESH: 30, 'DIRECT ONE': 50, 'GV AGENT': 40 });
  assert.deepEqual([all.n, all.office, all.ff, all.gv, all.cls.VC4, all.cls.VC20], [260, 40, 180, 40, 230, undefined]);
  const t = teamsOf(d.holders); assert.equal(t.find((h) => h[2] === 'UMESH')[5], 'SHARMA UMESH', 'the TL\'s own ID belongs to the team'); assert.equal(t.find((h) => h[2] === 'DIRECT ONE')[5], '');
});
test('two days: new, moved, issued, and left without an issuance', async () => {
  const a = await readStock(world(), direct), b = await readStock(world({ direct: 45, gv: 50, more: span(900, 7, (n) => ff(n, '111', 'RAVI', 'SHARMA UMESH')) }), direct);
  const sold = new Map([['34161FA00000246', 1], ['34161FA00000247', 1]].map(([t]) => [`608116020${t.slice(-7)}`, { d: '2026-12-24' }]));
  const c = await compareDays(a, b, sold); assert.deepEqual(c.sum, { before: 260, after: 262, new: 7, moved: 10, issued: 2, gone: 3 });
  const g = c.rows.find((r) => r.k === 'gv|APS1'); assert.deepEqual([g.before, g.in, g.after], [40, 10, 50]);
  for (const r of c.rows) assert.equal(r.before + r.new + r.in - r.out - r.issued - r.gone, r.after, r.k);
});
test('a backup has no keys in it, and brings back only what is missing or chosen', () => {
  const U = (n) => ({ username: n, name: n, role: n === 'admin' ? 'admin' : 'user', approved: true, permissions: [], password: 'hash' });
  const src = (o = {}) => ({ settings: { brand: 'A', email: { smtpPassword: 'SECRET1', host: 'h' }, tg: { botToken: 'SECRET2' }, targets: [{ ym: '2026-12', key: 'k', target: 5 }] }, users: [U('admin'), U('emp')], work: { notes: [{ id: 'n1', text: 'x' }], addressBook: { 'gv|id:1': { agent: 'A', address: 'Jaipur' } } }, watch: {}, resets: [], deleted: new Set(), addrSheet: new Map(), tih: null, ...o });
  const saved = JSON.parse(JSON.stringify(packItems(collect(src())))); assert.ok(!/SECRET/.test(JSON.stringify(saved)));
  const now = src({ users: [U('admin'), U('newer')] }); now.settings.brand = 'B'; now.work.addressBook = {};
  const p = planRestore(saved, collect(now), { requests: [{ id: '1', rows: [] }, { id: '2', rows: [] }, { id: '3', rows: [] }], have: new Set(['1']), deleted: new Set(['2']) });
  assert.deepEqual([p.users.missing.length, p.users.changed.length, p.addresses.missing.length, p.settings.missing.length, p.settings.changed.length, p.requests.missing.length, p.requests.deleted], [1, 0, 1, 0, 1, 1, 1]);
  for (const [k, v] of [...p.users.missing, ...p.addresses.missing, ...p.settings.changed]) assert.ok(write(now, k, v), k);
  assert.deepEqual([now.users.map((u) => u.username), now.settings.brand, now.settings.email.smtpPassword, now.work.addressBook['gv|id:1'].address], [['admin', 'newer', 'emp'], 'A', 'SECRET1', 'Jaipur']);
});
test('old backups: 30 days, then the first of each month', () => {
  const f = ['2026-10-03.json.gz', '2026-10-03-pm.json.gz', '2026-10-04.json.gz', '2026-11-02.json.gz', '2026-12-01.json.gz', '2026-12-24-before-101010.json.gz'];
  assert.deepEqual(oldBackups(f, '2026-12-24'), ['2026-10-03-pm.json.gz', '2026-10-04.json.gz']);
});
test('the watch speaks after three misses, once, and not while the Mac is offline', () => {
  const w = createWatch(), no = { online: true, ok: false }, off = { online: false, ok: false }, yes = { online: true, ok: true, ms: 300 };
  assert.deepEqual([off, off, off, no, no, off, no, no, no, no, yes, yes].map((x, i) => w.see(x, i * 180e3).say), ['', '', '', '', '', '', '', '', 'down', '', 'back', '']);
});
test('a whole day: save, compare, follow a tag, report, backup; a half-loaded sheet is not saved', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'keeper-')); let t = Date.parse('2026-12-24T04:00:00Z'), ix = world({ more: span(5000, 6000, (n) => ff(n, '333', 'BIG (ONE)', 'SHARMA UMESH', 'VC12')) }); const said = [];
  const rows = [['111', 'RAVI', 'SHARMA UMESH', '9'], ['41110975', 'UMESH', 'APS', ''], ['222', 'DIRECT ONE', '', ''], ...span(1, 25, (n) => [`X${n}`, `X ${n}`, '', ''])].map(([id, name, tl, tlId]) => ({ ch: 'ff', agentId: id, id, name, agentName: name, tlName: tl, tl, tlId, direct: !tl, cur: { total: 5 }, last: { total: 9 }, stock: { total: 3 } }));
  const k = createKeeper({ dir, reports: path.join(dir, 'rep'), now: () => t, uptime: () => 5000, stock: () => ({ index: ix, at: t }), refreshStock() {}, isDirect: direct, limits: () => ({ VC4: 10000, VC5: 0 }), brand: () => 'Test',
    issued: async (from, to) => ({ errors: [], rows: [{ d: '2026-12-23', ch: 'ff', t: '34161FA00000250', b: '', c: 'VC20', id: '222', name: 'DIRECT ONE', tl: '', v: 'RJ14AB1234' }, { d: '2026-12-01', ch: 'ff', t: 'OLD', b: '', c: 'VC4', id: '111', name: 'RAVI', tl: 'SHARMA UMESH' }].filter((r) => r.d >= from && r.d <= to) }),
    agents: async () => rows, plan: () => ({ agents: [{ ...rows[2], net: 10, netA: 10, netB: 0, priority: 'High', rate: 0.2, stockV: 3, curV: 5, cover: 2 }], tls: [] }), site: () => ({ items: collect({ settings: { brand: 'A' }, users: [{ username: 'a', password: 'h' }], work: {}, deleted: [] }), requests: [{ id: '7', rows: [] }], deleted: new Set() }), apply: async () => {}, addRequests: async (l) => l.length, notify: (x) => said.push(x.title), look: async () => ({ online: true, ok: true, ms: 200, version: '1' }), open: async () => {} });
  await k.tick(); const s = await k.status(); assert.deepEqual(s.errors, {}); assert.equal(s.days[0].n, 6260); assert.equal(s.reports[0].facts.sold, 1); assert.equal(s.reports[0].facts.inactive, 2, 'both TL teams have not issued for 7 days, each counted once'); assert.equal(s.backups.length, 1); assert.deepEqual(said, ['Morning report is ready']);
  for (const [w, sig] of [['xlsx', 'PK'], ['pdf', '%PDF-1.4']]) { const f = await k.api('GET', 'file', new URLSearchParams({ d: '2026-12-24', t: w }), {}); assert.ok(f.file.toString('latin1').startsWith(sig)); if (process.env.KEEP) await fs.writeFile(`/tmp/report.${w}`, f.file); }
  t += 864e5; ix = world(); await assert.rejects(k.saveStock(), /nothing was saved/);
  ix = world({ direct: 49, more: span(5000, 6000, (n) => ff(n, n < 5100 ? '222' : '333', n < 5100 ? 'DIRECT ONE' : 'BIG (ONE)', n < 5100 ? 'APS' : 'SHARMA UMESH', 'VC12')) }); await k.saveStock();
  const c = await k.api('GET', 'compare', new URLSearchParams({ a: '2026-12-24', b: '2026-12-25' }), {}); assert.deepEqual([c.sum.issued, c.sum.moved, c.sum.gone, c.sum.new], [1, 100, 0, 0]);
  const tr = await k.api('GET', 'trail', new URLSearchParams({ q: '608116-020-0005000' }), {}); assert.deepEqual(tr.steps.map((x) => x.holder.name), ['BIG (ONE)', 'DIRECT ONE']);
  const so = await k.api('GET', 'trail', new URLSearchParams({ q: '608116-020-0000250' }), {}); assert.deepEqual([so.steps.map((x) => (x.holder ? x.holder.name : '-')), so.sold.vrn], [['DIRECT ONE', '-'], 'RJ14AB1234']);
  const tg = await k.api('GET', 'tags', new URLSearchParams({ d: '2026-12-24', k: 'ff|222' }), {}); assert.equal(tg.rows.length, 50);
  await fs.rm(dir, { recursive: true, force: true });
});
test('server: only for admins, only on the Mac, files not public', async () => {
  const s = await fs.readFile(new URL('../server.js', import.meta.url), 'utf8'), at = s.indexOf("p.startsWith('/api/keeper/')"); assert.ok(at > 0);
  assert.match(s.slice(at, at + 200), /requireAdmin\(user\);\s+if \(!SITE_COPY\)/); assert.match(s, /BLOCKED_FILES = .*'mac-keeper\.js', 'mac-pdf\.js'/);
});
