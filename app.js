/* App shell: login gate, sidebar, topbar with PWA install + user menu v2, hash router, drawer.
   Data: FF.store + FF.gv preloaded on login, plus FF.preloader for all sheets in background — instant sheet open. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  // 🚀 v3.66 — Real workspace boot gate.
  // Splash is intentionally short: target 3–4 seconds. It must NEVER remain on screen
  // indefinitely because a slow/non-critical data source is still loading.
  const WORKSPACE_BOOT_MIN_MS = 900;   // v3.79 — login splash chhota (pehle 3000ms); Home ke sections data aate hi apne aap bharte hain
  const WORKSPACE_BOOT_MAX_MS = 3900;
  const workspaceBootStarted = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  let workspaceBootReleased = false;
  // Login ke baad splash wapas dikhane ke liye template (showLogin splash hata deta hai → login ke baad blank/atka dikhta tha)
  let bootTemplate = null;
  try { const b0 = document.getElementById('app-boot'); if (b0) bootTemplate = b0.cloneNode(true); } catch {}
  function reshowBoot() {
    try {
      if (document.getElementById('app-boot') || !bootTemplate) return;
      const b = bootTemplate.cloneNode(true);
      b.classList.remove('boot-exit');
      document.body.insertBefore(b, document.body.firstChild);
      workspaceBootReleased = false;
      document.body.classList.remove('workspace-ready');
      // safety: kuch bhi atke to 8 s me splash hat jaye
      setTimeout(() => { try { removeBootOverlay(); } catch {} }, 8000);
    } catch {}
  }
  // Hard safety cap: even if preload/render/storage hangs, the splash exits within 3.9s.
  setTimeout(() => {
    if (workspaceBootReleased) return;
    // Never reveal a blank white shell. If the initial async render is still running at the
    // 3.9s safety cap, reveal the real app shell with a lightweight skeleton immediately; the
    // pending render will replace it as soon as the data/page is ready.
    const main = document.getElementById('main');
    if (main && !main.innerHTML.trim()) {
      // Never show a generic waiting card. If the normal route render is still blocked at the
      // safety cap, paint the REAL Home module immediately; its own sections load data in the
      // background. The normal renderCurrent() may finish later and safely replace this root.
      try {
        const home = FF.pages && FF.pages.home;
        if (home && typeof home.render === 'function') {
          const root = document.createElement('div');
          root.className = 'page page-home';
          main.replaceChildren(root);
          main.setAttribute('aria-busy', 'false');
          Promise.resolve(home.render(root, {}, { bootGate: false })).catch((err) => console.warn('boot home fallback', err));
        } else {
          main.innerHTML = '<section class="card" style="min-height:180px;display:grid;place-items:center;text-align:center"><div><div style="font-size:34px">⚡</div><h2 style="margin:8px 0">Opening Home…</h2><p class="dim">Dashboard is starting.</p></div></section>';
        }
      } catch (err) {
        console.warn('boot home fallback', err);
      }
    }
    document.body.classList.add('ready');
    document.body.classList.add('workspace-ready');
    const boot = U_BOOT();
    if (boot) {
      workspaceBootReleased = true;
      boot.classList.add('boot-exit');
      setTimeout(() => { try { boot.remove(); } catch {} }, 360);
    }
  }, WORKSPACE_BOOT_MAX_MS);
  function U_BOOT() {
    try { return document.getElementById('app-boot'); } catch { return null; }
  }
  function bootElapsed() {
    const now = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    return now - workspaceBootStarted;
  }
  function bootSetMessage(title, sub) {
    try {
      const boot = U.$('#app-boot');
      if (!boot) return;
      const p = boot.querySelector('p'); const small = boot.querySelector('small');
      if (p && title) p.textContent = title;
      if (small && sub) small.textContent = sub;
    } catch {}
  }
  function removeBootOverlay() {
    const boot = U.$('#app-boot');
    if (!boot || workspaceBootReleased) return;
    workspaceBootReleased = true;
    document.body.classList.add('ready');
    document.body.classList.add('workspace-ready');
    boot.classList.add('boot-exit');
    setTimeout(() => { try { boot.remove(); } catch {} }, 360);
  }
  // auth.js calls this immediately after /api/auth/me. Keep the splash held for an authenticated
  // session; showLogin() still removes it normally when there is no authenticated user.
  window.__FF_FINISH_BOOT = () => {
    try {
      if (FF.auth && FF.auth.user) return; // onLogin() owns the authenticated boot release
    } catch {}
    removeBootOverlay();
  };
  async function releaseWorkspaceBoot() {
    const ghost = window.FF_GHOST;   // a refresh shows the remembered page (instant.js): nothing to wait for
    const wait = ghost && ghost.active ? 0 : Math.max(0, WORKSPACE_BOOT_MIN_MS - bootElapsed());
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    removeBootOverlay();
    if (ghost && ghost.active) ghost.ready();
  }

  const U = FF.util;
  const esc = U.esc;

  const PAGES = [
    // 🧹 v3.62 — retired pages (Operations Control Tower · Executive Cockpit · TV Mode · GV & FF
    // Commission Intelligence · Charts · Stock Forecasting · TL Scorecard · Stock Radar · poora
    // Workspace group · poora Wow Zone group) yahan se hata di gayi hain. Sidebar me nahi dikhti aur
    // inka module (lazy GROUPS) download bhi nahi hota. Purana bookmark/WhatsApp/notification link
    // khule to RETIRED_PAGES use safe page par redirect kar deta hai.
    { id: 'home', icon: '🏠', label: 'Home', desc: 'Highlights · GV & FF charts', perm: 'home', group: 'Management' },
    { id: 'aiAnalyst', icon: '🧠', label: 'AI Business Analyst', desc: 'GV + FF full review · what is driving growth · who is down · what to do next', perm: 'aiAnalyst', group: 'Management' },
    { id: 'addressBook', icon: '📍', label: 'Agents Address', desc: 'Agent address · mobile · pincode · TL — FF/GV filter · multi search · file upload', perm: 'addressBook', group: 'Management' },
    { id: 'agentFinder', icon: '🔎', label: 'Agent Finder', desc: 'Find agents by PIN, area, city, district, state, TL or name · nearest first · last 30 days and last sale', perm: 'addressBook', group: 'Management' },
    { id: 'tagIssued', icon: '🏷️', label: 'GV & FF Tag Issued', desc: 'Date-wise detailed issuance · VC4 vs Commercial', perm: 'tagIssued', group: 'Management' },
    { id: 'targets', icon: '🎯', label: 'Agent Targets', desc: 'Shortlist · target · progress · Excel', perm: 'targets', group: 'Management' },
    { id: 'tagRequest', icon: '🏷️', label: 'Tag Request', desc: 'IDFC agents · employee + har agent ka mobile/address/pincode + class-wise qty → admin table (select · print · approve)', perm: 'tagRequest', group: 'Management' },
    { id: 'masterSearch', icon: '🔎', label: 'Master Search', desc: 'GV + FF · name / ID / mobile → straight to the full profile (no list)', perm: 'masterSearch', group: 'Management' },
    { id: 'complaints', icon: '📨', label: 'Agents Complaints Summary', desc: 'Bank POS-complaint mails (Gmail) → case · VRN · tag · agent · TL · status (Pending / Solved by you / Bank) · date filters', perm: 'complaints', group: 'Management' },
    { id: 'tagInHand', icon: '🏷️', label: 'Tag In Hand', desc: 'Bank mail attachment (Tag In Hand Dated…) → month-wise table · FF/GV · TL · remark · bulk mail', perm: 'tagInHand', group: 'Management' },
    { id: 'reminders', icon: '⏰', label: 'Reminders', desc: 'Set a time and be reminded: popup with a bell and the robot, phone, Telegram', perm: 'settings', group: 'Management', adminOnly: true },
    { id: 'calls', icon: '📞', label: "Today's Calls", desc: 'The ten people to phone today and why, what they said, and what became of it', perm: 'settings', group: 'Management', adminOnly: true },
    { id: 'newIds', icon: '🆕', label: 'New IDs', desc: 'In EIR but not in Agent master (Sheet4) — name, ID, assistant, month-wise issuance', perm: 'newIds', group: 'Management' },
    { id: 'tagTracker', icon: '🧭', label: 'Tag Tracker', desc: 'Barcode · tag ID · vehicle number, one or thousands · first to last · where is it now · full movement · Excel', perm: 'barcodeChecker', group: 'Management' },
    { id: 'dashboard', icon: '📊', label: 'Dashboard', desc: 'FF + GV · KPIs & charts', perm: 'dashboard', group: 'Reports', twin: 'gvDashboard' },
    { id: 'trend', icon: '📈', label: 'Trend', desc: 'FF + GV · daily · monthly · last vs current', perm: 'trend', group: 'Reports', twin: 'gvTrend' },
    { id: 'performance', icon: '🏆', label: 'Performance', desc: 'FF + GV · agents & TLs', perm: 'performance', group: 'Reports', twin: 'gvPerformance' },
    { id: 'stock', icon: '📦', label: 'Stock', desc: 'FF + GV · search · pivot · Excel', perm: 'stock', group: 'Reports', twin: 'gvStock' },
    { id: 'gvDashboard', icon: '🚀', label: 'GV Partner Dashboard', desc: 'GV issuance · stock · performance', perm: 'gvDashboard', group: 'Reports', twinOf: 'dashboard' },
    { id: 'gvTrend', icon: '📈', label: 'GV Trend', desc: 'GV Master daily / monthly', perm: 'gvTrend', group: 'Reports', twinOf: 'trend' },
    { id: 'gvPerformance', icon: '🏆', label: 'GV Performance', desc: 'GV agents & TLs (GV REPORT)', perm: 'gvPerformance', group: 'Reports', twinOf: 'performance' },
    { id: 'gvStock', icon: '📦', label: 'GV Stock', desc: 'Tag Assignment stock search', perm: 'gvStock', group: 'Reports', twinOf: 'stock' },
    { id: 'gvStockReport', icon: '📋', label: 'GV Stock Report', desc: 'GV REPORT · agent, TL, class & dispatch', perm: 'gvStockReport', group: 'GV Partner' },
    { id: 'gvApiReport', icon: '🛰️', label: 'GV API Report', desc: 'Direct API · date range · agent/TL filter · VRN/tag multi-search · commission class-wise', perm: 'gvApiReport', group: 'GV Partner', adminOnly: true },
    { id: 'fastagMapping', icon: '🔗', label: 'FASTag Mapping', desc: 'StockDataa lookup · barcode range / tag ID / agent mapping · CSV', perm: 'fastagMapping', group: 'GV Partner', adminOnly: true },
    { id: 'dataQuality', icon: '🕵️', label: 'Anomaly Detective', desc: 'Issuance drops · zero-activity agents · duplicate IDs · data mismatches', perm: 'dataQuality', group: 'Cross Channel' },
    { id: 'timeMachine', icon: '🕰️', label: 'Time Machine', desc: 'Stock of any saved day · what changed · morning report · backup · live site watch (Mac)', perm: 'settings', group: 'Management', adminOnly: true },
    { id: 'dispatchPlan', icon: '🚚', label: 'Dispatch Planner', desc: 'Auto box plan · printable pick-list · WhatsApp', perm: 'dispatchPlan', group: 'Cross Channel' },
    { id: 'multiCustomer', icon: '👥', label: 'Multiple Customer ID', desc: 'EIR customer IDs with 2+ tags — month-wise count, issuing agent (from GV Master too), channel', perm: 'multiCustomer', group: 'Cross Channel' },
    { id: 'directAgents', icon: '🧍', label: 'Direct Agents & TLs', desc: 'FF: TL Name APS · GV: TL ID + Name blank — ek hi rule poore site par', perm: 'directAgents', group: 'Cross Channel' },
    { id: 'npciStatus', icon: '🛰️', label: 'NPCI Status', desc: 'Tag ID / VRN / Chassis → NPCI status · bulk + CSV', perm: 'npci', group: 'Cross Channel' },
    { id: 'invRecon', icon: '🧾', label: 'Inventory Reconciliation', desc: 'GV + FF direct agents & TLs · tag age 1-3 / 3-5 / 5-6 / 6m+ · as-on date · Excel / ZIP', perm: 'invRecon', group: 'Reports' },
    { id: 'help', icon: '❔', label: 'Help Center', desc: 'How every page works, common questions, and what changed in the site', group: 'Management' },
    { id: 'renderMeter', icon: '📉', label: 'Render Limits', desc: 'Admin · Render free plan this month: bandwidth of 5 GB, awake hours of 750, day by day and the biggest senders', perm: 'settings', group: 'Management', adminOnly: true },
    { id: 'dataStatus', icon: '🖥️', label: 'Data Status', desc: 'Mac only · every sheet the site and the robot use: last changed, last read, ready or not, next check', perm: 'settings', group: 'Management', adminOnly: true, macOnly: true },
    { id: 'sheetGuard', icon: '🛡️', label: 'Sheet Guard', desc: 'Every sheet at a glance: updated or not, what is wrong · parcels of both courier sheets with tracking and status', perm: 'settings', group: 'Management', adminOnly: true },
    { id: 'monthVideo', icon: '🎬', label: 'Month Video', desc: 'A 30 second film of any month: TL race, classes, best day, total · with sound · MP4 for WhatsApp', perm: 'monthVideo', group: 'Reports' },
    { id: 'chassisClosure', icon: '🚚', label: 'Chassis Tag Closure Report', desc: 'IDFC auto-closed chassis tags · agent-wise closures · negative balance · day / class-wise · 95 days', perm: 'chassisClosure', group: 'Reports' },
    { id: 'tollDebit', icon: '🛣', label: 'Toll Debit', desc: 'Daily toll debit · date-wise · class-wise (TVC) · count + ₹', perm: 'tollDebit', group: 'Reports' },
    { id: 'agentsOverview', icon: '🧮', label: 'GV & FF Agents Summary', desc: 'Agents with stock · direct vs TL · active vs inactive · clickable lists', perm: 'agentsOverview', group: 'Reports' },
    { id: 'ffAgentSummary', icon: '📄', label: 'Agent / TL Summary', desc: 'FF + GV · agent or TL → stock · issuance · ageing · PDF', perm: 'ffAgentSummary', group: 'Reports', twin: 'gvAgentSummary' },
    { id: 'gvAgentSummary', icon: '📄', label: 'Agent / TL Summary', desc: 'GV agent or TL → stock · issuance · ageing · PDF', perm: 'gvAgentSummary', group: 'Reports', twinOf: 'ffAgentSummary' },
  ];
  const GROUP_ICON = { 'Reports': '📊', 'Management': '🧭', 'First Forward': '🟦', 'GV Partner': '🟩', 'Cross Channel': '🔗', 'Workspace': '🗂️', 'Account': '👤', 'Wow Zone': '🎉' };
  // ── 🧹 v3.62 · RETIRED PAGES ────────────────────────────────────────────────────────────────────
  // Ye pages app se hata di gayi hain (client request: sirf kaam ki cheezein — site halki aur phone
  // par smooth). Modules disk par hain (koi old code crash na ho), par:
  //   • PAGES/lazy GROUPS me nahi → koi download/parse nahi,
  //   • old bookmark / WhatsApp link / notification link khule to yahan se redirect ho jaata hai.
  // Naya page add karna ho to sirf upar PAGES me line daalo — yahan nothing chhedna padta.
  const RETIRED_PAGES = {
    controlTower: 'home', executive: 'home', tv: 'home',
    ffCommission: 'home', gvCommission: 'gvDashboard',
    charts: 'home', forecast: 'stock', tlScorecard: 'performance', stockRadar: 'stock',
    savedViews: 'home', reportStudio: 'home', followups: 'home',
    arena: 'home', fame: 'home', warRoom: 'home', activity: 'home', network: 'home',
    radar: 'home', reportCards: 'home', sprints: 'home',
    // v242 — site halki: ye pages / sheet tabs sidebar se hata diye (old link khule to Home)
    rangeReport: 'home', teamMap: 'home', masterStock: 'home', newAgents: 'home',
    fastagChampions: 'performance', unusual: 'home', dualChannel: 'home', gvPayout: 'gvDashboard',   // v3.125.579 — pages hata di gayi
    // v3.80 — GV vs First Forward page hata diya (old link khule to Dashboard)
    compare: 'dashboard'
  };
  const HIDDEN_SHEETS = new Set(['StockDataa', 'REPORT', 'GV Master', 'GV REPORT', 'Tag Assignment']);
  const retiredTarget = (id) => (Object.prototype.hasOwnProperty.call(RETIRED_PAGES, id) ? RETIRED_PAGES[id] : '');
  const pageDef = (id) => PAGES.find((p) => p.id === id) || null;
  let current = { page: '', params: {}, token: 0 };

  // ---- shared shell state -------------------------------------------------------------------------
  const readLocalJson = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : fallback; } catch { return fallback; } };
  const writeLocalJson = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ } };
  // Shared cross-page workspace filters were removed: each report now owns its own filters.
  // Clear any old saved filter snapshot so it cannot silently constrain data after an upgrade.
  function currentFilterValues() {
    const params = current.params || {};
    return {
      period: params.period || 'month', month: params.month || '',
      channel: params.channel || params.ch || '', tl: params.tl || '', agent: params.agent || '', cls: params.cls || ''
    };
  }
  function clearGlobalFilters() {
    try { localStorage.removeItem('ff_global_filters'); } catch { /* private mode */ }
    updateParams({ period: '', channel: '', ch: '', tl: '', agent: '', cls: '', month: '', from: '', to: '', date: '' });
  }
  function renderGlobalFilters() {
    const bar = U.$('#global-filter-bar');
    if (bar) { bar.hidden = true; bar.replaceChildren(); }
    try { localStorage.removeItem('ff_global_filters'); } catch { /* private mode */ }
  }
  // v3.59 — Bottom bar icons are inline SVG, not emoji. Emoji (🏷️ 🔔 ⌂ ★ ☰) render at different
  // sizes/weights per phone and are missing on many Android devices → the bar looked misaligned.
  // One 24×24 stroke icon set now keeps every tab the same size, baseline and visual weight.
  const NAV_ICONS = {
    home: '<path d="M3.6 10.9 12 3.9l8.4 7"/><path d="M6.2 9.6V19a1.4 1.4 0 0 0 1.4 1.4h2.9v-4.7h3v4.7h2.9A1.4 1.4 0 0 0 17.8 19V9.6"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
    tag: '<path d="M20.4 13.4 13.4 20.4a2 2 0 0 1-2.8 0l-7-7A2 2 0 0 1 3 12V4.5A1.5 1.5 0 0 1 4.5 3H12a2 2 0 0 1 1.4.6l7 7a2 2 0 0 1 0 2.8Z"/><circle cx="7.9" cy="7.9" r="1.4"/>',
    bell: '<path d="M6.4 9.7a5.6 5.6 0 0 1 11.2 0c0 3.3.8 4.8 1.6 5.7.4.5 0 1.3-.7 1.3H5.5c-.7 0-1.1-.8-.7-1.3.8-.9 1.6-2.4 1.6-5.7Z"/><path d="M9.9 19.6a2.2 2.2 0 0 0 4.2 0"/>',
    team: '<path d="M8.2 20.4h7.6"/><path d="M12 16.7v3.7"/><path d="M6.6 4.6h10.8v4.5a5.4 5.4 0 0 1-10.8 0V4.6Z"/><path d="M6.6 6.6H4.9a2 2 0 0 0 2 3.6"/><path d="M17.4 6.6h1.7a2 2 0 0 1-2 3.6"/>',
    more: '<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>',
    clipboard: '<rect x="5.5" y="4.5" width="13" height="16" rx="2"/><path d="M9.2 4.5V3.6a1 1 0 0 1 1-1h3.6a1 1 0 0 1 1 1v.9"/><path d="M8.7 10h6.6"/><path d="M8.7 13.5h6.6"/><path d="M8.7 17h3.8"/>'
  };
  const navIcon = (key) => `<svg class="mnav-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" focusable="false" aria-hidden="true">${NAV_ICONS[key] || NAV_ICONS.more}</svg>`;

  function renderMobileNav() {
    const nav = U.$('#mobile-nav');
    if (!nav) return;
    if (!FF.auth || !FF.auth.user) {
      nav.hidden = true;
      nav.replaceChildren();
      document.body.classList.remove('has-mobile-nav');
      return;
    }
    // Native-app style: keep six primary destinations/actions visible and thumb-friendly.
    // Search has its own bottom-tab shortcut; More exposes every route.
    const items = [
      { kind: 'route', id: 'home', icon: 'home', label: 'Home' },
      { kind: 'action', id: 'search', icon: 'search', label: 'Search' },
      { kind: 'route', id: 'tagIssued', icon: 'tag', label: 'Tags' },
      { kind: 'action', id: 'notifications', icon: 'bell', label: 'Alerts' },
      (FF.auth && FF.auth.can && FF.auth.can('tagRequest') && FF.auth.can('tagRequest') !== false
        ? { kind: 'route', id: 'tagRequest', icon: 'clipboard', label: 'Requests' }
        : { kind: 'route', id: 'performance', icon: 'team', label: 'Team' }),
      { kind: 'action', id: 'more', icon: 'more', label: 'More' }
    ];
    nav.hidden = false;
    document.body.classList.add('has-mobile-nav');
    nav.setAttribute('aria-label', 'Primary mobile navigation');
    nav.innerHTML = items.map((x) => {
      const active = x.kind === 'route' && current.page === x.id;
      if (x.kind === 'route') return `<a href="#/${x.id}" class="mobile-nav-item ${active ? 'active' : ''}" aria-label="${esc(x.label)}"><span aria-hidden="true">${navIcon(x.icon)}</span><small>${esc(x.label)}</small></a>`;
      const badge = x.id === 'notifications' ? '<b class="mobile-nav-badge" id="mobile-notification-count" hidden>0</b>' : '';
      const menuAttrs = x.id === 'more' ? ' aria-controls="sidebar" aria-expanded="false"' : '';
      return `<button type="button" class="mobile-nav-item mobile-nav-action" data-mobile-action="${x.id}" aria-label="${esc(x.label)}"${menuAttrs}><span aria-hidden="true">${navIcon(x.icon)}${badge}</span><small>${esc(x.label)}</small></button>`;
    }).join('');
    try {
      const count = FF.notifications && FF.notifications.countUnread ? FF.notifications.countUnread() : 0;
      const badge = U.$('#mobile-notification-count');
      if (badge) { badge.textContent = count > 99 ? '99+' : String(count); badge.hidden = count < 1; }
    } catch { /* notifications optional during boot */ }
  }
  function updateFocusMode(on) {
    const enabled = on === undefined ? document.documentElement.classList.toggle('focus-mode') : !!on;
    if (on !== undefined) document.documentElement.classList.toggle('focus-mode', enabled);
    try { localStorage.setItem('ff_focus_mode', enabled ? '1' : '0'); } catch {}
    const btn = U.$('#focus-toggle');
    if (btn) { btn.classList.toggle('active', enabled); btn.setAttribute('aria-pressed', String(enabled)); btn.title = enabled ? 'Exit focus mode' : 'Focus mode'; }
    document.body.classList.toggle('focus-mode', enabled);
    return enabled;
  }
  function renderA11yPanel() {
    const old = U.$('#a11y-panel'); if (old) old.remove();
    const state = readLocalJson('ff_a11y', { largeText: false, highContrast: false, reducedMotion: false });
    const pref = U.loaderPref ? U.loaderPref() : 'mix';
    const styles = ['mix', ...(U.LOADER_STYLES || [])];
    const loaderPick = U.loader ? `<div class="a11y-loader"><label>🌀 Loader style <select class="select small" data-a11y-loader>${styles.map((k) => `<option value="${k}" ${k === pref ? 'selected' : ''}>${esc((U.LOADER_LABELS || {})[k] || k)}</option>`).join('')}</select></label><div class="a11y-loader-preview" data-a11y-loader-preview>${pref === 'mix' ? U.LOADER_STYLES.map((k) => U.loader(k, { size: 'md' })).join('') : U.loader(pref, { size: 'lg' })}</div><small class="dim">The loader always runs — even when "Reduce motion" is ON on Mac/Windows, so you can tell data is loading (not stuck).</small></div>` : '';
    const panel = U.h(`<div class="a11y-panel" id="a11y-panel" role="dialog" aria-label="Accessibility mode"><div class="a11y-head"><b>Accessibility mode</b><button class="icon-btn small" data-a11y-close aria-label="Close">✕</button></div><p class="dim small">Readable, keyboard-friendly controls — settings persist on this device.</p><label><input type="checkbox" data-a11y="largeText" ${state.largeText ? 'checked' : ''}> Larger text</label><label><input type="checkbox" data-a11y="highContrast" ${state.highContrast ? 'checked' : ''}> High contrast + stronger borders</label><label><input type="checkbox" data-a11y="reducedMotion" ${state.reducedMotion ? 'checked' : ''}> Reduce motion (decorations off · loader keeps running)</label>${loaderPick}<button class="btn small" data-a11y-reset>Reset accessibility</button></div>`);
    document.body.appendChild(panel);
    const apply = (key, value) => { state[key] = value; writeLocalJson('ff_a11y', { ...state }); document.documentElement.classList.toggle(A11Y_CLASS[key], value); };
    panel.querySelectorAll('[data-a11y]').forEach((el) => el.addEventListener('change', () => apply(el.dataset.a11y, el.checked)));
    const pick = panel.querySelector('[data-a11y-loader]');
    if (pick) pick.addEventListener('change', () => {
      try { localStorage.setItem('ff_loader_style', pick.value); } catch { /* private mode */ }
      const box = panel.querySelector('[data-a11y-loader-preview]');
      if (box) box.innerHTML = pick.value === 'mix' ? U.LOADER_STYLES.map((k) => U.loader(k, { size: 'md' })).join('') : U.loader(pick.value, { size: 'lg' });
      U.toast(pick.value === 'mix' ? '🌀 Loader: a new style every time' : `🌀 Loader style: ${(U.LOADER_LABELS || {})[pick.value] || pick.value}`, 'ok');
    });
    panel.querySelector('[data-a11y-close]').addEventListener('click', () => panel.remove());
    panel.querySelector('[data-a11y-reset]').addEventListener('click', () => { writeLocalJson('ff_a11y', { largeText: false, highContrast: false, reducedMotion: false }); Object.values(A11Y_CLASS).forEach((c) => document.documentElement.classList.remove(c)); try { localStorage.removeItem('ff_loader_style'); } catch { /* */ } panel.remove(); });
  }
  // CSS classes (styles.css): a11y-large · a11y-contrast · a11y-motion — pehle JS galat naam lagata tha, toggles kaam nahi karte the.
  const A11Y_CLASS = { largeText: 'a11y-large', highContrast: 'a11y-contrast', reducedMotion: 'a11y-motion' };
  function applyA11y() {
    const state = readLocalJson('ff_a11y', {});
    Object.keys(A11Y_CLASS).forEach((key) => document.documentElement.classList.toggle(A11Y_CLASS[key], !!state[key]));
  }
  function maybeOnboarding() {
    if (!FF.auth.user || EMBED_LIVE) return;
    try { if (localStorage.getItem('ff_onboarding_seen') === '1') return; localStorage.setItem('ff_onboarding_seen', '1'); } catch { return; }
    setTimeout(() => {
      if (U.$('#onboarding-tour') || !document.body.classList.contains('ready')) return;
      const tour = U.h(`<div class="onboarding-backdrop" id="onboarding-tour" role="dialog" aria-modal="true" aria-labelledby="tour-title"><section class="onboarding-card"><div class="tour-kicker">FIRST FORWARD · QUICK TOUR</div><h2 id="tour-title">Your command center is ready</h2><p id="tour-copy">Use the sidebar for pages, each report’s own filters for its data, and <kbd>Ctrl</kbd> <kbd>K</kbd> to search or run commands.</p><div class="tour-progress" id="tour-progress">1 / 4</div><div class="onboarding-actions"><button class="btn" data-tour-skip>Skip</button><button class="btn primary" data-tour-next>Next →</button></div></section></div>`);
      document.body.appendChild(tour);
      const steps = [
        ['Navigation + reports', 'Sidebar groups your management, FF, GV and cross-channel work. Report filters stay local to the report you are viewing.'],
        ['Search + export', 'Press Ctrl / ⌘ + K for pages, agents, TLs, tags and calculations. Table toolbars provide density, columns and CSV export.'],
        ['Notifications + offline', 'The bell shows unread alerts and actions. The status dot tells you when the last snapshot is available; offline mode keeps the last known data.'],
        ['Personalise your workspace', 'Use 🎯 Focus mode for management screens, ♿ Accessibility mode for readable contrast and text, 🎨 theme packs, and Settings for profiles.']
      ];
      let i = 0;
      const draw = () => { U.$('#tour-title', tour).textContent = steps[i][0]; U.$('#tour-copy', tour).textContent = steps[i][1]; U.$('#tour-progress', tour).textContent = `${i + 1} / ${steps.length}`; U.$('[data-tour-next]', tour).textContent = i === steps.length - 1 ? 'Done ✓' : 'Next →'; };
      const close = () => tour.remove();
      U.$('[data-tour-skip]', tour).addEventListener('click', close);
      U.$('[data-tour-next]', tour).addEventListener('click', () => { if (i === steps.length - 1) close(); else { i++; draw(); } });
      draw();
    }, 1200);
  }

  // ---- language (English / हिंदी) — navigation & titles -----------------------------------------
  const HI_PAGES = {
    home: { label: 'होम', desc: 'हाइलाइट्स · GV और FF चार्ट' },
    tagIssued: { label: 'GV और FF टैग जारी', desc: 'तारीख़ अनुसार विस्तृत जारी · VC4 बनाम कॉमर्शियल' },
    targets: { label: 'एजेंट टार्गेट', desc: 'शॉर्टलिस्ट · टार्गेट · प्रोग्रेस · उपलब्धि इतिहास · TL रोलअप' },
    tagRequest: { label: 'टैग रिक्वेस्ट', desc: 'IDFC एजेंट · कर्मचारी + हर एजेंट का मोबाइल/पता/पिनकोड + क्लास-वार मात्रा → एडमिन टेबल (चुनें · प्रिंट · अप्रूव)' },
    rangeReport: { label: 'रेंज रिपोर्ट', desc: 'मनचाही तारीख़ रेंज · FF + GV संयुक्त · एक्सेल' },
    dashboard: { label: 'डैशबोर्ड', desc: 'KPI और चार्ट (EIR)' },
    trend: { label: 'ट्रेंड', desc: 'दैनिक · मासिक · पिछला बनाम चालू' },
    performance: { label: 'परफ़ॉर्मेंस', desc: 'एजेंट और TL (REPORT)' },
    stock: { label: 'स्टॉक', desc: 'सर्च · पिवट · एक्सेल (StockDataa)' },
    stockReport: { label: 'स्टॉक रिपोर्ट', desc: 'REPORT · एजेंट और TL अनुसार स्टॉक' },
    gvDashboard: { label: 'GV पार्टनर डैशबोर्ड', desc: 'GV जारी · स्टॉक · परफ़ॉर्मेंस' },
    gvTrend: { label: 'GV ट्रेंड', desc: 'GV मास्टर दैनिक / मासिक' },
    gvPerformance: { label: 'GV परफ़ॉर्मेंस', desc: 'GV एजेंट और TL (GV REPORT)' },
    gvStock: { label: 'GV स्टॉक', desc: 'टैग असाइनमेंट स्टॉक सर्च' },
    gvPayout: { label: 'कमीशन पेआउट', desc: 'एजेंट · TL · कमीशन · टैग' },
    gvStockReport: { label: 'GV स्टॉक रिपोर्ट', desc: 'एजेंट · TL · क्लास · डिस्पैच' },
    dispatchPlan: { label: 'डिस्पैच प्लानर', desc: 'ऑटो बॉक्स प्लान · प्रिंट पिक-लिस्ट · WhatsApp' },
    compare: { label: 'GV बनाम फर्स्ट फॉरवर्ड', desc: 'दोनों की तुलना' },
    settings: { label: 'सेटिंग्स' },
    addressBook: { label: 'एजेंट एड्रेस', desc: 'एजेंट का पता · मोबाइल · पिनकोड · TL — FF/GV फ़िल्टर · मल्टी सर्च · फ़ाइल अपलोड' },
    aiAnalyst: { label: 'AI बिज़नेस एनालिस्ट', desc: 'GV + FF पूरा रिव्यू · ग्रोथ किसकी वजह से · कौन डाउन' },
    newAgents: { label: 'नए एजेंट और TL बदलाव', desc: 'नए एजेंट · TL बदला / हटा — FF + GV अलग टेबल' },
    directAgents: { label: 'डायरेक्ट एजेंट और TL', desc: 'FF: TL Name APS · GV: TL ID + Name खाली — पूरी साइट पर एक ही नियम' },
    fastagChampions: { label: 'फास्टैग चैंपियंस', desc: 'टॉप एजेंट/TL — VC4, कॉमर्शियल, चेसिस, रिप्लेसमेंट, रॉन्ग VRN · FF और GV' },
  };
  const HI_GROUPS = { 'Management': 'मैनेजमेंट', 'First Forward': 'फर्स्ट फॉरवर्ड', 'GV Partner': 'जीवी पार्टनर', 'Cross Channel': 'क्रॉस चैनल', 'Workspace': 'वर्कस्पेस', 'Account': 'अकाउंट', 'Sheets': 'शीट्स' };
  const EN_PAGES = {
    home: { desc: 'Highlights · GV & FF charts' },
    tagIssued: { desc: 'Date-wise detailed issuance · VC4 vs Commercial' },
    targets: { desc: 'Shortlist agents · set targets · track progress · Excel' },
    rangeReport: { desc: 'Pick any from→to dates · FF + GV combined · Excel' },
    tv: { desc: 'Big-screen rotation · auto slides · fullscreen' },
    compare: { desc: 'Side-by-side comparison of both channels' },
    stock: { desc: 'FF + GV · search · pivot · Excel' },
    tagRequest: { desc: 'Agents\' tag requests · approve · print · dispatch' },
    addressBook: { desc: 'Agent address · mobile · pincode · TL · upload' },
    aiAnalyst: { desc: 'GV + FF review · what grew · who is down · what to do' },
    masterSearch: { desc: 'GV + FF · name / ID / mobile → full profile' },
    directAgents: { desc: 'Agents without a TL · FF + GV' },
    newAgents: { desc: 'New agents · TL changes · FF + GV' }
  };
  // Exact textContent translations for page heads + common buttons (applied after every render).
  const TEXT = {
    hi: {
      '📊 Dashboard': '📊 डैशबोर्ड',
      'Summary · EIR issuance + StockDataa inventory · VC4 vs Commercial': 'सारांश · EIR जारी + स्टॉकडेटा इन्वेंटरी · VC4 बनाम कॉमर्शियल',
      '📦 Stock / Inventory': '📦 स्टॉक / इन्वेंटरी',
      'StockDataa — agent / TL / class wise stock · VC4 vs Commercial · pivot + Excel export': 'स्टॉकडेटा — एजेंट / TL / क्लास अनुसार स्टॉक · VC4 बनाम कॉमर्शियल · पिवट + एक्सेल',
      '⚖️ GV vs First Forward': '⚖️ GV बनाम फर्स्ट फॉरवर्ड',
      '🎯 Agent Targets': '🎯 एजेंट टार्गेट',
      '⚙️ Settings': '⚙️ सेटिंग्स',
      '↻ Refresh': '↻ रिफ्रेश',
      '🖨 PDF / Print': '🖨 PDF / प्रिंट',
      '📋 Copy summary': '📋 सारांश कॉपी करें',
      '⬇ Excel (Summary + StockDataa rows)': '⬇ एक्सेल (सारांश + स्टॉकडेटा पंक्तियाँ)',
      '⬇ Excel bundle': '⬇ एक्सेल बंडल',
      '💾 Save targets': '💾 टार्गेट सेव करें',
      '⬇ Excel': '⬇ एक्सेल',
      '✕ Clear': '✕ साफ़ करें',
      '☑ Visible select': '☑ दिख रहे चुनें',
      '✕ Selection clear': '✕ चयन हटाएँ',
      '📴 Offline — showing the last loaded data': '📴 ऑफलाइन — आखिरी लोड हुआ डेटा दिख रहा है'
    },
    en: {
      '📴 Offline — showing the last loaded data': '📴 Offline — showing last loaded data'
    }
  };
  const LANGS = [['en', '🇬🇧 English'], ['hi', '🇮🇳 हिंदी']];   // English is the default; Hinglish option removed
  function lang() { try { return localStorage.getItem('ff_lang') === 'hi' ? 'hi' : 'en'; } catch { return 'en'; } }
  function setLang(v) {
    try { localStorage.setItem('ff_lang', v); } catch {}
    if (FF.i18n) FF.i18n.set(v);
    renderSidebar();
    renderTopUser();
    applyThemeMode();
    const msg = v === 'hi' ? 'भाषा बदल गई — पूरी साइट हिंदी में है ✓' : v === 'en' ? 'Language changed — whole site is now in English ✓' : 'Language changed — the whole site is in English ✓';
    U.toast(msg, 'ok');
    renderCurrent();                                  // page dobara render (source Hinglish se)
    if (FF.i18n) FF.i18n.translateTitle(v);
  }
  function toggleLangMenu() {
    const old = U.$('#lang-pop'); if (old) { old.remove(); return; }
    const btn = U.$('#lang-toggle'); if (!btn || !btn.parentElement) return;
    const pop = document.createElement('div');
    pop.id = 'lang-pop'; pop.className = 'lang-pop';
    const cur = lang();
    pop.innerHTML = LANGS.map(([v, l]) => `<button type="button" class="lang-opt ${cur === v ? 'on' : ''}" data-lang="${v}">${l}${cur === v ? ' ✓' : ''}</button>`).join('');
    btn.parentElement.style.position = 'relative';
    btn.parentElement.appendChild(pop);
    pop.addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (!b) return; pop.remove(); if (b.dataset.lang !== cur) setLang(b.dataset.lang); });
    setTimeout(() => {
      document.addEventListener('click', function close(ev) {
        if (pop && !pop.contains(ev.target) && ev.target !== btn) { if (pop.parentElement) pop.remove(); document.removeEventListener('click', close); }
      });
    }, 10);
  }
  function pageLabel(p) {
    if (lang() === 'hi' && HI_PAGES[p.id]) return { ...p, ...HI_PAGES[p.id] };
    if (lang() === 'en' && EN_PAGES[p.id]) return { ...p, ...EN_PAGES[p.id] };
    return p;
  }
  const groupLabel = (g) => (lang() === 'hi' && HI_GROUPS[g] ? HI_GROUPS[g] : g);
  /** 🌐 Site-wide language: poori DOM walk hoti hai — text nodes + title/placeholder/aria-label.
      Tables, KPI cards, badges, drawers, notifications, dynamic messages — sab translate. */
  function translateDom(root) {
    const mode = lang();
    if (mode === 'hinglish') return;
    const el = root || document.body;
    if (!el) return;
    if (FF.i18n) FF.i18n.translateTree(el, mode);
  }

  // ---- theme (light / dark) ---------------------------------------------------------------------
  // 🌙 Dark mode is opt-in. Legacy ff_theme=dark is ignored once for old sessions so the
  // dashboard never opens dark accidentally; after the user explicitly toggles the toolbar, the
  // chosen theme is persisted normally.
  function themeMode() {
    try {
      const explicit = localStorage.getItem('ff_theme_explicit');
      if (explicit === 'dark' || explicit === 'light' || explicit === 'auto') return explicit;
      return 'light';
    } catch { return 'light'; }
  }
  /** 'auto' follows the phone/computer setting (dark at night when the OS does it). */
  function resolvedTheme() {
    const m = themeMode();
    if (m !== 'auto') return m;
    try { return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; }
  }
  function applyThemeMode() {
    const mode = themeMode();
    const packMode = document.documentElement.dataset.themePack && window.FF_PACK_MODES && window.FF_PACK_MODES[document.documentElement.dataset.themePack];
    document.documentElement.dataset.theme = packMode || resolvedTheme();
    const b = U.$('#theme-toggle');
    if (b) {
      const glyph = mode === 'dark' ? '☀️' : mode === 'auto' ? '🌓' : '🌙';
      const svg = FF.icons && FF.icons.fromEmoji ? FF.icons.fromEmoji(glyph, 18) : '';
      if (svg) { b.innerHTML = svg; b.classList.add('ico-svg'); } else b.textContent = glyph;
      b.title = mode === 'dark' ? 'Dark mode on — tap for Auto (system)' : mode === 'auto' ? 'Auto (system) — tap for Light' : 'Light mode — tap for Dark';
    }
    if (mode === 'auto' && !applyThemeMode.watching && window.matchMedia) {
      try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (themeMode() === 'auto') applyThemeMode(); }); applyThemeMode.watching = true; } catch { /* old browser */ }
    }
  }
  function toggleThemeMode() {
    // A theme pack fixes its own light/dark look — the toolbar toggle first returns to the default theme.
    const curPack = document.documentElement.dataset.themePack;
    // 💙 v223 — default Desk look: 🌙 = Midnight Navy (dark), dobara tap = wapas Desk
    if (curPack === 'desk' || curPack === 'midnight') {
      const to = curPack === 'desk' ? 'midnight' : 'desk';
      if (FF.wowzone && FF.wowzone.applyThemePack) { FF.wowzone.applyThemePack(to); return; }
      const r = document.documentElement;
      r.dataset.themePack = to; r.dataset.theme = to === 'midnight' ? 'dark' : 'light';
      try { localStorage.setItem('ff_theme_pack', to); } catch { /* ignore */ }
      try { if (FF.charts && FF.charts.syncPackPalette) FF.charts.syncPackPalette(); if (FF.app && FF.app.renderCurrent) setTimeout(() => FF.app.renderCurrent(), 40); } catch { /* ignore */ }
      return;
    }
    if (curPack && FF.wowzone && FF.wowzone.applyThemePack) {
      FF.wowzone.applyThemePack('default');
      U.toast('Theme pack off — default theme. Tap again for dark / auto.', 'info');
      return;
    }
    const next = ({ light: 'dark', dark: 'auto', auto: 'light' })[themeMode()] || 'dark';
    try {
      localStorage.setItem('ff_theme_explicit', next);
      localStorage.setItem('ff_theme', next); // backward-compatible with older code.
    } catch {}
    applyThemeMode();
  }
  // ---- chart PNG buttons -------------------------------------------------------------------------
  function enhanceCharts(root) {
    if (!FF.charts || !FF.charts.download) return;
    U.$$('[data-cid]', root || document).forEach((el) => {
      if (!el || typeof el.appendChild !== 'function' || typeof el.getAttribute !== 'function') return;
      const cid = el.getAttribute('data-cid');
      if (!cid || el.querySelector('.chart-dl')) return;
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'chart-dl'; btn.textContent = '📷';
      btn.title = 'Chart PNG download'; btn.setAttribute('aria-label', 'Chart PNG download');
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const cardEl = el.closest ? el.closest('.card') : null;
        const h = cardEl && cardEl.querySelector ? cardEl.querySelector('.card-head h3') : null;
        FF.charts.download(cid, U.slug((h && h.textContent ? h.textContent : 'chart').replace(/[^\w\s-]/g, '').trim() || 'chart'));
        U.toast('Chart PNG is downloading ✓', 'ok');
      });
      el.appendChild(btn);
    });
  }
  try { document.documentElement.dataset.theme = themeMode(); } catch {}

  // Filter badalne par kabhi kabhi nayi hash purani jaisi hi hoti hai (jaise "This month" jab pehle
  // se month hi tha). Us case me location.hash event nahi aata aur page old hi rehta tha — isliye
  // jab hash same ho to ye override memory me rakha jaata hai aur page khud dobara render hota hai.
  let paramOverride = null;
  // ⚡ v3.23 — page id resolve kabhi bhi FF.pages registry par depend NAHI karega. Lazy modules
  // (settings, wow, insights, gvpages …) apna FF.pages[name] tab register karte hain jab wo load
  // hon — isliye old `if (!FF.pages[page]) → firstAllowedPage()` har lazy page ko pehle click
  // par chup-chaap Home par bhej deta tha, aur uske baad wahi link dobara click karne par hash
  // same hone se kuch hota hi nahi tha ("panel ke option khulte hi nahi"). Ab PAGES registry
  // (app.js ka pageDef) bhi valid maana jaata hai — module aage se load ho jayega (lazy.ensure).
  const PAGE_ALIAS = { barcodeChecker: 'tagTracker', bulkTagStatus: 'tagTracker', gvPartner: 'gvDashboard', gvd: 'gvDashboard', 'gv-ff': 'tagIssued' };
  function pageKnown(id) {
    if (!id) return false;
    if (id === 'sheet' || id === 'settings') return true;
    if (pageDef(id)) return true;                 // app registry — module load hone se PEHLE bhi valid
    return !!(FF.pages && FF.pages[id]);          // dynamically registered pages (tests/legacy)
  }
  /** Hash ke page id ko valid page me resolve karo (alias map + unknown fallback). */
  function resolvePage(id) {
    if (!id) return firstAllowedPage();
    if (PAGE_ALIAS[id]) return PAGE_ALIAS[id];
    // 🧹 v3.62 — hata di gayi page par old link (bookmark / WhatsApp / notification) aaye to
    // yahin safe page resolve ho jaata hai — koi adhoora render ya blank screen nahi.
    const retired = retiredTarget(id);
    if (retired) return FF.auth.can && !FF.auth.can(retired) ? firstAllowedPage() : retired;
    return pageKnown(id) ? id : firstAllowedPage();
  }
  function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [pathPart, queryPart] = raw.split('?');
    const segs = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
    const params = {};
    new URLSearchParams(queryPart || '').forEach((v, k) => { params[k] = v; });
    const initialRoute = segs.length ? null : firstAllowedRoute();
    let page = segs[0] || initialRoute.page;
    if (page === 'sheet') {
      params.name = segs.length ? segs.slice(1).join('/') : (initialRoute.params.name || '');
    }
    page = resolvePage(page);
    if (paramOverride && paramOverride.hash === location.hash && paramOverride.page === page) {
      Object.assign(params, paramOverride.params);
    }
    return { page, params };
  }
  function buildHash(page, params) {
    const p = { ...params };
    let path = `#/${page}`;
    if (page === 'sheet') { path += `/${encodeURIComponent(p.name || '')}`; delete p.name; }
    const q = new URLSearchParams();
    Object.entries(p).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, v); });
    const qs = q.toString();
    return qs ? `${path}?${qs}` : path;
  }
  function navigate(page, params) {
    const next = buildHash(page, params || {});
    if (location.hash === next) {
      // Same URL — hashchange nahi aayega. Params memory me rakh kar page ko khud refresh karo,
      // warna filter badalne par kuch hota hi nahi dikhta (old bug).
      paramOverride = { hash: next, page, params: { ...(params || {}) } };
      renderCurrent();
      return;
    }
    paramOverride = null;
    location.hash = next;
  }
  function updateParams(patch) { navigate(current.page, { ...current.params, ...patch }); }
  function pagePerm(page, params) {
    if (page === 'sheet') return `sheet:${(params && params.name) || ''}`;
    if (page === 'settings') return null;
    const p = pageDef(page);
    return p ? p.perm : null;
  }
  function featOk(p) {
    if (p.adminOnly && !FF.auth.isAdmin()) return false; // 👁 preview me target ke hisaab se
    if (p.macOnly && !FF.isMac) return false;   // v3.125.1072 — only the Mac copy has this page
    return !p.feat || !FF.config.features || FF.config.features[p.feat] !== false;
  }
  function allowed(page, params) { const perm = pagePerm(page, params); const p = pageDef(page); if (p && !featOk(p)) return false; return !perm || FF.auth.can(perm); }
  function enabledTabs() { return (FF.config.allTabs ? FF.config.allTabs(true) : (FF.config.sheets || [])).filter((t) => !HIDDEN_SHEETS.has(t.id)); }
  function firstAllowedRoute() {
    if (FF.auth.can('home')) return { page: 'home', params: {} };
    const p = PAGES.find((x) => x.perm !== 'home' && featOk(x) && FF.auth.can(x.perm));
    if (p) return { page: p.id, params: {} };
    const s = enabledTabs().find((x) => FF.auth.can(`sheet:${x.id}`));
    return s ? { page: 'sheet', params: { name: s.id } } : { page: 'settings', params: {} };
  }
  function firstAllowedPage() { return firstAllowedRoute().page; }

  // ---- sidebar ----
  // ✏️ v3.125.484 — line icons (har phone par ek jaise; emoji har device par alag dikhte the). html.ff-line-ico par hi.
  const LI = (d) => `<svg class="li" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const LINE_ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    aiAnalyst: '<path d="M12 3a4 4 0 0 0-4 4v1a3 3 0 0 0-2 5 3 3 0 0 0 2 5 4 4 0 0 0 8 0 3 3 0 0 0 2-5 3 3 0 0 0-2-5V7a4 4 0 0 0-4-4z"/><path d="M12 3v18"/>',
    addressBook: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    agentFinder: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/><path d="M11 14.5s-2.6-2.3-2.6-4.3a2.6 2.6 0 0 1 5.2 0c0 2-2.6 4.3-2.6 4.3z"/>',
    tagIssued: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
    targets: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
    tagRequest: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1"/><path d="M9 11h6M9 15h4"/>',
    masterSearch: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
    complaints: '<path d="M4 5h16v11H8l-4 4z"/><path d="M12 8v3M12 13.5v.5"/>',
    tagInHand: '<path d="M7 11V6a2 2 0 0 1 4 0v5"/><path d="M11 10V5a2 2 0 0 1 4 0v6"/><path d="M15 11V8a2 2 0 0 1 4 0v6a7 7 0 0 1-7 7 6 6 0 0 1-5-3l-3-5a2 2 0 0 1 3-2l1 1"/>',
    calls: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    newIds: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    tagTracker: '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H15a3.5 3.5 0 0 0 0-7H9a3.5 3.5 0 0 1 0-7h6.5"/>',
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    performance: '<path d="M8 21h8M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
    stock: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',
    gvDashboard: '<path d="M5 15c-1.5 1.5-2 5-2 5s3.5-.5 5-2"/><path d="M9 15 6 12a12 12 0 0 1 12-9 12 12 0 0 1-9 12z"/><circle cx="14.5" cy="9.5" r="1.5"/>',
    gvStockReport: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    gvApiReport: '<path d="M4 12a8 8 0 0 1 16 0"/><path d="M8 12a4 4 0 0 1 8 0"/><circle cx="12" cy="12" r="1"/><path d="M12 13v8"/>',
    gvPayout: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v.01M18 15v.01"/>',
    fastagMapping: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    dataQuality: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    dispatchPlan: '<path d="M3 6h11v10H3z"/><path d="M14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    multiCustomer: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
    directAgents: '<circle cx="12" cy="7.5" r="3.5"/><path d="M5 21a7 7 0 0 1 14 0"/>',
    unusual: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.01"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><path d="M12 17h.01"/>',
    reminders: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M5 3L2.5 5.5M19 3l2.5 2.5"/>',
    renderMeter: '<path d="M12 14l4-4"/><path d="M3.3 17a9 9 0 1 1 17.4 0"/><circle cx="12" cy="14" r="1.5"/>',
    dataStatus: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M7 12l3-3 2 2 4-4"/>',
    sheetGuard: '<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.600-1 8-4.500 8-9V6z"/><path d="m9 12 2 2 4-4"/>',
    monthVideo: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    chassisClosure: '<rect x="1" y="6" width="14" height="10" rx="1"/><path d="M15 9h4l3 3v4h-7"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>',
    tollDebit: '<path d="M6 21 9 3M18 21 15 3"/><path d="M12 5v2M12 11v2M12 17v2"/>',
    agentsOverview: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
    timeMachine: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3.5 2"/>',
    invRecon: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 15l2.5 2.5L16 12"/>',
    ffAgentSummary: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/>',
    fastagChampions: '<path d="m12 3 2.7 5.5 6 .9-4.4 4.2 1 6L12 16.8 6.7 19.6l1-6L3.3 9.4l6-.9z"/>',
    npciStatus: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'
  };
  // twins + similar pages
  Object.assign(LINE_ICONS, { gvTrend: LINE_ICONS.trend, gvPerformance: LINE_ICONS.performance, gvStock: LINE_ICONS.stock, gvAgentSummary: LINE_ICONS.ffAgentSummary, dualChannel: LINE_ICONS.fastagMapping, search: LINE_ICONS.masterSearch,
    notifications: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10 21a2 2 0 0 0 4 0"/>', more: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>' });
  const sideIcon = (id, icon) => (LINE_ICONS[id] ? `<span class="ni-emoji">${icon}</span>${LI(LINE_ICONS[id])}` : icon);
  FF.lineIcon = (id) => (LINE_ICONS[id] ? LI(LINE_ICONS[id]) : '');
  function navItem(id, icon, label, desc, active, href, badge) {
    return `<a class="nav-item ${active ? 'active' : ''}" data-page="${id}" href="${href}"><span class="nav-ico">${sideIcon(id, icon)}</span><span class="nav-text"><b>${esc(label)}</b><small>${esc(desc || '')}${badge || ''}</small></span></a>`;
  }
  // ⏳ Pending account approvals (admin) — sidebar Settings item par live badge.
  let pendingSignups = 0;
  function setPendingSignups(n) { pendingSignups = Math.max(0, Number(n) || 0); }
  function refreshPendingBadge() {
    if (!FF.auth.isAdmin || !FF.auth.isAdmin()) return Promise.resolve();
    if (FF.config.feat && FF.config.feat('pendingBadge') === false) { setPendingSignups(0); renderSidebar(); return Promise.resolve(); }
    return FF.auth.api('/api/health').then((h) => {
      const n = Number(h && h.pendingSignups) || 0;
      if (n !== pendingSignups) { setPendingSignups(n); renderSidebar(); }
    }).catch(() => {});
  }
  // 📤 WhatsApp share — features.share ON ho tabhi; number blank ho to WhatsApp ka share picker khulta hai.
  function shareWhatsApp(text) {
    if (FF.config.feat && FF.config.feat('share') === false) return false;
    const f = FF.config.features || {};
    const num = String(f.waNumber || (FF.config.contacts && FF.config.contacts.teamWhatsapp) || '').replace(/\D/g, '');
    const url = `https://wa.me/${num}?text=${encodeURIComponent(String(text || '').slice(0, 1800))}`;
    window.open(url, '_blank', 'noopener');
    return true;
  }
  // 🔄 App update toast — server ka sw.js version badla to banner dikhao (Reload se naya cache).
  let versionSeen = '', versionShown = false, lastActAt = Date.now();
  ['pointerdown', 'keydown', 'input', 'change', 'wheel', 'touchstart'].forEach((t) => window.addEventListener(t, () => { lastActAt = Date.now(); }, { capture: true, passive: true }));
  async function checkVersion() {
    try {
      const out = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
      const v = out && out.version;
      if (!v || v === 'dev') return;
      // 🆔 v3.125.795 — pehle "pehla jawab = maan lo" hota tha, isliye purana cached page kabhi naya version nahi pakad pata tha (hard refresh hi chalta tha).
      // Ab page ka APNA build (index.html ka meta) se compare; alag ho to turant naya version load.
      const built = (document.querySelector('meta[name="ff-build"]') || {}).content || '';
      if (!versionSeen) versionSeen = built || v;
      if (v === versionSeen) return;
      // v3.125.918 — never restart a tab the user is working in (an upload / comparison / typing would be lost).
      // Reload by itself only when the tab is in the BACKGROUND and nobody touched it for 10 min. A tab that is on
      // screen is never reloaded (a dashboard left open on a screen "restarted" by itself); it gets the Reload toast.
      const away = document.visibilityState === 'hidden' && Date.now() - lastActAt >= 10 * 60e3;
      if (built && v !== built && away && !sessionStorage.getItem('ff_reloaded_' + v)) {
        sessionStorage.setItem('ff_reloaded_' + v, '1');
        location.reload();
        return;
      }
      if (versionShown) return;
      if (FF.config.feat && FF.config.feat('updateToast') === false) return;
      versionShown = true;
      if (U.$('#update-toast')) return;
      const el = U.h(`<div class="update-toast" id="update-toast" role="status"><span>🔄 A new version is available (${U.esc(v)})</span><button class="btn small primary" id="update-reload">Reload</button><button class="btn small" id="update-later">Later</button></div>`);
      document.body.appendChild(el);
      U.$('#update-reload', el).addEventListener('click', () => location.reload());
      U.$('#update-later', el).addEventListener('click', () => el.remove());
    } catch { /* offline */ }
  }
  // 📥 v3.125.1059 — new rows in a daily sheet: the open page reads its data again within seconds (on Render spread over a minute), not at the next 10-minute turn
  let dataSeen = '', dataDue = false, dataAt = Date.now();
  async function checkData() {
    if (document.hidden || !FF.auth.user || refreshing) return;
    try {
      const v = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)); if (!v) return;
      if (!!v.waking !== !!FF.waking) { FF.waking = !!v.waking; updateStatus(); }
      if (!v.data) return; if (!dataSeen) { dataSeen = v.data; return; }
      // 📉 v3.125.1095/1103 — on Render (free 5 GB bandwidth) an open page reads new sheet rows at most every 30 min; the Mac at once
      const changed = v.data !== dataSeen; if (changed) { dataSeen = v.data; dataDue = true; }
      if (!dataDue || (!MAC && Date.now() - dataAt < 30 * 60e3)) return; dataDue = false; dataAt = Date.now();
      setTimeout(() => { syncNow({ auto: true, force: true }).then(() => { if (FF.auth.user && !['settings', 'sheet'].includes(current.page)) onBackgroundDataUpdated(); }).catch(() => {}); }, MAC ? 0 : Math.random() * 60e3);
    } catch { /* the server is starting */ }
  }
  const MAC = /^(localhost|127\.0\.0\.1)$|\.ts\.net$/.test(location.hostname);
  function startVersionWatch() {
    clearInterval(startVersionWatch.data); startVersionWatch.data = setInterval(checkData, MAC ? 5e3 : 60e3); checkData();
    checkVersion();
    clearInterval(startVersionWatch.timer);
    startVersionWatch.timer = setInterval(checkVersion, 10 * 60e3);
    document.removeEventListener('visibilitychange', onVisibleVersion);
    document.addEventListener('visibilitychange', onVisibleVersion);
  }
  const onVisibleVersion = () => { if (document.visibilityState === 'visible') { checkVersion(); checkData(); } };
  let openNavGroup = (() => { try { return localStorage.getItem('ff_nav_group') || 'Management'; } catch { return 'Management'; } })();
  function currentNavGroup(page, params) {
    if (page === 'settings') return 'Account';
    if (page === 'sheet') {
      const tab = enabledTabs().find((s) => s.id === (params && params.name));
      return tab ? (tab.group || 'First Forward') : 'Management';
    }
    const def = pageDef(page);
    return def ? def.group : 'Management';
  }
  function selectNavGroup(group, rerender) {
    openNavGroup = group || 'Management';
    try { localStorage.setItem('ff_nav_group', openNavGroup); } catch {}
    if (rerender !== false) renderSidebar();
  }
  function renderSidebar() {
    const nav = U.$('#nav');
    if (!nav) return;
    const u = FF.auth.user;
    const sheets = enabledTabs().filter((s) => FF.auth.can(`sheet:${s.id}`));
    const ORDER = ['Management', 'Reports', 'First Forward', 'GV Partner', 'Cross Channel'];
    const groups = [...new Set([...ORDER, ...PAGES.map((p) => p.group)])];
    let html = '';
    for (const group of groups) {
      // 🔀 v228 — FF/GV jodi wale pages sidebar me EK entry (page ke upar FF ↔ GV switch)
      const items = PAGES.filter((p) => p.group === group && featOk(p) && !p.twinOf && (FF.auth.can(p.perm) || (p.twin && FF.auth.can((pageDef(p.twin) || {}).perm))));
      const groupSheets = group === 'Management' || group === 'Cross Channel' || group === 'Workspace' ? [] : sheets.filter((s) => (s.group || 'First Forward') === group);
      if (!items.length && !groupSheets.length) continue;
      const expanded = openNavGroup === group;
      const bodyId = `nav-group-${U.slug(group)}`;
      const channelClass = group === 'GV Partner' ? 'gv' : group === 'First Forward' ? 'ff' : group === 'Cross Channel' ? 'cross' : '';
      html += `<button type="button" class="nav-sec nav-sec-toggle ${channelClass} ${expanded ? 'open' : ''}" data-nav-group="${esc(group)}" aria-expanded="${expanded}" aria-controls="${bodyId}"><span>${GROUP_ICON[group] || '▦'} ${groupLabel(group)}</span><span class="nav-count">${items.length + groupSheets.length}</span><span class="nav-chevron" aria-hidden="true">›</span></button>`;
      html += `<div class="nav-group-body" id="${bodyId}" ${expanded ? '' : 'hidden'}>`;
      html += items.map((p) => {
        const L = pageLabel(p);
        const target = FF.auth.can(p.perm) ? p.id : p.twin;
        return navItem(target, p.icon, L.label, L.desc, current.page === p.id || (p.twin && current.page === p.twin), `#/${target}`).replace(`data-page="${target}"`, `data-page="${target}"${p.twin ? ` data-twin="${p.id === target ? p.twin : p.id}"` : ''}`);
      }).join('');
      if (groupSheets.length) {
        html += `<div class="nav-sub">${groupLabel('Sheets')}</div>`;
        html += groupSheets.map((s) => `<a class="nav-item sheet ${current.page === 'sheet' && current.params.name === s.id ? 'active' : ''}" data-page="sheet" data-name="${esc(s.id)}" href="#/sheet/${encodeURIComponent(s.id)}"><span class="nav-ico">${s.icon || '📄'}</span><span class="nav-text"><b>${esc(s.id)}</b><small>${esc(s.desc || '')}</small></span></a>`).join('');
      }
      html += '</div>';
    }
    const accountOpen = openNavGroup === 'Account';
    html += `<button type="button" class="nav-sec nav-sec-toggle ${accountOpen ? 'open' : ''}" data-nav-group="Account" aria-expanded="${accountOpen}" aria-controls="nav-group-account"><span>${GROUP_ICON.Account} ${groupLabel('Account')}</span><span class="nav-chevron" aria-hidden="true">›</span></button><div class="nav-group-body" id="nav-group-account" ${accountOpen ? '' : 'hidden'}>`
      + navItem('settings', '⚙️', pageLabel({ id: 'settings', label: 'Settings' }).label, FF.auth.isAdmin() ? 'Branding · data · users · access' : 'My account', current.page === 'settings', '#/settings', FF.auth.isAdmin() && pendingSignups > 0 ? ` <span class="nav-count" title="${pendingSignups} account approval pending — Settings → Users">${pendingSignups} pending ⏳</span>` : '') + '</div>';
    nav.innerHTML = html;
    nav.querySelectorAll('[data-nav-group]').forEach((btn) => btn.addEventListener('click', () => selectNavGroup(btn.dataset.navGroup)));

    const foot = U.$('#user-box');
    if (foot && u) foot.innerHTML = `<div class="user-chip">${FF.auth.avatarHtml(u, 'sm')}<span class="user-text"><b>${esc(u.name || u.username)}</b><small>${FF.auth.roleLabel(u)}</small></span><button class="icon-btn small" id="logout-btn" title="Logout">⎋</button></div>`;
    const lb = U.$('#logout-btn'); if (lb) lb.addEventListener('click', () => FF.auth.logout());
    renderTopUser();
  }

  // ---- PWA install ----
  let deferredPrompt = null;
  let pwaInstalled = false;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    updateInstallBtn();
  });
  window.addEventListener('appinstalled', () => {
    pwaInstalled = true;
    deferredPrompt = null;
    updateInstallBtn();
    U.toast('App installed ✓ — now open it from the home screen', 'ok');
  });
  function updateInstallBtn() {
    const btn = U.$('#pwa-install');
    if (!btn) return;
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
    // Android Chrome sometimes does not emit beforeinstallprompt until the browser menu has
    // been opened once. Keep a visible, manual-install entry on mobile instead of silently
    // hiding it; tapping it gives the exact browser-specific steps below.
    const mobile = document.documentElement.classList.contains('mobile-ui') || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    btn.hidden = !!(pwaInstalled || isStandalone || (!deferredPrompt && !mobile));
  }
  async function promptInstall() {
    if (!deferredPrompt) {
      const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent || '');
      U.toast(ios
        ? 'To install the app, tap Safari Share ↗ → Add to Home Screen, then open it from the home-screen icon.'
        : 'In Chrome tap ⋮ → Install app / Add to Home screen. After installing, open it from the home-screen icon — the URL bar will not show.', 'info');
      return;
    }
    deferredPrompt.prompt();
    try {
      const choice = await deferredPrompt.userChoice;
      if (choice && choice.outcome === 'accepted') U.toast('Installing…', 'ok');
    } catch {}
    deferredPrompt = null;
    updateInstallBtn();
  }

  // ---- top-right user menu ----
  function renderTopUser() {
    const u = FF.auth.viewAsUser || FF.auth.user; // 👁 preview me target user dikhao
    const btn = U.$('#user-btn');
    if (!btn || !u) return;
    btn.innerHTML = `${FF.auth.avatarHtml(u, 'top')}<span class="user-btn-text"><b>${esc(u.name || u.username)}</b><small>${FF.auth.roleLabel(u)}</small></span><span class="chev">▾</span>`;
    const menu = U.$('#user-menu');
    if (!menu) return;
    const unread = (FF.notifications && FF.notifications.state && FF.notifications.state.unread) || 0;
    menu.innerHTML = `
      <div class="user-card-clean">
        <div class="ucc-head">
          <div class="ucc-avatar">${FF.auth.avatarHtml(u, 'lg')}</div>
          <div class="ucc-name-box">
            <h3 class="ucc-name">${esc(u.name || u.username)}</h3>
            <span class="ucc-role-badge ${u.role === 'admin' ? 'admin' : ''}">${FF.auth.roleLabel(u)}</span>
          </div>
        </div>
        <div class="ucc-details">
          <div class="ucc-row">
            <span class="ucc-icon">📱</span>
            <div class="ucc-info">
              <span class="ucc-label">Mobile Number</span>
              <b class="ucc-val">${esc(u.mobile || 'Not set')}</b>
            </div>
          </div>
          <div class="ucc-row">
            <span class="ucc-icon">✉️</span>
            <div class="ucc-info">
              <span class="ucc-label">Email Address</span>
              <b class="ucc-val">${esc(u.email || 'Not set')}</b>
            </div>
          </div>
        </div>
        <div class="ucc-actions">
          <button class="ucc-btn ucc-notify" id="um-open-notifications">
            <span class="ucc-btn-ico">🔔</span>
            <span class="ucc-btn-text">Notifications</span>
            ${unread > 0 ? `<span class="ucc-unread">${unread}</span>` : ''}
          </button>
          <button class="ucc-btn ucc-logout" id="user-logout">
            <span class="ucc-btn-ico">⎋</span>
            <span class="ucc-btn-text">Logout</span>
          </button>
        </div>
      </div>`;
    const logout = U.$('#user-logout', menu);
    if (logout) logout.addEventListener('click', () => FF.auth.logout());
    const notifyBtn = U.$('#um-open-notifications', menu);
    if (notifyBtn) {
      notifyBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleUserMenu(false);
        openNotifications();
      });
    }
  }
  function readAvatar(file, maxSide) {
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type)) return reject(new Error('Image files only (PNG / JPG / WEBP)'));
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        // Centre-crop to a square so the round avatar never looks zoomed / cut off.
        const side = Math.min(img.width, img.height);
        const sx = Math.round((img.width - side) / 2), sy = Math.round((img.height - side) / 2);
        const size = maxSide || 256;
        const scale = Math.min(1, size / side);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(side * scale)); c.height = c.width;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0,0,c.width,c.height);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        let data = c.toDataURL('image/jpeg', 0.86);
        if (data.length > 180 * 1024) {
          const c2 = document.createElement('canvas');
          const s2 = Math.min(1, 200 / Math.max(c.width, c.height));
          c2.width = Math.round(c.width * s2); c2.height = Math.round(c.height * s2);
          c2.getContext('2d').drawImage(c, 0, 0, c2.width, c2.height);
          data = c2.toDataURL('image/jpeg', 0.78);
        }
        resolve(data);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The image did not load')); };
      img.src = url;
    });
  }
  function toggleUserMenu(force) {
    const menu = U.$('#user-menu');
    const btn = U.$('#user-btn');
    if (!menu) return;
    const show = force !== undefined ? force : menu.hidden;
    menu.hidden = !show;
    if (btn) btn.classList.toggle('open', show);
  }

  /** Theme picker + office bell — modules lazy ho sakte hain, isliye mount idempotent rakhna hai. */
  const touchShell = () => !!(FF.lazy && FF.lazy.deviceProfile && FF.lazy.deviceProfile().coarse);
  const savedThemePack = () => { try { return localStorage.getItem('ff_theme_pack') || 'default'; } catch { return 'default'; } };
  function mountShellExtras() {
    try {
      if (FF.officeBell && FF.officeBell.mount) FF.officeBell.mount();
      // 🧹 v3.62 — wowzone (~66 KB: theme packs + tab heartbeat + Wow Zone graphics) ab background me
      // apne aap download nahi hota. Phone par sirf 🎨 tap karne par (ya pehle se koi theme pack chuna
      // ho to usko apply karne ke liye) aata hai — login ke baad 1 MB+ JS parse nahi hota, isliye
      // scroll/paint smooth rehta hai. Desktop par pehle jaisa hi (idle me) load hota hai.
      if (!FF.wowzone && !mountShellExtras.wowAsked) {
        if (savedThemePack() === 'default' && touchShell()) return;
        mountShellExtras.wowAsked = true;
        ensureShell(['wowzone']).then(() => { if (FF.wowzone) mountShellExtras(); }).catch(() => {});
        return;
      }
      if (FF.wowzone) {
        if (!(FF.config.feat && FF.config.feat('themePacks') === false)) FF.wowzone.mountThemePicker();
        if (!(FF.config.feat && FF.config.feat('tabHeartbeat') === false) && !touchShell()) {
          clearInterval(appHeartbeat.timer);
          if (appHeartbeat.instance) appHeartbeat.instance.stop();
          appHeartbeat.instance = FF.wowzone.startHeartbeat({ interval: 45000 });
        }
      }
    } catch (err) { console.warn('shell extras', err && err.message); }
  }
  /** 🎨 Shell ka static theme button → wowzone sirf click par load karo, phir wahi popup kholo. */
  function bindThemePackButton() {
    const btn = U.$('#theme-pack-btn');
    if (!btn || btn.__ffWired) return;
    btn.__ffWired = true;
    btn.addEventListener('click', (e) => {
      if (FF.wowzone && FF.wowzone.mountThemePicker) return;      // module ready → uska handler popup khol dega
      e.preventDefault(); e.stopPropagation();
      ensureShell(['wowzone']).then(() => {
        mountShellExtras();
        const b = U.$('#theme-pack-btn');
        if (b && FF.wowzone && FF.wowzone.mountThemePicker) b.click();
      }).catch(() => {});
    });
  }

  // ---- 🐚 v3.60 shell extras — bell / KPI drawer / search / assistant first paint ke BAAD aate hain ----
  // Pehle ye 11 modules index.html me eager the: login se PEHLE ~550 KB extra JS download + parse hota
  // tha, isliye phone par Home 1-3 second late khulta tha aur scroll atka hua lagta tha. Ab pehle Home
  // paint hota hai, phir idle me chhoti waves me ye modules aate hain aur apne hooks chala lete hain.
  // Koi feature band nahi hota — jo cheez user turant click kare (🔔 bell, KPI card, Ctrl/⌘+K, 🔍
  // search) wo on-demand load ho jaati hai (ensureShell).
  let shellExtrasStarted = false;
  const ensureShell = (names) => (FF.lazy && FF.lazy.shellNeed ? FF.lazy.shellNeed(names) : Promise.resolve());
  // 🔎 Global search stays visible on every page; index/data continue loading in the background.
  // v3.61: module first paint ke baad aata hai, isliye mount bhi usi wave hook se hota hai —
  // topbar search bar waise hi har page par dikhta hai (bas ~1s baad, bina pehla paint roke).
  function mountSearchTopbar() {
    if (FF.config.feat && FF.config.feat('masterSearch') === false) return;
    if (!(FF.auth && FF.auth.can && FF.auth.can('masterSearch'))) {
      const stale = document.getElementById('master-search');
      if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
      return;
    }
    if (FF.masterSearch && FF.masterSearch.mountTopbar) FF.masterSearch.mountTopbar(true);
  }
  // 🛟 v201 — search bar watchdog: agar masterSearch module ek baar load fail ho gaya (deploy ke beech refresh, network blip,
  //    old service-worker cache) to bar us session me kabhi wapas nahi aata tha. Ab bar gayab ho to module dobara
  //    load hota hai aur bar turant mount hota hai (route change / tab wapas aane / online hone par + har 6s check).
  let searchWatchStarted = false;
  function ensureSearchTopbar() {
    try {
      if (typeof document === 'undefined') return;
      if (FF.config.feat && FF.config.feat('masterSearch') === false) return;
      if (!(FF.auth && FF.auth.can && FF.auth.can('masterSearch'))) return;
      if (document.getElementById('master-search') || !document.getElementById('top-actions')) return;
      if (FF.masterSearch && FF.masterSearch.mountTopbar) { mountSearchTopbar(); return; }
      ensureShell(['masterSearch']).then(() => { if (!document.getElementById('master-search')) mountSearchTopbar(); }).catch(() => {});
    } catch (err) { console.warn('search watchdog', err && err.message); }
  }
  function startSearchWatchdog() {
    if (searchWatchStarted || typeof window === 'undefined') return;
    searchWatchStarted = true;
    window.addEventListener('hashchange', () => setTimeout(ensureSearchTopbar, 400));
    window.addEventListener('online', ensureSearchTopbar);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ensureSearchTopbar(); });
    setInterval(() => { if (document.visibilityState !== 'hidden') ensureSearchTopbar(); }, 6000);
  }
  // ---- ✨ small UX extras: success feedback (vibrate + optional sound) and the "?" shortcuts sheet ----
  U.feedback = function feedback(kind) {
    try {
      if (navigator.vibrate) navigator.vibrate(kind === 'warn' ? [60, 40, 60] : kind === 'done' ? [30, 40, 30] : 20);
    } catch { /* not supported */ }
    try {
      if (localStorage.getItem('ff_sound') !== '1') return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = U.feedback.ctx || (U.feedback.ctx = new AC());
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = kind === 'warn' ? 330 : kind === 'done' ? 880 : 660;
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.25);
    } catch { /* audio blocked until first tap — fine */ }
  };
  function openShortcutsSheet() {
    const old = U.$('#ff-keys-sheet'); if (old) { old.remove(); return; }
    const sound = (() => { try { return localStorage.getItem('ff_sound') === '1'; } catch { return false; } })();
    const rows = [
      ['/', 'Open search (agent · TL · ID · barcode)'], ['Ctrl / ⌘ + K', 'Command palette'], ['?', 'This list'],
      ['Esc', 'Close popup / dropdown'], ['G then H', 'Home'], ['G then R', 'Tag Request'], ['G then S', 'Stock'], ['G then M', 'Master Search'], ['G then T', 'Tag Tracker'], ['G then D', 'Data Status (Mac)'], ['G then N', 'NPCI Status']
    ];
    const el = U.h(`<div class="ff-keys-sheet" id="ff-keys-sheet" role="dialog" aria-label="Keyboard shortcuts"><div class="ff-keys-card"><div class="ff-keys-head"><b>⌨️ Shortcuts</b><button type="button" class="icon-btn small" data-keys-close aria-label="Close">✕</button></div>
      <table class="ff-keys-tbl"><tbody>${rows.map(([k, d]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(d)}</td></tr>`).join('')}</tbody></table>
      <label class="ff-keys-opt"><input type="checkbox" data-keys-sound ${sound ? 'checked' : ''}> 🔊 Kaam poora hone par halki awaaz (approve / mapping)</label>
      <small class="dim">Phone par: Tag Request me card ko right swipe = Approve, left swipe = Dispatch.</small></div></div>`);
    document.body.appendChild(el);
    const close = () => el.remove();
    el.addEventListener('click', (e) => { if (e.target === el || (e.target.closest && e.target.closest('[data-keys-close]'))) close(); });
    const cb = el.querySelector('[data-keys-sound]');
    if (cb) cb.addEventListener('change', () => { try { localStorage.setItem('ff_sound', cb.checked ? '1' : '0'); } catch { /* private mode */ } if (cb.checked) U.feedback('ok'); });
  }
  function bindShellHelp() {
    if (bindShellHelp.done) return; bindShellHelp.done = true;
    let goAt = 0;
    document.addEventListener('keydown', (e) => {
      const t = e.target, tag = t && t.tagName;
      if ((tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (t && t.isContentEditable)) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Escape') { const sh = U.$('#ff-keys-sheet'); if (sh) sh.remove(); return; }
      if (e.key === '?') { e.preventDefault(); openShortcutsSheet(); return; }
      const k = String(e.key || '').toLowerCase();
      if (k === 'g') { goAt = Date.now(); return; }
      if (goAt && Date.now() - goAt < 1200) {
        const dest = { h: 'home', r: 'tagRequest', s: 'stock', m: 'masterSearch', t: 'tagTracker', d: 'dataStatus', n: 'npciStatus' }[k];
        goAt = 0;
        if (dest && FF.auth && FF.auth.can && FF.auth.can(dest)) { location.hash = '#/' + dest; }
      }
    });
  }
  function startShellExtras() {
    bindThemePackButton();
    bindShellHelp();
    if (shellExtrasStarted) return Promise.resolve(false);
    shellExtrasStarted = true;
    startSearchWatchdog();
    const hooks = (wave) => {
      try {
        if (wave.includes('notifications')) { registerServiceWorker(); if (FF.notifications) FF.notifications.start(); }
        if (wave.includes('masterSearch')) mountSearchTopbar();
        if (wave.includes('officeBell')) mountShellExtras();
        if (wave.includes('liveAssist') && FF.liveAssist) FF.liveAssist.start();
      } catch (err) { console.warn('shell extras hook', err && err.message); }
    };
    const touch = !!(FF.lazy && FF.lazy.deviceProfile && FF.lazy.deviceProfile().coarse);
    // Pehla paint + Home ka data fetch ho jaane do, uske baad hi extras (phone par thoda aur gap).
    setTimeout(() => {
      if (FF.lazy && FF.lazy.shell) FF.lazy.shell({ afterWave: hooks }).catch(() => {});
      else hooks(['notifications', 'liveView', 'masterSearch', 'officeBell', 'liveAssist']);   // loader na ho to jo loaded hai wahi
    }, touch ? 1800 : 700);
    // ⚡ v194 — FASTag mapping background job chal rahi ho (refresh ke baad) to uska floating progress wapas laao.
    try {
      if (localStorage.getItem('ffFmJob') || localStorage.getItem('ffFmJobDone')) setTimeout(() => { if (FF.lazy && FF.lazy.ensure && FF.auth && FF.auth.can && FF.auth.can('fastagMapping')) FF.lazy.ensure('fastagMapping').catch(() => {}); }, 2500);
    } catch (_) { /* private mode */ }
    return Promise.resolve(true);
  }
  /** 🔔 Bell / alert center — module abhi did not load to load karke kholo (click kabhi dead nahi hota). */
  function openNotifications(force) {
    if (FF.notifications) { if (FF.notifications.openCenter && force === 'center') FF.notifications.openCenter(); else FF.notifications.toggle(true); return Promise.resolve(); }
    return ensureShell(['notifications', 'liveView']).then(() => {
      if (FF.notifications) { if (FF.notifications.openCenter && force === 'center') FF.notifications.openCenter(); else FF.notifications.toggle(true); }
    });
  }

  function markActive() {
    U.$$('#nav .nav-item').forEach((a) => {
      const on = (a.dataset.page === current.page || a.dataset.twin === current.page) && (current.page !== 'sheet' || a.dataset.name === current.params.name);
      a.classList.toggle('active', on);
    });
    // Lazy loading: page module abhi did not load ho to bhi title sidebar registry se aa jaye.
    const def = pageDef(current.page);
    let title = current.page === 'sheet' ? (current.params.name || 'Sheet') : (FF.pages[current.page] && FF.pages[current.page].title) || (def && def.label) || '';
    const mode = lang();
    if (mode === 'hi') {
      const HI_TITLES = { Home: 'होम', Dashboard: 'डैशबोर्ड', Trend: 'ट्रेंड', Performance: 'परफ़ॉर्मेंस', Stock: 'स्टॉक', 'Stock Report': 'स्टॉक रिपोर्ट', Targets: 'टार्गेट', Settings: 'सेटिंग्स', 'GV vs First Forward': 'GV बनाम फर्स्ट फॉरवर्ड', Compare: 'तुलना' };
      title = HI_TITLES[title] || title;
    }
    try { const grp = def && def.group; if (grp === 'Cross Channel') document.body.dataset.cc = '1'; else delete document.body.dataset.cc; } catch {}
    const _tt = U.$('#top-title'); if (_tt) _tt.textContent = title;
    document.title = `${title} · ${FF.config.appName}`;
  }

  // ⚡ v3.125.890 — Numbers right away: the top of each page (header + first tile row) is saved after
  // it renders. While the page loads again, that saved copy shows at once (read-only, with an
  // "Updating" chip) instead of a blank skeleton. Not used in preview mode.
  const SNAP_MAX_AGE = 36 * 3600e3, SNAP_MAX_LEN = 80000;
  function snapKey(routeKey) {
    const u = FF.auth && FF.auth.user && FF.auth.user.username;
    if (!u || (FF.auth.viewingAs && FF.auth.viewingAs())) return '';
    return `ff-pgsnap:${u}:${routeKey}`;
  }
  function savePageSnap(root, routeKey) {
    try {
      const key = snapKey(routeKey); if (!key || !root || !root.isConnected) return;
      const head = root.querySelector('.page-head');
      const tiles = root.querySelector('.kpi-grid');
      if (!tiles) return;
      const html = ((head ? head.outerHTML : '') + tiles.outerHTML).replace(/\s(id|for|aria-controls)="[^"]*"/g, '');
      if (html.length > SNAP_MAX_LEN) return;
      localStorage.setItem(key, JSON.stringify({ t: Date.now(), html }));
    } catch { /* storage full or blocked: skip */ }
  }
  function readPageSnap(routeKey) {
    try {
      const key = snapKey(routeKey); if (!key) return null;
      const snap = JSON.parse(localStorage.getItem(key) || 'null');
      if (!snap || !snap.html || Date.now() - snap.t > SNAP_MAX_AGE) return null;
      return snap;
    } catch { return null; }
  }
  function snapLoaderHtml(snap) {
    const d = new Date(snap.t), today = new Date().toDateString() === d.toDateString();
    const when = d.toLocaleString('en-IN', today ? { hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    return `<div class="page-snap" role="status" aria-live="polite">
      <div class="page-snap-chip"><span class="page-snap-spin" aria-hidden="true">⟳</span> Updating · last saved ${esc(when)}</div>
      <div class="page-snap-body" inert aria-hidden="true">${snap.html}</div>
      <div class="skel skel-line w80"></div><div class="skel skel-block"></div>
    </div>`;
  }

  // 📤 Header "Share ▾" menus close on an outside click or Escape.
  document.addEventListener('click', (e) => { document.querySelectorAll('details.head-share[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('details.head-share[open]').forEach((d) => { d.open = false; }); });

  /** Animated page skeleton — data await ke dauraan hang ki jagah buffering is shown. */
  function pageLoaderHtml(label) {
    return `<div class="page-loader" role="status" aria-live="polite">
      <div class="page-loader-head">${U.loader ? U.loader('', { size: 'md' }) : '<span class="page-loader-spin" aria-hidden="true"></span>'}<b>${esc(String(label || 'Page'))}</b><small>data is loading${U.ellipsis ? U.ellipsis() : '<span class="dots">…</span>'}</small></div>
      <div class="page-loader-grid">${'<div class="skel skel-card"></div>'.repeat(6)}</div>
      <div class="skel skel-line w80"></div><div class="skel skel-line w60"></div>
      <div class="skel skel-block"></div>
    </div>`;
  }

  // 👁 v3.35 — view-as preview strip: har page par dikhe, Exit se wapas real admin par.
  let viewAsLast = null;
  function viewAsBanner() {
    if (EMBED_LIVE) return;
    const v = FF.auth.viewingAs ? FF.auth.viewingAs() : null;
    const key = v ? v.username : null;
    const changed = key !== viewAsLast;
    viewAsLast = key;
    const old = U.$('#viewas-banner');
    if (!v) { if (old) old.remove(); }
    else if (!old) {
      const el = U.h(`<div class="viewas-banner" id="viewas-banner" role="alert"><span>👁 <b>Preview mode</b> — <b>${esc(v.name)}</b> (@${esc(v.username)}) you are viewing with the rights of · this is view-only, the data comes from your admin session</span><button class="btn small primary" id="viewas-exit">↩️ Exit preview</button></div>`);
      document.body.appendChild(el);
      U.$('#viewas-exit', el).addEventListener('click', () => {
        if (FF.auth.stopViewAs) FF.auth.stopViewAs();
        if (FF.agentSummary && FF.agentSummary.clearCaches) FF.agentSummary.clearCaches();
        el.remove();
        U.toast('Preview mode off ✓', 'ok');
        if (location.hash !== '#/home') location.hash = '#/home';
        else renderCurrent();
      });
    }
    // Preview on/off par sidebar + top-user card target ke hisaab se refresh.
    if (changed) { renderSidebar(); renderTopUser(); }
  }

  // 🖐️ v3.62 — "scroll nahi hoti" ka sabse aam karan: koi overlay apna `no-scroll` lock chhod jaata
  // tha (drawer/panel/notes modal band karne par bhi) aur poora page scroll-proof ho jaata tha. Ab
  // har route render se pehle check hota hai — koi overlay khula nahi hai to lock hat jaata hai.
  function unlockPageScroll() {
    try {
      if (U.$('.drawer.open') || U.$('.ms-panel') || U.$('.live-modal') || U.$('.palette-backdrop:not([hidden])') || U.$('#auth-screen:not([hidden])')) return false;
      document.body.classList.remove('no-scroll');
      document.body.style.removeProperty('overflow');
      document.body.style.removeProperty('overflow-y');
      document.documentElement.style.removeProperty('overflow');
      document.documentElement.style.removeProperty('overflow-y');
      return true;
    } catch { return false; }
  }
  let retiredNoticeKey = '';
  /** Retired-page notice ek hi baar (per page id) dikhao — toast spam na ho. */
  function retiredNotice(page) {
    if (retiredNoticeKey === page) return false;
    retiredNoticeKey = page;
    return true;
  }

  // 🪟 Soft swap — a BACKGROUND redraw (new data arrived, a sheet healed) used to empty the page, show a skeleton and
  // fade the page in again, so pages looked like they restarted every few minutes. Now the page on screen stays
  // as it is while the new one is built hidden behind it, and the two swap in one step when the new one is ready.
  let softSwap = null;
  function softSwapStart(main, root, chSw) {
    softSwapEnd(softSwap, false);
    const olds = [...main.childNodes];
    const ids = [];
    // the page on screen is going away: drop its ids so the new page's own lookups never hit the old copy
    olds.forEach((n) => { if (n.nodeType !== 1) return; if (n.id) ids.push([n, n.id]); n.querySelectorAll('[id]').forEach((e) => ids.push([e, e.id])); n.inert = true; });
    ids.forEach(([e]) => e.removeAttribute('id'));
    const cs = getComputedStyle(main);
    const pos = main.style.position;
    if (cs.position === 'static') main.style.position = 'relative';
    root.classList.add('page-soft');
    Object.assign(root.style, { position: 'absolute', top: cs.paddingTop, left: cs.paddingLeft, right: cs.paddingRight, visibility: 'hidden', pointerEvents: 'none' });
    main.appendChild(root);
    const sw = { main, root, chSw, olds, ids, pos };
    sw.cap = setTimeout(() => softSwapEnd(sw, true), 8000);   // a slow redraw never leaves the old page frozen
    softSwap = sw;
    return sw;
  }
  function softSwapEnd(sw, commit) {
    if (!sw || softSwap !== sw) return;
    softSwap = null;
    clearTimeout(sw.cap);
    const { main, root, chSw, olds, ids, pos } = sw;
    if (commit) {
      // root is never moved (moving it would replay its entry animations): the old page goes, root becomes visible
      Object.assign(root.style, { position: '', top: '', left: '', right: '', visibility: '', pointerEvents: '' });
      olds.forEach((n) => { if (n.parentNode === main) n.remove(); });
      if (chSw && root.parentNode === main) main.insertBefore(chSw, root);
    } else {
      // keep the old page (the redraw failed or a newer one took over)
      if (root.parentNode === main) root.remove();
      ids.forEach(([e, id]) => { e.id = id; });
      olds.forEach((n) => { if (n.nodeType === 1) n.inert = false; });
    }
    main.style.position = pos;
  }
  /** Wait (briefly) until the hidden page has no skeletons left, so the swap shows finished numbers. */
  async function softSettle(root, token, maxMs) {
    const end = Date.now() + (maxMs || 1500);
    while (Date.now() < end && token === current.token && root.querySelector('.skel, .page-loader, .fresh-skel')) await new Promise((r) => setTimeout(r, 60));
  }

  let shownRouteKey = '';
  async function renderCurrent(ctx) {
    if (!FF.auth.user) return;
    if (softPending) { softPending = false; softChip(false); }   // naya render = chip ki zarurat nahi
    viewAsBanner();
    const { page, params } = parseHash();
    // Legacy route: Stock Report ka koi standalone module nahi hai; same stock/report
    // capability Performance + Stock pages me already available hai. Purane bookmarks
    // ko broken lazy route par bhejne ke bajay existing Performance page par redirect karo.
    if (page === 'stockReport') { location.hash = '#/performance'; return; }
    // v242 — hide kiye gaye sheet viewers (StockDataa / REPORT / GV Master / GV REPORT / Tag Assignment) → Home
    if (page === 'sheet' && HIDDEN_SHEETS.has(params && params.name)) {
      current = { page: 'home', params: {}, token: current.token + 1 };
      if (location.hash !== '#/home') { try { history.replaceState(null, '', '#/home'); } catch { location.hash = '#/home'; } }
      return renderCurrent(ctx);
    }
    // 🧹 v3.62 — hata di gayi page (bookmark / old link / notification link) → seedha safe page.
    const retired = retiredTarget(page);
    if (retired) {
      const dest = retired === 'home' || (FF.auth.can && FF.auth.can(retired)) ? retired : 'home';
      if (retiredNotice(page)) U.toast('🧹 This page is no longer in the dashboard — removed in the simple version.', 'info');
      current = { page: dest, params: {}, token: current.token + 1 };
      if (location.hash !== `#/${dest}`) { try { history.replaceState(null, '', `#/${dest}`); } catch { location.hash = `#/${dest}`; } }
      return renderCurrent(ctx);
    }
    current = { page, params, token: current.token + 1 };
    const token = current.token;
    const routeHid = document.hidden, routeSoft = !!(ctx && ctx.bgUpdated);
    const routeT0 = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    renderGlobalFilters();
    renderMobileNav();
    const pageGroup = currentNavGroup(page, params);
    if (openNavGroup !== pageGroup) selectNavGroup(pageGroup);
    markActive();
    closeSidebar();
    unlockPageScroll();      // 🖐️ leaked scroll-lock kabhi page freeze na kare
    const main = U.$('#main');
    const root = document.createElement('div');
    root.className = `page page-${page}`;
    main.setAttribute('aria-busy', 'true');
    routeProgress(true, token);
    // ⚡ v236 — FF ↔ GV switch turant (page render se pehle, root ke bahar) → click par koi jump/lag nahi
    const chSw = channelSwitchEl(page);
    // v3.125.679 — a BACKGROUND refresh (new data arrived) keeps the reader where they are; only a real page change goes to the top
    // v3.125.872 — the SAME page drawn again (boot finishing, theme/lang change, filters) keeps the reader's place;
    // earlier every boot re-render jumped Home back to the top, so scrolling in the first seconds "did nothing"
    const routeKey = `${page}|${JSON.stringify(params || {})}`;
    const shownRoot = main.querySelector(`:scope > .page-${page}`);
    const calm = !!(window.FF_GHOST && window.FF_GHOST.goneAt) && performance.now() < 20000 && !(navigator.userActivation && navigator.userActivation.hasBeenActive);   // just refreshed, nothing pressed yet: a second drawing never blanks the page
    const soft = (!!(ctx && ctx.bgUpdated) || calm) && !!shownRoot && shownRoot.childNodes.length > 0 && !shownRoot.querySelector(':scope > .page-loader') && (shownRouteKey === routeKey || !shownRouteKey);
    const keepScroll = !!(ctx && ctx.bgUpdated) || (!(ctx && ctx.toTop) && (shownRouteKey === routeKey || (!shownRouteKey && !!main.querySelector(`:scope > .page-${page}`))) && (window.scrollY || main.scrollTop || 0) > 0);
    shownRouteKey = routeKey;
    const keepY = keepScroll ? (window.scrollY || document.documentElement.scrollTop || 0) : 0, keepMain = keepScroll ? (main.scrollTop || 0) : 0;
    let sw = null;
    if (soft) sw = softSwapStart(main, root, chSw);   // the page on screen stays until the new one is ready
    else {
      softSwapEnd(softSwap, false);
      if (keepScroll && main.offsetHeight) main.style.minHeight = `${main.offsetHeight}px`;   // no collapse while the page rebuilds
      if (chSw) main.replaceChildren(chSw, root); else main.replaceChildren(root);
      if (keepScroll) { main.scrollTop = keepMain; window.scrollTo(0, keepY); } else { main.style.minHeight = ''; main.scrollTop = 0; window.scrollTo(0, 0); }
    }
    // Slow page render ho to blank screen ("hang") ki jagah animated skeleton — page ka apna content
    // aate hi wo skeleton overwrite kar deta hai (root me content aa chuka ho to loader lagta hi nahi).
    const loaderTimer = setTimeout(() => {
      if (token !== current.token || root.childNodes.length) return;
      const snap = readPageSnap(routeKey);
      root.innerHTML = snap ? snapLoaderHtml(snap) : pageLoaderHtml(page === 'sheet' ? params.name : (FF.pages[page] && FF.pages[page].title) || page);
    }, 40);   // v3.125.502 — skeleton 120 ms ki jagah 40 ms me: click par turant kuch dikhe (fast page par bhi chalega, content aate hi overwrite)
    if (!allowed(page, params)) {
      root.innerHTML = `<div class="empty-state">🔒 Your account does not have access to this page.<br><small class="dim">Admin se "${esc(pagePerm(page, params) || page)}" ask for permission (Settings → Access matrix).</small></div>`;
      softSwapEnd(sw, true);
      main.setAttribute('aria-busy', 'false');
      routeProgress(false, token);
      return;
    }
    if (FF.notifications) FF.notifications.activity(page === 'sheet' ? `Sheet · ${params.name || ''}` : page);
    try {
      // ⚡ Page ka module sirf tab download hota hai jab us page ko khola jaye (pehla load halka rehta hai).
      if (FF.lazy && FF.lazy.ensure) await FF.lazy.ensure(page);
      // Network/cache failure recovery: retry the requested module once before showing an error.
      if (!FF.pages[page] && FF.lazy && FF.lazy.ensure) {
        await FF.lazy.ensure(page);
      }
      if (!FF.pages[page] && FF.lazy && FF.lazy.ensureAll) await FF.lazy.ensureAll();
      if (!FF.pages[page]) throw new Error(`The page module did not load (${page}). Internet check karke ↻ dabaiye.`);
      // Fallback: agar kisi module ne galti se bare function register kiya ho (bina .render ke) to bhi chala lo.
      const mod = FF.pages[page];
      // v3.125.503 — click ka jawab pehle: sidebar highlight + page shell/skeleton screen par aaye, uske BAAD bhaari render shuru ho
      // (bhaari pages 0.3-0.5 s main thread rokte the → click "atka hua" lagta tha). Hidden tab me rAF nahi chalta → 50 ms race.
      if (typeof requestAnimationFrame === 'function') await Promise.race([new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))), new Promise((r) => setTimeout(r, 80))]);
      if (token !== current.token) return;
      if (typeof mod.render === 'function') await mod.render(root, params, ctx || {});
      else if (typeof mod === 'function') await mod(root, params, ctx || {});
      else throw new Error(`The page could not be rendered (${page}).`);
      if (token === current.token) {
        shortSubtitle(root, page); if (chSw) prefetchTwin(page);
        // save the fresh header + tiles once the page has settled (tiles often fill in a moment later)
        setTimeout(() => { if (token === current.token && !root.querySelector('.page-snap')) savePageSnap(root, routeKey); }, 3000);
      }
    } catch (err) {
      console.error(err);
      // a background redraw that fails keeps the good page on screen instead of swapping in an error
      if (sw) softSwapEnd(sw, false);
      else if (token === current.token) root.innerHTML = U.errorBox(err, 'data-action="refresh"');
    }
    clearTimeout(loaderTimer);
    if (sw && softSwap === sw && token === current.token) await softSettle(root, token, 1500);
    routeProgress(false, token);
    if (token === current.token) {
      main.setAttribute('aria-busy', 'false'); updateStatus(); translateDom(root); applySavedTweaks(root);
      softSwapEnd(sw, true);
      if (keepScroll) { const back = () => { main.scrollTop = keepMain; window.scrollTo(0, keepY); }; back(); requestAnimationFrame(back); setTimeout(() => { back(); main.style.minHeight = ''; }, 600); }
      try { FF.telemetry && FF.telemetry.page(page, ((typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now()) - routeT0, routeT0, routeHid || document.hidden || routeSoft); } catch { /* optional */ }
      // ⚡ Paint-first: non-essential chart/table decoration is idle-deferred.
      // Data fetching/query/cache/export paths are untouched, so downloads stay identical.
      const polish = () => {
        if (token !== current.token || !root.isConnected) return;
        enhanceCharts(root); enhanceTables(root); runOdometerCounters(root);
      };
      if (typeof requestIdleCallback === 'function') requestIdleCallback(polish, { timeout: 250 });
      else setTimeout(polish, 0);
    }
  }

  /** ✍️ v228 — header ke neeche ek chhoti, seedhi line (lambe technical subtitle ki jagah). */
  const SUBTITLES = {
    dashboard: 'First Forward issuance and stock at a glance',
    gvDashboard: 'GV Partner issuance, stock and performance at a glance',
    trend: 'Daily and monthly issuance — this month vs last month',
    gvTrend: 'GV daily and monthly issuance — this month vs last month',
    stock: 'Who holds how many tags — search, pivot and Excel',
    gvStock: 'GV stock with each agent — search and Excel',
    gvStockReport: 'GV agent and TL stock with dispatch suggestions',
    tagIssued: 'Tags issued by date — GV and First Forward, class-wise',
    targets: 'Set agent targets and track progress',
    tagRequest: 'Tag requests from agents — review, approve, print and dispatch',
    masterSearch: 'Find any agent, TL, tag or mobile and open the full profile',
    calls: 'Whom to phone today and why, and what became of the earlier calls',
    newIds: 'Agents in EIR but missing from the Agent master sheet',
    complaints: 'Bank POS-complaint mails — status, agent, TL and date filters',
    tagInHand: 'Tag In Hand mail attachments — month-wise FF/GV table, TL mail, remark and bulk mail',
    tagTracker: 'Where is a tag now, and its full movement: barcodes, tag IDs, vehicles',
    rangeReport: 'FF + GV report for any date range',
    teamMap: 'Where the team is and how far from the office',
    fastagMapping: 'Map barcodes and tag IDs to agents',
    dualChannel: 'Agents working in both GV and First Forward',
    masterStock: 'StockDataa and Tag Assignment stock in one place',
    compare: 'GV and First Forward side by side',
    dataQuality: 'Drops, zero-activity agents, duplicates and data mismatches',
    dispatchPlan: 'Who needs stock next — box plan and pick list',
    directAgents: 'Agents without a TL, for FF and GV',
    agentsOverview: 'Agents with stock — direct vs TL-managed, active vs inactive',
    invRecon: 'Tag age by agent and TL — download Excel or ZIP, compare with an old report',
    timeMachine: 'Stock of any saved day, changes, morning report, backup and live site watch (on the Mac)',
    help: 'How every page works, common questions, and what changed in the site',
    reminders: 'Set a time and be reminded on the site, by the robot, on the phone and on Telegram',
    renderMeter: 'How much of Render\'s free plan this month has used, and the biggest senders',
    dataStatus: 'On the Mac: every sheet the site and the robot use, when it changed, when the Mac read it, and if it is ready',
    sheetGuard: 'Every sheet the site lives on: is it up to date, what is wrong, and where the parcels are',
    monthVideo: 'A 30 second film of any month: the TL race, classes, best day and total. Play it here or download it for WhatsApp',
    chassisClosure: 'Chassis tags force-closed by the bank — closures and negative balance by agent, day and class',
    tollDebit: 'Daily toll debit — date-wise and class-wise (TVC), count and amount',
    newAgents: 'New agents and TL changes',
    unusual: 'Agents with unusual wrong-VRN, replacement, chassis or spikes',
    ffAgentSummary: 'One agent or TL — stock, issuance and ageing, share as PDF',
    gvAgentSummary: 'One GV agent or TL — stock, issuance and ageing, share as PDF',
    fastagChampions: 'Top agents and TLs by class',
    settings: 'Branding, data sources, users and access',
    performance: 'How every agent and TL is doing this month',
    gvPerformance: 'How every GV agent and TL is doing this month'
  };
  function shortSubtitle(root, page) {
    try {
      const txt = SUBTITLES[page]; if (!txt || lang() === 'hi') return;
      const sub = root.querySelector('.page-head .sub'); if (!sub) return;
      sub.textContent = txt; sub.classList.add('sub-short');
    } catch { /* optional */ }
  }

  /** 🔀 v228 — jodi wale pages (Dashboard · Trend · Performance · Stock · Agent/TL Summary) ke upar FF ↔ GV switch. */
  function twinPair(page) {
    const def = pageDef(page); if (!def) return null;
    const ffId = def.twin ? def.id : def.twinOf, gvId = def.twin || (def.twinOf ? def.id : '');
    if (!ffId || !gvId) return null;
    const can = (id) => { const d = pageDef(id); return !!(d && FF.auth.can(d.perm)); };
    return can(ffId) && can(gvId) ? { ffId, gvId } : null;
  }
  function channelSwitchEl(page) {
    try {
      const p = twinPair(page); if (!p) return null;
      const { ffId, gvId } = p;
      const el = U.h(`<div class="ch-switch" role="tablist" aria-label="Channel"><a role="tab" href="#/${ffId}" class="ch-ff ${page === ffId ? 'on' : ''}" aria-selected="${page === ffId}">🟦 First Forward</a><a role="tab" href="#/${gvId}" class="ch-gv ${page === gvId ? 'on' : ''}" aria-selected="${page === gvId}">🟩 GV Partner</a></div>`);
      // Click par highlight turant badlo (page data baad me aata rahe), hover/touch par module pehle se laa lo
      el.addEventListener('click', (e) => {
        const a = e.target.closest('a'); if (!a || a.classList.contains('on')) { if (a) e.preventDefault(); return; }
        el.querySelectorAll('a').forEach((x) => { const on = x === a; x.classList.toggle('on', on); x.setAttribute('aria-selected', String(on)); });
      });
      const warm = (e) => { const a = e.target.closest('a'); if (a) prefetchPage(a.getAttribute('href').slice(2)); };
      el.addEventListener('pointerenter', warm, true);
      el.addEventListener('touchstart', warm, { passive: true, capture: true });
      return el;
    } catch { return null; }
  }
  function prefetchPage(id) {
    try { if (id && FF.lazy && FF.lazy.ensure && !FF.pages[id]) FF.lazy.ensure(id).catch(() => {}); } catch { /* optional */ }
  }
  function prefetchTwin(page) {
    const p = twinPair(page); if (!p) return;
    const other = page === p.ffId ? p.gvId : p.ffId;
    const run = () => {
      prefetchPage(other);
      // GV pages ka base data bhi idle me garam kar do
      try { if (other.startsWith('gv') && FF.gv && FF.gv.need) Promise.resolve(FF.gv.need('master', { only: true })).catch(() => {}); } catch { /* optional */ }
    };
    if (window.requestIdleCallback) requestIdleCallback(run, { timeout: 2500 }); else setTimeout(run, 800);
  }

  /** 🩺 v3.37 — Settings → Diagnostics ke SAVED fixes boot/par har page render par eagerly laga do.
      settings.js lazy load hota hai, isliye ye chhota sa hook app.js me hai: speed prefs (ff-no-anim /
      ff-lite) + attribute repairs (jaise `data-kpi-self="1"` — card ka click page khud handle kare,
      global kpiDetail hijack na kare). Rule localStorage me hai → reload ke baad bhi fix laga rehta hai. */
  FF.fastMode = () => {
    try {
      const p = JSON.parse(localStorage.getItem('ff_speed_prefs') || '{}') || {};
      if (typeof p.appFast === 'boolean') return p.appFast;
      const mm = (q) => !!(window.matchMedia && window.matchMedia(q).matches);
      return mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)') || !!navigator.standalone || mm('(pointer: coarse)');
    } catch { return false; }
  };
  const DIAG_ATTR_FIX = { kpiSelf: ['data-kpi-self', '1'] };
  function applySavedTweaks(root) {
    try {
      const prefs = JSON.parse(localStorage.getItem('ff_speed_prefs') || '{}') || {};
      const html = document.documentElement;
      if (html && html.classList) {
        html.classList.toggle('ff-no-anim', !!prefs.reduceMotion);
        html.classList.toggle('ff-lite', !!prefs.lite);
        // ⚡ v3.125.486 — App fast mode: installed app / phone par DEFAULT on (user Settings me band kar sakta hai)
        html.classList.toggle('ff-fast', FF.fastMode ? FF.fastMode() : false);
        if (html.classList.contains('ff-fast')) html.classList.remove('ff-3d');
      }
      const rules = JSON.parse(localStorage.getItem('ff_diag_attr_repairs') || '[]');
      if (!Array.isArray(rules) || !rules.length) return 0;
      const scope = root || document;
      if (!scope.querySelectorAll) return 0;
      let n = 0;
      for (const r of rules) {
        const fix = DIAG_ATTR_FIX[r && r.fixType];
        if (!fix || !r.selector) continue;
        let els = [];
        try { els = [...scope.querySelectorAll(r.selector)]; } catch { els = []; }
        for (const el of els) if (el && el.getAttribute && el.getAttribute(fix[0]) !== fix[1]) { el.setAttribute(fix[0], fix[1]); n++; }
      }
      return n;
    } catch { return 0; }
  }
  /** 🚦 v3.31 — kisi bhi option/page par click → upar patli chalti progress line (Reduce motion me bhi chalti hai).
      Only tab dikhti hai jab render 150ms se lamba ho (fast pages par flash nahi). */
  let routeTimer = 0, routeToken = 0;
  function routeProgress(on, token) {
    let el = document.getElementById('route-progress');
    if (!el && on) { el = U.h('<div id="route-progress" class="route-progress" role="progressbar" aria-label="Loading" hidden><i></i></div>'); document.body.appendChild(el); }
    clearTimeout(routeTimer);
    if (on) { routeToken = token || 0; routeTimer = setTimeout(() => { if (el && routeToken === current.token) el.hidden = false; }, 150); return; }
    if (token && token !== routeToken) return;
    if (el) el.hidden = true;
  }
  function openDataFreshness() {
    const old = U.$('#data-freshness-center');
    if (old) { old.remove(); return; }
    const ds = FF.data && FF.data.status ? FF.data.status() : {};
    const st = FF.store && FF.store.state ? FF.store.state : {};
    const gv = FF.gv && FF.gv.state ? FF.gv.state : {};
    const basis = U.channelBasis ? U.channelBasis('ff') : null;
    const gvBasis = U.channelBasis ? U.channelBasis('gv') : null;
    const fmtAt = (t) => t ? U.timeLabel(t) : 'Not loaded';
    const row = (name, at, note, cls) => `<div class="fresh-row"><span class="fresh-dot ${cls || ''}"></span><div><b>${U.esc(name)}</b><small>${U.esc(note)}</small></div><strong>${U.esc(fmtAt(at))}</strong></div>`;
    const host = U.h(`<div class="data-fresh-backdrop" id="data-freshness-center" role="dialog" aria-modal="true" aria-label="Data Freshness Center">
      <section class="data-fresh-card">
        <header><div><b>🕒 Data Freshness Center</b><small>Existing loaded state only — no extra Google/API request</small></div><button class="icon-btn small" data-fresh-close aria-label="Close">✕</button></header>
        <div class="data-fresh-body">
          <div class="fresh-grid">
            ${row('First Forward · EIR', st.loadedAt, basis ? `Report basis: ${basis.shortLabel} · T+1` : 'Report basis available after data load', st.loadedAt ? 'ok' : '')}
            ${row('GV Partner · live', gv.loadedAt, gvBasis ? `Latest data: ${gvBasis.shortLabel}` : 'Live basis available after data load', gv.loadedAt ? 'ok' : '')}
            ${row('Last query', ds.lastLoadAt, ds.lastSource ? `Source: ${ds.lastSource} · cache entries: ${ds.cacheEntries || 0}` : `Cache entries: ${ds.cacheEntries || 0}`, ds.lastLoadAt ? 'ok' : '')}
          </div>
          <div class="fresh-note"><b>⚡ Speed-safe design</b><span>Page data comes from the memory cache on repeat open. The CSV/Excel download path was not touched. Large sheets are not fully downloaded in the browser; the existing query/paging architecture is the same.</span></div>
          <div class="fresh-actions"><button class="btn small" data-fresh-refresh>↻ Fresh data load</button><button class="btn small" data-fresh-close>Close</button></div>
        </div>
      </section>
    </div>`);
    document.body.appendChild(host);
    host.querySelectorAll('[data-fresh-close]').forEach((b) => b.addEventListener('click', () => host.remove()));
    host.addEventListener('click', (e) => { if (e.target === host) host.remove(); });
    const rb = host.querySelector('[data-fresh-refresh]');
    if (rb) rb.addEventListener('click', () => { host.remove(); refresh(); });
  }

  function updateStatus(progress) {
    const el = U.$('#status');
    if (!el) return;
    const st = FF.store.state, gv = FF.gv ? FF.gv.state : null;
    const pre = FF.preloader ? FF.preloader.state : null;
    const loading = st.loading || (gv && gv.loading) || (pre && pre.running);
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const offlineEl = U.$('#offline-state');
    if (offlineEl) { offlineEl.hidden = !offline; offlineEl.textContent = offline ? '📴 Offline · last snapshot' : ''; offlineEl.className = `offline-state${offline ? ' is-offline' : ''}`; }
    if (loading) {
      const p = pre && pre.running ? pre.progress : (st.loading ? st.progress : gv.progress);
      // v3.125.896 — plain progress: one clamped percent (counts could read "17/16" while sheets were still joining)
      const pd = Number(p.done !== undefined ? p.done : p.loaded) || 0, pt = Number(p.total) || 0;
      const pct = pt > 0 ? Math.min(99, Math.max(0, Math.round((pd / pt) * 100))) : 0;
      el.innerHTML = `<span class="dot busy"></span> Loading data${pt > 0 ? ` ${pct}%` : ''}…`;
      return;
    }
    const t = FF.store.loadedAt || (gv && gv.loadedAt);
    const errs = Object.keys(st.errors || {}).length + (gv ? Object.keys(gv.errors).length : 0);
    el.innerHTML = offline
      ? '<span class="dot warn"></span> 📴 Offline — showing the last loaded data'
      : (t ? `<span class="dot ${errs ? 'warn' : 'live'}\"></span> Data ${U.timeLabel(t)}${errs ? ` · ${errs} failed${(st.retrying || (gv && gv.retrying)) ? ' — 🔁 auto-retry in progress…' : ''}` : ''}${FF.waking ? ' · getting the newest data…' : pre && pre.done ? ' · all sheets ready ✓' : ''}` : '<span class="dot"></span> Ready');
    const btn = U.$('#top-refresh'); if (btn) btn.classList.remove('spin');
    const statusEl = U.$('#status'); if (statusEl) { statusEl.title = 'Click: Data Freshness Center'; statusEl.style.cursor = 'pointer'; }
  }
  /** v3.125.1072 — the Mac copy: a small data light under the menu line (getting ready / all ready / a problem), tap = Data Status page. */
  let macT = 0;
  async function macLight() {
    clearTimeout(macT); let d = null;
    try { if (FF.auth && FF.auth.user) d = await FF.auth.api('/api/data-status'); } catch { d = null; }
    if (d && d.mac) {
      const first = !FF.isMac; FF.isMac = true; FF.macData = d; if (first) renderSidebar();
      let el = U.$('#mac-light'); const st = U.$('#status');
      if (!el && st) { el = document.createElement('a'); el.href = '#/dataStatus'; el.id = 'mac-light'; el.className = 'mac-light'; st.insertAdjacentElement('afterend', el); }
      if (el) {
        const c = d.counts || {}, all = (d.rows || []).length, ok = c.ok || 0, bad = c.bad || 0, load = (c.load || 0);
        const k = bad ? 'bad' : load ? 'load' : 'ok', last = (d.rows || []).map((r) => r.readAt).filter(Boolean).sort().pop();
        const tm = (x) => (x ? new Date(x).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '');
        el.className = `mac-light ${k}`; el.title = 'Open Data Status';
        el.innerHTML = `<i></i><span><b>${k === 'bad' ? `${bad} sheet${bad > 1 ? 's have' : ' has'} a problem` : k === 'load' ? `Getting data ready · ${ok} of ${all}` : `All data ready${last ? ` · ${tm(last)}` : ''}`}</b><small>${k === 'load' ? 'Pages work from the copy kept on the Mac' : k === 'bad' ? 'Tap to see which one' : 'Mac data status'}</small></span>`;
      }
      macT = setTimeout(macLight, (d.counts && (d.counts.load || d.counts.bad)) ? 15e3 : 60e3);
      return;
    }
    if (!(FF.auth && FF.auth.user)) macT = setTimeout(macLight, 5e3);   // not logged in yet: look again
  }
  window.addEventListener('ff:auth', () => macLight());
  let refreshing = false;
  async function refresh() {
    if (refreshing) return;
    refreshing = true;
    const fresh = FF.auth.can('refresh');
    U.toast(fresh ? 'Fetching fresh data from Google Sheet…' : 'Data reloading…');
    const btn = U.$('#top-refresh'); if (btn) btn.classList.add('spin');
    try {
      if (FF.pages.performance && FF.pages.performance.reset) FF.pages.performance.reset();
      if (FF.insights && FF.insights.reset) FF.insights.reset();
      if (FF.preloader && FF.preloader.fastSync) {
        await FF.preloader.fastSync(fresh);
      } else {
        FF.store.reset();
        if (FF.gv) FF.gv.reset();
        await Promise.all([FF.store.preload(true).catch(() => {}), FF.gv && FF.gv.enabled() ? FF.gv.preload(true).catch(() => {}) : Promise.resolve()]);
      }
    } catch (err) { console.error(err); }
    if (FF.masterProfile && FF.masterProfile.invalidate) FF.masterProfile.invalidate();
    if (FF.masterSearch && FF.masterSearch.invalidate) FF.masterSearch.invalidate();
    if (FF.agentSummary && FF.agentSummary.clearCaches) FF.agentSummary.clearCaches();
    refreshing = false;
    await renderCurrent();
    await checkFeedChange(true).catch(() => {}); // naya data ho to notification + voice announcement
    const errors = FF.preloader ? FF.preloader.state.errors : [];
    U.toast(errors.length ? 'Some sheets could not update. Retry refresh.' : 'Data updated ✓', errors.length ? 'warn' : 'ok');
  }

  /** ⚡ v3.125.101 — poora data dobara: server cache + stock index + dispatch, browser ke saved sheets bhi saaf. */
  async function forceRefresh() {
    if (refreshing) return;
    U.toast('⚡ Force refresh — reloading all sheets (1-2 min)…');
    try {
      const r = await FF.auth.api('/api/data/force-refresh', 'POST', {});
      if (r && r.already) U.toast(r.message || 'Just refreshed', 'warn');
    } catch (err) { U.toast(`Server refresh: ${err.message || err}`, 'warn'); }
    try { if (FF.data && FF.data.snapshots && FF.data.snapshots.clear) await FF.data.snapshots.clear(); } catch { /* optional */ }
    try { if (FF.data && FF.data.clearCache) FF.data.clearCache(); } catch { /* optional */ }
    try { Object.keys(localStorage).filter((k) => /^ff_dspst\|/.test(k)).forEach((k) => localStorage.removeItem(k)); } catch { /* private mode */ }
    await refresh();
  }

  // ---- drawer ----
  let drawerStack = [];
  let activeDrawerSnap = null;
  function currentDrawerSnapshot() {
    return activeDrawerSnap ? { ...activeDrawerSnap } : null;
  }
  function restoreDrawerSnapshot(snap) {
    if (!snap) return;
    openDrawer({ ...snap, fromBack: true });
  }
  function openDrawer({ kicker, title, sub, body, actions, wide, age, loading, replace, fromBack }) {
    const isOpen = !!(U.$('#drawer') && U.$('#drawer').classList.contains('open'));
    const htmlStr = String(body || '');
    const isLoader = !!loading || (/class="loading"/.test(htmlStr) && htmlStr.length < 900);
    if (isOpen && activeDrawerSnap && !activeDrawerSnap.loading && !replace && !fromBack && !isLoader) {
      drawerStack.push({ ...activeDrawerSnap });
    }
    let finalActions = actions || '';
    if (!isLoader && !/<form[\s>]/i.test(htmlStr)) {
      if (drawerStack.length && !/data-kd-back|data-drawer-back|data-mp-back/.test(finalActions)) {
        finalActions = `<button class="btn small" data-drawer-back>← Back</button>${finalActions}`;
      }
      if (FF.auth && FF.auth.can && FF.auth.can('export')) {
        if (!/data-drawer-csv/.test(finalActions)) finalActions += '<button class="btn small" data-drawer-csv title="Download Drawer CSV">⬇ CSV</button>';
        if (!/data-drawer-pdf/.test(finalActions)) finalActions += '<button class="btn small" data-drawer-pdf title="Download Drawer PDF">📄 PDF</button>';
      }
    }
    if (!isLoader) {
      activeDrawerSnap = { kicker, title, sub, body, actions, wide, age, loading: false };
    }
    U.$('#drawer').classList.toggle('wide', !!wide);
    U.$('#drawer-kicker').textContent = kicker || '';
    U.$('#drawer-title').textContent = title || '';
    U.$('#drawer-sub').innerHTML = sub || '';
    U.$('#drawer-actions').innerHTML = finalActions;
    const ageHtml = drawerAgeHtml({ kicker, title, body, age });
    U.$('#drawer-body').innerHTML = (body || '') + ageHtml;
    U.$('#drawer').classList.add('open');
    U.$('#drawer-backdrop').hidden = false;
    document.body.classList.add('no-scroll');
    U.$('#drawer-body').scrollTop = 0;
    if (FF.charts && FF.charts.mount) FF.charts.mount(U.$('#drawer-body'));
    enhanceCharts(U.$('#drawer-body'));
    enhanceTables(U.$('#drawer-body'));
    translateDom(U.$('#drawer-body'));
    if (ageHtml && FF.stockAge && FF.stockAge.decorate) FF.stockAge.decorate(U.$('#drawer-body')).catch(() => {});
  }
  function extractDrawerData() {
    const bodyEl = U.$('#drawer-body');
    const title = (U.$('#drawer-title') && U.$('#drawer-title').textContent || 'Drawer Report').trim();
    const kicker = (U.$('#drawer-kicker') && U.$('#drawer-kicker').textContent || '').trim();
    const sub = (U.$('#drawer-sub') && U.$('#drawer-sub').textContent || '').replace(/\s+/g, ' ').trim();
    const kpis = [];
    if (bodyEl) {
      bodyEl.querySelectorAll('.dkpi, .kd-stat, .mp-kpi, .mini-kpi').forEach((el) => {
        const lbl = (el.querySelector('small, span, .mini-label') || {}).textContent || '';
        const val = (el.querySelector('b, strong, .mini-value') || {}).textContent || '';
        const spans = [...el.querySelectorAll('span, small')].map((s) => (s.textContent || '').trim()).filter((t) => t && t !== lbl.trim() && t !== val.trim());
        if (lbl.trim() || val.trim()) kpis.push({ label: lbl.trim(), value: val.trim(), sub: spans.join(' · ') });
      });
    }
    const tables = [];
    if (bodyEl) {
      bodyEl.querySelectorAll('table').forEach((tbl, idx) => {
        const sec = tbl.closest('section, .dsec, .mp-sec, details');
        const headingEl = sec ? sec.querySelector('h4, h3, summary') : null;
        const tTitle = (headingEl ? headingEl.textContent : `Table ${idx + 1}`).replace(/\s+/g, ' ').trim();
        const rawRows = U.tableToRows(tbl).filter((r) => r.some((c) => String(c || '').trim() !== ''));
        if (!rawRows.length) return;
        const head = rawRows[0];
        const rows = rawRows.slice(1);
        const hasTotal = rows.some((r) => /^(total|grand total|tl total)\b/i.test(String(r[0] || '').trim()));
        if (!hasTotal && rows.length > 1 && head.length > 1) {
          const totRow = head.map((_, ci) => {
            if (ci === 0) return 'Grand Total';
            let sum = 0, numCount = 0;
            rows.forEach((r) => {
              const raw = String(r[ci] || '').replace(/,/g, '').trim();
              if (/^-?\d+(\.\d+)?$/.test(raw)) { sum += Number(raw); numCount++; }
            });
            return numCount === rows.length && numCount > 0 ? U.fmt(sum) : '';
          });
          if (totRow.slice(1).some(Boolean)) rows.push(totRow);
        }
        tables.push({ title: tTitle, head, rows });
      });
    }
    return { title, kicker, sub, kpis, tables };
  }
  function exportDrawerCsv() {
    if (!FF.auth.can('export')) { U.toast('No download permission', 'err'); return; }
    const d = extractDrawerData();
    const out = [[d.title, d.kicker, d.sub]];
    if (d.kpis.length) {
      out.push([], ['KPI Metric', 'Value', 'Details']);
      d.kpis.forEach((k) => out.push([k.label, k.value, k.sub]));
    }
    d.tables.forEach((t) => {
      out.push([], [t.title], t.head, ...t.rows);
    });
    U.downloadCsv(`${d.title || 'Details'}.csv`, ['Section / Field', 'Value / Col 2', 'Col 3', 'Col 4', 'Col 5', 'Col 6', 'Col 7', 'Col 8'], out);
    U.toast('Drawer CSV downloaded ✓', 'ok');
  }
  async function exportDrawerPdf(btn) {
    if (!FF.auth.can('export')) { U.toast('No download permission', 'err'); return; }
    const drawerPdfName = `${((U.$('#drawer-title') || {}).textContent || 'Details').trim()}.pdf`;   // v3.125.1035 — asked for the data before it was read, so the drawer PDF never came
    if (U.downloadStart) U.downloadStart(drawerPdfName, 'Preparing PDF…');
    if (U.downloadYield) await U.downloadYield();
    try {
      if (!FF.pdf && FF.lazy && FF.lazy.need) await FF.lazy.need('pdf');
      if (!FF.pdf || !FF.pdf.doc) throw new Error('The PDF module did not load');
      if (btn) U.setButtonBusy(btn, true, 'PDF…');
      const d = extractDrawerData();
      // v3.34 — structured API (kpis + table) se multi-page PDF; finish() ab Blob deta hai.
      const doc = FF.pdf.doc({
        title: d.title || 'Drawer Report',
        subtitle: [d.kicker, d.sub].filter(Boolean).join(' · '),
        right: `Generated ${new Date().toLocaleString('en-IN')}`
      });
      if (d.kpis.length) doc.kpis(d.kpis.slice(0, 12).map((k) => ({ label: k.label, value: k.value, sub: k.sub })), 4);
      let used = d.kpis.length > 0;
      (d.tables || []).forEach((t) => {
        if (!t || !t.head || !t.rows || !t.rows.length) return;
        doc.section(t.title || 'Table', `${t.rows.length} rows`);
        doc.table({ headers: t.head, align: t.head.map((h, i) => (i === 0 ? 'left' : 'right')), rows: t.rows.slice(0, 400) });
        used = true;
      });
      if (!used) doc.text('Summary details exported.');
      FF.pdf.download(doc.finish(), drawerPdfName);
      U.toast('Drawer PDF downloaded ✓', 'ok');
    } catch (err) {
      if (U.downloadFail) U.downloadFail(drawerPdfName, (err && err.message) || 'PDF export failed');
      U.toast((err && err.message) || 'PDF export failed', 'err');
    } finally {
      if (btn) U.setButtonBusy(btn, false);
    }
  }
  /** 🧓 v3.31 — HAR drawer me stock ageing. Drawer khud `age: { kind: 'agent'|'tl'|'agents'|'all', key, ch, keys, tls, title }`
      bata sakta hai (`age: false` = nahi chahiye); na bataye to kicker/title se andaza: agent / TL / poora network.
      Forms (note, saved view) aur sirf-loader wale pehle frame me nahi lagta; pehle se ageing ho to not again. */
  function drawerAgeScope({ kicker, title, body, age }) {
    if (age === false || !FF.stockAge || !FF.stockAge.sectionHtml) return null;
    if (FF.auth && FF.auth.can && FF.auth.can('stock') === false && FF.auth.can('gvStock') === false) return null;
    const html = String(body || '');
    if (/data-age-host|data-drawer-age/.test(html)) return null;
    if (age && typeof age === 'object') return age;
    if (/<form[\s>]/i.test(html)) return null;
    if (/class="loading"/.test(html) && html.length < 900) return null;
    const k = String(kicker || ''), t = String(title || '').trim();
    const both = `${k} ${t}`;
    const ch = /\bGV\b|GV Partner/i.test(both) ? 'gv' : /\bFF\b|First Forward/i.test(both) ? 'ff' : '';
    const clean = (x) => x.replace(/^[^\p{L}\p{N}]+/u, '').replace(/\s*·\s*(FF|GV)\s*agent$/i, '').replace(/\s*·\s*stock$/i, '').trim();
    if (/team leader|\bTL\b/i.test(k) && t) return { kind: 'tl', key: clean(t), ch, title: clean(t) };
    if (/\bagent\b/i.test(k) && !/\bagents\b/i.test(k) && t) return { kind: 'agent', key: clean(t), ch, title: clean(t) };
    return { kind: 'all', key: 'all', ch };
  }
  function drawerAgeHtml(o) {
    try {
      const scope = drawerAgeScope(o);
      if (!scope) return '';
      const open = scope.open !== undefined ? !!scope.open : scope.kind !== 'all';
      return FF.stockAge.sectionHtml(scope, { open, title: scope.title || scope.key });
    } catch (err) { console.warn('drawer ageing', err && err.message); return ''; }
  }
  function closeDrawer() {
    U.$('#drawer').classList.remove('open');
    U.$('#drawer-backdrop').hidden = true;
    document.body.classList.remove('no-scroll');
    drawerStack = [];
    activeDrawerSnap = null;
    if (FF.kpiDetail && FF.kpiDetail.resetHistory) FF.kpiDetail.resetHistory();
  }
  function openSidebar() {
    document.body.classList.add('side-open');
    U.$$('#menu-btn, #mobile-nav [data-mobile-action="more"]').forEach((button) => button.setAttribute('aria-expanded', 'true'));
  }
  function closeSidebar() {
    document.body.classList.remove('side-open');
    U.$$('#menu-btn, #mobile-nav [data-mobile-action="more"]').forEach((button) => button.setAttribute('aria-expanded', 'false'));
  }
  function toggleSidebar() {
    if (document.body.classList.contains('side-open')) closeSidebar();
    else openSidebar();
  }

  function exportCard(btn) {
    if (!FF.auth.can('export')) { U.toast('No download permission', 'err'); return; }
    const card = btn.closest('.card') || document;
    const table = card.querySelector('table');
    if (!table) { U.toast('There is no table in this card', 'err'); return; }
    const rows = U.tableToRows(table);
    U.downloadCsv(`${btn.dataset.name || 'export'}-${U.stamp()}.csv`, rows[0] || [], rows.slice(1));
    U.toast('CSV downloaded');
  }
  async function share(el) {
    if (!FF.auth.can('share')) { U.toast('No share permission', 'err'); return; }
    const text = el.dataset.text || '';
    const kind = el.dataset.share;
    if (kind === 'copy') { await U.copyText(text); U.toast('Copied ✓', 'ok'); return; }
    if (kind === 'mail') { location.href = U.mailLink(el.dataset.subject || FF.config.appName, text, el.dataset.to || FF.config.contacts.teamEmail); return; }
    if (FF.config.feat && FF.config.feat('share') === false) { U.toast('WhatsApp share is off — turn it ON from Settings → 🎛 Features', 'warn'); return; }
    await U.copyText(text);
    window.open(U.waLink(text, el.dataset.phone || ''), '_blank', 'noopener');
    U.toast('Message copied — opening WhatsApp');
  }

  // ---- location permission on app open — banner + auto ----
  function ensureLocBanner() {
    let el = U.$('#loc-banner');
    if (el) return el;
    el = U.h('<div id="loc-banner" class="loc-banner" hidden><span>📍 Location access is needed — allow it for field tracking</span><button class="btn small primary" id="loc-allow">Allow</button><button class="btn small" id="loc-dismiss">✕</button></div>');
    document.body.appendChild(el);
    U.$('#loc-allow', el).addEventListener('click', () => { el.hidden = true; shareLocationSilently(); });
    U.$('#loc-dismiss', el).addEventListener('click', () => { el.hidden = true; localStorage.setItem('ff_loc_prompt', String(Date.now())); });
    return el;
  }
  function requestLocationOnOpen() {
    if (!navigator.geolocation) return;
    const lastPrompt = localStorage.getItem('ff_loc_prompt');
    if (lastPrompt && Date.now() - Number(lastPrompt) < 24*60*60*1000) return;
    if (navigator.permissions) {
      navigator.permissions.query({ name: 'geolocation' }).then(p => {
        if (p.state === 'denied') return;
        if (p.state === 'granted') {
          shareLocationSilently();
        } else {
          const banner = ensureLocBanner();
          banner.hidden = false;
          // Also try silent after 2s if user interacts
          setTimeout(() => { if (!banner.hidden) { /* keep visible */ } }, 100);
        }
      }).catch(() => {
        const banner = ensureLocBanner();
        banner.hidden = false;
      });
    } else {
      const banner = ensureLocBanner();
      banner.hidden = false;
    }
  }
  function shareLocationSilently() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(async (pos) => {
      try {
        await FF.auth.api('/api/auth/location', 'POST', { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy });
        await FF.auth.refreshUser();
        renderTopUser();
        const b = U.$('#loc-banner'); if (b) b.hidden = true;
        U.toast('📍 Location shared ✓', 'ok');
      } catch (e) { console.warn('Location share failed', e.message); }
    }, (err) => {
      console.warn('Geolocation error', err.message);
      localStorage.setItem('ff_loc_prompt', String(Date.now()));
      const b = U.$('#loc-banner'); if (b) b.hidden = true;
      if (err.code === 1) U.toast('Location denied — you can share it later from Settings → My account', 'warn');
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 });
  }

  function showKpiSummary(title, value, foot) {
    U.$('#kpi-summary-modal')?.remove();
    const modal = document.createElement('div');
    modal.id = 'kpi-summary-modal'; modal.className = 'kpi-modal-backdrop';
    modal.innerHTML = `<section class="kpi-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}"><button class="icon-btn kpi-modal-close" aria-label="Close">✕</button><span class="kpi-modal-kicker">KPI SUMMARY · ${esc(FF.pages[current.page]?.title || current.page)}</span><h2>${esc(title)}</h2><strong>${esc(value)}</strong><p>${esc(foot || 'Selected KPI total.')}</p><button class="btn primary kpi-modal-done">Done</button></section>`;
    document.body.append(modal);
    const close = () => modal.remove();
    modal.addEventListener('click', (e) => { if (e.target === modal || e.target.closest('.kpi-modal-close,.kpi-modal-done')) close(); });
  }

  // ---- table experience: density, columns, sticky context and export ------------------------------
  function tableDensity() { try { return localStorage.getItem('ff_table_density') || 'comfortable'; } catch { return 'comfortable'; } }
  function setTableDensity(value) {
    try {
      localStorage.setItem('ff_table_density', value);
      localStorage.setItem('ff_density', value);
    } catch {}
    document.documentElement.dataset.tableDensity = value;
    if (value === 'compact') document.documentElement.setAttribute('data-density', 'compact');
    else document.documentElement.removeAttribute('data-density');
    document.querySelectorAll('table').forEach((t) => t.classList.toggle('table-density-compact', value === 'compact'));
    const btn = U.$('#density-toggle');
    if (btn) {
      btn.textContent = value === 'compact' ? '≡' : '▦';
      btn.title = value === 'compact' ? 'Compact density active — tap for Comfortable · डेंसिटी' : 'Comfortable density active — tap for Compact · डेंसिटी';
      btn.setAttribute('aria-label', btn.title);
      btn.setAttribute('aria-pressed', String(value === 'compact'));
    }
    document.querySelectorAll('button[data-table-density]').forEach((b) => {
      if (b === document.documentElement || b === document.body) return;
      b.textContent = value === 'compact' ? '↕ Comfortable' : '↕ Compact';
    });
  }
  function toggleTableDensity() {
    const next = tableDensity() === 'compact' ? 'comfortable' : 'compact';
    setTableDensity(next);
    if (U.toast) U.toast(next === 'compact' ? '≡ Compact view enabled' : '▦ Comfortable view enabled', 'info');
  }
  /** 🏷️ Barcode / serial columns → dash wala format (608116-011-0558601) har table me. */
  const BARCODE_HEAD_RE = /barcode|serial|serial\s*number|bc\b/i;
  function barcodeColumnIndexes(table) {
    const heads = [...table.querySelectorAll('thead th')];
    const out = [];
    heads.forEach((th, i) => { if (BARCODE_HEAD_RE.test(th.textContent || '')) out.push(i); });
    return out;
  }
  /** Table ke barcode cells ko display format me badlo (value + data-full attribute me original). */
  function polishBarcodes(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('table').forEach((table) => {
      const cols = barcodeColumnIndexes(table);
      if (!cols.length) return;
      table.querySelectorAll('tbody tr').forEach((tr) => {
        cols.forEach((i) => {
          const td = tr.children[i];
          if (!td || td.dataset.bcDone === '1') return;
          const full = (td.textContent || '').trim();
          const pretty = U.barcode(full);
          if (pretty && pretty !== full) {
            td.dataset.bcDone = '1';
            td.dataset.bcFull = full;
            td.textContent = pretty;
            td.title = `${full} · barcode`;
          }
        });
      });
    });
  }

  // ☷ Column chooser helpers — hidden column indexes per page + table, one shared <style> with nth-child rules.
  let ccSeq = 0, ccOutsideBound = false;
  const ccRules = new Map();
  function colStoreKey(table, heads) {
    const sig = table.id || heads.map((th) => (th.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 24)).join('|');
    return `ff_cols:${(current && current.page) || 'page'}:${sig}`.slice(0, 300);
  }
  function readHiddenCols(key) {
    try { const v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v.map(Number).filter(Number.isInteger) : []; } catch { return []; }
  }
  function writeHiddenCols(key, set) {
    try { if (set.size) localStorage.setItem(key, JSON.stringify([...set])); else localStorage.removeItem(key); } catch { /* private mode */ }
  }
  function applyHiddenCols(table, set) {
    if (!table.dataset.cc) table.dataset.cc = String(++ccSeq);
    const id = table.dataset.cc;
    // Hide the matching <col> too: with table-layout: fixed the colgroup widths are positional, so a hidden column whose <col>
    // stayed behind shifted every later width onto the wrong column (class chips in Stock / Current got squeezed and overlapped).
    if (set.size) ccRules.set(id, [...set].map((i) => `table[data-cc="${id}"] > * > tr > :nth-child(${i + 1}),\ntable[data-cc="${id}"] > colgroup > :nth-child(${i + 1})`).join(',\n') + ' { display: none; }');
    else ccRules.delete(id);
    // Drop rules for tables that are no longer on the page.
    for (const k of [...ccRules.keys()]) if (!document.querySelector(`table[data-cc="${k}"]`)) ccRules.delete(k);
    let style = document.getElementById('ff-cc-style');
    if (!style) { style = document.createElement('style'); style.id = 'ff-cc-style'; document.head.appendChild(style); }
    style.textContent = [...ccRules.values()].join('\n');
  }

  // ⚡ v3.125.88 — bahut lambi tables (300+ rows) pehle 150 rows dikhati hain, remaining "Show more" se —
  // poori 700-1000 rows ek saath layout/paint karne se page atakta tha. CSV / search ke liye rows DOM me hi rehti hain.
  function foldLongTables(root) {
    root.querySelectorAll('table').forEach((table) => {
      const body = table.tBodies && table.tBodies[0];
      if (!body || table.dataset.noFold !== undefined || table.__folded) return;
      const rows = body.rows;
      if (rows.length <= 300) return;
      table.__folded = true;
      const SHOW = 150;
      for (let i = SHOW; i < rows.length; i++) rows[i].hidden = true;
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'btn small table-fold-more';
      const left = () => [...rows].filter((r) => r.hidden).length;
      const label = () => { const n = left(); btn.textContent = n ? `⬇ More ${Math.min(300, n).toLocaleString('en-IN')} show rows (${n.toLocaleString('en-IN')} remaining)` : ''; btn.hidden = !n; };
      btn.addEventListener('click', () => { let k = 0; for (const r of rows) { if (r.hidden) { r.hidden = false; if (++k >= 300) break; } } label(); });
      label();
      const host = table.closest('.table-wrap') || table;
      host.insertAdjacentElement('afterend', btn);
    });
  }
  function enhanceTables(root) {
    if (!root || !root.querySelectorAll) return;
    try { foldLongTables(root); } catch { /* fold optional */ }
    polishBarcodes(root);
    setTableDensity(tableDensity());
    root.querySelectorAll('.table-wrap').forEach((wrap) => {
      const table = wrap.querySelector('table');
      if (!table || wrap.classList.contains('no-tools') || wrap.querySelector('.table-tools')) return;
      const toolbar = document.createElement('div');
      toolbar.className = 'table-tools';
      toolbar.innerHTML = `<span class="table-tools-title">Table</span><span class="table-tools-note">${table.tBodies && table.tBodies[0] ? `${table.tBodies[0].rows.length} rows` : 'view'}</span><button type="button" class="btn small" data-table-density title="Toggle compact row density">${tableDensity() === 'compact' ? '↕ Comfortable' : '↕ Compact'}</button><button type="button" class="btn small" data-table-columns title="Choose visible columns">☷ Columns</button><button type="button" class="btn small" data-table-export title="Export this table">⬇ CSV</button>`;
      const menu = document.createElement('div');
      menu.className = 'table-columns-menu'; menu.hidden = true;
      // v3.79 — column choice is remembered per page + table, and applied with a CSS rule so rows re-rendered
      // later (search / filter / "show more") stay hidden too.
      const heads = [...table.querySelectorAll('thead th')];
      const colKey = colStoreKey(table, heads);
      const hiddenCols = new Set(readHiddenCols(colKey).filter((i) => i > 0 && i < heads.length));
      heads.forEach((th, i) => {
        const label = (th.textContent || `Column ${i + 1}`).replace(/\s+/g, ' ').trim().slice(0, 60) || `Column ${i + 1}`;
        const row = document.createElement('label');
        row.innerHTML = `<input type="checkbox" data-table-col="${i}"${hiddenCols.has(i) ? '' : ' checked'}${i === 0 ? ' disabled title="First column always stays visible"' : ''}> <span>${esc(label)}</span>`;
        menu.appendChild(row);
      });
      const resetRow = document.createElement('div');
      resetRow.className = 'table-columns-foot';
      resetRow.innerHTML = '<button type="button" class="btn small" data-table-cols-reset>Show all</button>';
      menu.appendChild(resetRow);
      wrap.insertBefore(toolbar, table);
      wrap.appendChild(menu);
      toolbar.querySelector('[data-table-density]').addEventListener('click', () => {
        const next = tableDensity() === 'compact' ? 'comfortable' : 'compact';
        setTableDensity(next);
      });
      toolbar.querySelector('[data-table-columns]').addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
      toolbar.querySelector('[data-table-export]').addEventListener('click', () => {
        if (!FF.auth.can('export')) { U.toast('No download permission', 'err'); return; }
        const rows = U.tableToRows(table); const sec = (() => { try { const box = table.closest('section, .card, .kd-sec, .kd-block'); const h = box && box.querySelector('h2, h3, h4, .card-head'); return U.headShort(h).slice(0, 60); } catch { return ''; } })(); U.downloadCsv(`${sec || current.page || 'table'} - ${U.stamp()}.csv`, rows[0] || [], rows.slice(1)); U.toast('Table CSV downloaded ✓', 'ok');
      });
      const colBtn = toolbar.querySelector('[data-table-columns]');
      const applyCols = () => {
        applyHiddenCols(table, hiddenCols);
        writeHiddenCols(colKey, hiddenCols);
        colBtn.textContent = hiddenCols.size ? `☷ Columns · ${hiddenCols.size} hidden` : '☷ Columns';
        colBtn.classList.toggle('active', hiddenCols.size > 0);
      };
      menu.querySelectorAll('[data-table-col]').forEach((input) => input.addEventListener('change', () => {
        const index = Number(input.dataset.tableCol);
        if (input.checked) hiddenCols.delete(index); else hiddenCols.add(index);
        applyCols();
      }));
      resetRow.querySelector('[data-table-cols-reset]').addEventListener('click', (e) => {
        e.stopPropagation();
        hiddenCols.clear();
        menu.querySelectorAll('[data-table-col]').forEach((input) => { input.checked = true; });
        applyCols();
      });
      if (hiddenCols.size) applyCols();
      if (!ccOutsideBound) {
        ccOutsideBound = true;
        document.addEventListener('click', (e) => {
          document.querySelectorAll('.table-columns-menu:not([hidden])').forEach((m) => {
            if (!m.contains(e.target) && !(e.target.closest && e.target.closest('[data-table-columns]'))) m.hidden = true;
          });
        });
      }
      table.classList.toggle('table-density-compact', tableDensity() === 'compact');
    });
  }

  // 🔢 Animated Odometer Number Ticker for metric counters
  function runOdometerCounters(root) {
    if (!root || typeof window === 'undefined' || typeof requestAnimationFrame === 'undefined') return;
    const items = root.querySelectorAll('.kpi-value, .mini-value');
    items.forEach((el) => {
      if (el.dataset.odometerRan) return;
      if (el.closest && el.closest('.page-soft')) { el.dataset.odometerRan = '1'; return; }   // a background redraw shows the new number at once, no count-up again
      if (el.children.length) return;   // card me HTML (list / chips / spans) ho to textContent se mat badlo — warna poora structure text ban jaata hai
      const raw = (el.textContent || '').trim();
      if (!raw || raw === '—' || raw === '...' || raw === 'loading…') return;
      const m = raw.match(/^([^\d\-+]*)([-+]?[\d,]+(?:\.\d+)?)(.*)$/);
      if (!m) return;
      const prefix = m[1] || '';
      const numStr = m[2].replace(/,/g, '');
      const targetNum = parseFloat(numStr);
      const suffix = m[3] || '';
      if (isNaN(targetNum) || targetNum === 0) return;
      el.dataset.odometerRan = '1';
      const isDec = m[2].includes('.');
      const decimals = isDec ? (m[2].split('.')[1] || '').length : 0;

      const duration = 480; // ms
      const startTime = performance.now();
      const startNum = Math.max(0, Math.floor(targetNum * 0.15));
      el.classList.add('odometer-active');

      function step(now) {
        const elapsed = now - startTime;
        const p = Math.max(0, Math.min(elapsed / duration, 1));   // the frame time can be older than the start time — never ease backwards into huge negatives
        const ease = 1 - Math.pow(1 - p, 3); // cubic ease-out
        const current = startNum + (targetNum - startNum) * ease;
        const formatted = U.fmt ? U.fmt(isDec ? current : Math.round(current), decimals) : Math.round(current);
        el.textContent = `${prefix}${formatted}${suffix}`;
        if (p < 1) {
          requestAnimationFrame(step);
        } else {
          const finalFmt = U.fmt ? U.fmt(targetNum, decimals) : targetNum;
          el.textContent = `${prefix}${finalFmt}${suffix}`;
          el.classList.remove('odometer-active');
        }
      }
      requestAnimationFrame(step);
    });
  }
  FF.runOdometerCounters = runOdometerCounters;

  let odoObserver = null;
  function observeOdometer(root = (typeof document !== 'undefined' ? document.body : null)) {
    if (typeof MutationObserver === 'undefined' || !root || odoObserver) return;
    odoObserver = new MutationObserver((mutations) => {
      // v3.125.893 — text-only changes (count-ups, clocks, tickers) add no new tiles: skip them.
      // v3.125.894 — scan right away (not a frame later): the tile must be read before any other count-up writes a start number into it,
      // or the tile ends on its neighbour's number.
      const tileText = (m) => { const t = m.target; const k = t && t.closest && t.closest('.kpi-value, .mini-value'); return !!(k && !k.dataset.odometerRan); };
      if (mutations.some((m) => Array.prototype.some.call(m.addedNodes, (n) => n.nodeType === 1) || (m.addedNodes.length && tileText(m)))) runOdometerCounters(root);
    });
    try {
      odoObserver.observe(root, { childList: true, subtree: true });
    } catch { /* ignore */ }
  }

  // 🌟 Cursor Spotlight & Border Glow Effect (Vercel / Stripe Style)
  function initSpotlight() {
    if (typeof document === 'undefined' || window.__ffSpotlightReady) return;
    window.__ffSpotlightReady = true;
    let spotRaf = 0;
    document.addEventListener('pointermove', (e) => {
      if (spotRaf) return;
      spotRaf = requestAnimationFrame(() => {
        spotRaf = 0;
        const target = e.target && e.target.closest && e.target.closest('.card, .kpi, .grid-card, .pro-card, .ua-card');
        if (!target) return;
        const rect = target.getBoundingClientRect();
        const x = Math.round(e.clientX - rect.left);
        const y = Math.round(e.clientY - rect.top);
        target.style.setProperty('--spot-x', `${x}px`);
        target.style.setProperty('--spot-y', `${y}px`);
      });
    }, { passive: true });
  }

  function bind() {
    initSpotlight();
    // Sidebar stays fixed/visible on desktop — the old hover auto-hide mode is removed.
    document.body.classList.remove('sidebar-auto'); try { localStorage.removeItem('ff_sidebar_auto'); } catch { /* private mode */ }
    window.addEventListener('hashchange', () => { paramOverride = null; renderCurrent(); toggleUserMenu(false); });
    U.$('#menu-btn').addEventListener('click', toggleSidebar);
    const themeBtn = U.$('#theme-toggle'); if (themeBtn) themeBtn.addEventListener('click', toggleThemeMode);
    const densBtn = U.$('#density-toggle'); if (densBtn) densBtn.addEventListener('click', toggleTableDensity);
    setTableDensity(tableDensity());
    const langBtn = U.$('#lang-toggle');
    if (langBtn) {
      langBtn.addEventListener('click', toggleLangMenu);
      const l = lang();
      langBtn.title = l === 'hi' ? 'भाषा' : l === 'en' ? 'Language' : 'भाषा · Language';
      langBtn.setAttribute('aria-label', langBtn.title);
    }
    if (FF.i18n) FF.i18n.translateTitle();
    applyThemeMode();
    applyA11y();
    try { updateFocusMode(localStorage.getItem('ff_focus_mode') === '1'); } catch { updateFocusMode(false); }
    const focusBtn = U.$('#focus-toggle');
    if (focusBtn) focusBtn.addEventListener('click', () => { const on = updateFocusMode(); U.toast(on ? '🎯 Focus mode ON — distraction-free view' : 'Focus mode OFF', 'ok'); });
    const a11yBtn = U.$('#a11y-btn');
    if (a11yBtn) a11yBtn.addEventListener('click', (e) => { e.stopPropagation(); renderA11yPanel(); });
    window.addEventListener('online', () => { updateStatus(); renderGlobalFilters(); U.toast('🌐 Internet is back — tap ↻ to load fresh data', 'ok'); });
    window.addEventListener('offline', () => { updateStatus(); U.toast('📴 Offline ho — last loaded data dikhega', 'warn'); });
    U.$('#side-backdrop').addEventListener('click', closeSidebar);
    U.$('#top-refresh').addEventListener('click', refresh);
    const statusEl = U.$('#status'); if (statusEl) statusEl.addEventListener('click', openDataFreshness);
    macLight();
    window.addEventListener('ff:data-loaded', () => updateStatus());
    // ⚡ Panel links instant: hover/tap karte hi us page ka lazy module prefetch ho jaata hai
    //    (pehla click bina ruke khulta hai), aur ACTIVE link dobara click karne par page refresh
    //    hota hai — pehle hash same hone par nothing hota tha ("click par khulta hi nahi").
    // 🌙 v3.125.537 — saath me us page ka STORE DATA bhi warm: hover/tap par hi rows load hone
    //    lagti hain, to click karte hi Stock / Issuance / profile ka data turant is shown.
    //    (store.loadKey job-dedupe karta hai — dobara hover par duplicate Google query nahi jaati.)
    const DATA_WARM = {
      stock: ['stock', 'stockAgents', 'stockTypes', 'daily', 'agents', 'agentClass'],
      tagIssued: ['daily'],
      performance: ['report', 'daily', 'agentClass', 'agentDailyClass'],
      masterSearch: ['agents', 'stockAgents', 'daily', 'agentClass'],
      home: ['daily', 'stock', 'agentClass'],
      dashboard: ['daily', 'agents', 'status', 'stock', 'stockAgents', 'report'],
      trend: ['daily', 'agents'],
      directAgents: ['daily']
    };
    const warmPageData = (id) => {
      try {
        if (!id || !FF.auth || !FF.auth.user || !FF.store || !FF.store.need) return;   // login se pehle nahi
        const keys = DATA_WARM[id];
        if (!keys) return;
        for (const k of keys) Promise.resolve(FF.store.need(k, { only: true })).catch(() => {});
      } catch { /* warm best-effort — normal render apne aap load karta hai */ }
    };
    const prefetchFrom = (el) => {
      const a = el && el.closest && el.closest('a[href^="#/"]');
      if (!a || !FF.lazy || !FF.lazy.ensure) return;
      const id = decodeURIComponent((a.getAttribute('href') || '').replace(/^#\/?/, '').split('?')[0].split('/')[0] || '');
      if (id && id !== 'sheet') { FF.lazy.ensure(id).catch(() => {}); warmPageData(id); }
    };
    FF.warmPageData = warmPageData;   // lazy.js intent prefetch (focusin) se bhi data warm ho sake
    document.addEventListener('mouseover', (e) => prefetchFrom(e.target), { passive: true });
    document.addEventListener('pointerdown', (e) => prefetchFrom(e.target), { passive: true, capture: true });
    // 📱 Mobile: chhote screen par topbar ek line me fit ho — kam zaroori buttons "⋯" me chhup jaate hain.
    const topActions = U.$('#top-actions');
    const moreBtn = U.$('#top-more');
    if (moreBtn && topActions) {
      // 🖥 Desktop: rarely used tools (language, theme packs, dark mode, accessibility) move into a
      // labelled ⋯ popover so the search box and the everyday buttons get the room. Nodes are moved,
      // not cloned, so every handler bound by id keeps working.
      if (!document.documentElement.classList.contains('mobile-ui')) {
        const pop = document.createElement('div');
        pop.className = 'top-more-pop'; pop.id = 'top-more-pop'; pop.hidden = true;
        ['#lang-toggle', '#theme-pack-btn', '#density-toggle', '#theme-toggle', '#a11y-btn'].forEach((sel) => {
          const el = U.$(sel); if (!el) return;
          pop.appendChild(el.closest('.theme-wrap') || el);
        });
        moreBtn.after(pop);
        // 🧹 v229 — topbar me sirf roz ke buttons (↻ · 🔔 · user); remaining saare (jo modules baad me jodte hain — 📅 🔊 ▦ 🎯 ☆ …) bhi ⋯ me
        const KEEP = (el) => el === moreBtn || el === pop || el.id === 'top-refresh' || (el.classList && (el.classList.contains('calm-chip') || el.classList.contains('notification-wrap') || el.classList.contains('user-wrap') || el.classList.contains('master-search') || el.classList.contains('global-search')));
        const tidy = () => {
          [...topActions.children].forEach((el) => {
            if (KEEP(el) || el.tagName === 'SCRIPT') return;
            const btn = el.matches('button, a') ? el : el.querySelector('button, a');
            if (btn && !btn.dataset.label) btn.dataset.label = String(btn.getAttribute('title') || btn.getAttribute('aria-label') || '').split(/[(·—]/)[0].trim();
            pop.appendChild(el);
          });
        };
        tidy();
        new MutationObserver(() => tidy()).observe(topActions, { childList: true });
        const sync = () => { pop.hidden = !topActions.classList.contains('more-open'); };
        new MutationObserver(sync).observe(topActions, { attributes: true, attributeFilter: ['class'] });
        pop.addEventListener('click', (e) => { if (e.target.closest('button:not(#theme-pack-btn)')) topActions.classList.remove('more-open'), moreBtn.setAttribute('aria-expanded', 'false'), (moreBtn.textContent = '⋯'); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && topActions.classList.contains('more-open')) { topActions.classList.remove('more-open'); moreBtn.textContent = '⋯'; } });
      }
      moreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const open = topActions.classList.toggle('more-open');
        moreBtn.textContent = open ? '✕' : '⋯';
        moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
      document.addEventListener('click', (e) => {
        if (!topActions.classList.contains('more-open')) return;
        if (topActions.contains(e.target)) return;
        topActions.classList.remove('more-open');
        moreBtn.textContent = '⋯';
        moreBtn.setAttribute('aria-expanded', 'false');
      });
    }
    // Mobile bottom-nav actions reuse existing topbar/sidebar controls — no duplicate pages.
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mobile-action]');
      if (!btn) return;
      const action = btn.dataset.mobileAction;
      if (action === 'search') { U.$('#global-search-btn')?.click(); return; }
      if (action === 'notifications') { openNotifications('center'); return; }
      if (action === 'more') { U.$('#menu-btn')?.click(); return; }
    });
    // Saved Views are a built-in personal workspace tool. Do not leave the star button
    // pointing at an optional module that is not part of this app bundle.
    const SAVED_VIEWS_KEY = 'ff_saved_views_v1';
    const readSavedViews = () => {
      try {
        const value = JSON.parse(localStorage.getItem(SAVED_VIEWS_KEY) || '[]');
        return Array.isArray(value) ? value.filter((v) => v && typeof v.name === 'string' && typeof v.hash === 'string').slice(0, 20) : [];
      } catch { return []; }
    };
    function openSavedViews() {
      const prior = U.$('#ff-saved-views');
      if (prior) prior.remove();
      const overlay = document.createElement('div');
      overlay.id = 'ff-saved-views';
      overlay.className = 'ff-saved-views-backdrop';
      overlay.innerHTML = `<section class="ff-saved-views-card" role="dialog" aria-modal="true" aria-labelledby="ff-saved-views-title">
        <header class="ff-saved-views-head"><div><small>PERSONAL WORKSPACE</small><h2 id="ff-saved-views-title">Saved Views</h2><p>Save the current page, report and filters and open them later in one tap.</p></div>
        <button type="button" class="icon-btn" data-sv-close aria-label="Close saved views">✕</button></header>
        <form class="ff-saved-view-form" id="ff-saved-view-form">
          <label for="ff-saved-view-name">View name</label>
          <div class="ff-saved-view-save-row"><input id="ff-saved-view-name" name="name" maxlength="60" required placeholder="e.g. My TL · Current Month"><button class="btn primary" type="submit">☆ Save current</button></div>
        </form>
        <div class="ff-saved-view-list" id="ff-saved-view-list"></div>
        <footer class="ff-saved-views-foot"><span>Saved on this device/browser.</span><button type="button" class="btn" data-sv-close>Done</button></footer>
      </section>`;
      document.body.appendChild(overlay);
      const list = U.$('#ff-saved-view-list');
      const renderList = () => {
        const views = readSavedViews();
        list.innerHTML = views.length ? views.map((v, i) => {
          const route = String(v.hash || '').replace(/^#\/?/, '').replace(/\?.*$/, '').replace(/\//g, ' · ');
          return `<article class="ff-saved-view-row"><button type="button" class="ff-saved-view-open" data-sv-open="${i}"><b>${U.esc(v.name)}</b><small>${U.esc(route || 'Home')}</small><span>Open view →</span></button><button type="button" class="icon-btn ff-saved-view-delete" data-sv-delete="${i}" aria-label="Delete ${U.esc(v.name)}" title="Delete saved view">🗑</button></article>`;
        }).join('') : '<p class="ff-saved-view-empty">No saved views yet. Give the current report a name above and save it.</p>';
      };
      renderList();
      const form = U.$('#ff-saved-view-form');
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const input = U.$('#ff-saved-view-name');
        const name = String(input && input.value || '').trim().slice(0, 60);
        if (!name) { input && input.focus(); return; }
        const views = readSavedViews();
        const hash = String(window.location.hash || '#/home');
        const normalizedName = name.toLocaleLowerCase();
        const existing = views.findIndex((v) => v.name.toLocaleLowerCase() === normalizedName);
        const entry = { name, hash, savedAt: new Date().toISOString() };
        if (existing >= 0) views[existing] = entry;
        else views.unshift(entry);
        try {
          localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(views.slice(0, 20)));
          U.toast(existing >= 0 ? 'Saved view updated ✓' : 'View saved ✓', 'ok');
          renderList();
          input.value = '';
        } catch { U.toast('The view was not saved — browser storage is not available', 'err'); }
      });
      overlay.addEventListener('click', (event) => {
        const close = event.target.closest('[data-sv-close]');
        if (close || event.target === overlay) { overlay.remove(); return; }
        const open = event.target.closest('[data-sv-open]');
        if (open) {
          const view = readSavedViews()[Number(open.dataset.svOpen)];
          if (!view || !/^#\//.test(view.hash)) { U.toast('The saved route is invalid; save the view again', 'warn'); return; }
          overlay.remove();
          if (window.location.hash === view.hash) renderCurrent();
          else window.location.hash = view.hash;
          return;
        }
        const del = event.target.closest('[data-sv-delete]');
        if (del) {
          const views = readSavedViews();
          const index = Number(del.dataset.svDelete);
          if (Number.isInteger(index) && index >= 0 && index < views.length) {
            views.splice(index, 1);
            try { localStorage.setItem(SAVED_VIEWS_KEY, JSON.stringify(views)); renderList(); }
            catch { U.toast('The saved view was not deleted', 'err'); }
          }
        }
      });
      const input = U.$('#ff-saved-view-name');
      if (input) input.focus();
    }
    const saveViewBtn = U.$('#save-view-btn');
    if (saveViewBtn) saveViewBtn.addEventListener('click', openSavedViews);
    const pwaBtn = U.$('#pwa-install');
    if (pwaBtn) pwaBtn.addEventListener('click', promptInstall);
    const ub = U.$('#user-btn');
    if (ub) ub.addEventListener('click', (e) => { e.stopPropagation(); toggleUserMenu(); });
    U.$('#drawer-close').addEventListener('click', closeDrawer);
    U.$('#drawer-backdrop').addEventListener('click', closeDrawer);
    // 🔔 Bell ka apna handler notifications.js me hai, jo ab first paint ke BAAD load hota hai.
    // Pehle 1-2 second me bell dabane par nothing hota tha — isliye ye fallback: module lao, phir kholo.
    // (Module load hone ke baad ye handler no-op reh jaata hai, kyunki FF.notifications set ho jaata hai.)
    const bellBtn = U.$('#notification-btn');
    if (bellBtn && !bellBtn.__ffFallbackWired) {
      bellBtn.__ffFallbackWired = true;
      bellBtn.addEventListener('click', (e) => {
        if (FF.notifications) return;
        e.preventDefault(); e.stopPropagation();
        openNotifications();
      });
    }
    // 🔎 Search can be clicked before palette.js/masterSearch.js have loaded.
    // The primary listener is added by palette.js; this fallback only takes over while
    // that module is absent, so the same physical click still opens search on a cold launch.
    const globalSearchBtn = U.$('#global-search-btn');
    if (globalSearchBtn && !globalSearchBtn.__ffFallbackWired) {
      globalSearchBtn.__ffFallbackWired = true;
      globalSearchBtn.addEventListener('click', (e) => {
        const focusMasterSearch = () => {
          if (!FF.masterSearch || typeof FF.masterSearch.mountTopbar !== 'function') return false;
          FF.masterSearch.mountTopbar();
          const input = U.$('#master-search-input');
          if (!input) return false;
          input.focus(); input.select();
          return true;
        };
        // When the inline universal search is ready, focus its suggestion input and stop the
        // palette's second click handler from opening a competing overlay on the same tap.
        if (focusMasterSearch()) {
          e.preventDefault();
          if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
          else e.stopPropagation();
          return;
        }
        // If the command palette is ready but Master Search isn't, let palette.js handle the click.
        if (FF.palette && typeof FF.palette.toggle === 'function') return;
        e.preventDefault();
        if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
        else e.stopPropagation();
        ensureShell(['masterSearch', 'palette']).then(() => {
          if (focusMasterSearch()) return;
          if (FF.palette && typeof FF.palette.toggle === 'function') FF.palette.toggle();
          else if (FF.masterSearch && typeof FF.masterSearch.openSearchPage === 'function') FF.masterSearch.openSearchPage('');
          else navigate('masterSearch');
        }).catch(() => U.toast('The search module did not load — reload and try again', 'warn'));
      });
    }
    document.addEventListener('keydown', (e) => {
      // ⌨️ Ctrl/⌘+K — palette first paint ke baad load hota hai, isliye pehli dabane par load karke kholo.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && String(e.key).toLowerCase() === 'k' && !FF.palette) {
        e.preventDefault();
        ensureShell(['palette', 'masterSearch']).then(() => { if (FF.palette) FF.palette.toggle(); });
        return;
      }
      if (e.key === 'Escape') { closeDrawer(); closeSidebar(); toggleUserMenu(false); }
      // ⌨️ v3.31 — [data-kpi] role=button tiles (Home ke top agents) keyboard se bhi khulein
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('[data-kpi][role="button"]')) { e.preventDefault(); e.target.click(); }
    });
    document.addEventListener('click', (e) => {
      // 🔗 Current page ka link dobara click → page re-render (hashchange nahi aata tha → dead click).
      const sameLink = e.target.closest && e.target.closest('a[href^="#"]');
      if (sameLink && (sameLink.getAttribute('href') || '') === location.hash) {
        e.preventDefault();
        toggleUserMenu(false);
        renderCurrent({ toTop: true });
        return;
      }
      if (e.target.closest('[data-global-filter-clear]')) {
        e.preventDefault(); clearGlobalFilters(); return;
      }
      if (!e.target.closest('#user-menu') && !e.target.closest('#user-btn')) toggleUserMenu(false);
      if (e.target.closest('#user-menu a')) toggleUserMenu(false);
      const drawerBack = e.target.closest('[data-drawer-back]');
      if (drawerBack) {
        const prev = drawerStack.pop();
        if (prev) restoreDrawerSnapshot(prev);
        return;
      }
      const drawerCsv = e.target.closest('[data-drawer-csv]');
      if (drawerCsv) { exportDrawerCsv(); return; }
      const drawerPdf = e.target.closest('[data-drawer-pdf]');
      if (drawerPdf) { exportDrawerPdf(drawerPdf); return; }
      // `.kpi` ya `[data-kpi]` — dono clickable hain (Home ke glance tiles bhi data-kpi use karte hain).
      // 🚨 v3.37: `data-kpi-self` wale cards ka click PAGE khud handle karta hai (jaise Unusual Activity ke
      // anomaly cards). Unhe yahan se kpiDetail.open() mat karo — warna do drawer khulte the aur aakhri
      // (card se unrelated, MTD-inferred) drawer jeet jaata tha: "card ka data drawer me nahi dikhta".
      const kpi = e.target.closest('.kpi, [data-kpi]');
      // 🩹 v3.78 — `<button class="btn" data-kpi="…">` (jaise "Tag-level stock" / "Tag-Level Rows") khud kpi hai: pehle
      // `closest('button:not(.kpi)')` use khud match karke click dabata tha → button dabane par nothing khulta tha.
      // Card ke ANDAR ke alag button/link (CSV, share, link…) par abhi bhi drawer nahi khulta.
      const innerCtl = kpi ? e.target.closest('a,button:not(.kpi)') : null;
      const kpiIsButton = !!innerCtl && innerCtl === kpi && innerCtl.tagName === 'BUTTON';
      if (kpi && kpi.dataset.adminOnly === '1' && !(FF.auth && FF.auth.isAdmin && FF.auth.isAdmin())) {
        e.preventDefault(); e.stopPropagation();
        if (U.toast) U.toast('Only the admin can see the detailed rows of this box.', 'err');
        return;
      }
      if (kpi && (!innerCtl || kpiIsButton) && !kpi.closest('[data-kpi-self]')) {
        if (FF.kpiDetail) { FF.kpiDetail.open(kpi); return; }
        // Drill drawer ka module first paint ke baad load hota hai — click par load karke kholo.
        if (FF.lazy && FF.lazy.shellNeed) {
          const card = kpi;
          FF.lazy.shellNeed(['kpiDetail', 'stockAge']).then(() => {
            if (FF.kpiDetail) FF.kpiDetail.open(card);
            else showKpiSummary(card.dataset.kpiTitle || U.$('.kpi-title', card)?.textContent || 'KPI summary', card.dataset.kpiValue || U.$('.kpi-value', card)?.innerText || '—', card.dataset.kpiFoot || U.$('.kpi-foot', card)?.innerText || '');
          });
          return;
        }
        const title = kpi.dataset.kpiTitle || U.$('.kpi-title', kpi)?.textContent || 'KPI summary';
        const value = kpi.dataset.kpiValue || U.$('.kpi-value', kpi)?.innerText || '—';
        const foot = kpi.dataset.kpiFoot || U.$('.kpi-foot', kpi)?.innerText || '';
        showKpiSummary(title, value, foot);
        return;
      }
      const sh = e.target.closest('[data-share]');
      if (sh) { e.preventDefault(); share(sh); return; }
      const act = e.target.closest('[data-action]');
      if (act) {
        const a = act.dataset.action;
        if (a === 'refresh') refresh();
        else if (a === 'force-refresh') forceRefresh();
        else if (a === 'export') exportCard(act);
        else if (a === 'clear-filters') updateParams({ tl: '', agent: '' });
        else if (a === 'focus-mode') updateFocusMode();
        else if (a === 'notifications') openNotifications();
        else if (a === 'close-drawer') closeDrawer();
        return;
      }
      const link = e.target.closest('[data-link]');
      if (link && !e.target.closest('a')) { location.hash = link.dataset.link; return; }
      const paramBtn = e.target.closest('button[data-param]');
      if (paramBtn) {
        const patch = { [paramBtn.dataset.param]: paramBtn.dataset.value };
        // GV Stock tabs/Clear must not leave an old TL/agent search in the URL; otherwise that
        // stale parameter wins on the next render and makes the selected tab look broken.
        if (current.page === 'gvStock' && paramBtn.dataset.param === 'view') Object.assign(patch, { tl: '', agent: '' });
        updateParams(patch);
      }
      const drawerLink = e.target.closest('#drawer a[href^="/"]');
      if (drawerLink) closeDrawer();
    });
    document.addEventListener('change', (e) => {
      const el = e.target.closest('select[data-param], input[data-param]');
      if (el) updateParams({ [el.dataset.param]: el.value, ...(el.dataset.param === 'tl' ? { agent: '' } : {}), ...(el.dataset.param === 'agent' ? { tl: '' } : {}) });
    });
    FF.store.on((ev, detail) => { if (ev === 'progress' || ev === 'start' || ev === 'done' || ev === 'retry' || ev === 'refresh') updateStatus(detail); });
    // ⚡ Install button pehle har 3 second me check hota tha (din bhar ka bekaar timer). Ab wo
    // beforeinstallprompt / appinstalled events + theme-language change par update hota hai, aur
    // safety ke liye 60s ka ek halka interval hai.
    setInterval(updateInstallBtn, 60000);
  }

  // 🧘 v3.125.328 — background data aane par page ko BEECH ME refresh nahi karte (user ka filter / search / scroll / typing ud jaata tha).
  //    User kuch kar raha ho (60s me click/type/scroll, input focus, modal khula) to sirf "🔄 Naya data aaya" chip dikhta hai;
  //    user idle hote hi ya chip dabane par refresh. Manual ↻ hamesha turant.
  let lastTouch = 0, softPending = false;   // 0 = boot par user ne nothing chhua → pehla render turant
  ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart', 'scroll'].forEach((ev) => document.addEventListener(ev, () => { lastTouch = Date.now(); }, { passive: true, capture: true }));
  function userBusy() {
    if (document.hidden) return false;
    if (Date.now() - lastTouch < 60e3) return true;
    const a = document.activeElement;
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return true;
    if (a && a.isContentEditable) return true;
    if (document.querySelector('.ab-ov, .tr-dup-backdrop, dialog[open], #drawer.open, .modal-backdrop, [role="dialog"][aria-modal="true"]')) return true;
    try { const sel = window.getSelection && window.getSelection(); if (sel && String(sel).length > 2) return true; } catch { /* ignore */ }
    return false;
  }
  function softChip(show) {
    let el = document.getElementById('bg-fresh');
    if (!show) { if (el) el.remove(); return; }
    return;   // v3.125.352 — "Naya data aaya" chip ab nahi dikhta; user idle hote hi page chup-chaap refresh ho jaata hai
    if (el) return;
    el = U.h('<button type="button" id="bg-fresh" class="btn primary" style="position:fixed;left:16px;bottom:16px;z-index:9000;border-radius:999px;box-shadow:0 6px 18px rgba(0,0,0,.3)">🔄 New data arrived — refresh</button>');
    el.addEventListener('click', () => { softPending = false; softChip(false); renderCurrent({ bgUpdated: true }); });
    document.body.appendChild(el);
  }
  function softRenderNow() {
    if (current.page === 'tagRequest' && document.getElementById('tr-ix')) { softPending = false; softChip(false); return undefined; }   // v3.125.1105 — the requests page keeps itself up to date; new sheet data never redraws it
    if (!userBusy()) { softPending = false; softChip(false); return renderCurrent({ bgUpdated: true }); }
    softPending = true; softChip(true);
    if (!softTimer) softTimer = setInterval(() => { if (!softPending) { clearInterval(softTimer); softTimer = null; return; } if (!userBusy()) softRenderNow(); }, 15000);
  }
  // Several sheets often land within a second of each other (store, GV, the saved feed, a healed retry); each
  // used to redraw the page on its own. Calls inside one short window now share a single redraw.
  let softQueued = null;
  function softRender() {
    if (!softQueued) softQueued = new Promise((resolve) => setTimeout(() => { softQueued = null; Promise.resolve(softRenderNow()).then(resolve, resolve); }, 600));
    return softQueued;
  }
  let softTimer = null;   // pending hone par hi chalta hai (module load par koi timer nahi)
  function onBackgroundDataUpdated() {
    if (['stock', 'stockReport', 'home', 'dataQuality', 'dualChannel', 'masterStock', 'fastagChampions', 'tagIssued', 'dashboard', 'trend', 'performance', 'gvStock', 'gvStockReport', 'gvDashboard', 'gvTrend', 'gvPerformance', 'compare', 'sheet'].includes(current.page)) softRender();
  }

  // ---- 📊🔄 Instant data sync + "data update" notification/voice ---------------------------------
  // Google Sheet me naya data: office bell (30s poll) ya 5-min light sync detect karta hai →
  // page numbers turant refresh + bell notification + (voice ON ho to) bol kar announce.
  const FEED_SIG_KEY = 'ff_feed_sig';
  let lastSyncAt = 0, syncingNow = null, syncLockUntil = 0;
  let lastHeavySyncAt = Date.now();          // app load = abhi poora data aaya
  const HEAVY_SYNC_MAX_AGE = 30 * 60e3;       // data na badle tab bhi har 30 min me ek poora sync
  function feedSig(feed) {
    if (!feed || feed.ok === false) return null;
    // /api/today deliberately returns 200 with ffError/gvError so the dashboard can still show
    // the healthy channel.  That partial response is NOT a zero-tag snapshot: treating the
    // missing side as zero made recovery from a temporary Google error look like a new issuance
    // and produced the exact false notification users were seeing.
    if (feed.ffError || feed.gvError || !feed.ff || !feed.gv) return null;
    const series = (s) => (s && typeof s === 'object')
      ? Object.entries(s).filter(([, n]) => Number.isFinite(Number(n))).sort().slice(-3).map(([d, n]) => `${d}:${Number(n)}`).join(',')
      : '';
    const f = feed.ff, g = feed.gv;
    const ffTotal = Number(f.total), gvTotal = Number(g.total);
    if (!Number.isFinite(ffTotal) || !Number.isFinite(gvTotal)) return null;
    // `classes` bhi saath rakho — notification ke drawer me class-wise breakdown dikhane ke liye
    // (sirf totals rakhne se "kitna update hua class wise" pata nahi chalta tha).
    const classesOf = (v) => (v && typeof v.classes === 'object' && v.classes) ? { ...v.classes } : {};
    return {
      ff: ffTotal, gv: gvTotal, s: `${series(f.series)}|${series(g.series)}`,
      date: feed.date || '', ffClasses: classesOf(f), gvClasses: classesOf(g)
    };
  }
  function loadFeedSig() {
    try { const v = JSON.parse(localStorage.getItem(FEED_SIG_KEY) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; }
  }
  function saveFeedSig(sig) {
    try { if (sig) localStorage.setItem(FEED_SIG_KEY, JSON.stringify({ ...sig, at: Date.now() })); } catch { /* private mode */ }
  }
  // A notification is a data event, not a fetch/status event.  Compare the two live channels
  // and their class maps; a date rollover with no tags is only a new baseline and must stay quiet.
  function feedChanged(before, after) {
    if (!before || !after) return false;
    const classChanged = (a, b) => {
      const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
      for (const key of keys) if (Number((a || {})[key] || 0) !== Number((b || {})[key] || 0)) return true;
      return false;
    };
    const currentChanged = before.ff !== after.ff || before.gv !== after.gv
      || classChanged(before.ffClasses, after.ffClasses) || classChanged(before.gvClasses, after.gvClasses);
    const historyChanged = before.s !== after.s;
    if (!currentChanged && !historyChanged) return false;
    // Midnight with no issuance: the server deliberately treats this as a baseline. Mirror that
    // rule here so the foreground poll cannot show a phantom "0 tags" update.
    if (before.date && after.date && before.date !== after.date
      && Number(after.ff) === 0 && Number(after.gv) === 0
      && !classChanged(before.ffClasses, after.ffClasses) && !classChanged(before.gvClasses, after.gvClasses)) return false;
    return true;
  }
  /** Pichhle snapshot se badlaav → notification + voice announcement (class-wise breakdown ke saath). */
  function announceDataUpdate(before, after) {
    const dFf = (after.ff || 0) - (before ? before.ff || 0 : 0);
    const dGv = (after.gv || 0) - (before ? before.gv || 0 : 0);
    const total = (after.ff || 0) + (after.gv || 0);
    const delta = dFf + dGv;
    // 📊 class-wise: "kitna update hua class wise" — drawer + bell expansion dono isi se bante hain.
    const mergeClasses = (...maps) => { const out = {}; maps.forEach((m) => Object.entries(m || {}).forEach(([k, v]) => { out[k] = (out[k] || 0) + (Number(v) || 0); })); return out; };
    const classDelta = (b, a) => { const out = {}; new Set([...Object.keys(b || {}), ...Object.keys(a || {})]).forEach((k) => { const d = Number((a || {})[k] || 0) - Number((b || {})[k] || 0); if (d) out[k] = d; }); return out; };
    const sigClasses = (sig) => mergeClasses(sig && sig.ffClasses, sig && sig.gvClasses);
    const snapOf = (sig) => (sig ? { date: sig.date || '', total: (sig.ff || 0) + (sig.gv || 0), classes: sigClasses(sig) } : null);
    const deltaClasses = mergeClasses(
      before && before.ff !== after.ff ? classDelta(before.ffClasses, after.ffClasses) : {},
      before && before.gv !== after.gv ? classDelta(before.gvClasses, after.gvClasses) : {}
    );
    const hi = U.voicePrefs().lang === 'hi';
    const signed = (n) => `${n >= 0 ? '+' : ''}${U.fmt(n)}`;
    const body = hi
      ? `Aaj ka total ${U.fmt(total)} tags done (${signed(delta)} · FF ${signed(dFf)}, GV ${signed(dGv)}) — Fresh data arrived from Google Sheet.`
      : `Today's total is now ${U.fmt(total)} tags (${signed(delta)} · FF ${signed(dFf)}, GV ${signed(dGv)}) — fresh data loaded from Google Sheet.`;
    const voiceText = hi
      ? `Data update! Aaj ke ${U.fmt(total)} tags ho gaye — ${signed(delta)} naye.`
      : `Data update! Today's total is now ${U.fmt(total)} tags — ${signed(delta)} new.`;
    if (FF.notifications && FF.notifications.localAlert) {
      FF.notifications.localAlert({
        type: 'report',
        title: `📊 Data update — ${U.fmt(total)} tags`,
        body,
        // 📊 class-wise snapshot: bell ke andar expand + drawer me "kitna update hua class wise,
        //    chassis / replace / wrong" — sab isi meta se banta hai (liveView.reportView).
        // This flag distinguishes a real sheet/tag delta from generic informational items in
        // the notification centre and is also carried into the push payload.
        dataChange: true,
        meta: {
          dataChange: true,
          link: '#/tagIssued', ff: after.ff, gv: after.gv,
          date: after.date || '',
          ffClasses: after.ffClasses || {}, gvClasses: after.gvClasses || {},
          delta: { total: delta, classes: deltaClasses },
          snapshot: snapOf(after),
          previous: snapOf(before)
        },
        voiceText
      });
    }
  }
  /** Aaj ka feed totals le kar pichhle snapshot se compare — change ho to announce + sig save. */
  async function checkFeedChange(announce) {
    let feed = null;
    // ⚡ nocache, not fresh: the server's live feed is ≤45 s old (refresh/fastSync just rebuilt it). A forced
    //   ?fresh=1 skipped every server cache and re-read EIR + GV Master on Google (17–37 s per call).
    try { feed = await FF.data.today({ nocache: true }); } catch { return null; }
    const after = feedSig(feed);
    if (!after) return null;
    const before = loadFeedSig();
    saveFeedSig(after);
    if (announce !== false && feedChanged(before, after)) {
      announceDataUpdate(before, after);
    }
    return after;
  }
  /**
   * ⚡ syncNow — halka refresh (daily + report + GV master + today feed) + change detect.
   * opts.auto  → throttled (2.5 min min gap) + page auto re-render;
   * opts.full  → poora preload (manual ↻ path se).
   */
  async function syncNow(opts) {
    const o = opts || {};
    if (!FF.auth.user) return null;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
    const conn = (typeof navigator !== 'undefined' && navigator.connection) || null;
    if (conn && (conn.saveData || /^(slow-)?2g$/.test(String(conn.effectiveType || '')))) return null;
    if (FF.preloader && FF.preloader.running) return null;
    if (refreshing) return null;
    const now = Date.now();
    if (o.auto && now < syncLockUntil) return null;
    if (o.auto) syncLockUntil = now + 150e3; // auto callers (office bell / interval) ke liye throttle
    if (syncingNow) return syncingNow;
    syncingNow = (async () => {
      const before = loadFeedSig();
      // 📉 v3.74 bandwidth: auto sync pehle sirf chhota /api/today (~2 KB) dekhta hai. Sheet me naya data
      // aaya hi nahi (aur pichhla poora sync 30 min se naya hai) to bhaari datasets (EIR daily, REPORT,
      // GV Master) dobara download nahi hote. Pehle har 5 min + har baar app par lautne par sab aata tha.
      if (o.auto && !o.full && !o.force) {
        let probe = null;
        try { probe = feedSig(await FF.data.today({ nocache: true })); } catch { probe = null; }
        if (probe && before && !feedChanged(before, probe) && Date.now() - lastHeavySyncAt < HEAVY_SYNC_MAX_AGE) {
          lastSyncAt = Date.now();
          saveFeedSig(probe);
          return probe;
        }
      }
      try {
        if (o.full && FF.preloader && FF.preloader.fastSync) await FF.preloader.fastSync(true);
        else if (FF.preloader && FF.preloader.lightSync) await FF.preloader.lightSync(false);   // auto sync: server cache is enough
        else await FF.store.refresh(['daily', 'report']).catch(() => {});
      } catch (err) { console.warn('syncNow', err && err.message); }
      lastSyncAt = Date.now();
      lastHeavySyncAt = lastSyncAt;
      let after = null;
      try { after = feedSig(await FF.data.today(o.full ? { fresh: true } : { nocache: true })); } catch { /* offline */ }
      if (after) {
        saveFeedSig(after);
        if (feedChanged(before, after)) {
          announceDataUpdate(before, after);
        }
      }
      if (FF.auth.user && !['settings', 'sheet'].includes(current.page) && after && feedChanged(before, after)) onBackgroundDataUpdated();   // data badla ho tabhi (pehle har sync par re-render)
      return after;
    })().finally(() => { syncingNow = null; });
    return syncingNow;
  }
  const onVisibleSync = () => {
    if (document.visibilityState !== 'visible' || !FF.auth.user) return;
    if (Date.now() - lastSyncAt > 90e3) syncNow({ auto: true }).catch(() => {});
  };

  let syncTimer = null;
  const appHeartbeat = { timer: null, instance: null };
  let swRegistrationPromise = null;
  /** 📲 Service worker ko notifications.start() se PEHLE register karo — warna push subscribe
      `navigator.serviceWorker.ready` par atak jaata tha aur mobile panel silent reh jaata tha. */
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return Promise.resolve(null);
    if (!swRegistrationPromise) {
      swRegistrationPromise = navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          console.log('SW registered · scope', reg.scope, '· push', !!(reg.pushManager));
          // SW ne khud skipWaiting() kiya hai; update milte hi clients.claim() ho jaata hai.
          // v3.125.874 — a new version that sits in "waiting" is told to take over (it never did on its own → old files stayed)
          const nudge = (w) => { try { if (w) w.postMessage({ type: 'ff-skip-waiting' }); } catch { /* old worker */ } };
          nudge(reg.waiting);
          reg.addEventListener('updatefound', () => {
            const nw = reg.installing;
            if (nw) nw.addEventListener('statechange', () => { if (nw.state === 'installed') nudge(nw); if (nw.state === 'activated' && FF.notifications && FF.notifications.retryPush) FF.notifications.retryPush(); });
          });
          return reg;
        })
        .catch((err) => {
          console.warn('SW registration failed', err && err.message);
          swRegistrationPromise = null; // agli baar retry ho sake
          return null;
        });
    }
    return swRegistrationPromise;
  }
  const EMBED_LIVE = new URLSearchParams(location.search).get('embed') === 'live' && window.top !== window;
  function storageBanner(storage) {
    const old = U.$('#storage-banner'); if (old) old.remove();
    if (!storage || (storage.durable !== false && !storage.warning && !storage.error)) return;
    const el = U.h(`<div class="storage-banner" id="storage-banner" role="alert"><span>⚠️ <b>Settings and user details are not being saved permanently</b> — ${U.esc(storage.error || 'Render restart / deploy par sab default ho jaayega.')} </span><a class="btn small primary" href="#/settings?tab=backup">☁️ Set up Google Sheet storage</a><button class="btn small ghost" aria-label="Hide" data-hide-banner>✕</button></div>`);
    el.querySelector('[data-hide-banner]').addEventListener('click', () => el.remove());
    const main = U.$('#main');
    if (main && main.parentNode) main.parentNode.insertBefore(el, main); else document.body.prepend(el);
  }
  /** 📲 Push health banner (admin) — VAPID keys durable na hon to phone panel silent ho jaata hai. */
  function pushBanner(push) {
    const old = U.$('#push-banner'); if (old) old.remove();
    if (!push || push.enabled === false || !push.warning) return;
    const el = U.h(`<div class="storage-banner" id="push-banner" role="alert"><span>📲 <b>Mobile push notifications may break</b> — ${U.esc(push.warning)} </span><a class="btn small primary" href="#/settings?tab=account">🩺 Push diagnostics</a><button class="btn small ghost" aria-label="Hide" data-hide-push-banner>✕</button></div>`);
    el.querySelector('[data-hide-push-banner]').addEventListener('click', () => el.remove());
    const main = U.$('#main');
    if (main && main.parentNode) main.parentNode.insertBefore(el, main); else document.body.prepend(el);
  }
  function liveShareChip() {
    const foot = U.$('.side-foot'); if (!foot) return;
    let chip = U.$('#live-share-chip');
    const u = FF.auth.user;
    const on = u && !FF.auth.isAdmin() && localStorage.getItem('ff_presence_pointer') !== '0'; // 👁 preview: target ke hisaab se
    if (!on) { if (chip) chip.remove(); return; }
    if (!chip) { chip = U.h('<a class="live-share-chip" id="live-share-chip" href="#/settings?tab=account" title="Admin aapka page, cursor aur clicks live dekh sakta hai. Settings → My account me band kar sakte ho.">👁 Admin live view on</a>'); foot.insertBefore(chip, foot.firstChild); }
  }
  /**
   * ⚡ v3.73 — "Opening your workspace" (3–4s) animation ke DAURAN hi saara data background me load
   * ho (client request). Ye helper home ke critical datasets turant start karta hai:
   * daily · stock · report · GV master · GV stockClass · aaj ke feeds (today/gvToday).
   * store/gv ke job-dedupe (`jobs` map) ki wajah se home.render ke need() call in-flight promises
   * ko hi await karte hain — koi duplicate Google query nahi jaati. preAuth=true → login check ke
   * parallel me (sirf return visitors par; gv datasets permission-gated hain, unhe preloadAll baad me sambhal leta hai).
   */
  function warmCriticalData(preAuth) {
    try {
      if (FF.store && FF.store.need) {
        for (const key of ['daily', 'stock', 'report']) {
          Promise.resolve(FF.store.need(key, { only: true })).catch(() => {});
        }
      }
      if (FF.data) {
        if (FF.data.gvToday) Promise.resolve(FF.data.gvToday()).catch(() => {});
        if (FF.data.today) Promise.resolve(FF.data.today()).catch(() => {});
      }
      if (!preAuth && FF.gv && FF.gv.enabled && FF.gv.enabled() && FF.gv.need) {
        for (const key of ['master', 'stockClass']) {
          Promise.resolve(FF.gv.need(key, { only: true })).catch(() => {});
        }
      }
    } catch { /* warm-up best-effort — normal render paths apne aap data load karte hain */ }
  }
  async function onLogin() {
    if (!EMBED_LIVE) setTimeout(() => { if (FF.lazy) FF.lazy.ensure('help').then(() => FF.helpCenter && FF.helpCenter.newsCheck()).catch(() => {}); }, 7000);   // 📰 v3.125.1099 — What's New card once after a new version
    if (EMBED_LIVE) {
      document.body.classList.add('embed-live');
      renderSidebar();
      FF.auth.applyTheme();
      const prep = FF.preloader ? FF.preloader.preloadAll(false) : Promise.resolve();
      await prep.catch(console.warn);
      await renderCurrent({ bootGate: true });
      document.body.classList.add('ready');
      await releaseWorkspaceBoot();
      return;
    }

    reshowBoot();
    renderSidebar();
    FF.auth.applyTheme();
    // Keep the entire shell hidden until critical data + the initial route are populated.
    document.body.classList.remove('ready');
    bootSetMessage('Loading your workspace…', 'Loading live dashboard data…');

    // ⚡ v3.73 — data loading SPLASH ke DAURAN hi shuru hoti hai (client request: "3-4 second ke
    // animation me background me data load, phir Home par sab kuch instant dikhe"). Pehle preload
    // renderCurrent ke BAAD start hota tha → splash ke seconds bekaar jaate the aur Home par
    // spinner-filled sections dikhte the. Ab critical datasets turant + preloadAll parallel me —
    // job-dedupe se home.render ko wahi in-flight promises milte hain (Google par extra load nahi).
    warmCriticalData(false);
    const preloadPromise = FF.preloader ? FF.preloader.preloadAll(false) : Promise.resolve();
    preloadPromise.then((state) => {
      bootSetMessage('Workspace ready ✓', state && state.errors && state.errors.length ? 'Using available cached data…' : 'Live data is loading in the background…');
    }).catch(() => {
      bootSetMessage('Workspace ready ✓', 'Using available cached data…');
    });

    // Home ka render (bootGate) apne SAARE sections ke real data ke saath paint hone ke baad hi
    // resolve hota hai (home.js) — splash hatate hi poora Home bhara hua dikhe, koi spinner nahi.
    // ⚡ v3.125.88 — search bar / bell / KPI drawer Home ke SAARE data ka intezaar na karein (pehle 40 s+ tak
    // topbar search hi nahi aata tha jab koi sheet slow ho). 2.5 s baad shell extras shuru (idempotent).
    const shellEarly = setTimeout(() => { try { startShellExtras(); } catch { /* later call retries */ } }, 2500);
    await renderCurrent({ bootGate: true });
    void shellEarly;   // early timer chalne do — startShellExtras idempotent hai

    // Release the short boot animation — upar wale data fetches isi animation ke neeche chal chuke hain.
    bootSetMessage('Workspace ready ✓', 'Your dashboard data is loaded.');
    await releaseWorkspaceBoot();

    // v3.125.88 — inme se kisi ka error remaining boot (search bar, bell, KPI drawer) ko rok deta tha.
    try { maybeOnboarding(); } catch (err) { console.warn('onboarding', err && err.message); }
    // Directly show the rendered Home/workspace after the boot animation. Do not add a second
    // welcome/waiting overlay here — it made users wait twice before seeing the dashboard.
    try { registerServiceWorker(); } catch (err) { console.warn('sw', err && err.message); } // push notifications ke liye SW pehle ready ho
    try { liveShareChip(); } catch (err) { console.warn('liveShareChip', err && err.message); }
    // 🐚 Bell · KPI drill drawer · search · assistant · office bell · live assist → first paint ke
    //    baad waves me (pehle ye sab login se pehle eager load hote the → pehla paint slow).
    startShellExtras();
    // ⚡ Baaki page modules background me (idle) load hote hain — device ke hisaab se: phone par sirf
    //    roz kaam aane wale 3 modules, desktop par poori list. (wowzone jaise modules lazy hain →
    //    warm ke baad shell extras dobara mount karne padte hain.)
    if (FF.lazy && FF.lazy.warm) Promise.resolve(FF.lazy.warm()).then(() => setTimeout(mountShellExtras, 400)).catch(() => {});
    // 🔍 Respect the search feature flag only. The click handler is wired once in bind():
    // it handles cold-start lazy loading too, avoiding two listeners opening two search UIs.
    const gsBtn = U.$('#global-search-btn');
    if (gsBtn) gsBtn.hidden = FF.config.feat && FF.config.feat('search') === false;
    // ☆ Saved Views now opens the built-in personal views manager wired in bind(); keep it visible
    // after login instead of hiding the button for the old removed Saved Views page.
    startVersionWatch(); // 🔄 update-available toast (features.updateToast)
    const u = FF.auth.user;
    if (FF.auth.isAdmin()) FF.auth.api('/api/health').then(h => { storageBanner(h.storage); pushBanner(h.push); setPendingSignups(h.pendingSignups); renderSidebar(); }).catch(() => {});
    // 🔐 v227 — default password: content ke upar laal toast ki jagah upar ek patli banner (Change now · ✕ is session ke liye)
    if (u && u.mustChangePassword) {
      let hidden = false; try { hidden = sessionStorage.getItem('ff_pw_banner_hide') === '1'; } catch { /* ignore */ }
      const old = U.$('#pw-banner'); if (old) old.remove();
      if (!hidden) {
        const el = U.h('<div class="storage-banner pw-banner" id="pw-banner" role="alert"><span>🔐 <b>Default password is still in use</b> — change it for safety.</span><a class="btn small primary" href="#/settings">Change now</a><button class="btn small" data-hide-pw-banner title="Hide for this session">✕</button></div>');
        el.querySelector('[data-hide-pw-banner]').addEventListener('click', () => { el.remove(); try { sessionStorage.setItem('ff_pw_banner_hide', '1'); } catch { /* ignore */ } });
        const main = U.$('#main');
        if (main && main.parentNode) main.parentNode.insertBefore(el, main); else document.body.prepend(el);
      }
    }
    // Location prompt + PWA
    setTimeout(requestLocationOnOpen, 2000);
    // Agent snapshots are rebuilt by the server at 02:00 IST, not by an admin tab.
    // Do not download the large Tag Request module merely to run the old background warm-up.
    updateInstallBtn();
    // ⚡ Auto background sync — ab har 5 min (pehle 15 min tha) + turant jab:
    //    • tab wapas visible ho (user lautaa),  • office bell ko naye tags dikhein (30s poll),
    //    • manual ↻. syncNow() feed totals compare karke naya data aane par notification + voice
    //      announcement bhi karta hai ("data update ki notification / voice se batao").
    clearInterval(syncTimer);
    syncTimer = setInterval(() => {
      if (!FF.auth.user || document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const conn = (typeof navigator !== 'undefined' && navigator.connection) || null;
      if (conn && (conn.saveData || /^(slow-)?2g$/.test(String(conn.effectiveType || '')))) return; // data-saver/2G par auto-sync band
      syncNow({ auto: true });
    }, 10 * 60 * 1000);   // 📉 v3.74: 5 → 10 min (aur data na badla ho to sirf 2 KB check)
    // 🔄 Tab wapas kholte hi (90s se old data ho to) instant light sync — "sheet ka data
    //    turant update nahi hota" wali complaint ka fix. Background me chalta hai, page re-render hota hai.
    document.removeEventListener('visibilitychange', onVisibleSync);
    document.addEventListener('visibilitychange', onVisibleSync);
  }

  async function init() {
    U.initTooltip();
    observeOdometer();
    applySavedTweaks();          // ⚡ saved speed prefs + diagnostic repairs — sabse pehle
    bind();
    // 🌐 Public employee link (/tag-request) — yahan login ka koi chakkar nahi: seedha form khulta
    //    hai, sirf employee name mandatory. Baaki poora app pehle jaisa login-protected rehta hai.
    if (FF.publicForm && FF.publicForm.active()) { await FF.publicForm.boot(); return; }
    // ⚡ v3.73 — return visitor (is device par pehle login ho chuka): /api/auth/me ke PARALLEL me hi
    //    data warm-up shuru — "Opening your workspace" animation ke 3-4 second me data bhi load hota
    //    rehta hai. Naye visitor / abhi-logout kiye visitor par koi extra request nahi; session expire
    //    ho to request silent fail (401, onExpired tab tak no-op) aur onLogin ke baad preloadAll sab sambhal leta hai.
    try {
      const justLoggedOut = sessionStorage.getItem('ff_skip_workspace_boot_once') === '1';
      const returning = !!(localStorage.getItem('ff_user') || localStorage.getItem('ff_feed_sig'));
      if (returning && !justLoggedOut) warmCriticalData(true);
    } catch { /* storage blocked — normal flow */ }
    const ok = await FF.auth.init();
    if (ok) onLogin();
  }

  // ---- ⌨️ command palette (Ctrl/⌘+K) helpers — FF.palette inhe call karta hai ----
  function exportCurrentCsv(kind) {
    const table = U.$('#main table');
    if (!table) { U.toast('There is no table on this page', 'warn'); return; }
    if (!FF.auth.can('export')) { U.toast('No download permission', 'err'); return; }
    const rows = U.tableToRows(table);
    const head0 = rows[0] || [];
    const body = rows.slice(1);
    if (kind === 'xlsx' && FF.xlsx) {
      FF.xlsx.download(`${U.slug((current.page || 'view'))}-${U.stamp()}.xlsx`, [{ name: 'View', header: head0, rows: body }]);
      U.toast('Excel is downloading ✓', 'ok');
      return;
    }
    U.downloadCsv(`${U.slug(current.page || 'view')}-${U.stamp()}.csv`, head0, body);
    U.toast('CSV is downloading ✓', 'ok');
  }
  function toggleLangQuick() {
    const order = ['en', 'hi'];
    const next = order[(order.indexOf(lang()) + 1) % order.length];
    setLang(next);
  }

  FF.app = { allowed, softRender, openNotifications, openDataFreshness, storageBanner, pushBanner, liveShareChip, applySavedTweaks, navigate, updateParams, clearGlobalFilters, refresh, syncNow, checkFeedChange, announceDataUpdate, parseHash, resolvePage, pageKnown, firstAllowedPage, firstAllowedRoute, openDrawer, closeDrawer, currentDrawerSnapshot, restoreDrawerSnapshot, exportDrawerCsv, exportDrawerPdf, renderSidebar, renderCurrent, renderTopUser, updateStatus, onLogin, onBackgroundDataUpdated, promptInstall, enhanceCharts, enhanceTables, themeMode, toggleThemeMode, lang, setLang, toggleLangMenu, renderGlobalFilters, renderMobileNav, focusMode: updateFocusMode, openAccessibility: renderA11yPanel, tableDensity, setTableDensity, PAGES, refreshPendingBadge, setPendingSignups, shareWhatsApp, checkVersion, exportCSV: () => exportCurrentCsv('csv'), exportXLSX: () => exportCurrentCsv('xlsx'), toggleTheme: toggleThemeMode, toggleLang: toggleLangQuick, get pendingSignups() { return pendingSignups; }, get current() { return current; }, currentFilters: () => (FF.filters ? FF.filters.current() : currentFilterValues()) };
  // 📶 PWA reliability: reflect connectivity immediately and refresh read-only dashboard data
  // after reconnect. Never auto-resubmit a Tag Request or any other mutation.
  if (!window.__ffConnectivityHandlers) {
    window.__ffConnectivityHandlers = true;
    const paintConnectivity = (online) => {
      const el = U.$('#offline-state');
      if (el) {
        el.hidden = !!online;
        el.textContent = online ? '' : '📴 Offline · cached snapshot only';
        el.className = `offline-state${online ? '' : ' is-offline'}`;
        el.title = online ? '' : 'Data will refresh when the connection returns. The request will not repeat automatically.';
      }
      try { updateStatus(); } catch {}
    };
    window.addEventListener('offline', () => {
      paintConnectivity(false);
      if (FF.util && FF.util.toast) FF.util.toast('Internet disconnected — cached data is available. The request will not be submitted automatically.', 'warn');
    });
    window.addEventListener('online', () => {
      paintConnectivity(true);
      if (FF.util && FF.util.toast) FF.util.toast('Internet is back. Refreshing dashboard data…', 'ok');
      if (FF.auth && FF.auth.user && document.visibilityState === 'visible') {
        Promise.resolve().then(() => syncNow({ auto: true })).catch(() => {}).finally(() => {
          try { updateStatus(); } catch {}
        });
      }
    });
    paintConnectivity(typeof navigator === 'undefined' || navigator.onLine !== false);
  }

  document.addEventListener('DOMContentLoaded', init);
})(window.FF);
/* 🩺 v3.125.488 — Live errors + page speed → server (admin: Settings → Diagnostics → "Live errors & speed").
   Halka: har error ek baar (dedupe), max 25 / session; timings batch me har 30s ya tab chhupne par (sendBeacon). */
(function (FF) {
  'use strict';
  if (!FF || FF.telemetry) return;
  const q = { errors: [], pages: [] }, seen = new Set();
  let sent = 0, timer = 0;
  const page = () => String(location.hash || '').replace(/^#\/?/, '').split('?')[0] || 'home';
  function push(kind, item) { (kind === 'e' ? q.errors : q.pages).push(item); if (!timer) timer = setTimeout(flush, 30000); }
  function err(msg, src, line, col, stack) {
    const m = String(msg || '').slice(0, 300);
    if (!m || /ResizeObserver loop|Script error\.?$|AbortError|The user aborted|Load failed|NetworkError/i.test(m)) return;
    const key = `${m}|${src}|${line}`;
    if (seen.has(key) || sent + q.errors.length >= 25) return;
    seen.add(key);
    push('e', { msg: m, src: String(src || '').replace(location.origin, '').split('?')[0].slice(0, 120), line: line || 0, col: col || 0, stack: String(stack || '').slice(0, 600), page: page(), at: Date.now() });
  }
  window.addEventListener('error', (e) => { if (e && e.message) err(e.message, e.filename, e.lineno, e.colno, e.error && e.error.stack); });
  window.addEventListener('unhandledrejection', (e) => { const r = e && e.reason; err(r && r.message ? r.message : String(r), '', 0, 0, r && r.stack); });
  function flush(beacon) {
    clearTimeout(timer); timer = 0;
    if (!q.errors.length && !q.pages.length) return;
    const body = JSON.stringify({ phone: matchMedia('(max-width: 820px), (pointer: coarse)').matches, errors: q.errors.splice(0), pages: q.pages.splice(0), fast: document.documentElement.classList.contains('ff-fast'), app: !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches) });
    sent += 1;
    try {
      if (beacon && navigator.sendBeacon) { navigator.sendBeacon('/api/client-telemetry', new Blob([body], { type: 'application/json' })); return; }
      fetch('/api/client-telemetry', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FF-Dashboard' }, body }).catch(() => {});
    } catch { /* optional */ }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(true); });
  // v3.125.502 — dheemi clicks (≥250 ms) bhi record: kis element par click ke baad screen ko update hone me kitna time laga (Diagnostics me "click:…" naam se)
  try {
    if (window.PerformanceObserver && PerformanceObserver.supportedEntryTypes && PerformanceObserver.supportedEntryTypes.includes('event')) {
      const slowSeen = new Map();
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          if (!/^(click|pointerup|keydown)$/.test(e.name) || e.duration < 250) continue;
          const t = e.target; if (!t || !t.closest) continue;
          const el = t.closest('a,button,[data-action],[data-page],[role=button],li,tr') || t;
          const desc = `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${(el.getAttribute && (el.getAttribute('href') || el.getAttribute('data-page') || el.getAttribute('data-action'))) ? `:${String(el.getAttribute('href') || el.getAttribute('data-page') || el.getAttribute('data-action')).slice(0, 30)}` : ''}`;
          const k = `${page()}|${desc}`; const n = (slowSeen.get(k) || 0) + 1; slowSeen.set(k, n); if (n > 5) continue;
          push('p', { p: `click:${page()}>${desc}`.slice(0, 40), ms: Math.round(e.duration) });
        }
      }).observe({ type: 'event', durationThreshold: 250, buffered: true });
    }
  } catch { /* optional */ }
  // ⏱ v3.125.1057 — what a slow page waited for: the data (api), a file from the internet (file) or the device itself (self); hidden tabs and background redraws are not measured
  const res = []; let first = true; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { res.push([e.startTime, e.startTime + e.duration, /\/api\//.test(e.name) ? 'api' : 'file']); if (res.length > 300) res.splice(0, 100); } }).observe({ type: 'resource', buffered: true }); } catch { /* optional */ }
  const span = (a, b, k) => { let end = a, sum = 0; for (const [x, y] of res.filter((r) => r[2] === k && r[1] > a && r[0] < b).sort((p, q2) => p[0] - q2[0])) { const s = Math.max(x, end), t = Math.min(y, b); if (t > s) { sum += t - s; end = t; } } return sum; };
  const why = (a, b) => { const api = span(a, b, 'api'), file = span(a, b, 'file'); return Math.max(api, file) < (b - a) * 0.4 ? 'self' : api >= file ? 'api' : 'file'; };
  // a page is ready when nothing on it says "loading" any more (looked at five times a second, at most a minute, only while it is open)
  const settled = (t0, done) => { const here = location.hash, look = () => { if (document.hidden || location.hash !== here) return done(0); const m = document.getElementById('main'), w = m && [...m.querySelectorAll('.ux-sk, .skel, .page-loader, .spinner, .page-snap')].some((x) => x.offsetParent && x.getBoundingClientRect().top < innerHeight); if (!w) return done(performance.now()); if (performance.now() - t0 > 60e3) return done(t0 + 60e3); setTimeout(look, 200); return undefined; }; look(); };
  FF.telemetry = { page: (p, ms, t0, skip) => { if (!(p && ms >= 0 && ms < 600000)) return; p = String(p).slice(0, 40); const boot = first; first = false; push('p', { p, ms: Math.round(ms) }); if (skip || t0 == null || (boot && t0 > 120000)) return; const a = boot ? 0 : t0; settled(a, (end) => { if (end) push('p', { p: boot ? '(open)' : p, ms: Math.round(end - a), m: 1, w: why(a, end) }); }); }, flush };
  // boot: pehla paint + pehli page tak ka time
  try { window.addEventListener('load', () => setTimeout(() => { const n = performance.getEntriesByType('navigation')[0]; const fcp = (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime; if (n) push('p', { p: '__boot', ms: Math.round(fcp || n.domContentLoadedEventEnd) }); }, 3000)); } catch { /* optional */ }
})(window.FF);
