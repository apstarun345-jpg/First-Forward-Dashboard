/* 👆 v3.125.1024 — every press counts, on every page.
   1. A page part that is drawn again between press and release (a field was just saved, new data came) replaced the button under the finger,
      and the browser then drops the click: "it only works the second time". Here the same button in the new drawing gets that click.
   2. The robot does not stand in the way: over a button it turns see-through and the click goes to the button. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const SEL = 'button,a[href],[role="button"],[role="tab"],summary,input[type="checkbox"],input[type="radio"],label';
  const near = (t) => (t && t.closest ? t.closest(SEL) : null);
  /** Same control in another drawing: tag, all data attributes and names; without data also the text. */
  function sig(el) {
    const d = el.dataset || {}, k = Object.keys(d).sort().map((x) => `${x}=${d[x]}`).join('&');
    return `${el.tagName}|${k}|${el.getAttribute('aria-label') || ''}|${el.getAttribute('href') || ''}|${k ? '' : `${el.className}|${String(el.textContent || '').trim().slice(0, 60)}`}`;
  }
  let down = null;
  document.addEventListener('pointerdown', (e) => {
    down = null; if (e.button > 0 || e.isPrimary === false) return; const el = near(e.target); if (!el || el.disabled) return; const r = el.getBoundingClientRect();
    down = { el, sig: sig(el), x: e.clientX, y: e.clientY, top: r.top, left: r.left, at: Date.now(), hit: false };
  }, true);
  document.addEventListener('click', (e) => { if (down && near(e.target)) down.hit = true; }, true);
  document.addEventListener('pointercancel', () => { down = null; }, true);
  document.addEventListener('pointerup', (e) => {
    const p = down; if (!p) return; if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10 || Date.now() - p.at > 1500) { down = null; return; }
    setTimeout(() => {
      if (down === p) down = null; if (p.hit) return; let go = null;
      if (p.el.isConnected) { const r = p.el.getBoundingClientRect(); if (r.width && Math.abs(r.top - p.top) + Math.abs(r.left - p.left) > 3) go = p.el; }   // the button moved away under the pointer
      else {
        const same = (x) => x && !x.disabled && sig(x) === p.sig, at = near(document.elementFromPoint(p.x, p.y));
        if (same(at)) go = at; else { const L = [...document.querySelectorAll(p.el.tagName)].filter((x) => same(x) && x.getClientRects().length); if (L.length === 1) go = L[0]; }
      }
      if (go) { FF.sureClick.saved++; go.click(); }
    }, 30);
  }, true);
  // ---- the robot over a button
  const CTL = 'button,a[href],[role="button"],input,select,textarea,summary,label,[data-ix-key]'; let raf = 0, mx = 0, my = 0;
  const bot = () => document.querySelector('#ff-mascot .mc-bot');
  const under = (x, y) => { for (const n of document.elementsFromPoint(x, y)) { if (n.closest('#ff-mascot')) continue; return n.closest(CTL); } return null; };
  function look() {
    raf = 0; const b = bot(); if (!b) return; const r = b.getBoundingClientRect(), on = mx >= r.left && mx <= r.right && my >= r.top && my <= r.bottom && !b.closest('.drag') && !!under(mx, my);
    if (on !== b.classList.contains('mc-through')) b.classList.toggle('mc-through', on);
  }
  document.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.buttons) return; mx = e.clientX; my = e.clientY; if (!raf) raf = requestAnimationFrame(look); }, { passive: true, capture: true });
  // a finger has no hover: a tap on the robot with a big button below it is for the button
  document.addEventListener('click', (e) => {
    const b = bot(); if (!b || !e.isTrusted || !b.contains(e.target) || (e.pointerType && e.pointerType === 'mouse')) return;
    const c = under(e.clientX, e.clientY); if (c && c.matches('.btn,.ix-go,.ix-q') && !c.disabled) { e.preventDefault(); e.stopImmediatePropagation(); c.click(); }
  }, true);
  FF.sureClick = { saved: 0, sig, under };
})(window.FF);
