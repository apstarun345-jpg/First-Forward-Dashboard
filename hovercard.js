/* 🪪 hovercard.js (v3.125.720) — ADMIN ONLY: hover any agent / TL name anywhere on the site → an animated card pops up.
   • Card: navy (FF) / green (GV) header, live dot, stock · MTD · last month counting up, class bars rising (NPCI colours),
     growth vs last month (same days), stock-days, agents (TL), and quick actions (Open profile · Copy ID).
   • Opens after the mouse rests ~0.3 s on a name (no flicker while scrolling); closes when the mouse leaves name and card.
   • Names are found from: Master Search links, TL links (Tag Request), data-agent / data-tl attributes, and any short bold / link /
     table-cell text that exactly matches a known agent or TL name.
   • Data comes from the profiles already in memory (masterProfile) — no extra server work. */
(function (FF) {
  'use strict';
  if (typeof document === 'undefined' || !FF) return;
  const U = FF.util || window.U || {};
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => { const x = Number(n) || 0; try { return x.toLocaleString('en-IN'); } catch { return String(x); } };
  const num = (v) => Number(v) || 0;
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const isAdmin = () => { try { return !!(FF.auth && FF.auth.isAdmin && FF.auth.isAdmin()); } catch { return false; } };
  const touch = () => { try { return window.matchMedia && window.matchMedia('(hover: none)').matches; } catch { return false; } };
  const VC = { VC4: '#2563eb', VC5: '#f97316', VC6: '#eab308', VC7: '#16a34a', VC12: '#e0458a', VC15: '#64748b', VC16: '#334155', VC20: '#0d9488' };

  /* ---------- name index (from the Master Search people list) ---------- */
  let IDX = { n: -1, byName: new Map(), byId: new Map() };
  function index() {
    const MS = FF.masterSearch;
    if (!MS || !MS.allPeople) return IDX;
    let list = [];
    try { list = MS.allPeople() || []; } catch { list = []; }
    if (!list.length && MS.buildLight && !index.asked) { index.asked = true; try { const r = MS.buildLight(); if (r && r.catch) r.catch(() => {}); } catch { /* optional */ } }
    if (list.length === IDX.n) return IDX;
    const byName = new Map(), byId = new Map();
    for (const p of list) {
      if (!p || !/^(ff|gv)-(agent|tl)$/.test(p.kind)) continue;
      const k = norm(p.name); if (k.length >= 3) { if (!byName.has(k)) byName.set(k, []); byName.get(k).push(p); }
      const id = String(p.sub || '').replace(/\.0+$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (id) { if (!byId.has(id)) byId.set(id, []); byId.get(id).push(p); }
    }
    IDX = { n: list.length, byName, byId };
    return IDX;
  }
  /** pick the best person for a hint { name, id, ch, k } */
  function resolve(h) {
    const ix = index();
    const idKey = String(h.id || '').replace(/\.0+$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    let cands = (idKey && ix.byId.get(idKey)) || ix.byName.get(norm(h.name)) || [];
    if (!cands.length) return null;
    if (h.ch) { const c = cands.filter((p) => p.kind.startsWith(h.ch)); if (c.length) cands = c; }
    if (h.k === 'tl') { const c = cands.filter((p) => /-tl$/.test(p.kind)); if (c.length) cands = c; }
    else if (h.k === 'agent') { const c = cands.filter((p) => /-agent$/.test(p.kind)); if (c.length) cands = c; }
    const tl = cands.find((p) => /-tl$/.test(p.kind));   // same name as TL + own agent row → the TL card (team view)
    return tl || cands[0];
  }

  /* ---------- find a name under the mouse ---------- */
  const HOOK = 'a[href*="masterSearch?q="],[data-tr-tlgo],[data-agent],[data-tl],[data-ms-tl-name],[data-mp-agent],[data-hc-name]';
  // v3.125.724 — ONLY on the Tag Request page, ONLY on TL names (owner's choice); everything else is left alone.
  const onTagRequest = () => /^#\/tagRequest/.test(location.hash || '');
  function hintOf(el) {
    if (!onTagRequest() || !el || !el.closest) return null;
    const tlA = el.closest('[data-tr-tlgo]');
    if (!tlA) return null;
    const nm = String(tlA.getAttribute('data-tr-tlgo') || tlA.textContent || '').trim();
    if (!nm || nm.length > 60 || /^\d+$/.test(nm)) return null;
    return { el: tlA, name: nm, id: '', ch: '', k: 'tl' };
  }
  function hintOfAnywhere(el) {   // kept for later (not used)
    if (!el || !el.closest || el.closest('.hc-card,input,textarea,select,.sidebar,nav,.topbar,.ms-panel,[data-hc-off]')) return null;
    const hook = el.closest(HOOK);
    if (hook) {
      if (hook.matches('a[href*="masterSearch?q="]')) {
        try { const q = new URLSearchParams(hook.getAttribute('href').split('?')[1] || ''); const name = q.get('q'); if (name) return { el: hook, name, id: q.get('id') || '', ch: q.get('ch') || '', k: q.get('k') || '' }; } catch { /* below */ }
      }
      const name = hook.getAttribute('data-hc-name') || hook.getAttribute('data-tr-tlgo') || hook.getAttribute('data-ms-tl-name') || hook.getAttribute('data-tl') || hook.getAttribute('data-agent') || hook.getAttribute('data-mp-agent') || hook.textContent;
      const isTl = hook.matches('[data-tr-tlgo],[data-ms-tl-name],[data-tl]');
      const nm = String(name || '').trim();
      if (nm && nm.length <= 60 && !/^\d+$/.test(nm)) return { el: hook, name: nm, id: hook.getAttribute('data-hc-id') || hook.getAttribute('data-ms-tl-id') || '', ch: hook.getAttribute('data-ms-tl-ch') || '', k: isTl ? 'tl' : '' };
    }
    // plain text: a short name in a bold / link / table cell / name-ish span
    const t = el.closest('b,strong,a,td,th,.name,[class*="name"],span');
    if (!t || t.matches('th') || t.children.length > 2) return null;
    const txt = String(t.textContent || '').replace(/\s+/g, ' ').trim().replace(/\s*\((TL|tl)\)$/, '');
    if (txt.length < 4 || txt.length > 45 || /\d{3,}|[:|·•@]/.test(txt)) return null;
    if (!index().byName.has(norm(txt))) return null;
    return { el: t, name: txt, id: '', ch: '', k: '' };
  }

  /* ---------- profile → card data ---------- */
  const FULL = new Map();   // full profiles (with class-wise stock), 5 min
  function profileOf(person) {
    const MP = FF.masterProfile; if (!MP) return null;
    const hasCls = (x) => x && ((Array.isArray(x.classes) && x.classes.some((c) => Number(c.stock) > 0)) || (x.classStock && Object.keys(x.classStock).length));
    const key = `${person.kind}|${person.name}|${person.sub || ''}`;
    const hit = FULL.get(key); if (hit && Date.now() - hit.at < 5 * 60e3) return hit.pr;
    let q = null;
    try { q = MP.quick && MP.quick(person); } catch { q = null; }
    if (q && q.found !== false && q.totals && hasCls(q)) return q;
    try { const b = MP.buildNow && MP.buildNow(person); if (b && b.totals) { FULL.set(key, { at: Date.now(), pr: b }); if (FULL.size > 80) FULL.delete(FULL.keys().next().value); return b; } } catch { /* below */ }
    return q && q.found !== false && q.totals ? q : null;
  }
  function cardData(person, pr) {
    const t = pr.totals || {}, s = pr.stock || {};
    const cls = {};
    (Array.isArray(pr.classes) ? pr.classes : []).forEach((c) => { const k = String(c.cls || '').toUpperCase().replace(/\s+/g, ''); const key = /^\d+$/.test(k) ? `VC${k}` : k; if (VC[key]) cls[key] = (cls[key] || 0) + num(c.stock); });
    if (!Object.keys(cls).length && pr.classStock) Object.entries(pr.classStock).forEach(([k, v]) => { const key = String(k).toUpperCase(); if (VC[key]) cls[key] = num(v); });
    const days = (() => { try { return (pr.projT1 && pr.projT1.days) || U.runRateDays(undefined, person.kind.startsWith('gv') ? 'gv' : 'ff'); } catch { return 0; } })();
    const rate = days > 0 ? num(t.curTotal) / days : 0;
    const lastRate = num(t.lastTotal) / 30;
    const r = rate || lastRate;
    const stockDays = r > 0 ? Math.round(num(s.total) / r) : null;
    let growth = Number(pr.projectedGrowthNum);
    if (!Number.isFinite(growth)) growth = null;
    const agents = Array.isArray(pr.agents) ? pr.agents.filter((a) => a && !a.isSelf) : [];
    return {
      name: pr.name || person.name, id: pr.id || person.sub || '', ch: person.kind.startsWith('gv') ? 'gv' : 'ff', isTl: /-tl$/.test(person.kind),
      stock: num(s.total), cur: num(t.curTotal), last: num(t.lastTotal), cls, stockDays, growth, rate,
      agents: agents.length, activeAgents: agents.filter((a) => num(a.cur) > 0).length, tlName: pr.tl && pr.tl.name ? pr.tl.name : ''
    };
  }

  /* ---------- the card ---------- */
  let card = null, cur = null, openT = 0, closeT = 0;
  function ensureCard() {
    if (card) return card;
    card = document.createElement('div');
    card.className = 'hc-card';
    card.setAttribute('role', 'dialog');
    card.addEventListener('mouseenter', () => clearTimeout(closeT));
    card.addEventListener('mouseleave', () => scheduleClose());
    card.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hc-act]'); if (!b || !cur) return;
      e.preventDefault();
      const act = b.getAttribute('data-hc-act');
      if (act === 'open') { hide(true); try { if (FF.masterSearch && FF.masterSearch.openSearchPage) FF.masterSearch.openSearchPage(cur.d.name, { name: cur.d.name, id: cur.d.id, kind: cur.person.kind }); else location.hash = `#/masterSearch?q=${encodeURIComponent(cur.d.name)}`; } catch { location.hash = `#/masterSearch?q=${encodeURIComponent(cur.d.name)}`; } }
      if (act === 'copy') { try { navigator.clipboard.writeText(String(cur.d.id || cur.d.name)); b.textContent = '✓ Copied'; setTimeout(() => { b.textContent = '📋 Copy ID'; }, 1200); } catch { /* optional */ } }
    });
    document.body.appendChild(card);
    return card;
  }
  function html(d) {
    const keys = Object.keys(VC).filter((k) => d.cls[k] > 0);
    const max = Math.max(1, ...keys.map((k) => d.cls[k]));
    const g = d.growth;
    const gTxt = g === null ? '' : `<span class="hc-g ${g >= 0 ? 'up' : 'dn'}">${g >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(g))}%</span>`;
    const live = d.cur > 0;
    return `<div class="hc-hd ${d.ch}">
      <div class="hc-av">${esc(String(d.name).split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</div>
      <div class="hc-who"><b>${esc(d.name)}</b><small>${d.ch === 'gv' ? 'GV Partner' : 'First Forward'} ${d.isTl ? 'TL' : 'agent'}${d.id ? ` · ${esc(d.id)}` : ''}${!d.isTl && d.tlName ? ` · TL ${esc(d.tlName)}` : ''}</small></div>
      <span class="hc-st"><i class="hc-dot ${live ? 'on' : 'off'}"></i>${live ? 'Active' : 'No MTD'}</span>
    </div>
    <div class="hc-bd">
      <div class="hc-k">
        <div class="k1"><small>📦 Stock</small><b data-hc-n="${d.stock}">0</b></div>
        <div class="k2"><small>🏷️ MTD</small><b data-hc-n="${d.cur}">0</b>${gTxt}</div>
        <div class="k3"><small>📅 Last month</small><b data-hc-n="${d.last}">0</b></div>
      </div>
      ${keys.length ? `<div class="hc-cls">${keys.map((k, i) => `<div><div class="hc-cb"><i style="background:${VC[k]};--h:${Math.max(14, Math.round(Math.sqrt(d.cls[k] / max) * 100))}%;transition-delay:${i * 70}ms"></i></div><span>${k}</span><b>${fmt(d.cls[k])}</b></div>`).join('')}</div>` : '<div class="hc-none">No class-wise stock</div>'}
      <div class="hc-foot">${d.isTl ? `👥 ${fmt(d.agents)} agents + TL · ${fmt(d.activeAgents)} active · ` : ''}${d.stockDays !== null ? `⏳ stock ~${fmt(d.stockDays)} days · ` : ''}⚡ ${d.rate ? (Math.round(d.rate * 10) / 10) : 0}/day</div>
      <div class="hc-acts"><button type="button" data-hc-act="open">🔎 Open profile</button><button type="button" data-hc-act="copy">📋 Copy ID</button></div>
    </div>`;
  }
  function countUp(root) {
    const t0 = performance.now();
    const els = [...root.querySelectorAll('[data-hc-n]')];
    const ease = (x) => 1 - Math.pow(1 - x, 3);
    (function f(t) {
      const p = Math.max(0, Math.min(1, (t - t0) / 650));
      els.forEach((el) => { el.textContent = fmt(Math.round(num(el.getAttribute('data-hc-n')) * ease(p))); });
      if (p < 1 && card && card.classList.contains('on')) requestAnimationFrame(f);
    })(t0);
  }
  function place(el) {
    const r = el.getBoundingClientRect(), W = 340, H = card.offsetHeight || 260, vw = window.innerWidth, vh = window.innerHeight;
    let x = r.left, y = r.bottom + 6, up = false;
    if (x + W > vw - 8) x = Math.max(8, vw - W - 8);
    if (y + H > vh - 8 && r.top - H - 6 > 8) { y = r.top - H - 6; up = true; }
    card.style.left = `${Math.round(x)}px`; card.style.top = `${Math.round(y)}px`;
    card.classList.toggle('up', up);
  }
  let deps = null;
  const needDeps = () => {
    if (FF.masterProfile && FF.masterSearch) return Promise.resolve();
    if (!deps && FF.lazy && FF.lazy.ensure) deps = FF.lazy.ensure('masterSearch').catch(() => {});
    return deps || Promise.resolve();
  };
  async function show(h) {
    if (!FF.masterProfile || !FF.masterSearch) { await needDeps(); if (lastEl !== h.el) return; }
    const person = resolve(h); if (!person) return;
    let pr = profileOf(person);
    ensureCard();
    if (!pr && FF.masterProfile && FF.masterProfile.build) {
      cur = { person, d: { name: person.name, id: person.sub || '' }, el: h.el };
      card.innerHTML = `<div class="hc-hd ${person.kind.startsWith('gv') ? 'gv' : 'ff'}"><div class="hc-av">⏳</div><div class="hc-who"><b>${esc(person.name)}</b><small>Loading profile…</small></div></div><div class="hc-bd"><div class="hc-skel"></div><div class="hc-skel"></div></div>`;
      place(h.el); card.classList.add('on');
      try { pr = await FF.masterProfile.build(person); } catch { pr = null; }
      if (!pr || lastEl !== h.el) { if (!pr) hide(false); return; }
    }
    if (!pr) return;
    const d = cardData(person, pr);
    cur = { person, d, el: h.el };
    card.classList.remove('on');
    card.innerHTML = html(d);
    place(h.el);
    void card.offsetWidth;   // restart the animations
    card.classList.add('on');
    countUp(card);
  }
  function hide(now) { clearTimeout(openT); if (!card) return; card.classList.remove('on'); cur = null; if (now) card.style.left = '-9999px'; }
  function scheduleClose() { clearTimeout(closeT); closeT = setTimeout(() => hide(false), 220); }

  let lastEl = null;
  document.addEventListener('mouseover', (e) => {
    if (touch() || !isAdmin()) return;
    const tgt = e.target;
    if (card && card.contains(tgt)) { clearTimeout(closeT); return; }
    const h = hintOf(tgt);
    if (!h) { if (cur) scheduleClose(); lastEl = null; clearTimeout(openT); return; }
    if (h.el === lastEl) { clearTimeout(closeT); return; }
    lastEl = h.el; clearTimeout(openT); clearTimeout(closeT);
    openT = setTimeout(() => { if (lastEl === h.el) show(h); }, 300);
  }, { passive: true });
  document.addEventListener('mouseout', (e) => {
    if (!lastEl) return;
    const to = e.relatedTarget;
    if (to && (lastEl.contains(to) || (card && card.contains(to)))) return;
    if (e.target === lastEl || lastEl.contains(e.target)) { lastEl = null; clearTimeout(openT); scheduleClose(); }
  }, { passive: true });
  window.addEventListener('scroll', () => { if (cur) hide(false); }, { passive: true, capture: true });
  window.addEventListener('hashchange', () => hide(true));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hide(false); });

  // admins: load the people index quietly once the page has settled, so plain-text names are recognised too
  setTimeout(() => { if (isAdmin() && !touch() && onTagRequest()) needDeps().then(() => index()).catch(() => {}); }, 8000);
  FF.hoverCard = { _resolve: resolve, _hint: hintOf, _data: cardData, show: (name, opt) => show({ el: (opt && opt.el) || document.body, name, ...(opt || {}) }), hide };
})(window.FF);
