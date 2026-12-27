// v3.125.1047 — the button menu of the Telegram bot, its copy of the figures, the pictures and the files.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { createBotData, clsOf, inClass } from '../bot-data.js';
import { createMenu } from '../telegram-menu.js';
import { xlsxFile, pdfFile, grouped } from '../bot-files.js';
import { picture, textTable } from '../bot-picture.js';
import * as core from '../payout-core.js';
const T = '2026-12-20';
function make(o = {}) {
  let reads = 0, clock = Date.parse('2026-12-20T08:00:00Z'); const I = [['FF', '5001', '', 'RAJU SAIN', 'KOMAL SINGH', 'APN1', '4', '2026-12-10', 30], ['FF', '5001', '', 'RAJU SAIN', 'KOMAL SINGH', 'APN1', 'VC12', '2026-12-19', 10], ['GV', 'APS013441', '', 'MOHAN LAL', 'ASHOK SEN', '77', 'VC4', '2026-12-20', 5], ['FF', '5002', '', 'OLD MAN', 'APS', '', '20', '2026-11-05', 7]];
  const data = createBotData({ today: () => T, now: () => clock, loadIssue: async (a, b) => { reads++; return { rows: I.filter((r) => r[7] >= a && r[7] <= b), errs: o.errs || [] }; }, loadStock: async () => ({ rows: [['FF', '5001', 'RAJU SAIN', 'KOMAL SINGH', '', '4', 0], ['GV', 'APS013441', 'MOHAN LAL', 'ASHOK SEN', '77', '4', 2], ['FF', '5002', 'OLD MAN', 'APS', '', '20', 40], ['FF', '5002', 'OLD MAN', 'APS', '', '4', 2]], errs: [] }) });
  const M = { ym: '2026-11', label: 'November 2026', apn: { rows: [{ agentId: '5001', name: 'RAJU SAIN', payeeId: 'APN1', payeeName: 'KOMAL SINGH', pay_total: 40, gross: 5000, tds: 100, final: 4900 }] }, fnf: { rows: [{ payeeId: 'APN1', tlName: 'KOMAL SINGH', gross: 5000, tds: 100, final: 4900, releasing: 4900, remark: 'Processed', utr: 'U1' }] } };
  const menu = createMenu({ data, today: () => T, xlsx: xlsxFile, pdf: pdfFile, link: 'https://x', made: () => 'now', isDirect: (x) => !x.tlName || x.tlName === 'APS', mobile: async () => '', npci: async (L) => L.map((x) => ({ input: x, records: [{ npci_ExcCode: 'Active', TAGID: 'T1' }] })), requests: () => [], payout: { months: async () => [{ ym: '2026-11', label: 'November 2026' }], month: async (ym) => (ym === '2026-11' ? M : null), match: (m, w) => core.matchMonth(m.apn, m.fnf, w), status: core.statusOf } });
  return { menu, data, reads: () => reads, later: (ms) => { clock += ms; } };
}
const keys = (r) => (r.buttons || []).flat().map((b) => b.callback_data);
test('a greeting opens the menu; a typed number picks; every button leads somewhere and fits into a button', async () => {
  const { menu } = make(); for (const h of ['hii', 'Hello', 'नमस्ते', 'menu']) assert.equal((await menu.words(h, 'c')).buttons.flat().length, 10, h); assert.match((await menu.words('3', 'c')).text, /mahine/);
  const seen = new Set(['q:home']), todo = ['q:home']; while (todo.length) { const q = todo.pop(), r = await menu.press(q, 'c'); assert.ok(r && (r.text || r.file), q); if (r.pic) { assert.ok(r.text.length < 1000); for (const row of r.pic.rows) assert.equal(row.length, r.pic.cols.length, q); if (r.pic.total) assert.equal(r.pic.total.length, r.pic.cols.length, q); assert.ok(picture(r.pic).length > 500); } for (const k of keys(r)) { assert.ok(Buffer.byteLength(k) <= 64, k); if (k.startsWith('q:') && !seen.has(k) && seen.size < 700) { seen.add(k); todo.push(k); } } } assert.ok(seen.size > 150);
});
test('figures: classes, channels, days; one read is enough for many questions', async () => {
  const { menu, data, reads, later } = make(); let r = await data.issue('2026-12-01', T); assert.equal(r.total, 45); assert.deepEqual(r.cls, { VC4: 35, VC12: 10 }); assert.equal((await data.issue('2026-12-01', T, { src: 'GV' })).total, 5); assert.equal((await data.issue('2026-12-19', '2026-12-19')).total, 10); assert.equal((await data.issue('2026-11-01', '2026-11-30')).total, 7); assert.equal(reads(), 1); later(11 * 60e3); await data.issue('2026-12-01', T); assert.equal(reads(), 2);
  assert.equal(clsOf('4'), 'VC4'); assert.equal(clsOf('VC5+'), 'VC5+'); assert.equal(inClass('VC12', 'VC5+'), true); assert.equal(inClass('VC20', 'VC5+'), false);
  r = await menu.press('q:st:all', 'c'); assert.equal(r.pic.rows[0][0].v, 'VC4/VC20'); assert.equal(r.pic.rows[0][3], 44);
});
test('dispatch: no stock but working comes first, never with an end date; not working: who stopped', async () => {
  const { menu } = make(); let r = await menu.press('q:dp:hm:a:b', 'c'); assert.equal(r.pic.rows[0][1].v, 'RAJU SAIN'); assert.equal(r.pic.rows[0][6].v, 'Over'); assert.equal(r.pic.rows[0][8].v, 'No stock'); assert.equal(r.pic.rows[1][8].v, 'High');
  r = await menu.press('q:na:7:b', 'c'); assert.equal(r.pic.rows.length, 1); assert.equal(r.pic.rows[0][1].v, 'OLD MAN');
});
test('payout: month, list, one person, files', async () => {
  const { menu } = make(); assert.match((await menu.words('payout report chahiye', 'c')).text, /mahine/); assert.match((await menu.words('मुझे पेआउट चाहिए', 'c')).text, /Payout/); let r = await menu.words('november ka payout', 'c'); assert.match(r.text, /November/); await menu.press('q:pq:2026-11', 'c'); r = await menu.words('raju sain', 'c'); assert.match(r.text, /₹4,900/); r = await menu.press('q:po:last:a:x', 'c'); assert.match(r.file.name, /^Payout November 2026.*\.xlsx$/); assert.equal(r.file.body.subarray(0, 2).toString(), 'PK'); r = await menu.press('q:po:2026-11:a:p', 'c'); assert.equal(r.file.body.subarray(0, 5).toString(), '%PDF-');
});
test('typed questions: names, topics, unknown names; free talk is left to the AI', async () => {
  const { menu } = make(); assert.match((await menu.words('raju ka stock', 'c')).text, /RAJU SAIN/); assert.match((await menu.words('aaj kitne lage', 'c')).text, /Aaj/); assert.equal(await menu.words('kaise ho bhai', 'c'), null); assert.equal(await menu.words('uska stock', 'c'), null); assert.equal(await menu.words('zzzz ka stock', 'c'), null); assert.match((await menu.words('zzzz ka stock', 'c', null, true)).text, /nahi mila/); assert.match((await menu.words('komal singh', 'c')).text, /KOMAL SINGH/); assert.match((await menu.words('RJ14AB1234', 'c')).text, /NPCI/); assert.match((await menu.words('kaam nahi kar rahe agent', 'c')).text, /din se/);
});
test('incomplete data is said in plain words', async () => { const { menu } = make({ errs: ['FF: Invalid query NO_COLUMN'] }); const r = await menu.press('q:is:m0:all', 'c'); assert.match(r.text, /First Forward ka data abhi poora nahi aaya/); assert.doesNotMatch(r.text, /NO_COLUMN/); });
test('the picture is a whole PNG and the text table has equal columns', () => {
  const p = { title: 'A', cards: [['x', 1]], cols: [{ t: 'Agent', kind: 'name' }, { t: 'VC4' }], rows: [['राजू RAJU', 5], [{ v: 'B', s: 'id' }, 1234567]], total: ['T', 6] }, b = picture(p); let i = 8, z = null; while (i < b.length) { const n = b.readUInt32BE(i), t = b.toString('latin1', i + 4, i + 8); if (t === 'IDAT') z = b.subarray(i + 8, i + 8 + n); i += n + 12; } assert.equal(zlib.inflateSync(z).length, (b.readUInt32BE(16) * 3 + 1) * b.readUInt32BE(20));
  const L = textTable(p).split('\n'); assert.equal(L[0].indexOf('|'), L[2].indexOf('|')); assert.equal(grouped(1234567.5), '12,34,567.50');
});
test('server-only files are not served', () => { const s = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8').match(/BLOCKED_FILES = new Set\(\[[^\]]*/)[0]; for (const f of ['telegram-menu.js', 'bot-data.js', 'bot-files.js', 'bot-picture.js', 'bot-font.bin']) assert.ok(s.includes(`'${f}'`), f); });

test('a channel, a class, a time and a grouping typed in one line go straight to the answer', async () => {
  const { menu } = make(); const t = async (q) => (await menu.words(q, 'c')) || { text: 'null' };
  for (const q of ['aaj ki gv issuance', 'gv', 'aaj gv kitna laga', 'GV ka issuance aaj', 'जीवी का aaj इश्यू']) { const r = await t(q); assert.match(r.text, /Issuance · Aaj/, q); assert.match(r.text, /Total: \*5\*/, q); }
  let r = await t('gv stock'); assert.match(r.text, /\*2\*/); r = await t('ff stock agent wise'); assert.match(r.pic.sub, /First Forward · agent-wise/);
  r = await t('is mahine gv class wise'); assert.match(r.pic.sub, /GV Partner · class-wise/); r = await t('is mahine vc12 issuance tl wise'); assert.match(r.text, /Total: \*10\*/); assert.match(r.pic.sub, /TL-wise/);
  assert.match((await t('gv dispatch priority')).text, /priority/i); assert.match((await t('raju ka stock')).text, /RAJU SAIN/); assert.equal((await t('kaise ho bhai')).text, 'null');
});
