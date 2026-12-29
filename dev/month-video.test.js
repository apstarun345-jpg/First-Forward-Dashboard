// v3.125.1064 — Month Video: the numbers behind the film
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const w = { FF: { util: { esc: String }, pages: {} }, localStorage: { getItem: () => null, setItem() {} } }; w.window = w; vm.createContext(w); vm.runInContext(read('monthVideo.js'), w); const { build, nice } = w.FF.monthVideo;
const team = (name, agents) => ({ name, agents, direct: false, names: new Map([[name, 1]]) }), A = team('UMESH SHARMA', 2), Gt = team('VARSHA KANWAR', 1);
const board = { people: [{ ch: 'ff', id: '1', name: 'ONE', team: A }, { ch: 'ff', id: '2', name: 'TWO', team: A }, { ch: 'ff', id: '3', name: 'SOLO', direct: true }, { ch: 'gv', id: 'APS1', name: 'GEE', team: Gt }] };
const e = (ym, day, n, id, extra = {}) => ({ ym, day, n, cls: 'VC4', agentId: id, agentName: '', tlName: '', masterId: '77', ...extra });
const daily = [e('2026-12', 1, 3, '1'), e('2026-12', 2, 4, '2'), e('2026-12', 3, 9, '3', { cls: 'VC20' }), e('2026-12', 1, 5, '', { masterId: '5845036' }), e('2026-12', 2, 1, '', { masterId: '5845036.0', cls: 'VC12' }), e('2026-11', 1, 2, '1'), e('2026-11', 20, 50, '1')];
const gvRows = [{ ym: '2026-12', day: 1, agentId: 'APS1', agentName: 'GEE', tlName: 'VARSHA KANWAR' }, { ym: '2026-12', day: 2, agentId: '', agentName: '', tlName: 'Varsha  Kanwar' }];
const get = (o) => build({ daily, gvRows, board, ym: '2026-12', latestYm: '2026-12', ...o });
test('a running month ends on the last day both channels have, and is compared with the same days', () => {
  const D = get({}); assert.equal(D.days, 2); assert.equal(D.soFar, true); assert.equal(D.total, 13); assert.deepEqual({ ...D.split }, { ff: 7, gv: 6 }); assert.equal(D.prev, 2); assert.equal(D.prevShort, '1–2 November'); assert.equal(D.cls.map((x) => `${x.c}:${x.n}`).join(), 'VC4:12,VC12:1');
});
test('a TL has the whole team; direct agents only when asked for; team agents are never named', () => {
  const D = get({}); assert.equal(D.race.map((r) => `${r.name}:${r.total}`).join(), 'Umesh Sharma:7,Varsha Kanwar:2'); assert.equal(D.race[0].cum.join(), '0,3,7');
  const all = get({ ch: 'ff', who: 'all' }); assert.equal(all.days, 3); assert.equal(all.race.map((r) => r.name).join(), 'Solo,Umesh Sharma'); assert.equal(all.split, null); assert.equal(all.best.day, 3); assert.equal(all.cls.map((x) => x.c).join(), 'VC4,VC20');
  assert.equal(D.climb.name, 'Umesh Sharma');
});
test('a finished month is full, even with no tag on its last day; nothing → no film', () => {
  const D = build({ daily, gvRows, board, ym: '2026-11', latestYm: '2026-12', ch: 'ff' }); assert.equal(D.days, 30); assert.equal(D.soFar, false); assert.equal(D.total, 52); assert.equal(D.climb, null);
  assert.equal(build({ daily, gvRows, board, ym: '2026-10', latestYm: '2026-12' }), null);
});
test('names: capitals are softened, short codes stay', () => { assert.equal(nice('UMESH SHARMA'), 'Umesh Sharma'); assert.equal(nice('PRAKHAR SINGH US'), 'Prakhar Singh US'); assert.equal(nice('TO2 Corporation'), 'TO2 Corporation'); assert.equal(nice('SONU APS'), 'Sonu APS'); });
test('wired into menu, loader and permissions', () => { assert.match(read('app.js'), /id: 'monthVideo'/); assert.match(read('lazy.js'), /monthVideo: \[/); assert.match(read('server.js'), /key: 'monthVideo'/); assert.ok(fs.existsSync(new URL('../libs/mp4-muxer.js', import.meta.url))); });
