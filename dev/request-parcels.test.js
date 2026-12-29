// v3.125.1066 — courier status and tracking number of a tag request, looked up in both courier sheets
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchParcels } from '../sheet-guard.js';
const now = Date.parse('2026-12-29T10:00:00Z');
const row = (a, mobile, date, x = {}) => ({ sheet: 'dtdc', awb: a, mobile, date, name: 'RAVI', pin: '302001', place: 'JAIPUR', courier: 'DTDC', status: 'way', ym: date.slice(0, 7), ...x });
const req = (id, mobile, at, sent, x = {}) => ({ id, status: 'dispatched', at: `${at}T05:00:00Z`, ...(sent ? { dispatchedAt: `${sent}T09:00:00Z` } : {}), agent: { name: 'Ravi Kumar', mobile, pincode: '302001', ...(x.agent || {}) }, ...(({ agent, ...o }) => o)(x) });
const go = (q, r) => matchParcels(q, r, now);

test('by mobile number, however it is written, with courier, number, day and status', () => {
  const v = go([req('1', '+91 90000 00001', '2026-12-26', '2026-12-27')], [row('W1', '9000000001', '2026-12-27', { status: 'out' })]).get('1');
  assert.deepEqual([v.c, v.a, v.d, v.s, v.l, v.by, v.sh, v.x.length], ['DTDC', 'W1', '2026-12-27', 'out', 'Out for delivery', 'mobile', 'DTDC', 0]);
});
test('an older parcel of the same agent is never shown for a new request', () => {
  const v = go([req('1', '9000000001', '2026-12-26', '2026-12-27')], [row('OLD', '9000000001', '2026-12-04', { status: 'delivered' })]).get('1');
  assert.equal(v.s, 'missing'); assert.equal(v.a, '');
});
test('two requests, two parcels: each gets its own', () => {
  const m = go([req('a', '9000000001', '2026-12-10', '2026-12-10'), req('b', '9000000001', '2026-12-20', '2026-12-21')], [row('W2', '9000000001', '2026-12-21'), row('W1', '9000000001', '2026-12-11', { status: 'delivered' })]);
  assert.deepEqual([m.get('a').a, m.get('b').a], ['W1', 'W2']);
});
test('two requests in one parcel both show it, but a parcel of long before is not lent', () => {
  const m = go([req('a', '9000000001', '2026-12-19', '2026-12-21'), req('b', '9000000001', '2026-12-20', '2026-12-21')], [row('W1', '9000000001', '2026-12-21')]); assert.deepEqual([m.get('a').a, m.get('b').a], ['W1', 'W1']);
  const n = go([req('a', '9000000001', '2026-12-18', '2026-12-18'), req('b', '9000000001', '2026-12-18', '2026-12-27')], [row('W1', '9000000001', '2026-12-18')]); assert.equal(n.get('a').a, 'W1'); assert.equal(n.get('b').s, 'missing');
});
test('two parcels of the same day are both told', () => {
  const v = go([req('1', '9000000001', '2026-12-26', '2026-12-27')], [row('W1', '9000000001', '2026-12-27'), row('W2', '9000000001', '2026-12-27')]).get('1');
  assert.deepEqual([v.a, ...v.x.map((x) => x.a)].sort(), ['W1', 'W2']);
});
test('name and pincode only when the sheet has no mobile, and never when two agents fit', () => {
  const r = [row('W1', '', '2026-12-27')];
  assert.equal(go([req('1', '9000000001', '2026-12-26', '2026-12-27')], r).get('1').by, 'name');
  assert.equal(go([req('1', '9000000001', '2026-12-26', '2026-12-27')], [row('W1', '9111111111', '2026-12-27')]).get('1').s, 'missing');
  assert.equal(go([req('1', '9000000001', '2026-12-26', '2026-12-27'), req('2', '9000000002', '2026-12-26', '2026-12-27')], r).get('1').s, 'missing');
});
test('stuck, returned, cancelled', () => {
  const st = (s, d) => go([req('1', '9000000001', d, d)], [row('W1', '9000000001', d, { status: s })]).get('1');
  assert.equal(st('way', '2026-12-23').l, 'Stuck for 6 days'); assert.equal(st('back', '2026-12-23').l, 'Returned'); assert.equal(st('delivered', '2026-12-23').t, 'green'); assert.equal(st('cancelled', '2026-12-23').s, 'missing');
});
test('a number typed by the admin counts first', () => {
  const r = [row('W1', '9000000001', '2026-12-27'), row('X9', '9222222222', '2026-12-25', { status: 'delivered' })], q = (t) => req('1', '9000000001', '2026-12-26', '2026-12-27', { trackingNo: t, courier: 'Trackon' });
  assert.deepEqual([go([q('x9')], r).get('1').a, go([q('x9')], r).get('1').s], ['X9', 'delivered']); const n = go([q('T-5')], r).get('1'); assert.deepEqual([n.a, n.c, n.s, n.by], ['T-5', 'Trackon', 'none', 'hand']);
});
test('silent where nothing can be said: pending, old, by bus; approved only when a parcel is there', () => {
  const m = go([req('p', '9000000001', '2026-12-26', '', { status: 'pending' }), req('o', '9000000003', '2026-12-01', '2026-12-02'), req('b', '9000000004', '2026-12-26', '2026-12-27', { courier: 'By BUS' }), req('a', '9000000005', '2026-12-26', '', { status: 'approved', approvedAt: '2026-12-27T05:00:00Z' }), req('c', '9000000006', '2026-12-26', '', { status: 'approved', approvedAt: '2026-12-27T05:00:00Z' })], [row('W5', '9000000005', '2026-12-28')]);
  assert.deepEqual([...m.keys()], ['a']);
});
