/* v3.125.749 — Site refresh (mockups 3 · 4 · 8):
   3 — one round helper button bottom-right (assistant · robot · notifications · live status) instead of several bubbles.
   4 — Select / 3D / Compact / PDF move from the floating bottom bar into the header "⋯" menu (desktop).
   8 — sidebar: one short name per page (long line → tooltip), "Pinned" list on top from the pages opened most. */
(function (FF) {
  if (!FF || typeof document === 'undefined' || FF.siteRefresh) return;
  const D = document, H = D.documentElement;
  const LS = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private */ } } };
  H.classList.add('sr-on');
  // v3.125.940 — robot shows by default (new key so everyone gets it once); it takes the "?" button's corner
  if (LS.get('ff_hub_robot2', true)) H.classList.add('sr-robot');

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
    hub.innerHTML = '<span class="sr-hq" aria-hidden="true"><svg viewBox="0 0 32 32" width="30" height="30"><line x1="16" y1="3" x2="16" y2="8" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><circle cx="16" cy="3.2" r="2.2" fill="#fbbf24"/><rect x="5" y="8" width="22" height="17" rx="6" fill="#fff"/><circle cx="11.5" cy="16" r="2.6" fill="#1e3a8a"/><circle cx="20.5" cy="16" r="2.6" fill="#1e3a8a"/><path d="M12 21.2q4 2.4 8 0" stroke="#1e3a8a" stroke-width="1.8" fill="none" stroke-linecap="round"/><rect x="2" y="13" width="3" height="6" rx="1.5" fill="#93c5fd"/><rect x="27" y="13" width="3" height="6" rx="1.5" fill="#93c5fd"/></svg></span><b class="sr-hn" hidden>0</b>';
    menu = D.createElement('div'); menu.id = 'sr-hubm'; menu.hidden = true;
    D.body.append(hub, menu);
    const close = () => { menu.hidden = true; hub.setAttribute('aria-expanded', 'false'); hub.classList.remove('open'); };
    hub.addEventListener('click', (e) => { e.stopPropagation(); if (!menu.hidden) return close(); hubMenu(); menu.hidden = false; hub.setAttribute('aria-expanded', 'true'); hub.classList.add('open'); });
    menu.addEventListener('click', (e) => {
      e.stopPropagation();
      const a = e.target.closest('[data-a]'); if (!a) return;
      const act = a.dataset.a;
      if (act === 'x') return close();
      if (act === 'robot') { const on = !H.classList.contains('sr-robot'); H.classList.toggle('sr-robot', on); LS.set('ff_hub_robot2', on); hubMenu(); return; }
      close();
      if (act === 'bell') { const b = D.getElementById('notification-btn'); if (b) b.click(); return; }
      if (act === 'ask') {
        const fab = D.getElementById('ask-fab');
        if (fab) { H.classList.add('sr-askopen'); fab.click(); return; }
        H.classList.add('sr-robot'); LS.set('ff_hub_robot2', true);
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
      // v3.125.896 — the new look has its own starred Pinned list; don't show a second one above it
      if (H.classList.contains('ff-look3')) { const old = D.getElementById('sr-pins'); if (old) old.remove(); H.classList.add('sr-pinned'); return; }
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


  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => { try { return (Number(n) || 0).toLocaleString('en-IN'); } catch { return String(n); } };
  const route = () => (location.hash.match(/^#\/?([^?/]+)/) || [])[1] || 'home';
  const isAdmin = () => { try { return !!(FF.auth && FF.auth.isAdmin && FF.auth.isAdmin()); } catch { return false; } };
  const can = (k) => { try { return !!(FF.auth && FF.auth.can && FF.auth.can(k)); } catch { return false; } };

  // ── 5 · Home: 4 big numbers + sections that fold open ─────────
  const FOLD = 'ff_home_fold_v1';
  const HOME_SEC = { 'home-todo': ["Today's work", false], 'home-robot-feed': ['Robot updates', true], 'home-stats': ['Quick stats', true], 'home-gv-live': ['GV · today live', true], 'home-month': ['This month · KPI cards', true], 'home-overview': ['This month vs last month', true], 'home-stock': ['Stock · FF vs GV', true], 'home-stock-map': ['Stock mapping', true], 'home-freshness': ['Sheets — last data update', true] };
  let reqCache = { at: 0, n: null, old: 0, busy: false };
  async function pendingReq() {
    if (!can('tagRequest')) return null;
    if (Date.now() - reqCache.at < 5 * 60e3 || reqCache.busy) return reqCache;
    reqCache.busy = true;
    try { const d = await FF.auth.api('/api/tag-requests'); const pend = (d.requests || []).filter((r) => r.status === 'pending'); reqCache = { at: Date.now(), n: pend.length, old: pend.filter((r) => Date.now() - Date.parse(r.at || r.updatedAt || 0) > 864e5).length, busy: false }; } catch { reqCache.busy = false; }
    return reqCache;
  }
  async function homeKpis(root) {
    let box = D.getElementById('sr-kpis');
    const hero = root.querySelector(':scope > .home-hero');
    if (!hero) return;
    if (!box) { box = D.createElement('div'); box.id = 'sr-kpis'; box.innerHTML = '<div class="sr-k sk"></div><div class="sr-k sk"></div><div class="sr-k sk"></div><div class="sr-k sk"></div>'; }
    if (box.previousElementSibling !== hero) hero.after(box);
    let daily = [];
    try { daily = (FF.store && FF.store.get && FF.store.get('daily')) || []; if (!daily.length && FF.store && FF.store.need) daily = await FF.store.need('daily'); } catch { daily = []; }
    const U = FF.util || {};
    const now = new Date(), today = U.dateKey ? U.dateKey(now) : now.toISOString().slice(0, 10);
    const ym = U.reportYm ? U.reportYm() : today.slice(0, 7);
    const pm = new Date(now.getFullYear(), now.getMonth() - 1, 1), pym = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}`;
    const dom = Number(today.slice(8, 10));
    let ff = 0, gv = 0, mtd = 0, pmtd = 0;
    const sumKey = `${today}|${ym}|${(daily || []).length}`;   // v3.125.893 — add up the rows only when the data or the day changed
    if (homeKpis.sum && homeKpis.sumRef === daily && homeKpis.sumKey === sumKey) ({ ff, gv, mtd, pmtd } = homeKpis.sum);
    else {
      (daily || []).forEach((r) => { const n = Number(r.n) || 0; if (r.key === today) { if (r.channel === 'GV Partner') gv += n; else ff += n; } if (r.ym === ym) mtd += n; else if (r.ym === pym && Number(String(r.key || '').slice(8, 10)) <= dom) pmtd += n; });
      homeKpis.sum = { ff, gv, mtd, pmtd }; homeKpis.sumRef = daily; homeKpis.sumKey = sumKey;
    }
    let disp = homeKpis.disp || null; try { const c = !homeKpis.dAt || Date.now() - homeKpis.dAt > 5 * 60e3 ? (homeKpis.dAt = Date.now(), FF.smartCenter && FF.smartCenter.dispatchCounts ? await FF.smartCenter.dispatchCounts() : null) : null; if (c && c.gv && c.ff) disp = { hi: c.gv.direct.High + c.gv.tl.High + c.ff.direct.High + c.ff.tl.High, md: c.gv.direct.Medium + c.gv.tl.Medium + c.ff.direct.Medium + c.ff.tl.Medium }; if (!c) homeKpis.dAt = disp ? homeKpis.dAt : 0; homeKpis.disp = disp; } catch { /* keep last */ }
    const rq = await pendingReq();
    const g = pmtd ? Math.round((mtd - pmtd) * 100 / pmtd) : null;
    const card = (cls, label, val, sub, href) => `<${href ? `a href="${href}"` : 'div'} class="sr-k ${cls}"><span class="sr-kl">${label}</span><b class="sr-kv">${val}</b><small>${sub}</small></${href ? 'a' : 'div'}>`;
    if (!daily.length && !box.dataset.ok) return;   // keep skeleton — never flash 0 while data is coming
    box.dataset.ok = '1';
    const html = card('k1', 'Tags today', fmt(ff + gv), `FF ${fmt(ff)} · GV ${fmt(gv)}`, '#/tagIssued')
      + card('k2', 'This month', fmt(mtd), g === null ? 'month to date' : `<span class="${g >= 0 ? 'up' : 'dn'}">${g >= 0 ? '▲' : '▼'} ${Math.abs(g)}%</span> vs last month same days`, '#/tagIssued')
      + (rq && rq.n != null ? card('k3', 'Requests pending', fmt(rq.n), rq.old ? `${rq.old} waiting over 24 h` : rq.n ? 'waiting for approval' : 'all handled', '#/tagRequest') : card('k3', 'Requests pending', '—', 'no access', ''))
      + (disp ? card('k4', 'Dispatch due', fmt(disp.hi), `High priority · ${fmt(disp.md)} medium`, can('dispatchPlan') ? '#/dispatchPlan?reset=1&priority=High' : '') : card('k4', 'Dispatch due', '…', 'waiting for stock data', ''));
    if (box.__h !== html) { box.__h = html; box.innerHTML = html; }
  }
  function homeFold(root) {
    const st = LS.get(FOLD, {});
    Object.entries(HOME_SEC).forEach(([id, [title, defFold]]) => {
      const sec = D.getElementById(id); if (!sec || sec.parentNode !== root) return;
      let bar = sec.previousElementSibling && sec.previousElementSibling.classList.contains('sr-fbar') ? sec.previousElementSibling : null;
      const has = sec.offsetHeight > 0 || sec.dataset.srf === '1';
      if (!bar) { bar = D.createElement('button'); bar.type = 'button'; bar.className = 'sr-fbar'; bar.dataset.for = id; sec.before(bar); bar.onclick = () => { const f = sec.dataset.srf !== '1'; sec.dataset.srf = f ? '1' : '0'; const s2 = LS.get(FOLD, {}); s2[id] = f; LS.set(FOLD, s2); paintBar(); if (!f) window.dispatchEvent(new Event('resize')); }; }
      const folded = st[id] != null ? !!st[id] : defFold;
      if (!bar.dataset.init) { bar.dataset.init = '1'; sec.dataset.srf = folded ? '1' : '0'; }
      const h = sec.querySelector('h3, h2');
      const name = ((h ? h.textContent.replace(/\s+/g, ' ').trim() : '') || title).split(/ · | — | \(/)[0];
      const paintBar = () => { const f = sec.dataset.srf === '1'; bar.classList.toggle('open', !f); bar.setAttribute('aria-expanded', f ? 'false' : 'true'); const hh = `<span class="sr-fc">${f ? '▸' : '▾'}</span><b>${esc(name.slice(0, 70))}</b><span class="sr-fs">${f ? 'Open' : 'Close'}</span>`; if (bar.__h !== hh) { bar.__h = hh; bar.innerHTML = hh; } };
      const hid = !sec.firstElementChild && !sec.textContent.trim(); if (bar.hidden !== hid) bar.hidden = hid;   // v3.125.893 — no full HTML copy of the section on every pass
      paintBar();
    });
  }
  // ↩ v3.125.752 — Home and GV & FF Tag Issued are back to their earlier look (owner's choice): the 4-number strip,
  //   folding bars, compact class cards and table search are switched off on these two pages.
  const ORIGINAL = new Set(['home', 'tagIssued']);
  function home() {
    if (ORIGINAL.has('home')) return;
    if (route() !== 'home') return;
    const root = D.querySelector('#main .page-home'); if (!root) return;
    homeKpis(root).catch(() => {});
    homeFold(root);
  }

  // ── 6 · Tag Issued: class cards as a compact chip row ─────────
  function tagIssued() {
    H.classList.remove('sr-tix-compact');
    if (ORIGINAL.has('tagIssued')) return;
    if (route() !== 'tagIssued') return;
    const grid = D.querySelector('#main .tix-grid'); if (!grid) return;
    const compact = LS.get('ff_tix_compact', true);
    H.classList.toggle('sr-tix-compact', compact);
    if (!grid.previousElementSibling || !grid.previousElementSibling.classList.contains('sr-tixbar')) {
      const b = D.createElement('div'); b.className = 'sr-tixbar';
      b.innerHTML = '<button type="button" class="btn small" data-sr-tix>Show card details</button>';
      grid.before(b);
      b.querySelector('[data-sr-tix]').onclick = () => { const c = !H.classList.contains('sr-tix-compact'); H.classList.toggle('sr-tix-compact', c); LS.set('ff_tix_compact', c); paintT(); };
    }
    const paintT = () => { const btn = D.querySelector('[data-sr-tix]'); if (btn) { const t2 = H.classList.contains('sr-tix-compact') ? 'Show card details' : 'Compact cards'; if (btn.textContent !== t2) btn.textContent = t2; } };
    paintT();
  }

  // ── Master Search · commission shown in the profile header (the box below is hidden, its live value is mirrored) ──
  function mspCommission() {
    if (route() !== 'masterSearch') { H.classList.remove('sr-msp-com'); return; }
    const box = D.querySelector('.msp-in .msp-kpi.gvc-box'), hero = D.querySelector('.msp-in .msp-hero') || D.querySelector('.msp-in .opa');
    if (!box || !hero) { H.classList.remove('sr-msp-com'); return; }
    let slot = D.querySelector('.msp-in .opa-com') || hero.querySelector('.msp-hero-com');
    if (!slot) { slot = D.createElement('div'); slot.className = 'msp-hero-com'; slot.title = 'GV Master · latest commission (product ID)'; const act = hero.querySelector('.msp-hero-act'); if (act) hero.insertBefore(slot, act); else hero.appendChild(slot); }
    const html = box.innerHTML;
    if (slot.__h !== html) { slot.__h = html; slot.innerHTML = html; }
    H.classList.add('sr-msp-com');
  }

  // ── 11 · Master Search: horizontal "Last dispatch" strip, section headings, timeline (v3.125.781) ──
  function mspLayout() {
    if (route() !== 'masterSearch') return;
    const root = D.querySelector('.msp-in'); if (!root) return;
    const box = root.querySelector('.msp-kpi.msp-disp-box:not(.msp-kyc-box)');
    if (box) {
      const sub = box.querySelector('.msp-disp-sub'), tb = sub && sub.querySelector('table.dtb');
      if (sub && tb && !sub.querySelector('.dh-strip')) {
        const groups = []; let g = null;
        tb.querySelectorAll('tbody tr').forEach((tr) => {
          const dt = tr.querySelector('td.dt');
          if (dt) { g = { date: (dt.querySelector('b') || {}).textContent || '', ago: (dt.querySelector('small') || {}).textContent || '', rows: [], total: null }; groups.push(g); }
          if (!g) return;
          const tds = tr.querySelectorAll('td'); const cells = [...tds].filter((t) => !t.classList.contains('dt'));
          if (tr.classList.contains('t')) g.total = cells.map((c) => c.textContent.trim());
          else g.rows.push(cells.map((c) => c.cloneNode(true)));
        });
        if (groups.length) {
          const strip = D.createElement('div'); strip.className = 'dh-strip';
          groups.forEach((gr) => {
            const t = gr.total || (gr.rows.length === 1 ? ['Total', ...gr.rows[0].slice(1).map((c) => c.textContent.trim())] : []);
            const card = D.createElement('div'); card.className = 'dh-card';
            card.innerHTML = '<div class="dh-h"><b></b><small></small></div><div class="dh-th"><span>Class</span><span>Sent</span><span>Used</span><span>Left</span></div>';
            card.querySelector('.dh-h b').textContent = gr.date; card.querySelector('.dh-h small').textContent = gr.ago;
            gr.rows.forEach((cells) => { const row = D.createElement('div'); row.className = 'dh-r'; cells.forEach((c) => { const sp = D.createElement('span'); while (c.firstChild) sp.appendChild(c.firstChild); sp.className = c.className; row.appendChild(sp); }); card.appendChild(row); });
            if (t.length) { const f = D.createElement('div'); f.className = 'dh-r t'; ['Total', t[1], t[2], t[3]].forEach((v, k) => { const sp = D.createElement('span'); sp.className = ['', 'd', 'u', 'l'][k]; sp.textContent = v || ''; f.appendChild(sp); }); card.appendChild(f); }
            strip.appendChild(card);
          });
          sub.insertBefore(strip, sub.firstChild);
        }
      }
    }
    const grid = root.querySelector('.msp-kpis.msp-uni');
    if (grid && box && !grid.querySelector('.msp-sec-h')) {
      const h = D.createElement('div'); h.className = 'msp-sec-h'; h.innerHTML = '<i></i><b>Dispatch &amp; KYC</b><span>what was sent and how much is used</span>';
      grid.insertBefore(h, box);
    }
    const ex = root.querySelector('#msp-extras');
    if (ex && !ex.querySelector('.msp-sec-h') && ex.querySelector('.msp-ex-grid')) {
      const h = D.createElement('div'); h.className = 'msp-sec-h'; h.innerHTML = '<i></i><b>Records</b><span>address, requests, complaints and history</span>';
      ex.insertBefore(h, ex.firstChild);
    }
    const eg = root.querySelector('#msp-extras .msp-ex-grid');
    if (eg && !eg.querySelector('.msp-tl')) mspLive(root, eg, box);
    if (grid && !root.querySelector('.msp-more')) mspMore(root, grid);
  }
  /** ⋯ v3.125.799 — "More" row under the profile: copy summary, WhatsApp, copy link, print, open Tag Requests. */
  function mspMore(root, grid) {
    const row = D.createElement('div'); row.className = 'msp-more';
    row.innerHTML = '<b class="mm-h">⋯ More</b>'
      + '<button class="btn small" data-mm="copy">📋 Copy summary</button>'
      + '<button class="btn small" data-mm="wa">💬 WhatsApp</button>'
      + '<button class="btn small" data-mm="link">🔗 Copy link</button>'
      + '<button class="btn small" data-mm="print">🖨️ Print</button>'
      + '<button class="btn small" data-mm="req">🏷️ Tag Requests</button>';
    const summary = () => {
      const hp = new URLSearchParams((location.hash.split('?')[1]) || '');
      const head = [hp.get('q'), hp.get('id'), hp.get('ch') === 'gv' ? 'GV Partner' : (hp.get('ch') ? 'First Forward' : '')].filter(Boolean).join(' · ');
      const kp = [...root.querySelectorAll('.msp-kpis.msp-uni > .msp-kpi')].slice(0, 12).map((k) => {
        const l = (k.querySelector('.msp-kpi-l, .k-l, small, .lbl') || {}).textContent || '';
        const v = (k.querySelector('.msp-kpi-v, .k-v, b, strong') || {}).textContent || '';
        return (l || v) ? `• ${l.trim()}: ${v.trim()}`.replace(/\s+/g, ' ') : '';
      }).filter(Boolean);
      return [`🔎 ${head || document.title}`, ...kp, location.href].join('\n');
    };
    const copy = (t, msg) => { try { navigator.clipboard.writeText(t).then(() => FF.util.toast(msg, 'ok'), () => prompt('Copy:', t)); } catch { prompt('Copy:', t); } };
    row.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mm]'); if (!b) return;
      const a = b.dataset.mm;
      if (a === 'copy') copy(summary(), '📋 Summary copied');
      else if (a === 'wa') window.open(`https://wa.me/?text=${encodeURIComponent(summary().slice(0, 1800))}`, '_blank', 'noopener');
      else if (a === 'link') copy(location.href, '🔗 Link copied');
      else if (a === 'print') window.print();
      else if (a === 'req') location.hash = '#/tagRequest';
    });
    grid.parentNode.insertBefore(row, grid.nextSibling);
  }
  const keyOf = (v) => { const t = String(v || '').trim(); if (/^\d{4}-\d{2}-\d{2}/.test(t)) return t.slice(0, 10); const d = new Date(t); return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dayKey = (off) => { const d = new Date(); d.setDate(d.getDate() - off); return keyOf(d.toISOString().slice(0, 10)) || `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const escH = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  /** v3.125.785 / 999 — Master Search "Live activity": last 5 days as one full table. GV (admin): every field of the GV API answer, asked again
   *  every minute while it is on screen; otherwise the sheet rows. Dispatches and tag requests stand under their day. */
  const rs = (v) => (v === null || v === undefined || v === '' ? '' : `₹${fmt(v)}`);
  const ML_API = [['Time', (r) => FF.util.clock12(r.time) || r.time], ['Class', (r) => r.cls || r.cch || (/^\d+$/.test(r.vclass) ? `VC${r.vclass}` : r.vclass), 'cls'], ['VRN', (r) => r.vno, 'mono'], ['VRN check', (r) => r.vrnSt, 'st'], ['Barcode', (r) => r.sno, 'mono'], ['Tag ID', (r) => r.tag, 'mono'],
    ['Customer', (r) => r.name], ['Agent', (r) => r.agent, 'nm'], ['Agent ID', (r) => r.id], ['TL', (r) => r.supName], ['TL ID', (r) => r.supId], ['Amount', (r) => r.amount, 'rs'], ['Commission', (r) => r.commission, 'rs'], ['Commission status', (r) => r.cstatus, 'st'], ['Status', (r) => r.status, 'st'], ['Product ID', (r) => r.product, 'mono']];
  const ML_ROW = [['Time', (r) => FF.util.clock12(r[12])], ['Class', (r) => r[3], 'cls'], ['VRN', (r) => r[2], 'mono'], ['VRN type', (r) => r[5], 'st'], ['Barcode', (r) => r[11], 'mono'], ['Tag ID', (r) => r[1], 'mono'], ['Agent', (r) => r[7], 'nm'], ['Agent ID', (r) => r[8]], ['TL', (r) => r[9]], ['Type', (r) => r[4], 'st'], ['Status', (r) => r[6], 'st'], ['Channel', (r) => r[10]]];
  const mlTone = (v) => (/not paid|wrong|invalid|cancel|reject|fail/i.test(v) ? 'r' : /replace|pending|chassis|hold/i.test(v) ? 'a' : /paid|complete|valid|issued|active|success/i.test(v) ? 'g' : '');
  function mspLive(root, eg, box) {
    const pan = D.createElement('div'); pan.className = 'msp-ex-pan msp-tl msp-live';
    pan.innerHTML = '<div class="msp-tl-h ml-h"><div><b>Live activity</b><small>last 5 days · tags issued, dispatch and requests · newest first</small></div><span class="ml-n"></span><input class="ml-q" type="search" placeholder="Search VRN, barcode, customer…" aria-label="Search live activity"><button type="button" class="btn small ml-x-dl" disabled>⬇ Excel</button></div><div class="msp-live-body"><div class="msp-live-empty">Loading activity…</div></div>';
    eg.appendChild(pan);
    const from = dayKey(4), to = dayKey(0), ev = [], body = pan.querySelector('.msp-live-body'), qIn = pan.querySelector('.ml-q'), dl = pan.querySelector('.ml-x-dl');
    if (box) box.querySelectorAll('.dh-card').forEach((c) => { const k = keyOf(c.querySelector('.dh-h b').textContent); if (k >= from && k <= to) ev.push({ k, kind: 'disp', t: 'Stock dispatched', x: [...c.querySelectorAll('.dh-t i')].map((i) => i.textContent).join(' · ') }); });
    const req = eg.querySelector('.msp-ex-pan.req');
    if (req) req.querySelectorAll('tbody tr').forEach((tr) => { const tds = [...tr.querySelectorAll('td')].map((x) => x.textContent.trim()); const k = keyOf(tds[0]); if (k && k >= from && k <= to) ev.push({ k, kind: 'req', t: 'Tag request', x: tds.slice(1).join(' · ') }); });
    let rows = [], cols = ML_ROW, src = '', last = '';   // rows: { k: day, r: the source row }
    const dayTxt = (k) => new Date(`${k}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
    const cell = ([, get, kind], r) => {
      const v = get(r), t = String(v === null || v === undefined ? '' : v).trim();
      if (!t) return '<td class="ml-0">—</td>';
      if (kind === 'cls') return `<td><span class="ml-c c-${escH(t.replace(/\W/g, ''))}">${escH(t)}</span></td>`;
      if (kind === 'rs') return `<td class="ml-num">${rs(v)}</td>`;
      if (kind === 'st') return `<td><span class="ml-p ${mlTone(t)}">${escH(t)}</span></td>`;
      return `<td class="${kind === 'mono' ? 'ml-m' : kind === 'nm' ? 'ml-nm' : ''}">${escH(t)}</td>`;
    };
    const paint = () => {
      const terms = qIn.value.toLowerCase().split(/[,\s]+/).filter(Boolean);
      const hit = (t) => !terms.length || terms.every((x) => t.includes(x));
      const list = rows.filter((e) => hit(cols.map((c) => c[1](e.r)).join(' ').toLowerCase())), others = ev.filter((e) => hit(`${e.t} ${e.x}`.toLowerCase()));
      const days = [...new Set([...list, ...others].map((e) => e.k))].sort().reverse(), span = cols.length + 1;
      pan.querySelector('.ml-n').textContent = rows.length ? `${terms.length ? `${fmt(list.length)} of ` : ''}${fmt(rows.length)} tags${src ? ` · ${src}` : ''}` : '';
      dl.disabled = !rows.length;
      let html = '';
      if (!days.length) html = `<div class="msp-live-empty">${terms.length ? 'Nothing found' : 'No activity in the last 5 days'}</div>`;
      else {
        html = `<table class="ml-tb"><thead><tr><th>#</th>${cols.map((c) => `<th${c[2] === 'rs' ? ' class="ml-num"' : ''}>${escH(c[0])}</th>`).join('')}</tr></thead><tbody>`;
        for (const k of days) {
          const mine = list.filter((e) => e.k === k), sum = (n) => { const c = cols.find((x) => x[0] === n); return c ? mine.reduce((t, e) => t + (Number(c[1](e.r)) || 0), 0) : 0; };
          const amt = sum('Amount'), com = sum('Commission');
          html += `<tr class="ml-d"><td colspan="${span}"><div><b>${escH(dayTxt(k))}</b><span>${[mine.length ? `${fmt(mine.length)} tag${mine.length > 1 ? 's' : ''}` : '', amt ? `amount ${rs(amt)}` : '', com ? `commission ${rs(com)}` : ''].filter(Boolean).join(' · ')}</span></div></td></tr>`;
          others.filter((e) => e.k === k).forEach((e) => { html += `<tr class="ml-e ${e.kind}"><td>${e.kind === 'disp' ? '📦' : '🏷️'}</td><td colspan="${span - 1}"><div><b>${escH(e.t)}</b> ${escH(e.x)}</div></td></tr>`; });
          mine.forEach((e, i) => { html += `<tr><td class="ml-0">${i + 1}</td>${cols.map((c) => cell(c, e.r)).join('')}</tr>`; });
        }
        html += '</tbody></table>';
      }
      if (html !== last) { last = html; const x = body.scrollLeft, y = body.scrollTop; body.innerHTML = html; body.scrollLeft = x; body.scrollTop = y; }
    };
    qIn.addEventListener('input', paint);
    dl.addEventListener('click', () => {
      if (!FF.xlsx || !FF.xlsx.download || !rows.length) return;
      const who = String((root.querySelector('.opa-nm') || {}).textContent || 'agent').trim().replace(/[^\w-]+/g, '-').slice(0, 40);
      FF.xlsx.download(`live-activity-${who}-${to}.xlsx`, [{ name: 'Live activity', header: ['Date', ...cols.map((c) => c[0])], rows: rows.map((e) => [e.k, ...cols.map((c) => { const v = c[1](e.r); return v === null || v === undefined ? '' : v; })]) }]);
    });
    const K = FF.kpiDetail, card = [...root.querySelectorAll('[data-kpi]')].find((e) => /scope=mtd/.test(e.getAttribute('data-kpi') || ''));
    let spec = null; try { spec = K && card ? K.specFrom(card) : null; } catch { /* no rows below */ }
    if (!spec) { paint(); return; }
    spec.scope = 'range'; spec.from = from; spec.to = to; delete spec.ym; delete spec.cls; delete spec.f;
    const who = [spec.agentId, spec.tlId, ...(spec.agentId || spec.tlId ? [] : [spec.agent, spec.tl])].map((x) => String(x || '').trim()).filter(Boolean);
    const admin = () => { try { return !!FF.auth.isAdmin(); } catch { return false; } };
    const fromApi = async () => {
      if (spec.src !== 'gv' || !who.length || !admin()) return false;
      const d = await FF.auth.api(`/api/gv-api-report?from=${from}&to=${to}&who=${encodeURIComponent(who.join('|'))}`);
      if (!d || d.ok === false || !Array.isArray(d.rows) || (!d.rows.length && (d.errors || []).length)) return false;
      const extra = [...new Set(d.rows.flatMap((r) => Object.keys(r.ex || {})))].map((n) => [n.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()), (r) => { const v = (r.ex || {})[n]; return v && typeof v === 'object' ? JSON.stringify(v) : v; }]);
      cols = ML_API.concat(extra); src = 'GV API';
      rows = d.rows.map((r) => ({ k: r.day, r })).sort((a, b) => (a.r.added < b.r.added ? 1 : a.r.added > b.r.added ? -1 : 0));
      return true;
    };
    const fromSheet = async () => {
      const got = (await K.rawRowsFor(spec, { from, to })) || [];
      cols = ML_ROW; src = 'sheet';
      rows = got.map((r) => ({ k: keyOf(r[0]), r })).filter((e) => e.k >= from && e.k <= to).sort((a, b) => (a.k < b.k ? 1 : a.k > b.k ? -1 : String(b.r[12] || '').padStart(8, '0').localeCompare(String(a.r[12] || '').padStart(8, '0'))));
    };
    (async () => {
      let api = false; try { api = await fromApi(); } catch { /* sheet below */ }
      if (!api) { try { await fromSheet(); } catch { /* dispatches and requests only */ } }
      if (pan.isConnected) paint();
      if (!api) return;
      const t = setInterval(async () => {
        if (!pan.isConnected) { clearInterval(t); return; }
        if (D.hidden || !pan.offsetParent) return;
        try { if (await fromApi() && pan.isConnected) paint(); } catch { /* the next minute */ }
      }, 60e3);
    })();
  }

  // ── 9 · same instant search on every table ─────────────────────
  function tableSearch() {
    if (ORIGINAL.has(route())) return;
    D.querySelectorAll('#main .table-tools').forEach((tb) => {
      if (tb.querySelector('.sr-tf')) return;
      const wrap = tb.closest('.table-wrap'); const table = wrap && wrap.querySelector('table'); if (!table || !table.tBodies[0]) return;
      const box = D.createElement('label'); box.className = 'sr-tf';
      box.innerHTML = '<span aria-hidden="true">🔍</span><input type="search" placeholder="Search this table (comma for many)" aria-label="Search this table"><em></em>';
      const note = tb.querySelector('.table-tools-title');
      if (note) note.after(box); else tb.prepend(box);
      const inp = box.querySelector('input'), cnt = box.querySelector('em');
      let t = 0;
      const run = () => {
        const terms = inp.value.split(/[,\n]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
        const rows = [...table.tBodies[0].rows]; let n = 0;
        rows.forEach((r) => {
          if (!terms.length) { r.style.removeProperty('display'); if (r.dataset.srUnh) { r.hidden = true; delete r.dataset.srUnh; } return; }
          const txt = r.__srT || (r.__srT = (r.textContent || '').toLowerCase());
          const ok = terms.some((x) => txt.includes(x));
          if (ok) { n++; r.style.removeProperty('display'); if (r.hidden) { r.hidden = false; r.dataset.srUnh = '1'; } } else r.style.display = 'none';
        });
        cnt.textContent = terms.length ? `${fmt(n)} of ${fmt(rows.length)}` : '';
        box.classList.toggle('on', !!terms.length);
      };
      inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 80); });
      new MutationObserver(() => { table.tBodies[0] && [...table.tBodies[0].rows].forEach((r) => { delete r.__srT; }); if (inp.value.trim()) run(); }).observe(table.tBodies[0], { childList: true });
    });
  }

  // ── 10 · agent quick panel (admins) ───────────────────────────
  const HOOK = 'a[href*="masterSearch?q="],[data-agent],[data-tl],[data-ms-tl-name],[data-mp-agent],[data-hc-name]';
  let panel = null;
  function addrOf(d) {
    try {
      const all = JSON.parse(localStorage.getItem('ff_ab_all_v1') || 'null'); if (!all || !all.rows) return null;
      const id = String(d.id || '').toUpperCase(), nm = String(d.name || '').toLowerCase().trim();
      return all.rows.find((r) => id && String(r.id || '').toUpperCase() === id) || all.rows.find((r) => nm && String(r.name || '').toLowerCase().trim() === nm && (r.channel || 'ff') === d.ch) || null;
    } catch { return null; }
  }
  function closePanel() { if (panel) { panel.classList.remove('on'); setTimeout(() => { if (panel && !panel.classList.contains('on')) panel.hidden = true; }, 250); } }
  async function openPanel(h, href) {
    if (!panel) {
      panel = D.createElement('div'); panel.id = 'sr-ap'; panel.hidden = true;
      panel.innerHTML = '<div class="sr-apb" data-x></div><aside class="sr-aps" role="dialog" aria-label="Agent quick profile"></aside>';
      D.body.appendChild(panel);
      panel.addEventListener('click', (e) => { if (e.target.closest('[data-x]')) closePanel(); });
      D.addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel && !panel.hidden) closePanel(); });
      window.addEventListener('hashchange', () => { if (panel && !panel.hidden) closePanel(); });
    }
    const side = panel.querySelector('.sr-aps');
    side.innerHTML = `<div class="sr-aph"><span class="sr-apa">⏳</span><div><b>${esc(h.name)}</b><small>Loading profile…</small></div><button type="button" class="sr-apx" data-x aria-label="Close">✕</button></div><div class="sr-sk"></div><div class="sr-sk"></div><div class="sr-sk"></div>`;
    panel.hidden = false; void panel.offsetWidth; panel.classList.add('on');
    const fail = () => { closePanel(); if (href) location.hash = href.replace(/^.*#/, '#'); };
    try {
      if ((!FF.masterProfile || !FF.masterSearch) && FF.lazy && FF.lazy.ensure) await FF.lazy.ensure('masterSearch');
      const HC = FF.hoverCard; if (!HC || !HC._resolve) return fail();
      let person = HC._resolve(h);
      if (!person && FF.masterSearch && FF.masterSearch.buildLight) { try { await FF.masterSearch.buildLight(); } catch { /* below */ } person = HC._resolve(h); }
      if (!person) return fail();
      let pr = null; const MP = FF.masterProfile;
      try { pr = (MP.buildNow && MP.buildNow(person)) || (MP.quick && MP.quick(person)); } catch { pr = null; }
      if ((!pr || !pr.totals) && MP.build) pr = await MP.build(person);
      if (!pr || !pr.totals) return fail();
      const d = HC._data(person, pr);
      const ad = addrOf(d);
      const mob = String((ad && ad.mobile) || pr.mobile || '').replace(/\D/g, '').slice(-10);
      const VC = { VC4: '#2563eb', VC5: '#f97316', VC6: '#eab308', VC7: '#16a34a', VC12: '#e0458a', VC15: '#64748b', VC16: '#1f2937', VC20: '#0d9488' };
      const keys = Object.keys(VC).filter((k) => d.cls[k] > 0), max = Math.max(1, ...keys.map((k) => d.cls[k]));
      const g = d.growth;
      const ini = String(d.name).split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
      const full = href || `#/masterSearch?q=${encodeURIComponent(d.name)}${d.id ? `&id=${encodeURIComponent(d.id)}` : ''}&ch=${d.ch}`;
      side.innerHTML = `<div class="sr-aph ${d.ch}"><span class="sr-apa">${esc(ini)}</span><div><b>${esc(d.name)}</b><small>${d.ch === 'gv' ? 'GV' : 'FF'} ${d.isTl ? 'TL' : 'agent'}${d.id ? ` · ${esc(d.id)}` : ''}${!d.isTl && d.tlName ? ` · TL ${esc(d.tlName)}` : ''}</small></div><button type="button" class="sr-apx" data-x aria-label="Close">✕</button></div>
        <div class="sr-apc"><span class="${d.cur > 0 ? 'ok' : 'off'}">${d.cur > 0 ? 'Active this month' : 'No tags this month'}</span>${ad && ad.pincode ? `<span>📍 ${esc(ad.pincode)}</span>` : ''}${d.isTl ? `<span>👥 ${fmt(d.agents)} agents · ${fmt(d.activeAgents)} active</span>` : ''}</div>
        <div class="sr-apk"><div><b>${fmt(d.cur)}</b><small>This month</small></div><div><b>${fmt(d.last)}</b><small>Last month</small></div><div class="${g === null ? '' : g >= 0 ? 'up' : 'dn'}"><b>${g === null ? '—' : `${g >= 0 ? '+' : '−'}${Math.abs(Math.round(g))}%`}</b><small>Growth</small></div><div class="st"><b>${fmt(d.stock)}</b><small>Stock${d.stockDays !== null ? ` · ~${fmt(d.stockDays)} d` : ''}</small></div></div>
        <div class="sr-aps-t">Stock by class</div>
        ${keys.length ? `<div class="sr-apcls">${keys.map((k) => `<div><span>${k}</span><i><em style="width:${Math.max(6, Math.round(d.cls[k] * 100 / max))}%;background:${VC[k]}"></em></i><b>${fmt(d.cls[k])}</b></div>`).join('')}</div>` : '<p class="sr-apn">No class-wise stock.</p>'}
        <div class="sr-aps-t">Address</div>
        ${ad ? `<div class="sr-apad"><b>${esc(ad.name || d.name)}</b><br>${esc(ad.mobile || '')}<br>${esc(ad.address || '')} ${esc(ad.pincode || '')}</div>` : '<p class="sr-apn">No address saved yet.</p>'}
        <div class="sr-aps-t">Speed</div><p class="sr-apn">⚡ ${d.rate ? Math.round(d.rate * 10) / 10 : 0} tags a day${d.stockDays !== null ? ` · stock lasts about ${fmt(d.stockDays)} days` : ''}</p>
        <div class="sr-apact">${mob.length === 10 ? `<a class="btn sr-wa" href="https://wa.me/91${mob}" target="_blank" rel="noopener">WhatsApp</a><a class="btn" href="tel:${mob}">Call</a>` : ''}<a class="btn" href="#/tagRequest">Tag request</a><a class="btn sr-pri" href="${esc(full)}">Open full profile</a></div>`;
    } catch { fail(); }
  }
  D.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    if (!isAdmin() || !e.target.closest) return;
    const el = e.target.closest(HOOK);
    if (!el || !el.closest('#main') || el.closest('#sr-ap, .hc-card, input, textarea, select, button:not([data-agent]):not([data-tl])')) return;
    if (/^#\/?masterSearch/.test(location.hash)) return;   // on Master Search itself names open the full profile as before
    let h = null; const href = el.matches('a') ? el.getAttribute('href') : '';
    if (href && /masterSearch\?q=/.test(href)) { try { const q = new URLSearchParams(href.split('?')[1] || ''); h = { name: q.get('q') || '', id: q.get('id') || '', ch: q.get('ch') || '', k: q.get('k') || '' }; } catch { h = null; } }
    if (!h) { const nm = el.getAttribute('data-hc-name') || el.getAttribute('data-ms-tl-name') || el.getAttribute('data-tl') || el.getAttribute('data-agent') || el.getAttribute('data-mp-agent') || el.textContent; h = { name: String(nm || '').trim(), id: el.getAttribute('data-hc-id') || el.getAttribute('data-ms-tl-id') || '', ch: el.getAttribute('data-ms-tl-ch') || '', k: el.matches('[data-tl],[data-ms-tl-name]') ? 'tl' : '' }; }
    if (!h || !h.name || h.name.length > 60 || /^\d+$/.test(h.name)) return;
    e.preventDefault(); e.stopPropagation();
    openPanel(h, href);
  }, true);
  // ── speed · open-ahead: resting the mouse on a sidebar link (or touching it) starts loading that page's code ──
  const pre = new Set();
  function preload(a) {
    const r = a && (a.dataset.page || ((a.getAttribute('href') || '').match(/^#\/?([^?/]+)/) || [])[1]);
    if (!r || pre.has(r) || r === route()) return;
    pre.add(r);
    try { if (FF.lazy && FF.lazy.ensure) FF.lazy.ensure(r).catch(() => {}); } catch { /* optional */ }
  }
  let preT = 0;
  D.addEventListener('mouseover', (e) => { const a = e.target.closest && e.target.closest('#sidebar a[href^="#/"], #sr-pins a'); if (!a) return; clearTimeout(preT); preT = setTimeout(() => preload(a), 90); }, { passive: true });
  D.addEventListener('touchstart', (e) => { const a = e.target.closest && e.target.closest('#sidebar a[href^="#/"], #sr-pins a, .mobile-nav a'); if (a) preload(a); }, { passive: true });

  FF.agentPanel = { open: (name, o) => openPanel({ name, id: '', ch: '', k: '', ...(o || {}) }, '') };

  function tick() { moveDock(); buildHub(); sidebar(); watchNav(); home(); tagIssued(); tableSearch(); mspCommission(); mspLayout(); }
  function boot() {
    tick(); countVisit();
    [600, 1500, 3000, 6000, 10000, 20000].forEach((ms) => setTimeout(tick, ms));   // v3.125.893 — 6 passes instead of 20 back-to-back in the first 20 s
    window.addEventListener('hashchange', () => { countVisit(); setTimeout(tick, 300); });
    const main = D.getElementById('main');
    if (main) new MutationObserver((ms) => { if (!ms.some((m) => Array.prototype.some.call(m.addedNodes, (n) => n.nodeType === 1))) return; clearTimeout(boot.t); boot.t = setTimeout(() => { home(); tagIssued(); tableSearch(); mspCommission(); mspLayout(); }, 250); }).observe(main, { childList: true, subtree: true });
    setInterval(() => { if (route() === 'home' && !D.hidden) home(); }, 60e3);
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
  FF.siteRefresh = { tick };
})(window.FF = window.FF || {});
