/* v3.125.1086 — UX pack 4 (picked from the 25 suggestions, 31 Dec 2026). Small, safe helpers on top of every page:
   recent pages in the menu, back from the page group label, copy page link, tall tables with a fixed heading,
   copy a value on hover, short big numbers on cards, empty-table line, a quieter robot while
   scrolling, and checks on mobile / pincode boxes while typing. Nothing here changes what a page loads or saves. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const D = document;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ls = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
  const toast = (m, k) => { try { FF.util.toast(m, k); } catch { /* not ready */ } };
  const svg = (p, s) => `<svg width="${s || 16}" height="${s || 16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const I = {
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    check: '<path d="M5 12l5 5 9-10"/>',
    back: '<path d="M15 18l-6-6 6-6"/>'
  };
  const page = () => (String(location.hash || '').replace(/^#\/?/, '').split(/[?/]/)[0] || 'home');

  // ---------- 1. Recent pages in the menu ----------
  const REC_KEY = 'ff_ux4_recent';
  function trackRecent() {
    const p = page(); if (!p || p === 'login') return;
    const L = ls.get(REC_KEY, []).filter((x) => x !== p); L.unshift(p); ls.set(REC_KEY, L.slice(0, 8));
    paintRecent();
  }
  function paintRecent() {
    const nav = D.getElementById('nav'); if (!nav) return;
    let box = nav.querySelector('.ux4-recent');
    const cur = page(), items = [...nav.querySelectorAll('.nav-item[data-page]:not(.l3-pinned):not(.ux4-rec)')];
    const pinned = new Set([...nav.querySelectorAll('.l3-pinned[data-page]')].map((a) => a.dataset.page));
    const L = ls.get(REC_KEY, []).filter((p) => p !== cur && !pinned.has(p)).map((p) => items.find((a) => a.dataset.page === p)).filter(Boolean).slice(0, 4);
    if (!L.length) { if (box) box.remove(); return; }
    if (!box) {
      box = D.createElement('div'); box.className = 'ux4-recent';
      const pins = nav.querySelector('.l3-pins');
      if (pins) pins.after(box); else nav.prepend(box);
    }
    const sig = L.map((a) => a.dataset.page).join(',');
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = `<div class="ux4-recent-head">${svg(I.clock, 14)}<span>Recent</span></div>`;
    L.forEach((a) => { const c = a.cloneNode(true); c.classList.add('ux4-rec'); c.classList.remove('active', 'l3-in-pins'); c.removeAttribute('id'); c.querySelectorAll('.l3-pin').forEach((x) => x.remove()); box.appendChild(c); });
  }

  // ---------- 4 + 5. Back from the group label · copy page link ----------
  function topBar() {
    const crumb = D.getElementById('l3-crumb');
    if (crumb && !crumb.dataset.ux4) {
      crumb.dataset.ux4 = '1'; crumb.setAttribute('role', 'button'); crumb.tabIndex = 0; crumb.title = 'Back to the previous page';
      const back = () => { if (history.length > 1) history.back(); else location.hash = '#/home'; };
      crumb.addEventListener('click', back);
      crumb.addEventListener('keydown', (e) => { if (e.key === 'Enter') back(); });
    }
    const actions = D.getElementById('top-actions');
    if (actions && !D.getElementById('ux4-link')) {
      const b = D.createElement('button');
      b.type = 'button'; b.id = 'ux4-link'; b.className = 'icon-btn ux4-link'; b.title = 'Copy the link of this page (with its filters)'; b.setAttribute('aria-label', 'Copy page link');
      b.innerHTML = svg(I.link, 18);
      b.addEventListener('click', async () => {
        const url = location.href;
        let ok = false;
        try { await navigator.clipboard.writeText(url); ok = true; } catch { try { const t = D.createElement('textarea'); t.value = url; D.body.appendChild(t); t.select(); ok = D.execCommand('copy'); t.remove(); } catch { ok = false; } }
        if (ok) { b.innerHTML = svg(I.check, 18); b.classList.add('done'); setTimeout(() => { b.innerHTML = svg(I.link, 18); b.classList.remove('done'); }, 1600); toast('Page link copied'); }
        else toast('The link could not be copied', 'err');
      });
      const bell = actions.querySelector('#notify-btn, .notify-btn, [data-notify-open]');
      if (bell) bell.before(b); else actions.appendChild(b);
    }
  }

  // ---------- 8 + 14. Tables: fixed heading on tall tables, empty line (column choice: the existing Table tools) ----------
  function tables(root) {
    (root || D).querySelectorAll('table').forEach((t) => {
      if (!t.tHead || !t.tHead.rows[0] || t.closest('.ff-keys-sheet, .notif-detail, .kd-tbl, .no-ux4')) return;
      const heads = t.tHead.rows[0].cells, rows = t.tBodies[0] ? t.tBodies[0].rows.length : 0, wrap = t.closest('.table-wrap');
      // 8 — tall table: scroll inside, heading stays on top
      if (wrap && rows > 25 && !wrap.classList.contains('ux4-tall')) wrap.classList.add('ux4-tall');
      // 14 — a table with headings and no rows says so
      const body = t.tBodies[0];
      if (body && heads.length > 1) {
        const real = [...body.rows].filter((r) => !r.classList.contains('ux4-empty')).length;
        const ph = body.querySelector('tr.ux4-empty');
        if (real) { t.__ux4e = 0; if (ph) ph.remove(); }
        else if (!ph && !t.closest('[aria-busy="true"]')) {   // still empty after 3 s (not just loading)
          if (!t.__ux4e) { t.__ux4e = Date.now(); setTimeout(soon, 3200); }
          else if (Date.now() - t.__ux4e > 3000) body.insertAdjacentHTML('beforeend', `<tr class="ux4-empty"><td colspan="${heads.length}">Nothing to show here yet</td></tr>`);
        }
      }
    });
  }
  // ---------- 10. Copy a value on hover (barcode, tag, ID, mobile, VRN, AWB) ----------
  const COPYABLE = /^(?:\d{6}-\d{3}-\d{7}|[0-9A-F]{24}|[6-9]\d{9}|\d{7,9}|APN\d{3,6}|[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{3,4}|[A-Z]{1,3}\d{8,14}[A-Z]{0,2})$/i;
  let hoverBtn = null, hoverCell = null;
  function hoverCopy() {
    hoverBtn = D.createElement('button');
    hoverBtn.type = 'button'; hoverBtn.className = 'ux4-hcopy'; hoverBtn.hidden = true; hoverBtn.setAttribute('aria-label', 'Copy'); hoverBtn.innerHTML = svg(I.copy, 13);
    D.body.appendChild(hoverBtn);
    hoverBtn.addEventListener('mousedown', (e) => e.preventDefault());
    hoverBtn.addEventListener('click', async (e) => {
      e.stopPropagation(); if (!hoverCell) return;
      const v = hoverCell.dataset.ux4v;
      try { await navigator.clipboard.writeText(v); hoverBtn.innerHTML = svg(I.check, 13); hoverBtn.classList.add('done'); setTimeout(() => { hoverBtn.innerHTML = svg(I.copy, 13); hoverBtn.classList.remove('done'); }, 1200); toast(`Copied ${v}`); } catch { toast('Could not copy', 'err'); }
    });
    D.addEventListener('mouseover', (e) => {
      if (matchMedia('(hover: none)').matches) return;
      const td = e.target.closest && e.target.closest('td');
      if (td === hoverCell || (e.target === hoverBtn) || hoverBtn.contains(e.target)) return;
      hoverCell = null; hoverBtn.hidden = true;
      if (!td || td.querySelector('input, button, select, a[href^="http"]')) return;
      const v = (td.innerText || '').trim().split('\n')[0].trim();
      if (!v || v.length > 30 || !COPYABLE.test(v.replace(/\s+/g, ''))) return;
      hoverCell = td; td.dataset.ux4v = v.replace(/\s+/g, '');
      const r = td.getBoundingClientRect();
      hoverBtn.style.top = `${r.top + r.height / 2 - 11}px`; hoverBtn.style.left = `${Math.min(innerWidth - 28, r.right - 26)}px`; hoverBtn.hidden = false;
    }, { passive: true });
    addEventListener('scroll', () => { hoverBtn.hidden = true; hoverCell = null; }, { passive: true, capture: true });
  }

  // ---------- 11. Big numbers on cards: 1.06 L (full number on hover) ----------
  function shortNum(n) { return n >= 1e7 ? `${(n / 1e7).toFixed(2).replace(/\.?0+$/, '')} Cr` : `${(n / 1e5).toFixed(2).replace(/\.?0+$/, '')} L`; }
  function cards(root) {
    (root || D).querySelectorAll('.kpi-value').forEach((el) => {
      if (el.children.length) return;
      const raw = el.textContent.trim();
      if (!/^₹?\s?[\d,]+$/.test(raw)) return;
      const n = Number(raw.replace(/[^\d]/g, ''));
      if (!(n >= 1e5) || el.dataset.ux4n === raw) return;
      const out = `${raw.startsWith('₹') ? '₹' : ''}${shortNum(n)}`;
      el.title = raw; el.dataset.ux4n = out; el.textContent = out;
    });
  }

  // ---------- 13. Plain "Loading…" boxes get a soft shimmer ----------
  function loaders(root) {
    (root || D).querySelectorAll('p.dim, div.dim, .muted').forEach((el) => {
      if (el.children.length > 1) return;
      const t = el.textContent.trim();
      el.classList.toggle('ux4-loading', /^(loading|reading|getting ready)[^.]{0,60}(…|\.\.\.)$/i.test(t));
    });
  }

  // ---------- 16. The robot steps aside while scrolling ----------
  function robot() {
    let t = 0;
    addEventListener('scroll', () => {
      const m = D.getElementById('ff-mascot'); if (!m) return;
      m.classList.add('ux4-shy'); clearTimeout(t); t = setTimeout(() => m.classList.remove('ux4-shy'), 1400);
    }, { passive: true, capture: true });
  }

  // ---------- 20. Mobile and pincode boxes say what is wrong while typing ----------
  function kindOf(i) {
    const k = `${i.name || ''} ${i.id || ''} ${i.placeholder || ''} ${i.getAttribute('aria-label') || ''} ${i.dataset.f || ''} ${i.dataset.field || ''}`.toLowerCase();
    if (/pin\s?code|pincode|\bpin\b/.test(k)) return 'pin';
    if (/mobile|phone|\bmob\b|contact no/.test(k) || i.type === 'tel') return 'mob';
    return '';
  }
  function validate(i) {
    const kind = i.dataset.ux4k; if (!kind) return;
    const v = String(i.value || '').replace(/[\s-]/g, '').replace(/^\+?91(?=\d{10}$)/, '');
    let msg = '';
    if (v && kind === 'mob' && !/^[6-9]\d{9}$/.test(v)) msg = /\D/.test(v) ? 'Only digits' : v.length < 10 ? `${10 - v.length} more digit${v.length === 9 ? '' : 's'}` : v.length > 10 ? 'Too many digits' : 'Starts with 6, 7, 8 or 9';
    if (v && kind === 'pin' && !/^[1-9]\d{5}$/.test(v)) msg = /\D/.test(v) ? 'Only digits' : v.length !== 6 ? 'Pincode has 6 digits' : 'Pincode cannot start with 0';
    i.classList.toggle('ux4-bad', !!msg);
    let n = i.nextElementSibling && i.nextElementSibling.classList.contains('ux4-hint') ? i.nextElementSibling : null;
    if (msg && !n) { n = D.createElement('small'); n.className = 'ux4-hint'; i.after(n); }
    if (n) { if (msg) n.textContent = msg; else n.remove(); }
  }
  function forms() {
    D.addEventListener('input', (e) => {
      const i = e.target; if (!i || i.tagName !== 'INPUT' || !/^(text|tel|number|search|)$/.test(i.type || '')) return;
      if (i.dataset.ux4k === undefined) i.dataset.ux4k = kindOf(i);
      if (i.dataset.ux4k) { clearTimeout(i.__ux4t); i.__ux4t = setTimeout(() => validate(i), 250); }
    }, true);
    D.addEventListener('blur', (e) => { const i = e.target; if (i && i.dataset && i.dataset.ux4k) validate(i); }, true);
  }

  // ---------- run ----------
  let busy = 0;
  function sweep() {
    busy = 0;
    try { topBar(); } catch { /* optional */ }
    try { paintRecent(); } catch { /* optional */ }
    const main = D.getElementById('page') || D.querySelector('main') || D.body;
    try { tables(main); } catch { /* optional */ }
    try { cards(main); } catch { /* optional */ }
    try { loaders(main); } catch { /* optional */ }
  }
  const quiet = (n) => n && n.nodeType === 1 && (n.id === 'ff-mascot' || n.id === 'toast' || (n.closest && n.closest('#ff-mascot, #toast')));
  function soon(recs) {
    if (Array.isArray(recs) && recs.every((r) => quiet(r.target) || quiet(r.target.parentElement))) return;   // the robot moving is not a page change
    if (!busy) busy = setTimeout(sweep, 350);
  }
  function start() {
    hoverCopy(); robot(); forms();
    addEventListener('hashchange', () => { trackRecent(); soon(); });
    new MutationObserver(soon).observe(D.body, { childList: true, subtree: true });
    trackRecent(); sweep();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
})(window.FF);
