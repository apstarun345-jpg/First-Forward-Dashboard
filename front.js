// 🚪 front.js (v3.125.865) — FRONT DOOR on its own thread.
//
// Why: on the free plan (0.1 CPU, 512 MB) the main thread is sometimes busy or frozen for minutes (boot warm-up, big
// Google reads, GC near the memory limit). Static files (index.html, JS, CSS) were served by that same thread, so a HARD
// refresh (which skips the service worker) showed a blank "loading" page for minutes (13 Dec, 09:35 and 10:05).
//
// How: this worker thread owns the public port and proxies every request to the main server on 127.0.0.1. It keeps a copy
// of the static files in memory:
//   • fingerprinted files (?v= / ?b=) never change → answered straight from the copy (0 wait, even while the main thread
//     is frozen or restarting);
//   • the page itself (index.html / "/") → the main server gets 1.5 s; if it is slower, the last good copy answers;
//   • /api/… is always passed through (live data, streams too). If the main server cannot be reached, a short 503 with
//     a retry hint goes back, which the app already handles.
// The copy is filled right after start (the page and every file it names) and then on use. Total ~3–5 MB.
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import pathMod from 'node:path';
import { fileURLToPath } from 'node:url';

export function startFront({ publicPort, innerPort, blockedFiles = [], blockedDirs = [] }) {
  if (!isMainThread) return null;
  try {
    const w = new Worker(new URL(import.meta.url), { workerData: { publicPort, innerPort, blockedFiles, blockedDirs }, resourceLimits: { maxOldGenerationSizeMb: 48 } });
    w.on('error', (err) => { try { console.error('front door error:', err && err.message); } catch { /* ignore */ } });
    w.on('message', (m) => { try { if (m && m.log) console.log(m.log); } catch { /* ignore */ } });
    return w;
  } catch (err) { console.error('front door not started:', err && err.message); return null; }
}

if (!isMainThread && workerData && workerData.publicPort) {
  const { publicPort, innerPort } = workerData;
  const BLOCK_F = new Set([...(workerData.blockedFiles || []), 'front.js', 'watchdog.js', 'sheet-mirror.js']), BLOCK_D = new Set(workerData.blockedDirs || []);
  const log = (s) => { try { parentPort.postMessage({ log: `🚪 ${s}` }); } catch { /* ignore */ } };
  const agent = new http.Agent({ keepAlive: true, maxSockets: 64 });
  const STATIC = new Map();   // key → { status, headers, body, at }
  let bytes = 0;
  const MAX_BYTES = 24 * 1048576;
  const immutable = (url) => /[?&](v|b)=/.test(url) && !url.startsWith('/api/');
  const isPage = (req, path) => req.method === 'GET' && (path === '/' || path === '/index.html');
  const encOf = (req) => (/\bgzip\b/.test(String(req.headers['accept-encoding'] || '')) ? 'gzip' : 'id');
  const keyOf = (url, enc) => `${enc}|${url}`;
  const remember = (key, status, headers, body) => {
    if (status !== 200 || headers['set-cookie'] || body.length > 4 * 1048576) return;
    const old = STATIC.get(key); if (old) bytes -= old.body.length;
    STATIC.set(key, { status, headers, body, at: Date.now() }); bytes += body.length;
    while (bytes > MAX_BYTES && STATIC.size) { const k = STATIC.keys().next().value; bytes -= STATIC.get(k).body.length; STATIC.delete(k); }
  };
  const send = (res, hit, extra) => {
    if (res.headersSent) return;
    res.writeHead(hit.status, { ...hit.headers, ...(extra || {}), 'content-length': hit.body.length });
    res.end(hit.body);
  };
  // v3.125.866 — right after a deploy the copy is still empty and the main thread is busiest. A fingerprinted file is the
  // file on disk of THIS deploy, so the front door can read it itself (gzip) when the main server is slow.
  const ROOT = pathMod.dirname(fileURLToPath(import.meta.url));
  const TYPES = { '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.ico': 'image/x-icon' };
  function fromDisk(path, enc, cache) {
    try {
      const rel = decodeURIComponent(path).replace(/^\/+/, '');
      if (!rel || rel.includes('..') || rel.startsWith('.') || rel.includes('\\')) return null;
      const parts = rel.split('/'); const base = parts[parts.length - 1];
      if (BLOCK_F.has(base) || base.startsWith('.') || BLOCK_D.has(parts[0]) || parts.some((x) => x.startsWith('.'))) return null;   // same rules as the main server
      const ext = pathMod.extname(rel).toLowerCase(); if (!TYPES[ext]) return null;
      const file = pathMod.join(ROOT, rel); if (!file.startsWith(ROOT + pathMod.sep)) return null;
      let body = fs.readFileSync(file);
      const headers = { 'content-type': TYPES[ext], 'cache-control': cache, 'x-front': 'disk' };
      if (enc === 'gzip' && /^(text|application)\/|svg/.test(TYPES[ext])) { body = zlib.gzipSync(body, { level: 6 }); headers['content-encoding'] = 'gzip'; headers.vary = 'Accept-Encoding'; }
      return { status: 200, headers, body };
    } catch { return null; }
  }
  // The CSS bundle (?b=) = the stylesheets after styles.css in index.html's <head>, in order (same rule as the main server).
  const BUNDLE_LINK_RE = /[ \t]*<link rel="stylesheet" href="(?!(?:https?:)?\/\/)([\w.-]+\.css)(?:\?v=[\w.-]+)?">\r?\n?/g;
  function bundleFromDisk(enc) {
    try {
      const src = fs.readFileSync(pathMod.join(ROOT, 'index.html'), 'utf8');
      const head = src.slice(0, src.indexOf('</head>') > 0 ? src.indexOf('</head>') : src.length);
      const files = [...head.matchAll(BUNDLE_LINK_RE)].map((m) => m[1]).filter((f) => f !== 'styles.css' && !BLOCK_F.has(f));
      if (files.length < 2) return null;
      let body = Buffer.from(files.map((f) => `/* ${f} */\n${fs.readFileSync(pathMod.join(ROOT, f), 'utf8')}`).join('\n'));
      const headers = { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable', 'x-front': 'disk-bundle' };
      if (enc === 'gzip') { body = zlib.gzipSync(body, { level: 6 }); headers['content-encoding'] = 'gzip'; headers.vary = 'Accept-Encoding'; }
      return { status: 200, headers, body };
    } catch { return null; }
  }
  const hopHeaders = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']);
  const cleanHeaders = (h) => { const o = {}; for (const [k, v] of Object.entries(h || {})) if (!hopHeaders.has(k.toLowerCase())) o[k] = v; return o; };

  /** Proxy one request to the main server. opts.capture → buffer the body (static files) instead of streaming. */
  function proxy(req, res, opts = {}) {
    return new Promise((resolve) => {
      const up = http.request({ host: '127.0.0.1', port: innerPort, method: req.method, path: req.url, headers: req.headers, agent }, (ur) => {
        if (opts.capture) {
          const chunks = [];
          ur.on('data', (c) => chunks.push(c));
          ur.on('end', () => resolve({ status: ur.statusCode, headers: cleanHeaders(ur.headers), body: Buffer.concat(chunks) }));
          ur.on('error', () => resolve(null));
          return;
        }
        if (!res.headersSent) res.writeHead(ur.statusCode, ur.statusMessage, cleanHeaders(ur.headers));
        ur.pipe(res);
        ur.on('end', () => resolve(true)); ur.on('error', () => { try { res.destroy(); } catch { /* ignore */ } resolve(false); });
      });
      up.on('error', () => resolve(null));
      if (opts.timeoutMs) up.setTimeout(opts.timeoutMs, () => { up.destroy(); resolve(null); });
      if (opts.body) up.end(opts.body); else req.pipe(up);
      res.on('close', () => { if (!res.writableEnded) up.destroy(); });
    });
  }
  const busy = (res, path) => {
    if (res.headersSent) return;
    if (path.startsWith('/api/')) {
      res.writeHead(503, { 'content-type': 'application/json; charset=utf-8', 'retry-after': '3', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: false, pending: true, busy: true, retryAfterMs: 3000, error: 'The server is starting — retrying…' }));
    } else {
      res.writeHead(503, { 'content-type': 'text/html; charset=utf-8', 'retry-after': '3', 'cache-control': 'no-store' });
      res.end('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Starting…</title><body style="font-family:system-ui;display:grid;place-items:center;height:90vh;color:#0f172a"><div style="text-align:center"><div style="font-size:42px">⏳</div><p>Dashboard is starting — opening in a few seconds…</p></div><script>setTimeout(function(){location.reload()},3000)</script>');
    }
  };

  const server = http.createServer(async (req, res) => {
    const url = req.url || '/';
    const path = url.split('?')[0];
    try {
      // 1) fingerprinted static file → from memory, no wait
      if (req.method === 'GET' && immutable(url)) {
        const enc = encOf(req), key = keyOf(url, enc);
        const hit = STATIC.get(key);
        if (hit) return send(res, hit);
        // v3.125.868 — a fingerprinted file is the same file as on disk in this deploy: send it straight away (no wait),
        // and keep the main server's copy for next time.
        {
          const disk = path === '/shell-bundle.css' ? bundleFromDisk(enc) : fromDisk(path, enc, 'public, max-age=31536000, immutable');
          if (disk) { remember(key, disk.status, disk.headers, disk.body); return send(res, disk); }
        }
        const live = proxy(req, res, { capture: true, timeoutMs: 60000 });
        const first = await Promise.race([live, new Promise((r) => setTimeout(() => r('slow'), 800))]);
        if (first && first !== 'slow') { remember(key, first.status, first.headers, first.body); return send(res, first); }
        {
          const disk = path === '/shell-bundle.css' ? bundleFromDisk(enc) : fromDisk(path, enc, 'public, max-age=31536000, immutable');
          if (disk) { live.then((g) => { if (g) remember(key, g.status, g.headers, g.body); }); return send(res, disk); }
        }
        const got = await live;
        if (!got) return busy(res, path);
        remember(key, got.status, got.headers, got.body);
        return send(res, got);
      }
      // 2) the page → main server gets 1.5 s, else the last good copy
      if (isPage(req, path)) {
        const enc = encOf(req), key = keyOf('/', enc);
        // v3.125.868 — a saved copy of the page answers at once; the main server refreshes it in the background.
        const saved = STATIC.get(key);
        if (saved) {
          const now = Date.now();
          if (!saved.refreshing || now - saved.refreshing > 15000) {
            saved.refreshing = now;
            fetchInner('/').then((g) => { if (g && g.status === 200) remember(keyOf('/', 'gzip'), g.status, g.headers, g.body); }).catch(() => {});
          }
          const et = saved.headers.etag;
          if (et && String(req.headers['if-none-match'] || '').split(',').map((x) => x.trim()).includes(et)) { res.writeHead(304, { etag: et, 'cache-control': 'no-cache', 'x-front': 'copy' }); return res.end(); }
          return send(res, saved, { 'x-front': 'copy' });
        }
        const live = proxy(req, res, { capture: true, timeoutMs: 60000 });
        const first = await Promise.race([live, new Promise((r) => setTimeout(() => r('slow'), 1500))]);
        if (first && first !== 'slow') {
          remember(key, first.status, first.headers, first.body);
          return send(res, first);
        }
        const hit = STATIC.get(key) || fromDisk('/index.html', enc, 'no-cache');   // raw index.html works on its own (plain ?v= links → disk files)
        if (hit) { live.then((g) => { if (g) remember(key, g.status, g.headers, g.body); }); return send(res, hit, { 'x-front': 'copy' }); }
        const late = await live;
        return late ? send(res, late) : busy(res, path);
      }
      // 2b) 22 Dec — the app manifest and its icons (/api/pwa/…) are the same for everybody and change only with the settings,
      //     yet they waited 31 s behind a busy main thread after each deploy. Main gets 1.2 s, else the last good copy answers.
      if (req.method === 'GET' && /^\/api\/pwa\/(manifest|icon\/\d+)$/.test(path)) {
        const key = keyOf(path, encOf(req));
        const live = proxy(req, res, { capture: true, timeoutMs: 60000 });
        const first = await Promise.race([live, new Promise((r) => setTimeout(() => r('slow'), 1200))]);
        if (first && first !== 'slow') { if (first.status === 200) remember(key, first.status, first.headers, first.body); return send(res, first); }
        const hit = STATIC.get(key);
        if (hit) { live.then((g) => { if (g && g.status === 200) remember(key, g.status, g.headers, g.body); }); return send(res, hit, { 'x-front': 'copy' }); }
        const late = await live;
        if (late && late.status === 200) remember(key, late.status, late.headers, late.body);
        return late ? send(res, late) : busy(res, path);
      }
      // 3) other static files (sw.js, manifest, icons…) → main server gets 1.2 s, else the file from disk (no-cache).
      //    v3.125.870 — sw.js waited behind a busy main thread, so phones never saw new versions (13 Dec: stuck on v864).
      if (req.method === 'GET' && !path.startsWith('/api/') && /\.[a-z0-9]{2,12}$/i.test(path)) {
        const live = proxy(req, res, { capture: true, timeoutMs: 60000 });
        const first = await Promise.race([live, new Promise((r) => setTimeout(() => r('slow'), 1200))]);
        if (first && first !== 'slow') return send(res, first);
        const disk = fromDisk(path, encOf(req), 'no-cache');
        if (disk) return send(res, disk);
        const late = await live;
        return late ? send(res, late) : busy(res, path);
      }
      // 4) everything else (API, streams, POST) → passed through
      const ok = await proxy(req, res);
      if (ok === null) busy(res, path);
    } catch { busy(res, path); }
  });
  server.keepAliveTimeout = 65000; server.headersTimeout = 66000; server.requestTimeout = 0;
  server.listen(publicPort, '0.0.0.0', () => log(`front door on :${publicPort} → main :${innerPort}`));

  // Warm the copy: the page and every file it names, as soon as the main server answers.
  const ASSET_RE = /(?:src|href)="\/?((?!\/\/|https?:|data:|#|api\/)[^"]+\?(?:v|b)=[^"]+)"/g;
  const fetchInner = (p) => new Promise((resolve) => {
    const rq = http.request({ host: '127.0.0.1', port: innerPort, method: 'GET', path: p, headers: { 'accept-encoding': 'gzip', accept: p === '/' ? 'text/html' : '*/*', 'user-agent': 'front-warm' }, agent }, (ur) => {
      const chunks = []; ur.on('data', (c) => chunks.push(c)); ur.on('end', () => resolve({ status: ur.statusCode, headers: cleanHeaders(ur.headers), body: Buffer.concat(chunks) })); ur.on('error', () => resolve(null));
    });
    rq.on('error', () => resolve(null)); rq.setTimeout(60000, () => { rq.destroy(); resolve(null); }); rq.end();
  });
  const gunzip = async (buf) => { const zlib = await import('node:zlib'); try { return zlib.gunzipSync(buf).toString('utf8'); } catch { return buf.toString('utf8'); } };
  async function warm() {
    for (let i = 0; i < 60; i++) {
      const page = await fetchInner('/');
      if (page && page.status === 200) {
        remember(keyOf('/', 'gzip'), page.status, page.headers, page.body);
        const html = String(page.headers['content-encoding'] || '') === 'gzip' ? await gunzip(page.body) : page.body.toString('utf8');
        const urls = [...new Set([...html.matchAll(ASSET_RE)].map((m) => `/${m[1]}`))];
        let n = 0;
        for (const u of urls) { const g = await fetchInner(u); if (g && g.status === 200) { remember(keyOf(u, 'gzip'), g.status, g.headers, g.body); n++; } }
        log(`static copy ready — page + ${n}/${urls.length} files · ${Math.round(bytes / 1024)} KB`);
        return;
      }
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  setTimeout(() => { warm().catch(() => {}); }, 1500);
  setInterval(() => { warm().catch(() => {}); }, 30 * 60e3).unref();   // pick up a changed page after settings / branding edits
}
