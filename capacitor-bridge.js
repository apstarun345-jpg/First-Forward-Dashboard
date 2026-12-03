/* 📱 capacitor-bridge.js (v3.125.703) — only active inside the First Forward ANDROID APP (Capacitor shell).
   In a normal browser or the installed PWA this file does nothing.

   • Downloads: the Android WebView cannot save blob: / data: links (CSV, Excel, PDF just vanish). Inside the app every
     such download is written to the phone and the Android share sheet opens (Save to Files / Drive / WhatsApp …).
   • Barcode: FF.nativeApp.scan() opens the phone's native ML Kit scanner (fast, works in low light). Barcode Checker →
     📷 Scan uses it automatically inside the app.
   • Status bar matches the app bar colour; the Android back button is handled by native-app.js as before. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const Cap = window.Capacitor;
  const isApp = !!(Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform());
  FF.nativeApp = { isApp };
  if (!isApp) return;
  document.documentElement.classList.add('cap-app', 'pwa-standalone', 'mobile-ui');
  const P = Cap.Plugins || {};

  const toast = (m, kind) => { try { FF.util && FF.util.toast ? FF.util.toast(m, kind) : null; } catch { /* optional */ } };
  const safeName = (n) => String(n || `download-${Date.now()}`).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120);
  const toB64 = (blob) => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => bad(r.error); r.readAsDataURL(blob); });

  /** Save a Blob on the phone and open the share sheet. */
  async function saveBlob(filename, blob) {
    if (!P.Filesystem) { toast('This app version cannot save files yet', 'error'); return false; }
    const name = safeName(filename);
    try {
      const data = await toB64(blob);
      const res = await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE', recursive: true });
      toast(`⬇ ${name} ready`, 'success');
      if (P.Share) { try { await P.Share.share({ title: name, files: [res.uri], dialogTitle: `Save or send ${name}` }); } catch { /* user closed the sheet */ } }
      return true;
    } catch (err) { toast(`Could not save ${name}: ${err && err.message ? err.message : err}`, 'error'); return false; }
  }
  FF.nativeApp.saveBlob = saveBlob;

  async function handleHref(href, name) {
    try { const blob = await (await fetch(href)).blob(); return saveBlob(name || 'download', blob); }
    catch (err) { toast(`Download failed: ${err && err.message ? err.message : err}`, 'error'); return false; }
  }
  const isLocalFile = (a) => a && a.href && (/^(blob|data):/i.test(a.href) || a.hasAttribute('download'));

  // programmatic a.click() (most site downloads create a link that is never put on the page)
  const origClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (isLocalFile(this) && /^(blob|data):/i.test(this.href)) { handleHref(this.href, this.getAttribute('download') || this.download); return; }
    return origClick.call(this);
  };
  // real taps on download links
  document.addEventListener('click', (e) => {
    const a = e.target && e.target.closest && e.target.closest('a[href]');
    if (!a || !/^(blob|data):/i.test(a.href)) return;
    e.preventDefault(); e.stopPropagation();
    handleHref(a.href, a.getAttribute('download') || '');
  }, true);

  // 📱 home-screen widget: store the latest numbers natively (throttled; the widget shows them with the time)
  let wLast = '';
  FF.nativeApp.widget = function widget(d) {
    const W = P.WidgetBridge || (Cap.registerPlugin ? Cap.registerPlugin('WidgetBridge') : null);
    if (!W || !W.save) return;
    const key = JSON.stringify({ ...d, at: 0 });
    if (key === wLast) return; wLast = key;
    W.save({ data: JSON.stringify(d) }).catch(() => { /* older app build without the widget */ });
  };

  // native barcode scanner (ML Kit)
  FF.nativeApp.scan = async function scan() {
    const S = P.BarcodeScanner;
    if (!S) return null;
    try {
      const perm = await S.requestPermissions();
      if (perm && perm.camera && perm.camera !== 'granted' && perm.camera !== 'limited') { toast('Allow camera access for the app to scan', 'error'); return null; }
      try { const av = await S.isGoogleBarcodeScannerModuleAvailable(); if (av && av.available === false) { await S.installGoogleBarcodeScannerModule(); toast('Installing the scanner (one time)…'); } } catch { /* older plugin */ }
      const res = await S.scan();
      const codes = ((res && res.barcodes) || []).map((b) => String(b.rawValue || b.displayValue || '').trim()).filter(Boolean);
      return codes;
    } catch (err) { if (!/cancel/i.test(String(err && err.message))) toast(`Scan failed: ${err && err.message ? err.message : err}`, 'error'); return null; }
  };

  // status bar colour follows the app bar
  try {
    if (P.StatusBar) {
      const paint = () => { const dark = document.documentElement.getAttribute('data-theme') === 'dark'; P.StatusBar.setBackgroundColor({ color: dark ? '#0f172a' : '#1e3a8a' }).catch(() => {}); P.StatusBar.setStyle({ style: 'DARK' }).catch(() => {}); };
      paint();
      new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
    if (P.SplashScreen) setTimeout(() => P.SplashScreen.hide().catch(() => {}), 400);
  } catch { /* optional */ }
})(window.FF);
