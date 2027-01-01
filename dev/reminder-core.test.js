// v3.125.1106 — when a reminder is due, repeats, Done / later, and the Telegram buttons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextAt, dueAt, act, clean, view, trim, tgPage, tgPress, domOf } from '../reminder-core.js';
import { collect, write } from '../live-sync.js';
const T = (s) => Date.parse(`${s}:00+05:30`), R = (at, rep = 'once', o = {}) => ({ id: 'rem-abc1', user: 'a', text: 'Call', at: T(at), rep, dom: domOf(T(at)), via: ['screen'], ...o });
test('repeats keep the clock time; a short month uses its last day and goes back to the 31st', () => {
  assert.equal(nextAt(R('2027-01-01T10:30', 'day'), T('2027-01-04T10:30')), T('2027-01-05T10:30'));
  assert.equal(nextAt(R('2027-01-01T10:30', 'week'), T('2027-01-01T10:30')), T('2027-01-08T10:30'));
  const m = R('2027-01-31T00:15', 'month'); assert.equal(nextAt(m, m.at), T('2027-02-28T00:15')); assert.equal(nextAt(m, T('2027-02-28T00:15')), T('2027-03-31T00:15'));
});
test('an unanswered daily one is due again at today\'s time, not for the old day', () => {
  const r = R('2027-01-01T10:30', 'day'); assert.equal(dueAt(r, T('2027-01-03T11:00')), T('2027-01-03T10:30')); assert.equal(dueAt(r, T('2027-01-03T10:00')), T('2027-01-02T10:30')); assert.equal(dueAt(r, T('2026-12-31T10:00')), r.at);
});
test('Done, a second Done for the same turn, undo', () => {
  const o = R('2027-01-01T17:00'), now = T('2027-01-01T17:01'); assert.ok(act(o, 'done', { now, due: o.at })); assert.ok(o.done); assert.ok(act(o, 'undo', { now })); assert.ok(!o.done);
  const d = R('2027-01-01T10:30', 'day'), n = T('2027-01-01T10:31'), due = d.at; assert.ok(act(d, 'done', { now: n, due })); assert.equal(d.at, T('2027-01-02T10:30')); assert.equal(act(d, 'done', { now: n, due }), false, 'answered elsewhere already'); assert.equal(d.at, T('2027-01-02T10:30'));
});
test('later and tomorrow; the next turn of a daily one still comes', () => {
  const r = R('2027-01-01T10:30', 'day'), now = T('2027-01-01T10:31'); act(r, 'later', { now, due: r.at, min: 60 }); assert.equal(dueAt(r, now), now + 3600e3); assert.equal(dueAt(r, T('2027-01-02T10:31')), T('2027-01-02T10:30'));
  const o = R('2027-01-01T17:00'); act(o, 'tomorrow', { now: T('2027-01-01T17:05'), due: o.at }); assert.equal(dueAt(o, T('2027-01-01T17:06')), T('2027-01-02T17:00')); assert.ok(view(o, T('2027-01-01T17:06')).snoozed);
});
test('the form is checked', () => {
  const now = T('2027-01-01T10:00'); assert.throws(() => clean({ text: ' ', at: now + 1e6 }, now), /Write/); assert.throws(() => clean({ text: 'x', at: now - 1e6 }, now), /still to come/);
  const c = clean({ text: ' a  b ', at: now + 1e6, rep: 'x', via: ['tg', 'bad'], link: 'https://evil.test' }, now); assert.deepEqual([c.text, c.rep, c.via, c.link], ['a b', 'once', ['tg'], '']);
});
test('Telegram buttons carry the turn', () => {
  const r = R('2027-01-01T17:00'), p = tgPage(r, r.at, r.at + 1000); assert.match(p.text, /^\*Reminder\*, 5:00 PM\nCall$/); assert.ok(p.buttons[0].every((b) => b.callback_data.length <= 64)); assert.deepEqual(tgPress(p.buttons[0][0].callback_data), { id: r.id, due: r.at, what: 'done', min: 0 }); assert.equal(tgPress('rm:x'), null); assert.match(tgPage(r, r.at, r.at + 9e6).text, /Missed/);
});
test('goes to the other site like the notes; old answered ones leave after 30 days', () => {
  const r = R('2027-01-01T17:00'), items = collect({ settings: {}, users: [], work: { reminders: { [r.id]: r } } }), k = JSON.stringify(['w', 'reminders', r.id]); assert.ok(items.has(k));
  const to = { settings: {}, users: [], work: {}, watch: {}, resets: [] }; assert.equal(write(to, k, r), 'notify'); assert.equal(to.work.reminders[r.id].text, 'Call');
  const M = { a: { done: 1, doneAt: 1 }, b: r }; assert.equal(trim(M, T('2027-01-01T17:00')), 1); assert.ok(M.b);
});
