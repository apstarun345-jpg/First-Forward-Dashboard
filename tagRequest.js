/* 🏷️ IDFC AGENTS TAG REQUEST (v3.25 → v3.38) — panel ka option + bina login employee link.
 *
 * v3.30 flow (employee link /tag-request aur login form — dono same):
 *   1. 👤 Employee      — upar sirf EMPLOYEE ka naam (office wala jo request laga raha hai).
 *   2. 🧑 Agent blocks  — har agent ka: naam/ID search (agents + TL dropdown, ID/TL/channel auto),
 *                          📱 mobile · 🏠 full address · 📮 pincode · class-wise qty (VERTICAL list:
 *                          VC4·VC5·VC6·VC7·VC12·VC16). "➕ Add new agent" se naya block. Agent ne
 *                          employee se tag maange → employee uski request yahan bharta hai.
 *   3. 📤 Submit        — system chup-chaap sheet data check karta hai (stock / last month / MTD —
 *                          VC4+VC20 aur VC5+ alag) aur snapshot saath bhejta hai. Server HAR AGENT
 *                          ki alag request banata hai (apna ID / status / edit / label).
 *   4. 🔎 Status        — employee link par agent ke MOBILE number (ya Request ID) se status.
 *   5. 📥 Tag Requests  — admin: har request EK ROW me (koi "Kholo" nahi) — stock total + 🚗/🚚,
 *                          last month, current MTD, run rate, expected, growth %, suggested qty (after
 *                          stock + without stock deduction), GV/FF/both filter, requested qty (class-wise
 *                          ✏️ edit wahin), ✅ approve, address. Upar ☑ select →
 *                          🖨️ Print selected (har request ka label sirf EK baar), ✅ Approve, ⬇ CSV.
 *   6. ⚙️ Link & Sheet  — employee link ON/OFF + fields, 📗 Google Sheet sync (alag tab me).
 *
 * v3.38 — employee link par "sabhi ka stock":
 *   • 🔍 Search dropdown me har agent/TL ke saath stock · pichhle months · this month (MTD) —
 *     naam likhte hi sabka stock saamne (employee link par bhi, koi login nahi).
 *   • 📦 "Sabhi agents ka stock" board (employee card ke neeche, collapsed) — poora agent list,
 *     search + 🟦 FF / 🟩 GV filter, VC4+VC20 · VC5+ · total stock · last · MTD · cover din.
 *     Row par click → woh agent seedha form me jud jaata hai. Admin ise Link settings se OFF kar sakta hai.
 *   • 📥 Admin table ke footer me colourful total chips (rows · approved tags · stock · suggestion).
 *
 * Data source (koi naya bhaari query nahi — sab pehle se load hota hai):
 *   • FF.store 'agentClass' → EIR class × month rows (issuance — canonical)
 *   • performance page (REPORT) → agent stock class-wise, priority, TL naam, VC20 bins
 *   • GV REPORT (gv.get('report')) → GV agent stock/issuance class-wise + priority
 *   • admin (login) par exact stock: FF 'stockAgents' + GV 'stockAgentClass' (VC20 alag)
 */
window.FF = window.FF || {};
FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util;
  const esc = U.esc;
  const fmt = (n, d) => U.fmt(Number(n) || 0, d);
  const num = (v) => Number(v) || 0;

  const CLASS_LIST = ['VC4', 'VC5', 'VC6', 'VC7', 'VC12', 'VC16'];
  const CLASS_LABEL = { VC4: 'VC4 (Car/Jeep)', VC5: 'VC5 (Bus 2 axle)', VC6: 'VC6 (Truck 3 axle)', VC7: 'VC7 (Truck 4-6 axle)', VC12: 'VC12 (Truck 7+ axle)', VC16: 'VC16 (HCM/EME)' };
  const CLASS_DESC = (c) => { const m = /\((.*)\)/.exec(CLASS_LABEL[c] || ''); return m ? m[1] : ''; };
  const STOCK_KEY = { VC4: 'stockVc4', VC5: 'stockC1', VC6: 'stockC2', VC7: 'stockC3', VC12: 'stockC4', VC16: 'stockC5' };
  const CUR_KEY = { VC4: 'curVc4', VC5: 'curC1', VC6: 'curC2', VC7: 'curC3', VC12: 'curC4', VC16: 'curC5' };
  const LAST_KEY = { VC4: 'lastVc4', VC5: 'lastC1', VC6: 'lastC2', VC7: 'lastC3', VC12: 'lastC4', VC16: 'lastC5' };
  const STATUS = {
    pending: { label: '⏳ Pending', tone: 'amber' },
    approved: { label: '✅ Approved', tone: 'green' },
    dispatched: { label: '🚚 Dispatched', tone: 'blue' },
    rejected: { label: '⛔ Rejected', tone: 'red' }
  };
  const STATUS_KEYS = ['pending', 'approved', 'dispatched', 'rejected'];
  const PAGE_ROWS = 40; // requests table — small initial batch; Show more keeps all records accessible
  const EMPLOYEE_STATUS_PAGE_SIZE = 10;
  const EMPLOYEE_STATUS_FILTERS = [
    { key: 'all', label: '📋 All requests', count: 'totalRequests' },
    { key: 'pending', label: '⏳ Pending', count: 'pending' },
    { key: 'approved', label: '✅ Approved', count: 'approved' },
    { key: 'dispatched', label: '🚚 Dispatched', count: 'dispatched' },
    { key: 'rejected', label: '⛔ Rejected', count: 'rejected' }
  ];

  const state = {
    view: 'form', step: 1, rows: [], note: '', result: null, problems: [], busy: '', submitKey: '',
    index: null, indexPromise: null, exact: null, exactPromise: null,
    // 📝 form
    employee: { name: '', office: '' }, employeeToken: '', employeeSummary: null, employeeSummaryPromise: null, errs: {}, formCfg: null, formCfgPromise: null, courier: '', itemName: '', serialNumber: '', deviceName: '', materialDescription: '', bioQty: '', matQty: '', bioUnits: [{ device: '', serial: '' }], matUnits: [{ item: '', qty: '1' }],
    // 🌐 public (bina login)
    publicMode: false, publicCfg: null, done: null,
    status: { q: '', list: null, busy: false, err: '', searched: '' },
    employeeHistoryFilter: 'all', employeeHistoryPage: 1, employeeHistoryOpen: false,
    // 🔁 submit se pehle duplicate check (wahi agent + class ago se active?)
    dup: { list: [], force: false, busy: false, ok: false, reason: '' },
    // ⏪ v3.50 — recovery (sheet history se gayab requests wapas) + 🔔 notification check (admin)
    recovery: { open: false, busy: false, data: null, err: '' }, recoveryInfo: null,
    notifyCheck: { open: false, busy: false, data: null, err: '' },
    // 📥 requests table
    requests: [], requestsAt: 0, reqLoaded: false, reqError: '',
    sel: new Set(), filter: { status: 'all', channel: 'both', q: '', fromDate: '', toDate: '', need: 'all', item: 'all' }, sortNeed: false, edit: null, limit: PAGE_ROWS, dview: [],
    // 📦 "sabhi agents ka stock" board — employee link par bhi (search + channel filter + paging)
    stockBoard: { q: '', channel: 'both', limit: 40 },
    needs: { channel: 'both', prio: ['High', 'Medium'], limit: 50, sel: [], rows: null, at: 0, loading: false, fetched: 0 },
    sheet: { loaded: false, busy: false, ch: 'ff', gvConfig: null, config: null, fields: null, connected: false, hint: '', publicForm: null }
  };
  // ---- Draft auto-save: browser band / refresh / signal chala jaye to bhara hua form wapas milta hai ----
  const DRAFT_TTL = 24 * 60 * 60 * 1000;
  const draftKey = () => 'ff_tr_draft_' + (state.publicMode ? 'pub' : 'adm');
  let draftTimer = 0;
  function draftHasContent() { return state.rows.some((r) => r.name || r.agentId || r.mobile || r.address || Object.values(r.q || {}).some((v) => Number(v) > 0)); }
  function saveDraftNow() {
    try {
      if (!draftHasContent()) { localStorage.removeItem(draftKey()); return; }
      localStorage.setItem(draftKey(), JSON.stringify({ at: Date.now(), rows: state.rows, itemName: state.itemName || '', note: state.note || '' }));
    } catch { /* storage unavailable */ }
  }
  function saveDraftSoon() { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraftNow, 600); }
  function clearDraft() { clearTimeout(draftTimer); try { localStorage.removeItem(draftKey()); } catch { /* ignore */ } }
  function restoreDraft() {
    try {
      if (draftHasContent()) return false;
      const d = JSON.parse(localStorage.getItem(draftKey()) || 'null');
      if (!d || !Array.isArray(d.rows) || !d.rows.length || Date.now() - Number(d.at || 0) > DRAFT_TTL) return false;
      state.rows = d.rows.map((r) => newRow({ ...r, q: { ...emptyQty(), ...(r.q || {}) } }));
      // 🚚 v3.125.811 — courier is never restored: it stays blank until the employee picks one.
      if (d.itemName) state.itemName = d.itemName;
      if (d.note) state.note = d.note;
      state.draftAt = Number(d.at) || Date.now();
      return draftHasContent();
    } catch { return false; }
  }
  const rid = () => Math.random().toString(36).slice(2, 9);
  const emptyQty = () => { const q = {}; CLASS_LIST.forEach((c) => { q[c] = ''; }); return q; };
  /** TL name → clickable; opens Master Search with the full TL data. */
  function tlLink(name) {
    const n = String(name || '').trim();
    if (!n || n === '—') return esc(n);
    return `<a href="#" class="tr-tl-link" data-tr-tlgo="${esc(n)}" title="Open ${esc(n)} in Master Search">${esc(n)}</a>`;
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__trTlLinkBound) {
    window.__trTlLinkBound = true;
    document.addEventListener('click', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('[data-tr-tlgo]') : null;
      if (!a) return;
      e.preventDefault(); e.stopPropagation();
      const name = a.getAttribute('data-tr-tlgo');
      try { if (FF.masterSearch && FF.masterSearch.openSearchPage) FF.masterSearch.openSearchPage(name); else location.hash = `#/masterSearch?q=${encodeURIComponent(name)}`; } catch { /* ignore */ }
    }, true);
  }
  /** 🧑 Agent name → clickable; opens Master Search with that agent's data (ID-first). */
  function agentGoAttrs(name, id, ch) {
    return `data-tr-agentgo="${esc(name)}" data-id="${esc(id || '')}" data-ch="${esc(ch || '')}"`;
  }
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && !window.__trAgentLinkBound) {
    window.__trAgentLinkBound = true;
    document.addEventListener('click', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('[data-tr-agentgo]') : null;
      if (!a) return;
      e.preventDefault(); e.stopPropagation();
      const name = a.getAttribute('data-tr-agentgo'), id = a.getAttribute('data-id') || '', ch = a.getAttribute('data-ch') || '';
      try {
        if (FF.masterSearch && FF.masterSearch.openSearchPage) FF.masterSearch.openSearchPage(name, { name, id, kind: ch ? `${ch}-agent` : '' });
        else location.hash = `#/masterSearch?q=${encodeURIComponent(name)}${id ? `&id=${encodeURIComponent(id)}` : ''}${ch ? `&ch=${ch}` : ''}`;
      } catch { /* ignore */ }
    }, true);
  }
  function newRow(patch) { return { id: rid(), agentId: '', idIn: '', name: '', tl: '', channel: '', tlFilter: '', isTl: false, dispatchName: '', q: emptyQty(), mobile: '', address: '', pincode: '', firstBarcode: '', lastBarcode: '', mapName: '', mapId: '', ...(patch || {}) }; }
  if (!state.rows.length) state.rows = [newRow()];

  const norm = (v) => String(v == null ? '' : v).trim().toUpperCase().replace(/\s+/g, ' ');
  const digits = (v) => String(v == null ? '' : v).replace(/\D/g, '')
  /** Agent ID jaisa hai waisa (GV: APS011190) — digits() prefix hata deta tha. */
  const keepId = (v) => String(v == null ? '' : v).trim().replace(/\s+/g, '');
  const clean = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const round1 = (v) => Math.round(num(v) * 10) / 10;
  const ymNow = () => U.reportYm();
  const ymLast = () => U.prevMonthKey(ymNow());
  const isAdmin = () => !!(FF.auth && FF.auth.user && (FF.auth.isAdmin ? FF.auth.isAdmin() : FF.auth.user.role === 'admin')); // 👁 preview-aware
  const isPublic = () => !!state.publicMode;
  const me = () => (FF.auth && FF.auth.user && FF.auth.user.username) || '';
  /** Employees ko bhejne wala seedha form link — v3.27 se ye BINA LOGIN khulta hai. */
  function shareLink() {
    try { return `${location.origin}/tag-request`; }
    catch { return '/tag-request'; }
  }
  /** Google Sheet link → ID (target sheet preview ke liye; asli parsing server par hoti hai). */
  const sheetIdOfLink = (link) => { const m = /\/spreadsheets\/d\/([A-Za-z0-9_-]{10,})/.exec(String(link || '')); return m ? m[1] : ''; };
  const dateLabel = (at) => { try { return new Date(at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }); } catch { return ''; } };
  const timeLabelShort = (at) => { try { return new Date(at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  const longDate = (at) => { try { return new Date(at || Date.now()).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); } catch { return ''; } };
  const ago = (at) => { try { return U.timeLabel(new Date(at).getTime()); } catch { return ''; } };

  // ---- 👤 employee (device par yaad rehta hai) + public API -----------------------------------------
  const PUB_EMPLOYEE_KEY = 'ff_public_employee';
  const AGENT_BOOK_KEY = 'ff_tr_agent_contacts';
  const EMPLOYEE_TOKEN_KEY = 'ff_tr_employee_token';
  const COURIER_KEY = 'ff_tr_courier';   // 🚚 pichhla chuna hua courier — dobara type na karna pade
  const ITEM_NAME_OPTIONS = ['FASTag', 'Biomatric Device', 'Matarial'];
  // 🧺 v231 — ek request me kai items saath (FASTag + Biomatric Device + Matarial), " + " se jude
  const ITEM_ALIAS = { material: 'matarial', 'biometric device': 'biomatric device', biometric: 'biomatric device' };
  const itemList = (value) => { const parts = (Array.isArray(value) ? value : String(value == null ? '' : value).split(/\s*\+\s*/)).map((x) => clean(x).toLowerCase()).map((x) => ITEM_ALIAS[x] || x); const out = ITEM_NAME_OPTIONS.filter((n) => parts.includes(n.toLowerCase())); return out.length ? out : ['FASTag']; };
  const normalizeItemName = (value) => itemList(value).join(' + ');
  // v3.125.1002 — nothing is ticked when the form opens: what is dispatched is always picked by the person who fills it.
  const pickedItems = () => (clean(state.itemName || '') ? itemList(state.itemName) : []);
  const hasItem = (name, ...value) => (value.length ? itemList(value[0]) : pickedItems()).includes(name);
  /** quantities were filled for the person (suggested stock, repeat request) → FASTag is part of the request */
  const addFastag = () => { if (!hasItem('FASTag')) state.itemName = normalizeItemName(['FASTag', ...pickedItems()]); };
  /** items really sent: FASTag ticked beside Material / Biometric but without any tag quantity is not on the label */
  const sentItems = (r, classes) => { const l = itemList(r.itemName || 'FASTag'); return l.length > 1 && !classes.length ? l.filter((n) => n !== 'FASTag') : l; };
  const ITEM_LABEL = { FASTag: 'FASTag', 'Biomatric Device': 'Biometric Device', Matarial: 'Material' };
  const ITEM_ICON = { FASTag: '🏷️', 'Biomatric Device': '🖐️', Matarial: '📦' };
  const itemLabel = (value) => itemList(value).map((n) => ITEM_LABEL[n] || n).join(' + ');
  const isFastag = () => hasItem('FASTag');
  const onlyFastag = () => pickedItems().join() === 'FASTag';
  /** 🚚 Courier list — Settings → 🏷️ Tag Request → courier names se aati hai (default Delhivery / DTDC). */
  function courierOptions() {
    const cfg = formCfg() || {};
    const list = Array.isArray(cfg.couriers) ? cfg.couriers.map((c) => clean(c)).filter(Boolean) : [];
    // 🔒 'By BUS' is always in the list (cannot be removed from Settings).
    const out = [...new Set([...list, 'Delhivery', 'DTDC', 'By BUS'])];
    if (state.courier && !out.some((c) => c.toLowerCase() === state.courier.toLowerCase())) out.push(state.courier);
    return out.slice(0, 14);
  }
  // 🚚 v3.125.754 — courier is NOT remembered between requests (owner's choice): every new request starts blank and stays
  //   blank until someone picks one. The old saved value is wiped once.
  function loadCourier() { try { localStorage.removeItem(COURIER_KEY); } catch { /* private mode */ } }
  function saveCourier() { /* intentionally not remembered */ }
  function loadEmployee() {
    try {
      state.employeeToken = String(localStorage.getItem(EMPLOYEE_TOKEN_KEY) || '').trim();
      const raw = localStorage.getItem(PUB_EMPLOYEE_KEY);
      if (!raw) return;
      const o = JSON.parse(raw) || {};
      if (!clean(state.employee.name)) state.employee.name = String(o.name || '').slice(0, 80);
      if (!clean(state.employee.office)) state.employee.office = String(o.office || '').slice(0, 80);
    } catch { /* private mode / bad JSON */ }
  }
  function saveEmployee() {
    try { localStorage.setItem(PUB_EMPLOYEE_KEY, JSON.stringify({ name: state.employee.name, office: state.employee.office })); if (state.employeeToken) localStorage.setItem(EMPLOYEE_TOKEN_KEY, state.employeeToken); } catch { /* ignore */ }
  }
  /** the courier sheets are read right after a server start: ask again a few times until the parcels are there */
  let csTries = 0;
  function csRetry() {
    const x = state.employeeSummary; if (!x || x.parcelsAt || !x.dispatched || csTries >= 60) return; csTries++;
    const t = setTimeout(() => { if (!rootEl || !rootEl.isConnected || document.hidden || rootEl.querySelector('.tr-edit-box')) return; loadEmployeeSummary(true).then((o) => { if (o && o.parcelsAt && rootEl && rootEl.isConnected) { if (state.view === 'requests') renderPublicEmployeeRequests(); else if (state.view === 'form') repaintEmployeePanel(); } }); }, 20e3); if (t.unref) t.unref();
  }
  function loadEmployeeSummary(force) {
    if (!isPublic()) return Promise.resolve(null);
    if (!force && state.employeeSummary) return Promise.resolve(state.employeeSummary);
    if (state.employeeSummaryPromise) return state.employeeSummaryPromise;
    state.employeeSummaryPromise = publicApi('/api/public/tag-request/employee-status').then((out) => { state.employeeSummary = out || null; try { refreshHero(); } catch { /* optional */ } csRetry(); return state.employeeSummary; }).catch(() => null).finally(() => { state.employeeSummaryPromise = null; });
    return state.employeeSummaryPromise;
  }
  /** 📇 Agent ka pichla mobile/address/pincode (isi device par) — wahi agent dobara chuno to auto-fill. */
  function agentBook() {
    try { return JSON.parse(localStorage.getItem(AGENT_BOOK_KEY) || '{}') || {}; } catch { return {}; }
  }
  function rememberAgents(agents) {
    try {
      const book = agentBook();
      agents.forEach((a) => {
        const key = `${a.channel}|${norm(a.agentName)}`;
        if (a.agentName && (a.mobile || a.address)) book[key] = { mobile: a.mobile, address: a.address, pincode: a.pincode, at: Date.now() };
      });
      const keys = Object.keys(book).sort((x, y) => num(book[y].at) - num(book[x].at));
      const trimmed = {};
      keys.slice(0, 200).forEach((k) => { trimmed[k] = book[k]; });
      localStorage.setItem(AGENT_BOOK_KEY, JSON.stringify(trimmed));
    } catch { /* ignore */ }
  }
  /** Public endpoints (koi cookie/session nahi) — login wale FF.auth.api ki jagah. */
  function publicApi(path, method, body) {
    if (FF.publicForm && FF.publicForm.api) return FF.publicForm.api(path, method, body);
    return fetch(path, { method: method || 'GET', body: body ? JSON.stringify(body) : undefined, headers: body ? { 'Content-Type': 'application/json' } : undefined }).then(async (res) => {
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error((json && json.error) || `HTTP ${res.status}`);
      return json || {};
    });
  }
  /** Form config (mandatory fields): public = link ka config; login form bhi wahi rules (server same check karta hai). */
  const formCfg = () => (isPublic() ? (state.publicCfg || {}) : (state.formCfg || {}));
  function loadFormCfg() {
    if (isPublic() || state.formCfg) return Promise.resolve(state.formCfg);
    if (state.formCfgPromise) return state.formCfgPromise;
    state.formCfgPromise = publicApi('/api/public/tag-request').then((out) => { state.formCfg = (out && out.config) || {}; return state.formCfg; })
      .catch(() => { state.formCfg = {}; return state.formCfg; })
      .finally(() => { state.formCfgPromise = null; });
    return state.formCfgPromise;
  }

  // ---- 📚 index: agent → stock / issuance / TL / priority (+ VC4+VC20 · VC5+ groups) ----------
  /** 🚗 core = VC4 + VC20 (car/jeep) · 🚚 comm = VC5+ (commercial). */
  const groupOf = (cls, group) => {
    const g = String(group || '');
    if (g === 'VC4' || g === 'VC20') return 'core';
    if (g === 'VC5+') return 'comm';
    const c = String(cls || '').toUpperCase().replace(/\s+/g, '');
    return c === 'VC4' || c === 'VC20' ? 'core' : 'comm';
  };
  const emptyGroups = () => ({ core: { stock: 0, last: 0, cur: 0 }, comm: { stock: 0, last: 0, cur: 0 } });
  /** Agent/TL record → 🚗 core (VC4+VC20) + 🚚 comm (VC5+) + total (stock · last · cur).
   *  Dropdown, stock board aur TL panel sab isi ek shape se numbers dikhate hain (drift na ho). */
  function recTotals(rec) {
    const g = (rec && rec.grp) || emptyGroups();
    const core = { stock: num(g.core && g.core.stock), last: num(g.core && g.core.last), cur: num(g.core && g.core.cur) };
    const comm = { stock: num(g.comm && g.comm.stock), last: num(g.comm && g.comm.last), cur: num(g.comm && g.comm.cur) };
    return { core, comm, stock: core.stock + comm.stock, last: core.last + comm.last, cur: core.cur + comm.cur };
  }
  /** EIR class-month rows ko agent key par jama karo (class-wise + group-wise). */
  function addEir(map, channel, name, id, tl, row) {
    const key = `${channel}|${norm(name) || digits(id)}`;
    const rec = map.get(key) || {
      channel, name: name || id || key, agentId: digits(id), rawId: keepId(id), tlName: tl || '',
      stock: {}, cur: {}, last: {}, eirCur: {}, eirLast: {}, growth: null, priority: '', grp: emptyGroups()
    };
    if (id && !rec.agentId) rec.agentId = digits(id);
    if (id && !rec.rawId) rec.rawId = keepId(id);
    if (name && (!rec.name || rec.name === key)) rec.name = name;
    if (tl && !rec.tlName) rec.tlName = tl;
    const ym = row.ym, cls = String(row.cls || '').toUpperCase();
    // v3.31: channel ka DATA month (FF kal tak · GV live) — 1 tareekh ko FF ka "current" = pichhla month.
    const mo = monthsFor(channel);
    // Group (VC20 bhi) — class list se pehle, warna VC20 chhoot jaata
    const g = groupOf(cls, row.group);
    rec.eirG = rec.eirG || { cur: { core: 0, comm: 0 }, last: { core: 0, comm: 0 }, hasCur: false, hasLast: false };
    if (ym === mo.cur) { rec.eirG.cur[g] += num(row.n); rec.eirG.hasCur = true; }
    if (ym === mo.last) { rec.eirG.last[g] += num(row.n); rec.eirG.hasLast = true; }
    map.set(key, rec);
    if (cls) {   // v3.87 — har CCH class (VC9, VC13 …) ka count, TVC grouping ke liye
      rec.cchCur = rec.cchCur || {}; rec.cchLast = rec.cchLast || {};
      if (ym === mo.cur) rec.cchCur[cls] = num(rec.cchCur[cls]) + num(row.n);
      if (ym === mo.last) rec.cchLast[cls] = num(rec.cchLast[cls]) + num(row.n);
    }
    if (!CLASS_LIST.includes(cls)) return rec;
    if (ym === mo.cur) rec.eirCur[cls] = num(rec.eirCur[cls]) + num(row.n);
    if (ym === mo.last) rec.eirLast[cls] = num(rec.eirLast[cls]) + num(row.n);
    return rec;
  }
  /** Channel ka data month + uska pichhla month (index build ke waqt ek baar). */
  let idxMonths = null;
  function monthsFor(channel) {
    const ch = channel === 'gv' ? 'gv' : 'ff';
    if (idxMonths && idxMonths[ch]) return idxMonths[ch];
    const cur = basisYm(ch);
    return { cur, last: U.prevMonthKey(cur) };
  }
  // ---- Shared FF + GV snapshot: server-owned nightly sync, read-only during navigation ----
  const six = (m) => CLASS_LIST.map((c) => num(m && m[c]));
  const unsix = (a) => { const o = {}; CLASS_LIST.forEach((c, i) => { o[c] = num(a && a[i]); }); return o; };
  const packRec = (r) => [r.key, r.channel, r.name, r.agentId || '', r.rawId || '', r.tlName || '', r.priority || '', r.growth === null || r.growth === undefined || !Number.isFinite(Number(r.growth)) ? null : Number(r.growth),
    six(r.stock), six(r.cur), six(r.last), [r.grp.core.stock, r.grp.core.cur, r.grp.core.last, r.grp.comm.stock, r.grp.comm.cur, r.grp.comm.last].map(num), r.direct ? 1 : 0];
  /** 🆔 The GV master ID (ApnaPayment's own account) is not an agent ID — never show it or use it to look up contacts. */
  const masterIdDigits = () => { try { return String((FF.config && FF.config.eir && FF.config.eir.gvMasterId) || '5845036').replace(/\D/g, ''); } catch { return '5845036'; } };
  const isMasterId = (v) => { const d = String(v == null ? '' : v).replace(/\D/g, ''); return !!d && d === masterIdDigits(); };
  const noMaster = (v) => (isMasterId(v) ? '' : v);
  const unpackRec = (a) => ({
    key: a[0], channel: a[1], name: a[2], agentId: noMaster(a[3]), rawId: noMaster(a[4]), tlName: a[5], priority: a[6], growth: a[7],
    stock: unsix(a[8]), cur: unsix(a[9]), last: unsix(a[10]), eirCur: {}, eirLast: {}, direct: !!a[12],
    grp: { core: { stock: num(a[11][0]), cur: num(a[11][1]), last: num(a[11][2]) }, comm: { stock: num(a[11][3]), cur: num(a[11][4]), last: num(a[11][5]) } }
  });
  /** Snapshot ke recs se wahi index (byKey · tls · list) jo buildIndex banata hai — bina kisi sheet load ke. */
  function indexFromRecs(recs, at) {
    idxMonths = null; idxMonths = { ff: monthsFor('ff'), gv: monthsFor('gv') };
    const byKey = new Map(), tls = new Map();
    const DATEISH = /^\d{1,2}[ -][A-Za-z]{3}[ -]\d{4}$|^\d{4}-\d{2}-\d{2}|^Date\(|^\d{1,2}:\d{2}|\b1899\b/;
    const tlOf = (channel, tlName) => {
      const t = String(tlName || '').trim();
      if (!t || !FF.config.isRealTl(t) || DATEISH.test(t)) return null;
      const key = `${channel}|${norm(t)}`;
      const g = tls.get(key) || { key, name: t, channel, stock: {}, cur: {}, last: {}, agents: new Set(), priority: '', grp: emptyGroups() };
      tls.set(key, g); return g;
    };
    (recs || []).forEach((a) => { const r = unpackRec(a); byKey.set(r.key, r); const g = tlOf(r.channel, r.tlName); if (g) { g.agents.add(r.key); if (!g.priority && r.priority) g.priority = r.priority; } });
    byKey.forEach((rec) => {
      const g = tlOf(rec.channel, rec.tlName);
      if (!g) return;
      CLASS_LIST.forEach((cls) => { g.stock[cls] = num(g.stock[cls]) + num(rec.stock[cls]); g.cur[cls] = num(g.cur[cls]) + num(rec.cur[cls]); g.last[cls] = num(g.last[cls]) + num(rec.last[cls]); });
      ['core', 'comm'].forEach((k) => ['stock', 'last', 'cur'].forEach((f) => { g.grp[k][f] += num(rec.grp[k][f]); }));
    });
    const list = [...byKey.values()].map((r) => { const t = recTotals(r); return { key: r.key, channel: r.channel, name: r.name, agentId: r.agentId, rawId: r.rawId || r.agentId, tlName: r.tlName, priority: r.priority, stock: t.stock, last: t.last, cur: t.cur, core: t.core, comm: t.comm }; });
    return { at, byKey, tls, list, cur: idxMonths.ff.cur, last: idxMonths.ff.last, months: idxMonths, fromSnap: true };
  }
  async function loadSnapshot(force) {
    try {
      // Plain fetch (no no-store): the server sends an ETag + compressed body, so repeat opens are a 304.
      const res = await fetch('/api/public/tag-request/agents', { credentials: 'same-origin', ...(force ? { cache: 'no-cache' } : {}) });
      const out = res.ok ? await res.json() : null;
      if (!out || !Array.isArray(out.recs) || out.recs.length < 50) return null;
      return { at: Number(out.at) || 0, recs: out.recs };
    } catch { return null; }
  }
  async function saveSnapshot(force) {
    const idx = state.index;
    if (isPublic() || !idx || idx.error || idx.fromSnap || !idx.byKey || idx.byKey.size < 50) return null;
    const recs = [...idx.byKey.values()].map(packRec);
    const body = JSON.stringify({ recs, force: !!force });
    const res = await fetch('/api/tag-request/agents-snapshot', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body });
    return res.json().catch(() => null);
  }
  /** Normal navigation reads only the saved server snapshot, never Google Sheets. */
  let snapshotPromise = null, snapshotRetry = null, snapshotMisses = 0, syncError = '';
  async function initIndex(force) {
    if (snapshotPromise) return snapshotPromise;
    clearTimeout(snapshotRetry);
    snapshotPromise = loadSnapshot(force).then((snap) => {
      if (snap && (force || !state.index || snap.at > state.index.at)) {
        state.index = indexFromRecs(snap.recs, snap.at);
        state.exact = null;
        onIndexReady();
      }
      if (snap) snapshotMisses = 0;
      else if (!state.index && rootEl && rootEl.isConnected && ++snapshotMisses < 24) {
        snapshotRetry = setTimeout(() => { if (rootEl && rootEl.isConnected) initIndex(true).catch(() => {}); }, 5000);
      }
      updateSyncLabel();
      return state.index;
    }).finally(() => { snapshotPromise = null; });
    return snapshotPromise;
  }
  function updateSyncLabel() {
    const label = rootEl && rootEl.querySelector('[data-tr-sync]');
    if (!label) return;
    const at = state.index && state.index.at;
    label.textContent = at ? `Last synced: ${new Date(at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST · nightly 2 AM IST`
      : 'Agent snapshot is not ready yet. Requests can still be submitted; an admin can use Sync now.';
    if (at && Date.now() - at > 20 * 3600e3) label.textContent += ' · ⚠️ OLD snapshot';   // same 20 h as SNAPSHOT_OLD_MS below
    if (syncError) label.textContent += ` · Last sync failed: ${syncError}`;
  }
  /** Poora index — REPORT (FF) + GV REPORT (GV) + EIR class-month. Ek baar banta hai, 60s cache. `upload` = banne ke baad server snapshot save (login user). */
  async function buildIndex(force, upload) {
    if (!force && state.index && state.index.fromSnap) return state.index;   // snapshot hai → heavy sheet load nahi
    if (!force && state.index && Date.now() - state.index.at < 60e3) return state.index;
    if (state.indexPromise) return state.indexPromise;
    const S = FF.store;
    // v3.52 — FF REPORT reader (`performance.js`) lazy hai; employee link / Tag Request page par wo
    // pehle load nahi hota tha → FF agents ka stock 0, priority khaali, "data not found in". Ab index
    // banane se pehle module ko laate hain (fail ho to EIR + GV REPORT se jo bane wahi).
    if (!FF.pages.performance && FF.lazy && FF.lazy.need) { try { await FF.lazy.need('performance'); } catch { /* optional */ } }
    if (state.indexPromise) return state.indexPromise;
    const perf = FF.pages.performance;
    // 🌐 Public form: sirf zaroori datasets (`only`) + light performance load — Google par kam load.
    const light = isPublic();
    const only = light ? { only: true } : undefined;
    // 🚑 v3.125.185 — public form par GV ka sirf REPORT maango (`only`): bina iske GV ke saare loader (GV Master,
    // Tag Assignment) shuru ho jate the, jo public link ke liye mana hain (403) aur baar-baar dobara try hote the →
    // GV REPORT ki baari hi nahi aati thi aur "Sabhi agents ka stock" hamesha "data is loading" par atka rehta tha.
    // Saath me har job par 45s ki had: koi ek source atke to bhi remaining data se list ban jaye.
    const cap = (p, fallback) => Promise.race([p, new Promise((res) => setTimeout(() => res(fallback()), 45000))]);
    const jobs = [
      S && S.need ? cap(S.need('agentClass', only).catch(() => []), () => (S.get && S.get('agentClass')) || []) : Promise.resolve([]),
      perf && perf.ensureLoaded ? cap(perf.ensureLoaded(light ? { light: true } : undefined).then(() => (perf.agents ? perf.agents() : [])).catch(() => []), () => { try { return (perf.agents && perf.agents()) || []; } catch { return []; } }) : Promise.resolve([]),
      FF.gv && FF.gv.need ? cap(FF.gv.need('report', only).then(() => (FF.gv.get('report') || [])).catch(() => []), () => (FF.gv.get && FF.gv.get('report')) || []) : Promise.resolve([])
    ];
    state.indexPromise = Promise.all(jobs).then(([eirRows, ffAgents, gvRows]) => {
      idxMonths = null;
      idxMonths = { ff: monthsFor('ff'), gv: monthsFor('gv') };
      const byKey = new Map();
      const tls = new Map();
      const tlOf = (channel, tlName) => {
        const t = String(tlName || '').trim();
        if (!t || !FF.config.isRealTl(t) || /^\d{1,2}[ -][A-Za-z]{3}[ -]\d{4}$|^\d{4}-\d{2}-\d{2}|^Date\(|^\d{1,2}:\d{2}|\b1899\b/.test(t)) return null;   // date / time galti se TL column me
        const key = `${channel}|${norm(t)}`;
        const g = tls.get(key) || { key, name: t, channel, stock: {}, cur: {}, last: {}, agents: new Set(), priority: '', grp: emptyGroups() };
        tls.set(key, g);
        return g;
      };
      const DATEISH = /^\d{1,2}[ -][A-Za-z]{3}[ -]\d{4}$|^\d{4}-\d{2}-\d{2}|^Date\(|^\d{1,2}:\d{2}|\b1899\b/;
      const put = (channel, name, id, tlName, patch) => {
        // 🆔 A row carrying the GV master ID (ApnaPayment's own account) is not a real agent ID. Drop the ID and never let it overwrite a real agent's stock.
        if (isMasterId(id)) { id = ''; const ex = byKey.get(`${channel}|${norm(name)}`); if (ex) return ex; }
        if (DATEISH.test(String(tlName || '').trim())) tlName = '';
        // 🆔 v3.125.248 — ek hi naam ke do agent (jaise 2× "SURAJ KUMAR", alag ID) pehle ek me mil jaate the → doosra
        // list se gayab. Ab naam same par ID alag ho to alag record (key = naam#ID).
        const nk = `${channel}|${norm(name) || digits(id)}`, did = digits(id), rawId = keepId(id);
        let key = nk, found = byKey.get(nk);
        if (found && did && found.agentId && found.agentId !== did) { key = `${nk}#${did}`; found = byKey.get(key); }
        const rec = found || { key, channel, name: name || id, agentId: did, rawId, tlName: tlName || '', stock: {}, cur: {}, last: {}, eirCur: {}, eirLast: {}, priority: '', growth: null, grp: emptyGroups() };
        if (id && !rec.agentId) rec.agentId = did;
        if (id && !rec.rawId) rec.rawId = rawId;
        if (name && (!rec.name || rec.name === key)) rec.name = name;
        if (tlName && !rec.tlName) rec.tlName = tlName;
        Object.assign(rec, patch || {});
        byKey.set(key, rec);
        const g = tlOf(channel, rec.tlName);
        if (g) { g.agents.add(key); if (!g.priority && rec.priority) g.priority = rec.priority; }
        return rec;
      };
      // 🟦 First Forward — REPORT (stock class-wise, current month class-wise, priority, VC20 bins)
      (ffAgents || []).forEach((a) => {
        const stock = {}, cur = {}, last = {};
        CLASS_LIST.forEach((cls) => {
          stock[cls] = num(a[STOCK_KEY[cls]]);
          cur[cls] = num(a[CUR_KEY[cls]]);
          last[cls] = num(a[LAST_KEY[cls]]);
        });
        const comm = CLASS_LIST.slice(1).reduce((s, c) => s + stock[c], 0);
        const core = stock.VC4 + Math.max(0, num(a.stockTotal) - stock.VC4 - comm); // VC20 = total − VC4 − VC5+
        const cb = a.curBins, lb = a.lastBins;
        const grp = {
          core: { stock: core, cur: cb ? num(cb.VC4) + num(cb.VC20) : num(a.curVc4), last: lb ? num(lb.VC4) + num(lb.VC20) : num(a.lastVc4) },
          comm: { stock: comm, cur: cb ? num(cb['VC5+']) : num(a.curNvc4), last: lb ? num(lb['VC5+']) : num(a.lastNvc4) }
        };
        put('ff', a.name, a.agentId, a.tlName, { stock, cur, last, grp, priority: String(a.agentPriority || a.priority || '').trim(), growth: a.growth, direct: !!a.tlExcluded });
      });
      // 🟩 GV Partner — GV REPORT (stock/issuance class-wise + priority)
      (gvRows || []).forEach((r) => {
        const stock = {}, cur = {}, last = {};
        CLASS_LIST.forEach((cls) => {
          stock[cls] = num(r.stockByClass && r.stockByClass[cls]);
          cur[cls] = num(r.curByClass && r.curByClass[cls]);
          last[cls] = cls === 'VC4' ? num(r.lastVc4) : 0;
        });
        const split = (vc4, comm, total) => { const c = num(comm); const core = num(vc4) + Math.max(0, num(total) - num(vc4) - c); return { core, comm: c }; };
        const commStock = num(r.stockComm) || CLASS_LIST.slice(1).reduce((s, c) => s + stock[c], 0);
        const st = split(r.stockVc4, commStock, r.stockTotal), cu = split(r.curVc4, r.curComm, r.curTotal), la = split(r.lastVc4, r.lastComm, r.lastTotal);
        const grp = { core: { stock: st.core, cur: cu.core, last: la.core }, comm: { stock: st.comm, cur: cu.comm, last: la.comm } };
        put('gv', r.agentName, r.agentId, r.tlName, { stock, cur, last, grp, priority: String(r.priority || '').trim(), growth: r.growth });
      });
      // 🗂️ EIR class-month rows — authoritative issuance (FF + GV dono channel)
      (eirRows || []).forEach((row) => {
        const channel = row.channel === 'GV Partner' ? 'gv' : 'ff';
        const eTl = DATEISH.test(String(row.tlName || '').trim()) ? '' : row.tlName;
        addEir(byKey, channel, row.name, '', eTl, row);
        const rec = byKey.get(`${channel}|${norm(row.name)}`);
        const g = tlOf(channel, eTl || (rec && rec.tlName));
        if (g && rec) g.agents.add(`${channel}|${norm(rec.name)}`);
      });
      // Final: EIR (agar mila) REPORT se upar — issuance ka canonical source; warna REPORT value.
      byKey.forEach((rec) => {
        CLASS_LIST.forEach((cls) => {
          if (rec.eirCur[cls] !== undefined) rec.cur[cls] = num(rec.eirCur[cls]);
          if (rec.eirLast[cls] !== undefined) rec.last[cls] = num(rec.eirLast[cls]);
        });
        if (!rec.grp) rec.grp = emptyGroups();
        if (rec.eirG && rec.eirG.hasCur) { rec.grp.core.cur = rec.eirG.cur.core; rec.grp.comm.cur = rec.eirG.cur.comm; }
        if (rec.eirG && rec.eirG.hasLast) { rec.grp.core.last = rec.eirG.last.core; rec.grp.comm.last = rec.eirG.last.comm; }
        const g = tlOf(rec.channel, rec.tlName);
        if (g) {
          CLASS_LIST.forEach((cls) => {
            g.stock[cls] = num(g.stock[cls]) + num(rec.stock[cls]);
            g.cur[cls] = num(g.cur[cls]) + num(rec.cur[cls]);
            g.last[cls] = num(g.last[cls]) + num(rec.last[cls]);
          });
          ['core', 'comm'].forEach((k) => ['stock', 'last', 'cur'].forEach((f) => { g.grp[k][f] += num(rec.grp && rec.grp[k] && rec.grp[k][f]); }));
        }
      });
      // Search list (form ke dropdown + lookup + 📦 stock board ke liye) — har agent ke saath
      // stock / last / MTD, taaki naam likhte hi sabka stock saamne dikhe (employee link par bhi).
      const list = [...byKey.values()].map((r) => {
        const t = recTotals(r);
        return {
          key: r.key || `${r.channel}|${norm(r.name)}`, channel: r.channel, name: r.name, agentId: r.agentId, rawId: r.rawId || r.agentId, tlName: r.tlName, priority: r.priority,
          stock: t.stock, last: t.last, cur: t.cur, core: t.core, comm: t.comm
        };
      });
      state.index = { at: Date.now(), byKey, tls, list, cur: idxMonths.ff.cur, last: idxMonths.ff.last, months: idxMonths };
      if (upload) saveSnapshot(upload === 'force').catch(() => {});
      return state.index;
    }).catch((err) => {
      console.warn('tagRequest index:', err && err.message);
      state.index = { at: Date.now(), byKey: new Map(), tls: new Map(), list: [], cur: ymNow(), last: ymLast(), error: err };
      return state.index;
    }).finally(() => { state.indexPromise = null; });
    return state.indexPromise;
  }
  /** 🎯 Admin (login) — exact agent stock (StockDataa + GV Tag Assignment) → VC4+VC20 / VC5+ bilkul sahi.
   *  Public form par nahi (wo data public nahi hai) — wahan REPORT se nikla stock hi chalta hai. */
  function loadExactStock() {
    if (isPublic()) return Promise.resolve(null);
    if (state.exact) return Promise.resolve(state.exact);
    if (state.exactPromise) return state.exactPromise;
    const S = FF.store;
    if (S && S.need) S.need('daily', { only: true }).then(() => { paceMemo.clear(); }).catch(() => {});   // 📈 pace for the suggestion — not waited for
    state.exactPromise = Promise.all([
      S && S.need ? S.need('stockAgents', { only: true }).catch(() => []) : Promise.resolve([]),
      FF.gv && FF.gv.need && FF.auth && FF.auth.can && (FF.auth.can('gvStock') || isAdmin())
        ? FF.gv.need('stockAgentClass', { only: true }).then(() => (FF.gv.get('stockAgentClass') || [])).catch(() => []) : Promise.resolve([])
    ]).then(([ff, gv]) => {
      const m = new Map();
      const add = (key, row) => { const e = m.get(key) || { core: 0, comm: 0, cls: {} }; e[groupOf(row.cls, row.group)] += num(row.n); const k = String(row.cls || '').toUpperCase(); if (k) e.cls[k] = num(e.cls[k]) + num(row.n); m.set(key, e); };
      (Array.isArray(ff) ? ff : []).forEach((r) => {
        if (digits(r.agentId)) add(`ff|id:${digits(r.agentId)}`, r);
        if (r.agentName && r.agentName !== '—') add(`ff|n:${norm(r.agentName)}`, r);
      });
      (Array.isArray(gv) ? gv : []).forEach((r) => { if (r.agentName) add(`gv|n:${norm(r.agentName)}`, r); });
      state.exact = m.size ? m : null;
      return state.exact;
    }).catch(() => null).finally(() => { state.exactPromise = null; });
    return state.exactPromise;
  }
  /** Build the agent snapshot from the sheets with the same rules everywhere: the server's headless nightly build and an
   *  admin browser's Sync now (v3.125.905 — the server often idles above its 280 MB limit for this ~150 MB job, so its
   *  nightly sync stopped running and the employee form kept serving old stock). */
  async function freshSnapshot() {
    const idx = await buildIndex(true);
    if (idx.error || !FF.pages.performance.agents().length || !Array.isArray(FF.store.get('agentClass')) || !Array.isArray(FF.store.get('daily')) || FF.store.error('agentClass') || FF.store.error('daily') || FF.gv.error('report')) throw new Error('Incomplete source data — previous snapshot kept');
    if (FF.config.gvSheetId && !(FF.gv.get('report') || []).length) throw new Error('GV report empty — previous snapshot kept');
    // Preserve the admin's inventory reconciliation (exact stock is read outside public mode).
    const keepPublic = state.publicMode;
    state.publicMode = false;
    let exact;
    try { exact = await loadExactStock(); } finally { state.publicMode = keepPublic; }
    if (!Array.isArray(FF.store.get('stockAgents')) || FF.store.error('stockAgents') || FF.gv.error('stockAgentClass')) throw new Error('Incomplete inventory data — previous snapshot kept');
    if (exact) idx.byKey.forEach((rec) => {
      const e = exact.get(`${rec.channel}|id:${rec.agentId}`) || exact.get(`${rec.channel}|n:${norm(rec.name)}`);
      if (!e) return;
      CLASS_LIST.forEach((c) => { rec.stock[c] = num(e.cls[c]); });
      rec.grp.core.stock = e.core; rec.grp.comm.stock = e.comm;
    });
    const needs = FF.dispatchPlanner ? await buildNeedsFromPlanner(exact) : null;
    return { at: idx.at, recs: [...idx.byKey.values()].map(packRec), needs };
  }
  /** Admin browser: build the snapshot here and save it on the server (agents + priority list). */
  let browserSyncPromise = null;
  function browserSync() {
    if (browserSyncPromise) return browserSyncPromise;
    browserSyncPromise = (async () => {
      if (isPublic() || !isAdmin()) throw new Error('Only an admin can sync');
      const snap = await freshSnapshot();
      const out = await FF.auth.api('/api/tag-request/agents-snapshot', 'POST', { recs: snap.recs });
      if (!out || !out.ok) throw new Error(out && out.reason === 'smaller' ? 'New agent list is much smaller than the saved one — previous snapshot kept' : 'Agent snapshot was not saved');
      if (Array.isArray(snap.needs)) await FF.auth.api('/api/tag-request/needs-snapshot', 'POST', { rows: snap.needs, ready: true, rv: NEEDS_RV }).catch(() => null);
      try { localStorage.setItem(BROWSER_SYNC_KEY, String(Date.now())); } catch { /* private mode */ }
      syncError = '';
      await initIndex(true);
      return out;
    })().finally(() => { browserSyncPromise = null; });
    return browserSyncPromise;
  }
  const BROWSER_SYNC_KEY = 'ff.tagAgents.browserSyncAt';
  // 19 Dec — 20 h (was 30): the server's nightly sync can't finish next to the live site on the 512 MB plan, so the admin's
  // first Tag Request visit of the day rebuilds the agent list (Tarun's choice).
  const SNAPSHOT_OLD_MS = 20 * 3600e3;
  /** Opening Tag Request as admin with an old snapshot (server nightly sync missed) rebuilds it here, at most every 6 h. */
  function autoBrowserSync(status) {
    if (isPublic() || !isAdmin() || !status || status.running) return;
    const at = Number(status.at) || 0;
    if (at && Date.now() - at < SNAPSHOT_OLD_MS) {
      // v3.125.1023 — the list was built this morning before the new EIR / stock rows came: build it once more with them (at most every 30 min)
      if (FF.data && FF.data.versions) FF.data.versions().then((v) => {
        const ready = Math.max(0, ...((v && v.sheets) || []).filter((x) => x.name === 'EIR' || x.name === 'StockDataa').map((x) => Date.parse(x.changedAt) || 0)) + 10 * 60e3; let was = 0; try { was = Number(localStorage.getItem(BROWSER_SYNC_KEY)) || 0; } catch { /* ignore */ }
        if (ready < 12e11 || at >= ready || Date.now() < ready || Date.now() - was < 30 * 60e3) return;
        try { localStorage.setItem(BROWSER_SYNC_KEY, String(Date.now())); } catch { /* ignore */ }
        browserSync().then(() => updateSyncLabel()).catch((e) => { syncError = e.message; updateSyncLabel(); });
      }).catch(() => {});
      return;
    }
    let last = 0;
    try { last = Number(localStorage.getItem(BROWSER_SYNC_KEY)) || 0; } catch { /* ignore */ }
    if (Date.now() - last < 6 * 3600e3) return;
    try { localStorage.setItem(BROWSER_SYNC_KEY, String(Date.now())); } catch { /* ignore */ }
    browserSync().then(() => { updateSyncLabel(); U.toast('Old agent snapshot refreshed and saved', 'info'); })
      .catch((e) => { syncError = e.message; updateSyncLabel(); });
  }
  /** Form row ke liye agent record dhoondo — ID (digits), exact naam ya partial naam se (fuzzy). */
  function findAgent(q, channel) {
    const idx = state.index;
    if (!idx) return null;
    const text = String(FF.aliases ? FF.aliases.map(String(q || '').trim()) : q || '').trim();   // Assistant / Agent ID → New ID (Sheet4)
    if (!text) return null;
    const d = digits(text);
    if (d.length >= 4) {
      const fam = idFamily(text);
      const hit = idx.list.find((a) => a.agentId && (a.agentId === d || a.agentId.endsWith(d))) || idx.list.find((a) => a.agentId && fam.includes(a.agentId));
      if (hit) return idx.byKey.get(hit.key) || null;
    }
    const n = norm(text);
    const exact = idx.list.filter((a) => norm(a.name) === n);
    if (exact.length === 1) return idx.byKey.get(exact[0].key) || null;
    if (exact.length > 1) return idx.byKey.get((channel ? exact.find((a) => a.channel === channel) || exact[0] : exact[0]).key) || null;
    const starts = idx.list.filter((a) => norm(a.name).startsWith(n));
    if (starts.length) return idx.byKey.get(starts[0].key) || null;
    const includes = idx.list.filter((a) => norm(a.name).includes(n));
    if (includes.length) return idx.byKey.get(includes[0].key) || null;
    return findTlRecord(text, channel);   // 👥 agent not found to TL naam ho sakta hai
  }
  /** 👥 Naam se TL record (channel diya ho to wahi, warna FF pehle phir GV).
   *  Employee link par log TL ka naam seedha type karte hain — uska poora data turant dikhna chahiye. */
  function findTlRecord(text, channel) {
    const idx = state.index;
    const n = norm(text);
    if (!idx || !n) return null;
    const channels = channel ? [channel === 'gv' ? 'gv' : 'ff'] : ['ff', 'gv'];
    for (const ch of channels) { const rec = tlRecord(ch, n); if (rec) return rec; }
    return null;
  }
  /** Only PAKKA match (dropdown se chuna / exact ID / exact naam) — galat agent se request na jud jaaye. */
  function exactAgent(row) {
    const idx = state.index;
    if (!idx || !row) return null;
    if (row.isTl) return tlRecord(row.channel, row.name);
    const pick = (list) => { if (!list.length) return null; const hit = (row.channel && list.find((a) => a.channel === row.channel)) || list[0]; return idx.byKey.get(hit.key) || null; };
    const id = digits(row.agentId);
    if (id.length >= 3) { const fam = idFamily(row.agentId); const r = pick(idx.list.filter((a) => a.agentId && a.agentId === id)) || pick(idx.list.filter((a) => a.agentId && fam.includes(a.agentId))); if (r) return r; }
    const text = String(row.name || '').trim();
    if (!text) return null;
    const d = digits(text);
    if (d.length >= 4 && d.length === text.replace(/[\s#-]/g, '').length) { const r = pick(idx.list.filter((a) => a.agentId === d)); if (r) return r; }
    // Agents me exact naam not found → TL naam hai kya? (TL ka poora data neeche dikhta hai)
    return pick(idx.list.filter((a) => norm(a.name) === norm(text))) || findTlRecord(text, row.channel);
  }
  /** 👥 TL ko ek "record" ki tarah (stock / cur / last / grp) — TL ke naam par bhi request ban sake. */
  function tlRecord(channel, name) {
    const idx = state.index;
    if (!idx) return null;
    const g = idx.tls.get(`${channel === 'gv' ? 'gv' : 'ff'}|${norm(name)}`);
    if (!g) return null;
    if (!g.rec) g.rec = { ...g, agentId: '', tlName: g.name, isTl: true };
    return g.rec;
  }
  /** TL ke saare agents (stock / last / cur ke saath) — TL pick karte hi poora data dikhane ke liye.
   *  v3.40: asli sheets me TL khud bhi apni team ki ek row hota hai (uska APNA stock) — use `isSelf`
   *  se mark karte hain taaki UI use "agent" na gine aur phir upar se TL total me do baar na jode. */
  function tlAgents(g) {
    const idx = state.index;
    if (!idx || !g) return [];
    const tlName = norm(g.name);
    return [...(g.agents || [])].map((k) => idx.byKey.get(k)).filter(Boolean)
      .map((r) => { const m = groupMetrics(r); return { key: r.key || `${r.channel}|${norm(r.name)}`, name: r.name, agentId: r.agentId, channel: r.channel, stock: num(m.core.stock) + num(m.comm.stock), last: num(m.core.last) + num(m.comm.last), cur: num(m.core.cur) + num(m.comm.cur), priority: r.priority, isSelf: !!tlName && norm(r.name) === tlName }; })
      .sort((a, b) => (b.isSelf ? 1 : 0) - (a.isSelf ? 1 : 0) || b.cur - a.cur || b.stock - a.stock);
  }
  /** Saved request ke agent ka live record (admin table) — ID ya exact naam, channel same. */
  function lookupAgent(a) {
    const idx = state.index;
    if (!idx || !a) return null;
    const ch = a.channel === 'gv' ? 'gv' : 'ff';
    if (a.kind === 'tl') return tlRecord(ch, a.name);
    const id = digits(a.agentId);
    let hit = id ? idx.list.find((x) => x.agentId === id && x.channel === ch) : null;
    if (!hit && id) { const fam = idFamily(a.agentId); hit = idx.list.find((x) => x.channel === ch && fam.includes(x.agentId)) || null; }
    if (!hit && a.name) hit = idx.list.find((x) => x.channel === ch && norm(x.name) === norm(a.name)) || idx.list.find((x) => norm(x.name) === norm(a.name));
    return hit ? idx.byKey.get(hit.key) || null : null;
  }
  const coverOf = (avg, stock) => (avg > 0 ? stock / avg : null);
  /** Channel ka sahi run-rate divisor: FF = T−1 (today data arrives tomorrow), GV = live aaj. */
  const basisDays = (channel) => {
    try {
      const b = U.channelBasis && U.channelBasis(channel === 'gv' ? 'gv' : 'ff');
      return Number(b && b.days) > 0 ? Number(b.days) : U.runRateDays();
    } catch { return U.runRateDays(); }
  };
  const perDay = (issued, channel) => num(issued) / basisDays(channel);
  /** Data month (YYYY-MM) — FF kal tak ka data (1 tareekh = pichhla month), GV live. Expected isi month ke din se. */
  const basisYm = (channel) => { try { const b = U.channelBasis && U.channelBasis(channel === 'gv' ? 'gv' : 'ff'); return (b && b.ym) || ymNow(); } catch { return ymNow(); } };
  const priorityFor = (cover, fallback) => {
    // Sheet me priority emoji ke saath aati hai ("🟢 Low", "🟡 Medium"…) — clean label banao.
    const raw = String(fallback || '').replace(/[^\p{L}]+/gu, ' ').trim();
    const hit = /high|medium|low/i.exec(raw);
    if (hit) return hit[0][0].toUpperCase() + hit[0].slice(1).toLowerCase();
    if (cover == null) return 'Low';
    return cover < 7 ? 'High' : cover < 15 ? 'Medium' : 'Low';
  };
  const growthOf = (cur, last) => (last > 0 ? ((cur - last) / last) * 100 : (cur > 0 ? 100 : 0));
  /** Ek agent × class ka system data (form hint + submit snapshot + preview). */
  /** 📈 v3.125.1093 — pace from the agent's own day-by-day issuance (pace.js, same as Master Search): first sale / restart,
   *  last 28 days with the last 7 counted double, finished days only. Logged-in users only (the daily rows are not public). */
  const paceMemo = new Map();
  const nkey = (v) => String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, '');
  function paceFor(rec) {
    if (isPublic() || !rec || !FF.pace) return null;
    const S = FF.store; let rows = S && S.get && S.get('daily');
    if (rec.channel === 'gv' && FF.gv && FF.gv.liveDailyRows) { try { const g = FF.gv.liveDailyRows(); if (Array.isArray(g) && g.length) rows = g; } catch { /* EIR rows below */ } }
    if (!Array.isArray(rows) || !rows.length) return null;
    const key = `${rec.channel}|${rec.agentId || ''}|${norm(rec.name)}|${rec.isTl ? 1 : 0}|${rows.length}`;
    if (paceMemo.has(key)) return paceMemo.get(key);
    const P = FF.pace, chName = rec.channel === 'gv' ? 'GV Partner' : 'First Forward', today = U.dateKey(new Date());
    const id = nkey(rec.agentId), name = nkey(rec.name), team = new Set(); [...(rec.agents || [])].forEach((k) => { const r = state.index && state.index.byKey && state.index.byKey.get(k); if (r) { if (r.name) team.add(nkey(r.name)); if (r.agentId) team.add(nkey(r.agentId)); } else team.add(nkey(String(k).split('|').pop())); });
    const hit = (r) => { const an = nkey(r.agentName), ai = nkey(r.agentId); if (!rec.isTl) return (id && ai === id) || (name && an === name); return (name && (nkey(r.tlName) === name || an === name)) || (an && team.has(an)) || (ai && team.has(ai)); };
    const chTot = new Map(), core = new Map(), comm = new Map(), cls = new Map(); let lastKey = '', dataStart = '';
    const bump = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
    for (const r of rows) {
      if (!r || r.channel !== chName || !r.key || r.key >= today) continue; const n = num(r.n); if (!n) continue;
      if (r.key > lastKey) lastKey = r.key; if (!dataStart || r.key < dataStart) dataStart = r.key; bump(chTot, r.key, n);
      if (!hit(r)) continue; const c = nkey(r.cls) || 'OTHER';
      bump(c === 'VC4' || c === 'VC20' ? core : comm, r.key, n); if (!cls.has(c)) cls.set(c, new Map()); bump(cls.get(c), r.key, n);
    }
    let out = null;
    if (lastKey && (core.size || comm.size || (!num(rec.cur && rec.cur.VC4) && !num(rec.last && rec.last.VC4)))) {
      if (P.dataStartOf) dataStart = P.dataStartOf([...chTot.keys()]) || dataStart;
      const o = { dataStart }, ym = ymNow(), wts = P.weekdayWeights(chTot, lastKey, 6);
      const soFar = (m) => { let n = 0; for (const [k, v] of m) if (k.slice(0, 7) === ym && k <= lastKey) n += v; return n; };
      const one = (m) => { const p = P.pace(m, lastKey, o), e = P.expectMonth(p, soFar(m), lastKey, ym, wts); return { rate: p.rate, exp: e.expected, low: e.low, high: e.high, basis: p.basis, since: p.since, start: p.start }; };
      const byCls = {}; for (const [c, m] of cls) byCls[c] = P.pace(m, lastKey, o).rate;
      out = { core: one(core), comm: one(comm), cls: byCls, lastKey };
    }
    paceMemo.set(key, out);
    return out;
  }
  /** tags of this agent already asked for (pending / approved, not sent yet) — so the suggestion does not ask twice */
  function pendingFor(rec) {
    const o = { core: 0, comm: 0 }; if (!isAdmin() || !rec) return o;
    (state.requests || []).forEach((q) => { const st = q && (q.status || 'pending'); if (!q || (st !== 'pending' && st !== 'approved') || !sameAgent(q.agent, { agentId: rec.agentId, name: rec.name, channel: rec.channel })) return;
      (q.rows || []).forEach((x) => { const k = String(x.cls || '').toUpperCase(), n = num(x.approved) || num(x.requested); if (k === 'VC4' || k === 'VC20') o.core += n; else o.comm += n; }); });
    return o;
  }
  /** days a parcel takes to this agent's PIN (courier report), 3 when not known yet */
  const transitFor = (rec) => { const c = state.cc, pin = String((rec && (rec.pincode || rec.pin)) || '').slice(0, 3); const A = c && (c.areas || []).find((a) => a.pin === pin); const b = A && A.best ? A.by.find((x) => x.name === A.best) : null; return Math.max(1, Math.round((b && b.avgDays) || 3)); };
  function classData(rec, c) {
    const cur = num(rec.cur[c]), last = num(rec.last[c]), stock = num(rec.stock[c]);
    const pc = paceFor(rec);
    const avg = pc ? (c === 'VC4' ? num(pc.cls.VC4) + num(pc.cls.VC20) : num(pc.cls[c])) : perDay(cur, rec.channel); // 📈 pace when the daily rows are here
    const pair = U.suggestPair(avg, stock);
    const cover = coverOf(avg, stock);
    return { cur, last, stock, avg, cover, priority: priorityFor(cover, rec.priority), growth: growthOf(cur, last), sugNet: pair.net, sugGross: pair.gross, days: pair.days };
  }
  /** 🚗 / 🚚 group snapshot — submit ke saath jaata hai, admin table bhi isi shape ko padhta hai. */
  function groupMetrics(rec) {
    const g = rec.grp || emptyGroups();
    const exact = !isPublic() && state.exact ? (state.exact.get(`${rec.channel}|id:${rec.agentId}`) || state.exact.get(`${rec.channel}|n:${norm(rec.name)}`)) : null;
    return {
      core: { stock: exact ? exact.core : num(g.core.stock), last: num(g.core.last), cur: num(g.core.cur) },
      comm: { stock: exact ? exact.comm : num(g.comm.stock), last: num(g.comm.last), cur: num(g.comm.cur) },
      days: basisDays(rec.channel), ym: basisYm(rec.channel), exactStock: !!exact,
      ...((() => { const pc = paceFor(rec); return pc ? { pace: { core: pc.core, comm: pc.comm, transit: transitFor(rec), pending: pendingFor(rec) } } : {}; })())
    };
  }
  /** Snapshot → dikhane wale numbers: run rate = MTD ÷ din · expected = month-end projection ·
   *  growth = expected vs last month (MTD vs poora last month galat tulna hoti). */
  function metricNumbers(m) {
    const days = Math.max(1, num(m && m.days) || 1);
    const ym = (m && m.ym) || ymNow();
    const PC = m && m.pace, sDays = U.suggestDays ? U.suggestDays() : 15;
    const part = (g, pp, pend) => {
      const cur = num(g && g.cur), last = num(g && g.last), stock = num(g && g.stock);
      if (pp) {   // 📈 v3.125.1093 — agent's own pace × (dispatch days + courier days) − stock − tags already asked for
        const d = sDays + num(PC.transit), gross = Math.max(0, Math.ceil(num(pp.rate) * d)), exp = Math.max(num(pp.exp), cur);
        return { stock, last, cur, rate: num(pp.rate), exp, low: num(pp.low), high: num(pp.high), basis: pp.basis, suggest: { net: Math.max(0, gross - stock - num(pend)), gross }, growth: last > 0 ? ((exp - last) / last) * 100 : (exp > 0 ? null : 0) };
      }
      const exp = U.projectMonthEnd(cur, days, ym);
      // Keep both quantities visible: net subtracts stock; gross deliberately does not.
      const suggest = U.suggestPair(cur / days, stock);
      return { stock, last, cur, rate: cur / days, exp, suggest: { net: suggest.net, gross: suggest.gross }, growth: last > 0 ? ((exp - last) / last) * 100 : (exp > 0 ? null : 0) };
    };
    const core = part(m && m.core, PC && PC.core, PC && PC.pending && PC.pending.core), comm = part(m && m.comm, PC && PC.comm, PC && PC.pending && PC.pending.comm);
    const total = part({ stock: core.stock + comm.stock, last: core.last + comm.last, cur: core.cur + comm.cur });
    // v3.125.848 — VC5+ stock cannot cover VC4/VC20 demand (and the other way round), so the total suggestion is the SUM of the
    // two groups, not (total run-rate × days − total stock). Before: VC4 short by 11 but 25 spare VC5+ tags made it look like 0.
    total.suggest = { net: core.suggest.net + comm.suggest.net, gross: core.suggest.gross + comm.suggest.gross };
    if (PC) { total.rate = core.rate + comm.rate; total.exp = core.exp + comm.exp; total.low = num(core.low) + num(comm.low); total.high = num(core.high) + num(comm.high); total.basis = core.basis || comm.basis; total.transit = num(PC.transit); total.pending = num(PC.pending && PC.pending.core) + num(PC.pending && PC.pending.comm); total.growth = total.last > 0 ? ((total.exp - total.last) / total.last) * 100 : null; }
    return { core, comm, total, days, ym, pace: !!PC };
  }
  /** 🔥 v192 — Dispatch priority (agent ki NEED): stock kitne din chalega (cover) + issuance run-rate + growth se nikalti hai.
   *  Urgent: <3 days · High: <7 days · Medium: <15 days · Low: rest (same as Dispatch Planner). */
  const NEED = {
    urgent: { label: '🔥 Urgent', tone: 'red', rank: 0 },
    high: { label: '🔴 High', tone: 'amber', rank: 1 },
    medium: { label: '🟡 Medium', tone: 'blue', rank: 2 },
    low: { label: '🟢 Low', tone: 'green', rank: 3 },
    none: { label: '⚪ No demand', tone: 'gray', rank: 4 }
  };
  const NEED_KEYS = ['urgent', 'high', 'medium', 'low', 'none'];
  const NEED_ORDER = ['urgent', 'high', 'medium', 'low'];
  /** Same rule as the Dispatch Planner (so Home, Planner and Tag Request always agree):
   *  run-rate = MTD ÷ channel days; cover = stock ÷ run-rate, taken as the LOWER of VC4/VC20 and VC5+ (VC5+ only when it has stock);
   *  Planner "High" = Urgent (<3 days) + High (<red threshold); Medium < orange threshold; otherwise Low. */
  function needFromNumbers(n) {
    const t = n.total;
    if (!(t.rate > 0)) return { key: 'none', cover: null, rate: 0, need: 0, bumped: false };
    const th = (FF.config && FF.config.thresholds) || {};
    const red = th.coverRed || 7, org = th.coverOrange || 15;
    const covers = [n.core, n.comm].filter((g) => g.rate > 0 && (g !== n.comm || g.stock > 0)).map((g) => g.stock / g.rate);
    const cover = covers.length ? Math.min(...covers) : t.stock / t.rate;
    const idx = cover < Math.min(3, red) ? 0 : cover < red ? 1 : cover < org ? 2 : 3;
    return { key: NEED_ORDER[idx], cover, rate: t.rate, need: t.suggest.net, bumped: false };
  }
  const needCache = new WeakMap();
  function needOf(dr) {
    try {
      const m = metricsFor(dr);
      const hit = needCache.get(dr);
      const sig = [m.src, m.days, num(m.core && m.core.stock), num(m.comm && m.comm.stock), num(m.core && m.core.cur), num(m.comm && m.comm.cur), num(m.core && m.core.last), num(m.comm && m.comm.last)].join('|');
      if (hit && hit.sig === sig) return hit.v;
      const v = needFromNumbers(metricNumbers(m));
      needCache.set(dr, { sig, v });
      return v;
    } catch { return { key: 'none', cover: null, rate: 0, need: 0, bumped: false }; }
  }
  function needBadgeHtml(dr) {
    const v = needOf(dr), d = NEED[v.key];
    const sub = v.key === 'none' ? 'no issuance' : `${v.cover === null ? 'cover —' : `cover ${fmt(v.cover, 1)} din`} · need ${fmt(v.need)}${v.bumped ? ' · 📈 growth' : ''}`;
    return `<div class="tr-need" data-tr-need="${v.key}" title="Dispatch priority = stock cover (stock ÷ run-rate), same rule as Dispatch Planner. Need = suggested after stock."><span class="badge ${d.tone}">${d.label}</span><small class="tr-m-sub">${esc(sub)}</small></div>`;
  }
  function needFilterHtml(all) {
    const counts = { all: all.length };
    NEED_KEYS.forEach((k) => { counts[k] = 0; });
    all.forEach((dr) => { counts[needOf(dr).key]++; });
    return `<label class="tr-need-filter" data-tr-need-wrap><b>🔥 Dispatch priority</b><select class="input" data-tr-need-filter aria-label="Dispatch priority filter"><option value="all">Sab (${fmt(counts.all)})</option>${NEED_KEYS.map((k) => `<option value="${k}" ${state.filter.need === k ? 'selected' : ''}>${esc(NEED[k].label)} (${fmt(counts[k])})</option>`).join('')}</select><span class="tr-need-sort" title="Urgent → High → Medium → Low order me upar"><input type="checkbox" data-tr-need-sort ${state.sortNeed ? 'checked' : ''}> Priority first</span></label>`;
  }
  /** TL-wise phir agent-wise sort (preview result ke liye). */
  const tlSortKey = (t) => (!t || t === '—' ? 'zzzz' : norm(t));
  function sortRows(rows, by) {
    const clsRank = (c) => CLASS_LIST.indexOf(c);
    return [...rows].sort((a, b) => {
      if (by !== 'agent') {
        const t = tlSortKey(a.tl).localeCompare(tlSortKey(b.tl));
        if (t) return t;
      }
      const n = norm(a.agentName).localeCompare(norm(b.agentName));
      if (n) return n;
      return clsRank(a.cls) - clsRank(b.cls);
    });
  }

  // ---- 🔍 system check (headless preview / assistant) --------------------------------------------
  /**
   * Form rows ko resolve karke class-wise requirement nikaalo.
   * `useSuggestion` = blank qty par system suggestion (preview/assistant path ka old behaviour).
   */
  function analyze(useSuggestion) {
    const problems = [];
    const out = [];
    const tlMap = new Map();
    let serial = 0;
    for (const row of state.rows) {
      if (!String(row.agentId || row.name || '').trim()) continue;             // khaali row chhod do
      const rec = findAgent(row.name || row.agentId, row.channel);
      if (!rec) { problems.push(`"${row.name || row.agentId}" not found in data — check the ID/name (the row must exist in the sheet).`); continue; }
      const qty = row.q || {};
      const active = CLASS_LIST.filter((c) => {
        const v = String(qty[c] === undefined ? '' : qty[c]).trim();
        return v !== '' && Number.isFinite(Number(v)) && Number(v) > 0;
      });
      const anyListed = CLASS_LIST.some((c) => (row.classes || []).includes(c));
      if (!active.length && !useSuggestion && !anyListed) { problems.push(`${rec.name} — enter qty in at least one class (0 or empty = skip).`); continue; }
      const classesToUse = active.length ? active : (useSuggestion || anyListed ? CLASS_LIST.filter((c) => (row.classes || []).includes(c)) : []);
      if (!classesToUse.length) { problems.push(`${rec.name} — select at least one Tag Class.`); continue; }
      if (!out.some((x) => x.agentKey === (rec.key || `${rec.channel}|${norm(rec.name)}`))) serial++;
      for (const c of classesToUse) {
        const d = classData(rec, c);
        const asked = String(qty[c] === undefined ? '' : qty[c]).trim();
        const approved = asked !== '' && Number.isFinite(Number(asked)) ? Math.max(0, Math.round(Number(asked))) : (useSuggestion ? d.sugNet : 0);
        out.push({
          id: rid(), agentKey: rec.key || `${rec.channel}|${norm(rec.name)}`, agentId: rec.agentId, agentName: rec.name,
          tl: rec.tlName || '—', channel: rec.channel, cls: c, last: d.last, cur: d.cur, stock: d.stock, avg: d.avg, cover: d.cover, growth: d.growth, priority: d.priority,
          sugNet: d.sugNet, sugGross: d.sugGross, approved, remark: '', days: d.days
        });
        const tlKey = `${rec.channel}|${norm(rec.tlName)}`;
        if (rec.tlName && FF.config.isRealTl(rec.tlName)) {
          const g = tlMap.get(tlKey) || (state.index && state.index.tls.get(tlKey)) || { name: rec.tlName, channel: rec.channel, stock: {}, cur: {}, last: {}, priority: '', agents: new Set() };
          const tl = tlMap.get(tlKey) || { name: g.name, channel: g.channel, stock: { ...(g.stock || {}) }, cur: { ...(g.cur || {}) }, last: { ...(g.last || {}) }, priority: g.priority || '', agents: new Set(g.agents || []), reqNet: 0, reqGross: 0, reqApproved: 0, reqAgents: new Set() };
          tl.reqNet += d.sugNet; tl.reqGross += d.sugGross; tl.reqApproved += approved;
          tl.reqAgents.add(rec.name);
          tlMap.set(tlKey, tl);
        }
      }
    }
    tlMap.forEach((tl) => {
      const cover = coverOf(perDay(num(tl.cur.VC4), tl.channel), num(tl.stock.VC4));
      tl.cover = cover;
      tl.priority = priorityFor(cover, tl.priority);
      tl.agentsCount = tl.agents.size;
      tl.reqAgentCount = tl.reqAgents.size;
    });
    state.problems = problems;
    state.result = out.length ? {
      rows: sortRows(out), tls: [...tlMap.values()].sort((a, b) => (a.cover == null ? 999 : a.cover) - (b.cover == null ? 999 : b.cover)),
      at: new Date().toISOString(), agentCount: serial, days: U.suggestDays(), note: state.note
    } : null;
    return state.result;
  }

  // ---- 🖨️ Dispatch labels — har chuni request ka label sirf EK baar (A4, 2 columns) -----------------
  /* FROM = Settings → 📲 Contacts (contacts.fromName/fromAddress/fromPhone).
   * TO   = agent ka naam · mobile · address · pincode (v3.30 request). Purani request (v3.27) me
   *        delivery employee ke address par thi — tab TO = employee + "Agent:" line.
   * Print page par per-page (8/10/12) aur text size buttons; PDF = print dialog me "Save as PDF". */
  function dispatchFrom() {
    const st = (FF.auth && FF.auth.settings) || {};
    const c = st.contacts || {};
    const brand = st.brand || FF.config.brand || 'First Forward';
    return {
      name: String(c.fromName || '').trim() || brand,
      address: String(c.fromAddress || '').trim(),
      phone: String(c.fromPhone || '').trim(),
      has: !!(String(c.fromName || '').trim() || String(c.fromAddress || '').trim() || String(c.fromPhone || '').trim())
    };
  }
  /** Delivery kiswith: v3.30 = agent ka contact; purani request = employee ka. */
  function contactOf(r) {
    const a = r.agent || {};
    if (a.mobile || a.address || a.pincode) return { who: 'agent', name: a.dispatchName || a.name || '', dispatchName: a.dispatchName || '', mobile: a.mobile || '', address: a.address || '', pincode: a.pincode || '' };
    const e = r.employee || {};
    return { who: 'employee', name: e.name || r.byName || '', mobile: e.mobile || '', address: e.address || '', pincode: e.pincode || '' };
  }
  const clsRank = (c) => { const i = CLASS_LIST.indexOf(String(c || '').toUpperCase()); return i < 0 ? 99 : i; };
  /** Request → ek label ka data (classes approved qty ke saath; sab 0 ho to requested). */
  function labelItem(r) {
    const rows = [...(r.rows || [])].sort((a, b) => clsRank(a.cls) - clsRank(b.cls));
    const byCls = new Map();
    rows.forEach((x) => { const k = String(x.cls || '').toUpperCase(); if (k) byCls.set(k, num(byCls.get(k)) + num(x.approved)); });
    const classes = [...byCls.entries()].filter(([, q]) => q > 0).map(([cls, qty]) => ({ cls, qty }));
    const agents = [...new Set(rows.map((x) => x.agentName).filter(Boolean))];
    const agentName = (r.agent && r.agent.name) || agents[0] || '';
    return {
      id: String(r.id || ''), no: String(r.no || String(r.id || '').slice(-6)), day: dateLabel(r.approvedAt || r.at), date: longDate(r.at), status: r.status || 'pending', to: contactOf(r),
      classes, total: classes.reduce((s, x) => s + x.qty, 0),
      employee: (r.employee && r.employee.name) || r.byName || r.by || '',
      agentName, agentId: (r.agent && r.agent.agentId) || (rows[0] && rows[0].agentId) || '',
      agents: agents.length, forTl: !!(r.agent && r.agent.kind === 'tl'), tl: (r.agent && r.agent.tl) || (rows[0] && rows[0].tl !== '—' ? rows[0].tl : '') || '',
      courier: clean(r.courier || ''),         // 🚚 label par courier ka naam
      itemName: r.addressOnly ? '' : itemLabel(sentItems(r, classes)),  // 📦 printed item(s)
      addressOnly: !!r.addressOnly,  // 📍 Agents Address labels: sirf TO/FROM — item/qty line nahi
      ...labelLines(r, classes)      // 🏷️ v3.125.854 — item-wise naam + qty (FASTag class · material · device)
    };
  }
  /** 🏷️ v3.125.854 — label ki ITEM NAME / QTY table: FASTag classes, material units, biometric devices. */
  function labelLines(r, classes) {
    if (r.addressOnly) return { lines: [], unit: '', kind: 'ADDRESS', serials: '' };
    const lines = [];
    const names = sentItems(r, classes);
    if (names.includes('FASTag') || !names.length) classes.forEach((c) => lines.push({ name: names.length > 1 ? `FASTag ${c.cls}` : String(c.cls), qty: num(c.qty), tag: true }));
    if (names.includes('Matarial')) {
      const mu = (Array.isArray(r.matUnits) ? r.matUnits : []).map((u) => ({ name: clean(u.item || u.k || ''), qty: num(u.qty || u.n) })).filter((u) => u.name && u.qty > 0);
      if (mu.length) mu.forEach((u) => lines.push(u));
      else if (r.materialDescription) String(r.materialDescription).split(/[,;]\s*/).forEach((part) => { const m = part.match(/^(.*?)\s*[×x*]\s*(\d+)\s*$/i); const nm = clean(m ? m[1] : part); if (nm) lines.push({ name: nm, qty: m ? num(m[2]) : 1 }); });
      else lines.push({ name: 'Material', qty: num(r.matQty) || 1 });
    }
    let serials = '';
    if (names.includes('Biomatric Device')) {
      const bu = (Array.isArray(r.bioUnits) ? r.bioUnits : []).filter(Boolean);
      const by = new Map();
      bu.forEach((u) => { const d = clean(u.device || '') || clean(r.deviceName || '') || 'Biometric Device'; by.set(d, (by.get(d) || 0) + 1); });
      if (by.size) by.forEach((n, d) => lines.push({ name: d, qty: n }));
      else lines.push({ name: clean(r.deviceName || '') || 'Biometric Device', qty: num(r.bioQty) || 1 });
      serials = clean(bu.map((u) => u.serial).filter(Boolean).join(', ') || r.serialNumber || '');
    }
    const onlyTags = lines.length && lines.every((l) => l.tag);
    const kind = names.length ? names.map((n) => (ITEM_LABEL[n] || n)).join(' + ') : 'FASTag';
    return { lines, unit: onlyTags ? 'tags' : 'pcs', kind, serials };
  }
  /** Label par agent / TL ka reference line (dispatch name alag ho ya purani employee request ho tab). */
  function agentRef(it) {
    const t = it.to || {};
    if (t.who === 'employee' && it.agentName) return `Agent: ${it.agentName}${it.agents > 1 ? ` +${it.agents - 1}` : ''}`;
    if (t.dispatchName && it.agentName && t.dispatchName.trim().toLowerCase() !== it.agentName.trim().toLowerCase()) return `${it.forTl ? 'TL' : 'Agent'}: ${it.agentName}`;
    return '';
  }
  /** Plain-text label — copy / WhatsApp share ke liye (TO upar, FROM neeche). */
  function labelText(r) {
    const f = dispatchFrom();
    const it = labelItem(r);
    const t = it.to;
    return [
      `DELIVER TO`,
      `TO: ${t.name || ''}`,
      `Name - ${t.name || '—'}`,
      t.mobile ? `Mobile Number - ${t.mobile} (Mob: ${t.mobile})` : '',
      t.address ? `Address - ${t.address} (Address: ${t.address})` : '',
      t.pincode ? `PIN Code - ${t.pincode} (Pincode: ${t.pincode})` : '',
      ...(agentRef(it) ? [agentRef(it)] : []),
      '',
      `📦 Item Name: ${it.itemName || 'FASTag'}`,
      `🏷️ FASTags: ${it.total} tags${it.classes.length ? ` (${it.classes.map((c) => `${c.cls}×${c.qty}`).join(', ')})` : ''} · Date: ${it.date}`,
      it.courier ? `🚚 Courier: ${it.courier}` : '',
      '',
      `FROM:`,
      `Name - ${f.name}`
    ].filter((x) => x !== '' && x !== undefined).join('\n');
  }
  // 🔤 v3.125.846 — label font choice (remembered on this device): Default (Inter) · Georgia · Roboto Serif
  const LABEL_FONTS = {
    inter: { label: 'Default', css: '"Inter", Arial, "Segoe UI", sans-serif' },
    georgia: { label: 'Georgia', css: 'Georgia, "Times New Roman", serif' },
    robotoSerif: { label: 'Roboto Serif', css: '"Roboto Serif", Georgia, "Times New Roman", serif' }
  };
  const labelFont = (v) => { let k = v; if (!LABEL_FONTS[k]) { try { k = localStorage.getItem('ff_tr_label_font') || 'inter'; } catch { k = 'inter'; } } return LABEL_FONTS[k] ? k : 'inter'; };
  const saveLabelFont = (k) => { try { localStorage.setItem('ff_tr_label_font', k); } catch { /* private mode */ } };
  const fontOrigin = () => { try { return (window.location && window.location.origin && window.location.origin !== 'null') ? window.location.origin : ''; } catch { return ''; } };
  /** Roboto Serif is self-hosted (/fonts) — the PDF canvas can only use it once the browser has loaded it. */
  async function ensureLabelFont(k) {
    if (k !== 'robotoSerif' || typeof document === 'undefined' || !document.fonts || !window.FontFace) return;
    if (!ensureLabelFont.done) {
      ensureLabelFont.done = Promise.all([[400, '400'], [700, '700'], [800, '800']].map(([w, f]) => {
        const ff = new FontFace('Roboto Serif', `url(${fontOrigin()}/fonts/roboto-serif-latin-${f}-normal.woff2) format("woff2")`, { weight: String(w) });
        return ff.load().then((x) => document.fonts.add(x)).catch(() => {});
      }));
    }
    await ensureLabelFont.done;
  }
  /** Poora printable HTML — har item ka EK label (dobara repeat nahi).
   *  TO (Receiver) UPAR aur FROM (Sender) NEECHE · Structured professional format + Colorful Label option. */
  // 🏷️ v3.125.854 — label v3 (mockup "Option B"): DELIVER TO band · aligned Name/Mob/Address · PINCODE + total box ·
  //    horizontal item table (FASTAG CLASS / DEVICE NAME / ITEM + QTY) · auto height (no empty space, labels packed in 2 columns)
  const LABEL_TONE = { 'FASTag': '#1d4ed8', 'Material': '#c2410c', 'Biometric Device': '#047857' };
  const labelTone = (it) => LABEL_TONE[String(it.kind || '').split(' + ')[0]] || '#0b1d4a';
  const lineHead = (it) => { const k = String(it.kind || ''); return /^FASTag$/.test(k) ? 'FASTAG CLASS' : /^Biometric Device$/.test(k) ? 'DEVICE NAME' : 'ITEM'; };
  const chunk = (arr, n) => { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; };
  /** Poora printable HTML — har item ka EK label (dobara repeat nahi). */
  function labelsHtml(items, opts) {
    const o = opts || {};
    const list = (Array.isArray(items) ? items : []).filter(Boolean);
    const f = dispatchFrom();
    const pt = [9, 10.5, 12, 14].includes(Number(o.size)) ? Number(o.size) : 10.5;
    const colorful = o.colorful !== false;
    const fontKey = labelFont(o.font);
    const fo = fontOrigin();
    const cells = list.map((it) => {
      const t = it.to || {};
      const tone = labelTone(it);
      const kv = [['Name', `<b class="to-name">${esc(t.name || '—')}</b>`]];
      if (t.mobile) kv.push(['Mob', `<b class="to-mob">${esc(t.mobile)}</b>`]);
      if (t.address) kv.push(['Address', `<span class="to-addr">${esc(t.address)}</span>`]);
      const aref = agentRef(it);
      if (aref) { const i = aref.indexOf(':'); kv.push([aref.slice(0, i), `<span class="to-agent">${esc(aref.slice(i + 1).trim())}</span>`]); }
      const kvHtml = kv.map(([k, v]) => `<span class="k">${esc(k)}</span><span class="c">:</span><span class="v">${v}</span>`).join('');
      const lines = it.addressOnly ? [] : (it.lines || []);
      const total = lines.reduce((a, l) => a + num(l.qty), 0);
      const table = lines.length ? chunk(lines, 6).map((part) => `<table class="it"><tr><th>${lineHead(it)}</th>${part.map((l) => `<td class="nm">${esc(l.name)}</td>`).join('')}</tr><tr><th>QTY</th>${part.map((l) => `<td class="q">${fmt(l.qty)}</td>`).join('')}</tr></table>`).join('') : '';
      const side = `<div class="side">${t.pincode ? `<div class="pin"><small>PINCODE</small><b>${esc(t.pincode)}</b></div>` : ''}${lines.length ? `<div class="tot"><b>${fmt(total)}</b><small>${esc(String(it.unit || 'tags').toUpperCase())}</small></div>` : ''}</div>`;
      return `<div class="lbl" style="--tone:${tone}"><div class="lh"><b>DELIVER TO</b><span>${esc(String(it.addressOnly ? 'Address' : (it.kind || 'FASTag')).toUpperCase())}${it.day ? ` · ${esc(it.day)}` : ''}</span></div>`
        + `<div class="lb"><div class="kv">${kvHtml}</div>${side}</div>${table}`
        + `<div class="lf"><span class="lf-from">From: <b>${esc(f.name)}</b></span><span class="to-courier">${it.courier ? `Courier: <b>${esc(it.courier)}</b>` : 'Courier: ____________'}</span></div></div>`;
    }).join('');
    const totalTags = list.reduce((s0, it) => s0 + num(it.total), 0);
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Dispatch labels · ${list.length}</title>
<style>
@page { size: A4; margin: 6mm; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
@font-face { font-family: "Roboto Serif"; font-weight: 400; src: url(${fo}/fonts/roboto-serif-latin-400-normal.woff2) format("woff2"); }
@font-face { font-family: "Roboto Serif"; font-weight: 700; src: url(${fo}/fonts/roboto-serif-latin-700-normal.woff2) format("woff2"); }
@font-face { font-family: "Roboto Serif"; font-weight: 800 900; src: url(${fo}/fonts/roboto-serif-latin-800-normal.woff2) format("woff2"); }
@font-face { font-family: "Inter"; font-weight: 400; src: url(${fo}/fonts/inter-latin-400-normal.woff2) format("woff2"); }
@font-face { font-family: "Inter"; font-weight: 600 700; src: url(${fo}/fonts/inter-latin-600-normal.woff2) format("woff2"); }
@font-face { font-family: "Inter"; font-weight: 800 900; src: url(${fo}/fonts/inter-latin-800-normal.woff2) format("woff2"); }
body { font-family: "Inter", Arial, "Segoe UI", sans-serif; color: #0f172a; margin: 0; background: #f8fafc; }
.grid, .lbl { font-family: ${LABEL_FONTS[fontKey].css}; }
.bar { position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; background: #fff; border-bottom: 1px solid #cbd5e1; padding: 8px 12px; font-size: 13px; box-shadow: 0 2px 8px rgba(15,23,42,0.06); }
.bar button { border: 1px solid #94a3b8; background: #fff; border-radius: 6px; padding: 5px 11px; cursor: pointer; font-size: 12.5px; font-weight: 600; color: #1e293b; }
.bar .grp { display: inline-flex; gap: 0; align-items: center; }
.bar .grp button { border-radius: 0; margin-left: -1px; }
.bar .grp button:first-of-type { border-radius: 6px 0 0 6px; }
.bar .grp button:last-of-type { border-radius: 0 6px 6px 0; }
.bar button.on { background: #2563eb; color: #fff; border-color: #2563eb; }
.grid { column-count: 2; column-gap: 2.5mm; padding: 2mm 4mm; background: #fff; }
.lbl { --tone: #0b1d4a; break-inside: avoid; page-break-inside: avoid; display: block; margin: 0 0 2.5mm; border: 1.3px solid #0f172a; border-radius: 1.6mm; overflow: hidden; background: #fff; font-size: ${pt}pt; line-height: 1.3; }
.lh { display: flex; justify-content: space-between; align-items: center; gap: 2mm; padding: 0.8mm 2.4mm; background: #0f172a; color: #fff; font-size: 74%; font-weight: 700; letter-spacing: .4px; }
.lh b { font-size: 118%; letter-spacing: 1.4px; font-weight: 900; }
body.colorful .lh { background: var(--tone); }
.lb { display: flex; gap: 2mm; padding: 1.4mm 2.4mm 1.2mm; }
.kv { flex: 1; min-width: 0; display: grid; grid-template-columns: max-content 1.2mm minmax(0, 1fr); column-gap: 1mm; row-gap: 0.3mm; align-items: baseline; }
.kv .k { font-size: 72%; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: .3px; }
.kv .c { font-size: 80%; color: #64748b; }
.to-name { font-size: 122%; font-weight: 900; overflow-wrap: anywhere; }
.to-mob { font-size: 108%; font-weight: 800; letter-spacing: .3px; }
.to-addr { font-size: 92%; color: #1e293b; overflow-wrap: anywhere; word-break: break-word; }
.to-agent { font-size: 86%; font-weight: 700; color: #334155; }
.side { flex: none; width: 19mm; display: flex; flex-direction: column; gap: 1mm; }
.pin { border: 1.3px solid #0f172a; border-radius: 1mm; text-align: center; padding: 0.4mm 0; }
.pin small, .tot small { display: block; font-size: 58%; font-weight: 800; color: #475569; letter-spacing: .4px; }
.pin b { display: block; font-family: "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace; font-size: 118%; font-weight: 800; letter-spacing: .4px; }
.tot { background: #f1f5f9; border-radius: 1mm; text-align: center; padding: 0.4mm 0; }
.tot b { display: block; font-size: 128%; font-weight: 900; line-height: 1.1; color: #0f172a; }
body.colorful .tot b { color: var(--tone); }
.it { border-collapse: collapse; width: calc(100% - 4.8mm); margin: 0 2.4mm 1.4mm; }
.it th, .it td { border: 1px solid #cbd5e1; padding: 0.3mm 1mm; text-align: center; }
.it th { width: 1%; white-space: nowrap; text-align: left; font-size: 64%; font-weight: 800; color: #475569; background: #f1f5f9; letter-spacing: .3px; }
.it td.nm { font-size: 80%; font-weight: 600; background: #f8fafc; overflow-wrap: anywhere; }
.it td.q { font-size: 104%; font-weight: 900; }
.lf { display: flex; justify-content: space-between; gap: 2mm; border-top: 1px dashed #94a3b8; padding: 0.6mm 2.4mm; font-size: 66%; color: #475569; }
.lf b { color: #0f172a; }
.empty { padding: 30px; text-align: center; color: #666; }
#addbtn { background: #0f766e; color: #fff; border-color: #0f766e; font-weight: 700; display: inline-flex; gap: 5px; align-items: center; }
.bar [hidden], .ap[hidden] { display: none !important; }
.ap { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; padding: 12px 14px; background: #eef4fb; border-bottom: 1px solid #cbd5e1; font-size: 13px; }
.ap section { background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 11px 12px; min-width: 0; }
.ap h3 { margin: 0 0 8px; font-size: 14px; color: #0b1d4a; }
.ap input, .ap textarea { width: 100%; font: inherit; color: #0f172a; border: 1px solid #94a3b8; border-radius: 7px; padding: 7px 9px; background: #fff; }
.ap input:focus, .ap textarea:focus { outline: 2px solid #2563eb; outline-offset: 0; border-color: #2563eb; }
.ap label { display: block; font-size: 12px; font-weight: 600; color: #334155; }
.ap .two { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 9px; margin-top: 8px; }
.ap .wide { grid-column: 1 / -1; }
.ap button { border: 1px solid #94a3b8; background: #fff; color: #1e293b; border-radius: 7px; padding: 6px 12px; font: inherit; font-weight: 700; cursor: pointer; }
.ap button.go { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }
.ap button:disabled { background: #dcfce7; border-color: #86efac; color: #166534; cursor: default; }
.ap .res { max-height: 300px; overflow: auto; margin-top: 8px; }
.ap .r { display: flex; gap: 10px; align-items: center; justify-content: space-between; padding: 7px 2px; border-top: 1px solid #e2e8f0; }
.ap .r div { min-width: 0; overflow-wrap: anywhere; }
.ap .r small, .ap .msg { color: #475569; font-size: 12px; }
.ap .msg { margin: 8px 0 0; min-height: 16px; } .ap .msg.bad { color: #b91c1c; font-weight: 600; } .ap .msg.ok { color: #166534; font-weight: 600; }
.ap.many { grid-template-columns: 1fr; } .ap.many #ap-new { order: -1; }
.ap .ks { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 8px; } .ap .ks span { border: 1px solid #cbd5e1; border-radius: 8px; padding: 4px 10px; font-weight: 600; color: #334155; } .ap .ks b { font-size: 16px; margin-right: 5px; color: #0b1d4a; } .ap .ks .ok b { color: #166534; } .ap .ks .no b { color: #b91c1c; }
.ap table { width: 100%; border-collapse: collapse; } .ap th { text-align: left; font-size: 12px; background: #e0ecfa; color: #0b1d4a; padding: 6px 7px; } .ap td { border-top: 1px solid #e2e8f0; padding: 4px 5px; vertical-align: top; } .ap .tw { max-height: 420px; overflow: auto; border: 1px solid #cbd5e1; border-radius: 8px; } .ap th { position: sticky; top: 0; }
.ap th:nth-last-child(-n+2), .ap td:nth-last-child(-n+2) { width: 1%; white-space: nowrap; }
.ap td textarea { min-height: 34px; resize: vertical; } .ap td small { color: #475569; }
.ap .err { border-color: #dc2626 !important; background: #fef2f2 !important; } .ap .gs { border-color: #d97706 !important; background: #fffbeb !important; }
.ap .tag { display: inline-block; white-space: nowrap; border-radius: 6px; padding: 3px 8px; font-size: 12px; font-weight: 700; margin-top: 4px; } .ap .tag.ok { background: #dcfce7; color: #166534; } .ap .tag.no { background: #fee2e2; color: #b91c1c; } .ap .tag.gs { background: #fef3c7; color: #92400e; }
.ap .sv { display: flex; gap: 6px; align-items: center; font-weight: 600; } .ap .sv input { width: auto; }
.ap .ft2 { display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap; margin-top: 9px; }
.lbl { position: relative; } .lbl.added { outline: 2px solid #0f766e; outline-offset: 1px; }
.lbl .rm { position: absolute; left: 42%; bottom: 3px; border: 1px solid #fca5a5; background: #fff; color: #b91c1c; border-radius: 5px; font: 700 11px Inter, Arial, sans-serif; padding: 2px 8px; cursor: pointer; }
@media (max-width: 760px) { .ap { grid-template-columns: 1fr; } }
@media print { .ap, .lbl .rm { display: none !important; } .lbl.added { outline: 0; } .bar { display: none; } body { margin: 0; background: #fff; } .grid { padding: 0; } }
</style></head><body class="${colorful ? 'colorful' : ''}">
<div class="bar"><b id="lcount">Dispatch labels — ${list.length} request${list.length === 1 ? '' : 's'} · ${fmt(totalTags)} tags (each label once)</b>
  <button id="pbtn" style="font-weight:700"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px;margin-right:4px"><path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v7H6z"/></svg>Print</button>
  <button id="pdfbtn" style="font-weight:700;background:#16a34a;color:#fff;border-color:#16a34a"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px;margin-right:4px"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>Download PDF</button>
  <button id="addbtn" type="button" aria-expanded="false" hidden><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>Add address label</button>
  <span>Style: <span class="grp"><button class="th ${colorful ? 'on' : ''}" data-colorful="1">Colorful Label</button><button class="th ${!colorful ? 'on' : ''}" data-colorful="0">Standard B&W</button></span></span>
  <span>Font: <span class="grp">${Object.entries(LABEL_FONTS).map(([k, v]) => `<button class="ft ${k === fontKey ? 'on' : ''}" data-font="${k}" style="font-family:${esc(v.css)}">${esc(v.label)}</button>`).join('')}</span></span>
  <span>Text size: <span class="grp"><button class="sz" data-sz="9">A−</button><button class="sz" data-sz="10.5">A</button><button class="sz" data-sz="12">A+</button><button class="sz" data-sz="14">A++</button></span></span>
  <span style="color:#666;font-size:12px">Each label is only as tall as its text — no empty space, labels packed 2 per row · Download PDF = PDF file.</span></div>
<div class="ap" id="ap" hidden>
  <section><h3>Saved address</h3><input id="ap-q" type="search" autocomplete="off" placeholder="Name, mobile, pincode, ID, TL or address" aria-label="Search saved addresses"><div class="res" id="ap-res"></div><p class="msg" id="ap-sm">Type at least 3 letters or digits.</p></section>
  <section id="ap-new"><h3>New address</h3><label>Paste all details<textarea id="ap-paste" rows="6" placeholder="Paste one address or many, in any format: WhatsApp message, Excel rows, one line, with | or commas. Everything below fills by itself."></textarea></label>
    <div class="two" id="ap-one"><label>Name *<input id="ap-name" autocomplete="off"></label><label>Mobile *<input id="ap-mobile" inputmode="numeric" autocomplete="off"></label><label>Pincode *<input id="ap-pin" inputmode="numeric" maxlength="6" autocomplete="off"></label><label>Agent ID<input id="ap-id" autocomplete="off"></label><label class="wide">Address *<textarea id="ap-addr" rows="2"></textarea></label></div><div id="ap-many" hidden></div>
    <div class="ft2"><label class="sv"><input type="checkbox" id="ap-save" checked>Save in Agents Address (site + Google Sheet)</label><button type="button" class="go" id="ap-add">Add label</button></div><p class="msg" id="ap-nm" role="status"></p></section>
</div>
<div class="grid">${cells || '<div class="empty">No request selected.</div>'}</div>
</body></html>`;
  }
  /** Labels → PDF (direct download) — same v3 label; auto height, packed into 2 columns (shortest column first). */
  function labelsPdf(items, opts) {
    const o = opts || {};
    const list = (Array.isArray(items) ? items : []).filter(Boolean);
    if (!FF.pdf || !list.length) return null;
    const f = dispatchFrom();
    const ps = [9, 10.5, 12, 14].includes(Number(o.size)) ? Number(o.size) : 10.5;
    const colorful = o.colorful !== false;
    const MMPT = 25.4 / 72;
    const W = 210, H = 297, MG = 6, GAP = 2.5;
    const lw = (W - 2 * MG - GAP) / 2;
    const FONT = labelFont(o.font) === 'inter' ? FF.pdf.FONT : LABEL_FONTS[labelFont(o.font)].css;
    const MONO = 'ui-monospace, Menlo, Consolas, monospace';
    const em = (pct) => ps * MMPT * pct;       // font size (mm)
    // draw (or measure, when ctx is null-ish dry) one label at x0,y0 → returns its height (mm)
    const drawOne = (pg, it, x0, y0, hKnown, dry) => {
      const { ctx, px } = pg;
      const fnt = (pct, w, fam) => { ctx.font = `${w || 400} ${px(em(pct))}px ${fam || FONT}`; };
      const put = (str, x, y, align) => { if (dry) return; ctx.save(); if (align) ctx.textAlign = align; ctx.fillText(str, px(x), px(y)); ctx.restore(); };
      const t = it.to || {};
      const tone = colorful ? labelTone(it) : '#0f172a';
      const PADX = 2.4, ix = x0 + PADX, iw = lw - 2 * PADX;
      if (!dry && hKnown) {
        ctx.save(); ctx.fillStyle = '#fff'; ctx.fillRect(px(x0), px(y0), px(lw), px(hKnown));
        ctx.strokeStyle = '#0f172a'; ctx.lineWidth = px(0.35); ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px(x0), px(y0), px(lw), px(hKnown), px(1.6)); else ctx.rect(px(x0), px(y0), px(lw), px(hKnown));
        ctx.stroke(); ctx.restore();
      }
      // head band
      const HB = em(0.9) * 1.55 + 0.6;
      if (!dry) { ctx.save(); ctx.fillStyle = tone; ctx.fillRect(px(x0 + 0.2), px(y0 + 0.2), px(lw - 0.4), px(HB)); ctx.restore(); }
      ctx.fillStyle = '#fff'; fnt(0.88, 900); put('DELIVER TO', ix, y0 + HB * 0.72);
      fnt(0.74, 700); put(`${String(it.addressOnly ? 'Address' : (it.kind || 'FASTag')).toUpperCase()}${it.day ? ` · ${it.day}` : ''}`, ix + iw, y0 + HB * 0.72, 'right');
      // side boxes (pincode + total)
      const lines = it.addressOnly ? [] : (it.lines || []);
      const total = lines.reduce((a, l) => a + num(l.qty), 0);
      const SW = 19, top = y0 + HB + 1.4;
      let sy = top;
      if (t.pincode) {
        const bh = em(0.58) * 1.3 + em(1.18) * 1.25 + 0.8;
        if (!dry) { ctx.save(); ctx.strokeStyle = '#0f172a'; ctx.lineWidth = px(0.35); ctx.strokeRect(px(ix + iw - SW), px(sy), px(SW), px(bh)); ctx.restore(); }
        ctx.fillStyle = '#475569'; fnt(0.58, 800); put('PINCODE', ix + iw - SW / 2, sy + em(0.58) * 1.2, 'center');
        ctx.fillStyle = '#0f172a'; fnt(1.18, 800, MONO); put(String(t.pincode), ix + iw - SW / 2, sy + bh - 0.9, 'center');
        sy += bh + 1;
      }
      if (lines.length) {
        const bh = em(1.28) * 1.1 + em(0.58) * 1.3 + 0.8;
        if (!dry) { ctx.save(); ctx.fillStyle = '#f1f5f9'; ctx.fillRect(px(ix + iw - SW), px(sy), px(SW), px(bh)); ctx.restore(); }
        ctx.fillStyle = tone; fnt(1.28, 900); put(fmt(total), ix + iw - SW / 2, sy + em(1.28) * 1.0 + 0.2, 'center');
        ctx.fillStyle = '#475569'; fnt(0.58, 800); put(String(it.unit || 'tags').toUpperCase(), ix + iw - SW / 2, sy + bh - 0.6, 'center');
        sy += bh;
      }
      // key : value rows
      const kv = [['NAME', t.name || '—', 1.22, 900], ...(t.mobile ? [['MOB', t.mobile, 1.08, 800]] : []), ...(t.address ? [['ADDRESS', t.address, 0.92, 400]] : [])];
      const aref = agentRef(it);
      if (aref) { const i = aref.indexOf(':'); kv.push([aref.slice(0, i).toUpperCase(), aref.slice(i + 1).trim(), 0.86, 700]); }
      fnt(0.72, 800); const kW = Math.max(...kv.map(([k]) => ctx.measureText(k).width / px(1))) + 1;
      const vx = ix + kW + 2.2, vw = Math.max(15, iw - SW - 2 - kW - 2.2);
      let y = top;
      kv.forEach(([k, v, pct, w]) => {
        fnt(pct, w); const ls = FF.pdf.wrap(ctx, String(v), px(vw)); const step = em(pct) * 1.28;
        const base = y + step * 0.8;
        ctx.fillStyle = '#475569'; fnt(0.72, 800); put(k, ix, base); ctx.fillStyle = '#64748b'; fnt(0.8, 400); put(':', ix + kW + 0.4, base);
        ctx.fillStyle = '#0f172a'; fnt(pct, w); ls.forEach((l, i) => put(l, vx, base + i * step));
        y += ls.length * step + 0.3;
      });
      y = Math.max(y, sy) + 1.2;
      // horizontal item table (6 per block)
      if (lines.length) {
        const rh1 = em(0.8) * 1.45, rh2 = em(1.04) * 1.45;
        fnt(0.64, 800); const head = lineHead(it); const hw = ctx.measureText(head).width / px(1) + 2;
        chunk(lines, 6).forEach((part) => {
          const cw = (iw - hw) / part.length;
          if (!dry) {
            ctx.save(); ctx.fillStyle = '#f1f5f9'; ctx.fillRect(px(ix), px(y), px(hw), px(rh1 + rh2)); ctx.fillStyle = '#f8fafc'; ctx.fillRect(px(ix + hw), px(y), px(iw - hw), px(rh1));
            ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = px(0.25); ctx.strokeRect(px(ix), px(y), px(iw), px(rh1 + rh2));
            ctx.beginPath(); ctx.moveTo(px(ix), px(y + rh1)); ctx.lineTo(px(ix + iw), px(y + rh1));
            for (let i = 0; i <= part.length - 1; i++) { const xx = ix + hw + i * cw; ctx.moveTo(px(xx), px(y)); ctx.lineTo(px(xx), px(y + rh1 + rh2)); }
            ctx.stroke(); ctx.restore();
          }
          ctx.fillStyle = '#475569'; fnt(0.64, 800); put(head, ix + 1, y + rh1 * 0.7); put('QTY', ix + 1, y + rh1 + rh2 * 0.7);
          part.forEach((l, i) => {
            const cx = ix + hw + i * cw + cw / 2;
            fnt(0.8, 600); let nm = String(l.name); while (nm.length > 2 && ctx.measureText(nm).width / px(1) > cw - 1) nm = nm.slice(0, -1);
            ctx.fillStyle = '#0f172a'; put(nm, cx, y + rh1 * 0.7, 'center');
            fnt(1.04, 900); put(fmt(l.qty), cx, y + rh1 + rh2 * 0.72, 'center');
          });
          y += rh1 + rh2 + 0.6;
        });
        y += 0.6;
      }
      // foot
      const fh = em(0.66) * 1.5 + 0.4;
      if (!dry) { ctx.save(); ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = px(0.25); ctx.setLineDash([px(0.8), px(0.8)]); ctx.beginPath(); ctx.moveTo(px(x0 + 0.4), px(y)); ctx.lineTo(px(x0 + lw - 0.4), px(y)); ctx.stroke(); ctx.restore(); }
      ctx.fillStyle = '#334155'; fnt(0.66, 700); put(`From: ${f.name}`, ix, y + fh * 0.72);
      put(it.courier ? `Courier: ${it.courier}` : 'Courier: ____________', ix + iw, y + fh * 0.72, 'right');
      return y + fh - y0;
    };
    const canvases = [];
    let pg = null, col = [MG, MG];
    const newPage = () => { pg = FF.pdf.page(W, H); canvases.push(pg.canvas); col = [MG, MG]; };
    newPage();
    list.forEach((it) => {
      const h = drawOne(pg, it, 0, 0, 0, true);
      let c = col[0] <= col[1] ? 0 : 1;
      if (col[c] + h > H - MG && col[c] > MG) { const o2 = 1 - c; if (col[o2] + h <= H - MG) c = o2; else { newPage(); c = 0; } }
      const x0 = MG + c * (lw + GAP), y0 = col[c];
      drawOne(pg, it, x0, y0, h, false);
      col[c] = y0 + h + GAP;
    });
    return FF.pdf.build(canvases);
  }
  /** Chuni requests → PDF download (print popup ki zaroorat nahi). */
  async function downloadPdf(requests, opts) {
    const items = uniqueRequests(requests).map(labelItem);
    if (!items.length) { U.toast('Select ☑ requests first', 'warn'); return false; }
    try { if (FF.lazy && FF.lazy.need) await FF.lazy.need('pdf'); } catch { /* ignore */ }
    if (!FF.pdf) { U.toast('PDF module did not load — refresh the page', 'err'); return false; }
    const po = { size: 10.5, rows: 5, ...(opts || {}) };
    po.font = labelFont(po.font);
    await ensureLabelFont(po.font);
    const blob = labelsPdf(items, po);
    if (!blob) { U.toast('PDF was not created', 'err'); return false; }
    const name = items.length === 1 ? `${items[0].agentName ? `${items[0].agentName} - ` : ''}Dispatch Label.pdf` : `dispatch-labels-${items.length}-${new Date().toISOString().slice(0, 10)}.pdf`;
    FF.pdf.download(blob, name);
    U.toast(`📄 PDF downloaded — ${items.length} label${items.length === 1 ? '' : 's'}`, 'ok');
    if (!dispatchFrom().has && isAdmin()) U.toast('ℹ️ Fill the FROM address in Settings → 📲 Contacts — it is the one printed on the label', 'info');
    return true;
  }
  /** Ek request ka label HTML (old export — smoke/tests isi ko use karte hain). Ab 1 request = 1 label. */
  function dispatchLabelHtml(r, opts) {
    return labelsHtml([labelItem(r)], opts);
  }
  /** Har request sirf EK baar (same ID dobara aaye to chhod do) — print kabhi repeat na ho. */
  function uniqueRequests(requests) {
    const seen = new Set();
    return (Array.isArray(requests) ? requests : []).filter((r) => r && r.id && !seen.has(r.id) && seen.add(r.id));
  }
  /** v3.125.1107 — "Add address label" in the label window: a saved address by search, or a new one by paste. A new one is also kept in
   *  Agents Address (site + Google Sheet). The labels are added to `requests`, so Print and PDF both have them. */
  const addrReq = (x) => ({ id: `ADDR-${x.key}`, at: new Date().toISOString(), status: 'approved', addressOnly: true, rows: [], agent: { name: x.name, dispatchName: x.name, mobile: x.mobile, address: x.address, pincode: x.pincode, agentId: x.id || '', tl: x.tl || '', channel: x.channel || 'ff' } });
  function wireAddLabel(w, requests, st, after) {
    const doc = w.document, $ = (id) => doc.getElementById(id), btn = $('addbtn'), box = $('ap');
    if (!btn || !box || state.publicMode || isPublic() || !(FF.auth && FF.auth.user)) return;
    const added = new Set(), msg = (id, t, cls) => { const el = $(id); el.textContent = t || ''; el.className = `msg ${cls || ''}`; };
    let book = null, found = [], many = null, seq = 0, timer = null;
    const needBook = async () => { if (!FF.addressBook && FF.lazy) await FF.lazy.inject('addressBook'); book = FF.addressBook; return book; };
    btn.hidden = false;
    btn.addEventListener('click', () => { box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden)); if (!box.hidden) { needBook().catch(() => {}); $('ap-q').focus(); } });
    const redraw = () => {
      const items = uniqueRequests(requests).map(labelItem), page = new w.DOMParser().parseFromString(labelsHtml(items, st), 'text/html');
      doc.querySelector('.grid').innerHTML = page.querySelector('.grid').innerHTML; $('lcount').textContent = page.getElementById('lcount').textContent;
      doc.querySelectorAll('.grid .lbl').forEach((el, i) => {
        const id = items[i].id; if (!added.has(id)) return;
        el.classList.add('added'); const b = doc.createElement('button'); b.type = 'button'; b.className = 'rm'; b.textContent = 'Remove';
        b.addEventListener('click', () => { added.delete(id); const k = requests.findIndex((r) => r.id === id); if (k >= 0) requests.splice(k, 1); redraw(); paintFound(); });
        el.appendChild(b);
      });
      after();
    };
    const put = (list) => { let n = 0; list.forEach((x) => { const r = addrReq(x); if (requests.some((y) => y.id === r.id)) return; requests.push(r); added.add(r.id); n++; }); if (n) { redraw(); paintFound(); } return n; };
    // ---- saved address
    function paintFound() {
      $('ap-res').innerHTML = found.map((x, i) => { const on = requests.some((r) => r.id === `ADDR-${x.key}`); return `<div class="r"><div><b>${esc(x.name || '—')}</b> · ${esc(x.mobile || 'no mobile')} · ${esc(x.pincode || 'no pincode')}<br><small>${esc([x.id ? `ID ${x.id}` : '', x.channel === 'gv' ? 'GV' : 'FF', x.tl ? `TL ${x.tl}` : '', x.address || 'no address'].filter(Boolean).join(' · '))}</small></div><button type="button" data-i="${i}"${on ? ' disabled' : ''}>${on ? 'Added' : 'Add'}</button></div>`; }).join('');
    }
    const search = async () => {
      const q = clean($('ap-q').value), my = ++seq;
      if (q.length < 3) { found = []; paintFound(); msg('ap-sm', 'Type at least 3 letters or digits.'); return; }
      msg('ap-sm', 'Searching…');
      try {
        const out = await FF.auth.api(`/api/address-book?limit=30&fields=name,mobile,pincode,id,tl,address&q=${encodeURIComponent(q.replace(/[,;]+/g, ' '))}`);
        if (my !== seq) return;
        found = (out && out.rows) || []; paintFound();
        msg('ap-sm', !found.length ? 'No saved address found. Add it as a new address.' : out.total > found.length ? `${fmt(out.total)} found, first ${found.length} shown. Type more to narrow it.` : `${fmt(found.length)} found`);
      } catch (e) { if (my === seq) { found = []; paintFound(); msg('ap-sm', (e && e.message) || 'Search did not work. Try again.', 'bad'); } }
    };
    $('ap-q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, 180); });
    $('ap-res').addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b && found[Number(b.dataset.i)]) put([found[Number(b.dataset.i)]]); });
    // ---- new address
    const F = { name: 'ap-name', mobile: 'ap-mobile', pincode: 'ap-pin', id: 'ap-id', address: 'ap-addr' };
    const bad = (x) => (clean(x.name).length < 2 ? 'name' : !/^[6-9]\d{9}$/.test(digits(x.mobile).slice(-10)) ? 'mobile (10 digits)' : clean(x.address).length < 5 ? 'address' : !/^[1-9]\d{5}$/.test(digits(x.pincode)) ? 'pincode (6 digits)' : '');
    const stateOf = (x) => { const b = bad(x); return b ? ['no', `Check ${b.split(' ')[0]}`] : x.nameGuess ? ['gs', 'Check name'] : ['ok', 'Ready']; };
    const good = () => many.filter((x) => !bad(x)).length;
    const errs = (x) => ({ name: clean(x.name).length < 2 ? 'err' : x.nameGuess ? 'gs' : '', mobile: /^[6-9]\d{9}$/.test(digits(x.mobile).slice(-10)) ? '' : 'err', pincode: /^[1-9]\d{5}$/.test(digits(x.pincode)) ? '' : 'err', address: clean(x.address).length < 5 ? 'err' : '', id: '' });
    const label = () => {
      $('ap-add').textContent = many ? `Add ${good()} label${good() === 1 ? '' : 's'}` : 'Add label'; $('ap-one').style.display = many ? 'none' : ''; $('ap-many').hidden = !many; box.classList.toggle('many', !!many);
      if (!many) { $('ap-many').innerHTML = ''; return; }
      const f = (x, i, k, w) => `<td style="width:${w}"><input data-m="${i}|${k}" class="${errs(x)[k]}" value="${esc(x[k] || (k === 'mobile' && x.badMobile) || '')}" aria-label="${k} ${i + 1}">${k === 'mobile' && x.mobile2 ? `<small>also ${esc(x.mobile2)}</small>` : ''}</td>`;
      $('ap-many').innerHTML = `<div class="ks"><span><b>${many.length}</b>addresses found</span><span class="ok"><b>${good()}</b>ready</span>${many.length - good() ? `<span class="no"><b>${many.length - good()}</b>to check</span>` : ''}</div><div class="tw"><table><thead><tr><th>#</th><th>Name</th><th>Mobile</th><th>Pincode</th><th>Agent ID</th><th>Address</th><th>Status</th><th></th></tr></thead><tbody>${many.map((x, i) => { const s1 = stateOf(x); return `<tr><td>${i + 1}</td>${f(x, i, 'name', '17%')}${f(x, i, 'mobile', '12%')}${f(x, i, 'pincode', '8%')}${f(x, i, 'id', '11%')}<td><textarea data-m="${i}|address" rows="2" class="${errs(x).address}" aria-label="address ${i + 1}">${esc(x.address)}</textarea></td><td><span class="tag ${s1[0]}" data-t="${i}">${s1[1]}</span></td><td><button type="button" data-x="${i}">Remove</button></td></tr>`; }).join('')}</tbody></table></div>`;
    };
    $('ap-many').addEventListener('change', (e) => { const el = e.target.closest('[data-m]'); if (!el || !many) return; const [i, k] = el.dataset.m.split('|'); many[i][k] = el.value; if (k === 'name') many[i].nameGuess = false; label(); });
    $('ap-many').addEventListener('click', (e) => { const b = e.target.closest('[data-x]'); if (!b || !many) return; many.splice(Number(b.dataset.x), 1); if (!many.length) many = null; label(); });
    $('ap-name').addEventListener('input', () => { one0.nameGuess = false; $('ap-name').className = ''; });
    /** A name or ID the text does not give is taken from what the site knows about the mobile number. */
    const known = async (list, raw) => {
      let hit = false;
      await Promise.all(list.filter((x) => /^[6-9]\d{9}$/.test(x.mobile || '') && (!x.name || x.nameGuess || !x.id)).slice(0, 25).map(async (x) => {
        try {
          const o = await FF.auth.api(`/api/address-book/lookup?mobile=${x.mobile}`), f = (o && o.found) || {}, nm = f.name || ((o && o.existing) || []).map((y) => y.name).find(Boolean) || '';
          if (nm && (!x.name || x.nameGuess)) { const was = x.nameGuess ? x.name : ''; x.name = nm; x.nameGuess = false; hit = true; const a = was ? `${was} ${x.address}` : x.address; x.address = norm(a).startsWith(norm(nm)) ? clean(a.slice(nm.length)).replace(/^[,\s-]+/, '') : x.address; }
          if (f.id && !x.id) { x.id = f.id; hit = true; }
        } catch { /* only a help */ }
      }));
      return hit && raw === $('ap-paste').value;
    };
    let one0 = {};
    const showOne = (x) => { one0 = x; Object.entries(F).forEach(([k, id]) => { $(id).value = x[k] || (k === 'mobile' && x.badMobile) || ''; $(id).className = errs(x)[k]; }); const miss = bad(x); msg('ap-nm', miss ? `Check the ${miss}.` : x.nameGuess ? 'Filled. Check the name once, the text does not show where it ends.' : 'All details found.', miss || x.nameGuess ? 'bad' : 'ok'); };
    const showMany = () => { label(); const no = many.length - good(); msg('ap-nm', no ? `${no} not complete: fix the red boxes, or they are left out.` : 'All complete.', no ? 'bad' : 'ok'); };
    const paste = async () => {
      const raw = $('ap-paste').value; many = null;
      if (!raw.trim()) { label(); Object.values(F).forEach((id) => { $(id).value = ''; $(id).className = ''; }); msg('ap-nm', ''); return; }
      try { if (!book) await needBook(); } catch { /* typed by hand */ }
      if (!book || raw !== $('ap-paste').value) return;
      const parts = book.split(raw).map(book.parse); if (!parts.length) { label(); return; }
      if (parts.length > 1) { many = parts; showMany(); } else { label(); showOne(parts[0]); }
      const before = JSON.stringify(parts);
      if (await known(parts, raw)) { if (many === parts && !$('ap-many').contains(doc.activeElement)) showMany(); else if (!many && parts.length === 1 && Object.entries(F).every(([k, id]) => $(id).value === (JSON.parse(before)[0][k] || ''))) showOne(parts[0]); }
    };
    $('ap-paste').addEventListener('input', paste);
    const saved = async (rows) => {
      const n = rows.length, t = n > 1 ? `${n} labels added` : 'Label added';
      msg('ap-nm', `${t}. Saving the address…`, 'ok');
      for (let left = 3; ; left--) {
        try {
          const out = await FF.auth.api('/api/address-book/save-many', 'POST', { rows });
          if (out && out.bad && out.bad.length) { msg('ap-nm', `${t}. Not saved: ${out.bad.map((b) => `${b.name} (${b.why})`).join(', ')}`, 'bad'); return; }
          msg('ap-nm', `${t}. Saved in Agents Address, writing to the Google Sheet…`, 'ok'); break;
        } catch (e) {
          const c = Number(e && e.status) || 0;
          if (left > 0 && (!c || c >= 500 || c === 429)) { await new Promise((ok) => setTimeout(ok, 2500)); continue; }
          msg('ap-nm', `${t}, but the address was not saved: ${(e && e.message) || 'try again'}`, 'bad'); return;
        }
      }
      for (let i = 0; i < 12 && !w.closed; i++) {
        await new Promise((ok) => setTimeout(ok, 2500));
        try { const s = (await FF.auth.api('/api/address-book/status')).sync || {}; if (!s.running && !s.pending) { msg('ap-nm', `${t}. Saved in Agents Address and in the Google Sheet.`, 'ok'); return; } } catch { /* asked again */ }
      }
      if (!w.closed) msg('ap-nm', `${t}. Saved on the site. The Google Sheet is slow, the entry goes there by itself.`, 'ok');
    };
    $('ap-add').addEventListener('click', () => {
      const one = Object.fromEntries(Object.entries(F).map(([k, id]) => [k, clean($(id).value)])), list = (many || [one]).filter((x) => !bad(x));
      if (!list.length) { msg('ap-nm', `Fill the ${bad((many || [one])[0])}.`, 'bad'); return; }
      const rows = list.map((x) => ({ name: clean(x.name), mobile: digits(x.mobile).slice(-10), pincode: digits(x.pincode), id: clean(x.id), address: clean(x.address) }));
      const n = put(rows.map((x) => ({ ...x, key: `new|${x.mobile}|${norm(x.address)}`, channel: isGvId(x.id) ? 'gv' : 'ff' })));
      if (!n) { msg('ap-nm', 'This label is already on the page.', 'bad'); return; }
      $('ap-paste').value = ''; Object.values(F).forEach((id) => { $(id).value = ''; $(id).className = ''; }); const left = many && many.filter(bad); many = left && left.length ? left : null; label(); if (!many) $('ap-paste').focus();
      if ($('ap-save').checked) saved(rows); else msg('ap-nm', `${n > 1 ? `${n} labels` : 'Label'} added. Not saved in Agents Address.`, 'ok');
    });
  }
  /** Print window ke buttons opener se bind karo — popup ke andar inline <script> site ki CSP se block hota hai
   *  (isi wajah se pehle Print / size / per-page buttons kaam nahi karte the). */
  function wireLabelWindow(w, requests, initOpts) {
    const doc = w.document;
    const H = {}; [3, 4, 5, 6].forEach((n) => { H[n] = `${((283 - (n - 1) * 2.5) / n).toFixed(1)}mm`; });
    const st = { size: (initOpts && initOpts.size) || 10.5, rows: (initOpts && initOpts.rows) || 5, colorful: !initOpts || initOpts.colorful !== false, font: labelFont(initOpts && initOpts.font) };
    const each = (sel, fn) => Array.prototype.forEach.call(doc.querySelectorAll(sel), fn);
    // 📐 v231 — auto-fit: jis label ka content (lamba address) box se bahar jaye, sirf usi ka text chhota (min 6pt)
    const over = (el) => el && el.scrollHeight > el.clientHeight + 1;
    const fit = () => each('.lbl', (l) => {
      let size = st.size; l.style.fontSize = `${size}pt`;
      const to = l.querySelector('.to');
      let guard = 0;
      while ((over(l) || over(to)) && size > 6 && guard++ < 40) { size = Math.round((size - 0.25) * 100) / 100; l.style.fontSize = `${size}pt`; }
      l.classList.toggle('fitted', size < st.size);
    });
    const fitSoon = () => { fit(); try { w.setTimeout(fit, 250); w.setTimeout(fit, 900); } catch { /* ignore */ } };
    const mark = (sel, attr, v) => each(sel, (b) => b.classList.toggle('on', b.getAttribute(attr) === String(v)));
    mark('.sz', 'data-sz', st.size); mark('.rp', 'data-rows', st.rows); mark('.th', 'data-colorful', st.colorful ? '1' : '0'); mark('.ft', 'data-font', st.font);
    each('.ft', (b) => b.addEventListener('click', () => {
      st.font = labelFont(b.getAttribute('data-font')); saveLabelFont(st.font);
      each('.grid, .lbl', (el) => { el.style.fontFamily = LABEL_FONTS[st.font].css; });
      mark('.ft', 'data-font', st.font);
      try { if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(fitSoon); } catch { /* ignore */ }
      fitSoon();
    }));
    each('.sz', (b) => b.addEventListener('click', () => { st.size = Number(b.getAttribute('data-sz')); mark('.sz', 'data-sz', st.size); fitSoon(); }));
    each('.rp', (b) => b.addEventListener('click', () => { st.rows = Number(b.getAttribute('data-rows')); each('.lbl', (l) => { l.style.height = H[st.rows]; }); mark('.rp', 'data-rows', st.rows); fitSoon(); }));
    each('.th', (b) => b.addEventListener('click', () => {
      st.colorful = b.getAttribute('data-colorful') === '1';
      if (doc.body && doc.body.classList) doc.body.classList.toggle('colorful', st.colorful);
      mark('.th', 'data-colorful', st.colorful ? '1' : '0');
      fitSoon();
    }));
    wireAddLabel(w, requests, st, () => { mark('.sz', 'data-sz', st.size); fitSoon(); });
    fitSoon();
    try { w.addEventListener('load', fit); w.addEventListener('beforeprint', fit); } catch { /* ignore */ }
    const pb = doc.getElementById('pbtn');
    if (pb) pb.addEventListener('click', () => { try { w.focus(); w.print(); } catch { /* ignore */ } });
    const pdfb = doc.getElementById('pdfbtn');
    if (pdfb) pdfb.addEventListener('click', () => { downloadPdf(requests, { size: st.size, rows: st.rows, colorful: st.colorful, font: st.font }); });
  }
  /** Print window kholo — har request ek hi baar. */
  function openPrint(requests, opts) {
    const uniq = uniqueRequests(requests);
    const items = uniq.map(labelItem);
    if (!items.length) { U.toast('Select ☑ requests first', 'warn'); return; }
    const w = window.open('', '_blank', 'width=1000,height=800');
    if (!w || !w.document) { U.toast('Popup was blocked — use the 📄 PDF download button or allow popups in the browser', 'warn'); return; }
    const cfg = { size: 10.5, rows: 5, colorful: true, font: labelFont(), ...(opts || {}) };
    w.document.open(); w.document.write(labelsHtml(items, cfg)); w.document.close();
    wireLabelWindow(w, uniq, cfg);
    try { w.focus(); } catch { /* ignore */ }
    if (!dispatchFrom().has && isAdmin()) U.toast('ℹ️ Fill the FROM address in Settings → 📲 Contacts — it is the one printed on the label', 'info');
  }

  // ---- 🔁 duplicate warning (submit se pehle) ----------------------------------------------------
  /** 🔁 Repeat review — har repeat agent ke liye asli stock + issuance (sheet data) + pehle kitna maanga tha. */
  const DUP_REASONS = [
    ['stock-low', 'Stock is low / finished, issuance is running'],
    ['not-received', 'Previous request tags not received yet'],
    ['extra-qty', 'Agent asked for extra / different quantity'],
    ['mistake', 'Earlier request had a wrong (lower) quantity'],
    ['other', 'Other reason (will add in note)']
  ];
  // ---- v3.125.1087 — the same material / device asked again by the same agent, at any time (req.itemRepeat comes from the server) ----
  const ITEM_REASONS = [
    ['item-damaged', 'Earlier item is lost, damaged or not working'],
    ['item-not-received', 'Earlier item was not received'],
    ['item-more', 'More quantity is needed'],
    ['item-person', 'It is for another person or counter'],
    ['item-other', 'Other reason (will add in note)']
  ];
  const dupWhy = (k) => ([...DUP_REASONS, ...ITEM_REASONS].find((r) => r[0] === k) || [])[1] || k;
  const REP_IC = '<svg class="rep-ic" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>';
  const nthOf = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
  const repOf = (r) => (r && r.itemRepeat && Array.isArray(r.itemRepeat.items) && r.itemRepeat.items.length ? r.itemRepeat : null);
  const repStatus = (s) => String((STATUS[s] || STATUS.pending).label).replace(/^[^A-Za-z]+/, '');
  /** Red badge for the request tables: which time it is, and when the item was asked for last. */
  function repBadgeHtml(r) {
    const rep = repOf(r); if (!rep) return '';
    return `<div class="rep-cell"><span class="rep-b">${REP_IC}Repeat · ${esc(nthOf(rep.n))} time</span>${rep.items.slice(0, 3).map((x) => `<small>${esc(x.name)}: last ${esc(longDate(x.last.at))} · ${repStatus(x.last.status)}</small>`).join('')}</div>`;
  }
  function repListHtml(rep) {
    return `<table class="rep-tab"><thead><tr><th>Date</th><th>No.</th><th>Item</th><th>Status</th><th>By</th></tr></thead><tbody>${rep.list.map((x) => `<tr><td>${esc(longDate(x.at))}</td><td>${x.no ? `#${esc(x.no)}` : esc(x.id)}</td><td>${x.items.map((i) => `${esc(i.name)} × ${fmt(i.qty)}${i.review ? ` <small>(${i.review === 'no' ? 'item rejected' : 'item on hold'})</small>` : ''}`).join('<br>')}</td><td><span class="badge ${(STATUS[x.status] || STATUS.pending).tone}">${repStatus(x.status)}</span></td><td>${esc(x.by || '—')}</td></tr>`).join('')}</tbody></table>${rep.more ? `<small class="dim">+${fmt(rep.more)} older</small>` : ''}`;
  }
  /** Box on top of the admin's detail panel. */
  function repBoxHtml(r) {
    const rep = repOf(r); if (!rep) return '';
    return `<section class="rep-box" role="note"><h4>${REP_IC}Repeat request</h4><p>${rep.items.map((x) => `<b>${esc(x.name)}</b> is asked for the <b>${esc(nthOf(x.n))} time</b> (${fmt(x.qty)} asked before)`).join('<br>')}</p>${repListHtml(rep)}</section>`;
  }
  function dupItemsHtml(items) {
    return items.map((a) => `<section class="rep-box"><h4>${REP_IC}${esc(a.agentName || 'Agent')}</h4><p>${a.items.map((x) => `<b>${esc(x.name)}</b> would be asked for the <b>${esc(nthOf(x.n))} time</b> (${fmt(x.qty)} asked before)`).join('<br>')}</p>${repListHtml(a)}</section>`).join('');
  }
  function dupReviewRows(list) {
    const names = new Set();
    (list || []).forEach((d) => (d.matched || []).forEach((m) => names.add(norm(String(m).split(' · ')[0]))));
    const out = [];
    state.rows.filter(rowHasContent).forEach((r) => {
      const rec = state.index ? exactAgent(r) : null;
      const nm = norm(r.name);
      if (!(names.has(nm) || (rec && names.has(norm(rec.name))))) return;
      const ask = rowTotal(r);
      let prev = 0, prevCount = 0;
      (list || []).forEach((d) => {
        const mine = (d.matchedQty || []).filter((q) => norm(q.agentName) === nm || (rec && norm(q.agentName) === norm(rec.name)) || (rec && rec.agentId && String(q.agentId) === String(rec.agentId)));
        if (mine.length) { prevCount++; prev += mine.reduce((n, q) => n + (Number(q.qty) || 0), 0); }
      });
      let verdict = { tone: 'amber', text: 'Agent not found in sheet data — stock / issuance cannot be verified.' };
      let m = null;
      if (rec && !rec.isTl) {
        m = metricNumbers(groupMetrics(rec)).total;
        const cover = coverOf(m.rate, m.stock);
        if (m.stock >= ask + prev && (cover == null || cover >= 15)) verdict = { tone: 'red', text: `Stock is ${fmt(m.stock)}${cover != null ? ` (~${fmt(cover, true)} days cover)` : ''} — another request is probably not needed.` };
        else if (m.cur <= 0 && prev > 0) verdict = { tone: 'amber', text: `No issuance this month but ${fmt(prev)} tags were already requested — earlier tags look unused.` };
        else if (cover != null && cover < 7) verdict = { tone: 'green', text: `Only ~${fmt(cover, true)} days of stock left and issuance is running — looks justified.` };
        else verdict = { tone: 'amber', text: 'Check the numbers above and decide.' };
      }
      out.push({ name: (rec && rec.name) || r.name, ask, prev, prevCount, m, verdict });
    });
    return out;
  }
  function dupReviewHtml(list) {
    const rows = dupReviewRows(list);
    if (!rows.length) return '';
    const body = rows.map((x) => `<tr>
        <td><b>${esc(x.name)}</b></td>
        <td class="num">${fmt(x.ask)}</td>
        <td class="num">${x.prev ? fmt(x.prev) : '—'}${x.prevCount > 1 ? `<small class="dim"> (${fmt(x.prevCount)} req)</small>` : ''}</td>
        <td class="num">${x.m ? fmt(x.m.stock) : '—'}</td>
        <td class="num">${x.m ? fmt(x.m.cur) : '—'}</td>
        <td class="num">${x.m ? fmt(x.m.last) : '—'}</td>
</tr><tr><td colspan="6" style="border-top:0;padding-top:0"><span class="badge ${x.verdict.tone}" style="white-space:normal;display:inline-block;line-height:1.35">${esc(x.verdict.text)}</span></td></tr>`).join('');
    return `<div class="tr-dup-review" id="tr-dup-review"><h4 style="margin:10px 0 4px">📊 Review — real issuance &amp; stock</h4>
      <div style="overflow-x:auto"><table class="tbl"><thead><tr><th>Agent</th><th>Asking now</th><th>Asked before</th><th>📦 Stock</th><th>▶ Issued (this month)</th><th>📅 Last month</th></tr></thead><tbody>${body}</tbody></table></div></div>`;
  }
  function dupWarningHtml() {
    const list = (state.dup && state.dup.list) || [], items = (state.dup && state.dup.items) || [];
    if (!list.length && !items.length) return '';
    const recent = list.filter((d) => d.repeat7 !== false).length;
    const rows = list.map((d) => {
      const v = STATUS[d.status] || STATUS.pending;
      return `<li><b class="mono">${esc(d.id)}</b> <span class="badge ${v.tone}">${v.label}</span>${d.repeat7 === false ? '' : ` <span class="badge red">Within ${fmt(Number(formCfg().repeatDays) || 7)} days</span>`}
        <small class="dim"> · ${fmt(d.total)} tags${d.byName ? ` · by ${esc(d.byName)}` : ''} · ${esc(ago(d.at))}</small></li>`;
    }).join('');
    const dup = state.dup || {};
    const early = !!dup.early;
    const reasons = [...(list.length ? DUP_REASONS : []), ...(items.length ? ITEM_REASONS : [])].map(([k, label]) => `<option value="${esc(k)}"${dup.reason === k ? ' selected' : ''}>${esc(label)}</option>`).join('');
    const ready = !!(dup.ok && dup.reason);
    return `<div class="tr-dup-backdrop" data-tr-dup-backdrop role="dialog" aria-modal="true" aria-label="Repeat request warning"><section class="card tr-dup-warn" id="tr-dup-card"><div class="card-body">
      <h3 style="margin:0 0 6px">⚠️ Repeat request</h3>
      ${items.length ? `<p style="margin:0 0 8px">This agent has asked for the same material or device before.</p>${dupItemsHtml(items)}` : ''}
      ${list.length ? `<p style="margin:0 0 8px">${fmt(list.length)} earlier request${list.length === 1 ? '' : 's'} for this agent${recent ? ` (${fmt(recent)} in the last ${fmt(Number(formCfg().repeatDays) || 7)} days)` : ''}. Review stock and issuance before sending again.</p>
      <ul class="tr-dup-list">${rows}</ul>
      ${dupReviewHtml(list)}` : ''}
      <div class="tr-dup-confirm" style="margin-top:10px;display:grid;gap:8px">
        <label><input type="checkbox" data-tr-dup-ok${dup.ok ? ' checked' : ''}> ${list.length ? 'I reviewed stock and issuance' : 'I checked the earlier requests'} — I still need this request</label>
        <label class="dim small">Reason (required) <select data-tr-dup-reason><option value="">— select reason —</option>${reasons}</select></label>
      </div>
      <div class="btn-row" style="margin-top:8px">
        <button class="btn primary" data-tr-act="${early ? 'dup-ack' : 'dup-force'}" ${ready ? '' : 'disabled'}>✅ ${early ? 'Confirm &amp; continue' : 'Confirm &amp; send'}</button>
        ${list.length ? `<button class="btn" data-tr-act="dup-status" data-id="${esc(list[0].id || '')}">🔎 Check status</button>` : ''}
        <button class="btn" data-tr-act="dup-edit">${early ? 'Cancel' : '✏️ Back to form'}</button>
      </div></div></section></div>`;
  }

  // ---- 📷 Barcode Scan tab (v3.125.442) — scan karte hi barcode ka poora data (kisme map / issued / stock / dispatch) --------
  const SC = { items: [], map: new Map(), q: [], t: 0, sound: true, on: false, stream: null, det: null, reader: null, timer: 0, busy: false, hold: false, code: '', last: { k: '', at: 0 }, ctx: null, torch: false, loaded: false, tries: new Map(), outbox: [], zoom: 1, zmax: 1, alertT: 0 };
  const SC_OUT_KEY = 'ff_tr_scan_out';
  const scOutSave = () => { try { localStorage.setItem(SC_OUT_KEY, JSON.stringify(SC.outbox.slice(-400))); } catch { /* optional */ } };
  try { SC.outbox = JSON.parse(localStorage.getItem(SC_OUT_KEY) || '[]').filter((x) => x && x.code); } catch { SC.outbox = []; }
  const scFmt = (d) => d.slice(0, 6) + '-' + d.slice(6, 9) + '-' + d.slice(9);
  const scValid = (raw) => { const r = String(raw || '').trim(); if (!/^[\d-]+$/.test(r)) return ''; const d = r.replace(/\D/g, ''); return /^\d{16}$/.test(d) ? scFmt(d) : ''; };
  // v3.125.530 — photo / halka scan me aage-peeche extra digit (check char) aa jaye to bhi 16-digit barcode nikalo
  const scValidLoose = (raw) => { const s = String(raw || ''); const v = scValid(s); if (v) return v; const d = s.replace(/[^\d]/g, ''); if (d.length >= 16 && d.length <= 20) { for (let i = 0; i + 16 <= d.length; i++) { const c = d.slice(i, i + 16); if (/^608\d{13}$|^\d{16}$/.test(c) && /^6\d{5}/.test(c)) return scFmt(c); } } return ''; };
  const scTone = { iss: '#16a34a', st: '#0f766e', bc: '#64748b', nf: '#dc2626' };
  const scTime = (iso) => { try { return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
  function scBeep(kind) {
    if (!SC.sound) return;
    try { const A = window.AudioContext || window.webkitAudioContext; if (!A) return; SC.ctx = SC.ctx || new A(); const o = SC.ctx.createOscillator(), g = SC.ctx.createGain(); o.connect(g); g.connect(SC.ctx.destination); o.frequency.value = kind === 'dup' ? 330 : kind === 'bad' ? 220 : 880; g.gain.value = 0.15; o.start(); o.stop(SC.ctx.currentTime + (kind === 'ok' ? 0.09 : 0.2)); } catch { /* optional */ }
  }
  async function scApi(method, path, body) {
    const r = await fetch(path, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    let j = {}; try { j = await r.json(); } catch { /* */ }
    if (!r.ok) { const e = new Error(j.error || ('HTTP ' + r.status)); e.status = r.status; e.pending = !!j.pending; throw e; }
    return j;
  }
  const scQ = (sel) => (rootEl ? rootEl.querySelector(sel) : null);
  function scCard(it) {
    const i = it.info, tone = i ? scTone[i.k] || '#64748b' : '#94a3b8';
    const kv = (k, v) => (v ? `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>` : '');
    const body = i
      ? `<div class="trs-grid">${kv('Class', i.cls)}${kv('Agent', i.agent)}${kv('Agent ID', i.agentId)}${kv('TL', i.tl)}${kv('Tag ID', i.tagId)}${kv(i.k === 'iss' ? 'Issue date' : 'Allocated', i.date)}${kv('Dispatch', i.dispatch)}${kv('Channel', i.ch)}</div>${i.note ? `<div class="trs-note">${esc(i.note)}</div>` : ''}`
      : (it.err ? `<div class="trs-note bad">${esc(it.err)}</div>` : '<div class="trs-note"><span class="wow-sk blk" style="width:70%"></span><span class="wow-sk blk" style="width:45%"></span><span class="wow-sk blk" style="width:60%"></span></div>');
    return `<div class="trs-card${it.fresh ? ' new' : ''}${i && (i.k === 'iss' || i.k === 'nf') ? ' bad' : ''}" style="border-left-color:${tone}"><div class="trs-top"><span class="trs-bc">${esc(it.code)}</span>${i ? `<span class="trs-badge" style="background:${tone}">${esc(i.label)}</span>` : ''}<button class="trs-x" data-sc-del="${esc(it.code)}" title="Hatao">✕</button></div>${body}<div class="trs-time">${esc(scTime(it.at))}</div></div>`;
  }
  function scPaint() {
    const L = scQ('[data-sc-list]'); if (!L) return;
    const c = scQ('[data-sc-count]'); if (c) { const n = SC.items.length, k = { iss: 0, st: 0, bc: 0, nf: 0 }; SC.items.forEach((x) => { if (x.info) k[x.info.k]++; }); c.textContent = `${n} scan · ✅ ${k.iss} · 📦 ${k.st} · 🏢 ${k.bc} · ❓ ${k.nf}`; }
    L.innerHTML = SC.items.length ? SC.items.slice(0, 150).map(scCard).join('') : '<div class="empty-state compact">📷 Scan — the full barcode data will show here instantly</div>';
  }
  function scNote(t, bad) { const n = scQ('[data-sc-note]'); if (n) { n.textContent = t || ''; n.style.color = bad ? '#b91c1c' : '#047857'; } }
  async function scFlush() {
    SC.t = 0; const batch = [...new Set(SC.q.splice(0))]; if (!batch.length) return;
    for (let i = 0; i < batch.length; i += 12) {
      const part = batch.slice(i, i + 12);
      try {
        const j = await scApi('POST', '/api/public/scan-info', { codes: part });
        part.forEach((c) => { const it = SC.map.get(c); if (it) { const had = !!it.info; it.info = (j.info || {})[c] || null; if (it.info && it.info.recheck && (SC.tries.get('rc' + c) || 0) < 4) { SC.tries.set('rc' + c, (SC.tries.get('rc' + c) || 0) + 1); setTimeout(() => scQueue(c), 2000); } it.err = it.info ? '' : 'No data found'; if (it.info && !had && (Date.now() - Date.parse(it.at)) < 60e3) { scAlert(it); try { window.dispatchEvent(new CustomEvent('ff-scan', { detail: { kind: it.info.k, code: it.code, agent: it.info.agent, dispatch: !!it.info.dispatch } })); } catch { /* */ } } } });
      } catch (e) {
        const off = !navigator.onLine || (!e.status && !e.pending);
        part.forEach((c) => { const it = SC.map.get(c); if (!it) return; if (off) { it.err = '📴 Offline — data will arrive as soon as you are back online'; SC.q.push(c); return; } const n = (SC.tries.get(c) || 0) + 1; SC.tries.set(c, n); if (n <= 40 && (e.pending || e.status === 429 || e.status >= 500 || !e.status || e.status === 400)) { it.err = ''; SC.q.push(c); } else it.err = 'Scan again'; });
        if (SC.q.length && !SC.t && !off) SC.t = setTimeout(scFlush, Math.min(9000, 1500 + 700 * Math.max(...part.map((c) => SC.tries.get(c) || 0))));
      }
      scPaint();
    }
  }
  /** ⛔ Galat barcode alert: Issued (already lag chuka) ya stock me nahi — bada laal banner + alag awaaz + vibration. */
  function scAlert(it) {
    const i = it.info; if (!i || (i.k !== 'iss' && i.k !== 'nf')) return;
    let el = document.getElementById('trs-alert');
    if (!el) { el = document.createElement('div'); el.id = 'trs-alert'; el.className = 'trs-alert'; el.addEventListener('click', () => { el.hidden = true; }); document.body.appendChild(el); }
    const iss = i.k === 'iss';
    el.className = 'trs-alert ' + (iss ? 'red' : 'amber');
    el.innerHTML = `<b>${iss ? '⛔ ISSUED — this tag has already been issued' : '⚠️ Not found in stock'}</b><span>${esc(it.code)}${iss && i.agent ? ' · ' + esc(i.agent) : ''}${iss && i.date ? ' · ' + esc(i.date) : ''}</span><small>Tap to remove</small>`;
    el.hidden = false; clearTimeout(SC.alertT); SC.alertT = setTimeout(() => { el.hidden = true; }, 7000);
    if (SC.sound) { scBeep('bad'); setTimeout(() => scBeep('bad'), 260); }
    try { navigator.vibrate && navigator.vibrate([220, 90, 220, 90, 220]); } catch { /* */ }
  }
  function scQueue(c) { SC.q.push(c); if (!SC.t) SC.t = setTimeout(scFlush, 60); }
  async function scOutFlush() {
    if (!SC.outbox.length || !navigator.onLine || SC.outBusy) return; SC.outBusy = true;
    try {
      for (const o of SC.outbox.slice()) {
        try {
          const j = await scApi('POST', '/api/public/scan', { name: o.name, code: o.code, at: o.at, retry: true });
          if (j.dup && !j.mine) scNote(`⚠️ ${o.code} already ${j.by} ne scan kiya tha`, true);
          SC.outbox = SC.outbox.filter((x) => x.code !== o.code); scOutSave();
        } catch (e) { if (e.status === 400) { SC.outbox = SC.outbox.filter((x) => x.code !== o.code); scOutSave(); continue; } break; }
      }
    } finally { SC.outBusy = false; }
  }
  function scSend(code, at) {
    if (!SC.outbox.some((x) => x.code === code)) { SC.outbox.push({ code, at: at || new Date().toISOString(), name: clean(state.employee.name) }); scOutSave(); }
    return scOutFlush();
  }
  function scAdd(code) {
    if (!navigator.onLine) scNote('📴 Offline — scans are queued on the phone and will be sent when online', true);
    if (SC.map.has(code)) { const it = SC.map.get(code); SC.items = [it, ...SC.items.filter((x) => x !== it)]; it.fresh = true; scBeep('dup'); scNote('This barcode was just scanned — moved to the top', true); scPaint(); return false; }
    const it = { code, at: new Date().toISOString(), info: null, err: '', fresh: true };
    SC.map.set(code, it); SC.items.unshift(it); scBeep('ok'); try { navigator.vibrate && navigator.vibrate(30); } catch { /* */ }
    scNote('✅ ' + code + ' scan hua', false); scPaint(); scQueue(code); scSend(code); setTimeout(() => { it.fresh = false; }, 1500); return true;
  }
  function scConfirmOpen(code) {
    SC.hold = true; SC.code = code; const b = scQ('[data-sc-conf]'); if (!b) return;
    b.querySelector('[data-sc-ccode]').textContent = code; b.querySelector('[data-sc-cdup]').textContent = SC.map.has(code) ? '⚠️ This barcode is already in the list' : '';
    b.hidden = false; try { navigator.vibrate && navigator.vibrate(40); } catch { /* */ } const y = b.querySelector('[data-sc-yes]'); if (y) y.focus({ preventScroll: true });
  }
  function scConfirmClose(save) {
    const b = scQ('[data-sc-conf]'); if (b) b.hidden = true; const c = SC.code; SC.code = ''; SC.hold = false;
    if (save && c) { SC.last = { k: c, at: Date.now() }; scAdd(c); } else SC.last = { k: '', at: 0 };
    const m = scQ('[data-sc-msg]'); if (m) m.textContent = SC.on ? 'Scan the next barcode' : '';
  }
  function scOnRaw(raw) {
    if (SC.hold) return; const c = scValid(raw); if (!c) return;
    if (SC.last.k === c && Date.now() - SC.last.at < 1800) { SC.last.at = Date.now(); return; }
    scConfirmOpen(c);
  }
  function scLoadZ() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    return new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'libs/zxing.min.js?v=1'; s.onload = () => (window.ZXing ? ok(window.ZXing) : no(new Error('lib'))); s.onerror = () => no(new Error('lib')); document.head.appendChild(s); });
  }
  // 🖼️ v3.125.531 — PHOTO se scan (WhatsApp / gallery / screenshot / paste / drag-drop): ek photo me kai tag bhi. scanVision.js (barcode + neeche likha number OCR).
  //    Mile hue numbers "review" card me aate hain — server check (Stock / Issued / Not found) ke saath, user confirm karke add karta hai.
  const scLoadVision = () => (window.FF && FF.scanVision ? Promise.resolve(FF.scanVision) : new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'scanVision.js?v=571'; s.onload = () => (FF.scanVision ? ok(FF.scanVision) : no(new Error('vision'))); s.onerror = () => no(new Error('vision')); document.head.appendChild(s); }));

  (function trRvStyle() {
    if (typeof document === 'undefined' || document.getElementById('trs-rv-style')) return;
    const st = document.createElement('style'); st.id = 'trs-rv-style';
    st.textContent = `.trs-rvwrap{overflow:auto;border:1px solid #bfdbfe;border-radius:14px;box-shadow:0 6px 18px rgba(29,78,216,.10);margin:8px 0}
.trs-rvtbl{width:100%;border-collapse:separate;border-spacing:0;font-size:13px}
.trs-rvtbl thead th{background:linear-gradient(135deg,#1e3a8a,#1d4ed8 45%,#0ea5e9);color:#fff;font-weight:800;text-align:center;padding:9px 8px;letter-spacing:.02em;border-right:1px solid rgba(255,255,255,.18);white-space:nowrap}
.trs-rvtbl thead th:last-child{border-right:0}
.trs-rvtbl td{padding:7px 8px;border-bottom:1px solid #dbeafe;border-right:1px solid rgba(199,210,254,.45);vertical-align:middle}
.trs-rvtbl td:last-child{border-right:0}
.trs-rvtbl td.c{text-align:center}
.trs-rvtbl tbody tr:nth-child(even) td{background:rgba(224,231,255,.40)}
.trs-rvtbl tbody tr.ok td{background:rgba(220,252,231,.55)}
.trs-rvtbl tbody tr.bad td{background:rgba(254,226,226,.65)}
.trs-rvtbl tbody tr:hover td{background:rgba(165,180,252,.30)}
.trs-rvtbl .input{width:100%;min-width:170px;text-align:center;font-weight:800;letter-spacing:.03em;color:#1e3a8a;padding:6px 8px;font-size:14px}
.trs-rvtbl input[type=checkbox]{width:20px;height:20px;accent-color:#1d4ed8}
.trs-rvtbl .trs-badge{display:inline-block;padding:3px 11px;border-radius:999px;color:#fff;font-weight:800;font-size:12px;white-space:nowrap}
.trs-cls{display:inline-block;padding:2px 10px;border-radius:8px;background:linear-gradient(135deg,#1e3a8a,#0ea5e9);color:#fff;font-weight:800;font-size:12px}
.trs-rvtbl .trs-thumb{height:34px;border-radius:6px;border:1px solid #bfdbfe;grid-column:auto;justify-self:auto}
.trs-chk{display:inline-flex;align-items:center;gap:6px;color:#2563eb;font-weight:700;font-size:12px}
.trs-spin{width:12px;height:12px;border:2px solid #bfdbfe;border-top-color:#1d4ed8;border-radius:50%;animation:trsSpin .8s linear infinite}
@keyframes trsSpin{to{transform:rotate(360deg)}}`;
    document.head.appendChild(st);
  })();
  SC.rv = []; SC.rvId = 0;
  /** OCR aksar 6↔8 ek hi jagah sab me galat padhta hai — number ke aakhri 3 digit me jis jagah sab me 6/8 ek jaisa ho wahan ek tap se palat do */
  function scSwapBtns(c) {
    const t = c.cands.filter((x) => x.how === 'text' && /^\d{6}-\d{3}-\d{7}$/.test(x.code)); if (t.length < 3) return '';
    let h = '';
    for (const col of [4, 5, 6]) { const ds = new Set(t.map((x) => x.code[11 + col])); if (ds.size !== 1) continue; const d = [...ds][0]; if (d !== '6' && d !== '8') continue; const to = d === '8' ? '6' : '8'; h += `<button class="btn" data-rv-swap="${c.id}|${col}" title="Sab me ye digit ${d} se ${to} karo">🔁 Sab me ${d}→${to} (digit ${col + 1})</button>`; }
    return h;
  }
  // 📸 v3.125.608 — review me padhe (confirm not done) barcode admin ko live bhejo
  let scPrevT = 0, scPrevLast = '';
  function scPrevSend() {
    clearTimeout(scPrevT);
    scPrevT = setTimeout(() => {
      try {
        const name = clean(state.employee && state.employee.name); if (!name) return;
        const codes = []; SC.rv.forEach((c) => c.cands.forEach((x) => { if (x.on) { const k = scValid(x.code); if (k) codes.push(k); } }));
        const sig = name + '|' + codes.join(','); if (sig === scPrevLast) return; scPrevLast = sig;
        scApi('POST', '/api/public/scan-preview', { name, codes }).catch(() => { scPrevLast = ''; });
      } catch { /* optional */ }
    }, 600);
  }
  let scRvLast = 0, scRvT = 0;
  const scRvPaint = () => {
    const now = Date.now();
    if (now - scRvLast < 220) { if (!scRvT) scRvT = setTimeout(() => { scRvT = 0; scRvPaint(); }, 230); return; }
    scRvLast = now; scPrevSend();
    const host = scQ('[data-sc-review]'); if (!host) return;
    const parts = SC.rv.map((c) => {
      const rows = c.cands.map((x, k) => {
        const i = x.info, tone = i ? scTone[i.k] || '#64748b' : '#94a3b8';
        const st = i ? `<span class="trs-badge" style="background:${tone}">${esc(i.label || '')}</span>` : (x.err ? `<span class="trs-note bad">${esc(x.err)}</span>` : '<span class="trs-chk"><span class="trs-spin"></span> checking</span>');
        return `<tr class="${i && (i.k === 'iss' || i.k === 'nf') ? 'bad' : i ? 'ok' : ''}"><td class="c"><input type="checkbox" data-rv-ck="${c.id}|${k}"${x.on ? ' checked' : ''}></td><td class="c">${k + 1}</td><td><input class="input mono" data-rv-code="${c.id}|${k}" value="${esc(x.code)}" inputmode="numeric" autocomplete="off" aria-label="Barcode number"></td><td class="c">${x.how === 'text' ? '🔤 number' : '▮▮ barcode'}</td><td class="c">${st}</td><td class="c">${i && i.cls ? `<span class="trs-cls">${esc(i.cls)}</span>` : '—'}</td><td class="c">${i && i.agent ? esc(i.agent) : '—'}</td><td class="c">${x.thumb ? `<img class="trs-thumb" src="${x.thumb}" alt="">` : '—'}</td></tr>`;
      }).join('');
      const n = c.cands.filter((x) => x.on && scValid(x.code)).length;
      return { id: c.id, n: c.cands.length, busy: !!c.busy, html: `<div class="trs-rv" data-rv="${c.id}"><div class="trs-rvhead"><img src="${esc(c.url)}" alt="" class="trs-rvimg"><div><b>${esc(c.name)}</b><div class="dim small">${c.busy ? '🔎 Reading photo…  ' + esc(c.step || '') : c.cands.length ? `${c.cands.length} barcodes found` : '❌ No barcode found in this photo — retake it closer and straight, or type the 16 digits'}</div></div><button class="btn small" data-rv-del="${c.id}" title="Hatao">✖</button></div>${c.cands.length ? `<div class="trs-rvwrap"><table class="trs-rvtbl"><thead><tr><th>✔</th><th>#</th><th>Barcode</th><th>Padha</th><th>Status</th><th>Class</th><th>Agent</th><th>Photo</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}${c.cands.length && !c.busy ? `<div class="btn-row"><button class="btn primary" data-rv-ok="${c.id}"${n ? '' : ' disabled'}>✅ Confirm · ${n}add</button>${scSwapBtns(c)}</div>` : ''}</div>` };
    });
    // v3.125.549 — flicker band: poora innerHTML not again; sirf jo cell badli wahi update (thumb / input / focus bachte hain)
    const sig = parts.map((q) => q.id + ':' + q.n + ':' + q.busy).join(',');
    const updCard = (el, q) => {
      if (!el || el._html === q.html) return;
        const t = document.createElement('div'); t.innerHTML = q.html; const nu = t.firstElementChild; if (!nu) return;
        const oR = el.querySelectorAll('tbody tr'), nR = nu.querySelectorAll('tbody tr');
        oR.forEach((r, ri) => {
          const nr = nR[ri]; if (!nr) return;
          if (r.className !== nr.className) r.className = nr.className;
          const oc = r.children, nc = nr.children;
          for (let ci = 0; ci < nc.length && ci < oc.length; ci++) {
            if (ci === 0 || ci === 2) { const o = oc[ci].querySelector('input'), nn = nc[ci].querySelector('input'); if (o && nn && document.activeElement !== o) { if (o.type === 'checkbox') o.checked = nn.checked; else if (o.value !== nn.value) o.value = nn.value; } continue; }
            if (ci === 7) { if (oc[ci].innerHTML !== nc[ci].innerHTML && !oc[ci].querySelector('img')) oc[ci].innerHTML = nc[ci].innerHTML; continue; }
            if (oc[ci].innerHTML !== nc[ci].innerHTML) oc[ci].innerHTML = nc[ci].innerHTML;
          }
        });
        const oh = el.querySelector('.trs-rvhead > div'), nh = nu.querySelector('.trs-rvhead > div'); if (oh && nh && oh.innerHTML !== nh.innerHTML) oh.innerHTML = nh.innerHTML;
        const ob = el.querySelector('.btn-row'), nb = nu.querySelector('.btn-row');
        if (ob && nb) { if (ob.innerHTML !== nb.innerHTML) ob.innerHTML = nb.innerHTML; } else if (!ob && nb) el.appendChild(nb); else if (ob && !nb) ob.remove();
      el._html = q.html;
    };
    if (host._sig === sig && host.children.length === parts.length) {
      parts.forEach((q, ix) => { const el = host.children[ix]; if (el) el._key = q.n + ':' + q.busy; updCard(el, q); });
    } else {
      // ⚡ v3.125.610 — jis photo-card me nothing badla use chhedte nahi; badle huye card ko hi badalte hain; scroll + height wahi rehti hai (screen jump / blank flash band)
      const y = window.scrollY, hh = host.offsetHeight; if (hh) host.style.minHeight = hh + 'px';
      const old = new Map([...host.children].map((e) => [String(e.dataset.rv), e]));
      const list = parts.map((q) => {
        const prev = old.get(String(q.id)), key = q.n + ':' + q.busy;
        if (prev && prev._key === key) { updCard(prev, q); return prev; }
        const tmp = document.createElement('div'); tmp.innerHTML = q.html; const nu = tmp.firstElementChild;
        nu._key = key; nu._html = q.html;
        if (prev) { nu._tops = [...prev.querySelectorAll('*')].map((n) => n.scrollTop); }
        return nu;
      });
      host.replaceChildren(...list);
      list.forEach((el) => { if (el._tops) { const all = el.querySelectorAll('*'); el._tops.forEach((v, n) => { if (v && all[n]) all[n].scrollTop = v; }); el._tops = null; } });
      host._sig = sig; window.scrollTo(window.scrollX, y);
      requestAnimationFrame(() => { host.style.minHeight = ''; if (Math.abs(window.scrollY - y) > 2) window.scrollTo(window.scrollX, y); });
    }
  };
  async function scRvCheck(card, x) {
    // ek photo ke tags ka beech ka group (jaise 039) lagbhag same hota hai — OCR ne alag padha ho to majority wala bhi try karo
    const mid = (() => { const cnt = {}; (card.cands || []).forEach((y) => { const g = String(y.code || '').replace(/\D/g, '').slice(6, 9); if (g.length === 3) cnt[g] = (cnt[g] || 0) + 1; }); const top = Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]; return top && top[1] >= 3 ? top[0] : ''; })();
    const dg = String(x.code || '').replace(/\D/g, '');
    const majAlt = mid && dg.length === 16 && dg.slice(6, 9) !== mid ? `${dg.slice(0, 6)}-${mid}-${dg.slice(9)}` : '';
    const c0 = x.code;
    const list = [x.code, ...(x.alts || []), majAlt].filter((v, i, a) => v && scValid(v) && a.indexOf(v) === i).slice(0, 12);
    try {
      const j = await scApi('POST', '/api/public/scan-info', { codes: list });
      if (x.code !== c0) { scRvCheck(card, x); return; }   // beech me number sudhar gaya (series fix) — naye number ko check karo
      const inf = (j && j.info) || {}; let pick = x.code;
      if (x.how === 'text' && inf[x.code] && inf[x.code].k === 'nf') { const alt = list.find((c2) => inf[c2] && inf[c2].k !== 'nf'); if (alt) pick = alt; }   // OCR ne ek digit galat padha ho to sahi wala chuno
      x.code = pick; const nInfo = inf[pick] || null;
      if (nInfo) { x.info = nInfo; x.err = ''; } else if (!x.info) x.err = 'No data found';   // v551: old status kabhi wapas "checking" nahi hota
      x.rc = (x.rc || 0) + 1;
      if (nInfo && nInfo.recheck && x.rc < 8 && card && SC.rv.includes(card)) setTimeout(() => scRvCheck(card, x), 2500 + 500 * x.rc);
    } catch (e) {
      x.tries = (x.tries || 0) + 1; x.err = '';
      if (x.tries <= 30 && card && SC.rv.includes(card)) { setTimeout(() => scRvCheck(card, x), Math.min(9000, 1200 + 600 * x.tries)); }
      else x.err = 'Could not be checked — you can add it and see';
    }
    scRvPaint();
  }
  // 🔎 v3.125.618 — photo ka AI (free Gemini vision, server se) padhna: chhote number jo OCR nahi padh pata
  const scHam = (a, b) => { if (a.length !== b.length) return 99; let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
  async function scAiRead(file, bmp, w, h) {
    // poori photo + baayen / daayen aadha (bada karke) — 3 padhai ek saath; milte-julte number me bahumat wala le lete hain (chhote tag zyada saaf padhe jate hain)
    const one = async (sx, sy, sw, sh) => {
      try {
        const S = Math.min(2.2, 2400 / Math.max(sw, sh)), c = document.createElement('canvas'); c.width = Math.round(sw * S); c.height = Math.round(sh * S);
        c.getContext('2d').drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
        const j = await scApi('POST', '/api/public/scan-ocr', { name: clean(state.employee && state.employee.name), image: c.toDataURL('image/jpeg', 0.9) });
        return (j && j.ok && Array.isArray(j.codes)) ? j.codes.map((x) => scValid(x)).filter(Boolean) : [];
      } catch { return []; }
    };
    const wide = w >= h * 1.3, tall = h >= w * 1.3;
    const parts = [one(0, 0, w, h)];
    if (wide) { parts.push(one(0, 0, Math.round(w * 0.56), h), one(Math.round(w * 0.44), 0, w - Math.round(w * 0.44), h)); }
    else if (tall) { parts.push(one(0, 0, w, Math.round(h * 0.56)), one(0, Math.round(h * 0.44), w, h - Math.round(h * 0.44))); }
    else { parts.push(one(0, 0, Math.round(w * 0.56), h), one(Math.round(w * 0.44), 0, w - Math.round(w * 0.44), h)); }
    const lists = await Promise.all(parts);
    // ek hi list me jo do number saath aaye wo alag-alag tag hain (jaise ...261 aur ...262) — unhe kabhi mat milao.
    // Only alag-alag padhai me ≤2 digit ke farak wale (kabhi saath nahi aaye) ek hi tag ka galat-sahi padhna maano → bahumat wala.
    const vote = new Map(); lists.forEach((lst, li) => new Set(lst).forEach((c) => vote.set(c, (vote.get(c) || 0) + (li ? 1.2 : 1))));
    const together = (a, b) => lists.some((l) => l.includes(a) && l.includes(b));
    const codes = [...vote.keys()].sort((a, b) => vote.get(b) - vote.get(a)), keep = [];
    codes.forEach((c) => { if (!keep.some((k) => scHam(k, c) <= 2 && !together(k, c))) keep.push(c); });
    return keep;
  }
  async function scReadPhoto(file) {
    const card = { id: ++SC.rvId, name: file.name || 'Photo', url: URL.createObjectURL(file), cands: [], busy: true, step: '' };
    SC.rv.unshift(card); scRvPaint();
    try {
      const V = await scLoadVision();
      let bmp = null; try { bmp = await createImageBitmap(file); } catch { /* Image se */ }
      if (!bmp) bmp = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('img')); im.src = card.url; });
      const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
      const aiP = scAiRead(file, bmp, w, h);
      await V.read(bmp, w, h, { budgetMs: 40000, onFixed: (o, n) => { const x = card.cands.find((c2) => c2.code === o); if (x) { x.alts = [o, ...(x.alts || [])]; x.code = n; x.info = null; x.err = ''; scRvPaint(); setTimeout(() => scRvCheck(card, x), 0); } }, onFound: (code, how) => {
        if (card.cands.some((x) => x.code === code)) return;
        const x = { code, how, on: true, info: null, err: '', alts: [] }; card.cands.push(x); scBeep('ok'); try { navigator.vibrate && navigator.vibrate(30); } catch { /* */ }
        scRvPaint(); setTimeout(() => scRvCheck(card, x), 0);
      } }).then((res) => { (res.unread || []).forEach((u) => { if (u.thumb) card.cands.push({ code: '', how: 'manual', on: false, info: null, err: '✍️ could not read the number — look at the thumbnail and type the 16 digits', alts: [], thumb: u.thumb, manual: true }); }); res.forEach((r) => { const x = card.cands.find((c2) => c2.code === r.code); if (x && r.thumb) { x.thumb = r.thumb; scRvPaint(); } if (x && r.alts && r.alts.length) { x.alts = r.alts; if (x.info && x.info.k === 'nf') { x.info = null; scRvCheck(card, x); } } }); });
      // AI ke number milao: local OCR ke kamzor (text) number se ≤3 digit ka farak ho to AI wala sahi maano; naya ho to jodo
      card.step = '🤖 Also reading with AI…'; scRvPaint();
      const ai = (await aiP).map((c) => scValid(c)).filter(Boolean);
      if (ai.length) {
        const before = card.cands.length;
        ai.forEach((code) => {
          if (card.cands.some((x) => x.code === code)) return;
          const near = card.cands.find((x) => x.code && x.how === 'text' && !x.ai && scHam(x.code, code) <= 3);
          if (near) { near.alts = [near.code, ...(near.alts || [])]; near.code = code; near.ai = true; near.info = null; near.err = ''; setTimeout(() => scRvCheck(card, near), 0); return; }
          const x = { code, how: 'text', on: true, info: null, err: '', alts: [], ai: true }; card.cands.push(x); setTimeout(() => scRvCheck(card, x), 0);
        });
        const real = card.cands.filter((x) => !x.manual).length;
        if (ai.length >= before * 0.8) card.cands = card.cands.filter((x) => !x.manual);   // AI ne sab pakad liye — khaali rows hatao
        scBeep('ok'); scNote(`🤖 AI ne ${ai.length} number padhe (kul ${real})`, false);
      }
    } catch (e) { card.err = String((e && e.message) || e); }
    // OCR ka jana-pehchana galat: sab tags me ek hi jagah 8 (asal me 6) — photo ke baad khud theek karo, ulta karne ka button rehta hai
    try {
      const t = card.cands.filter((x) => x.how === 'text' && /^\d{6}-\d{3}-\d{7}$/.test(x.code));
      if (t.length >= 3) for (const col of [4, 5, 6]) { if (new Set(t.map((x) => x.code[11 + col])).size === 1 && t[0].code[11 + col] === '8') { const p = 11 + col; t.forEach((x) => { x.alts = [x.code, ...(x.alts || [])]; x.code = x.code.slice(0, p) + '6' + x.code.slice(p + 1); x.info = null; x.err = ''; x.rc = 0; }); break; } }
    } catch { /* */ }
    card.busy = false; scRvPaint(); card.cands.forEach((x) => { if (!x.info && !x.manual) scRvCheck(card, x); });
    if (!card.cands.length) scBeep('bad');
  }
  async function scImages(files) {
    const list = Array.from(files || []).filter((f) => f && /^image\//.test(f.type || 'image/'));
    for (const f of list) await scReadPhoto(f);
  }
  function scRvEvents(root) {
    const host = root.querySelector('[data-sc-review]'); if (!host) return;
    const find = (id) => SC.rv.find((c) => String(c.id) === String(id));
    host.addEventListener('click', (e) => {
      const del = e.target.closest('[data-rv-del]'); if (del) { SC.rv = SC.rv.filter((c) => String(c.id) !== del.dataset.rvDel); scRvPaint(); return; }
      const sw = e.target.closest('[data-rv-swap]'); if (sw) { const [id, col] = sw.dataset.rvSwap.split('|'), cc = find(id); if (cc) { cc.cands.forEach((x) => { if (x.how !== 'text' || !/^\d{6}-\d{3}-\d{7}$/.test(x.code)) return; const p = 11 + Number(col), d = x.code[p]; if (d !== '6' && d !== '8') return; x.code = x.code.slice(0, p) + (d === '8' ? '6' : '8') + x.code.slice(p + 1); x.info = null; x.err = ''; x.rc = 0; }); scRvPaint(); cc.cands.forEach((x) => scRvCheck(cc, x)); } return; }
      const ok = e.target.closest('[data-rv-ok]'); if (!ok) return; const c = find(ok.dataset.rvOk); if (!c) return;
      let n = 0; c.cands.forEach((x) => { if (x.on) { const k = scValid(x.code); if (k && scAdd(k)) n++; } });
      SC.rv = SC.rv.filter((c2) => c2 !== c); scRvPaint(); scNote(`✅ ${n} barcode add hue`, false);
    });
    host.addEventListener('change', (e) => {
      const ck = e.target.closest('[data-rv-ck]'); if (ck) { const [id, k] = ck.dataset.rvCk.split('|'); const c = find(id); if (c && c.cands[k]) { c.cands[k].on = ck.checked; scRvPaint(); } return; }
      const ci = e.target.closest('[data-rv-code]'); if (ci) { const [id, k] = ci.dataset.rvCode.split('|'); const c = find(id), x = c && c.cands[k]; if (!x) return; const v = scValid(ci.value); if (!v) { x.err = 'A 16-digit barcode is required'; x.info = null; x.on = false; scRvPaint(); return; } x.code = v; x.info = null; x.err = ''; x.alts = []; x.how = 'text'; x.on = true; scRvPaint(); scRvCheck(c, x); }
    });
  }
  async function scCamStart() {
    if (SC.on) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { U.toast('No camera in this browser (HTTPS required)', 'warn'); return; }
    const box = scQ('[data-sc-cam]'), v = scQ('[data-sc-video]'), btn = scQ('[data-sc-act="cam"]'), msg = scQ('[data-sc-msg]'); if (!box || !v) return;
    box.hidden = false; if (btn) btn.textContent = '⏹ Stop camera'; if (msg) msg.textContent = 'Opening camera…';
    try { SC.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } }, audio: false }); }
    catch (e) { scCamStop(); U.toast(e && e.name === 'NotAllowedError' ? 'Camera was not allowed — tap 🔒 in the address bar and allow it' : 'Camera did not start', 'warn'); return; }
    SC.on = true; v.srcObject = SC.stream; try { await v.play(); } catch { /* */ }
    try {
      const tr = SC.stream.getVideoTracks()[0], caps = tr.getCapabilities ? tr.getCapabilities() : {}; const tb = scQ('[data-sc-act="torch"]'); if (tb) tb.hidden = !caps.torch;
      if (caps.focusMode && caps.focusMode.includes('continuous')) tr.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
      const zb = scQ('[data-sc-act="zoom"]'); SC.zmax = caps.zoom ? Math.min(4, caps.zoom.max || 1) : 1; SC.zoom = 1;
      if (zb) { zb.hidden = SC.zmax <= 1; zb.textContent = '🔍 1x'; }
    } catch { /* */ }
    if (msg) msg.textContent = 'Barcode ko frame ke beech me rakho';
    let native = false;
    // ⚡ v3.125.535 — live: native/ZXing ke saath-saath zbar + number (OCR) bhi turant; OCR worker camera khulte hi garam hota hai
    scLoadVision().then((V) => { if (!SC.on) return; if (SC.stopLive) SC.stopLive(); SC.stopLive = V.live(v, { skipNative: 'BarcodeDetector' in window, isActive: () => SC.on, hold: () => SC.hold, onFound: (code) => scOnRaw(code), onStatus: (m) => { const mm = scQ('[data-sc-msg]'); if (mm && SC.on && !SC.hold) mm.textContent = m; } }); }).catch(() => {});
    if ('BarcodeDetector' in window) { try { const sup = await window.BarcodeDetector.getSupportedFormats(); const fm = ['code_128', 'code_39', 'code_93', 'itf', 'codabar'].filter((f) => sup.includes(f)); if (fm.length) { SC.det = new window.BarcodeDetector({ formats: fm }); native = true; } } catch { /* */ } }
    if (native) {
      const tick = async () => { if (!SC.on) return; if (!SC.busy && !SC.hold && v.readyState >= 2 && !document.hidden) { SC.busy = true; try { const fs = await SC.det.detect(v); fs.forEach((f) => scOnRaw(f.rawValue)); SC.miss = fs.length ? 0 : (SC.miss || 0) + 1;  } catch { /* */ } SC.busy = false; } SC.timer = setTimeout(tick, 30); };
      tick();
    } else {
      try { const Z = await scLoadZ(); const h = new Map(); h.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.CODE_128, Z.BarcodeFormat.CODE_39, Z.BarcodeFormat.ITF, Z.BarcodeFormat.CODABAR]); h.set(Z.DecodeHintType.TRY_HARDER, true); SC.reader = new Z.BrowserMultiFormatReader(h, 60); SC.reader.decodeFromStream(SC.stream, v, (r) => { if (r && SC.on) scOnRaw(r.getText()); }); }
      catch { scCamStop(); U.toast('Scanner did not start', 'warn'); }
    }
  }
  function scCamStop() {
    SC.on = false; clearTimeout(SC.timer); try { if (SC.stopLive) SC.stopLive(); } catch { /* */ } SC.stopLive = null; try { if (SC.reader) SC.reader.reset(); } catch { /* */ }
    try { if (SC.stream) SC.stream.getTracks().forEach((t) => t.stop()); } catch { /* */ }
    SC.stream = null; SC.reader = null; SC.det = null; SC.hold = false; SC.torch = false;
    const box = scQ('[data-sc-cam]'); if (box) box.hidden = true; const cf = scQ('[data-sc-conf]'); if (cf) cf.hidden = true;
    const btn = scQ('[data-sc-act="cam"]'); if (btn) btn.textContent = '📷 Camera scan shuru';
  }
  async function scLoadMine() {
    if (SC.loaded || clean(state.employee.name).length < 2) return; SC.loaded = true;
    SC.outbox.filter((o) => o.name === clean(state.employee.name)).forEach((o) => { if (SC.map.has(o.code)) return; const it = { code: o.code, at: o.at, info: null, err: '📴 Net aate hi data aayega', fresh: false }; SC.map.set(o.code, it); SC.items.push(it); scQueue(o.code); });
    scOutFlush();
    try {
      const j = await scApi('GET', '/api/public/scan?name=' + encodeURIComponent(clean(state.employee.name)));
      (j.rows || []).slice(0, 30).reverse().forEach((r) => { if (SC.map.has(r.code)) return; const it = { code: r.code, at: r.at, info: null, err: '', fresh: false }; SC.map.set(r.code, it); SC.items.unshift(it); });
      SC.items.sort((a, b) => (a.at < b.at ? 1 : -1)); scPaint(); (j.rows || []).slice(0, 30).forEach((r) => { if (!(SC.map.get(r.code) || {}).info) scQueue(r.code); });
    } catch { /* optional */ }
  }
  function renderScanView() {
    const body = bodyEl(); if (!body) return;
    const nm = clean(state.employee.name);
    if (nm.length < 2) {
      body.innerHTML = `<section class="card"><div class="card-body"><h3 style="margin:0 0 6px">👤 Enter your name first</h3><p class="dim small">Scanning needs a name — the admin can see who scanned.</p><div class="btn-row"><input class="input" data-sc-name placeholder="Employee name" maxlength="60" style="max-width:300px"><button class="btn primary" data-sc-act="setname">Continue →</button></div></div></section>`;
      const go = () => { const v = clean((body.querySelector('[data-sc-name]') || {}).value); if (v.length < 2) { U.toast('Enter a name of at least 2 characters', 'warn'); return; } state.employee.name = v; try { localStorage.setItem(PUB_EMPLOYEE_KEY, JSON.stringify({ name: v, office: state.employee.office })); } catch { /* */ } renderScanView(); };
      body.querySelector('[data-sc-act="setname"]').onclick = go; const inp = body.querySelector('[data-sc-name]'); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }); inp.focus(); return;
    }
    try { SC.sound = localStorage.getItem('ff_tr_scan_snd') !== '0'; } catch { /* */ }
    body.innerHTML = `<section class="card trs"><div class="card-body">
      <div class="trs-bar"><button class="btn primary trs-cam-btn" data-sc-act="cam">📷 Camera scan shuru</button><button class="btn" data-sc-act="sound" title="Beep">${SC.sound ? '🔊' : '🔇'}</button><button class="btn" data-sc-act="torch" hidden>🔦</button><button class="btn" data-sc-act="zoom" hidden>🔍 1x</button><button class="btn" data-sc-act="photo" title="WhatsApp / gallery photo se scan">🖼️ Photo se scan</button><input type="file" accept="image/*" multiple hidden data-sc-file><span class="dim small">👤 ${esc(nm)}</span></div>
      <div class="trs-camwrap" data-sc-cam hidden><video playsinline muted data-sc-video></video><div class="trs-aim"></div><div class="trs-msg" data-sc-msg></div>
        <div class="trs-conf" data-sc-conf hidden><div class="trs-ct">Is this barcode correct?</div><div class="trs-cc" data-sc-ccode></div><div class="trs-cd" data-sc-cdup></div><div class="trs-cb"><button class="btn" data-sc-no>🔁 Retry</button><button class="btn primary" data-sc-yes>✅ Correct — Save</button></div></div></div>
      <div class="trs-review" data-sc-review></div>
      <input class="input mono" data-sc-in inputmode="numeric" autocomplete="off" placeholder="⌨️ Scanner gun / type and press Enter · or paste (Ctrl+V) / drop a photo here" style="margin-top:10px">
      <div class="trs-note2" data-sc-note></div>
      <div class="trs-count" data-sc-count></div>
      <div class="trs-list" data-sc-list></div></div></section>`;
    const root = body;
    root.querySelector('[data-sc-act="cam"]').onclick = () => (SC.on ? scCamStop() : scCamStart());
    { const fi = root.querySelector('[data-sc-file]'), pb = root.querySelector('[data-sc-act="photo"]');
      pb.onclick = () => fi.click(); fi.onchange = () => { const fl = Array.from(fi.files || []); fi.value = ''; scImages(fl); };
      // laptop: Ctrl+V (WhatsApp Web se copy ki image) aur drag-drop
      root.addEventListener('paste', (e) => { const fl = Array.from((e.clipboardData && e.clipboardData.files) || []).filter((f) => /^image\//.test(f.type)); if (fl.length) { e.preventDefault(); scImages(fl); } });
      if (!window.__scPaste) { window.__scPaste = 1; document.addEventListener('paste', (e) => { if (!document.querySelector('[data-sc-file]')) return; const fl = Array.from((e.clipboardData && e.clipboardData.files) || []).filter((f) => /^image\//.test(f.type)); if (fl.length) { e.preventDefault(); scImages(fl); } }); }
      ['dragover', 'drop'].forEach((ev) => root.addEventListener(ev, (e) => { if (!e.dataTransfer || !e.dataTransfer.types || ![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); if (ev === 'drop') scImages(Array.from(e.dataTransfer.files)); })); }
    scRvEvents(root); scRvPaint(); try { scLoadVision().then((V) => V.warm()).catch(() => {}); } catch { /* */ }
    root.querySelector('[data-sc-act="sound"]').onclick = (e) => { SC.sound = !SC.sound; e.currentTarget.textContent = SC.sound ? '🔊' : '🔇'; try { localStorage.setItem('ff_tr_scan_snd', SC.sound ? '1' : '0'); } catch { /* */ } };
    root.querySelector('[data-sc-act="zoom"]').onclick = async (e) => { try { const steps = [1, 2, 3, 4].filter((z) => z <= SC.zmax); const i = steps.indexOf(SC.zoom); SC.zoom = steps[(i + 1) % steps.length] || 1; await SC.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ zoom: SC.zoom }] }); e.currentTarget.textContent = '🔍 ' + SC.zoom + 'x'; } catch { U.toast('Zoom is not supported on this device', 'warn'); } };
    root.querySelector('[data-sc-act="torch"]').onclick = async () => { try { SC.torch = !SC.torch; await SC.stream.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: SC.torch }] }); } catch { U.toast('Torch did not turn on', 'warn'); } };
    root.querySelector('[data-sc-yes]').onclick = () => scConfirmClose(true); root.querySelector('[data-sc-no]').onclick = () => scConfirmClose(false);
    root.querySelector('[data-sc-in]').addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return; e.preventDefault(); const el = e.currentTarget, raw = el.value; el.value = ''; if (!raw.trim()) return;
      raw.split(/[\n,;\s]+/).filter(Boolean).forEach((x) => { const c = scValidLoose(x); if (c) scAdd(c); else { scNote('This is not a 16-digit FASTag barcode', true); scBeep('bad'); } });
    });
    root.querySelector('[data-sc-list]').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-sc-del]'); if (!b) return; const c = b.dataset.scDel;
      const gone = SC.map.get(c);
      SC.items = SC.items.filter((x) => x.code !== c); SC.map.delete(c); scPaint();
      try { await scApi('DELETE', '/api/public/scan', { name: clean(state.employee.name), code: c }); } catch { /* */ }
      if (gone && typeof window !== 'undefined' && window.FF && window.FF.undo) window.FF.undo.offer('Scan hata diya', () => { if (SC.map.has(c)) return; SC.map.set(c, gone); SC.items.unshift(gone); gone.fresh = false; scPaint(); scSend(c, gone.at); });
    });
    scPaint(); scLoadMine();
  }
  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('online', () => { scNote('✅ Back online — sending queued scans', false); scOutFlush(); if (SC.q.length) scFlush(); });
    window.addEventListener('offline', () => scNote('📴 Offline — scan phone me jama honge', true));
    { const iv = setInterval(() => { if (SC.outbox.length) scOutFlush(); }, 15000); if (iv && iv.unref) iv.unref(); }
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
  document.addEventListener('keydown', (e) => { if (!SC.hold) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); scConfirmClose(true); } else if (e.key === 'Escape') scConfirmClose(false); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) scCamStop(); });
  }

  // ---- 🖼️ shell: head + tabs ------------------------------------------------------------------------
  let rootEl = null;
  const bodyEl = () => (rootEl ? rootEl.querySelector('#tr-body') : null);
  function renderRoot() {
    if (!rootEl) return;
    syncTabs();
    if (state.view !== 'scan') scCamStop();
    const body = bodyEl();
    if (body && body.classList) body.classList.toggle('tr-no-check', isPublic() && !!state.publicCfg && state.publicCfg.showCheck === false);
    if (isPublic()) {
      if (state.view === 'done' && state.done) return renderDone();
      if (state.view === 'requests') return renderPublicEmployeeRequests();
      if (state.view === 'status') return renderStatus();
      if (state.view === 'needs') return renderNeeds();
      if (state.view === 'scan') return renderScanView();
      return renderForm();
    }
    if (state.view === 'requests') return renderRequests();
    if (state.view === 'needs') return renderNeeds();
    if (state.view === 'settings' && isAdmin()) return renderSettings();
    return renderForm();
  }
  function syncTabs() {
    if (!rootEl || !rootEl.querySelectorAll) return;
    const v = state.view === 'done' ? 'form' : state.view;
    rootEl.querySelectorAll('[data-tr-view]').forEach((b) => b.classList.toggle('on', b.dataset.trView === v));
  }
  const tabsHtml = () => {
    const v = state.view === 'done' ? 'form' : state.view;
    const tab = (id, label) => `<button class="seg-btn ${v === id ? 'on' : ''}" data-tr-view="${id}">${label}</button>`;
    // 🌐 Employee link: sirf Form + Status (Result tab hata diya — system check submit ke saath hota hai)
    if (isPublic()) return `<div class="seg" id="tr-tabs">${tab('form', '📝 Form')}${tab('needs', '🔥 Tag Needs Agents')}${tab('requests', '👤 My requests')}${tab('status', '🔎 Status')}${tab('scan', '📷 Barcode Scan')}</div>`;
    return `<div class="seg" id="tr-tabs">${tab('form', '📝 Form')}${tab('needs', '🔥 Tag Needs Agents')}${tab('requests', isAdmin() ? '📥 Tag Requests' : '📥 Meri requests')}${isAdmin() ? tab('settings', '⚙️ Link & Sheet') : ''}</div>`;
  };
  /** 🎨 v222 — public hero: "Hello, <name>" + Pending / Approved / Dispatched tiles (summary aane par bharte hain). */
  function heroTitle() {
    const first = clean((state.employee || {}).name).split(' ')[0];
    return first && first.length >= 2 ? `Hello, ${first}` : ((state.publicCfg || {}).title || 'IDFC Agents Tag Request');
  }
  function heroStatsHtml() {
    const sm = state.employeeSummary;
    if (!sm) return '';
    const tile = (key, label, tone) => `<div class="tr-hero-stat ${tone}"><small>${label}</small><b>${sm ? fmt(employeeStatusCount(sm, key)) : '–'}</b></div>`;
    return tile('pending', 'Pending', 'p') + tile('approved', 'Approved', 'a') + tile('dispatched', 'Dispatched', 'd');
  }
  function refreshHero() {
    if (!rootEl || !rootEl.querySelector || !isPublic()) return;
    const h = rootEl.querySelector('[data-tr-hero-h1]'); if (h) h.textContent = heroTitle();
    const st = rootEl.querySelector('[data-tr-hero-stats]'); if (st) st.innerHTML = heroStatsHtml();
  }
  function headHtml() {
    if (isPublic()) {
      const cfg = state.publicCfg || {};
      const brand = cfg.brand || 'First Forward';
      const logo = cfg.logo ? `<img class="tr-public-logo" src="${esc(cfg.logo)}" alt="${esc(brand)}">` : `<span class="tr-public-logo mono">${esc(String(brand).split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span>`;
      const intro = cfg.intro || 'Employee form — no login needed. Enter your name above, then each agent name, mobile, address, pincode and class-wise qty. The admin receives the request instantly.';
      return `<div class="page-head tr-public-head tr-hero"><div class="tr-hero-main">
          <div class="tr-public-brand">${logo}<div><b>${esc(brand)}</b><small>${esc(cfg.tagline || 'Dashboard')}</small></div></div>
          <p class="tr-hero-kicker">${esc(cfg.title || 'IDFC Agents Tag Request')}</p>
          <h1 data-tr-hero-h1>${esc(heroTitle())}</h1>
          <p class="sub">${esc(intro)}</p>
          <div class="tr-hero-stats" data-tr-hero-stats>${heroStatsHtml()}</div>
        </div></div>
        <div class="head-actions tr-pill-tabs">${tabsHtml()}</div>`;
    }
    return `<div class="page-head"><div><h1>🏷️ Tag Request</h1><p class="sub">IDFC Agents Tag Request — upar employee ka naam, neeche har agent ka block (naam · mobile · address · pincode · class-wise qty). Admin: 📥 Tag Requests me har request ek row me — select karke 🖨️ print / ✅ approve.</p></div>
      <div class="head-actions">${tabsHtml()}<button class="btn" data-tr-act="share" title="Copy the form link to send to employees (opens without login)">🔗 Employee link</button>${isAdmin() ? '<button class="btn" data-tr-act="reload" title="Read fresh agents and stock from the sheet and save the snapshot again (FF + GV)">↻ Sync now</button>' : ''}</div></div>`;
  }
  function bindCommon(root) {
    root.querySelectorAll('[data-tr-view]').forEach((b) => b.addEventListener('click', () => {
      const v = b.dataset.trView;
      if (v === state.view) return;
      state.view = v;
      if (v === 'form' && state.done) state.done = null;
      renderRoot();
    }));
    const reload = root.querySelector('[data-tr-act="reload"]');
    if (reload) reload.addEventListener('click', async () => {
      reload.disabled = true; syncError = ''; updateSyncLabel();
      try {
        // Server memory high → its sync cannot run (it would wait 3 min and fail): build it in this browser instead.
        const status = await FF.auth.api('/api/tag-request/sync').catch(() => null);
        if (status && status.memoryHigh && !status.running) {
          await browserSync();
          U.toast('Agent snapshot synced and saved', 'info');
          return;
        }
        let out = await FF.auth.api('/api/tag-request/sync', 'POST', {});
        for (let i = 0; out.running && i < 90 && root.isConnected; i++) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          out = await FF.auth.api('/api/tag-request/sync');
        }
        if (out.error) { await browserSync(); out = { running: false }; }
        await initIndex(true);
        U.toast(out.running ? 'Sync is still running on the server — reopen shortly' : 'Agent snapshot synced and saved', 'info');
      } catch (e) { syncError = e.message; updateSyncLabel(); U.toast('Sync failed: ' + e.message, 'err'); }
      finally { reload.disabled = false; }
    });
    const share = root.querySelector('[data-tr-act="share"]');
    if (share) share.addEventListener('click', () => {
      const link = shareLink();
      const msg = `🏷️ Tag Request form — raise the agent tag request here (your name + agent name, mobile, address, pincode, class-wise qty):\n${link}`;
      if (FF.app && FF.app.openDrawer) {
        FF.app.openDrawer({
          kicker: '🔗 Employee link', title: 'Tag Request form link (no login)',
          sub: 'Send this link to employees — the form opens right away. No login/signup needed.',
          body: `<div class="kd-sec">
            <label class="field" style="display:block"><span class="dim small">Link (copy and send)</span>
              <input class="input" id="tr-share-link" readonly style="width:100%" value="${esc(link)}"></label>
            <p class="dim small">✅ No account needed — the employee writes their own <b>naam</b> , then enters each agent name · mobile · address · pincode · class-wise qty and submits. Each agent request arrives in your <b>🏷️ Tag Request → 📥 Tag Requests</b> as a separate row ("🌐 employee link" badge). The agent can see their status in the link <b>🔎 Status</b> tab using their mobile number.<br>
            Form band karna ho ya fields badalni ho → <b>⚙️ Link & Sheet</b> tab.</p>
            <div class="btn-row" style="margin-top:8px">
              <button class="btn primary" id="tr-share-copy">📋 Copy link</button>
              <button class="btn" id="tr-share-wa">💬 Send via WhatsApp</button>
            </div></div>`
        });
        const c = U.$('#tr-share-copy');
        if (c) c.addEventListener('click', () => U.copyText(link).then((ok) => U.toast(ok ? '📋 Link copied' : 'Copy failed', ok ? 'ok' : 'err')));
        const w = U.$('#tr-share-wa');
        if (w) w.addEventListener('click', () => { if (FF.app.shareWhatsApp) FF.app.shareWhatsApp(msg); else window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank'); });
        const inp = U.$('#tr-share-link');
        if (inp) inp.addEventListener('click', () => { try { inp.select(); } catch { /* ignore */ } });
        return;
      }
      U.copyText(link).then((ok) => U.toast(ok ? '🔗 Link copied — send it to employees' : 'Copy failed', ok ? 'ok' : 'warn'));
    });
  }
  /** Index (sheet data) aa gaya → jo view is open usme numbers bhar do (focus nahi tootna chahiye). */
  /** "Create request" from Master Search / Home: the agent and the class quantities are filled in, everything else stays for the person. */
  function takePrefill() {
    const p = state.prefill, idx = state.index; if (!p || !idx || state.publicMode) return false;
    state.prefill = null;
    const byName = `${p.ch}|${norm(p.name)}`, id = String(p.id || '').trim();
    const rec = idx.byKey.get(byName) || [...idx.byKey.values()].find((r) => r.channel === p.ch && id && String(r.agentId) === id);
    const tl = !rec || p.tl ? idx.tls.get(byName) : null;
    if (!rec && !tl) { U.toast(`${p.name} is not in the agent list yet. Fill the form by hand.`, 'warn'); return false; }
    const src = p.tl && tl ? tl : (rec || tl);
    let row = state.rows.find((r) => r.channel === src.channel && norm(r.name) === norm(src.name)) || state.rows.find((r) => !rowHasContent(r));
    if (!row) { if (state.rows.length >= 40) { U.toast('Maximum 40 agents at a time — submit first', 'warn'); return false; } row = newRow(); state.rows.push(row); }
    if (src === tl) Object.assign(row, { isTl: true, tlFilter: '', agentId: '', name: tl.name, tl: tl.name, channel: tl.channel });
    else applyPick(row, `agent:${rec.channel}:${digits(rec.agentId)}:${norm(rec.name)}`);
    CLASS_LIST.forEach((c) => { const n = Math.round(Number(p.q[c]) || 0); if (n > 0) row.q[c] = String(Math.min(n, 99999)); });
    addFastag(); state.view = 'form';
    try { history.replaceState(history.state, '', '#/tagRequest'); } catch { /* a refresh would only fill it again */ }
    return true;
  }
  function onIndexReady() {
    if (!rootEl || !rootEl.isConnected) return;
    if (state.prefill && takePrefill()) { renderRoot(); return; }
    if (state.view === 'form') refreshFormMeta();
    else if (state.view === 'requests') refreshMetrics();
    else if (state.view === 'needs') renderNeeds();
  }


  // ---- 🔥 Tag Needs Agents — agents ranked by dispatch priority (same NEED logic as the admin badges) --------
  const NEEDS_URL = '/api/public/tag-request/needs';
  const NEEDS_RV = 4;   // v3.125.1032 — GV namesakes no longer share tags   // bump when the list rules change — admin sessions then rebuild the saved list at once
  /** Dispatch Planner rows → Direct agents + TLs (not TL-managed agents) with High / Medium priority. Admin session only. */
  async function buildNeedsFromPlanner(exactIn) {
    const L = FF.lazy;
    if (L && L.ensure && !(FF.dispatchPlanner && FF.pages.performance)) { try { await L.ensure('dispatchPlan'); } catch { /* optional */ } }
    const P = FF.dispatchPlanner; if (!P || !P.collectAgents || !P.withCalc) return null;
    const S = FF.store, G = FF.gv;
    const jobs = [];
    if (FF.pages.performance && FF.pages.performance.ensureLoaded) jobs.push(FF.pages.performance.ensureLoaded({ light: true }));
    if (S && S.need) { jobs.push(S.need('daily', { only: true })); jobs.push(S.need('agentClass', { only: true })); }
    if (G && G.need) jobs.push(G.need('report', { only: true }));
    await Promise.allSettled(jobs);
    const agents = P.collectAgents();
    if (!agents.length) return null;
    // v3.125.681 — use the EXACT inventory stock (StockDataa for FF, Tag Assignment for GV) — the same numbers Master Search and the
    // stock pages show. The planner's own GV stock comes from the GV report and can be missing (1 Dec: 398 in stock, list said 0).
    const exact = exactIn || state.exact || null;
    if (exact && typeof exact.get === 'function') agents.forEach((a) => {
      const many = (a.ids || []).map((id) => exact.get(`${a.ch}|id:${id}`)).filter(Boolean);   // one person, several IDs → all their stock
      const e = many.length ? { core: many.reduce((n, x) => n + num(x.core), 0), comm: many.reduce((n, x) => n + num(x.comm), 0) } : exact.get(`${a.ch}|id:${a.id}`) || exact.get(`${a.ch}|n:${norm(a.name)}`);
      if (e) a.stock = { vc4: num(e.core), comm: num(e.comm), total: num(e.core) + num(e.comm) };
    });
    // Never save a list built while a stock sheet was empty (every agent would look like zero stock).
    const hasStock = (ch) => agents.some((a) => a.ch === ch && num(a.stock && a.stock.total) > 0);
    if ((agents.some((a) => a.ch === 'ff') && !hasStock('ff')) || (agents.some((a) => a.ch === 'gv') && !hasStock('gv'))) return null;
    // v3.125.681 — a HALF-loaded stock sheet is as bad as an empty one (1 Dec: GV agents with 300+ stock were saved as 0).
    // Agents issuing well this month rarely hold zero stock: if more than 25% of them show 0, the stock is not complete yet → do not save.
    for (const ch of ['ff', 'gv']) {
      const active = agents.filter((a) => a.ch === ch && num(a.cur && a.cur.total) >= 30);
      const zero = active.filter((a) => num(a.stock && a.stock.total) <= 0).length;
      if (active.length >= 8 && zero / active.length > 0.25) { console.warn(`Tag Needs: ${ch} stock looks incomplete (${zero}/${active.length} active agents at 0) — not saved`); return null; }
    }
    const direct = agents.filter((a) => a.direct).map((r) => P.withCalc(r, 'total'));
    const tls = (P.collectTls ? P.collectTls(agents) : []).filter((t) => !t.direct).map((r) => P.withCalc(r, 'total'));
    const out = [];
    const put = (r, kind) => {
      if (r.priority !== 'High' && r.priority !== 'Medium') return;
      if (P.isIssuing && !P.isIssuing(r)) return;   // not really issuing tags → no alert
      out.push({ ch: r.ch === 'gv' ? 'gv' : 'ff', kind, name: r.name, id: kind === 'agent' ? r.id : (r.id || ''), agents: r.agents || 0, priority: r.priority, stock: num(r.stock && r.stock.total), cover: r.cover, need: num(r.net), mtd: num(r.cur && r.cur.total) });
    };
    direct.forEach((r) => put(r, 'agent')); tls.forEach((r) => put(r, 'tl'));
    return out;
  }
  /** v3.125.1031 — the same person under two IDs stood twice with the same need. One row: the bigger need, both stocks together. */
  function onePerPerson(rows) {
    const m = new Map();
    for (const r of rows) {
      const k = `${r.ch}|${r.kind}|${r.ch === 'gv' && r.kind === 'agent' && r.id ? `#${norm(r.id)}` : norm(r.name)}`, o = m.get(k); if (!o) { m.set(k, { ...r }); continue; }
      const rate = Math.max(...[o, r].map((x) => (num(x.cover) > 0 ? num(x.stock) / num(x.cover) : num(x.mtd) / Math.max(1, basisDays(x.ch))))), stock = num(o.stock) + num(r.stock);
      Object.assign(o, { stock, mtd: Math.max(num(o.mtd), num(r.mtd)), need: Math.max(num(o.need), num(r.need)), cover: rate > 0 ? Math.round(stock / rate * 10) / 10 : o.cover, priority: o.priority === 'High' || r.priority === 'High' ? 'High' : o.priority, ids: [...(o.ids || [o.id]), r.id] });
    }
    return [...m.values()];
  }
  async function loadNeeds(force) {
    const n = state.needs;
    if (n.loading) return;
    n.loading = true;
    try {
      const res = await fetch(NEEDS_URL, { credentials: 'same-origin' });
      const j = await res.json().catch(() => null);
      if (j && j.ok) { n.rows = onePerPerson(j.rows || []); n.at = Number(j.at) || 0; n.rv = Number(j.rv) || 0; }
    } catch { /* offline */ }
    n.loading = false; n.fetched = Date.now();
    if (n.rows == null) n.rows = [];
    if (rootEl && rootEl.isConnected && state.view === 'needs') renderNeeds();
    // Normal reads use the server snapshot; only an explicit legacy force may build in-browser.
    if (!isPublic() && isAdmin() && force) {
      try {
        const rows = await buildNeedsFromPlanner();
        if (rows) {
          const res2 = await fetch('/api/tag-request/needs-snapshot', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rows, ready: true, rv: NEEDS_RV }) });
          const j2 = await res2.json().catch(() => null);
          if (j2 && j2.ok) { n.rows = rows; n.at = j2.at; if (rootEl && rootEl.isConnected && state.view === 'needs') renderNeeds(); }
        }
      } catch { /* optional */ }
    }
  }
  function needsRows() {
    const n = state.needs, prio = new Set(n.prio);
    return (n.rows || []).filter((r) => (n.channel === 'both' || r.ch === n.channel) && prio.has(r.priority))
      .sort((x, y) => (x.priority === y.priority ? 0 : x.priority === 'High' ? -1 : 1) || (x.cover == null ? 999 : x.cover) - (y.cover == null ? 999 : y.cover) || y.mtd - x.mtd);
  }
  const needKey = (r) => (r.kind === 'tl' ? `tl:${r.ch}|${norm(r.name)}` : `agent:${r.ch}:${digits(r.id)}:${norm(r.name)}`);
  function needsCounts() {
    const c = { High: 0, Medium: 0 }, ch = state.needs.channel;
    (state.needs.rows || []).forEach((r) => { if (ch === 'both' || r.ch === ch) c[r.priority]++; });
    return c;
  }
  function needsHtml() {
    const n = state.needs;
    if (n.rows == null) return '<section class="card"><div class="card-body dim">⏳ Loading priority list…</div></section>';
    const all = needsRows(), shown = all.slice(0, n.limit), cnt = needsCounts();
    const chip = (k, label) => `<button type="button" class="chip ${n.channel === k ? 'on' : ''}" data-tr-nd-ch="${k}">${label}</button>`;
    const pchip = (k, label) => `<button type="button" class="chip ${n.prio.includes(k) ? 'on' : ''}" data-tr-nd-p="${k}">${label} <span class="count">${fmt(cnt[k])}</span></button>`;
    const body = shown.map((r) => {
      const key = needKey(r), on = n.sel.includes(key), tl = r.kind === 'tl';
      return `<tr class="tr-nd-row"><td><input type="checkbox" data-tr-nd-sel="${esc(key)}" ${on ? 'checked' : ''} aria-label="Select ${esc(r.name)}"></td>
        <td class="tr-sb-name"><b>${esc(r.name)}</b><small class="dim">${tl ? `TL · ${fmt(r.agents)} agents` : 'Direct agent'}</small></td>
        <td class="mono">${esc(r.id || '—')}</td>
        <td><span class="badge ${r.ch === 'gv' ? 'green' : 'blue'}">${r.ch === 'gv' ? '🟩 GV' : '🟦 FF'}</span></td>
        <td><span class="badge ${r.priority === 'High' ? 'red' : 'amber'}">${r.priority === 'High' ? '🔴 High' : '🟡 Medium'}</span></td>
        <td class="num"><b>${fmt(r.stock)}</b></td>
        <td class="num">${r.cover == null ? '—' : fmt(r.cover, 1) + ' d'}</td><td class="num"><b>${fmt(r.need)}</b></td>
        <td><button type="button" class="btn small" data-tr-nd-add="${esc(key)}">➕ Add</button></td></tr>`;
    }).join('');
    const when = n.at ? new Date(n.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true }) : '';
    return `<section class="card tr-nd"><div class="card-head"><h3>🔥 Tag Needs Agents</h3><div class="card-right dim">Direct agents and TLs with High / Medium priority · from the Dispatch Planner${when ? ` · updated ${esc(when)}` : ''}</div></div>
      <div class="card-body">
        <div class="tr-nd-bar"><div class="chips">${chip('both', 'All')}${chip('gv', '🟩 GV')}${chip('ff', '🟦 FF')}</div>
          <div class="chips">${pchip('High', '🔴 High')}${pchip('Medium', '🟡 Medium')}</div></div>
        <div class="tr-nd-bar tr-nd-act"><b>${fmt(all.length)} rows</b>
          <button type="button" class="btn small" data-tr-nd-all>Select shown</button><button type="button" class="btn small primary" data-tr-nd-bulk ${n.sel.length ? '' : 'disabled'}>➕ Add ${n.sel.length || ''} selected + suggested qty</button>
          <button type="button" class="btn small" data-tr-nd-copy>📋 Copy list</button><button type="button" class="btn small" data-tr-nd-csv>⬇ CSV</button></div>
        ${all.length ? `<div class="table-wrap tall"><table class="tbl compact"><thead><tr><th></th><th>Name</th><th>ID</th><th>Channel</th><th>Priority</th><th class="num">Stock</th><th class="num">Cover</th><th class="num" title="Run-rate × target days − stock">Suggested</th><th></th></tr></thead><tbody>${body}</tbody></table></div>
        ${all.length > shown.length ? `<div class="tr-sb-foot-in"><button type="button" class="btn small" data-tr-nd-more>⬇ Show more (${fmt(all.length - shown.length)} left)</button></div>` : ''}` : `<p class="dim small">${(n.rows || []).length ? 'No High / Medium rows for this filter.' : 'The priority list is not ready yet — the server prepares it during nightly sync.'}</p>`}
      </div></section>`;
  }
  function needsText(rows) {
    return rows.map((r) => `${r.ch === 'gv' ? 'GV' : 'FF'} | ${r.priority} | ${r.name} | ID ${r.id || '-'}${r.kind === 'tl' ? ' | TL' : ''} | stock ${fmt(r.stock)} | suggested ${fmt(r.need)}`).join('\n');
  }
  function addNeedAgents(keys, withQty) {
    let added = 0;
    keys.forEach((val) => {
      if (val.startsWith('tl:')) {   // a TL row: add the TL itself (the employee then enters a dispatch name or picks one of its agents)
        const [ch, nameKey] = val.slice(3).split('|');
        const g = idx_tl(ch, nameKey);
        if (!g || state.rows.some((r) => r.isTl && r.channel === g.channel && norm(r.name) === norm(g.name))) return;
        let trow = state.rows.find((r) => !rowHasContent(r));
        const tfresh = !trow; if (tfresh) { if (state.rows.length >= 40) return; trow = newRow(); }
        Object.assign(trow, { isTl: true, tlFilter: '', agentId: '', name: g.name, tl: g.name, channel: g.channel });
        try { CLASS_LIST.forEach((c) => { const d = classData(g, c); if (withQty && d.sugNet > 0) { trow.q[c] = String(d.sugNet); addFastag(); } }); } catch { /* optional */ }
        if (tfresh) state.rows.push(trow);
        added++;
        return;
      }
      const rec = state.index && state.index.byKey.get(`${val.split(':')[1]}|${val.split(':')[3]}`);
      if (!rec || state.rows.some((r) => r.channel === rec.channel && norm(r.name) === norm(rec.name))) return;
      let row = state.rows.find((r) => !rowHasContent(r));
      const fresh = !row; if (fresh) { if (state.rows.length >= 40) return; row = newRow(); }
      if (!applyPick(row, val)) return;
      if (withQty) CLASS_LIST.forEach((c) => { const d = classData(rec, c); if (d.sugNet > 0) { row.q[c] = String(d.sugNet); addFastag(); } });
      if (fresh) state.rows.push(row);
      added++;
    });
    return added;
  }
  function renderNeeds() {
    const body = bodyEl(); if (!body) return;
    if (!state.index) { initIndex(); }
    if (!state.needs.loading && Date.now() - state.needs.fetched > 45e3) loadNeeds();
    body.innerHTML = needsHtml();
    const n = state.needs, re = () => renderNeeds();
    body.querySelectorAll('[data-tr-nd-ch]').forEach((b) => { b.onclick = () => { n.channel = b.dataset.trNdCh; n.limit = 50; re(); }; });
    body.querySelectorAll('[data-tr-nd-p]').forEach((b) => { b.onclick = () => { const k = b.dataset.trNdP; n.prio = n.prio.includes(k) ? n.prio.filter((x) => x !== k) : [...n.prio, k]; n.limit = 50; re(); }; });
    body.querySelectorAll('[data-tr-nd-sel]').forEach((c) => { c.onchange = () => { const k = c.dataset.trNdSel; n.sel = c.checked ? [...new Set([...n.sel, k])] : n.sel.filter((x) => x !== k); re(); }; });
    const more = body.querySelector('[data-tr-nd-more]'); if (more) more.onclick = () => { n.limit += 50; re(); };
    const sa = body.querySelector('[data-tr-nd-all]'); if (sa) sa.onclick = () => { n.sel = [...new Set([...n.sel, ...needsRows().slice(0, n.limit).map(needKey)])]; re(); };
    const go = (keys, qty) => { const k = addNeedAgents(keys, qty); if (!k) { U.toast('Already in your request', 'warn'); return; } n.sel = n.sel.filter((x) => !keys.includes(x)); state.view = 'form'; renderRoot(); U.toast(`${k} agent${k === 1 ? '' : 's'} added to your request`, 'ok'); };
    body.querySelectorAll('[data-tr-nd-add]').forEach((b) => { b.onclick = () => go([b.dataset.trNdAdd], true); });
    const bulk = body.querySelector('[data-tr-nd-bulk]'); if (bulk) bulk.onclick = () => go(n.sel.slice(), true);
    const cp = body.querySelector('[data-tr-nd-copy]'); if (cp) cp.onclick = () => U.copyText(needsText(needsRows())).then((ok) => U.toast(ok ? '📋 List copied' : 'Copy failed', ok ? 'ok' : 'err'));
    const cs = body.querySelector('[data-tr-nd-csv]'); if (cs) cs.onclick = () => {
      const rows = needsRows(); const cell = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
      const out = ['Channel,Type,Priority,Name,ID,Agents,Stock,MTD,Cover days,Suggested'].concat(rows.map((r) => [r.ch.toUpperCase(), r.kind === 'tl' ? 'TL' : 'Direct agent', r.priority, r.name, r.id, r.kind === 'tl' ? r.agents : '', r.stock, r.mtd, r.cover == null ? '' : r.cover, r.need].map(cell).join(','))).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([out], { type: 'text/csv' })); a.download = U.niceFileName('Tag Needs Agents.csv'); document.body.appendChild(a); a.click(); a.remove();
    };
  }

  // ---- 📝 form ----------------------------------------------------------------------------------------
  const rowTotal = (row) => CLASS_LIST.reduce((s, c) => s + Math.max(0, Math.round(num(row.q[c]))), 0);
  const rowHasContent = (row) => !!(String(row.name || row.agentId || '').trim() || digits(row.mobile) || clean(row.address) || digits(row.pincode) || (isFastag() && rowTotal(row) > 0));
  const errOf = (rowId, field) => (state.errs[rowId] && state.errs[rowId][field]) || '';
  const badCls = (rowId, field) => (errOf(rowId, field) ? ' tr-bad' : '');
  function employeeCardHtml() {
    const cfg = formCfg();
    const e = state.employee || {};
    const err = errOf('employee', 'name');
    const ok = clean(e.name).length >= 2;
    return `<section class="card tr-employee ${ok ? '' : 'tr-employee-todo'}" id="tr-employee-card">
      <div class="card-head"><h3>👤 Employee details <span class="badge red">required</span></h3>
        <div class="card-right dim">Office employee — the person raising this request</div></div>
      <div class="card-body">
        <div class="tr-emp-grid">
          <label class="field"><span class="dim small">Employee name *</span>
            <input class="input${err ? ' tr-bad' : ''}" data-tr-emp="name" value="${esc(e.name || '')}" placeholder="Enter your full name (e.g. Ramesh Yadav)" autocomplete="name" maxlength="80"></label>
          ${cfg.askOffice ? `<label class="field"><span class="dim small">Branch / Office</span>
            <input class="input" data-tr-emp="office" value="${esc(e.office || '')}" placeholder="e.g. Jaipur office" maxlength="80"></label>` : ''}
        </div>
        ${err ? `<p class="tr-err-line">⚠️ ${esc(err)}</p>` : ''}
        <p class="dim small" style="margin:8px 0 0">Next you will add the agents who need tags — name, mobile, full address, pincode and class-wise quantity. You can add as many agents as you need.</p>
      </div></section>`;
  }
  /** Search dropdown ke liye items — TL + AGENTS dono (TL pehle, taaki sirf agent hi na dikhein). */
  /** 🔗 v3.125.249 — ek agent ki saari IDs (New ID ⇄ purani Agent ID ⇄ Assistant ID, Sheet4 aliases).
   *  Search box ID ko New ID me badal deta hai, jabki REPORT purani Agent ID rakhta hai → dono se match. */
  function idFamily(v) {
    const out = new Set([digits(v)]);
    try {
      const A = FF.aliases;
      if (A) {
        (A.hits ? A.hits(v) : []).forEach((h) => { [h.row && h.row.a, h.row && h.row.b, h.to].forEach((x) => { if (x) out.add(digits(x)); }); });
        const o = A.of ? A.of(v) : null;
        if (o && o.row) [o.row.a, o.row.b].forEach((x) => { if (x) out.add(digits(x)); });
      }
    } catch { /* aliases optional */ }
    return [...out].filter((x) => x && x.length >= 3);
  }
  const suggestionKeys = new WeakMap();
  function suggestItems(query, row) {
    const idx = state.index;
    if (!idx) return [];
    const q = norm(query);
    const dq = digits(query);
    const fam = dq.length >= 4 ? idFamily(String(query).trim()) : [];
    const agents = [];
    const tlFilter = norm(row.tlFilter);
    for (const a of idx.list || []) {
      let k = suggestionKeys.get(a);
      if (!k) { k = { name: norm(a.name), tl: norm(a.tlName), id: digits(a.agentId) }; suggestionKeys.set(a, k); }
      if (tlFilter && k.tl !== tlFilter) continue;
      if (q && !(k.name.includes(q) || (dq && k.id.includes(dq)) || (fam.length > 1 && fam.includes(k.id)) || k.tl.includes(q))) continue;
      agents.push({ kind: 'agent', name: a.name, agentId: a.agentId, rawId: a.rawId, tlName: a.tlName, channel: a.channel,
        stock: num(a.stock), last: num(a.last), cur: num(a.cur) });
      if (agents.length >= 24) break;
    }
    const tls = row.tlFilter ? [] : [...idx.tls.values()].filter((t) => !q || norm(t.name).includes(q))
      .sort((a, b) => (norm(a.name).startsWith(q) ? 0 : 1) - (norm(b.name).startsWith(q) ? 0 : 1) || norm(a.name).localeCompare(norm(b.name))).slice(0, 10)
      .map((t) => { const m = recTotals(t); return { kind: 'tl', name: t.name, channel: t.channel, agents: t.agents ? t.agents.size : 0, stock: m.stock, last: m.last, cur: m.cur }; });
    return [...tls, ...agents];
  }
  /** Ek line me stock + issuance — naam likhte hi employee ko turant pata chal jaye kitna stock hai. */
  const stockLine = (it) => `<small class="tr-s-stock" title="Stock (VC4+VC20 · VC5+) · pichhle months issue · this month MTD">📦 stock <b>${fmt(it.stock)}</b> · last <b>${fmt(it.last)}</b> · MTD <b>${fmt(it.cur)}</b></small>`;
  function suggestHtml(items) {
    if (!items.length) return `<div class="tr-suggest-empty">${state.index ? 'No match mila — naya agent hai to naam likh kar aage badho' : 'Agent list load ho rahi hai…'}</div>`;
    return items.map((it, i) => it.kind === 'tl'
      ? `<button type="button" class="tr-suggest-item tl ${i === 0 ? 'hot' : ''}" data-tr-pick="tl:${esc(norm(it.channel) + '|' + norm(it.name))}"><span class="tr-suggest-name">🧑‍💼 ${esc(it.name)}</span><small class="dim">TL · ${esc(it.agents)} agents · ${it.channel === 'gv' ? 'GV' : 'FF'} — Select a TL → full data will show</small>${stockLine(it)}</button>`
      : `<button type="button" class="tr-suggest-item ${i === 0 ? 'hot' : ''}" data-tr-pick="agent:${esc(it.channel)}:${esc(it.agentId || '')}:${esc(norm(it.name))}"><span class="tr-suggest-name">${esc(it.name)}${it.agentId ? ` <small class="dim">#${esc(it.rawId || it.agentId)}</small>` : ''}</span><small class="dim">${it.tlName ? `TL ${esc(it.tlName)} · ` : ''}${it.channel === 'gv' ? '🟩 GV' : '🟦 FF'}</small>${stockLine(it)}</button>`).join('');
  }
  /** 🆔 v3.125.853 — agent ki ID data se (GV master ID nahi). Khaali ho to employee se Agent ID maangte hain. */
  const recIdOf = (rec) => (rec && !rec.isTl ? String(noMaster(rec.agentId || rec.rawId || '') || '').trim() : '');
  const cleanIdIn = (v) => String(v || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 20);
  /** Agent ID box chahiye? — naam bhara hai, TL nahi hai, aur data me us agent ki ID nahi mili (naya agent ya ID-less record). */
  function needIdIn(row) {
    if (!row || row.isTl || !String(row.name || row.agentId || '').trim()) return false;
    if (!state.index) return false;   // list load hone tak box mat dikhao
    return !recIdOf(exactAgent(row));
  }
  function idFieldHtml(row) {
    if (!needIdIn(row)) return '';
    return `<label class="field tr-idin-field"><span class="dim small">🆔 Agent ID * <b class="tr-idin-warn">Enter Agent ID — don't enter User ID / User code</b></span>
      <input class="input mono${badCls(row.id, 'idIn')}" data-tr-idin maxlength="20" placeholder="Agent ID (e.g. 39893755 / APS011961)" autocomplete="off" value="${esc(row.idIn || '')}">
      <small class="dim">This agent's ID is not in our data — type the agent's IDFC Agent ID so it goes into the sheet.</small></label>`;
  }
  /** Search typing / index load ke baad ID box dikhana-chhupana (box me typing chal rahi ho to chhedo mat). */
  function syncIdField(card, row) {
    const slot = card && card.querySelector('[data-tr-id-slot]');
    if (!slot) return;
    const need = needIdIn(row) ? '1' : '0';
    if (slot.dataset.need === need) return;
    slot.dataset.need = need;
    slot.innerHTML = idFieldHtml(row);
  }
  /** Agent ke neeche ka status line — pakka match / "kya ye hai?" / naya agent. */
  function agentMetaHtml(row) {
    const rec = exactAgent(row);
    const filter = row.tlFilter ? ` <button type="button" class="chip on tr-filter-clear" title="TL filter hatao">TL: ${esc(row.tlFilter)} ✕</button>` : '';
    if (rec && rec.isTl) return `<span class="badge purple">👥 TL</span> <span class="badge green">${rec.channel === 'gv' ? '🟩 GV' : '🟦 FF'}</span> <b>${esc(rec.name)}</b> · ${fmt(rec.agents ? rec.agents.size : 0)} agents <small class="dim">— TL ke naam par request · dispatch name neeche bharo</small>`;
    if (rec) return `<span class="badge green">${rec.channel === 'gv' ? '🟩 GV' : '🟦 FF'}</span> <b>${esc(rec.name)}</b>${rec.agentId ? ` · ID <b>${esc(rec.rawId || rec.agentId)}</b>` : ''}${rec.tlName ? ` · TL <b>${tlLink(rec.tlName)}</b>` : ''}${filter}`;
    const q = String(row.name || row.agentId || '').trim();
    if (!q) return (state.index ? '<span class="dim small">Start typing a name / ID — agents + TLs appear in the dropdown; picking one fills the ID + TL</span>' : '<span class="dim small">⏳ loading agent list…</span>') + filter;
    if (!state.index) return '<span class="dim small">⏳ loading agent list…</span>' + filter;
    const guess = findAgent(q, row.channel);
    if (guess) return `<span class="badge amber">not an exact match</span> <button type="button" class="chip tr-guess" data-tr-guess="agent:${esc(guess.channel)}:${esc(guess.agentId || '')}:${esc(norm(guess.name))}">Is this the agent? <b>${esc(guess.name)}</b>${guess.agentId ? ` #${esc(guess.agentId)}` : ''} ✓</button>${filter}`;
    return `<span class="badge amber">🆕 not found in data</span> <span class="dim small">new agent? Enter the Agent ID below — the request will still go and the admin will verify</span>${filter}`;
  }
  /** Har class ka stock + last month + current MTD — zero values bhi dikhayein, koi class chupni nahi chahiye. */
  function hintText(rec, c) {
    if (!rec) return '';
    const d = classData(rec, c);
    return `Stock ${fmt(d.stock)} · Last ${fmt(d.last)} · MTD ${fmt(d.cur)}${d.sugNet > 0 ? ` · 💡 ${fmt(d.sugNet)}` : ''}`;
  }
  /** 📦 v3.52 — Agent / TL dono ke liye EK jaisa box-strip: stock · last month · MTD · 🎯 suggested ·
   *  priority (+ TL me agents count). Har number ek hi baar — pehle 🚗/🚚 group rows + class table +
   *  footer rows me wahi stock/last/MTD 3 baar aata tha ("double data"). Class-wise detail neeche
   *  sirf ek table me (VC4 · VC20 · VC5+ · Total). */
  function personBoxesHtml(rec, opts) {
    if (!rec) return '';
    const o = opts || {};
    const m = metricNumbers(groupMetrics(rec));
    const rows = classBreakdownRows(rec, groupMetrics(rec));
    const by = Object.fromEntries(rows);
    // v3.125.852 — stock: VC4/VC20 is one tag; issuance (last / MTD) keeps VC4 and VC20 apart
    const gm = groupMetrics(rec), v4c = classData(rec, 'VC4');
    const split = (k) => ({ v4: num(v4c[k]), v20: Math.max(0, num(gm.core[k]) - num(v4c[k])) });
    const mix = (k) => (k === 'stock'
      ? `VC4/VC20 ${fmt(by['VC4/VC20'].stock)} · VC5+ ${fmt(by['VC5+'].stock)}`
      : `VC4 ${fmt(split(k).v4)} · VC20 ${fmt(split(k).v20)} · VC5+ ${fmt(by['VC5+'][k])}`);
    const t = m.total;
    const prio = priorityFor(coverOf(t.rate, t.stock), rec.priority);
    const prioChip = `<span class="badge ${/high/i.test(prio) ? 'red' : /medium/i.test(prio) ? 'amber' : 'green'}">${esc(prio)}</span>`;
    const cover = coverOf(t.rate, t.stock);
    const box = (cls, label, value, sub) => `<div class="tr-box ${cls}"><small>${label}</small><b>${value}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
    const sug = `<span class="sug-pair sug-pair-tight"><span class="sug-result net" title="Run-rate × ${fmt(U.suggestDays ? U.suggestDays() : 15)} din − stock"><small>After stock</small><b class="sug-chip">${fmt(t.suggest.net)}</b></span><span class="sug-result gross" title="Run-rate × din (stock ghata kar nahi)"><small>W/o stock</small><b class="sug-chip wo">${fmt(t.suggest.gross)}</b></span></span>`;
    return `<div class="tr-boxes" aria-label="${esc(rec.isTl ? 'TL' : 'Agent')} stock, issuance, priority and suggested qty">
      ${box('stock', `📦 Stock${rec.isTl ? ' · TL total' : ''}`, fmt(t.stock), mix('stock'))}
      ${box('last', `📅 Last month${m.ym ? ` · ${esc(U.labelYM(U.prevMonthKey(m.ym), true))}` : ''}`, fmt(t.last), mix('last'))}
      ${box('cur', `▶ Current MTD${m.ym ? ` · ${esc(U.labelYM(m.ym, true))}` : ''}`, fmt(t.cur), `${mix('cur')} · ${fmt(t.rate, true)}/din`)}
      ${box('sug', '🎯 Suggested qty · all tags', sug, `VC4/VC20 ${fmt(by['VC4/VC20'].net)} / ${fmt(by['VC4/VC20'].gross)} · VC5+ ${fmt(by['VC5+'].net)} / ${fmt(by['VC5+'].gross)}${m.pace ? `<br><span class="tr-pace" title="${esc(`Pace ${t.basis || ''} · ${fmt(U.suggestDays ? U.suggestDays() : 15)} dispatch days + ${fmt(t.transit)} courier days − stock${t.pending ? ` − ${fmt(t.pending)} already asked for` : ''}`)}">${fmt(t.rate, true)}/day · ${fmt(t.transit)} courier days${t.pending ? ` · ${fmt(t.pending)} already asked` : ''} · expected this month ${fmt(t.exp)}</span>` : ''}`)}
      ${box('prio', '🚦 Priority', prioChip, `${cover == null ? 'cover —' : `cover ${fmt(cover, true)} din`}${o.agents != null ? ` · 👥 ${fmt(o.agents)} agents${o.self ? ' + TL' : ''}` : ''}${rec.channel === 'gv' ? ' · 🟩 GV' : ' · 🟦 FF'}`)}
    </div>`;
  }
  /** Agent ke qty-list ke neeche: boxes + EK class-wise table (VC20 VC4+VC20 group me ginta hai). */
  function agentGroupSummaryHtml(rec) {
    if (!rec || rec.isTl) return '';
    return personBoxesHtml(rec);
  }
  /** 📊 VC4 · VC20 · VC5+ ka stock / last month / current MTD + suggested qty (stock − aur without stock).
   *  VC20 ki apni class row nahi hoti (wo VC4+VC20 me judta hai) — isliye VC20 = core − VC4. */
  function classBreakdownRows(rec, m) {
    const g = m || groupMetrics(rec);
    const days = Math.max(1, num(g.days) || 1);
    const v4 = classData(rec, 'VC4');
    const core = { stock: num(g.core && g.core.stock), last: num(g.core && g.core.last), cur: num(g.core && g.core.cur) };
    const v20 = { stock: Math.max(0, core.stock - num(v4.stock)), last: Math.max(0, core.last - num(v4.last)), cur: Math.max(0, core.cur - num(v4.cur)) };
    const pair20 = U.suggestPair(v20.cur / days, v20.stock);
    const comm = { stock: num(g.comm && g.comm.stock), last: num(g.comm && g.comm.last), cur: num(g.comm && g.comm.cur) };
    const pairComm = U.suggestPair(comm.cur / days, comm.stock);
    const total = { stock: core.stock + comm.stock, last: core.last + comm.last, cur: core.cur + comm.cur };
    const pairTotal = U.suggestPair(total.cur / days, total.stock);
    // v3.125.852 — VC4 and VC20 are the same tag: one "VC4/VC20" stock row (group run-rate − group stock)
    let pairCore = U.suggestPair(core.cur / days, core.stock);
    void pair20;
    if (g.pace) {   // 📈 v3.125.1093 — same numbers as the Suggested box: own pace × (dispatch + courier days) − stock − already asked
      const mn = metricNumbers(g);
      pairCore = { net: mn.core.suggest.net, gross: mn.core.suggest.gross };
      const pc = { net: mn.comm.suggest.net, gross: mn.comm.suggest.gross };
      return [['VC4/VC20', { ...core, ...pairCore }], ['VC5+', { ...comm, ...pc }], ['Total', { ...total, net: pairCore.net + pc.net, gross: pairCore.gross + pc.gross }]];
    }
    return [
      ['VC4/VC20', { ...core, net: pairCore.net, gross: pairCore.gross }],
      ['VC5+', { ...comm, net: pairComm.net, gross: pairComm.gross }],
      // v3.125.848 — total = sum of the class suggestions (spare stock of one class can't fill another class's need)
      ['Total', { ...total, net: pairCore.net + pairComm.net, gross: Math.max(pairTotal.gross, pairCore.gross + pairComm.gross) }]
    ];
  }
  function classBreakdownHtml(rec, opts) {
    if (!rec) return '';
    const o = opts || {};
    const rows = classBreakdownRows(rec, groupMetrics(rec));
    const body = rows.map(([label, r]) => `<tr${label === 'Total' ? ' class="row-total"' : ''}><td><b>${esc(label)}</b></td><td class="num">${fmt(r.stock)}</td><td class="num">${fmt(r.last)}</td><td class="num">${fmt(r.cur)}</td><td class="num"><b class="sug-chip">${fmt(r.net)}</b></td><td class="num"><b class="sug-chip wo">${fmt(r.gross)}</b></td></tr>`).join('');
    return `<div class="tr-class-tbl">
      <div class="tr-class-head"><b>${esc(o.title || '📊 Class-wise')}</b><span class="dim small">Stock · Last month · Current MTD · 🎯 suggested qty (after stock / without subtracting stock)${o.note ? ` · ${esc(o.note)}` : ''}</span></div>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Class</th><th class="num">Stock</th><th class="num">Last month</th><th class="num">Current MTD</th><th class="num" title="Run-rate × target din − stock">🎯 After stock</th><th class="num" title="Run-rate × target days (without deducting stock)">W/o stock</th></tr></thead><tbody>${body}</tbody></table></div>
    </div>`;
  }
  /** 👥 TL select hote hi uska poora data — stock · last · current (🚗/🚚) + TL ke saare agents. */
  function tlPanelHtml(row) {
    const rec = exactAgent(row);
    if (!rec || !rec.isTl) return '';
    const m = metricNumbers(groupMetrics(rec));
    const list = tlAgents(rec);
    const self = list.find((a) => a.isSelf) || null;
    const agents = list.filter((a) => !a.isSelf);
    const sumOf = (arr, k) => U.sum(arr, (a) => num(a[k]));
    const agentRow = (a) => `<tr class="tr-tl-agent${a.isSelf ? ' mp-selfrow' : ''}" data-tr-tlagent="agent:${esc(a.channel)}:${esc(a.agentId || '')}:${esc(norm(a.name))}" style="cursor:pointer"><td>${a.isSelf ? '👤 ' : ''}<b>${esc(a.name)}</b>${a.isSelf ? '<span class="mp-tag-self">TL · own stock</span>' : ''}${a.agentId ? ` <small class="dim">#${esc(a.agentId)}</small>` : ''}</td><td class="num">${fmt(a.stock)}</td><td class="num">${fmt(a.last)}</td><td class="num">${fmt(a.cur)}</td></tr>`;
    const footRow = (label, stock, last, cur, cls) => `<tr class="${cls || ''}"><td><b>${label}</b></td><td class="num"><b>${fmt(stock)}</b></td><td class="num">${fmt(last)}</td><td class="num">${fmt(cur)}</td></tr>`;
    // v3.52 — footer me wahi total do baar nahi: TL ki apni row ho to "agents + own = TL total" teeno,
    // warna sirf ek "= TL TOTAL (N agents)" row (agents ka jod hi TL total hai).
    const foot = !list.length ? '' : `<tfoot>${self
      ? `${agents.length ? footRow(`🧑‍💼 Agents total (${fmt(agents.length)})`, sumOf(agents, 'stock'), sumOf(agents, 'last'), sumOf(agents, 'cur')) : ''}${footRow(`👤 ${esc(self.name)} with (TL own)`, self.stock, self.last, self.cur, 'mp-selfrow')}${footRow('= TL TOTAL (own + agents)', num(m.total.stock), num(m.total.last), num(m.total.cur), 'row-total')}`
      : footRow(`= TL TOTAL (${fmt(agents.length)} agents ka jod)`, num(m.total.stock), num(m.total.last), num(m.total.cur), 'row-total')}</tfoot>`;
    return `<div class="tr-tl-panel">
      <div class="tr-tl-head"><b>👥 ${esc(rec.name)}</b> <span class="badge ${rec.channel === 'gv' ? 'green' : 'blue'}">${rec.channel === 'gv' ? '🟩 GV Partner' : '🟦 First Forward'} TL</span> <span class="dim small">· TL + ${fmt(agents.length)} agents ka jod${self ? ' (TL ki apni row alag)' : ''}</span></div>
      ${personBoxesHtml(rec, { agents: agents.length, self: !!self })}
      <details class="tr-tl-agents"><summary>👥 ${esc(rec.name)} agents (${fmt(agents.length)})${self ? ' + TL own stock' : ''} — click to choose an agent</summary>
        <p class="dim small" style="margin:4px 0">${self ? 'Calculation: TL total = sum of agents + TL own (own row is shown separately, not counted twice).' : 'Each agent own stock · last month · MTD — the sum matches the boxes above.'}</p>
        <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Agent</th><th class="num">Stock</th><th class="num">Last</th><th class="num">MTD</th></tr></thead><tbody>${list.map(agentRow).join('') || '<tr><td colspan="4" class="dim">No agents found</td></tr>'}</tbody>${foot}</table></div>
      </details></div>`;
  }
  // ---- 📦 "sabhi agents ka stock" board — employee link par bhi (v3.38) ---------------------------
  const SB_STEP = 40;                       // ek baar me itni rows, phir "⬇ Show more"
  /** Search + channel filter ke baad ki agent list (MTD → stock → naam order me). */
  function stockBoardRows() {
    const idx = state.index;
    if (!idx || !idx.list) return [];
    const q = norm(state.stockBoard.q);
    const dq = digits(state.stockBoard.q);
    const fam = dq.length >= 4 ? idFamily(String(state.stockBoard.q).trim()) : [];
    const ch = state.stockBoard.channel || 'both';
    const rows = idx.list.filter((a) => {
      if (ch !== 'both' && a.channel !== ch) return false;
      if (!q) return true;
      return norm(a.name).includes(q) || (dq && digits(a.agentId).includes(dq)) || (fam.length > 1 && fam.includes(digits(a.agentId))) || norm(a.tlName).includes(q);
    });
    return rows.sort((a, b) => num(b.cur) - num(a.cur) || num(b.stock) - num(a.stock) || norm(a.name).localeCompare(norm(b.name)));
  }
  /** Channel chips — Sab / 🟦 First Forward / 🟩 GV (admin table jaisa hi). */
  function stockBoardChipsHtml() {
    const all = state.index && state.index.list ? state.index.list : [];
    const counts = { both: all.length, ff: 0, gv: 0 };
    all.forEach((a) => { counts[a.channel === 'gv' ? 'gv' : 'ff']++; });
    return [['both', 'Sab'], ['ff', '🟦 First Forward'], ['gv', '🟩 GV']]
      .map(([k, label]) => `<button type="button" class="chip ${state.stockBoard.channel === k ? 'on' : ''}" data-tr-sb-ch="${k}">${label} <span class="count">${fmt(counts[k])}</span></button>`).join('');
  }
  function stockBoardTableHtml() {
    const idx = state.index;
    if (!idx) return `<div class="tr-sb-empty dim small">⏳ Loading sheet data — stock will show here as soon as the agent list arrives.</div>`;
    const all = stockBoardRows();
    const shown = all.slice(0, state.stockBoard.limit);
    if (!all.length) return `<div class="tr-sb-empty dim small">No agent found for this search / filter.</div>`;
    const tot = (list, key) => list.reduce((s, a) => s + num(key.split('.').reduce((o, k) => (o == null ? o : o[k]), a)), 0);
    const body = shown.map((a) => `<tr class="tr-sb-row" data-tr-sb-pick="agent:${esc(a.channel)}:${esc(a.agentId || '')}:${esc(norm(a.name))}" title="${esc(a.name)} ko form me jodo">
        <td class="tr-sb-name"><b>${esc(a.name)}</b>${a.agentId ? ` <small class="dim">#${esc(a.rawId || a.agentId)}</small>` : ''}<small class="dim">${a.tlName ? `TL ${tlLink(a.tlName)}` : 'Direct'}</small></td>
        <td class="tr-sb-ch"><span class="badge ${a.channel === 'gv' ? 'green' : 'blue'}">${a.channel === 'gv' ? '🟩 GV' : '🟦 FF'}</span></td>
        <td class="num"><b>${fmt(num(a.core && a.core.stock))}</b></td>
        <td class="num"><b>${fmt(num(a.comm && a.comm.stock))}</b></td>
        <td class="num tr-sb-total"><b>${fmt(num(a.stock))}</b></td>
        <td class="num">${fmt(num(a.last))}</td>
        <td class="num tr-sb-mtd"><b>${fmt(num(a.cur))}</b></td>
        <td class="num">${num(a.cur) > 0 && num(a.stock) > 0 ? `<span class="dim small">${fmt(Math.round((num(a.stock) / num(a.cur)) * 10) / 10, 1)} din</span>` : '<span class="dim small">—</span>'}</td>
      </tr>`).join('');
    return `<div class="table-wrap tall tr-sb-wrap"><table class="tbl compact tr-sb-tbl">
      <thead><tr><th>Agent</th><th>Channel</th><th class="num" title="VC4 + VC20 (car/jeep)">VC4/VC20</th><th class="num" title="VC5+ (commercial)">VC5+</th><th class="num">Stock total</th><th class="num">Last month</th><th class="num">MTD</th><th class="num" title="stock ÷ this month average per day">Cover</th></tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr class="row-total"><td><b>${fmt(all.length)} agents</b></td><td></td><td class="num"><b>${fmt(tot(all, 'core.stock'))}</b></td><td class="num"><b>${fmt(tot(all, 'comm.stock'))}</b></td><td class="num"><b>${fmt(tot(all, 'stock'))}</b></td><td class="num"><b>${fmt(tot(all, 'last'))}</b></td><td class="num"><b>${fmt(tot(all, 'cur'))}</b></td><td></td></tr></tfoot>
    </table></div>
    ${all.length > shown.length ? `<div class="tr-sb-foot-in"><button type="button" class="btn small" data-tr-sb-more>⬇ Show more (${fmt(all.length - shown.length)} left)</button></div>` : ''}`;
  }
  /** Board ka shell — collapsed `<details>` taaki form upar hi rahe (employee link par bhi).
   *  `cfgOverride` sirf tests ke liye (asli flow `formCfg()` se aata hai). */
  function stockBoardHtml(cfgOverride) {
    const cfg = cfgOverride || formCfg();
    if (cfg.showStock === false) return '';
    const n = state.index && state.index.list ? state.index.list.length : 0;
    return `<section class="card tr-stock-card" id="tr-stock-card">
      <details class="tr-sb">
        <summary><span class="tr-sb-sum"><b>📦 Stock of all agents · issuance</b>
          <small class="dim">${n ? `${fmt(n)} agents · stock · last month · this month (MTD) — search, click a row to add the agent straight to the form` : 'loading data…'}</small></span>
          <span class="tr-sb-count" data-tr-sb-count>${fmt(n)}</span></summary>
        <div class="card-body">
          <div class="tr-sb-tools">
            <input class="input tr-sb-search" data-tr-sb-search type="search" placeholder="🔎 Type Agent / ID / TL — stock of everyone instantly" value="${esc(state.stockBoard.q)}" autocomplete="off">
            <div class="tr-sb-chips" data-tr-sb-chips>${stockBoardChipsHtml()}</div>
          </div>
          <div data-tr-sb-body>${stockBoardTableHtml()}</div>
          <p class="dim small" style="margin:8px 0 0">VC4 + VC20 = car/jeep · VC5+ = commercial · <b>Cover</b> = stock ÷ this month average per day · these numbers come from the last successful nightly snapshot (see Last synced above).</p>
        </div>
      </details></section>`;
  }
  /** Board ke andar sirf table + chips badlo (search box ka focus na toote). */
  function refreshStockBoard() {
    const card = rootEl && rootEl.querySelector ? rootEl.querySelector('#tr-stock-card') : null;
    if (!card) return;
    const body = card.querySelector('[data-tr-sb-body]');
    if (body) body.innerHTML = stockBoardTableHtml();
    const chips = card.querySelector('[data-tr-sb-chips]');
    if (chips) chips.innerHTML = stockBoardChipsHtml();
    const count = card.querySelector('[data-tr-sb-count]');
    if (count) count.textContent = fmt(stockBoardRows().length);
  }
  /** Board ki row click → naya (ya khaali) agent block us agent par bhar do. */
  function pickFromBoard(val) {
    const row = state.rows.find((r) => !rowHasContent(r)) || null;
    if (row) { if (applyPick(row, val)) { renderForm(); const card = rootEl.querySelector(`[data-tr-row="${row.id}"]`); if (card) { const q = card.querySelector('.tr-qty'); if (q && q.focus) q.focus(); } } return; }
    if (state.rows.length >= 40) { U.toast('Maximum 40 agents at a time — submit first', 'warn'); return; }
    const fresh = newRow();
    if (applyPick(fresh, val)) { state.rows.push(fresh); renderForm(); const cards = rootEl.querySelectorAll('.tr-agent-card'); const last = cards[cards.length - 1]; if (last) { const q = last.querySelector('.tr-qty'); if (q && q.focus) q.focus(); } }
  }
  function bindStockBoard(root) {
    const card = root.querySelector('#tr-stock-card');
    if (!card) return;
    const search = card.querySelector('[data-tr-sb-search]');
    if (search) search.addEventListener('input', () => {
      state.stockBoard.q = search.value;
      state.stockBoard.limit = SB_STEP;
      refreshStockBoard();
    });
    card.addEventListener('click', (e) => {
      const t = e.target;
      const ch = t.closest ? t.closest('[data-tr-sb-ch]') : null;
      if (ch) { state.stockBoard.channel = ch.dataset.trSbCh; state.stockBoard.limit = SB_STEP; refreshStockBoard(); return; }
      const more = t.closest ? t.closest('[data-tr-sb-more]') : null;
      if (more) { state.stockBoard.limit += SB_STEP; refreshStockBoard(); return; }
      const row = t.closest ? t.closest('[data-tr-sb-pick]') : null;
      if (row) pickFromBoard(row.dataset.trSbPick);
    });
  }
  /** 📇 Purana address chip — wahi agent dobara chuno (kabhi bhi, kisi bhi device par) to uski purani
   *  request ka mobile · address · pincode ek click me bhar jaata hai. Do sources: isi device ki address
   *  book (turant) + server-side Address book (doosre device se bhi). Auto-fill sirf khaali fields me hota
   *  hai, lekin chip hamesha dikhta hai — employee khud dekh kar bhare, chup-chaap kuch na badle. */
  function contactSuggestHtml(row) {
    const s = row && row.suggest;
    if (!s) return '';
    const sm = clean(s.mobile), sd = clean(s.dispatchName), sa = clean(s.address), sp = clean(s.pincode);
    const lastAt = String(s.lastRequestAt || '').trim();
    if (!sm && !sd && !sa && !sp && !lastAt) return '';
    const differs = (a, b) => clean(a) && norm(a) !== norm(b);
    const canFill = !!(
      differs(sm, row.mobile) || differs(sd, row.dispatchName) ||
      differs(sa, row.address) || differs(sp, row.pincode)
    );
    const dateTime = lastAt ? (() => {
      try {
        const d = new Date(lastAt);
        return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      } catch { return ''; }
    })() : '';
    const dateHtml = dateTime ? `<div class="tr-cs-last">📅 Last request: <b>${esc(dateTime)}</b></div>` : '';
    const bits = [
      sm ? `📱 Mobile ${esc(sm)}` : '',
      sd ? `🏷️ Dispatch ${esc(sd)}` : '',
      sa ? `🏠 ${esc(sa)}` : '',
      sp ? `📮 ${esc(sp)}` : ''
    ].filter(Boolean).join(' · ');
    const source = s.source === 'Address' ? 'Address book' : 'Pichli request';
    const fill = canFill
      ? `<button type="button" class="btn small tr-cs-fill" data-tr-fill-old="${esc(row.id)}" title="Purana mobile · dispatch name · address · pincode bhar do">${bits || '📇 Purani details fill karo'}</button>`
      : `<span class="tr-cs-filled">✅ Details already filled</span>`;
    return `<div class="tr-contact-suggest">
      ${dateHtml}
      <span class="tr-cs-label dim small">📇 Previous details found from ${esc(source)}</span>
      ${fill}
    </div>`;
  }
  /** Only chip slot update karo — poora card dobara banane se typing ka focus toot jaata. */
  function refreshContactSuggest(row) {
    const card = rootEl && rootEl.querySelector ? rootEl.querySelector('[data-tr-row="' + row.id + '"]') : null;
    const slot = card && card.querySelector ? card.querySelector('[data-tr-suggest-slot]') : null;
    if (slot) slot.innerHTML = contactSuggestHtml(row);
  }
  /** 🔗 FASTag mapping box ka text: chuna hua "Naam · #ID" ya jo type kiya. */
  const mapText = (row) => (row.mapText != null ? row.mapText : (row.mapName ? `${row.mapName}${row.mapId ? ` · #${row.mapId}` : ''}` : (row.mapId || '')));
  /** Mapping naam/ID ko index se poora karo (sirf ID likhi ho to naam, sirf naam ho to ID). */
  function resolveMap(row) {
    let name = clean(row.mapName), id = clean(row.mapId);
    const list = (state.index && state.index.list) || [];
    if (id && !name) { const r = list.find((a) => digits(a.agentId) === digits(id)); if (r) name = r.name; }
    else if (name && !id) { const r = list.filter((a) => norm(a.name) === norm(name)); if (r.length === 1) id = r[0].agentId || ''; }
    return { name, id };
  }
  function barcodeRangeOf(first, last) {
    const f = String(first || '').trim();
    const l = String(last || '').trim();
    if (!f || !l) return null;
    const fParts = f.split('-');
    const lParts = l.split('-');
    if (fParts.length > 1 && lParts.length > 1) {
      if (fParts.length !== lParts.length) return { ok: false, reason: 'Prefix format mismatch' };
      const fPre = fParts.slice(0, -1).join('-');
      const lPre = lParts.slice(0, -1).join('-');
      if (fPre !== lPre) return { ok: false, reason: 'Barcode series prefix mismatch' };
      const fNum = Number(fParts[fParts.length - 1]);
      const lNum = Number(lParts[lParts.length - 1]);
      if (!Number.isFinite(fNum) || !Number.isFinite(lNum)) return { ok: false, reason: 'Non-numeric barcode serial' };
      if (lNum < fNum) return { ok: false, reason: 'Last serial is less than First serial' };
      const count = lNum - fNum + 1;
      return { ok: true, count, start: fParts[fParts.length - 1], end: lParts[lParts.length - 1], prefix: fPre };
    }
    const fd = f.replace(/\D/g, '');
    const ld = l.replace(/\D/g, '');
    if (!fd || !ld) return null;
    if (fd.length !== ld.length) return { ok: false, reason: 'Barcode length mismatch' };
    let i = 0;
    while (i < fd.length && fd[i] === ld[i]) i++;
    const fNum = Number(fd.slice(i));
    const lNum = Number(ld.slice(i));
    if (!Number.isFinite(fNum) || !Number.isFinite(lNum)) return { ok: false, reason: 'Invalid barcode serial digits' };
    if (lNum < fNum) return { ok: false, reason: 'Last serial is less than First serial' };
    const count = lNum - fNum + 1;
    return { ok: true, count, start: fd.slice(i), end: ld.slice(i), prefix: fd.slice(0, i) };
  }
  function barcodeRangeHtml(row) {
    if (!row.firstBarcode || !row.lastBarcode) return '';
    const r = barcodeRangeOf(row.firstBarcode, row.lastBarcode);
    if (!r) return '';
    if (!r.ok) return `<span class="tr-bc-chip tr-bc-err">⚠️ ${esc(r.reason)}</span>`;
    const tot = isFastag() ? rowTotal(row) : 0;
    const match = tot > 0 && r.count === tot;
    return `<span class="tr-bc-chip ${match ? 'tr-bc-ok' : 'tr-bc-info'}">${match ? '✅' : 'ℹ️'} Range: <b>${r.count} tags</b> (#${esc(r.start)} → #${esc(r.end)})${tot > 0 ? (match ? ` · Exactly matches requested ${tot} tags` : ` · Requested: ${tot} tags`) : ''}</span>`;
  }
  function agentCardHtml(row, i) {
    const cfg = formCfg();
    const staff = isAdmin() && !isPublic();   // admin: mobile / address / pincode mandatory nahi + barcode fields
    const askMobile = !staff && cfg.askMobile !== false, askAddress = !staff && cfg.askAddress !== false;
    const rec = exactAgent(row);
    const total = isFastag() ? rowTotal(row) : 0;
    const errs = state.errs[row.id] || {};
    const errList = Object.values(errs).filter(Boolean);
    const qtyRows = CLASS_LIST.map((c) => `<label class="tr-qty-row" data-tr-row-cls="${c.toLowerCase()}" title="${esc(CLASS_LABEL[c])} — how many tags are needed (0 or empty = not needed)">
        <span class="tr-qty-cls"><span class="badge-vc ${c.toLowerCase()}">${c}</span><small>${esc(CLASS_DESC(c))}</small></span>
        <div class="tr-qty-right">
          <div class="tr-qty-quick" data-tr-cls="${c}">
            <button type="button" class="btn btn-xs tr-qadd" data-q="10" title="Add 10 to ${c}">+10</button>
            <button type="button" class="btn btn-xs tr-qadd" data-q="25" title="Add 25 to ${c}">+25</button>
            <button type="button" class="btn btn-xs tr-qadd" data-q="50" title="Add 50 to ${c}">+50</button>
          </div>
          <div class="tr-stepper"><button type="button" class="tr-qstep" data-d="-5" aria-label="Decrease ${c} by 5">−</button><input class="input tr-qty" data-tr-cls="${c}" inputmode="numeric" placeholder="0" maxlength="5" value="${esc(row.q[c])}" aria-label="${c} qty"><button type="button" class="tr-qstep" data-d="5" aria-label="Increase ${c} by 5">+</button></div>
        </div>
      </label>`).join('');
    return `<div class="tr-agent-card${errList.length ? ' tr-has-err' : ''}" data-tr-row="${row.id}">
      <div class="tr-agent-head">
        <span class="tr-agent-num">🧑 Agent ${i + 1}</span>
        <span class="tr-agent-total"><b data-tr-agent-total>${fmt(total)}</b> ${isFastag() ? "tags" : "FASTags"}</span>
        ${state.rows.length > 1 ? `<button type="button" class="btn small" data-tr-del="${row.id}" title="Is agent ko form se hatao">✕ Remove</button>` : ''}
      </div>
      <div class="tr-agent-grid">
        <div class="tr-agent-info">
          <label class="field"><span class="dim small">Agent ID / Naam * <b class="tr-idin-warn">Enter Agent ID — don't enter User ID / User code</b></span>
            <div class="tr-search-wrap">
              <input class="input tr-agent${badCls(row.id, 'agent')}" data-tr-field="agent" value="${esc(rec ? rec.name : (row.name || row.agentId))}" placeholder="Search Agent ID / Name… (not User ID / User code)" autocomplete="off">
              <div class="tr-suggest" data-tr-suggest hidden></div>
            </div></label>
          <div class="tr-row-meta">${agentMetaHtml(row)}</div>
          <div class="tr-id-slot" data-tr-id-slot data-need="${needIdIn(row) ? '1' : '0'}">${idFieldHtml(row)}</div>
          <div class="tr-tl-slot">${tlPanelHtml(row)}</div>
          <div class="tr-contact-grid">
            <label class="field tr-span-all"><span class="dim small">🚚 Dispatch name${row.isTl ? ' *' : ''}</span>
              <input class="input${badCls(row.id, 'dispatchName')}" data-tr-a="dispatchName" maxlength="120" placeholder="Name to dispatch to (empty = agent name)" autocomplete="off" value="${esc(row.dispatchName)}"></label>
            ${row.isTl ? `<label class="field tr-span-all"><span class="dim small">🔗 FASTag Mapping Name / ID * <small class="dim">(required — the agent name/ID the TL FASTags are mapped to; this goes in place of the TL agent name in the sheet)</small></span>
              <div class="tr-search-wrap"><input class="input${badCls(row.id, 'mapName')}" data-tr-map maxlength="140" placeholder="Type the Agent ID or name — pick from the dropdown" autocomplete="off" value="${esc(mapText(row))}"><div class="tr-suggest" data-tr-map-suggest hidden></div></div></label>` : ''}
            <label class="field"><span class="dim small">📱 Mobile number${askMobile ? ' *' : ''}</span>
              <input class="input${badCls(row.id, 'mobile')}" data-tr-a="mobile" inputmode="tel" maxlength="16" placeholder="10 digit mobile" autocomplete="off" value="${esc(row.mobile)}"></label>
            <label class="field"><span class="dim small">📮 Pincode${askAddress ? ' *' : ''}</span>
              <input class="input${badCls(row.id, 'pincode')}" data-tr-a="pincode" inputmode="numeric" maxlength="6" placeholder="6 digit pincode" autocomplete="off" value="${esc(row.pincode)}">
              <span class="tr-pin-geo" data-tr-pin-geo="${row.id}" ${row.pinGeo ? '' : 'hidden'}>${row.pinGeo ? `📍 <b>${esc(row.pinGeo.split(',')[0])}</b>, ${esc(row.pinGeo.split(',').slice(1).join(','))} <button type="button" class="tr-pin-append" title="Add city and state to address">+ Add to address</button>` : ''}</span></label>
            <label class="field tr-span-all"><span class="dim small">🏠 Full address${askAddress ? ' *' : ''} <small class="dim">(house / street / area / city — tags isi address par jayenge)</small></span>
              <textarea class="input${badCls(row.id, 'address')}" data-tr-a="address" rows="2" maxlength="300" placeholder="e.g. 24, Shanti Nagar, Sodala, Jaipur">${esc(row.address)}</textarea></label>
          </div>
          ${staff ? `<div class="tr-contact-grid"><label class="field"><span class="dim small">🔢 First barcode <small class="dim">(optional)</small></span>
              <input class="input mono" data-tr-a="firstBarcode" inputmode="numeric" maxlength="30" placeholder="608116-011-0558283" autocomplete="off" value="${esc(row.firstBarcode || '')}"></label>
            <label class="field"><span class="dim small">🔢 Last barcode <small class="dim">(optional)</small></span>
              <input class="input mono" data-tr-a="lastBarcode" inputmode="numeric" maxlength="30" placeholder="608116-011-0558331" autocomplete="off" value="${esc(row.lastBarcode || '')}"></label>
            <div class="tr-span-all tr-bc-range-box" data-tr-bc-box="${row.id}">${barcodeRangeHtml(row)}</div></div>` : ''}
          <div class="tr-contact-slot" data-tr-suggest-slot>${contactSuggestHtml(row)}</div>
          ${row.fromBook ? '<p class="dim small tr-book-note">📇 Old mobile-address was auto-filled from the previous request / Address book — please check it once before submitting.</p>' : ''}
          ${errList.length ? `<ul class="tr-err-list">${errList.map((m) => `<li>⚠️ ${esc(m)}</li>`).join('')}</ul>` : ''}
          <div class="tr-agent-summary-below-address">${agentGroupSummaryHtml(rec)}</div>
        </div>
        <div class="tr-qty-list${badCls(row.id, 'qty')}" role="group" aria-label="Class-wise qty" style="${isFastag() ? '' : 'display:none'}">
          <div class="tr-qty-head"><span>Tag class</span><span>Qty</span></div>
          <div class="tr-qty-batch">
            <button type="button" class="btn btn-xs primary tr-qsug" ${rec ? 'title="Fill every class with the suggested quantity (based on stock and daily run-rate)"' : 'disabled title="Pick an agent from the list first"'}>🎯 Use suggested</button>
            <span class="dim small">⚡ All classes:</span>
            <button type="button" class="btn btn-xs tr-qall" data-q="5">+5</button>
            <button type="button" class="btn btn-xs tr-qall" data-q="10">+10</button>
            <button type="button" class="btn btn-xs tr-qall" data-q="25">+25</button>
            <button type="button" class="btn btn-xs tr-qclear">Clear</button>
          </div>
          ${qtyRows}
          <div class="tr-qty-foot"><span>Requested total</span><b data-tr-agent-total2>${fmt(total)}</b></div>
          <div class="tr-stockwarn small" data-tr-stockwarn hidden></div>
        </div>
      </div>
    </div>`;
  }
  const grandTotal = () => state.rows.reduce((s, r) => s + rowTotal(r), 0);
  const filledCount = () => state.rows.filter(rowHasContent).length;
  const WIZ_LABELS = ['Employee', 'Agents', 'Review'];
  // 📄 v3.125.749 — one-page form (default): all three parts visible together; "Step-by-step" switch keeps the old wizard.
  const onePage = () => { try { return localStorage.getItem('ff_tr_onepage') !== '0'; } catch { return true; } };
  function wizHeadHtml(step) {
    if (onePage()) return `<div class="tr-one-head"><span><b>1</b> Who &amp; what</span><i>›</i><span><b>2</b> Agents</span><i>›</i><span><b>3</b> Check &amp; send</span><button type="button" class="btn small tr-one-sw" data-tr-onepage="0" title="Show the form one step at a time">Step-by-step view</button></div>`;
    const seg = WIZ_LABELS.map((l, i) => {
      const n = i + 1, st = n < step ? 'done' : n === step ? 'active' : '';
      return `<button type="button" class="tr-wz-step ${st}" data-step="${n}" data-tr-goto="${n}" ${n > step ? 'disabled' : ''} aria-current="${n === step ? 'step' : 'false'}"><span class="tr-wz-dot">${n < step ? '✓' : n}</span><span class="tr-wz-lbl">${l}</span></button>`;
    }).join('');
    return `<div class="tr-form-stepper" role="navigation" aria-label="Form progress"><div class="tr-wiz-top"><span>Step <b>${step}</b> of 3 · <b>${WIZ_LABELS[step - 1]}</b></span><span class="tr-wiz-pct">${Math.round(((step - 1) / 3) * 100)}% done <button type="button" class="btn small tr-one-sw" data-tr-onepage="1">One-page view</button></span></div><div class="tr-wiz-steps">${seg}</div></div>`;
  }
  function draftBannerHtml(step) {
    if (!state.draftAt || step === 3) return '';
    const when = new Date(state.draftAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    return `<div class="tr-draft-banner" role="status"><span>📝 <b>Draft restored</b> — your unfinished form from ${esc(when)} is back.</span><span class="tr-draft-actions"><button type="button" class="btn small" data-tr-act="draft-keep">Keep</button><button type="button" class="btn small" data-tr-act="draft-fresh">Start fresh</button></span></div>`;
  }
  /** 🧾 v3.125.802 — live dispatch slip beside the form: who, courier, every line, total pieces. */
  function slipHtml() {
    const rows = state.rows.filter(rowHasContent);
    const lines = [];
    if (isFastag()) CLASS_LIST.forEach((c) => { const n = state.rows.reduce((a, r) => a + num(r.q && r.q[c]), 0); if (n > 0) lines.push([`FASTag ${c}`, n]); });
    if (hasItem('Biomatric Device')) { const m = new Map(); state.bioUnits.forEach((u) => { const d = unitVal(u.device) || 'Device'; m.set(d, (m.get(d) || 0) + 1); }); m.forEach((n, d) => lines.push([d, n])); }
    if (hasItem('Matarial')) state.matUnits.forEach((u) => { const it = unitVal(u.item), n = Number(u.qty) || 0; if (it && n > 0) lines.push([it, n]); });
    const total = lines.reduce((a, l) => a + l[1], 0);
    const missingSerial = hasItem('Biomatric Device') && state.bioUnits.some((u) => clean(u.serial || '').length < 2);
    const ready = clean(state.employee.name).length >= 2 && rows.length && total && !missingSerial;
    const first = rows[0] ? clean(rows[0].name || rows[0].agentId) : '';
    const to = !rows.length ? '—' : rows.length === 1 ? (first || '1 agent') : `${first || 'Agent'} +${rows.length - 1}`;
    const tags = lines.filter((l) => /^FASTag VC/.test(l[0])).reduce((a, l) => a + l[1], 0);
    const dev = hasItem('Biomatric Device') ? state.bioUnits.length : 0;
    const mat = hasItem('Matarial') ? state.matUnits.reduce((a, u) => a + (Number(u.qty) || 0), 0) : 0;
    return `<div class="tr-slip-card"><div class="tr-slip-h"><b>Dispatch slip</b><span class="tr-slip-st ${ready ? 'ok' : ''}">${ready ? 'READY' : 'DRAFT'}</span></div>
      <div class="tr-slip-b">
        <div class="tr-slip-kv"><span>From</span><b>${esc(clean(state.employee.name) || '—')}</b></div>
        <div class="tr-slip-kv"><span>To</span><b>${esc(to)}</b></div>
        <div class="tr-slip-kv"><span>Courier</span><b>${esc(clean(state.courier) || '—')}</b></div>
        <hr>
        ${lines.length ? lines.map((l) => `<div class="tr-slip-l"><span>${esc(l[0])}</span><b>${fmt(l[1])}</b></div>`).join('') : '<div class="dim small">Nothing added yet</div>'}
        <hr>
        <div class="tr-slip-tot"><b>Total pieces</b><b class="n">${fmt(total)}</b></div>
        ${missingSerial ? '<div class="tr-slip-warn">A biometric device still needs its serial number.</div>' : ''}
      </div></div>
      <div class="tr-slip-mini"><div><small>FASTag</small><b>${fmt(tags)}</b></div><div><small>Devices</small><b>${fmt(dev)}</b></div><div><small>Material</small><b>${fmt(mat)}</b></div></div>`;
  }
  function reviewHtml() {
    const rows = state.rows.filter(rowHasContent);
    const items = clean(String(state.itemName || ''));
    const stat = (k, v) => `<div class="tr-rv-stat"><small>${k}</small><b>${v}</b></div>`;
    const agents = rows.map((r) => {
      const meta = [digits(r.mobile) ? digits(r.mobile) : '', clean(r.address), digits(r.pincode)].filter(Boolean).join(' · ');
      const chips = isFastag() ? CLASS_LIST.filter((c) => num(r.q[c]) > 0).map((c) => `<span class="badge-vc ${c.toLowerCase()}">${c} × ${fmt(num(r.q[c]))}</span>`).join('') : '';
      return `<div class="tr-rv-agent"><div class="tr-rv-top"><b>${esc(clean(r.name || r.agentId) || 'Agent')}</b><span class="tr-rv-tot">${isFastag() ? fmt(rowTotal(r)) + ' tags' : ''}</span><button type="button" class="btn small" data-tr-goto="2">Edit</button></div>${meta ? `<small class="dim">${esc(meta)}</small>` : ''}${chips ? `<div class="tr-rv-qty">${chips}</div>` : ''}</div>`;
    }).join('');
    return `<section class="card tr-review"><div class="card-head"><h3>✅ Check your request</h3><div class="card-right"><button type="button" class="btn small" data-tr-goto="1">Edit details</button></div></div>
      <div class="card-body"><div class="tr-rv-sum">${stat('Requested by', esc(clean(state.employee.name) || '—'))}${stat('Agents', fmt(rows.length))}${isFastag() ? stat('Total tags', fmt(grandTotal())) : stat('Items', esc(items || '—'))}</div>
      ${agents || `<p class="dim">No agent added yet — ${onePage() ? 'fill at least one agent in the Agent request box' : 'go back and add at least one agent'}.</p>`}</div></section>`;
  }
  function goStep(n, scroll = true) {
    if (onePage()) { const pane = rootEl && rootEl.querySelector(`[data-tr-step="${Math.min(3, Math.max(1, n))}"]`); if (pane && pane.scrollIntoView) pane.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    state.step = Math.min(3, Math.max(1, n));
    renderForm();
    if (scroll) { try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* optional */ } }
  }
  /** Step gate: Next only moves on when this step's fields are valid (errors show in red). */
  function stepGate(from) {
    validateForm();
    const keep = {};
    Object.keys(state.errs || {}).forEach((k) => {
      const mine = from === 1 ? (k === 'employee' || k === 'item') : (k !== 'employee' && k !== 'item');
      if (mine) keep[k] = state.errs[k];
    });
    state.errs = keep;
    return Object.keys(keep).length === 0;
  }
  function renderForm() {
    const body = bodyEl();
    if (!body) return;
    const cfg = formCfg();
    const busy = state.busy === 'send';
    const one = onePage();
    const step = one ? 3 : Math.min(3, Math.max(1, Number(state.step) || 1));
    body.innerHTML = `<div class="tr-calm"><div class="tr-calm-main">
      ${wizHeadHtml(step)}
      ${draftBannerHtml(step)}
      <div class="tr-wiz s${step}${one ? ' tr-one' : ''}" data-tr-wiz>
        <div class="tr-wiz-pane" data-tr-step="1">
          ${employeeCardHtml()}
          <section class="card tr-items-card" id="tr-items-card"><div class="card-head"><h3>📦 What do you need?</h3><div class="card-right dim">Tick only what has to be dispatched</div></div>
            <div class="card-body"><div class="tr-form-extra">
              <div class="field tr-items-field">
                <div class="tr-item-chips" role="group" aria-label="Items">${ITEM_NAME_OPTIONS.map((name) => `<label class="tr-item-chip ${hasItem(name) ? 'on' : ''}"><input type="checkbox" data-tr-item="${esc(name)}" ${hasItem(name) ? 'checked' : ''}> ${ITEM_ICON[name]} ${esc(ITEM_LABEL[name])}</label>`).join('')}</div></div>
              ${!pickedItems().length ? `<p class="small tr-item-help${errOf('item', 'pick') ? ' tr-item-need' : ' dim'}">${errOf('item', 'pick') ? '⚠️ Tick at least one item first.' : 'Nothing is selected yet. Tick FASTag, Biometric Device or Material.'}</p>` : isFastag() ? `<p class="dim small tr-item-help">🏷️ FASTag is selected — enter the class-wise quantity for every agent${onlyFastag() ? '' : ` <b>and</b> the ${esc(itemLabel(pickedItems().filter((n) => n !== 'FASTag')))} details below. Both are required. If an agent needs only one of them, send a separate request`}.</p>` : ''}
              ${hasItem('Biomatric Device') ? bioUnitsHtml() : ''}
              ${hasItem('Matarial') ? matUnitsHtml() : ''}
            </div></div></section>
        </div>
        <div class="tr-wiz-pane" data-tr-step="2">
          ${stockBoardHtml()}
          <section class="card tr-agents-card"><div class="card-head"><h3>🧑‍🤝‍🧑 Agent request <span class="count" data-tr-agents>${fmt(state.rows.length)} agent${state.rows.length === 1 ? '' : 's'}</span></h3>
            <div class="card-right dim">Name · mobile · address · pincode · ${isFastag() ? 'class-wise FASTag qty' : 'item details'} · total <b data-tr-total>${fmt(isFastag() ? grandTotal() : 0)}</b> tags</div></div>
            <div class="card-body">
              <div class="tr-rows">${state.rows.map(agentCardHtml).join('')}</div>
              <div class="tr-add-row"><button type="button" class="btn tr-add-btn" data-tr-act="add">➕ Add new agent</button>
                <span class="dim small">Another agent needs tags? A new block will open.</span></div>
            </div></section>
        </div>
        <div class="tr-wiz-pane" data-tr-step="3">
          <div data-tr-review>${reviewHtml()}</div>
          <section class="card tr-ship-card"><div class="card-head"><h3>🚚 Delivery options</h3><div class="card-right dim">Optional</div></div>
            <div class="card-body"><div class="tr-form-extra">
              ${cfg.askCourier === false ? '' : `<label class="field"><span class="dim small">🚚 Courier (optional — printed on the label)</span>
                <select class="input" data-tr-field="courier" autocomplete="off"><option value="" ${state.courier ? '' : 'selected'}>🚚 Select courier…</option>${courierOptions().map((c) => `<option value="${esc(c)}" ${c.toLowerCase() === String(state.courier || '').toLowerCase() ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>`}
              ${cfg.askNote === false ? '' : `<label class="field tr-note-field"><span class="dim small">Note (optional — for the admin)</span>
                <input class="input" data-tr-field="note" value="${esc(state.note)}" placeholder="e.g. urgent — need dispatch tomorrow" maxlength="300"></label>`}
            </div></div></section>
          <p class="dim small tr-wiz-hint">🔎 On submit, the system checks each agent's <b>stock</b>, <b>last month</b> and <b>current month</b> issuance from the sheet and sends the request to the admin. Each agent's request is created separately — track it in the <b>🔎 Status</b> tab with the agent's mobile number.</p>
        </div>
      </div>
      ${dupWarningHtml()}
      <div class="tr-submit-bar tr-wiz-bar">
        ${step > 1 && !one ? '<button type="button" class="btn tr-wiz-back" data-tr-act="back">← Back</button>' : ''}
        <div class="tr-submit-sum"><b data-tr-total2>${fmt(isFastag() ? grandTotal() : 0)}</b> ${isFastag() ? 'tags' : 'FASTags'} · <b data-tr-filled>${fmt(filledCount())}</b> agent</div>
        ${step < 3
          ? `<button type="button" class="btn primary tr-wiz-next" data-tr-act="next">Next: ${step === 1 ? 'Add agents' : 'Review'} →</button>`
          : `<button type="button" class="btn" data-tr-act="clear">🧹 Clear</button>
        <button type="button" class="btn primary tr-send-btn" data-tr-act="send" ${busy ? 'disabled' : ''}>${busy ? '⏳ Sending…' : '📤 Submit request'}</button>`}
      </div></div>
      <aside class="tr-slip" data-tr-slip aria-label="Dispatch slip">${slipHtml()}</aside></div>`;
    if (!body.__trSlip) {   // 🧾 v3.125.802 — dispatch slip follows what is typed / picked (no re-render of the inputs)
      body.__trSlip = true;
      const upd = () => { clearTimeout(body.__trSlipT); body.__trSlipT = setTimeout(() => { const el = body.querySelector('[data-tr-slip]'); if (el) el.innerHTML = slipHtml(); }, 200); };
      body.addEventListener('input', upd); body.addEventListener('change', upd); body.addEventListener('click', upd);
    }
    rootEl.querySelectorAll('.tr-agent-card').forEach(bindAgentCard);
    bindStockBoard(rootEl);
    bindFormGlobal();
    updateStepper();
    body.querySelectorAll('[data-tr-onepage]').forEach((b) => { b.onclick = () => { try { localStorage.setItem('ff_tr_onepage', b.dataset.trOnepage); } catch { /* private */ } state.step = 1; renderForm(); }; });
    if (one && !body.__trRv) {   // review box follows what is typed (no re-render of the inputs)
      body.__trRv = true;
      const upd = () => { clearTimeout(body.__trRvT); body.__trRvT = setTimeout(() => { const rv = body.querySelector('[data-tr-review]'); if (rv && onePage()) rv.innerHTML = reviewHtml(); }, 350); };
      body.addEventListener('input', upd); body.addEventListener('change', upd); body.addEventListener('click', upd);
    }
  }
  /** Index aane par sirf meta + hints update (typing ke beech focus na toote). */
  function refreshFormMeta() {
    const active = document.activeElement;
    const typing = active && rootEl.contains && rootEl.contains(active) && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName || '');
    if (!typing) { renderForm(); return; }
    rootEl.querySelectorAll('.tr-agent-card').forEach((card) => {
      const row = state.rows.find((r) => r.id === card.dataset.trRow);
      if (!row) return;
      const meta = card.querySelector('.tr-row-meta');
      if (meta) meta.innerHTML = agentMetaHtml(row);
      updateHints(card, row);
    });
    // 📦 Index aa gaya → stock board ke numbers bhi bhar do (search box ka focus bana rehta hai).
    refreshStockBoard();
  }
  function updateHints(card, row) {
    syncIdField(card, row);
  }
  function updateTotals(card, row) {
    if (card && row) {
      const t = fmt(isFastag() ? rowTotal(row) : 0);
      card.querySelectorAll('[data-tr-agent-total],[data-tr-agent-total2]').forEach((el) => { el.textContent = t; });
      try {   // 📦 stock ki chetavani — agent with pehle se kitna hai, kitne din chalega
        const sw = card.querySelector('[data-tr-stockwarn]'), req = isFastag() ? rowTotal(row) : 0, rec = sw && req > 0 ? exactAgent(row) : null;
        if (sw) {
          if (!rec) { sw.hidden = true; sw.textContent = ''; } else {
            const day = Math.max(1, new Date().getDate()), avg = num(rec.cur) > 0 ? num(rec.cur) / day : num(rec.last) > 0 ? num(rec.last) / 30 : 0, stock = num(rec.stock);
            const d0 = avg > 0 ? stock / avg : null, d1 = avg > 0 ? (stock + req) / avg : null;
            let msg = '', tone = '';
            if (avg > 0 && d0 >= 20) { tone = '#b45309'; msg = `⚠️ ${esc(rec.name)} already has ${fmt(stock)} tags (~${fmt(Math.round(d0))} days). With ${fmt(req)} more it will be ~${fmt(Math.round(d1))} days — may be too much.`; }
            else if (avg > 0 && d1 > 45) { tone = '#b45309'; msg = `⚠️ Stock ${fmt(stock)} + ${fmt(req)} = ~${fmt(Math.round(d1))} days worth — is this much needed?`; }
            else if (stock === 0 && avg > 0) { tone = '#b91c1c'; msg = `🔴 ${esc(rec.name)} ka stock is 0 (~${fmt(Math.round(avg))} issued daily) — sending is right.`; }
            else if (avg > 0 && d0 < 5) { tone = '#b91c1c'; msg = `🟠 Stock is only ~${fmt(Math.round(d0 * 10) / 10, 1)} days worth — sending is right.`; }
            if (msg) { sw.innerHTML = msg; sw.style.cssText = `margin-top:6px;padding:6px 10px;border-radius:8px;background:#fffbeb;color:${tone};font-weight:700`; sw.hidden = false; } else { sw.hidden = true; sw.textContent = ''; }
          }
        }
      } catch { /* optional */ }
      const bcBox = card.querySelector(`[data-tr-bc-box="${row.id}"]`);
      if (bcBox) bcBox.innerHTML = barcodeRangeHtml(row);
    }
    const g = fmt(isFastag() ? grandTotal() : 0);
    rootEl.querySelectorAll('[data-tr-total],[data-tr-total2]').forEach((el) => { el.textContent = g; });
    rootEl.querySelectorAll('[data-tr-filled]').forEach((el) => { el.textContent = fmt(filledCount()); });
    updateStepper();
  }
  function updateStepper() { /* step header is re-rendered by renderForm / goStep */ }
  /** Field theek hone par uska error turant hatao (poora re-render nahi). */
  function clearErr(card, rowId, field) {
    if (!state.errs[rowId] || !state.errs[rowId][field]) return;
    delete state.errs[rowId][field];
    const sel = field === 'agent' ? '.tr-agent' : field === 'qty' ? '.tr-qty-list' : field === 'name' ? '[data-tr-emp="name"]' : `[data-tr-a="${field}"]`;
    const el = card ? card.querySelector(sel) : null;
    if (el && el.classList) el.classList.remove('tr-bad');
    if (card && rowId !== 'employee') {
      const list = card.querySelector('.tr-err-list');
      const left = Object.values(state.errs[rowId] || {}).filter(Boolean);
      if (list) { if (left.length) list.innerHTML = left.map((m) => `<li>⚠️ ${esc(m)}</li>`).join(''); else list.remove(); }
      if (!left.length && card.classList) card.classList.remove('tr-has-err');
    }
  }
  /** Agent chuna → row bharo + (isi device par) pichla contact auto-fill. */
  function idx_tl(ch, nameKey) {
    const idx = state.index;
    return idx ? idx.tls.get(`${String(ch).toLowerCase() === 'gv' ? 'gv' : 'ff'}|${nameKey}`) || null : null;
  }
  function applyPick(row, val) {
    const [, channel, , nameKey] = String(val).split(':');
    const idx = state.index;
    const rec = idx && idx.byKey.get(`${channel}|${nameKey}`);
    if (!rec) return false;
    row.agentId = rec.agentId || ''; row.name = rec.name; row.tl = rec.tlName; row.channel = rec.channel; row.tlFilter = ''; row.isTl = false;
    // 📇 Isi device ki address book se old contact — khaali fields me auto-fill, aur chip ke liye
    // row.suggest me bhi (server ka lookup async hai, usse pehle bhi old address dikhna chahiye).
    {
      const saved = agentBook()[`${rec.channel}|${norm(rec.name)}`];
      if (saved && (saved.mobile || saved.dispatchName || saved.address || saved.pincode)) {
        row.suggest = { mobile: clean(saved.mobile), dispatchName: clean(saved.dispatchName), address: clean(saved.address), pincode: clean(saved.pincode), source: 'Request', lastRequestAt: clean(saved.lastRequestAt) };
      } else row.suggest = null;
    }
    if (state.errs[row.id]) delete state.errs[row.id].agent;
    return true;
  }
  const agentKey = (row) => `${row.channel || ''}|${norm(row.name)}`;
  /** Agent pick hote hi: pichhle 7 din / active request ho to turant popup. */
  async function checkRepeatOnPick(row) {
    const rec = exactAgent(row); if (!rec || rec.isTl) return;
    state.dupAcked = state.dupAcked || {};
    const key = agentKey(row);
    if (state.dupAcked[key] || state.dup.force) return;
    try {
      const emp = { name: clean((state.employee || {}).name) };
      const chk = await publicApi('/api/public/tag-request/check', 'POST', { employee: emp, agents: [{ agentId: rec.agentId || '', agentName: rec.name, mobile: clean(row.mobile), channel: rec.channel || 'ff', rows: [{ cls: 'VC4', approved: 1 }] }] }).catch(() => null);
      const list = (chk && chk.duplicates) || [];
      if (!list.length || state.dupAcked[key] || !state.rows.includes(row)) return;
      state.dup = { list, force: false, busy: false, ok: false, reason: '', early: true, key };
      renderForm();
    } catch { /* optional */ }
  }
  /** Pehle se saved address mila — popup me dikhao, "Haan, bhar do" par hi form me fill. */
  function confirmContactModal(row, sg, rec) {
    if (!sg || document.getElementById('tr-ca-modal')) return;
    const ov = document.createElement('div');
    ov.id = 'tr-ca-modal';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:14px';
    const line = (k, v) => `<div style="display:grid;grid-template-columns:96px 1fr;gap:8px;padding:5px 0;border-bottom:1px solid rgba(128,128,128,.2)"><span class="dim small">${k}</span><b style="word-break:break-word">${esc(v || '—')}</b></div>`;
    ov.innerHTML = `<div role="dialog" aria-modal="true" style="background:var(--card,#fff);color:inherit;border-radius:14px;padding:16px;max-width:460px;width:100%;max-height:88vh;overflow:auto">
      <h3 style="margin:0 0 4px">📍 The address is already saved</h3>
      <p class="dim small" style="margin:0 0 8px">Check the details — confirm if correct; only then will the form be filled.</p>
      ${line('Name', (rec && rec.name) || row.name)}${line('Mobile', sg.mobile)}${line('Pincode', sg.pincode)}${line('Address', sg.address)}
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px;flex-wrap:wrap">
        <button type="button" class="btn" data-ca="no">No, I will fill it myself</button>
        <button type="button" class="btn primary" data-ca="yes">✅ Yes, it is correct — fill it</button></div></div>`;
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    ov.addEventListener('click', (e) => {
      if (e.target === ov) return close();
      const b = e.target.closest ? e.target.closest('[data-ca]') : null;
      if (!b) return;
      close();
      if (b.dataset.ca !== 'yes' || !state.rows.includes(row)) return;
      if (!clean(row.mobile) && clean(sg.mobile)) row.mobile = String(sg.mobile);
      if (!clean(row.dispatchName) && clean(sg.dispatchName)) row.dispatchName = String(sg.dispatchName);
      if (!clean(row.address) && clean(sg.address)) row.address = String(sg.address);
      if (!clean(row.pincode) && clean(sg.pincode)) row.pincode = String(sg.pincode);
      row.fromBook = true; row.contactManual = true; row.addressSource = 'Address';
      ['mobile', 'address', 'pincode'].forEach((f) => { if (state.errs[row.id]) delete state.errs[row.id][f]; });
      const card = rootEl && rootEl.querySelector ? rootEl.querySelector('[data-tr-row="' + row.id + '"]') : null;
      if (card) {
        const wrap = document.createElement('div'); wrap.innerHTML = agentCardHtml(row, state.rows.indexOf(row));
        const fresh = wrap.firstElementChild;
        if (fresh) { card.replaceWith(fresh); bindAgentCard(fresh); updateTotals(fresh, row); }
      }
      U.toast('📍 Address bhar diya', 'ok');
    });
    document.body.appendChild(ov);
  }
  /** 📍 v3.125.350 — multiple address options (naam / ID / mobile se): radio list, ⭐ default pehle se selected. */
  function chooseContactModal(row, options, rec) {
    if (!options || !options.length || document.getElementById('tr-ca-modal')) return;
    const ov = document.createElement('div');
    ov.id = 'tr-ca-modal';
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:9999;display:flex;align-items:center;justify-content:center;padding:14px';
    const when = (iso) => { try { return iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : ''; } catch { return ''; } };
    const MCOL = { ID: '#16a34a', Mobile: '#2563eb', Naam: '#d97706' };
    const defIdx = Math.max(0, options.findIndex((o) => o.isDefault));
    const cards = options.map((o, i) => `<label class="tr-ca-opt" data-i="${i}" style="display:block;cursor:pointer;border:2px solid ${i === defIdx ? '#2563eb' : 'rgba(128,128,128,.28)'};border-radius:12px;padding:10px 12px;margin:0 0 8px;background:${i === defIdx ? 'rgba(37,99,235,.07)' : 'transparent'}">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <input type="radio" name="tr-ca-pick" value="${i}" ${i === defIdx ? 'checked' : ''}>
          <b>${esc(o.name || (rec && rec.name) || row.name || '')}</b>${o.agentId ? `<span class="dim small">#${esc(o.agentId)}</span>` : ''}
          ${o.tl ? `<span class="dim small">· TL ${esc(o.tl)}</span>` : ''}
          <span style="font-size:10.5px;font-weight:800;color:#fff;background:${MCOL[o.match] || '#64748b'};border-radius:999px;padding:1px 8px">${esc(o.match === 'Naam' ? 'Naam match' : o.match === 'Mobile' ? 'Mobile match' : 'ID match')}</span>
          ${o.isDefault ? '<span style="font-size:10.5px;font-weight:800;color:#92400e;background:#fef3c7;border:1px solid #fcd34d;border-radius:999px;padding:1px 8px">⭐ Default — auto-filled</span>' : ''}
        </div>
        <div style="margin:6px 0 0 24px;font-size:13px;line-height:1.45;word-break:break-word">
          ${o.mobile ? `<div>📱 <b>${esc(o.mobile)}</b></div>` : '<div class="dim small">📱 mobile not found</div>'}
          ${o.address ? `<div>🏠 ${esc(o.address)}</div>` : ''}${o.pincode ? `<div>📮 <b>${esc(o.pincode)}</b></div>` : ''}
          <div class="dim small">${esc(o.source || '')}${o.at ? ' · ' + esc(when(o.at)) : ''}</div>
        </div></label>`).join('');
    ov.innerHTML = `<div role="dialog" aria-modal="true" style="background:var(--card,#fff);color:inherit;border-radius:16px;padding:16px;max-width:560px;width:100%;max-height:90vh;overflow:auto;box-shadow:0 24px 60px rgba(0,0,0,.35)">
      <h3 style="margin:0 0 2px">📍 ${options.length > 1 ? `${options.length} addresses found — which one should be filled?` : 'Address found — is it correct?'}</h3>
      <p class="dim small" style="margin:0 0 10px">Searched in the Google sheet (Agents Address) + past requests by name / ID / mobile. ${options.length > 1 ? 'Same name but different address or mobile — choose the right one.' : ''} The ⭐ one is preselected.</p>
      <div data-ca-list>${cards}</div>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px;flex-wrap:wrap">
        <button type="button" class="btn" data-ca="no">No, I will fill it myself</button>
        <button type="button" class="btn primary" data-ca="yes">✅ Select this and fill</button></div></div>`;
    const close = () => { ov.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'Enter') ov.querySelector('[data-ca="yes"]').click(); };
    document.addEventListener('keydown', onKey);
    const paint = () => ov.querySelectorAll('.tr-ca-opt').forEach((l) => { const on = l.querySelector('input').checked; l.style.borderColor = on ? '#2563eb' : 'rgba(128,128,128,.28)'; l.style.background = on ? 'rgba(37,99,235,.07)' : 'transparent'; });
    ov.addEventListener('change', paint);
    ov.addEventListener('click', (e) => {
      if (e.target === ov) return close();
      const b = e.target.closest ? e.target.closest('[data-ca]') : null;
      if (!b) return;
      const pickEl = ov.querySelector('input[name="tr-ca-pick"]:checked');
      const o = options[pickEl ? Number(pickEl.value) : defIdx];
      close();
      if (b.dataset.ca !== 'yes' || !o || !state.rows.includes(row)) return;
      if (clean(o.mobile)) row.mobile = String(o.mobile);
      if (clean(o.address)) row.address = String(o.address);
      if (clean(o.pincode)) row.pincode = String(o.pincode);
      if (clean(o.dispatchName) && !clean(row.dispatchName)) row.dispatchName = String(o.dispatchName);
      row.fromBook = true; row.contactManual = true; row.addressSource = 'Address';
      ['mobile', 'address', 'pincode'].forEach((f) => { if (state.errs[row.id]) delete state.errs[row.id][f]; });
      const card = rootEl && rootEl.querySelector ? rootEl.querySelector('[data-tr-row="' + row.id + '"]') : null;
      if (card) {
        const wrap = document.createElement('div'); wrap.innerHTML = agentCardHtml(row, state.rows.indexOf(row));
        const fresh = wrap.firstElementChild;
        if (fresh) { card.replaceWith(fresh); bindAgentCard(fresh); updateTotals(fresh, row); }
      }
      U.toast('📍 Address bhar diya', 'ok');
    });
    document.body.appendChild(ov);
    const dflt = ov.querySelector('[data-ca="yes"]'); if (dflt && dflt.focus) dflt.focus();
  }
  async function suggestHistoricalContact(row) {
     checkRepeatOnPick(row);
     const rec = exactAgent(row); if (!rec) return;
     try {
       const qs = new URLSearchParams({ agentId: noMaster(rec.rawId || rec.agentId || ''), agentName: rec.name || '', channel: rec.channel || 'ff', all: '1' });
       const path = isPublic() ? '/api/public/tag-request/contact?' + qs.toString() : '/api/tag-request/contact?' + qs.toString();
       const out = isPublic() ? await publicApi(path) : await FF.auth.api(path);
       const contact = out && out.contact;
       const options = Array.isArray(out && out.options) ? out.options : [];
       if (!contact && !options.length) return;
       if (!contact) { if (!row.contactManual && options.length && !clean(row.address)) chooseContactModal(row, options, rec); return; }
       // 📇 Purana address chip me hamesha dikhao — employee ne pehle kuch type kiya ho tab bhi, taaki
       // old address dekh kar ek click me bhar sake. Auto-fill sirf khaali fields me (chup-chaap overwrite nahi).
       row.suggest = {
         mobile: clean(contact.mobile),
         dispatchName: clean(contact.dispatchName),
         address: clean(contact.address),
         pincode: clean(contact.pincode),
         source: contact.source || 'Address',
         lastRequestAt: clean(contact.lastRequestAt)
       };
       refreshContactSuggest(row);
       // 📍 Seedha fill nahi — address/mobile mila to confirm popup (naam · mobile · pincode · address), confirm par hi fill.
       const sg = row.suggest;
       const needs = (!clean(row.address) && sg.address) || (!clean(row.mobile) && sg.mobile) || (!clean(row.pincode) && sg.pincode);
       if (!row.contactManual && (needs || options.length > 1) && options.length) chooseContactModal(row, options, rec);
       else if (!row.contactManual && needs && (sg.address || sg.pincode)) confirmContactModal(row, sg, rec);
     } catch { /* optional suggestion */ }
   }
  /** Ek agent-card ki bindings (search dropdown + contact + qty). Partial re-render par sirf naya card
   *  bind hota hai — purane cards ke listeners duplicate nahi hote. */
  function bindAgentCard(card) {
    const row = state.rows.find((r) => r.id === card.dataset.trRow);
    if (!row) return;
    const rerenderCard = (focusSel) => {
      const wrap = document.createElement('div');
      wrap.innerHTML = agentCardHtml(row, state.rows.indexOf(row));
      const fresh = wrap.firstElementChild;
      if (!fresh || !card.replaceWith) { renderForm(); return; }
      card.replaceWith(fresh);
      bindAgentCard(fresh);
      const next = focusSel ? fresh.querySelector(focusSel) : null;
      if (next && next.focus) { next.focus(); if (next.setSelectionRange && typeof next.value === 'string') { try { next.setSelectionRange(next.value.length, next.value.length); } catch { /* number inputs */ } } }
      updateTotals(fresh, row);
    };
    // ---- agent search + dropdown --------------------------------------------------------------
    const inp = card.querySelector('.tr-agent');
    const box = card.querySelector('[data-tr-suggest]');
    if (inp && box) {
      let hot = 0, searchTimer;
      const close = () => { clearTimeout(searchTimer); box.hidden = true; };
      const markHot = () => { box.querySelectorAll('.tr-suggest-item').forEach((el, i) => el.classList.toggle('hot', i === hot)); };
      const pick = (val) => {
        if (val.startsWith('tl:') || val.startsWith('tlmap:')) {
          const wantMap = val.startsWith('tlmap:');
          const [ch, nameKey] = val.slice(wantMap ? 6 : 3).split('|');
          const g = idx_tl(ch, nameKey);
          close();
          if (!g) { U.toast('TL data not found', 'warn'); return; }
          row.isTl = true; row.tlFilter = ''; row.agentId = ''; row.name = g.name; row.tl = g.name; row.channel = g.channel;
          // Agent/TL change means contact belongs to the previous selection — clear it immediately.
          row.mobile = ''; row.dispatchName = ''; row.address = ''; row.pincode = ''; row.mapName = ''; row.mapId = ''; row.mapText = null;
          row.fromBook = false; row.contactManual = false; row.addressSource = '';
          if (state.errs[row.id]) delete state.errs[row.id].agent;
          rerenderCard(wantMap ? '[data-tr-map]' : '[data-tr-a="dispatchName"]');
          U.toast(`👥 TL ${g.name} full data is below — enter a dispatch name or choose one of its agents`, 'info');
          return;
        }
        close();
        if (applyPick(row, val)) { rerenderCard(row.fromBook || digits(row.mobile) ? '.tr-qty' : '[data-tr-a="mobile"]'); suggestHistoricalContact(row); }
      };
      const show = () => {
        box.innerHTML = suggestHtml(suggestItems(inp.value, row));
        box.hidden = false;
        hot = 0;
        box.querySelectorAll('[data-tr-pick]').forEach((b, i) => {
          b.addEventListener('mousedown', (e) => { e.preventDefault(); pick(b.dataset.trPick); });
          b.addEventListener('mouseenter', () => { hot = i; markHot(); });
        });
      };
      inp.addEventListener('input', () => {
        // Live typing — naam raw rakho; pura number likha to ID maan lo (exact match se resolve hoga).
        row.name = inp.value.trim();
        // Naya text = nayi search: purane selected agent ka channel/TL filter stock lookup me atka na rahe.
        row.channel = ''; row.tl = '';
        if (row.isTl) { row.isTl = false; const slot = card.querySelector('.tr-tl-slot'); if (slot) slot.innerHTML = ''; }
        const d = digits(inp.value);
        row.agentId = d.length >= 3 && !/[a-z]/i.test(inp.value) ? d : '';
        // 🔄 Agent naam/ID badalte hi pichhle agent ki contact details turant hatao.
        // Isse galat mobile/address naye agent ke saath submit nahi hota. Naye agent ko select
        // karte hi applyPick() us agent ka saved contact dobara auto-fill kar sakta hai.
        row.mobile = ''; row.dispatchName = ''; row.address = ''; row.pincode = '';
        row.fromBook = false; row.contactManual = false; row.addressSource = '';
        ['mobile', 'dispatchName', 'pincode'].forEach((key) => {
          const el = card.querySelector('[data-tr-a="' + key + '"]');
          if (el) el.value = '';
        });
        const addressEl = card.querySelector('[data-tr-a="address"]');
        if (addressEl) addressEl.value = '';
        // Naya/ adhura naam = purane agent ka address suggestion ab maayne ka nahi.
        if (row.suggest) { row.suggest = null; const cs = card.querySelector('[data-tr-suggest-slot]'); if (cs) cs.innerHTML = ''; }
        clearErr(card, row.id, 'agent');
        clearTimeout(searchTimer);
        box.hidden = true;
        searchTimer = setTimeout(() => {
          if (rootEl && !card.isConnected) return;
          const meta = card.querySelector('.tr-row-meta');
          if (meta) meta.innerHTML = agentMetaHtml(row);
          updateHints(card, row);
          if (document.activeElement === inp) show();
        }, 140);
      });
      inp.addEventListener('focus', show);
      inp.addEventListener('blur', () => setTimeout(close, 150));
      inp.addEventListener('keydown', (e) => {
        if (box.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { show(); e.preventDefault(); return; }
        if (box.hidden) return;
        const els = box.querySelectorAll('.tr-suggest-item');
        if (e.key === 'ArrowDown') { hot = Math.min(hot + 1, els.length - 1); markHot(); e.preventDefault(); }
        else if (e.key === 'ArrowUp') { hot = Math.max(hot - 1, 0); markHot(); e.preventDefault(); }
        else if (e.key === 'Enter') { const el = els[hot]; if (el) { e.preventDefault(); pick(el.dataset.trPick); } }
        else if (e.key === 'Escape') close();
      });
    }
    // "Is this the agent?" chip + TL filter clear (meta line dobara banti hai — delegation)
    card.addEventListener('click', (e) => {
      // 📇 Purana address chip — ek click me old mobile · address · pincode bhar do.
      const fillOld = e.target.closest ? e.target.closest('[data-tr-fill-old]') : null;
      if (fillOld) {
        const s = row.suggest || {};
        if (!clean(row.mobile) && clean(s.mobile)) row.mobile = String(s.mobile);
        if (!clean(row.dispatchName) && clean(s.dispatchName)) row.dispatchName = String(s.dispatchName);
        if (!clean(row.address) && clean(s.address)) row.address = String(s.address);
        if (!clean(row.pincode) && clean(s.pincode)) row.pincode = String(s.pincode);
        row.fromBook = true; row.contactManual = true; row.addressSource = s.source === 'Address' ? 'Address' : 'Request';
        ['mobile', 'address', 'pincode'].forEach((f) => { if (state.errs[row.id]) delete state.errs[row.id][f]; });
        rerenderCard('[data-tr-a="address"]');
        U.toast('📇 Old address was filled in — please check it once before submitting', 'ok');
        return;
      }
      const guess = e.target.closest ? e.target.closest('[data-tr-guess]') : null;
      if (guess) { if (applyPick(row, guess.dataset.trGuess)) rerenderCard(digits(row.mobile) ? '.tr-qty' : '[data-tr-a="mobile"]'); return; }
      const tla = e.target.closest ? e.target.closest('[data-tr-tlagent]') : null;
      if (tla) { if (applyPick(row, tla.dataset.trTlagent)) rerenderCard(digits(row.mobile) ? '.tr-qty' : '[data-tr-a="mobile"]'); return; }
      const clr = e.target.closest ? e.target.closest('.tr-filter-clear') : null;
      if (clr) { row.tlFilter = ''; rerenderCard('.tr-agent'); }
    });
    // ---- 🔗 FASTag mapping box (TL rows) — ID ya naam likho → dropdown → chuno ------------------------
    const mapInp = card.querySelector('[data-tr-map]'), mapBox = card.querySelector('[data-tr-map-suggest]');
    if (mapInp && mapBox) {
      const mapClose = () => { mapBox.hidden = true; };
      const mapShow = () => {
        // sirf isi TL agents (TL ki apni row bhi) — khaali box par click karte hi poori list
        const trec = exactAgent(row);
        const all = trec && trec.isTl ? tlAgents(trec) : [];
        const q = norm(mapInp.value), dq = digits(mapInp.value);
        const hits = all.filter((a) => !q || norm(a.name).includes(q) || (dq && digits(a.agentId).includes(dq))).slice(0, 80);
        mapBox.innerHTML = hits.length ? hits.map((a, k) => `<button type="button" class="tr-suggest-item" data-tr-mappick="${k}"><span class="tr-suggest-name">${a.isSelf ? '👤 ' : ''}${esc(a.name)}${a.agentId ? ` <small class="dim">#${esc(a.agentId)}</small>` : ''}</span><small class="dim">${a.isSelf ? 'TL ki apni ID · ' : ''}TL ${esc(a.tlName || trec.name)} · ${a.channel === 'gv' ? '🟩 GV' : '🟦 FF'}</small></button>`).join('') : `<div class="tr-suggest-empty">${all.length ? 'Is TL ke agents me match nahi — jo likha hai wahi sheet me jayega' : 'Is TL ke agents not found — naam / ID khud likh sakte ho'}</div>`;
        mapBox.hidden = false;
        mapBox.querySelectorAll('[data-tr-mappick]').forEach((b) => b.addEventListener('mousedown', (e) => {
          e.preventDefault();
          const rec = hits[Number(b.dataset.trMappick)];
          if (!rec) return;
          row.mapName = rec.name; row.mapId = rec.agentId || ''; row.mapText = `${rec.name}${rec.agentId ? ` · #${rec.agentId}` : ''}`;
          mapInp.value = row.mapText; mapClose();
        }));
      };
      mapInp.addEventListener('input', () => {
        const v = mapInp.value.trim(); row.mapText = mapInp.value; clearErr(card, row.id, 'mapName');
        const d = digits(v);
        if (d.length >= 3 && !/[a-z]/i.test(v)) { row.mapId = d; row.mapName = ''; } else { row.mapName = v; row.mapId = ''; }
        mapShow();
      });
      mapInp.addEventListener('focus', () => { mapInp.select && mapInp.select(); mapShow(); });
      mapInp.addEventListener('click', () => { if (mapBox.hidden) mapShow(); });
      mapInp.addEventListener('blur', () => setTimeout(mapClose, 150));
    }
    // ---- agent contact (mobile · address · pincode) — typing par re-render nahi -------------------
    card.addEventListener('input', (e) => {   // 🆔 Agent ID box (slot baad me badal sakta hai → delegated)
      const el = e.target;
      if (!el || !el.matches || !el.matches('[data-tr-idin]')) return;
      const c = cleanIdIn(el.value);
      if (c !== el.value) el.value = c;
      row.idIn = c;
      if (c.length >= 3) { el.classList.remove('tr-bad'); if (state.errs[row.id]) delete state.errs[row.id].idIn; }
      saveDraftSoon();
    });
    card.querySelectorAll('[data-tr-a]').forEach((el) => el.addEventListener('input', () => {
      const key = el.dataset.trA;
      let v = el.value;
      if (key === 'mobile') { const c = v.replace(/[^\d+\s-]/g, ''); if (c !== v) el.value = c; v = c.replace(/[\s-]/g, ''); }
      if (key === 'pincode') {
        const c = v.replace(/\D/g, '').slice(0, 6);
        if (c !== v) el.value = c;
        v = c;
        const pinBadge = card.querySelector(`[data-tr-pin-geo="${row.id}"]`);
        if (v.length === 6) {
          fetch(`/api/public/pincode?pin=${encodeURIComponent(v)}`).then((r) => r.json()).then((res) => {
            if (res && res.ok && res.district && res.state) {
              row.pinGeo = `${res.district}, ${res.state}`;
              if (pinBadge) {
                pinBadge.innerHTML = `📍 <b>${esc(res.district)}</b>, ${esc(res.state)} <button type="button" class="tr-pin-append" title="Add city and state to address">+ Add to address</button>`;
                pinBadge.hidden = false;
              }
            } else if (pinBadge) {
              pinBadge.hidden = true;
              row.pinGeo = '';
            }
          }).catch(() => {});
        } else if (pinBadge) {
          pinBadge.hidden = true;
          row.pinGeo = '';
        }
      }
      if (key === 'firstBarcode' || key === 'lastBarcode') {
        const c = v.replace(/[^\d-]/g, ''); if (c !== v) el.value = c; v = c;
        row[key] = v;
        const box = card.querySelector(`[data-tr-bc-box="${row.id}"]`);
        if (box) box.innerHTML = barcodeRangeHtml(row);
      }
      row[key] = v;
       if (key === 'mobile' || key === 'address' || key === 'pincode') { row.contactManual = true; row.fromBook = false; row.addressSource = ''; }
      const ok = key === 'mobile' ? digits(v).length >= 10 : key === 'pincode' ? /^\d{6}$/.test(v) : key === 'dispatchName' ? clean(v).length >= 2 : clean(v).length >= 8;
      if (ok) clearErr(card, row.id, key);
      updateTotals(null, null);
    }));
    // Quick add shortcuts and pincode append handler
    card.addEventListener('click', (e) => {
      const pinBtn = e.target.closest('.tr-pin-append');
      if (pinBtn && row.pinGeo) {
        const addrEl = card.querySelector('[data-tr-a="address"]');
        if (addrEl) {
          const cur = addrEl.value.trim();
          if (!cur.toLowerCase().includes(row.pinGeo.toLowerCase())) {
            addrEl.value = cur ? `${cur}, ${row.pinGeo}` : row.pinGeo;
            row.address = addrEl.value;
            clearErr(card, row.id, 'address');
            U.toast(`Added ${row.pinGeo} to address`, 'ok');
          }
        }
      }
    });
    card.querySelectorAll('.tr-qadd').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const wrap = b.closest('.tr-qty-quick');
      const cls = wrap ? wrap.dataset.trCls : null;
      if (!cls) return;
      const qinp = card.querySelector(`.tr-qty[data-tr-cls="${cls}"]`);
      if (qinp) {
        const add = Number(b.dataset.q) || 0;
        const cur = Number(qinp.value) || 0;
        const next = String(Math.min(99999, cur + add));
        qinp.value = next;
        row.q[cls] = next;
        if (rowTotal(row) > 0) clearErr(card, row.id, 'qty');
        updateTotals(card, row);
      }
    }));
    card.querySelectorAll('.tr-qall').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const add = Number(b.dataset.q) || 0;
      CLASS_LIST.forEach((cls) => {
        const qinp = card.querySelector(`.tr-qty[data-tr-cls="${cls}"]`);
        if (qinp) {
          const cur = Number(qinp.value) || 0;
          const next = String(Math.min(99999, cur + add));
          qinp.value = next;
          row.q[cls] = next;
        }
      });
      if (rowTotal(row) > 0) clearErr(card, row.id, 'qty');
      updateTotals(card, row);
    }));
    card.querySelectorAll('.tr-qstep').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const inp = b.parentElement && b.parentElement.querySelector('.tr-qty');
      if (!inp) return;
      const cls = inp.dataset.trCls;
      const next = String(Math.max(0, Math.min(99999, (Number(inp.value) || 0) + (Number(b.dataset.d) || 0))));
      inp.value = next === '0' ? '' : next;
      row.q[cls] = inp.value;
      if (rowTotal(row) > 0) clearErr(card, row.id, 'qty');
      updateTotals(card, row);
    }));
    card.querySelectorAll('.tr-qsug').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      const rec = exactAgent(row);
      if (!rec) { U.toast('Pick an agent from the list first', 'warn'); return; }
      let sum = 0;
      CLASS_LIST.forEach((cls) => {
        const qinp = card.querySelector(`.tr-qty[data-tr-cls="${cls}"]`);
        const n = Math.max(0, Math.round(num(classData(rec, cls).sugNet)));
        sum += n;
        if (qinp) { qinp.value = n ? String(n) : ''; }
        row.q[cls] = n ? String(n) : '';
      });
      if (sum > 0) clearErr(card, row.id, 'qty');
      updateTotals(card, row);
      U.toast(sum > 0 ? `🎯 Suggested quantity applied — ${fmt(sum)} tags` : 'No suggestion — this agent already has enough stock', sum > 0 ? 'ok' : 'info');
    }));
    card.querySelectorAll('.tr-qclear').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      CLASS_LIST.forEach((cls) => {
        const qinp = card.querySelector(`.tr-qty[data-tr-cls="${cls}"]`);
        if (qinp) qinp.value = '';
        row.q[cls] = '';
      });
      updateTotals(card, row);
    }));
    // ---- class qty inputs (typing par re-render nahi — fast + focus safe) ------------------------
    card.querySelectorAll('.tr-qty').forEach((qinp) => {
      qinp.addEventListener('input', () => {
        const c = qinp.value.replace(/[^\d]/g, '').slice(0, 5);
        if (c !== qinp.value) qinp.value = c;
        row.q[qinp.dataset.trCls] = c;
        if (rowTotal(row) > 0) clearErr(card, row.id, 'qty');
        updateTotals(card, row);
      });
      // Enter = agli class par (mobile keyboard par "next" jaisa)
      qinp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const all = [...card.querySelectorAll('.tr-qty')];
        const next = all[all.indexOf(qinp) + 1];
        if (next) next.focus();
      });
    });
    card.querySelectorAll('[data-tr-del]').forEach((b) => b.addEventListener('click', () => {
      const idx = state.rows.findIndex((r) => r.id === row.id);
      const savedErr = state.errs[row.id];
      state.rows = state.rows.filter((r) => r.id !== row.id);
      delete state.errs[row.id];
      if (!state.rows.length) state.rows = [newRow()];
      if (rowHasContent(row)) {
        U.toast('Agent removed from the form', 'info', { action: { label: 'Undo', run: () => {
          if (state.rows.length === 1 && !rowHasContent(state.rows[0])) state.rows = [];
          state.rows.splice(Math.min(Math.max(idx, 0), state.rows.length), 0, row);
          if (savedErr) state.errs[row.id] = savedErr;
          renderForm();
        } } });
      }
      renderForm();
    }));
  }
  /** Global form actions — employee, note, add/clear/send, duplicate card. */
  function bindFormGlobal() {
    const root = rootEl;
    const courier = root.querySelector('[data-tr-field="courier"]');
    if (courier) {
      courier.addEventListener('change', () => { state.courier = clean(courier.value); saveCourier(); });
    }
    root.querySelectorAll('[data-tr-item]').forEach((cb) => cb.addEventListener('change', () => {
      const picked = [...root.querySelectorAll('[data-tr-item]')].filter((x) => x.checked).map((x) => x.dataset.trItem);
      state.itemName = picked.length ? normalizeItemName(picked) : ''; if (state.errs.item) delete state.errs.item.pick;
      saveDraftSoon(); renderForm();
    }));
    bindUnits(root);
    ['serialNumber', 'deviceName', 'materialDescription', 'bioQty', 'matQty'].forEach((key) => {
      const input = root.querySelector(`[data-tr-field="${key}"]`);
      if (input) input.addEventListener('input', () => { if (key === 'bioQty' || key === 'matQty') input.value = input.value.replace(/\D/g, ''); state[key] = input.value; if (clean(input.value).length >= (key.endsWith('Qty') ? 1 : 2) && state.errs.item && state.errs.item[key]) { delete state.errs.item[key]; input.classList.remove('tr-bad'); } });
    });
    const note = root.querySelector('[data-tr-field="note"]');
    if (note) note.addEventListener('input', () => { state.note = note.value; });
    root.querySelectorAll('[data-tr-emp]').forEach((inp) => inp.addEventListener('input', () => {
      const key = inp.dataset.trEmp;
      state.employee[key] = inp.value;
      if (key === 'name') {
        refreshHero();
        try { if (clean(inp.value).length >= 2) window.dispatchEvent(new CustomEvent('ff-employee-name', { detail: { name: clean(inp.value) } })); } catch { /* optional */ }
        const card = root.querySelector('#tr-employee-card');
        if (card && card.classList) card.classList.toggle('tr-employee-todo', clean(inp.value).length < 2);
        if (clean(inp.value).length >= 2 && errOf('employee', 'name')) {
          delete state.errs.employee.name;
          if (inp.classList) inp.classList.remove('tr-bad');
          const line = card && card.querySelector('.tr-err-line');
          if (line) line.remove();
        }
      }
      saveEmployee();
    }));
    const act = (name, fn) => { const b = root.querySelector(`[data-tr-act="${name}"]`); if (b) b.addEventListener('click', fn); };
    act('add', () => {
      if (state.rows.length >= 40) { U.toast('Maximum 40 agents at a time — send the rest in the next request', 'warn'); return; }
      state.rows.push(newRow());
      renderForm();
      const cards = rootEl.querySelectorAll('.tr-agent-card');
      const last = cards[cards.length - 1];
      if (last) {
        if (last.scrollIntoView) last.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const inp = last.querySelector('.tr-agent');
        if (inp && inp.focus) inp.focus();
      }
    });
    act('clear', () => {
      if (filledCount() && !window.confirm('Clear the entire form? (the employee name will be kept)')) return;
      clearDraft(); state.draftAt = 0; state.courier = ''; state.step = 1; state.itemName = ''; state.rows = [newRow()]; state.note = ''; state.errs = {}; state.serialNumber = ''; state.deviceName = ''; state.materialDescription = ''; state.bioQty = ''; state.matQty = ''; state.bioUnits = [{ device: '', serial: '' }]; state.matUnits = [{ item: '', qty: '1' }]; state.submitKey = ''; state.dup = { list: [], force: false, busy: false };
      renderForm();
    });
    act('send', () => submit());
    act('next', () => {
      const from = Math.min(3, Math.max(1, Number(state.step) || 1));
      if (!stepGate(from)) {
        renderForm();
        U.toast(from === 1 ? '⚠️ Please complete the details marked in red' : '⚠️ Some agent details are incomplete — check the red boxes', 'err');
        const bad = rootEl.querySelector('.tr-bad, .tr-has-err');
        if (bad && bad.scrollIntoView) bad.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      goStep(from + 1);
    });
    act('back', () => goStep((Number(state.step) || 1) - 1));
    act('draft-keep', () => { state.draftAt = 0; renderForm(); });
    act('draft-fresh', () => {
      clearDraft(); state.draftAt = 0; state.courier = ''; state.step = 1; state.itemName = ''; state.rows = [newRow()]; state.note = ''; state.errs = {};
      state.serialNumber = ''; state.deviceName = ''; state.materialDescription = ''; state.bioQty = ''; state.matQty = ''; state.bioUnits = [{ device: '', serial: '' }]; state.matUnits = [{ item: '', qty: '1' }]; state.submitKey = '';
      renderForm(); U.toast('Started a fresh form', 'ok');
    });
    root.querySelectorAll('[data-tr-goto]').forEach((b) => b.addEventListener('click', () => { const n = Number(b.dataset.trGoto); if (n && n <= 3) goStep(n); }));
    act('dup-force', () => {
      if (!state.dup.ok || !state.dup.reason) { U.toast('Tick the checkbox and select a reason first', 'warn'); return; }
      const why = dupWhy(state.dup.reason);
      const tag = `🔁 Repeat confirmed: ${why}`;
      if (!String(state.note || '').includes('🔁 Repeat confirmed:')) state.note = clean(`${state.note || ''} ${tag}`.trim());
      state.dup.force = true; state.dup.list = []; state.dup.items = []; submit();
    });
    const dupOk = root.querySelector('[data-tr-dup-ok]');
    const dupReason = root.querySelector('[data-tr-dup-reason]');
    const syncDupBtn = () => { const b = root.querySelector('[data-tr-act="dup-force"],[data-tr-act="dup-ack"]'); if (b) b.disabled = !(state.dup.ok && state.dup.reason); };
    if (dupOk) dupOk.addEventListener('change', () => { state.dup.ok = !!dupOk.checked; syncDupBtn(); });
    if (dupReason) dupReason.addEventListener('change', () => { state.dup.reason = dupReason.value; syncDupBtn(); });
    act('dup-ack', () => {
      if (!state.dup.ok || !state.dup.reason) { U.toast('Tick the checkbox and select a reason first', 'warn'); return; }
      const why = dupWhy(state.dup.reason);
      state.dupAcked = state.dupAcked || {}; state.dupAcked[state.dup.key] = why;
      if (!String(state.note || '').includes('🔁 Repeat confirmed:')) state.note = clean(`${state.note || ''} 🔁 Repeat confirmed: ${why}`.trim());
      state.dup = { list: [], force: false, busy: false, ok: false, reason: '' };
      renderForm();
    });
    act('dup-edit', () => {
      if (state.dup.early) {
        const k = state.dup.key; const r = state.rows.find((x) => agentKey(x) === k);
        if (r) { r.name = ''; r.agentId = ''; r.tl = ''; r.channel = ''; r.suggest = null; }
      }
      state.dup = { list: [], force: false, busy: false, ok: false, reason: '' }; renderForm();
    });
    const dupBackdrop = root.querySelector('[data-tr-dup-backdrop]');
    if (dupBackdrop) {
      dupBackdrop.addEventListener('click', (e) => { if (e.target === dupBackdrop && !state.dup.early) { state.dup.list = []; state.dup.items = []; renderForm(); } });
      const onEsc = (e) => { if (e.key === 'Escape') { document.removeEventListener('keydown', onEsc); if (state.dup.list.length || (state.dup.items || []).length) { state.dup.list = []; state.dup.items = []; renderForm(); } } };
      document.addEventListener('keydown', onEsc);
    }
    act('dup-status', (e) => {
      const id = (e.currentTarget && e.currentTarget.dataset.id) || '';
      state.dup.list = []; state.dup.items = [];
      if (isPublic()) {
        const firstMobile = digits((state.rows.find((r) => digits(r.mobile).length >= 10) || {}).mobile);
        state.status = { q: firstMobile || id, list: null, busy: false, err: '', searched: '' };
        state.view = 'status';
      } else {
        state.filter = { status: 'all', q: id };
        state.view = 'requests';
      }
      renderRoot();
    });
  }
  /** Saari galtiyan ek saath (agent-wise) — pehli galti par scroll + focus. */
  // 📋 v3.125.801 — Biometric / Material from admin lists, with one detail row per unit.
  const ITEM_LIST_DEFAULTS = { bio: ['Morpho L1', 'Mantra L1'], mat: ['Umbrella', 'FASTag Banner', 'Bag', 'T-Shirt', 'Gajibo'] };
  const unitList = (k) => { const l = (formCfg().itemLists || {})[k]; return Array.isArray(l) && l.length ? l : ITEM_LIST_DEFAULTS[k]; };
  const OTHER = '__other';
  function pickHtml(kind, i, val, field) {
    const list = unitList(kind);
    const isOther = val && !list.includes(val);
    const bad = errOf('item', `${kind}_${i}_${field}`) ? ' tr-bad' : '';
    return `<select class="input${bad}" data-tr-unit="${kind}" data-i="${i}" data-f="${field}">
      <option value="">${kind === 'bio' ? 'Select device…' : 'Select material…'}</option>
      ${list.map((x) => `<option value="${esc(x)}" ${x === val ? 'selected' : ''}>${esc(x)}</option>`).join('')}
      <option value="${OTHER}" ${isOther ? 'selected' : ''}>✏️ Other (type)</option></select>
      ${isOther || val === OTHER ? `<input class="input${bad}" data-tr-unit="${kind}" data-i="${i}" data-f="${field}" data-other="1" value="${esc(isOther ? val : '')}" placeholder="Type the name" maxlength="60">` : ''}`;
  }
  function bioUnitsHtml() {
    const u = state.bioUnits;
    return `<div class="tr-units tr-span-all" data-tr-units="bio">
      <div class="tr-units-h"><b>🖐️ Biometric device</b>
        <span class="tr-step"><button type="button" class="btn small" data-tr-qty="bio" data-d="-1" ${u.length <= 1 ? 'disabled' : ''}>−</button><b class="tr-step-n">${u.length}</b><button type="button" class="btn small" data-tr-qty="bio" data-d="1">+</button></span>
        <span class="dim small">${u.length > 1 ? `${u.length} devices — fill device and serial for each` : 'Quantity'}</span></div>
      ${u.map((x, i) => `<div class="tr-unit"><span class="tr-unit-n">${i + 1}</span>
        <label class="field"><span class="dim small">Device *</span>${pickHtml('bio', i, x.device, 'device')}</label>
        <label class="field"><span class="dim small">Serial number *</span><input class="input${errOf('item', `bio_${i}_serial`) ? ' tr-bad' : ''}" data-tr-unit="bio" data-i="${i}" data-f="serial" value="${esc(x.serial || '')}" placeholder="e.g. MSO1300E3-1234567" maxlength="60" autocapitalize="characters"></label></div>`).join('')}
    </div>`;
  }
  function matUnitsHtml() {
    const u = state.matUnits;
    const total = u.reduce((a, x) => a + (Number(x.qty) || 0), 0);
    return `<div class="tr-units tr-span-all" data-tr-units="mat">
      <div class="tr-units-h"><b>📦 Material</b><span class="dim small">${total ? `Total ${total} item${total > 1 ? 's' : ''}` : 'Pick the item and quantity'}</span></div>
      ${u.map((x, i) => `<div class="tr-unit"><span class="tr-unit-n">${i + 1}</span>
        <label class="field"><span class="dim small">Item *</span>${pickHtml('mat', i, x.item, 'item')}</label>
        <label class="field tr-unit-q"><span class="dim small">Qty *</span><input class="input${errOf('item', `mat_${i}_qty`) ? ' tr-bad' : ''}" data-tr-unit="mat" data-i="${i}" data-f="qty" inputmode="numeric" value="${esc(x.qty || '')}" maxlength="5"></label>
        ${u.length > 1 ? `<button type="button" class="btn small ghost tr-unit-x" data-tr-unit-del="${i}" title="Remove">✕</button>` : ''}</div>`).join('')}
      <button type="button" class="btn small" data-tr-mat-add>➕ Add another material</button>
    </div>`;
  }
  function bindUnits(root) {
    root.querySelectorAll('[data-tr-qty]').forEach((b) => b.addEventListener('click', () => {
      const d = Number(b.dataset.d);
      if (d > 0) state.bioUnits.push({ device: (state.bioUnits[state.bioUnits.length - 1] || {}).device || '', serial: '' });
      else if (state.bioUnits.length > 1) state.bioUnits.pop();
      renderForm();
    }));
    const add = root.querySelector('[data-tr-mat-add]');
    if (add) add.addEventListener('click', () => { state.matUnits.push({ item: '', qty: '1' }); renderForm(); });
    root.querySelectorAll('[data-tr-unit-del]').forEach((b) => b.addEventListener('click', () => { state.matUnits.splice(Number(b.dataset.trUnitDel), 1); renderForm(); }));
    root.querySelectorAll('[data-tr-unit]').forEach((el) => {
      const kind = el.dataset.trUnit, i = Number(el.dataset.i), f = el.dataset.f;
      const arr = kind === 'bio' ? state.bioUnits : state.matUnits;
      const ev = el.tagName === 'SELECT' ? 'change' : 'input';
      el.addEventListener(ev, () => {
        let v = el.value;
        if (f === 'qty') { v = v.replace(/\D/g, ''); el.value = v; }
        if (f === 'serial') { v = v.toUpperCase(); }
        if (el.tagName === 'SELECT' && v === OTHER) { arr[i][f] = OTHER; renderForm(); const o = rootEl.querySelector(`[data-tr-unit="${kind}"][data-i="${i}"][data-f="${f}"][data-other]`); if (o) o.focus(); return; }
        const wasOther = arr[i][f] === OTHER || (arr[i][f] && !unitList(kind).includes(arr[i][f]));
        arr[i][f] = v;
        if (el.tagName === 'SELECT' && wasOther) { renderForm(); return; }
        if (state.errs.item && state.errs.item[`${kind}_${i}_${f}`]) { delete state.errs.item[`${kind}_${i}_${f}`]; el.classList.remove('tr-bad'); }
        if (kind === 'mat' && f === 'qty') { const h = el.closest('[data-tr-units]'); const t = state.matUnits.reduce((a, x) => a + (Number(x.qty) || 0), 0); const sp = h && h.querySelector('.tr-units-h .dim'); if (sp) sp.textContent = t ? `Total ${t} item${t > 1 ? 's' : ''}` : 'Pick the item and quantity'; }
      });
    });
  }
  const unitVal = (v) => (v === OTHER ? '' : clean(v || ''));
  function validateForm() {
    const cfg = formCfg();
    const errs = {};
    let first = null;
    const mark = (rowId, field, msg) => { (errs[rowId] = errs[rowId] || {})[field] = msg; if (!first) first = { rowId, field }; };
    if (clean(state.employee.name).length < 2) mark('employee', 'name', 'Employee name is required (at least 2 characters)');
    if (!pickedItems().length) mark('item', 'pick', 'Tick what has to be dispatched (FASTag, Biometric Device or Material)');
    if (hasItem('Biomatric Device')) {
      const seen = new Set();
      state.bioUnits.forEach((x, i) => {
        if (unitVal(x.device).length < 2) mark('item', `bio_${i}_device`, `Device ${i + 1}: select the device`);
        const sn = clean(x.serial || '').toUpperCase();
        if (sn.length < 2) mark('item', `bio_${i}_serial`, `Device ${i + 1}: enter the serial number`);
        else if (seen.has(sn)) mark('item', `bio_${i}_serial`, `Serial ${sn} is entered twice`);
        seen.add(sn);
      });
    }
    if (hasItem('Matarial')) state.matUnits.forEach((x, i) => {
      if (unitVal(x.item).length < 2) mark('item', `mat_${i}_item`, `Material ${i + 1}: select the item`);
      if (!(Number(x.qty) >= 1)) mark('item', `mat_${i}_qty`, `Material ${i + 1}: enter the quantity`);
    });
    if (!isFastag() && !state.rows.some((r) => String(r.name || r.agentId || '').trim() || digits(r.mobile) || clean(r.address))) mark(state.rows[0].id, 'agent', 'Device / material request ke liye agent ya delivery details bharein');
    const filled = state.rows.filter(rowHasContent);
    if (!filled.length) mark(state.rows[0].id, 'agent', isFastag() ? 'Kam se kam ek agent ka naam + qty bharo' : 'Device / material request ke liye agent ya delivery details bharein');
    const seen = new Map();
    filled.forEach((row) => {
      const n = state.rows.indexOf(row) + 1;
      if (String(row.name || row.agentId || '').trim().length < 2) mark(row.id, 'agent', 'Enter the agent name / ID (pick from the dropdown)');
      else if (needIdIn(row) && cleanIdIn(row.idIn).length < 3) mark(row.id, 'idIn', "Enter the Agent ID — this agent's ID is not in our data (don't enter User ID / User code)");
      if (row.isTl && clean(row.dispatchName).length < 2) mark(row.id, 'dispatchName', 'The request is in the TL name — Dispatch name (who the tags are sent to) is required');
      if (row.isTl) { const m = resolveMap(row); if (!m.name && !m.id) mark(row.id, 'mapName', 'Select or enter the FASTag Mapping Name / ID for the TL'); }
      const mob = digits(row.mobile);
      const staffForm = isAdmin() && !isPublic();   // admin ke liye mobile / address / pincode optional
      if (((!staffForm && cfg.askMobile !== false) || mob) && (mob.length < 10 || mob.length > 13)) mark(row.id, 'mobile', 'Enter the agent 10-digit mobile number');
      if (cfg.askAddress !== false && !staffForm) {
        if (clean(row.address).length < 8) mark(row.id, 'address', 'Enter the agent full address (house / street / area / city)');
        if (!/^\d{6}$/.test(digits(row.pincode))) mark(row.id, 'pincode', 'Enter a 6-digit pincode');
      } else if (row.pincode && !/^\d{6}$/.test(digits(row.pincode))) mark(row.id, 'pincode', 'Pincode must be 6 digits');
      if (isFastag() && !rowTotal(row)) mark(row.id, 'qty', onlyFastag() ? 'Enter qty in at least one class' : 'FASTag is ticked: enter the qty, or untick FASTag above');
      const rec = exactAgent(row);
      const key = rec ? (rec.key || `${rec.channel}|${norm(rec.name)}`) : `?|${norm(row.name || row.agentId)}`;
      if (isFastag() && String(row.name || row.agentId || '').trim()) {
        if (seen.has(key)) mark(row.id, 'agent', `This agent is already above (Agent ${seen.get(key)}) — increase the qty there`);
        else seen.set(key, n);
      }
    });
    const classRows = isFastag() ? filled.reduce((s, r) => s + CLASS_LIST.filter((c) => num(r.q[c]) > 0).length, 0) : 0;
    const maxRows = Math.min(150, Math.max(5, Number(cfg.maxRows) || 60));
    if (classRows > maxRows && !first) mark(filled[filled.length - 1].id, 'qty', `Maximum ${maxRows} class-rows at a time — send some agents in the next request`);
    state.errs = errs;
    return first;
  }
  /** Submit payload — har agent ka block + system snapshot (🚗/🚚 + class-wise). */
  function buildPayload() {
    const agents = state.rows.filter(rowHasContent).map((row) => {
      const rec = exactAgent(row);
      const channel = rec ? rec.channel : (row.channel === 'gv' ? 'gv' : 'ff');
      const rows = (isFastag() ? CLASS_LIST : []).filter((c) => num(row.q[c]) > 0).map((c) => {
        const qty = Math.max(0, Math.round(num(row.q[c])));
        if (!rec) return { cls: c, requested: qty, approved: qty };
        const d = classData(rec, c);
        return {
          cls: c, requested: qty, approved: qty, last: d.last, cur: d.cur, stock: d.stock,
          cover: d.cover == null ? null : round1(d.cover), priority: d.priority, growth: round1(d.growth), sugNet: d.sugNet, sugGross: d.sugGross
        };
      });
      return {
        // 🆔 v3.125.853 — data ki ID; na mile (naya / ID-less agent) to employee ki likhi Agent ID
        agentId: (rec && !rec.isTl && recIdOf(rec) ? rec.agentId || recIdOf(rec) : '') || (row.isTl ? '' : cleanIdIn(row.idIn)) || (!rec && /^\d{3,}$/.test(String(row.agentId || '')) ? String(row.agentId) : ''),
        agentName: rec ? rec.name : clean(row.name || row.agentId),
        dispatchName: clean(row.dispatchName), kind: row.isTl ? 'tl' : 'agent',
        tl: rec ? rec.tlName || '' : '', channel,
        mobile: String(row.mobile || '').replace(/[^\d+]/g, ''), address: clean(row.address), pincode: digits(row.pincode).slice(0, 6),
        ...(row.isTl ? (() => { const m = resolveMap(row); return { ...(m.name ? { mapName: m.name } : {}), ...(m.id ? { mapId: m.id } : {}) }; })() : {}),
        ...(clean(row.firstBarcode) ? { firstBarcode: clean(row.firstBarcode) } : {}), ...(clean(row.lastBarcode) ? { lastBarcode: clean(row.lastBarcode) } : {}),
        unmatched: !rec, metrics: rec ? groupMetrics(rec) : null, rows
      };
    });
    const office = clean(state.employee.office);
    const liveShare = isPublic() && FF.publicForm && typeof FF.publicForm.liveShareCredentials === 'function' ? FF.publicForm.liveShareCredentials() : null;
    const publicVisitId = isPublic() && FF.publicForm && typeof FF.publicForm.publicVisitId === 'function' ? FF.publicForm.publicVisitId() : '';
    return { employee: { name: clean(state.employee.name), ...(office && formCfg().askOffice ? { office } : {}) }, employeeToken: isPublic() ? state.employeeToken : '', ...(publicVisitId ? { publicVisitId } : {}), ...(liveShare ? { liveShare } : {}), note: clean(state.note), courier: clean(state.courier), itemName: normalizeItemName(state.itemName), bioUnits: hasItem('Biomatric Device') ? state.bioUnits.map((x) => ({ device: unitVal(x.device), serial: clean(x.serial || '').toUpperCase() })) : undefined, matUnits: hasItem('Matarial') ? state.matUnits.map((x) => ({ item: unitVal(x.item), qty: Number(x.qty) || 0 })) : undefined, serialNumber: hasItem('Biomatric Device') ? state.bioUnits.map((x) => clean(x.serial || '').toUpperCase()).join(', ') : '', deviceName: hasItem('Biomatric Device') ? clean(state.deviceName || '') : '', materialDescription: hasItem('Matarial') ? clean(state.materialDescription || '') : '', agents };
  }
  const withTimeout = (p, ms) => Promise.race([p, new Promise((resolve) => setTimeout(resolve, ms))]);
  // ---- ✨ Send popup (English): instant "Sending…" → animated success with request details ----------
  function sendPop() {
    let ov = document.getElementById('tr-send-pop');
    if (!ov) {
      if (!document.getElementById('tr-send-pop-css')) {
        const st = document.createElement('style'); st.id = 'tr-send-pop-css';
        st.textContent = `
#tr-send-pop{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(15,23,42,.55);backdrop-filter:blur(3px);animation:trpFade .18s ease-out}
#tr-send-pop .trp-box{width:min(560px,100%);max-height:88vh;overflow:auto;background:var(--card,#fff);color:var(--ink,#0f172a);border-radius:20px;padding:22px 22px 18px;box-shadow:0 24px 70px rgba(0,0,0,.35);animation:trpPop .32s cubic-bezier(.2,1.3,.4,1)}
#tr-send-pop h3{margin:10px 0 4px;font-size:20px;text-align:center}
#tr-send-pop .trp-sub{margin:0 0 12px;text-align:center;opacity:.7;font-size:13px}
#tr-send-pop .trp-ring{width:64px;height:64px;margin:0 auto;border-radius:50%;border:5px solid rgba(37,99,235,.2);border-top-color:#2563eb;animation:trpSpin .8s linear infinite}
#tr-send-pop .trp-bar{height:5px;border-radius:5px;background:rgba(37,99,235,.15);overflow:hidden;margin:12px 0}
#tr-send-pop .trp-bar i{display:block;height:100%;width:40%;background:linear-gradient(90deg,#2563eb,#06b6d4);border-radius:5px;animation:trpBar 1.1s ease-in-out infinite}
#tr-send-pop .trp-ok{width:72px;height:72px;margin:0 auto;display:block}
#tr-send-pop .trp-ok circle{fill:none;stroke:#16a34a;stroke-width:4;stroke-dasharray:166;stroke-dashoffset:166;animation:trpDraw .55s ease-out forwards}
#tr-send-pop .trp-ok path{fill:none;stroke:#16a34a;stroke-width:5;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:48;stroke-dashoffset:48;animation:trpDraw .35s .5s ease-out forwards}
#tr-send-pop .trp-err{width:64px;height:64px;margin:0 auto;border-radius:50%;background:#fee2e2;color:#b91c1c;font-size:34px;display:flex;align-items:center;justify-content:center;animation:trpShake .4s}
#tr-send-pop .trp-card{border:1px solid rgba(100,116,139,.25);border-radius:12px;padding:10px 12px;margin:8px 0;animation:trpUp .4s ease-out both}
#tr-send-pop .trp-row{display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:2px 0}
#tr-send-pop .trp-row span:first-child{opacity:.65}
#tr-send-pop .trp-id{font-family:ui-monospace,monospace;font-weight:700;color:#1d4ed8}
#tr-send-pop .trp-badge{display:inline-block;padding:1px 8px;border-radius:99px;background:#fef3c7;color:#92400e;font-size:12px;font-weight:700}
#tr-send-pop .trp-btns{display:flex;gap:8px;justify-content:center;margin-top:12px;flex-wrap:wrap}
@keyframes trpFade{from{opacity:0}to{opacity:1}}@keyframes trpPop{from{opacity:0;transform:scale(.85) translateY(14px)}to{opacity:1;transform:none}}
@keyframes trpSpin{to{transform:rotate(360deg)}}@keyframes trpBar{0%{margin-left:-40%}100%{margin-left:100%}}
@keyframes trpDraw{to{stroke-dashoffset:0}}@keyframes trpUp{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes trpShake{0%,100%{transform:translateX(0)}25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}`;
        document.head.appendChild(st);
      }
      ov = document.createElement('div'); ov.id = 'tr-send-pop';
      ov.addEventListener('click', (e) => { if (e.target === ov && ov.dataset.busy !== '1') ov.remove(); });
      document.body.appendChild(ov);
    }
    return ov;
  }
  function popSending(payload) {
    const ov = sendPop(); ov.dataset.busy = '1';
    const ags = payload.agents || [];
    const tags = ags.reduce((s, a) => s + (a.rows || []).reduce((x, r) => x + (r.approved || 0), 0), 0);
    ov.innerHTML = `<div class="trp-box" role="status" aria-live="polite"><div class="trp-ring"></div><h3>Sending your request…</h3>
      <p class="trp-sub">${esc(String(ags.length))} agent${ags.length === 1 ? '' : 's'} · ${esc(fmt(tags))} tags — please wait a moment</p><div class="trp-bar"><i></i></div>
      ${ags.slice(0, 4).map((a) => `<div class="trp-card"><div class="trp-row"><span>Agent</span><b>${esc(a.agentName || a.agentId || '—')}</b></div></div>`).join('')}</div>`;
  }
  function popSuccess(payload, out) {
    const ov = sendPop(); ov.dataset.busy = '0';
    const reqs = (out && out.requests) || (out && out.request ? [out.request] : []);
    const ags = payload.agents || [];
    const when = new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const cards = ags.map((a, i) => {
      const r = reqs[i] || {};
      const cls = (a.rows || []).map((x) => `${esc(x.cls)} × ${esc(fmt(x.approved))}`).join(' · ') || '—';
      const tot = (a.rows || []).reduce((s, x) => s + (x.approved || 0), 0);
      const rows = [
        ['Request No.', (r.no || r.id) ? `<span class="trp-id">#${esc(r.no || r.id)}</span>` : '—'],
        [a.kind === 'tl' ? 'TL' : 'Agent', `<b>${esc(a.agentName || a.agentId || '—')}</b>${a.agentId ? ` <small>#${esc(a.agentId)}</small>` : ''}`],
        ...(a.mapName || a.mapId ? [['FASTag mapping', `${esc(a.mapName || '')}${a.mapId ? ` <small>#${esc(a.mapId)}</small>` : ''}`]] : []),
        ...(a.dispatchName ? [['Dispatch name', esc(a.dispatchName)]] : []),
        ['Classes', cls], ['Total tags', `<b>${esc(fmt(tot))}</b>`],
        ...(a.mobile ? [['Mobile', esc(a.mobile)]] : []), ...(a.pincode ? [['Pincode', esc(a.pincode)]] : []),
        ...(a.firstBarcode || a.lastBarcode ? [['Barcodes', `${esc(a.firstBarcode || '—')} → ${esc(a.lastBarcode || '—')}`]] : []),
        ['Status', '<span class="trp-badge">⏳ Pending approval</span>']
      ];
      return `<div class="trp-card" style="animation-delay:${0.15 + i * 0.08}s">${rows.map(([k, v]) => `<div class="trp-row"><span>${k}</span><span style="text-align:right">${v}</span></div>`).join('')}</div>`;
    }).join('');
    const extra = [payload.courier ? `Courier: ${esc(payload.courier)}` : '', payload.itemName ? `Items: ${esc(payload.itemName)}` : '', payload.note ? `Note: ${esc(payload.note)}` : ''].filter(Boolean).join(' · ');
    ov.innerHTML = `<div class="trp-box" role="status"><svg class="trp-ok" viewBox="0 0 52 52"><circle cx="26" cy="26" r="25"/><path d="M14 27l8 8 16-17"/></svg>
      <h3>Request sent to admin!</h3><p class="trp-sub">${esc(when)} · ${esc(String(ags.length))} request${ags.length === 1 ? '' : 's'} created${extra ? `<br>${extra}` : ''}</p>${cards}
      <div class="trp-btns"><button class="btn primary" data-trp="close">Done</button><button class="btn" data-trp="print">🖨️ Print Slip</button><button class="btn" data-trp="again">➕ New request</button></div></div>`;
    ov.querySelector('[data-trp="close"]').onclick = () => ov.remove();
    ov.querySelector('[data-trp="again"]').onclick = () => { ov.remove(); state.courier = ''; state.done = null; state.step = 1; state.view = 'form'; renderRoot(); };
    ov.querySelector('[data-trp="print"]').onclick = () => printReceiptSlip(payload, reqs);
  }
  function printReceiptSlip(payload, reqs) {
    reqs = reqs || [];
    const ags = payload.agents || [];
    const when = new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const emp = payload.employeeName || (state.employee && state.employee.name) || 'Staff';
    const totalTags = ags.reduce((s, a) => s + (a.rows || []).reduce((x, r) => x + (r.approved || 0), 0), 0);
    const slipWin = window.open('', '_blank');
    if (!slipWin) { U.toast('Popup blocked — please allow popups to print slip', 'warn'); return; }
    const cardsHtml = ags.map((a, i) => {
      const r = reqs[i] || {};
      const reqId = r.id ? `#${r.id}` : `REQ-${Date.now().toString(36).toUpperCase()}-${i + 1}`;
      const tot = (a.rows || []).reduce((s, x) => s + (x.approved || 0), 0);
      const clsRows = (a.rows || []).filter((x) => x.approved > 0).map((x) => `<tr><td style="padding:4px 8px;border:1px solid #cbd5e1">${esc(x.cls)}</td><td style="padding:4px 8px;border:1px solid #cbd5e1;text-align:right"><b>${esc(fmt(x.approved))}</b></td></tr>`).join('') || '<tr><td colspan="2" style="padding:4px 8px;border:1px solid #cbd5e1;text-align:center">Standard allocation</td></tr>';
      return `<div style="border:1px solid #94a3b8;border-radius:8px;padding:12px;margin-bottom:16px;page-break-inside:avoid">
        <div style="display:flex;justify-content:space-between;border-bottom:1px solid #e2e8f0;padding-bottom:8px;margin-bottom:8px">
          <div><span style="font-size:11px;color:#64748b;text-transform:uppercase">Request ID</span><br><b style="font-size:16px;font-family:monospace">${esc(reqId)}</b></div>
          <div style="text-align:right"><span style="font-size:11px;color:#64748b;text-transform:uppercase">Target Agent</span><br><b style="font-size:15px">${esc(a.agentName || a.agentId || '—')}</b>${a.agentId ? ` <span style="color:#64748b">#${esc(a.agentId)}</span>` : ''}</div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;font-size:12px;margin-bottom:8px">
          <div>
            ${a.dispatchName ? `<div><span style="color:#64748b">Dispatch To:</span> <b>${esc(a.dispatchName)}</b></div>` : ''}
            ${a.mobile ? `<div><span style="color:#64748b">Mobile:</span> ${esc(a.mobile)}</div>` : ''}
            ${a.pincode ? `<div><span style="color:#64748b">Pincode:</span> <b>${esc(a.pincode)}</b></div>` : ''}
            ${a.address ? `<div><span style="color:#64748b">Address:</span> ${esc(a.address)}</div>` : ''}
            ${a.firstBarcode || a.lastBarcode ? `<div style="margin-top:4px"><span style="color:#64748b">Barcode Range:</span> <span style="font-family:monospace;background:#f1f5f9;padding:1px 4px;border-radius:4px">${esc(a.firstBarcode || '—')} → ${esc(a.lastBarcode || '—')}</span></div>` : ''}
          </div>
          <div>
            <table style="width:100%;border-collapse:collapse;font-size:12px">
              <thead><tr style="background:#f8fafc"><th style="padding:4px 8px;border:1px solid #cbd5e1;text-align:left">Class</th><th style="padding:4px 8px;border:1px solid #cbd5e1;text-align:right">Quantity</th></tr></thead>
              <tbody>${clsRows}
              <tr style="background:#f1f5f9;font-weight:bold"><td style="padding:4px 8px;border:1px solid #cbd5e1">Total</td><td style="padding:4px 8px;border:1px solid #cbd5e1;text-align:right">${esc(fmt(tot))}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>`;
    }).join('');
    slipWin.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>FASTag Dispatch Voucher - ${esc(when)}</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #0f172a; line-height: 1.4; }
        .hdr { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
        .logo { font-size: 22px; font-weight: 800; letter-spacing: -0.5px; }
        .logo span { color: #1d4ed8; }
        .meta { font-size: 12px; color: #475569; text-align: right; }
        .summary { display: flex; gap: 20px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 16px; margin-bottom: 16px; font-size: 13px; }
        .sig-block { display: flex; justify-content: space-between; margin-top: 40px; padding-top: 10px; font-size: 12px; color: #475569; page-break-inside: avoid; }
        .sig-line { width: 180px; border-top: 1px dashed #94a3b8; text-align: center; padding-top: 6px; }
        @media print { .no-print { display: none !important; } body { margin: 10mm; } }
      </style>
      </head><body>
      <div class="no-print" style="margin-bottom:16px;text-align:right"><button data-print style="padding:8px 16px;background:#1d4ed8;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer">🖨️ Print Voucher</button></div>
      <div class="hdr">
        <div>
          <div class="logo">FIRST FORWARD <span>DASHBOARD</span></div>
          <div style="font-size:12px;color:#64748b;margin-top:2px">FASTag Inventory & Dispatch Requisition Voucher</div>
        </div>
        <div class="meta">
          <div><b>Generated:</b> ${esc(when)}</div>
          <div><b>Requested By:</b> ${esc(emp)}</div>
          ${payload.courier ? `<div><b>Courier:</b> ${esc(payload.courier)}</div>` : ''}
        </div>
      </div>
      <div class="summary">
        <div><b>Agents:</b> ${ags.length}</div>
        <div><b>Total Tags:</b> ${esc(fmt(totalTags))}</div>
        ${payload.itemName ? `<div><b>Item Type:</b> ${esc(payload.itemName)}</div>` : ''}
        ${payload.note ? `<div><b>Note:</b> ${esc(payload.note)}</div>` : ''}
      </div>
      ${cardsHtml}
      <div class="sig-block">
        <div class="sig-line">Prepared By (${esc(emp)})</div>
        <div class="sig-line">Warehouse / Dispatcher</div>
        <div class="sig-line">Agent / Receiver Signature</div>
      </div>
      </body></html>`);
    slipWin.document.close();
    // CSP blocks inline handlers / scripts, so print is wired from here.
    try { const pb = slipWin.document.querySelector('[data-print]'); if (pb) pb.addEventListener('click', () => slipWin.print()); setTimeout(() => { try { slipWin.print(); } catch { /* closed */ } }, 400); } catch { /* optional */ }
  }
  function popError(msg, retry) {
    const ov = sendPop(); ov.dataset.busy = '0';
    ov.innerHTML = `<div class="trp-box" role="alert"><div class="trp-err">!</div><h3>Request not sent</h3><p class="trp-sub">${esc(msg || 'Something went wrong')}</p>
      <div class="trp-btns"><button class="btn primary" data-trp="retry">Try again</button><button class="btn" data-trp="close">Close</button></div></div>`;
    ov.querySelector('[data-trp="close"]').onclick = () => ov.remove();
    ov.querySelector('[data-trp="retry"]').onclick = () => { ov.remove(); if (retry) retry(); };
  }
  // v3.125.542 — error ka matlab saaf bhasha me
  function isTransientErr(e) { const m = String((e && (e.message || e.error)) || e || ''); const st = Number(e && (e.status || e.code)) || 0; return st === 429 || st >= 500 || /429|50\d|busy|timeout|timed out|fetch|network|failed to|abort|offline|load failed/i.test(m); }
  function friendlyErr(e) {
    const m = String((e && (e.message || e.error)) || e || '').trim(); const st = Number(e && (e.status || e.code)) || 0;
    if (st === 429 || /429/.test(m)) return 'Server is busy right now — press "Retry" after 10 seconds. (Your details are safe)';
    if (st === 401 || st === 403 || /unauthor|forbidden|login|session/i.test(m)) return 'Login / permission issue — refresh the page, log in again, then send.';
    if (st >= 500 || /50\d/.test(m)) return 'Temporary server problem — try again in a little while. (Your details are safe)';
    if (/fetch|network|offline|failed to|load failed|abort|timeout|timed out/i.test(m) || !m) return 'Internet / network problem — check your connection and try again. (Your details are safe)';
    return m;
  }
  async function submit() {
    if (state.busy) return;
    if (!isPublic() && !(FF.auth && FF.auth.can && FF.auth.can('tagRequest'))) { U.toast('You do not have access to this page', 'err'); return; }
    const first = validateForm();
    if (first) {
      state.step = (first.rowId === 'employee' || first.rowId === 'item') ? 1 : 2;
      renderForm();
      const n = Object.values(state.errs).reduce((s, e) => s + Object.keys(e || {}).length, 0);
      U.toast(`⚠️ ${n} places have incomplete details — check the red boxes`, 'err');
      const card = first.rowId === 'employee' ? rootEl.querySelector('#tr-employee-card') : first.rowId === 'item' ? rootEl.querySelector('#tr-items-card') : rootEl.querySelector(`[data-tr-row="${first.rowId}"]`);
      if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const sel = first.rowId === 'employee' ? '[data-tr-emp="name"]' : first.rowId === 'item' ? `[data-tr-field="${first.field}"]` : first.field === 'agent' ? '.tr-agent' : first.field === 'qty' ? '.tr-qty' : first.field === 'idIn' ? '[data-tr-idin]' : `[data-tr-a="${first.field}"]`;
      const inp = card ? card.querySelector(sel) : null;
      if (inp && inp.focus) setTimeout(() => inp.focus({ preventScroll: true }), 250);
      return;
    }
    state.busy = 'send';
    const btn = rootEl.querySelector('[data-tr-act="send"]');
    const setBtn = (t) => { if (btn) { btn.disabled = true; btn.textContent = t; } };
    setBtn('📤 Sending…');
    // Snapshot sirf tab wait karo jab index abhi tak load hi na hua ho (max 1.2 s) — warna turant bhejo
    if (!state.index) { try { await withTimeout(initIndex(), 1200); } catch { /* snapshot optional */ } }
    const payload = buildPayload();
    popSending(payload);
    // Same key across network retries prevents one tap from creating two batches.
    // The server verifies the payload fingerprint before replaying a previous result.
    if (!state.submitKey) state.submitKey = (window.crypto && typeof window.crypto.randomUUID === 'function') ? window.crypto.randomUUID() : `tr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
    payload.submissionId = state.submitKey;
    const api = isPublic() ? publicApi : (path, method, body) => FF.auth.api(path, method, body);
    try {
      const askItems = hasItem('Biomatric Device') || hasItem('Matarial');   // v3.125.1087 — material / device: everyone sees the earlier requests before sending
      if (!state.dup.force && (isPublic() || askItems)) {   // admin / staff: extra round-trip nahi — duplicate server par 🔁 mark ho jata hai
        setBtn('🔁 Checking earlier requests…');
        const chk = await publicApi('/api/public/tag-request/check', 'POST', { employee: payload.employee, ...(askItems ? { itemName: payload.itemName, bioUnits: payload.bioUnits, matUnits: payload.matUnits } : {}), agents: payload.agents.map((a) => ({ agentId: a.agentId, agentName: a.agentName, mobile: a.mobile, channel: a.channel, rows: a.rows.map((x) => ({ cls: x.cls, approved: x.approved })) })) }).catch(() => null);
        let list = (isPublic() && chk && chk.duplicates) || [];
        const again = (askItems && chk && Array.isArray(chk.itemRepeats) && chk.itemRepeats) || [];
        const ackd = state.dupAcked || {};
        if (list.length && payload.agents.every((a) => ackd[`${a.channel}|${norm(a.agentName)}`])) list = [];
        if (list.length || again.length) {
          state.dup = { ...state.dup, list, items: again, ok: false, reason: '', early: false };
          state.busy = '';
          { const pv = document.getElementById('tr-send-pop'); if (pv) pv.remove(); }
          renderForm();
          U.toast(list.length ? '🔁 This agent already has a recent request — please review' : '🔁 This agent has asked for this item before — please review', 'warn');
          const card = rootEl.querySelector('#tr-dup-card');
          if (card && card.scrollIntoView) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
      }
      state.dup = { list: [], force: false, busy: false };
      setBtn('📤 Sending…');
      const path = isPublic() ? '/api/public/tag-request' : '/api/tag-requests';
      // v3.125.542 — temporary errors (429 / 5xx / network / timeout) par khud dobara bhejo (submissionId same → duplicate nahi banta); employee ko error dikhta nahi.
      let out, lastE = null;
      for (let at = 0; at < 5; at++) {
        try { out = await api(path, 'POST', payload); lastE = null; break; }
        catch (e) { lastE = e; if (!isTransientErr(e) || at === 4) break; setBtn(`📤 Sending… (retrying ${at + 1}/4)`); await new Promise((r) => setTimeout(r, 1200 * (at + 1))); }
      }
      if (lastE) throw lastE;
      state.submitKey = ''; // success means the next intentional request gets a fresh key
      rememberAgents(payload.agents);
      saveEmployee();
      const reqs = (out && out.requests) || (out && out.request ? [out.request] : []);
      clearDraft(); state.itemName = ''; state.rows = [newRow()]; state.note = ''; state.errs = {};
      state.serialNumber = ''; state.deviceName = ''; state.materialDescription = ''; state.bioQty = ''; state.matQty = ''; state.bioUnits = [{ device: '', serial: '' }]; state.matUnits = [{ item: '', qty: '1' }];
      state.busy = '';
      if (isPublic()) {
        if (out && out.employeeToken) state.employeeToken = String(out.employeeToken);
        saveEmployee(); state.employeeSummary = null;
        state.employeeHistoryFilter = 'all'; state.employeeHistoryPage = 1;
        state.employeeHistoryOpen = true; // 👤 Meri requests khula rahe — nayi request wahi turant dikhe
        state.courier = ''; state.step = 1; state.draftAt = 0; state.done = {
          batch: (out && out.batch) || { total: payload.agents.reduce((s, a) => s + a.rows.reduce((x, r) => x + r.approved, 0), 0), agents: reqs.length },
          requests: reqs.map((r) => ({ id: r.id, agentName: r.agentName || (r.agent && r.agent.name) || '', mobile: r.mobile || (r.agent && r.agent.mobile) || '', total: r.total, classes: r.classes || [] })),
          warnings: (out && out.warnings) || [], employee: payload.employee.name
        };
        state.view = 'done';
        U.toast(`📤 ${reqs.length} agent request(s) sent`, 'ok');
      } else {
        state.requestsAt = 0;
        state.view = 'requests';
        state.filter = { status: 'all', q: '' };
        U.toast(`📤 ${reqs.length || 1} agent tag request(s) went to the admin — the status will show here`, 'ok');
      }
      renderRoot();
      popSuccess(payload, out);
    } catch (err) {
      state.busy = '';
      const why = friendlyErr(err);
      U.toast('Request was not sent: ' + why, 'err');
      popError(why, () => submit());
      const b = rootEl.querySelector('[data-tr-act="send"]');
      if (b) { b.disabled = false; b.textContent = '📤 Submit request'; }
    }
  }

  // ---- 🌐 public: done + status --------------------------------------------------------------------
  const b64ToU8 = (b64) => { const pad = '='.repeat((4 - (b64.length % 4)) % 4); const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };
  /** 🔔 Employee link: browser / phone push for this request's status changes (no login). */
  async function enableEmployeePush(ids) {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') throw new Error('This browser does not support notifications.');
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm !== 'granted') throw new Error('Notifications are blocked — allow them in your browser settings.');
    const v = await publicApi('/api/public/push/vapid');
    if (!v || !v.publicKey) throw new Error('Notifications are not set up on the server yet.');
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(v.publicKey) });
    await publicApi('/api/public/tag-request/push-subscribe', 'POST', { subscription: sub.toJSON ? sub.toJSON() : sub, ids });
    return true;
  }
  function renderDone() {
    const d = state.done || {};
    const body = bodyEl();
    if (!body) return;
    const reqs = d.requests || [];
    const batch = d.batch || {};
    const dup = (d.warnings || []).find((x) => x && x.code === 'duplicate');
    const ids = reqs.map((r) => r.no || r.id).filter(Boolean);
    const tl = [['Submitted', 'Your request reached the admin', 'done'], ['Pending approval', 'The admin is reviewing it', 'now'], ['Approved', 'Quantities confirmed', ''], ['Dispatched', 'Courier and tracking appear in Status', '']]
      .map(([t, sub, st]) => `<li class="tr-tl-step ${st}"><span class="tr-tl-dot"></span><div><b>${t}</b><small>${sub}</small></div></li>`).join('');
    const canPush = isPublic() && typeof Notification !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && reqs.length;
    const pushOn = canPush && Notification.permission === 'granted' && state.pushIds && state.pushIds.has(reqs[0].id);
    body.innerHTML = `<section class="card tr-done"><div class="card-body">
      <div class="tr-done-icon">✅</div>
      <h2 style="margin:6px 0">Request sent!</h2>
      <div class="tr-done-rid"><small>${ids.length === 1 ? 'Request ID' : 'Request IDs'}</small><b class="mono">${esc(ids.slice(0, 3).join(' · ') || '—')}${ids.length > 3 ? ` +${ids.length - 3}` : ''}</b>${ids.length ? `<button class="btn small" data-tr-copy-id="${esc(ids.join(', '))}">📋 Copy</button>` : ''}</div>
      <p class="dim" style="margin:8px 0 12px">${esc(d.employee || state.employee.name || '')} — <b>${fmt(reqs.length || batch.agents || 0)} agent</b> request (${fmt(batch.total || 0)} tags) has reached the admin. Track it any time in the <b>🔎 Status</b> tab with the <b>agent mobile number</b>.</p>
      <ul class="tr-tl">${tl}</ul>
      ${canPush ? `<div class="tr-notify-box"><button class="btn ${pushOn ? '' : 'primary'}" data-tr-act="notify-me" ${pushOn ? 'disabled' : ''}>${pushOn ? '🔔 Notifications are ON for this request' : '🔔 Notify me when approved or dispatched'}</button><small class="dim">You will get a phone / browser notification — no login needed.</small></div>` : ''}
      ${reqs.length ? `<div class="table-wrap"><table class="tbl tr-done-tbl"><thead><tr><th>Agent</th><th>Mobile</th><th>Classes</th><th class="num">Tags</th><th>Request ID</th></tr></thead><tbody>
        ${reqs.map((r) => `<tr><td><b>${esc(r.agentName || '—')}</b></td><td>${esc(r.mobile || '—')}</td><td class="small">${esc((r.classes || []).map((c) => `${c.cls}×${c.qty}`).join(' · '))}</td><td class="num"><b>${fmt(r.total)}</b></td>
          <td><span class="mono small">${esc(r.no || r.id)}</span> <button class="btn small" data-tr-copy-id="${esc(r.no || r.id)}" title="Request number copy">📋</button></td></tr>`).join('')}
      </tbody></table></div>` : ''}
      <div class="btn-row" style="margin-top:12px;justify-content:center">
        <button class="btn primary" data-tr-act="again">➕ Create a new request</button>
        <button class="btn" data-tr-act="check-status">🔎 View status</button>
        <button class="btn" data-tr-act="copy-summary" title="Copy a short summary to share">📋 Copy summary</button>
        <button class="btn" data-tr-act="wa-summary">💬 WhatsApp</button>
      </div>
      ${dup ? `<div class="notice amber" style="margin-top:10px">🔁 Note: ${fmt(dup.count || 0)} agent already had an active request — the admin will see it with a 🔁 mark so there is no duplicate dispatch.</div>` : ''}
      <p class="dim small" style="margin-top:10px">Status stages: ⏳ Pending → ✅ Approved → 🚚 Dispatched (or ⛔ Rejected). It shows in the Status tab as soon as the admin changes the status.</p>
    </div></section>`;
    body.querySelectorAll('[data-tr-copy-id]').forEach((b) => b.addEventListener('click', () => U.copyText(b.dataset.trCopyId).then((ok) => U.toast(ok ? '📋 Request ID copied' : 'Copy failed', ok ? 'ok' : 'warn'))));
    const act = (name, fn) => { const b = body.querySelector(`[data-tr-act="${name}"]`); if (b) b.addEventListener('click', fn); };
    act('again', () => { state.courier = ''; state.done = null; state.step = 1; state.view = 'form'; renderRoot(); });
    act('notify-me', async () => {
      const btn = body.querySelector('[data-tr-act="notify-me"]');
      if (btn) { btn.disabled = true; btn.textContent = '⏳ Turning on…'; }
      try {
        await enableEmployeePush(reqs.map((r) => r.id).filter(Boolean));
        state.pushIds = state.pushIds || new Set(); reqs.forEach((r) => state.pushIds.add(r.id));
        U.toast('🔔 You will be notified when the admin updates this request', 'ok');
        if (btn) btn.textContent = '🔔 Notifications are ON for this request';
      } catch (err) {
        U.toast((err && err.message) || 'Could not turn on notifications', 'warn');
        if (btn) { btn.disabled = false; btn.textContent = '🔔 Notify me when approved or dispatched'; }
      }
    });
    const summaryText = () => [`Tag request sent${d.employee ? ' by ' + d.employee : ''}`, ...reqs.map((r) => `• ${r.agentName || 'Agent'} — ${(r.classes || []).map((c) => `${c.cls}×${c.qty}`).join(', ')} (${fmt(r.total)} tags) · ID ${r.id}`), `Total: ${fmt(batch.total || reqs.reduce((s, r) => s + num(r.total), 0))} tags`].join('\n');
    act('copy-summary', () => U.copyText(summaryText()).then((ok) => U.toast(ok ? '📋 Summary copied' : 'Copy failed', ok ? 'ok' : 'warn')));
    act('wa-summary', () => { const t = summaryText(); if (FF.app && FF.app.shareWhatsApp) FF.app.shareWhatsApp(t); else window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_blank', 'noopener'); });
    act('check-status', () => {
      const first = reqs.find((r) => digits(r.mobile).length >= 10);
      state.status = { q: first ? digits(first.mobile).slice(-10) : String((reqs[0] || {}).id || ''), list: null, busy: false, err: '', searched: '' };
      state.done = null; state.view = 'status';
      renderRoot();
    });
  }
  const STEPS = ['pending', 'approved', 'dispatched'];
  function trackingUrl(courier, awb) {
    if (!awb) return '';
    const c = String(courier || '').toLowerCase();
    const cleanAwb = encodeURIComponent(String(awb).trim());
    if (c.includes('delhivery')) return `https://www.delhivery.com/track/package/${cleanAwb}`;
    if (c.includes('dtdc')) return `https://www.dtdc.com/track-your-shipment/?awb=${cleanAwb}`;
    if (c.includes('blue') || c.includes('dart')) return `https://www.bluedart.com/tracking?trackFor=0&trackNo=${cleanAwb}`;
    return `https://t.17track.net/en#nums=${cleanAwb}`;   // India Post, Trackon, Shree Maruti …: opens with the number filled in
  }
  // ---- 🚚 v3.125.1066 — the parcel of a request, looked up by the server in both courier sheets (matchParcels in sheet-guard.js) ----
  const csDay = (d) => (d ? longDate(`${d}T06:00:00Z`) : '');
  const csTen = (m) => digits(m).slice(-10);
  const csIcon = (p) => ({ delivered: '✅', out: '🛵', way: '🚚', back: '↩️', stuck: '⏳', missing: '⚠️' }[p.s] || '📦');
  const csBadge = (p, label) => `<span class="badge ${esc(p.t || 'gray')} cs-badge">${csIcon(p)} ${esc(label || p.l)}</span>`;
  const csTrack = (p, cls) => (p.a ? `<a href="${esc(trackingUrl(p.c, p.a))}" target="_blank" rel="noopener" class="${cls || ''}" data-cs-track="${esc(p.a)}" title="Open the courier's page. The number is copied too.">Track ↗</a>` : '');
  /** All about a parcel as plain text, for WhatsApp. o: { name, id, mobile, no, classes, total } */
  function csText(o, p) {
    const one = (x) => [`Courier: ${x.c || '—'}`, x.a ? `Tracking no.: ${x.a}` : '', x.d ? `Sent: ${csDay(x.d)}` : '', `Status: ${x.l}`, x.a ? `Track: ${trackingUrl(x.c, x.a)}` : ''].filter(Boolean);
    return ['*Parcel details*', `Name: ${o.name || '—'}${o.id ? ` (ID ${o.id})` : ''}`, o.mobile ? `Mobile: ${o.mobile}` : '', o.no ? `Request no.: ${o.no}` : '', o.total ? `Tags: ${fmt(o.total)}${o.classes ? ` (${o.classes})` : ''}` : '',
      ...[p, ...(p.x || [])].flatMap((x, i, all) => [...(all.length > 1 ? ['', `Parcel ${i + 1} of ${all.length}`] : []), ...one(x)])].filter((x, i, a) => x || (i && a[i + 1])).join('\n');
  }
  const csCopy = (text, cls, label) => `<button type="button" class="${cls}" data-copy="${esc(text)}">${label}</button>`;
  /** Employee link: the box in a request card */
  function csEmployeeHtml(s) {
    const p = s.parcel; if (!p) return '';
    const o = { name: s.agentName, id: s.agentId, mobile: s.mobile, no: s.no, total: s.total, classes: (s.classes || []).filter((c) => num(c.approved)).map((c) => `${c.cls} ${fmt(c.approved)}`).join(', ') };
    if (p.s === 'missing') return `<div class="cs-box cs-emp"><div class="cs-top"><b>🚚 ${esc(p.c || 'Courier')}</b>${csBadge({ ...p, s: 'none' }, 'Sent, tracking no. coming soon')}</div></div>`;
    return `<div class="cs-box cs-emp">${[p, ...(p.x || [])].map((x) => `<div class="cs-one"><div class="cs-top"><b>🚚 ${esc(x.c)}</b>${csBadge(x)}</div>
      <dl><dt>Name</dt><dd>${esc(o.name || '—')}</dd>${o.mobile ? `<dt>Mobile</dt><dd><a href="tel:${esc(o.mobile)}">${esc(o.mobile)}</a></dd>` : ''}<dt>Tracking no.</dt><dd><span class="mono">${esc(x.a || '—')}</span>${x.a ? ` ${csCopy(x.a, 'cp-btn', '📋').replace('<button', '<button title="Copy tracking number" aria-label="Copy tracking number"')}` : ''}</dd>${x.d ? `<dt>Sent</dt><dd>${esc(csDay(x.d))}</dd>` : ''}</dl>
      ${(p.x || []).length ? `<div class="cs-acts">${csTrack(x, 'btn small primary')}</div>` : ''}</div>`).join('')}
      <div class="cs-acts">${(p.x || []).length ? '' : csTrack(p, 'btn small primary')}${csCopy(csText(o, p), 'btn small', '📋 Copy details')}</div></div>`;
  }
  const csOf = (dr) => (state.parcels || {})[dr.req.id] || null;
  const csAbout = (dr) => ({ name: dr.agent.name, id: resolvedAgentId(dr.agent), mobile: csTen(dr.contact.mobile), no: dr.req.no, total: dr.total, classes: dr.rows.filter((x) => num(x.approved)).map((x) => `${x.cls} ${fmt(x.approved)}`).join(', ') });
  const csWaiting = (r) => !state.parcelsAt && state.reqLoaded && r.status === 'dispatched' && Date.now() - Date.parse(r.dispatchedAt || r.updatedAt || r.at || 0) < 14 * 864e5;
  /** Admin list: one line under the request */
  function csLineHtml(dr) {
    const p = csOf(dr); if (!p) return csWaiting(dr.req) ? '<div class="cs-line"><span class="badge gray cs-badge">Checking the courier sheets…</span></div>' : '';
    return `<div class="cs-line"><b>🚚 ${esc(p.c || 'Courier')}</b>${csBadge(p)}<span class="cs-sp"></span>${p.a ? `<b class="mono">${esc(p.a)}</b> ${csCopy(p.a, 'cp-btn', '📋').replace('<button', '<button title="Copy tracking number" aria-label="Copy tracking number"')} ${csTrack(p)}` : `<button type="button" class="cs-link" data-ix-op="trackno" data-key="${esc(dr.key)}">Enter tracking no.</button>`}${(p.x || []).length ? `<span class="badge ${esc(p.x[0].t)} cs-badge">+${p.x.length} more: ${esc(p.x[0].l)}</span>` : ''}</div>`;
  }
  /** Admin detail panel: everything about the parcel */
  function csDetailHtml(dr) {
    const p = csOf(dr); if (!p) return csWaiting(dr.req) ? '<section class="cs-box cs-adm"><div class="cs-top"><b>🚚 Courier status</b><span class="badge gray cs-badge">Checking the courier sheets…</span></div></section>' : '';
    const o = csAbout(dr), text = csText(o, p), seen = state.parcelsAt ? new Date(state.parcelsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : '';
    const by = p.by === 'mobile' ? `Mobile number, ${p.sh} sheet` : p.by === 'name' ? `Name and pincode, ${p.sh} sheet` : p.by === 'hand' ? (p.sh ? `Number typed by you, ${p.sh} sheet` : 'Number typed by you') : '';
    return `<section class="cs-box cs-adm"><div class="cs-top"><b>🚚 Courier status</b>${csBadge(p)}</div>
      <dl><dt>Name</dt><dd>${esc(o.name)}</dd>${o.mobile ? `<dt>Mobile</dt><dd>${esc(o.mobile)}</dd>` : ''}${[p, ...(p.x || [])].map((x) => `<dt>Courier</dt><dd>${esc(x.c || '—')}${x === p ? '' : ` ${csBadge(x)}`}</dd>${x.a ? `<dt>Tracking no.</dt><dd><span class="mono">${esc(x.a)}</span> ${csCopy(x.a, 'cp-btn', '📋')} ${csTrack(x)}</dd>` : ''}`).join('')}
      ${p.d ? `<dt>Sent</dt><dd>${esc(csDay(p.d))}</dd>` : ''}${p.pl ? `<dt>Place</dt><dd>${esc(p.pl)}</dd>` : ''}${by ? `<dt>Found by</dt><dd>${esc(by)}</dd>` : ''}${seen ? `<dt>Last checked</dt><dd>Today, ${esc(seen)}</dd>` : ''}</dl>
      ${p.s === 'missing' ? '<p>This mobile number is in neither courier sheet. It is checked again by itself, or type the tracking number below.</p>' : ''}
      <div class="cs-acts">${csCopy(text, 'btn small primary', '📋 Copy full details')}${o.mobile ? `<a class="btn small" target="_blank" rel="noopener" href="${esc(U.waLink(text, o.mobile))}">💬 WhatsApp agent</a>` : ''}${p.s === 'missing' ? `<button type="button" class="btn small" data-ix-op="trackno" data-key="${esc(dr.key)}">Enter tracking no.</button>` : ''}</div></section>`;
  }
  if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('[data-cs-track]'); if (a && U.copyText) Promise.resolve(U.copyText(a.dataset.csTrack)).then(() => U.toast(`📋 ${a.dataset.csTrack} copied`, 'ok')).catch(() => {}); });
  // ---- 📋 v3.125.1067 — Tag Request and My requests as one table: light header, everything centred, total on top of the class-wise tags ----
  const rqDash = '<span class="rq-dash">—</span>';
  /** Tags cell: the total on top, then one line per class */
  function rqTagsHtml(total, list, extra) {
    const L = (list || []).filter((x) => num(x.qty) > 0);
    return `<div class="rq-tags"><b class="rq-total">${fmt(total)}</b>${L.length ? `<div class="rq-cls">${L.map((x) => `<span><b class="npci-chip" data-vc="${esc(String(x.cls).toLowerCase())}">${esc(String(x.cls).toUpperCase() === 'VC4' ? 'VC4/VC20' : x.cls)}</b><i>${fmt(x.qty)}</i></span>`).join('')}</div>` : ''}${extra || ''}</div>`;
  }
  const rqTrack = (x) => (x && x.a ? `<div class="rq-awb"><span class="mono">${esc(x.a)}</span>${csCopy(x.a, 'cp-btn', '📋').replace('<button', '<button title="Copy tracking number" aria-label="Copy tracking number"')}</div>` : '');
  /** courier · tracking · sent · courier status cells of a request; p = its parcel (or null) */
  function rqCourierCells(st, courier, p, waitText, when) {
    const all = p && p.a ? [p, ...(p.x || [])] : [];
    const cr = (p && p.c) || courier;
    // v3.125.1072 — while the courier sheets are still being read, say so in every courier cell instead of "—"
    const sheetsAt = isPublic() ? Number((state.employeeSummary || {}).parcelsAt) || 0 : Number(state.parcelsAt) || 0;
    const known = isPublic() ? !!state.employeeSummary : !!state.reqLoaded, recent = !when || Date.now() - Date.parse(when) < 30 * 864e5;
    if (!p && st === 'dispatched' && known && !sheetsAt && recent) { const w = '<span class="rq-wait">Checking courier sheets…</span>'; return { courier: cr ? `<b>${esc(cr)}</b>` : w, track: w, sent: rqDash, status: w }; }
    const checked = sheetsAt ? new Date(sheetsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
    const status = p ? `<div class="rq-stack">${(p.a || p.s === 'missing' ? [p, ...(p.x || [])] : [p]).map((x) => csBadge(x, p.s === 'missing' && waitText ? waitText : '')).join('')}</div>` : st === 'approved' ? '<span class="badge gray cs-badge">Not sent yet</span>' : st === 'dispatched' && recent && sheetsAt ? `<span class="rq-miss">Not in the courier sheets yet<small>checked ${esc(checked)}</small></span>` : rqDash;
    return { courier: cr ? `<b>${esc(cr)}</b>` : rqDash, track: all.length ? all.map(rqTrack).join('') : rqDash, sent: p && p.d ? esc(csDay(p.d).replace(/ \d{4}$/, '')) : rqDash, status };
  }
  const rqCell = (label, html, cls) => `<td data-l="${esc(label)}"${cls ? ` class="${cls}"` : ''}>${html}</td>`;
  const rqHead = (cols) => `<thead><tr>${cols.map((c) => (typeof c === 'string' ? `<th scope="col">${esc(c)}</th>` : `<th scope="col" class="${c[1]}">${c[0]}</th>`)).join('')}</tr></thead>`;
  /** Employee link: the requests as one table */
  function statusTableHtml(list) {
    const cols = ['No.', 'Date', 'Agent', 'Mobile', 'Tags', 'Status', 'Courier', 'Tracking no.', 'Sent', 'Courier status', 'Action'];
    const rows = list.map((s) => {
      const v = STATUS[s.status] || STATUS.pending, p = s.parcel || null, st = s.status || 'pending';
      const cls = (s.classes || []).map((c) => ({ cls: c.cls, qty: num(c.approved) || (st === 'pending' ? num(c.requested) : 0) }));
      const changed = (s.classes || []).some((c) => num(c.requested) !== num(c.approved)) && st !== 'pending' ? '<small class="rq-sub">admin changed the quantity</small>' : '';
      const isTag = (s.classes || []).length && hasItem('FASTag', s.itemName || 'FASTag');
      const c = rqCourierCells(st, s.courier, p, 'Sent, tracking no. coming soon', s.dispatchedAt || s.updatedAt || s.at);
      const o = { name: s.agentName, id: s.agentId, mobile: s.mobile, no: s.no, total: s.total, classes: cls.filter((x) => x.qty).map((x) => `${x.cls} ${fmt(x.qty)}`).join(', ') };
      const acts = [isPublic() && st === 'pending' && (s.classes || []).length ? `<button type="button" class="btn small primary" data-tr-edit="${esc(s.id)}">Edit</button>` : '',
        p && p.a ? csTrack(p, 'btn small primary') : '', p && p.a ? csCopy(csText(o, p), 'btn small', '📋 Copy details') : '',
        isPublic() && (s.classes || []).length && !(p && p.a) ? `<button type="button" class="btn small" data-tr-again="${esc(s.id)}">Request again</button>` : ''].filter(Boolean).join('');
      return `<tr class="tr-st-card st-${esc(st)}${repOf(s) ? ' rep' : ''}">
        <th scope="row" data-l="No.">#${esc(s.no || s.id)}</th>
        ${rqCell('Date', `<b>${esc(dateLabel(s.at))}</b><small class="rq-sub">${esc(timeLabelShort(s.at))}</small>`)}
        ${rqCell('Agent', `<b>${esc(s.agentName || '—')}</b>${s.agents > 1 ? `<small class="rq-sub">+${s.agents - 1} agents</small>` : ''}${s.agentId ? `<small class="rq-sub">ID ${esc(s.agentId)}</small>` : ''}`)}
        ${rqCell('Mobile', s.mobile ? `<a class="rq-mob" href="tel:${esc(s.mobile)}">${esc(s.mobile)}</a>` : rqDash)}
        ${rqCell('Tags', (isTag ? rqTagsHtml(s.total, cls, changed) : `<b>${esc(itemLabel(s.itemName))}</b>`) + repBadgeHtml(s))}
        ${rqCell('Status', `<span class="badge ${v.tone}">${v.label}</span>${s.adminNote ? `<small class="rq-sub rq-note" title="${esc(s.adminNote)}">Note: ${esc(String(s.adminNote).slice(0, 60))}</small>` : ''}`)}
        ${rqCell('Courier', c.courier)}${rqCell('Tracking no.', c.track)}${rqCell('Sent', c.sent)}${rqCell('Courier status', c.status)}
        ${rqCell('Action', acts ? `<div class="rq-acts">${acts}</div>` : rqDash)}
      </tr>${isPublic() && st === 'pending' ? `<tr class="rq-edit"><td colspan="${cols.length}"><div class="tr-edit-host" data-tr-edit-host="${esc(s.id)}"></div></td></tr>` : ''}`;
    }).join('');
    return `<div class="rq-wrap"><table class="rq-tbl rq-emp">${rqHead(cols)}<tbody>${rows}</tbody></table></div>`;
  }
  function statusCardHtml(s) {
    const v = STATUS[s.status] || STATUS.pending;
    const at = STEPS.indexOf(s.status);
    const cls = (s.classes || []).map((c) => {
      const changed = num(c.requested) !== num(c.approved) && (s.status !== 'pending' || num(c.requested));
      return `<span class="tr-st-cls"><b>${esc(c.cls)}</b> ${changed ? `<s class="dim">${fmt(c.requested)}</s> → <b>${fmt(c.approved)}</b>` : fmt(c.approved)}${c.agent ? ` <small class="dim">${esc(c.agent)}</small>` : ''}</span>`;
    }).join('');
    const awbMatch = String(s.adminNote || '').match(/\b(?:awb|docket|tracking|cn|lr|no|#)?[:\s#]*([a-zA-Z0-9]{8,22})\b/i);
    const awb = awbMatch && /\d{4}/.test(awbMatch[1]) ? awbMatch[1] : '';
    const trackBtn = s.courier && awb ? `<a href="${esc(trackingUrl(s.courier, awb))}" target="_blank" rel="noopener" class="btn btn-xs" style="text-decoration:none;padding:2px 8px;font-size:11px;display:inline-flex;align-items:center;gap:4px">🚚 Track ${esc(s.courier)} (#${esc(awb)}) ↗</a>` : '';
    return `<div class="tr-st-card st-${esc(s.status || 'pending')}">
      <div class="tr-st-top"><b class="mono tr-st-no" title="Request No.">#${esc(s.no || s.id)}</b> <b class="tr-st-agent">${esc(s.agentName || '—')}</b>${s.agents > 1 ? `<small class="dim"> +${s.agents - 1} agents</small>` : ''} <span class="badge ${v.tone}">${v.label}</span><span class="tr-st-total"><b>${fmt(s.total)}</b> tags</span></div>
      ${cls ? `<div class="tr-st-classes">${cls}</div>` : ''}
      ${s.parcel ? csEmployeeHtml(s) : s.courier ? `<div class="small" style="margin-top:4px;display:flex;align-items:center;flex-wrap:wrap;gap:8px"><span>🚚 Courier: <b>${esc(s.courier)}</b>${s.status === 'dispatched' ? '' : ' <span class="dim">(it will be sent by this courier)</span>'}</span>${trackBtn}</div>` : ''}
      <div class="dim small">📅 ${esc(longDate(s.at))} · ${esc(ago(s.at))} · 📦 Items: <b>${esc(itemLabel(s.itemName))}</b>${s.employeeName ? ` · 👤 employee: ${esc(s.employeeName)}` : (s.byName ? ` · 👤 entry: ${esc(s.byName)}` : '')} ${s.no ? '' : ` · <span class="mono">${esc(s.id)}</span>`}${s.sheetSynced ? ' · 📗 sheet entry' : ''}</div>
      ${s.adminNote ? `<div class="notice green" style="margin-top:8px">💬 Admin note: ${esc(s.adminNote)}</div>` : ''}
      ${isPublic() && (s.classes || []).length ? `<div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${(s.status || 'pending') === 'pending' ? `<button type="button" class="btn small primary" data-tr-edit="${esc(s.id)}" title="Change the quantity of the pending request">✏️ Edit</button>` : ''}<button type="button" class="btn small" data-tr-again="${esc(s.id)}" title="Fill the form again with this request's agent and quantities">🔁 Request again</button></div>
      <div class="tr-edit-host" data-tr-edit-host="${esc(s.id)}"></div>` : ''}
    </div>`;
  }
  /** 🔁 v221 — purani request ke agent + qty se form bharo (mobile / address address-book se auto-fill). */
  async function repeatRequest(s) {
    const groups = new Map();
    (s.classes || []).forEach((c) => {
      const name = clean(c.agent || s.agentName);
      const cls = String(c.cls || '').toUpperCase();
      const q = Math.max(0, Math.round(num(c.approved) || num(c.requested)));
      if (!name || !CLASS_LIST.includes(cls) || !q) return;
      const g = groups.get(name) || {}; g[cls] = String(q); groups.set(name, g);
    });
    if (!groups.size) { U.toast('No class-wise quantities found in this request', 'warn'); return; }
    try { await withTimeout(initIndex(), 4000); } catch { /* index optional */ }
    addFastag();
    const rows = [];
    groups.forEach((q, name) => {
      const row = newRow({ name });
      Object.assign(row.q, q);
      const rec = exactAgent(row);
      if (rec) {
        row.agentId = rec.agentId || ''; row.name = rec.name; row.tl = rec.tlName; row.channel = rec.channel; row.isTl = !!rec.isTl;
        const saved = agentBook()[`${rec.channel}|${norm(rec.name)}`];
        if (saved) { row.mobile = saved.mobile || ''; row.address = saved.address || ''; row.pincode = saved.pincode || ''; row.fromBook = !!(saved.mobile || saved.address); }
      }
      rows.push(row);
    });
    state.rows = rows.slice(0, 20);
    state.errs = {}; state.dupAcked = {}; state.dup = { list: [], force: false, busy: false };
    state.courier = ''; state.step = 1; state.view = 'form'; state.done = null;
    renderRoot();
    state.rows.forEach((r) => suggestHistoricalContact(r));
    U.toast(`🔁 Form filled from ${s.id} — please check quantities and address`, 'ok');
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch { /* ignore */ }
  }
  function employeeStatusPage(summary, filter, requestedPage) {
    const requests = Array.isArray(summary && summary.requests) ? summary.requests : [];
    const selected = EMPLOYEE_STATUS_FILTERS.some((x) => x.key === filter) ? filter : 'all';
    const filtered = selected === 'all' ? requests : requests.filter((r) => String(r && r.status || 'pending').toLowerCase() === selected);
    const total = filtered.length;
    const pageCount = Math.ceil(total / EMPLOYEE_STATUS_PAGE_SIZE);
    const lastPage = Math.max(1, pageCount);
    const pageNum = Math.max(1, Number.parseInt(requestedPage, 10) || 1);
    const page = Math.min(pageNum, lastPage);
    const start = total ? (page - 1) * EMPLOYEE_STATUS_PAGE_SIZE + 1 : 0;
    const end = Math.min(page * EMPLOYEE_STATUS_PAGE_SIZE, total);
    return {
      filter: selected, page, pageSize: EMPLOYEE_STATUS_PAGE_SIZE, pageCount, total, start, end,
      requests: filtered.slice((page - 1) * EMPLOYEE_STATUS_PAGE_SIZE, page * EMPLOYEE_STATUS_PAGE_SIZE)
    };
  }
  function employeeStatusCount(summary, filter) {
    const config = EMPLOYEE_STATUS_FILTERS.find((x) => x.key === filter) || EMPLOYEE_STATUS_FILTERS[0];
    const raw = summary && summary[config.count];
    if (raw !== undefined && Number.isFinite(Number(raw))) return Math.max(0, Number(raw));
    const requests = Array.isArray(summary && summary.requests) ? summary.requests : [];
    return filter === 'all' ? requests.length : requests.filter((r) => String(r && r.status || 'pending').toLowerCase() === filter).length;
  }
  function employeeStatusFiltersHtml(summary, selected) {
    return `<div class="tr-emp-filters" role="group" aria-label="My requests, by status">${EMPLOYEE_STATUS_FILTERS.map((item) => {
      const active = item.key === selected;
      return `<button type="button" class="tr-emp-filter tr-emp-filter-${item.key}${active ? ' on' : ''}" data-tr-emp-filter="${item.key}" aria-pressed="${active}"><span>${item.label}</span><b>${fmt(employeeStatusCount(summary, item.key))}</b></button>`;
    }).join('')}</div>`;
  }
  function employeeStatusHistoryHtml(summary, filter, requestedPage) {
    const page = employeeStatusPage(summary, filter, requestedPage);
    const requests = page.requests.length
      ? statusTableHtml(page.requests)
      : `<div class="tr-status-out">${page.total ? 'Is status me koi request nahi mili.' : 'Abhi tak koi request nahi mili.'}</div>`;
    const pageCount = page.pageCount || 1;
    const html = `<div class="tr-emp-history">
      ${employeeStatusFiltersHtml(summary, page.filter)}
      <div class="tr-emp-history-head"><span>📋 Request history · nayi request sabse upar</span><b>${fmt(page.start)}–${fmt(page.end)} / ${fmt(page.total)}</b></div>
      ${requests}
      <nav class="tr-emp-pagination" aria-label="Request pages">
        <button type="button" class="btn small" data-tr-emp-page="prev" ${page.page <= 1 ? 'disabled' : ''}>← Previous</button>
        <span>Page ${fmt(page.page)} of ${fmt(pageCount)}</span>
        <button type="button" class="btn small" data-tr-emp-page="next" ${page.page >= page.pageCount ? 'disabled' : ''}>Next →</button>
      </nav>
    </div>`;
    return { ...page, html };
  }
  /** 👤 Meri requests ka andar ka hissa — Status tab (poora card) aur Form tab (collapsed panel) dono isi ko
   *  use karte hain, taaki filter/paging ek hi jagah se chale aur dono par same dikhe.
   *  `compact` = Form tab ka panel (title summary me pehle is from, isliye andar sirf ↻ Refresh). */
  function employeeHistoryInnerHtml(compact) {
    if (!isPublic()) return '';   // shared employee link: token optional, all link requests are visible
    const refresh = '<button class="btn small" data-tr-emp-refresh>↻ Refresh</button>';
    if (!state.employeeSummary) {
      return `<div class="tr-es-head">${compact ? '<div></div>' : '<div><b>👤 My requests</b><small class="dim">Aapki bheji hui requests ka status yahan dikhega.</small></div>'}${refresh}</div><div class="dim small">Loading request history…</div>`;
    }
    const summary = state.employeeSummary;
    const history = employeeStatusHistoryHtml(summary, state.employeeHistoryFilter, state.employeeHistoryPage);
    state.employeeHistoryFilter = history.filter;
    state.employeeHistoryPage = history.page;
    return `<div class="tr-es-head">${compact ? '<div></div>' : '<div><b>👤 All my requests</b><small class="dim">All / status par click karke request dekhein.</small></div>'}${refresh}</div>
      <div class="tr-es-tags"><span>🏷️ Requested tags <b>${fmt(summary.requestedTags || 0)}</b></span><span>✅ Approved tags <b>${fmt(summary.approvedTags || 0)}</b></span></div>
      ${history.html}`;
  }
  function employeeSummaryHtml() {
    const inner = employeeHistoryInnerHtml(false);
    return inner ? `<div class="tr-employee-summary">${inner}</div>` : '';
  }
  /** Form tab ke collapsed panel ki summary line — counts band panel me bhi dikhte hain, taaki employee ko
   *  pata chale ki uski kitni request kis status me hai (ek click me poori list). */
  function employeeHistoryChipsHtml(summary) {
    if (!summary) return '<span class="tr-emp-chips-loading dim">loading…</span>';
    return EMPLOYEE_STATUS_FILTERS.map((item) =>
      `<span class="tr-emp-chip tr-emp-chip-${item.key}">${item.label} <b>${fmt(employeeStatusCount(summary, item.key))}</b></span>`).join('');
  }
  /** 📝 Form tab par bhi "👤 Meri requests" — employee link kholte hi wahi page par (Status tab kholna nahi padta).
   *  Collapsed, kyunki form upar hi rehna chahiye; counts summary me dikhte hain. */
  function employeeHistoryPanelHtml() {
    if (!isPublic()) return '';
    const summary = state.employeeSummary;
    return `<section class="card tr-emp-panel" id="tr-emp-history-panel"><details class="tr-emp-details"${state.employeeHistoryOpen ? ' open' : ''}>
        <summary><span class="tr-emp-sum"><b>👤 My requests</b>
            <small class="dim">Apni bheji hui saari requests — All / Pending / Approved / Dispatched / Rejected · 10-10 ke page</small></span>
          <span class="tr-emp-chips">${employeeHistoryChipsHtml(summary)}</span></summary>
        <div class="card-body"><div class="tr-employee-summary" data-tr-emp-body>${employeeHistoryInnerHtml(true)}</div></div>
      </details></section>`;
  }
  /** 👤 Meri requests ke controls (↻ Refresh · status filter · ← Previous / Next →).
   *  `repaint` = kya dobara banana hai: Status tab poora view, Form tab sirf panel (form ka focus na toote). */
  function bindEmployeeHistory(scope, repaint) {
    if (!scope || !scope.querySelectorAll) return;
    const refresh = scope.querySelector('[data-tr-emp-refresh]');
    if (refresh) refresh.addEventListener('click', () => {
      if (!isPublic()) return;
      state.employeeSummary = null;
      repaint();
      loadEmployeeSummary(true).then(() => { if (rootEl && rootEl.isConnected) repaint(); });
    });
    scope.querySelectorAll('[data-tr-again]').forEach((button) => button.addEventListener('click', () => {
      const id = button.dataset.trAgain;
      const pool = [].concat((state.employeeSummary && state.employeeSummary.requests) || [], (state.status && state.status.list) || []);
      const s = pool.find((x) => x && x.id === id);
      if (s) repeatRequest(s);
    }));
    // ✏️ v3.125.55 — Pending request ko employee khud edit kar sakta hai (class-wise qty).
    scope.querySelectorAll('[data-tr-edit]').forEach((button) => button.addEventListener('click', () => {
      const id = button.dataset.trEdit;
      const pool = [].concat((state.employeeSummary && state.employeeSummary.requests) || [], (state.status && state.status.list) || []);
      const s = pool.find((x) => x && x.id === id);
      const host = scope.querySelector(`[data-tr-edit-host="${CSS && CSS.escape ? CSS.escape(id) : id}"]`);
      if (!s || !host) return;
      if (host.innerHTML) { host.innerHTML = ''; return; }
      const have = new Map((s.classes || []).map((c) => [String(c.cls).toUpperCase(), num(c.requested) || num(c.approved)]));
      const list = [...new Set([...have.keys(), ...CLASS_LIST])];
      host.innerHTML = `<div class="tr-edit-box" style="margin-top:8px;padding:10px;border:1px dashed var(--line,#cbd5e1);border-radius:10px">
        <div class="small" style="margin-bottom:6px"><b>✏️ Quantity badlo</b> <span class="dim">(0 = class hatao)</span></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">${list.map((c) => `<label class="small" style="display:flex;flex-direction:column;gap:2px;min-width:70px"><b>${esc(c)}</b><input class="input" type="number" min="0" max="5000" inputmode="numeric" data-tr-edit-cls="${esc(c)}" value="${have.has(c) ? esc(have.get(c)) : ''}" placeholder="0" style="width:80px"></label>`).join('')}</div>
        <div style="margin-top:8px;display:flex;gap:6px"><button type="button" class="btn small primary" data-tr-edit-save>💾 Save</button><button type="button" class="btn small" data-tr-edit-cancel>Cancel</button><span class="dim small" data-tr-edit-msg></span></div></div>`;
      host.querySelector('[data-tr-edit-cancel]').addEventListener('click', () => { host.innerHTML = ''; });
      host.querySelector('[data-tr-edit-save]').addEventListener('click', async (ev) => {
        const btn = ev.currentTarget, msg = host.querySelector('[data-tr-edit-msg]');
        const classQty = {};
        host.querySelectorAll('[data-tr-edit-cls]').forEach((inp) => { const v = String(inp.value || '').trim(); if (v !== '' || have.has(inp.dataset.trEditCls)) classQty[inp.dataset.trEditCls] = Math.max(0, Math.round(num(v))); });
        if (!Object.values(classQty).some((v) => v > 0)) { msg.textContent = 'Enter quantity in at least one class.'; return; }
        btn.disabled = true; msg.textContent = 'Saving…';
        try {
          await publicApi('/api/public/tag-request/edit', 'POST', { id, classQty, editedBy: (state.employee && state.employee.name) || '' });
          U.toast('✅ Request updated', 'ok');
          state.employeeSummary = null;
          await loadEmployeeSummary(true);
          repaint();
        } catch (err) { btn.disabled = false; msg.textContent = '⚠️ ' + ((err && err.message) || err); }
      });
    }));
    scope.querySelectorAll('[data-tr-emp-filter]').forEach((button) => button.addEventListener('click', () => {
      state.employeeHistoryFilter = button.dataset.trEmpFilter || 'all';
      state.employeeHistoryPage = 1;
      repaint();
    }));
    scope.querySelectorAll('[data-tr-emp-page]').forEach((button) => button.addEventListener('click', () => {
      if (button.disabled) return;
      const delta = button.dataset.trEmpPage === 'next' ? 1 : -1;
      state.employeeHistoryPage = Math.max(1, state.employeeHistoryPage + delta);
      repaint();
    }));
  }
  /** Form tab: sirf panel ko dobara banao — form ke inputs/focus ko chhue bina. */
  function repaintEmployeePanel() {
    if (!rootEl || !rootEl.querySelector) return;
    const panel = rootEl.querySelector('#tr-emp-history-panel');
    if (!panel) return;
    const open = panel.querySelector('details');
    if (open) state.employeeHistoryOpen = !!open.open; // user ne khola/band kiya — wahi rakho
    const wrap = document.createElement('div');
    wrap.innerHTML = employeeHistoryPanelHtml();
    const fresh = wrap.firstElementChild;
    if (!fresh || !panel.replaceWith) return;
    panel.replaceWith(fresh);
    bindEmployeePanel(fresh);
  }
  function bindEmployeePanel(panel) {
    if (!panel) return;
    const d = panel.querySelector('details');
    if (d) d.addEventListener('toggle', () => { state.employeeHistoryOpen = !!d.open; });
    bindEmployeeHistory(panel, repaintEmployeePanel);
  }
  /** Form khulte hi ek baar history le aao (token ho tabhi) — Status tab jaane ki zaroorat nahi. */
  function ensureEmployeeSummaryLoaded(repaint) {
    if (!isPublic()) return;
    if (state.employeeSummary || state.employeeSummaryPromise) return;
    loadEmployeeSummary().then(() => { if (rootEl && rootEl.isConnected && state.view === 'form') repaint(); });
  }
  function renderPublicEmployeeRequests() {
    const body = bodyEl();
    if (!body) return;
    if (!state.employeeSummary) {
      body.innerHTML = `<section class="card tr-employee-summary">
        <div class="card-head"><h3>👤 My requests</h3><button class="btn small" data-tr-emp-refresh>↻ Refresh</button></div>
        <div class="card-body"><div class="dim">Loading request history…</div></div>
      </section>`;
      bindEmployeeHistory(body, renderPublicEmployeeRequests);
      loadEmployeeSummary().then(() => { if (rootEl && rootEl.isConnected && state.view === 'requests') renderPublicEmployeeRequests(); });
      return;
    }
    const summary = state.employeeSummary;
    const history = employeeStatusHistoryHtml(summary, state.employeeHistoryFilter, state.employeeHistoryPage);
    state.employeeHistoryFilter = history.filter;
    state.employeeHistoryPage = history.page;
    body.innerHTML = `<section class="card tr-employee-summary">
      <div class="card-head"><h3>👤 My requests</h3>
        <div class="card-right dim">Total <b>${fmt(summary.totalRequests || 0)}</b> · Requested <b>${fmt(summary.requestedTags || 0)}</b> · Approved <b>${fmt(summary.approvedTags || 0)}</b></div>
      </div>
      <div class="card-body">
        <div class="tr-es-head"><div><b>📋 All employee-link requests</b><small class="dim">Same Employee Link se aayi sabhi requests · nayi request sabse upar</small></div><button class="btn small" data-tr-emp-refresh>↻ Refresh</button></div>
        <div class="tr-es-tags"><span>🏷️ Requested tags <b>${fmt(summary.requestedTags || 0)}</b></span><span>✅ Approved tags <b>${fmt(summary.approvedTags || 0)}</b></span></div>
        ${history.html}
      </div>
    </section>`;
    bindEmployeeHistory(body, renderPublicEmployeeRequests);
  }

  function renderStatus() {
    const body = bodyEl();
    if (!body) return;
    const st = state.status;
    const list = st.list;
    body.innerHTML = `<section class="card tr-status-card"><div class="card-head"><h3>🔎 Request status</h3>
        <div class="card-right dim">Enter the agent mobile number (given in the request) or the Request ID</div></div>
      <div class="card-body">
        ${employeeSummaryHtml()}
        <div class="tr-status-row">
          <input class="input" id="tr-status-id" inputmode="tel" autocomplete="off" placeholder="Agent mobile (10 digit) ya Request ID" value="${esc(st.q || '')}">
          <button class="btn primary" data-tr-act="find" ${st.busy ? 'disabled' : ''}>${st.busy ? '⏳ Searching…' : '🔎 View status'}</button>
        </div>
        ${st.err ? `<div class="notice amber" style="margin-top:10px">⚠️ ${esc(st.err)}</div>` : ''}
        ${list ? (list.length
          ? `<p class="dim small" style="margin:12px 0 6px">${fmt(list.length)} requests found${st.searched ? ` · ${esc(st.searched)}` : ''} (newest first)</p>${statusTableHtml(list)}`
          : `<div class="tr-status-out" style="margin-top:12px">No request found for this number. Enter the same mobile number you gave for the agent while raising the request — or try the Request ID.</div>`) : ''}
      </div></section>`;
    // 👤 Meri requests ke controls — wahi shared binder jo Form tab ka panel use karta hai.
    bindEmployeeHistory(body, renderStatus);
    if (isPublic() && !state.employeeSummary && !state.employeeSummaryPromise) loadEmployeeSummary().then(() => {
      if (rootEl && rootEl.isConnected && state.view === 'status') renderStatus();
    });
    const find = () => {
      const inp = body.querySelector('#tr-status-id');
      const q = String((inp && inp.value) || '').trim();
      st.q = q;
      const d = digits(q);
      const cleanId = q.replace(/^#/, '').trim();
      let path = '';
      if (d.length >= 10 && d.length <= 13 && /^[\d+\s-]+$/.test(q)) path = `/api/public/tag-request/status?mobile=${encodeURIComponent(d)}`;
      else if (/^\d{1,7}$/.test(cleanId) || /^tagreq/i.test(cleanId) || cleanId.length >= 4) path = `/api/public/tag-request/status?id=${encodeURIComponent(cleanId)}`;
      if (!path) { st.err = 'Enter the agent 10-digit mobile number or the Request number.'; st.list = null; renderStatus(); return; }
      st.busy = true; st.err = ''; renderStatus();
      publicApi(path).then((out) => {
        st.list = out && Array.isArray(out.requests) ? out.requests : (out && out.request ? [out.request] : []);
        st.searched = out && out.mobile ? `📱 ${out.mobile}` : '';
      }).catch((err) => { st.list = null; st.err = (err && err.message) || 'Status not found'; })
        .finally(() => { st.busy = false; renderStatus(); });
    };
    const btn = body.querySelector('[data-tr-act="find"]');
    if (btn) btn.addEventListener('click', find);
    const inp = body.querySelector('#tr-status-id');
    if (inp) inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') find(); });
    // Done screen / duplicate card se aaye → seedha search
    if (st.q && !st.list && !st.busy && !st.err && !st.searched && st.autoDone !== st.q) { st.autoDone = st.q; find(); }
  }

  // ---- 📥 requests table (admin / apni) — har agent ki request EK ROW me ------------------------------
  let requestsPromise = null, reqClock = 0;
  const reqTouched = new Map();   // request id → when it was changed on this screen
  /** v3.125.1105 — each request once, and a list asked for before a click never puts the old status back (the row jumped back and forth). */
  function freshRequests(list, askedAt) {
    const mine = new Map(state.requests.map((r) => [r.id, r])), seen = new Set(), out = [];
    (Array.isArray(list) ? list : []).forEach((r) => {
      if (!r || seen.has(r.id)) return; seen.add(r.id);
      const keep = mine.get(r.id) && (reqMutationSeq.has(r.id) || (reqTouched.get(r.id) || 0) > askedAt);
      out.push(keep ? mine.get(r.id) : r);
    });
    return out;
  }
  function loadRequests(force) {
    if (!force && state.reqLoaded && Date.now() - state.requestsAt < 30e3) return Promise.resolve(state.requests);
    if (requestsPromise) return requestsPromise;
    const askedAt = ++reqClock;
    requestsPromise = FF.auth.api('/api/tag-requests').then((out) => {
      state.requests = freshRequests(out && out.requests, askedAt);
      state.recoveryInfo = out && out.recovery ? out.recovery : null;
      state.parcels = (out && out.parcels) || {}; state.parcelsAt = (out && out.parcelsAt) || 0; state.idle = Array.isArray(out && out.idle) ? out.idle : []; if (isAdmin()) loadCC();
      state.requestsAt = Date.now(); state.reqLoaded = true; state.reqError = '';
      return state.requests;
    }).catch((err) => { console.warn('tag requests:', err && err.message); state.reqError = (err && err.message) || 'load fail'; state.reqLoaded = true; return state.requests; }).finally(() => { requestsPromise = null; });
    return requestsPromise;
  }
  const statusOf = (r) => STATUS[r.status] || STATUS.pending;
  /** Server (tagAgentKeyOf) ke saath bilkul same — purani multi-agent request me ek agent ki rows. */
  const agentKeyOf = (x) => `${x && x.channel === 'gv' ? 'gv' : 'ff'}|${String((x && x.agentId) || '').trim() ? `id:${String(x.agentId).trim()}` : `n:${String((x && x.agentName) || '').trim().toLowerCase().replace(/\s+/g, ' ')}`}`;
  /** APS00001 / 000222 = a GV agent (same rule as the server). */
  const isGvId = (id) => /^(?:(?:APS|WL)[\s-]?\d+|0\d{4,5})$/i.test(String(id == null ? '' : id).trim());
  /** Requests → table rows: v3.30 request = 1 row; purani multi-agent request = har agent ki row. */
  function displayRows(requests) {
    const out = [];
    (requests || []).forEach((r) => {
      const groups = new Map();
      (r.rows || []).forEach((x) => {
        const k = r.agent ? 'agent' : agentKeyOf(x);
        const g = groups.get(k) || { agentKey: r.agent ? '' : k, rows: [] };
        g.rows.push(x); groups.set(k, g);
      });
      if (!groups.size) groups.set('none', { agentKey: '', rows: [] });
      const siblings = groups.size;
      groups.forEach((g, k) => {
        const first = g.rows[0] || {};
        const a = r.agent || {};
        const rows = [...g.rows].sort((x, y) => clsRank(x.cls) - clsRank(y.cls));
        out.push({
          key: `${r.id}::${k}`, agentKey: siblings > 1 ? g.agentKey : '', req: r, rows, siblings,
          agent: {
            name: a.name || first.agentName || '—', agentId: a.agentId || first.agentId || '',
            tl: a.tl || (first.tl && first.tl !== '—' ? first.tl : ''), channel: (a.channel || first.channel) === 'gv' || isGvId(a.agentId || first.agentId) ? 'gv' : 'ff', unmatched: !!a.unmatched, kind: a.kind || 'agent', dispatchName: a.dispatchName || '', mapName: a.mapName || '', mapId: a.mapId || ''
          },
          contact: contactOf(r),
          total: rows.reduce((s, x) => s + num(x.approved), 0),
          requested: rows.reduce((s, x) => s + (x.requested === undefined || x.requested === null ? num(x.approved) : num(x.requested)), 0)
        });
      });
    });
    return out;
  }
  function filterRows(list) {
    const f = state.filter;
    const q = norm(f.q);
    const dq = digits(f.q);
    return list.filter((dr) => {
      if (f.status !== 'all' && (dr.req.status || 'pending') !== f.status) return false;
      if (isAdmin() && f.need && f.need !== 'all' && needOf(dr).key !== f.need) return false;
      const at = new Date(dr.req.at || 0).getTime();
      if (f.fromDate) { const from = new Date(f.fromDate + 'T00:00:00').getTime(); if (Number.isFinite(from) && at < from) return false; }
      if (f.toDate) { const to = new Date(f.toDate + 'T23:59:59.999').getTime(); if (Number.isFinite(to) && at > to) return false; }
      const channel = f.channel || 'both';
      if (isAdmin() && channel !== 'both' && dr.agent.channel !== channel) return false;
      if (isAdmin() && f.item && f.item !== 'all' && !hasItem(f.item, dr.req.itemName) && !(dr.req.itemReview && dr.req.itemReview[f.item === 'Matarial' ? 'mat' : f.item === 'Biomatric Device' ? 'bio' : 'x'])) return false;
      if (isAdmin() && f.rep && !repOf(dr.req)) return false;
      if (isAdmin() && (f.parcel || (f.pc && f.pc !== 'all'))) { const p = csOf(dr); if (!p) return false; if (f.parcel === 'idle' ? !pcIdle(dr) : (f.parcel && PC_GROUP(p) !== f.parcel)) return false; if (f.pc && f.pc !== 'all' && PC_COURIER(p) !== f.pc) return false; }
      if (!q) return true;
      const r = dr.req, e = r.employee || {};
      const hay = norm([dr.agent.name, dr.agent.agentId, dr.agent.tl, e.name, e.office, r.byName, dr.contact.name, dr.contact.address, dr.contact.pincode, r.id, r.note, r.adminNote].join(' '));
      if (hay.includes(q)) return true;
      return dq.length >= 3 && [dr.contact.mobile, e.mobile, dr.contact.pincode, dr.agent.agentId].some((v) => digits(v).includes(dq));
    });
  }
  /** Ek row ke metrics: live sheet data (admin) → submit wala snapshot → requested class rows. */
  function metricsFor(dr) {
    const rec = state.index ? lookupAgent(dr.agent) : null;
    if (rec) return { ...groupMetrics(rec), src: 'live' };
    const m = dr.req.metrics;
    if (m && dr.siblings === 1) return { ...m, days: num(m.days) || basisDays(dr.agent.channel), src: 'snap' };
    const g = emptyGroups();
    dr.rows.forEach((x) => { const k = groupOf(x.cls); g[k].stock += num(x.stock); g[k].last += num(x.last); g[k].cur += num(x.cur); });
    let ym = ymNow();
    try { ym = U.ymKey(new Date(dr.req.at)); } catch { /* keep */ }
    return { ...g, days: basisDays(dr.agent.channel), ym, src: 'rows' };
  }
  const SRC_TITLE = {
    live: 'Saved nightly sheet snapshot (see Last synced above)',
    snap: 'Snapshot from submit time (agent not found in nightly snapshot)',
    rows: 'Data of requested classes only (older request)'
  };
  /** Aligned label : value lines (VC4+VC20 / VC5+ …) — emoji nahi, seedha class text. */
  const grpLines = (items) => `<div class="tr-grp">${items.map(([k, v]) => `<span class="tr-grp-k">${esc(k)}</span><span class="tr-grp-v">${v}</span>`).join('')}</div>`;
  const subLine = (a, b, d) => grpLines([['VC4+VC20', fmt(a, d)], ['VC5+', fmt(b, d)]]);
  /** Growth = month-end projection vs last month (metricNumbers jaisa hi). */
  const growthFor = (cur, last, days, ym) => { const exp = U.projectMonthEnd(cur, days, ym); return last > 0 ? ((exp - last) / last) * 100 : (exp > 0 ? null : 0); };
  const growthTone = (g) => (g === null ? 'up' : g > 0.05 ? 'up' : g < -0.05 ? 'down' : 'flat');
  const growthVal = (g) => `<b class="tr-gv ${growthTone(g)}">${growthSmall(g)}</b>`;
  const growthHtml = (g) => (g === null ? '<span class="delta up">🆕 new</span>' : `<span class="delta ${g > 0.05 ? 'up' : g < -0.05 ? 'down' : 'flat'}">${g > 0.05 ? '▲ +' : g < -0.05 ? '▼ ' : ''}${fmt(g, 1)}%</span>`);
  const growthSmall = (g) => (g === null ? 'none last month' : `${g > 0 ? '+' : ''}${fmt(g, 0)}%`);
  /** Metric cells — admin rows also show both stock-adjusted and no-stock-deduction suggestions. */
  const CLASS_DETAIL_LIST = ['VC5', 'VC6', 'VC7', 'VC12', 'VC16'];   // v233 — VC6 chhoot raha tha · v3.86 — VC4 + VC20 ab ek hi chip (VC4/VC20)
  const CLASS_SHOWN = new Set(['VC4', 'VC20', ...CLASS_DETAIL_LIST]);
  function metricCellsHtml(dr) {
    const m = metricsFor(dr);
    const n = metricNumbers(m);
    const rec = state.index ? lookupAgent(dr.agent) : null;
    const classMetrics = (field) => CLASS_DETAIL_LIST.map((c) => {
      if (rec) {
        const d = classData(rec, c);
        return [c, num(d[field])];
      }
      const x = dr.rows.find((r) => String(r.cls || '').toUpperCase() === c);
      return [c, x ? num(x[field]) : 0];
    });
    /** Baaki classes (VC8, VC9 …) ke naam + count — "Other" me ab pata chalta hai konsi class hai. */
    const extraClasses = (field) => {
      const out = [];
      if (rec) {
        const src = (field === 'stock' ? rec.stock : field === 'last' ? rec.last : rec.cur) || {};
        Object.keys(src).forEach((c) => { const k = String(c).toUpperCase(); if (/^VC\d+/.test(k) && !CLASS_SHOWN.has(k) && num(src[c]) > 0) out.push([k, num(src[c])]); });
      } else {
        dr.rows.forEach((r) => { const k = String(r.cls || '').toUpperCase(); if (/^VC\d+/.test(k) && !CLASS_SHOWN.has(k) && num(r[field]) > 0) out.push([k, num(r[field])]); });
      }
      return out.sort((a, b) => b[1] - a[1]);
    };
    const exactRec = () => (!isPublic() && state.exact && rec ? (state.exact.get(`${rec.channel}|id:${rec.agentId}`) || state.exact.get(`${rec.channel}|n:${norm(rec.name)}`)) : null);
    /** v3.87 — class value (CLASS_LIST = REPORT/EIR; remaining CCH = EIR/extras; stock = exact StockDataa per class). */
    const cchVal = (c, field) => {
      if (field === 'stock') { const ex = exactRec(); if (ex && ex.cls && Object.keys(ex.cls).length) return num(ex.cls[c]); }
      if (rec) {
        if (CLASS_LIST.includes(c)) return num(classData(rec, c)[field]);
        const src = (field === 'stock' ? rec.stock : field === 'last' ? rec.last : rec.cur) || {};
        const eir = (field === 'last' ? rec.cchLast : field === 'cur' ? rec.cchCur : null) || {};
        return num(src[c]) || num(eir[c]);
      }
      const x = dr.rows.find((r) => String(r.cls || '').toUpperCase() === c);
      return x ? num(x[field]) : 0;
    };
    /** TVC group rows: {tvc,label,cch,stock,last,cur} — tvc 4 (VC4+VC20) = core numbers. */
    const tvcRows = () => (FF.config.tvcGroups || []).map((g) => {
      // StockDataa me TAG_CLASS = TVC code (4/5/6/…) — TVC ki apni class (VC6 …) hamesha group me judti hai.
      const cch = [...new Set([...(g.cch || []).map((v) => String(v).toUpperCase()), 'VC' + g.tvc])];
      const isCore = cch.length > 0 && cch.every((c) => c === 'VC4' || c === 'VC20');
      const o = { tvc: String(g.tvc), cch, isCore, label: isCore && String(g.tvc) === '4' ? 'VC4/VC20' : 'VC' + g.tvc };
      ['stock', 'last', 'cur'].forEach((f) => { o[f] = isCore ? num(n.core[f]) : cch.reduce((a, c) => a + cchVal(c, f), 0); });
      o.parts = (f) => cch.map((c) => [c, cchVal(c, f)]).filter(([, v]) => v > 0);
      return o;
    });
    const classLineHtml = (field) => {
      const tot = field === 'stock' ? num(n.total.stock) : field === 'last' ? num(n.total.last) : field === 'cur' ? num(n.total.cur) : 0;
      const rows = tvcRows();
      const used = new Set();
      let sum = 0;
      const list = rows.map((g) => {
        g.cch.forEach((c) => used.add(c));
        const val = g[field];
        sum += val;
        const tip = `TVC ${g.tvc} = ${g.cch.join(' + ')}${g.isCore ? '' : ' · ' + g.parts(field).map(([c, v]) => `${c} ${fmt(v)}`).join(' · ')}`;
        return `<span title="${esc(tip)}"><b>${esc(g.label)}</b> <strong>${fmt(val)}</strong></span>`;
      });
      const other = Math.max(0, tot - sum);
      let html = list.join('');
      if (other > 0) {
        const left = extraClasses(field).filter(([c]) => !used.has(c)).map(([c, v]) => `${c} ${fmt(v)}`).join(' · ');
        html += `<span title="${esc(left ? `TVC mapping me nahi: ${left}` : 'VC5+ (commercial) — class-wise split is not in the report, so the total is shown here')}"><b>${left ? 'Other' : 'VC5+'}</b> <strong>${fmt(other)}</strong></span>`;
      }
      return html;
    };
    /** 🎯 TVC-wise dispatch table: class · stock · MTD · kitne bhejne (after stock). */
    const suggestTableHtml = () => {
      const rows = tvcRows().map((g) => ({ g, p: U.suggestPair(g.cur / n.days, g.stock) })).filter(({ g, p }) => g.stock > 0 || g.cur > 0 || p.net > 0);
      if (!rows.length) return '';
      const body = rows.map(({ g, p }) => `<tr${p.net > 0 ? ' class="need"' : ''} title="${esc(`${g.label}: stock ${fmt(g.stock)} · MTD ${fmt(g.cur)} · without stock deduction ${fmt(p.gross)}`)}"><td>${esc(g.label)}</td><td>${fmt(g.stock)}</td><td>${fmt(g.cur)}</td><td><b>${p.net > 0 ? fmt(p.net) : '—'}</b></td></tr>`).join('');
      return `<table class="tr-sug-tbl"><thead><tr><th>TVC</th><th>Stock</th><th>MTD</th><th>Send</th></tr></thead><tbody>${body}</tbody></table>`;
    };
    const keys = ['stock', 'core', 'comm', 'last', 'cur', 'rate', 'exp', 'growth'];
    if (isAdmin()) keys.push('suggest');
    // Agent sheet not found in + koi snapshot nahi → "0" galat lagta (stock 0?) — "—" dikhao
    if (m.src === 'rows' && !n.total.stock && !n.total.last && !n.total.cur) {
      const title = dr.agent.unmatched ? 'Agent not found in sheet data (new agent?) — no stock/issuance data' : 'No data came with this request';
      return keys.map((k) => `<td class="num tr-m tr-m-none${k === 'suggest' ? ' tr-c-suggest' : ''}" data-tr-m="${k}" title="${esc(title)}">${k === 'stock' ? '<i class="tr-src rows"></i>' : ''}—</td>`).join('');
    }
    const dot = `<i class="tr-src ${m.src}" title="${esc(SRC_TITLE[m.src] || '')}${m.src !== 'live' && m.ym ? ` · ${esc(U.labelYM(m.ym))}` : ''}${m.exactStock ? ' · exact stock (StockDataa)' : ''}"></i>`;
    const cells = [
      `<td class="num tr-m tr-m-stock-total" data-tr-m="stock">${dot}<b class="tr-big-num">${fmt(n.total.stock)}</b><div class="tr-class-grid">${classLineHtml('stock')}</div></td>`,
      `<td class="num tr-m tr-m-core" data-tr-m="core"><b class="tr-big-num">${fmt(n.core.stock)}</b></td>`,
      `<td class="num tr-m tr-m-comm" data-tr-m="comm"><b class="tr-big-num">${fmt(n.comm.stock)}</b></td>`,
      `<td class="num tr-m tr-m-last" data-tr-m="last"><b class="tr-big-num">${fmt(n.total.last)}</b><div class="tr-class-grid">${classLineHtml('last')}</div></td>`,
      `<td class="num tr-m tr-m-current" data-tr-m="cur"><b class="tr-big-num">${fmt(n.total.cur)}</b><div class="tr-class-grid">${classLineHtml('cur')}</div></td>`,
      `<td class="num tr-m" data-tr-m="rate" title="${fmt(n.total.cur)} ÷ ${fmt(n.days)} din"><b>${fmt(n.total.rate, 1)}</b>${subLine(n.core.rate, n.comm.rate, 1)}</td>`,
      `<td class="num tr-m" data-tr-m="exp"><b>${fmt(n.total.exp)}</b>${subLine(n.core.exp, n.comm.exp)}</td>`,
      `<td class="num tr-m tr-m-growth" data-tr-m="growth">${(() => {
        let items;
        if (rec) {
          const rows = classBreakdownRows(rec, m);
          items = rows.filter(([label]) => label !== 'Total').map(([label, r]) => [label, growthVal(growthFor(num(r.cur), num(r.last), n.days, n.ym))]);
        } else items = [['VC4+VC20', growthVal(n.core.growth)], ['VC5+', growthVal(n.comm.growth)]];
        return `${grpLines(items)}<div class="tr-gr-all"><span class="tr-grp-k">All classes</span>${growthHtml(n.total.growth)}</div>`;
      })()}${isAdmin() ? needBadgeHtml(dr) : ''}</td>`
    ];
    if (isAdmin()) cells.push(`<td class="num tr-m tr-c-suggest" data-tr-m="suggest" title="The no-deduction quantity does not subtract current stock.">
      <div class="tr-suggest-pair"><span class="tr-suggest-net"><small>After stock</small><b>${fmt(n.total.suggest.net)}</b></span><span class="tr-suggest-gross"><small>Without stock deduction</small><b>${fmt(n.total.suggest.gross)}</b></span></div>
      ${suggestTableHtml()}
    </td>`);
    return cells.join('');
  }
  const canEditReq = (r) => isAdmin() || (r.by === me() && (r.status || 'pending') === 'pending');
  const canDeleteReq = (r) => isAdmin() || r.by === me();
  function classCellHtml(dr) {
    const editing = state.edit && state.edit.key === dr.key;
    if (editing && !hasItem('FASTag', dr.req.itemName)) {
      const ed = state.edit;
      const f = (k, label, ph, max) => `<label class="tr-cq-row tr-ed-field"><b>${label}</b><input class="input" data-tr-efield="${k}" maxlength="${max}" placeholder="${ph}" value="${esc(ed[k] || '')}"></label>`;
      return `<div class="tr-cq tr-cq-edit tr-cq-item">${hasItem('Biomatric Device', dr.req.itemName) ? f('serialNumber', '🔢 Serial', 'Serial number', 100) + f('deviceName', '📟 Device', 'Device name', 120) + f('bioQty', '🔢 Qty', 'Devices', 6) : ''}${hasItem('Matarial', dr.req.itemName) ? f('materialDescription', '📦 Material', 'Material details', 200) + f('matQty', '🔢 Qty', 'Material qty', 6) : ''}
      ${isAdmin() ? `<input class="input tr-cq-note" data-tr-enote maxlength="300" placeholder="💬 Admin note (optional)" value="${esc(ed.note || '')}">` : ''}</div>`;
    }
    if (editing) {
      const classes = [...new Set([...CLASS_LIST, ...dr.rows.map((x) => String(x.cls || '').toUpperCase()).filter(Boolean)])];
      return `<div class="tr-cq tr-cq-edit">${classes.map((c) => {
        const x = dr.rows.find((y) => String(y.cls).toUpperCase() === c);
        const asked = x ? (x.requested === undefined ? num(x.approved) : num(x.requested)) : 0;
        return `<label class="tr-cq-row"><b>${esc(c)}</b><input class="input" data-tr-eq="${esc(c)}" inputmode="numeric" maxlength="6" value="${esc(state.edit.qty[c] === undefined ? '' : state.edit.qty[c])}" placeholder="0">${asked ? `<small class="dim" title="Agent ne maanga">req ${fmt(asked)}</small>` : '<small></small>'}</label>`;
      }).join('')}
      ${hasItem('Biomatric Device', dr.req.itemName) ? ['serialNumber', 'deviceName'].map((k) => `<label class="tr-cq-row tr-ed-field"><b>${k === 'serialNumber' ? '🔢 Serial' : '📟 Device'}</b><input class="input" data-tr-efield="${k}" maxlength="120" value="${esc(state.edit[k] || '')}"></label>`).join('') : ''}${hasItem('Matarial', dr.req.itemName) ? `<label class="tr-cq-row tr-ed-field"><b>📦 Material</b><input class="input" data-tr-efield="materialDescription" maxlength="200" value="${esc(state.edit.materialDescription || '')}"></label>` : ''}
      ${isAdmin() ? `<input class="input tr-cq-note" data-tr-enote maxlength="300" placeholder="💬 Admin note (optional)" value="${esc(state.edit.note || '')}">` : ''}</div>`;
    }
    if (!dr.rows.length) return '<span class="dim small">—</span>';
    return `<div class="tr-cq">${dr.rows.map((x) => {
      const asked = x.requested === undefined || x.requested === null ? num(x.approved) : num(x.requested);
      const changed = asked !== num(x.approved);
      return `<div class="tr-cq-row${changed ? ' changed' : ''}${num(x.approved) === 0 ? ' zero' : ''}"><b>${esc(x.cls)}</b><span>${changed ? `<s class="dim">${fmt(asked)}</s> → ` : ''}<b>${fmt(x.approved)}</b></span></div>`;
    }).join('')}</div>`;
  }
  /** 🚚 Per-request courier select ke options — courier list + current value (khaali bhi allowed). */
  function courierPickOptions(current) {
    const out = [''];
    courierOptions().forEach((c) => { if (!out.some((x) => x.toLowerCase() === c.toLowerCase())) out.push(c); });
    const cur = clean(current || '');
    if (cur && !out.some((c) => c.toLowerCase() === cur.toLowerCase())) out.push(cur);
    return out;
  }
  function statusCellHtml(dr) {
    const r = dr.req;
    const v = statusOf(r);
    const dup = r.dupCount || (r.dupOf || []).length;
    const sheet = r.sheetSync && r.sheetSync.error ? ` <span class="badge red" title="Sheet sync fail: ${esc(r.sheetSync.error || '')}">📗!</span>` : r.sheetSync ? ' <span class="badge green" title="Sheet me entry ho chuki hai">📗</span>' : '';
    // ⏱ v221 — admin ko dikhe ki pending request kitne time se ruki hai (4h+ amber, 24h+ red)
    const waitH = isAdmin() && (r.status || 'pending') === 'pending' && r.at ? (Date.now() - new Date(r.at).getTime()) / 3600000 : 0;
    const wait = waitH >= 1 ? ` <span class="badge ${waitH >= 24 ? 'red' : waitH >= 4 ? 'amber' : 'gray'}" title="Waiting for approval since ${esc(ago(r.at))}">⏱ ${waitH >= 48 ? Math.floor(waitH / 24) + 'd' : waitH >= 24 ? '1d' : Math.floor(waitH) + 'h'}</span>` : '';
    const top = `<span class="badge ${v.tone}">${v.label}</span>${wait}${sheet}${dup ? ` <span class="badge amber" title="Already active request: ${esc((r.dupOf || []).join(', '))}">🔁 dup</span>` : ''}`;
    if (!isAdmin()) return `<div class="tr-st-cell">${top}${r.adminNote ? `<small class="dim tr-note" title="${esc(r.adminNote)}">💬 ${esc(String(r.adminNote).slice(0, 60))}</small>` : ''}</div>`;
    const status = r.status || 'pending';
    return `<div class="tr-st-cell">${top}
      ${status === 'pending' ? `${unsoldBadge(dr)}<button class="btn small primary tr-approve" data-tr-op="approve" data-key="${esc(dr.key)}">✅ Approve</button>` : ''}${(csOf(dr) || {}).s === 'back' ? `<button class="btn small tr-resend" data-tr-op="resend" data-key="${esc(dr.key)}">Send again</button>` : ''}
      <select class="input tr-status-sel" data-tr-status data-key="${esc(dr.key)}" aria-label="Change status">${STATUS_KEYS.map((k) => `<option value="${k}" ${k === status ? 'selected' : ''}>${STATUS[k].label}</option>`).join('')}</select>
      <select class="input tr-courier-sel" data-tr-courier data-key="${esc(dr.key)}" aria-label="Select courier" title="🚚 Courier — this name is printed on the label">${courierPickOptions(r.courier).map((c) => `<option value="${esc(c)}" ${String(r.courier || '').toLowerCase() === c.toLowerCase() ? 'selected' : ''}>${c ? `🚚 ${esc(c)}` : '🚚 select courier'}</option>`).join('')}</select>
      <div class="tr-bc-box" title="First / Last barcode — you can choose the column from the dropdown in Google Sheet"><input class="input mono small" data-tr-bc="firstBarcode" data-key="${esc(dr.key)}" inputmode="numeric" maxlength="30" placeholder="🔢 First barcode" value="${esc(r.firstBarcode || '')}" style="width:100%;margin-top:4px"><input class="input mono small" data-tr-bc="lastBarcode" data-key="${esc(dr.key)}" inputmode="numeric" maxlength="30" placeholder="🔢 Last barcode" value="${esc(r.lastBarcode || '')}" style="width:100%;margin-top:4px"></div>
      ${r.adminNote ? `<small class="dim tr-note" title="${esc(r.adminNote)}">💬 ${esc(String(r.adminNote).slice(0, 60))}</small>` : ''}</div>`;
  }
  function actionsCellHtml(dr) {
    const r = dr.req;
    const k = esc(dr.key);
    if (state.edit && state.edit.key === dr.key) {
      return `<div class="tr-acts"><button class="btn small primary" data-tr-op="save" data-key="${k}">💾 Save</button><button class="btn small" data-tr-op="cancel" data-key="${k}">✕ Cancel</button></div>`;
    }
    return `<div class="tr-acts">
      ${canEditReq(r) ? `<button class="btn small" data-tr-op="edit" data-key="${k}" title="Class-wise qty badlo">✏️ Edit</button>` : ''}
      <button class="btn small" data-tr-op="print1" data-key="${k}" title="Print the label of this request only (Colorful / B&W)">🖨️</button>
      <button class="btn small" data-tr-op="color1" data-key="${k}" title="Colorful Label Print / PDF">🎨</button>
      <button class="btn small" data-tr-op="pdf1" data-key="${k}" title="Is request ka label PDF download">📄</button>
      <button class="btn small" data-tr-op="copy" data-key="${k}" title="Label text copy (WhatsApp ke liye)">📋</button>
      ${isAdmin() && r.status === 'approved' && !(r.sheetApprovalSync && r.sheetApprovalSync.at) && !(r.sheetSync && r.sheetSync.at && !r.sheetSync.error) ? `<button class="btn small" data-tr-op="push" data-key="${k}" title="Send this approved request to the Google Sheet">📗 Sheet entry</button>` : ''}
      ${canDeleteReq(r) ? `<button class="btn small" data-tr-op="del" data-key="${k}" title="Request delete">🗑</button>` : ''}
    </div>`;
  }
  /** Agent ka ID — request me na ho to sheet data se EXACT naam match (galat agent na aaye). */
  function resolvedAgentId(ag) {
    if (ag.kind === 'tl') return '';
    if (ag.agentId) return String(ag.agentId);
    try { const r = exactAgent({ name: ag.name, channel: ag.channel }); return r && !r.isTl ? String(r.agentId || '') : ''; } catch { return ''; }
  }
  function agentNameHtml(ag) {
    if (!ag.name || ag.name === '—') return esc(ag.name || '—');
    if (ag.kind === 'tl') return tlLink(ag.name);
    return `<a href="#" class="tr-agent-link" ${agentGoAttrs(ag.name, resolvedAgentId(ag), ag.channel)} title="Open ${esc(ag.name)} in Master Search">${esc(ag.name)}</a>`;
  }
  /** Naam ke baad: copy-name button + NEW Agent tag (data aane par bharta hai). */
  function agentActsHtml(ag) {
    if (!ag.name || ag.name === '—') return '';
    const nw = ag.kind === 'tl' ? '' : `<span class="new-agent-slot" data-new-agent="${esc(ag.channel)}|${esc(resolvedAgentId(ag))}|${esc(String(ag.name).replace(/\|/g, ' '))}">${FF.newAgentTag ? FF.newAgentTag.html(ag.channel, resolvedAgentId(ag), ag.name) : ''}</span>`;
    return ` <button type="button" class="cp-btn" data-copy="${esc(ag.name)}" title="Copy agent name" aria-label="Copy agent name">📋</button>${nw}`;
  }
  function agentIdLineHtml(ag) {
    const id = resolvedAgentId(ag);
    const idHtml = ag.kind === 'tl' ? '' : id ? `ID <b class="tr-agent-id">${esc(id)}</b> <button type="button" class="cp-btn" data-copy="${esc(id)}" title="Copy agent ID" aria-label="Copy agent ID">📋</button>` : '<span title="ID sheet se match nahi hua">ID —</span>';
    return `<small class="dim">${idHtml}${ag.tl ? `${idHtml ? ' · ' : ''}TL ${tlLink(ag.tl)}` : ''}</small>`;
  }
  function reqRowHtml(dr) {
    const r = dr.req;
    const e = r.employee || {};
    const c = dr.contact;
    const sel = state.sel.has(dr.key);
    const editing = state.edit && state.edit.key === dr.key;
    const status = r.status || 'pending';
    const empName = e.name || r.byName || r.by || '—';
    const entryBy = r.byName && r.byName !== empName ? `<small class="dim">entry: ${esc(r.byName)}</small>` : '';
    return `<tr class="tr-req-row st-${esc(status)}${sel ? ' tr-sel' : ''}${editing ? ' tr-editing' : ''}" data-tr-key="${esc(dr.key)}">
      <td class="tr-c-sel"><input type="checkbox" data-tr-sel="${esc(dr.key)}" ${sel ? 'checked' : ''} aria-label="Select"></td>
      <td class="tr-c-date"><b>${esc(dateLabel(r.at))}</b><small class="dim">${esc(timeLabelShort(r.at))}</small><small class="mono dim" title="Request No. ${esc(r.no || r.id)}">#${esc(r.no || String(r.id || '').slice(-6))}</small></td>
      <td class="tr-c-emp"><b>${esc(empName)}</b>${e.office ? `<small class="dim">${esc(e.office)}</small>` : ''}${entryBy}${r.source === 'public-link' ? '<span class="badge" title="Employee link se aayi (bina login)">🌐 link</span>' : ''}</td>
      <td class="tr-c-agent"><b>${agentNameHtml(dr.agent)}</b>${agentActsHtml(dr.agent)}${dr.agent.kind === 'tl' ? ' <span class="badge purple">TL</span>' : ''}${dr.agent.dispatchName ? `<small class="dim"> 🚚 ${esc(dr.agent.dispatchName)}</small>` : ''}${dr.agent.mapName || dr.agent.mapId ? `<small class="dim" title="FASTag Mapping — sheet me yahi naam/ID jata hai"> 🔗 ${esc(dr.agent.mapName || '')}${dr.agent.mapId ? ` #${esc(dr.agent.mapId)}` : ''}</small>` : ''}${agentIdLineHtml(dr.agent)}
        <span class="tr-tags"><span class="badge ${statusOf(r).tone} tr-st-inline" title="Status">${statusOf(r).label}</span><span class="badge ${dr.agent.channel === 'gv' ? 'green' : 'blue'}">${dr.agent.channel === 'gv' ? '🟩 GV' : '🟦 FF'}</span>${dr.agent.unmatched ? '<span class="badge amber" title="Sheet data not found in — naya agent?">🆕 verify</span>' : ''}${dr.siblings > 1 ? `<span class="badge gray" title="Purani request — ek request me ${dr.siblings} agents">🔗 ${dr.siblings} agents</span>` : ''}</span></td>
      <td class="tr-c-addr">${c.who === 'employee' && (c.mobile || c.address) ? '<small class="dim">employee ka address:</small>' : ''}${c.mobile ? `<a class="tr-mob" href="tel:${esc(String(c.mobile).replace(/[^\d+]/g, ''))}">☏ ${esc(c.mobile)}</a> <button type="button" class="cp-btn" data-copy="${esc(c.mobile)}" title="Copy mobile" aria-label="Copy mobile">📋</button><a class="cp-btn" target="_blank" rel="noopener" href="${esc(U.waLink('', c.mobile))}" title="WhatsApp" aria-label="WhatsApp">💬</a>` : ''}${c.address ? `<div class="tr-addr">${esc(c.address)} <button type="button" class="cp-btn" data-copy="${esc([c.address, c.pincode].filter(Boolean).join(', '))}" title="Copy address" aria-label="Copy address">📋</button></div>` : ''}${c.pincode ? `<b class="tr-pin">📮 ${esc(c.pincode)}</b>` : ''}${!c.mobile && !c.address && !c.pincode ? '<span class="dim small">—</span>' : ''}</td>
      ${isAdmin() ? `<td class="tr-c-courier"><span class="badge ${r.courier ? 'blue' : 'gray'}">🚚 ${esc(r.courier || '—')}</span></td><td class="tr-c-item-name"><div class="tr-item-chips sm" data-tr-item-name data-key="${esc(dr.key)}" role="group" aria-label="Items">${ITEM_NAME_OPTIONS.map((name) => `<label class="tr-item-chip ${hasItem(name, r.itemName) ? 'on' : ''}" title="${esc(ITEM_LABEL[name])}"><input type="checkbox" data-tr-item-cell="${esc(name)}" data-key="${esc(dr.key)}" ${hasItem(name, r.itemName) ? 'checked' : ''}> ${ITEM_ICON[name]} ${esc(ITEM_LABEL[name])}</label>`).join('')}</div>${r.serialNumber ? `<small class="dim">Serial: ${esc(r.serialNumber)}</small>` : ''}${r.deviceName ? `<small class="dim">Device: ${esc(r.deviceName)}</small>` : ''}${r.materialDescription ? `<small class="dim">Material: ${esc(r.materialDescription)}</small>` : ''} </td>` : ''}
      ${metricCellsHtml(dr)}
      <td class="tr-c-cls">${classCellHtml(dr)}</td>
      <td class="num tr-c-total"><b data-tr-rowtotal>${fmt(dr.total)}</b>${dr.requested !== dr.total ? `<small class="dim">req ${fmt(dr.requested)}</small>` : ''}</td>
      <td class="tr-c-status">${statusCellHtml(dr)}</td>
      <td class="tr-c-act">${actionsCellHtml(dr)}</td>
    </tr>`;
  }
  function chipsHtml(all) {
    const counts = { all: all.length };
    STATUS_KEYS.forEach((k) => { counts[k] = 0; });
    all.forEach((dr) => { const s = dr.req.status || 'pending'; counts[s] = num(counts[s]) + 1; });
    const chip = (k, label) => `<button type="button" class="chip ${state.filter.status === k ? 'on' : ''}" data-tr-chip="${k}">${label} <span class="count">${fmt(counts[k] || 0)}</span></button>`;
    return chip('all', 'All') + STATUS_KEYS.map((k) => chip(k, STATUS[k].label)).join('');
  }
  // 🚚 v3.125.1087 — admin: the parcels of the requests in both courier sheets (Trackon · DTDC) in numbers, each a filter
  const PC_GROUP = (p) => (!p ? '' : p.s === 'delivered' ? 'delivered' : p.s === 'back' ? 'back' : p.s === 'stuck' ? 'stuck' : (p.s === 'way' || p.s === 'out') ? 'way' : 'other');
  // by the courier SHEET the parcel stands in (Trackon Packets / DTDC Packets); the courier column inside can say Delhivery or India Post
  const PC_COURIER = (p) => { const k = `${(p && p.sh) || ''} ${p && !p.sh ? p.c || '' : ''}`; return !p ? '' : /dtdc/i.test(k) ? 'dtdc' : /trackon/i.test(k) ? 'trackon' : 'other'; };
  const PC_LABEL = { all: 'All parcels', delivered: 'Delivered', idle: 'No sale 7+ days', way: 'On the way', stuck: 'Stuck 5+ days', back: 'Coming back', other: 'Not in the sheet yet' };
  const pcIdle = (dr) => (state.idle || []).includes(dr.req.id);
  const pcDay = (d) => { const t = Date.parse(`${d}T00:00:00Z`); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : (d || '—'); };
  /** v3.125.1089 — a ready message for the courier about its parcels stuck 5+ days */
  function pcFollowText(k, all) {
    const L = all.filter((dr) => { const p = csOf(dr); return p && p.s === 'stuck' && PC_COURIER(p) === k; });
    if (!L.length) return '';
    return [`Hello ${k === 'dtdc' ? 'DTDC' : 'Trackon'} team,`, '', `${L.length === 1 ? 'This parcel has' : `These ${L.length} parcels have`} been on the way for 5 days or more. Please check and share the latest status:`, '',
      ...L.map((dr, i) => { const p = csOf(dr), a = dr.agent || {}; return `${i + 1}. AWB ${p.a || '—'}${p.c ? ` (${p.c})` : ''} · sent ${pcDay(p.d)} · to ${a.name || '—'}${a.pincode ? `, PIN ${a.pincode}` : ''}`; }), '', 'Thank you,', 'ApnaPayment'].join('\n');
  }
  function pcFollowHtml(all) {
    if (!state.pcFollow) return '';
    const box = (k) => { const t = pcFollowText(k, all); return t ? `<div class="tr-pcf-box"><div class="tr-pcf-head"><b>${k === 'dtdc' ? 'DTDC sheet' : 'Trackon sheet'}</b><button type="button" class="btn btn-sm" data-tr-pcfcopy="${k}">Copy message</button></div><textarea readonly rows="6">${esc(t)}</textarea></div>` : ''; };
    const html = box('trackon') + box('dtdc');
    return `<div class="tr-pcf">${html || '<p class="dim small">No parcel is stuck 5+ days right now.</p>'}</div>`;
  }
  /** v3.125.1090 — the same agent's earlier parcel was delivered and has sold nothing in 7+ days (state.idle comes from the server's daily check) */
  const sameAgent = (a, b) => { a = a || {}; b = b || {}; const ia = keepId(a.agentId || a.id), ib = keepId(b.agentId || b.id); if (ia && ib) return ia === ib; return !!norm(a.name) && norm(a.name) === norm(b.name) && (a.channel || '') === (b.channel || ''); };
  function unsoldOf(dr) {
    if (!isAdmin() || !(state.idle || []).length || !dr || !dr.req) return null;
    const hit = (state.requests || []).find((q) => q && q.id !== dr.req.id && state.idle.includes(q.id) && sameAgent(q.agent, dr.req.agent));
    if (!hit) return null; const p = (state.parcels || {})[hit.id] || {};
    return { no: hit.no || '', sent: p.d || '' };
  }
  const unsoldText = (u) => `The last parcel${u.no ? ` (#${u.no})` : ''} was delivered${u.sent ? ` (sent ${pcDay(u.sent)})` : ''}, but no tag has been sold since.`;
  const unsoldBadge = (dr) => { const u = unsoldOf(dr); return u ? `<span class="tr-unsold" title="${esc(unsoldText(u))}">No sale since last parcel</span>` : ''; };
  /** ask once before approving requests whose agent still sits on the last parcel */
  function unsoldOk(drs) {
    const L = drs.map((dr) => ({ dr, u: unsoldOf(dr) })).filter((x) => x.u); if (!L.length) return true;
    return window.confirm(L.length === 1 ? `${L[0].dr.agent.name}: ${unsoldText(L[0].u)}\n\nApprove anyway?` : `${L.length} of these agents have not sold a tag since their last parcel was delivered:\n${L.slice(0, 8).map((x) => `• ${x.dr.agent.name}`).join('\n')}\n\nApprove anyway?`);
  }
  /** v3.125.1090 — a parcel that came back: a new request draft with the same agent, address and quantities */
  function resendDraft(dr) {
    const r = dr.req || {}, a = r.agent || {}, q = emptyQty();
    (dr.rows || r.rows || []).forEach((x) => { const k = String(x.cls || '').toUpperCase(); const n = num(x.approved) || num(x.requested); if (Object.hasOwn(q, k) && n > 0) q[k] = String(Math.round(n)); });
    const row = newRow({ agentId: keepId(a.agentId || a.id), name: clean(a.name), tl: clean(a.tl), channel: a.channel || '', mobile: clean(a.mobile), address: clean(a.address), pincode: clean(a.pincode), dispatchName: clean(a.dispatchName || ''), q });
    const empty = state.rows.every((x) => !rowHasContent(x));
    state.rows = empty ? [row] : [...state.rows, row];
    if (Object.values(q).some((v) => num(v) > 0)) addFastag();
    state.note = clean(`${state.note || ''} Sent again: the parcel of request #${r.no || ''} came back.`);
    state.view = 'form'; renderRoot();
    U.toast(`${a.name || 'Agent'} added to a new request — check and send`, 'ok');
  }
  /** v3.125.1092 — which courier works best (admin): overall and by area, from /api/courier-compare */
  let ccPromise = null;
  function loadCC(force) {
    if (!isAdmin()) return Promise.resolve(null);
    if (!force && state.cc && Date.now() - state.ccAt < 10 * 60e3) return Promise.resolve(state.cc);
    return (ccPromise ||= FF.auth.api('/api/courier-compare').then((out) => { state.cc = out && out.ok ? out : null; state.ccAt = Date.now(); return state.cc; }).catch(() => null).finally(() => { ccPromise = null; }));
  }
  const ccPct = (v) => (v == null ? '—' : `${fmt(v, 1)}%`);
  function ccHint(pin) {
    const c = state.cc; if (!c) return '';
    const A = (c.areas || []).find((a) => a.pin === String(pin || '').slice(0, 3));
    if (A && A.best && A.compared) { const b = A.by.find((x) => x.name === A.best) || {}; return `Best for PIN ${A.pin}xxx: <b>${esc(A.best)}</b> · ${ccPct(b.delivered)} delivered · ${fmt(b.back || 0, 1)}% back${b.avgDays != null ? ` · ~${fmt(b.avgDays, 1)} days` : ''}`; }
    if (A && A.best) { const b = A.by.find((x) => x.name === A.best) || {}; return `PIN ${A.pin}xxx so far: <b>${esc(A.best)}</b> (${fmt(b.sent)} parcels, ${ccPct(b.delivered)} delivered)`; }
    return c.best ? `No parcels to this area yet · best overall: <b>${esc(c.best)}</b>` : '';
  }
  function ccHtml() {
    if (!state.ccOpen) return '';
    const c = state.cc; if (!c) return `<div class="tr-cc">${U.spinner('Comparing the couriers…')}</div>`;
    const row = (x, best) => `<tr class="${x.name === best ? 'tr-cc-best' : ''}"><th scope="row">${esc(x.name)}${x.name === best ? ' <span class="tr-cc-tag">Best</span>' : ''}</th><td>${fmt(x.sent)}</td><td>${ccPct(x.delivered)}</td><td>${ccPct(x.back)}</td><td>${ccPct(x.stuck)}</td><td>${x.avgDays == null ? '<span class="dim">being noted</span>' : `${fmt(x.avgDays, 1)} <small class="dim">(${fmt(x.timed)})</small>`}</td></tr>`;
    const areas = (c.areas || []).filter((a) => a.sent >= 3).slice(0, 30);
    const cell = (a) => a.by.slice(0, 3).map((x) => `<span class="tr-cc-mini ${x.name === a.best && a.compared ? 'on' : ''}">${esc(x.name)} <b>${fmt(x.sent)}</b> · ${ccPct(x.delivered)}${x.back ? ` · ${fmt(x.back, 1)}% back` : ''}${x.avgDays != null ? ` · ~${fmt(x.avgDays, 1)}d` : ''}</span>`).join('');
    return `<div class="tr-cc"><div class="tr-cc-head"><b>Which courier works best</b><span class="dim small">Parcels sent since ${esc(pcDay(c.from))} · "Delivered" counts parcels sent 7+ days ago · days to deliver are noted by the site from today on</span></div>
      <div class="tr-cc-wrap"><table class="tr-cc-tbl"><thead><tr><th>Courier</th><th>Sent</th><th>Delivered</th><th>Coming back</th><th>Stuck 5+ days</th><th>Avg days to deliver</th></tr></thead><tbody>${(c.overall || []).map((x) => row(x, c.best)).join('')}</tbody></table></div>
      ${areas.length ? `<div class="tr-cc-sub">By area (first 3 digits of the PIN)</div><div class="tr-cc-wrap"><table class="tr-cc-tbl tr-cc-area"><thead><tr><th>Area</th><th>Parcels</th><th>Couriers</th><th>Use</th></tr></thead><tbody>${areas.map((a) => `<tr><th scope="row">${esc(a.pin)}xxx${a.place ? ` <small class="dim">${esc(a.place)}</small>` : ''}</th><td>${fmt(a.sent)}</td><td>${cell(a)}</td><td>${a.compared ? `<b>${esc(a.best)}</b>` : '<span class="dim">one courier only</span>'}</td></tr>`).join('')}</tbody></table></div>` : ''}</div>`;
  }
  function pcFollowClick(t, repaint) {
    if (!t || !t.closest) return false;
    if (t.closest('[data-tr-ccr]')) { state.ccOpen = !state.ccOpen; if (state.ccOpen) loadCC().then(() => repaint()); repaint(); return true; }
    if (t.closest('[data-tr-pcf]')) { state.pcFollow = !state.pcFollow; repaint(); return true; }
    const cp = t.closest('[data-tr-pcfcopy]');
    if (cp) { const txt = pcFollowText(cp.dataset.trPcfcopy, displayRows(state.requests)); U.copyText(txt).then((ok) => { U.toast(ok ? 'Message copied' : 'Copy failed', ok ? 'ok' : 'err'); if (ok) { cp.classList.add('done'); cp.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg> Copied'; } }); return true; }
    return false;
  }
  function courierBarHtml(all) {
    if (!isAdmin() || !state.parcelsAt) return '';
    const f = state.filter, cur = f.pc || 'all', inCour = (p) => cur === 'all' || PC_COURIER(p) === cur;
    const n = { all: 0, delivered: 0, idle: 0, way: 0, stuck: 0, back: 0, other: 0 }, byC = { all: 0, trackon: 0, dtdc: 0 };
    all.forEach((dr) => { const p = csOf(dr); if (!p) return; byC.all++; if (byC[PC_COURIER(p)] !== undefined) byC[PC_COURIER(p)]++; if (!inCour(p)) return; n.all++; n[PC_GROUP(p)]++; if (pcIdle(dr)) n.idle++; });
    if (!byC.all) return '';
    const g = (k) => `<button type="button" class="chip tr-pc-${k} ${(f.parcel || '') === (k === 'all' ? '' : k) ? 'on' : ''}" data-tr-parcel="${k}"><i class="tr-pc-dot"></i>${PC_LABEL[k]} <span class="count">${fmt(n[k])}</span></button>`;
    const c = (k, label) => `<button type="button" class="chip ${cur === k ? 'on' : ''}" data-tr-pcourier="${k}">${label} <span class="count">${fmt(byC[k])}</span></button>`;
    return `<div class="tr-pc-bar" role="group" aria-label="Courier status of the parcels"><span class="tr-pc-title">Courier</span>${c('all', 'All couriers')}${c('trackon', 'Trackon sheet')}${c('dtdc', 'DTDC sheet')}<span class="tr-pc-sep"></span>${['all', 'delivered', ...(n.idle ? ['idle'] : []), 'way', 'stuck', 'back', 'other'].map(g).join('')}${n.stuck ? `<button type="button" class="btn btn-sm tr-pcf-btn ${state.pcFollow ? 'on' : ''}" data-tr-pcf>Follow-up message</button>` : ''}<button type="button" class="btn btn-sm tr-ccr-btn ${state.ccOpen ? 'on' : ''}" data-tr-ccr>Courier report</button><span class="tr-pc-at dim small">sheets read ${esc(new Date(state.parcelsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }))}</span></div>${pcFollowHtml(all)}${ccHtml()}`;
  }
  function channelFilterHtml(all) {
    if (!isAdmin()) return '';
    const counts = { both: all.length, ff: 0, gv: 0 };
    all.forEach((dr) => { counts[dr.agent.channel === 'gv' ? 'gv' : 'ff']++; });
    const options = [
      ['both', 'Both'], ['ff', '🟦 First Forward'], ['gv', '🟩 GV']
    ];
    return `<div class="tr-channel-filter" role="group" aria-label="Request source filter"><span class="tr-channel-label">Source</span>${options.map(([key, label]) => `<button type="button" class="tr-channel-btn ${state.filter.channel === key ? 'on' : ''} tr-channel-${key}" data-tr-channel="${key}" aria-pressed="${state.filter.channel === key}">${label}<span>${fmt(counts[key])}</span></button>`).join('')}</div>`;
  }
  // ---- ⏪ v3.50 — requests recovery (sheet history) + 🔔 notification check (admin) ----------------
  const rcHostHtml = (sel, html) => { const host = rootEl && rootEl.querySelector(sel); if (host) host.innerHTML = html; };
  function recoveryCardHtml() {
    const st = state.recovery;
    const head = '<div class="card-head"><h3>⏪ Restore Tag Requests</h3><div class="card-right dim">First <b>the current storage record</b>, then the older encrypted saves of the <b>APP_STORAGE_HISTORY</b> tab of the Google Sheet</div></div>';
    if (st.busy) return `<section class="card tr-rc-card">${head}<div class="card-body">${U.spinner('Recovery sources check ho rahe hain…')}</div></section>`;
    if (st.err) return `<section class="card tr-rc-card">${head}<div class="card-body"><div class="notice amber">⚠️ ${esc(st.err)}</div><div class="btn-row"><button class="btn" data-tr-act="recover">↻ Retry</button><button class="btn" data-tr-rc="close">✕ Close</button></div></div></section>`;
    const d = st.data || {};
    const saves = Array.isArray(d.saves) ? d.saves : [];
    const store = d.storage && typeof d.storage === 'object' ? d.storage : null;
    const sampleHtml = (list) => (list || []).slice(0, 5).map((x) => `${x.agent || '—'}${x.employee ? ` · ${x.employee}` : ''}${x.total ? ` · ${x.total} tags` : ''}${x.at ? ` · ${esc(timeLabelShort(x.at))}` : ''}`).join(' | ');
    const storeHtml = !store ? ''
      : store.error ? `<div class="notice amber">Storage record could not be checked: ${esc(store.error)}</div>`
        : store.missing
          ? `<div class="ok-box" style="margin-bottom:10px"><b>✅ Easiest way:</b> the current storage record (Google Sheet APP_STORAGE) <b>${fmt(store.found)}</b> requests — <b>${fmt(store.missing)}</b> of them are not showing in this list${store.addresses ? ` (+${fmt(store.addresses)} agent addresses)` : ''}. <div class="btn-row" style="margin-top:6px"><button class="btn primary" data-tr-rc="restore-storage">⏪ Restore from storage (${fmt(store.missing)})</button></div><p class="dim small" style="margin:6px 0 0">${esc(sampleHtml(store.samples))}</p></div>`
          : `<div class="notice amber" style="margin-bottom:10px">All requests are present in the current storage record (${fmt(store.found)}) — nothing is missing.</div>`;
    const rows = saves.map((s) => `<tr>
      <td><b>${esc(longDate(s.at))}</b><small class="dim">${esc(timeLabelShort(s.at))}</small></td>
      <td>${fmt(s.found)}${s.addresses ? `<small class="dim"> + ${fmt(s.addresses)} addr</small>` : ''}</td>
      <td>${s.unavailable ? `<span class="badge amber" title="${esc(s.unavailable)}">could not be read</span>` : s.missing ? `<span class="badge red">${fmt(s.missing)} missing</span>` : '<span class="badge green">all present</span>'}</td>
      <td class="small">${esc(sampleHtml(s.samples)) || '<span class="dim">—</span>'}</td>
      <td><button class="btn small ${s.missing ? 'primary' : ''}" data-tr-rc="restore" data-at="${esc(s.at)}" ${(!s.missing || s.unavailable) ? 'disabled' : ''}>⏪ Restore</button></td></tr>`).join('');
    return `<section class="card tr-rc-card">${head}<div class="card-body">
      <div class="notice amber" style="margin-bottom:10px">Only <b>missing</b> requests will be added back ID-wise — nothing is deleted, existing requests/status stay as they are. Currently in the list: <b>${fmt((d.live && d.live.total) || 0)}</b> request.</div>
      ${storeHtml}
      <p class="dim small" style="margin:4px 0">Older saves (history) — you can restore from these too:</p>
      ${saves.length ? `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>When saved</th><th>Us save me</th><th>Status</th><th>Requests</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<p class="dim small">No older save with notify records found in sheet history — in this case the storage record is the real source.</p>`}
      ${d.hint ? `<p class="dim small" style="margin-top:8px">${esc(d.hint)}</p>` : ''}
      <div class="btn-row" style="margin-top:10px"><button class="btn" data-tr-act="recover">↻ Retry dhoondho</button><button class="btn" data-tr-rc="close">✕ Close</button></div>
    </div></section>`;
  }
  async function openRecovery() {
    const st = state.recovery;
    st.open = true; st.busy = true; st.err = '';
    rcHostHtml('[data-tr-rc-host]', recoveryCardHtml());
    try { st.data = await FF.auth.api('/api/tag-requests/recovery'); st.err = ''; }
    catch (err) { st.data = null; st.err = (err && err.message) || 'Recovery did not load'; }
    st.busy = false;
    rcHostHtml('[data-tr-rc-host]', recoveryCardHtml());
  }
  async function restoreFromSave(at, btn, source) {
    const asked = source === 'storage' ? 'Restore missing tag requests from the current storage record? (nothing will be deleted)' : 'Restore missing tag requests from the older save? (nothing will be deleted)';
    if (!window.confirm(asked)) return;
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Restoring…'; }
    try {
      const out = await FF.auth.api('/api/tag-requests/recovery/restore', 'POST', source === 'storage' ? { source: 'storage' } : { at });
      U.toast(out.added ? `⏪ ${out.added} request(s) restored${out.addresses ? ` + ${out.addresses} agent address` : ''}` : 'No new request found in this save', out.added ? 'ok' : 'info');
      await loadRequests(true);
      renderReqTable();
      if (out.added) openRecovery();
    } catch (err) {
      U.toast('Recovery fail: ' + ((err && err.message) || ''), 'err');
      if (btn) { btn.disabled = false; btn.textContent = '⏪ Restore'; }
    }
  }
  function notifyCheckCardHtml() {
    const st = state.notifyCheck;
    const head = '<div class="card-head"><h3>🔔 Tag Request notification check</h3><div class="card-right dim">Whether the admin gets a 🔔 feed item and mobile push when a new request arrives</div></div>';
    if (st.busy) return `<section class="card tr-nc-card">${head}<div class="card-body">${U.spinner('Notification pipeline checking…')}</div></section>`;
    if (st.err) return `<section class="card tr-nc-card">${head}<div class="card-body"><div class="notice amber">⚠️ ${esc(st.err)}</div><div class="btn-row"><button class="btn" data-tr-act="notify-check">↻ Retry</button><button class="btn" data-tr-rc="close-nc">✕ Close</button></div></div></section>`;
    const d = st.data || {};
    const ok = d.verdict === 'ok';
    const route = d.route || {};
    const admins = Array.isArray(d.admins) ? d.admins : [];
    const push = d.push || {};
    const items = Array.isArray(d.recent) ? d.recent : [];
    const line = (label, value, good) => `<div class="dim small"><b>${label}:</b> <span class="badge ${good === false ? 'red' : good === true ? 'green' : 'gray'}">${esc(value)}</span></div>`;
    return `<section class="card tr-nc-card">${head}<div class="card-body">
      <div class="${ok ? 'ok-box' : 'warn-box'}">${ok ? '✅ Notification pipeline is healthy — on a new request the admin gets a feed item and (on a subscribed phone) an OS notification.' : `⚠️ ${fmt((d.problems || []).length)} worth noting ${(d.problems || []).length ? '(neeche list)' : ''}`}</div>
      ${line('Route (Settings → 🔔 Notification routes)', `tagRequest → ${route.value || '?'}`, route.ok)}
      ${line('Server push', push.enabled ? `ON · ${fmt(push.devices || 0)} device · scheme ${push.scheme || '—'}${push.durable ? ' · keys durable' : ' · ⚠️ keys temporary'}` : 'OFF — in-app 🔔 feed only (no mobile OS panel)', push.enabled)}
      ${push.selfTest && !push.selfTest.ok ? `<div class="dim small"><b>VAPID self-test:</b> <span class="badge red">${esc(push.selfTest.error || 'fail')}</span></div>` : ''}
      ${admins.map((a) => `<div class="dim small"><b>${esc(a.username)}</b> — master ${a.enabled ? 'ON' : '<span class="badge red">OFF</span>'} · 🏷️ request type ${a.request ? 'ON' : '<span class="badge red">OFF</span>'} · push ${a.push ? 'ON' : '<span class="badge amber">OFF</span>'} · devices <b>${fmt(a.devices)}</b>${a.lastOk ? ` · last push ✓ ${esc(timeLabelShort(a.lastOk.at))}` : ''}${a.lastError ? ` · <span class="badge amber" title="${esc(a.lastError.error || '')}">last error ${esc(String(a.lastError.status || ''))}</span>` : ''}</div>`).join('')}
      <p class="dim small" style="margin:8px 0 4px">Recent tag-request notifications (🔔 feed se):</p>
      ${items.length ? `<ul class="dim small" style="margin:0 0 4px 16px">${items.map((i) => `<li><b>${esc(i.title || '')}</b> · ${esc(ago(i.at))}${i.routeKey ? ` · route ${esc(i.routeKey)}` : ''}</li>`).join('')}</ul>` : '<p class="dim small">No tag-request notification in the feed yet — it will appear here instantly when a new request arrives.</p>'}
      ${(d.problems || []).length ? `<ul class="dim small" style="margin:6px 0 0 16px">${d.problems.map((p) => `<li>⚠️ ${esc(p)}</li>`).join('')}</ul>` : ''}
      <p class="dim small" style="margin-top:8px">Test push: Settings → 👤 My account → 📲 Push diagnostics → 🛰 Server push test.</p>
      <div class="btn-row" style="margin-top:6px"><button class="btn" data-tr-act="notify-check">↻ Retry the check</button><button class="btn" data-tr-rc="close-nc">✕ Close</button></div>
    </div></section>`;
  }
  async function openNotifyCheck() {
    const st = state.notifyCheck;
    st.open = true; st.busy = true; st.err = '';
    rcHostHtml('[data-tr-nc-host]', notifyCheckCardHtml());
    try { st.data = await FF.auth.api('/api/tag-requests/notify-check'); st.err = ''; }
    catch (err) { st.data = null; st.err = (err && err.message) || 'Notification check did not load'; }
    st.busy = false;
    rcHostHtml('[data-tr-nc-host]', notifyCheckCardHtml());
  }
  const requestColumnCount = () => 17 + (isAdmin() ? 2 : 0);   // + 🚚 Courier + 🎯 Suggestion
  function requestsShellHtml() {
    const lm = U.labelYM(ymLast());
    return `<section class="card tr-req-card" id="tr-req-card">
      <div class="card-head"><h3>📥 Tag Requests <span class="count" data-tr-count>${fmt(state.dview.length)}</span></h3>
        <div class="card-right dim">${isAdmin() ? 'Har agent ki request ek row me — ☑ select karke 🖨️ print / ✅ approve · qty ✏️ wahin edit' : 'Your submitted requests and their status'}</div></div>
      <div class="tr-req-toolbar">
        <div class="tr-req-actions">
          <label class="tr-selall"><input type="checkbox" data-tr-selall aria-label="Saari dikhti rows select"> <span>Select all</span></label>
          <span class="tr-selcount" data-tr-selcount>0 selected</span>
          <button type="button" class="btn primary" data-tr-bulk="print" disabled>🖨️ Print selected</button>
          <button type="button" class="btn" data-tr-bulk="color-print" disabled title="Selected requests ke Colorful Courier Labels print / preview">🎨 Colorful Label</button>
          <button type="button" class="btn" data-tr-bulk="pdf" disabled title="Selected requests ke labels ki PDF file (address ka same format) — seedha download">📄 Download PDF</button>
          ${isAdmin() ? `<span class="tr-bulk-status" role="group" aria-label="Change status of selected requests">
            <button type="button" class="btn" data-tr-bulk="approve" disabled>✅ Approve selected</button>
            <button type="button" class="btn" data-tr-bulk="dispatch" disabled>🚚 Dispatch selected</button>
            <select class="input" data-tr-bulk-status aria-label="Set status for selected requests" disabled>
              <option value="">Set status…</option>
              ${STATUS_KEYS.map((k) => `<option value="${k}">${esc(STATUS[k].label)}</option>`).join('')}
            </select>
            <button type="button" class="btn" data-tr-bulk="apply-status" disabled>Apply</button>
          </span>` : ''}
          ${isAdmin() ? '<button type="button" class="btn" data-tr-bulk="sheet" disabled title="Send the selected approved requests to the Google Sheet (only those not yet entered)">📗 Sheet entry</button>' : ''}
          <button type="button" class="btn" data-tr-bulk="csv" title="Selected (ya saari dikhti) rows ka CSV">⬇ CSV</button>
          <button type="button" class="btn small" data-tr-bulk="none" hidden>✕ Selection hatao</button>
          ${isAdmin() ? '<button type="button" class="btn small" data-tr-act="recover" title="Bring back tag requests that disappeared, from the older Google Sheet saves (APP_STORAGE_HISTORY) — nothing is deleted">⏪ Restore</button>' : ''}
          ${isAdmin() ? '<button type="button" class="btn small" data-tr-act="notify-check" title="Nayi request par notification ban raha hai ya nahi — route · prefs · mobile push ki jaanch">🔔 Notification check</button>' : ''}
        </div>
        <div class="tr-req-filter">
          ${channelFilterHtml(displayRows(state.requests))}
          ${isAdmin() ? `<label class="tr-date-filter"><b>From</b><input class="input" type="date" data-tr-date="fromDate" aria-label="From date" value="${esc(state.filter.fromDate || '')}"></label><label class="tr-date-filter"><b>To</b><input class="input" type="date" data-tr-date="toDate" aria-label="To date" value="${esc(state.filter.toDate || '')}"></label><button type="button" class="btn small" data-tr-act="date-clear">Clear dates</button>` : ''}
          ${isAdmin() ? needFilterHtml(displayRows(state.requests)) : ''}
          <input class="input tr-req-search" data-tr-search type="search" placeholder="🔎 Agent / employee / mobile / PIN / ID" value="${esc(state.filter.q)}">
          <button type="button" class="btn" data-tr-act="req-refresh" title="Load new requests">↻</button>
        </div>
      </div>
      <div class="tr-status-bar"><div class="tr-chips" data-tr-chips>${chipsHtml(displayRows(state.requests))}</div>
        <span class="tr-view-btns"><button type="button" class="btn small tr-card-toggle" data-tr-act="card-toggle" title="Phone ke liye card view / poori table">▦ Cards</button>
        <button type="button" class="btn small tr-detail-toggle" data-tr-act="card-details" title="Show / hide stock and issuance numbers in cards">📊 Stock &amp; issuance</button></span></div>
      <div data-tr-pc-host>${courierBarHtml(displayRows(state.requests))}</div>
      <div data-tr-rc-banner></div>
      <div data-tr-rc-host></div>
      <div data-tr-nc-host></div>
      <div class="table-wrap tall tr-req-wrap"><table class="tbl tr-req-tbl">
        <colgroup>
          <col class="tr-col-sel"><col class="tr-col-date"><col class="tr-col-employee"><col class="tr-col-agent"><col class="tr-col-contact">
          ${isAdmin() ? '<col class="tr-col-courier"><col class="tr-col-item-name">' : ''}
          <col class="tr-col-stock-total"><col class="tr-col-stock-core"><col class="tr-col-stock-comm">
          <col class="tr-col-last"><col class="tr-col-current"><col class="tr-col-rate"><col class="tr-col-expected"><col class="tr-col-growth">
          ${isAdmin() ? '<col class="tr-col-suggest">' : ''}
          <col class="tr-col-requested"><col class="tr-col-total"><col class="tr-col-status"><col class="tr-col-actions">
        </colgroup>
        <thead>
          <tr>
            <th rowspan="2" class="tr-c-sel tr-th-select"></th>
            <th rowspan="2" class="tr-th-date">📅 Date · ID</th>
            <th rowspan="2" class="tr-th-employee">👤 Employee</th>
            <th rowspan="2" class="tr-th-agent">🧑 Agent</th>
            <th rowspan="2" class="tr-th-contact">Mobile · Address</th>
            ${isAdmin() ? '<th rowspan="2" class="tr-th-courier">Courier</th><th rowspan="2" class="tr-th-item-name">Item Name</th>' : ''}
            <th colspan="3" class="section has tr-th-stock">STOCK<small class="tr-th-sub">total · class-wise</small></th>
            <th colspan="5" class="section has tr-th-issuance">ISSUANCE<small class="tr-th-sub">class-wise · monthly run</small></th>
            ${isAdmin() ? '<th rowspan="2" class="tr-th-suggest">🎯 SUGGESTION<small class="tr-th-sub">after stock · without stock deduction</small></th>' : ''}
            <th rowspan="2" class="tr-th-requested">🏷️ REQUESTED<small class="tr-th-sub">class-wise</small></th>
            <th rowspan="2" class="num tr-th-total">TOTAL</th>
            <th rowspan="2" class="tr-th-status">STATUS</th>
            <th rowspan="2" class="tr-th-actions">ACTIONS</th>
          </tr>
          <tr>
            <th class="num tr-th-stock-total">Total</th>
            <th class="num tr-th-stock-core">VC4/VC20</th>
            <th class="num tr-th-stock-comm">VC5+</th>
            <th class="num tr-th-last">Last month<small class="tr-th-sub">${esc(lm)}</small></th>
            <th class="num tr-th-current">Current<small class="tr-th-sub">MTD</small></th>
            <th class="num tr-th-rate">Run rate<small class="tr-th-sub">/ din</small></th>
            <th class="num tr-th-expected">Expected<small class="tr-th-sub">month-end</small></th>
            <th class="num tr-th-growth">Growth<small class="tr-th-sub">exp vs last</small></th>
          </tr>
        </thead>
        <tbody data-tr-tbody><tr><td colspan="${requestColumnCount()}">${U.spinner('Loading requests…')}</td></tr></tbody>
      </table></div>
      <div class="tr-req-foot dim small" data-tr-foot></div>
      <p class="dim small tr-legend">VC4 + VC20 = car/jeep · VC5+ = commercial · Run rate = current MTD ÷ din (FF: kal tak, GV: aaj tak) · Expected = run rate × months ke din · Growth = expected vs last month · <i class="tr-src live"></i> nightly snapshot · <i class="tr-src snap"></i> submit ke waqt ka snapshot · Approve ke baad ☑ select → 🖨️ Print selected = har request ka label sirf ek baar.</p>
    </section>`;
  }
  function renderRequests() {
    if (ixOn()) { renderInbox(); return; }
    const body = bodyEl();
    if (!body) return;
    state.edit = null;
    state.dview = filterRows(displayRows(state.requests));
    body.innerHTML = requestsShellHtml();
    bindRequestsCard();
    if (state.recovery.open) rcHostHtml('[data-tr-rc-host]', recoveryCardHtml());
    if (state.notifyCheck.open) rcHostHtml('[data-tr-nc-host]', notifyCheckCardHtml());
    if (state.reqLoaded) renderReqTable();
    loadRequests(false).then(() => { if (state.view === 'requests') renderReqTable(); });
    initIndex().catch(() => {});
  }
  /** Footer ke colourful total chips — rows · approved tags · stock · suggestion (admin). */
  function reqFootHtml() {
    const tags = state.dview.reduce((s, dr) => s + dr.total, 0);
    const asked = state.dview.reduce((s, dr) => s + dr.requested, 0);
    let stock = 0, sugNet = 0, sugGross = 0;
    state.dview.forEach((dr) => {
      const n = metricNumbers(metricsFor(dr));
      stock += num(n.total.stock); sugNet += num(n.total.suggest.net); sugGross += num(n.total.suggest.gross);
    });
    const shown = state.dview.slice(0, state.limit);
    return `<span class="tr-foot-chip"><b>${fmt(state.dview.length)}</b> rows</span>
      <span class="tr-foot-chip tags">🏷️ <b>${fmt(tags)}</b> approved${asked !== tags ? ` <small>(agent ne ${fmt(asked)} maanga)</small>` : ''}</span>
      <span class="tr-foot-chip stock">📦 stock <b>${fmt(stock)}</b></span>
      ${isAdmin() ? `<span class="tr-foot-chip sug">🎯 suggestion <b>${fmt(sugNet)}</b> after stock · <b>${fmt(sugGross)}</b> without stock deduction</span>` : ''}
      ${state.dview.length > shown.length ? `<button type="button" class="btn small" data-tr-act="more">⬇ Show more (${fmt(state.dview.length - shown.length)} left)</button>` : ''}`;
  }
  /** ⏪ Deploy overlap me gayab hui requests ka banner (boot scan ka summary — auto nothing hota). */
  function recoveryBannerHtml() {
    const info = state.recoveryInfo;
    if (!isAdmin() || !info || !info.missing) return '';
    const src = info.storageMissing ? 'the current storage record' : 'older save';
    return `<div class="warn-box" style="margin:0 0 10px">⏪ <b>${fmt(info.missing)} tag requests can be restored</b> — present in ${src} but not showing in this list (${info.found ? `${fmt(info.found)} us save me` : ''}${info.at ? ` · ${esc(longDate(info.at))}` : ''}). Nothing was changed automatically. <button type="button" class="btn small primary" data-tr-act="recover">⏪ Restore…</button></div>`;
  }
  // ---- 📱 Card view (phone) + swipe actions --------------------------------------------------------
  const cardsOn = () => {
    try { const v = localStorage.getItem('ff_tr_cards2'); if (v === '1') return true; if (v === '0') return false; } catch { /* default */ }
    return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 720px)').matches);
  };
  const cardsDetail = () => { try { return localStorage.getItem('ff_tr_cards_detail') === '1'; } catch { return false; } };
  function applyCardMode() {
    const card = rootEl && rootEl.querySelector('#tr-req-card');
    if (!card) return;
    const wrap = card.querySelector('.tr-req-wrap');
    if (!wrap) return;
    const on = cardsOn();
    wrap.classList.toggle('tr-cards', on);
    wrap.classList.toggle('tr-cards-open', on && cardsDetail());
    const b = card.querySelector('[data-tr-act="card-toggle"]'); if (b) { b.textContent = on ? '☰ Table' : '▦ Cards'; b.classList.toggle('on', on); }
    const d = card.querySelector('[data-tr-act="card-details"]'); if (d) { d.hidden = !on; d.classList.toggle('on', on && cardsDetail()); }
    const tbody = wrap.querySelector('[data-tr-tbody]');
    if (tbody && !tbody.__swipe) { tbody.__swipe = true; bindSwipe(tbody, wrap); }
  }
  /** Swipe a card: right → ✅ Approve, left → 🚚 Dispatch (admin only, card view only). Needs a clear, mostly-horizontal move. */
  function bindSwipe(tbody, wrap) {
    let row = null, x0 = 0, y0 = 0, dx = 0, lock = false;
    const reset = () => { if (row) { row.style.transform = ''; row.style.transition = ''; row.removeAttribute('data-swipe'); } row = null; dx = 0; lock = false; };
    tbody.addEventListener('touchstart', (e) => {
      if (!isAdmin() || !wrap.classList.contains('tr-cards') || !e.touches || e.touches.length !== 1) return;
      const t = e.target;
      if (t.closest && t.closest('input,select,textarea,button,a,.tr-class-grid')) return;
      row = t.closest && t.closest('tr.tr-req-row');
      if (!row) return;
      x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; lock = false;
    }, { passive: true });
    tbody.addEventListener('touchmove', (e) => {
      if (!row || !e.touches) return;
      const mx = e.touches[0].clientX - x0, my = e.touches[0].clientY - y0;
      if (!lock) { if (Math.abs(my) > 14 && Math.abs(my) > Math.abs(mx)) { reset(); return; } if (Math.abs(mx) > 14 && Math.abs(mx) > Math.abs(my) * 1.5) lock = true; else return; }
      dx = Math.max(-130, Math.min(130, mx));
      row.style.transition = 'none';
      row.style.transform = `translateX(${dx}px)`;
      row.setAttribute('data-swipe', dx > 60 ? 'approve' : dx < -60 ? 'dispatch' : '');
    }, { passive: true });
    tbody.addEventListener('touchend', () => {
      if (!row) return;
      const key = row.dataset.trKey, go = dx > 90 ? 'approved' : dx < -90 ? 'dispatched' : '';
      reset();
      if (!go) return;
      const dr = state.dview.find((x) => x.key === key);
      if (!dr) return;
      const cur = dr.req.status || 'pending';
      if (cur === go) { U.toast(`Already ${STATUS[go].label}`, 'info'); return; }
      if (go === 'dispatched' && cur !== 'approved') { U.toast('Approve first (swipe right), then Dispatch (swipe left)', 'info'); return; }
      setStatus(dr, go);
    }, { passive: true });
    tbody.addEventListener('touchcancel', reset, { passive: true });
  }
  function renderReqTable() {
    if (ixRoot()) { ixPaint(); return; }
    const card = rootEl.querySelector('#tr-req-card');
    if (!card) return;
    const banner = card.querySelector('[data-tr-rc-banner]');
    if (banner) banner.innerHTML = recoveryBannerHtml();
    const all = displayRows(state.requests);
    // Jo request ab list me hi nahi (delete) unka selection bhi hatao
    const keys = new Set(all.map((dr) => dr.key));
    [...state.sel].forEach((k) => { if (!keys.has(k)) state.sel.delete(k); });
    state.dview = filterRows(all);
    { const pcHost = card.querySelector('[data-tr-pc-host]'); if (pcHost) pcHost.innerHTML = courierBarHtml(all); }
    if (isAdmin() && state.sortNeed) state.dview = state.dview.map((dr, i) => ({ dr, i, k: NEED[needOf(dr).key].rank })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.dr);
    const needWrap = card.querySelector('[data-tr-need-wrap]');
    if (needWrap && isAdmin()) { const keepFocus = needWrap.contains(document.activeElement); if (!keepFocus) needWrap.outerHTML = needFilterHtml(all); }
    const tbody = card.querySelector('[data-tr-tbody]');
    const shown = state.dview.slice(0, state.limit);
    if (tbody) {
      if (state.reqError && !state.requests.length) tbody.innerHTML = `<tr><td colspan="${requestColumnCount()}" class="empty">⚠️ Requests did not load: ${esc(state.reqError)} <button class="btn small" data-tr-act="req-refresh">↻ Retry</button></td></tr>`;
      else if (!all.length) tbody.innerHTML = `<tr><td colspan="${requestColumnCount()}" class="empty">No tag requests yet. 📝 Fill the form → 📤 Submit.<br><small class="dim">Requests from the employee link also appear here (with a 🌐 badge).</small></td></tr>`;
      else if (!shown.length) tbody.innerHTML = `<tr><td colspan="${requestColumnCount()}" class="empty">🔎 No requests for this filter / search. <button type="button" class="btn small" data-tr-chip="all">Show all</button></td></tr>`;
      else { tbody.innerHTML = shown.map(reqRowHtml).join(''); try { if (FF.newAgentTag) FF.newAgentTag.paint(tbody); } catch { /* ignore */ } }
    }
    const channels = card.querySelector('.tr-channel-filter');
    if (channels) channels.outerHTML = channelFilterHtml(all);
    const chips = card.querySelector('[data-tr-chips]');
    if (chips) chips.innerHTML = chipsHtml(all);
    const count = card.querySelector('[data-tr-count]');
    if (count) count.textContent = fmt(state.dview.length);
    const foot = card.querySelector('[data-tr-foot]');
    if (foot) foot.innerHTML = reqFootHtml();
    applyCardMode();
    updateSelUi();
    if (state.edit) {
      const first = card.querySelector('.tr-editing [data-tr-eq]');
      if (first && first.focus) first.focus();
    }
  }
  /** Index / exact stock aaya → har row ke metric cells in-place (search box ka focus bana rahe). */
  function refreshMetrics() {
    if (ixRoot()) { ixPaint(); return; }
    const card = rootEl && rootEl.querySelector('#tr-req-card');
    if (!card) return;
    const byKey = new Map(state.dview.map((dr) => [dr.key, dr]));
    card.querySelectorAll('tr[data-tr-key]').forEach((tr) => {
      const dr = byKey.get(tr.dataset.trKey);
      if (!dr) return;
      const tmp = document.createElement('tr');
      tmp.innerHTML = metricCellsHtml(dr);
      const fresh = [...tmp.querySelectorAll('[data-tr-m]')];
      tr.querySelectorAll('[data-tr-m]').forEach((td, i) => {
        const f = fresh[i];
        if (!f) return;
        td.innerHTML = f.innerHTML;
        td.className = f.className;
        if (f.title) td.title = f.title; else td.removeAttribute('title');
      });
    });
    // Footer ke total chips bhi live numbers par update karo (snapshot 0 dikhane se bachne ke liye).
    const foot = card.querySelector('[data-tr-foot]');
    if (foot) foot.innerHTML = reqFootHtml();
  }
  function updateSelUi() {
    if (ixRoot()) { ixPaintBar(); return; }
    const card = rootEl && rootEl.querySelector('#tr-req-card');
    if (!card) return;
    const n = state.sel.size;
    const selected = n ? selectedRequests() : [];
    const visible = state.dview.slice(0, state.limit);
    const visSel = visible.filter((dr) => state.sel.has(dr.key)).length;
    const lbl = card.querySelector('[data-tr-selcount]');
    if (lbl) lbl.textContent = n ? `${fmt(n)} selected${visSel < n ? ` (${fmt(n - visSel)} filter se chhupe)` : ''}` : '0 selected';
    const all = card.querySelector('[data-tr-selall]');
    if (all) { all.checked = !!visible.length && visSel === visible.length; all.indeterminate = visSel > 0 && visSel < visible.length; }
    const pr = card.querySelector('[data-tr-bulk="print"]');
    if (pr) { pr.disabled = !n; pr.textContent = n ? `🖨️ Print selected (${fmt(selected.length)})` : '🖨️ Print selected'; }
    const cp = card.querySelector('[data-tr-bulk="color-print"]');
    if (cp) { cp.disabled = !n; cp.textContent = n ? `🎨 Colorful Label (${fmt(selected.length)})` : '🎨 Colorful Label'; }
    const pf = card.querySelector('[data-tr-bulk="pdf"]');
    if (pf) { pf.disabled = !n; pf.textContent = n ? `📄 Download PDF (${fmt(selected.length)})` : '📄 Download PDF'; }
    const ap = card.querySelector('[data-tr-bulk="approve"]');
    if (ap) { const p = selected.filter((r) => (r.status || 'pending') === 'pending').length; ap.disabled = !p; ap.textContent = p ? `✅ Approve selected (${fmt(p)})` : '✅ Approve selected'; }
    const dp = card.querySelector('[data-tr-bulk="dispatch"]');
    if (dp) { const p = selected.filter((r) => (r.status || 'pending') !== 'dispatched').length; dp.disabled = !p; dp.textContent = p ? `🚚 Dispatch selected (${fmt(p)})` : '🚚 Dispatch selected'; }
    const sh = card.querySelector('[data-tr-bulk="sheet"]');
    if (sh) { const p = selected.filter((r) => r.status === 'approved' && !(r.sheetApprovalSync && r.sheetApprovalSync.at) && !(r.sheetSync && r.sheetSync.at && !r.sheetSync.error)).length; sh.disabled = !p; sh.textContent = p ? `📗 Sheet entry (${fmt(p)})` : '📗 Sheet entry'; }
    const sel = card.querySelector('[data-tr-bulk-status]');
    if (sel) sel.disabled = !n;
    const apply = card.querySelector('[data-tr-bulk="apply-status"]');
    if (apply) apply.disabled = !n || !(sel && sel.value);
    const none = card.querySelector('[data-tr-bulk="none"]');
    if (none) none.hidden = !n;
    card.querySelectorAll('tr[data-tr-key]').forEach((tr) => { if (tr.classList) tr.classList.toggle('tr-sel', state.sel.has(tr.dataset.trKey)); });
  }
  /** Selected rows → unique requests (table order me) — print / approve isi se. */
  function selectedRequests() {
    const seen = new Set();
    const out = [];
    displayRows(state.requests).forEach((dr) => {
      if (!state.sel.has(dr.key) || seen.has(dr.req.id)) return;
      seen.add(dr.req.id); out.push(dr.req);
    });
    return out;
  }
  const findDr = (key) => displayRows(state.requests).find((dr) => dr.key === key) || null;
  const drOfReq = (r) => displayRows(state.requests).find((dr) => dr.req === r) || null;
  function replaceRequest(updated) {
    if (!updated || !updated.id) return;
    reqTouched.set(updated.id, ++reqClock);
    const i = state.requests.findIndex((x) => x.id === updated.id);
    if (i >= 0) state.requests[i] = { ...state.requests[i], ...updated };
  }

  // ⚡ Admin Tag Request mutations are optimistic: UI updates immediately, server confirms in parallel.
  // Per-request sequencing prevents an older slow response/failure from overwriting a newer click.
  const reqMutationSeq = new Map();

  function optimisticRequest(r, payload) {
    if (!r || !r.id || !payload || typeof payload !== 'object') return { before: null, token: 0 };
    let before;
    try { before = JSON.parse(JSON.stringify(r)); } catch { before = { ...r, rows: Array.isArray(r.rows) ? r.rows.map((x) => ({ ...x })) : [] }; }
    const next = { ...before, rows: Array.isArray(before.rows) ? before.rows.map((x) => ({ ...x })) : [] };

    if (payload.status !== undefined) next.status = payload.status;
    if (payload.adminNote !== undefined) next.adminNote = String(payload.adminNote || '');
    if (payload.note !== undefined && (next.status || 'pending') === 'pending') next.note = String(payload.note || '');
    for (const k of ['firstBarcode', 'lastBarcode']) if (payload[k] !== undefined) { const v = String(payload[k] || '').replace(/[^\d-]/g, ''); if (v) next[k] = v; else delete next[k]; }
    for (const k of ['serialNumber', 'deviceName', 'materialDescription', 'trackingNo']) if (payload[k] !== undefined) next[k] = String(payload[k] || '');
    for (const k of ['bioQty', 'matQty']) if (payload[k] !== undefined) next[k] = Number(payload[k]) || 0;
    if (payload.itemReview || Array.isArray(payload.matUnits) || Array.isArray(payload.bioUnits)) {
      if (!next.itemAsked) next.itemAsked = ixAskedOf(before);
      if (payload.itemReview) next.itemReview = { ...(next.itemReview || {}), ...payload.itemReview };
      if (Array.isArray(payload.matUnits)) { const u = payload.matUnits.filter((x) => x.item && num(x.qty) > 0); if (u.length) { next.matUnits = u; next.matQty = u.reduce((a, x) => a + num(x.qty), 0); } }
      if (Array.isArray(payload.bioUnits) && payload.bioUnits.length) { next.bioUnits = payload.bioUnits; next.bioQty = payload.bioUnits.length; }
    }
    if (payload.itemName !== undefined) next.itemName = payload.itemName;
    if (payload.courier !== undefined) {
      const courier = String(payload.courier || '').trim();
      if (courier) next.courier = courier; else delete next.courier;
    }

    if (payload.classQty && typeof payload.classQty === 'object' && !Array.isArray(payload.classQty)) {
      const agentKey = String(payload.agentKey || '').trim();
      const inScope = (x) => !agentKey || agentKeyOf(x) === agentKey;
      const rows = next.rows;
      const tpl = rows.find(inScope) || rows[0] || {};
      const extra = payload.classData && typeof payload.classData === 'object' ? payload.classData : {};
      Object.entries(payload.classQty).slice(0, 16).forEach(([clsRaw, qtyRaw]) => {
        const cls = String(clsRaw || '').trim().toUpperCase();
        if (!/^VC\d{1,2}$/.test(cls)) return;
        const qty = Math.max(0, Math.min(100000, Math.round(Number(qtyRaw) || 0)));
        const hit = rows.find((x) => inScope(x) && String(x.cls || '').toUpperCase() === cls);
        if (hit) {
          if (hit.requested === undefined) hit.requested = Number(hit.approved) || 0;
          hit.approved = qty;
        } else if (qty > 0 && rows.length < 150) {
          const d = extra[cls] && typeof extra[cls] === 'object' ? extra[cls] : {};
          const ag = next.agent || {};
          rows.push({
            agentId: tpl.agentId || ag.agentId || '', agentName: tpl.agentName || ag.name || '',
            tl: tpl.tl || ag.tl || '', channel: (tpl.channel || ag.channel) === 'gv' ? 'gv' : 'ff',
            cls, last: Number(d.last) || 0, cur: Number(d.cur) || 0, stock: Number(d.stock) || 0,
            cover: null, priority: '', growth: 0, sugNet: 0, sugGross: 0,
            requested: 0, approved: qty, remark: 'admin optimistic edit'
          });
        }
      });
      next.total = rows.reduce((s, x) => s + (Number(x.approved) || 0), 0);
    }

    const token = (reqMutationSeq.get(r.id) || 0) + 1;
    reqMutationSeq.set(r.id, token);
    replaceRequest(next);
    return { before, token };
  }

  function putRequest(r, payload) {
    const local = optimisticRequest(r, payload);
    return FF.auth.api(`/api/tag-requests/${encodeURIComponent(r.id)}`, 'PUT', payload)
      .then((out) => {
        if (reqMutationSeq.get(r.id) === local.token) {
          if (out && out.request) replaceRequest(out.request);
          reqMutationSeq.delete(r.id);
        }
        return out;
      })
      .catch(async (err) => {
        if (reqMutationSeq.get(r.id) === local.token) {
          reqMutationSeq.delete(r.id);
          // v3.125.624 — timeout / busy (502-504, network) par server ne change apply kar diya ho sakta hai: old status wapas mat dikhao,
          // server se asli status lo (warna "approve → wapas pending" dikhta tha jabki approve ho chuka tha).
          const st = Number(err && err.status) || 0;
          if (!st || st >= 500) {
            try {
              const d = await FF.auth.api('/api/tag-requests');
              const fresh = ((d && d.requests) || []).find((x) => x.id === r.id);
              if (fresh) { replaceRequest(fresh); if (payload && payload.status && fresh.status === payload.status) return { ok: true, request: fresh, recovered: true }; throw err; }
            } catch (e2) { if (e2 === err) throw err; /* server unreachable → neeche old restore */ }
          }
          if (local.before && local.before.id) replaceRequest(local.before);
        }
        throw err;
      });
  }
  function startEdit(dr) {
    const qty = {};
    dr.rows.forEach((x) => { qty[String(x.cls).toUpperCase()] = String(num(x.approved)); });
    state.edit = { key: dr.key, qty, note: dr.req.adminNote || '', serialNumber: dr.req.serialNumber || '', deviceName: dr.req.deviceName || '', bioQty: dr.req.bioQty ? String(dr.req.bioQty) : '', matQty: dr.req.matQty ? String(dr.req.matQty) : '', materialDescription: dr.req.materialDescription || '' };
    renderReqTable();
  }
  function saveEdit() {
    const ed = state.edit;
    const dr = ed && findDr(ed.key);
    if (!dr) { state.edit = null; renderReqTable(); return; }
    const classQty = {};
    const extraData = {}; // nayi class jodi → us class ka live stock/issuance snapshot bhi bhejo
    const rec = state.index ? lookupAgent(dr.agent) : null;
    Object.entries(ed.qty).forEach(([c, v]) => {
      const qty = Math.max(0, Math.round(num(v)));
      const x = dr.rows.find((y) => String(y.cls).toUpperCase() === c);
      if (x ? num(x.approved) !== qty : qty > 0) {
        classQty[c] = qty;
        if (!x && rec && CLASS_LIST.includes(c)) { const d = classData(rec, c); extraData[c] = { stock: d.stock, last: d.last, cur: d.cur }; }
      }
    });
    const payload = {};
    if (Object.keys(classQty).length) { payload.classQty = classQty; if (dr.agentKey) payload.agentKey = dr.agentKey; if (Object.keys(extraData).length) payload.classData = extraData; }
    if (isAdmin() && clean(ed.note) !== clean(dr.req.adminNote)) payload.adminNote = clean(ed.note);
    if (hasItem('Biomatric Device', dr.req.itemName)) {
      if (clean(ed.serialNumber).length < 2) { U.toast('Enter the serial number', 'err'); return; }
      if (clean(ed.deviceName).length < 2) { U.toast('Enter the device name', 'err'); return; }
    }
    ['serialNumber', 'deviceName', 'materialDescription'].forEach((k) => { if (clean(ed[k]) !== clean(dr.req[k])) payload[k] = clean(ed[k]); });
    ['bioQty', 'matQty'].forEach((k) => { if (ed[k] !== undefined && String(ed[k] || '') !== String(dr.req[k] || '')) payload[k] = Math.max(0, Math.round(Number(ed[k]) || 0)); });
    if (!Object.keys(payload).length) { state.edit = null; renderReqTable(); U.toast('Nothing changed', 'info'); return; }
    const btn = rootEl.querySelector('.tr-editing [data-tr-op="save"]');
    if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
    const savePromise = putRequest(dr.req, payload);
    // ⚡ Save click ka result turant table me dikhao; API confirmation background me.
    state.edit = null;
    renderReqTable();
    savePromise.then(() => {
      U.toast(`💾 ${dr.agent.name} — qty updated`, 'ok');
    }).catch((err) => {
      U.toast('Save fail: ' + ((err && err.message) || ''), 'err');
      renderReqTable();
    });
  }
  // 🛡️ v3.125.723 — the server says whether a status change reached the durable store. If not (Google storage slow), re-check twice:
  // a server restart in between could bring the old status back — then say so loudly instead of showing a stale "Approved".
  function verifyStatusLater(ids, status) {
    const want = new Set(ids.map(String));
    [45000, 120000].forEach((ms, i) => setTimeout(async () => {
      try {
        const d = await FF.auth.api('/api/tag-requests');
        const lost = ((d && d.requests) || []).filter((x) => want.has(String(x.id)) && x.status !== status);
        if (lost.length) {
          lost.forEach((x) => replaceRequest(x)); renderReqTable();
          U.toast(`⚠️ ${lost.length} request(s) are back to "${lost[0].status}" after a server restart (${lost.map((x) => '#' + x.id).join(', ')}). Set them to ${status} again.`, 'err');
        } else if (i === 1) { /* confirmed */ }
      } catch { /* next check */ }
    }, ms));
  }
  function setStatus(dr, status, btn) {
    if (btn) { btn.disabled = true; }
    // ⚡ Single change = instant: row flips right away (optimistic), the save runs in the background; on failure it is restored.
    const p = putRequest(dr.req, { status });
    renderReqTable();
    p.then((out) => {
      U.toast(`${STATUS[status] ? STATUS[status].label : status} — ${dr.agent.name}`, 'ok');
      if (out && out.durable === false) { U.toast('⏳ Saving to the server storage is slow — the status will be re-checked in a minute.', 'warn'); verifyStatusLater([dr.req.id], status); }
      if (U.feedback) U.feedback('ok');
    }).catch((err) => {
      U.toast('Status update fail: ' + ((err && err.message) || ''), 'err');
      renderReqTable();
    });
    return p;
  }
  /** Full-screen progress card: "3 / 20" counter that ticks up one by one + bar, so a long save never looks stuck. */
  function progressUi(title, total, delayMs) {
    let el = null, shown = 0, target = 0, timer = null, closed = false, nowText = '', waiters = [];
    const step = Math.max(10, Math.min(45, Math.round(600 / Math.max(1, total))));
    const paint = () => {
      if (!el) return;
      const pct = total ? Math.round((shown / total) * 100) : 0;
      el.querySelector('.tr-prog-count').innerHTML = `<b>${fmt(shown)}</b> / ${fmt(total)}`;
      el.querySelector('.tr-prog-bar i').style.width = pct + '%';
      el.querySelector('.tr-prog-now').textContent = shown >= total ? '✅ Done' : (nowText || 'Saving…');
      el.classList.toggle('is-done', shown >= total);
    };
    const build = () => {
      if (el || closed) return;
      el = document.createElement('div');
      el.className = 'tr-prog'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
      el.innerHTML = `<div class="tr-prog-card"><div class="tr-prog-title">${esc(title)}</div><div class="tr-prog-count"></div><div class="tr-prog-bar"><i></i></div><div class="tr-prog-now"></div></div>`;
      document.body.appendChild(el);
      paint();
    };
    const tick = () => {
      timer = null;
      if (shown < target) { shown++; paint(); }
      if (shown < target) timer = setTimeout(tick, step);
      else { const w = waiters; waiters = []; w.forEach((fn) => fn()); }
    };
    const startTimer = delayMs > 0 ? setTimeout(build, delayMs) : (build(), null);
    return {
      /** n requests confirmed so far (counter ticks up to it). */
      set(n, label) { target = Math.min(total, Math.max(target, n)); if (label) nowText = label; paint(); if (!timer) timer = setTimeout(tick, 0); },
      label(label) { nowText = label; paint(); },
      /** Resolves once the counter has caught up with the confirmed count. */
      settled() { return shown >= target ? Promise.resolve() : new Promise((r) => waiters.push(r)); },
      async close() {
        await this.settled();
        closed = true;
        if (startTimer) clearTimeout(startTimer);
        if (el) { el.classList.add('is-done'); await new Promise((r) => setTimeout(r, 400)); el.remove(); el = null; }
      }
    };
  }
  /** Selected requests → ek saath naya status (Approved / Dispatched / Rejected / Pending). Admin only; sirf wahi requests badalti hain jinka status alag hai.
   *  Rows turant flip hote hain, server ko ek bulk call; progress card me "n / total" live. */
  async function bulkSetStatus(status) {
    if (!isAdmin()) { U.toast('Only admin can change status', 'err'); return; }
    if (!STATUS[status]) { U.toast('Choose a status first', 'info'); return; }
    const list = selectedRequests().filter((r) => (r.status || 'pending') !== status);
    if (!list.length) { U.toast(`All selected requests are already ${STATUS[status].label}`, 'info'); return; }
    const skipped = selectedRequests().length - list.length;
    const msg = `Mark ${list.length} request${list.length > 1 ? 's' : ''} as ${STATUS[status].label}?${skipped ? `\n(${skipped} already in this status will be skipped.)` : ''}`;
    if (!window.confirm(msg)) return;
    rootEl.querySelectorAll('[data-tr-bulk="approve"],[data-tr-bulk="dispatch"],[data-tr-bulk="apply-status"],[data-tr-bulk-status]').forEach((b) => { b.disabled = true; });
    const ui = progressUi(`${STATUS[status].label} · updating requests`, list.length, 0);
    ui.label('Updating…');
    // ⚡ Every row flips at once (optimistic) and the counter runs immediately; the server gets ONE call per 200 requests.
    const locals = list.map((r) => ({ r, local: optimisticRequest(r, { status }) }));
    renderReqTable();
    ui.set(list.length);
    let ok = 0, fail = 0;
    // v3.125.841 — the rows already show the new status: close the box at once; the server confirms in the background
    // (a failure puts the old status back and says so in a toast).
    ui.label('Saved'); await ui.close();
    state.sel.clear(); renderReqTable();
    for (let i = 0; i < locals.length; i += 200) {
      const chunk = locals.slice(i, i + 200);
      try {
        const out = await FF.auth.api('/api/tag-requests/bulk-status', 'POST', { ids: chunk.map((x) => x.r.id), status });
        const fresh = new Map(((out && out.requests) || []).map((x) => [x.id, x]));
        chunk.forEach(({ r, local }) => {
          const f = fresh.get(r.id);
          if (reqMutationSeq.get(r.id) === local.token) { if (f) replaceRequest(f); reqMutationSeq.delete(r.id); }
          if (!f && local.before && local.before.id) replaceRequest(local.before);
        });
        ok += fresh.size; fail += chunk.length - fresh.size;
        if (out && out.durable === false) { U.toast('⏳ Saving to the server storage is slow — the status will be re-checked in a minute.', 'warn'); verifyStatusLater([...fresh.keys()], status); }
      } catch (err) {
        chunk.forEach(({ r, local }) => { if (reqMutationSeq.get(r.id) === local.token) { reqMutationSeq.delete(r.id); if (local.before && local.before.id) replaceRequest(local.before); } });
        fail += chunk.length;
      }
    }
    renderReqTable();
    rootEl.querySelectorAll('[data-tr-bulk="approve"],[data-tr-bulk="dispatch"],[data-tr-bulk="apply-status"],[data-tr-bulk-status]').forEach((b) => { b.disabled = false; });
    U.toast(`${STATUS[status].label}: ${ok} updated${fail ? ` · ⚠️ ${fail} failed (restored)` : ''}`, fail ? 'warn' : 'ok');
    if (U.feedback) U.feedback(fail ? 'warn' : 'done');
  }
  const bulkApprove = () => { if (unsoldOk(selectedRequests().filter((r) => (r.status || 'pending') === 'pending').map(drOfReq).filter(Boolean))) bulkSetStatus('approved'); };
  function exportCsv() {
    if (FF.auth && FF.auth.can && !FF.auth.can('export')) { U.toast('No download permission', 'err'); return; }
    const rows = state.sel.size ? displayRows(state.requests).filter((dr) => state.sel.has(dr.key)) : state.dview;
    if (!rows.length) { U.toast('No rows', 'warn'); return; }
    const header = ['Date', 'Request ID', 'Status', ...(isAdmin() ? ['Dispatch priority', 'Cover (days)'] : []), 'Employee', 'Office', 'Agent', 'Agent ID', 'TL', 'Channel', 'Mobile', 'Address', 'Pincode',
      'Stock total', 'Stock VC4+VC20', 'Stock VC5+', `Last month (${U.labelYM(ymLast())})`, 'Current MTD', 'Run rate / day', 'Expected month-end', 'Growth %',
      ...(isAdmin() ? ['Suggested after stock', 'Suggested without stock deduction'] : []),
      ...CLASS_LIST.flatMap((c) => [`${c} requested`, `${c} approved`]), 'Total requested', 'Total approved', 'Note', 'Admin note', 'Source', 'Courier', 'Tracking no.', 'Courier status', 'Sent on'];
    const data = rows.map((dr) => {
      const r = dr.req, e = r.employee || {}, n = metricNumbers(metricsFor(dr));
      const cls = (c) => { const x = dr.rows.find((y) => String(y.cls).toUpperCase() === c); return x ? [x.requested === undefined ? num(x.approved) : num(x.requested), num(x.approved)] : ['', '']; };
      return [
        new Date(r.at).toLocaleString('en-IN'), r.id, r.status || 'pending', ...(isAdmin() ? (() => { const nv = needOf(dr); return [NEED[nv.key].label.replace(/^\S+\s/, ''), nv.cover === null ? '' : round1(nv.cover)]; })() : []), e.name || r.byName || '', e.office || '', dr.agent.name, dr.agent.agentId, dr.agent.tl,
        dr.agent.channel === 'gv' ? 'GV Partner' : 'First Forward', dr.contact.mobile, dr.contact.address, dr.contact.pincode,
        n.total.stock, n.core.stock, n.comm.stock, n.total.last, n.total.cur, round1(n.total.rate), n.total.exp, n.total.growth === null ? 'none last month' : round1(n.total.growth),
        ...(isAdmin() ? [n.total.suggest.net, n.total.suggest.gross] : []),
        ...CLASS_LIST.flatMap(cls), dr.requested, dr.total, r.note || '', r.adminNote || '', r.source === 'whatsapp' ? 'WhatsApp' : r.source === 'public-link' ? 'employee link' : 'login',
        ...((v) => [v.c || r.courier || '', [v, ...(v.x || [])].map((x) => x.a).filter(Boolean).join(', '), v.l || '', v.d || ''])(csOf(dr) || {})
      ];
    });
    U.downloadCsv(`tag-requests-${U.stamp()}.csv`, header, data);
    U.toast(`⬇ ${data.length} rows ka CSV`, 'ok');
  }
  function bindRequestsCard() {
    const card = rootEl.querySelector('#tr-req-card');
    if (!card) return;
    let searchTimer = null;
    card.addEventListener('click', (e) => {
      const t = e.target;
      const bulk = t.closest && t.closest('[data-tr-bulk]');
      if (bulk) {
        const op = bulk.dataset.trBulk;
        if (op === 'print') openPrint(selectedRequests(), { colorful: false });
        else if (op === 'color-print') openPrint(selectedRequests(), { colorful: true });
        else if (op === 'pdf') downloadPdf(selectedRequests(), { colorful: true });
        else if (op === 'approve') bulkApprove();
        else if (op === 'dispatch') bulkSetStatus('dispatched');
        else if (op === 'apply-status') { const sv = card.querySelector('[data-tr-bulk-status]'); bulkSetStatus(sv ? sv.value : ''); }
        else if (op === 'sheet') {
          const ids = selectedRequests().filter((r) => r.status === 'approved' && !(r.sheetApprovalSync && r.sheetApprovalSync.at) && !(r.sheetSync && r.sheetSync.at && !r.sheetSync.error)).map((r) => r.id);
          if (!ids.length) return;
          bulk.disabled = true;
          FF.auth.api('/api/tag-request-sheet/push-many', 'POST', { ids })
            .then((out) => { if (out && out.pending) { U.toast('📗 Queued — the sheet entry goes automatically (retries on its own)', 'ok'); [6000, 20000, 60000].forEach((ms) => setTimeout(() => { try { loadRequests(true); } catch { /* ignore */ } }, ms)); bulk.disabled = false; return; } U.toast(`📗 ${out.added || 0} rows added to the sheet (${out.requests || 0} requests)`, 'ok'); const at = new Date().toISOString(); state.requests.forEach((r) => { if (ids.includes(r.id)) r.sheetSync = { at, event: 'manual', tab: out.tab }; }); renderReqTable(); })
            .catch((err) => { U.toast('Sheet entry failed: ' + ((err && err.message) || ''), 'err'); bulk.disabled = false; });
        }
        else if (op === 'csv') exportCsv();
        else if (op === 'none') { state.sel.clear(); updateSelUi(); card.querySelectorAll('[data-tr-sel]').forEach((x) => { x.checked = false; }); }
        return;
      }
      const source = t.closest && t.closest('[data-tr-channel]');
      if (source) { state.filter.channel = source.dataset.trChannel || 'both'; state.limit = PAGE_ROWS; state.edit = null; renderReqTable(); return; }
      const chip = t.closest && t.closest('[data-tr-chip]');
      if (chip) { state.filter.status = chip.dataset.trChip; state.limit = PAGE_ROWS; state.edit = null; renderReqTable(); return; }
      if (pcFollowClick(t, renderReqTable)) return;
      const pcb = t.closest && t.closest('[data-tr-parcel], [data-tr-pcourier]');
      if (pcb) { if (pcb.dataset.trParcel) state.filter.parcel = pcb.dataset.trParcel === 'all' ? '' : pcb.dataset.trParcel; else state.filter.pc = pcb.dataset.trPcourier; if (state.filter.parcel || (state.filter.pc && state.filter.pc !== 'all')) state.filter.status = 'all'; state.limit = PAGE_ROWS; state.edit = null; renderReqTable(); return; }
      const act = t.closest && t.closest('[data-tr-act]');
      if (act && act.dataset.trAct === 'date-clear') { state.filter.fromDate = ''; state.filter.toDate = ''; state.limit = PAGE_ROWS; renderReqTable(); return; }
      if (act && act.dataset.trAct === 'card-toggle') { try { localStorage.setItem('ff_tr_cards2', cardsOn() ? '0' : '1'); } catch { /* private mode */ } applyCardMode(); return; }
      if (act && act.dataset.trAct === 'card-details') { try { localStorage.setItem('ff_tr_cards_detail', cardsDetail() ? '0' : '1'); } catch { /* private mode */ } applyCardMode(); return; }
      if (act && act.dataset.trAct === 'req-refresh') { loadRequests(true).then(() => { renderReqTable(); U.toast('↻ Refresh requests', 'ok'); }); return; }
      if (act && act.dataset.trAct === 'more') { state.limit += PAGE_ROWS; renderReqTable(); return; }
      if (act && act.dataset.trAct === 'recover') { openRecovery(); return; }
      if (act && act.dataset.trAct === 'notify-check') { openNotifyCheck(); return; }
      const rc = t.closest && t.closest('[data-tr-rc]');
      if (rc) {
        const op = rc.dataset.trRc;
        if (op === 'restore') restoreFromSave(rc.dataset.at, rc);
        else if (op === 'restore-storage') restoreFromSave('', rc, 'storage');
        else if (op === 'close') { state.recovery.open = false; rcHostHtml('[data-tr-rc-host]', ''); }
        else if (op === 'close-nc') { state.notifyCheck.open = false; rcHostHtml('[data-tr-nc-host]', ''); }
        return;
      }
      const opEl = t.closest && t.closest('[data-tr-op]');
      if (!opEl) return;
      const dr = findDr(opEl.dataset.key);
      if (!dr) return;
      const op = opEl.dataset.trOp;
      if (op === 'approve') { if (unsoldOk([dr])) setStatus(dr, 'approved', opEl); }
      else if (op === 'resend') resendDraft(dr);
      else if (op === 'edit') startEdit(dr);
      else if (op === 'cancel') { state.edit = null; renderReqTable(); }
      else if (op === 'save') saveEdit();
      else if (op === 'print1') openPrint([dr.req], { colorful: false });
      else if (op === 'color1') openPrint([dr.req], { colorful: true });
      else if (op === 'pdf1') downloadPdf([dr.req], { colorful: true });
      else if (op === 'copy') U.copyText(labelText(dr.req)).then((ok) => U.toast(ok ? '📋 Label text copied' : 'Copy failed', ok ? 'ok' : 'warn'));
      else if (op === 'push') {
        if (dr.req.sheetSyncHold && !window.confirm('The last sheet entry for this request was unconfirmed (Google was slow). Check the sheet first — send again only if the row is missing. Send now?')) return;
        opEl.disabled = true;
        FF.auth.api('/api/tag-request-sheet/push', 'POST', { id: dr.req.id })
          .then((out) => { if (out && out.pending) { U.toast('📗 Queued — the sheet entry goes automatically (retries on its own)', 'ok'); [6000, 20000, 60000].forEach((ms) => setTimeout(() => { try { loadRequests(true); } catch { /* ignore */ } }, ms)); opEl.disabled = false; return; } U.toast(`📗 Sheet me ${out.added} rows added (tab: ${out.tab || ''})`, 'ok'); dr.req.sheetSync = { at: new Date().toISOString(), event: 'manual', added: out.added, tab: out.tab }; renderReqTable(); })
          .catch((err) => {
            const m = String((err && err.message) || '');
            if (/Approve the Tag Request first/i.test(m)) { U.toast('Sheet push fail: on the server this request is not Approved (the approval was lost in a server restart). Set it to Approved again — the sheet entry then goes by itself.', 'err'); try { loadRequests(true); } catch { /* ignore */ } }
            else U.toast('Sheet push fail: ' + m, 'err');
            opEl.disabled = false;
          });
      } else if (op === 'del') {
        if (!window.confirm(`${dr.agent.name} request — delete it? (${fmt(dr.req.total)} tags${dr.siblings > 1 ? ` · poori request ${dr.siblings} agents ki` : ''})`)) return;
        // ⚡ Delete bhi optimistic — row turant hat jaaye; server fail ho to exact list restore.
        const oldRequests = state.requests.slice();
        state.requests = state.requests.filter((x) => x.id !== dr.req.id);
        state.sel.forEach((key) => { if (String(key).startsWith(dr.req.id + '::')) state.sel.delete(key); });
        renderReqTable();
        FF.auth.api(`/api/tag-requests/${encodeURIComponent(dr.req.id)}`, 'DELETE').then(() => {
          U.toast('🗑 Request deleted', 'ok');
        }).catch((err) => {
          state.requests = oldRequests;
          renderReqTable();
          U.toast('Delete fail: ' + ((err && err.message) || ''), 'err');
        });
      }
    });
    card.addEventListener('change', (e) => {
      const t = e.target;
      if (t.matches && t.matches('[data-tr-date]')) {
        state.filter[t.dataset.trDate] = t.value || '';
        state.limit = PAGE_ROWS;
        renderReqTable();
        return;
      }
      if (t.matches && t.matches('[data-tr-bulk-status]')) { updateSelUi(); return; }
      if (t.matches && t.matches('[data-tr-need-filter]')) { state.filter.need = t.value || 'all'; state.limit = PAGE_ROWS; state.edit = null; renderReqTable(); return; }
      if (t.matches && t.matches('[data-tr-need-sort]')) { state.sortNeed = !!t.checked; renderReqTable(); return; }
      if (t.matches && t.matches('[data-tr-sel]')) {
        if (t.checked) state.sel.add(t.dataset.trSel); else state.sel.delete(t.dataset.trSel);
        updateSelUi();
        return;
      }
      if (t.matches && t.matches('[data-tr-selall]')) {
        state.dview.slice(0, state.limit).forEach((dr) => { if (t.checked) state.sel.add(dr.key); else state.sel.delete(dr.key); });
        card.querySelectorAll('[data-tr-sel]').forEach((x) => { x.checked = state.sel.has(x.dataset.trSel); });
        updateSelUi();
        return;
      }
      if (t.matches && t.matches('[data-tr-status]')) {
        const dr = findDr(t.dataset.key);
        if (dr && t.value !== (dr.req.status || 'pending')) setStatus(dr, t.value, t);
        return;
      }
      if (t.matches && t.matches('[data-tr-bc]')) {
        const dr = findDr(t.dataset.key); if (!dr) return;
        const f = t.dataset.trBc, val = String(t.value || '').replace(/[^\d-]/g, '');
        if (val === String(dr.req[f] || '')) return;
        putRequest(dr.req, { [f]: val }).then(() => U.toast(val ? `🔢 ${f === 'firstBarcode' ? 'First' : 'Last'} barcode save` : '🔢 Barcode hata diya', 'ok')).catch((err) => { U.toast('Barcode was not saved: ' + ((err && err.message) || ''), 'err'); renderReqTable(); });
        return;
      }
      if (t.matches && t.matches('[data-tr-courier]')) {
      if (t.matches && t.matches('[data-tr-item-cell]')) {
        const dr = findDr(t.dataset.key);
        if (!dr) return;
        const box = t.closest('[data-tr-item-name]');
        const picked = box ? [...box.querySelectorAll('[data-tr-item-cell]')].filter((x) => x.checked).map((x) => x.dataset.trItemCell) : [];
        if (!picked.length) { t.checked = true; U.toast('Select at least one item', 'warn'); return; }
        const val = normalizeItemName(picked);
        if (val === normalizeItemName(dr.req.itemName)) return;
        t.disabled = true;
        putRequest(dr.req, { itemName: val }).then(() => {
          U.toast('Items: ' + itemLabel(val), 'ok');
          renderReqTable();
        }).catch((err) => {
          U.toast('Item Name was not saved: ' + ((err && err.message) || ''), 'err');
          renderReqTable();
        });
        return;
      }

        const dr = findDr(t.dataset.key);
        if (!dr) return;
        const val = clean(t.value);
        const prev = clean(dr.req.courier || '');
        if (val === prev) return;
        t.disabled = true;
        // ⚡ Courier select ka result bhi turant reflect ho.
        const p = putRequest(dr.req, { courier: val });
        renderReqTable();
        p.then(() => {
          U.toast(val ? `🚚 Courier: ${val}` : '🚚 Courier hata diya', 'ok');
        }).catch((err) => {
          U.toast('Courier was not saved: ' + ((err && err.message) || ''), 'err');
          renderReqTable();
        });
      }
    });
    card.addEventListener('input', (e) => {
      const t = e.target;
      if (t.matches && t.matches('[data-tr-search]')) {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => { state.filter.q = t.value; state.limit = PAGE_ROWS; state.edit = null; renderReqTable(); }, 180);
        return;
      }
      if (t.matches && t.matches('[data-tr-eq]') && state.edit) {
        const c = t.value.replace(/\D/g, '').slice(0, 6);
        if (c !== t.value) t.value = c;
        state.edit.qty[t.dataset.trEq] = c;
        const tr = t.closest('tr');
        const tot = tr && tr.querySelector('[data-tr-rowtotal]');
        if (tot) tot.textContent = fmt(Object.values(state.edit.qty).reduce((s, v) => s + Math.round(num(v)), 0));
        return;
      }
      if (t.matches && t.matches('[data-tr-enote]') && state.edit) state.edit.note = t.value;
      if (t.matches && t.matches('[data-tr-efield]') && state.edit) state.edit[t.dataset.trEfield] = t.value;
    });
    card.addEventListener('keydown', (e) => {
      const t = e.target;
      if (!state.edit || !(t.matches && (t.matches('[data-tr-eq]') || t.matches('[data-tr-enote]') || t.matches('[data-tr-efield]')))) return;
      if (e.key === 'Enter') { e.preventDefault(); saveEdit(); }
      else if (e.key === 'Escape') { state.edit = null; renderReqTable(); }
    });
  }

  // ==== 📥 v3.125.844 — ADMIN INBOX: queue + detail panel + dispatch flow (replaces the old wide table for admins) ====
  // Every action is optimistic (screen changes at once, server confirms in the background, a failure puts it back).
  const IX = { all: [], active: '', init: false, showFilters: false, draft: null, dispatch: null, menu: '', keysOn: false };
  const ixOn = () => isAdmin() && !isPublic();
  const ixRoot = () => (rootEl ? rootEl.querySelector('#tr-ix') : null);
  const ixInitials = (s) => String(s || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '?';
  const ixSynced = (r) => !!((r.sheetApprovalSync && r.sheetApprovalSync.at) || (r.sheetSync && r.sheetSync.at && !r.sheetSync.error));
  const ixNeedsSheet = (r) => r.status === 'approved' && !ixSynced(r);
  const ixTags = (dr) => dr.total || dr.rows.reduce((s, x) => s + num(x.approved), 0);
  function ixSheetBadge(r) {
    if (ixSynced(r)) return '<span class="ix-b ok" title="Google Sheet entry done">📗 Sheet ✓</span>';
    if (r.sheetSync && r.sheetSync.error) return `<span class="ix-b bad" title="${esc(r.sheetSync.error)}">📗 Sheet !</span>`;
    if (r.status === 'approved') return '<span class="ix-b wait" title="Sheet entry is being written">📗 writing…</span>';
    return '';
  }
  function ixSorted(list) {
    const st = state.filter.status;
    if (st === 'pending' || st === 'approved' || state.sortNeed) {
      return list.map((dr, i) => ({ dr, i, k: NEED[needOf(dr).key].rank, t: Date.parse(dr.req.at || 0) || 0 }))
        .sort((a, b) => a.k - b.k || (st === 'pending' || st === 'approved' ? a.t - b.t : a.i - b.i)).map((x) => x.dr);
    }
    return list;
  }
  /** v3.125.849 — with a priority filter on, priority is about the AGENT: show each agent once (its most actionable request:
   *  pending → approved → dispatched → rejected, newest first) and say how many more requests that agent has. */
  const IX_ST_RANK = { pending: 0, approved: 1, dispatched: 2, rejected: 3 };
  const ixAgentKey = (dr) => { const a = dr.agent || {}; const id = String(a.agentId || a.mapId || '').trim(); return `${a.channel === 'gv' ? 'gv' : 'ff'}|${id ? `id:${id}` : `n:${String(a.name || '').trim().toLowerCase().replace(/\s+/g, ' ')}`}`; };
  function ixUniqueAgents(list) {
    list.forEach((dr) => { dr.ixMore = 0; });
    if (!state.filter.need || state.filter.need === 'all' || IX.allRequests) return list;
    const best = new Map(), count = new Map();
    list.forEach((dr) => {
      const k = ixAgentKey(dr); count.set(k, (count.get(k) || 0) + 1);
      const b = best.get(k);
      const better = !b || (IX_ST_RANK[dr.req.status || 'pending'] - IX_ST_RANK[b.req.status || 'pending'] || (Date.parse(b.req.at || 0) - Date.parse(dr.req.at || 0))) < 0;
      if (better) best.set(k, dr);
    });
    return list.filter((dr) => best.get(ixAgentKey(dr)) === dr).map((dr) => { dr.ixMore = (count.get(ixAgentKey(dr)) || 1) - 1; return dr; });
  }
  // ---- 🕘 v3.125.850 — agent history: earlier requests and when they were dispatched (catch repeat requests) ----
  const ixDispatchAt = (r) => r.dispatchedAt || (r.status === 'dispatched' ? (r.updatedAt || r.approvedAt || r.at) : '');
  function ixBuildHistory(all) {
    const m = new Map();
    all.forEach((dr) => { const k = ixAgentKey(dr); if (!m.has(k)) m.set(k, []); m.get(k).push(dr); });
    m.forEach((list) => list.sort((a, b) => (Date.parse(b.req.at || 0) || 0) - (Date.parse(a.req.at || 0) || 0)));
    IX.hist = m;
  }
  const ixDaysAgo = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : null; };
  /** The agent's last dispatch BEFORE this request (null if none). */
  function ixLastDispatch(dr) {
    const list = (IX.hist && IX.hist.get(ixAgentKey(dr))) || [];
    const at = Date.parse(dr.req.at || 0) || Date.now();
    return list.filter((x) => x !== dr && x.req.status === 'dispatched' && ixDispatchAt(x.req) && (Date.parse(ixDispatchAt(x.req)) || 0) <= Math.max(at, Date.now()) && x.req.id !== dr.req.id)
      .sort((a, b) => (Date.parse(ixDispatchAt(b.req)) || 0) - (Date.parse(ixDispatchAt(a.req)) || 0))[0] || null;
  }
  function ixHistoryHtml(dr) {
    const list = ((IX.hist && IX.hist.get(ixAgentKey(dr))) || []).filter((x) => x.req.id !== dr.req.id);
    const last = ixLastDispatch(dr);
    const d = last ? ixDaysAgo(ixDispatchAt(last.req)) : null;
    const approx = last && !last.req.dispatchedAt;
    const warn = last && d !== null && d <= 7 && ['pending', 'approved'].includes(dr.req.status || 'pending');
    const head = last
      ? `<div class="ix-last ${warn ? 'warn' : ''}">${warn ? '⚠️' : '🚚'} Last dispatch: <b>${d === 0 ? 'aaj' : d === 1 ? 'kal' : `${d} din pehle`}</b> (${esc(dateLabel(ixDispatchAt(last.req)))}${approx ? ' ~' : ''}) · <b>${fmt(ixTags(last))} tags</b>${last.req.courier ? ` · ${esc(last.req.courier)}` : ''}${warn ? ' — <b>itni jaldi dobara request?</b>' : ''}</div>`
      : '<div class="ix-last">🆕 No earlier dispatch to this agent (none recorded on the site).</div>';
    const rows = list.slice(0, 6).map((x) => {
      const st = statusOf(x.req), da = ixDispatchAt(x.req);
      return `<tr><td>${esc(dateLabel(x.req.at))}</td><td>#${esc(x.req.no || String(x.req.id || '').slice(-6))}</td><td class="r">${fmt(ixTags(x))}</td><td><span class="badge ${st.tone}">${st.label}</span></td><td>${da ? `${esc(dateLabel(da))}${x.req.dispatchedAt ? '' : ' ~'}` : '—'}</td><td>${esc(x.req.courier || '')}</td></tr>`;
    }).join('');
    const totalSent = list.filter((x) => x.req.status === 'dispatched').reduce((a, x) => a + ixTags(x), 0);
    return `<div class="ix-hist"><h4>🕘 Earlier requests of this agent${list.length ? ` · ${fmt(list.length)} · ${fmt(totalSent)} tags dispatched` : ''}</h4>${head}
      ${rows ? `<table class="ix-htab"><thead><tr><th>Request</th><th>No.</th><th class="r">Tags</th><th>Status</th><th>Dispatched</th><th>Courier</th></tr></thead><tbody>${rows}</tbody></table>${list.length > 6 ? `<small class="dim">+${list.length - 6} aur purani</small>` : ''}${approx || list.some((x) => x.req.status === 'dispatched' && !x.req.dispatchedAt) ? '<small class="dim">~ = purani request, dispatch ki exact date save nahi thi (last update date dikhayi)</small>' : ''}` : ''}</div>`;
  }
  /** v3.125.1105 — the same person asked for the same class in another open request (or one sent in the last 7 days), even under a wrong agent ID. */
  function ixDoubleOf(dr) {
    if (!['pending', 'approved'].includes(dr.req.status || 'pending')) return null;
    const mob = digits(dr.contact.mobile).slice(-10), name = norm(dr.agent.name), id = String(dr.agent.agentId || '').trim(), cls = new Set(dr.rows.filter((x) => num(x.approved) > 0).map((x) => x.cls)), t = Date.parse(dr.req.at || 0) || 0;
    if (!cls.size) return null;
    return IX.all.find((o) => o.req.id !== dr.req.id && o.req.status !== 'rejected' && (o.req.status !== 'dispatched' || Date.now() - (Date.parse(ixDispatchAt(o.req)) || 0) < 7 * 864e5) && (Date.parse(o.req.at || 0) || 0) <= t
      && ((id && id === String(o.agent.agentId || '').trim()) || (mob.length === 10 && mob === digits(o.contact.mobile).slice(-10) && name === norm(o.agent.name))) && o.rows.some((x) => num(x.approved) > 0 && cls.has(x.cls))) || null;
  }
  function ixCounts(all) {
    const c = { all: all.length, pending: 0, approved: 0, dispatched: 0, rejected: 0 };
    all.forEach((dr) => { c[dr.req.status || 'pending'] = num(c[dr.req.status || 'pending']) + 1; });
    return c;
  }
  function ixKpiHtml(all) {
    const today = new Date().toDateString();
    const pend = all.filter((dr) => (dr.req.status || 'pending') === 'pending');
    const appr = all.filter((dr) => dr.req.status === 'approved');
    const hot = pend.filter((dr) => ['urgent', 'high'].includes(needOf(dr).key));
    const disp = all.filter((dr) => dr.req.status === 'dispatched' && new Date(dr.req.updatedAt || dr.req.at).toDateString() === today);
    const oldest = pend.reduce((m, dr) => Math.min(m, Date.parse(dr.req.at || 0) || m), Infinity);
    const sheetBad = state.requests.filter((r) => r.status === 'approved' && !ixSynced(r));
    const sheetErr = sheetBad.filter((r) => r.sheetSync && r.sheetSync.error).length;
    const sum = (l) => fmt(l.reduce((s, dr) => s + ixTags(dr), 0));
    const k = (key, label, val, sub, tone) => `<button type="button" class="ix-kpi ${tone}${state.filter.status === key ? ' on' : ''}" data-ix-tab="${key}"><span>${label}</span><b>${val}</b><small>${sub}</small></button>`;
    return k('pending', '⏳ Pending, to approve', fmt(pend.length), `${sum(pend)} tags${Number.isFinite(oldest) ? ` · oldest ${esc(ago(new Date(oldest).toISOString()))}` : ''}`, 'navy')
      + `<button type="button" class="ix-kpi red" data-ix-hot><span>🔥 Urgent / High</span><b>${fmt(hot.length)}</b><small>low stock cover, send first</small></button>`
      + k('approved', '✅ Approved, to dispatch', fmt(appr.length), `${sum(appr)} tags`, 'green')
      + k('dispatched', '🚚 Dispatched today', fmt(disp.length), `${sum(disp)} tags`, 'teal')
      + `<div class="ix-kpi ${sheetBad.length ? (sheetErr ? 'red' : 'amber') : 'teal'}"><span>📗 Google Sheet</span><b>${sheetBad.length ? `${fmt(sheetBad.length)} left` : '✓ All entered'}</b><small>${sheetBad.length ? (sheetErr ? `${sheetErr} error — ⋯ → Sheet entry` : 'being written…') : 'at once on approval'}</small></div>`;
  }
  function ixRowHtml(dr) {
    const r = dr.req, st = r.status || 'pending', nv = needOf(dr), nd = NEED[nv.key];
    const sel = state.sel.has(dr.key), act = IX.active === dr.key, k = esc(dr.key);
    const isTag = hasItem('FASTag', r.itemName);
    const im = ixItemModel(dr);
    const chips = (im.mat ? `<span class="ix-ichip mat${im.mat.status !== 'ok' ? ' off' : ''}" title="Material · ${IX_ST[im.mat.status][0]}">📦 ${im.mat.lines.map((l) => `${esc(l.name)} ×${fmt(im.mat.status === 'ok' ? l.send : l.asked)}`).join(', ')}${im.mat.status !== 'ok' ? ` · ${IX_ST[im.mat.status][0]}` : ''}</span>` : '')
      + (im.bio ? `<span class="ix-ichip bio${im.bio.status !== 'ok' ? ' off' : ''}" title="Biometric · ${IX_ST[im.bio.status][0]}">🖐️ ${esc(im.bio.devices.join('/'))} ×${fmt(im.bio.status === 'ok' ? im.bio.send : im.bio.asked)}${im.bio.status !== 'ok' ? ` · ${IX_ST[im.bio.status][0]}` : ''}</span>` : '');
    const tags = isTag ? rqTagsHtml(ixTags(dr), dr.rows.map((x) => ({ cls: x.cls, qty: num(x.approved) })), chips ? `<div class="ix-ichips">${chips}</div>` : '') : (chips ? `<div class="ix-ichips">${chips}</div>` : `<b>${esc(itemLabel(r.itemName))}</b>`);
    const last = ['pending', 'approved'].includes(st) ? ixLastDispatch(dr) : null, dAgo = last ? ixDaysAgo(ixDispatchAt(last.req)) : null;
    const warn = dAgo !== null && dAgo <= 7 ? `<span class="ix-b bad" title="Last dispatch ${dAgo} days ago · ${fmt(ixTags(last))} tags">Sent ${dAgo === 0 ? 'today' : dAgo === 1 ? 'yesterday' : `${dAgo} days ago`}</span>` : '';
    const dbl = ixDoubleOf(dr), dblB = dbl ? `<span class="ix-b bad" title="The same agent and class are also in request #${esc(dbl.req.no || dbl.req.id)} (${esc(statusOf(dbl.req).label)}). Check before approving.">Possible double of #${esc(dbl.req.no || dbl.req.id)}</span>` : '';
    const p = csOf(dr), c = rqCourierCells(st, r.courier, p, '', r.dispatchedAt || r.updatedAt || r.at);
    const acts = (p && p.s === 'back' ? `<button type="button" class="btn small tr-resend" data-ix-op="resend" data-key="${k}">Send again</button>` : '') + (st === 'pending' ? `<button type="button" class="btn small ix-q ok" data-ix-op="approve" data-key="${k}" title="Approve (A)">✓ Approve</button><button type="button" class="btn small ix-danger" data-ix-op="status" data-status="rejected" data-key="${k}">Reject</button>`
      : st === 'approved' ? `<button type="button" class="btn small ix-q teal" data-ix-op="dispatch1" data-key="${k}" title="Dispatch (D)">🚚 Dispatch</button>`
      : st === 'dispatched' ? (p && p.a ? `${csTrack(p, 'btn small primary')}${csCopy(csText(csAbout(dr), p), 'btn small', '📋 Copy')}` : `<button type="button" class="btn small" data-ix-op="trackno" data-key="${k}">Add tracking no.</button>${p ? csCopy(csText(csAbout(dr), p), 'btn small', '📋 Copy') : ''}`)
      : `<button type="button" class="btn small" data-ix-op="status" data-status="pending" data-key="${k}">↩ Back to Pending</button>`);
    return `<tr class="ix-row st-${esc(st)}${repOf(r) ? ' rep' : ''}${act ? ' act' : ''}${sel ? ' sel' : ''}" data-ix-key="${k}" tabindex="-1">
      <td class="rq-sel" data-l="Select"><input type="checkbox" data-ix-sel="${k}" ${sel ? 'checked' : ''} aria-label="Select ${esc(dr.agent.name)}"></td>
      <th scope="row" data-l="No. / Date">#${esc(r.no || String(r.id || '').slice(-6))}<small class="rq-sub">${esc(dateLabel(r.at))}</small><small class="rq-sub">${esc(timeLabelShort(r.at))}</small></th>
      ${rqCell('Agent', `<b class="rq-name">${esc(dr.agent.name)}</b>${dr.agent.kind === 'tl' ? ' <span class="ix-b">TL</span>' : ''}${dr.ixMore ? ` <span class="ix-b" title="This agent has more requests">+${dr.ixMore} req</span>` : ''}${st === 'pending' ? unsoldBadge(dr) : ''}<small class="rq-sub">${resolvedAgentId(dr.agent) ? `ID ${esc(resolvedAgentId(dr.agent))} · ` : ''}${dr.agent.channel === 'gv' ? 'GV' : 'FF'}</small>${dr.agent.tl ? `<small class="rq-sub">TL ${esc(dr.agent.tl)}</small>` : ''}${warn}${dblB}`)}
      ${rqCell('Mobile', dr.contact.mobile ? `<a class="rq-mob" href="tel:${esc(String(dr.contact.mobile).replace(/[^\d+]/g, ''))}">${esc(dr.contact.mobile)}</a>` : rqDash)}
      ${rqCell('Tags', tags + repBadgeHtml(r))}
      ${rqCell('Priority', `<span class="badge ${nd.tone}">${nd.label}</span><small class="rq-sub">cover ${nv.cover === null ? '—' : `${fmt(nv.cover, 1)} d`}</small>`)}
      ${rqCell('Status', `<span class="badge ${statusOf(r).tone}">${statusOf(r).label}</span><div class="rq-sheet">${ixSheetBadge(r)}</div>`)}
      ${rqCell('Courier', c.courier)}${rqCell('Tracking no. / Sent', `${c.track}${p && p.d ? `<small class="rq-sub">Sent ${c.sent}</small>` : ''}`)}${rqCell('Courier status', c.status)}
      ${rqCell('Action', `<div class="rq-acts">${acts}</div>`)}
    </tr>`;
  }
  const IX_COLS = [['<input type="checkbox" data-ix-selall aria-label="Select all visible">', 'rq-sel'], 'No. / Date', 'Agent', 'Mobile', 'Tags', 'Priority', 'Status', 'Courier', 'Tracking no. / Sent', 'Courier status', 'Action'];
  const ixTableHtml = (list) => `<table class="rq-tbl rq-adm">${rqHead(IX_COLS)}<tbody>${list.map(ixRowHtml).join('')}</tbody></table>`;
  /** Class rows of the detail panel: stock · last month · MTD · per day · suggestion · editable send qty. */
  function ixClassRows(dr) {
    const rec = state.index ? lookupAgent(dr.agent) : null;
    const m = metricsFor(dr), days = Math.max(1, num(m.days) || 1);
    const set = new Set(CLASS_LIST);
    dr.rows.forEach((x) => { const c = String(x.cls || '').toUpperCase(); if (/^VC\d+/.test(c)) set.add(c); });
    // v3.125.851 — VC20 has no class column of its own in the snapshot: VC20 = (VC4+VC20 group) − VC4, same as the profile boxes.
    let v20 = null;
    if (rec) {
      const g = groupMetrics(rec), v4 = classData(rec, 'VC4');
      v20 = { stock: Math.max(0, num(g.core.stock) - num(v4.stock)), last: Math.max(0, num(g.core.last) - num(v4.last)), cur: Math.max(0, num(g.core.cur) - num(v4.cur)) };
      if (num(rec.stock.VC20) || num(rec.cur.VC20) || num(rec.last.VC20) || v20.stock || v20.cur || v20.last) set.add('VC20');
    }
    const order = (c) => { const i = ['VC4', 'VC20', 'VC5', 'VC6', 'VC7', 'VC12', 'VC16'].indexOf(c); return i < 0 ? 50 + Number(c.slice(2)) : i; };
    const list = [...set].sort((a, b) => order(a) - order(b)).map((c) => {
      const x = dr.rows.find((y) => String(y.cls).toUpperCase() === c);
      let stock, last, cur;
      if (rec && CLASS_LIST.includes(c)) { const d = classData(rec, c); stock = d.stock; last = d.last; cur = d.cur; }
      else if (rec && c === 'VC20' && v20 && !(num(rec.stock.VC20) || num(rec.cur.VC20) || num(rec.last.VC20))) { stock = v20.stock; last = v20.last; cur = v20.cur; }
      else if (rec) { stock = num(rec.stock[c]); last = num(rec.last[c]) || num(rec.cchLast && rec.cchLast[c]); cur = num(rec.cur[c]) || num(rec.cchCur && rec.cchCur[c]); }
      else { stock = num(x && x.stock); last = num(x && x.last); cur = num(x && x.cur); }
      const sug = U.suggestPair(cur / days, stock);
      const asked = x ? (x.requested === undefined || x.requested === null ? num(x.approved) : num(x.requested)) : 0;
      return { c, stock, last, cur, rate: cur / days, sug: sug.net, gross: sug.gross, send: x ? num(x.approved) : 0, asked, has: !!x };
    }).filter((o) => o.has || o.stock || o.cur || o.last || o.sug);
    // v3.125.852 — VC4 and VC20 are the same tag: ONE "VC4/VC20" row (one stock, one suggestion, sent as VC4);
    // issuance stays visible per class in the small "VC4 · VC20" line under Nov / MTD.
    const a4 = list.find((o) => o.c === 'VC4'), a20 = list.find((o) => o.c === 'VC20');
    if (a4 || a20) {
      const z = { stock: 0, last: 0, cur: 0, send: 0, asked: 0, has: false };
      const p4 = a4 || z, p20 = a20 || z;
      const stock = p4.stock + p20.stock, last = p4.last + p20.last, cur = p4.cur + p20.cur;
      const sg = U.suggestPair(cur / days, stock);
      const merged = { c: 'VC4', label: 'VC4/VC20', stock, last, cur, rate: cur / days, sug: sg.net, gross: sg.gross, send: p4.send + p20.send, asked: p4.asked + p20.asked, has: p4.has || p20.has, split: { last: [p4.last, p20.last], cur: [p4.cur, p20.cur] }, hasV20: !!(a20 && a20.has) };
      return [merged, ...list.filter((o) => o !== a4 && o !== a20)];
    }
    return list;
  }
  // ---- 📦🖐️ v3.125.909 — Material + Biometric approved item-wise (asked qty kept in r.itemAsked) ----------
  function ixAskedOf(r) {
    const a = {};
    if (Array.isArray(r.matUnits) && r.matUnits.length) a.matUnits = r.matUnits.map((u) => ({ item: u.item, qty: u.qty }));
    if (r.matQty) a.matQty = r.matQty; if (r.materialDescription) a.materialDescription = r.materialDescription;
    if (Array.isArray(r.bioUnits) && r.bioUnits.length) a.bioUnits = r.bioUnits.map((u) => ({ device: u.device, serial: u.serial }));
    if (r.bioQty) a.bioQty = r.bioQty; if (r.deviceName) a.deviceName = r.deviceName;
    return a;
  }
  /** What the agent asked for (Material / Biometric) + what the admin is sending now. */
  function ixItemModel(dr) {
    const r = dr.req, rv = r.itemReview || {}, A = r.itemAsked || ixAskedOf(r);
    const D = IX.itemDraft && IX.itemDraft.key === dr.key ? IX.itemDraft : null;
    let mat = null, bio = null;
    if (hasItem('Matarial', r.itemName) || rv.mat || A.matUnits || A.matQty) {
      let asked = (Array.isArray(A.matUnits) ? A.matUnits : []).map((u) => ({ name: clean(u.item || ''), qty: num(u.qty) })).filter((u) => u.name && u.qty > 0);
      if (!asked.length) asked = [{ name: clean(A.materialDescription || r.materialDescription || '') || 'Material', qty: num(A.matQty || r.matQty) || 1 }];
      const cur = new Map((Array.isArray(r.matUnits) ? r.matUnits : []).map((u) => [clean(u.item || ''), num(u.qty)]));
      const status = (D && D.mat) || rv.mat || (hasItem('Matarial', r.itemName) ? 'ok' : 'hold');
      const lines = asked.map((u) => ({ name: u.name, asked: u.qty, send: D && D.matQty && D.matQty[u.name] !== undefined ? D.matQty[u.name] : (cur.has(u.name) ? cur.get(u.name) : u.qty) }));
      mat = { status, lines, asked: lines.reduce((a, x) => a + x.asked, 0), send: status === 'ok' ? lines.reduce((a, x) => a + x.send, 0) : 0 };
    }
    if (hasItem('Biomatric Device', r.itemName) || rv.bio || A.bioUnits || A.bioQty) {
      const au = Array.isArray(A.bioUnits) ? A.bioUnits : [];
      const asked = au.length || num(A.bioQty || r.bioQty) || 1;
      const devices = [...new Set(au.map((u) => clean(u.device || '')).filter(Boolean))];
      if (!devices.length) devices.push(clean(A.deviceName || r.deviceName || '') || 'Biometric device');
      const cu = Array.isArray(r.bioUnits) ? r.bioUnits : [];
      const status = (D && D.bio) || rv.bio || (hasItem('Biomatric Device', r.itemName) ? 'ok' : 'hold');
      const sendN = D && D.bioN !== undefined ? D.bioN : (cu.length || num(r.bioQty) || asked);
      const serials = D && D.serials ? D.serials : cu.map((u) => clean(u.serial || ''));
      const units = Array.from({ length: sendN }, (_, i) => ({ device: clean((cu[i] && cu[i].device) || (au[i] && au[i].device) || '') || devices[0], serial: serials[i] || '' }));
      bio = { status, asked, devices, units, send: status === 'ok' ? sendN : 0 };
    }
    return { mat, bio, dirty: !!D };
  }
  const IX_ST = { ok: ['Approved', 'ok'], hold: ['On hold', 'hold'], no: ['Rejected', 'no'] };
  /** Last time this agent was given material / a device (from the requests on the site). */
  function ixLastItem(dr, name) {
    const list = ((IX.hist && IX.hist.get(ixAgentKey(dr))) || []).filter((x) => x.req.id !== dr.req.id && ['approved', 'dispatched'].includes(x.req.status) && hasItem(name, x.req.itemName));
    const x = list.sort((a, b) => (Date.parse(ixDispatchAt(b.req) || b.req.at) || 0) - (Date.parse(ixDispatchAt(a.req) || a.req.at) || 0))[0];
    if (!x) return '';
    const what = name === 'Matarial' ? (x.req.materialDescription || `${fmt(x.req.matQty || 0)} item`) : `${x.req.deviceName || 'Device'}${x.req.bioQty > 1 ? '' : ''}`;
    return `${esc(dateLabel(ixDispatchAt(x.req) || x.req.at))} · ${esc(what)}`;
  }
  function ixItemsSummaryHtml(dr, m, tags, isTag) {
    if (!m.mat && !m.bio) return '';
    const card = (cls, label, val, sub) => `<div class="ix-isum ${cls}"><small>${label}</small><b>${val}</b><small>${sub}</small></div>`;
    return `<div class="ix-isums">
      ${isTag ? card('tag', '🏷️ FASTag', `${fmt(tags)} tags`, 'class-wise neeche') : ''}
      ${m.mat ? card('mat', '📦 Material', m.mat.lines.map((l) => `${esc(l.name)} × ${fmt(m.mat.status === 'ok' ? l.send : l.asked)}`).join(', '), `<span class="ix-ist ${IX_ST[m.mat.status][1]}">${IX_ST[m.mat.status][0]}</span> · asked ${fmt(m.mat.asked)}`) : ''}
      ${m.bio ? card('bio', '🖐️ Biometric', `${esc(m.bio.devices.join(' / '))} × ${fmt(m.bio.status === 'ok' ? m.bio.send : m.bio.asked)}`, `<span class="ix-ist ${IX_ST[m.bio.status][1]}">${IX_ST[m.bio.status][0]}</span> · asked ${fmt(m.bio.asked)}`) : ''}
    </div>`;
  }
  function ixItemsHtml(dr, m) {
    if (!m.mat && !m.bio) return '';
    const k = esc(dr.key), locked = (dr.req.status || 'pending') === 'dispatched';
    const seg = (kind, st) => `<span class="ix-seg" role="group" aria-label="${kind === 'mat' ? 'Material' : 'Biometric'} decision">${['ok', 'hold', 'no'].map((s) => `<button type="button" class="${s}${st === s ? ' on' : ''}" data-ix-op="itemst" data-kind="${kind}" data-st="${s}" data-key="${k}" ${locked ? 'disabled' : ''}>${s === 'ok' ? '✓ Approve' : s === 'hold' ? '⏸ Hold' : '✕ Reject'}</button>`).join('')}</span>`;
    const step = (attrs, v, label) => `<span class="ix-step"><button type="button" data-ix-op="itemqty" ${attrs} data-d="-1" data-key="${k}" aria-label="minus 1 ${esc(label)}" ${locked ? 'disabled' : ''}>−</button><b class="ix-istep-v">${fmt(v)}</b><button type="button" data-ix-op="itemqty" ${attrs} data-d="1" data-key="${k}" aria-label="plus 1 ${esc(label)}" ${locked ? 'disabled' : ''}>+</button></span>`;
    let h = '';
    if (m.mat) {
      const off = m.mat.status !== 'ok', last = ixLastItem(dr, 'Matarial');
      h += `<section class="ix-isec mat${off ? ' off' : ''}"><div class="ix-isec-h"><b>📦 Material</b><small>${fmt(m.mat.lines.length)} item · asked ${fmt(m.mat.asked)}</small><span class="ix-sp"></span>${seg('mat', m.mat.status)}</div>
        <table class="ix-itab"><thead><tr><th>Item</th><th class="r">Asked</th><th class="r">Send</th></tr></thead><tbody>
        ${m.mat.lines.map((l) => `<tr><td><b>${esc(l.name)}</b></td><td class="r">${fmt(l.asked)}</td><td class="r">${off ? '<span class="dim">—</span>' : step(`data-kind="mat" data-name="${esc(l.name)}"`, l.send, l.name)}${!off && l.send !== l.asked ? `<small class="ix-chg">${l.send > l.asked ? '▲' : '▼'} asked ${fmt(l.asked)}</small>` : ''}</td></tr>`).join('')}
        </tbody></table>
        <div class="ix-isec-f"><span class="ix-ist ${IX_ST[m.mat.status][1]}">${IX_ST[m.mat.status][0]}${off ? '' : ` · send ${fmt(m.mat.send)}`}</span><small>${last ? `Last material: ${last}` : 'No material was sent to this agent before'}</small></div></section>`;
    }
    if (m.bio) {
      const off = m.bio.status !== 'ok', last = ixLastItem(dr, 'Biomatric Device');
      h += `<section class="ix-isec bio${off ? ' off' : ''}"><div class="ix-isec-h"><b>🖐️ Biometric device</b><small>${esc(m.bio.devices.join(' · '))} · asked ${fmt(m.bio.asked)}</small><span class="ix-sp"></span>${seg('bio', m.bio.status)}</div>
        <div class="ix-bio-row"><span>Send</span>${off ? '<span class="dim">—</span>' : step('data-kind="bio"', m.bio.units.length, 'device')}${!off && m.bio.units.length !== m.bio.asked ? `<small class="ix-chg">${m.bio.units.length > m.bio.asked ? '▲' : '▼'} asked ${fmt(m.bio.asked)}</small>` : ''}</div>
        ${off ? '' : `<div class="ix-serials">${m.bio.units.map((u, i) => `<label><span>${esc(u.device)} #${i + 1}</span><input class="input mono" data-ix-serial="${i}" data-key="${k}" maxlength="60" placeholder="Serial no. (dispatch par)" value="${esc(u.serial)}" ${locked ? 'disabled' : ''}></label>`).join('')}</div>`}
        <div class="ix-isec-f"><span class="ix-ist ${IX_ST[m.bio.status][1]}">${IX_ST[m.bio.status][0]}${off ? '' : ` · send ${fmt(m.bio.send)}`}</span><small>${last ? `Last device: ${last}` : 'No device was sent to this agent before'}</small></div></section>`;
    }
    return `<div class="ix-isecs">${h}${m.dirty ? `<div class="ix-qty-bar"><span>Item badle — save karo</span><button type="button" class="btn small" data-ix-op="itemcancel" data-key="${k}">✕</button><button type="button" class="btn small primary" data-ix-op="itemsave" data-key="${k}">💾 Save items</button></div>` : ''}</div>`;
  }
  /** One PUT with the item decisions + units; itemName follows (a held / rejected item is not sent). */
  function ixItemsPayload(dr) {
    const m = ixItemModel(dr), r = dr.req;
    if (!m.dirty) return null;
    const payload = { itemReview: {} };
    if (m.mat) { payload.itemReview.mat = m.mat.status; if (m.mat.status === 'ok') payload.matUnits = m.mat.lines.filter((l) => l.send > 0).map((l) => ({ item: l.name, qty: l.send })); }
    if (m.bio) { payload.itemReview.bio = m.bio.status; if (m.bio.status === 'ok') payload.bioUnits = m.bio.units.map((u) => ({ device: u.device, serial: clean(u.serial || '').toUpperCase() })); }
    const want = [];
    if (hasItem('FASTag', r.itemName)) want.push('FASTag');
    if (m.bio ? m.bio.status === 'ok' && m.bio.send > 0 : hasItem('Biomatric Device', r.itemName)) want.push('Biomatric Device');
    if (m.mat ? m.mat.status === 'ok' && m.mat.send > 0 : hasItem('Matarial', r.itemName)) want.push('Matarial');
    if (want.length) { const nm = normalizeItemName(want); if (nm !== normalizeItemName(itemList(r.itemName))) payload.itemName = nm; }
    return payload;
  }
  function ixSaveItems(dr) {
    const payload = ixItemsPayload(dr), r = dr.req; if (!payload) return null;
    IX.itemDraft = null;
    const p = putRequest(r, payload);
    ixPaint(true);
    return p.then(() => U.toast(`💾 ${dr.agent.name} — items save`, 'ok')).catch((err) => { U.toast('Items save nahi hue: ' + ((err && err.message) || ''), 'err'); ixPaint(true); throw err; });
  }
  function ixItemDraftOf(dr) {
    if (!IX.itemDraft || IX.itemDraft.key !== dr.key) {
      const m = ixItemModel(dr);
      IX.itemDraft = { key: dr.key, mat: m.mat && m.mat.status, bio: m.bio && m.bio.status, matQty: m.mat ? Object.fromEntries(m.mat.lines.map((l) => [l.name, l.send])) : {}, bioN: m.bio ? m.bio.units.length : 0, serials: m.bio ? m.bio.units.map((u) => u.serial) : [] };
    }
    return IX.itemDraft;
  }
  function ixDetailHtml(dr) {
    if (!dr) return `<div class="ix-empty"><div>👈</div><b>Choose a request</b><small>Click a row to see everything here.<br>Keys: ↑ ↓ choose · A approve · D dispatch · X select · / search</small></div>`;
    const r = dr.req, st = r.status || 'pending', e = r.employee || {}, c = dr.contact;
    const n = metricNumbers(metricsFor(dr)), nv = needOf(dr), nd = NEED[nv.key];
    const rows = ixClassRows(dr);
    const draft = IX.draft && IX.draft.key === dr.key ? IX.draft.qty : null;
    const isTag = hasItem('FASTag', r.itemName);
    const sendOf = (o) => (draft && draft[o.c] !== undefined ? draft[o.c] : String(o.send));
    const totSend = rows.reduce((s, o) => s + Math.round(num(sendOf(o))), 0);
    const im = ixItemModel(dr);
    const tot = rows.reduce((a, o) => ({ stock: a.stock + o.stock, last: a.last + o.last, cur: a.cur + o.cur, rate: a.rate + o.rate, sug: a.sug + o.sug }), { stock: 0, last: 0, cur: 0, rate: 0, sug: 0 });
    const bc = barcodeRangeOf(r.firstBarcode, r.lastBarcode);
    const bcNote = !bc ? '' : !bc.ok ? `<small class="ix-bad">⚠ ${esc(bc.reason)}</small>` : bc.count === ixTags(dr) ? `<small class="ix-good">✓ ${fmt(bc.count)} barcodes = ${fmt(ixTags(dr))} tags</small>` : `<small class="ix-warn">⚠ ${fmt(bc.count)} barcodes, request ${fmt(ixTags(dr))} tags</small>`;
    const k = esc(dr.key);
    const growth = n.total.growth === null ? 'none last month' : `${n.total.growth > 0 ? '▲ +' : '▼ '}${fmt(Math.abs(n.total.growth), 0)}% vs last`;
    const primary = st === 'pending' ? `<button type="button" class="btn ix-go ok" data-ix-op="approve" data-key="${k}">${esc(ixApproveLabel(isTag ? totSend : 0, im))}</button>`
      : st === 'approved' ? `<button type="button" class="btn ix-go teal" data-ix-op="dispatch1" data-key="${k}">🚚 Dispatch</button>`
      : st === 'dispatched' ? `<button type="button" class="btn" data-ix-op="status" data-status="approved" data-key="${k}">↩ Back to Approved</button>`
      : `<button type="button" class="btn" data-ix-op="status" data-status="pending" data-key="${k}">↩ Back to Pending</button>`;
    return `<div class="ix-d-head">
        <div class="ix-av">${esc(ixInitials(dr.agent.name))}</div>
        <div class="ix-d-title"><b>${agentNameHtml(dr.agent)}</b>${agentActsHtml(dr.agent)}
          <small>#${esc(r.no || String(r.id || '').slice(-6))} · ${dr.agent.channel === 'gv' ? '🟩 GV' : '🟦 FF'}${dr.agent.kind === 'tl' ? ' TL' : ''}${dr.agent.tl ? ` · TL ${tlLink(dr.agent.tl)}` : ''} · by ${esc(e.name || r.byName || r.by || '—')} · ${esc(dateLabel(r.at))} ${esc(timeLabelShort(r.at))}</small>
          <div class="ix-d-badges"><span class="badge ${nd.tone}">${nd.label}</span><span class="badge ${statusOf(r).tone}">${statusOf(r).label}</span>${ixSheetBadge(r)}${r.source === 'whatsapp' ? '<span class="ix-b">💬 WhatsApp</span>' : r.source === 'public-link' ? '<span class="ix-b">🌐 link</span>' : ''}${dr.agent.unmatched ? '<span class="badge amber">🆕 verify</span>' : ''}${(r.dupCount || (r.dupOf || []).length) ? '<span class="badge amber" title="Another active request for this agent">🔁 dup</span>' : ''}</div>
        </div>
        <button type="button" class="ix-x" data-ix-op="close" aria-label="Close detail">✕</button>
      </div>
      ${repBoxHtml(r)}
      ${csDetailHtml(dr)}
      ${ixItemsSummaryHtml(dr, im, totSend, isTag)}
      ${isTag ? `<div class="ix-stats">
        <div class="${nv.cover !== null && nv.cover < 3 ? 'red' : nv.cover !== null && nv.cover < 7 ? 'amber' : ''}"><small>Stock cover</small><b>${nv.cover === null ? '—' : `${fmt(nv.cover, 1)} din`}</b><small>stock ${fmt(n.total.stock)}</small></div>
        <div><small>Run rate</small><b>${fmt(n.total.rate, 1)}/din</b><small>MTD ${fmt(n.total.cur)} · last ${fmt(n.total.last)}</small></div>
        <div><small>Expected month</small><b>${fmt(n.total.exp)}</b><small class="${n.total.growth === null || n.total.growth > 0 ? 'ix-good' : 'ix-bad'}">${growth}</small></div>
        <div class="teal"><small>Suggested · ${fmt(U.suggestDays())} din</small><b>${fmt(rows.reduce((a, o) => a + Math.max(0, Math.round(o.sug)), 0))}</b><small>w/o stock ${fmt(rows.reduce((a, o) => a + Math.max(0, Math.round(o.gross)), 0))}</small><button type="button" class="ix-fill" data-ix-op="fillall" data-key="${k}" title="Fill every class with its suggestion">🎯 Fill all classes</button></div>
      </div>
      <div class="ix-cls-wrap"><table class="ix-cls"><thead><tr><th>Class</th><th>Stock</th><th>${esc(U.labelYM(ymLast()).split(' ')[0] || 'Last')}</th><th>MTD</th><th>/din</th><th>🎯</th><th>✏️ Send</th></tr></thead><tbody>
        ${rows.map((o) => `<tr${num(sendOf(o)) > 0 ? ' class="on"' : ''}><td><b>${esc(o.label || o.c)}</b>${o.asked && o.asked !== num(sendOf(o)) ? `<small>req ${fmt(o.asked)}</small>` : ''}</td><td>${fmt(o.stock)}</td><td>${fmt(o.last)}${o.split ? `<small title="VC4 · VC20 issuance">${fmt(o.split.last[0])} · ${fmt(o.split.last[1])}</small>` : ''}</td><td>${fmt(o.cur)}${o.split ? `<small title="VC4 · VC20 issuance">${fmt(o.split.cur[0])} · ${fmt(o.split.cur[1])}</small>` : ''}</td><td>${fmt(o.rate, 1)}</td><td class="ix-sug"><button type="button" class="ix-sugbtn" data-ix-op="usesug" data-cls="${esc(o.c)}" data-val="${o.sug}" title="Use suggestion">${o.sug ? fmt(o.sug) : '—'}</button></td>
          <td><span class="ix-step"><button type="button" data-ix-op="qty" data-cls="${esc(o.c)}" data-d="-5" aria-label="minus 5">−</button><input data-ix-qty="${esc(o.c)}" inputmode="numeric" maxlength="6" value="${esc(sendOf(o))}" aria-label="${esc(o.c)} send qty"><button type="button" data-ix-op="qty" data-cls="${esc(o.c)}" data-d="5" aria-label="plus 5">+</button></span></td></tr>`).join('')}
        <tr class="tot"><td>Total</td><td>${fmt(tot.stock)}</td><td>${fmt(tot.last)}</td><td>${fmt(tot.cur)}</td><td>${fmt(tot.rate, 1)}</td><td>${fmt(tot.sug)}</td><td><b data-ix-tot>${fmt(totSend)}</b></td></tr>
      </tbody></table>
      <div class="ix-qty-bar" data-ix-qtybar ${draft ? '' : 'hidden'}><span>Qty badli — save karo</span><button type="button" class="btn small" data-ix-op="qtycancel">✕</button><button type="button" class="btn small primary" data-ix-op="qtysave" data-key="${k}">💾 Save qty</button></div></div>`
      : ''}
      ${ixItemsHtml(dr, im)}
      <div class="ix-d-grid">
        <div><h4>🚚 Dispatch to</h4>
          <div>${esc(dr.agent.dispatchName || c.name || dr.agent.name)}${c.who === 'employee' ? ' <small class="dim">(employee address)</small>' : ''}</div>
          ${c.mobile ? `<div><a href="tel:${esc(String(c.mobile).replace(/[^\d+]/g, ''))}">☏ ${esc(c.mobile)}</a> <button type="button" class="cp-btn" data-copy="${esc(c.mobile)}" aria-label="Copy mobile">📋</button> <a class="cp-btn" target="_blank" rel="noopener" href="${esc(U.waLink('', c.mobile))}" aria-label="WhatsApp">💬</a></div>` : ''}
          ${c.address ? `<div class="ix-addr">${esc(c.address)} <button type="button" class="cp-btn" data-copy="${esc([c.address, c.pincode].filter(Boolean).join(', '))}" aria-label="Copy address">📋</button></div>` : ''}
          ${c.pincode ? `<div><b class="ix-pin">📮 ${esc(c.pincode)}</b></div>` : ''}
          ${dr.agent.mapName || dr.agent.mapId ? `<div><small>🔗 Mapping: ${esc(dr.agent.mapName || '')}${dr.agent.mapId ? ` #${esc(dr.agent.mapId)}` : ''}</small></div>` : ''}
        </div>
        <div><h4>📦 Dispatch details</h4>
          <label class="ix-f"><span>Courier</span><select class="input" data-ix-f="courier" data-key="${k}">${courierPickOptions(r.courier).map((cn) => `<option value="${esc(cn)}" ${String(r.courier || '').toLowerCase() === cn.toLowerCase() ? 'selected' : ''}>${cn ? esc(cn) : '— select —'}</option>`).join('')}</select></label>
          <label class="ix-f"><span>First barcode</span><input class="input mono" data-ix-f="firstBarcode" data-key="${k}" inputmode="numeric" maxlength="30" value="${esc(r.firstBarcode || '')}"></label>
          <label class="ix-f"><span>Last barcode</span><input class="input mono" data-ix-f="lastBarcode" data-key="${k}" inputmode="numeric" maxlength="30" value="${esc(r.lastBarcode || '')}"></label>
          ${bcNote}
          ${st === 'approved' || st === 'dispatched' ? `<label class="ix-f"><span>Tracking no. (only when the sheet does not have it)</span><input class="input mono" data-ix-f="trackingNo" data-key="${k}" maxlength="40" autocomplete="off" value="${esc(r.trackingNo || '')}"></label>` : ''}
          ${im.mat || im.bio ? `<div class="ix-parcel"><small>📦 Parcel me jayega</small>${isTag && totSend ? `<div><span>🏷️ FASTag</span><b>${fmt(totSend)}</b></div>` : ''}${im.mat && im.mat.status === 'ok' ? im.mat.lines.filter((l) => l.send > 0).map((l) => `<div><span>📦 ${esc(l.name)}</span><b>${fmt(l.send)}</b></div>`).join('') : ''}${im.bio && im.bio.status === 'ok' && im.bio.send ? `<div><span>🖐️ ${esc(im.bio.devices.join(' / '))}</span><b>${fmt(im.bio.send)}</b></div>` : ''}${[im.mat && im.mat.status !== 'ok' ? `Material ${IX_ST[im.mat.status][0].toLowerCase()}` : '', im.bio && im.bio.status !== 'ok' ? `Biometric ${IX_ST[im.bio.status][0].toLowerCase()}` : ''].filter(Boolean).map((x) => `<div class="off"><span>${esc(x)}</span><b>—</b></div>`).join('')}</div>` : ''}
          <div class="ix-items" role="group" aria-label="Items">${ITEM_NAME_OPTIONS.map((name) => `<label class="tr-item-chip ${hasItem(name, r.itemName) ? 'on' : ''}"><input type="checkbox" data-ix-item="${esc(name)}" data-key="${k}" ${hasItem(name, r.itemName) ? 'checked' : ''}> ${ITEM_ICON[name]} ${esc(ITEM_LABEL[name])}</label>`).join('')}</div>
        </div>
      </div>
      ${ixHistoryHtml(dr)}
      <div class="ix-notes">
        ${e.name || e.office || e.mobile ? `<div><small>👤 Employee: <b>${esc(e.name || '')}</b>${e.office ? ` · ${esc(e.office)}` : ''}${e.mobile ? ` · ☏ ${esc(e.mobile)}` : ''}${r.byName && r.byName !== e.name ? ` · entry ${esc(r.byName)}` : ''}</small></div>` : ''}
        ${r.note ? `<div class="ix-note">💬 "${esc(r.note)}"</div>` : ''}
        <label class="ix-f wide"><span>Admin note</span><input class="input" data-ix-f="adminNote" data-key="${k}" maxlength="300" placeholder="optional, shown to the requester" value="${esc(r.adminNote || '')}"></label>
      </div>
      <div class="ix-d-foot">
        ${st !== 'rejected' ? `<button type="button" class="btn ix-danger" data-ix-op="status" data-status="rejected" data-key="${k}">⛔ Reject</button>` : ''}
        <span class="ix-menu-wrap"><button type="button" class="btn" data-ix-menu="label">🖨️ Label ▾</button>
          <span class="ix-menu" data-ix-menu-box="label" hidden><button type="button" data-ix-op="print1" data-key="${k}">🖨️ Print</button><button type="button" data-ix-op="color1" data-key="${k}">🎨 Colorful label</button><button type="button" data-ix-op="pdf1" data-key="${k}">📄 PDF</button><button type="button" data-ix-op="copy" data-key="${k}">📋 Copy text (WhatsApp)</button></span></span>
        <span class="ix-menu-wrap"><button type="button" class="btn" data-ix-menu="more1" aria-label="More">⋯</button>
          <span class="ix-menu" data-ix-menu-box="more1" hidden>${ixNeedsSheet(r) ? `<button type="button" data-ix-op="push" data-key="${k}">📗 Sheet entry now</button>` : ''}<button type="button" data-ix-op="status" data-status="pending" data-key="${k}">⏳ Set Pending</button><button type="button" data-ix-op="del" data-key="${k}">🗑 Delete request</button></span></span>
        <span class="ix-sp"></span>${st === 'pending' ? ixHeldNote(im) : ''}${st === 'pending' && unsoldOf(dr) ? `<span class="tr-unsold tr-unsold-lg">${esc(unsoldText(unsoldOf(dr)))}</span>` : ''}${(csOf(dr) || {}).s === 'back' ? `<button type="button" class="btn tr-resend" data-ix-op="resend" data-key="${k}">Send again</button>` : ''}${primary}
      </div>`;
  }
  function ixApproveLabel(tags, m) {
    const parts = [];
    if (tags) parts.push(`${fmt(tags)} tags`);
    if (m.mat && m.mat.status === 'ok' && m.mat.send) parts.push(m.mat.lines.filter((l) => l.send > 0).map((l) => `${fmt(l.send)} ${l.name}`).join(' + '));
    if (m.bio && m.bio.status === 'ok' && m.bio.send) parts.push(`${fmt(m.bio.send)} device`);
    return `✓ Approve ${parts.join(' + ') || ''}`.trim();
  }
  function ixHeldNote(m) {
    const h = [m.mat && m.mat.status !== 'ok' ? `Material ${m.mat.status === 'no' ? 'rejected' : 'on hold'}` : '', m.bio && m.bio.status !== 'ok' ? `Biometric ${m.bio.status === 'no' ? 'rejected' : 'on hold'}` : ''].filter(Boolean);
    return h.length ? `<small class="ix-held">${h.join(' · ')} — nahi bheja jayega</small>` : '';
  }
  function ixBarHtml() {
    const list = selectedRequests();
    if (!list.length) return '';
    const tags = list.reduce((s, r) => s + (num(r.total) || (r.rows || []).reduce((a, x) => a + num(x.approved), 0)), 0);
    const p = list.filter((r) => (r.status || 'pending') === 'pending').length;
    const d = list.filter((r) => ['pending', 'approved'].includes(r.status || 'pending')).length;
    const sh = list.filter(ixNeedsSheet).length;
    return `<b>${fmt(list.length)} selected · ${fmt(tags)} tags</b><span class="ix-sp"></span>
      ${p ? `<button type="button" class="btn ix-go ok" data-ix-bulk="approve">✓ Approve ${fmt(p)}</button>` : ''}
      ${d ? `<button type="button" class="btn ix-go teal" data-ix-bulk="dispatch">🚚 Dispatch ${fmt(d)}</button>` : ''}
      <span class="ix-menu-wrap up"><button type="button" class="btn" data-ix-menu="labels">🖨️ Labels ▾</button><span class="ix-menu" data-ix-menu-box="labels" hidden><button type="button" data-ix-bulk="print">🖨️ Print selected</button><button type="button" data-ix-bulk="color-print">🎨 Colorful labels</button><button type="button" data-ix-bulk="pdf">📄 Download PDF</button></span></span>
      <span class="ix-menu-wrap up"><button type="button" class="btn" data-ix-menu="setst">Set status ▾</button><span class="ix-menu" data-ix-menu-box="setst" hidden>${STATUS_KEYS.map((s) => `<button type="button" data-ix-bulk="st:${s}">${esc(STATUS[s].label)}</button>`).join('')}</span></span>
      <span class="ix-menu-wrap up"><button type="button" class="btn" data-ix-menu="bmore" aria-label="More">⋯</button><span class="ix-menu" data-ix-menu-box="bmore" hidden>${sh ? `<button type="button" data-ix-bulk="sheet">📗 Sheet entry (${fmt(sh)})</button>` : ''}<button type="button" data-ix-bulk="csv">⬇ CSV</button><button type="button" data-ix-bulk="none">✕ Clear selection</button></span></span>`;
  }
  function ixShellHtml() {
    return `<section class="ix" id="tr-ix">
      <div class="ix-kpis" data-ix-kpis></div>
      <div data-tr-rc-banner></div><div data-tr-rc-host></div><div data-tr-nc-host></div>
      <div class="ix-main">
        <div class="ix-list">
          <div class="ix-tools">
            <div class="ix-tabs" role="tablist" data-ix-tabs></div>
            <input class="input ix-search" data-ix-search type="search" placeholder="🔎 Agent, ID, mobile, PIN, employee" value="${esc(state.filter.q)}" aria-label="Search requests">
            <button type="button" class="btn" data-ix-act="filters" aria-expanded="${IX.showFilters}">Filters${ixFilterCount() ? ` · ${ixFilterCount()}` : ''} ▾</button>
            <span class="ix-menu-wrap"><button type="button" class="btn" data-ix-menu="page" aria-label="More">⋯</button><span class="ix-menu" data-ix-menu-box="page" hidden><button type="button" data-ix-act="refresh">↻ Refresh</button><button type="button" data-ix-act="csv">⬇ CSV (all shown)</button><button type="button" data-ix-act="recover">⏪ Restore requests</button><button type="button" data-ix-act="notify-check">🔔 Notification check</button></span></span>
          </div>
          <div class="ix-filters" data-ix-filters ${IX.showFilters ? '' : 'hidden'}></div>
          <div data-tr-pc-host></div>
          <div class="ix-rows rq-wrap" data-ix-rows>${U.spinner('Loading requests…')}</div>
          <div class="ix-more" data-ix-more></div>
          <div class="ix-bar" data-ix-bar hidden></div>
        </div>
        <aside class="ix-detail" data-ix-detail aria-label="Request detail"></aside>
      </div>
    </section>`;
  }
  function ixFilterCount() { const f = state.filter; return (f.item && f.item !== 'all' ? 1 : 0) + (f.rep ? 1 : 0) + (f.channel && f.channel !== 'both' ? 1 : 0) + (f.need && f.need !== 'all' ? 1 : 0) + (f.fromDate ? 1 : 0) + (f.toDate ? 1 : 0); }
  function ixFiltersHtml(all) {
    const f = state.filter;
    const cc = { both: all.length, ff: 0, gv: 0 }; all.forEach((dr) => { cc[dr.agent.channel === 'gv' ? 'gv' : 'ff']++; });
    const nc = { all: all.length }; NEED_KEYS.forEach((key) => { nc[key] = 0; }); all.forEach((dr) => { nc[needOf(dr).key]++; });
    const chip = (attr, v, cur, label) => `<button type="button" class="chip ${cur === v ? 'on' : ''}" ${attr}="${v}">${label}</button>`;
    return `<div><b>Source</b>${chip('data-ix-ch', 'both', f.channel || 'both', `Both ${fmt(cc.both)}`)}${chip('data-ix-ch', 'ff', f.channel, `🟦 FF ${fmt(cc.ff)}`)}${chip('data-ix-ch', 'gv', f.channel, `🟩 GV ${fmt(cc.gv)}`)}</div>
      <div><b>Items</b>${chip('data-ix-itemf', 'all', f.item || 'all', `All ${fmt(all.length)}`)}${ITEM_NAME_OPTIONS.map((nm) => chip('data-ix-itemf', nm, f.item, `${ITEM_ICON[nm]} ${esc(ITEM_LABEL[nm])} ${fmt(all.filter((dr) => hasItem(nm, dr.req.itemName)).length)}`)).join('')}<button type="button" class="chip ${f.rep ? 'on' : ''}" data-ix-rep aria-pressed="${!!f.rep}">${REP_IC} Repeat material / device ${fmt(all.filter((dr) => repOf(dr.req)).length)}</button></div>
      <div><b>Priority</b>${chip('data-ix-need', 'all', f.need || 'all', `All ${fmt(nc.all)}`)}${NEED_KEYS.map((key) => chip('data-ix-need', key, f.need, `${NEED[key].label} ${fmt(nc[key])}`)).join('')}<label class="ix-chk"><input type="checkbox" data-ix-sortneed ${state.sortNeed ? 'checked' : ''}> Priority first</label>${f.need && f.need !== 'all' ? `<label class="ix-chk"><input type="checkbox" data-ix-allreq ${IX.allRequests ? 'checked' : ''}> Har request alag dikhao</label>` : ''}</div>
      <div><b>Date</b><input class="input" type="date" data-ix-date="fromDate" value="${esc(f.fromDate || '')}" aria-label="From date"> – <input class="input" type="date" data-ix-date="toDate" value="${esc(f.toDate || '')}" aria-label="To date"><button type="button" class="btn small" data-ix-act="clearf">Clear filters</button></div>`;
  }
  function ixTabsHtml(c) {
    const t = (k, label) => `<button type="button" role="tab" class="${state.filter.status === k ? 'on' : ''}" aria-selected="${state.filter.status === k}" data-ix-tab="${k}">${label} <span>${fmt(c[k] || 0)}</span></button>`;
    return t('pending', '⏳ Pending') + t('approved', '✅ Approved') + t('dispatched', '🚚 Dispatched') + t('rejected', '⛔ Rejected') + t('all', 'All');
  }
  // v3.125.1105 — only what really changed is drawn again. Before, every check of the list rebuilt the whole page part and it flickered.
  function ixSet(el, html) { if (!el || el.__ixHtml === html) return false; el.innerHTML = html; el.__ixHtml = html; el.__ixRows = null; return true; }
  function ixPaintRows(host, shown) {
    const body = host.querySelector('table.rq-adm > tbody'), now = shown.map((dr) => [dr.key, ixRowHtml(dr)]);
    if (!body || !host.__ixRows || new Set(now.map((x) => x[0])).size !== now.length) { host.innerHTML = ixTableHtml(shown); host.__ixHtml = ''; host.__ixRows = new Map(now); return; }
    const old = new Map([...body.children].map((tr) => [tr.dataset.ixKey, tr])), had = host.__ixRows, keep = new Set(now.map((x) => x[0]));
    old.forEach((tr, key) => { if (!keep.has(key)) tr.remove(); });
    let at = body.firstElementChild;
    now.forEach(([key, html]) => {
      let tr = old.get(key);
      if (!tr || had.get(key) !== html) {
        const t = document.createElement('tbody'); t.innerHTML = html; const next = t.firstElementChild;
        if (tr) { if (at === tr) at = next; tr.replaceWith(next); }
        tr = next;
      }
      if (tr === at) at = at.nextElementSibling; else body.insertBefore(tr, at);
    });
    host.__ixRows = new Map(now);
  }
  /** After an approval the sheet entry needs a few seconds: look again. Many approvals in a row share these looks. */
  const ixLookTimers = [];
  function ixLookAgain() {
    ixLookTimers.splice(0).forEach(clearTimeout);
    [4000, 12000, 30000].forEach((ms) => { const t = setTimeout(() => { loadRequests(true).then(() => { if (ixRoot()) ixPaint(); }); }, ms); if (t && t.unref) t.unref(); ixLookTimers.push(t); });
  }
  function ixPaint(full) {
    const root = ixRoot();
    if (!root) return;
    const all = displayRows(state.requests);
    const keys = new Set(all.map((dr) => dr.key));
    [...state.sel].forEach((key) => { if (!keys.has(key)) state.sel.delete(key); });
    ixBuildHistory(all); IX.all = all;
    state.dview = ixUniqueAgents(ixSorted(filterRows(all)));
    const c = ixCounts(all);
    const q = (s) => root.querySelector(s);
    ixSet(q('[data-ix-kpis]'), ixKpiHtml(all));
    ixSet(q('[data-ix-tabs]'), ixTabsHtml(c));
    const pcHost = q('[data-tr-pc-host]'); if (pcHost) ixSet(pcHost, courierBarHtml(all));
    const fl = q('[data-ix-filters]'); if (fl && IX.showFilters && !fl.contains(document.activeElement)) ixSet(fl, ixFiltersHtml(all));
    const fb = q('[data-ix-act="filters"]'); if (fb) ixSet(fb, `Filters${ixFilterCount() ? ` · ${ixFilterCount()}` : ''} ▾`);
    const banner = q('[data-tr-rc-banner]'); if (banner) ixSet(banner, recoveryBannerHtml());
    const shown = state.dview.slice(0, state.limit);
    const rowsEl = q('[data-ix-rows]');
    if (state.reqError && !state.requests.length) ixSet(rowsEl, `<div class="ix-none">⚠️ Requests load nahi hui: ${esc(state.reqError)} <button class="btn small" data-ix-act="refresh">↻ Retry</button></div>`);
    else if (!state.reqLoaded) ixSet(rowsEl, U.spinner('Loading requests…'));
    else if (!shown.length) ixSet(rowsEl, `<div class="ix-none">${state.filter.status === 'pending' && !state.filter.q ? '🎉 No pending request, all done!' : '🔎 No request in this filter.'} <button type="button" class="btn small" data-ix-tab="all">Show all</button></div>`);
    else ixPaintRows(rowsEl, shown);
    const more = q('[data-ix-more]');
    ixSet(more, state.dview.length > shown.length ? `<button type="button" class="btn small" data-ix-act="more">⬇ ${fmt(state.dview.length - shown.length)} more</button>` : (shown.length ? `<small class="dim">${fmt(shown.length)} requests · ${fmt(shown.reduce((s, dr) => s + ixTags(dr), 0))} tags</small>` : ''));
    // keep a valid active row: first one in the list when nothing is chosen (desktop only)
    if (IX.active && !keys.has(IX.active)) IX.active = '';
    ixPaintDetail(full);
    ixPaintBar();
  }
  function ixPaintDetail(force) {
    const root = ixRoot(); if (!root) return;
    const box = root.querySelector('[data-ix-detail]');
    const dr = IX.active ? findDr(IX.active) : null;
    // never wipe what the admin is typing in the panel
    if (!force && box.dataset.key === (dr ? dr.key : '') && box.contains(document.activeElement) && document.activeElement.matches('input,select,textarea')) return;
    box.dataset.key = dr ? dr.key : '';
    { const html = ixDetailHtml(dr); if (force) { box.innerHTML = html; box.__ixHtml = html; } else if (!ixSet(box, html)) return; }
    box.classList.toggle('open', !!dr);
    // v3.125.1075 — the panel starts under the top bar, so its header (name, close) is never hidden behind it
    try { const tb = document.querySelector('.topbar'); const top = tb ? Math.max(0, Math.round(tb.getBoundingClientRect().bottom)) : 0; box.style.top = `${top}px`; box.style.borderRadius = top ? '16px 0 0 0' : ''; } catch { /* the CSS default stays */ }
    try { if (FF.newAgentTag) FF.newAgentTag.paint(box); } catch { /* optional */ }
  }
  function ixPaintBar() {
    const root = ixRoot(); if (!root) return;
    const bar = root.querySelector('[data-ix-bar]');
    const html = ixBarHtml();
    ixSet(bar, html); bar.hidden = !html;
    const vis = state.dview.slice(0, state.limit), n = vis.filter((dr) => state.sel.has(dr.key)).length;
    const all = root.querySelector('[data-ix-selall]');
    if (all) { all.checked = !!vis.length && n === vis.length; all.indeterminate = n > 0 && n < vis.length; }
    root.querySelectorAll('.ix-row').forEach((el) => { const s = state.sel.has(el.dataset.ixKey); el.classList.toggle('sel', s); const cb = el.querySelector('[data-ix-sel]'); if (cb) cb.checked = s; });
  }
  function ixSelect(key, scroll) {
    IX.active = key; IX.draft = null; IX.itemDraft = null;
    const root = ixRoot(); if (!root) return;
    root.querySelectorAll('.ix-row').forEach((el) => el.classList.toggle('act', el.dataset.ixKey === key));
    ixPaintDetail(true);
    if (scroll) { const el = root.querySelector(`.ix-row[data-ix-key="${CSS.escape(key)}"]`); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }); }
  }
  /** Change many requests' status in one go — optimistic, one server call per 200, Undo in the toast. */
  async function ixSetStatusMany(list, status, opts) {
    const o = opts || {};
    list = list.filter((r) => (r.status || 'pending') !== status);
    if (!list.length) return;
    const prev = new Map(list.map((r) => [r.id, r.status || 'pending']));
    const locals = list.map((r) => ({ r, local: optimisticRequest(r, { status }) }));
    if (!o.keepSel) state.sel.clear();
    ixPaint();
    if (!o.silent) {
      U.toast(`${STATUS[status].label} · ${list.length} request${list.length > 1 ? 's' : ''}${status === 'approved' ? ' · 📗 entering in the sheet' : ''}`, 'ok', o.noUndo ? undefined : { action: { label: 'Undo', run: () => ixUndo(prev) } });
      if (U.feedback) U.feedback('ok');
    }
    let fail = 0;
    for (let i = 0; i < locals.length; i += 200) {
      const chunk = locals.slice(i, i + 200);
      try {
        const out = chunk.length === 1
          ? await FF.auth.api(`/api/tag-requests/${encodeURIComponent(chunk[0].r.id)}`, 'PUT', { status }).then((x) => ({ requests: x && x.request ? [x.request] : [], durable: x && x.durable }))
          : await FF.auth.api('/api/tag-requests/bulk-status', 'POST', { ids: chunk.map((x) => x.r.id), status });
        const fresh = new Map(((out && out.requests) || []).map((x) => [x.id, x]));
        chunk.forEach(({ r, local }) => {
          const f = fresh.get(r.id);
          if (reqMutationSeq.get(r.id) === local.token) { if (f) replaceRequest(f); reqMutationSeq.delete(r.id); }
          if (!f) { fail++; if (local.before && local.before.id) replaceRequest(local.before); }
        });
        if (out && out.durable === false) verifyStatusLater([...fresh.keys()], status);
      } catch (err) {
        // timeout / restart: the server may have applied it — read the truth before putting anything back
        let truth = null;
        try { const d = await FF.auth.api('/api/tag-requests'); truth = new Map(((d && d.requests) || []).map((x) => [x.id, x])); } catch { /* unreachable */ }
        chunk.forEach(({ r, local }) => {
          if (reqMutationSeq.get(r.id) !== local.token) return;
          reqMutationSeq.delete(r.id);
          const t = truth && truth.get(r.id);
          if (t) { replaceRequest(t); if (t.status !== status) fail++; } else { fail++; if (local.before && local.before.id) replaceRequest(local.before); }
        });
      }
    }
    ixPaint();
    if (fail) U.toast(`⚠️ ${fail} request(s) save nahi hui — wapas pehle jaisi. Dobara try karo.`, 'err');
    if (status === 'approved') ixLookAgain();
  }
  function ixUndo(prev) {
    const groups = new Map();
    prev.forEach((st, id) => { const r = state.requests.find((x) => x.id === id); if (r) { if (!groups.has(st)) groups.set(st, []); groups.get(st).push(r); } });
    groups.forEach((list, st) => ixSetStatusMany(list, st, { noUndo: true }));
  }
  /** Save one field of a request at once (courier, barcode, note, items) — no reload, no waiting. */
  function ixSaveField(dr, field, value, okMsg) {
    if (String(dr.req[field] || '') === String(value || '')) return;
    putRequest(dr.req, { [field]: value }).then(() => { if (okMsg) U.toast(okMsg, 'ok'); ixPaint(); if (field === 'trackingNo') return loadRequests(true).then(() => ixPaint()); })
      .catch((err) => { U.toast('Save nahi hua: ' + ((err && err.message) || ''), 'err'); ixPaint(true); });
    ixPaint();
  }
  /** The typed quantities that differ from the request, as the server wants them; null = nothing changed. */
  function ixQtyPayload(dr) {
    const d = IX.draft && IX.draft.key === dr.key ? IX.draft.qty : null;
    if (!d) return null;
    const rec = state.index ? lookupAgent(dr.agent) : null;
    const classQty = {}, extra = {};
    Object.entries(d).forEach(([c, v]) => {
      const qty = Math.max(0, Math.round(num(v)));
      const x = dr.rows.find((y) => String(y.cls).toUpperCase() === c);
      if (x ? num(x.approved) !== qty : qty > 0) {
        classQty[c] = qty;
        if (!x && rec && CLASS_LIST.includes(c)) { const cd = classData(rec, c); extra[c] = { stock: cd.stock, last: cd.last, cur: cd.cur }; }
      }
    });
    // VC4/VC20 is one row sent as VC4: an old VC20 qty on the request is folded into it
    if (classQty.VC4 !== undefined || (d.VC4 !== undefined)) {
      const x20 = dr.rows.find((y) => String(y.cls).toUpperCase() === 'VC20');
      if (x20 && num(x20.approved) > 0) { classQty.VC20 = 0; if (classQty.VC4 === undefined) classQty.VC4 = Math.max(0, Math.round(num(d.VC4))); }
    }
    if (!Object.keys(classQty).length) return null;
    return { classQty, ...(dr.agentKey ? { agentKey: dr.agentKey } : {}), ...(Object.keys(extra).length ? { classData: extra } : {}) };
  }
  /** Approve: quantities, items and the status go in one call, and the list moves on at once.
   *  Before v3.125.1024 the quantities were saved first (up to 4 s) and only then the request was approved: it looked stuck. */
  function ixApprove(dr) {
    if (!dr || (dr.req.status || 'pending') !== 'pending') return;
    const r = dr.req, list = state.dview, i = list.findIndex((x) => x.key === dr.key), next = list[i + 1] || list[i - 1], qty = ixQtyPayload(dr), items = IX.itemDraft && IX.itemDraft.key === dr.key ? ixItemsPayload(dr) : null;
    if (IX.active === dr.key && state.filter.status === 'pending') IX.active = next ? next.key : '';
    if (IX.draft && IX.draft.key === dr.key) IX.draft = null; if (IX.itemDraft && IX.itemDraft.key === dr.key) IX.itemDraft = null;
    if (!qty && !items) { ixSetStatusMany([r], 'approved'); return; }
    const p = putRequest(r, { ...(items || {}), ...(qty || {}), status: 'approved' }); state.sel.delete(dr.key); ixPaint(true);
    U.toast(`${STATUS.approved.label} · ${dr.agent.name}`, 'ok', { action: { label: 'Undo', run: () => ixUndo(new Map([[r.id, 'pending']])) } }); if (U.feedback) U.feedback('ok');
    p.then((out) => { if (out && out.durable === false) verifyStatusLater([r.id], 'approved'); if (ixRoot()) ixPaint(); ixLookAgain(); })
      .catch((err) => { U.toast('Not approved: ' + ((err && err.message) || ''), 'err'); if (ixRoot()) ixPaint(true); });
  }
  function ixSaveQty(dr) {
    if (!IX.draft || IX.draft.key !== dr.key) return;
    const payload = ixQtyPayload(dr); IX.draft = null;
    if (!payload) { ixPaintDetail(true); return; }
    const p = putRequest(dr.req, payload);
    ixPaint(true);
    p.then(() => U.toast(`💾 ${dr.agent.name} — qty save`, 'ok')).catch((err) => { U.toast('Qty save nahi hui: ' + ((err && err.message) || ''), 'err'); ixPaint(true); });
    return p;
  }
  // ---- 🚚 Dispatch sheet: barcodes + courier per request, label preview, one Confirm ----
  function ixOpenDispatch(list) {
    list = list.filter((r) => ['pending', 'approved'].includes(r.status || 'pending'));
    if (!list.length) { U.toast('Sirf Pending / Approved request dispatch hoti hai', 'info'); return; }
    IX.dispatch = { ids: list.map((r) => r.id), vals: Object.fromEntries(list.map((r) => [r.id, { courier: r.courier || '', firstBarcode: r.firstBarcode || '', lastBarcode: r.lastBarcode || '' }])) };
    ixPaintDispatch();
  }
  function ixDispatchHtml() {
    const D = IX.dispatch;
    const reqs = D.ids.map((id) => state.requests.find((r) => r.id === id)).filter(Boolean);
    const tags = reqs.reduce((s, r) => s + num(r.total), 0);
    const pend = reqs.filter((r) => (r.status || 'pending') === 'pending').length;
    const row = (r) => {
      const v = D.vals[r.id] || {};
      const dr = displayRows([r])[0] || { agent: { name: '—' }, contact: {} };
      const bc = barcodeRangeOf(v.firstBarcode, v.lastBarcode);
      const note = !bc ? '<small class="dim">Barcode optional</small>' : !bc.ok ? `<small class="ix-bad">⚠ ${esc(bc.reason)}</small>` : bc.count === num(r.total) ? `<small class="ix-good">✓ ${fmt(bc.count)} barcodes = ${fmt(r.total)} tags</small>` : `<small class="ix-warn">⚠ ${fmt(bc.count)} barcodes · request ${fmt(r.total)} tags</small>`;
      return `<div class="ix-dp-row"><div><b>${esc(dr.agent.name)}</b><small>#${esc(r.no || String(r.id).slice(-6))} · ${esc(dr.contact.pincode || '')} · <b>${fmt(r.total)} tags</b>${(r.status || 'pending') === 'pending' ? ' · <span class="badge amber">pending</span>' : ''}</small></div>
        <label class="ix-f"><span>First barcode</span><input class="input mono" data-ix-dp="firstBarcode" data-id="${esc(r.id)}" value="${esc(v.firstBarcode)}" inputmode="numeric" maxlength="30"></label>
        <label class="ix-f"><span>Last barcode</span><input class="input mono" data-ix-dp="lastBarcode" data-id="${esc(r.id)}" value="${esc(v.lastBarcode)}" inputmode="numeric" maxlength="30"></label>
        <label class="ix-f"><span>Courier</span><select class="input" data-ix-dp="courier" data-id="${esc(r.id)}">${courierPickOptions(v.courier).map((cn) => `<option value="${esc(cn)}" ${String(v.courier || '').toLowerCase() === cn.toLowerCase() ? 'selected' : ''}>${cn ? esc(cn) : '— select —'}</option>`).join('')}</select></label>
        ${ccHint(dr.contact.pincode) ? `<small class="ix-cc-hint">${ccHint(dr.contact.pincode)}</small>` : ''}<div class="ix-dp-note" data-ix-dpnote="${esc(r.id)}">${note}</div></div>`;
    };
    return `<div class="ix-dp-card" role="dialog" aria-modal="true" aria-label="Dispatch">
      <div class="ix-dp-head"><b>🚚 Dispatch · ${fmt(reqs.length)} request${reqs.length > 1 ? 's' : ''} · ${fmt(tags)} tags</b><button type="button" class="ix-x" data-ix-dpop="close" aria-label="Close">✕</button></div>
      ${reqs.length > 1 ? `<div class="ix-dp-all"><span>Sab ka courier:</span>${courierPickOptions('').filter(Boolean).map((cn) => `<button type="button" class="chip" data-ix-dpop="allcourier" data-v="${esc(cn)}">${esc(cn)}</button>`).join('')}</div>` : ''}
      <div class="ix-dp-rows">${reqs.map(row).join('')}</div>
      ${pend ? `<div class="ix-dp-info">ℹ️ ${pend} request abhi Pending hai — Confirm par pehle Approve (📗 sheet entry) phir Dispatch.</div>` : ''}
      <div class="ix-dp-foot"><button type="button" class="btn" data-ix-dpop="print">🖨️ Print labels</button><button type="button" class="btn" data-ix-dpop="pdf">📄 PDF</button><span class="ix-sp"></span><button type="button" class="btn" data-ix-dpop="close">Cancel</button><button type="button" class="btn ix-go teal" data-ix-dpop="confirm">🚚 Confirm dispatch</button></div>
    </div>`;
  }
  function ixPaintDispatch() {
    let host = document.getElementById('ix-dp');
    if (!IX.dispatch) { if (host) host.remove(); return; }
    if (!host) {
      host = document.createElement('div'); host.id = 'ix-dp'; host.className = 'ix-dp';
      document.body.appendChild(host);
      host.addEventListener('click', ixDispatchClick);
      host.addEventListener('input', ixDispatchInput);
      host.addEventListener('change', ixDispatchInput);
    }
    host.innerHTML = ixDispatchHtml();
    const first = host.querySelector('[data-ix-dp="firstBarcode"]'); if (first) first.focus();
  }
  function ixDispatchInput(e) {
    const t = e.target, D = IX.dispatch;
    if (!D || !t.matches || !t.matches('[data-ix-dp]')) return;
    const v = D.vals[t.dataset.id] || (D.vals[t.dataset.id] = {});
    v[t.dataset.ixDp] = t.dataset.ixDp === 'courier' ? clean(t.value) : String(t.value || '').replace(/[^\d-]/g, '');
    const r = state.requests.find((x) => x.id === t.dataset.id);
    const box = document.querySelector(`[data-ix-dpnote="${CSS.escape(t.dataset.id)}"]`);
    if (box && r) {
      const bc = barcodeRangeOf(v.firstBarcode, v.lastBarcode);
      box.innerHTML = !bc ? '<small class="dim">Barcode optional</small>' : !bc.ok ? `<small class="ix-bad">⚠ ${esc(bc.reason)}</small>` : bc.count === num(r.total) ? `<small class="ix-good">✓ ${fmt(bc.count)} barcodes = ${fmt(r.total)} tags</small>` : `<small class="ix-warn">⚠ ${fmt(bc.count)} barcodes · request ${fmt(r.total)} tags</small>`;
    }
  }
  function ixDispatchSaveFields() {
    const D = IX.dispatch;
    const jobs = [];
    D.ids.forEach((id) => {
      const r = state.requests.find((x) => x.id === id); if (!r) return;
      const v = D.vals[id] || {}, payload = {};
      ['courier', 'firstBarcode', 'lastBarcode'].forEach((k) => { if (String(v[k] || '') !== String(r[k] || '')) payload[k] = v[k] || ''; });
      if (Object.keys(payload).length) jobs.push(putRequest(r, payload).catch((err) => { U.toast(`Barcode/courier save nahi hua (${r.id}): ${(err && err.message) || ''}`, 'err'); }));
    });
    return Promise.all(jobs);
  }
  async function ixDispatchClick(e) {
    const t = e.target.closest && e.target.closest('[data-ix-dpop]');
    if (!t) { if (e.target === e.currentTarget) { IX.dispatch = null; ixPaintDispatch(); } return; }
    const D = IX.dispatch; if (!D) return;
    const op = t.dataset.ixDpop;
    const reqs = () => D.ids.map((id) => state.requests.find((r) => r.id === id)).filter(Boolean);
    if (op === 'close') { IX.dispatch = null; ixPaintDispatch(); return; }
    if (op === 'allcourier') { D.ids.forEach((id) => { (D.vals[id] || (D.vals[id] = {})).courier = t.dataset.v; }); ixPaintDispatch(); return; }
    if (op === 'print' || op === 'pdf') {
      await ixDispatchSaveFields();
      if (op === 'print') openPrint(reqs(), { colorful: true }); else downloadPdf(reqs(), { colorful: true });
      return;
    }
    if (op === 'confirm') {
      const list = reqs();
      const bad = list.filter((r) => { const v = D.vals[r.id] || {}; const bc = barcodeRangeOf(v.firstBarcode, v.lastBarcode); return bc && !bc.ok; });
      if (bad.length && !window.confirm(`${bad.length} request(s) have a barcode mistake. Dispatch anyway?`)) return;
      const saving = ixDispatchSaveFields();
      IX.dispatch = null; ixPaintDispatch();
      await saving;
      const pend = list.filter((r) => (r.status || 'pending') === 'pending');
      if (pend.length) await ixSetStatusMany(pend, 'approved', { silent: true, keepSel: true });
      const prev = new Map(list.map((r) => [r.id, r.status === 'dispatched' ? 'dispatched' : 'approved']));
      await ixSetStatusMany(list, 'dispatched', { silent: true });
      U.toast(`🚚 ${list.length} dispatched${pend.length ? ` · ${pend.length} approve + 📗 sheet` : ''}`, 'ok', { action: { label: 'Undo', run: () => ixUndo(prev) } });
      if (U.feedback) U.feedback('done');
    }
  }
  function renderInbox() {
    const body = bodyEl();
    if (!body) return;
    state.edit = null;
    if (!IX.init) { IX.init = true; if (state.filter.status === 'all') state.filter.status = 'pending'; state.limit = Math.max(state.limit, 60); }
    body.innerHTML = ixShellHtml();
    bindInbox();
    if (state.recovery.open) rcHostHtml('[data-tr-rc-host]', recoveryCardHtml());
    if (state.notifyCheck.open) rcHostHtml('[data-tr-nc-host]', notifyCheckCardHtml());
    ixPaint(true);
    loadRequests(false).then(() => {
      if (!ixRoot()) return;
      // nothing pending? open the Approved queue instead of an empty list
      if (!IX.pendingChecked) { IX.pendingChecked = true; const all = displayRows(state.requests); if (state.filter.status === 'pending' && !all.some((dr) => (dr.req.status || 'pending') === 'pending') && all.some((dr) => dr.req.status === 'approved')) state.filter.status = 'approved'; }
      ixPaint(true);
    });
    initIndex().catch(() => {});
    // live: new requests appear without a refresh (within about 4 s while the inbox is open and the tab is visible)
    clearInterval(IX.poll);
    IX.poll = setInterval(() => {
      if (!ixRoot()) { clearInterval(IX.poll); return; }
      if (document.hidden || IX.dispatch || reqMutationSeq.size) return;
      if (IX.revBusy) return;
      IX.revBusy = true;
      FF.auth.api('/api/tag-requests/rev').then((v) => {   // ⚡ v3.125.985 — a tiny question every 4 s; the list is read only when it changed
      const due = Date.now() - (IX.fullAt || 0) > 60e3;
      if (!ixRoot() || document.hidden || IX.dispatch || reqMutationSeq.size || (v && v.rev === IX.rev && !due)) return;
      IX.rev = v && v.rev; IX.fullAt = Date.now();
      const before = state.requests.length;
      return loadRequests(true).then(() => { if (ixRoot()) { ixPaint(); if (state.requests.length > before) U.toast(`🆕 ${state.requests.length - before} nayi tag request`, 'info'); } });
      }).catch(() => {}).finally(() => { IX.revBusy = false; });
    }, 4e3);
    if (IX.poll && IX.poll.unref) IX.poll.unref();   // never keeps a test process alive
  }
  function ixKeys(e) {
    const root = ixRoot();
    if (!root || IX.dispatch || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && t.matches && t.matches('input,select,textarea,[contenteditable="true"]')) { if (e.key === 'Escape') t.blur(); return; }
    if (e.key === 'Escape' && IX.active) { IX.active = ''; IX.draft = null; IX.itemDraft = null; ixPaint(true); return; }
    const list = state.dview.slice(0, state.limit);
    const i = list.findIndex((dr) => dr.key === IX.active);
    const dr = i >= 0 ? list[i] : null;
    const k = e.key.toLowerCase();
    if (k === 'arrowdown' || k === 'j') { e.preventDefault(); const n = list[Math.min(list.length - 1, i + 1)]; if (n) ixSelect(n.key, true); }
    else if (k === 'arrowup' || k === 'k') { e.preventDefault(); const n = list[Math.max(0, i - 1)]; if (n) ixSelect(n.key, true); }
    else if (k === '/') { e.preventDefault(); const s = root.querySelector('[data-ix-search]'); if (s) s.focus(); }
    else if (k === 'x' && dr) { if (state.sel.has(dr.key)) state.sel.delete(dr.key); else state.sel.add(dr.key); ixPaintBar(); }
    else if (k === 'a' && dr && (dr.req.status || 'pending') === 'pending') ixApprove(dr);
    else if (k === 'd' && dr) ixOpenDispatch([dr.req]);
  }
  function bindInbox() {
    const root = ixRoot();
    if (!root) return;
    if (!IX.keysOn) { IX.keysOn = true; document.addEventListener('keydown', ixKeys); }
    let searchTimer = null;
    const closeMenus = (except) => root.querySelectorAll('[data-ix-menu-box]').forEach((m) => { if (m !== except) m.hidden = true; });
    if (!IX.docClick) { IX.docClick = (e) => { const r = ixRoot(); if (r && !(e.target.closest && e.target.closest('.ix-menu-wrap'))) r.querySelectorAll('[data-ix-menu-box]').forEach((m) => { m.hidden = true; }); }; document.addEventListener('click', IX.docClick); }
    root.addEventListener('click', (e) => {
      if (pcFollowClick(e.target, () => ixPaint())) return;
      const pcb = e.target.closest && e.target.closest('[data-tr-parcel], [data-tr-pcourier]');
      if (pcb) { if (pcb.dataset.trParcel) state.filter.parcel = pcb.dataset.trParcel === 'all' ? '' : pcb.dataset.trParcel; else state.filter.pc = pcb.dataset.trPcourier; if (state.filter.parcel || (state.filter.pc && state.filter.pc !== 'all')) state.filter.status = 'all'; state.limit = PAGE_ROWS; ixPaint(); return; }
      const t = e.target;
      const menuBtn = t.closest && t.closest('[data-ix-menu]');
      if (menuBtn) { const box = menuBtn.parentElement.querySelector('[data-ix-menu-box]'); closeMenus(box); if (box) box.hidden = !box.hidden; return; }
      if (t.closest && t.closest('.ix-menu button')) closeMenus();
      if (t.closest && t.closest('[data-ix-hot]')) { state.filter.status = 'pending'; state.sortNeed = true; IX.active = ''; ixPaint(true); return; }
      const tab = t.closest && t.closest('[data-ix-tab]');
      if (tab) { state.filter.status = tab.dataset.ixTab; state.limit = Math.max(PAGE_ROWS, 60); IX.active = ''; ixPaint(true); return; }
      const ch = t.closest && t.closest('[data-ix-ch]');
      if (ch) { state.filter.channel = ch.dataset.ixCh; ixPaint(); const fl = root.querySelector('[data-ix-filters]'); if (fl) ixSet(fl, ixFiltersHtml(displayRows(state.requests))); return; }
      const itf = t.closest && t.closest('[data-ix-itemf]');
      if (t.closest && t.closest('[data-ix-rep]')) { state.filter.rep = !state.filter.rep; ixPaint(); const fl = root.querySelector('[data-ix-filters]'); if (fl) ixSet(fl, ixFiltersHtml(displayRows(state.requests))); return; }
      if (itf) { state.filter.item = itf.dataset.ixItemf; ixPaint(); const fl = root.querySelector('[data-ix-filters]'); if (fl) ixSet(fl, ixFiltersHtml(displayRows(state.requests))); return; }
      const nd = t.closest && t.closest('[data-ix-need]');
      if (nd) { state.filter.need = nd.dataset.ixNeed; ixPaint(); const fl = root.querySelector('[data-ix-filters]'); if (fl) ixSet(fl, ixFiltersHtml(displayRows(state.requests))); return; }
      const act = t.closest && t.closest('[data-ix-act]');
      if (act) {
        const a = act.dataset.ixAct;
        if (a === 'filters') { IX.showFilters = !IX.showFilters; const fl = root.querySelector('[data-ix-filters]'); fl.hidden = !IX.showFilters; if (IX.showFilters) ixSet(fl, ixFiltersHtml(displayRows(state.requests))); act.setAttribute('aria-expanded', IX.showFilters); }
        else if (a === 'clearf') { Object.assign(state.filter, { channel: 'both', need: 'all', item: 'all', rep: false, fromDate: '', toDate: '' }); ixPaint(); ixSet(root.querySelector('[data-ix-filters]'), ixFiltersHtml(displayRows(state.requests))); }
        else if (a === 'refresh') loadRequests(true).then(() => { ixPaint(); U.toast('↻ Requests refresh', 'ok'); });
        else if (a === 'more') { state.limit += 60; ixPaint(); }
        else if (a === 'csv') exportCsv();
        else if (a === 'recover') openRecovery();
        else if (a === 'notify-check') openNotifyCheck();
        return;
      }
      const trAct = t.closest && t.closest('[data-tr-act]');
      if (trAct && trAct.dataset.trAct === 'recover') { openRecovery(); return; }
      const rc = t.closest && t.closest('[data-tr-rc]');
      if (rc) {
        const op = rc.dataset.trRc;
        if (op === 'restore') restoreFromSave(rc.dataset.at, rc);
        else if (op === 'restore-storage') restoreFromSave('', rc, 'storage');
        else if (op === 'close') { state.recovery.open = false; rcHostHtml('[data-tr-rc-host]', ''); }
        else if (op === 'close-nc') { state.notifyCheck.open = false; rcHostHtml('[data-tr-nc-host]', ''); }
        return;
      }
      const bulk = t.closest && t.closest('[data-ix-bulk]');
      if (bulk) {
        const op = bulk.dataset.ixBulk, list = selectedRequests();
        if (op === 'approve') { const P = list.filter((r) => (r.status || 'pending') === 'pending'); if (unsoldOk(P.map(drOfReq).filter(Boolean))) ixSetStatusMany(P, 'approved'); }
        else if (op === 'dispatch') ixOpenDispatch(list);
        else if (op === 'print') openPrint(list, { colorful: false });
        else if (op === 'color-print') openPrint(list, { colorful: true });
        else if (op === 'pdf') downloadPdf(list, { colorful: true });
        else if (op === 'csv') exportCsv();
        else if (op === 'none') { state.sel.clear(); ixPaintBar(); }
        else if (op.startsWith('st:')) { const s = op.slice(3); if (STATUS[s]) ixSetStatusMany(list, s); }
        else if (op === 'sheet') {
          const ids = list.filter(ixNeedsSheet).map((r) => r.id);
          if (!ids.length) return;
          FF.auth.api('/api/tag-request-sheet/push-many', 'POST', { ids })
            .then((out) => { U.toast(out && out.pending ? '📗 Queue me — sheet entry khud ho jayegi' : `📗 ${out.added || 0} rows sheet me`, 'ok'); [5000, 20000].forEach((ms) => setTimeout(() => loadRequests(true).then(() => ixRoot() && ixPaint()), ms)); })
            .catch((err) => U.toast('Sheet entry fail: ' + ((err && err.message) || ''), 'err'));
        }
        return;
      }
      const opEl = t.closest && t.closest('[data-ix-op]');
      if (opEl) {
        const op = opEl.dataset.ixOp;
        const dr = opEl.dataset.key ? findDr(opEl.dataset.key) : (IX.active ? findDr(IX.active) : null);
        if (op === 'close') { IX.active = ''; IX.draft = null; IX.itemDraft = null; ixPaint(true); return; }
        if (!dr) return;
        if (op === 'trackno') { ixSelect(dr.key); setTimeout(() => { const f = root.querySelector('[data-ix-f="trackingNo"]'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus(); } }, 60); return; }
        if (op === 'approve') {
          if (unsoldOk([dr])) ixApprove(dr);
        }
        else if (op === 'resend') resendDraft(dr);
        else if (op === 'dispatch1') ixOpenDispatch([dr.req]);
        else if (op === 'status') {
          const s = opEl.dataset.status;
          if (s === 'rejected' && !window.confirm(`${dr.agent.name}: reject this request?`)) return;
          ixSetStatusMany([dr.req], s);
        }
        else if (op === 'print1') openPrint([dr.req], { colorful: false });
        else if (op === 'color1') openPrint([dr.req], { colorful: true });
        else if (op === 'pdf1') downloadPdf([dr.req], { colorful: true });
        else if (op === 'copy') U.copyText(labelText(dr.req)).then((ok) => U.toast(ok ? '📋 Label text copy' : 'Copy fail', ok ? 'ok' : 'warn'));
        else if (op === 'push') {
          FF.auth.api('/api/tag-request-sheet/push', 'POST', { id: dr.req.id })
            .then((out) => { U.toast(out && out.pending ? '📗 Queue me — khud ho jayegi' : `📗 ${out.added || 0} rows sheet me`, 'ok'); setTimeout(() => loadRequests(true).then(() => ixRoot() && ixPaint()), 4000); })
            .catch((err) => U.toast('Sheet entry fail: ' + ((err && err.message) || ''), 'err'));
        }
        else if (op === 'del') {
          if (!window.confirm(`${dr.agent.name} ki request delete karein? (${fmt(dr.req.total)} tags)`)) return;
          const old = state.requests.slice();
          state.requests = state.requests.filter((x) => x.id !== dr.req.id);
          IX.active = ''; ixPaint(true);
          FF.auth.api(`/api/tag-requests/${encodeURIComponent(dr.req.id)}`, 'DELETE').then(() => U.toast('🗑 Request delete', 'ok'))
            .catch((err) => { state.requests = old; ixPaint(true); U.toast('Delete fail: ' + ((err && err.message) || ''), 'err'); });
        }
        else if (op === 'qty' || op === 'usesug') {
          const c = opEl.dataset.cls;
          if (!IX.draft || IX.draft.key !== dr.key) IX.draft = { key: dr.key, qty: {} };
          const inp = root.querySelector(`[data-ix-qty="${CSS.escape(c)}"]`);
          const cur = Math.round(num(inp ? inp.value : 0));
          const v = op === 'usesug' ? Math.round(num(opEl.dataset.val)) : Math.max(0, cur + Number(opEl.dataset.d || 0));
          IX.draft.qty[c] = String(v);
          if (inp) inp.value = String(v);
          ixQtyTotals(root);
        }
        else if (op === 'fillall') {
          const rs = ixClassRows(dr);
          IX.draft = { key: dr.key, qty: Object.fromEntries(rs.map((o) => [o.c, String(Math.max(0, Math.round(o.sug)))])) };
          ixPaintDetail(true);
          const tot = rs.reduce((a, o) => a + Math.max(0, Math.round(o.sug)), 0);
          U.toast(`🎯 ${tot} tags filled class by class. Press 💾 Save qty or Approve`, 'info');
        }
        else if (op === 'qtycancel') { IX.draft = null; ixPaintDetail(true); }
        else if (op === 'itemst') { const d = ixItemDraftOf(dr); d[opEl.dataset.kind] = opEl.dataset.st; ixPaintDetail(true); }
        else if (op === 'itemqty') {
          const d = ixItemDraftOf(dr), dd = Number(opEl.dataset.d || 0);
          if (opEl.dataset.kind === 'mat') { const n = opEl.dataset.name; d.matQty[n] = Math.max(0, Math.min(9999, num(d.matQty[n]) + dd)); }
          else { d.bioN = Math.max(1, Math.min(200, num(d.bioN) + dd)); }
          ixPaintDetail(true);
        }
        else if (op === 'itemcancel') { IX.itemDraft = null; ixPaintDetail(true); }
        else if (op === 'itemsave') ixSaveItems(dr);
        else if (op === 'qtysave') ixSaveQty(dr);
        return;
      }
      if (t.closest && t.closest('input,button,a,select,label')) return;
      const row = t.closest && t.closest('.ix-row');
      if (row) ixSelect(row.dataset.ixKey);
    });
    root.addEventListener('change', (e) => {
      const t = e.target;
      if (t.matches('[data-ix-sel]')) { if (t.checked) state.sel.add(t.dataset.ixSel); else state.sel.delete(t.dataset.ixSel); ixPaintBar(); return; }
      if (t.matches('[data-ix-selall]')) { state.dview.slice(0, state.limit).forEach((dr) => { if (t.checked) state.sel.add(dr.key); else state.sel.delete(dr.key); }); ixPaintBar(); return; }
      if (t.matches('[data-ix-sortneed]')) { state.sortNeed = !!t.checked; ixPaint(); return; }
      if (t.matches('[data-ix-allreq]')) { IX.allRequests = !!t.checked; ixPaint(); return; }
      if (t.matches('[data-ix-date]')) { state.filter[t.dataset.ixDate] = t.value || ''; ixPaint(); return; }
      if (t.matches('[data-ix-f]')) {
        const dr = findDr(t.dataset.key); if (!dr) return;
        const f = t.dataset.ixF;
        const v = f === 'firstBarcode' || f === 'lastBarcode' ? String(t.value || '').replace(/[^\d-]/g, '') : clean(t.value);
        ixSaveField(dr, f, v, f === 'trackingNo' ? (v ? '🚚 Tracking number saved' : '🚚 Tracking number removed') : f === 'courier' ? (v ? `🚚 Courier: ${v}` : '🚚 Courier hataya') : f === 'adminNote' ? '💬 Note save' : (v ? '🔢 Barcode save' : '🔢 Barcode hataya'));
        return;
      }
      if (t.matches('[data-ix-item]')) {
        const dr = findDr(t.dataset.key); if (!dr) return;
        const box = t.closest('.ix-items');
        const picked = [...box.querySelectorAll('[data-ix-item]')].filter((x) => x.checked).map((x) => x.dataset.ixItem);
        if (!picked.length) { t.checked = true; U.toast('Kam se kam ek item chuno', 'warn'); return; }
        ixSaveField(dr, 'itemName', normalizeItemName(picked), 'Items: ' + itemLabel(normalizeItemName(picked)));
      }
    });
    root.addEventListener('input', (e) => {
      const t = e.target;
      if (t.matches('[data-ix-search]')) { clearTimeout(searchTimer); searchTimer = setTimeout(() => { state.filter.q = t.value; state.limit = Math.max(PAGE_ROWS, 60); ixPaint(); }, 160); return; }
      if (t.matches('[data-ix-serial]')) {
        const dr = findDr(t.dataset.key); if (!dr) return;
        const d = ixItemDraftOf(dr); d.serials[Number(t.dataset.ixSerial)] = t.value;
        const root2 = t.closest('.ix-detail') || root; if (!root2.querySelector('[data-ix-op="itemsave"]')) { const pos = t.selectionStart; ixPaintDetail(true); const again = (ixRoot() || root).querySelector(`[data-ix-serial="${t.dataset.ixSerial}"]`); if (again) { again.focus(); try { again.setSelectionRange(pos, pos); } catch { /* */ } } }
        return;
      }
      if (t.matches('[data-ix-qty]')) {
        const c = t.value.replace(/\D/g, '').slice(0, 6); if (c !== t.value) t.value = c;
        if (!IX.draft || IX.draft.key !== IX.active) IX.draft = { key: IX.active, qty: {} };
        IX.draft.qty[t.dataset.ixQty] = c;
        ixQtyTotals(root);
      }
    });
    root.addEventListener('keydown', (e) => {
      const t = e.target;
      if (t.matches && t.matches('[data-ix-qty]') && e.key === 'Enter') { e.preventDefault(); const dr = findDr(IX.active); if (dr) ixSaveQty(dr); }
      if (t.matches && t.matches('[data-ix-f]') && e.key === 'Enter') { e.preventDefault(); t.blur(); }
    });
  }
  function ixQtyTotals(root) {
    let s = 0; root.querySelectorAll('[data-ix-qty]').forEach((i) => { s += Math.round(num(i.value)); });
    const tot = root.querySelector('[data-ix-tot]'); if (tot) tot.textContent = fmt(s);
    const bar = root.querySelector('[data-ix-qtybar]'); if (bar) bar.hidden = false;
    const go = root.querySelector('.ix-d-foot [data-ix-op="approve"]'); if (go) { const dr = findDr(IX.active); go.textContent = ixApproveLabel(s, dr ? ixItemModel(dr) : {}); }
  }

  // ---- ⚙️ Link & Sheet (admin) — employee link card + 📗 Google Sheet sync card --------------------------
  function loadSheetConfig(force) {
    if (!isAdmin()) return Promise.resolve(null);
    if (state.sheet.loaded && !force) return Promise.resolve(state.sheet.config);
    return FF.auth.api('/api/tag-request-sheet').then((out) => {
      state.sheet.loaded = true;
      state.sheet.config = out.config || null;
      state.sheet.gvConfig = out.gvConfig || null;
      state.sheet.fields = out.fields || {};
      state.sheet.connected = !!out.connected;
      state.sheet.hint = out.hint || '';
      state.sheet.publicForm = out.publicForm || null;
      if (state.sheet.publicForm) state.formCfg = { ...(state.formCfg || {}), ...state.sheet.publicForm };
      return state.sheet.config;
    }).catch((err) => { state.sheet.hint = (err && err.message) || 'Config did not load'; return null; });
  }
  function renderSettings() {
    const body = bodyEl();
    if (!body) return;
    body.innerHTML = healthCardHtml() + listsCardHtml() + publicCardHtml() + sheetCardHtml() + itemsCardHtml();
    bindPublicCard(); bindSheetCard(); bindItemsCard(); bindHealthCard(); bindListsCard();
  }
  /** 📦 Biometric / Material → their own sheet tab (own link, or the same sheet as FASTag when the link is empty). */
  /** 🩺 Sheet health — approved requests that have not reached the sheet, plus backfill / duplicate check / today's summary. */
  function healthCardHtml() {
    if (!isAdmin()) return '';
    const h = state.sheetHealth;
    const tag = { held: ['amber', '⏸ held'], failed: ['red', '⚠️ failed'], sending: ['blue', '⏳ sending'], waiting: ['gray', '🕒 waiting'] };
    const list = !h ? '<div class="dim small">Checking…</div>' : (h.error ? `<div class="notice amber">${esc(h.error)}</div>` : (!h.items.length
      ? '<div class="notice green">✅ Every approved request (last 30 days) is in the Google Sheet.</div>'
      : `<div class="tr-health-list" style="max-height:260px;overflow:auto">${h.items.map((x) => { const t = tag[x.state] || tag.waiting; return `<div style="display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid var(--border,#e5e7eb)"><span class="badge ${t[0]}">${t[1]}</span><b>#${esc(x.no || x.id)}</b> ${esc(x.agent)} <span class="dim small">${esc(x.itemName)}${x.total ? ` · ${x.total} tags` : ''}</span>${x.error ? `<span class="dim small" style="margin-left:auto">${esc(x.error)}</span>` : ''}</div>`; }).join('')}</div>`));
    return `<section class="card" id="tr-health-card"><div class="card-head"><h3>🩺 Google Sheet health ${h && h.items ? `<span class="badge ${h.items.length ? 'amber' : 'green'}">${h.items.length} not in sheet</span>` : ''}</h3>
      <div class="card-right dim">Approved requests that have not reached the sheet</div></div>
      <div class="card-body">${list}
        <div class="btn-row" style="margin-top:10px">
          <button class="btn" data-tr-health="refresh">🔄 Refresh</button>
          <button class="btn primary" data-tr-health="retry" ${h && h.items && h.items.length ? '' : 'disabled'}>📗 Send all again (safe — sheet is checked first)</button>
          <button class="btn" data-tr-health="dups">🔍 Check sheet for duplicates</button>
          <button class="btn" data-tr-health="backfill">📦 Add old Biometric / Material to their tabs</button>
          <button class="btn" data-tr-health="summary">📊 Today's summary</button>
        </div>
        <div class="dim small" data-tr-health-out style="margin-top:8px;white-space:pre-line"></div>
        <p class="dim small" style="margin-top:6px">Automatic: today's summary at 8 pm and a duplicate check of the sheet at 9 pm (alert only if something is found — nothing is deleted).</p>
      </div></section>`;
  }
  /** 📋 Admin-managed dropdowns for the request form (Biometric devices / Material items). */
  function listsCardHtml() {
    if (!isAdmin()) return '';
    const l = (k) => unitList(k).join('\n');
    return `<section class="card" id="tr-lists-card"><div class="card-head"><h3>📋 Device &amp; Material lists</h3><div class="card-right dim">Shown as dropdowns in the request form</div></div>
      <div class="card-body"><div class="tr-sheet-grid">
        <label class="field"><span class="dim small">🖐️ Biometric devices — one per line</span><textarea class="input" rows="6" data-tr-list="bio">${esc(l('bio'))}</textarea></label>
        <label class="field"><span class="dim small">📦 Material items — one per line</span><textarea class="input" rows="6" data-tr-list="mat">${esc(l('mat'))}</textarea></label>
      </div><div class="btn-row"><button class="btn primary" data-tr-lists-save>💾 Save lists</button></div>
      <p class="dim small">The form also has “✏️ Other (type)” for anything not in the list.</p></div></section>`;
  }
  function bindListsCard() {
    if (!isAdmin()) return;
    const paint = () => { if (state.view === 'settings' && replaceCard('#tr-lists-card', listsCardHtml())) wire(); };
    loadFormCfg().then(paint).catch(() => {});
    function wire() {
      const card = rootEl.querySelector('#tr-lists-card'); const btn = card && card.querySelector('[data-tr-lists-save]'); if (!btn) return;
      btn.addEventListener('click', () => {
        const val = (k) => card.querySelector(`[data-tr-list="${k}"]`).value.split('\n').map((x) => x.trim()).filter(Boolean);
        btn.disabled = true;
        FF.auth.api('/api/tag-request-item-lists', 'PUT', { bio: val('bio'), mat: val('mat') }).then((o) => {
          state.formCfg = { ...(state.formCfg || {}), itemLists: o.lists };
          U.toast('📋 Lists saved — the form dropdowns are updated ✓', 'ok'); paint();
        }).catch((e) => { btn.disabled = false; U.toast((e && e.message) || 'Could not save', 'err'); });
      });
    }
    wire();
  }
  function bindHealthCard() {
    if (!isAdmin()) return;
    const load = () => FF.auth.api('/api/tag-request-sheet/health').then((o) => { state.sheetHealth = o; }).catch((e) => { state.sheetHealth = { error: (e && e.message) || 'Could not check', items: [] }; }).then(paint);
    const paint = () => { if (state.view !== 'settings') return; if (replaceCard('#tr-health-card', healthCardHtml())) wire(); };
    const out = (t) => { const el = rootEl.querySelector('[data-tr-health-out]'); if (el) el.textContent = t; };
    function wire() {
      const card = rootEl.querySelector('#tr-health-card'); if (!card) return;
      const on = (k, fn) => { const b = card.querySelector(`[data-tr-health="${k}"]`); if (b) b.addEventListener('click', () => { b.disabled = true; Promise.resolve(fn()).catch((e) => out('⚠️ ' + ((e && e.message) || e))).finally(() => { b.disabled = false; }); }); };
      on('refresh', () => { state.sheetHealth = null; paint(); return load(); });
      on('retry', () => FF.auth.api('/api/tag-request-sheet/retry-all', 'POST', {}).then((o) => { U.toast(o.queued ? `📗 ${o.queued} request(s) queued for the sheet` : (o.note || 'Nothing to send'), 'ok'); setTimeout(load, 20000); }));
      on('dups', () => { out('🔍 Reading the sheet tabs…'); return FF.auth.api('/api/tag-request-sheet/dup-scan', 'POST', {}).then((o) => out(o.total ? `⚠️ ${o.total} duplicate row(s) (since ${o.since}):\n${o.lines.join('\n')}` : `✅ No duplicate rows since ${o.since} (${(o.tabs || []).join(', ')}).${o.lines && o.lines.length ? '\n' + o.lines.join('\n') : ''}`)); });
      on('backfill', () => FF.auth.api('/api/tag-request-sheet/backfill-items', 'POST', { dryRun: true }).then((d) => {
        const r = d.result || {}; const n = (r.bio && r.bio.pending || 0) + (r.mat && r.mat.pending || 0);
        if (!n) { out(`✅ Nothing to add.${r.bio && r.bio.skipped ? ' Biometric tab is OFF.' : ''}${r.mat && r.mat.skipped ? ' Material tab is OFF.' : ''}`); return; }
        if (!confirm(`Add ${n} old request(s) to the Biometric / Material tabs? Rows already there (same Request ID) are skipped.`)) return;
        out('📦 Adding…');
        return FF.auth.api('/api/tag-request-sheet/backfill-items', 'POST', {}).then((o) => out('📦 Done: ' + JSON.stringify(o.result)));
      }));
      on('summary', () => FF.auth.api('/api/tag-request-sheet/daily-summary', 'POST', {}).then((o) => out(`${o.title}\n${o.body}`)));
    }
    wire(); load();
  }
  function itemsCardHtml() {
    const cfg = state.sheet.config;
    if (!cfg) return '<section class="card" id="tr-items-card"><div class="card-body dim small">📦 Loading Biometric / Material sheet settings…</div></section>';
    const items = cfg.items || {};
    const mainTab = cfg.tab || 'Tag Requests';
    const block = (k, icon, label, defTab) => {
      const it = items[k] || {};
      return `<div class="tr-item-sheet" data-tr-item-sheet="${k}" style="border:1px solid var(--border,#d9dee7);border-radius:10px;padding:12px;margin-bottom:10px">
        <label class="tr-col-opt" style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><input type="checkbox" data-tr-isheet="enabled" ${it.enabled ? 'checked' : ''}> <b>${icon} ${esc(label)} — write to its own tab</b> <span class="badge ${it.enabled ? 'green' : ''}">${it.enabled ? 'ON' : 'OFF'}</span></label>
        <div class="tr-sheet-grid">
          <label class="field"><span class="dim small">Sheet link (empty = the same sheet as FASTag, in its own tab)</span>
            <input class="input" data-tr-isheet="sheetLink" value="${esc(it.sheetLink || '')}" placeholder="https://docs.google.com/spreadsheets/d/…"></label>
          <label class="field"><span class="dim small">Tab name</span>
            <input class="input" data-tr-isheet="tab" value="${esc(it.tab || defTab)}" placeholder="${esc(defTab)}"></label>
        </div></div>`;
    };
    return `<section class="card" id="tr-items-card"><div class="card-head"><h3>📦 Biometric &amp; Material — separate sheet tabs</h3>
      <div class="card-right dim">FASTag stays in “${esc(mainTab)}”</div></div>
      <div class="card-body">
        <p class="dim small" style="margin-bottom:10px">Each approved Biometric Device / Material request becomes <b>one row</b> in its own tab: Date, Request ID, Agent, Agent ID, <b>Channel</b>, TL, Item, <b>Qty</b>, device / material details, agent contact, courier, status. A request with FASTag <b>and</b> a device goes to both tabs. The tab is read first, so the same request is never written twice.</p>
        ${block('bio', '🖐️', 'Biometric Device', 'Biometric')}
        ${block('mat', '📦', 'Material', 'Material')}
        <div class="btn-row"><button class="btn primary" data-tr-items-act="save">💾 Save</button></div>
        <p class="dim small" style="margin-top:8px">If Biometric and Material use the same sheet, give them different tab names. The tab is created automatically on the first entry. Needs the same Apps Script already used for FASTag.</p>
      </div></section>`;
  }
  function bindItemsCard() {
    if (!isAdmin()) return;
    loadSheetConfig().then(() => {
      if (state.view !== 'settings' || !state.sheet.config) return;
      if (replaceCard('#tr-items-card', itemsCardHtml())) wire();
    });
    function wire() {
      const card = rootEl.querySelector('#tr-items-card');
      const btn = card && card.querySelector('[data-tr-items-act="save"]');
      if (!btn) return;
      btn.addEventListener('click', () => {
        const items = {};
        card.querySelectorAll('[data-tr-item-sheet]').forEach((box) => {
          const q = (n) => box.querySelector(`[data-tr-isheet="${n}"]`) || {};
          items[box.getAttribute('data-tr-item-sheet')] = { enabled: !!q('enabled').checked, sheetLink: (q('sheetLink').value || '').trim(), tab: (q('tab').value || '').trim() };
        });
        btn.disabled = true;
        FF.auth.api('/api/tag-request-sheet', 'PUT', { items }).then((out) => {
          if (out && out.config) state.sheet.config = out.config;
          U.toast('📦 Biometric / Material sheet settings saved ✓', 'ok');
          if (replaceCard('#tr-items-card', itemsCardHtml())) wire();
        }).catch((err) => { btn.disabled = false; U.toast((err && err.message) || 'Could not save', 'err'); });
      });
    }
    wire();
  }
  function sheetCardHtml() {
    const s = state.sheet;
    const isGvTab = s.ch === 'gv' && !!s.gvConfig;
    const cfg = isGvTab ? s.gvConfig : s.config;
    if (!cfg) return '<section class="card" id="tr-sheet-card"><div class="card-body dim small">📗 Loading Google Sheet sync…</div></section>';
    // API response is expected to return fields, but render a complete list even if an
    // older backend/deploy responds without TAG_SHEET_FIELDS.
    const FALLBACK_SHEET_FIELDS = {
      event: 'Event', date: 'Date', time: 'Time', requestId: 'Request ID', by: 'By', status: 'Status',
      agentId: 'Agent ID', agent: 'Agent Name', tl: 'TL Name', channel: 'Channel', cls: 'Tag Class',
      last: 'Last Month', cur: 'Current MTD', growth: 'Growth %', stock: 'Stock', cover: 'Cover (days)',
      priority: 'Priority', sugNet: 'Suggested after stock', sugGross: 'Suggested without stock',
      approved: 'Approved qty', remark: 'Remark', note: 'Note', adminNote: 'Admin note',
      empName: 'Employee Name', empMobile: 'Employee mobile', empAddress: 'Employee address', empPincode: 'Employee pincode',
      agentMobile: 'Agent mobile', agentAddress: 'Agent address', agentPincode: 'Agent pincode', requested: 'Requested qty',
      courier: 'Courier', firstBarcode: 'First barcode', lastBarcode: 'Last barcode', mapName: 'FASTag mapping name', mapId: 'FASTag mapping ID'
    };
    const fields = s.fields && Object.keys(s.fields).length ? s.fields : FALLBACK_SHEET_FIELDS;
    const configuredCols = Array.isArray(cfg.columns) ? cfg.columns : [];
    const savedCols = configuredCols.filter((k) => fields[k]);
    const orderedCols = [...savedCols, ...Object.keys(fields).filter((k) => !savedCols.includes(k))];
    // 🔤 v283 — each field gets a sheet COLUMN LETTER (blank = not written). Old saved order → A, B, C… as the starting point.
    const idxToLetter = (i) => { let n = i + 1, out = ''; while (n > 0) { const m = (n - 1) % 26; out = String.fromCharCode(65 + m) + out; n = Math.floor((n - 1) / 26); } return out; };
    const cmap = cfg.columnMap && typeof cfg.columnMap === 'object' ? cfg.columnMap : null;
    const letterOf = (k) => (cmap ? clean(cmap[k] || '') : (savedCols.includes(k) ? idxToLetter(savedCols.indexOf(k)) : ''));
    const colBox = orderedCols.map((k) => {
      const label = clean(fields[k] || k.replace(/([A-Z])/g, ' $1')).replace(/^./, (x) => x.toUpperCase());
      const L = letterOf(k);
      return `<label class="tr-colmap ${L ? 'on' : ''}" data-tr-map-key="${esc(k)}">
        <span class="tr-col-label">${esc(label)}</span>
        <input class="input tr-col-letter" data-tr-col-letter="${esc(k)}" value="${esc(L)}" maxlength="2" placeholder="—" autocomplete="off" spellcheck="false" aria-label="Sheet column for ${esc(label)}">
      </label>`;
    }).join('');
    const mappedCount = orderedCols.filter((k) => letterOf(k)).length;
    const targetId = sheetIdOfLink(cfg.sheetLink) || cfg.spreadsheetId || '';
    const noAgentCols = !['agentMobile', 'agentAddress', 'agentPincode'].some((k) => configuredCols.includes(k));
    const chTabs = `<div class="seg" id="tr-sheet-ch" style="margin-bottom:10px"><button class="seg-btn ${isGvTab ? '' : 'on'}" data-tr-sheet-ch="ff">🟦 First Forward</button><button class="seg-btn ${isGvTab ? 'on' : ''}" data-tr-sheet-ch="gv">🟩 GV Partner${s.gvConfig && s.gvConfig.separate ? '' : ' <span class="dim small">(The FF sheet)</span>'}</button></div>`;
    const gvOff = isGvTab && !cfg.separate;
    const gvSwitch = isGvTab ? `<label class="tr-col-opt" style="display:flex;gap:8px;align-items:center;margin-bottom:10px"><input type="checkbox" data-tr-sheet="separate" ${cfg.separate ? 'checked' : ''}> <b>Use a separate sheet / tab / columns for GV</b></label>${gvOff ? '<div class="notice" style="margin-bottom:10px">ℹ️ Abhi <b>GV ki requests bhi First Forward wali sheet me</b> ja rahi hain. Upar tick karke Save karo, phir GV ki apni sheet-link, tab aur column letters set karo.</div>' : ''}` : '';
    const label = isGvTab ? 'GV' : 'FF';
    const badge = isGvTab && !cfg.separate ? '<span class="badge">The FF sheet</span>' : `<span class="badge ${cfg.enabled ? 'green' : ''}">${cfg.enabled ? 'ON' : 'OFF'}</span>`;
    return `<section class="card" id="tr-sheet-card"><div class="card-head"><h3>📗 Google Sheet me direct entry · ${label} ${badge}</h3>
      <div class="card-right dim">Admin — write tag requests directly into your own Google Sheet</div></div>
      <div class="card-body">
        ${chTabs}${gvSwitch}
        ${gvOff ? `<div class="btn-row"><button class="btn primary" data-tr-sheet-act="save">💾 Save settings</button></div>` : ''}
        <div ${gvOff ? 'hidden' : ''} data-tr-sheet-body>
        ${s.connected ? '' : `<div class="notice amber" style="margin-bottom:10px">⚠️ ${esc(s.hint || 'Apps Script is not connected — pehle sheet storage setup karo.')}</div>`}
        ${noAgentCols ? '<div class="notice amber" style="margin-bottom:10px">ℹ️ v3.30: delivery now goes to the <b>agent</b> address — below, the <b>Agent mobile / Agent address / Agent pincode</b> tick the columns and save (new columns are added at the end of the sheet).</div>' : ''}
        <div class="tr-sheet-grid">
          <label class="field"><span class="dim small">Link of a separate Google Sheet (empty = the entry goes into the sheet that has the Apps Script)</span>
            <input class="input" data-tr-sheet="sheetLink" value="${esc(cfg.sheetLink || '')}" placeholder="https://docs.google.com/spreadsheets/d/…"></label>
          <label class="field"><span class="dim small">Sheet ke andar ka tab (naam)</span>
            <input class="input" data-tr-sheet="tab" value="${esc(cfg.tab || 'Tag Requests')}" placeholder="Tag Requests"></label>
          <label class="field"><span class="dim small">Kaunsi rows likhi jaayein</span>
            <select class="input" data-tr-sheet="rowMode">
              <option value="agent-class-gap" ${cfg.rowMode === 'agent-class-gap' ? 'selected' : ''}>🧩 Agent ki har class alag row → 1 blank row → next agent (recommended)</option>
              <option value="agent" ${cfg.rowMode === 'agent' ? 'selected' : ''}>🪶 Har agent ki EK row — saari classes usi row me (compact)</option>
              <option value="class" ${cfg.rowMode === 'class' ? 'selected' : ''}>Har agent × class ki alag row (no blank spacer)</option>
              <option value="request" ${cfg.rowMode === 'request' ? 'selected' : ''}>Har request ki ek total row</option>
            </select></label>
          <label class="field"><span class="dim small">Sheet me date ka format</span>
            <select class="input" data-tr-sheet="dateFormat">
              <option value="iso" ${(cfg.dateFormat || (isGvTab ? 'dmy' : 'iso')) === 'iso' ? 'selected' : ''}>2026-11-20 (yyyy-mm-dd)</option>
              <option value="dmy" ${(cfg.dateFormat || (isGvTab ? 'dmy' : 'iso')) === 'dmy' ? 'selected' : ''}>20-11-2026 (dd-mm-yyyy)</option>
            </select></label>
          <label class="field"><span class="dim small">When the entry is made</span>
            <span class="tr-check-row">
              <span class="tr-col-opt"><input type="checkbox" checked disabled> Only when Approved — once</span>
              <span class="dim small">No new entry is made on Pending, Dispatched or Rejected.</span>
            </span></label>
        </div>
        <div class="field" style="display:block;margin-top:8px"><span class="dim small"><b>Which sheet column gets which entry</b> — type the column letter next to a field (e.g. <b>Date → A</b>, <b>Agent → B</b>). Leave a field blank and it is not written. Each letter can be used once.</span>
          <div class="tr-colmap-grid" data-tr-colmap aria-label="Google Sheet column letters">${colBox || '<div class="tr-col-empty">Field list did not load — refresh the page.</div>'}</div>
          <div class="tr-colmap-prev" data-tr-colmap-prev></div>
          <p class="dim small"><b data-tr-colmap-count>${mappedCount}</b> fields mapped · entries are written only into these columns on the next free row; your other columns are not touched. Needs Apps Script <b>Code.gs v3.74</b>.</p></div>
        <div class="btn-row" style="margin-top:10px">
          <button class="btn primary" data-tr-sheet-act="save">💾 Save settings</button>
          <button class="btn" data-tr-sheet-act="toggle">${cfg.enabled ? '⏸ Turn sync OFF' : '▶️ Turn sync ON'}</button>
          <button class="btn" data-tr-sheet-act="test">🔌 Check sheet</button>
          ${cfg.sheetLink ? `<a class="btn" href="${esc(cfg.sheetLink)}" target="_blank" rel="noopener">↗ Open sheet</a>` : ''}
        </div>
        <p class="dim small" style="margin-top:8px">${targetId ? `🎯 Entries <b>is sheet</b> me jaayengi (ID …${esc(String(targetId).slice(-8))} · tab <b>${esc(cfg.tab || '')}</b>). On that sheet the Google account of the Apps Script <b>Editor</b> needs access — Sheet → Share.` : 'Entries are currently written to the same sheet that hosts the Apps Script (Settings → Backup). To send them elsewhere, use the options above <b>alag sheet ka link</b> paste.'} If the tab does not exist it is created; on the first entry the header row is written automatically. By default <b>ek agent ki saari class rows ek saath</b> go together, then <b>1 blank row</b> and then the next agent — this keeps multiple agents clearly separate. A Google Sheet entry is made <b>sirf admin ke Approved karne par</b> — no new row is made on Pending, Dispatched or Rejected. An Approved request is entered only once; changing the status again or pressing the manual button will not create a duplicate entry. <b>🚚 Courier</b> column also carries the courier name from the label.</p>
        </div>
      </div></section>`;
  }
  /** Employee link (bina login) ka admin control: ON/OFF, fields, title, link copy. */
  function publicCardHtml() {
    const pub = state.sheet.publicForm;
    if (!pub) return '<section class="card" id="tr-public-card"><div class="card-body dim small">🌐 Loading employee link settings…</div></section>';
    const link = shareLink();
    const open = pub.enabled !== false;
    return `<section class="card" id="tr-public-card"><div class="card-head"><h3>🌐 Employee link (no login) <span class="badge ${open ? 'green' : ''}">${open ? 'ON' : 'OFF'}</span></h3>
      <div class="card-right dim">Anyone can open this link — no login/signup · employee name + each agent mobile/address/pincode</div></div>
      <div class="card-body">
        <div class="tr-public-link-row">
          <input class="input" id="tr-public-link" readonly value="${esc(link)}">
          <button class="btn primary" data-tr-pub-act="copy" data-link="${esc(link)}">📋 Copy link</button>
          <button class="btn" data-tr-pub-act="wa" data-link="${esc(link)}">💬 WhatsApp</button>
        </div>
        <div class="tr-sheet-grid" style="margin-top:10px">
          <label class="field"><span class="dim small">Form title (shown to the employee)</span>
            <input class="input" data-tr-pub="title" value="${esc(pub.title || '')}" placeholder="IDFC Agents Tag Request"></label>
          <label class="field"><span class="dim small">Upar ka message (optional)</span>
            <input class="input" data-tr-pub="intro" value="${esc(pub.intro || '')}" placeholder="Enter name → fill the agent block → submit"></label>
          <label class="field"><span class="dim small">🔁 Repeat popup — kitne din ke andar same agent ki request par (0 = band)</span>
            <input class="input" type="number" min="0" max="60" data-tr-pub="repeatDays" value="${esc(String(pub.repeatDays != null ? pub.repeatDays : 7))}"></label>
          <label class="field"><span class="dim small">Agent fields and checks</span>
            <span class="tr-check-row">
              <label class="tr-col-opt"><input type="checkbox" data-tr-pub="askMobile" ${pub.askMobile !== false ? 'checked' : ''}> Agent mobile number (zaroori)</label>
              <label class="tr-col-opt"><input type="checkbox" data-tr-pub="askAddress" ${pub.askAddress !== false ? 'checked' : ''}> Agent full address + pincode (zaroori)</label>
              <label class="tr-col-opt"><input type="checkbox" data-tr-pub="askOffice" ${pub.askOffice ? 'checked' : ''}> Employee branch/office (optional)</label>
              <label class="tr-col-opt"><input type="checkbox" data-tr-pub="showCheck" ${pub.showCheck !== false ? 'checked' : ''}> Class ke aage stock/MTD hint dikhao</label>
              <label class="tr-col-opt"><input type="checkbox" data-tr-pub="showStock" ${pub.showStock !== false ? 'checked' : ''}> "📦 Stock of all agents" board dikhao</label>
              <label class="tr-col-opt"><input type="checkbox" data-tr-pub="askCourier" ${pub.askCourier !== false ? 'checked' : ''}> 🚚 Courier select (Delhivery / DTDC…) — printed on the label</label>
            </span></label>
          <label class="field"><span class="dim small">🚚 Courier ke naam (comma se alag — form ke dropdown me yahi dikhenge)</span>
            <input class="input" data-tr-pub="couriers" value="${esc((Array.isArray(pub.couriers) ? pub.couriers : []).join(', ') || 'Delhivery, DTDC')}" placeholder="Delhivery, DTDC, Bluedart…"></label>
        </div>
        <div class="btn-row" style="margin-top:10px">
          <button class="btn primary" data-tr-pub-act="save">💾 Save</button>
          <button class="btn" data-tr-pub-act="toggle">${open ? '⏸ Turn link OFF' : '▶️ Turn link ON'}</button>
        </div>
        <p class="dim small" style="margin-top:8px">🔐 The employee sees only this form (📝 Form + 🔎 Status) — no other dashboard page. The employee can see the request history of their link/browser with <b>All / Pending / Approved / Dispatched / Rejected</b> filters and 10-per-page Previous/Next. Each agent request <b>🌐 link</b> comes with a badge as a separate row in 📥 Tag Requests. Agent / employee can also see the status using the <b>agent ke mobile number</b> (or Request ID) — the status summary does not show the address. The same mandatory fields apply on the login form too. </p>
      </div></section>`;
  }
  function replaceCard(id, html) {
    const card = rootEl && rootEl.querySelector ? rootEl.querySelector(id) : null;
    if (!card || !card.replaceWith) return null;
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    const fresh = tmp.firstElementChild;
    if (!fresh) return null;
    card.replaceWith(fresh);
    return fresh;
  }
  function bindPublicCard() {
    if (!isAdmin()) return;
    loadSheetConfig().then(() => {
      if (state.view === 'settings' && state.sheet.publicForm && replaceCard('#tr-public-card', publicCardHtml())) attach();
    });
    function attach() {
      const card = rootEl.querySelector('#tr-public-card');
      if (!card) return;
      const act = (name, fn) => { const b = card.querySelector(`[data-tr-pub-act="${name}"]`); if (b) b.addEventListener('click', fn); };
      const collect = () => ({
        title: (card.querySelector('[data-tr-pub="title"]') || {}).value || '',
        intro: (card.querySelector('[data-tr-pub="intro"]') || {}).value || '',
        askMobile: !!(card.querySelector('[data-tr-pub="askMobile"]') || {}).checked,
        askAddress: !!(card.querySelector('[data-tr-pub="askAddress"]') || {}).checked,
        askOffice: !!(card.querySelector('[data-tr-pub="askOffice"]') || {}).checked,
        showCheck: !!(card.querySelector('[data-tr-pub="showCheck"]') || {}).checked,
        showStock: !!(card.querySelector('[data-tr-pub="showStock"]') || {}).checked,
        askCourier: !!(card.querySelector('[data-tr-pub="askCourier"]') || {}).checked,
        repeatDays: Math.min(60, Math.max(0, Math.round(Number((card.querySelector('[data-tr-pub="repeatDays"]') || {}).value)) || 0)),
        couriers: String((card.querySelector('[data-tr-pub="couriers"]') || {}).value || '').split(',').map((x) => x.trim()).filter(Boolean)
      });
      const save = (patch, msg) => {
        const before = JSON.parse(JSON.stringify(state.sheet.publicForm || {}));
        const next = { ...before, ...collect(), ...(patch || {}) };
        state.sheet.publicForm = next;
        state.formCfg = { ...(state.formCfg || {}), ...next };
        if (replaceCard('#tr-public-card', publicCardHtml())) attach();
        U.toast(msg || '💾 Employee link settings applied ✓ · saving in background…', 'ok');
        FF.auth.api('/api/public-tag-form', 'PUT', { config: next })
          .then((out) => {
            state.sheet.publicForm = out.config || next;
            state.formCfg = { ...(state.formCfg || {}), ...(out.config || next) };
            U.toast('☁️ Employee link settings saved ✓', 'ok');
            if (replaceCard('#tr-public-card', publicCardHtml())) attach();
          })
          .catch((err) => {
            state.sheet.publicForm = before;
            state.formCfg = { ...(state.formCfg || {}), ...before };
            U.toast('Save fail — previous settings restored: ' + ((err && err.message) || ''), 'err');
            if (replaceCard('#tr-public-card', publicCardHtml())) attach();
          });
      };
      act('save', () => save(null));
      act('toggle', () => {
        const next = !(state.sheet.publicForm && state.sheet.publicForm.enabled !== false);
        save({ enabled: next }, next ? '▶️ Employee link ON — you can send the link to employees' : '⏸ Employee link OFF — opening the link will now show "closed"');
      });
      act('copy', (e) => U.copyText(e.target.dataset.link || shareLink()).then((ok) => U.toast(ok ? '📋 Employee link copied' : 'Copy failed', ok ? 'ok' : 'warn')));
      act('wa', (e) => { const l = e.target.dataset.link || shareLink(); const msg = `🏷️ Tag Request form — raise the agent tag request here (your name + agent name, mobile, address, pincode, qty):\n${l}`; if (FF.app && FF.app.shareWhatsApp) FF.app.shareWhatsApp(msg); else window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank'); });
      const inp = card.querySelector('#tr-public-link');
      if (inp) inp.addEventListener('click', () => { try { inp.select(); } catch { /* ignore */ } });
    }
  }
  function bindSheetCard() {
    if (!isAdmin()) return;
    loadSheetConfig().then(() => {
      if (state.view === 'settings' && state.sheet.config && replaceCard('#tr-sheet-card', sheetCardHtml())) attach();
    });
    function attach() {
      const card = rootEl.querySelector('#tr-sheet-card');
      if (!card) return;
      const isGv = () => state.sheet.ch === 'gv' && !!state.sheet.gvConfig;
      const curCfg = () => (isGv() ? state.sheet.gvConfig : state.sheet.config) || {};
      const setCfg = (c) => { if (isGv()) state.sheet.gvConfig = c; else state.sheet.config = c; };
      const payload = (patch) => (isGv() ? { gv: patch } : { config: patch });
      card.querySelectorAll('[data-tr-sheet-ch]').forEach((b) => b.addEventListener('click', () => {
        const to = b.getAttribute('data-tr-sheet-ch') === 'gv' ? 'gv' : 'ff';
        if (state.sheet.ch === to) return;
        state.sheet.ch = to;
        if (replaceCard('#tr-sheet-card', sheetCardHtml())) attach();
      }));
      const sepBox = card.querySelector('[data-tr-sheet="separate"]');
      if (sepBox) sepBox.addEventListener('change', () => {
        const body = card.querySelector('[data-tr-sheet-body]'); if (body) body.hidden = !sepBox.checked;
        const note = card.querySelector('.notice:not(.amber)'); if (note && sepBox.checked) note.hidden = true;
      });
      const mapBox = card.querySelector('[data-tr-colmap]');
      const letterVal = (inp) => String(inp.value || '').trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2);
      const letterNum = (L) => { let n = 0; for (const ch of L) n = n * 26 + (ch.charCodeAt(0) - 64); return n; };
      const refreshMap = () => {
        if (!mapBox) return;
        const seen = new Map(); let count = 0;
        mapBox.querySelectorAll('[data-tr-col-letter]').forEach((inp) => {
          const L = letterVal(inp); const row = inp.closest('.tr-colmap');
          if (inp.value !== L) inp.value = L;
          if (row) { row.classList.toggle('on', !!L); row.classList.remove('dup'); }
          if (L) { count++; if (!seen.has(L)) seen.set(L, []); seen.get(L).push(inp); }
        });
        let dups = 0;
        seen.forEach((arr) => { if (arr.length > 1) { dups++; arr.forEach((i) => { const r = i.closest('.tr-colmap'); if (r) r.classList.add('dup'); }); } });
        const prev = card.querySelector('[data-tr-colmap-prev]');
        if (prev) {
          const list = [...seen.entries()].sort((a, b) => letterNum(a[0]) - letterNum(b[0]));
          prev.innerHTML = list.length ? list.map(([L, arr]) => `<span class="tr-prev-chip ${arr.length > 1 ? 'dup' : ''}"><b>${L}</b> ${esc(arr.map((i) => (i.closest('.tr-colmap').querySelector('.tr-col-label') || {}).textContent || '').join(' + '))}</span>`).join('') + (dups ? '<span class="tr-prev-warn">⚠️ A column letter is used twice — fix it before saving.</span>' : '') : '<span class="dim small">No column selected yet.</span>';
        }
        const cn = card.querySelector('[data-tr-colmap-count]'); if (cn) cn.textContent = String(count);
      };
      if (mapBox) { mapBox.addEventListener('input', refreshMap); refreshMap(); }
      // v3.125.1079 — every button of that name (GV had two Save buttons and only the top one worked)
      const act = (name, fn) => { card.querySelectorAll(`[data-tr-sheet-act="${name}"]`).forEach((b) => b.addEventListener('click', fn)); };
      const collect = () => ({
        sheetLink: (card.querySelector('[data-tr-sheet="sheetLink"]') || {}).value || '',
        tab: (card.querySelector('[data-tr-sheet="tab"]') || {}).value || (isGv() ? 'Tag Requests GV' : 'Tag Requests'),
        rowMode: (card.querySelector('[data-tr-sheet="rowMode"]') || {}).value || 'agent-class-gap',
        dateFormat: (card.querySelector('[data-tr-sheet="dateFormat"]') || {}).value || (isGv() ? 'dmy' : 'iso'),
        onSubmit: false,
        onStatus: true,
        ...(isGv() ? { separate: !!(card.querySelector('[data-tr-sheet="separate"]') || {}).checked } : {}),
        columnMap: (() => { const m = {}; card.querySelectorAll('[data-tr-col-letter]').forEach((inp) => { const L = letterVal(inp); if (L) m[inp.getAttribute('data-tr-col-letter')] = L; }); return m; })()
      });
      act('save', () => {
        const patch = collect();
        const before = JSON.parse(JSON.stringify(curCfg()));
        const letters = Object.values(patch.columnMap || {});
        const needCols = !isGv() || patch.separate;
        if (needCols && !letters.length) { U.toast('Pick a column letter for at least one field.', 'warn'); return; }
        if (new Set(letters).size !== letters.length) { U.toast('A column letter is used twice — give each field its own column.', 'warn'); return; }
        if (isGv() && !needCols) { delete patch.columnMap; }
        const optimistic = { ...before, ...patch, ...(letters.length ? { columns: Object.entries(patch.columnMap).sort((a, b) => a[1].length - b[1].length || a[1].localeCompare(b[1])).map(([k]) => k) } : {}) };
        setCfg(optimistic);
        if (replaceCard('#tr-sheet-card', sheetCardHtml())) attach();
        U.toast('💾 Sheet settings applied ✓ · saving in background…', 'ok');
        FF.auth.api('/api/tag-request-sheet', 'PUT', payload(patch))
          .then((out) => {
            const wasGv = isGv();
            if (out.config) state.sheet.config = out.config;
            if (out.gvConfig) state.sheet.gvConfig = out.gvConfig;
            if (!wasGv && !out.config) state.sheet.config = optimistic;
            state.sheet.connected = !!out.connected;
            U.toast('☁️ Sheet settings permanently saved ✓', 'ok');
            if (replaceCard('#tr-sheet-card', sheetCardHtml())) attach();
          })
          .catch((err) => {
            setCfg(before);
            U.toast('Save fail — previous settings restored: ' + ((err && err.message) || ''), 'err');
            if (replaceCard('#tr-sheet-card', sheetCardHtml())) attach();
          });
      });
      act('toggle', () => {
        const cfg = collect();
        cfg.enabled = !curCfg().enabled;
        FF.auth.api('/api/tag-request-sheet', 'PUT', payload(cfg))
          .then((out) => {
            if (out.config) state.sheet.config = out.config;
            if (out.gvConfig) state.sheet.gvConfig = out.gvConfig;
            state.sheet.connected = !!out.connected;
            const on = !!curCfg().enabled;
            U.toast(on ? '▶️ Google Sheet sync ON — only Approved requests are entered, once' : '⏸ Sheet sync OFF', on ? 'ok' : 'warn');
            if (replaceCard('#tr-sheet-card', sheetCardHtml())) attach();
          })
          .catch((err) => U.toast('Toggle fail: ' + ((err && err.message) || ''), 'err'));
      });
      act('test', () => {
        const btn = card.querySelector('[data-tr-sheet-act="test"]');
        if (btn) { btn.disabled = true; btn.textContent = '⏳ Check…'; }
        const cfgNow = collect();
        FF.auth.api('/api/tag-request-sheet/test', 'POST', { sheetLink: cfgNow.sheetLink, tab: cfgNow.tab, channel: isGv() ? 'gv' : 'ff' })
          .then((out) => {
            const where = out.spreadsheet ? `sheet "${out.spreadsheet}" (tab ${out.tab})` : `tab ${out.tab}`;
            U.toast(`🔌 Connected ✓ — ${where}${out.note ? ' · ' + out.note : ''}`, out.targetExists === false ? 'warn' : 'ok');
          })
          .catch((err) => U.toast('Sheet check fail: ' + ((err && err.message) || ''), 'err'))
          .finally(() => { if (btn) { btn.disabled = false; btn.textContent = '🔌 Check sheet'; } });
      });
    }
  }

  // ---- render -----------------------------------------------------------------------------------
  async function render(root, params, ctx) {
    rootEl = root;
    // 🌐 Public mode: /tag-request (ya ?public=1) — bina login.
    state.publicMode = !!(params && params.public) || !!isPublic();
    if (params && ctx && ctx.publicConfig) state.publicCfg = ctx.publicConfig;
    if (state.publicMode && !state.publicCfg && FF.publicForm && FF.publicForm.config) state.publicCfg = FF.publicForm.config;
    loadEmployee();
    loadCourier();
    if (!state.publicMode && !clean(state.employee.name)) state.employee.name = (FF.auth && FF.auth.user && (FF.auth.user.name || FF.auth.user.username)) || '';
    const views = state.publicMode ? ['form', 'status', 'scan', 'done'] : ['form', 'requests', 'settings'];
    if (params && params.view) {
      const v = params.view === 'result' ? 'form' : String(params.view); // old "Result" tab ab form me hi
      if (views.includes(v)) state.view = v;
    }
    if (state.publicMode && params && params.mobile) { state.status = { q: String(params.mobile), list: null, busy: false, err: '', searched: '' }; state.view = 'status'; }
    if (!views.includes(state.view) || (state.view === 'settings' && !isAdmin()) || (state.view === 'done' && !state.done)) state.view = 'form';
    const draftBack = !(params && params.agent) && restoreDraft();
    root.innerHTML = `${headHtml()}<p class="dim small" data-tr-sync aria-live="polite"></p><div id="tr-body"></div>`;
    bindCommon(root);
    if (!root.__trDraft) { root.__trDraft = true; ['input', 'change', 'click'].forEach((ev) => root.addEventListener(ev, saveDraftSoon)); }
    const qp = (params && params.agent) ? String(params.agent) : '';
    state.prefill = null;
    if (qp && !state.publicMode && params.q) {
      const q = {}; String(params.q).split(',').forEach((x) => { const [c, v] = x.split(':'); if (CLASS_LIST.includes(c)) q[c] = Number(v) || 0; });
      state.prefill = { name: qp, id: String(params.id || ''), ch: params.ch === 'gv' ? 'gv' : 'ff', tl: params.kind === 'tl', q }; state.view = 'form';
      if (state.index) takePrefill();
    } else if (qp && !state.rows.some((r) => r.name || r.agentId)) state.rows = [newRow({ agentId: /^\d+$/.test(qp) ? qp : '', name: /^\d+$/.test(qp) ? '' : qp })];
    renderRoot();
    // 🔔 Bell me "⏪ Restore" wali notification par click → seedha recovery card khul jaye.
    if (!state.publicMode && state.view === 'requests' && params && params.recover && isAdmin() && !state.recovery.open) openRecovery();
    if (!state.publicMode) {
      loadFormCfg().then(() => {
        const active = document.activeElement;
        const typing = active && root.contains && root.contains(active);
        if (state.view === 'form' && root.isConnected && !typing) renderForm();
      });
    }
    initIndex();
    if (isAdmin()) FF.auth.api('/api/tag-request/sync').then((out) => { syncError = out.error || ''; updateSyncLabel(); autoBrowserSync(out); }).catch(() => {});
  }

  /**
   * Headless system-check — bina UI ke (assistant / smoke test / deep link).
   * `preview([{ name|agentId, classes: ['VC4'], qty }])` → analyze ka result (rows + tl rollup).
   * Qty na diya ho to system suggestion lagti hai; classQty object diya to wahi.
   * Page ka state nahi chhua jaata, isliye ye kabhi bhi safe hai.
   */
  async function preview(input) {
    const rows = (Array.isArray(input) ? input : [input || {}]).map((x) => {
      const q = emptyQty();
      const clsList = (Array.isArray(x.classes) ? x.classes : [x.cls || 'VC4']).map((c) => String(c || '').toUpperCase()).filter((c) => CLASS_LIST.includes(c));
      const given = x.classQty && typeof x.classQty === 'object' ? x.classQty : null;
      if (given) {
        CLASS_LIST.forEach((c) => { q[c] = given[c] === undefined || given[c] === null ? '' : String(given[c]); });
      } else if (x.qty !== undefined && x.qty !== null && x.qty !== '') {
        clsList.forEach((c) => { q[c] = String(x.qty); });
      }
      return newRow({
        agentId: /^\d+$/.test(String(x.agentId || x.name || '')) ? String(x.agentId || x.name) : '',
        name: /^\d+$/.test(String(x.agentId || x.name || '')) ? '' : String(x.name || x.agentId || ''),
        classes: given ? [] : clsList,
        q
      });
    });
    const keep = state.rows;
    const keepResult = state.result;
    state.rows = rows;
    try {
      await buildIndex();
      const hasAnyQty = rows.some((r) => CLASS_LIST.some((c) => String(r.q[c]).trim() !== ''));
      return analyze(!hasAnyQty);
    } finally { state.rows = keep; state.result = keepResult; }
  }

  // 🤖 v3.125.1053 — the robot fills the form by voice (robotTalk.js): it reads what stands in the form and sends it only after a spoken "yes"
  const robotHook = {
    check() {
      if (!rootEl || !rootEl.isConnected || state.publicMode || state.busy || !state.index || state.prefill) return { wait: true };
      const rows = state.rows.filter(rowHasContent), keep = state.errs; validateForm(); const errs = state.errs; state.errs = keep;
      const agents = rows.map((r) => ({ name: String(r.name || r.agentId || ''), ch: { gv: 'GV', ff: 'FF' }[(exactAgent(r) || r).channel] || '', rows: CLASS_LIST.filter((c) => num(r.q[c]) > 0).map((c) => ({ cls: c, n: Math.round(num(r.q[c])) })) }));
      const missing = Object.values(errs || {}).flatMap((e) => Object.keys(e || {})); return { ready: !missing.length, missing, agents, total: agents.reduce((n, a) => n + a.rows.reduce((m, x) => m + x.n, 0), 0) };
    },
    async send() { if (state.view !== 'form' || !this.check().ready) return false; await submit(); return !state.busy && !state.rows.some(rowHasContent); }
  };
  FF.pages.tagRequest = {
    title: 'Tag Request',
    robot: robotHook,
    render,
    preview,
    shareLink,
    // 🖨️ Dispatch labels — pure HTML generators (smoke/tests): 1 request = 1 label, multi = har ek EK baar.
    dispatchLabelHtml, labelsPdf, downloadPdf, openPrint, tlRecord, labelsHtml: (requests, opts) => labelsHtml(uniqueRequests(requests).map(labelItem), opts), labelText, dispatchFrom,
    // 🔁 Diagnostics (smoke): duplicate warning card ka wahi HTML jo employee dekhta hai.
    dupWarning: (list, name) => {
      const saved = { dup: state.dup, emp: state.employee };
      state.dup = { list: Array.isArray(list) ? list : [], force: false, busy: false };
      state.employee = { ...(saved.emp || {}), name: name || (saved.emp && saved.emp.name) || 'Employee' };
      const html = dupWarningHtml();
      state.dup = saved.dup; state.employee = saved.emp;
      return html;
    },
    // 🧪 Tests: requests → table rows (har agent ek row) + row HTML + submit payload.
    _test: { openPrint, labelsPdf, initIndex, loadRequests, autoBrowserSync, browserSync,
      displayRows, reqRowHtml: (dr) => reqRowHtml(dr), metricCellsHtml, metricNumbers, hintText, agentGroupSummaryHtml, channelFilterHtml, requestsShellHtml, agentKeyOf, labelItem, contactOf,
      employeeStatusPage, employeeStatusFiltersHtml, employeeStatusHistoryHtml,
      employeeHistoryInnerHtml, employeeHistoryChipsHtml, employeeHistoryPanelHtml, contactSuggestHtml,
      recTotals, suggestItems, suggestHtml, stockBoardHtml, stockBoardTableHtml, stockBoardRows, stockBoardChipsHtml,
      classBreakdownRows, classBreakdownHtml, tlPanelHtml, findTlRecord, courierOptions, ITEM_NAME_OPTIONS, normalizeItemName, itemList, itemLabel, requestColumnCount,
      setIndex: (idx) => { state.index = idx || null; },
      setStockBoard: (patch) => { state.stockBoard = { ...state.stockBoard, ...(patch || {}) }; },
      // 🧪 Public (employee link) mode + employee identity/history — panel generators inhi par chalte hain.
      setPublic: (cfg) => { state.publicMode = !!cfg; state.publicCfg = cfg || null; },
      setEmployee: (patch) => { state.employeeToken = (patch && patch.token) || ''; state.employeeSummary = (patch && patch.summary) || null; state.employeeHistoryFilter = (patch && patch.filter) || 'all'; state.employeeHistoryPage = (patch && patch.page) || 1; state.employeeHistoryOpen = !!(patch && patch.open); },
      filterRows: (list, patch) => {
        const keep = state.filter;
        state.filter = { ...keep, ...(patch || {}) };
        try { return filterRows(list); } finally { state.filter = keep; }
      },
      payload: (rows, employee, item) => {
        const keep = { rows: state.rows, emp: state.employee, item: state.itemName, mat: state.matUnits };
        state.itemName = item === undefined ? 'FASTag' : item;
        state.rows = rows.map((r) => newRow({ ...r, q: { ...emptyQty(), ...(r.q || {}) } }));
        state.employee = { name: '', office: '', ...(employee || {}) };
        try { return { ids: state.rows.map((r) => r.id), errors: validateForm(), errs: state.errs, payload: buildPayload() }; } finally { state.rows = keep.rows; state.employee = keep.emp; state.itemName = keep.item; state.matUnits = keep.mat; state.errs = {}; }
      }
    },
    // Diagnostics (Settings → support / smoke): index kitna bana, koi error?
    indexInfo: () => ({
      agents: state.index ? state.index.list.length : 0,
      tls: state.index ? state.index.tls.size : 0,
      at: state.index ? state.index.at : 0,
      error: state.index && state.index.error ? String(state.index.error.message || state.index.error) : '',
      problems: state.problems.slice(0, 5)
    }),
    // Doosre pages / assistant se seedha "tag request banao" — agent pre-filled form.
    /** Compatibility hook: nightly work no longer depends on an admin browser. */
    warmSnapshot: async () => { /* Nightly rebuild is server-owned, never tied to an admin browser. */ },
    // Server-only headless builder reuses exactly the same class/identity/issuance rules.
    buildSnapshot: async () => {
      state.publicMode = true;
      return freshSnapshot();
    },
    open: (agent) => { if (agent) state.rows = [newRow({ agentId: /^\d+$/.test(String(agent)) ? String(agent) : '', name: /^\d+$/.test(String(agent)) ? '' : String(agent) })]; state.view = 'form'; }
  };
})(window.FF);
