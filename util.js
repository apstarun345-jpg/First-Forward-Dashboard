/* Shared helpers: formatting, dates, DOM, CSV export, toast, tooltip. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';

  const fmtInt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
  const fmtDec1 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1, minimumFractionDigits: 0 });
  const fmtDec2 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function clean(text) { return String(text ?? '').trim(); }

  function num(value) {
    if (value === null || value === undefined) return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const text = String(value).replace(/[,\s%₹]/g, '').trim();
    if (!text || text === '-' || text === '—' || /^na$/i.test(text)) return null;
    if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(text)) return null;
    const n = Number(text);
    return Number.isFinite(n) ? n : null;
  }
  function fmt(value, decimals) {
    const n = typeof value === 'number' ? value : num(value);
    if (n === null || !Number.isFinite(n)) return '—';
    if (decimals === 2) return fmtDec2.format(n);
    if (decimals) return fmtDec1.format(n);
    return fmtInt.format(n);
  }
  function fmtShort(n) {
    if (n === null || n === undefined || !Number.isFinite(n)) return '—';
    const a = Math.abs(n);
    if (a >= 1e7) return (n / 1e7).toFixed(2).replace(/\.?0+$/, '') + ' Cr';
    if (a >= 1e5) return (n / 1e5).toFixed(2).replace(/\.?0+$/, '') + ' L';
    if (a >= 10000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
    return fmtInt.format(n);
  }
  function pctOf(part, total) {
    if (!total) return null;
    return (part / total) * 100;
  }
  function growth(current, previous) {
    if (previous === null || previous === undefined || !previous) return null;
    return ((current - previous) / Math.abs(previous)) * 100;
  }
  function fmtPct(p, decimals) {
    if (p === null || p === undefined || !Number.isFinite(p)) return '—';
    return `${p.toFixed(decimals === undefined ? 1 : decimals)}%`;
  }
  function fmtSigned(p, decimals) {
    if (p === null || p === undefined || !Number.isFinite(p)) return '—';
    const d = decimals === undefined ? 1 : decimals;
    return `${p > 0 ? '+' : ''}${p.toFixed(d)}%`;
  }
  function deltaHtml(p, opts) {
    const o = opts || {};
    if (p === null || p === undefined || !Number.isFinite(p)) return `<span class="delta flat">— ${esc(o.suffix || '')}</span>`;
    const cls = p > 0.05 ? 'up' : p < -0.05 ? 'down' : 'flat';
    const arrow = cls === 'up' ? '▲' : cls === 'down' ? '▼' : '•';
    return `<span class="delta ${cls}">${arrow} ${fmtSigned(p, o.decimals)} ${esc(o.suffix || '')}</span>`;
  }
  /** Signed % with colour — minus RED, plus GREEN + bold (site-wide rule). */
  function pctHtml(p, opts) {
    const o = opts || {};
    if (p === null || p === undefined || !Number.isFinite(p)) return '<span class="dim">—</span>';
    const d = o.decimals === undefined ? 1 : o.decimals;
    const cls = p > 0 ? 'pos' : p < 0 ? 'neg' : 'flat';
    const arrow = o.arrows === false ? '' : (p > 0 ? '▲ ' : p < 0 ? '▼ ' : '');
    return `<span class="pct ${cls}">${arrow}${p > 0 ? '+' : ''}${p.toFixed(d)}%</span>`;
  }

  // ---- 🎯 suggested dispatch (run-rate based) ---------------------------------
  /** Kitne din ka suggestion banana hai — Settings → ⚙️ Alert modify me set hota hai. */
  function suggestDays() {
    try { return Number(FF.config && FF.config.features && FF.config.features.suggestDays) || 15; } catch { return 15; }
  }
  /** How dikhaye — 'both' (default: stock − aur without stock dono) | 'net' | 'gross'. */
  function suggestMode() {
    try {
      const m = FF.config && FF.config.features && FF.config.features.suggestMode;
      return m === 'net' || m === 'gross' ? m : 'both';
    } catch { return 'both'; }
  }
  /** Net requirement = avg/day × din − stock (stock ghatane ke baad). */
  function suggestNet(avg, stock, days) {
    const d = days || suggestDays();
    return Math.max(0, Math.ceil((Number(avg) || 0) * d - (Number(stock) || 0)));
  }
  /** Gross requirement = avg/day × din (without stock ghataye — pure run-rate need). */
  function suggestGross(avg, days) {
    const d = days || suggestDays();
    return Math.max(0, Math.ceil((Number(avg) || 0) * d));
  }
  /** 📐 RUN-RATE (poori site ka ek hi formula) — user ki FF + GV Google Sheet jaisa:
        run-rate = (data wale) month ka total issue ÷ (aaj ki date − 1)
      ⚠️ v3.31 fix: "aaj − 1" ab ek DATE hai, sirf din ka number nahi. Pehle `max(1, aaj.getDate() − 1)` tha —
      1 tareekh ko 1 − 1 = 0 → 1 din, jabki FF sheet (kal = 30 Sep tak ka data) pura September ÷ 30 karti hai.
      Isliye 1 tareekh ko run-rate, Required, WITH / W/O stock dispatch sab ~30× bade aate the.
        FF (T+1 data) → din = jis din tak FF ka data aaya (EIR latest / REPORT ka 7-day header), kabhi
                        (aaj − 1) se aage nahi. 1 Oct → 30 Sep → 30 din, data month = September.
        GV (live)     → data month = is month → max(1, aaj − 1) (GV sheet jaisa) · aaj abhi GV no data aaya
                        aur pichhla month hi latest hai (1 tareekh subah) → us month ke poore din.
      runRateDays(now?, ch?) · runRate(issued, ch?) — ch: 'ff' (default) | 'gv'. */
  const DAY_MS = 86400e3;
  const sod = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const isGvCh = (ch) => /^gv/i.test(String(ch || '').trim());
  function ffLagCfg() {
    const raw = typeof FF !== 'undefined' && FF.config ? FF.config.ffIssuanceLagDays : undefined;
    const n = Number(raw);
    return raw === undefined || raw === null || raw === '' || !Number.isFinite(n) || n < 0 ? 1 : Math.floor(n);
  }
  /** FF ka data kis din tak ho sakta hai: aaj − lag (kam se kam 1 — sheet bhi DAY(TODAY()−1) se ginti hai). */
  function ffCapDate(now) { return addDays(sod(now instanceof Date ? now : new Date()), -Math.max(1, ffLagCfg())); }
  /** REPORT "Performance In 7 Days" header (e.g. "30/Sep", "30-Sep-2026", "Sep 30", "30/09", Date(2026,8,30))
      → Date. Saal na ho to sabse naya saal jisme date `ref` se aage na jaaye (1 Jan ko "31/Dec" = pichhla saal). */
  function parseDayLabel(label, ref) {
    const t = clean(label);
    if (!t) return null;
    let mt = t.match(/Date\((\d{4}),(\d{1,2}),(\d{1,2})/);
    if (mt) return new Date(+mt[1], +mt[2], +mt[3]);
    mt = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (mt) return new Date(+mt[1], +mt[2] - 1, +mt[3]);
    let d = 0, m = -1, y = null;
    if ((mt = t.match(/(\d{1,2})[\s/.\-]*([A-Za-z]{3,})\.?(?:[\s/.\-,]+(\d{2,4}))?/))) { d = +mt[1]; m = monthIndex(mt[2]); y = mt[3] ? +mt[3] : null; }
    else if ((mt = t.match(/([A-Za-z]{3,})\.?[\s/.\-]*(\d{1,2})(?:[\s/.\-,]+(\d{2,4}))?/))) { m = monthIndex(mt[1]); d = +mt[2]; y = mt[3] ? +mt[3] : null; }
    else if ((mt = t.match(/^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2,4}))?$/))) { d = +mt[1]; m = +mt[2] - 1; y = mt[3] ? +mt[3] : null; }
    if (!(d >= 1 && d <= 31) || !(m >= 0 && m <= 11)) return null;
    if (y !== null && y < 100) y += 2000;
    const base = ref instanceof Date ? ref : new Date();
    if (y === null) { y = base.getFullYear(); if (new Date(y, m, d) > addDays(sod(base), 1)) y -= 1; }
    const out = new Date(y, m, d);
    return out.getMonth() === m ? out : null;
  }
  /** Only din ka number (label me month nahi) → `cap` ke month me; cap se aage ho to pichhle month me. */
  function dayOnOrBefore(cap, day) {
    let d = new Date(cap.getFullYear(), cap.getMonth(), day);
    if (d > cap || d.getMonth() !== cap.getMonth()) {
      const pm = new Date(cap.getFullYear(), cap.getMonth() - 1, 1);
      d = new Date(pm.getFullYear(), pm.getMonth(), Math.min(day, new Date(pm.getFullYear(), pm.getMonth() + 1, 0).getDate()));
    }
    return d;
  }
  /** FF EIR (authoritative ledger) ka latest din ≤ cap — performance isi se current month chunta hai. */
  const eirLatestCache = { ref: null, len: -1, cap: '', value: null };
  function ffEirLatest(cap) {
    const S = typeof FF !== 'undefined' ? FF.store : null;
    if (!S || typeof S.get !== 'function') return null;
    let daily = null;
    try { daily = S.get('daily'); } catch { daily = null; }
    if (!Array.isArray(daily) || !daily.length) return null;
    const capKey = cap ? dateKey(cap) : '9999-12-31';
    const c = eirLatestCache;
    if (c.ref === daily && c.len === daily.length && c.cap === capKey) return c.value;
    let best = '';
    for (const r of daily) {
      if (!r || r.channel === 'GV Partner') continue;
      const k = r.key || (r.d instanceof Date ? dateKey(r.d) : '');
      if (k && k > best && k <= capKey) best = k;
    }
    c.ref = daily; c.len = daily.length; c.cap = capKey; c.value = best ? fromDateKey(best) : null;
    return c.value;
  }
  /** GV data ka latest din (live GV Master / EIR) — 15s cache (har agent par dobara scan na ho). */
  const gvLatestCache = { at: 0, value: null };
  function gvLatest(force) {
    if (!force && Date.now() - gvLatestCache.at < 15000) return gvLatestCache.value;
    let v = null;
    try { const G = typeof FF !== 'undefined' ? FF.gv : null; v = G && typeof G.latestDate === 'function' ? G.latestDate() : null; } catch { v = null; }
    gvLatestCache.at = Date.now(); gvLatestCache.value = v instanceof Date && !isNaN(v) ? sod(v) : null;
    return gvLatestCache.value;
  }
  /** Basis object — { ch, day, days, date, key, ym, monthDays, back, label, shortLabel, live, fromReport, fromEir, fromData, capped, sheetLabel }. */
  function mkBasis(now, date, extra) {
    const e = extra || {};
    const days = Math.max(1, Number(e.days) || date.getDate());
    const back = Math.max(0, Math.round((sod(now) - sod(date)) / DAY_MS));
    return {
      live: false, sheetLabel: '', fromReport: false, fromEir: false, fromData: false, capped: false, ...e,
      day: date.getDate(), days, back, date, key: dateKey(date), ym: ymKey(date), monthDays: daysInMonth(ymKey(date)),
      label: `${dateKey(date)} (${weekday(date)})`, shortLabel: labelDate(date)
    };
  }
  function ffBasis(now) {
    const cap = ffCapDate(now);
    const P = (typeof FF !== 'undefined' && FF.pages && FF.pages.performance) || null;
    let sheetLabel = '', sheetDay = 0;
    try { const labels = (P && P.dayLabels && P.dayLabels()) || []; sheetLabel = clean(labels[labels.length - 1]); } catch { sheetLabel = ''; }
    try { sheetDay = Number(P && P.daysElapsed && P.daysElapsed()) || 0; } catch { sheetDay = 0; }
    let date = null, src = '';
    const eir = ffEirLatest(cap);
    if (eir) { date = eir; src = 'eir'; }
    if (!date) { const d = parseDayLabel(sheetLabel, cap); if (d) { date = d; src = 'report'; } }
    if (!date && sheetDay >= 1 && sheetDay <= 31) { date = dayOnOrBefore(cap, sheetDay); src = 'report'; }
    const fromData = !!date;
    if (!date) date = cap;
    let capped = false;
    if (date > cap) { date = cap; capped = true; }                    // aaj ka adhoora data kabhi count nahi
    return mkBasis(now, sod(date), { ch: 'ff', live: false, sheetLabel, fromReport: src === 'report', fromEir: src === 'eir', fromData, capped, days: date.getDate() });
  }
  function gvBasis(now, force) {
    const today = sod(now);
    const latest = gvLatest(force);
    let date = latest && latest <= today ? latest : today;
    // v3.125.28 — Mahine ki 1 tareekh: run-rate ke liye "aaj − 1" = 0 din → the whole of last month hi basis (site ka report month).
    if (today.getDate() === 1) { const y = new Date(today); y.setDate(0); date = y; }
    const sameMonth = date.getFullYear() === today.getFullYear() && date.getMonth() === today.getMonth();
    const days = sameMonth ? Math.max(1, today.getDate() - 1) : date.getDate();
    return mkBasis(now, sameMonth ? today : date, { ch: 'gv', live: true, fromData: !!latest, days });
  }
  const basisCache = { ff: null, gv: null };
  function basisSig(gv) {
    if (gv) return `gv|${(gvLatest() || '').toString()}`;
    const P = (typeof FF !== 'undefined' && FF.pages && FF.pages.performance) || null;
    let lab = '', day = '', len = 0;
    try { const l = (P && P.dayLabels && P.dayLabels()) || []; lab = l[l.length - 1] || ''; day = String((P && P.daysElapsed && P.daysElapsed()) || ''); } catch { /* */ }
    try { const d = FF.store && FF.store.get && FF.store.get('daily'); len = Array.isArray(d) ? d.length : 0; } catch { len = 0; }
    return `ff|${lab}|${day}|${len}`;
  }
  /** 📅 Channel-wise data basis (ek hi jagah) — opts: { now: Date, force: true }. */
  function dataBasis(ch, opts) {
    const o = opts || {};
    const gv = isGvCh(ch);
    const k = gv ? 'gv' : 'ff';
    const custom = o.now instanceof Date;
    const now = custom ? o.now : new Date();
    const sig = custom ? '' : basisSig(gv);
    const c = basisCache[k];
    if (!o.force && !custom && c && Date.now() - c.at < 30000 && c.sig === sig && c.day === dateKey(now)) return c.value;
    const value = gv ? gvBasis(now, custom || !!o.force) : ffBasis(now);
    if (!custom) basisCache[k] = { at: Date.now(), sig, day: dateKey(now), value };
    return value;
  }
  function runRateDays(now, ch) {
    if (typeof now === 'string' && ch === undefined) { ch = now; now = undefined; }
    return dataBasis(ch, { now: now instanceof Date ? now : undefined }).days;
  }
  /** runRate(issued) · runRate(issued, 'gv') · runRate(issued, date) · runRate(issued, date, 'gv') */
  function runRate(issued, a, b) {
    let now, ch;
    if (typeof a === 'string') ch = a; else { now = a; ch = b; }
    const days = Number(((FF.util && FF.util.runRateDays) || runRateDays)(now, ch)) || 1;
    return (Number(issued) || 0) / Math.max(1, days);
  }
  /** 📅 FF basis (REPORT / EIR) — old naam; ab month-aware. */
  function reportBasis(opts) { return channelBasis('ff', opts); }
  /** 📅 Channel-wise basis — 'gv' (ya 'GV Partner') = LIVE · remaining sab (FF) = kal tak ka data. */
  function channelBasis(ch, opts) {
    const o = opts || {};
    const b = dataBasis(ch, o);
    // Tests / special pages `U.runRateDays` ko stub karte hain — tab bhi sab jagah ek hi divisor rahe.
    const fn = typeof FF !== 'undefined' && FF.util && FF.util.runRateDays;
    if (fn && fn !== runRateDays) { const d = Number(fn(o.now, isGvCh(ch) ? 'gv' : 'ff')); if (d > 0 && d !== b.days) return { ...b, days: d }; }
    return b;
  }
  /** 🗣️ Basis ki line — simple bhasha me, "T-1" jaisa technical shabd nahi. */
  function basisText(ch, b) {
    const live = b ? !!b.live : isGvCh(ch);
    const bb = b || channelBasis(live ? 'gv' : 'ff');
    const thisMonth = bb.ym === ymKey(new Date());
    return live
      ? `Live data — aaj tak ka data (${esc(bb.shortLabel)}) · run-rate ÷ ${bb.days} din (aaj − 1)${thisMonth ? '' : ` · ${esc(labelYM(bb.ym))} ka poora data`}`
      : `Data till ${esc(bb.shortLabel)} — today data arrives tomorrow, isliye run-rate ${bb.days} din ka${thisMonth ? '' : ` (${esc(labelYM(bb.ym))} ka poora mahina)`}`;
  }
  /** 🔮 Month-end projection: (issued ÷ basis din) × us month ke din. */
  function projectMonthEnd(issued, elapsed, ym) {
    const n = Number(issued) || 0;
    if (n <= 0) return 0;
    const days = Number(elapsed) > 0 ? Number(elapsed) : reportBasis().days;
    const total = ym && /^\d{4}-\d{2}$/.test(String(ym)) ? daysInMonth(ym) : 30;
    return Math.round((n / days) * total);
  }
  /** 🚚 Dispatch calculation ek jagah: rate = cur ÷ (today−1) · required = rate × suggestDays ·
      net (WITH stock) = required − stock · gross (W/O stock) = required · cover = stock ÷ rate din.
      `elapsed` diya ho to usi basis par; warna `ch` ('ff' | 'gv') ka basis (runRateDays). */
  function dispatchCalc(o) {
    o = o || {};
    const days = o.days || suggestDays();
    const cur = Number(o.cur) || 0, last = Number(o.last) || 0, stock = Number(o.stock) || 0;
    const elapsed = Number(o.elapsed) > 0 ? Number(o.elapsed) : (((FF.util && FF.util.runRateDays) || runRateDays)(undefined, o.ch));
    const rate = cur / elapsed;
    const required = Math.max(0, Math.ceil(rate * days));
    return {
      days, elapsed, cur, last, stock, rate, required,
      net: Math.max(0, Math.ceil(rate * days - stock)),
      gross: required,
      cover: rate > 0 ? stock / rate : null,
      growth: last > 0 ? ((cur - last) / last) * 100 : null
    };
  }
  /** Dono criteria ek saath: { days, mode, net (stock −), gross (without stock) }. */
  function suggestPair(avg, stock) {
    const days = suggestDays();
    return { days, mode: suggestMode(), net: suggestNet(avg, stock, days), gross: suggestGross(avg, days) };
  }
  /** Inline dispatch quantities — gross is explicitly labelled and visually prominent. */
  function sugCell(net, gross, chipClass) {
    const mode = suggestMode();
    const chip = (n, cls) => `<b class="sug-chip${cls ? ` ${cls}` : ''}${chipClass ? ` ${chipClass}` : ''}">${fmt(n)}</b>`;
    const grossBlock = `<span class="sug-result gross" title="Run-rate × target days; stock is not subtracted"><small>Without subtracting stock</small>${chip(gross, 'wo')}</span>`;
    const netBlock = `<span class="sug-result net" title="Required quantity after subtracting stock"><small>After stock</small>${chip(net)}</span>`;
    if (mode === 'net') return netBlock;
    if (mode === 'gross') return grossBlock;
    return `<span class="sug-pair">${netBlock}${grossBlock}</span>`;
  }
  /** Compact inline text (suggestions / kundli ke liye) — "net · w/o gross". */
  function sugText(net, gross) {
    const mode = suggestMode();
    if (mode === 'net') return fmt(net);
    if (mode === 'gross') return `w/o ${fmt(gross)}`;
    return `${fmt(net)} · w/o ${fmt(gross)}`;
  }

  // ---- dates -----------------------------------------------------------------
  const pad2 = (n) => String(n).padStart(2, '0');
  function monthIndex(name) {
    const n = clean(name).toLowerCase().slice(0, 3);
    return MONTHS.findIndex((m) => m.toLowerCase() === n);
  }
  function parseDate(value) {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date) return isNaN(value) ? null : value;
    const s = clean(value);
    let m;
    if ((m = s.match(/^Date\((\d{4}),(\d{1,2}),(\d{1,2})/))) return new Date(+m[1], +m[2], +m[3]);
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T].*)?$/))) return new Date(+m[1], +m[2] - 1, +m[3]);
    if ((m = s.match(/^(\d{1,2})[-/ .]([A-Za-z]{3,9})[-/ .,]*(\d{2,4})?/))) {
      const mi = monthIndex(m[2]);
      if (mi >= 0) {
        let y = m[3] ? +m[3] : new Date().getFullYear();
        if (y < 100) y += 2000;
        return new Date(y, mi, +m[1]);
      }
    }
    if ((m = s.match(/^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/))) {
      const mi = monthIndex(m[1]);
      if (mi >= 0) return new Date(+m[3], mi, +m[2]);
    }
    if ((m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:[ T].*)?$/))) {
      let y = +m[3]; if (y < 100) y += 2000;
      return new Date(y, +m[2] - 1, +m[1]); // dd-mm-yyyy (Indian format)
    }
    const d = new Date(s);
    return isNaN(d) ? null : d;
  }
  // "September26" / "Sep-26" / "2026-09" → "2026-09"
  function parseMonthKey(value) {
    const s = clean(value);
    let m;
    if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) return `${m[1]}-${pad2(+m[2])}`;
    if ((m = s.match(/^([A-Za-z]{3,9})[-\s']?(\d{2,4})$/))) {
      const mi = monthIndex(m[1]);
      if (mi < 0) return null;
      let y = +m[2]; if (y < 100) y += 2000;
      return `${y}-${pad2(mi + 1)}`;
    }
    const d = parseDate(s);
    return d ? ymKey(d) : null;
  }
  function ymKey(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`; }
  /** 📅 v3.125.28 — Report date = aaj − lag (EIR / bank report 1 din peeche aati hai). 1 Nov ko report 31 Oct tak → "current month" = October.
   *  Poori site me "this month" ka matlab yahi hai (FF.config.ffIssuanceLagDays, default 1). */
  function reportDate(now) {
    const d = now instanceof Date ? new Date(now) : new Date();
    const lag = Math.max(0, Number(typeof FF !== 'undefined' && FF.config && FF.config.ffIssuanceLagDays != null ? FF.config.ffIssuanceLagDays : 1) || 0);
    d.setDate(d.getDate() - (Number.isFinite(lag) ? lag : 1));
    return d;
  }
  function reportYm(now) { return ymKey(reportDate(now)); }
  /** 🏷️ v3.125.33 — Site ki class = TVC (tag vehicle class), sirf VC4 / VC20 alag (CCH se). CCH → TVC: Settings → TVC mapping
   *  (FF.config.tvcGroups: 4 = VC4/VC20 · 5 = VC5/VC9 · 6 = VC8/VC11 · 7 = VC7/VC10 · 12 = VC12/13/14 · 16 = VC16/17).
   *  "VC10" → "VC7" · "VC13" → "VC12" · "VC20" → "VC20" · "4" → "VC4". Mapping me na ho to waisa hi. */
  let tvcMemo = { src: null, map: null };
  function tvcClass(raw) {
    const c = String(raw == null ? '' : raw).toUpperCase().replace(/\s+/g, '');
    if (!c) return c;
    const k = /^\d+$/.test(c) ? `VC${c}` : c;
    if (k === 'VC20' || k === 'VC4') return k;
    const groups = (typeof FF !== 'undefined' && FF.config && FF.config.tvcGroups) || [];
    if (tvcMemo.src !== groups) {
      const map = new Map();
      groups.forEach((g) => { const t = `VC${String(g.tvc).replace(/\D/g, '')}`; (g.cch || []).forEach((x) => { const y = String(x).toUpperCase().replace(/\s+/g, ''); if (y !== 'VC20') map.set(y, t); }); });
      tvcMemo = { src: groups, map };
    }
    return tvcMemo.map.get(k) || k;
  }
  function dateKey(d) { return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
  function fromDateKey(key) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); }
  const ymMemo = new Map();
  function ymParts(key) { let p = ymMemo.get(key); if (!p) { const [y, m] = key.split('-').map(Number); p = [y, m]; if (ymMemo.size > 500) ymMemo.clear(); ymMemo.set(key, p); } return { y: p[0], m: p[1] }; }
  // 🌐 महीने / दिन के नाम भी भाषा के हिसाब से (Hinglish = source, English / हिंदी local)
  const MONTHS_HI = ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुल', 'अग', 'सित', 'अक्तू', 'नव', 'दिस'];
  const MONTHS_LONG_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्तूबर', 'नवंबर', 'दिसंबर'];
  const DAYS_HI = ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'];
  const monthList = (long) => (uiLang() === 'hi' ? (long ? MONTHS_LONG_HI : MONTHS_HI) : (long ? MONTHS_LONG : MONTHS));
  const dayList = () => (uiLang() === 'hi' ? DAYS_HI : DAYS);
  /** फ़िल्टर/चार्ट की भाषा पकड़ो ताकि नया label सही भाषा में बने. */
  function uiLang() {
    try {
      return localStorage.getItem('ff_lang') === 'hi' ? 'hi' : 'en';
    } catch { return 'en'; }
  }
  function labelYM(key, long) {
    if (!key) return '—';
    const { y, m } = ymParts(key);
    return `${monthList(long)[m - 1]} ${y}`;
  }
  function labelDate(d, withYear) {
    if (!d) return '—';
    return `${pad2(d.getDate())} ${monthList(false)[d.getMonth()]}${withYear ? ' ' + d.getFullYear() : ''}`;
  }
  function labelDateKey(key, withYear) { return labelDate(fromDateKey(key), withYear); }
  function weekday(d) { return dayList()[d.getDay()]; }
  function daysInMonth(key) { const { y, m } = ymParts(key); return new Date(y, m, 0).getDate(); }
  function prevMonthKey(key) { const { y, m } = ymParts(key); return m === 1 ? `${y - 1}-12` : `${y}-${pad2(m - 1)}`; }
  function nextMonthKey(key) { const { y, m } = ymParts(key); return m === 12 ? `${y + 1}-01` : `${y}-${pad2(m + 1)}`; }
  // ISO-week Monday for a date
  function weekStart(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const day = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - day);
    return x;
  }
  /** "00:07:26" / "12:07:26 am" → "12:07 AM" (issue time in the tables) */
  function clock12(v) {
    const m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/.exec(String(v == null ? '' : v)); if (!m || Number(m[1]) > 23) return '';
    if (m[3]) return `${Number(m[1])}:${m[2]} ${m[3].toUpperCase()}`;
    const h = Number(m[1]); return `${((h + 11) % 12) + 1}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
  }
  function timeLabel(ts) {
    if (!ts) return '';
    return new Date(ts).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  // ---- 🏷️ Barcode / serial (dash symbol ke saath) ------------------------------------------------
  // Sheet me barcode ek 16-digit number hota hai (6000000110000000 jaisa). Field me padhne,
  // bolne aur scan karne me aasaani ke liye use hamesha 6-3-7 me dikhate hain:
  //   608116-011-0558601
  // Search hamesha dono format me chalti hai (clean() dash hata deta hai), sirf display format hai.
  const digitsOnly = (v) => String(v ?? '').replace(/\D/g, '');
  /** 16-digit barcode ko 6-3-7 me dikhao (608116-011-0558601). Baaki values waise hi rehti hain. */
  function barcode(v) {
    const raw = clean(v);
    if (!raw) return '';
    // Sheet me kabhi number, kabhi text — dono handle karo:
    //   • 6081160110558601      → 608116-011-0558601
    //   • 608116-011-0558601    → wahi (normalise ho kar)
    //   • 6.08116E+15 (number format) → exact digits
    //   • "BC123" / tag ID jaise alphanumeric → chhoo mat
    let text = raw;
    const sci = /^-?\d(?:\.\d+)?e\+?\d+$/i.test(text);
    if (sci) { const n = Number(text); if (Number.isFinite(n)) text = BigInt(Math.round(n)).toString(); }
    if (!/^[\d\s.-]+$/.test(text)) return raw;
    const d = digitsOnly(text.replace(/\.\d+$/, '')); // trailing .0 hata do
    if (!d) return raw;
    const grouped = (x) => `${x.slice(0, 6)}-${x.slice(6, 9)}-${x.slice(9)}`;
    if (d.length === 16) return grouped(d);
    // 17-20 digit bhi 6-3-rest group me — sheet me kabhi kabhi extra digit hota hai.
    if (d.length >= 17 && d.length <= 20) return grouped(d);
    return raw;
  }
  /** Barcode ko comparison/search ke liye normalize karo — sirf digits/alnum (dash, space hata do). */
  const barcodeKey = (v) => clean(v).toUpperCase().replace(/[^A-Z0-9]/g, '');

  // ---- collections -----------------------------------------------------------
  function sum(list, getter) {
    let total = 0;
    for (const item of list) { const v = getter ? getter(item) : item; if (typeof v === 'number' && Number.isFinite(v)) total += v; }
    return total;
  }
  function groupSum(list, keyFn, valueFn) {
    const map = new Map();
    for (const item of list) {
      const k = keyFn(item);
      if (k === null || k === undefined || k === '') continue;
      map.set(k, (map.get(k) || 0) + (valueFn ? valueFn(item) : 1));
    }
    return map;
  }
  function topEntries(map, n) {
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n || map.size);
  }
  function sortBy(list, getter, desc) {
    return [...list].sort((a, b) => {
      const x = getter(a), y = getter(b);
      if (x === y) return 0;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      return (x < y ? -1 : 1) * (desc ? -1 : 1);
    });
  }
  function uniq(list) { return [...new Set(list)]; }

  // ---- DOM -------------------------------------------------------------------
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return [...(root || document).querySelectorAll(sel)]; }
  function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  function debounce(fn, ms) {
    let timer = null;
    return function (...args) { clearTimeout(timer); timer = setTimeout(() => fn.apply(this, args), ms); };
  }

  // Consistent async button feedback. Cloud-backed saves can take a few seconds; disabling the
  // button + showing a real spinner makes it clear that the request is progressing (not hung).
  const busyButtons = new WeakMap();
  function setButtonBusy(button, busy, label) {
    if (!button) return false;
    if (busy) {
      if (busyButtons.has(button)) return false;
      busyButtons.set(button, { html: button.innerHTML, disabled: button.disabled, aria: button.getAttribute('aria-busy') });
      button.classList.add('is-busy');
      button.setAttribute('aria-busy', 'true');
      button.disabled = true;
      if (label) button.textContent = label;
      return true;
    }
    const old = busyButtons.get(button);
    if (!old) return false;
    button.innerHTML = old.html;
    button.disabled = old.disabled;
    button.classList.remove('is-busy');
    if (old.aria === null) button.removeAttribute('aria-busy'); else button.setAttribute('aria-busy', old.aria);
    busyButtons.delete(button);
    return true;
  }
  async function withButtonBusy(button, action, label) {
    if (!setButtonBusy(button, true, label || 'Please wait…')) return undefined;
    try { return await (typeof action === 'function' ? action() : action); }
    finally { setButtonBusy(button, false); }
  }
  // toast(message, kind, opts) — opts.action = { label, run } shows an "Undo"-style button (7s window).
  function toast(message, kind, opts) {
    let el = $('#toast');
    if (!el) { el = h('<div id="toast" class="toast" hidden></div>'); document.body.appendChild(el); }
    // v3.125.550 — temporary server / network errors toast me kabhi raw (HTTP 429 / fetch failed) nahi
    if ((kind === 'err' || kind === 'warn' || kind === 'error') && /HTTP\s*(429|5\d\d)|\b429\b|Failed to fetch|NetworkError|Load failed|did not load|timed out/i.test(String(message))) { message = '⏳ The server is a bit busy — it will complete on its own shortly'; kind = 'warn'; }
    el.textContent = message;
    el.className = `toast ${kind || ''}`;
    const act = opts && opts.action;
    if (act && typeof act.run === 'function') {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'toast-act'; b.textContent = act.label || 'Undo';
      b.addEventListener('click', () => { el.hidden = true; clearTimeout(toast.timer); try { act.run(); } catch (e) { /* ignore */ } });
      el.appendChild(b);
    }
    el.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { el.hidden = true; }, act ? 7000 : 3000);
  }
  // ---- 🌀 loaders (v3.31) — alag-alag style, hamesha animate (Reduce motion me bhi; CSS dekho) ----------
  const LOADER_STYLES = ['ring', 'dots', 'bars', 'pulse', 'tag', 'orbit'];
  const LOADER_LABELS = { mix: 'Mix — a new style every time', ring: 'Ring (do ghoomte arcs)', dots: 'Dots (uchhalte)', bars: 'Bars (equalizer)', pulse: 'Pulse (radar)', tag: 'FASTag scan', orbit: 'Orbit (satellites)' };
  const LOADER_INNER = {
    ring: '<i></i><i></i>',
    dots: '<i></i><i></i><i></i>',
    bars: '<i></i><i></i><i></i><i></i><i></i>',
    pulse: '<i></i><i></i><b></b>',
    tag: '<span><b></b><em></em></span><i></i>',
    orbit: '<b></b><i></i><i></i>'
  };
  let loaderTurn = Math.floor(Math.random() * LOADER_STYLES.length);
  /** User ki pasand (♿ Accessibility panel) — 'mix' (default) = har loader par agla style. */
  function loaderPref() {
    try { const v = localStorage.getItem('ff_loader_style'); return v && (v === 'mix' || LOADER_STYLES.includes(v)) ? v : 'mix'; } catch { return 'mix'; }
  }
  function loaderStyle(style) {
    const want = style && (style === 'mix' || LOADER_STYLES.includes(style)) ? style : loaderPref();
    if (want !== 'mix') return want;
    loaderTurn = (loaderTurn + 1) % LOADER_STYLES.length;
    return LOADER_STYLES[loaderTurn];
  }
  /** Only animation (inline) — size: 'sm' | 'md' | 'lg'. */
  function loader(style, opts) {
    const o = opts || {};
    const s = loaderStyle(style);
    const size = o.size === 'sm' || o.size === 'md' || o.size === 'lg' ? ` ffl-${o.size}` : '';
    return `<span class="ffl ffl-${s}${size}" data-ffl="${s}" aria-hidden="true">${LOADER_INNER[s]}</span>`;
  }
  /** Blinking "…" (3 dots) — loading text ke saath. */
  const ellipsis = () => '<span class="ffl-ell" aria-hidden="true"><i>.</i><i>.</i><i>.</i></span>';
  function spinner(text, opts) {
    const o = opts || {};
    const t = String(text || 'Loading data from Google Sheet…').replace(/(\.\.\.|…)\s*$/, '');
    const sk = (o.size && o.size !== 'lg') || o.skeleton === false ? '' : '<div class="ux-sk ux-sk-card" aria-hidden="true"><div class="ux-sk-tiles"><b></b><b></b><b></b></div><i></i><i></i><i></i></div>';   // ✨ v213 shimmer skeleton
    return `<div class="loading" role="status" aria-live="polite">${loader(o.style, { size: o.size || 'lg' })}<div class="loading-text">${esc(t)}${ellipsis()}</div>${o.hint ? `<div class="loading-hint">${esc(o.hint)}</div>` : ''}${sk}</div>`;
  }
  const FASTAG_CLASSES = ['VC4', 'VC5', 'VC6', 'VC7', 'VC12', 'VC16', 'VC20', 'VC5+'];
  function classBadge(cls) {
    const c = String(cls || '').trim().toUpperCase();
    const sub = c === 'VC5+' ? 'vc5p' : c.toLowerCase();
    return `<span class="badge-vc ${esc(sub)}" data-vc="${esc(sub)}">${esc(c)}</span>`;
  }
  function skeletonKpis(count = 4) {
    const n = Math.max(1, Math.min(12, Number(count) || 4));
    let html = '<div class="sk-kpis" role="status" aria-busy="true">';
    for (let i = 0; i < n; i++) {
      html += '<div class="sk-kpi"><div class="sk-line sm"></div><div class="sk-line lg"></div><div class="sk-line xs"></div></div>';
    }
    return html + '</div>';
  }
  function skeletonTable(rows = 5, cols = 4) {
    const r = Math.max(1, Math.min(25, Number(rows) || 5));
    const c = Math.max(1, Math.min(10, Number(cols) || 4));
    let html = '<div class="sk-tbl-wrap" role="status" aria-busy="true"><table class="sk-tbl"><thead><tr>';
    for (let j = 0; j < c; j++) html += `<th><div class="sk-line ${j === 0 ? 'md' : 'sm'}"></div></th>`;
    html += '</tr></thead><tbody>';
    for (let i = 0; i < r; i++) {
      html += '<tr>';
      for (let j = 0; j < c; j++) html += `<td><div class="sk-line ${j === 0 ? 'md' : 'sm'}"></div></td>`;
      html += '</tr>';
    }
    return html + '</tbody></table></div>';
  }
  function errorBox(err, retryAttr) {
    const raw = err && err.message ? err.message : String(err);
    // v3.125.550 — technical / temporary errors (429, 5xx, network, "Data did not load") user ko kabhi nahi dikhte: friendly line + khud dobara try.
    const temp = /429|50\d|busy|timeout|timed out|fetch|network|did not load|failed to|abort|load nahi|temporar|try again|retry/i.test(raw) || Number(err && err.status) >= 429;
    const msg = temp ? 'Data will arrive shortly — retrying automatically…' : raw;
    const title = temp ? '⏳ Data is loading' : '⚠️ Data did not load';
    return `<div class="error-box${temp ? ' eb-soft' : ''}"><div class="error-title">${title}</div><div class="error-msg">${esc(msg)}</div>${retryAttr ? `<button class="btn" ${retryAttr}${temp ? ' data-eb-auto="1"' : ''}>${temp ? 'Try again now' : 'Retry'}</button>` : ''}</div>`;
  }
  // auto-retry: soft error box ka retry button khud dabta hai (max 6 baar, 4 s ke antar)
  try {
    setInterval(() => {
      document.querySelectorAll('.error-box.eb-soft [data-eb-auto]').forEach((b) => {
        const n = Number(b.dataset.ebN || 0); if (n >= 6 || !b.isConnected || b.dataset.ebBusy) return;
        b.dataset.ebN = String(n + 1); b.dataset.ebBusy = '1'; setTimeout(() => { try { b.click(); } catch (_) { /* gone */ } }, 100);
      });
    }, 4000);
  } catch (_) { /* optional */ }
  function emptyState(opts) {
    const o = opts || {};
    const icon = o.icon || '🔍';
    const title = o.title || 'No data found';
    const desc = o.desc || 'Change the filter or clear the search query and try again.';
    const act = o.action ? `<button type="button" class="btn btn-sm primary empty-btn" ${o.action.attr || ''}>${esc(o.action.label || 'Clear Filters')}</button>` : '';
    return `<div class="empty-state" role="status" data-icon="${esc(icon)}">
      <span class="empty-icon" aria-hidden="true">${icon}</span>
      <div class="empty-title">${esc(title)}</div>
      <div class="empty-desc">${esc(desc)}</div>
      ${act ? `<div class="empty-act">${act}</div>` : ''}
    </div>`;
  }
  /** Promise ka intezaar sirf `ms` tak: value mili to value, deadline/reject par `fallback`. Kabhi latakta ya throw nahi karta —
   *  underlying kaam peeche chalta rehta hai. "Loading" spinner ko hamesha ek hard limit dene ke liye (stock / ageing / drawers). */
  function within(promise, ms, fallback) {
    return new Promise((resolve) => {
      let done = false;
      const finish = (v) => { if (done) return; done = true; clearTimeout(timer); resolve(v); };
      const timer = setTimeout(() => finish(fallback), Math.max(0, Number(ms) || 0));
      Promise.resolve(promise).then(finish, () => finish(fallback));
    });
  }
  /** Event loop ko ek baar saans do — lambe loops (lakh rows indexing) ke beech UI freeze na ho.
   *  MessageChannel background tab me bhi 1 s throttle nahi hota (setTimeout hota hai). */
  const breathe = (() => {
    if (typeof MessageChannel === 'function') {
      try {
        const channel = new MessageChannel(), waiting = [];
        channel.port1.onmessage = () => { const next = waiting.shift(); if (next) next(); };
        if (typeof channel.port1.unref === 'function') channel.port1.unref();   // Node (tests): open port process ko zinda na rakhe
        return () => new Promise((resolve) => { waiting.push(resolve); channel.port2.postMessage(0); });
      } catch { /* niche setTimeout fallback */ }
    }
    return () => new Promise((resolve) => setTimeout(resolve, 0));
  })();
  // ---- instant file download UI -----------------------------------------------------------------
  // One download engine for PDF / CSV / XLSX / any Blob. The click itself stays synchronous so
  // mobile browsers have the best chance of honoring it, while the UI animation starts immediately.
  let downloadUi = null;
  let downloadUiTimer = 0;
  function getDownloadUi() {
    if (downloadUi && document.body.contains(downloadUi)) return downloadUi;
    const host = document.createElement('div');
    host.setAttribute('aria-live', 'polite');
    host.setAttribute('role', 'status');
    host.style.cssText = [
      'position:fixed','left:50%','top:50%','transform:translate(-50%,-50%)',
      'z-index:2147483647','display:none','width:min(330px,calc(100vw - 32px))',
      'padding:18px 20px','border-radius:18px','background:rgba(15,23,42,.96)',
      'box-shadow:0 18px 55px rgba(2,6,23,.32)','border:1px solid rgba(255,255,255,.12)',
      'color:#fff','font-family:system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif',
      'backdrop-filter:blur(14px)','-webkit-backdrop-filter:blur(14px)'
    ].join(';');
    host.innerHTML = [
      '<div style="display:flex;align-items:center;gap:12px">',
      '<div data-dl-spin style="width:24px;height:24px;border:3px solid rgba(255,255,255,.22);border-top-color:#60a5fa;border-radius:50%;flex:0 0 auto"></div>',
      '<div style="min-width:0;flex:1">',
      '<div data-dl-title style="font-weight:800;font-size:15px;line-height:1.2">Downloading…</div>',
      '<div data-dl-file style="margin-top:4px;font-size:11px;color:#cbd5e1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"></div>',
      '</div>',
      '</div>',
      '<div data-dl-track style="height:4px;background:rgba(255,255,255,.12);border-radius:999px;overflow:hidden;margin-top:13px">',
      '<div data-dl-bar style="height:100%;width:26%;background:linear-gradient(90deg,#22c55e,#38bdf8,#38bdf8);border-radius:999px"></div>',
      '</div>'
    ].join('');
    document.body.appendChild(host);
    downloadUi = host;

    const spin = host.querySelector('[data-dl-spin]');
    if (spin && typeof spin.animate === 'function') spin.animate(
      [{ transform:'rotate(0deg)' }, { transform:'rotate(360deg)' }],
      { duration:850, iterations:Infinity }
    );
    const bar = host.querySelector('[data-dl-bar]');
    if (bar && typeof bar.animate === 'function') bar.animate(
      [{ transform:'translateX(-140%)' }, { transform:'translateX(400%)' }],
      { duration:1050, iterations:Infinity, easing:'ease-in-out' }
    );
    return host;
  }
  function downloadStart(filename, title) { downloadStatus(title || 'Preparing download…', niceFileName(filename), false); }
  // Let the browser paint the download overlay before a CPU-heavy PDF build begins.
  function downloadYield() {
    return new Promise((resolve) => {
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
      else setTimeout(resolve, 0);
    });
  }
  function downloadFail(filename, message) {
    try {
      const ui = getDownloadUi();
      const titleEl = ui.querySelector('[data-dl-title]');
      const fileEl = ui.querySelector('[data-dl-file]');
      const spin = ui.querySelector('[data-dl-spin]');
      const bar = ui.querySelector('[data-dl-bar]');
      if (titleEl) titleEl.textContent = 'Download failed ✕';
      if (fileEl) fileEl.textContent = String(message || filename || 'Please try again');
      if (spin) { spin.style.borderTopColor = '#ef4444'; spin.style.borderColor = 'rgba(239,68,68,.20)'; }
      if (bar) { bar.style.background = '#ef4444'; bar.style.width = '100%'; }
      ui.style.display = 'block';
      clearTimeout(downloadUiTimer);
      downloadUiTimer = setTimeout(() => { if (downloadUi) downloadUi.style.display = 'none'; }, 1800);
    } catch { /* feedback must never break export */ }
  }
  function downloadStatus(title, filename, done) {
    try {
      const ui = getDownloadUi();
      const titleEl = ui.querySelector('[data-dl-title]');
      const fileEl = ui.querySelector('[data-dl-file]');
      const spin = ui.querySelector('[data-dl-spin]');
      const bar = ui.querySelector('[data-dl-bar]');
      if (titleEl) titleEl.textContent = done ? 'Downloaded ✓' : (title || 'Downloading…');
      if (fileEl) fileEl.textContent = String(filename || 'File');
      if (spin) {
        spin.style.borderTopColor = done ? '#22c55e' : '#60a5fa';
        spin.style.borderColor = done ? 'rgba(34,197,94,.20)' : 'rgba(255,255,255,.22)';
      }
      if (bar) {
        bar.style.background = done ? '#22c55e' : 'linear-gradient(90deg,#22c55e,#38bdf8,#38bdf8)';
        if (done) bar.style.width = '100%';
      }
      ui.style.display = 'block';
      clearTimeout(downloadUiTimer);
      if (done) downloadUiTimer = setTimeout(() => { if (downloadUi) downloadUi.style.display = 'none'; }, 900);
    } catch { /* download must never fail because UI feedback failed */ }
  }
  let dlContextOverride = '';
  const GREETING_RE = /^\W*(good\s+(morning|afternoon|evening|night)|welcome|hello|hi)\b/i;
  const lastDlClick = { el: null, at: 0 };
  try { document.addEventListener('click', (e) => { const t = e.target && e.target.closest ? e.target.closest('button, a') : null; if (t) { lastDlClick.el = t; lastDlClick.at = Date.now(); } }, true); } catch { /* no DOM */ }
  const fileSafe = (v) => String(v || '').replace(/[\\/:*?"<>|#%{}~\u0000-\u001f]+/g, ' ').replace(/\s*·\s*/g, ' - ').replace(/\s+/g, ' ').trim();
  /** Heading of a box without its counts, buttons and explanations: "Top 10 TLs · Dec 2026 (ghost bar = …)" → "Top 10 TLs". */
  const headShort = (el) => headText(el).replace(/\uFE0F/g, '').split(/\s+[·|]\s+|\s*[(:]/)[0].replace(/^(\S+(?:\s+\S+){2,}?)\s+[—–]\s.*$/, '$1').trim();
  const headText = (el) => { if (!el) return ''; try { const c = el.cloneNode(true); c.querySelectorAll('small, button, select, i, .dim, .count, .badge, .sub, [class*="info"], [class*="help"]').forEach((x) => x.remove()); return String(c.textContent || '').replace(/\s+/g, ' ').trim(); } catch { return ''; } };
  // 📁 v3.125.1035 — every download is named the same way: "Agent - TL - What it is - 25 Dec 2026.csv".
  //    TL is left out for APS / direct / no TL. A list without one person: "FF Stock Report - 25 Dec 2026.csv".
  const FN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fnKey = (v) => String(v || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const FN_WORD = { ff: 'FF', gv: 'GV', tl: 'TL', tls: 'TLs', id: 'ID', ids: 'IDs', npci: 'NPCI', kyc: 'KYC', ai: 'AI', eir: 'EIR', kpi: 'KPI', vrn: 'VRN', mtd: 'MTD', vc5p: 'VC5+', aps: 'APS', by: 'by', and: 'and', of: 'of', to: 'to', in: 'in', not: 'not', without: 'without', with: 'with', on: 'on', from: 'from' };
  const FN_DROP = /^(rows?|export|download|view|drawer|undefined|null)$/;
  /** Words → "VC4 Stock Report": known short forms, no word twice in a row. */
  function fnTitle(text) {
    const out = [];
    String(text || '').replace(/\uFE0F/g, '').replace(/[^\p{L}\p{M}\p{N}+%&().,]+/gu, ' ').trim().split(' ').forEach((w) => {
      const k = w.toLowerCase(); if (!w || FN_DROP.test(k)) return;
      const t = FN_WORD[k] || (/^vc\d+\+?$/i.test(w) ? w.toUpperCase() : /[A-Z]/.test(w.slice(1)) && !/^[A-Z]{5,}$/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
      if (out.length && out[out.length - 1].toLowerCase() === t.toLowerCase()) return; out.push(t);
    });
    return out.join(' ').replace(/^(by|and|of|to|in|on|with)\s+|\s+(by|and|of|to|in|on|with|from)$/gi, '');
  }
  const fnName = (v) => String(v || '').replace(/[^\p{L}\p{M}\p{N}&()]+/gu, ' ').trim().split(' ').map((w) => (/^[A-Z]{1,3}$/.test(w) && w.length < 3 ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(' ');
  const fnTl = (tl, name) => { const t = String(tl || '').trim(); if (!t || /^(na|n\/a|-|—|direct|aps|none|tl direct|unmapped.*)$/i.test(t) || fnKey(t) === fnKey(name)) return ''; try { if (FF.config && FF.config.isRealTl && !FF.config.isRealTl(t)) return ''; } catch { /* optional */ } return t; };
  /** Everybody the site knows, from what is loaded: key → [{ name, id, tl, isTl }] */
  function fnPeople() {
    const m = new Map(), put = (name, id, tl, isTl) => { const k = fnKey(name); if (k.length < 4 || !/\p{L}{3}/u.test(k)) return; const l = m.get(k) || []; l.push({ name: String(name).trim(), id: String(id || '').trim().toUpperCase(), tl, isTl }); m.set(k, l); };
    const each = (get, fn) => { try { (get() || []).forEach(fn); } catch { /* not loaded */ } };
    each(() => FF.pages.performance.agents(), (a) => { put(a.name, a.agentId || a.id, a.tlName, false); if (fnTl(a.tlName)) put(a.tlName, a.tlId, '', true); });
    each(() => FF.gv.get('report'), (r) => { put(r.agentName, r.agentId, r.tlName, false); if (fnTl(r.tlName)) put(r.tlName, r.tlId, '', true); });
    each(() => FF.store.get('stockAgents'), (r) => { put(r.agentName, r.agentId, r.tlName, false); if (fnTl(r.tlName)) put(r.tlName, r.tlId, '', true); });
    each(() => FF.gv.get('stockAgent'), (r) => { put(r.agentName, r.agentId, r.tlName, false); if (fnTl(r.tlName)) put(r.tlName, r.tlId, '', true); });
    return m;
  }
  /** Longest known name that stands in the text as whole words (one-word names only when the text is just that name). */
  function fnFind(people, text) {
    const w = fnKey(text).split(' ').filter(Boolean);
    for (let n = Math.min(7, w.length); n >= 1; n--) for (let i = 0; i + n <= w.length; i++) { const k = w.slice(i, i + n).join(' '); if (n === 1 && w.length > 1) continue; if (people.has(k)) return k; }
    return '';
  }
  /** One TL only when all rows of that name (or the row with this ID) agree; namesakes under different TLs → none, never a wrong one. */
  function fnTlOf(people, key, id) {
    const l = people.get(key) || [], own = id ? l.filter((x) => x.id === String(id).trim().toUpperCase()) : [], use = own.length ? own : l;
    if (!own.length && use.some((x) => x.isTl)) return '';
    const s = new Map(); use.filter((x) => !x.isTl).forEach((x) => { const t = fnTl(x.tl, x.name); s.set(fnKey(t), t); });
    return s.size === 1 ? [...s.values()][0] : '';
  }
  /** The person whose page is open: Agent / TL Summary and Master Search say it themselves. */
  function fnOpenPerson() {
    try { const p = typeof FF.util.reportPerson === 'function' ? FF.util.reportPerson() : null; if (p && p.name) return p; } catch { /* optional */ }
    try { const pg = /^#\/?masterSearch\b/.test(location.hash) && document.querySelector('#main .msp-hero-id > b, #view .msp-hero-id > b, .msp-hero .msp-hero-id > b'); if (pg) { const q = new URLSearchParams(location.hash.split('?')[1] || ''); return { name: headText(pg), id: q.get('id') || '' }; } } catch { /* optional */ }
    return null;
  }
  const fnDay = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} ${FN_MON[m - 1]} ${y}`; };
  const fnDone = new Set();
  function niceFileName(filename) {
    const raw = String(filename || 'download');
    if (fnDone.has(raw)) return raw;                  // named already (some buttons ask twice)
    const m = /^(.*?)(\.[A-Za-z0-9]{2,5})?$/.exec(raw), ext = m[2] || '';
    let base = String(m[1] || ''), when = '';
    if (/^[a-z]+([A-Z][a-z]+)+\s*(-|$)/.test(base)) base = base.replace(/([a-z])([A-Z])/g, '$1 $2');   // page code "newIds" → "new Ids"
    // ---- period / day
    base = base.replace(/(?<!\d)(\d{4}-\d{2}-\d{2})\s*(?:_to_|-to-|\s+to\s+|to|_|–|-)\s*(\d{4}-\d{2}-\d{2})(?!\d)/, (_, a, b) => { when = a === b ? fnDay(a) : a.slice(0, 7) === b.slice(0, 7) ? `${Number(a.slice(8))}-${fnDay(b)}` : `${fnDay(a)} to ${fnDay(b)}`; return ' '; });
    const now = new Date(), today = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
    base = base.replace(/(?<!\d)(\d{4}-\d{2}-\d{2})(?!\d)/g, (d) => { if (!when && d !== today && d !== stamp()) when = fnDay(d); return ' '; });
    base = base.replace(/(?<!\d)(20\d{2})-(0[1-9]|1[0-2])(?!\d)/g, (_, y, mo) => { if (!when) when = `${FN_MON[mo - 1]} ${y}`; return ' '; });
    base = base.replace(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* (20\d{2})\b/g, (d) => { if (!when) when = d; return ' '; });
    // ---- who
    let people; try { people = fnPeople(); } catch { people = new Map(); }
    let drawer = ''; try { const dr = document.getElementById('drawer'); if (dr && dr.classList.contains('open')) drawer = headText(document.getElementById('drawer-title')); } catch { /* no DOM */ }
    const open = fnOpenPerson(), given = String(dlContextOverride || ''), drawerName = drawer.replace(/\s*·\s*(GV|FF)?\s*(agent|TL)\s*$/i, '');
    const everyone = /\b(all|direct) (agents|tls)\b/i.test(base.replace(/[-_]+/g, ' '));   // a list of everybody on somebody's page
    let key = fnFind(people, base), id = '', name = '', tl = '';
    if (!key && !everyone) key = fnFind(people, given) || fnFind(people, drawerName);
    if (open && (key ? key === fnKey(open.name) : !everyone)) { key = fnKey(open.name); id = open.id || ''; name = open.name; tl = open.tl === undefined ? '' : fnTl(open.tl, open.name); }
    if (key) {
      const rows = people.get(key) || [];
      if (!name) name = (rows[0] || {}).name || key;
      if (!tl && !(open && open.isTl && key === fnKey(open.name))) tl = fnTlOf(people, key, id);
    }
    // ---- what
    const cut = (text) => { let t = ` ${String(text || '').replace(/[^\p{L}\p{M}\p{N}+%&().,]+/gu, ' ')} `; [name, tl].filter(Boolean).forEach((n) => { const k = fnKey(n); const parts = k.split(' ').map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${parts.join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'giu'), ' '); }); return t; };
    let what = fnTitle(cut(base));
    if (key) what = what.replace(/^(FF|GV)\s+/i, '');
    if (key && /^(TL|Agent)?$/i.test(what)) what = 'Summary';
    const plain = (t) => fnTitle(cut(t)).split(' ').slice(0, 7).join(' ');
    if (!what || /^(table|summary|report|csv|excel|pdf|image|card)$/i.test(what)) {          // the button gave no real name: take the heading of its box, then the page
      let head = plain(given) || plain(drawerName);
      try { if (!head && lastDlClick.el && lastDlClick.el.isConnected && Date.now() - lastDlClick.at < 60e3) { const box = lastDlClick.el.closest('section, .card, .pb-card, .dv-card'); const h = headShort(box && box.querySelector('h3, h2, .card-title')); if (!GREETING_RE.test(h)) head = plain(h); } } catch { /* optional */ }
      try { if (!head && !key) { const h = headShort(document.querySelector('.page-head h1, .page h1')); if (!GREETING_RE.test(h)) head = plain(h); } } catch { /* optional */ }
      what = head || what || 'Report';
    }
    if (what.length > 60) what = what.slice(0, 60).replace(/\s+\S*$/, '');
    const out = `${[key ? fnName(name) : '', tl ? fnName(tl) : '', what, when || fnDay(today)].filter(Boolean).map(fileSafe).join(' - ')}${ext}`;
    fnDone.add(out); if (fnDone.size > 60) fnDone.delete(fnDone.values().next().value);
    return out;
  }
  /** Ek call ke liye context set karo (jaise "Dilip Kumar - Chassis"). */
  function withDownloadContext(ctx, fn) { dlContextOverride = String(ctx || ''); try { return fn(); } finally { dlContextOverride = ''; } }
  function downloadBlob(filename, blob) {
    const name = niceFileName(filename);
    if (!blob) throw new Error('No data found for the download file');
    downloadStatus('Downloading…', name, false);

    // URL.createObjectURL accepts Blob/File; coerce other common binary values safely.
    let file = blob;
    if (!(file instanceof Blob)) {
      if (typeof file === 'string' && /^data:[^,]*,/i.test(file)) {
        const comma = file.indexOf(',');
        const meta = file.slice(5, comma);
        const body = file.slice(comma + 1);
        const mime = (meta.split(';')[0] || 'application/octet-stream');
        const bin = /;base64/i.test(meta) ? atob(body) : decodeURIComponent(body);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        file = new Blob([bytes], { type: mime });
      } else if (file instanceof ArrayBuffer || ArrayBuffer.isView(file)) file = new Blob([file]);
      else file = new Blob([String(file)], { type: 'application/octet-stream' });
    }

    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    a.style.position = 'fixed';
    a.style.left = '-9999px';
    a.style.width = '1px';
    a.style.height = '1px';
    a.setAttribute('aria-hidden', 'true');
    document.body.appendChild(a);

    try {
      // Synchronous click: no setTimeout / promise before the browser download trigger.
      a.click();
    } catch (err) {
      // Secondary path for WebView-like browsers where HTMLElement.click() is unreliable.
      try { a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window })); }
      catch { /* surfaced below */ }
      if (!document.body.contains(a)) throw err;
    }

    // Keep the object URL alive long enough for slower mobile download managers.
    setTimeout(() => {
      try { URL.revokeObjectURL(url); } catch {}
      try { a.remove(); } catch {}
    }, 6000);

    // Browser actual transfer khud handle karta hai. Completion ko thoda defer karo so the
    // "Downloading…" animation ko kam-se-kam ek paint cycle / short visible window mil sake.
    clearTimeout(downloadUiTimer);
    downloadUiTimer = setTimeout(() => downloadStatus('Downloaded ✓', name, true), 650);
    return true;
  }
  function downloadCsv(filename, header, rows) {
    // 16-digit barcode CSV me bhi 6-3-7 (Excel ka 6.08E+15 bigadna bhi band)
    const quote = (v) => `"${String(v ?? '').replace(/^(6\d{5})(\d{3})(\d{7})$/, '$1-$2-$3').replace(/"/g, '""')}"`;
    const csv = [header.map(quote).join(','), ...rows.map((r) => r.map(quote).join(','))].join('\r\n');
    downloadBlob(filename, new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  }
  function tableToRows(table) {
    return [...table.querySelectorAll('tr')].map((tr) => [...tr.children].map((td) => td.textContent.replace(/\s+/g, ' ').trim()));
  }
  function slug(text) { return String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'export'; }
  function stamp() { return new Date().toISOString().slice(0, 10); }

  // ---- sharing (WhatsApp / email / clipboard) --------------------------------
  function phoneDigits(v) {
    let d = String(v || '').replace(/\D/g, '');
    if (!d || /^na$/i.test(String(v))) return '';
    if (d.length === 10) d = '91' + d;
    if (d.length === 11 && d.startsWith('0')) d = '91' + d.slice(1);
    return d.length >= 11 && d.length <= 15 ? d : '';
  }
  function waLink(text, phone) {
    const p = phoneDigits(phone);
    return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
  }
  function mailLink(subject, body, to) {
    return `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch { /* ignore */ } ta.remove(); return ok;
    }
  }

  /** Autocomplete dropdown for a text input.
      suggest(input, { items: () => [{ label, sub, value, kind, badge }], onPick(item), min: 1, max: 12, onClear })
      Items are matched on label/sub/keywords (case-insensitive); Enter picks the highlighted one, Esc closes.
      The list is portalled to <body> and anchored outside the input, so it can never cover typed text
      or get clipped by a card/table overflow container. */
  // Optimal-string-alignment distance (insert / delete / replace / swap of neighbours = 1). Small strings only.
  function editDistance(a, b) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > 2) return 9;
    const m = a.length, n = b.length;
    let prev2 = null, prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
        cur.push(v);
      }
      prev2 = prev; prev = cur;
    }
    return prev[n];
  }
  let suggestSeq = 0;
  const suggestRegistry = new Set();
  function suggest(input, opts) {
    const o = { min: 1, max: 12, ...opts };
    const box = h('<div class="suggest" hidden role="listbox" aria-label="Search suggestions"></div>');
    const boxId = `ff-suggest-${++suggestSeq}`;
    box.id = boxId;
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('spellcheck', 'false');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-haspopup', 'listbox');
    input.setAttribute('aria-controls', boxId);
    input.setAttribute('aria-expanded', 'false');
    // Body portal avoids stacking/overflow bugs in cards, drawers and horizontally scrolling tables.
    document.body.appendChild(box);
    let list = [], active = -1, destroyed = false, suspended = false, computedValue = '', inputTimer = null, navigated = false;
    const norm = (s) => String(s || '').toLowerCase();

    function place() {
      if (destroyed || !input.isConnected) return;
      const rect = input.getBoundingClientRect();
      const vw = Math.max(240, window.innerWidth || document.documentElement.clientWidth || 1024);
      const vh = Math.max(240, window.innerHeight || document.documentElement.clientHeight || 768);
      const gap = 8, edge = 8;
      const maxWidth = Math.max(220, vw - edge * 2);
      const width = Math.min(Math.max(rect.width || 0, Math.min(280, maxWidth)), maxWidth);
      const left = Math.max(edge, Math.min(rect.left, vw - width - edge));
      const below = vh - rect.bottom - gap - edge;
      const above = rect.top - gap - edge;
      const openAbove = below < 180 && above > below;
      const available = Math.max(88, openAbove ? above : below);
      box.dataset.placement = openAbove ? 'top' : 'bottom';
      box.style.position = 'fixed';
      box.style.zIndex = '9999';
      box.style.left = `${Math.round(left)}px`;
      box.style.width = `${Math.round(width)}px`;
      box.style.maxHeight = `${Math.round(Math.min(360, available))}px`;
      if (openAbove) {
        box.style.top = 'auto';
        box.style.bottom = `${Math.max(edge, Math.round(vh - rect.top + gap))}px`;
      } else {
        box.style.bottom = 'auto';
        box.style.top = `${Math.min(vh - edge, Math.round(rect.bottom + gap))}px`;
      }
    }
    function close() {
      clearTimeout(inputTimer);
      box.hidden = true; active = -1;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
    function show() { box.hidden = false; input.setAttribute('aria-expanded', 'true'); place(); }
    function render() {
      if (!list.length) {
        active = -1;
        box.innerHTML = '<div class="suggest-empty">No match</div>';
        input.removeAttribute('aria-activedescendant');
        show(); return;
      }
      box.innerHTML = list.map((it, i) => `<div id="${boxId}-option-${i}" class="suggest-item ${i === active ? 'on' : ''}" data-i="${i}" role="option" aria-selected="${i === active ? 'true' : 'false'}"><span class="suggest-kindwrap"><span class="suggest-kind ${esc(it.kind || '')}">${esc(it.kindLabel || it.kind || '')}</span>${it.where ? `<span class="tg-where tgw-${esc(it.where.cls)}">${esc(it.where.icon)} ${esc(it.where.text)}</span>` : ''}</span><span class="suggest-main"><b>${esc(it.label)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.badge ? `<span class="suggest-badge">${esc(it.badge)}</span>` : ''}</div>`).join('');
      if (active >= 0) input.setAttribute('aria-activedescendant', `${boxId}-option-${active}`);
      else input.removeAttribute('aria-activedescendant');
      show();
      if (active >= 0) requestAnimationFrame(() => box.querySelector('.suggest-item.on')?.scrollIntoView({ block: 'nearest' }));
    }
    function compute() {
      if (destroyed || !input.isConnected) { destroy(); return; }
      if (suspended) { close(); return; }
      computedValue = input.value.trim();
      const q = norm(computedValue);
      if (q.length < o.min) { close(); return; }
      let all = [];
      try { all = typeof o.items === 'function' ? (o.items() || []) : (o.items || []); }
      catch (err) { console.warn('suggest items error:', err && err.message); all = []; }
      if (!Array.isArray(all)) all = [];
      const starts = [], contains = [];
      for (const it of all) {
        const hay = norm(`${it.label} ${it.sub || ''} ${it.keywords || ''}`);
        if (!hay.includes(q)) continue;
        (norm(it.label).startsWith(q) ? starts : contains).push(it);
        if (starts.length >= o.max) break;
      }
      list = starts.concat(contains).slice(0, o.max);
      // 🔤 v3.79 — typo-tolerant fallback: "umesh shamra" → UMESH SHARMA. Every typed word (3+ letters) must
      // match a word of the item by prefix or within 1 edit (2 for 7+ letters, swaps count as 1).
      if (list.length < o.max && o.fuzzy !== false && /[a-z]{3}/.test(q)) {
        const words = q.split(/[^a-z0-9]+/).filter(Boolean);
        if (words.length && words.some((w) => w.length >= 3)) {
          const seen = new Set(list);
          const extra = [];
          for (const it of all) {
            if (seen.has(it)) continue;
            const hayWords = norm(`${it.label} ${it.keywords || ''}`).split(/[^a-z0-9]+/).filter(Boolean);
            if (!hayWords.length) continue;
            let score = 0, ok = true;
            for (const w of words) {
              let best = 9;
              for (const hw of hayWords) {
                if (hw.startsWith(w)) { best = 0; break; }
                if (w.length < 3) continue;
                const d = editDistance(w, hw.slice(0, Math.max(w.length, Math.min(hw.length, w.length + 1))));
                best = Math.min(best, d, editDistance(w, hw));
              }
              const allowed = w.length < 3 ? 0 : w.length >= 7 ? 2 : 1;
              if (best > allowed) { ok = false; break; }
              score += best;
            }
            if (ok) extra.push([score, it]);
          }
          extra.sort((a, b) => a[0] - b[0]);
          list = list.concat(extra.slice(0, o.max - list.length).map((x) => x[1]));
        }
      }
      active = list.length ? 0 : -1;
      navigated = false;
      render();
    }
    function pick(i) {
      const it = list[i]; if (!it) return;
      clearTimeout(inputTimer);
      input.value = it.inputValue !== undefined ? it.inputValue : it.label;
      close(); o.onPick && o.onPick(it);
    }
    const onInput = () => {
      clearTimeout(inputTimer);
      suspended = false;
      inputTimer = setTimeout(compute, 80);
    };
    const onFocus = () => { if (input.value.trim().length >= o.min) compute(); };
    const onKeydown = (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      // A scanner/paste can send Enter before the debounced list catches up. Submit the
      // CURRENT value, never a stale suggestion or a non-selectable loading/empty row.
      const q = input.value.trim();
      const submitQuery = e.key === 'Enter' && !navigated && (typeof o.submitOnEnter === 'function' ? o.submitOnEnter(q) : o.submitOnEnter);
      if (e.key === 'Enter' && o.onEnter && (box.hidden || q !== computedValue || (list[active] && list[active].none) || submitQuery)) {
        e.preventDefault(); clearTimeout(inputTimer); close(); o.onEnter(q); return;
      }
      if (box.hidden) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); navigated = true; active = Math.min(list.length - 1, active + 1); render(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); navigated = true; active = Math.max(0, active - 1); render(); }
      else if (e.key === 'Enter') { e.preventDefault(); if (active >= 0) pick(active); else if (o.onEnter) { close(); o.onEnter(input.value.trim()); } }
      else if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'Tab') close();
    };
    const onBlur = () => setTimeout(() => { if (!box.contains(document.activeElement)) close(); }, 0);
    // 👻 v3.125.478 — mousedown par pick hote hi dropdown band → usi click ka 'click' neeche wale element (jaise dusre
    //    same-naam agent ka chip) par girta tha aur galat person khul jata tha. Agla click (600 ms) nigal lo.
    const swallowNextClick = () => {
      const until = Date.now() + 600;
      const eat = (ev) => { document.removeEventListener('click', eat, true); if (Date.now() <= until) { ev.preventDefault(); ev.stopPropagation(); if (ev.stopImmediatePropagation) ev.stopImmediatePropagation(); } };
      document.addEventListener('click', eat, true);
      setTimeout(() => document.removeEventListener('click', eat, true), 650);
    };
    const onBoxMouseDown = (e) => { const it = e.target.closest('.suggest-item'); if (it) { e.preventDefault(); swallowNextClick(); pick(Number(it.dataset.i)); } };
    const outsideClick = (e) => {
      if (!input.isConnected) { destroy(); return; }
      if (!box.contains(e.target) && e.target !== input) close();
    };
    // ⚡ v3.60 — ye listener window par CAPTURE me lagta hai, matlab page ke kisi bhi scrollable
    // hisse (tables, drawers) par scroll hote hi chalta hai. Pehle har event par place() →
    // getBoundingClientRect() (forced layout) hota tha: jitne suggest/multiselect filter utna zyada
    // scroll leg. Ab: popup band ho to nothing, khula ho to ek frame me ek baar reposition.
    let vpQueued = false;
    const viewportChange = () => {
      if (destroyed || !input.isConnected) { destroy(); return; }
      if (box.hidden || vpQueued) return;
      vpQueued = true;
      const run = () => { vpQueued = false; if (!destroyed && input.isConnected && !box.hidden) place(); };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else run();
    };
    let api = null;
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      clearTimeout(inputTimer);
      if (api) suggestRegistry.delete(api);
      document.removeEventListener('click', outsideClick);
      window.removeEventListener('resize', viewportChange);
      window.removeEventListener('scroll', viewportChange, true);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', viewportChange);
        window.visualViewport.removeEventListener('scroll', viewportChange);
      }
      input.removeEventListener('input', onInput);
      input.removeEventListener('focus', onFocus);
      input.removeEventListener('keydown', onKeydown);
      input.removeEventListener('blur', onBlur);
      box.removeEventListener('mousedown', onBoxMouseDown);
      box.remove();
    }
    input.addEventListener('input', onInput);
    input.addEventListener('focus', onFocus);
    input.addEventListener('keydown', onKeydown);
    input.addEventListener('blur', onBlur);
    box.addEventListener('mousedown', onBoxMouseDown);
    document.addEventListener('click', outsideClick);
    window.addEventListener('resize', viewportChange);
    window.addEventListener('scroll', viewportChange, true);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', viewportChange);
      window.visualViewport.addEventListener('scroll', viewportChange);
    }
    const suspend = () => { suspended = true; close(); };
    const resume = () => { suspended = false; compute(); };
    api = { close, refresh: compute, reposition: place, destroy, suspend, resume };
    api._box = box;
    suggestRegistry.add(api);
    return api;
  }

  function destroyAllSuggestions(keep) {
    [...suggestRegistry].forEach((x) => { if (keep && x === keep) return; try { x.destroy(); } catch {} });
    document.querySelectorAll('.suggest').forEach((el) => { try { if (keep && keep._box === el) return; el.remove(); } catch {} });
  }

  // ---- 🔠 MULTI-SELECT popover (multiple selection anywhere) ------------------------------------
  /** Normalise any filter value — Set / Array / string / 'all' / '' — into a Set of values.
      An EMPTY set means "All" (no restriction), which is what every multi-select filter uses. */
  function asValueSet(value) {
    const drop = (x) => { const s = clean(x); return s && s !== 'all' && s !== '*'; };
    if (value instanceof Set) return new Set([...value].filter(drop));
    if (Array.isArray(value)) return new Set(value.filter(drop));
    const one = clean(value);
    return drop(one) ? new Set([one]) : new Set();
  }
  /** Human label for a multi-select: "All", "High", or "High + Medium" (max 2 shown, then +N). */
  function valueSetLabel(values, options, allLabel) {
    const set = asValueSet(values);
    const all = clean(allLabel) || 'All';
    if (!set.size) return all;
    const names = [...set].map((v) => {
      const o = (options || []).find((x) => String(x.value) === String(v));
      return (o && (o.label || o.value)) || v;
    });
    if (names.length === 1) return names[0];
    if (names.length === 2) return `${names[0]} + ${names[1]}`;
    return `${names[0]} +${names.length - 1}`;
  }

  /**
   * multiSelect(button, opts) → { open, close, refresh, destroy, selected }
   * Body-portalled checkbox popover so it can never be clipped by a card / table overflow.
   * opts: {
   *   title: 'Priority',                       popover heading
   *   allLabel: 'All', noneLabel: 'Clear',
   *   options: () => [{ value, label, icon, cls, count, disabled }],
   *   selected: () => ['High','Medium'],       current values (array / Set / string)
   *   onChange(valuesArray),                   called after every tick (live filtering)
   *   searchable: true, placeholder: 'Search…',
   *   allowEmpty: true                         false = at least one value must stay ticked
   * }
   * The button gets a `.msel-btn` look + a `.msel-count` badge + a summary label.
   */
  function multiSelect(button, opts) {
    const o = { title: '', allLabel: 'All', noneLabel: 'Clear', searchable: true, placeholder: 'Search…', allowEmpty: true, icon: '', ...opts };
    if (!button) return null;
    const pop = h(`<div class="msel-pop" hidden role="dialog" aria-label="${esc(o.title || 'Select')}"><div class="msel-head"><b>${esc(o.title || 'Select')}</b><button type="button" class="msel-x" aria-label="Close">✕</button></div><div class="msel-body"></div><div class="msel-foot"></div></div>`);
    document.body.appendChild(pop);
    button.classList.add('msel-btn');
    if (!button.hasAttribute('aria-haspopup')) button.setAttribute('aria-haspopup', 'dialog');
    let destroyed = false, q = '';

    const options = () => (typeof o.options === 'function' ? o.options() : o.options) || [];
    const selected = () => asValueSet(typeof o.selected === 'function' ? o.selected() : o.selected);

    function label() {
      const set = selected(), all = options();
      const text = valueSetLabel(set, all, o.allLabel);
      button.innerHTML = `${o.icon ? `<span class="msel-ico">${esc(o.icon)}</span>` : ''}<span class="msel-label">${esc(text)}</span>${set.size ? `<b class="msel-count">${set.size}</b>` : ''}<span class="msel-chev">▾</span>`;
      button.classList.toggle('on', set.size > 0);
      button.setAttribute('aria-expanded', pop.hidden ? 'false' : 'true');
      button.title = set.size ? `${o.title || 'Filter'}: ${text}` : `${o.title || 'Filter'}: ${o.allLabel}`;
    }
    function place() {
      if (destroyed || !button.isConnected || pop.hidden) return;
      const rect = button.getBoundingClientRect();
      const vw = Math.max(240, window.innerWidth || document.documentElement.clientWidth || 1024);
      const vh = Math.max(240, window.innerHeight || document.documentElement.clientHeight || 768);
      const gap = 8, edge = 8;
      const width = Math.min(340, Math.max(240, rect.width + 60, vw - edge * 2));
      const left = Math.max(edge, Math.min(rect.left, vw - width - edge));
      const below = vh - rect.bottom - gap - edge;
      const above = rect.top - gap - edge;
      const openAbove = below < 240 && above > below;
      const available = Math.max(140, openAbove ? above : below);
      pop.style.position = 'fixed';
      pop.style.left = `${Math.round(left)}px`;
      pop.style.width = `${Math.round(width)}px`;
      pop.style.maxHeight = `${Math.round(Math.min(440, available))}px`;
      if (openAbove) { pop.style.top = 'auto'; pop.style.bottom = `${Math.max(edge, Math.round(vh - rect.top + gap))}px`; }
      else { pop.style.bottom = 'auto'; pop.style.top = `${Math.min(vh - edge, Math.round(rect.bottom + gap))}px`; }
    }
    function paint() {
      const set = selected(), all = options();
      const list = all.filter((it) => {
        if (!q) return true;
        return `${it.label} ${it.value} ${it.icon || ''}`.toLowerCase().includes(q);
      });
      const body = pop.querySelector('.msel-body');
      const foot = pop.querySelector('.msel-foot');
      body.innerHTML = `${o.searchable ? `<input class="input msel-q" type="search" placeholder="${esc(o.placeholder)}" value="${esc(q)}" aria-label="Search options">` : ''}<div class="msel-list">${list.length ? list.map((it) => {
        const v = String(it.value);
        const on = set.has(v);
        return `<label class="msel-item ${esc(it.cls || '')} ${on ? 'on' : ''}"><input type="checkbox" value="${esc(v)}" ${on ? 'checked' : ''}><span class="msel-ico">${esc(it.icon || '')}</span><span class="msel-txt">${esc(it.label)}</span>${it.count != null ? `<b class="msel-n">${esc(fmt(it.count))}</b>` : ''}</label>`;
      }).join('') : '<div class="msel-empty">No option found</div>'}</div>`;
      foot.innerHTML = `<button type="button" class="msel-mini" data-msel="all">✓ ${esc(o.allLabel === 'All' ? 'Select all' : o.allLabel)}</button><button type="button" class="msel-mini" data-msel="none">✕ ${esc(o.noneLabel)}</button><button type="button" class="btn small primary" data-msel="done">Done</button>`;
      const input = body.querySelector('.msel-q');
      if (input && document.activeElement !== input) {
        input.addEventListener('input', (e) => { q = e.target.value.toLowerCase().trim(); paint(); const el = pop.querySelector('.msel-q'); if (el) { el.focus(); try { el.setSelectionRange(q.length, q.length); } catch { /* search inputs */ } } });
      }
      place();
    }
    function commit(values) {
      const next = asValueSet(values);
      if (!next.size && !o.allowEmpty) return;
      if (typeof o.onChange === 'function') o.onChange([...next]);
      label(); paint();
    }
    function close() { if (pop.hidden) return; pop.hidden = true; button.setAttribute('aria-expanded', 'false'); }
    function open() {
      if (pop.hidden === false) { close(); return; }
      pop.hidden = false; q = ''; paint(); label();
      requestAnimationFrame(place);
    }
    const onClick = (e) => {
      const box = e.target.closest('input[type="checkbox"]');
      if (box) {
        e.preventDefault();
        const set = selected(), v = String(box.value);
        if (set.has(v)) set.delete(v); else set.add(v);
        commit(set);
        return;
      }
      const act = e.target.closest('[data-msel]');
      if (act) {
        const a = act.dataset.msel;
        if (a === 'done') { close(); return; }
        if (a === 'none') { commit([]); return; }
        if (a === 'all') { commit(options().map((it) => it.value)); return; }
      }
      if (e.target.closest('.msel-x')) close();
    };
    const onBtnClick = (e) => { e.preventDefault(); e.stopPropagation(); open(); };
    const outside = (e) => { if (destroyed) return; if (!pop.hidden && !pop.contains(e.target) && e.target !== button && !button.contains(e.target)) close(); };
    const onKey = (e) => { if (e.key === 'Escape' && !pop.hidden) { close(); button.focus(); } };
    let vpQueued = false;   // ⚡ v3.60 — scroll par forced layout ek frame me ek baar hi (see suggest)
    const viewportChange = () => {
      if (destroyed) { destroy(); return; }
      if (pop.hidden || vpQueued) return;
      vpQueued = true;
      const run = () => { vpQueued = false; if (!destroyed && !pop.hidden) place(); };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run); else run();
    };
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      pop.remove();
      button.removeEventListener('click', onBtnClick);
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', viewportChange);
      window.removeEventListener('scroll', viewportChange, true);
    }
    button.addEventListener('click', onBtnClick);
    pop.addEventListener('click', onClick);
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', viewportChange);
    window.addEventListener('scroll', viewportChange, true);
    label();
    return { open, close, refresh: () => { label(); if (!pop.hidden) paint(); }, destroy, get selected() { return [...selected()]; } };
  }

  function colLetter(index) {
    let s = '';
    let i = index + 1;
    while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
    return s;
  }
  function colIndex(letter) {
    let n = 0;
    for (const ch of String(letter).toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  }

  // Shared tooltip for elements with data-tip
  function initTooltip() {
    // 📱 v3.60 — touch device par tooltip dikhta hi nahi (hover nahi hota), phir bhi document par
    // mouseover/mousemove listeners lagte the: har tap/scroll par closest() + getBoundingClientRect()
    // = bekaar ka main-thread kaam. Phone par poora tooltip layer hi skip.
    // `(pointer: coarse)` = primary input touch (phone/tablet). Touch-capable desktop par tooltips
    // chalte rehne chahiye, isliye maxTouchPoints ko yahan vote nahi diya.
    const coarse = (() => {
      try {
        if (window.matchMedia) return !!window.matchMedia('(pointer: coarse)').matches;
        return Number(navigator.maxTouchPoints || 0) > 0 && !/Windows NT|Mac OS X|Linux x86_64/i.test(String(navigator.userAgent || ''));
      } catch { return false; }
    })();
    if (coarse) return;
    const tip = h('<div class="tip" hidden></div>');
    document.body.appendChild(tip);
    let current = null;
    let moveQueued = false, lastEvent = null;
    function paint() {
      moveQueued = false;
      const e = lastEvent;
      if (!e || !current || tip.hidden) return;
      const pad = 14;
      let x = e.clientX + pad, y = e.clientY + pad;
      const r = tip.getBoundingClientRect();
      if (x + r.width > window.innerWidth - 8) x = e.clientX - r.width - pad;
      if (y + r.height > window.innerHeight - 8) y = e.clientY - r.height - pad;
      tip.style.left = `${x}px`; tip.style.top = `${y}px`;
    }
    // ⚡ mousemove par har baar layout read (getBoundingClientRect) hota tha — ab ek frame me ek baar.
    function move(e) {
      lastEvent = e;
      if (moveQueued) return;
      moveQueued = true;
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(paint);
      else paint();
    }
    document.addEventListener('mouseover', (e) => {
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (!t) { if (current) { current = null; tip.hidden = true; } return; }
      if (t !== current) { current = t; tip.innerHTML = t.getAttribute('data-tip'); tip.hidden = false; }
      move(e);
    });
    document.addEventListener('mousemove', (e) => { if (current) move(e); });
    document.addEventListener('mouseout', (e) => {
      if (current && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('[data-tip]') === current)) { current = null; tip.hidden = true; }
    });
  }

  // ---- date-time parsing (Excel export: real dates instead of text) -------------------------
  const MON_IDX = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, SEPT: 9, OCT: 10, NOV: 11, DEC: 12 };
  /** Parse dd/mm/yyyy [hh:mm[:ss]] · yyyy-mm-dd[ hh:mm[:ss]] · dd-MMM-yyyy → Date (local). Null if not a date. */
  function parseDateTime(value) {
    const s = String(value ?? '').trim();
    if (!s || s.length < 6 || s.length > 30 || !/\d/.test(s)) return null;
    let y = 0, mo = 0, d = 0, hh = 0, mi = 0, ss = 0;
    let m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
    if (m) {
      d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000;
      if (mo > 12 && d <= 12) { const t = mo; mo = d; d = t; } // tolerate mm/dd
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
      hh = +(m[4] || 0); mi = +(m[5] || 0); ss = +(m[6] || 0);
    } else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s))) {
      y = +m[1]; mo = +m[2]; d = +m[3]; hh = +(m[4] || 0); mi = +(m[5] || 0); ss = +(m[6] || 0);
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    } else if ((m = /^(\d{1,2})[\s/-]+([A-Za-z]{3,4})[\s/-]+(\d{2,4})(?:[ T]+(\d{1,2}):(\d{2}))?$/.exec(s))) {
      d = +m[1]; mo = MON_IDX[m[2].toUpperCase()] || 0; y = +m[3]; if (y < 100) y += 2000;
      if (!mo || d < 1 || d > 31) return null;
      hh = +(m[4] || 0); mi = +(m[5] || 0);
    } else if ((m = /^([A-Za-z]{3,4})[\s/-]+(\d{1,2}),?\s+(\d{2,4})$/.exec(s))) {
      mo = MON_IDX[m[1].toUpperCase()] || 0; d = +m[2]; y = +m[3]; if (y < 100) y += 2000;
      if (!mo || d < 1 || d > 31) return null;
    } else return null;
    if (hh > 23 || mi > 59 || ss > 59) return null;
    const dt = new Date(y, mo - 1, d, hh, mi, ss);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    return dt;
  }

  // ---- print / PDF report ---------------------------------------------------------------------
  /** Open a clean print-ready window (browser se "Save as PDF" bhi ho sakta hai). */
  function printReport(opts) {
    const o = opts || {};
    const w = window.open('', '_blank');
    if (!w) { toast('The popup was blocked — allow popups in the browser.', 'err'); return; }
    const brand = (FF.config && FF.config.brand) || 'Dashboard';
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(o.title || 'Report')}</title><style>
      body { font-family: Inter, "Segoe UI", system-ui, sans-serif; color: #0f172a; margin: 28px; font-size: 12.5px; }
      h1 { font-size: 19px; margin: 0 0 2px; } h2 { font-size: 14px; margin: 18px 0 6px; }
      .sub { color: #64748b; margin: 0 0 4px; } .meta { color: #94a3b8; font-size: 11px; margin-bottom: 14px; }
      .kpis { display: flex; flex-wrap: wrap; gap: 10px; margin: 12px 0; }
      .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 12px; min-width: 130px; }
      .kpi b { display: block; font-size: 16px; } .kpi small { color: #64748b; }
      table { border-collapse: collapse; width: 100%; margin: 8px 0 16px; page-break-inside: auto; }
      th { background: #1d4ed8; color: #fff; text-align: left; }
      th, td { border: 1px solid #e2e8f0; padding: 5px 8px; font-size: 11.5px; }
      tr { page-break-inside: avoid; } .num { text-align: right; }
      .foot { margin-top: 18px; color: #94a3b8; font-size: 10.5px; border-top: 1px solid #e2e8f0; padding-top: 8px; }
      @media print { body { margin: 8mm; } }
    </style></head><body>
      <h1>${esc(o.title || 'Report')}</h1>
      ${o.subtitle ? `<p class="sub">${o.subtitle}</p>` : ''}
      <p class="meta">${esc(brand)} · Generated ${esc(new Date().toLocaleString('en-IN'))}</p>
      ${o.html || ''}
      <div class="foot">${esc(brand)} · ${esc((FF.config && FF.config.appName) || '')} · Print / Save as PDF</div>
      <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };<\/script>
    </body></html>`);
    w.document.close();
  }

  // ---- recent searches (localStorage) -----------------------------------------------------------
  function recentList(key, max) {
    try { const arr = JSON.parse(localStorage.getItem(`ff_recent_${key}`) || '[]'); return Array.isArray(arr) ? arr.slice(0, max || 5) : []; } catch { return []; }
  }
  function recentAdd(key, item, max) {
    if (!item || !item.label) return recentList(key, max);
    const cap = max || 5;
    const list = recentList(key, cap).filter((x) => !(x && String(x.label).toLowerCase() === String(item.label).toLowerCase()));
    list.unshift({ label: item.label, kind: item.kind || '', value: item.value !== undefined ? item.value : item.label });
    try { localStorage.setItem(`ff_recent_${key}`, JSON.stringify(list.slice(0, cap))); } catch { /* storage full */ }
    return list.slice(0, cap);
  }

  /** 🗣 Voice search — Web Speech API (Indian English). Click again to stop.
   *  opts.onInterim(transcript) → live dictation preview (interimResults on).
   *  opts.dictation → continuous listening, har final phrase onText se aata hai (bolkar likho). */
  let activeVoice = null;
  function voiceInput(onText, hint, opts) {
    const o = opts || {};
    const button = o.button || null;
    if (activeVoice) {
      const same = !button || activeVoice.button === button;
      try { same ? activeVoice.rec.stop() : activeVoice.rec.abort(); } catch { /* already ending */ }
      if (same) return activeVoice.rec;
    }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('🗣 Voice search is not supported in this browser — try the latest Chrome/Edge.', 'warn'); return null; }
    if (window.isSecureContext === false) { toast('The mic needs a secure HTTPS connection.', 'err'); return null; }
    try {
      const rec = new SR();
      let gotResult = false;
      rec.lang = o.lang || 'en-IN';
      rec.interimResults = !!o.onInterim || !!o.dictation;
      rec.continuous = !!o.dictation;
      rec.maxAlternatives = 1;
      const cleanup = () => {
        if (button) {
          button.classList.remove('listening');
          button.setAttribute('aria-pressed', 'false');
          button.removeAttribute('aria-busy');
          button.title = button.dataset.voiceTitle || '🗣 Search by voice';
        }
        if (o.onEnd) { try { o.onEnd(gotResult); } catch { /* listener error */ } }
        if (activeVoice && activeVoice.rec === rec) activeVoice = null;
      };
      if (button) {
        button.dataset.voiceTitle = button.title || '🗣 Search by voice';
        button.classList.add('listening');
        button.setAttribute('aria-pressed', 'true');
        button.setAttribute('aria-busy', 'true');
        button.title = 'Listening… press again to stop';
      }
      activeVoice = { rec, button };
      toast(hint || '🎤 Speak… listening', 'info');
      rec.onresult = (e) => {
        let interim = '', finalText = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const t = e.results[i] && e.results[i][0] ? String(e.results[i][0].transcript).trim() : '';
          if (e.results[i].isFinal) finalText += (finalText ? ' ' : '') + t;
          else interim += (interim ? ' ' : '') + t;
        }
        if (interim && o.onInterim) o.onInterim(interim);
        if (finalText) {
          gotResult = true;
          if (o.onInterim) o.onInterim(''); // interim khatam
          if (onText) onText(finalText);
        }
      };
      rec.onerror = (e) => {
        const code = e && e.error;
        if (code === 'not-allowed' || code === 'service-not-allowed') toast('Mic permission is blocked — allow Microphone from the 🔒 icon in the address bar.', 'err');
        else if (code === 'audio-capture') toast('Microphone not found — check the device/browser mic setting.', 'err');
        else if (code === 'network') toast('The voice service could not connect to the network — check the internet and retry.', 'warn');
        else if (code === 'no-speech') toast('Heard nothing — try again.', 'warn');
        else if (code !== 'aborted') toast('Could not understand the voice — try again.', 'warn');
      };
      rec.onend = () => { cleanup(); if (!gotResult && o.onEmpty) o.onEmpty(); };
      if (!o.dictation) rec.onspeechend = () => { try { rec.stop(); } catch { /* ending */ } };
      rec.start();
      return rec;
    } catch {
      if (button) { button.classList.remove('listening'); button.setAttribute('aria-pressed', 'false'); button.removeAttribute('aria-busy'); }
      activeVoice = null;
      toast('Voice search could not start — check the mic permission.', 'err');
      return null;
    }
  }

  // ---- 🎙 Assistant voice preferences (Settings → My account ↔ assistant.js shared) ----
  const VOICE_PREFS_KEY = 'ff-voice-prefs';
  function voicePrefs() {
    try { const p = JSON.parse(localStorage.getItem(VOICE_PREFS_KEY) || '{}'); return (p && typeof p === 'object') ? p : {}; } catch { return {}; }
  }
  function setVoicePrefs(patch) {
    const p = { ...voicePrefs(), ...(patch || {}) };
    try { localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify(p)); } catch { /* storage full */ }
    try { if (typeof CustomEvent === 'function' && typeof dispatchEvent === 'function') dispatchEvent(new CustomEvent('ff-voice-prefs', { detail: p })); } catch { /* non-browser */ }
    return p;
  }

  // ---- 🎙 "Meri awaaz" voice profile — uploaded/recorded sample se TTS tone-match ----------
  // User apni awaaz ka sample upload/record karta hai → PCM analysis se pitch (Hz), pace
  // (syllables/sec) aur timbre (brightness) nikalta hai → us hisaab se speechSynthesis ka
  // pitch/rate set hota hai + best-matching system voice choose hoti hai. Profile localStorage
  // me sirf derived numbers rakhti hai (audio file store nahi hoti — privacy + size).
  const clampNum = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  /** Box-average decimation — analysis ko fast banane ke liye PCM ko ~8kHz par lao. */
  function resamplePcm(samples, fromRate, toRate) {
    const src = samples || [];
    if (!src.length || !(toRate > 0) || !(fromRate > toRate)) return Float32Array.from(src);
    const ratio = fromRate / toRate;
    const outLen = Math.floor(src.length / ratio);
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio), end = Math.min(src.length, Math.floor((i + 1) * ratio) + 1);
      let s = 0;
      for (let j = start; j < end; j++) s += src[j];
      out[i] = s / Math.max(1, end - start);
    }
    return out;
  }

  /** Core DSP (node-testable): Float32 PCM → { hz, pitch, rate, gender, syllPerSec, brightness }.
   *  Pitch = voiced frames ki median autocorrelation F0; pace = energy-envelope ke syllable
   *  nuclei peaks/sec; brightness = zero-crossing rate (warm ↔ sharp voice). */
  function analyzePcm(samples, sampleRate) {
    const sr = Number(sampleRate) > 0 ? Number(sampleRate) : 8000;
    const pcm = Float32Array.from(samples || []);
    const seconds = pcm.length / sr;
    if (pcm.length < sr * 0.4) return { ok: false, reason: 'The sample is too short — record/upload at least 2–3 seconds of voice.', seconds };
    const win = Math.max(16, Math.round(sr * 0.04)); // 40 ms
    const hop = Math.max(8, Math.round(sr * 0.02));  // 20 ms hop
    const energies = [];
    for (let start = 0; start + win <= pcm.length; start += hop) {
      let sum2 = 0;
      for (let i = start; i < start + win; i++) sum2 += pcm[i] * pcm[i];
      energies.push(Math.sqrt(sum2 / win));
    }
    const sortedE = energies.slice().sort((a, b) => a - b);
    const medianE = sortedE[Math.floor(sortedE.length / 2)] || 0;
    const peakE = sortedE[Math.floor(sortedE.length * 0.95)] || 0;
    if (peakE < 0.008) return { ok: false, reason: 'No voice found in the sample — speak into the mic and record, or upload a clear audio file.', seconds };
    const voiceFloor = Math.max(0.012, peakE * 0.22);

    // ---- pitch: har voiced frame par normalized autocorrelation ----
    const minLag = Math.floor(sr / 400); // 400 Hz max (child/female high)
    const maxLag = Math.floor(sr / 65);  // 65 Hz min (deep male)
    const f0s = [];
    for (let start = 0, fi = 0; start + win <= pcm.length; start += hop, fi++) {
      const rms = energies[fi];
      if (!(rms > voiceFloor)) continue;
      const corr = new Float32Array(maxLag + 2);
      let bestCorr = 0;
      for (let lag = minLag; lag <= Math.min(maxLag, win - 2); lag++) {
        let c = 0, energy = 0;
        for (let i = 0; i + lag < win; i++) {
          const a = pcm[start + i];
          c += a * pcm[start + i + lag];
          energy += a * a;
        }
        corr[lag] = energy > 0 ? c / energy : 0;
        if (corr[lag] > bestCorr) bestCorr = corr[lag];
      }
      if (bestCorr > 0.5) {
        // Sine me har period-multiple par correlation ~1 hoti hai — pehla significant
        // peak lo (>= 85% of best), warna 200Hz galat 66Hz padh jayega.
        let pick = 0;
        const hi = Math.min(maxLag, win - 2);
        for (let lag = minLag + 1; lag < hi; lag++) {
          if (corr[lag] >= bestCorr * 0.85 && corr[lag] >= corr[lag - 1] && corr[lag] >= corr[lag + 1]) { pick = lag; break; }
        }
        if (!pick) for (let lag = minLag; lag <= hi; lag++) { if (corr[lag] === bestCorr) { pick = lag; break; } }
        if (pick) f0s.push(clampNum(sr / pick, 60, 420));
      }
    }
    f0s.sort((a, b) => a - b);
    const hz = f0s.length ? f0s[Math.floor(f0s.length / 2)] : 0;

    // ---- pace: energy envelope ke local maxima = syllable nuclei ----
    const smooth = energies.map((e, i) => (energies[i - 1] || e) + e + (energies[i + 1] || e));
    const smoothPeak = Math.max(...smooth, 1);
    let peaks = 0;
    for (let i = 1; i < smooth.length - 1; i++) {
      if (smooth[i] > smooth[i - 1] && smooth[i] >= smooth[i + 1] && smooth[i] > smoothPeak * 0.24 && energies[i] > voiceFloor) peaks++;
    }
    const syllPerSec = clampNum(peaks / Math.max(seconds, 0.5), 1, 8);

    // ---- brightness: zero-crossing rate ----
    let zc = 0;
    for (let i = 1; i < pcm.length; i++) if ((pcm[i - 1] < 0) !== (pcm[i] < 0)) zc++;
    const brightness = (zc / pcm.length) * sr; // crossings per second

    const gender = hz ? (hz < 165 ? 'male' : 'female') : (brightness > 1400 ? 'female' : 'male');
    // speechSynthesis mapping: ~200Hz ≈ pitch 1.0 (typical default awaaz)
    const pitch = clampNum(Math.round((hz ? hz / 200 : gender === 'female' ? 1 : 0.7) * 20) / 20, 0.5, 1.6);
    const rate = clampNum(Math.round((0.82 + (syllPerSec - 3.2) * 0.11) * 20) / 20, 0.75, 1.4);
    return { ok: true, seconds: Math.round(seconds * 10) / 10, hz: Math.round(hz), pitch, rate, gender, syllPerSec: Math.round(syllPerSec * 10) / 10, brightness: Math.round(brightness), voicedFrames: f0s.length, medianEnergy: Math.round(medianE * 1000) / 1000 };
  }

  /** Browser path: audio file/recorded blob → decode → analyzePcm (8kHz analysis rate). */
  async function analyzeVoiceBlob(blob) {
    const AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext);
    if (!AC) throw new Error('Audio decoding is not supported in this browser — try Chrome/Edge.');
    if (!blob || !blob.size) throw new Error('The audio data is empty — record/upload again.');
    const ctx = new AC();
    try {
      // Kuch browsers gesture ke turant baad AudioContext suspended rakhte hain — decode se pehle resume.
      if (ctx.state === 'suspended' && ctx.resume) { try { await ctx.resume(); } catch { /* optional */ } }
      const arr = await blob.arrayBuffer();
      let audio;
      try { audio = await ctx.decodeAudioData(arr); }
      catch (e1) {
        // Purane Safari ka callback-style decode fallback.
        audio = await new Promise((resolve, reject) => {
          try { ctx.decodeAudioData(arr, resolve, reject); } catch (e2) { reject(e2); }
        });
      }
      const ch = audio.getChannelData(0);
      const target = 8000;
      const pcm = resamplePcm(ch, audio.sampleRate, target);
      const res = analyzePcm(pcm, target);
      return { ...res, duration: Math.round((audio.duration || 0) * 10) / 10 };
    } finally { try { if (ctx.close) ctx.close(); } catch { /* optional */ } }
  }

  /** 🎙 Robust voice capture — MediaRecorder (preview blob) ke SAATH raw PCM bhi capture hota hai
   *  (WebAudio ScriptProcessor), taaki analysis ke liye browser ka audio decode pass na chahiye ho.
   *  Pehle recording sirf blob → decodeAudioData se analyse hoti thi jo kuch browsers/formats me
   *  chup-chaap fail ho jaata tha ("kuch kaam nahi kar raha"). Ab PCM direct analyse hota hai.
   *  Returns: { stream, startedAt, stop() → Promise<{ blob, pcm, sampleRate, seconds }> } */
  async function startVoiceCapture() {
    const md = (typeof navigator !== 'undefined') ? navigator.mediaDevices : null;
    if (!md || typeof md.getUserMedia !== 'function') {
      throw new Error((typeof window !== 'undefined' && window.isSecureContext === false)
        ? 'The mic needs HTTPS (a secure connection) — open the site over https.'
        : 'Mic recording is not supported in this browser — try the latest Chrome/Edge.');
    }
    if (typeof window === 'undefined' || typeof window.MediaRecorder !== 'function') throw new Error('MediaRecorder is not supported — try the latest Chrome/Edge/Firefox.');
    const stream = await md.getUserMedia({ audio: true });
    const chunks = [];
    const pcmParts = [];
    let sampleRate = 0, ac = null, proc = null, srcNode = null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        ac = new AC();
        if (ac.state === 'suspended' && ac.resume) { try { await ac.resume(); } catch { /* optional */ } }
        sampleRate = ac.sampleRate;
        srcNode = ac.createMediaStreamSource(stream);
        proc = ac.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = (e) => { try { pcmParts.push(Float32Array.from(e.inputBuffer.getChannelData(0))); } catch { /* optional */ } };
        srcNode.connect(proc); proc.connect(ac.destination);
      }
    } catch { /* PCM capture optional — blob decode fallback rahega */ }
    const mr = new window.MediaRecorder(stream);
    mr.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    try { mr.start(); } catch { /* kuch browsers me timeslice chahiye */ try { mr.start(250); } catch { /* phir bhi nahi */ } }
    const startedAt = Date.now();
    return {
      stream, startedAt,
      state: () => mr.state,
      stop() {
        return new Promise((resolve) => {
          const finish = (blob) => {
            stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* already */ } });
            try { if (proc) { proc.onaudioprocess = null; proc.disconnect(); } if (srcNode) srcNode.disconnect(); } catch { /* optional */ }
            try { if (ac && ac.close) ac.close(); } catch { /* optional */ }
            let pcm = null;
            if (pcmParts.length) {
              const total = pcmParts.reduce((n, a) => n + a.length, 0);
              pcm = new Float32Array(total);
              let off = 0; pcmParts.forEach((a) => { pcm.set(a, off); off += a.length; });
            }
            resolve({ blob, pcm, sampleRate, seconds: Math.round((Date.now() - startedAt) / 100) / 10 });
          };
          mr.onstop = () => finish(chunks.length ? new Blob(chunks, { type: mr.mimeType || 'audio/webm' }) : null);
          try { mr.stop(); } catch { finish(chunks.length ? new Blob(chunks, { type: 'audio/webm' }) : null); }
          setTimeout(() => { if (mr.state !== 'inactive') finish(null); }, 4000); // safety net
        });
      }
    };
  }

  /** Capture ka analysis — pehle direct PCM (recording), warna blob decode (upload).
   *  Dono forms accept karta hai: startVoiceCapture() ka HANDLE (stop() khud call hota hai) ya
   *  stop() ka RESULT ({ blob, pcm, sampleRate, seconds }) — "Meri awaaz" record flow robust rahe. */
  async function analyzeVoiceCapture(cap) {
    if (cap && typeof cap.stop === 'function') cap = await cap.stop();
    if (cap && cap.pcm && cap.pcm.length && cap.sampleRate > 0) {
      const target = 8000;
      const res = analyzePcm(resamplePcm(cap.pcm, cap.sampleRate, target), target);
      return { ...res, duration: cap.seconds || res.seconds || 0 };
    }
    if (cap && cap.blob) return analyzeVoiceBlob(cap.blob);
    throw new Error('No audio data found in the recording — check the mic permission and try again.');
  }

  // ---- 👂 Wake word ("Hey Gems" style) — transcript me fuzzy match ------------------------------
  /** Normalise: lowercase, punctuation hatao, whitespace collapse (Devanagari letters allowed). */
  const wakeNorm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  /** Chhota Levenshtein — ASR ke misheards ("hey gems" → "hey jems" / "age gems") tolerate karne ke liye. */
  function wakeEditDist(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length; if (!b.length) return a.length;
    if (Math.abs(a.length - b.length) > 2) return 99;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  /** True jab transcript me wake word sunai de — exact substring YA token-wise fuzzy (≤ len/3 edits). */
  function wakeWordMatch(transcript, wakeWord) {
    const t = wakeNorm(transcript), w = wakeNorm(wakeWord);
    if (!t || !w) return false;
    if (t.includes(w)) return true;
    const wt = w.split(' ').filter(Boolean), tt = t.split(' ').filter(Boolean);
    if (!wt.length || tt.length < wt.length) return false;
    for (let i = 0; i + wt.length <= tt.length; i++) {
      let ok = true;
      for (let j = 0; j < wt.length; j++) {
        const tol = Math.max(1, Math.floor(wt[j].length / 3));
        if (wakeEditDist(tt[i + j], wt[j]) > tol) { ok = false; break; }
      }
      if (ok) return true;
    }
    return false;
  }

  const VOICE_PROFILE_LIMIT = { minSeconds: 1.5, maxSeconds: 45 };
  /** "Meri awaaz" profile (derived numbers only — audio kabhi store nahi hoti). */
  function voiceProfile() {
    const p = voicePrefs();
    return p && typeof p.profile === 'object' && p.profile && p.profile.pitch ? p.profile : null;
  }
  /** Profile save (apply bhi kar do pitch/rate) ya null se clear. */
  function setVoiceProfile(profile) {
    if (!profile) return setVoicePrefs({ profile: null, pitch: 0, rate: 0 });
    const cleanProfile = {
      pitch: clampNum(Number(profile.pitch) || 1, 0.5, 1.6),
      rate: clampNum(Number(profile.rate) || 1, 0.75, 1.4),
      hz: Number(profile.hz) || 0,
      gender: profile.gender === 'male' ? 'male' : 'female',
      syllPerSec: Number(profile.syllPerSec) || 0,
      brightness: Number(profile.brightness) || 0,
      seconds: Number(profile.seconds) || 0,
      name: String(profile.name || 'Meri awaaz').slice(0, 40),
      at: Date.now()
    };
    return setVoicePrefs({ profile: cleanProfile, pitch: cleanProfile.pitch, rate: cleanProfile.rate });
  }

  /** Best system voice: pehle user ki chosen URI, phir language, phir profile gender hint. */
  function matchVoice(voices, langKey, profile) {
    const vs = voices || [];
    const p = voicePrefs();
    const wantURI = langKey === 'en' ? p.en : p.hi;
    const chosen = wantURI && vs.find((v) => v.voiceURI === wantURI);
    if (chosen) return chosen;
    const langScore = (v) => {
      const l = String(v.lang || '');
      if (langKey === 'en') return /^en[-_]IN/i.test(l) ? 0 : /^en/i.test(l) ? 1 : 2;
      return /^hi[-_]IN/i.test(l) ? 0 : /^hi/i.test(l) ? 1 : 2;
    };
    const gender = (profile && profile.gender) || (voiceProfile() && voiceProfile().gender) || '';
    const genderScore = (v) => {
      if (!gender) return 0;
      const n = String(v.name || '').toLowerCase();
      const fem = /(female|woman|heera|kalpana|neerja|swara|madhur|veena|isha|aditi|samantha|zira|jenny|aria|sonia|google.*हिन्दी)/.test(n);
      const masc = /(male|man[^a-z]|ravi|hemant|prabhat|kumar|amit|rishabh|david|guy|mark|alex)/.test(n);
      if (gender === 'female') return fem ? -3 : masc ? 3 : 0;
      return masc ? -3 : fem ? 3 : 0;
    };
    return vs.slice().sort((a, b) => langScore(a) - langScore(b) || genderScore(a) - genderScore(b) || String(a.name || '').localeCompare(String(b.name || '')))[0] || vs[0] || null;
  }

  FF.util = {
    esc, clean, num, fmt, fmtShort, pctOf, growth, fmtPct, fmtSigned, deltaHtml, pctHtml,
    suggestDays, suggestMode, runRateDays, runRate, reportBasis, channelBasis, dataBasis, parseDayLabel, ffCapDate, basisText, projectMonthEnd, dispatchCalc, suggestNet, suggestGross, suggestPair, sugCell, sugText,
    MONTHS, MONTHS_LONG, DAYS, pad2, parseDate, parseMonthKey, ymKey, reportDate, reportYm, tvcClass, dateKey, fromDateKey, ymParts, labelYM, labelDate, labelDateKey,
    weekday, daysInMonth, prevMonthKey, nextMonthKey, weekStart, timeLabel, clock12,
    barcode, barcodeKey,
    sum, groupSum, topEntries, sortBy, uniq,
    $, $$, h, debounce, within, breathe, setButtonBusy, withButtonBusy, toast, spinner, loader, loaderStyle, loaderPref, ellipsis, LOADER_STYLES, LOADER_LABELS, errorBox, emptyState, downloadBlob, niceFileName, headShort, withDownloadContext, downloadStart, downloadYield, downloadFail, downloadCsv, tableToRows, slug, stamp, colLetter, colIndex, initTooltip,
    FASTAG_CLASSES, classBadge, skeletonKpis, skeletonTable,
    phoneDigits, waLink, mailLink, copyText, suggest,
    parseDateTime, printReport, recentList, recentAdd, voiceInput, voicePrefs, setVoicePrefs,
    multiSelect, asValueSet, valueSetLabel,
    resamplePcm, analyzePcm, analyzeVoiceBlob, startVoiceCapture, analyzeVoiceCapture, voiceProfile, setVoiceProfile, matchVoice, VOICE_PROFILE_LIMIT,
    wakeNorm, wakeWordMatch
  };
})(window.FF);

// v3.125.537 — koi bhi <form> bina action ke kabhi page ko POST na kare ("Method not allowed" page). Handlers apna kaam karte hain.
try { document.addEventListener('submit', (e) => { const f = e.target; if (f && f.tagName === 'FORM' && !f.getAttribute('action')) e.preventDefault(); }, false); } catch (_) {}

// One delegated handler for the few buttons that used inline onclick (blocked by the strict CSP).
(function () {
  if (typeof document === 'undefined' || window.__ffActBound) return;
  window.__ffActBound = true;
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest && e.target.closest('[data-ff-act]');
    if (!t) return;
    var a = t.getAttribute('data-ff-act');
    if (a === 'print') { e.preventDefault(); window.print(); }
    else if (a === 'reload') { e.preventDefault(); location.reload(); }
    else if (a === 'stop') { e.stopPropagation(); }
  }, true);
})();
