/* 🛰️ NPCI Status (v3.125.284 · v3.125.303: chalta run bhi history me + auto-resume, tez rate gate) — Cross Channel (Delhivery Tracking ki jagah).
   Tag ID / VRN / Chassis — ek ya hazaaron (paste ya CSV upload) → ApnaPayment verifyNpciStatus (server se).
   Result: table + summary (input type · VRN updated / not updated · NPCI status) · CSV / Excel / PDF. */
window.FF = window.FF || {};
FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc;
  const COLS = ['BANKID', 'BANKNAME', 'REGNUMBER', 'custId', 'cch', 'commVeh', 'activationDt', 'closeDt', 'ENTITYID', 'tagDetails_cardStage', 'tagDetails_npci_ExcCode', 'npci_ExcCode'];
  const MAX = 5000;   // server job chalata hai, browser 1.5s me naye rows leta hai
  const st = { rows: [], busy: false, stop: false, allTags: false, filter: '', total: 0, job: null, runs: [], runId: '', label: '', runsState: 'idle', runsErr: '', runsStale: false };
  const isRetry = (r) => !r.ok && (r.retry || /busy|429|HTML|time out|fetch|fail$/i.test(r.msg || ''));
  const FAIL_LAB = (r) => (isRetry(r) ? 'Check failed — retry' : 'Not found (not in NPCI)');

  /** Text / CSV → unique inputs (har cell; header jaise "tag id" chhod do). */
  function splitInputs(t) {
    const out = [], seen = new Set();
    String(t || '').split(/[\r\n,;\t|]+/).forEach((cell) => {
      String(cell).trim().split(/\s+/).forEach((x) => {
        const v = x.replace(/^["']|["']$/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (v.length < 4 || v.length > 30 || /^(TAGID|TAG|VRN|CHASSIS|CHASSISNO|VEHICLE|VEHICLENO|REGNUMBER|SNO|SR|NO)$/.test(v)) return;
        if (!seen.has(v)) { seen.add(v); out.push(v); }
      });
    });
    return out;
  }
  const kindOf = (v) => (/^\d{8,}$/.test(v) ? 'Barcode' : /^[0-9A-F]{19,24}$/.test(v) ? 'Tag ID' : (/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(v) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(v) || v.length <= 10) ? 'VRN' : 'Chassis');
  /** VRN par kai records (purane Replaced/Closed bhi) — "primary" = Active, warna jo closed/replaced nahi, warna pehla. */
  function primaryOf(recs) {
    if (!recs || !recs.length) return null;
    return recs.find((d) => d.TAGSTATUS === 'A' || /^active$/i.test(d.npci_ExcCode)) || recs.find((d) => !/closed|replaced|blacklist|hotlist/i.test(`${d.npci_ExcCode} ${d.tagDetails_npci_ExcCode} ${d.tagDetails_cardStage}`)) || recs[0];
  }
  /** Chassis / Tag ID diya tha → result REGNUMBER 1-10 akshar = VRN update ho chuka; remaining not updated. */
  const vrnUpdated = (reg) => { const r = String(reg || '').replace(/[^A-Z0-9]/gi, ''); return r.length >= 1 && r.length <= 10; };
  const statusKey = (rec) => (rec ? (rec.npci_ExcCode || rec.tagDetails_npci_ExcCode || rec.tagDetails_cardStage || (rec.TAGSTATUS === 'A' ? 'Active' : '') || 'Blank (NPCI gave no status)') : 'Not found');
  const tone = (s) => (/^active$/i.test(s) ? 'green' : /low balance/i.test(s) ? 'amber' : /black|hot/i.test(s) ? 'red' : /closed|replaced|dispos|surrender/i.test(s) ? 'gray' : /not found|fail|unregister/i.test(s) ? 'red' : 'violet');

  /** Flat rows (table / exports). allTags=false → har input ki ek (primary) row. */
  function flatRows(all, src) {
    const out = [];
    (src || st.rows).forEach((r, i) => {
      const prim = primaryOf(r.records);
      const recs = all ? r.records : (prim ? [prim] : []);
      const updCell = r.kind === 'VRN' ? '—' : (prim ? (vrnUpdated(prim.REGNUMBER) ? 'Updated' : 'Not updated') : '—');
      if (!recs.length) out.push({ n: i + 1, input: r.input, kind: r.kind, primary: true, TAGID: '', ...Object.fromEntries(COLS.map((c) => [c, ''])), npci_ExcCode: isRetry(r) ? `Check fail — ${r.msg || ''}` : `Not found — ${r.msg || ''}`, failLab: FAIL_LAB(r), vrnUpd: updCell, failed: true });
      else recs.forEach((d) => out.push({ n: i + 1, input: r.input, kind: r.kind, primary: d === prim, ...d, BANKNAME: FF.npciBank ? FF.npciBank(d.BANKID) : '', vrnUpd: updCell }));
    });
    return out;
  }
  function summary(src, total) {
    const list = src || st.rows;
    const s = { total: Math.max(src ? (total || 0) : st.total, list.length), checked: list.length, kind: { 'Tag ID': 0, Barcode: 0, VRN: 0, Chassis: 0 }, found: 0, failed: 0, notFound: 0, retry: 0, upd: 0, notUpd: 0, updBase: 0, status: {}, multi: 0, active: 0 };
    list.forEach((r) => {
      s.kind[r.kind] = (s.kind[r.kind] || 0) + 1;
      const prim = primaryOf(r.records);
      if (prim) s.found++; else { s.failed++; if (isRetry(r)) s.retry++; else s.notFound++; }
      if (prim && /^active$/i.test(statusKey(prim))) s.active++;
      if (r.records.length > 1) s.multi++;
      if (r.kind !== 'VRN' && prim) { s.updBase++; if (vrnUpdated(prim.REGNUMBER)) s.upd++; else s.notUpd++; }
      const k = prim ? statusKey(prim) : FAIL_LAB(r);
      s.status[k] = (s.status[k] || 0) + 1;
    });
    return s;
  }

  function css() {
    if (document.getElementById('np-css')) return;
    const el = document.createElement('style'); el.id = 'np-css';
    el.textContent = `.np-hero{display:flex;gap:14px;align-items:center;padding:18px 20px;border-radius:18px;background:linear-gradient(135deg,#0f172a,#1e40af 55%,#0ea5e9);color:#fff;margin-bottom:14px}
.np-hero h2{margin:0;font-size:22px;color:#fff!important}.np-hero p{margin:4px 0 0;opacity:.92;font-size:13px;color:#dbeafe!important}.np-ico{font-size:34px}
.np-in{display:grid;grid-template-columns:2fr 1fr;gap:12px}@media(max-width:820px){.np-in{grid-template-columns:1fr}}
.np-in textarea{width:100%;min-height:150px;font-family:ui-monospace,Menlo,monospace;font-size:13px}
.np-up{border:2px dashed var(--line,#cbd5e1);border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:8px;align-items:flex-start;justify-content:center}
.np-acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:10px}
.np-prog{height:6px;border-radius:99px;background:rgba(37,99,235,.15);overflow:hidden;margin-top:10px}.np-prog i{display:block;height:100%;background:linear-gradient(90deg,#2563eb,#0ea5e9);transition:width .3s}
.np-sum{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:12px 0}
.np-k{border-radius:14px;padding:12px 14px;color:#fff;cursor:pointer;border:0;text-align:left;font-family:inherit}.np-k b{display:block;font-size:24px;margin-top:2px}.np-k small{opacity:.9}
.np-k.on{outline:3px solid #facc15;outline-offset:2px}
.np-k.c1{background:linear-gradient(135deg,#1e40af,#2563eb)}.np-k.c2{background:linear-gradient(135deg,#0369a1,#0ea5e9)}.np-k.c3{background:linear-gradient(135deg,#7c2d12,#ea580c)}.np-k.c4{background:linear-gradient(135deg,#065f46,#10b981)}.np-k.c5{background:linear-gradient(135deg,#9f1225,#e11d48)}.np-k.c6{background:linear-gradient(135deg,#334155,#64748b)}
.np-chips{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 12px}.np-chip{border:0;border-radius:99px;padding:6px 12px;font-weight:700;cursor:pointer;font-family:inherit}
.np-chip.green{background:#dcfce7;color:#166534}.np-chip.amber{background:#fef3c7;color:#92400e}.np-chip.red{background:#fee2e2;color:#991b1b}.np-chip.gray{background:#e2e8f0;color:#334155}.np-chip.violet{background:#e0f2fe;color:#1e3a8a}.np-chip.on{outline:2px solid #1e40af}
.np-scroll{overflow:auto;max-height:65vh;border:1px solid var(--line,#e2e8f0);border-radius:12px}
.np-tbl{border-collapse:collapse;width:100%;font-size:12.5px;white-space:nowrap}.np-tbl th{position:sticky;top:0;background:#1e293b;color:#fff;padding:8px;text-align:left;z-index:1}.np-tbl td{padding:6px 8px;border-bottom:1px solid var(--line,#eef2f7)}
.np-tbl tr.old td{opacity:.6}.np-tbl tr.bad td{background:rgba(239,68,68,.07)}
.np-pill{display:inline-block;border-radius:99px;padding:2px 9px;font-weight:700;font-size:11.5px}.np-pill.green{background:#dcfce7;color:#166534}.np-pill.amber{background:#fef3c7;color:#92400e}.np-pill.red{background:#fee2e2;color:#991b1b}.np-pill.gray{background:#e2e8f0;color:#334155}.np-pill.violet{background:#e0f2fe;color:#1e3a8a}
.np-upd{color:#15803d;font-weight:800}.np-nupd{color:#b91c1c;font-weight:800}.np-err{color:#b91c1c}`;
    document.head.appendChild(el);
  }

  function resultHtml() {
    if (!st.rows.length) return '<p class="dim small">Enter Tag ID / VRN / Chassis above and press <b>Check</b> (or upload a CSV). Up to ' + MAX + ' at a time.</p>';
    const s = summary();
    const k = (cls, key, lab, val, sub) => `<button type="button" class="np-k ${cls}${st.filter === key ? ' on' : ''}" data-np-f="${esc(key)}">${esc(lab)}<b>${U.fmt(val)}</b>${sub ? `<small>${sub}</small>` : ''}</button>`;
    const pctOf = (a, b) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '—');
    const cards = `<div class="np-sum">
      ${k('c1', '', 'Total input', s.total, `${st.busy ? `⏳ ${U.fmt(s.checked)} check hue · ${U.fmt(s.total - s.checked)} remaining · ` : ''}Tag ID ${s.kind['Tag ID']}${s.kind.Barcode ? ` · Barcode ${s.kind.Barcode}` : ''} · VRN ${s.kind.VRN} · Chassis ${s.kind.Chassis}`)}
      ${k('c2', 'found', 'Found in NPCI', s.found, `Active ${U.fmt(s.active)}${s.multi ? ` · ${s.multi} VRN par kai tags` : ''}`)}
      ${k('c4', 'upd', 'VRN updated', s.upd, `Tag ID / Chassis me se · ${pctOf(s.upd, s.updBase)}`)}
      ${k('c3', 'notupd', 'VRN not updated', s.notUpd, `REGNUMBER 10 akshar se lamba (chassis hi) · ${pctOf(s.notUpd, s.updBase)}`)}
      ${k('c5', 'fail', 'Not found / fail', s.failed, `Not in NPCI ${U.fmt(s.notFound)}${s.retry ? ` · check fail ${U.fmt(s.retry)}` : ''}`)}</div>
      ${s.retry && !st.busy ? `<div class="np-acts" style="margin:0 0 10px"><button type="button" class="btn primary" data-np-retry>↻ ${U.fmt(s.retry)} re-check the failed ones</button><span class="dim small">The API said "busy" — will retry slowly now</span></div>` : ''}`;
    const chips = `<div class="np-chips"><b class="small" style="align-self:center">NPCI status:</b>${Object.entries(s.status).sort((a, b) => b[1] - a[1]).map(([lab, n]) => `<button type="button" class="np-chip ${tone(lab)}${st.filter === `st:${lab}` ? ' on' : ''}" data-np-f="st:${esc(lab)}">${esc(lab)} <b>${U.fmt(n)}</b></button>`).join('')}</div>`;
    const rows = filtered(flatRows(st.allTags));
    const cap = st.busy ? 300 : 3000;   // chalte waqt halka table (har 1.5s re-render), khatam hone par 3000
    const body = rows.slice(0, cap).map((r) => {
      const stx = r.npci_ExcCode || '';
      return `<tr class="${r.failed ? 'bad' : r.primary ? '' : 'old'}"><td class="dim">${r.n}</td><td><b>${esc(r.input)}</b></td><td>${esc(r.kind)}</td><td>${esc(r.TAGID || '')}</td>${COLS.map((c) => (c === 'npci_ExcCode' || c === 'tagDetails_npci_ExcCode' || c === 'tagDetails_cardStage') && r[c] ? `<td><span class="np-pill ${tone(r[c])}">${esc(r[c])}</span></td>` : `<td${r.failed && c === 'npci_ExcCode' ? ' class="np-err"' : ''}>${esc(r[c] || '')}</td>`).join('')}<td class="${r.vrnUpd === 'Updated' ? 'np-upd' : r.vrnUpd === 'Not updated' ? 'np-nupd' : 'dim'}">${esc(r.vrnUpd)}</td></tr>`;
    }).join('');
    return `${cards}${chips}
      <div class="np-acts" style="margin:0 0 8px">${s.multi ? `<label class="small" title="Gaadi number (VRN) daalne par NPCI us gaadi par ab tak lage SAARE tags bhejta hai — purane Replaced/Closed bhi. Default me sirf abhi wala (Active) tag is shown."><input type="checkbox" data-np-all${st.allTags ? ' checked' : ''}> Also show the older tags of the vehicle with this VRN (${s.multi} More than 1 tag found on the VRN)</label>` : ''}
        <span style="margin-left:auto;display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="btn small" data-np-dl="csv">⬇ CSV</button><button type="button" class="btn small" data-np-dl="xlsx">📊 Excel</button><button type="button" class="btn small" data-np-dl="pdf">📄 PDF</button></span></div>
      <p class="dim small" style="margin:0 0 6px">${U.fmt(rows.length)} rows${st.filter ? ' (a filter is applied — press the card / chip again to remove it)' : ''}${rows.length > cap ? ` · table me pehli ${U.fmt(cap)}, poora download me` : ''}</p>
      <div class="np-scroll"><table class="np-tbl"><thead><tr><th>#</th><th>Input</th><th>Input type</th><th>TAGID</th>${COLS.map((c) => `<th>${esc(c)}</th>`).join('')}<th>VRN update</th></tr></thead><tbody>${body}</tbody></table></div>`;
  }
  function filtered(rows) {
    const f = st.filter;
    if (!f) return rows;
    if (f === 'found') return rows.filter((r) => !r.failed);
    if (f === 'fail') return rows.filter((r) => r.failed);
    if (f === 'upd') return rows.filter((r) => r.vrnUpd === 'Updated');
    if (f === 'notupd') return rows.filter((r) => r.vrnUpd === 'Not updated');
    if (f === 'retry') return rows.filter((r) => r.failed && r.failLab === 'Check failed — retry');
    if (f.startsWith('st:')) { const want = f.slice(3); return rows.filter((r) => (r.failed ? r.failLab : statusKey(r)) === want); }
    return rows;
  }

  // ---------------------------------------------------------------- exports
  const HEAD = ['Input', 'Input type', 'TAGID', ...COLS, 'VRN update'];
  const rowArr = (r) => [r.input, r.kind, r.TAGID || '', ...COLS.map((c) => r[c] || ''), r.vrnUpd];
  const fname = () => `NPCI Status - ${U.dateKey(new Date())}${st.filter ? ` - ${st.filter.replace(/^st:/, '')}` : ''}`;
  function summaryRows(src, total) {
    const s = summary(src, total);
    const pct = (a, b) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '');
    const out = [
      ['Input', 'Total input', s.total, ''], ['Input', 'Check ho gaye', s.checked, pct(s.checked, s.total)], ...(s.total > s.checked ? [['Input', 'Remaining (not checked)', s.total - s.checked, pct(s.total - s.checked, s.total)]] : []),
      ['Input', 'Tag ID input', s.kind['Tag ID'], ''], ['Input', 'Barcode input', s.kind.Barcode || 0, ''], ['Input', 'VRN input', s.kind.VRN, ''], ['Input', 'Chassis input', s.kind.Chassis, ''],
      ['Result', 'Found in NPCI', s.found, pct(s.found, s.checked)], ['Result', 'Not found in NPCI', s.notFound, pct(s.notFound, s.checked)], ...(s.retry ? [['Result', 'Check failed (retry)', s.retry, pct(s.retry, s.checked)]] : []),
      ['VRN update (Tag ID / Chassis input)', 'VRN updated (REGNUMBER 1-10 akshar)', s.upd, pct(s.upd, s.updBase)], ['VRN update (Tag ID / Chassis input)', 'VRN not updated', s.notUpd, pct(s.notUpd, s.updBase)],
      ['NPCI status', 'Active', s.active, pct(s.active, s.checked)]
    ];
    Object.entries(s.status).filter(([k]) => !/^active$/i.test(k)).sort((a, b) => b[1] - a[1]).forEach(([k, n]) => out.push(['NPCI status', k, n, pct(n, s.checked)]));
    return out;
  }
  /** src = {rows,total} → kisi saved run ka download (chalte check ke rows ko chhede bina). */
  async function download(kind, btn, src) {
    const nm = src ? `NPCI Status - ${src.name || U.dateKey(new Date())}` : fname();
    const rows = src ? flatRows(st.allTags, src.rows) : filtered(flatRows(st.allTags));
    if (!rows.length) return;
    if (kind === 'csv') { U.downloadCsv(`${nm}.csv`, HEAD, rows.map(rowArr)); return; }
    if (kind === 'xlsx') {
      if (!FF.xlsx && FF.lazy && FF.lazy.inject) { try { await FF.lazy.inject('xlsx'); } catch { /* */ } }
      if (!FF.xlsx) { U.toast && U.toast('Excel module did not load', 'err'); return; }
      FF.xlsx.download(nm, [{ name: 'Summary', header: ['Section', 'Item', 'Count', '%'], rows: src ? summaryRows(src.rows, src.total) : summaryRows() }, { name: 'NPCI Results', header: HEAD, rows: rows.map(rowArr) }]);
      return;
    }
    try {
      if (btn) btn.disabled = true;
      if (!FF.pdf && FF.lazy && FF.lazy.need) await FF.lazy.need('pdf');
      if (!FF.pdf || !FF.pdf.doc) throw new Error('The PDF module did not load');
      const s = src ? summary(src.rows, src.total) : summary();
      const doc = FF.pdf.doc({ title: 'NPCI Status', subtitle: `${U.fmt(s.total)} input · ${new Date().toLocaleString('en-IN')}`, right: 'ApnaPayment' });
      doc.kpis([{ label: 'Total input', value: U.fmt(s.total), sub: `Tag ${s.kind['Tag ID']}${s.kind.Barcode ? ` · Barcode ${s.kind.Barcode}` : ''} · VRN ${s.kind.VRN} · Chassis ${s.kind.Chassis}` }, { label: 'Found in NPCI', value: U.fmt(s.found) },
        { label: 'VRN updated', value: U.fmt(s.upd), sub: 'Tag ID / Chassis input' }, { label: 'VRN not updated', value: U.fmt(s.notUpd) }, { label: 'Not found / fail', value: U.fmt(s.failed) }], 5);
      doc.section('NPCI status summary', '');
      doc.table([{ h: 'NPCI status', w: 3 }, { h: 'Count', w: 1, align: 'right' }], Object.entries(s.status).sort((a, b) => b[1] - a[1]).map(([k2, n]) => [k2, U.fmt(n)]), { headColor: '#1e40af' });
      const MAXP = 1500;
      doc.section('Results', `${U.fmt(rows.length)} rows${rows.length > MAXP ? ` · PDF me pehli ${MAXP} (poora CSV / Excel me)` : ''}`);
      doc.table([{ h: 'Input', w: 2.1 }, { h: 'Type', w: 0.8 }, { h: 'REGNUMBER', w: 1.4 }, { h: 'cch', w: 0.5 }, { h: 'Activation', w: 1 }, { h: 'Close', w: 0.9 }, { h: 'cardStage', w: 1.3 }, { h: 'tagDetails_npci_ExcCode', w: 1.3 }, { h: 'npci_ExcCode', w: 1.3 }, { h: 'VRN', w: 0.9 }],
        rows.slice(0, MAXP).map((r) => [r.input, r.kind, r.REGNUMBER || '', r.cch || '', r.activationDt || '', r.closeDt || '', r.tagDetails_cardStage || '', r.tagDetails_npci_ExcCode || '', r.npci_ExcCode || '', r.vrnUpd]), { headColor: '#1e293b' });
      FF.pdf.download(doc.finish(), `${nm}.pdf`);
    } catch (err) { U.toast && U.toast(err.message || 'PDF was not created', 'err'); } finally { if (btn) btn.disabled = false; }
  }

  // ---------------------------------------------------------------- run
  // 🛰️ v3.125.303 — job SERVER par chalta hai; yahan sirf follow hota hai. Dusre page par jao to bhi chalta rahta hai
  //    (loop DOM ko har baar naye sire se dhoondhta hai). Chalta run bhi history me (server har 10s save karta hai);
  //    server restart ho jaaye to page/loop server se poochta hai → server bache hue items apne aap resume karta hai → yahan wapas jud jaata hai.
  const $q = (sel) => document.querySelector(`.np-page ${sel}`);
  function paintBusy() {
    const go = $q('[data-np-go]'), stopB = $q('[data-np-stop]'), prog = $q('[data-np-prog]');
    if (go) go.disabled = st.busy;
    if (stopB) { stopB.hidden = !st.busy; if (st.busy && !st.stop) { stopB.disabled = false; stopB.textContent = '⏹ Stop'; } }
    if (prog) prog.hidden = !st.busy && !st.label;
  }
  function paintLabel(n, total, done, t0, extra) {
    const s0 = summary(); const sec = (Date.now() - t0) / 1000; const rate = n && sec > 2 ? n / sec : 0;
    const left = Math.max(0, total - n); const eta = !done && rate ? Math.round(left / rate) : 0;
    st.label = `${done ? (st.stop ? '⏹ Ruk gaya' : '✅ Done') : '⏳'} ${U.fmt(st.rows.length)} / ${U.fmt(st.total || total)} check hue · ✅ ${U.fmt(s0.found)} found · ❌ ${U.fmt(s0.notFound)} not found${s0.retry ? ` · ⚠ ${U.fmt(s0.retry)} fail` : ''}${rate && !done ? ` · ⚡ ${rate >= 10 ? Math.round(rate) : rate.toFixed(1)}/s` : ''}${eta ? ` · ~${eta >= 60 ? `${Math.round(eta / 60)} min` : `${eta}s`} remaining` : ''}${extra ? ` · ${extra}` : ''}${done ? '' : ' — dusre page par jao / reload karo, chalta rahega'}`;
    const lab = $q('[data-np-plab]'), prog = $q('[data-np-prog]'); if (!lab) return;
    lab.textContent = st.label;
    const bar = prog && prog.querySelector('i'); if (bar) bar.style.width = `${Math.round((st.rows.length / Math.max(1, st.total || total)) * 100)}%`;
  }
  const repaintOut = () => { const out = $q('[data-np-out]'); if (out) out.innerHTML = resultHtml(); };
  const repaintHist = () => { const h = $q('[data-np-hist]'); if (h) h.innerHTML = histHtml(); };
  /** Server se runs. Sheet se load slow ho to server `loading` bolta hai → 2.5s me dobara (2 min tak). */
  async function refreshRuns(tries = 0) {
    if (!tries && st.runsState !== 'ok') { st.runsState = 'loading'; repaintHist(); }
    let j;
    try { j = await FF.auth.api('/api/npci/runs'); }
    catch (e) {
      if (tries < 4) { await new Promise((r) => setTimeout(r, 2500)); return refreshRuns(tries + 1); }
      st.runsState = st.runs.length ? 'ok' : 'err'; st.runsErr = (e && e.message) || 'History did not load'; repaintHist(); return null;
    }
    if (j.loading || j.error) {
      if (tries < 48) { st.runsState = st.runs.length ? 'ok' : 'loading'; repaintHist(); await new Promise((r) => setTimeout(r, 2500)); return refreshRuns(tries + 1); }
      st.runsState = st.runs.length ? 'ok' : 'err'; st.runsErr = j.error || 'History has not loaded yet'; repaintHist(); return j;
    }
    st.runs = j.runs || []; st.runsState = 'ok'; st.runsErr = ''; st.runsStale = !!j.stale; repaintHist();
    return j;
  }
  /** Chalte run ki history row ko live rakho (har ~3s) — server save to karta hi hai, ye sirf dikhane ke liye. */
  let histAt = 0;
  function liveHist(force) {
    if (!st.runId || (!force && Date.now() - histAt < 3000)) return;
    histAt = Date.now();
    const s = summary(); let h = st.runs.find((x) => x.id === st.runId);
    if (!h) { h = { id: st.runId, at: Date.now() }; st.runs.unshift(h); }
    if (!h._t0) h._t0 = Date.now() - (h.ms || 0);
    Object.assign(h, { total: s.total, checked: s.checked, left: Math.max(0, s.total - s.checked), running: st.busy, interrupted: false, stopped: false, ms: Date.now() - h._t0, sum: s });
    if (st.runsState !== 'ok') st.runsState = 'ok';
    repaintHist();
  }

  async function follow(jobId, total, o = {}) {
    const t0 = Date.now();
    st.busy = true; st.stop = !!o.stopped; st.job = jobId; if (o.runId) st.runId = o.runId;
    if (!o.keepTotal) st.total = Math.max(st.total || 0, total);
    const idx = new Map(st.rows.map((r, i) => [r.input, i]));
    const put = (r) => { const row = { ...r, records: r.records || [] }; const at = idx.get(row.input); if (at !== undefined) st.rows[at] = row; else { idx.set(row.input, st.rows.length); st.rows.push(row); } };
    paintBusy(); paintLabel(0, total, false, t0);
    let got = 0, err = '', lost = false;
    try {
      let fails = 0;
      for (;;) {
        await new Promise((r) => setTimeout(r, got ? 800 : 400));
        let d;
        try { d = await FF.auth.api(`/api/npci/job/${jobId}?from=${got}`); fails = 0; }
        catch (e) { if (e && e.status === 404) { lost = true; break; } if (++fails > 12) throw e; continue; }
        (d.rows || []).forEach(put); got += (d.rows || []).length;
        paintLabel(got, total, false, t0, d.rate ? `API ${d.rate}/s · jawab ~${d.lat >= 1000 ? `${(d.lat / 1000).toFixed(1)}s` : `${d.lat || 0}ms`} · ek saath ${d.conc}${d.jobN429 ? ` · rate-limit ${d.jobN429}× (khud sambhala)` : ''}` : ''); paintBusy(); liveHist();
        if ($q('[data-np-out]')) repaintOut();
        if (d.done) break;
      }
    } catch (e) { err = (e && e.message) || 'Fail'; }
    st.busy = false; st.job = null;
    if (lost) {   // server restart — server checkpoint se resume karega, hum usse jud jaayenge
      paintLabel(got, total, false, t0, '🔄 The server restarted — resuming the remaining ones');
      await new Promise((r) => setTimeout(r, 3000));
      const j = await refreshRuns();
      if (j && j.active) { await joinActive(j.active, true); return; }
      err = 'Server restart hua — neeche history me "▶ Resume" dabao';
    }
    if (err) U.toast && U.toast(`NPCI: ${err}`, 'warn');
    paintLabel(got, total, true, t0); paintBusy(); repaintOut();
    await refreshRuns();
    if (!err && !st.stop && U.toast) U.toast(`NPCI check done — ${U.fmt(st.rows.length)} / ${U.fmt(st.total)}`, 'ok');
  }
  /** Server ka chalta job: pehle uske run ke ab tak ke rows (saved + live) lao, phir follow. */
  async function joinActive(a, keepRows) {
    if (st.busy) return;
    st.busy = true; paintBusy();
    try {
      const j = await FF.auth.api(`/api/npci/runs/${a.runId}`);
      if (j && j.run) {
        if (!keepRows || st.runId !== a.runId) { st.rows = (j.run.rows || []).map((x) => ({ ...x, records: x.records || [] })); st.filter = ''; }
        st.total = j.run.total || a.total; st.runId = a.runId;
      }
    } catch { if (st.runId !== a.runId) { st.rows = []; st.total = a.total; } st.runId = a.runId; }
    st.busy = false;
    repaintOut();
    if (a.resumed && U.toast) U.toast(`NPCI: pichhla adhoora check wahin se resume hua (${U.fmt(a.total)} remaining)`, 'ok');
    await follow(a.id, a.total, { runId: a.runId, keepTotal: true });
  }
  async function run(root, items, opts = {}) {
    const out = root.querySelector('[data-np-out]');
    if (st.busy) { U.toast && U.toast('A check is running right now', 'warn'); return; }
    if (!items.length) { out.innerHTML = '<p class="np-err">Enter Tag ID / VRN / Chassis.</p>'; return; }
    if (items.length > MAX) { items = items.slice(0, MAX); U.toast && U.toast(`Only the first ${MAX} will be checked`, 'warn'); }
    const again = !!opts.retry;
    st.filter = ''; st.stop = false;
    if (!again) { st.rows = []; st.total = items.length; st.runId = ''; out.innerHTML = resultHtml(); }
    st.busy = true; paintBusy();
    let j;
    try { j = await FF.auth.api('/api/npci/job', 'POST', { items, mergeInto: again ? st.runId : undefined }); }
    catch (e) { st.busy = false; paintBusy(); out.innerHTML = `<p class="np-err">${U.esc((e && e.message) || 'Job shuru nahi hua')}</p>`; return; }
    st.runId = j.runId || j.id;
    liveHist(true);
    await follow(j.id, j.total || items.length, { runId: st.runId, keepTotal: again });
  }
  async function resumeRun(id) {
    if (st.busy) { U.toast && U.toast('A check is running right now', 'warn'); return; }
    try {
      const j = await FF.auth.api('/api/npci/job', 'POST', { resume: id });
      if (!j.id) { U.toast && U.toast('Nothing is left in this run', 'ok'); await refreshRuns(); return; }
      st.stop = false;
      await joinActive({ id: j.id, runId: j.runId, total: j.total }, false);
    } catch (e) { U.toast && U.toast((e && e.message) || 'Did not resume', 'err'); }
  }
  /** Page khulne par: server par chalta hua job ho (ya adhoora tha aur server ne resume kiya) to usse jud jao, aur pichhli 5 runs laao. */
  async function attach() {
    const j = await refreshRuns();
    if (j && j.active && !st.busy) await joinActive(j.active, st.runId === j.active.runId);
  }
  async function openRun(id, then) {
    const h = (st.runs || []).find((x) => x.id === id);
    if (st.busy && id === st.runId && !then) { const o = $q('[data-np-out]'); if (o) o.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    try {
      const j = await FF.auth.api(`/api/npci/runs/${id}`);
      const r = j.run; if (!r) return;
      const rows = (r.rows || []).map((x) => ({ ...x, records: x.records || [] }));
      const name = h ? new Date(h.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).replace(/[,:]/g, '') : '';
      if (then) { await download(then, null, { rows, total: r.total, name }); return; }
      if (st.busy) { U.toast && U.toast('A check is running right now — view this run only via download (CSV / Excel)', 'warn'); return; }
      st.rows = rows; st.total = r.total; st.runId = r.id; st.filter = ''; st.label = '';
      repaintOut(); paintBusy(); const o = $q('[data-np-out]'); if (o) o.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { U.toast && U.toast((e && e.message) || 'The run did not open', 'err'); }
  }

  // 🕘 Pichhli 5 checks + chalta check (server par save — browser band ho, reload ho, server restart ho, dusre device se bhi dikhti hain)
  function histHtml() {
    const a = st.runs || [];
    const head = (n) => `<b>🕘 ${n ? `Last ${n} checks` : 'Past checks'}</b> <span class="dim small">(saved on the server, a running check every 10s too; they stay after a reload, on another device and after a server restart)</span>`;
    if (!a.length) {
      const body = st.runsState === 'loading' ? '<p class="dim small" style="margin:8px 0 0">⏳ Loading history… (if the server just restarted it can take ~30s to come from Google Sheet)</p>'
        : st.runsState === 'err' ? `<p class="np-err small" style="margin:8px 0 0">⚠ History did not load: ${U.esc(st.runsErr || '')} <button type="button" class="btn small" data-np-hreload>↻ Retry</button></p>`
        : st.runsState === 'ok' ? '<p class="dim small" style="margin:8px 0 0">No saved check yet — it will appear here as soon as you press Check.</p>' : '';
      return body ? `<section class="card"><div class="card-body">${head(0)}${body}</div></section>` : '';
    }
    const when = (t) => new Date(t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    const dur = (ms) => { const x = Math.round((ms || 0) / 1000); return x >= 60 ? `${Math.floor(x / 60)}m ${x % 60}s` : `${x}s`; };
    const top = (o) => Object.entries(o || {}).sort((x, y) => y[1] - x[1]).map(([k, n]) => `<span class="np-pill gray" style="margin:1px 3px 1px 0">${U.esc(k)} <b>${U.fmt(n)}</b></span>`).join('');
    const done = a.filter((h) => !h.running).length;
    return `<section class="card"><div class="card-body">${head(done)}${st.runsStale ? '<div class="dim small">⚠ The older history from Google Sheet has not arrived yet — retrying in the background (old history is not deleted).</div>' : ''}
      <div class="np-scroll" style="margin-top:8px;max-height:none"><table class="np-tbl"><thead><tr><th>Kab</th><th>Input</th><th>Check hue</th><th>Time</th><th>Found in NPCI</th><th>Nahi mile</th><th>VRN updated</th><th>Not updated</th><th>Status</th><th>Download</th></tr></thead><tbody>${a.map((h) => {
      const m = h.sum || {}; const k = m.kind || {}; const left = h.left || Math.max(0, (h.total || 0) - (h.checked || 0));
      const state = h.running ? `<br><span class="np-pill violet">⏳ running — ${U.fmt(left)} remaining</span>`
        : h.interrupted ? `<br><span class="np-pill amber">⚠ adhoora (server restart)</span>`
        : h.stopped ? '<br><span class="dim small">⏹ beech me roka</span>' : '';
      const canResume = !h.running && left > 0 && (h.interrupted || h.stopped);
      return `<tr${h.running ? ' style="background:rgba(37,99,235,.07)"' : ''}><td>${when(h.at)}${state}</td><td><b>${U.fmt(h.total)}</b><br><span class="dim small">Tag ${U.fmt(k['Tag ID'] || 0)}${k.Barcode ? ` · Barcode ${U.fmt(k.Barcode)}` : ''} · VRN ${U.fmt(k.VRN || 0)} · Chassis ${U.fmt(k.Chassis || 0)}</span></td><td>${U.fmt(h.checked || 0)}${h.total ? `<br><span class="dim small">${Math.round(((h.checked || 0) / h.total) * 100)}%</span>` : ''}</td><td>${dur(h.ms)}</td><td>${U.fmt(m.found || 0)}</td><td>${U.fmt(m.notFound || 0)}${m.retry ? ` · ⚠ ${U.fmt(m.retry)} fail` : ''}</td><td class="np-upd">${U.fmt(m.upd || 0)}</td><td class="np-nupd">${U.fmt(m.notUpd || 0)}</td><td style="white-space:normal;min-width:260px">${top(m.status)}</td><td style="white-space:nowrap">${canResume ? `<button type="button" class="btn small primary" data-np-resume="${h.id}">▶ Baaki ${U.fmt(left)} resume</button> ` : ''}<button type="button" class="btn small" data-np-open="${h.id}">${h.running ? '👁 Live' : '👁 Kholo'}</button> <button type="button" class="btn small" data-np-hdl="csv:${h.id}">⬇ CSV</button> <button type="button" class="btn small" data-np-hdl="xlsx:${h.id}">📊 Excel</button></td></tr>`; }).join('')}</tbody></table></div></div></section>`;
  }
  function render(root) {
    css();
    root.innerHTML = `<div class="np-page">
      <div class="np-hero"><div class="np-ico">🛰️</div><div><h2>NPCI Status</h2><p>Tag ID · VRN · Chassis — one or many together. Live NPCI status, VRN update check and summary · CSV / Excel / PDF.</p></div></div>
      <section class="card"><div class="card-body">
        <div class="np-in">
          <div><label class="small"><b>Tag ID / Barcode / VRN / Chassis</b> — one per line (comma or space also works)</label>
            <textarea class="input" data-np-ta placeholder="34161FA820328EE84D7F6D40&#10;MH14EY3466&#10;MA1RV2TUKT6H20555"></textarea>
            <div class="np-acts"><button type="button" class="btn primary" data-np-go>🔍 Check</button><button type="button" class="btn" data-np-stop hidden>⏹ Stop</button><button type="button" class="btn" data-np-clear>🧹 Clear</button><span class="dim small" data-np-count></span></div></div>
          <div class="np-up"><b>📄 CSV upload</b><span class="dim small">CSV / TXT — Tag ID / VRN / Chassis in any column (the header is skipped automatically)</span>
            <label class="btn">⬆ Choose a file<input type="file" accept=".csv,.txt,text/csv,text/plain" data-np-file hidden></label><span class="dim small" data-np-fname></span></div>
        </div>
        <div class="np-prog" data-np-prog ${st.busy || st.label ? '' : 'hidden'}><i style="width:0"></i></div><small class="dim" data-np-plab>${U.esc(st.label || '')}</small>
        <p class="dim small" style="margin:8px 0 0">Tag ID = 19-24 characters (34161F…) · Barcode = digits only (Tag ID automatically from StockDataa) · VRN = up to 10 characters · the rest = Chassis. <b>VRN update</b>: a Tag ID / Chassis was given and the NPCI REGNUMBER is 1-10 characters = <b>Updated</b>, warna <b>Not updated</b>.</p>
      </div></section>
      <section class="card"><div class="card-body" data-np-out>${resultHtml()}</div></section><div data-np-hist>${histHtml()}</div></div>`;
    const ta = root.querySelector('[data-np-ta]'), cnt = root.querySelector('[data-np-count]');
    paintBusy(); if (st.busy) { const h0 = st.label; const lab = root.querySelector('[data-np-plab]'); if (lab) lab.textContent = h0; } else attach();
    const recount = () => { const n = splitInputs(ta.value).length; cnt.textContent = n ? `${U.fmt(n)} unique` : ''; };
    ta.addEventListener('input', recount);
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(root, splitInputs(ta.value)); } });
    root.querySelector('[data-np-file]').addEventListener('change', async (e) => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      const txt = await f.text();
      const items = splitInputs(txt);
      root.querySelector('[data-np-fname]').textContent = `${f.name} · ${U.fmt(items.length)} unique`;
      ta.value = items.join('\n'); recount();
      e.target.value = '';
      run(root, items);
    });
    root.addEventListener('click', (e) => {
      if (e.target.closest('[data-np-go]')) { run(root, splitInputs(ta.value)); return; }
      if (e.target.closest('[data-np-stop]')) { st.stop = true; const b = e.target.closest('[data-np-stop]'); b.disabled = true; b.textContent = '⏹ Stopping…'; if (st.job) FF.auth.api(`/api/npci/job/${st.job}/stop`, 'POST', {}).catch(() => {}); return; }
      const op = e.target.closest('[data-np-open]'); if (op) { openRun(op.dataset.npOpen); return; }
      const rs = e.target.closest('[data-np-resume]'); if (rs) { rs.disabled = true; resumeRun(rs.dataset.npResume); return; }
      if (e.target.closest('[data-np-hreload]')) { refreshRuns(); return; }
      const hd = e.target.closest('[data-np-hdl]'); if (hd) { const [k, id] = hd.dataset.npHdl.split(':'); hd.disabled = true; openRun(id, k).finally(() => { hd.disabled = false; }); return; }
      if (e.target.closest('[data-np-retry]')) { if (!st.busy) run(root, st.rows.filter(isRetry).map((r) => r.input), { retry: true }); return; }
      if (e.target.closest('[data-np-clear]')) { if (st.busy) { U.toast && U.toast('A check is running — press Stop first', 'warn'); return; } ta.value = ''; st.rows = []; st.filter = ''; st.runId = ''; st.label = ''; paintBusy(); recount(); root.querySelector('[data-np-out]').innerHTML = resultHtml(); return; }
      const f = e.target.closest('[data-np-f]');
      if (f) { const k = f.dataset.npF; st.filter = st.filter === k ? '' : k; root.querySelector('[data-np-out]').innerHTML = resultHtml(); return; }
      const dl = e.target.closest('[data-np-dl]'); if (dl) { download(dl.dataset.npDl, dl); return; }
    });
    root.addEventListener('change', (e) => { if (e.target.matches('[data-np-all]')) { st.allTags = e.target.checked; root.querySelector('[data-np-out]').innerHTML = resultHtml(); } });
  }

  FF.pages.npciStatus = { title: 'NPCI Status', render, _test: { splitInputs, kindOf, primaryOf, vrnUpdated, flatRows, summary, st } };
})(window.FF);
