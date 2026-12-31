// v3.125.1087 — a repeated material / device request is found at any age, and stays found after the 500-request limit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { itemsOf, lineOf, mergeLines, addSheetLines, linesFromSheet, historyIndex, repeatOf, repeatText, sameAgent } from '../item-history.js';
const req = (id, at, o = {}) => ({ id, at, status: 'dispatched', agent: { agentId: '100', name: 'Rahul', mobile: '9876500001', channel: 'ff' }, rows: [], itemName: 'Matarial', matUnits: [{ item: 'Umbrella', qty: 2 }], ...o });
const rep = (r, list) => repeatOf(r, historyIndex(mergeLines([], list)));
test('the same item years later is a repeat; another item is not', () => {
  const old = req('1001', '2023-01-05T05:00:00Z'), now = req('1002', '2026-12-31T05:00:00Z', { status: 'pending' });
  const x = rep(now, [old, now]); assert.equal(x.n, 2); assert.equal(x.items[0].qty, 2); assert.equal(repeatText(x), 'Umbrella (2nd time)');
  assert.equal(rep(old, [old, now]), null);
  assert.equal(rep({ ...now, matUnits: [{ item: 'Bag', qty: 1 }] }, [old]), null);
  assert.equal(rep({ ...now, matUnits: [{ item: ' umbrella ', qty: 1 }, { item: 'Bag', qty: 1 }] }, [old]).items.length, 1);
});
test('any biometric device again is a repeat; plain FASTag never', () => {
  const d = req('1', '2025-01-01T00:00:00Z', { itemName: 'Biomatric Device', matUnits: undefined, bioUnits: [{ device: 'Morpho L1', serial: 'A1' }] });
  assert.equal(rep({ ...d, id: '2', at: '2026-01-01T00:00:00Z', itemName: 'FASTag + Biomatric Device', bioUnits: [{ device: 'Mantra L1', serial: 'B1' }] }, [d]).n, 2);
  assert.equal(lineOf(req('3', '2026-01-01T00:00:00Z', { itemName: 'FASTag', matUnits: undefined })), null);
});
test('agents are told apart by ID, else by mobile / name', () => {
  const a = (i, n, m, c = 'ff') => ({ i, n, m, c });
  assert.ok(!sameAgent(a('1', 'ravi', '9000000001'), a('2', 'ravi', '9000000001')));
  assert.ok(sameAgent(a('1', 'ravi', '9000000001'), a('', 'ravi k', '9000000001')));
  assert.ok(sameAgent(a('1', 'ravi', '9000000001'), a('7', 'ravi', '9000000001', 'gv')));
  assert.ok(!sameAgent(a('1', 'ravi', '9000000001'), a('', 'ravi', '9000000002')));
});
test('the line survives after the request itself is gone; a deleted request does not count', () => {
  const lines = JSON.parse(JSON.stringify(mergeLines([], [req('1', '2024-01-01T00:00:00Z')])));
  const now = req('2', '2026-12-31T00:00:00Z');
  assert.equal(repeatOf(now, historyIndex(mergeLines(lines, [now]))).n, 2);
  assert.equal(repeatOf(now, historyIndex(mergeLines(lines, [now], (id) => id === '1'))), null);
  // a request number given out again keeps both lines
  assert.equal(mergeLines(lines, [req('1', '2026-05-01T00:00:00Z')]).length, 2);
});
test('an item the admin held or rejected still counts as asked', () => {
  const r = req('1', '2025-01-01T00:00:00Z', { itemName: 'FASTag', matUnits: undefined, itemAsked: { matUnits: [{ item: 'Bag', qty: 3 }] }, itemReview: { mat: 'no' } });
  assert.deepEqual(itemsOf(r), [{ key: 'mat:bag', n: 'Bag', q: 3, r: 'no' }]);
});
test('sheet rows fill in older requests and never double one', () => {
  const v = [['Date', 'Request ID', 'Agent', 'Agent ID', 'Channel', 'TL', 'Item', 'Qty', 'Material Details', 'Agent mobile', 'Agent address', 'Agent pincode', 'Courier', 'Status'],
    ['05-11-2025', '7001', 'Rahul', '100', 'FF', '', 'Material', 3, 'Umbrella ×2, Bag', '9876500001', '', '', '', 'dispatched'],
    ['30-12-2026', '1', 'Rahul', '100', 'FF', '', 'Material', 2, 'Umbrella ×2', '9876500001', '', '', '', 'approved']];
  const s = linesFromSheet(v, 'mat'); assert.equal(s.length, 2); assert.equal(s[0].it.length, 2); assert.equal(s[0].at.slice(0, 10), '2025-11-05');
  const now = req('1', '2026-12-30T05:00:00Z'), all = addSheetLines(mergeLines([], [now]), s).lines;
  assert.equal(all.length, 2); assert.equal(repeatOf(now, historyIndex(all)).n, 2);
  assert.equal(mergeLines(s, [now]).length, 2);   // the request takes the place of its sheet line
});
