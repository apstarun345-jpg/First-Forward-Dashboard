import test from 'node:test';
import assert from 'node:assert/strict';
import { noteTimes, copyIsNewer, newerUsers, sameValue } from '../config-times.js';
import { collect, plan } from '../live-sync.js';
import { newsFor, cleanNews } from '../site-copy.js';
test('the newer value wins after a restart, in either store', () => {
  const seen = new Map(), t = {}; noteTimes(seen, [['settings|gap', 1800]], () => {});
  assert.deepEqual(noteTimes(seen, [['settings|gap', 21600]], (k, at) => { t[k] = at; }, 5000), ['settings|gap']);
  assert.equal(copyIsNewer(t['settings|gap'], 4000), false); assert.equal(copyIsNewer(t['settings|gap'], 6000), true); assert.equal(copyIsNewer(undefined, 1), true);
  assert.ok(sameValue({ a: 1, b: 2 }, { b: 2, a: 1 }));
  assert.deepEqual(noteTimes(seen, [['settings|gap', 21600]], () => assert.fail()), []);
});
test('users: each newer record, nobody lost', () => {
  const r = newerUsers([{ username: 'a', p: 2, savedAt: 50 }, { username: 'b', p: 1, savedAt: 5 }, { username: 'n' }], [{ username: 'a', p: 1, savedAt: 10 }, { username: 'b', p: 9, savedAt: 9 }], 60);
  assert.deepEqual(r.users.map((u) => [u.username, u.p]), [['a', 2], ['b', 9], ['n', undefined]]);
});
test('a live site that came back with an older save does not change the Mac', () => {
  const K = '["s","gvStockApiEverySec"]', m = collect({ settings: { gvStockApiEverySec: 21600 } }), o = collect({ settings: { gvStockApiEverySec: 1800 } });
  const h = m.get(K).h, their = { [K]: o.get(K).h }, base = { [K]: [h, h] };
  assert.deepEqual(plan(m, their, base, { times: { mine: { [K]: 9e5 }, theirs: { [K]: 1e5 } } }).push, [K]);
  assert.deepEqual(plan(m, their, base, { times: { mine: { [K]: 1e5 }, theirs: { [K]: 9e5 } } }).pull, [K]);
  assert.deepEqual(plan(m, their, base, {}).pull, [K]);
});
test('news of users only, oldest first, once', () => {
  const at = (s) => new Date(Date.UTC(2026, 11, 25, 7, 0, s)).toISOString();
  const L = [{ id: '1', type: 'activity', title: 'old', createdAt: at(1) }, { id: '2', type: 'activity', routeKey: 'entityUpdate', title: 'x', createdAt: at(2) }, { id: '3', type: 'search', title: 's', target: 'admin', meta: { username: 'u', bad: {} }, createdAt: at(3) }, { id: '4', type: 'login', target: 'user:u', createdAt: at(4) }, { id: '6', type: 'activity', title: '🪟 U · Came back to the tab', createdAt: at(4) }, { id: '5', type: 'login', title: 'l', target: 'admin', createdAt: at(5) }];
  assert.deepEqual(newsFor(L, at(1)).map((x) => x.id), ['3', '5']); assert.deepEqual(newsFor(L, ''), []);
  const c = cleanNews(newsFor(L, at(1))[0], Date.parse(at(9))); assert.deepEqual([c.createdAt, c.liveAt, c.meta], [at(9), at(3), { username: 'u', from: 'live' }]);
  assert.equal(cleanNews({ id: 'x', type: 'request', createdAt: at(1) }), null);
});
// the real functions of server.js with small stand-ins for the stores
async function site({ main, users = [], vault, failSaves = 0 }) {
  const { readFileSync } = await import('node:fs'); const src = readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  const code = src.slice(src.indexOf("const CFG_VAULT_TAB"), src.indexOf("// 🛡️ v3.125.692 — TAG REQUEST"));
  const T = await import('../config-times.js'); const ctx = { saved: null, fails: failSaves };
  const db = { settings: structuredClone(main), users: structuredClone(users), notify: { workspace: {} } };
  const f = new Function('db', 'sheetsStore', 'durLoad', 'durSave', 'persist', 'profilePack', 'workspaceStore', 'TIMES', 'noteTimes', 'sameValue', 'copyIsNewer', 'newerUsers', 'console', `${code}\nreturn { cfgVaultBoot, cfgVaultTrack, cfgTimesNote, cfgVault };`);
  const api = f(db, { encode: (k, v) => structuredClone(v), decode: (k, v) => v }, async () => (vault ? { obj: { enc: structuredClone(vault) } } : null), async (t, k, o) => { if (ctx.fails-- > 0) return false; ctx.saved = o.enc; return true; }, async () => {}, { err: '' }, () => db.notify.workspace, T.TIMES, T.noteTimes, T.sameValue, T.copyIsNewer, T.newerUsers, { warn() {} });
  return { db, ctx, ...api };
}
test('6 hours stays 6 hours: the safety copy was old when the site restarted', async () => {
  const a = await site({ main: { gvStockApiEverySec: 1800, brand: 'x' } }); a.cfgTimesNote(true); await a.cfgVaultBoot(); const old = structuredClone(a.ctx.saved);
  assert.equal(old.settings.gvStockApiEverySec.v, 1800); await new Promise((r) => setTimeout(r, 5));
  a.db.settings.gvStockApiEverySec = 21600; a.cfgTimesNote(); a.cfgVaultTrack();   // saved in the main store; the safety copy did not get there
  const b = await site({ main: a.db.settings, vault: old }); b.cfgTimesNote(true); await b.cfgVaultBoot();
  assert.equal(b.db.settings.gvStockApiEverySec, 21600); assert.deepEqual(b.cfgVault.restored, []); assert.equal(b.ctx.saved.settings.gvStockApiEverySec.v, 21600);
  // changed after the start but before the safety copy was read
  const c = await site({ main: a.db.settings, vault: b.ctx.saved }); c.cfgTimesNote(true); await new Promise((r) => setTimeout(r, 5)); c.db.settings.gvStockApiEverySec = 3600; c.cfgTimesNote(); await c.cfgVaultBoot(); assert.equal(c.db.settings.gvStockApiEverySec, 3600);
  // the main store came back older: the safety copy still helps
  const newer = structuredClone(b.ctx.saved); newer.settings.gvStockApiEverySec = { at: Date.now() + 1000, v: 43200 };
  const d = await site({ main: a.db.settings, vault: newer }); d.cfgTimesNote(true); await d.cfgVaultBoot(); assert.equal(d.db.settings.gvStockApiEverySec, 43200);
});
test('a user changed just before a restart stays changed', async () => {
  const a = await site({ main: {}, users: [{ username: 'u', role: 'user', password: '1' }] }); a.cfgTimesNote(true); await a.cfgVaultBoot(); const old = structuredClone(a.ctx.saved); await new Promise((r) => setTimeout(r, 5));
  a.db.users[0].password = '2'; a.cfgTimesNote(); const b = await site({ main: a.db.settings, users: a.db.users, vault: old }); b.cfgTimesNote(true); await b.cfgVaultBoot(); assert.equal(b.db.users[0].password, '2');
});
