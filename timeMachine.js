/* 🕰️ Time Machine (v3.125.1011) — what the Mac copy keeps by itself: the stock of every day, what changed between two days, the way of
   one tag, the morning report, backups and the watch on the live site. Data: /api/keeper (mac-keeper.js). On the live site the page only
   says where to find it. */
window.FF = window.FF || {}; FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, fmt = (n) => U.fmt(Number(n) || 0);
  const api = (p, m, b) => FF.auth.api(`/api/keeper${p}`, m || 'GET', b);
  const TABS = [['stock', '📦', 'Stock of a day'], ['compare', '🔀', 'What changed'], ['trail', '🔎', 'Follow a tag'], ['report', '📄', 'Morning report'], ['bank', '🏦', 'Bank file'], ['backup', '🛟', 'Backup'], ['live', '📡', 'Live site']];
  const KIND = { new: ['New stock', '#2563eb'], moved: ['Moved', '#0f766e'], issued: ['Issued', '#16a34a'], gone: ['Left, not issued', '#dc2626'] };
  const CH = { ff: 'First Forward', gv: 'GV Partner', office: 'Office' };
  const v = { tab: 'stock', st: null, root: null, day: '', a: '', b: '', q: '', group: 'tl', ch: 'all', show: '', cmp: null, dayData: null, trail: null, seq: 0, limit: 100 };
  const nice = (d) => (d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
  const time = (t) => (t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }) : '—');
  const mb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
  const cn = (c) => (c === 'VC4' ? 'VC4/VC20' : c);
  const box = (label, value, sub, color, act) => `<${act ? `button type="button" data-tm-show="${act}"` : 'div'} class="tm-box${act && v.show === act ? ' on' : ''}" style="--c:${color}"><small>${esc(label)}</small><b>${value}</b><span>${sub || ''}</span></${act ? 'button' : 'div'}>`;
  const days = () => (v.st.days || []).map((x) => x.d);
  const pick = (name, val) => `<select class="input" data-tm="${name}">${days().slice().reverse().map((d) => `<option value="${d}"${d === val ? ' selected' : ''}>${esc(nice(d))}</option>`).join('')}</select>`;
  const tools = (more) => `<div class="tm-tools">${more}<div class="tm-seg">${[['tl', 'TL teams'], ['agent', 'All IDs']].map(([k, l]) => `<button type="button" data-tm-group="${k}" class="${v.group === k ? 'on' : ''}">${l}</button>`).join('')}</div><div class="tm-seg">${[['all', 'GV + FF'], ['gv', 'GV'], ['ff', 'FF']].map(([k, l]) => `<button type="button" data-tm-ch="${k}" class="${v.ch === k ? 'on' : ''}">${l}</button>`).join('')}</div><input class="input" type="search" data-tm="q" value="${esc(v.q)}" placeholder="Name, ID or TL"></div>`;
  const matches = (r) => (v.ch === 'all' || r.ch === v.ch) && (!v.q || `${r.name} ${r.id} ${r.tl}`.toLowerCase().includes(v.q.toLowerCase()));
  /** TL teams as one row each; direct agents and the office stay on their own */
  function grouped(rows, sums) {
    if (v.group !== 'tl') return rows.filter(matches).map((r) => ({ ...r, keys: [r.k] }));
    const m = new Map();
    for (const r of rows) {
      const k = r.tl ? `${r.ch}|tl|${r.tl.toUpperCase()}` : r.k; let g = m.get(k);
      if (!g) { g = { ...r, name: r.tl || r.name, id: r.tl ? '' : r.id, team: r.tl ? 0 : null, cls: { ...(r.cls || {}) }, keys: [r.k], find: `${r.name} ${r.id} ${r.tl}` }; if (r.tl) g.team = 1; m.set(k, g); continue; }
      g.keys.push(r.k); g.team++; g.find += ` ${r.name} ${r.id}`; for (const f of sums) g[f] = (g[f] || 0) + (r[f] || 0); for (const [c, n] of Object.entries(r.cls || {})) g.cls[c] = (g.cls[c] || 0) + n;
    }
    return [...m.values()].filter((g) => (v.ch === 'all' || g.ch === v.ch) && (!v.q || g.find.toLowerCase().includes(v.q.toLowerCase())));
  }
  const who = (r) => `<td><b>${esc(r.name || r.id)}</b><small class="dim">${r.ch === 'office' ? '' : `${CH[r.ch]}${r.team ? ` · ${r.team} ID${r.team > 1 ? 's' : ''}` : `${r.id ? ` · ${esc(r.id)}` : ''}${r.tl ? ` · TL ${esc(r.tl)}` : ' · direct'}`}`}</small></td>`;
  const more = (n) => (n > v.limit ? `<button type="button" class="btn small" data-tm-more>Show more (${fmt(n - v.limit)})</button>` : '');
  const wait = (t) => `<div class="tm-wait">${U.spinner(t)}</div>`;
  const none = (t) => `<div class="tm-none">${t}</div>`;

  // ---------------------------------------------------------------- pages
  async function pageStock(el, seq) {
    if (!days().length) { el.innerHTML = none('No day is saved yet. The first one is saved by itself as soon as today\'s stock has arrived. <button type="button" class="btn small primary" data-tm-run="stock">Save now</button>'); return; }
    if (!days().includes(v.day)) v.day = days().slice(-1)[0];
    if (!v.dayData || v.dayData.d !== v.day) { el.innerHTML = wait('Opening the day…'); const d = await api(`/day?d=${v.day}`); if (seq !== v.seq) return; v.dayData = d; }
    const D = v.dayData, all = D.all, rows = grouped(D.rows, ['n']).sort((a, b) => b.n - a.n), prev = v.st.days[days().indexOf(v.day) - 1], diff = (x, y) => (prev ? `${x - y >= 0 ? '▲' : '▼'} ${fmt(Math.abs(x - y))} from ${esc(nice(prev.d))}` : 'first saved day');
    el.innerHTML = `${tools(`<label class="tm-lab">Day ${pick('day', v.day)}</label>`)}
      <div class="tm-boxes">${box('Total stock', fmt(all.n), diff(all.n, prev && prev.n), '#2563eb')}${box('First Forward', fmt(all.ff), diff(all.ff, prev && prev.ff), '#0284c7')}${box('GV Partner', fmt(all.gv), diff(all.gv, prev && prev.gv), '#16a34a')}${box('Office', fmt(all.office), diff(all.office, prev && prev.office), '#ea580c')}</div>
      <div class="tm-cls">${D.classes.filter((c) => all.cls[c]).map((c) => `<span><b>${cn(c)}</b> ${fmt(all.cls[c])}<small>office ${fmt(all.officeCls[c])}</small></span>`).join('')}</div>
      <div class="table-wrap tall"><table class="tbl compact tm-tbl"><thead><tr><th>${v.group === 'tl' ? 'TL team / direct agent' : 'Agent'}</th>${D.classes.map((c) => `<th class="num">${cn(c)}</th>`).join('')}<th class="num">Total</th><th></th></tr></thead><tbody>
      ${rows.slice(0, v.limit).map((r) => `<tr>${who(r)}${D.classes.map((c) => `<td class="num${r.cls[c] ? '' : ' dim'}">${fmt(r.cls[c])}</td>`).join('')}<td class="num"><b>${fmt(r.n)}</b></td><td><button type="button" class="btn small" data-tm-tags="${esc(r.keys.join('~'))}" data-n="${esc(r.name)}">⬇ Tags</button></td></tr>`).join('') || '<tr><td colspan="9">Nothing found.</td></tr>'}
      </tbody></table></div>${more(rows.length)}`;
  }
  async function pageCompare(el, seq) {
    const L = days(); if (L.length < 2) { el.innerHTML = none(`This needs two saved days. ${L.length ? `The first one is ${esc(nice(L[0]))}; from tomorrow you can compare.` : 'The first one is saved today.'}`); return; }
    if (!L.includes(v.b)) v.b = L.slice(-1)[0]; if (!L.includes(v.a) || v.a === v.b) v.a = L.filter((d) => d < v.b).slice(-1)[0] || L[0]; if (v.a > v.b) [v.a, v.b] = [v.b, v.a];
    if (!v.cmp || v.cmp.a !== v.a || v.cmp.b !== v.b) { el.innerHTML = wait('Comparing every tag of both days…'); const d = await api(`/compare?a=${v.a}&b=${v.b}`); if (seq !== v.seq) return; v.cmp = d; v.a = d.a; v.b = d.b; }
    const C = v.cmp, F = ['before', 'after', 'new', 'in', 'out', 'issued', 'gone'], sort = { new: 'new', moved: 'in', issued: 'issued', gone: 'gone' }[v.show], rows = grouped(C.rows, F).filter((r) => (sort ? r[sort] || (v.show === 'moved' && r.out) : r.before !== r.after || r.new || r.in || r.out || r.issued || r.gone)).sort((a, b) => (sort ? b[sort] - a[sort] : Math.abs(b.after - b.before) - Math.abs(a.after - a.before)));
    const late = C.last.ff && C.last.ff < C.b;
    el.innerHTML = `${tools(`<label class="tm-lab">From ${pick('a', v.a)}</label><label class="tm-lab">to ${pick('b', v.b)}</label>`)}
      <div class="tm-boxes five">${box('Stock', `${fmt(C.sum.before)} → ${fmt(C.sum.after)}`, `${C.sum.after - C.sum.before >= 0 ? '+' : '−'}${fmt(Math.abs(C.sum.after - C.sum.before))}`, '#0b1a3d')}${box('New stock', fmt(C.sum.new), 'came in', KIND.new[1], 'new')}${box('Moved', fmt(C.sum.moved), 'to another ID', KIND.moved[1], 'moved')}${box('Issued', fmt(C.sum.issued), 'sold and out of stock', KIND.issued[1], 'issued')}${box('Left, not issued', fmt(C.sum.gone), 'no issuance found', KIND.gone[1], 'gone')}</div>
      ${late ? `<div class="notice small">The First Forward issuance report has data up to ${esc(nice(C.last.ff))}. Tags sold after that are counted under “Left, not issued” until the report arrives.</div>` : ''}${C.errors && C.errors.length ? '<div class="notice warn small">Some issuance days did not load, so “Left, not issued” can be too high. Please open this again in a few minutes.</div>' : ''}
      <div class="tm-row"><button type="button" class="btn small" data-tm-ctags="${v.show || 'all'}">⬇ Excel: ${v.show ? KIND[v.show][0] : 'every changed tag'}</button></div>
      <div class="table-wrap tall"><table class="tbl compact tm-tbl"><thead><tr><th>${v.group === 'tl' ? 'TL team / direct agent' : 'Agent'}</th>${['Before', 'New', 'Got', 'Gave', 'Issued', 'Left, not issued', 'After', 'Change'].map((h) => `<th class="num">${h}</th>`).join('')}</tr></thead><tbody>
      ${rows.slice(0, v.limit).map((r) => { const x = r.after - r.before; return `<tr>${who(r)}<td class="num">${fmt(r.before)}</td>${['new', 'in', 'out', 'issued', 'gone'].map((f) => `<td class="num${r[f] ? '' : ' dim'}${f === 'gone' && r[f] ? ' tm-bad' : ''}">${fmt(r[f])}</td>`).join('')}<td class="num"><b>${fmt(r.after)}</b></td><td class="num ${x > 0 ? 'tm-up' : x < 0 ? 'tm-down' : ''}">${x > 0 ? '+' : x < 0 ? '−' : ''}${fmt(Math.abs(x))}</td></tr>`; }).join('') || '<tr><td colspan="9">Nothing changed.</td></tr>'}
      </tbody></table></div>${more(rows.length)}`;
  }
  async function pageTrail(el) {
    const T = v.trail; el.innerHTML = `<form class="tm-tools" data-tm-trail><input class="input" name="q" value="${esc((T && T.q) || '')}" placeholder="Barcode (608116-020-0357262) or tag ID" autocomplete="off"><button class="btn primary">Follow this tag</button></form>
      ${T && T.err ? none(esc(T.err)) : ''}${T && T.steps ? (T.steps.length ? `<h4 class="tm-h">${esc(T.code)}${T.steps[0].cls ? ` · ${cn(T.steps.find((x) => x.cls).cls)}` : ''}</h4><ol class="tm-line">${T.steps.map((s) => `<li class="${s.holder ? '' : 'out'}"><b>${s.holder ? esc(s.holder.name) : 'Not in stock'}</b><span>${s.holder && s.holder.ch !== 'office' ? `${CH[s.holder.ch]}${s.holder.id ? ` · ${esc(s.holder.id)}` : ''}` : ''}</span><small>${esc(nice(s.from))}${s.to !== s.from ? ` – ${esc(nice(s.to))}` : ''}</small></li>`).join('')}${T.sold ? `<li class="sold"><b>Issued by ${esc(T.sold.name || T.sold.id || CH[T.sold.ch])}</b><span>${CH[T.sold.ch]}${T.sold.vrn ? ` · ${esc(T.sold.vrn)}` : ''}</span><small>${esc(nice(T.sold.d))}</small></li>` : ''}</ol>` : none(`This tag was not in stock on any of the ${fmt(T.days)} saved days.`)) : T ? '' : none('Enter one barcode or tag ID to see who had it, from when to when, and when it was issued.')}`;
  }
  async function pageReport(el) {
    const R = v.st.reports || [], t = R[0], run = v.st.busy.includes('report');
    el.innerHTML = `<div class="tm-row"><button type="button" class="btn primary" data-tm-run="report"${run ? ' disabled' : ''}>${run ? 'Making the report…' : t && t.d === v.st.today ? '↻ Make today\'s report again' : 'Make today\'s report now'}</button><button type="button" class="btn" data-tm-open="">📂 Open the folder on the Mac</button><span class="dim small">Made by itself every morning from 8:30, as soon as the stock has arrived. Folder: ${esc(v.st.folder.split('/').slice(-1)[0])} (home folder of the Mac)</span></div>
      ${R.length ? `<div class="tm-cards">${R.map((r) => `<div class="tm-card"><b>${esc(nice(r.d))}</b><small class="dim">${esc(time(r.at))}</small><div class="tm-facts"><span>Stock <b>${fmt(r.facts.stock)}</b></span><span>Issued <b>${fmt(r.facts.sold)}</b></span><span>Not active <b>${fmt(r.facts.inactive)}</b></span><span>Need stock <b>${fmt(r.facts.need)}</b></span></div>${r.facts.low.length ? `<em>Office low: ${r.facts.low.map(cn).map(esc).join(', ')}</em>` : ''}<div class="tm-row"><button type="button" class="btn small" data-tm-file="xlsx" data-d="${r.d}">⬇ Excel</button><button type="button" class="btn small" data-tm-file="pdf" data-d="${r.d}">⬇ PDF</button></div></div>`).join('')}</div>` : none('No report yet.')}`;
  }
  // v3.125.1012 — an Excel or CSV from the bank: put it into the folder on the Mac or choose it here, the report comes by itself
  async function pageBank(el) {
    const B = v.st.bank || [], one = (n, l, bad) => (n ? `<span${bad ? ' class="tm-bad"' : ''}>${l} <b>${fmt(n)}</b></span>` : '');
    el.innerHTML = `<label class="tm-drop"><input type="file" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt" multiple data-tm-bank><b>🏦 Drop a bank file here or tap to choose</b><span>Excel or CSV, any format. The site looks for barcodes, tag IDs, vehicle numbers and agents, and tells for every row: in stock with whom, issued by whom and when, or not found.</span></label>
      <div class="tm-row"><button type="button" class="btn" data-tm-open="bank">📂 Open the folder on the Mac</button><button type="button" class="btn small" data-tm-run="bank">Look in the folder now</button><span class="dim small">Files put into “First Forward Reports / Bank files” are read by themselves within two minutes. The file itself is never changed.</span></div>
      ${B.length ? `<div class="tm-cards">${B.map((r) => { const f = r.facts; return `<div class="tm-card"><b class="tm-file">${esc(r.n)}</b><small class="dim">${esc(time(r.at))}</small>${f ? `<div class="tm-facts"><span>Rows <b>${fmt(f.rows)}</b></span>${f.hasTag ? `${one(f.stock, 'With agents')}${one(f.office, 'Office')}${one(f.issued, 'Issued')}${one(f.twice, 'Twice', 1)}${one(f.other, 'Other agent', 1)}` : ''}${one(f.lost, 'Not found', 1)}${one(f.agents, 'Agents')}${(f.sums || []).slice(0, 4).map(([k, n]) => `<span>${esc(k)} <b>${fmt(n)}</b></span>`).join('')}</div><div class="tm-row"><button type="button" class="btn small primary" data-tm-bankfile="${esc(r.out)}">⬇ Excel report</button></div>` : `<div class="notice warn small">${esc(r.err || '')}</div>`}</div>`; }).join('')}</div>` : none('No bank file so far.')}`;
  }
  const b64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('The file could not be read')); r.readAsDataURL(f); });
  async function sendBank(files, box1) {
    for (const f of files) {
      if (f.size > 4.2 * 1048576) { U.toast(`${f.name} is too large for the page. Please put it into the folder on the Mac.`, 'error'); continue; }
      if (box1) { box1.classList.add('busy'); box1.querySelector('b').textContent = `Reading ${f.name}…`; }
      try { const r = await api('/bank', 'POST', { name: f.name, data: await b64(f) }); v.st = r.st; if (r.one && r.one.err) U.toast(r.one.err, 'error'); else U.toast(r.one ? 'The report is ready' : 'The file is saved, the report comes in a minute', 'success'); } catch (e) { U.toast(String(e.message || e), 'error'); }
    }
    paint();
  }
  async function pageBackup(el) {
    const B = v.st.backups || [], name = { am: 'Morning', pm: 'Afternoon', manual: 'Made by hand', before: 'Before a restore' };
    el.innerHTML = `<div class="tm-row"><button type="button" class="btn primary" data-tm-run="backup">Make a backup now</button><span class="dim small">Every morning and afternoon by itself. Kept: the last 30 days, then one a month. No passwords, tokens or keys are in it.</span></div>
      ${v.plan ? planBox() : ''}
      <div class="table-wrap tall"><table class="tbl compact tm-tbl"><thead><tr><th>Backup</th><th>Kind</th><th class="num">Size</th><th></th></tr></thead><tbody>${B.map((b) => `<tr><td><b>${esc(time(b.at))}</b></td><td>${name[b.kind]}</td><td class="num">${mb(b.size)}</td><td class="tm-acts"><button type="button" class="btn small" data-tm-look="${esc(b.f)}">Look / bring back</button><button type="button" class="btn small" data-tm-req="${esc(b.f)}">⬇ Requests</button></td></tr>`).join('') || '<tr><td colspan="4">No backup yet.</td></tr>'}</tbody></table></div>`;
  }
  const PART = { requests: ['Tag requests', 'A request is only added back, its present status is never changed.'], addresses: ['Agent addresses', ''], users: ['Users', ''], settings: ['Settings and targets', ''], notes: ['Notes, mobiles and scan list', ''] };
  function planBox() {
    const P = v.plan; return `<section class="tm-plan"><h4>Backup of ${esc(time(P.at))}</h4><p class="dim small">Choose what to bring back. Things made after this backup are never removed, and the present state is saved first. The change also reaches the live site.</p>
      ${Object.entries(PART).map(([k, [l, note]]) => { const o = P.parts[k], can = o.missing || (k !== 'requests' && o.changed); return `<div class="tm-part"><div><b>${l}</b><small>${fmt(o.saved)} saved · <b>${fmt(o.missing)}</b> missing now${k !== 'requests' ? ` · <b>${fmt(o.changed)}</b> different now` : ''}${o.deleted ? ` · ${fmt(o.deleted)} deleted by a person (use “Requests” to get them as Excel)` : ''}</small>${o.names.length ? `<small class="dim">Missing: ${o.names.slice(0, 8).map(esc).join(', ')}${o.missing > 8 ? ' …' : ''}</small>` : ''}${o.changedNames.length && k !== 'requests' ? `<small class="dim">Different: ${o.changedNames.slice(0, 8).map(esc).join(', ')}${o.changed > 8 ? ' …' : ''}</small>` : ''}${note ? `<small class="dim">${note}</small>` : ''}</div><select class="input" data-tm-want="${k}"${can ? '' : ' disabled'}><option value="">Leave as it is</option>${o.missing ? `<option value="missing">Bring back the missing ${fmt(o.missing)}</option>` : ''}${k !== 'requests' && o.changed ? `<option value="all">Missing and old values (${fmt(o.missing + o.changed)})</option>` : ''}</select></div>`; }).join('')}
      <div class="tm-row"><button type="button" class="btn primary" data-tm-restore>${v.sure ? 'Yes, bring it back now' : 'Bring back'}</button><button type="button" class="btn" data-tm-close>Close</button></div></section>`;
  }
  async function pageLive(el) {
    const L = v.st.live, S = { ok: ['Working', '#16a34a'], slow: ['Very slow', '#ea580c'], down: ['Not answering', '#dc2626'] }[v.st.state] || ['—', '#64748b']; if (L && !L.online) { S[0] = 'Not known'; S[1] = '#64748b'; }
    el.innerHTML = `<div class="tm-boxes">${box('Live site (Render)', S[0], L ? `looked at ${esc(time(L.at))}` : 'first look in a few minutes', S[1])}${box('Answer time', L && L.ok ? `${(L.ms / 1000).toFixed(1)} s` : '—', L && !L.online ? 'this Mac is offline' : 'looked at every 3 minutes', '#2563eb')}${box('Version there', esc((L && L.version) || '—'), '', '#0f766e')}</div>
      <div class="tm-row"><button type="button" class="btn small" data-tm-run="live">Look now</button><span class="dim small">A notification comes when the live site does not answer three times in a row, when it is very slow, and when it is back.</span></div>
      ${v.st.events.length ? `<ol class="tm-line">${v.st.events.map((e) => `<li class="${e.say === 'back' ? 'sold' : 'out'}"><b>${{ down: 'Stopped answering', slow: 'Very slow', back: `Back again${e.mins ? ` after ${fmt(e.mins)} min` : ''}` }[e.say]}</b><small>${esc(time(e.at))}</small></li>`).join('')}</ol>` : none('No problem has been seen so far.')}`;
  }
  const PAGE = { stock: pageStock, compare: pageCompare, trail: pageTrail, report: pageReport, bank: pageBank, backup: pageBackup, live: pageLive };

  async function paint() {
    const root = v.root; if (!root || !root.isConnected) return; const seq = ++v.seq, s = v.st, first = s.days[0];
    root.innerHTML = `<section class="tm-head"><div><div class="tm-title">🕰️ Time Machine</div><p>${s.days.length ? `${fmt(s.days.length)} day${s.days.length > 1 ? 's' : ''} saved since ${esc(nice(first.d))} · ${mb(s.size.history + s.size.backup)} on this Mac` : 'Starts today'}</p></div><button type="button" class="btn small" data-tm-run="stock">Save today's stock now</button></section>
      <nav class="tm-tabs">${TABS.map(([k, i, l]) => `<button type="button" data-tm-tab="${k}" class="${v.tab === k ? 'on' : ''}">${i} ${l}</button>`).join('')}</nav>
      ${Object.keys(s.errors).length ? `<div class="notice warn small">${Object.values(s.errors).map(esc).join(' · ')}. It tries again by itself.</div>` : ''}<section class="card tm-body"></section>`;
    const on = root.querySelector('.tm-tabs .on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 20;
    const el = root.querySelector('.tm-body'); try { await PAGE[v.tab](el, seq); } catch (e) { if (seq === v.seq) el.innerHTML = none(esc(e.message || e)); }
  }
  const body = async () => { const el = v.root && v.root.querySelector('.tm-body'); if (el) try { await PAGE[v.tab](el, v.seq); } catch (e) { el.innerHTML = none(esc(e.message || e)); } };
  async function excel(name, header, rows, sheet) { if (!FF.xlsx) await FF.lazy.inject('xlsx'); FF.xlsx.download(`${name}.xlsx`, [{ name: sheet || 'Tags', header, rows }]); }
  const party = (h) => (h ? [h.name, h.id, CH[h.ch]] : ['', '', '']);
  async function busyRun(btn, text, fn) { const old = btn.innerHTML; btn.disabled = true; btn.textContent = text; try { await fn(); } catch (e) { U.toast(String(e.message || e), 'error'); } finally { btn.disabled = false; btn.innerHTML = old; } }
  function wire(root) {
    root.addEventListener('click', async (e) => {
      const t = e.target.closest('button'); if (!t || !root.contains(t)) return; const D = t.dataset;
      if (D.tmTab) { v.tab = D.tmTab; v.show = ''; v.limit = 100; v.plan = null; return paint(); }
      if (D.tmGroup) { v.group = D.tmGroup; v.limit = 100; return body(); }
      if (D.tmCh) { v.ch = D.tmCh; v.limit = 100; return body(); }
      if (D.tmShow) { v.show = v.show === D.tmShow ? '' : D.tmShow; v.limit = 100; return body(); }
      if ('tmMore' in D) { v.limit += 200; return body(); }
      if (D.tmRun) return busyRun(t, 'Working…', async () => { v.st = await api('/run', 'POST', { what: D.tmRun }); if (D.tmRun === 'stock') { v.dayData = null; v.cmp = null; } U.toast({ stock: 'Today\'s stock is saved', report: 'The report is ready', backup: 'The backup is saved', live: 'Looked at the live site', bank: 'Looked in the folder' }[D.tmRun], 'success'); paint(); });
      if ('tmOpen' in D) return busyRun(t, 'Opening…', () => api('/open', 'POST', { d: D.tmOpen }));
      if (D.tmFile) return busyRun(t, '…', async () => { const r = await fetch(`/api/keeper/file?d=${D.d}&t=${D.tmFile}`, { credentials: 'same-origin' }); if (!r.ok) throw new Error('The file could not be opened'); U.downloadBlob(`Morning report ${D.d}.${D.tmFile}`, await r.blob()); });
      if (D.tmBankfile) return busyRun(t, '…', async () => { const r = await fetch(`/api/keeper/bankfile?n=${encodeURIComponent(D.tmBankfile)}`, { credentials: 'same-origin' }); if (!r.ok) throw new Error('The file could not be opened'); U.downloadBlob(D.tmBankfile, await r.blob()); });
      if (D.tmTags) return busyRun(t, '…', async () => { const r = await api(`/tags?d=${v.day}&k=${encodeURIComponent(D.tmTags)}`); await excel(`Stock ${D.n} ${v.day}`.replace(/[^\w .-]+/g, ' '), ['Barcode', 'Tag ID', 'Class', 'Agent', 'Agent ID', 'Channel'], r.rows.map((x) => [x.barcode, x.tag, cn(x.cls), ...party(x.to)])); });
      if (D.tmCtags) return busyRun(t, 'Making the file…', async () => { const r = await api(`/compare?a=${v.a}&b=${v.b}&kind=${D.tmCtags}`); await excel(`Changes ${v.a} to ${v.b}`, ['What', 'Barcode', 'Tag ID', 'Class', 'From', 'From ID', 'From channel', 'To', 'To ID', 'To channel', 'Issued on'], r.rows.map((x) => [KIND[x.kind][0], x.barcode, x.tag, cn(x.cls), ...party(x.from), ...party(x.to), x.d]), 'Changes'); });
      if (D.tmLook) return busyRun(t, 'Opening…', async () => { v.plan = { f: D.tmLook, ...(await api(`/backup?f=${encodeURIComponent(D.tmLook)}`)) }; v.sure = false; v.want = {}; await body(); root.querySelector('.tm-plan').scrollIntoView({ block: 'nearest' }); });
      if (D.tmReq) return busyRun(t, '…', async () => { const r = await api(`/requests?f=${encodeURIComponent(D.tmReq)}`); await excel(`Tag requests ${D.tmReq.slice(0, 10)}`, ['No.', 'Made on', 'Status', 'Agent', 'Agent ID', 'Employee', 'Tags', 'Address', 'Pincode', 'Mobile'], r.rows.map((x) => [x.no, x.at ? time(x.at) : '', x.status, x.agent, x.id, x.by, x.total, x.address, x.pincode, x.mobile]), 'Requests'); });
      if ('tmClose' in D) { v.plan = null; return body(); }
      if ('tmRestore' in D) {
        const want = {}; root.querySelectorAll('[data-tm-want]').forEach((x) => { if (x.value) want[x.dataset.tmWant] = x.value; }); if (!Object.keys(want).length) return U.toast('Please choose what to bring back', 'error');
        if (!v.sure) { v.sure = true; t.textContent = 'Yes, bring it back now'; return undefined; }
        return busyRun(t, 'Bringing it back…', async () => { const r = await api('/restore', 'POST', { f: v.plan.f, want }); U.toast(`Brought back: ${Object.entries(r.done).map(([k, n]) => `${fmt(n)} ${PART[k][0].toLowerCase()}`).join(', ')}`, 'success'); v.plan = null; v.st = await api(''); paint(); });
      }
      return undefined;
    });
    root.addEventListener('change', (e) => { if ('tmBank' in e.target.dataset && e.target.files.length) sendBank([...e.target.files], e.target.closest('.tm-drop')); });
    for (const n of ['dragover', 'dragleave', 'drop']) root.addEventListener(n, (e) => { const b = e.target.closest && e.target.closest('.tm-drop'); if (!b) return; e.preventDefault(); b.classList.toggle('over', n === 'dragover'); if (n === 'drop' && e.dataTransfer.files.length) sendBank([...e.dataTransfer.files], b); });
    root.addEventListener('change', (e) => { const k = e.target.dataset.tm; if (['day', 'a', 'b'].includes(k)) { v[k] = e.target.value; v.limit = 100; body(); } if (e.target.dataset.tmWant && v.sure) { v.sure = false; root.querySelector('[data-tm-restore]').textContent = 'Bring back'; } });
    let tq; root.addEventListener('input', (e) => { if (e.target.dataset.tm !== 'q') return; clearTimeout(tq); tq = setTimeout(async () => { v.q = e.target.value.trim(); const at = e.target.selectionStart; await body(); const i = root.querySelector('[data-tm="q"]'); if (i) { i.focus(); try { i.setSelectionRange(at, at); } catch { /* fine */ } } }, 250); });
    root.addEventListener('submit', async (e) => { if (!e.target.matches('[data-tm-trail]')) return; e.preventDefault(); const q = e.target.q.value.trim(); if (!q) return; const b = e.target.querySelector('button'); b.disabled = true; b.textContent = 'Looking…'; try { v.trail = { q, ...(await api(`/trail?q=${encodeURIComponent(q)}`)) }; } catch (x) { v.trail = { q, err: String(x.message || x) }; } body(); });
  }
  async function render(root) {
    const box0 = document.createElement('div'); box0.className = 'tm'; root.innerHTML = ''; root.appendChild(box0); v.root = box0; box0.innerHTML = U.spinner('Opening the Time Machine…');
    const tab = (location.hash.match(/[?&]tab=(\w+)/) || [])[1]; if (PAGE[tab]) v.tab = tab;
    try { v.st = await api(''); } catch (e) { box0.innerHTML = U.errorBox(e); return; }
    if (!v.st.mac) { box0.innerHTML = `<section class="card">${none('<b>🕰️ The Time Machine runs on the Mac site.</b><br>The history of every day, the morning report and the backups are kept on the Mac\'s own disk. Please open the Mac site and choose Time Machine there.')}</section>`; return; }
    v.dayData = null; v.cmp = null; wire(box0); paint();
  }
  FF.pages.timeMachine = { title: 'Time Machine', render };
})(window.FF);
