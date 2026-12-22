import test from 'node:test';
import assert from 'node:assert/strict';
import { collect, plan, write, digestOf, sharedSetting } from '../live-sync.js';
const U = (n, o) => ({ username: n, name: n, role: 'user', approved: true, permissions: ['home'], password: 'h', ...o });
const src = (o = {}) => ({ settings: { brand: 'A', gv: { master: { tab: 'x' }, y: 1 }, features: { a: true, otp2fa: true }, targets: [{ ym: '2026-12', key: 'k1', target: 5 }], tabs: [{ id: 'q' }], updatedAt: 'z', __tagDataBackup: 1, bootTimes: [1] }, users: [U('admin', { role: 'admin', lastLoginAt: 'x' }), U('emp')], work: { notes: [{ id: 'n1', text: 't' }], views: [], addressBook: { 'gv|id:1': { agent: 'A', mobile: '99', pendingSync: true } }, addressDeleted: {} }, watch: { tg: { mode: 'off' } }, resets: [], deleted: new Set(['1001']), addrSheet: new Map([['gv|id:1', { agent: 'Old', address: 'Jaipur' }], ['ff|id:2', { agent: 'B' }]]), tih: null, ...o });
const H = (m) => Object.fromEntries([...m].map(([k, i]) => [k, i.h])), K = (...p) => JSON.stringify(p), G = { groups: { a: true, h: true } };
const baseOf = (m) => Object.fromEntries([...m].map(([k, i]) => [k, [i.h, i.h]]));
test('server notes, sign-in traces and the quiet switches are not shared', () => {
  const m = collect(src());
  for (const k of [K('s', 'updatedAt'), K('s', '__tagDataBackup'), K('s', 'bootTimes'), K('s', 'features', 'otp2fa')]) assert.equal(m.has(k), false, k);
  assert.equal(m.get(K('u', 'admin')).v.lastLoginAt, undefined); assert.equal(sharedSetting('__proto__'), false);
  assert.deepEqual([m.get(K('a', 'gv|id:1')).v.agent, m.get(K('a', 'gv|id:1')).v.address], ['A', 'Jaipur']);
});
test('a change goes to the other side, whichever side it was made on', () => {
  const a = src(), b = src(), base = baseOf(collect(a));
  a.settings.gv = { ...a.settings.gv, y: 2 }; a.users = [a.users[0], U('new')]; b.settings.brand = 'B'; b.work.notes = [{ id: 'n1', text: 'changed' }, { id: 'n2' }];
  const p = plan(collect(a), H(collect(b)), base, G);
  assert.deepEqual(p.push.sort(), [K('s', 'gv', 'y'), K('u', 'new')].sort()); assert.deepEqual(p.dropThere, [K('u', 'emp')]);
  assert.deepEqual(p.pull.sort(), [K('s', 'brand'), K('w', 'notes', '#', 'n1'), K('w', 'notes', '#', 'n2')].sort());
  const mb = collect(b), ma = collect(a); for (const k of p.pull) assert.ok(write(a, k, mb.get(k).v), k); for (const k of p.push) assert.ok(write(b, k, ma.get(k).v), k); for (const k of p.dropThere) assert.ok(write(b, k, undefined));
  assert.equal(digestOf(collect(a)), digestOf(collect(b)));
});
test('changed on both: the live one stays; changed against deleted: nothing is lost', () => {
  const a = src(), b = src(), base = baseOf(collect(a)); a.settings.brand = 'M'; b.settings.brand = 'L'; a.users = [a.users[0]]; b.users = [b.users[0], U('emp', { name: 'x' })];
  const p = plan(collect(a), H(collect(b)), base, G); assert.deepEqual(p.clash, [K('s', 'brand')]); assert.ok(p.pull.includes(K('u', 'emp'))); assert.equal(p.dropThere.length, 0);
});
test('empty data on one side deletes nothing on the other', () => {
  const many = [U('admin', { role: 'admin' }), ...['a', 'b', 'c', 'd'].map((x) => U(x))], a = src({ users: many }), base = baseOf(collect(a)), b = src({ users: many.slice(0, 1) });
  const p = plan(collect(a), H(collect(b)), base, G); assert.deepEqual([p.dropHere, p.held], [[], ['u']]);
  const q = plan(collect(src({ addrSheet: null })), H(collect(src())), baseOf(collect(src())), { groups: { a: false, h: false } }); assert.equal(q.pull.length + q.push.length + q.dropThere.length, 0);
});
test('old deletes are not repeated at the start, new ones are; other keys are refused', () => {
  const k = K('d', '1001'), m = collect(src()), r = collect(src({ deleted: new Set() }));
  assert.equal(plan(m, H(r), {}, { ...G, first: true }).push.includes(k), false);
  assert.equal(plan(m, H(r), baseOf(r), G).push.includes(k), true);
  const to = src(); for (const [x, v] of [[K('s', '__x'), 1], [K('s', 'features', 'otp2fa'), true], [K('s', 'gv', '__proto__'), {}], [K('u', 'emp'), U('other')], [K('u', 'emp'), { ...U('emp'), role: 'root' }], [K('u', 'admin'), undefined], [K('w', 'tagRequests'), {}], ['x', 1]]) assert.equal(write(to, x, v), '', x);
  assert.equal(write(to, K('u', 'admin'), U('admin')), ''); assert.equal(to.users[0].role, 'admin');   // never without an admin
});
