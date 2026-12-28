/* ⏱ v3.125.1057 — speed meter: how long the pages really took on his phone and computer in the last seven days, on both sites, and what the slow
   ones waited for. Measured by app.js (FF.telemetry), kept by the server (/api/speed). Settings → Diagnostics. */
(function (root) {
  'use strict';
  const FF = root.FF = root.FF || {}, CAUSE = { api: 'waited for the data', file: 'waited for the internet', self: 'the device was busy' };
  /** days: [{ day, site, v: { 'page|phone': [times, ms, longest, slow, api, file, self] } }] → rows, the slowest first. A page opened once is no measure. */
  function rows(days, f) {
    const m = new Map(); for (const d of days || []) { if (f.site && d.site !== f.site) continue; for (const [k, a] of Object.entries(d.v || {})) { const [p, dev] = k.split('|'); if (f.dev && dev !== f.dev) continue; const o = m.get(p) || { p, n: 0, ms: 0, max: 0, slow: 0, api: 0, file: 0, self: 0 }; o.n += a[0]; o.ms += a[1]; o.max = Math.max(o.max, a[2]); o.slow += a[3]; o.api += a[4] || 0; o.file += a[5] || 0; o.self += a[6] || 0; m.set(p, o); } }
    return [...m.values()].map((o) => ({ ...o, avg: o.ms / o.n, why: o.slow ? ['api', 'file', 'self'].sort((a, b) => o[b] - o[a])[0] : '' })).sort((a, b) => (b.n > 1) - (a.n > 1) || b.avg - a.avg);
  }
  FF.speedMeter = { rows, mount };
  async function mount(host) {
    const U = FF.util, esc = U.esc, sec = (x) => `${(x / 1000).toFixed(1)} s`, f = { site: '', dev: '' }; let D; host.innerHTML = U.spinner('Reading the last seven days…');
    try { D = (await FF.auth.api('/api/speed')).days; } catch { host.innerHTML = '<p>The measurements did not load. Please open this again in a moment.</p>'; return; }
    const label = (p) => (p === '(open)' ? 'Opening the site' : (((FF.app && FF.app.PAGES) || []).find((x) => x.id === p) || {}).label || p.charAt(0).toUpperCase() + p.slice(1));
    const paint = () => {
      const L = rows(D, f), top = Math.max(2000, ...L.map((x) => x.avg)), seg = (k, O) => `<div class="tm-seg">${O.map(([a, b]) => `<button type="button" class="btn small${f[k] === a ? ' primary' : ''}" data-sm="${k}:${a}">${b}</button>`).join(' ')}</div>`;
      host.innerHTML = `<div class="sm-f">${seg('site', [['', 'Both sites'], ['mac', 'Mac site'], ['live', 'Render site']])}${seg('dev', [['', 'All devices'], ['phone', 'Phone'], ['computer', 'Computer']])}</div>${L.length ? `<div class="sm-t">${L.slice(0, 25).map((x) => `<div class="sm-r ${x.avg > 4000 ? 'slow' : x.avg > 1500 ? 'mid' : ''}"><b>${esc(label(x.p))}</b><span><i style="width:${Math.max(1, x.avg / top * 100)}%"></i></span><em>${sec(x.avg)}</em><small>opened ${U.fmt(x.n)}×, longest ${sec(x.max)}${x.slow ? `, slow ${U.fmt(x.slow)}×: ${CAUSE[x.why]}` : ''}</small></div>`).join('')}</div>` : '<p>Nothing measured yet. Use the site as usual and look here again tomorrow.</p>'}`;
    };
    host.onclick = (e) => { const b = e.target.closest('[data-sm]'); if (!b) return; const [k, x] = b.dataset.sm.split(':'); f[k] = x; paint(); }; paint();
  }
})(typeof window !== 'undefined' ? window : globalThis);
