// 🏦 Bank complaints → Google Sheet (v3.125.961)
// Chassis sheet ka "Bank complaints" tab: 1 Oct 2026 se aaj tak ki saari bank POS complaint mails (Agents Complaints Summary ka data),
// ek case = ek row. Server har 30 min check karta hai; data badla ho tabhi tab dobara likhta hai.
// Pure parts exported for tests.

export const TAB = 'Bank complaints';
export const FROM_DAY = '2026-10-01';
export const HEAD = ['Month', 'Date', 'Complaint No', 'Channel', 'Agent ID', 'Agent Name', 'TL Name', 'BC Name', 'VRN', 'Tag ID', 'Issue', 'Extra Amount (₹)', 'Deducted by Bank (₹)', 'Status', 'Closed On', 'Mail'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ist = (ms) => new Date(ms + 5.5 * 3600e3).toISOString();
const iso = (ms) => (ms ? ist(ms).slice(0, 10) : '');
const mon = (ms) => { const s = ist(ms); return `${MN[Number(s.slice(5, 7)) - 1]} ${s.slice(0, 4)}`; };
const dec = (t) => String(t || '').replace(/&#8211;/g, '–').replace(/&amp;/g, '&').replace(/&#\d+;/g, ' ').replace(/\s+/g, ' ').trim();

/** Extra amount the customer paid, read from the bank's issue text (best effort); falls back to the bank deduction. */
export function extraAmount(desc, deducted) {
  const t = dec(desc).replace(/,/g, '').replace(/(\d)\s*(rs|₹|rupees?|\/-)/gi, '$1 ');
  let m = t.match(/(?:refund(?:s)?(?: of)?(?: the)?(?: amount)?(?: extra)?|excess(?: amount)?(?: of)?|extra(?: amount)?(?: of)?|over ?charged(?: of)?|needs?|wants?(?: refund)?)\D{0,10}?(\d{2,5})/i);
  if (m) return Number(m[1]);
  m = t.match(/(\d{2,5})\s*(?:rs\s*)?extra/i);
  if (m) return Number(m[1]);
  m = t.match(/(\d{3,5})\D{0,40}?(?:tag|issu\w*)\D{0,15}?(?:of|for)\D{0,6}(\d{3})/i)
    || t.match(/(?:charged|paid|took|charging|charge)\D{0,10}(\d{3,5})\D{0,60}?(?:tag (?:of|for)|charges? (?:should be|are|is)|credited|statement the amt is|given|only the)\D{0,15}(\d{3})/i);
  if (m && Number(m[1]) > Number(m[2])) return Number(m[1]) - Number(m[2]);
  m = t.match(/(\d{2,5})/);
  let x = m ? Number(m[1]) : 0;
  if (x && /new (fas)?tag|issuance|purchas/i.test(t) && x > 500 && !/replace/i.test(t)) x -= 500;
  const d = Number(deducted) || 0;
  if (x && d && x > d + 100) x = d;
  return x || d || '';
}
const rank = (s) => (/Bank/.test(s) ? 3 : /Solved/.test(s) ? 2 : 1);
const statusOf = (s) => (/Bank/.test(s) ? 'Solved by Bank' : /Pending/i.test(s) ? 'Pending' : 'Solved by Tarun (mail)');
const channelOf = (r) => (r.tlSource === 'GV Master' || /^APS\d/i.test(String(r.agentId || '')) ? 'GV' : r.tlSource === 'Agent master' ? 'FF' : '—');

/** complaints rows → one row per case (best status wins, first date kept), oldest first */
export function caseRows(rows, fromDay = FROM_DAY) {
  const by = new Map();
  for (const r of rows || []) {
    if (!r || !r.date || iso(r.date) < fromDay) continue;
    const k = String(r.caseNo || r.key);
    const o = by.get(k);
    if (!o || rank(r.status) > rank(o.status)) by.set(k, o ? { ...r, date: Math.min(o.date, r.date) } : r);
  }
  return [...by.values()].sort((a, b) => a.date - b.date || String(a.caseNo).localeCompare(String(b.caseNo)));
}
const id = (v) => { const t = String(v == null ? '' : v); return /^\d+$/.test(t) ? `'${t}` : t; };
export function table(rows) {
  const out = [HEAD];
  for (const r of rows) {
    out.push([mon(r.date), iso(r.date), id(r.caseNo), channelOf(r), id(r.agentId), r.agentName || '', r.tlName || '', r.bcName || '', r.vrn || '', String(r.tagId || ''),
      dec(r.description).slice(0, 300), extraAmount(r.description, r.deducted), r.deducted || '', statusOf(r.status), r.resolvedAt ? iso(r.resolvedAt) : '',
      r.threadId ? `=HYPERLINK("https://mail.google.com/mail/u/0/#all/${String(r.threadId).replace(/[^0-9a-f]/gi, '')}","Open")` : '']);
  }
  const n = out.length;
  out.push(new Array(HEAD.length).fill(''));
  const tot = new Array(HEAD.length).fill('');
  tot[0] = 'TOTAL'; tot[2] = `=COUNTA(C2:C${n})&" complaints"`; tot[11] = `=SUM(L2:L${n})`; tot[12] = `=SUM(M2:M${n})`; tot[13] = `=COUNTIF(N2:N${n},"Pending")&" pending"`;
  out.push(tot);
  return out;
}

/** deps: { call(action, body, opts), sheetId(), rows() → complaints rows (async), log } */
// 🧯 22 Dec — writing one column = one Apps Script call under the script's lock, and the dashboard's own saves take the same lock,
// so a column write often came back "busy, retry" after 3 tries (2 s and 4 s apart) and the whole run stopped. Writing cells is
// safe to repeat, so a column now gets 6 tries (2, 4, 8, 16, 32 s apart) before the run gives up.
export const WRITE_ATTEMPTS = 6;
export function createComplaintsSheetService(deps) {
  const st = { hash: '', len: 0, busy: null, last: null };
  const L = (n) => { let s = ''; for (let x = n + 1; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s; };
  const W = (column, writes) => deps.call('writecells', { spreadsheetId: deps.sheetId(), tab: TAB, column, writes }, { timeoutMs: 150e3, attempts: WRITE_ATTEMPTS });
  /** How many rows are filled in the sheet now. */
  async function filled() {
    const r = await deps.call('readtab', { spreadsheetId: deps.sheetId(), tab: TAB, maxCols: 3 }, { timeoutMs: 90e3, attempts: 3 });
    const v = (r && (r.values || r.rows)) || []; let n = v.length;
    while (n && !(v[n - 1] || []).some((x) => String(x || '').trim())) n--;
    return n;
  }
  async function run({ force = false } = {}) {
    if (st.busy) return st.busy;
    st.busy = (async () => {
      try {
        const rows = caseRows(await deps.rows());
        if (!rows.length) return (st.last = { at: Date.now(), wrote: false, rows: 0, note: 'no complaints loaded yet' });
        const t = table(rows);
        const hash = JSON.stringify(t);
        const have = await filled();   // v3.125.1063 — the sheet itself is looked at: rows removed there by mistake come back
        if (!force && hash === st.hash && have === t.length) return (st.last = { at: Date.now(), wrote: false, rows: rows.length });
        const total = Math.max(t.length, st.len || 0, have);
        for (let c = 0; c < HEAD.length; c++) {
          const writes = [];
          for (let r = 0; r < total; r++) writes.push({ row: r + 1, value: t[r] ? (t[r][c] === '' || t[r][c] == null ? '' : String(t[r][c])) : '' });
          await W(L(c), writes);
        }
        st.hash = hash; st.len = t.length;
        return (st.last = { at: Date.now(), wrote: true, rows: rows.length });
      } catch (e) {
        return (st.last = { at: Date.now(), wrote: false, error: String((e && e.message) || e).slice(0, 200) });
      } finally { st.busy = null; }
    })();
    return st.busy;
  }
  return { run, status: () => ({ ...st.last, rowsWritten: st.len ? st.len - 3 : 0 }) };
}
