import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const srv = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
const src = srv.slice(srv.indexOf('const entNorm'), srv.indexOf('let entityWatchBusy'));
const row = (o) => ({ agentId: 'A1', agentName: 'Ram', supervisorId: '', tlName: '', cch: 'VC4', status: 'Issuance', vrn: 'RJ14AB1234', commission: 50, ...o });
const load = (rows, day = 'D') => new Function('gvApiRowsLast', 'dateKeyNow', 'vrnLengthStatus', 'db', 'recordNotification', `${src}; return { tags: entityNewTags, text: entityNoticeText };`)(
  { day, rows }, () => 'D', (v) => (v.length >= 16 ? 'chassis' : 'valid'), { settings: {} }, () => null);
const E = { ch: 'gv', kind: 'agent', id: 'A1', name: 'Ram', iss: 115, stock: 9, vc4: 9, dIss: 1, dSt: 0 };

test('one tag — every detail on its own line', () => {
  const f = load([row({ tagId: 't1', serial: '6081160390744090', added: 'D 10:00' })]);
  const t = f.text({ ...E, newTags: f.tags(E, 1) });
  assert.equal(t.title, 'Ram · New tag');
  assert.deepEqual(t.push.split('\n'), ['VC4 · GV Direct · Commission ₹50', 'Agent ID: A1', 'TL: Direct agent (no TL)', 'Class: VC4', 'Type: New', 'Barcode: 608116-039-0744090', 'Commission: ₹50', 'This month: 115 tags']);
  assert.ok(!t.body.includes('\n'));
});
test('each tag is announced once', () => {
  const f = load([row({ tagId: 't1', cch: 'VC4', added: 'D 10:00' }), row({ tagId: 't2', cch: 'VC5', vrn: 'MA3EWDE1S00123456', added: 'D 10:05' })]);
  const told = new Set();
  assert.deepEqual(f.tags(E, 1, told).map((x) => [x.cls, x.type]), [['VC5', 'Chassis']]);
  assert.deepEqual(f.tags(E, 1, told).map((x) => [x.cls, x.type]), [['VC4', 'New']]);
  assert.equal(f.tags(E, 1, told), undefined);
});
test('TL — team tags without agent names; replacement; long list is capped', () => {
  const rows = Array.from({ length: 7 }, (_, i) => row({ tagId: `t${i}`, agentName: 'Hidden Agent', supervisorId: 'T9', status: 'Replacement', added: `D 10:0${i}` }));
  const f = load(rows), e = { ...E, kind: 'tl', id: 'T9', name: 'Mohan', agents: 4, dIss: 7 };
  const t = f.text({ ...e, newTags: f.tags(e, 7) });
  assert.equal(t.title, 'Mohan · 7 tags issued');
  assert.match(t.push, /VC4 · Replacement · ₹50/); assert.match(t.push, /\+2 more/); assert.match(t.push, /^Team: 4 agents$/m);
  assert.ok(!/Hidden/.test(t.push + t.body + t.title));
});
test('missing data is never invented', () => {
  const f = load([row({ tagId: 't1', commission: 0 })]);
  assert.match(f.text({ ...E, newTags: f.tags(E, 1) }).push, /Commission: not available/);
  const ff = f.text({ ...E, ch: 'ff', newTags: f.tags({ ...E, ch: 'ff' }, 1) });
  assert.equal(ff.title, 'Ram · 1 tag issued'); assert.ok(!/Class|Commission/.test(ff.push));
  assert.equal(load([row({ tagId: 't1' })], 'yesterday').tags(E, 1), undefined);
  const st = f.text({ ...E, dIss: 0, dSt: -5, stock: 1200 });
  assert.equal(st.title, 'Ram · Stock update'); assert.match(st.push, /Stock -5, now 1,200/);
});
test('the watch forces a fresh tag feed before it builds the details', () => {
  assert.match(srv, /out\.some\(\(x\) => x\.e\.ch === 'gv' && x\.e\.dIss\)\) \{ try \{ await Promise\.race\(\[gvTodayFeed\(true\)/);
});
test('push test uses the real format and falls back when there is no live tag', () => {
  const mk = (rows) => new Function('gvApiRowsLast', 'dateKeyNow', 'vrnLengthStatus', 'db', 'recordNotification', `${src}; return entityTestNotice;`)(
    { day: 'D', rows }, () => 'D', () => 'valid', { settings: {}, notify: { watch: { entities: { e: { 'gv:d:A1': [115, 9, 9] } } } } }, () => null)();
  const t = mk([row({ tagId: 't0', agentId: 'UNDERTL', added: 'D 11' }), row({ tagId: 't1', added: 'D 10' })]);
  assert.equal(t.title, 'TEST · Ram · New tag'); assert.match(t.body, /Agent ID: A1\n[\s\S]*This month: 115 tags/);
  assert.equal(mk([]), null);
});
