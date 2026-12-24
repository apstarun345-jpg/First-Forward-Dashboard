import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import { isTwin, lostOf, inboxOf, answerFor, planFor, setNumbers, askList } from '../req-inbox.js';
const now = Date.now(), at = (s) => new Date(now - 3600e3 + s * 1000).toISOString();
const R = (id, s, name, qty, more = {}) => ({ id, at: at(s), updatedAt: at(s), updatedBy: 'public-link', status: 'pending', byName: 'Bhomesh', agent: { agentId: name.length + '00', name }, itemName: 'FASTag', rows: [{ cls: 'VC4', approved: qty, requested: qty }], sentToLiveAt: at(s), ...more });
test('24 Dec: the same submission under two numbers', () => {
  const lost = R('6083', 0, 'NIRMAL', 15, { no: 321 }), kept = R('3003', 88, 'NIRMAL', 15, { no: 322 }), v = R('3050', 270, 'VIKASHX', 50, { no: 323 }), mine = R('54321', 300, 'LOCAL', 5, { no: 324, sentToLiveAt: '' });
  const live = [{ ...kept, no: 321, submissionId: 'a'.repeat(20) }, { ...v, no: 322 }]; let mac = [lost, kept, v, mine];
  const ans = answerFor(live, askList(mac)); assert.deepEqual(ans, { 6083: 0, 3003: 321, 3050: 322 });
  const pl = planFor(mac, ans); assert.deepEqual([pl.drop, pl.back.length], [['6083'], 0]); mac = mac.filter((r) => !pl.drop.includes(r.id)); setNumbers(mac, pl.no); assert.deepEqual(mac.map((r) => r.no), [321, 322, 324]); assert.equal(setNumbers(mac, pl.no), 0);
});
test('a lost request without a twin goes back; a changed one is never dropped; deleted ones stay deleted', () => {
  const a = R('6083', 0, 'NIRMAL', 15), b = R('3003', 88, 'NIRMAL', 15);
  assert.deepEqual(planFor([a], answerFor([], ['6083'])).back.map((r) => r.id), ['6083']); assert.deepEqual(planFor([{ ...a, status: 'approved' }, b], { 6083: 0, 3003: 5 }).drop, []); assert.deepEqual(planFor([a], answerFor([], ['6083'], new Set(['6083']))), { drop: [], back: [], no: new Map() });
});
test('twins: same submission only', () => {
  const a = R('1', 0, 'NIRMAL', 15); assert.equal(isTwin(a, R('2', 60, 'NIRMAL', 15)), true); assert.equal(isTwin(a, R('2', 60, 'NIRMAL', 20)), false); assert.equal(isTwin(a, R('2', 1200, 'NIRMAL', 15)), false); assert.equal(isTwin(a, R('2', 60, 'NIRMALA', 15)), false);
  assert.equal(isTwin({ ...a, submissionId: 'x' }, R('2', 60, 'NIRMAL', 15, { submissionId: 'y' })), false);
});
test('inbox: what the server before took comes in once', () => {
  const box = inboxOf([R('6083', 0, 'NIRMAL', 15), R('7000', 5, 'OTHERS', 9)], now); assert.deepEqual(lostOf([], box).map((r) => r.id), ['6083', '7000']); assert.deepEqual(lostOf([R('3003', 88, 'NIRMAL', 15)], box).map((r) => r.id), ['7000']); assert.deepEqual(lostOf([], box, (r) => r.id === '7000').map((r) => r.id), ['6083']);
  const s = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8'); assert.match(s, /Promise\.any\(\[small, persist\('notify'\)\]\)/); assert.match(s, /'req-inbox\.js', 'site-copy\.js'/);
});
