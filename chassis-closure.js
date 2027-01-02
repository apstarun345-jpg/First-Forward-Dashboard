// 🚚 Chassis Tag Auto Closure Report — IDFC "Chassis Tag Auto Closure Report - DD-MM-YYYY ..." daily mails.
//
// Har mail me ek S3 link hota hai (CSV, 7 din me expire). Yahan:
//   • Gmail (Apps Script `complaints` action, read-only) se pichhle ~9 din ki mails → link + report ka din
//   • sirf ek-din wali reports (01-11 → 30-11 jaisi range wali skip, warna din double ho jaate)
//   • CSV padhna, date+time wale columns ko "X Date" + "X Time" me todna, aage "Report Date" column
//   • 95 din rakhna (durable: CACHE_CHASSIS tab) + user ki Google Sheet me poora mirror (column-wise writecells)
// Pure functions export hain taaki test ho sakein.

export const CHASSIS_SUBJECT_Q = 'subject:"Chassis Tag Auto Closure Report"';
export const KEEP_DAYS = 95;
const pad = (n) => String(n).padStart(2, '0');

/** "… - 17-12-2026 00:00:00 IST - 17-12-2026 23:59:59 IST" → { from:'2026-12-17', to:'2026-12-17' } */
export function subjectPeriod(subject) {
  const all = [...String(subject || '').matchAll(/(\d{1,2})-(\d{1,2})-(\d{4})/g)].map((m) => `${m[3]}-${pad(m[2])}-${pad(m[1])}`);
  if (!all.length) return null;
  return { from: all[0], to: all[1] || all[0] };
}

/** Mail text (plain / markdown / html) → the CSV link ('' if none). */
export function findLink(text) {
  const s = String(text || '').replace(/&amp;/g, '&');
  const m = /https:\/\/[^\s"'<>)\]]+\.csv\?[^\s"'<>)\]]+/i.exec(s) || /https:\/\/[^\s"'<>)\]]*amazonaws\.com\/[^\s"'<>)\]]+/i.exec(s);
  return m ? m[0] : '';
}

/** Link ki expiry (ms) — X-Amz-Date + X-Amz-Expires; pata na ho to 0. */
export function linkExpiry(url) {
  try {
    const u = new URL(url);
    const d = u.searchParams.get('X-Amz-Date') || '', e = Number(u.searchParams.get('X-Amz-Expires') || 0);
    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(d);
    if (!m || !e) return 0;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) + e * 1000;
  } catch { return 0; }
}

export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some((x) => x !== '')) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell); if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

// "17-12-2026 10:22:33", "2026-12-17 10:22:33", "2026-12-17T10:22:33.000Z", "17/12/2026 10:22", "17-Dec-2026 10:22:33 AM"
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
export function splitDateTime(v) {
  const s = String(v == null ? '' : v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(s);
  if (m) {
    let d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)));
    if (m[7]) { // zone given → IST
      const off = m[7] === 'Z' ? 0 : (m[7][0] === '-' ? -1 : 1) * (+m[7].slice(1, 3) * 60 + +m[7].slice(-2));
      d = new Date(d.getTime() - off * 60e3 + 330 * 60e3);
    }
    return { date: `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`, time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}` };
  }
  m = /^(\d{1,2})[-/.](\d{1,2}|[A-Za-z]{3})[-/.](\d{4})[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i.exec(s);
  if (m) {
    const mon = /^\d+$/.test(m[2]) ? +m[2] : MON[m[2].toUpperCase()];
    if (!mon) return null;
    let h = +m[4]; if (m[7]) { const pm = /pm/i.test(m[7]); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    return { date: `${pad(m[1])}-${pad(mon)}-${m[3]}`, time: `${pad(h)}:${m[5]}:${pad(m[6] || 0)}` };
  }
  return null;
}

/** CSV rows → { header, rows } with "Report Date" first and every date+time column split in two. */
export function shapeReport(csvRows, reportDay) {
  if (!csvRows.length) return { header: [], rows: [] };
  const head = csvRows[0].map((h) => String(h || '').trim());
  const body = csvRows.slice(1);
  const dtCols = head.map((_, i) => {
    const vals = body.map((r) => String(r[i] || '').trim()).filter(Boolean).slice(0, 40);
    return vals.length > 0 && vals.filter((v) => splitDateTime(v)).length >= Math.ceil(vals.length * 0.8);
  });
  const rd = reportDay ? `${reportDay.slice(8, 10)}-${reportDay.slice(5, 7)}-${reportDay.slice(0, 4)}` : '';
  const header = ['Report Date'];
  head.forEach((h, i) => { if (dtCols[i]) header.push(`${h} Date`, `${h} Time`); else header.push(h); });
  const rows = body.map((r) => {
    const out = [rd];
    head.forEach((_, i) => {
      const v = String(r[i] == null ? '' : r[i]).trim();
      if (dtCols[i]) { const x = splitDateTime(v); out.push(x ? x.date : v, x ? x.time : ''); } else out.push(v);
    });
    return out;
  });
  return { header, rows };
}

const dayKey = (ddmmyyyy) => { const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(ddmmyyyy || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
export const istToday = (ms = Date.now()) => new Date(ms + 5.5 * 3600e3).toISOString().slice(0, 10);
export function cutoffDay(today, keep = KEEP_DAYS) { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - (keep - 1)); return d.toISOString().slice(0, 10); }

/** Merge new day-reports into the book: one report per day (newest mail wins), header = union, keep 95 days. */
export function mergeBook(book, reports, today) {
  const b = book && typeof book === 'object' ? book : { header: [], days: {} };
  const days = { ...(b.days || {}) };
  let header = Array.isArray(b.header) ? b.header.slice() : [];
  for (const r of reports) {
    for (const h of r.header) if (!header.includes(h)) header.push(h);
    days[r.day] = { header: r.header, rows: r.rows, mailAt: r.mailAt || 0, file: r.file || '' };
  }
  const cut = cutoffDay(today);
  for (const d of Object.keys(days)) if (d < cut) delete days[d];
  return { header, days };
}

/** Book → flat table (header + rows, newest day first). */
export function flatTable(book) {
  const header = (book && book.header) || [];
  const rows = [];
  for (const d of Object.keys((book && book.days) || {}).sort().reverse()) {
    const r = book.days[d];
    const idx = header.map((h) => r.header.indexOf(h));
    for (const row of r.rows) rows.push(idx.map((i) => (i >= 0 ? row[i] : '')));
  }
  return { header, rows };
}

/** The rows of the Google Sheet (as shown there) → days, same form as in the book. */
export function sheetDays(csvRows) {
  const all = csvRows || [], header = (all[0] || []).map((h) => String(h || '').trim()), days = {};
  while (header.length && !header[header.length - 1]) header.pop();
  if (header[0] !== 'Report Date') { if (all.some((r) => r.some((x) => String(x || '').trim()))) throw new Error('the sheet does not start with Report Date'); return { header: [], days }; }
  for (const r of all.slice(1)) {
    const d = dayKey(String(r[0] || '').trim()); if (!d) continue;
    (days[d] ||= { header, rows: [], mailAt: 0, file: '', from: 'sheet' }).rows.push(header.map((_, i) => String(r[i] == null ? '' : r[i])));
  }
  return { header, days };
}
/** Days that only the sheet still has (or has more rows of) go back into the book. The bank's links end after 7 days, so a lost day cannot be read again. */
export function takeFromSheet(book, sheet, today) {
  const b = { header: ((book && book.header) || []).slice(), days: { ...((book && book.days) || {}) } }, cut = cutoffDay(today), back = [];
  for (const [d, x] of Object.entries((sheet && sheet.days) || {})) {
    if (d < cut || (b.days[d] && b.days[d].rows.length >= x.rows.length)) continue;
    b.days[d] = { ...x, mailAt: (b.days[d] || {}).mailAt || 0 }; back.push(d);
    for (const h of x.header) if (!b.header.includes(h)) b.header.push(h);
  }
  return { book: b, back };
}

export const colLetter = (n) => { let s = ''; for (let x = n + 1; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s; };

/**
 * deps: { call(action, body, opts) → Apps Script, fetchText(url) → csv text, load() → book|null, save(book), log }
 * cfg:  { sheetId, tab }
 */
// 🧯 23 Dec — the sheet write came back "busy, retry" (the Apps Script lock that the dashboard's own saves also take) after 3
// tries; writing cells is safe to repeat, so each batch now gets 6 tries (2, 4, 8, 16, 32 s apart).
export const WRITE_ATTEMPTS = 6;
export function createChassisService(deps) {
  const st = { book: null, loaded: false, running: null, last: null, err: '' };
  async function ensure() {
    if (st.loaded) return st.book;
    st.book = (await deps.load()) || { header: [], days: {} };   // v3.125.1063 — a failed read is an error (tried again later), never an empty book
    st.loaded = true; return st.book;
  }
  async function mailList() {
    const out = []; let start = 0;
    for (let page = 0; page < 3; page++) {
      const r = await deps.call('complaints', { query: `${CHASSIS_SUBJECT_Q} newer_than:9d`, start, max: 50 });
      const th = (r && r.threads) || [];
      for (const t of th) {
        for (const m of t.messages || []) {
          const per = subjectPeriod(t.subject);
          const link = findLink(`${m.plain || ''} ${m.html || ''}`);
          out.push({ subject: t.subject, period: per, link, at: Number(m.date) || 0, id: m.id });
        }
      }
      if (!(r && r.more)) break; start += 50;
    }
    return out;
  }
  async function writeSheet(cfg, table, prevRows) {
    if (!cfg.sheetId) return { written: false, why: 'no sheet' };
    const tab = cfg.tab || 'Data';
    const all = [table.header, ...table.rows];
    const total = Math.max(all.length, (prevRows || 0) + 1);
    const BATCH = 10000;
    const cellText = (v) => { const t = v == null ? '' : `${v}`; return /^\d{11,}$|^0\d+$/.test(t) ? `'${t}` : t; };   // long IDs / leading zeros stay text
    for (let c = 0; c < table.header.length; c++) {
      const writes = [];
      for (let r = 0; r < total; r++) { writes.push({ row: r + 1, value: all[r] ? cellText(all[r][c]) : '' }); }
      for (let i = 0; i < writes.length; i += BATCH) await deps.call('writecells', { spreadsheetId: cfg.sheetId, tab, column: colLetter(c), writes: writes.slice(i, i + BATCH) }, { timeoutMs: 150e3, attempts: WRITE_ATTEMPTS });
    }
    return { written: true, rows: table.rows.length, cols: table.header.length };
  }
  async function run(cfg, opts = {}) {
    if (st.running) return st.running;
    st.running = (async () => {
      const now = Date.now(), today = istToday(now), cut = cutoffDay(today);
      const saved = await ensure();
      let inSheet = null; try { inSheet = deps.readSheet ? sheetDays(await deps.readSheet(cfg)) : null; } catch { inSheet = null; }
      const { book, back } = takeFromSheet(saved, inSheet, today);
      const mails = await mailList();
      const byDay = new Map();
      for (const m of mails) {
        if (!m.period || m.period.from !== m.period.to || m.period.from < cut) continue;   // range reports (whole month) skip
        const prev = byDay.get(m.period.from);
        if (!prev || m.at > prev.at) byDay.set(m.period.from, m);
      }
      const reports = [], skipped = [], failed = [];
      for (const [day, m] of [...byDay.entries()].sort()) {
        const have = book.days && book.days[day];
        if (have && !opts.force && (have.mailAt || 0) >= m.at) { skipped.push(day); continue; }
        if (!m.link) { failed.push({ day, why: 'no link in mail' }); continue; }
        const exp = linkExpiry(m.link);
        if (exp && exp < now) { failed.push({ day, why: 'link expired' }); continue; }
        try {
          const text = await deps.fetchText(m.link);
          if (/<Error>|AccessDenied|Request has expired/i.test(text.slice(0, 400))) { failed.push({ day, why: 'link expired / denied' }); continue; }
          const shaped = shapeReport(parseCsv(text), day);
          const file = (/\/([^/?]+\.csv)/i.exec(m.link) || [])[1] || '';
          reports.push({ day, header: shaped.header, rows: shaped.rows, mailAt: m.at, file });
        } catch (err) { failed.push({ day, why: String((err && err.message) || err).slice(0, 120) }); }
      }
      const rowsIn = (days) => Object.values(days || {}).reduce((n, d) => n + d.rows.length, 0);
      const prevRows = Math.max(flatTable(book).rows.length, inSheet ? rowsIn(inSheet.days) : 0);
      const before = Object.keys(book.days || {}).length;
      const next = mergeBook(book, reports, today);
      const dropped = before + reports.filter((r) => !(book.days || {})[r.day]).length - Object.keys(next.days).length;
      const changed = reports.length > 0 || dropped > 0 || back.length > 0;
      const differs = !!inSheet && (Object.keys(inSheet.days).length !== Object.keys(next.days).length || Object.keys(next.days).some((d) => !inSheet.days[d] || inSheet.days[d].rows.length !== next.days[d].rows.length));
      let sheet = { written: false };
      if (changed) {
        st.book = next;
        st.unsaved = (await deps.save(next, { at: now, days: Object.keys(next.days).length })) === false;
        const table = flatTable(next);
        try { sheet = await writeSheet(cfg, table, prevRows); } catch (err) { sheet = { written: false, error: String((err && err.message) || err).slice(0, 200) }; }
      } else if (opts.mirror || differs) {
        try { sheet = await writeSheet(cfg, flatTable(book), prevRows); } catch (err) { sheet = { written: false, error: String((err && err.message) || err).slice(0, 200) }; }
      }
      if (!changed && st.unsaved) st.unsaved = (await deps.save(st.book, { at: now, days: Object.keys(st.book.days).length })) === false;
      st.last = { at: now, back, mails: mails.length, imported: reports.map((r) => ({ day: r.day, rows: r.rows.length })), skipped, failed, dropped, sheet, days: Object.keys(st.book.days || {}).length };
      return st.last;
    })().catch((err) => { st.err = String((err && err.message) || err); st.last = { at: Date.now(), error: st.err }; return st.last; })
      .finally(() => { st.running = null; });
    return st.running;
  }
  return {
    run,
    async view() { let book; try { book = await ensure(); } catch { return { header: [], rows: [], days: [], last: st.last, loading: true }; } const t = flatTable(book); return { header: t.header, rows: t.rows, days: Object.keys(book.days || {}).sort(), last: st.last }; },
    status: () => ({ last: st.last, running: !!st.running, loaded: st.loaded }),
    book: async () => { try { return await ensure(); } catch { return null; } }   // v3.125.1114 — the Mac keeps older days in its archive
  };
}
