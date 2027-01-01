/* 🆕 AI Business Analyst → "New agents" tab (v3.125.1092)
   New FF and GV agents and how far each has come: first request → dispatched → delivered → first tag.
   Data: /api/new-agent-journey (server: EIR + GV Master issuance, tag requests, courier sheets; the delivered day is noted by the site). */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc;
  const fmt = (n) => U.fmt(Math.round(Number(n) || 0));
  const day = (d) => { const t = Date.parse(`${d}T00:00:00Z`); return d && Number.isFinite(t) ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : ''; };
  const ui = { ch: 'all', grp: 'all', q: '' };
  let DATA = null, LOADING = null, ERR = '';
  function load(force) {
    if (LOADING) return LOADING;
    LOADING = FF.auth.api(`/api/new-agent-journey${force ? '?fresh=1' : ''}`).then((d) => { DATA = d; ERR = ''; }).catch((e) => { ERR = (e && e.message) || 'Could not load'; }).finally(() => { LOADING = null; });
    return LOADING;
  }
  const GRP = [['all', 'All'], ['bad', 'Needs a push'], ['warn', 'On the way'], ['ok', 'Selling'], ['gray', 'No request yet']];
  const toneCls = { bad: 'na-bad', warn: 'na-warn', ok: 'na-ok', gray: 'na-gray' };
  function rowsOf() {
    const q = U.clean(ui.q).toLowerCase();
    return ((DATA && DATA.list) || []).filter((r) => (ui.ch === 'all' || r.ch === ui.ch) && (ui.grp === 'all' || r.tone === ui.grp) && (!q || `${r.name} ${r.id} ${r.tl}`.toLowerCase().includes(q)));
  }
  function html() {
    if (ERR && !DATA) return `<div class="empty-state">${esc(ERR)} <button type="button" class="btn small" data-na-act="reload">Try again</button></div>`;
    if (!DATA) return `<div class="na-wrap">${U.spinner('Reading the new agents…')}</div>`;
    const all = DATA.list || [], inCh = all.filter((r) => ui.ch === 'all' || r.ch === ui.ch);
    const n = (t) => inCh.filter((r) => r.tone === t).length;
    const sp = inCh.filter((r) => r.toFirst != null), avg = sp.length ? sp.reduce((m, r) => m + r.toFirst, 0) / sp.length : null;
    const kpi = (label, val, sub, tone) => `<div class="na-kpi ${tone || ''}"><span>${label}</span><b>${val}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
    const L = rowsOf();
    const tr = (r) => `<tr>
      <td><span class="na-ch na-ch-${r.ch}">${r.ch === 'gv' ? 'GV' : 'FF'}</span></td>
      <th scope="row"><a href="#" data-tr-agentgo="${esc(r.name)}" data-id="${esc(r.id || '')}" data-ch="${esc(r.ch)}">${esc(r.name)}</a><small>${r.id ? `ID ${esc(r.id)}` : ''}${r.tl ? `${r.id ? ' · ' : ''}TL ${esc(r.tl)}` : ''}</small></th>
      <td><span class="na-stage ${toneCls[r.tone]}">${esc(r.stage)}</span></td>
      <td>${r.reqAt ? `#${esc(r.reqNo)} · ${day(r.reqAt)}<small>${fmt(r.reqTags)} tags${r.requests > 1 ? ` · ${r.requests} requests` : ''}</small>` : '<span class="dim">—</span>'}</td>
      <td>${r.sent ? `${day(r.sent)}<small>${esc(r.courier || '')}${r.awb ? ` · ${esc(r.awb)}` : ''}</small>` : '<span class="dim">—</span>'}</td>
      <td>${r.delivered ? day(r.delivered) : r.parcel === 'delivered' ? '<span title="It was already delivered when the site first read the courier sheet">Delivered</span><small>day not noted</small>' : '<span class="dim">—</span>'}</td>
      <td>${r.firstTag ? `${day(r.firstTag)}${r.toFirst != null ? `<small>${r.toFirst} day${r.toFirst === 1 ? '' : 's'} after delivery</small>` : ''}` : '<span class="dim">not yet</span>'}</td>
      <td class="num">${r.tags ? fmt(r.tags) : '<span class="dim">0</span>'}</td></tr>`;
    return `<div class="na-wrap">
      <div class="na-kpis">${kpi('New agents', fmt(inCh.length), `since ${day(DATA.start) || '—'}`)}${kpi('Selling', fmt(n('ok')), '', 'ok')}${kpi('Needs a push', fmt(n('bad')), 'delivered with no sale, stuck or coming back', 'bad')}${kpi('Parcel to first tag', avg == null ? '—' : `${avg.toFixed(1)} days`, sp.length ? `average of ${sp.length}` : 'the delivered day is noted from now on')}</div>
      <div class="na-bar">
        <div class="na-chips">${[['all', 'FF + GV'], ['ff', 'FF'], ['gv', 'GV']].map(([k, l]) => `<button type="button" class="chip ${ui.ch === k ? 'on' : ''}" data-na-ch="${k}">${l}</button>`).join('')}</div>
        <div class="na-chips">${GRP.map(([k, l]) => `<button type="button" class="chip ${ui.grp === k ? 'on' : ''}" data-na-grp="${k}">${l} <span class="count">${fmt(k === 'all' ? inCh.length : n(k))}</span></button>`).join('')}</div>
        <input class="input na-q" data-na-q placeholder="Agent, ID or TL" value="${esc(ui.q)}">
        <button type="button" class="btn small" data-na-act="reload">Refresh</button>
      </div>
      ${L.length ? `<div class="na-tbl-wrap"><table class="na-tbl"><thead><tr><th></th><th>Agent</th><th>Where it stands</th><th>First request</th><th>Dispatched</th><th>Delivered</th><th>First tag</th><th class="num">Tags</th></tr></thead><tbody>${L.map(tr).join('')}</tbody></table></div>` : '<div class="empty-state">No new agent for this filter.</div>'}
      <p class="dim small na-note">New = first-ever request in the last 60 days with no tag sold before it, or a first tag in the sheets after ${day(DATA.start) ? `the first two weeks of the data (from ${day(DATA.start)})` : 'the first two weeks of the data'}. Updated ${DATA.at ? new Date(DATA.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : ''}.</p>
    </div>`;
  }
  function mount(host) {
    const paint = () => { if (host.isConnected) host.innerHTML = html(); };
    paint();
    if (!DATA || Date.now() - (DATA.at || 0) > 20 * 60e3) load().then(paint);
    if (host.__naBound) return; host.__naBound = true;
    host.addEventListener('click', (e) => {
      const t = e.target; if (!t.closest) return;
      const c = t.closest('[data-na-ch]'); if (c) { ui.ch = c.dataset.naCh; paint(); return; }
      const g = t.closest('[data-na-grp]'); if (g) { ui.grp = g.dataset.naGrp; paint(); return; }
      const a = t.closest('[data-na-act="reload"]'); if (a) { DATA = DATA && { ...DATA }; load(true).then(paint); host.querySelector('.na-tbl-wrap') && (host.querySelector('.na-tbl-wrap').style.opacity = '.5'); return; }
      const ag = t.closest('[data-tr-agentgo]'); if (ag) { e.preventDefault(); const name = ag.dataset.trAgentgo, id = ag.dataset.id || '', ch = ag.dataset.ch || ''; try { if (FF.masterSearch && FF.masterSearch.openSearchPage) FF.masterSearch.openSearchPage(name, { name, id, kind: ch ? `${ch}-agent` : '' }); else location.hash = `#/masterSearch?q=${encodeURIComponent(name)}`; } catch { /* ignore */ } }
    });
    host.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('[data-na-q]')) { ui.q = e.target.value; const pos = e.target.selectionStart; paint(); const i = host.querySelector('[data-na-q]'); if (i) { i.focus(); try { i.setSelectionRange(pos, pos); } catch { /* ignore */ } } } });
    host.__naPaint = paint;
  }
  FF.aiNewAgents = { mount, load };
})(window.FF);
