/* 🚨 AI Business Analyst → "Alerts" tab (v3.125.1138)
   1) Same vehicle, two tags — a VRN that got two or more tags in the EIR rows the site has (FF and GV). Data: /api/vrn-twice.
   2) Forecast check — how close the GV "Expected today" forecast came to the real total on each of the last 30 days
      (worked out the same way the Home card does, using only the data from before that day). */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc;
  const fmt = (n) => U.fmt(Math.round(Number(n) || 0));
  const ic = (n, s) => (FF.icons ? FF.icons.get(n, s || 16) : '');
  const day = (d) => { const t = Date.parse(`${d}T00:00:00Z`); return d && Number.isFinite(t) ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : ''; };
  const ui = { kind: 'twice', ch: 'all', q: '', show: 40, fcOpen: false };
  let DATA = null, LOADING = null, ERR = '', FC = null, FC_KEY = '';

  function load(force) {
    if (LOADING) return LOADING;
    LOADING = FF.auth.api(`/api/vrn-twice${force ? `?t=${Date.now()}` : ''}`).then((d) => { DATA = d; ERR = ''; }).catch(() => { ERR = 'The vehicle check could not be read just now. It tries again when you open this tab.'; }).finally(() => { LOADING = null; });
    return LOADING;
  }
  function groupsOf() {
    const q = U.clean(ui.q).toUpperCase().replace(/\s+/g, ' ');
    return (DATA && DATA.groups ? DATA.groups : []).filter((g) => (ui.kind === 'all' || g.kind === ui.kind)
      && (ui.ch === 'all' || g.tags.some((t) => t.ch === ui.ch))
      && (!q || `${g.vrn} ${g.tags.map((t) => `${t.agent} ${t.agentId} ${t.tl} ${t.tag}`).join(' ')}`.toUpperCase().includes(q.replace(/[^A-Z0-9 ]/g, ''))));
  }
  const chB = (c) => `<span class="al-ch ${c}">${c === 'gv' ? 'GV' : 'FF'}</span>`;
  const seg = (k, opts) => `<div class="al-seg">${opts.map(([v, l]) => `<button type="button" class="${ui[k] === v ? 'on' : ''}" data-al-set="${k}:${v}">${l}</button>`).join('')}</div>`;

  function vrnHtml() {
    if (!DATA) return `<section class="al-card"><div class="al-h">${ic('alert', 18)}<h3>Same vehicle, two tags</h3></div><p class="dim">${ERR ? esc(ERR) : 'Checking every vehicle in the issuance rows…'}</p></section>`;
    const list = groupsOf(), rows = list.slice(0, ui.show);
    const who = (DATA.byAgent || []).filter((w) => ui.ch === 'all' || w.ch === ui.ch);
    const tbl = rows.map((g, i) => `<tr class="${g.kind}"><td class="c dim">${i + 1}</td>
      <td><b class="al-vrn">${esc(g.vrn)}</b><div class="al-sub">${g.kind === 'twice' ? `<span class="al-pill bad">${g.n} new tags</span>` : '<span class="al-pill warn">Replacement</span>'}${g.sameAgent ? ' <span class="al-pill">same agent</span>' : ''}</div></td>
      <td>${g.tags.map((t) => `<div class="al-tag">${chB(t.ch)}<span class="al-d">${esc(day(t.date))}${t.time ? ` · ${esc(String(t.time).slice(0, 5))}` : ''}</span><b>${esc(t.agent || '—')}</b>${t.agentId ? `<small>${esc(t.agentId)}</small>` : ''}${t.tl ? `<small>TL ${esc(t.tl)}</small>` : ''}<span class="al-m">${esc(t.cls || '')}${/REPL/.test(t.type) ? ' · Replacement' : ''}${t.status ? ` · ${esc(t.status)}` : ''}</span><code>${esc(t.tag)}</code></div>`).join('')}</td>
      <td class="c">${esc(day(g.first))} → ${esc(day(g.last))}</td></tr>`).join('');
    const span = DATA.from ? `${day(DATA.from)} – ${day(DATA.to)}` : '';
    return `<section class="al-card"><div class="al-h">${ic('alert', 18)}<h3>Same vehicle, two tags</h3><span class="dim small">Issuance rows ${esc(span)} · FF and GV · a replacement for a vehicle is shown apart</span><button type="button" class="btn small al-csv" data-al-csv>${ic('download', 14)}CSV</button></div>
      <div class="al-kpis"><button type="button" class="al-kpi bad ${ui.kind === 'twice' ? 'on' : ''}" data-al-set="kind:twice"><b>${fmt(DATA.twice)}</b><span>vehicles got 2+ new tags</span></button><button type="button" class="al-kpi warn ${ui.kind === 'repl' ? 'on' : ''}" data-al-set="kind:repl"><b>${fmt(DATA.repl)}</b><span>replacements on a vehicle that had a tag</span></button></div>
      ${who.length ? `<div class="al-who"><small>Who issued the second tag</small>${who.slice(0, 10).map((w) => `<span class="al-wc">${chB(w.ch)}<b>${esc(w.name || w.id || '—')}</b>${fmt(w.n)}</span>`).join('')}</div>` : ''}
      <div class="al-bar">${seg('kind', [['twice', 'Two new tags'], ['repl', 'Replacements'], ['all', 'All']])}${seg('ch', [['all', 'FF + GV'], ['ff', 'FF'], ['gv', 'GV']])}<label class="al-q">${ic('search', 14)}<input type="search" placeholder="VRN, agent or tag" value="${esc(ui.q)}" data-al-q></label></div>
      ${list.length ? `<div class="al-scroll"><table class="al-t"><thead><tr><th class="c">#</th><th>Vehicle</th><th>Tags on it (oldest first)</th><th class="c">First → last</th></tr></thead><tbody>${tbl}</tbody></table></div>${list.length > ui.show ? `<button type="button" class="al-more" data-al-more>Show more (${fmt(list.length - ui.show)} left)</button>` : ''}` : `<p class="al-empty">${ui.kind === 'twice' ? 'No vehicle got two new tags in these days.' : 'Nothing in this filter.'}</p>`}
    </section>`;
  }

  function forecast() {
    const G = FF.gv, M = FF.model;
    let all = []; try { all = G && G.rows ? G.rows() : []; } catch { all = []; }
    if (!all.length || !M || !M.gvForecastCheck) return null;
    const tk = U.dateKey(new Date());
    const key = `${all.length}|${tk}`; if (FC_KEY === key) return FC;
    const dk = (d) => (d instanceof Date ? U.dateKey(d) : String(d || '').slice(0, 10));
    const hist = all.map((r) => ({ key: r.date ? dk(r.date) : '', mins: M.timeToMins(r.time) }));
    FC = M.gvForecastCheck(hist, tk, { days: 30, cuts: [0, 720, 960] }); FC_KEY = key;
    return FC;
  }
  function fcHtml() {
    const F = forecast();
    if (!F) return `<section class="al-card"><div class="al-h">${ic('target', 18)}<h3>Forecast check · GV expected today</h3></div><p class="dim">GV issuance is still loading.</p></section>`;
    if (!F.days.length) return `<section class="al-card"><div class="al-h">${ic('target', 18)}<h3>Forecast check · GV expected today</h3></div><p class="dim">Not enough days yet.</p></section>`;
    const L = ['Morning', '12 PM', '4 PM'], tone = (a) => (a === null ? '' : a >= 90 ? 'good' : a >= 80 ? 'mid' : 'low');
    const errTxt = (e) => (e === null ? '—' : `${e > 0 ? '+' : e < 0 ? '−' : ''}${Math.abs(Math.round(e * 100))}%`);
    const errTone = (e) => (e === null ? '' : Math.abs(e) <= 0.1 ? 'good' : Math.abs(e) <= 0.2 ? 'mid' : 'low');
    const rows = [...F.days].reverse(), show = ui.fcOpen ? rows : rows.slice(0, 7);
    const mx = Math.max(...F.days.map((d) => Math.max(d.actual, ...d.at.map((x) => x.expected || 0))), 1);
    const W = 640, H = 150, pad = 26, bw = (W - pad * 2) / F.days.length, y = (v) => H - 20 - ((H - 34) * v) / mx;
    const line = (i) => F.days.map((d, j) => (d.at[i].expected === null ? '' : `${j && F.days[j - 1].at[i].expected !== null ? 'L' : 'M'}${(pad + bw * (j + 0.5)).toFixed(1)} ${y(d.at[i].expected).toFixed(1)}`)).join(' ');
    const svg = `<svg class="al-fsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Forecast against the real total">${F.days.map((d, j) => `<rect x="${(pad + bw * j + bw * 0.18).toFixed(1)}" y="${y(d.actual).toFixed(1)}" width="${(bw * 0.64).toFixed(1)}" height="${(H - 20 - y(d.actual)).toFixed(1)}" rx="2" class="act"><title>${esc(day(d.key))}: ${fmt(d.actual)} tags</title></rect>`).join('')}<path d="${line(1)}" class="l12"/><path d="${line(2)}" class="l4"/>${F.days.map((d, j) => (j % 5 === 0 || j === F.days.length - 1 ? `<text x="${(pad + bw * (j + 0.5)).toFixed(1)}" y="${H - 5}" text-anchor="middle">${esc(day(d.key))}</text>` : '')).join('')}</svg>`;
    return `<section class="al-card"><div class="al-h">${ic('target', 18)}<h3>Forecast check · GV expected today</h3><span class="dim small">Last ${F.days.length} days · what the Home forecast would have said at that time, using only the data from before</span></div>
      <div class="al-kpis">${L.map((l, i) => `<div class="al-kpi ${tone(F.avg[i])}"><b>${F.avg[i] === null ? '—' : `${Math.round(F.avg[i])}%`}</b><span>right at ${l} · ${fmt(F.within10[i])} of ${F.days.length} days within ±10%</span></div>`).join('')}</div>
      <div class="al-fkey"><span class="k act"></span>Real total <span class="k l12"></span>Said at 12 PM <span class="k l4"></span>Said at 4 PM</div>${svg}
      <div class="al-scroll"><table class="al-t al-ft"><thead><tr><th>Day</th><th class="r">Real total</th>${L.map((l) => `<th class="r">Said at ${l}</th>`).join('')}</tr></thead><tbody>${show.map((d) => `<tr><td>${esc(new Date(`${d.key}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }))}</td><td class="r"><b>${fmt(d.actual)}</b></td>${d.at.map((x) => `<td class="r">${x.expected === null ? '—' : `${fmt(x.expected)} <span class="al-e ${errTone(x.err)}">${errTxt(x.err)}</span>`}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${rows.length > 7 ? `<button type="button" class="al-more" data-al-fc>${ui.fcOpen ? 'Show fewer days' : `Show all ${rows.length} days`}</button>` : ''}
      <p class="al-note">Morning = before the first tag of the day (weekday pattern and recent level only). Later in the day the forecast also uses how many tags are already issued, so it gets closer.</p></section>`;
  }

  function paint(host) {
    if (!host || !host.isConnected) return;
    const f = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-al-q]');
    host.innerHTML = `<div class="al-wrap">${vrnHtml()}${fcHtml()}</div>`;
    if (f) { const i = host.querySelector('[data-al-q]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }
  function csv() {
    const list = groupsOf(), out = [];
    list.forEach((g) => g.tags.forEach((t, i) => out.push([g.vrn, g.kind === 'twice' ? 'Two new tags' : 'Replacement', i + 1, t.date, t.time || '', t.ch.toUpperCase(), t.agent, t.agentId, t.tl, t.cls, t.type, t.status, t.tag])));
    U.downloadCsv(`same-vehicle-two-tags-${U.stamp()}.csv`, ['VRN', 'Kind', 'Tag no.', 'Date', 'Time', 'Channel', 'Agent', 'Agent ID', 'TL', 'Class', 'Type', 'Status', 'Tag ID'], out);
  }
  function mount(host) {
    if (!host) return;
    paint(host);
    if (!DATA || Date.now() - (DATA.at || 0) > 10 * 60e3) load().then(() => { if (DATA) DATA.at = Date.now(); paint(host); });
    if (host.__alOn) return; host.__alOn = true;
    host.addEventListener('click', (e) => {
      const t = e.target;
      const s = t.closest('[data-al-set]'); if (s) { const [k, v] = s.dataset.alSet.split(':'); ui[k] = v; ui.show = 40; paint(host); return; }
      if (t.closest('[data-al-more]')) { ui.show += 60; paint(host); return; }
      if (t.closest('[data-al-fc]')) { ui.fcOpen = !ui.fcOpen; paint(host); return; }
      if (t.closest('[data-al-csv]')) csv();
    });
    let qt; host.addEventListener('input', (e) => { if (e.target.matches('[data-al-q]')) { ui.q = e.target.value; clearTimeout(qt); qt = setTimeout(() => paint(host), 180); } });
  }
  const css = `.al-wrap{display:grid;gap:16px}.al-card{background:var(--card,#fff);border:1px solid var(--line,#e2e8f0);border-radius:16px;padding:16px 18px}
.al-h{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}.al-h h3{margin:0;font-size:16px}.al-h .al-csv{margin-left:auto}
.al-kpis{display:flex;gap:10px;flex-wrap:wrap;margin:6px 0 12px}.al-kpi{all:unset;box-sizing:border-box;cursor:default;min-width:180px;flex:1 1 180px;border:1px solid var(--line,#e2e8f0);border-left:4px solid #94a3b8;border-radius:12px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
button.al-kpi{cursor:pointer}.al-kpi b{font-size:24px;line-height:1.1}.al-kpi span{font-size:12px;color:#64748b}.al-kpi.on{box-shadow:0 0 0 2px #0b1a3d inset}
.al-kpi.bad{border-left-color:#dc2626}.al-kpi.bad b{color:#b91c1c}.al-kpi.warn{border-left-color:#d97706}.al-kpi.warn b{color:#b45309}.al-kpi.good{border-left-color:#15803d}.al-kpi.good b{color:#15803d}.al-kpi.mid{border-left-color:#d97706}.al-kpi.mid b{color:#b45309}.al-kpi.low{border-left-color:#dc2626}.al-kpi.low b{color:#b91c1c}
.al-who{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:10px}.al-who small{font-weight:700;color:#64748b;margin-right:4px}.al-wc{display:inline-flex;gap:5px;align-items:center;border:1px solid var(--line,#e2e8f0);border-radius:999px;padding:3px 9px;font-size:12px}
.al-bar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px}.al-seg{display:inline-flex;border:1px solid var(--line,#e2e8f0);border-radius:10px;overflow:hidden}.al-seg button{all:unset;cursor:pointer;padding:6px 11px;font-size:12.5px;font-weight:600}.al-seg button.on{background:#0b1a3d;color:#fff}
.al-q{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line,#e2e8f0);border-radius:10px;padding:5px 10px;flex:1 1 200px;max-width:320px}.al-q input{all:unset;flex:1;font-size:13px;min-width:0}
.al-scroll{overflow-x:auto}.al-t{width:100%;border-collapse:collapse;font-size:13px}.al-t th{text-align:left;font-size:12px;color:#64748b;background:#f8fafc;padding:8px;white-space:nowrap}.al-t td{padding:9px 8px;border-top:1px solid var(--line,#e2e8f0);vertical-align:top}.al-t .c{text-align:center}.al-t .r{text-align:right}
.al-vrn{font-family:ui-monospace,Menlo,monospace;font-size:14px;letter-spacing:.02em}.al-sub{margin-top:4px;display:flex;gap:4px;flex-wrap:wrap}
.al-pill{display:inline-block;font-size:11px;font-weight:700;border-radius:999px;padding:2px 8px;background:#f1f5f9;color:#334155}.al-pill.bad{background:#fee2e2;color:#b91c1c}.al-pill.warn{background:#fef3c7;color:#92400e}
.al-tag{display:flex;flex-wrap:wrap;gap:4px 8px;align-items:baseline;padding:3px 0}.al-tag + .al-tag{border-top:1px dashed var(--line,#e2e8f0)}.al-tag small{color:#64748b}.al-tag code{font-size:11px;color:#475569}.al-d{font-weight:600;color:#334155;min-width:62px}.al-m{font-size:12px;color:#64748b}
.al-ch{font-size:10.5px;font-weight:800;border-radius:5px;padding:1px 5px;background:#e0e7ff;color:#1e3a8a}.al-ch.gv{background:#ffedd5;color:#9a3412}
.al-more{all:unset;cursor:pointer;display:block;margin:10px auto 0;font-weight:700;font-size:13px;color:#1d4ed8}.al-empty{padding:14px;color:#64748b;text-align:center}.al-note{font-size:12px;color:#64748b;margin:10px 0 0}
.al-fsvg{width:100%;height:auto;display:block;margin:4px 0 8px}.al-fsvg .act{fill:#cbd5e1}.al-fsvg path{fill:none;stroke-width:2.2}.al-fsvg .l12{stroke:#1d4ed8}.al-fsvg .l4{stroke:#15803d;stroke-dasharray:5 3}.al-fsvg text{font-size:10px;fill:#64748b}
.al-fkey{display:flex;gap:6px 12px;align-items:center;flex-wrap:wrap;font-size:12px;color:#475569}.al-fkey .k{display:inline-block;width:14px;height:8px;border-radius:2px;margin-left:6px;vertical-align:middle}.al-fkey .k.act{background:#cbd5e1}.al-fkey .k.l12{background:#1d4ed8}.al-fkey .k.l4{background:#15803d}
.al-e{font-size:11.5px;font-weight:700}.al-e.good{color:#15803d}.al-e.mid{color:#b45309}.al-e.low{color:#b91c1c}
@media (max-width:640px){.al-t:not(.al-ft) th:last-child,.al-t:not(.al-ft) td:last-child{display:none}.al-card{padding:12px}.al-kpi{min-width:140px}.al-t td{padding:8px 6px}}`;
  if (!document.getElementById('al-css')) { const st = document.createElement('style'); st.id = 'al-css'; st.textContent = css; document.head.appendChild(st); }
  FF.aiAlerts = { mount, load };
})(window.FF);
