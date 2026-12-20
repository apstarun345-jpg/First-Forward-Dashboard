/* Settings page. Every user: My account (profile, password, permissions). Admin: branding & images, theme colours,
   data source (sheet / gid / column letters / excluded TLs), thresholds, contacts & sharing, users & access, backup. */
window.FF = window.FF || {};
FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, A = FF.auth;
  const esc = U.esc;
  const TABS = [['account', '👤 My account'], ['diagnostics', '🩺 Site diagnostics'], ['sound', '🔊 Sound & voice'], ['brand', '🎨 Branding & images'], ['sources', '🗂️ Sheets & tabs'], ['access', '🔐 Access matrix'], ['data', '🔌 Data source'], ['direct', '🧍 Direct agents'], ['rules', '📐 Thresholds'], ['features', '🎛 Features'], ['contacts', '📲 Contacts & sharing'], ['users', '👥 Users & access'], ['links', '🔗 Personal links'], ['audit', '📜 Audit log'], ['backup', '☁️ Storage & backup'], ['telegram', '✈️ Telegram']];
  // 🗂️ v229 — 15 tabs → 5 saaf groups
  const TAB_GROUPS = [['My account', ['account', 'sound']], ['Data & Sheets', ['sources', 'data', 'direct', 'rules']], ['Users & Access', ['users', 'access', 'links', 'audit']], ['Alerts & Look', ['features', 'telegram', 'contacts', 'brand']], ['System', ['diagnostics', 'backup']]];
  let tab = 'account';
  let storage = null;
  let settings = null, defaults = null, usersCache = null, permsCache = [];
  let settingsSaveSeq = 0;

  // 🎙 Assistant voice prefs — assistant.js ke 🌐/⚙ changes ko bhi yahan sync rakho (ek hi baar register).
  if (typeof window !== 'undefined' && !window.__ffVoiceSettingsSync) {
    window.__ffVoiceSettingsSync = true;
    window.addEventListener('ff-voice-prefs', (e) => {
      const sel = document.querySelector('#voice-lang');
      if (sel && e && e.detail) sel.value = e.detail.lang === 'en' ? 'en' : 'hi';
    });
  }

  const field = (label, input, hint) => `<label class="fld"><span>${label}</span>${input}${hint ? `<small class="dim">${hint}</small>` : ''}</label>`;
  const txt = (path, value, attrs) => `<input class="input" data-path="${esc(path)}" value="${esc(value ?? '')}" ${attrs || ''}>`;
  const numI = (path, value, attrs) => `<input class="input" type="number" data-path="${esc(path)}" value="${esc(value ?? '')}" ${attrs || ''}>`;
  const color = (path, value) => `<span class="color-wrap"><input type="color" data-path="${esc(path)}" value="${esc(value || '#000000')}"><code>${esc(value || '')}</code></span>`;
  const check = (path, value, label) => `<label class="check"><input type="checkbox" data-path="${esc(path)}" ${value ? 'checked' : ''}> ${label}</label>`;
  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o ? o[k] : undefined), obj);
  const setPath = (obj, path, v) => { const ks = path.split('.'); let o = obj; ks.slice(0, -1).forEach((k, i) => { if (!o[k] || typeof o[k] !== 'object') o[k] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[k]; }); o[ks[ks.length - 1]] = v; };
  const section = (title, body, sub) => `<section class="card"><div class="card-head"><h3>${title}</h3>${sub ? `<div class="card-right dim">${sub}</div>` : ''}</div><div class="card-body">${body}</div></section>`;
  const saveBar = (id) => `<div class="save-bar"><button class="btn primary" data-save="${id}">💾 Save</button><span class="dim small" id="save-msg-${id}"></span></div>`;

  async function loadSettings() {
    const [out, health] = await Promise.all([A.api('/api/settings'), A.api('/api/health').catch(() => ({}))]);
    storage = health.storage;
    settings = JSON.parse(JSON.stringify(out.settings)); defaults = out.defaults;
  }
  async function save(patch, msgEl, opts) {
    const clone = (v) => JSON.parse(JSON.stringify(v || {}));
    const merge = (base, next) => {
      if (!next || typeof next !== 'object' || Array.isArray(next)) return next;
      const out = { ...(base && typeof base === 'object' && !Array.isArray(base) ? base : {}) };
      Object.entries(next).forEach(([k, v]) => { out[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge(out[k], v) : v; });
      return out;
    };
    const before = clone(settings || A.settings || {});
    const optimistic = merge(before, patch);
    const seq = ++settingsSaveSeq;
    // ⚡ UI is committed immediately; server persistence continues in the background.
    settings = clone(optimistic);
    A.applySettings(optimistic);
    if (patch.tabs) FF.app.renderSidebar();
    if (msgEl) msgEl.textContent = 'Saved ✓ syncing…';
    U.toast('Changes applied ✓ · saving in background…', 'ok');
    try {
      const promise = A.api('/api/settings', 'PUT', { settings: patch });
      promise.then((out) => {
        // An older save must never overwrite a newer optimistic save.
        if (seq !== settingsSaveSeq) return;
        settings = clone(out.settings);
        A.applySettings(out.settings);
        FF.app.renderSidebar();
        if (msgEl) msgEl.textContent = `Saved ✓ ${U.timeLabel(Date.now())}`;
        const cloud = !!(storage && (storage.backend === 'appsscript' || storage.backend === 'sheets'));
        const where = cloud ? '☁️ permanent' : '⚠️ server disk';
        U.toast(`Settings saved ✓ · ${where}`, cloud ? 'ok' : 'warn');
        if (cloud && storage) storage.lastSavedAt = Date.now();
        if (opts && opts.reload) {
          U.toast('Sheet mapping changed — refreshing data…');
          FF.store.reset(); if (FF.gv) FF.gv.reset();
          if (FF.pages.sheet && FF.pages.sheet.reset) FF.pages.sheet.reset();
          if (FF.pages.performance && FF.pages.performance.reset) FF.pages.performance.reset();
          if (FF.insights && FF.insights.reset) FF.insights.reset();
          if (FF.preloader && FF.preloader.fastSync) FF.preloader.fastSync(false).catch(() => {});
        }
      }).catch((err) => {
        if (seq !== settingsSaveSeq) return;
        settings = clone(before);
        A.applySettings(before);
        FF.app.renderSidebar();
        if (msgEl) msgEl.textContent = 'Save failed — reverted';
        U.toast((err && err.message) || 'Settings save failed', 'err');
      });
      return true;
    } catch (err) {
      if (seq === settingsSaveSeq) {
        settings = clone(before); A.applySettings(before); FF.app.renderSidebar();
        if (msgEl) msgEl.textContent = 'Save failed — reverted';
      }
      U.toast((err && err.message) || 'Settings save failed', 'err');
      return false;
    }
  }

  function collect(root, base) {
    const patch = JSON.parse(JSON.stringify(base || {}));
    U.$$('[data-path]', root).forEach((el) => {
      const p = el.dataset.path;
      let v;
      if (el.type === 'checkbox') v = el.checked;
      else if (el.type === 'number') v = el.value === '' ? null : Number(el.value);
      else v = el.value;
      if (el.dataset.list !== undefined) v = String(v).split(',').map((s) => s.trim()).filter(Boolean);
      if (el.dataset.lines !== undefined) v = String(v).split(/\n/).map((s) => s.trim()).filter(Boolean);
      if (v !== null) setPath(patch, p, v);
    });
    return patch;
  }
  // Resize + compress an image file before it is sent as a settings data URL.
  // Attractive logo handling: auto-size, smart background, high-quality smoothing, multi-pass compression.
  // opts.square → centre-crop to a perfect square first (profile photo), so the round avatar never
  // looks zoomed / cut. opts.minSide keeps a minimum output size for logos (never upscaled beyond 1:1).
  function readImage(file, maxSide, opts) {
    const o = opts || {};
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type)) return reject(new Error('Image files only (PNG / JPG / WEBP / SVG)'));
      if (file.type === 'image/svg+xml') { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(file); return; }
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        const isLogo = (maxSide || 512) <= 512 && !o.square;
        const keepAlpha = (file.type === 'image/png' || file.type === 'image/gif') && (isLogo || o.square);
        // Source rect: full image, or centred square crop for avatars.
        let sx = 0, sy = 0, sw = img.width, sh = img.height;
        if (o.square) {
          const side = Math.min(img.width, img.height);
          sx = Math.round((img.width - side) / 2); sy = Math.round((img.height - side) / 2);
          sw = side; sh = side;
        }
        let scale = Math.min(1, (maxSide || 512) / Math.max(sw, sh));
        if (isLogo && o.minSide) {
          scale = Math.max(scale, Math.min(1, o.minSide / Math.max(sw, sh)));
        }
        let data = '';
        for (let pass = 0; pass < 5; pass++) {
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(sw * scale));
          c.height = Math.max(1, Math.round(sh * scale));
          const ctx = c.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          if (keepAlpha) {
            ctx.clearRect(0,0,c.width,c.height);
          } else {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0,0,c.width,c.height);
          }
          ctx.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
          const mime = keepAlpha ? 'image/png' : 'image/webp';
          const quality = keepAlpha ? undefined : Math.max(.65, .92 - pass * .08);
          data = c.toDataURL(mime, quality);
          const limit = isLogo ? 600 * 1024 : 1200 * 1024;
          if (data.length <= limit * 1.37 || scale <= .28) break;
          scale *= .72;
        }
        if (!keepAlpha && data.length > 1.8 * 1024 * 1024) {
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(sw * scale * 0.6));
          c.height = Math.max(1, Math.round(sh * scale * 0.6));
          c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
          data = c.toDataURL('image/jpeg', 0.72);
        }
        resolve(data);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('The image did not load')); };
      img.src = url;
    });
  }
  // Human-friendly size info for a stored data-URL image (e.g. "256×256 · 48 KB").
  function imgSizeInfo(dataUrl) {
    const kb = Math.max(1, Math.round(String(dataUrl || '').length * 0.75 / 1024));
    return `${kb} KB`;
  }

  // ---- tabs --------------------------------------------------------------------------------------
  function avatarBlock() {
    const u = A.user;
    const savedSize = Number(localStorage.getItem('ff_avatar_size')) || 256;
    const sizeOpts = [128, 192, 256, 384, 512].map((s) => `<option value="${s}" ${s === savedSize ? 'selected' : ''}>${s === 128 ? 'Chhota (128px)' : s === 192 ? 'Medium (192px)' : s === 256 ? 'Standard (256px)' : s === 384 ? 'Bada (384px)' : 'HD (512px)'}</option>`).join('');
    return `<div class="avatar-edit">
      <div class="avatar-big">${u.avatar ? `<img src="${esc(u.avatar)}" alt="">` : `<span>${esc((u.name || u.username).slice(0, 1).toUpperCase())}</span>`}</div>
      <div>
        <b>Profile photo</b>
        <small class="dim">Shown in the top-right menu, sidebar and home page. The photo is auto centre-cropped + resized — upload any image and it will fit the square.${u.avatar ? ` · current ${imgSizeInfo(u.avatar)}` : ''}.</small>
        <div class="btn-row"><label class="btn small">📤 Photo upload<input type="file" accept="image/*" id="av-upload" hidden></label><label class="fld inline-size"><span>📐 Size</span><select class="input small" id="av-size">${sizeOpts}</select></label>${u.avatar ? '<button class="btn small" id="av-clear">✕ Remove</button>' : ''}</div>
      </div></div>`;
  }
  // ---- 🔔 Notifications (har user) + 📲 Push diagnostics (sirf admin) ------------------------------
  // Bell panel me sirf ek ON/OFF switch hai; poori fine-tuning + troubleshooting yahin rehti hai.
  const ffSwitch = (key, isOn, disabled) => `<button type="button" class="ff-switch ${isOn ? 'on' : ''}" role="switch" aria-checked="${isOn ? 'true' : 'false'}" ${disabled ? 'disabled' : ''} data-notify-switch="${esc(key)}"><span class="ff-switch-knob"></span></button>`;
  function notifyPrefsNow() {
    const N = FF.notifications || {};
    return { ...((A.user && A.user.notifyPrefs) || {}), ...(N.prefs || {}) };
  }
  function switchRow(key, label, note, isOn, disabled) {
    return `<div class="notify-switch-row"><div class="nsr-text"><b>${label}</b>${note ? `<small>${note}</small>` : ''}</div>${ffSwitch(key, isOn, disabled)}</div>`;
  }
  function notificationsSection() {
    const prefs = notifyPrefsNow();
    const on = prefs.enabled !== false;
    const notificationApi = FF.notifications || {};
    const types = (notificationApi.notifyTypes || []).filter((t) => (A.isAdmin() ? t.admin : t.user));
    const toneOptions = (notificationApi.toneOptions || [{ id: 'classic', label: 'Classic · single clear beep' }]);
    const tone = toneOptions.some((x) => x.id === prefs.tone) ? prefs.tone : 'classic';
    return section('🔔 Notifications <span class="dim">(app + mobile)</span>', `
      <p class="dim small">Har notification <b>app ke andar (bell)</b> aur <b>mobile / desktop ke notification panel</b> arrives on both — even when the app is closed, the alert reaches the phone via Web Push. Decide below which notifications should arrive.</p>
      <div class="notify-switches" style="background:transparent;padding:0;border:0">
        ${switchRow('master', 'Notifications ON / OFF', on ? 'ON — app ke andar toast + phone / desktop ke notification panel par alert (app band ho tab bhi)' : 'OFF — koi alert nahi aayega (list bell me padh sakte ho)', on)}
        ${switchRow('sound', '🔊 Sound / vibration', 'Alert ke saath short beep + mobile vibration', prefs.sound !== false, !on)}
        ${switchRow('voice', '🔊 Alert voice — app band ho tab bhi', 'Alert ki ek line phone/desktop par boli jaati hai — app khula ho to turant, band tha to dobara khulte hi (12 ghante tak catch-up). OFF karo to sirf beep / vibration.', prefs.voice !== false, !on)}
        ${switchRow('monthly', '📅 Monthly report', 'On the 1st to 5th of every month, an FF vs GV comparison of the previous month', prefs.monthly !== false, !on)}
      </div>
      <div class="btn-row" style="margin:2px 0 8px"><button type="button" class="btn small" id="voice-closed-test">🔊 Closed-app voice test</button><span class="dim small">When the app is fully closed and the phone is locked — at that time <b>text + sound + vibration</b> it appears in the OS panel instantly (voice does not run in the service worker); the spoken line is heard as soon as the app is opened again. On Android, the OS panel alerts can also be read out using a “notification read aloud” app.</span></div>
      <div class="notify-tone-row" style="display:flex;align-items:end;gap:8px;flex-wrap:wrap;margin:10px 0">
        <label class="fld" style="min-width:250px;flex:1"><span>🔔 Notification / update beep tone</span>
          <select class="input" id="notify-tone" ${!on ? 'disabled' : ''}>${toneOptions.map((x) => `<option value="${esc(x.id)}" ${tone === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
        </label>
        <button type="button" class="btn small" id="notify-tone-test">▶ Preview tone</button>
      </div>
      <p class="dim small">Selected sound is used for in-app alerts and report updates. Background phone/desktop pushes use the device's native notification sound; supported devices also get a tone-matched vibration pattern.</p>
      <details class="notify-prefs" open style="border:0;margin-top:6px"><summary>Kaunsi notifications aayengi? (type-wise on/off — in-app + mobile dono par apply)</summary>
        <div class="notify-pref-grid">${types.map((t) => `<span class="check small">${ffSwitch(t.key, prefs[t.key] !== false, !on)} ${t.label}</span>`).join('')}</div>
        <p class="dim small" style="margin:6px 2px 0">${A.isAdmin() ? '👑 Admin ko sab users ki activity aati hai — naya signup, login, search, button click, page open, settings change, report/sheet update, location — sab. Upar se type ke hisaab se ON/OFF karo.' : 'Apne liye kaunsi alerts chahiye wo upar choose karo — ye in-app + phone panel dono par lagta hai.'}</p>
        ${A.isAdmin() ? `<div class="save-bar" style="margin-top:8px"><button class="btn small primary" data-notify-all-on>🔁 Sab notifications ON karo</button><button class="btn small" data-notify-digest-test title="Kal/MTD/stock wala roz ka summary turant bhejo — pipeline ka test">📅 Digest abhi bhejo</button><span class="dim small">Ek click me saare types chalu — signup / search / click / page open / settings / report … sab aayengi. Digest = subah ka summary (issuance + stock + VC4 cover) roz ek baar.</span></div>` : ''}
      </details>
      ${A.isAdmin() ? `<div id="push-diag-slot" class="push-diag" style="margin-top:12px"><p class="dim small">📲 Loading push diagnostics…</p></div>` : ''}`);
  }
  function pushDiagHtml(st, health) {
    const p = (health && health.push) || {};
    const selfTest = st.selfTest || p.selfTest || {};
    const gvWatcher = st.reportWatcher && st.reportWatcher.gv;
    const gvWatcherText = gvWatcher
      ? `${gvWatcher.error ? `⚠️ ${esc(String(gvWatcher.error).slice(0, 180))}` : '✅ no recent server error'}${gvWatcher.checkedAt ? ` · last OK ${esc(U.timeLabel(new Date(gvWatcher.checkedAt).getTime()))}` : ' · first read pending'}${gvWatcher.intervalMs ? ` · ${Math.round(gvWatcher.intervalMs / 1000)}s poll` : ''}${gvWatcher.snapshot ? ` · ${esc(gvWatcher.snapshot.date || '')}: ${Number(gvWatcher.snapshot.total) || 0} tags` : ''}`
      : '—';
    const rows = [
      ['VAPID key source', `${esc(String(st.keySource || p.keySource || 'none'))} · ${st.keyDurable || p.durable ? 'durable ✓ (redeploy par same rahegi)' : '⚠️ TEMPORARY — deploy/restart par key badal jaayegi'}`],
      ['Auth scheme + subject', `${esc(String(st.scheme || p.scheme || 'vapid'))} · ${esc(String(st.subject || ''))}`],
      ['Self test', selfTest.ok ? '✅ pass — the JWT was verified with its own public key' : `🔴 FAIL — ${esc(String(selfTest.error || ''))}`],
      ['Mere devices', `${st.subs || 0}${st.staleKeySubs ? ` (⚠️ ${st.staleKeySubs} with an old VAPID key)` : ''}`],
      ['Total devices (sab users)', String(p.devices !== undefined ? p.devices : (st.allSubs !== undefined ? st.allSubs : '—'))],
      ['TTL (retry window)', `${st.ttl || p.ttl || 0} seconds`],
      ['Aakhri delivery OK', st.lastOk ? `${esc(U.timeLabel(new Date(st.lastOk.at).getTime()))} · status ${esc(String(st.lastOk.status))} · ${esc(String(st.lastOk.host || ''))}` : '—'],
      ['Aakhri delivery fail', st.lastError ? `${esc(U.timeLabel(new Date(st.lastError.at).getTime()))} · status ${esc(String(st.lastError.status || 'network'))} · ${esc(String(st.lastError.error || '').slice(0, 140))}` : '—'],
      ['GV live data detection', gvWatcherText]
    ];
    const boxes = [];
    if (st.configError) boxes.push(`<div class="warn-box">⚠️ The push service is rejecting delivery (status ${esc(String(st.configError.status || '?'))}) — ${esc(String(st.configError.error || '').slice(0, 200))}${st.configError.hint ? `<br><small>${esc(String(st.configError.hint))}</small>` : ''}</div>`);
    if (gvWatcher && gvWatcher.error) boxes.push(`<div class="warn-box">⚠️ Cannot read the live snapshot from GV Master: ${esc(String(gvWatcher.error).slice(0, 220))}</div>`);
    if (p.warning) boxes.push(`<div class="warn-box">⚠️ ${esc(String(p.warning))}</div>`);
    if (!boxes.length) boxes.push('<div class="ok-box" style="margin:0">✅ The push pipeline is healthy — VAPID keys are durable, the self-test passed, and delivery returns 2xx.</div>');
    return `${boxes.join('')}
      <div class="push-diag" style="margin-top:8px">${rows.map(([k, v]) => `<div class="row"><b>${k}</b><span>${v}</span></div>`).join('')}</div>
      <div class="btn-row" style="margin-top:10px;flex-wrap:wrap">
        <button class="btn small" data-notify-panel-test title="Phone ke notification panel me ek test alert">📳 Panel test</button>
        <button class="btn small" data-notify-push-test title="Server se is device par real web push">🛰 Server push test</button>
        <button class="btn small" id="push-force-resub" title="Purani subscription hata kar nayi banao">🔁 Force re-subscribe</button>
        <button class="btn small" id="push-copy-key" data-pubkey="${esc(String(st.publicKey || ''))}" title="applicationServerKey copy karo">🔑 Public key copy</button>
      </div>
      <p class="dim small" style="margin-top:6px">applicationServerKey (65-byte raw point): <code>${esc(String(st.publicKey || '').slice(0, 60))}…</code></p>`;
  }
  async function bindNotifications(body) {
    const N = FF.notifications;
    const toneEl = U.$('#notify-tone', body);
    if (toneEl && N && N.setTone) toneEl.addEventListener('change', () => {
      const selected = N.setTone(toneEl.value);
      toneEl.value = selected;
      U.toast('🔔 Notification tone saved and previewed ✓', 'ok');
    });
    const toneTest = U.$('#notify-tone-test', body);
    if (toneTest && N && N.testSound) toneTest.addEventListener('click', () => N.testSound());
    const voiceTest = U.$('#voice-closed-test', body);
    if (voiceTest) voiceTest.addEventListener('click', async () => {
      const V = FF.pushVoice;
      if (!V) { U.toast('Voice module did not load — app dobara kholo.', 'warn'); return; }
      try { if (N && N.unlockAudio) N.unlockAudio(); } catch { /* ignore */ }
      const ok = await V.test();
      U.toast(ok ? '🔊 Voice test sent — did you hear it?' : '🔇 Sound is blocked — tap the screen once and try again (browser autoplay policy).', ok ? 'ok' : 'warn');
    });
    const slot = U.$('#push-diag-slot', body);
    if (!slot) return;
    const drawDiag = async () => {
      slot.innerHTML = '<p class="dim small">📲 Loading push diagnostics…</p>';
      const [st, health] = await Promise.all([A.api('/api/push/status').catch(() => ({})), A.api('/api/health').catch(() => ({}))]);
      slot.innerHTML = pushDiagHtml(st || {}, health || {});
      const force = U.$('#push-force-resub', slot);
      if (force) force.addEventListener('click', async () => {
        force.disabled = true; force.textContent = 'Re-subscribing…';
        try {
          const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
          if (reg && reg.active && reg.active.postMessage) reg.active.postMessage({ type: 'ff-push-resubscribe', reason: 'settings' });
          if (FF.notifications) await FF.notifications.setupPush(true, { force: true });
          U.toast('🔁 The subscription was recreated — now press Server push test', 'ok');
        } catch (err) { U.toast('Re-subscribe fail: ' + ((err && err.message) || err), 'err'); }
        await new Promise((r) => setTimeout(r, 1200));
        drawDiag();
      });
      const copy = U.$('#push-copy-key', slot);
      if (copy) copy.addEventListener('click', async () => {
        try { await U.copyText(copy.dataset.pubkey || ''); U.toast('VAPID public key copy ✓', 'ok'); } catch { U.toast('Could not copy', 'err'); }
      });
    };
    await drawDiag();
    // Test buttons notifications.js ke delegated handler se chalte hain — unke baad numbers refresh karo.
    slot.addEventListener('click', (e) => {
      if (e.target.closest('[data-notify-panel-test]') || e.target.closest('[data-notify-push-test]')) setTimeout(() => { if (document.body.contains(slot)) drawDiag(); }, 2500);
    });
  }
  // ---- 🛡️ My access · colorful, clickable page cards (data summary ke saath) ---------------------
  // Har panel ka apna colour (Management / First Forward / GV Partner / Cross Channel / Workspace /
  // Actions / Sheets). Card = link (page khulta hai), band access = locked card + toast.
  // Summary sirf IN-MEMORY data se bharata hai — settings page par koi extra network call nahi.
  const ACC_TONE = { 'Management': 't-mgmt', 'First Forward': 't-ff', 'GV Partner': 't-gv', 'Cross Channel': 't-cross', 'Workspace': 't-ws', 'Actions': 't-act', 'Sheets': 't-sheet' };
  const ACC_ICON = { 'Management': '🧭', 'First Forward': '🟦', 'GV Partner': '🟩', 'Cross Channel': '🔗', 'Workspace': '🗂️', 'Actions': '⚡', 'Sheets': '📄' };
  function accStats() {
    const s = {};
    try {
      const pick = (obj, key) => (obj && typeof obj.get === 'function' ? obj.get(key) : null);
      const mk = U.reportYm();
      const daily = pick(FF.store, 'daily');
      if (Array.isArray(daily) && daily.length) {
        const ffDaily = daily.filter((r) => !r.channel || r.channel === 'First Forward');
        const sumN = (rows) => rows.reduce((n, r) => n + (Number(r.n) || 0), 0);
        s.ffTags = sumN(ffDaily);
        const keys = ffDaily.filter((r) => r.key && r.n).map((r) => r.key).sort();
        s.ffLast = keys.length ? keys[keys.length - 1] : '';
        s.ffMtd = sumN(ffDaily.filter((r) => r.key && r.key.startsWith(mk)));
      }
      const stockAgents = pick(FF.store, 'stockAgents');
      if (Array.isArray(stockAgents)) s.ffStock = stockAgents.reduce((n, r) => n + (Number(r.n) || 0), 0);
      const report = pick(FF.store, 'report');
      if (report && Array.isArray(report.rows)) s.reportRows = Math.max(0, report.rows.length - 2);
      const gvm = pick(FF.gv, 'master');
      if (Array.isArray(gvm) && gvm.length) {
        s.gvRows = gvm.length;
        const mtd = gvm.filter((r) => r.ym === mk);
        s.gvMtd = mtd.length;
        s.gvComm = mtd.reduce((n, r) => n + (Number(r.commission) || 0), 0);
        const yms = gvm.filter((r) => r.ym).map((r) => r.ym).sort();
        s.gvLast = yms.length ? yms[yms.length - 1] : '';
      }
      const gvStock = pick(FF.gv, 'stockClass');
      if (Array.isArray(gvStock)) s.gvStock = gvStock.reduce((n, r) => n + (Number(r.n) || 0), 0);
    } catch { /* data optional — summary tabhi dikhegi jab data already loaded ho */ }
    return s;
  }
  function accSummaryFor(id, s) {
    const f = (n) => U.fmt(Math.round(n || 0));
    const gvBit = s.gvRows ? ` · GV ${f(s.gvRows)}` : '';
    switch (id) {
      case 'home': case 'dashboard': case 'trend':
        return s.ffTags ? `${f(s.ffTags)} FF tags${s.ffLast ? ` · data till ${s.ffLast}` : ''}` : '';
      case 'executive':
        return (s.ffMtd || s.gvMtd) ? `MTD · FF ${f(s.ffMtd)}${s.gvMtd != null ? ` · GV ${f(s.gvMtd)}` : ''}${s.gvComm ? ` · GV comm ${U.fmt(s.gvComm)}` : ''}` : '';
      case 'tagIssued': case 'rangeReport':
        return (s.ffTags || s.gvRows) ? `FF ${f(s.ffTags)}${gvBit} rows` : '';
      case 'targets': case 'tv': case 'teamMap':
        return s.ffMtd ? `FF MTD ${f(s.ffMtd)} tags` : '';
      case 'stock': case 'stockReport':
        return s.ffStock ? `${f(s.ffStock)} tags field stock` : '';
      case 'performance': case 'ffCommission':
        return s.reportRows ? `REPORT ${f(s.reportRows)} agent rows` : '';
      case 'gvDashboard': case 'gvTrend': case 'gvPerformance':
        return s.gvRows ? `GV ${f(s.gvRows)} rows${s.gvLast ? ` · ${U.labelYM(s.gvLast)}` : ''}` : '';
      case 'gvCommission':
        return s.gvRows ? `GV comm ${s.gvComm ? U.fmt(s.gvComm) : '—'}${gvBit} rows` : '';
      case 'gvStock': case 'gvStockReport':
        return s.gvStock ? `${f(s.gvStock)} tags GV stock` : '';
      case 'dualChannel': case 'compare': case 'charts': case 'forecast': case 'dataQuality': case 'dispatchPlan': case 'tlScorecard':
        return (s.ffTags && s.gvRows) ? `FF ${f(s.ffTags)}${gvBit} rows` : '';
      default: return '';
    }
  }
  function accessSection(perms, u) {
    const pages = (FF.app && FF.app.PAGES) || [];
    const tone = (group) => ACC_TONE[group] || 't-pages';
    const cardHtml = (icon, label, desc, href, allowed, toneClass, sumId) => {
      const badge = allowed ? (href ? '<span class="acc-go">→</span>' : '<span class="acc-go">✅</span>') : '<span class="acc-lock">⛔</span>';
      const inner = `<span class="acc-ico">${icon}</span><span class="acc-main"><b>${esc(label)}</b>${desc ? `<small>${esc(desc)}</small>` : ''}${sumId ? `<em class="acc-sum" data-acc-sum="${esc(sumId)}"></em>` : ''}</span>${badge}`;
      if (!href) return `<span class="acc-card ${toneClass} ${allowed ? 'done' : 'locked'}" ${allowed ? '' : `data-acc-locked="${esc(label)}"`}>${inner}</span>`;
      if (allowed) return `<a class="acc-card ${toneClass}" href="${esc(href)}">${inner}</a>`;
      return `<button type="button" class="acc-card ${toneClass} locked" data-acc-locked="${esc(label)}">${inner}</button>`;
    };
    const order = ['Management', 'Reports', 'First Forward', 'GV Partner', 'Cross Channel', 'Workspace'];
    const allowedOf = (p) => A.can(p.perm) && (!p.adminOnly || A.isAdmin()) && (!p.feat || !FF.config.features || FF.config.features[p.feat] !== false);
    const panels = order.map((g) => ({ g, items: pages.filter((p) => p.group === g && allowedOf(p)) })).filter((p) => p.items.length);
    let html = '<div class="acc-panels">';
    panels.forEach((panel) => {
      const t = tone(panel.g);
      const items = panel.items.map((p) => cardHtml(p.icon, p.label, p.desc, `#/${p.id}`, true, t, p.id)).join('');
      html += `<div class="acc-panel"><div class="acc-panel-head"><span class="acc-panel-ico">${ACC_ICON[panel.g] || '▦'}</span><b>${esc(panel.g)}</b><span class="acc-count">${panel.items.length} pages</span></div><div class="acc-grid">${items}</div></div>`;
    });
    const pagePermKeys = new Set(pages.map((p) => p.perm));
    const actionPerms = perms.filter((p) => !pagePermKeys.has(p.key) && !String(p.key).startsWith('sheet:') && A.can(p.key));
    if (actionPerms.length) {
      html += `<div class="acc-panel"><div class="acc-panel-head"><span class="acc-panel-ico">${ACC_ICON.Actions}</span><b>Actions</b><span class="acc-count">${actionPerms.length} permissions</span></div><div class="acc-grid">${actionPerms.map((p) => cardHtml('⚡', p.label, 'Har page ke andar available action', '', true, tone('Actions'), '')).join('')}</div></div>`;
    }
    const sheets = perms.filter((p) => String(p.key).startsWith('sheet:') && A.can(p.key));
    if (sheets.length) {
      html += `<div class="acc-panel"><div class="acc-panel-head"><span class="acc-panel-ico">${ACC_ICON.Sheets}</span><b>Sheets</b><span class="acc-count">${sheets.length} tabs</span></div><div class="acc-grid">${sheets.map((p) => cardHtml('📄', p.label.replace(/^Sheet · /, ''), p.group, `#/sheet/${encodeURIComponent(p.key.slice(6))}`, true, tone('Sheets'), '')).join('')}</div></div>`;
    }
    html += '</div>';
    const granted = perms.filter((p) => A.can(p.key)).length;
    html += `<p class="dim small" style="margin-top:10px">${u.role === 'admin' ? '👑 Admin — all pages are open.' : `Aapwith <b>${granted}</b> permissions are active — only those are shown here.`} Card par click = wahi page data summary ke saath khulega.</p>`;
    return html;
  }

  // ---- 🎙 Assistant awaaz & bhasha (My account · per-user, localStorage) ----
  const voiceScore = (v) => (/^hi[-_]/i.test(v.lang) ? 0 : /^en[-_]IN/i.test(v.lang) ? 1 : /^en/i.test(v.lang) ? 2 : 3);
  function voiceOptions(p, key) {
    const vs = (typeof window !== 'undefined' && 'speechSynthesis' in window) ? (window.speechSynthesis.getVoices() || []) : [];
    const sorted = vs.slice().sort((a, b) => voiceScore(a) - voiceScore(b) || String(a.name).localeCompare(String(b.name)));
    const cur = key === 'en' ? p.en : p.hi;
    return `<option value="">🎲 Auto — browser default</option>${sorted.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === cur ? 'selected' : ''}>${esc(v.name)} · ${esc(v.lang)}${v.localService ? '' : ' · 🟣 online'}</option>`).join('')}`;
  }
  function voiceSection() {
    const p = U.voicePrefs();
    const prof = U.voiceProfile();
    const langSel = `<label class="fld"><span>🌐 Assistant language</span><select class="input" id="voice-lang"><option value="hi" ${p.lang !== 'en' ? 'selected' : ''}>हिंदी / Hinglish (default)</option><option value="en" ${p.lang === 'en' ? 'selected' : ''}>English</option></select></label>`;
    const voiceSel = (key, label) => `<label class="fld"><span>${label}</span><select class="input" id="voice-${key}" data-vkey="${key}">${voiceOptions(p, key)}</select></label>`;
    const slider = (key, label, dflt) => { const v = Number(p[key]) > 0 ? Number(p[key]) : dflt; return `<label class="fld"><span>${label} <b data-vval="${key}">${v}</b></span><input type="range" id="voice-${key}" data-vkey="${key}" min="0.5" max="1.5" step="0.05" value="${v}"></label>`; };
    const profChip = prof
      ? `<div class="btn-row"><span class="ins-pill hot">🎤 ${esc(prof.name)} active</span><span class="ins-pill">Pitch ~${esc(prof.hz)} Hz · ${esc(prof.gender === 'male' ? 'deep' : 'soft')}</span><span class="ins-pill">Speed ${Number(prof.rate).toFixed(2)}×</span><button class="btn small danger" id="voice-prof-clear">🗑 Remove profile</button></div>`
      : `<p class="dim small">No personal voice profile yet — the default system voice is in use.</p>`;
    return section('🎙 Assistant awaaz & bhasha', `<p class="dim small">Choose the voice the assistant answers in — set the Hindi / English voice, speed and pitch here. Each language has its own voice; the 🌐 button of the assistant panel switches the language instantly (the mic language changes with it — hi-IN ⇄ en-IN). Test it and listen; if you like it, that is all.</p>
      <div class="form-grid">${langSel}${voiceSel('hi', '🗣 Hindi / Hinglish awaaz')}${voiceSel('en', '🗣 English awaaz')}${slider('rate', '⚡ Speed', 1.02)}${slider('pitch', '🎵 Pitch', 1)}</div>
      <div class="form-grid"><label class="check"><input type="checkbox" id="voice-greet" ${p.greet !== false ? 'checked' : ''}> 🌅 <b>Login par voice greeting</b> — "Good morning &lt;name&gt;, how are you?" bol kar welcome</label><label class="check"><input type="checkbox" id="voice-conv" ${p.convMode === true ? 'checked' : ''}> 🎧 <b>Hands-free conversation mode</b> — har jawab ke baad khud sunta rahega (Alexa-style)</label></div>
      <div class="form-grid"><label class="check"><input type="checkbox" id="voice-wake" ${p.wake !== false ? 'checked' : ''}> 👂 <b>Wake word ON</b> — word bolte hi voice assistant active (Alexa/Siri style)</label><label class="fld"><span>🗣 Wake word (which word to listen for)</span><input class="input" id="voice-wake-word" value="${esc(p.wakeWord || 'Hey JARVIS')}" maxlength="30" placeholder="Hey JARVIS"></label></div>
      <p class="dim small" id="voice-wake-status"></p>
      <div class="btn-row"><button class="btn small" id="voice-test-hi">🔊 Hindi test</button><button class="btn small" id="voice-test-en">🔊 English test</button><button class="btn small" id="voice-refresh">🔄 Voice list refresh</button><button class="btn small" id="voice-reset">↺ Default</button></div>
      <p class="dim small" id="voice-count"></p>
      <h4 class="drawer-section-title">🎤 Meri awaaz — sample upload / record</h4>
      <p class="dim small">Give a 5–15 second sample of your voice — the assistant analyses its pitch, speed and tone and <b>usi style me</b> starts speaking (browser TTS tone-match). The audio is only analysed, never saved. The full Voice Studio (default voices + my voice, in one place) can also be opened from the 🎛 button of the assistant.</p>
      ${profChip}
      <div class="btn-row"><label class="btn small" style="cursor:pointer">📁 Voice sample upload<input type="file" id="voice-file" accept="audio/*" hidden></label><button class="btn small" id="voice-rec">⏺ Record</button><span class="dim small" id="voice-rec-status"></span></div>
      <div class="btn-row"><button class="btn small" id="voice-studio-open">🎛 Voice Studio kholein</button></div>`, 'localStorage · sirf aapke browser me');
  }
  function bindVoiceTab(body) {
    const countEl = U.$('#voice-count', body);
    const refresh = () => {
      ['hi', 'en'].forEach((key) => { const sel = U.$(`#voice-${key}`, body); if (sel) sel.innerHTML = voiceOptions(U.voicePrefs(), key); });
      const vs = (typeof window !== 'undefined' && 'speechSynthesis' in window) ? (window.speechSynthesis.getVoices() || []) : [];
      if (countEl) countEl.textContent = vs.length ? `${vs.length} voices found — for the best quality choose a 🟣 online "Microsoft … India" or "Google हिन्दी" voice.` : 'Browser ne abhi tak voice list nahi bheji — 🔄 refresh dabao (ya page kholte hi Chrome voices background me load hoti hain).';
    };
    refresh();
    try { if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.onvoiceschanged = refresh; } catch { /* optional */ }
    const langSel = U.$('#voice-lang', body);
    if (langSel) langSel.addEventListener('change', () => U.setVoicePrefs({ lang: langSel.value }));
    const greetCb = U.$('#voice-greet', body);
    if (greetCb) greetCb.addEventListener('change', () => {
      U.setVoicePrefs({ greet: greetCb.checked });
      U.toast(greetCb.checked ? '🌅 Login greeting ON — next login par assistant awaaz me bolega.' : '🔕 Login greeting OFF.', 'ok');
    });
    const convCb = U.$('#voice-conv', body);
    if (convCb) convCb.addEventListener('change', () => {
      U.setVoicePrefs({ convMode: convCb.checked });
      U.toast(convCb.checked ? '🎧 Hands-free mode ON — assistant har jawab ke baad khud sunega.' : '🎧 Hands-free mode OFF.', 'ok');
    });
    // 👂 Wake word — on/off + apna word set karo (assistant turant sync hota hai)
    const wakeCb = U.$('#voice-wake', body), wakeWordEl = U.$('#voice-wake-word', body), wakeStatusEl = U.$('#voice-wake-status', body);
    const wakeInfo = () => {
      if (!wakeStatusEl) return;
      const A2 = FF.assistant;
      const word = String((U.voicePrefs().wakeWord || 'Hey JARVIS')).trim() || 'Hey JARVIS';
      const on = U.voicePrefs().wake !== false;
      const supported = !A2 || !A2.wakeSupported || A2.wakeSupported();
      if (!supported) wakeStatusEl.textContent = '⚠️ Speech recognition is not available in this browser — the wake word works best in Chrome/Edge.';
      else if (!on) wakeStatusEl.textContent = '🔕 The wake word is OFF — tick the checkbox so the assistant activates on hearing the word.';
      else wakeStatusEl.textContent = `🟢 Wake word ON — jab aap "${word}", the assistant activates itself and listens to the question. A green dot on the FAB = listening.`;
    };
    wakeInfo();
    if (wakeCb) wakeCb.addEventListener('change', () => {
      U.setVoicePrefs({ wake: wakeCb.checked });
      wakeInfo();
      U.toast(wakeCb.checked ? `👂 Wake word ON — "${(wakeWordEl && wakeWordEl.value.trim()) || 'Hey JARVIS'}" bolo to assistant active.` : '🔕 Wake word OFF.', 'ok');
    });
    if (wakeWordEl) {
      let wakeTimer = null;
      wakeWordEl.addEventListener('input', () => {
        clearTimeout(wakeTimer);
        wakeTimer = setTimeout(() => {
          const word = wakeWordEl.value.trim();
          if (word.length < 2) { if (wakeStatusEl) wakeStatusEl.textContent = '⚠️ Wake word kam se kam 2 letters ka rakho.'; return; }
          U.setVoicePrefs({ wakeWord: word });
          wakeInfo();
          U.toast(`🗣 Wake word set: "${word}" ✓`, 'ok');
        }, 600);
      });
    }
    U.$$('[data-vkey]', body).forEach((el) => {
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
        const key = el.dataset.vkey;
        if (el.tagName === 'SELECT') U.setVoicePrefs({ [key]: el.value });
        else { U.setVoicePrefs({ [key]: Number(el.value) }); const out = U.$(`[data-vval="${key}"]`, body); if (out) out.textContent = el.value; }
      });
    });
    const speakSample = (langKey) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return U.toast('Speech synthesis is not supported in this browser — try Chrome/Edge.', 'warn');
      try {
        window.speechSynthesis.cancel();
        const text = langKey === 'en' ? 'Hello! I am your First Forward dashboard assistant. Rahul issued forty tags today.' : 'Namaste! Main First Forward dashboard assistant hoon. Aaj Rahul ke chaalis tags lage.';
        const p = U.voicePrefs();
        const u = new SpeechSynthesisUtterance(text);
        const vs = window.speechSynthesis.getVoices() || [];
        const v = U.matchVoice(vs, langKey, U.voiceProfile());
        if (v) u.voice = v;
        u.lang = (v && v.lang) || (langKey === 'en' ? 'en-IN' : 'hi-IN');
        u.rate = Number(p.rate) > 0 ? Number(p.rate) : 1.02;
        u.pitch = Number(p.pitch) > 0 ? Number(p.pitch) : 1;
        window.speechSynthesis.speak(u);
      } catch { /* optional */ }
    };
    const th = U.$('#voice-test-hi', body); if (th) th.addEventListener('click', () => speakSample('hi'));
    const te = U.$('#voice-test-en', body); if (te) te.addEventListener('click', () => speakSample('en'));
    const vr = U.$('#voice-refresh', body); if (vr) vr.addEventListener('click', refresh);
    const vreset = U.$('#voice-reset', body);
    if (vreset) vreset.addEventListener('click', () => {
      U.setVoiceProfile(null);
      U.setVoicePrefs({ lang: 'en', hi: '', en: '', rate: 0, pitch: 0 });
      const ls = U.$('#voice-lang', body); if (ls) ls.value = 'hi';
      ['hi', 'en'].forEach((k) => { const sel = U.$(`#voice-${k}`, body); if (sel) sel.value = ''; });
      [['rate', '1.02'], ['pitch', '1']].forEach(([k, v]) => { const el = U.$(`#voice-${k}`, body); if (el) el.value = v; const out = U.$(`[data-vval="${k}"]`, body); if (out) out.textContent = v; });
      U.toast('🎙 Voice settings default par reset ✓', 'ok');
    });
    // ---- 🎤 Meri awaaz — sample upload/record → analyze → apply (shared U helpers) ----
    // cap = { blob } (upload) ya { blob, pcm, sampleRate } (record) — recording raw PCM se analyse
    // hoti hai, isliye browser audio-decode fail hone par bhi kaam karti hai.
    const applyVoiceSample = async (cap, name) => {
      const status = U.$('#voice-rec-status', body);
      if (!cap) return;
      if (status) status.textContent = '🔍 Analyzing the voice…';
      try {
        const res = await U.analyzeVoiceCapture(cap);
        if (!res.ok) { if (status) status.textContent = `⚠️ ${res.reason}`; return; }
        res.name = name || 'Meri awaaz';
        U.setVoiceProfile(res);
        if (status) status.textContent = `✓ ${res.name} applied — ~${res.hz} Hz · ${res.gender === 'male' ? 'deep' : 'soft'} · ${res.rate}× speed`;
        U.toast('✅ My voice is set — the assistant will now speak in this tone!', 'ok');
      } catch (err) {
        if (status) status.textContent = `⚠️ ${err.message || 'Decode nahi hua'}`;
        U.toast(err.message || 'The audio could not be analyzed — try again.', 'err');
      }
    };
    const fileEl = U.$('#voice-file', body);
    if (fileEl) fileEl.addEventListener('change', () => {
      const f = fileEl.files && fileEl.files[0];
      if (f) applyVoiceSample({ blob: f }, f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'Meri awaaz');
      fileEl.value = ''; // same file dobara select karne par bhi change fire ho
    });
    const recBtn = U.$('#voice-rec', body);
    if (recBtn) recBtn.addEventListener('click', async () => {
      const status = U.$('#voice-rec-status', body);
      if (recBtn.dataset.recording === '1' && recBtn._capture) {
        const cap = await recBtn._capture.stop();
        recBtn._capture = null;
        recBtn.dataset.recording = '0';
        recBtn.textContent = '⏺ Record';
        if (status) status.textContent = 'Recording complete ✓ analyzing…';
        applyVoiceSample(cap, 'Meri awaaz');
        return;
      }
      try {
        recBtn._capture = await U.startVoiceCapture();
        recBtn.dataset.recording = '1';
        recBtn.textContent = '⏹ Stop';
        if (status) status.textContent = '⏺ Recording… speak now (5–15 seconds)';
      } catch (err) {
        U.toast(err.message || 'Mic permission is needed — allow it for recording.', 'err');
        if (status) status.textContent = `⚠️ ${err.message || 'Mic permission chahiye — Allow karo'}`;
      }
    });
    const profClear = U.$('#voice-prof-clear', body);
    if (profClear) profClear.addEventListener('click', () => {
      U.setVoiceProfile(null);
      U.toast('🗑 Voice profile removed — back to the default voice.', 'ok');
    });
    const studioOpen = U.$('#voice-studio-open', body);
    if (studioOpen) studioOpen.addEventListener('click', () => {
      if (FF.assistant && FF.assistant.openVoiceStudio) FF.assistant.openVoiceStudio();
      else U.toast('The assistant has not loaded yet — refresh the page.', 'warn');
    });
  }
  // ⚡ v3.125.486 — sabke liye: App fast mode + Robot on/off (pehle Diagnostics / Sound tab me chhupe the)
  function speedRobotSection() {
    const fast = FF.fastMode ? FF.fastMode() : false;
    let robot = false; try { const m = JSON.parse(localStorage.getItem('ff_mascot_v1') || '{}'); robot = m.on === true && m.offV486 === 1; } catch { /* ignore */ }
    const row = (key, on, label, hint) => `<label class="pref-row" style="display:flex;gap:10px;align-items:flex-start;padding:8px 0"><input type="checkbox" data-sr="${key}"${on ? ' checked' : ''} style="margin-top:3px"><span><b>${label}</b><br><small class="dim">${hint}</small></span></label>`;
    return section('⚡ Speed & Robot', `${row('fast', fast, '⚡ App fast mode', 'Heavy effects off (3D, blur, card animations) + the lower part of long pages is built only on scroll. Automatically ON on the installed app / phone.')}
      ${A.isAdmin() ? row('robot', robot, '🤖 Robot dost', 'A robot that roams the site + its news pushed to the phone. When off, neither the ~300 KB robot code loads nor the push.') : ''}
      <p class="dim small" style="margin:4px 0 0">Changes apply instantly; after the robot is turned ON / OFF the page reloads once.</p>`);
  }
  function bindSpeedRobot(body) {
    const f = body.querySelector('[data-sr="fast"]');
    if (f) f.addEventListener('change', () => {
      try { const p = JSON.parse(localStorage.getItem('ff_speed_prefs') || '{}') || {}; p.appFast = !!f.checked; localStorage.setItem('ff_speed_prefs', JSON.stringify(p)); } catch { /* ignore */ }
      document.documentElement.classList.toggle('ff-fast', !!f.checked);
      if (f.checked) document.documentElement.classList.remove('ff-3d');
      U.toast(f.checked ? '⚡ Fast mode ON' : 'Fast mode OFF', 'ok');
    });
    const r = body.querySelector('[data-sr="robot"]');
    if (r) r.addEventListener('change', () => {
      try { const m = JSON.parse(localStorage.getItem('ff_mascot_v1') || '{}') || {}; m.on = !!r.checked; m.offV486 = 1; localStorage.setItem('ff_mascot_v1', JSON.stringify(m)); } catch { /* ignore */ }
      U.toast(r.checked ? '🤖 Robot ON — reloading' : '🤖 Robot OFF — reloading', 'ok');
      // server ki robot push khabrein bhi isi ke saath ON / OFF
      A.api('/api/settings', 'PUT', { settings: { features: { robotPush: !!r.checked } } }).catch(() => {}).finally(() => setTimeout(() => location.reload(), 500));
    });
  }
  function accountTab() {
    const u = A.user;
    const perms = A.permissions || [];
    const loc = u.lastLocation;
    const locationText = loc ? `Last shared: ${U.timeLabel(new Date(loc.at).getTime())} · ${loc.latitude}, ${loc.longitude}${loc.accuracy ? ` · ±${loc.accuracy}m` : ''}` : 'Location has not been shared yet.';
    const locationLink = loc ? `https://www.google.com/maps?q=${encodeURIComponent(`${loc.latitude},${loc.longitude}`)}` : '';
    return `${speedRobotSection()}${section('👤 Profile', avatarBlock() + `<div class="form-grid">${field('Username', `<input class="input" value="${esc(u.username)}" disabled>`)}${field('Full name', `<input class="input" id="pf-name" value="${esc(u.name || '')}">`)}${field('Mobile', `<input class="input" id="pf-mobile" value="${esc(u.mobile || '')}" inputmode="tel">`)}${field('Email', `<input class="input" id="pf-email" type="email" value="${esc(u.email || '')}">`)}</div><div class="save-bar"><button class="btn primary" id="pf-save">💾 Save profile</button><span class="dim small">Role: <b>${u.role === 'admin' ? '👑 Admin' : 'User'}</b> · joined ${u.createdAt ? U.timeLabel(new Date(u.createdAt).getTime()) : '—'}</span></div>`)}
      ${section('🧭 Workspace display & activity sharing', `<p class="dim small">The left navigation panel is always fixed in one place on desktop. On mobile it opens from the ☰ menu button.</p><div class="form-grid"><label>Tag Issued default range<select class="input" id="ti-range-days"><option value="1" ${localStorage.getItem('ti_range_days') === '7' || localStorage.getItem('ti_range_days') === '30' || localStorage.getItem('ti_range_days') === '90' ? '' : 'selected'}>Latest day</option><option value="7" ${localStorage.getItem('ti_range_days') === '7' ? 'selected' : ''}>Last 7 days</option><option value="30" ${localStorage.getItem('ti_range_days') === '30' ? 'selected' : ''}>Last 30 days</option><option value="90" ${localStorage.getItem('ti_range_days') === '90' ? 'selected' : ''}>Last 90 days</option></select></label><label>Top agent / team charts<select class="input" id="ti-chart-limit"><option value="5" ${localStorage.getItem('ti_chart_limit') === '5' ? 'selected' : ''}>Top 5</option><option value="10" ${localStorage.getItem('ti_chart_limit') !== '5' && localStorage.getItem('ti_chart_limit') !== '15' && localStorage.getItem('ti_chart_limit') !== '20' ? 'selected' : ''}>Top 10</option><option value="15" ${localStorage.getItem('ti_chart_limit') === '15' ? 'selected' : ''}>Top 15</option><option value="20" ${localStorage.getItem('ti_chart_limit') === '20' ? 'selected' : ''}>Top 20</option></select></label></div><label class="check"><input type="checkbox" id="presence-share-toggle" ${localStorage.getItem('ff_presence_pointer') !== '0' ? 'checked' : ''}> Admin <b>Live view</b> share — the open page, scroll, live cursor and which buttons / cards were clicked.</label><p class="dim small">The admin can see your live screen view (page + cursor + actions) from the notification panel. Typed text / passwords are never shared. You can turn this option off at any time.</p>`)}
      ${notificationsSection()}
      ${section('📍 Location (optional, consent ke saath)', `<p class="dim small">Location is taken only when you press “Share my location” yourself. There is no GPS tracking without browser permission. The admin sees your last shared location.</p><div class="location-status">${loc ? '✅' : '⚪'} ${esc(locationText)} ${locationLink ? `<a class="btn small" href="${esc(locationLink)}" target="_blank" rel="noopener">🗺️ View in Maps</a>` : ''}</div><div class="save-bar"><button class="btn" id="location-share">📍 Share my location</button></div>`)}
      ${section('🔑 Change password', `<div class="form-grid">${field('Current password', '<input class="input" id="pw-cur" type="password" autocomplete="current-password">')}${field('New password', '<input class="input" id="pw-new" type="password" minlength="6" autocomplete="new-password">')}${field('Repeat new password', '<input class="input" id="pw-new2" type="password" minlength="6" autocomplete="new-password">')}</div><div class="save-bar"><button class="btn primary" id="pw-save">🔑 Update password</button>${u.mustChangePassword ? '<span class="badge red">Default password — please change</span>' : ''}</div>`)}
      ${section('🛡️ My access <span class="dim">· colorful · click = page + data summary</span>', accessSection(perms, u))}`;
  }
  const IMG_SIZES = { logo: [256, 384, 512, 768], loginImage: [1200, 1600, 2000, 2400], pwaIcon: [512] };
  function brandTab() {
    const s = settings, t = s.theme || {};
    const img = (key, label, hint, max) => {
      const sizes = IMG_SIZES[key] || [max];
      const savedKey = `ff_img_size_${key}`;
      const savedSize = Number(localStorage.getItem(savedKey)) || max;
      const sizeSel = `<label class="fld inline-size"><span>📐 Size</span><select class="input small" data-img-size="${key}">${sizes.map((v) => `<option value="${v}" ${v === savedSize ? 'selected' : ''}>${v}px</option>`).join('')}</select></label>`;
      return `<div class="img-field"><div class="img-preview ${key}">${s[key] ? `<img src="${esc(s[key])}" alt="">` : '<span class="dim">No image</span>'}</div><div><b>${label}</b><small class="dim">${hint}</small><small class="dim img-info" data-img-info="${key}">${s[key] ? `Saved: ${imgSizeInfo(s[key])}` : ''}</small><div class="btn-row"><label class="btn small">📤 Upload<input type="file" accept="image/*" hidden data-img="${key}" data-max="${max}"></label>${sizeSel}${s[key] ? `<button class="btn small" data-img-clear="${key}">✕ Remove</button>` : ''}</div></div></div>`;
    };
    return `${section('🏷️ Branding', `<div class="form-grid">${field('App name', txt('appName', s.appName), 'Browser title / login page')}${field('Brand (sidebar)', txt('brand', s.brand))}${field('Tagline', txt('tagline', s.tagline))}${field('Footer product name', txt('footerText', s.footerText || s.appName || 'First Forward Dashboard'), 'Copyright me ye naam dikhega')}${field('Developer credit', txt('developerName', s.developerName || 'Tarun Kumawat'), 'Login aur site footer par credit')}${field('Show site footer', check('showFooter', s.showFooter !== false, 'Footer visible on dashboard'))}</div>${saveBar('brand')}`)}
      ${section('🖼️ Images', `${img('logo', 'Logo', 'Sidebar + login page (square works best, PNG with transparency). Upload ke baad selected size par auto-resize hota hai.', 512)}${img('loginImage', 'Login / hero image', 'Left side of the login page (landscape). Upload ke baad selected size par auto-resize hoti hai.', 1600)}<div class="img-field pwa-icon-admin-card"><div class="img-preview logo pwa-icon-preview">${s.pwaIcon512 ? `<img src="${esc(s.pwaIcon512)}" alt="PWA icon">` : '<span class="dim">Default PWA icon</span>'}</div><div><b>📱 PWA App Icon — All</b><small class="dim">Upload a square image. PWA 64×64, 192×192 and 512×512 icons are generated from it automatically. The installed app, the browser favicon and the PWA manifest will use this icon.</small><small class="dim img-info">${s.pwaIcon512 ? `Saved: ${imgSizeInfo(s.pwaIcon512)}` : ''}</small><div class="btn-row"><label class="btn small">📤 Change PWA Icon<input type="file" accept="image/*" hidden data-pwa-icon></label>${s.pwaIcon512 ? '<button class="btn small" data-pwa-icon-clear>✕ Default icon</button>' : ''}</div></div></div><p class="dim small">The logo and the PWA icon are separate. Changing the PWA icon updates the installed app icon + favicon + manifest icon.</p><p class="dim small">Images are saved on the server (settings.json) — live as soon as you upload.</p>`)}
      ${section('🎨 Theme colours', `<div class="form-grid">${field('Sidebar background (top)', color('theme.sidebarBg', t.sidebarBg))}${field('Sidebar background (bottom)', color('theme.sidebarBg2', t.sidebarBg2))}${field('Sidebar text', color('theme.sidebarText', t.sidebarText))}${field('Accent', color('theme.accent', t.accent))}${field('Accent 2 (gradient)', color('theme.accent2', t.accent2))}</div><p class="dim small">The colour preview shows instantly; it is saved automatically when you finish the picker selection. You can also use the Save button.</p>${saveBar('theme')}<button class="btn small" data-reset-theme>↺ Default colours</button>`)}`;
  }
  /** 📒 Dispatch ledger — IDFC Stock Sheet (FF) + GV Stock Sheet: First/Last barcode ranges → Master Search & Barcode Checker me dispatch date/naam. */
  function ledgerSection() {
    const sl = settings.stockLedger || {};
    const defs = { ff1: { label: 'FF · IDFC Stock Sheet', layout: 'ff', tab: 'IDFC Stock Sheet' }, ff2: { label: 'FF backup copy (Sheet11)', layout: 'ff', tab: 'Sheet11' }, gv3: { label: 'GV · STOCK SHEET', layout: 'gv', tab: 'STOCK SHEET' } };
    const row = (k, title) => {
      const v = Object.assign({}, defs[k], sl[k] || {});
      return `<tr><td><b>${esc(title)}</b><br><label class="check"><input type="checkbox" data-path="stockLedger.${k}.enabled" ${v.enabled !== false ? 'checked' : ''}> On</label>
        <input type="hidden" data-path="stockLedger.${k}.layout" value="${v.layout === 'gv' ? 'gv' : 'ff'}"><input type="hidden" data-path="stockLedger.${k}.label" value="${esc(v.label || '')}"></td>
        <td><input class="input mono" data-path="stockLedger.${k}.sheetId" value="${esc(v.sheetId || '')}" placeholder="Sheet link ya ID"></td>
        <td><input class="input" data-ldg-tab="${k}" data-path="stockLedger.${k}.tab" value="${esc(v.tab || '')}" placeholder="Tab name (jaise STOCK SHEET)"></td>
        <td><input class="input mono" data-ldg-gid="${k}" data-path="stockLedger.${k}.gid" value="${esc(v.gid || '')}" placeholder="gid (optional)" style="width:110px"></td></tr>`;
    };
    return section('📒 Dispatch sheet · FF + GV', `<p class="dim small">Master Search ka <b>Last dispatch</b>, Barcode Checker and the Home <b>Dispatched · still in office stock</b> box in sheets ke <b>First / Last barcode</b> run from the range. The FF and GV <b>alag sheet link + tab name</b> enter. Every sheet <b>"Anyone with the link: Viewer"</b> must have. FF layout: <i>Date · Agent · ID · Class · Qty · First · Last…</i> · GV layout: <i>Date · ID · Agent · Mobile · Class · Qty · First · Last…</i></p>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Dispatch sheet</th><th>Sheet link / ID</th><th>Tab name</th><th>gid</th></tr></thead><tbody>${row('ff1', 'FF dispatch sheet')}${row('gv3', 'GV dispatch sheet')}${row('ff2', 'FF backup (copy)')}</tbody></table></div>
      <p class="dim small">When the tab name is changed the gid is cleared automatically (the sheet is found by tab name). <b>FF dispatch sheet</b> abhi <b>Off</b> because that file is private (Google 401) — Share → "Anyone with the link: Viewer" and turn it On. Until then <b>FF backup</b> (data comes from its public copy; once the FF sheet is On you can turn the backup Off. Save → <b>Test</b> dabao.</p>${saveBar('stockLedger')}<div class="btn-row" style="margin-top:8px"><button class="btn small" id="ldg-test">🧪 Test sources</button></div><div id="ldg-test-out" class="small" style="margin-top:6px"></div>`);
  }
  /** 🆕 Agent master (Sheet4) — New IDs page isse EIR ke agents compare karta hai. */
  function complaintsSection() {
    return section('📨 Agents Complaints Summary', `<p class="dim small">Gmail refresh interval, mail subjects, TAT and the <b>📧 mail alerts</b> (per TL / agent, instant + reminders) are now managed on the page itself: <a class="btn small" href="#/complaints">Open Agents Complaints Summary → ⚙ Settings & Mail alerts</a></p>`);
  }
  function agentRegistrySection() {
    const ar = Object.assign({ enabled: true, idCol: 'A', legacyCol: 'B', nameCol: 'C', tlIdCol: 'D', tlNameCol: 'E', assistCol: 'M' }, settings.agentRegistry || {});
    const col = (path, v, ph) => txt(path, v || '', `class="input mono" maxlength="3" placeholder="${ph}"`);
    return section('🆕 Agent master (Sheet4) · New IDs · ID aliases', `<p class="dim small">This sheet drives two things: <b>Management → New IDs</b> (EIR agents missing from the sheet) and <b>ID aliases</b> — type an <b>Assistant ID</b> or <b>Agent ID</b> in any search box and the site opens that agent's data (converted to the New Agent ID). The sheet must be "Anyone with the link: Viewer". Pick the sheet, the tab (gid <i>or</i> tab name) and the columns below, then Save → Sync now.</p>
      <div class="form-grid">${field('Sheet link / ID', txt('agentRegistry.sheetId', ar.sheetId || '', 'class="input mono" placeholder="Sheet link or ID"'))}${field('Tab gid', txt('agentRegistry.gid', ar.gid || '', 'class="input mono" placeholder="gid"'), 'From the URL: gid=…')}${field('Tab name (optional)', txt('agentRegistry.tab', ar.tab || '', 'class="input" placeholder="e.g. Sheet4"'), 'Used only when gid is empty')}${field('New Agent ID column', col('agentRegistry.idCol', ar.idCol || 'A', 'A'), 'Matched with EIR col J (default A)')}${field('Agent ID column', col('agentRegistry.legacyCol', ar.legacyCol, 'B'), 'Searchable alias (default B)')}${field('Assistant ID column', col('agentRegistry.assistCol', ar.assistCol || 'M', 'M'), 'Searchable alias (default M)')}${field('Name column', col('agentRegistry.nameCol', ar.nameCol || 'C', 'C'))}${field('TL ID column', col('agentRegistry.tlIdCol', ar.tlIdCol || 'D', 'D'))}${field('TL Name column', col('agentRegistry.tlNameCol', ar.tlNameCol || 'E', 'E'))}</div>
      <label class="check"><input type="checkbox" data-path="agentRegistry.enabled" ${ar.enabled !== false ? 'checked' : ''}> New IDs tracking ON</label>${saveBar('agentRegistry')}
      <div class="btn-row" style="margin-top:8px"><button class="btn small" id="ar-sync" type="button">🔄 Sync now (read sheet)</button></div><div id="ar-sync-out" class="small" style="margin-top:6px"></div>`);
  }
  function dataTab() {
    const s = settings, fc = s.ffCommission || {}, sm = s.stockMovement || {}, cs = s.commissionSlabs || defaults.commissionSlabs || {};
    const gvcr = s.gvCommissionRates || (defaults && defaults.gvCommissionRates) || {};
    const gvPersonalClasses = ['VC4', 'VC20', 'VC5', 'VC6', 'VC7', 'VC12'];
    const standardSlabs = [{ min: 1, max: 50, rate: '' }, { min: 51, max: 100, rate: '' }, { min: 101, max: 150, rate: '' }, { min: 151, max: 250, rate: '' }, { min: 251, max: null, rate: '' }];
    const slabEditor = (channel, label) => { const slabs = (cs.channels && cs.channels[channel]) || standardSlabs; return `<div class="card compact-card"><div class="card-head"><h3>${label}</h3><span class="dim small">₹ per tag</span></div><div class="table-wrap"><table class="tbl compact"><thead><tr><th>Agent issuance slab</th><th>Commission per tag (₹)</th></tr></thead><tbody>${standardSlabs.map((band, i) => { const saved = slabs[i] || band; return `<tr><td><b>${band.max === null ? `${band.min}+` : `${band.min}–${band.max}`}</b></td><td><input class="input mono" inputmode="decimal" data-path="commissionSlabs.channels.${channel}.${i}.rate" value="${esc(saved.rate ?? '')}" placeholder="Set ₹ / tag"></td></tr>`; }).join('')}</tbody></table></div></div>`; };
    const eirAutoBlock = (st) => {
      const last = st.eirAuto && st.eirAuto.at ? `Last auto-update: ${esc(new Date(st.eirAuto.at).toLocaleString())} — ${Object.entries(st.eirAuto.changed || {}).map(([k, v]) => `${esc(k)} ${esc(v[0] || '–')}→${esc(v[1])}`).join(', ') || 'no change'}` : 'No auto-update has been needed yet.';
      return `<div class="eir-auto" style="margin-top:10px">${check('eirAutoColumns', st.eirAutoColumns !== false, 'Auto-detect EIR columns from the sheet header row (checked every 10 min; letters above update by themselves)')}
        <div class="dim small" id="eir-auto-status">${last}</div><button type="button" class="btn small" id="eir-detect">🔎 Detect columns now</button></div>`;
    };
    const letters = (obj, keys, prefix) => `<div class="letter-grid">${keys.map((k) => `<label><small>${k}</small><input class="input mono" data-path="${prefix}.${k}" value="${esc(obj[k] ?? '')}"></label>`).join('')}</div>`;
    return `${section('📄 Google Sheet', `<div class="form-grid">${field('Sheet ID', txt('sheetId', s.sheetId, 'class="input mono"'), 'docs.google.com/spreadsheets/d/<b>ID</b>/edit — the sheet must be "Anyone with the link can view"')}${field('EIR tab name', txt('eirSheet', s.eirSheet))}${field('StockDataa tab name', txt('stockSheet', s.stockSheet))}${field('StockDataa gid (optional)', txt('stockGid', s.stockGid))}${field('REPORT gid', txt('reportGid', s.reportGid), 'Google URL me #gid=… (REPORT tab)')}${field('Server cache (seconds)', numI('cacheSeconds', s.cacheSeconds, 'min="0"'), 'On browser reload the server cached data is used for this long; the ↻ button always fetches fresh')}</div>
        <div class="form-grid">${field('Excluded TL names (not real TLs)', `<input class="input" data-path="excludeTls" data-list value="${esc((s.excludeTls || []).join(', '))}">`, 'Comma separated. These names will not appear in any TL list / ranking (e.g. APS = direct agents)')}${field('GV master ID', txt('eir.gvMasterId', s.eir.gvMasterId))}${field('GV channel TL name', txt('eir.gvChannelTl', s.eir.gvChannelTl))}</div>
        <h4 style="margin:14px 0 8px">₹ FF REPORT commission column settings <span class="dim small">(optional · admin configurable)</span></h4><p class="dim small">Yahan REPORT sheet ke commission source ka <b>column letter</b> (jaise <b>BZ</b>) <b>ya heading ka naam</b> (jaise <b>Commission Rate</b>) — both work. When you enter a name the dashboard looks for that name in the REPORT headings (upper/lower case and extra spaces are ignored). Refresh Commission Intelligence after saving.</p><div class="form-grid">${field('Commission rate column / heading', txt('ffCommission.rateCol', fc.rateCol || '', 'placeholder="e.g. BZ ya Commission Rate" maxlength="60"'), 'Rate / percentage / per-tag rate ka REPORT column — letter ya heading ka naam')}${field('Earned commission column / heading', txt('ffCommission.earnedCol', fc.earnedCol || '', 'placeholder="e.g. CA ya Earned Commission" maxlength="60"'), 'Actual earned / payout amount ka column — rate se alag (letter ya naam)')}${field('Agent category column / heading', txt('ffCommission.categoryCol', fc.categoryCol || '', 'placeholder="optional" maxlength="60"'), 'Direct/TL se extra sheet category ho to uska column')}${field('Commission date column / heading', txt('ffCommission.dateCol', fc.dateCol || '', 'placeholder="optional" maxlength="60"'), 'Date/period column, Today / 7 / 15 / 30 day filters ke liye')}</div><p class="dim small">If left blank the headings are auto-detected (as soon as a heading like commission / comm. / payout / earning / incentive / ₹ is found the dashboard picks it up). Whichever heading the app is using is <b>Commission Intelligence → 🔍 REPORT commission column finder</b> shown in the table with its letter — you can also set it from there in one click. A missing commission is never calculated from a guessed rate.</p><div class="btn-row"><span class="dim small">These columns are used in the commission section of every agent profile.</span></div>`)}
      ${ledgerSection()}
      ${agentRegistrySection()}
      ${complaintsSection()}
      ${section('🧾 FF payout sheet · class rates + penalties', `<p class="dim small">FF Google Sheet ki <b>payout</b> the tab that lists the commission rate and penalty of every class (e.g. how much for VC4, VC20, VC5+, and the wrong VRN penalty). The Commission Intelligence page uses this <b>expected commission</b> calculates — class-wise counts × rate − penalties (no average). The tab name/columns are auto-detected; if wrong, set them here.</p><div class="form-grid">${field('Payout tab name', txt('ffPayout.sheet', (s.ffPayout || {}).sheet ?? 'payout'), 'FF spreadsheet me exact tab naam (default: payout)')}${field('Payout tab gid (optional)', txt('ffPayout.gid', (s.ffPayout || {}).gid || ''))}${field('Particulars column (optional)', txt('ffPayout.labelCol', (s.ffPayout || {}).labelCol || '', 'placeholder="auto" maxlength="40"'))}${field('Class column (optional)', txt('ffPayout.classCol', (s.ffPayout || {}).classCol || '', 'placeholder="auto" maxlength="40"'))}${field('Commission rate column (optional)', txt('ffPayout.rateCol', (s.ffPayout || {}).rateCol || '', 'placeholder="auto" maxlength="40"'))}${field('Penalty column (optional)', txt('ffPayout.penaltyCol', (s.ffPayout || {}).penaltyCol || '', 'placeholder="auto" maxlength="40"'))}</div><div class="btn-row"><span class="dim small">Expected commission = class-wise counts × inhi rates − penalties.</span></div>${saveBar('ffPayout')}`)}
      ${section('💸 Commission slabs · FF + GV', `<p class="dim small">Har channel ke liye ₹ per tag set karein. Slab agent ke selected-period total issuance par apply hoga. <b>Agent tier</b>: total count jis slab me aaye, us rate ko period ke sab tags par lagaye. <b>Marginal</b>: each band rate applies only to the tags of that band. To see the difference from the actual sheet commission, set the rates and Enable.</p><label class="check"><input type="checkbox" data-path="commissionSlabs.enabled" ${cs.enabled === true ? 'checked' : ''}> <b>Enable slab expected-vs-actual comparison</b></label><div class="form-grid"><label class="fld"><span>Slab calculation model</span><select class="input" data-path="commissionSlabs.model"><option value="agentTier" ${(cs.model || 'agentTier') === 'agentTier' ? 'selected' : ''}>Agent tier · one rate × all tags</option><option value="marginal" ${cs.model === 'marginal' ? 'selected' : ''}>Marginal · rate per band</option></select></label></div><div class="split-cards">${slabEditor('ff', 'First Forward')}${slabEditor('gv', 'GV Partner')}</div><p class="dim small">Bands: 1–50 · 51–100 · 101–150 · 151–250 · 251+. If the ₹ rate is blank, no expected payout is built for that slab — the dashboard will not guess.</p>${saveBar('commissionSlabs')}`)}
      ${section('👤 GV personal commission · class-wise rates', `<p class="dim small">GV Commission Intelligence me <b>agent ID + exact vehicle class</b> personal commission will be shown according to. <b>VC4 default = GV Master ke current month ke commission column ki exact rate</b>; no average, cut or extra amount. You can set the official rates for the other classes here. With a blank manual rate the dashboard will not guess the payout.</p><label class="check"><input type="checkbox" data-path="gvCommissionRates.enabled" ${gvcr.enabled !== false ? 'checked' : ''}> <b>Personal commission table ON</b></label><p class="dim small">Source rule: <b>GV Master</b> select karne par row ke agent ID + class se commission value li jayegi. <b>Manual</b> select and enter ₹/tag — then the current-month tags of that class × that rate is used. The rate source is shown next to each agent.</p><div class="gv-rate-settings"><div class="gv-rate-settings-head"><span>Vehicle class</span><span>Rate source</span><span>Manual rate (₹ / tag)</span></div>${gvPersonalClasses.map((cls) => { const saved = (gvcr.classes && gvcr.classes[cls]) || {}; const source = saved.source === 'manual' ? 'manual' : (cls === 'VC4' ? 'master' : 'manual'); return `<div class="gv-rate-setting-row"><b>${cls}</b><select class="input" data-path="gvCommissionRates.classes.${cls}.source"><option value="master" ${source === 'master' ? 'selected' : ''}>GV Master · agent + class</option><option value="manual" ${source === 'manual' ? 'selected' : ''}>Manual setting</option></select><input class="input mono" type="number" min="0" step="0.0001" inputmode="decimal" data-path="gvCommissionRates.classes.${cls}.rate" value="${esc(saved.rate ?? '')}" placeholder="${source === 'master' ? 'Auto from GV Master' : 'Set ₹ / tag'}"><small class="dim">${cls === 'VC4' && source === 'master' ? 'Default: exact GV Master rate' : 'Set the official rate'}</small></div>`; }).join('')}</div>${saveBar('gvCommissionRates')}`)}
      ${section('🚨 Commission alerts &amp; dispatch thresholds', `<p class="dim small">Defaults for Commission alerts (FF Commission page) and the Dispatch Planner. Turn enable off if you do not want the alert.</p><div class="form-grid">
        <label class="check"><input type="checkbox" data-path="commissionAlerts.enabled" ${(s.commissionAlerts || {}).enabled !== false ? 'checked' : ''}> <b>Commission alerts ON</b></label>
        ${field('Rate outlier vs peer median %', numI('commissionAlerts.outlierPct', (s.commissionAlerts || {}).outlierPct !== undefined ? s.commissionAlerts.outlierPct : 25), 'Isse zyada gap par alert')}
        ${field('GV per-tag gap vs class median %', numI('commissionAlerts.gvGapPct', (s.commissionAlerts || {}).gvGapPct !== undefined ? s.commissionAlerts.gvGapPct : 40))}
        ${field('Sheet vs computed mismatch %', numI('commissionAlerts.mismatchPct', (s.commissionAlerts || {}).mismatchPct !== undefined ? s.commissionAlerts.mismatchPct : 5))}
        ${field('Mismatch minimum ₹', numI('commissionAlerts.mismatchMin', (s.commissionAlerts || {}).mismatchMin !== undefined ? s.commissionAlerts.mismatchMin : 50), 'Chhote gaps ignore')}
        ${field('Tags per box (dispatch)', numI('dispatch.tagsPerBox', (s.dispatch || {}).tagsPerBox !== undefined ? s.dispatch.tagsPerBox : 25))}
        ${field('Dispatch horizon (din)', numI('dispatch.horizon', (s.dispatch || {}).horizon !== undefined ? s.dispatch.horizon : 7), '7 / 15 / 30')}
        ${field('Minimum need (tags)', numI('dispatch.minNeed', (s.dispatch || {}).minNeed !== undefined ? s.dispatch.minNeed : 1), 'Agents with a need below this are not in the plan')}
      </div><div class="btn-row"><a class="btn small" href="#/dispatchPlan">🚚 Dispatch planner</a></div>${saveBar('commissionAlerts')}${saveBar('dispatch')}`)}
      ${section('🟩 GV Partner sheet <span class="dim">(dusra Google Sheet)</span>', `<div class="form-grid">${field('GV Sheet ID', txt('gvSheetId', s.gvSheetId, 'class="input mono"'), 'GV Partner ki sheet — "Anyone with the link can view" honi chahiye')}${field('GV Master tab', txt('gv.master.tab', (s.gv || {}).master ? s.gv.master.tab : ''), 'Issuance log tab ka exact naam')}${field('GV Master gid (optional)', txt('gv.master.gid', (s.gv || {}).master ? s.gv.master.gid : ''))}${field('Tag Assignment tab', txt('gv.assignment.tab', (s.gv || {}).assignment ? s.gv.assignment.tab : ''), 'Stock tab ka exact naam')}${field('Tag Assignment allocation-date column', txt('gv.assignment.allocatedAt', (s.gv || {}).assignment ? s.gv.assignment.allocatedAt || '' : '', 'placeholder="optional · e.g. N" maxlength="3"'), 'Assignment / allocation date column for the daily duplicate-barcode review (blank = the date-based GV alert is unavailable)')}${field('GV REPORT tab', txt('gv.report.tab', (s.gv || {}).report ? s.gv.report.tab : ''))}${field('GV REPORT gid', txt('gv.report.gid', (s.gv || {}).report ? s.gv.report.gid : ''), 'Google URL me #gid=… (GV REPORT tab)')}${field('GV REPORT header row', numI('gv.report.headerRow', (s.gv || {}).report ? s.gv.report.headerRow : 4), 'GV REPORT me heading row (default 4)')}${field('GV REPORT last column', txt('gv.report.lastCol', (s.gv || {}).report ? s.gv.report.lastCol : 'BE'), 'Sabse aakhri column (default BE)')}</div>${saveBar('data')}`)}
      ${section('🔠 EIR column letters', letters(s.eir, ['tagId', 'vrn', 'cls', 'type', 'status', 'date', 'time', 'agentId', 'agentName', 'masterId', 'tlId', 'gvId', 'gvName', 'gvTl', 'tlName', 'vrnType', 'monthName', 'regNumber', 'kycMode', 'kyc', 'kyc2'], 'eir') + eirAutoBlock(s) + saveBar('eir'), 'The server reads the header row and updates the column letters itself')}
      ${section('🔠 StockDataa column letters', letters(s.stock, ['id', 'name', 'tagId', 'barcode', 'cls', 'tagType', 'bcAllocatedAt', 'agentId', 'agentName', 'agentAllocatedAt', 'tlName'], 'stock') + saveBar('stock'))}
      ${section('🔄 Stock movement ledger <span class="dim">(optional · exact inward / transfer reconciliation)</span>', `${check('stockMovement.enabled', sm.enabled === true, 'Google Sheet movement ledger connect karo')}<p class="dim small">The First Forward spreadsheet uses one unified tab. Keep one row for every real movement. Channel = <code>First Forward</code> ya <code>GV Partner</code>; Type = <code>IN</code>, <code>OUT</code>, <code>TRANSFER</code>, ya signed <code>ADJUSTMENT</code>. The dashboard will not guess an unknown type.</p><div class="form-grid">${field('Movement tab name', txt('stockMovement.sheet', sm.sheet || 'Stock Movements'), 'Main First Forward spreadsheet ke andar')}${field('Date column', txt('stockMovement.date', sm.date || 'A', 'maxlength="3"'))}${field('Channel column', txt('stockMovement.channel', sm.channel || 'B', 'maxlength="3"'))}${field('Movement type column', txt('stockMovement.type', sm.type || 'C', 'maxlength="3"'))}${field('Quantity column', txt('stockMovement.quantity', sm.quantity || 'D', 'maxlength="3"'))}${field('Vehicle class column', txt('stockMovement.cls', sm.cls || 'E', 'maxlength="3"'))}${field('From column', txt('stockMovement.from', sm.from || 'F', 'maxlength="3"'))}${field('To column', txt('stockMovement.to', sm.to || 'G', 'maxlength="3"'))}${field('Reference column', txt('stockMovement.reference', sm.reference || 'H', 'maxlength="3"'))}${field('Note column', txt('stockMovement.note', sm.note || 'I', 'maxlength="3"'))}</div><div class="btn-row"><button class="btn small" id="movement-template">⬇ Movement CSV template</button><a class="btn small" href="#/stock">Open stock page</a></div>${saveBar('stockMovement')}`)}
      ${section('📥 Bulk CSV tool <span class="dim">(To paste rows into Google Sheet)</span>', `<p class="dim small">Upload a CSV file → view the preview → <b>📋 Copy for Google Sheets</b> press → select in Google Sheet and paste with Ctrl+V. If it is an Excel (.xlsx) file, first in Excel <b>File → Save As → CSV</b> bring it. The data is parsed only in your browser — the dashboard itself writes nothing to the sheet.</p>
        <div class="btn-row"><label class="btn small primary">📤 CSV upload<input type="file" accept=".csv,.txt,text/csv,text/plain" id="bulk-file" hidden></label><button class="btn small" id="bulk-copy" disabled>📋 Copy for Google Sheets</button><button class="btn small" id="bulk-dl" disabled>⬇ CSV download</button><button class="btn small" id="bulk-template">⬇ StockDataa template</button><button class="btn small" id="bulk-clear" disabled>✕ Clear</button><span class="dim small" id="bulk-info"></span></div>
        <div id="bulk-preview" style="margin-top:10px"></div>`)}`;
  }

  // ---- bulk CSV parsing (RFC-4180-ish: quotes, commas, newlines) ----
  let bulkRows = null;
  function parseCsv(text) {
    const rows = []; let row = [], cell = '', inQ = false;
    const src = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < src.length; i++) {
      const ch = src[i];
      if (inQ) {
        if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
        else cell += ch;
      } else if (ch === '"' && cell === '') inQ = true;
      else if (ch === ',') { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && src[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); if (row.length > 1 || row[0] !== '') rows.push(row); }
    return rows;
  }
  function csvEscape(v) { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }
  function renderBulkPreview() {
    const box = U.$('#bulk-preview'); const info = U.$('#bulk-info');
    if (!box) return;
    const has = bulkRows && bulkRows.length;
    U.$('#bulk-copy').disabled = !has; U.$('#bulk-dl').disabled = !has; U.$('#bulk-clear').disabled = !has;
    if (!has) { box.innerHTML = ''; if (info) info.textContent = ''; return; }
    const cols = Math.max(...bulkRows.slice(0, 50).map((r) => r.length));
    if (info) info.textContent = `${bulkRows.length} rows · ${cols} columns`;
    const head = bulkRows[0].map((h) => `<th>${esc(h)}</th>`).join('') + (cols > bulkRows[0].length ? `<th colspan="${cols - bulkRows[0].length}"></th>` : '');
    box.innerHTML = `<div class="table-wrap tall"><table class="tbl compact sticky-first"><thead><tr>${head}</tr></thead><tbody>${bulkRows.slice(1, 51).map((r) => `<tr>${Array.from({ length: cols }, (_, i) => `<td>${esc(r[i] !== undefined ? r[i] : '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${bulkRows.length > 51 ? `<p class="dim small">Preview me pehli 50 rows — copy/download me poori ${bulkRows.length} rows jayengi.</p>` : ''}`;
  }
  // 🧍 Direct Agents & TLs — ek hi rule poore site par (FF: TL Name APS · GV: TL ID + TL Name blank).
  function directTab() {
    const s = settings || {};
    const d = Object.assign({}, (FF.config && FF.config.direct) || {}, s.direct || {});
    const on = (v, def) => (v === undefined ? def : v !== false);
    const placeholders = (s.directPlaceholderTls && s.directPlaceholderTls.length ? s.directPlaceholderTls : (FF.config.directPlaceholderTls || []));
    return `${section('🧍 Direct Agents & TLs <span class="dim">· ek hi rule poore site par</span>', `
      <p class="dim small">Direct agent = with no real TL. Yahi rule <b>har page</b> applies on — GV Stock Report (dispatch filter), the Dispatch Planner “Direct pool”, the Performance TL dropdown (🚫 option), the Stock page direct chip, the separate hub of Team Network, Master search and <a href="#/directAgents">🧍 Direct Agents page</a>. Direct agents never appear in the TL ranking/table and (by default) no stock is dispatched to them.</p>
      <div class="direct-rule-grid">
        <div class="direct-rule-card"><div class="direct-rule-head"><span>🟦</span><b>First Forward</b><small>TL Name rule</small></div>
          <p>Jinke <b>TL Name</b> are in the list below → <b>Direct Agent (APS)</b>.</p>
          ${field('FF direct TL names', `<input class="input" data-path="direct.ffTlNames" data-list value="${esc((d.ffTlNames || ['APS']).join(', '))}">`, 'Comma separated · default APS')}
        </div>
        <div class="direct-rule-card"><div class="direct-rule-head"><span>🟩</span><b>GV Partner</b><small>TL ID + TL Name rule</small></div>
          <p>Jinke <b>TL ID and TL Name are both empty</b> → <b>Direct Agent (no TL)</b>.</p>
          ${check('direct.gvNoTl', on(d.gvNoTl, true), 'TL ID + TL Name dono blank = direct')}
          ${check('direct.gvSelfSupervised', on(d.gvSelfSupervised, true), 'Agent is their own supervisor (self) = direct')}
        </div>
      </div>
      <div class="form-grid">${field('FF label', txt('direct.labelFf', d.labelFf || 'Direct Agent (APS)'))}${field('GV label', txt('direct.labelGv', d.labelGv || 'Direct Agent (no TL)'))}</div>
      <div class="form-grid"><label class="check"><input type="checkbox" data-path="direct.enabled" ${on(d.enabled, true) ? 'checked' : ''}> <b>Rule ON</b></label>${check('direct.hideFromTlViews', on(d.hideFromTlViews, true), 'Remove from TL lists / rankings / TL tables')}${check('direct.dispatchExempt', on(d.dispatchExempt, true), 'Stock dispatch exempt (planner me alag “Direct pool”)')}</div>
      ${field('Placeholder TL names (never a real TL)', `<input class="input" data-path="directPlaceholderTls" data-list value="${esc(placeholders.join(', '))}">`, 'Comma separated — Direct, No TL, Unassigned… These stay outside the TL list in every channel')}
      <div class="btn-row"><a class="btn small" href="#/directAgents">🧍 Direct agents list →</a><a class="btn small" href="#/gvStockReport?view=dispatch">📋 GV dispatch view →</a><a class="btn small" href="#/dispatchPlan">🚚 Dispatch planner →</a><a class="btn small" href="#/performance?view=alerts">🏆 FF dispatch alerts →</a></div>
      ${saveBar('direct')}`)}
      ${section('🟩 GV · TLs that are really direct agents', `<p class="dim small">Add a TL here → that TL and <b>all agents under it</b> count as <b>Direct</b> on every page (Home, Performance, Direct agents, GV stock report, Dispatch planner, Master search, reports, downloads, robot / Telegram). Matched by <b>TL ID</b>, so a name change in the sheet doesn't break it. Total GV tags don't change.</p><div id="gvf-box"><div class="dim small">Loading GV TLs…</div></div>`)}
      ${section('🔍 Live preview <span class="dim">· who becomes direct under this rule</span>', `<div id="dir-preview"><div class="dim small">Building the preview…</div></div>`)}`;
  }
  // 🟩 GV TLs that are really direct agents — search + chips + suggestions + impact, own save (direct.gvFakeTls).
  async function fillGvFake(body) {
    const box = U.$('#gvf-box', body);
    if (!box) return;
    const C = FF.config;
    const saved = () => (((settings || {}).direct || {}).gvFakeTls || (C.direct || {}).gvFakeTls || []).map((x) => ({ id: String(x.id || '').trim(), name: String(x.name || '').trim() }));
    const st = { list: saved(), q: '', all: false };
    let rep = [];
    try { rep = (FF.gv && FF.gv.need) ? (await FF.gv.need('report')) || [] : []; } catch (err) { rep = []; }
    if (!box.isConnected) return;
    const up = (v) => String(v || '').trim().toUpperCase();
    const plain = (r) => ({ agentId: r.agentId, agentName: r.agentName, tlId: r.tlId, supervisorId: r.supervisorId, tlName: r.tlName, channel: 'GV Partner' });
    // Baseline = rule ke bina (fake list khaali) — sirf is preview ke liye, turant wapas.
    const d0 = C.direct || (C.direct = {});
    const keep = d0.gvFakeTls;
    let base;
    try { d0.gvFakeTls = []; base = rep.map((r) => C.isDirectAgent(plain(r), 'gv')); } finally { d0.gvFakeTls = keep; }
    const tlKey = (r) => up(r.tlId) || `N:${up(r.tlName)}`;
    const tls = new Map();
    rep.forEach((r, i) => {
      const name = String(r.tlName || '').trim(), id = String(r.tlId || '').trim();
      if (!name && !id) return;
      if (base[i]) return;                         // already direct by the other rules
      const k = tlKey(r);
      const o = tls.get(k) || { id, name: name || `TL ${id}`, a: 0, m: 0, ags: [] };
      o.a++; o.m += Number(r.curTotal) || 0; if (o.ags.length < 3) o.ags.push(r.agentName || r.agentId);
      tls.set(k, o);
    });
    const allTls = [...tls.values()].sort((a, b) => a.name.localeCompare(b.name));
    const inList = (o, list) => list.some((x) => (x.id && up(x.id) === up(o.id)) || (!x.id && up(x.name) === up(o.name)));
    const hit = (r, list) => list.some((x) => (x.id ? (up(x.id) === up(r.tlId) || up(x.id) === up(r.agentId)) : (x.name && up(x.name) === up(r.tlName))));
    const statOf = (x) => allTls.find((o) => (x.id && up(o.id) === up(x.id)) || (!x.id && up(o.name) === up(x.name)));
    const count = (list) => {
      let dir = 0, mtd = 0; const real = new Set();
      rep.forEach((r, i) => {
        const f = !base[i] && hit(r, list);
        if (base[i] || f) dir++; else real.add(tlKey(r));
        if (f) mtd += Number(r.curTotal) || 0;
      });
      return { dir, tls: real.size, mtd };
    };
    const now = count(saved());
    const paint = () => {
      const q = st.q.trim().toUpperCase();
      const found = q ? allTls.filter((o) => up(o.name).includes(q) || up(o.id).includes(q)).slice(0, 8) : [];
      const sug = allTls.filter((o) => o.a === 1 && !inList(o, st.list)).sort((a, b) => b.m - a.m);
      const sugShown = st.all ? sug : sug.slice(0, 10);
      const after = count(st.list);
      const changed = JSON.stringify(st.list) !== JSON.stringify(saved());
      const one = allTls.filter((o) => o.a === 1).length, le3 = allTls.filter((o) => o.a <= 3).length;
      const addBtn = (o) => inList(o, st.list) ? '<span class="gvf-ok">✓ Added</span>' : `<button class="btn small" type="button" data-gvf-add="${esc(o.id || '')}" data-gvf-name="${esc(o.name)}">+ Add</button>`;
      box.innerHTML = `
        <label class="gvf-lab" for="gvf-q">Add GV TL <span class="dim">· search by name or TL ID · add many</span></label>
        <input id="gvf-q" class="input" autocomplete="off" placeholder="Type a TL name or ID (APS…)" value="${esc(st.q)}">
        ${q ? `<div class="gvf-drop">${found.length ? `<div class="gvf-row head"><span>TL name</span><span>TL ID</span><span class="num">Agents</span><span class="num">MTD tags</span><span></span></div>${found.map((o) => `<div class="gvf-row"><b>${esc(o.name)}</b><span class="mono dim">${esc(o.id || '—')}</span><span class="num">${U.fmt(o.a)}</span><span class="num">${U.fmt(o.m)}</span><span class="num">${addBtn(o)}</span></div>`).join('')}` : '<div class="dim small" style="padding:10px 12px">No GV TL matches.</div>'}</div>` : ''}
        <div class="gvf-lab">Added (${st.list.length})</div>
        <div class="gvf-chips">${st.list.length ? st.list.map((x, i) => { const s = statOf(x); return `<span class="gvf-chip"><b>${esc(x.name || x.id)}</b>${x.id ? `<span class="mono">${esc(x.id)}</span>` : ''}<span class="gvf-chip-n">· ${s ? `${U.fmt(s.a)} agent${s.a === 1 ? '' : 's'} · ${U.fmt(s.m)} MTD` : 'not in current GV data'}</span><button type="button" aria-label="Remove" data-gvf-del="${i}">×</button></span>`; }).join('') : '<span class="dim small">No TL added yet — every GV TL counts as a real TL.</span>'}</div>
        <div class="gvf-sug">
          <div class="gvf-sug-head"><b>💡 Suggested · GV TLs with only 1 agent</b><span class="dim small">${U.fmt(one)} of ${U.fmt(allTls.length)} GV TLs have only 1 agent · ${U.fmt(le3)} have 3 or fewer</span></div>
          ${sugShown.length ? `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>TL name</th><th>TL ID</th><th>Agent under TL</th><th class="num">MTD tags</th><th></th></tr></thead><tbody>${sugShown.map((o) => `<tr><td><b>${esc(o.name)}</b></td><td class="mono dim">${esc(o.id || '—')}</td><td>${esc(o.ags.join(', '))}</td><td class="num">${U.fmt(o.m)}</td><td class="num">${addBtn(o)}</td></tr>`).join('')}</tbody></table></div>` : '<div class="dim small">No more 1-agent TLs.</div>'}
          ${sug.length > 10 ? `<button class="btn small" type="button" data-gvf-all>${st.all ? 'Show fewer' : `Show all ${U.fmt(sug.length)}`}</button>` : ''}
          <div class="dim small">Only a suggestion — nothing is added by itself.</div>
        </div>
        <div class="gvf-lab">🔍 Impact before you save</div>
        <div class="gvf-kpis">
          <div><small>GV real TLs</small><b>${U.fmt(now.tls)} → <span class="gvf-b">${U.fmt(after.tls)}</span></b></div>
          <div><small>GV direct agents</small><b>${U.fmt(now.dir)} → <span class="gvf-g">${U.fmt(after.dir)}</span></b></div>
          <div><small>MTD tags counted as Direct</small><b>${U.fmt(after.mtd)}</b></div>
          <div><small>Total GV tags</small><b>No change</b></div>
        </div>
        <div class="save-bar"><button class="btn primary" type="button" data-gvf-save ${changed ? '' : 'disabled'}>💾 Save rule</button>${changed ? '<button class="btn" type="button" data-gvf-reset>Cancel</button>' : ''}<span class="dim small" id="save-msg-gvf">${changed ? 'Unsaved changes' : 'Remove a chip any time → that TL is a real TL again.'}</span></div>`;
    };
    paint();
    box.addEventListener('input', (e) => {
      if (e.target.id !== 'gvf-q') return;
      st.q = e.target.value; const pos = e.target.selectionStart;
      paint(); const inp = U.$('#gvf-q', box); if (inp) { inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (err) { /* ignore */ } }
    });
    box.addEventListener('click', (e) => {
      const add = e.target.closest('[data-gvf-add]'), del = e.target.closest('[data-gvf-del]');
      if (add) { const x = { id: add.dataset.gvfAdd || '', name: add.dataset.gvfName || '' }; if (!inList(x, st.list)) st.list.push(x); paint(); return; }
      if (del) { st.list.splice(Number(del.dataset.gvfDel), 1); paint(); return; }
      if (e.target.closest('[data-gvf-all]')) { st.all = !st.all; paint(); return; }
      if (e.target.closest('[data-gvf-reset]')) { st.list = saved(); paint(); return; }
      const sv = e.target.closest('[data-gvf-save]');
      if (sv) {
        const list = st.list.map((x) => ({ id: x.id, name: x.name }));
        U.withButtonBusy(sv, async () => {
          const ok = await save({ direct: { gvFakeTls: list } }, U.$('#save-msg-gvf', box), { reload: true });
          if (ok !== false) { st.list = list.slice(); paint(); }
        }, 'Saving…');
      }
    });
  }
  async function fillDirectPreview(body) {
    const box = U.$('#dir-preview', body);
    if (!box) return;
    const rows = [];
    try {
      if (FF.pages.performance && FF.pages.performance.ensureLoaded) await FF.pages.performance.ensureLoaded();
      const ff = (FF.pages.performance.agents && FF.pages.performance.agents()) || [];
      const directFf = ff.filter((a) => FF.config.isDirectAgent(a, 'ff'));
      rows.push(`<tr><td>🟦 First Forward <small class="dim">REPORT</small></td><td class="num"><b>${U.fmt(ff.length)}</b></td><td class="num"><b>${U.fmt(directFf.length)}</b></td><td class="small">${directFf.slice(0, 8).map((a) => esc(a.name)).join(', ') || '<span class="dim">—</span>'}</td></tr>`);
    } catch (err) { /* FF data optional */ }
    try {
      if (FF.gv && FF.gv.need) {
        const rep = await FF.gv.need('report');
        const directGv = (rep || []).filter((r) => FF.config.isDirectAgent(r, 'gv'));
        rows.push(`<tr><td>🟩 GV Partner <small class="dim">GV REPORT</small></td><td class="num"><b>${U.fmt((rep || []).length)}</b></td><td class="num"><b>${U.fmt(directGv.length)}</b></td><td class="small">${directGv.slice(0, 8).map((r) => esc(r.agentName)).join(', ') || '<span class="dim">—</span>'}</td></tr>`);
      }
    } catch (err) { /* GV data optional */ }
    if (!box.isConnected) return;
    box.innerHTML = rows.length
      ? `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Channel</th><th class="num">Total agents</th><th class="num">🚫 Direct</th><th>Examples</th></tr></thead><tbody>${rows.join('')}</tbody></table></div><p class="dim small">These numbers are live from the currently loaded data. After saving the rule, every page (dispatch, TL lists, search) runs on the new rule.</p>`
      : '<div class="dim small">Data did not load — this preview will fill after login.</div>';
  }
  function stockMapAlertSection() {
    const s = settings;
    return section('🗺️ Stock mapping · Office stock warning', `<p class="dim small">Home page ke <b>Stock mapping</b> me <b>Office stock</b> (not mapped to any ID) set the class-wise limit of. If the Office stock of a class exceeds the limit <b>kam</b> the warning stays at the very top of Home. Empty = no alert for that class.</p><div class="form-grid">
        <label class="check"><input type="checkbox" data-path="stockMapAlert.enabled" ${(settings.stockMapAlert || {}).enabled !== false ? 'checked' : ''}> <b>Office stock warning ON</b></label>
        ${[['VC4', 'Car / Jeep / Van'], ['VC5', 'Light Commercial'], ['VC6', 'Three Axle Commercial'], ['VC7', 'Bus / Truck'], ['VC12', '4 to 6 axle'], ['VC16', 'Heavy Construction'], ['VC20', 'Light Goods']].map(([c, n]) => field(`${c} · ${n} — minimum Office stock`, numI(`stockMapAlert.limits.${c}`, ((settings.stockMapAlert || {}).limits || {})[c], 'min="0" placeholder="no alert"'))).join('')}
      </div>${saveBar('stockMapAlert')}`);
  }
  const KPI_COLOR_CARDS = [['g1', 'Month total (MTD)', '#2563eb', '#0ea5e9'], ['g9', 'Last day', '#14b8a6', '#22c55e'], ['g3', 'VC4', '#0ea5e9', '#2563eb'], ['g8', 'VC20', '#06b6d4', '#3b82f6'], ['g6', 'VC5+', '#0ea5e9', '#0d9488'], ['g12', 'All Commercial', '#22c55e', '#84cc16'], ['g5', 'Replacement', '#10b981', '#14b8a6'], ['g7', 'Chassis', '#f97316', '#ef4444'], ['g-red', 'Wrong VRN', '#dc2626', '#991b1b'], ['g2', 'Expected in month', '#f97316', '#f43f5e'], ['g13', 'Run Rate · Per Day', '#f59e0b', '#f97316'], ['g4', 'Other card (g4)', '#f59e0b', '#f97316'], ['g10', 'Other card (g10)', '#0d9488', '#0891b2'], ['g11', 'Other card (g11)', '#3b82f6', '#06b6d4']];
  function kpiColorsSection() {
    const kc = settings.kpiColors || {};
    const rows = KPI_COLOR_CARDS.map(([k, label, a, b]) => {
      const cur = kc[k] && kc[k].a && kc[k].b ? kc[k] : { a, b };
      return `<tr data-kc="${k}" data-da="${a}" data-db="${b}"><td><b>${esc(label)}</b></td><td><input type="color" data-kc-a value="${cur.a}"></td><td><input type="color" data-kc-b value="${cur.b}"></td><td><span class="kc-prev" style="display:inline-block;width:120px;height:26px;border-radius:8px;background:linear-gradient(135deg,${cur.a},${cur.b})"></span></td><td><button class="btn small" data-kc-def>↺ Default</button></td></tr>`;
    }).join('');
    return section('🎨 KPI card colours (admin)', `<p class="dim small">Choose 2 colours (gradient) for every KPI card. <b>Save</b> it becomes the default for all users. "↺ Default" = the original colour.</p>
      <div class="table-wrap"><table class="tbl compact" id="kc-tbl"><thead><tr><th>Card</th><th>From</th><th>To</th><th>Preview</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="save-bar"><button class="btn primary" id="kc-save">💾 Save colours</button><button class="btn" id="kc-reset">↺ Reset all to original</button><span class="dim small" id="kc-msg"></span></div>`);
  }
  function vrnRulesSection() {
    const vr = settings.vrnRules || {};
    const bands = Array.isArray(vr.bands) && vr.bands.length ? vr.bands : [{ min: 11, max: 15, status: 'wrong' }, { min: 16, max: 20, status: 'chassis' }, { min: 21, max: 999, status: 'wrong' }];
    const rows = [0, 1, 2, 3, 4].map((i) => {
      const b = bands[i] || {};
      const opt = (v, l) => `<option value="${v}" ${(b.status || (i < bands.length ? 'wrong' : '')) === v ? 'selected' : ''}>${l}</option>`;
      return `<tr><td>${numI(`vrnRules.bands.${i}.min`, b.min, 'min="1" max="999" placeholder="—" style="width:90px"')}</td><td>${numI(`vrnRules.bands.${i}.max`, b.max, 'min="1" max="999" placeholder="—" style="width:90px"')}</td><td><select class="input" data-path="vrnRules.bands.${i}.status">${opt('wrong', '⚠️ Wrong VRN')}${opt('chassis', '🔧 Chassis')}${opt('valid', '✅ Valid VRN')}</select></td></tr>`;
    }).join('');
    return section('🔢 VRN length rules · GV live', `<p class="dim small">Status by VRN length (letters + numbers only; spaces / - are not counted). Home → <b>GV · Today live</b> ke <b>Chassis</b> and red <b>Wrong VRN</b> cards use this rule. A length that is in no range = a valid VRN. Leave a range empty and that row is ignored.</p>
      ${check('vrnRules.enabled', vr.enabled !== false, '<b>VRN length rules ON</b>')}
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Length from</th><th>Length to</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>${saveBar('vrnRules')}`);
  }
  function rulesTab() {
    const t = settings.thresholds || {};
    return section('📐 Thresholds & display', `<div class="form-grid">${field('Stock cover 🔴 red below (days)', numI('thresholds.coverRed', t.coverRed, 'min="0"'))}${field('Stock cover 🟠 orange below (days)', numI('thresholds.coverOrange', t.coverOrange, 'min="0"'))}${field('Stock cover 🟡 amber below (days)', numI('thresholds.coverAmber', t.coverAmber, 'min="0"'), '🟢 green above this')}${field('"Went quiet" after (inactive days)', numI('thresholds.inactiveDays', t.inactiveDays, 'min="1"'))}${field('Top N in rankings', numI('thresholds.topN', t.topN, 'min="3" max="50"'))}${field('Default rows per page', numI('pageSize', settings.pageSize, 'min="10" max="500"'))}</div>${check('allowSignup', settings.allowSignup !== false, 'Login page par "Sign up" allow karo (naye account admin approval ke baad hi chalte hain)')}${saveBar('rules')}`) + stockMapAlertSection() + vrnRulesSection() + kpiColorsSection();
  }
  // ---- 🔊 Sound & voice (Office Bell + Voice Announcer) — v3.18 ----------------------------------
  /** Naye tags ki awaaz yahan se test / configure hoti hai (topbar 🔊 menu ka hi doosra darwaza). */
  // 🤖 v3.125.123 — Robot dost (sirf admin): site par ghoomta JARVIS robot — on/off, kitni der me, sound, masti
  function mascotSection() {
    if (!A.isAdmin()) return '';
    const M = FF.mascot;
    const c = M ? M.getCfg() : { on: true, sound: false, everySec: 10, roam: true, fun: true, autoPip: true, notify: true, voice: {} };
    const opts = [[10, '10 sec'], [20, '20 sec'], [30, '30 sec'], [60, '1 min'], [120, '2 min'], [300, '5 min'], [600, '10 min']];
    const VCFG = c.voice || {};
    const VOICE_OPTS = [['br', '🌐 Browser voice (free)'], ['az:hi-IN-SwaraNeural', 'Azure · Swara (female)'], ['az:hi-IN-MadhurNeural', 'Azure · Madhur (male)'], ['az:hi-IN-AartiNeural', 'Azure · Aarti (female)'], ['az:hi-IN-ArjunNeural', 'Azure · Arjun (male)'], ['el:female', 'ElevenLabs · female'], ['el:male', 'ElevenLabs · male']];
    return section('🤖 Robot buddy (visible to the admin only)', `<p class="dim small">The JARVIS robot walks around the site, dances and on the board <b>site ki har khabar</b> announces — agents/TL growth &amp; de-growth, inactive, low stock, new data, 🔔 alerts (tag request, search, login…), ⚙️ settings / user changes (audit), who came online, the new site version. Click the robot → unique history of the last 24h.</p>
      <div class="form-grid mc-set">
        <label class="check"><input type="checkbox" data-mcs="on" ${c.on ? 'checked' : ''}> 🤖 <b>Robot ON</b></label>
        <label class="check"><input type="checkbox" data-mcs="updates" ${c.updates !== false ? 'checked' : ''}> 📣 <b>Updates ON</b> — ON: the robot keeps giving site news / updates (even repeating old ones when it has announced everything). OFF: no update, alert, briefing or notification — only the robot is shown.</label>
        <label class="fld"><span>⏱ Har update / activity ke beech</span><select class="input" data-mcs="everySec">${opts.map(([v, l]) => `<option value="${v}" ${c.everySec === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" data-mcs="sound" ${c.sound ? 'checked' : ''}> 🔊 <b>Bol kar sunao</b></label>
        <label class="check"><input type="checkbox" data-mcs="brief" ${c.brief !== false ? 'checked' : ''}> 🗞 <b>Subah ki briefing</b> — the first time the site is opened in a day the robot gives a full status once (total, run-rate, estimate, top agent, stock, alerts). The daily 🌅 Daily digest push arrives separately on the phone (Features → digest hour).</label>
        <label class="check"><input type="checkbox" data-mcs="keyOnly" ${c.keyOnly ? 'checked' : ''}> 🎚 <b>Only zaruri updates</b> — the robot announces only noteworthy things (stock, stopped agents, drops) and key numbers (total, run-rate, top); no minor news</label>
        <label class="check"><input type="checkbox" data-mcs="alerts" ${c.alerts !== false ? 'checked' : ''}> 🚨 <b>Alerts khud bataye</b> — stock about to run out, a big agent stopped, yesterday was weak (once in 2 hours)</label>
        <label class="check"><input type="checkbox" data-mcs="wake" ${c.wake === true ? 'checked' : ''}> 🎙 <b>"Hey JARVIS / Hii JARVIS" bolo</b> — the robot will answer "Hi Tarun Sir, how can I help you?" then ask anything about the site (dashboard tab open + mic permission). <b>Default OFF</b> — when ON the mic always listens (uses more battery); when OFF you can still talk by pressing the 🎙 button.</label>
        <label class="check"><input type="checkbox" data-mcs="roam" ${c.roam ? 'checked' : ''}> 🛸 <b>Idhar-udhar ghoomna</b></label>
        <label class="check"><input type="checkbox" data-mcs="fun" ${c.fun ? 'checked' : ''}> 🕺 <b>Masti</b> — dance, moonwalk, jokes (jab nayi khabar na ho)</label>
        <label class="check"><input type="checkbox" data-mcs="push" ${c.push !== false ? 'checked' : ''}> 📱 <b>Robot ki har khabar app + web notification me</b> — with the agent TL name (even when the phone app is closed; the dashboard must be open somewhere)</label>
        <label class="check"><input type="checkbox" data-mcs="notify" ${c.notify !== false ? 'checked' : ''}> 🔔 <b>When the site is closed / in the background and there is no pop-out</b> → computer ki notification me update (har 1 min max)</label>
      </div>
      <div class="mcv" style="margin:10px 0;padding:12px;border:1px solid var(--line);border-radius:14px;background:color-mix(in srgb,#2563eb 4%,transparent)">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:15px">🗣 Robot Voice</b><span class="dim small" data-mcv-st>Checking voice keys…</span></div>
        <div class="mcv-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:10px;margin:10px 0">
          <div class="mcv-card" style="border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--card,#fff)">
            <div style="display:flex;justify-content:space-between;gap:6px"><b>1 · Browser voice</b><span class="badge green">FREE · NO KEY</span></div>
            <p class="dim small" style="margin:6px 0">Voice of this phone / PC. Best in <b>Edge</b> (Swara / Madhur Online Natural).</p>
            <label class="check"><input type="radio" name="mcv-main" value="br" data-mcv-main> Use browser voice</label>
            <div class="mcv-presets" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${[['auto', '✨ Best'], ['female', '👩 Female'], ['male', '👨 Male'], ['kid', '🧒 Kid']].map(([k, l]) => `<button type="button" class="btn small ${(VCFG.preset || 'auto') === k ? '' : 'ghost'}" data-mcv-preset="${k}">${l}</button>`).join('')}</div>
            <label class="fld"><span>Exact voice (⭐ = natural)</span><select class="input" data-mcv="uri"><option value="">Preset ke hisaab se (best)</option></select></label>
            <label class="fld"><span>Browser speed <b data-mcv-rv>${Number(VCFG.rate) || 'auto'}</b></span><input type="range" min="0.7" max="1.3" step="0.05" value="${Number(VCFG.rate) || 0.96}" data-mcv="rate"></label>
            <div class="btn-row"><button type="button" class="btn small" data-mcv-test="br">▶ Test</button><span class="dim small" data-mcv-info></span></div>
          </div>
          <div class="mcv-card" data-mcv-eng="azure" style="border:2px solid #1d4ed8;border-radius:12px;padding:10px;background:var(--card,#fff)">
            <div style="display:flex;justify-content:space-between;gap:6px"><b>2 · Azure Neural</b><span class="badge blue">RECOMMENDED</span></div>
            <p class="dim small" style="margin:6px 0">Human-like Hindi voices, same on every device. Free plan: 5 lakh characters / month.</p>
            ${[['hi-IN-SwaraNeural', 'Swara', 'female · calm'], ['hi-IN-MadhurNeural', 'Madhur', 'male · warm'], ['hi-IN-AartiNeural', 'Aarti', 'female · bright'], ['hi-IN-ArjunNeural', 'Arjun', 'male · news style']].map(([id, n, d]) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:3px 0"><label class="check" style="margin:0"><input type="radio" name="mcv-main" value="az:${id}" data-mcv-main> <b>${n}</b> <span class="dim small">${d}</span></label><button type="button" class="btn small ghost" data-mcv-test="az:${id}">▶</button></div>`).join('')}
            <p class="dim small" data-mcv-need="azure" style="margin:6px 0 0"></p>
          </div>
          <div class="mcv-card" data-mcv-eng="eleven" style="border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--card,#fff)">
            <div style="display:flex;justify-content:space-between;gap:6px"><b>3 · ElevenLabs</b><span class="badge amber">MOST HUMAN</span></div>
            <p class="dim small" style="margin:6px 0">Sounds like a real person. Free plan is small (~10 min speech / month) — best for urgent alerts only.</p>
            ${[['female', 'Female', 'friendly assistant'], ['male', 'Male', 'deep, confident']].map(([id, n, d]) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:3px 0"><label class="check" style="margin:0"><input type="radio" name="mcv-main" value="el:${id}" data-mcv-main> <b>${n}</b> <span class="dim small">${d}</span></label><button type="button" class="btn small ghost" data-mcv-test="el:${id}">▶</button></div>`).join('')}
            <p class="dim small" data-mcv-need="eleven" style="margin:6px 0 0"></p>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:10px">
          <div style="border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--card,#fff)">
            <b>🎚 How it speaks</b> <span class="dim small">(Azure / ElevenLabs)</span>
            <label class="fld"><span>Speed <b data-mcv-lbl="crate">${Number(VCFG.crate) || 1}×</b></span><input type="range" min="0.7" max="1.4" step="0.05" value="${Number(VCFG.crate) || 1}" data-mcv-n="crate"></label>
            <label class="fld"><span>Pitch <b data-mcv-lbl="pitch">${Number(VCFG.pitch) || 0}</b></span><input type="range" min="-5" max="5" step="1" value="${Number(VCFG.pitch) || 0}" data-mcv-n="pitch"></label>
            <label class="fld"><span>Volume <b data-mcv-lbl="vol">${Number.isFinite(Number(VCFG.vol)) ? Number(VCFG.vol) : 100}%</b></span><input type="range" min="10" max="100" step="5" value="${Number.isFinite(Number(VCFG.vol)) ? Number(VCFG.vol) : 100}" data-mcv-n="vol"></label>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px">${[['friendly', 'Friendly'], ['news', 'News reader'], ['calm', 'Calm'], ['excited', 'Excited']].map(([k, l]) => `<button type="button" class="btn small ${(VCFG.style || 'friendly') === k ? '' : 'ghost'}" data-mcv-style="${k}">${l}</button>`).join('')}</div>
          </div>
          <div style="border:1px solid var(--line);border-radius:12px;padding:10px;background:var(--card,#fff)">
            <b>🔔 Different voice for each update</b>
            ${[['main', '📢 Normal updates (stock, EIR, new ID…)'], ['urgent', '🔴 Urgent warnings'], ['good', '🏆 Records / good news']].map(([k, l]) => `<label class="fld"><span>${l}</span><select class="input" data-mcv-map="${k}">${k === 'main' ? '' : '<option value="">Same as normal</option>'}${VOICE_OPTS.map(([v, n]) => `<option value="${v}" ${(VCFG[k] || (k === 'main' ? 'br' : '')) === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`).join('')}
            <div class="btn-row"><button type="button" class="btn small" data-mcv-act="play">▶ Play sample</button><span class="dim small">If a key is missing or its limit is over, the robot uses the browser voice.</span></div>
          </div>
        </div>
        <p class="dim small" style="margin:8px 0 0">🔑 <b>Keys:</b> create the free key yourself — Azure portal → <b>Speech</b> resource → Free F0 plan (copy Key 1 + Region), or elevenlabs.io → API keys. Then in Render → Environment add <code>AZURE_SPEECH_KEY</code>, <code>AZURE_SPEECH_REGION</code> (e.g. centralindia) and/or <code>ELEVENLABS_API_KEY</code>. Keys stay on the server; spoken lines are cached so the same line is not charged twice.</p>
      </div>
      <div class="card-sub" style="margin:8px 0;padding:10px;border:1px dashed var(--line);border-radius:10px"><b>🧩 Robot only, no window — on every tab (Claude, WhatsApp Web, Sheets…)</b><br><span class="dim small">Chrome extension lagao: <a href="./gems-robot-extension.zip?v=8" download>⬇️ gems-robot-extension.zip</a> → unzip → Chrome me <code>chrome://extensions</code> → upar <b>Developer mode</b> ON → <b>Load unpacked</b> → choose the unzipped folder. That is all — keep the dashboard tab open (it also works in the background), the robot will walk on every other tab and give updates every 30 sec. If the extension is installed, the pop-out window does not open by itself.</span></div>
      <div class="btn-row"><button type="button" class="btn small" data-mcs-act="now">▶ Show an update now</button><button type="button" class="btn small ghost" data-mcs-act="hist">🕘 24h history</button><button type="button" class="btn small ghost" data-mcs-act="clear">🗑 History saaf</button><button type="button" class="btn small ghost" data-mcs-act="brain" title="Run the server robot now and show the status">📡 Server robot check</button>${'documentPictureInPicture' in window ? '' : ''}<span class="dim small" id="mcs-msg"></span></div>`);
  }
  function bindMascot(body) {
    if (!A.isAdmin()) return;
    const ensure = async () => { if (!FF.mascot && FF.lazy && FF.lazy.inject) { try { await FF.lazy.inject('mascot'); } catch { /* ignore */ } } return FF.mascot; };
    const msg = (t) => { const m = U.$('#mcs-msg', body); if (m) m.textContent = t; };
    U.$$('[data-mcs]', body).forEach((el) => el.addEventListener('change', async () => {
      const M = await ensure(); if (!M) return msg('The robot did not load — refresh the page');
      const k = el.dataset.mcs;
      M.setCfg({ [k]: el.type === 'checkbox' ? el.checked : Number(el.value) });
      if (k === 'notify' && el.checked && 'Notification' in window && Notification.permission === 'default') { try { await Notification.requestPermission(); } catch { /* ignore */ } }
      msg('Saved ✓');
    }));
    // 🗣 awaaz — v3.125.956: browser / Azure / ElevenLabs, per-update voice, speed · pitch · volume · style
    const vbox = U.$('.mcv', body);
    if (vbox) {
      const info = U.$('[data-mcv-info]', vbox), sel = U.$('[data-mcv="uri"]', vbox), rng = U.$('[data-mcv="rate"]', vbox);
      const fill = async () => {
        const M = await ensure(); if (!M || !M.voiceList) return;
        const cur = (M.getCfg().voice || {}).uri || '';
        const L = M.voiceList();
        sel.innerHTML = '<option value="">Preset ke hisaab se (best)</option>' + L.map((v) => `<option value="${U.esc(v.uri)}" ${v.uri === cur ? 'selected' : ''}>${v.nat <= 2 ? '⭐ ' : ''}${U.esc(v.name)} (${U.esc(v.lang)})${v.gender ? ` · ${v.gender === 'male' ? '👨' : '👩'}` : ''}</option>`).join('');
        const p = M.voicePlan();
        info.textContent = L.length ? `Now: ${p.name || 'default'}${p.nat <= 1 ? ' ⭐ natural' : ''}` : 'No Hindi voice in this browser — try Edge / Chrome';
      };
      fill(); try { window.speechSynthesis.addEventListener('voiceschanged', fill); } catch { /* ignore */ }
      const setV = async (patch) => { const M = await ensure(); if (!M) return; const v = { ...(M.getCfg().voice || {}), ...patch }; M.setCfg({ voice: v }); msg('Saved ✓'); };
      const curMain = () => ((FF.mascot && FF.mascot.getCfg().voice) || {}).main || 'br';
      U.$$('[data-mcv-main]', vbox).forEach((r) => { r.checked = r.value === curMain(); r.addEventListener('change', async () => { if (!r.checked) return; await setV({ main: r.value }); const m = U.$('[data-mcv-map="main"]', vbox); if (m) m.value = r.value; const M = await ensure(); if (M) M.preview(undefined, { voiceKey: r.value }); }); });
      const st = async () => {
        const M = await ensure(); if (!M || !M.ttsStatus) return;
        const o = await M.ttsStatus(true) || {};
        const line = U.$('[data-mcv-st]', vbox);
        if (line) line.innerHTML = `Azure: ${o.azure ? `✅ connected (${U.esc(o.region || '')})` : '⚪ key not set'} · ElevenLabs: ${o.eleven ? '✅ connected' : '⚪ key not set'}${o.used ? ` · this month: Azure ${U.fmt(o.used.azureChars || 0)} / 5,00,000 chars · ElevenLabs ${U.fmt(o.used.elevenChars || 0)} chars` : ''}`;
        [['azure', o.azure, o.err && o.err.azure], ['eleven', o.eleven, o.err && o.err.eleven]].forEach(([k, ok, err]) => {
          const need = U.$(`[data-mcv-need="${k}"]`, vbox); if (need) need.innerHTML = ok ? (err ? `❗ Last error: ${U.esc(err)}` : '✅ Ready') : `🔑 Add <code>${k === 'azure' ? 'AZURE_SPEECH_KEY + AZURE_SPEECH_REGION' : 'ELEVENLABS_API_KEY'}</code> in Render to use these — until then the browser voice speaks.`;
          const card = U.$(`[data-mcv-eng="${k}"]`, vbox); if (card) card.style.opacity = ok ? '1' : '.75';
        });
      };
      st();
      U.$$('[data-mcv-test]', vbox).forEach((b) => b.addEventListener('click', async () => { const M = await ensure(); if (M) M.preview(undefined, { voiceKey: b.dataset.mcvTest }); }));
      U.$$('[data-mcv-preset]', vbox).forEach((b) => b.addEventListener('click', async () => {
        U.$$('[data-mcv-preset]', vbox).forEach((x) => x.classList.toggle('ghost', x !== b));
        await setV({ preset: b.dataset.mcvPreset, uri: '' }); fill(); const M = await ensure(); if (M) M.preview(undefined, { voiceKey: 'br' });
      }));
      sel.addEventListener('change', async () => { await setV({ uri: sel.value }); fill(); });
      rng.addEventListener('input', () => { U.$('[data-mcv-rv]', vbox).textContent = rng.value; });
      rng.addEventListener('change', () => setV({ rate: Number(rng.value) }));
      U.$$('[data-mcv-n]', vbox).forEach((r) => {
        const k = r.dataset.mcvN, lbl = U.$(`[data-mcv-lbl="${k}"]`, vbox), fmt = (v) => (k === 'crate' ? `${v}×` : k === 'vol' ? `${v}%` : v);
        r.addEventListener('input', () => { if (lbl) lbl.textContent = fmt(r.value); });
        r.addEventListener('change', () => setV({ [k]: Number(r.value) }));
      });
      U.$$('[data-mcv-style]', vbox).forEach((b) => b.addEventListener('click', async () => { U.$$('[data-mcv-style]', vbox).forEach((x) => x.classList.toggle('ghost', x !== b)); await setV({ style: b.dataset.mcvStyle }); const M = await ensure(); if (M) M.preview(); }));
      U.$$('[data-mcv-map]', vbox).forEach((s2) => s2.addEventListener('change', async () => {
        const k = s2.dataset.mcvMap; await setV({ [k]: s2.value });
        if (k === 'main') U.$$('[data-mcv-main]', vbox).forEach((r) => { r.checked = r.value === s2.value; });
        const M = await ensure(); if (M && s2.value) M.preview(undefined, { voiceKey: s2.value });
      }));
      U.$('[data-mcv-act="play"]', vbox).addEventListener('click', async () => { const M = await ensure(); if (M) M.preview('आज बावन टैग इशू हुए, टारगेट का इक्यानवे प्रतिशत। बढ़िया काम टीम!'); });
    }
    U.$$('[data-mcs-act]', body).forEach((el) => el.addEventListener('click', async () => {
      const M = await ensure(); if (!M) return msg('The robot did not load — refresh the page');
      const a = el.dataset.mcsAct;
      if (a === 'brain') {
        msg('Running…');
        try { const r = await FF.auth.api('/api/robot/brain', 'POST', {}); msg(`📡 ${r.rows || 0} rows padhe · queue ${r.queue.length} · aapke devices ${r.subs}${r.err ? ` · ❗ ${r.err}` : ''}${r.queue.length ? ` · agla: ${r.queue[0]}` : ''}`); } catch (e) { msg(`❗ ${e.message}`); }
        return;
      }
      if (a === 'pop') { const ok = await M.popOut(); msg(ok ? '📌 Robot ab chhoti window me — kisi bhi tab / app par dikhega' : 'The pop-out did not open'); return; }
      if (a === 'now') M.now(true); else if (a === 'hist') M.openHistory(); else if (a === 'clear') { M.clearHistory(); msg('History saaf ✓'); }
    }));
  }
  function soundTab() {
    const B = FF.officeBell;
    const p = B ? B.prefs() : { minTags: 1, ff: true, gv: true, ting: true, tone: 'classic', muteUntil: 0 };
    const toneOptions = (B && B.toneOptions) || [{ id: 'classic', label: 'Classic · rising with update size' }];
    const tone = toneOptions.some((x) => x.id === p.tone) ? p.tone : 'classic';
    const unlocked = !!(B && B.unlocked);
    const badge = unlocked ? '<span class="badge green">SOUND UNLOCKED ✓</span>'
      : `<span class="badge ${B && B.lastError ? 'red' : 'amber'}">${B && B.lastError ? `BLOCKED · ${esc(B.lastError)}` : 'TAP TO UNLOCK'}</span>`;
    const log = B ? B.logList() : [];
    const clock = (t) => { try { return new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
    return `${section(`🔊 Office Bell · sound for new tags ${badge}`, `
      <p class="dim small">As soon as a new tag arrives in the sheet, the office is told — <b>🎙️ spoken</b> or with a <b>🔔 ting</b>.
      The browser blocks autoplay, so tapping <b>Enable sound</b> is needed the first time (only once).</p>
      <div class="form-grid">
        ${field('🎙️ Voice announcer', `<label class="check"><input type="checkbox" data-snd="voice" ${B && B.voiceOn ? 'checked' : ''}> Announce new tags aloud</label>`, 'When off, only a ting will play')}
        ${field('🔔 Ting sound', `<label class="check"><input type="checkbox" data-snd="ting" ${p.ting !== false ? 'checked' : ''}> WebAudio ting bajao</label>`)}
        ${field('🎵 New-tag update beep tone', `<select id="snd-tone" data-snd="tone">${toneOptions.map((x) => `<option value="${esc(x.id)}" ${tone === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>`, 'Classic is the default; the selected pattern is saved on this device')}
        ${field('🟦 First Forward tags', `<label class="check"><input type="checkbox" data-snd="ff" ${p.ff !== false ? 'checked' : ''}> Announce new FF tags</label>`)}
        ${field('🟩 GV Partner tags', `<label class="check"><input type="checkbox" data-snd="gv" ${p.gv !== false ? 'checked' : ''}> Announce new GV tags</label>`)}
        ${field('🏷️ Announce only at a minimum of how many tags', `<select id="snd-min">${[1, 2, 5, 10, 25].map((n) => `<option value="${n}" ${Number(p.minTags) === n ? 'selected' : ''}>${n} tag${n > 1 ? 's' : ''}</option>`).join('')}</select>`, 'Chhote bursts par chup rehna ho to badhao')}
        ${field('⏱️ Poll interval', '<span class="dim">30 second (fixed)</span>', 'Today agent-wise count is checked every 30 sec')}
      </div>
      <div class="save-bar">
        <button class="btn primary" id="snd-unlock">🔊 Enable sound</button>
        <button class="btn" id="snd-test">🎙️ Test voice</button>
        <button class="btn" id="snd-tone-test">🔔 Preview selected beep</button>
        <button class="btn" id="snd-mute">${B && Number(p.muteUntil) > Date.now() ? '🔔 Unmute' : '🔕 Mute 30 min'}</button>
        <button class="btn" id="snd-check">↻ Check now</button>
        <span class="dim small" id="snd-msg"></span>
      </div>
      <p class="dim small">The voice follows the assistant voice settings — <b>👤 My account → 🎙 Assistant voice</b> change the language, pitch and "My voice" profile from.</p>`)}
      ${section(`🕘 Aaj ki khabar <span class="dim">(${log.length})</span>`, log.length
        ? `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Time</th><th class="num">Tags</th><th>Channel</th><th>Top agents</th></tr></thead><tbody>${log.slice(0, 30).map((l) => `<tr><td>${esc(clock(l.at))}</td><td class="num"><b>+${U.fmt(l.total || 0)}</b></td><td>${l.ff ? `🟦 ${U.fmt(l.ff)}` : ''}${l.ff && l.gv ? ' · ' : ''}${l.gv ? `🟩 ${U.fmt(l.gv)}` : ''}</td><td class="dim">${esc(l.who || '—')}</td></tr>`).join('')}</tbody></table></div>`
        : '<p class="dim small">No new tag has been announced yet. Turn on the bell 🔔 and let a new tag arrive in the sheet.</p>')}
      ${section('🎯 Why was the voice not coming? (fix)', `<ul class="guide"><li><b>Problem:</b> Chrome / Edge <b>autoplay policy</b> ki wajah se bina user gesture ke <code>speechSynthesis.speak()</code> block it (<code>not-allowed</code>). Office Bell polls in the background, so the sound used to fail silently.</li><li><b>Fix 1:</b> audio on the first click / tap / keypress <b>unlock</b> happens (AudioContext resume + silent utterance).</li><li><b>Fix 2:</b> news that arrived before unlock <b>queue</b> goes to a queue and is spoken as soon as it unlocks — nothing is missed.</li><li><b>Fix 3:</b> speak fail ho to <b>ting</b> plays and <b>"Enable sound"</b> a nudge is shown — now you can tell the sound is blocked.</li><li><b>Fix 4:</b> polling continues even when the tab is in the background; the sound plays as soon as the tab is visible.</li><li><b>Mac / Safari / desktop fix:</b> system voices late-load ho sakti hain ya speech paused reh sakti hai; app ab voices ready hone ka chhota wait karti hai, synthesis resume karti hai, selected voice unavailable ho to installed system voice par fallback karti hai, aur stuck speech ko ek baar retry karti hai. <b>Test voice</b> press; if it is still silent, check the macOS sound output/volume and the downloaded Speech voice, then reload the page in Chrome/Safari.</li></ul>`)}
      ${section('🔠 Multiple selection (v3.18)', `<ul class="guide"><li><b>🚚 Dispatch Planner</b> — On the Channel, Type, Priority, Need and TL filters together <b>kai values</b> choose (e.g. FF + GV, or High + Medium).</li><li>Table me har row par <b>☑ checkbox</b> — kai agents/TL select karke ek saath <b>CSV / Excel / WhatsApp / Summary</b> nikalo.</li><li><b>🏆 Performance</b> — The TL filter is also multi-select.</li><li><b>📧 Dispatch email</b> — a schedule can send to several channels and priorities together.</li></ul>`)}`;
  }
  function bindSoundTab(body, redraw) {
    const B = FF.officeBell;
    if (!B) return;
    const draw = typeof redraw === 'function' ? redraw : () => {};
    const msg = U.$('#snd-msg', body);
    const say = (t) => { if (msg) msg.textContent = t; };
    U.$$('[data-snd]', body).forEach((el) => el.addEventListener('change', () => {
      const k = el.dataset.snd;
      if (k === 'voice') { try { localStorage.setItem('ff-office-bell-voice', el.checked ? '1' : '0'); } catch { /* ignore */ } if (el.checked) B.unlock('retry'); }
      else if (k === 'tone') { B.setPrefs({ tone: el.value }); B.testTing(); say('Tone saved and previewed ✓'); return; }
      else B.setPrefs({ [k]: el.checked });
      say('Saved ✓');
    }));
    const min = U.$('#snd-min', body);
    if (min) min.addEventListener('change', () => { B.setPrefs({ minTags: Number(min.value) || 1 }); say('Saved ✓'); });
    const unlockBtn = U.$('#snd-unlock', body);
    if (unlockBtn) unlockBtn.addEventListener('click', () => {
      B.unlock('retry');
      B.speakAnnounce('Voice is on — I will now announce every new tag aloud.', 3)
        .then((ok) => { say(ok ? 'Voice chalu ✓' : `Blocked: ${B.lastError || 'browser'}`); U.toast(ok ? '🔊 Voice ready ✓' : '⚠️ Voice is blocked', ok ? 'ok' : 'err'); draw(); });
    });
    const testBtn = U.$('#snd-test', body);
    if (testBtn) testBtn.addEventListener('click', () => {
      B.unlock('retry');
      B.speakAnnounce('This is a test — Rahul issued five new tags.', 5)
        .then((ok) => { say(ok ? 'Test bol diya ✓' : `Blocked: ${B.lastError || 'browser'}`); });
    });
    const toneTest = U.$('#snd-tone-test', body);
    if (toneTest) toneTest.addEventListener('click', () => { B.testTing(); say('Selected update tone previewed ✓'); });
    const muteBtn = U.$('#snd-mute', body);
    if (muteBtn) muteBtn.addEventListener('click', () => {
      const isMuted = Number(B.prefs().muteUntil || 0) > Date.now();
      B.setPrefs({ muteUntil: isMuted ? 0 : Date.now() + 30 * 60 * 1000 });
      say(isMuted ? 'Unmute ✓' : '30 minute ke liye mute ✓');
      draw();
    });
    const checkBtn = U.$('#snd-check', body);
    if (checkBtn) checkBtn.addEventListener('click', async () => {
      say('Fetching the live count…');
      try { const c = await B.countsToday(); say(`Aaj: FF ${U.fmt(c.ff)} · GV ${U.fmt(c.gv)} · baseline set — you will be notified at the next new tag.`); }
      catch (err) { say(`Error: ${err.message}`); }
    });
  }
  function contactsTab() {
    const c = settings.contacts || {};
    return section('📲 Contacts & sharing', `<div class="form-grid">${field('Team WhatsApp number', txt('contacts.teamWhatsapp', c.teamWhatsapp, 'inputmode="tel" placeholder="91xxxxxxxxxx"'), 'WhatsApp buttons is number par khulenge (blank = number choose karo)')}${field('Team email', txt('contacts.teamEmail', c.teamEmail, 'type="email"'), 'Email buttons ka default "To"')}${field('WhatsApp group link', txt('contacts.teamGroupLink', c.teamGroupLink, 'placeholder="https://chat.whatsapp.com/…"'))}${field('Message signature', txt('contacts.signature', c.signature))}</div><p class="dim small">The "WhatsApp TL" button in the Agent / TL profile goes to the TL mobile from the REPORT sheet (needs the "See mobile numbers" permission).</p>${saveBar('contacts')}`)
      + section('🖨️ Dispatch label — FROM (company ka address)', `<div class="form-grid">${field('Company / dispatch naam', txt('contacts.fromName', c.fromName, 'placeholder="Apna Payment Pvt Ltd"'), 'Label par FROM ke saath dikhega (blank = app brand ka naam)')}${field('Company ka poora address', `<textarea class="input" data-path="contacts.fromAddress" rows="3" placeholder="Plot 12, RIICO Industrial Area, Jaipur, Rajasthan — 302006" maxlength="400">${esc(c.fromAddress || '')}</textarea>`, 'FROM block on the Tag request 🖨️ dispatch label / A4 print — the employee address shows in TO, the company in FROM.')}${field('Company phone (optional)', txt('contacts.fromPhone', c.fromPhone, 'inputmode="tel" placeholder="Your dispatch office number"'))}</div><p class="dim small">Use: 🏷️ Tag Requests → drag any request (it must have come from the employee link, with an address) → 🖨️ <b>Dispatch label</b> section → Print / 📄 PDF / Share. The label repeats on both the left and right of the A4 page.</p>${saveBar('contacts')}`);
  }
  // 📡 Personal link status cell: exact, server-side numbers (live session > last activity).
  const plAgo = (ts) => { const sec = Math.max(0, Math.round((Date.now() - ts) / 1000)); return sec < 60 ? `${sec}s ago` : sec < 3600 ? `${Math.round(sec / 60)}m ago` : sec < 86400 ? `${Math.round(sec / 3600)}h ago` : `${Math.round(sec / 86400)}d ago`; };
  const plStamp = (ts) => new Date(ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  function plStatusHtml(st, live) {
    st = st || {};
    const bits = [];
    if (st.online) {
      const st2 = (live && live.state) || {};
      bits.push(`<span class="u-live on">● Viewing now${st2.tab ? ` · ${esc(st2.tab)}` : ''}${st2.ch && st2.ch !== 'all' ? ` · ${esc(String(st2.ch).toUpperCase())}` : ''}</span>${st2.q ? `<div class="small">🔍 ${esc(st2.q)}</div>` : ''}`);
    } else if (st.lastSeen && Date.now() - st.lastSeen < 90e3) bits.push(`<span class="u-live idle">◐ Idle · ${plAgo(st.lastSeen)}</span>`);
    else if (st.lastActivity) bits.push(`<span class="u-live off" title="${esc(plStamp(st.lastActivity))}">○ ${plAgo(st.lastActivity)}</span>`);
    else bits.push('<span class="u-live off">○ never opened</span>');
    if (st.lastActivity) bits.push(`<div class="dim small" title="Last activity (exact)">${esc(plStamp(st.lastActivity))}</div>`);
    const nums = [];
    if (st.logins) nums.push(`🔐 ${st.logins}`); if (st.opens) nums.push(`📄 ${st.opens}`); if (st.searches) nums.push(`🔍 ${st.searches}`); if (st.exports) nums.push(`⬇️ ${st.exports}`); if (st.failed) nums.push(`⚠️ ${st.failed}`);
    if (nums.length) bits.push(`<div class="dim small" title="logins · report opens · searches · exports · failed logins">${nums.join(' · ')}</div>`);
    if (st.lastIp) bits.push(`<div class="dim small mono" title="Last IP${st.lastUa ? ' · ' + esc(st.lastUa) : ''}">${esc(st.lastIp)}${st.lastUa ? ` · ${esc(st.lastUa)}` : ''}</div>`);
    return bits.join('');
  }
  async function usersTab(root) {
    const out = await A.api('/api/users');
    usersCache = out.users; permsCache = out.permissions;
    const groups = [...new Set(permsCache.map((p) => p.group))];
    const permBoxes = (u) => groups.map((g) => `<div class="perm-group"><small class="dim">${esc(g)}</small>${permsCache.filter((p) => p.group === g).map((p) => `<label class="check"><input type="checkbox" data-perm="${esc(p.key)}" ${u.role === 'admin' || u.permissions.includes(p.key) ? 'checked' : ''} ${u.role === 'admin' ? 'disabled' : ''}> ${esc(p.label)}</label>`).join('')}</div>`).join('');
    const rows = usersCache.map((u) => `<div class="user-card ${u.approved ? '' : 'pending'}" data-user="${esc(u.username)}">
        <div class="user-head">${A.avatarHtml(u, 'lg')}<div class="user-meta"><b>${esc(u.name)}</b> <code>${esc(u.username)}</code>${u.role === 'admin' ? '' : ` <span class="u-live off" data-u-live="${esc(u.username)}" title="Live status">○ …</span>`}${u.username === A.user.username ? ' <span class="tag">you</span>' : ''}<small class="dim">${esc(u.email || '')}${u.mobile ? ` · ${esc(u.mobile || '')}` : ''} · joined ${u.createdAt ? U.timeLabel(new Date(u.createdAt).getTime()) : '—'} · last login ${u.lastLoginAt ? U.timeLabel(new Date(u.lastLoginAt).getTime()) : 'never'}${u.lastLocation ? ` · <a href="https://www.google.com/maps?q=${encodeURIComponent(`${u.lastLocation.latitude},${u.lastLocation.longitude}`)}" target="_blank" rel="noopener">📍 last location</a>` : ''}</small></div>
          <div class="user-controls"><label class="check"><input type="checkbox" data-field="approved" ${u.approved ? 'checked' : ''}> ${u.approved ? 'Active' : '<b class="pend">Pending approval</b>'}</label><select data-field="role"><option value="user" ${u.role === 'user' ? 'selected' : ''}>User</option><option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option></select></div></div>
        <details class="user-perms" ${u.approved ? '' : 'open'}><summary>Permissions (${u.role === 'admin' ? 'all — admin' : `${u.permissions.length}/${permsCache.length}`})</summary><div class="perm-boxes">${permBoxes(u)}</div><div class="btn-row"><button class="btn small" data-perm-all>Select all</button><button class="btn small" data-perm-none>Clear</button><button class="btn small" data-perm-default>Default set</button></div></details>
        ${u.loginHistory && u.loginHistory.length ? `<details class="user-perms"><summary>🕘 Login history (${u.loginHistory.length})</summary><div class="table-wrap"><table class="tbl compact"><thead><tr><th>Kab</th><th>Login ID se</th><th>IP</th></tr></thead><tbody>${u.loginHistory.slice().reverse().map((l) => `<tr><td>${esc(U.timeLabel(new Date(l.at).getTime()))}</td><td>${esc(l.id || '—')}</td><td class="mono">${esc(l.ip || '—')}</td></tr>`).join('')}</tbody></table></div><p class="dim small" style="margin-top:4px">Last ${u.loginHistory.length} logins (max 20 are stored).</p></details>` : ''}
        <div class="user-notify-prefs">
          <label class="check"><input type="checkbox" data-field="notifyAccess" ${u.role === 'admin' || u.notifyAccess !== false ? 'checked' : ''} ${u.role === 'admin' ? 'disabled' : ''}> 🔔 Notifications access <small class="dim">(in-app bell, browser alerts, mobile push — everything stops when turned off)</small></label>
        </div>
        <div class="btn-row user-actions"><button class="btn small primary" data-user-save>💾 Save</button><button class="btn small" data-user-pw>🔑 Reset password</button>${u.username !== A.user.username ? `${u.role !== 'admin' && u.username !== A.user.username ? `<button class="btn small" data-user-live title="Watch the user screen live now — page, scroll, cursor, clicks">📡 Live screen</button>` : ''}<button class="btn small" data-user-viewas title="Is user ke rights se poora dashboard dekho — sirf view preview, kuch save nahi hoga">👁 Preview</button><button class="btn small danger" data-user-del>🗑 Delete</button>` : ''}<span class="dim small" data-user-msg></span></div>
      </div>`).join('');
    root.innerHTML = `${section(`🔐 Users <span class="dim">(${usersCache.length} · ${usersCache.filter((u) => !u.approved).length} pending)</span>`, `<p class="dim small">A new user signs up → shown here as "Pending" → tick Active, choose permissions, Save. Admin has all access. <b>🔔 Notifications access</b> if turned off the user will not see / receive any notification — all activity goes to the admin only.</p><div class="user-list">${rows}</div>`)}
      ${section('➕ Add user directly', `<div class="form-grid"><label class="fld"><span>Username</span><input class="input" id="nu-username" autocapitalize="none"></label><label class="fld"><span>Full name</span><input class="input" id="nu-name"></label><label class="fld"><span>Password</span><input class="input" id="nu-password" type="text" value="${Math.random().toString(36).slice(2, 10)}"></label><label class="fld"><span>Role</span><select id="nu-role"><option value="user">User</option><option value="admin">Admin</option></select></label><label class="fld"><span>Mobile</span><input class="input" id="nu-mobile"></label><label class="fld"><span>Email</span><input class="input" id="nu-email"></label></div><div class="save-bar"><button class="btn primary" id="nu-add">➕ Create user</button><span class="dim small">Default permissions will be given; edit them later. Tell the user the password (they will be asked to change it on first login).</span></div>`)}`;
    root.querySelectorAll('.user-card').forEach((card) => {
      const username = card.dataset.user;
      const msg = card.querySelector('[data-user-msg]');
      const roleSel = card.querySelector('[data-field="role"]');
      roleSel.addEventListener('change', () => { card.querySelectorAll('[data-perm]').forEach((cb) => { cb.disabled = roleSel.value === 'admin'; if (roleSel.value === 'admin') cb.checked = true; }); });
      card.querySelector('[data-perm-all]').addEventListener('click', () => card.querySelectorAll('[data-perm]').forEach((cb) => { cb.checked = true; }));
      card.querySelector('[data-perm-none]').addEventListener('click', () => card.querySelectorAll('[data-perm]').forEach((cb) => { cb.checked = false; }));
      card.querySelector('[data-perm-default]').addEventListener('click', () => card.querySelectorAll('[data-perm]').forEach((cb) => { cb.checked = out.defaults.includes(cb.dataset.perm); }));
      const userSave = card.querySelector('[data-user-save]');
      userSave.addEventListener('click', () => U.withButtonBusy(userSave, async () => {
        const body = { approved: card.querySelector('[data-field="approved"]').checked, role: roleSel.value, permissions: [...card.querySelectorAll('[data-perm]')].filter((cb) => cb.checked).map((cb) => cb.dataset.perm) };
        const naBox = card.querySelector('[data-field="notifyAccess"]');
        if (naBox && !naBox.disabled) body.notifyAccess = naBox.checked;
        msg.textContent = 'Saving… waiting for server confirmation';
        try { await A.api(`/api/users/${encodeURIComponent(username)}`, 'PUT', body); msg.textContent = 'Saved ✓'; U.toast(`${username} updated ✓`, 'ok'); if (username === A.user.username) setTimeout(() => location.reload(), 600); else await usersTab(root); if (FF.app && FF.app.refreshPendingBadge) FF.app.refreshPendingBadge(); } catch (err) { msg.textContent = ''; U.toast(err.message, 'err'); }
      }, 'Saving user…'));
      card.querySelector('[data-user-pw]').addEventListener('click', async () => {
        const pw = prompt(`New password for ${username} (min 6 chars):`, Math.random().toString(36).slice(2, 10));
        if (!pw) return;
        try { await A.api(`/api/users/${encodeURIComponent(username)}`, 'PUT', { password: pw }); U.toast(`Password reset ✓ — user ko bata do: ${pw}`, 'ok'); await U.copyText(pw); } catch (err) { U.toast(err.message, 'err'); }
      });
      const del = card.querySelector('[data-user-del]');
      if (del) del.addEventListener('click', async () => { if (!confirm(`Delete user "${username}"?`)) return; try { await A.api(`/api/users/${encodeURIComponent(username)}`, 'DELETE'); U.toast('Deleted', 'ok'); usersTab(root); if (FF.app && FF.app.refreshPendingBadge) FF.app.refreshPendingBadge(); } catch (err) { U.toast(err.message, 'err'); } });
      // 👁 v3.35 — view-as preview: admin is user ban kar poora dashboard dekh sake (sirf view).
      const viewBtn = card.querySelector('[data-user-viewas]');
      if (viewBtn) viewBtn.addEventListener('click', () => {
        // ⚠️ v3.38 fix — yahan `u` (map callback ka variable) scope me nahi tha, isliye click par
        //    "u is not defined" throw hota tha aur Preview button nothing karta tha. Card ke
        //    username se cached user record nikaalo (stale ho to server se refresh).
        const u = usersCache.find((x) => x.username === username) || { username, name: username, role: 'user', permissions: [] };
        if (!A.startViewAs(u)) { U.toast('The preview did not start — it can only be done from the real admin account', 'err'); return; }
        if (FF.agentSummary && FF.agentSummary.clearCaches) FF.agentSummary.clearCaches();
        U.toast(`👁 Preview ON — ${u.name || u.username} rights. Exit from the banner above.`, 'ok');
        const firstRoute = FF.app && FF.app.firstAllowedRoute ? FF.app.firstAllowedRoute() : { page: FF.app && FF.app.firstAllowedPage ? FF.app.firstAllowedPage() : 'home', params: {} };
        if (FF.app && FF.app.navigate) FF.app.navigate(firstRoute.page, firstRoute.params);
        else {
          const targetHash = firstRoute.page === 'sheet' ? `#/sheet/${encodeURIComponent(firstRoute.params.name || '')}` : `#/${firstRoute.page}`;
          if (location.hash !== targetHash) location.hash = targetHash;
          else if (FF.app && FF.app.renderCurrent) FF.app.renderCurrent();
        }
      });
    });
    // 📡 Live screen — har user ka online status (ek hi request, 8s poll) + direct Live view button.
    const openLive = (username) => {
      const go = () => { if (FF.liveView && FF.liveView.watch) FF.liveView.watch(username); else U.toast('Live view is not available', 'err'); };
      if (FF.liveView) go(); else if (FF.lazy && FF.lazy.shellNeed) FF.lazy.shellNeed(['liveView']).then(go).catch(go); else go();
    };
    root.querySelectorAll('[data-user-live]').forEach((btn) => btn.addEventListener('click', () => openLive(btn.closest('.user-card').dataset.user)));
    const ago = (ts) => { const sec = Math.max(0, Math.round((Date.now() - ts) / 1000)); return sec < 60 ? `${sec}s ago` : sec < 3600 ? `${Math.round(sec / 60)}m ago` : sec < 86400 ? `${Math.round(sec / 3600)}h ago` : `${Math.round(sec / 86400)}d ago`; };
    const pageLabel = (p) => String(p.title || p.page || 'dashboard').replace(/^#?\/?/, '').slice(0, 40);
    let liveStrip = root.querySelector('#u-live-strip');
    if (!liveStrip) { liveStrip = U.h('<div class="u-live-strip" id="u-live-strip"></div>'); const first = root.querySelector('.user-card'); if (first && first.parentNode) first.parentNode.insertBefore(liveStrip, first); }
    let liveTimer = null;
    const paintLive = async () => {
      if (!root.isConnected) { clearInterval(liveTimer); return; }
      if (document.hidden) return;
      let res; try { res = await A.api('/api/presence'); } catch { return; }
      const by = new Map((res.people || []).map((x) => [x.username, x]));
      root.querySelectorAll('[data-u-live]').forEach((el) => {
        const x = by.get(el.dataset.uLive);
        if (!x) { el.className = 'u-live off'; el.textContent = '○ never seen'; return; }
        const last = x.updatedAt || x.lastSeen;
        if (x.online) { el.className = 'u-live on'; el.textContent = `● Online · ${pageLabel(x)}`; }
        else if (x.active) { el.className = 'u-live idle'; el.textContent = `◐ Idle · ${ago(last)}`; }
        else { el.className = 'u-live off'; el.textContent = `○ ${ago(last)}`; }
      });
      const on = (res.people || []).filter((x) => x.online);
      liveStrip.innerHTML = on.length
        ? `<b>📡 Online now (${on.length})</b> ${on.map((x) => `<button type="button" class="u-live-chip" data-u-watch="${esc(x.username)}" title="Open the live screen">● ${esc(x.name || x.username)} <small>${esc(pageLabel(x))}</small></button>`).join('')}`
        : '<span class="dim small">📡 No user is online right now — they will appear here as soon as they are online.</span>';
      liveStrip.querySelectorAll('[data-u-watch]').forEach((b) => b.addEventListener('click', () => openLive(b.dataset.uWatch)));
    };
    paintLive();
    liveTimer = setInterval(paintLive, 8000);
    const addUser = U.$('#nu-add', root);
    addUser.addEventListener('click', () => U.withButtonBusy(addUser, async () => {
      const body = { username: U.$('#nu-username', root).value, name: U.$('#nu-name', root).value, password: U.$('#nu-password', root).value, role: U.$('#nu-role', root).value, mobile: U.$('#nu-mobile', root).value, email: U.$('#nu-email', root).value };
      try { await A.api('/api/users', 'POST', body); U.toast(`User ${body.username} created ✓ (password: ${body.password})`, 'ok'); await usersTab(root); if (FF.app && FF.app.refreshPendingBadge) FF.app.refreshPendingBadge(); } catch (err) { U.toast(err.message, 'err'); }
    }, 'Creating user…'));
  }
  function storageSecret() {
    let sec = sessionStorage.getItem('ff_storage_secret');
    if (!sec) {
      const bytes = new Uint8Array(24);
      if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes); else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
      sec = Array.from(bytes, (b) => abc[b % abc.length]).join('');
      sessionStorage.setItem('ff_storage_secret', sec);
    }
    return sec;
  }
  function storageTab() {
    const st = storage || {};
    const cloud = st.backend === 'appsscript' || st.backend === 'sheets';
    // ⏪ v3.48: nayi/khaali sheet connect hone par defaults seed ho gaye the — old data kahin aur hai
    const seeded = st.seededFresh
      ? `<div class="warn-box">⚠️ <b>This sheet was found new (empty)</b> — so only the default settings and 1 admin user are saved in it right now. Your old data <b>some other (old) sheet</b> must be in. Below <b>⏪ Restore old data → “Bring data from another (old) Google Sheet”</b> restore everything by entering that sheet URL + secret from.</div>`
      : '';
    const status = cloud
      ? `<div class="ok-box">✅ <b>Permanent storage ON</b> — users, settings, sessions and notifications in Google Sheet (<code>APP_STORAGE</code> tab, encrypted). Everything stays the same after a deploy / restart.${st.lastSavedAt ? ` Last saved ${esc(U.timeLabel(new Date(st.lastSavedAt).getTime()))}.` : ''}</div>`
      : `<div class="warn-box">⚠️ <b>Storage is temporary right now.</b> Render wipes the app folder on every deploy / restart / sleep — so saved settings and user details come back <b>default</b> are lost. Turn on permanent saving to Google Sheet with the 5 steps below (free, ~5 minutes).</div>`;
    const sec = storageSecret();
    const steps = `<ol class="setup-steps">
        <li><b>Google Sheet kholo</b> — ek <u>new private</u> Google Sheet banao (recommended) ya main sheet → menu <b>Extensions → Apps Script</b>.</li>
        <li><b>Code paste</b> — <button class="btn small primary" id="st-copy-code">📋 Copy Code.gs</button> (your secret is already put in it) → remove the old code in Apps Script and paste → 💾 Save.</li>
        <li><b>Deploy</b> — <b>Deploy → New deployment</b> → type <b>Web app</b> → Execute as: <b>Me</b> → Who has access: <b>Anyone</b> → Deploy → permissions Allow → <b>Web app URL</b> copy (…/exec).</li>
        <li><b>Test + data copy</b> — URL neeche paste → <b>Test connection</b> → then <b>Copy current data to Sheet</b> (current users/settings sheet me chale jaayenge).</li>
        <li><b>Render me 2 variables</b> — Render dashboard → service → <b>Environment</b> →add (button se copy): <code>APPS_SCRIPT_URL</code> aur <code>APPS_SCRIPT_SECRET</code> → <b>Save, rebuild and deploy</b>. Done! It will never reset again.</li>
      </ol>
      <div class="form-grid"><label class="fld"><span>Apps Script Web app URL</span><input class="input" id="st-url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(sessionStorage.getItem('ff_storage_url') || '')}"></label>
      <label class="fld"><span>Secret (same in both Code.gs and Render)</span><input class="input" id="st-secret" value="${esc(sec)}"><small class="dim">Keep it safe and never change it later. Do not share it on chat/WhatsApp.</small></label></div>
      <div class="btn-row"><button class="btn" id="st-test">🔌 Test connection</button><button class="btn primary" id="st-migrate">☁️ Copy current data to Sheet</button><button class="btn" id="st-copy-env">📋 Copy Render env values</button></div>
      <div id="st-msg" class="dim small"></div>`;
    return section('☁️ Google Sheet storage — settings & user details permanent save', `${status}${seeded}<p class="dim small">Active backend: <code>${esc(st.backend || 'files')}</code>${st.encrypted ? ' · encrypted ✓' : ''}${st.error ? ` · <span class="delta down">${esc(st.error)}</span>` : ''}</p>${cloud ? `<details><summary class="dim small">Setup steps dobara dekhne hain?</summary>${steps}</details>` : steps}`);
  }
  // ---- ⏪ v3.48: old data wapas lana (sheet history · purani sheet · backup file · disk) ------
  const RECOVERY_MODES = [
    ['merge', 'Merge — bring only the users that do not exist yet (safest, does not change current passwords)'],
    ['update', 'Merge + also restore the old users password / permissions'],
    ['replace', 'Replace — the whole user list with the old one (your admin account will still remain)']
  ];
  /** Restore ke options — har source (rc = sheet history, rcp = purani sheet, rcf = file/disk) ke liye alag id. */
  function recoveryOpts(id) {
    return `<div class="form-grid">
      <label class="fld"><span>How to bring back users</span><select class="input" id="${id}-mode">${RECOVERY_MODES.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('')}</select></label>
      <label class="fld"><span>Settings</span><select class="input" id="${id}-settings"><option value="1">Restore settings too</option><option value="0">No — only users are needed</option></select></label>
      <label class="fld"><span>Login sessions</span><select class="input" id="${id}-sessions"><option value="1">Also restore the old logins</option><option value="0">No — everyone will have to log in again</option></select></label>
    </div>`;
  }
  function recoveryValues(scope, id) {
    return {
      usersMode: (U.$('#' + id + '-mode', scope) || {}).value || 'merge',
      withSettings: (U.$('#' + id + '-settings', scope) || {}).value !== '0',
      withSessions: (U.$('#' + id + '-sessions', scope) || {}).value !== '0'
    };
  }
  let rcSnapshots = [];
  function recoveryListHtml(list, current) {
    if (!list.length) return '<p class="dim small">No older save found in this sheet. (Future saves will appear here after deploying the new Code.gs — see RECOVERY.md.)</p>';
    const rows = list.map((s) => `<tr>
      <td><b>${esc(U.timeLabel(new Date(s.at).getTime()))}</b><div class="dim small">${esc(new Date(s.at).toLocaleString('hi-IN'))}</div></td>
      <td>${s.locked ? '<span class="delta down">locked</span>' : `${esc(s.users ?? '—')} users${s.admins ? ` · ${esc(s.admins)} admin` : ''}`}</td>
      <td class="small">${s.locked ? esc(s.reason || 'isse alag secret se encrypted') : esc((s.usernames || []).slice(0, 12).join(', '))}${(s.usernames || []).length > 12 ? ' …' : ''}</td>
      <td class="small">${esc(s.appName || '—')}</td>
      <td><button class="btn small primary" data-restore="${esc(s.at)}" ${s.locked ? 'disabled' : ''}>⏪ Restore</button></td>
    </tr>`).join('');
    return `<p class="dim small">Currently loaded on the site: <b>${esc(current.users || 0)} users</b>${current.appName ? ` · ${esc(current.appName)}` : ''}</p>
      <div style="overflow:auto"><table class="tbl"><thead><tr><th>When saved</th><th>Users</th><th>Usernames</th><th>App name</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function recoveryTab() {
    const cloud = !!(storage && (storage.backend === 'appsscript' || storage.backend === 'sheets'));
    const rec = storage && storage.recoverable;
    const hint = rec && rec.available
      ? `<div class="ok-box">⏪ Is sheet me <b>${esc(rec.available)}</b> older encrypted save(s) found${rec.newestAt ? ` (sabse nayi: ${esc(U.timeLabel(new Date(rec.newestAt).getTime()))})` : ''} — neeche <b>Find older saves</b> dabao.</div>`
      : (rec && rec.error ? `<div class="warn-box">⚠️ <b>Recovery is not ready yet</b> — ${esc(rec.error)}</div>`
        : (rec && rec.pending ? '<p class="dim small">The search for older saves is still running — reload the page in a while and check.</p>' : ''));
    const historyHealth = rec ? `<div class="dim small">History check only — current saves are tracked separately.${rec.lastSuccessAt ? ` Last successful check: ${esc(U.timeLabel(new Date(rec.lastSuccessAt).getTime()))}.` : ''}${rec.stale ? ' Showing the last successful history result.' : ''}${rec.pending ? ' Checking history…' : ''}${rec.nextRetryAt ? ` Automatic retry: ${esc(U.timeLabel(new Date(rec.nextRetryAt).getTime()))}.` : ''}</div>${rec.available && rec.error ? `<div class="warn-box">History refresh failed: ${esc(rec.error)}. Last successful result is kept.</div>` : ''}` : '';
    return section('⏪ Restore old data (Recovery)', `${hint}${historyHealth}${cloud && rec && rec.error ? '<button class="btn small" id="rc-check">Retry history health check</button>' : ''}
      <p class="dim small">Ek baar Google Sheet me save hui settings / users / passwords <code>APP_STORAGE_HISTORY</code> tab as an encrypted backup — even if the sheet now shows only 1 user. Choose any older save from here and restore it. <b>Nothing changes until you press “Restore”</b>, and before every restore the current data is also saved in history (so you can go forward again).</p>
      ${cloud
        ? `<div class="btn-row"><button class="btn primary" id="rc-scan">🔄 Find older saves</button></div><div id="rc-list"></div>${recoveryOpts('rc')}`
        : `<div class="warn-box">This recovery works only when the storage is Google Sheet. Right now the backend: <code>${esc((storage && storage.backend) || 'files')}</code> — connect ☁️ storage above.</div>`}
      <div class="ok-box" style="margin-top:12px"><b>🏷️ Tag Requests recovery</b> — do requests that came through the employee link / form look missing? This is separate from the users/settings recovery (requests <code>notify</code> stay in the record). From here <b>the current storage record</b> and older saves are both checked — only the missing request is added back ID-wise, nothing is deleted.
        <div class="btn-row" style="margin-top:8px"><button class="btn primary" id="rc-tag-scan">🔎 Search for Tag Requests again</button></div>
        <div id="rc-tag-list"></div>
      </div>
      <details style="margin-top:10px" ${(storage && storage.seededFresh) || (rec && rec.available) ? 'open' : ''}><summary class="dim small">Doosri (purani) Google Sheet se data lao</summary>
        <p class="dim small">If you created a new Apps Script / new Google Sheet and the original data <b>usi purani sheet</b> is in the old one — enter its Web app URL + the same secret, press 🔍 Check, then you can bring the data into this site.</p>
        <div class="form-grid"><label class="fld"><span>Purani sheet ka Apps Script URL</span><input class="input" id="rc-url" placeholder="https://script.google.com/macros/s/…/exec"></label>
        <label class="fld"><span>Us sheet ka secret</span><input class="input" id="rc-secret" placeholder="the same secret that is in that Code.gs"></label></div>
        <div class="btn-row"><button class="btn" id="rc-pull-test">🔍 Check</button><button class="btn primary" id="rc-pull">⬇ Us sheet se data lao</button></div>
        <div id="rc-pull-msg" class="dim small"></div>${recoveryOpts('rcp')}
      </details>
      <details style="margin-top:10px"><summary class="dim small">Backup file ya server disk se restore</summary>
        <div class="btn-row"><button class="btn" id="rc-full-export">⬇ Full backup download (users + settings)</button><label class="btn">📤 Backup file se restore<input type="file" accept="application/json" hidden id="rc-file"></label><button class="btn" id="rc-disk">💾 Server disk scan</button></div>
        <p class="dim small">The full backup contains the password hashes of users (this is why login works again from it) — so keep this file only with yourself.</p>
        <div id="rc-file-msg" class="dim small"></div>${recoveryOpts('rcf')}
      </details>`);
  }
  function backupTab() {
    return `${storageTab()}${recoveryTab()}${section('💾 Backup / restore settings', `${storage && storage.warning ? `<div class="warn-box">⚠️ ${esc(storage.warning)}</div>` : ''}${storage && storage.error ? `<div class="warn-box">${esc(storage.error)}</div>` : ''}<p class="dim small">Storage: <code>${esc(storage && storage.backend === 'sheets' ? 'Same Google Sheet / APP_STORAGE' : storage && storage.dataDir || 'DATA_DIR')}</code> · ${storage && storage.backend === 'sheets' ? 'Encrypted cloud storage ✓ — users, sessions and settings' : storage && storage.persistentDiskMounted ? 'Persistent mount detected ✓' : 'Local storage — verify durable hosting before deploying'}. Settings export contains only settings, NOT users or sessions. Before changing Render storage, securely back up all runtime JSON files from the old data directory using Render Shell. Never put those files in Git. Environment admin credentials are used only on first setup.</p><div class="btn-row"><button class="btn" id="bk-export">⬇ Download settings JSON</button><label class="btn">📤 Import settings JSON<input type="file" accept="application/json" hidden id="bk-import"></label></div>`)}
      ${section('🧹 Maintenance', `<div class="btn-row"><button class="btn" id="bk-cache">🧹 Clear server cache</button><button class="btn danger" id="bk-reset">↺ Reset ALL settings to defaults</button></div><p class="dim small">Last saved: ${settings.updatedAt ? `${U.timeLabel(new Date(settings.updatedAt).getTime())} by ${esc(settings.updatedBy || '')}` : 'never'}</p>`)}`;
  }


  // ---- 🧭 GV column heading check (v3.45) -----------------------------------------------------------
  /** GV sheets ki heading → column mapping ka status. Column shift hone par yahan warning dikhti hai. */
  function gvMappingHtml() {
    const gv = FF.gv;
    if (!gv || !gv.mapping) return '<p class="dim small">The GV module did not load (does this user have no GV access?).</p>';
    const sets = [['master', 'GV Master (issuance)'], ['assignment', 'Tag Assignment (stock)'], ['report', 'GV REPORT (performance)']];
    const loaded = sets.filter(([k]) => gv.mapping(k));
    if (!loaded.length) return '<p class="dim small">GV data has not loaded yet — <b>🔎 Check now</b> press (or open the GV page).</p>';
    const warns = (gv.mappingWarnings ? gv.mappingWarnings() : []) || [];
    const rows = [];
    loaded.forEach(([key, label]) => {
      const m = gv.mapping(key) || {};
      Object.entries(m.info || {}).forEach(([field, i]) => {
        if (i.how === 'config') return; // sirf jo config letter se hat kar padha gaya
        rows.push(`<tr><td>${esc(label)}</td><td>${esc(field)}</td><td class="mono">${esc(i.configLetter)}</td><td class="mono">${esc(i.letter)}${i.label ? ` · ${esc(i.label)}` : ''}</td><td>${i.how === 'header' ? '<span class="badge green">heading se</span>' : '<span class="badge amber">verify karein</span>'}</td></tr>`);
      });
    });
    const heads = loaded.map(([key, label]) => {
      const m = gv.mapping(key) || {};
      const labels = (gv.labels && gv.labels[key]) || [];
      return `<div class="dim small">${esc(label)}: ${labels.length ? `<b>${labels.length}</b> headings found` : 'headings not found'}` +
        (m.hasLabels === false ? ' · <b>heading row not detected</b> — config letters use hue' : '') + '</div>';
    }).join('');
    const tbl = rows.length
      ? `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Sheet</th><th>Field</th><th>Config col</th><th>Read</th><th>How</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
      : '<p class="dim small">✅ The headings of all configured columns matched — no column shift found.</p>';
    return `${heads}${tbl}${warns.length ? `<div class="gs-warn">${warns.map((w) => `<p>⚠️ ${esc(typeof w === 'string' ? w : `${w.dataset}: ${w.text}`)}</p>`).join('')}</div>` : ''}`;
  }

  // ---- 🗂️ Sheets & tabs: registry of every sheet tab the app can show ----------------------------
  function sourcesTab() {
    const tabs = (settings.tabs && settings.tabs.length ? settings.tabs : FF.config.allTabs());
    const groupsOf = (src) => tabs.filter((t) => (t.source || 'main') === src);
    const rowHtml = (t) => `<tr data-tab-row="${esc(t.id)}">
        <td><label class="check"><input type="checkbox" data-tab-enabled ${t.enabled !== false ? 'checked' : ''}></label></td>
        <td><b>${esc(t.id)}</b>${t.kind === 'issuance' || t.kind === 'gv-issuance' ? '<br><small class="dim">issuance log</small>' : t.kind === 'stock' || t.kind === 'gv-stock' ? '<br><small class="dim">stock</small>' : '<br><small class="dim">report</small>'}</td>
        <td><input class="input" data-tab-field="label" value="${esc(t.label || t.id)}"></td>
        <td><select data-tab-field="group"><option value="First Forward" ${t.group === 'First Forward' ? 'selected' : ''}>First Forward</option><option value="GV Partner" ${t.group === 'GV Partner' ? 'selected' : ''}>GV Partner</option></select></td>
        <td><select data-tab-field="source"><option value="main" ${(t.source || 'main') === 'main' ? 'selected' : ''}>First Forward sheet</option><option value="gv" ${t.source === 'gv' ? 'selected' : ''}>GV Partner sheet</option></select></td>
        <td><input class="input mono" data-tab-field="tab" value="${esc(t.tab || t.id)}"></td>
        <td><input class="input mono" data-tab-field="gid" value="${esc(t.gid || '')}" placeholder="—"></td>
        <td><input class="input mono" style="width:52px" data-tab-field="startCol" value="${esc(t.startCol || 'A')}" placeholder="A"></td>
        <td><input class="input mono" style="width:52px" data-tab-field="startRow" value="${esc(t.startRow || '1')}" placeholder="1"></td>
        <td><input class="input mono" style="width:52px" data-tab-field="endCol" value="${esc(t.endCol || '')}" placeholder="M"></td>
        <td><input class="input mono" style="width:52px" data-tab-field="endRow" value="${esc(t.endRow || '')}" placeholder="all"></td>
        <td><input class="input mono" style="width:85px" data-tab-field="range" value="${esc(t.range || '')}" placeholder="e.g. A1:M"></td>
        <td><input class="input" data-tab-field="desc" value="${esc(t.desc || '')}"></td>
      </tr>`;
    const table = (title, list, hint) => `<h4 class="mx-h">${title}</h4><p class="dim small">${hint}</p>
      <div class="table-wrap"><table class="tbl compact matrix"><thead><tr><th>Show</th><th>Tab id / permission</th><th>Label</th><th>Sidebar group</th><th>Spreadsheet</th><th>Sheet tab name</th><th>gid</th><th title="Start column (e.g. A)">Start Col</th><th title="Start row (e.g. 1)">Start Row</th><th title="End column (e.g. M, Z, BE)">End Col</th><th title="End row (blank for all)">End Row</th><th title="Custom range (e.g. A1:M, A4:BE)">Range</th><th>Description</th></tr></thead><tbody>${list.map(rowHtml).join('')}</tbody></table></div>`;

    const rangeCards = tabs.map((t) => {
      const calcRange = t.range || FF.config.formatRange(t.startCol, t.startRow, t.endCol, t.endRow);
      return `<div class="range-config-card" data-range-card="${esc(t.id)}">
        <div class="rcc-head">
          <span class="rcc-icon">${t.icon || '📄'}</span>
          <div><b>${esc(t.label || t.id)}</b> <span class="badge ${t.group === 'GV Partner' ? 'teal' : 'indigo'}">${esc(t.group)}</span></div>
        </div>
        <p class="dim small">Tab: <code>${esc(t.tab || t.id)}</code>${t.gid ? ` · gid: <code>${esc(t.gid)}</code>` : ''}</p>
        <div class="rcc-inputs">
          <label><span>Start Col</span><input class="input mono rcc-field" data-ref="${esc(t.id)}" data-field="startCol" value="${esc(t.startCol || 'A')}" placeholder="A"></label>
          <label><span>Start Row</span><input class="input mono rcc-field" data-ref="${esc(t.id)}" data-field="startRow" value="${esc(t.startRow || '1')}" placeholder="1"></label>
          <label><span>End Col</span><input class="input mono rcc-field" data-ref="${esc(t.id)}" data-field="endCol" value="${esc(t.endCol || '')}" placeholder="M, BE..."></label>
          <label><span>End Row</span><input class="input mono rcc-field" data-ref="${esc(t.id)}" data-field="endRow" value="${esc(t.endRow || '')}" placeholder="Blank = All"></label>
          <label class="rcc-range-fld"><span>Applied Range</span><input class="input mono rcc-range" data-ref="${esc(t.id)}" data-field="range" value="${esc(calcRange)}" placeholder="e.g. A1:M"></label>
        </div>
        <small class="dim rcc-hint">Data <b>${esc(calcRange)}</b> will be fetched (e.g. Row ${t.startRow || 1} Column ${t.startCol || 'A'} se lekar ${t.endCol ? `Column ${t.endCol}` : 'aakhri column'} tak).</small>
      </div>`;
    }).join('');

    return `${section('🗂️ Sheets & tabs <span class="dim">(which sheet shows and the range)</span>', `
        <p class="dim small">Each row is a Google Sheet tab. <b>Show</b> unticking hides that tab from the whole app. The exact sheet name, gid and <b>Start/End Col &amp; Row (Range)</b> set from here. Per-user access <b>Access matrix</b> is to be given in the tab.</p>
        ${table('🟦 First Forward sheet', groupsOf('main'), `Sheet ID: <code>${esc(settings.sheetId || '')}</code> · EIR = issuance log · StockDataa = stock (default range A1:M) · REPORT = performance (default range A1:BZ)`)}
        ${table('🟩 GV Partner sheet', groupsOf('gv'), `Sheet ID: <code>${esc(settings.gvSheetId || '')}</code> · GV Master = issuance (A1:X) · Tag Assignment = stock (A1:M) · GV REPORT = performance (A4:BE)`)}
        <div class="save-bar"><button class="btn primary" id="tabs-save">💾 Save tabs &amp; ranges</button><button class="btn" id="tabs-reload">↻ Reload data (Fresh Sync)</button><span class="dim small" id="tabs-msg"></span></div>`)}
      ${section('📊 Har Sheet Ka Data: Column & Row Range Selection <span class="dim">(Start to End Bounds)</span>', `
        <p class="dim small">Which rows and columns of each sheet you need, and up to where — customise it here for every sheet (e.g. Column A Row 1 up to Column M <code>A1:M</code> ya Row 4 se BE tak <code>A4:BE</code>). Save karne par Google Visualization proxy isi range me query karega.</p>
        <div class="range-config-grid">${rangeCards}</div>
        <div class="save-bar"><button class="btn primary" id="range-save-btn">💾 Save range settings</button></div>`)}
      ${section('🧭 GV column heading check <span class="dim">(GV Master / Tag Assignment / GV REPORT)</span>', `
        <p class="dim small">GV sheet me column aage-peeche hone par app <b>heading padh kar</b> picks the right column. Here you can see which column each field was read from — and a warning on any mismatch. This is the usual reason when a number looks wrong on the GV page.</p>
        <div id="gv-map-out">${gvMappingHtml()}</div>
        <div class="save-bar"><button class="btn" id="gv-map-check">🔎 Check now (GV data load)</button><span class="dim small" id="gv-map-msg"></span></div>`)}
      ${section('🟩 GV live data — kitni der me aaye', `
        <p class="dim small">GV ka <b>aaj ka live data (GV API se)</b> How soon new data should arrive on Home / GV pages. A bigger gap = less load on the GV API, but the number will change a little later. The ↻ button always fetches fresh data instantly.</p>
        <div class="form-grid">
          ${field('Refresh gap', `<select class="input" data-path="gvLiveEverySec">${[[60, '1 min (default)'], [120, '2 min'], [300, '5 min'], [600, '10 min'], [900, '15 min'], [1800, '30 min']].map(([v, l]) => `<option value="${v}" ${Number(settings.gvLiveEverySec || 60) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`, 'After saving, both the server and Home will run at this gap')}
        </div>
        ${saveBar('gvLiveEverySec')}`)}
      ${section('📦 GV stock API — kitni der me aaye', `
        <p class="dim small">GV ka <b>stock (Tag Assignment API se)</b> how often the server fetches it again. Every page that shows GV stock uses it. A bigger gap = less load on the API and the server; the API takes about 1–2 min per read.</p>
        <div class="form-grid">
          ${field('Refresh gap', `<select class="input" data-path="gvStockApiEverySec">${[[300, '5 min'], [600, '10 min'], [900, '15 min'], [1800, '30 min'], [3600, '60 min'], [21600, '6 hours'], [43200, '12 hours (default)']].map(([v, l]) => `<option value="${v}" ${Number(settings.gvStockApiEverySec || 43200) === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`, 'After saving, the server uses this gap from the next minute')}
        </div>
        ${saveBar('gvStockApiEverySec')}`)}
      ${section('🎯 GV CCH → Class mapping <span class="dim">(Admin controls)</span>', `
        <p class="dim small">GV Master ke <b>CCH / CCH_CLASS (Column G)</b> ke exact values ko yahan vehicle group me map. <b>VC5</b> ka matlab site ka Commercial bucket <b>VC5+</b> . For a blank group the existing VCLASS/CLASS fallback is used.</p>
        <div class="form-grid">
          ${check('gvClassCch.enabled', settings.gvClassCch?.enabled !== false, 'CCH mapping ON')}
          ${field('VC4 CCH values', `<input class="input mono" data-path="gvClassCch.groups.VC4" data-list value="${esc((settings.gvClassCch?.groups?.VC4 || []).join(', '))}" placeholder="e.g. CCH4, CAR, 4">`, 'Comma separated')}
          ${field('VC20 CCH values', `<input class="input mono" data-path="gvClassCch.groups.VC20" data-list value="${esc((settings.gvClassCch?.groups?.VC20 || []).join(', '))}" placeholder="e.g. CCH20, 20">`, 'Comma separated')}
          ${field('VC5 CCH values', `<input class="input mono" data-path="gvClassCch.groups.VC5" data-list value="${esc((settings.gvClassCch?.groups?.VC5 || []).join(', '))}" placeholder="e.g. CCH5, CCH6, CCH7">`, 'Comma separated · this is the VC5+ Commercial bucket')}
        </div>
        <div class="chip-row"><span class="chip on">Source: GV Master · Column G (CCH)</span><span class="chip">Fallback: VCLASS / CLASS</span><span class="chip">Admin controlled</span></div>
        <div class="save-bar"><button class="btn primary" data-save="gvClassCch">💾 Save CCH mapping</button><span class="dim small" id="save-msg-gvClassCch"></span></div>`)}
      ${section('💸 GV agent commission box <span class="dim">(Master search + TL / agent profile)</span>', `
        <p class="dim small">GV Master me <b>agent ID (A)</b> ke against <b>product ID (L)</b> ka <b>latest commission (M)</b> is shown from here — a small box in the profile and in the search dropdown <b>"VC4 max ₹130/tag"</b>. If the sheet, tab, column or product changes just change it here and Save.</p>
        <div class="form-grid">
          ${check('gvAgentCommission.enabled', settings.gvAgentCommission?.enabled !== false, 'Commission box ON')}
          ${field('Sheet link / ID', `<input class="input mono" data-path="gvAgentCommission.sheetLink" value="${esc(settings.gvAgentCommission?.sheetLink || '')}" placeholder="khaali = GV sheet (Settings me set wali)">`, 'The full Google Sheet link or just the ID')}
          ${field('Tab name', `<input class="input" data-path="gvAgentCommission.tab" value="${esc(settings.gvAgentCommission?.tab || 'GV Master')}" placeholder="GV Master">`, 'The tab that has the commission')}
          ${field('Product ID', `<input class="input mono" data-path="gvAgentCommission.productId" value="${esc(settings.gvAgentCommission?.productId || '100000007832')}" placeholder="100000007832">`, 'Only this product commission will be included')}
          ${field('Label', `<input class="input" data-path="gvAgentCommission.label" value="${esc(settings.gvAgentCommission?.label || 'VC4')}" placeholder="VC4">`, 'Display name (e.g. VC4)')}
          ${field('Agent ID column', `<input class="input mono" data-path="gvAgentCommission.agentCol" value="${esc(settings.gvAgentCommission?.agentCol || 'A')}" maxlength="3" placeholder="A">`, 'Default A')}
          ${field('Product ID column', `<input class="input mono" data-path="gvAgentCommission.productCol" value="${esc(settings.gvAgentCommission?.productCol || 'L')}" maxlength="3" placeholder="L">`, 'Default L')}
          ${field('Commission column', `<input class="input mono" data-path="gvAgentCommission.commissionCol" value="${esc(settings.gvAgentCommission?.commissionCol || 'M')}" maxlength="3" placeholder="M">`, 'Default M')}
          ${field('Date column (latest ke liye)', `<input class="input mono" data-path="gvAgentCommission.dateCol" value="${esc(settings.gvAgentCommission?.dateCol || 'P')}" maxlength="3" placeholder="P">`, 'Default P · the row with the newest date = latest')}
          ${field('TL ID column', `<input class="input mono" data-path="gvAgentCommission.tlCol" value="${esc(settings.gvAgentCommission?.tlCol || 'R')}" maxlength="3" placeholder="R">`, 'TL ke agents ka max nikalne ke liye · default R')}
          ${field('TL ID fallback column', `<input class="input mono" data-path="gvAgentCommission.tlFallbackCol" value="${esc(settings.gvAgentCommission?.tlFallbackCol ?? 'C')}" maxlength="3" placeholder="C">`, 'TL ID (R) khaali ho to · default C')}
          ${field('Agent name column', `<input class="input mono" data-path="gvAgentCommission.agentNameCol" value="${esc(settings.gvAgentCommission?.agentNameCol ?? 'B')}" maxlength="3" placeholder="B">`, 'Commission Payout page: agent ka naam')}
          ${field('TL name column', `<input class="input mono" data-path="gvAgentCommission.tlNameCol" value="${esc(settings.gvAgentCommission?.tlNameCol ?? 'D')}" maxlength="3" placeholder="D">`, 'Commission Payout page: TL ka naam')}
          ${field('Class column', `<input class="input mono" data-path="gvAgentCommission.classCol" value="${esc(settings.gvAgentCommission?.classCol ?? 'G')}" maxlength="3" placeholder="G">`, 'Agent ki class')}
          ${field('Class fallback column', `<input class="input mono" data-path="gvAgentCommission.classFallbackCol" value="${esc(settings.gvAgentCommission?.classFallbackCol ?? 'F')}" maxlength="3" placeholder="F">`, 'If the class is empty, this column (can be left empty)')}
          ${field('Currency', `<input class="input" data-path="gvAgentCommission.currency" value="${esc(settings.gvAgentCommission?.currency ?? '₹')}" maxlength="3" placeholder="₹">`, '')}
          ${field('Suffix', `<input class="input" data-path="gvAgentCommission.suffix" value="${esc(settings.gvAgentCommission?.suffix ?? '/tag')}" maxlength="12" placeholder="/tag">`, 'Amount ke baad (jaise /tag)')}
        </div>
        <div class="chip-row"><span class="chip on">Latest = sabse nayi date ki row</span><span class="chip">TL = TL + uske agents ka max</span><span class="chip">Server par 10 min cache · search instant</span></div>
        <div class="save-bar"><button class="btn primary" data-save="gvAgentCommission">💾 Save commission box</button><span class="dim small" id="save-msg-gvAgentCommission"></span></div>`)}
      ${section('📞 Agent mobile numbers <span class="dim">(FF + GV — kis sheet / tab se)</span>', `
        <p class="dim small">Agent ke mobile kahan se aayein — tag request (labels / dispatch), KPI lists ka Mobile column, robot. Only <b>sheet link + tab ka naam</b> do: system header padh kar <b>Agent ID</b>, <b>naam</b> (or First + Last name) and <b>Mobile</b> column <b>khud</b> recognises. If an agent has several rows, the number of the top (newest) row is used. The number from the Address tab / previous request is given priority over all of these.</p>
        <div class="form-grid">
          ${field('🟦 FF — sheet link / ID', `<input class="input mono" data-path="mobileSources.ff.sheetLink" value="${esc(settings.mobileSources?.ff?.sheetLink || '')}" placeholder="khaali = Agent Details - IDFC sheet">`, 'The full Google Sheet link or just the ID')}
          ${field('🟦 FF — tab', `<input class="input" data-path="mobileSources.ff.tab" value="${esc(settings.mobileSources?.ff?.tab || 'Sheet4')}" placeholder="Sheet4">`, 'Tab ka exact naam')}
          ${field('🟩 GV — sheet link / ID', `<input class="input mono" data-path="mobileSources.gv.sheetLink" value="${esc(settings.mobileSources?.gv?.sheetLink ?? '1LkYX746lGZQKhl5ueoKe3kYOo4SNtu47p5-jkVNUiBA')}" placeholder="GV mobile sheet">`, 'The full Google Sheet link or just the ID')}
          ${field('🟩 GV — tab', `<input class="input" data-path="mobileSources.gv.tab" value="${esc(settings.mobileSources?.gv?.tab || 'agent_Mobile Number')}" placeholder="agent_Mobile Number">`, 'Tab ka exact naam')}
        </div>
        <div class="chip-row"><span class="chip on">ID + Mobile column auto-detect</span><span class="chip">Only read access is needed on the sheet (share it with the Apps Script account)</span></div>
        <div class="ms-check-out small" id="ms-check-out"></div>
        <div class="save-bar"><button class="btn primary" data-save="mobileSources">💾 Save mobile sources</button><button class="btn" type="button" data-ms-check>🔍 Check — how many numbers were found</button><span class="dim small" id="save-msg-mobileSources"></span></div>`)}
      ${section('🧮 TVC → CCH classes <span class="dim">(Tag Request class-wise grid)</span>', `
        <p class="dim small">Har line: <b>TVC : CCH classes</b> (comma separated). Tag Request ke class-wise grid me count <b>TVC ke hisaab se</b> will be shown, and the counts of all CCH of that TVC will be added into it. A CCH not listed here goes into "Other".</p>
        <textarea class="input mono" id="tvc-groups-text" rows="7" placeholder="4 : VC4, VC20">${esc(((settings.tvcGroups && settings.tvcGroups.length) ? settings.tvcGroups : FF.config.tvcGroups || []).map((g) => g.tvc + ' : ' + (g.cch || []).join(', ')).join('\n'))}</textarea>
        <div class="save-bar"><button class="btn primary" id="tvc-groups-save">💾 Save TVC mapping</button><span class="dim small" id="save-msg-tvcGroups"></span></div>`)}
      ${(() => {
        const cm = { enabled: true, autoName: true, pairs: [], block: [], ...(settings.crossMerge || FF.config.crossMerge || {}) };
        const pairsTxt = (cm.pairs || []).map((x) => `${x.ff || ''} = ${x.gv || ''}`).join('\n');
        return section('🔗 FF + GV merge <span class="dim">(same insaan dono platform par)</span>', `
        <p class="dim small">Jo TL / agent <b>Both First Forward and GV</b> work, in Master Search they get one <b>🔗 FF + GV</b> option — issuance, stock and class-wise of both platforms in one table. Separate FF / GV options also remain.</p>
        <label class="chk"><input type="checkbox" id="cm-enabled" ${cm.enabled !== false ? 'checked' : ''}> FF + GV merge chalu</label><br>
        <span class="dim small">Auto merge is off — only the pairs added (confirmed) below are merged.</span>
        <div class="form-grid" style="margin-top:10px">
          <div class="fld" style="grid-column:1/-1"><span>Pakke jode (naam alag ho tab bhi) — <b>FF</b> aur <b>GV</b> choose from the dropdown → ➕ Add</span>
            <div class="cm-pick">
              <div class="cm-pick-col"><small>🟦 FF agent / TL</small><input class="input" id="cm-ff" placeholder="Type an FF name or ID…" autocomplete="off"></div>
              <div class="cm-pick-col"><small>🟩 GV agent / TL</small><input class="input" id="cm-gv" placeholder="Enter a GV name or ID…" autocomplete="off"></div>
              <button class="btn" type="button" id="cm-add">➕ Jodo</button>
            </div>
            <div id="cm-pair-list" class="cm-pair-list"></div>
            <textarea id="cm-pairs" hidden>${esc(pairsTxt)}</textarea>
          </div>
          <label class="fld" style="grid-column:1/-1"><span>Never merge (same name, different person) — one name or ID per line</span><textarea class="input mono" id="cm-block" rows="3" placeholder="RAM KUMAR">${esc((cm.block || []).join('\n'))}</textarea></label>
        </div>
        <div class="save-bar"><button class="btn primary" id="cm-save">💾 Save merge</button><button class="btn" id="cm-scan" type="button">🔍 View the same-name FF + GV list</button><span class="dim small" id="save-msg-crossMerge"></span></div>
        <div id="cm-scan-out" class="small" style="margin-top:8px"></div>`);
      })()}
      ${section('➕ Add a new tab <span class="dim">(optional)</span>', `
        <p class="dim small">If either Google Sheet has a new tab, you can add it here and give users access.</p>
        <div class="form-grid"><label class="fld"><span>Tab id (permission key)</span><input class="input" id="nt-id" placeholder="e.g. GV Tag Status"></label>
        <label class="fld"><span>Label</span><input class="input" id="nt-label" placeholder="GV Tag Status · detail"></label>
        <label class="fld"><span>Sheet tab name</span><input class="input" id="nt-tab" placeholder="GV Tag Status"></label>
        <label class="fld"><span>gid</span><input class="input" id="nt-gid" placeholder="optional"></label>
        <label class="fld"><span>Start Col</span><input class="input mono" id="nt-start-col" value="A" placeholder="A"></label>
        <label class="fld"><span>Start Row</span><input class="input mono" id="nt-start-row" value="1" placeholder="1"></label>
        <label class="fld"><span>End Col</span><input class="input mono" id="nt-end-col" placeholder="M or BE"></label>
        <label class="fld"><span>Group</span><select id="nt-group"><option>GV Partner</option><option>First Forward</option></select></label>
        <label class="fld"><span>Spreadsheet</span><select id="nt-source"><option value="gv">GV Partner sheet</option><option value="main">First Forward sheet</option></select></label></div>
        <div class="save-bar"><button class="btn primary" id="nt-add">➕ Add tab</button></div>`)}
      ${section('🧩 Access quick map', `<p class="dim small">Permission key = <code>sheet:&lt;Tab id&gt;</code>. These checkboxes appear in the access matrix.</p>
        <div class="chip-row">${tabs.map((t) => `<span class="chip ${t.enabled !== false ? 'on' : ''}">${esc(t.id)} → <code>sheet:${esc(t.id)}</code></span>`).join('')}</div>`)}`;
  }

  // ---- 🔐 Access matrix: pages + sheets × users ---------------------------------------------------
  async function accessTab(root) {
    const out = await A.api('/api/users');
    const users = out.users || [], perms = out.permissions || [];
    const groups = [...new Set(perms.map((p) => p.group))];
    const permsOf = (g) => perms.filter((p) => p.group === g);
    const head = `<tr><th class="mx-user" rowspan="2">User</th>${groups.map((g) => `<th class="mx-group" colspan="${permsOf(g).length}">${esc(g)}</th>`).join('')}<th rowspan="2">Quick</th></tr>
      <tr>${groups.map((g) => permsOf(g).map((p) => `<th class="mx-perm" title="${esc(p.label)}">${esc(p.label.replace(/^(Sheet · |First Forward · |GV Partner · )/, ''))}</th>`).join('')).join('')}</tr>`;
    const rows = users.map((u) => `<tr data-mx-row="${esc(u.username)}" class="${u.role === 'admin' ? 'is-admin' : ''}">
        <td class="mx-user">${A.avatarHtml(u, 'sm')}<div class="mx-user-info"><b>${esc(u.name || u.username)}</b><small class="dim">@${esc(u.username)}${u.approved ? '' : ' · pending'}</small><span class="badge ${u.role === 'admin' ? 'indigo' : 'gray'}">${u.role === 'admin' ? '👑 Admin' : 'User'}</span></div></td>
        ${groups.map((g) => permsOf(g).map((p) => `<td class="mx-cell"><input type="checkbox" data-mx-perm="${esc(p.key)}" ${u.role === 'admin' || (u.permissions || []).includes(p.key) ? 'checked' : ''} ${u.role === 'admin' ? 'disabled' : ''}></td>`).join('')).join('')}
        <td class="mx-quick"><button class="btn tiny" data-mx-all>All</button><button class="btn tiny" data-mx-ff>FF</button><button class="btn tiny" data-mx-gv>GV</button><button class="btn tiny" data-mx-none>None</button></td>
      </tr>`).join('');

    let requests = [];
    try { requests = (await A.api('/api/users/reset-requests')).requests || []; } catch { /* ignore */ }
    const reqHtml = requests.length ? requests.map((r) => `<div class="reset-row" data-reset="${esc(r.username)}">
        <span class="badge amber">🔑 password reset</span><b>${esc(r.name || r.username)}</b> <code>${esc(r.username)}</code>
        <small class="dim">${esc(r.email || '')}${r.mobile ? ` · ${esc(r.mobile)}` : ''} · requested ${U.timeLabel(new Date(r.at).getTime())}</small>
        ${r.code ? `<span class="code-pill" title="User ko ye code do (30 min valid)">code: <b>${esc(r.code)}</b></span>` : ''}
        <span class="btn-row"><button class="btn small" data-gen-code>${r.code ? '↻ New code' : '🎟️ Generate code'}</button><button class="btn small" data-reset-pw>🔑 New password</button><button class="btn small" data-dismiss>✕ Dismiss</button></span></div>`).join('')
      : '<p class="dim small">There are no reset requests right now. A user sends one via “Forgot password?” on the login page and it appears here.</p>';

    root.innerHTML = `${section('🔐 Access matrix <span class="dim">(who can see what)</span>', `
        <p class="dim small">Checkbox ticked = that user has that permission. Admin checkboxes stay disabled (admin has everything). Quick buttons: <b>All</b> = sab, <b>FF</b> = sirf First Forward, <b>GV</b> = sirf GV Partner, <b>None</b> = nothing. For Agent / TL Summary <b>FF Agent / TL Summary</b> aur <b>GV Agent / TL Summary</b> there are separate permissions — ticking both gives both accesses.</p>
        <div class="table-wrap matrix-wrap"><table class="tbl compact matrix"><thead>${head}</thead><tbody>${rows}</tbody></table></div>
        <div class="save-bar"><button class="btn primary" id="mx-save">💾 Save access</button><span class="dim small" id="mx-msg"></span></div>`)}
      ${section('🔑 Password reset requests', reqHtml)}
      ${section('⚡ Fast presets', `<p class="dim small">Set the access of all non-admin users in one click:</p>
        <div class="btn-row"><button class="btn" data-preset="all">All non-admin → sab access</button><button class="btn" data-preset="ff">All non-admin → sirf First Forward</button><button class="btn" data-preset="gv">All non-admin → sirf GV Partner</button><button class="btn" data-preset="view">All non-admin → read-only (view + export)</button></div>`)}`;

    const setRow = (row, fn) => row.querySelectorAll('[data-mx-perm]').forEach((cb) => { if (!cb.disabled) { cb.checked = fn(cb.dataset.mxPerm); } });
    const preset = (kind) => users.filter((u) => u.role !== 'admin').forEach((u) => {
      const row = U.$(`[data-mx-row="${u.username}"]`, root);
      if (!row) return;
      setRow(row, (k) => {
        const isSheet = k.startsWith('sheet:');
        const sheetId = isSheet ? k.slice(6) : '';
        if (kind === 'all') return true;
        if (kind === 'ff') return k.startsWith('gv') || k === 'gvAgentSummary' || (isSheet && FF.config.tabBy(sheetId) && (FF.config.tabBy(sheetId).group === 'GV Partner')) ? false : true;
        if (kind === 'gv') return (k.startsWith('gv') || k === 'gvAgentSummary' || k === 'compare') || (isSheet && FF.config.tabBy(sheetId) && FF.config.tabBy(sheetId).group === 'GV Partner');
        if (kind === 'view') return !['share', 'refresh', 'contacts'].includes(k) && k !== 'home' ? true : ['home'].includes(k);
        return false;
      });
    });
    U.$$('[data-preset]', root).forEach((b) => b.addEventListener('click', () => { preset(b.dataset.preset); U.toast('Preset lagaya — ab "Save access" dabao', 'ok'); }));
    root.addEventListener('click', async (e) => {
      const row = e.target.closest('[data-mx-row]');
      if (row) {
        const all = e.target.closest('[data-mx-all]'), none = e.target.closest('[data-mx-none]');
        if (all) { setRow(row, () => true); return; }
        if (none) { setRow(row, () => false); return; }
        if (e.target.closest('[data-mx-ff]')) { setRow(row, (k) => !((k.startsWith('gv') || k === 'gvAgentSummary' || k === 'compare') || (k.startsWith('sheet:') && (FF.config.tabBy(k.slice(6)) || {}).group === 'GV Partner'))); return; }
        if (e.target.closest('[data-mx-gv]')) { setRow(row, (k) => k.startsWith('gv') || k === 'gvAgentSummary' || k === 'compare' || (k.startsWith('sheet:') && (FF.config.tabBy(k.slice(6)) || {}).group === 'GV Partner')); return; }
      }
      const rr = e.target.closest('[data-reset]');
      if (rr) {
        const username = rr.dataset.reset;
        if (e.target.closest('[data-gen-code]')) {
          e.target.disabled = true;
          try { const out2 = await A.api(`/api/users/${encodeURIComponent(username)}/reset-code`, 'POST', {}); U.toast(`Code: ${out2.code} — user ko bata do`, 'ok'); await U.copyText(out2.code); await accessTab(root); }
          catch (err) { U.toast(err.message, 'err'); e.target.disabled = false; }
          return;
        }
        if (e.target.closest('[data-reset-pw]')) {
          const pw = prompt(`New password for ${username} (min 6 chars):`, Math.random().toString(36).slice(2, 10));
          if (!pw) return;
          try { await A.api(`/api/users/${encodeURIComponent(username)}`, 'PUT', { password: pw }); await A.api(`/api/users/reset-requests/${encodeURIComponent(username)}`, 'DELETE'); U.toast(`Password set ✓ — user ko bata do: ${pw}`, 'ok'); await U.copyText(pw); await accessTab(root); }
          catch (err) { U.toast(err.message, 'err'); }
          return;
        }
        if (e.target.closest('[data-dismiss]')) {
          try { await A.api(`/api/users/reset-requests/${encodeURIComponent(username)}`, 'DELETE'); U.toast('Request dismiss ✓', 'ok'); await accessTab(root); } catch (err) { U.toast(err.message, 'err'); }
        }
      }
    });
    const mxSave = U.$('#mx-save', root);
    mxSave.addEventListener('click', () => U.withButtonBusy(mxSave, async () => {
      const msg = U.$('#mx-msg', root);
      msg.textContent = 'Saving… waiting for server confirmation';
      try {
        for (const u of users) {
          if (u.role === 'admin') continue;
          const row = U.$(`[data-mx-row="${u.username}"]`, root);
          if (!row) continue;
          const permissions = [...row.querySelectorAll('[data-mx-perm]')].filter((cb) => cb.checked).map((cb) => cb.dataset.mxPerm);
          await A.api(`/api/users/${encodeURIComponent(u.username)}`, 'PUT', { permissions });
          u.permissions = permissions;
        }
        msg.textContent = `Saved ✓ ${U.timeLabel(Date.now())}`;
        U.toast('Access updated ✓', 'ok');
        if (users.some((u) => u.username === A.user.username)) { await A.refreshUser(); FF.app.renderSidebar(); }
      } catch (err) { msg.textContent = ''; U.toast(err.message, 'err'); }
    }, 'Saving access…'));
  }

  // ---- 🎛 Features tab: har feature ka ON/OFF + modify numbers (admin) ---------------------------
  function featuresTab() {
    const df = (defaults && defaults.features) || {};
    const f = { ...df, ...((settings && settings.features) || {}) };
    f.alerts = { ...(df.alerts || {}), ...(((settings && settings.features) || {}).alerts || {}) };
    const em = { ...((defaults && defaults.email) || {}), ...((settings && settings.email) || {}) };
    const routeDefaults = (defaults && defaults.notificationRoutes) || {};
    const routes = { ...routeDefaults, ...((settings && settings.notificationRoutes) || {}) };
    const c = (key, label, hint) => `<label class="check"><input type="checkbox" data-path="features.${key}" ${f[key] !== false ? 'checked' : ''}> <b>${label}</b>${hint ? `<br><small class="dim" style="margin-left:20px">${hint}</small>` : ''}</label>`;
    const a = (key, label, hint) => `<label class="check"><input type="checkbox" data-path="features.alerts.${key}" ${f.alerts[key] !== false ? 'checked' : ''}> <b>${label}</b>${hint ? `<br><small class="dim" style="margin-left:20px">${hint}</small>` : ''}</label>`;
    const n = (path, value, label, attrs) => field(label, numI(path, value, attrs || 'min="0" max="999"'));
    const uiCard = section('🎛 App features <span class="dim">(on / off)</span>', `
      <p class="dim small">You can switch every new/old feature on or off from here — you decide whether the user sees it. Notification types are separately in 👤 My account → 🔔 Notifications.</p>
      <div class="feat-grid">
        ${c('search', '🔍 Global search (Ctrl / ⌘ + K)', 'Topbar 🔍 button + ek box me pages, sheets, agents, TLs')}
        ${c('share', '📤 WhatsApp share buttons', 'Dashboard / Trend / Stock header ke 📤 + pivot share-row')}
        ${c('targetBar', '🎯 Dashboard target progress bar', 'A coloured MTD vs target bar (set the target on the Targets page)')}
        ${c('stockTrend', '📉 Stock trend chart', 'Stock page par last-30-din ka line chart (server snapshots)')}
        ${c('tlCover', '📈 TL-wise cover list', 'Stock page — kam cover wale TLs upar, band emoji ke saath')}
        ${c('recon', '🧾 Stock in vs issued', 'Stock page — MTD issuance + stock change se approx in-flow')}
        ${c('loginHistory', '🕘 Login history table', 'In the Users tab: when, with which login ID, from which IP (last 20)')}
        ${c('pendingBadge', '⏳ Pending-approvals badge', 'Sidebar Settings par pending signup count')}
        ${c('updateToast', '🔄 “Update available” toast', 'Server version badle to app me Reload banner')}
        ${c('backupReminder', '☁️ Settings backup reminder', `Daily info alert when the backup is old — age threshold → ⚙️ below`)}
        ${c('weekCompare', '🗓 Same-day-last-week KPI', 'Dashboard par “aaj vs pichhle hafte ke same din” comparison')}
        ${c('agedStock', '🧓 Aged stock buckets', 'Stock page — 0-15 / 16-30 / 31-60 / 60+ day old stock')}
        ${c('auditLog', '📜 Audit log', 'A 📜 tab in Settings — login, settings, users, OTP, everything (admin only)')}
        ${c('announcements', '📢 Announcement composer', 'Settings me sab users ko ek saath broadcast karne ka box')}
        ${c('tlGoals', '🎯 TL monthly goals', 'Targets page TL rollup me goal column + admin editable goals')}
        ${c('otp2fa', '🔐 OTP on new-IP login', 'Naye IP par login = 6-digit OTP email (SMTP set ho tabhi) — known device par seedha login')}
        ${c('badges', '🏅 Weekly badges + rank card', 'Performance page — 🥇🥈🥉 top agents/TL + ek click me shareable image')}
        ${c('voiceSummary', '🗣️ Voice summary (Hindi)', 'A 🔊 button on the dashboard — reads out today numbers (browser TTS)')}
        ${c('askBox', '🤖 Sawal-jawab box', 'Type “today VC4?” / “Rahul MTD” in Search (Ctrl+K) — get a direct answer')}
        ${c('teamMap', '🗺 Team map', 'Admin sidebar page — location share karne walo ka distance map (office se)')}
        ${c('personalLinks', '🔗 Personal links', 'Har agent/TL ka secret read-only performance link — Settings me 🔗 tab')}
        ${c('customAlerts', '🗓 Custom alert scheduler', 'Your own reminders/status — in the bell at a fixed time daily / every Monday / every month')}
        ${c('smartNotifications', '🧠 Smart notifications / Action Center', 'Combines important problems into one actionable alert — avoids duplicates/noise')}
        ${c('championEmail', '🥇 Champion certificate email', 'Email the top agents of the month their certificate via SMTP (only when SMTP is set)')}
        ${c('followupTracker', '⏰ Follow-up tracker', 'Silent agents + due agent/TL notes — roz owner timeline reminder')}
        ${c('dispatchPlan', '🎯 Suggested dispatch cards', 'High + Medium priority agents: cover din + suggested tag qty (GV + FF)')}
        ${c('masterSearch', '🔎 Master search bar', 'Topbar + Home panel — naam, TL, ID, GV ID, barcode, tag ID sab ek search me (dropdown suggestions + kundli cards)')}
        ${c('tabHeartbeat', '🟢 Live tab heartbeat', 'Browser tab title me live aaj ka tag count + top agent (doosre tab me bhi pulse)')}
        ${c('themePacks', '🎨 Theme packs', 'Topbar 🎨 — Default · Neon · Glass · Diwali festive · Gold · Mono')}
        ${c('sparklines', '📈 KPI sparklines', 'Dashboard ke KPI cards ke andar mini trend chart')}
        ${c('chatCharts', '🤖 Chat me charts', 'Assistant se “last 7 days ka graph” pucho — jawab ke saath chart')}
      </div>${saveBar('feat-ui')}`);
    const alertCard = section('🔴 Alert automation <span class="dim">(server-side — it runs even when the app is closed)</span>', `
      <div class="feat-grid">
        ${a('lowCover', '🔴 VC4 low-cover alert', 'Immediately when a cover band worsens + daily in the red zone (bands → 📐 Thresholds)')}
        ${a('midMonth', '🎯 Mid-month target miss', 'Window me ek baar — pace 40%+ peeche ho to warning')}
        ${a('inactive', '💤 Weekly inactive users', 'Har Monday 9 AM IST — 3+ din silent users ki list')}
        ${a('zeroDay', '⚠️ Zero-day / sharp-drop', 'Raat 9 IST — aaj 0 issuance ya avg se bahut kam')}
        ${a('newLoginIp', '🔐 Naye IP se login', 'Known IPs se bahar naye IP par login par admin alert')}
        ${a('anomaly', '📉 Agent anomaly (raat 9)', 'Alert if an agent suddenly drops to 0 / very low — threshold % ⚙️ below')}
        <label class="check"><input type="checkbox" data-path="features.tlAnomaly" ${f.tlAnomaly !== false ? 'checked' : ''}> <b>🏆 TL anomaly (raat 9)</b><br><small class="dim" style="margin-left:20px">Poori team ka issuance achanak gira ho to TL-level alert — threshold same %</small></label>
      </div>
      <p class="dim small">If you also want the ON/OFF of these alerts on your own phone, go to 👤 My account → 🔔 Notifications <b>🔴 Critical alerts</b> type bhi ON rakho.</p>${saveBar('feat-alerts')}`);
    const routeLabels = [
      ['dailyDigest', '🌅 Daily digest', 'Roz ka FF/GV + stock summary'],
      ['monthlyReport', '📅 Monthly report', 'Last month FF vs GV comparison'],
      ['lowStock', '🔴 Low-stock / cover alert', 'VC4 cover band low hone par'],
      ['midMonth', '🎯 Mid-month target miss', 'Target pace se peeche hone par'],
      ['zeroDay', '⚠️ Zero-day / sharp drop', 'Aaj issuance zero ya bahut kam'],
      ['userLive', '👁 User / employee live activity', 'Search, click, page, tab switch — instant (2.5s batch)'],
      ['entityUpdate', '🎯 Direct agents + TLs updates', 'When the issuance / stock of GV/FF direct agents and TLs changes'],
      ['agentAnomaly', '📉 Agent anomaly', 'Agent ka issuance achanak girne par'],
      ['tlAnomaly', '🏆 TL anomaly', 'Team issuance achanak girne par'],
      ['followup', '⏰ Follow-up list', 'Silent agents ki daily list'],
      ['champion', '🥇 Monthly champions', 'Champion email ke baad winner notification'],
      ['reportUpdate', '🔄 Sheet/report update', 'Google Sheet me fresh rows aane par'],
      ['dataArrival', '📥 New data arrived', 'New rows in EIR, StockDataa, Tag Assignment or GV Master, and the toll debit import, with counts (app notification + robot)'],
      ['stockOut', '📦 Stock out (direct agents + TLs)', 'A direct agent or a TL team has run out of VC4 stock or of all stock'],
      ['eirLate', '⏰ EIR late', 'No new EIR rows by 11 AM IST (one alert a day)'],
      ['newAgents', '🆕 New agents in Sheet4', 'New agent IDs added to the Agent master (checked every 3 hours)'],
      ['inactiveUsers', '💤 Inactive app users', 'Dashboard login inactivity report'],
      ['backupReminder', '☁️ Backup reminder', 'When the settings backup is old'],
      ['smartAlert', '🧠 Smart Action Center', 'Combined actionable alert — target pace, stock cover, zero issuance, pending requests'],
      ['tagRequest', '🏷️ Tag Request (employee link / form)', 'On a new tag request: confirmation to the admin + the employee'],
      ['personalLink', '🔗 Personal link activity', 'Login, search, page open and downloads on personal links']
    ];
    const routeOptions = (value) => [['admin', '👑 Admin only'], ['users', '👥 Users only'], ['both', '📢 Admin + users'], ['off', '⛔ No one']]
      .map(([v, label]) => `<option value="${v}" ${value === v ? 'selected' : ''}>${label}</option>`).join('');
    const routesCard = section('🔔 Notification audience <span class="dim">(the admin decides: who gets what)</span>', `
      <p class="dim small">Select the bell + browser/mobile push audience for every automated event. <b>Users</b> = all approved non-admin users whose account has notification access and whose personal master switch is ON. Login/password/security events always stay personal/admin-only for privacy.</p>
      <div class="notify-route-grid">${routeLabels.map(([key, label, hint]) => `<label class="notify-route"><span><b>${label}</b><small>${hint}</small></span><select class="input" data-path="notificationRoutes.${key}">${routeOptions(routes[key] || routeDefaults[key] || 'admin')}</select></label>`).join('')}</div>
      ${saveBar('feat-routes')}`);
    const modsCard = section('⚙️ Alert modify <span class="dim">(tune the numbers)</span>', `
      <div class="form-grid">
        ${n('features.digestHour', f.digestHour, '🌅 Digest hour (IST)', 'min="0" max="23"')}
        ${n('features.midFrom', f.midFrom, '🎯 Mid-month window: from (tareekh)', 'min="1" max="28"')}
        ${n('features.midTo', f.midTo, 'Mid-month window: to (tareekh)', 'min="2" max="31"')}
        ${n('features.midGapPct', f.midGapPct, '🎯 Kitna % peeche = alert (%)', 'min="5" max="90"')}
        ${n('features.zeroDropPct', f.zeroDropPct, '⚠️ Sharp-drop threshold (%) — 0 = zero-day only', 'min="0" max="90"')}
        ${n('features.backupDays', f.backupDays, '☁️ Backup reminder age (din)', 'min="1" max="120"')}
        ${n('features.anomalyPct', f.anomalyPct, '📉 Anomaly: avg se kitna % neeche = alert', 'min="10" max="95"')}
        ${n('features.championHour', f.championHour ?? 10, '🥇 Champion email hour (IST)', 'min="0" max="23"')}
        ${n('features.championTop', f.championTop ?? 3, '🥇 How many top champions (1-10)', 'min="1" max="10"')}
        ${n('features.followupDays', f.followupDays ?? 3, '⏰ Follow-up: how many silent days = alert', 'min="1" max="30"')}
        ${n('features.followupHour', f.followupHour ?? 10, '⏰ Follow-up hour (IST)', 'min="0" max="23"')}
        ${n('features.smartTargetGapPct', f.smartTargetGapPct ?? 25, '🧠 Smart target gap (%)', 'min="5" max="80"')}
        ${n('features.smartZeroAfterHour', f.smartZeroAfterHour ?? 12, '🧠 Smart 0-issuance check hour (IST)', 'min="8" max="23"')}
        ${n('features.smartMinPrevAvg', f.smartMinPrevAvg ?? 5, '🧠 Minimum previous avg for 0-issuance alert', 'min="1" max="100"')}
        ${n('features.smartCooldownHours', f.smartCooldownHours ?? 6, '🧠 Same Smart issue repeat gap (hours)', 'min="1" max="48"')}
      </div>
      <p class="dim small">Cover bands (🔴/🟠/🟡) and “went quiet” days → <b>📐 Thresholds</b> tab. Digest ON/OFF type → 🔔 Notifications. 🎯 Suggested dispatch/tags days and style → above <b>🎯 Suggested dispatch / tags</b> card.</p>${saveBar('feat-mods')}`);
    const smode = f.suggestMode === 'net' || f.suggestMode === 'gross' ? f.suggestMode : 'both';
    const suggestCard = section('🎯 Suggested dispatch / tags <span class="dim">(how many days · how to display)</span>', `
      <p class="dim small">Har jagah — master search (TLS + agents), profile drawer, Performance, GV dispatch plan, Direct Agents — suggested qty <b>run-rate</b> (avg VC4/day). Two criteria are available: <b>Stock ke baad</b> = avg/day × din − current stock · <b>Without subtracting stock</b> = avg/day × din.</p>
      <div class="form-grid">
        ${field('🗓️ Suggest how many days (target cover)', numI('features.suggestDays', f.suggestDays ?? 15, 'min="3" max="90"'), 'Default 15 din · 30 karoge to 30 din ke run-rate par requirement dikhegi')}
        ${field('👁️ How to display', `<select class="input" data-path="features.suggestMode">
          <option value="both" ${smode === 'both' ? 'selected' : ''}>Show both — after stock + without stock (recommended)</option>
          <option value="net" ${smode === 'net' ? 'selected' : ''}>Only stock ke baad (net = avg × din − stock)</option>
          <option value="gross" ${smode === 'gross' ? 'selected' : ''}>Without subtracting stock only (gross = avg × days)</option>
        </select>`, '“Dono” chunne par har jagah net ke saath “w/o stock” figure bhi dikhega')}
      </div>
      <p class="dim small">Example: avg 10/day · stock 40 · target 30 din → <b>stock ke baad</b> = 10×30−40 = <b>260</b> · <b>without stock</b> = 10×30 = <b>300</b>.</p>${saveBar('feat-suggest')}`);
    const waCard = section('📤 WhatsApp share number', `
      <div class="form-grid">${field('Direct number (blank = WhatsApp share picker)', txt('features.waNumber', f.waNumber || '', 'placeholder="9198xxxxxxxx00 · country code ke saath" inputmode="tel"'))}</div>
      <p class="dim small">If the number is blank, WhatsApp opens its own contact picker. The team number of the Contacts tab is used as a fallback.</p>${saveBar('feat-wa')}`);
    const provOpt = (v, label) => `<option value="${v}" ${(em.provider || 'auto') === v ? 'selected' : ''}>${label}</option>`;
    const emailCard = section('📧 Email <span class="dim">(OTP · digest · report · certificates)</span>', `
      <div class="mail-status" id="em-status"><span class="dim small">Email status loading…</span></div>
      <label class="check" style="margin-bottom:6px"><input type="checkbox" data-path="features.emailDigest" ${f.emailDigest ? 'checked' : ''}> <b>Also send the digest by email</b> <small class="dim">(push ke saath-saath subah ka summary email par)</small></label>
      <label class="check" style="margin-bottom:6px"><input type="checkbox" data-path="features.weeklyEmail" ${f.weeklyEmail === true ? 'checked' : ''}> <b>📬 Weekly auto-digest email (admin on/off)</b> <small class="dim">— har Monday, pichhle Mon–Sun ka FF/GV summary + stock. Hour → ⬇️ neeche</small></label>
      <label class="check" style="margin-bottom:6px"><input type="checkbox" data-path="features.emailReport" ${f.emailReport === true ? 'checked' : ''}> <b>📊 Roz ka scheduled report email (HTML + CSV)</b> <small class="dim">— last-14-din table, CSV attach. Hour → ⬇️ neeche</small></label>
      <div class="form-grid">
        ${field('Weekly email hour (IST)', numI('features.weeklyEmailHour', f.weeklyEmailHour ?? 9, 'min="0" max="23"'))}
        ${field('Report email hour (IST)', numI('features.emailReportHour', f.emailReportHour ?? 21, 'min="0" max="23"'))}
        ${field('To (comma-separated)', txt('email.to', em.to || '', 'placeholder="boss@x.com, team@x.com"'), 'Digest / report / certificate in emails par jayenge')}
        ${field('From (name <email>)', txt('email.from', em.from || '', 'placeholder="Dashboard <alerts@yourdomain.com>"'), 'SMTP: the same Gmail in Gmail · Resend/Brevo: verified sender · Apps Script: ignored (sent from the Gmail account, only the name is used)')}
        ${field('Email provider', `<select class="input" data-path="email.provider" id="em-provider">${provOpt('auto', '🤖 Auto — jo configured hai sab try (recommended)')}${provOpt('appsscript', '🟢 Google Apps Script (Gmail) — HTTPS, free, works on Render')}${provOpt('smtp', '📮 SMTP (Gmail / Outlook / apna server)')}${provOpt('resend', '⚡ Resend API (HTTPS)')}${provOpt('brevo', '📨 Brevo API (HTTPS)')}</select>`, 'SMTP ports are blocked on Render FREE — choose Apps Script / Resend / Brevo there')}
      </div>
      <details class="mail-adv" ${em.host || ['smtp'].includes(em.provider) ? 'open' : ''}><summary><b>📮 SMTP settings</b> <small class="dim">(sirf tab jab SMTP use karna ho)</small></summary>
        <div class="form-grid">
          ${field('SMTP host', txt('email.host', em.host || '', 'placeholder="smtp.gmail.com"'))}
          ${field('Port', numI('email.port', em.port || 587, 'min="1" max="65535"'), '587 = STARTTLS (TLS unchecked) · 465 = implicit TLS (checked)')}
          ${field('TLS (465 / implicit)', `<input type="checkbox" data-path="email.secure" ${em.secure ? 'checked' : ''}>`)}
          ${field('User', txt('email.user', em.user || '', 'autocomplete="off"'))}
          ${field('Password / app password', `<input class="input" type="password" data-path="email.pass" value="${esc(em.pass || '')}" autocomplete="new-password">`, 'Gmail App Password — spaces ho to chalega')}
        </div>
      </details>
      <details class="mail-adv" ${em.resendKey || em.brevoKey ? 'open' : ''}><summary><b>⚡ Resend / 📨 Brevo API keys</b> <small class="dim">(optional — the env var RESEND_API_KEY / BREVO_API_KEY also works)</small></summary>
        <div class="form-grid">
          ${field('Resend API key', `<input class="input" type="password" data-path="email.resendKey" value="${esc(em.resendKey || '')}" autocomplete="new-password" placeholder="re_…">`, 'From = verified domain ka email')}
          ${field('Brevo API key', `<input class="input" type="password" data-path="email.brevoKey" value="${esc(em.brevoKey || '')}" autocomplete="new-password" placeholder="xkeysib-…">`, 'From = Brevo me verified sender')}
        </div>
      </details>
      <div class="save-bar"><button class="btn primary" data-save="feat-email">💾 Save</button><button class="btn" id="em-test">📧 Send a test email</button><button class="btn" id="em-diag">🩺 Diagnose</button><span class="dim small" id="save-msg-feat-email"></span></div>
      <div id="em-diag-out" class="mail-diag" hidden></div>
      <div class="mail-help">
        <p class="dim small"><b>🟢 Sabse aasaan (Render free par bhi):</b> Google Apps Script relay. The same script as storage is used — <code>google-apps-script/Code.gs</code> paste the new code of → ▶ Run <code>authorizeMail</code> (Allow) → Deploy → Manage deployments → Edit → <b>New version</b>. Provider = Auto/Apps Script, <b>To</b> bharo, Test dabao. Gmail limit ≈ 100 mail/din.</p>
        <p class="dim small"><b>📮 SMTP:</b> Gmail → host <code>smtp.gmail.com</code>, port <b>587</b> + TLS unchecked, ya <b>465</b> + TLS checked; App Password (2-Step Verification ON). <b>The Render free plan blocks SMTP (since 26 Sep 2025)</b> — Diagnose will tell you whether the port is open. “Test email” first confirms a durable save, then sends.</p>
      </div>`);
    const announceCard = section('📢 Announcement <span class="dim">(sab users ko ek message)</span>', `
      <p class="dim small">Type and send — it will show instantly in the bell panel of all logged-in users (like a broadcast). Here is the preview:</p>
      <textarea class="input" id="an-text" rows="3" maxlength="500" placeholder="e.g. Everyone has the monthly meeting tomorrow at 11 AM — attendance is mandatory."></textarea>
      <div class="save-bar" style="margin-top:8px"><button class="btn primary" id="an-send">📢 Broadcast</button><span class="dim small" id="an-msg"></span></div>`);
    const mapCard = section('🗺 Office location <span class="dim">(team map ka center)</span>', `
      <p class="dim small">The Team map (🗺 sidebar page) treats the coordinates here as the “office” — each user distance is calculated from it. Open the office in Google Maps → enter the lat,lng shown in the URL here.</p>
      <div class="form-grid">
        ${field('Office latitude', numI('features.officeLat', f.officeLat ?? 0, 'step="0.000001" min="-90" max="90"'))}
        ${field('Office longitude', numI('features.officeLng', f.officeLng ?? 0, 'step="0.000001" min="-180" max="180"'))}
      </div>${saveBar('feat-map')}`);
    const schedOn = f.customAlerts !== false;
    const schedCard = section('🗓 Custom alert scheduler <span class="dim">(reminders · status messages)</span>', `
      <p class="dim small">Jaise chaho waise yaad dilao — <b>roz</b>, <b>har {weekday}</b> (e.g. Somwar), ya <b>har months ki tareekh</b> par fixed IST hour. Text me <code>{today}</code> (aaj ke tags) · <code>{mtd}</code> (MTD total) · <code>{date}</code> you can use. Target = admin only or <b>sab users (broadcast)</b>.</p>
      ${schedOn ? '' : '<p class="check" style="background:#fef3c7;border:1px solid #fcd34d;border-radius:10px;padding:8px 12px;margin-bottom:10px">⏸️ The scheduler is off — turn it ON from Features for reminders to go out.</p>'}
      <div class="finder-row" style="margin-bottom:8px">
        <input class="input" id="sc-title" placeholder="Title — e.g. Aaj ka status" style="min-width:170px" maxlength="60">
        <input class="input" id="sc-text" placeholder='Message — e.g. "{today} tags today (MTD {mtd}) — everyone, complete your target!"' style="min-width:280px" maxlength="240">
        <select class="input" id="sc-kind" style="width:auto"><option value="daily">Roz</option><option value="weekly">Har hafte</option><option value="monthly">Every month</option></select>
        <select class="input" id="sc-when" style="width:auto"></select>
        <select class="input" id="sc-target" style="width:auto"><option value="admin">Admin only</option><option value="broadcast">Sab users</option></select>
        <button class="btn primary" id="sc-add">➕ Schedule add</button>
      </div>
      <div id="sched-list">${schedListHtml((settings && settings.schedules) || [])}</div>
      <div class="save-bar" style="margin-top:8px">
        <button class="btn" id="ch-fire" title="Send the champion certificate over SMTP now (test)">🥇 Send the Champion email now</button>
        <button class="btn" id="fu-fire" title="Check the follow-up list now + send a notification">⏰ Run the follow-up now</button>
        <span class="dim small" id="save-msg-feat-sched"></span>
      </div>
      <p class="dim small">The Champion email needs SMTP (📧 Email card above). Follow-up = those whose last issuance is N+ days old.</p>`);
    return `${uiCard}${suggestCard}${alertCard}${routesCard}${modsCard}${waCard}${emailCard}${announceCard}${mapCard}${schedCard}`;
  }

  // ---- 🗓 schedule list (features tab) ---------------------------------------------------------
  function schedWhenLabel(s) {
    const DAYS = ['Ravivar', 'Somwar', 'Mangalwar', 'Budhwar', 'Guruwar', 'Shukrawar', 'Shanivar'];
    if (s.kind === 'weekly') return `${DAYS[Number(s.weekday) || 0]} ${Number(s.hour) || 0}:00`;
    if (s.kind === 'monthly') return `Every month ${Number(s.day) || 1} tareekh · ${Number(s.hour) || 0}:00`;
    return `Roz ${Number(s.hour) || 0}:00`;
  }
  function schedListHtml(list) {
    if (!list.length) return '<p class="dim">No schedules yet — add a title + message above and add it.</p>';
    const KIND = { daily: '🔁 Roz', weekly: '📅 Hafte', monthly: '🗓 Months' };
    return `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Kab</th><th>Title</th><th>Message</th><th>Target</th><th>Status</th><th></th></tr></thead><tbody>
      ${list.map((s) => `<tr>
        <td>${KIND[s.kind] || '🔁'} <b>${esc(schedWhenLabel(s))}</b></td>
        <td><b>${esc(s.title || '')}</b></td>
        <td class="small">${esc(String(s.text || '').slice(0, 60))}</td>
        <td class="small">${s.target === 'broadcast' ? '📢 Sabko' : '👑 Admin'}</td>
        <td>${s.enabled === false ? '<span class="badge red">OFF</span>' : '<span class="badge">ON</span>'}</td>
        <td class="num" style="white-space:nowrap">
          <button class="btn small sc-fire" data-id="${esc(s.id)}" title="Send now (test)">▶️</button>
          <button class="btn small sc-tog" data-id="${esc(s.id)}">${s.enabled === false ? '▶️ ON' : '⏸️'}</button>
          <button class="btn small sc-del" data-id="${esc(s.id)}">🗑</button>
        </td></tr>`).join('')}
      </tbody></table></div>`;
  }

  // ---- 📜 Audit log (admin) ---------------------------------------------------------------------------
  async function auditTab(body) {
    let entries = [];
    try { entries = (await A.api('/api/audit')).entries || []; } catch (err) { body.innerHTML = U.errorBox(err); return; }
    if (!entries.length) { body.innerHTML = `<div class="card"><p class="dim">No audit entries yet — they will appear here as soon as someone logs in, changes settings or creates a user.</p></div>`; return; }
    const actions = [...new Set(entries.map((e) => e.action))].sort();
    body.innerHTML = `<div class="card">
      <div class="page-head" style="margin-bottom:8px"><div><h2>📜 Audit log <span class="dim small">(last ${entries.length})</span></h2>
      <p class="sub">Who did what and when — login/OTP, settings, users, announcements, email sends. The server keeps the last 400 entries.</p></div></div>
      <div class="form-grid" style="max-width:420px">${field('Action filter', `<select class="input" id="au-filter"><option value="">Sab</option>${actions.map((a2) => `<option value="${esc(a2)}">${esc(a2)}</option>`).join('')}</select>`)}</div>
      <div class="table-wrap" style="max-height:70vh;overflow:auto;margin-top:10px"><table class="table" id="au-table"><thead><tr><th>⏰ When</th><th>👤 Who</th><th>Action</th><th>Target</th><th>IP / note</th></tr></thead><tbody>
      ${entries.map((e) => `<tr data-action="${esc(e.action)}"><td class="mono small">${esc((e.at || '').replace('T', ' ').slice(0, 19))}</td><td><b>${esc(e.actor || '—')}</b>${e.role ? ` <span class="dim small">${esc(e.role)}</span>` : ''}</td><td>${esc(e.action)}</td><td class="mono small">${esc(e.target || '')}</td><td class="small dim">${esc(e.ip || '')}${e.note ? ` · ${esc(e.note)}` : ''}</td></tr>`).join('')}
      </tbody></table></div></div>`;
    const sel = U.$('#au-filter', body);
    sel.addEventListener('change', () => {
      U.$$('#au-table tbody tr', body).forEach((tr) => { tr.hidden = !!sel.value && tr.dataset.action !== sel.value; });
    });
  }

  // ---- 🔗 Personal links (admin) — agent/TL ka secret read-only URL + Access Control + Auth ----
  const PL_SECTIONS_META = [
    { key: 'overview', icon: '📊', label: 'Overview & KPIs' },
    { key: 'stock', icon: '📦', label: 'Class-wise Stock' },
    { key: 'issuance', icon: '📅', label: 'Date & Agent Issuance' },
    { key: 'performance', icon: '🏆', label: 'Performance & Growth' },
    { key: 'insights', icon: '🧠', label: 'Insights (inactive · growth · de-growth)' },
    { key: 'ageing', icon: '⏳', label: 'Stock Ageing' },
    { key: 'requests', icon: '🏷️', label: 'My Tag Requests (status)' },
    { key: 'export', icon: '⬇', label: 'CSV & PDF Download' }
  ];
  async function linksTab(body, redraw) {
    const draw = async () => { if (typeof redraw === 'function') await redraw(); else await linksTab(body); };
    let links = [];
    let plDef = { requireAuth: true, sections: PL_SECTIONS_META.map((s) => s.key) };
    let plAlerts = { login: true, failed: true, open: true, search: true, tab: false, export: true, logout: true };
    try {
      const res = await A.api('/api/personal-links');
      links = res.links || [];
      if (res.alerts) plAlerts = res.alerts;
      if (res.defaults) plDef = res.defaults;
    } catch (err) { body.innerHTML = U.errorBox(err); return; }
    const on = !settings || !settings.features || settings.features.personalLinks !== false;
    const origin = location.origin;
    const offBanner = on ? '' : '<p class="check" style="background:#fef3c7;border:1px solid #fcd34d;border-radius:10px;padding:8px 12px;margin-bottom:10px">⏸️ Feature <b>band</b> — all links will now return 404. <a href="#/settings?tab=features">🎛 Features → turn Personal links ON</a>.</p>';
    const defSecs = Array.isArray(plDef.sections) ? plDef.sections : PL_SECTIONS_META.map((s) => s.key);
    const secCheckboxes = (prefix, activeList) => PL_SECTIONS_META.map((s) => `<label class="chip ${activeList.includes(s.key) ? 'on' : ''}" style="cursor:pointer;display:inline-flex;align-items:center;gap:5px"><input type="checkbox" data-${prefix}-sec="${s.key}" ${activeList.includes(s.key) ? 'checked' : ''}> ${s.icon} ${esc(s.label)}</label>`).join('');
    const wireSectionGroup = (host, selector, dataKey) => {
      const boxes = [...host.querySelectorAll(selector)];
      const exportBox = boxes.find((cb) => cb.dataset[dataKey] === 'export');
      const hasView = () => boxes.some((cb) => cb.dataset[dataKey] !== 'export' && cb.checked);
      const sync = (changed) => {
        if (changed && changed === exportBox && changed.checked && !hasView()) {
          changed.checked = false;
          U.toast('For exports, first allow at least one report section.', 'warn');
        }
        if (!hasView() && exportBox) {
          if (exportBox.checked) {
            exportBox.checked = false;
            U.toast('Last report section hatane par exports bhi band ho gaye.', 'info');
          }
          exportBox.disabled = true;
          if (exportBox.closest('.chip')) exportBox.closest('.chip').title = 'Enable at least one report section before allowing exports';
        } else if (exportBox) {
          exportBox.disabled = false;
          if (exportBox.closest('.chip')) exportBox.closest('.chip').title = 'Download access for the report sections allowed above';
        }
        boxes.forEach((cb) => { const chip = cb.closest('.chip'); if (chip) chip.classList.toggle('on', cb.checked); });
      };
      boxes.forEach((cb) => cb.addEventListener('change', () => sync(cb)));
      sync(null);
    };

    body.innerHTML = `<div class="card">
      <div class="page-head" style="margin-bottom:8px"><div><h2>🔗 Personal links <span class="dim small">(read-only · ID + Mobile Auth · Custom Access)</span></h2>
      <p class="sub">First Forward ya GV agent/TL ka personal portal URL — Class-wise Stock, Date &amp; Agent Issuance, Performance, Stock Ageing tabs + CSV/PDF download. Jab TL/Agent link kholega to <b>TL/Agent ID + Mobile Number</b> se verify hokar khulega.</p></div></div>
      ${offBanner}
      <div class="card compact-card" style="margin-bottom:12px;background:var(--bg-subtle,#f8fafc)">
        <div class="card-head"><h3>➕ Create a New Personal Link</h3><span class="dim small">Choose a name → set the registered ID, mobile and allowed sections</span></div>
        <div class="finder-row" style="margin-bottom:10px;flex-wrap:wrap;gap:8px">
          <select class="input" id="pl-source" style="width:auto"><option value="ff">🟦 First Forward</option><option value="gv">🟩 GV Partner</option></select>
          <select class="input" id="pl-kind" style="width:auto"><option value="agent">🧑‍💼 Agent</option><option value="tl">👥 TL</option></select>
          <div class="finder-input" style="min-width:240px;flex:1"><span class="finder-ico">🔎</span><input class="input" id="pl-name" placeholder="Type a name and choose a suggestion" maxlength="80"></div>
          <input class="input" id="pl-person-id" placeholder="🪪 TL / Agent ID (For Auth)" style="width:190px" maxlength="40">
          <input class="input" id="pl-mobile" type="tel" inputmode="numeric" placeholder="📱 10-digit Mobile" style="width:170px" maxlength="14">
          <button class="btn primary" id="pl-create">🔗 New link banao</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:6px">
          <span class="dim small"><b>🎛️ Link Access Sections:</b></span>
          ${secCheckboxes('new', defSecs)}
          <span class="badge blue" title="Server-side check is mandatory">🔐 ID + registered mobile verification is always required</span>
        </div>
        <span class="dim small" id="pl-msg" style="display:block;margin-top:6px"></span>
      </div>

      <div class="card compact-card" style="margin-bottom:12px" id="pt-card">
        <div class="card-head"><h3>🚪 Common Login Link <span class="dim small">(one link for everyone)</span></h3><span class="dim small">Give everyone this one link — the agent/TL enters their own ID + password (registered mobile) and sees only their own report. No need to send separate links.</span></div>
        <div class="finder-row" style="gap:8px;flex-wrap:wrap">
          <input class="input" id="pt-url" readonly value="${esc(origin)}/portal" style="min-width:260px;flex:1">
          <button class="btn primary" id="pt-copy" type="button">📋 Copy</button>
          <a class="btn" href="${esc(origin)}/portal" target="_blank" rel="noopener">↗ Open</a>
        </div>
        <span class="dim small" style="display:block;margin-top:6px">Login works only for people who have a personal link (⬇ list below), with ID + mobile. If you ⏸ disable a link its login also stops.</span>
      </div>

      <div class="card compact-card" style="margin-bottom:12px;background:var(--bg-subtle,#f8fafc)" id="pg-card">
        <div class="card-head"><h3>👥 Custom Team Link <span class="dim small">(GV + First Forward)</span></h3><span class="dim small">Pick TLs and extra agents from GV, First Forward or both — the link shows one combined report for them.</span></div>
        <div class="finder-row" style="margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <input class="input" id="pg-name" placeholder="👥 Team / group name (e.g. Rahul Team)" style="min-width:210px;flex:1" maxlength="80">
          <input class="input" id="pg-tl" placeholder="🧑‍💼 Display name shown on the link (optional)" style="min-width:190px;flex:1" maxlength="80">
          <select class="input" id="pg-scope" style="width:auto" title="Which channel to search in"><option value="both">🌐 Search GV + FF</option><option value="ff">🟦 First Forward only</option><option value="gv">🟩 GV Partner only</option></select>
        </div>
        <div class="finder-row" style="margin-bottom:8px;flex-wrap:wrap;gap:8px">
          <div class="finder-input" style="min-width:240px;flex:1"><span class="finder-ico">👥</span><input class="input" id="pg-tl-add" placeholder="Add a TL — type name / ID, click to add" maxlength="80"></div>
          <div class="finder-input" style="min-width:240px;flex:1"><span class="finder-ico">🧑‍💼</span><input class="input" id="pg-agent" placeholder="Add an agent — type name / ID, click to add" maxlength="80"></div>
          <button class="btn small" id="pg-clear" type="button">🧹 Clear all</button>
        </div>
        <div id="pg-chips" class="chip-row" style="margin-bottom:8px;min-height:30px"><span class="dim small">Nothing selected yet</span></div>
        <div class="finder-row" style="flex-wrap:wrap;gap:8px">
          <input class="input" id="pg-person-id" placeholder="🪪 Team ID (any code, used for verification)" style="width:250px" maxlength="40">
          <input class="input" id="pg-mobile" type="tel" inputmode="numeric" placeholder="📱 10-digit mobile" style="width:170px" maxlength="14">
          <button class="btn primary" id="pg-create">🔗 Create team link</button>
        </div>
        <span class="dim small" id="pg-msg" style="display:block;margin-top:6px">Sections follow the global default (change per link with ⚙️ Access). Creating again with the same name updates the list. Agents already under a selected TL are not counted twice.</span>
      </div>

      <div class="card compact-card" style="margin-bottom:12px">
        <div class="card-head"><h3>🛡️ Admin Global Default Access Control</h3><span class="dim small">Default tabs for new links and existing links · identity verification always stays on</span></div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
          ${secCheckboxes('def', defSecs)}
          <span class="badge blue">🔐 ID + mobile verification cannot be disabled</span>
          <button class="btn small primary" id="pl-save-def" style="margin-left:auto">💾 Save Default &amp; Apply to All Links</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:8px">
          <button class="btn small" id="pl-recover" title="Finds lost personal links in sheet history and adds them back (removes nothing)">♻ Recover lost personal links</button>
          <span class="dim small" id="pl-recover-msg">If the links list is empty / incomplete, bring it back from the sheet history.</span>
        </div>
      </div>

      <div class="card compact-card" style="margin-bottom:12px">
        <div class="card-head"><h3>🔔 Link activity alerts</h3><span class="dim small">Get a notification (bell + push) whenever someone uses a personal link</span></div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px" id="pl-alerts">
          ${[['login', '🔐 Login'], ['failed', '⚠️ Failed login'], ['open', '👀 Link / report opened'], ['search', '🔍 Searches'], ['tab', '🪟 Tab & channel switches'], ['export', '⬇️ Downloads'], ['logout', '🚪 Logout']].map(([k, label]) => `<label class="chip ${plAlerts[k] !== false ? 'on' : ''}" style="cursor:pointer"><input type="checkbox" data-pl-alert="${k}" ${plAlerts[k] !== false ? 'checked' : ''}> ${label}</label>`).join('')}
        </div>
        <p class="dim small" style="margin-top:8px">Tap <b>📡</b> on a link to see its live activity and watch the visitor's screen live. Audience can be changed in Features → Notification audience.</p>
      </div>
      <div class="u-live-strip" id="pl-live-strip"><span class="dim small">📡 Live status loading…</span></div>
      ${links.length ? `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Source</th><th>Kind</th><th>Naam</th><th>🔐 Auth (ID · Mobile)</th><th>🎛️ Allowed Sections</th><th>Link</th><th>Status</th><th>Actions</th></tr></thead><tbody>
      ${links.map((l) => {
        const secs = Array.isArray(l.sections) ? l.sections : defSecs;
        const secBadges = PL_SECTIONS_META.filter((s) => secs.includes(s.key)).map((s) => `<span class="badge" title="${esc(s.label)}">${s.icon} ${esc(s.label.split(' ')[0])}</span>`).join(' ') || '<span class="badge red" title="No report sections are enabled">🔒 No sections</span>';
        const authBadge = l.personId && String(l.mobile || '').replace(/\D/g, '').length === 10
          ? `<span class="badge blue" title="Exact TL/Agent ID + registered mobile are checked server-side">🔐 ${esc(l.personId)} · 📱 ••••${esc(String(l.mobile).slice(-4))}</span>`
          : '<span class="badge red" title="Report stays locked until both credentials are configured">⚠️ Setup needed</span>';
        return `<tr>
        <td>${l.source === 'both' ? '🟩 GV + 🟦 FF' : (l.source === 'gv' ? '🟩 GV' : '🟦 FF')}</td>
        <td>${l.kind === 'tl' ? '👥 TL' : (l.kind === 'group' ? `🧩 Team (${(l.tls || []).length ? `${l.tls.length} TL · ` : ''}${(l.members || []).length})` : '🧑‍💼 Agent')}</td>
        <td><b>${esc(l.name)}</b><div class="dim small">${esc(String(l.createdAt || '').slice(0, 10))}</div></td>
        <td>${authBadge}</td>
        <td><div style="display:flex;flex-wrap:wrap;gap:3px;justify-content:center">${secBadges}</div></td>
        <td class="mono small"><a href="/p/${esc(l.token)}" target="_blank" rel="noopener">${esc(origin)}/p/${esc(String(l.token).slice(0, 10))}…</a></td>
        <td>${l.enabled !== false ? '<span class="badge green">✅ ON</span>' : '<span class="badge red">⛔ OFF</span>'}<div class="pl-st" data-pl-st="${esc(l.id)}">${plStatusHtml(l.activity)}</div></td>
        <td class="num" style="white-space:nowrap">
          <button class="btn small pl-act" data-id="${esc(l.id)}" data-name="${esc(l.name)}" title="Activity feed + live view">📡 Live</button>
          <button class="btn small pl-edit" data-id="${esc(l.id)}" title="Edit access, ID/Mobile and (in the Team link) the agents / TL name">⚙️ ${l.kind === 'group' ? 'Edit' : 'Access'}</button>
          <button class="btn small pl-copy" data-token="${esc(l.token)}" title="Copy the full URL">📋</button>
          <button class="btn small pl-wa" data-token="${esc(l.token)}" data-name="${esc(l.name)}" data-id="${esc(l.personId || '')}" title="Send on WhatsApp">💬</button>
          <button class="btn small pl-toggle" data-id="${esc(l.id)}" data-on="${l.enabled === false ? '1' : ''}">${l.enabled !== false ? '⏸️' : '▶️'}</button>
          <button class="btn small pl-del" data-id="${esc(l.id)}" title="Delete">🗑</button>
        </td></tr>`;
      }).join('')}
      </tbody></table></div>` : '<p class="dim">No links yet — choose a source + exact name to create the first one.</p>'}
      <p class="dim small" style="margin-top:10px">⚡ Har Personal Link me <b>📊 Overview · 📦 Class-wise Stock · 📅 Date &amp; Agent Issuance · 🏆 Performance · ⏳ Stock Ageing</b> tabs and <b>⬇ CSV / 📄 PDF</b> download options. The admin <b>⚙️ Access</b> can change the sections or the Auth ID/Mobile of any link with the button.</p>
    </div>`;
    const msg = U.$('#pl-msg', body), create = U.$('#pl-create', body);
    const sourceEl = U.$('#pl-source', body), kindEl = U.$('#pl-kind', body), nameEl = U.$('#pl-name', body);
    const pidEl = U.$('#pl-person-id', body), mobEl = U.$('#pl-mobile', body);

    wireSectionGroup(body, 'input[type="checkbox"][data-new-sec]', 'newSec');
    wireSectionGroup(body, 'input[type="checkbox"][data-def-sec]', 'defSec');

    const suggestionItems = (srcOv, kindOv, qOv) => {
      const srcV = srcOv || sourceEl.value, kindV = kindOv || kindEl.value, qV = qOv !== undefined ? qOv : nameEl.value;
      let people;
      if (srcV === 'gv' && FF.gv && FF.gv.people) people = FF.gv.people();
      else {
        const agents = new Map(), tls = new Map();
        const rows = FF.store && FF.store.get ? (FF.store.get('agents') || []) : [];
        rows.filter((a) => a.channel === 'First Forward').forEach((a) => {
          const name = String(a.name || '').trim(), tl = String(a.tlName || '').trim();
          if (name) {
            const old = agents.get(name) || { name, tl, id: a.id || '', mobile: a.mobile || '', n: 0 };
            old.n += Number(a.n) || 0; old.tl = old.tl || tl; old.id = old.id || a.id || ''; old.mobile = old.mobile || a.mobile || '';
            agents.set(name, old);
          }
          if (tl && !FF.config.isExcludedTl(tl)) tls.set(tl, (tls.get(tl) || 0) + (Number(a.n) || 0));
        });
        people = { agents: [...agents.values()], tls: [...tls.entries()].map(([name, n]) => ({ name, n })) };
      }
      let out;
      if (kindV === 'tl') out = (people.tls || []).map((t) => ({ kind: 'tl', kindLabel: 'TL', label: t.name, id: t.id || t.tlId || '', mobile: t.mobile || '', sub: t.n ? `${U.fmtShort(t.n)} tags` : '', value: t.name }));
      else out = (people.agents || []).map((a) => ({ kind: 'agent', kindLabel: 'Agent', label: a.name, id: a.id || a.agentId || '', mobile: a.mobile || '', sub: a.tl || (a.id ? `ID ${a.id}` : ''), keywords: a.id || '', value: a.name }));
      // 🔎 v3.79 — REPORT alone misses TLs/agents that only appear in StockDataa / EIR / GV Master. Add everyone
      // the Master Search index knows for this source + kind (same names the top search bar finds).
      if (msPeople && msPeople.length) {
        const want = (srcV === 'gv' ? 'gv-' : 'ff-') + (kindV === 'tl' ? 'tl' : 'agent');
        const nk = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
        const have = new Map(out.map((it) => [nk(it.label), it]));
        for (const p of msPeople) {
          if (!p || p.kind !== want || !p.name) continue;
          const key = nk(p.name);
          const mobile = msMobiles.get(want + '|' + key) || '';
          const prev = have.get(key);
          const pid = String(p.sub || '').toUpperCase();
          // v3.125.492 — same naam, alag ID (agent): dono alag dikhein, ID ke saath (pehle doosra gayab ho jaata tha)
          const twin = !want.endsWith('tl') && prev && prev.id && pid && String(prev.id).toUpperCase() !== pid && !have.has(key + '|' + pid);
          if (twin) {
            if (!prev._twin) { prev._twin = true; prev.sub = `ID ${prev.id}${prev.sub && !/^ID /.test(prev.sub) ? ` · ${prev.sub}` : ''}`; prev.keywords = `${prev.keywords || ''} ${prev.id}`; }
            const tl0 = p.tlSet && p.tlSet.size ? [...p.tlSet][0] : '';
            const it2 = { kind: 'agent', kindLabel: 'Agent', label: p.name, id: p.sub, mobile, sub: `ID ${p.sub}${tl0 ? ` · ${tl0}` : ''}`, keywords: p.sub, value: p.name, _twin: true };
            have.set(key + '|' + pid, it2); out.push(it2); continue;
          }
          if (prev) { if (!prev.id && p.sub) prev.id = p.sub; if (!prev.mobile && mobile) prev.mobile = mobile; continue; }
          const tl = p.tlSet && p.tlSet.size ? [...p.tlSet][0] : '';
          const it = want.endsWith('tl')
            ? { kind: 'tl', kindLabel: 'TL', label: p.name, id: p.sub || '', mobile, sub: p.sub ? `ID ${p.sub}` : 'TL', keywords: p.sub || '', value: p.name }
            : { kind: 'agent', kindLabel: 'Agent', label: p.name, id: p.sub || '', mobile, sub: tl || (p.sub ? `ID ${p.sub}` : ''), keywords: p.sub || '', value: p.name };
          have.set(key, it); out.push(it);
        }
      }
      // ⏳ Master Search index abhi load ho raha ho to "No match" nahi, saaf loading line dikhao (pick nahi hota).
      if (msPeople === null && !out.length) return [{ kind: 'cls', kindLabel: 'Loading', label: '⏳ Loading names…', sub: 'thodi der me suggestions aayenge', keywords: qV, value: '', _pending: true }];
      return out;
    };
    let msPeople = null;
    const msMobiles = new Map();
    (async () => {
      try {
        if (!FF.masterSearch && FF.lazy && FF.lazy.inject) await FF.lazy.inject('masterSearch');
        if (!FF.masterSearch || !FF.masterSearch.buildLight) return;
        const idx = await FF.masterSearch.buildLight();
        if (idx && idx.mobiles) idx.mobiles.forEach((v) => { if (v && v.name && v.kind) msMobiles.set(v.kind + '|' + String(v.name).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(), String(v.mobile || '').replace(/\D/g, '').slice(-10)); });
        msPeople = idx && idx.people ? [...idx.people.values()] : [];
        if (plSug && plSug.refresh && nameEl.isConnected && document.activeElement === nameEl && nameEl.value.trim()) plSug.refresh();
      } catch (err) { console.warn('personal links: master index', err && err.message); }
    })();
    const plSug = U.suggest(nameEl, {
      min: 1,
      items: suggestionItems,
      onPick: (it) => {
        if (!it || it._pending) return;
        nameEl.value = it.value || it.label;
        if (pidEl && it.id && !pidEl.value) pidEl.value = it.id;
        if (mobEl && it.mobile && !mobEl.value) mobEl.value = String(it.mobile).replace(/\D/g, '').slice(-10);
      },
      onEnter: (q) => { nameEl.value = q; }
    });
    [sourceEl, kindEl].forEach((el) => el.addEventListener('change', () => { nameEl.value = ''; if (pidEl) pidEl.value = ''; if (mobEl) mobEl.value = ''; nameEl.focus(); }));

    const ptCopy = U.$('#pt-copy', body);
    if (ptCopy) ptCopy.addEventListener('click', async () => { const ok = await U.copyText(`${origin}/portal`).catch(() => false); U.toast(ok === false ? 'Copy failed — select the link and copy it' : '📋 Common login link copied ✓', ok === false ? 'err' : 'ok'); });

    // 👥 Custom team link — TLs + agents from GV and/or First Forward
    const chanTag = (src) => (src === 'gv' ? '🟩 GV' : '🟦 FF');
    const itemsFor = (scope, kind, q) => {
      const srcs = scope === 'both' ? ['ff', 'gv'] : [scope === 'gv' ? 'gv' : 'ff'];
      const out = [];
      srcs.forEach((src) => {
        suggestionItems(src, kind, q).forEach((it) => {
          if (it._pending) { if (!out.some((x) => x._pending)) out.push(it); return; }
          out.push({ ...it, src, kindLabel: `${chanTag(src)} ${kind === 'tl' ? 'TL' : 'Agent'}`, keywords: `${it.keywords || ''} ${src === 'gv' ? 'gv' : 'ff first forward'}` });
        });
      });
      return out;
    };
    /** Shared picker: wires a TL box + an agent box to Maps and draws channel-tagged chips. */
    const teamPicker = (root, ids, init, scopeOf) => {
      const tls = new Map((init.tls || []).map((t) => [`${t.source || 'ff'}|${t.name}`, { name: t.name, id: t.id || '', source: t.source === 'gv' ? 'gv' : 'ff' }]));
      const members = new Map((init.members || []).map((m) => { const src = m.source === 'gv' ? 'gv' : (m.source === 'ff' ? 'ff' : (init.baseSource === 'gv' ? 'gv' : 'ff')); return [`${src}|${m.name}|${String(m.id || '').toUpperCase()}`, { name: m.name, id: m.id || '', source: src }]; }));
      const chips = root.querySelector(ids.chips);
      const draw = () => {
        const one = (kind, map, key, x) => `<span class="chip on" style="display:inline-flex;gap:6px;align-items:center;${kind === 'tl' ? 'background:#e0f2fe;border-color:#93c5fd;color:#1e3a8a' : ''}">${kind === 'tl' ? '👥' : '🧑‍💼'} ${esc(x.name)} <small>${chanTag(x.source)}</small>${x.id ? ` <small class="dim">${esc(x.id)}</small>` : ''}<button type="button" data-rm="${esc(kind)}:${esc(key)}" title="Remove" style="border:0;background:none;cursor:pointer">✕</button></span>`;
        const html = [...tls.entries()].map(([k, x]) => one('tl', tls, k, x)).concat([...members.entries()].map(([k, x]) => one('agent', members, k, x))).join('');
        chips.innerHTML = html || '<span class="dim small">Nothing selected yet</span>';
        chips.querySelectorAll('[data-rm]').forEach((x) => x.addEventListener('click', () => { const [kind, ...rest] = x.dataset.rm.split(':'); (kind === 'tl' ? tls : members).delete(rest.join(':')); draw(); }));
      };
      const bind = (sel, kind, map) => {
        const el = root.querySelector(sel);
        if (!el) return;
        const add = (name, id, src) => { if (!name) return; map.set(kind === 'agent' ? `${src}|${name}|${String(id || '').toUpperCase()}` : `${src}|${name}`, { name, id: id || '', source: src }); draw(); };   // v3.125.492 same naam, alag ID = alag agent
        U.suggest(el, {
          min: 1,
          items: () => itemsFor(scopeOf(), kind, el.value),
          onPick: (it) => { if (!it || it._pending) return; add(it.value || it.label, it.id, it.src || 'ff'); el.value = ''; },
          onEnter: (q) => { const v = String(q || '').trim(); const sc = scopeOf(); if (v && sc !== 'both') add(v, '', sc); el.value = ''; }
        });
      };
      bind(ids.tl, 'tl', tls); bind(ids.agent, 'agent', members);
      draw();
      return { tls, members, draw, clear() { tls.clear(); members.clear(); draw(); }, sourceOf() { const set = new Set([...tls.values(), ...members.values()].map((x) => x.source)); return set.size > 1 ? 'both' : (set.has('gv') ? 'gv' : 'ff'); } };
    };
    (() => {
      const gName = U.$('#pg-name', body), gTl = U.$('#pg-tl', body), gScope = U.$('#pg-scope', body);
      const gPid = U.$('#pg-person-id', body), gMob = U.$('#pg-mobile', body), gBtn = U.$('#pg-create', body), gMsg = U.$('#pg-msg', body), gClear = U.$('#pg-clear', body);
      if (!gBtn || !gScope) return;
      const picker = teamPicker(body, { tl: '#pg-tl-add', agent: '#pg-agent', chips: '#pg-chips' }, { tls: [], members: [] }, () => gScope.value);
      gClear.addEventListener('click', () => picker.clear());
      gBtn.addEventListener('click', async () => {
        const name = (gName.value || '').trim(), tlLabel = (gTl.value || '').trim();
        const personId = (gPid.value || '').trim(), mobile = (gMob.value || '').replace(/\D/g, '').slice(-10);
        if (!name) return U.toast('Enter a team / group name', 'err');
        if (!picker.tls.size && !picker.members.size) return U.toast('Pick at least one TL or agent', 'err');
        if (personId.length < 2) return U.toast('Team ID (verification code) is required', 'err');
        if (mobile.length !== 10) return U.toast('Registered 10-digit mobile is required', 'err');
        await U.withButtonBusy(gBtn, async () => {
          try {
            const out = await A.api('/api/personal-links', 'POST', { source: picker.sourceOf(), kind: 'group', name, tlLabel, tls: [...picker.tls.values()], members: [...picker.members.values()], personId, mobile });
            await U.copyText(`${origin}/p/${out.link.token}`).catch(() => false);
            U.toast(`🔗 Team link ${out.reused ? 'updated' : 'created'} (${picker.tls.size} TL · ${picker.members.size} agents) and copied ✓`, 'ok');
            await draw();
          } catch (err) { U.toast(err.message, 'err'); if (gMsg) gMsg.textContent = err.message; }
        }, 'Saving link…');
      });
    })();

    create.addEventListener('click', async () => {
      const source = sourceEl.value === 'gv' ? 'gv' : 'ff';
      const kind = kindEl.value === 'tl' ? 'tl' : 'agent';
      const name = (nameEl.value || '').trim();
      if (!name) return U.toast('First choose the exact name', 'err');
      const personId = (pidEl && pidEl.value || '').trim();
      const mobile = (mobEl && mobEl.value || '').replace(/\D/g, '').slice(-10);
      if (personId.length < 2) return U.toast(`Exact ${kind === 'tl' ? 'TL ID' : 'Agent ID'} is required`, 'err');
      if (mobile.length !== 10) return U.toast('A registered 10-digit mobile number is required', 'err');
      const sections = [...body.querySelectorAll('[data-new-sec]:checked')].map((x) => x.dataset.newSec);
      msg.textContent = 'Saving the link in Google Sheet storage…';
      await U.withButtonBusy(create, async () => {
        try {
          const out = await A.api('/api/personal-links', 'POST', { source, kind, name, personId, mobile, sections });
          const url = `${origin}/p/${out.link.token}`;
          await U.copyText(url).catch(() => false);
          U.toast('🔗 Link created and copied ✓', 'ok');
          await draw();
        } catch (err) { U.toast(err.message, 'err'); if (msg) msg.textContent = err.message; }
      }, 'Saving the link…');
    });

    const saveDefBtn = U.$('#pl-save-def', body);
    if (saveDefBtn) saveDefBtn.addEventListener('click', () => U.withButtonBusy(saveDefBtn, async () => {
      const sections = [...body.querySelectorAll('[data-def-sec]:checked')].map((x) => x.dataset.defSec);
      await A.api('/api/personal-links/defaults', 'POST', { sections, applyToAll: true });
      U.toast('🛡️ Global default access applied to all Personal Links ✓', 'ok');
      await draw();
    }, 'Saving…'));

    const recoverBtn = U.$('#pl-recover', body);
    if (recoverBtn) recoverBtn.addEventListener('click', () => U.withButtonBusy(recoverBtn, async () => {
      const msg = U.$('#pl-recover-msg', body);
      const r = await A.api('/api/personal-links/recover', 'GET');
      if (!r.missing || !r.missing.length) { if (msg) msg.textContent = `Sheet history (${r.scanned} saves) no separate lost link was found. Right now ${r.current} links.`; U.toast('No lost link found', 'ok'); return; }
      const names = r.missing.map((l) => `${l.name} (${l.kind}${l.source === 'gv' ? ', GV' : ''})`).join('\n');
      if (!window.confirm(`${r.missing.length} links found in sheet history that do not exist now:\n\n${names}\n\nAdd them back? (Ones you deleted on purpose may also come back — you can delete them again later.)`)) { if (msg) msg.textContent = `${r.missing.length} links found — adding cancelled.`; return; }
      const done = await A.api('/api/personal-links/recover', 'POST', {});
      U.toast(`♻ ${done.applied} personal links restored ✓`, 'ok');
      await draw();
    }, 'Searching…'));

    U.$$('.pl-edit', body).forEach((b) => b.addEventListener('click', () => {
      const link = links.find((x) => x.id === b.dataset.id);
      if (!link || !FF.app || !FF.app.openDrawer) return;
      const curSecs = Array.isArray(link.sections) ? link.sections : defSecs;
      FF.app.openDrawer({
        kicker: `🔗 Personal Link Access · ${link.source === 'both' ? 'GV + First Forward' : (link.source === 'gv' ? 'GV Partner' : 'First Forward')}`,
        title: `${link.kind === 'tl' ? '👥' : (link.kind === 'group' ? '🧩' : '🧑‍💼')} ${link.name}`,
        sub: 'Set the exact registered ID/mobile and control which report sections this link may return',
        body: `<div class="kd-sec">
          <div class="form-grid">
            <label class="fld"><span>🪪 ${link.kind === 'tl' ? 'TL ID' : (link.kind === 'group' ? 'Team ID' : 'Agent ID')} (For Auth)</span>
              <input class="input" id="ple-id" value="${esc(link.personId || '')}" placeholder="e.g. 1001 ya TL-01"></label>
            <label class="fld"><span>📱 Registered Mobile Number (10 digit)</span>
              <input class="input" id="ple-mob" type="tel" inputmode="numeric" value="${esc(link.mobile || '')}" placeholder="e.g. 9876543210" maxlength="14"></label>
          </div>
          ${link.kind === 'group' ? `<h4 class="drawer-section-title" style="margin-top:14px">🧩 Team TLs &amp; agents</h4>
          <input class="input" id="ple-tl" value="${esc(link.tlLabel || '')}" placeholder="🧑‍💼 Display name shown on the link" maxlength="80" style="margin-bottom:8px">
          <select class="input" id="ple-scope" style="width:auto;margin-bottom:8px"><option value="both" ${link.source === 'both' ? 'selected' : ''}>🌐 Search GV + FF</option><option value="ff" ${link.source === 'ff' ? 'selected' : ''}>🟦 First Forward only</option><option value="gv" ${link.source === 'gv' ? 'selected' : ''}>🟩 GV Partner only</option></select>
          <div class="finder-input" style="margin-bottom:8px"><span class="finder-ico">👥</span><input class="input" id="ple-tl-add" placeholder="Add a TL — type name / ID, click to add" maxlength="80"></div>
          <div class="finder-input" style="margin-bottom:8px"><span class="finder-ico">🧑‍💼</span><input class="input" id="ple-agent" placeholder="Add an agent — type name / ID, click to add" maxlength="80"></div>
          <div id="ple-chips" class="chip-row" style="min-height:30px"></div>` : ''}
          <p class="check" style="margin-top:8px">🔐 <b>ID + exact registered mobile verification is mandatory.</b> No personal report HTML/data is returned until both match.</p>
          <h4 class="drawer-section-title" style="margin-top:14px">🎛️ Allowed Tabs &amp; Features</h4>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">
            ${PL_SECTIONS_META.map((s) => `<label class="chip ${curSecs.includes(s.key) ? 'on' : ''}" style="cursor:pointer"><input type="checkbox" data-ple-sec="${s.key}" ${curSecs.includes(s.key) ? 'checked' : ''}> ${s.icon} ${esc(s.label)}</label>`).join('')}
          </div>
          <div class="btn-row" style="margin-top:16px">
            <button class="btn primary" id="ple-save">💾 Save Access &amp; Auth</button>
          </div>
        </div>`
      });
      const dBody = document.getElementById('drawer-body');
      if (!dBody) return;
      wireSectionGroup(dBody, 'input[data-ple-sec]', 'pleSec');
      let ePicker = null;
      if (link.kind === 'group') {
        const eScope = dBody.querySelector('#ple-scope');
        ePicker = teamPicker(dBody, { tl: '#ple-tl-add', agent: '#ple-agent', chips: '#ple-chips' }, { tls: link.tls || [], members: link.members || [], baseSource: link.source }, () => (eScope ? eScope.value : 'both'));
      }
      const saveBtn = dBody.querySelector('#ple-save');
      if (saveBtn) saveBtn.addEventListener('click', () => U.withButtonBusy(saveBtn, async () => {
        const personId = (dBody.querySelector('#ple-id') && dBody.querySelector('#ple-id').value || '').trim();
        const mobile = (dBody.querySelector('#ple-mob') && dBody.querySelector('#ple-mob').value || '').replace(/\D/g, '').slice(-10);
        const sections = [...dBody.querySelectorAll('[data-ple-sec]:checked')].map((x) => x.dataset.pleSec);
        if (personId.length < 2) return U.toast(`Exact ${link.kind === 'tl' ? 'TL ID' : 'Agent ID'} is required`, 'err');
        if (mobile.length !== 10) return U.toast('A registered 10-digit mobile number is required', 'err');
        const payload = { personId, mobile, sections };
        if (link.kind === 'group') {
          if (!ePicker.tls.size && !ePicker.members.size) return U.toast('Keep at least one TL or agent', 'err');
          payload.members = [...ePicker.members.values()]; payload.tls = [...ePicker.tls.values()]; payload.source = ePicker.sourceOf();
          payload.tlLabel = (dBody.querySelector('#ple-tl') && dBody.querySelector('#ple-tl').value || '').trim();
        }
        await A.api(`/api/personal-links/${encodeURIComponent(link.id)}`, 'PUT', payload);
        U.toast(`✅ ${link.name} Personal Link access updated`, 'ok');
        if (FF.app.closeDrawer) FF.app.closeDrawer();
        await draw();
      }, 'Saving…'));
    }));

    // 📡 Live status poll — ek hi request poore tab ke liye (8s), tab band hote hi ruk jata hai.
    const plLiveOpen = (sid) => { const go = () => { if (FF.liveView && FF.liveView.watchPublic) FF.liveView.watchPublic(sid); else U.toast('Live view is not available', 'err'); }; if (FF.liveView) go(); else if (FF.lazy && FF.lazy.shellNeed) FF.lazy.shellNeed(['liveView']).then(go).catch(go); else go(); };
    const plStrip = U.$('#pl-live-strip', body);
    let plTimer = null;
    const plPaint = async () => {
      if (!body.isConnected) { clearInterval(plTimer); return; }
      if (document.hidden) return;
      let res; try { res = await A.api('/api/personal-links/live'); } catch { return; }
      const liveBy = new Map();
      (res.sessions || []).forEach((x) => { if (x.online && !liveBy.has(x.linkId)) liveBy.set(x.linkId, x); });
      U.$$('[data-pl-st]', body).forEach((el) => { el.innerHTML = plStatusHtml((res.status || {})[el.dataset.plSt], liveBy.get(el.dataset.plSt)); });
      const on = (res.sessions || []).filter((x) => x.online);
      if (plStrip) {
        plStrip.innerHTML = on.length
          ? `<b>📡 Viewing now (${on.length})</b> ${on.map((x) => `<button type="button" class="u-live-chip" data-pl-watch-now="${esc(x.sessionId)}" title="${esc([x.ip, x.ua].filter(Boolean).join(' · '))}">● ${esc(x.name || 'Link')} <small>${esc((x.state || {}).tab || 'overview')}${(x.state || {}).q ? ` · 🔍 ${esc(x.state.q)}` : ''} · since ${esc(plAgo(x.startedAt))}</small></button>`).join('')}`
          : '<span class="dim small">📡 Nobody is on a personal link right now — as soon as someone opens one it will show here live (login, search, tab, everything).</span>';
        plStrip.querySelectorAll('[data-pl-watch-now]').forEach((b) => b.addEventListener('click', () => plLiveOpen(b.dataset.plWatchNow)));
      }
    };
    plPaint();
    plTimer = setInterval(plPaint, 8000);
    U.$$('input[data-pl-alert]', body).forEach((cb) => cb.addEventListener('change', async () => {
      const chip = cb.closest('.chip'); if (chip) chip.classList.toggle('on', cb.checked);
      try { await A.api('/api/personal-links/alerts', 'PUT', { [cb.dataset.plAlert]: cb.checked }); U.toast('Alert setting saved ✓', 'ok'); }
      catch (err) { cb.checked = !cb.checked; if (chip) chip.classList.toggle('on', cb.checked); U.toast(err.message, 'err'); }
    }));
    U.$$('.pl-act', body).forEach((b) => b.addEventListener('click', async () => {
      const icons = { login: '🔐', login_failed: '⚠️', link_open: '👀', page_open: '📄', search: '🔍', search_open: '🎯', tab: '🪟', channel: '🔀', dispatch_filter: '🚚', refresh: '🔄', export: '⬇️', logout: '🚪' };
      const paint = async () => {
        const host = document.getElementById('pl-act-body'); if (!host) return;
        let out; try { out = await A.api(`/api/personal-links/activity?linkId=${encodeURIComponent(b.dataset.id)}&limit=100`); } catch (err) { host.innerHTML = U.errorBox(err); return; }
        const live = (out.live || []).filter((x) => x.online);
        const st = out.stats || {};
        const dur = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return m < 1 ? '<1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${m % 60}m`; };
        const chName = (c) => (c === 'gv' ? 'GV Partner' : (c === 'ff' ? 'First Forward' : 'All'));
        const visitors = out.visitors || [];
        const liveCards = live.map((x) => `<div class="pl-live-card"><div><span class="u-live on">● Viewing now</span> <b>${esc(chName((x.state || {}).ch))}</b> · tab <b>${esc((x.state || {}).tab || 'overview')}</b>${(x.state || {}).q ? ` · 🔍 <b>${esc(x.state.q)}</b>` : ''}</div>
            <div class="dim small">Since ${esc(plStamp(x.startedAt))} · on page ${esc(dur(Date.now() - x.startedAt))} · last signal ${esc(plAgo(x.updatedAt || x.lastSeen))} · ${x.eventCount || 0} actions${x.ip ? ` · IP ${esc(x.ip)}` : ''}${x.ua ? ` · ${esc(x.ua)}` : ''}</div>
            ${x.lastEvent ? `<div class="small">Last: ${esc(x.lastEvent.label || '')} <span class="dim">(${esc(plStamp(x.lastEvent.at))})</span></div>` : ''}
            <button class="btn small primary" data-pl-watch="${esc(x.sessionId)}">👁 Watch live screen</button></div>`).join('');
        const visRows = visitors.map((v) => `<tr><td class="small">${esc(plStamp(v.first))}</td><td class="small">${esc(plStamp(v.last))} <span class="dim">(${esc(plAgo(v.last))})</span></td><td class="small">${esc(dur(v.last - v.first))}</td><td class="small mono">${esc(v.ip || '—')}</td><td class="small">${esc(v.ua || '—')}</td><td class="num small">${v.logins}</td><td class="num small">${v.searches}</td><td class="num small">${v.exports}</td><td class="num small">${v.failed ? `<b style="color:#b91c1c">${v.failed}</b>` : 0}</td><td class="num small">${v.events}</td></tr>`).join('');
        host.innerHTML = `<div class="kd-sec">
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px">
            <span class="badge ${live.length ? 'green' : ''}">${live.length ? `● Viewing now (${live.length})` : '○ Not viewing'}</span>
            <span class="badge blue">🔐 ${st.logins || 0} logins</span><span class="badge blue">📄 ${st.opens || 0} report opens</span>
            <span class="badge blue">🔍 ${st.searches || 0} searches</span><span class="badge blue">⬇️ ${st.exports || 0} exports</span><span class="badge blue">🪟 ${st.tabs || 0} tab / filter switches</span>
            ${st.failed ? `<span class="badge red">⚠️ ${st.failed} failed logins</span>` : ''}<span class="badge">👥 ${st.visitors || 0} visitor${(st.visitors || 0) === 1 ? '' : 's'}</span>
          </div>
          <p class="dim small">${st.firstActivity ? `First activity <b>${esc(plStamp(st.firstActivity))}</b> · ` : ''}${st.lastActivity ? `last activity <b>${esc(plStamp(st.lastActivity))}</b> (${esc(plAgo(st.lastActivity))})` : 'No activity yet'}${(st.ips || []).length ? ` · IPs: ${esc(st.ips.join(', '))}` : ''}. The feed survives a restart (last 500 events).</p>
          ${liveCards}
          ${visRows ? `<h4 class="kd-h" style="margin-top:10px">👥 Visitors (session / IP wise)</h4><div class="table-wrap"><table class="tbl compact"><thead><tr><th>First seen</th><th>Last seen</th><th>Duration</th><th>IP</th><th>Device</th><th class="num">🔐</th><th class="num">🔍</th><th class="num">⬇️</th><th class="num">⚠️</th><th class="num">Actions</th></tr></thead><tbody>${visRows}</tbody></table></div>` : ''}
          ${(out.events || []).length ? `<h4 class="kd-h" style="margin-top:10px">🧾 Every action (latest first)</h4><div class="table-wrap"><table class="tbl compact"><thead><tr><th>Time</th><th>Action</th><th>Where</th><th>IP</th><th>Device</th></tr></thead><tbody>${out.events.map((e) => `<tr><td class="small">${esc(plStamp(e.at))}</td><td style="text-align:left">${icons[e.kind] || '•'} ${esc(e.label)}</td><td class="small">${esc((e.ch || '').toUpperCase())} ${esc(e.tab || '')}</td><td class="small dim mono">${esc(e.ip || '')}</td><td class="small dim">${esc(e.ua || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="dim">No activity yet — it appears here as soon as someone opens this link.</p>'}
          <div class="btn-row" style="margin-top:12px"><button class="btn" id="pl-act-refresh">🔄 Refresh</button><span class="dim small">auto-refresh 6s</span></div>
        </div>`;
        const rf = host.querySelector('#pl-act-refresh'); if (rf) rf.addEventListener('click', paint);
        host.querySelectorAll('[data-pl-watch]').forEach((w) => w.addEventListener('click', () => { const go = () => { if (FF.liveView && FF.liveView.watchPublic) FF.liveView.watchPublic(w.dataset.plWatch); else U.toast('Live view is not available', 'err'); }; if (FF.liveView) go(); else if (FF.lazy && FF.lazy.shellNeed) FF.lazy.shellNeed(['liveView']).then(go).catch(go); else go(); }));
      };
      FF.app.openDrawer({ kicker: '📡 Link activity', title: b.dataset.name || 'Personal link', sub: 'Logins, searches, pages opened and downloads — plus a live view of the visitor\'s screen', body: '<div id="pl-act-body"><p class="dim">Loading…</p></div>' });
      await paint();
      const autoT = setInterval(() => { if (!document.getElementById('pl-act-body')) { clearInterval(autoT); return; } if (!document.hidden) paint(); }, 6000);
    }));
    U.$$('.pl-copy', body).forEach((b) => b.addEventListener('click', () => {
      const url = `${origin}/p/${b.dataset.token}`;
      U.copyText(url).then(() => U.toast('📋 Link copied', 'ok')).catch(() => { window.prompt('Copy:', url); });
    }));
    U.$$('.pl-wa', body).forEach((b) => b.addEventListener('click', () => {
      const url = `${origin}/p/${b.dataset.token}`;
      const text = `🔗 *${b.dataset.name}* — Personal Performance & Stock Link:\n🪪 Verify your registered ID and 📱 10-digit mobile to open the report.\n${url}`;
      if (FF.app && FF.app.shareWhatsApp) FF.app.shareWhatsApp(text);
      else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
    }));
    U.$$('.pl-toggle', body).forEach((b) => b.addEventListener('click', () => U.withButtonBusy(b, async () => {
      try { await A.api(`/api/personal-links/${encodeURIComponent(b.dataset.id)}/enable`, 'POST', { enabled: b.dataset.on === '1' }); await draw(); }
      catch (err) { U.toast(err.message, 'err'); }
    }, '…')));
    U.$$('.pl-del', body).forEach((b) => b.addEventListener('click', async () => {
      if (!window.confirm('Ye link delete kar dein?')) return;
      await U.withButtonBusy(b, async () => {
        try { await A.api(`/api/personal-links/${encodeURIComponent(b.dataset.id)}`, 'DELETE'); U.toast('Link delete ✓', 'ok'); await draw(); }
        catch (err) { U.toast(err.message, 'err'); }
      }, '…');
    }));
  }

  // ---- site diagnostics -------------------------------------------------------------------------
  // This scanner is intentionally browser-safe: it can repair wrapping, sizing and accessible
  // names in the rendered UI, but it never edits a displayed data total. Source discrepancies are
  // surfaced with their page/selector/context and a clear "repair the source" explanation.
  const diagnosticState = { findings: null, scannedAt: 0, running: false, pageStats: [], lastAllScanAt: 0 };
  const diagPage = () => {
    try { return (FF.app && FF.app.current && FF.app.current.page) || (location.hash.match(/^#\/?([^?/]*)/) || [])[1] || 'current page'; } catch { return 'current page'; }
  };
  const diagText = (el, limit = 120) => String(el && (el.innerText || el.textContent || '') || '').replace(/\s+/g, ' ').trim().slice(0, limit);
  const diagVisible = (el) => {
    if (!el || el.hidden || el.getAttribute && el.getAttribute('aria-hidden') === 'true') return false;
    try {
      const cs = window.getComputedStyle ? window.getComputedStyle(el) : null;
      if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) return false;
      const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      return !r || (r.width > 0 && r.height > 0);
    } catch { return true; }
  };
  const diagStyle = (el) => { try { return window.getComputedStyle ? window.getComputedStyle(el) : {}; } catch { return {}; } };
  function diagSelector(el) {
    if (!el) return 'document';
    if (el.id) return `#${el.id}`;
    const tag = String(el.tagName || 'element').toLowerCase();
    const classes = String(el.className && typeof el.className === 'string' ? el.className : '').split(/\s+/).filter((x) => /^[a-zA-Z][\w-]*$/.test(x)).slice(0, 2);
    return `${tag}${classes.length ? `.${classes.join('.')}` : ''}`;
  }
  function diagKnownRoute(href) {
    const m = String(href || '').match(/^#\/?([^?/#]+)/);
    if (!m) return true;
    const route = m[1];
    if (route === 'sheet') return true;
    return !!(FF.pages && FF.pages[route]);
  }
  /** 🛠️ Persistent safe-repair layer: fixes browser me apply hote hi localStorage me rule ban jaate hain
      aur ek global stylesheet se POORE SITE par (har page, har reload) lagu rehte hain — pehle fix
      sirf current DOM par lagta tha aur page change/reload went tob ho jaata tha. */
  const LS_REPAIRS = 'ff_diag_repairs';
  const REPAIR_CSS = {
    wrap: 'min-width:0;max-width:100%;overflow-wrap:anywhere;word-break:break-word;white-space:normal',
    control: 'max-width:100%;min-width:0;flex-shrink:1;white-space:normal',
    kpi: 'min-width:0;max-width:100%'
  };
  function repairRules() { try { const v = JSON.parse(localStorage.getItem(LS_REPAIRS) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
  function applyRepairCss(rules) {
    try {
      if (typeof document === 'undefined') return;
      const head = document.head || (document.querySelector && document.querySelector('head'));
      if (!head) return;
      const list = (rules || repairRules()).filter((r) => r && r.selector && REPAIR_CSS[r.fixType]);
      let tag = document.getElementById('ff-diag-style');
      if (!tag) { tag = document.createElement('style'); tag.id = 'ff-diag-style'; head.appendChild(tag); }
      tag.textContent = list.map((r) => `${r.selector}{${REPAIR_CSS[r.fixType]}}`).join('\n');
      document.documentElement.classList.toggle('ff-diag-repairs', list.length > 0);
    } catch { /* CSS layer optional — element-level fix phir bhi laga rehta hai */ }
  }
  function writeRepairs(rules) {
    try { localStorage.setItem(LS_REPAIRS, JSON.stringify(rules.slice(-150))); } catch { /* private mode */ }
    applyRepairCss(rules);
  }
  function addRepair(f) {
    const selector = f.repairSelector || diagStableSelector(f.element);
    if (!selector || !REPAIR_CSS[f.fixType]) return false;
    const rules = repairRules().filter((r) => r.selector !== selector);
    rules.push({ selector, fixType: f.fixType, at: Date.now(), page: f.page || '' });
    writeRepairs(rules);
    f.repairSelector = selector;
    return true;
  }
  /** Element ka stable selector (id → class → nth-of-type path) — persistent CSS rule ke liye. */
  function diagStableSelector(el) {
    if (!el || !el.tagName || typeof document === 'undefined') return '';
    if (el.id) return `#${el.id}`;
    const parts = [];
    let node = el;
    let depth = 0;
    while (node && node.tagName && node !== document.body && depth < 4) {
      let sel = String(node.tagName).toLowerCase();
      if (node.classList && node.classList.length) sel += '.' + [...node.classList].slice(0, 2).join('.');
      const parent = node.parentElement;
      if (parent && parent.children) {
        const sibs = [...parent.children].filter((x) => x.tagName === node.tagName);
        if (sibs.length > 1) sel += `:nth-of-type(${sibs.indexOf(node) + 1})`;
      }
      parts.unshift(sel);
      node = parent || node.parentNode;
      depth++;
    }
    return parts.join(' > ');
  }
  function diagFinding(out, f) {
    out.push({ id: f.id || `diag-${out.length + 1}`, severity: f.severity || 'low', category: f.category || 'UI', safe: f.safe === true, page: f.page || diagPage(), selector: f.selector || 'document', context: f.context || '—', explanation: f.explanation || '', suggestion: f.suggestion || '', fixType: f.fixType || '', element: f.element || null, repairSelector: f.repairSelector || (f.element ? diagStableSelector(f.element) : ''), fixed: false });
  }
  function scanDomDiagnostics() {
    const out = [];
    if (typeof document === 'undefined') return out;
    // Scan the shell as well as the current route: sidebar/topbar/mobile nav contain site-wide
    // actions that are otherwise outside #app. Hidden panels are filtered by diagVisible().
    const root = document.body || document.querySelector('#app');
    const all = root ? [...root.querySelectorAll('*')] : [];
    const ignored = (el) => el.matches && (el.matches('script,style,noscript,svg,path,canvas,pre,code,.table-wrap,.heat-wrap,.kd-scroll,.suggest,[data-diagnostic-ignore]') || el.closest('.table-wrap,.heat-wrap,.kd-scroll,.suggest,[data-diagnostic-ignore]'));
    const route = diagPage();
    all.filter((el) => diagVisible(el) && !ignored(el)).forEach((el) => {
      const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!r || r.width < 1 || r.height < 1) return;
      const cs = diagStyle(el);
      const overX = (el.scrollWidth || 0) > (el.clientWidth || r.width) + 3;
      const overY = (el.scrollHeight || 0) > (el.clientHeight || r.height) + 3;
      const clipped = /hidden|clip/.test(`${cs.overflow || ''} ${cs.overflowX || ''} ${cs.overflowY || ''}`) || cs.textOverflow === 'ellipsis' || cs.whiteSpace === 'nowrap';
      if ((overX || overY) && clipped) {
        const important = el.closest && el.closest('.drawer,.mp,.ms-kundli,.mp-kpi,.dkpi');
        diagFinding(out, { id: `overflow-${diagSelector(el)}-${out.length}`, category: 'Text overflow / overlap', severity: important ? 'high' : 'medium', safe: true, fixType: 'wrap', element: el, page: route, selector: diagSelector(el), context: diagText(el) || 'Element content', explanation: `Content from its own box ${overX ? 'horizontal' : ''}${overX && overY ? ' aur ' : ''}${overY ? 'vertical' : ''} is overflowing; the label, value or badge may overlap/clip.`, suggestion: 'Let the box shrink, wrap the text and keep the badge within the available width.' });
      }
    });
    [...root.querySelectorAll('button,input,select,textarea,[role="button"]')].filter(diagVisible).forEach((el) => {
      const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!r) return;
      const outside = r.left < -2 || r.right > (window.innerWidth || document.documentElement.clientWidth || r.right) + 2;
      if (outside || r.width < 24 || r.height < 24) diagFinding(out, { id: `control-${diagSelector(el)}-${out.length}`, category: 'Clipped controls', severity: 'medium', safe: true, fixType: 'control', element: el, page: route, selector: diagSelector(el), context: diagText(el) || el.getAttribute('aria-label') || el.getAttribute('title') || 'Control', explanation: outside ? 'The control is overflowing the viewport.' : 'The control hit-area is too small; it may clip or miss taps on mobile/touch.', suggestion: 'Give the control max-width: 100% and responsive wrapping with an accessible minimum size.' });
    });
    const kpis = [...root.querySelectorAll('.kpi,.dkpi,.mp-kpi')].filter(diagVisible);
    kpis.forEach((el) => {
      const isKpi = el.matches('.kpi'), label = el.querySelector(isKpi ? '.kpi-title' : 'small'), value = el.querySelector(isKpi ? '.kpi-value' : 'b');
      const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!label || !diagText(label) || !value || !diagText(value)) diagFinding(out, { id: `kpi-content-${diagSelector(el)}-${out.length}`, category: 'KPI card consistency', severity: 'medium', safe: true, fixType: 'kpi', element: el, page: route, selector: diagSelector(el), context: diagText(el) || 'KPI card', explanation: 'A KPI card has a missing/empty label or value; the card content pattern is inconsistent.', suggestion: 'Make the card shrink-safe and keep the label/value explicit.' });
      if (r && (r.width < 112 || r.height < 48)) diagFinding(out, { id: `kpi-size-${diagSelector(el)}-${out.length}`, category: 'KPI card consistency', severity: 'medium', safe: true, fixType: 'kpi', element: el, page: route, selector: diagSelector(el), context: diagText(el) || 'KPI card', explanation: 'The KPI card became too small at the responsive breakpoint.', suggestion: 'Give the grid item min-width: 0 and let the content wrap.' });
    });
    [...root.querySelectorAll('a[href]')].filter(diagVisible).forEach((a) => {
      const href = a.getAttribute('href');
      if (!href || href === '#' || /^javascript:/i.test(href)) diagFinding(out, { id: `link-empty-${diagSelector(a)}-${out.length}`, category: 'Links / actions', severity: 'medium', safe: false, page: route, selector: diagSelector(a), context: diagText(a) || 'Unnamed link', explanation: 'The link destination is missing; clicking does nothing useful.', suggestion: 'Set a valid internal route or an explicit button action.' });
      else if (/^#\/?/.test(href) && !diagKnownRoute(href)) diagFinding(out, { id: `link-route-${href}-${out.length}`, category: 'Links / actions', severity: 'high', safe: false, page: route, selector: diagSelector(a), context: `${diagText(a) || 'Link'} → ${href}`, explanation: 'The internal link does not match a registered page/action.', suggestion: 'Check the route name/permission; this cannot be repaired safely in the browser.' });
    });
    [...root.querySelectorAll('button,[role="button"]')].filter(diagVisible).forEach((el) => {
      const name = diagText(el) || el.getAttribute('aria-label') || el.getAttribute('title');
      if (!name) diagFinding(out, { id: `a11y-button-${diagSelector(el)}-${out.length}`, category: 'Accessibility', severity: 'low', safe: true, fixType: 'aria', element: el, page: route, selector: diagSelector(el), context: 'Button without accessible name', explanation: 'The screen reader cannot find a name for this action.', suggestion: 'Provide visible action text or an aria-label.' });
    });
    [...root.querySelectorAll('img')].filter(diagVisible).forEach((el) => { if (!el.getAttribute('alt')) diagFinding(out, { id: `a11y-image-${diagSelector(el)}-${out.length}`, category: 'Accessibility', severity: 'low', safe: true, fixType: 'alt', element: el, page: route, selector: diagSelector(el), context: 'Image without alt text', explanation: 'The image alt text is missing.', suggestion: 'Decorative image ho to alt empty rakho; meaningful image ho to short description do.' }); });
    // Route contract scan complements the rendered-DOM pass: every registered page/action module is
    // checked even when that route is not currently open, while page-specific layout findings come
    // from the current page and any open drawer without navigating the user away.
    (FF.app && Array.isArray(FF.app.PAGES) ? FF.app.PAGES : []).forEach((def) => {
      if (!def || !def.id || def.id === 'sheet') return;
      if (!FF.pages || !FF.pages[def.id] || typeof FF.pages[def.id].render !== 'function') diagFinding(out, { id: `route-missing-${def.id}`, category: 'Links / actions', severity: 'high', safe: false, page: 'Site routes', selector: `#/${def.id}`, context: `${def.label || def.id} route`, explanation: 'The render module of the registered navigation page is missing.', suggestion: 'Restore the page module/script registration; this cannot be fixed safely from the browser.' });
    });
    // Core module contract — koi module missing ho to uspar nirbhar pages chup-chaap toot jaate hain.
    [['util', 'FF.util'], ['model', 'FF.model'], ['store', 'FF.store'], ['gv', 'FF.gv'], ['charts', 'FF.charts'], ['filters', 'FF.filters'], ['kpiDetail', 'FF.kpiDetail']].forEach(([id, path]) => {
      const obj = path.split('.').reduce((acc, k) => (acc == null ? acc : acc[k]), typeof window !== 'undefined' ? window : {});
      if (!obj) diagFinding(out, { id: `module-${id}-missing`, category: 'Core modules', severity: 'high', safe: false, page: 'Site shell', selector: path, context: `${path} did not load`, explanation: `This module is missing — ${id} pages/KPI drill-downs that depend on it will not work.`, suggestion: 'check the script tag (and cache version) in index.html, then hard reload.' });
    });
    // 🔁 FF T+1 lag config sanity
    if (FF.filters && typeof FF.filters.ffLagDays === 'function') {
      const lag = FF.filters.ffLagDays();
      if (!Number.isFinite(lag) || lag < 0 || lag > 7) diagFinding(out, { id: 'config-ff-lag', category: 'Data source', severity: 'medium', safe: false, page: 'Site config', selector: 'FF.config.ffIssuanceLagDays', context: `ffIssuanceLagDays = ${String(lag)}`, explanation: 'The FF issuance lag must be between 0–7 days (default 1 = today data tomorrow).', suggestion: 'Fix ffIssuanceLagDays in Settings → Sheets & tabs / config.' });
    }
    // KPI card contract: har data-kpi spec parse hona chahiye, warna click par galat drawer khulta hai.
    const KNOWN_SRC = ['ff', 'gv', 'both'];
    const KNOWN_SCOPE = ['day', 'mtd', 'month', 'range', 'stock', 'agents', 'status', 'stockreport'];
    const KNOWN_F = ['vc4', 'comm', 'vc20', 'vc5p', 'repl', 'chassis', 'wrong', 'gv', 'ff'];
    [...root.querySelectorAll('[data-kpi]')].forEach((el) => {
      const raw = el.getAttribute('data-kpi');
      if (!raw) return;
      const p = new URLSearchParams(raw);
      const bad = [];
      if (p.get('src') && !KNOWN_SRC.includes(p.get('src'))) bad.push(`src=${p.get('src')}`);
      if (p.get('scope') && !KNOWN_SCOPE.includes(p.get('scope'))) bad.push(`scope=${p.get('scope')}`);
      String(p.get('f') || '').split(',').map((x) => x.trim()).filter(Boolean).forEach((x) => { if (!KNOWN_F.includes(x)) bad.push(`f=${x}`); });
      if (bad.length) diagFinding(out, { id: `kpi-spec-${diagSelector(el)}-${out.length}`, category: 'KPI card consistency', severity: 'medium', safe: false, page: route, selector: diagSelector(el), context: `${diagText(el, 60) || 'KPI'} → data-kpi="${raw}"`, explanation: `KPI drill-down spec me unknown key: ${bad.join(', ')}. On click the drawer may open wrong or empty.`, suggestion: `Allowed: src ${KNOWN_SRC.join('/')} · scope ${KNOWN_SCOPE.join('/')} · f ${KNOWN_F.join('/')}.` });
    });
    return out;
  }
  // Boot par saved repairs apply karo — fix har page/reload par pehle se lagi rehti hai.
  try { if (typeof document !== 'undefined') { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => applyRepairCss()); else applyRepairCss(); } } catch { /* ignore */ }
  function applyDiagnosticFix(f) {
    if (!f || !f.safe) return false;
    const el = f.element;
    if (f.fixType === 'aria') { if (!el) return false; el.setAttribute('aria-label', el.getAttribute('title') || 'Action'); f.fixed = true; return true; }
    if (f.fixType === 'alt') { if (!el) return false; el.setAttribute('alt', ''); f.fixed = true; return true; }
    // 🆕 attribute repair (jaise data-kpi-self) — DOM par turant + localStorage rule + watcher se har re-render par.
    if (ATTR_FIX[f.fixType]) {
      const saved = addAttrRepair(f);
      if (el && el.setAttribute) { try { el.setAttribute(ATTR_FIX[f.fixType].attr, ATTR_FIX[f.fixType].value); } catch { /* ignore */ } }
      startAttrRepairWatcher();
      f.fixed = saved || !!el;
      return true;
    }
    if (!REPAIR_CSS[f.fixType]) return false;
    // 1) Site-wide persistent CSS rule (page change / reload ke baad bhi lagu rehta hai)
    const saved = addRepair(f);
    // 2) Turant visible asar current element par
    if (el && el.style) {
      el.classList.add(f.fixType === 'wrap' ? 'ff-diagnostic-fixed' : f.fixType === 'control' ? 'ff-diagnostic-control-fixed' : 'ff-diagnostic-kpi-fixed');
      Object.assign(el.style, f.fixType === 'wrap'
        ? { minWidth: '0', maxWidth: '100%', overflowWrap: 'anywhere', wordBreak: 'break-word', whiteSpace: 'normal' }
        : f.fixType === 'control'
          ? { maxWidth: '100%', minWidth: '0', flexShrink: '1', whiteSpace: 'normal' }
          : { minWidth: '0', maxWidth: '100%' });
    }
    // Element DOM me na ho (ya naya render ho) par rule hai to bhi fix ho chuka maana jayega.
    f.fixed = saved || !!el;
    return true;
  }
  /** Kya is finding ka repair pehle se saved hai? (page reload ke baad bhi "Fixed" dikhe) */
  function repairSaved(f) {
    if (!f || !f.safe) return false;
    const selector = f.repairSelector || diagStableSelector(f.element);
    if (!selector) return false;
    if (ATTR_FIX[f.fixType]) return attrRepairRules().some((r) => r.selector === selector && r.fixType === f.fixType);
    if (!REPAIR_CSS[f.fixType]) return false;
    return repairRules().some((r) => r.selector === selector && r.fixType === f.fixType);
  }
  // ============ 🩺 Diagnostics v2 (v3.37) — "Settings ke diagnose button se sab detect + fix" ============
  /** 🎯 Root-cause detector: kuch pages apne KPI card ka click khud handle karte hain (data-ua-flag,
      data-as-age), lekin app.js ka GLOBAL `.kpi, [data-kpi]` handler bhi usi click par chal jaata hai.
      Dono drawer khulte hain aur aakhri wala (card ke title se inferred, period ignore) jeet jaata hai →
      "card ka apna data drawer me nahi dikhta". Fix = card par `data-kpi-self="1"` (global handler skip). */
  const SELF_KPI_ATTRS = ['data-ua-flag', 'data-as-age'];
  const LS_ATTR_REPAIRS = 'ff_diag_attr_repairs';
  const LS_SPEED_PREFS = 'ff_speed_prefs';
  const LS_DIAG_HISTORY = 'ff_diag_history';
  const ATTR_FIX = { kpiSelf: { attr: 'data-kpi-self', value: '1', label: 'Let the page handle the card click itself (global kpiDetail hijack off)' } };

  function attrRepairRules() { try { const v = JSON.parse(localStorage.getItem(LS_ATTR_REPAIRS) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
  function writeAttrRepairs(rules) { try { localStorage.setItem(LS_ATTR_REPAIRS, JSON.stringify((rules || []).slice(-120))); } catch { /* private mode */ } applyAttrRepairs(); }
  function addAttrRepair(f) {
    const selector = f.repairSelector || diagStableSelector(f.element);
    if (!selector || !ATTR_FIX[f.fixType]) return false;
    const rules = attrRepairRules().filter((r) => !(r.selector === selector && r.fixType === f.fixType));
    rules.push({ selector, fixType: f.fixType, at: Date.now(), page: f.page || '' });
    writeAttrRepairs(rules);
    f.repairSelector = selector;
    return true;
  }
  /** Saved attribute repairs DOM par lagao — page re-render ke baad watcher dobara laga deta hai. */
  function applyAttrRepairs(root) {
    try {
      if (typeof document === 'undefined') return 0;
      const rules = attrRepairRules();
      if (!rules.length) return 0;
      const scope = root || document;
      let n = 0;
      for (const r of rules) {
        const fix = ATTR_FIX[r.fixType];
        if (!fix || !r.selector || !scope.querySelectorAll) continue;
        let els = [];
        try { els = [...scope.querySelectorAll(r.selector)]; } catch { els = []; }
        for (const el of els) { if (el && el.getAttribute && el.getAttribute(fix.attr) !== fix.value) { el.setAttribute(fix.attr, fix.value); n++; } }
      }
      return n;
    } catch { return 0; }
  }
  let attrWatcher = null;
  /** Naya page render hote hi saved attr repairs dobara lagao (re-render par fix gayab na ho). */
  function startAttrRepairWatcher() {
    try {
      if (attrWatcher || typeof MutationObserver === 'undefined' || !document.body) return;
      let pending = false;
      attrWatcher = new MutationObserver(() => {
        if (pending || !attrRepairRules().length) return;
        pending = true;
        setTimeout(() => { pending = false; applyAttrRepairs(document); }, 250);
      });
      attrWatcher.observe(document.body, { childList: true, subtree: true });
    } catch { /* watcher optional hai */ }
  }

  /** ⚡ Speed doctor — user ke apne performance prefs; app.js inhe boot par hi laga deta hai. */
  const SPEED_PREF_DEFS = [
    { key: 'reduceMotion', label: '🎞 Animations band (ff-no-anim)', hint: 'Drawer/table transitions are removed — a card click opens instantly, with the biggest difference on older devices.' },
    { key: 'lite', label: '🪶 Lite mode (ff-lite)', hint: 'Lighter heavy visual layer (shadows/gradients/big tables) — faster scroll and paint.' },
    { key: 'uaFastScan', label: '🚀 Unusual Activity: Fast scan mode', hint: 'The page paints instantly from daily numbers; a server scan cache up to 30 min old is used, a fresh scan only on ↻ Re-scan.' }
  ];
  function speedPrefs() { try { return JSON.parse(localStorage.getItem(LS_SPEED_PREFS) || '{}') || {}; } catch { return {}; } }
  function applySpeedPrefs(p) {
    try {
      const prefs = p || speedPrefs();
      const root = (typeof document !== 'undefined' && document.documentElement) || null;
      if (!root || !root.classList) return prefs;
      root.classList.toggle('ff-no-anim', !!prefs.reduceMotion);
      root.classList.toggle('ff-lite', !!prefs.lite);
      return prefs;
    } catch { return {}; }
  }
  function setSpeedPref(key, val) {
    const next = { ...speedPrefs(), [key]: !!val };
    try { localStorage.setItem(LS_SPEED_PREFS, JSON.stringify(next)); } catch { /* private mode */ }
    applySpeedPrefs(next);
    return next;
  }

  /** 🧾 Scan history — "pichli baar kitne findings the" compare karne ke liye (last 20 scans). */
  function diagHistory() { try { const v = JSON.parse(localStorage.getItem(LS_DIAG_HISTORY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
  function pushDiagHistory(entry) { try { localStorage.setItem(LS_DIAG_HISTORY, JSON.stringify([entry, ...diagHistory()].slice(0, 20))); } catch { /* ignore */ } }

  /** 🔎 DOM pass: KPI cards jinka click page khud handle karta hai par `data-kpi-self` missing hai. */
  function diagSelfKpiFindings(out, route) {
    try {
      if (typeof document === 'undefined' || !document.querySelectorAll) return out;
      for (const el of [...document.querySelectorAll('.kpi, [data-kpi]')]) {
        if (!el || !el.hasAttribute || el.hasAttribute('data-kpi-self')) continue;
        const attrs = SELF_KPI_ATTRS.filter((a) => el.hasAttribute(a));
        if (!attrs.length) continue;                    // normal kpiDetail card — theek hai
        const sel = diagStableSelector(el) || diagSelector(el);
        diagFinding(out, {
          id: `kpi-self-${sel}-${attrs.join('-')}`,
          category: 'KPI card click',
          severity: 'high',
          safe: true,
          fixType: 'kpiSelf',
          page: route,
          selector: sel,
          element: el,
          context: `${diagText(el, 60) || 'KPI card'} → ${attrs.join(' + ')}${el.hasAttribute('data-kpi') ? ' + data-kpi' : ''}`,
          explanation: 'This card uses the page own click handler, but the global `.kpi` handler (FF.kpiDetail) also runs on the same click. Two drawers open and the last one shows data INFERRED from the card title (period/flag ignored) — that is why the card number does not match the drawer and the click feels slow.',
          suggestion: 'The Fix button puts data-kpi-self="1" on the card (saved site-wide and re-applied on re-render). For a permanent fix keep the same attribute in the source too — in v3.37 it was already done on unusual.js/agentSummary.js.'
        });
      }
    } catch { /* DOM pass optional */ }
    return out;
  }

  /** 🐢 Page weight/render timings — "kaunsa page site ko slow karta hai" ka exact jawab. */
  function diagPageWeightFindings(out, stats) {
    for (const s of stats || []) {
      const kb = Math.round((s.chars || 0) / 1024);
      const ctx = `${s.label || s.page} · render ${U.fmt(s.ms)}ms · ${U.fmt(s.nodes)} DOM nodes · ${U.fmt(kb)} KB HTML`;
      if (s.ms > 2500 || s.nodes > 5000 || kb > 400) {
        diagFinding(out, {
          id: `page-weight-${s.page}`, category: 'Page speed', severity: s.ms > 6000 || s.nodes > 12000 ? 'high' : 'medium',
          safe: false, page: s.label || s.page, selector: `#/${s.page}`, context: ctx,
          explanation: 'This page render/DOM is heavy — clicks, scrolling and drawers lag because of it.',
          suggestion: 'Keep tables on a cap + "Load more" (the Unusual Activity CAP_LEDGER/CAP_DRAWER pattern), fill big sections in chunks, and turn on Lite mode / Animations off in ⚡ Speed doctor.'
        });
      }
    }
    return out;
  }

  /** 🗂 Data health — store snapshot + Unusual Activity tag scan ka asli status. */
  function diagDataHealthFindings(out) {
    try {
      const daily = (FF.store && FF.store.get && FF.store.get('daily')) || [];
      if (!daily.length) {
        diagFinding(out, { id: 'diag-store-empty', category: 'Data health', severity: 'high', safe: false, page: 'Site snapshot', selector: 'FF.store.daily', context: 'The store has 0 daily rows', explanation: 'Without daily rows all KPI/anomaly cards will show empty or wrong.', suggestion: 'Press ↻ Refresh in the topbar; check the EIR/REPORT sheet ID + mapping in Settings → Sheets.' });
      }
      const ua = FF.unusual;
      if (ua && ua.state) {
        const st = ua.state;
        if (st.scanError) diagFinding(out, { id: 'diag-ua-scan-error', category: 'Unusual Activity scan', severity: 'high', safe: false, page: 'Unusual Activity', selector: '/api/unusual/scan', context: `Server scan error: ${st.scanError}`, explanation: 'Server-side tag scan fail hua, isliye page browser fallback par chala (slow + adhoora data).', suggestion: 'Press Unusual Activity → 🩺 Diagnose → ↻ Deep scan. In the deploy, server.js and unusual-scan.js must be the same version (hard reload / clear the sw cache).' });
        const meta = (st.scan && st.scan.meta) || null;
        if (meta && meta.complete === false) diagFinding(out, { id: 'diag-ua-incomplete', category: 'Unusual Activity scan', severity: 'medium', safe: false, page: 'Unusual Activity', selector: 'scan.meta.complete', context: `Scan adhoora · ${U.fmt(meta.rowsRead || 0)} rows · ${U.fmt(meta.pages || 0)} pages`, explanation: 'Because of the sheet paging cap some tag rows were not read — duplicate/wrong counts may appear low.', suggestion: 'Shorten the date range (7–15 days) or ask the admin to raise the page cap.' });
        if (meta && meta.offsetIssue) diagFinding(out, { id: 'diag-ua-offset', category: 'Unusual Activity scan', severity: 'high', safe: false, page: 'Unusual Activity', selector: 'gviz offset', context: 'Google gviz offset paging is repeating rows', explanation: 'With offset-based paging the sheet returns the same rows again → counts get doubled.', suggestion: 'The scan library verifies the offset and falls back; if it still shows, shorten the range.' });
        if (st.scan && st.scan.at && Date.now() - st.scan.at > 60 * 60000) diagFinding(out, { id: 'diag-ua-stale', category: 'Unusual Activity scan', severity: 'low', safe: false, page: 'Unusual Activity', selector: 'scan.at', context: `Aakhri tag scan ${U.timeLabel(st.scan.at)} belongs to`, explanation: 'The scan is old — new tags are not in it.', suggestion: 'Unusual Activity → ↻ Re-scan (fresh) dabao.' });
        if (st.lastPaintMs > 400) diagFinding(out, { id: 'diag-ua-paint', category: 'Page speed', severity: 'medium', safe: false, page: 'Unusual Activity', selector: 'paintAll()', context: `Last paint ${U.fmt(st.lastPaintMs)}ms (paint #${U.fmt(st.paintCount || 0)})`, explanation: 'Page paint is taking more than 400ms — tables/DOM are heavy.', suggestion: '⚡ Turn on Lite mode in Speed doctor; the ledger/drawer caps are already chunked.' });
      }
    } catch { /* data pass optional */ }
    return out;
  }

  /** 🔬 Card ↔ drawer parity probe — Unusual Activity ke har KPI card ko asli me click karke verify. */
  async function runCardParityProbe(body) {
    const out = U.$('#diag-parity-out', body);
    if (!out) return [];
    out.innerHTML = '<p class="dim small">The Unusual Activity page has been removed — this probe no longer runs.</p>';
    return [];
    // eslint-disable-next-line no-unreachable
    const app = FF.app;
    if (!app || !app.navigate) throw new Error('The app shell is not ready');
    const back = (app.current && app.current.page) || 'settings';
    out.innerHTML = U.spinner('Clicking every Unusual Activity KPI card to verify the drawer number…');
    try {
      if (FF.lazy && FF.lazy.ensure) await FF.lazy.ensure('unusual');
      app.navigate('unusual', {});
      await new Promise((r) => setTimeout(r, 2500));          // instant paint + background scan settle
      if (!FF.unusual || typeof FF.unusual.probeCards !== 'function') throw new Error('FF.unusual.probeCards not found — looks like an old cache, do a hard reload (Ctrl+Shift+R)');
      const results = (await FF.unusual.probeCards(out)) || [];
      const bad = results.filter((r) => !r.ok);
      for (const r of bad) {
        diagFinding(diagnosticState.findings || (diagnosticState.findings = []), {
          id: `parity-${r.flag}`, category: 'Card ↔ drawer parity', severity: 'high', safe: false,
          page: 'Unusual Activity', selector: `[data-ua-flag="${r.flag}"]`,
          context: `${r.label}: card "${r.card}" vs drawer "${r.drawerTitle}"`,
          explanation: `The card number was not found in the drawer (title ${r.okTitle ? '✓' : '✗'} · value ${r.okValue ? '✓' : '✗'} · unit ${r.okUnit ? '✓' : '✗'}).`,
          suggestion: 'Run Unusual Activity → 🩺 Diagnose → ↻ Deep scan (fresh); then repeat this probe.'
        });
      }
      const head = `<p class="dim small">${U.fmt(results.length)} KPI cards test hue · ${bad.length ? `<b class="red">${U.fmt(bad.length)} mismatch</b>` : '<b>✅ every card number matched exactly in the drawer</b>'}</p>`;
      out.innerHTML = head + out.innerHTML.replace(/^<p class="dim small">[\s\S]*?<\/p>/, '');
      return results;
    } finally {
      app.navigate(back, back === 'settings' ? { tab: 'diagnostics' } : {});
      await new Promise((r) => setTimeout(r, 700));
    }
  }

  /** Findings ko filter/search/group karke dikhane ke liye view state. */
  const diagView = { sev: 'all', cat: 'all', q: '', group: 'none' };
  function diagVisibleFindings() {
    const q = (diagView.q || '').trim().toLowerCase();
    let list = (diagnosticState.findings || []).filter((f) => {
      if (diagView.sev !== 'all' && f.severity !== diagView.sev) return false;
      if (diagView.cat !== 'all' && (f.category || 'Other') !== diagView.cat) return false;
      if (!q) return true;
      return `${f.category} ${f.page} ${f.selector} ${f.context} ${f.explanation} ${f.suggestion}`.toLowerCase().includes(q);
    });
    if (diagView.group !== 'none') {
      const key = (f) => (diagView.group === 'page' ? (f.page || '—') : (f.category || 'Other'));
      list = list.slice().sort((a, b) => String(key(a)).localeCompare(String(key(b))) || (a.severity === b.severity ? 0 : a.severity === 'high' ? -1 : 1));
    }
    return list;
  }
  function diagExport(kind) {
    const list = diagVisibleFindings();
    const head = ['severity', 'category', 'page', 'selector', 'context', 'why', 'fix', 'fixed', 'safeFix'];
    const rows = list.map((f) => [f.severity || '', f.category || '', f.page || '', f.selector || '', f.context || '', f.explanation || '', f.suggestion || '', f.fixed ? 'yes' : 'no', f.safe ? 'yes' : 'no']);
    const stampName = U.slug(`${U.stamp()}-diagnostics`);
    if (kind === 'csv') { U.downloadCsv(`${stampName}.csv`, head, rows); return rows.length; }
    if (kind === 'json') {
      const payload = { exportedAt: new Date().toISOString(), scannedAt: diagnosticState.scannedAt || null, count: rows.length, findings: rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]]))) };
      U.downloadBlob(`${stampName}.json`, new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
      return rows.length;
    }
    const text = rows.map((r) => `[${String(r[0]).toUpperCase()}] ${r[1]} · ${r[2]} · ${r[3]}\n  ${r[4]}\n  Why: ${r[5]}\n  Fix: ${r[6]}`).join('\n\n');
    void U.copyText(`🩺 First Forward diagnostics — ${rows.length} findings (${U.timeLabel(Date.now())})\n\n${text}`);
    return rows.length;
  }

  function renderDiagnosticResults(body) {
    const box = U.$('#diag-results', body), status = U.$('#diag-status', body), fixAll = U.$('#diag-fix-all', body), scan = U.$('#diag-scan', body);
    if (!box) return;
    const list = (diagnosticState.findings || []).map((f) => ({ ...f, fixed: f.fixed || repairSaved(f) }));
    diagnosticState.findings = list;
    if (scan) scan.textContent = diagnosticState.scannedAt ? '↻ Rescan site' : '🩺 Scan site now';
    const safe = list.filter((f) => f.safe && !f.fixed);
    const savedCss = repairRules().length, savedAttr = attrRepairRules().length, savedCount = savedCss + savedAttr;
    const counts = ['high', 'medium', 'low'].map((s) => `${s}: ${list.filter((f) => f.severity === s).length}`).join(' · ');
    if (status) status.textContent = diagnosticState.running ? 'Scanning…' : (diagnosticState.scannedAt ? `${list.length} findings · ${counts}${savedCount ? ` · 🛠 ${savedCount} saved repair${savedCount > 1 ? 's' : ''} active` : ''} · ${U.timeLabel(diagnosticState.scannedAt)}` : 'Not scanned yet');
    if (fixAll) { fixAll.disabled = !safe.length; fixAll.textContent = safe.length ? `🛠 Fix all safe (${safe.length})` : '🛠 Fix all safe'; }

    // ---- toolbar (filter / search / group / export) ----
    const toolbar = U.$('#diag-toolbar', body);
    if (toolbar) toolbar.hidden = !list.length;
    const catSel = U.$('#diag-filter-cat', body);
    if (catSel) {
      const cats = [...new Set(list.map((f) => f.category || 'Other'))].sort();
      if (diagView.cat !== 'all' && !cats.includes(diagView.cat)) diagView.cat = 'all';
      const cur = diagView.cat;
      catSel.innerHTML = `<option value="all">All categories (${list.length})</option>` + cats.map((c) => `<option value="${esc(c)}"${c === cur ? ' selected' : ''}>${esc(c)} (${list.filter((f) => (f.category || 'Other') === c).length})</option>`).join('');
    }
    const sevSel = U.$('#diag-filter-sev', body);
    if (sevSel) sevSel.innerHTML = ['all', 'high', 'medium', 'low'].map((v) => `<option value="${v}"${diagView.sev === v ? ' selected' : ''}>${v === 'all' ? `All severities (${list.length})` : `${v} (${list.filter((f) => f.severity === v).length})`}</option>`).join('');
    const grpSel = U.$('#diag-group', body);
    if (grpSel) grpSel.innerHTML = [['none', 'No grouping'], ['category', 'Group: category'], ['page', 'Group: page'], ['severity', 'Group: severity']].map(([v, l]) => `<option value="${v}"${diagView.group === v ? ' selected' : ''}>${l}</option>`).join('');
    const search = U.$('#diag-search', body);
    if (search && search.value !== diagView.q) search.value = diagView.q || '';

    const visible = diagVisibleFindings();
    const histBox = U.$('#diag-history', body);
    if (histBox) {
      const h = diagHistory();
      histBox.innerHTML = h.length ? `<div class="diag-saved"><b>🧾 Scan history</b> ${h.slice(0, 5).map((e) => `<span class="chip">${U.timeLabel(e.at)} · ${e.scope || 'site'} · ${U.fmt(e.total)} findings (${U.fmt(e.high)} high)${e.repairs ? ` · 🛠 ${U.fmt(e.repairs)}` : ''}</span>`).join(' ')}</div>` : '';
    }
    if (!diagnosticState.scannedAt) { box.innerHTML = '<div class="diag-empty">🩺 Press the Scan button — the currently rendered pages, registered actions, KPI cards (including click hijack), accessibility, page speed/DOM weight and the available FF data consistency checks will run. The Fix button saves safe repairs SITE-WIDE (they also apply after a reload).</div>'; return; }
    if (!list.length) { box.innerHTML = `<div class="diag-ok">✅ No detectable issues found. Source snapshots, KPI cards, routes, page speed and the responsive UI look normal.${savedCount ? `<br><small class="dim">🛠 ${savedCount} saved repair rule active — it applies on every page.</small>` : ''}</div>`; return; }
    if (!visible.length) { box.innerHTML = `<div class="diag-empty">🔍 No findings for this filter/search — ${list.length} findings me se.</div>`; return; }

    const groupKey = (f) => (diagView.group === 'page' ? (f.page || '—') : diagView.group === 'severity' ? (f.severity || 'low') : (f.category || 'Other'));
    let lastGroup = null;
    const articles = visible.map((f) => {
      const head = diagView.group !== 'none' && groupKey(f) !== lastGroup ? `<div class="diag-group-head">${esc(String(groupKey(f)))} <small class="dim">(${U.fmt(visible.filter((x) => groupKey(x) === groupKey(f)).length)})</small></div>` : '';
      lastGroup = groupKey(f);
      const fixLabel = f.fixType === 'kpiSelf' ? '🛠 Fix: make the card page-owned (site-wide)' : '🛠 Fix (site-wide)';
      return `${head}<article class="diag-finding ${esc(f.severity)} ${f.fixed ? 'fixed' : ''}">
      <div class="diag-finding-head"><span class="diag-severity">${f.severity === 'high' ? '⛔ High' : f.severity === 'medium' ? '⚠️ Medium' : 'ℹ️ Low'}</span><b>${esc(f.category)}</b><small>${esc(f.page)} · ${esc(f.selector)}</small></div>
      <p><b>${esc(f.context)}</b><br>${esc(f.explanation)}</p><p class="dim small"><b>Suggested fix:</b> ${esc(f.suggestion)}</p>
      ${f.safe && !f.fixed ? `<button class="btn small primary" data-diagnostic-fix="${esc(f.id)}">${fixLabel}</button>` : f.fixed ? '<span class="diag-fixed">✅ Fixed &amp; saved — poore site par lagu (rescan recommended)</span>' : '<span class="diag-source-note">🗂️ Source/config correction required — no unsafe browser fix applied</span>'}
    </article>`;
    }).join('');

    box.innerHTML = `${savedCount ? `<div class="diag-saved"><b>🛠 ${savedCount} saved repair${savedCount > 1 ? 's' : ''}</b> apply to the whole site${savedAttr ? ` (${savedAttr} attribute rule — re-applied automatically on re-render)` : ''} (page change / reload ke baad bhi). <button class="btn small" type="button" data-diag-clear-repairs>Clear all repairs</button></div>` : ''}
    <div class="dim small diag-count">Are shown <b>${U.fmt(visible.length)}</b> / ${U.fmt(list.length)} findings${diagView.q ? ` · search "${esc(diagView.q)}"` : ''}</div>
    ${articles}`;
    // delegated fix buttons — har re-render ke baad dobara wire (results box ke andar hi).
    U.$$('[data-diagnostic-fix]', box).forEach((btn) => btn.addEventListener('click', () => {
      const finding = (diagnosticState.findings || []).find((f) => f.id === btn.dataset.diagnosticFix);
      if (applyDiagnosticFix(finding)) { renderDiagnosticResults(body); U.toast('🛠 Safe fix applied site-wide + saved ✓', 'ok'); void runSiteDiagnostics(body); }
      else U.toast('This finding cannot be fixed safely from the browser — fix the source/config', 'warn');
    }));
    const clearIn = U.$('[data-diag-clear-repairs]', box);
    if (clearIn) clearIn.addEventListener('click', () => { writeRepairs([]); writeAttrRepairs([]); U.toast('All saved repairs removed', 'warn'); renderDiagnosticResults(body); });
  }

  /** 🐢 Har page ka render time + DOM weight — "site slow kyun hai" ka page-level jawab. */
  function renderPageStats(body) {
    const box = U.$('#diag-page-stats', body);
    if (!box) return;
    const stats = diagnosticState.pageStats || [];
    if (!stats.length) { box.innerHTML = '<p class="dim small">🌐 Run "Scan every page" → each page render time, DOM nodes and HTML weight will appear here.</p>'; return; }
    const worst = stats.slice().sort((a, b) => b.ms - a.ms)[0];
    box.innerHTML = `<p class="dim small">Sabse bhaari page: <b>${esc(worst.label || worst.page)}</b> · ${U.fmt(worst.ms)}ms · ${U.fmt(worst.nodes)} nodes</p>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Page</th><th class="num">Render</th><th class="num">DOM nodes</th><th class="num">HTML</th></tr></thead>
      <tbody>${stats.slice().sort((a, b) => b.ms - a.ms).map((s) => `<tr><td><b>${esc(s.label || s.page)}</b></td><td class="num">${s.ms > 2500 ? `<b class="count red">${U.fmt(s.ms)}ms</b>` : `${U.fmt(s.ms)}ms`}</td><td class="num">${s.nodes > 5000 ? `<b class="count amber">${U.fmt(s.nodes)}</b>` : U.fmt(s.nodes)}</td><td class="num">${U.fmt(Math.round((s.chars || 0) / 1024))} KB</td></tr>`).join('')}</tbody></table></div>`;
  }

  async function runSiteDiagnostics(body) {
    if (diagnosticState.running) return;
    diagnosticState.running = true; renderDiagnosticResults(body);
    // Pehle saved repairs laga do — warna fix kiye hue cards har scan me dobara "problem" bankar aate hain.
    applyAttrRepairs(document);
    applySpeedPrefs();
    const route = (FF.app && FF.app.current && FF.app.current.page) || 'current page';
    const findings = scanDomDiagnostics();
    diagSelfKpiFindings(findings, route);
    diagDataHealthFindings(findings);
    diagPageWeightFindings(findings, diagnosticState.pageStats);
    try {
      // Keep the data-source pass behind the same permission gate as the Performance page. The
      // site-wide UI scan is safe for every Settings user, but a member must not learn source
      // totals or sheet diagnostics for a page they cannot open.
      if ((A.isAdmin() || A.can('performance')) && FF.pages && FF.pages.performance && FF.pages.performance.diagnostics) {
        const result = await FF.pages.performance.diagnostics();
        (result.findings || []).forEach((f) => diagFinding(findings, { ...f, page: f.page || 'Performance', category: f.category || 'Data source' }));
      }
    } catch (err) {
      diagFinding(findings, { id: 'diag-performance-scan', severity: 'medium', category: 'Data source', safe: false, page: 'Performance', selector: 'diagnostics()', context: 'Performance scan unavailable', explanation: err.message || String(err), suggestion: 'Refresh the Performance page/data source and scan again.' });
    }
    const loadedAt = (FF.store && FF.store.loadedAt) || (FF.gv && FF.gv.loadedAt) || (FF.data && FF.data.lastLoadAt);
    if (loadedAt) {
      const age = Math.max(0, Date.now() - new Date(loadedAt).getTime());
      if (age > 8 * 3600000) diagFinding(findings, { id: 'diag-site-snapshot-stale', severity: age > 24 * 3600000 ? 'high' : 'medium', category: 'Stale data', page: 'Site snapshot', selector: 'FF.store.loadedAt', context: `${U.timeLabel(loadedAt)} · the snapshot is old`, explanation: 'The site in-memory snapshot is older than the recommended freshness window.', suggestion: 'Press Refresh in the topbar and let the source sync complete.' });
    }
    diagnosticState.findings = findings; diagnosticState.scannedAt = Date.now(); diagnosticState.running = false;
    pushDiagHistory({ at: diagnosticState.scannedAt, scope: route, total: findings.length, high: findings.filter((f) => f.severity === 'high').length, medium: findings.filter((f) => f.severity === 'medium').length, low: findings.filter((f) => f.severity === 'low').length, repairs: repairRules().length + attrRepairRules().length });
    renderDiagnosticResults(body);
  }
  /** 🌐 Poora site scan — har permitted page ko render karke uske DOM ko check karta hai.
      (Pehle scan sirf current page + shell dekhta tha, isliye "diagnose kaam nahi karta" lagta tha.) */
  async function scanEveryPage(onProgress) {
    const app = FF.app;
    if (!app) throw new Error('The app shell is not ready yet');
    const startPage = (app.current && app.current.page) || 'settings';
    const pages = (app.PAGES || []).filter((d) => d && d.id && d.id !== 'settings' && FF.pages[d.id] && typeof FF.pages[d.id].render === 'function'
      && !(d.adminOnly && !A.isAdmin()) && (!d.perm || A.can(d.perm)));
    const found = []; const failed = []; const stats = [];
    applyAttrRepairs(document);
    for (let i = 0; i < pages.length; i++) {
      const def = pages[i];
      if (onProgress) onProgress(i + 1, pages.length, def);
      try {
        const t0 = Date.now();
        app.navigate(def.id, {});
        await new Promise((r) => setTimeout(r, 900));   // render + layout settle
        const ms = Date.now() - t0;
        const main = (typeof document !== 'undefined' && (document.getElementById('main') || document.body)) || null;
        let nodes = 0, chars = 0;
        try { nodes = main ? (main.querySelectorAll ? main.querySelectorAll('*').length : 0) : 0; } catch { nodes = 0; }
        try { chars = main ? String(main.innerHTML || '').length : 0; } catch { chars = 0; }
        stats.push({ page: def.id, label: def.label || def.id, ms, nodes, chars });
        const pageFindings = scanDomDiagnostics();
        diagSelfKpiFindings(pageFindings, def.label || def.id);
        found.push(...pageFindings);
      } catch (err) { failed.push({ page: def.id, label: def.label || def.id, error: err && err.message ? err.message : String(err) }); }
    }
    diagnosticState.pageStats = stats;
    diagDataHealthFindings(found);
    diagPageWeightFindings(found, stats);
    if (startPage) { app.navigate(startPage, startPage === 'settings' ? { tab: 'diagnostics' } : {}); await new Promise((r) => setTimeout(r, 700)); }
    return { found, failed, pages: pages.length, stats };
  }

  function systemHealthCard() {
    return section('🟢 Live System Health', '<p class="dim small">Live API response, durable storage, mobile push and stock-age status. A fresh check runs on refresh; this does not modify sheet data.</p><div class="btn-row"><button class="btn primary" id="sys-health-refresh">↻ Check live health</button><span class="dim small" id="sys-health-checked">Not checked yet</span></div><div id="sys-health-out"><p class="dim small">Health check loading…</p></div>', 'Fast check · read-only · no settings or Google Sheet writes.');
  }
  async function loadSystemHealth(body) {
    const out = U.$('#sys-health-out', body), note = U.$('#sys-health-checked', body), btn = U.$('#sys-health-refresh', body);
    if (!out) return;
    if (btn) btn.disabled = true;
    const start = Date.now();
    try {
      const h = await A.api('/api/health');
      const elapsed = Date.now() - start, st = h.storage || {}, push = h.push || {}, age = h.stockAge || {};
      const item = (label, value, ok) => `<div class="kpi"><div class="kpi-label">${esc(label)}</div><div class="kpi-value" style="font-size:1.05rem">${esc(String(value))}</div><div class="kpi-foot">${ok === true ? '🟢 OK' : ok === false ? '🟠 Check needed' : 'ℹ️ Status'}</div></div>`;
      const storageOk = st.durable === true && !st.error;
      const pushOk = !push.enabled || !!(push.selfTest && push.selfTest.ok);
      out.innerHTML = `<div class="kpi-grid">${item('API response', `${elapsed} ms`, elapsed < 1200)}${item('App version', h.version || '—', null)}${item('Storage', `${st.backend || 'unknown'} · ${storageOk ? 'durable' : 'verify persistence'}`, storageOk)}${item('Mobile push', !push.enabled ? 'Not configured' : pushOk ? 'Configured · self-test OK' : 'Needs attention', pushOk)}${item('Stock-age index', age.ready ? `Ready · ${age.ageSec ?? 0}s old` : age.building ? 'Building' : 'Not ready', !!age.ready)}${item('Server cache', `${h.cached ?? '—'} entries · TTL ${h.cacheSeconds ?? '—'}s`, null)}</div>${st.warning ? `<p class="dim small">⚠️ ${esc(st.warning)}</p>` : ''}${st.error && A.isAdmin && A.isAdmin() ? `<p class="dim small">Storage error: ${esc(st.error)}</p>` : ''}`;
      if (note) note.textContent = `Checked ${new Date().toLocaleTimeString()} · ${elapsed} ms`;
    } catch (err) {
      out.innerHTML = `<p class="dim">🔴 Health check failed: ${esc(err && err.message || 'request failed')}</p>`;
      if (note) note.textContent = 'Check failed';
    } finally { if (btn) btn.disabled = false; }
  }

  // 🩺 v3.125.488 — users ke browser / app me aaye JS errors + har page kitne second me khula
  async function fillClientHealth(body) {
    const host = body.querySelector('#ch-live'); if (!host) return;
    let j; try { j = await A.api('/api/admin/client-health'); } catch (e) { host.innerHTML = `<p class="dim small">⚠️ ${esc((e && e.message) || e)}</p>`; return; }
    const sec = (ms) => `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)}s`;
    const tone = (ms) => (ms > 6000 ? 'red' : ms > 2500 ? 'amber' : 'green');
    const when = (t) => U.timeLabel ? U.timeLabel(t) : new Date(t).toLocaleTimeString();
    const pages = (j.pages || []).slice(0, 40).map((p) => `<tr><td><b>${esc(p.page === '__boot' ? '🚀 Site khulna (pehla paint)' : p.page)}</b> <small class="dim">${p.app ? '📱 app' : '🌐 web'}</small></td><td class="num">${U.fmt(p.n)}</td><td class="num"><span class="badge ${tone(p.avg)}">${sec(p.avg)}</span></td><td class="num"><span class="badge ${tone(p.p90)}">${sec(p.p90)}</span></td><td class="num">${sec(p.max)}</td><td class="num">${U.fmt(p.slow)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">No data yet — it will appear as you open pages</td></tr>';
    const errs = (j.errors || []).slice(0, 40).map((e) => `<tr><td>${esc(when(e.at))}</td><td><b>${esc(e.msg)}</b><br><small class="dim mono">${esc(e.src)}${e.line ? ':' + e.line : ''}</small></td><td>${esc(e.page)}</td><td class="num">${U.fmt(e.n)}</td><td>${esc(e.who)} ${e.app ? '📱' : ''}</td></tr>`).join('') || '<tr><td colspan="5" class="empty">✅ No JS errors occurred</td></tr>';
    const sv = j.server || {}, gs = sv.gvizSnap || {};
    host.innerHTML = `<p class="dim small">Server restart (${esc(when(j.since))}) ke baad se · cache ${U.fmt(sv.cacheEntries)} queries (${sv.cacheMB} MB) · Sheet snapshot: ${gs.loaded ? `${U.fmt(gs.loaded)} restored at boot` : '—'}${gs.savedAt ? ` · aakhri save ${esc(when(gs.savedAt))} (${U.fmt(gs.saved)})` : ''}</p>
      <h4 style="margin:10px 0 6px">⏱ Page speed (hara &lt; 2.5s · peela &lt; 6s · laal = slow)</h4>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Page</th><th class="num">Baar</th><th class="num">Avg</th><th class="num">90% users</th><th class="num">Max</th><th class="num">&gt;4s</th></tr></thead><tbody>${pages}</tbody></table></div>
      <h4 style="margin:14px 0 6px">🧯 JavaScript errors</h4>
      <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Kab</th><th>Error</th><th>Page</th><th class="num">Baar</th><th>User</th></tr></thead><tbody>${errs}</tbody></table></div>
      <div class="btn-row" style="margin-top:8px"><button type="button" class="btn small" data-ch-refresh>↻ Refresh</button></div>`;
    const rb = host.querySelector('[data-ch-refresh]'); if (rb) rb.addEventListener('click', () => fillClientHealth(body));
  }
  function diagnosticsTab() {
    const prefs = speedPrefs();
    return section('🩺 Live errors & page speed (sab users ke browser / app se)', '<div id="ch-live"><p class="dim small">Loading…</p></div>') + systemHealthCard() + `${section('🩺 Site diagnostics & safe repair — sab kuch yahin se', '<p>Ek hi button se poora site check hota hai: rendered pages, KPI cards (click hijack samet), links/actions, accessibility, page speed/DOM weight, data health aur available FF source totals. Safe issues <b>Fix</b> se SITE-WIDE repair ho jaate hain (localStorage rule — reload/page change ke baad bhi lagu, attribute rules har re-render par apne aap dobara lagte hain). EIR/REPORT mismatch ko browser me fake nahi kiya jayega.</p><div class="diag-scope"><span>🔎 UI: site shell + current page + open drawers</span><span>🃏 KPI: card ka click sahi handler ko jaata hai ya nahi</span><span>🗂️ Data: FF EIR daily/class vs REPORT + Unusual Activity tag scan health</span><span>🐢 Speed: per-page render ms + DOM weight</span><span>♿ A11y: labels, alt text, hit areas</span></div><div class="btn-row wrap"><button class="btn primary" id="diag-scan">🩺 Scan is page</button><button class="btn" id="diag-scan-all">🌐 Scan every page</button><button class="btn" id="diag-fix-all" disabled>🛠 Fix all safe</button><button class="btn" id="diag-parity">🔬 Card ↔ drawer parity test</button><span class="dim small" id="diag-status">Not scanned yet</span></div><div class="diag-toolbar" id="diag-toolbar" hidden><div class="btn-row wrap"><select class="input" id="diag-filter-sev" title="Severity filter"></select><select class="input" id="diag-filter-cat" title="Category filter"></select><select class="input" id="diag-group" title="Grouping"></select><input class="input" id="diag-search" type="search" placeholder="🔍 findings me dhoondho (page, selector, reason)"><button class="btn small" id="diag-export-csv" title="Visible findings CSV">⬇ CSV</button><button class="btn small" id="diag-export-json" title="Visible findings JSON">⬇ JSON</button><button class="btn small" id="diag-copy" title="Visible findings clipboard par">📋 Copy</button></div></div><div id="diag-parity-out" class="diag-parity"></div><div id="diag-results" class="diag-results"></div><div id="diag-history" class="diag-history"></div>', 'Safe UI fixes apply hote hi rescan karo; source/data findings ko sheet mapping se repair karo.')}`
    + section('🐢 Page speed & DOM weight', '<div id="diag-page-stats"><p class="dim small">🌐 Run "Scan every page" → each page render time, DOM nodes and HTML weight will appear here.</p></div>', 'Heavy page = slow click/scroll. Fixed by caps, chunked rendering and the ⚡ Speed doctor prefs.')
    + section('⚡ Speed doctor — make your site lighter instantly', `<p>These prefs are saved in this browser and <b>boot par turant</b> are applied (app.js hook). On an old/slow device the first difference is seen with "Animations off".</p>
      <div class="pref-list">${SPEED_PREF_DEFS.map((d) => `<label class="pref-row"><input type="checkbox" data-speed-pref="${esc(d.key)}"${prefs[d.key] ? ' checked' : ''}><span><b>${esc(d.label)}</b><br><small class="dim">${esc(d.hint)}</small></span></label>`).join('')}</div>
      <div class="btn-row wrap"><button class="btn small" id="speed-reset-prefs">↺ Speed prefs reset</button><span class="dim small" id="speed-pref-note">${Object.keys(prefs).filter((k) => prefs[k]).length ? `Active: ${Object.keys(prefs).filter((k) => prefs[k]).join(', ')}` : 'No pref is active'}</span></div>`, 'Prefs are for performance only — no effect on data/reporting.')
    + speedCard();
  }

  // ---- ⚡ Speed / "site slow kyun hai" — exact reason (server query timings) ----------------------
  function speedCard() {
    return section('⚡ Speed · why the site is slow (exact reason)', `
      <p>This shows the real time of the <b>server's Google Sheets queries</b>: which query ran how many times, how often it came from cache and how many ms Google took. The slowest query at the top is what slows your site.</p>
      <div class="btn-row"><button class="btn primary" id="speed-load">⚡ Check now</button>
      <button class="btn" id="speed-fresh">↻ Refresh queries (cache bypass)</button>
      <span class="dim small" id="speed-note">After login these numbers fill in as soon as Home opens.</span></div>
      <div id="speed-out"><p class="dim small">Check → slowest Google queries, cache hit rate and warm queries.</p></div>`);
  }
  async function loadSpeedCard(body) {
    const out = U.$('#speed-out', body); if (!out) return;
    const note = U.$('#speed-note', body);
    out.innerHTML = U.spinner('Fetching query timings from the server…');
    try {
      const res = await A.api('/api/perf');
      const perf = res.perf || {};
      const slow = (perf.slowest || []).slice(0, 12);
      const hitPct = (() => {
        const q = perf.queries || [];
        const calls = q.reduce((a, x) => a + x.calls, 0), hits = q.reduce((a, x) => a + x.cacheHits, 0);
        return calls ? Math.round((hits / calls) * 100) : 0;
      })();
      out.innerHTML = `<div class="diag-scope"><span>🗄️ Cache: <b>${U.fmt(perf.cacheEntries || 0)}</b>/${U.fmt(perf.cacheEntriesMax || 0)} entries · TTL ${esc(String(perf.cacheSeconds || 0))}s</span><span>⚡ Cache hit rate: <b>${hitPct}%</b></span><span>🔥 Warm queries: <b>${U.fmt(perf.warmedQueries || 0)}</b></span></div>
        ${slow.length ? `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Google query (sheet · query)</th><th class="num">Calls</th><th class="num">Cache hits</th><th class="num">Google (upstream)</th><th class="num">Avg ms</th><th class="num">Max ms</th></tr></thead><tbody>${slow.map((q) => `<tr><td><code class="wrap">${esc(q.key)}</code></td><td class="num">${U.fmt(q.calls)}</td><td class="num">${U.fmt(q.cacheHits)}</td><td class="num">${U.fmt(q.upstream)}</td><td class="num"><b>${U.fmt(q.avgMs)}</b></td><td class="num">${U.fmt(q.maxMs)}</td></tr>`).join('')}</tbody></table></div>
        <p class="dim small">The top row is the slowest query — <b>avg ms</b> the larger the value, the bigger the bottleneck. It is usually a query with a new column, formula or whole-tab scan on a big tab (EIR / StockDataa).</p>`
        : '<p class="dim small">No Google query has been recorded yet — open Home/Trend, then check again.</p>'}
        ${(perf.hotQueries || []).length ? `<details><summary class="dim small">🔥 Most frequently hit queries (${perf.hotQueries.length})</summary><div class="table-wrap"><table class="tbl compact"><tbody>${perf.hotQueries.map((h) => `<tr><td>${U.fmt(h.hits)}×</td><td><code class="wrap">${esc(h.url)}</code></td></tr>`).join('')}</tbody></table></div></details>` : ''}`;
      if (note) note.textContent = `Last check ${U.timeLabel(Date.now())} · version ${perf.version || ''}`;
    } catch (err) {
      out.innerHTML = U.errorBox(err);
    }
  }
  function bindSpeedCard(body) {
    const btn = U.$('#speed-load', body); if (btn) btn.addEventListener('click', () => U.withButtonBusy(btn, () => loadSpeedCard(body), 'Checking…'));
    const fresh = U.$('#speed-fresh', body);
    if (fresh) fresh.addEventListener('click', () => U.withButtonBusy(fresh, () => loadSpeedCard(body), 'Fresh…'));
  }

  // ---- page ------------------------------------------------------------------------------------
  async function render(root, params) {
    const admin = A.isAdmin();
    if (params.tab && TABS.some((t) => t[0] === params.tab)) tab = params.tab;
    // ⚙️ v234 — admin jo Settings sections Access matrix me de, wo non-admin ko bhi dikhte hain
    const GRANTABLE = ['brand', 'sound', 'sources', 'data', 'direct', 'rules', 'features', 'contacts'];
    const canTab = (k) => admin || ['account', 'diagnostics'].includes(k) || (GRANTABLE.includes(k) && A.can(`settings:${k}`));
    const visibleTabs = TABS.filter(([k]) => canTab(k));
    if (!canTab(tab)) tab = 'account';
    const settingsAccess = admin || visibleTabs.some(([k]) => GRANTABLE.includes(k));
    root.innerHTML = `<div class="page-head"><div><h1>⚙️ Settings</h1><p class="sub">${admin ? 'Modify everything from here — branding, images, colours, sheet mapping, thresholds, contacts, users & access' : 'Profile, site diagnostics, password and your access'}</p></div></div>
      <div class="card controls"><div class="set-search"><input class="input" id="set-search" type="search" placeholder="🔍 Search settings… (e.g. colour, VRN, stock, logo, email)" autocomplete="off"><div id="set-search-res" class="set-search-res" hidden></div></div><div class="set-groups" id="set-tabs">${TAB_GROUPS.map(([label, keys]) => { const list = visibleTabs.filter(([k]) => keys.includes(k)); return list.length ? `<div class="set-group"><small>${label}</small><div class="seg">${list.map(([k, l]) => `<button class="seg-btn ${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div></div>` : ''; }).join('')}</div></div>
      <div id="set-body">${U.spinner('Loading settings…')}</div>`;
    const body = U.$('#set-body', root);
    try { if (settingsAccess) await loadSettings(); } catch (err) { body.innerHTML = U.errorBox(err); return; }
    const draw = async () => {
      U.$$('#set-tabs .seg-btn', root).forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      history.replaceState(null, '', `#/settings?tab=${tab}`);
      if (tab === 'account') { body.innerHTML = accountTab(); bindSpeedRobot(body); }
      else if (tab === 'diagnostics') { body.innerHTML = diagnosticsTab(); fillClientHealth(body); }
      else if (tab === 'sound') { body.innerHTML = mascotSection() + soundTab(); bindSoundTab(body, draw); bindMascot(body); }
      else if (tab === 'brand') body.innerHTML = brandTab();
      else if (tab === 'sources') body.innerHTML = sourcesTab();
      else if (tab === 'access') { body.innerHTML = U.spinner('Access matrix…'); await accessTab(body); }
      else if (tab === 'data') body.innerHTML = dataTab();
      else if (tab === 'direct') { body.innerHTML = directTab(); void fillGvFake(body); void fillDirectPreview(body); }
      else if (tab === 'rules') body.innerHTML = rulesTab();
      else if (tab === 'features') body.innerHTML = featuresTab();
      else if (tab === 'audit') { body.innerHTML = U.spinner('Audit log…'); await auditTab(body); }
      else if (tab === 'links') { body.innerHTML = U.spinner('Personal links…'); await linksTab(body, draw); }
      else if (tab === 'contacts') body.innerHTML = contactsTab();
      else if (tab === 'backup') body.innerHTML = backupTab();
      else if (tab === 'telegram') { body.innerHTML = ''; if (FF.telegram && FF.telegram.mount) await FF.telegram.mount(body); else body.innerHTML = '<div class="dim">The Telegram module is loading — refresh the page.</div>'; }
      else if (tab === 'users') { body.innerHTML = U.spinner('Users…'); await usersTab(body); }
      bindTab();
    };
    function bindTab() {
      // 🔔 notification switches notifications.js ke delegated handler se chalte hain;
      // admin ki push diagnostics yahin async load hoti hai.
      if (FF.notifications) void bindNotifications(body);
      // 🟢 Consolidated live health panel — read-only checks; no sheet writes.
      const healthRefresh = U.$('#sys-health-refresh', body);
      if (healthRefresh) { healthRefresh.addEventListener('click', () => void loadSystemHealth(body)); void loadSystemHealth(body); }
      // ⚡ Speed card (admin) — exact slow-query reason.
      if (U.$('#speed-load', body)) { bindSpeedCard(body); void loadSpeedCard(body); }
      // 🩺 Site diagnostics — delegated fix actions survive result re-renders.
      const diagScan = U.$('#diag-scan', body);
      const diagFixAll = U.$('#diag-fix-all', body);
      if (diagScan) diagScan.addEventListener('click', () => U.withButtonBusy(diagScan, () => runSiteDiagnostics(body), 'Scanning…'));
      const diagAll = U.$('#diag-scan-all', body);
      if (diagAll) diagAll.addEventListener('click', async () => {
        const status = U.$('#diag-status', body);
        diagAll.disabled = true;
        try {
          diagnosticState.running = true;
          const out = await scanEveryPage((i, n, def) => { if (status) status.textContent = `🌐 ${i}/${n} scanning · ${def.label || def.id}…`; });
          // Har page ke findings merge karo (page label ke saath) + route errors bhi finding bana do.
          const merged = out.found;
          out.failed.forEach((f) => merged.push({ id: `route-error-${f.page}`, severity: 'high', category: 'Links / actions', safe: false, page: f.label, selector: `#/${f.page}`, context: `${f.label} render fail`, explanation: f.error, suggestion: 'Check that page data/module — an exception occurs during render.', fixed: false }));
          diagnosticState.findings = merged;
          diagnosticState.scannedAt = Date.now();
          diagnosticState.running = false;
          diagnosticState.lastAllScanAt = Date.now();
          pushDiagHistory({ at: diagnosticState.scannedAt, scope: `every page (${out.pages})`, total: merged.length, high: merged.filter((f) => f.severity === 'high').length, medium: merged.filter((f) => f.severity === 'medium').length, low: merged.filter((f) => f.severity === 'low').length, repairs: repairRules().length + attrRepairRules().length });
          body.innerHTML = diagnosticsTab();
          bindTab();
          renderDiagnosticResults(body);
          renderPageStats(body);
          const after = U.$('#diag-status', body);
          if (after) after.textContent = `${merged.length} findings · ${out.pages} pages scanned · ${U.timeLabel(diagnosticState.scannedAt)}`;
          U.toast(`🌐 ${out.pages} pages scan ho gaye — ${merged.length} findings${out.failed.length ? ` · ${out.failed.length} page render fail` : ''}`, merged.length ? 'warn' : 'ok');
        } catch (err) {
          diagnosticState.running = false; diagAll.disabled = false;
          U.toast(err.message || 'Site scan fail hua', 'err');
        }
      });
      if (diagFixAll) diagFixAll.addEventListener('click', () => {
        const safe = (diagnosticState.findings || []).filter((f) => f.safe && !f.fixed);
        safe.forEach(applyDiagnosticFix);
        renderDiagnosticResults(body);
        if (safe.length) { U.toast(`${safe.length} safe UI fixes applied — rescanning ✓`, 'ok'); void runSiteDiagnostics(body); }
      });
      // 🩺 v3.37 — parity probe, filters/search/group, exports, page stats aur Speed doctor prefs.
      const diagParity = U.$('#diag-parity', body);
      if (diagParity) diagParity.addEventListener('click', () => U.withButtonBusy(diagParity, async () => {
        const results = await runCardParityProbe(body);
        const bad = (results || []).filter((r) => !r.ok);
        renderDiagnosticResults(body);
        U.toast(bad.length ? `🔬 ${bad.length} card number(s) not found in the drawer — see the findings` : `🔬 ${(results || []).length} cards verify — sab exact match ✅`, bad.length ? 'warn' : 'ok');
      }, 'Testing…'));
      const onFilter = () => renderDiagnosticResults(body);
      const fSev = U.$('#diag-filter-sev', body); if (fSev) fSev.addEventListener('change', () => { diagView.sev = fSev.value || 'all'; onFilter(); });
      const fCat = U.$('#diag-filter-cat', body); if (fCat) fCat.addEventListener('change', () => { diagView.cat = fCat.value || 'all'; onFilter(); });
      const fGrp = U.$('#diag-group', body); if (fGrp) fGrp.addEventListener('change', () => { diagView.group = fGrp.value || 'none'; onFilter(); });
      const fSearch = U.$('#diag-search', body);
      if (fSearch) fSearch.addEventListener('input', U.debounce(() => { diagView.q = fSearch.value || ''; onFilter(); }, 220));
      const exp = (kind, btn, label) => { if (!btn) return; btn.addEventListener('click', () => { const n = diagExport(kind); U.toast(`${label}: ${n} findings export hue ✓`, 'ok'); }); };
      exp('csv', U.$('#diag-export-csv', body), 'CSV');
      exp('json', U.$('#diag-export-json', body), 'JSON');
      exp('copy', U.$('#diag-copy', body), 'Clipboard');
      const prefNote = U.$('#speed-pref-note', body);
      U.$$('[data-speed-pref]', body).forEach((cb) => cb.addEventListener('change', () => {
        const next = setSpeedPref(cb.dataset.speedPref, cb.checked);
        if (prefNote) { const active = Object.keys(next).filter((k) => next[k]); prefNote.textContent = active.length ? `Active: ${active.join(', ')}` : 'No pref is active'; }
        U.toast(cb.checked ? '⚡ Pref ON — it will stay applied after reload' : 'Pref OFF', 'ok');
      }));
      const speedReset = U.$('#speed-reset-prefs', body);
      if (speedReset) speedReset.addEventListener('click', () => {
        try { localStorage.removeItem(LS_SPEED_PREFS); } catch { /* ignore */ }
        applySpeedPrefs({});
        body.innerHTML = diagnosticsTab(); bindTab(); renderDiagnosticResults(body); renderPageStats(body);
        U.toast('↺ Speed prefs reset ho gaye', 'warn');
      });
      applyAttrRepairs(body);
      startAttrRepairWatcher();
      renderPageStats(body);
      // account
      // 🛡️ My access cards — locked cards par toast + live data summary (sirf in-memory, no network).
      U.$$('[data-acc-locked]', body).forEach((b) => b.addEventListener('click', () => U.toast(`⛔ "${b.dataset.accLocked}"requires access — ask the admin to enable it in Settings → Users.`, 'err')));
      try {
        const aStats = accStats();
        U.$$('[data-acc-sum]', body).forEach((el) => { const t = accSummaryFor(el.dataset.accSum, aStats); if (t) el.textContent = t; else el.remove(); });
      } catch { /* summary optional */ }
      const presenceShare = U.$('#presence-share-toggle', body);
      if (presenceShare) presenceShare.addEventListener('change', () => { localStorage.setItem('ff_presence_pointer', presenceShare.checked ? '1' : '0'); if (FF.app.liveShareChip) FF.app.liveShareChip(); if (!presenceShare.checked && FF.auth.user.role !== 'admin') FF.auth.api('/api/presence', 'POST', { page: 'settings', pointer: null, overlay: '' }).catch(() => {}); });
      if (presenceShare && FF.presenceIdle) {
        const lab = presenceShare.closest('label') || presenceShare.parentElement;
        const box = U.h('<div class="dim small" id="presence-idle-box" style="margin-top:8px"></div>');
        lab.insertAdjacentElement('afterend', box);
        const paint = async () => {
          const st = await FF.presenceIdle.permission();
          if (FF.auth.user.role === 'admin') { box.innerHTML = '🔒 PC lock / idle: <b>not for the admin account</b> — this option shows only in the Settings of other users (the admin screen is not tracked).'; return; }
          if (st === 'unsupported') { box.innerHTML = '🔒 PC lock / idle: is browser me <b>not supported</b> — Chrome or Edge (desktop / Android) is required.'; return; }
          box.innerHTML = st === 'granted' ? '🔒 PC lock / idle: <b>ON</b> (the browser permission is granted)' : st === 'denied' ? '🔒 PC lock / idle: browser me <b>Block</b> — allow it from Chrome site settings → "Device use".' : '<button class="btn small" id="presence-idle-btn">🔒 Also show PC lock / idle</button> <span>This only reveals whether the PC is in use or locked / idle — not which site / app. The browser will ask for permission once.</span>';
          const b = U.$('#presence-idle-btn', box);
          if (b) b.addEventListener('click', async () => { const r = await FF.presenceIdle.enable(); U.toast(r === 'granted' ? 'PC lock / idle ON ✓' : 'Permission was not granted', r === 'granted' ? 'ok' : 'warn'); paint(); });
        };
        paint();
      }
      const rangeDays = U.$('#ti-range-days', body);
      if (rangeDays) rangeDays.addEventListener('change', () => localStorage.setItem('ti_range_days', rangeDays.value));
      const chartLimit = U.$('#ti-chart-limit', body);
      if (chartLimit) chartLimit.addEventListener('change', () => localStorage.setItem('ti_chart_limit', chartLimit.value));
      // 🎙 Assistant voice & language section (My account)
      if (U.$('#voice-lang', body)) bindVoiceTab(body);
      const pfSave = U.$('#pf-save', body);
      if (pfSave) pfSave.addEventListener('click', () => U.withButtonBusy(pfSave, async () => { try { await A.api('/api/auth/profile', 'POST', { name: U.$('#pf-name', body).value, mobile: U.$('#pf-mobile', body).value, email: U.$('#pf-email', body).value }); U.toast('Profile saved ✓', 'ok'); const me = await A.api('/api/auth/me'); if (me.user) { Object.assign(A.user, me.user); FF.app.renderSidebar(); } } catch (err) { U.toast(err.message, 'err'); } }, 'Saving profile…'));
      const locationShare = U.$('#location-share', body);
      if (locationShare) locationShare.addEventListener('click', () => {
        if (!navigator.geolocation) return U.toast('Location is not supported in this browser.', 'err');
        locationShare.disabled = true; locationShare.textContent = 'Getting location…';
        navigator.geolocation.getCurrentPosition(async (pos) => {
          try { await A.api('/api/auth/location', 'POST', { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy }); await A.refreshUser(); FF.app.renderSidebar(); U.toast('Location shared with the admin ✓', 'ok'); draw(); }
          catch (err) { U.toast(err.message, 'err'); locationShare.disabled = false; locationShare.textContent = '📍 Share my location'; }
        }, (err) => { U.toast(err.code === 1 ? 'Allow the location permission — only then will it be shared.' : 'Could not get the location.', 'err'); locationShare.disabled = false; locationShare.textContent = '📍 Share my location'; }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 });
      });
      const pwSave = U.$('#pw-save', body);
      if (pwSave) pwSave.addEventListener('click', async () => {
        const cur = U.$('#pw-cur', body).value, n1 = U.$('#pw-new', body).value, n2 = U.$('#pw-new2', body).value;
        if (n1 !== n2) return U.toast('The new passwords do not match', 'err');
        await U.withButtonBusy(pwSave, async () => {
          try { const out = await A.api('/api/auth/password', 'POST', { current: cur, next: n1 }); Object.assign(A.user, out.user); U.toast('Password updated ✓', 'ok'); await draw(); }
          catch (err) { U.toast(err.message, 'err'); }
        }, 'Updating…');
      });
      // 🎨 KPI card colours
      const kcTbl = U.$('#kc-tbl', body);
      if (kcTbl) {
        const prev = (tr) => { const p = U.$('.kc-prev', tr); if (p) p.style.background = `linear-gradient(135deg,${U.$('[data-kc-a]', tr).value},${U.$('[data-kc-b]', tr).value})`; };
        U.$$('tr[data-kc]', kcTbl).forEach((tr) => {
          U.$$('input[type=color]', tr).forEach((i) => i.addEventListener('input', () => prev(tr)));
          U.$('[data-kc-def]', tr).addEventListener('click', () => { U.$('[data-kc-a]', tr).value = tr.dataset.da; U.$('[data-kc-b]', tr).value = tr.dataset.db; prev(tr); });
        });
        const send = async (btn, reset) => {
          const out = {};
          U.$$('tr[data-kc]', kcTbl).forEach((tr) => {
            const a = U.$('[data-kc-a]', tr).value, b = U.$('[data-kc-b]', tr).value;
            out[tr.dataset.kc] = !reset && (a !== tr.dataset.da || b !== tr.dataset.db) ? { a, b } : '';
          });
          await U.withButtonBusy(btn, () => save({ kpiColors: out }, U.$('#kc-msg', body)), 'Saving…');
          if (reset) draw();
        };
        U.$('#kc-save', body).addEventListener('click', (e) => send(e.currentTarget, false));
        U.$('#kc-reset', body).addEventListener('click', (e) => send(e.currentTarget, true));
      }
      // generic save buttons
      U.$$('[data-save]', body).forEach((btn) => btn.addEventListener('click', () => {
        const card = btn.closest('.card');
        const patch = collect(card, {});
        const msg = U.$(`#save-msg-${btn.dataset.save}`, body);
        const reload = ['data', 'eir', 'stock', 'stockMovement', 'ffPayout', 'gvCommissionRates', 'gvClassCch'].includes(btn.dataset.save);
        U.withButtonBusy(btn, async () => {
          await save(patch, msg, { reload });
          if (btn.dataset.save === 'gvAgentCommission' && FF.masterSearch && FF.masterSearch.reloadCommission) FF.masterSearch.reloadCommission().catch(() => {});
        }, 'Saving…');
      }));
      // 📞 mobile sources — check (server sheet padh kar batata hai kaunsa column mila, kitne number)
      U.$$('[data-ms-check]', body).forEach((btn) => btn.addEventListener('click', () => U.withButtonBusy(btn, async () => {
        const out = U.$('#ms-check-out', body);
        try {
          const d = await A.api('/api/agent-mobiles?fresh=1');
          const det = (d.sources && d.sources.detail) || {};
          const line = (ch, lab) => { const x = det[ch]; if (!x) return `<div>${lab}: <span class="dim">not set</span></div>`; if (x.error) return `<div>${lab} · ${esc(x.tab)}: <b style="color:#dc2626">⚠️ ${esc(x.error)}</b></div>`; return `<div>${lab} · ${esc(x.tab)}: <b>${U.fmt(x.used)}</b> numbers (${U.fmt(x.rows)} rows) · columns → ID: <b>${esc((x.cols.ids || []).join(', '))}</b> · Naam: <b>${esc(x.cols.name || '—')}</b> · Mobile: <b>${esc(x.cols.mobile)}</b></div>`; };
          out.innerHTML = `${line('ff', '🟦 FF')}${line('gv', '🟩 GV')}<div class="dim">Kul ${U.fmt(d.count)} agent IDs ke number · Address tab ${U.fmt(d.sources && d.sources.address)} · requests ${U.fmt(d.sources && d.sources.requests)}</div>`;
        } catch (err) { out.innerHTML = `<b style="color:#dc2626">⚠️ ${esc(err.message)}</b>`; }
      }, 'Checking…')));
      // 🔗 pair picker — FF / GV dropdown (Master Search index se)
      const cmState = { pairs: ((settings.crossMerge || FF.config.crossMerge || {}).pairs || []).map((x) => ({ ...x })), pick: { ff: null, gv: null } };
      const cmList = U.$('#cm-pair-list', body);
      const paintPairs = () => {
        if (!cmList) return;
        cmList.innerHTML = cmState.pairs.length ? cmState.pairs.map((x, i) => `<div class="cm-pair"><span class="cm-side ff">🟦 ${esc(x.ffLabel || x.ff)}</span><span class="cm-eq">⇄</span><span class="cm-side gv">🟩 ${esc(x.gvLabel || x.gv)}</span><button class="btn small" type="button" data-cm-del="${i}" title="Hatao">✕</button></div>`).join('') : '<div class="dim small">No confirmed pair yet — choose FF and GV above.</div>';
      };
      paintPairs();
      if (cmList) cmList.addEventListener('click', (e) => { const b = e.target.closest('[data-cm-del]'); if (!b) return; cmState.pairs.splice(Number(b.dataset.cmDel), 1); paintPairs(); });
      const peopleOf = async (ch) => {
        if (!FF.masterSearch && FF.lazy && FF.lazy.need) await FF.lazy.need('masterSearch');
        if (FF.masterSearch && !FF.masterSearch.ready) await FF.masterSearch.buildLight().catch(() => {});
        return ((FF.masterSearch && FF.masterSearch.allPeople && FF.masterSearch.allPeople()) || []).filter((p) => String(p.kind || '').startsWith(ch + '-'));
      };
      const cmCache = { ff: null, gv: null };
      ['ff', 'gv'].forEach((ch) => {
        const inp = U.$(`#cm-${ch}`, body);
        if (!inp || !U.suggest) return;
        inp.addEventListener('focus', () => { if (!cmCache[ch]) peopleOf(ch).then((l) => { cmCache[ch] = l; }).catch(() => {}); });
        U.suggest(inp, {
          min: 1, max: 12,
          items: () => {
            const q = String(inp.value || '').toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim();
            const list = cmCache[ch] || [];
            if (!list.length) { peopleOf(ch).then((l) => { cmCache[ch] = l; }).catch(() => {}); return [{ kind: 'cls', kindLabel: 'Load', label: 'Loading the list…', none: true, value: '' }]; }
            const hits = list.filter((p) => String(p.name || '').toUpperCase().includes(q) || String(p.sub || '').toUpperCase().includes(q)).slice(0, 12);
            return hits.length ? hits.map((p) => ({ kind: ch, kindLabel: /tl$/.test(p.kind) ? `${ch.toUpperCase()} TL` : `${ch.toUpperCase()} Agent`, label: p.name, sub: p.sub ? `ID ${p.sub}` : '', value: p.name, person: p }))
              : [{ kind: 'cls', kindLabel: '—', label: 'Nothing found', none: true, value: '' }];
          },
          onPick: (it) => { if (it.none || !it.person) return; cmState.pick[ch] = it.person; inp.value = `${it.person.name}${it.person.sub ? ' · ' + it.person.sub : ''} (${/tl$/.test(it.person.kind) ? 'TL' : 'Agent'})`; }
        });
      });
      const cmAdd = U.$('#cm-add', body);
      if (cmAdd) cmAdd.addEventListener('click', () => {
        const f = cmState.pick.ff, g = cmState.pick.gv;
        if (!f || !g) { U.toast('First choose both FF and GV from the dropdown', 'warn'); return; }
        const role = (p) => (/tl$/.test(p.kind) ? 'TL' : 'Agent');
        const pair = { ff: f.sub || f.name, gv: g.sub || g.name, ffLabel: `${f.name}${f.sub ? ' · ' + f.sub : ''} (${role(f)})`, gvLabel: `${g.name}${g.sub ? ' · ' + g.sub : ''} (${role(g)})` };
        if (!cmState.pairs.some((x) => x.ff === pair.ff && x.gv === pair.gv)) cmState.pairs.push(pair);
        cmState.pick = { ff: null, gv: null };
        U.$('#cm-ff', body).value = ''; U.$('#cm-gv', body).value = '';
        paintPairs();
        U.toast('Joda add hua — 💾 Save merge dabao', 'ok');
      });
      const cmBtn = U.$('#cm-save', body);
      if (cmBtn) cmBtn.addEventListener('click', () => {
        const lines = (id) => String((U.$(id, body) || {}).value || '').split(/\n/).map((x) => x.trim()).filter(Boolean);
        const pairs = cmState.pairs.filter((x) => x.ff && x.gv);
        const crossMerge = { enabled: !!U.$('#cm-enabled', body).checked, autoName: false, pairs, block: lines('#cm-block') };
        U.withButtonBusy(cmBtn, async () => { await save({ crossMerge }, U.$('#save-msg-crossMerge', body)); FF.config.crossMerge = { ...FF.config.crossMerge, ...crossMerge }; }, 'Saving…');
      });
      const cmScan = U.$('#cm-scan', body);
      if (cmScan) cmScan.addEventListener('click', async () => {
        const outEl = U.$('#cm-scan-out', body);
        outEl.innerHTML = 'Index loading…';
        try {
          if (!FF.masterSearch && FF.lazy && FF.lazy.need) await FF.lazy.need('masterSearch');
          await FF.masterSearch.buildLight();
          const all = FF.masterSearch.allPeople ? FF.masterSearch.allPeople() : [];
          const norm = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
          const isTl = (k) => /tl$/.test(String(k || ''));
          const gvBy = new Map();
          all.filter((p) => /^gv/.test(p.kind)).forEach((p) => { const k = `${norm(p.name)}|${isTl(p.kind)}`; if (!gvBy.has(k)) gvBy.set(k, p); });
          const hits = all.filter((p) => /^ff/.test(p.kind)).map((p) => [p, gvBy.get(`${norm(p.name)}|${isTl(p.kind)}`)]).filter(([, g]) => g);
          outEl.innerHTML = hits.length ? `<b>${hits.length}</b> same-name FF + GV found:<div class="table-wrap" style="max-height:260px;overflow:auto"><table class="tbl compact"><thead><tr><th>Naam</th><th>Role</th><th>FF ID</th><th>GV ID</th></tr></thead><tbody>${hits.slice(0, 300).map(([f, g]) => `<tr><td>${esc(f.name)}</td><td>${isTl(f.kind) ? 'TL' : 'Agent'}</td><td class="mono">${esc(f.sub || '')}</td><td class="mono">${esc(g.sub || '')}</td></tr>`).join('')}</tbody></table></div>` : 'No same-name FF + GV found — add confirmed pairs above.';
        } catch (err) { outEl.textContent = String((err && err.message) || err); }
      });
      const tvcBtn = U.$('#tvc-groups-save', body);
      if (tvcBtn) tvcBtn.addEventListener('click', () => {
        const rows = String(U.$('#tvc-groups-text', body).value || '').split(/\n/).map((ln) => {
          const [a, b] = ln.split(':');
          return { tvc: String(a || '').replace(/\D/g, ''), cch: String(b || '').split(/[,\s]+/).map((v) => v.trim().toUpperCase()).filter(Boolean).map((v) => (/^\d+$/.test(v) ? 'VC' + v : v)) };
        }).filter((g) => g.tvc && g.cch.length);
        U.withButtonBusy(tvcBtn, () => save({ tvcGroups: rows }, U.$('#save-msg-tvcGroups', body), { reload: true }), 'Saving…');
      });
      const arBtn = U.$('#ar-sync', body);
      if (arBtn) arBtn.addEventListener('click', () => U.withButtonBusy(arBtn, async () => {
        const o = U.$('#ar-sync-out', body);
        try {
          const r = await FF.auth.api('/api/agent-aliases?fresh=1');
          if (FF.aliases && FF.aliases._build) FF.aliases._build(r.rows || []);
          const ex = (r.rows || []).filter((x) => x.m).slice(0, 3).map((x) => `${esc(x.m)} → ${esc(x.n || x.a)} (${esc(x.a || x.b)})`).join(' · ');
          o.innerHTML = `✅ ${U.fmt(r.total)} rows read · <b>${U.fmt(r.assistants)}</b> with Assistant ID${ex ? `<br><span class="dim">Sample: ${ex}</span>` : ''}${r.assistants ? '' : '<br>⚠️ No Assistant IDs found — check the Assistant ID column letter.'}`;
        } catch (err) { o.innerHTML = `❌ ${esc(String((err && err.message) || err))}`; }
      }, 'Syncing…'));
      body.querySelectorAll('[data-ldg-tab]').forEach((t) => t.addEventListener('input', () => { const g = body.querySelector(`[data-ldg-gid="${t.dataset.ldgTab}"]`); if (g && t.value.trim()) g.value = ''; }));   // tab badla → old gid hata do
      const ldgBtn = U.$('#ldg-test', body);
      if (ldgBtn) ldgBtn.addEventListener('click', () => U.withButtonBusy(ldgBtn, async () => {
        const o = U.$('#ldg-test-out', body);
        try {
          const r = await FF.auth.api('/api/dispatch-test', 'POST', {});
          o.innerHTML = (r.sources || []).map((s) => `<div>${s.ok ? '✅' : '❌'} <b>${esc(s.label)}</b> — ${s.ok ? `ok · sample: ${esc((s.sample[0] || {}).agent || '')} · ${esc((s.sample[0] || {}).first || '')} → ${esc((s.sample[0] || {}).last || '')}` : esc(s.error)}</div>`).join('') || 'No source is enabled.';
        } catch (err) { o.innerHTML = `❌ ${esc(String((err && err.message) || err))}`; }
      }, 'Testing…'));
      // 📧 Features → email: status chips, pehle save phir test mail, aur 🩺 diagnose
      const emStatus = U.$('#em-status', body);
      const PROV_LABEL = { smtp: '📮 SMTP', appsscript: '🟢 Apps Script (Gmail)', resend: '⚡ Resend', brevo: '📨 Brevo' };
      const drawStatus = async () => {
        if (!emStatus) return;
        try {
          const st = await A.api('/api/notifications/email/status');
          const chips = Object.keys(PROV_LABEL).map((k) => `<span class="badge ${st.providers[k] ? 'green' : 'gray'}">${PROV_LABEL[k]} ${st.providers[k] ? '✓ ready' : '— not set'}</span>`).join(' ');
          const first = (st.order || [])[0];
          emStatus.innerHTML = `${chips}<div class="dim small" style="margin-top:6px">${first ? `Abhi mail is transport se jayegi: <b>${PROV_LABEL[first]}</b>${st.order.length > 1 ? ` (fallback: ${st.order.slice(1).map((k) => PROV_LABEL[k]).join(' → ')})` : ''}` : '⚠️ No email transport is configured — choose one below. On Render free, Apps Script is the easiest.'}</div>`;
        } catch { emStatus.innerHTML = ''; }
      };
      drawStatus();
      const emTest = U.$('#em-test', body);
      if (emTest) emTest.addEventListener('click', async () => {
        const cardEl = emTest.closest('.card');
        await U.withButtonBusy(emTest, async () => {
          // Save ko CONFIRM hone do; pehle test request race karke purani config use kar leti thi.
          const saved = await save(collect(cardEl, {}), U.$('#save-msg-feat-email', body));
          if (!saved) return;
          try {
            const out = await A.api('/api/notifications/email/test', 'POST', {});
            U.toast(`📧 Test email sent (${PROV_LABEL[out.provider] || out.provider || 'email'}). Check the inbox/spam.`, 'ok');
          } catch (err) {
            U.toast(err.message, 'err');
            const box = U.$('#em-diag-out', body); if (box) { box.hidden = false; box.innerHTML = `<div class="mail-diag-err">❌ ${esc(err.message)}</div><div class="dim small">🩺 Press Diagnose — it will show whether the SMTP port is blocked or the credentials are wrong.</div>`; }
          }
          drawStatus();
        }, 'Saving + testing email…');
      });
      const emDiag = U.$('#em-diag', body);
      if (emDiag) emDiag.addEventListener('click', async () => {
        const cardEl = emDiag.closest('.card');
        await U.withButtonBusy(emDiag, async () => {
          const saved = await save(collect(cardEl, {}), U.$('#save-msg-feat-email', body));
          if (!saved) return;
          const box = U.$('#em-diag-out', body);
          try {
            const d = await A.api('/api/notifications/email/diagnose', 'POST', {});
            box.hidden = false;
            box.innerHTML = `<div class="mail-diag-list">${d.checks.map((c) => `<div class="${c.ok ? 'ok' : 'bad'}"><span>${c.ok ? '✅' : '❌'}</span><b>${esc(c.name)}</b><small>${esc(c.detail || '')}</small></div>`).join('')}</div>${d.advice.length ? `<div class="mail-diag-advice">${d.advice.map((t) => `<p>💡 ${esc(t)}</p>`).join('')}</div>` : ''}`;
          } catch (err) { box.hidden = false; box.innerHTML = `<div class="mail-diag-err">❌ ${esc(err.message)}</div>`; }
          drawStatus();
        }, 'Diagnosing…');
      });
      // 📢 Announcement broadcast (featuresTab)
      const anSend = U.$('#an-send', body);
      if (anSend) anSend.addEventListener('click', async () => {
        const text = (U.$('#an-text', body).value || '').trim();
        if (!text) return U.toast('Write the message first', 'err');
        anSend.disabled = true;
        try {
          await A.api('/api/announcements', 'POST', { text });
          U.$('#an-text', body).value = '';
          U.$('#an-msg', body).textContent = 'Broadcast sent ✓';
          U.toast('📢 Announcement sent to everyone', 'ok');
        } catch (err) { U.toast(err.message, 'err'); }
        finally { anSend.disabled = false; }
      });
      // 🗓 Custom alert scheduler (featuresTab)
      const scWhen = U.$('#sc-when', body);
      if (scWhen) {
        const fillWhen = () => {
          const kind = U.$('#sc-kind', body).value;
          const hours = (pfx) => `<optgroup label="Hour (IST)">${Array.from({ length: 24 }, (_, h) => `<option value="${pfx}${h}">${String(h).padStart(2, '0')}:00</option>`).join('')}</optgroup>`;
          if (kind === 'daily') scWhen.innerHTML = Array.from({ length: 24 }, (_, h) => `<option value="${h}">${String(h).padStart(2, '0')}:00 IST</option>`).join('');
          else if (kind === 'weekly') scWhen.innerHTML = ['Ravivar', 'Somwar', 'Mangalwar', 'Budhwar', 'Guruwar', 'Shukrawar', 'Shanivar'].map((d, i) => `<option value="w${i}">${d}</option>`).join('') + hours('wh');
          else scWhen.innerHTML = Array.from({ length: 28 }, (_, i) => `<option value="d${i + 1}">Tareekh ${i + 1}</option>`).join('') + hours('dh');
        };
        fillWhen();
        U.$('#sc-kind', body).addEventListener('change', fillWhen);
        const schedsNow = () => (settings && Array.isArray(settings.schedules)) ? settings.schedules : [];
        const saveScheds = async (list, btn) => {
          if (btn) btn.disabled = true;
          try {
            const out = await A.api('/api/settings', 'PUT', { schedules: list });
            if (out.settings) settings = out.settings;
            const box = U.$('#sched-list', body);
            if (box) box.innerHTML = schedListHtml((settings && settings.schedules) || []);
            return true;
          } catch (err) { U.toast(err.message, 'err'); return false; }
          finally { if (btn) btn.disabled = false; }
        };
        const parseWhen = (kind, val) => {
          if (kind === 'weekly') return { weekday: Number((String(val).match(/^w(\d+)/) || [])[1] || 0), hour: Number((String(val).match(/wh(\d+)/) || [])[1] || 9) };
          if (kind === 'monthly') return { day: Number((String(val).match(/^d(\d+)/) || [])[1] || 1), hour: Number((String(val).match(/dh(\d+)/) || [])[1] || 9) };
          return { hour: Number(val) || 9 };
        };
        const scAdd = U.$('#sc-add', body);
        if (scAdd) scAdd.addEventListener('click', async () => {
          const title = (U.$('#sc-title', body).value || '').trim();
          const text = (U.$('#sc-text', body).value || '').trim();
          const kind = U.$('#sc-kind', body).value;
          if (!title || !text) return U.toast('Both a title and a message are required', 'err');
          const sched = { id: `sc_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, title, text, kind, ...parseWhen(kind, scWhen.value), target: U.$('#sc-target', body).value, enabled: true };
          if (await saveScheds([...schedsNow(), sched], scAdd)) {
            U.$('#sc-title', body).value = ''; U.$('#sc-text', body).value = '';
            U.toast('🗓 Schedule added ✓', 'ok');
          }
        });
        U.$$('#sched-list .sc-fire', body).forEach((b) => b.addEventListener('click', async () => {
          b.disabled = true;
          try { const out = await A.api(`/api/schedules/${encodeURIComponent(b.dataset.id)}/fire`, 'POST', {}); U.toast(out.ok ? '▶️ Notification sent ✓' : 'Nothing happened', out.ok ? 'ok' : 'warn'); }
          catch (err) { U.toast(err.message, 'err'); } finally { b.disabled = false; }
        }));
        U.$$('#sched-list .sc-tog', body).forEach((b) => b.addEventListener('click', async () => {
          const list = schedsNow().map((s) => s.id === b.dataset.id ? { ...s, enabled: s.enabled === false } : s);
          await saveScheds(list, b);
        }));
        U.$$('#sched-list .sc-del', body).forEach((b) => b.addEventListener('click', async () => {
          if (!window.confirm('Schedule delete karein?')) return;
          await saveScheds(schedsNow().filter((s) => s.id !== b.dataset.id), b);
        }));
      }
      const chFire = U.$('#ch-fire', body);
      if (chFire) chFire.addEventListener('click', async () => {
        chFire.disabled = true;
        try { const out = await A.api('/api/notifications/champion-email', 'POST', {}); U.toast(out.ok ? `🥇 Champion email sent — ${out.month} · ${(out.top || []).join(', ')}` : 'Nothing happened', out.ok ? 'ok' : 'warn'); }
        catch (err) { U.toast(err.message, 'err'); } finally { chFire.disabled = false; }
      });
      const fuFire = U.$('#fu-fire', body);
      if (fuFire) fuFire.addEventListener('click', () => U.withButtonBusy(fuFire, async () => {
        try { const out = await A.api('/api/followup?fire=1'); U.toast(out.fired ? `⏰ ${out.list.length} silent agents — notification sent` : (out.list && out.list.length ? `⏰ ${out.list.length} silent agents (the alert had already gone)` : 'All are active — none is silent'), 'ok'); }
        catch (err) { U.toast(err.message, 'err'); }
      }, 'Checking…'));
      // live colour preview
      U.$$('input[type=color][data-path]', body).forEach((inp) => inp.addEventListener('input', () => { inp.nextElementSibling.textContent = inp.value; const t = { ...FF.config.theme }; t[inp.dataset.path.split('.')[1]] = inp.value; FF.config.theme = t; A.applyTheme(); }));
      U.$$('input[type=color][data-path]', body).forEach((inp) => inp.addEventListener('change', () => {
        const theme = collect(inp.closest('.card'), {}).theme;
        if (theme) save({ theme }, U.$('#save-msg-theme', body));
      }));
      const rt = U.$('[data-reset-theme]', body);
      if (rt) rt.addEventListener('click', () => save({ theme: defaults.theme }, null).then(draw));
      // images (branding) — size dropdown decides the resize target
      U.$$('select[data-img-size]', body).forEach((sel) => sel.addEventListener('change', () => localStorage.setItem(`ff_img_size_${sel.dataset.imgSize}`, sel.value)));
      U.$$('input[type=file][data-img]', body).forEach((inp) => inp.addEventListener('change', async () => {
        const file = inp.files[0]; if (!file) return;
        const sizeSel = U.$(`select[data-img-size="${inp.dataset.img}"]`, body);
        const max = (sizeSel ? Number(sizeSel.value) : 0) || Number(inp.dataset.max) || 512;
        if (sizeSel) localStorage.setItem(`ff_img_size_${inp.dataset.img}`, sizeSel.value);
        try { const dataUrl = await readImage(file, max, { minSide: max <= 512 ? 128 : 0 }); if (dataUrl.length > 1.8 * 1024 * 1024) throw new Error('The image is too large — use a smaller image'); await save({ [inp.dataset.img]: dataUrl }, null); U.toast('Image saved ✓', 'ok'); draw(); } catch (err) { U.toast(err.message, 'err'); }
      }));
      U.$$('[data-img-clear]', body).forEach((b) => b.addEventListener('click', () => save({ [b.dataset.imgClear]: '' }, null).then(draw)));
      // show real pixel dimensions of stored images once they decode
      U.$$('[data-img-info]', body).forEach((el) => {
        const data = settings[el.dataset.imgInfo];
        if (!data) return;
        const im = new Image();
        im.onload = () => { if (U.$(`[data-img-info="${el.dataset.imgInfo}"]`, body)) el.textContent = `Saved: ${im.naturalWidth}×${im.naturalHeight}px · ${imgSizeInfo(data)}`; };
        im.src = data;
      });
      // 📱 PWA icon — one upload generates all required icon sizes and keeps them in settings.
      const pwaInput = U.$('[data-pwa-icon]', body);
      if (pwaInput) pwaInput.addEventListener('change', async () => {
        const file = pwaInput.files[0]; if (!file) return;
        try {
          const make = (size) => readImage(file, size, { square: true, minSide: size });
          const [p64, p192, p512] = await Promise.all([make(64), make(192), make(512)]);
          await save({ pwaIcon64: p64, pwaIcon192: p192, pwaIcon512: p512 }, null);
          U.toast('📱 All PWA icon sizes updated ✓', 'ok');
          draw();
        } catch (err) { U.toast(err.message, 'err'); }
      });
      const pwaClear = U.$('[data-pwa-icon-clear]', body);
      if (pwaClear) pwaClear.addEventListener('click', async () => {
        await save({ pwaIcon64: '', pwaIcon192: '', pwaIcon512: '' }, null);
        U.toast('📱 Default PWA icon restored ✓', 'ok');
        draw();
      });
      // bulk CSV tool
      const bulkFile = U.$('#bulk-file', body);
      if (bulkFile) bulkFile.addEventListener('change', () => {
        const file = bulkFile.files[0]; if (!file) return;
        if (file.size > 8 * 1024 * 1024) { U.toast('The file is larger than 8 MB', 'err'); return; }
        const rd = new FileReader();
        rd.onload = () => {
          bulkRows = parseCsv(rd.result);
          if (!bulkRows.length) { U.toast('The CSV is empty or could not be parsed', 'err'); bulkRows = null; }
          else U.toast(`CSV ready: ${bulkRows.length} rows ✓`, 'ok');
          renderBulkPreview();
        };
        rd.onerror = () => U.toast('The file could not be read', 'err');
        rd.readAsText(file);
      });
      const bulkCopy = U.$('#bulk-copy', body);
      if (bulkCopy) bulkCopy.addEventListener('click', async () => {
        if (!bulkRows || !bulkRows.length) return;
        const tsv = bulkRows.map((r) => r.join('\t')).join('\n');
        const ok = await U.copyText(tsv);
        U.toast(ok ? 'Copied ✓ — now paste into Google Sheet with Ctrl+V' : 'Copy failed — check the browser permission', ok ? 'ok' : 'err');
      });
      const bulkDl = U.$('#bulk-dl', body);
      if (bulkDl) bulkDl.addEventListener('click', () => {
        if (!bulkRows || !bulkRows.length) return;
        const csv = bulkRows.map((r) => r.map(csvEscape).join(',')).join('\r\n');
        U.downloadBlob(`bulk-${U.stamp()}.csv`, new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
      });
      const bulkTpl = U.$('#bulk-template', body);
      if (bulkTpl) bulkTpl.addEventListener('click', () => {
        const s = settings.stock || {};
        const header = [['id', 'ID'], ['name', 'Name'], ['tagId', 'Tag ID'], ['barcode', 'Barcode'], ['cls', 'Class'], ['tagType', 'Tag Type'], ['bcAllocatedAt', 'BC Allocated At'], ['agentId', 'Agent ID'], ['agentName', 'Agent Name'], ['agentAllocatedAt', 'Agent Allocated At'], ['tlName', 'TL Name']].map(([k, label]) => (s[k] ? `${label} (${s[k]})` : label));
        U.downloadBlob('stockdataa-template.csv', new Blob([`\uFEFF${header.join(',')}\r\n`], { type: 'text/csv;charset=utf-8' }));
      });
      const movementTpl = U.$('#movement-template', body);
      if (movementTpl) movementTpl.addEventListener('click', () => {
        const csv = 'Date,Channel,Type,Quantity,Class,From,To,Reference,Note\r\n2026-09-01,First Forward,IN,500,VC4,Warehouse,Field,GRN-001,Received stock\r\n2026-09-02,GV Partner,TRANSFER,50,VC4,Agent A,Agent B,TR-001,Internal transfer — net zero\r\n2026-09-03,First Forward,ADJUSTMENT,-2,VC4,Field,,ADJ-001,Damaged tags';
        U.downloadBlob('stock-movements-template.csv', new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }));
      });
      const bulkClear = U.$('#bulk-clear', body);
      if (bulkClear) bulkClear.addEventListener('click', () => { bulkRows = null; renderBulkPreview(); });
      renderBulkPreview();
      // profile photo — centre-crop square, size from dropdown
      const avUp = U.$('#av-upload', body);
      if (avUp) avUp.addEventListener('change', async () => {
        const file = avUp.files[0]; if (!file) return;
        const sizeSel = U.$('#av-size', body);
        const size = (sizeSel ? Number(sizeSel.value) : 0) || 256;
        if (sizeSel) localStorage.setItem('ff_avatar_size', sizeSel.value);
        try {
          const dataUrl = await readImage(file, size, { square: true });
          if (dataUrl.length > 1.2 * 1024 * 1024) throw new Error('Photo chhoti rakho (1 MB se kam)');
          await A.api('/api/auth/profile', 'POST', { avatar: dataUrl });
          await A.refreshUser(); FF.app.renderSidebar(); U.toast('Photo update ✓', 'ok'); draw();
        } catch (err) { U.toast(err.message, 'err'); }
      });
      const avClr = U.$('#av-clear', body);
      if (avClr) avClr.addEventListener('click', async () => { try { await A.api('/api/auth/profile', 'POST', { avatar: '' }); await A.refreshUser(); FF.app.renderSidebar(); U.toast('Photo hata di ✓', 'ok'); draw(); } catch (err) { U.toast(err.message, 'err'); } });
      // sheets & tabs registry
      const collectTabsFromUi = () => {
        return U.$$('[data-tab-row]', body).map((row) => {
          const tabId = row.dataset.tabRow;
          const card = U.$(`[data-range-card="${tabId}"]`, body);
          const startCol = ((card ? card.querySelector('[data-field="startCol"]')?.value : row.querySelector('[data-tab-field="startCol"]')?.value) || 'A').trim().toUpperCase();
          const startRow = ((card ? card.querySelector('[data-field="startRow"]')?.value : row.querySelector('[data-tab-field="startRow"]')?.value) || '1').trim();
          const endCol = ((card ? card.querySelector('[data-field="endCol"]')?.value : row.querySelector('[data-tab-field="endCol"]')?.value) || '').trim().toUpperCase();
          const endRow = ((card ? card.querySelector('[data-field="endRow"]')?.value : row.querySelector('[data-tab-field="endRow"]')?.value) || '').trim();
          let range = ((card ? card.querySelector('[data-field="range"]')?.value : row.querySelector('[data-tab-field="range"]')?.value) || '').trim().toUpperCase();
          if (!range && (startCol || startRow || endCol || endRow)) {
            range = FF.config.formatRange ? FF.config.formatRange(startCol, startRow, endCol, endRow) : `${startCol || 'A'}${startRow || 1}:${endCol || ''}${endRow || ''}`;
          }
          return {
            ...((settings.tabs || []).find(t => t.id === tabId) || {}),
            id: tabId,
            enabled: row.querySelector('[data-tab-enabled]').checked,
            label: row.querySelector('[data-tab-field="label"]').value,
            group: row.querySelector('[data-tab-field="group"]').value,
            source: row.querySelector('[data-tab-field="source"]').value,
            tab: row.querySelector('[data-tab-field="tab"]').value,
            gid: row.querySelector('[data-tab-field="gid"]').value,
            desc: row.querySelector('[data-tab-field="desc"]').value,
            startCol,
            startRow,
            endCol,
            endRow,
            range
          };
        });
      };

      const saveTabsHandler = async (msgEl) => {
        const tabs = collectTabsFromUi();
        if (msgEl) msgEl.textContent = 'Saving… waiting for server confirmation';
        try {
          const out = await A.api('/api/settings', 'PUT', { settings: { tabs } });
          settings = JSON.parse(JSON.stringify(out.settings)); A.applySettings(out.settings); FF.app.renderSidebar();
          if (msgEl) msgEl.textContent = 'Saved ✓'; U.toast('Sheets, tabs and ranges saved ✓', 'ok');
          if (FF.preloader) {
            await FF.preloader.fastSync();
          } else {
            FF.store.reset(); if (FF.gv) FF.gv.reset();
            await Promise.all([FF.store.preload(true).catch(() => {}), FF.gv && FF.gv.enabled() ? FF.gv.preload(true).catch(() => {}) : Promise.resolve()]);
          }
          draw();
        } catch (err) { if (msgEl) msgEl.textContent = 'Not saved — retry'; if (A.settings) A.applySettings(A.settings); U.toast(err.message, 'err'); }
      };

      const tabsSave = U.$('#tabs-save', body);
      if (tabsSave) tabsSave.addEventListener('click', () => U.withButtonBusy(tabsSave, () => saveTabsHandler(U.$('#tabs-msg', body)), 'Saving + syncing…'));
      const rangeSaveBtn = U.$('#range-save-btn', body);
      if (rangeSaveBtn) rangeSaveBtn.addEventListener('click', () => U.withButtonBusy(rangeSaveBtn, () => saveTabsHandler(null), 'Saving + syncing…'));

      // Live sync between range cards and table inputs
      U.$$('.rcc-field, .rcc-range', body).forEach((inp) => inp.addEventListener('input', (e) => {
        const tabId = e.target.dataset.ref;
        const card = U.$(`[data-range-card="${tabId}"]`, body);
        const row = U.$(`[data-tab-row="${tabId}"]`, body);
        if (!card || !row) return;
        const sCol = (card.querySelector('[data-field="startCol"]')?.value || 'A').trim().toUpperCase();
        const sRow = (card.querySelector('[data-field="startRow"]')?.value || '1').trim();
        const eCol = (card.querySelector('[data-field="endCol"]')?.value || '').trim().toUpperCase();
        const eRow = (card.querySelector('[data-field="endRow"]')?.value || '').trim();
        const rangeEl = card.querySelector('[data-field="range"]');
        if (e.target.dataset.field !== 'range' && rangeEl) {
          const calc = FF.config.formatRange(sCol, sRow, eCol, eRow);
          rangeEl.value = calc;
        }
        const rowRange = row.querySelector('[data-tab-field="range"]');
        if (rowRange && rangeEl) rowRange.value = rangeEl.value;
      }));

      const tabsReload = U.$('#tabs-reload', body);
      if (tabsReload) tabsReload.addEventListener('click', async () => {
        U.toast('Fresh data is being synced from Google in the background…', 'info');
        if (FF.preloader) {
          await FF.preloader.fastSync();
        } else {
          FF.store.reset(); if (FF.gv) FF.gv.reset();
          await Promise.all([FF.store.preload(true).catch(() => {}), FF.gv && FF.gv.enabled() ? FF.gv.preload(true).catch(() => {}) : Promise.resolve()]);
        }
        U.toast('Fresh data load complete ✓', 'ok');
        draw();
      });
      const gvMapCheck = U.$('#gv-map-check', body);
      if (gvMapCheck) gvMapCheck.addEventListener('click', async () => {
        const msg = U.$('#gv-map-msg', body);
        if (msg) msg.textContent = 'GV loading data…';
        const jobs = [];
        try {
          if (FF.gv) {
            jobs.push(FF.gv.need('master', { only: true }).catch(() => {}));
            jobs.push(FF.gv.need('report', { only: true }).catch(() => {}));
            if (FF.gv.ensureAssignmentMap) jobs.push(FF.gv.ensureAssignmentMap().catch(() => {}));
            await Promise.all(jobs);
            if (msg) msg.textContent = '✓ Checked';
          }
        } catch (err) { if (msg) msg.textContent = `Load fail: ${(err && err.message) || err}`; }
        draw();
      });
      const ntAdd = U.$('#nt-add', body);
      if (ntAdd) ntAdd.addEventListener('click', async () => {
        const id = U.$('#nt-id', body).value.trim();
        if (!id) return U.toast('Enter the tab id', 'err');
        const current = (settings.tabs || []).slice();
        if (current.some((t) => t.id === id)) return U.toast('This tab id already exists', 'err');
        const startCol = (U.$('#nt-start-col', body)?.value || 'A').trim().toUpperCase();
        const startRow = (U.$('#nt-start-row', body)?.value || '1').trim();
        const endCol = (U.$('#nt-end-col', body)?.value || '').trim().toUpperCase();
        const range = FF.config.formatRange(startCol, startRow, endCol, '');
        current.push({ id, label: U.$('#nt-label', body).value.trim() || id, tab: U.$('#nt-tab', body).value.trim() || id, gid: U.$('#nt-gid', body).value.trim(), group: U.$('#nt-group', body).value, source: U.$('#nt-source', body).value, kind: 'sheet', icon: '📄', desc: '', enabled: true, startCol, startRow, endCol, range });
        try { const out = await A.api('/api/settings', 'PUT', { settings: { tabs: current } }); settings = JSON.parse(JSON.stringify(out.settings)); A.applySettings(out.settings); FF.app.renderSidebar(); U.toast('Tab added ✓ — now give it to the user in the Access matrix', 'ok'); draw(); } catch (err) { U.toast(err.message, 'err'); }
      });
      // Google Sheet storage wizard
      const stMsg = U.$('#st-msg', body);
      const stVals = () => { const url = (U.$('#st-url', body)?.value || '').trim(); const secret = (U.$('#st-secret', body)?.value || '').trim(); sessionStorage.setItem('ff_storage_url', url); sessionStorage.setItem('ff_storage_secret', secret); return { url, secret }; };
      const copyCode = U.$('#st-copy-code', body);
      if (copyCode) copyCode.addEventListener('click', async () => {
        try { const out = await A.api('/api/storage/apps-script'); const { secret } = stVals(); await U.copyText(out.code.replace("PASTE_A_LONG_RANDOM_SECRET_HERE", secret)); U.toast('Code.gs copied ✓ — Apps Script me paste', 'ok'); } catch (err) { U.toast(err.message, 'err'); }
      });
      const stTest = U.$('#st-test', body);
      if (stTest) stTest.addEventListener('click', async () => {
        const v = stVals(); stMsg.textContent = 'Testing…';
        try { const out = await A.api('/api/storage/test', 'POST', v); stMsg.innerHTML = `✅ Connected to <b>${esc(out.spreadsheet || 'Google Sheet')}</b>${out.hasData ? ` · sheet me pehle se data hai (${out.users} users) — set the Render env and that will be loaded.` : '· the sheet is empty — now press "Copy current data to Sheet".'}`; } catch (err) { stMsg.innerHTML = `<span class="delta down">❌ ${esc(err.message)}</span>`; }
      });
      const stMig = U.$('#st-migrate', body);
      if (stMig) stMig.addEventListener('click', async () => {
        const v = stVals(); stMsg.textContent = 'Copying users, settings, sessions…';
        try {
          let out;
          try { out = await A.api('/api/storage/migrate', 'POST', v); }
          catch (err) {
            if (err.status !== 409) throw err;
            if (!confirm(`${err.message}\n\nDo you want to OVERWRITE the sheet data with this server current data? (Normally press "Cancel" and set the Render env directly.)`)) { stMsg.textContent = err.message; return; }
            out = await A.api('/api/storage/migrate', 'POST', { ...v, force: true });
          }
          stMsg.innerHTML = `✅ ${out.users} users + settings were copied to Google Sheet. Now Step 5: add APPS_SCRIPT_URL and APPS_SCRIPT_SECRET in Render and deploy.`; U.toast('Data copied to Google Sheet ✓', 'ok'); } catch (err) { stMsg.innerHTML = `<span class="delta down">❌ ${esc(err.message)}</span>`; }
      });
      const stEnv = U.$('#st-copy-env', body);
      if (stEnv) stEnv.addEventListener('click', async () => { const v = stVals(); if (!v.url) return U.toast('First paste the Web app URL', 'err'); await U.copyText(`APPS_SCRIPT_URL=${v.url}\nAPPS_SCRIPT_SECRET=${v.secret}`); U.toast('Env values copied ✓ — Render → Environment me paste', 'ok'); });
      // ⏪ Recovery — older saves / purani sheet / backup file / disk
      const rcMsg = (sel, html) => { const el = U.$(sel, body); if (el) el.innerHTML = html; };
      const rcCheck = U.$('#rc-check', body);
      if (rcCheck) rcCheck.addEventListener('click', async () => {
        await U.withButtonBusy(rcCheck, async () => {
          try {
            const out = await A.api('/api/storage/history/check', 'POST');
            storage = { ...(storage || {}), recoverable: out.recoverable };
            await draw();
          } catch (err) { U.toast(err.message, 'err'); }
        }, 'Checking history…');
      });
      const rcScan = U.$('#rc-scan', body);
      if (rcScan) rcScan.addEventListener('click', async () => {
        await U.withButtonBusy(rcScan, async () => {
          rcMsg('#rc-list', '<p class="dim small">Reading sheet history…</p>');
          try {
            const out = await A.api('/api/storage/history');
            rcSnapshots = out.snapshots || [];
            rcMsg('#rc-list', recoveryListHtml(rcSnapshots, out.current || {}));
            (body.querySelectorAll('[data-restore]') || []).forEach((b) => b.addEventListener('click', () => rcRestore(b.dataset.restore, b)));
          } catch (err) { rcMsg('#rc-list', `<span class="delta down">❌ ${esc(err.message)}</span>`); }
        }, 'Searching…');
      });
      async function rcRestore(at, btn) {
        const snap = (rcSnapshots || []).find((s) => s.at === at) || {};
        const modeText = { merge: 'Merge (missing users only)', update: 'Merge + purane passwords', replace: 'Replace (puri list)' }[recoveryValues(body, 'rc').usersMode] || 'Merge';
        if (!confirm(`${new Date(at).toLocaleString('hi-IN')} restore the older save of?\n\nUs save me: ${snap.users ?? '?'} users${snap.appName ? ` · ${snap.appName}` : ''}\nMode: ${modeText}\n\nThe current data will be backed up to history — you can restore it later if you want.`)) return;
        await U.withButtonBusy(btn, async () => {
          try {
            const out = await A.api('/api/storage/history/restore', 'POST', { at, ...recoveryValues(body, 'rc') });
            U.toast(`Restore ✓ — ${out.restored.usersAdded} new users, total ${out.current.users}`, 'ok');
            rcMsg('#rc-list', `<div class="ok-box">✅ The older save is restored — ${esc(out.restored.usersAdded)} new users added${out.restored.usersUpdated ? `, ${esc(out.restored.usersUpdated)} update` : ''}, settings ${out.restored.settingsRestored ? 'restore ✓' : 'skip'}.<br>Ab ${esc(out.current.users)} users are loaded. <b>Page reload (↻)</b> kar lo — purane password ab kaam karenge.</div>`);
          } catch (err) { U.toast(err.message, 'err'); }
        }, 'Restoring…');
      }
      // 🏷️ v3.50 — Tag Requests recovery (employee link / form wali requests `notify` record me rehti hain)
      function tagRecoveryHtml(d, live) {
        const store = d && d.storage ? d.storage : null;
        const saves = (d && Array.isArray(d.saves)) ? d.saves : [];
        const sample = (list) => (list || []).slice(0, 4).map((x) => `${x.agent || '—'}${x.employee ? ` · ${x.employee}` : ''}${x.total ? ` · ${x.total} tags` : ''}`).join(' | ');
        const storeBox = !store ? ''
          : store.error ? `<div class="warn-box">Storage record could not be checked: ${esc(store.error)}</div>`
            : store.missing
              ? `<div class="ok-box"><b>✅ Easiest:</b> the current storage record me ${esc(store.found)} requests — <b>${esc(store.missing)} missing</b>${store.addresses ? ` (+${esc(store.addresses)} agent addresses)` : ''}.<div class="btn-row" style="margin-top:6px"><button class="btn primary" data-trc-storage="1">⏪ Restore from storage (${esc(store.missing)})</button></div><div class="dim small" style="margin-top:4px">${esc(sample(store.samples))}</div></div>`
              : `<div class="dim small">In the current storage record sab ${esc(store.found)} requests are present — nothing is missing.</div>`;
        const rows = saves.map((x) => `<tr>
          <td>${esc(new Date(x.at).toLocaleString('hi-IN'))}</td>
          <td>${esc(x.found)}${x.addresses ? ` <span class="dim small">+${esc(x.addresses)} addr</span>` : ''}</td>
          <td>${x.unavailable ? `<span class="delta down" title="${esc(x.unavailable)}">could not be read</span>` : x.missing ? `<span class="delta down">${esc(x.missing)} missing</span>` : '<span class="delta up">all present</span>'}</td>
          <td class="small">${esc(sample(x.samples)) || '—'}</td>
          <td><button class="btn small" data-trc-at="${esc(x.at)}" ${x.unavailable ? 'disabled' : ''}>⏪ Restore</button></td>
        </tr>`).join('');
        return `<p class="dim small" style="margin-top:8px">Currently in the list <b>${esc(live)}</b> request. ${d && d.hint ? esc(d.hint) : ''}</p>${storeBox}
          ${saves.length ? `<div style="overflow:auto;margin-top:8px"><table class="tbl"><thead><tr><th>When saved</th><th>Us save me</th><th>Status</th><th>Requests</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="dim small">No older save with notify records found in history — the storage record is the real source.</p>'}`;
      }
      async function tagRecover(payload, btn) {
        const msg = payload.source === 'storage' ? 'Restore missing tag requests from the current storage record? (nothing will be deleted)' : `${payload.at ? new Date(payload.at).toLocaleString('hi-IN') + ' ki older save' : 'Purani save'} restore missing tag requests from? (nothing will be deleted)`;
        if (!confirm(msg)) return;
        await U.withButtonBusy(btn, async () => {
          try {
            const out = await A.api('/api/tag-requests/recovery/restore', 'POST', payload);
            U.toast(out.added ? `⏪ ${out.added} request(s) restored${out.addresses ? ` + ${out.addresses} addresses` : ''}` : 'No new request found in this save', out.added ? 'ok' : 'info');
            rcMsg('#rc-tag-list', `<div class="ok-box">✅ ${esc(out.added)} request(s) restored${out.addresses ? ` + ${esc(out.addresses)} agent address` : ''} — ab total <b>${esc(out.total)}</b>. ${out.added ? '🏷️ Tag Request → 📥 Tag Requests me check kar lo.' : ''}</div>`);
            scanTagRecovery();
          } catch (err) { U.toast(err.message, 'err'); }
        }, 'Restoring…');
      }
      async function scanTagRecovery() {
        const btn = U.$('#rc-tag-scan', body);
        if (btn) await U.withButtonBusy(btn, async () => {
          rcMsg('#rc-tag-list', '<p class="dim small">Checking the storage record + sheet history…</p>');
          try {
            const out = await A.api('/api/tag-requests/recovery');
            rcMsg('#rc-tag-list', tagRecoveryHtml(out, (out.live && out.live.total) || 0));
            (body.querySelectorAll('[data-trc-at]') || []).forEach((b) => b.addEventListener('click', () => tagRecover({ at: b.dataset.trcAt }, b)));
            const sb = U.$('[data-trc-storage]', body);
            if (sb) sb.addEventListener('click', () => tagRecover({ source: 'storage' }, sb));
          } catch (err) { rcMsg('#rc-tag-list', `<span class="delta down">❌ ${esc(err.message)}</span>`); }
        }, 'Searching…');
      }
      const rcTagScan = U.$('#rc-tag-scan', body);
      if (rcTagScan) rcTagScan.addEventListener('click', () => scanTagRecovery());
      const rcPullTest = U.$('#rc-pull-test', body);
      if (rcPullTest) rcPullTest.addEventListener('click', async () => {
        const v = { url: (U.$('#rc-url', body) || {}).value || '', secret: (U.$('#rc-secret', body) || {}).value || '' };
        await U.withButtonBusy(rcPullTest, async () => {
          try {
            const out = await A.api('/api/storage/pull', 'POST', v);
            const p = out.preview || {};
            rcMsg('#rc-pull-msg', `<div class="ok-box">✅ <b>${esc(out.spreadsheet || 'Purani sheet')}</b> data found in: <b>${esc(p.users)} users</b> (${esc(p.admins)} admin) · app name “${esc(p.appName || '—')}”<br><span class="small">${esc((p.usernames || []).slice(0, 20).join(', '))}${(p.usernames || []).length > 20 ? ' …' : ''}</span><br>Ab <b>“Us sheet se data lao”</b> dabao.</div>`);
            const pullBtn = U.$('#rc-pull', body); if (pullBtn) pullBtn.disabled = false;
          } catch (err) { rcMsg('#rc-pull-msg', `<span class="delta down">❌ ${esc(err.message)}</span>`); }
        }, 'Checking…');
      });
      const rcPull = U.$('#rc-pull', body);
      if (rcPull) rcPull.addEventListener('click', async () => {
        const v = { url: (U.$('#rc-url', body) || {}).value || '', secret: (U.$('#rc-secret', body) || {}).value || '' };
        if (!v.url || !v.secret) return U.toast('First enter the old sheet URL + secret', 'err');
        if (!confirm('Bring the old sheet users + settings into this site?\n\nThe current data will be backed up to history.')) return;
        await U.withButtonBusy(rcPull, async () => {
          try {
            const out = await A.api('/api/storage/pull', 'POST', { ...v, mode: 'import', ...recoveryValues(body, 'rcp') });
            U.toast(`Import ✓ — ${out.restored.usersAdded} new users`, 'ok');
            rcMsg('#rc-pull-msg', `<div class="ok-box">✅ From the old sheet <b>${esc(out.restored.usersAdded)}</b> new users + settings arrived. Total ${esc(out.current.users)} users. <b>Page reload (↻)</b> kar lo.</div>`);
          } catch (err) { U.toast(err.message, 'err'); }
        }, 'Importing…');
      });
      const rcExport = U.$('#rc-full-export', body);
      if (rcExport) rcExport.addEventListener('click', async () => {
        try {
          const r = await fetch('/api/storage/backup', { credentials: 'same-origin' });
          if (!r.ok) throw new Error('Backup download fail (' + r.status + ')');
          U.downloadBlob(`ff-full-backup-${U.stamp()}.json`, await r.blob());
          U.toast('Full backup downloaded ✓ — keep it in a safe place', 'ok');
        } catch (err) { U.toast(err.message, 'err'); }
      });
      const rcFile = U.$('#rc-file', body);
      if (rcFile) rcFile.addEventListener('change', async () => {
        const f = rcFile.files && rcFile.files[0]; if (!f) return;
        try {
          const payload = JSON.parse(await f.text());
          const p = { users: Array.isArray(payload.users) ? payload.users.length : 0, appName: payload.settings && payload.settings.appName };
          if (!confirm(`Backup file: ${p.users} users${p.appName ? ` · ${p.appName}` : ''}\n\nRestore this? (The current data will be backed up to history.)`)) return;
          const out = await A.api('/api/storage/import', 'POST', { payload, ...recoveryValues(body, 'rcf') });
          U.toast(`Restore ✓ — ${out.restored.usersAdded} new users`, 'ok');
          rcMsg('#rc-file-msg', `<div class="ok-box">✅ Backup se ${esc(out.restored.usersAdded)} new users added${out.restored.usersUpdated ? `, ${esc(out.restored.usersUpdated)} update` : ''} — settings ${out.restored.settingsRestored ? 'restore ✓' : 'skip'}. <b>Page reload (↻)</b> kar lo.</div>`);
        } catch (err) { U.toast(err.message, 'err'); }
      });
      const rcDisk = U.$('#rc-disk', body);
      if (rcDisk) rcDisk.addEventListener('click', async () => {
        await U.withButtonBusy(rcDisk, async () => {
          try {
            const out = await A.api('/api/storage/scan');
            const src = (out.sources || []).filter((s) => s.users);
            rcMsg('#rc-file-msg', src.length
              ? src.map((s) => `<div class="ok-box"><b>${esc(s.dir)}</b> — ${esc(s.users)} users${s.appName ? ` · ${esc(s.appName)}` : ''}${s.settingsUpdatedAt ? ` · settings ${esc(U.timeLabel(new Date(s.settingsUpdatedAt).getTime()))}` : ''}<br><span class="small">${esc((s.usernames || []).slice(0, 15).join(', '))}</span><br><button class="btn small primary" data-disk="${esc(s.dir)}">⬇ Is folder se data lao</button></div>`).join('')
              : '<p class="dim small">No old users.json found on the server (Render disk / app folder).</p>');
            (body.querySelectorAll('[data-disk]') || []).forEach((b) => b.addEventListener('click', async () => {
              if (!confirm(`Restore users + settings from ${b.dataset.disk}?`)) return;
              try {
                const out2 = await A.api('/api/storage/import', 'POST', { dir: b.dataset.disk, ...recoveryValues(body, 'rcf') });
                U.toast(`Restore ✓ — ${out2.restored.usersAdded} new users`, 'ok');
                rcMsg('#rc-file-msg', `<div class="ok-box">✅ ${esc(out2.restored.usersAdded)} new users added — <b>Page reload (↻)</b> kar lo.</div>`);
              } catch (err) { U.toast(err.message, 'err'); }
            }));
          } catch (err) { U.toast(err.message, 'err'); }
        }, 'Scanning…');
      });
      // backup
      const ex = U.$('#bk-export', body);
      if (ex) ex.addEventListener('click', () => { const s = { ...settings }; U.downloadBlob(`ff-settings-${U.stamp()}.json`, new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' })); // ☁️ reminder ke liye server par timestamp (changeList skip karta hai — koi notification nahi)
        A.api('/api/settings', 'PUT', { settings: { lastBackupAt: new Date().toISOString() } }).then((out) => { settings = JSON.parse(JSON.stringify(out.settings)); }).catch(() => {}); });
      const im = U.$('#bk-import', body);
      if (im) im.addEventListener('change', async () => { const f = im.files[0]; if (!f) return; try { const json = JSON.parse(await f.text()); if (!json || typeof json !== 'object') throw new Error('Invalid JSON'); delete json.updatedAt; delete json.updatedBy; await save(json, null, { reload: true }); draw(); } catch (err) { U.toast(err.message, 'err'); } });
      const cc = U.$('#bk-cache', body);
      const eirDet = U.$('#eir-detect', body);
      if (eirDet) eirDet.addEventListener('click', () => U.withButtonBusy(eirDet, async () => {
        const out = await A.api('/api/eir-columns/detect', 'POST', {});
        const msg = U.$('#eir-auto-status', body);
        const ch = Object.entries(out.changed || {}).map(([k, v]) => `${k} ${v[0] || '–'}→${v[1]}`);
        if (out.settings) { settings = JSON.parse(JSON.stringify(out.settings)); A.applySettings(out.settings); }
        if (msg) msg.textContent = out.ok ? (ch.length ? `Updated: ${ch.join(', ')}` : 'Columns already match the sheet header.') : `Could not detect: ${out.error || 'unknown error'}`;
        U.toast(out.ok ? (ch.length ? 'EIR columns updated ✓' : 'EIR columns already correct ✓') : (out.error || 'Detect failed'), out.ok ? 'ok' : 'err');
        if (ch.length) setTimeout(() => location.reload(), 900);
      }, 'Detecting…'));
      if (cc) cc.addEventListener('click', async () => { try { await A.api('/api/cache/clear', 'POST', {}); U.toast('Server cache cleared ✓ — ab ↻ dabao', 'ok'); } catch (err) { U.toast(err.message, 'err'); } });
      const rs = U.$('#bk-reset', body);
      if (rs) rs.addEventListener('click', async () => { if (!confirm('Reset all settings to default? (users will not be deleted)')) return; try { const out = await A.api('/api/settings', 'PUT', { reset: true }); settings = out.settings; A.applySettings(out.settings); FF.app.renderSidebar(); U.toast('Reset ✓', 'ok'); draw(); } catch (err) { U.toast(err.message, 'err'); } });
    }
    // 🔍 Settings search — tabs + section titles + field text; click = jump to that section.
    let setIndex = null;
    const buildSetIndex = () => {
      if (setIndex) return setIndex;
      const fns = { account: accountTab, brand: brandTab, sources: sourcesTab, data: dataTab, direct: directTab, rules: rulesTab, features: featuresTab, contacts: contactsTab, backup: backupTab };
      const out = [];
      visibleTabs.forEach(([k, label]) => {
        out.push({ tab: k, tabLabel: label, title: '', text: label.toLowerCase() });
        if (!fns[k]) return;
        try {
          const doc = new DOMParser().parseFromString(`<div>${fns[k]()}</div>`, 'text/html');
          doc.querySelectorAll('.card').forEach((c) => {
            const h = c.querySelector('h3');
            const title = h ? h.textContent.replace(/\s+/g, ' ').trim() : '';
            if (title) out.push({ tab: k, tabLabel: label, title, text: `${label} ${c.textContent}`.replace(/\s+/g, ' ').toLowerCase() });
          });
        } catch { /* tab needs live data — tab label still searchable */ }
      });
      setIndex = out;
      return out;
    };
    const setSearchBox = U.$('#set-search', root), setSearchRes = U.$('#set-search-res', root);
    const jumpTo = async (hit) => {
      tab = hit.tab; setSearchRes.hidden = true; setSearchBox.value = '';
      await draw();
      if (!hit.title) return;
      const card = [...body.querySelectorAll('.card')].find((c) => { const h = c.querySelector('h3'); return h && h.textContent.replace(/\s+/g, ' ').trim() === hit.title; });
      if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'start' }); card.style.outline = '3px solid #2563eb'; card.style.outlineOffset = '2px'; setTimeout(() => { card.style.outline = ''; }, 2500); }
    };
    if (setSearchBox) {
      let hits = [];
      setSearchBox.addEventListener('input', () => {
        const q = setSearchBox.value.trim().toLowerCase();
        if (q.length < 2) { setSearchRes.hidden = true; return; }
        const words = q.split(/\s+/);
        hits = buildSetIndex().filter((x) => words.every((w) => x.text.includes(w))).sort((a, b) => (b.title.toLowerCase().includes(q) ? 1 : 0) - (a.title.toLowerCase().includes(q) ? 1 : 0)).slice(0, 12);
        setSearchRes.innerHTML = hits.length ? hits.map((h, i) => `<button type="button" class="set-hit" data-i="${i}"><small>${esc(h.tabLabel)}</small> ${h.title ? `› <b>${esc(h.title)}</b>` : ''}</button>`).join('') : '<div class="dim small" style="padding:8px">Nothing found</div>';
        setSearchRes.hidden = false;
      });
      setSearchBox.addEventListener('keydown', (e) => { if (e.key === 'Enter' && hits[0]) jumpTo(hits[0]); if (e.key === 'Escape') setSearchRes.hidden = true; });
      setSearchRes.addEventListener('click', (e) => { const b = e.target.closest('.set-hit'); if (b) jumpTo(hits[Number(b.dataset.i)]); });
    }
    root.addEventListener('click', (e) => { const t = e.target.closest('#set-tabs .seg-btn'); if (t) { tab = t.dataset.tab; draw(); } });
    await draw();
  }

  FF.pages.settings = {
    title: 'Settings', render,
    diagnostics: {
      scanDom: scanDomDiagnostics, state: diagnosticState,
      applyFix: applyDiagnosticFix, repairs: repairRules, clearRepairs: () => { writeRepairs([]); writeAttrRepairs([]); },
      stableSelector: diagStableSelector, repairCss: REPAIR_CSS, saved: repairSaved,
      // v3.37 — attribute repairs (data-kpi-self), speed prefs, per-page stats, history, exports, parity probe
      attrFix: ATTR_FIX, attrRepairs: attrRepairRules, applyAttrRepairs, clearAttrRepairs: () => writeAttrRepairs([]),
      selfKpiAttrs: SELF_KPI_ATTRS, scanSelfKpi: diagSelfKpiFindings, dataHealth: diagDataHealthFindings,
      speedPrefs, setSpeedPref, applySpeedPrefs, speedPrefDefs: SPEED_PREF_DEFS,
      pageStats: () => diagnosticState.pageStats || [], history: diagHistory,
      visibleFindings: diagVisibleFindings, view: diagView, export: diagExport,
      probeParity: runCardParityProbe, runSite: runSiteDiagnostics, scanEveryPage, renderResults: renderDiagnosticResults
    }
  };
})(window.FF);
