import test from 'node:test'; import assert from 'node:assert/strict';
import { countsFromApn, gvCounter, personMonths } from '../month-counts.js';
const jul = countsFromApn([['x'], ['AGENT ID', 'AGENT NAME', 'User_ID', 'Agent/TL ID', 'Agent/TL Name', 'VC4/20', 'Rest Class', 'Total Issuance', 'Replacement\nVC4/20', 'Replacement Rest class', 'VC4/20\nChasis', 'Rest Class\nChasis'],
  ['61', 'A', '', 'APN2421', 'UMESH', '1,200', '5', '1,205', '30', '1', '2', '0'], ['6102', 'B', '', 'APN2421', 'UMESH', '10', '0', '10', '0', '0', '0', '0'], ['6103', 'C', '', 'APN9', 'X', '0', '0', '0', '0', '0', '0', '0']]);
const sep = countsFromApn([['Agent ID', 'New Agent ID', 'AGENT NAME', 'User_ID', 'Agent/TL ID', 'Agent/TL Name', 'VC4', 'VC20', 'Rest Class', 'Total Issuance', 'Replacement\nVC4', 'Replacement\nVC20', 'Replacement Rest class', 'Chassis VC4', 'Chassis VC20', 'Rest Class\nChasis', 'VC4/20\nChasis', 'Rest Class\nChasis'],
  ['6102', '5377', 'B', '', 'APN2421', 'UMESH', '7', '2', '1', '10', '1', '1', '0', '0', '0', '1', '99', '99']]);
test('July has VC4 and VC20 together, September apart', () => {
  assert.equal(jul.combo, true); assert.equal(jul.total, 1215); assert.equal(sep.combo, false); assert.deepEqual(sep.rows[0].v, [7, 2, 1, 0]); assert.deepEqual(sep.rows[0].h, [0, 0, 1]);
});
test('a new agent ID finds the months that only have the old one; a TL adds the team', () => {
  const book = { '2026-07': jul, '2026-09': sep };
  const a = personMonths(book, { ids: ['5377'], name: 'B' }); assert.equal(a['2026-07'].t, 10); assert.equal(a['2026-09'].t, 10);
  const t = personMonths(book, { tl: true, ids: ['APN2421'] }); assert.equal(t['2026-07'].t, 1215); assert.deepEqual(t['2026-07'].r, [30, 0, 1]);
  assert.equal(personMonths(book, { tl: true, name: 'Umesh' })['2026-07'].t, 1215); assert.equal(personMonths(book, { name: 'nobody' })['2026-07'].t, 0);
});
test('GV tags are added up by agent', () => {
  const g = gvCounter(); [['VC4', 1], ['VC20', 0], ['VC7', 0], ['', 0]].forEach(([cls, rep]) => g.add({ id: 'APS1', name: 'K', tlId: 'APS9', cls, rep }));
  const d = g.done(); assert.equal(d.total, 4); const p = personMonths({ '2026-05': d }, { tl: true, ids: ['APS9'] })['2026-05']; assert.deepEqual(p.v, [1, 1, 1, 1]); assert.deepEqual(p.c, { VC7: 1 }); assert.deepEqual(p.r, [1, 0, 0]);
});
