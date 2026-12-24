// v3.125.1011 — what the admin's own copy on a Mac keeps by itself, every day (the live server has neither the disk nor the memory for it):
//   1. Time machine: which tag was with whom, one file per day, and what changed between two days.
//   2. Morning report: a folder per day in "First Forward Reports" with an Excel file and a one-page PDF.
//   3. Backup: requests, addresses, settings and users of the last 30 days, and one a month before that.
//   5. Bank files (v3.125.1012): an Excel or CSV put into "First Forward Reports/Bank files" is read by itself and gets a report.
//   4. Watch: a notification when the live site stops answering, is very slow, or is back.
import fs from 'node:fs/promises';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { normBarcode, normCls, mapBucketOf } from './stock-age.js';
import { hashOf } from './live-sync.js';
import { createPage } from './mac-pdf.js';
import { tablesOf, understand, bankReport, asBarcode, asTag, asVrn, asDay } from './bank-file.js';

const gzip = promisify(zlib.gzip), gunzip = promisify(zlib.gunzip);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const DAY = /^\d{4}-\d{2}-\d{2}$/, tick = () => new Promise((r) => setImmediate(r));
const S = (v) => String(v == null ? '' : v).trim();
export const nameKey = (v) => S(v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
export const addDay = (k, n) => { const d = new Date(`${k}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const istDay = (t) => new Date(t + 19800e3).toISOString().slice(0, 10);
export const STOCK_CLASSES = ['VC4', 'VC5', 'VC6', 'VC7', 'VC12', 'VC16'];
export const stockClass = (c) => { const k = normCls(c); return k === 'VC20' ? 'VC4' : k; };   // VC4 and VC20 are the same tag in stock
export const showBarcode = (b) => (/^\d{16}$/.test(b) ? `${b.slice(0, 6)}-${b.slice(6, 9)}-${b.slice(9)}` : b);
// First Forward TLs hold stock on IDs of their own that carry no TL in the sheet (same list as AI Business Analyst).
const TL_OWN = { 41110975: 'UMESH', '585092066506199046': 'UMESH', 44190061: 'TOCCOPAY', '611167400515081045': 'TOCCOPAY', 39387859: 'TALONMIND', '570760702948586096': 'TALONMIND', 38504612: 'TO2', '565259019342622612': 'TO2', 31756743: 'SUNIL MATALE', '537745252870551764': 'SUNIL MATALE', 46161883: 'SADHIK', '626677413492820536': 'SADHIK' };

// ---- 1. the stock of a day ------------------------------------------------------------------------------------------------------------------
/** Every tag in stock once, with its holder: the GV agent it is assigned to, else the First Forward agent, else the office. */
export async function readStock(index, isDirect = () => false) {
  if (!index || !index.ff || !index.mapGv) throw new Error('The stock is not ready yet');
  const holders = [['office', '', 'Office stock', '', 0]], hAt = new Map([['office', 0]]), cls = [], cAt = new Map(), seen = new Set(), rows = [];
  const holder = (ch, id, name, tl) => {
    const k = `${ch}|${id ? id.toUpperCase() : `n:${nameKey(name)}`}`; let i = hAt.get(k);
    if (i === undefined) { i = holders.length; hAt.set(k, i); holders.push([ch, id, name || id, tl, isDirect({ agentId: id, agentName: name, tlName: tl }, ch) ? 1 : 0]); } else if (!holders[i][3] && tl) { holders[i][3] = tl; holders[i][4] = 0; }
    return i;
  };
  const put = (barcode, tag, c, h) => {
    const b = normBarcode(barcode), t = S(tag).toUpperCase(), k = b || t; if (!k || seen.has(k)) return; seen.add(k);
    const cn = stockClass(c); let ci = cAt.get(cn); if (ci === undefined) { ci = cls.length; cAt.set(cn, ci); cls.push(cn); }
    rows.push([k, b ? t : '', h, ci]);
  };
  const scan = async (c, fn) => { const n = c.count ?? (c.raw || []).length; for (let i = 0; i < n; i += 4000) { if (typeof c.each === 'function') c.each(fn, i, i + 4000); else (c.raw || []).slice(i, i + 4000).forEach(fn); await tick(); } };
  await scan(index.ff, (r) => {
    const m = mapBucketOf(r, index.mapGv, index.mapOpts || {});
    put(r[1], r[0], r[2], m.gvInfo ? holder('gv', S(m.gvInfo[1]).toUpperCase(), S(m.gvInfo[0]), S(m.gvInfo[2])) : m.ffMapped ? holder('ff', S(r[5]).replace(/\.0+$/, ''), S(r[4]), S(r[6])) : 0);
  });
  if (index.gv) await scan(index.gv, (r) => { if (r[11] === 1 && (S(r[5]) || S(r[4]))) put(r[1], r[0], r[2], holder('gv', S(r[5]).toUpperCase(), S(r[4]), S(r[6]))); });
  rows.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { v: 1, holders, cls, b: rows.map((r) => r[0]).join('\n'), t: rows.map((r) => r[1]).join('\n'), h: rows.map((r) => r[2]), c: rows.map((r) => r[3]) };
}
/** Teams: a TL's own ID belongs to the TL's team. gvTl / ffTl: Map TL ID → TL name. → same list with [5] = team ('' = direct agent) and [6] = the TL's own ID */
export function teamsOf(holders, tlIds = {}) {
  const names = { ff: new Map(), gv: new Map() };
  for (const h of holders) if (h[0] !== 'office' && !h[4] && h[3]) names[h[0]].set(nameKey(h[3]), h[3]);
  return holders.map((h) => {
    if (h[0] === 'office') return [...h.slice(0, 5), '', 0];
    const ids = tlIds[h[0]], byId = ids && ids.get(S(h[1]).toUpperCase()); let own = byId && names[h[0]].get(nameKey(byId));
    if (!own && h[0] === 'ff') { const hint = TL_OWN[h[1]]; if (hint) for (const [k, n] of names.ff) if (k.includes(hint)) own = n; if (!own && names.ff.has(nameKey(h[2]))) own = names.ff.get(nameKey(h[2])); }
    if (own) return [h[0], h[1], h[2], own, 0, own, 1];
    return [...h.slice(0, 5), h[4] ? '' : h[3], 0];
  });
}
/** Counts per holder and class. */
export function countStock(day) {
  const out = day.holders.map(() => ({ n: 0, cls: {} })), all = { n: day.h.length, office: 0, ff: 0, gv: 0, cls: {}, officeCls: {}, ffCls: {}, gvCls: {} };
  for (let i = 0; i < day.h.length; i++) {
    const o = out[day.h[i]], c = day.cls[day.c[i]], ch = day.holders[day.h[i]][0]; o.n++; o.cls[c] = (o.cls[c] || 0) + 1;
    all[ch]++; all.cls[c] = (all.cls[c] || 0) + 1; all[`${ch}Cls`][c] = (all[`${ch}Cls`][c] || 0) + 1;
  }
  return { list: out, all };
}
const holderKey = (h) => (h[0] === 'office' ? 'office' : `${h[0]}|${h[1] ? S(h[1]).toUpperCase() : `n:${nameKey(h[2])}`}`);
/**
 * What happened to every tag between two saved days. `issued`: Map tag key (barcode or tag ID) → { d } of the tags sold since.
 * kinds: new (came into stock) · moved (from one holder to another) · issued · gone (left the stock, no issuance found)
 */
export async function compareDays(a, b, issued) {
  const at = new Map(), ab = a.b ? a.b.split('\n') : [], at2 = a.t.split('\n'), bb = b.b ? b.b.split('\n') : [], bt = b.t.split('\n'), out = new Map(), tags = [], sum = { before: ab.length, after: bb.length, new: 0, moved: 0, issued: 0, gone: 0 };
  for (let i = 0; i < ab.length; i++) at.set(ab[i], i);
  const row = (h) => { const k = holderKey(h); let r = out.get(k); if (!r) out.set(k, r = { k, h, before: 0, after: 0, new: 0, in: 0, out: 0, issued: 0, gone: 0 }); else if (h[3]) r.h = h; return r; };
  for (let i = 0; i < ab.length; i++) row(a.holders[a.h[i]]).before++;
  for (let i = 0; i < bb.length; i++) {
    if (i % 20000 === 19999) await tick();
    const h = b.holders[b.h[i]], r = row(h), j = at.get(bb[i]); r.after++;
    if (j === undefined) { r.new++; sum.new++; tags.push(['new', bb[i], bt[i], b.cls[b.c[i]], null, h, '']); continue; }
    at.delete(bb[i]); const f = a.holders[a.h[j]]; if (holderKey(f) === holderKey(h)) continue;
    r.in++; row(f).out++; sum.moved++; tags.push(['moved', bb[i], bt[i], b.cls[b.c[i]], f, h, '']);
  }
  for (const [k, i] of at) { const f = a.holders[a.h[i]], x = issued.get(k), kind = x ? 'issued' : 'gone'; row(f)[kind]++; sum[kind]++; tags.push([kind, k, at2[i], a.cls[a.c[i]], f, null, x ? x.d || '' : '']); }
  return { sum, rows: [...out.values()], tags };
}

// ---- 3. backup -------------------------------------------------------------------------------------------------------------------------------
const SECRET = /pass(word|wd|phrase)?$|secret|token|api_?key|private_?key|credential|auth_?key/i;
/** A copy without passwords, tokens and keys (a user's password check sum stays, or a user could not be brought back). */
export function withoutSecrets(v) {
  if (Array.isArray(v)) return v.map(withoutSecrets);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([k, x]) => !(SECRET.test(k) && (typeof x === 'string' || typeof x === 'number'))).map(([k, x]) => [k, withoutSecrets(x)]));
  return v;
}
/** The saved value with the secrets of the present one put back. */
export function keepSecrets(saved, now) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved) || !now || typeof now !== 'object' || Array.isArray(now)) return saved;
  const out = { ...saved }; for (const [k, x] of Object.entries(now)) { if (k in out) out[k] = keepSecrets(out[k], x); else if (SECRET.test(k) && (typeof x === 'string' || typeof x === 'number')) out[k] = x; } return out;
}
const PART = { s: 'settings', u: 'users', a: 'addresses', w: 'notes' };
const partOf = (k) => { try { const p = JSON.parse(k); if (p.slice(1).some((x) => p[0] === 's' && x !== '#' && SECRET.test(x))) return ''; return PART[p[0]] || ''; } catch { return ''; } };
const safeItem = (k, v) => (partOf(k) === 'users' ? v : withoutSecrets(v));
/** items: Map key → { v } of this site (live-sync.js) → { key: value } for the file */
export function packItems(items) { const out = {}; for (const [k, i] of items) if (partOf(k) && !(partOf(k) === 'addresses' && i.v && i.v.dead)) out[k] = safeItem(k, i.v); return out; }
const label = (k, v) => { const p = JSON.parse(k).filter((x) => x !== '#').slice(1); return partOf(k) === 'addresses' ? S(v && v.agent) || p[0] : partOf(k) === 'users' ? S(v && v.name) || p[0] : p.join(' · ').slice(0, 80); };
const alike = (k, a, b) => { const f = partOf(k) === 'addresses' ? (v) => { const { updatedAt, importedFrom, ...r } = v || {}; return r; } : (v) => v; return hashOf(f(safeItem(k, a))) === hashOf(f(b)); };
/** What a backup would bring back. Things made since then are never removed. */
export function planRestore(saved, now, { requests = [], have = new Set(), deleted = new Set() } = {}) {
  const parts = {}; for (const n of ['requests', 'addresses', 'users', 'settings', 'notes']) parts[n] = { saved: 0, missing: [], changed: [], deleted: 0 };
  for (const [k, v] of Object.entries(saved)) {
    const n = partOf(k); if (!n) continue; const o = parts[n], cur = now.get(k); o.saved++;
    if (!cur || (cur.v && cur.v.dead)) o.missing.push([k, v]); else if (!alike(k, cur.v, v)) o.changed.push([k, keepSecrets(v, cur.v)]);
  }
  for (const r of requests) { const id = S(r && r.id); if (!id) continue; parts.requests.saved++; if (have.has(id)) continue; if (deleted.has(id)) parts.requests.deleted++; else parts.requests.missing.push([id, r]); }
  return parts;
}
/** Which backup files go: 30 days of daily ones stay, then the first of each month; the last 10 made before a restore. */
export function oldBackups(files, today) {
  const from = addDay(today, -30), first = new Set(), drop = [], before = [];
  for (const f of [...files].sort()) {
    if (/-before-/.test(f)) { before.push(f); continue; }
    const d = f.slice(0, 10); if (!DAY.test(d) || d >= from) continue;
    if (/-pm\./.test(f) || first.has(d.slice(0, 7))) drop.push(f); else first.add(d.slice(0, 7));
  }
  return [...drop, ...before.slice(0, -10)];
}

// ---- 4. the live site ------------------------------------------------------------------------------------------------------------------------
/** One look every few minutes. look: { online, ok, ms } → { say: '' | 'down' | 'slow' | 'back' } */
export function createWatch(st = {}) {
  const s = { fails: 0, slow: 0, state: 'ok', since: 0, ...st };
  return { s, see(look, now = Date.now()) {
    if (!look.online) { s.fails = 0; s.slow = 0; return { say: '' }; }   // the Mac's own internet is off: nothing is known about the live site
    if (!look.ok) { s.slow = 0; if (++s.fails === 3 && s.state !== 'down') { s.state = 'down'; s.since = now; return { say: 'down' }; } return { say: '' }; }
    s.fails = 0; const was = s.state, slow = look.ms > 15e3; s.slow = slow ? s.slow + 1 : 0;
    if (s.state === 'ok' && s.slow === 3) { s.state = 'slow'; s.since = now; return { say: 'slow' }; }
    if (was !== 'ok' && !slow) { s.state = 'ok'; const mins = Math.max(1, Math.round((now - s.since) / 60e3)); s.since = 0; return { say: 'back', was, mins }; }
    return { say: '' };
  } };
}

// ---- 2. the morning report -------------------------------------------------------------------------------------------------------------------
let XL = null;
/** The Excel writer of the site itself (xlsx.js), so the file looks like every other download. */
export async function excel(sheets) {
  if (!XL) {
    const FF = { util: { colLetter: (i) => { let s = '', n = i + 1; while (n > 0) { s = String.fromCharCode(65 + ((n - 1) % 26)) + s; n = Math.floor((n - 1) / 26); } return s; } } }, box = vm.createContext({ window: { FF }, Blob, TextEncoder, Uint8Array, Uint32Array, DataView, ArrayBuffer, Date });
    vm.runInContext(readFileSync(path.join(HERE, 'xlsx.js'), 'utf8'), box); XL = FF.xlsx;
  }
  return Buffer.from(await XL.build(sheets).arrayBuffer());
}
const num = (v) => Number(v) || 0, nf = (v) => Math.round(num(v)).toLocaleString('en-IN');
const nice = (d) => (DAY.test(d) ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : d);
const CH = { ff: 'First Forward', gv: 'GV Partner', office: 'Office' };
/**
 * o: { today, day (stock of today), tlIds, agents (rows of the Dispatch Planner), plan, issued: { ff: { d, rows }, gv: { d, rows } }, lastIssue: Map key → day, limits }
 * → { sheets, facts } — a TL is always judged by the whole team, and agents under a TL are not listed as inactive on their own.
 */
export function reportData(o) {
  const holders = teamsOf(o.day.holders, o.tlIds), { list, all } = countStock(o.day), CLS = [...STOCK_CLASSES, ...Object.keys(all.cls).filter((c) => !STOCK_CLASSES.includes(c)).sort()], cells = (c) => CLS.map((k) => c[k] || 0);
  const plan = o.plan || { agents: [], tls: [] }, info = new Map((o.agents || []).map((r) => [`${r.ch}|${S(r.agentId).toUpperCase()}`, r]));
  const teams = new Map(), team = (ch, name) => { const k = `${ch}|${nameKey(name)}`; let t = teams.get(k); if (!t) teams.set(k, t = { ch, name, n: 0, cls: {}, ids: new Set(), cur: 0, last: 0, seen: '' }); return t; };
  const seenOf = (ch, id, name) => { const a = o.lastIssue.get(`${ch}|${S(id).toUpperCase()}`) || '', b = o.lastIssue.get(`${ch}|n:${nameKey(name)}`) || ''; return id && a ? a : b; };
  const agentRows = [], quiet = [];
  holders.forEach((h, i) => {
    const s = list[i]; if (!i || !s.n) return; const [ch, id, name, , , tl, own] = h, r = info.get(`${ch}|${S(id).toUpperCase()}`) || {}, cur = num(r.cur && r.cur.total), last = num(r.last && r.last.total), seen = seenOf(ch, id, name);
    agentRows.push([name, id, CH[ch], tl || 'Direct agent', own ? 'TL own ID' : tl ? 'Agent' : 'Direct', ...cells(s.cls), s.n, cur, last, seen ? nice(seen) : '']);
    if (tl) { const t = team(ch, tl); t.n += s.n; for (const [k, v] of Object.entries(s.cls)) t.cls[k] = (t.cls[k] || 0) + v; t.ids.add(`${ch}|${S(id).toUpperCase()}`); if (seen > t.seen) t.seen = seen; } else quiet.push({ ch, id, name, type: 'Direct agent', n: s.n, cur, last, seen });
  });
  for (const r of o.agents || []) { if (r.direct || !r.tlName) continue; const t = teams.get(`${r.ch}|${nameKey(r.tlName)}`); if (!t) continue; t.cur += num(r.cur && r.cur.total); t.last += num(r.last && r.last.total); const seen = seenOf(r.ch, r.agentId, r.agentName); if (seen > t.seen) t.seen = seen; }
  for (const t of teams.values()) quiet.push({ ch: t.ch, id: '', name: t.name, type: `TL (team of ${t.ids.size})`, n: t.n, cur: t.cur, last: t.last, seen: t.seen });
  const active = (q) => { const d = (o.issued[q.ch] || {}).d || o.today; return !!q.seen && q.seen > addDay(d, -7); }, off = quiet.filter((q) => !active(q)).sort((a, b) => b.n - a.n), on = quiet.length - off.length;
  const sold = []; for (const ch of ['ff', 'gv']) { const x = o.issued[ch]; if (!x || !x.d) continue; const m = new Map(); for (const r of x.rows) { const k = r.id ? S(r.id).toUpperCase() : `n:${nameKey(r.name)}`; let e = m.get(k); if (!e) m.set(k, e = { r, n: 0, vc4: 0, vc20: 0, big: 0 }); e.n++; const c = normCls(r.c); if (c === 'VC4') e.vc4++; else if (c === 'VC20') e.vc20++; else e.big++; } for (const e of [...m.values()].sort((a, b) => b.n - a.n)) sold.push([e.r.name || e.r.id, e.r.id, CH[ch], e.r.tl || '', nice(x.d), e.vc4, e.vc20, e.big, e.n]); }
  const soldBy = (ch) => ((o.issued[ch] || {}).rows || []).length, need = [...plan.agents.filter((r) => r.direct), ...plan.tls.filter((r) => !r.direct)].filter((r) => r.net > 0).sort((a, b) => ({ High: 0, Medium: 1 }[a.priority] ?? 2) - ({ High: 0, Medium: 1 }[b.priority] ?? 2) || b.net - a.net);
  const limits = Object.entries(o.limits || {}).map(([k, v]) => ({ k, limit: num(v), have: all.officeCls[k] || 0 })), low = limits.filter((x) => x.limit > 0 && x.have < x.limit);
  const runs = new Map(((o.runOut || {}).rows || []).map((r) => [r.cls, r])), lastsOf = (c) => { const r = runs.get(c); return !r ? ['', '', '', ''] : r.days === null ? [0, 'nothing sent', '', ''] : [Math.round(r.perDay), r.days, r.state === 'now' ? 'NOW' : r.order ? nice(r.order) : '', r.qty || '']; };
  const teamRows = [...teams.values()].sort((a, b) => b.n - a.n).map((t) => [t.name, CH[t.ch], t.ids.size, ...cells(t.cls), t.n, t.cur, t.last, t.seen ? nice(t.seen) : '']);
  agentRows.sort((a, b) => b[5 + CLS.length] - a[5 + CLS.length]);
  const total = (rows, from, to, head) => [head, ...Array.from({ length: rows[0] ? rows[0].length - 1 : 0 }, (_, i) => (i + 1 >= from && i + 1 <= to ? rows.reduce((n, r) => n + num(r[i + 1]), 0) : ''))];
  const withTotal = (rows, from, to) => (rows.length ? [...rows, total(rows, from, to, 'TOTAL')] : rows);
  const facts = { all, low, runs, limits, classes: CLS, active: on, inactive: off.length, off, need, sold: { ff: soldBy('ff'), gv: soldBy('gv') }, soldDay: { ff: (o.issued.ff || {}).d || '', gv: (o.issued.gv || {}).d || '' }, month: (o.agents || []).reduce((n, r) => n + num(r.cur && r.cur.total), 0), teams: teams.size };
  const sheets = [
    { name: 'Summary', header: ['Class', 'First Forward', 'GV Partner', 'Office', 'Total stock', 'Office limit', 'Office status', 'Office sends per day', 'Office lasts (days)', 'Order from the bank by', 'Order about'], rows: withTotal(CLS.map((c) => { const l = limits.find((x) => x.k === c); return [c === 'VC4' ? 'VC4/VC20' : c, all.ffCls[c] || 0, all.gvCls[c] || 0, all.officeCls[c] || 0, all.cls[c] || 0, l ? l.limit : '', l ? (l.have < l.limit ? 'LOW' : 'OK') : '', ...lastsOf(c)]; }), 1, 4) },
    { name: 'Agent stock', header: ['Agent', 'Agent ID', 'Channel', 'TL', 'Type', ...CLS.map((c) => (c === 'VC4' ? 'VC4/VC20' : c)), 'Total stock', 'This month', 'Last month', 'Last issued'], rows: withTotal(agentRows, 5, 7 + CLS.length) },
    { name: 'TL team stock', header: ['TL', 'Channel', 'IDs with stock', ...CLS.map((c) => (c === 'VC4' ? 'VC4/VC20' : c)), 'Total stock', 'This month', 'Last month', 'Last issued'], rows: withTotal(teamRows, 2, 5 + CLS.length) },
    { name: 'Issued', header: ['Agent', 'Agent ID', 'Channel', 'TL', 'Date', 'VC4', 'VC20', 'VC5+', 'Total'], rows: withTotal(sold, 5, 8) },
    { name: 'Not active 7 days', header: ['Name', 'ID', 'Channel', 'Type', 'Total stock', 'This month', 'Last month', 'Last issued'], rows: withTotal(off.map((q) => [q.name, q.id, CH[q.ch], q.type, q.n, q.cur, q.last, q.seen ? nice(q.seen) : 'not in 60 days']), 4, 6) },
    { name: 'Dispatch list', header: ['Name', 'ID', 'Channel', 'Type', 'Priority', 'Stock', 'This month', 'Per day', 'Days left', 'Send VC4/VC20', 'Send VC5+', 'Send total'], rows: withTotal(need.map((r) => [r.name, r.id || '', CH[r.ch], r.kind === 'tl' ? 'TL team' : 'Direct agent', r.priority, r.stockV, r.curV, Math.round(r.rate * 10) / 10, r.cover == null ? '' : Math.round(r.cover), r.netA, r.netB, r.net]), 9, 11) }
  ];
  return { sheets, facts };
}
export function reportPdf(f, today, brand = 'First Forward & GV Partner') {
  const p = createPage(), X = 32, WD = 531;
  p.rect(0, 0, 595, 74, '#0b1a3d').text(brand, X, 32, { size: 17, bold: true, color: '#ffffff', max: 380 }).text('Morning report', X, 54, { size: 11, color: '#cfe0f8' }).text(nice(today), 563, 32, { size: 13, bold: true, color: '#ffffff', right: true });
  const box = [['Total stock', nf(f.all.n), `Field ${nf(f.all.ff + f.all.gv)}`, '#2563eb'], ['Office stock', nf(f.all.office), f.low.length ? `${f.low.length} class${f.low.length > 1 ? 'es' : ''} below limit` : 'All classes fine', f.low.length ? '#dc2626' : '#16a34a'], ['Issued, last day', nf(f.sold.ff + f.sold.gv), `FF ${nf(f.sold.ff)} - GV ${nf(f.sold.gv)}`, '#0f766e'], ['Not active 7 days', nf(f.inactive), `${nf(f.active)} active`, '#ea580c']], w = (WD - 30) / 4;
  box.forEach(([a, b, c, col], i) => { const x = X + i * (w + 10); p.rect(x, 90, w, 62, '#f1f6fd').rect(x, 90, 4, 62, col).text(a, x + 12, 105, { size: 8.5, bold: true, color: '#475569' }).text(b, x + 12, 128, { size: 18, bold: true }).text(c, x + 12, 144, { size: 8, color: '#475569', max: w - 16 }); });
  const title = (t, y, note) => { p.text(t, X, y, { size: 11, bold: true, color: '#0b1a3d' }); if (note) p.text(note, 563, y, { size: 8, color: '#64748b', right: true }); return y + 7; };
  let y = title('Stock by class', 176);
  y = p.table(X, y, WD, [{ h: 'Class', w: 1.4 }, { h: 'First Forward', w: 1.3, right: true }, { h: 'GV Partner', w: 1.3, right: true }, { h: 'Office', w: 1.1, right: true }, { h: 'Office limit', w: 1.1, right: true }, { h: 'Office lasts', w: 1.3, right: true }, { h: 'Total', w: 1.2, right: true }], f.classes.slice(0, 8).map((c) => { const l = f.limits.find((x) => x.k === c), u = f.runs.get(c), r = [c === 'VC4' ? 'VC4/VC20' : c, nf(f.all.ffCls[c]), nf(f.all.gvCls[c]), nf(f.all.officeCls[c]), l ? nf(l.limit) : '-', u && u.days !== null ? `${nf(u.days)} day${u.days === 1 ? '' : 's'}` : '-', nf(f.all.cls[c])]; if ((l && l.have < l.limit) || (u && u.state === 'now' && u.limit)) { r.back = '#fde4e4'; r.color = '#991b1b'; r.bold = true; } return r; }));
  y = title('Send stock first (direct agents and TL teams)', y + 24, `${f.need.length} in all, full list in the Excel file`);
  y = p.table(X, y, WD, [{ h: 'Name', w: 3 }, { h: 'Channel', w: 1.4 }, { h: 'Priority', w: 1 }, { h: 'Stock', w: 0.9, right: true }, { h: 'Days left', w: 0.9, right: true }, { h: 'Send', w: 0.9, right: true }], f.need.slice(0, 12).map((r) => [r.name, r.ch === 'gv' ? 'GV Partner' : 'First Forward', r.priority, nf(r.stockV), r.cover == null ? '-' : nf(r.cover), nf(r.net)]), { head: '#0f766e' });
  y = title('Most stock, nothing issued for 7 days', y + 24, `${f.inactive} in all`);
  y = p.table(X, y, WD, [{ h: 'Name', w: 3 }, { h: 'Channel', w: 1.4 }, { h: 'Type', w: 1.6 }, { h: 'Stock', w: 0.9, right: true }, { h: 'Last issued', w: 1.3, right: true }], f.off.slice(0, 10).map((r) => [r.name, r.ch === 'gv' ? 'GV Partner' : 'First Forward', r.type, nf(r.n), r.seen ? nice(r.seen) : 'not in 60 days']), { head: '#c2410c' });
  p.text(`Issued: First Forward ${nice(f.soldDay.ff) || '-'}, GV Partner ${nice(f.soldDay.gv) || '-'}. Month so far ${nf(f.month)} tags. A TL counts with the whole team.`, X, 822, { size: 7.5, color: '#64748b' });
  return p.build();
}

// ---- all together ------------------------------------------------------------------------------------------------------------------------------
/**
 * deps: { dir, reports, now(), uptime(), stock() → { index, at }, refreshStock(), isDirect(row, ch), issued(from, to) → { rows: [{ d, ch, t, b, c, id, name, tl }], errors },
 *         agents() → Dispatch Planner rows, plan(rows), limits(), brand(), site() → { items, requests, deleted }, apply(list), addRequests(list), notify({ title, body, link }), look(), open(folder), log(msg) }
 */
export function createKeeper(deps) {
  const now = deps.now || Date.now, log = deps.log || (() => {}), at = (n) => path.join(deps.dir, n), HIST = at('history'), BACK = at('backup'), ISS = at('issued');
  for (const d of [HIST, BACK, ISS]) mkdirSync(d, { recursive: true, mode: 0o700 });
  let st = { days: {}, reports: {}, watch: {}, events: [] }; try { st = { ...st, ...JSON.parse(readFileSync(at('keeper.json'), 'utf8')) }; } catch { /* first time */ }
  const watch = createWatch(st.watch), mem = new Map(), busy = new Set(), err = {}, next = {};
  const write = async (f, buf) => { await fs.writeFile(`${f}.tmp`, buf, { mode: 0o600 }); await fs.rename(`${f}.tmp`, f); };
  let saving = Promise.resolve(); const save = () => (saving = saving.catch(() => {}).then(() => { st.watch = watch.s; return write(at('keeper.json'), JSON.stringify(st)); }));
  const today = () => istDay(now()), hhmm = () => { const d = new Date(now() + 19800e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  const one = async (name, fn) => { if (busy.has(name)) return null; busy.add(name); try { const r = await fn(); delete err[name]; return r; } catch (e) { err[name] = S(e && e.message || e).slice(0, 200); log(`${name}: ${err[name]}`); throw e; } finally { busy.delete(name); } };
  setInterval(() => { for (const [k, x] of mem) if (Date.now() - x.used > 5 * 60e3) mem.delete(k); }, 60e3).unref?.();

  async function loadDay(d) {
    if (!DAY.test(d) || !st.days[d]) throw new Error('No stock was saved on that day');
    const hit = mem.get(d); if (hit) { hit.used = Date.now(); return hit.v; }
    const v = JSON.parse((await gunzip(await fs.readFile(path.join(HIST, `${d}.json.gz`)))).toString('utf8'));
    mem.set(d, { v, used: Date.now() }); while (mem.size > 4) mem.delete(mem.keys().next().value); return v;
  }
  const saveStock = () => one('stock', async () => {
    const { index, at: built } = deps.stock(), d = today();
    if (!index) throw new Error('The stock is still loading. Please try again in a few minutes.');
    if (index.errors && Object.keys(index.errors).length) throw new Error('A stock sheet did not load completely');
    if (istDay(built) !== d) throw new Error('Today\'s stock has not arrived yet');
    const v = await readStock(index, deps.isDirect); if (v.h.length < 100) throw new Error('The stock is empty');
    const before = Object.keys(st.days).filter((x) => x < d).sort().pop(), was = before && st.days[before].n;
    if (was > 5000 && v.h.length < was * 0.4) throw new Error(`Only ${v.h.length} tags were read (${was} before), so nothing was saved`);   // a half-loaded sheet must not become history
    v.day = d; v.at = now(); const buf = await gzip(Buffer.from(JSON.stringify(v)), { level: 7 }); await write(path.join(HIST, `${d}.json.gz`), buf);
    const { all } = countStock(v); st.days[d] = { n: all.n, ff: all.ff, gv: all.gv, office: all.office, cls: all.cls, officeCls: all.officeCls, at: v.at, built, size: buf.length }; mem.delete(d); await save();
    log(`stock of ${d} saved: ${all.n} tags, ${Math.round(buf.length / 1024)} KB`); return st.days[d];
  });

  // sold tags: kept day by day, because old days leave the sheets one day
  const issuedDays = async (from, to) => {
    const rows = [], need = [], t = today(); let errors = [];
    for (let d = from; d <= to; d = addDay(d, 1)) {
      let hit = null; try { const f = path.join(ISS, `${d}.json.gz`), age = now() - (await fs.stat(f)).mtimeMs; if (d < addDay(t, -4) || age < 2 * 3600e3) hit = JSON.parse((await gunzip(await fs.readFile(f))).toString('utf8')); } catch { /* read it now */ }
      if (hit) rows.push(...hit); else need.push(d);
    }
    if (need.length) {
      const got = await deps.issued(need[0], need[need.length - 1]); errors = got.errors || [];
      const by = new Map(need.map((d) => [d, []])); for (const r of got.rows) if (by.has(r.d)) { by.get(r.d).push(r); rows.push(r); }
      if (!errors.length) for (const [d, l] of by) if (l.length || d < addDay(t, -4)) await write(path.join(ISS, `${d}.json.gz`), await gzip(Buffer.from(JSON.stringify(l))));
    }
    return { rows, errors };
  };
  const tlIdsOf = (agents) => { const m = { ff: new Map(), gv: new Map() }; for (const r of agents || []) if (!r.direct && r.tlId && r.tlName) m[r.ch].set(S(r.tlId).toUpperCase(), r.tlName); return m; };
  let agentsMem = { at: 0, rows: null };
  const agentsNow = async () => { if (!agentsMem.rows || now() - agentsMem.at > 30 * 60e3) agentsMem = { rows: await deps.agents(), at: now() }; return agentsMem.rows; };
  const tlIdsSoft = async () => tlIdsOf(await agentsNow().catch(() => []));

  async function compare(a, b) {
    if (a > b) [a, b] = [b, a]; if (a === b) throw new Error('Please choose two different days');
    const k = `cmp|${a}|${b}|${(st.days[b] || {}).at}`, hit = mem.get(k); if (hit) { hit.used = Date.now(); return hit.v; }
    const A = await loadDay(a), B = await loadDay(b), sold = await issuedDays(addDay(a, -7), addDay(b, 2) < today() ? addDay(b, 2) : today()), map = new Map();
    let last = { ff: '', gv: '' }; for (const r of sold.rows) { if (r.t) map.set(r.t, r); if (r.b) map.set(r.b, r); if (!r.x && r.d > last[r.ch]) last[r.ch] = r.d; }
    const idOf = new Map(); A.t.split('\n').forEach((t, i) => { if (t) idOf.set(i, t); }); const ab = A.b.split('\n'); for (const [i, t] of idOf) if (map.has(t)) map.set(ab[i], map.get(t));
    const v = { a, b, last, errors: sold.errors, ...(await compareDays(A, B, map)) }; mem.set(k, { v, used: Date.now() }); return v;
  }

  // ---- report
  const folder = (d) => path.join(deps.reports, d);
  const makeReport = () => one('report', async () => {
    const d = today(); if (!st.days[d]) await saveStock();
    const day = await loadDay(d), agents = await deps.agents(); if (!agents || agents.length < 20) throw new Error('The agent list is not ready yet');
    agentsMem = { rows: agents, at: now() };
    const sold = await issuedDays(addDay(d, -60), addDay(d, -1)), lastIssue = new Map(), last = { ff: '', gv: '' };
    if (sold.errors.length) throw new Error(`Issuance did not load: ${sold.errors[0]}`);
    for (const r of sold.rows) { if (r.x) continue; for (const k of [`${r.ch}|${S(r.id).toUpperCase()}`, `${r.ch}|n:${nameKey(r.name)}`]) if (r.d > (lastIssue.get(k) || '')) lastIssue.set(k, r.d); if (r.d > last[r.ch]) last[r.ch] = r.d; }
    const issued = {}; for (const ch of ['ff', 'gv']) issued[ch] = { d: last[ch], rows: sold.rows.filter((r) => !r.x && r.ch === ch && r.d === last[ch]) };
    const { sheets, facts } = reportData({ today: d, day, tlIds: tlIdsOf(agents), agents, plan: deps.plan(agents), issued, lastIssue, limits: deps.limits(), runOut: deps.runOut ? deps.runOut() : null });
    await fs.mkdir(folder(d), { recursive: true }); const names = [`Morning report ${d}.xlsx`, `Morning report ${d}.pdf`], bufs = [await excel(sheets), reportPdf(facts, d, deps.brand())];
    for (let i = 0; i < 2; i++) await write(path.join(folder(d), names[i]), bufs[i]);
    const first = !st.reports[d]; st.reports[d] = { at: now(), files: names.map((n, i) => ({ n, size: bufs[i].length })), facts: { stock: facts.all.n, office: facts.all.office, low: facts.low.map((x) => x.k), sold: facts.sold.ff + facts.sold.gv, inactive: facts.inactive, need: facts.need.length } }; await save();
    if (first) deps.notify({ title: 'Morning report is ready', body: `Stock ${nf(facts.all.n)} · issued ${nf(facts.sold.ff + facts.sold.gv)} · ${facts.need.length} need stock${facts.low.length ? ` · office low: ${facts.low.map((x) => x.k).join(', ')}` : ''}`, link: '#/timeMachine?tab=report' });
    return st.reports[d];
  });

  // ---- backup
  const backups = async () => { const out = []; for (const f of (await fs.readdir(BACK)).filter((x) => x.endsWith('.json.gz')).sort().reverse()) { const s = await fs.stat(path.join(BACK, f)); out.push({ f, d: f.slice(0, 10), kind: /-before-/.test(f) ? 'before' : /-pm\./.test(f) ? 'pm' : /-manual/.test(f) ? 'manual' : 'am', at: s.mtimeMs, size: s.size }); } return out; };
  const makeBackup = (kind = 'am') => one('backup', async () => {
    const s = deps.site(); if (!s) throw new Error('The site is still starting'); const items = packItems(s.items), n = {}; for (const k of Object.keys(items)) n[partOf(k)] = (n[partOf(k)] || 0) + 1;
    if (!n.users) throw new Error('Users are not loaded yet'); if (kind === 'am' && !n.addresses && deps.uptime() < 900) throw new Error('Addresses are still loading');
    const f = `${today()}${kind === 'am' ? '' : kind === 'pm' ? '-pm' : `-${kind}-${new Date(now() + 19800e3).toISOString().slice(11, 19).replace(/:/g, '')}`}.json.gz`;
    await write(path.join(BACK, f), await gzip(Buffer.from(JSON.stringify({ v: 1, at: now(), items, requests: withoutSecrets(s.requests), counts: { ...n, requests: s.requests.length } })), { level: 7 }));
    for (const x of oldBackups((await fs.readdir(BACK)).filter((y) => y.endsWith('.json.gz')), today())) await fs.unlink(path.join(BACK, x));
    log(`backup ${f}: ${s.requests.length} requests, ${n.addresses || 0} addresses, ${n.users} users`); return f;
  });
  const openBackup = async (f) => { if (!/^[\w-]{10,60}\.json\.gz$/.test(f) || !existsSync(path.join(BACK, f))) throw new Error('This backup does not exist'); return JSON.parse((await gunzip(await fs.readFile(path.join(BACK, f)))).toString('utf8')); };
  const planOf = async (f) => { const b = await openBackup(f), s = deps.site(); if (!s) throw new Error('The site is still starting'); return { b, plan: planRestore(b.items, s.items, { requests: b.requests, have: new Set(s.requests.map((r) => S(r.id))), deleted: new Set([...s.deleted].map(String)) }) }; };
  async function restore(f, want, who) {
    const { plan } = await planOf(f), list = [], done = {}; let reqs = [];
    for (const [n, mode] of Object.entries(want || {})) { const o = plan[n]; if (!o || !['missing', 'all'].includes(mode)) continue; if (n === 'requests') { reqs = o.missing.map((x) => x[1]); continue; } const l = [...o.missing, ...(mode === 'all' ? o.changed : [])]; list.push(...l); done[n] = l.length; }
    if (!list.length && !reqs.length) throw new Error('There is nothing to bring back');
    await makeBackup('before');   // the present state can be brought back too
    if (reqs.length) done.requests = await deps.addRequests(reqs);
    for (let i = 0; i < list.length; i += 500) await deps.apply(list.slice(i, i + 500));
    log(`backup ${f} brought back by ${who}: ${JSON.stringify(done)}`); return done;
  }

  // ---- the live site
  async function lookLive() {
    const look = await deps.look(), r = watch.see(look, now()); st.live = { at: now(), ok: look.ok, online: look.online, ms: look.ms, version: look.version || (st.live || {}).version || '' };
    if (r.say) {
      const T = { down: ['The live site is not answering', 'Render did not answer three times in a row. The Mac site keeps working; changes are sent when Render is back.'], slow: ['The live site is very slow', 'It needed more than 15 seconds three times in a row.'], back: ['The live site is back', r.was === 'down' ? `It was away for about ${r.mins} min.` : `It was slow for about ${r.mins} min.`] }[r.say];
      st.events = [{ at: now(), say: r.say, mins: r.mins || 0 }, ...st.events].slice(0, 60); deps.notify({ title: T[0], body: T[1], link: '#/timeMachine?tab=live', loud: true });
    }
    await save();
  }

  // ---- bank files: whatever is put into the folder is read once; the file itself is never changed
  const DROP = path.join(deps.reports, 'Bank files'), OUT = path.join(DROP, 'Reports'), seenSize = new Map(); st.bank = st.bank || [];
  const bankName = (n) => S(n).replace(/[\\/]/g, ' ').replace(/[^\p{L}\p{N} ._()-]+/gu, ' ').replace(/^[.\s]+/, '').replace(/\s+/g, ' ').slice(-120).trim();
  const waiting = async () => {
    await fs.mkdir(OUT, { recursive: true }); const out = [], done = new Set(st.bank.map((x) => x.id));
    for (const n of await fs.readdir(DROP)) { if (!/\.(xlsx|xlsm|xls|csv|tsv|txt)$/i.test(n) || /^[.~]/.test(n)) continue; const s = await fs.stat(path.join(DROP, n)).catch(() => null); if (!s || !s.isFile() || !s.size) continue; const id = `${n}|${s.size}|${Math.round(s.mtimeMs)}`; if (!done.has(id)) out.push({ n, id, size: s.size }); }
    return out;
  };
  async function readBank({ n, id, size }) {
    if (size > 40 * 1048576) throw new Error('The file is larger than 40 MB');
    const buf = await fs.readFile(path.join(DROP, n)), agents = await agentsNow().catch(() => []), days = Object.keys(st.days).sort(); if (!days.length) throw new Error('The stock of today is not saved yet');
    const known = { ids: new Map(), names: new Map() }; for (const r of agents) { const a = { ch: r.ch, id: S(r.agentId), name: S(r.agentName), tl: r.direct ? '' : S(r.tlName) }; if (a.id && !known.ids.has(a.id.toUpperCase())) known.ids.set(a.id.toUpperCase(), a); const k = nameKey(a.name); if (k) known.names.set(k, known.names.has(k) && known.names.get(k).id !== a.id ? { ...known.names.get(k), id: 'Several IDs' } : a); }
    let T = null; for (const m of await tablesOf(n, buf, deps.readXls)) { await tick(); const t = understand(m, known); if (t && (!T || t.rows.length > T.rows.length)) T = t; }
    if (!T) throw new Error('No barcode, tag ID, vehicle number or known agent was found in this file');
    if (T.rows.length > 150000) throw new Error('The file has more than 150,000 rows');
    const { col } = T, want = new Set(), cars = new Set(); let first = ''; for (const r of T.rows) { const b = col.barcode < 0 ? '' : asBarcode(r[col.barcode]), g = col.tag < 0 ? '' : asTag(r[col.tag]), v = col.vrn < 0 ? '' : asVrn(r[col.vrn]), d = col.date < 0 ? '' : asDay(r[col.date]); if (b) want.add(b); if (g) want.add(g); if (v && !b && !g) cars.add(v); if (d > '2024' && (!first || d < first)) first = d; }
    const stock = new Map(), tagOf = new Map(), sold = new Map();
    if (want.size || cars.size) {
      const ids = tlIdsOf(agents), scan = async (d, now0) => { const v = now0 ? await loadDay(d) : JSON.parse((await gunzip(await fs.readFile(path.join(HIST, `${d}.json.gz`)))).toString('utf8')), bs = v.b.split('\n'), ts = v.t.split('\n'), H = now0 ? teamsOf(v.holders, ids) : null; for (let i = 0; i < bs.length; i++) { const hit = want.has(bs[i]) ? bs[i] : ts[i] && want.has(ts[i]) ? ts[i] : ''; if (!hit) continue; if (H) { const h = H[v.h[i]]; stock.set(hit, { ch: h[0], id: h[1], name: h[2], tl: h[5], cls: v.cls[v.c[i]] }); } if (ts[i]) tagOf.set(bs[i], ts[i]); } await tick(); };
      await scan(days[days.length - 1], true);
      // a sold First Forward tag is only known by its tag ID: older saved days tell which barcode it had
      for (const d of days.slice(-61, -1).reverse()) { if (![...want].some((k) => k.length === 16 && /^\d+$/.test(k) && !tagOf.has(k))) break; await scan(d, false); }
      const t = today(), from = first && first < addDay(t, -60) ? (first > addDay(t, -180) ? first : addDay(t, -180)) : addDay(t, -60), s = await issuedDays(from, t); if (s.errors.length) throw new Error(`Issuance did not load: ${s.errors[0]}`);
      const back = new Map([...tagOf].map(([b, g]) => [g, b])); for (const r of s.rows) { const b = r.b && want.has(r.b) ? r.b : back.get(r.t); for (const k of [b, want.has(r.t) ? r.t : '', cars.has(S(r.v).toUpperCase().replace(/[^A-Z0-9]/g, '')) ? S(r.v).toUpperCase().replace(/[^A-Z0-9]/g, '') : '']) if (k && (!sold.has(k) || sold.get(k).d < r.d)) sold.set(k, r); }
    }
    const { sheets, facts } = bankReport(T, { stock: (k) => stock.get(k) || null, sold: (b, g, v) => (b && (sold.get(b) || (deps.issuedByBarcode && deps.issuedByBarcode(b)))) || (g && sold.get(g)) || (!b && !g && v && sold.get(v)) || null }, known, n);
    const base = n.replace(/\.\w+$/, '').slice(0, 90); let out = `${base} - report.xlsx`; for (let i = 2; existsSync(path.join(OUT, out)); i++) out = `${base} - report ${i}.xlsx`;
    await write(path.join(OUT, out), await excel(sheets)); return { id, n, at: now(), out, facts };
  }
  const readDrop = (all) => one('bank', async () => {
    let made = 0;
    for (const f of await waiting()) {
      if (!all && seenSize.get(f.n) !== f.id) { seenSize.set(f.n, f.id); continue; }   // still being copied: read it when it has not changed for a minute
      let r; try { r = await readBank(f); } catch (e) { const m = S(e && e.message || e).slice(0, 220); if (/not saved yet|did not load|not ready|loading/i.test(m)) throw e; r = { id: f.id, n: f.n, at: now(), err: m }; }
      seenSize.delete(f.n); const have = new Set((await fs.readdir(DROP)).map(String)); st.bank = [r, ...st.bank]; st.bank = st.bank.filter((x, i) => i < 200 || have.has(x.n)); await save(); made++;
      const x = r.facts; log(`bank file ${r.err ? `not read: ${r.err}` : `read: ${x.rows} rows`}`);
      deps.notify({ title: r.err ? 'A bank file could not be read' : 'The report of the bank file is ready', body: r.err ? `${f.n}: ${r.err}` : `${f.n}: ${nf(x.rows)} rows${x.hasTag ? `, ${nf(x.office + x.stock)} in stock, ${nf(x.issued)} issued, ${nf(x.lost)} not found` : `, ${nf(x.agents)} agents`}`, link: '#/timeMachine?tab=bank' });
    }
    return made;
  });
  async function putBank(name, data) {
    let n = bankName(name); if (!/\.(xlsx|xlsm|xls|csv|tsv|txt)$/i.test(n)) throw new Error('Please choose an Excel or CSV file'); const buf = Buffer.from(S(data), 'base64'); if (!buf.length) throw new Error('The file is empty');
    await fs.mkdir(OUT, { recursive: true }); const m = n.match(/^(.*)(\.\w+)$/); for (let i = 2; existsSync(path.join(DROP, n)); i++) n = `${m[1]} (${i})${m[2]}`;
    await fs.writeFile(path.join(DROP, n), buf, { mode: 0o600, flag: 'wx' }); await readDrop(true); return st.bank.find((x) => x.n === n) || null;
  }

  // ---- office stock that runs out before new stock can arrive: said once, and again only after it was fine in between
  async function sayRunOut() {
    const f = deps.runOut && deps.runOut(); if (!f || f.partial) return; const now0 = f.rows.filter((r) => r.state === 'now' && r.limit > 0), was = new Set(st.runOut || []), fresh = now0.filter((r) => !was.has(r.cls)), next0 = now0.map((r) => r.cls);
    if (next0.join() !== [...was].join()) { st.runOut = next0; await save(); }
    if (fresh.length) deps.notify({ title: 'Order office stock from the bank now', body: fresh.map((r) => `${r.cls === 'VC4' ? 'VC4/VC20' : r.cls}: ${nf(r.office)} left, about ${r.days} day${r.days === 1 ? '' : 's'}${r.qty ? `, order about ${nf(r.qty)}` : ''}`).join(' · '), link: '#/home' });
  }

  // ---- the clock (every minute)
  const due = (k, gap) => { if (now() < (next[k] || 0)) return false; next[k] = now() + gap; return true; };
  let lastTick = 0;
  async function tickAll() {
    const t = now(), gap = lastTick ? t - lastTick : 0; lastTick = t; if (gap > 4 * 60e3) { watch.s.fails = 0; watch.s.slow = 0; next.live = t + 90e3; }   // the Mac slept: let the Wi-Fi come back first
    const d = today(), up = deps.uptime(), quiet = (p) => p.catch(() => {});
    if (due('live', 3 * 60e3)) await quiet(lookLive());
    if (up < 180) return;
    const s = deps.stock();
    if (s.index && istDay(s.at) === d) { const have = st.days[d]; if ((!have || (have.built !== s.at && t - have.at > 45 * 60e3)) && due('stock', 10 * 60e3)) await quiet(saveStock()); } else if (up > 480 && hhmm() >= 8 * 60 && due('refresh', 2 * 3600e3)) await quiet(Promise.resolve(deps.refreshStock()));
    if (st.days[d]) await quiet(readDrop(false)); else await fs.mkdir(OUT, { recursive: true }).catch(() => {});
    if (st.days[d] && due('runOut', 3600e3)) await quiet(sayRunOut());
    const have = await backups().catch(() => []);
    if (!have.some((x) => x.d === d && x.kind === 'am') && due('backup', 5 * 60e3)) await quiet(makeBackup('am'));
    if (hhmm() >= 16 * 60 && !have.some((x) => x.d === d && x.kind === 'pm') && due('backupPm', 10 * 60e3)) await quiet(makeBackup('pm'));
    if (hhmm() >= 8 * 60 + 30 && st.days[d] && !st.reports[d] && due('report', 15 * 60e3)) await quiet(makeReport());
  }

  // ---- for the page
  const dayView = async (d) => { const v = await loadDay(d), { list, all } = countStock(v), holders = teamsOf(v.holders, await tlIdsSoft()); return { d, at: v.at, all, classes: [...STOCK_CLASSES, ...v.cls.filter((c) => !STOCK_CLASSES.includes(c))], rows: holders.map((h, i) => ({ k: holderKey(h), ch: h[0], id: h[1], name: h[2], tl: h[5], own: h[6], n: list[i].n, cls: list[i].cls })).filter((r) => r.n) }; };
  const holderOut = (h) => (h ? { ch: h[0], id: h[1], name: h[2] } : null);
  async function trail(q) {
    const b = normBarcode(q), tag = S(q).toUpperCase(); if (b.length < 8 && tag.length < 12) throw new Error('Please enter a full barcode or tag ID');
    const days = Object.keys(st.days).sort().slice(-120), out = []; let last = null, code = '', own = tag;
    for (const d of days) {
      const v = JSON.parse((await gunzip(await fs.readFile(path.join(HIST, `${d}.json.gz`)))).toString('utf8')); let i = -1;
      const find = (text, x) => { if (!x) return -1; const p = `\n${text}\n`.indexOf(`\n${x}\n`); return p < 0 ? -1 : text.slice(0, p).split('\n').length - 1; };
      i = find(v.b, code || b); if (i < 0) i = find(v.t, tag);
      const h = i < 0 ? null : v.holders[v.h[i]], k = h ? holderKey(h) : ''; if (i >= 0) { code = v.b.split('\n')[i]; own = v.t.split('\n')[i] || own; }
      if (!last || last.k !== k) { if (h || out.length) out.push(last = { k, from: d, to: d, holder: holderOut(h), cls: i < 0 ? '' : v.cls[v.c[i]] }); } else last.to = d;
      await tick();
    }
    let sold = null; if (code && out.length) { const s = await issuedDays(addDay(days[0], -2), today()).catch(() => ({ rows: [] })); sold = s.rows.find((r) => r.b === code || r.t === own) || null; }
    return { code: showBarcode(code), steps: out.map(({ k, ...r }) => r), sold: sold && { d: sold.d, name: sold.name, id: sold.id, ch: sold.ch, vrn: sold.v || '' }, days: days.length };
  }
  async function status() {
    const size = Object.values(st.days).reduce((n, x) => n + (x.size || 0), 0), b = await backups();
    return { ok: true, mac: true, today: today(), days: Object.entries(st.days).sort().map(([d, x]) => ({ d, n: x.n, ff: x.ff, gv: x.gv, office: x.office, cls: x.cls, officeCls: x.officeCls, at: x.at })), reports: Object.entries(st.reports).sort().reverse().slice(0, 90).map(([d, x]) => ({ d, ...x })), backups: b, live: st.live || null, state: watch.s.state, events: st.events, folder: deps.reports, bank: st.bank.slice(0, 100).map(({ id, ...x }) => x), bankFolder: DROP, runOut: deps.runOut ? deps.runOut() : null, size: { history: size, backup: b.reduce((n, x) => n + x.size, 0) }, busy: [...busy], errors: err };
  }
  const tagRows = (list) => list.map(([kind, b, t, c, f, h, d]) => ({ kind, barcode: showBarcode(b), tag: t, cls: c, from: holderOut(f), to: holderOut(h), d }));
  /** → object (JSON) or { file, name, type } */
  async function api(method, what, q, body, who) {
    if (method === 'GET') {
      if (what === '') return status();
      if (what === 'day') return { ok: true, ...(await dayView(q.get('d') || '')) };
      if (what === 'tags') {
        const v = await loadDay(q.get('d') || ''), keys = new Set((q.get('k') || '').split('~')), bs = v.b.split('\n'), ts = v.t.split('\n'), hk = v.holders.map(holderKey), rows = [];
        for (let i = 0; i < bs.length; i++) if (keys.has(hk[v.h[i]])) rows.push({ barcode: showBarcode(bs[i]), tag: ts[i], cls: v.cls[v.c[i]], to: holderOut(v.holders[v.h[i]]) }); return { ok: true, rows };
      }
      if (what === 'compare') {
        const v = await compare(q.get('a') || '', q.get('b') || ''), kind = q.get('kind');
        if (kind) { const k = q.get('k'); return { ok: true, rows: tagRows(v.tags.filter((x) => (kind === 'all' || x[0] === kind) && (!k || (x[4] && holderKey(x[4]) === k) || (x[5] && holderKey(x[5]) === k)))) }; }
        const T = teamsOf(v.rows.map((r) => r.h), await tlIdsSoft()); return { ok: true, a: v.a, b: v.b, sum: v.sum, last: v.last, errors: v.errors, rows: v.rows.map((r, i) => ({ k: r.k, ch: r.h[0], id: r.h[1], name: r.h[2], tl: T[i][5], before: r.before, after: r.after, new: r.new, in: r.in, out: r.out, issued: r.issued, gone: r.gone })) };
      }
      if (what === 'trail') return { ok: true, ...(await trail(q.get('q') || '')) };
      if (what === 'backup') { const { b, plan } = await planOf(q.get('f') || ''), parts = {}; for (const [n, o] of Object.entries(plan)) parts[n] = { saved: o.saved, deleted: o.deleted, missing: o.missing.length, changed: o.changed.length, names: o.missing.slice(0, 30).map(([k, v]) => (n === 'requests' ? `No. ${v.no || k} · ${S(v.agent && v.agent.name) || S(((v.rows || [])[0] || {}).agentName)}` : label(k, v))), changedNames: o.changed.slice(0, 30).map(([k, v]) => label(k, v)) }; return { ok: true, at: b.at, parts }; }
      if (what === 'requests') { const b = await openBackup(q.get('f') || ''); return { ok: true, rows: (b.requests || []).map((r) => ({ no: r.no || r.id, at: r.at, status: r.status || 'pending', agent: S(r.agent && r.agent.name) || S(((r.rows || [])[0] || {}).agentName), id: S(r.agent && r.agent.agentId), by: S(r.employee && r.employee.name) || S(r.byName), total: num(r.total), address: S(r.agent && r.agent.address), pincode: S(r.agent && r.agent.pincode), mobile: S(r.agent && r.agent.mobile) })) }; }
      if (what === 'bankfile') { const x = st.bank.find((y) => y.out && y.out === q.get('n')); if (!x) throw new Error('This report does not exist'); return { file: await fs.readFile(path.join(OUT, x.out)), name: x.out.replace(/[^\x20-\x7e]|["\\]/g, '_'), type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }; }
      if (what === 'file') { const d = q.get('d') || '', r = st.reports[d], n = r && r.files[q.get('t') === 'pdf' ? 1 : 0]; if (!DAY.test(d) || !n) throw new Error('This report does not exist'); return { file: await fs.readFile(path.join(folder(d), n.n)), name: n.n, type: n.n.endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }; }
    } else {
      if (what === 'run') { const w = body.what; if (busy.has(w)) return { ok: true, busy: true }; if (w === 'stock') await saveStock(); else if (w === 'report') { delete next.report; await makeReport(); } else if (w === 'backup') await makeBackup('manual'); else if (w === 'live') await lookLive(); else if (w === 'bank') await readDrop(true); else throw new Error('Unknown job'); return status(); }
      if (what === 'restore') return { ok: true, done: await restore(S(body.f), body.want, who) };
      if (what === 'bank') { const r = await putBank(body.name, body.data); return { ok: true, one: r, st: await status() }; }
      if (what === 'open') { if (body.d === 'bank') { await fs.mkdir(OUT, { recursive: true }); await deps.open(DROP); return { ok: true }; } await deps.open(body.d && st.reports[body.d] ? folder(body.d) : deps.reports); return { ok: true }; }
    }
    return null;
  }
  return { tick: tickAll, api, status, saveStock, makeReport, makeBackup, restore, lookLive, compare, trail, loadDay, issuedDays };
}
