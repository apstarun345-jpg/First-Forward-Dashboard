// v3.125.1015 — Tag Tracker: many barcodes, tag IDs and vehicle numbers in one go → where is each one now, with whom, issued by whom and when,
// and which parcel it went out with. Pure: every source comes in through `deps` (server.js), so dev/tag-track.test.js runs without Google.
import { storyQuery, vcName } from './tag-story.js';

const S = (v) => String(v == null ? '' : v).trim(), U = (v) => S(v).toUpperCase().replace(/[^0-9A-Z]/g, ''), nk = (v) => S(v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
export const TRACK_MAX = 5000;
const dayNo = (k) => (/^\d{4}-\d{2}-\d{2}$/.test(k) ? Date.parse(`${k}T00:00:00Z`) / 864e5 : NaN);

/** Every barcode from first to last (digits, 16 long). */
export function expandRange(first, last) {
  const a = U(first), b = U(last); if (!/^\d{12,20}$/.test(a) || !/^\d{12,20}$/.test(b)) throw new Error('Please enter the full first and last barcode');
  let x = BigInt(a), y = BigInt(b); if (x > y) [x, y] = [y, x]; const n = Number(y - x) + 1; if (!(n <= TRACK_MAX)) throw new Error(`From the first to the last barcode there are ${(y - x + 1n).toLocaleString('en-IN')} tags. At most ${TRACK_MAX.toLocaleString('en-IN')} at once.`);
  return Array.from({ length: n }, (_, i) => (x + BigInt(i)).toString().padStart(a.length, '0'));
}
/**
 * deps: today 'YYYY-MM-DD', day(v) → 'YYYY-MM-DD',
 *   stock({ barcode | tagId }) → { ff, gv } | null   ff/gv: { barcode, tagId, cls, agent, agentId, tl, at, inAt }   (holder fields empty = in the office)
 *   barcodeOf([tag ID]) → Map tag ID → barcode, worked out from the neighbours in stock
 *   guess([barcode]) → Map barcode → tag ID (from the neighbours)          register(barcode) → { t, c, v, d, a, ai, tl, s } | null
 *   eirByTags(tags) → { map: Map tag → row, pending: [tag] }               eirByVrns(vrns) → { rows, pending: [vrn] }
 *   gvByTags(tags) / gvByVrns(vrns) → rows of GV Master                    dispatch(barcode) → { ff: [], gv: [] } | null      toll(tags) → Map tag → { first, last, amount, txns }
 *   row: { tagId, barcode, vrn, cls, agent, agentId, tl, date, type, status, ch }
 * → { rows, pending }   one row per input (a vehicle: one row per tag it has had, newest first)
 */
export async function trackItems(items, deps) {
  const seen = new Set(), list = [];
  for (const raw of items.slice(0, TRACK_MAX)) { const q = storyQuery(raw); if (!q) { const t = S(raw).slice(0, 40); if (t) list.push({ q: t, kind: 'bad' }); continue; } const k = `${q.kind}|${q.value}`; if (seen.has(k)) continue; seen.add(k); list.push({ q: q.value, kind: q.kind }); }
  const pendV = new Set(), pendT = new Set(), sold = new Map(), better = (a, b) => (!a ? b : !b ? a : S(b.date) > S(a.date) ? b : a);

  // vehicles → their tags
  const vrns = list.filter((x) => x.kind === 'vrn').map((x) => x.q), ofV = new Map(vrns.map((v) => [v, new Map()]));
  if (vrns.length) {
    const add = (r) => { const v = U(r.vrn), t = U(r.tagId), m = ofV.get(v); if (!m || !t) return; const old = m.get(t); m.set(t, old ? { ...r, ...Object.fromEntries(Object.entries(old).filter(([, x]) => x)) } : r); };
    const [e, g] = await Promise.all([deps.eirByVrns(vrns), deps.gvByVrns ? Promise.resolve(deps.gvByVrns(vrns)).catch(() => []) : []]);
    (e.rows || []).forEach(add); (g || []).forEach(add); (e.pending || []).forEach((v) => { if (!ofV.get(U(v)).size) pendV.add(U(v)); });
  }
  const units = [];
  for (const x of list) {
    if (x.kind !== 'vrn') { units.push({ ...x, barcode: x.kind === 'barcode' ? x.q : '', tagId: x.kind === 'tag' ? x.q : '' }); continue; }
    const tags = [...ofV.get(x.q).values()].sort((a, b) => S(b.date).localeCompare(S(a.date))); if (!tags.length) { units.push({ ...x, barcode: '', tagId: '', none: true }); continue; }
    tags.forEach((r, i) => { const t = U(r.tagId); sold.set(t, better(sold.get(t), r)); units.push({ ...x, barcode: U(r.barcode), tagId: t, nth: i, of: tags.length }); });
  }
  // stock (in memory), then the tag ID of what has left the stock
  for (const u of units) { if (u.kind === 'bad' || u.none) continue; u.st = deps.stock(u.barcode ? { barcode: u.barcode } : { tagId: u.tagId }); const s = u.st && (u.st.ff || u.st.gv); if (s) { u.barcode = u.barcode || U(s.barcode); u.tagId = u.tagId || U(s.tagId); } if (u.barcode && deps.register) { u.reg = deps.register(u.barcode) || null; if (u.reg && !u.tagId) u.tagId = U(u.reg.t); } }
  const lost = units.filter((u) => u.barcode && !u.tagId); if (lost.length && deps.guess) { const m = await deps.guess(lost.map((u) => u.barcode)); for (const u of lost) { const t = m.get(u.barcode); if (t) { u.tagId = U(t); u.guess = true; } } }
  // a sold tag known by its tag ID or vehicle only: the neighbours in stock tell its barcode, and the barcode its parcel
  const bare = units.filter((u) => u.tagId && !u.barcode); if (bare.length && deps.barcodeOf) { const m = await deps.barcodeOf(bare.map((u) => u.tagId)); for (const u of bare) { const b = m.get(u.tagId); if (b) { u.barcode = U(b); u.near = true; } } }
  // issued?
  const ask = [...new Set(units.filter((u) => u.tagId && !sold.has(u.tagId)).map((u) => u.tagId))];
  if (ask.length) {
    const e = await deps.eirByTags(ask); for (const [t, r] of e.map) sold.set(U(t), better(sold.get(U(t)), { ...r, tagId: U(t) }));
    // GV Master knows a sale the same day, EIR one day later
    const left = ask.filter((t) => !sold.has(t)); if (left.length && deps.gvByTags) for (const r of await Promise.resolve(deps.gvByTags(left)).catch(() => [])) sold.set(U(r.tagId), better(sold.get(U(r.tagId)), r));
    for (const t of e.pending || []) if (!sold.has(U(t))) pendT.add(U(t));
  }
  const tollOf = deps.toll ? await Promise.resolve(deps.toll([...new Set(units.map((u) => u.tagId).filter((t) => t && sold.has(t)))])).catch(() => new Map()) : new Map();

  const fresh = (d) => dayNo(deps.today) - dayNo(d) < 4;   // the lists need a few days to follow a parcel
  const rows = units.map((u) => {
    const out = { q: u.q, kind: u.kind, barcode: u.barcode || '', tagId: u.tagId || '', vrn: u.kind === 'vrn' ? u.q : '', cls: '', state: 'nf', who: '', whoId: '', tl: '', ch: '', date: '', last: '', note: '', disp: [] };
    if (u.near) out.near = 1;
    if (u.of > 1) { out.nth = u.nth; out.of = u.of; }
    if (u.kind === 'bad') { out.state = 'bad'; out.note = 'This is not a full barcode, tag ID or vehicle number'; return out; }
    const st = u.st || {}, ff = st.ff, gv = st.gv, held = gv && gv.agent ? { ...gv, ch: 'GV' } : ff && ff.agent ? { ...ff, ch: 'FF' } : null, inStock = !!(ff || gv), base = ff || gv || {};
    let s = u.tagId ? sold.get(u.tagId) : null; if (!s && u.reg) s = { vrn: u.reg.v, cls: u.reg.c, agent: u.reg.a, agentId: u.reg.ai, tl: u.reg.tl, date: u.reg.d, time: u.reg.tm, ch: u.reg.s === 'gv' ? 'GV' : 'FF' };
    if (s && u.guess && inStock) s = null;
    if (u.barcode) { const d = deps.dispatch(u.barcode); if (d) out.disp = ['ff', 'gv'].flatMap((c) => (d[c] || []).map((e) => ({ d: deps.day(e.date), who: S(e.agent), id: S(e.agentId), qty: Number(e.qty) || 0, ch: c.toUpperCase(), first: S(e.first), last: S(e.last) }))).sort((a, b) => b.d.localeCompare(a.d)); }
    const p = out.disp[0]; out.cls = vcName(S(s && s.cls) || S(base.cls)); if (ff && ff.inAt) out.inAt = deps.day(ff.inAt); if (held) out.held = { who: S(held.agent), id: S(held.agentId), at: deps.day(held.at), ch: held.ch };
    if (s) {
      Object.assign(out, { state: 'iss', who: S(s.agent), whoId: S(s.agentId), tl: S(s.tl), ch: S(s.ch), date: deps.day(s.date), time: S(s.time), last: 'Issued', vrn: U(s.vrn) || out.vrn, type: S(s.type), status: S(s.status) });
      const t = tollOf.get(u.tagId); if (t) out.toll = t;
      if (inStock && dayNo(deps.today) - dayNo(out.date) >= 3) { out.state = 'bad'; out.note = `Issued, but still in the stock list${held ? ` of ${S(held.agent)}` : ''}`; }
      if (u.guess) out.note = 'Tag ID worked out from the neighbouring barcodes';
    } else if (held) {
      Object.assign(out, { state: 'ag', who: S(held.agent), whoId: S(held.agentId), tl: S(held.tl), ch: held.ch, date: deps.day(held.at) || (p && p.d) || '', last: 'Given to the agent' });
      if (ff && ff.agent && gv && gv.agent && nk(ff.agent) !== nk(gv.agent) && U(ff.agentId) !== U(gv.agentId)) { out.state = 'bad'; out.note = `In two stock lists: FF ${S(ff.agent)} and GV ${S(gv.agent)}`; }
    } else if (inStock) {
      Object.assign(out, { state: 'off', who: 'Office stock', date: out.inAt || '', last: 'Came into stock' }); if (p && fresh(p.d)) Object.assign(out, { state: 'ag', who: p.who, whoId: p.id, ch: p.ch, date: p.d, last: 'Parcel sent' }); else if (p) { out.state = 'bad'; out.last = 'Parcel sent'; out.date = p.d; out.note = `Sent to ${p.who || 'an agent'}, but the stock list still has it in the office`; }
    } else if (p) Object.assign(out, { state: fresh(p.d) ? 'ag' : 'bad', who: p.who, whoId: p.id, ch: p.ch, date: p.d, last: 'Parcel sent', note: fresh(p.d) ? '' : 'Sent to the agent, but in no stock list and not issued' });
    if ((u.tagId && pendT.has(u.tagId) && !s) || (u.none && pendV.has(u.q))) { out.wait = 1; out.note = 'Google is busy, checked again by itself'; } else if (u.none) out.note = 'No tag was issued on this vehicle';
    if (out.toll && out.toll.last) { out.last = 'Latest toll'; out.date2 = out.toll.last; }
    return out;
  });
  return { rows, pending: [...new Set(rows.filter((r) => r.wait).map((r) => r.q))] };
}
