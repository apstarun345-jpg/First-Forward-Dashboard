// Versioned app shell + offline data cache.
// Auth login/logout/password endpoints are NEVER cached. Stable feed snapshots (/api/today),
// /api/auth/me and /api/settings are network-first with a cached fallback; raw /api/gviz stays live-only.
const CACHE_NAME = 'apnapayment-v313503';
// v3.125.876 — every background job gets a time limit: one hung job (a fetch the server never answers, a push
// subscribe that never returns) kept this worker "busy" for ever, so a NEW version waited and pages kept old files.
const keep = (e, p, ms = 20000) => { try { e.waitUntil(Promise.race([Promise.resolve(p).catch(() => {}), new Promise((r) => setTimeout(r, ms))])); } catch { /* event already done */ } };
const DATA_CACHE = 'ff-data-v5';
const STASH_CACHE = 'ff-push-stash-v1'; // pushsubscriptionchange ke waqt bani subscription yahan rakho
// A same-origin browser tab and an installed PWA are both WindowClients. Remember the display
// mode reported by the page so a notification tap prefers the actual app window instead of
// randomly focusing a normal Chrome tab.
const CLIENT_MODES = new Map();
// 🔊 v3.36 — app band hone par aaye alerts ki VOICE queue (page khulte hi bol kar sunata hai).
const VOICE_CACHE = 'ff-voice-v1';
const VOICE_KEY = '/__ff_voice__/pending';
const VOICE_MAX = 8;                    // itni lines se zyada catch-up nahi (spam nahi)
const VOICE_TTL = 12 * 3600e3;          // 12 ghante tak wapas kholte hi suna denge
// ⚡ v3.60 — precache list AB index.html se khud nikalti hai (hard-coded ?v= nahi).
//    Pehle yahan 44 files ke version haath se likhe the; index.html/lazy.js ke versions se match
//    na hone par (jaise performance module ka pin 105 tha jabki app 109 maangta tha) install par ~2.5 MB
//    extra download hota tha aur wo cache kabhi use hi nahi hota tha — phone par pehla load aur
//    navigation dono slow. Ab:
//      • install par sirf REAL shell (index.html + usme likhe eager assets + icons) precache hota hai
//      • lazy page modules pehli use par runtime-cache hote hain (cache-first, kyunki ?v= immutable hai)
//    Server har asset par content fingerprint stamp karta hai, isliye list kabhi stale nahi hoti.
const SHELL_EXTRA = ['./favicon.svg', './icon-192.png', './icon-512.png', './logos/apna-payment-boot.webp', './logos/apna-payment-boot.png'];
// Poora URL (?v= fingerprint ke saath) — wahi string page maangta hai, isliye cache hit pakka hai.
const ASSET_URL_RE = /(?:src|href)="(?!(?:https?:)?\/\/|data:|#|\/api\/)([^"]+\.(?:js|css|png|svg|webmanifest)(?:\?v=[\w.-]+)?)"/g;
let shellHtml = '';   // v3.125.864 — the exact index.html the precache list was made from (cached as the shell)
async function shellAssets() {
  const urls = new Set(['./', './index.html']);
  try {
    const res = await fetch('./index.html', { cache: 'no-store' });
    const html = res.ok ? await res.text() : '';
    shellHtml = html;
    for (const m of html.matchAll(ASSET_URL_RE)) urls.add(`./${String(m[1]).replace(/^\//, '')}`);
  } catch { /* index.html na mile to icons/shell fallback hi kaafi hai */ }
  for (const extra of SHELL_EXTRA) urls.add(extra);
  return [...urls];
}
// Network-first snapshots survive a temporary connection loss; auth/actions remain live-only.
const OFFLINE_API = (path) => path === '/api/today' || path === '/api/auth/me' || path === '/api/settings' || path === '/api/stock-history';

// ---- 🔊 Short notification beep (generated with Web Audio on push, no external asset needed) ----
// Base64-encoded silent fallback + a simple beep tone via AudioContext doesn't work from SW global scope
// reliably, so we use a tiny embedded WAV (200ms beep @ 880Hz) generated at build-time.
// Using the showNotification vibration pattern + badge is the most mobile-reliable approach.

self.addEventListener('install', e => {
  // Ek asset 404/timeout ho to poora install fail hota tha (aur SW activate hi nahi hota tha →
  // offline + push dead). Ab har asset alag try hota hai: jo mil gaya wo cache, baaki skip.
  self.skipWaiting();   // v3.125.874 — ask for activation at once (not only at the end of install)
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const urls = await shellAssets();
    // ⚡ v3.125.864 — files whose ?v= fingerprint did not change are copied from the previous cache (no network). Before,
    //    every release re-downloaded ~50 files from a server that was still warming up → the first refresh after a
    //    deploy took 6–20 s.
    const put = async (u) => {
      try {
        if ((u === './' || u === './index.html') && shellHtml) { await cache.put(u, new Response(shellHtml, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })); return; }
        if (/[?&](v|b)=/.test(u)) { const old = await caches.match(u); if (old) { await cache.put(u, old); return; } }
        const add = typeof cache.add === 'function' ? cache.add(u) : cache.addAll([u]);
        await Promise.race([add, new Promise((r) => setTimeout(r, 15000))]);   // v3.125.876 — a slow file never blocks the install
      }
      catch { /* ek asset fail ho to poora install fail na ho */ }
    };
    await Promise.allSettled(urls.map(put));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  // ⚡ v3.125.864 — before an old cache is deleted, its fingerprinted files (lazy page modules too) move into the new cache.
  e.waitUntil((async () => {
    const keys = (await caches.keys()).filter(k => (k.startsWith('ff-dashboard-') || k.startsWith('apnapayment-')) && k !== CACHE_NAME);
    try {
      const cur = await caches.open(CACHE_NAME);
      for (const k of keys) {
        const old = await caches.open(k);
        for (const req of await old.keys()) {
          const shellReq = /\/(index\.html)?$/.test(new URL(req.url).pathname);
          if ((!/[?&](v|b)=/.test(req.url) && !shellReq) || await cur.match(req)) continue;
          const r = await old.match(req); if (r) await cur.put(req, r);
        }
      }
    } catch { /* copy optional */ }
    await Promise.all(keys.map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// ---- 🔊 Voice queue helpers ---------------------------------------------------------------------
// Web Speech API service worker me nahi chalti aur OS notification me sirf system sound hota hai —
// isliye har push ka "bolne layak" text yahan (Cache Storage me) queue hota hai:
//   1. app khuli (ya background tab) hai → turant page ko postMessage; page apne unlock/prefs
//      ke hisaab se bolta hai ya queue karta hai,
//   2. app poora band hai → text + sound + vibration OS panel me turant jaata hai, aur ye line
//      queue me rehti hai; app dobara khulte hi page use bol kar sunata hai (voice catch-up).
async function voiceQueue() {
  try {
    const cache = await caches.open(VOICE_CACHE);
    const hit = await cache.match(VOICE_KEY);
    if (!hit) return [];
    const list = await hit.json();
    if (!Array.isArray(list)) return [];
    const now = Date.now();
    return list.filter(x => x && x.text && now - Number(x.at || 0) < VOICE_TTL);
  } catch { return []; }
}
async function voiceSave(list) {
  try {
    const cache = await caches.open(VOICE_CACHE);
    await cache.put(VOICE_KEY, new Response(JSON.stringify(list.slice(-VOICE_MAX))));
  } catch { /* cache full / private mode — voice optional hai */ }
}
async function voiceAdd(item) {
  const list = await voiceQueue();
  if (list.some(x => x.id === item.id)) return list;
  list.push(item);
  await voiceSave(list);
  return list;
}
async function voiceDrop(id) {
  const list = await voiceQueue();
  await voiceSave(list.filter(x => x.id !== id));
}
/** Khuli hui app windows ko message bhejo (page prefs/unlock ke hisaab se bolta ya queue karta hai). */
async function tellClients(message) {
  try {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    let n = 0;
    for (const client of list) { try { client.postMessage(message); n++; } catch { /* controlled nahi hai */ } }
    return n;
  } catch { return 0; }
}
/** App icon par unread badge (Chromium; support na ho to chup-chaap skip). */
async function setBadge(count) {
  try {
    const nav = self.navigator || {};
    if (Number(count) > 0 && nav.setAppBadge) await nav.setAppBadge(Number(count));
    else if (nav.clearAppBadge) await nav.clearAppBadge();
  } catch { /* badge optional */ }
}

// ---- 📱 Mobile + desktop web push: server se instant notification (app band ho tab bhi) ----
self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch { data = { title: 'Dashboard update', body: '' }; }
  const title = data.title || 'First Forward Dashboard';
  const sound = data.sound !== false;
  const tone = ['classic', 'soft', 'double', 'chime', 'alert'].includes(data.tone) ? data.tone : 'classic';
  // Web Push cannot select a platform's native notification sound; the selected tone drives
  // in-app Web Audio, while these distinct vibration patterns carry into supported Android PWAs.
  const vibration = { classic: [200, 100, 200], soft: [70], double: [70, 80, 70], chime: [50, 60, 50, 60, 100], alert: [250, 70, 250] }[tone];
  const link = data.link || '';
  const voiceText = String(data.voice || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  const wantVoice = data.speak !== false && data.silent !== true && !!voiceText;
  const id = String(data.id || `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`);
  const actions = Array.isArray(data.actions)
    ? data.actions.filter(a => a && a.action && a.title).slice(0, 2).map(a => ({ action: String(a.action).slice(0, 24), title: String(a.title).slice(0, 24) }))
    : [];
  const options = {
    body: data.body || 'Naya update aaya hai — app khol ke dekho.',
    icon: data.robot ? 'robot.png' : 'icon-192.png', // 🤖 robot ki khabar → robot ka icon
    badge: 'icon-192.png',
    tag: data.tag || `ff-${String(data.type || 'info').replace(/[^a-z0-9_-]/gi, '-').slice(0, 24)}-${id}`,
    renotify: true,
    requireInteraction: !!data.persist,
    vibrate: sound ? vibration : undefined,
    timestamp: Number(data.at) || Date.now(),
    lang: data.lang || 'hi-IN',
    ...(actions.length ? { actions } : {}),
    data: { link, today: data.today || '', sound, tone, voice: wantVoice ? voiceText : '', id, type: data.type || 'info', dataChange: data.dataChange === true, user: data.user || '', at: Date.now() }
  };
  const job = wantVoice ? { id, at: Date.now(), text: voiceText, title, type: data.tag || 'ff', tone, link, user: data.user || '' } : null;
  // Chrome ka rule: har push event par ek notification dikhani hi padti hai, warna
  // "notification not shown" error aata hai aur future push band ho sakte hain.
  keep(e, (async () => {
    // Notification PEHLE (Chrome ki requirement + user ko turant dikhe), uske baad voice/badge.
    // 🤖 v3.125.352 — robot ki khabar: dashboard isi device par khula + focused ho to robot ka board hi dikha raha hai,
    //    OS notification dobara mat dikhao (double message). Chrome is case me bhi allow karta hai (visible window).
    let seen = false;
    if (data.robot) {
      try { const wl = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); seen = wl.some((c) => c.visibilityState === 'visible' && c.focused); } catch { seen = false; }
    }
    if (!seen) {
      try { await self.registration.showNotification(title, options); }
      catch (err) { console.warn('showNotification:', err && err.message); }
    }
    if (job) { await voiceAdd(job); await tellClients({ type: 'ff-speak-push', item: job }); }
    // 🤖 v3.125.181 — bina awaaz wali push par bhi khule page ko turant batao (robot 30s poll ka intezaar na kare);
    //    awaaz wali push me upar ka 'ff-speak-push' hi signal hai (ek hi message — page do baar na jaage).
    else { try { await tellClients({ type: 'ff-push', id, pushType: String(data.type || ''), at: Date.now() }); } catch { /* ignore */ } }
    if (data.badge !== undefined) await setBadge(data.badge);
  })(), 25000);
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const info = e.notification.data || {};
  const raw = (e.action === 'today' && info.today) || info.link || '';
  // "Theek hai" action = user ne alert dekh liya → voice catch-up queue se hata do.
  if (e.action === 'dismiss') {
    if (info.id) keep(e, voiceDrop(String(info.id)));
    return;
  }
  // Link '#/targets' jaisa hash hota hai — SW ki script URL ('/sw.js') se resolve karne par
  // '/sw.js#/targets' ban jaata tha. Isliye registration.scope (app root) se banao.
  let target = self.registration.scope || './';
  try { target = new URL(raw || './', self.registration.scope || self.location.origin + '/').href; } catch { /* keep scope */ }
  keep(e, (async () => {
    // Tap = user gesture → awaaz ab pakka chalegi (autoplay policy block nahi karti).
    if (info.voice) await tellClients({ type: 'ff-speak-push', item: { id: info.id, text: info.voice, at: Date.now(), type: info.type || 'ff', tone: info.tone, link: raw, user: info.user || '' } });
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // Prefer a client that explicitly reported standalone display mode.  If the app was not
    // installed (or the worker restarted before receiving the hint), fall back to the most
    // recently visible same-origin window and finally open the scoped app URL.
    const standaloneClient = list.find((client) => CLIENT_MODES.get(client.id)?.standalone === true);
    const visibleClient = list.find((client) => CLIENT_MODES.get(client.id)?.visible === true);
    const client = standaloneClient || visibleClient || list[0];
    if (client && 'focus' in client) {
      if (client.navigate) client.navigate(target).catch(() => {});
      return client.focus();
    }
    return self.clients.openWindow(target);
  })(), 25000);
});

// ---- 🔁 Subscription refresh: push service khud subscription badal deta hai (Android par aksar) ----
// Purana code kuch nahi karta tha → subscription chup-chaap dead ho jaati thi aur panel silent.
// Ab: nayi subscription banao, server ko bhejo; session na ho to stash kar do (app khulte hi flush).
async function stashPut(key, value) {
  const cache = await caches.open(STASH_CACHE);
  await cache.put(new Request(`/__ff_push_stash__/${key}`), new Response(JSON.stringify(value)));
}
async function stashGet(key) {
  const cache = await caches.open(STASH_CACHE);
  const res = await cache.match(new Request(`/__ff_push_stash__/${key}`));
  return res ? res.json().catch(() => null) : null;
}
async function stashDel(key) {
  const cache = await caches.open(STASH_CACHE);
  await cache.delete(new Request(`/__ff_push_stash__/${key}`));
}
async function serverVapidKey() {
  try {
    const res = await fetch('/api/push/vapid', { credentials: 'include' });
    if (!res.ok) return null;
    const out = await res.json();
    return out && out.publicKey ? out.publicKey : null;
  } catch { return null; }
}
/** Current VAPID key se (re)subscribe karo aur server ko bhejo. 'ok' | 'stashed' | 'failed' */
async function resubscribe(reason) {
  if (!self.registration || !self.registration.pushManager) return 'failed';
  const publicKey = await serverVapidKey();
  if (!publicKey) return 'failed'; // logged out ya server down — page kholne par dobara try hoga
  const pad = '='.repeat((4 - (publicKey.length % 4)) % 4);
  const bin = atob(publicKey.replace(/-/g, '+').replace(/_/g, '/') + pad);
  let key = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) key[i] = bin.charCodeAt(i);
  // Browser applicationServerKey ke roop me sirf 65-byte raw uncompressed P-256 point (0x04 || X || Y)
  // accept karta hai — kahin se SPKI DER (91 bytes) aaye to raw point uski aakhri 65 bytes me hota hai.
  // Warna subscribe "The provided applicationServerKey is not valid" se crash ho jaata hai.
  if (key.length > 65 && key[key.length - 65] === 4) key = key.slice(key.length - 65);
  let sub = null;
  try {
    const old = await self.registration.pushManager.getSubscription();
    sub = old;
    if (old) {
      // Purani subscription kisi AUR VAPID key se bani hai? Drop karke nayi banao.
      const cur = old.options && old.options.applicationServerKey ? new Uint8Array(old.options.applicationServerKey) : null;
      const same = !!cur && cur.length === key.length && cur.every((b, i) => b === key[i]);
      if (!same) { await old.unsubscribe().catch(() => {}); sub = null; }
    }
    if (!sub) sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  } catch (err) { console.warn('push resubscribe:', (err && err.message) || err); return 'failed'; }
  if (!sub) return 'failed';
  try {
    const res = await fetch('/api/push/subscribe', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subscription: sub.toJSON(), reason: reason || 'sw' })
    });
    if (res.ok) { await stashDel('pending'); return 'ok'; }
  } catch { /* network */ }
  // Session expire / offline → subscription stash kar do, app khulte hi page ise server ko bhej dega.
  try { await stashPut('pending', { subscription: sub.toJSON(), reason: reason || 'sw', at: new Date().toISOString() }); } catch { /* ignore */ }
  return 'stashed';
}
self.addEventListener('pushsubscriptionchange', e => {
  keep(e, resubscribe('pushsubscriptionchange'), 30000);
});
// Page se commands: pending subscription flush, forced re-subscribe, aur OS-panel test notification.
self.addEventListener('message', e => {
  const msg = e.data || {};
  if (msg.type === 'ff-skip-waiting') { self.skipWaiting(); return; }
  if (msg.type === 'ff-client-mode' && e.source && e.source.id) {
    CLIENT_MODES.set(e.source.id, { standalone: msg.standalone === true, visible: true, at: Date.now() });
    return;
  }
  if (msg.type === 'ff-client-visibility' && e.source && e.source.id) {
    const old = CLIENT_MODES.get(e.source.id) || {};
    CLIENT_MODES.set(e.source.id, { ...old, visible: msg.visible !== false, at: Date.now() });
    return;
  }
  if (msg.type === 'ff-push-flush') {
    keep(e, (async () => {
      const pending = await stashGet('pending');
      if (!pending || !pending.subscription) return;
      try {
        const res = await fetch('/api/push/subscribe', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pending) });
        if (res.ok) await stashDel('pending');
      } catch { /* offline — next open par retry */ }
    })());
    return;
  }
  if (msg.type === 'ff-push-resubscribe') { keep(e, resubscribe(msg.reason || 'manual'), 30000); return; }
  // 🔊 Voice catch-up: page bol kar sunane ke baad job ko queue se hata deta hai; badge bhi yahin se.
  if (msg.type === 'ff-voice-ack') { keep(e, voiceDrop(String(msg.id || ''))); return; }
  if (msg.type === 'ff-voice-clear') { keep(e, voiceSave([])); return; }
  if (msg.type === 'ff-badge') { keep(e, setBadge(Number(msg.count) || 0)); return; }
  if (msg.type === 'ff-local-test') {
    e.waitUntil(self.registration.showNotification('🔔 Test notification', {
      body: 'Ye alert phone ke notification panel me aaya — OS notifications kaam kar rahe hain ✓',
      icon: 'icon-192.png', badge: 'icon-192.png', tag: 'ff-test', vibrate: [200, 100, 200]
    }).catch(() => {}));
  }
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Personal link pages (/p/<token>, /portal) are private + session based: never cache or proxy them through the app shell cache.
  if (url.pathname.startsWith('/p/') || url.pathname === '/portal' || url.pathname === '/portal/' || url.pathname === '/p-portal.js' || url.pathname === '/portal.js') return;

  // ---- API: cacheable endpoints only (gviz + me + settings) — network first, offline fallback ----
  if (url.pathname.startsWith('/api/')) {
    if (!OFFLINE_API(url.pathname)) return; // auth/users/notifications etc. hamesha live
    e.respondWith((async () => {
      const cache = await caches.open(DATA_CACHE);
      const wantsFresh = url.searchParams.get('fresh') === '1';
      // ⚡ v3.125.587 / v3.125.861 — server dheere (Render sleep/cold/restart) ho to 0.7s baad cached data turant; network ka jawab peeche cache ko taaza karta rahe.
      const netP = fetch(e.request).then(async (response) => { if (response.ok) await cache.put(e.request, response.clone()); return response; });
      const hit = wantsFresh ? null : await cache.match(e.request);
      if (hit) {
        const first = await Promise.race([netP.catch(() => null), new Promise((r) => setTimeout(() => r('slow'), 700))]);
        if (first && first !== 'slow') return first;
        keep(e, netP);
        return hit;
      }
      // v3.125.876 — never hold a request open for ever (it also kept the worker busy → updates stuck)
      return await Promise.race([netP, new Promise((r) => setTimeout(() => r(new Response(JSON.stringify({ error: 'busy', retry: true }), { status: 503, headers: { 'Content-Type': 'application/json' } })), 45000))]);
    })());
    return;
  }

  // ---- static assets ----
  // 🧭 v3.60 strategy (pehle sab kuch network-first tha, aur HAR response par cache.put hota tha —
  //    matlab repeat visit par bhi har file ke liye network + Cache Storage write):
  //    • `?v=` wale assets = content-fingerprinted immutable → CACHE FIRST (0 network, turant paint)
  //    • bina version wale (index.html, icons) → network-first + offline fallback
  //    • navigate (HTML) → network-first, fail par cached shell
  // ⚡ v3.125.864 — "?b=" bundles (shell-bundle.css) are content-fingerprinted too.
  const isVersioned = /[?&](v|b)=/.test(e.request.url);
  const timeout = (ms) => new Promise((r) => setTimeout(() => r('slow'), ms));
  e.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (isVersioned && e.request.mode !== 'navigate') {
      const hit = (await cache.match(e.request)) || (await caches.match(e.request));
      if (hit) return hit;
      // 🧯 v3.125.864 — a page must never hang on a busy server: wait at most 4 s for the network, then use the closest
      //    cached copy of the same file (older fingerprint). 13 Dec: a render-blocking stylesheet waited forever while the
      //    free-plan server was frozen → white "loading" page for minutes.
      const netP = fetch(e.request).then(async (response) => { if (response.ok) await cache.put(e.request, response.clone()); return response; });
      const first = await Promise.race([netP.catch(() => null), timeout(4000)]);
      if (first && first !== 'slow') return first;
      const near = (await cache.match(e.request, { ignoreSearch: true })) || (await caches.match(e.request, { ignoreSearch: true }));
      if (near) { keep(e, netP); return near; }
      return await netP;
    }
    try {
      // Navigate: the cached shell answers AT ONCE. The shell is written only by the service worker install (together
      // with the files it names), never from a background navigation fetch — a newer index.html served before its new
      // files were cached pointed at files the cache did not have yet (v3.125.861 bug: page stuck "loading").
      if (e.request.mode === 'navigate') {
        // v3.125.922 — a newer worker is waiting (this one is kept busy by the page's live requests, so it can't hand over):
        // give the page the NEW index.html from the network, so a reload / new tab shows the new version at once.
        if (self.registration.waiting) {
          try { const fresh = await Promise.race([fetch(e.request, { cache: 'no-store' }), timeout(6000)]); if (fresh && fresh !== 'slow' && fresh.ok) return fresh; } catch { /* offline: use the shell */ }
        }
        const shell = (await cache.match('./index.html')) || (await caches.match('./index.html'));
        if (shell) {
          // v3.125.874 — not inside waitUntil: an update kept the OLD worker busy, so the new one sat in "waiting" and the page never moved on
          self.registration.update().catch(() => {});
          return shell;
        }
      }
      const netP = fetch(e.request).then(async (response) => {
        if (response.ok && e.request.mode !== 'navigate') await cache.put(e.request, response.clone());
        return response;
      });
      const first = await Promise.race([netP.catch(() => null), timeout(e.request.mode === 'navigate' ? 8000 : 4000)]);
      if (first && first !== 'slow') return first;
      const cached = await cache.match(e.request) || await caches.match(e.request, { ignoreSearch: true });
      if (cached) { keep(e, netP); return cached; }
      return await netP;
    } catch (err) {
      const cached = await cache.match(e.request);
      if (cached) return cached;
      if (e.request.mode === 'navigate') {
        const shell = await cache.match('./index.html');
        if (shell) return shell;
      }
      throw err;
    }
  })());
});