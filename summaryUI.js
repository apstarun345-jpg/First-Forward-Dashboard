/* 🎨 AGENT / TL SUMMARY v2 (v3.45) — naya colourful interface, clickable KPI, source-explanation.
 *
 *  Do channel, ek hi design:  🟩 GV Partner  ·  🟦 First Forward
 *    • Hero card (gradient) — kaun, ID, TL, mobile, badges.
 *    • 8 bade KPI cards — har card par: number, VC4/Comm split, aur "sheet/ledger" cross-check chip.
 *      Card par click = us number ke NEECHE ki asli rows (GV Master tags: VRN barcode / TAG_ID / date /
 *      class / status / agent / TL) — drawer me, CSV download ke saath.
 *    • Har KPI ke saath ek line explanation: number kahan se aaya, kaunsa source final hai.
 *    • Class-wise table (colour bars), 6-months ka trend, TL ke liye agent table, ageing, alerts.
 *    • "🔍 Data check" panel — GV REPORT / GV Master / Tag Assignment ki heading mapping + jo bhi farq hai.
 *
 *  GV ke numbers FF.gvTruth se aate hain (GV Master ledger = final, Tag Assignment = stock, GV REPORT =
 *  cross-check). FF ke numbers ago jaise hi (EIR + REPORT + StockDataa) — sirf dikhne ka tarika naya hai.
 */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util;
  const esc = U.esc, clean = U.clean, fmt = U.fmt;
  const norm = (s) => clean(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const mob10 = (s) => { const d = String(s || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : d; };
  const MP = () => FF.masterProfile;
  const can = (perm) => { try { return !FF.auth || FF.auth.can(perm); } catch { return true; } };
  const canContacts = () => can('contacts');

  // ---- html bits -----------------------------------------------------------------------------------
  const pct = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '—' : `${Number(v) >= 0 ? '+' : ''}${Math.round(Number(v))}%`);
  function growthTone(v) { return v === null || v === undefined ? '' : Number(v) >= 0 ? 'good' : 'bad'; }
  function chipHtml(text, tone) { return `<span class="gs-chip ${tone || ''}">${text}</span>`; }
  const srcChip = (label, tone) => `<span class="gs-src ${tone || ''}">${label}</span>`;
  /** ledger (final) vs doosre sources — chip: "Sheet 332 (Δ +108)" */
  function crossChip(c) {
    if (!c || !c.others || !c.others.length) return '';
    return c.others.map((o) => `<span class="gs-x ${o.diff === 0 ? 'ok' : 'diff'}" title="${esc(o.label)}: ${fmt(o.value)} · final se farq ${o.diff > 0 ? '+' : ''}${fmt(o.diff)}">${esc(o.label.replace(/\s*\(.*\)\s*$/, ''))} <b>${fmt(o.value)}</b>${o.diff === 0 ? ' ✓' : ` <i>(${o.diff > 0 ? '+' : ''}${fmt(o.diff)})</i>`}</span>`).join('');
  }
  const bar = (n, max, tone) => `<span class="gs-bar ${tone || ''}"><i style="width:${max ? Math.max(2, Math.round((n / max) * 100)) : 0}%"></i></span>`;

  // ---- KPI cards -----------------------------------------------------------------------------------
  function card(o) { return { unit: '', ...o }; }
  function cardsHtml(v) {
    return `<div class="gs-kpis">${v.cards.map((k) => `
      <button type="button" class="gs-kpi ${k.tone || ''}" data-gs-kpi="${esc(k.key)}" title="${esc(k.explain || 'Click = neeche ki rows')}">
        <span class="gs-kpi-top"><span class="gs-kpi-label">${k.icon || ''} ${esc(k.label)}</span><span class="gs-kpi-tap">rows ▸</span></span>
        <span class="gs-kpi-value">${k.valueHtml !== undefined ? k.valueHtml : k.valueText !== undefined ? k.valueText : (typeof k.value === 'string' ? esc(k.value) : fmt(k.value))}${k.unit ? ` <small>${esc(k.unit)}</small>` : ''}</span>
        <span class="gs-kpi-sub">${k.sub || ''}</span>
        ${k.check ? `<span class="gs-kpi-x">${crossChip(k.check)}</span>` : ''}
        <span class="gs-kpi-why">${esc(k.why || '')}</span>
      </button>`).join('')}</div>`;
  }

  // ---- report shell --------------------------------------------------------------------------------
  function heroHtml(v) {
    const isGv = v.ch === 'gv';
    return `<div class="gs-hero ${isGv ? 'gv' : 'ff'}">
      <div class="gs-hero-ava" data-ini="${esc(String(v.name || '').replace(/\(.*?\)/g, '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?')}"><i>${v.kind === 'tl' ? '👥' : '🧑‍💼'}</i></div>
      <div class="gs-hero-who">
        <div class="gs-hero-badges">
          <span class="gs-pill">${isGv ? '🟩 GV Partner' : '🟦 First Forward'}</span>
          <span class="gs-pill alt">${v.kind === 'tl' ? '👥 Team Leader' : '🧑‍💼 Agent'}</span>
          ${v.direct ? `<span class="gs-pill warn">🚫 ${esc(v.directLabel || 'Direct (no TL)')}</span>` : ''}
          ${v.priority ? `<span class="gs-pill ${/high/i.test(v.priority) ? 'bad' : /med/i.test(v.priority) ? 'mid' : 'ok'}">🔺 ${esc(v.priority)}</span>` : ''}
          ${v.activity ? `<span class="gs-pill ${/active/i.test(v.activity) ? 'ok' : 'bad'}">${esc(v.activity)}${v.inactive ? ` · ${esc(v.inactive)}` : ''}</span>` : ''}
          ${srcChip(isGv ? '🧾 GV Master final' : '🧾 EIR ledger', 'ledger')}
          ${isGv ? srcChip('📦 Tag Assignment stock', 'stock') : srcChip('📑 REPORT sheet', 'sheet')}
        </div>
        <h2>${esc(v.name)} <button type="button" class="cp-btn" data-copy="${esc(v.name)}" title="Copy name" aria-label="Copy name">📋</button>${v.kind === 'tl' ? '' : `<span class="new-agent-slot" data-new-agent="${esc(v.ch || '')}|${esc(v.id || '')}|${esc(String(v.name || '').replace(/\|/g, ' '))}">${FF.newAgentTag ? FF.newAgentTag.html(v.ch, v.id, v.name) : ''}</span>`}</h2>
        <p class="gs-hero-line">${v.id ? `<span>ID <b>${esc(v.id)}</b> <button type="button" class="cp-btn" data-copy="${esc(v.id)}" title="Copy ID" aria-label="Copy ID">📋</button></span>` : ''}
          ${v.tlName && v.kind !== 'tl' ? `<span>TL <b>${esc(v.tlName)}</b>${v.tlId ? ` (${esc(v.tlId)})` : ''}</span>` : ''}
          ${v.kind === 'tl' ? `<span>Team <b>${fmt(v.team ? v.team.length : 0)}</b> agents</span>` : ''}
          ${v.mobile && canContacts() ? `<span>📞 <a href="tel:${esc(v.mobile)}">${esc(v.mobile)}</a> <button type="button" class="cp-btn" data-copy="${esc(v.mobile)}" title="Copy mobile" aria-label="Copy mobile">📋</button><a class="cp-btn" target="_blank" rel="noopener" href="${esc(U.waLink('', v.mobile))}" title="WhatsApp" aria-label="WhatsApp">💬</a></span>` : ''}
          <span>Basis <b>${esc(v.ym)}</b> · last month <b>${esc(v.lastYm)}</b></span></p>
      </div>
      <div class="gs-hero-act">
        ${can('export') ? `<button class="btn" data-gs-act="pdf">📄 PDF</button><button class="btn" data-gs-act="excel">📊 Excel</button><button class="btn" data-gs-act="csv">⬇ CSV</button>` : ''}
        ${can('share') ? `<button class="btn" data-gs-act="wa">💬 WhatsApp</button><button class="btn" data-gs-act="copy">📋 Copy</button>` : ''}
      </div>
    </div>`;
  }

  function sourcesHtml(v) {
    if (!v.sources || !v.sources.length) return '';
    const cols = v.sources.map((s) => `<div class="gs-source ${s.tone || ''}">
      <div class="gs-source-head"><b>${esc(s.name)}</b>${s.role ? `<span class="gs-src ${s.tone || ''}">${esc(s.role)}</span>` : ''}</div>
      <ul>${s.values.map((x) => `<li><span>${esc(x.label)}</span><b>${x.valueText !== undefined ? x.valueText : fmt(x.value)}</b></li>`).join('')}</ul>
      ${s.note ? `<p class="dim small">${s.note}</p>` : ''}
    </div>`).join('');
    return `<section class="card gs-card"><div class="card-head"><h3>🧭 Where these numbers come from</h3><span class="dim small">${esc(v.sourceNote || '')}</span></div>
      <div class="card-body gs-sources">${cols}</div></section>`;
  }

  function classTableHtml(v) {
    const rows = v.classes || [];
    const max = Math.max(1, ...rows.map((c) => Math.max(c.cur || 0, c.last || 0, c.stock || 0)));
    if (!rows.length) return '<section class="card gs-card"><div class="card-head"><h3>Class-wise</h3></div><div class="card-body empty">No class row found.</div></section>';
    return `<section class="card gs-card"><div class="card-head"><h3>Class-wise · issuance &amp; stock</h3><span class="dim small">Row par click = us class ki tag rows</span></div>
      <div class="table-wrap"><table class="tbl compact gs-class">
        <thead><tr><th>Class</th><th class="num">${esc(v.lastYm)}</th><th class="num">${esc(v.ym)}</th><th class="num">Growth</th><th class="num">Stock</th><th></th></tr></thead>
        <tbody>${rows.map((c) => `<tr class="clickable" data-gs-cls="${esc(c.cls)}">
          <td><b>${esc(c.cls)}</b></td>
          <td class="num">${fmt(c.last)}</td>
          <td class="num"><b>${fmt(c.cur)}</b></td>
          <td class="num"><span class="gs-growth ${growthTone(c.growth)}">${pct(c.growth)}</span></td>
          <td class="num"><b>${fmt(c.stock)}</b></td>
          <td class="gs-barcell">${bar(c.cur || c.stock || 0, max, c.cur ? 'in' : 'st')}</td></tr>`).join('')}</tbody>
        <tfoot><tr class="row-total"><td><b>Grand Total</b></td><td class="num"><b>${fmt(v.totals.last)}</b></td><td class="num"><b>${fmt(v.totals.cur)}</b></td>
          <td class="num"><span class="gs-growth ${growthTone(v.totals.growth)}">${pct(v.totals.growth)}</span></td><td class="num"><b>${fmt(v.totals.stock)}</b></td><td></td></tr></tfoot>
      </table></div></section>`;
  }

  function trendHtml(v) {
    const t = v.months || [];
    const max = Math.max(1, ...t.map((m) => m.n));
    return `<section class="card gs-card"><div class="card-head"><h3>📈 6-months ka issuance (ledger)</h3><span class="dim small">${esc(v.sourceShort || '')}</span></div>
      <div class="card-body"><div class="gs-trend">${t.map((m) => `<div class="gs-trend-col" title="${esc(m.ym)}: ${fmt(m.n)} tag">
        <span class="gs-trend-n">${m.n ? fmt(m.n) : ''}</span>
        <span class="gs-trend-bar ${m.ym === v.ym ? 'now' : ''}" style="height:${Math.max(4, Math.round((m.n / max) * 100))}%"></span>
        <span class="gs-trend-lbl">${esc(m.lbl || m.ym)}</span></div>`).join('')}</div></div></section>`;
  }

  function teamHtml(v) {
    if (v.kind !== 'tl' || !v.team) return '';
    const max = Math.max(1, ...v.team.map((a) => a.cur || a.stock || 0));
    const rows = v.team.map((a) => `<tr class="clickable" data-gs-agent="${esc(a.name)}" data-gs-agent-id="${esc(a.id || '')}">
      <td><b>${esc(a.name)}</b>${a.id ? `<br><small class="mono dim">${esc(a.id)}</small>` : ''}</td>
      <td class="num">${fmt(a.last)}</td><td class="num"><b>${fmt(a.cur)}</b></td>
      <td class="num">${fmt(a.stock)}</td>
      ${v.ch === 'gv' ? '' : `<td class="num">${a.sheetCur === null || a.sheetCur === undefined ? '<span class="dim">—</span>' : (a.sheetCur === a.cur ? `<span class="gs-growth good">✓ ${fmt(a.sheetCur)}</span>` : `<span class="gs-growth bad">${fmt(a.sheetCur)}</span>`)}</td>`}
      <td class="gs-barcell">${bar(a.cur || a.stock, max, 'in')}</td></tr>`).join('');
    const gv = v.ch === 'gv';
    const sheetNote = gv ? 'Issuance = GV Master · Stock = Tag Assignment' : 'Sheet column = the REPORT sheet number (where found) · ✓ = matches the ledger';
    return `<section class="card gs-card"><div class="card-head"><h3>👥 Team agents (${fmt(v.team.length)})</h3><span class="dim small">${sheetNote}</span></div>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Agent</th><th class="num">${esc(v.lastYm)}</th><th class="num">${esc(v.ym)}</th><th class="num">Stock</th>${gv ? '' : '<th class="num">Sheet</th>'}<th></th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr class="row-total"><td><b>TL total (agents)</b></td><td class="num"><b>${fmt(v.totals.last)}</b></td><td class="num"><b>${fmt(v.totals.cur)}</b></td><td class="num"><b>${fmt(v.totals.stock)}</b></td>${gv ? '' : `<td class="num">${v.sheetTotals && v.sheetTotals.cur !== null ? fmt(v.sheetTotals.cur) : '—'}</td>`}<td></td></tr></tfoot></table></div></section>`;
  }

  function ageingHtml(v) {
    const a = v.ageing;
    if (v.ageState === 'loading' || v.ageState === 'idle') return `<section class="card gs-card"><div class="card-head"><h3>⏳ Stock ageing</h3></div><div class="card-body">${U.spinner('Ageing nikal rahi hai… (remaining report ready hai)')}</div></section>`;
    if (!a) return `<section class="card gs-card"><div class="card-head"><h3>⏳ Stock ageing</h3></div><div class="card-body empty">Ageing data is not available (no allocation date found in stock tags).${v.ch === 'gv' ? ' GV stock ke liye Tag Assignment + StockDataa ka BC date dekha jaata hai.' : ''}</div></section>`;
    return `<section class="card gs-card"><div class="card-head"><h3>⏳ Stock ageing · ${fmt(a.total)} tags</h3><span class="dim small">30+d <b>${fmt(a.old30)}</b> · 60+d <b class="bad">${fmt(a.old60)}</b></span></div>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Class</th>${a.buckets.map((b) => `<th class="num">${esc(b.label)}</th>`).join('')}<th class="num">30+d</th><th class="num">60+d</th><th class="num">Total</th></tr></thead>
      <tbody>${(a.byClass || []).map((c) => `<tr><td><b>${esc(c.cls)}</b></td>${a.buckets.map((b) => `<td class="num">${fmt(c[b.key] || 0)}</td>`).join('')}<td class="num"><b>${fmt(c.old30)}</b></td><td class="num"><b class="${c.old60 ? 'bad' : ''}">${fmt(c.old60)}</b></td><td class="num"><b>${fmt(c.total)}</b></td></tr>`).join('')}</tbody>
      <tfoot><tr class="row-total"><td><b>Grand Total</b></td>${a.buckets.map((b) => `<td class="num"><b>${fmt(b.n || 0)}</b></td>`).join('')}<td class="num"><b>${fmt(a.old30)}</b></td><td class="num"><b class="${a.old60 ? 'bad' : ''}">${fmt(a.old60)}</b></td><td class="num"><b>${fmt(a.total)}</b></td></tr></tfoot></table></div></section>`;
  }

  function checksHtml(v) {
    const list = (v.checks || []).filter((c) => c.others && c.others.length);
    if (!list.length) return '';
    return `<section class="card gs-card"><div class="card-head"><h3>🧮 Sheet vs Ledger — poora hisaab</h3><span class="dim small">The final number belongs to the ledger; the sheet/EIR is only for cross-checking</span></div>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Metric</th><th class="num">Final (ledger)</th>${list[0].others.map((o) => `<th class="num">${esc(o.label)}</th>`).join('')}<th class="num">Farq</th></tr></thead>
      <tbody>${list.map((c) => {
        const o = c.others[0] || {};
        const d = o.diff;
        return `<tr><td><b>${esc(c.metric)}</b></td><td class="num"><b>${fmt(c.final)}</b></td>${c.others.map((x) => `<td class="num">${fmt(x.value)}</td>`).join('')}
          <td class="num"><span class="gs-growth ${d === 0 ? 'good' : d > 0 ? 'mid' : 'bad'}">${d === 0 ? 'match ✓' : `${d > 0 ? '+' : ''}${fmt(d)}`}</span></td></tr>`;
      }).join('')}</tbody></table></div>
      ${v.warnings && v.warnings.length ? `<div class="card-body gs-warn">${v.warnings.map((w) => `<p>⚠️ ${esc(w)}</p>`).join('')}</div>` : ''}
    </section>`;
  }

  function dataCheckHtml(v) {
    const m = v.dataCheck;
    if (!m) return '';
    const tab = (t) => {
      const map = (m.mapping && m.mapping[t.key]) || null;
      const fields = map ? Object.entries(map.info || {}).filter(([, i]) => i.how === 'header' || i.how === 'mismatch' || i.how === 'config') : [];
      return `<div class="gs-check-tab">
        <div class="gs-check-head"><b>${esc(t.label)}</b><span class="dim small">${t.labels && t.labels.length ? `${t.labels.length} columns found` : 'headings not found (will show once data loads)'}</span></div>
        ${t.labels && t.labels.length ? `<div class="gs-check-labels">${t.labels.slice(0, 60).map((l, i) => `<span class="gs-col" title="Column ${U.colLetter(i)}">${U.colLetter(i)}: ${esc(l || '—')}</span>`).join('')}</div>` : ''}
        ${fields.filter(([, i]) => i.how !== 'config').length ? `<table class="tbl compact"><thead><tr><th>Field</th><th>Config</th><th>Read</th><th>How</th></tr></thead>
          <tbody>${fields.filter(([, i]) => i.how !== 'config').map(([f, i]) => `<tr><td>${esc(f)}</td><td class="mono">${esc(i.configLetter)}</td><td class="mono">${esc(i.letter)} ${i.label ? `· ${esc(i.label)}` : ''}</td><td>${i.how === 'header' ? '<span class="gs-growth good">heading se</span>' : '<span class="gs-growth mid">verify karein</span>'}</td></tr>`).join('')}</tbody></table>` : ''}
      </div>`;
    };
    const loaded = m.loaded || {};
    return `<details class="card gs-card gs-check"><summary><b>🔍 Data check</b> <span class="dim small">GV Master / Tag Assignment headings, mapping and difference — everything is open here</span></summary>
      <div class="card-body">
        <div class="gs-check-stat">
          <span>GV Master rows <b>${fmt(loaded.ledger || 0)}</b></span>
          <span>Tag Assignment agents <b>${fmt(loaded.stockAgents || 0)}</b></span>
          <span>Months: <b>${(m.months || []).slice(-4).join(' · ') || '—'}</b></span>
        </div>
        ${m.warnings && m.warnings.length ? `<div class="gs-warn">${m.warnings.map((w) => `<p>⚠️ ${esc(w)}</p>`).join('')}</div>` : '<p class="dim small">✅ All configured columns matched by heading — no mapping warning.</p>'}
        ${(m.tabs || []).map(tab).join('')}
      </div></details>`;
  }

  /** Class split of a {class: n} map -> VC4 / VC20 / VC5+ and Commercial (= VC20 + VC5+). */
  function clsSplitSub(by) {
    let vc4 = 0, vc20 = 0, vc5 = 0;
    Object.entries(by || {}).forEach(([k, n]) => {
      const c = String(k || '').toUpperCase().replace(/\s+/g, ''), v = Number(n) || 0;
      if (c === 'VC4') vc4 += v; else if (c === 'VC20') vc20 += v; else vc5 += v;
    });
    return `VC4 <b>${fmt(vc4)}</b> · VC20 <b>${fmt(vc20)}</b> · VC5+ <b>${fmt(vc5)}</b><br>Commercial <b>${fmt(vc20 + vc5)}</b>`;
  }
  const byOf = (classes, key) => { const m = {}; (classes || []).forEach((c) => { m[c.cls || 'NA'] = (m[c.cls || 'NA'] || 0) + (Number(c[key]) || 0); }); return m; };

  /** Class-wise donuts: last month · this month · stock. Every legend row is clickable (rows + CSV). */
  function donutsHtml(v) {
    const rows = v.classes || [];
    const C = FF.charts;
    if (!C || !C.donut || !rows.length) return '';
    const mk = (key, scope) => rows.map((c) => ({ label: c.cls || 'NA', value: Number(c[key]) || 0, attr: `data-gs-dscope="${scope}" data-gs-dcls="${esc(c.cls || 'NA')}" title="Click = rows + CSV" style="cursor:pointer"` })).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
    const one = (title, items, sub) => `<section class="card gs-card"><div class="card-head"><h3>${title}</h3><span class="dim small">click = rows</span></div><div class="card-body">${items.length ? C.donut({ items, size: 150, subtitle: sub }) : '<div class="empty">No data</div>'}</div></section>`;
    return `<div class="gs-grid3">${one(`📅 Last month · ${esc(v.lastYm || '')}`, mk('last', 'last'), 'tags')}${one(`🏷️ This month · ${esc(v.ym || '')}`, mk('cur', 'cur'), 'tags')}${one('📦 Stock in hand', mk('stock', 'stock'), 'in stock')}</div>`;
  }

  function reportHtml(v) {
    return `<div class="gs-report">
      ${heroHtml(v)}
      ${cardsHtml(v)}
      ${donutsHtml(v)}
      ${sourcesHtml(v)}
      <div class="gs-grid2">${classTableHtml(v)}${trendHtml(v)}</div>
      ${teamHtml(v)}
      <div class="gs-grid2">${ageingHtml(v)}${checksHtml(v) || ''}</div>
      ${dataCheckHtml(v)}
    </div>`;
  }

  // ---- GV view model -------------------------------------------------------------------------------
  async function ensureGv(person) {
    if (!FF.gv || !FF.gv.need) return;
    await Promise.all(['master', 'stockAgent', 'stockAgentClass', 'stockTl', 'stockTlClass', 'report'].map((k) => {
      const p = FF.gv.need(k, { only: true });
      return p && p.catch ? p.catch(() => {}) : p;
    }));
  }
  function monthsTrend(rows, ym) {
    const byYm = new Map();
    rows.forEach((r) => { if (r.ym) byYm.set(r.ym, (byYm.get(r.ym) || 0) + (Number(r.n) || 1)); });
    return Array.from({ length: 6 }, (_, i) => { const m = U.ymParts(ym); const d = new Date(m.y, m.m - 1 - (5 - i), 1); const key = U.ymKey(d); return { ym: key, lbl: d.toLocaleString('en-IN', { month: 'short' }), n: byYm.get(key) || 0 }; });
  }
  function gvView(truth, person) {
    const t = truth, isTl = t.kind === 'tl';
    const lt = t.ledger, st = t.stock, sh = t.sheet || {};
    const ym = t.ym, lastYm = t.lastYm;
    const dim = U.daysInMonth(ym);
    // GV is LIVE (today included), so its month-end projection must never use FF/T+1 basis.
    // Use calendar days elapsed for the projection; FF remains T+1 through ffView/buildReport.
    const liveDay = Math.max(1, new Date().getDate());
    const reportDays = Math.max(1, Math.min(dim, liveDay));
    const expectedBase = lt.cur.total;
    const expected = Math.round((expectedBase / reportDays) * dim);
    const rate = reportDays ? lt.cur.total / reportDays : 0;
    const growth = lt.last.total ? ((lt.cur.total - lt.last.total) / lt.last.total) * 100 : null;
    const classes = (() => {
      const keys = new Set([...Object.keys(lt.cur.byClass), ...Object.keys(lt.last.byClass), ...st.byClass.map((c) => c.cls)]);
      const stockBy = new Map(st.byClass.map((c) => [c.cls, c.n]));
      return [...keys].map((cls) => {
        const cur = lt.cur.byClass[cls] || 0, last = lt.last.byClass[cls] || 0;
        return { cls, cur, last, stock: stockBy.get(cls) || 0, growth: last ? ((cur - last) / last) * 100 : null };
      }).sort((a, b) => (b.cur + b.last + b.stock) - (a.cur + a.last + a.stock));
    })();
    // 🚫 v3.125.276 — GV me koi cross-check badge nahi (GV REPORT / EIR nahi): sirf GV Master + Tag Assignment
    const checks = [];
    const checkOf = () => undefined;
    const cards = [
      card({ key: 'cur', icon: '🏷️', tone: 'g1', label: `Issuance · ${ym}`, value: lt.cur.total, unit: 'tags',
        sub: `${clsSplitSub(lt.cur.byClass)}<br>${fmt(lt.cur.days)} din active`,
        check: checkOf(0), why: 'GV Master ledger ki tag rows ka jod (final)', explain: `GV Master ki ${fmt(lt.cur.rowCount || 0)} tag rows (${ym}). Click = poori list VRN/TAG_ID ke saath.` }),
      card({ key: 'last', icon: '📅', tone: 'g3', label: `Last month · ${lastYm}`, value: lt.last.total, unit: 'tags',
        sub: `${clsSplitSub(lt.last.byClass)}<br>growth <span class="gs-growth ${growthTone(growth)}">${pct(growth)}</span>`,
        check: checkOf(1), why: 'GV Master ledger (final)', explain: `${lastYm} ki GV Master tag rows.` }),
      ...(lt.last2 ? [card({ key: 'last2', icon: '🗓️', tone: 'g9', label: `Month before · ${t.last2Ym || ''}`, value: lt.last2.total, unit: 'tags',
        sub: `${clsSplitSub(lt.last2.byClass)}`, why: 'GV Master ledger (final)', explain: `${t.last2Ym || ''} ki tag rows (pichhle se last month).` })] : []),
      card({ key: 'today', icon: '⚡', tone: 'g10', label: 'Today issued', value: lt.today.total, unit: 'tags',
        sub: lt.today.total ? `VC4 ${fmt(lt.today.vc4)} · Comm ${fmt(lt.today.comm)}` : 'no tags today',
        why: 'GV Master ka aaj ka data (live)', explain: 'Today tag rows — the GV sheet runs live, so GV Master comes before EIR.' }),
      card({ key: 'stock', icon: '📦', tone: 'g5', label: 'Stock in hand', value: st.total, unit: 'tags',
        sub: `${isTl ? `TL with <b>${fmt(st.own)}</b> + agents <b>${fmt(st.agentsTotal)}</b> · ` : ''}VC4 <b>${fmt(st.vc4)}</b> · Comm <b>${fmt(st.comm)}</b>`,
        check: checkOf(2), why: 'Tag Assignment (live stock sheet) — final', explain: `${fmt(st.total)} tag rows is waqt in with${st.excluded ? ` · ${fmt(st.excluded)} out-of-stock rows chhod diye` : ''}. Click = TAG_ID/serial list.` }),
      card({ key: 'expected', icon: '🎯', tone: 'g7', label: 'Expected (month-end)', value: expected, unit: 'tags',
        sub: `Runrate <b>${(expectedBase / reportDays).toFixed(1)}</b>/din · ${fmt(reportDays)}/${dim} reported din · aaj exclude`,
        why: 'Ledger runrate se projection', explain: `${fmt(expectedBase)} ÷ ${fmt(reportDays)} reported din × ${dim} days. Today live/incomplete day is not included in Expected.`,
        drill: { scope: 'days', title: `🎯 Expected month-end · ${fmt(expected)} (din-wise basis)`, basis: `${fmt(expectedBase)} tags ÷ ${fmt(reportDays)} din × ${dim} din = ${fmt(expected)}` } }),
      card({ key: 'days', icon: '📆', tone: 'g8', label: 'Active days (ledger)', value: lt.cur.days, unit: 'din',
        sub: `Avg <b>${lt.cur.days ? (lt.cur.total / lt.cur.days).toFixed(1) : '0'}</b> tag/din`,
        why: 'GV Master ki dates se', explain: 'Number of days this person tag appeared in the ledger.',
        drill: { scope: 'days', title: `📆 Active days · ${fmt(lt.cur.days)} din (din-wise tags)` } }),
      card({ key: 'repl', icon: '🔁', tone: 'g9', label: 'Replacement / Chassis', value: lt.cur.replacement, unit: 'repl',
        sub: `Chassis <b>${fmt(lt.cur.chassis)}</b> · VRN <b>${fmt(lt.cur.vrn)}</b>`,
        why: 'GV Master status / tag type se', explain: 'Rows with replacement status are counted separately.',
        drill: { scope: 'repl', title: `🔁 Replacement ${fmt(lt.cur.replacement)} · Chassis ${fmt(lt.cur.chassis)} (only these rows)` } }),
      (() => {
        const G = FF.masterSearch && FF.masterSearch.gvc;
        if (!G) return null;
        if (G.load) G.load();
        const key = `${String(t.id || '').trim().toUpperCase()}|${isTl ? 1 : 0}`;
        return card({ key: 'comm', icon: '💸', tone: 'g4', label: 'Commission', value: 0,
          valueHtml: `<span data-gvc="${esc(key)}" data-gvc-mode="val">${G.inner(t.id, isTl, 'val')}</span>`,
          sub: `<span data-gvc="${esc(key)}" data-gvc-mode="sub">${G.inner(t.id, isTl, 'sub')}</span>`,
          why: 'GV Master · product ID ka latest commission', explain: 'Latest commission from GV Master (the product ID in settings).' });
      })()
    ].filter(Boolean);
    const m = { y: 0 };
    return {
      ch: 'gv', kind: t.kind, name: t.name, id: t.id, tlName: t.tlName, tlId: t.tlId, mobile: t.mobile || person.mobile || '',
      direct: t.direct, ym, lastYm, cards, classes, months: monthsTrend(lt.rows.all, ym), team: isTl ? FF.gvTruth.team({ ...person, ym }) : null,
      checks, warnings: t.warnings, ageing: null, ageState: 'idle',
      totals: { cur: lt.cur.total, last: lt.last.total, stock: st.total, growth },
      sheetTotals: null,
      sources: [
        { name: '🧾 GV Master (issuance ledger)', role: 'FINAL', tone: 'ledger', note: 'Column A = agent ID, I = TAG_ID, E = VRN barcode, F = class, P = date.', values: [
          { label: `This month (${ym})`, value: lt.cur.total }, { label: `Last month (${lastYm})`, value: lt.last.total },
          { label: 'Aaj', value: lt.today.total }, { label: 'Total rows', value: lt.rows.all.length }] },
        { name: '📦 Tag Assignment (stock)', role: 'FINAL stock', tone: 'stock', note: 'One row = one tag; if the status is out-of-stock it is not counted in stock.', values: [
          { label: 'Stock in hand', value: st.total }, { label: 'VC4', value: st.vc4 }, { label: 'Commercial', value: st.comm }] }
      ],
      sourceNote: 'GV: issuance = GV Master, stock = Tag Assignment. GV REPORT is not used.',
      sourceShort: 'GV Master ledger',
      dataCheck: (() => { try { const h = FF.gvTruth.health(); return h; } catch { return null; } })(),
      truth: t, person
    };
  }

  // ---- FF view model (EIR + REPORT + StockDataa, wahi naya design) ----------------------------------
  async function ffView(spec, listPerson) {
    const person = listPerson || spec;
    // Cached: same agent/TL dobara kholne par heavy ledger scan not again (2 min cache) — click lag ka main karan.
    const rep = await (FF.agentSummary.buildReportCached || FF.agentSummary.buildReport)(spec, { age: false });
    const p = rep.p, t = p.totals || {}, isTl = rep.isTl;
    const growth = t.growth;
    const classes = (p.classTable || []).filter((x) => x.cur || x.last || x.stock);
    const months = (rep.trend && rep.trend.length ? rep.trend : []).map((m) => ({ ym: m.ym, lbl: m.lbl, n: m.n }));
    while (months.length < 6) months.unshift({ ym: '', lbl: '', n: 0 });
    const sheetCur = ((FF.store && FF.store.get && FF.store.get('agentClass')) || []);
    const val = (row) => `<span class="gs-growth ${growthTone(row)}">${pct(row)}</span>`;
    const cards = [
      card({ key: 'cur', icon: '🏷️', tone: 'g1', label: `Issuance · ${p.curYm || 'MTD'}`, value: t.curTotal, unit: 'tags', sub: clsSplitSub(byOf(classes, 'cur')), why: 'EIR ledger (First Forward sheet)', explain: 'Sum of EIR tag rows. Click = day-wise and class-wise detail.' }),
      card({ key: 'last', icon: '📅', tone: 'g3', label: `Last month · ${p.lastYm || 'prev'}`, value: t.lastTotal, unit: 'tags', sub: `${clsSplitSub(byOf(classes, 'last'))}<br>${val(growth)}`, why: 'EIR ledger + REPORT sheet cross-check', explain: `Last month tags.` }),
      ...(() => {   // v3.125.95 — pichhle se last month (FF: EIR daily)
        const ym2 = p.lastYm && U.prevMonthKey ? U.prevMonthKey(p.lastYm) : '';
        if (!ym2) return [];
        const dr = (FF.store.get('daily') || []).filter((r) => r.channel !== 'GV Partner' && r.ym === ym2 && personMatch(r, { name: (person && person.name) || spec.name || "", id: (person && (person.id || person.sub)) || spec.id || "" }, isTl));
        const by = {}; let tot = 0;
        dr.forEach((r) => { const n = Number(r.n) || 0; tot += n; const c = r.cls || r.group || 'NA'; by[c] = (by[c] || 0) + n; });
        return [card({ key: 'last2', icon: '🗓️', tone: 'g9', label: `Month before · ${ym2}`, value: tot, unit: 'tags', sub: clsSplitSub(by), why: 'EIR (First Forward)', explain: `${ym2} ki issuance (pichhle se last month).` })];
      })(),
      card({ key: 'expected', icon: '🎯', tone: 'g7', label: 'Expected (month-end)', value: p.expected, unit: 'tags', sub: `Runrate <b>${fmt(p.runRate, true)}</b>/din`, why: 'Runrate se projection', explain: 'Aaj tak ka issuance ÷ din × month ke din.', drill: { scope: 'days', title: `🎯 Expected month-end · ${fmt(p.expected)} (din-wise basis)`, basis: `Run-rate ${fmt(p.runRate, true)}/din × month ke din = ${fmt(p.expected)}` } }),
      card({ key: 'stock', icon: '📦', tone: 'g5', label: 'Stock in hand', value: t.stockTotal, unit: 'tags', sub: `${isTl && p.tlStock && p.tlStock.own ? `TL with <b>${fmt(p.tlStock.own.total)}</b> + agents <b>${fmt(p.tlStock.agents ? p.tlStock.agents.total : 0)}</b> · ` : ''}VC4 <b>${fmt(t.stockVc4)}</b> · Comm <b>${fmt(t.stockComm)}</b>`, why: 'StockDataa (inventory sheet)', explain: 'Field me pada stock — StockDataa ki tag rows.' }),
      card({ key: 'today', icon: '⚡', tone: 'g10', label: 'Today (EIR)', value: FF.store && FF.store.get ? (FF.store.get('daily') || []).filter((r) => r.key === U.dateKey(new Date()) && r.channel !== 'GV Partner' && personMatch(r, person, isTl)).reduce((n, r) => n + (Number(r.n) || 0), 0) : '—', unit: 'tags', why: 'EIR aaj ki rows', explain: 'First Forward issuance arrives T+1 — today data is complete tomorrow.' }),
      card({ key: 'days', icon: '📆', tone: 'g8', label: `${p.curYm || 'MTD'} active days`, value: (p.agents && isTl ? (p.agents.filter((a) => a.curTotal > 0).length + ' agents') : ((p.curDays || 0) || '—')), unit: isTl ? '' : 'din', sub: isTl ? `Team issuance <b>${fmt(t.curTotal)}</b>` : `Avg <b>${p.runRate ? fmt(p.runRate, true) : '0'}</b>/din`, why: 'EIR se', explain: 'How many days / how many agents were active.', drill: isTl ? { scope: 'agents', title: `📆 Active agents · ${fmt((p.agents || []).filter((a) => a.curTotal > 0).length)} (kis ne kitna issue kiya)` } : { scope: 'days', title: `📆 Active days (din-wise tags)` } })
    ];
    return {
      ch: 'ff', kind: isTl ? 'tl' : 'agent', name: p.name, id: p.id, tlName: p.tlName, tlId: p.tlId, mobile: p.mobile,
      direct: p.direct, directLabel: p.directLabel, priority: p.priority, activity: p.activityStatus, inactive: p.inactiveDuration,
      ym: U.reportYm(), lastYm: p.lastYm || U.prevMonthKey(U.reportYm()), cards, classes: classes.map((c) => ({ ...c, growth: c.growth })),
      months, team: isTl ? (p.agents || []) : null, checks: [], warnings: [],
      ageing: null, ageState: 'idle', totals: { cur: t.curTotal, last: t.lastTotal, stock: t.stockTotal, growth },
      sources: [
        { name: '🧾 EIR ledger (issuance)', role: 'FINAL', tone: 'ledger', values: [
          { label: `This month (${p.curYm || 'MTD'})`, value: t.curTotal }, { label: `Last month (${p.lastYm || '—'})`, value: t.lastTotal }] },
        { name: '📦 StockDataa (stock)', role: 'FINAL stock', tone: 'stock', values: [
          { label: 'Stock in hand', value: t.stockTotal }, { label: 'VC4', value: t.stockVc4 }, { label: 'Commercial', value: t.stockComm }] },
        { name: '📑 REPORT sheet', role: 'CROSS-CHECK', tone: 'sheet', note: 'Agent performance sheet — not final, only for verification.', values: [
          { label: 'Sheet rows (poore)', value: sheetCur.length ? sheetCur.length : 0 }, { label: 'Priority (sheet)', value: 0, valueText: esc(p.priority || '—') },
          { label: 'Growth % (sheet)', value: 0, valueText: pct(p.growthNum) }] }
      ],
      sourceNote: 'FF channel: EIR + StockDataa final · REPORT sheet cross-check.',
      sourceShort: 'EIR ledger', rep, person, listPerson: person
    };
  }
  function personMatch(r, person, isTl) {
    const keys = [norm(person.name), norm(person.id)];
    if (isTl) return keys.includes(norm(r.tlName));
    return keys.includes(norm(r.agentName)) || keys.includes(norm(r.agentId));
  }

  // ---- drill drawer --------------------------------------------------------------------------------
  const state = { view: null, drill: null };
  // v3.125.1035 — the open report says whose it is, for the names of downloaded files
  if (U) U.reportPerson = () => { const v = state.view; return v && v.name && /AgentSummary\b/.test(location.hash) ? { name: v.name, id: v.id || '', tl: v.kind === 'tl' ? '' : v.tlName || '', isTl: v.kind === 'tl' } : null; };
  function drawerHost() {
    let host = document.getElementById('gs-drawer-host');
    if (!host) { host = document.createElement('div'); host.id = 'gs-drawer-host'; document.body.appendChild(host); }
    return host;
  }
  function closeDrawer() { const h = drawerHost(); h.innerHTML = ''; state.drill = null; }
  function tableHtml(columns, rows, flags) {
    return `<div class="table-wrap gs-drawer-table"><table class="tbl compact"><thead><tr>${columns.map((c, i) => `<th${i ? ' class="num"' : ''}>${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r, ri) => `<tr class="${flags && flags[ri] ? 'gs-out' : ''}">${r.map((c, i) => `<td${i ? ' class="mono"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${columns.length}" class="empty">No rows found.</td></tr>`}</tbody></table></div>`;
  }
  async function openDrill(spec) {
    const v = state.view;
    if (!v) return;
    const host = drawerHost();
    host.innerHTML = `<div class="gs-drawer-backdrop"><section class="gs-drawer" role="dialog" aria-modal="true">
      <header><div><b>${esc(spec.title || 'Rows')}</b><span class="dim small">${esc(spec.source || '')}</span></div><button class="icon-btn" data-gs-close>✕</button></header>
      <div class="gs-drawer-body">${U.spinner('Fetching rows…')}</div></section></div>`;
    host.querySelector('[data-gs-close]').addEventListener('click', closeDrawer);
    host.querySelector('.gs-drawer-backdrop').addEventListener('click', (e) => { if (e.target.classList.contains('gs-drawer-backdrop')) closeDrawer(); });
    let d;
    try {
      const baseDrill = (sp) => (v.ch === 'gv'
        ? FF.gvTruth.drill({ ...sp, truth: v.truth, kind: v.kind === 'tl' ? 'gv-tl' : 'gv-agent', name: v.name, id: v.id, tlName: v.tlName, tlId: v.tlId })
        : ffDrill(sp, v));
      // Cards ka number sirf "this month ki saari rows" nahi hota — Expected / Active days / Replacement / REPORT-sheet cards
      // ab apne hisaab ka data kholte hain (pehle sab `cur` ki poori list kholte the = card se alag data).
      if (spec.scope === 'sheet') d = sheetDrill(v, spec);
      else if (spec.scope === 'agents' && v.kind === 'tl' && Array.isArray(v.team)) d = agentsDrill(v, spec);
      else if (spec.scope === 'days' || spec.scope === 'repl') d = deriveDrill(spec.scope, await baseDrill({ ...spec, scope: 'cur' }), spec, v);
      else d = await baseDrill(spec);
    } catch (err) {
      host.querySelector('.gs-drawer-body').innerHTML = U.errorBox(err, 'data-gs-close');
      return;
    }
    if (spec.fromDonut && spec.cls && d && Array.isArray(d.columns)) {
      const ci = d.columns.findIndex((c) => /^CLASS$/i.test(c)), nk = (x) => String(x || '').toUpperCase().replace(/\s+/g, '');
      if (ci >= 0) { const keep = d.rows.map((r) => nk(r[ci]) === nk(spec.cls)); d = { ...d, rows: d.rows.filter((_, k) => keep[k]), rowFlags: d.rowFlags ? d.rowFlags.filter((_, k) => keep[k]) : d.rowFlags }; }
    }
    state.drill = d;
    const body = host.querySelector('.gs-drawer-body');
    body.innerHTML = `
      <p class="gs-drawer-note">${esc(d.note || '')}</p>
      <div class="gs-drawer-actions">
        <span class="gs-chip">${fmt(d.rows.length)} rows</span>
        <button class="btn small" data-gs-drill-csv>⬇ CSV</button>
      </div>
      ${tableHtml(d.columns, d.rows, d.rowFlags)}`;
    const csvBtn = body.querySelector('[data-gs-drill-csv]');
    if (csvBtn) csvBtn.addEventListener('click', () => {
      U.downloadCsv(`${v.name} - ${spec.cls || ''} ${({ stock: 'Stock', last: `Issuance ${v.lastYm || 'last month'}`, last2: 'Issuance 2 months ago', today: 'Issuance today' })[spec.scope] || `Issuance ${v.ym || 'this month'}`}.csv`, d.columns, d.rows);
      U.toast('CSV downloaded ✓', 'ok');
    });
  }

  // ---- derived drills (card ke number ke hisaab ka data) ---------------------------------------------
  const rawKey = (r) => r.key || (r.date ? U.dateKey(r.date) : '') || (r.d ? U.dateKey(r.d) : '');
  const rawN = (r) => Number(r.n) || 1;
  const isReplRow = (r) => /replacement/i.test(`${r.type || ''} ${r.status || ''}`);
  const isChassisRow = (r) => /chassis/i.test(`${r.vrnType || ''} ${r.tagType || ''}`);
  const isVc4Row = (r) => String(r.group || r.cls || '').toUpperCase() === 'VC4';
  function deriveDrill(kind, base, spec, v) {
    const raw = Array.isArray(base.raw) ? base.raw : [];
    const sum = (list) => list.reduce((n, r) => n + rawN(r), 0);
    const label = v.name;
    if (kind === 'repl') {
      const hit = raw.filter((r) => isReplRow(r) || isChassisRow(r));
      const gv = v.ch === 'gv';
      const kindOf = (r) => [isReplRow(r) ? 'Replacement' : '', isChassisRow(r) ? 'Chassis' : ''].filter(Boolean).join(' + ');
      return {
        title: spec.title || '🔁 Replacement / Chassis', source: base.source,
        note: `${fmt(hit.length)} rows · Replacement ${fmt(sum(hit.filter(isReplRow)))} · Chassis ${fmt(sum(hit.filter(isChassisRow)))} — ${v.ym} me ${label} only those tags that are replacement or chassis (rows of the card number).`,
        columns: gv ? ['DATE', 'TIME', 'VRN / BARCODE', 'TAG_ID', 'CLASS', 'KIND', 'STATUS', 'AGENT', 'TL'] : ['DATE', 'CLASS', 'KIND', 'AGENT', 'TL', 'COUNT'],
        rows: hit.map((r) => (gv
          ? [rawKey(r) || '—', U.clock12(r.time) || '—', r.vrn || '—', r.tagId || '—', r.cls || '—', kindOf(r), r.status || '—', r.agentName || '—', r.tlName || '—']
          : [rawKey(r), r.cls || '', kindOf(r), r.agentName || '', r.tlName || '', fmt(rawN(r))])),
        raw: hit
      };
    }
    // days — din-wise tags (Expected ka basis + Active days ka asli hisaab)
    const byDay = new Map();
    raw.forEach((r) => { const k = rawKey(r) || '—'; (byDay.get(k) || byDay.set(k, []).get(k)).push(r); });
    const days = [...byDay.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const total = sum(raw);
    const rows = days.map(([k, list]) => { const t = sum(list), vc4 = sum(list.filter(isVc4Row)); return [k, fmt(t), fmt(vc4), fmt(t - vc4), fmt(sum(list.filter(isReplRow))), fmt(sum(list.filter(isChassisRow)))]; });
    rows.push(['TOTAL', fmt(total), fmt(sum(raw.filter(isVc4Row))), fmt(total - sum(raw.filter(isVc4Row))), fmt(sum(raw.filter(isReplRow))), fmt(sum(raw.filter(isChassisRow)))]);
    return {
      title: spec.title || '📆 Din-wise tags', source: base.source,
      note: `${fmt(days.length)} din · jod ${fmt(total)} tag · ${v.ym}.${spec.basis ? ` Hisaab: ${spec.basis}.` : ''}`,
      columns: ['DATE', 'TAGS', 'VC4', 'COMMERCIAL', 'REPLACEMENT', 'CHASSIS'], rows, raw
    };
  }
  /** TL ke agents — kis ne this month kitna issue kiya (Active agents card ka asli hisaab). */
  function agentsDrill(v, spec) {
    const num = (x) => Number(x) || 0;
    const team = (v.team || []).map((a) => ({ name: a.name || a.agentName || '', id: a.id || a.agentId || '', cur: num(a.curTotal ?? a.cur), vc4: num(a.curVc4), comm: num(a.curComm), last: num(a.lastTotal ?? a.last), stock: num(a.stockTotal ?? a.stock) }));
    const active = team.filter((a) => a.cur > 0).sort((a, b) => b.cur - a.cur);
    const sumBy = (k) => active.reduce((n, a) => n + a[k], 0);
    const rows = active.map((a) => [a.name, a.id || '—', fmt(a.cur), fmt(a.vc4), fmt(a.comm), fmt(a.last), fmt(a.stock)]);
    rows.push(['TOTAL', '', fmt(sumBy('cur')), fmt(sumBy('vc4')), fmt(sumBy('comm')), fmt(sumBy('last')), fmt(sumBy('stock'))]);
    return {
      title: spec.title || '📆 Active agents', source: 'EIR (First Forward sheet)',
      note: `${fmt(active.length)} / ${fmt(team.length)} agents ne ${v.ym} me issue kiya — TL ${v.name}.`,
      columns: ['AGENT', 'ID', 'THIS MONTH', 'VC4', 'COMMERCIAL', 'LAST MONTH', 'STOCK'], rows
    };
  }
  /** GV REPORT sheet card ka asli matlab: ledger (final) vs sheet (cross-check) ka farq. */
  function sheetDrill(v, spec) {
    const st = v.sheetTotals || {}, tot = v.totals || {};
    const line = (name, ledger, sheet) => [name, fmt(ledger), sheet === null || sheet === undefined ? '—' : fmt(sheet), sheet === null || sheet === undefined ? '—' : `${ledger - sheet > 0 ? '+' : ''}${fmt(ledger - sheet)}`];
    return {
      title: spec.title || '📑 GV REPORT sheet vs ledger', source: 'GV REPORT (cross-check) · GV Master (final)',
      note: 'The GV Master ledger is final; the GV REPORT sheet is only for verification. If the difference is 0, both are correct.',
      columns: ['METRIC', 'LEDGER (FINAL)', 'GV REPORT SHEET', 'FARQ'],
      rows: [line(`Issuance · ${v.ym}`, tot.cur || 0, st.cur), line(`Last month · ${v.lastYm}`, tot.last || 0, st.last), line('Stock in hand', tot.stock || 0, st.stock)]
    };
  }
  /** FF ke liye tag rows — EIR daily (issuance) ya StockDataa (stock, on demand). */
  async function ffDrill(spec, v) {
    const isTl = v.kind === 'tl';
    const scope = spec.scope || 'cur';
    if (scope === 'stock') {
      const e = FF.config.stock || {};
      const lit = (x) => `'${String(x).replace(/'/g, "\\'")}'`;
      const where = isTl ? `${e.tlName} = ${lit(v.name)}` : `${e.agentName} = ${lit(v.name)}`;
      const tq = `select ${e.tagId}, ${e.barcode}, ${e.cls}, ${e.tagType}, ${e.agentName}, ${e.tlName}, ${e.bcAllocatedAt}, ${e.agentAllocatedAt} where ${where} limit 3000`;
      let t = null;
      try { t = await FF.data.query(FF.config.stock.sheet, tq, { only: true }); } catch (err) { t = null; }
      const rows = ((t && t.rows) || []).map((r) => [FF.data.cellText(r[0]), FF.data.cellText(r[1]), FF.data.cellText(r[2]), FF.data.cellText(r[3]), FF.data.cellText(r[4]), FF.data.cellText(r[5]), FF.data.cellText(r[7]) || FF.data.cellText(r[6])]);
      return { title: `📦 Stock in hand · ${v.name}`, source: 'StockDataa (First Forward sheet)', note: `${rows.length} tag rows ${isTl ? `${v.name} + uske agents` : v.name} with.`, columns: ['TAG_ID', 'BARCODE', 'CLASS', 'TYPE', 'AGENT', 'TL', 'ALLOCATED'], rows };
    }
    const tk = U.dateKey(new Date());
    const daily = (FF.store.get('daily') || []).filter((r) => r.channel !== 'GV Partner' && personMatch(r, v.person, isTl));
    const ym = scope === 'last' ? v.rep.p.lastYm : scope === 'last2' ? (U.prevMonthKey ? U.prevMonthKey(v.rep.p.lastYm) : '') : v.ym;
    const rows = scope === 'today' ? daily.filter((r) => r.key === tk) : daily.filter((r) => r.ym === ym);
    const total = rows.reduce((n, r) => n + (Number(r.n) || 0), 0);
    return {
      title: `🏷️ ${scope === 'today' ? 'Aaj' : ym} · ${v.name}`, source: 'EIR (First Forward sheet)',
      note: `${rows.length} grouped rows · jod = ${fmt(total)} tag. EIR rows are not per tag, they are grouped by date + class + type.`,
      columns: ['DATE', 'CLASS', 'TYPE', 'AGENT', 'TL', 'COUNT'],
      rows: rows.map((r) => [r.key || (r.d && U.dateKey(r.d)) || '', r.cls || '', r.type || '', r.agentName || '', r.tlName || '', fmt(r.n)]),
      raw: rows
    };
  }

  // ---- exports -------------------------------------------------------------------------------------
  function viewCsv(v) {
    const rows = [['Field', 'Value']];
    rows.push(['Channel', v.ch === 'gv' ? 'GV Partner' : 'First Forward']);
    rows.push(['Name', v.name], ['ID', v.id || ''], ['TL', v.tlName || ''], ['Basis', v.ym]);
    rows.push([]);
    v.cards.forEach((c) => rows.push([c.label, c.value]));
    rows.push([]);
    rows.push(['Metric', 'Final (ledger)', ...(v.checks[0] ? v.checks[0].others.map((o) => o.label) : [])]);
    v.checks.forEach((c) => rows.push([c.metric, c.final, ...c.others.map((o) => o.value)]));
    rows.push([]);
    rows.push(['Class', v.lastYm, v.ym, 'Stock']);
    v.classes.forEach((c) => rows.push([c.cls, c.last, c.cur, c.stock]));
    return rows;
  }
  function viewText(v) {
    const lines = [`*📋 ${v.name}* (${v.ch === 'gv' ? 'GV Partner' : 'First Forward'} · ${v.kind === 'tl' ? 'Team Leader' : 'Agent'}${v.id ? ` · ${v.id}` : ''})`,
      `Basis: ${v.ym} · last month ${v.lastYm}`, ''];
    v.cards.forEach((c) => lines.push(`${c.icon || ''} ${c.label}: *${c.value}*${c.sub ? ` (${String(c.sub).replace(/<[^>]+>/g, '')})` : ''}`));
    if (v.checks.length) {
      lines.push('', '*🧮 Sheet vs Ledger:*');
      v.checks.forEach((c) => lines.push(`• ${c.metric}: ledger *${c.final}*${c.others.map((o) => ` · ${o.label} ${o.value} (${o.diff > 0 ? '+' : ''}${o.diff})`).join('')}`));
    }
    return lines.join('\n');
  }
  function viewPdf(v) {
    if (!FF.pdf || !FF.pdf.doc) throw new Error('The PDF module did not load');
    const label = v.ch === 'gv' ? 'GV Partner' : 'First Forward';
    const role = v.kind === 'tl' ? 'Team Leader' : 'Agent';
    const doc = FF.pdf.doc({
      title: `${label} · ${role} Summary`,
      subtitle: `${v.name}${v.id ? ` (ID: ${v.id})` : ''}${v.tlName ? ` · TL: ${v.tlName}` : ''}`,
      right: new Date().toLocaleDateString('en-IN')
    });

    // 1) Complete KPI strip — Expected was previously outside the first 5 cards.
    doc.kpis(v.cards.map((c) => ({
      label: c.label,
      value: String(c.value),
      sub: String(c.sub || '').replace(/<[^>]+>/g, '').slice(0, 90),
      color: '#2563eb'
    })));

    // 2) Complete class-wise issuance + stock.
    doc.section(`Class-wise Issuance (${v.lastYm || 'Last Month'} vs ${v.ym || 'Current MTD'}) & Stock`);
    doc.table({
      headers: ['Class', v.lastYm || 'Last Month', v.ym || 'Current MTD', 'Growth %', 'Stock'],
      align: ['left', 'right', 'right', 'right', 'right'],
      rows: v.classes.map((c) => [
        c.cls, fmt(c.last), fmt(c.cur),
        c.growth == null ? '—' : `${c.growth >= 0 ? '+' : ''}${Number(c.growth).toFixed(0)}%`,
        fmt(c.stock)
      ]),
      foot: [
        'GRAND TOTAL', fmt(v.totals.last), fmt(v.totals.cur),
        v.totals.growth == null ? '—' : `${v.totals.growth >= 0 ? '+' : ''}${Number(v.totals.growth).toFixed(0)}%`,
        fmt(v.totals.stock)
      ]
    });

    // 3) TL: agent-wise complete operational summary.
    if (v.kind === 'tl' && Array.isArray(v.team) && v.team.length) {
      const team = v.team;
      const isGv = v.ch === 'gv';
      doc.section(`Agent-wise Issuance & Stock (${team.length} Agents)`);
      const rows = team.map((a) => {
        const cur = Number(a.curTotal ?? a.cur) || 0;
        const last = Number(a.lastTotal ?? a.last) || 0;
        const stock = Number(a.stockTotal ?? a.stock) || 0;
        const vc4 = Number(a.curVc4) || 0;
        const comm = Number(a.curComm) || 0;
        const growth = last ? ((cur - last) / last) * 100 : null;
        return [
          a.isSelf ? `${a.name} (TL own)` : (a.name || '—'),
          a.id || '—', fmt(last), fmt(cur), fmt(vc4), fmt(comm), fmt(stock),
          growth == null ? '—' : `${growth >= 0 ? '+' : ''}${growth.toFixed(0)}%`
        ];
      });
      const totalLast = team.reduce((n,a)=>n+(Number(a.lastTotal ?? a.last)||0),0);
      const totalCur = team.reduce((n,a)=>n+(Number(a.curTotal ?? a.cur)||0),0);
      const totalStock = team.reduce((n,a)=>n+(Number(a.stockTotal ?? a.stock)||0),0);
      doc.table({
        columns: [
          { h: 'Agent Name', w: 3.2, align: 'left' }, { h: 'Agent ID', w: 1.6, align: 'left' },
          { h: 'Last Month', w: 1.25, align: 'right' }, { h: 'Current MTD', w: 1.25, align: 'right' },
          { h: 'VC4', w: .9, align: 'right' }, { h: 'Commercial', w: 1.05, align: 'right' },
          { h: 'Stock', w: 1.1, align: 'right' }, { h: 'Growth', w: 1.0, align: 'right' }
        ],
        rows,
        foot: ['TEAM TOTAL', '', fmt(totalLast), fmt(totalCur),
          fmt(team.reduce((n,a)=>n+(Number(a.curVc4)||0),0)),
          fmt(team.reduce((n,a)=>n+(Number(a.curComm)||0),0)),
          fmt(totalStock),
          totalLast ? `${totalCur >= totalLast ? '+' : ''}${((totalCur-totalLast)/totalLast*100).toFixed(0)}%` : '—']
      });

      // Agent × class stock/issuance where the loaded team model exposes class buckets.
      const classKeys = [...new Set(team.flatMap(a => Object.keys(a.classes || {})))];
      if (classKeys.length) {
        doc.section('Agent-wise Class Issuance');
        doc.table({
          columns: [{ h: 'Agent Name', w: 3.2, align: 'left' }, ...classKeys.map(k => ({ h: k, w: 1, align: 'right' })), { h: 'TOTAL', w: 1.1, align: 'right' }],
          align: ['left', ...classKeys.map(() => 'right'), 'right'],
          rows: team.map(a => {
            const vals = classKeys.map(k => Number((a.classes || {})[k]) || 0);
            return [a.name || '—', ...vals.map(fmt), fmt(vals.reduce((x,y)=>x+y,0))];
          }),
          foot: ['GRAND TOTAL', ...classKeys.map(k => fmt(team.reduce((n,a)=>n+(Number((a.classes||{})[k])||0),0))),
            fmt(team.reduce((n,a)=>n+classKeys.reduce((x,k)=>x+(Number((a.classes||{})[k])||0),0),0))]
        });
      }
    }

    // 4) Source/check section and explicit expected figure.
    const expectedCard = v.cards.find(c => c.key === 'expected');
    doc.section('Projection & Data Source');
    doc.table({
      headers: ['Metric', 'Value', 'Details'],
      align: ['left','right','left'],
      rows: [
        ['Expected in month', expectedCard ? fmt(expectedCard.value) : '—',
          expectedCard ? String(expectedCard.sub || '').replace(/<[^>]+>/g, '') : '—'],
        ['Current month issuance', fmt(v.totals.cur), 'Final issuance total'],
        ['Last month issuance', fmt(v.totals.last), 'Previous month total'],
        ['Stock in hand', fmt(v.totals.stock), 'Final stock total']
      ]
    });

    if (v.checks.length) {
      doc.section('Sheet vs Ledger (Cross-check)');
      doc.table({
        headers: ['Metric', 'Final', ...v.checks[0].others.map(o => o.label), 'Difference'],
        align: ['left', 'right', ...v.checks[0].others.map(() => 'right'), 'right'],
        rows: v.checks.map(c => [
          c.metric, fmt(c.final), ...c.others.map(o => fmt(o.value)),
          c.others.length ? `${c.others[0].diff > 0 ? '+' : ''}${fmt(c.others[0].diff || 0)}` : '—'
        ])
      });
    }

    doc.footer(`${FF.config.brand || 'ApnaPayment'} · ${label} · ${role} · Grand Total: Last ${fmt(v.totals.last)} | MTD ${fmt(v.totals.cur)} | Stock ${fmt(v.totals.stock)}`);
    return doc.finish();
  }

  // ---- page ----------------------------------------------------------------------------------------
  /** GV people — jo abhi memory me hai (turant). Heavy datasets background me load hote hain. */
  function gvListNow() {
    try { return (FF.gvTruth && FF.gvTruth.people) ? FF.gvTruth.people() : []; } catch { return []; }
  }
  /** ⚡ Fast open: GV list turant (current memory), poora data aane par `onLate(list)` se repaint. */
  async function loadList(ch, onLate) {
    if (ch === 'gv') {
      const now = gvListNow();
      const heavy = ensureGv().then(() => gvListNow()).catch(() => []);
      if (onLate) heavy.then((list) => { if (Array.isArray(list) && list.length) { try { onLate(list); } catch { /* ignore */ } } });
      if (now.length) return now;                              // ⚡ turant
      const waited = await U.within(heavy, 1500, null);        // cold start — thoda intezaar
      return waited || now;
    }
    return FF.agentSummary.loadPeople('ff');
  }
  function matchList(list, q) { return FF.agentSummary.matchPeople(list, q); }
  function suggestions(list, q) { return FF.agentSummary.topSuggestions(list, q); }

  function personSpec(p, ch) {
    const isTl = /tl$/.test(String(p.kind || ''));
    const id = p.id || p.sub || '';
    if (ch === 'gv') {
      return { kind: isTl ? 'gv-tl' : 'gv-agent', name: p.name, id, sub: id, tlName: p.tl, tlId: p.tlId, mobile: p.mobile, direct: p.isDirect };
    }
    return { kind: isTl ? 'ff-tl' : 'ff-agent', name: p.name, id, sub: id, tl: p.tl, tlId: p.tlId, mobile: p.mobile, direct: p.isDirect };
  }

  function makePage(ch) {
    const isGv = ch === 'gv';
    const S = { list: [], view: null, person: null };
    async function render(root, params) {
      const label = isGv ? 'GV Partner' : 'First Forward';
      root.innerHTML = `<div class="page gs-page">
        <div class="gs-top">
          <div>
            <h1>${isGv ? '🟩' : '🟦'} ${label} · Agent / TL Summary</h1>
            <p class="sub">Search: <b>naam · agent name · TL name · ID · mobile</b> — the full report, with clickable KPIs and tag-level proof.</p>
          </div>
          <div class="gs-top-act">
            <button class="btn small" data-gs-switch="${isGv ? 'ff' : 'gv'}" title="Check the other channel">${isGv ? '🟦 First Forward' : '🟩 GV Partner'} — view</button>
            <button class="btn small" data-gs-refresh>🔄 Refresh</button>
          </div>
        </div>
        <div class="card gs-search-card"><div class="card-body">
          <div class="gs-search">
            <span class="gs-search-ico">🔎</span>
            <input id="gs-q" class="input" type="search" placeholder="Agent / TL ka naam, ID ya 10-digit mobile…" value="${esc((params && (params.name || params.q)) || '')}" autocomplete="off" aria-label="Search">
            <button class="btn primary" data-gs-search>Search</button>
            <div id="gs-drop" class="gs-drop" hidden></div>
          </div>
          <div class="gs-quick"><span class="dim small">⚡ Turant kholo:</span><div id="gs-sug" class="gs-sug"></div></div>
        </div></div>
        <div id="gs-body">${U.spinner(`${label} ka loading data…`)}</div>
        <section class="card ib-card" id="gs-issue-board"></section>
      </div>`;
      const body = U.$('#gs-body', root), qEl = U.$('#gs-q', root), drop = U.$('#gs-drop', root), sug = U.$('#gs-sug', root);
      const asked = params && (params.name || params.q);
      S.list = [];
      let lateList = () => {};
      try { S.list = await loadList(ch, (list) => { S.list = list; lateList(list); }); }
      catch (err) { body.innerHTML = U.errorBox(err, 'data-gs-retry'); return; }
      const paintSug = (q) => {
        const hits = suggestions(S.list, q);
        sug.innerHTML = hits.length ? hits.map((p) => {
          const tl = /tl$/.test(p.kind);
          return `<button type="button" class="gs-chipbtn ${tl ? 'tl' : 'ag'}" data-gs-pick="${esc(`${p.kind}|${p.name}`)}" data-gs-pick-id="${esc(p.id || '')}">
            <b>${esc(p.name)}</b>${p.id ? ` <small class="mono dim">${esc(p.id)}</small>` : ''} <small class="dim">· ${fmt(p.cur)} mtd · ${fmt(p.stock)} stock${(p.today !== undefined) ? ` · ${fmt(p.today)} aaj` : ''}</small></button>`;
        }).join('') : '<span class="dim small">No matching name/ID/mobile found</span>';
      };
      try { if (FF.issueBoard && FF.issueBoard.setTl) FF.issueBoard.setTl(ch, ''); } catch { /* optional */ }
      // 📊 v235 — all agents issuance board (month · sort · Excel); row click → usi agent ka poora summary
      if (FF.issueBoard && FF.issueBoard.mount) void FF.issueBoard.mount(U.$('#gs-issue-board', root), ch, (name, id) => {
        const norm2 = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const hit = S.list.find((p) => !/tl$/.test(String(p.kind || '')) && ((id && String(p.id || '').toUpperCase() === String(id).toUpperCase()) || norm2(p.name) === norm2(name))) || matchList(S.list, name)[0];
        if (hit) { pick(hit); setTimeout(() => { if (body && body.scrollIntoView) body.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 150); }
        else U.toast('This agent is not in the agent list', 'warn');
      });
      else { const h = U.$('#gs-issue-board', root); if (h) h.remove(); }
      lateList = (list) => {
        paintSug(qEl ? qEl.value : '');
        if (asked && !S.person) { const h = matchList(list, asked)[0]; if (h) pick(h); }
      };
      const showDrop = (q) => {
        const hits = matchList(S.list, q);
        drop.innerHTML = hits.length ? hits.slice(0, 40).map((p) => {
          const tl = /tl$/.test(p.kind);
          return `<button type="button" class="gs-drop-opt" data-gs-pick="${esc(`${p.kind}|${p.name}`)}" data-gs-pick-id="${esc(p.id || '')}">
            <span><span class="gs-tag ${tl ? 'tl' : 'ag'}">${tl ? 'TL' : 'Agent'}</span> <b>${esc(p.name)}</b>${p.id ? ` <small class="mono dim">${esc(p.id)}</small>` : ''}${!tl && p.tl ? ` <small class="dim">· TL ${esc(p.tl)}</small>` : ''}</span>
            <span class="dim small">last <b>${fmt(p.last)}</b> · mtd <b>${fmt(p.cur)}</b>${p.today !== undefined ? ` · aaj <b>${fmt(p.today)}</b>` : ''} · stock <b>${fmt(p.stock)}</b>${p.sheetCur !== null && p.sheetCur !== undefined ? ` · sheet ${fmt(p.sheetCur)}` : ''}</span></button>`;
        }).join('') : '<div class="gs-drop-empty dim">Nothing found</div>';
        drop.hidden = false;
      };
      const paintExtras = (v, age) => {
        if (FF.charts && FF.charts.mount) { try { FF.charts.mount(body); } catch { /* charts optional */ } }
        if (FF.app && FF.app.enhanceTables) { try { FF.app.enhanceTables(body); } catch { /* optional */ } }
        if (age !== false) loadAgeing(v);
      };
      const resolveQ = (q) => (S.person && S.person.id && norm(q) === norm(S.person.name) ? S.person : matchList(S.list, q)[0]);
      // 👥 v3.125.480 — same naam ke kai agents hon to report ke upar saaf chooser: kaunsa ID is open + remaining ek click me
      const sameNameHtml = (person) => {
        try {
          const twins = S.list.filter((p) => p.kind === person.kind && norm(p.name) === norm(person.name));
          if (twins.length < 2) return '';
          return `<div class="card" style="margin:0 0 12px;border:2px solid #f59e0b;background:#fffbeb"><div class="card-body" style="padding:10px 14px">
            <b>⚠️ “${esc(person.name)}” name has ${twins.length} different agents</b> — now <b>ID ${esc(person.id || '—')}</b> is open. Click an ID if you need another:
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">${twins.map((p) => `<button type="button" class="gs-chipbtn ag${String(p.id || '') === String(person.id || '') ? ' on' : ''}" style="${String(p.id || '') === String(person.id || '') ? 'outline:2px solid #16a34a' : ''}" data-gs-pick="${esc(`${p.kind}|${p.name}`)}" data-gs-pick-id="${esc(p.id || '')}"><b class="mono">${esc(p.id || '—')}</b> <small class="dim">· TL ${esc(p.tl || '—')} · ${fmt(p.cur)} mtd · ${fmt(p.stock)} stock</small></button>`).join('')}</div></div></div>`;
        } catch { return ''; }
      };
      let pickSeq = 0;
      // Browser ko ek frame do — spinner/selection turant dikhe, phir heavy report build ho (click "atakta" nahi).
      const nextFrame = () => new Promise((res) => { let done = false; const go = () => { if (!done) { done = true; res(); } }; try { requestAnimationFrame(() => setTimeout(go, 0)); } catch { /* no raf */ } setTimeout(go, 80); });
      async function pick(person) {
        if (!person) return;
        const seq = ++pickSeq;
        S.person = person;
        try { if (FF.issueBoard && FF.issueBoard.setTl) FF.issueBoard.setTl(ch, /tl$/.test(String(person.kind || '')) ? person.name : '', /tl$/.test(String(person.kind || '')) ? (person.id || person.sub || '') : ''); } catch { /* optional */ }
        drop.hidden = true;
        if (qEl) qEl.value = person.name;
        body.innerHTML = U.spinner(`${person.name} report is being prepared…`);
        await nextFrame();
        if (seq !== pickSeq || !body.isConnected) return;
        paintSug('');
        let view = null;
        try {
          if (isGv) {
            // ⚡ GV: jo abhi memory me hai usse TURANT report (stock + issuance last/current + today),
            // heavy datasets (master/report/stock*) background me load hote hain aur numbers sync kar dete hain.
            const spec = personSpec(person, 'gv');
            const paintGv = (v, age) => { S.view = v; state.view = v; body.innerHTML = sameNameHtml(person) + reportHtml(v); try { if (FF.newAgentTag) FF.newAgentTag.paint(body); } catch { /* ignore */ } paintExtras(v, age); };
            const now = FF.gvTruth.person(spec);
            const hasNow = !!(now.ledger.rows.all.length || now.stock.total || (now.sheet && now.sheet.found));
            const heavy = ensureGv(person).catch(() => {});
            if (hasNow) {
              paintGv(gvView(now, person), true);
              heavy.then(() => {
                if (S.person !== person || !body.isConnected) return;
                try {
                  const v2 = gvView(FF.gvTruth.person(spec), person);
                  if (S.view) { v2.ageing = S.view.ageing; v2.ageState = S.view.ageState; }
                  paintGv(v2, false);
                } catch { /* late repaint best effort */ }
              });
              return;
            }
            await U.within(heavy, 9000, null);
            paintGv(gvView(FF.gvTruth.person(spec), person), true);
            return;
          }
          view = await ffView(personSpec(person, 'ff'), person);
        } catch (err) {
          if (seq === pickSeq) body.innerHTML = U.errorBox(err, 'data-gs-retry');
          return;
        }
        if (seq !== pickSeq || !body.isConnected) return;   // user ne beech me dusra naam khol diya — old result na likho
        S.view = view; state.view = view;
        body.innerHTML = sameNameHtml(person) + reportHtml(view);
        try { if (FF.newAgentTag) FF.newAgentTag.paint(body); } catch { /* ignore */ }
        paintExtras(view, true);
      }
      async function loadAgeing(view) {
        if (!FF.stockAge || !FF.stockAge.compute) { view.ageState = 'unavailable'; return; }
        view.ageState = 'loading';
        const spec = personSpec(view.person || S.person, ch);
        const scope = spec.kind.endsWith('tl')
          ? { kind: 'tl', key: spec.name, ch, title: spec.name }
          : { kind: 'agent', key: spec.id || spec.name, keys: [spec.name, spec.id].filter(Boolean), ch, title: spec.name };
        let res = null;
        try { res = await FF.stockAge.compute(scope, { waitMs: 45000 }); } catch { res = null; }
        if (S.view !== view) return;
        view.ageing = res && (res[ch] || res.ff || res.gv) || null;
        view.ageState = view.ageing ? 'ready' : 'unavailable';
        const host = U.$('.gs-report', body);
        if (!host) return;
        const grids = host.querySelectorAll('.gs-grid2');
        const grid = grids[1];
        if (grid) grid.innerHTML = `${ageingHtml(view)}${checksHtml(view) || ''}`;
        else host.insertAdjacentHTML('beforeend', ageingHtml(view));
      }
      paintSug('');
      if (qEl) {
        qEl.addEventListener('focus', () => showDrop(qEl.value));
        let timer = 0;
        qEl.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { showDrop(qEl.value); paintSug(qEl.value); }, 120); });
        qEl.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { const hit = resolveQ(qEl.value); if (hit) pick(hit); }
          else if (e.key === 'Escape') drop.hidden = true;
        });
      }
      if (root.__gsClick) root.removeEventListener('click', root.__gsClick);
      root.__gsClick = async (e) => {
        if (e.target.closest('[data-gs-retry]')) { if (S.person) pick(S.person); else render(root, params); return; }
        const pickBtn = e.target.closest('[data-gs-pick]');
        if (pickBtn) {
          // 🆔 v3.125.479 — same naam ke kai agents (Sushil Kumar × 3): pehle ID se, sirf ID na ho tab naam se
          const [kind, ...nm] = pickBtn.dataset.gsPick.split('|'); const name = nm.join('|'); const pid = String(pickBtn.dataset.gsPickId || '').toUpperCase();
          const byId = pid ? S.list.find((p) => p.kind === kind && String(p.id || '').toUpperCase() === pid) : null;
          pick(byId || (pid ? { kind, name, id: pid } : S.list.find((p) => p.kind === kind && norm(p.name) === norm(name))) || { kind, name }); return;
        }
        if (e.target.closest('[data-gs-search]')) { const hit = resolveQ(qEl.value); if (hit) pick(hit); else U.toast('No matching Agent / TL found', 'warn'); return; }
        if (e.target.closest('[data-gs-refresh]')) { try { if (FF.gv && FF.gv.refresh) await FF.gv.refresh(); if (FF.agentSummary && FF.agentSummary.clearCaches) FF.agentSummary.clearCaches(); } catch { /* ignore */ } S.list = await loadList(ch).catch(() => S.list); paintSug(qEl ? qEl.value : ''); if (S.person) pick(S.person); return; }
        const sw = e.target.closest('[data-gs-switch]');
        if (sw && FF.app && FF.app.navigate) { FF.app.navigate(`${sw.dataset.gsSwitch}AgentSummary`, { name: S.person ? S.person.name : '' }); return; }
        const kpi = e.target.closest('[data-gs-kpi]');
        if (kpi && kpi.dataset.gsKpi === 'comm') return;
        if (kpi && S.view) { const k = S.view.cards.find((c) => c.key === kpi.dataset.gsKpi); if (k) openDrill(k.drill || { scope: k.key === 'stock' ? 'stock' : k.key === 'last' ? 'last' : k.key === 'last2' ? 'last2' : k.key === 'today' ? 'today' : 'cur' }); return; }
        const dn = e.target.closest('[data-gs-dscope]');
        if (dn && S.view) { const sc = dn.dataset.gsDscope, dc = dn.dataset.gsDcls; const ym = sc === 'last' ? S.view.lastYm : sc === 'stock' ? 'stock' : S.view.ym; openDrill({ scope: sc, cls: dc, fromDonut: true, title: `${dc} · ${ym} · ${S.view.name}` }); return; }
        const cls = e.target.closest('[data-gs-cls]');
        if (cls && S.view) { openDrill({ scope: 'cur', cls: cls.dataset.gsCls, title: `${cls.dataset.gsCls} · ${S.view.name}` }); return; }
        const ag = e.target.closest('[data-gs-agent]');
        if (ag) { const found = S.list.find((p) => !/tl$/.test(p.kind) && (norm(p.name) === norm(ag.dataset.gsAgent) && (!ag.dataset.gsAgentId || String(p.id || '') === ag.dataset.gsAgentId))); if (found) pick(found); else pick({ kind: isGv ? 'gv-agent' : 'ff-agent', name: ag.dataset.gsAgent, id: ag.dataset.gsAgentId }); return; }
        const act = e.target.closest('[data-gs-act]');
        if (act && S.view) {
          const kind = act.dataset.gsAct;
          try {
            if (kind === 'csv') { U.downloadCsv(`${S.view.name} - Stock and Issuance Summary.csv`, viewCsv(S.view)[0], viewCsv(S.view).slice(1)); U.toast('CSV ✓', 'ok'); }
            else if (kind === 'pdf') {
              const filename = `${S.view.name} - Stock and Issuance Summary.pdf`;
              if (U.downloadStart) U.downloadStart(filename, 'Preparing PDF…');
              if (U.downloadYield) await U.downloadYield();
              try {
                if (!FF.pdf && FF.lazy && FF.lazy.need) await FF.lazy.need('pdf');
                if (!FF.pdf || !FF.pdf.doc || typeof FF.pdf.download !== 'function') throw new Error('The PDF module did not load');
                const blob = viewPdf(S.view);
                if (!blob) throw new Error('PDF no data bana');
                FF.pdf.download(blob, filename);
                U.toast('PDF ✓', 'ok');
              } catch (err) {
                if (U.downloadFail) U.downloadFail(filename, (err && err.message) || 'PDF export failed');
                throw err;
              }
            }
            else if (kind === 'wa') window.open(U.waLink(viewText(S.view)), '_blank', 'noopener');
            else if (kind === 'copy') { await U.copyText(viewText(S.view)); U.toast('Copy ✓', 'ok'); }
            else if (kind === 'excel') { FF.xlsx.download(`${S.view.name} - Stock and Issuance Summary.xlsx`, { Summary: viewCsv(S.view), Classes: [['Class', S.view.lastYm, S.view.ym, 'Stock'], ...S.view.classes.map((c) => [c.cls, c.last, c.cur, c.stock])] }); U.toast('Excel ✓', 'ok'); }
          } catch (err) { U.toast((err && err.message) || 'Export fail hua', 'err'); }
          return;
        }
        if (!e.target.closest('.gs-search')) drop.hidden = true;
      };
      root.addEventListener('click', root.__gsClick);
      const hit = asked ? matchList(S.list, asked)[0] : null;
      if (hit) await pick(hit);
      else if (!asked && S.list[0]) await pick(S.list[0]);
      else if (asked) body.innerHTML = `<div class="card"><div class="card-body empty">“${esc(asked)}” is not yet in the list, not found in — ${label} full data is loading in the background; it will open as soon as it arrives.</div></div>`;
      else body.innerHTML = '<div class="card"><div class="card-body empty">No Agent / TL data found — does the GV sheet have data? Check Settings → Data source.</div></div>';
    }
    return { title: 'Agent / TL Summary', render };
  }

  FF.pages.gvAgentSummary = makePage('gv');
  FF.pages.ffAgentSummary = makePage('ff');
  FF.summaryUI = { makePage, viewCsv, viewText, openDrill, closeDrawer, _deriveDrill: deriveDrill, _agentsDrill: agentsDrill, _sheetDrill: sheetDrill };
})(window.FF);
