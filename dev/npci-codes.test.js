import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNpci, npciSummary, npciState } from '../npci-engine.js';

test('card stage shows when NPCI sends no exception code', () => {
  const r = parseNpci(JSON.stringify([{ STATUS: 'Success', NPCIVehicleDetails: [{ TAGID: '34161FA820328EE83D5F6D60', npci_ExcCode: '' }], res: { tagDetails: [{ tagId: '34161FA820328EE83D5F6D60', cardStage: 'Hotlisted by Operation' }] } }]));
  assert.equal(r.records[0].tagDetails_cardStage, 'Hotlisted by Operation');
  assert.equal(npciState(r.records[0]), 'Hotlisted by Operation');
  assert.deepEqual(npciSummary([{ kind: 'Barcode', ...r }]).status, { 'Hotlisted by Operation': 1 });
});

test('all three fields are read whatever spelling NPCI uses, codes become names', () => {
  const r = parseNpci(JSON.stringify({ STATUS: 'Success', NPCIVehicleDetails: [{ TAGID: 'X1', ExcCode: '03' }], res: { tagDetails: [{ TagId: 'x1 ', CardStage: 'Active', excCode: ['01', '03'] }] } }));
  const d = r.records[0];
  assert.equal(d.tagDetails_cardStage, 'Active');
  assert.equal(d.tagDetails_npci_ExcCode, 'Hotlist, Low Balance');
  assert.equal(d.npci_ExcCode, 'Low Balance');
});

test('a single tag on each side is matched even when the tag IDs differ in form', () => {
  const r = parseNpci(JSON.stringify({ STATUS: 'Success', NPCIVehicleDetails: [{ TAGID: 'ABC' }], res: { tagDetails: [{ tagId: '', cardStage: 'Blacklisted', npci_ExcCode: 'Blacklist' }] } }));
  assert.equal(r.records[0].tagDetails_cardStage, 'Blacklisted');
  assert.equal(r.records[0].tagDetails_npci_ExcCode, 'Blacklist');
});
