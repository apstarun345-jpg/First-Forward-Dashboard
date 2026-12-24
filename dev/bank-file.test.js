import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildStockAgeIndex } from '../stock-age.js';
import { createKeeper, excel } from '../mac-keeper.js';
import { asBarcode, asTag, asVrn, asDay, tablesOf, understand } from '../bank-file.js';
import { xlsxMatrices } from '../address-import.js';
const ff = (n, agentId, agentName, tl) => ({ tagId: `34161FA${String(n).padStart(8, '0')}`, barcode: `608116-020-${String(n).padStart(7, '0')}`, cls: 'VC4', agentName, agentId, tl, agentDate: '2026-12-01' });
const span = (a, n, f) => Array.from({ length: n }, (_, i) => f(a + i)), bc = (n) => `608116-020-${String(n).padStart(7, '0')}`;
test('values are known by how they look', () => {
  assert.deepEqual([asBarcode('608116-020-0357262'), asBarcode('6081160200357262'), asBarcode('6.081160200357262E+15'), asBarcode('6.08116E+15'), asBarcode('9876543210')], ['6081160200357262', '6081160200357262', '6081160200357262', '', '']);
  assert.deepEqual([asTag('34161fa820328ab0'), asVrn('RJ 14 AB 1234'), asVrn('22BH1234AA'), asVrn('HELLO'), asDay('24-12-2026'), asDay('24/Dec/26'), asDay('46380'), asDay('12')], ['34161FA820328AB0', 'RJ14AB1234', '22BH1234AA', '', '2026-12-24', '2026-12-24', '2026-12-24', '']);
});
test('a file dropped into the folder is read once, gets a report, and is not changed', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bank-')), drop = path.join(dir, 'rep', 'Bank files'), said = []; let t = Date.parse('2026-12-24T04:00:00Z'), sold = new Set();
  const index = () => buildStockAgeIndex({ ffRows: [...span(1, 100, (n) => ff(n, '111', 'RAVI', 'SHARMA UMESH')), ...span(201, 60, (n) => ff(n, '222', 'DIRECT ONE', 'APS')), ...span(301, 40, (n) => ff(n, '5845036', 'ApnaPayment', ''))].filter((r) => !sold.has(r.barcode)), gvRows: [], officeKeys: ['5845036', 'ApnaPayment', 'ApnaPayment Pvt. Ltd.'] });
  const agents = [['111', 'RAVI', 'SHARMA UMESH'], ['222', 'DIRECT ONE', '']].map(([id, name, tl]) => ({ ch: 'ff', agentId: id, agentName: name, tlName: tl, direct: !tl }));
  const issued = [{ d: '2026-12-25', ch: 'ff', t: '34161FA00000205', b: '', c: 'VC20', id: '222', name: 'DIRECT ONE', tl: '', v: 'RJ14AB1234' }];
  const k = createKeeper({ dir, reports: path.join(dir, 'rep'), now: () => t, uptime: () => 5000, stock: () => ({ index: index(), at: t }), refreshStock() {}, isDirect: (r) => !r.tlName || r.tlName === 'APS', limits: () => ({ VC4: 1000 }), brand: () => 'T', issued: async (a, b) => ({ errors: [], rows: issued.filter((r) => r.d >= a && r.d <= b) }), agents: async () => agents, plan: () => ({ agents: [], tls: [] }),
    runOut: () => ({ days: 30, lead: 7, partial: false, rows: [{ cls: 'VC4', office: 40, limit: 1000, perDay: 20, days: 2, state: 'now', qty: 1700, order: '2026-12-24' }] }),
    site: () => ({ items: new Map(), requests: [], deleted: [] }), apply() {}, addRequests: async () => 0, notify: (x) => said.push(x), look: async () => ({ online: true, ok: true, ms: 100 }), open() {}, readXls: async () => ({ sheets: [] }) });
  await k.tick(); assert.equal(said.filter((x) => /Order office stock/.test(x.title)).length, 1);
  t += 864e5; sold = new Set([bc(205)]); await k.tick(); assert.equal(said.filter((x) => /Order office stock/.test(x.title)).length, 1, 'said once');
  const input = await excel([{ name: 'S', header: ['Bank statement', '', '', ''], rows: [['Sr No', 'Serial Number', 'Txn Date', 'Commission Amt'], [1, bc(5), '24-12-2026', 10.5], [2, bc(205), '25-12-2026', 20], [3, bc(305), '25-12-2026', 5], [4, bc(5), '25-12-2026', 10.5], [5, bc(9999), '25-12-2026', 1], ['', 'TOTAL', '', 47]] }]);
  await fs.writeFile(path.join(drop, 'IDFC Dec.xlsx'), input); t += 60e3; await k.tick(); assert.equal((await k.status()).bank.length, 0, 'may still be copying'); t += 60e3; await k.tick();
  const s = await k.status(), r = s.bank[0]; assert.equal(r.err, undefined); assert.deepEqual([r.facts.rows, r.facts.stock, r.facts.office, r.facts.issued, r.facts.lost, r.facts.twice, r.facts.sums], [5, 2, 1, 1, 1, 1, [['Commission Amt', 47]]]);
  const f = await k.api('GET', 'bankfile', new URLSearchParams({ n: r.out }), {}), M = xlsxMatrices(f.file), row = M[3].find((x) => String(x[1]).endsWith('0000205')); assert.deepEqual([row[4], row[5], row[10], row[11]], ['Issued', 'DIRECT ONE', '2026-12-25', 'RJ14AB1234'], 'a barcode sold since yesterday is found through yesterday\'s stock');
  if (process.env.KEEP) await fs.writeFile('/tmp/bank-report.xlsx', f.file);
  assert.ok(input.equals(await fs.readFile(path.join(drop, 'IDFC Dec.xlsx')))); t += 60e3; await k.tick(); t += 60e3; await k.tick(); assert.equal((await k.status()).bank.length, 1);
  const up = (n, text) => k.api('POST', 'bank', new URLSearchParams(), { name: n, data: Buffer.from(text).toString('base64') });
  const a = (await up('../../agents.csv', 'Agent ID,Payout\n111,"1,000"\n222,500\n999,5\n')).one; assert.deepEqual([a.n, a.facts.hasTag, a.facts.agents, a.facts.noAgent, a.facts.sums], ['agents.csv', false, 2, 1, [['Payout', 1505]]]);
  assert.match((await up('x.csv', 'a,b\nhello,world\n')).one.err, /No barcode/); assert.match((await up('y.csv', 'Barcode,Date\n6.08116E+15,1\n6.08116E+15,2\n')).one.err, /cut off/);
  await assert.rejects(up('x.exe', 'a'), /Excel or CSV/); await assert.rejects(k.api('GET', 'bankfile', new URLSearchParams({ n: '../keeper.json' }), {}), /does not exist/);
});
test('a web page named .xls is read too', async () => {
  const [m] = await tablesOf('a.xls', Buffer.from('<html><table><tr><th>Tag ID</th></tr><tr><td>34161FA820328AB0</td></tr></table>')), u = understand(m, { ids: new Map(), names: new Map() });
  assert.deepEqual([u.head, u.rows.length, u.col.tag], [['Tag ID'], 1, 0]);
});
