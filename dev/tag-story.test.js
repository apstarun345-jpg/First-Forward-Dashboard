/* v3.125.904 — Tag life story: one tag's journey from stock to toll, built from per-tag lookups only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { storyQuery, stockClass, buildTagStory, createStoryCache } from '../tag-story.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const day = (v) => String(v || '').slice(0, 10);
const TAG = '34161FA8203286A2C0D1E2F3';
const BC = '6081160390744090';

test('query kind: barcode, Tag ID, vehicle number', () => {
  assert.deepEqual(storyQuery('608116-039-0744090'), { kind: 'barcode', value: BC });
  assert.deepEqual(storyQuery(TAG.toLowerCase()), { kind: 'tag', value: TAG });
  assert.deepEqual(storyQuery('mh 12 ab 1234'), { kind: 'vrn', value: 'MH12AB1234' });
  assert.deepEqual(storyQuery('22BH1234AA'), { kind: 'vrn', value: '22BH1234AA' });
  assert.equal(storyQuery('abc'), null);
  assert.equal(storyQuery('RAMESH KUMAR'), null);
});

test('stock shows VC4 and VC20 as one figure', () => {
  assert.equal(stockClass('VC4'), 'VC4/VC20');
  assert.equal(stockClass('vc20'), 'VC4/VC20');
  assert.equal(stockClass('VC5'), 'VC5');
});

const fullDeps = () => ({
  day,
  stockByBarcode: () => ({ ff: { barcode: BC, tagId: TAG, cls: 'VC4', inventoryName: 'Jaipur office', barcodeAllocatedAt: '2026-10-01', agent: 'Ravi', agentId: 'A1', tl: 'Sunil', agentAt: '2026-10-05' }, gv: null }),
  dispatch: () => ({ ff: [{ date: '2026-10-03', agent: 'Ravi', agentId: 'A1', cls: 'VC4', qty: 50 }], gv: [] }),
  eirByTags: () => new Map([[TAG, { date: '2026-10-20', cls: 'VC4', agent: 'Ravi', agentId: 'A1', tl: 'Sunil', type: 'NEW', status: 'Active', vrn: 'RJ14AB1234', ch: 'FF' }]]),
  toll: () => [{ tagId: TAG, vrn: 'RJ14AB1234', amount: 1530, txns: 9, first: '2026-11-14', last: '2026-12-12' }],
  complaints: ({ tagIds }) => (tagIds.includes(TAG) ? [{ caseNo: 'C-1', day: '2026-11-20', status: 'Solved by bank', description: 'Double debit' }] : [])
});

test('a barcode gives the whole journey in date order', async () => {
  const st = await buildTagStory('608116-039-0744090', fullDeps());
  assert.equal(st.ok, true);
  assert.equal(st.barcode, BC);
  assert.equal(st.tagId, TAG);
  assert.equal(st.vrn, 'RJ14AB1234');
  assert.equal(st.cls, 'VC4', 'issuance keeps the real class');
  assert.deepEqual(st.events.map((e) => e.kind), ['stock', 'dispatch', 'agent', 'issued', 'toll', 'complaint', 'toll']);
  assert.match(st.events[0].detail, /VC4\/VC20/, 'stock line shows VC4/VC20');
  assert.equal(st.now.tone, 'good');
  assert.match(st.now.text, /2026-12-12/);
  assert.equal(st.toll.amount, 1530);
  assert.deepEqual(st.sources, { stock: 'ok', issued: 'ok', toll: 'ok', complaints: 'ok', dispatch: 'ok' });
});

test('a vehicle number finds the newest tag and lists the older ones', async () => {
  const deps = fullDeps();
  let stockAsked = '';
  deps.eirByVrn = () => [
    { tagId: 'AAAA1111BBBB2222CCCC3333', date: '2025-01-02', vrn: 'RJ14AB1234', agent: 'Old', ch: 'FF' },
    { tagId: TAG, date: '2026-10-20', vrn: 'RJ14AB1234', agent: 'Ravi', agentId: 'A1', ch: 'FF' }
  ];
  deps.stockByTag = (t) => { stockAsked = t; return fullDeps().stockByBarcode(); };
  deps.eirByTags = () => { throw new Error('must not ask EIR again for a VRN story'); };
  const st = await buildTagStory('RJ14AB1234', deps);
  assert.equal(st.tagId, TAG);
  assert.equal(stockAsked, TAG);
  assert.equal(st.barcode, BC);
  assert.deepEqual(st.otherTags, ['AAAA1111BBBB2222CCCC3333']);
});

test('a slow or failing source never breaks the story', async () => {
  const deps = fullDeps();
  deps.toll = () => new Promise(() => {});          // never answers
  deps.complaints = () => { throw new Error('boom'); };
  const st = await buildTagStory(BC, deps, { timeoutMs: 50 });
  assert.equal(st.ok, true);
  assert.equal(st.sources.toll, 'slow');
  assert.equal(st.sources.complaints, 'none');
  assert.equal(st.now.text, 'Issued');
});

test('no toll sheet known: toll is off, issued tag says so plainly', async () => {
  const deps = fullDeps(); delete deps.toll;
  const st = await buildTagStory(BC, deps);
  assert.equal(st.sources.toll, 'off');
  assert.equal(st.now.tone, 'warn');
});

test('issued register fills in when stock no longer has the barcode', async () => {
  const st = await buildTagStory(BC, {
    day,
    stockByBarcode: () => null,
    issuedByBarcode: () => ({ t: TAG, c: 'VC20', v: 'DL01AA0001', d: '2026-09-09', a: 'Meena', ai: 'G7', s: 'gv' }),
    eirByTags: () => new Map(),
    dispatch: () => ({ ff: [], gv: [] })
  });
  assert.equal(st.tagId, TAG);
  assert.equal(st.vrn, 'DL01AA0001');
  const iss = st.events.find((e) => e.kind === 'issued');
  assert.equal(iss.ch, 'GV');
  assert.match(iss.title, /Meena/);
});

test('nothing found anywhere', async () => {
  const st = await buildTagStory(BC, { day });
  assert.equal(st.ok, true);
  assert.equal(st.now.tone, 'none');
  assert.equal(st.events.length, 0);
});

test('answer cache is small and bounded', () => {
  const c = createStoryCache(3, 60e3);
  for (let i = 0; i < 10; i++) c.set('k' + i, { i });
  assert.equal(c.size, 3);
  assert.equal(c.get('k0'), null);
  assert.deepEqual(c.get('k9'), { i: 9 });
});

test('server wiring: route, server-only module, toll sheet from the daily import', () => {
  const s = read('server.js');
  assert.match(s, /p === '\/api\/tag-story' && method === 'GET'/);
  assert.match(s, /'tag-story\.js'/, 'server module is not served to browsers');
  assert.match(s, /tollImport && s\.tollImport\.spreadsheetId/);
  assert.doesNotMatch(s, /1Uf2HKb4rCr8hAwr1_Fapw1Kl1Hp-QffaW_h_T3l88U8/, 'Toll Tags sheet ID is never hard-coded in the public repo');
  const ms = read('masterSearch.js');
  assert.match(ms, /data-ts-story/);
  assert.match(ms, /#\/tagTracker/);
});

test('EIR class shown as VC name; every step says from, to and source', async () => {
  const { vcName } = await import('../tag-story.js');
  assert.equal(vcName('4'), 'VC4');
  assert.equal(vcName('VC 20'), 'VC20');
  assert.equal(stockClass('4'), 'VC4/VC20');
  const st = await buildTagStory(BC, fullDeps()), sent = st.events.find((e) => e.kind === 'dispatch'); assert.equal(sent.from, 'Office stock'); assert.match(sent.to, /Ravi/); assert.equal(sent.src, 'Dispatch sheet'); assert.match(st.holder.who, /Ravi/);
});

test('toll data alone still gives the tag and a running status', async () => {
  const deps = { day, eirByVrn: () => [], stockByTag: () => ({ ff: null, gv: null }),
    eirByTags: () => new Map(), toll: ({ vrn }) => (vrn === 'RJ60CE6313' ? [{ tagId: TAG, vrn: 'RJ60CE6313', amount: 91840, txns: 3207, first: '2026-11-13', last: '2026-12-12' }] : []) };
  const st = await buildTagStory('RJ60CE6313', deps);
  assert.equal(st.tagId, TAG);
  assert.equal(st.now.tone, 'good');
  assert.match(st.now.text, /Running · last toll on 2026-12-12/);
  // by Tag ID, while EIR is still slow: toll decides, not "still loading"
  const slow = { day, eirByTags: () => new Promise(() => {}), toll: () => [{ tagId: TAG, amount: 10, txns: 1, first: '2026-12-01', last: '2026-12-01' }] };
  const st2 = await buildTagStory(TAG, slow, { timeoutMs: 50 });
  assert.equal(st2.sources.issued, 'slow');
  assert.equal(st2.now.tone, 'good');
});

test('a failing source is logged, and the EIR query lists each column once', async () => {
  const seen = [];
  await buildTagStory(TAG, { day, eirByTags: () => { throw new Error('COLUMN_ONLY_ONCE: L'); } }, { log: (e) => seen.push(e.message) });
  assert.deepEqual(seen, ['COLUMN_ONLY_ONCE: L']);
  const src = read('server.js');
  const fn = src.slice(src.indexOf('async function storyEirRows'), src.indexOf('async function storyEirByVrn'));
  assert.match(fn, /new Set\(Object\.values\(L\)/);
  assert.match(fn, /gvizPageQuick/);
  assert.doesNotMatch(fn, /gvizPageServer/);
  assert.match(src, /eirByTags: async \(tags\) => \{ const m = await storyEirByTags\(tags\)/);
  const scan = src.slice(src.indexOf('async function scanEirByTags'), src.indexOf('async function scanInfoServer'));
  assert.match(scan, /const cols = \[\.\.\.new Set\(/);
});

test('v3.125.1094 — the request, the courier and the delivered day join the journey; a chassis number is a vehicle query', async () => {
  const deps = { ...fullDeps(), parcel: (list) => (list[0].agent === 'Ravi' ? { no: 45, at: '2026-10-01', tags: 50, agent: 'Ravi', agentId: 'A1', ch: 'FF', sent: '2026-10-03', courier: 'DTDC', awb: 'D123', via: 'DTDC', status: 'delivered', delivered: '2026-10-06' } : null) };
  const st = await buildTagStory('608116-039-0744090', deps);
  const K = st.events.map((e) => e.kind);
  assert.ok(K.indexOf('request') >= 0 && K.indexOf('courier') > K.indexOf('request') && K.indexOf('delivered') > K.indexOf('courier'));
  const dl = st.events.find((e) => e.kind === 'delivered');
  assert.equal(dl.date, '2026-10-06'); assert.match(dl.detail, /3 days on the way/);
  assert.equal(st.parcel.awb, 'D123');
  assert.deepEqual(storyQuery('MA3EWDE1S00123456'), { kind: 'vrn', value: 'MA3EWDE1S00123456', chassis: true });
  assert.equal(storyQuery('34161FA8203286A2').kind, 'tag', 'a hex tag ID is never read as a chassis number');
});
