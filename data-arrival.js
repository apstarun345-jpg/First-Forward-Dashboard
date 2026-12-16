/* 📥 data-arrival.js (v3.125.906) — "new data arrived" alerts for EIR, StockDataa and Tag Assignment.

   The server already checks every sheet's light signature every 10 minutes (checkDailyVersions: row count + latest date /
   agent columns) and gets a fresh signature whenever the GV stock API brings a new Tag Assignment table. This module only
   compares the OLD and NEW signature strings — it never reads rows, so it adds no memory.

   Signatures (see dailyTabs() in server.js):
     EIR            → "rows|latest issue date"
     StockDataa     → "barcodes|latest agent allocation|tags with an agent"
     Tag Assignment → sheet: "tags|tags with an agent"   ·   GV stock API: "rows|content hash"

   describeArrival() turns one change into a row ({ source, delta, now, text, voice }), arrivalNotification() merges the rows
   of one check into ONE notification (bell + app push + the site robot), all in plain English. */

const LINKS = { EIR: '#/tagIssued', StockDataa: '#/stock', 'Tag Assignment': '#/gvStock' };
const NAMES = { EIR: 'EIR', StockDataa: 'StockDataa', 'Tag Assignment': 'Tag Assignment' };

const num = (v) => {
  const n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : NaN;
};
export const fmtIn = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
const signed = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtIn(Math.abs(n))}`;
const parts = (sig) => String(sig == null ? '' : sig).split('|');
const isCount = (v) => /^\d+(\.0+)?$/.test(String(v || '').trim());
const cleanDate = (v) => String(v || '').trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?$/, '').slice(0, 24);

/** One sheet's change → a row for the alert, or null when nothing worth telling changed (or the old signature has another shape). */
export function describeArrival(label, prevSig, nextSig) {
  if (!Object.hasOwn(NAMES, label)) return null;
  if (!prevSig || !nextSig || String(prevSig) === String(nextSig)) return null;
  const a = parts(prevSig), b = parts(nextSig);
  const was = num(a[0]), now = num(b[0]);
  if (!Number.isFinite(was) || !Number.isFinite(now) || !String(a[0]).trim() || !String(b[0]).trim()) return null;
  const delta = now - was;
  const base = { source: label, name: NAMES[label], delta, was, now, link: LINKS[label] };

  if (label === 'EIR') {
    // Only a new row count is new EIR data (the date text differs between the two ways the sheet is read). A difference of
    // exactly one row is the header row counted by one read method and not the other — not a real import (imports add hundreds).
    if (Math.abs(delta) <= 1) return null;
    const latest = cleanDate(b[1]);
    const text = delta > 0
      ? `EIR: ${fmtIn(delta)} new rows (now ${fmtIn(now)})${latest ? ` · latest issue date ${latest}` : ''}`
      : `EIR: ${fmtIn(-delta)} rows removed (now ${fmtIn(now)})`;
    const voice = delta > 0 ? `${fmtIn(delta)} new rows arrived in EIR.` : `EIR now has ${fmtIn(-delta)} fewer rows.`;
    return { ...base, kind: delta > 0 ? 'new' : 'removed', text, voice, sub: latest ? `latest date ${latest}` : `now ${fmtIn(now)} rows` };
  }

  if (label === 'StockDataa') {
    const assignedWas = num(a[2]), assignedNow = num(b[2]);
    const assigned = Number.isFinite(assignedWas) && Number.isFinite(assignedNow) ? assignedNow - assignedWas : 0;
    const bits = [];
    if (delta > 0) bits.push(`${fmtIn(delta)} new tags`);
    else if (delta < 0) bits.push(`${fmtIn(-delta)} tags left stock`);
    if (assigned > 0) bits.push(`${fmtIn(assigned)} more allocated to agents`);
    else if (assigned < 0) bits.push(`${fmtIn(-assigned)} fewer allocated to agents`);
    if (!bits.length) bits.push('allocations updated');
    const text = `StockDataa: ${bits.join(' · ')} (now ${fmtIn(now)} tags)`;
    const voice = delta > 0 ? `${fmtIn(delta)} new tags arrived in StockDataa.` : 'StockDataa stock has been updated.';
    return { ...base, kind: delta > 0 ? 'new' : 'update', assigned, text, voice, sub: bits.slice(1).join(' · ') || `now ${fmtIn(now)} tags` };
  }

  // Tag Assignment (GV stock): sheet shape = two counts; API shape = count + content hash. A change of shape
  // (sheet ↔ API, e.g. just after a deploy) is only a new baseline, never an alert.
  const prevApi = !isCount(a[1] || '0'), nextApi = !isCount(b[1] || '0');
  if (prevApi !== nextApi) return null;
  let assigned = 0;
  if (!nextApi) {
    const x = num(a[1]), y = num(b[1]);
    if (Number.isFinite(x) && Number.isFinite(y)) assigned = y - x;
  }
  const bits = [];
  if (delta > 0) bits.push(`${fmtIn(delta)} new tags in stock`);
  else if (delta < 0) bits.push(`${fmtIn(-delta)} tags left stock`);
  if (assigned > 0) bits.push(`${fmtIn(assigned)} more assigned to agents`);
  else if (assigned < 0) bits.push(`${fmtIn(-assigned)} fewer assigned to agents`);
  if (!bits.length) bits.push('tags moved between agents');
  const text = `Tag Assignment: ${bits.join(' · ')} (now ${fmtIn(now)} tags)`;
  const voice = delta > 0 ? `${fmtIn(delta)} new GV tags arrived in Tag Assignment.` : 'GV stock in Tag Assignment has been updated.';
  return { ...base, kind: delta > 0 ? 'new' : 'update', assigned, text, voice, sub: bits.slice(1).join(' · ') || `now ${fmtIn(now)} tags` };
}

/** Rows of one check → one notification payload for recordNotification (null when there is nothing). */
export function arrivalNotification(rows, at = Date.now()) {
  const list = (Array.isArray(rows) ? rows : []).filter(Boolean);
  if (!list.length) return null;
  const names = list.map((r) => r.name);
  const lead = list.length === 1
    ? (list[0].delta > 0 ? `${list[0].name}: ${signed(list[0].delta)} ${list[0].source === 'EIR' ? 'rows' : 'tags'}` : `${list[0].name} updated`)
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  const title = `📥 New data · ${lead}`.slice(0, 110);
  const body = list.map((r) => r.text).join('\n');
  const voice = list.map((r) => r.voice).join(' ');
  const hhmm = new Date(Number(at) + 5.5 * 3600e3).toISOString().slice(11, 16);
  return {
    type: 'report',
    title,
    body: `${body}\nChecked at ${hhmm} IST`,
    target: 'admin',
    routeKey: 'dataArrival',
    meta: {
      dataArrival: true,
      link: list[0].link,
      voice,
      rows: list.map((r) => ({ source: r.source, name: r.name, delta: r.delta, now: r.now, kind: r.kind, sub: r.sub, link: r.link }))
    }
  };
}
