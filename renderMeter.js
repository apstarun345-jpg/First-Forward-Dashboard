/* 📉 Render Limits (v3.125.1097, admin) — how much of Render's free plan this month has used: bandwidth (5 GB) and awake hours (750),
   the month-end at this pace, day by day, and what sends the most. Render counts it itself and keeps it in the settings every 30 min,
   so the Mac site shows the same numbers. Server: /api/bw-meter. */
window.FF = window.FF || {}; FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, fmt = (n, d) => U.fmt(Number(n) || 0, d);
  const IC = {
    gauge: '<path d="M12 14l4-4"/><path d="M3.3 17a9 9 0 1 1 17.4 0"/><circle cx="12" cy="14" r="1.5"/>',
    wave: '<path d="M2 12h3l3-8 4 16 3-8h7"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>', sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>'
  };
  const svg = (n, s) => `<svg width="${s || 16}" height="${s || 16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
  const v = { root: null, d: null, t: 0 };
  const tone = (p) => (p >= 1 ? 'bad' : p >= 0.75 ? 'warn' : 'ok');
  const mbText = (mb) => (mb >= 1024 ? `${fmt(mb / 1024, 2)} GB` : mb > 0 && mb < 1 ? `${fmt(mb * 1024)} KB` : `${fmt(mb, mb < 10 ? 1 : 0)} MB`);
  function bar(label, used, limit, proj, unit, ic, note) {
    const p = limit ? used / limit : 0, pp = limit ? proj / limit : 0, t = tone(pp);
    return `<section class="rlm-card rlm-${t}"><div class="rlm-card-h">${svg(ic, 18)}<b>${label}</b><span class="rlm-chip rlm-${t}">${pp >= 1 ? 'Will cross the limit' : pp >= 0.75 ? 'Close to the limit' : 'Inside the limit'}</span></div>
      <div class="rlm-big">${unit === 'mb' ? mbText(used) : `${fmt(used, 1)} h`}<small>of ${unit === 'mb' ? mbText(limit) : `${fmt(limit)} h`}</small></div>
      <div class="rlm-bar"><i style="width:${Math.min(100, p * 100).toFixed(1)}%"></i><em style="left:${Math.min(100, pp * 100).toFixed(1)}%" title="Month-end at this pace"></em></div>
      <p class="rlm-sub">Month-end at this pace: <b>${unit === 'mb' ? mbText(proj) : `${fmt(proj)} h`}</b> (${fmt(pp * 100)}%)${note ? ` · ${note}` : ''}</p></section>`;
  }
  function paint() {
    const d = v.d, el = v.root; if (!el) return;
    if (!d) { el.innerHTML = `<section class="card rlm-empty"><p class="dim">Reading the meter…</p></section>`; return; }
    const max = Math.max(1, ...d.days.map((x) => x.mb)), perDay = d.limitMb / 30;
    const when = d.at ? new Date(d.at) : null;
    const list = (title, L) => `<section class="card rlm-list"><h3>${title}</h3>${L.length ? `<table class="rlm-tbl no-grid"><tbody>${L.map((x) => `<tr><td>${esc(x.name)}</td><td class="num">${mbText(x.mb)}</td><td class="rlm-sh"><i style="width:${Math.min(100, (x.mb / Math.max(0.1, L[0].mb)) * 100)}%"></i></td></tr>`).join('')}</tbody></table>` : '<p class="dim small">Nothing counted yet.</p>'}</section>`;
    el.innerHTML = `<div class="rlm-head"><div><h1>${svg('gauge', 24)} Render Limits</h1><p class="dim">Render's free plan each month: 5 GB of data sent and 750 awake hours. Counted by the site on Render${d.site === 'mac' ? ' and shown here from the shared settings' : ''}${when ? ` · updated ${esc(when.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}` : ''}.</p></div>
        <button type="button" class="btn small" data-rlm-reload>${svg('refresh', 14)} Refresh</button></div>
      ${!d.at ? '<section class="card rlm-empty"><p class="dim">No numbers yet for this month. Render writes them every 30 minutes while it is awake.</p></section>' : ''}
      <div class="rlm-grid">
        ${bar('Data sent (bandwidth)', d.usedMb, d.limitMb, d.projMb, 'mb', 'wave', `pages and answers ${mbText(d.answersMb)} · saves to the Google Sheet ${mbText(d.sheetMb)}`)}
        ${bar('Awake hours', d.hours, d.limitHours, d.projHours, 'h', 'clock', 'shared with the other free services of the account')}
        <section class="rlm-card rlm-night"><div class="rlm-card-h">${svg(d.night ? 'moon' : 'sun', 18)}<b>Night sleep</b><span class="rlm-chip ${d.night ? 'rlm-moon' : 'rlm-ok'}">${d.night ? 'Sleeping now' : 'Awake now'}</span></div>
          <div class="rlm-big rlm-big-s">${esc(d.sleep.replace('22:00', '10 PM').replace('6:00', '6 AM'))}</div><p class="rlm-sub">No self-ping at night and the Mac does not call Render then. A visit still wakes it (the first page takes about a minute).</p></section>
      </div>
      <section class="card rlm-days"><h3>Day by day <small class="dim">· the line is the daily share that keeps the month under 5 GB (${mbText(perDay)})</small></h3>
        <div class="rlm-chart">${d.days.map((x) => `<div class="rlm-col ${x.mb > perDay ? 'over' : ''}" title="${esc(x.d)}: ${mbText(x.mb)}"><i style="height:${((x.mb / max) * 100).toFixed(1)}%"></i><small>${esc(x.d.slice(8))}</small></div>`).join('') || '<p class="dim small">No days yet.</p>'}${perDay <= max ? `<span class="rlm-line" style="bottom:${(18 + (perDay / max) * 132).toFixed(1)}px"></span>` : ''}</div></section>
      <div class="rlm-two">${list('Most data: pages and answers', d.paths)}${list('Most data: saves and calls to the Google Sheet', d.calls)}</div>`;
  }
  async function load() {
    clearTimeout(v.t);
    try { v.d = await FF.auth.api('/api/bw-meter'); } catch { /* keeps the last numbers */ }
    paint();
    if (v.root && v.root.isConnected) v.t = setTimeout(load, 5 * 60e3);
  }
  function render(root) {
    root.innerHTML = '<div class="rlm"></div>'; v.root = root.firstChild; paint();
    v.root.addEventListener('click', (e) => { if (e.target.closest('[data-rlm-reload]')) load(); });
    load();
  }
  FF.pages.renderMeter = { title: 'Render Limits', render };
})(window.FF);
