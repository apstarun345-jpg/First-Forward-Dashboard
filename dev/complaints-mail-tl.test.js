import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeMailCfg, planMails, caseRecipients, ruleCanSend, COMPLAINT_STATUS } from '../complaints-mail.js';

const NOW = Date.parse('2026-12-15T12:00:00Z');
const row = (over = {}) => ({ key: 't1:111:TAG', threadId: 't1', caseNo: '111', date: NOW - 3600e3, status: COMPLAINT_STATUS.PENDING, agentName: 'A', agentId: '1', tlName: 'Tl One', tlId: 'TL1', deducted: 0, ...over });
const cfgWith = (rules) => ({ mail: { ...normalizeMailCfg({ enabled: true, rules }, null, NOW - 86400e3) } });

test('toTl adds the case TL to the fixed address, deduplicated', () => {
  const tl = () => 'tl1@example.com';
  assert.equal(caseRecipients({ to: 'boss@example.com', toTl: true }, row(), tl), 'boss@example.com, tl1@example.com');
  assert.equal(caseRecipients({ to: 'tl1@example.com', toTl: true }, row(), tl), 'tl1@example.com');
  assert.equal(caseRecipients({ to: 'boss@example.com', toTl: false }, row(), tl), 'boss@example.com');
});

test('a TL-only rule sends to the TL and skips cases with no TL mail without marking them', () => {
  const cfg = cfgWith([{ id: 'ff', channel: 'ff', enabled: true, to: '', toTl: true, since: NOW - 86400e3 }]);
  assert.equal(ruleCanSend(cfg.mail.rules[0]), true);
  const withTl = planMails({ rows: [row()], cfg, state: { sent: {}, remind: {} }, now: NOW, tlMailOf: () => 'tl1@example.com' });
  assert.equal(withTl.filter((m) => m.kind === 'new').length, 1);
  assert.equal(withTl.find((m) => m.kind === 'new').to, 'tl1@example.com');
  assert.equal(withTl.some((m) => m.kind === 'remind'), false);   // reminders need a fixed address
  const none = planMails({ rows: [row()], cfg, state: { sent: {}, remind: {} }, now: NOW, tlMailOf: () => '' });
  assert.equal(none.length, 0);
});

test('old rules without toTl behave as before', () => {
  const cfg = cfgWith([{ id: 'r1', all: true, enabled: true, to: 'boss@example.com', since: NOW - 86400e3 }]);
  assert.equal(cfg.mail.rules[0].toTl, false);
  const plan = planMails({ rows: [row()], cfg, state: { sent: {}, remind: {} }, now: NOW });
  assert.equal(plan.find((m) => m.kind === 'new').to, 'boss@example.com');
});
