/* 🎬 Month Video (v3.125.1064): the page. It gathers one month (FF from EIR, GV from EIR and GV Master, teams as in the AI Business Analyst),
   plays the film of monthVideoFilm.js live, and writes it to an MP4 in the browser (H.264 + AAC). Nothing is sent anywhere. */
window.FF = window.FF || {}; FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, S = FF.store, G = FF.gv, esc = U ? U.esc : (x) => x;
  const clean = (v) => String(v == null ? '' : v).trim(), norm = (v) => clean(v).toUpperCase().replace(/\s+/g, ' '), idn = (v) => clean(v).replace(/\.0+$/, '').toUpperCase();
  const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const CH = { ff: 'First Forward', gv: 'GV Partner' };
  /** UMESH SHARMA → Umesh Sharma; short codes (US, TO2, APS) stay as they are */
  const nice = (s) => clean(s).replace(/\s+/g, ' ').split(' ').map((w) => (/^[A-Z]{4,}$/.test(w) || (/^[A-Z]{3}$/.test(w) && /[AEIOU]/.test(w) && !/^(APS|APN|USA)$/.test(w)) ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
  const prevOf = (ym) => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
  const dim = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };

  /**
   * One month as the film needs it.
   * daily: EIR rows { ym, day, n, cls, agentId, agentName, tlName, masterId, channel } · gvRows: GV Master rows { ym, day, agentId, agentName, tlName } (one row = one tag)
   * board: { people, tls } of the analyst · ch: all | ff | gv · who: tl | all · latestYm: the newest month with data
   */
  function build({ daily, gvRows, board, ym, ch = 'all', who = 'tl', latestYm, gvId = '5845036', tvc = (c) => c }) {
    const pm = prevOf(ym), isGv = (r) => (r.masterId !== undefined ? idn(r.masterId) === idn(gvId) : r.channel === 'GV Partner'), use = ch === 'all' ? ['ff', 'gv'] : [ch];
    const tot = { ff: [], gv: [] }, prevTot = { ff: [], gv: [] }, cls = new Map(), rows = { ff: [], gv: [] };
    for (const r of daily || []) { if (r.ym !== ym && r.ym !== pm) continue; const k = isGv(r) ? 'gv' : 'ff', d = Number(r.day), n = Number(r.n) || 0; if (!use.includes(k) || !d) continue; const t = r.ym === ym ? tot : prevTot; t[k][d] = (t[k][d] || 0) + n; if (k === 'ff') rows.ff.push(r); if (r.ym === ym) { const c = tvc(r.cls) || ''; if (/^VC\s*\d/i.test(c)) { if (!cls.has(c)) cls.set(c, []); const a = cls.get(c); a[d] = (a[d] || 0) + n; } } }
    if (use.includes('gv')) for (const r of gvRows || []) if (r.ym === ym || r.ym === pm) rows.gv.push(r);
    // the running month ends on the last day that every chosen channel has
    const lastDay = (k) => Math.max(0, tot[k].length - 1), have = use.filter((k) => lastDay(k)); if (!have.length) return null;
    const open = ym >= (latestYm || ym), full = dim(ym), days = open ? Math.min(...have.map(lastDay)) : full, soFar = open && days < full;
    if (!days) return null;
    const upto = (a, n) => { let s = 0; for (let d = 1; d <= n; d++) s += a[d] || 0; return s; }, pd = soFar ? Math.min(days, dim(pm)) : dim(pm);
    const list = Array.from({ length: days }, (_, i) => use.reduce((s, k) => s + (tot[k][i + 1] || 0), 0)), split = { ff: upto(tot.ff, days), gv: upto(tot.gv, days) }, total = split.ff + split.gv, prev = upto(prevTot.ff, pd) + upto(prevTot.gv, pd);
    // who is in the race: every TL with the whole team; direct agents if asked for
    const units = new Map(), byKey = { ff: new Map(), gv: new Map() }, byTl = { ff: new Map(), gv: new Map() };
    const unit = (key, k, name, sub) => { let u = units.get(key); if (!u) units.set(key, u = { ch: k, name: nice(name), sub, per: [], before: [] }); return u; };
    for (const e of (board && board.people) || []) {
      if (!use.includes(e.ch)) continue; const t = e.team, tl = t && !t.direct && !e.direct, bare = !e.direct && (!t || t.names.has('No TL name in the sheet')); if (bare || (!tl && who === 'tl')) continue;
      const u = tl ? unit(t, e.ch, t.name, `${use.length > 1 ? `${CH[e.ch]}, ` : ''}team of ${t.agents}`) : unit(e, e.ch, e.name, `${use.length > 1 ? `${CH[e.ch]}, ` : ''}direct agent`);
      if (e.id) byKey[e.ch].set(`I${idn(e.id)}`, u); if (!byKey[e.ch].has(`N${norm(e.name)}`)) byKey[e.ch].set(`N${norm(e.name)}`, u); if (tl) for (const n of t.names.keys()) byTl[e.ch].set(norm(n), u);
    }
    for (const k of use) for (const r of rows[k]) { const u = (r.agentId && byKey[k].get(`I${idn(r.agentId)}`)) || byKey[k].get(`N${norm(r.agentName)}`) || byTl[k].get(norm(r.tlName)); const d = Number(r.day); if (!u || !d) continue; const a = r.ym === ym ? u.per : u.before; a[d] = (a[d] || 0) + (k === 'ff' ? Number(r.n) || 0 : 1); }
    const all = [...units.values()].map((u) => { const cum = [0]; for (let d = 1; d <= days; d++) cum.push(cum[d - 1] + (u.per[d] || 0)); return { name: u.name, ch: u.ch, sub: u.sub, cum, total: cum[days], last: upto(u.before, pd) }; }).filter((u) => u.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    // a TL with a team in both channels: the channel is already in the second line, so the name stays clean
    const best = list.indexOf(Math.max(...list)), monthName = MON[Number(ym.slice(5)) - 1], prevName = MON[Number(pm.slice(5)) - 1], prevShort = soFar ? `1–${pd} ${prevName}` : prevName;
    const up = prev > 0 ? all.filter((u) => u.last > 0).sort((a, b) => b.total - b.last - (a.total - a.last))[0] : null, no = (c) => Number(/\d+/.exec(c)[0]) + (c === 'VC20' ? -15.5 : 0);
    const race = new Set(); all.slice(0, 14).forEach((u) => race.add(u)); for (let d = 2; d <= days; d++) all.slice().sort((a, b) => b.cum[d] - a.cum[d]).slice(0, 10).forEach((u) => race.add(u));   // everybody who was among the first ten on any day
    return { ym, days, soFar, full, monthName, prevName: prevShort, prevShort, scope: use.length > 1 ? 'First Forward and GV Partner' : CH[ch], raceTitle: who === 'tl' ? 'The TL race' : 'TLs and direct agents', race: all.filter((u) => race.has(u)).slice(0, 24), daily: list, total, prev, split: use.length > 1 ? split : null,
      cls: [...cls].map(([c, a]) => ({ c: c.toUpperCase().replace(/\s+/g, ''), n: upto(a, days) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 8).sort((a, b) => no(a.c) - no(b.c)), best: { day: best + 1, label: `${best + 1} ${monthName}`, n: list[best] }, climb: up && up.total > up.last ? { name: up.name, cur: up.total, last: up.last } : null, matched: all.reduce((s, u) => s + u.total, 0) };
  }

  // ---------------------------------------------------------------- MP4
  const libUrl = () => new URL('libs/mp4-muxer.js?v=5.2.2', document.baseURI).href;
  const muxer = () => (window.Mp4Muxer ? Promise.resolve(window.Mp4Muxer) : new Promise((ok, no) => { const s = document.createElement('script'); s.src = libUrl(); s.onload = () => ok(window.Mp4Muxer); s.onerror = () => no(new Error('The video writer did not load. Please try again.')); document.head.append(s); }));
  const RATE = 3.8e6;
  async function pickVideo(W, H) { if (!window.VideoEncoder) return null; for (const [codec, name] of api.videoCodecs) { const c = { codec, width: W, height: H, bitrate: RATE, framerate: 30, latencyMode: 'quality', ...(name === 'avc' ? { avc: { format: 'avc' } } : {}) }; try { if ((await window.VideoEncoder.isConfigSupported(c)).supported) return { c, name }; } catch { /* next */ } } return null; }
  async function pickAudio() { if (!window.AudioEncoder) return null; for (const [codec, name] of api.audioCodecs) { const c = { codec, sampleRate: 48000, numberOfChannels: 2, bitrate: 160000 }; try { if ((await window.AudioEncoder.isConfigSupported(c)).supported) return { c, name }; } catch { /* next */ } } return null; }
  async function exportMp4(film, pcm, { onProgress, stop } = {}) {
    const { LEN, FPS } = FF.monthVideoFilm, [V, A, M] = [await pickVideo(film.W, film.H), pcm ? await pickAudio() : null, await muxer()]; if (!V) throw new Error('This browser cannot write an MP4 file. Please open this page in Google Chrome on the Mac.');
    const target = new M.ArrayBufferTarget(), mx = new M.Muxer({ target, fastStart: 'in-memory', firstTimestampBehavior: 'offset', video: { codec: V.name, width: film.W, height: film.H, frameRate: FPS }, ...(A ? { audio: { codec: A.name, numberOfChannels: 2, sampleRate: 48000 } } : {}) });
    let bad = null; const ve = new window.VideoEncoder({ output: (k, m) => mx.addVideoChunk(k, m), error: (e) => { bad = e; } }); ve.configure(V.c);
    if (A) { const ae = new window.AudioEncoder({ output: (k, m) => mx.addAudioChunk(k, m), error: (e) => { bad = e; } }); ae.configure(A.c); const L = pcm.getChannelData(0), R = pcm.numberOfChannels > 1 ? pcm.getChannelData(1) : L, step = 4800; for (let i = 0; i < L.length; i += step) { const n = Math.min(step, L.length - i), d = new Float32Array(n * 2); d.set(L.subarray(i, i + n), 0); d.set(R.subarray(i, i + n), n); const a = new window.AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / 48000) * 1e6), data: d }); ae.encode(a); a.close(); } await ae.flush(); ae.close(); }
    const cv = document.createElement('canvas'); cv.width = film.W; cv.height = film.H; const c = cv.getContext('2d', { alpha: false }), n = LEN * FPS;
    for (let i = 0; i < n; i++) {
      if (bad) throw bad; if (stop && stop()) { ve.close(); return null; }
      film.draw(c, i / FPS); const f = new window.VideoFrame(cv, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) }); ve.encode(f, { keyFrame: i % 60 === 0 }); f.close();
      while (ve.encodeQueueSize > 6) await new Promise((ok) => setTimeout(ok, 4)); if (i % 5 === 0) { if (onProgress) onProgress(i / n); await new Promise((ok) => setTimeout(ok, 0)); }
    }
    await ve.flush(); ve.close(); if (bad) throw bad; mx.finalize(); return { blob: new Blob([target.buffer], { type: 'video/mp4' }), sound: !!A };
  }

  // ---------------------------------------------------------------- the page
  const v = { ym: '', ch: 'all', who: 'tl', shape: 'wide', sound: true, t: 0, play: false, a: null, D: null, film: null, pcm: null, pcmOf: '', seq: 0, busy: false, file: null };
  try { const o = JSON.parse(localStorage.getItem('ff.monthVideo') || '{}'); ['ch', 'who', 'shape', 'sound'].forEach((k) => { if (o[k] !== undefined) v[k] = o[k]; }); } catch { /* defaults */ }
  const keep = () => { try { localStorage.setItem('ff.monthVideo', JSON.stringify({ ch: v.ch, who: v.who, shape: v.shape, sound: v.sound })); } catch { /* optional */ } };
  const CSS = `.mv{display:grid;gap:14px}.mv section.card{padding:16px 18px!important}.mv .card{margin:0;padding:16px 18px;animation:none!important;opacity:1}.mv-bar{display:flex;flex-wrap:wrap;gap:12px 18px;align-items:end}.mv-bar label,.mv-f{display:grid;gap:5px;font-size:13px;font-weight:600;color:#44506b}.mv-seg{display:inline-flex;border:1px solid var(--line,#d5dde8);border-radius:10px;overflow:hidden}.mv-seg button{border:0;background:var(--card,#fff);color:inherit;padding:9px 14px;font:inherit;font-weight:600;cursor:pointer;min-height:40px}.mv-seg button+button{border-left:1px solid var(--line,#d5dde8)}.mv-seg button[aria-pressed=true]{background:#0b1a3d;color:#fff}
.mv-stage{position:relative;background:#070d18;border-radius:14px;overflow:hidden;display:grid;place-items:center}.mv-stage canvas{display:block;width:100%;height:auto;max-height:72vh;object-fit:contain;cursor:pointer}.mv-stage.tall canvas{width:auto;height:min(76vh,860px)}.mv-stage:fullscreen canvas{max-height:100vh;width:100vw;height:100vh}.mv-big{position:absolute;inset:0;margin:auto;width:92px;height:92px;border-radius:50%;border:0;background:#ffb703;color:#0a0f18;display:grid;place-items:center;cursor:pointer;box-shadow:0 10px 34px rgba(0,0,0,.5)}.mv-big svg{width:40px;height:40px;margin-left:6px}.mv-stage.on .mv-big{display:none}.mv-stage button:focus-visible,.mv-ctl :focus-visible{outline:3px solid #2f9bff;outline-offset:2px}
.mv-ctl{display:flex;gap:12px;align-items:center;margin-top:12px;flex-wrap:wrap}.mv-ctl input[type=range]{flex:1;min-width:180px;accent-color:#d98a00;height:28px}.mv-time{font-variant-numeric:tabular-nums;font-weight:600;min-width:92px}.mv-get{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.mv-prog{flex:1;min-width:160px;height:10px;border-radius:6px;background:#e3e8f0;overflow:hidden}.mv-prog i{display:block;height:100%;width:0;background:#0a6a3c}.mv-note{margin:0;color:#44506b;font-size:14px}.dark .mv-bar label,.dark .mv-f,.dark .mv-note,[data-theme=dark] .mv-bar label,[data-theme=dark] .mv-f,[data-theme=dark] .mv-note{color:#a9b8cc}
@media (max-width:700px){.mv-big{width:60px;height:60px}.mv-big svg{width:26px;height:26px;margin-left:4px}.mv-stage canvas{max-height:none}.mv-stage.tall canvas{width:100%;height:auto}.mv-bar label,.mv-f{width:100%}.mv-seg{display:flex}.mv-seg button{flex:1;padding:9px 6px}}`;
  let fonts = null, ac = null, src = null, t0 = 0, raf = 0, root = null, cv = null, small = 1;
  const loadFonts = () => fonts || (fonts = Promise.all([['800', 'manrope-latin-800-normal'], ['600', 'manrope-latin-600-normal']].map(([w, f]) => new FontFace('MonthVideo', `url(${new URL(`fonts/${f}.woff2`, document.baseURI).href})`, { weight: w }).load().then((x) => document.fonts.add(x)).catch(() => null))));
  const $ = (q) => root && root.querySelector(q), here = () => root && root.isConnected && cv && cv.isConnected, len = () => FF.monthVideoFilm.LEN;
  function halt() { if (src) { try { src.stop(); } catch { /* ended */ } src = null; } cancelAnimationFrame(raf); v.play = false; const s = $('.mv-stage'); if (s) s.classList.remove('on'); face(); }
  function face() { const b = $('[data-mv=play]'); if (b) b.textContent = v.play ? 'Pause' : v.t > 0.05 && v.t < len() - 0.05 ? 'Continue' : 'Play'; const r = $('[data-mv=seek]'); if (r && document.activeElement !== r) r.value = v.t; else if (r && v.play) r.value = v.t; const q = $('.mv-time'); if (q) q.textContent = `0:${String(Math.floor(v.t)).padStart(2, '0')} / 0:${len()}`; }
  const show = () => { if (here() && v.film) { v.film.draw(cv.getContext('2d', { alpha: false }), v.t); face(); } };
  async function music() { const key = `${v.film.leads.map((l) => l.t).join()}|${v.film.beeps.join()}`; if (v.pcm && v.pcmOf === key) return v.pcm; if (v.job && v.jobOf === key) return v.job; v.jobOf = key; v.job = FF.monthVideoFilm.sound(v.film).catch(() => null).then((p) => { if (v.jobOf === key) { v.pcm = p; v.pcmOf = key; v.job = null; } return p; }); return v.job; }
  function go() {
    if (!v.film) return; if (v.play) { halt(); return; } if (v.t >= len() - 0.05) v.t = 0; v.play = true; $('.mv-stage').classList.add('on'); face(); const seq = v.seq;
    const live = () => !!(src && ac && ac.state === 'running'), clock = () => (live() ? ac.currentTime : performance.now() / 1000);
    // the picture starts at once; the sound joins at the right second as soon as it is ready
    if (v.sound) { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume().catch(() => {}); const id = (v.run = (v.run || 0) + 1); music().then((p) => { if (!p || !v.play || seq !== v.seq || id !== v.run || !here() || src) return; const s = ac.createBufferSource(); s.buffer = p; s.connect(ac.destination); s.start(0, v.t); src = s; }); } else v.run = (v.run || 0) + 1;
    let from = v.t, run = live(), slow = 0; t0 = clock();
    const tick = () => {
      if (!v.play) return; if (!here()) { halt(); return; } if (live() !== run) { run = !run; from = v.t; t0 = clock(); }
      v.t = Math.min(len(), from + clock() - t0); const a = performance.now(); v.film.draw(cv.getContext('2d', { alpha: false }), v.t); face();
      if (performance.now() - a > 26 && small === 1 && ++slow > 25) { small = 2 / 3; frame(); }                                   // a slow computer: a smaller picture, never a stuttering one
      if (v.t >= len()) { halt(); return; } raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  const size = (k = 1) => (v.shape === 'tall' ? [1080, 1920] : [1920, 1080]).map((n) => Math.round((n * k) / 2) * 2);
  function frame() { const [W, H] = size(small); cv.width = W; cv.height = H; v.film = FF.monthVideoFilm.create(v.D, W, H); }
  function remake() {
    halt(); v.seq++; v.file = null; v.t = 0; const el = $('.mv-main'); if (!el || !v.a) return;
    v.D = build({ daily: S.get('daily') || [], gvRows: (G && G.rows && G.rows()) || [], board: FF.aiAnalyst.boardOf(v.a), ym: v.ym, ch: v.ch, who: v.who, latestYm: v.latest, gvId: v.a.gvId, tvc: U.tvcClass });
    if (!v.D || !v.D.race.length) { v.film = null; el.innerHTML = '<div class="empty-state">There is no issuance for this choice yet. Please pick another month.</div>'; return; }
    el.innerHTML = `<div class="mv-stage ${v.shape}"><canvas role="img" aria-label="Month video of ${esc(v.D.monthName)} ${v.ym.slice(0, 4)}"></canvas><button type="button" class="mv-big" data-mv="play2" aria-label="Play the video"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 3.5v17a1 1 0 0 0 1.5.86l14-8.5a1 1 0 0 0 0-1.72l-14-8.5A1 1 0 0 0 6 3.5z"/></svg></button></div>
      <div class="mv-ctl"><button type="button" class="btn primary" data-mv="play">Play</button><input type="range" min="0" max="${len()}" step="0.05" value="0" data-mv="seek" aria-label="Position in the video"><span class="mv-time"></span><button type="button" class="btn" data-mv="sound" aria-pressed="${v.sound}">Sound: ${v.sound ? 'on' : 'off'}</button><button type="button" class="btn" data-mv="full">Full screen</button></div>`;
    cv = el.querySelector('canvas'); frame(); v.film.draw(cv.getContext('2d', { alpha: false }), 2.3); face(); getBar(); if (v.sound) setTimeout(() => { if (v.film && here()) music(); }, 600);
  }
  function getBar(state) {
    const el = $('.mv-get'); if (!el) return; const D = v.D; if (!D) { el.innerHTML = ''; return; }
    if (state === 'work') { el.innerHTML = '<b>Making the file…</b><div class="mv-prog"><i></i></div><button type="button" class="btn" data-mv="stop">Stop</button>'; return; }
    if (v.file) { const mb = (v.file.size / 1048576).toFixed(1); let can = false; try { can = !!(navigator.canShare && navigator.canShare({ files: [v.file] })); } catch { /* no */ } el.innerHTML = `<button type="button" class="btn primary" data-mv="save">Download again</button>${can ? '<button type="button" class="btn" data-mv="share">Share</button>' : ''}<p class="mv-note">${esc(v.file.name)} is ready, ${mb} MB${v.mute ? ', without sound: this browser cannot write sound. Use Google Chrome for a file with sound' : ''}.</p>`; return; }
    el.innerHTML = `<button type="button" class="btn primary" data-mv="make">Download video</button><p class="mv-note">MP4 file, ${v.shape === 'tall' ? 'for the phone screen and WhatsApp status' : 'for a meeting screen and WhatsApp groups'}. ${D.soFar ? `${esc(D.monthName)} is still running: the film ends on ${D.days} ${esc(D.monthName)}, the last day with data.` : ''}</p>`;
  }
  const save = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(v.file); a.download = v.file.name; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); };
  async function make() {
    if (v.busy) return; halt(); v.busy = true; v.stop = false; const seq = v.seq, D = v.D; getBar('work');
    try {
      const pcm = v.sound ? await music() : null, [W, H] = size(), film = FF.monthVideoFilm.create(D, W, H), r = await exportMp4(film, pcm, { onProgress: (k) => { const i = $('.mv-prog i'); if (i) i.style.width = `${Math.round(k * 100)}%`; }, stop: () => v.stop || seq !== v.seq || !root.isConnected });
      if (r) { const who = v.ch === 'all' ? '' : `${v.ch.toUpperCase()} `; v.file = new File([r.blob], `${who}Month Video ${D.monthName} ${v.ym.slice(0, 4)}${v.shape === 'tall' ? ' phone' : ''}.mp4`, { type: 'video/mp4' }); v.mute = v.sound && !r.sound; save(); }
    } catch (e) { U.toast(/browser|again/i.test(String(e && e.message)) ? e.message : 'The file could not be made. Please try again.', 'warn'); } finally { v.busy = false; if (root && root.isConnected) getBar(); }
  }
  const segs = (key, items) => `<div class="mv-seg" role="group">${items.map(([k, t]) => `<button type="button" data-mvset="${key}:${k}" aria-pressed="${v[key] === k}">${t}</button>`).join('')}</div>`;
  function bar() {
    const el = $('.mv-bar'); if (!el) return; el.innerHTML = `<label>Month<select class="input" data-mv="month">${v.months.map((m) => `<option value="${m}" ${m === v.ym ? 'selected' : ''}>${MON[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}</option>`).join('')}</select></label>
      <div class="mv-f">Channel${segs('ch', [['all', 'Both'], ['ff', 'First Forward'], ['gv', 'GV Partner']])}</div><div class="mv-f">In the race${segs('who', [['tl', 'TLs'], ['all', 'TLs and direct agents']])}</div><div class="mv-f">Shape${segs('shape', [['wide', 'Wide'], ['tall', 'Phone']])}</div>`;
  }
  async function month(ym) { v.seq++; const seq = v.seq; halt(); v.ym = ym; v.film = null; bar(); const el = $('.mv-main'), g = $('.mv-get'); if (g) g.innerHTML = ''; el.innerHTML = U.spinner('Reading the month…'); try { const a = await FF.aiAnalyst.analyse(ym, 'all'); await loadFonts(); if (seq !== v.seq || !root.isConnected) return; v.a = a; remake(); } catch (e) { if (seq === v.seq && root.isConnected) el.innerHTML = U.errorBox(e); } }
  async function render(el) {
    root = el; if (!document.getElementById('mv-style')) { const s = document.createElement('style'); s.id = 'mv-style'; s.textContent = CSS; document.head.append(s); }
    el.innerHTML = `<div class="mv"><section class="card"><div class="mv-bar"></div></section><section class="card"><div class="mv-main">${U.spinner('Reading the month…')}</div></section><section class="card"><div class="mv-get"></div></section></div>`;
    el.onclick = (e) => {
      const s = e.target.closest('[data-mvset]'); if (s) { const [k, x] = s.dataset.mvset.split(':'); if (v[k] !== x) { v[k] = x; keep(); bar(); if (v.a) remake(); } return; }
      if (e.target === cv) { go(); return; } const b = e.target.closest('[data-mv]'); if (!b) return; const a = b.dataset.mv;
      if (a === 'play' || a === 'play2') go(); else if (a === 'make') make(); else if (a === 'save') save(); else if (a === 'stop') v.stop = true; else if (a === 'share') navigator.share({ files: [v.file], title: v.file.name }).catch(() => {}); else if (a === 'full') { const st = $('.mv-stage'); if (st.requestFullscreen) st.requestFullscreen().catch(() => {}); }
      else if (a === 'sound') { v.sound = !v.sound; keep(); b.setAttribute('aria-pressed', v.sound); b.textContent = `Sound: ${v.sound ? 'on' : 'off'}`; v.file = null; getBar(); if (v.play) { halt(); go(); } }
    };
    el.oninput = (e) => { if (e.target.dataset.mv === 'seek') { const was = v.play, to = Number(e.target.value); halt(); v.t = to; $('.mv-stage').classList.add('on'); show(); if (was) go(); } }; el.onchange = (e) => { if (e.target.dataset.mv === 'month') month(e.target.value); };
    try {
      if (!v.months || !v.a) { const a = await FF.aiAnalyst.analyse('', 'all'); if (!el.isConnected) return; if (a.empty) { $('.mv-main').innerHTML = '<div class="empty-state">No issuance data yet.</div>'; return; } v.months = a.months.slice().reverse(); v.latest = v.months[0]; v.a = a; }
      if (!v.ym) { const d = v.a.latest; v.ym = d && d.getDate() < 5 && v.months[1] ? v.months[1] : v.latest; }               // the first days of a month: the last full month
      await month(v.ym);
    } catch (e) { if (el.isConnected) $('.mv-main').innerHTML = U.errorBox(e); }
  }
  const api = FF.monthVideo = { build, nice, exportMp4, state: v, videoCodecs: [['avc1.640028', 'avc'], ['avc1.4d0028', 'avc'], ['avc1.42e028', 'avc']], audioCodecs: [['mp4a.40.2', 'aac']] };
  FF.pages.monthVideo = { title: 'Month Video', render };
})(window.FF);
