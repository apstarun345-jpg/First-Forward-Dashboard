/* AI Business Analyst → Overview boxes: every agent in one box, TLs by ID, stock rows given to one agent only */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'aiAnalyst.js'), 'utf8');
function load() {
  const FF = { util: { esc: String, clean: (v) => String(v == null ? '' : v).trim(), fmt: String, $: () => null }, model: {}, store: {}, gv: {}, charts: {}, config: {}, pages: {} };
  new Function('window', 'FF', src)({ FF }, FF); return FF.aiAnalyst;
}
const P = (o) => ({ name: 'x', id: '', tl: '', direct: false, fk: false, cur: 0, last: 0, m2: 0, m3: 0, proj: o.cur || 0, stock: 0, ...o });
test('boxOf: growth, falls, new, came back and the inactive months', () => {
  const { boxOf } = load();
  const b = (cur, last, proj, m2 = 0, m3 = 0, stock = 0) => boxOf({ cur, last, proj, m2, m3, stock });
  assert.deepEqual([b(1, 100, 130), b(1, 100, 105), b(1, 100, 100), b(1, 100, 95), b(1, 100, 71), b(1, 100, 70)], ['H', 'G', 'S', 'D', 'D', 'X']);
  assert.deepEqual([b(5, 0, 5), b(5, 0, 5, 0, 2), b(0, 9, 0), b(0, 0, 0, 3), b(0, 0, 0, 0, 3), b(0, 0, 0, 0, 0, 7), b(0, 0, 0)], ['N', 'B', '0', '1', '2', '3', '']);
});
test('boardOf: TLs are counted by TL ID, and a TL whose team works is not stopped', () => {
  const { boardOf } = load();
  const tlInfo = new Map([['OLD NAME', { id: 'APS1' }], ['NEW NAME', { id: 'APS1' }]]);
  const people = [P({ name: 'New Name', id: 'APS1', tl: 'New Name', stock: 500 }), P({ name: 'A', id: 'A1', tl: 'New Name', cur: 40, last: 20, proj: 60 }), P({ name: 'B', id: 'B1', tl: 'Old Name', last: 5, stock: 3 }),
    P({ name: 'C', id: 'C1', tl: 'Quiet', stock: 9 }), P({ name: 'D', id: 'D1', direct: true, cur: 2, last: 2, proj: 2 })];
  const b = boardOf({ channels: { gv: { people, tlInfo, hasStock: true } } });
  assert.equal(b.people.length, 5); assert.equal(b.tls.length, 2);
  const t = b.tls.find((x) => x.id === 'APS1');
  assert.deepEqual([t.name, t.agents, t.active, t.state, t.stock, t.idleStock], ['New Name', 3, 2, 'w', 503, 3], 'the TL\'s own ID is active because the team is');
  assert.equal(b.people[0].ownId, true); assert.equal(b.people[0].box, 'H', 'judged by the team: 25 last month, 60 projected');
  assert.deepEqual([b.people[0].v.cur, b.people[0].v.last, b.people[0].v.stock, b.people[0].stock], [40, 25, 503, 500]); assert.equal(b.tls.find((x) => x !== t).state, 's');
});
test('boardOf: a namesake of the TL with another ID stays an agent', () => {
  const { boardOf } = load();
  const people = [P({ name: 'Vijay Kumar', id: 'APS1', tl: 'Vijay Kumar', cur: 9, last: 9, proj: 9 }), P({ name: 'Vijay Kumar', id: 'APS2', tl: 'Vijay Kumar', stock: 4 })];
  const b = boardOf({ channels: { gv: { people, tlInfo: new Map([['VIJAY KUMAR', { id: 'APS1' }]]), hasStock: true } } });
  assert.deepEqual(b.people.map((e) => [e.ownId, e.box]), [[true, 'S'], [false, '3']]);
});
test('classStock: a namesake with another ID never gets the stock', () => {
  const { classStock } = load();
  const a = P({ ch: 'gv', name: 'Amit Kumar', id: 'APS1', stock: 5 }), f = P({ ch: 'ff', name: 'RAJ', id: '537', stock: 4 });
  const m = classStock([a, f], { gv: [{ agentId: 'APS1', agentName: 'Amit Kumar', cls: 'VC20', n: 2 }, { agentId: 'APS1', agentName: 'Amit Kumar', cls: 'VC4', n: 3 }, { agentId: 'APS2', agentName: 'Amit Kumar', cls: 'VC4', n: 99 }], ff: [{ agentId: '411', agentName: 'Raj', cls: 'VC5', n: 4 }] });
  assert.deepEqual(m.get(a), { VC4: 5 }); assert.deepEqual(m.get(f), { VC5: 4 });
});
test('TL only: one row for each TL, no agent of a team, and the totals of the teams', () => {
  const { tlUnits } = load();
  const people = [P({ name: 'UMESH US', id: '41110975', tl: 'Umesh', cur: 0, stock: 60 }), P({ name: 'Umesh', id: '900', tl: 'Umesh', stock: 5 }), P({ name: 'PRAKHAR US', id: 'A1', tl: 'Umesh', cur: 40, last: 20, proj: 44, stock: 9, vc4: 40 }), P({ name: 'IDLE', id: 'A2', tl: 'Umesh', stock: 7 }),
    P({ name: 'X', id: 'X1', tl: 'No Own Row', cur: 3, last: 3, proj: 3 }), P({ name: 'Lost', id: 'L1', tl: '', cur: 2, proj: 2 }), P({ name: 'Dir', id: 'D1', direct: true, cur: 5, proj: 5 })];
  const u = tlUnits({ channels: { ff: { people, hasStock: true } } });
  assert.deepEqual(u.map((x) => x.name).sort(), ['No Own Row', 'Umesh'], 'the name of the TL, not of the stock ID'); const t = u.find((x) => x.name === 'Umesh');
  assert.deepEqual([t.id, t.cur, t.last, t.stock, t.ownStock, t.vc4, t.team.agents, t.box], ['41110975', 40, 20, 81, 65, 40, 4, 'H']);
});
