/* 🚚 Home → "Send tags today": who needs tags now (High first), how many of each class, and the stock in hand.
   The list is the saved priority list of Tag Request; the class numbers come from the same agent snapshot. Loaded after Home is on screen. */
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, fmt = (n) => U.fmt(Number(n) || 0), SHOW = 6;
  const lab = (c) => (c === 'VC4' ? 'VC4/VC20' : c);
  let data = null, all = false, tab = 'main';   // tab: main = direct agents and TLs · under = agents under a TL
  const cur = () => (tab === 'under' ? data.under || [] : data.rows);
  const link = (r) => { const q = Object.entries(r.cls).filter(([, v]) => v.send > 0).map(([c, v]) => `${c}:${v.send}`).join(','); return `#/tagRequest?agent=${encodeURIComponent(r.name)}&id=${encodeURIComponent(r.id)}&ch=${r.ch}${r.kind === 'tl' ? '&kind=tl' : ''}&q=${encodeURIComponent(q)}`; };
  function excel() {
    const cs = data.classes;
    const sheet = (name, rows) => ({ name, header: ['Name', 'ID', 'Agent / TL', 'TL', 'Channel', 'Priority', 'Days left', 'This month', ...cs.map((c) => `Send ${lab(c)}`), 'Send total', ...cs.map((c) => `Stock ${lab(c)}`), 'Stock total'],
      rows: rows.map((r) => [r.name, r.id, r.kind === 'tl' ? 'TL' : r.tl ? 'Agent under TL' : 'Direct agent', r.tl || '', r.ch.toUpperCase(), r.priority, r.cover == null ? '' : Number(Number(r.cover).toFixed(1)), r.mtd, ...cs.map((c) => (r.cls[c] ? r.cls[c].send : 0)), r.send, ...cs.map((c) => (r.cls[c] ? r.cls[c].stock : 0)), r.stock]) });
    FF.xlsx.download(`send-tags-${U.stamp()}.xlsx`, [sheet('Direct agents and TLs', data.rows), ...((data.under || []).length ? [sheet('Agents under TLs', data.under)] : [])]);
  }
  function html() {
    const rows = cur(), high = rows.filter((r) => r.priority === 'High').length, shown = all ? rows.slice(0, 60) : rows.slice(0, SHOW);
    const row = (r) => `<div class="hsd-row"><i class="${r.priority === 'High' ? 'h' : 'm'}" title="${esc(r.priority)} priority"></i>
      <a class="nm" href="#/masterSearch?q=${encodeURIComponent(r.name)}"><b>${esc(r.name)}</b><small>${r.kind === 'tl' ? 'TL' : r.tl ? `TL ${esc(r.tl)}` : 'Direct'} · ${r.ch.toUpperCase()}${r.ids ? ` · ${r.ids.length} IDs` : ''}</small></a>
      <span class="cl">${Object.entries(r.cls).filter(([, v]) => v.send > 0).map(([c, v]) => `<span class="cg-tag cg-${c.toLowerCase()}" title="${esc(`${lab(c)}: send ${fmt(v.send)}, stock ${fmt(v.stock)}`)}">${lab(c)} <b>${fmt(v.send)}</b></span>`).join('') || '<small class="dim">class split not ready</small>'}</span>
      <span class="st">Stock <b>${fmt(r.stock)}</b><small>${r.tl ? `VC4 ${fmt(r.left)} · ${r.cover < 1 ? 'under 1 day' : `${fmt(Math.floor(r.cover))} days`}` : r.cover == null ? '' : r.cover < 1 ? 'finished' : `${fmt(Math.floor(r.cover))} day${r.cover < 2 ? '' : 's'} left`}</small></span>
      <span class="sn">${fmt(r.send || r.need)}</span>
      ${FF.auth.can('tagRequest') && r.send ? `<a class="btn small" href="${esc(link(r))}">Create request</a>` : '<span></span>'}</div>`;
    return `<section class="card hsd"><div class="card-head"><h3>🚚 Send tags today</h3><div class="card-right">${(data.under || []).length ? `<div class="seg hsd-tab"><button type="button" class="seg-btn${tab === 'main' ? ' on' : ''}" data-hsd-tab="main">Direct + TLs ${fmt(data.rows.length)}</button><button type="button" class="seg-btn${tab === 'under' ? ' on' : ''}" data-hsd-tab="under">Agents under TLs ${fmt(data.under.length)}</button></div>` : ''}<span class="hsd-n">${high && tab === 'main' ? `<b>${fmt(high)}</b> urgent` : ''}</span><button type="button" class="btn small" data-hsd-x>⬇ Excel</button></div></div>
      <div class="hsd-list${all ? ' hsd-all' : ''}">${shown.map(row).join('')}</div>
      <div class="hsd-ft"><small class="dim">${tab === 'under' ? 'VC4/VC20 for less than 7 days, biggest issuers first · ' : ''}Send = run-rate/day × ${fmt(data.days)} days, stock not subtracted ${tab === 'main' ? '· High and Medium priority' : ''}${data.at ? ` · list of ${esc(new Date(data.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))}` : ''}</small>${rows.length > SHOW ? `<button type="button" class="btn small" data-hsd-all>${all ? 'Show less' : `Show ${fmt(Math.min(60, rows.length) - SHOW)} more`}</button>` : ''}</div></section>`;
  }
  async function mount(el) {
    if (!el) return;
    if (!el.__hsd) { el.__hsd = true; el.addEventListener('click', (e) => { if (e.target.closest('[data-hsd-x]')) excel(); else if (e.target.closest('[data-hsd-tab]')) { tab = e.target.closest('[data-hsd-tab]').dataset.hsdTab; all = false; el.innerHTML = html(); } else if (e.target.closest('[data-hsd-all]')) { all = !all; el.innerHTML = html(); } }); }
    if (data) el.innerHTML = html();
    if (!FF.pages.tagRequest) await FF.lazy.inject('tagRequest');
    const d = await FF.pages.tagRequest.sendToday(); if (!el.isConnected) return;
    if (d && (d.rows.length || (d.under || []).length)) { data = d; el.innerHTML = html(); } else if (!data) el.innerHTML = '';
  }
  FF.sendToday = { mount };
})(window.FF);
