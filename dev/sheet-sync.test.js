// v3.125.1063 — the three bank tabs (Tag In Hand, Bank complaints, chassis closures) stay in step with the mails and never lose rows
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createTihService } from '../tih-mail.js';
import { createTihSheetService, sheetMonth, dataTable, sameRows } from '../tih-sheet.js';
import { createComplaintsSheetService, table } from '../complaints-sheet.js';
import { buildQuery, subjectFits } from '../complaints-mail.js';
import { createChassisService, sheetDays, takeFromSheet, istToday, flatTable } from '../chassis-closure.js';

/** A Google Sheet tab: writecells / readtab like the Apps Script. */
const fakeTab = (rows = []) => { const g = rows.map((r) => r.slice()); let writes = 0; return { g, get writes() { return writes; }, call: async (a, b) => {
  if (a === 'readtab') { let n = g.length; while (n && !(g[n - 1] || []).some((x) => x)) n--; return { ok: true, values: g.slice(0, n).map((r) => r.slice(0, b.maxCols || 99)) }; }
  if (a === 'writecells') { writes++; const c = [...b.column].reduce((n, x) => n * 26 + x.charCodeAt(0) - 64, 0) - 1; for (const w of b.writes) { while (g.length < w.row) g.push([]); g[w.row - 1][c] = String(w.value).replace(/^'/, ''); } return { ok: true }; }
  if (a === 'complaints') return { ok: true, threads: [], more: false };
  throw new Error(a); } }; };
const thisMonth = istToday().slice(0, 7);
const row = (n, day = `${thisMonth}-01`) => ({ k: `t1:TAG${n}`, day, vrn: `V${n}`, tagId: `TAG${n}`, reason: 'x', ch: 'ff', agentId: '9', agentName: 'A', issueDate: day });

test('a failed read of the saved list is not an empty list', async () => {
  let busy = true, saved = 0, clock = 1e12;
  const svc = createTihService({ now: () => clock, getStore: () => ({ call: async () => ({ ok: true, threads: [] }) }), load: async () => { if (busy) throw new Error('busy, retry'); return { rows: [row(1)], threads: {}, gv: {}, remarks: {}, tlMails: {}, sent: { 't1:TAG1': { at: 5, to: 'a' } } }; }, save: async () => { saved++; return true; } });
  const v = await svc.view(); assert.equal(v.meta.loaded, false); assert.equal(v.rows.length, 0);
  assert.ok((await svc.sync()).error); assert.equal(saved, 0, 'nothing is written over the saved list');
  await assert.rejects(svc.setRemark('t1:TAG1', 'x'), /still loading/);
  busy = false; clock += 11e3;
  const v2 = await svc.view(); assert.equal(v2.meta.loaded, true); assert.equal(v2.rows.length, 1); assert.equal(v2.rows[0].sentTo, 'a');
});

test('Tag In Hand: not loaded → the sheet is left alone; loaded → filled; rows removed there come back', async () => {
  const good = dataTable([row(1), row(2)]), tab = fakeTab(good); let view = { rows: [], meta: { loaded: false } };
  const mk = () => createTihSheetService({ call: tab.call, sheetId: () => 'x', view: async () => view });
  let s = mk(); assert.ok((await s.run()).error); assert.equal(tab.writes, 0);
  view = { rows: [], meta: { loaded: true } }; assert.equal((await s.run()).wrote, false); assert.equal(tab.writes, 0, 'an empty list never empties the tab');
  view = { rows: [row(1), row(2)], meta: { loaded: true } }; s = mk();
  assert.equal((await s.run()).wrote, false, 'the tab already holds these rows'); const w = tab.writes;
  s = mk(); assert.equal((await s.run()).wrote, false, 'after a restart the same rows are not written again'); assert.equal(tab.writes, w);
  tab.g.length = 1; s = mk(); assert.equal((await s.run()).wrote, true); assert.equal(tab.g[1][2].startsWith('TAG'), true);
  view = { rows: [row(2)], meta: { loaded: true } }; await s.run(); assert.equal(sameRows(dataTable([row(2)]), tab.g), true, 'old rows below are cleared');
});

test('the 1st of a month keeps the last month in the tab', () => {
  assert.equal(sheetMonth([row(1, '2026-12-18'), row(2, '2026-11-18')], '2027-01'), '2026-12');
  assert.equal(sheetMonth([row(1, '2026-12-18'), row(2, '2027-01-02')], '2027-01'), '2027-01');
});

test('bank complaints: the new subject of the bank is found, foreign mails are not', () => {
  const S = ['POS Related-Request'];
  assert.match(buildQuery(S, '', ''), /"POS Related-Request" OR "POS Related"/);
  for (const x of ['POS Related-Request_APNA PAYMENT_28.December.2026_1178120919', 'RE: POS Related-Request _APNA PAYMENT_21.December.2026_1177402700']) assert.equal(subjectFits(x, S), true, x);
  assert.equal(subjectFits('POS related invoice', S), false);
  assert.match(buildQuery(['Other mail'], '', ''), /subject:\("Other mail"\)/);
});

test('bank complaints: some months missing → the tab is left alone; rows removed there come back', async () => {
  const c = (n) => ({ caseNo: String(n), date: Date.parse('2026-12-28T06:00:00Z'), status: 'Pending', description: 'extra 200' });
  const tab = fakeTab([]); let rows = async () => [c(11), c(12)];
  const s = createComplaintsSheetService({ call: tab.call, sheetId: () => 'x', rows: () => rows() });
  assert.equal((await s.run()).wrote, true); assert.equal(tab.g.length, table([c(11), c(12)]).length);
  assert.equal((await s.run()).wrote, false);
  tab.g.length = 2; assert.equal((await s.run()).wrote, true);
  rows = async () => { throw new Error('not all months are read from Gmail yet'); }; const w = tab.writes;
  assert.ok((await s.run()).error); assert.equal(tab.writes, w);
});

test('chassis: a failed read stops the import; days that only the sheet has come back', async () => {
  const d = (n) => { const x = new Date(Date.now() - n * 864e5 + 5.5 * 36e5).toISOString().slice(0, 10); return [x, x.split('-').reverse().join('-')]; };
  const [i1, s1] = d(1), [i9, s9] = d(9), H = ['Report Date', 'TAG_ID', 'Time'];
  const sheet = [H, [s1, 'A', '10:00:00'], [s9, 'B', '11:00:00'], [s9, 'C', '12:00:00']], tab = fakeTab(sheet); let busy = true, saved = null;
  const mk = (book) => createChassisService({ call: tab.call, readSheet: async () => tab.g.filter((r) => r.some((x) => x)), fetchText: async () => '', load: async () => { if (busy) throw new Error('busy'); return book; }, save: async (b) => { saved = b; return true; } });
  let s = mk(null); assert.ok((await s.run({ sheetId: 'x', tab: 'Sheet1' })).error); assert.equal(saved, null); assert.equal(tab.writes, 0); assert.equal((await s.view()).loading, true);
  busy = false; s = mk({ header: H, days: { [i1]: { header: H, rows: [[s1, 'A', '10:00:00']], mailAt: 7 } } });
  const r = await s.run({ sheetId: 'x', tab: 'Sheet1' }); assert.deepEqual(r.back, [i9]); assert.equal(saved.days[i9].rows.length, 2); assert.equal(saved.days[i1].mailAt, 7);
  // the sheet lost a day → it is written back from the book
  tab.g.length = 2; await s.run({ sheetId: 'x', tab: 'Sheet1' }); assert.equal(tab.g.length, 4); assert.deepEqual(tab.g[3], [s9, 'C', '12:00:00']);
  assert.throws(() => sheetDays([['x', 'y'], ['1', '2']]));
  assert.equal(flatTable(takeFromSheet(null, sheetDays(sheet), istToday()).book).rows.length, 3);
});

test('wired: the live site writes, both tabs every 5 minutes', () => {
  const s = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.match(s, /durLoadSure\(TIH_TAB/); assert.match(s, /durLoadSure\(CHASSIS_TAB/); assert.match(s, /if \(!SITE_COPY\) \{\s+sheetTurn\('🏷️ TIH sheet'/);
});
