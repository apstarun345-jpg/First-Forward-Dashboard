/* Performance page: operational agent/TL fields from REPORT plus one EIR-authoritative issuance path
   (stock + last/current month issuance + status).
   Quick-find (dropdown) → full agent / TL profile with charts, VC4 vs Commercial comparison, priority & status
   quick filters, WhatsApp / Email share. "APS" (direct agents) is never shown as a TL. */
window.FF = window.FF || {};
FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, D = FF.data, C = FF.charts, S = FF.store;
  const esc = U.esc, clean = U.clean, num = U.num;

  // Columns whose sub-header is blank in the sheet (verified against StockDataa TAG_CLASS totals).
  // Jo columns yahan blank/missing hain unke liye sheet ki apni row-2 heading use hoti hai (e.g. AB2
  // = "Commission Rate") — blank chhodne par label "Column AB" jaisa nahi, asli heading dikhti hai.
  const LABEL_OVERRIDES = { stockC1: 'VC5', stockC2: 'VC6', stockC3: 'VC7', stockC4: 'VC12', stockC5: 'VC16', colAB: '', curC1: 'VC5', curC2: 'VC6', curC3: 'VC7', curC4: 'VC12', curC5: 'VC16', colBR: '' };
  const SCHEMA = [
    { key: 'profile', title: 'Agent Profile', match: /agent profile/i, fixed: 0, cols: [{ key: 'agentId', label: 'Agent ID' }, { key: 'id', label: 'ID' }, { key: 'name', label: 'Agent Name' }] },
    { key: 'tl', title: 'TL Master Data', match: /tl'?s master data/i, fixed: 3, cols: [{ key: 'gvIdFound', label: 'GV ID Found' }, { key: 'tlId', label: 'TL ID' }, { key: 'tlMobile', label: 'TL Mobile' }, { key: 'tlName', label: 'TL Name' }] },
    { key: 'stock', title: 'Agent Inventory (Stock)', match: /agent inventory summary/i, fixed: 7, cols: [{ key: 'stockVc4', label: 'VC4 Stock', type: 'num' }, { key: 'stockC1', label: null, type: 'num' }, { key: 'stockC2', label: null, type: 'num' }, { key: 'stockC3', label: null, type: 'num' }, { key: 'stockC4', label: null, type: 'num' }, { key: 'stockC5', label: null, type: 'num' }, { key: 'stockTotal', label: 'Total Stock', type: 'num' }, { key: 'stockNvc4', label: 'Commercial Stock', type: 'num' }] },
    { key: 'dispatchVc4', title: 'Fastag Dispatch (VC4) · TL level', match: /dispatch details \(vc4\)/i, fixed: 15, cols: [{ key: 'tlVc4Days', label: 'TL VC4 Stock Days', type: 'num' }, { key: 'tlProjectedB', label: 'TL Projected Issuance', type: 'num' }, { key: 'tlPriority', label: 'Dispatch Priority', type: 'badge' }, { key: 'tlStockAlert', label: 'Stock Alert', type: 'badge' }] },
    { key: 'tlStock', title: 'TL Stock', match: /tl'?s stock details/i, fixed: 19, cols: [{ key: 'tlStockVc4', label: 'TL VC4 Stock', type: 'num' }, { key: 'tlStockNvc4', label: 'TL Commercial Stock', type: 'num' }, { key: 'tlStockTotal', label: 'TL Total Stock', type: 'num' }] },
    { key: 'lastMonth', title: 'Last Month', match: /performance in\s*-/i, occurrence: 0, fixed: 22, month: true, cols: [{ key: 'lastActiveDays', label: 'Active Days', type: 'num' }, { key: 'lastVc4', label: 'VC4 Issued', type: 'num' }, { key: 'lastNvc4', label: 'Commercial Issued', type: 'num' }, { key: 'lastTotal', label: 'Total Issued', type: 'num' }] },
    { key: 'curMonth', title: 'Current Month', match: /performance in\s*-/i, occurrence: 1, fixed: 26, month: true, cols: [{ key: 'wrongVrn', label: 'Wrong VRN', type: 'num' }, { key: 'colAB', label: null, type: 'num' }, { key: 'curVc4', label: 'VC4 Issued', type: 'num' }, { key: 'curC1', label: null, type: 'num' }, { key: 'curC2', label: null, type: 'num' }, { key: 'curC3', label: null, type: 'num' }, { key: 'curC4', label: null, type: 'num' }, { key: 'curC5', label: null, type: 'num' }, { key: 'curNvc4', label: 'Commercial Issued', type: 'num' }, { key: 'curTotal', label: 'Total Issued', type: 'num' }, { key: 'curProjected', label: 'Projected (month end)', type: 'num' }, { key: 'avgVc4', label: 'VC4 / Active Day', type: 'num' }, { key: 'avgNvc4', label: 'Commercial / Active Day', type: 'num' }, { key: 'avgTotal', label: 'Daily Avg (Total)', type: 'num' }] },
    { key: 'status', title: 'Agent Performance Status', match: /agents? performance status/i, fixed: 40, cols: [{ key: 'growth', label: 'Last vs Current', type: 'pct' }, { key: 'lastActive', label: 'Last Active', type: 'badge' }, { key: 'agentStatus', label: 'Agent Status', type: 'badge' }] },
    { key: 'week', title: 'Last 7 Days', match: /performance in 7 days/i, fixed: 43, cols: [{ key: 'activeDays', label: 'Active Days (month)', type: 'num' }, { key: 'd1', label: '@header', type: 'num' }, { key: 'd2', label: '@header', type: 'num' }, { key: 'd3', label: '@header', type: 'num' }, { key: 'd4', label: '@header', type: 'num' }, { key: 'd5', label: '@header', type: 'num' }, { key: 'd6', label: '@header', type: 'num' }, { key: 'd7', label: '@header', type: 'num' }] },
    { key: 'tlLast', title: 'TL · Last Month Issued', match: /tl'?s last month issued/i, fixed: 51, cols: [{ key: 'tlLastVc4', label: 'VC4', type: 'num' }, { key: 'tlLastNvc4', label: 'Commercial', type: 'num' }, { key: 'tlLastTotal', label: 'Total', type: 'num' }, { key: 'tlLastAvg', label: 'Daily Avg', type: 'num' }] },
    { key: 'tlCur', title: 'TL · Current Month Issuance', match: /tl'?s current month issuance/i, fixed: 55, cols: [{ key: 'tlCurVc4', label: 'VC4', type: 'num' }, { key: 'tlCurNvc4', label: 'Commercial', type: 'num' }, { key: 'tlCurTotal', label: 'Total', type: 'num' }, { key: 'tlAvgVc4', label: 'VC4 / Day', type: 'num' }, { key: 'tlAvgNvc4', label: 'Commercial / Day', type: 'num' }, { key: 'tlAvgTotal', label: 'Daily Avg (Total)', type: 'num' }] },
    { key: 'tlStatus', title: 'TL Performance Status', match: /tl'?s performance status/i, fixed: 61, cols: [{ key: 'tlGrowth', label: 'Last vs Current', type: 'pct' }, { key: 'tlLastActive', label: 'Last Active', type: 'badge' }, { key: 'tlStatus', label: 'TL Status', type: 'badge' }, { key: 'tlProjected', label: 'Projected (month end)', type: 'num' }] },
    { key: 'agentWise', title: 'Agent Wise (Dispatch)', match: /^agent wise/i, fixed: 65, cols: [{ key: 'agentAvg', label: 'Daily Avg', type: 'num' }, { key: 'agentStockDays', label: 'Stock Days (VC4)', type: 'num' }, { key: 'agentPriority', label: 'Priority Level', type: 'badge' }] },
    { key: 'dispatchComm', title: 'Fastag Dispatch (Commercial) · TL level', match: /dispatch details \(commercial\)/i, fixed: 68, cols: [{ key: 'tlNvc4Days', label: 'TL Commercial Stock Days', type: 'num' }, { key: 'colBR', label: null, type: 'num' }, { key: 'tlCommPriority', label: 'Priority Level', type: 'badge' }, { key: 'tlCommAlert', label: 'Stock Alert', type: 'badge' }] },
    { key: 'device', title: 'Device', match: /^device/i, fixed: 72, cols: [{ key: 'biometric', label: 'Biometric Device' }] },
    { key: 'gvStock', title: 'GV Stock', match: /^gv stock/i, fixed: 73, cols: [{ key: 'gvStockVc4', label: 'VC4', type: 'num' }, { key: 'gvStockNvc4', label: 'Commercial', type: 'num' }] },
    { key: 'gvLast', title: 'GV Issuance · Last Month', match: /gv issuance last month/i, fixed: 75, cols: [{ key: 'gvLast', label: 'Total', type: 'num' }] },
    { key: 'gvCur', title: 'GV Issuance · Current Month', match: /gv issuance current month/i, fixed: 76, cols: [{ key: 'gvCur', label: 'Total', type: 'num' }] }
  ];
  const EMPTY_FILTERS = () => ({ q: '', tl: '', status: '', active: '', alert: '', priority: '', tlPriority: '', commPriority: '', hideZero: false });
  const state = {
    agents: [], filtered: [], tlGroups: [], allTlGroups: [], columns: {}, sections: [], months: { last: 'Last Month', cur: 'Current Month' }, dayLabels: [], daysElapsed: null,
    view: 'overview', filters: EMPTY_FILTERS(), dispatchScope: 'eligible',
    sort: { agents: { key: 'curTotal', dir: 'desc' }, tls: { key: 'tlCurTotal', dir: 'desc' }, stock: { key: 'stockTotal', dir: 'desc' }, stockTl: { key: 'tlStockTotal', dir: 'desc' } }, page: 1, pageSize: 50, loadedAt: 0, sourceTable: null,
    // EIR is the authoritative issuance ledger. REPORT remains the source for operational
    // fields (priority, stock, status), but its duplicated issuance columns are retained only
    // for reconciliation/audit and are never used for the FF issuance KPIs after this index is ready.
    authoritative: null, authoritativeAt: 0
  };

  // ---- helpers ------------------------------------------------------------------
  function pct(value) {
    if (value === null || value === undefined || value === '') return null;
    const m = String(value).match(/[-+]?\d+(?:\.\d+)?/);
    if (!m) return null;
    let n = Number(m[0]);
    if (/▼/.test(String(value)) && n > 0) n = -n;
    return n;
  }
  function stripEmoji(text) { return clean(text).replace(/^[\p{Extended_Pictographic}\u{FE0F}\u{200D}▲▼\s]+/u, '').trim(); }
  function tone(text) {
    const t = clean(text);
    if (!t) return 'gray';
    if (/🚀|🟢|▲/.test(t)) return 'green';
    if (/🟡/.test(t)) return 'amber';
    if (/🟠/.test(t)) return 'orange';
    if (/🔴|🔻|▼/.test(t)) return 'red';
    if (/not found/i.test(t)) return 'gray';
    if (/inactive|de-?growth|risk|critical|urgent|high/i.test(t)) return 'red';
    if (/medium|slight/i.test(t)) return 'amber';
    if (/growth|ok|active|yes|low/i.test(t)) return 'green';
    return 'gray';
  }
  function badge(text) {
    const t = clean(text);
    if (!t) return '<span class="dim">—</span>';
    return `<span class="badge ${tone(t)}" title="${esc(t)}">${esc(stripEmoji(t) || t)}</span>`;
  }
  function trend(text) {
    const n = pct(text);
    return n === null ? '<span class="dim">—</span>' : U.deltaHtml(n, { decimals: 0 });
  }
  const fmt = (v, dec) => U.fmt(v, dec ? 1 : 0);
  const prio = (text) => { const t = stripEmoji(text).toLowerCase(); if (/high|urgent|critical/.test(t)) return 'High'; if (/medium|slight/.test(t)) return 'Medium'; if (/low/.test(t)) return 'Low'; return t ? stripEmoji(text) : ''; };
  const norm = (s) => clean(s).toUpperCase().replace(/\s+/g, ' ');
  /** 📐 FF run-rate divisor — util ka month-aware basis (1 tareekh = pichhle month ke poore din), REPORT fallback. */
  const ffDays = () => { try { const b = U.channelBasis ? U.channelBasis('ff') : null; if (b && b.days > 0) return b.days; } catch { /* */ } return Math.max(1, state.daysElapsed || 1); };
  /** FF data month (YYYY-MM) — EIR authoritative month, warna basis ka month. */
  const curYmKey = () => (state.authoritative && state.authoritative.cur) || (U.channelBasis ? U.channelBasis('ff').ym : U.reportYm());
  const canContacts = () => FF.auth.can('contacts');
  const mobileHtml = (m) => (m && !/^na$/i.test(m) && canContacts() ? ` · <a href="tel:${esc(m)}">📞 ${esc(m)}</a>` : '');
  const isFfEirRow = (r) => !r || !r.channel || /^first forward$/i.test(clean(r.channel));
  /** FF row jo report ho chuki hai (T+1 lag — aaj ki FF row latest month mat badle). */
  const isFfReported = (r) => isFfEirRow(r) && (!FF.filters || typeof FF.filters.ffVisible !== 'function' || FF.filters.ffVisible(r));
  const blankBins = () => ({ VC4: 0, VC20: 0, 'VC5+': 0, total: 0 });
  const addBin = (slot, r) => {
    if (!slot || !r || !r.group) return;
    const n = Number(r.n) || 0;
    slot[r.group] = (slot[r.group] || 0) + n;
    slot.total += n;
  };
  /**
   * One FF issuance index for every surface that currently used to disagree with the clicked
   * EIR drill-down.  `agentClass` is grouped by month/class and is the same ledger used by the
   * profile drawer; `daily` supplies the exact day totals for the overview's 7-day chart/KPI.
   * GV rows are explicitly excluded so this cannot alter the commission channel or its mapping.
   */
  function authoritativeIndex(agentClassRows, dailyRows) {
    const rows = agentClassRows || S.get('agentClass') || [];
    const daily = dailyRows || S.get('daily') || [];
    const ready = Array.isArray(dailyRows) || Array.isArray(S.get('daily'));
    const latest = daily.length ? FF.model.latestDate(daily.filter(isFfReported)) : null;
    const cur = latest ? U.ymKey(latest) : (/^\d{4}-\d{2}$/.test(String(state.months.cur)) ? state.months.cur : U.reportYm());
    const last = U.prevMonthKey(cur);
    const byName = new Map(), byTl = new Map();
    const ensure = (map, key) => {
      const k = norm(key);
      if (!k) return null;
      if (!map.has(k)) map.set(k, { cur: blankBins(), last: blankBins() });
      return map.get(k);
    };
    rows.filter(isFfEirRow).forEach((r) => {
      if (r.ym !== cur && r.ym !== last) return;
      const ymSlot = r.ym === cur ? 'cur' : 'last';
      const byAgent = ensure(byName, r.name);
      if (byAgent) addBin(byAgent[ymSlot], r);
      if (clean(r.tlName) && FF.config.isRealTl(r.tlName)) {
        const byLeader = ensure(byTl, r.tlName);
        if (byLeader) addBin(byLeader[ymSlot], r);
        if (byAgent) (byAgent.tls || (byAgent.tls = new Set())).add(norm(r.tlName));
      }
    });
    // Per-agent daily map (dateKey → tags) → real Active / Inactive / 7-day / active-days / growth.
    const agentDays = new Map();
    const latestKey = latest ? U.dateKey(latest) : '';
    if (latest) daily.forEach((r) => {
      if (!isFfEirRow(r) || !r.key || r.key > latestKey || !(Number(r.n) > 0)) return;
      const k = norm(r.agentName);
      if (!k) return;
      let m = agentDays.get(k); if (!m) { m = new Map(); agentDays.set(k, m); }
      m.set(r.key, (m.get(r.key) || 0) + Number(r.n));
    });
    return { cur, last, byName, byTl, daily: daily.filter(isFfEirRow), latest, ready, agentDays, latestKey };
  }
  const GROWTH_HIGH = 25;
  /** EIR daily se activity + growth + status (sheet ke khali/stale REPORT columns ki jagah). */
  try { window.addEventListener('ff:life', () => { state.sourceTable = null; }); } catch { /* tests */ }   // the saved months came after the agents: built again with them next time
  function applyActivity(a, idx) {
    if (!idx || !idx.latest) return;
    const days = idx.agentDays.get(norm(a.name));
    const curPrefix = idx.cur + '-';
    const week = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(idx.latest.getTime()); d.setDate(d.getDate() - i); week.push((days && days.get(U.dateKey(d))) || 0); }
    a.week = week; a.weekTotal = week.reduce((x, y) => x + y, 0);
    let last = '', actD = 0;
    if (days) days.forEach((n, k) => { if (k > last) last = k; if (k.startsWith(curPrefix)) actD++; });
    a.activeDays = actD;
    a.lastIssueKey = last;
    const issuedThisMonth = a.curTotal > 0;
    // v3.125.1128 — new / came back / inactive for how long come from every saved month (agentLife.js), not only from this and last month
    const life = FF.life ? FF.life.status('ff', { id: [a.agentId, a.id].filter(Boolean), name: a.name }, { cur: a.curTotal, last: a.lastTotal, lastKey: last, ym: idx.cur }) : null;
    a.life = life; if (life && life.lastKey > last) { last = life.lastKey; a.lastIssueKey = last; }
    if (!last) { a.inactiveDays = life && life.k === 'idle' ? life.n * 30 : 99; a.activeCat = 'inactive-month'; a.lastActive = life && life.k === 'idle' ? life.short : a.lastTotal > 0 ? 'Inactive in month' : 'No issuance'; }
    else {
      const dd = Math.round((idx.latest - U.parseDate(last)) / 86400000);
      a.inactiveDays = dd;
      a.activeCat = !issuedThisMonth ? 'inactive-month' : dd <= 0 ? 'active' : dd <= 3 ? 'inactive-3' : dd <= 7 ? 'inactive-7' : 'inactive-8';
      a.lastActive = !issuedThisMonth ? `${dd} days inactive` : dd <= 0 ? 'Active' : `${dd} day${dd > 1 ? 's' : ''} inactive`;
    }
    const proj = a.curProjected || 0, lt = a.lastTotal || 0;
    const g = lt > 0 ? Math.round((proj / lt - 1) * 100) : null;
    a.growthNum = g;
    a.growth = g === null ? '' : `${g > 0 ? '▲ +' : g < 0 ? '▼ ' : ''}${g}%`;
    a.growthAbs = Math.round(proj - lt);
    a.perfStatus = a.curTotal <= 0 ? (lt > 0 ? 'Inactive' : 'No issuance') : lt <= 0 ? (life && life.k === 'back' ? 'Came back' : 'New') : g >= GROWTH_HIGH ? 'High Growth' : g >= 0 ? 'Growth' : 'De-Growth';
    a.agentStatus = ({ 'High Growth': '🚀 High Growth', Growth: '🟢 Growth', 'De-Growth': '🔻 De-Growth', New: '🆕 New', 'Came back': '🔄 Came back', Inactive: '🔴 Inactive', 'No issuance': '⚪ No issuance' })[a.perfStatus];
  }
  function eirDays(index) {
    if (!index || !index.latest) return null;
    const latest = index.latest;
    const values = [], labels = [], keys = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(latest.getTime()); d.setDate(d.getDate() - i);
      const key = U.dateKey(d);
      keys.push(key); labels.push(U.labelDate ? U.labelDate(d, true) : key);
      values.push(U.sum(index.daily.filter((r) => r.key === key), (r) => r.n));
    }
    return { values, labels, keys };
  }
  function applyAuthoritativeAgent(a, idx) {
    const match = idx && idx.byName.get(norm(a.name));
    // Keep REPORT values only as explicitly labelled reconciliation metadata; every displayed
    // issuance field below is reset from EIR, including a real zero or an unmatched REPORT row.
    a.reportCurTotal = a.reportCurTotal === undefined ? a.curTotal : a.reportCurTotal;
    a.reportCurVc4 = a.reportCurVc4 === undefined ? a.curVc4 : a.reportCurVc4;
    a.reportCurNvc4 = a.reportCurNvc4 === undefined ? a.curNvc4 : a.reportCurNvc4;
    a.reportLastTotal = a.reportLastTotal === undefined ? a.lastTotal : a.reportLastTotal;
    a.reportLastVc4 = a.reportLastVc4 === undefined ? a.lastVc4 : a.reportLastVc4;
    a.reportLastNvc4 = a.reportLastNvc4 === undefined ? a.lastNvc4 : a.reportLastNvc4;
    const blank = { VC4: 0, VC20: 0, 'VC5+': 0, total: 0 };
    const apply = (period, key) => {
      const b = (match && match[period]) || blank;
      a[key + 'Bins'] = b;
      a[key + 'Vc4'] = b.VC4 || 0;
      a[key + 'Nvc4'] = (b.VC20 || 0) + (b['VC5+'] || 0);
      a[key + 'Total'] = b.total || 0;
      return b.total > 0;
    };
    const cur = apply('cur', 'cur'), last = apply('last', 'last');
    a.__eirCur = cur;
    a.__eirLast = last;
    a.hasIssuance = a.curTotal > 0;
    const b = U.channelBasis ? U.channelBasis('ff', { force: true }) : null;
    if (b) {
      a.curProjected = U.projectMonthEnd(a.curTotal, b.days, idx.cur);
      a.avgTotal = a.curTotal / b.days;
      a.avgVc4 = a.curVc4 / b.days;
      a.avgNvc4 = a.curNvc4 / b.days;
    } else {
      a.curProjected = 0; a.avgTotal = 0; a.avgVc4 = 0; a.avgNvc4 = 0;
    }
    applyActivity(a, idx);
  }
  /** v3.125.1032 — EIR knows a First Forward agent by name, REPORT can hold the same name under 2–3 IDs. Each of those rows got the
   *  full issuance, so totals counted it 2–3 times. One row now: the one under the TL in EIR (then the bigger stock), with all the stock.
   *  Names without any issuance are left alone: nothing is counted twice and they may be different people. */
  const STOCK_KEYS = ['stockTotal', 'stockVc4', 'stockNvc4', 'stockC1', 'stockC2', 'stockC3', 'stockC4', 'stockC5'];
  function foldSameName(agents, idx) {
    const groups = new Map();
    agents.forEach((a) => { if (a.isMaster) return; const k = norm(a.name); if (!k) return; const g = groups.get(k); if (g) g.push(a); else groups.set(k, [a]); });
    const drop = new Set();
    groups.forEach((g, k) => {
      const m = g.length > 1 ? idx.byName.get(k) : null;
      if (!m || !((m.cur.total || 0) + (m.last.total || 0))) return;
      const fits = (a) => (m.tls && m.tls.size ? m.tls.has(norm(a.tlName)) : !!a.tlExcluded) ? 1 : 0;
      const [own, ...rest] = [...g].sort((a, b) => fits(b) - fits(a) || (b.stockTotal || 0) - (a.stockTotal || 0));
      own.sameIds = [...new Set([own, ...rest].map((a) => clean(a.agentId || a.id)).filter(Boolean))];
      own.stockByClass = { ...(own.stockByClass || {}) };
      rest.forEach((a) => {
        STOCK_KEYS.forEach((f) => { if (a[f] !== undefined) own[f] = (Number(own[f]) || 0) + (Number(a[f]) || 0); });
        Object.entries(a.stockByClass || {}).forEach(([c, n]) => { own.stockByClass[c] = (own.stockByClass[c] || 0) + (Number(n) || 0); });
        drop.add(a);
      });
    });
    if (drop.size) for (let i = agents.length - 1; i >= 0; i--) if (drop.has(agents[i])) agents.splice(i, 1);
    return drop.size;
  }
  function reconcileAuthoritative() {
    const idx = authoritativeIndex();
    if (!idx || !idx.ready) return null;
    state.authoritative = idx;
    foldSameName(state.agents, idx);
    state.agents.forEach((a) => applyAuthoritativeAgent(a, idx));
    try { const ed = eirDays(idx); if (ed && ed.labels.length === 7) { state.dayLabels = ed.labels; } } catch { /* sheet labels rahenge */ }
    // Rebuild TL rollups from the corrected agents; buildTlGroups also applies the exact TL
    // class aggregate below. This keeps tables, charts, drawers and exports on one path.
    state.allTlGroups = buildTlGroups(state.agents, false);
    state.authoritativeAt = Date.now();
    return idx;
  }
  const canUseAuthoritative = () => !!(state.authoritative && state.authoritativeAt);
  // `agents()` ko search / profile / summary teeno baar-baar bulate hain, aur har call poora EIR rollup dobara banata tha
  // (1500 agents + 1.7 lakh daily rows par ~0.5-1.6 s, phone par aur zyada). Inputs (REPORT table, agentClass, daily, aaj ki date)
  // wahi hon to pichla reconcile hi valid hai — dobara mat chalao.
  let reconKey = null;
  function reconcileIfStale() {
    const key = [state.agents, S.get('agentClass') || null, S.get('daily') || null, state.sourceTable, U.dateKey ? U.dateKey(new Date()) : ''];
    if (reconKey && state.authoritativeAt && reconKey.every((v, i) => v === key[i])) return state.authoritative;
    const idx = reconcileAuthoritative();
    reconKey = idx ? key : null;
    return idx;
  }

  // ---- ingest -------------------------------------------------------------------
  function resolveSchema(sectionRow, subRow) {
    const found = {}, positions = {};
    SCHEMA.forEach((section) => {
      const matches = [];
      sectionRow.forEach((cell, index) => { if (section.match.test(clean(cell))) matches.push(index); });
      const start = matches[section.occurrence || 0] !== undefined ? matches[section.occurrence || 0] : section.fixed;
      positions[section.key] = start;
      if (section.month) {
        const m = clean(sectionRow[start]).match(/performance in\s*-\s*(.+)$/i);
        if (m) state.months[section.key === 'lastMonth' ? 'last' : 'cur'] = m[1].trim();
      }
    });
    state.sections = SCHEMA.map((section) => {
      const start = positions[section.key];
      const cols = section.cols.map((col, offset) => {
        const index = start + offset;
        let label = col.label, unknown = false;
        if (label === '@header') label = clean(subRow[index]) || `Day ${offset}`;
        if (label === null) {
          const o = clean(LABEL_OVERRIDES[col.key]);
          const sheetHead = clean(subRow[index]);
          if (o) label = o;
          else if (sheetHead) label = sheetHead;   // sheet ki apni row-2 heading (e.g. AB2 "Commission Rate")
          else { label = `Column ${U.colLetter(index)}`; unknown = true; }
        }
        const resolved = { key: col.key, index, label, type: col.type || 'text', unknown, section: section.key, letter: U.colLetter(index) };
        found[col.key] = resolved;
        return resolved;
      });
      return { key: section.key, title: section.month ? `${section.title} (${section.key === 'lastMonth' ? state.months.last : state.months.cur})` : section.title, cols };
    });
    state.columns = found;
    state.dayLabels = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'].map((k) => found[k].label);
    const dayMatch = (state.dayLabels[6] || '').match(/(\d{1,2})/);
    state.daysElapsed = dayMatch ? Number(dayMatch[1]) : null;
  }
  function activeCategory(text) {
    const t = clean(text);
    if (!t) return 'other';
    if (/not found/i.test(t)) return 'notfound';
    if (/inactive in month/i.test(t)) return 'inactive-month';
    const m = t.match(/(\d+)\s*days?\s*inactive/i);
    if (m) return Number(m[1]) <= 7 ? 'inactive-7' : 'inactive-8';
    if (/active/i.test(t)) return 'active';
    return 'other';
  }
  function inactiveDays(text) {
    const m = clean(text).match(/(\d+)\s*days?\s*inactive/i);
    if (m) return Number(m[1]);
    if (/inactive in month/i.test(clean(text))) return 99;
    return 0;
  }
  function buildAgents(rows, dataStart) {
    const c = state.columns, agents = [];
    for (let r = dataStart; r < rows.length; r++) {
      const raw = rows[r];
      const get = (key) => clean(raw[c[key].index]);
      if (!get('agentId') && !get('name') && !get('id')) continue;
      if (!get('agentId') && /^(grand\s*)?total$/i.test(get('name') || get('id'))) continue; // totals row
      const agent = { raw, __row: r };
      Object.values(c).forEach((col) => {
        const text = clean(raw[col.index]);
        if (col.type === 'num') agent[col.key] = num(text);
        else if (col.type === 'pct') { agent[col.key] = text; agent[col.key + 'Num'] = pct(text); }
        else agent[col.key] = text;
      });
      const stockClassFields = [['stockVc4', 'VC4'], ['stockC1', 'VC5'], ['stockC2', 'VC6'], ['stockC3', 'VC7'], ['stockC4', 'VC12'], ['stockC5', 'VC16']];
      const stockClassLabel = (key, fallback) => {
        const rawLabel = clean(c[key] && c[key].label).replace(/^stock\s+/i, '').replace(/\s+stock$/i, '');
        return rawLabel && !/commercial|total|column\s+\w+/i.test(rawLabel) ? rawLabel : fallback;
      };
      agent.stockByClass = Object.fromEntries(stockClassFields.map(([key, fallback]) => [stockClassLabel(key, fallback), Number(agent[key]) || 0]));
      agent.stockClassAvailable = stockClassFields.some(([key]) => c[key] && c[key].index !== undefined && !c[key].unknown);
      agent.week = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'].map((k) => agent[k] || 0);
      agent.weekTotal = agent.week.reduce((a, b) => a + b, 0);
      agent.curTotal = agent.curTotal ?? 0; agent.lastTotal = agent.lastTotal ?? 0;
      agent.curVc4 = agent.curVc4 ?? 0; agent.curNvc4 = agent.curNvc4 ?? 0; agent.lastVc4 = agent.lastVc4 ?? 0; agent.lastNvc4 = agent.lastNvc4 ?? 0;
      agent.hasIssuance = agent.curTotal > 0;
      agent.tlKey = agent.tlExcluded ? (agent.tlName || 'APS') : (agent.tlId && !/^na$/i.test(agent.tlId) ? agent.tlId : (agent.tlName || 'Unknown'));
      // 🧍 FF direct rule (TL Name = APS / exclusions) — channel-specific, Settings se editable.
      agent.tlExcluded = FF.config.isDirectAgent(agent, 'ff');
      agent.directReason = agent.tlExcluded ? (FF.direct ? FF.direct.reason(agent, 'ff') : 'FF direct agent') : '';
      agent.isMaster = Boolean(agent.agentId) && agent.agentId === agent.tlId && /apna\s*paye?ment/i.test(agent.name);
      agent.activeCat = activeCategory(agent.lastActive);
      agent.inactiveDays = inactiveDays(agent.lastActive);
      agent.priority = prio(agent.agentPriority);
      agent.searchText = [agent.name, agent.agentId, agent.id, agent.gvIdFound, agent.tlName, agent.tlId, agent.tlMobile].join(' ').toLowerCase();
      agents.push(agent);
    }
    return agents;
  }
  function buildTlGroups(agents, includeExcluded) {
    const map = new Map();
    agents.forEach((agent) => {
      if (agent.tlExcluded && !includeExcluded) return;
      let g = map.get(agent.tlKey);
      if (!g) { g = { tlKey: agent.tlKey, tlId: agent.tlId, tlName: agent.tlName, tlMobile: agent.tlMobile, agents: [], week: [0, 0, 0, 0, 0, 0, 0], source: null, excluded: agent.tlExcluded }; map.set(agent.tlKey, g); }
      g.agents.push(agent);
      agent.week.forEach((v, i) => { g.week[i] += v; });
      if (!g.source || (g.source.tlCurTotal == null && agent.tlCurTotal != null)) g.source = agent;
      if (!g.tlName && agent.tlName) g.tlName = agent.tlName;
      if (!g.tlMobile && agent.tlMobile) g.tlMobile = agent.tlMobile;
    });
    const keys = ['tlStockVc4', 'tlStockNvc4', 'tlStockTotal', 'tlVc4Days', 'tlProjectedB', 'tlPriority', 'tlStockAlert', 'tlLastVc4', 'tlLastNvc4', 'tlLastTotal', 'tlLastAvg', 'tlCurVc4', 'tlCurNvc4', 'tlCurTotal', 'tlAvgVc4', 'tlAvgNvc4', 'tlAvgTotal', 'tlGrowth', 'tlGrowthNum', 'tlLastActive', 'tlStatus', 'tlProjected', 'tlNvc4Days', 'tlCommPriority', 'tlCommAlert'];
    return [...map.values()].map((g) => {
      keys.forEach((k) => { g[k] = g.source ? g.source[k] : null; });
      g.agentCount = g.agents.length; g.activeCount = g.agents.filter((a) => a.hasIssuance).length;
      g.weekTotal = g.week.reduce((a, b) => a + b, 0);
      g.agentCurTotal = U.sum(g.agents, (a) => a.curTotal); g.agentCurVc4 = U.sum(g.agents, (a) => a.curVc4); g.agentCurNvc4 = U.sum(g.agents, (a) => a.curNvc4);
      g.agentLastTotal = U.sum(g.agents, (a) => a.lastTotal); g.agentLastVc4 = U.sum(g.agents, (a) => a.lastVc4); g.agentLastNvc4 = U.sum(g.agents, (a) => a.lastNvc4);
      // REPORT has TL-level issuance columns too, but those are the same duplicated snapshot that
      // caused 965 to appear while the EIR click-through showed 971. Prefer EIR TL aggregates,
      // including explicit zero totals, and never touch the separate GV commission data.
      const exact = state.authoritative && state.authoritative.byTl.get(norm(g.tlName));
      const curExact = exact ? exact.cur : { VC4: g.agentCurVc4 || 0, VC20: 0, 'VC5+': Math.max(0, (g.agentCurNvc4 || 0) - 0), total: g.agentCurTotal || 0 };
      const lastExact = exact ? exact.last : { VC4: g.agentLastVc4 || 0, VC20: 0, 'VC5+': Math.max(0, (g.agentLastNvc4 || 0) - 0), total: g.agentLastTotal || 0 };
      g.tlCurVc4 = curExact.VC4 || 0; g.tlCurNvc4 = (curExact.VC20 || 0) + (curExact['VC5+'] || 0); g.tlCurTotal = curExact.total || 0;
      const fd = ffDays();
      g.tlAvgVc4 = g.tlCurVc4 / fd; g.tlAvgNvc4 = g.tlCurNvc4 / fd; g.tlAvgTotal = g.tlCurTotal / fd;
      g.tlProjected = U.projectMonthEnd(g.tlCurTotal, fd, curYmKey());
      g.tlLastVc4 = lastExact.VC4 || 0; g.tlLastNvc4 = (lastExact.VC20 || 0) + (lastExact['VC5+'] || 0); g.tlLastTotal = lastExact.total || 0;
      if (state.authoritative && state.authoritative.latest) {
        const lt = g.tlLastTotal || 0;
        g.tlGrowthNum = lt > 0 ? Math.round((g.tlProjected / lt - 1) * 100) : null;
        g.tlGrowth = g.tlGrowthNum === null ? '' : `${g.tlGrowthNum > 0 ? '▲ +' : g.tlGrowthNum < 0 ? '▼ ' : ''}${g.tlGrowthNum}%`;
        g.tlStatus = g.tlCurTotal <= 0 ? (lt > 0 ? '🔴 Inactive' : '⚪ No issuance') : lt <= 0 ? (FF.life && FF.life.status('ff', { tl: true, id: g.tlId, name: g.tlName }, { cur: g.tlCurTotal, last: lt }).k === 'back' ? '🔄 Came back' : '🆕 New') : g.tlGrowthNum >= GROWTH_HIGH ? '🚀 High Growth' : g.tlGrowthNum >= 0 ? '🟢 Growth' : '🔻 De-Growth';
      }
      g.todayActive = g.agents.filter((a) => a.activeCat === 'active').length;
      g.recentActive = g.agents.filter((a) => a.activeCat === 'active' || a.activeCat === 'inactive-3').length;
      g.highGrowthCount = g.agents.filter((a) => a.perfStatus === 'High Growth').length;
      g.deGrowthCount = g.agents.filter((a) => a.perfStatus === 'De-Growth').length;
      g.inactiveCount = g.agents.filter((a) => a.activeCat === 'inactive-month').length;
      g.priority = prio(g.tlPriority); g.commPriority = prio(g.tlCommPriority);
      g.searchText = [g.tlName, g.tlId, g.tlMobile].join(' ').toLowerCase();
      return g;
    });
  }
  async function ensureLoaded(opts) {
    // `{ light: true }` = public (bina login) employee Tag Request form ka raasta: sirf wahi 3
    // datasets jo agent ka naam/ID/TL/stock/issuance dete hain. Heavy `agentDailyClass` (agent ×
    // date × class) skip hota hai — uske bina bhi suggestions bilkul same aati hain.
    const light = !!(opts && opts.light);
    const lifeP = !light && FF.life ? FF.life.ready(4000) : null;
    const table = await S.need('report', light ? { only: true } : undefined);
    if (lifeP) await lifeP;
    if (light) {
      await Promise.allSettled([S.need('daily', { only: true }), S.need('agentClass', { only: true })]);
    } else {
      // REPORT can load quickly, but the page must not expose its duplicated issuance columns until
      // the canonical EIR daily ledger is available. Agent-class/day enrichments remain best effort.
      await S.need('daily');
      await Promise.allSettled([S.need('agentClass'), S.need('agentDailyClass')]);
    }
    if (state.agents.length && state.sourceTable === table) return;
    const rows = D.textRows(table);
    if (table.cols && table.cols.some((c) => /agent profile/i.test(c.label))) {
      rows.unshift(table.cols.map((c) => c.label || ''));
    } else if (table.headers > 0) {
      rows.unshift(table.cols.map((c) => c.label || ''));
    }
    let idx = -1;
    for (let i = 0; i < Math.min(rows.length, 8); i++) if (rows[i].some((cell) => /agent profile/i.test(cell))) { idx = i; break; }
    if (idx < 0) throw new Error('The REPORT tab header (Agent Profile Details…) was not found — did the sheet structure change?');
    resolveSchema(rows[idx], rows[idx + 1] || []);
    state.agents = buildAgents(rows, idx + 2);
    attachBins(state.agents, classBinsIndex()); // EIR 4-way bins (VC4/VC20/VC5+) per agent
    if (!state.agents.length) throw new Error('No agent row was found in REPORT.');
    state.allTlGroups = buildTlGroups(state.agents, false);
    state.sourceTable = table;
    state.loadedAt = Date.now();
  }
  function reset() { state.agents = []; state.sourceTable = null; state.allTlGroups = []; state.authoritative = null; state.authoritativeAt = 0; reconKey = null; }

  // ---- filters / kpis -------------------------------------------------------------
  // 🔠 v3.18 — TL filter ab MULTIPLE SELECT hai: ek saath kai TL (ya "Direct agents") chune ja sakte hain.
  // state.filters.tl string, array ya Set ho sakta hai — U.asValueSet normalise kar deta hai
  // (khaali = All TLs, isliye purane `filters.tl = ''` wale code bhi chalte hain).
  const tlSetOf = () => U.asValueSet(state.filters.tl);
  function applyFilters() {
    const f = state.filters, q = f.q.trim().toLowerCase();
    const tlSet = tlSetOf();
    const tlOk = (a) => !tlSet.size || [...tlSet].some((v) => (v === '__direct__' ? a.tlExcluded : a.tlKey === v || norm(a.tlName) === norm(v)));
    state.filtered = state.agents.filter((a) => !(q && !a.searchText.includes(q)) && tlOk(a) && !(f.status && (a.agentStatus || '(blank)') !== f.status) && !(f.active && a.activeCat !== f.active) && !(f.alert && (a.tlStockAlert || '(blank)') !== f.alert) && !(f.priority && a.priority !== f.priority) && !(f.tlPriority && prio(a.tlPriority) !== f.tlPriority) && !(f.commPriority && prio(a.tlCommPriority) !== f.commPriority) && !(f.hideZero && !a.hasIssuance));
    state.tlGroups = buildTlGroups(state.filtered, false);
    state.page = 1;
  }
  const filtersActive = () => { const f = state.filters; return Boolean(f.q || tlSetOf().size || f.status || f.active || f.alert || f.priority || f.tlPriority || f.commPriority || f.hideZero); };
  function countBy(list, getter) { const m = new Map(); list.forEach((i) => { const k = getter(i); m.set(k, (m.get(k) || 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1]); }
  function kpiData() {
    const list = state.filtered;
    const k = { agents: list.length, active: list.filter((a) => a.hasIssuance).length, curTotal: U.sum(list, (a) => a.curTotal), curVc4: U.sum(list, (a) => a.curVc4), curNvc4: U.sum(list, (a) => a.curNvc4), lastTotal: U.sum(list, (a) => a.lastTotal), lastVc4: U.sum(list, (a) => a.lastVc4), lastNvc4: U.sum(list, (a) => a.lastNvc4), projected: U.sum(list, (a) => a.curProjected), stockTotal: U.sum(list, (a) => a.stockTotal), stockVc4: U.sum(list, (a) => a.stockVc4), stockNvc4: U.sum(list, (a) => a.stockNvc4), wrongVrn: U.sum(list, (a) => a.wrongVrn), week: [0, 0, 0, 0, 0, 0, 0] };
    list.forEach((a) => a.week.forEach((v, i) => { k.week[i] += v; }));
    // With no people/status filter the daily EIR ledger is the exact source for the 7-day
    // overview. This is the path that prevents a REPORT day total such as 965 from disagreeing
    // with the 971 drill-down. Filtered agent views still use their row-level values.
    const fullScope = canUseAuthoritative() && list.length === state.agents.length && !filtersActive();
    if (fullScope) {
      const exactWeek = eirDays(state.authoritative);
      if (exactWeek) { k.week = exactWeek.values; }
      // Keep REPORT's displayed/basis day label (FF is T-1) while replacing only the numbers
      // with the exact EIR daily values; changing the label here would make run-rate count today.
      const byMonth = (ym) => state.authoritative.daily.filter((r) => r.ym === ym);
      const agg = (rows) => ({ total: U.sum(rows, (r) => r.n), vc4: U.sum(rows, (r) => r.group === 'VC4' ? r.n : 0), comm: U.sum(rows, (r) => r.group === 'VC4' ? 0 : r.n), vc20: U.sum(rows, (r) => r.group === 'VC20' ? r.n : 0), vc5p: U.sum(rows, (r) => r.group === 'VC5+' ? r.n : 0) });
      const exactCur = agg(byMonth(state.authoritative.cur)), exactLast = agg(byMonth(state.authoritative.last));
      // An explicit EIR zero is authoritative too; never let a REPORT snapshot reappear when
      // the ledger has no rows for a month or an agent was not present in the EIR grouping.
      k.curTotal = exactCur.total; k.curVc4 = exactCur.vc4; k.curNvc4 = exactCur.comm; k.curVc20 = exactCur.vc20; k.curVc5p = exactCur.vc5p;
      k.projected = U.projectMonthEnd(k.curTotal, ffDays(), state.authoritative.cur); k.exactSource = true;
      k.lastTotal = exactLast.total; k.lastVc4 = exactLast.vc4; k.lastNvc4 = exactLast.comm;
    }
    k.weekTotal = k.week.reduce((a, b) => a + b, 0); k.lastDay = k.week[6];
    k.growth = k.lastTotal > 0 ? (k.projected / k.lastTotal - 1) * 100 : null;
    k.dailyAvg = k.curTotal / ffDays();
    // EIR 4-way split (agentClass bins) — filtered lists use their people rows; full-scope
    // totals above are taken directly from the exact daily ledger.
    if (!k.exactSource) {
      k.curVc20 = U.sum(list, (a) => (a.curBins ? a.curBins.VC20 : 0));
      k.curVc5p = U.sum(list, (a) => (a.curBins ? a.curBins['VC5+'] : 0));
    }
    k.hasBins = list.some((a) => a.curBins) || !!k.exactSource;
    return k;
  }
  const binsFoot = (k) => (k.hasBins && (k.curVc20 || k.curVc5p)) ? ` · VC20 <b>${fmt(k.curVc20)}</b> · VC5+ <b>${fmt(k.curVc5p)}</b>` : '';
  function alertBuckets() {
    const groups = state.tlGroups;
    const isLow = (t) => /risk|critical|low stock|urgent|out of stock|reorder/i.test(clean(t)) && !/stock ok/i.test(clean(t));
    const isOver = (t) => /over ?stock|high stock/i.test(clean(t));
    const lowStock = groups.filter((g) => (g.tlCurTotal || 0) > 0 && (isLow(g.tlStockAlert) || (isLow(g.tlCommAlert) && (g.tlCurNvc4 || 0) > 0))).sort((a, b) => (a.tlVc4Days ?? 9999) - (b.tlVc4Days ?? 9999));
    const overStock = groups.filter((g) => isOver(g.tlStockAlert)).sort((a, b) => (b.tlVc4Days ?? 0) - (a.tlVc4Days ?? 0));
    const dropped = state.filtered.filter((a) => a.lastTotal > 0 && a.inactiveDays >= (FF.config.thresholds.inactiveDays || 3)).sort((a, b) => b.lastTotal - a.lastTotal);
    const highGrowth = state.filtered.filter((a) => a.perfStatus === 'High Growth').sort((a, b) => (b.growthAbs || 0) - (a.growthAbs || 0));
    const tlHigh = groups.filter((g) => /high growth/i.test(g.tlStatus || '')).sort((a, b) => (b.tlGrowthNum || 0) - (a.tlGrowthNum || 0));
    const tlDe = groups.filter((g) => /de-?growth/i.test(g.tlStatus || '')).sort((a, b) => (a.tlGrowthNum || 0) - (b.tlGrowthNum || 0));
    const deGrowth = state.filtered.filter((a) => /de-?growth/i.test(a.agentStatus || '')).sort((a, b) => (b.lastTotal - (b.curProjected || 0)) - (a.lastTotal - (a.curProjected || 0)));
    const wrongVrn = state.filtered.filter((a) => (a.wrongVrn || 0) > 0).sort((a, b) => b.wrongVrn - a.wrongVrn);
    const highPriority = state.filtered.filter((a) => a.priority === 'High').sort((a, b) => (a.agentStockDays ?? 9999) - (b.agentStockDays ?? 9999));
    return { highGrowth, tlHigh, tlDe, lowStock, overStock, dropped, deGrowth, wrongVrn, highPriority, total: lowStock.length + overStock.length + deGrowth.length + wrongVrn.length };
  }

  // ---- EIR class split (VC4 / VC20 / VC5+) for a name -------------------------------------------
  function classSplit(nameOrTl, isTl) {
    const rows = S.get('agentClass') || [];
    const daily = S.get('daily') || [];
    const latest = daily.length ? FF.model.latestDate(daily.filter(isFfReported)) : null;
    if (!latest) return null;
    const cur = U.ymKey(latest), last = U.prevMonthKey(cur);
    const key = norm(nameOrTl);
    const mine = rows.filter((r) => isFfEirRow(r) && (isTl ? norm(r.tlName) === key : norm(r.name) === key));
    if (!mine.length) return null;
    const agg = (ym) => { const o = { VC4: 0, VC20: 0, 'VC5+': 0, total: 0, repl: 0 }; mine.filter((r) => r.ym === ym).forEach((r) => { o[r.group] += r.n; o.total += r.n; if (r.type === 'REPLACEMENT') o.repl += r.n; }); return o; };
    return { cur, last, curS: agg(cur), lastS: agg(last), curLabel: U.labelYM(cur), lastLabel: U.labelYM(last), day: latest.getDate() };
  }
  const CLASS_DEFINE = '<div class="dim small" style="margin-top:8px"><b>VC4</b> = 4-wheeler (payable) · <b>VC20</b> / <b>VC5+</b> = bade commercial vehicles · <b>All Comm = VC20 + VC5+ (NVC4)</b></div>';
  function vsCommercialCard(title, cur, last, labels, note) {
    const lc = labels || { cur: state.months.cur, last: state.months.last };
    const split = cur.vc20 != null && cur.vc5p != null && last.vc20 != null && last.vc5p != null;
    const commOf = (x) => (x.vc20 || 0) + (x.vc5p || 0);
    const rows = split
      ? [['VC4', cur.vc4, last.vc4], ['VC20', cur.vc20, last.vc20], ['VC5+', cur.vc5p, last.vc5p], ['All Comm', commOf(cur), commOf(last)], ['Total', cur.total, last.total]]
      : [['VC4', cur.vc4, last.vc4], ['Commercial', cur.comm, last.comm], ['Total', cur.total, last.total]];
    const share = (v, t) => (t ? U.fmtPct((v / t) * 100, 0) : '—');
    const head = rows.map(([l]) => l);
    return `<div class="dsec"><h4>${title}</h4>${C.bars({ labels: head, height: 150, series: [{ name: lc.last, values: rows.map(([, , b]) => b), color: '#bfdbfe' }, { name: lc.cur, values: rows.map(([, a]) => a), color: '#2563eb' }], legendAlways: true })}
      <table class="tbl compact" style="margin-top:10px"><thead><tr><th></th><th class="num">${esc(lc.cur)}</th><th class="num">${esc(lc.last)}</th><th class="num">Growth</th><th class="num">Share (cur)</th></tr></thead><tbody>${rows.map(([l, a, b]) => `<tr><td><b>${l}</b></td><td class="num"><b>${fmt(a)}</b></td><td class="num">${fmt(b)}</td><td class="num">${U.deltaHtml(U.growth(a, b), { decimals: 0 })}</td><td class="num">${share(a, cur.total)}</td></tr>`).join('')}</tbody></table>${note ? `<div class="dim small" style="margin-top:6px">${note}</div>` : ''}${CLASS_DEFINE}</div>`;
  }
  // EIR agentClass se per-agent 4-way bins (cur + prev month) — classSplit ka bulk version.
  function classBinsIndex() {
    const rows = S.get('agentClass') || [];
    const daily = S.get('daily') || [];
    const latest = daily.length ? FF.model.latestDate(daily.filter(isFfReported)) : null;
    const out = { cur: null, last: null, map: new Map() };
    if (!latest || !rows.length) return out;
    out.cur = U.ymKey(latest); out.last = U.prevMonthKey(out.cur);
    const blank = () => ({ VC4: 0, VC20: 0, 'VC5+': 0, total: 0 });
    for (const r of rows.filter(isFfEirRow)) {
      const k = norm(r.name);
      if (!out.map.has(k)) out.map.set(k, { cur: blank(), last: blank() });
      const slot = r.ym === out.cur ? out.map.get(k).cur : r.ym === out.last ? out.map.get(k).last : null;
      if (!slot) continue;
      slot[r.group] = (slot[r.group] || 0) + r.n; slot.total += r.n;
    }
    return out;
  }
  function attachBins(agents, idx) {
    if (!idx || !idx.cur) return;
    for (const a of agents) {
      const b = idx.map.get(norm(a.name));
      a.curBins = b ? b.cur : null; a.lastBins = b ? b.last : null;
    }
  }

  // ---- table helpers ------------------------------------------------------------------
  const cellMain = (main, sub) => `<div class="cell-main" title="${esc(main)}">${esc(main || '—')}</div>${sub ? `<span class="cell-sub">${esc(sub)}</span>` : ''}`;
  const binSub = (b) => (b && (b.VC20 || b['VC5+'])) ? ` <small class="dim">V20 ${fmt(b.VC20)} · V5+ ${fmt(b['VC5+'])}</small>` : '';
  const tlLabel = (a) => (a.tlExcluded ? (FF.config.directLabel(a, 'ff')) : a.tlName);
  const AGENT_COLUMNS = () => [
    { key: 'name', label: 'Agent', sticky: true, sortValue: (a) => a.name, render: (a) => `${cellMain(a.name, a.agentId || a.id)}${a.isMaster ? '<span class="tag">Master</span>' : ''}` },
    { key: 'tlName', label: 'TL', sortValue: (a) => tlLabel(a), render: (a) => cellMain(tlLabel(a), a.tlExcluded ? '' : a.tlId) },
    { key: 'lastTotal', label: `${state.months.last.slice(0, 3)} total`, num: true, sortValue: (a) => a.lastTotal, render: (a) => `${fmt(a.lastTotal)} <small class="dim">${fmt(a.lastVc4)}/${fmt(a.lastNvc4)}</small>` },
    { key: 'curVc4', label: 'VC4', num: true, sortValue: (a) => a.curVc4, render: (a) => fmt(a.curVc4) },
    { key: 'curNvc4', label: 'Comm · V20/V5+', num: true, sortValue: (a) => a.curNvc4, render: (a) => `${fmt(a.curNvc4)}${binSub(a.curBins)}` },
    { key: 'curTotal', label: `${state.months.cur.slice(0, 3)} total`, num: true, strong: true, sortValue: (a) => a.curTotal, render: (a) => `<b>${fmt(a.curTotal)}</b>` },
    { key: 'curProjected', label: 'Projected', num: true, sortValue: (a) => a.curProjected, render: (a) => fmt(a.curProjected) },
    { key: 'avgTotal', label: 'Avg/day', num: true, sortValue: (a) => a.avgTotal, render: (a) => fmt(a.avgTotal, true) },
    { key: 'growth', label: 'Growth', num: true, sortValue: (a) => a.growthNum, render: (a) => trend(a.growth) },
    { key: 'weekTotal', label: '7 days', sortValue: (a) => a.weekTotal, render: (a) => `<span class="spark-wrap">${C.spark(a.week)}<b>${fmt(a.weekTotal)}</b></span>` },
    { key: 'activeDays', label: 'Active days', num: true, sortValue: (a) => a.activeDays, render: (a) => fmt(a.activeDays) },
    { key: 'lastActive', label: 'Last active', sortValue: (a) => a.inactiveDays, render: (a) => (a.life && a.life.k === 'idle' ? `<span title="${esc(a.life.text)}">${badge(a.life.n > 1 ? a.life.short : a.lastActive)}</span>` : badge(a.lastActive)) },
    { key: 'agentStatus', label: 'Status', sortValue: (a) => a.agentStatus, render: (a) => badge(a.agentStatus) },
    { key: 'stockTotal', label: 'Stock VC4 / Comm', num: true, sortValue: (a) => a.stockTotal, render: (a) => `<b>${fmt(a.stockVc4)}</b> <small class="dim">/ ${fmt(a.stockNvc4)}</small>` },
    { key: 'agentStockDays', label: 'Stock days', num: true, sortValue: (a) => a.agentStockDays, render: (a) => fmt(a.agentStockDays) },
    { key: 'agentPriority', label: 'Priority', sortValue: (a) => a.agentPriority, render: (a) => badge(a.agentPriority) },
    { key: 'wrongVrn', label: 'Wrong VRN', num: true, sortValue: (a) => a.wrongVrn, render: (a) => (a.wrongVrn ? `<span class="delta down">${fmt(a.wrongVrn)}</span>` : '<span class="dim">0</span>') },
    { key: 'biometric', label: 'Device', sortValue: (a) => a.biometric, render: (a) => badge(a.biometric) }
  ];
  const TL_COLUMNS = () => [
    { key: 'tlName', label: 'Team Leader', sticky: true, sortValue: (g) => g.tlName || g.tlKey, render: (g) => cellMain(g.tlName || g.tlKey, `${g.tlId || ''}${g.tlMobile && !/^na$/i.test(g.tlMobile) && canContacts() ? ` · ${g.tlMobile}` : ''}`) },
    { key: 'agentCount', label: 'Agents (active)', num: true, sortValue: (g) => g.agentCount, render: (g) => `<b>${g.agentCount}</b> <small class="dim">(${g.activeCount})</small>` },
    { key: 'todayActive', label: 'Active today / 3d / inactive', num: true, sortValue: (g) => g.todayActive, render: (g) => `<b>${g.todayActive}</b> <small class="dim">/ ${g.recentActive} / ${g.inactiveCount}</small>` },
    { key: 'growthSplit', label: '🚀 High / 🔻 De-growth', num: true, sortValue: (g) => g.highGrowthCount - g.deGrowthCount, render: (g) => `<span class="delta up">${g.highGrowthCount}</span> <span class="dim">/</span> <span class="delta down">${g.deGrowthCount}</span>` },
    { key: 'tlLastTotal', label: `${state.months.last.slice(0, 3)} total`, num: true, sortValue: (g) => g.tlLastTotal, render: (g) => `${fmt(g.tlLastTotal)} <small class="dim">${fmt(g.tlLastVc4)}/${fmt(g.tlLastNvc4)}</small>` },
    { key: 'tlCurVc4', label: 'VC4', num: true, sortValue: (g) => g.tlCurVc4, render: (g) => fmt(g.tlCurVc4) },
    { key: 'tlCurNvc4', label: 'Commercial', num: true, sortValue: (g) => g.tlCurNvc4, render: (g) => fmt(g.tlCurNvc4) },
    { key: 'tlCurTotal', label: `${state.months.cur.slice(0, 3)} total`, num: true, sortValue: (g) => g.tlCurTotal, render: (g) => `<b>${fmt(g.tlCurTotal)}</b>` },
    { key: 'tlAvgTotal', label: 'Avg/day', num: true, sortValue: (g) => g.tlAvgTotal, render: (g) => fmt(g.tlAvgTotal, true) },
    { key: 'tlProjected', label: 'Projected', num: true, sortValue: (g) => g.tlProjected, render: (g) => fmt(g.tlProjected) },
    { key: 'tlGrowth', label: 'Growth', num: true, sortValue: (g) => g.tlGrowthNum, render: (g) => trend(g.tlGrowth) },
    { key: 'tlStatus', label: 'TL status', sortValue: (g) => g.tlStatus, render: (g) => badge(g.tlStatus) },
    { key: 'weekTotal', label: '7 days (agents)', sortValue: (g) => g.weekTotal, render: (g) => `<span class="spark-wrap">${C.spark(g.week, '#f59e0b')}<b>${fmt(g.weekTotal)}</b></span>` },
    { key: 'tlStockVc4', label: 'Stock VC4 / Comm', num: true, sortValue: (g) => g.tlStockVc4, render: (g) => `<b>${fmt(g.tlStockVc4)}</b> <small class="dim">/ ${fmt(g.tlStockNvc4)}</small>` },
    { key: 'tlVc4Days', label: 'VC4 stock days', num: true, sortValue: (g) => g.tlVc4Days, render: (g) => fmt(g.tlVc4Days) },
    { key: 'tlPriority', label: 'Priority (VC4)', sortValue: (g) => g.tlPriority, render: (g) => badge(g.tlPriority) },
    { key: 'tlStockAlert', label: 'Alert (VC4)', sortValue: (g) => g.tlStockAlert, render: (g) => badge(g.tlStockAlert) },
    { key: 'tlNvc4Days', label: 'Comm stock days', num: true, sortValue: (g) => g.tlNvc4Days, render: (g) => fmt(g.tlNvc4Days) },
    { key: 'tlCommPriority', label: 'Priority (Comm)', sortValue: (g) => g.tlCommPriority, render: (g) => badge(g.tlCommPriority) },
    { key: 'tlCommAlert', label: 'Alert (Comm)', sortValue: (g) => g.tlCommAlert, render: (g) => badge(g.tlCommAlert) }
  ];
  function sortList(list, columns, s) {
    const col = columns.find((c) => c.key === s.key) || columns[0];
    const dir = s.dir === 'asc' ? 1 : -1;
    return [...list].sort((a, b) => {
      const va = col.sortValue(a), vb = col.sortValue(b);
      const na = va === null || va === undefined || va === '', nb = vb === null || vb === undefined || vb === '';
      if (na && nb) return 0; if (na) return 1; if (nb) return -1;
      if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
      return String(va).localeCompare(String(vb), undefined, { numeric: true, sensitivity: 'base' }) * dir;
    });
  }
  function tableHtml(columns, list, s, rowAttr) {
    return `<table class="tbl sticky-first"><thead><tr>${columns.map((c) => `<th class="sortable ${c.num ? 'num' : ''} ${s.key === c.key ? 'sorted' : ''}" data-sort="${c.key}"><span>${esc(c.label)}</span>${s.key === c.key ? `<i>${s.dir === 'asc' ? '▲' : '▼'}</i>` : ''}</th>`).join('')}</tr></thead>
      <tbody>${list.length ? list.map((item) => `<tr ${rowAttr(item)}>${columns.map((c) => `<td class="${c.num ? 'num' : ''}">${c.render(item)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${columns.length}" class="empty">No match. Clear the filters and check.</td></tr>`}</tbody></table>`;
  }

  // ---- share texts ----------------------------------------------------------------------
  const sig = () => (FF.config.contacts.signature ? `— ${FF.config.contacts.signature}` : '');
  function agentText(a) {
    const cs = classSplit(a.name, false);
    return [`*${FF.config.brand} – Agent Report – ${a.name}*`, `ID ${a.agentId || '—'} · TL ${tlLabel(a) || '—'}`, `${state.months.cur} MTD: *${fmt(a.curTotal)}* (VC4 ${fmt(a.curVc4)} | Commercial ${fmt(a.curNvc4)})`, `${state.months.last}: ${fmt(a.lastTotal)} (VC4 ${fmt(a.lastVc4)} | Commercial ${fmt(a.lastNvc4)}) · Growth ${stripEmoji(a.growth) || '—'}`, cs ? `Class split ${cs.curLabel}: VC4 ${fmt(cs.curS.VC4)} · VC20 ${fmt(cs.curS.VC20)} · VC5+ ${fmt(cs.curS['VC5+'])}` : '', `Projected: ${fmt(a.curProjected)} · Avg/day ${fmt(a.avgTotal, true)} · Active days ${fmt(a.activeDays)}`, `Last 7 days: ${a.week.join(', ')} (total ${fmt(a.weekTotal)})`, `Status: ${stripEmoji(a.agentStatus) || '—'} · ${stripEmoji(a.lastActive) || '—'}`, `Stock: VC4 ${fmt(a.stockVc4)} · Commercial ${fmt(a.stockNvc4)} · Total ${fmt(a.stockTotal)} · ${fmt(a.agentStockDays)} days · Priority ${a.priority || '—'}`, a.wrongVrn ? `Wrong VRN: ${fmt(a.wrongVrn)}` : '', sig()].filter(Boolean).join('\n');
  }
  function tlText(g) {
    const agents = [...g.agents].sort((a, b) => b.curTotal - a.curTotal);
    const cs = classSplit(g.tlName, true);
    return [`*${FF.config.brand} – TL Report – ${g.tlName || g.tlKey}*`, `Agents: ${g.agentCount} (${g.activeCount} active)`, `${state.months.cur} MTD: *${fmt(g.tlCurTotal)}* (VC4 ${fmt(g.tlCurVc4)} | Commercial ${fmt(g.tlCurNvc4)}) · ${fmt(g.tlAvgTotal, true)}/day`, `${state.months.last}: ${fmt(g.tlLastTotal)} (VC4 ${fmt(g.tlLastVc4)} | Commercial ${fmt(g.tlLastNvc4)}) · Growth ${stripEmoji(g.tlGrowth) || '—'}`, cs ? `Class split ${cs.curLabel}: VC4 ${fmt(cs.curS.VC4)} · VC20 ${fmt(cs.curS.VC20)} · VC5+ ${fmt(cs.curS['VC5+'])} · All Comm ${fmt(cs.curS.VC20 + cs.curS['VC5+'])}` : '', `Projected: ${fmt(g.tlProjected)} · Status ${stripEmoji(g.tlStatus) || '—'}`, `Stock: VC4 ${fmt(g.tlStockVc4)} (${fmt(g.tlVc4Days)} days · ${stripEmoji(g.tlStockAlert) || '—'} · priority ${g.priority || '—'}) · Commercial ${fmt(g.tlStockNvc4)} (${fmt(g.tlNvc4Days)} days · priority ${g.commPriority || '—'})`, '', '*Top agents*', ...agents.slice(0, 5).map((a, i) => `${i + 1}. ${a.name} – ${fmt(a.curTotal)}`), agents.filter((a) => !a.hasIssuance).length ? `Inactive this month: ${agents.filter((a) => !a.hasIssuance).length}` : '', sig()].filter(Boolean).join('\n');
  }
  function shareButtons(text, subject, phone) {
    if (!FF.auth.can('share')) return '';
    const p = phone && canContacts() ? U.phoneDigits(phone) : '';
    const team = U.phoneDigits(FF.config.contacts.teamWhatsapp);
    return `${p ? `<button class="btn small" data-share="wa" data-phone="${esc(p)}" data-text="${esc(text)}">📲 WhatsApp TL</button>` : ''}<button class="btn small" data-share="wa" data-phone="${esc(team)}" data-text="${esc(text)}">📲 WhatsApp${team ? ' team' : ''}</button>${FF.config.contacts.teamGroupLink ? `<a class="btn small" href="${esc(FF.config.contacts.teamGroupLink)}" target="_blank" rel="noopener">👥 Group</a>` : ''}<button class="btn small" data-share="mail" data-subject="${esc(subject)}" data-text="${esc(text)}">✉️ Email</button><button class="btn small" data-share="copy" data-text="${esc(text)}">📋 Copy</button>`;
  }

  // ---- drawer content -------------------------------------------------------------------
  function valueHtml(col, agent) {
    const raw = clean(agent.raw[col.index]);
    if (col.type === 'badge') return badge(raw);
    if (col.type === 'pct') return trend(raw);
    if (col.type === 'num') return `<b>${fmt(raw, /avg|\/ day/i.test(col.label) && !/days/i.test(col.label))}</b>`;
    return `<b>${esc(raw || '—')}</b>`;
  }
  function dailyClassBreakdown(agent) {
    const today = U.dateKey(new Date());
    const rows = (S.get('agentDailyClass') || []).filter((r) => r.channel === 'First Forward' && r.dateKey === today
      && ((agent.agentId && r.id === agent.agentId) || norm(r.name) === norm(agent.name)));
    const byClass = new Map();
    for (const r of rows) {
      const cls = r.cls || 'Unknown class';
      const n = Number(r.n) || 0;
      const item = byClass.get(cls) || { total: 0, issuance: 0, replacement: 0, detail: new Map() };
      item.total += n;
      const kind = /replacement/i.test(r.type || '') ? 'replacement' : 'issuance';
      item[kind] += n;
      const detail = `${String(r.type || 'ISSUANCE').toUpperCase()} · ${r.vrnType || 'tag type not set'}`;
      item.detail.set(detail, (item.detail.get(detail) || 0) + n);
      byClass.set(cls, item);
    }
    if (!byClass.size) return `<div class="dsec"><h4>🏅 Today’s class-wise tags · ${esc(today)}</h4><p class="dim small">No tag row was found in EIR for this agent today.</p></div>`;
    const rowsHtml = [...byClass.entries()].sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true })).map(([cls, v]) => `<tr><td><b>${esc(cls)}</b></td><td class="num"><b>${fmt(v.total)}</b></td><td class="num">${fmt(v.issuance)}</td><td class="num">${fmt(v.replacement)}</td><td>${[...v.detail.entries()].sort((a, b) => b[1] - a[1]).map(([label, n]) => `<span class="today-tag-detail">${esc(label)} · <b>${fmt(n)}</b></span>`).join(' ')}</td></tr>`).join('');
    return `<div class="dsec"><h4>🏅 Today’s class-wise tags · ${esc(today)} <span class="count green">${fmt(U.sum([...byClass.values()], (r) => r.total))}</span></h4><div class="table-wrap"><table class="tbl compact"><thead><tr><th>Class</th><th class="num">Tags</th><th class="num">Issuance</th><th class="num">Replacement</th><th>Tag / VRN type</th></tr></thead><tbody>${rowsHtml}</tbody></table></div></div>`;
  }
  /** 📅 Run-rate basis — FF ka data kal aata hai (aaj−1 din par ginna) · GV live hai (aaj ka din). */
  function basis(ch) { return (U.channelBasis ? U.channelBasis(ch || 'ff') : (U.reportBasis ? U.reportBasis() : { day: U.runRateDays(), days: U.runRateDays(), label: '', shortLabel: '', back: 1 })); }
  const basisLine = (ch, b) => (U.basisText ? U.basisText(ch, b) : 'Data till kal');
  function performanceDispatchHtml(agent) {
    if (FF.config.feat && FF.config.feat('dispatchPlan') === false) return '';
    const days = U.suggestDays();
    const b = basis(), ym = monthKeyOf();
    const vc4 = U.dispatchCalc({ cur: agent.curVc4, last: agent.lastVc4, stock: agent.stockVc4, days, elapsed: b.days });
    const comm = U.dispatchCalc({ cur: agent.curNvc4, last: agent.lastNvc4, stock: agent.stockNvc4, days, elapsed: b.days });
    const all = U.dispatchCalc({ cur: agent.curTotal, last: agent.lastTotal, stock: agent.stockTotal, days, elapsed: b.days });
    const direct = !!agent.tlExcluded;
    const projVc4 = U.projectMonthEnd(agent.curVc4, b.days, ym), projComm = U.projectMonthEnd(agent.curNvc4, b.days, ym);
    const row = (label, calc) => `<div class="pf-dispatch-row"><b>${label}</b><span class="pf-dispatch-after"><small>After stock</small><b class="sug-chip">${fmt(calc.net)}</b></span><span class="pf-dispatch-gross"><small>Without subtracting stock</small><b class="sug-chip wo">${fmt(calc.gross)}</b></span></div>`;
    return `<div class="dsec pf-dispatch-card"><h4>🚚 ${direct ? 'Suggested tag quantity' : 'Suggested dispatch quantity'} · ${fmt(days)} days</h4><p class="dim small">📅 ${esc(basisLine('ff', b))} — isliye run-rate = issue ÷ <b>${fmt(b.days)} din</b> × ${fmt(days)} din${direct ? ' · Direct agent stock is not dispatched' : ''}</p><div class="pf-dispatch-head"><span>Class</span><span>After stock</span><span class="pf-dispatch-gross-label">Without subtracting stock</span></div>${row('VC4', vc4)}${row('Commercial', comm)}
      <div class="dgrid" style="margin-top:8px">
        <div class="drow"><span>Run-rate VC4 / Comm (÷ ${fmt(b.days)} din)</span><b>${fmt(vc4.rate, true)} · ${fmt(comm.rate, true)}/day</b></div>
        <div class="drow"><span>Expected month-end</span><b>VC4 ${fmt(projVc4)} · Comm ${fmt(projComm)}${agent.curProjected ? ` <small class="dim">(sheet ${fmt(agent.curProjected)})</small>` : ''}</b></div>
        <div class="drow"><span>Cover (all tags)</span><b>${all.cover != null ? `${fmt(all.cover, true)} din` : '—'}</b></div>
      </div></div>`;
  }
  /** 👥 TL drawer ka suggested dispatch — TL stock + TL run-rate par (data till kal). */
  function tlDispatchHtml(group) {
    if (FF.config.feat && FF.config.feat('dispatchPlan') === false) return '';
    const days = U.suggestDays(), b = basis();
    const curVc4 = group.tlCurVc4 || 0, curComm = group.tlCurNvc4 || 0, curTotal = group.tlCurTotal || 0;
    const stockTotal = group.tlStockTotal != null ? group.tlStockTotal : U.sum(group.agents, (a) => a.stockTotal);
    const vc4 = U.dispatchCalc({ cur: curVc4, last: group.tlLastVc4, stock: group.tlStockVc4, days, elapsed: b.days });
    const comm = U.dispatchCalc({ cur: curComm, last: group.tlLastNvc4, stock: group.tlStockNvc4, days, elapsed: b.days });
    const all = U.dispatchCalc({ cur: curTotal, last: group.tlLastTotal, stock: stockTotal, days, elapsed: b.days });
    const ym = monthKeyOf();
    const row = (label, calc, strong) => `<div class="pf-dispatch-row ${strong ? 'pf-dispatch-row-total' : ''}"><b>${label}</b><span class="pf-dispatch-after"><small>After stock</small><b class="sug-chip">${fmt(calc.net)}</b></span><span class="pf-dispatch-gross"><small>Without subtracting stock</small><b class="sug-chip wo">${fmt(calc.gross)}</b></span></div>`;
    const agentSum = U.sum(group.agents, (a) => Math.max(0, Math.ceil((a.curVc4 / b.days) * days - a.stockVc4)));
    const agentSumComm = U.sum(group.agents, (a) => Math.max(0, Math.ceil((a.curNvc4 / b.days) * days - a.stockNvc4)));
    return `<div class="dsec pf-dispatch-card"><h4>Suggested dispatch quantity · TL level · ${fmt(days)} days</h4><p class="dim small">📅 ${esc(basisLine('ff', b))} — isliye TL run-rate = TL issue ÷ <b>${fmt(b.days)} din</b> × ${fmt(days)} days. "After stock" subtracts the TL stock, "Without subtracting stock" does not.</p><div class="pf-dispatch-head"><span>Class</span><span>After stock</span><span class="pf-dispatch-gross-label">Without subtracting stock</span></div>${row('VC4', vc4)}${row('Commercial', comm)}${row('All tags', all, true)}
      <div class="dgrid" style="margin-top:8px">
        <div class="drow"><span>Run-rate VC4 · Comm · Total (÷ ${fmt(b.days)} din)</span><b>${fmt(vc4.rate, true)} · ${fmt(comm.rate, true)} · ${fmt(all.rate, true)}/day</b></div>
        <div class="drow"><span>Expected month-end</span><b>${fmt(U.projectMonthEnd(curTotal, b.days, ym))}${group.tlProjected ? ` <small class="dim">(sheet ${fmt(group.tlProjected)})</small>` : ''}</b></div>
        <div class="drow"><span>Agents ka jod (VC4 · Comm)</span><b>${fmt(agentSum)} · ${fmt(agentSumComm)} <small class="dim">agent stock ke baad</small></b></div>
        <div class="drow"><span>Cover (all tags)</span><b>${all.cover != null ? `${fmt(all.cover, true)} din` : '—'}</b></div>
      </div></div>`;
  }
  /** Current month key (state.months.cur ek label hai, asli ym EIR se). */
  function monthKeyOf() {
    try {
      const daily = S.get('daily') || [];
      const latest = daily.length ? FF.model.latestDate(daily.filter(isFfReported)) : null;
      if (latest) return U.ymKey(latest);
    } catch { /* ignore */ }
    return U.channelBasis ? U.channelBasis('ff').ym : U.reportYm();
  }
  /** 📦 Cover kab khatam hoga — stock ÷ run-rate = din, aaj se us din ka date. */
  function stockOutDate(stock, rate) {
    if (!(rate > 0) || !(stock > 0)) return null;
    const days = stock / rate;
    if (!Number.isFinite(days) || days > 400) return null;             // 400 din+ = "kitne months", date bekaar
    const d = new Date(); d.setDate(d.getDate() + Math.floor(days));
    return { days, date: d, key: U.dateKey(d), label: `${U.dateKey(d)} (${U.weekday(d)})`, far: days > 60 };
  }
  /** 📉 "Where is the growth coming from" — VC4 vs Commercial vs Total + aage kitna aur. */
  function growthBreakdownHtml(rows, title) {
    if (!rows || !rows.length) return '';
    const body = rows.map((r) => `<tr><td><b>${esc(r.label)}</b></td><td class="num">${fmt(r.last)}</td><td class="num"><b>${fmt(r.cur)}</b></td><td class="num">${U.pctHtml(U.growth(r.cur, r.last), { decimals: 0 })}</td><td class="num">${r.growth === null || r.growth === undefined ? '<span class="dim">—</span>' : U.pctHtml(r.growth, { decimals: 0 })}</td><td class="num"><b>${fmt(r.expected)}</b></td><td class="num">${r.share === null || r.share === undefined ? '—' : U.fmtPct(r.share, 0)}</td></tr>`).join('');
    return `<section class="dsec"><h4>📈 ${esc(title)}</h4><p class="dim small">"Calculated" = totals se nikal kar (data till ${esc((rows[0] || {}).till || '')}) · "Sheet" = the own % of the REPORT tab · "Expected" = run-rate × days of the month.</p>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th></th><th class="num">${esc(state.months.last)}</th><th class="num">${esc(state.months.cur)}</th><th class="num">Calculated</th><th class="num">Sheet</th><th class="num">Expected month-end</th><th class="num">Share</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
  }
  /** Agent ke liye growth rows (VC4 / Commercial / Total). */
  function agentGrowthRows(agent, b) {
    const ym = monthKeyOf(), mk = (label, cur, last, sheet) => ({ label, cur, last, expected: U.projectMonthEnd(cur, b.days, ym), growth: sheet === null || sheet === undefined ? null : pct(sheet), share: U.pctOf(cur, agent.curTotal) });
    return [mk('VC4', agent.curVc4 || 0, agent.lastVc4 || 0, null), mk('Commercial', agent.curNvc4 || 0, agent.lastNvc4 || 0, null), mk('Total', agent.curTotal || 0, agent.lastTotal || 0, pct(agent.growth))]
      .map((r) => ({ ...r, till: b.shortLabel }));
  }
  /** TL ke liye growth rows — TL row se (agents ka jod fallback). */
  function tlGrowthRows(group, b) {
    const ym = monthKeyOf();
    const sumA = (k) => U.sum(group.agents, (a) => a[k]);
    const pick = (k) => (group[k] != null ? group[k] : sumA(k));
    const mk = (label, cur, last, sheet) => ({ label, cur, last, expected: U.projectMonthEnd(cur, b.days, ym), growth: sheet === null || sheet === undefined ? null : pct(sheet), share: U.pctOf(cur, pick('tlCurTotal')), till: b.shortLabel });
    return [mk('VC4', pick('tlCurVc4') || 0, pick('tlLastVc4') || 0, null), mk('Commercial', pick('tlCurNvc4') || 0, pick('tlLastNvc4') || 0, null), mk('Total', pick('tlCurTotal') || 0, pick('tlLastTotal') || 0, pct(group.tlGrowth))];
  }
  /** 📤 Dispatch-ready ka WhatsApp text (TL ke sabhi agents ka sug qty + stock + cover). */
  function dispatchReadyText(group) {
    const days = U.suggestDays(), b = basis();
    const rows = [...group.agents].map((a) => {
      const sv = Math.max(0, Math.ceil((a.curVc4 / b.days) * days - a.stockVc4));
      const sc = Math.max(0, Math.ceil((a.curNvc4 / b.days) * days - a.stockNvc4));
      const so = stockOutDate(a.stockTotal, (a.curTotal || 0) / b.days);
      return { a, sv, sc, so };
    }).sort((x, y) => (y.sv + y.sc) - (x.sv + x.sc));
    const totV = U.sum(rows, (r) => r.sv), totC = U.sum(rows, (r) => r.sc);
    const need = rows.filter((r) => r.sv + r.sc > 0);
    const out = [`*🚚 ${group.tlName || group.tlKey} — dispatch ready (${fmt(days)} din)*`, `Data till ${b.shortLabel} · run-rate = issue ÷ ${b.days} days (today data arrives tomorrow)`, ''];
    out.push('Agent | VC4 sug | Comm sug | Total | Stock | Stock khatam');
    need.forEach((r) => out.push(`${r.a.name} | ${fmt(r.sv)} | ${fmt(r.sc)} | ${fmt(r.sv + r.sc)} | ${fmt(r.a.stockTotal)} | ${r.so ? r.so.key : '—'}`));
    out.push('', `*TL total: VC4 ${fmt(totV)} · Comm ${fmt(totC)} · All ${fmt(totV + totC)}*`, `${fmt(need.length)} of ${fmt(rows.length)} agents need dispatch`);
    return out.join('\n');
  }
  /** 🚚📦 Dispatch-ready — TL ke har agent ka sug qty + stock + cover + stock-khatam date. */
  function dispatchReadyHtml(group) {
    const days = U.suggestDays(), b = basis();
    const rows = [...group.agents].map((a) => {
      const rateV = a.curVc4 / b.days, rateC = a.curNvc4 / b.days;
      const sugV = Math.max(0, Math.ceil(rateV * days - a.stockVc4));
      const sugC = Math.max(0, Math.ceil(rateC * days - a.stockNvc4));
      const so = stockOutDate(a.stockTotal, (a.curTotal || 0) / b.days);
      return { a, sugV, sugC, sug: sugV + sugC, rateV, rateC, so, daysLeft: so ? so.days : null };
    }).sort((x, y) => (y.sug - x.sug) || (x.daysLeft === null ? 1e9 : x.daysLeft) - (y.daysLeft === null ? 1e9 : y.daysLeft));
    const totV = U.sum(rows, (r) => r.sugV), totC = U.sum(rows, (r) => r.sugC);
    const needy = rows.filter((r) => r.sug > 0);
    const line = (r) => `<tr class="clickable" data-agent="${r.a.__row}"><td>${cellMain(r.a.name, r.a.agentId)}${r.a.isMaster ? '<span class="tag">Master</span>' : ''}</td>
      <td>${r.a.stockVc4 ? badge(r.a.agentPriority) : '<span class="dim">—</span>'}</td>
      <td class="num">${fmt(r.rateV, true)}</td><td class="num">${fmt(r.rateC, true)}</td>
      <td class="num">${fmt(r.a.stockVc4)}</td><td class="num">${fmt(r.a.stockNvc4)}</td>
      <td class="num"><b class="sug-chip">${fmt(r.sugV)}</b></td><td class="num"><b class="sug-chip">${fmt(r.sugC)}</b></td>
      <td class="num"><b>${fmt(r.sug)}</b></td>
      <td class="num">${r.so ? `<span class="badge ${r.so.far ? 'amber' : r.so.days < 7 ? 'red' : 'green'}">${r.so.far ? `${fmt(r.so.days / 30, true)} months` : esc(r.so.label)}</span>` : '<span class="dim">—</span>'}</td></tr>`;
    const txt = [`*🚚 ${esc(group.tlName || group.tlKey)} — dispatch ready (${fmt(days)} din)*`, `Basis: data till ${b.shortLabel} · run-rate = issue ÷ ${b.days} days (today data arrives tomorrow)`, '', `Agent | VC4 sug | Comm sug | Total | Stock | Cover-out`];
    rows.filter((r) => r.sug > 0).forEach((r) => txt.push(`${r.a.name} | ${fmt(r.sugV)} | ${fmt(r.sugC)} | ${fmt(r.sug)} | ${fmt(r.a.stockTotal)} | ${r.so ? r.so.key : '—'}`));
    txt.push('', `TL total: VC4 ${fmt(totV)} · Comm ${fmt(totC)} · All ${fmt(totV + totC)}`);
    return `<div class="dsec"><h4>🚚📦 Dispatch ready · ${fmt(days)} din <span class="count green">${fmt(needy.length)}/${fmt(rows.length)} agents need</span></h4>
      <p class="dim small">Computed by subtracting each agent own stock. "Stock out" = the date the cover of that agent runs out.</p>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Agent</th><th>Priority</th><th class="num">VC4/day</th><th class="num">Comm/day</th><th class="num">VC4 stock</th><th class="num">Comm stock</th><th class="num">Sug. VC4</th><th class="num">Sug. Comm</th><th class="num">Total</th><th class="num">Stock khatam</th></tr></thead><tbody>${rows.map(line).join('')}</tbody><tfoot><tr class="row-total"><td colspan="6">TL total</td><td class="num">${fmt(totV)}</td><td class="num">${fmt(totC)}</td><td class="num">${fmt(totV + totC)}</td><td></td></tr></tfoot></table></div>
      <div class="dgrid" style="margin-top:8px">
        <div class="drow"><span>Send immediately (Cover &lt; 7 days)</span><b>${fmt(rows.filter((r) => r.daysLeft !== null && r.daysLeft < 7).length)} agents</b></div>
        <div class="drow"><span>Cover 7–15 din</span><b>${fmt(rows.filter((r) => r.daysLeft !== null && r.daysLeft >= 7 && r.daysLeft < 15).length)} agents</b></div>
        <div class="drow"><span>Total dispatch (net)</span><b>${fmt(totV + totC)} tags</b></div>
      </div>
      <div class="btn-row" style="margin-top:8px"><button class="btn small" data-pf-share-wa="${esc(group.tlName || group.tlKey)}">📲 WhatsApp</button><button class="btn small" data-pf-share-csv="${esc(group.tlName || group.tlKey)}">⬇ CSV</button></div></div>`;
  }
  /** 📉 TL de-growth list — jinka expected month-end pichle month se peeche gir raha ho. */
  function deGrowthListHtml(b) {
    const ym = monthKeyOf();
    const list = state.tlGroups.map((g) => {
      const exp = U.projectMonthEnd(g.tlCurTotal, b.days, ym);
      const gGrowth = U.growth(exp, g.tlLastTotal);
      return { g, exp, gGrowth, gap: (g.tlLastTotal || 0) - exp };
    }).filter((x) => x.gGrowth !== null && x.gGrowth < 0)
      .sort((a, c) => a.gGrowth - c.gGrowth)
      .slice(0, 12);
    if (!list.length) return '<div class="dsec"><h4>📉 De-growth TLs</h4><p class="dim small">No TL expected month-end is falling behind last month 🎉</p></div>';
    return `<div class="dsec"><h4>📉 De-growth TLs <span class="count red">${fmt(list.length)}</span></h4><p class="dim small">Expected month-end (data till ${esc(b.shortLabel)}) vs ${esc(state.months.last)}.</p>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>TL</th><th class="num">${esc(state.months.last)}</th><th class="num">${esc(state.months.cur)} MTD</th><th class="num">Expected</th><th class="num">Growth</th><th class="num">Gap</th><th class="num">Stock</th><th></th></tr></thead><tbody>
      ${list.map((x) => `<tr class="clickable" data-tl="${esc(x.g.tlKey)}"><td><b>${esc(x.g.tlName || x.g.tlKey)}</b><small class="cell-sub">${fmt(x.g.agentCount)} agents</small></td><td class="num">${fmt(x.g.tlLastTotal)}</td><td class="num">${fmt(x.g.tlCurTotal)}</td><td class="num"><b>${fmt(x.exp)}</b></td><td class="num">${U.pctHtml(x.gGrowth, { decimals: 0 })}</td><td class="num">${U.deltaHtml(-x.gap, { decimals: 0 })}</td><td class="num">${fmt(x.g.tlStockTotal)}</td><td><button class="btn tiny" data-tl="${esc(x.g.tlKey)}">🔎</button></td></tr>`).join('')}
      </tbody></table></div></div>`;
  }
  function openAgent(rowIndex) {
    const agent = state.agents.find((a) => a.__row === rowIndex);
    if (!agent) return;
    const row = (label, html, title) => `<div class="drow"><span title="${esc(title || '')}">${esc(label)}</span>${html}</div>`;
    const cs = classSplit(agent.name, false);
    const b = basis();
    const ymCur = monthKeyOf(), ymLast = U.prevMonthKey(ymCur);
    const projT1 = U.projectMonthEnd(agent.curTotal, b.days, ymCur);
    const agSpec = `agent=${encodeURIComponent(agent.name)}&agentId=${encodeURIComponent(agent.agentId || '')}`;
    // Issuance totals, class split and drill-down all share the EIR-authoritative aggregate now.
    // REPORT is retained only for operational fields and its percentage/status metadata.
    const eirNote = `Both the issuance total and the class split <b>EIR</b> come from the same authoritative ledger · operational run-rate basis ${esc(b.shortLabel || b.label)} lasts until.`;
    const summary = `<div class="dsec"><div class="dkpis">
        <div class="dkpi kpi-clickable" data-kpi="src=ff&scope=mtd&ym=${esc(ymCur)}&${agSpec}&title=${encodeURIComponent(`${agent.name} · ${state.months.cur} MTD`)}" title="Click to drill down into ${esc(agent.name)} ${esc(state.months.cur)} MTD"><small>${esc(state.months.cur)} MTD</small><b>${fmt(agent.curTotal)}</b><span>VC4 ${fmt(agent.curVc4)} · Comm ${fmt(agent.curNvc4)} · till ${esc(b.shortLabel || b.label)}</span></div>
        <div class="dkpi kpi-clickable" data-kpi="src=ff&scope=month&ym=${esc(ymLast)}&${agSpec}&title=${encodeURIComponent(`${agent.name} · ${state.months.last}`)}" title="Click to drill down into ${esc(agent.name)} ${esc(state.months.last)}"><small>${esc(state.months.last)}</small><b>${fmt(agent.lastTotal)}</b><span>VC4 ${fmt(agent.lastVc4)} · Comm ${fmt(agent.lastNvc4)}</span></div>
        <div class="dkpi kpi-clickable" data-kpi="src=ff&scope=mtd&ym=${esc(ymCur)}&${agSpec}&title=${encodeURIComponent(`${agent.name} · Growth`)}" title="Click to drill down into ${esc(agent.name)} Growth"><small>Growth</small><b>${trend(agent.growth)}</b><span>till ${esc(b.shortLabel || b.label)} · today data arrives tomorrow</span></div>
        <div class="dkpi kpi-clickable" data-kpi="src=ff&scope=mtd&ym=${esc(ymCur)}&${agSpec}&title=${encodeURIComponent(`${agent.name} · Expected month-end`)}" title="Click to drill down into ${esc(agent.name)} Expected month-end"><small>Expected month-end</small><b>${fmt(projT1)}</b><span>sheet ${fmt(agent.curProjected)} · ${fmt(agent.avgTotal, true)}/day (÷ ${fmt(b.days)} din)</span></div>
        <div class="dkpi kpi-clickable" data-kpi="src=ff&scope=stock&${agSpec}&title=${encodeURIComponent(`${agent.name} · Stock`)}" title="Click to drill down into ${esc(agent.name)} Stock"><small>Stock</small><b>${fmt(agent.stockTotal)}</b><span>VC4 ${fmt(agent.stockVc4)} · ${fmt(agent.agentStockDays)} days</span></div>
      </div><div class="badge-row">${badge(agent.agentStatus)}${badge(agent.lastActive)}${agent.agentPriority ? `<span class="dim small">Priority</span>${badge(agent.agentPriority)}` : ''}${agent.biometric ? `<span class="dim small">Device</span>${badge(agent.biometric)}` : ''}</div></div>`;
    const compare = cs
      ? vsCommercialCard(`⚖️ Class split · ${esc(cs.lastLabel)} → ${esc(cs.curLabel)} (till ${cs.day})`, { vc4: cs.curS.VC4, vc20: cs.curS.VC20, vc5p: cs.curS['VC5+'], comm: cs.curS.VC20 + cs.curS['VC5+'], total: cs.curS.total }, { vc4: cs.lastS.VC4, vc20: cs.lastS.VC20, vc5p: cs.lastS['VC5+'], comm: cs.lastS.VC20 + cs.lastS['VC5+'], total: cs.lastS.total }, { cur: cs.curLabel, last: cs.lastLabel }, `Replacement (EIR): ${esc(cs.curLabel)} <b>${fmt(cs.curS.repl)}</b> · ${esc(cs.lastLabel)} ${fmt(cs.lastS.repl)}<br>${eirNote}`)
      : vsCommercialCard(`⚖️ VC4 vs Commercial · ${esc(state.months.last)} → ${esc(state.months.cur)}`, { vc4: agent.curVc4, comm: agent.curNvc4, total: agent.curTotal }, { vc4: agent.lastVc4, comm: agent.lastNvc4, total: agent.lastTotal });
    const classCard = dailyClassBreakdown(agent);
    const growthCard = growthBreakdownHtml(agentGrowthRows(agent, b), `Where is the growth coming from · ${agent.name}`);
    const stockClasses = ['stockVc4', 'stockC1', 'stockC2', 'stockC3', 'stockC4', 'stockC5'].map((k) => ({ label: state.columns[k].label, value: agent[k] || 0 })).filter((x) => x.value > 0);
    const stockCard = `<div class="dsec"><h4>📦 Stock in hand · ${fmt(agent.stockTotal)} <small class="dim">(VC4 ${fmt(agent.stockVc4)} · Commercial ${fmt(agent.stockNvc4)})</small></h4>${stockClasses.length ? C.bars({ labels: stockClasses.map((x) => x.label), height: 130, series: [{ name: 'Stock', values: stockClasses.map((x) => x.value), color: '#14b8a6' }] }) : '<div class="dim">No stock</div>'}<div class="dgrid" style="margin-top:8px">${row('Stock days (VC4)', `<b>${fmt(agent.agentStockDays)}</b>`)}${row('Priority', badge(agent.agentPriority))}${row('Daily avg', `<b>${fmt(agent.agentAvg, true)}</b>`)}</div></div>`;
    const sections = state.sections.filter((s) => !['profile', 'stock'].includes(s.key)).map((section) => {
      if (section.key === 'week') {
        return `<div class="dsec"><h4>📅 ${esc(section.title)} · total ${fmt(agent.weekTotal)}</h4>${C.bars({ labels: state.dayLabels, height: 130, series: [{ name: 'Issued', values: agent.week, color: '#2563eb' }] })}<div class="dgrid" style="margin-top:8px">${row(section.cols[0].label, `<b>${fmt(agent.activeDays)}</b>`)}</div></div>`;
      }
      return `<details class="dsec collapsible"><summary>${esc(section.title)}</summary><div class="dgrid">${section.cols.map((col) => row(col.label, valueHtml(col, agent), `Sheet column ${col.letter}`)).join('')}</div></details>`;
    }).join('');
    const text = agentText(agent);
    const dlBtns = FF.auth.can('export') ? `<button class="btn small" data-drawer-csv>⬇ CSV</button><button class="btn small" data-drawer-pdf>📄 PDF</button>` : '';
    // 🧑‍💼 v3.42 — unified 360 board ka wahi hissa jo GV drawer me hai: hero (status + TL naam/ID/mobile),
    // TL ke saath class-wise issuance & stock, TL ke sab agents (stock + last/current) aur per-agent dispatch.
    const board = FF.agentBoard ? FF.agentBoard.sections({ kind: 'ff-agent', name: agent.name, sub: agent.agentId || agent.id || '' }) : null;
    const boardParts = board && !board.missing ? [board.hero, board.tlBlock, board.classBlock, board.teamBlock, board.matrixBlock, board.dispatchBlock].filter(Boolean).map((h) => `<div class="ab-wrap ab-ff">${h}</div>`).join('') : '';
    FF.app.openDrawer({ kicker: agent.isMaster ? 'Master account' : 'Agent', title: agent.name || agent.agentId || '—', sub: `ID ${esc(agent.agentId || '—')} · TL ${esc(tlLabel(agent) || '—')}${mobileHtml(agent.tlMobile)}`, actions: `${dlBtns}${shareButtons(text, `Agent report · ${agent.name}`, agent.tlMobile)}<a class="btn small" href="#/stock?agent=${encodeURIComponent(agent.name)}">📦 Stock</a><a class="btn small" href="#/trend?agent=${encodeURIComponent(agent.name)}">📈 Trend</a>`, body: boardParts + summary + growthCard + compare + classCard + performanceDispatchHtml(agent) + stockCard + sections, age: { kind: 'agent', key: agent.id || agent.agentId || agent.name, keys: [agent.agentId, agent.name].filter(Boolean), ch: 'ff', title: agent.name } });
  }
  function openTl(tlKey) {
    const group = state.allTlGroups.find((g) => g.tlKey === tlKey || norm(g.tlName) === norm(tlKey)) || buildTlGroups(state.agents.filter((a) => a.tlKey === tlKey || norm(a.tlName) === norm(tlKey)), true)[0];
    if (!group) return;
    const row = (label, html) => `<div class="drow"><span>${label}</span>${html}</div>`;
    const agents = [...group.agents].sort((a, b) => b.curTotal - a.curTotal);
    const cs = classSplit(group.tlName, true);
    const b = basis();
    const ymCur = monthKeyOf(), ymLast = U.prevMonthKey(ymCur);
    const projT1 = U.projectMonthEnd(group.tlCurTotal, b.days, ymCur);
    const tlNameVal = group.tlName || group.tlKey;
    const tlSpec = `tl=${encodeURIComponent(tlNameVal)}`;
    // Issuance totals, class split and drill-down all share the EIR-authoritative aggregate now.
    // REPORT is retained only for operational fields and its percentage/status metadata.
    const eirNote = `Both the issuance total and the class split <b>EIR</b> come from the same authoritative ledger · operational run-rate basis ${esc(b.shortLabel || b.label)} lasts until.`;
    const growthKpi = `<div class="dkpi kpi-clickable" data-kpi="src=ff&scope=mtd&ym=${esc(ymCur)}&${tlSpec}&title=${encodeURIComponent(`TL ${tlNameVal} · Growth`)}" title="Click to drill down into TL ${esc(tlNameVal)} Growth"><small>Growth</small><b>${trend(group.tlGrowth)}</b><span>till ${esc(b.shortLabel || b.label)} · today data arrives tomorrow</span></div>`;
    const body = `<div class="dsec"><div class="dkpis">
        <div class="dkpi kpi-clickable" data-kpi="src=ff&scope=mtd&ym=${esc(ymCur)}&${tlSpec}&title=${encodeURIComponent(`TL ${tlNameVal} · ${state.months.cur} MTD`)}" title="Click to drill down into TL ${esc(tlNameVal)} ${esc(state.months.cur)} MTD"><small>${esc(state.months.cur)} MTD</small><b>${fmt(group.tlCurTotal)}</b><span>VC4 ${fmt(group.tlCurVc4)} · Comm ${fmt(group.tlCurNvc4)} · till ${esc(b.shortLabel || b.label)}</span></div>
        <div class="dkpi kpi-clickable" data-kpi="src=ff&scope=month&ym=${esc(ymLast)}&${tlSpec}&title=${encodeURIComponent(`TL ${tlNameVal} · ${state.months.last}`)}" title="Click to drill down into TL ${esc(tlNameVal)} ${esc(state.months.last)}"><small>${esc(state.months.last)}</small><b>${fmt(group.tlLastTotal)}</b><span>VC4 ${fmt(group.tlLastVc4)} · Comm ${fmt(group.tlLastNvc4)}</span></div>
        ${growthKpi}
        <div class="dkpi kpi-clickable" data-kpi="src=ff&scope=mtd&ym=${esc(ymCur)}&${tlSpec}&title=${encodeURIComponent(`TL ${tlNameVal} · Expected month-end`)}" title="Click to drill down into TL ${esc(tlNameVal)} Expected month-end"><small>Expected month-end</small><b>${fmt(projT1)}</b><span>sheet ${fmt(group.tlProjected)} · ${fmt(group.tlAvgTotal, true)}/day (÷ ${fmt(b.days)} din)</span></div>
        <div class="dkpi kpi-clickable" data-kpi="src=ff&scope=people&${tlSpec}&title=${encodeURIComponent(`TL ${tlNameVal} · Agents`)}" title="Click to drill down into TL ${esc(tlNameVal)} Agents"><small>Agents</small><b>${group.agentCount}</b><span>${group.activeCount} active · ${group.agentCount - group.activeCount} inactive</span></div>
      </div><div class="badge-row">${badge(group.tlStatus)}${badge(group.tlLastActive)}<span class="dim small">VC4</span>${badge(group.tlPriority)}${badge(group.tlStockAlert)}<span class="dim small">Comm</span>${badge(group.tlCommPriority)}${badge(group.tlCommAlert)}</div></div>
      ${tlDispatchHtml(group)}
      ${cs
        ? vsCommercialCard(`⚖️ Class split · ${esc(cs.lastLabel)} → ${esc(cs.curLabel)} (till ${cs.day})`, { vc4: cs.curS.VC4, vc20: cs.curS.VC20, vc5p: cs.curS['VC5+'], comm: cs.curS.VC20 + cs.curS['VC5+'], total: cs.curS.total }, { vc4: cs.lastS.VC4, vc20: cs.lastS.VC20, vc5p: cs.lastS['VC5+'], comm: cs.lastS.VC20 + cs.lastS['VC5+'], total: cs.lastS.total }, { cur: cs.curLabel, last: cs.lastLabel }, `Replacement (EIR): ${esc(cs.curLabel)} <b>${fmt(cs.curS.repl)}</b> · ${esc(cs.lastLabel)} ${fmt(cs.lastS.repl)}<br>${eirNote}`)
        : vsCommercialCard(`⚖️ VC4 vs Commercial · ${esc(state.months.last)} → ${esc(state.months.cur)}`, { vc4: group.tlCurVc4 || 0, comm: group.tlCurNvc4 || 0, total: group.tlCurTotal || 0 }, { vc4: group.tlLastVc4 || 0, comm: group.tlLastNvc4 || 0, total: group.tlLastTotal || 0 })}
      ${growthBreakdownHtml(tlGrowthRows(group, b), `Where is the growth coming from · ${group.tlName || group.tlKey}`)}
      ${dispatchReadyHtml(group)}
      <div class="dsec"><h4>📅 Last 7 days (agents) · ${fmt(group.weekTotal)}</h4>${C.bars({ labels: state.dayLabels, height: 130, series: [{ name: 'Issued', values: group.week, color: '#f59e0b' }] })}</div>
      <div class="dsec"><h4>📦 Stock & dispatch</h4><div class="dgrid">${row('Stock VC4', `<b>${fmt(group.tlStockVc4)}</b>`)}${row('Stock Commercial', `<b>${fmt(group.tlStockNvc4)}</b>`)}${row('Stock total', `<b>${fmt(group.tlStockTotal)}</b>`)}${row('VC4 stock days', `<b>${fmt(group.tlVc4Days)}</b>`)}${row('Alert (VC4)', badge(group.tlStockAlert))}${row('Priority (VC4)', badge(group.tlPriority))}${row('Comm stock days', `<b>${fmt(group.tlNvc4Days)}</b>`)}${row('Alert (Comm)', badge(group.tlCommAlert))}${row('Priority (Comm)', badge(group.tlCommPriority))}</div></div>
      <div class="dsec"><h4>🧑‍💼 Agents (${agents.length})</h4><div class="table-wrap"><table class="tbl compact"><thead><tr><th>Agent</th><th class="num">${esc(state.months.cur.slice(0, 3))}</th><th class="num">VC4</th><th class="num">Comm · V20/V5+</th><th class="num">7d</th><th>Last active</th><th>Status</th><th>Priority</th></tr></thead><tbody>${agents.map((a) => `<tr data-agent="${a.__row}" class="clickable"><td>${cellMain(a.name, a.agentId)}</td><td class="num"><b>${fmt(a.curTotal)}</b></td><td class="num">${fmt(a.curVc4)}</td><td class="num">${fmt(a.curNvc4)}${binSub(a.curBins)}</td><td class="num">${fmt(a.weekTotal)}</td><td>${badge(a.lastActive)}</td><td>${badge(a.agentStatus)}</td><td>${badge(a.agentPriority)}</td></tr>`).join('')}</tbody><tfoot><tr class="row-total"><td><b>Grand Total (${agents.length})</b></td><td class="num"><b>${fmt(U.sum(agents, (a) => a.curTotal))}</b></td><td class="num"><b>${fmt(U.sum(agents, (a) => a.curVc4))}</b></td><td class="num"><b>${fmt(U.sum(agents, (a) => a.curNvc4))}</b></td><td class="num"><b>${fmt(U.sum(agents, (a) => a.weekTotal))}</b></td><td colspan="3"></td></tr></tfoot></table></div></div>`;
    const text = tlText(group);
    const dlBtns = FF.auth.can('export') ? `<button class="btn small" data-drawer-csv>⬇ CSV</button><button class="btn small" data-drawer-pdf>📄 PDF</button>` : '';
    // 🧑‍💼 v3.42 — TL 360 board: TL ka apna + agents ka stock (own + agents = TL total), class-wise
    // issuance/stock, har agent ka last/MTD/growth/stock aur per-agent dispatch — GV drawer jaisa hi format.
    const board = FF.agentBoard ? FF.agentBoard.sections({ kind: 'ff-tl', name: group.tlName || group.tlKey, sub: group.tlId || '' }) : null;
    const boardParts = board && !board.missing ? [board.hero, board.classBlock, board.teamBlock, board.matrixBlock, board.dispatchBlock].filter(Boolean).map((h) => `<div class="ab-wrap ab-ff">${h}</div>`).join('') : '';
    FF.app.openDrawer({ kicker: 'Team Leader', title: group.tlName || group.tlKey, sub: `ID ${esc(group.tlId || group.tlKey)}${mobileHtml(group.tlMobile)} · ${group.agentCount} agents · ${group.activeCount} active`, actions: `${dlBtns}${shareButtons(text, `TL report · ${group.tlName || group.tlKey}`, group.tlMobile)}<a class="btn small" href="#/stock?tl=${encodeURIComponent(group.tlName || '')}">📦 Stock</a><a class="btn small" href="#/trend?tl=${encodeURIComponent(group.tlName || '')}">📈 Trend</a>`, body: boardParts + body, age: { kind: 'tl', key: group.tlName || group.tlKey, ch: 'ff', title: group.tlName || group.tlKey } });
  }

  // ---- views ----------------------------------------------------------------------------
  function renderKpis(el) {
    const k = kpiData(), al = alertBuckets();
    // v3.31 — har card ka drill-down EXACT wahi data: month = YYYY-MM (pehle "September" jaata tha → NaN / 0),
    // filters lage ho to agents ki wahi list jinse card ka number bana.
    const ymKey = curYmKey();
    const f = state.filters || {};
    const narrowed = !!(f.q || f.status || f.active || f.alert || f.priority || f.tlPriority || f.commPriority || f.hideZero);
    const tlPart = f.tl ? `&tl=${encodeURIComponent(f.tl)}` : '';
    const issuedSpec = narrowed ? 'src=ff&scope=list&list=perf.agents' : `src=ff&scope=mtd&ym=${ymKey}${tlPart}`;
    el.innerHTML = `<div class="kpi-grid six">
      <div class="kpi g8 kpi-attn" data-kpi="src=ff&scope=list&list=perf.attention"><div class="kpi-top"><span class="kpi-title">Needs attention</span><span class="kpi-icon">🚨</span></div><div class="kpi-value">${fmt(al.total)}</div><div class="kpi-foot">TL stock <b>${al.lowStock.length + al.overStock.length}</b> · De-growth <b>${al.deGrowth.length}</b> · High priority <b>${al.highPriority.length}</b></div></div>
      <div class="kpi g1" data-kpi="src=ff&scope=list&list=perf.agents"><div class="kpi-top"><span class="kpi-title">Agents</span><span class="kpi-icon">🧑‍💼</span></div><div class="kpi-value">${fmt(k.agents)}</div><div class="kpi-foot">Issued this month <b>${fmt(k.active)}</b> · none <b>${fmt(k.agents - k.active)}</b></div></div>
      <div class="kpi g2" data-kpi="${esc(issuedSpec)}"><div class="kpi-top"><span class="kpi-title">${esc(state.months.cur)} issued</span><span class="kpi-icon">🏷️</span></div><div class="kpi-value">${fmt(k.curTotal)}</div><div class="kpi-foot">VC4 <b>${fmt(k.curVc4)}</b> · Comm <b>${fmt(k.curNvc4)}</b>${binsFoot(k)}${k.dailyAvg !== null ? ` · <b>${fmt(k.dailyAvg, true)}</b>/day` : ''}</div></div>
      <div class="kpi g6" data-kpi="${esc(issuedSpec)}"><div class="kpi-top"><span class="kpi-title">Projected vs ${esc(state.months.last)}</span><span class="kpi-icon">🎯</span></div><div class="kpi-value">${fmt(k.projected)}</div><div class="kpi-foot">${esc(state.months.last)} <b>${fmt(k.lastTotal)}</b> · ${U.deltaHtml(k.growth, { decimals: 0 })}</div></div>
      <div class="kpi g5" data-kpi="src=ff&scope=day${state.dayLabels[6] && U.parseDayLabel && U.parseDayLabel(state.dayLabels[6]) ? `&date=${U.dateKey(U.parseDayLabel(state.dayLabels[6]))}` : ''}${tlPart}"><div class="kpi-top"><span class="kpi-title">${esc(state.dayLabels[6] || 'Last day')}</span><span class="kpi-icon">⚡</span></div><div class="kpi-value">${fmt(k.lastDay)}</div><div class="kpi-foot">7-day <b>${fmt(k.weekTotal)}</b> · avg <b>${fmt(k.weekTotal / 7, true)}</b>/day</div></div>
      <div class="kpi g9" data-kpi="src=ff&scope=stockreport"><div class="kpi-top"><span class="kpi-title">Stock in field</span><span class="kpi-icon">📦</span></div><div class="kpi-value">${fmt(k.stockTotal)}</div><div class="kpi-foot">VC4 <b>${fmt(k.stockVc4)}</b> · Comm <b>${fmt(k.stockNvc4)}</b></div></div>
    </div>`;
  }
  function chipBar() {
    const f = state.filters;
    const P = ['High', 'Medium', 'Low'];
    const cnt = (fn) => state.agents.filter(fn).length;
    const tlCnt = (fn) => state.allTlGroups.filter(fn).length;
    const chip = (key, value, label, count, cls) => `<button class="chip ${cls || ''} ${f[key] === value ? 'on' : ''}" data-chip="${key}" data-value="${esc(value)}">${label} <b>${fmt(count)}</b></button>`;
    const statuses = countBy(state.agents, (a) => a.agentStatus || '(blank)').filter(([v]) => v !== '(blank)').slice(0, 7);
    return `<div class="chip-groups">
      <div class="chip-group"><span class="chip-label">Agent priority</span>${P.map((p) => chip('priority', p, `${p === 'High' ? '🔴' : p === 'Medium' ? '🟡' : '🟢'} ${p}`, cnt((a) => a.priority === p), p.toLowerCase())).join('')}</div>
      <div class="chip-group"><span class="chip-label">TL priority · VC4</span>${P.map((p) => chip('tlPriority', p, `${p === 'High' ? '🔴' : p === 'Medium' ? '🟡' : '🟢'} ${p}`, tlCnt((g) => g.priority === p), p.toLowerCase())).join('')}</div>
      <div class="chip-group"><span class="chip-label">TL priority · Commercial</span>${P.map((p) => chip('commPriority', p, `${p === 'High' ? '🔴' : p === 'Medium' ? '🟡' : '🟢'} ${p}`, tlCnt((g) => g.commPriority === p), p.toLowerCase())).join('')}</div>
      <div class="chip-group"><span class="chip-label">Status</span>${statuses.map(([v, c]) => chip('status', v, `<span class="badge ${tone(v)}">${esc({ 'No issuance': 'None in 2 months', Inactive: 'Stopped this month' }[stripEmoji(v)] || stripEmoji(v))}</span>`, c)).join('')}</div>
      <div class="chip-group"><span class="chip-label">Last issued</span>${[['active', `🟢 Issued on ${esc(state.dayLabels[6] || 'the last day')}`], ['inactive-3', '🟡 1–3 days ago'], ['inactive-7', '🟠 4–7 days ago'], ['inactive-8', '🔴 8+ days ago'], ['inactive-month', '⚫ None this month']].map(([v, l]) => chip('active', v, l, cnt((a) => a.activeCat === v))).join('')}</div>
    </div>`;
  }
  function distList(entries, total, filterKey) {
    if (!entries.length) return '<div class="empty">No data</div>';
    return `<div class="dist">${entries.map(([label, count, valueOverride]) => {
      const value = valueOverride !== undefined ? valueOverride : label;
      const active = state.filters[filterKey] === value;
      return `<div class="dist-row ${active ? 'on' : ''}" data-chip="${filterKey}" data-value="${esc(value)}"><div class="dist-head">${badge(label)}<b>${fmt(count)}</b></div><div class="hbar-track"><div class="hbar-fill ${tone(label)}" style="width:${total ? (count / total) * 100 : 0}%"></div></div></div>`;
    }).join('')}</div>`;
  }
  // ---- 🏅 Weekly badges + shareable rank card (features.badges) --------------------------------
  const badgesOn = () => !FF.config.feat || FF.config.feat('badges') !== false;
  const streakOf = (w) => { let s = 0; for (let i = (w || []).length - 1; i >= 0; i--) { if ((w[i] || 0) > 0) s++; else break; } return s; };
  const badgeAgents = () => [...state.filtered].sort((a, b) => (b.weekTotal || 0) - (a.weekTotal || 0));
  const badgeTls = () => [...state.tlGroups].sort((a, b) => (b.weekTotal || 0) - (a.weekTotal || 0));
  function badgesSection() {
    const medals = ['🥇', '🥈', '🥉'];
    const topA = badgeAgents().slice(0, 3).filter((a) => (a.weekTotal || 0) > 0);
    const topT = badgeTls().slice(0, 3).filter((g) => (g.weekTotal || 0) > 0);
    if (!topA.length && !topT.length) return '';
    const row = (g, i, kind) => {
      const name = kind === 'tl' ? (g.tlName || g.tlKey) : g.name;
      const st = streakOf(g.week);
      return `<div class="badge-row"><span class="badge-medal">${medals[i]}</span>
        <span class="badge-name"><b>${esc(name)}</b><small>${kind === 'tl' ? 'TL' : (tlLabel(g) || 'Agent')} · ${state.dayLabels[0] || ''} → ${state.dayLabels[6] || ''}</small></span>
        <span class="badge-stats"><b>${fmt(g.weekTotal)}</b><small>${st ? `🔥 ${st} din streak` : '—'}</small></span>
        <button class="btn small" data-rc="${badgeList(kind).indexOf(g)}" data-rc-kind="${kind}" title="Shareable PNG image (WhatsApp status)">🎴 Rank card</button></div>`;
    };
    return `<section class="card badges-card"><div class="card-head"><h3>🏅 Weekly badges <span class="dim">· last 7 days</span></h3>
      <div class="card-right dim small">🥇 agent + TL podium · image ek click me</div></div>
      <div class="card-body badge-grid">
        <div><h4 class="badge-h">🧑‍💼 Agents</h4>${topA.length ? topA.map((a, i) => row(a, i, 'agent')).join('') : '<p class="dim small">koi no data</p>'}</div>
        <div><h4 class="badge-h">👥 TLs</h4>${topT.length ? topT.map((g, i) => row(g, i, 'tl')).join('') : '<p class="dim small">koi no data</p>'}</div>
      </div></section>`;
  }
  function shareRankCard(idx, kind) {
    const list = badgeList(kind);
    const g = list[idx];
    if (!g) return U.toast('No data found for the rank card', 'err');
    const name = kind === 'tl' ? (g.tlName || g.tlKey) : g.name;
    const total = g.weekTotal || 0;
    const st = streakOf(g.week);
    const medal = ['🥇', '🥈', '🥉'][idx] || `#${idx + 1}`;
    const cv = document.createElement('canvas');
    cv.width = 720; cv.height = 720;
    const x = cv.getContext('2d');
    const accent = (FF.config.theme && FF.config.theme.accent) || '#2563eb';
    const grad = x.createLinearGradient(0, 0, 720, 720);
    grad.addColorStop(0, accent); grad.addColorStop(1, '#0f172a');
    x.fillStyle = grad; x.fillRect(0, 0, 720, 720);
    x.globalAlpha = 0.1; x.fillStyle = '#fff';
    x.beginPath(); x.arc(640, 90, 160, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(70, 660, 130, 0, Math.PI * 2); x.fill();
    x.globalAlpha = 1;
    x.textAlign = 'left';
    x.font = '72px "Segoe UI Emoji", "Noto Color Emoji", serif';
    x.fillText(kind === 'tl' ? (idx < 3 ? medal : '👥') : (idx < 3 ? medal : '🧑‍💼'), 52, 128);
    x.fillStyle = 'rgba(255,255,255,.85)';
    x.font = '600 20px system-ui, sans-serif';
    x.fillText(`WEEKLY RANK CARD · LAST 7 DAYS · ${kind === 'tl' ? 'TEAM LEADER' : 'AGENT'}`, 52, 178);
    x.fillStyle = '#fff';
    x.font = '800 46px system-ui, sans-serif';
    const nm = String(name || '').length > 17 ? `${String(name).slice(0, 16)}…` : String(name);
    x.fillText(nm, 52, 244);
    x.textAlign = 'right';
    x.fillStyle = '#fde047';
    x.font = '900 130px system-ui, sans-serif';
    x.fillText(`#${idx + 1}`, 668, 260);
    x.textAlign = 'left';
    // stats boxes
    const box = (bx, big, small) => {
      x.fillStyle = 'rgba(255,255,255,.14)';
      x.beginPath(); x.roundRect ? x.roundRect(bx, 320, 280, 150, 18) : x.rect(bx, 320, 280, 150); x.fill();
      x.fillStyle = '#fff'; x.font = '800 56px system-ui, sans-serif';
      x.fillText(String(big), bx + 22, 400);
      x.fillStyle = 'rgba(255,255,255,.8)'; x.font = '500 19px system-ui, sans-serif';
      x.fillText(small, bx + 22, 440);
    };
    box(52, total, 'Tags issued (7 din)');
    box(360, `${st}🔥`, 'Din ki streak');
    x.fillStyle = 'rgba(255,255,255,.9)';
    x.font = '600 24px system-ui, sans-serif';
    x.fillText(`Issued per day (avg): ${total ? (total / 7).toFixed(1) : 0}`, 52, 540);
    x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 2;
    x.beginPath(); x.moveTo(52, 570); x.lineTo(668, 570); x.stroke();
    x.font = '700 30px system-ui, sans-serif'; x.fillStyle = '#fff';
    x.fillText(FF.config.brand || 'Dashboard', 52, 626);
    x.font = '500 18px system-ui, sans-serif'; x.fillStyle = 'rgba(255,255,255,.75)';
    x.fillText(new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) + ' · keep going 💪', 52, 664);
    cv.toBlob((blob) => {
      if (!blob) return U.toast('The image was not created', 'err');
      U.downloadBlob(`rank-card-${U.slug(name)}-w${U.stamp()}.png`, blob);
      U.toast('🎴 Rank card ready — post it to WhatsApp status', 'ok');
      if (FF.notifications && FF.notifications.logClick) FF.notifications.logClick('Rank card', `${name} · #${idx + 1}`);
    }, 'image/png');
  }
  function badgeList(kind) { return kind === 'tl' ? badgeTls() : badgeAgents(); }

  // Filtered agents ki EIR (agentClass) 4-way aggregate — overview ⚖️ card ke liye.
  function classAggFiltered() {
    const rows = S.get('agentClass') || [];
    const daily = S.get('daily') || [];
    const latest = daily.length ? FF.model.latestDate(daily.filter(isFfReported)) : null;
    if (!latest || !rows.length) return null;
    const names = new Set(state.filtered.map((a) => norm(a.name)));
    if (!names.size) return null;
    const cur = U.ymKey(latest), last = U.prevMonthKey(cur);
    const blank = () => ({ VC4: 0, VC20: 0, 'VC5+': 0, total: 0 });
    const c = blank(), l = blank();
    for (const r of rows.filter(isFfEirRow)) {
      if (!names.has(norm(r.name))) continue;
      const slot = r.ym === cur ? c : r.ym === last ? l : null;
      if (!slot) continue;
      slot[r.group] = (slot[r.group] || 0) + r.n; slot.total += r.n;
    }
    return { cur, last, curS: c, lastS: l, curLabel: U.labelYM(cur), lastLabel: U.labelYM(last), day: latest.getDate() };
  }
  function renderOverview(el) {
    const badgesHtml = badgesOn() ? badgesSection() : '';
    const k = kpiData();
    const topN = FF.config.thresholds.topN || 10;
    const topAgents = [...state.filtered].sort((a, b) => b.curTotal - a.curTotal).slice(0, topN);
    const topTls = [...state.tlGroups].sort((a, b) => (b.tlCurTotal || 0) - (a.tlCurTotal || 0)).slice(0, topN);
    const activity = [['active', 'Active'], ['inactive-3', 'Inactive 1–3 days'], ['inactive-7', 'Inactive 4–7 days'], ['inactive-8', 'Inactive 8+ days'], ['inactive-month', 'Inactive in month'], ['notfound', 'Not found'], ['other', 'Other']].map(([key, label]) => [label, state.filtered.filter((a) => a.activeCat === key).length, key]).filter((r) => r[1] > 0);
    const shareCur = k.curTotal ? (k.curVc4 / k.curTotal) * 100 : 0, shareLast = k.lastTotal ? (k.lastVc4 / k.lastTotal) * 100 : 0;
    const agg = classAggFiltered(); // EIR 4-way (VC4 / VC20 / VC5+ / All Comm)
    const aggTitle = agg ? `⚖️ Class split · ${esc(agg.lastLabel)} → ${esc(agg.curLabel)}` : `⚖️ VC4 vs Commercial · ${esc(state.months.last)} → ${esc(state.months.cur)}`;
    const aggShare = agg
      ? `${U.fmtPct(agg.lastS.total ? (agg.lastS.VC4 / agg.lastS.total) * 100 : 0, 0)} → ${U.fmtPct(agg.curS.total ? (agg.curS.VC4 / agg.curS.total) * 100 : 0, 0)}`
      : `${U.fmtPct(shareLast, 0)} → ${U.fmtPct(shareCur, 0)}`;
    const aggRows = agg
      ? [['VC4', agg.curS.VC4, agg.lastS.VC4], ['VC20', agg.curS.VC20, agg.lastS.VC20], ['VC5+', agg.curS['VC5+'], agg.lastS['VC5+']], ['All Comm', agg.curS.VC20 + agg.curS['VC5+'], agg.lastS.VC20 + agg.lastS['VC5+']], ['Total', agg.curS.total, agg.lastS.total]]
      : [];
    const aggTable = agg
      ? `<table class="tbl compact"><thead><tr><th></th><th class="num">${esc(agg.curLabel)}</th><th class="num">${esc(agg.lastLabel)}</th><th class="num">Growth</th><th class="num">Share (cur)</th></tr></thead><tbody>
              ${aggRows.map(([l, a, b]) => `<tr><td><b>${l}</b></td><td class="num"><b>${fmt(a)}</b></td><td class="num">${fmt(b)}</td><td class="num">${U.deltaHtml(U.growth(a, b), { decimals: 0 })}</td><td class="num">${agg.curS.total ? U.fmtPct((a / agg.curS.total) * 100, 0) : '—'}</td></tr>`).join('')}
              <tr><td>Per day (MTD)</td>${aggRows.map(([, a]) => `<td class="num">${agg.day ? fmt(a / agg.day, true) : '—'}</td>`).join('')}</tr>
            </tbody></table>`
      : '';
    const aggStock = agg
      ? `<div class="dim small" style="margin-top:8px">📦 Stock (report): VC4 <b>${fmt(k.stockVc4)}</b> · Commercial <b>${fmt(k.stockNvc4)}</b> · Total <b>${fmt(k.stockTotal)}</b> · cover (days) VC4 ${k.curVc4 ? `<b>${fmt(k.stockVc4 / (k.curVc4 / ffDays()))}</b>` : '—'} · Comm ${k.curNvc4 ? `<b>${fmt(k.stockNvc4 / (k.curNvc4 / ffDays()))}</b>` : '—'}</div>${CLASS_DEFINE}`
      : '';
    const vsBody = agg
      ? `<div class="grid g-2" style="margin-bottom:0"><div>${C.bars({ labels: ['VC4', 'VC20', 'VC5+', 'All Comm'], height: 190, series: [{ name: agg.lastLabel, values: [agg.lastS.VC4, agg.lastS.VC20, agg.lastS['VC5+'], agg.lastS.VC20 + agg.lastS['VC5+']], color: '#bfdbfe' }, { name: `${agg.curLabel} (MTD)`, values: [agg.curS.VC4, agg.curS.VC20, agg.curS['VC5+'], agg.curS.VC20 + agg.curS['VC5+']], color: '#2563eb' }], legendAlways: true })}</div>${aggTable}</div>${aggStock}`
      : `<div class="grid g-2" style="margin-bottom:0">
            <div>${C.bars({ labels: ['VC4', 'Commercial'], height: 190, series: [{ name: state.months.last, values: [k.lastVc4, k.lastNvc4], color: '#bfdbfe' }, { name: `${state.months.cur} (MTD)`, values: [k.curVc4, k.curNvc4], color: '#2563eb' }], legendAlways: true })}</div>
            <table class="tbl compact"><thead><tr><th></th><th class="num">VC4</th><th class="num">Commercial</th><th class="num">Total</th></tr></thead><tbody>
              <tr><td>${esc(state.months.cur)} MTD</td><td class="num"><b>${fmt(k.curVc4)}</b></td><td class="num"><b>${fmt(k.curNvc4)}</b></td><td class="num"><b>${fmt(k.curTotal)}</b></td></tr>
              <tr><td>${esc(state.months.last)}</td><td class="num">${fmt(k.lastVc4)}</td><td class="num">${fmt(k.lastNvc4)}</td><td class="num">${fmt(k.lastTotal)}</td></tr>
              <tr><td>Growth</td><td class="num">${U.deltaHtml(U.growth(k.curVc4, k.lastVc4), { decimals: 0 })}</td><td class="num">${U.deltaHtml(U.growth(k.curNvc4, k.lastNvc4), { decimals: 0 })}</td><td class="num">${U.deltaHtml(U.growth(k.curTotal, k.lastTotal), { decimals: 0 })}</td></tr>
              <tr><td>Per day (MTD · ÷ ${fmt(ffDays())} din)</td><td class="num">${fmt(k.curVc4 / ffDays(), true)}</td><td class="num">${fmt(k.curNvc4 / ffDays(), true)}</td><td class="num">${k.dailyAvg !== null ? fmt(k.dailyAvg, true) : '—'}</td></tr>
              <tr><td>Stock in field</td><td class="num">${fmt(k.stockVc4)}</td><td class="num">${fmt(k.stockNvc4)}</td><td class="num">${fmt(k.stockTotal)}</td></tr>
              <tr><td>Stock days</td><td class="num">${k.curVc4 ? fmt(k.stockVc4 / (k.curVc4 / ffDays())) : '—'}</td><td class="num">${k.curNvc4 ? fmt(k.stockNvc4 / (k.curNvc4 / ffDays())) : '—'}</td><td class="num">${k.dailyAvg ? fmt(k.stockTotal / k.dailyAvg) : '—'}</td></tr>
            </tbody></table></div>`;
    el.innerHTML = `${badgesHtml}<div class="grid g-2-1">
        <section class="card"><div class="card-head"><h3>${aggTitle}</h3><div class="card-right dim">VC4 share ${aggShare}</div></div><div class="card-body">${vsBody}</div></section>
        <section class="card"><div class="card-head"><h3>📅 Last 7 days</h3><div class="card-right dim">Total ${fmt(k.weekTotal)} · avg ${fmt(k.weekTotal / 7, true)}/day</div></div><div class="card-body">${C.bars({ labels: state.dayLabels, series: [{ name: 'Issued', values: k.week, color: '#2563eb' }], height: 200 })}</div></section>
      </div>
      <div class="grid g-2">
        <section class="card"><div class="card-head"><h3>⭐ Top agents · ${esc(state.months.cur)}</h3><div class="card-right dim">ghost bar = ${esc(state.months.last)}</div></div><div class="card-body">${C.hbars({ items: topAgents.map((a, i) => ({ label: a.name + (a.isMaster ? ' (Master)' : ''), sub: `${tlLabel(a)} · VC4 ${fmt(a.curVc4)} · Comm ${fmt(a.curNvc4)}${binSub(a.curBins)}`, value: a.curTotal, compare: a.lastTotal, color: C.PALETTE[i % C.PALETTE.length], attr: `data-agent="${a.__row}"` })), valueLabel: state.months.cur, compareLabel: state.months.last })}</div></section>
        <section class="card"><div class="card-head"><h3>🏅 Top TLs · ${esc(state.months.cur)}</h3><div class="card-right dim">APS excluded · ghost bar = ${esc(state.months.last)}</div></div><div class="card-body">${C.hbars({ items: topTls.map((g, i) => ({ label: g.tlName || g.tlKey, sub: `${g.activeCount}/${g.agentCount} active · VC4 ${fmt(g.tlCurVc4)} · Comm ${fmt(g.tlCurNvc4)}`, value: g.tlCurTotal || 0, compare: g.tlLastTotal || 0, color: C.PALETTE[(i + 4) % C.PALETTE.length], attr: `data-tl="${esc(g.tlKey)}"` })), valueLabel: state.months.cur, compareLabel: state.months.last })}</div></section>
      </div>
      <div class="grid g-3">
        <section class="card"><div class="card-head"><h3>🚦 Agent status</h3></div><div class="card-body">${distList(countBy(state.filtered, (a) => a.agentStatus || '(blank)'), state.filtered.length, 'status')}</div></section>
        <section class="card"><div class="card-head"><h3>📦 TL stock alerts (VC4)</h3><div class="card-right dim">${state.tlGroups.length} TLs</div></div><div class="card-body">${distList(countBy(state.tlGroups, (g) => g.tlStockAlert || '(blank)'), state.tlGroups.length, 'alert')}</div></section>
        <section class="card"><div class="card-head"><h3>🕒 Agent activity</h3><div class="card-right dim">Biometric: ${fmt(state.filtered.filter((a) => /^y/i.test(a.biometric || '')).length)} yes</div></div><div class="card-body">${distList(activity, state.filtered.length, 'active')}</div></section>
      </div>`;
  }
  function renderAgents(el) {
    const columns = AGENT_COLUMNS();
    const sorted = sortList(state.filtered, columns, state.sort.agents);
    const pages = Math.max(1, Math.ceil(sorted.length / state.pageSize));
    state.page = Math.min(Math.max(1, state.page), pages);
    const slice = sorted.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
    el.innerHTML = `<section class="card"><div class="card-head"><h3>Agents <span class="dim">${fmt(sorted.length)} of ${fmt(state.agents.length)}${filtersActive() ? ' · filtered' : ''}</span></h3><div class="card-right">${FF.auth.can('export') ? `<button class="btn small" data-act="export-agents">⬇ CSV (all columns)</button><button class="btn small" data-act="export-agents-xlsx">⬇ Excel</button>` : ''}</div></div>
      <div class="table-wrap tall">${tableHtml(columns, slice, state.sort.agents, (a) => `data-agent="${a.__row}" class="clickable"`)}</div>
      <div class="pager center"><button class="btn small" data-act="page" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>‹ Prev</button><span>Page ${state.page} / ${pages} · ${fmt(sorted.length)} agents</span><button class="btn small" data-act="page" data-page="${state.page + 1}" ${state.page >= pages ? 'disabled' : ''}>Next ›</button><select data-act="pagesize">${[25, 50, 100, 250].map((n) => `<option value="${n}" ${n === state.pageSize ? 'selected' : ''}>${n}/page</option>`).join('')}</select></div></section>`;
    el.__sorted = sorted;
  }
  function renderTls(el) {
    const columns = TL_COLUMNS();
    const sorted = sortList(state.tlGroups, columns, state.sort.tls);
    const direct = state.filtered.filter((a) => a.tlExcluded);
    el.innerHTML = `<section class="card"><div class="card-head"><h3>Team Leaders <span class="dim">${fmt(sorted.length)} TLs · APS / direct agents excluded${direct.length ? ` (${direct.length} direct agents in Agents tab)` : ''}</span></h3><div class="card-right">${FF.auth.can('export') ? `<button class="btn small" data-act="export-tls">⬇ CSV</button>` : ''}</div></div><div class="table-wrap tall">${tableHtml(columns, sorted, state.sort.tls, (g) => `data-tl="${esc(g.tlKey)}" class="clickable"`)}</div></section>`;
    el.__sorted = sorted;
  }
  // ---- 📦 Stock Report (REPORT tab: Agent Inventory Summary + TL stock + dispatch/stock alerts) ----
  const clsLabel = (key, fallback) => (state.columns[key] && state.columns[key].label) || fallback;
  const STOCK_COLUMNS = () => [
    { key: 'name', label: 'Agent', sticky: true, sortValue: (a) => a.name, render: (a) => `${cellMain(a.name, a.agentId || a.id)}${a.isMaster ? '<span class="tag">Master</span>' : ''}` },
    { key: 'tlName', label: 'TL', sortValue: (a) => tlLabel(a), render: (a) => cellMain(tlLabel(a), a.tlExcluded ? '' : a.tlId) },
    { key: 'stockVc4', label: 'VC4', num: true, sortValue: (a) => a.stockVc4, render: (a) => `<b>${fmt(a.stockVc4)}</b>` },
    { key: 'stockC1', label: clsLabel('stockC1', 'VC5'), num: true, sortValue: (a) => a.stockC1, render: (a) => fmt(a.stockC1) },
    { key: 'stockC2', label: clsLabel('stockC2', 'VC6'), num: true, sortValue: (a) => a.stockC2, render: (a) => fmt(a.stockC2) },
    { key: 'stockC3', label: clsLabel('stockC3', 'VC7'), num: true, sortValue: (a) => a.stockC3, render: (a) => fmt(a.stockC3) },
    { key: 'stockC4', label: clsLabel('stockC4', 'VC12'), num: true, sortValue: (a) => a.stockC4, render: (a) => fmt(a.stockC4) },
    { key: 'stockC5', label: clsLabel('stockC5', 'VC16'), num: true, sortValue: (a) => a.stockC5, render: (a) => fmt(a.stockC5) },
    { key: 'stockNvc4', label: 'Commercial', num: true, sortValue: (a) => a.stockNvc4, render: (a) => fmt(a.stockNvc4) },
    { key: 'stockTotal', label: 'Total stock', num: true, sortValue: (a) => a.stockTotal, render: (a) => `<b>${fmt(a.stockTotal)}</b>` },
    { key: 'avgTotal', label: 'Avg/day', num: true, sortValue: (a) => a.avgTotal, render: (a) => fmt(a.avgTotal, true) },
    { key: 'agentStockDays', label: 'Stock days', num: true, sortValue: (a) => a.agentStockDays, render: (a) => fmt(a.agentStockDays) },
    { key: 'agentPriority', label: 'Dispatch priority', sortValue: (a) => a.agentPriority, render: (a) => badge(a.agentPriority) },
    { key: 'tlStockAlert', label: 'TL stock alert', sortValue: (a) => a.tlStockAlert, render: (a) => badge(a.tlStockAlert) },
    { key: 'gvStockVc4', label: 'GV stock VC4 / Comm', num: true, sortValue: (a) => (a.gvStockVc4 || 0) + (a.gvStockNvc4 || 0), render: (a) => (a.gvStockVc4 || a.gvStockNvc4 ? `${fmt(a.gvStockVc4)} <small class="dim">/ ${fmt(a.gvStockNvc4)}</small>` : '<span class="dim">—</span>') }
  ];
  const STOCK_TL_COLUMNS = () => [
    { key: 'tlName', label: 'Team Leader', sticky: true, sortValue: (g) => g.tlName || g.tlKey, render: (g) => cellMain(g.tlName || g.tlKey, `${g.tlId || ''}${g.tlMobile && !/^na$/i.test(g.tlMobile) && canContacts() ? ` · ${g.tlMobile}` : ''}`) },
    { key: 'agentCount', label: 'Agents', num: true, sortValue: (g) => g.agentCount, render: (g) => fmt(g.agentCount) },
    { key: 'tlStockVc4', label: 'VC4 stock', num: true, sortValue: (g) => g.tlStockVc4, render: (g) => `<b>${fmt(g.tlStockVc4)}</b>` },
    { key: 'tlStockNvc4', label: 'Commercial stock', num: true, sortValue: (g) => g.tlStockNvc4, render: (g) => fmt(g.tlStockNvc4) },
    { key: 'tlStockTotal', label: 'Total stock', num: true, sortValue: (g) => g.tlStockTotal, render: (g) => `<b>${fmt(g.tlStockTotal)}</b>` },
    { key: 'agentStockSum', label: 'Agents stock (sum)', num: true, sortValue: (g) => U.sum(g.agents, (a) => a.stockTotal), render: (g) => fmt(U.sum(g.agents, (a) => a.stockTotal)) },
    { key: 'tlAvgTotal', label: 'Avg/day', num: true, sortValue: (g) => g.tlAvgTotal, render: (g) => fmt(g.tlAvgTotal, true) },
    { key: 'tlVc4Days', label: 'VC4 days', num: true, sortValue: (g) => g.tlVc4Days, render: (g) => fmt(g.tlVc4Days) },
    { key: 'tlNvc4Days', label: 'Comm days', num: true, sortValue: (g) => g.tlNvc4Days, render: (g) => fmt(g.tlNvc4Days) },
    { key: 'tlPriority', label: 'Priority (VC4)', sortValue: (g) => g.tlPriority, render: (g) => badge(g.tlPriority) },
    { key: 'tlStockAlert', label: 'Alert (VC4)', sortValue: (g) => g.tlStockAlert, render: (g) => badge(g.tlStockAlert) },
    { key: 'tlCommPriority', label: 'Priority (Comm)', sortValue: (g) => g.tlCommPriority, render: (g) => badge(g.tlCommPriority) },
    { key: 'tlCommAlert', label: 'Alert (Comm)', sortValue: (g) => g.tlCommAlert, render: (g) => badge(g.tlCommAlert) }
  ];
  function stockReportRows() { return state.filtered.filter((a) => !a.isMaster); }
  function renderStockReport(el) {
    const list = stockReportRows();
    const master = state.filtered.find((a) => a.isMaster);
    const classes = [['VC4', 'stockVc4'], [clsLabel('stockC1', 'VC5'), 'stockC1'], [clsLabel('stockC2', 'VC6'), 'stockC2'], [clsLabel('stockC3', 'VC7'), 'stockC3'], [clsLabel('stockC4', 'VC12'), 'stockC4'], [clsLabel('stockC5', 'VC16'), 'stockC5']];
    const totals = classes.map(([label, key]) => [label, U.sum(list, (a) => a[key] || 0)]);
    const total = U.sum(list, (a) => a.stockTotal || 0), comm = U.sum(list, (a) => a.stockNvc4 || 0);
    const withStock = list.filter((a) => (a.stockTotal || 0) > 0).length;
    const zeroStockActive = list.filter((a) => !(a.stockTotal > 0) && a.hasIssuance).length;
    const over = state.tlGroups.filter((g) => /over ?stock/i.test(clean(g.tlStockAlert))).length;
    const risk = state.tlGroups.filter((g) => /risk|low|critical|urgent/i.test(clean(g.tlStockAlert)) && !/stock ok/i.test(clean(g.tlStockAlert))).length;
    const cols = STOCK_COLUMNS(), tlCols = STOCK_TL_COLUMNS();
    const sorted = sortList(list, cols, state.sort.stock);
    const tlSorted = sortList(state.tlGroups, tlCols, state.sort.stockTl);
    const pages = Math.max(1, Math.ceil(sorted.length / state.pageSize));
    state.page = Math.min(state.page, pages);
    const slice = sorted.slice((state.page - 1) * state.pageSize, state.page * state.pageSize);
    const alertCounts = countBy(list, (a) => a.tlStockAlert || '(blank)').filter(([v]) => v !== '(blank)');
    // v3.31 — har tile ka drill = usi list ka exact data (filters ke saath): stock ka jod / holders / TL lists
    const tile = (label, value, foot, cls, listName) => `<div class="kpi ${cls}" data-kpi="src=ff&scope=list&list=${listName}" data-kpi-title="${esc(label)}"><div class="kpi-top"><span class="kpi-title">${esc(label)}</span><span class="kpi-icon">📦</span></div><div class="kpi-value">${value}</div><div class="kpi-foot">${foot}</div></div>`;
    el.innerHTML = `<div class="kpi-grid six">
        ${tile('Total stock in field', fmt(total), `VC4 <b>${fmt(totals[0][1])}</b> · Commercial <b>${fmt(comm)}</b>`, 'g9', 'perf.stock')}
        ${totals.slice(0, 1).map(([l, v]) => tile(`${l} stock`, fmt(v), `${U.fmtPct(U.pctOf(v, total), 0)} of total`, 'g3', 'perf.stock.vc4')).join('')}
        ${tile('Commercial stock', fmt(comm), totals.slice(1).map(([l, v]) => `${esc(l)} <b>${fmt(v)}</b>`).join(' · '), 'g4', 'perf.stock.comm')}
        ${tile('Agents with stock', fmt(withStock), `of ${fmt(list.length)} agents · <b>${fmt(zeroStockActive)}</b> active with 0 stock`, 'g10', 'perf.stock.holders')}
        ${tile('TL stock risk', fmt(risk), 'Dispatch needed (VC4 alert)', 'g8', 'perf.tl.risk')}
        ${tile('Over-stocked TLs', fmt(over), 'Dispatch hold · &gt;50 days', 'g6', 'perf.tl.over')}
      </div>
      <div class="grid g-2-1">
        <section class="card"><div class="card-head"><h3>📦 Stock Report · class-wise</h3><div class="card-right dim">REPORT → Agent Inventory Summary${master ? ` · Master (${esc(master.name)}) ${fmt(master.stockTotal)} alag rakha` : ''}</div></div><div class="card-body">${C.bars({ labels: totals.map((t) => t[0]), height: 200, series: [{ name: 'Stock', values: totals.map((t) => t[1]), color: '#0ea5e9' }] })}</div></section>
        <section class="card"><div class="card-head"><h3>🚦 Stock alert mix</h3></div><div class="card-body">${distList(alertCounts.map(([v, c]) => [v, c]), list.length, 'alert')}</div></section>
      </div>
      <section class="card"><div class="card-head"><h3>👥 TL-wise Stock Report <span class="dim">${fmt(tlSorted.length)} TLs</span></h3><div class="card-right">${FF.auth.can('export') ? '<button class="btn small" data-act="export-stock-xlsx">⬇ Excel (Stock Report)</button>' : ''}</div></div><div class="table-wrap tall">${tableHtml(tlCols, tlSorted, state.sort.stockTl, (g) => `data-tl="${esc(g.tlKey)}" class="clickable" data-sort-table="stockTl"`).replace(/<th class="sortable/g, '<th data-sort-table="stockTl" class="sortable')}</div></section>
      <section class="card"><div class="card-head"><h3>🧑‍💼 Agent-wise Stock Report <span class="dim">${fmt(sorted.length)} agents</span></h3><div class="card-right">${FF.auth.can('export') ? '<button class="btn small" data-act="export-stock-csv">⬇ CSV</button>' : ''}</div></div>
      <div class="table-wrap tall">${tableHtml(cols, slice, state.sort.stock, (a) => `data-agent="${a.__row}" class="clickable"`).replace(/<th class="sortable/g, '<th data-sort-table="stock" class="sortable')}</div>
      <div class="pager center"><button class="btn small" data-act="page" data-page="${state.page - 1}" ${state.page <= 1 ? 'disabled' : ''}>‹ Prev</button><span>Page ${state.page} / ${pages} · ${fmt(sorted.length)} agents</span><button class="btn small" data-act="page" data-page="${state.page + 1}" ${state.page >= pages ? 'disabled' : ''}>Next ›</button><select data-act="pagesize">${[25, 50, 100, 250].map((n) => `<option value="${n}" ${n === state.pageSize ? 'selected' : ''}>${n}/page</option>`).join('')}</select></div></section>`;
    el.__sorted = sorted;
    el.__tlSorted = tlSorted;
  }
  function exportStockReport(kind) {
    if (!FF.auth.can('export')) return U.toast('No download permission', 'err');
    const cols = STOCK_COLUMNS(), tlCols = STOCK_TL_COLUMNS();
    const plain = (c, item) => { const v = c.sortValue(item); return v === null || v === undefined ? '' : (typeof v === 'string' ? stripEmoji(v) || v : v); };
    const agents = sortList(stockReportRows(), cols, state.sort.stock);
    const header = ['Agent', 'Agent ID', ...cols.slice(1).map((c) => c.label)];
    const rows = agents.map((a) => [a.name, a.agentId || a.id, ...cols.slice(1).map((c) => (c.key === 'gvStockVc4' ? `${a.gvStockVc4 || 0} / ${a.gvStockNvc4 || 0}` : plain(c, a)))]);
    if (kind === 'csv') { U.downloadCsv(`FF Stock Report ${U.stamp()}.csv`, header, rows); return U.toast('Stock Report CSV ready', 'ok'); }
    const tls = sortList(state.tlGroups, tlCols, state.sort.stockTl);
    FF.xlsx.download(`FF Stock Report ${U.stamp()}.xlsx`, [
      { name: 'Agent Stock', header, rows },
      { name: 'TL Stock', header: tlCols.map((c) => c.label), rows: tls.map((g) => tlCols.map((c) => plain(c, g))) }
    ]);
    U.toast('Stock Report Excel ready', 'ok');
  }
  // 🎯 Suggested dispatch plan — High + Medium priority agents: suggested qty + cover din (highlighted card)
  function dispatchPlanRows() {
    if (!FF.config.feat || FF.config.feat('dispatchPlan') === false) return { enabled: false, days: 15, rows: [], counts: { eligible: 0, direct: 0, all: 0 } };
    const days = Number(FF.config.features && FF.config.features.suggestDays) || 15;
    const all = state.filtered
      .filter((a) => a.priority === 'High' || a.priority === 'Medium')
      .map((a) => {
        const daily = U.runRate(a.curVc4 || 0, 'ff');
        const calculated = Math.max(0, Math.ceil(daily * days - (a.stockVc4 || 0)));
        const gross = Math.max(0, Math.ceil(daily * days)); // without stock ghataye — pure run-rate need
        const cover = daily > 0 ? (a.stockVc4 || 0) / daily : null; // cover = stock ÷ run-rate
        const direct = !!a.tlExcluded;
        // APS/direct agents ko stock dispatch nahi hota — par High/Medium priority ko TAG needed:
        // unka calculated qty "tag required" ke roop me dikhta hai (alag option), zero nahi.
        return { a, sug: calculated, calculated, gross, cover, daily, direct, tag: direct };
      })
      .sort((x, y) => (x.direct - y.direct) || (x.cover ?? 9999) - (y.cover ?? 9999));
    const counts = { all: all.length, direct: all.filter((x) => x.direct).length, tag: all.filter((x) => x.direct).length, eligible: all.filter((x) => !x.direct && x.sug > 0).length, tagQty: U.sum(all.filter((x) => x.direct), (x) => x.sug) };
    const rows = (state.dispatchScope === 'direct' || state.dispatchScope === 'tag' ? all.filter((x) => x.direct)
      : state.dispatchScope === 'all' ? all
        : all.filter((x) => !x.direct && x.sug > 0)).slice(0, 60);
    return { enabled: true, days, rows, counts };
  }
  function renderAlerts(el) {
    const b = alertBuckets(), cap = 100;
    const dp = dispatchPlanRows();
    const coverTd = (c) => (c == null ? '<span class="dim">—</span>' : `<span class="count ${c < 7 ? 'red' : c < 15 ? 'amber' : ''}">${fmt(c)}</span>`);
    const dispatchCard = dp.enabled
      ? `<div class="dispatch-filter-bar"><span><b>Dispatch eligibility:</b> FF direct rule — TL Name <b>${esc((FF.config.directRules().ffTlNames || ['APS']).join(', '))}</b> = Direct Agent · no stock dispatch, but <b>High/Medium priority needs a 🏷️ TAG</b> (alag option) · <a href="#/directAgents">view the rule</a></span><div class="dispatch-scope" role="group" aria-label="Dispatch eligibility filter"><button class="btn small ${state.dispatchScope === 'eligible' ? 'primary' : ''}" data-dispatch-scope="eligible">📦 Need stock <b>${fmt(dp.counts.eligible)}</b></button><button class="btn small direct-filter ${state.dispatchScope === 'tag' ? 'primary' : ''}" data-dispatch-scope="tag" title="Direct (APS) agents jinki priority High/Medium hai — unhe tags needed">🏷️ Direct · High/Medium · Tag required <b>${fmt(dp.counts.tag)}</b></button><button class="btn small direct-filter ${state.dispatchScope === 'direct' ? 'primary' : ''}" data-dispatch-scope="direct">🚫 Direct Agents · all <b>${fmt(dp.counts.direct)}</b></button><button class="btn small ${state.dispatchScope === 'all' ? 'primary' : ''}" data-dispatch-scope="all">All priority <b>${fmt(dp.counts.all)}</b></button></div></div><section class="card dispatch-plan"><div class="card-head"><h3>🎯 Suggested dispatch plan · High + Medium priority <span class="count amber">${fmt(dp.rows.length)}</span></h3><div class="card-right dim">target cover ${dp.days} din · <b>stock ke baad</b> = run-rate × ${dp.days} − stock · <b>without stock</b> = avg × ${dp.days}${FF.auth.can('export') ? ` <button class="btn small" data-action="export" data-name="suggested-dispatch-${state.dispatchScope}">⬇ CSV</button>` : ''}</div></div>${dp.rows.length ? `<div class="table-wrap tall"><table class="tbl"><thead><tr><th>Agent</th><th>TL / class</th><th>Priority</th><th>Dispatch status</th><th class="num">Last month VC4</th><th class="num">This month VC4</th><th class="num">VC4 stock</th><th class="num">Run-rate VC4/day<br><small class="dim">÷ (aaj − 1) din</small></th><th class="num">Cover (din)</th><th class="num">Suggested qty 🎯<br><small class="dim">stock − · w/o stock</small></th></tr></thead><tbody>${dp.rows.map(({ a, sug, gross, cover, daily, direct }) => `<tr data-agent="${a.__row}" class="clickable ${direct ? 'dispatch-direct' : ''}"><td>${cellMain(a.name, a.agentId)}</td><td>${cellMain(direct ? FF.config.directLabel(a, 'ff') : tlLabel(a), direct ? 'TL Name APS · direct · tags only' : '')}</td><td>${badge(a.agentPriority)}</td><td>${direct ? '<span class="tag warn">🏷️ Tag required</span>' : '<span class="tag warn">Dispatch required</span>'}</td><td class="num">${fmt(a.lastVc4)}</td><td class="num">${fmt(a.curVc4)}</td><td class="num">${fmt(a.stockVc4)}</td><td class="num">${fmt(daily, true)}</td><td class="num">${coverTd(cover)}</td><td class="num">${direct ? `<b class="sug-chip direct">🏷️ ${fmt(sug)} tags</b>${U.suggestMode() === 'both' ? `<span class="sug-wo">w/o stock <b>${fmt(gross)}</b></span>` : ''}` : U.sugCell(sug, gross)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="card-body empty">${state.dispatchScope === 'direct' || state.dispatchScope === 'tag' ? 'There is no High/Medium Direct Agent in this filter.' : 'No priority agent in the current filters needs dispatch stock.'}</div>`}<div class="card-body dim small">🏷️ No stock dispatch to Direct/APS agents, but if High/Medium priority <b>tags needed</b> (suggested tags are shown). 🎯 <b>Stock ke baad</b> = run-rate × ${dp.days} din − stock (run-rate = issue ÷ (aaj − 1) din — today data arrives tomorrow) · <b>Without subtracting stock</b> = run-rate × ${dp.days} days · cover = VC4 stock ÷ run-rate · 🔴 cover &lt; 7 · 🟠 &lt; 15 days · How many days / how to display → <a href="#/settings">⚙️ Settings</a></div></section>`
      : '';
    const tlRows = (list, extra) => list.slice(0, cap).map((g) => `<tr data-tl="${esc(g.tlKey)}" class="clickable"><td>${cellMain(g.tlName || g.tlKey, g.tlId)}</td><td class="num">${fmt(g.tlStockVc4)} <small class="dim">/ ${fmt(g.tlStockNvc4)}</small></td><td class="num">${fmt(g.tlAvgTotal, true)}</td><td class="num"><b>${fmt(g.tlVc4Days)}</b></td><td class="num">${fmt(g.tlNvc4Days)}</td><td>${badge(g.tlStockAlert)}</td><td>${badge(g.tlCommAlert)}</td><td>${badge(extra(g))}</td></tr>`).join('');
    const agentRows = (list, valueFn) => list.slice(0, cap).map((a) => `<tr data-agent="${a.__row}" class="clickable"><td>${cellMain(a.name, a.agentId)}</td><td>${cellMain(tlLabel(a), a.tlMobile && !/^na$/i.test(a.tlMobile) && canContacts() ? a.tlMobile : '')}</td><td class="num">${fmt(a.lastTotal)}</td><td class="num">${fmt(a.curTotal)}</td><td class="num"><b>${valueFn(a)}</b></td><td>${badge(a.lastActive)}</td><td>${badge(a.agentStatus)}</td></tr>`).join('');
    const tlHead = (x) => `<thead><tr><th>TL</th><th class="num">Stock VC4 / Comm</th><th class="num">Avg/day</th><th class="num">VC4 days</th><th class="num">Comm days</th><th>Alert (VC4)</th><th>Alert (Comm)</th><th>${x}</th></tr></thead>`;
    const agentHead = (x) => `<thead><tr><th>Agent</th><th>TL</th><th class="num">${esc(state.months.last.slice(0, 3))}</th><th class="num">${esc(state.months.cur.slice(0, 3))}</th><th class="num">${x}</th><th>Last active</th><th>Status</th></tr></thead>`;
    const card = (title, count, tone, body, sub, name) => `<section class="card"><div class="card-head"><h3>${title} <span class="count ${tone}">${fmt(count)}</span></h3><div class="card-right dim">${sub || ''}${count && FF.auth.can('export') ? ` <button class="btn small" data-action="export" data-name="${name}">⬇ CSV</button>` : ''}</div></div>${count ? `<div class="table-wrap tall">${body}</div>` : '<div class="card-body empty">All good — no entries.</div>'}</section>`;
    el.innerHTML = `<div id="pf-watch"></div>
      <details class="card" style="margin-top:12px"><summary style="cursor:pointer;font-weight:700">🧰 More alert lists · dispatch plan · TL stock risk · over-stocked TLs · wrong VRN</summary>
      ${dispatchCard}
      ${card('🚨 Dispatch needed · TL stock risk', b.lowStock.length, 'red', `<table class="tbl">${tlHead('Priority')}<tbody>${tlRows(b.lowStock, (g) => g.tlPriority)}</tbody></table>`, 'Active TLs whose VC4 (or Commercial) stock shows an alert risk', 'tl-stock-risk')}
      ${card('🧊 Over-stocked TLs', b.overStock.length, 'amber', `<table class="tbl">${tlHead('TL status')}<tbody>${tlRows(b.overStock, (g) => g.tlStatus)}</tbody></table>`, 'Stock zaroorat se zyada — dispatch hold', 'tl-over-stock')}
      ${card('🔖 Wrong VRN entries', b.wrongVrn.length, 'amber', `<table class="tbl">${agentHead('Wrong VRN')}<tbody>${agentRows(b.wrongVrn, (a) => fmt(a.wrongVrn))}</tbody></table>`, 'Is month wrong vehicle numbers wale agents', 'wrong-vrn-agents')}
      </details>`;
    // 🔎 Watchlist — growth / de-growth / inactive / priority / stock segments (all agents, own filters)
    const wHost = el.querySelector('#pf-watch');
    if (wHost && FF.perfWatch) {
      const pri = (a) => { const v = String(a.priority || a.agentPriority || ''); return /high/i.test(v) ? 'High' : /medium/i.test(v) ? 'Medium' : /low/i.test(v) ? 'Low' : ''; };
      FF.perfWatch.mount(wHost, {
        ch: 'ff', title: 'First Forward', months: { cur: state.months.cur, last: state.months.last }, recentLabel: 'Last 7 days',
        allCount: state.agents.length, rows: state.filtered.map((a) => ({ n: a.name, id: a.agentId || a.id, tl: tlLabel(a), direct: !!a.tlExcluded, last: a.lastTotal, cur: a.curTotal, g: a.growthNum, recent: a.weekTotal, stock: a.stockTotal, pri: pri(a), inact: a.inactiveDays, run: a.avgTotal, ref: a.__row })),
        onAgent: (ref) => openAgent(Number(ref)),
        onTl: (name) => { const g = state.allTlGroups.find((x) => (x.tlName || x.tlKey) === name); if (g) openTl(g.tlKey); }
      });
    }
  }

  // ---- page ------------------------------------------------------------------------------
  async function render(root, params) {
    if (params.view && ['overview', 'agents', 'tls', 'stock', 'alerts'].includes(params.view)) state.view = params.view;
    if (params.tl !== undefined) state.filters.tl = params.tl;
    if (params.q !== undefined) state.filters.q = '';
    root.innerHTML = `<div class="page-head"><div><h1>🏆 Performance</h1><p class="sub" id="pf-sub">EIR issuance + REPORT operational fields loading…</p></div>
      <div class="head-actions">${FF.auth.can('share') ? '<details class="head-share"><summary class="btn">📤 Share ▾</summary><div class="head-share-pop" role="menu"><button class="btn" role="menuitem" data-act="share">📲 WhatsApp summary</button><button class="btn" role="menuitem" data-act="mail">✉️ Email summary</button></div></details>' : ''}${FF.auth.can('sheet:REPORT') ? '<a class="btn" href="#/sheet/REPORT">Open sheet →</a>' : ''}</div></div>
      <div id="pf-body">${U.spinner('EIR + REPORT loading data…')}</div>`;
    try {
      await ensureLoaded();
      await Promise.allSettled([S.need('agentClass'), S.need('daily'), S.need('agentDailyClass')]);
      // Do this after EIR datasets arrive because ensureLoaded() intentionally reads the fast
      // REPORT snapshot first. All subsequent render paths now use the same authoritative index.
      reconcileAuthoritative();
      attachBins(state.agents, classBinsIndex());
    } catch (err) { U.$('#pf-body', root).innerHTML = U.errorBox(err, 'data-action="refresh"'); return; }
    if (!root.isConnected) return;
    applyFilters();
    const body = U.$('#pf-body', root);
    U.$('#pf-sub', root).textContent = `${state.months.cur} · EIR-authoritative issuance + REPORT operations · ${state.agents.length} agents · ${state.allTlGroups.length} TLs · loaded ${U.timeLabel(state.loadedAt)}`;
    const tlOpts = () => [...state.allTlGroups].sort((a, b) => (a.tlName || '').localeCompare(b.tlName || ''));
    const directAgentCount = state.agents.filter((a) => a.tlExcluded).length;
    body.innerHTML = `<div class="card controls finder"><div class="finder-row"><div class="finder-input"><span class="finder-ico">🔎</span><input class="input" id="pf-find" placeholder="Quick find: type an agent / TL name → click to open the full profile (charts, VC4 vs Commercial, last vs current)…"></div><span class="ctrl-note dim">Enter = first match · click from the list</span></div></div>
      <div id="pf-kpis"></div>
      <div class="card controls"><div class="seg" id="pf-tabs">${[['overview', '🏠 Overview'], ['agents', '🧑‍💼 Agents'], ['tls', '👥 TLs'], ['stock', '📦 Stock Report'], ['alerts', '🚨 Alerts']].map(([k, l]) => `<button class="seg-btn ${state.view === k ? 'on' : ''}" data-view="${k}">${l}</button>`).join('')}</div>
        <div class="ctrl-row"><input class="input" id="pf-q" placeholder="Filter list: agent / ID / TL / mobile…" value="${esc(state.filters.q)}">
          <label>TL <button type="button" class="btn small" id="pf-tl" title="Choose more than one TL (multiple select)">👥 All TLs</button></label>
          <label>Stock alert <select id="pf-alert"><option value="">All</option>${countBy(state.agents, (a) => a.tlStockAlert || '(blank)').map(([v, c]) => `<option value="${esc(v)}" ${v === state.filters.alert ? 'selected' : ''}>${esc(v)} · ${c}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" id="pf-hidezero" ${state.filters.hideZero ? 'checked' : ''}> Hide 0-issuance</label>
          <button class="btn small" id="pf-clear">✕ Clear</button></div>
        <div id="pf-chips">${chipBar()}</div></div>
      <div id="pf-view"></div>`;
    const kpisEl = U.$('#pf-kpis', body), viewEl = U.$('#pf-view', body);
    const draw = () => {
      renderKpis(kpisEl);
      U.$('#pf-chips', body).innerHTML = chipBar();
      U.$$('#pf-tabs .seg-btn', body).forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
      if (state.view === 'overview') renderOverview(viewEl); else if (state.view === 'agents') renderAgents(viewEl); else if (state.view === 'tls') renderTls(viewEl); else if (state.view === 'stock') renderStockReport(viewEl); else renderAlerts(viewEl);
    };
    const refilter = () => { applyFilters(); draw(); };
    // quick find (dropdown)
    const findItems = () => {
      const items = [];
      state.allTlGroups.forEach((g) => items.push({ kind: 'tl', kindLabel: 'TL', label: g.tlName || g.tlKey, sub: `${g.agentCount} agents · ${state.months.cur.slice(0, 3)} ${fmt(g.tlCurTotal)}`, keywords: `${g.tlId} ${g.tlMobile}`, key: g.tlKey }));
      [...state.agents].sort((a, b) => b.curTotal - a.curTotal).forEach((a) => items.push({ kind: 'agent', kindLabel: 'Agent', label: a.name, sub: `${tlLabel(a)} · ${state.months.cur.slice(0, 3)} ${fmt(a.curTotal)} · ID ${a.agentId}`, keywords: `${a.agentId} ${a.id}`, badge: a.priority ? `${a.priority} priority` : '', row: a.__row }));
      return items;
    };
    const pickFind = (it) => {
      if (it.label && FF.notifications && FF.notifications.logSearch) FF.notifications.logSearch('Performance Find', it.label);
      if (it.kind === 'tl') openTl(it.key); else openAgent(it.row);
    };
    const findInput = U.$('#pf-find', body);
    U.suggest(findInput, { items: findItems, max: 14, onPick: pickFind, onEnter: (q) => { if (q && FF.notifications && FF.notifications.logSearch) FF.notifications.logSearch('Performance Find', q); const all = findItems(); const hit = all.find((i) => norm(i.label) === norm(q)) || all.find((i) => norm(i.label).includes(norm(q))); if (hit) pickFind(hit); else U.toast('No agent / TL matched', 'err'); } });
    if (params.q) { findInput.value = params.q; const all = findItems(); const hit = all.find((i) => norm(i.label) === norm(params.q)) || all.find((i) => norm(i.label).includes(norm(params.q))); if (hit) setTimeout(() => pickFind(hit), 50); }
    U.$('#pf-q', body).addEventListener('input', U.debounce((e) => {
      state.filters.q = e.target.value;
      if (state.filters.q && FF.notifications && FF.notifications.logSearch) {
        FF.notifications.logSearch('Performance Filter', state.filters.q);
      }
      refilter();
    }, 400));
    // 🔠 TL = multiple selection (ek saath kai TL / Direct agents)
    const tlMulti = U.multiSelect(U.$('#pf-tl', body), {
      title: 'TL', icon: '👥', allLabel: 'All TLs', noneLabel: 'Clear', placeholder: 'TL search…',
      options: () => [
        ...(directAgentCount ? [{ value: '__direct__', label: `🚫 Direct Agents · APS`, icon: '', count: directAgentCount }] : []),
        ...tlOpts().map((t) => ({ value: t.tlKey, label: t.tlName || t.tlKey, count: t.agentCount }))
      ],
      selected: () => state.filters.tl,
      onChange: (vals) => { state.filters.tl = vals; refilter(); }
    });
    [['pf-alert', 'alert']].forEach(([id, key]) => U.$(`#${id}`, body).addEventListener('change', (e) => { state.filters[key] = e.target.value; refilter(); }));
    U.$('#pf-hidezero', body).addEventListener('change', (e) => { state.filters.hideZero = e.target.checked; refilter(); });
    U.$('#pf-clear', body).addEventListener('click', () => { state.filters = EMPTY_FILTERS(); U.$('#pf-q', body).value = ''; U.$('#pf-alert', body).value = ''; U.$('#pf-hidezero', body).checked = false; if (tlMulti) tlMulti.refresh(); refilter(); });
    body.addEventListener('click', (e) => {
      const tab = e.target.closest('#pf-tabs .seg-btn');
      if (tab) { state.view = tab.dataset.view; history.replaceState(null, '', `#/performance?view=${state.view}`); draw(); return; }
      const shareWa = e.target.closest('[data-pf-share-wa]');
      if (shareWa) { const g = state.allTlGroups.find((x) => (x.tlName || x.tlKey) === shareWa.dataset.pfShareWa); if (g) { const t = dispatchReadyText(g); const link = U.waLink(t, FF.config.contacts.teamWhatsapp); if (link) window.open(link, '_blank', 'noopener'); U.toast('Opening WhatsApp'); } return; }
      const shareCsv = e.target.closest('[data-pf-share-csv]');
      if (shareCsv) {
        if (!FF.auth.can('export')) return U.toast('No download permission', 'err');
        const g = state.allTlGroups.find((x) => (x.tlName || x.tlKey) === shareCsv.dataset.pfShareCsv);
        if (!g) return;
        const bs = basis(), days = U.suggestDays();
        const rows = [...g.agents].map((a) => {
          const sv = Math.max(0, Math.ceil((a.curVc4 / bs.days) * days - a.stockVc4));
          const sc = Math.max(0, Math.ceil((a.curNvc4 / bs.days) * days - a.stockNvc4));
          const so = stockOutDate(a.stockTotal, (a.curTotal || 0) / bs.days);
          return [a.name, a.agentId, a.agentPriority, a.curVc4, a.curNvc4, a.stockVc4, a.stockNvc4, a.stockTotal, sv, sc, sv + sc, so ? so.key : ''];
        });
        U.downloadCsv(`dispatch-ready-${U.slug(g.tlName || g.tlKey)}-${U.stamp()}.csv`, ['Agent', 'ID', 'Priority', 'VC4 MTD', 'Comm MTD', 'VC4 stock', 'Comm stock', 'Stock total', 'Sug VC4', 'Sug Comm', 'Sug total', 'Stock khatam'], rows);
        U.toast('Dispatch-ready CSV downloaded ✓');
        return;
      }
      const rcEl = e.target.closest('[data-rc]');
      if (rcEl) { if (!FF.auth.can('export')) return U.toast('No download permission', 'err'); shareRankCard(Number(rcEl.dataset.rc), rcEl.dataset.rcKind || 'agent'); return; }
      const dispatchScope = e.target.closest('[data-dispatch-scope]');
      if (dispatchScope) { state.dispatchScope = dispatchScope.dataset.dispatchScope; draw(); return; }
      const agentEl = e.target.closest('[data-agent]');
      if (agentEl) { openAgent(Number(agentEl.dataset.agent)); return; }
      const tlEl = e.target.closest('[data-tl]');
      if (tlEl) { openTl(tlEl.dataset.tl); return; }
      const chip = e.target.closest('[data-chip]');
      if (chip) {
        const key = chip.dataset.chip, value = chip.dataset.value;
        state.filters[key] = state.filters[key] === value ? '' : value;
        const sel = U.$(`#pf-${key}`, body); if (sel) sel.value = state.filters[key];
        if (state.filters[key]) state.view = ['tlPriority', 'commPriority', 'alert'].includes(key) ? 'tls' : 'agents';
        refilter(); return;
      }
      const th = e.target.closest('th.sortable');
      if (th) { const t = th.dataset.sortTable || (state.view === 'tls' ? 'tls' : 'agents'); const s = state.sort[t]; const cols = t === 'tls' ? TL_COLUMNS() : t === 'stock' ? STOCK_COLUMNS() : t === 'stockTl' ? STOCK_TL_COLUMNS() : AGENT_COLUMNS(); if (s.key === th.dataset.sort) s.dir = s.dir === 'asc' ? 'desc' : 'asc'; else { s.key = th.dataset.sort; const col = cols.find((c) => c.key === s.key); s.dir = col && (col.num || /Total|Count/.test(s.key)) ? 'desc' : 'asc'; } draw(); return; }
      const act = e.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'page') { state.page = Number(act.dataset.page); draw(); viewEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
      if (act.dataset.act === 'export-agents' || act.dataset.act === 'export-agents-xlsx') {
        if (!FF.auth.can('export')) return U.toast('No download permission', 'err');
        const cols = state.sections.flatMap((s) => s.cols);
        const header = cols.map((c) => `${c.label}${c.unknown ? ` (${c.letter})` : ''}`);
        const authoritativeExportKeys = new Set(['lastVc4', 'lastNvc4', 'lastTotal', 'curVc4', 'curNvc4', 'curTotal', 'curProjected', 'avgVc4', 'avgNvc4', 'avgTotal']);
        const rows = (viewEl.__sorted || state.filtered).map((a) => cols.map((c) => {
          // Keep the original report value for operational columns, but export the same exact
          // EIR-backed issuance fields that the page/table/drill-down show.
          if (authoritativeExportKeys.has(c.key) && (a.__eirCur || a.__eirLast)) return a[c.key] ?? '';
          const v = clean(a.raw[c.index]); return c.type === 'num' && num(v) !== null ? num(v) : v;
        }));
        if (act.dataset.act === 'export-agents') U.downloadCsv(`FF Agents Report ${U.stamp()}.csv`, header, rows); else FF.xlsx.download(`FF Agents Report ${U.stamp()}.xlsx`, [{ name: 'Agents', header, rows }, { name: 'TLs', header: TL_COLUMNS().map((c) => c.label), rows: state.tlGroups.map((g) => TL_COLUMNS().map((c) => { const v = c.sortValue(g); return v === null || v === undefined ? '' : v; })) }]);
        U.toast('Agents export ready', 'ok');
      }
      if (act.dataset.act === 'export-tls') { if (!FF.auth.can('export')) return U.toast('No download permission', 'err'); const cols = TL_COLUMNS(); U.downloadCsv(`FF TL Summary ${U.stamp()}.csv`, cols.map((c) => c.label), (viewEl.__sorted || state.tlGroups).map((g) => cols.map((c) => { const v = c.sortValue(g); return v === null || v === undefined ? '' : v; }))); U.toast('TL CSV exported'); }
      if (act.dataset.act === 'export-stock-xlsx') exportStockReport('xlsx');
      if (act.dataset.act === 'export-stock-csv') exportStockReport('csv');
      if (act.closest('details.head-share')) act.closest('details.head-share').open = false;
      if (act.dataset.act === 'share') shareSummary('wa');
      if (act.dataset.act === 'mail') shareSummary('mail');
    });
    body.addEventListener('change', (e) => { if (e.target.matches('[data-act="pagesize"]')) { state.pageSize = Number(e.target.value); state.page = 1; draw(); } });
    draw();
  }
  function summaryText() {
    const k = kpiData(), al = alertBuckets();
    const topTls = [...state.tlGroups].sort((a, b) => (b.tlCurTotal || 0) - (a.tlCurTotal || 0)).slice(0, 5);
    const topAgents = [...state.filtered].filter((a) => !a.isMaster).sort((a, b) => b.curTotal - a.curTotal).slice(0, 5);
    return [`*${FF.config.brand} – Agent Report – ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}*${filtersActive() ? ' (filtered)' : ''}`,
      `${state.dayLabels[6] || 'Last day'}: *${fmt(k.lastDay)}* tags`, `Last 7 days: ${fmt(k.weekTotal)} (avg ${fmt(k.weekTotal / 7, true)}/day)`,
      `${state.months.cur} MTD: *${fmt(k.curTotal)}* (VC4 ${fmt(k.curVc4)} | Commercial ${fmt(k.curNvc4)})`, `${state.months.last}: ${fmt(k.lastTotal)} (VC4 ${fmt(k.lastVc4)} | Commercial ${fmt(k.lastNvc4)})`, `Projected: ${fmt(k.projected)} (${k.growth === null ? '—' : U.fmtSigned(k.growth, 0)} vs ${state.months.last})`,
      `Active agents: ${fmt(k.active)} / ${fmt(k.agents)}`, `Stock in field: ${fmt(k.stockTotal)} (VC4 ${fmt(k.stockVc4)} | Commercial ${fmt(k.stockNvc4)})`, `Alerts: ${al.highPriority.length} high-priority agents, ${al.lowStock.length} TL stock risk, ${al.overStock.length} over-stocked, ${al.deGrowth.length} de-growth`, '',
      `*Top TLs (${state.months.cur})*`, ...topTls.map((g, i) => `${i + 1}. ${g.tlName || g.tlKey} – ${fmt(g.tlCurTotal || 0)}`), '', '*Top Agents*', ...topAgents.map((a, i) => `${i + 1}. ${a.name} – ${fmt(a.curTotal)}`), sig()].filter((l) => l !== null).join('\n');
  }
  async function shareSummary(kind) {
    if (!FF.auth.can('share')) return U.toast('No share permission', 'err');
    const text = summaryText();
    if (kind === 'mail') { location.href = U.mailLink(`${FF.config.brand} · Performance summary`, text, FF.config.contacts.teamEmail); return; }
    await U.copyText(text);
    window.open(U.waLink(text, FF.config.contacts.teamWhatsapp), '_blank', 'noopener');
    U.toast('Summary copied — opening WhatsApp');
  }

  /** Settings diagnostics hook. Data mismatches are deliberately returned as source findings,
      not as browser-fixable issues: changing CSS or a displayed number would hide a bad sheet. */
  async function diagnostics() {
    await ensureLoaded();
    await Promise.allSettled([S.need('agentClass'), S.need('daily')]);
    const idx = reconcileAuthoritative() || state.authoritative || authoritativeIndex();
    const findings = [];
    const daily = (idx && idx.daily) || [];
    const exactTotal = idx ? U.sum(daily.filter((r) => r.ym === idx.cur), (r) => r.n) : 0;
    const reportTotal = U.sum(state.agents.filter((a) => !a.isMaster), (a) => Number(a.reportCurTotal !== undefined ? a.reportCurTotal : a.curTotal) || 0);
    const classTotal = idx ? U.sum([...idx.byName.values()], (x) => x.cur.total) : 0;
    const latest = idx && idx.latest;
    if (exactTotal > 0 && reportTotal !== exactTotal) {
      findings.push({
        id: 'ff-authoritative-issuance-mismatch', severity: 'high', category: 'Data source', safe: false,
        page: 'Performance', selector: 'FF EIR daily + REPORT issuance totals',
        context: `${idx.cur} · EIR ${fmt(exactTotal)} vs REPORT ${fmt(reportTotal)}`,
        explanation: `Performance ke duplicated REPORT issuance columns ${fmt(reportTotal)} were showing, but in the authoritative EIR FF ledger ${fmt(exactTotal)} tags.`,
        suggestion: 'Keep the EIR daily/class aggregate as the source; refresh/repair the REPORT snapshot or its mapping. It is not safe to Fix this finding in the browser.'
      });
    }
    if (exactTotal > 0 && classTotal > 0 && classTotal !== exactTotal) {
      findings.push({
        id: 'ff-class-daily-mismatch', severity: 'high', category: 'Data source', safe: false,
        page: 'Performance', selector: 'FF EIR agentClass vs daily', context: `${idx.cur} · class ${fmt(classTotal)} vs daily ${fmt(exactTotal)}`,
        explanation: 'Two grouped EIR views are giving different totals for the same month.',
        suggestion: 'Investigate the Google Sheet EIR query/mapping, duplicate tag IDs, or date/type grouping at the source; no UI-only fix was applied.'
      });
    }
    const errors = S.state && S.state.errors ? S.state.errors : {};
    Object.entries(errors).filter(([, err]) => err).forEach(([key, err]) => findings.push({
      id: `ff-dataset-${key}`, severity: 'high', category: 'Data source', safe: false, page: 'Data loading', selector: `FF.store.${key}`,
      context: `${key} dataset`, explanation: `Dataset did not load: ${err.message || err}`, suggestion: 'Refresh and check the Google Sheet/proxy connection and column mapping.'
    }));
    if (!latest) findings.push({ id: 'ff-no-latest-date', severity: 'medium', category: 'Stale data', safe: false, page: 'Performance', selector: 'EIR date column', context: 'No valid FF EIR date', explanation: 'No valid latest issuance date was found in EIR.', suggestion: 'Verify the EIR date column and date values in Settings → Sheets & tabs / Data source.' });
    else {
      const age = Math.max(0, Math.floor((Date.now() - latest.getTime()) / 86400000));
      if (age > 2) findings.push({ id: 'ff-stale-snapshot', severity: age > 7 ? 'high' : 'medium', category: 'Stale data', safe: false, page: 'Performance', selector: 'FF EIR latest date', context: `${U.labelDate(latest, true)} · ${age} din old`, explanation: 'The latest FF issuance snapshot is outside the expected freshness window.', suggestion: 'Refresh; if the source has a new date entry, check the EIR date mapping.' });
    }
    return { findings, authoritative: { ym: idx && idx.cur, exactTotal, reportTotal, classTotal, latest: latest ? U.dateKey(latest) : '' }, scannedAt: Date.now() };
  }

  // 📋 v3.31 — KPI drill lists (kpiDetail): card ki ginti = list ki ginti
  if (FF.kpiDetail && FF.kpiDetail.registerList) {
    const agentCols = () => [['Agent', (a) => `<b>${esc(a.name)}</b> <small class="dim">${esc(a.agentId || '')}</small>`], ['TL', (a) => esc(tlLabel(a) || '—')], ['Priority', (a) => esc(a.priority || '—')], ['Status', (a) => esc(stripEmoji(a.agentStatus) || '—')], [`${state.months.last.slice(0, 3)} total`, (a) => fmt(a.lastTotal), 1], [`${state.months.cur.slice(0, 3)} total`, (a) => `<b>${fmt(a.curTotal)}</b>`, 1], ['Stock', (a) => fmt(a.stockTotal), 1]];
    FF.kpiDetail.registerList('perf.agents', () => {
      const rows = [...state.filtered].sort((a, b) => b.curTotal - a.curTotal);
      return { kicker: 'FF Performance · agents', unit: 'agents', rows, columns: agentCols(), agent: (a) => ({ name: a.name, id: a.agentId, ch: 'ff' }),
        sub: `Active <b>${fmt(rows.filter((a) => a.hasIssuance).length)}</b> · ${esc(state.months.cur)} <b>${fmt(U.sum(rows, (a) => a.curTotal))}</b> · ${esc(state.months.last)} <b>${fmt(U.sum(rows, (a) => a.lastTotal))}</b> · stock <b>${fmt(U.sum(rows, (a) => a.stockTotal))}</b>`,
        subShort: `${esc(state.months.cur)} ${fmt(U.sum(rows, (a) => a.curTotal))}` };
    });
    const stockCols = (key) => [['Agent', (a) => `<b>${esc(a.name)}</b> <small class="dim">${esc(a.agentId || '')}</small>`], ['TL', (a) => esc(tlLabel(a) || '—')], ['VC4', (a) => fmt(a.stockVc4), 1], ['Commercial', (a) => fmt(a.stockNvc4), 1], ['Total', (a) => `<b>${fmt(a.stockTotal)}</b>`, 1], ['Cover (VC4 din)', (a) => (a.agentStockDays != null ? fmt(a.agentStockDays) : '—'), 1], ['Priority', (a) => esc(a.priority || '—')]].map((c) => (key && c[0] === key ? [c[0], (a) => `<b class="sug-chip">${fmt(key === 'VC4' ? a.stockVc4 : a.stockNvc4)}</b>`, 1] : c));
    const stockList = (name, filt, key, title) => FF.kpiDetail.registerList(name, () => {
      const field = key === 'VC4' ? 'stockVc4' : key === 'Commercial' ? 'stockNvc4' : 'stockTotal';
      const rows = stockReportRows().filter(filt).sort((a, b) => (b[field] || 0) - (a[field] || 0));
      return { kicker: `FF Stock Report · ${title}`, unit: 'agents', rows, columns: stockCols(key), agent: (a) => ({ name: a.name, id: a.agentId, ch: 'ff' }),
        headline: name === 'perf.stock.holders' ? null : { value: U.sum(rows, (a) => a[field] || 0), unit: `tags${key ? ` ${key}` : ''} stock` },
        sub: `VC4 <b>${fmt(U.sum(rows, (a) => a.stockVc4))}</b> · Commercial <b>${fmt(U.sum(rows, (a) => a.stockNvc4))}</b> · Total <b>${fmt(U.sum(rows, (a) => a.stockTotal))}</b>` };
    });
    stockList('perf.stock', () => true, '', 'total');
    stockList('perf.stock.vc4', (a) => (a.stockVc4 || 0) > 0, 'VC4', 'VC4');
    stockList('perf.stock.comm', (a) => (a.stockNvc4 || 0) > 0, 'Commercial', 'Commercial');
    stockList('perf.stock.holders', (a) => (a.stockTotal || 0) > 0, '', 'agents with stock');
    const tlCols = [['TL', (g) => `<b>${esc(g.tlName || g.tlKey)}</b>`], ['Agents', (g) => fmt(g.agentCount), 1], ['VC4 stock', (g) => fmt(g.tlStockVc4), 1], ['Total stock', (g) => fmt(g.tlStockTotal), 1], ['VC4 cover (din)', (g) => (g.tlVc4Days != null ? fmt(g.tlVc4Days) : '—'), 1], ['Alert', (g) => esc(stripEmoji(g.tlStockAlert) || '—')], ['This month', (g) => fmt(g.tlCurTotal), 1]];
    const tlList = (name, filt, title) => FF.kpiDetail.registerList(name, () => {
      const rows = state.tlGroups.filter(filt).sort((a, b) => (b.tlStockTotal || 0) - (a.tlStockTotal || 0));
      return { kicker: `FF Stock Report · ${title}`, unit: 'TLs', rows, columns: tlCols, tl: (g) => ({ name: g.tlName || g.tlKey, ch: 'ff' }), sub: `Stock <b>${fmt(U.sum(rows, (g) => g.tlStockTotal))}</b> · VC4 <b>${fmt(U.sum(rows, (g) => g.tlStockVc4))}</b>` };
    });
    tlList('perf.tl.risk', (g) => /risk|low|critical|urgent/i.test(clean(g.tlStockAlert)) && !/stock ok/i.test(clean(g.tlStockAlert)), 'TL stock risk');
    tlList('perf.tl.over', (g) => /over ?stock/i.test(clean(g.tlStockAlert)), 'Over-stocked TLs');
    FF.kpiDetail.registerList('perf.attention', () => {
      const al = alertBuckets();
      const rows = [
        ...al.lowStock.map((g) => ({ type: '🔴 TL low stock', name: g.tlName || g.tlKey, tl: g, cur: g.tlCurTotal, stock: g.tlStockTotal, note: stripEmoji(g.tlStockAlert) })),
        ...al.overStock.map((g) => ({ type: '🟠 TL over stock', name: g.tlName || g.tlKey, tl: g, cur: g.tlCurTotal, stock: g.tlStockTotal, note: stripEmoji(g.tlStockAlert) })),
        ...al.deGrowth.map((a) => ({ type: '📉 De-growth', name: a.name, agent: a, cur: a.curTotal, stock: a.stockTotal, note: stripEmoji(a.agentStatus) })),
        ...al.wrongVrn.map((a) => ({ type: '⚠️ Wrong VRN', name: a.name, agent: a, cur: a.curTotal, stock: a.stockTotal, note: `${fmt(a.wrongVrn)} wrong VRN` }))
      ];
      return { kicker: 'FF Performance · needs attention', unit: 'items', rows, agent: (r) => (r.agent ? { name: r.agent.name, id: r.agent.agentId, ch: 'ff' } : null),
        columns: [['Type', (r) => esc(r.type)], ['Agent / TL', (r) => `<b>${esc(r.name)}</b>`], ['Detail', (r) => esc(r.note || '—')], ['This month', (r) => fmt(r.cur), 1], ['Stock', (r) => fmt(r.stock), 1]],
        sub: `TL stock <b>${fmt(al.lowStock.length + al.overStock.length)}</b> · De-growth <b>${fmt(al.deGrowth.length)}</b> · Wrong VRN <b>${fmt(al.wrongVrn.length)}</b>` };
    });
  }
  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('click', (e) => {
      if (!e.target || !e.target.closest || !e.target.closest('#drawer')) return;
      const shareWa = e.target.closest('[data-pf-share-wa]');
      if (shareWa) { const g = state.allTlGroups.find((x) => (x.tlName || x.tlKey) === shareWa.dataset.pfShareWa); if (g) { const t = dispatchReadyText(g); const link = U.waLink(t, FF.config.contacts.teamWhatsapp); if (link) window.open(link, '_blank', 'noopener'); U.toast('Opening WhatsApp'); } return; }
      const shareCsv = e.target.closest('[data-pf-share-csv]');
      if (shareCsv) {
        if (!FF.auth.can('export')) return U.toast('No download permission', 'err');
        const g = state.allTlGroups.find((x) => (x.tlName || x.tlKey) === shareCsv.dataset.pfShareCsv);
        if (!g) return;
        const bs = basis(), days = U.suggestDays();
        const rows = [...g.agents].map((a) => {
          const sv = Math.max(0, Math.ceil((a.curVc4 / bs.days) * days - a.stockVc4));
          const sc = Math.max(0, Math.ceil((a.curNvc4 / bs.days) * days - a.stockNvc4));
          const so = stockOutDate(a.stockTotal, (a.curTotal || 0) / bs.days);
          return [a.name, a.agentId, a.agentPriority, a.curVc4, a.curNvc4, a.stockVc4, a.stockNvc4, a.stockTotal, sv, sc, sv + sc, so ? so.key : ''];
        });
        U.downloadCsv(`dispatch-ready-${U.slug(g.tlName || g.tlKey)}-${U.stamp()}.csv`, ['Agent', 'ID', 'Priority', 'VC4 MTD', 'Comm MTD', 'VC4 stock', 'Comm stock', 'Stock total', 'Sug VC4', 'Sug Comm', 'Sug total', 'Stock khatam'], rows);
        U.toast('Dispatch-ready CSV downloaded ✓');
        return;
      }
      const agentEl = e.target.closest('[data-agent]');
      if (agentEl) { openAgent(Number(agentEl.dataset.agent)); return; }
      const tlEl = e.target.closest('[data-tl]');
      if (tlEl) { openTl(tlEl.dataset.tl); return; }
    });
  }
  /** All FF agents as perfWatch rows (Agent Targets reuses the same segments). */
  function watchRows() {
    const pri = (a) => { const v = String(a.priority || a.agentPriority || ''); return /high/i.test(v) ? 'High' : /medium/i.test(v) ? 'Medium' : /low/i.test(v) ? 'Low' : ''; };
    return state.agents.map((a) => ({ n: a.name, id: a.agentId || a.id, tl: tlLabel(a), direct: !!a.tlExcluded, last: a.lastTotal, cur: a.curTotal, g: a.growthNum, recent: a.weekTotal, stock: a.stockTotal, pri: pri(a), inact: a.inactiveDays, run: a.avgTotal, ref: a.__row }));
  }
  FF.pages.performance = { title: 'Performance', watchRows, render, openAgent, openTl, reset, ensureLoaded, diagnostics, authoritativeIndex, agents: () => { if (S.get('agentClass') || S.get('daily')) reconcileIfStale(); return state.agents; }, daysElapsed: () => state.daysElapsed, dayLabels: () => state.dayLabels };
  // Sidebar shortcut: First Forward → 📋 Stock Report opens the Performance page on the Stock Report view.
  FF.pages.stockReport = { title: 'Stock Report', render: (root, params) => { state.view = 'stock'; return render(root, { ...(params || {}), view: 'stock' }); } };
})(window.FF);
