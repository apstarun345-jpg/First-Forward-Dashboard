import test from 'node:test';
import assert from 'node:assert/strict';
import { planMails, normalizeCfg, mergeMailState, applyMarks, pruneMailState } from '../complaints-mail.js';

const NOW = Date.UTC(2026, 11, 12, 9, 0);
const row = (o) => ({ key: `t${o.caseNo}:${o.caseNo}:T`, caseNo: o.caseNo, date: NOW - 3600e3, agentName: 'A', agentId: '1', tlName: 'TL', tlId: 'T1', vrn: 'V', tagId: 'T', description: 'd', bcName: 'B', status: 'Pending', deducted: 0, resolvedAt: 0, bankNote: '', tatBreached: false, link: '', threadId: `t${o.caseNo}`, ...o });
const cfg = normalizeCfg({ mail: { enabled: true, remindHours: 4, rules: [{ id: 'r1', all: true, to: 'team@x.com' }] } }, null, NOW - 6 * 3600e3);
const rows = [row({ caseNo: '1175913397' }), row({ caseNo: '1175265111', status: 'Solved by Bank', deducted: 300, resolvedAt: NOW - 600e3 })];

test('marks written before sending stop every repeat, including after a restart that reloads the saved ledger', () => {
  const led = { sent: {}, remind: {} };
  const plan = planMails({ rows, cfg, state: led, now: NOW });
  assert.deepEqual(plan.map((m) => m.kind).sort(), ['deduct', 'new', 'remind']);
  applyMarks(led, plan, NOW);
  const reloaded = JSON.parse(JSON.stringify(led));          // what storage gives back after a restart
  for (const t of [NOW + 60e3, NOW + 10 * 60e3, NOW + 3 * 3600e3]) assert.equal(planMails({ rows, cfg, state: reloaded, now: t }).length, 0);
  assert.equal(planMails({ rows, cfg, state: reloaded, now: NOW + 4.1 * 3600e3 }).filter((m) => m.kind === 'remind').length, 1, 'reminder still every 4 h');
});

test('a failed save or send takes the marks back so the alert is tried again', () => {
  const led = { sent: { old: { n: 5 } }, remind: {} };
  const plan = planMails({ rows, cfg, state: led, now: NOW });
  const undo = applyMarks(led, plan, NOW);
  undo();
  assert.deepEqual(led, { sent: { old: { n: 5 } }, remind: {} });
  assert.equal(planMails({ rows, cfg, state: led, now: NOW }).length, plan.length);
});

test('the old notify record is merged into the ledger (newest time wins) and old marks are pruned', () => {
  const m = mergeMailState({ sent: { a: { n: 10 } }, remind: { r1: 3 } }, { sent: { a: { n: 20, d: 7 }, b: { n: 1 } }, remind: { r1: 9 }, log: [] });
  assert.deepEqual(m, { sent: { a: { n: 20, d: 7 }, b: { n: 1 } }, remind: { r1: 9 } });
  const p = pruneMailState({ sent: { old: { n: NOW - 50 * 86400e3 }, fresh: { n: NOW - 86400e3 } }, remind: {} }, NOW);
  assert.deepEqual(Object.keys(p.sent), ['fresh']);
});
