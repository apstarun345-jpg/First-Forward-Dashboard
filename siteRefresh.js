/* v3.125.749 — Site refresh (mockups 3 · 4 · 8):
   3 — one round helper button bottom-right (assistant · robot · notifications · live status) instead of several bubbles.
   4 — Select / 3D / Compact / PDF move from the floating bottom bar into the header "⋯" menu (desktop).
   8 — sidebar: one short name per page (long line → tooltip), "Pinned" list on top from the pages opened most. */
(function (FF) {
  if (!FF || typeof document === 'undefined' || FF.siteRefresh) return;
  const D = document, H = D.documentElement;
  const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
  H.classList.add('sr-on');
  if (LS.get('ff_hub_robot', false)) H.classList.add('sr-robot');

  // ── 4 · page tools into the ⋯ menu ─────────────────────────────
  function moveDock() {
    const dock = D.getElementById('ux-dock'), pop = D.getElementById('top-more-pop');
    if (!dock || !pop || H.classList.contains('mobile-ui')) return false;
    if (dock.parentNode === pop) return true;
    let box = D.getElementById('sr-tools');
    if (!box) { box = D.createElement('div'); box.id = 'sr-tools'; box.innerHTML = '<small class="sr-tl">Page tools</small>'; pop.prepend(box); }
    box.appendChild(dock);
    return true;
  }

  // ── 3 · helper hub ────────────────────────────────────────────
  let hub = null, menu = null;
  const txt = (sel) => { const e = D.querySelector(sel); return e ? (e.textContent || '').trim() : ''; };
  function hubMenu() {
    const n = Number(txt('#notification-count')) || 0;
    const st = txt('.sheet-status-badge') || 'Data ready';
    const ok = !/⏳|wait|loading/i.test(st);
    const robot = H.classList.contains('sr-robot');
    menu.innerHTML = `<div class="sr-mh"><b>Help &amp; updates</b><button type="button" class="sr-x" data-a="x" aria-label="Close">✕</button></div>
      <button type="button" class="sr-mi" data-a="ask"><span>💬</span><span><b>Ask the assistant</b><small>Agents, stock, targets</small></span></button>
      <button type="button" class="sr-mi" data-a="bell"><span>🔔</span><span><b>Notifications</b><small>${n ? `${n} new` : 'All caught up'}</small></span>${n ? `<i class="sr-n">${n > 99 ? '99+' : n}</i>` : ''}</button>
      <button type="button" class="sr-mi" data-a="robot"><span>🤖</span><span><b>Robot helper</b><small>${robot ? 'Showing · tap to hide' : 'Hidden · tap to show'}</small></span><i class="sr-sw${robot ? ' on' : ''}"></i></button>
      <div class="sr-mi sr-st"><span>⚡</span><span><b>Live status</b><small>${st.replace(/^✓\s*/, '')}</small></span><i class="${ok ? 'sr-ok' : 'sr-wait'}">${ok ? 'OK' : '…'}</i></div>`;
  }
  function hubCount() {
    if (!hub) return;
    const n = Number(txt('#notification-count')) || 0;
    const b = hub.querySelector('.sr-hn'); b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n);
  }
  function buildHub() {
    if (hub || !D.body) return;
    hub = D.createElement('button'); hub.type = 'button'; hub.id = 'sr-hub'; hub.setAttribute('aria-label', 'Help and updates'); hub.setAttribute('aria-expanded', 'false');
    hub.innerHTML = '<span class="sr-hq">?</span><b class="sr-hn" hidden>0</b>';
    menu = D.createElement('div'); menu.id = 'sr-hubm'; menu.hidden = true;
    D.body.append(hub, menu);
    const close = () => { menu.hidden = true; hub.setAttribute('aria-expanded', 'false'); hub.classList.remove('open'); };
    hub.addEventListener('click', (e) => { e.stopPropagation(); if (!menu.hidden) return close(); hubMenu(); menu.hidden = false; hub.setAttribute('aria-expanded', 'true'); hub.classList.add('open'); });
    menu.addEventListener('click', (e) => {
      e.stopPropagation();
      const a = e.target.closest('[data-a]'); if (!a) return;
      const act = a.dataset.a;
      if (act === 'x') return close();
      if (act === 'robot') { const on = !H.classList.contains('sr-robot'); H.classList.toggle('sr-robot', on); LS.set('ff_hub_robot', on); hubMenu(); return; }
      close();
      if (act === 'bell') { const b = D.getElementById('notification-btn'); if (b) b.click(); return; }
      if (act === 'ask') {
        const fab = D.getElementById('ask-fab');
        if (fab) { H.classList.add('sr-askopen'); fab.click(); return; }
        H.classList.add('sr-robot'); LS.set('ff_hub_robot', true);
        const m = D.querySelector('#ff-mascot .mc-body, #ff-mascot'); if (m) m.click();
      }
    });
    D.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) close(); });
    D.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) close(); });
    const nc = D.getElementById('notification-count');
    if (nc) new MutationObserver(hubCount).observe(nc, { childList: true, characterData: true, subtree: true, attributes: true });
    hubCount();
  }

  // ── 8 · sidebar: short names + pinned ─────────────────────────
  const VISITS = 'ff_nav_visits_v1', PINS = 'ff_nav_pins_v1';
  const routeOf = (a) => { const h = a.getAttribute('href') || ''; const m = h.match(/^#\/?([^?]+)/); return m ? m[1] : ''; };
  function countVisit() {
    const r = (location.hash.match(/^#\/?([^?]+)/) || [])[1]; if (!r || /login|auth/.test(r)) return;
    const v = LS.get(VISITS, {}); v[r] = (v[r] || 0) + 1; LS.set(VISITS, v);
  }
  let pinBusy = false;
  const curRoute = () => (location.hash.match(/^#\/?([^?/]+)/) || [])[1] || 'home';
  function sidebar() {
    const nav = D.getElementById('nav'); if (!nav || pinBusy) return;
    pinBusy = true;
    try {
      const byRoute = new Map();
      nav.querySelectorAll('a.nav-item[data-page]').forEach((a) => {
        const r = a.dataset.page; if (!r || r === 'sheet') return;
        const sm = a.querySelector('.nav-text small');
        if (sm && !sm.dataset.sr) {
          sm.dataset.sr = '1';
          const desc = [...sm.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').trim();
          if (desc && !a.title) a.title = desc;
          const extra = [...sm.children];          // badges stay visible, next to the name
          if (extra.length) { const w = D.createElement('span'); w.className = 'sr-nb'; extra.forEach((x) => w.appendChild(x)); a.querySelector('.nav-text').appendChild(w); }
          sm.classList.add('sr-hide-sub');
        }
        if (!byRoute.has(r)) byRoute.set(r, a);
      });
      if (!byRoute.size) return;
      const v = LS.get(VISITS, {});
      let pins = LS.get(PINS, null);
      if (!Array.isArray(pins)) {
        pins = Object.entries(v).sort((a, b) => b[1] - a[1]).map(([k]) => k).filter((k) => byRoute.has(k)).slice(0, 5);
        ['home', 'addressBook', 'tagIssued', 'tagRequest', 'masterSearch'].forEach((k) => { if (pins.length < 5 && byRoute.has(k) && !pins.includes(k)) pins.push(k); });
      }
      pins = pins.filter((k) => byRoute.has(k)).slice(0, 5);
      const cur = curRoute();
      const sig = pins.join(',') + '|' + cur + '|' + pins.map((r) => (byRoute.get(r).querySelector('.sr-nb') || {}).textContent || '').join(',');
      let box = D.getElementById('sr-pins');
      if (box && box.dataset.sig === sig && box.nextElementSibling === nav) return;
      if (!box) box = D.createElement('div');
      box.id = 'sr-pins';
      if (box.nextElementSibling !== nav) nav.parentNode.insertBefore(box, nav);
      box.dataset.sig = sig;
      H.classList.add('sr-pinned');
      box.innerHTML = `<div class="sr-ph"><span>📌 Pinned</span><button type="button" class="sr-pe" title="Pin or unpin the page you are on">${pins.includes(cur) ? '− Unpin' : '+ Pin this'}</button></div>` + pins.map((r) => {
        const a = byRoute.get(r);
        const name = ((a.querySelector('.nav-text b') || a).textContent || r).trim();
        const ico = a.querySelector('.nav-ico');
        const nb = a.querySelector('.sr-nb');
        return `<a href="${a.getAttribute('href')}" class="sr-pin${r === cur ? ' on' : ''}" title="${(a.title || name).replace(/"/g, '&quot;')}"><span class="sr-pi">${ico ? ico.innerHTML : '•'}</span><span class="sr-pn">${name.replace(/</g, '&lt;')}</span>${nb && nb.textContent.trim() ? `<span class="sr-pb">${nb.innerHTML}</span>` : ''}</a>`;
      }).join('');
      box.querySelector('.sr-pe').onclick = (e) => {
        e.preventDefault(); e.stopPropagation();
        let p = LS.get(PINS, null); if (!Array.isArray(p)) p = pins.slice();
        p = p.includes(cur) ? p.filter((x) => x !== cur) : [cur, ...p.filter((x) => x !== cur)].slice(0, 5);
        LS.set(PINS, p); box.dataset.sig = ''; pinBusy = false; sidebar();
      };
    } catch { /* sidebar layout differs — leave it */ } finally { pinBusy = false; }
  }
  let navObs = null;
  function watchNav() { const nav = D.getElementById('nav'); if (!nav || navObs) return; navObs = new MutationObserver(() => { clearTimeout(watchNav.t); watchNav.t = setTimeout(sidebar, 120); }); navObs.observe(nav, { childList: true, subtree: true }); }

  function tick() { moveDock(); buildHub(); sidebar(); watchNav(); }
  function boot() {
    tick(); countVisit();
    let n = 0; const iv = setInterval(() => { tick(); if (++n > 20) clearInterval(iv); }, 1000);
    window.addEventListener('hashchange', () => { countVisit(); setTimeout(tick, 300); });
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
  FF.siteRefresh = { tick };
})(window.FF = window.FF || {});
