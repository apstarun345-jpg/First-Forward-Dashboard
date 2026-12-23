/* Stock vs Issuance: a TL without a TL of his own is a TL (whole team), a namesake with another ID stays an agent */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'aiStockIssuance.js'), 'utf8');
test('own TL rows are found by TL ID and get the status of the team', async () => {
  const d = new Date(2026, 11, 20), clean = (v) => String(v == null ? '' : v).trim();
  const iss = Array.from({ length: 30 }, () => ({ agentId: 'A1', agentName: 'Agent', tlId: 'APS9', tlName: 'Boss', cls: 'VC4', date: d, ym: '2026-12' }));
  const st = [['APS9', 'Boss', '', '', 20], ['APS7', 'Boss', '', '', 5], ['A1', 'Agent', 'APS9', 'Boss', 3]].map(([agentId, agentName, tlId, tlName, n]) => ({ agentId, agentName, tlId, tlName, cls: 'VC4', n }));
  const FF = { util: { esc: String, clean, fmt: String, ymKey: () => '2026-12' }, config: { isDirectAgent: (r) => !clean(r.tlName) }, store: { need: async () => [] }, gv: { enabled: () => true, need: async () => st, rows: () => iss } };
  new Function('window', 'FF', 'localStorage', src.replace('const segOk = (a) =>', 'FF.__t = { load, teamsOf, pool, ownTl, view }; const segOk = (a) =>'))({ FF }, FF, { getItem: () => null });
  const out = await FF.__t.load(true), by = Object.fromEntries(out.ch.gv.agents.map((a) => [a.id, a]));
  assert.deepEqual([by.APS9.own, by.APS9.direct, by.APS9.tl], [true, false, 'Boss']);
  assert.deepEqual([!!by.APS7.own, by.APS7.direct], [false, true]);
  const t = FF.__t.teamsOf(out.ch.gv.agents).get('gv|BOSS');
  assert.deepEqual([t.stock, t.i30, t.st === 'dead'], [23, 30, false]);
});
