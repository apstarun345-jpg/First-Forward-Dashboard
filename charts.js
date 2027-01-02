/* Tiny dependency-free chart kit: vertical bars (stacked), horizontal bars, line charts (SVG), donuts (SVG). */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util;
  const esc = U.esc;
  const PALETTE = ['#2563eb', '#f59e0b', '#f59e0b', '#10b981', '#0ea5e9', '#0ea5e9', '#f97316', '#14b8a6', '#ef4444', '#84cc16', '#06b6d4', '#0d9488', '#64748b'];
  const COLORS = {
    VC4: '#3c37a6', VC20: '#fdba74', 'VC5+': '#ea580c', NVC4: '#ea580c', Commercial: '#ea580c',
    ISSUANCE: '#10b981', REPLACEMENT: '#f97316',
    'First Forward': '#0f766e', 'GV Partner': '#0d9488',
    current: '#2563eb', last: '#f59e0b',
    ACTIVATED: '#10b981', HOTLISTED: '#ef4444', 'LOW BALANCE': '#f59e0b', ISSUED: '#0ea5e9',
    'With Max': '#2563eb', 'Without max': '#0ea5e9', Chassis: '#f59e0b', 'Wrong VRN': '#ef4444'
  };
  // 🎨 Theme packs: chart colours follow the pack (`--chart-pal` in themes.css). Mutates PALETTE/COLORS in place,
  // because other modules hold references (C.PALETTE[i]).
  const BASE_PALETTE = PALETTE.slice(), BASE_COLORS = Object.assign({}, COLORS);
  function syncPackPalette() {
    let list = [];
    try { list = getComputedStyle(document.documentElement).getPropertyValue('--chart-pal').split(',').map((x) => x.trim()).filter((x) => /^#[0-9a-f]{6}$/i.test(x)); } catch { list = []; }
    if (list.length < 4) { PALETTE.splice(0, PALETTE.length, ...BASE_PALETTE); Object.keys(COLORS).forEach((k) => delete COLORS[k]); Object.assign(COLORS, BASE_COLORS); return false; }
    PALETTE.splice(0, PALETTE.length, ...list.concat(BASE_PALETTE).slice(0, 13));
    const L = (i) => list[i % list.length];
    Object.assign(COLORS, { VC4: L(0), VC20: L(1), 'VC5+': L(2), NVC4: L(2), Commercial: L(2), ISSUANCE: L(3), REPLACEMENT: L(4), 'First Forward': L(0), 'GV Partner': L(2), current: L(0), last: L(1), ISSUED: L(2), 'With Max': L(0), 'Without max': L(2), Chassis: L(4) });
    return true;
  }
  // Hard-coded default colours passed by pages (e.g. '#14b8a6') are mapped to the same slot of the active pack palette.
  const PACK_ON = () => PALETTE[0] !== BASE_PALETTE[0] || PALETTE[1] !== BASE_PALETTE[1];
  const tc = (c) => { if (!c || !PACK_ON()) return c; const i = BASE_PALETTE.indexOf(String(c).toLowerCase()); return i >= 0 ? PALETTE[i] : c; };
  syncPackPalette();
  // 🚗v226 — KPI cards bhi class ke rang me: title me VC4 = neela, Commercial / VC20 / VC5+ = orange (har page par, ek jagah se).
  function tintKpis(root) {
    try {
      (root || document).querySelectorAll('.kpi:not([data-cls-tint]), .gs-kpi:not([data-cls-tint])').forEach((k) => {
        k.setAttribute('data-cls-tint', '1');
        const t = ((k.querySelector('.kpi-title, .gs-kpi-title, h4, small') || {}).textContent || '').trim();
        if (!t || /^vs\b/i.test(t)) return;
        if (/commercial|nvc4|vc20|vc5\+|\bcomm\b/i.test(t)) k.classList.add('kpi-cls-comm');
        else if (/\bvc4\b/i.test(t)) k.classList.add('kpi-cls-vc4');
      });
    } catch { /* optional */ }
  }
  // 🎨 v229 — heading ke shuru ka emoji ek chhote rounded icon tile me (sab jagah ek jaisa icon style)
  const EMO = /^\s*((?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)\s*/u;
  function iconHeads(root) {
    try {
      (root || document).querySelectorAll('.card-head h3:not([data-hd]), .page-head h1:not([data-hd])').forEach((h) => {
        h.setAttribute('data-hd', '1');
        const t = h.firstChild;
        if (!t || t.nodeType !== 3) return;
        const m = EMO.exec(t.nodeValue);
        if (!m) return;
        const ico = document.createElement('span');
        ico.className = 'hd-ico'; ico.setAttribute('aria-hidden', 'true'); ico.textContent = m[1];
        t.nodeValue = t.nodeValue.slice(m[0].length);
        h.insertBefore(ico, t);
        h.classList.add('has-hd-ico');
      });
    } catch { /* optional */ }
  }
  // 0 wale KPI cards halke (grey) — asli numbers par dhyan jaye
  function zeroKpis(root) {
    try {
      (root || document).querySelectorAll('.kpi .kpi-value').forEach((v) => {
        const k = v.closest('.kpi'); const txt = (v.firstChild && v.firstChild.nodeType === 3 ? v.firstChild.nodeValue : v.textContent || '').trim();
        k.classList.toggle('kpi-zero', /^[₹]?0(\.0+)?%?$/.test(txt));
      });
    } catch { /* optional */ }
  }
  // 🏷️ v238 — bar chart ke x-labels jagah se lambe hon to har k-th label hi dikhao (kata hua "01 …" nahi)
  function thinLabels(root) {
    try {
      const rows = new Set();
      (root || document).querySelectorAll('.vcol-label').forEach((l) => { const col = l.closest('.vcol'); if (col && col.parentElement) rows.add(col.parentElement); });
      // v3.125.1033 — read every chart, then change every chart: one layout for the page instead of two per chart
      const todo = [];
      rows.forEach((row) => {
        const cols = [...row.children].filter((c) => c.classList && c.classList.contains('vcol'));
        if (cols.length < 2) return;
        const w = cols[0].getBoundingClientRect().width;
        if (!w || row.__lblW === Math.round(w)) return;
        todo.push({ row, cols, w });
      });
      todo.forEach((o) => { o.row.__lblW = Math.round(o.w); o.labs = o.cols.map((c) => c.querySelector('.vcol-label')); o.labs.forEach((l) => l && l.classList.remove('lbl-hide')); o.shown = o.labs.filter((l) => l && l.textContent.trim()); });
      todo.forEach((o) => { o.maxW = o.shown.length ? Math.max(...o.shown.map((l) => l.scrollWidth)) : 0; });
      todo.forEach(({ row, cols, w, labs, shown, maxW }) => {
        if (!shown.length) return;
        const base = Math.max(1, Math.round(cols.length / shown.length));
        let k = Math.ceil((maxW + 6) / w);
        const vb = row.closest('.vbars');
        if (vb) { vb.classList.remove('lbl-2'); vb.classList.remove('lbl-sm'); }
        if (k <= base) return;
        // kam categories (VC4 · VC20 · All Comm …) → chhupao mat, 2 line me likho
        if (cols.length <= 8 && base === 1) { if (vb) vb.classList.add('lbl-2'); return; }
        // 🗓 v3.125.274 — 31 bars tak (din wale charts) koi date chhupani nahi: chhota font, sab dikhen
        if (cols.length <= 31 && base === 1) { if (vb) vb.classList.add('lbl-sm'); return; }
        k = Math.ceil(k / base) * base;
        labs.forEach((l, i) => { if (l && i % k !== 0) l.classList.add('lbl-hide'); });
      });
    } catch { /* optional */ }
  }
  // 📊 v238 — koi table apne box se badi ho aur scroll wrapper me na ho to use scroll box me daal do (kata nahi)
  function wrapTables(root) {
    try {
      const wrap = [];   // read all tables first, then change them: one layout instead of one per table
      (root || document).querySelectorAll('#main table, #drawer table').forEach((t) => {
        if (t.__twrap) return;
        const p = t.parentElement; if (!p) return;
        if (t.closest('.table-wrap')) { t.__twrap = 1; return; }
        const fit = `${t.textContent.length}|${window.innerWidth}`; if (t.__tfit === fit) return;   // measured before, nothing new in it
        for (let x = p; x && x !== document.body; x = x.parentElement) { const ox = getComputedStyle(x).overflowX; if (ox === 'auto' || ox === 'scroll') { t.__twrap = 1; return; } }
        const pw = p.clientWidth; if (!pw) return; if (t.getBoundingClientRect().width <= pw + 2) { t.__tfit = fit; return; }
        wrap.push([p, t]);
      });
      wrap.forEach(([p, t]) => { const w = document.createElement('div'); w.className = 'table-wrap auto-wrap'; p.insertBefore(w, t); w.appendChild(t); t.__twrap = 1; });
    } catch { /* optional */ }
  }
  if (typeof window !== 'undefined') { let rt = 0; window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { thinLabels(document); wrapTables(document); }, 200); }); }
  if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
    let queued = false;
    let sizeT = 0;   // v3.125.993 — the two that measure the page wait until the page is quiet for a moment (at most 0.5 s), not on every small change
    const sizes = () => { sizeT = 0; thinLabels(document); wrapTables(document); };
    const run = () => { queued = false; tintKpis(document); iconHeads(document); zeroKpis(document); if (!sizeT) sizeT = setTimeout(() => requestAnimationFrame(sizes), 250); };
    const start = () => { try { new MutationObserver(() => { if (!queued) { queued = true; requestAnimationFrame(run); } }).observe(document.body, { childList: true, subtree: true }); run(); } catch { /* optional */ } };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
  }
  let seq = 0;
  const specs = new Map();

  // 🚗v226 — har class ka ek pakka rang, poori site par: VC4 = neela, VC20 / VC5+ / commercial = orange.
  // v3.125.271 — VC4 = neela · VC20 = halka orange · VC5+ = gehra orange (har chart / chip / donut me yehi)
  // v3.125.1123 — the owner's chart colours: VC4 blue #3c37a6 · VC20 light orange · VC5+ saffron. The chips keep the NPCI tag colours.
  const CLS = { VC4: '#3c37a6', 'VC4/20': '#3c37a6', 'VC4/VC20': '#3c37a6', VC20: '#fdba74', 'VC5+': '#ea580c', NVC4: '#ea580c', COMMERCIAL: '#ea580c', 'ALL COMM': '#ea580c', COMM: '#ea580c',
    VC5: '#ea580c', VC6: '#eab308', VC7: '#16a34a', VC12: '#e0458a', VC15: '#64748b', VC16: '#1f2937' };   // v3.125.393 — NPCI tag colours
  const dark = () => { try { return document.documentElement.dataset.theme === 'dark'; } catch { return false; } };
  const cc = (n) => { const c = CLS[String(n == null ? '' : n).trim().toUpperCase().replace(/\s+/g, ' ')] || null; return c === '#3c37a6' && dark() ? '#7c8df0' : c; };   // the blue is too dark to see on the dark page
  function color(name, i) { return cc(name) || COLORS[name] || PALETTE[i % PALETTE.length]; }
  function fmtVal(v, f) { return f ? f(v) : U.fmt(v); }
  function niceMax(max) {
    if (!max || max <= 0) return 1;
    const exp = Math.pow(10, Math.floor(Math.log10(max)));
    const n = max / exp;
    const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return step * exp;
  }
  function legend(series) {
    return `<div class="legend">${series.map((s, i) => `<span class="legend-item"><i style="background:${(s.force && s.color) || cc(s.name) || tc(s.color) || color(s.name, i)}"></i>${esc(s.name)}</span>`).join('')}</div>`;
  }

  /** Vertical (stacked) bars. opts: { labels, series:[{name, values, color}], height, format, showValues, labelEvery, tips } */
  function bars(opts) {
    const { labels } = opts;
    const series = opts.series.map((s, i) => ({ ...s, color: (s.force && s.color) || cc(s.name) || tc(s.color) || color(s.name, i) }));   // s.force = use the given colour as is
    const totals = labels.map((_, i) => U.sum(series, (s) => s.values[i] || 0));
    const max = niceMax(Math.max(...totals, 0));
    const n = labels.length;
    // 📐 v3.125.272 — time-series (8+ bars) charts thode kam unche: height ≈ 75% (max 170px)
    const height = n > 8 ? Math.min(170, Math.round((opts.height || 220) * 0.75)) : (opts.height || 220);
    // 📅 v3.125.271 — 31 din tak har bar ke neeche uski date / label; usse zyada ho to hi beech-beech me
    const every = n <= 31 ? 1 : (opts.labelEvery || (n > 40 ? 5 : n > 20 ? 2 : 1));
    // 🗓 v3.125.273 — din wale charts (labels = 1…31) me bar ke neeche "13 Nov" jaisi poori date: mahina opts.ym se,
    //    warna tipLabels ("13 Nov 2026" / "01 Nov") se pehchaan kar.
    let shownLabels = labels;
    if (n > 1 && labels.every((l) => /^\d{1,2}$/.test(String(l).trim()))) {
      const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      let mon = '';
      const ymM = /^(\d{4})-(\d{2})/.exec(String(opts.ym || ''));
      if (ymM) mon = MON[Number(ymM[2]) - 1] || '';
      if (!mon && opts.tipLabels) { const mm = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.exec(String(opts.tipLabels[0] || '')); if (mm) mon = mm[1][0].toUpperCase() + mm[1].slice(1, 3).toLowerCase(); }
      if (mon) shownLabels = labels.map((l) => `${Number(l)} ${mon}`);
    }
    const showValues = opts.showValues !== undefined ? opts.showValues : n <= 45;
    // 🌈 v224 — ek hi series wale class charts (VC4 · VC5 · …) har bar alag rang me; har bar par halka gradient
    const classy = series.length === 1 && opts.multicolor !== false && n > 1 && n <= 12 && labels.every((l) => /^(N?VC\s?\d+\+?|all|comm)/i.test(String(l)));
    const cols = labels.map((label, i) => {
      const total = totals[i];
      const segs = series.map((s) => {
        const v = s.values[i] || 0;
        if (v <= 0) return '';
        const c = classy ? (cc(label) || PALETTE[i % PALETTE.length]) : s.color;
        return `<div class="vseg" style="flex:0 0 ${(v / total) * 100}%;background:linear-gradient(180deg, color-mix(in srgb, ${c} 72%, #fff), ${c})"></div>`;
      }).join('');
      const tip = opts.tips && opts.tips[i] ? opts.tips[i] : `<b>${esc(opts.tipLabels ? opts.tipLabels[i] : shownLabels[i])}</b><br>${series.length > 1 ? series.map((s) => `<i style="background:${s.color}"></i>${esc(s.name)}: <b>${fmtVal(s.values[i] || 0, opts.format)}</b>`).join('<br>') + '<br>' : ''}Total: <b>${fmtVal(total, opts.format)}</b>`;
      const hl = opts.highlight === i ? ' hl' : '';
      return `<div class="vcol${hl}" data-tip="${esc(tip)}" ${opts.onClickAttr ? opts.onClickAttr(i) : ''}>
        <div class="vcol-bars">${showValues && total > 0 ? `<div class="vcol-val">${total >= 100000 ? U.fmtShort(total) : U.fmt(total)}</div>` : ''}<div class="vcol-stack" style="height:${max ? Math.max(total > 0 ? 1.5 : 0, (total / max) * 100) : 0}%">${segs}</div></div>
        <div class="vcol-label">${i % every === 0 ? esc(shownLabels[i]) : ''}</div></div>`;
    }).join('');
    const grid = [1, 0.75, 0.5, 0.25, 0].map((f) => `<div class="vgrid-line"><span>${U.fmtShort(max * f)}</span></div>`).join('');
    const cid = `ch${++seq}`;
    // 📏 v3.125.271 — bar ki chaudai har jagah ek-si (data kam ho ya zyada): ≤8 bars = 52px, usse zyada = 30px; jagah kam ho to scroll
    const colW = n <= 8 ? 64 : 46;
    const minPlotWidth = Math.max(40 + 8 + n * (colW + 3), Number(opts.minPlotWidth) || 0);
    const plotStyle = ` style="min-width:${minPlotWidth}px"`;
    specs.set(cid, { kind: 'bars', opts: { ...opts, series } });
    return `<div class="chart-shot" data-cid="${cid}"><div class="vbars scroll-x${n > 24 ? ' dense' : ''}" style="--h:${height}px;--cw:${colW}px"><div class="vbars-plot"${plotStyle}><div class="vgrid">${grid}</div><div class="vbars-cols">${cols}</div></div>${series.length > 1 || opts.legendAlways ? legend(series) : ''}</div></div>`;
  }

  /** Horizontal bars. opts: { items:[{label, sub, value, compare, color, tip, attr}], max, format, compareLabel } */
  function hbars(opts) {
    const items = opts.items || [];
    const max = opts.max || Math.max(1, ...items.map((it) => Math.max(it.value || 0, it.compare || 0)));
    const html = `<div class="hbars">${items.map((it, i) => {
      const c = cc(it.label) || tc(it.color) || PALETTE[i % PALETTE.length];
      const w = Math.max(0, ((it.value || 0) / max) * 100);
      const cw = it.compare !== undefined && it.compare !== null ? Math.max(0, (it.compare / max) * 100) : null;
      const g = cw !== null ? U.growth(it.value || 0, it.compare) : null;
      const tip = it.tip || `<b>${esc(it.label)}</b><br>${esc(opts.valueLabel || 'Value')}: <b>${fmtVal(it.value || 0, opts.format)}</b>${cw !== null ? `<br>${esc(opts.compareLabel || 'Compare')}: <b>${fmtVal(it.compare, opts.format)}</b>` : ''}`;
      return `<div class="hbar-row" data-tip="${esc(tip)}" ${it.attr || ''}>
        <div class="hbar-rank">${i + 1}</div>
        <div class="hbar-main"><div class="hbar-head"><span class="hbar-label" title="${esc(it.label)}">${esc(it.label)}</span>${it.sub ? `<span class="hbar-sub" title="${esc(it.sub)}">${esc(it.sub)}</span>` : ''}<span class="hbar-value">${fmtVal(it.value || 0, opts.format)}${g !== null ? ` ${U.deltaHtml(g, { decimals: 0 })}` : ''}</span></div>
        <div class="hbar-track">${cw !== null ? `<div class="hbar-compare" style="width:${cw}%"></div>` : ''}<div class="hbar-fill" style="width:${w}%;background:${c}"></div></div></div></div>`;
    }).join('')}${items.length === 0 ? '<div class="empty">No data</div>' : ''}</div>`;
    const cid = `ch${++seq}`;
    specs.set(cid, { kind: 'hbars', opts });
    return `<div class="chart-shot" data-cid="${cid}">${html}</div>`;
  }

  /** Donut. opts: { items:[{label, value, color}], size, title, subtitle, format } */
  function donut(opts) {
    const items = (opts.items || []).filter((it) => it.value > 0);
    const total = U.sum(items, (it) => it.value);
    const size = opts.size || 170;
    const r = 42, cx = 50, cy = 50, circ = 2 * Math.PI * r;
    let offset = 0;
    const segs = items.map((it, i) => {
      const frac = total ? it.value / total : 0;
      const len = frac * circ;
      const seg = `<circle r="${r}" cx="${cx}" cy="${cy}" fill="none" stroke="${cc(it.label) || tc(it.color) || color(it.label, i)}" stroke-width="14" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" data-tip="${esc(`<b>${it.label}</b><br>${fmtVal(it.value, opts.format)} · ${U.fmtPct(frac * 100)}`)}" ${it.attr || ''}></circle>`;
      offset += len;
      return seg;
    }).join('');
    const legendHtml = items.map((it, i) => `<div class="donut-leg" ${it.attr || ''}><i style="background:${cc(it.label) || tc(it.color) || color(it.label, i)}"></i><span class="donut-leg-label">${esc(it.label)}</span><b>${fmtVal(it.value, opts.format)}</b><span class="donut-leg-pct">${U.fmtPct(total ? (it.value / total) * 100 : 0)}</span></div>`).join('');
    const cid = `ch${++seq}`;
    specs.set(cid, { kind: 'donut', opts: { ...opts, items, total } });
    return `<div class="chart-shot" data-cid="${cid}"><div class="donut"><div class="donut-ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 100 100" width="${size}" height="${size}" style="transform:rotate(-90deg)"><circle r="${r}" cx="${cx}" cy="${cy}" fill="none" stroke="#eef0f6" stroke-width="14"></circle>${segs}</svg>
      <div class="donut-center"><b>${esc(opts.title !== undefined ? opts.title : U.fmtShort(total))}</b><span>${esc(opts.subtitle || 'Total')}</span></div></div>
      <div class="donut-legend">${legendHtml || '<div class="empty">No data</div>'}</div></div></div>`;
  }

  /** Line chart placeholder; drawn by mount() with real width. opts: { labels, series:[{name, values, color, dash, area}], height, format, tipLabels } */
  function lines(opts) {
    const id = `ch${++seq}`;
    specs.set(id, { kind: 'lines', opts });
    return `<div class="chart-shot chart-line" data-cid="${id}" data-chart="${id}" style="height:${(opts.height || 240) + (opts.series.length > 1 ? 28 : 0)}px"></div>`;
  }
  function drawLine(el, opts) {
    const W = Math.max(280, el.clientWidth || 640);
    const H = opts.height || 240;
    const L = 46, R = 14, T = 14, B = 26;
    const series = opts.series.map((s, i) => ({ ...s, color: cc(s.name) || tc(s.color) || color(s.name, i) }));
    const n = opts.labels.length;
    const allVals = series.flatMap((s) => s.values.filter((v) => v !== null && v !== undefined));
    const max = niceMax(Math.max(...allVals, 0));
    const x = (i) => L + (n > 1 ? (i / (n - 1)) * (W - L - R) : (W - L - R) / 2);
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => `<line x1="${L}" x2="${W - R}" y1="${y(max * f).toFixed(1)}" y2="${y(max * f).toFixed(1)}" class="grid"></line><text x="${L - 6}" y="${(y(max * f) + 4).toFixed(1)}" class="ylab" text-anchor="end">${U.fmtShort(max * f)}</text>`).join('');
    const every = n > 40 ? 5 : n > 20 ? 2 : 1;
    const xlabels = opts.labels.map((lab, i) => (i % every === 0 ? `<text x="${x(i).toFixed(1)}" y="${H - 8}" class="xlab" text-anchor="middle">${esc(lab)}</text>` : '')).join('');
    let defs = '';
    const paths = series.map((s, si) => {
      const pts = s.values.map((v, i) => (v === null || v === undefined ? null : [x(i), y(v)]));
      let d = '', started = false;
      const smooth = document.documentElement.classList.contains('ff-c-smooth'); let run = [];
      const bez = (a, b, c2, e) => { const t = 0.18, lo = Math.min(b[1], c2[1]), hi = Math.max(b[1], c2[1]); const cl = (v) => Math.min(Math.max(v, lo), hi); return `C${(b[0] + (c2[0] - a[0]) * t).toFixed(1)},${cl(b[1] + (c2[1] - a[1]) * t).toFixed(1)} ${(c2[0] - (e[0] - b[0]) * t).toFixed(1)},${cl(c2[1] - (e[1] - b[1]) * t).toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} `; };
      pts.forEach((p, pi) => { if (!p) { started = false; run = []; return; } if (smooth && started && run.length) { const a = run[run.length - 2] || run[run.length - 1], b = run[run.length - 1], nx = pts[pi + 1] || p; d += bez(a, b, p, nx); } else d += `${started ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)} `; run.push(p); started = true; });
      const gid = `g${seq}_${si}`;
      defs += `<linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stop-color="${s.color}" stop-opacity="0.28"></stop><stop offset="100%" stop-color="${s.color}" stop-opacity="0"></stop></linearGradient>`;
      const valid = pts.filter(Boolean);
      const area = s.area !== false && valid.length > 1 ? `<path d="M${valid[0][0].toFixed(1)},${(H - B).toFixed(1)} ${valid.map((p) => `L${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')} L${valid[valid.length - 1][0].toFixed(1)},${(H - B).toFixed(1)} Z" fill="url(#${gid})"></path>` : '';
      const areaS = smooth && s.area !== false && valid.length > 1 && !pts.includes(null) ? `<path d="${d.trim()} L${valid[valid.length - 1][0].toFixed(1)},${(H - B).toFixed(1)} L${valid[0][0].toFixed(1)},${(H - B).toFixed(1)} Z" fill="url(#${gid})"></path>` : null;
      const dots = pts.map((p, i) => (p ? `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${n > 40 ? 2.2 : 3.4}" fill="#fff" stroke="${s.color}" stroke-width="2" data-tip="${esc(`<b>${(opts.tipLabels || opts.labels)[i]}</b><br>${series.map((ss) => `<i style="background:${ss.color}"></i>${ss.name}: <b>${ss.values[i] === null || ss.values[i] === undefined ? '—' : fmtVal(ss.values[i], opts.format)}</b>`).join('<br>')}`)}"></circle>` : '')).join('');
      return `${areaS || area}<path d="${d.trim()}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="6 5"' : ''}></path>${dots}`;
    }).join('');
    el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="linesvg"><defs>${defs}</defs>${grid}${xlabels}${paths}</svg>${series.length > 1 ? legend(series) : ''}`;
    drawIn(el);
  }
  /** v3.125.511 — line chart ki rekha left→right "draw" hoti hai (ek baar, ~0.9 s); dots/area baad me halke se aate hain. */
  function drawIn(el) {
    try {
      const H = document.documentElement;
      if (H.classList.contains('ff-no-anim') || el.__drawn) return;
      el.__drawn = true;
      el.querySelectorAll('.linesvg path[fill="none"]').forEach((p) => {
        if (p.getAttribute('stroke-dasharray')) return;      // dashed series (forecast) jaisa hai waisa
        const len = p.getTotalLength ? Math.ceil(p.getTotalLength()) : 0; if (!len) return;
        p.style.strokeDasharray = `${len} ${len}`; p.style.strokeDashoffset = String(len);
        p.getBoundingClientRect();
        p.style.transition = 'stroke-dashoffset .9s cubic-bezier(.22,.8,.2,1)';
        requestAnimationFrame(() => { p.style.strokeDashoffset = '0'; });
        setTimeout(() => { p.style.strokeDasharray = ''; p.style.strokeDashoffset = ''; p.style.transition = ''; }, 1000);
      });
      el.querySelectorAll('.linesvg circle, .linesvg path:not([fill="none"])').forEach((n) => { n.classList.add('ln-pop'); });
    } catch { /* cosmetic */ }
  }
  function mount(root) {
    U.$$('[data-chart]', root || document).forEach((el) => {
      const spec = specs.get(el.getAttribute('data-chart'));
      if (spec) drawLine(el, spec.opts || spec);
    });
  }
  window.addEventListener('resize', U.debounce(() => mount(document), 150));

  /** Sparkline (inline svg) */
  function spark(values, colorHex) {
    const max = Math.max(1, ...values);
    const w = 6, gap = 1.5, hgt = 22;
    return `<svg class="spark" viewBox="0 0 ${values.length * (w + gap)} ${hgt}" width="${values.length * (w + gap)}" height="${hgt}">${values.map((v, i) => `<rect x="${i * (w + gap)}" y="${(hgt - Math.max(1.5, (v / max) * hgt)).toFixed(1)}" width="${w}" height="${Math.max(1.5, (v / max) * hgt).toFixed(1)}" rx="1.2" fill="${colorHex || '#2563eb'}" opacity="${i === values.length - 1 ? 1 : 0.55}"></rect>`).join('')}</svg>`;
  }

  // ---- PNG export (canvas re-render, white background, 2x for crisp sharing) --------------------
  function pngCanvas(W, H) {
    const c = document.createElement('canvas');
    c.width = W * 2; c.height = H * 2;
    const ctx = c.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, W, H);
    return { c, ctx };
  }
  const PNG_INK = '#334155', PNG_DIM = '#94a3b8', PNG_GRID = '#e2e8f0';
  function truncText(ctx, text, max) {
    let t = String(text ?? '');
    while (t.length > 2 && ctx.measureText(t).width > max) t = t.slice(0, -2);
    return t.length < String(text ?? '').length ? `${t}…` : t;
  }
  function pngBars(ctx, opts, W, H) {
    const series = opts.series || [];
    const labels = opts.labels || [];
    const totals = labels.map((_, i) => U.sum(series, (s) => s.values[i] || 0));
    const max = niceMax(Math.max(...totals, 0));
    const L = 46, R = 12, T = 16, B = 30, LH = series.length > 1 ? 22 : 0;
    const pw = W - L - R, ph = H - T - B - LH;
    ctx.font = '10px Inter, sans-serif'; ctx.fillStyle = PNG_DIM;
    [1, 0.75, 0.5, 0.25, 0].forEach((f) => {
      const y = T + ph * (1 - f);
      ctx.strokeStyle = PNG_GRID; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(W - R, y); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(U.fmtShort(max * f), L - 5, y + 3);
    });
    const n = Math.max(1, labels.length);
    const bw = Math.min(46, (pw / n) * 0.62);
    const every = opts.labelEvery || (n > 40 ? 5 : n > 20 ? 2 : 1);
    labels.forEach((label, i) => {
      const x = L + (pw / n) * (i + 0.5);
      let yBase = T + ph;
      series.forEach((s) => {
        const v = s.values[i] || 0;
        if (v <= 0) return;
        const hpx = (v / max) * ph;
        ctx.fillStyle = s.color;
        ctx.fillRect(x - bw / 2, yBase - hpx, bw, hpx);
        yBase -= hpx;
      });
      if (i % every === 0) { ctx.fillStyle = PNG_DIM; ctx.textAlign = 'center'; ctx.fillText(truncText(ctx, label, pw / n + 8), x, T + ph + 14); }
    });
    if (LH) {
      let lx = L; const ly = H - 8;
      ctx.textAlign = 'left';
      series.forEach((s) => {
        ctx.fillStyle = s.color; ctx.fillRect(lx, ly - 8, 9, 9);
        ctx.fillStyle = PNG_INK; ctx.fillText(s.name, lx + 13, ly);
        lx += 13 + ctx.measureText(s.name).width + 16;
      });
    }
  }
  function pngLines(ctx, opts, W, H) {
    const series = opts.series || [];
    const labels = opts.labels || [];
    const n = labels.length;
    const L = 46, R = 14, T = 14, B = 26;
    const allVals = series.flatMap((s) => s.values.filter((v) => v !== null && v !== undefined));
    const max = niceMax(Math.max(...allVals, 0));
    const x = (i) => L + (n > 1 ? (i / (n - 1)) * (W - L - R) : (W - L - R) / 2);
    const y = (v) => T + (H - T - B) * (1 - v / max);
    ctx.font = '10px Inter, sans-serif';
    [0, 0.25, 0.5, 0.75, 1].forEach((f) => {
      ctx.strokeStyle = PNG_GRID; ctx.beginPath(); ctx.moveTo(L, y(max * f)); ctx.lineTo(W - R, y(max * f)); ctx.stroke();
      ctx.fillStyle = PNG_DIM; ctx.textAlign = 'right'; ctx.fillText(U.fmtShort(max * f), L - 5, y(max * f) + 3);
    });
    const every = n > 40 ? 5 : n > 20 ? 2 : 1;
    labels.forEach((lab, i) => { if (i % every === 0) { ctx.fillStyle = PNG_DIM; ctx.textAlign = 'center'; ctx.fillText(truncText(ctx, lab, (W - L - R) / Math.max(1, n / every) + 6), x(i), H - 8); } });
    series.forEach((s) => {
      ctx.strokeStyle = s.color; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.beginPath();
      let started = false;
      s.values.forEach((v, i) => {
        if (v === null || v === undefined) { started = false; return; }
        if (!started) { ctx.moveTo(x(i), y(v)); started = true; } else ctx.lineTo(x(i), y(v));
      });
      ctx.stroke();
      s.values.forEach((v, i) => {
        if (v === null || v === undefined) return;
        ctx.beginPath(); ctx.arc(x(i), y(v), 2.6, 0, Math.PI * 2);
        ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = s.color; ctx.lineWidth = 1.8; ctx.stroke();
      });
    });
    if (series.length > 1) {
      let lx = L; const ly = H - 24;
      series.forEach((s) => { ctx.fillStyle = s.color; ctx.fillRect(lx, ly - 8, 9, 3); ctx.fillStyle = PNG_INK; ctx.textAlign = 'left'; ctx.fillText(s.name, lx + 13, ly - 3); lx += 13 + ctx.measureText(s.name).width + 18; });
    }
  }
  function pngDonut(ctx, opts, W, H) {
    const items = opts.items || [];
    const total = opts.total || U.sum(items, (it) => it.value);
    const cx = 110, cy = H / 2, r = Math.min(86, H / 2 - 18);
    ctx.lineWidth = 26; ctx.strokeStyle = '#eef0f6';
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    let angle = -Math.PI / 2;
    items.forEach((it, i) => {
      const frac = total ? it.value / total : 0;
      if (frac <= 0) return;
      ctx.strokeStyle = cc(it.label) || tc(it.color) || color(it.label, i);
      ctx.beginPath(); ctx.arc(cx, cy, r, angle, angle + frac * Math.PI * 2); ctx.stroke();
      angle += frac * Math.PI * 2;
    });
    ctx.fillStyle = PNG_INK; ctx.textAlign = 'center'; ctx.font = '700 22px Inter, sans-serif';
    ctx.fillText(opts.title !== undefined ? String(opts.title) : U.fmtShort(total), cx, cy + 2);
    ctx.font = '11px Inter, sans-serif'; ctx.fillStyle = PNG_DIM;
    ctx.fillText(opts.subtitle || 'Total', cx, cy + 18);
    let ly = Math.max(24, cy - items.length * 11);
    ctx.textAlign = 'left';
    items.forEach((it, i) => {
      ctx.fillStyle = cc(it.label) || tc(it.color) || color(it.label, i); ctx.fillRect(230, ly - 9, 10, 10);
      ctx.fillStyle = PNG_INK; ctx.font = '12px Inter, sans-serif';
      ctx.fillText(truncText(ctx, it.label, W - 380), 246, ly);
      ctx.font = '700 12px Inter, sans-serif';
      const val = fmtVal(it.value, opts.format);
      ctx.fillText(val, W - 130, ly);
      ctx.font = '11px Inter, sans-serif'; ctx.fillStyle = PNG_DIM;
      ctx.fillText(U.fmtPct(total ? (it.value / total) * 100 : 0), W - 62, ly);
      ly += 22;
    });
  }
  function pngHbars(ctx, opts, W, H) {
    const items = opts.items || [];
    const max = opts.max || Math.max(1, ...items.map((it) => Math.max(it.value || 0, it.compare || 0)));
    const rowH = Math.min(38, (H - 12) / Math.max(1, items.length));
    items.forEach((it, i) => {
      const y = 8 + i * rowH;
      ctx.font = '10px Inter, sans-serif'; ctx.fillStyle = PNG_DIM; ctx.textAlign = 'left';
      ctx.fillText(String(i + 1), 8, y + rowH / 2 + 3);
      ctx.font = '12px Inter, sans-serif'; ctx.fillStyle = PNG_INK;
      ctx.fillText(truncText(ctx, it.label, 180), 24, y + rowH / 2 + 4);
      const trackX = 214, trackW = W - trackX - 120;
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(trackX, y + rowH / 2 - 5, trackW, 10);
      if (it.compare !== undefined && it.compare !== null) {
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(trackX, y + rowH / 2 - 5, trackW * Math.max(0, it.compare / max), 10);
      }
      ctx.fillStyle = cc(it.label) || tc(it.color) || PALETTE[i % PALETTE.length];
      ctx.fillRect(trackX, y + rowH / 2 - 5, trackW * Math.max(0, (it.value || 0) / max), 10);
      ctx.font = '700 12px Inter, sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = PNG_INK;
      ctx.fillText(fmtVal(it.value || 0, opts.format), W - 12, y + rowH / 2 + 4);
    });
  }
  /** Render chart `cid` to a PNG and download it. */
  function download(cid, filename) {
    const spec = specs.get(cid);
    if (!spec) return;
    const opts = spec.opts || spec;
    let W = 760, H = 400;
    if (spec.kind === 'bars') H = Math.max(260, (opts.height || 220) + 70);
    if (spec.kind === 'lines') H = Math.max(260, (opts.height || 240) + 60);
    if (spec.kind === 'hbars') H = Math.max(120, (opts.items || []).length * 38 + 20);
    if (spec.kind === 'donut') { W = 560; H = Math.max(200, Math.max(170, (opts.size || 170) + 30), ((opts.items || []).length * 22) + 40); }
    const { c, ctx } = pngCanvas(W, H);
    ctx.fillStyle = PNG_INK; ctx.font = '700 13px Inter, sans-serif'; ctx.textAlign = 'left';
    try {
      if (spec.kind === 'bars') pngBars(ctx, opts, W, H);
      else if (spec.kind === 'lines') pngLines(ctx, opts, W, H);
      else if (spec.kind === 'donut') pngDonut(ctx, opts, W, H);
      else if (spec.kind === 'hbars') pngHbars(ctx, opts, W, H);
      else return;
    } catch (err) { console.error('chart png', err); if (U.toast) U.toast('Chart PNG nahi ban paya', 'err'); return; }
    const name = `${filename || 'chart'}.png`;
    if (c.toBlob) c.toBlob((b) => U.downloadBlob(name, b), 'image/png');
    else U.downloadBlob(name, new Blob([c.toDataURL('image/png')], { type: 'image/png' }));
  }

  FF.charts = { PALETTE, COLORS, CLASS_COLORS: CLS, classColor: cc, syncPackPalette, color, bars, hbars, donut, lines, mount, legend, spark, download };
})(window.FF);
