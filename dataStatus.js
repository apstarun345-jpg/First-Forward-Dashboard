/* 🖥️ v3.125.1072 — Data Status (Mac copy only). Every sheet the Mac site and the robot use: when the sheet last changed, when this Mac
   last read it, rows, ready or not (in plain words), the copy kept on the Mac, the next automatic check, and Refresh now.
   Server: /api/data-status (GET) and /api/data-status/refresh (POST, admin). Everything starts by itself when the Mac opens. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, fmt = (n) => (n == null ? '—' : U.fmt(Number(n) || 0));
  const GROUPS = [['main', 'Main sheets', 'sheet'], ['dispatch', 'Dispatch sheets', 'truck'], ['courier', 'Courier sheets', 'box'], ['other', 'Other sheets', 'sheet'], ['built', 'Worked out on the Mac', 'zap']];
  const IC = {
    down: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
    db: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    sheet: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 9h16M4 15h16M10 3v18"/>',
    truck: '<path d="M1 6h13v10H1z"/><path d="M14 9h4l4 4v3h-8z"/><circle cx="5.5" cy="18.5" r="1.8"/><circle cx="17.5" cy="18.5" r="1.8"/>',
    box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    zap: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>',
    bot: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 13v1M15 13v1M9 17h6"/>',
    power: '<path d="M12 3v9"/><path d="M6.5 7a8 8 0 1 0 11 0"/>',
    monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'
  };
  const svg = (n, s, c) => `<svg class="ic" width="${s || 16}" height="${s || 16}" viewBox="0 0 24 24" fill="none" stroke="${c || 'currentColor'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
  const ST = { ok: 'Ready', load: 'Getting ready', bad: 'Problem', wait: 'Waiting' };
  const v = { root: null, d: null, f: 'all', q: '', t: 0, busy: new Set() };

  const when = (iso) => { if (!iso) return null; const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d; };
  const ago = (d) => { const m = Math.round((Date.now() - d.getTime()) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
  const today = (d) => d.toDateString() === new Date().toDateString();
  const clock = (d) => d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  const stamp = (iso) => { const d = when(iso); if (!d) return '<span class="dim">—</span>'; return `<b>${today(d) ? clock(d) : esc(d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</b><small>${ago(d)}</small>`; };
  const next = (x) => { const d = when(x); if (d) return d.getTime() <= Date.now() ? '<b>now</b>' : `<b>${clock(d)}</b>`; return x ? `<span>${esc(x)}</span>` : '<span class="dim">—</span>'; };
  const pill = (k, t) => `<span class="ds-pill ${k}"><i></i>${esc(t || ST[k])}</span>`;

  function rowHtml(r) {
    const busy = v.busy.has(r.id);
    return `<tr class="ds-${r.state}"><td class="ds-name"><b>${esc(r.name)}</b><small>${esc(r.src || '')}</small></td>
      <td class="ds-used">${(r.used || []).map((u) => `<span class="ds-chip">${esc(u)}</span>`).join('')}${r.robot ? `<span class="ds-chip bot">${svg('bot', 12)}Robot</span>` : ''}</td>
      <td>${stamp(r.changedAt)}</td><td>${stamp(r.readAt)}</td><td><b>${r.rows ? fmt(r.rows) : '—'}</b></td>
      <td class="ds-st">${pill(r.state)}${r.note ? `<small>${esc(r.note)}</small>` : ''}${r.kept && r.keptAt && when(r.keptAt) ? `<small class="ds-kept">Copy kept on the Mac · ${esc(today(when(r.keptAt)) ? clock(when(r.keptAt)) : when(r.keptAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}</small>` : r.state === 'bad' ? '<small class="ds-kept">The last good copy stays in use</small>' : ''}</td>
      <td>${next(r.next)}</td>
      <td>${v.d.admin ? `<button type="button" class="btn small${r.state === 'bad' ? ' primary' : ''}" data-ds-go="${esc(r.id)}"${busy ? ' disabled' : ''}>${svg('refresh', 14)}${busy ? 'Started' : 'Refresh'}</button>` : '<span class="dim">—</span>'}</td></tr>`;
  }
  function paint() {
    const d = v.d, el = v.root; if (!el || !d) return;
    if (!d.mac) { el.innerHTML = '<section class="card ds-card"><p class="dim">This page is for the Mac site. On this site, see the data table on Home.</p></section>'; return; }
    const rows = d.rows || [], c = d.counts || {}, all = rows.length, ok = c.ok || 0, pct = all ? Math.round((ok / all) * 100) : 0;
    const boot = when(d.bootAt), oldest = rows.filter((r) => r.group !== 'built' && when(r.changedAt)).sort((a, b) => (a.changedAt < b.changedAt ? -1 : 1))[0];
    const robotN = rows.filter((r) => r.robot).length, q = v.q.trim().toLowerCase();
    const show = rows.filter((r) => (v.f === 'all' || (v.f === 'robot' ? r.robot : r.state === v.f)) && (!q || `${r.name} ${r.src} ${(r.used || []).join(' ')}`.toLowerCase().includes(q)));
    const body = GROUPS.map(([g, name, ic]) => { const L = show.filter((r) => r.group === g); return L.length ? `<tr class="ds-group"><td colspan="8">${svg(ic, 15)}${esc(name)} <span>· ${L.length}</span></td></tr>${L.map(rowHtml).join('')}` : ''; }).join('');
    const tab = (k, label, n, dot) => `<button type="button" class="ds-tab${v.f === k ? ' on' : ''}" data-ds-f="${k}">${dot ? `<i class="${dot}"></i>` : ''}${label} <b>${n}</b></button>`;
    const keep = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-ds-q]');
    el.innerHTML = `<div class="ds-head"><div><h1>${svg('monitor', 24)}Data status · this Mac</h1><p class="dim">Every sheet the Mac site and the robot use: when the sheet last changed, when this Mac last read it, and whether it is ready. Everything starts by itself when the Mac opens.</p></div>
      ${d.admin ? `<button type="button" class="btn" data-ds-all>${svg('refresh', 16)}Refresh all</button>` : ''}</div>
      <section class="ds-hero"><div class="ds-hero-main"><small>${svg('power', 14)}Mac opened ${boot ? (today(boot) ? `today at ${clock(boot)}` : boot.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) : ''}</small><b>${ok} of ${all} ready</b><div class="ds-bar"><i style="width:${pct}%"></i></div><small>${c.load ? 'The rest are loading in the background · pages already work from the copy kept on the Mac' : c.bad ? 'Something needs a look · the last good copy stays in use' : 'Everything is ready · each sheet is checked again by itself'}</small></div>
        <div class="ds-k ok"><small>Ready</small><b>${ok}</b></div><div class="ds-k load"><small>Getting ready</small><b>${c.load || 0}</b></div><div class="ds-k bad"><small>Problem</small><b>${c.bad || 0}</b></div>
        <div class="ds-k"><small>Oldest sheet</small><b class="sm">${oldest ? `${esc(oldest.name)} · ${esc(ago(when(oldest.changedAt)).replace(' ago', ''))}` : '—'}</b></div></section>
      <div class="ds-bar2">${tab('all', 'All', all)}${tab('ok', 'Ready', ok, 'ok')}${tab('load', 'Getting ready', c.load || 0, 'load')}${tab('bad', 'Problem', c.bad || 0, 'bad')}${c.wait ? tab('wait', 'Waiting', c.wait, 'wait') : ''}${tab('robot', 'Used by the robot', robotN)}<span class="ds-sp"></span><label class="ds-search">${svg('search', 15)}<input class="input" data-ds-q placeholder="Search a sheet" value="${esc(v.q)}" aria-label="Search a sheet"></label></div>
      <section class="card ds-card"><div class="table-wrap no-tools"><table class="tbl ds-tbl"><thead><tr><th>Data</th><th>Used on</th><th>Sheet last changed</th><th>Mac last read</th><th>Rows</th><th>Status now</th><th>Next auto check</th><th>Action</th></tr></thead><tbody>${body || '<tr><td colspan="8" class="dim">Nothing matches.</td></tr>'}</tbody></table></div>
      <p class="dim small ds-foot">Sheet last changed = when new rows came into the sheet. Mac last read = when this Mac last checked it. Copy kept on the Mac = pages and the robot still answer when Google is slow.</p></section>`;
    if (keep) { const i = el.querySelector('[data-ds-q]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
    const hero = el.querySelector('.ds-hero'), A = v.arch;   // 🗄️ v3.125.1104 — issuance archive on this Mac
    if (hero && A) {
      const L = Object.keys(A).sort().reverse(), nm = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleString('en-IN', { month: 'short', year: 'numeric' });
      hero.insertAdjacentHTML('afterend', `<section class="card ds-card ds-arch"><div class="ds-arch-h">${svg('db', 16)}<b>Issuance archive on this Mac</b><span class="dim small">The EIR sheet keeps about 95 days. Each finished month is saved here by itself, and pages use it once the sheet no longer has the whole month.</span></div>
        <div class="ds-arch-l">${L.length ? L.map((ym) => `<span class="ds-arch-m"><b>${esc(nm(ym))}</b>${U.fmt(A[ym].total)} tags</span>`).join('') : '<span class="dim small">Nothing saved yet: the first finished month is saved the next time issuance is read.</span>'}</div>
        ${v.raw && v.raw.on ? `<div class="ds-arch-h" style="margin-top:6px"><b>Tag-level rows (every row, ${v.raw.keep} months kept)</b>${v.raw.running ? '<span class="dim small">Saving now…</span>' : ''}${d.admin && !v.raw.running ? `<button type="button" class="btn small" data-ds-raw>${svg('refresh', 14)}Save now</button>` : ''}<span class="dim small">Saved every night at 11 PM for each finished month the sheets still have from its first day and for the running month, by column so repeating values are kept once. The Tag Tracker finds old tags here; tap a month to download it as Excel.${v.raw.err ? ` Last problem: ${esc(v.raw.err)}` : ''}</span></div>
        ${['ff', 'gv'].map((src) => { const M = Object.values(v.raw.months || {}).filter((m) => m.src === src).sort((a, b) => (a.ym < b.ym ? 1 : -1)); return `<div class="ds-arch-l"><span class="ds-arch-src">${src === 'ff' ? 'FF · EIR' : 'GV · GV Master / GV API'}</span>${M.length ? M.map((m) => (d.admin ? `<a class="ds-arch-m dl" href="/api/raw-archive?download=${esc(m.src)}-${esc(m.ym)}" download title="Download ${esc(nm(m.ym))} as Excel">${svg('down', 13)}<b>${esc(nm(m.ym))}</b>${U.fmt(m.n)} rows${m.bytes ? ` · ${U.fmt(Math.max(1, Math.round(m.bytes / 1024)))} KB` : ''}</a>` : `<span class="ds-arch-m"><b>${esc(nm(m.ym))}</b>${U.fmt(m.n)} rows</span>`)).join('') : '<span class="dim small">Nothing saved yet.</span>'}</div>`; }).join('')}
        ${v.raw.counts ? ['ff', 'gv'].map((ch) => { const M = v.raw.counts[ch] || []; return `<div class="ds-arch-l"><span class="ds-arch-src">${ch === 'ff' ? 'FF counts · payout sheet' : 'GV counts · GV API'}</span>${M.length ? M.map((m) => `<span class="ds-arch-m"><b>${esc(nm(m.ym))}</b>${U.fmt(m.n)} tags</span>`).join('') : `<span class="dim small">${v.raw.counts.todo ? 'Being read, one month at a time.' : 'Nothing saved yet.'}</span>`}</div>`; }).join('') : ''}
        ${v.raw.side && (v.raw.side.chassis.length || v.raw.side.tollRows) ? `<div class="ds-arch-l"><span class="ds-arch-src">Chassis · Toll</span>${v.raw.side.chassis.length ? `<span class="ds-arch-m"><b>Chassis closure</b>${v.raw.side.chassis.length} month${v.raw.side.chassis.length > 1 ? 's' : ''} (${esc(nm(v.raw.side.chassis[0]))} →)</span>` : ''}${v.raw.side.tollRows ? `<span class="ds-arch-m"><b>Toll debit</b>${U.fmt(v.raw.side.tollRows)} rows</span>` : ''}</div>` : ''}${driveLine(v.raw.drive, d.admin)}` : ''}</section>`);
    }
  }
  // 🛟 v3.125.1137 — the copy of this Mac's saved data in Google Drive (admin only)
  function driveLine(D, admin) {
    if (!admin || !D || !D.on) return '';
    const when = D.lastOk ? new Date(D.lastOk).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
    const what = D.running ? 'Copying now…' : when ? `Last copy ${esc(when)} · ${U.fmt(D.files)} file${D.files === 1 ? "" : "s"} · ${(D.bytes / 1048576).toFixed(1)} MB` : 'The first copy is made in a few minutes';
    return `<div class="ds-arch-l"><span class="ds-arch-src">Copy in Google Drive</span><span class="dim small">${what}${D.err && !D.running ? ' · the last try did not finish, it tries again by itself' : ''} · every 6 hours, changed files only</span>${D.url ? `<a class="btn small" href="${esc(D.url)}" target="_blank" rel="noopener">${svg('db', 14)}Open</a>` : ''}${D.running ? '' : `<button type="button" class="btn small" data-ds-drive>${svg('refresh', 14)}Copy now</button>`}</div>`;
  }
  async function load() {
    clearTimeout(v.t);
    try { v.d = await FF.auth.api('/api/data-status'); } catch (e) { if (!v.d && v.root) v.root.innerHTML = '<section class="card ds-card"><p class="dim">The data status could not be read just now. It tries again in a moment.</p></section>'; }
    if (v.d && v.d.mac && FF.model && FF.model.archiveStatus && (!v.archAt || Date.now() - v.archAt > 5 * 60e3 || (v.raw && (v.raw.running || (v.raw.drive && v.raw.drive.running))))) { v.arch = await FF.model.archiveStatus(); try { v.raw = await FF.auth.api('/api/raw-archive'); } catch { v.raw = null; } v.archAt = Date.now(); }
    if (v.d) { FF.macData = v.d; paint(); }
    if (v.root && v.root.isConnected) v.t = setTimeout(load, v.d && v.d.counts && (v.d.counts.load || v.busy.size) ? 8e3 : 30e3);
  }
  async function go(body, id) {
    if (id) { v.busy.add(id); paint(); }
    try { await FF.auth.api('/api/data-status/refresh', 'POST', body); U.toast(id ? 'Refresh started · the row updates here by itself' : 'All sheets are being refreshed'); } catch (e) { U.toast('The refresh could not start. Please try again.', 'error'); }
    setTimeout(() => { if (id) v.busy.delete(id); load(); }, 6000);
  }
  function render(root) {
    root.innerHTML = '<div class="ds"><section class="card ds-card"><p class="dim">Reading the data status…</p></section></div>'; v.root = root.firstChild;
    v.root.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.hasAttribute('data-ds-drive')) { FF.auth.api('/api/raw-archive', 'POST', { drive: 'run' }).then(() => { U.toast('Copying to Google Drive · this page updates by itself', 'ok'); v.archAt = 0; if (v.raw && v.raw.drive) v.raw.drive.running = true; paint(); }).catch(() => U.toast('Could not start. Please try again.', 'error')); return; } if (b.hasAttribute('data-ds-raw')) { FF.auth.api('/api/raw-archive', 'POST', {}).then(() => { U.toast('Saving the tag-level rows · this page updates by itself', 'ok'); v.archAt = 0; if (v.raw) v.raw.running = true; paint(); }).catch(() => U.toast('Could not start. Please try again.', 'error')); return; } if (b.dataset.dsGo) go({ id: b.dataset.dsGo }, b.dataset.dsGo); else if ('dsAll' in b.dataset) go({ all: true }); else if (b.dataset.dsF) { v.f = b.dataset.dsF; paint(); } });
    let qt; v.root.addEventListener('input', (e) => { if (e.target.matches('[data-ds-q]')) { v.q = e.target.value; clearTimeout(qt); qt = setTimeout(paint, 150); } });
    load();
  }
  FF.pages = FF.pages || {}; FF.pages.dataStatus = { title: 'Data Status', render };
})(window.FF);
