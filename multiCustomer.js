/* 👥 Multiple Customer ID (v3.125.77) — Cross Channel.
   EIR LEGACY_CUSTOMER_ID × month → tags count + issuing agent. Agent naam EIR me khaali ho to GV Master
   (tag ID / VRN) se agent ID · naam · channel. Header click = sort (asc / desc), channel filter, CSV.
   Total par click → us customer ke saare tag-level EIR rows (drawer + CSV). Source: /api/multi-customer. */
window.FF = window.FF || {};
FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc;
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const ymLabel = (ym) => { const [y, m] = String(ym).split('-'); return `${MN[Number(m) - 1] || m} ${String(y).slice(2)}`; };
  const PAGE = 300;
  const state = { root: null, data: null, err: '', busy: false, q: '', ch: '', min: 2, sort: { key: 'total', dir: 'desc' }, shown: PAGE, sel: new Set() };

  // ------------------------------------------------------------------ filter + sort
  function visible() {
    const d = state.data; if (!d) return [];
    const q = state.q.trim().toLowerCase();
    let rows = d.rows.filter((r) => r.total >= state.min
      && (!state.ch || (state.ch === 'none' ? !r.agentName : r.channel === state.ch))
      && (!q || [r.id, r.agentName, r.agentId, r.tlName].some((v) => String(v || '').toLowerCase().includes(q))));
    const { key, dir } = state.sort, sgn = dir === 'asc' ? 1 : -1;
    const val = (r) => (key.startsWith('m:') ? (r.months[key.slice(2)] || 0) : r[key]);
    rows = rows.slice().sort((a, b) => {
      const x = val(a), y = val(b);
      if (typeof x === 'number' || typeof y === 'number') return ((Number(x) || 0) - (Number(y) || 0)) * sgn;
      return String(x || '').localeCompare(String(y || ''), 'en', { numeric: true }) * sgn;
    });
    return rows;
  }

  // ------------------------------------------------------------------ CSV
  const csvCell = (v) => { const t = String(v == null ? '' : v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  function downloadCsv(name, header, rows) {
    // Lambi IDs (18 digit) Excel me kharab na hon → ="…" format.
    const fix = (v) => (/^\d{12,}$/.test(String(v || '')) ? `="${v}"` : v);
    const text = [header, ...rows].map((r) => r.map((v) => csvCell(fix(v))).join(',')).join('\r\n');
    const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = ((window.FF && FF.util && FF.util.niceFileName) ? FF.util.niceFileName(name) : name); document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  function summaryCsv(only) {
    const d = state.data, rows = only || visible(); if (!d) return;
    const header = ['Legacy Customer ID', ...d.months.map(ymLabel), 'Total tags', 'Agent name', 'Agent ID', 'TL name', 'Channel', 'Agent source', 'Agents count'];
    const body = rows.map((r) => [r.id, ...d.months.map((m) => r.months[m] || 0), r.total, r.agentName, r.agentId, r.tlName || '', r.channel, r.source, r.agents]);
    const tot = ['TOTAL', ...d.months.map((m) => U.sum(rows, (r) => r.months[m] || 0)), U.sum(rows, (r) => r.total), '', '', '', '', '', ''];
    downloadCsv(`multiple-customer-id-${U.stamp ? U.stamp() : Date.now()}.csv`, header, [...body, tot]);
  }
  const TAG_HEAD = ['Legacy Customer ID', 'Customer', 'Tag ID', 'VRN', 'Class', 'Issue date', 'Issue time', 'Month', 'Type', 'Status', 'Agent ID', 'Agent name', 'TL name', 'Channel', 'Agent source'];
  const dShort = (t) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t.iso || ''); return m ? `${m[3]} ${MN[Number(m[2]) - 1]} ${m[1]}` : (t.date || ''); };
  const tagRow = (t) => [t.customerId, t.customer, t.tagId, t.vrn, t.cls, dShort(t), U.clock12(t.time), t.ym ? ymLabel(t.ym) : '', t.type, t.status, t.agentId, t.agentName, t.tlName || '', t.channel, t.agentSource || ''];
  async function fetchTags(ids) { const out = await FF.auth.api('/api/multi-customer/tags', 'POST', { ids }); return (out && out.rows) || []; }
  async function tagCsvAll(btn, opts) {
    const o = opts || {};
    const src = o.rows || visible();
    const rows = (o.ym ? src.filter((r) => r.months[o.ym]) : src).slice(0, 1200);
    if (!rows.length) { U.toast('No customers', 'warn'); return; }
    const all = [];
    const label = btn.textContent;
    try {
      btn.disabled = true;
      for (let i = 0; i < rows.length; i += 40) {
        btn.textContent = `⏳ ${Math.min(i + 40, rows.length)} / ${rows.length}`;
        const part = await fetchTags(rows.slice(i, i + 40).map((r) => r.id));
        all.push(...part);
      }
      const keep = o.ym ? all.filter((t) => t.ym === o.ym) : all;
      downloadCsv(`multiple-customer-eir-tags${o.ym ? '-' + o.ym : ''}${o.tag ? '-' + o.tag : ''}-${U.stamp ? U.stamp() : Date.now()}.csv`, TAG_HEAD, keep.map(tagRow));
      U.toast(`${U.fmt(keep.length)} tags download hue`, 'ok');
      if (src.length > rows.length) U.toast(`Tags of the first ${rows.length} customers were downloaded — apply a filter to get the rest`, 'warn');
    } catch (err) { U.toast(String((err && err.message) || err), 'err'); }
    finally { btn.disabled = false; btn.textContent = label; }
  }

  // ------------------------------------------------------------------ drawer: one customer's tags
  async function openCustomer(id) {
    const r = state.data && state.data.rows.find((x) => x.id === id);
    const title = `Customer ${id}`;
    const open = (body) => { if (FF.app && FF.app.openDrawer) FF.app.openDrawer({ kicker: '👥 Multiple Customer ID', title, sub: r ? `${U.fmt(r.total)} tags · ${esc(r.agentName || 'agent naam nahi')} · ${esc(r.channel)}` : '', body }); };
    open(U.spinner ? U.spinner('Tags are loading from EIR…') : 'Loading…');
    try {
      const tags = await fetchTags([id]);
      const body = `<div class="mc-drawer-bar"><button class="btn small primary" data-mc-tagcsv="${esc(id)}">⬇ CSV</button><span class="dim small">${U.fmt(tags.length)} tags</span></div>
        <div class="table-wrap mc-dwrap"><table class="tbl compact mc-tbl mc-dtbl"><thead><tr>${['Tag ID', 'VRN', 'Class', 'Issue date', 'Issue time', 'Type', 'Status', 'Agent name', 'Agent ID', 'TL name', 'Channel'].map((h) => `<th>${h}</th>`).join('')}</tr></thead>
        <tbody>${tags.map((t) => `<tr><td class="mono">${esc(t.tagId)}</td><td class="mono">${esc(t.vrn)}</td><td><span class="cg-tag cg-${esc(String(t.cls).toLowerCase().replace(/[^a-z0-9]/g, ''))}">${esc(t.cls || '—')}</span></td><td>${esc(dShort(t))}</td><td class="nowrap">${esc(U.clock12(t.time) || '—')}</td><td>${esc(t.type)}</td><td>${esc(t.status)}</td><td>${t.agentName ? esc(t.agentName) : '<span class="dim">—</span>'}${t.agentSource === 'GV Master' ? ' <small class="mc-src" title="EIR me naam khaali tha — GV Master se mila">GV Master</small>' : ''}</td><td class="mono">${esc(t.agentId || '—')}</td><td>${t.tlName ? esc(t.tlName) : '<span class="dim">—</span>'}</td><td>${chBadge(t.channel)}</td></tr>`).join('')}</tbody></table></div>`;
      open(body);
      state.lastTags = { id, tags };
    } catch (err) {
      const m = String((err && err.message) || err);
      const msg = /abort|timeout|timed out/i.test(m) ? 'The EIR sheet is slow right now (Google delayed)' : m;
      open(`<p class="dim">❌ ${esc(msg)}</p><p><button class="btn small primary" data-mc-open="${esc(id)}">↻ Try Retry</button></p>`);
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-mc-tagcsv]');
    if (!b || !state.lastTags || state.lastTags.id !== b.dataset.mcTagcsv) return;
    downloadCsv(`customer-${b.dataset.mcTagcsv}-tags.csv`, TAG_HEAD, state.lastTags.tags.map(tagRow));
  });

  // ------------------------------------------------------------------ render
  const chBadge = (c) => {
    const k = c === 'GV' ? 'gv' : c === 'FF' ? 'ff' : c === 'FF + GV' ? 'both' : 'none';
    return `<span class="mc-ch mc-ch-${k}">${esc(c || '—')}</span>`;
  };
  function headCell(key, label, num) {
    const on = state.sort.key === key;
    const arrow = on ? (state.sort.dir === 'asc' ? '▲' : '▼') : '⇅';
    return `<th class="${num ? 'num ' : ''}mc-sort${on ? ' on' : ''}" data-mc-sort="${esc(key)}" title="Click = sort">${label} <i>${arrow}</i></th>`;
  }
  function paint() {
    const mount = state.root && state.root.querySelector('[data-mc-body]'); if (!mount) return;
    const d = state.data;
    if (!d) {
      mount.innerHTML = `<div class="card"><div class="card-body dim">${state.err ? `❌ ${esc(state.err)}` : `⏳ Joining customers from EIR + looking up agents from GV Master… (first time 1-3 min)${state.progress ? ` · <b>${esc(state.progress)}</b>` : ''}`}</div></div>`;
      return;
    }
    const rows = visible(), s = d.summary || {};
    const months = d.months;
    const tile = (cls, v, l) => `<div class="mc-tile ${cls}"><b>${v}</b><small>${l}</small></div>`;
    const totals = months.map((m) => U.sum(rows, (r) => r.months[m] || 0));
    mount.innerHTML = `
      <div class="mc-tiles">
        ${tile('t1', U.fmt(s.customers), 'Customers (2+ tags)')}
        ${tile('t2', U.fmt(s.tags), 'Total tags (EIR)')}
        ${tile('t3', U.fmt(s.gvResolved), 'Agent found from GV Master')}
        ${tile('t4', U.fmt(s.blankLeft), 'Agent naam not found')}
      </div>
      <div class="card"><div class="card-body">
        <div class="mcu-bar">
          <input class="input" data-mc-q placeholder="Customer ID / agent name / ID" value="${esc(state.q)}">
          <select class="input" data-mc-ch>
            ${[['', 'Sab channel'], ['FF', '🟦 FF'], ['GV', '🟩 GV'], ['FF + GV', '🔗 FF + GV'], ['none', '❔ No agent name']].map(([v, l]) => `<option value="${v}"${state.ch === v ? ' selected' : ''}>${l}</option>`).join('')}
          </select>
          <select class="input" data-mc-min>
            ${[2, 3, 5, 10, 20, 50].map((n) => `<option value="${n}"${state.min === n ? ' selected' : ''}>${n}+ tags</option>`).join('')}
          </select>
          <button class="btn primary" data-mc-csv>⬇ CSV (summary)</button>
          <button class="btn" data-mc-tagall>⬇ EIR tag-level CSV</button>
          <button class="btn" data-mc-refresh>🔄 Refresh</button>
          ${state.sel.size ? `<span class="mc-selbar"><b>${U.fmt(state.sel.size)} selected</b><button class="btn small primary" data-mc-seltags>⬇ Selected tags CSV</button><button class="btn small" data-mc-selsum>⬇ Selected summary CSV</button><button class="btn small" data-mc-selclear>✕ Clear</button></span>` : ''}
          <span class="dim small">${U.fmt(rows.length)} customers · ${U.fmt(U.sum(rows, (r) => r.total))} tags · ${esc(new Date(d.at).toLocaleTimeString('en-IN'))}</span>
        </div>
        ${d.gvError ? `<p class="small" style="color:#b45309">⚠️ GV Master lookup: ${esc(d.gvError)}</p>` : ''}
        <div class="table-wrap mc-wrap"><table class="tbl compact mc-tbl">
          <thead><tr><th class="mc-chk"><input type="checkbox" data-mc-all title="Sab (dikhne wale) select" ${rows.length && rows.slice(0, state.shown).every((r) => state.sel.has(r.id)) ? 'checked' : ''}></th><th>#</th>${headCell('id', 'Legacy Customer ID')}${months.map((m) => headCell(`m:${m}`, esc(ymLabel(m)), true)).join('')}${headCell('total', 'Total', true)}${headCell('agentName', 'Agent name')}${headCell('agentId', 'Agent ID')}${headCell('tlName', 'TL name')}${headCell('channel', 'Channel')}${headCell('source', 'Source')}</tr></thead>
          <tbody>${rows.slice(0, state.shown).map((r, i) => `<tr class="${state.sel.has(r.id) ? 'mc-on' : ''}"><td class="mc-chk"><input type="checkbox" data-mc-pick="${esc(r.id)}" ${state.sel.has(r.id) ? 'checked' : ''}></td><td class="dim">${i + 1}</td><td class="mono">${esc(r.id)}</td>${months.map((m) => `<td class="num">${r.months[m] ? U.fmt(r.months[m]) : '<span class="dim">·</span>'}</td>`).join('')}<td class="num"><button type="button" class="mc-total" data-mc-open="${esc(r.id)}" title="Tags dekho">${U.fmt(r.total)}</button></td><td>${r.agentName ? esc(r.agentName) : '<span class="dim">—</span>'}${r.agents > 1 ? ` <small class="mc-more" title="Is customer ke tags ${r.agents} agents ne issue kiye">+${r.agents - 1}</small>` : ''}</td><td class="mono">${esc(r.agentId || '—')}</td><td>${r.tlName ? esc(r.tlName) : '<span class="dim">—</span>'}</td><td>${chBadge(r.channel)}</td><td class="small dim">${esc(r.source)}</td></tr>`).join('')}</tbody>
          <tfoot><tr class="mcu-foot"><td></td><td></td><td>Total <small class="dim">click = CSV</small></td>${totals.map((t, i) => `<td class="num">${t ? `<button type="button" class="mc-ftot" data-mc-ym="${esc(months[i])}" title="${esc(ymLabel(months[i]))} all tags — CSV">${U.fmt(t)}</button>` : '0'}</td>`).join('')}<td class="num"><button type="button" class="mc-ftot all" data-mc-ym="" title="All tags — CSV">${U.fmt(U.sum(rows, (r) => r.total))}</button></td><td colspan="5"></td></tr></tfoot>
        </table></div>
        ${rows.length > state.shown ? `<div style="text-align:center;margin-top:10px"><button class="btn" data-mc-more>⬇ More ${U.fmt(Math.min(PAGE, rows.length - state.shown))} dikhao (${U.fmt(rows.length - state.shown)} remaining)</button></div>` : ''}
        <p class="dim small" style="margin-top:8px">Click Total = all EIR tags of that customer. Agent: the issuing agent of EIR (the one with the most tags); if the name is empty, from GV Master (Tag ID / VRN).</p>
      </div></div>`;
    if (FF.app && FF.app.enhanceTables) { /* custom sort chahiye — global enhancer nahi */ }
  }
  async function load(fresh) {
    if (state.busy) return; state.busy = true; state.err = '';
    try {
      for (let i = 0; i < 150; i++) {
        const out = await FF.auth.api(`/api/multi-customer${fresh && i === 0 ? '?fresh=1' : ''}`);
        if (out && !out.pending) { state.data = out; break; }
        state.progress = (out && out.progress) || '';
        paint();
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (!state.data) state.err = 'Being built now — press 🔄 Refresh in a while.';
    } catch (e) { state.err = (e && e.message) || 'Did not load'; }
    state.busy = false; paint();
  }
  /** 👤 v3.125.1115 — one customer's tags over the year (/api/customer-history) */
  async function histRun(root, q) {
    const box = root.querySelector('[data-mc-hist]'); q = String(q || '').trim(); if (!box) return;
    if (q.replace(/[^A-Za-z0-9]/g, '').length < 5) { box.innerHTML = '<p class="mc-hist-err">Type a customer ID, VRN or registered number (5 characters or more).</p>'; return; }
    box.innerHTML = `<p class="dim small">Looking for ${esc(q)}…</p>`;
    let o; try { o = await FF.auth.api(`/api/customer-history?q=${encodeURIComponent(q)}`); } catch (err) { box.innerHTML = '<p class="mc-hist-err">The history could not be read just now. Please try again.</p>'; return; }
    const L = o.rows || [];
    if (!L.length) { box.innerHTML = `<p class="dim small">No tags found for ${esc(q)}${o.mac ? '' : ' in the last ~95 days (the 12-month archive is on the Mac site)'}.</p>`; return; }
    const who = (L.find((r) => r.customer) || {}).customer || '', months = new Set(L.map((r) => String(r.date).slice(0, 7))).size, vrns = new Set(L.map((r) => r.vrn).filter(Boolean)).size;
    box.innerHTML = `<div class="mc-hist-sum"><b>${esc(who || q)}</b><span>${U.fmt(L.length)} tag${L.length > 1 ? 's' : ''}</span><span>${U.fmt(vrns)} vehicle${vrns === 1 ? '' : 's'}</span><span>${U.fmt(months)} month${months === 1 ? '' : 's'}</span><button type="button" class="btn small" data-mc-hist-csv>Download CSV</button></div>
      <div class="table-wrap"><table class="tbl mc-hist-t"><thead><tr><th>Date</th><th>Tag ID</th><th>Vehicle</th><th>Class</th><th>Type</th><th>Agent</th><th>TL</th><th>Channel</th><th>From</th></tr></thead><tbody>${L.map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.tagId)}</td><td>${esc(r.vrn)}</td><td>${esc(r.cls)}</td><td>${esc(r.type)}</td><td>${esc(r.agentName)}</td><td>${esc(r.tlName)}</td><td>${esc(r.channel)}</td><td><span class="mc-hist-from ${r.from}">${r.from === 'archive' ? 'Archive' : 'Sheet'}</span></td></tr>`).join('')}</tbody></table></div>`;
    const b = box.querySelector('[data-mc-hist-csv]'); if (b) b.addEventListener('click', () => U.downloadCsv(`customer-${q}.csv`, ['Date', 'Customer ID', 'Customer', 'Tag ID', 'Vehicle', 'Class', 'Type', 'Status', 'Agent', 'TL', 'Channel', 'From'], L.map((r) => [r.date, r.customerId, r.customer, r.tagId, r.vrn, r.cls, r.type, r.status, r.agentName, r.tlName, r.channel, r.from])));
  }
  function render(root) {
    state.root = root; state.shown = PAGE;
    root.innerHTML = `<div class="page mc-page"><div class="page-head"><div><h1>👥 Multiple Customer ID</h1>
      <p class="sub">EIR <b>LEGACY_CUSTOMER_ID</b>s with <b>2+ tags</b> — month-wise count, issuing agent (EIR, or from GV Master by Tag ID / VRN), channel. Click a header = sort.</p></div></div>
      <section class="card mc-hist"><div class="mc-hist-h"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg><b>Customer history</b><span class="dim small">Every tag of one customer: the sheet's ~95 days and, on the Mac site, the 12-month archive.</span></div>
        <form class="mc-hist-f" data-mc-hist-f><input class="input" data-mc-hist-q placeholder="Customer ID, VRN or registered number" aria-label="Customer ID, VRN or registered number" autocomplete="off"><button type="submit" class="btn small primary">Show history</button></form>
        <div data-mc-hist aria-live="polite"></div></section>
      <div data-mc-body></div></div>`;
    paint();
    root.querySelector('[data-mc-hist-f]').addEventListener('submit', (e) => { e.preventDefault(); histRun(root, root.querySelector('[data-mc-hist-q]').value); });
    root.addEventListener('input', (e) => {
      if (!e.target.matches('[data-mc-q]')) return;
      state.q = e.target.value; state.shown = PAGE;
      clearTimeout(state.qt); state.qt = setTimeout(() => { const pos = e.target.selectionStart; paint(); const inp = root.querySelector('[data-mc-q]'); if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch { /* ignore */ } } }, 250);
    });
    root.addEventListener('change', (e) => {
      if (e.target.matches('[data-mc-pick]')) { const id = e.target.dataset.mcPick; if (e.target.checked) state.sel.add(id); else state.sel.delete(id); paint(); return; }
      if (e.target.matches('[data-mc-all]')) { visible().slice(0, state.shown).forEach((r) => { if (e.target.checked) state.sel.add(r.id); else state.sel.delete(r.id); }); paint(); return; }
      if (e.target.matches('[data-mc-ch]')) { state.ch = e.target.value; state.shown = PAGE; paint(); }
      if (e.target.matches('[data-mc-min]')) { state.min = Number(e.target.value) || 2; state.shown = PAGE; paint(); }
    });
    root.addEventListener('click', (e) => {
      const th = e.target.closest('[data-mc-sort]');
      if (th) { const k = th.dataset.mcSort; state.sort = state.sort.key === k ? { key: k, dir: state.sort.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: /^(id|agentName|agentId|channel|source)$/.test(k) ? 'asc' : 'desc' }; paint(); return; }
      const op = e.target.closest('[data-mc-open]'); if (op) { openCustomer(op.dataset.mcOpen); return; }
      const ft = e.target.closest('[data-mc-ym]'); if (ft) { tagCsvAll(ft, { ym: ft.dataset.mcYm || '' }); return; }
      const selRows = () => (state.data ? state.data.rows.filter((r) => state.sel.has(r.id)) : []);
      const st = e.target.closest('[data-mc-seltags]'); if (st) { tagCsvAll(st, { rows: selRows(), tag: 'selected' }); return; }
      if (e.target.closest('[data-mc-selsum]')) { summaryCsv(selRows()); return; }
      if (e.target.closest('[data-mc-selclear]')) { state.sel.clear(); paint(); return; }
      if (e.target.closest('[data-mc-more]')) { state.shown += PAGE; paint(); return; }
      if (e.target.closest('[data-mc-csv]')) { summaryCsv(); return; }
      const ta = e.target.closest('[data-mc-tagall]'); if (ta) { tagCsvAll(ta); return; }
      if (e.target.closest('[data-mc-refresh]')) { state.data = null; paint(); load(true); }
    });
    load(false);
  }
  FF.pages.multiCustomer = { title: 'Multiple Customer ID', render };
})(window.FF);
