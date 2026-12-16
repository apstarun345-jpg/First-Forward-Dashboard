/* 🔔 data-alerts.js (v3.125.907) — three more data alerts (bell + app push + the site robot), all in plain English:

   • stock-out   — a direct agent or a TL (team total) just ran out of VC4 stock, or out of all stock. Works on the numbers
                   the entity watch already reads every 10 minutes (no extra sheet read).
   • EIR late    — by 11 AM IST no new rows have come into EIR today (one alert per day).
   • new agents  — new agent IDs were added to the Agent master (Sheet4). The known IDs are kept as small 32-bit hashes
                   (a few KB), never as rows.

   Every alert carries meta.alertCard ({ title, head, rows:[{ name, sub, val, tone }] }) + meta.voice, which the robot and the
   bell detail show as a list. Pure functions only — server.js does the reading and saving. */

import { fmtIn } from './data-arrival.js';

const IST = 5.5 * 3600e3;
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const istDay = (ms) => new Date(Number(ms) + IST).toISOString().slice(0, 10);
const istHour = (ms) => new Date(Number(ms) + IST).getUTCHours();
const hhmm = (ms) => {
  const d = new Date(Number(ms) + IST); let h = d.getUTCHours(); const m = d.getUTCMinutes(), ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12; return `${h}:${String(m).padStart(2, '0')} ${ap}`;
};
const dayTime = (ms) => { const d = new Date(Number(ms) + IST); return `${d.getUTCDate()} ${MON3[d.getUTCMonth()]}, ${hhmm(ms)}`; };
const chName = (ch) => (ch === 'gv' ? 'GV' : 'FF');
const who = (e) => `${e.name} (${chName(e.ch)} ${e.kind === 'tl' ? 'TL' : 'direct agent'})`;

// ---- 📦 stock-out ---------------------------------------------------------------------------------------------------
/** prev / next: { key: [issued, stock, vc4] } (the entity watch snapshot) · meta: { key: { name, ch, kind } }.
 *  Returns the entities that went from some stock to none: { key, name, ch, kind, what: 'all' | 'vc4', was }.
 *  A read that drops more than 40 % of the stocked entities to zero at once is a bad read, not a stock-out → []. */
export function stockOutRows(prev, next, meta, { skipGv = false } = {}) {
  if (!prev || !next) return [];
  const out = [];
  let stocked = 0;
  for (const [k, n] of Object.entries(next)) {
    const o = prev[k], e = meta && meta[k];
    if (!o || !e || !Array.isArray(n)) continue;
    if (skipGv && e.ch === 'gv') continue;
    const wasAll = Number(o[1]) || 0, nowAll = Number(n[1]) || 0, wasV4 = Number(o[2]) || 0, nowV4 = Number(n[2]) || 0;
    if (wasAll > 0) stocked++;
    if (wasAll > 0 && nowAll <= 0) out.push({ key: k, name: e.name, ch: e.ch, kind: e.kind, what: 'all', was: wasAll });
    else if (wasV4 > 0 && nowV4 <= 0) out.push({ key: k, name: e.name, ch: e.ch, kind: e.kind, what: 'vc4', was: wasV4, left: nowAll });
  }
  const allOut = out.filter((r) => r.what === 'all').length;
  if (stocked >= 5 && allOut / stocked > 0.4) return [];
  return out;
}
export function stockOutNotification(rows, at = Date.now()) {
  const list = (rows || []).filter(Boolean);
  if (!list.length) return null;
  const line = (r) => (r.what === 'all'
    ? `${who(r)}: no stock left (had ${fmtIn(r.was)})`
    : `${who(r)}: VC4 stock is out (had ${fmtIn(r.was)} VC4, ${fmtIn(r.left)} other tags left)`);
  const title = list.length === 1
    ? `📦 Stock out · ${list[0].name}${list[0].what === 'vc4' ? ' · VC4' : ''}`
    : `📦 Stock out · ${list.length} direct agents / TLs`;
  const voice = list.length === 1
    ? (list[0].what === 'all' ? `${list[0].name} has run out of stock.` : `${list[0].name} has run out of VC4 stock.`)
    : `${list.length} direct agents or TLs have run out of stock: ${list.slice(0, 3).map((r) => r.name).join(', ')}${list.length > 3 ? ' and more' : ''}.`;
  return {
    type: 'alert', routeKey: 'stockOut', target: 'admin',
    title: title.slice(0, 110),
    body: `${list.slice(0, 15).map(line).join('\n')}${list.length > 15 ? `\n+${list.length - 15} more` : ''}\nChecked at ${hhmm(at)} IST`,
    meta: {
      source: 'stock-out', link: '#/dispatchPlan', voice,
      alertCard: {
        title: 'Stock out', head: `${list.length} direct agent${list.length > 1 ? 's / TLs' : ' / TL'} need stock`,
        rows: list.slice(0, 8).map((r) => ({ name: `${r.name} · ${chName(r.ch)} ${r.kind === 'tl' ? 'TL' : 'direct'}`, sub: r.what === 'all' ? `had ${fmtIn(r.was)} tags` : `had ${fmtIn(r.was)} VC4 · ${fmtIn(r.left)} other left`, val: r.what === 'all' ? 'No stock' : 'VC4 out', tone: 'down' }))
      }
    }
  };
}

// ---- ⏰ EIR late ------------------------------------------------------------------------------------------------------
/** The IST day to alert for, or '' — after `fromHour` (default 11) and before `toHour` (21) IST, when EIR was read in the last
 *  40 min, its last new rows came before today, and today's alert was not sent yet. */
export function eirLateDay({ now = Date.now(), changedAt = 0, checkedAt = 0, sentDay = '', fromHour = 11, toHour = 21 } = {}) {
  const h = istHour(now), today = istDay(now);
  if (h < fromHour || h >= toHour) return '';
  if (!checkedAt || now - checkedAt > 40 * 60e3) return '';
  if (!changedAt || istDay(changedAt) >= today) return '';
  return sentDay === today ? '' : today;
}
export function eirLateNotification({ changedAt = 0, rows = 0, at = Date.now() } = {}) {
  const last = changedAt ? dayTime(changedAt) : 'unknown';
  return {
    type: 'alert', routeKey: 'eirLate', target: 'admin',
    title: '⏰ EIR has no new data today',
    body: `No new rows have come into EIR today (checked at ${hhmm(at)} IST).\nThe last new rows came on ${last}${rows ? ` · EIR now has ${fmtIn(rows)} rows` : ''}.\nPages that use EIR show data up to that point.`,
    meta: {
      source: 'eir-late', link: '#/tagIssued',
      voice: `EIR data has not come in today yet. The last new rows came on ${last}.`,
      alertCard: { title: 'EIR is late today', head: `No new EIR rows by ${hhmm(at)}`, rows: [{ name: 'Last new rows', sub: '', val: last, tone: 'down' }, ...(rows ? [{ name: 'Rows in EIR', sub: '', val: fmtIn(rows), tone: 'chip' }] : [])] }
    }
  };
}

// ---- 🆕 new agent IDs in Sheet4 ---------------------------------------------------------------------------------------
const idKey = (v) => String(v == null ? '' : v).replace(/\.0+$/, '').replace(/\s+/g, '').toUpperCase();
/** 32-bit FNV-1a hash of an ID. */
export function idHash(id) {
  let h = 0x811c9dc5;
  const s = idKey(id);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
/** Sorted unique hashes → base64 of varint gaps (about 3 bytes per ID). */
export function packHashes(hashes) {
  const list = [...new Set(hashes)].sort((a, b) => a - b), bytes = [];
  let prev = 0;
  for (const h of list) { let d = h - prev; prev = h; do { let b = d & 0x7f; d = Math.floor(d / 128); if (d) b |= 0x80; bytes.push(b); } while (d); }
  return Buffer.from(bytes).toString('base64');
}
export function unpackHashes(b64) {
  const out = new Set();
  if (!b64) return out;
  const buf = Buffer.from(String(b64), 'base64');
  let prev = 0, cur = 0, mul = 1;
  for (const b of buf) { cur += (b & 0x7f) * mul; if (b & 0x80) { mul *= 128; continue; } prev += cur; out.add(prev); cur = 0; mul = 1; }
  return out;
}
const rowId = (r) => idKey(r && (r.newId || r.id));
/** Sheet4 rows ({ newId, id, name, tlName }) vs the saved hashes → { added: rows, packed, count, baseline }.
 *  No saved hashes, or more than `maxNew` new at once (a column / sheet change, not new agents) → a silent new baseline. */
export function newAgentIds(rows, packed, { maxNew = 150 } = {}) {
  const ids = (rows || []).map(rowId).filter(Boolean);
  const hashes = ids.map(idHash);
  const next = packHashes(hashes), count = new Set(hashes).size;
  if (!packed) return { added: [], packed: next, count, baseline: true };
  const known = unpackHashes(packed), seen = new Set(), added = [];
  for (const r of rows || []) {
    const k = rowId(r); if (!k || seen.has(k)) continue; seen.add(k);
    if (!known.has(idHash(k))) added.push(r);
  }
  if (added.length > maxNew) return { added: [], packed: next, count, baseline: true };
  return { added, packed: next, count, baseline: false };
}
export function newAgentsNotification(added, total = 0, at = Date.now(), { isDirect = (r) => !String(r.tlName || '').trim() } = {}) {
  const list = (added || []).filter(Boolean);
  if (!list.length) return null;
  // Names only for direct agents; agents under a real TL are told as a count under their TL (alerts cover direct agents + TLs only).
  const direct = list.filter((r) => isDirect(r)), teams = new Map();
  for (const r of list) { if (isDirect(r)) continue; const t = String(r.tlName || r.tlId || 'TL').trim(); teams.set(t, (teams.get(t) || 0) + 1); }
  const lines = [
    ...direct.map((r) => `${r.name || 'No name'} · ID ${r.newId || r.id} · direct agent`),
    ...[...teams].map(([t, n]) => `TL ${t}: ${n} new agent${n > 1 ? 's' : ''}`)
  ];
  const one = list.length === 1 && direct.length === 1 ? direct[0] : null;
  return {
    type: 'report', routeKey: 'newAgents', target: 'admin',
    title: one ? `🆕 New agent in Sheet4 · ${one.name || one.newId || one.id}`.slice(0, 110) : `🆕 ${list.length} new agent${list.length > 1 ? 's' : ''} in Sheet4`,
    body: `${lines.slice(0, 15).join('\n')}${lines.length > 15 ? `\n+${lines.length - 15} more` : ''}${total ? `\nSheet4 now has ${fmtIn(total)} agent IDs` : ''} · checked at ${hhmm(at)} IST`,
    meta: {
      source: 'new-agents', link: one ? `#/masterSearch?q=${encodeURIComponent(String(one.newId || one.id || ''))}` : '#/masterSearch',
      voice: one ? `A new direct agent, ${one.name || 'with no name'}, was added to the agent master.` : `${list.length} new agent${list.length > 1 ? 's were' : ' was'} added to the agent master.`,
      alertCard: {
        title: 'New agents in Sheet4', head: `${list.length} new agent ID${list.length > 1 ? 's' : ''}`,
        rows: [
          ...direct.slice(0, 6).map((r) => ({ name: r.name || 'No name', sub: `ID ${r.newId || r.id} · direct agent`, val: 'New', tone: 'up' })),
          ...[...teams].slice(0, 6).map(([t, n]) => ({ name: `TL ${t}`, sub: 'agents under this TL', val: `+${n}`, tone: 'up' }))
        ].slice(0, 8)
      }
    }
  };
}
