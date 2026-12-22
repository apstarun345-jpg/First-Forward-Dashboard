import test from 'node:test';
import assert from 'node:assert/strict';
import { canScan, sheetMatch, withSheetQty } from '../tag-sheet-scan.js';
const req = { id: '4404', status: 'pending', at: '2026-12-22T06:03:57Z', rows: [{ agentId: '43080950', agentName: 'SAWAN KUMAR KS', cls: 'VC4', approved: 100 }] };
const row = (o = {}) => ({ key: '4404|ff|1', date: '2026-12-22', agentId: '43080950', agent: 'SAWAN KUMAR KS', cls: 'VC4', qty: '70', ...o });
test('a waiting request with its own entry is found; anything else is not', () => {
  assert.equal(sheetMatch(req, 'ff', [row(), row({ key: '4404|ff|2', cls: 'VC12', qty: '5' }), row({ key: '9999|ff|1' })]).length, 2);
  assert.equal(sheetMatch(req, 'ff', [row({ date: '2026-12-21' })]), null);        // older entry with a reused number
  assert.equal(sheetMatch(req, 'ff', [row({ agentId: '111', agent: 'RAVI' })]), null);            // another agent
  assert.equal(sheetMatch(req, 'gv', [row()]), null);
  assert.equal(sheetMatch(req, 'ff', [row({ key: '' })]), null);
  assert.ok(sheetMatch(req, 'ff', [row({ date: '22-12-2026' })]));
  assert.ok(sheetMatch({ ...req, rows: [{ agentId: '560751386908704571', cls: 'VC4' }] }, 'ff', [row({ agentId: '560751386908704576' })]));   // Google rounds long numbers
});
test('only requests that were never approved here are scanned', () => {
  assert.equal(canScan(req), true);
  for (const x of [{ status: 'rejected' }, { status: 'approved' }, { approvedAt: 'x' }, { sheetApprovalSync: { at: 'x' } }, { sheetPartsDone: { ff: true } }]) assert.equal(canScan({ ...req, ...x }), false);
});
test('the quantities of the sheet are taken over and the asked quantity is kept', () => {
  const n = withSheetQty(req.rows, [row(), row({ cls: 'VC12', qty: '5' }), row({ cls: 'VC5', qty: '' })]);
  assert.deepEqual(n.map((x) => [x.cls, x.requested, x.approved]), [['VC4', 100, 70], ['VC12', 0, 5]]);
  assert.equal(req.rows[0].approved, 100);
});
