// v3.125.1012 — when does the office stock of a class run out? From the dispatch sheets (tags sent from the office to agents and TLs,
// First Forward and GV Partner together): how many go out per day, how long the present office stock lasts, and when to order from the bank.
import { normCls } from './stock-age.js';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const addDay = (k, n) => { const d = new Date(`${k}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const fcClass = (c) => { const k = normCls(c); return k === 'VC20' ? 'VC4' : k; };   // one tag for VC4 and VC20
export const FC = { days: 30, recent: 10, lead: 7, cover: 30 };

/** byCh: { ff, gv } Map key → { dates: Map day → { cls: { class: tags } } } (one agent can stand under two keys) → Map class → { d30, d10, daysSent } without today */
/* clsOf(range, ch) → class: Google leaves out the class of the First Forward sheet (its column holds numbers and words), so it comes from the
   barcodes of the parcel; what is left without one is shared like the known part of that day. */
function classesOf(day, ch, clsOf) {
  const out = {}; let blank = 0; for (const [c, n] of Object.entries(day.cls || {})) { const k = fcClass(c), q = Number(n) || 0; if (q <= 0 || q > 20000) continue; if (/^VC\d+$/.test(k)) out[k] = (out[k] || 0) + q; else blank += q; }
  if (!blank || !clsOf) return out;
  const got = {}; let sum = 0; for (const r of day.ranges || []) { if (/^VC\d+$/.test(fcClass(r.cls))) continue; const k = fcClass(clsOf(r, ch) || ''), q = Number(r.qty) || 0; if (/^VC\d+$/.test(k) && q > 0) { got[k] = (got[k] || 0) + q; sum += q; } }
  for (const [k, q] of Object.entries(got)) out[k] = (out[k] || 0) + Math.round(q * blank / sum); return out;
}
export function officeSent(byCh, today, clsOf) {
  const from = addDay(today, -FC.days), near = addDay(today, -FC.recent), out = new Map();
  for (const ch of ['ff', 'gv']) for (const rec of new Set(((byCh || {})[ch] || new Map()).values())) for (const [d, day] of rec.dates) {
    if (!DAY.test(d) || d < from || d >= today) continue;
    for (const [k, q] of Object.entries(classesOf(day, ch, clsOf))) {
      let o = out.get(k); if (!o) out.set(k, o = { d30: 0, d10: 0, on: new Set() }); o.d30 += q; if (d >= near) o.d10 += q; o.on.add(d);
    }
  }
  return out;
}
/**
 * rows: [{ cls, office }] of the stock mapping; limits: { class: minimum }; lead: days between order and delivery.
 * perDay = middle of the last 30 and the last 10 days, so a fresh change counts and one big parcel does not decide alone.
 * → [{ cls, office, limit, perDay, sent30, sent10, days, empty, order, qty, state }]  state: now · soon · ok · idle (nothing sent for 30 days)
 */
export function officeForecast({ rows, sent, limits = {}, today, lead = FC.lead }) {
  const have = new Map(); for (const r of rows || []) { const k = fcClass(r.cls); if (/^VC\d+$/.test(k)) have.set(k, (have.get(k) || 0) + (Number(r.office) || 0)); }
  const out = [];
  for (const cls of new Set([...have.keys(), ...sent.keys(), ...Object.keys(limits).filter((c) => Number(limits[c]) > 0).map(fcClass)])) {
    const s = sent.get(cls) || { d30: 0, d10: 0 }, office = have.get(cls) || 0, limit = Number(limits[cls]) || 0, perDay = (s.d30 / FC.days + s.d10 / FC.recent) / 2;
    if (!office && !s.d30 && !limit) continue;
    if (!(perDay > 0)) { out.push({ cls, office, limit, perDay: 0, sent30: 0, sent10: 0, days: null, empty: '', order: '', qty: 0, state: 'idle' }); continue; }
    const days = Math.floor(office / perDay), left = days - lead, state = left <= 0 ? 'now' : left <= 7 ? 'soon' : 'ok';
    const want = perDay * (lead + FC.cover) + limit - office, step = want > 5000 ? 500 : want > 500 ? 100 : 10;
    out.push({ cls, office, limit, perDay: Math.round(perDay * 10) / 10, sent30: s.d30, sent10: s.d10, days, empty: days > 730 ? '' : addDay(today, days), order: left <= 0 ? today : days > 730 ? '' : addDay(today, left), qty: want > 0 ? Math.ceil(want / step) * step : 0, state });
  }
  return out.sort((a, b) => Number(a.cls.slice(2)) - Number(b.cls.slice(2)));
}
