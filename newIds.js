/* 🆕 New IDs · Stock Mapped — StockDataa agent IDs (stock mapped by a TL) that are not in Agent master (Sheet4) yet.
   Class-wise stock, total, first seen, issued yet. Source: GET /api/new-ids → stockMapped (server StockDataa − Sheet4). */
window.FF = window.FF || {};
FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc;
  const state = { data: null, q: '', sort: 'last', q1: '', sort1: 'last', f: 'all', busy: false, tab: 'new', sq: '', sres: null, sbusy: false, serr: '' };

  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ymLabel = (ym) => { const [y, m] = String(ym).split('-'); return `${MN[Number(m) - 1] || m} ${String(y).slice(2)}`; };
  // 🏷️ v3.125.955 — first-issuance list (EIR agents not in Sheet4) is back as its own tab.
  function visibleFirst() {
    const d = state.data; if (!d) return [];
    const q = state.q1.trim().toLowerCase();
    let rows = d.rows.filter((r) => !q || [r.name, r.id, r.legacyId, r.assistId, r.assistName].some((v) => String(v || '').toLowerCase().includes(q)));
    if (state.sort1 === 'total') rows = rows.slice().sort((a, b) => b.total - a.total);
    else if (state.sort1 === 'name') rows = rows.slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
    return rows;
  }
  function exportFirstXlsx() {
    const d = state.data, rows = visibleFirst(); if (!d) return;
    const header = ['Agent Name', 'Agent ID', 'Legacy ID', 'Assistant ID', 'Assistant Name', ...d.months.map(ymLabel), 'Total'];
    const body = rows.map((r) => [r.name, r.id, r.legacyId, r.assistId, r.assistName, ...d.months.map((m) => r.months[m] || 0), r.total]);
    FF.xlsx.download(`new-agent-ids-${U.stamp()}.xlsx`, [{ name: 'New IDs', header, rows: body }]);
  }
  // 🆕 v3.125.953 — New IDs · Stock Mapped (replaces the old EIR-only list): agent IDs that have stock in StockDataa
  //    but are not in Agent Details (Sheet4) yet — new IDs a TL created and mapped stock to, before their first issuance.
  const CLS_C = { VC4: '#2563eb', VC5: '#0f766e', VC6: '#b45309', VC7: '#475569', VC12: '#c72f72', VC15: '#0e7490', VC16: '#7c2d12', VC20: '#1e3a8a' };
  const clsOrder = (c) => { const m = String(c).match(/\d+/); return m ? Number(m[0]) : 999; };
  const dmy = (k) => { const m = String(k || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : '—'; };
  function sm() { return (state.data && state.data.stockMapped) || { rows: [], summary: {}, tls: [] }; }
  function visible() {
    const q = state.q.trim().toLowerCase();
    let rows = sm().rows.filter((r) => (!q || [r.name, r.id, r.tl].some((v) => String(v || '').toLowerCase().includes(q))) && (state.f === 'all' || (state.f === 'no' ? !r.issued : r.issued)));
    if (state.sort === 'total') rows = rows.slice().sort((a, b) => b.total - a.total);
    else if (state.sort === 'name') rows = rows.slice().sort((a, b) => String(a.name).localeCompare(String(b.name)));
    else if (state.sort === 'new') rows = rows.slice().sort((a, b) => a.days - b.days);
    return rows;
  }
  const clsList = (o) => Object.entries(o || {}).sort((a, b) => clsOrder(a[0]) - clsOrder(b[0]));
  function exportXlsx() {
    const rows = visible(); if (!state.data) return;
    const all = [...new Set(sm().rows.flatMap((r) => Object.keys(r.cls)))].sort((a, b) => clsOrder(a) - clsOrder(b));
    const header = ['Agent ID', 'Agent Name', 'TL (stock sheet)', ...all, 'Total', 'First seen', 'Days', 'Issued tags', 'Status'];
    const body = rows.map((r) => [r.id, r.name, r.tl, ...all.map((c) => r.cls[c] || 0), r.total, dmy(r.firstSeen), r.days, r.issued, r.issued ? 'Issuing · add to Sheet4' : 'Not in Sheet4']);
    FF.xlsx.download(`new-ids-stock-mapped-${U.stamp()}.xlsx`, [{ name: 'New IDs Stock Mapped', header, rows: body }]);
  }
  // ===================================================================================================
  // 🆕 v3.125.879 — Sheet4 search: every match now carries issuance (month before last · last month ·
  //    this month), change vs the same days of last month, month-end estimate, stock, days of stock and
  //    the current-month status. One table, summary cards on top, filters, Excel with every column.
  // ===================================================================================================
  const S4 = { enrich: null, stockReady: false, filter: 'all' };
  const normId = (v) => String(v == null ? '' : v).toUpperCase().replace(/[.]0+$/, '').replace(/\s+/g, '');
  const normName = (v) => String(v == null ? '' : v).toUpperCase().replace(/\s+/g, ' ').trim();
  const fmtN = (v) => (v == null ? '—' : U.fmt(v));
  async function s4Ledger() {
    let daily = null;
    try { daily = await FF.store.need('daily'); } catch { daily = null; }
    let rows = Array.isArray(daily) ? daily : [];
    if (FF.gv && typeof FF.gv.issuanceRows === 'function') {
      const gvRows = FF.gv.issuanceRows();
      if (Array.isArray(gvRows) && gvRows.length) rows = rows.filter((r) => r.channel !== 'GV Partner').concat(gvRows.map((r) => ({ key: r.key || (r.date ? U.dateKey(r.date) : ''), n: r.n || 1, agentId: r.agentId || '', agentName: r.agentName || '', channel: 'GV Partner' })));
    }
    if (FF.filters && FF.filters.ffLagOn && FF.filters.ffLagOn()) rows = rows.filter((r) => FF.filters.ffVisible(r));
    return rows;
  }
  /** month buckets per agent (by ID and by name) from the issuance ledger */
  function s4Index(rows) {
    const byId = new Map(), byName = new Map();
    const add = (map, k, r) => {
      if (!k) return;
      let a = map.get(k); if (!a) { a = { ym: new Map(), days: new Map(), last: '', ch: r.channel === 'GV Partner' ? 'gv' : 'ff' }; map.set(k, a); }
      const key = String(r.key || ''); if (!key) return;
      const ym = key.slice(0, 7), n = Number(r.n) || 1;
      a.ym.set(ym, (a.ym.get(ym) || 0) + n);
      a.days.set(key, (a.days.get(key) || 0) + n);
      if (key > a.last) a.last = key;
    };
    let maxKey = '';
    rows.forEach((r) => { add(byId, normId(r.agentId), r); add(byName, normName(r.agentName), r); if (r.key && r.key > maxKey) maxKey = r.key; });
    return { byId, byName, maxKey };
  }
  function s4Stock(m, ch) {
    if (!FF.stockAge || !FF.stockAge.forAgent) return null;
    const keys = [m.newId, m.id, m.name].filter(Boolean);
    for (const c of ch === 'gv' ? ['gv', 'ff'] : ['ff', 'gv']) {
      try { const n = FF.stockAge.forAgent(keys, c); if (n && n.total) return (n.total.core || 0) + (n.total.comm || 0); } catch { /* next */ }
    }
    return FF.stockAge.status && FF.stockAge.status().ready ? 0 : null;
  }
  function s4Enrich() {
    const res = state.sres, ix = S4.ledger; if (!res || !ix) return null;
    const maxKey = ix.maxKey || U.dateKey(new Date());
    const ym = maxKey.slice(0, 7), ym1 = U.prevMonthKey(ym), ym2 = U.prevMonthKey(ym1);
    const od = Number(maxKey.slice(8)) || 1, md = U.daysInMonth(ym);
    const out = [];
    res.results.forEach((r) => {
      if (!r.matches.length) { out.push({ term: r.term, missing: true }); return; }
      r.matches.forEach((m, i) => {
        const hits = [normId(m.newId), normId(m.id), normId(m.assistId)].filter(Boolean).map((k) => ix.byId.get(k)).filter(Boolean);
        const a = hits[0] || ix.byName.get(normName(m.name)) || null;
        const get = (k) => (a ? a.ym.get(k) || 0 : 0);
        const cur = get(ym), p1 = get(ym1), p2 = get(ym2);
        let p1Same = 0; if (a) a.days.forEach((v, k) => { if (k.startsWith(ym1) && Number(k.slice(8)) <= od) p1Same += v; });
        const est = od >= md ? cur : Math.round((cur / od) * md);
        const ch = a ? a.ch : 'ff';
        const stock = s4Stock(m, ch);
        const perDay = cur / od;
        const status = cur ? 'active' : p1 ? 'in1' : p2 ? 'in2' : a ? 'in3' : 'none';
        out.push({ term: i ? '' : r.term, m, ch, cur, p1, p2, p1Same, growth: p1Same ? ((cur - p1Same) / p1Same) * 100 : (cur ? null : null), est, stock, days: stock && perDay ? Math.round(stock / perDay) : null, status, last: a ? a.last : '', more: i === r.matches.length - 1 ? r.more : 0 });
      });
    });
    return { rows: out, ym, ym1, ym2, od, maxKey };
  }
  const S4_STATUS = { active: ['Active', 'nid-s-ok'], in1: ['Inactive this month', 'nid-s-warn'], in2: ['Inactive 2 months', 'nid-s-orange'], in3: ['Inactive 2+ months', 'nid-s-grey'], none: ['No issuance', 'nid-s-grey'], missing: ['Not found', 'nid-s-bad'] };
  function searchHtml() {
    const res = state.sres, E = S4.enrich;
    const terms = state.sq.split(/[\n,;\t]+/).map((x) => x.trim()).filter(Boolean);
    const nIds = terms.filter((t) => /^[A-Za-z]{0,4}\d{4,}$/.test(t)).length;
    const input = `<div class="card nid-s4"><div class="card-body">
      <label class="nid-s4-lbl" for="nid-sq">Paste Agent IDs, New IDs or names — one per line, or separated by comma</label>
      <textarea id="nid-sq" class="input mono" data-nid-sq rows="4" style="width:100%" placeholder="20354013&#10;6108274&#10;rohit panthi">${esc(state.sq)}</textarea>
      <div class="nid-s4-bar">
        ${terms.length ? `<span class="nid-pill">${U.fmt(terms.length)} entries · ${U.fmt(nIds)} IDs · ${U.fmt(terms.length - nIds)} names</span>` : ''}
        <span class="dim small">ID = exact match · name = contains</span><span style="flex:1"></span>
        ${state.sbusy ? '<span class="dim small">⏳ searching…</span>' : ''}
        <button class="btn" data-nid-sclear>Clear</button><button class="btn primary" data-nid-search>🔎 Search Sheet4</button>
      </div>
      ${state.serr ? `<p style="color:#b91c1c;margin:8px 0 0">❌ ${esc(state.serr)}</p>` : ''}
    </div></div>`;
    if (!res) return input;
    if (!E) return input + '<div class="card"><div class="card-body dim">⏳ Adding issuance and stock…</div></div>';
    const found = E.rows.filter((r) => !r.missing), miss = E.rows.length - found.length;
    const act = found.filter((r) => r.status === 'active').length;
    const sum = (k) => found.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const stockKnown = found.some((r) => r.stock != null);
    const stockSum = stockKnown ? sum('stock') : null;
    const cur = sum('cur'), p1Same = sum('p1Same'), est = sum('est'), p1 = sum('p1');
    const g = p1Same ? ((cur - p1Same) / p1Same) * 100 : null;
    const idleStock = found.filter((r) => r.status !== 'active' && r.stock).length;
    const L = (k) => U.labelYM(k).replace(/ 20(\d\d)$/, ' $1');
    const gHtml = (v) => (v == null ? '<span class="dim">—</span>' : `<b class="${v >= 0 ? 'nid-up' : 'nid-down'}">${v >= 0 ? '▲' : '▼'} ${Math.abs(v).toFixed(1)}%</b>`);
    const cards = `<div class="nid-cards">
      <div class="nid-card"><span>Searched</span><b>${U.fmt(res.results.length)}</b><small>${U.fmt(res.results.length - miss)} found · ${U.fmt(miss)} not in Sheet4</small></div>
      <div class="nid-card nid-c-green"><span>Active in ${esc(L(E.ym))}</span><b>${U.fmt(act)} <em>/ ${U.fmt(found.length)}</em></b><small>${U.fmt(found.length - act)} not active this month</small></div>
      <div class="nid-card nid-c-blue"><span>${esc(L(E.ym))} MTD</span><b>${U.fmt(cur)}</b><small>${esc(L(E.ym1))} ${U.fmt(p1)} · ${esc(L(E.ym2))} ${U.fmt(sum('p2'))}</small></div>
      <div class="nid-card nid-c-blue"><span>Expected ${esc(L(E.ym))}</span><b>${U.fmt(est)}</b><small>vs ${esc(L(E.ym1))} same days ${gHtml(g)}</small></div>
      <div class="nid-card nid-c-orange"><span>Stock</span><b>${stockSum == null ? '…' : U.fmt(stockSum)}</b><small>${stockSum && cur ? `~${U.fmt(Math.round(stockSum / (cur / E.od)))} days at this pace` : stockSum == null ? 'reading stock…' : ''}</small></div>
      <div class="nid-card nid-c-red"><span>Needs attention</span><b>${U.fmt(idleStock + miss)}</b><small>${U.fmt(idleStock)} inactive with stock · ${U.fmt(miss)} not found</small></div>
    </div>`;
    const counts = { all: E.rows.length, active: act, inactive: found.length - act, missing: miss };
    const filt = (r) => S4.filter === 'all' || (S4.filter === 'missing' ? r.missing : S4.filter === 'active' ? r.status === 'active' : !r.missing && r.status !== 'active');
    const list = E.rows.filter(filt);
    const tabs = [['all', 'All'], ['active', 'Active'], ['inactive', 'Inactive'], ['missing', 'Not found']].map(([k, l]) => `<button type="button" class="seg-btn${S4.filter === k ? ' on' : ''}" data-nid-sf="${k}">${l} ${U.fmt(counts[k])}</button>`).join('');
    const prof = (m) => `#/masterSearch?q=${encodeURIComponent(m.name || m.id || '')}${m.newId ? `&id=${encodeURIComponent(m.newId)}` : ''}&k=agent`;
    let n = 0;
    const body = list.map((r) => {
      n++;
      if (r.missing) return `<tr class="nid-miss"><td class="dim">${n}</td><td><span class="nid-q">${esc(r.term)}</span></td><td><b>Not in Sheet4</b><div class="dim small">No Agent ID / New ID matched</div></td><td class="dim">—</td><td class="num dim">—</td><td class="num dim">—</td><td class="num nid-hl">—</td><td class="num dim">—</td><td class="num dim">—</td><td class="num nid-hs">—</td><td class="num dim">—</td><td><span class="nid-s nid-s-bad">Not found</span><div class="dim small">add it in Sheet4</div></td></tr>`;
      const m = r.m, st = S4_STATUS[r.status];
      return `<tr><td class="dim">${n}</td><td>${r.term ? `<span class="nid-q">${esc(r.term)}</span>` : ''}</td>
        <td><a href="${prof(m)}" class="nid-name">${esc(m.name || '—')}</a><div class="dim small">${m.id ? `Agent ${esc(m.id)}` : ''}${m.newId ? ` · New ${esc(m.newId)}` : ''}</div></td>
        <td><b>${esc(m.tlName || '—')}</b><div class="dim small">${esc(m.tlId || '')}${m.tlId ? ' · ' : ''}${r.ch === 'gv' ? 'GV' : 'FF'}</div></td>
        <td class="num dim">${fmtN(r.p2)}</td><td class="num dim">${fmtN(r.p1)}</td><td class="num nid-hl"><b>${fmtN(r.cur)}</b></td>
        <td class="num">${gHtml(r.growth)}</td><td class="num">${fmtN(r.est)}</td>
        <td class="num nid-hs"><b>${r.stock == null ? '…' : U.fmt(r.stock)}</b></td><td class="num dim">${r.days == null ? '—' : U.fmt(r.days)}</td>
        <td><span class="nid-s ${st[1]}">${st[0]}</span><div class="dim small">${r.last ? `last tag ${esc(U.labelDateKey(r.last, true))}` : 'no tag in the ledger'}</div></td></tr>${r.more ? `<tr><td></td><td colspan="11" class="dim small">+${r.more} more matches — make the search shorter / exact</td></tr>` : ''}`;
    }).join('');
    const table = `<div class="card nid-s4t"><div class="nid-s4-bar nid-s4-head"><div class="seg">${tabs}</div><span class="dim small">${esc(L(E.ym))} = 1–${E.od} · “vs ${esc(L(E.ym1))}” compares the same ${E.od} days</span><span style="flex:1"></span><button class="btn" data-nid-scopy>Copy IDs</button><button class="btn primary" data-nid-sxlsx>⬇️ Excel</button></div>
      <div class="table-wrap"><table class="tbl nid-tbl"><thead><tr><th>#</th><th>Searched</th><th>Agent · IDs</th><th>TL</th><th class="num">${esc(L(E.ym2))}</th><th class="num">${esc(L(E.ym1))}</th><th class="num nid-hl">${esc(L(E.ym))} MTD</th><th class="num">vs ${esc(L(E.ym1))}</th><th class="num">Exp. ${esc(L(E.ym))}</th><th class="num nid-hs">Stock</th><th class="num">Days</th><th>${esc(L(E.ym))} status</th></tr></thead>
      <tbody>${body || '<tr><td colspan="12" class="dim">Nothing in this filter.</td></tr>'}</tbody>
      <tfoot><tr><td></td><td>Total</td><td>${U.fmt(found.length)} found</td><td></td><td class="num">${U.fmt(sum('p2'))}</td><td class="num">${U.fmt(p1)}</td><td class="num">${U.fmt(cur)}</td><td class="num">${gHtml(g)}</td><td class="num">${U.fmt(est)}</td><td class="num">${stockSum == null ? '…' : U.fmt(stockSum)}</td><td class="num">${stockSum && cur ? `~${U.fmt(Math.round(stockSum / (cur / E.od)))}` : '—'}</td><td>${U.fmt(act)} active · ${U.fmt(found.length - act)} not</td></tr></tfoot></table></div>
      <p class="dim small" style="margin:8px 14px 12px">Tap a name → its Master Search profile · Sheet4 has ${U.fmt(res.total)} rows · issuance from EIR / GV Master up to ${esc(U.labelDateKey(E.maxKey, true))}</p></div>`;
    return input + cards + table;
  }
  async function s4Fill() {
    S4.enrich = null; paint();
    try {
      if (!S4.ledger || Date.now() - (S4.ledgerAt || 0) > 5 * 60e3) { S4.ledger = s4Index(await s4Ledger()); S4.ledgerAt = Date.now(); }
    } catch (e) { S4.ledger = { byId: new Map(), byName: new Map(), maxKey: '' }; }
    S4.enrich = s4Enrich(); paint();
    // stock index may still be loading → fill the stock column when it is ready
    try {
      if (!FF.stockAge && FF.lazy && FF.lazy.inject) await FF.lazy.inject('stockAge');
      if (FF.stockAge && FF.stockAge.ready && !(FF.stockAge.status && FF.stockAge.status().ready)) {
        await Promise.race([FF.stockAge.ready(), new Promise((r) => setTimeout(r, 180000))]);
        if (state.sres) { S4.enrich = s4Enrich(); paint(); }
      } else if (state.sres) { S4.enrich = s4Enrich(); paint(); }
    } catch { /* stock optional */ }
  }
  async function runSearch() {
    const ta = state.root.querySelector('[data-nid-sq]'); if (ta) state.sq = ta.value;
    if (!state.sq.trim()) { state.serr = 'Enter an ID or name.'; return paint(); }
    state.sbusy = true; state.serr = ''; S4.filter = 'all'; paint();
    try { state.sres = await FF.auth.api('/api/agent-master-search', 'POST', { terms: state.sq.split(/[\n,;\t]+/).map((x) => x.trim()).filter(Boolean) }); }
    catch (e) { state.serr = e && e.message ? e.message : 'Search fail'; }
    state.sbusy = false;
    if (state.sres) s4Fill(); else paint();
  }
  function searchXlsx() {
    const E = S4.enrich; if (!state.sres) return;
    if (!E) return U.toast && U.toast('Still adding issuance — try in a moment.', 'warn');
    const L = (k) => U.labelYM(k);
    const st = (r) => (r.missing ? 'Not found' : S4_STATUS[r.status][0]);
    const body = E.rows.map((r) => (r.missing ? [r.term, '', 'NOT FOUND', '', '', '', '', '', '', '', '', '', '', '', 'Not found', '']
      : [r.term, r.m.id || '', r.m.name || '', r.m.newId || '', r.m.tlId || '', r.m.tlName || '', r.ch === 'gv' ? 'GV' : 'FF', r.p2, r.p1, r.cur, r.growth == null ? '' : Number(r.growth.toFixed(1)), r.est, r.stock == null ? '' : r.stock, r.days == null ? '' : r.days, st(r), r.last || '']));
    FF.xlsx.download(`sheet4-search-${U.stamp()}.xlsx`, [{ name: 'Sheet4 search', header: ['Searched', 'Agent ID', 'Name', 'New Agent ID', 'TL ID', 'TL Name', 'Channel', L(E.ym2), L(E.ym1), `${L(E.ym)} MTD`, `vs ${L(E.ym1)} same days %`, `Expected ${L(E.ym)}`, 'Stock', 'Days of stock', `${L(E.ym)} status`, 'Last tag'], rows: body }]);
  }
  function searchCopy() {
    const E = S4.enrich; if (!E) return;
    const ids = E.rows.filter((r) => !r.missing).map((r) => r.m.id || r.m.newId).filter(Boolean);
    try { navigator.clipboard.writeText(ids.join('\n')); U.toast && U.toast(`${ids.length} IDs copied`, 'ok'); } catch { /* clipboard blocked */ }
  }
  function paint() {
    const root = state.root; if (!root) return;
    const mount = root.querySelector('[data-nid-body]'); if (!mount) return;
    const tabs = `<div class="seg" style="margin-bottom:12px"><button type="button" class="seg-btn${state.tab === 'first' ? ' on' : ''}" data-nid-tab="first">🏷️ New IDs (first issuance)${state.data && state.data.summary && state.data.summary.count ? ` <b class="nid-badge nid-badge-b">${U.fmt(state.data.summary.count)}</b>` : ''}</button><button type="button" class="seg-btn${state.tab === 'new' ? ' on' : ''}" data-nid-tab="new">🆕 New IDs · Stock Mapped${sm().summary.ids ? ` <b class="nid-badge">${U.fmt(sm().summary.ids)}</b>` : ''}</button><button type="button" class="seg-btn${state.tab === 'search' ? ' on' : ''}" data-nid-tab="search">🔎 Sheet4 search</button></div>`;
    if (state.tab === 'search') { mount.innerHTML = tabs + searchHtml(); return; }
    if (state.tab === 'first') { paintFirst(mount, tabs); return; }
    paintNew(mount, tabs);
  }
  function paintFirst(mount, tabs) {
    const d = state.data;
    if (!d) { mount.innerHTML = tabs + `<div class="card"><div class="card-body dim">${state.err ? `❌ ${esc(state.err)}` : '⏳ Matching EIR and Sheet4… (first time 10-30 sec)'}</div></div>`; return; }
    const rows = visibleFirst(), s = d.summary || {};
    const months = d.months.slice(-6);
    mount.innerHTML = tabs + `
      <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:12px">
        <div style="flex:1 1 180px;padding:14px 16px;border-radius:14px;background:var(--card,#fff);border:1px solid rgba(37,99,235,.25);box-shadow:0 1px 4px rgba(0,0,0,.06)"><div style="font-size:26px;font-weight:800;color:#1e3a8a">${U.fmt(s.count)}</div><div style="font-size:13px;color:#475569;margin-top:2px">🏷️ New agents (first issuance, not in Sheet4)</div></div>
        <div style="flex:1 1 180px;padding:14px 16px;border-radius:14px;background:var(--card,#fff);border:1px solid rgba(37,99,235,.25);box-shadow:0 1px 4px rgba(0,0,0,.06)"><div style="font-size:26px;font-weight:800;color:#1e3a8a">${U.fmt(s.tags)}</div><div style="font-size:13px;color:#475569;margin-top:2px">Total tags issued</div></div>
        <div style="flex:1 1 180px;padding:14px 16px;border-radius:14px;background:var(--card,#fff);border:1px solid rgba(37,99,235,.25);box-shadow:0 1px 4px rgba(0,0,0,.06)"><div style="font-size:26px;font-weight:800;color:#1e3a8a">${U.fmt(s.activeThisMonth)}</div><div style="font-size:13px;color:#475569;margin-top:2px">This month active${s.curYm ? ` (${esc(ymLabel(s.curYm))})` : ''}</div></div>
        <div style="flex:1 1 180px;padding:14px 16px;border-radius:14px;background:var(--card,#fff);border:1px solid rgba(37,99,235,.25);box-shadow:0 1px 4px rgba(0,0,0,.06)"><div style="font-size:26px;font-weight:800;color:#1e3a8a">${U.fmt(s.newThisMonth)}</div><div style="font-size:13px;color:#475569;margin-top:2px">First issuance this month</div></div>
      </div>
      <div class="card"><div class="card-body">
        <div class="row" style="gap:8px;flex-wrap:wrap;align-items:center">
          <input class="input" data-nid-q1 placeholder="Search name / ID / assistant" value="${esc(state.q1)}" style="max-width:260px">
          <select class="input" data-nid-sort1 style="max-width:190px"><option value="last"${state.sort1 === 'last' ? ' selected' : ''}>Latest active first</option><option value="total"${state.sort1 === 'total' ? ' selected' : ''}>Highest issuance first</option><option value="name"${state.sort1 === 'name' ? ' selected' : ''}>Name A→Z</option></select>
          <button class="btn primary" data-nid-xlsx1>⬇️ Excel</button>
          <button class="btn" data-nid-refresh>🔄 Refresh</button>
          <span class="dim small">${U.fmt(rows.length)} agents · Sheet4 me ${U.fmt(d.registryCount)} IDs · ${esc(new Date(d.at).toLocaleTimeString('en-IN'))}</span>
        </div>
        <div class="table-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>#</th><th>Agent name</th><th>Agent ID</th><th>Assistant ID</th><th>Assistant</th>${months.map((m) => `<th class="num">${esc(ymLabel(m))}</th>`).join('')}<th class="num">Total</th></tr></thead>
        <tbody>${rows.slice(0, 500).map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name || '—')}</td><td class="mono">${esc(r.id)}</td><td class="mono">${esc(r.assistId || '—')}</td><td>${esc(r.assistName || '—')}</td>${months.map((m) => `<td class="num">${r.months[m] ? U.fmt(r.months[m]) : '·'}</td>`).join('')}<td class="num"><b>${U.fmt(r.total)}</b></td></tr>`).join('') || `<tr><td colspan="${6 + months.length}" class="dim">🎉 No new ID — all are in Sheet4.</td></tr>`}</tbody></table></div>
        ${rows.length > 500 ? `<p class="dim small">Showing the first 500 — the rest in Excel.</p>` : ''}
        <p class="dim small">Months: the last 6 in the table, the full month-wise in Excel. As soon as an entry is made in Sheet4 the ID leaves the list (🔄 Refresh).</p>
      </div></div>`;
  }
  function paintNew(mount, tabs) {
    const d = state.data;
    if (!d) { mount.innerHTML = tabs + `<div class="card"><div class="card-body dim">${state.err ? `❌ ${esc(state.err)}` : '⏳ Matching StockDataa and Sheet4… (first time 10-30 sec)'}</div></div>`; return; }
    const M = sm(), s = M.summary || {}, rows = visible();
    const chip = (c, n) => `<span class="nid-cls" style="background:${CLS_C[c] || '#334155'}">${esc(c)} ${U.fmt(n)}</span>`;
    const tlTop = (M.tls || []).slice(0, 3).map((t) => `${esc(t.tl)} ${t.ids}`).join(' · ');
    mount.innerHTML = tabs + `
      <div class="nid-info"><b>What this shows:</b> agent IDs that already have stock in <b>StockDataa</b> but are <b>not in Agent Details (Sheet4)</b> yet — new IDs a TL created and mapped stock to, before their first issuance. Checked every 30 min.</div>
      ${M.err ? `<p class="dim small">⚠️ StockDataa did not load: ${esc(M.err)}</p>` : ''}
      <div class="nid-cards">
        <div class="nid-card nid-c-orange"><span>🆕 New IDs with stock</span><b>${U.fmt(s.ids || 0)}</b><small>${s.today ? `+${U.fmt(s.today)} today` : 'none new today'}</small></div>
        <div class="nid-card nid-c-blue"><span>Stock on them</span><b>${U.fmt(s.tags || 0)}</b><small>tags · ${clsList(s.cls).map(([c, n]) => `${esc(c)} ${U.fmt(n)}`).join(' · ') || '—'}</small></div>
        <div class="nid-card"><span>Under TLs</span><b>${U.fmt((M.tls || []).length)}</b><small>${tlTop || '—'}</small></div>
        <div class="nid-card nid-c-red"><span>Waiting longest</span><b>${U.fmt(s.oldest || 0)} <em>days</em></b><small>stock mapped, no issuance yet</small></div>
      </div>
      <div class="card nid-s4t">
        <div class="nid-s4-head" style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between">
          <b style="font-size:15px">🆕 New IDs · Stock Mapped <span class="dim small" style="font-weight:500">· FF StockDataa vs Sheet4</span></b>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
            <input class="input" data-nid-q placeholder="Agent ID / name / TL" value="${esc(state.q)}" style="max-width:220px" aria-label="Search">
            <button type="button" class="nid-f${state.f === 'all' ? ' on' : ''}" data-nid-f="all">All ${U.fmt(s.ids || 0)}</button>
            <button type="button" class="nid-f nid-f-no${state.f === 'no' ? ' on' : ''}" data-nid-f="no">No issuance ${U.fmt(s.noIssue || 0)}</button>
            <button type="button" class="nid-f nid-f-yes${state.f === 'yes' ? ' on' : ''}" data-nid-f="yes">Started issuing ${U.fmt(s.issuing || 0)}</button>
            <select class="input" data-nid-sort style="max-width:170px" aria-label="Sort"><option value="last"${state.sort === 'last' ? ' selected' : ''}>Waiting longest</option><option value="new"${state.sort === 'new' ? ' selected' : ''}>Newest first</option><option value="total"${state.sort === 'total' ? ' selected' : ''}>Most stock</option><option value="name"${state.sort === 'name' ? ' selected' : ''}>Name A→Z</option></select>
            <button class="btn" data-nid-xlsx>⬇️ Excel</button><button class="btn" data-nid-refresh>🔄 Refresh</button>
          </div>
        </div>
        <div class="table-wrap"><table class="tbl nid-tbl nid-sm"><thead><tr><th>#</th><th>Agent ID</th><th>Agent Name</th><th>TL (stock sheet)</th><th>Class-wise stock</th><th class="num">Total</th><th>First seen</th><th class="num">Issued yet?</th><th>Status</th><th></th></tr></thead>
        <tbody>${rows.slice(0, 500).map((r, i) => `<tr><td class="dim">${i + 1}</td><td class="mono">${esc(r.id)}</td><td><b>${esc(r.name || '—')}</b></td><td>${esc(r.tl || '—')}</td><td>${clsList(r.cls).map(([c, n]) => chip(c, n)).join(' ')}</td><td class="num"><b>${U.fmt(r.total)}</b></td><td>${esc(dmy(r.firstSeen))} · ${r.days === 0 ? '<b class="nid-today">new today</b>' : `<span${!r.issued && r.days >= 7 ? ' class="nid-late"' : ''}>${r.days} d</span>`}</td><td class="num">${r.issued ? `<b class="nid-up">✓ ${U.fmt(r.issued)} tags</b>` : '<span class="dim">—</span>'}</td><td>${r.issued ? '<span class="nid-s nid-s-ok">Issuing · add to Sheet4</span>' : '<span class="nid-s nid-s-warn">Not in Sheet4</span>'}</td><td><a class="nid-prof" href="#/masterSearch?q=${encodeURIComponent(r.id)}&id=${encodeURIComponent(r.id)}&ch=${encodeURIComponent('First Forward')}&k=agent">Profile →</a></td></tr>`).join('') || `<tr><td colspan="10" class="dim">🎉 No new ID with stock — every StockDataa agent is in Sheet4.</td></tr>`}
        ${rows.length ? `<tr class="nid-tot"><td colspan="5"><b>Total · ${U.fmt(rows.length)} IDs</b></td><td class="num"><b>${U.fmt(rows.reduce((t, r) => t + r.total, 0))}</b></td><td colspan="4"></td></tr>` : ''}</tbody></table></div>
        ${rows.length > 500 ? '<p class="dim small" style="margin:8px 14px">Showing the first 500 — the rest in Excel.</p>' : ''}
      </div>
      <div class="nid-two">
        <div class="card"><div class="card-body"><b>TL-wise</b>${(M.tls || []).map((t) => `<div class="nid-tlrow"><span>${esc(t.tl)}</span><span>${U.fmt(t.ids)} ID${t.ids === 1 ? '' : 's'} · ${U.fmt(t.tags)} tags</span></div>`).join('') || '<div class="dim">—</div>'}</div></div>
        <div class="card"><div class="card-body small" style="line-height:1.7"><b>Rules</b><br>• Match by Agent ID (new ID and legacy ID in Sheet4 col A/B).<br>• "First seen" = the stock allocation date, or the day the dashboard first saw this ID in StockDataa.<br>• Drops off the list as soon as it is added to Sheet4.<br>• Sheet4 ${U.fmt(d.registryCount)} IDs · checked ${esc(new Date(d.at).toLocaleTimeString('en-IN'))}</div></div>
      </div>`;
  }
  async function load(fresh) {
    if (state.busy) return; state.busy = true; state.err = '';
    try {
      for (let i = 0; i < 12; i++) {
        const out = await FF.auth.api(`/api/new-ids${fresh ? '?fresh=1' : ''}`);
        if (out && !out.pending) { state.data = out; break; }
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (!state.data) state.err = 'Loading now — press Refresh in a while.';
    } catch (e) { state.err = e && e.message ? e.message : 'Did not load'; }
    state.busy = false; paint();
  }
  function render(root) {
    state.root = root;
    const want = new URLSearchParams(location.hash.split('?')[1] || '').get('tab'); if (['first', 'new', 'search'].includes(want)) state.tab = want;
    root.innerHTML = `<div class="page nid-page"><div class="page-head"><div><h1>🆕 New IDs</h1>
      <p class="sub">Agent IDs not in <b>Agent master (Sheet4)</b> yet — 🏷️ first issuance in EIR, and 🆕 stock mapped in StockDataa (class-wise stock and total). The admin can change the Sheet4 link in Settings → Data source.</p></div></div>
      <div data-nid-body></div></div>`;
    paint();
    root.addEventListener('input', (e) => { if (e.target.matches('[data-nid-sq]')) state.sq = e.target.value; if (e.target.matches('[data-nid-q1]')) { state.q1 = e.target.value; const p = e.target.selectionStart; paint(); const q = root.querySelector('[data-nid-q1]'); if (q) { q.focus(); try { q.setSelectionRange(p, p); } catch { /* ignore */ } } return; } if (e.target.matches('[data-nid-q]')) { state.q = e.target.value; const p = e.target.selectionStart; paint(); const q = root.querySelector('[data-nid-q]'); if (q) { q.focus(); try { q.setSelectionRange(p, p); } catch { /* ignore */ } } } });
    root.addEventListener('change', (e) => { if (e.target.matches('[data-nid-sort]')) { state.sort = e.target.value; paint(); } if (e.target.matches('[data-nid-sort1]')) { state.sort1 = e.target.value; paint(); } });
    root.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-nid-tab]'); if (tb) { state.tab = tb.dataset.nidTab; paint(); return; }
      if (e.target.closest('[data-nid-search]')) { runSearch(); return; }
      if (e.target.closest('[data-nid-sxlsx]')) { searchXlsx(); return; }
      if (e.target.closest('[data-nid-scopy]')) { searchCopy(); return; }
      if (e.target.closest('[data-nid-sclear]')) { state.sq = ''; state.sres = null; S4.enrich = null; state.serr = ''; paint(); return; }
      const sf = e.target.closest('[data-nid-sf]'); if (sf) { S4.filter = sf.dataset.nidSf; paint(); return; }
      const ff = e.target.closest('[data-nid-f]'); if (ff) { state.f = ff.dataset.nidF; paint(); return; }
      if (e.target.closest('[data-nid-xlsx1]')) { exportFirstXlsx(); return; }
      if (e.target.closest('[data-nid-xlsx]')) exportXlsx();
      if (e.target.closest('[data-nid-refresh]')) { const mount = root.querySelector('[data-nid-body]'); if (mount) mount.insertAdjacentHTML('afterbegin', '<p class="dim small">⏳ Refreshing…</p>'); load(true); }
    });
    load(false);
  }
  FF.pages.newIds = { title: 'New IDs', render };
})(window.FF);
