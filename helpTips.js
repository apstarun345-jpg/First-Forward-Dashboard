/* v3.125.890 — Short help text.
   Long explanation lines under page titles (p.sub) and the grey notes inside card titles
   (h2/h3 > span.dim) push the numbers down. Lines of 48+ characters are hidden and a small
   "i" button is added next to the heading; tap, click or hover shows the same text in a
   popover. The original element stays in the page (only hidden), so page code that updates
   or translates it keeps working, and the popover always reads its current text. */
window.FF = window.FF || {};
(function () {
  'use strict';
  const D = document;
  const MIN = 48;
  const SEL = '.main p.sub, .main .card-head h3 > span.dim, .main .card-head h2 > span.dim';
  let seq = 0;
  let openWrap = null;
  const clean = (t) => String(t || '').replace(/\s+/g, ' ').trim().replace(/^\((.*)\)$/, '$1').trim();

  function closeOpen() {
    if (!openWrap) return;
    const b = openWrap.querySelector('.hlp-btn');
    const p = openWrap.querySelector('.hlp-pop');
    if (b) b.setAttribute('aria-expanded', 'false');
    if (p) p.hidden = true;
    openWrap.classList.remove('open');
    openWrap = null;
  }
  function makeTip(src) {
    const id = 'hlp-' + (++seq);
    const wrap = D.createElement('span');
    wrap.className = 'hlp';
    const btn = D.createElement('button');
    btn.type = 'button';
    btn.className = 'hlp-btn';
    btn.textContent = 'i';
    btn.setAttribute('aria-label', 'More info');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-controls', id);
    const pop = D.createElement('span');
    pop.className = 'hlp-pop';
    pop.id = id;
    pop.setAttribute('role', 'tooltip');
    pop.hidden = true;
    const fill = () => { pop.textContent = clean(src.textContent); };
    fill();
    wrap.addEventListener('mouseenter', fill);
    btn.addEventListener('focus', fill);
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (openWrap === wrap) { closeOpen(); return; }
      closeOpen();
      fill();
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      wrap.classList.add('open');
      openWrap = wrap;
    });
    wrap.append(btn, pop);
    return wrap;
  }
  function headingFor(p) {
    const prev = p.previousElementSibling;
    if (prev && /^H[1-3]$/.test(prev.tagName)) return prev;
    const parent = p.parentElement;
    const h = parent && parent.querySelector(':scope > h1, :scope > h2, :scope > h3');
    return h || null;
  }
  function processOne(el) {
    if (el.dataset.hlpDone) return;
    const text = clean(el.textContent);
    if (text.length < MIN) return;
    el.dataset.hlpDone = '1';
    const tip = makeTip(el);
    el.classList.add('hlp-src');
    if (el.tagName === 'P') {
      const h = headingFor(el);
      if (h) h.appendChild(tip); else el.after(tip);
    } else {
      el.after(tip);
    }
  }
  function scan() {
    try { D.querySelectorAll(SEL).forEach(processOne); } catch { /* help text is optional */ }
  }
  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(scan, 120); };
  function start() {
    scan();
    const main = D.querySelector('.main') || D.body;
    new MutationObserver((ms) => { if (ms.some((m) => Array.prototype.some.call(m.addedNodes, (n) => n.nodeType === 1))) later(); }).observe(main, { childList: true, subtree: true });
    D.addEventListener('click', (e) => { if (openWrap && !openWrap.contains(e.target)) closeOpen(); });
    D.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeOpen(); });
    window.addEventListener('hashchange', closeOpen);
  }
  FF.helpTips = { scan, MIN };
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
})();
