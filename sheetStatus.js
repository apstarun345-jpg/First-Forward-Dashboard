/* 🛡️ v3.125.666 — Sheet status badge (Home, bottom-right corner).
 * Shows "✓ All 4 sheets loaded" ONLY when every core sheet really loaded with rows:
 *   EIR (FF issuance) · StockDataa (FF stock) · GV Master (GV issuance) · Tag Assignment (GV stock).
 * Until then it shows which sheet is still loading; the stores keep retrying automatically until success. */
(function () {
  'use strict';
  window.FF = window.FF || {};
  const FF = window.FF;
  const has = (v) => (Array.isArray(v) ? v.length > 0 : !!(v && (Array.isArray(v.rows) ? v.rows.length : Object.keys(v).length)));
  const SHEETS = [
    { name: 'EIR', ok: () => FF.store && has(FF.store.get('daily')) && !FF.store.error('daily') },
    { name: 'StockDataa', ok: () => FF.store && has(FF.store.get('stock')) && !FF.store.error('stock') },
    { name: 'GV Master', ok: () => FF.gv && has(FF.gv.get('master')) && !FF.gv.error('master') },
    { name: 'Tag Assignment', ok: () => FF.gv && has(FF.gv.get('stockTl')) && !FF.gv.error('stockTl') }
  ];
  let el = null, timer = null, okSince = 0;
  const onHome = () => /^#\/?(home)?(\?|$)/.test(location.hash || '') || !location.hash;
  const fmtTime = (t) => new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  function safe(fn) { try { return !!fn(); } catch { return false; } }
  function paint() {
    if (!document.body || (document.hidden && el)) return;   // v3.125.893 — nothing to repaint in a background tab
    if (!onHome() || !(FF.auth && FF.auth.user)) { if (el) el.hidden = true; return; }
    if (!el) {
      el = document.createElement('div');
      el.className = 'sheet-status-badge';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    const st = SHEETS.map((s) => ({ name: s.name, ok: safe(s.ok) }));
    const good = st.filter((s) => s.ok).length;
    const all = good === st.length;
    if (all && !okSince) okSince = Date.now();
    if (!all) okSince = 0;
    el.hidden = false;
    el.classList.toggle('ok', all);
    el.classList.toggle('wait', !all);
    const tip = st.map((s) => `${s.ok ? '✓' : '⏳'} ${s.name}`).join('\n');
    if (el.title !== tip) el.title = tip;
    const txt = all
      ? `✓ All ${st.length} sheets loaded · ${fmtTime(okSince)}`
      : `⏳ ${good}/${st.length} sheets loaded · retrying ${st.filter((s) => !s.ok).map((s) => s.name).join(', ')}`;
    if (el.textContent !== txt) el.textContent = txt;
  }
  function kick() {
    // a missing sheet is asked for again (the stores retry through the server cache until it answers)
    try { if (FF.gv && FF.gv.need && !safe(SHEETS[2].ok)) FF.gv.need('master').catch(() => {}); } catch { /* optional */ }
    try { if (FF.gv && FF.gv.need && !safe(SHEETS[3].ok)) FF.gv.need('stockTl').catch(() => {}); } catch { /* optional */ }
  }
  function start() {
    paint();
    clearInterval(timer);
    let n = 0;
    timer = setInterval(() => { paint(); if (++n % 15 === 0 && onHome() && el && !el.classList.contains('ok')) kick(); }, 2000);
    try { if (FF.store && FF.store.on) FF.store.on(() => setTimeout(paint, 50)); } catch { /* optional */ }
    try { if (FF.gv && FF.gv.on) FF.gv.on(() => setTimeout(paint, 50)); } catch { /* optional */ }
    window.addEventListener('hashchange', () => setTimeout(paint, 100));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(start, 1500));
  else setTimeout(start, 1500);
  FF.sheetStatus = { paint };
})();
