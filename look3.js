/* v3.125.886 — Look 3 (picked from the look mockups): midnight sidebar with line icons, pinned pages and badges,
   a cleaner top bar, a midnight header band on every page, and smart tables (one header colour, number columns,
   up/down chips, an inline bar on the issued column, rows as cards on phones).
   Everything is scoped to html.ff-look3. "Classic look" in the More menu turns it off for this browser
   (localStorage ff_look3 = "off"). No purple or pink anywhere. All text shown to users is English. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  if (typeof document === 'undefined') return;
  const D = document, H = D.documentElement;
  const KEY = 'ff_look3', PINS = 'ff_nav_pins';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* blocked */ } }
  };
  const enabled = store.get(KEY) !== 'off';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const svg = (d) => `<svg class="l3-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const GROUP_SVG = {
    'Management': '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>',
    'Reports': '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    'First Forward': '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9h6M9 12h6M9 15h3"/>',
    'GV Partner': '<path d="M5 19c0-8 6-14 15-14 0 9-6 15-14 15"/><path d="M5 19 13 11"/>',
    'Cross Channel': '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    'Account': '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
  };
  const OTHER_SVG = '<rect x="4" y="4" width="16" height="16" rx="3"/>';
  const STAR = '<path d="m12 3 2.7 5.5 6 .9-4.4 4.2 1 6L12 16.8 6.7 19.6l1-6L3.3 9.4l6-.9z"/>';
  const DEFAULT_PINS = ['home', 'masterSearch', 'tagIssued', 'stock', 'tagRequest', 'dispatchPlan'];
  const EMOJI_LEAD = /^(?:[\p{Extended_Pictographic}\p{Regional_Indicator}\u{FE0F}\u{200D}\u{20E3}\u{1F3FB}-\u{1F3FF}]|\s)+/u;

  /** Drops the emoji in front of a title: "📦 Stock / Inventory" → "Stock / Inventory". */
  function stripLeadEmoji(text) { return String(text || '').replace(EMOJI_LEAD, ''); }

  // ---------- pure helpers (also used by the tests) ----------
  const NUM_RE = /^[-+−]?\s?(?:₹\s?)?\d[\d,]*(?:\.\d+)?\s?(?:%|[kKLM]|Cr|L)?$/;
  function isNumText(t) { const s = String(t || '').trim(); return s !== '' && NUM_RE.test(s); }
  function toNum(t) { const n = parseFloat(String(t || '').replace(/[₹,\s]/g, '').replace('−', '-')); return Number.isFinite(n) ? n : NaN; }
  /** "up" for ▲ 12 / +4.5% , "down" for ▼ 3 / −2% / -2%, otherwise "". */
  function trendOf(t) {
    const s = String(t || '').trim();
    if (!s || s.length > 24) return '';
    if (/^[▲↑]/.test(s)) return 'up';
    if (/^[▼↓]/.test(s)) return 'down';
    if (/^\+\s?\d[\d,.]*\s?%$/.test(s)) return 'up';
    if (/^[-−]\s?\d[\d,.]*\s?%$/.test(s)) return 'down';
    return '';
  }
  /** Column indexes where most filled body cells are numbers (header row excluded). */
  function numericColumns(rows, width) {
    const out = [];
    for (let c = 0; c < width; c++) {
      let filled = 0, nums = 0;
      for (const r of rows) {
        const t = String(r[c] == null ? '' : r[c]).trim();
        if (!t || t === '-' || t === '—') continue;
        filled++; if (isNumText(t) || trendOf(t)) nums++;
      }
      if (filled >= 2 && nums / filled >= 0.8) out.push(c);
    }
    return out;
  }
  const BAR_HEAD = /\b(issued|issuance)\b/i;
  /** Headers of number-like ID columns (mobile, barcode, pincode…) — kept left-aligned, never treated as amounts. */
  const ID_HEAD = /\b(id|ids|mobile|phone|contact|no|number|barcode|pin ?code|pin|vrn|code|tag id|chassis|year)\b/i;
  FF.look3 = { enabled, stripLeadEmoji, isNumText, trendOf, numericColumns, BAR_HEAD, ID_HEAD };
  if (!enabled) { addSwitch(); return; }
  H.classList.add('ff-look3');

  const app = () => FF.app || {};
  const pageInfo = () => {
    const a = app(); const cur = (a.current) || { page: '', params: {} };
    const def = (a.PAGES || []).find((p) => p.id === cur.page);
    let group = def ? def.group : '';
    if (cur.page === 'settings') group = 'Account';
    if (cur.page === 'sheet') group = 'Sheets';
    return { page: cur.page, group };
  };

  // ---------- sidebar ----------
  function readPins() {
    const raw = store.get(PINS);
    if (raw) { try { const a = JSON.parse(raw); if (Array.isArray(a)) return a.filter((x) => typeof x === 'string').slice(0, 12); } catch { /* bad json */ } }
    return DEFAULT_PINS.slice();
  }
  let badges = { tagRequest: 0 };
  function decorateNav() {
    const nav = D.getElementById('nav');
    if (!nav || nav.querySelector(':scope > .l3-pins')) return;
    // group headers: line icon in place of the emoji
    nav.querySelectorAll('.nav-sec-toggle').forEach((btn) => {
      const span = btn.firstElementChild; if (!span || span.dataset.l3) return;
      const label = stripLeadEmoji(span.textContent).replace(/^▦\s*/, '');
      span.dataset.l3 = '1';
      span.classList.add('l3-sec-label');
      span.innerHTML = `${svg(GROUP_SVG[btn.dataset.navGroup] || OTHER_SVG)}<span>${esc(label)}</span>`;
    });
    // star on every page item (not sheets)
    const items = [...nav.querySelectorAll('.nav-item[data-page]:not(.sheet)')];
    const pins = readPins();
    items.forEach((a) => {
      if (a.querySelector('.l3-pin')) return;
      const on = pins.includes(a.dataset.page);
      a.insertAdjacentHTML('beforeend', `<span class="l3-pin${on ? ' on' : ''}" role="button" tabindex="0" data-pin="${esc(a.dataset.page)}" title="${on ? 'Unpin from the top' : 'Pin to the top'}" aria-label="${on ? 'Unpin' : 'Pin'} ${esc((a.querySelector('b') || {}).textContent || '')}">${svg(STAR)}</span>`);
    });
    // pinned section on top
    const seen = new Set();
    const pinned = pins.map((id) => items.find((a) => a.dataset.page === id)).filter((a) => a && !seen.has(a.dataset.page) && seen.add(a.dataset.page));
    const box = D.createElement('div');
    box.className = 'l3-pins';
    box.innerHTML = `<div class="l3-pins-head">${svg(STAR)}<span>Pinned</span></div>`;
    if (!pinned.length) box.insertAdjacentHTML('beforeend', '<div class="l3-pins-empty">Tap the star on any page to pin it here.</div>');
    pinned.forEach((a) => { const c = a.cloneNode(true); c.classList.add('l3-pinned'); c.removeAttribute('id'); box.appendChild(c); });
    nav.prepend(box);
    // v3.125.898 — each page once: a pinned page is hidden from its group below, and the group counts match what is shown
    const pinSet = new Set(pinned.map((a) => a.dataset.page));
    items.forEach((a) => a.classList.toggle('l3-in-pins', pinSet.has(a.dataset.page)));
    nav.querySelectorAll('.nav-sec-toggle').forEach((btn) => {
      const body = btn.getAttribute('aria-controls') && D.getElementById(btn.getAttribute('aria-controls'));
      if (!body) return;
      const left = body.querySelectorAll('.nav-item:not(.l3-in-pins)').length;
      const cnt = btn.querySelector('.nav-count');
      if (cnt && !/pending/i.test(cnt.textContent)) cnt.textContent = String(left);
      const empty = left === 0 && body.querySelectorAll('.nav-item').length > 0;
      btn.classList.toggle('l3-empty-group', empty); body.classList.toggle('l3-empty-group', empty);
    });
    paintBadges();
  }
  function paintBadges() {
    const nav = D.getElementById('nav'); if (!nav) return;
    nav.querySelectorAll('.l3-badge').forEach((b) => b.remove());
    const n = Number(badges.tagRequest) || 0;
    if (n <= 0) return;
    nav.querySelectorAll('.nav-item[data-page="tagRequest"] .nav-ico').forEach((ico) => {
      ico.insertAdjacentHTML('beforeend', `<span class="l3-badge" title="${n} pending tag request${n === 1 ? '' : 's'}">${n > 99 ? '99+' : n}</span>`);
    });
  }
  function togglePin(id) {
    const pins = readPins();
    const i = pins.indexOf(id);
    if (i >= 0) pins.splice(i, 1); else pins.push(id);
    store.set(PINS, JSON.stringify(pins.slice(0, 12)));
    const nav = D.getElementById('nav'); if (!nav) return;
    const box = nav.querySelector(':scope > .l3-pins'); if (box) box.remove();
    nav.querySelectorAll('.l3-pin').forEach((p) => p.remove());
    nav.querySelectorAll('.l3-in-pins').forEach((a) => a.classList.remove('l3-in-pins'));
    decorateNav();
  }
  async function loadBadges() {
    if (!(FF.auth && FF.auth.user && FF.auth.api)) return;
    if (D.visibilityState === 'hidden') return;
    try {
      const out = await FF.auth.api('/api/nav-badges');
      if (out && out.ok) { badges = { tagRequest: Number(out.tagRequest) || 0 }; paintBadges(); }
    } catch { /* badges are optional — never show an error */ }
  }

  // ---------- top bar ----------
  function updateCrumb() {
    const title = D.getElementById('top-title'); if (!title) return;
    let crumb = D.getElementById('l3-crumb');
    if (!crumb) { crumb = D.createElement('span'); crumb.id = 'l3-crumb'; crumb.className = 'l3-crumb'; title.before(crumb); }
    const { group } = pageInfo();
    crumb.textContent = group ? group : '';
    crumb.hidden = !group;
    const clean = stripLeadEmoji(title.textContent);
    if (clean !== title.textContent) title.textContent = clean;
  }
  function syncSearchPill() {
    const actions = D.getElementById('top-actions'); if (!actions) return;
    const has = D.getElementById('master-search');
    let pill = D.getElementById('l3-search');
    if (has) { if (pill) pill.remove(); return; }
    if (pill || !D.getElementById('global-search-btn')) return;
    pill = D.createElement('button');
    pill.type = 'button'; pill.id = 'l3-search'; pill.className = 'l3-search global-search';
    pill.setAttribute('aria-label', 'Search');
    pill.innerHTML = `${svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>')}<span>Search agent, TL, barcode or VRN</span><kbd>Ctrl K</kbd>`;
    pill.addEventListener('click', () => { const g = D.getElementById('global-search-btn'); if (g) g.click(); });
    actions.prepend(pill);
  }

  // ---------- page header ----------
  function decorateHeads(root) {
    root.querySelectorAll('.page-head:not([data-l3])').forEach((head) => {
      head.dataset.l3 = '1';
      const h1 = head.querySelector('h1');
      if (h1) {
        const tn = [...h1.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
        if (tn) tn.textContent = stripLeadEmoji(tn.textContent);
        const { group } = pageInfo();
        if (group && h1.parentElement && !h1.parentElement.querySelector('.l3-hcrumb')) {
          const c = D.createElement('div'); c.className = 'l3-hcrumb';
          c.textContent = group;
          h1.before(c);
        }
      }
    });
  }

  // ---------- smart tables ----------
  function cellText(td) { return (td.textContent || '').replace(/\s+/g, ' ').trim(); }
  function decorateTable(table) {
    const body = table.tBodies && table.tBodies[0];
    if (!body || !body.rows.length) return;
    if (!body.querySelector('td:not(.l3x)')) return;
    const headRow = table.tHead && table.tHead.rows[table.tHead.rows.length - 1];
    const heads = headRow ? [...headRow.cells] : [];
    const width = heads.length || (body.rows[0] ? body.rows[0].cells.length : 0);
    const plain = [...body.rows].filter((r) => r.cells.length === width && ![...r.cells].some((c) => c.colSpan > 1));
    const sample = plain.slice(0, 40).map((r) => [...r.cells].map(cellText));
    const grid = heads.length > 0 && heads.every((h) => h.colSpan === 1);
    const numCols = new Set(numericColumns(sample, width).filter((i) => !(grid && heads[i] && ID_HEAD.test(cellText(heads[i])))));
    if (grid) heads.forEach((h, i) => { h.classList.toggle('l3-num', numCols.has(i)); });
    // inline bar on the issued column (5+ rows)
    let barCol = -1, max = 0;
    if (grid && plain.length >= 5) {
      barCol = heads.findIndex((h, i) => numCols.has(i) && BAR_HEAD.test(cellText(h)));
      if (barCol >= 0) plain.forEach((r) => { const n = toNum(cellText(r.cells[barCol])); if (n > max) max = n; });
    }
    const cards = grid && H.classList.contains('mobile-ui') && width <= 12 && !table.closest('.no-cards');
    if (cards) table.classList.add('l3-cards');
    for (const r of body.rows) {
      const aligned = r.cells.length === width && ![...r.cells].some((c) => c.colSpan > 1);
      for (let i = 0; i < r.cells.length; i++) {
        const td = r.cells[i];
        if (td.classList.contains('l3x')) continue;
        td.classList.add('l3x');
        if (!aligned) continue;
        if (numCols.has(i)) td.classList.add('l3-num');
        if (cards && heads[i] && !td.hasAttribute('data-label')) td.setAttribute('data-label', cellText(heads[i]).slice(0, 40));
        if (!td.children.length) {
          const t = cellText(td), tr = trendOf(t);
          if (tr) td.innerHTML = `<span class="l3-chip ${tr}">${esc(t)}</span>`;
        }
        if (i === barCol && max > 0) {
          const n = toNum(cellText(td));
          if (n > 0) { td.classList.add('l3-bar'); td.style.setProperty('--l3w', `${Math.max(2, Math.round((n / max) * 100))}%`); }
        }
      }
    }
  }
  function decorateTables(root) {
    root.querySelectorAll('table').forEach((t) => { try { decorateTable(t); } catch { /* one table never breaks the page */ } });
  }

  // ---------- classic look switch (in the More menu) ----------
  function addSwitch() {
    const go = () => {
      const actions = D.getElementById('top-actions');
      if (!actions || D.getElementById('l3-switch')) return;
      const b = D.createElement('button');
      b.type = 'button'; b.id = 'l3-switch'; b.className = 'icon-btn';
      b.dataset.topSecondary = '1';
      const label = enabled ? 'Classic look' : 'New look';
      b.dataset.label = label; b.title = enabled ? 'Switch back to the classic look' : 'Switch to the new look'; b.setAttribute('aria-label', b.title);
      b.innerHTML = svg('<path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/>');
      b.addEventListener('click', () => { store.set(KEY, enabled ? 'off' : null); location.reload(); });
      const pop = D.getElementById('top-more-pop');
      (pop || actions).appendChild(b);
    };
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', () => setTimeout(go, 0)); else setTimeout(go, 0);
  }

  // ---------- wiring ----------
  let queued = false;
  function pass() {
    queued = false;
    const main = D.getElementById('main');
    if (main) { decorateHeads(main); decorateTables(main); }
    const drawer = D.getElementById('drawer');
    if (drawer) decorateTables(drawer);
  }
  function queue() { if (queued) return; queued = true; setTimeout(pass, 120); }
  function start() {
    addSwitch();
    const nav = D.getElementById('nav');
    if (nav) {
      decorateNav();
      new MutationObserver(() => decorateNav()).observe(nav, { childList: true });
      nav.addEventListener('click', (e) => {
        const pin = e.target.closest && e.target.closest('.l3-pin');
        if (!pin) return;
        e.preventDefault(); e.stopPropagation();
        togglePin(pin.dataset.pin);
      }, true);
      nav.addEventListener('keydown', (e) => {
        const pin = e.target.closest && e.target.closest('.l3-pin');
        if (!pin || (e.key !== 'Enter' && e.key !== ' ')) return;
        e.preventDefault(); e.stopPropagation();
        togglePin(pin.dataset.pin);
      }, true);
    }
    const title = D.getElementById('top-title');
    if (title) { updateCrumb(); new MutationObserver(() => { updateCrumb(); syncSearchPill(); }).observe(title, { childList: true, characterData: true, subtree: true }); }
    syncSearchPill();
    setTimeout(syncSearchPill, 2500);
    // 🔍 v3.125.890 — One search box: when the full search box mounts later, drop the extra pill.
    const topActs = D.getElementById('top-actions');
    if (topActs) new MutationObserver(() => { if (D.getElementById('master-search') && D.getElementById('l3-search')) syncSearchPill(); }).observe(topActs, { childList: true });
    const main = D.getElementById('main');
    const queueEl = (ms) => { if (ms.some((m) => Array.prototype.some.call(m.addedNodes, (n) => n.nodeType === 1))) queue(); };   // v3.125.893 — skip text-only changes
    if (main) new MutationObserver(queueEl).observe(main, { childList: true, subtree: true });
    const drawer = D.getElementById('drawer');
    if (drawer) new MutationObserver(queueEl).observe(drawer, { childList: true, subtree: true });
    queue();
    setTimeout(loadBadges, 4000);
    setInterval(loadBadges, 3 * 60e3);
    D.addEventListener('visibilitychange', () => { if (D.visibilityState === 'visible') loadBadges(); });
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
})(window.FF);
