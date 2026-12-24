/* 🕒 v3.125.1020 — Settings → Site visits: who was on the site, from when to when (admin only). Server: /api/presence/visits (visit-log.js). */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, DAY = 864e5;
  const ist = (t, o) => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
  const time = (t) => ist(t, { hour: 'numeric', minute: '2-digit' }).toUpperCase(), date = (t) => ist(t, { day: 'numeric', month: 'short', year: 'numeric' }), key = (t) => new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10);
  const dur = (ms) => { const m = Math.round(ms / 60e3); return m < 1 ? 'under 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
  /** Time on the site: visits of both sites at the same moment count once. */
  const total = (L) => { let sum = 0, end = 0; L.slice().sort((a, b) => a.in - b.in).forEach((x) => { const a = Math.max(x.in, end); if (x.out > a) { sum += x.out - a; end = x.out; } }); return sum; };
  /** One line for each person and day. */
  function byDay(rows) {
    const m = new Map(); rows.forEach((x) => { const k = `${key(x.in)}|${x.u}`, o = m.get(k); if (o) o.push(x); else m.set(k, [x]); });
    return [...m.entries()].map(([k, L]) => ({ k, u: L[0].u, n: L[0].n, first: Math.min(...L.map((x) => x.in)), last: Math.max(...L.map((x) => x.out)), on: L.some((x) => x.on), count: L.length, ms: total(L) })).sort((a, b) => (b.k.slice(0, 10)).localeCompare(a.k.slice(0, 10)) || b.last - a.last);
  }
  const SITE = { live: 'Render', mac: 'Mac' }, page = (p) => String(p || '').replace(/^#?\/?/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()) || 'Not known';
  const left = (x) => (x.on ? '<b style="color:#15803d">● Online now</b>' : esc(time(x.last || x.out)));
  async function mount(body) {
    const st = { days: 1, who: '', rows: [] }; let timer = 0;
    body.innerHTML = `<div class="card" style="padding:20px"><h2 style="margin:0 0 4px;font-size:20px">Site visits</h2><p class="dim" style="margin:0 0 14px">Who came, when they came and when they left. Times are right to about a minute. The last 30 days are kept, starting on 24 Dec 2026.</p>
      <div class="btn-row" style="align-items:center;flex-wrap:wrap"><select class="input" data-sv="days" aria-label="Days" style="width:auto"><option value="1">Today</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></select><select class="input" data-sv="who" aria-label="Person" style="width:auto"><option value="">Everyone</option></select><button type="button" class="btn small" data-sv="xlsx">⬇ Excel</button></div><div data-sv-out>${U.spinner('Loading visits…')}</div></div>`;
    const $ = (q) => body.querySelector(q), out = $('[data-sv-out]'), pick = () => st.rows.filter((x) => !st.who || x.u === st.who);
    const paint = () => {
      const names = new Map(st.rows.map((x) => [x.u, x.n])), sel = $('[data-sv="who"]'); if (st.who && !names.has(st.who)) st.who = ''; sel.innerHTML = `<option value="">Everyone (${names.size})</option>${[...names].sort((a, b) => a[1].localeCompare(b[1])).map(([u, n]) => `<option value="${esc(u)}"${u === st.who ? ' selected' : ''}>${esc(n)}</option>`).join('')}`;
      const L = pick(), D = byDay(L); if (!L.length) { out.innerHTML = '<p class="dim" style="margin-top:14px">No visit in these days. A visit is noted as soon as a user opens the site (admins are not noted).</p>'; return; }
      const many = st.days > 1;
      out.innerHTML = `<h3 style="margin:16px 0 8px">Each person${many ? ', day by day' : ' today'}</h3><div class="table-wrap"><table class="table"><thead><tr>${many ? '<th>Date</th>' : ''}<th>Name</th><th>First came</th><th>Last left</th><th>Visits</th><th>Time on the site</th></tr></thead><tbody>${D.slice(0, 400).map((x) => `<tr>${many ? `<td>${esc(date(x.first))}</td>` : ''}<td><b>${esc(x.n)}</b></td><td>${esc(time(x.first))}</td><td>${left(x)}</td><td>${x.count}</td><td>${esc(dur(x.ms))}</td></tr>`).join('')}</tbody></table></div>
        <h3 style="margin:18px 0 8px">Every visit</h3><div class="table-wrap" style="max-height:60vh;overflow:auto"><table class="table"><thead><tr>${many ? '<th>Date</th>' : ''}<th>Name</th><th>Came</th><th>Left</th><th>Stayed</th><th>Last page</th><th>Site</th></tr></thead><tbody>${L.slice(0, 500).map((x) => `<tr>${many ? `<td>${esc(date(x.in))}</td>` : ''}<td><b>${esc(x.n)}</b></td><td>${esc(time(x.in))}</td><td>${left(x)}${x.x ? '<small class="dim"> logged out</small>' : ''}</td><td>${esc(dur(x.out - x.in))}</td><td>${esc(page(x.p))}</td><td>${SITE[x.s] || ''}</td></tr>`).join('')}</tbody></table></div>${L.length > 500 ? `<p class="dim small">Showing 500 of ${L.length}; all are in the Excel.</p>` : ''}`;
    };
    const load = async () => { try { const r = await FF.auth.api(`/api/presence/visits?days=${st.days}`); if (!body.isConnected) return; st.rows = r.rows || []; paint(); } catch (e) { if (!st.rows.length) out.innerHTML = U.errorBox(e); } };
    body.querySelectorAll('select[data-sv]').forEach((s) => s.addEventListener('change', () => { if (s.dataset.sv === 'days') { st.days = Number(s.value); load(); } else { st.who = s.value; paint(); } }));
    $('[data-sv="xlsx"]').addEventListener('click', async () => {
      try { if (!FF.xlsx) await FF.lazy.inject('xlsx'); const L = pick(); await FF.xlsx.download(`site-visits-${U.stamp()}.xlsx`, [{ name: 'Each person', header: ['Date', 'Name', 'First came', 'Last left', 'Visits', 'Minutes on the site'], rows: byDay(L).map((x) => [date(x.first), x.n, time(x.first), x.on ? 'Online now' : time(x.last), x.count, Math.round(x.ms / 60e3)]) }, { name: 'Every visit', header: ['Date', 'Name', 'Came', 'Left', 'Minutes', 'Last page', 'Site'], rows: L.map((x) => [date(x.in), x.n, time(x.in), x.on ? 'Online now' : time(x.out), Math.round((x.out - x.in) / 60e3), page(x.p), SITE[x.s] || '']) }]); } catch (e) { U.toast(String(e.message || e), 'error'); }
    });
    await load(); timer = setInterval(() => { if (!out.isConnected) { clearInterval(timer); return; } if (!document.hidden) load(); }, 20e3);
  }
  FF.siteVisits = { mount, byDay, total, dur, time };
})(window.FF);
