import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { trackItems, expandRange } from '../tag-track.js';
const B = (n) => `608116040${String(n).padStart(7, '0')}`, T = (n) => `34161FA820328EE85${String(n).padStart(7, '0')}`;
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const page = (() => { const FF = { util: { esc: String, fmt: String } }, ctx = vm.createContext({ window: { FF }, FF, setTimeout, BigInt }); vm.runInContext(read('tagTracker.js'), ctx); return FF.tagTracker; })();
const deps = (o = {}) => ({
  today: '2026-12-24', day: (v) => String(v || '').slice(0, 10),
  stock: ({ barcode, tagId }) => { const n = barcode ? Number(barcode.slice(-7)) : Number(tagId.slice(-7)); const s = { 1: { ff: { agent: 'RAVI', agentId: '11', tl: 'SHARMA', at: '2026-12-01' } }, 2: { ff: { inAt: '2026-11-20' } }, 4: { ff: { agent: 'RAVI', agentId: '11' } }, 6: { ff: { agent: 'RAVI', agentId: '11' }, gv: { agent: 'MEENA', agentId: 'APS1' } }, 7: { ff: {} } }[n]; if (!s) return null; for (const x of Object.values(s)) Object.assign(x, { barcode: B(n), tagId: T(n), cls: '4' }); return s; },
  barcodeOf: async (l) => new Map(l.filter((t) => t === T(3)).map((t) => [t, B(3)])), guess: async (l) => new Map(l.map((b) => [b, T(Number(b.slice(-7)))])), register: () => null,
  eirByTags: async (tags) => ({ map: new Map(tags.filter((t) => [T(3), T(4)].includes(t)).map((t) => [t, { vrn: 'RJ14AB0001', cls: '4', agent: 'RAVI', agentId: '11', tl: 'SHARMA', date: '2026-12-10', ch: 'FF' }])), pending: tags.filter((t) => t === T(9)) }),
  eirByVrns: async (v) => ({ rows: v.includes('RJ14AB0001') ? [{ tagId: T(20), vrn: 'RJ14AB0001', date: '2025-03-02', agent: 'OLD', ch: 'FF' }, { tagId: T(3), vrn: 'RJ14AB0001', date: '2026-12-10', agent: 'RAVI', ch: 'FF' }] : [], pending: v.filter((x) => x === 'UP32AB0009') }),
  gvByTags: async (t) => t.filter((x) => x === T(5)).map((x) => ({ tagId: x, vrn: 'MH12AB0002', agent: 'MEENA', agentId: 'APS1', date: '2026-12-24', ch: 'GV' })), gvByVrns: async () => [],
  dispatch: (b) => (['1', '3', '7', '8'].includes(b.slice(-1)) ? { ff: [{ date: '2026-11-28', agent: 'RAVI', agentId: '11', qty: 5, first: B(1), last: B(5) }], gv: [] } : { ff: [], gv: [] }), toll: async () => new Map([[T(3), { first: '2026-12-11', last: '2026-12-23', txns: 6, amount: 540 }]]), ...o
});
const by = async (items, o) => Object.fromEntries((await trackItems(items, deps(o))).rows.map((r) => [r.q + (r.nth ? `#${r.nth}` : ''), r]));
test('each barcode: with agent, office, issued, sold today, not found', async () => {
  const r = await by([B(1), B(2), '608116-040-0000003', B(5), B(10), B(1)]);
  assert.deepEqual([1, 2, 3, 5, 10].map((n) => r[B(n)].state), ['ag', 'off', 'iss', 'iss', 'nf']); assert.equal(Object.keys(r).length, 5, 'the same number once');
  assert.deepEqual([r[B(1)].who, r[B(1)].tl, r[B(3)].vrn, r[B(3)].last, r[B(3)].date2, r[B(5)].ch, r[B(3)].cls], ['RAVI', 'SHARMA', 'RJ14AB0001', 'Latest toll', '2026-12-23', 'GV', 'VC4']);
});
test('what needs a look', async () => {
  const r = await by([B(4), B(6), B(7), B(8), 'hello']);
  assert.match(r[B(4)].note, /still in the stock list of RAVI/); assert.match(r[B(6)].note, /two stock lists/); assert.match(r[B(7)].note, /still has it in the office/); assert.match(r[B(8)].note, /in no stock list/); assert.match(r.hello.note, /not a full barcode/);
  for (const x of Object.values(r)) assert.equal(x.state, 'bad');
});
test('a vehicle shows every tag it has had; busy sources are asked again, never "not found"', async () => {
  const r = await by(['RJ 14 AB 0001', 'UP32AB0009', 'DL01AB0003', B(9)]);
  assert.deepEqual([r.RJ14AB0001.tagId, r['RJ14AB0001#1'].tagId, r.RJ14AB0001.of], [T(3), T(20), 2]); assert.deepEqual([r.RJ14AB0001.barcode, r.RJ14AB0001.disp[0].who], [B(3), 'RAVI'], 'the parcel of a sold tag, from the vehicle number'); assert.equal(r.UP32AB0009.wait, 1); assert.match(r.DL01AB0003.note, /No tag was issued/);
  const w = await trackItems([B(9)], deps()); assert.deepEqual(w.pending, [B(9)]);
});
test('first to last', async () => {
  const l = expandRange('608116-040-0000010', '608116-040-0000001'); assert.deepEqual([l.length, l[0], l[9]], [10, B(1), B(10)]);
  assert.throws(() => expandRange(B(1), B(9000)), /At most/); assert.throws(() => expandRange('12', '13'), /full first/);
  const p = page.partsOf((await trackItems(expandRange(B(1), B(3)), deps())).rows); assert.equal(p.reduce((n, x) => n + x.n, 0), 3); assert.deepEqual([p[0].p.who, p[0].ag, p[1].p], ['RAVI', 1, undefined]);
});
test('the page reads anything that is pasted', () => {
  const o = page.read('608116-040-0000001, RJ 14 AB 1234\n34161fa820328ee850000001 dl01ab0003\tVC4\nqty 1234567\n608116-040-0000005 to 608116-040-0000009');
  assert.deepEqual([o.bar, o.vrn, o.tag, o.bad.length], [6, 2, 1, 1]); assert.ok(o.items.includes('RJ14AB1234') && o.items.includes(B(9)));
  assert.throws(() => page.spread(B(1), B(9999)), /At most/);
});
test('the old pages are gone, their links and access lead here, no purple or pink', () => {
  for (const f of ['barcode' + 'Checker.js', 'bulk' + 'TagStatus.js', 'tagStoryPanel.js']) assert.ok(!fs.existsSync(new URL(`../${f}`, import.meta.url)), f);
  const app = read('app.js'), srv = read('server.js'); assert.match(app, /barcodeChecker: 'tagTracker', bulkTagStatus: 'tagTracker'/); assert.match(app, /id: 'tagTracker'[^\n]+perm: 'barcodeChecker'/); assert.doesNotMatch(app, /id: 'bulkTagStatus'|id: 'barcodeChecker'/);
  assert.match(srv, /'tag-track\.js'/); assert.match(srv, /filter\(\(k\) => k !== 'bulkTagStatus'\)\.concat\('barcodeChecker'\)/); assert.doesNotMatch(read('lazy.js'), /prewarmAudit/);
  for (const f of ['tagTracker.js', 'styles-tagTracker.css', 'tagTools.js']) assert.doesNotMatch(read(f), /purple|pink|violet|magenta|#7c3aed|#8b5cf6|#a855f7|#ec4899|#d946ef/i, f);
});

test('toll trips never hold up the list', () => {
  const c = read('tagTracker.js'), srv = read('server.js'); assert.doesNotMatch(c, /toll: v\.toll/); assert.match(c, /tollOf: T\.slice/); assert.match(srv, /body\.tollOf/);
});

test('clear: one button for everything, one for each box', () => {
  const c = read('tagTracker.js'); for (const k of ['all', 'text', 'ends']) assert.ok(c.includes(`data-tt-clear="${k}"`), k); assert.match(c, /v\.seq\+\+; Object\.assign\(v, \{ rows: \[\]/);
});

test('NPCI can be asked from the page, also for a vehicle without a tag of ours', () => {
  const c = read('tagTracker.js'); assert.match(c, /data-tt-np=""/); assert.match(c, /r\.kind === 'vrn'\) && !r\.npci/); assert.match(c, /np: viewNp/); assert.doesNotMatch(c, /violet|purple|pink/i);
});

test('bank names: known IDs named, an unknown one never guessed', () => {
  const FF = {}; new Function('window', read('npci-banks.js'))({ FF });
  assert.deepEqual(['608116', 607318, '607417', '606986', '608032', '607569', '607469'].map(FF.npciBank), ['IDFC FIRST Bank', 'HDFC Bank', 'ICICI Bank', 'State Bank of India', 'Paytm Payments Bank', 'Axis Bank', 'Kotak Mahindra Bank']);
  assert.equal(FF.npciBank('607949'), ''); assert.equal(FF.npciBank(null), ''); assert.match(read('lazy.js'), /tagTracker: \['npci-banks'/);
});
