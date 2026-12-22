import test from 'node:test';
import assert from 'node:assert/strict';
import { signCopy, verifyCopy, toSend, forLive } from '../site-copy.js';
const S = 'a-long-shared-secret-123';
test('only a fresh, untouched message with the right secret is accepted', () => {
  const t = String(Date.now()), b = '{"requests":[]}', g = signCopy(S, t, b);
  assert.equal(verifyCopy(S, t, b, g), true);
  assert.equal(verifyCopy(S, t, b + ' ', g), false);
  assert.equal(verifyCopy('another-long-secret-456', t, b, g), false);
  assert.equal(verifyCopy('', t, b, signCopy('', t, b)), false);
  const old = String(Date.now() - 11 * 60e3); assert.equal(verifyCopy(S, old, b, signCopy(S, old, b)), false);
  for (const x of [undefined, '', 'zz', g.slice(1)]) assert.equal(verifyCopy(S, t, b, x), false);
});
test('only new requests of the copy are sent, once, without private fields', () => {
  const at = new Date().toISOString();
  assert.deepEqual(toSend([{ id: '12345', at, status: 'pending' }, { id: '1234', at }, { id: '12346', at, sentToLiveAt: at }, { id: '12347', at, status: 'rejected' }]).map((r) => r.id), ['12345']);
  assert.deepEqual(forLive({ id: '12345', ip: '1.2.3.4', submissionId: 'x', status: 'approved', note: 'n' }), { id: '12345', note: 'n' });
});
import { changesFor, mergeFromLive, revOf, forCopy } from '../site-copy.js';
const T = (m) => new Date(Date.now() - m * 60e3).toISOString();
test('live → copy: only what the copy has not seen, oldest first', () => {
  const a = { id: '1001', at: T(50), updatedAt: T(50) }, b = { id: '1002', at: T(5), updatedAt: T(5) }, c = { id: '1003', at: T(9), updatedAt: T(1), ip: '1.1.1.1' };
  assert.deepEqual(changesFor([c, a, b], '', []).rows.map((r) => r.id), ['1001', '1002', '1003']);
  assert.deepEqual(changesFor([c, a, b], revOf(b), [`1002@${revOf(b)}`]).rows.map((r) => r.id), ['1003']);
  assert.equal(changesFor([a, b, c], '', [], Date.now(), 2).more, true);
  assert.equal(forCopy(c).ip, undefined);
  const d = { ...b, sheetSync: { at: T(0) } }; assert.equal(changesFor([d], revOf(b), [`1002@${revOf(b)}`]).rows.length, 1);   // the sheet entry was confirmed later
});
test('live → copy: a request never moves backwards and its entry is never made twice', () => {
  const mine = { id: '1', at: T(60), status: 'pending', updatedAt: T(60), rows: [] };
  const live = { ...mine, status: 'approved', updatedAt: T(5), sheetSync: { at: T(4) }, sheetApprovalSync: { at: T(4) }, sheetPartsDone: { ff: true } };
  const m = mergeFromLive(mine, live); assert.equal(m.status, 'approved'); assert.ok(m.sheetApprovalSync); assert.equal(mergeFromLive(m, live), null);
  assert.equal(mergeFromLive({ ...mine, status: 'dispatched', updatedAt: T(9) }, { ...live, updatedBy: 'google-sheet' }).status, 'dispatched');
  assert.equal(mergeFromLive({ ...mine, status: 'rejected' }, live), null);
  assert.equal(mergeFromLive({ ...mine, status: 'approved', updatedAt: T(9) }, { ...mine, status: 'pending', updatedAt: T(1) }).status, 'approved');
  assert.equal(mergeFromLive({ ...mine, status: 'approved', updatedAt: T(9) }, { ...mine, status: 'rejected', updatedAt: T(1) }).status, 'approved');
  assert.equal(mergeFromLive({ ...mine, status: 'approved', updatedAt: T(9), adminNote: 'x' }, { ...live, updatedBy: 'google-sheet', adminNote: '' }).adminNote, 'x');
  assert.equal(mergeFromLive(mine, { ...live, sheetSync: { at: T(4), error: 'no' }, sheetApprovalSync: undefined, sheetPartsDone: undefined }).sheetSync, undefined);
});
import { statesToSend, stateFor, mergeState, stateKey, sameAsLive } from '../site-copy.js';
test('copy → live: which states are sent', () => {
  const r = (o) => ({ id: '1001', at: T(90), status: 'dispatched', updatedAt: T(5), updatedBy: 'admin', rows: [], ...o });
  const ids = (l) => statesToSend(l).map((x) => x.id);
  assert.deepEqual(ids([r(), r({ id: '1002', status: 'approved' }), r({ id: '1003', status: 'pending' }), r({ id: '1004', status: 'rejected', updatedAt: T(9) })]), ['1004', '1001']);
  const a = r(); a.stateSent = stateKey(a); assert.deepEqual(ids([a]), []); assert.deepEqual(ids([{ ...a, updatedAt: T(1), courier: 'DTDC' }]), ['1001']);
  assert.deepEqual(ids([{ ...a, status: 'approved', updatedAt: T(1) }]), ['1001']);   // undo by hand
  assert.deepEqual(ids([r({ id: '12345' }), r({ id: '12346', sentToLiveAt: T(6) })]), ['12346']);   // the request itself first
});
test('copy → live: applied once, never over a later change made by hand there', () => {
  const live = { id: '1001', at: T(90), status: 'approved', updatedAt: T(3), updatedBy: 'google-sheet', rows: [{ agentId: 'A', cls: 'VC4', approved: 10 }], total: 10, sheetSync: { at: T(3) } };
  const mac = { ...live, status: 'dispatched', updatedAt: T(5), updatedBy: 'admin', dispatchedAt: T(5), courier: 'DTDC', rows: [{ agentId: 'A', cls: 'VC4', approved: 8 }] };
  const m = mergeState(live, stateFor(mac));
  assert.equal(m.result, 'applied'); assert.equal(m.next.status, 'dispatched'); assert.equal(m.next.courier, 'DTDC'); assert.equal(m.next.total, 8); assert.equal(m.next.rows[0].requested, 10);
  assert.ok(m.next.updatedAt > live.updatedAt); assert.equal(mergeState(m.next, stateFor(mac)).result, 'same');
  assert.equal(mergeState({ ...live, updatedBy: 'admin' }, stateFor(mac)).result, 'kept');
  assert.equal(mergeState({ ...live, updatedBy: 'admin', updatedAt: T(9) }, stateFor(mac)).next.status, 'dispatched');
  const undo = { ...mac, status: 'approved', updatedAt: T(1) }; assert.equal(mergeState(m.next, stateFor(undo)).next.status, 'approved');
  assert.equal(mergeState({ ...live, status: 'rejected', updatedAt: T(9) }, stateFor(undo)).next.status, 'pending');
  assert.equal(mergeState(live, { ...stateFor(mac), updatedAt: new Date(Date.now() + 36e5).toISOString() }).result, 'bad');
  assert.equal(mergeState(live, { ...stateFor(mac), status: 'x' }).result, 'bad');
  // echo of the applied state does not start another round
  assert.equal(sameAsLive(mac, m.next), true); const back = mergeFromLive({ ...mac, liveRev: '' }, forCopy(m.next)); assert.equal(back.status, 'dispatched');
});
