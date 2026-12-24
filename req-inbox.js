// v3.125.1023 — no tag request is lost or doubled around an update of the site.
// 24 Dec, 2:28 PM: a request reached the old server while the new one was starting. The old one could not finish its big save, the form
// sent the request again by itself, and the new server gave it a new number: once on the live site, twice on the Mac copy (which had seen both).
//  • inbox   every new request is also written to a small record of its own, which takes seconds; a starting server reads it a few times
//  • twins   the same submission is one request, whichever server took it
//  • check   the copy asks the live site which of its requests are there: a lost one is given back, a twin is dropped, the numbers are made equal
export const TWIN_MS = 15 * 60e3, INBOX_DAYS = 3, INBOX_MAX = 80;
const T = (v) => Date.parse(v || '') || 0, low = (v) => String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, '');
/** What was asked for, by whom, for whom. */
export function printOf(r) {
  const a = (r && r.agent) || {}, rows = ((r && r.rows) || []).map((x) => `${low(x.agentId || x.agentName)}:${low(x.cls)}:${Number(x.requested ?? x.approved) || 0}`).sort().join(',');
  return [low(r && r.byName), low(a.agentId) || low(a.name), rows, low(r && r.itemName), Number(r && r.bioQty) || 0, Number(r && r.matQty) || 0, low(r && r.serialNumber), low(r && r.materialDescription), low(r && r.note)].join('|');
}
export function isTwin(a, b) {
  if (!a || !b || String(a.id) === String(b.id) || Math.abs(T(a.at) - T(b.at)) > TWIN_MS || printOf(a) !== printOf(b)) return false;
  return !(a.submissionId && b.submissionId) || a.submissionId === b.submissionId;   // two submissions made on purpose stay two
}
export const twinOf = (list, r) => (list || []).find((x) => isTwin(x, r)) || null;
/** Untouched since it was sent: only such a request may be dropped as a twin. */
export const untouched = (r) => !!r && r.status === 'pending' && !r.adminNote && !(r.sheetSync && r.sheetSync.at) && !(Array.isArray(r.edits) && r.edits.length) && (!r.updatedBy || r.updatedBy === 'public-link' || r.updatedBy === 'site-copy' || r.updatedAt === r.at);
export const inboxOf = (list, now = Date.now()) => (list || []).filter((r) => r && r.id && now - T(r.at) < INBOX_DAYS * 864e5).sort((a, b) => (T(a.at) - T(b.at))).slice(-INBOX_MAX);
/** Requests of the inbox that this server does not have (and has not deleted, and not under another number). */
export function lostOf(list, inbox, gone = () => false, now = Date.now()) {
  const have = new Set((list || []).map((r) => String(r && r.id))), out = [];
  for (const r of inbox || []) if (r && r.id && Array.isArray(r.rows) && now - T(r.at) < INBOX_DAYS * 864e5 && !have.has(String(r.id)) && !gone(r) && !twinOf(list, r) && !twinOf(out, r)) out.push(r);
  return out;
}
// ---- the copy asks, the live site answers ----
export const askList = (list, now = Date.now()) => (list || []).filter((r) => r && r.id && (r.sentToLiveAt || r.liveRev) && now - T(r.at) < INBOX_DAYS * 864e5).map((r) => String(r.id)).slice(-300);
/** id → its number there · 0 = not there · -1 = deleted there on purpose */
export const answerFor = (list, ids, deleted = new Set()) => { const m = new Map((list || []).map((r) => [String(r && r.id), Number(r && r.no) || 0])); return Object.fromEntries((Array.isArray(ids) ? ids : []).slice(0, 300).map(String).map((id) => [id, m.has(id) ? m.get(id) || -2 : deleted.has(id) ? -1 : 0])); };
/** → { drop: [ids of twins], back: [requests to give back], no: Map id → number } */
export function planFor(list, answer) {
  const drop = [], back = [], no = new Map(), there = (list || []).filter((r) => r && answer[String(r.id)] !== undefined && (answer[String(r.id)] > 0 || answer[String(r.id)] === -2));
  for (const r of list || []) { const n = r && answer[String(r.id)]; if (n === undefined) continue; if (n > 0) no.set(String(r.id), n); else if (n === 0) { if (untouched(r) && twinOf(there, r)) drop.push(String(r.id)); else back.push(r); } }
  return { drop, back, no };
}
/** Same numbers as the live site; a request of the copy that sits on such a number gets a new one afterwards. → changed? */
export function setNumbers(list, no) {
  const taken = new Set(no.values()); let n = 0;
  for (const r of list || []) { if (!r) continue; const w = no.get(String(r.id)); if (w) { if (r.no !== w) { r.no = w; n++; } } else if (taken.has(r.no)) { delete r.no; n++; } }
  return n;
}
