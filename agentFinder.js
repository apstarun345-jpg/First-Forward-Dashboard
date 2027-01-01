/* 🔎 Agent Finder (v3.125.1094) — find agents by PIN, area, city / district, state, TL, name, mobile or ID.
   A 6-digit PIN also brings the agents around it, nearest first (radius chooser). Data: /api/agent-finder
   (Agents Address + PIN map on the server, the last 30 days' sales and the last sale day from the issuance rows). */
window.FF = window.FF || {}; FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, fmt = (n) => U.fmt(Math.round(Number(n) || 0));
  const v = { q: '', ch: 'all', km: 25, data: null, busy: false, err: '', seq: 0, sort: '' };
  const day = (k) => { const t = Date.parse(`${k}T00:00:00Z`); return k && Number.isFinite(t) ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : ''; };
  const ago = (k) => { const t = Date.parse(`${k}T00:00:00Z`); return Number.isFinite(t) ? Math.max(0, Math.round((Date.now() - t) / 864e5)) : null; };
  const ICON = { search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16M21 21l-4.3-4.3', pin: 'M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5', call: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z', down: 'M12 3v12M7 10l5 5 5-5M4 21h16' };
  const svg = (n, z) => `<svg aria-hidden="true" width="${z || 16}" height="${z || 16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${ICON[n]}"/></svg>`;

  async function load() {
    const my = ++v.seq; v.busy = true; v.err = ''; paint();
    try {
      const d = await FF.auth.api(`/api/agent-finder?q=${encodeURIComponent(v.q)}&ch=${v.ch}&km=${v.km}&limit=1500`);
      if (my !== v.seq) return; v.data = d;
    } catch (e) { if (my !== v.seq) return; v.err = (e && e.message) || 'Could not load'; }
    v.busy = false; paint();
  }
  function rowsOf() {
    const L = ((v.data && v.data.rows) || []).slice();
    if (v.sort === 'mtd') L.sort((a, b) => (b.mtd || 0) - (a.mtd || 0));
    else if (v.sort === 'name') L.sort((a, b) => a.name.localeCompare(b.name));
    else if (v.sort === 'quiet') L.sort((a, b) => (ago(a.lastSale) == null ? 1e9 : -ago(a.lastSale)) - (ago(b.lastSale) == null ? 1e9 : -ago(b.lastSale)));
    return L;
  }
  function body() {
    if (v.err && !v.data) return `<div class="empty-state">${esc(v.err)}</div>`;
    if (!v.data) return U.spinner('Reading the agents…');
    const d = v.data, L = rowsOf(), c = d.centre;
    const chip = (attr, val, label, n, on) => `<button type="button" class="chip ${on ? 'on' : ''}" ${attr}="${esc(val)}">${esc(label)}${n != null ? ` <span class="count">${fmt(n)}</span>` : ''}</button>`;
    const facets = [['State', d.states], ['District / city', d.districts], ['TL', d.tls]].filter(([, a]) => a && a.length > 1);
    const status = (r) => { const a = ago(r.lastSale); if (a == null) return '<span class="af-st af-none">No sale seen</span>'; if (a <= 2) return `<span class="af-st af-ok">Sold ${a === 0 ? 'today' : a === 1 ? 'yesterday' : '2 days ago'}</span>`; if (a <= 7) return `<span class="af-st af-warn">Last sale ${day(r.lastSale)}</span>`; return `<span class="af-st af-bad">Quiet since ${day(r.lastSale)}</span>`; };
    const tr = (r) => `<tr>
      <td><span class="af-ch af-ch-${r.channel}">${r.channel === 'gv' ? 'GV' : 'FF'}</span></td>
      <th scope="row"><a href="#/masterSearch?q=${encodeURIComponent(r.name)}${r.id ? `&id=${encodeURIComponent(r.id)}` : ''}&ch=${r.channel}">${esc(r.name)}</a><small>${r.id ? `ID ${esc(r.id)}` : ''}${r.tl ? `${r.id ? ' · ' : ''}TL ${esc(r.tl)}` : ''}</small></th>
      <td>${r.mobile ? `<a class="af-call" href="tel:${esc(String(r.mobile).replace(/\D/g, '').slice(-10))}">${svg('call', 13)} ${esc(r.mobile)}</a>` : '<span class="dim">—</span>'}</td>
      <td>${r.pincode ? `<b>${esc(r.pincode)}</b>` : '<span class="dim">no PIN</span>'}<small>${esc([r.district, r.state].filter(Boolean).join(', '))}</small></td>
      <td class="af-addr">${esc(r.address || '')}</td>
      ${c ? `<td class="num">${r.km == null ? '—' : `${fmt(r.km)} km`}</td>` : ''}
      <td class="num">${r.mtd == null ? '<span class="dim">—</span>' : fmt(r.mtd)}</td>
      <td>${status(r)}</td></tr>`;
    return `<div class="af-sum">
        <div class="af-kpi"><span>Agents found</span><b>${fmt(d.total)}</b><small>FF ${fmt(d.ff)} · GV ${fmt(d.gv)}</small></div>
        ${c ? `<div class="af-kpi af-kpi-pin"><span>Around PIN ${esc(c.pin)}</span><b>${esc(c.district || '—')}</b><small>${esc(c.state || '')} · within ${fmt(d.radius)} km</small></div>` : ''}
        <div class="af-kpi"><span>Sold in 30 days</span><b>${fmt(L.filter((r) => r.mtd > 0).length)}</b><small>${fmt(L.reduce((n, r) => n + (r.mtd || 0), 0))} tags</small></div>
        <div class="af-kpi"><span>Quiet 7+ days</span><b>${fmt(L.filter((r) => { const a = ago(r.lastSale); return a == null || a > 7; }).length)}</b><small>no sale in a week</small></div>
      </div>
      ${facets.map(([t, a]) => `<div class="af-facet"><span class="af-facet-t">${t}</span>${a.slice(0, 14).map(([k, n]) => chip('data-af-add', k, k, n, false)).join('')}</div>`).join('')}
      <div class="af-tools"><span class="dim small">Sort:</span>${[['', c ? 'Nearest' : 'Most sold'], ['mtd', 'Most sold'], ['quiet', 'Quiet longest'], ['name', 'Name']].filter((x, i, A) => A.findIndex((y) => y[1] === x[1]) === i).map(([k, l]) => chip('data-af-sort', k, l, null, v.sort === k)).join('')}
        <span class="af-sp"></span><button type="button" class="btn small" data-af-csv>${svg('down', 14)} CSV</button></div>
      ${L.length ? `<div class="af-tbl-wrap"><table class="af-tbl"><thead><tr><th></th><th>Agent</th><th>Mobile</th><th>PIN · place</th><th>Address</th>${c ? '<th class="num">Distance</th>' : ''}<th class="num">Last 30 days</th><th>Last sale</th></tr></thead><tbody>${L.map(tr).join('')}</tbody></table></div>`
        : `<div class="empty-state">No agent for “${esc(v.q)}”. Try a shorter PIN (first 3 digits), a district or a state.</div>`}
      <p class="dim small">From Agents Address: ${fmt(d.withPin)} of ${fmt(d.all)} agents have a PIN saved. Agents without an address are found by name, ID or mobile only.</p>`;
  }
  let root = null;
  function paint() {
    if (!root || !root.isConnected) return;
    const out = root.querySelector('[data-af-out]'); if (out) out.innerHTML = body();
    root.querySelectorAll('[data-af-ch]').forEach((b) => b.classList.toggle('on', b.dataset.afCh === v.ch));
    const bz = root.querySelector('[data-af-busy]'); if (bz) bz.hidden = !v.busy;
    const kmSel = root.querySelector('[data-af-km]'); if (kmSel) kmSel.closest('.af-km').hidden = !/\b\d{6}\b/.test(v.q);
  }
  function render(el, p) {
    root = el; p = p || {};
    if (p.q != null) v.q = String(p.q);
    el.innerHTML = `<div class="af">
      <header class="af-head"><div><h1>Agent Finder</h1><p>Type a PIN, area, city, district, state, TL, name, mobile or ID. A full PIN also shows the agents around it, nearest first.</p></div></header>
      <section class="card af-card"><form class="af-form" data-af-form>
        <label class="af-box">${svg('search', 18)}<input class="input" data-af-q type="search" placeholder="e.g. 302012, Jaipur, Rajasthan, Sikar, TL Ravi" value="${esc(v.q)}" autocomplete="off" aria-label="Find agents"></label>
        <div class="af-chips">${[['all', 'FF + GV'], ['ff', 'FF'], ['gv', 'GV']].map(([k, l]) => `<button type="button" class="chip ${v.ch === k ? 'on' : ''}" data-af-ch="${k}">${l}</button>`).join('')}</div>
        <label class="af-km" hidden>${svg('pin', 14)} Around the PIN <select class="input" data-af-km>${[5, 10, 25, 50, 100].map((k) => `<option value="${k}"${v.km === k ? ' selected' : ''}>${k} km</option>`).join('')}</select></label>
        <button type="submit" class="btn primary">Find</button><span class="af-busy" data-af-busy hidden>${U.spinner ? '' : ''}Searching…</span>
      </form><p class="dim small af-tip">Several at once: separate with commas, e.g. “Sikar, Churu, 331001”.</p></section>
      <section class="af-out" data-af-out></section></div>`;
    const f = el.querySelector('[data-af-form]');
    let t = null;
    f.addEventListener('submit', (e) => { e.preventDefault(); v.q = el.querySelector('[data-af-q]').value.trim(); load(); });
    el.querySelector('[data-af-q]').addEventListener('input', (e) => { v.q = e.target.value; clearTimeout(t); t = setTimeout(load, 450); paint(); });
    el.querySelector('[data-af-km]').addEventListener('change', (e) => { v.km = Number(e.target.value) || 25; load(); });
    el.addEventListener('click', (e) => {
      const x = e.target.closest && e.target.closest('[data-af-ch],[data-af-add],[data-af-sort],[data-af-csv]'); if (!x) return;
      if (x.dataset.afCh) { v.ch = x.dataset.afCh; load(); }
      else if (x.dataset.afAdd != null) { v.q = x.dataset.afAdd; el.querySelector('[data-af-q]').value = v.q; load(); }
      else if (x.dataset.afSort != null) { v.sort = x.dataset.afSort; paint(); }
      else if ('afCsv' in x.dataset) {
        const L = rowsOf(), head = ['Channel', 'Agent', 'ID', 'TL', 'Mobile', 'PIN', 'District', 'State', 'Address', 'Distance km', 'Last 30 days', 'Last sale'];
        const q = (s) => `"${String(s == null ? '' : s).replace(/"/g, '""')}"`;
        const csv = [head.map(q).join(','), ...L.map((r) => [r.channel === 'gv' ? 'GV' : 'FF', r.name, r.id, r.tl, r.mobile, r.pincode, r.district, r.state, r.address, r.km == null ? '' : r.km, r.mtd == null ? '' : r.mtd, r.lastSale].map(q).join(','))].join('\n');
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = U.niceFileName ? U.niceFileName(`Agent Finder ${v.q || 'all'}.csv`) : 'Agent Finder.csv'; document.body.appendChild(a); a.click(); a.remove();
      }
    });
    paint(); load();
  }
  FF.pages.agentFinder = { title: 'Agent Finder', render };
})(window.FF);
