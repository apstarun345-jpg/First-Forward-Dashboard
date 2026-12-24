/* Instant refresh: the page you see is remembered when it is refreshed (this tab only, visible part only) and shown again
   before anything else runs. The real page is built underneath and takes over once it is complete, at the same place.
   Kept in sessionStorage: gone when the tab is closed, on logout, for another user, on another page or after 30 minutes. */
(() => {
  'use strict';
  const D = document, H = D.documentElement, W = window, KEY = 'ff_instant_v1', MAX = 3e6, AGE = 30 * 60e3;
  const G = W.FF_GHOST = { active: false, ready() {}, drop() {}, save, shownAt: 0, goneAt: 0 };
  if (W.top !== W) return;
  const get = () => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const forget = () => { try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ } };
  const me = () => { try { const c = JSON.parse(localStorage.getItem('ff_me_cache_v1') || 'null'); return c && c.me && c.me.user && Date.now() - Number(c.at || 0) < 12 * 3600e3 ? String(c.me.user.username) : ''; } catch { return ''; } };
  const PASSING = /lock|modal|drag|open|skip|busy|press|route|exit|ghost|calm/i;

  // ---- show ----
  try {
    const s = get(), who = me();
    if (s && who && s.user === who && s.hash === location.hash && Date.now() - s.at < AGE && Math.abs(s.w - W.innerWidth) < 3 && !/[?&](login|embed)\b/.test(location.search) && !H.classList.contains('skip-workspace-boot')) show(s);
    else if (s && s.user !== who) forget();
  } catch (err) { G.drop(); console.warn('instant refresh', err && err.message); }

  function show(s) {
    for (const c of s.cls) if (!PASSING.test(c)) H.classList.add(c);
    for (const [k, v] of s.attrs) if (!H.hasAttribute(k)) H.setAttribute(k, v);
    const css = D.createElement('style');
    css.textContent = 'html.ff-ghosting>body:not(.ff-ghost)>#app-boot{display:none!important}'
      + 'body.ff-ghost{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;height:100dvh!important;margin:0!important;overflow:hidden!important;overflow-anchor:none!important;scroll-behavior:auto!important;z-index:2147482000!important;pointer-events:none!important;opacity:1!important;visibility:visible!important}'
      + 'body.ff-ghost *,body.ff-ghost *::before,body.ff-ghost *::after{animation-duration:.001s!important;animation-delay:-1s!important;animation-iteration-count:1!important;transition:none!important}'
      + 'html.ff-calm-start>body:not(.ff-ghost) #main *{animation-duration:.001s!important;animation-delay:-1s!important;animation-iteration-count:1!important;transition:none!important}';
    // a second <body>, after the real one: every page style fits, and look-ups by id find the real page first
    const g = D.createElement('body'); g.className = s.body + ' ff-ghost'; g.setAttribute('aria-hidden', 'true'); g.inert = true;
    if (s.bg) g.style.backgroundColor = s.bg;
    g.innerHTML = (s.css ? `<style>${s.css.replace(/<\/style/gi, '')}</style>` : '') + s.html;   // styles that page modules had added
    H.classList.add('ff-ghosting', 'ff-calm-start'); D.head.appendChild(css); H.appendChild(g);
    const box = g.querySelector('.content'); if (box) box.style.paddingBottom = '100vh';   // the part below was left out: room to scroll
    g.scrollTop = s.y; requestAnimationFrame(() => { if (g.isConnected) g.scrollTop = s.y; });
    for (const e of g.querySelectorAll('[data-gs]')) { const [t, l] = e.dataset.gs.split(','); e.scrollTop = +t; e.scrollLeft = +l; }
    if (s.title) D.title = s.title;
    G.active = true; G.shownAt = performance.now();
    let isReady = false, touched = false, timer = 0;
    const EV = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    const onUse = (e) => {
      if (isReady) { G.drop(); touched = true; return; }
      if (e && e.type === 'wheel') { if (!(e.target && e.target.closest && e.target.closest('#sidebar'))) { g.scrollTop += e.deltaMode === 1 ? e.deltaY * 32 : e.deltaY; s.y = Math.round(g.scrollTop); } return; }   // the remembered page scrolls, the real one follows
      touched = true;
    };
    const onRoute = () => { if (location.hash !== s.hash) { touched = true; G.drop(); } };   // another page was opened: show it at once
    W.addEventListener('hashchange', onRoute);
    EV.forEach((n) => W.addEventListener(n, onUse, { capture: true, passive: true }));
    const place = () => { if (!touched && Math.abs(W.scrollY - s.y) > 1) W.scrollTo({ top: s.y, behavior: 'instant' }); };
    G.drop = () => {
      if (!G.active) return; G.active = false; clearTimeout(timer); clearTimeout(cap);
      place(); g.remove(); H.classList.remove('ff-ghosting'); setTimeout(() => { css.remove(); H.classList.remove('ff-calm-start'); }, 2500);   // no entrance effects right after the swap
      G.goneAt = performance.now();
      EV.forEach((n) => W.removeEventListener(n, onUse, { capture: true })); W.removeEventListener('hashchange', onRoute);
      if (s.y > 0) for (const ms of [120, 500, 1200]) setTimeout(() => { if (!touched) place(); }, ms);
      if (s.y > 0) ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((n) => W.addEventListener(n, () => { touched = true; }, { once: true, capture: true, passive: true }));
    };
    const cap = setTimeout(() => G.drop(), 9000);
    const topN = (b) => b ? [...b.querySelectorAll('.topbar .top-actions > *, .topbar > *')].filter((e) => e.offsetWidth).length : 0;
    G.ready = () => {
      if (isReady || !G.active) return; isReady = true;
      if (touched) { G.drop(); return; }
      const t0 = performance.now(), want = topN(g); let last = '', same = 0;
      const look = () => {
        if (!G.active) return;
        const m = D.getElementById('main'); place();
        const now = `${m ? m.scrollHeight : 0}|${m ? m.getElementsByTagName('*').length : 0}`;
        same = now === last ? same + 1 : 0; last = now;
        const waiting = !m || m.textContent.trim().length < 40 || m.querySelector('.page-loader,.page-snap,[class*="skel"],.spinner');
        if ((!waiting && same >= 3 && topN(D.body) >= want) || performance.now() - t0 > 2600) { G.drop(); return; }
        timer = setTimeout(look, 60);
      };
      look();
    };
  }

  // ---- remember ----
  let cssIds = null;
  const own = new Set([...D.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.href)), late = new Map();   // late: stylesheets that page modules loaded later
  const rulesOf = (sheet) => { try { return [...sheet.cssRules].map((r) => r.cssText).join('\n'); } catch { return ''; } };
  function readLate() { for (const l of D.querySelectorAll('link[rel="stylesheet"]')) if (!own.has(l.href) && !late.has(l.href) && l.sheet) late.set(l.href, rulesOf(l.sheet).replace(/url\("(?!data:|\/|https?:)/g, 'url("/')); }
  function readIds() {   // ids that a stylesheet uses must stay in the copy
    const out = new Set();
    const walk = (rules) => { for (const r of rules) { if (r.selectorText) { const m = r.selectorText.match(/#[A-Za-z][\w-]*/g); if (m) m.forEach((x) => out.add(x.slice(1))); } if (r.cssRules && r.cssRules.length) walk(r.cssRules); } };
    for (const sh of D.styleSheets) { try { walk(sh.cssRules); } catch { /* other site's sheet */ } }
    cssIds = out;
  }
  const SKIP = new Set(['SCRIPT', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'VIDEO', 'AUDIO', 'OBJECT']);
  function fix(o, c) {
    if (c.id && cssIds && !cssIds.has(c.id) && !(o.ownerSVGElement)) c.removeAttribute('id');
    const t = o.tagName;
    if (t === 'INPUT') {
      const ty = (o.type || '').toLowerCase();
      if (ty === 'checkbox' || ty === 'radio') c.toggleAttribute('checked', o.checked);
      else if (ty === 'password' || ty === 'file' || ty === 'hidden' || /cc-|one-time|password/.test(o.autocomplete || '')) c.removeAttribute('value');
      else c.setAttribute('value', o.value);
      c.removeAttribute('autofocus'); c.removeAttribute('name');
    } else if (t === 'SELECT') [...c.options].forEach((x, i) => x.toggleAttribute('selected', !!(o.options[i] && o.options[i].selected)));
    else if (t === 'TEXTAREA') c.textContent = o.value;
    else if (t === 'CANVAS' && o.width * o.height > 0 && o.width * o.height < 3e6) { try { const im = D.createElement('img'); im.src = o.toDataURL('image/webp', .8); im.className = o.className; im.style.cssText = `${o.style.cssText};width:${o.offsetWidth}px;height:${o.offsetHeight}px`; c.replaceWith(im); } catch { /* picture optional */ } }
    if (o.scrollTop > 0 || o.scrollLeft > 0) c.setAttribute('data-gs', `${Math.round(o.scrollTop)},${Math.round(o.scrollLeft)}`);
  }
  function whole(o) {
    const c = o.cloneNode(true), a = o.getElementsByTagName('*'), b = [...c.getElementsByTagName('*')];
    const list = [...a];
    if (list.length === b.length) for (let i = 0; i < b.length; i++) { if (SKIP.has(b[i].tagName)) b[i].remove(); else fix(list[i], b[i]); }
    return c;
  }
  /** copy of what is on screen (and a little below); what lies further down is left out */
  function copy(o, fold) {
    if (SKIP.has(o.tagName)) return null;
    const r = o.getBoundingClientRect();
    if (r.width || r.height) { if (r.top > fold) return null; if (r.bottom <= fold || o.ownerSVGElement || o.tagName === 'svg' || o.tagName === 'SELECT') { const w = whole(o), box = D.createDocumentFragment(); box.appendChild(w); fix(o, w); return box.firstChild; } }
    else if (!o.children.length || getComputedStyle(o).display === 'none') return o.cloneNode(false);
    const c = o.cloneNode(false);
    for (const k of o.childNodes) { if (k.nodeType === 3) c.appendChild(k.cloneNode()); else if (k.nodeType === 1) { const x = copy(k, fold); if (x) c.appendChild(x); } }
    fix(o, c);
    if (o.tagName === 'TABLE' && o.rows.length && c.rows.length) {   // rows below are gone: hold the column widths
      c.style.tableLayout = 'fixed'; c.style.width = `${o.offsetWidth}px`;
      const a = o.rows[0].cells, b = c.rows[0].cells; for (let i = 0; i < b.length && i < a.length; i++) { b[i].style.width = `${a[i].getBoundingClientRect().width}px`; b[i].style.boxSizing = 'border-box'; }
    }
    return c;
  }
  function save() {
    try {
      const A = W.FF && W.FF.auth, u = A && A.user, m = D.getElementById('main');
      if (G.active) return;                                  // refreshed again before the page was back: the remembered one is still right
      if (!u || !me()) { forget(); return; }
      const ns = W.FF.nativeSecurity && W.FF.nativeSecurity.status ? W.FF.nativeSecurity.status() : {};
      if (ns.enabled || ns.locked || sessionStorage.getItem('ff_skip_workspace_boot_once') === '1' || (A.viewingAs && A.viewingAs()) || !m || !m.firstElementChild || m.querySelector(':scope > .page > .page-loader') || !D.body.classList.contains('workspace-ready')) { forget(); return; }
      if (m.textContent.trim().length < 40) return;          // caught while it is drawn again: keep the last good one
      const t0 = performance.now(), fold = W.innerHeight * 1.8; let html = '';
      readLate(); let css2 = [...late.values()].join('\n') + '\n';
      for (const st of D.querySelectorAll('style')) { if (st.id === 'initial-shell-paint' || st.closest('.ff-ghost')) continue; css2 += (st.textContent.trim() || rulesOf(st.sheet)) + '\n'; }
      if (css2.length > 1.2e6) css2 = '';
      if (cssIds) for (const x of css2.match(/#[A-Za-z][\w-]*/g) || []) cssIds.add(x.slice(1));
      for (const e of D.body.children) if (e.id === 'sidebar' || e.id === 'mobile-nav' || e.classList.contains('content')) { const c = copy(e, fold); if (c) html += c.outerHTML; }
      if (!html || html.length + css2.length > MAX) { forget(); return; }
      const bg = [D.body, H].map((e) => getComputedStyle(e).backgroundColor).find((x) => x && !/rgba\(0, 0, 0, 0\)|transparent/.test(x)) || '';
      sessionStorage.setItem(KEY, JSON.stringify({ user: u.username, hash: location.hash, at: Date.now(), w: W.innerWidth, y: Math.round(W.scrollY), title: D.title, bg, body: D.body.className.split(/\s+/).filter((c) => !/lock|modal|drag|open/i.test(c)).join(' '), cls: [...H.classList], attrs: [...H.attributes].filter((a) => /^(data-|style$)/.test(a.name)).map((a) => [a.name, a.value]), css: css2, html }));
      G.saveMs = Math.round(performance.now() - t0); G.saveKb = Math.round((html.length + css2.length) / 1024);
    } catch (err) { forget(); }
  }
  W.addEventListener('pagehide', save);
  W.addEventListener('load', () => setTimeout(() => (W.requestIdleCallback || setTimeout)(() => { readIds(); readLate(); }), 4000));
})();
