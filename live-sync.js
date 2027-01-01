// v3.125.992 — everything a person changes (users, settings, address book, notes, targets, deletes …) is the same on the live site and on
// the admin's own copy on a Mac. Both sides are cut into small items; the copy remembers what both had after the last exchange, so it knows
// on which side an item was changed since. No values are kept in that memory, only short check sums.
import crypto from 'node:crypto';
export const stable = (v) => {
  if (Array.isArray(v)) return `[${v.map((x) => stable(x === undefined ? null : x)).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  return JSON.stringify(v === undefined ? null : v);
};
export const hashOf = (v) => crypto.createHash('sha1').update(stable(v)).digest('hex').slice(0, 12);
const BAD = new Set(['__proto__', 'constructor', 'prototype']);
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const omit = (o, drop) => Object.fromEntries(Object.entries(o).filter(([k]) => !drop.has(k)));
// ---- what is not shared: what a server notes for itself, sessions and sign-in traces, and the switches that keep a copy quiet ----
const OWN = /^(__.*|boot.*|mirror.*|toll(Daily|Import|ImportLog)|updatedAt|updatedBy|lastBackupAt|eirAuto|sheetRows|freshLast|dailyVer|hotUrls|gvStockGap12h|complaintMailLedger|dataAlerts|stockBuildStart)$/;
export const sharedSetting = (k) => typeof k === 'string' && !!k && !BAD.has(k) && !OWN.test(k);
const LOCAL = new Set(['features/otp2fa', 'dispatchEmail/enabled']);
const USER_OWN = new Set(['lastLoginAt', 'loginHistory', 'lastLocation', 'notificationsSeenAt', 'recoveryAdminResetApplied', 'savedAt']);
const LIST_ID = { personalLinks: (x) => x.id, schedules: (x) => x.id, targets: (x) => x.ym && x.key && `${x.ym}|${x.source || ''}|${x.key}`, views: (x) => x.id, notes: (x) => x.id, scanLog: (x) => x.at && x.k && `${x.at}|${x.k}|${x.name || ''}` };
const WORK_LISTS = ['views', 'notes', 'scanLog'], WORK_MAPS = ['manualMobiles', 'addressDismiss', 'publicTagForm', 'robotMemo', 'agentNotes', 'reminders', 'callDay', 'speedLog'], WORK_WHOLE = ['tagRequestSheet', 'tagRequestSheetGv'], WATCH = ['tg', 'tgAuto'];
const ADDR = ['agentId', 'agent', 'channel', 'mobile', 'address', 'pincode', 'tl', 'dispatchName'];
const idsOf = (k, list) => { const f = LIST_ID[k]; if (!f || !Array.isArray(list)) return null; const ids = list.map((x) => (plain(x) ? String(f(x) || '') : '')); return ids.every(Boolean) && new Set(ids).size === ids.length ? ids : null; };
const key = (...p) => JSON.stringify(p);

/**
 * src: { settings, users, work, watch, resets, deleted: iterable of request ids, addrSheet: Map | null, tih: { remarks, tlMails, sent } | null }
 * → Map key → { v, h }. Address and Tag In Hand items are left out while their data is not loaded.
 */
export function collect(src) {
  const out = new Map(), add = (k, v, h = v) => out.set(k, { v, h: hashOf(h) });
  const s = src.settings || {};
  for (const k of Object.keys(s)) {
    if (!sharedSetting(k) || s[k] === undefined) continue;
    const ids = idsOf(k, s[k]);
    if (ids) { ids.forEach((id, i) => add(key('s', k, '#', id), s[k][i])); if (!ids.length) continue; } else if (plain(s[k])) { for (const x of Object.keys(s[k])) if (!BAD.has(x) && s[k][x] !== undefined && !LOCAL.has(`${k}/${x}`)) add(key('s', k, x), s[k][x]); } else add(key('s', k), s[k]);
  }
  for (const u of src.users || []) if (u && u.username) add(key('u', u.username), omit(u, USER_OWN));
  const w = src.work || {};
  for (const k of WORK_LISTS) { const ids = idsOf(k, w[k]); if (ids) ids.forEach((id, i) => add(key('w', k, '#', id), w[k][i])); }
  for (const k of WORK_MAPS) if (plain(w[k])) for (const x of Object.keys(w[k])) if (!BAD.has(x) && w[k][x] !== undefined) add(key('w', k, x), w[k][x]);
  for (const k of WORK_WHOLE) if (plain(w[k]) && Date.parse(w[k].updatedAt || '')) add(key('w', k), w[k]);
  for (const k of WATCH) if (plain((src.watch || {})[k])) add(key('t', k), src.watch[k]);
  for (const r of src.resets || []) if (r && r.username && r.at) add(key('r', r.username, String(r.at)), r);
  for (const id of src.deleted || []) if (id) add(key('d', String(id)), 1);
  if (src.addrSheet) {
    const mem = plain(w.addressBook) ? w.addressBook : {}, dead = plain(w.addressDeleted) ? w.addressDeleted : {};
    for (const k of new Set([...src.addrSheet.keys(), ...Object.keys(mem), ...Object.keys(dead)])) {
      if (!k || BAD.has(k)) continue;
      if (dead[k]) { add(key('a', k), { dead: 1 }); continue; }
      const a = mem[k] || {}, b = src.addrSheet.get(k) || {}, v = {};
      for (const f of ADDR) v[f] = String(a[f] || '').trim() || String(b[f] || '').trim();
      add(key('a', k), { ...v, updatedAt: a.updatedAt || b.updatedAt || '', importedFrom: a.importedFrom || b.importedFrom || '' }, v);
    }
  }
  if (src.tih) for (const k of ['remarks', 'tlMails', 'sent']) if (plain(src.tih[k])) for (const x of Object.keys(src.tih[k])) if (!BAD.has(x)) { const v = src.tih[k][x]; add(key('h', k, x), v, plain(v) ? v.t || v.to || 1 : v); }
  return out;
}
export const digestOf = (items) => { const h = crypto.createHash('sha1'); for (const k of [...items.keys()].sort()) h.update(`${k}:${items.get(k).h}\n`); return h.digest('hex').slice(0, 16); };
export const groupsOf = (src) => ({ a: !!src.addrSheet, h: !!src.tih });
const KEEP = new Set(['a', 'd', 'r', 'h']);   // these never disappear by themselves: a missing one was only not loaded or was trimmed
const groupOf = (p) => (p[2] === '#' ? `${p[0]}/${p[1]}` : p[0]);
/**
 * mine: Map key → { h } (the copy) · theirs: { key: h } (live) · base: { key: [mine, theirs] } after the last exchange.
 * → { push, pull, dropThere, dropHere, settled: { key: [m, r] }, clash: [keys], held: [groups] }
 */
export function plan(mine, theirs, base = {}, { groups = {}, first = false, times = {} } = {}) {
  // v3.125.1029 — of a single setting or a user the newer change wins. A site that came back with an older save does not bring the old value here.
  const later = (k) => { const m = Number((times.mine || {})[k]) || 0, r = Number((times.theirs || {})[k]) || 0; return m > 0 && r > 0 && m > r + 1000; };
  const out = { push: [], pull: [], dropThere: [], dropHere: [], settled: {}, clash: [], held: [] }, count = {}, gone = {};
  const all = new Set([...mine.keys(), ...Object.keys(theirs), ...Object.keys(base)]);
  for (const k of all) {
    let p; try { p = JSON.parse(k); } catch { continue; }
    const b = base[k], m = mine.has(k) ? mine.get(k).h : '', r = theirs[k] || '', g = p[0];
    if ((g === 'a' || g === 'h') && !groups[g]) { if (b) out.settled[k] = b; continue; }
    if (b) count[groupOf(p)] = (count[groupOf(p)] || 0) + 1;
    if (m === r) { if (m) out.settled[k] = [m, r]; continue; }
    if (!b) {
      if (g === 'd' && first) { out.settled[k] = [m, r]; continue; }   // old deletes were handled long ago; an old number may be in use again
      if (!m) out.pull.push(k); else if (!r) out.push.push(k); else { out.pull.push(k); out.clash.push(k); }
      continue;
    }
    const mc = m !== b[0], rc = r !== b[1];
    if (!mc && !rc) { out.settled[k] = b; continue; }
    if (KEEP.has(g) && ((mc && !m && !rc) || (rc && !r && !mc))) { out.settled[k] = [m, r]; continue; }
    if (rc && m && r && later(k)) { out.push.push(k); continue; }
    if (mc && rc) { if (!m) out.pull.push(k); else if (!r) out.push.push(k); else { out.pull.push(k); out.clash.push(k); } continue; }
    if (mc) (m ? out.push : out.dropThere).push(k); else (r ? out.pull : out.dropHere).push(k);
  }
  // Many at once missing on one side is more likely a storage problem than a person: nothing is deleted then.
  for (const side of ['dropThere', 'dropHere']) {
    const by = {}; for (const k of out[side]) { const g = groupOf(JSON.parse(k)); (by[g] ||= []).push(k); }
    for (const [g, l] of Object.entries(by)) if (g !== 'w/scanLog' && l.length >= 3 && l.length * 2 > count[g]) { gone[g] = 1; out.held.push(g); }
    out[side] = out[side].filter((k) => !gone[groupOf(JSON.parse(k))]);
  }
  for (const k of Object.keys(base)) if (gone[groupOf(JSON.parse(k))] && !out.settled[k]) out.settled[k] = base[k];
  return out;
}
const setIn = (o, k, v) => { const n = { ...(plain(o) ? o : {}) }; if (v === undefined) delete n[k]; else n[k] = v; return n; };
const setList = (name, list, id, v) => { const l = Array.isArray(list) ? list.slice() : [], i = l.findIndex((x) => plain(x) && String(LIST_ID[name](x) || '') === id); if (v === undefined) { if (i >= 0) l.splice(i, 1); } else if (i >= 0) l[i] = v; else l.push(v); return l; };
/**
 * Writes one item into `to` = { settings, users, work, watch, resets, tih }. v undefined = delete.
 * → '' (refused) or what was touched: 'settings' | 'users' | 'notify' | 'resets' | 'tih' | 'request'
 */
export function write(to, k, v) {
  let p; try { p = JSON.parse(k); } catch { return ''; }
  if (!Array.isArray(p) || p.length < 2 || p.length > 4 || p.some((x) => typeof x !== 'string' || !x || x.length > 300 || BAD.has(x))) return '';
  const [g, a, b, c] = p, list = p.length === 4 && b === '#';
  if (g === 's') {
    if (!sharedSetting(a) || (p.length === 3 && LOCAL.has(`${a}/${b}`))) return '';
    if (list) { if (!LIST_ID[a] || (v !== undefined && (!plain(v) || String(LIST_ID[a](v)) !== c))) return ''; to.settings[a] = setList(a, to.settings[a], c, v); } else if (p.length === 3) to.settings[a] = setIn(to.settings[a], b, v); else if (p.length === 2 && v !== undefined) to.settings[a] = v; else return '';
    return 'settings';
  }
  if (g === 'u' && p.length === 2) {
    const i = to.users.findIndex((u) => u && u.username === a), old = to.users[i];
    const admins = (l) => l.filter((u) => u && u.role === 'admin' && u.approved).length;
    let next = to.users.slice();
    if (v === undefined) { if (i < 0) return 'users'; next.splice(i, 1); } else {
      if (!plain(v) || v.username !== a || !['admin', 'user'].includes(v.role) || typeof v.password !== 'string' || !v.password) return '';
      const row = { ...omit(v, USER_OWN) }; for (const f of USER_OWN) if (old && old[f] !== undefined) row[f] = old[f];
      if (i >= 0) next[i] = row; else next.push(row);
    }
    if (admins(to.users) && !admins(next)) return '';
    if (i >= 0 && v !== undefined) { for (const f of Object.keys(old)) if (!(f in next[i])) delete old[f]; Object.assign(old, next[i]); } else to.users.splice(0, to.users.length, ...next);
    return 'users';
  }
  if (g === 'w') {
    if (list && WORK_LISTS.includes(a)) { if (v !== undefined && (!plain(v) || String(LIST_ID[a](v)) !== c)) return ''; const l = setList(a, to.work[a], c, v); to.work[a] = a === 'scanLog' ? l.sort((x, y) => (String(x.at) < String(y.at) ? -1 : 1)) : l; } else if (p.length === 3 && WORK_MAPS.includes(a)) to.work[a] = setIn(to.work[a], b, v); else if (p.length === 2 && WORK_WHOLE.includes(a) && plain(v)) to.work[a] = v; else return '';
    return 'notify';
  }
  if (g === 't' && p.length === 2 && WATCH.includes(a) && plain(v)) { to.watch[a] = v; return 'notify'; }
  if (g === 'r' && p.length === 3 && plain(v) && v.username === a && String(v.at) === b) { const i = to.resets.findIndex((r) => r && r.username === a && String(r.at) === b); if (i >= 0) to.resets[i] = v; else to.resets.push(v); return 'resets'; }
  if (g === 'd' && p.length === 2 && v !== undefined) return 'request';   // the caller removes it
  if (g === 'a' && p.length === 2 && plain(v)) {
    const mem = (to.work.addressBook = plain(to.work.addressBook) ? to.work.addressBook : {}), dead = (to.work.addressDeleted = plain(to.work.addressDeleted) ? to.work.addressDeleted : {});
    if (v.dead) { delete mem[a]; dead[a] = new Date().toISOString(); } else {
      const e = { ...(mem[a] || {}), key: a }; delete e.pendingSync; for (const f of [...ADDR, 'updatedAt', 'importedFrom']) e[f] = String(v[f] || '').slice(0, 600);
      mem[a] = e; delete dead[a];
    }
    return 'notify';
  }
  if (g === 'h' && p.length === 3 && to.tih && plain(to.tih[a]) && ['remarks', 'tlMails', 'sent'].includes(a)) { if (v === undefined) delete to.tih[a][b]; else to.tih[a][b] = v; return 'tih'; }
  return '';
}
