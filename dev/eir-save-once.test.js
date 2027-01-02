// The EIR day snapshot is saved by one run at a time, and missing days are filled by one run per range.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const a = s.indexOf('let eirSnapSavingP = null;'), b = s.indexOf('async function eirRawSnapSaveInner()');
test('20 callers together: one fill, one save', async () => {
  assert.ok(a > 0 && b > a);
  let fills = 0, saves = 0; const wait = () => new Promise((r) => setTimeout(r, 15));
  const { eirRawFill, eirRawSnapSave } = new Function('eirRawRows', 'eirRawSnapSaveInner', `${s.slice(a, b)}; return { eirRawFill, eirRawSnapSave };`)(
    async () => { fills++; await wait(); }, async () => { saves++; await wait(); return true; });
  await Promise.all(Array.from({ length: 20 }, () => eirRawFill('2026-12-01', '2027-01-02')));
  assert.equal(fills, 1); assert.equal(saves, 1);
  assert.deepEqual(await Promise.all([eirRawSnapSave(), eirRawSnapSave()]), [true, true]); assert.equal(saves, 2);
  await eirRawFill('2026-12-01', '2027-01-02'); assert.equal(fills, 2);   // a later one runs again
});
