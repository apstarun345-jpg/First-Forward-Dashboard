/** v3.125.1092 — which courier works best, overall and by area (first 3 digits of the PIN), from the two courier sheets.
 *  The sheets have the day a parcel was sent and its status now, not the day it arrived. The site notes that day itself
 *  (seen: awb → [sent, deliveredDay, backDay], from the first time a parcel is seen not yet delivered). */
const DAY = 864e5;
const gap = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
export const carrierOf = (r) => { const c = String((r && r.courier) || '').trim() || 'Unknown', via = r && r.sheet === 'dtdc' ? 'DTDC' : 'Trackon'; return c.toUpperCase() === via.toUpperCase() ? c : `${c} via ${via}`; };
/** keep the delivered / returned day of parcels the site saw on the way. Returns true when something changed. */
export function noteSeen(seen, rows, today) {
  let changed = false; const from = new Date(Date.parse(`${today}T00:00:00Z`) - 75 * DAY).toISOString().slice(0, 10);
  for (const r of rows || []) {
    if (!r || !r.awb || !r.date || r.date < from || r.status === 'cancelled') continue;
    const x = seen[r.awb];
    if (!x) { if (r.status === 'delivered' || r.status === 'back') continue; seen[r.awb] = [r.date, '', '']; changed = true; continue; }
    if (r.status === 'delivered' && !x[1]) { x[1] = today; changed = true; }
    if (r.status === 'back' && !x[2]) { x[2] = today; changed = true; }
  }
  for (const [k, x] of Object.entries(seen)) if (!Array.isArray(x) || x[0] < from) { delete seen[k]; changed = true; }
  return changed;
}
const blank = () => ({ sent: 0, mature: 0, delivered: 0, back: 0, stuck: 0, days: [] });
function add(s, r, seen, today) {
  const age = gap(r.date, today); s.sent++;
  if (r.status === 'back') s.back++;
  if ((r.status === 'way' || r.status === 'out') && age >= 5) s.stuck++;
  if (age >= 7) { s.mature++; if (r.status === 'delivered') s.delivered++; }
  const x = seen && seen[r.awb]; if (x && x[1]) { const d = gap(x[0], x[1]); if (d >= 0 && d <= 30) s.days.push(d); }
}
function done(s) {
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null), avg = s.days.length ? Math.round((s.days.reduce((m, v) => m + v, 0) / s.days.length) * 10) / 10 : null;
  return { sent: s.sent, delivered: pct(s.delivered, s.mature), back: pct(s.back, s.sent), stuck: pct(s.stuck, s.sent), avgDays: avg, timed: s.days.length, mature: s.mature };
}
/** higher is better: delivered share, minus returns and stuck parcels, a little for speed */
const score = (x) => (x.delivered == null ? 60 : x.delivered) - 2 * (x.back || 0) - (x.stuck || 0) - (x.avgDays == null ? 0 : x.avgDays * 1.5);
export function courierCompare(rows, seen, today, { days = 60, minArea = 3 } = {}) {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);
  const all = new Map(), areas = new Map();
  for (const r of rows || []) {
    if (!r || !r.awb || !r.date || r.date < from || r.date > today || r.status === 'cancelled') continue;
    const c = carrierOf(r); if (!all.has(c)) all.set(c, blank()); add(all.get(c), r, seen, today);
    const pin = String(r.pin || '').slice(0, 3); if (!/^\d{3}$/.test(pin)) continue;
    if (!areas.has(pin)) areas.set(pin, { pin, places: new Map(), by: new Map() });
    const A = areas.get(pin), pl = String(r.place || '').split(/[,\n]/).map((w) => w.trim()).filter((w) => w && !/^\d+$/.test(w)).pop() || '';
    if (pl) A.places.set(pl, (A.places.get(pl) || 0) + 1);
    if (!A.by.has(c)) A.by.set(c, blank()); add(A.by.get(c), r, seen, today);
  }
  const overall = [...all.entries()].map(([name, s]) => ({ name, ...done(s) })).sort((a, b) => b.sent - a.sent);
  overall.forEach((x) => { x.score = Math.round(score(x)); });
  const best = overall.filter((x) => x.sent >= minArea).sort((a, b) => b.score - a.score)[0] || null;
  const list = [...areas.values()].map((A) => {
    const by = [...A.by.entries()].map(([name, s]) => ({ name, ...done(s) })).sort((a, b) => b.sent - a.sent); by.forEach((x) => { x.score = Math.round(score(x)); });
    const ok = by.filter((x) => x.sent >= minArea).sort((a, b) => b.score - a.score);
    const place = [...A.places.entries()].sort((a, b) => b[1] - a[1])[0];
    return { pin: A.pin, place: place ? place[0].slice(0, 30) : '', sent: by.reduce((m, x) => m + x.sent, 0), by, best: ok.length >= 2 || (ok[0] && (ok[0].back || ok[0].stuck)) ? ok[0].name : (ok[0] ? ok[0].name : ''), compared: ok.length >= 2 };
  }).sort((a, b) => b.sent - a.sent);
  return { from, today, overall, best: best ? best.name : '', areas: list };
}
