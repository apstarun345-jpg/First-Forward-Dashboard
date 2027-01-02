// The Mac's toll archive: a day is known by its full date, and the tab is read as the script sends it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const s = readFileSync(new URL('../server.js', import.meta.url), 'utf8'), cut = (a, b) => s.slice(s.indexOf(a), s.indexOf(b, s.indexOf(a)));
const H = ['Date', 'Din', 'Toll Debit Txn', 'Toll Debit ₹', 'Unique Vehicles', 'Status', 'Updated'];
test('dates and numbers of the tab', () => {
  const { tollDay, tollDailyRows } = new Function(`${cut('function tollDay(v)', '/** 2 Jan')}${cut('function tollDailyRows(V)', '/** Toll days and chassis')};return { tollDay, tollDailyRows };`)();
  assert.equal(tollDay('01-Dec-2026'), '2026-12-01'); assert.equal(tollDay('2027-01-02T00:00'), '2027-01-02'); assert.equal(tollDay('TOTAL'), 'TOTAL');
  const t = tollDailyRows([H, ['2027-01-01', 'Fri', '2,45,798', '₹1,000', 5, '✅', 'x'], ['', '', '', '', '', '', ''], ['TOTAL', '', 9, 9, 0, '', '']]);
  assert.deepEqual(t.rows, [['01-Jan-2027', 'Fri', 245798, 1000, 5, '✅', 'x'], ['TOTAL', '', 9, 9, 0, '', '']]);
  assert.equal(tollDailyRows([['x']]), null);
});
test('the same day of two years stays two days, in date order, TOTAL last', async () => {
  let file = { header: H, rows: [['TOTAL', '', 1], ['18-Dec-2026', 'Fri', 5], ['02-Jan-2026', 'Fri', 3]] };
  const f = new Function('path', 'SIDE_ARCH_DIR', 'gzJsonRead', 'gzJsonWrite', 'keepFromYm', `${cut('function tollDay(v)', '/** 2 Jan')}${cut('async function tollWithArchive(data)', '\n}\n')}\n};return tollWithArchive;`)({ join: (...a) => a.join('/') }, 'd', async () => file, async (_, o) => { file = o; }, () => '2026-01');
  const r = await f({ header: H, rows: [['02-Jan-2027', 'Sat', 7], ['18-Dec-2026', 'Fri', 6], ['TOTAL', '', 2]] });
  assert.deepEqual(r.rows.map((x) => [x[0], x[2]]), [['02-Jan-2026', 3], ['18-Dec-2026', 6], ['02-Jan-2027', 7], ['TOTAL', 2]]);
  assert.equal(file.rows.length, 4);
});
