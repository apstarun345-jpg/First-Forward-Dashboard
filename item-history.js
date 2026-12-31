// v3.125.1087 — has this agent asked for the same material / device before? Kept for ever: no 7-day or 30-day window.
// The request list keeps only the newest 500, so every material / device request also leaves one short line in a history of its own.
//  • material   the same item again (Umbrella after Umbrella; a Bag after an Umbrella is not a repeat)
//  • device     any biometric device again, whatever the model
const T = (v) => Date.parse(v || '') || 0;
const str = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
const low = (v) => str(v).toLowerCase();
const digits10 = (v) => { const d = str(v).replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
const qtyOf = (v, or = 0) => { const n = Math.round(Number(v) || 0); return n > 0 ? n : or; };
export const MAT = 'Matarial', BIO = 'Biomatric Device';
const matKey = (n) => `mat:${low(n).replace(/[^\p{L}\p{N}]+/gu, '')}`;

/** "Umbrella ×2, Bag" → [{ name, qty }] */
export function parseMaterial(text) {
  return str(text).split(/[,;\n]+/).map((p) => { const m = p.trim().match(/^(.*?)\s*[×x*]\s*(\d+)$/i); return { name: str(m ? m[1] : p), qty: m ? qtyOf(m[2], 1) : 1 }; }).filter((x) => x.name);
}
/** Material / device lines of a request as first ASKED (the admin may have reduced, held or rejected an item since). */
export function itemsOf(r) {
  if (!r) return [];
  const names = str(r.itemName).split(/\s*\+\s*/), asked = r.itemAsked || {}, rv = r.itemReview || {}, out = new Map();
  const add = (key, name, qty, kind) => { const o = out.get(key); if (o) o.q += qty; else out.set(key, { key, n: name, q: qty, ...(rv[kind] === 'no' || rv[kind] === 'hold' ? { r: rv[kind] } : {}) }); };
  if (names.includes(MAT) || rv.mat || asked.matUnits || asked.matQty) {
    const units = [asked.matUnits, r.matUnits].find((u) => Array.isArray(u) && u.length);
    let l = (units || []).map((u) => ({ name: str(u && u.item), qty: qtyOf(u && u.qty) })).filter((u) => u.name && u.qty);
    if (!l.length) { l = parseMaterial(asked.materialDescription || r.materialDescription); if (l.length === 1) l[0].qty = qtyOf(asked.matQty || r.matQty, l[0].qty); }
    if (!l.length) l = [{ name: 'Material', qty: qtyOf(asked.matQty || r.matQty, 1) }];
    l.forEach((u) => add(matKey(u.name), u.name, u.qty, 'mat'));
  }
  if (names.includes(BIO) || rv.bio || asked.bioUnits || asked.bioQty) {
    const units = ([asked.bioUnits, r.bioUnits].find((u) => Array.isArray(u) && u.length) || []).filter(Boolean);
    const label = [...new Set(units.map((u) => str(u.device)).filter(Boolean))].join(' / ') || str(asked.deviceName || r.deviceName) || 'Biometric Device';
    add('bio', label.slice(0, 80), units.length || qtyOf(asked.bioQty || r.bioQty, 1), 'bio');
  }
  return [...out.values()];
}
const agentOf = (r) => { const a = (r && r.agent) || {}, x = ((r && r.rows) || [])[0] || {}; return { i: str(a.agentId || a.mapId || x.agentId), n: low(a.name || x.agentName), m: digits10(a.mobile), c: (a.channel || x.channel) === 'gv' ? 'gv' : 'ff' }; };
/** Request → its short history line (null when it has no material / device). */
export function lineOf(r) {
  const it = itemsOf(r); if (!r || !r.id || !it.length) return null;
  const a = agentOf(r); if (!a.i && !a.n && !a.m) return null;
  const sent = r.dispatchedAt || (r.status === 'dispatched' ? r.updatedAt || '' : '');
  return { id: String(r.id), ...(r.no ? { no: r.no } : {}), at: r.at || '', st: r.status || 'pending', ...(sent ? { d: sent } : {}), by: str((r.employee && r.employee.name) || r.byName).slice(0, 60), a, it };
}
// A request number can be given out again long after the first one left the list: number + time is the identity.
const idOf = (x) => `${x.id}@${T(x.at)}`;
/** Old lines + the requests of today → all lines, oldest first. `gone`: deleted on purpose. */
export function mergeLines(old, requests, gone = () => false) {
  const by = new Map();
  (Array.isArray(old) ? old : []).forEach((x) => { if (x && x.id && x.a && Array.isArray(x.it) && !gone(x.id)) by.set(idOf(x), x); });
  const dayIds = new Map(); by.forEach((x, k) => { if (x.s) dayIds.set(x.id, k); });
  (requests || []).forEach((r) => {
    const l = lineOf(r); if (!l || gone(l.id)) return;
    const s = dayIds.get(l.id); if (s && Math.abs(T(by.get(s) && by.get(s).at) - T(l.at)) < 45 * 864e5) by.delete(s);   // the sheet line of the same request
    by.set(idOf(l), l);
  });
  return [...by.values()].sort((a, b) => T(a.at) - T(b.at));
}
/** The same agent: same ID (same channel); or the same name / mobile when the IDs cannot tell them apart. */
export function sameAgent(a, b) {
  if (a.i && b.i && a.c === b.c) return a.i === b.i;
  const name = !!a.n && a.n === b.n, mob = !!a.m && a.m === b.m;
  if (a.i && b.i) return name && mob;               // one FF ID, one GV ID
  return mob || (name && !(a.m && b.m));            // an ID is missing on one side
}
/** Index for quick look-ups. */
export function historyIndex(lines) {
  const by = new Map(), put = (k, x) => { if (!k) return; const l = by.get(k); if (l) l.push(x); else by.set(k, [x]); };
  (lines || []).forEach((x) => { put(x.a.i && `i:${x.a.i}`, x); put(x.a.n && `n:${x.a.n}`, x); put(x.a.m && `m:${x.a.m}`, x); });
  return (a) => [...new Set([...(by.get(`i:${a.i}`) || []), ...(by.get(`n:${a.n}`) || []), ...(by.get(`m:${a.m}`) || [])])].filter((x) => sameAgent(a, x.a));
}
/**
 * Earlier requests of this agent for the same items → null, or
 * { n: which time this is (2, 3 …), items: [{ name, n, qty, last }], list: newest first, more }
 */
export function repeatOf(r, find) {
  const me = lineOf({ ...r, id: r.id || 'new', at: r.at || new Date().toISOString() }); if (!me) return null;
  const t = T(me.at), before = find(me.a).filter((x) => x.id !== me.id && (T(x.at) < t || (T(x.at) === t && x.id < me.id)));
  if (!before.length) return null;
  const items = [], hit = new Map();
  for (const it of me.it) {
    const mine = before.filter((x) => x.it.some((y) => y.key === it.key)); if (!mine.length) continue;
    mine.forEach((x) => hit.set(idOf(x), x));
    const last = mine.reduce((m, x) => (T(x.at) >= T(m.at) ? x : m));
    items.push({ name: it.n, n: mine.length + 1, qty: mine.reduce((s, x) => s + x.it.filter((y) => y.key === it.key).reduce((q, y) => q + y.q, 0), 0), last: { no: last.no || null, id: last.id, at: last.at, status: last.st } });
  }
  if (!items.length) return null;
  const keys = new Set(me.it.map((x) => x.key));
  const list = [...hit.values()].sort((a, b) => T(b.at) - T(a.at)).map((x) => ({ id: x.id, no: x.no || null, at: x.at, status: x.st, sent: x.d || '', by: x.by || '', items: x.it.filter((y) => keys.has(y.key)).map((y) => ({ name: y.n, qty: y.q, ...(y.r ? { review: y.r } : {}) })) }));
  return { n: Math.max(...items.map((x) => x.n)), items, list: list.slice(0, 20), more: Math.max(0, list.length - 20) };
}
const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
export const repeatText = (rep) => rep.items.map((x) => `${x.name} (${nth(x.n)} time)`).join(', ');

/** Rows of the Material / Biometric tab → history lines (requests from before this history was kept). */
export function linesFromSheet(values, kind) {
  const head = ((values || [])[0] || []).map(low), col = (n) => head.indexOf(n);
  const c = { at: col('date'), id: col('request id'), n: col('agent'), i: col('agent id'), ch: col('channel'), q: col('qty'), what: col(kind === 'bio' ? 'device name' : 'material details'), m: col('agent mobile'), st: col('status') };
  if (c.at < 0 || c.id < 0 || (c.n < 0 && c.i < 0)) return [];
  const g = (row, k) => (c[k] < 0 ? '' : str(row[c[k]])), out = [];
  for (const row of values.slice(1)) {
    if (!Array.isArray(row)) continue;
    const id = g(row, 'id'), raw = g(row, 'at'); if (!id || !raw) continue;
    const m = raw.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/), iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    const at = m ? Date.UTC(+m[3], +m[2] - 1, +m[1], 6) : iso ? Date.UTC(+iso[1], +iso[2] - 1, +iso[3], 6) : T(raw); if (!at) continue;
    const st = low(g(row, 'st')), mat = kind === 'mat';
    const l = lineOf({ id, at: new Date(at).toISOString(), status: ['pending', 'approved', 'dispatched', 'rejected'].includes(st) ? st : 'approved', itemName: mat ? MAT : BIO,
      agent: { agentId: g(row, 'i'), name: g(row, 'n'), mobile: g(row, 'm'), channel: low(g(row, 'ch')).startsWith('gv') ? 'gv' : 'ff' },
      ...(mat ? { materialDescription: g(row, 'what'), matQty: g(row, 'q') } : { deviceName: g(row, 'what'), bioQty: g(row, 'q') }) });
    if (l) { delete l.d; out.push({ ...l, s: 1 }); }
  }
  return out;
}
/** Adds sheet lines for requests the history does not have yet. A request with both items has one row in each tab. */
export function addSheetLines(lines, extra, gone = () => false) {
  const out = (lines || []).slice(), by = new Map(); out.forEach((x) => { const l = by.get(x.id); if (l) l.push(x); else by.set(x.id, [x]); });
  let added = 0;
  for (const x of extra || []) {
    if (gone(x.id)) continue;
    const same = (by.get(x.id) || []).find((y) => Math.abs(T(y.at) - T(x.at)) < 45 * 864e5);
    if (same) { if (same.s) for (const it of x.it) if (!same.it.some((y) => y.key === it.key)) { same.it.push(it); added++; } continue; }
    out.push(x); by.set(x.id, [...(by.get(x.id) || []), x]); added++;
  }
  return { lines: out.sort((a, b) => T(a.at) - T(b.at)), added };
}
