/* 🚚 Chassis Tag Closure Report (v3.125.939) — Reports → Chassis Tag Closure Report
   Data: IDFC "Chassis Tag Auto Closure Report" daily mails (server: chassis-closure.js, /api/chassis) — 95 days.
   Tag chassis number par issue hua, 90 din me VRN update nahi hua → bank ne tag force-close kar diya.
   Report: kis agent ke sabse zyada closure, kiska negative balance sabse zyada, din-wise, class-wise, poori list. */
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, fmt = U.fmt;
  const st = { data: null, err: '', from: '', to: '', agent: '', cls: '', bal: '', q: '', sortA: { k: 'n', d: -1 }, sortR: { k: 'date', d: -1 }, show: 200 };
  const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^\d.-]/g, '')); return Number.isFinite(n) ? n : 0; };
  const rs = (v) => `${v < 0 ? '−' : ''}₹${fmt(Math.round(Math.abs(v) * 100) / 100)}`;
  const iso = (d) => { const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(d || '')); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
  const dLbl = (i) => (i ? new Date(`${i}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', weekday: 'short' }) : '—');
  const daysBetween = (a, b) => (a && b ? Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5) : null);
  const CLS_COL = { VC4: '#2563eb', VC5: '#0f766e', VC6: '#0891b2', VC7: '#059669', VC8: '#65a30d', VC9: '#ca8a04', VC10: '#d97706', VC11: '#ea580c', VC12: '#c72f72', VC13: '#b45309', VC14: '#0d9488', VC15: '#1d4ed8', VC16: '#475569', VC20: '#1e3a8a' };
  const clsChip = (c) => `<span class="cc-chip" style="background:${CLS_COL[c] || '#475569'}">${esc(c || '—')}</span>`;

  function rows() {
    const d = st.data; if (!d || !d.header) return [];
    const H = d.header, ix = (n) => H.indexOf(n);
    const c = { rep: ix('Report Date'), cd: ix('DATE_OF_CLOSURE Date'), ct: ix('DATE_OF_CLOSURE Time'), tag: ix('TAG_ID'), ch: ix('CHASSIS_NUMBER'), cls: ix('CCH'), id: ix('ISSUE_DATE Date'), it: ix('ISSUE_DATE Time'), aid: ix('AGENT_ID'), an: ix('AGENT_NAME'), bal: ix('CURRENT_TAG_BALANCE'), rem: ix('REMARKS'), cust: ix('CUSTOMER_ID'), ld: ix('LAST_TXN_DT Date'), lt: ix('LAST_TXN_DT Time'), bc: ix('BC_NAME') };
    const g = (r, k) => (c[k] >= 0 ? String(r[c[k]] == null ? '' : r[c[k]]).trim() : '');
    return d.rows.map((r) => {
      const date = iso(g(r, 'cd')) || iso(g(r, 'rep')), issue = iso(g(r, 'id')), last = iso(g(r, 'ld'));
      return { date, time: g(r, 'ct'), tag: g(r, 'tag'), chassis: g(r, 'ch'), cls: g(r, 'cls').toUpperCase(), issue, itime: g(r, 'it'), agentId: g(r, 'aid'), agent: g(r, 'an') || '(no name)', bal: num(g(r, 'bal')), remark: g(r, 'rem'), cust: g(r, 'cust'), last, ltime: g(r, 'lt'), age: daysBetween(issue, date), idle: daysBetween(last, date) };
    });
  }
  function filtered(all) {
    const q = st.q.trim().toUpperCase();
    return all.filter((r) => (!st.from || r.date >= st.from) && (!st.to || r.date <= st.to) && (!st.agent || r.agent === st.agent) && (!st.cls || r.cls === st.cls)
      && (!st.bal || (st.bal === 'neg' ? r.bal < 0 : st.bal === 'pos' ? r.bal > 0 : r.bal === 0))
      && (!q || `${r.tag} ${r.chassis} ${r.cust} ${r.agent} ${r.agentId}`.toUpperCase().includes(q)));
  }
  function byAgent(list) {
    const m = new Map();
    for (const r of list) {
      const a = m.get(r.agent) || { agent: r.agent, id: r.agentId, n: 0, neg: 0, negAmt: 0, pos: 0, posAmt: 0, net: 0, cls: {}, last: '', worst: 0 };
      a.n++; a.net += r.bal; a.cls[r.cls] = (a.cls[r.cls] || 0) + 1;
      if (r.bal < 0) { a.neg++; a.negAmt += r.bal; if (r.bal < a.worst) a.worst = r.bal; } else if (r.bal > 0) { a.pos++; a.posAmt += r.bal; }
      if (r.date > a.last) a.last = r.date;
      m.set(r.agent, a);
    }
    return [...m.values()];
  }
  function group(list, key) {
    const m = new Map();
    for (const r of list) { const k = r[key] || '—'; const x = m.get(k) || { k, n: 0, neg: 0, negAmt: 0, posAmt: 0, net: 0 }; x.n++; x.net += r.bal; if (r.bal < 0) { x.neg++; x.negAmt += r.bal; } else x.posAmt += r.bal; m.set(k, x); }
    return [...m.values()];
  }
  const sortBy = (arr, s) => arr.sort((x, y) => { const p = x[s.k], q = y[s.k]; return (typeof p === 'string' ? String(p).localeCompare(String(q)) : p - q) * s.d; });

  function paint(root) {
    const all = rows();
    const days = [...new Set(all.map((r) => r.date))].filter(Boolean).sort();
    const list = filtered(all);
    const A = sortBy(byAgent(list), st.sortA);
    const D = group(list, 'date').sort((a, b) => (a.k < b.k ? 1 : -1));
    const C = group(list, 'cls').sort((a, b) => b.n - a.n);
    const tot = list.length, neg = list.filter((r) => r.bal < 0), negAmt = neg.reduce((s, r) => s + r.bal, 0), posAmt = list.filter((r) => r.bal > 0).reduce((s, r) => s + r.bal, 0);
    const topN = byAgent(list).sort((a, b) => b.n - a.n)[0], topNeg = byAgent(list).sort((a, b) => a.negAmt - b.negAmt)[0];
    const worstTag = neg.slice().sort((a, b) => a.bal - b.bal)[0];
    const nDays = new Set(list.map((r) => r.date)).size || 1;
    const ages = list.map((r) => r.age).filter((x) => x != null), avgAge = ages.length ? Math.round(ages.reduce((s, x) => s + x, 0) / ages.length) : null;
    const noUse = list.filter((r) => r.last && r.issue && r.last === r.issue).length;
    const agents = [...new Set(all.map((r) => r.agent))].sort(), classes = [...new Set(all.map((r) => r.cls))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const kpi = (tone, icon, title, value, foot) => `<div class="kpi ${tone}"><div class="kpi-top"><span class="kpi-title">${esc(title)}</span><span class="kpi-icon">${icon}</span></div><div class="kpi-value">${value}</div><div class="kpi-foot">${foot || ''}</div></div>`;
    const th = (g, k, label, s, cls) => `<th class="cc-sort ${cls || ''}${s.k === k ? ' on' : ''}" data-cc-sort="${g}:${k}">${label}${s.k === k ? (s.d < 0 ? ' ▼' : ' ▲') : ''}</th>`;
    const balTd = (v) => `<td class="num ${v < 0 ? 'cc-neg' : v > 0 ? 'cc-pos' : 'dim'}">${v ? rs(v) : '₹0'}</td>`;
    const mxA = Math.max(1, ...A.map((a) => a.n)), mxNeg = Math.min(-1, ...A.map((a) => a.negAmt));
    const R = sortBy(list.slice(), st.sortR);
    const sel = (k, opts, cur, all0) => `<select class="input" data-cc="${k}"><option value="">${all0}</option>${opts.map((o) => `<option value="${esc(o[0])}"${o[0] === cur ? ' selected' : ''}>${esc(o[1])}</option>`).join('')}</select>`;
    root.innerHTML = `
      <section class="card">
        <div class="card-head"><div><h3>🚚 Chassis Tag Closure Report</h3><span class="dim small">IDFC "Chassis Tag Auto Closure Report" mail · VRN not updated by the due date → tag force-closed · ${st.data && st.data.archived ? 'up to 12 months, kept on this Mac' : 'last 95 days'} · ${days.length} report days (${esc(dLbl(days[0]).replace(/^\w+, /, ''))} → ${esc(dLbl(days[days.length - 1]).replace(/^\w+, /, ''))})</span></div>
          <div class="card-actions"><button type="button" class="btn small" data-cc="csv">⬇ CSV</button>${st.data.admin ? ' <button type="button" class="btn small" data-cc="run">↻ Import now</button>' : ''}</div></div>
        <div class="cc-filters">
          <label>From <input type="date" class="input" data-cc="from" value="${esc(st.from)}"></label>
          <label>To <input type="date" class="input" data-cc="to" value="${esc(st.to)}"></label>
          ${sel('agent', agents.map((a) => [a, a]), st.agent, 'All agents')}
          ${sel('cls', classes.map((c) => [c, c]), st.cls, 'All classes')}
          ${sel('bal', [['neg', 'Negative balance'], ['pos', 'Positive balance'], ['zero', 'Zero balance']], st.bal, 'Any balance')}
          <input type="search" class="input" data-cc="q" placeholder="Tag / chassis / customer / agent" value="${esc(st.q)}">
          ${st.from || st.to || st.agent || st.cls || st.bal || st.q ? '<button type="button" class="btn small ghost" data-cc="clear">✕ Clear</button>' : ''}
        </div>
        <div class="kpi-grid">
          ${kpi('g1', '🚚', 'Tags closed', fmt(tot), `${nDays} days · avg ${(tot / nDays).toFixed(1)}/day`)}
          ${kpi('g6', '🔻', 'Negative balance tags', fmt(neg.length), `${tot ? Math.round(neg.length / tot * 100) : 0}% of closed · total <b class="cc-neg">${rs(negAmt)}</b>`)}
          ${kpi('g3', '💰', 'Positive balance left', rs(posAmt), `on ${fmt(list.filter((r) => r.bal > 0).length)} tags · net ${rs(negAmt + posAmt)}`)}
          ${kpi('g2', '🏆', 'Most closures', topN ? esc(topN.agent) : '—', topN ? `${fmt(topN.n)} tags · ${tot ? Math.round(topN.n / tot * 100) : 0}% of all` : '')}
          ${kpi('g8', '⚠️', 'Most negative balance', topNeg && topNeg.negAmt < 0 ? esc(topNeg.agent) : '—', topNeg && topNeg.negAmt < 0 ? `<b class="cc-neg">${rs(topNeg.negAmt)}</b> on ${topNeg.neg} tags` : 'no negative balance')}
          ${kpi('g5', '📉', 'Worst single tag', worstTag ? `<span class="cc-neg">${rs(worstTag.bal)}</span>` : '—', worstTag ? `${esc(worstTag.agent)} · ${esc(worstTag.cls)} · ${esc(worstTag.chassis)}` : '')}
          ${kpi('g4', '⏳', 'Issue → closure', avgAge != null ? `${avgAge}<small> days</small>` : '—', 'average age when force-closed')}
          ${kpi('g7', '🧊', 'Never used', fmt(noUse), 'last txn on the issue day itself')}
        </div>
      </section>
      <section class="card">
        <div class="card-head"><div><h3>👤 Agent-wise</h3><span class="dim small">Click a heading to sort · click an agent to filter</span></div></div>
        <div class="table-wrap"><table class="tbl compact cc-tbl"><thead><tr><th class="num">#</th>${th('a', 'agent', 'Agent', st.sortA)}${th('a', 'n', 'Closed', st.sortA, 'num')}<th>Share</th>${th('a', 'neg', 'Neg. tags', st.sortA, 'num')}${th('a', 'negAmt', 'Negative ₹', st.sortA, 'num')}${th('a', 'worst', 'Worst tag', st.sortA, 'num')}${th('a', 'posAmt', 'Positive ₹', st.sortA, 'num')}${th('a', 'net', 'Net balance', st.sortA, 'num')}<th>Classes</th>${th('a', 'last', 'Last closure', st.sortA)}</tr></thead><tbody>
          ${A.map((a, i) => `<tr class="cc-click" data-cc-agent="${esc(a.agent)}"><td class="num dim">${i + 1}</td><td><b>${esc(a.agent)}</b>${topN && a.agent === topN.agent ? ' <span class="cc-badge b1">Most closures</span>' : ''}${topNeg && topNeg.negAmt < 0 && a.agent === topNeg.agent ? ' <span class="cc-badge b2">Most negative</span>' : ''}<div class="dim small">${esc(a.id)}</div></td><td class="num"><b>${fmt(a.n)}</b></td><td class="cc-barc"><div class="cc-bar"><i style="width:${(a.n / mxA * 100).toFixed(1)}%"></i></div><small>${tot ? (a.n / tot * 100).toFixed(1) : 0}%</small></td><td class="num">${a.neg ? `<b class="cc-neg">${a.neg}</b>` : '<span class="dim">0</span>'}</td><td class="num cc-negc">${a.negAmt ? `<div class="cc-bar neg"><i style="width:${(a.negAmt / mxNeg * 100).toFixed(1)}%"></i></div><b class="cc-neg">${rs(a.negAmt)}</b>` : '<span class="dim">—</span>'}</td>${balTd(a.worst)}${balTd(a.posAmt)}${balTd(a.net)}<td>${Object.entries(a.cls).sort((x, y) => y[1] - x[1]).map(([k, n]) => `${clsChip(k)}<small>${n}</small>`).join(' ')}</td><td>${esc(dLbl(a.last))}</td></tr>`).join('')}
          <tr class="total"><td></td><td><b>Total · ${A.length} agents</b></td><td class="num"><b>${fmt(tot)}</b></td><td></td><td class="num"><b>${neg.length}</b></td><td class="num"><b class="cc-neg">${rs(negAmt)}</b></td><td></td>${balTd(posAmt)}${balTd(negAmt + posAmt)}<td></td><td></td></tr>
        </tbody></table></div>
      </section>
      <div class="cc-two">
        <section class="card">
          <div class="card-head"><div><h3>📆 Day-wise</h3><span class="dim small">Closure date (bank closes at ~01:30 IST)</span></div></div>
          <div class="table-wrap tall"><table class="tbl compact cc-tbl"><thead><tr><th>Date</th><th class="num">Closed</th><th class="num">Neg. tags</th><th class="num">Negative ₹</th><th class="num">Net ₹</th></tr></thead><tbody>
            ${D.map((x) => `<tr><td><b>${esc(dLbl(x.k))}</b></td><td class="num"><b>${x.n}</b></td><td class="num">${x.neg || '<span class="dim">0</span>'}</td>${balTd(x.negAmt)}${balTd(x.net)}</tr>`).join('')}
          </tbody></table></div>
        </section>
        <section class="card">
          <div class="card-head"><div><h3>🚗 Class-wise (CCH)</h3><span class="dim small">Which vehicle classes get closed most</span></div></div>
          <div class="table-wrap"><table class="tbl compact cc-tbl"><thead><tr><th>Class</th><th class="num">Closed</th><th class="num">Share</th><th class="num">Neg. tags</th><th class="num">Negative ₹</th><th class="num">Net ₹</th></tr></thead><tbody>
            ${C.map((x) => `<tr class="cc-click" data-cc-cls="${esc(x.k)}"><td>${clsChip(x.k)}</td><td class="num"><b>${x.n}</b></td><td class="num">${tot ? (x.n / tot * 100).toFixed(1) : 0}%</td><td class="num">${x.neg || '<span class="dim">0</span>'}</td>${balTd(x.negAmt)}${balTd(x.net)}</tr>`).join('')}
          </tbody></table></div>
        </section>
      </div>
      <section class="card">
        <div class="card-head"><div><h3>📋 All closed tags (${fmt(R.length)})</h3><span class="dim small">Date and time in separate columns · negative balance in red · click a heading to sort</span></div></div>
        <div class="table-wrap tall"><table class="tbl compact cc-tbl cc-list"><thead><tr>${th('r', 'date', 'Closure date', st.sortR)}<th>Time</th>${th('r', 'agent', 'Agent', st.sortR)}<th>Tag ID</th>${th('r', 'chassis', 'Chassis', st.sortR)}${th('r', 'cls', 'Class', st.sortR)}${th('r', 'issue', 'Issue date', st.sortR)}<th>Time</th>${th('r', 'bal', 'Balance', st.sortR, 'num')}${th('r', 'last', 'Last txn', st.sortR)}<th>Time</th>${th('r', 'age', 'Age (d)', st.sortR, 'num')}<th>Customer ID</th></tr></thead><tbody>
          ${R.slice(0, st.show).map((r) => `<tr><td><b>${esc(dLbl(r.date).replace(/^\w+, /, ''))}</b></td><td class="dim">${esc(r.time)}</td><td>${esc(r.agent)}</td><td class="mono small">${esc(r.tag)}</td><td class="mono">${esc(r.chassis)}</td><td>${clsChip(r.cls)}</td><td>${esc(dLbl(r.issue).replace(/^\w+, /, ''))}</td><td class="dim">${esc(r.itime)}</td>${balTd(r.bal)}<td>${esc(r.last ? dLbl(r.last).replace(/^\w+, /, '') : '—')}</td><td class="dim">${esc(r.ltime)}</td><td class="num">${r.age == null ? '—' : r.age}</td><td class="mono small">${esc(r.cust)}</td></tr>`).join('')}
        </tbody></table></div>
        ${R.length > st.show ? `<div style="text-align:center;margin-top:8px"><button type="button" class="btn small" data-cc="more">Show more (${fmt(R.length - st.show)} left)</button></div>` : ''}
        ${list[0] && list[0].remark ? `<p class="dim small" style="margin-top:8px">Bank remark: “${esc(list[0].remark)}”</p>` : ''}
      </section>`;
    wire(root, R);
  }
  function wire(root, R) {
    root.querySelectorAll('[data-cc-sort]').forEach((el) => el.addEventListener('click', () => {
      const [g, k] = el.dataset.ccSort.split(':'), s = g === 'a' ? st.sortA : st.sortR;
      if (s.k === k) s.d *= -1; else { s.k = k; s.d = ['agent', 'chassis', 'cls'].includes(k) ? 1 : -1; }
      paint(root);
    }));
    root.querySelectorAll('[data-cc-agent]').forEach((el) => el.addEventListener('click', () => { st.agent = st.agent === el.dataset.ccAgent ? '' : el.dataset.ccAgent; paint(root); }));
    root.querySelectorAll('[data-cc-cls]').forEach((el) => el.addEventListener('click', () => { st.cls = st.cls === el.dataset.ccCls ? '' : el.dataset.ccCls; paint(root); }));
    ['from', 'to', 'agent', 'cls', 'bal'].forEach((k) => { const el = root.querySelector(`[data-cc="${k}"]`); if (el) el.addEventListener('change', () => { st[k] = el.value; st.show = 200; paint(root); }); });
    const q = root.querySelector('[data-cc="q"]');
    if (q) q.addEventListener('input', U.debounce(() => { st.q = q.value; st.show = 200; paint(root); const n = root.querySelector('[data-cc="q"]'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 350));
    const on = (k, fn) => { const el = root.querySelector(`[data-cc="${k}"]`); if (el) el.addEventListener('click', fn); };
    on('clear', () => { st.from = st.to = st.agent = st.cls = st.bal = st.q = ''; paint(root); });
    on('more', () => { st.show += 500; paint(root); });
    on('csv', () => U.downloadCsv(`chassis-tag-closure-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Closure Date', 'Closure Time', 'Agent ID', 'Agent Name', 'Tag ID', 'Chassis Number', 'Class', 'Issue Date', 'Issue Time', 'Balance', 'Last Txn Date', 'Last Txn Time', 'Age (days)', 'Customer ID', 'Remarks'],
      R.map((r) => [r.date, r.time, r.agentId, r.agent, r.tag, r.chassis, r.cls, r.issue, r.itime, r.bal, r.last, r.ltime, r.age == null ? '' : r.age, r.cust, r.remark])));
    on('run', async (ev) => {
      const b = ev.currentTarget; b.disabled = true; b.textContent = 'Importing…';
      try { const r = await FF.auth.api('/api/chassis/run', 'POST', {}); const imp = (r.result && r.result.imported) || []; U.toast(imp.length ? `Imported ${imp.length} day(s)` : 'Already up to date'); await load(); paint(root); }
      catch (e) { U.toast(String((e && e.message) || e)); b.disabled = false; b.textContent = '↻ Import now'; }
    });
  }
  async function load() { for (let i = 0; i < 24; i++) { st.data = await FF.auth.api(`/api/chassis?t=${Date.now()}`); if (!st.data.loading) break; await new Promise((r) => setTimeout(r, 5000)); } return st.data; }
  async function render(root) {
    if (!document.getElementById('cc-style')) {
      const s = document.createElement('style'); s.id = 'cc-style';
      s.textContent = `.cc-filters{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:4px 0 12px}.cc-filters label{display:flex;gap:6px;align-items:center;font-size:12px;color:var(--muted,#64748b)}.cc-filters .input{min-width:130px}.cc-filters input[type=search]{min-width:230px;flex:1}
.cc-tbl th,.cc-tbl td{vertical-align:middle;white-space:nowrap}.cc-tbl td.num,.cc-tbl th.num{text-align:right;font-variant-numeric:tabular-nums}.cc-sort{cursor:pointer;user-select:none}.cc-sort.on{color:#1d4ed8}
.cc-neg{color:#dc2626!important}.cc-pos{color:#047857}.cc-chip{display:inline-block;color:#fff;font-size:11px;font-weight:700;padding:1px 7px;border-radius:999px;margin-right:2px}
.cc-badge{display:inline-block;font-size:10px;font-weight:700;padding:1px 6px;border-radius:6px;margin-left:4px;vertical-align:middle}.cc-badge.b1{background:#dbeafe;color:#1e3a8a}.cc-badge.b2{background:#fee2e2;color:#991b1b}
.cc-barc{min-width:120px}.cc-barc small{font-size:11px;color:var(--muted,#64748b)}.cc-bar{height:7px;background:#e2e8f0;border-radius:4px;overflow:hidden;margin-bottom:2px}.cc-bar i{display:block;height:100%;background:#2563eb;border-radius:4px}.cc-bar.neg i{background:#dc2626;margin-left:auto}.cc-negc{min-width:120px}
.cc-click{cursor:pointer}.cc-click:hover td{background:rgba(37,99,235,.06)}.cc-two{display:grid;grid-template-columns:1fr 1fr;gap:14px}@media(max-width:900px){.cc-two{grid-template-columns:1fr}}.cc-list td.mono{font-family:ui-monospace,Menlo,monospace}`;
      document.head.appendChild(s);
    }
    root.innerHTML = U.spinner('Chassis closure data is loading…');
    try { await load(); } catch (err) { root.innerHTML = U.errorBox(err); return; }
    if (!st.data.rows || !st.data.rows.length) { root.innerHTML = `<section class="card"><h3>🚚 Chassis Tag Closure Report</h3><p>No data imported yet. The server reads the IDFC mails every day after 12:00 IST.${st.data.admin ? ' <button type="button" class="btn small" data-cc="run">↻ Import now</button>' : ''}</p></section>`; wire(root, []); return; }
    paint(root);
  }
  FF.chassisClosure = { load, _state: st };
  FF.pages.chassisClosure = { title: 'Chassis Tag Closure Report', render };
})(window.FF);
