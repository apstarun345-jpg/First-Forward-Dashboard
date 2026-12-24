import test from 'node:test';
import assert from 'node:assert/strict';
import { officeSent, officeForecast } from '../office-forecast.js';
const rec = (days) => ({ dates: new Map(Object.entries(days).map(([d, cls]) => [d, { cls }])) });
test('sent tags: both channels, last 30 days without today, one agent under two keys counts once, VC20 = VC4', () => {
  const a = rec({ '2026-12-20': { VC4: 100, VC20: 50 }, '2026-12-01': { VC16: 30 }, '2026-12-24': { VC4: 999 }, '2026-11-01': { VC4: 999 }, '—': { VC4: 999 } }), g = rec({ '2026-12-23': { VC4: 60, '—': 9 } });
  const s = officeSent({ ff: new Map([['I|1', a], ['N|A', a]]), gv: new Map([['I|2', g]]) }, '2026-12-24');
  assert.deepEqual([s.get('VC4').d30, s.get('VC4').d10, s.get('VC16').d30, s.get('VC16').d10, s.size], [210, 210, 30, 0, 2]);
});
test('days left, order day and quantity', () => {
  const sent = new Map([['VC16', { d30: 600, d10: 200 }], ['VC4', { d30: 3000, d10: 1000 }], ['VC5', { d30: 30, d10: 10 }]]);
  const f = officeForecast({ rows: [{ cls: 'VC16', office: 100 }, { cls: 'VC4', office: 1000 }, { cls: 'VC20', office: 200 }, { cls: 'VC5', office: 5000 }, { cls: 'VC6', office: 9 }], sent, limits: { VC16: 1000, VC7: 1000 }, today: '2026-12-24', lead: 7 }), by = Object.fromEntries(f.map((x) => [x.cls, x]));
  assert.deepEqual([by.VC16.perDay, by.VC16.days, by.VC16.empty, by.VC16.order, by.VC16.state, by.VC16.qty], [20, 5, '2026-12-29', '2026-12-24', 'now', 1700]);
  assert.deepEqual([by.VC4.office, by.VC4.days, by.VC4.state, by.VC4.order], [1200, 12, 'soon', '2026-12-29']);
  assert.deepEqual([by.VC5.state, by.VC5.empty, by.VC5.qty], ['ok', '', 0], 'years of stock: no made-up date');
  assert.deepEqual([by.VC6.state, by.VC7.state, by.VC7.office], ['idle', 'idle', 0]);
});
test('no class in the sheet: it comes from the barcodes; a typing mistake of lakhs is left out', () => {
  const day = { cls: { '—': 100, VC12: 847444 }, ranges: [{ cls: '', qty: 30, first: 'a' }, { cls: '', qty: 20, first: 'b' }] };
  const s = officeSent({ ff: new Map([['I|1', { dates: new Map([['2026-12-20', day]]) }]]) }, '2026-12-24', (r) => (r.first === 'a' ? 'VC20' : 'VC7'));
  assert.deepEqual([s.get('VC4').d30, s.get('VC7').d30, s.has('VC12')], [60, 40, false]);
});
