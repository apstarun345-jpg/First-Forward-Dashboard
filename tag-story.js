/* 🧬 TAG LIFE STORY — one tag's whole journey on one screen.
 *
 * Input: a barcode, a Tag ID or a vehicle number (VRN). Output: a dated timeline —
 * came into stock → dispatched to an agent → mapped to an agent → issued on a vehicle → first / last toll → complaints.
 *
 * Memory rule: this module keeps NO data of its own. Every source is asked for this ONE tag only
 * (StockDataa / Tag Assignment indexes the server already holds, the dispatch ledger index, the issued register,
 * a one-tag EIR query, a one-tag Toll Tags query, the complaints cache). Only a small result cache
 * (max 150 answers, 5 minutes) avoids asking Google twice when someone opens the same story again.
 *
 * Pure: every data source comes in through `deps`, so dev/tag-story.test.js tests it without Google. */

const str = (v) => (v === null || v === undefined ? '' : String(v)).trim();
const up = (v) => str(v).toUpperCase().replace(/[^0-9A-Z]/g, '');

/** What did the person type? → { kind: 'barcode' | 'tag' | 'vrn', value } or null. */
export function storyQuery(raw) {
  const v = up(raw);
  if (!v || v.length < 6 || v.length > 30) return null;
  if (/^\d{12,20}$/.test(v)) return { kind: 'barcode', value: v };
  if (/^[0-9A-F]{16,24}$/.test(v) && /[A-F]/.test(v) && /\d/.test(v)) return { kind: 'tag', value: v };
  if (/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(v) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(v)) return { kind: 'vrn', value: v };
  if (isChassis(v)) return { kind: 'vrn', value: v, chassis: true };   // v3.125.1094 — a chassis tag carries the chassis number where the vehicle number goes
  return null;
}
/** a vehicle chassis number (VIN): 11–17 letters and digits, some of each, at least one letter beyond A–F (so not a tag ID) */
export const isChassis = (v) => /^[A-HJ-NPR-Z0-9]{11,17}$/.test(v) && /[G-Z]/.test(v) && (v.match(/\d/g) || []).length >= 4 && (v.match(/[A-Z]/g) || []).length >= 2;

/** StockDataa and the dispatch ledger treat VC4 and VC20 as the same tag: stock shows one "VC4/VC20" figure. */
export const stockClass = (c) => (/^(VC\s*)?(4|20)$/i.test(str(c)) ? 'VC4/VC20' : vcName(c));
/** EIR keeps the class as a bare number in some rows ("4") — show it as VC4. */
export function vcName(c) { return (/^\d{1,2}$/.test(str(c)) ? 'VC' + str(c) : str(c).replace(/^VC\s+/i, 'VC')); }

const timeout = (p, ms) => {
  let t;
  return Promise.race([
    Promise.resolve().then(() => p),
    new Promise((_, no) => { t = setTimeout(() => { const e = new Error('slow'); e.slow = true; no(e); }, ms); })
  ]).finally(() => clearTimeout(t));
};

/** Run one source with a time limit. Never throws: returns { ok, value, state }. state: 'ok' | 'none' | 'slow' | 'off'. */
async function ask(fn, ms, onErr) {
  if (typeof fn !== 'function') return { ok: false, value: null, state: 'off' };
  try {
    const value = await timeout(fn(), ms);
    const empty = value === null || value === undefined || (Array.isArray(value) && !value.length) || (value instanceof Map && !value.size);
    return { ok: !empty, value, state: empty ? 'none' : 'ok' };
  } catch (err) {
    if (!(err && err.slow) && typeof onErr === 'function') { try { onErr(err); } catch { /* logging is optional */ } }
    return { ok: false, value: null, state: err && err.slow ? 'slow' : 'none' };
  }
}

const money = (n) => Math.round(Number(n) || 0);

/**
 * Build the story.
 * deps (all optional except `day`):
 *   day(value) → 'YYYY-MM-DD' | ''              date normaliser (server's serverDate)
 *   stockByBarcode(b) / stockByTag(t) → { ff: {...}|null, gv: {...}|null }
 *   issuedByBarcode(b) → { t, c, v, d, a, ai, tl, s } | null       (issued register)
 *   eirByTags([t]) → Map(tag → { date, cls, agent, agentId, tl, type, status, vrn, ch })
 *   eirByVrn(vrn) → [ { tagId, date, cls, agent, agentId, tl, type, status, vrn, ch } ]
 *   dispatch(barcode) → { ff: [entry], gv: [entry] }
 *   toll({ tagId, vrn }) → [ { tagId, vrn, agent, agentId, amount, txns, first, last, cls } ]
 *   complaints({ tagIds, vrns }) → [ { caseNo, date (ms), day, status, description, agentName, vrn, tagId } ]
 */
export async function buildTagStory(raw, deps, opts = {}) {
  const q = storyQuery(raw);
  if (!q) return { ok: false, message: 'Type a barcode, a Tag ID or a vehicle number.' };
  const ms = opts.timeoutMs || 15000;
  const day = typeof deps.day === 'function' ? deps.day : (v) => str(v).slice(0, 10);
  const sources = {};
  const askL = (f, m) => ask(f, m, opts.log);
  let barcode = q.kind === 'barcode' ? q.value : '', tagId = q.kind === 'tag' ? q.value : '', vrn = q.kind === 'vrn' ? q.value : '';
  let otherTags = [];
  let eirRow = null;

  // 1) VRN → which tag(s) were issued on this vehicle (newest first).
  if (q.kind === 'vrn') {
    const r = await askL(() => deps.eirByVrn && deps.eirByVrn(vrn), ms);
    sources.issued = r.state;
    const rows = (r.value || []).filter((x) => x && x.tagId).slice().sort((a, b) => str(day(b.date)).localeCompare(str(day(a.date))));
    if (rows.length) { eirRow = rows[0]; tagId = up(eirRow.tagId); otherTags = [...new Set(rows.slice(1).map((x) => up(x.tagId)).filter((t) => t && t !== tagId))].slice(0, 5); }
  }

  // 2) Stock (memory indexes the server already holds — instant).
  let stock = { ff: null, gv: null };
  {
    const fn = barcode ? () => deps.stockByBarcode && deps.stockByBarcode(barcode) : tagId ? () => deps.stockByTag && deps.stockByTag(tagId) : null;
    const r = fn ? await askL(fn, Math.min(ms, 8000)) : { state: 'none', value: null };
    if (r.value && (r.value.ff || r.value.gv)) stock = { ff: r.value.ff || null, gv: r.value.gv || null };
    sources.stock = stock.ff || stock.gv ? 'ok' : r.state === 'ok' ? 'none' : r.state;
    const s = stock.ff || stock.gv;
    if (s) { if (!barcode && s.barcode) barcode = up(s.barcode); if (!tagId && s.tagId) tagId = up(s.tagId); }
  }

  // 3) Issued register (saved overnight) — gives the Tag ID when stock no longer has the barcode.
  let issuedSaved = null;
  if (barcode && deps.issuedByBarcode) {
    try { issuedSaved = deps.issuedByBarcode(barcode) || null; } catch { issuedSaved = null; }
    if (issuedSaved && !tagId && issuedSaved.t) tagId = up(issuedSaved.t);
  }
  // Tag known but barcode not yet (tag search, stock gone) → ask the stock again by tag.
  if (tagId && !barcode && !(stock.ff || stock.gv) && deps.stockByTag && q.kind !== 'tag') {
    const r = await askL(() => deps.stockByTag(tagId), Math.min(ms, 8000));
    if (r.value && (r.value.ff || r.value.gv)) { stock = { ff: r.value.ff || null, gv: r.value.gv || null }; sources.stock = 'ok'; const s = stock.ff || stock.gv; if (s.barcode) barcode = up(s.barcode); }
  }

  // Sold tag, found by tag ID or vehicle: its neighbours in stock tell the barcode, so its parcel is found too.
  if (tagId && !barcode && deps.barcodeOf) { const r = await askL(() => deps.barcodeOf([tagId]), Math.min(ms, 8000)); const b = r.value && r.value.get && r.value.get(tagId); if (b) barcode = up(b); }

  // 4) Everything else in parallel, each with its own time limit.
  const [eirR, dispR, tollR] = await Promise.all([
    eirRow || !tagId ? Promise.resolve(null) : askL(() => deps.eirByTags && deps.eirByTags([tagId]), ms),
    barcode ? askL(() => deps.dispatch && deps.dispatch(barcode), Math.min(ms, 10000)) : Promise.resolve({ state: 'none', value: null }),
    tagId || vrn ? askL(deps.toll ? () => deps.toll({ tagId, vrn: tagId ? '' : vrn }) : null, ms) : Promise.resolve({ state: 'none', value: null })
  ]);
  if (!eirRow && eirR) {
    const m = eirR.value;
    eirRow = m && m.get ? (m.get(tagId) || null) : null;
    sources.issued = eirRow ? 'ok' : eirR.state === 'ok' ? 'none' : eirR.state;
  }
  if (!eirRow && issuedSaved) {
    eirRow = { tagId, date: issuedSaved.d || '', time: issuedSaved.tm || '', cls: issuedSaved.c || '', agent: issuedSaved.a || '', agentId: issuedSaved.ai || '', tl: issuedSaved.tl || '', vrn: issuedSaved.v || '', type: '', status: '', ch: issuedSaved.s === 'gv' ? 'GV' : 'FF', saved: true };
    sources.issued = 'ok';
  }
  if (!sources.issued) sources.issued = tagId ? 'none' : 'off';
  if (eirRow && !vrn && eirRow.vrn) vrn = up(eirRow.vrn);

  const tollRows = (tollR.value || []).filter((x) => x && (!tagId || up(x.tagId) === tagId));
  sources.toll = tollRows.length ? 'ok' : tollR.state === 'ok' ? 'none' : tollR.state;
  const toll = tollRows.length ? tollRows.reduce((acc, x) => ({
    amount: acc.amount + money(x.amount), txns: acc.txns + money(x.txns),
    first: [acc.first, day(x.first)].filter(Boolean).sort()[0] || '',
    last: [acc.last, day(x.last)].filter(Boolean).sort().pop() || ''
  }), { amount: 0, txns: 0, first: '', last: '' }) : null;
  if (!vrn && tollRows[0] && tollRows[0].vrn) vrn = up(tollRows[0].vrn);
  // Vehicle search with no EIR answer: the toll sheet still tells us which tag is running on it.
  if (!tagId && tollRows.length) {
    const t = [...tollRows].sort((a, b) => str(day(b.last)).localeCompare(str(day(a.last))))[0];
    if (t && t.tagId) {
      tagId = up(t.tagId);
      if (!eirRow && deps.eirByTags) {   // now that the tag is known, ask EIR for it once
        const r = await askL(() => deps.eirByTags([tagId]), ms);
        eirRow = r.value && r.value.get ? (r.value.get(tagId) || null) : null;
        sources.issued = eirRow ? 'ok' : r.state === 'ok' ? 'none' : r.state;
      }
    }
  }

  // 5) Complaints (cache the server already holds) — by Tag ID or vehicle number.
  const cR = await askL(deps.complaints && (() => deps.complaints({ tagIds: [tagId, ...otherTags].filter(Boolean), vrns: [vrn].filter(Boolean) })), Math.min(ms, 5000));
  const complaints = (cR.value || []).slice(0, 20);
  sources.complaints = complaints.length ? 'ok' : cR.state;

  const disp = dispR && dispR.value ? dispR.value : null;
  const dispList = disp ? [...(disp.ff || []).map((e) => ({ ...e, ch: 'FF' })), ...(disp.gv || []).map((e) => ({ ...e, ch: 'GV' }))] : [];
  sources.dispatch = dispList.length ? 'ok' : dispR ? (dispR.state === 'ok' ? 'none' : dispR.state) : 'none';

  // 6) Moves between agents, from the stock of every day (only the Mac keeps it).
  const mR = deps.moves && barcode ? await askL(() => deps.moves(barcode), Math.min(ms, 9000)) : null, moves = (mR && mR.value) || [];
  // v3.125.1094 — the tag request and the parcel this lot went in: request number, courier, AWB, delivered day
  const pR = deps.parcel && dispList.length ? await askL(() => deps.parcel(dispList), Math.min(ms, 4000)) : null, parcel = (pR && pR.value) || null;

  // ---- timeline ----
  const ev = [];
  const push = (date, kind, title, detail, ch, x) => ev.push({ date: day(date) || '', kind, title, detail: detail || '', ch: ch || '', ...(x || {}) });   // x: { from, to, src } for the table of Tag Tracker
  const who = (name, id, tl) => [str(name), str(id) ? `(${str(id)})` : '', str(tl) ? `· TL ${str(tl)}` : ''].filter(Boolean).join(' ');
  const ff = stock.ff, gv = stock.gv;
  if (ff && ff.barcodeAllocatedAt) push(ff.barcodeAllocatedAt, 'stock', 'Came into stock', [ff.inventoryName, stockClass(ff.cls)].filter(Boolean).join(' · '), 'FF', { from: 'IDFC FIRST Bank', to: 'Office stock', src: 'StockDataa' });
  for (const e of dispList) push(e.date, 'dispatch', `Dispatched to ${who(e.agent, e.agentId) || 'an agent'}`, [stockClass(e.cls), e.qty ? `${e.qty} tags in that lot` : '', e.approx ? 'range estimated from the lot size' : ''].filter(Boolean).join(' · '), e.ch, { from: 'Office stock', to: who(e.agent, e.agentId), src: 'Dispatch sheet' });
  if (parcel) {
    const to = who(parcel.agent, parcel.agentId, parcel.tl);
    if (parcel.at) push(parcel.at, 'request', `Asked for in tag request${parcel.no ? ' #' + parcel.no : ''}`, [parcel.tags ? `${parcel.tags} tags asked` : '', parcel.by ? `by ${str(parcel.by)}` : ''].filter(Boolean).join(' · '), parcel.ch || '', { from: to || 'Agent', to: 'Office', src: 'Tag Request' });
    if (parcel.sent) push(parcel.sent, 'courier', `Parcel sent${parcel.courier ? ' by ' + str(parcel.courier) : ''}`, [parcel.awb ? `AWB ${str(parcel.awb)}` : '', parcel.via ? `${str(parcel.via)} sheet` : ''].filter(Boolean).join(' · '), parcel.ch || '', { from: 'Office', to: to || 'Agent', src: parcel.via ? `${parcel.via} sheet` : 'Tag Request' });
    if (parcel.delivered) push(parcel.delivered, 'delivered', 'Parcel delivered', parcel.sent ? `${Math.max(0, Math.round((Date.parse(parcel.delivered) - Date.parse(parcel.sent)) / 864e5))} days on the way` : '', parcel.ch || '', { from: parcel.courier || 'Courier', to: to || 'Agent', src: 'Courier sheet' });
    else if (parcel.status === 'delivered') push('', 'delivered', 'Parcel delivered', 'Day not noted (it was already delivered when the site first read the courier sheet)', parcel.ch || '', { from: parcel.courier || 'Courier', to: to || 'Agent', src: 'Courier sheet' });
    if (parcel.back) push(parcel.back, 'complaint', 'Parcel coming back', '', parcel.ch || '', { from: to || 'Agent', to: 'Office', src: 'Courier sheet' });
  }
  if (ff && ff.agent) push(ff.agentAt, 'agent', `Mapped to ${who(ff.agent, ff.agentId, ff.tl)}`, 'StockDataa', 'FF', { from: 'Office stock', to: who(ff.agent, ff.agentId, ff.tl), src: 'StockDataa' });
  if (gv && gv.agent) push(gv.date, 'agent', `Mapped to ${who(gv.agent, gv.agentId, gv.tl)}`, 'GV Tag Assignment', 'GV', { from: 'Office stock', to: who(gv.agent, gv.agentId, gv.tl), src: 'Tag Assignment' });
  for (const m of moves) push(m.date, 'moved', `Moved to ${who(m.to, m.toId)}`, 'Seen in the daily stock saved on the Mac', '', { from: who(m.from, m.fromId), to: who(m.to, m.toId), src: 'Time Machine' });
  if (eirRow) push(eirRow.date, 'issued', `Issued${eirRow.vrn ? ' on ' + up(eirRow.vrn) : ''} by ${who(eirRow.agent, eirRow.agentId, eirRow.tl) || 'an agent'}`, [vcName(eirRow.cls), str(eirRow.type), str(eirRow.status)].filter(Boolean).join(' · '), eirRow.ch, { from: who(eirRow.agent, eirRow.agentId, eirRow.tl), to: up(eirRow.vrn), src: eirRow.ch === 'GV' ? 'EIR / GV Master' : 'EIR', time: str(eirRow.time) });
  if (toll && toll.first) push(toll.first, 'toll', 'First toll', '', '', { from: vrn, src: 'Toll Tags' });
  if (toll && toll.last && toll.last !== toll.first) push(toll.last, 'toll', 'Latest toll', `${toll.txns.toLocaleString('en-IN')} toll trips · ₹${toll.amount.toLocaleString('en-IN')} in total`, '', { from: vrn, src: 'Toll Tags' });
  else if (toll && toll.first) ev[ev.length - 1].detail = `${toll.txns.toLocaleString('en-IN')} toll trips · ₹${toll.amount.toLocaleString('en-IN')} in total`;
  for (const c of complaints) push(c.day || c.date, 'complaint', `Complaint${c.caseNo ? ' ' + str(c.caseNo) : ''}`, [str(c.status), str(c.description).slice(0, 120)].filter(Boolean).join(' · '), '', { from: vrn, src: 'Complaint mails' });
  ev.sort((a, b) => (a.date && b.date ? a.date.localeCompare(b.date) : a.date ? -1 : b.date ? 1 : 0));

  // ---- where is it now ----
  let now;
  if (eirRow && toll && toll.last) now = { tone: 'good', text: `Issued and running · last toll on ${toll.last}` };
  else if (eirRow) now = { tone: 'warn', text: sources.toll === 'ok' || sources.toll === 'none' ? 'Issued · no toll seen yet' : 'Issued' };
  else if (toll && toll.last) now = { tone: 'good', text: `Running · last toll on ${toll.last}` };
  else if (gv && gv.agent && ff && ff.agent) now = { tone: 'info', text: up(gv.agent) === up(ff.agent) ? `With agent ${str(ff.agent)} (FF and GV)` : `With FF agent ${str(ff.agent)} and GV agent ${str(gv.agent)}` };
  else if (gv && gv.agent) now = { tone: 'info', text: `With GV agent ${str(gv.agent)}` };
  else if (ff && ff.agent) now = { tone: 'info', text: `With agent ${str(ff.agent)}` };
  else if (ff || gv) now = { tone: 'info', text: 'In office stock' };
  else if (dispList.length) now = { tone: 'info', text: `Dispatched to ${str(dispList[dispList.length - 1].agent) || 'an agent'}` };
  else if (Object.values(sources).includes('slow')) now = { tone: 'none', text: 'Some data is still loading. The story fills in a few seconds.' };
  else now = { tone: 'none', text: 'Not found in stock, dispatch, EIR or toll data' };

  const cls = eirRow && eirRow.cls ? vcName(eirRow.cls) : stockClass((ff || gv || {}).cls || (dispList[0] || {}).cls || '');
  return {
    ok: true, query: q, barcode, tagId, vrn, cls, now,
    toll, otherTags, complaints: complaints.length, holder: eirRow ? { who: str(eirRow.agent), id: str(eirRow.agentId), tl: str(eirRow.tl), ch: str(eirRow.ch) } : gv && gv.agent ? { who: str(gv.agent), id: str(gv.agentId), tl: str(gv.tl), ch: 'GV' } : ff && ff.agent ? { who: str(ff.agent), id: str(ff.agentId), tl: str(ff.tl), ch: 'FF' } : null,
    parcel, events: ev, sources, at: new Date().toISOString()
  };
}

/** Small answer cache — bounded, 5 minutes. Holds finished stories only (a few KB each). */
export function createStoryCache(max = 150, ttlMs = 5 * 60e3) {
  const m = new Map();
  return {
    get(k) { const h = m.get(k); if (!h) return null; if (Date.now() - h.at > ttlMs) { m.delete(k); return null; } return h.v; },
    set(k, v) { m.delete(k); m.set(k, { at: Date.now(), v }); while (m.size > max) m.delete(m.keys().next().value); },
    clear() { m.clear(); },
    get size() { return m.size; }
  };
}
