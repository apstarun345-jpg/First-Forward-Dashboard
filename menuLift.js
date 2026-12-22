/* v3.125.987 — an open menu is never hidden behind the next box.
   Boxes and pages open with a short animation. Afterwards the browser keeps each of them as a layer of its own, so a menu that
   opens downwards was painted under the box below it, whatever z-index the menu had. While a menu is open, the boxes around it
   are lifted (class "ff-lift", menuLift.css) and a box that cuts off what sticks out lets the menu through ("ff-lift-open");
   when the menu closes everything is as before. */
(() => {
  'use strict';
  const D = document;
  const FIND = '[class*="-menu"],[class*="-pop"],[class*="suggest"],[class*="dropdown"],[role="menu"],[role="listbox"]';
  let lifted = new Map(), timer = 0;
  const shown = (el, cs) => cs.display !== 'none' && cs.visibility !== 'hidden' && el.offsetWidth > 40 && el.offsetHeight > 20;
  /** Open floating menus inside the page (bars, drawers and dialogs have their own layer). */
  function openMenus(root) {
    const out = [];
    for (const el of root.querySelectorAll(FIND)) {
      if (!el.offsetParent && el.offsetWidth === 0) continue;
      const cs = getComputedStyle(el);
      if ((cs.position === 'absolute' || cs.position === 'fixed') && shown(el, cs) && cs.pointerEvents !== 'none') out.push(el);
    }
    return out;
  }
  const layer = (cs) => cs.transform !== 'none' || cs.filter !== 'none' || cs.isolation === 'isolate' || cs.zIndex !== 'auto' || Number(cs.opacity) < 1 || cs.willChange !== 'auto' || cs.animationName !== 'none' || (cs.backdropFilter && cs.backdropFilter !== 'none') || cs.contentVisibility === 'auto' || /paint|content|strict|layout/.test(cs.contain);
  function run() {
    timer = 0;
    const main = D.getElementById('main'); if (!main) return;
    const want = new Map();   // box → its classes
    for (const menu of openMenus(main)) {
      const box = menu.getBoundingClientRect(), fixed = getComputedStyle(menu).position === 'fixed';
      for (let e = menu.parentElement; e && e !== main; e = e.parentElement) {
        const have = want.get(e) || new Set(), kept = lifted.get(e); if (kept) kept.forEach((c) => have.add(c));
        const cs = getComputedStyle(e);
        if (!have.has('ff-lift') && layer(cs) && !(Number(cs.zIndex) >= 45)) { have.add('ff-lift'); if (cs.position === 'static') have.add('ff-lift-rel'); }
        if (!fixed && !have.has('ff-lift-open') && /^(hidden|clip)$/.test(cs.overflowY)) { const r = e.getBoundingClientRect(); if (box.bottom > r.bottom + 1 || box.top < r.top - 1 || box.right > r.right + 1 || box.left < r.left - 1) have.add('ff-lift-open'); }
        if (have.size) want.set(e, have);
      }
    }
    lifted.forEach((cl, e) => { if (!want.has(e)) e.classList.remove(...cl); });
    want.forEach((cl, e) => e.classList.add(...cl));
    lifted = want;
  }
  const soon = () => { if (!timer) timer = requestAnimationFrame(run); };
  const watch = (delays) => { soon(); for (const d of delays) setTimeout(soon, d); };
  D.addEventListener('click', () => watch([80, 350]), true);
  D.addEventListener('contextmenu', () => watch([80]), true);
  D.addEventListener('focusin', () => watch([120]), true);
  D.addEventListener('input', () => watch([150, 500, 1100]), true);     // name lists arrive a moment after typing
  D.addEventListener('keydown', (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') watch([80]); }, true);
  (window.FF = window.FF || {}).menuLift = { run };
})();
