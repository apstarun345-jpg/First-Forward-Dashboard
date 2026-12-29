/* 🎬 Month Video, the film itself (v3.125.1064): 30 seconds, drawn on a canvas. Night drive → TL race → toll gate → two highlights → sunrise.
   draw(ctx, t) is a pure function of the time, so the player, a jump and the MP4 all show the same picture. Sound is made here too (no files). */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const LEN = 30, FPS = 30, CUT = [4, 18, 23, 27];                       // scene cuts, on the beat (120 a minute)
  const INK = '#070d18', AMBER = '#ffb703', WHITE = '#f6f8fb', SIGN = '#0a6a3c', MUTE = '#9db0c8', LIT = '#ffd98a', RED = '#ff4a3a', GOOD = '#3ddc84';
  const PAINT = ['#ffb703', '#2f9bff', '#2fc56d', '#ff6b35', '#19c3c0', '#e9eef5', '#b7d334', '#ff4a3a', '#7cc6ff', '#c99a4b', '#6fe0b0', '#ffd98a', '#4f7dff', '#f08a4b'];
  const CLS = { VC4: '#2f7bff', VC20: '#14a098', VC5: '#2fb35f', VC6: '#c99a1b', VC7: '#ee6a24', VC12: '#ec4899', VC15: '#1593cf', VC16: '#e23b3b' };
  const KIND = ['truck', 'car', 'bus', 'suv', 'van', 'truck', 'car', 'suv'];
  const CAR = { VC4: ['car', 2], VC20: ['van', 2], VC5: ['truck', 2], VC6: ['truck', 3], VC7: ['bus', 2], VC12: ['truck', 4], VC15: ['truck', 4], VC16: ['truck', 5] };
  const lim = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, k) => a + (b - a) * k, seg = (t, a, b) => lim((t - a) / (b - a));
  const out3 = (k) => 1 - (1 - k) ** 3, io = (k) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2), in3 = (k) => k ** 3;
  const back = (k) => { const c = 1.6; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
  const rnd = (n) => { const x = Math.sin(n * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
  const num = (n) => Math.round(n).toLocaleString('en-IN');
  const tint = (hex, k) => { const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).map((v) => Math.round(k > 0 ? mix(v, 255, k) : v * (1 + k))); return `rgb(${c.join(',')})`; };
  const alpha = (hex, a) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;
  const F = (size, w = 800) => `${w} ${size}px MonthVideo, Manrope, Inter, system-ui, sans-serif`;

  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  function text(c, s, x, y, size, { color = WHITE, w = 800, align = 'left', max = 0 } = {}) {
    let z = size; c.font = F(z, w); if (max) { const m = c.measureText(s).width; if (m > max) { z = Math.max(size * 0.62, (size * max) / m); c.font = F(z, w); while (s.length > 4 && c.measureText(s).width > max * 1.03) s = `${s.replace(/…$/, '').slice(0, -1).trimEnd()}…`; } }
    c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillStyle = color; c.fillText(s, x, y); return c.measureText(s).width;
  }
  /** a number whose digits keep their place while it runs */
  function digits(c, s, x, y, size, { color = WHITE, align = 'left' } = {}) {
    c.font = F(size); c.textBaseline = 'alphabetic'; c.fillStyle = color; const d = c.measureText('0').width * 0.97, sep = c.measureText(',').width * 1.15, ws = [...s].map((k) => (/\d/.test(k) ? d : /,/.test(k) ? sep : c.measureText(k).width)), all = ws.reduce((a, b) => a + b, 0);
    let at = align === 'right' ? x - all : align === 'center' ? x - all / 2 : x; c.textAlign = 'center'; [...s].forEach((k, i) => { c.fillText(k, at + ws[i] / 2, y); at += ws[i]; }); return all;
  }
  /** an odometer: the last wheels roll, and stop on the true number */
  function odometer(c, value, x, y, size, { places = 6, color = WHITE, plate = '#0c1523', align = 'center' } = {}) {
    const cw = size * 0.74, ch = size * 1.24, gap = size * 0.07, n = places, groups = (i) => { const r = n - 1 - i; return r === 3 || (r > 3 && (r - 3) % 2 === 0); };
    let w = 0; for (let i = 0; i < n; i++) w += cw + gap + (groups(i) && i < n - 1 ? size * 0.16 : 0); w -= gap;
    let at = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x; const top = y - ch / 2;
    for (let i = 0; i < n; i++) {
      const p = 10 ** (n - 1 - i), raw = value / p, whole = Math.floor(raw + 1e-9), low = (value % p) / p, roll = p === 1 ? raw - whole : low > 0.9 ? (low - 0.9) * 10 : 0, a = whole % 10, dim = value < p && p > 1;
      const g = c.createLinearGradient(0, top, 0, top + ch); g.addColorStop(0, '#05090f'); g.addColorStop(0.5, plate); g.addColorStop(1, '#05090f'); c.fillStyle = g; rr(c, at, top, cw, ch, size * 0.1); c.fill();
      c.save(); rr(c, at, top, cw, ch, size * 0.1); c.clip(); c.globalAlpha *= dim ? 0.22 : 1; const by = y + size * 0.36, sh = ch * roll;
      text(c, String(a), at + cw / 2, by - sh, size, { color, align: 'center' }); if (roll > 0.001) text(c, String((a + 1) % 10), at + cw / 2, by - sh + ch, size, { color, align: 'center' });
      c.restore(); c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(at, y - 1, cw, 2);
      at += cw + gap + (groups(i) && i < n - 1 ? size * 0.16 : 0);
    }
    return w;
  }
  function glow(c, x, y, r, color, a) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, alpha(color, a)); g.addColorStop(1, alpha(color, 0)); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }

  /** the brand mark of the site: white A, yellow arrow */
  function mark(c, x, y, s) {
    c.save(); c.translate(x, y); c.scale(s / 192, s / 192); c.fillStyle = '#111214'; rr(c, 0, 0, 192, 192, 40); c.fill(); c.fillStyle = '#ffff00'; c.beginPath(); c.arc(69, 51, 10, 0, 7); c.fill();
    c.fillStyle = '#fff'; c.fill(new Path2D('M37 137 59 73h22l23 64H84l-4-14H58l-4 14Zm26-30h12l-6-21Z')); c.fillStyle = '#ffff00'; c.fill(new Path2D('m116 73 43 32-43 32Z')); c.restore();
  }
  function brand(c, x, y, size, align = 'left') {
    c.font = F(size); const a = c.measureText('Apna').width, b = c.measureText('Payment').width, m = size * 1.35, w = m + size * 0.35 + a + b; let at = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    mark(c, at, y - size * 1.02, m); at += m + size * 0.35; text(c, 'Apna', at, y, size, {}); text(c, 'Payment', at + a, y, size, { color: AMBER }); return w;
  }

  // ---------------------------------------------------------------- vehicles (side view, driving to the right; x = nose, y = road)
  const LONG = { car: 128, suv: 128, van: 150, bus: 196, truck: 190 };
  function wheel(c, x, y, r, a) {
    c.fillStyle = '#0a0d12'; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.fillStyle = '#c3ccd8'; c.beginPath(); c.arc(x, y, r * 0.56, 0, 7); c.fill();
    c.strokeStyle = '#4a5566'; c.lineWidth = r * 0.17; c.beginPath(); for (let i = 0; i < 3; i++) { const k = a + (i * Math.PI) / 3; c.moveTo(x - Math.cos(k) * r * 0.5, y - Math.sin(k) * r * 0.5); c.lineTo(x + Math.cos(k) * r * 0.5, y + Math.sin(k) * r * 0.5); } c.stroke();
    c.fillStyle = '#1b222d'; c.beginPath(); c.arc(x, y, r * 0.16, 0, 7); c.fill();
  }
  const longOf = (kind, ax = 2) => (kind === 'truck' ? LONG.truck + Math.max(0, ax - 3) * 34 : LONG[kind]);
  function vehicle(c, kind, color, x, y, s, turn, { ax = 3, beam = 1 } = {}) {
    const L = longOf(kind, ax); c.save(); c.translate(x, y); c.scale(s, s);
    if (beam) { const g = c.createLinearGradient(0, 0, 190, 0); g.addColorStop(0, `rgba(255,236,180,${0.5 * beam})`); g.addColorStop(1, 'rgba(255,236,180,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(-4, -24); c.lineTo(190, -40); c.lineTo(190, 6); c.lineTo(-4, -14); c.fill(); }
    c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.ellipse(-L / 2, 1, L / 2 + 5, 5, 0, 0, 7); c.fill();
    const hi = tint(color, 0.35), lo = tint(color, -0.38), body = (top, bot) => { const g = c.createLinearGradient(0, top, 0, bot); g.addColorStop(0, hi); g.addColorStop(0.35, color); g.addColorStop(1, lo); return g; };
    const glass = '#16263a', shine = 'rgba(190,225,255,.32)', R = kind === 'car' ? 12.5 : kind === 'suv' ? 14 : 14.5;
    let wh = [];
    if (kind === 'car' || kind === 'suv') {
      const h = kind === 'suv' ? 58 : 46; c.fillStyle = body(-h, -9);
      c.beginPath(); c.moveTo(-L + 3, -10); c.lineTo(-L, -28); c.quadraticCurveTo(-L + 1, -34, -L + 9, -35);
      if (kind === 'car') { c.lineTo(-L + 24, -36); c.quadraticCurveTo(-L + 42, -h, -L + 58, -h); c.lineTo(-58, -h); c.quadraticCurveTo(-48, -h, -33, -32); } else { c.lineTo(-L + 10, -h + 5); c.quadraticCurveTo(-L + 12, -h, -L + 20, -h); c.lineTo(-54, -h); c.quadraticCurveTo(-46, -h, -36, -36); }
      c.quadraticCurveTo(-7, -30, -2, -22); c.lineTo(0, -10); c.closePath(); c.fill();
      c.fillStyle = glass; c.beginPath(); if (kind === 'car') { c.moveTo(-L + 34, -34); c.quadraticCurveTo(-L + 46, -h + 5, -L + 59, -h + 5); c.lineTo(-59, -h + 5); c.quadraticCurveTo(-52, -h + 5, -42, -33); } else { c.moveTo(-L + 16, -36); c.lineTo(-L + 18, -h + 6); c.lineTo(-56, -h + 6); c.quadraticCurveTo(-50, -h + 6, -44, -36); } c.closePath(); c.fill();
      c.fillStyle = color; c.fillRect(-L + (kind === 'car' ? 60 : 50), -h + 4, 4, h - 34); if (kind === 'suv') c.fillRect(-L + 24, -h + 4, 4, h - 38);
      c.fillStyle = shine; c.beginPath(); c.moveTo(-62, -h + 7); c.lineTo(-57, -h + 7); c.lineTo(-47, -35); c.lineTo(-54, -35); c.fill(); wh = [-L + 25, -26];
    } else if (kind === 'van') {
      c.fillStyle = body(-66, -9); c.beginPath(); c.moveTo(-L, -10); c.lineTo(-L, -60); c.quadraticCurveTo(-L, -66, -L + 7, -66); c.lineTo(-50, -66); c.quadraticCurveTo(-36, -66, -22, -38); c.quadraticCurveTo(-3, -34, -1, -24); c.lineTo(0, -10); c.closePath(); c.fill();
      c.fillStyle = glass; c.beginPath(); c.moveTo(-58, -58); c.lineTo(-47, -58); c.quadraticCurveTo(-40, -56, -31, -38); c.lineTo(-58, -38); c.closePath(); c.fill(); c.fillStyle = shine; c.beginPath(); c.moveTo(-50, -56); c.lineTo(-46, -56); c.lineTo(-36, -40); c.lineTo(-42, -40); c.fill();
      c.fillStyle = 'rgba(255,255,255,.25)'; c.fillRect(-L + 10, -34, 74, 5); wh = [-L + 28, -27];
    } else if (kind === 'bus') {
      c.fillStyle = body(-76, -9); c.beginPath(); c.moveTo(-L, -10); c.lineTo(-L, -68); c.quadraticCurveTo(-L, -76, -L + 9, -76); c.lineTo(-14, -76); c.quadraticCurveTo(-3, -76, -1, -56); c.lineTo(0, -10); c.closePath(); c.fill();
      c.fillStyle = glass; for (let i = 0; i < 5; i++) { rr(c, -L + 12 + i * 31, -66, 26, 24, 4); c.fill(); } c.beginPath(); c.moveTo(-24, -66); c.lineTo(-11, -66); c.quadraticCurveTo(-6, -60, -5, -36); c.lineTo(-24, -36); c.closePath(); c.fill();
      c.fillStyle = LIT; c.globalAlpha *= 0.35; for (let i = 0; i < 5; i++) if (i !== 2) { rr(c, -L + 12 + i * 31, -66, 26, 24, 4); c.fill(); } c.globalAlpha /= 0.35; c.fillStyle = 'rgba(255,255,255,.75)'; c.fillRect(-L, -31, L - 1, 4); wh = [-L + 34, -34];
    } else {
      c.fillStyle = '#222b38'; c.fillRect(-L, -20, L - 20, 8); const g = c.createLinearGradient(0, -80, 0, -20); g.addColorStop(0, hi); g.addColorStop(0.2, color); g.addColorStop(1, lo); c.fillStyle = g; rr(c, -L, -80, L - 58, 60, 4); c.fill();
      c.strokeStyle = 'rgba(0,0,0,.16)'; c.lineWidth = 2; c.beginPath(); for (let i = 1; i * 17 < L - 62; i++) { c.moveTo(-L + i * 17, -77); c.lineTo(-L + i * 17, -23); } c.stroke();
      c.fillStyle = '#e8edf4'; c.beginPath(); c.moveTo(-53, -12); c.lineTo(-53, -62); c.quadraticCurveTo(-53, -67, -47, -67); c.lineTo(-20, -67); c.quadraticCurveTo(-12, -66, -4, -38); c.lineTo(0, -34); c.lineTo(0, -12); c.closePath(); c.fill(); c.fillStyle = color; c.fillRect(-53, -30, 53, 7);
      c.fillStyle = glass; c.beginPath(); c.moveTo(-36, -60); c.lineTo(-21, -60); c.quadraticCurveTo(-16, -58, -10, -39); c.lineTo(-36, -39); c.closePath(); c.fill(); wh = [-24]; const n = Math.max(1, ax - 1); for (let i = 0; i < n; i++) wh.push(-L + 24 + i * (n > 2 && i >= 2 ? 34 : 33) );
    }
    c.fillStyle = '#fff6d8'; rr(c, -7, -25, 7, 8, 3); c.fill(); c.fillStyle = RED; rr(c, -L, -29, 4, 9, 2); c.fill();
    wh.forEach((wx) => { c.fillStyle = '#0a0d12'; c.beginPath(); c.arc(wx, -R + 1, R + 2.5, Math.PI, 0); c.fill(); wheel(c, wx, -R + 1, R, turn / R); }); c.restore();
  }

  /**
   * D = { title, ym, monthName, prevName, days, first, scope, race: [{ name, ch, cum: [0…days], last, total }], daily: [n × days], total, prev, split: { ff, gv },
   *       cls: [{ c, n }], best: { day, label, n }, climb: { name, cur, last } | null, soFar }
   */
  function create(D, W, H) {
    const P = H > W, U = Math.min(W, H) / 1080, N = Math.min(P ? 10 : 8, Math.max(1, D.race.length)), days = D.days;
    const paint = new Map(D.race.map((r, i) => [r, { color: PAINT[i % PAINT.length], kind: KIND[i % KIND.length] }]));
    const R0 = 5, R1 = 16.7;                                              // the race runs from … to …
    const dayAt = (t) => days * (() => { const k = seg(t, R0, R1); return k < 0.04 ? (k * k) / 0.08 : k - 0.02; })() / 0.98;
    const valAt = (r, p) => { const i = Math.min(days, Math.floor(p)), k = Math.min(1, p - i); return i >= days ? r.cum[days] : mix(r.cum[i], r.cum[i + 1], k); };
    // the order at every step of the race, once; then softened over half a second → overtaking is a movement, not a jump
    const STEP = 20, ranks = []; for (let i = 0; i <= (R1 - R0 + 1) * STEP; i++) { const p = dayAt(R0 + i / STEP), o = D.race.map((r, j) => [valAt(r, p), j]).sort((a, b) => b[0] - a[0] || a[1] - b[1]), at = []; o.forEach(([, j], k) => { at[j] = k; }); ranks.push(at); }
    const placeOf = (j, t) => { let s = 0, w = 0; for (let k = 0; k <= 10; k++) { const i = lim(Math.round((t - R0) * STEP) - k + 2, 0, ranks.length - 1), g = Math.sin(((k + 0.5) / 11) * Math.PI); s += ranks[i][j] * g; w += g; } return s / w; };
    // who takes the lead, and when (not in the first days, and not twice in a row)
    const leads = []; { let was = -1, last = -9; for (let i = 0; i < ranks.length; i++) { const t = R0 + i / STEP, j = ranks[i].indexOf(0); if (dayAt(t) < Math.min(3, days * 0.12)) { was = j; continue; } if (j !== was) { if (t - last > 2.1 && t < R1 - 0.6) { leads.push({ t, j }); last = t; } was = j; } } }
    const cumAll = [0]; D.daily.forEach((n) => cumAll.push(cumAll[cumAll.length - 1] + n)); const totalAt = (p) => { const i = Math.min(days, Math.floor(p)); return i >= days ? cumAll[days] : mix(cumAll[i], cumAll[i + 1], p - i); };
    const places = Math.max(4, String(Math.round(Math.max(D.total, 1))).length), topDay = Math.max(1, ...D.daily);

    // ---- still layers, drawn once
    const layer = (w, h, f) => { const k = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }); f(k.getContext('2d')); return k; };
    const hz = Math.round(H * (P ? 0.47 : 0.5));
    const sky = (dawn) => layer(W, H, (c) => {
      const g = c.createLinearGradient(0, 0, 0, hz); (dawn ? [[0, '#0d2747'], [0.45, '#2c6a8c'], [0.78, '#f0a04b'], [1, '#ffd98a']] : [[0, '#04070e'], [0.6, '#0a1a2e'], [1, '#17405a']]).forEach(([a, b]) => g.addColorStop(a, b)); c.fillStyle = g; c.fillRect(0, 0, W, hz + 2);
      if (!dawn) for (let i = 0; i < 170; i++) { c.fillStyle = `rgba(220,235,255,${0.15 + rnd(i) * 0.6})`; const s = 1 + rnd(i + 900) * 2.2 * U; c.fillRect(rnd(i + 300) * W, rnd(i + 600) ** 1.4 * hz * 0.85, s, s); }
      [[0.13, dawn ? '#28506b' : '#0c2033', 5, 1], [0.075, dawn ? '#17384f' : '#081624', 9, 2]].forEach(([h, col, f, n]) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, hz + 2); for (let x = 0; x <= W; x += 6) c.lineTo(x, hz - H * h * (0.45 + 0.3 * Math.sin((x / W) * f + n * 2) + 0.25 * Math.sin((x / W) * f * 2.7 + n))); c.lineTo(W, hz + 2); c.fill(); });
      if (!dawn) for (let i = 0; i < 90; i++) { c.fillStyle = alpha(rnd(i + 5) > 0.3 ? LIT : '#8fd0ff', 0.25 + rnd(i + 44) * 0.6); c.fillRect(rnd(i + 70) * W, hz - rnd(i + 130) ** 2 * H * 0.045 - 3, 3 * U, 3 * U); }
      const e = c.createLinearGradient(0, hz, 0, H); e.addColorStop(0, dawn ? '#2d4a45' : '#0a1822'); e.addColorStop(1, dawn ? '#0f211e' : '#04090e'); c.fillStyle = e; c.fillRect(0, hz, W, H - hz);
    });
    const night = sky(false), morning = sky(true);
    const vig = layer(W, H, (c) => { const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.hypot(W, H) * 0.56); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)'); c.fillStyle = g; c.fillRect(0, 0, W, H); });
    const board = layer(W, H, (c) => { const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0a1526'); g.addColorStop(1, '#060b14'); c.fillStyle = g; c.fillRect(0, 0, W, H); });

    // ---------------------------------------------------------------- the road ahead (scenes 1 and 5)
    const FL = H * 0.62, CAM = 1.5, RW = P ? 4.4 : 7.2, px = (x, z) => W / 2 + (x * FL) / z, py = (y, z) => hz + ((CAM - y) * FL) / z;
    function road(c, dist, dawn, speed) {
      c.drawImage(dawn ? morning : night, 0, 0);
      if (dawn) { const sy = hz - H * 0.05 * dawn; glow(c, W / 2, sy, H * 0.55, '#ffd98a', 0.55); c.fillStyle = '#fff4d0'; c.save(); c.beginPath(); c.rect(0, 0, W, hz - H * 0.03); c.clip(); c.beginPath(); c.arc(W / 2, sy, 74 * U, 0, 7); c.fill(); c.restore(); } else glow(c, W / 2, hz, W * 0.42, '#2a86a8', 0.28);
      const near = 0.9, g = c.createLinearGradient(0, hz, 0, H); g.addColorStop(0, dawn ? '#3a4652' : '#121b28'); g.addColorStop(1, dawn ? '#1b232d' : '#1a2230'); c.fillStyle = g; c.beginPath(); c.moveTo(px(-RW, 400), py(0, 400)); c.lineTo(px(RW, 400), py(0, 400)); c.lineTo(px(RW, near), py(0, near)); c.lineTo(px(-RW, near), py(0, near)); c.fill();
      const quad = (x0, x1, z0, z1, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(px(x0, z0), py(0, z0)); c.lineTo(px(x1, z0), py(0, z0)); c.lineTo(px(x1, z1), py(0, z1)); c.lineTo(px(x0, z1), py(0, z1)); c.fill(); };
      quad(-RW + 0.35, -RW + 0.55, near, 300, AMBER); quad(RW - 0.55, RW - 0.35, near, 300, AMBER);
      const lanes = P ? [-1.45, 1.45] : [-2.4, 2.4], gap = 9; for (let i = 26; i >= 0; i--) { const z = i * gap - (dist % gap) + near; const a = Math.max(near, z), b = z + 3.6 + speed * 1.5; if (b <= near) continue; lanes.forEach((x) => quad(x - 0.09, x + 0.09, a, b, `rgba(246,248,251,${lim(1.1 - z / 190)})`)); }
      for (let i = 13; i >= 0; i--) {                                                // lamps on both sides
        const z = i * 17 - (dist % 17) + 1.2; if (z < 1.3) continue; [-1, 1].forEach((sd) => { const x = sd * (RW + 1), y0 = py(0, z), y1 = py(6.2, z), X = px(x, z), X2 = px(x - sd * 1.6, z), w = Math.max(1, (0.09 * FL) / z);
          c.strokeStyle = dawn ? '#3c4a55' : '#33465a'; c.lineWidth = w; c.beginPath(); c.moveTo(X, y0); c.lineTo(X, y1); c.lineTo(X2, y1); c.stroke(); if (!dawn) { c.globalCompositeOperation = 'lighter'; glow(c, X2, y1, Math.min(H * 0.35, (2.6 * FL) / z), LIT, 0.55); c.globalCompositeOperation = 'source-over'; c.fillStyle = '#fff3cf'; c.fillRect(X2 - w * 2, y1, w * 4, Math.max(2, w)); } });
      }
      for (let i = 34; i >= 0; i--) { const z = i * 4.5 - (dist % 4.5) + 1.1; if (z < 1.2) continue; [-1, 1].forEach((sd) => { const s = (0.13 * FL) / z; c.fillStyle = sd < 0 ? alpha(AMBER, lim(1.2 - z / 120)) : `rgba(255,255,255,${lim(1.1 - z / 120)})`; c.fillRect(px(sd * (RW + 0.35), z) - s / 2, py(0.65, z), s, s * 1.2); }); }
      if (speed > 0.01) { c.save(); c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 46; i++) { const a = rnd(i + 20) * 6.283, r0 = ((rnd(i + 80) + dist * 0.035) % 1), r = 60 * U + r0 ** 2 * Math.hypot(W, H) * 0.6, l = (20 + 190 * r0 * speed) * U; c.strokeStyle = alpha(i % 3 ? '#8fd0ff' : LIT, 0.3 * r0 * speed); c.lineWidth = (1 + 2.5 * r0) * U; c.beginPath(); c.moveTo(W / 2 + Math.cos(a) * r, hz + Math.sin(a) * r); c.lineTo(W / 2 + Math.cos(a) * (r + l), hz + Math.sin(a) * (r + l)); c.stroke(); } c.restore(); }
    }
    /** a green road sign */
    function plate(c, x, y, w, h, s = 1) { c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 40 * U * s; c.shadowOffsetY = 14 * U * s; const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#0d7e48'); g.addColorStop(1, '#075030'); c.fillStyle = g; rr(c, x, y, w, h, 26 * U * s); c.fill(); c.restore(); c.strokeStyle = WHITE; c.lineWidth = 6 * U * s; rr(c, x + 13 * U * s, y + 13 * U * s, w - 26 * U * s, h - 26 * U * s, 17 * U * s); c.stroke(); }

    function scene1(c, t) {
      const z = t < 1.3 ? mix(120, 8.4, out3(t / 1.3)) : t < 3.25 ? mix(8.4, 6.9, (t - 1.3) / 1.95) : mix(6.9, 0.35, in3((t - 3.25) / 0.75)), sp = t < 1.3 ? 1 - t / 1.6 : t < 3.2 ? 0.16 : seg(t, 3.2, 3.9), dist = t < 1.3 ? 118 * out3(t / 1.3) : t < 3.25 ? 118 + (t - 1.3) * 9 : 135.5 + 60 * in3((t - 3.25) / 0.75);
      road(c, dist, 0, sp);
      if (z > 0.5) {
        const s = FL / z, bw = (P ? 6.3 : 10.6) * s, bh = (P ? 3.5 : 3.7) * s, cx = W / 2, top = hz - (P ? 4.6 : 4.35) * s, k = s / (FL / 7), pole = RW + 0.7;
        c.strokeStyle = '#8492a3'; c.lineCap = 'round'; c.lineWidth = 0.24 * s; c.beginPath(); c.moveTo(px(-pole, z), py(0, z)); c.lineTo(px(-pole, z), top + bh * 0.3); c.lineTo(px(pole, z), top + bh * 0.3); c.lineTo(px(pole, z), py(0, z)); c.stroke(); c.lineCap = 'butt';
        const X = cx - bw / 2; plate(c, X, top, bw, bh, k);
        c.save(); c.beginPath(); c.rect(X, top, bw, bh); c.clip(); const q = s / FL * 7, f = (n) => n * U * q; const [m, y] = [D.monthName.toUpperCase(), D.ym.slice(0, 4)];
        if (P) { brand(c, cx, top + bh * 0.235, f(40), 'center'); text(c, m, cx, top + bh * 0.56, f(124), { align: 'center', max: bw * 0.86 }); text(c, y, cx, top + bh * 0.78, f(84), { align: 'center', color: LIT }); text(c, D.scope, cx, top + bh * 0.9, f(33), { align: 'center', w: 600, max: bw * 0.84 }); }
        else { brand(c, cx, top + bh * 0.24, f(44), 'center'); text(c, `${m} ${y}`, cx, top + bh * 0.62, f(148), { align: 'center', max: bw * 0.88 }); text(c, D.scope, cx, top + bh * 0.83, f(48), { align: 'center', w: 600, color: LIT, max: bw * 0.86 }); }
        const gl = seg(t, 1.35, 2.25); if (gl > 0 && gl < 1) { const x = X + bw * mix(-0.2, 1.2, gl), g = c.createLinearGradient(x - 90 * U, 0, x + 90 * U, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,.32)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x - 60 * U, top); c.lineTo(x + 130 * U, top); c.lineTo(x + 40 * U, top + bh); c.lineTo(x - 150 * U, top + bh); c.fill(); } c.restore();
        [-1, 1].forEach((sd) => { const lx = px(sd * (P ? 1.45 : 3.4), z), ly = top + bh + 0.55 * s, r = 0.36 * s; c.fillStyle = '#0b1019'; rr(c, lx - r * 1.3, ly - r * 1.3, r * 2.6, r * 2.6, r * 0.4); c.fill(); c.strokeStyle = GOOD; c.lineWidth = r * 0.34; c.beginPath(); c.moveTo(lx, ly - r * 0.75); c.lineTo(lx, ly + r * 0.7); c.moveTo(lx - r * 0.6, ly + r * 0.1); c.lineTo(lx, ly + r * 0.72); c.lineTo(lx + r * 0.6, ly + r * 0.1); c.stroke(); });
        const b = seg(t, 3.0, 3.5); if (b > 0 && t < 3.95) { c.save(); c.globalCompositeOperation = 'lighter'; const by = top + bh, g = c.createLinearGradient(0, by, 0, H); g.addColorStop(0, `rgba(61,220,132,${0.42 * b})`); g.addColorStop(1, 'rgba(61,220,132,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(cx - 0.5 * s, by); c.lineTo(cx + 0.5 * s, by); c.lineTo(cx + W * 0.42, H); c.lineTo(cx - W * 0.42, H); c.fill(); c.restore(); }
      }
      const f0 = 1 - seg(t, 0, 0.5); if (f0) { c.fillStyle = `rgba(4,7,14,${f0})`; c.fillRect(0, 0, W, H); }
    }

    // ---------------------------------------------------------------- the race
    const G2 = P ? { top: 372, bot: 1452, left: 44, name: 330, sky: [1524, 1838], end: 62 } : { top: 226, bot: 838, left: 60, name: 420, sky: [882, 1046], end: 76 };
    const tx0 = (G2.left + G2.name + 74) * U, laneH = ((G2.bot - G2.top) * U) / N, vs = Math.min(P ? 0.8 : 0.82, (laneH * 0.78) / 82), tx1 = W - (G2.end + (P ? 104 : 130)) * U;
    function skyline(c, p, t, y0, y1, hot) {
      const n = days, x0 = G2.left * U, w = (W - 2 * x0) / n, hh = y1 - y0 - 26 * U; c.fillStyle = 'rgba(255,255,255,.12)'; c.fillRect(x0, y1 - 24 * U, W - 2 * x0, 2 * U);
      for (let i = 0; i < n; i++) {
        const k = lim(p - i), v = D.daily[i] / topDay, h = hh * v * back(lim(k * 1.4)), x = x0 + i * w + w * 0.11, bw = w * 0.78, y = y1 - 24 * U - h, on = hot === i;
        if (h > 0.5) { c.fillStyle = on ? AMBER : k < 1 ? '#3d7ea6' : '#1c3a54'; c.fillRect(x, y, bw, h); const q = Math.max(5 * U, bw / (P ? 3 : 5)), cols = Math.floor(bw / q); c.fillStyle = on ? 'rgba(90,50,0,.45)' : k < 1 ? 'rgba(255,246,216,.95)' : 'rgba(255,217,138,.62)'; for (let a = 0; a * q * 1.35 < h - q * 1.6; a++) for (let b = 0; b < cols; b++) if (rnd(i * 91 + a * 7 + b * 3) > 0.42) c.fillRect(x + b * q + (bw - cols * q) / 2 + q * 0.24, y + q * 0.8 + a * q * 1.35, q * 0.5, q * 0.62); }
        if (!P || i % 5 === 0 || i === n - 1) text(c, String(i + 1), x + bw / 2, y1, (P ? 21 : 18) * U, { w: 600, align: 'center', color: on ? AMBER : p > i ? '#c9d6e6' : '#55677e' });
      }
    }
    function scene2(c, t) {
      const p = dayAt(t), day = lim(Math.ceil(p - 1e-6), 1, days), go = t - R0, inn = (d) => out3(seg(t, 4 + d, 4.55 + d)); c.drawImage(board, 0, 0);
      const vals = D.race.map((r) => valAt(r, p)), lead = Math.max(1, ...vals), scale = Math.max(lead, 1);
      // the road, lane by lane
      const roll = t < R0 ? 0 : t < R1 ? go * 820 : (R1 - R0) * 820 + 820 * (1 - Math.exp(-(t - R1) * 2.4)) / 2.4;
      c.fillStyle = '#131c29'; c.fillRect(tx0 - 24 * U, G2.top * U, W, laneH * N); c.save(); c.beginPath(); c.rect(tx0 - 24 * U, G2.top * U, W, laneH * N); c.clip(); c.setLineDash([56 * U, 44 * U]); c.lineDashOffset = roll * U; c.strokeStyle = 'rgba(246,248,251,.28)'; c.lineWidth = 3 * U; for (let i = 1; i < N; i++) { const y = G2.top * U + i * laneH; c.beginPath(); c.moveTo(tx0 - 24 * U, y); c.lineTo(W, y); c.stroke(); } c.setLineDash([]); c.restore();
      c.fillStyle = AMBER; c.fillRect(tx0 - 24 * U, G2.top * U - 5 * U, W, 5 * U); c.fillRect(tx0 - 24 * U, G2.top * U + laneH * N, W, 5 * U);
      c.fillStyle = WHITE; for (let i = 0; i < N * 4; i++) if (i % 2) c.fillRect(tx0 - 24 * U, G2.top * U + (i * laneH) / 4, 9 * U, laneH / 4); else c.fillRect(tx0 - 15 * U, G2.top * U + (i * laneH) / 4, 9 * U, laneH / 4);
      const fin = seg(t, R1, R1 + 0.5);
      c.save(); c.beginPath(); c.rect(0, G2.top * U - laneH * 0.35, W, laneH * N + laneH * 0.4); c.clip();
      D.race.map((r, j) => [r, j, placeOf(j, t)]).filter((x) => x[2] < N + 0.6).sort((a, b) => b[2] - a[2]).forEach(([r, j, at], q, all) => {
        const near = q < all.length - 1 ? at - all[q + 1][2] : 9, quiet = lim((near - 0.35) / 0.4, 0.12, 1);
        const y = G2.top * U + at * laneH, base = y + laneH * 0.84, v = vals[j], k = paint.get(r), a = lim(N + 0.6 - at - 0.1), en = inn(Math.min(at, N) * 0.05); if (a <= 0) return; c.save(); c.globalAlpha = a;
        const L = longOf(k.kind, 3) * vs * U, x = mix(tx0 + L, tx1, v / scale) - (1 - en) * W * 0.55, bob = Math.sin(t * 21 + j * 2) * 1.1 * U * (t > R0 && t < R1 ? 1 : 0.2);
        if (v > 0.5) { const g = c.createLinearGradient(tx0, 0, x - L, 0); g.addColorStop(0, alpha(k.color, 0.02)); g.addColorStop(1, alpha(k.color, 0.5)); c.fillStyle = g; const w = x - L * 0.96 - tx0; if (w > 0) c.fillRect(tx0, y + laneH * 0.36, w, laneH * 0.3); if (w > 0) { c.fillStyle = alpha(k.color, 0.95); c.fillRect(Math.max(tx0, x - L - 210 * U), y + laneH * 0.5, Math.min(w, 210 * U), 3 * U); } }
        vehicle(c, k.kind, k.color, x, base + bob, vs * U, roll * 1.25 + j * 9, { beam: 0.8 });
        c.globalAlpha = a * quiet; digits(c, num(v), x + 14 * U, y + laneH * 0.62, Math.min(P ? 34 : 36, (laneH / U) * 0.46) * U, { color: WHITE });
        // name, in a column of its own
        const nx = (G2.left + 62) * U - (1 - en) * 500 * U, fs = Math.min(P ? 30 : 32, (laneH / U) * 0.4) * U; text(c, r.name, nx, y + laneH * 0.52, fs, { max: G2.name * U - 6 * U }); text(c, r.sub, nx, y + laneH * 0.52 + fs * 0.86, fs * 0.62, { w: 600, color: MUTE, max: G2.name * U }); c.fillStyle = k.color; rr(c, nx - 11 * U, y + laneH * 0.24, 4 * U, laneH * 0.54, 2 * U); c.fill(); c.restore();
      });
      c.restore();
      for (let i = 0; i < N; i++) { const y = (G2.top * U) + (i + 0.5) * laneH, r = Math.min(21 * U, laneH * 0.3), x = (G2.left + 20) * U - (1 - inn(i * 0.05)) * 200 * U; c.fillStyle = i ? '#1a2a40' : AMBER; c.beginPath(); c.moveTo(x - r, y - r); c.quadraticCurveTo(x, y - r * 0.72, x + r, y - r); c.quadraticCurveTo(x + r * 1.15, y + r * 0.45, x, y + r * 1.2); c.quadraticCurveTo(x - r * 1.15, y + r * 0.45, x - r, y - r); c.fill(); text(c, String(i + 1), x, y + r * 0.42, r * 1.05, { align: 'center', color: i ? '#dbe6f3' : '#201400' }); }
      // headline, date sign, total
      const hd = inn(0), hy = (1 - hd) * -260 * U, sx = P ? 44 * U : 60 * U; c.save(); c.translate(0, hy);
      const sw = (P ? 300 : 292) * U, sh = (P ? 158 : 128) * U, sy = (P ? 66 : 48) * U; plate(c, sx, sy, sw, sh, 0.72); const wd = new Date(Number(D.ym.slice(0, 4)), Number(D.ym.slice(5)) - 1, day).toLocaleDateString('en-GB', { weekday: 'long' });
      text(c, `${day} ${D.monthName.slice(0, 3)}`, sx + sw / 2, sy + sh * 0.56, (P ? 66 : 56) * U, { align: 'center' }); text(c, wd, sx + sw / 2, sy + sh * 0.82, (P ? 28 : 25) * U, { align: 'center', w: 600, color: LIT });
      if (P) { text(c, D.raceTitle, sx, 306 * U, 50 * U, { max: W - 2 * sx }); text(c, 'Tags issued so far', W - 44 * U, 100 * U, 27 * U, { w: 600, color: MUTE, align: 'right' }); odometer(c, totalAt(p), W - 44 * U, 168 * U, 74 * U, { places, align: 'right' }); }
      else { text(c, D.raceTitle, sx + sw + 40 * U, 118 * U, 58 * U, { max: W * 0.44 }); text(c, `Every tag moves the vehicle forward. ${D.monthName} ${D.ym.slice(0, 4)}`, sx + sw + 42 * U, 160 * U, 25 * U, { w: 600, color: MUTE, max: W * 0.44 }); text(c, 'Tags issued so far', W - 60 * U, 74 * U, 24 * U, { w: 600, color: MUTE, align: 'right' }); odometer(c, totalAt(p), W - 60 * U, 136 * U, 78 * U, { places, align: 'right' }); }
      c.restore();
      c.save(); c.globalAlpha = inn(0.25); skyline(c, p, t, G2.sky[0] * U, G2.sky[1] * U); if (P) text(c, 'Tags per day', G2.left * U, (G2.sky[0] - 18) * U, 26 * U, { w: 600, color: MUTE }); c.restore();
      // start lights
      if (t < R0 + 0.55) { const k = out3(seg(t, 4.15, 4.4)) * (1 - seg(t, R0 + 0.25, R0 + 0.55)), cx = tx0 + (W - tx0) / 2, cy = (G2.top * U) + (laneH * N) / 2, r = 50 * U; c.save(); c.globalAlpha = k; c.fillStyle = 'rgba(5,9,15,.94)'; rr(c, cx - r * 4.4, cy - r * 1.5, r * 8.8, r * 3, r * 0.7); c.fill(); [0, 1, 2].forEach((i) => { const on = t >= R0 ? true : t > 4.25 + i * 0.25, col = t >= R0 ? GOOD : RED, x = cx + (i - 1) * r * 2.7; if (on) glow(c, x, cy, r * 2.4, col, 0.5); c.fillStyle = on ? col : '#1c2736'; c.beginPath(); c.arc(x, cy, r, 0, 7); c.fill(); }); c.restore(); }
      // "takes the lead"
      leads.forEach((l) => { const k = t - l.t; if (k < 0 || k > 1.7) return; const s = back(seg(k, 0, 0.35)), o = 1 - seg(k, 1.4, 1.7), r = D.race[l.j], col = paint.get(r).color; c.save(); c.globalAlpha = o; c.font = F(38 * U); const s1 = `${r.name} takes the lead`, w = Math.min(W * 0.8, c.measureText(s1).width + 84 * U), h = 78 * U, x = P ? W / 2 - w / 2 : tx0 + (W - tx0) / 2 - w / 2, y = (G2.bot - 104) * U; c.translate(x + w / 2, y + h / 2); c.scale(mix(0.7, 1, s), mix(0.7, 1, s)); c.translate(-w / 2, -h / 2); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 30 * U; c.fillStyle = col; rr(c, 0, 0, w, h, 14 * U); c.fill(); c.shadowBlur = 0; text(c, s1, w / 2, h * 0.67, 38 * U, { align: 'center', color: '#0a0f18', max: w - 50 * U }); c.restore(); });
      // finish
      if (fin > 0 && D.race.length) { const sq = (P ? 14 : 22) * U, fx = W - sq * 2 + (1 - out3(fin)) * 300 * U; for (let i = 0; i * sq < laneH * N; i++) for (let b = 0; b < 2; b++) { c.fillStyle = (i + b) % 2 ? '#fff' : '#0b0f16'; c.fillRect(fx + b * sq, G2.top * U + i * sq, sq, Math.min(sq, laneH * N - i * sq)); }
        sparks(c, t - R1, tx1, G2.top * U + laneH * 0.5, 60, 1); const s = back(seg(t, R1 + 0.15, R1 + 0.6)), w1 = D.race[ranks[ranks.length - 1].indexOf(0)], cx = tx0 + (W - tx0) / 2, w = (P ? 560 : 760) * U, h = 186 * U, y = (G2.top * U) + laneH * N * 0.56; if (s > 0) { c.save(); c.globalAlpha = lim(s); c.translate(cx - (P ? 20 * U : 0), y); c.scale(mix(0.6, 1, s), mix(0.6, 1, s)); plate(c, -w / 2, -h / 2, w, h, 0.9); text(c, D.soFar ? 'In front so far' : `First in ${D.monthName}`, 0, -h * 0.17, 32 * U, { align: 'center', w: 600, color: LIT }); text(c, w1.name, 0, h * 0.13, 58 * U, { align: 'center', max: w * 0.86 }); text(c, `${num(w1.total)} tags`, 0, h * 0.35, 34 * U, { align: 'center', w: 600 }); c.restore(); } }
      const fl = 1 - seg(t, 4, 4.45); if (fl > 0) { c.fillStyle = `rgba(200,255,224,${fl ** 2})`; c.fillRect(0, 0, W, H); }
    }
    function sparks(c, k, x, y, n, seed) { if (k < 0 || k > 2.6) return; const col = [AMBER, WHITE, GOOD, '#2f9bff', RED]; for (let i = 0; i < n; i++) { const a = -Math.PI * (0.1 + 0.8 * rnd(i + seed * 50)), v = (320 + 900 * rnd(i + 7 + seed)) * U, d = 1 - Math.exp(-k * 1.7), X = x + (Math.cos(a) * v * d) / 1.2, Y = y + (Math.sin(a) * v * d) / 1.2 + 430 * U * k * k * 0.6, w = (7 + 9 * rnd(i + 31)) * U; c.save(); c.globalAlpha = lim(1.9 - k); c.translate(X, Y); c.rotate(k * 7 * (rnd(i + 3) - 0.5) + i); c.fillStyle = col[i % 5]; c.fillRect(-w / 2, (-w / 4) * Math.cos(k * 9 + i), w, (w / 2) * Math.abs(Math.cos(k * 9 + i)) + 1); c.restore(); } }

    // ---------------------------------------------------------------- the toll gate: classes
    const CL = D.cls.slice(0, 8), clsMax = Math.max(1, ...CL.map((x) => x.n));
    function scene3(c, t) {
      const k0 = t - CUT[1], n = Math.max(1, CL.length), cols = P ? (n > 1 ? 2 : 1) : n, rows = Math.ceil(n / cols), x0 = (P ? 44 : 60) * U, gap = 22 * U, cw0 = (W - 2 * x0 - gap * (cols - 1)) / cols, y0 = (P ? 330 : 262) * U, y1 = (P ? 1840 : 1010) * U, ch = (y1 - y0 - gap * (rows - 1)) / rows;
      c.drawImage(board, 0, 0); const a = out3(seg(k0, 0.1, 0.6)); c.save(); c.translate(0, (1 - a) * -120 * U); c.globalAlpha = a; text(c, 'Through the toll gate', x0, (P ? 160 : 128) * U, (P ? 74 : 66) * U, { max: W - 2 * x0 }); text(c, 'Tags issued by vehicle class', x0, (P ? 218 : 178) * U, (P ? 36 : 32) * U, { w: 600, color: MUTE }); if (!P) brand(c, W - x0, 126 * U, 34 * U, 'right'); c.restore();
      CL.forEach((x, i) => {
        const col = i % cols, row = Math.floor(i / cols), cw = cols === 2 && n % 2 && i === n - 1 ? cw0 * 2 + gap : cw0, X = x0 + col * (cw + gap), Y = y0 + row * (ch + gap), at = 0.25 + i * (1.75 / n), e = back(seg(k0, at - 0.25, at + 0.15)), hit = at + 0.62, k = k0 - hit, up = out3(seg(k, 0, 0.4)), cnt = out3(seg(k, 0, 1.0)), color = CLS[x.c] || '#5f7ea3'; if (e <= 0) return;
        c.save(); c.globalAlpha = lim(e * 1.4); c.translate(0, (1 - e) * 260 * U);
        c.fillStyle = '#111b2a'; rr(c, X, Y, cw, ch, 20 * U); c.fill(); if (k > 0) { c.save(); rr(c, X, Y, cw, ch, 20 * U); c.clip(); glow(c, X + cw / 2, Y, cw * 1.05, color, 0.34 * (1 - seg(k, 0.2, 1.4) * 0.55)); c.restore(); }
        const bh = Math.min(92 * U, ch * 0.2); c.fillStyle = k > 0 ? color : '#1f2c3f'; rr(c, X, Y, cw, bh, [20 * U, 20 * U, 0, 0]); c.fill(); text(c, x.c, X + cw / 2, Y + bh * 0.69, bh * 0.56, { align: 'center', color: '#fff' });
        const gy = Y + ch * (P ? 0.55 : 0.52); const [kind, ax] = CAR[x.c] || ['truck', 3], L = longOf(kind, ax), s = Math.min((cw * 0.74) / L, (ch * 0.28) / 82), drive = out3(seg(k0, at - 0.1, hit)), go2 = in3(seg(k0, CUT[2] - CUT[1] - 0.75, CUT[2] - CUT[1])), vx = X + cw / 2 + (L * s) / 2 - (1 - drive) * cw * 1.3 + go2 * cw * 1.5;
        c.save(); rr(c, X, Y + bh, cw, ch - bh, [0, 0, 20 * U, 20 * U]); c.clip(); c.fillStyle = '#1a2534'; c.fillRect(X, gy - 6 * U, cw, 14 * U); vehicle(c, kind, color, vx, gy, s, (vx - X) * 1.1, { ax, beam: 0.7 });
        if (k > -0.25 && k < 0.45) { c.globalCompositeOperation = 'lighter'; const sc = lim(1 - Math.abs(k) / 0.45), g = c.createLinearGradient(0, Y + bh, 0, gy); g.addColorStop(0, `rgba(61,220,132,${0.75 * sc})`); g.addColorStop(1, 'rgba(61,220,132,.05)'); c.fillStyle = g; c.beginPath(); c.moveTo(X + cw * 0.44, Y + bh); c.lineTo(X + cw * 0.56, Y + bh); c.lineTo(X + cw * 0.84, gy); c.lineTo(X + cw * 0.16, gy); c.fill(); c.globalCompositeOperation = 'source-over'; }
        // the barrier
        const bx = X + cw * 0.95, by = gy - 34 * U, al = cw * 0.8; c.save(); c.translate(bx, by); c.rotate((up * Math.PI) / 2.15); for (let q = 0; q < 8; q++) { c.fillStyle = q % 2 ? '#fff' : RED; c.fillRect(-al * ((q + 1) / 8), -5 * U, al / 8 + 1, 10 * U); } c.restore(); c.fillStyle = AMBER; rr(c, bx - 9 * U, by - 10 * U, 18 * U, 42 * U, 4 * U); c.fill(); c.restore();
        const nz = Math.min(cw * 0.25, ch * 0.17, 104 * U); digits(c, num(x.n * cnt), X + cw / 2, Y + ch * (P ? 0.78 : 0.75), nz * (1 + 0.12 * Math.sin(Math.PI * seg(k, 0.85, 1.15))), { align: 'center' }); const pw = cw - 48 * U, py0 = Y + ch * (P ? 0.845 : 0.84); c.fillStyle = 'rgba(255,255,255,.1)'; rr(c, X + 24 * U, py0, pw, 10 * U, 5 * U); c.fill(); c.fillStyle = color; if (cnt * x.n > 0) { rr(c, X + 24 * U, py0, Math.max(10 * U, (pw * cnt * x.n) / clsMax), 10 * U, 5 * U); c.fill(); }
        const sh = (100 * x.n) / Math.max(1, D.total); text(c, `${sh < 1 ? sh.toFixed(1) : Math.round(sh)}% of all tags`, X + cw / 2, py0 + 44 * U, Math.min(26 * U, cw * 0.11), { align: 'center', w: 600, color: MUTE, max: cw * 0.9 }); c.restore();
      });
    }

    // ---------------------------------------------------------------- two highlights
    function scene4(c, t) {
      const k0 = t - CUT[2]; road(c, 40 + k0 * 16, 0, 0.1); c.fillStyle = 'rgba(5,9,16,.45)'; c.fillRect(0, 0, W, H); const two = !!D.climb, x0 = (P ? 44 : 60) * U, gap = 40 * U, w = P ? W - 2 * x0 : (W - 2 * x0 - (two ? gap : 0)) / (two ? 2 : 1), h = (P ? 780 : 800) * U;
      const hang = (i, f) => { const at = 0.12 + i * 0.4, k = k0 - at; if (k < 0) return; const e = back(seg(k, 0, 0.55)), sw = Math.sin(k * 7) * Math.exp(-k * 2.6) * 0.045, X = P ? x0 : x0 + i * (w + gap), Y = P ? 110 * U + i * (h + 60 * U) : 160 * U; c.save(); c.translate(X + w / 2, -60 * U); c.rotate(sw); c.translate(-(X + w / 2), 60 * U - (1 - e) * (Y + h)); c.strokeStyle = '#8492a3'; c.lineWidth = 10 * U; [0.2, 0.8].forEach((q) => { c.beginPath(); c.moveTo(X + w * q, -900 * U); c.lineTo(X + w * q, Y + 6 * U); c.stroke(); }); plate(c, X, Y, w, h, 1); f(X, Y, k); c.restore(); };
      const first = () => hang(0, (X, Y, k) => {
        text(c, 'Best day', X + 60 * U, Y + 102 * U, 46 * U, { color: LIT }); text(c, D.best.label, X + 60 * U, Y + 204 * U, 88 * U, { max: w - 120 * U }); const v = num(D.best.n * out3(seg(k, 0.3, 1.2))), ww = digits(c, v, X + 58 * U, Y + 372 * U, 150 * U, {}); text(c, 'tags in one day', X + 78 * U + ww, Y + 370 * U, 38 * U, { w: 600, max: w - ww - 140 * U });
        c.save(); rr(c, X + 40 * U, Y + 410 * U, w - 80 * U, h - 450 * U, 14 * U); c.clip(); c.fillStyle = '#062b1b'; c.fillRect(X, Y + 410 * U, w, h); const n = days, bw = (w - 130 * U) / n, base = Y + h - 74 * U, hh = h - 560 * U; for (let i = 0; i < n; i++) { const q = out3(seg(k, 0.25 + i * 0.018, 0.75 + i * 0.018)), b = (D.daily[i] / topDay) * hh * q, on = i === D.best.day - 1; if (on && k > 0.8) glow(c, X + 65 * U + (i + 0.5) * bw, base - b, 130 * U, AMBER, 0.5); c.fillStyle = on ? AMBER : 'rgba(246,248,251,.42)'; c.fillRect(X + 65 * U + i * bw + bw * 0.14, base - b, bw * 0.72, b); if (on) text(c, String(i + 1), X + 65 * U + (i + 0.5) * bw, base + 28 * U, 24 * U, { align: 'center', color: AMBER }); } c.restore(); if (k > 0.75) sparks(c, k - 0.75, X + 65 * U + (D.best.day - 0.5) * bw, Y + 520 * U, 34, 2);
      });
      const second = () => two && hang(1, (X, Y, k) => {
        const C = D.climb, up = C.cur - C.last, r = D.race.find((q) => q.name === C.name), pt = r ? paint.get(r) : { color: AMBER, kind: 'truck' };
        text(c, 'Biggest climb', X + 60 * U, Y + 102 * U, 46 * U, { color: LIT }); text(c, C.name, X + 60 * U, Y + 204 * U, 88 * U, { max: w - 120 * U }); const ww = digits(c, `+${num(up * out3(seg(k, 0.3, 1.2)))}`, X + 58 * U, Y + 372 * U, 150 * U, { color: '#9dffc6' }); text(c, `more than ${D.prevShort}`, X + 78 * U + ww, Y + 370 * U, 38 * U, { w: 600, max: w - ww - 140 * U });
        const bx = X + 40 * U, by = Y + 410 * U, bw = w - 80 * U, bh = h - 450 * U; c.save(); rr(c, bx, by, bw, bh, 14 * U); c.clip(); c.fillStyle = '#062b1b'; c.fillRect(bx, by, bw, bh); const g0 = by + bh * 0.84, g1 = by + bh * 0.5, xa = bx + bw * 0.24, xb = bx + bw * 0.66, Yr = (x) => (x < xa ? g0 : x > xb ? g1 : mix(g0, g1, io((x - xa) / (xb - xa))));
        c.fillStyle = '#0d4a2e'; c.beginPath(); c.moveTo(bx, by + bh); for (let x = bx; x <= bx + bw; x += 6) c.lineTo(x, Yr(x)); c.lineTo(bx + bw, by + bh); c.fill(); c.strokeStyle = WHITE; c.lineWidth = 5 * U; c.beginPath(); for (let x = bx; x <= bx + bw; x += 6) c.lineTo(x, Yr(x)); c.stroke();
        const q = io(seg(k, 0.25, 1.75)), s = 1.05 * U, L = longOf(pt.kind, 3) * s, vx = mix(bx + L * 0.6, bx + bw * 0.955, q), mid = vx - L / 2, ang = Math.atan2(Yr(mid + 30 * U) - Yr(mid - 30 * U), 60 * U); c.save(); c.translate(mid, Yr(mid) - 2 * U); c.rotate(ang); vehicle(c, pt.kind, pt.color, L / 2, 0, s, vx * 1.1, { beam: 0.6 }); c.restore();
        text(c, `${D.prevName}: ${num(C.last)}`, bx + 24 * U, by + bh * 0.955, 30 * U, { w: 600, max: bw * 0.45 }); if (k > 1.2) { c.globalAlpha = seg(k, 1.2, 1.6); text(c, `${D.monthName}: ${num(C.cur)}`, bx + bw - 24 * U, by + bh * 0.72, 30 * U, { align: 'right', max: bw * 0.45 }); c.globalAlpha = 1; } c.restore();
      });
      if (P) { second(); first(); } else { first(); second(); }
    }

    // ---------------------------------------------------------------- sunrise and the total
    function scene5(c, t) {
      const k = t - CUT[3], cx = W / 2; road(c, 60 + k * 10, lim(0.25 + k / 2.4), 0.06); const e = out3(seg(k, 0.1, 0.6)), cy = (P ? 540 : 292) * U; const sh = c.createLinearGradient(0, 0, 0, hz + 60 * U); sh.addColorStop(0, 'rgba(6,16,30,.62)'); sh.addColorStop(0.75, 'rgba(6,16,30,.38)'); sh.addColorStop(1, 'rgba(6,16,30,0)'); c.fillStyle = sh; c.fillRect(0, 0, W, hz + 60 * U);
      c.save(); c.globalAlpha = e; text(c, D.soFar ? `${D.monthName} ${D.ym.slice(0, 4)}, up to ${days} ${D.monthName.slice(0, 3)}` : `${D.monthName} ${D.ym.slice(0, 4)}`, cx, cy - (P ? 190 : 170) * U, (P ? 62 : 58) * U, { align: 'center', max: W * 0.9 }); const z = Math.min((P ? 168 : 176) * U, (W * 0.88) / (places * 0.86)); odometer(c, D.total * out3(seg(k, 0.1, 1.35)), cx, cy, z, { places }); c.shadowColor = 'rgba(4,10,20,.9)'; c.shadowBlur = 24 * U; text(c, 'tags issued', cx, cy + (P ? 190 : 172) * U, 50 * U, { align: 'center' }); c.restore();
      const k2 = back(seg(k, 0.95, 1.35)); if (k2 > 0) {
        const items = []; if (D.prev > 0) { const g = Math.round(((D.total - D.prev) / D.prev) * 100), upg = D.total >= D.prev; items.push([`${upg ? 'Up' : 'Down'} ${Math.abs(g)}% from ${D.prevShort}`, upg ? '#0f8a4c' : '#b3341f']); } if (D.split) { items.push([`First Forward ${num(D.split.ff)}`, '#0b1a3d'], [`GV Partner ${num(D.split.gv)}`, '#0b1a3d']); }
        const fs = (P ? 38 : 36) * U; c.font = F(fs); const ws = items.map((x) => c.measureText(x[0]).width + 56 * U), hh = 76 * U, y = cy + (P ? 260 : 226) * U; c.save(); c.globalAlpha = lim(k2);
        if (P) items.forEach((x, i) => { c.fillStyle = x[1]; rr(c, cx - ws[i] / 2, y + i * 96 * U + (1 - k2) * 60 * U, ws[i], hh, hh / 2); c.fill(); text(c, x[0], cx, y + i * 96 * U + (1 - k2) * 60 * U + hh * 0.66, fs, { align: 'center' }); });
        else { let x = cx - (ws.reduce((a, b) => a + b, 0) + 24 * U * (items.length - 1)) / 2; items.forEach((q, i) => { c.fillStyle = q[1]; rr(c, x, y + (1 - k2) * 60 * U, ws[i], hh, hh / 2); c.fill(); text(c, q[0], x + ws[i] / 2, y + (1 - k2) * 60 * U + hh * 0.66, fs, { align: 'center' }); x += ws[i] + 24 * U; }); } c.restore();
      }
      const b = back(seg(k, 1.35, 1.85)); if (b > 0) { const y = H - (P ? 250 : 150) * U; c.save(); c.globalAlpha = lim(b); c.translate(cx, y); c.scale(mix(0.7, 1, b), mix(0.7, 1, b)); c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 26 * U; brand(c, 0, 0, (P ? 80 : 74) * U, 'center'); c.restore(); }
      if (k > 1.3) { sparks(c, k - 1.3, W * 0.2, cy + 80 * U, 46, 3); sparks(c, k - 1.3, W * 0.8, cy + 80 * U, 46, 4); }
      const o = seg(k, 2.72, 3); if (o) { c.fillStyle = `rgba(4,7,14,${o})`; c.fillRect(0, 0, W, H); }
    }

    /** chevrons of the road sweep over the picture and change the scene */
    function sweep(c, t, at) { const k = (t - at + 0.3) / 0.6; if (k <= 0 || k >= 1) return; const w = 170 * U, skew = H * 0.18, full = W + skew * 2 + w * 4, x = k < 0.5 ? mix(-full, 0, io(k * 2)) : mix(0, full, io(k * 2 - 1)); c.save(); c.translate(x - skew - w * 2, 0); for (let i = 0; i * w < full; i++) { c.fillStyle = i % 2 ? '#0b111b' : AMBER; c.beginPath(); const X = i * w; c.moveTo(X, 0); c.lineTo(X + w + 1, 0); c.lineTo(X + w + 1 + skew, H / 2); c.lineTo(X + w + 1, H); c.lineTo(X, H); c.lineTo(X + skew, H / 2); c.fill(); } c.restore(); }
    function draw(c, t) {
      t = lim(t, 0, LEN - 1e-4); c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.fillStyle = INK; c.fillRect(0, 0, W, H);
      (t < CUT[0] ? scene1 : t < CUT[1] ? scene2 : t < CUT[2] ? scene3 : t < CUT[3] ? scene4 : scene5)(c, t); c.globalAlpha = 1; if (t < CUT[0] || t >= CUT[2]) c.drawImage(vig, 0, 0); [CUT[1], CUT[2], CUT[3]].forEach((at) => sweep(c, t, at));
      if (t > 4.6 && t < CUT[3] - 0.2) { c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(0, H - 6 * U, W, 6 * U); c.fillStyle = AMBER; c.fillRect(0, H - 6 * U, (W * t) / LEN, 6 * U); } c.restore();
    }
    const beeps = CL.map((_, i) => CUT[1] + 0.25 + i * (1.75 / Math.max(1, CL.length)) + 0.62);
    return { W, H, draw, leads: leads.map((l) => ({ t: l.t, day: Math.ceil(dayAt(l.t)), name: D.race[l.j].name })), beeps, dayAt, places };
  }

  // ---------------------------------------------------------------- sound: made from notes and noise, 48 kHz stereo
  async function sound(film) {
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OC) return null;
    const c = new OC(2, LEN * 48000, 48000), out = c.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 5; const vol = c.createGain(); vol.gain.value = 0.82; vol.gain.setValueAtTime(0.82, 28.6); vol.gain.linearRampToValueAtTime(0, 29.95); out.connect(vol).connect(c.destination);
    const noise = c.createBuffer(1, 96000, 48000), nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rnd(i * 0.731) * 2 - 1;
    const tone = (type, f, at, len, g, { to, cut, pan = 0, a = 0.006 } = {}) => { const o = c.createOscillator(), v = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, at); if (to) o.frequency.exponentialRampToValueAtTime(to, at + len); v.gain.setValueAtTime(0.0001, at); v.gain.linearRampToValueAtTime(g, at + a); v.gain.exponentialRampToValueAtTime(0.0001, at + len); let n = o.connect(v); if (cut) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; n = n.connect(l); } if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; n = n.connect(p); } n.connect(out); o.start(at); o.stop(at + len + 0.02); };
    const hiss = (at, len, g, type, f0, f1, q = 0.8, rise = 0.01) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), v = c.createGain(); s.buffer = noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(f1, at + len); v.gain.setValueAtTime(0.0001, at); v.gain.linearRampToValueAtTime(g, at + rise); v.gain.exponentialRampToValueAtTime(0.0001, at + len); s.connect(f).connect(v).connect(out); s.start(at, (at * 0.37) % 1.5); s.stop(at + len + 0.02); };
    const kick = (t) => { tone('sine', 150, t, 0.26, 0.85, { to: 44 }); hiss(t, 0.02, 0.2, 'highpass', 3000, 2500); }, clap = (t) => { hiss(t, 0.17, 0.34, 'bandpass', 1700, 1300, 0.9); }, hat = (t, g) => hiss(t, 0.05, g, 'highpass', 8000, 9000), beep = (t, f = 1960) => { tone('square', f, t, 0.11, 0.1, { cut: 5200 }); tone('sine', f, t, 0.12, 0.16); }, whoosh = (t) => hiss(t - 0.32, 0.72, 0.42, 'bandpass', 380, 3800, 0.7, 0.32);
    const CH = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], hz = (m) => 440 * 2 ** ((m - 69) / 12);
    for (let b = 0; b < 60; b++) {                                          // one beat = half a second
      const t = b * 0.5, ch = CH[Math.floor(b / 4) % 4], main = t >= 5 && t < 27;
      if (b % 4 === 0) ch.concat(ch[0] + 12).forEach((m, i) => tone('sawtooth', hz(m), t, 2.1, t < 4 ? 0.035 : 0.028, { cut: t < 4 ? 500 + t * 260 : 950, pan: (i - 1.5) * 0.35, a: 0.25 }));
      if (main) { kick(t); if (b % 2) clap(t); hat(t + 0.25, 0.13); hat(t + 0.125, 0.05); hat(t + 0.375, 0.05); [0, 0.25].forEach((o) => tone('sawtooth', hz(ch[0] - 24), t + o + (o ? 0 : 0.08), 0.2, 0.22, { cut: 420 })); }
      if (t >= 4 && t < 27.5) [0, 1, 2, 3].forEach((i) => tone('triangle', hz([...ch, ch[1] + 12][(i + b) % 4] + 12), t + i * 0.125, 0.2, main ? 0.085 : 0.05, { pan: i % 2 ? 0.5 : -0.5 }));
    }
    hiss(0, 4, 0.12, 'lowpass', 240, 900, 0.5, 1.2); tone('sawtooth', 48, 0, 1.6, 0.16, { to: 110, cut: 380, a: 0.3 }); hiss(2.9, 1.1, 0.34, 'bandpass', 300, 5200, 0.9, 1.0);
    beep(3.72); beep(3.86, 2350); [4.25, 4.5, 4.75].forEach((t) => beep(t, 880)); tone('square', 1760, 5, 0.42, 0.1, { cut: 4200 }); hiss(5, 1.4, 0.2, 'lowpass', 300, 1500, 0.6, 0.2);
    CUT.slice(1).forEach(whoosh); film.leads.forEach((l) => { [0, 4, 7].forEach((n, i) => tone('triangle', hz(76 + n), l.t + i * 0.07, 0.3, 0.13)); }); film.beeps.forEach((t, i) => beep(t, 1960 + i * 60));
    [0, 4, 7, 12].forEach((n, i) => tone('triangle', hz(72 + n), 16.75 + i * 0.09, 0.55, 0.15)); hiss(16.7, 1.2, 0.2, 'highpass', 4000, 9000, 0.6, 0.02);
    kick(27); hiss(27, 2.2, 0.26, 'highpass', 3500, 7500, 0.5, 0.01); [48, 60, 64, 67, 72, 76].forEach((m, i) => tone('sawtooth', hz(m), 27, 2.9, 0.05, { cut: 1700, pan: (i - 2.5) * 0.25, a: 0.02 })); [72, 76, 79, 84].forEach((m, i) => tone('triangle', hz(m), 28.3 + i * 0.1, 0.9, 0.13));
    return c.startRendering();
  }
  FF.monthVideoFilm = { create, sound, LEN, FPS, CUT, CLS };
})(window.FF);
