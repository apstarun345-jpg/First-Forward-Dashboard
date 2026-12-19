// 🏷️ Tag In Hand → Google Sheet (v3.125.946)
//
// Chassis sheet (same spreadsheet) me 3 tabs:
//   • "Tag In Hand"  — current month ki har TIH mail ki rows (file ke headers ke hisaab se) · server likhta hai
//   • "TIH Send"     — wahi rows + FORMULAS: TL ID / TL Name (Agent Master = IMPORTRANGE Sheet4), Send To (TL name me "APS" → Agent, warna TL),
//                      Recipient, Email (agent: Sheet4 "Email id" · TL: TL_Email_Pivot) · ☐ Send checkbox · Status (server likhta hai)
//   • "Agent Master" — IMPORTRANGE helper (Sheet4 A:E, Sheet4 I, TL_Email_Pivot D:E)
// Send: "TIH Send" me row ka ☐ Send tick karo, ya R1 "Send all pending" tick → server (5 min me) har TL / agent ko EK mail + PDF bhejta hai,
// phir Status me "Sent ✓ date → email" likhta hai aur tick hata deta hai.
// Pure parts exported for tests.

export const DATA_TAB = 'Tag In Hand';
export const SEND_TAB = 'TIH Send';
export const MASTER_TAB = 'Agent Master';
export const DATA_HEAD = ['Report Date', 'VRN', 'Tag ID', 'Reason', 'Issue Date', 'Agent ID', 'Agent Name', 'Distributor ID', 'Distributor Name', 'Channel', 'Mail Day', 'Row Key'];
export const SEND_HEAD = ['Report Date', 'Channel', 'Tag ID', 'VRN', 'Reason', 'Agent ID', 'Agent Name', 'TL ID', 'TL Name', 'Send To', 'Recipient', 'Email', 'Send', 'Status', 'Row Key', 'TL ID (site)', 'TL Name (site)'];
const pad = (n) => String(n).padStart(2, '0');
const dmy = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(String(iso || '')) ? `${iso.slice(8, 10)}-${iso.slice(5, 7)}-${iso.slice(0, 4)}` : String(iso || ''));
export const istStamp = (ms = Date.now()) => { const d = new Date(ms + 5.5 * 3600e3); return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
const txt = (v) => { const t = v == null ? '' : String(v); return /^\d{11,}$|^0\d+$/.test(t) ? `'${t}` : t; };

/** view rows (tihSvc.view) → current-month rows, newest day first */
export function monthRows(rows, month) {
  return (rows || []).filter((r) => String(r.day || '').startsWith(month)).sort((a, b) => String(b.day).localeCompare(String(a.day)) || String(a.agentName || '').localeCompare(String(b.agentName || '')) || String(a.tagId).localeCompare(String(b.tagId)));
}
const ag = (r) => (r.ch === 'gv' ? ['', ''] : [r.agentId, r.agentName]);   // GV: bank file has no agent — keep blank, no lookup
export function dataTable(rows) {
  return [DATA_HEAD, ...rows.map((r) => [dmy(r.day), r.vrn, r.tagId, r.reason, dmy(r.issueDate), ...ag(r), r.distId || '', r.distName || '', r.ch === 'gv' ? 'GV' : 'FF', dmy(r.day), r.k])];
}
/** formula cells for sheet row n (1-based, data rows start at 2) */
export function sendFormulas(n) {
  const M = `'${MASTER_TAB}'`;
  const tlId = `=IF($F${n}="","",IFERROR(INDEX(${M}!$D:$D,MATCH($F${n},${M}!$A:$A,0)),IFERROR(INDEX(${M}!$D:$D,MATCH($F${n},${M}!$B:$B,0)),$P${n})))`;
  const tlName = `=IF($F${n}="","",IFERROR(INDEX(${M}!$E:$E,MATCH($F${n},${M}!$A:$A,0)),IFERROR(INDEX(${M}!$E:$E,MATCH($F${n},${M}!$B:$B,0)),$Q${n})))`;
  const sendTo = `=IF($C${n}="","",IF($F${n}="","GV",IF($I${n}="","",IF(ISNUMBER(SEARCH("APS",$I${n})),"Agent","TL"))))`;
  const recip = `=IF($J${n}="","",IF($J${n}="GV","GV (blank agent)",IF($J${n}="Agent",$G${n},$I${n})))`;
  const email = `=IF($J${n}="","",IF($J${n}="GV",$G$1,IF($J${n}="Agent",IFERROR(INDEX(${M}!$F:$F,MATCH($F${n},${M}!$A:$A,0)),IFERROR(INDEX(${M}!$F:$F,MATCH($F${n},${M}!$B:$B,0)),"")),IFERROR(INDEX(${M}!$G:$G,MATCH($H${n},${M}!$H:$H,0)),""))))`;
  return { tlId, tlName, sendTo, recip, email };
}
export const CTRL = { allCol: 1, tickCol: 3, gvMailCol: 6, lastCol: 9 };   // B1 ☐ send all pending · D1 ☐ send ticked · G1 GV email · J1 last run
export function controlRow(gvMail, last) {
  const r = new Array(SEND_HEAD.length).fill('');
  r[0] = '📤 Send all pending →'; r[1] = false; r[2] = 'Send ticked rows →'; r[3] = false; r[4] = '';
  r[5] = 'GV (blank agent) email →'; r[6] = gvMail || ''; r[8] = 'Last run'; r[9] = last || '';
  return r;
}
export function sendTable(rows, keep, ctrl) {
  const out = [controlRow(ctrl && ctrl.gvMail, ctrl && ctrl.last), SEND_HEAD];
  rows.forEach((r, i) => {
    const n = i + 3, f = sendFormulas(n), k = keep.get(r.k) || {};
    const status = r.sentAt ? `Sent ✓ ${istStamp(r.sentAt)} → ${r.sentTo || ''}` : (k.status || '');
    const [aid, an] = ag(r);
    out.push([dmy(r.day), r.ch === 'gv' ? 'GV' : 'FF', r.tagId, r.vrn, r.reason, aid, an, f.tlId, f.tlName, f.sendTo, f.recip, f.email, r.sentAt ? false : !!k.send, status, r.k, '', '']);
  });
  return out;
}
/** "TIH Send" read back (values) → [{k, sendTo, recip, email, send, status, ...}] */
export function readSend(values) {
  const v0 = Array.isArray(values) ? values : [];
  const hi = Math.max(0, v0.findIndex((r) => Array.isArray(r) && r.some((x) => String(x || '').trim() === 'Row Key')));
  const v = v0.slice(hi);
  const h = (v[0] || []).map((x) => String(x || '').trim());
  const ix = (name) => h.indexOf(name);
  const c = { day: ix('Report Date'), ch: ix('Channel'), tag: ix('Tag ID'), vrn: ix('VRN'), reason: ix('Reason'), aid: ix('Agent ID'), an: ix('Agent Name'), tlId: ix('TL ID'), tlName: ix('TL Name'), to: ix('Send To'), rc: ix('Recipient'), em: ix('Email'), send: ix('Send'), st: ix('Status'), k: ix('Row Key') };
  if (c.k < 0) return [];
  const g = (r, i) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '');
  return v.slice(1).map((r, i) => ({ row: i + 2 + hi, k: g(r, c.k), day: g(r, c.day), ch: g(r, c.ch), tagId: g(r, c.tag), vrn: g(r, c.vrn), reason: g(r, c.reason), agentId: g(r, c.aid), agentName: g(r, c.an), tlId: g(r, c.tlId), tlName: g(r, c.tlName),
    sendTo: g(r, c.to), recip: g(r, c.rc), email: g(r, c.em), send: /^(true|yes|1|✓)$/i.test(g(r, c.send)), status: g(r, c.st) })).filter((x) => x.k);
}
/** picked rows → mail groups: Send To "Agent" → per agent ID; "TL" → per TL (ID or name), all its agents together */
export function groupForSend(rows) {
  const m = new Map(), skipped = [];
  for (const r of rows) {
    if (!r.sendTo) { skipped.push({ k: r.k, why: 'TL not found' }); continue; }
    const key = r.sendTo === 'GV' ? 'G:GV' : r.sendTo === 'Agent' ? `A:${r.agentId || r.agentName}` : `T:${(r.tlId || r.tlName).toUpperCase()}`;
    let g = m.get(key);
    if (!g) m.set(key, g = { key, kind: r.sendTo === 'GV' ? 'gv' : r.sendTo === 'Agent' ? 'agent' : 'tl', name: r.sendTo === 'GV' ? 'GV' : (r.recip || (r.sendTo === 'Agent' ? r.agentName : r.tlName)), email: r.email, rows: [] });
    if (!g.email && r.email) g.email = r.email;
    g.rows.push(r);
  }
  return { groups: [...m.values()], skipped };
}

// ------------------------------------------------------------------ tiny PDF (A4 landscape table)
const pdfEsc = (s) => String(s == null ? '' : s).replace(/[^\x20-\x7E]/g, '?').replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const W_HELV = 0.52;   // average Helvetica glyph width (em)
const fit = (s, width, size) => { const t = String(s == null ? '' : s); const max = Math.max(1, Math.floor(width / (size * W_HELV))); return t.length > max ? `${t.slice(0, max - 1)}.` : t; };
/** { title, sub, cols:[{h, w}], rows:[[...]] } → Buffer (PDF 1.4, Helvetica, multi-page) */
export function tablePdf({ title, sub, cols, rows, foot }) {
  const PW = 842, PH = 595, M = 30, RH = 17, HH = 20;
  const totalW = cols.reduce((t, c) => t + c.w, 0), scale = (PW - 2 * M) / totalW;
  const cw = cols.map((c) => c.w * scale);
  const pages = [];
  let i = 0, pageNo = 0;
  const perFirst = Math.floor((PH - M - 70 - HH - 30) / RH), perNext = Math.floor((PH - M - 30 - HH - 30) / RH);
  do {
    const first = pageNo === 0, per = first ? perFirst : perNext;
    const chunk = rows.slice(i, i + per); i += per; pageNo++;
    const ops = [];
    let y = PH - M;
    if (first) {
      ops.push('0.043 0.122 0.302 rg', `${M} ${y - 34} ${PW - 2 * M} 34 re f`, 'BT 1 1 1 rg /F2 15 Tf', `${M + 10} ${y - 22} Td (${pdfEsc(title)}) Tj ET`);
      y -= 48;
      ops.push('BT 0.2 0.25 0.33 rg /F1 10 Tf', `${M} ${y} Td (${pdfEsc(sub)}) Tj ET`);
      y -= 16;
    } else { ops.push('BT 0.2 0.25 0.33 rg /F1 9 Tf', `${M} ${y - 10} Td (${pdfEsc(title)} - continued) Tj ET`); y -= 22; }
    // header
    ops.push('0.945 0.961 0.976 rg', `${M} ${y - HH} ${PW - 2 * M} ${HH} re f`);
    let x = M;
    cols.forEach((c, j) => { ops.push('BT 0.29 0.35 0.45 rg /F2 9 Tf', `${x + 4} ${y - 13.5} Td (${pdfEsc(fit(c.h, cw[j] - 8, 9))}) Tj ET`); x += cw[j]; });
    y -= HH;
    chunk.forEach((r, ri) => {
      if (ri % 2 === 1) ops.push('0.973 0.98 0.988 rg', `${M} ${y - RH} ${PW - 2 * M} ${RH} re f`);
      x = M;
      r.forEach((v, j) => { ops.push('BT 0.06 0.09 0.16 rg /F1 8.5 Tf', `${x + 4} ${y - 12} Td (${pdfEsc(fit(v, cw[j] - 8, 8.5))}) Tj ET`); x += cw[j]; });
      ops.push('0.886 0.91 0.941 RG 0.5 w', `${M} ${y - RH} m ${PW - M} ${y - RH} l S`);
      y -= RH;
    });
    ops.push('BT 0.39 0.45 0.55 rg /F1 8 Tf', `${M} ${M - 12} Td (${pdfEsc(foot || '')}) Tj ET`);
    pages.push(ops.join('\n'));
  } while (i < rows.length);
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  add('<< /Type /Catalog /Pages 2 0 R >>');
  add('PAGES');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = [];
  pages.forEach((content, pi) => {
    const withNo = `${content}\nBT 0.39 0.45 0.55 rg /F1 8 Tf ${PW - M - 50} ${M - 12} Td (Page ${pi + 1} / ${pages.length}) Tj ET`;
    const c = add(`<< /Length ${Buffer.byteLength(withNo, 'latin1')} >>\nstream\n${withNo}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${c} 0 R >>`));
  });
  objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
  let out = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, k) => { offs.push(Buffer.byteLength(out, 'latin1')); out += `${k + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(out, 'latin1');
}
export function groupPdf(g) {
  const days = [...new Set(g.rows.map((r) => r.day))].filter(Boolean);
  const agents = new Set(g.rows.map((r) => r.agentId || r.agentName)).size;
  const rows = g.rows.slice().sort((a, b) => String(a.agentName).localeCompare(String(b.agentName)) || String(a.day).localeCompare(String(b.day)))
    .map((r, i) => [i + 1, r.day, r.agentId, r.agentName, r.tagId, r.vrn, r.reason, r.ch]);
  return tablePdf({
    title: `Tag In Hand Report - ${g.kind === 'agent' ? `Agent ${g.name}` : g.kind === 'gv' ? 'GV (blank agent)' : `TL ${g.name}`}`,
    sub: `${g.rows.length} tags - ${agents} agent${agents === 1 ? '' : 's'} - report dates: ${days.join(', ')}`,
    cols: [{ h: '#', w: 24 }, { h: 'Report Date', w: 70 }, { h: 'Agent ID', w: 118 }, { h: 'Agent Name', w: 140 }, { h: 'Tag ID', w: 150 }, { h: 'VRN', w: 82 }, { h: 'Reason', w: 170 }, { h: 'Ch', w: 28 }],
    rows, foot: `Apna Payment - generated ${istStamp()} IST`
  });
}

/**
 * deps: { call(action, body, opts), view() → tihSvc.view(), send({to, subject, text, html, attachments}), markSent(keys, to, by), buildMail({kind,name,days,rows,cfg}), cfg(), log }
 */
export function createTihSheetService(deps) {
  const st = { hash: '', busy: null, last: null, len: 0 };
  const W = (tab, column, writes) => deps.call('writecells', { spreadsheetId: deps.sheetId(), tab, column, writes }, { timeoutMs: 150e3, attempts: 3 });
  const L = (n) => { let s = ''; for (let x = n + 1; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s; return s; };
  async function writeTable(tab, table, prevLen) {
    const total = Math.max(table.length, prevLen || 0);
    const cols = table[0].length;
    for (let c = 0; c < cols; c++) {
      const writes = [];
      for (let r = 0; r < total; r++) { const v = table[r] ? table[r][c] : ''; writes.push({ row: r + 1, value: typeof v === 'boolean' ? v : (typeof v === 'string' && v.startsWith('=') ? v : txt(v)) }); }
      for (let i = 0; i < writes.length; i += 5000) await W(tab, L(c), writes.slice(i, i + 5000));
    }
  }
  async function readTab(tab) {
    try { const r = await deps.call('readtab', { spreadsheetId: deps.sheetId(), tab }, { timeoutMs: 90e3, attempts: 2 }); return (r && (r.values || r.rows)) || []; } catch { return []; }
  }
  async function sendGroups(picked, { test = '', by = 'sheet' } = {}) {
    const { groups, skipped } = groupForSend(picked);
    const results = [];
    for (const g of groups) {
      const to = test || g.email;
      if (!to) { results.push({ g, ok: false, why: 'No email' }); continue; }
      try {
        const days = [...new Set(g.rows.map((r) => r.day))].sort();
        const m = deps.buildMail({ kind: g.kind, name: g.name, days: days.map((d) => (/^\d{2}-\d{2}-\d{4}$/.test(d) ? `${d.slice(6)}-${d.slice(3, 5)}-${d.slice(0, 2)}` : d)), rows: g.rows.map((r) => ({ ...r, day: /^\d{2}-\d{2}-\d{4}$/.test(r.day) ? `${r.day.slice(6)}-${r.day.slice(3, 5)}-${r.day.slice(0, 2)}` : r.day })), cfg: deps.cfg() });
        const pdf = groupPdf(g);
        const who = String(g.name || g.kind).replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40);
        await deps.send({ to, subject: `${test ? '[TEST] ' : ''}${m.subject}`, text: m.text, html: m.html, attachments: [{ name: `TagInHand_${g.kind}_${who}.pdf`, type: 'application/pdf', content: pdf }] });
        if (!test) await deps.markSent(g.rows.map((r) => r.k), to, by);
        results.push({ g, ok: true, to });
      } catch (err) { results.push({ g, ok: false, why: String((err && err.message) || err).slice(0, 120) }); }
    }
    return { results, skipped };
  }
  /** one pass: read TIH Send (ticks) → send ticked / all pending → rewrite both tabs from server data */
  async function run({ force = false, test = '', testLimit = 1, sendAll = false } = {}) {
    if (st.busy) return st.busy;
    st.busy = (async () => {
      const month = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7);
      const values = await readTab(SEND_TAB);
      const sheetRows = readSend(values);
      const c0 = values[0] || [];
      const ctrl = String(c0[0] || '');
      const isT = (v) => /^true$/i.test(String(v || ''));
      const allFlag = sendAll || isT(c0[CTRL.allCol]);
      const tickFlag = isT(c0[CTRL.tickCol]);
      const gvMail = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(c0[CTRL.gvMailCol] || '').trim()) ? String(c0[CTRL.gvMailCol]).trim() : String(c0[CTRL.gvMailCol] || '').trim();
      let sendRes = null;
      if (test) {
        const pick = sheetRows.filter((r) => r.sendTo && r.sendTo === 'TL');
        const first = pick.length ? groupForSend(pick).groups.slice(0, testLimit).flatMap((g) => g.rows) : sheetRows.slice(0, 5);
        sendRes = await sendGroups(first, { test });
      } else {
        const picked = (allFlag || tickFlag) ? sheetRows.filter((r) => !/^sent/i.test(r.status) && (allFlag || r.send)) : [];
        if (picked.length) sendRes = await sendGroups(picked, { by: 'sheet' });
      }
      const v = await deps.view();
      const rows = monthRows(v.rows, month);
      const keep = new Map(sheetRows.map((r) => [r.k, { send: r.send, status: r.status }]));
      if (sendRes) for (const x of sendRes.results) for (const r of x.g.rows) keep.set(r.k, { send: false, status: x.ok ? (test ? `TEST ✓ ${istStamp()} → ${x.to}` : '') : `Not sent: ${x.why}` });
      const lastTxt = sendRes ? `${istStamp()} · ${sendRes.results.filter((x) => x.ok).length} sent${sendRes.results.some((x) => !x.ok) ? ` · ${sendRes.results.filter((x) => !x.ok).length} failed` : ''}${test ? ' (test)' : ''}` : String(c0[CTRL.lastCol] || '');
      const dTab = dataTable(rows), sTab = sendTable(rows, keep, { gvMail, last: lastTxt });
      const hash = JSON.stringify([dTab, sTab.slice(1).map((r) => r.slice(12, 15)), gvMail]);
      const changed = force || hash !== st.hash || !!sendRes || allFlag || tickFlag || ctrl !== '📤 Send all pending →';
      if (changed) {
        const prev = Math.max(values.length, st.len || 0);
        await writeTable(DATA_TAB, dTab, prev);
        await writeTable(SEND_TAB, sTab, prev);
        st.len = Math.max(dTab.length, sTab.length);
        st.hash = hash;
      }
      st.last = { at: Date.now(), month, rows: rows.length, wrote: changed, sent: sendRes ? sendRes.results.map((x) => ({ name: x.g.name, kind: x.g.kind, n: x.g.rows.length, ok: x.ok, to: x.to || '', why: x.why || '' })) : [], skipped: sendRes ? sendRes.skipped.length : 0 };
      return st.last;
    })().catch((err) => { st.last = { at: Date.now(), error: String((err && err.message) || err).slice(0, 200) }; return st.last; }).finally(() => { st.busy = null; });
    return st.busy;
  }
  return { run, status: () => st.last };
}
