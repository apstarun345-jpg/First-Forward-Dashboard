/* 🔔 v3.125.907 — more data alerts: GV Master + toll import in the "new data" alert, stock out, EIR late, new agents in Sheet4. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gvMasterArrival, tollArrival, tollClassCounts, arrivalNotification, dayLabel } from '../data-arrival.js';
import { stockOutRows, stockOutNotification, eirLateDay, eirLateNotification, idHash, packHashes, unpackHashes, newAgentIds, newAgentsNotification } from '../data-alerts.js';

const srv = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const mascot = readFileSync(new URL('../mascot.js', import.meta.url), 'utf8');
const settings = readFileSync(new URL('../settings.js', import.meta.url), 'utf8');
const notif = readFileSync(new URL('../notifications.js', import.meta.url), 'utf8');
const ist = (y, mo, d, h, mi = 0) => Date.UTC(y, mo - 1, d, h, mi) - 5.5 * 3600e3;

test('GV Master — new tags issued since the last alert, with VC4 / VC20', () => {
  const r = gvMasterArrival({ date: '2026-12-16', from: 120, to: 175, classes: { VC4: 150, VC20: 10 } });
  assert.equal(r.delta, 55);
  assert.equal(r.text, 'GV Master: 55 new tags issued (today 175 · VC4 150 · VC20 10)');
  assert.equal(r.voice, "55 new GV tags were issued. Today's GV total is 175.");
  assert.equal(gvMasterArrival({ date: '2026-12-16', from: 175, to: 175 }), null);
  assert.equal(gvMasterArrival({ date: '', from: 1, to: 5 }), null);
  const n = arrivalNotification([r]);
  assert.equal(n.title, '📥 New data · GV Master: +55 tags');
});

test('toll import — a "new data" row with txns, amount and VC4 / VC20 from Toll Debit Daily', () => {
  const daily = { header: ['Date', 'Din', 'Toll Debit Txn', 'Toll Debit ₹', 'Unique Vehicles', 'VC4 Txn', 'VC4 ₹', 'VC20 Txn', 'VC20 ₹'], rows: [['15-Dec-2026', 'Tue', 9000, 450000, 3000, 7000, 300000, 900, 50000]] };
  const cls = tollClassCounts(daily, '2026-12-15');
  assert.deepEqual(cls, { vc4: 7000, vc20: 900 });
  assert.equal(tollClassCounts(daily, '2026-12-14'), null);
  const r = tollArrival({ reportDate: '2026-12-15', txns: 9000, amount: 450000, newTags: 120, updatedTags: 2880, totalTags: 52000 }, cls);
  assert.equal(r.text, 'Toll Debit: 15 Dec 2026 report imported · 9,000 toll txns · ₹4,50,000 · VC4 7,000 · VC20 900 · 120 new tags, 2,880 known tags with toll (sheet now 52,000 tags)');
  assert.equal(r.link, '#/tollDebit');
  assert.equal(arrivalNotification([r]).title, '📥 New data · Toll Debit: +9,000 txns');
  assert.equal(dayLabel('2026-01-05'), '5 Jan 2026');
});

test('stock out — VC4 out and all stock out, for direct agents and TLs only (entity snapshot)', () => {
  const meta = { 'ff:d:RAM': { name: 'Ram', ch: 'ff', kind: 'agent' }, 'gv:t:SITA': { name: 'Sita', ch: 'gv', kind: 'tl' }, 'ff:t:OK': { name: 'Ok', ch: 'ff', kind: 'tl' } };
  const prev = { 'ff:d:RAM': [10, 40, 12], 'gv:t:SITA': [5, 30, 8], 'ff:t:OK': [1, 50, 20] };
  const next = { 'ff:d:RAM': [12, 25, 0], 'gv:t:SITA': [6, 0, 0], 'ff:t:OK': [1, 48, 18] };
  const rows = stockOutRows(prev, next, meta);
  assert.deepEqual(rows.map((r) => [r.name, r.what]), [['Ram', 'vc4'], ['Sita', 'all']]);
  assert.deepEqual(stockOutRows(prev, next, meta, { skipGv: true }).map((r) => r.name), ['Ram']);
  const n = stockOutNotification(rows, ist(2026, 12, 16, 10, 30));
  assert.equal(n.routeKey, 'stockOut');
  assert.equal(n.title, '📦 Stock out · 2 direct agents / TLs');
  assert.match(n.body, /^Ram \(FF direct agent\): VC4 stock is out \(had 12 VC4, 25 other tags left\)\nSita \(GV TL\): no stock left \(had 30\)\nChecked at 10:30 AM IST$/);
  assert.equal(n.meta.alertCard.rows.length, 2);
  assert.equal(stockOutNotification([]), null);
});

test('stock out — a read that empties most stocked entities at once is a bad read, not an alert', () => {
  const meta = {}, prev = {}, next = {};
  for (let i = 0; i < 10; i++) { meta[`k${i}`] = { name: `A${i}`, ch: 'ff', kind: 'agent' }; prev[`k${i}`] = [0, 10, 5]; next[`k${i}`] = i < 6 ? [0, 0, 0] : [0, 10, 5]; }
  assert.deepEqual(stockOutRows(prev, next, meta), []);
});

test('EIR late — only after 11 AM IST, when EIR was read recently and nothing new came today, once a day', () => {
  const now = ist(2026, 12, 16, 11, 5), yday = ist(2026, 12, 15, 9, 42);
  assert.equal(eirLateDay({ now, changedAt: yday, checkedAt: now - 5 * 60e3 }), '2026-12-16');
  assert.equal(eirLateDay({ now, changedAt: yday, checkedAt: now - 5 * 60e3, sentDay: '2026-12-16' }), '');
  assert.equal(eirLateDay({ now: ist(2026, 12, 16, 10, 55), changedAt: yday, checkedAt: now }), '');
  assert.equal(eirLateDay({ now, changedAt: ist(2026, 12, 16, 8, 0), checkedAt: now }), '');
  assert.equal(eirLateDay({ now, changedAt: yday, checkedAt: now - 2 * 3600e3 }), '');
  assert.equal(eirLateDay({ now: ist(2026, 12, 16, 21, 30), changedAt: yday, checkedAt: ist(2026, 12, 16, 21, 25) }), '');
  const n = eirLateNotification({ changedAt: yday, rows: 1234567, at: now });
  assert.equal(n.title, '⏰ EIR has no new data today');
  assert.match(n.body, /The last new rows came on 15 Dec, 9:42 AM · EIR now has 12,34,567 rows/);
  assert.equal(n.meta.voice, 'EIR data has not come in today yet. The last new rows came on 15 Dec, 9:42 AM.');
});

test('new agents in Sheet4 — hashes pack small, only new IDs alert, first run / big jump is a silent baseline', () => {
  const hs = [idHash('A1'), idHash('A2'), idHash('A3')];
  assert.deepEqual([...unpackHashes(packHashes(hs))].sort(), [...new Set(hs)].sort());
  assert.equal(idHash('12345.0'), idHash(' 12345 '));
  const base = Array.from({ length: 40 }, (_, i) => ({ newId: `ID${i}`, name: `Agent ${i}` }));
  const first = newAgentIds(base, '');
  assert.equal(first.baseline, true); assert.equal(first.added.length, 0);
  assert.ok(first.packed.length < 40 * 8);
  const more = [...base, { newId: 'ID900', name: 'New One', tlName: '' }];
  const r = newAgentIds(more, first.packed);
  assert.equal(r.baseline, false);
  assert.deepEqual(r.added.map((x) => x.newId), ['ID900']);
  assert.equal(newAgentIds(more, r.packed).added.length, 0);
  const jump = newAgentIds([...base, ...Array.from({ length: 200 }, (_, i) => ({ newId: `X${i}` }))], first.packed);
  assert.equal(jump.baseline, true);
  const n = newAgentsNotification(r.added, r.count, ist(2026, 12, 16, 13, 0));
  assert.equal(n.title, '🆕 New agent in Sheet4 · New One');
  assert.match(n.body, /^New One · ID ID900 · direct agent\nSheet4 now has 41 agent IDs · checked at 1:00 PM IST$/);
  assert.equal(n.meta.link, '#/masterSearch?q=ID900');
  // agents under a real TL: no names, only a count under the TL (alerts cover direct agents + TLs only)
  const team = newAgentsNotification([{ newId: 'A', name: 'Hidden One', tlName: 'Sita' }, { newId: 'B', name: 'Hidden Two', tlName: 'Sita' }, { newId: 'C', name: 'Solo', tlName: 'APS' }], 0, Date.now(), { isDirect: (r) => !r.tlName || r.tlName === 'APS' });
  assert.doesNotMatch(team.body, /Hidden/);
  assert.match(team.body, /^Solo · ID C · direct agent\nTL Sita: 2 new agents/);
  assert.equal(team.title, '🆕 3 new agents in Sheet4');
});

test('every alert text is English only', () => {
  const texts = [
    gvMasterArrival({ date: 'd', from: 1, to: 9 }).text, tollArrival({ txns: 1 }).text,
    stockOutNotification([{ name: 'A', ch: 'ff', kind: 'tl', what: 'all', was: 3 }]).body,
    eirLateNotification({ changedAt: Date.now() - 864e5 }).body, newAgentsNotification([{ newId: '1', name: 'B' }]).body
  ];
  for (const t of texts) assert.doesNotMatch(t, /\b(hai|nahi|aaya|aaj|abhi|naya|kal)\b/i);
});

test('server, settings, bell and robot are wired', () => {
  assert.match(srv, /stockOut: 'admin'/); assert.match(srv, /eirLate: 'admin'/); assert.match(srv, /newAgents: 'admin'/);
  assert.match(srv, /gvMasterArrivalTick\(previous, currentSnapshot\)/);
  assert.match(srv, /notifyDataArrival\(\[tollArrival\(info, tollClassCounts\(db\.settings\.tollDaily, rd\)\)\]\)/);
  assert.match(srv, /eirLateMaybe\(\);/);
  assert.match(srv, /sheet4WatchMaybe\(\)\.catch/);
  assert.match(srv, /stockOutNotification\(stockOutRows\(prev\.e, snap\.e, meta, \{ skipGv: gvSrcChanged \}\)/);
  assert.match(settings, /\['stockOut', '📦 Stock out/); assert.match(settings, /\['eirLate', '⏰ EIR late'/); assert.match(settings, /\['newAgents', '🆕 New agents in Sheet4'/);
  assert.match(notif, /m\.alertCard && Array\.isArray\(m\.alertCard\.rows\)/);
  assert.match(mascot, /function alertCardItem\(x, link\)/);
  assert.match(mascot, /const card = alertCardItem\(x, link\);/);
});
