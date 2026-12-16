/* 💰 v3.125.230 — Payout box (Master Search) + professional payslip PDF.
 * Data: GET /api/payout?ids=&name= → APN sheet (agent-wise payable, class-wise) + FNF sheet (released amount, remark, UTR).
 * Admin only / "See payout & download payslips" permission. PAN aur bank account server se hi masked aate hain.
 * PDF: FF.pdf (canvas → PDF, bina CDN) · A4 portrait · company header "APNAPAYMENT SERVICES PRIVATE LIMITED".
 */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  if (FF.payslip) return;
  const COMPANY = 'APNAPAYMENT SERVICES PRIVATE LIMITED';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const inr = (v, dec) => { let n = num(v); n = dec === 0 ? Math.round(n) : Math.round(n * 100) / 100; if (Object.is(n, -0) || Math.abs(n) < 0.005) n = 0; return `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: dec === 0 ? 0 : 2, maximumFractionDigits: dec === 0 ? 0 : 2 })}`; };
  const int = (v) => Math.round(num(v)).toLocaleString('en-IN');
  const canSee = () => { try { return FF.auth.isAdmin() || FF.auth.can('payout'); } catch { return false; } };
  const cache = new Map();

  function words(n) {
    n = Math.round(Math.abs(num(n)));
    if (!n) return 'Zero';
    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = (x) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]}${x % 10 ? ' ' + a[x % 10] : ''}`);
    const three = (x) => `${x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' : '') : ''}${x % 100 ? two(x % 100) : ''}`;
    const parts = [];
    const cr = Math.floor(n / 1e7); n %= 1e7; const lk = Math.floor(n / 1e5); n %= 1e5; const th = Math.floor(n / 1e3); n %= 1e3;
    if (cr) parts.push(`${cr >= 100 ? three(cr) : two(cr)} Crore`); if (lk) parts.push(`${two(lk)} Lakh`); if (th) parts.push(`${two(th)} Thousand`); if (n) parts.push(three(n));
    return parts.join(' ');
  }

  // ---------------------------------------------------------------- data
  function idsOf(pr) {
    const L = [pr.id, pr.sub, ...(pr.ids ? [...pr.ids] : []), ...(pr.alias ? [...pr.alias] : []), ...(pr.tlIds ? [...pr.tlIds] : [])]
      .map((x) => String(x || '').trim()).filter((x) => x && !/^APS\d/i.test(x) && x.length >= 3);
    return [...new Set(L)].slice(0, 12);
  }
  // 💰 v3.125.234 — SNAPSHOT: payout months me ek baar aata hai → Home par "Payout refresh" se ek baar poora data
  // (APN + FNF, last 7 months) browser me padh kar compact + masked snapshot server par save. Search par instant (browser me match).
  let core = null, snap = null, snapP = null;
  const loadCore = async () => core || (core = await import('./payout-core.js'));
  // 💾 v3.125.244 — snapshot browser me (IndexedDB) bhi: search par HAMESHA instant, network/429 ho tab bhi.
  // Server se sirf background me check (ETag → 304, ghante me ek baar).
  const IDB = { db: null };
  function idb() {
    if (IDB.db) return Promise.resolve(IDB.db);
    return new Promise((ok, no) => { try { const rq = indexedDB.open('ffPayout', 1); rq.onupgradeneeded = () => rq.result.createObjectStore('kv'); rq.onsuccess = () => { IDB.db = rq.result; ok(IDB.db); }; rq.onerror = () => no(rq.error); } catch (e) { no(e); } });
  }
  const idbGet = async (k) => { try { const db = await idb(); return await new Promise((ok) => { const rq = db.transaction('kv').objectStore('kv').get(k); rq.onsuccess = () => ok(rq.result || null); rq.onerror = () => ok(null); }); } catch { return null; } };
  const idbPut = async (k, v) => { try { const db = await idb(); await new Promise((ok) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = ok; tx.onerror = ok; }); } catch { /* optional */ } };
  async function netSnap(etag) {
    let r = null;
    for (let k = 0; k < 3; k++) {
      // v3.125.908 — never wait for ever: a request the busy server never answers used to leave the box on "Loading payout…" for good
      const ac = typeof AbortController === 'function' ? new AbortController() : null; const to = ac ? setTimeout(() => ac.abort(), 45000) : 0;
      r = await fetch('/api/payout/snapshot', { credentials: 'same-origin', cache: 'no-store', headers: etag ? { 'If-None-Match': etag } : {}, signal: ac ? ac.signal : undefined }).catch(() => null);
      clearTimeout(to);
      if (r && (r.ok || r.status === 304)) break;
      if (r && r.status !== 429 && r.status < 500) break;
      await new Promise((ok) => setTimeout(ok, 4000 * (k + 1)));
    }
    if (!r) throw new Error('Network not found');
    if (r.status === 304) return { same: true };
    if (r.status === 202) {           // server abhi snapshot load kar raha hai → thoda ruk kar dobara
      // the server reads the payout copy from Google Sheets after a restart (up to ~2 min) — keep waiting and say so
      if ((netSnap.tries = (netSnap.tries || 0) + 1) > 36) { netSnap.tries = 0; throw new Error('Payout data is loading on the server — it will retry by itself'); }
      try { document.querySelectorAll('[data-msp-pay-box] .ps-body').forEach((b) => { if (/Loading payout/.test(b.textContent)) b.innerHTML = '<span class="dim small">⏳ The server is preparing payout data (after a restart this takes 1–2 min)…</span>'; }); } catch { /* ui only */ }
      await new Promise((ok) => setTimeout(ok, 5000));
      return netSnap(etag);
    }
    netSnap.tries = 0;
    if (!r.ok) throw new Error(r.status === 429 ? 'The server is busy (429) — it will retry automatically in a while' : `HTTP ${r.status}`);
    const j = await r.json();
    return { j: j && j.months ? j : { empty: true }, etag: r.headers.get('ETag') || '' };
  }
  let revalAt = 0;
  async function revalidate(local) {
    if (Date.now() - revalAt < 60e3) return; revalAt = Date.now();
    try {
      const n = await netSnap(local && local.etag);
      if (n.same) { await idbPut('snap', { ...local, checked: Date.now() }); return; }
      snap = n.j; cache.clear();
      await idbPut('snap', { etag: n.etag, checked: Date.now(), data: n.j });
    } catch { /* local copy chalti rahe */ }
  }
  async function getSnap(force) {
    if (snap && !force) return snap;
    if (snapP && !force) return snapP;
    snapP = (async () => {
      await loadCore();
      if (!force) {
        const local = await idbGet('snap');
        if (local && local.data) {
          snap = local.data;
          if (Date.now() - (local.checked || 0) > 60 * 60e3) revalidate(local);   // background — wait nahi
          return snap;
        }
      }
      const n = await netSnap('');
      snap = n.j;
      if (!n.j.empty) idbPut('snap', { etag: n.etag, checked: Date.now(), data: n.j });
      return snap;
    })();
    try { return await snapP; } finally { snapP = null; }
  }
  async function fetchPayout(spec) {
    const S = await getSnap();
    if (S.empty) {   // snapshot abhi nahi bana → old live tarika (sirf matching rows)
      const q = new URLSearchParams({ ids: (spec.ids || []).join(','), name: spec.name || '', months: '7' });
      const key = q.toString(), c = cache.get(key);
      if (c && Date.now() - c.at < 10 * 60e3) return c.p;
      const p = FF.auth.api(`/api/payout?${q}`).then((d) => ({ ...d, live: true }));
      cache.set(key, { at: Date.now(), p }); p.catch(() => cache.delete(key));
      return p;
    }
    const want = { ids: spec.ids || [], name: spec.name || '' };
    const months = S.months.map((m) => {
      const data = core.matchMonth(m.apn, m.fnf, want);
      return { tab: m.tab, ym: m.ym, label: m.label, available: true, data, status: data ? core.statusOf(data.fnf) : null };
    });
    return { ok: true, company: COMPANY, months, snapAt: S.at, snapBy: S.by };
  }
  /** Home → "💰 Payout refresh": har months ka APN + FNF tab padho → parse → mask → compact → gzip → server. */
  async function refresh(onStep) {
    await loadCore();
    const step = (t) => { try { onStep && onStep(t); } catch { /* ui */ } };
    const now = new Date(Date.now() + 5.5 * 3600e3);
    // v3.125.787 — payout is made for the LAST month, so start from the previous month (the current month has no payout tab yet)
    //   and go back at least to the start of the financial year (April) so the FY total is complete.
    const cy = now.getUTCFullYear(), cm = now.getUTCMonth() + 1;
    const pm = cm === 1 ? `${cy - 1}-12` : `${cy}-${String(cm - 1).padStart(2, '0')}`;
    const fyStartY = cm >= 4 ? cy : cy - 1;
    const sinceApr = (Number(pm.slice(0, 4)) - fyStartY) * 12 + Number(pm.slice(5)) - 4 + 1;
    const tabs = core.monthTabs(pm, Math.max(8, sinceApr + 1));
    const thin = (rows) => rows.map((r) => { const o = {}; for (const [k, v] of Object.entries(r)) { if (v === 0 || v === '') continue; o[k] = k === 'pan' ? core.maskPan(v) : (k === 'account' ? core.maskAcc(v) : v); } return o; });
    const readTab = async (kind, tab) => {
      let r;
      for (let k = 0; k < 3; k++) {     // Google / server ki kabhi-kabhar wali galti par 2 baar aur
        r = await fetch(`/api/payout/raw?kind=${kind}&tab=${encodeURIComponent(tab)}`, { credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
        if (r && r.ok) break;
        await new Promise((ok) => setTimeout(ok, 2500 * (k + 1)));
      }
      if (!r) throw new Error('Network error');
      if (!r.ok) { let e = ''; try { e = (await r.json()).error; } catch { /* */ } if (/not found|nahi mila|does not exist|not in the sheet/i.test(e || '')) return null; throw new Error(e || `HTTP ${r.status}`); }   // v3.125.788 — a tab that does not exist yet (e.g. FNF sheet before its month is prepared) is skipped, not an error
      const j = await r.json();
      if (!j.ok) { if (/not found|nahi mila|does not exist|not in the sheet/i.test(j.error || '')) return null; throw new Error(j.error || 'sheet read fail'); }
      const g = core.parseGrid(j.values || [], kind);
      return { rows: thin(g.rows) };
    };
    const months = [];
    for (const m of tabs) {
      step(`⏳ ${m.label} — Reading APN + FNF…`);
      const [apn, fnf] = await Promise.all([readTab('apn', m.tab), readTab('fnf', m.tab)]);
      if (!apn && !fnf) { step(`— ${m.label}: the tab is not in the sheet`); continue; }
      months.push({ tab: m.tab, ym: m.ym, label: m.label, apn: apn || { rows: [] }, fnf: fnf || { rows: [] } });
      step(`✅ ${m.label}: ${apn ? apn.rows.length : 0} agents · ${fnf ? fnf.rows.length : 0} payees${!fnf ? ' (FNF tab not created yet)' : (!apn ? ' (APN tab not created yet)' : '')}`);
    }
    if (!months.length) throw new Error('Koi bhi months ka tab not found');
    const json = JSON.stringify({ v: 1, at: Date.now(), by: (FF.auth.user && FF.auth.user.name) || '', months });
    step('⏳ Saving…');
    const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    const res = await fetch('/api/payout/snapshot', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: gz });
    let out = {}; try { out = await res.json(); } catch { /* */ }
    if (!res.ok || !out.ok) throw new Error(out.error || `HTTP ${res.status}`);
    snap = JSON.parse(json); cache.clear();
    await idbPut('snap', { etag: out.etag || '', checked: Date.now(), data: snap });
    return { ...out, months: months.length };
  }
  /** Current financial year (Apr–Mar) payout total from the saved snapshot: net payable (FNF "final") and gross, per month. */
  async function fyTotal() {
    try {
      const S = await getSnap(); if (S.empty) return null;
      const now = new Date(Date.now() + 5.5 * 3600e3), cy = now.getUTCFullYear(), cm = now.getUTCMonth() + 1;
      const fy = cm >= 4 ? cy : cy - 1, from = `${fy}-04`, to = `${fy + 1}-03`;
      const sum = (rows, k) => (rows || []).reduce((a, r) => a + (Number(r[k]) || 0), 0);
      const list = S.months.filter((m) => m.ym >= from && m.ym <= to && m.fnf && m.fnf.rows && m.fnf.rows.length).map((m) => ({ ym: m.ym, label: m.label, net: sum(m.fnf && m.fnf.rows, 'final'), gross: sum(m.fnf && m.fnf.rows, 'gross') })).sort((a, b) => (a.ym < b.ym ? -1 : 1));
      return { fy: `${fy}-${String(fy + 1).slice(2)}`, months: list, net: list.reduce((a, m) => a + m.net, 0), gross: list.reduce((a, m) => a + m.gross, 0) };
    } catch { return null; }
  }
  async function status() { try { const S = await getSnap(); return S.empty ? null : { at: S.at, by: S.by, months: S.months.map((m) => m.label) }; } catch { return null; } }
  const STATUS_CLS = { paid: 'ps-ok', hold: 'ps-bad', proc: 'ps-warn', other: 'ps-mute', none: 'ps-mute' };

  // ---------------------------------------------------------------- box (Master Search)
  function boxHtml(pr, isTl, ch) {
    if (!canSee() || ch === 'gv') return '';
    const spec = { ids: idsOf(pr), name: pr.name || '', tl: !!isTl };
    return `<div class="mp-kpi msp-kpi k12 msp-pay-box" data-msp-pay-box="${esc(JSON.stringify(spec))}"><small>💰 IDFC payout · last 6 months</small><div class="ps-body"><span class="dim small">Loading payout…</span></div></div>`;
  }
  function paint(box, d, spec) {
    const body = box.querySelector('.ps-body'); if (!body) return;
    const months = (d.months || []).filter((m) => m.data).slice(0, 6);
    if (!months.length) {
      const e1 = (d.months || []).find((m) => m.err);
      body.innerHTML = `<span class="dim small">${e1 ? `⚠️ Payout sheet abhi load nahi hui: ${esc(e1.err)}` : 'No payout was found for this agent / TL in the APN / FNF sheet (last 6 months).'}</span>`;
      return;
    }
    const rows = months.map((m) => {
      const t = m.data.totals || {}, f = m.data.fnf, viaTl = m.data.role !== 'payee';
      const final = viaTl || !f ? num(t.final) : num(f.final);
      const rel = f && !viaTl ? num(f.releasing) : null;
      const st = m.status || { key: 'none', label: '—' };
      return `<tr class="ps-r-${esc(st.key)}"><td class="ps-mon"><b>${esc(m.label.replace(/ (\d{4})$/, " '$1").replace(/'20/, "'"))}</b></td><td class="num ps-tags">${int(t.pay_total)}</td><td class="num ps-fin">${inr(final, 0)}</td><td class="num ps-rel">${rel == null ? (f ? '<span class="dim" title="Payment TL / payee ke naam se release hota hai">via TL</span>' : '<span class="dim">—</span>') : inr(rel, 0)}</td><td><span class="ps-chip ${STATUS_CLS[st.key] || 'ps-mute'}" title="${esc(st.label)}">${esc(st.label.length > 14 ? st.label.slice(0, 13) + '…' : st.label)}</span>${f && f.utr ? `<br><small class="dim" title="Payment UTR">${esc(f.utr)}</small>` : ''}</td></tr>`;
    }).join('');
    const role = months[0].data.role === 'payee' ? `TL / payee ${esc(months[0].data.payeeId)}` : `Agent · paid via ${esc(months[0].data.payeeId)} ${esc(months[0].data.payeeName || '')}`;
    const upd = d.snapAt ? ` · <span title="Home → 💰 Payout refresh">updated ${esc(new Date(d.snapAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }))}</span>` : (d.live ? ' · live' : '');
    body.innerHTML = `<div class="ps-role small dim">${role}${upd}</div><div class="ps-scroll"><table class="ps-tbl"><thead><tr><th>Month</th><th class="num">Payable tags</th><th class="num">Final payout</th><th class="num">Released</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="ps-acts"><button type="button" class="btn sm primary" data-ps-open>📄 Payslip download</button></div>`;
    box.__pay = { d, spec };
  }
  function fill(host) {
    if (!canSee()) return;
    (host ? host.querySelectorAll('[data-msp-pay-box]') : []).forEach((box) => {
      if (box.__payDone) return; box.__payDone = true;
      let spec; try { spec = JSON.parse(box.dataset.mspPayBox); } catch { return; }
      fetchPayout(spec).then((d) => { if (box.isConnected) paint(box, d, spec); }).catch((err) => {
        const b = box.querySelector('.ps-body'); if (b) b.innerHTML = `<span class="dim small">⚠️ ${esc((err && err.message) || err)}</span>`;
        box.__payDone = false;
        setTimeout(() => { if (box.isConnected && !box.__payDone) fill(box.parentNode); }, 30e3);   // khud dobara
      });
    });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ps-open]'); if (!b) return;
    const box = b.closest('[data-msp-pay-box]'); if (!box || !box.__pay) return;
    e.preventDefault(); e.stopPropagation();
    openPicker(box.__pay.d, box.__pay.spec);
  }, true);

  // ---------------------------------------------------------------- picker (months + mode)
  function openPicker(d, spec) {
    const all = (d.months || []).filter((m) => m.data), months = all.slice(0, 6);
    let ov = document.getElementById('ps-picker');
    if (!ov) { ov = document.createElement('div'); ov.id = 'ps-picker'; ov.className = 'ops-ov'; document.body.appendChild(ov); }
    ov.innerHTML = `<div class="ops-tower ps-pick"><div class="ops-tw-h"><b>📄 Payslip — ${esc(spec.name || '')}</b><button type="button" class="ops-x" data-ps-x>✕</button></div>
      <div class="ps-mlist">${months.map((m, i) => `<label class="ps-m"><input type="checkbox" value="${esc(m.tab)}"${i === 0 ? ' checked' : ''}> ${esc(m.label)} <small class="dim">${inr(m.data.role === 'payee' && m.data.fnf ? m.data.fnf.final : m.data.totals.final, 0)} · ${esc((m.status && m.status.label) || '')}</small></label>`).join('')}</div>
      <div class="ps-quick"><button type="button" class="btn sm" data-ps-all>Select all</button><button type="button" class="btn sm" data-ps-none>Clear</button><button type="button" class="btn sm" data-ps-last3>Last 3 months</button></div>
      <div class="ps-mode"><b class="small">File</b><label><input type="radio" name="psfmt" value="pdf" checked> 📄 PDF payslip</label><label><input type="radio" name="psfmt" value="xlsx"> 📊 Excel (APN sheet format, rangeen)</label><label><input type="radio" name="psfmt" value="both"> Dono — PDF + Excel</label></div>
      <div class="ps-mode"><b class="small">Months</b><label><input type="radio" name="psmode" value="combined" checked> Ek file — saare chune hue months (summary ke saath)</label><label><input type="radio" name="psmode" value="separate"> Every month ki alag file</label></div>
      <div class="ops-tw-f"><button type="button" class="btn" data-ps-view>👁 View (without download)</button> <button type="button" class="btn primary" data-ps-go>⬇ Download</button></div>
      <small>PAN & bank account masked (Excel me account details nahi). Figures exactly as in the APN payout sheet and FNF payment sheet.</small></div>`;
    ov.hidden = false;
    const boxes = () => [...ov.querySelectorAll('.ps-m input')];
    ov.onclick = async (e) => {
      if (e.target === ov || e.target.closest('[data-ps-x]')) { ov.hidden = true; return; }
      if (e.target.closest('[data-ps-all]')) boxes().forEach((x) => { x.checked = true; });
      if (e.target.closest('[data-ps-none]')) boxes().forEach((x) => { x.checked = false; });
      if (e.target.closest('[data-ps-last3]')) boxes().forEach((x, i) => { x.checked = i < 3; });
      const vw = e.target.closest('[data-ps-view]');
      if (vw) {
        const pick = new Set(boxes().filter((x) => x.checked).map((x) => x.value));
        const sel = months.filter((m) => pick.has(m.tab));
        if (!sel.length) { vw.textContent = 'Select at least one month'; setTimeout(() => { vw.textContent = '👁 View (without download)'; }, 1800); return; }
        const fmt = (ov.querySelector('input[name=psfmt]:checked') || {}).value || 'pdf';
        vw.disabled = true; vw.textContent = '⏳ Building…';
        try { await view(spec, sel, fmt, d.company, all); }
        catch (err) { vw.textContent = `⚠️ ${(err && err.message) || err}`; }
        setTimeout(() => { vw.disabled = false; vw.textContent = '👁 View (without download)'; }, 1200);
        return;
      }
      const go = e.target.closest('[data-ps-go]');
      if (go) {
        const pick = new Set(boxes().filter((x) => x.checked).map((x) => x.value));
        const sel = months.filter((m) => pick.has(m.tab));
        if (!sel.length) { go.textContent = 'Select at least one month'; return; }
        const mode = (ov.querySelector('input[name=psmode]:checked') || {}).value || 'combined';
        go.disabled = true; go.textContent = '⏳ Creating PDF…';
        const fmt = (ov.querySelector('input[name=psfmt]:checked') || {}).value || 'pdf';
        try { if (fmt !== 'xlsx') await download(spec, sel, mode, d.company, all); if (fmt !== 'pdf') await downloadExcel(spec, sel, mode, all); go.textContent = '✅ Downloaded'; }
        catch (err) { go.textContent = `⚠️ ${(err && err.message) || err}`; }
        setTimeout(() => { go.disabled = false; go.textContent = '⬇ Download'; }, 2500);
      }
    };
  }

  // ---------------------------------------------------------------- PDF drawing (v3.125.236 — rangeen, har APN column)
  const W = 210, H = 297, M = 12;
  const NAVY = '#0f2a4a', LINE = '#d6dde8', INK = '#0f172a', MUTE = '#5b6475';
  const C = { id: '#1d4ed8', tags: '#2563eb', kyc: '#0d9488', earn: '#16a34a', ded: '#dc2626', net: '#0f766e', pay: '#d97706', full: '#475569', agents: '#0891b2', sum: '#1d4ed8' };
  const tint = (hex, a) => { const n = parseInt(hex.slice(1), 16); const r = n >> 16, g = (n >> 8) & 255, b = n & 255; const m = (c) => Math.round(c + (255 - c) * (1 - a)); return `rgb(${m(r)},${m(g)},${m(b)})`; };
  const STATUS_COL = { paid: '#16a34a', proc: '#d97706', hold: '#dc2626', other: '#475569', none: '#64748b' };
  function pager(company) {
    const pages = [];
    let pg = null, y = 0, col = C.tags, lastTitle = '';
    const F = (FF.pdf && FF.pdf.FONT) || 'Arial, sans-serif';
    const font = (mm, w) => { pg.ctx.font = `${w || 400} ${pg.px(mm)}px ${F}`; };
    const newPage = (title) => {
      title = title || lastTitle; lastTitle = title;
      pg = FF.pdf.page(W, H); pages.push(pg);
      const { ctx, px } = pg;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, px(W), px(H));
      ctx.fillStyle = '#0f1f4b'; ctx.fillRect(0, 0, px(W), px(26));   // v3.125.806 — calm navy band (mockup)
      ctx.fillStyle = '#c9a227'; ctx.fillRect(0, px(26), px(W), px(1.1));
      // v3.125.847 — company name and page title never overlap: the title is measured first, the name shrinks to the space left
      font(4.4, 800); const tW = ctx.measureText(title || 'PAYSLIP').width / pg.k;
      let cs = 5.6; font(cs, 800); while (cs > 3.6 && ctx.measureText(company).width / pg.k > W - 2 * M - tW - 6) { cs -= 0.2; font(cs, 800); }
      ctx.fillStyle = '#ffffff'; ctx.fillText(company, px(M), px(11.5));
      font(3, 400); ctx.fillStyle = '#cbd5e1'; ctx.fillText('FASTag Partner Programme · IDFC Commission Payout Statement', px(M), px(17.5));
      ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff'; font(4.4, 800); ctx.fillText(title || 'PAYSLIP', px(W - M), px(11.5));
      ctx.textAlign = 'left';
      y = 33;
    };
    const need = (h, title) => { if (!pg || y + h > H - 18) newPage(title); };
    const text = (s, x, yy, o) => { const t = o || {}; font(t.size || 3.2, t.w || 400); pg.ctx.fillStyle = t.color || INK; pg.ctx.textAlign = t.align || 'left'; pg.ctx.fillText(String(s), pg.px(x), pg.px(yy)); pg.ctx.textAlign = 'left'; };
    const rect = (x, yy, w, h, fill, stroke) => { const { ctx, px } = pg; if (fill) { ctx.fillStyle = fill; ctx.fillRect(px(x), px(yy), px(w), px(h)); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = px(0.25); ctx.strokeRect(px(x), px(yy), px(w), px(h)); } };
    const pill = (s, xr, yy, color) => { font(2.8, 800); const w = pg.ctx.measureText(String(s)).width / pg.k + 5; const { ctx, px } = pg; ctx.fillStyle = tint(color, 0.16); const x = xr - w; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(px(x), px(yy - 3.6), px(w), px(5), px(2.5)); else ctx.rect(px(x), px(yy - 3.6), px(w), px(5)); ctx.fill(); text(s, x + w / 2, yy, { size: 2.8, w: 800, color, align: 'center' }); };
    const section = (t, color, h) => { col = color || C.tags; need((h || 12) + 2); text(t.toUpperCase(), M, y + 4.2, { size: 3.1, w: 800, color: col }); rect(M, y + 5.6, W - 2 * M, 0.3, tint(col, 0.45)); y += 8; };
    /** Wrap text to a width (mm) at a font size; at most `max` lines (last one gets "…" if cut). */
    /** Font size at which the longest single word fits the width (words are never split while the text can still shrink). */
    const fitWords = (str, wmm, size, weight, min) => {
      let sz = size; const ws = String(str == null ? '' : str).split(/\s+/).filter(Boolean);
      const longest = () => { font(sz, weight); return Math.max(0, ...ws.map((w) => pg.ctx.measureText(w).width)); };
      while (sz > (min || 2.2) && longest() > pg.px(wmm)) sz = Math.round((sz - 0.1) * 100) / 100;
      return sz;
    };
    const linesOf = (str, wmm, size, weight, max) => {
      font(size, weight);
      const L = FF.pdf.wrap(pg.ctx, String(str == null ? '' : str), pg.px(wmm));
      if (L.length <= (max || 3)) return L;
      const out = L.slice(0, max || 3); let last = out[out.length - 1];
      while (last.length > 1 && pg.ctx.measureText(last + '…').width > pg.px(wmm)) last = last.slice(0, -1);
      out[out.length - 1] = last + '…'; return out;
    };
    /** cols: [{t, w (mm), a:'l'|'r', c: header color}], rows: [[..]]
     *  v3.125.847 — nothing is cut any more: long names / headers wrap onto 2–3 lines and the row grows. */
    const table = (cols, rows, o) => {
      const opt = o || {}, rh = opt.rh || 6.2, FS = 3, LH = 3.35;
      const head = () => {
        const hs = cols.map((c) => fitWords(c.t, c.w - 3, 2.75, 700, 2));
        const hl = cols.map((c, ci) => linesOf(c.t, c.w - 3, hs[ci], 700, 3));
        const hh = Math.max(rh, Math.max(...hl.map((l) => l.length)) * 3.1 + 2.6);
        need(hh + rh);
        let x = M; const hb = opt.headBg || '#0f1f4b';
        cols.forEach((c, ci) => {
          rect(x, y, c.w, hh, hb);
          const L = hl[ci], top = y + (hh - L.length * 3.1) / 2 + 2.35;
          L.forEach((ln, k) => text(ln, c.a === 'r' ? x + c.w - 1.6 : x + 1.6, top + k * 3.1, { size: hs[ci], w: 700, color: '#ffffff', align: c.a === 'r' ? 'right' : 'left' }));
          x += c.w;
        });
        y += hh;
      };
      head();
      rows.forEach((r, ri) => {
        const bold = opt.foot && ri === rows.length - 1;
        const cells = cols.map((c, ci) => {
          const v = r[ci] == null ? '' : String(r[ci]);
          const cc = opt.cell ? opt.cell(ri, ci, v) : null;
          const w = cc ? 800 : (bold || ci === 0 ? 700 : 400);
          // numbers / right-aligned cells stay on one line (shrink a little if needed); text wraps
          if (c.a === 'r') { let sz = FS; font(sz, w); while (sz > 2.2 && pg.ctx.measureText(v).width > pg.px(c.w - 3)) { sz -= 0.1; font(sz, w); } return { L: [v], sz, w, cc }; }
          const sz = fitWords(v, c.w - 3, FS, w, 2.3);
          return { L: linesOf(v, c.w - 3, sz, w, 3), sz, w, cc };
        });
        const h = Math.max(rh, Math.max(...cells.map((x) => x.L.length)) * LH + 2.6);
        if (y + h > H - 18) { newPage(opt.title); head(); }
        rect(M, y, W - 2 * M, h, bold ? '#eff6ff' : (opt.fill && ri % 2 === 0 ? opt.fill : (ri % 2 ? '#f8fafc' : null)), LINE); if (bold) rect(M, y, W - 2 * M, 0.45, '#0f1f4b');
        let x = M;
        cols.forEach((c, ci) => {
          const { L, sz, w, cc } = cells[ci];
          const top = y + (h - L.length * LH) / 2 + LH * 0.74;   // (smaller fonts keep the same line step — rows stay even)
          L.forEach((ln, k) => text(ln, c.a === 'r' ? x + c.w - 1.6 : x + 1.6, top + k * LH, { size: sz, w, color: cc || (bold ? '#0f1f4b' : (opt.ink || INK)), align: c.a === 'r' ? 'right' : 'left' }));
          x += c.w;
        });
        y += h;
      });
      y += 3;
    };
    /** pairs: [label, value, color?]; ncol 2 ya 3 */
    const kv = (pairs, ncol) => {
      const n = ncol || 2, colW = (W - 2 * M) / n, rh = 6.2;
      for (let i = 0, band = 0; i < pairs.length; i += n) {
        const h0 = pairs[i];
        if (h0 && h0.head) {        // group heading — poori line
          need(rh * 2);
          rect(M, y, W - 2 * M, rh - 1, tint(h0.color || col, 0.16)); rect(M, y, 1.2, rh - 1, h0.color || col);
          text(h0.head.toUpperCase(), M + 3, y + 3.7, { size: 2.6, w: 800, color: h0.color || col });
          y += rh - 1; band = 0; continue;
        }
        // v3.125.847 — label + value never overlap: value shrinks a little, and if it still does not fit it goes on its own line(s) under the label
        const ls = n === 3 ? 2.55 : 2.8, vs = n === 3 ? 2.8 : 3.1;
        const lay = [];
        for (let j = 0; j < n; j++) {
          const p = pairs[i + j];
          if (!p || (p[0] === '' && (p[1] === '' || p[1] == null))) { lay.push(null); continue; }
          const val = p[1] == null || p[1] === '' ? '—' : String(p[1]);
          font(ls, 600); const lw = pg.ctx.measureText(String(p[0])).width / pg.k;
          if (p[2] && p[3] === 'pill') { font(2.8, 800); if (pg.ctx.measureText(val).width / pg.k + 5 <= colW - lw - 5) { lay.push({ p, val, pill: true }); continue; } }
          let sz = vs; font(sz, 700);
          while (sz > vs * 0.82 && pg.ctx.measureText(val).width / pg.k > colW - lw - 6) { sz -= 0.1; font(sz, 700); }
          if (pg.ctx.measureText(val).width / pg.k <= colW - lw - 6) lay.push({ p, val, sz, one: true });
          else lay.push({ p, val, sz: vs, L: linesOf(val, colW - 4, vs, 700, 3) });
        }
        const rowH = Math.max(rh, ...lay.filter((x) => x && x.L).map((x) => 5.4 + x.L.length * (vs * 1.18)));
        need(rowH);
        for (let j = 0; j < n; j++) {
          const x = M + j * colW, c = lay[j];
          rect(x, y, colW, rowH, band % 2 ? '#f8fafc' : null, LINE);
          if (!c) continue;
          const { p } = c;
          text(p[0], x + 2, y + 4.2, { size: ls, color: MUTE, w: 600 });
          if (c.pill) pill(c.val, x + colW - 1.5, y + 4.3, p[2]);
          else if (c.one) text(c.val, x + colW - 2, y + 4.2, { size: c.sz, w: 700, align: 'right', color: p[2] || INK });
          else c.L.forEach((ln, k) => text(ln, x + colW - 2, y + 8.6 + k * vs * 1.18, { size: vs, w: 700, align: 'right', color: p[2] || INK }));
        }
        y += rowH; band++;
      }
      y += 3;
    };
    const finish = (footer) => {
      pages.forEach((p, i) => {
        const { ctx, px } = p;
        ctx.fillStyle = '#c9a227'; ctx.fillRect(px(M), px(H - 14), px(W - 2 * M), px(0.4));
        ctx.fillStyle = MUTE; ctx.font = `400 ${px(2.5)}px ${F}`;
        ctx.fillText('This is a computer-generated statement and does not require a signature. Figures are as per the APN payout sheet and FNF payment records.', px(M), px(H - 9.5));
        ctx.fillText(footer || '', px(M), px(H - 6));
        ctx.textAlign = 'right'; ctx.fillText(`Page ${i + 1} of ${pages.length}`, px(W - M), px(H - 6)); ctx.textAlign = 'left';
      });
      return FF.pdf.build(pages.map((p) => p.canvas));
    };
    return { newPage, need, text, rect, pill, section, table, kv, finish, canvases: () => pages.map((p) => p.canvas), get y() { return y; }, set y(v) { y = v; } };
  }

  const nowIst = () => new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const slipNo = (m, id) => `APN/IDFC/${m.ym.replace('-', '').slice(2)}/${String(id || '').toUpperCase().replace(/[^A-Z0-9]/g, '')}`;
  const period = (m) => { const [y, mo] = m.ym.split('-').map(Number); const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); const mn = new Date(Date.UTC(y, mo - 1, 1)).toLocaleString('en-IN', { month: 'short', timeZone: 'UTC' }); return `01 ${mn} ${y} – ${last} ${mn} ${y}`; };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monTag = (m) => { const [y, mo] = m.ym.split('-').map(Number); return `${MON[mo - 1]}'${String(y).slice(2)}`; };
  const fyOf = (m) => { const [y, mo] = m.ym.split('-').map(Number); const s = mo >= 4 ? y : y - 1; return `${String(s).slice(2)}-${String(s + 1).slice(2)}`; };
  /** Payee name: TL naam me "APS" ho (company direct) to agent ka naam, warna TL ka naam. */
  function payeeNameOf(d, spec) {
    const tl = String(d.payeeName || '').trim();
    const agentName = (d.role !== 'payee' && d.agents.length === 1 ? d.agents[0].name : '') || spec.name || (d.agents[0] && d.agents[0].name) || '';
    if (!tl || /\bAPS\b|^APS|APS$/i.test(tl)) return agentName || tl;
    return tl;
  }
  const n0 = (v) => int(v), r2 = (v) => inr(v);
  // Har APN column — label + type (n = count, r = ₹ amount)
  const APN_GROUPS = [
    ['Issuance', C.tags, [['iss_vc4', 'VC4 issued', 'n'], ['iss_vc20', 'VC20 issued', 'n'], ['iss_rest', 'Rest class issued', 'n'], ['iss_total', 'Total issuance', 'n']]],
    ['Replacement', C.tags, [['rep_vc4', 'Replacement VC4', 'n'], ['rep_vc20', 'Replacement VC20', 'n'], ['rep_rest', 'Replacement rest class', 'n']]],
    ['Wrong VRN', C.ded, [['wv_vc4', 'Wrong VRN VC4', 'n'], ['wv_vc20', 'Wrong VRN VC20', 'n'], ['wv_rest', 'Wrong VRN rest class', 'n']]],
    ['KYV blacklist', C.ded, [['kb_vc4', 'KYV blacklist VC4', 'n'], ['kb_vc20', 'KYV blacklist VC20', 'n'], ['kb_rest', 'KYV blacklist rest class', 'n']]],
    ['Chassis', C.tags, [['ch_vc4', 'Chassis VC4', 'n'], ['ch_vc20', 'Chassis VC20', 'n'], ['ch_rest', 'Chassis rest class', 'n']]],
    ['KYC', C.kyc, [['kyc500_n', 'KYC with 500 product', 'n'], ['kycw500_n', 'KYC without 500 product', 'n'], ['po_500', '500 product payout', 'r'], ['po_kyc', 'Normal KYC payout (non-VC4)', 'r']]],
    ['Payable tags', C.tags, [['pay_vc4', 'Payable VC4', 'n'], ['pay_vc20', 'Payable VC20', 'n'], ['pay_rest', 'Payable rest class', 'n'], ['pay_total', 'Total payable tags', 'n']]],
    ['Rates (₹ per tag)', C.kyc, [['rate_vc4', 'VC4 rate', 'r'], ['rate_vc20', 'VC20 rate', 'r'], ['rate_vc4max', 'VC4 rate with MAX issuance', 'r'], ['rate_rest', 'Rest class rate', 'r'], ['rate_kyc500', 'With 500 product rate', 'r'], ['rate_kycw500', 'Without 500 product rate', 'r']], true],
    ['MAX FASTag', C.kyc, [['max_n', 'MAX count', 'n'], ['max_rate', 'MAX rate', 'r', true], ['po_max', 'MAX payout', 'r']]],
    ['Payouts', C.earn, [['po_vc4', 'VC4 payout', 'r'], ['po_vc20', 'VC20 payout', 'r'], ['po_rest', 'Rest class payout', 'r'], ['po_total', 'Total payout', 'r'], ['po_rep_a', 'Replacement payout (VC20/VC5)', 'r'], ['po_rep_b', 'Replacement payout (VC6–VC16)', 'r'], ['salary', 'Salary per month', 'r'], ['bonus', 'Bonus / offer / incentive', 'r'], ['gross', 'Gross payout', 'r']]],
    ['Deductions', C.ded, [['tds', 'TDS @ 2%', 'r'], ['pen_wrongvrn', 'Wrong VRN penalty (₹200)', 'r'], ['pen_closure', 'Tag closure penalty', 'r'], ['bank_complaint', 'Bank complaint', 'r'], ['pen_scanned', 'Penalty – scanned tags', 'r'], ['secugen', 'Secugen device charges', 'r'], ['pen_unaffixed', 'Unaffixed tag penalty', 'r']]],
    ['Balance', C.net, [['opening', 'TL / agent opening balance', 'r'], ['final', 'Final amount (without opening)', 'r'], ['final_open', 'Final amount (with opening)', 'r'], ['payee_sum', 'TL + agents sum (w/o opening)', 'r']]]
  ];

  /** 📈 Chalu (running) mahina: MTD + run-rate se expected month-end, pichhle poore months se growth. */
  function curRows(cm) {
    if (!cm || !cm.ym || !cm.cur || (!num(cm.cur.total) && !num(cm.prev && cm.prev.total))) return null;   // profile abhi poora load nahi
    const f = cm.days / Math.max(1, cm.elapsed);
    return [['VC4', 'vc4'], ['VC20', 'vc20'], ['VC5+ (rest class)', 'rest'], ['Overall', 'total']].map(([lab, k]) => {
      const last = num(cm.prev[k]), mtd = num(cm.cur[k]), exp = Math.round(mtd * f);
      return { lab, last, mtd, exp, g: last ? ((exp - last) / last) * 100 : (exp ? null : 0) };
    });
  }
  function drawCurrent(P, spec, title) {
    const cm = spec && spec.cm, rows = curRows(cm);
    if (!rows) return;
    const cl = monTag({ ym: cm.ym }), pl = cm.last ? monTag({ ym: cm.last }) : 'last month';
    P.section(`Current month — ${cl} (running, 1–${cm.elapsed} of ${cm.days} days) vs ${pl}`, C.pay);
    const gs = (g) => (g === null ? { s: 'New ▲', c: C.earn } : { s: `${g > 0 ? '▲ +' : g < 0 ? '▼ ' : ''}${g.toFixed(1)}%`, c: g > 0 ? C.earn : g < 0 ? C.ded : MUTE });
    const gc = {};
    const body = rows.map((r, i) => { const x = gs(r.g); gc[`${i}:4`] = x.c; return [r.lab, int(r.last), int(r.mtd), int(r.exp), x.s]; });
    P.table([{ t: 'Class', w: 40 }, { t: `${pl} full month`, w: 34, a: 'r', c: C.tags }, { t: `${cl} MTD (1–${cm.elapsed})`, w: 36, a: 'r', c: C.tags }, { t: `${cl} expected (run-rate)`, w: 40, a: 'r', c: C.kyc }, { t: 'Expected growth', w: 36, a: 'r', c: C.pay }],
      body, { foot: true, title, headBg: '#92400e', cell: (ri, ci) => gc[`${ri}:${ci}`] || null });
    const bits = [];
    if (cm.mtd !== null && cm.mtd !== undefined) bits.push(`MTD vs ${pl} same days: ${cm.mtd > 0 ? '+' : ''}${cm.mtd}%`);
    if (cm.exp !== null && cm.exp !== undefined) bits.push(`Dashboard forecast vs ${pl} full month: ${cm.exp > 0 ? '+' : ''}${cm.exp}%`);
    P.text(`${bits.join('  ·  ')}${bits.length ? '  ·  ' : ''}Expected = MTD ÷ ${cm.elapsed} days × ${cm.days} days. Payout for ${cl} is not yet released.`, M, P.y, { size: 2.5, color: MUTE }); P.y += 5;
  }
  function drawMonth(P, m, spec, prev) {
    const d = m.data, t = d.totals || {}, f = d.fnf, isPayee = d.role === 'payee';
    const one = d.agents.length === 1 ? d.agents[0] : null;
    const title = `PAYSLIP · ${m.label.toUpperCase()}`;
    P.newPage(title);
    const bank = d.bank || {};
    P.section('Payee details', C.id);
    P.kv([
      ['Payee name', payeeNameOf(d, spec) || '—', C.id], ['Statement type', isPayee ? (d.agents.length > 1 ? 'TL / Payee statement' : 'Payee statement') : 'Agent statement'],
      ['Payee ID (APN)', d.payeeId], ['Payslip no.', slipNo(m, isPayee ? d.payeeId : (one ? one.agentId : d.payeeId))],
      ['TL / Payee name (sheet)', d.payeeName || '—'], ['Pay period', period(m)],
      ...(one ? [['Agent ID', one.agentId], ['New agent ID', one.newId], ['Agent name', one.name], ['User ID', one.userId], ['Agent status', one.status, /^new$/i.test(String(one.status || '').trim()) ? '#1d4ed8' : null], ['Edit remark', one.editRemark]] : []),
      ['Name as per PAN', bank.panName], ['PAN', bank.pan],
      ['Bank', bank.bank], ['IFSC', bank.ifsc], ['Account no.', bank.account], ['Agents (active / inactive)', (() => { const ia = d.agents.filter((a) => /inactive|in\s*-?active|closed|blocked|deactiv/i.test(String(a.status || ''))).length; return `${d.agents.length - ia} / ${ia}`; })()],
      ['Generated on', `${nowIst()} IST`], ['Financial year', `FY 20${fyOf(m)}`]
    ]);
    // ---- tags
    // ---- 📈 Growth: last month vs ye mahina (class-wise)
    {
      const pt = prev && prev.data ? prev.data.totals || {} : null;
      const pl = prev ? monTag(prev) : (() => { const [yy, mo] = m.ym.split('-').map(Number); return monTag({ ym: `${mo === 1 ? yy - 1 : yy}-${String(mo === 1 ? 12 : mo - 1).padStart(2, '0')}` }); })();
      const cl = monTag(m);
      P.section(`Growth — ${pl} vs ${cl}`, C.kyc);
      const g = (a, b) => { a = num(a); b = num(b); if (!a && !b) return { s: '—', c: MUTE }; if (!a) return { s: 'New ▲', c: C.earn }; const p = ((b - a) / a) * 100; return { s: `${p > 0 ? '▲ +' : p < 0 ? '▼ ' : ''}${p.toFixed(1)}%`, c: p > 0 ? C.earn : p < 0 ? C.ded : MUTE }; };
      const cls = [['VC4', 'iss_vc4', 'pay_vc4'], ['VC20', 'iss_vc20', 'pay_vc20'], ['VC5+ (rest class)', 'iss_rest', 'pay_rest'], ['Overall', 'iss_total', 'pay_total']];
      const tot = (o, k) => (k === 'iss_total' ? (num(o.iss_total) || num(o.iss_vc4) + num(o.iss_vc20) + num(o.iss_rest)) : num(o[k]));
      const gc = {};
      const rows = cls.map(([lab, ik, pk], ri) => {
        const a = pt ? tot(pt, ik) : null, b = tot(t, ik), pa = pt ? tot(pt, pk) : null, pb = tot(t, pk);
        const gi = pt ? g(a, b) : { s: 'n/a', c: MUTE }, gp = pt ? g(pa, pb) : { s: 'n/a', c: MUTE };
        gc[`${ri}:3`] = gi.c; gc[`${ri}:6`] = gp.c;
        return [lab, pt ? int(a) : '—', int(b), gi.s, pt ? int(pa) : '—', int(pb), gp.s];
      });
      P.table([{ t: 'Class', w: 34 }, { t: `Issued ${pl}`, w: 24, a: 'r', c: C.tags }, { t: `Issued ${cl}`, w: 24, a: 'r', c: C.tags }, { t: 'Issuance growth', w: 30, a: 'r', c: C.kyc }, { t: `Payable ${pl}`, w: 24, a: 'r', c: C.earn }, { t: `Payable ${cl}`, w: 24, a: 'r', c: C.earn }, { t: 'Payable growth', w: 26, a: 'r', c: C.kyc }],
        rows, { foot: true, title, cell: (ri, ci) => gc[`${ri}:${ci}`] || null });
      if (!pt) { P.text(`Previous month (${pl}) data is not in the loaded payout snapshot.`, M, P.y, { size: 2.6, color: MUTE }); P.y += 5; }
      drawCurrent(P, spec, title);
    }
    P.section('Issuance & payable tags', C.tags);
    const rate = (k) => (one ? inr(one[k]) : '');
    P.table([{ t: 'Class', w: 28 }, { t: 'Issued', w: 20, a: 'r' }, { t: 'Replacement', w: 22, a: 'r' }, { t: 'Wrong VRN', w: 21, a: 'r', c: C.ded }, { t: 'KYV blacklist', w: 24, a: 'r', c: C.ded }, { t: 'Chassis', w: 18, a: 'r' }, { t: 'Payable tags', w: 24, a: 'r', c: C.earn }, { t: one ? 'Rate / tag' : 'Amount', w: 29, a: 'r', c: C.earn }],
      [['VC4', int(t.iss_vc4), int(t.rep_vc4), int(t.wv_vc4), int(t.kb_vc4), int(t.ch_vc4), int(t.pay_vc4), one ? rate('rate_vc4') : inr(t.po_vc4)],
        ['VC20', int(t.iss_vc20), int(t.rep_vc20), int(t.wv_vc20), int(t.kb_vc20), int(t.ch_vc20), int(t.pay_vc20), one ? rate('rate_vc20') : inr(t.po_vc20)],
        ['Rest class (VC5+)', int(t.iss_rest), int(t.rep_rest), int(t.wv_rest), int(t.kb_rest), int(t.ch_rest), int(t.pay_rest), one ? rate('rate_rest') : inr(t.po_rest)],
        ['Total', int(t.iss_total || (num(t.iss_vc4) + num(t.iss_vc20) + num(t.iss_rest))), int(num(t.rep_vc4) + num(t.rep_vc20) + num(t.rep_rest)), int(num(t.wv_vc4) + num(t.wv_vc20) + num(t.wv_rest)), int(num(t.kb_vc4) + num(t.kb_vc20) + num(t.kb_rest)), int(num(t.ch_vc4) + num(t.ch_vc20) + num(t.ch_rest)), int(t.pay_total), one ? '' : inr(num(t.po_vc4) + num(t.po_vc20) + num(t.po_rest))]],
      { foot: true, title, cell: (ri, ci, v) => ((ci === 3 || ci === 4) && num(String(v).replace(/,/g, '')) > 0 ? C.ded : null) });
    // 💠 VC4 rate with MAX issuance (payout sheet column) — ek agent ka rate, team me jitne alag rate hain wo sab
    const maxRates = [...new Set((d.agents || []).map((a) => num(a.rate_vc4max)).filter((v) => v > 0))];
    const maxRateTxt = one && num(one.rate_vc4max) > 0 ? inr(one.rate_vc4max) : maxRates.length ? maxRates.map((v) => inr(v, 0)).join(' / ') : '—';
    P.kv([['KYC with 500 product', int(t.kyc500_n), C.kyc], ['KYC without 500 product', int(t.kycw500_n), C.kyc], ['MAX count', int(t.max_n), C.kyc], ['MAX payout', inr(t.po_max), C.kyc], ['VC4 rate with MAX issuance', maxRateTxt, C.kyc], ['', '']], 3);
    // 💰 v3.125.806 — rates (₹ per tag): an agent's own rates, or every different rate in the team (TL)
    {
      const rt = (k) => { if (one) return num(one[k]) > 0 ? inr(one[k]) : '—'; const v = [...new Set((d.agents || []).map((a) => num(a[k])).filter((x) => x > 0))].sort((a, b) => a - b); return v.length ? v.slice(0, 4).map((x) => inr(x, 0)).join(' / ') + (v.length > 4 ? ' …' : '') : '—'; };
      P.section(`Rates (₹ per tag)${one ? '' : ' — all rates used in this team'}`, '#0f766e');
      P.kv([['VC4 rate', rt('rate_vc4'), '#0f766e'], ['VC20 rate', rt('rate_vc20'), '#0f766e'], ['Rest class rate', rt('rate_rest'), '#0f766e'], ['VC4 rate with MAX', rt('rate_vc4max'), '#0f766e'], ['With 500 product rate', rt('rate_kyc500'), '#0f766e'], ['Without 500 product rate', rt('rate_kycw500'), '#0f766e']], 3);
    }
    // ---- earnings / deductions side by side
    const earn = [['VC4 payout', t.po_vc4], ['VC20 payout', t.po_vc20], ['Rest class payout', t.po_rest], ['MAX FASTag payout', t.po_max], ['Replacement payout (VC20/VC5)', t.po_rep_a], ['Replacement payout (VC6–VC16)', t.po_rep_b], ['Salary', t.salary], ['Bonus / offer / incentive', t.bonus]].filter(([, v]) => num(v));
    const ded = [['TDS @ 2%', t.tds], ['Wrong VRN penalty', t.pen_wrongvrn], ['Tag closure penalty', t.pen_closure], ['Bank complaint', t.bank_complaint], ['Penalty (scanned tags)', t.pen_scanned], ['Secugen device charges', t.secugen], ['Unaffixed tag penalty', t.pen_unaffixed]].filter(([, v]) => num(v));
    const earnSum = earn.reduce((s, [, v]) => s + num(v), 0), adj = Math.round((num(t.gross) - earnSum) * 100) / 100;
    if (num(t.gross) && Math.abs(adj) >= 1) earn.push(['Adjustment (as per payout sheet)', adj]);   // sheet ka gross hi final — farak saaf dikhe
    const totDed = ded.reduce((s, [, v]) => s + Math.abs(num(v)), 0);
    P.section('Earnings & deductions', C.earn);
    const n = Math.max(earn.length, ded.length, 1);
    const rows = [];
    for (let i = 0; i < n; i++) rows.push([earn[i] ? earn[i][0] : '', earn[i] ? (/^Bonus/.test(earn[i][0]) ? '+ ' : '') + inr(earn[i][1]) : '', ded[i] ? ded[i][0] : '', ded[i] ? '− ' + inr(Math.abs(num(ded[i][1]))) : '']);
    rows.push(['Gross payout', inr(t.gross), 'Total deductions', '− ' + inr(totDed)]);
    P.table([{ t: 'Earnings', w: 58, c: C.earn }, { t: 'Amount', w: 35, a: 'r', c: C.earn }, { t: 'Deductions', w: 58, c: C.ded }, { t: 'Amount', w: 35, a: 'r', c: C.ded }], rows, { foot: true, title, headBg: '#334155', cell: (ri, ci, v) => { const r = rows[ri] || []; if ((ci === 2 || ci === 3) && r[2]) return C.ded; if ((ci === 0 || ci === 1) && /^Bonus/.test(r[0] || '')) return C.earn; return null; } });
    // ---- net
    // v3.125.847 — opening balance = last month's closing balance (APN "TL/agents opening balance"). Shown as a sum that adds up:
    //   net this month + opening (± any other adjustment in the sheet) = net incl. opening (= FNF final payout).
    const net = num(t.final), open = num(t.opening), withOpen = isPayee ? (num(t.final_open) || net + open) : net;
    const adjO = Math.round((withOpen - net - open) * 100) / 100;
    const bh = isPayee && Math.abs(adjO) >= 1 ? 30 : 26;
    P.need(bh + 6, title);
    const y0 = P.y;
    P.rect(M, y0, W - 2 * M, bh, tint(C.net, 0.1), C.net); P.rect(M, y0, 1.6, bh, C.net);
    P.text('NET PAYABLE (THIS MONTH)', M + 5, y0 + 7, { size: 3, w: 800, color: C.net });
    P.text(inr(net), M + 5, y0 + 15, { size: 6.4, w: 800, color: NAVY });
    P.text(`Rupees ${words(net)} Only`, M + 5, y0 + 20.5, { size: 2.7, color: MUTE });
    const RX = W - M - 4;
    if (isPayee) {
      let ly = y0 + 7.5;
      P.text(`Net payable this month: ${inr(net)}`, RX, ly, { size: 2.9, w: 600, align: 'right' }); ly += 4.6;
      P.text(`${open < 0 ? '−' : '+'} Opening balance (last month closing): ${inr(Math.abs(open))}`, RX, ly, { size: 2.9, w: 600, align: 'right', color: open < 0 ? C.ded : INK }); ly += 4.6;
      if (Math.abs(adjO) >= 1) { P.text(`${adjO < 0 ? '−' : '+'} Other adjustment (as per payout sheet): ${inr(Math.abs(adjO))}`, RX, ly, { size: 2.9, w: 600, align: 'right', color: adjO < 0 ? C.ded : INK }); ly += 4.6; }
      P.rect(RX - 70, ly - 2.6, 70, 0.3, C.net);
      P.text(`= Net incl. opening: ${inr(withOpen)}`, RX, ly + 2.6, { size: 3.4, w: 800, align: 'right', color: C.net });
    } else {
      P.text('Opening balance is kept at payee (TL) level', RX, y0 + 9, { size: 2.9, w: 600, align: 'right', color: MUTE });
      P.text(`Payee ${d.payeeId}${num(t.payeeOpening) ? ` · opening ${inr(t.payeeOpening)}` : ''}`, RX, y0 + 14.5, { size: 2.9, w: 700, align: 'right' });
    }
    P.y = y0 + bh + 4;
    // ---- payment (FNF)
    P.section('Payment details (FNF)', C.pay);
    const st = m.status || { key: 'none', label: '—' }, sc = STATUS_COL[st.key] || MUTE;
    if (f && !isPayee) {
      P.kv([['Paid through', `${d.payeeId} · ${d.payeeName || ''}`], ['Payee payment status', st.label, sc, 'pill'], ['Amount released to payee', inr(f.releasing), C.earn], ['Payment UTR', f.utr || '—']]);
      P.text('Note: Commission for this agent is released to the payee (TL / partner) above, along with the other agents under that payee.', M, P.y, { size: 2.6, color: MUTE }); P.y += 5;
    } else if (f) {
      P.kv([
        ['Payment status', st.label, sc, 'pill'], ['Amount released', inr(f.releasing), C.earn],
        ['FNF opening', inr(f.opening)], ['FNF gross payout', inr(f.gross)],
        ['TDS (FNF)', inr(Math.abs(num(f.tds))), C.ded], ['GST', inr(f.gst)],
        ['Payout after TDS', inr(f.after_tds)], ['Final payout (FNF)', inr(f.final), C.net],
        ['Closing balance', inr(f.closing)], ['Payment UTR', f.utr || '—'],
        ['Invoice no.', f.invoice || '—'], ['Advice sent', [f.adviceSent, f.emailOn].filter(Boolean).join(' · ') || '—']
      ]);
    } else P.kv([['Payment status', 'Not available in FNF sheet for this month', MUTE], ['', '']]);
    // ---- har APN column (kuch bhi chhoote nahi)
    const src = one || t;
    const pairs = [];
    APN_GROUPS.forEach(([g, color, fields, perAgent]) => {
      if (perAgent && !one) return;                 // TL ke liye rates har agent ke alag — agent table me
      const items = fields.filter((fd) => !(fd[3] && !one)).map(([k, label, ty]) => [label, ty === 'n' ? n0(src[k]) : r2(ty === 'r' && /^(tds|pen_|bank_complaint|secugen)/.test(k) ? Math.abs(num(src[k])) : src[k]), color]);
      if (!items.length) return;
      while (pairs.length % 3) pairs.push(null);
      pairs.push({ head: g, color }, null, null);
      items.forEach((x) => pairs.push(x));
    });
    const rowsNeeded = Math.ceil(pairs.length / 3) * 6.2 + 12;
    if (P.y + Math.min(rowsNeeded, 60) > H - 18) P.newPage(title);
    P.section(`Complete APN payout sheet details${one ? '' : ' (totals of all agents)'}`, C.full);
    // null slot = khaali cell; kv ko 3 col me bharo
    const filled = pairs.map((x) => x || ['', '']);
    P.kv(filled.map((x) => (x.head ? x : (x[0] === '' ? ['', ''] : x))), 3);
    // ---- agent-wise (TL)
    if (d.agents.length > 1) {
      const inact = (a) => /in\s*-?active|inactive|closed|blocked|deactiv/i.test(String(a.status || ''));
      const act = d.agents.filter((a) => !inact(a)), ina = d.agents.filter(inact);
      if (P.y + 12 + Math.min(act.length + 2, 8) * 5.6 > H - 18) P.newPage(title);
      P.section(`Active agents — payout breakdown (${act.length} agents)`, C.agents);
      const L = act.slice().sort((a, b) => num(b.final) - num(a.final));
      P.table([{ t: '#', w: 7, a: 'r' }, { t: 'Agent name', w: 40 }, { t: 'Agent ID', w: 17 }, { t: 'Status', w: 13 }, { t: 'Issued', w: 12, a: 'r' }, { t: 'Payable', w: 13, a: 'r' }, { t: 'KYV BL', w: 11, a: 'r', c: C.ded }, { t: 'MAX', w: 9, a: 'r', c: C.kyc }, { t: 'VC4 rate', w: 13, a: 'r', c: C.kyc }, { t: 'VC4 rate (MAX)', w: 14, a: 'r', c: C.kyc }, { t: 'Payout', w: 18.5, a: 'r', c: C.earn }, { t: 'Final', w: 18.5, a: 'r', c: C.net }],
        [...L.map((a, i) => [i + 1, a.name, a.agentId, a.status || '', int(a.iss_total), int(a.pay_total), int(num(a.kb_vc4) + num(a.kb_vc20) + num(a.kb_rest)), int(a.max_n), inr(a.rate_vc4, 0), num(a.rate_vc4max) > 0 ? inr(a.rate_vc4max, 0) : '—', inr(a.po_total, 0), inr(a.final, 0)]),
          (() => { const sm = (k) => L.reduce((x, a) => x + num(a[k]), 0); return ['', 'Total (active)', '', '', int(sm('iss_total')), int(sm('pay_total')), int(sm('kb_vc4') + sm('kb_vc20') + sm('kb_rest')), int(sm('max_n')), '', '', inr(sm('po_total'), 0), inr(sm('final'), 0)]; })()],
        { foot: true, title, rh: 5.6, cell: (ri, ci, v) => (ci === 3 && /^new$/i.test(String(v).trim()) ? '#1d4ed8' : null) });
      // 🔴 Inactive agents — alag table, laal (payout sirf active ka calculate hota hai)
      if (ina.length) {
        if (P.y + 20 + Math.min(ina.length + 1, 6) * 5.6 > H - 18) P.newPage(title);
        P.section(`Inactive agents — not counted in payout (${ina.length} agents)`, C.ded);
        P.table([{ t: '#', w: 8, a: 'r' }, { t: 'Agent name', w: 46 }, { t: 'Agent ID', w: 22 }, { t: 'New agent ID', w: 24 }, { t: 'Status', w: 22 }, { t: 'Issued', w: 16, a: 'r' }, { t: 'Payable', w: 18, a: 'r' }, { t: 'Final', w: 30, a: 'r' }],
          ina.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))).map((a, i) => [i + 1, a.name, a.agentId, a.newId, a.status || 'Inactive', int(a.iss_total), int(a.pay_total), inr(a.final, 0)]),
          { title, rh: 5.6, ink: C.ded, fill: tint(C.ded, 0.06), headBg: '#991b1b' });
        P.text('Inactive agents are listed for reference only — commission is calculated for active agents.', M, P.y, { size: 2.6, color: C.ded }); P.y += 5;
      }
    }
  }
  function drawSummary(P, sel, spec) {
    P.newPage('PAYOUT SUMMARY');
    const d0 = sel[0].data, bank = d0.bank || {};
    P.section('Payee details', C.id);
    P.kv([['Payee name', payeeNameOf(d0, spec), C.id], ['Payee ID (APN)', d0.payeeId], ['Name as per PAN', bank.panName], ['PAN', bank.pan], ['Bank', bank.bank], ['Account no.', bank.account], ['Months included', String(sel.length)], ['Generated on', `${nowIst()} IST`]]);
    P.section('Month-wise summary', C.sum);
    let g = 0, td = 0, nt = 0, rl = 0;
    const rows = sel.map((m) => { const t = m.data.totals, f = m.data.fnf; g += num(t.gross); td += Math.abs(num(t.tds)); nt += num(t.final); const own = m.data.role === 'payee'; rl += f && own ? num(f.releasing) : 0; return [m.label, int(t.pay_total), inr(t.gross), inr(Math.abs(num(t.tds))), inr(t.final), own ? inr(t.opening) : 'TL level', own ? inr(num(t.final_open) || num(t.final) + num(t.opening)) : inr(t.final), f ? (own ? inr(f.releasing) : 'via TL') : '—', f ? (f.remark || '—') : 'Not in FNF', f && f.utr ? f.utr : '']; });
    rows.push(['Total', int(sel.reduce((s, m) => s + num(m.data.totals.pay_total), 0)), inr(g), inr(td), inr(nt), '', '', inr(rl), '', '']);
    P.table([{ t: 'Month', w: 19 }, { t: 'Payable tags', w: 13, a: 'r', c: C.tags }, { t: 'Gross', w: 20, a: 'r', c: C.earn }, { t: 'TDS', w: 15, a: 'r', c: C.ded }, { t: 'Net payable', w: 20, a: 'r', c: C.net }, { t: 'Opening', w: 19, a: 'r', c: C.net }, { t: 'Net incl. opening', w: 20, a: 'r', c: C.net }, { t: 'Released', w: 19, a: 'r', c: C.earn }, { t: 'Status', w: 21, c: C.pay }, { t: 'UTR', w: 20 }], rows, { foot: true, title: 'PAYOUT SUMMARY' });
    P.text(`Total net payable for the selected period: ${inr(nt)} (Rupees ${words(nt)} Only)`, M, P.y + 2, { size: 3, w: 700, color: C.net }); P.y += 6;
    P.y += 2; drawCurrent(P, spec, 'PAYOUT SUMMARY');
  }
  /** File name: APN_IDFC Payout FYR-26-27_Oct'26 - NAME.pdf */
  function fileName(sel, spec) {
    const name = String(payeeNameOf(sel[0].data, spec) || 'Payee').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    const ord = sel.slice().sort((a, b) => a.ym.localeCompare(b.ym));
    const fys = [...new Set(ord.map(fyOf))].join(' & ');
    const mon = ord.length > 1 ? `${monTag(ord[0])} to ${monTag(ord[ord.length - 1])}` : monTag(ord[0]);
    return `APN_IDFC Payout FYR-${fys.replace(/-/g, '\u2215')}_${mon} - ${name}.pdf`;   // ∕ (division slash) — "/" file naam me allowed nahi, ye bilkul "/" jaisa dikhta hai
  }
  /** Seedha isi naam se save (site ka generic downloader naam badal deta tha). */
  function saveAs(blob, name) {
    try { if (FF.util && FF.util.downloadStatus) FF.util.downloadStatus('Downloading…', name, false); } catch { /* optional */ }
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener'; document.body.appendChild(a);
    try { a.click(); } finally { setTimeout(() => { try { a.remove(); } catch { /* */ } try { URL.revokeObjectURL(url); } catch { /* */ } }, 8000); }
  }
  // ---------------------------------------------------------------- Excel (APN format, account details ke bina)
  const XL_ID = [['agentId', 'Agent ID'], ['newId', 'New Agent ID'], ['name', 'Agent Name'], ['userId', 'User ID'], ['payeeId', 'Agent/TL ID'], ['status', 'Agent Status'], ['payeeName', 'Agent/TL Name']];
  const XL_HEAD = { Issuance: 'hBlue', Replacement: 'hBlue', 'Wrong VRN': 'hRed', 'KYV blacklist': 'hRed', Chassis: 'hBlue', KYC: 'hTeal', 'Payable tags': 'hGreen', 'Rates (₹ per tag)': 'hTeal', 'MAX FASTag': 'hTeal', Payouts: 'hGreen', Deductions: 'hRed', Balance: 'hPurple' };
  function xlCols() {
    const cols = XL_ID.map(([k, h]) => ({ k, h, hs: 'hSlate', t: 's' }));
    APN_GROUPS.forEach(([g, , fields]) => fields.forEach(([k, label, ty]) => cols.push({ k, h: label, hs: XL_HEAD[g] || 'hSlate', t: ty, g })));
    cols.push({ k: 'editRemark', h: 'Edit Remark', hs: 'hSlate', t: 's' });
    return cols;
  }
  const isInact = (a) => /inactive|in\s*-?active|closed|blocked|deactiv/i.test(String(a.status || ''));
  function xlMonthSheet(m) {
    const d = m.data, cols = xlCols();
    const act = d.agents.filter((a) => !isInact(a)).sort((a, b) => num(b.final) - num(a.final)), ina = d.agents.filter(isInact);
    const agentView = d.role !== 'payee';   // agent statement: the TL's opening is not this agent's money
    const val = (a, c) => {
      if (agentView && c.k === 'opening') return 0;
      if (agentView && c.k === 'final_open') return num(a.final);
      return c.t === 's' ? (a[c.k] == null ? '' : String(a[c.k])) : (a[c.k] == null || a[c.k] === '' ? 0 : num(a[c.k]));
    };
    const rows = [...act, ...ina].map((a) => cols.map((c) => val(a, c)));
    // v3.125.847 — totals over ALL rows (inactive rows carry the TL opening sometimes); "TL + agents sum" is repeated per row → shown once
    const tot = cols.map((c, i) => (i === 0 ? 'TOTAL' : i === 2 ? `${act.length} active · ${ina.length} inactive` : (c.t === 's' || /^rate_|max_rate/.test(c.k) ? '' : c.k === 'payee_sum' ? num(d.totals && d.totals.payee_sum) : Math.round(d.agents.reduce((x, a) => x + num(val(a, c)), 0) * 100) / 100)));
    rows.push(tot);
    const nAct = act.length, nRows = rows.length;
    return {
      name: `${monTag(m)}`.replace("'", ' '), header: cols.map((c) => c.h), rows,
      headStyleOf: (ci) => cols[ci].hs,
      styleOf: (ri, ci) => {
        const c = cols[ci];
        if (ri === nRows - 1) return c.t === 'r' ? 'totAmt' : 'rowTotal';
        if (ri >= nAct) return c.t === 'r' ? 'inactAmt' : c.t === 'n' ? 'inactNum' : 'inact';
        const z = ri % 2 === 1;
        if (c.k === 'status' && /^new$/i.test(String(rows[ri][ci] || '').trim())) return z ? 'zebNew' : 'newSt';
        if (c.k === 'final' || c.k === 'final_open') return 'pAmt';
        if (c.k === 'gross' || c.k === 'po_total') return 'gAmt';
        if (c.g === 'Deductions' && c.t === 'r') return 'rAmt';
        if (c.t === 'r') return z ? 'zebAmt' : 'amt';
        if (c.t === 'n') return z ? 'zebNum' : 'num';
        return z ? 'zeb' : '';
      }
    };
  }
  function xlSummary(sel, spec, all) {
    const pool = (all || sel).filter((m) => m && m.data).slice().sort((x, y) => y.ym.localeCompare(x.ym));
    const rows = sel.map((m) => {
      const t = m.data.totals, f = m.data.fnf, own = m.data.role === 'payee';
      return [m.label, payeeNameOf(m.data, spec), m.data.payeeId, num(t.iss_total), num(t.pay_total), num(t.gross), Math.abs(num(t.tds)), num(t.final), num(t.opening), num(t.final_open), f && own ? num(f.releasing) : '', f ? (f.remark || '') : 'Not in FNF', f && f.utr ? f.utr : ''];
    });
    const sum = (i) => Math.round(rows.reduce((x, r) => x + (typeof r[i] === 'number' ? r[i] : 0), 0) * 100) / 100;
    rows.push(['TOTAL', '', '', sum(3), sum(4), sum(5), sum(6), sum(7), '', '', sum(10), '', '']);
    const nMain = rows.length;
    // ---- 📈 Growth — alag table (summary ke niche): before-last → last (payout sheet) → current (running, expected)
    const W = 13, blank = () => Array(W).fill('');
    const tv = (t, k) => (k === 'total' ? (num(t.iss_total) || num(t.iss_vc4) + num(t.iss_vc20) + num(t.iss_rest)) : num(t[`iss_${k}`]));
    const gr = (a, b) => (a ? Math.round(((b - a) / a) * 10000) / 10000 : '');
    const last = pool[0], prev = pool[1], cm = spec && spec.cm, cr = curRows(cm);
    const gStyle = {};      // `${ri}:${c}` → style
    if (last) {
      rows.push(blank());
      const sec = blank(); sec[0] = '📈 GROWTH — issuance by class'; rows.push(sec); gStyle[`${rows.length - 1}:*`] = 'section';
      const ln = monTag(last), pn = prev ? monTag(prev) : '', cn = cm && cm.ym ? monTag({ ym: cm.ym }) : '';
      const head = ['Class', pn ? `${pn} issued` : '—', `${ln} issued`, pn ? `Growth ${pn} → ${ln}` : 'Growth', ...(cr ? [`${cn} MTD (1–${cm.elapsed})`, `${cn} expected (${cm.days} days)`, `Growth ${ln} → ${cn} (expected)`] : []), ...Array(W).fill('')].slice(0, W);
      rows.push(head); const hr = rows.length - 1;
      const hcol = ['hSlate', 'hBlue', 'hBlue', 'hTeal', 'hAmber', 'hAmber', 'hTeal'];
      head.forEach((h, c) => { if (h) gStyle[`${hr}:${c}`] = hcol[c] || 'hSlate'; });
      [['VC4', 'vc4'], ['VC20', 'vc20'], ['VC5+ (rest class)', 'rest'], ['Overall', 'total']].forEach(([lab, k], i) => {
        const r = blank();
        const a = prev ? tv(prev.data.totals, k) : '', b = tv(last.data.totals, k);
        r[0] = lab; r[1] = a; r[2] = b; r[3] = prev ? gr(a, b) : '';
        if (cr) { const c = cr[i]; r[4] = c.mtd; r[5] = c.exp; r[6] = c.g === null ? '' : Math.round(c.g * 100) / 10000; }
        rows.push(r);
        const ri = rows.length - 1, tot = k === 'total';
        [0, 1, 2, 4, 5].forEach((c) => { gStyle[`${ri}:${c}`] = c === 0 ? (tot ? 'rowTotal' : 'label') : (tot ? 'curNum' : (i % 2 ? 'zebNum' : 'num')); });
        [3, 6].forEach((c) => { const v = r[c]; gStyle[`${ri}:${c}`] = v === '' ? (tot ? 'rowTotal' : '') : v > 0 ? 'pUp' : v < 0 ? 'pDown' : 'pFlat'; });
      });
      if (cr && (cm.mtd != null || cm.exp != null)) {
        const note = blank();
        note[0] = `Dashboard: MTD vs ${ln} same days ${cm.mtd != null ? `${cm.mtd > 0 ? '+' : ''}${cm.mtd}%` : '—'} · forecast vs ${ln} full month ${cm.exp != null ? `${cm.exp > 0 ? '+' : ''}${cm.exp}%` : '—'} · Expected = MTD ÷ ${cm.elapsed} × ${cm.days} days`;
        rows.push(note); gStyle[`${rows.length - 1}:0`] = 'flat';
      }
    }
    const H = ['Month', 'Payee Name', 'Payee ID (APN)', 'Total Issuance', 'Payable Tags', 'Gross Payout', 'TDS', 'Net Payable', 'Opening Balance', 'Net incl. Opening', 'Released (FNF)', 'Payment Status', 'Payment UTR'];
    const hs = ['hSlate', 'hSlate', 'hSlate', 'hBlue', 'hGreen', 'hGreen', 'hRed', 'hPurple', 'hPurple', 'hPurple', 'hGreen', 'hAmber', 'hSlate'];
    return { name: 'Summary', header: H, rows, filterRows: nMain + 1, headStyleOf: (c) => hs[c], styleOf: (ri, c, v) => {
      if (ri >= nMain) { const st = gStyle[`${ri}:${c}`] || gStyle[`${ri}:*`]; return st || ''; }
      if (ri === nMain - 1) return c >= 5 ? 'totAmt' : 'rowTotal';
      if (c === 11) return /hold/i.test(v) ? 'down' : /processing|pending/i.test(v) ? 'total' : /processed|paid|released/i.test(v) ? 'up' : '';
      if (c === 7) return 'pAmt'; if (c === 6) return 'rAmt';
      if (c >= 5 && c <= 10) return ri % 2 ? 'zebAmt' : 'amt';
      if (c === 3 || c === 4) return ri % 2 ? 'zebNum' : 'num';
      return ri % 2 ? 'zeb' : '';
    } };
  }
  async function downloadExcel(spec, sel, mode, all) {
    if (!FF.xlsx && FF.lazy && FF.lazy.inject) await FF.lazy.inject('xlsx');
    if (!FF.xlsx) throw new Error('Excel module did not load');
    const xname = (ms) => fileName(ms, spec).replace(/\.pdf$/, '.xlsx');
    if (mode === 'separate') {
      for (const m of sel) { saveAs(FF.xlsx.build([xlSummary([m], spec, all), xlMonthSheet(m)]), xname([m])); await new Promise((r) => setTimeout(r, 700)); }
      return;
    }
    const ord = sel.slice().sort((a, b) => b.ym.localeCompare(a.ym));
    saveAs(FF.xlsx.build([xlSummary(ord, spec, all), ...ord.map(xlMonthSheet)]), xname(sel));
  }
  // ---------------------------------------------------------------- 👁 View (without download) — v3.125.280
  const XL_CSS = {
    hRed: 'background:#dc2626;color:#fff', hGreen: 'background:#16a34a;color:#fff', hBlue: 'background:#2563eb;color:#fff', hTeal: 'background:#0d9488;color:#fff',
    hSlate: 'background:#475569;color:#fff', hAmber: 'background:#d97706;color:#fff', hPurple: 'background:#0f766e;color:#fff',
    zeb: 'background:#f8fafc', zebNum: 'background:#f8fafc', zebAmt: 'background:#f8fafc', rowTotal: 'background:#e5e7eb;font-weight:800', totAmt: 'background:#e5e7eb;font-weight:800',
    inact: 'background:#fef2f2;color:#b91c1c', inactNum: 'background:#fef2f2;color:#b91c1c', inactAmt: 'background:#fef2f2;color:#b91c1c',
    newSt: 'color:#2563eb;font-weight:800', zebNew: 'background:#f8fafc;color:#2563eb;font-weight:800',
    pUp: 'background:#ecfdf5;color:#15803d;font-weight:700', pDown: 'background:#fef2f2;color:#b91c1c;font-weight:700', pFlat: 'color:#64748b',
    gAmt: 'background:#ecfdf5;color:#15803d', rAmt: 'background:#fef2f2;color:#b91c1c', pAmt: 'background:#e0f2fe;color:#1e3a8a;font-weight:800',
    label: 'background:#f0f9ff;font-weight:700', section: 'background:#dbeafe;font-weight:800', curNum: 'background:#dbeafe;font-weight:800', flat: 'color:#64748b',
    up: 'background:#ecfdf5;color:#15803d', down: 'background:#fef2f2;color:#b91c1c', total: 'background:#fff7ed;color:#c2410c'
  };
  const MONEY_ST = /amt$|Amt$/i, PCT_ST = /^p(Up|Down|Flat)$/;
  function sheetHtml(sh) {
    const head = (sh.header || []).map((h, c) => `<th style="${XL_CSS[(sh.headStyleOf && sh.headStyleOf(c)) || 'hSlate'] || XL_CSS.hSlate}">${esc(h)}</th>`).join('');
    const body = (sh.rows || []).map((row, ri) => `<tr>${row.map((v, c) => {
      const st = (sh.styleOf && sh.styleOf(ri, c, v)) || '';
      let t = v == null ? '' : v;
      if (typeof v === 'number') t = PCT_ST.test(st) ? `${(v * 100).toFixed(1)}%` : MONEY_ST.test(st) ? `₹${v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : v.toLocaleString('en-IN');
      return `<td style="${XL_CSS[st] || ''}${typeof v === 'number' ? ';text-align:right' : ''}">${esc(String(t))}</td>`;
    }).join('')}</tr>`).join('');
    return `<div class="ps-xv-wrap"><table class="ps-xv"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
  function viewer(title, html, onDl) {
    let ov = document.getElementById('ps-view');
    if (!ov) { ov = document.createElement('div'); ov.id = 'ps-view'; document.body.appendChild(ov); }
    if (!document.getElementById('ps-view-css')) {
      const st = document.createElement('style'); st.id = 'ps-view-css';
      st.textContent = `#ps-view{position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,.62);display:flex;align-items:stretch;justify-content:center;padding:18px}
        #ps-view[hidden]{display:none}#ps-view .psv-box{background:var(--card,#fff);border-radius:16px;width:min(1200px,100%);display:flex;flex-direction:column;overflow:hidden;box-shadow:0 30px 60px -20px rgba(0,0,0,.5)}
        #ps-view .psv-h{display:flex;gap:8px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line,#e5e7eb)}#ps-view .psv-h b{flex:1}
        #ps-view .psv-b{overflow:auto;padding:14px;background:#e2e8f0}#ps-view .psv-b canvas{display:block;width:min(820px,100%);height:auto;margin:0 auto 14px;background:#fff;box-shadow:0 6px 18px -8px rgba(0,0,0,.4);border-radius:4px}
        #ps-view .psv-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px}#ps-view .psv-tabs button{border:0;border-radius:999px;padding:6px 12px;font-weight:700;cursor:pointer;background:#fff}#ps-view .psv-tabs button.on{background:#1d4ed8;color:#fff}
        .ps-xv-wrap{overflow:auto;background:#fff;border-radius:8px;max-height:70vh}.ps-xv{border-collapse:collapse;font-size:12px;white-space:nowrap}.ps-xv th,.ps-xv td{border:1px solid #e2e8f0;padding:5px 8px}.ps-xv thead th{position:sticky;top:0;z-index:1}`;
      document.head.appendChild(st);
    }
    ov.innerHTML = `<div class="psv-box"><div class="psv-h"><b>${esc(title)}</b><button type="button" class="btn small primary" data-psv-dl>⬇ Download</button><button type="button" class="btn small" data-psv-x>✕ Close</button></div><div class="psv-b"></div></div>`;
    const b = ov.querySelector('.psv-b');
    if (typeof html === 'string') b.innerHTML = html; else b.appendChild(html);
    ov.hidden = false;
    ov.onclick = (e) => {
      if (e.target === ov || e.target.closest('[data-psv-x]')) { ov.hidden = true; ov.innerHTML = ''; return; }
      if (e.target.closest('[data-psv-dl]') && onDl) onDl();
      const tb = e.target.closest('[data-psv-tab]');
      if (tb) { ov.querySelectorAll('[data-psv-tab]').forEach((x) => x.classList.toggle('on', x === tb)); ov.querySelectorAll('[data-psv-sheet]').forEach((x) => { x.hidden = x.dataset.psvSheet !== tb.dataset.psvTab; }); }
    };
    return ov;
  }
  async function view(spec, sel, fmt, company, all) {
    const ord = sel.slice().sort((a, b) => b.ym.localeCompare(a.ym));
    if (fmt === 'xlsx') {
      const sheets = [xlSummary(ord, spec, all), ...ord.map(xlMonthSheet)];
      const tabs = `<div class="psv-tabs">${sheets.map((sh, i) => `<button type="button" data-psv-tab="${i}" class="${i ? '' : 'on'}">${esc(sh.name)}</button>`).join('')}</div>`;
      const html = tabs + sheets.map((sh, i) => `<div data-psv-sheet="${i}"${i ? ' hidden' : ''}>${sheetHtml(sh)}</div>`).join('');
      viewer(`📊 Excel view — ${fileName(sel, spec).replace(/\.pdf$/, '.xlsx')}`, html, () => downloadExcel(spec, sel, 'combined', all));
      return;
    }
    if (!FF.pdf && FF.lazy && FF.lazy.need) await FF.lazy.need('pdf').catch(() => {});
    if (!FF.pdf || !FF.pdf.page) throw new Error('PDF module did not load — refresh the page');
    const prevOf = (m) => { const [y, mo] = m.ym.split('-').map(Number); const pd = new Date(Date.UTC(y, mo - 2, 1)); const pym = `${pd.getUTCFullYear()}-${String(pd.getUTCMonth() + 1).padStart(2, '0')}`; return (all || sel).find((x) => x.ym === pym && x.data) || null; };
    const P = pager(company || COMPANY);
    if (sel.length > 1) drawSummary(P, sel, spec);
    sel.forEach((m) => drawMonth(P, m, spec, prevOf(m)));
    const blob = P.finish(`${company || COMPANY} · Confidential — for the named payee only`);
    const frag = document.createDocumentFragment();
    P.canvases().forEach((c) => frag.appendChild(c));
    viewer(`📄 PDF view — ${fileName(sel, spec)}`, frag, () => saveAs(blob, fileName(sel, spec)));
  }
  async function download(spec, sel, mode, company, all) {
    const prevOf = (m) => { const [y, mo] = m.ym.split('-').map(Number); const pd = new Date(Date.UTC(y, mo - 2, 1)); const pym = `${pd.getUTCFullYear()}-${String(pd.getUTCMonth() + 1).padStart(2, '0')}`; return (all || sel).find((x) => x.ym === pym && x.data) || null; };
    if (!FF.pdf && FF.lazy && FF.lazy.need) await FF.lazy.need('pdf').catch(() => {});
    if (!FF.pdf || !FF.pdf.page) throw new Error('PDF module did not load — refresh the page');
    const foot = `${company || COMPANY} · Confidential — for the named payee only`;
    if (mode === 'separate') {
      for (const m of sel) {
        const P = pager(company || COMPANY); drawMonth(P, m, spec, prevOf(m));
        saveAs(P.finish(foot), fileName([m], spec));
        await new Promise((r) => setTimeout(r, 700));
      }
      return;
    }
    const P = pager(company || COMPANY);
    if (sel.length > 1) drawSummary(P, sel, spec);
    sel.forEach((m) => drawMonth(P, m, spec, prevOf(m)));
    saveAs(P.finish(foot), fileName(sel, spec));
  }

  // ---------------------------------------------------------------- 🧾 FNF payment status (Home · Smart Notification Center)
  const PST = [
    { key: 'hold', label: 'Hold', icon: '⛔', color: '#dc2626', test: (r) => /hold/i.test(r) },
    { key: 'missing', label: 'Account details missing', icon: '🏦', color: '#ea580c', test: (r) => /account|bank|detail|missing|kyc|pan/i.test(r) },
    { key: 'neg', label: 'Negative', icon: '➖', color: '#9f1225', test: (r) => /negative|neg\b/i.test(r) },
    { key: 'proc', label: 'Processing', icon: '⏳', color: '#d97706', test: (r) => /processing|pending|in\s*process|under/i.test(r) },
    { key: 'processed', label: 'Processed', icon: '✅', color: '#0d9488', test: (r) => /processed/i.test(r) },
    { key: 'paid', label: 'Paid', icon: '💸', color: '#16a34a', test: (r) => /paid|released|done|success/i.test(r) },
    { key: 'blank', label: 'No remark', icon: '❔', color: '#64748b', test: (r) => !String(r || '').trim() },
    { key: 'other', label: 'Other', icon: '•', color: '#475569', test: () => true }
  ];
  const pstOf = (remark) => PST.find((x) => x.test(String(remark || '').trim())) || PST[PST.length - 1];
  /** Latest (ya diye) months ke FNF rows → status-wise counts. */
  async function payStatus(tab) {
    const S = await getSnap();
    if (!S || S.empty || !S.months || !S.months.length) return null;
    const m = (tab && S.months.find((x) => x.tab === tab)) || S.months[0];
    const groups = {};
    (m.fnf.rows || []).forEach((r) => { const st = pstOf(r.remark); (groups[st.key] = groups[st.key] || []).push(r); });
    return { tab: m.tab, label: m.label, months: S.months.map((x) => ({ tab: x.tab, label: x.label })), groups, total: (m.fnf.rows || []).length, at: S.at };
  }
  function payChipHtml(d) {
    if (!d) return '';
    const amt = (rows) => rows.reduce((s, r) => s + num(r.releasing || r.final), 0);
    const pills = PST.filter((x) => d.groups[x.key] && d.groups[x.key].length).map((x) => {
      const rows = d.groups[x.key];
      return `<button type="button" class="sc-pill sc-pay-pill" data-pay-st="${x.key}" style="--pc:${x.color}" title="${esc(x.label)} — ${rows.length} payees · ${inr(amt(rows), 0)} · click = table + CSV"><span>${x.icon}</span><b>${rows.length}</b> ${esc(x.label)} <i>›</i></button>`;
    }).join('');
    return `<div class="sc-chip sc-pay"><div class="sc-chip-t">💰 Payout status · ${esc(d.label)} <small>FNF remark · ${d.total} payees</small></div><div class="sc-seg sc-pay-seg">${pills}</div></div>`;
  }
  const CSV_COLS = [['payeeId', 'Payee ID'], ['tlName', 'TL / Payee name'], ['agentName', 'Agent name'], ['opening', 'Opening'], ['gross', 'Gross payout'], ['tds', 'TDS'], ['gst', 'GST'], ['after_tds', 'Payout after TDS'], ['final', 'Final payout'], ['closing', 'Closing balance'], ['releasing', 'Releasing amount'], ['remark', 'Remark'], ['utr', 'Payment UTR'], ['bank', 'Bank'], ['ifsc', 'IFSC'], ['account', 'Account (masked)'], ['invoice', 'Invoice']];
  async function openPayStatus(key, tab) {
    let d = await payStatus(tab);
    if (!d) { if (FF.util && FF.util.toast) FF.util.toast('Payout data did not load — Home par 💰 Payout refresh dabao', 'warn'); return; }
    let ov = document.getElementById('ps-status');
    if (!ov) { ov = document.createElement('div'); ov.id = 'ps-status'; ov.className = 'ops-ov'; document.body.appendChild(ov); }
    const st = { key, q: '' };
    const rowsOf = () => {
      const base = st.key === 'all' ? Object.values(d.groups).flat() : (d.groups[st.key] || []);
      const q = st.q.trim().toLowerCase();
      return (q ? base.filter((r) => [r.payeeId, r.tlName, r.agentName, r.nameId, r.remark].join(' ').toLowerCase().includes(q)) : base).slice().sort((a, b) => num(b.releasing || b.final) - num(a.releasing || a.final));
    };
    const paint = () => {
      const meta = PST.find((x) => x.key === st.key) || { label: 'All', color: '#1d4ed8', icon: '📋' };
      const rows = rowsOf();
      const sum = (k) => rows.reduce((s, r) => s + num(r[k]), 0);
      const tabs = [{ key: 'all', label: 'All', icon: '📋', color: '#1d4ed8', n: d.total }, ...PST.filter((x) => d.groups[x.key] && d.groups[x.key].length).map((x) => ({ ...x, n: d.groups[x.key].length }))];
      ov.innerHTML = `<div class="ops-tower ps-st-box" style="--pc:${meta.color}"><div class="ops-tw-h"><b>${meta.icon} ${esc(meta.label)} · ${esc(d.label)} <small class="dim">(${rows.length} payees)</small></b><button type="button" class="ops-x" data-pst-x>✕</button></div>
        <div class="ps-st-bar"><select class="input" data-pst-month>${d.months.map((m) => `<option value="${esc(m.tab)}"${m.tab === d.tab ? ' selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
          <input class="input" data-pst-q placeholder="Search payee / TL / agent / remark…" value="${esc(st.q)}">
          <button type="button" class="btn sm primary" data-pst-csv>⬇ CSV</button></div>
        <div class="ps-st-tabs">${tabs.map((x) => `<button type="button" class="ps-st-tab${x.key === st.key ? ' on' : ''}" data-pst-tab="${x.key}" style="--pc:${x.color}">${x.icon} ${esc(x.label)} <b>${x.n}</b></button>`).join('')}</div>
        <div class="ps-st-sum"><span>Final payout <b>${inr(sum('final'), 0)}</b></span><span>Releasing <b>${inr(sum('releasing'), 0)}</b></span><span>Gross <b>${inr(sum('gross'), 0)}</b></span><span>Closing <b>${inr(sum('closing'), 0)}</b></span></div>
        <div class="ps-st-scroll"><table class="ps-st-tbl"><thead><tr><th>#</th><th>Payee ID</th><th>TL / Payee</th><th class="num">Opening</th><th class="num">Gross</th><th class="num">TDS</th><th class="num">Final payout</th><th class="num">Closing</th><th class="num">Releasing</th><th>Remark</th><th>UTR</th></tr></thead><tbody>
        ${rows.map((r, i) => { const s2 = pstOf(r.remark); return `<tr><td class="dim">${i + 1}</td><td><a href="#/masterSearch?q=${encodeURIComponent(r.tlName || r.agentName || r.payeeId)}&id=${encodeURIComponent(r.payeeId)}&ch=ff" data-pst-go>${esc(r.payeeId)}</a></td><td><b>${esc(r.tlName || r.agentName || '')}</b>${r.agentName && r.agentName !== r.tlName ? `<br><small class="dim">${esc(r.agentName)}</small>` : ''}</td><td class="num">${inr(r.opening, 0)}</td><td class="num">${inr(r.gross, 0)}</td><td class="num neg">${inr(Math.abs(num(r.tds)), 0)}</td><td class="num fin">${inr(r.final, 0)}</td><td class="num">${inr(r.closing, 0)}</td><td class="num rel">${inr(r.releasing, 0)}</td><td><span class="ps-st-chip" style="--pc:${s2.color}">${esc(r.remark || '—')}</span></td><td class="dim">${esc(r.utr || '')}</td></tr>`; }).join('') || '<tr><td colspan="11" class="dim">No payee</td></tr>'}
        </tbody><tfoot><tr><td></td><td>Total</td><td>${rows.length} payees</td><td class="num">${inr(sum('opening'), 0)}</td><td class="num">${inr(sum('gross'), 0)}</td><td class="num">${inr(Math.abs(sum('tds')), 0)}</td><td class="num">${inr(sum('final'), 0)}</td><td class="num">${inr(sum('closing'), 0)}</td><td class="num">${inr(sum('releasing'), 0)}</td><td></td><td></td></tr></tfoot></table></div></div>`;
    };
    paint(); ov.hidden = false;
    ov.onclick = async (e) => {
      if (e.target === ov || e.target.closest('[data-pst-x]') || e.target.closest('[data-pst-go]')) { ov.hidden = true; return; }
      const t = e.target.closest('[data-pst-tab]'); if (t) { st.key = t.dataset.pstTab; paint(); return; }
      if (e.target.closest('[data-pst-csv]')) {
        const rows = rowsOf();
        const name = `FNF payout ${d.label} - ${(PST.find((x) => x.key === st.key) || { label: 'All' }).label}.csv`;
        const body = rows.map((r) => CSV_COLS.map(([k]) => (k === 'tds' ? Math.abs(num(r[k])) : (r[k] == null ? '' : r[k]))));
        if (FF.util && FF.util.downloadCsv) FF.util.downloadCsv(name, CSV_COLS.map(([, h]) => h), body);
      }
    };
    ov.oninput = (e) => { if (e.target.matches('[data-pst-q]')) { st.q = e.target.value; const pos = e.target.selectionStart; paint(); const i = ov.querySelector('[data-pst-q]'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch { /* */ } } } };
    ov.onchange = async (e) => { if (e.target.matches('[data-pst-month]')) { d = await payStatus(e.target.value); paint(); } };
  }

  /** 🏦 v3.125.413 — Profile section ke liye: snapshot se (instant) masked bank details + har months "max rate" (max_n tags · po_max ₹). */
  async function infoFor(spec) {
    if (!canSee()) return null;
    const S = await getSnap(); if (!S || S.empty) return null;
    await loadCore();
    const want = { ids: (spec && spec.ids) || [], name: (spec && spec.name) || '' };
    let bank = null, role = '', payee = '';
    const maxes = [];
    for (const m of S.months || []) {
      let data = null; try { data = core.matchMonth(m.apn, m.fnf, want); } catch { data = null; }
      if (!data) continue;
      if (!bank && data.bank && (data.bank.bank || data.bank.account || data.bank.ifsc)) bank = data.bank;
      if (!role) { role = data.role; payee = `${data.payeeId || ''} ${data.payeeName || ''}`.trim(); }
      const t = data.totals || {};
      const rates = (data.agents || []).filter((r) => /^active$/i.test(String(r.status || '').trim())).map((r) => Number(r.rate_vc4max) || 0).filter((v) => v > 0);   // sirf ACTIVE agents ka rate   // sheet column "VC4 Rate With Max Issuance"
      const vc4max = rates.length ? Math.max(...rates) : 0;
      // 🔎 v3.125.472 — TL ke liye pehle sirf sabse bada rate dikhta tha (1 agent ka ₹150 poori team ka lagta tha) → sabse common rate + kitne agents bhi
      const cnt = {}; rates.forEach((v) => { cnt[v] = (cnt[v] || 0) + 1; });
      const mode = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      maxes.push({ label: m.label, vc4max, vc4maxN: rates.filter((v) => v === vc4max).length, vc4mode: Number(mode) || 0, vc4modeN: cnt[mode] || 0, vc4n: rates.length, n: Number(t.max_n) || 0, amt: Number(t.po_max) || 0 });
    }
    return { bank, role, payee, maxes: maxes.slice(0, 3), at: S.at };
  }
  /** background warm-up: fetch the payout copy once so the first search shows payout at once */
  function warm() { if (!canSee() || snap || snapP) return; getSnap().catch(() => {}); }
  FF.payslip = { warm, _test: { pager, drawMonth, drawSummary, xlSummary, xlMonthSheet }, infoFor, canSee, payStatus, payChipHtml, openPayStatus, xlSummary, curRows, boxHtml, fill, openPicker, download, downloadExcel, xlMonthSheet, words, idsOf, refresh, fyTotal, status, getSnap, fileName, payeeNameOf };
})(window.FF);
