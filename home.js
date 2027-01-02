/* Home page — "GV aaj live" + month KPI cards (EIR) + charts + GV/FF stock.
   • 🟩 GV aaj ka number pehle /api/today (server par GV Master ki chhoti grouped query) se aata hai,
     phir GV Master dataset load hone par usi snapshot se enrich ho jaata hai — bada full-tab download
     kabhi Home ko block nahi karta.
   • 🧾 Saara issuance EIR (First Forward sheet) se: GV channel = master ID 5845036, remaining FF.
     GV ka AAJ ka data EIR me nahi hota (T+1) — isliye aaj sirf GV Master sheet se aata hai.
   • 📦 Stock: FF = StockDataa, GV = Tag Assignment.
   • 🔎 Global search lives in the top bar on every page; the full Master Search page remains under Management.
   Sources are always spelled out under every card. */
window.FF = window.FF || {};
FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, M = FF.model, S = FF.store, G = FF.gv, C = FF.charts;
  // 🤖 v3.125.153: Home ka MTD jis rows se bana — robot bhi wahi use kare (dono ka total ek jaisa)
  let homeRows = null;
  const F = () => FF.filters;
  const esc = U.esc;

  function greeting() {
    const h = new Date().getHours();
    if (h < 12) return 'Good morning';
    if (h < 17) return 'Good afternoon';
    return 'Good evening';
  }
  // `plain` = card ki value ka saaf text (complex cards: Expected / Run Rate) — drawer ke "📌 card = …" line me wahi aata hai.
  /** VC4 · VC20 · VC5+ split chips (bold counts) — Replacement / Chassis / Wrong VRN cards. */
  const clsSplit = (by) => {
    const o = by || {};
    const n = (k) => Number(o[k]) || 0;
    return `<div class="kpi-clsplit">${[['VC4', 'VC4'], ['VC20', 'VC20'], ['VC5+', 'VC5+']].map(([k, l]) => `<span class="${n(k) ? '' : 'zero'}">${l} <b>${U.fmt(n(k))}</b></span>`).join('')}</div>`;
  };
  const kpi = (cls, title, icon, value, foot, spec, plain, spark) => `<div class="kpi ${cls}"${spec ? ` data-kpi="${esc(spec)}"` : ''}${plain ? ` data-kpi-value="${esc(plain)}"` : ''} data-kpi-title="${esc(title)}" role="button" tabindex="0"><div class="kpi-top"><span class="kpi-title">${esc(title)}</span><span class="kpi-icon">${icon}</span></div><div class="kpi-value">${value}</div>${spark || ''}<div class="kpi-foot">${foot || ''}</div></div>`;
  /** 📈 v3.88 — din-wise sparkline (current month, report wale din tak). rows = daily rows (ym, day, n, group, type, vrnType). */
  const dailySeries = (rows, ym, upTo, pick) => {
    const out = Array(Math.max(0, upTo | 0)).fill(0);
    (rows || []).forEach((r) => { if (r.ym !== ym || r.day < 1 || r.day > out.length) return; out[r.day - 1] += pick ? pick(r) : (Number(r.n) || 0); });
    return out;
  };
  /** Har din par hover → tooltip me us din ka exact number (rect hit-area + <title>). */
  const sparkSvg = (vals, tone, ym) => {
    if (!vals.length || vals.every((v) => !v)) return '';
    const w = 100, h = 20, max = Math.max(1, ...vals);
    const step = vals.length > 1 ? w / (vals.length - 1) : w;
    const pts = vals.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`).join(' ');
    const hit = vals.map((v, i) => {
      const dk = `${ym}-${String(i + 1).padStart(2, '0')}`;
      return `<rect x="${(i * step - step / 2).toFixed(1)}" y="0" width="${step.toFixed(1)}" height="${h}"><title>${esc(`${U.labelDateKey(dk)}: ${U.fmt(v)}`)}</title></rect>`;
    }).join('');
    return `<svg class="kpi-spark ${tone || ''}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="${pts}"/>${hit}</svg>`;
  };
  /** Actual vs expected progress bar (card ke andar). */
  const progBar = (actual, exp) => {
    if (!exp || exp <= 0) return '';
    const p = Math.max(0, Math.round(((actual || 0) / exp) * 100));
    return `<div class="kpi-prog" title="Actual ${U.fmt(actual || 0)} / Expected ${U.fmt(exp)} · ${p}%"><span style="width:${Math.min(100, p)}%"></span><em>${p}%</em></div>`;
  };
  const card = (title, body, right) => `<section class="card"><div class="card-head"><div><h3>${title}</h3></div>${right ? `<div class="card-right">${right}</div>` : ''}</div><div class="card-body">${body}</div></section>`;
  const dayKey = (d) => U.dateKey(d);
  const TODAY = () => new Date();
  const todayK = () => dayKey(TODAY());
  const sumN = (rows, fn) => U.sum(rows || [], fn || ((r) => Number(r.n) || 0));
  /** "+12% vs last" (green) / "−8% vs last" (red) — kabhi bhi null ho to "—". */
  const momChip = (cur, last, label) => {
    const g = U.growth(cur, last);
    if (g === null || g === undefined || !Number.isFinite(g)) return `<span class="dim">${esc(label || 'last month')}: ${U.fmt(last || 0)}</span>`;
    return `<span class="dim">${esc(label || 'last month')} <b>${U.fmt(last)}</b></span> · <span class="pct-inline ${g > 0 ? 'pos' : g < 0 ? 'neg' : 'flat'}">${g > 0 ? '▲' : g < 0 ? '▼' : '•'} ${Math.abs(g).toFixed(0)}%</span>`;
  };
  const splitFoot = (ff, gv) => `<span class="hm-split"><span class="ff">🟦 FF <b>${U.fmt(ff)}</b></span><span class="gv">🟩 GV <b>${U.fmt(gv)}</b></span></span>`;

  // ---------------------------------------------------------------- interactive cross-channel issuance explorer
  const EXPLORER_STORAGE_KEY = 'ff-home-issuance-explorer-v1';
  const EXPLORER_CLASSES = ['VC4', 'VC20', 'VC5+'];
  const EXPLORER_FILTERS = {
    channels: [['ff', '🟦 First Forward'], ['gv', '🟩 GV Partner']],
    types: [['replacement', '🔁 Replacement'], ['chassis', '🔧 Chassis']],
    classes: [['VC4', 'VC4'], ['VC20', 'VC20'], ['VC5+', 'VC5+']]
  };
  const cleanSet = (values, options) => new Set([...U.asValueSet(values)].filter((v) => options.includes(String(v))));
  function explorerDateKey(value) {
    if (value === null || value === undefined || value === '') return '';
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : U.dateKey(value);
    const raw = String(value).trim();
    const iso = raw.match(/^(\d{4}-\d{2}-\d{2})/);
    if (iso) return iso[1];
    const parsed = U.parseDate(value);
    return parsed ? U.dateKey(parsed) : '';
  }
  function defaultExplorerRange(now) {
    const d = now instanceof Date ? new Date(now) : new Date();
    return { from: `${U.ymKey(d)}-01`, to: U.dateKey(d) };
  }
  function validExplorerDate(value) {
    const key = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return '';
    const date = U.parseDate(key);
    return date && U.dateKey(date) === key ? key : '';
  }
  function loadExplorerFilters() {
    const defaults = defaultExplorerRange();
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(EXPLORER_STORAGE_KEY) || 'null'); } catch { saved = null; }
    if (!saved || typeof saved !== 'object') saved = {};
    const hasSavedRange = Object.prototype.hasOwnProperty.call(saved, 'from') && Object.prototype.hasOwnProperty.call(saved, 'to');
    const savedDate = (value, fallback) => value === '' && hasSavedRange ? '' : validExplorerDate(value) || fallback;
    return {
      channels: cleanSet(saved.channels, EXPLORER_FILTERS.channels.map(([value]) => value)),
      types: cleanSet(saved.types, EXPLORER_FILTERS.types.map(([value]) => value)),
      classes: cleanSet(saved.classes, EXPLORER_CLASSES),
      from: hasSavedRange ? savedDate(saved.from, defaults.from) : defaults.from,
      to: hasSavedRange ? savedDate(saved.to, defaults.to) : defaults.to
    };
  }
  const explorerFilters = loadExplorerFilters();
  function saveExplorerFilters() {
    try {
      localStorage.setItem(EXPLORER_STORAGE_KEY, JSON.stringify({
        channels: [...explorerFilters.channels], types: [...explorerFilters.types], classes: [...explorerFilters.classes],
        from: explorerFilters.from, to: explorerFilters.to
      }));
    } catch { /* private mode */ }
  }
  function resetExplorerFilters(now) {
    const range = defaultExplorerRange(now);
    explorerFilters.channels.clear(); explorerFilters.types.clear(); explorerFilters.classes.clear();
    explorerFilters.from = range.from; explorerFilters.to = range.to;
    return explorerFilters;
  }
  function explorerRangePreset(preset, now) {
    const d = now instanceof Date ? new Date(now) : new Date();
    const today = U.dateKey(d);
    const monthStart = U.dateKey(new Date(d.getFullYear(), d.getMonth(), 1));
    if (preset === 'today') return { from: today, to: today };
    if (preset === 'month') return { from: monthStart, to: today };
    if (preset === 'last-month') {
      const end = new Date(d.getFullYear(), d.getMonth(), 0);
      return { from: U.dateKey(new Date(end.getFullYear(), end.getMonth(), 1)), to: U.dateKey(end) };
    }
    if (preset === '30d') {
      const start = new Date(d); start.setDate(start.getDate() - 29);
      return { from: U.dateKey(start), to: today };
    }
    if (preset === 'all') return { from: '', to: '' };
    return { from: monthStart, to: today };
  }
  function explorerChannel(row) {
    const value = String(row && row.channel || (row && row.gvName ? 'GV Partner' : '')).trim().toLowerCase();
    return /^(gv|green)|gv partner/.test(value) ? 'gv' : 'ff';
  }
  function explorerClass(row) {
    const group = String(row && row.group || '').trim().toUpperCase();
    if (EXPLORER_CLASSES.includes(group)) return group;
    const cls = String(row && row.cls || '').trim();
    return cls && M && typeof M.classGroup === 'function' ? M.classGroup(cls) : '';
  }
  function explorerHasType(row, kind) {
    const typeText = `${row && row.type || ''} ${row && row.status || ''} ${row && row.tagType || ''}`;
    if (kind === 'replacement') return /replace/i.test(typeText);
    if (kind === 'chassis') return /chassis/i.test(`${typeText} ${row && row.vrnType || ''}`);
    return false;
  }
  function filterExplorerRows(rows, filters, allowedChannels) {
    const f = filters || {};
    const allowed = new Set((allowedChannels || ['ff', 'gv']).map((v) => /^(gv|green)/i.test(String(v)) ? 'gv' : 'ff'));
    const channels = cleanSet(f.channels || f.ch, ['ff', 'gv']);
    const types = cleanSet(f.types || f.type, EXPLORER_FILTERS.types.map(([value]) => value));
    const classes = cleanSet(f.classes || f.class, EXPLORER_CLASSES);
    let from = validExplorerDate(f.from) || '', to = validExplorerDate(f.to) || '';
    if (from && to && from > to) [from, to] = [to, from];
    return (rows || []).filter((row) => {
      const channel = explorerChannel(row);
      if (!allowed.has(channel) || (channels.size && !channels.has(channel))) return false;
      const key = explorerDateKey(row.key || row.dateKey || row.date || row.d);
      if (from && (!key || key < from)) return false;
      if (to && (!key || key > to)) return false;
      if (classes.size && !classes.has(explorerClass(row))) return false;
      if (types.size && ![...types].some((kind) => explorerHasType(row, kind))) return false;
      return true;
    });
  }
  function explorerTotals(rows) {
    const empty = () => ({ VC4: 0, VC20: 0, 'VC5+': 0 });
    const byChannel = { ff: empty(), gv: empty() };
    let total = 0;
    for (const row of rows || []) {
      const channel = explorerChannel(row), group = explorerClass(row);
      if (!EXPLORER_CLASSES.includes(group)) continue;
      const n = Math.max(0, Number(row.n) || 0);
      byChannel[channel][group] += n;
      total += n;
    }
    return { byChannel, total, rows: (rows || []).length, byClass: Object.fromEntries(EXPLORER_CLASSES.map((group) => [group, byChannel.ff[group] + byChannel.gv[group]])) };
  }
  function explorerDaily(rows, filters, allowedChannels) {
    const f = filters || {};
    const keys = (rows || []).map((row) => explorerDateKey(row.key || row.dateKey || row.date || row.d)).filter(Boolean).sort();
    if (!keys.length) return {
      keys: [], labels: [], tipLabels: [],
      byChannel: { ff: [], gv: [] },
      byClass: { VC4: [], VC20: [], 'VC5+': [] },
      byType: { replacement: [], chassis: [] },
      from: '', to: '', capped: false, undated: (rows || []).length, total: 0
    };
    let from = validExplorerDate(f.from) || keys[0], to = validExplorerDate(f.to) || keys[keys.length - 1];
    if (from > to) [from, to] = [to, from];
    const fullFrom = from, fullTo = to;
    const dayNumber = (key) => { const [y, m, d] = key.split('-').map(Number); return Math.floor(Date.UTC(y, m - 1, d) / 86400e3); };
    const dayCount = dayNumber(to) - dayNumber(from) + 1;
    const capped = dayCount > 366;
    if (capped) {
      const end = U.fromDateKey(to); end.setDate(end.getDate() - 365);
      from = U.dateKey(end);
    }
    const dateKeys = [];
    const cursor = U.fromDateKey(from), end = U.fromDateKey(to);
    while (cursor <= end) { dateKeys.push(U.dateKey(cursor)); cursor.setDate(cursor.getDate() + 1); }

    const daily = {
      ff: new Map(dateKeys.map((key) => [key, 0])),
      gv: new Map(dateKeys.map((key) => [key, 0]))
    };
    const dailyClass = {
      VC4: new Map(dateKeys.map((key) => [key, 0])),
      VC20: new Map(dateKeys.map((key) => [key, 0])),
      'VC5+': new Map(dateKeys.map((key) => [key, 0]))
    };
    const dailyType = {
      replacement: new Map(dateKeys.map((key) => [key, 0])),
      chassis: new Map(dateKeys.map((key) => [key, 0]))
    };
    let total = 0, datedCount = 0;
    for (const row of rows || []) {
      const key = explorerDateKey(row.key || row.dateKey || row.date || row.d);
      if (!key) continue;
      const channel = explorerChannel(row);
      if (!daily[channel] || key < from || key > to) continue;
      const n = Math.max(0, Number(row.n) || 0);
      daily[channel].set(key, (daily[channel].get(key) || 0) + n);
      const group = explorerClass(row);
      if (EXPLORER_CLASSES.includes(group)) dailyClass[group].set(key, (dailyClass[group].get(key) || 0) + n);
      if (explorerHasType(row, 'replacement')) dailyType.replacement.set(key, (dailyType.replacement.get(key) || 0) + n);
      if (explorerHasType(row, 'chassis')) dailyType.chassis.set(key, (dailyType.chassis.get(key) || 0) + n);
      total += n; datedCount++;
    }
    const allowed = new Set((allowedChannels || ['ff', 'gv']).map((v) => /^(gv|green)/i.test(String(v)) ? 'gv' : 'ff'));
    return {
      keys: dateKeys,
      labels: dateKeys.map((key) => U.labelDateKey(key, false)),
      tipLabels: dateKeys.map((key) => `${U.labelDateKey(key, true)} · ${key}`),
      byChannel: {
        ff: dateKeys.map((key) => allowed.has('ff') ? daily.ff.get(key) || 0 : 0),
        gv: dateKeys.map((key) => allowed.has('gv') ? daily.gv.get(key) || 0 : 0)
      },
      byClass: Object.fromEntries(EXPLORER_CLASSES.map((group) => [group, dateKeys.map((key) => dailyClass[group].get(key) || 0)])),
      byType: Object.fromEntries([['replacement', 'replacement'], ['chassis', 'chassis']].map(([k, src]) => [k, dateKeys.map((key) => dailyType[src].get(key) || 0)])),
      from, to, fullFrom, fullTo, capped, undated: Math.max(0, (rows || []).length - datedCount), total
    };
  }
  function explorerHtml(rows, allowedChannels) {
    const allowed = [...new Set((allowedChannels || ['ff', 'gv']).map((v) => /^(gv|green)/i.test(String(v)) ? 'gv' : 'ff'))];
    const accessibleFilters = { ...explorerFilters, channels: new Set([...explorerFilters.channels].filter((ch) => allowed.includes(ch))) };
    const matched = filterExplorerRows(rows, accessibleFilters, allowed);
    const totals = explorerTotals(matched);
    const activeChannels = accessibleFilters.channels.size ? allowed.filter((ch) => accessibleFilters.channels.has(ch)) : allowed;
    const daily = explorerDaily(matched, accessibleFilters, allowed);
    const series = activeChannels.map((ch) => ({
      name: ch === 'ff' ? 'First Forward · FF' : 'GV Partner · GV',
      values: daily.byChannel[ch] || [],
      color: ch === 'ff' ? '#2563eb' : '#0d9488'
    }));
    const labelEvery = daily.keys.length > 180 ? 21 : daily.keys.length > 90 ? 14 : daily.keys.length > 45 ? 7 : daily.keys.length > 20 ? 3 : 1;
    const plotWidth = Math.max(640, daily.keys.length * 23 + 56);
    const chartTips = daily.keys.map((key, i) => {
      const total = [...daily.byChannel.ff, ...daily.byChannel.gv].length ? (daily.byChannel.ff[i] || 0) + (daily.byChannel.gv[i] || 0) : 0;
      const rows = [
        `<b>${esc(daily.tipLabels[i] || key)}</b>`,
        `🟦 First Forward: <b>${U.fmt(daily.byChannel.ff[i] || 0)}</b>`,
        `🟩 GV Partner: <b>${U.fmt(daily.byChannel.gv[i] || 0)}</b>`,
        `VC4: <b>${U.fmt(daily.byClass.VC4[i] || 0)}</b>`,
        `VC20: <b>${U.fmt(daily.byClass.VC20[i] || 0)}</b>`,
        `VC5+: <b>${U.fmt(daily.byClass['VC5+'][i] || 0)}</b>`,
        `🔧 Chassis: <b>${U.fmt(daily.byType.chassis[i] || 0)}</b>`,
        `🔁 Replacement: <b>${U.fmt(daily.byType.replacement[i] || 0)}</b>`,
        `🏷️ Total: <b>${U.fmt(total)}</b>`
      ];
      return rows.join('<br>');
    });
    const bars = series.length && daily.keys.length ? C.bars({
      labels: daily.labels, tipLabels: daily.tipLabels, tips: chartTips, height: 220, series,
      showValues: daily.keys.length <= 62, labelEvery, legendAlways: true,
      minPlotWidth: plotWidth
    }) : '';
    const groupButtons = (dim, options) => {
      const active = accessibleFilters[dim];
      const all = `<button type="button" class="home-exp-chip ${active.size ? '' : 'on'}" data-home-exp-filter="${dim}:all" aria-pressed="${active.size ? 'false' : 'true'}">All</button>`;
      return all + options.filter(([value]) => dim !== 'channels' || allowed.includes(value)).map(([value, label]) => {
        const on = active.has(value);
        return `<button type="button" class="home-exp-chip ${on ? 'on' : ''}" data-home-exp-filter="${dim}:${esc(value)}" aria-pressed="${on ? 'true' : 'false'}">${label}</button>`;
      }).join('');
    };
    const rangeLabel = accessibleFilters.from || accessibleFilters.to
      ? `${accessibleFilters.from ? U.labelDateKey(accessibleFilters.from, true) : 'Start'} → ${accessibleFilters.to ? U.labelDateKey(accessibleFilters.to, true) : 'Today'}`
      : 'All available dates';
    const channelSplit = (group) => allowed.map((ch) => `${ch === 'ff' ? 'FF' : 'GV'} ${U.fmt(totals.byChannel[ch][group])}`).join(' · ');
    const summary = EXPLORER_CLASSES.map((group) => `<div class="home-exp-stat"><span>${group}</span><b>${U.fmt(totals.byClass[group])}</b><small>${channelSplit(group)}</small></div>`).join('');
    const emptyMessage = !matched.length
      ? '<div class="home-exp-empty">No issuance found for this date / filter selection.</div>'
      : '<div class="home-exp-empty">No valid issuance date found in the filtered rows; date-wise bars could not be built.</div>';
    const chartNote = daily.capped
      ? 'The date range is longer than 366 days; the chart shows the latest 366 daily bars.'
      : `${U.fmt(daily.keys.length)} daily bars · ${U.fmt(daily.total)} dated tags`;
    const undatedNote = daily.undated ? ` · ${U.fmt(daily.undated)} rows without a date do not show in the chart` : '';
    return `<section class="card home-exp-card"><div class="card-head"><div><h3>📊 Issuance mix · date-wise</h3><span class="dim small">FF + GV · ${esc(rangeLabel)} · ${U.fmt(totals.total)} tags</span></div><div class="card-right"><button type="button" class="btn small" data-home-exp-reset title="Current month ke default filters lagao">↺ Reset</button></div></div>
      <div class="card-body home-exp-body">
        <div class="home-exp-controls">
          <div class="home-exp-filter"><span>Channel · multi-select</span><div>${groupButtons('channels', EXPLORER_FILTERS.channels)}</div></div>
          <div class="home-exp-filter"><span>Type · multi-select</span><div>${groupButtons('types', EXPLORER_FILTERS.types)}</div></div>
          <div class="home-exp-filter"><span>Class · multi-select</span><div>${groupButtons('classes', EXPLORER_FILTERS.classes)}</div></div>
          <div class="home-exp-filter home-exp-date-filter"><span>Date range</span><div class="home-exp-dates">
            <label>From <input class="input" type="date" id="home-exp-from" data-home-exp-date="from" value="${esc(accessibleFilters.from)}"></label>
            <label>To <input class="input" type="date" id="home-exp-to" data-home-exp-date="to" value="${esc(accessibleFilters.to)}"></label>
          </div><div class="home-exp-presets">${[['today', 'Today'], ['month', 'This month'], ['last-month', 'Last month'], ['30d', 'Last 30 days'], ['all', 'All dates']].map(([key, label]) => `<button type="button" class="chip" data-home-exp-range="${key}">${label}</button>`).join('')}</div></div>
        </div>
        <div class="home-exp-summary" aria-label="Class totals">${summary}</div>
        <div class="home-exp-chart">${bars || emptyMessage}</div>
        <p class="dim small home-exp-note">These are daily FF / GV issuance bars; type, class, channel and date filters all apply. Class-wise totals are above. ${esc(chartNote + undatedNote)}</p>
      </div></section>`;
  }

  /** Month KPI context.
   * FF EIR report T+1 aati hai, isliye October ka expected/run-rate 1 din piche ke
   * received data par based rahega: 3 Oct ko basis 2 Oct tak. GV live rows ko
   * month total me include karna continue rahega, lekin denominator received/report
   * cutoff par rahega taaki current day ko prematurely full day na maana jaye.
   */
  function monthContext(rows) {
    const curKey = U.reportYm(TODAY());
    const prevKey = U.prevMonthKey(curKey);
    const today = TODAY();
    const lagDays = Math.max(1, Number(
      FF.config && FF.config.ffIssuanceLagDays != null
        ? FF.config.ffIssuanceLagDays
        : 1
    ) || 1);

    // Bank/EIR received-through date: today - 1 by default.
    const receivedDate = new Date(today);
    receivedDate.setDate(receivedDate.getDate() - lagDays);
    // v3.125.1059 — the report of yesterday has not come yet: the last day that has data counts, not an empty day with 0 (at most 4 days back, never into the month before)
    const have = new Set((rows || []).map((r) => r.key));
    if ([...have].some((k) => String(k).startsWith(curKey))) for (let i = 0; i < 4 && receivedDate.getDate() > 1 && U.ymKey(receivedDate) === curKey && !have.has(dayKey(receivedDate)); i++) receivedDate.setDate(receivedDate.getDate() - 1);

    // For current month, the number of reportable/received calendar days is the
    // received date's day. On month boundaries this naturally becomes the prior
    // month's full-day count (e.g. 1 Oct -> 30 Sep).
    const observedDay = receivedDate.getFullYear() === today.getFullYear() &&
      receivedDate.getMonth() === today.getMonth()
      ? Math.max(1, receivedDate.getDate())
      : Math.max(1, U.daysInMonth(U.ymKey(receivedDate)));

    const daysInMonth = U.daysInMonth(curKey);
    const compareDay = Math.max(1, observedDay);
    return {
      curKey,
      prevKey,
      observedDay,
      compareDay,
      daysInMonth,
      receivedDate,
      lagDays
    };
  }

  /** Convert the small server feed's class totals into month-summary rows until full GV Master loads. */
  function feedMatchesCurrentClassMap(live) {
    const current = FF.config && typeof FF.config.gvClassMapVersion === 'function'
      ? FF.config.gvClassMapVersion()
      : '';
    return !!(live && current && live.classMapVersion && live.classMapVersion === current);
  }
  // Expected Today fallback: server feed me expected kabhi transiently missing ho to bhi
  // recent same-weekday GV series se value turant calculate ho jaye.
  function expectedFromWeekdaySeries(series, dayKey) {
    const src = series && typeof series === 'object' ? series : {};
    const day = String(dayKey || todayK());
    const keys = Object.keys(src).filter((k) => k < day).sort().reverse();
    if (!keys.length) return null;
    const parsed = new Date(day + 'T00:00:00Z');
    if (Number.isNaN(parsed.getTime())) return null;
    const wd = parsed.getUTCDay();
    const same = keys.filter((k) => {
      const d = new Date(k + 'T00:00:00Z');
      return !Number.isNaN(d.getTime()) && d.getUTCDay() === wd;
    }).slice(0, 4);
    if (!same.length) return null;
    return Math.round(same.reduce((n, k) => n + (Number(src[k]) || 0), 0) / same.length);
  }

  function liveRowsFromFeed(live) {
    if (!live) return null;
    const key = live.date || todayK();
    const d = U.fromDateKey(key);
    const classes = live.classes && Object.keys(live.classes).length ? live.classes : {
      VC4: live.vc4 || 0, VC20: live.vc20 || 0, 'VC5+': live.vc5p || 0
    };
    return Object.entries(classes).map(([cls, quantity]) => ({
      key, date: d, d, ym: key.slice(0, 7), day: Number(key.slice(8, 10)) || d.getDate(),
      cls, group: M.classGroup(cls), type: 'ISSUANCE', vrnType: '', channel: 'GV Partner',
      n: Math.max(0, Number(quantity) || 0), live: true, source: 'gv-today-feed'
    })).filter((row) => row.n > 0);
  }
  /** Pichhle 4 same-weekday ke GV din (EIR se: master ID 5845036 wali rows) — Expected Today ka average + unke din.
   *  null = EIR rows nahi mili. Card aur click ka drawer (eir=1&dow=…) yahi din dikhate hain. */
  function eirWeekdays(dayKeyNow, rows) {
    const series = {};
    for (const r of rows || []) { if (r.channel === 'GV Partner' && r.key && r.key < dayKeyNow) series[r.key] = (series[r.key] || 0) + (Number(r.n) || 0); }
    const wd = U.fromDateKey(dayKeyNow).getDay();
    const keys = Object.keys(series).filter((k) => U.fromDateKey(k).getDay() === wd).sort().reverse().slice(0, 4).reverse();
    if (!keys.length) return null;
    return { keys, bars: { labels: keys.map((k) => U.labelDateKey(k)), values: keys.map((k) => series[k]) }, expected: expectedFromWeekdaySeries(series, dayKeyNow) };
  }
  /** Today's GV Master/live-feed rows replace today's EIR GV rows (never add a partial duplicate). */
  function streams(daily, gvTodayRows, replaceGvToday) {
    let rows = (daily || []).slice();
    const tk = todayK();
    const replace = !!replaceGvToday && Array.isArray(gvTodayRows);
    if (replace) rows = rows.filter((r) => !(r.channel === 'GV Partner' && r.key === tk));
    const added = replace ? gvTodayRows.length : 0;
    if (added) rows.push(...gvTodayRows);
    return {
      rows,
      gvLiveAdded: replace,
      ff: rows.filter((r) => r.channel !== 'GV Partner'),
      gv: rows.filter((r) => r.channel === 'GV Partner')
    };
  }

  // GV today ke har class ka highest issuer — live GV Master rows se directly calculate hota hai.
  function gvTodayHighest(rows) {
    const maps = { VC4: new Map(), VC20: new Map(), 'VC5+': new Map() };
    for (const r of rows || []) {
      const group = r.group === 'VC4' ? 'VC4' : r.group === 'VC20' ? 'VC20' : 'VC5+';
      const key = String(r.agentId || r.agentName || '—').trim() || '—';
      const cur = maps[group].get(key) || { name: String(r.agentName || r.agentId || '—').trim() || '—', id: String(r.agentId || '').trim(), n: 0 };
      cur.n += 1;
      maps[group].set(key, cur);
    }
    const best = {};
    for (const group of Object.keys(maps)) {
      best[group] = [...maps[group].values()].sort((a, b) => b.n - a.n || String(a.name).localeCompare(String(b.name)))[0] || null;
    }
    return best;
  }

  const hhmm = (m) => (m === null || m === undefined ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  /** Expected Today card ka neeche wala text: range · backtest accuracy · kis waqt tak ka data. */
  function forecastSub(f) {
    const parts = [];
    if (f.low !== null && f.high !== null) parts.push(`range <b>${U.fmt(f.low)}–${U.fmt(f.high)}</b>`);
    if (f.accuracy !== null) parts.push(`accuracy ~${Math.round(f.accuracy)}% <small>(${f.days} din backtest)</small>`);
    if (f.frac !== null && f.cutoffMins !== null) parts.push(`${U.fmt(f.soFar)} by ${hhmm(f.cutoffMins)} = ~${Math.round(f.frac * 100)}% of the day`);
    return parts.join(' · ');
  }
  // ---------------------------------------------------------------- cards
  /** Flip clock for "Aaj Total (GV live)": only the digits that changed since the last render flip; a +N badge pops on increase. */
  const flipPrevs = {};
  function flipHtml(n, key = 'gv') {
    const v = Math.max(0, Number(n) || 0);
    const str = U.fmt(v);
    const prev = flipPrevs[key] || null;
    const delta = prev != null ? v - prev.n : 0;
    const ps = prev ? prev.s : '';
    const chars = str.split('');
    const off = ps.length - chars.length;
    const html = chars.map((ch, i) => {
      if (!/\d/.test(ch)) return `<span class="ff-sep">${esc(ch)}</span>`;
      const changed = prev == null || ps[i + off] !== ch;
      return `<span class="ff-d${changed ? ' ff-flip' : ''}" style="--i:${i}">${ch}</span>`;
    }).join('');
    flipPrevs[key] = { n: v, s: str };
    return `<span class="ff-flipclock" aria-label="${esc(str)}">${html}</span>${delta > 0 ? `<span class="ff-plus">+${U.fmt(delta)}</span>` : ''}`;
  }
  function gvLiveHtml(live) {
    const tk = todayK();
    const pace = live.pace;
    const expected = live.expected;
    const sourceNote = live.source === 'master'
      ? 'GV Master sheet (live, just loaded)'
      : `GV Master sheet (live${live.stale ? ' · stale fallback' : live.cached ? ' · recent cache' : ''}, server feed)`;
    // Expected Today = pichhle 4 same-weekday ka average → drawer wahi 4 din (aaj ke weekday wale) dikhata hai, aaj ki rows nahi.
    const expectedTodaySpec = () => {
      const t = TODAY(), from = new Date(t), to = new Date(t);
      from.setDate(from.getDate() - 28); to.setDate(to.getDate() - 1);
      const ks = Array.isArray(live.weekdayKeys) && live.weekdayKeys.length ? live.weekdayKeys.slice().sort() : null;
      return `src=gv&scope=range&from=${ks ? ks[0] : dayKey(from)}&to=${dayKey(to)}&dow=${t.getDay()}&view=weekday&eir=1`;
    };
    const cards = [
      kpi('g11 ff-live', 'Aaj Total (GV live)', '<span class="ff-livedot" aria-hidden="true"></span>🏷️', flipHtml(live.total),
        live.forecast ? `expected <b>${U.fmt(expected)}</b> · remaining ~${U.fmt(Math.max(0, (expected || 0) - (live.total || 0)))}` : `${expected != null ? `expected <b>${U.fmt(expected)}</b> · ` : ''}pace ${pace != null ? U.fmt(pace) : '—'} day-end`,
        `src=gv&scope=day&date=${tk}`, `${U.fmt(live.total)} tags today`),
      kpi('g3', 'VC4', '🚗', U.fmt(live.vc4), live.total ? `${U.fmtPct(U.pctOf(live.vc4, live.total), 0)} share` : '—', `src=gv&scope=day&date=${tk}&f=vc4`),
      kpi('g8', 'VC20', '🛻', U.fmt(live.vc20), live.total ? `${U.fmtPct(U.pctOf(live.vc20, live.total), 0)} share` : '—', `src=gv&scope=day&date=${tk}&f=vc20`),
      kpi('g6', 'VC5+', '🚚', U.fmt(live.vc5p), live.total ? `${U.fmtPct(U.pctOf(live.vc5p, live.total), 0)} share` : '—', `src=gv&scope=day&date=${tk}&f=vc5p`),
      kpi('g5', 'Replacement', '🔁', U.fmt(live.replacement), `${live.total ? `${U.fmtPct(U.pctOf(live.replacement, live.total), 0)} of today` : '—'}${clsSplit(live.replacementBy)}`, `src=gv&scope=day&date=${tk}&f=repl`),
      kpi('g7', 'Chassis', '🔧', U.fmt(live.chassis), `${live.total ? `${U.fmtPct(U.pctOf(live.chassis, live.total), 0)} of today` : '—'}${clsSplit(live.chassisBy)}`, `src=gv&scope=day&date=${tk}&f=chassis`),
      kpi('g-red', 'Wrong VRN', '⚠️', U.fmt(live.wrongVrn || 0), live.total ? `${U.fmtPct(U.pctOf(live.wrongVrn || 0, live.total), 0)} of today${clsSplit(live.wrongVrnBy)}` : 'VRN length rule', `src=gv&scope=day&date=${tk}&f=wrong`),
      kpi('g2', 'Expected Today', '🎯', expected != null ? U.fmt(expected) : '—',
        live.forecast ? forecastSub(live.forecast) : (live.weekdayNote ? esc(live.weekdayNote) : 'average of recent same weekdays'),
        expectedTodaySpec(), expected != null ? `Expected ${U.fmt(expected)}` : ''),
      kpi('g10', 'Today Highest Issued', '🏆',
        live.highest ? `<div class="hm-highest-list">
          ${[['VC4', 'vc4'], ['VC20', 'vc20'], ['VC5+', 'vc5p']].map(([group, f]) => {
            const best = live.highest[group];
            // Har class ki row apne top issuer ki aaj ki rows kholti hai (pehle card ek nakli filter naam se poora din kholta tha).
            const rowSpec = best && best.n ? ` data-kpi="${esc(`src=gv&scope=day&date=${tk}&f=${f}&agent=${encodeURIComponent(best.name)}${best.id ? `&agentId=${encodeURIComponent(best.id)}` : ''}`)}" data-kpi-title="${esc(`Highest ${group} today · ${best.name}`)}" role="button" tabindex="0" title="${esc(`${best.name} ki aaj ki ${group} rows`)}"` : '';
            return `<div${rowSpec}><span>${group}</span><b>${esc(best ? best.name : '—')}</b><strong>${U.fmt(best ? best.n : 0)}</strong></div>`;
          }).join('')}
        </div>` : '—',
        live.highest ? 'Class-wise highest issuer · Today · click a row to see its tags' : 'Loading the class-wise highest issuers…',
        `src=gv&scope=day&date=${tk}`)
    ];
    const errorNote = live.error
      ? `<p class="hm-warn">⚠️ GV live feed error: ${esc(live.error)}. Check the connection / sheet mapping; the snapshot will update as soon as GV Master refreshes.</p>`
      : '';
    const zeroNote = live.total === 0 && !live.error
      ? `<p class="hm-warn">⚠️ Today rows have not arrived in the GV Master sheet yet (or only new tags are pending in the bank feed) — this number will update automatically once they arrive. You can also press ↻ Refresh.</p>`
      : '';
    return card(`🟩 GV · Aaj ka live <span class="dim">· ${esc(U.labelDate(TODAY(), true))} (${esc(U.weekday(TODAY()))}) · ${esc(sourceNote)}</span>`,
      `<div class="kpi-grid mini gv-aaj-grid" data-countup="off">${cards.join('')}</div>
       ${errorNote}${zeroNote}
       <p class="dim small" style="margin:10px 0 0">🎯 <b>Expected Today</b> = ${live.forecast ? `GV Master forecast: weekday pattern (8 weeks) × recent level (14 days) = base <b>${U.fmt(live.forecast.base)}</b>${live.forecast.intraday !== null ? `, and today's pace (on past days, ~${Math.round(live.forecast.frac * 100)}% of the day is done by this time → <b>${U.fmt(live.forecast.intraday)}</b>)` : ''} — the weight of the pace grows as the day goes on. Accuracy = how accurate this same model was at this same time yesterday` : `average of the last 4 same weekdays (last month included)${live.weekdayNote ? ` — ${esc(live.weekdayNote)}` : ''}. ⚡ Pace = tags so far ÷ hours so far × 24`}. Click any card to see which agent/TL issued them, with tag-level rows.</p>`,
      `<a class="btn small" href="#/gvDashboard">🚀 GV Dashboard →</a>`);
  }

  function monthKpiHtml(ctx, sf, sg, sc, lastRows, wrong) {
    const { curKey, prevKey, observedDay, compareDay, daysInMonth } = ctx;
    const reportDay = Math.max(0, observedDay);
    const lastSum = M.summary(lastRows, prevKey, compareDay, '');
    const lastFull = M.summary(lastRows, prevKey);
    const lastTotalFull = lastFull.total;
    // Expected uses only complete/report-available days. Today's live GV row is excluded
    // when FF/EIR is T+1, so today's partial day never inflates the monthly run-rate.
    const inReport = (r) => r.ym !== curKey || Number(r.day) <= reportDay, allRows = sf.rows || [], reportedRows = allRows.every(inReport) ? allRows : allRows.filter(inReport);
    const reportedSc = M.summary(reportedRows, curKey);
    // Use the same report-cutoff snapshot for totals AND the FF/GV breakdown cards.
    // This prevents live GV / future-dated EIR rows from making card splits exceed MTD totals.
    // 🟦/🟩 Card ke neeche FF / GV split = wahi rows jinse upar ka number (sc) bana — warna 1,323 ke neeche 1,121 + 172 = 1,293 dikhta tha.
    const curFf = M.summary(sf.ff || [], curKey);
    const curGv = M.summary(sf.gv || [], curKey);
    // Expected / Run Rate drawer: report-cutoff tak ka period (aaj ka adhura din shaamil nahi) — card ke formula jaisa.
    const cutKey = reportDay ? `${curKey}-${String(reportDay).padStart(2, '0')}` : '';
    const fcSpec = (view) => (cutKey ? `src=both&scope=range&from=${curKey}-01&to=${cutKey}&view=${view}&eir=1` : `src=both&scope=mtd&ym=${curKey}&eir=1`);
    const rate = observedDay ? reportedSc.total / observedDay : 0;
    const commercialRate = observedDay ? reportedSc.comm / observedDay : 0;
    const expected = observedDay ? Math.round(rate * daysInMonth) : 0;
    const expectedCommercial = observedDay ? Math.round(commercialRate * daysInMonth) : 0;
    // Expected month-end class counts vs the previous full month.
    const expectedByClass = {
      vc4: observedDay ? Math.round((reportedSc.vc4 / observedDay) * daysInMonth) : 0,
      vc20: observedDay ? Math.round((reportedSc.vc20 / observedDay) * daysInMonth) : 0,
      vc5p: observedDay ? Math.round((reportedSc.vc5p / observedDay) * daysInMonth) : 0
    };
    const forecastVsLast = (current, previous) => {
      if (!previous) return '<span class="hm-expected-change flat">— vs last month</span>';
      const pct = ((current - previous) / previous) * 100;
      const state = pct > 0 ? 'pos' : pct < 0 ? 'neg' : 'flat';
      const arrow = pct > 0 ? '▲' : pct < 0 ? '▼' : '•';
      return `<span class="hm-expected-change ${state}">${arrow} ${Math.abs(pct).toFixed(1)}% vs last month</span>`;
    };
    const expectedClassRow = (label, current, previous) =>
      `<div class="hm-expected-row"><span class="hm-expected-current"><b>${label}</b><strong>${U.fmt(current)}</strong>${forecastVsLast(current, previous)}</span><span class="hm-expected-previous"><small>Last month</small><b>${U.fmt(previous)}</b></span></div>`;
    const lastExpected = lastSum.total ? Math.round((lastSum.total / Math.min(compareDay, U.daysInMonth(prevKey))) * U.daysInMonth(prevKey)) : 0;
    // Kal ka issuance (last complete day) + pichhle months ka wahi tareekh
    const y = ctx.receivedDate ? new Date(ctx.receivedDate) : new Date(TODAY()); if (!ctx.receivedDate) y.setDate(y.getDate() - 1);
    const yKey = dayKey(y);
    const yDay = y.getDate();
    const lastDayNow = sumN(sf.rows.filter((r) => r.key === yKey));
    const lastDayPrev = sumN(lastRows.filter((r) => r.ym === prevKey && r.day === Math.min(yDay, U.daysInMonth(prevKey))));
    const yFf = sumN(sf.ff.filter((r) => r.key === yKey));
    const yGv = sumN(sf.gv.filter((r) => r.key === yKey));
    const monthLabel = U.labelYM(curKey, true);
    const prevLabel = U.labelYM(prevKey, true);
    // ⚠️ Wrong VRN = VRN length rules (same as GV today live) on EIR VRN column — FF + GV, class-wise. wrong = {cur, last} | 'loading' | null
    const wrongVrnCard = (() => {
      if (wrong && wrong.cur) {
        const c = wrong.cur, l = wrong.last;
        const tot = c.ff.total + c.gv.total, lt = l ? l.ff.total + l.gv.total : 0;
        const by = { VC4: c.ff.by.VC4 + c.gv.by.VC4, VC20: c.ff.by.VC20 + c.gv.by.VC20, 'VC5+': c.ff.by['VC5+'] + c.gv.by['VC5+'] };
        const chCls = (lab, o) => `<div class="kpi-chrow"><b>${lab}</b> · VC4 <b>${U.fmt(o.by.VC4)}</b> · VC20 <b>${U.fmt(o.by.VC20)}</b> · VC5+ <b>${U.fmt(o.by['VC5+'])}</b></div>`;
        return { value: U.fmt(tot), plain: `${U.fmt(tot)} · FF ${U.fmt(c.ff.total)} · GV ${U.fmt(c.gv.total)} · VC4 ${U.fmt(by.VC4)} · VC20 ${U.fmt(by.VC20)} · VC5+ ${U.fmt(by['VC5+'])}`, foot: `${l ? momChip(tot, lt, `Last month (${new Date(`${prevKey}-01T00:00:00`).toLocaleString('en', { month: 'short' })} 1–${observedDay})`) : ''}<br>${splitFoot(c.ff.total, c.gv.total)}${clsSplit(by)}${chCls('FF', c.ff)}${chCls('GV', c.gv)}` };
      }
      return { value: wrong === 'loading' ? '…' : '—', foot: wrong === 'loading' ? 'Calculating from VRN length rules…' : 'VRN length rule off / data not available' };
    })();
    const spk = (pick, tone) => sparkSvg(dailySeries(sf.rows, curKey, observedDay, pick), tone, curKey);
    const notCore = (r) => r.group !== 'VC4' && r.group !== 'VC20';
    const sparkFor = {
      g1: spk(null, 'tone-total') + progBar(sc.total, expected), g3: spk((r) => (r.group === 'VC4' ? r.n : 0), 'tone-vc4') + progBar(sc.vc4, expectedByClass.vc4), g8: spk((r) => (r.group === 'VC20' ? r.n : 0), 'tone-vc20') + progBar(sc.vc20, expectedByClass.vc20),
      g6: spk((r) => (notCore(r) ? r.n : 0), 'tone-vc5p') + progBar(sc.vc5p, expectedByClass.vc5p), g12: spk((r) => (r.group !== 'VC4' ? r.n : 0), 'tone-comm'),
      g5: spk((r) => (r.type === 'REPLACEMENT' ? r.n : 0), 'tone-repl'), g7: spk((r) => (/chassis/i.test(r.vrnType) ? r.n : 0), 'tone-chassis'),
      'g-red': spk((r) => (/wrong/i.test(r.vrnType) ? r.n : 0), 'tone-wrong')
    };
    const cards = [
      kpi('g9', `Last day · ${U.labelDate(y)}`, '🗓️', U.fmt(lastDayNow),
        `${momChip(lastDayNow, lastDayPrev, `${prevLabel} ${Math.min(yDay, U.daysInMonth(prevKey))}`)}<br>${splitFoot(yFf, yGv)}`,
        `src=both&scope=day&date=${yKey}&eir=1`),
      kpi('g1', `${monthLabel} total (MTD)`, '🏷️', U.fmt(sc.total),
        `${momChip(sc.total, lastSum.total, `${prevLabel} ${observedDay} din`)}<br>${splitFoot(curFf.total, curGv.total)}`,
        `src=both&scope=mtd&ym=${curKey}&eir=1`, undefined, sparkFor.g1),
      kpi('g3', 'VC4', '🚗', U.fmt(sc.vc4), `${momChip(sc.vc4, lastSum.vc4)}<br>${splitFoot(curFf.vc4, curGv.vc4)}`, `src=both&scope=mtd&ym=${curKey}&f=vc4&eir=1`, undefined, sparkFor.g3),
      kpi('g8', 'VC20', '🛻', U.fmt(sc.vc20), `${momChip(sc.vc20, lastSum.vc20)}<br>${splitFoot(curFf.vc20, curGv.vc20)}`, `src=both&scope=mtd&ym=${curKey}&f=vc20&eir=1`, undefined, sparkFor.g8),
      kpi('g6', 'VC5+', '🚚', U.fmt(sc.vc5p), `${momChip(sc.vc5p, lastSum.vc5p)}<br>${splitFoot(curFf.vc5p, curGv.vc5p)}`, `src=both&scope=mtd&ym=${curKey}&f=vc5p&eir=1`, undefined, sparkFor.g6),
      kpi('g12', 'All Commercial · VC20 + VC5+', '🚛', U.fmt(sc.comm), `${momChip(sc.comm, lastSum.comm, `${prevLabel} · same ${Math.min(compareDay, U.daysInMonth(prevKey))} reported din`)}<br>Last month full <b>${U.fmt(lastFull.comm)}</b> · Expected this month <b>${U.fmt(expectedCommercial)}</b> <span class="dim">(report till ${observedDay ? esc(U.labelDateKey(`${curKey}-${String(observedDay).padStart(2,'0')}`)) : '—'})</span>`, `src=both&scope=mtd&ym=${curKey}&f=comm&eir=1`, undefined, sparkFor.g12),
      kpi('g5', 'Replacement', '🔁', U.fmt(sc.replacement), `${momChip(sc.replacement, lastSum.replacement)}<br>${splitFoot(curFf.replacement, curGv.replacement)}${clsSplit(sc.replacementBy)}`, `src=both&scope=mtd&ym=${curKey}&f=repl&eir=1`, undefined, sparkFor.g5),
      kpi('g7', 'Chassis', '🔧', U.fmt(sc.chassis), `${momChip(sc.chassis, lastSum.chassis)}<br>${splitFoot(curFf.chassis, curGv.chassis)}${clsSplit(sc.chassisBy)}`, `src=both&scope=mtd&ym=${curKey}&f=chassis&eir=1`, undefined, sparkFor.g7),
      kpi('g-red', 'Wrong VRN', '⚠️', wrongVrnCard.value, wrongVrnCard.foot, `src=both&scope=mtd&ym=${curKey}&f=wrong&eir=1`, wrongVrnCard.plain, sparkFor['g-red']),
      kpi('g2', `Expected in ${U.labelYM(curKey)}`, '🎯',
        `<div class="hm-expected-compare">${expectedClassRow('VC4', expectedByClass.vc4, lastFull.vc4)}${expectedClassRow('VC20', expectedByClass.vc20, lastFull.vc20)}${expectedClassRow('VC5+', expectedByClass.vc5p, lastFull.vc5p)}<div class="hm-expected-total"><span>Total Expected</span><b>${U.fmt(expected)}</b></div></div>`,
        `EIR forecast · ${observedDay}/${daysInMonth} reported days · today excluded<br><span class="dim">Report till <b>${observedDay ? esc(U.labelDateKey(`${curKey}-${String(observedDay).padStart(2,'0')}`)) : '—'}</b> · ${esc(U.labelYM(prevKey))} full month <b>${U.fmt(lastTotalFull)}</b></span>`,
        fcSpec('expected'), `Expected ${U.fmt(expected)}`),
      kpi('g13', 'Run Rate · Per Day', '⚡',
        `<div class="hm-runrate-list"><div><span>VC4</span><b>${U.fmt(observedDay ? reportedSc.vc4 / observedDay : 0, true)}</b></div><div><span>VC20</span><b>${U.fmt(observedDay ? reportedSc.vc20 / observedDay : 0, true)}</b></div><div><span>VC5+</span><b>${U.fmt(observedDay ? reportedSc.vc5p / observedDay : 0, true)}</b></div><div class="is-total"><span>Total Run Rate</span><b>${U.fmt(rate, true)}</b></div></div>`,
        `Daily average · EIR till ${esc(ctx.receivedDate ? U.labelDate(ctx.receivedDate, true) : '—')} · 1 day lag`,
        fcSpec('runrate'), `${U.fmt(rate, true)} / day`)
    ];
    // 📸 Snapshot strip — last report day + MTD + expected + run-rate ek line me.
    const snapHtml = `<div class="hm-snap" aria-label="Snapshot"><span class="hm-snap-i">🗓️ Last report <b>${esc(U.labelDate(y, true))}</b> · <b>${U.fmt(lastDayNow)}</b> <small class="dim">(FF ${U.fmt(yFf)} · GV ${U.fmt(yGv)})</small></span><span class="hm-snap-i">🏷️ MTD <b>${U.fmt(sc.total)}</b></span><span class="hm-snap-i">🎯 Expected <b>${U.fmt(expected)}</b></span><span class="hm-snap-i">⚡ Run rate <b>${U.fmt(rate, true)}</b>/din</span><span class="hm-snap-i">📅 Report till <b>${observedDay ? esc(U.labelDateKey(`${curKey}-${String(observedDay).padStart(2, '0')}`)) : '—'}</b></span></div>`;
    return card(`📅 ${esc(monthLabel)} · KPI cards <span class="dim">· issuance from the EIR sheet only (GV = master ID ${esc(FF.config.eir.gvMasterId || '5845036')} rows, everything else FF) · last month vs this month + %</span>`,
      `${snapHtml}<div class="kpi-grid mini hm-month-grid">${cards.join('')}<div id="home-kyc" class="hm-kyc-slot" style="display:contents"></div></div>`,
      `<a class="btn small" href="#/tagIssued?period=month">🏷️ Tag Issued →</a><a class="btn small" href="#/trend">📈 Trend →</a>`);
  }

  // 🎯 Class-wise target achievement. Actual counts are scoped to agents who have a target for that class.
  const TARGET_CLASSES = [{ key: 'vc4', label: 'VC4', group: 'VC4', icon: '🚗', color: 'g3', gvField: 'vc4' }, { key: 'vc20', label: 'VC20', group: 'VC20', icon: '🛻', color: 'g8', gvField: 'vc20' }, { key: 'vc5p', label: 'VC5+', group: 'VC5+', icon: '🚚', color: 'g6', gvField: 'vc5p' }];
  const targetAgentKey = (source, name) => `${source}|${U.clean(name).toUpperCase().replace(/\s+/g, ' ')}`;
  const targetSource = (t) => { const raw = String(t && t.source || String(t && t.key || '').split('|')[0]).toLowerCase(); return /gv/.test(raw) ? 'gv' : 'ff'; };
  const classTargetsConfigured = (t) => TARGET_CLASSES.some((c) => Number(t && t.classTargets && t.classTargets[c.key]) > 0);
  function targetAchievementSummary(targets, ym, ffClassRows, gvAgentRows, allowedChannels) {
    const allowed = new Set(allowedChannels || ['ff', 'gv']);
    const stats = Object.fromEntries(TARGET_CLASSES.map((c) => [c.key, { key: c.key, label: c.label, icon: c.icon, target: 0, issued: 0, remaining: 0, pct: null }]));
    const eligible = Object.fromEntries(TARGET_CLASSES.map((c) => [c.key, new Set()]));
    for (const t of targets || []) {
      if (!t || t.ym !== ym) continue;
      const source = targetSource(t); if (!allowed.has(source)) continue;
      const name = t.agent || String(t.key || '').split('|').slice(1).join('|');
      const key = targetAgentKey(source, name);
      for (const c of TARGET_CLASSES) {
        const target = Math.max(0, Number(t.classTargets && t.classTargets[c.key]) || 0);
        if (!target) continue;
        stats[c.key].target += target; eligible[c.key].add(key);
      }
    }
    const add = (source, name, group, value) => {
      const cls = TARGET_CLASSES.find((c) => c.group === String(group || '').toUpperCase());
      if (!cls || !eligible[cls.key].has(targetAgentKey(source, name))) return;
      stats[cls.key].issued += Math.max(0, Number(value) || 0);
    };
    for (const row of ffClassRows || []) {
      if (!row || row.ym !== ym || String(row.channel || '').toLowerCase() !== 'first forward') continue;
      add('ff', row.name || row.agentName, row.group, row.n);
    }
    for (const row of gvAgentRows || []) {
      if (!row) continue;
      add('gv', row.agentName || row.name, 'VC4', row.vc4);
      add('gv', row.agentName || row.name, 'VC20', row.vc20);
      add('gv', row.agentName || row.name, 'VC5+', row.vc5p);
    }
    for (const c of TARGET_CLASSES) {
      const row = stats[c.key]; row.remaining = Math.max(0, row.target - row.issued);
      row.pct = row.target > 0 ? (row.issued / row.target) * 100 : null;
    }
    const totalTarget = TARGET_CLASSES.reduce((sum, c) => sum + stats[c.key].target, 0);
    const totalIssued = TARGET_CLASSES.reduce((sum, c) => sum + stats[c.key].issued, 0);
    return { classes: stats, totalTarget, totalIssued, totalRemaining: TARGET_CLASSES.reduce((sum, c) => sum + stats[c.key].remaining, 0), totalPct: totalTarget > 0 ? (totalIssued / totalTarget) * 100 : null, configured: totalTarget > 0 };
  }
  function targetAchievementHtml(summary, ym) {
    const metric = (cls, title, icon, row) => kpi(cls, title, icon, row.pct === null ? '—' : `${Math.round(row.pct)}%`,
      row.target > 0 ? `Target <b>${U.fmt(row.target)}</b> · Issued <b>${U.fmt(row.issued)}</b><br>Remaining <b>${U.fmt(row.remaining)}</b>` : 'Class-wise target is not set');
    if (!summary || !summary.configured) return card('🎯 Target Achievement · VC4 / VC20 / VC5+',
      '<div class="hm-target-empty"><b>Class-wise targets are not set yet.</b><p>Save the VC4, VC20 and VC5+ targets on the Agent Targets page. The old overall target is preserved separately.</p><a class="btn small primary" href="#/targets">🎯 Set class-wise targets</a></div>', '');
    const cards = TARGET_CLASSES.map((c) => metric(c.color, `${c.label} Achievement`, c.icon, summary.classes[c.key])).join('');
    const total = { target: summary.totalTarget, issued: summary.totalIssued, remaining: summary.totalRemaining, pct: summary.totalPct };
    return card(`🎯 Target Achievement <span class="dim">· ${esc(U.labelYM(ym, true))}</span>`,
      `<div class="kpi-grid mini hm-target-grid">${cards}${metric('g1', 'Total Achievement', '🏆', total)}</div><p class="dim small hm-target-note">The issued count covers only agents who have a target set for that class. Actual class counts are calculated from existing EIR / GV Master data; no extra target API call is made.</p>`,
      '<a class="btn small" href="#/targets">⚙️ Manage targets →</a>');
  }

  // ---------------------------------------------------------------- management pulse (uses already-loaded data; no extra API call)
  function managementPulseHtml(ctx, sf, liveState, stock) {
    const reportDay = Math.max(1, Number(ctx && ctx.observedDay) || 1);
    const dim = Number(ctx && ctx.daysInMonth) || 30;
    const rows = (sf && sf.rows) || [];
    const reportedRows = rows.filter((r) => r.ym !== (ctx && ctx.curKey) || Number(r.day) <= reportDay);
    const total = sumN(reportedRows);
    const expected = reportDay ? Math.round((total / reportDay) * dim) : 0;
    const live = Number(liveState && liveState.total) || 0;
    const stockTotal = Number(stock && stock.total) || 0;
    const stockRate = reportDay ? total / reportDay : 0;
    const cover = stockRate > 0 ? (stockTotal / stockRate) : null;
    const fresh = liveState && liveState.stale ? '⚠️ Live snapshot stale' : liveState && liveState.error ? '⚠️ Live feed needs check' : '🟢 Live feed healthy';
    const coverText = cover == null ? '—' : U.fmt(cover, true) + ' days';
    return card('🧭 Management Pulse <span class="dim">· from existing data · no extra API call</span>',
      '<div class="hm-pulse-grid">' +
      '<div class="hm-pulse-item"><span>🟢 Live today</span><b>' + U.fmt(live) + '</b><small>' + esc(fresh) + '</small></div>' +
      '<div class="hm-pulse-item"><span>🎯 Month expected</span><b>' + U.fmt(expected) + '</b><small>' + reportDay + '/' + dim + ' reported days · current day excluded</small></div>' +
      '<div class="hm-pulse-item"><span>📦 Stock cover</span><b>' + esc(coverText) + '</b><small>' + U.fmt(stockTotal) + ' total stock · run-rate basis</small></div>' +
      '<div class="hm-pulse-actions"><a class="btn small primary" href="#/performance">🏆 Performance</a><a class="btn small" href="#/stock">📦 Stock</a><a class="btn small" href="#/dispatchPlan">🚚 Dispatch</a><a class="btn small" href="#/dataQuality">🧪 Data Quality</a></div>' +
      '</div>');
  }

  // ---------------------------------------------------------------- ✨ v3.125.190 — Overview dashboard (top: stat cards + charts + top agents/TLs + dhyan do)
  const pctChip = (g) => (g == null || !Number.isFinite(g) ? '' : `<span class="mh-chip ${g >= 0 ? 'up' : 'down'}">${g >= 0 ? '▲' : '▼'} ${Math.abs(g)}%</span>`);
  function overviewStats(ui) {
    const { curKey, prevKey, observedDay } = ui.ctx;
    const eir = ui.daily || ui.sf.rows || [];
    const cur = M.dailySeries(eir, curKey), prev = M.dailySeries(eir, prevKey);
    const day = Math.max(1, observedDay || 1), dim = U.daysInMonth(curKey);
    const vals = cur.totals.slice(0, day);
    const total = U.sum(vals, (v) => v);
    const prevSame = U.sum(prev.totals.slice(0, day), (v) => v), prevFull = U.sum(prev.totals, (v) => v);
    const lastVal = vals.length ? vals[vals.length - 1] : 0, lastPrev = vals.length > 1 ? vals[vals.length - 2] : 0;
    const rate = total / day, exp = Math.round(rate * dim);
    const prevRate = prevFull / Math.max(1, U.daysInMonth(prevKey));
    const chRate = (ch) => { let t = 0; for (const r of eir) if (r.ym === curKey && r.day <= day && r.channel === ch) t += r.n; return t / day; };
    const g = (a, b) => (b > 0 ? Math.round((a / b - 1) * 100) : null);
    const dayLbl = `${day} ${(U.MONTHS && U.MONTHS[Number(curKey.slice(5, 7)) - 1]) || ''}`.trim();
    const stat = (tone, icon, title, value, chip, sub, spark) => `<div class="mh-stat ${tone}"><div class="mh-stat-top"><span class="mh-stat-ic">${icon}</span><span class="mh-stat-t">${esc(title)}</span>${chip}</div><div class="mh-stat-v">${value}</div><div class="mh-stat-s">${sub}</div>${spark || ''}</div>`;
    const sp = (arr, col) => (arr.length > 1 ? C.spark(arr.slice(-14), col) : '');
    return `<div class="mh-stats">
      ${stat('t1', '🏷️', `${U.labelYM(curKey, true)} · MTD till ${dayLbl}`, U.fmt(total), pctChip(g(total, prevSame)), `vs ${U.labelYM(prevKey, true)} 1–${day}: ${U.fmt(prevSame)}`, sp(vals, '#2563eb'))}
      ${stat('t2', '📅', `Last report day · ${dayLbl}`, U.fmt(lastVal), pctChip(g(lastVal, lastPrev)), `previous day: ${U.fmt(lastPrev)}`, sp(vals, '#0ea5e9'))}
      ${stat('t3', '🎯', 'Expected month-end', U.fmt(exp), pctChip(g(exp, prevFull)), `${U.labelYM(prevKey, true)} full: ${U.fmt(prevFull)} · ${U.fmt(rate, true)} per day`, '')}
      ${stat('t4', '⚡', 'Run-rate / day', U.fmt(rate, true), pctChip(g(rate, prevRate)), `${U.labelYM(prevKey, true)} avg: ${U.fmt(prevRate, true)} per day<span class="mh-rr"><b class="ff">FF ${U.fmt(chRate('First Forward'), true)}</b><b class="gv">GV ${U.fmt(chRate('GV Partner'), true)}</b> /day</span>`, '')}
    </div>`;
  }
  // 🏆 v3.125.685/686 — ONE "Top 25" table (class: all / VC4 / VC20 / VC5+ / commercial): TLs or Direct agents · All classes or Commercial (VC20 + VC5+) · Both / FF / GV
  const T10 = { who: 'tl', cls: 'all', ch: 'both', kind: 'all', sort: '', dir: -1, daily: null, month: '' };
  const t10Ym = () => U.ymKey(U.reportDate ? U.reportDate() : new Date(Date.now() - 864e5));
  const t10PrevYm = (ym) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 2, 1); return U.ymKey(d); };
  const t10Grp = (c) => { c = String(c || '').toUpperCase().replace(/\s+/g, ''); return /^(VC)?4$/.test(c) ? 'VC4' : /^(VC)?20$/.test(c) ? 'VC20' : 'VC5+'; };
  const t10IsChassis = (m) => /chassis/i.test(`${(FF.config.vrnStatus && FF.config.vrnStatus(m.vrn)) || ''} ${m.tagType || ''}`);
  /** v3.125.695 — months the browser already has tag-level data for (EIR daily + GV Master), newest first, excluding the current month */
  function t10Months() {
    const cur = t10Ym(), cnt = new Map(), bump = (ym, n) => { if (ym && ym < cur) cnt.set(ym, (cnt.get(ym) || 0) + n); };
    for (const r of T10.daily || []) bump(r.ym, Number(r.n) || 0);
    const master = FF.gv && FF.gv.get ? FF.gv.get('master') : null;
    if (Array.isArray(master)) for (const m of master) bump(m.ym, 1);
    return [...cnt.entries()].filter(([, n]) => n >= 1000).map(([ym]) => ym).sort().reverse().slice(0, 3);   // only months with full data
  }
  /** v3.125.695 — rows for a PAST month, built from tag-level data (FF: EIR daily · GV: GV Master), same shape as smartQ rows */
  function t10MonthRows(ym, ff, gv) {
    const prev = t10PrevYm(ym), kind = T10.kind, out = new Map();
    const look = new Map(); [...ff, ...gv].forEach((r) => look.set(`${r.ch}|${String(r.id || '').toUpperCase()}`, r));
    const add = (ch, id, name, tl, group, m, isKind, dir) => {
      if (!id) return;
      const rowTl0 = tl && !/^(direct|—|-|null)$/i.test(String(tl).trim()) && !dir ? String(tl).trim() : '';
      const k = `${ch}|${String(id || '').toUpperCase()}|${rowTl0.toLowerCase()}`;   // one row per agent per TL at issue time
      let o = out.get(k);
      // TL = the TL at issue time (same rule as the rest of the site), so a TL's past month matches Master Search
      const rowTl = rowTl0;
      if (!o) { const L = look.get(`${ch}|${String(id || '').toUpperCase()}`); o = { ch, id, name: (L && L.name) || name || id, tl: rowTl || (dir ? '' : (L && L.tl) || ''), direct: rowTl ? false : (dir ? true : (L ? L.direct : true)), cur: 0, allCur: 0, last: 0, vc4: 0, vc20: 0, vc5: 0 }; out.set(k, o); }
      if (m === prev) { o.last += 1; return; }
      o.allCur += 1;
      if (!isKind) return;
      o.cur += 1;
      if (group === 'VC4') o.vc4 += 1; else if (group === 'VC20') o.vc20 += 1; else o.vc5 += 1;
    };
    const master = FF.gv && FF.gv.get ? FF.gv.get('master') : null, haveGv = Array.isArray(master) && master.length;
    if (haveGv) for (const m of master) {
      if (m.ym !== ym && m.ym !== prev) continue;
      const hit = kind === 'all' ? true : kind === 'repl' ? /replacement/i.test(`${m.status || ''} ${m.tagType || ''}`) : t10IsChassis(m);
      add('GV', m.agentId, m.agentName, m.tlName, t10Grp(m.cls), m.ym, hit, m.directAgent === true);
    }
    for (const r of T10.daily || []) {
      if (r.ym !== ym && r.ym !== prev) continue;
      const gvCh = r.channel === 'GV Partner'; if (gvCh && haveGv) continue;
      const hit = kind === 'all' ? true : kind === 'repl' ? r.type === 'REPLACEMENT' : /chassis/i.test(r.vrnType || '');
      const n = Number(r.n) || 0;
      const noTl = !r.tlName || /^(direct|—|-|null)$/i.test(String(r.tlName).trim());
      for (let i = 0; i < n; i++) add(gvCh ? 'GV' : 'FF', r.agentId, r.agentName, r.tlName, r.group === 'VC4' ? 'VC4' : r.group === 'VC20' ? 'VC20' : 'VC5+', r.ym, hit, noTl);
    }
    return [...out.values()];
  }
  /** v3.125.690 — replacement / chassis tags per agent this month, split VC4 / VC20 / VC5+ (from the EIR daily rows + GV live today) */
  function t10KindMap(kind) {
    const daily = T10.daily || [], ym = U.ymKey(U.reportDate ? U.reportDate() : new Date(Date.now() - 864e5)), out = new Map();
    const add = (ch, id, group, n) => {
      const k = `${ch}|${String(id || '').toUpperCase()}`;
      let o = out.get(k); if (!o) { o = { vc4: 0, vc20: 0, vc5: 0, tot: 0 }; out.set(k, o); }
      if (group === 'VC4') o.vc4 += n; else if (group === 'VC20') o.vc20 += n; else o.vc5 += n;
      o.tot += n;
    };
    // GV: straight from GV Master (live, every tag has class + status + VRN / tag type)
    const master = FF.gv && FF.gv.get ? FF.gv.get('master') : null, haveGv = Array.isArray(master) && master.length;
    if (haveGv) {
      for (const m of master) {
        if (m.ym !== ym) continue;
        const hit = kind === 'repl' ? /replacement/i.test(`${m.status || ''} ${m.tagType || ''}`)
          : /chassis/i.test(`${(FF.config.vrnStatus && FF.config.vrnStatus(m.vrn)) || ''} ${m.tagType || ''}`);
        if (!hit) continue;
        const c = String(m.cls || '').toUpperCase().replace(/\s+/g, '');
        add('GV', m.agentId, /^(VC)?4$/.test(c) ? 'VC4' : /^(VC)?20$/.test(c) ? 'VC20' : 'VC5+', 1);
      }
    }
    for (const r of daily) {
      if (r.ym !== ym) continue;
      if (haveGv && r.channel === 'GV Partner') continue;
      const hit = kind === 'repl' ? r.type === 'REPLACEMENT' : /chassis/i.test(r.vrnType || '');
      if (!hit) continue;
      add(r.channel === 'GV Partner' ? 'GV' : 'FF', r.agentId, r.group, Number(r.n) || 0);
    }
    return out;
  }
  function top10Rows() {
    const sq = FF.smartQ; if (!sq || !sq._rows) return null;
    let ff = [], gv = [];
    try { ff = sq._rows.ffRows(); gv = sq._rows.gvRows(); } catch { return null; }
    // v3.125.687 — GV REPORT has no VC20 column (VC20 tags were in nobody's class): count VC20 per GV agent from GV Master (class of every tag)
    if (gv.length && T10.ch !== 'ff') {
      const master = FF.gv && FF.gv.get ? FF.gv.get('master') : null;
      if (Array.isArray(master) && master.length) {
        const ym = U.ymKey(U.reportDate ? U.reportDate() : new Date(Date.now() - 864e5)), by = new Map();
        for (const m of master) if (m.ym === ym && String(m.cls || '').toUpperCase() === 'VC20') { const k = String(m.agentId || '').toUpperCase(); by.set(k, (by.get(k) || 0) + 1); }
        gv = gv.map((r) => { const v = by.get(String(r.id || '').toUpperCase()); return v ? { ...r, vc20: v } : r; });
      } else if (FF.gv && FF.gv.need && !T10.masterAsked) {
        T10.masterAsked = true;
        FF.gv.need('master').then(() => { const h = document.querySelector('[data-mh-t10-host]'); if (h) h.innerHTML = top10Html(true); }).catch(() => {});
      }
    }
    let base = T10.ch === 'ff' ? ff : T10.ch === 'gv' ? gv : [...ff, ...gv];
    if (T10.month) {   // past month: everything from tag-level data
      base = t10MonthRows(T10.month, ff, gv).filter((r) => T10.ch === 'both' || r.ch === T10.ch.toUpperCase());
    } else if (T10.kind !== 'all') {   // replacement / chassis view: class columns count only those tags
      const km = t10KindMap(T10.kind), z = { vc4: 0, vc20: 0, vc5: 0, tot: 0 };
      base = base.map((r) => { const o = km.get(`${r.ch}|${String(r.id || '').toUpperCase()}`) || z; return { ...r, allCur: r.cur, cur: o.tot, vc4: o.vc4, vc20: o.vc20, vc5: o.vc5 }; });
    }
    let list;
    if (T10.who === 'tl') {
      const m = new Map();
      base.filter((r) => r.tl && !r.direct).forEach((r) => {
        const k = `${r.ch}|${r.tl.toLowerCase()}`; let o = m.get(k);
        if (!o) { o = { ch: r.ch, name: r.tl, id: '', agents: 0, active: 0, cur: 0, allCur: 0, last: 0, vc4: 0, vc20: 0, vc5: 0 }; m.set(k, o); }
        o.agents++; if ((r.allCur != null ? r.allCur : r.cur) > 0) o.active++; o.cur += r.cur; o.allCur += (r.allCur != null ? r.allCur : r.cur); o.last += r.last; o.vc4 += r.vc4; o.vc20 += r.vc20; o.vc5 += r.vc5;
      });
      list = [...m.values()];
    } else list = base.filter((r) => r.direct).map((r) => ({ ...r }));
    list.forEach((r) => { r.comm = r.vc20 + r.vc5; r.val = ({ comm: r.comm, vc4: r.vc4, vc20: r.vc20, vc5: r.vc5 })[T10.cls] ?? r.cur; });
    return list.filter((r) => r.val > 0).sort((a, b) => b.val - a.val).slice(0, 25);   // v3.125.686 — top 25 (by the selected value; header sort re-orders these 25)
  }
  function top10Html(have) {
    const rows = have ? top10Rows() : null;
    const seg = (k, v, label) => `<button type="button" class="mh-t10-b${T10[k] === v ? ' on' : ''}" data-mh-t10="${k}:${v}" data-vc="off">${label}</button>`;   // data-vc=off → no class-colour chip on the switch
    const head = `<div class="mh-t10-bar"><span class="mh-t10-g">${seg('who', 'tl', '👥 TLs')}${seg('who', 'direct', '🧍 Direct agents')}</span><span class="mh-t10-g">${seg('cls', 'all', 'All classes')}${seg('cls', 'vc4', 'VC4')}${seg('cls', 'vc20', 'VC20')}${seg('cls', 'vc5', 'VC5+')}${seg('cls', 'comm', '🚛 Commercial')}</span><span class="mh-t10-g">${seg('ch', 'both', 'Both')}${seg('ch', 'ff', '🟦 FF')}${seg('ch', 'gv', '🟩 GV')}</span><span class="mh-t10-g">${seg('kind', 'all', 'All tags')}${seg('kind', 'repl', '🔁 Replacement')}${seg('kind', 'chassis', '🚚 Chassis')}</span><span class="mh-t10-g">${seg('month', '', '📅 This month')}${t10Months().map((ym) => seg('month', ym, esc(U.labelYM(ym, true)))).join('')}</span></div>`;
    const CLS_L = { all: 'all classes', vc4: 'VC4', vc20: 'VC20', vc5: 'VC5+', comm: 'commercial (VC20 + VC5+)' };
    const title = `🏆 Top 25 ${T10.who === 'tl' ? 'TLs' : 'direct agents'} · ${CLS_L[T10.cls] || 'all classes'} · ${T10.ch === 'both' ? 'GV + FF' : T10.ch.toUpperCase()}${T10.kind === 'repl' ? ' · replacement tags' : T10.kind === 'chassis' ? ' · chassis tags' : ''} · ${T10.month ? U.labelYM(T10.month, true) : 'this month'}`;
    let body;
    if (!rows) body = '<p class="dim small">Loading the data…</p>';
    else if (!rows.length) body = `<p class="dim small">No issuance ${T10.month ? `in ${esc(U.labelYM(T10.month, true))}` : 'this month'} for this selection yet.</p>`;
    else {
      const max = Math.max(...rows.map((r) => r.val), 1);
      const g = (a, b) => (b > 0 ? Math.round((a / b - 1) * 100) : null);
      // v3.125.688 — growth like Master Search: today's run-rate → expected month-end vs last full month
      const rd = U.reportDate ? U.reportDate() : new Date(Date.now() - 864e5);
      const ymR = U.ymKey(rd), dayR = Math.max(1, rd.getDate()), dimR = U.daysInMonth(ymR);
      // GV Master is live (today included), FF/EIR runs a day behind → each channel uses its own elapsed days
      const nowD = new Date(), dayGv = U.ymKey(nowD) === ymR ? Math.max(1, nowD.getDate() - 1 + (nowD.getHours() * 60 + nowD.getMinutes()) / 1440) : dayR;
      const expOf = (cur, ch) => Math.round((cur / (ch === 'GV' ? dayGv : dayR)) * dimR);
      const KL = T10.kind === 'repl' ? 'Replacement' : T10.kind === 'chassis' ? 'Chassis' : '';
      const showGrowth = T10.cls === 'all' && T10.kind === 'all';
      const past = !!T10.month;   // a finished month: no forecast, plain month vs the month before
      rows.forEach((r) => { r.ex = past ? r.cur : expOf(r.cur, r.ch); r.gr = showGrowth ? g(r.ex, r.last) : null; r.share = r.allCur ? Math.round((r.cur * 100) / r.allCur) : null; });
      const cols = [
        { k: 'name', l: T10.who === 'tl' ? 'TL' : 'Agent', s: 1 },
        { k: 'ch', l: 'Ch', s: 1 },
        { k: T10.who === 'tl' ? 'agents' : 'id', l: T10.who === 'tl' ? 'Agents' : 'ID', n: 1, s: 1 },
        { k: 'val', l: T10.cls === 'all' ? (KL || (T10.month ? U.labelYM(T10.month, true) : 'This month')) : `${({ vc4: 'VC4', vc20: 'VC20', vc5: 'VC5+', comm: 'Commercial' })[T10.cls]}${KL ? ` · ${KL}` : ''}`, n: 1, s: 1 },
        ...(showGrowth && past ? [{ k: 'gr', l: `${U.labelYM(t10PrevYm(T10.month), true)} · growth`, n: 1, s: 1, t: 'This month vs the month before' }]
          : showGrowth ? [{ k: 'ex', l: 'Expected', n: 1, s: 1, t: `Expected month-end at today's pace (${dayR} of ${dimR} days)` }, { k: 'gr', l: 'Last month · growth', n: 1, s: 1, t: 'Expected month-end vs last full month' }]
          : KL ? [{ k: 'allCur', l: 'All tags', n: 1, s: 1 }, { k: 'share', l: `${KL} %`, n: 1, s: 1, t: `${KL} tags as a share of all tags this month` }]
          : [{ k: 'cur', l: 'All classes', n: 1, s: 1 }]),
        { k: 'vc4', l: KL ? `VC4 · ${KL}` : 'VC4', n: 1, s: 1 }, { k: 'vc20', l: KL ? `VC20 · ${KL}` : 'VC20', n: 1, s: 1 }, { k: 'vc5', l: KL ? `VC5+ · ${KL}` : 'VC5+', n: 1, s: 1 }
      ];
      if (T10.sort && cols.some((c) => c.k === T10.sort)) {
        const k = T10.sort, d = T10.dir;
        rows.sort((a, b) => { const x = a[k], y = b[k]; if (typeof x === 'string' || typeof y === 'string') return String(x || '').localeCompare(String(y || '')) * d; return ((Number(x) || (x === 0 ? 0 : -1e12)) - (Number(y) || (y === 0 ? 0 : -1e12))) * d; });
      }
      const th = (c) => `<th class="${c.n ? 'num ' : ''}mh-t10-sort${T10.sort === c.k ? ' on' : ''}" data-mh-t10-sort="${c.k}"${c.t ? ` title="${esc(c.t)}"` : ''}>${esc(c.l)}${T10.sort === c.k ? (T10.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
      const cell = (r, c) => {
        if (c.k === 'name') { const href = `#/masterSearch?q=${encodeURIComponent(r.name)}${r.id ? `&id=${encodeURIComponent(r.id)}` : ''}&ch=${r.ch === 'GV' ? 'gv' : 'ff'}&k=${T10.who === 'tl' ? 'tl' : 'agent'}`; return `<td><a href="${href}"><b>${esc(r.name)}</b></a>${T10.who === 'tl' ? ` <small class="dim">${U.fmt(r.active)} active</small>` : ''}</td>`; }
        if (c.k === 'ch') return `<td><span class="mh-t10-ch ${r.ch === 'GV' ? 'gv' : 'ff'}">${r.ch}</span></td>`;
        if (c.k === 'id') return `<td class="num"><small class="mono">${esc(r.id || '—')}</small></td>`;
        if (c.k === 'val') return `<td class="num"><b>${U.fmt(r.val)}</b></td>`;
        if (c.k === 'gr') return `<td class="num">${U.fmt(r.last)} ${pctChip(r.gr)}</td>`;
        if (c.k === 'share') return `<td class="num">${r.share == null ? '—' : `${r.share}%`}</td>`;
        return `<td class="num">${U.fmt(r[c.k] || 0)}</td>`;
      };
      body = `<div class="table-wrap"><table class="tbl compact mh-t10-tbl"><thead><tr><th>#</th>${cols.map(th).join('')}<th></th></tr></thead><tbody>${rows.map((r, i) => `<tr><td class="num">${i + 1}</td>${cols.map((c) => cell(r, c)).join('')}<td class="mh-t10-barc"><span class="mh-t10-bar-o"><i style="width:${Math.round(r.val * 100 / max)}%"></i></span></td></tr>`).join('')}</tbody></table></div>${KL ? `<p class="dim small">${KL} tags: FF from the EIR report, GV from GV Master (live). Click any column heading to sort.</p>` : '<p class="dim small">Click any column heading to sort.</p>'}`;
    }
    return card(esc(title), head + body, '');
  }
  if (typeof document !== 'undefined' && !window.__mhT10Bound) {
    window.__mhT10Bound = true;
    document.addEventListener('click', (ev) => {
      const sh = ev.target.closest && ev.target.closest('[data-mh-t10-sort]');
      if (sh) { const k = sh.dataset.mhT10Sort; if (T10.sort === k) T10.dir = -T10.dir; else { T10.sort = k; T10.dir = (k === 'name' || k === 'ch' || k === 'id') ? 1 : -1; } const host = sh.closest('[data-mh-t10-host]'); if (host) host.innerHTML = top10Html(true); return; }
      const b = ev.target.closest && ev.target.closest('[data-mh-t10]'); if (!b) return;
      ev.preventDefault();
      const [k, v] = b.dataset.mhT10.split(':'); T10[k] = v;
      const host = b.closest('[data-mh-t10-host]'); if (host) host.innerHTML = top10Html(true);
    });
  }
  function overviewPanels(force) {
    const sq = FF.smartQ;
    const ans = (id, n) => { try { return sq && sq.answer ? sq.answer(id, n) : null; } catch { return null; } };
    const top = ans('top|all', 6), tl = ans('toptl|all', 6);
    let nFf = 0, nGv = 0;
    try { nFf = sq._rows.ffRows().length; nGv = sq._rows.gvRows().length; } catch { /* data not ready */ }
    // FF + GV dono aane tak (ya ~30 sec baad jo mile) — warna sirf ek channel ka "Top" galat dikhta hai
    const have = !!(top && top.rows && top.rows.length) && ((nFf > 0 && nGv > 0) || !!force);
    const hb = (rows, items) => (rows && rows.length ? C.hbars({ items, valueLabel: 'This month', compareLabel: 'Last month' }) : '<p class="dim small">Data loading…</p>');
    const topCard = `<div class="mh-t10-host" data-mh-t10-host>${top10Html(have)}</div>`;
    const cnt = (id, f) => { if (!have) return null; const a = ans(id, 100000); return a && a.rows ? (f ? a.rows.filter(f).length : a.rows.length) : null; };
    const items = [
      ['😴', 'No tag this month', cnt('inactive|all'), 'inactive|all', 'warn'],
      ['📉', 'De-growth agents', cnt('degrowth|all'), 'degrowth|all', 'down'],
      ['⛽', 'Stock 5 din se kam', cnt('lowcover|all'), 'lowcover|all', 'down'],
      ['🚚', 'Needs dispatch', cnt('dispatch|all'), 'dispatch|all', 'warn'],
      ['🪦', 'Stock pada, issuance zero', cnt('deadstock|all'), 'deadstock|all', 'warn'],
      ['🐢', 'Stock is available, speed is low', cnt('lowissue|all'), 'lowissue|all', 'warn']
    ];
    const att = `<div class="mh-attn">${items.map(([ic, t, n, id, tone]) => `<button type="button" class="mh-attn-row ${tone}" data-mh-sq="${id}"><span class="mh-attn-ic">${ic}</span><span class="mh-attn-t">${esc(t)}</span><b>${n == null ? '…' : U.fmt(n)}</b><span class="mh-attn-go">→</span></button>`).join('')}</div>`;
    return { html: `<div class="mh-panels mh-panels-t10">${topCard}${card('🔔 Dhyan do', att, '')}</div>`, ready: have && nFf > 0 && nGv > 0 };
  }
  // ---------------------------------------------------------------- charts
  function monthCharts(ctx, sf, sc, lastRows, gvLive) {
    const { curKey, prevKey, observedDay } = ctx;
    const cur = M.dailySeries(sf.rows, curKey);
    const prev = M.dailySeries(lastRows, prevKey);
    const labels = cur.days.length ? cur.days.map(String) : ['1'];
    const od = Math.max(1, Number(observedDay) || cur.days.length);
    const curVals = cur.totals.map((v, i) => (i < od ? v : null)); // aaj/future din 0 par girta nahi dikhana
    const prevVals = prev.totals.slice(0, labels.length);
    const line = C.lines({
      labels,
      height: 230,
      series: [
        { name: `${U.labelYM(curKey)} (this month)`, values: curVals, color: '#2563eb' },
        { name: `${U.labelYM(prevKey)} (last month)`, values: prevVals, color: '#bfdbfe', dash: true, area: false }
      ]
    });
    const lastSum = M.summary(lastRows, prevKey, observedDay, '');
    const cmp = C.bars({
      labels: ['VC4', 'VC20', 'VC5+', 'Replacement', 'Chassis'],
      height: 210,
      series: [
        { name: U.labelYM(curKey), values: [sc.vc4, sc.vc20, sc.vc5p, sc.replacement, sc.chassis], color: '#2563eb' },
        { name: `${U.labelYM(prevKey)} (till day ${observedDay})`, values: [lastSum.vc4, lastSum.vc20, lastSum.vc5p, lastSum.replacement, lastSum.chassis], color: '#0d9488' }
      ],
      legendAlways: true
    });
    const donut = C.donut({ items: [{ label: 'VC4', value: sc.vc4 }, { label: 'VC20', value: sc.vc20 }, { label: 'VC5+', value: sc.vc5p }], subtitle: U.labelYM(curKey, true) });
    // same-weekday run-rate (GV) — Expected Today ka basis
    const wdSeries = gvLive && gvLive.weekdayBars ? gvLive.weekdayBars : null;
    const wdChart = wdSeries && wdSeries.labels.length
      ? C.bars({ labels: wdSeries.labels, height: 190, series: [{ name: 'GV same-weekday', values: wdSeries.values, color: '#0d9488' }] })
      : '';
    return `<div class="grid g-2">
        ${card(`📈 ${esc(U.labelYM(curKey, true))} vs ${esc(U.labelYM(prevKey, true))} <span class="dim">· daily issuance (FF + GV, EIR)</span>`, line, '')}
        ${card('🍩 Class mix (MTD, with today)', donut, '')}
      </div>
      <div class="grid g-2">
        ${card('📊 Month-to-date · last vs current', cmp, '')}
        ${wdChart ? card(`🎯 GV same-weekday run-rate <span class="dim">· Expected Today isi se</span>`, wdChart, '') : ''}
      </div>`;
  }

  // v3.125.554 — stock class-wise (VC4, VC5, VC6 … VC20) — 'Commercial' ek bucket nahi
  const clsNum = (c) => { const m = String(c || '').match(/\d+/); return m ? Number(m[0]) : 999; };
  const clsName = (c) => { const t = String(c || '').trim().toUpperCase().replace(/\s+/g, ''); return t || '—'; };
  function clsTotals(rows) { const m = new Map(); (rows || []).forEach((r) => { const k = clsName(r.cls); m.set(k, (m.get(k) || 0) + (Number(r.n) || 0)); }); return [...m.entries()].filter(([k, n]) => n > 0 && !/VEHICLE|^CLASS$/.test(k)).sort((a, b) => clsNum(a[0]) - clsNum(b[0]) || a[0].localeCompare(b[0])); }
  // v3.125.1131 — Stock in field card: number on the left, who holds it on the right (same card height)
  const stockKpi = (cls, src, title, value, foot, spec) => `<div class="kpi ${cls} hm-sp-card" data-kpi="${esc(spec)}" data-kpi-title="${esc(title)}" role="button" tabindex="0"><div class="kpi-top"><span class="kpi-title">${esc(title)}</span><span class="kpi-icon">📦</span></div><div class="hm-sp-row"><div class="hm-sp-main"><div class="kpi-value">${value}</div><div class="kpi-foot">${foot}</div></div><div class="hm-sp" data-hm-split="${src}"><span class="dim small">Agent split loading…</span></div></div></div>`;
  function splitTable(src, s) {
    const rows = src === 'ff'
      ? [['ag', 'Agents', s.agents], ['gva', 'GV agents', s.gvAgents], ['off', 'Office', s.office]]
      : [['ag', 'Agents', s.agents], ['off', 'Office', s.office]];
    const tip = src === 'ff' ? 'Office = not assigned, after taking out the tags that GV agents hold' : 'Office = Tag Assignment rows marked Not Assigned';
    return `<table class="hm-sp-tbl" title="${esc(tip)}"><thead><tr><th></th><th>Total</th><th>VC4/20</th><th>VC5+</th></tr></thead><tbody>${rows.map(([k, l, o]) => `<tr class="${k}"><td><i></i>${esc(l)}</td><td><b>${U.fmt(o.total)}</b></td><td>${U.fmt(o.vc4)}</td><td>${U.fmt(o.vc5p)}</td></tr>`).join('')}</tbody></table>`;
  }
  async function mountSplit(host) {
    const boxes = host ? host.querySelectorAll('[data-hm-split]') : [];
    if (!boxes.length || !FF.auth || typeof FF.auth.api !== 'function') return;
    try {
      const data = await fetchStockMapReady(false);
      const sp = data && data.split;
      boxes.forEach((b) => { const s = sp && sp[b.dataset.hmSplit]; if (b.isConnected) b.innerHTML = s ? splitTable(b.dataset.hmSplit, s) : '<span class="dim small">Agent split not available</span>'; });
    } catch { boxes.forEach((b) => { if (b.isConnected) b.innerHTML = '<span class="dim small">Agent split not ready — refresh</span>'; }); }
  }
  function stockHtml(ffStock, gvStock, sf) {
    const ff = ffStock || { total: 0, vc4: 0, comm: 0, rows: [] };
    const gv = gvStock || { total: 0, vc4: 0, comm: 0, rows: [] };
    const ffRate = M.summary(sf.ff, U.reportYm(TODAY())).avgPerDay || 0;
    const gvRate = M.summary(sf.gv, U.reportYm(TODAY())).avgPerDay || 0;
    const cover = (total, rate) => (rate > 0 ? U.fmt(total / rate, true) : '—');
    const allCls = [...new Set([...(ff.byCls || []), ...(gv.byCls || [])].map((x) => x[0]))].sort((a, b) => clsNum(a) - clsNum(b) || a.localeCompare(b));
    const clsLabels = allCls.length ? allCls : ['VC4', 'Commercial'];
    const pick = (st, fb) => (allCls.length ? allCls.map((c) => ((st.byCls || []).find((x) => x[0] === c) || [0, 0])[1]) : fb);
    // one strip per class: FF and GV share of that class, so a small class is as easy to read as VC4
    const ffV = pick(ff, [ff.vc4, ff.comm]), gvV = pick(gv, [gv.vc4, gv.comm]);
    const strips = `<div class="hm-strips"><div class="hm-strip hd"><span>Class</span><span class="lg"><i class="ff"></i>First Forward <i class="gv"></i>GV Partner</span><span>Total</span></div>${clsLabels.map((c, i) => {
      const f = Number(ffV[i]) || 0, g = Number(gvV[i]) || 0, t = f + g; if (!t) return '';
      const pf = Math.round((f / t) * 100);
      return `<div class="hm-strip"><span class="cg-tag cg-${esc(String(c).toLowerCase().replace(/[^a-z0-9]/g, ''))}">${esc(c)}</span><span class="bar" title="${esc(`${c}: First Forward ${U.fmt(f)} (${pf}%), GV Partner ${U.fmt(g)} (${100 - pf}%)`)}"><i class="ff" style="flex:${f}">${pf >= 12 ? U.fmt(f) : ''}</i><i class="gv" style="flex:${g}">${100 - pf >= 12 ? U.fmt(g) : ''}</i></span><b>${U.fmt(t)}</b></div>`;
    }).join('')}</div>`;
    const topList = (rows, cls) => {
      const list = (rows || []).slice(0, 5);
      if (!list.length) return '<p class="dim small">Loading…</p>';
      return `<div class="hm-toplist">${list.map((r, i) => `<div class="hm-toprow"><span class="rank${i < 3 ? ' medal m' + (i + 1) : ''}">${i < 3 ? '🥇🥈🥉'.slice(i * 2, i * 2 + 2) : i + 1}</span><b>${esc(r.name)}</b><span class="tag ${cls}">${cls === 'gv' ? 'GV' : 'FF'}</span><strong>${U.fmt(r.n)}</strong></div>`).join('')}</div>`;
    };
    return `<div class="hs-badge-row"><span id="hm-stock-badge" class="hs-badge" hidden></span></div><div class="kpi-grid mini hm-stock-grid">
        ${stockKpi('g1', 'ff', 'First Forward · Stock in field', U.fmt(ff.total), `VC4 <b>${U.fmt(ff.vc4)}</b> · Comm <b>${U.fmt(ff.comm)}</b> · cover <b>${esc(cover(ff.total, ffRate))}</b> din`, 'src=ff&scope=stock')}
        ${stockKpi('g2', 'gv', 'GV Partner · Stock in field', U.fmt(gv.total), `VC4 <b>${U.fmt(gv.vc4)}</b> · Comm <b>${U.fmt(gv.comm)}</b> · cover <b>${esc(cover(gv.total, gvRate))}</b> din`, 'src=gv&scope=stock')}
        <div class="kpi g3 hm-gvonly" id="hm-gvonly"><div class="hm-gvonly-open" role="button" tabindex="0" aria-label="GV tags not in FF stock: open tag list"><div class="kpi-top"><span class="kpi-title">GV tags · not in FF stock</span><span class="kpi-icon">🔎</span></div><div class="kpi-value">…</div><div class="kpi-foot">loading…</div></div><div class="hm-gvonly-actions" hidden><button type="button" data-gvo-list>📋 Tag list</button><button type="button" data-gvo-summary>Class-wise</button>${FF.auth.can('export') ? '<a href="/api/stock-map/csv?bucket=gvonly" download>⬇ CSV</a>' : ''}</div></div>
        <div class="kpi hm-gvonly hm-offdisp" id="hm-offdisp"><div class="hm-gvonly-open" role="button" tabindex="0" aria-label="Dispatched barcodes still in office stock: open list"><div class="kpi-top"><span class="kpi-title">Dispatched · still in office stock</span><span class="kpi-icon">🚚</span></div><div class="kpi-value">…</div><div class="kpi-foot">StockDataa × dispatch sheets…</div></div><div class="hm-gvonly-actions" hidden><button type="button" data-od-list>📋 Barcode list</button>${FF.auth.can('export') ? '<a href="/api/office-dispatched?csv=1" download>⬇ CSV</a>' : ''}</div></div>
      </div>
      <div class="hm-stock3">
        ${card('📊 Stock by class <span class="dim">· FF vs GV</span>', strips, '')}
        ${card('🟦 First Forward · top stock holders <span class="dim">· StockDataa</span>', `<div data-hm-hold="ff">${topList(ff.rows, 'ff')}</div>`, '<a class="btn small" href="#/stock">📦 Stock →</a>')}
        ${card('🟩 GV Partner · top stock holders <span class="dim">· Tag Assignment</span>', `<div data-hm-hold="gv">${topList(gv.rows, 'gv')}</div>`, '<a class="btn small" href="#/gvStock">📦 GV Stock →</a>')}
      </div>`;
  }

  /** Top holders: TLs, and agents without a TL by their own name. Tags the sheet has not given to anybody are told apart, not listed as a nameless holder. */
  function stockHolders(list) {
    const none = (v) => !v || /^(—|-|na|n\/a|direct|unassigned|not assigned)$/i.test(String(v).trim());
    const m = new Map(); let free = 0;
    (list || []).forEach((r) => { const n = Number(r.n) || 0; if (!n) return; const nm = none(r.tlName) ? r.agentName : r.tlName; if (none(nm)) { free += n; return; } const k = String(nm).trim().toUpperCase(); const o = m.get(k) || { name: String(nm).trim(), n: 0 }; o.n += n; m.set(k, o); });
    return { rows: [...m.values()].sort((a, b) => b.n - a.n).slice(0, 5), free };
  }

  // ---------------------------------------------------------------- render
  // renderCtx.bootGate (app.js splash): true ho to render apne SAARE sections ke data paint karne
  // ke baad hi resolve hota hai — "Opening your workspace" animation hatate hi Home poora bhara dikhe.

  // ===== 🕒 v178 — Sheets ka "last data update" (GV Master · Tag Assignment · EIR · StockDataa) =====
  // Sheet ka asli "last edited" Google se gviz me nahi milta; isliye har sheet ke sabse naye record ka
  // date + time dikhate hain (EIR: issue date · StockDataa: allocation time · GV Master: date + time
  // column · Tag Assignment: allocation/date column). Time column na ho to sirf date aur saaf note.
  const freshness = (() => {
    let memo = null, memoAt = 0, inflight = null;
    const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    function fromParts(y, mo, d, hh, mi, ss, hasTimeHint) {
      const dt = new Date(+y, +mo, +d, +(hh || 0), +(mi || 0), +(ss || 0));
      if (isNaN(dt)) return null;
      return { d: dt, hasTime: hasTimeHint !== undefined ? hasTimeHint : !!(+hh || +mi || +ss) };
    }
    function parseText(str) {
      const t = String(str == null ? '' : str).trim();
      if (!t) return null;
      let m = t.match(/^Date\((\d{4}),(\d{1,2}),(\d{1,2})(?:,(\d{1,2}),(\d{1,2})(?:,(\d{1,2}))?)?/);
      if (m) return fromParts(m[1], m[2], m[3], m[4], m[5], m[6]);
      m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
      if (m) return fromParts(m[1], +m[2] - 1, m[3], m[4], m[5], m[6]);
      m = t.match(/^(\d{1,2})[-/. ](\d{1,2}|[A-Za-z]{3,9})[-/. ,]+(\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?)?/);
      if (m) {
        let mo = /^\d+$/.test(m[2]) ? +m[2] - 1 : MONTHS[m[2].slice(0, 3).toLowerCase()];
        if (mo === undefined || isNaN(mo)) return null;
        let y = +m[3]; if (y < 100) y += 2000;
        let hh = +(m[4] || 0); const ap = (m[7] || '').toLowerCase();
        if (ap === 'pm' && hh < 12) hh += 12; if (ap === 'am' && hh === 12) hh = 0;
        const a = fromParts(y, mo, m[1], hh, m[5], m[6], m[4] !== undefined);
        // v3.125.672 — "1/12/2026" can be 1 Dec (Indian D/M) or 12 Jan (US M/D, how Apps Script writes some logs). When both
        // readings are valid, take the one that is not in the future and is closest to now (a log time is never months ahead/behind by accident).
        if (/^\d+$/.test(m[2]) && +m[1] <= 12 && +m[2] <= 12 && +m[1] !== +m[2]) {
          const b = fromParts(y, +m[1] - 1, m[2], hh, m[5], m[6], m[4] !== undefined);
          const now = Date.now(), score = (x) => (!x ? Infinity : (x.d.getTime() > now + 36e5 ? 1e15 : 0) + Math.abs(now - x.d.getTime()));
          return score(b) < score(a) ? b : a;
        }
        return a;
      }
      return null;
    }
    const cellDT = (cell) => (!cell || cell.v == null || cell.v === '' ? null : (parseText(cell.v) || parseText(cell.f)));
    const timeOfDay = (v) => {   // "14:32:10" / "2:32 PM" / gviz Date(1899,11,30,14,32,10)
      const t = String(v == null ? '' : v).trim();
      let m = t.match(/^Date\(\d+,\d+,\d+,(\d{1,2}),(\d{1,2})(?:,(\d{1,2}))?/);
      if (!m) m = t.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?/);
      if (!m) return null;
      let hh = +m[1]; const ap = (m[4] || '').toLowerCase();
      if (ap === 'pm' && hh < 12) hh += 12; if (ap === 'am' && hh === 12) hh = 0;
      return hh * 3600 + (+m[2]) * 60 + (+(m[3] || 0));
    };
    const later = (a, b) => (a && (!b || a.d > b.d) ? a : b);
    async function maxOf(sheet, letters) {
      let best = null;
      const t = await D().query(sheet, `select ${letters.map((l) => `max(${l})`).join(', ')}`, { fresh: true });
      const row = (t.rows || [])[0] || [];
      let textCol = false;
      row.forEach((c) => { best = later(cellDT(c), best); if (c && c.v != null && !/^Date\(/.test(String(c.v))) textCol = true; });
      // 🛡️ v220 — text dates ("31/12/2025 …") ka max() alphabet ke hisab se hota hai = galat. Aisa column ho to aakhri 400 rows se asli max nikalo.
      if (textCol) {
        try {
          const k = await D().query(sheet, `select count(${letters[0]})`, { fresh: true });
          const n = Number((((k.rows || [])[0] || [])[0] || {}).v) || 0;
          if (n) {
            const tail = await D().query(sheet, `select ${letters.join(', ')} offset ${Math.max(0, n - 400)}`, { fresh: true });
            let tb = null;
            (tail.rows || []).forEach((r) => (r || []).forEach((c) => { const x = cellDT(c); if (x && x.d.getFullYear() >= 2015 && x.d.getTime() <= Date.now() + 36 * 3600e3) tb = later(x, tb); }));
            if (tb) return tb;
          }
        } catch { /* max() par hi rehne do */ }
      }
      return best;
    }
    const D = () => FF.data;
    // ---- Apps Script (sheetmeta): last filled row + Drive edit history — sabse sahi source ----
    const plausible = (x) => x && x.d && x.d.getFullYear() >= 2015 && x.d.getTime() <= Date.now() + 36 * 3600e3;
    const HDR_RX = /time|date|(^|[^a-z])at([^a-z]|$)|allocat|issue|created|updated/i;
    function rowTimeOf(cells) {
      let best = null, bestScore = -1;
      (cells || []).forEach((c) => {
        const x = parseText(c.v);
        if (!plausible(x)) return;
        const score = (HDR_RX.test(c.h || '') ? 2 : 0) + (x.hasTime ? 1 : 0);
        if (score > bestScore || (score === bestScore && best && x.d > best.d)) { best = { ...x, col: c.h || '' }; bestScore = score; }
      });
      // GV Master jaisi sheets: DATE aur TIME alag columns me → dono jod do
      if (best && !best.hasTime) {
        const tc = (cells || []).find((c) => /time/i.test(c.h || '') && /^\d{1,2}:\d{2}/.test(String(c.v || '').trim()));
        const sec = tc ? timeOfDay(tc.v) : null;
        if (sec != null) {
          const d = new Date(best.d.getFullYear(), best.d.getMonth(), best.d.getDate(), 0, 0, sec);
          best = { d, hasTime: true, col: `${best.col} + ${tc.h}` };
        }
      }
      return best;
    }
    async function serverCompute() {
      const cfgE = FF.config.eir, cfgS = FF.config.stock, gvc = FF.config.gv || {};
      const tabOf = (n) => { const t = FF.config.sheetByName && FF.config.sheetByName(n); return (t && t.tab) || n; };
      const items = [
        { key: 'ff-eir', source: 'ff', tab: tabOf(cfgE.sheet), keyCol: cfgE.tagId || 'A' },
                { key: 'ff-stock', source: 'ff', tab: tabOf(cfgS.sheet), keyCol: cfgS.tagId || 'C' },
        { key: 'gv-master', source: 'gv', tab: tabOf('GV Master'), keyCol: (gvc.master && gvc.master.tagId) || 'I' },
        // Tag Assignment me date/time column hai hi nahi → Apps Script har check par tag/status/agent columns ka fingerprint
        // mila kar "content kab badla" yaad rakhta hai (file-level edit time GV Master ke saath shared hota hai, isliye wo galat padta).
        { key: 'gv-assign', source: 'gv', tab: tabOf('Tag Assignment'), keyCol: (gvc.assignment && gvc.assignment.tagId) || 'B', sigCols: [(gvc.assignment && gvc.assignment.status) || 'D', (gvc.assignment && gvc.assignment.agentId) || 'E'] }
      ];
      // 🛡️ v3.125.463 — server dheema / cold ho to 3 baar try (30s timeout); tab bhi na mile to galat andaza nahi dikhate
      let res = null, json = {}, lastErr = '';
      for (let a = 0; a < 3; a++) {
        try {
          const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 30000);
          res = await fetch('/api/sheet-freshness', { method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: ac.signal, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'FF-Dashboard' }, body: JSON.stringify({ items }) });
          clearTimeout(to);
          json = {}; try { json = await res.json(); } catch { /* ignore */ }
          if (res.ok && json.ok) break;
          lastErr = json.unavailable || json.error || `HTTP ${res.status}`;
          if (res.status === 401 || res.status === 403) break;
        } catch (e) { lastErr = String((e && e.message) || e); }
        await new Promise((r) => setTimeout(r, 1500 * (a + 1)));
      }
      if (!res || !res.ok || !json.ok) throw new Error(lastErr || 'sheet-freshness fail');
      const parseFile = (f) => { const x = f && f.updated ? parseText(f.updated) : null; return { updated: plausible(x) ? x : null, by: (f && f.by) || '', error: (f && (f.error || f.note)) || '', revisions: ((f && f.revisions) || []).map((r) => ({ at: parseText(r.time), by: r.by })).filter((r) => plausible(r.at)) }; };
      const meta = [['ff-eir', '🟦', 'First Forward', 'EIR', 'ff'], ['ff-stock', '🟦', 'First Forward', 'StockDataa', 'ff'], ['gv-master', '🟩', 'GV Partner', 'GV Master', 'gv'], ['gv-assign', '🟩', 'GV Partner', 'Tag Assignment', 'gv']];
      return meta.map(([key, icon, title, tabName, src]) => {
        const t = (json.tabs || {})[key] || {};
        const file = parseFile((json.files || {})[src]);
        const rowTime = t.cells ? rowTimeOf(t.cells) : null;
        // 🕒 v209 — nayi rows aayi (purani date ki ho tab bhi) = server ka row-count change time; pehli baar → file ka last edit
        const tracked = t.trackedMs ? { d: new Date(t.trackedMs), hasTime: true, col: 'change tracking', tracked: true } : null;
        const tracking = !!(t.trackBaseline && !tracked);   // pehli baar dekha: asli time agle badlav par dikhega
        const changed = tracked || (t.changedMs ? { d: new Date(t.changedMs), hasTime: true, col: 'new rows' } : (t.changedMs === 0 && !t.trackBaseline && t.trackedMs === undefined ? file.updated : null));
        // 📥 v211 — IMPORT_LOG (import script ka asli run time) mile to wahi final
        const imp = t.importAt ? parseText(t.importAt) : null;
        if (plausible(imp)) { const x = { ...imp, hasTime: true, col: String(t.importFrom || 'import log').toLowerCase().replace(/_/g, ' '), imported: true }; return { key, icon, title, tab: tabName, exact: true, value: x, rowTime: x, importAt: x, file, lastRow: t.lastRow || 0, totalRows: t.totalRows || 0, err: t.error || '' }; }
        const value = later(later(rowTime, changed), key === 'ff-stock' && tracking ? file.updated : null) || (tracking ? null : file.updated) || null;
        return { key, icon, title, tab: tabName, exact: true, value, tracking, rowTime: later(rowTime, changed), file, lastRow: t.lastRow || 0, totalRows: t.totalRows || 0, err: t.error || '' };
      });
    }
    async function gvizCompute() {
      const cfgE = FF.config.eir, cfgS = FF.config.stock;
      const out = [];
      const add = (key, icon, title, tab, fn, note) => out.push({ key, icon, title, tab, run: fn, note });
      add('ff-eir', '🟦', 'First Forward', 'EIR', async () => {
        try { const v = await maxOf(cfgE.sheet, [cfgE.date]); if (v) return v; } catch { /* loaded data se fallback */ }
        const daily = S.get && S.get('daily');
        const last = Array.isArray(daily) && M.latestDate ? M.latestDate(daily) : null;
        return last ? { d: last, hasTime: false } : null;
      }, 'Latest issue date (EIR)');
      add('ff-stock', '🟦', 'First Forward', 'StockDataa', async () => maxOf(cfgS.sheet, [cfgS.bcAllocatedAt, cfgS.agentAllocatedAt].filter(Boolean)), 'Latest tag / agent allocation');
      add('gv-master', '🟩', 'GV Partner', 'GV Master', async () => {
        const G = FF.gv;
        try { if (G && G.need) await G.need('master'); } catch { /* sheet load fail */ }
        const rows = G && G.rows ? G.rows() : [];
        let best = null;
        for (const r of rows) {
          if (!r.date) continue;
          if (best && r.date < best.date) continue;
          const sec = timeOfDay(r.time);
          const cand = { date: r.date, sec };
          if (!best || r.date > best.date || (sec != null && (best.sec == null || sec > best.sec))) best = cand;
        }
        if (!best) return null;
        const dt = new Date(best.date.getFullYear(), best.date.getMonth(), best.date.getDate(), 0, 0, best.sec || 0);
        return { d: dt, hasTime: best.sec != null };
      }, 'Latest issuance (date + time column)');
      add('gv-assign', '🟩', 'GV Partner', 'Tag Assignment', async () => {
        const G = FF.gv; if (G && G.ensureAssignmentMap) { try { await G.ensureAssignmentMap({}); } catch { /* optional */ } }
        const labels = (G && G.labels && G.labels.assignment) || [];
        const idx = labels.findIndex((l) => /allocat|assign.*(date|time|at)|updated|modified|(^|[^a-z])(date|time)([^a-z]|$)/i.test(String(l || '')));
        if (idx < 0) return { none: true };
        return maxOf('Tag Assignment', [FF.util.colLetter(idx)]);
      }, 'Latest allocation / date column');
      const res = await Promise.all(out.map(async (x) => {
        let v = null, err = '';
        try { v = await x.run(); } catch (e) { err = String((e && e.message) || e); }
        return { key: x.key, icon: x.icon, title: x.title, tab: x.tab, note: x.note, value: v && !v.none ? v : null, noCol: !!(v && v.none), err };
      }));
      return res;
    }
    const KEYS = ['ff-eir', 'ff-stock', 'gv-master', 'gv-assign'];
    // 🛡️ v3.125.463 — StockDataa / Tag Assignment ka asli time sirf import-log se aata hai. Server na mile to gviz ka allocation-date
    // (purani date) dikhana galat hai → pichhla pakka time (last known) dikhao, wo bhi na ho to "checking".
    const IMPORT_KEYS = ['ff-stock', 'gv-assign'], GOOD_KEY = 'ff_fresh_good';
    // v3.125.673 — a saved time in the future or older than 60 days is a misread date (e.g. 12 Jan for 1 Dec): never reuse it
    const loadGood = () => { try { const o = JSON.parse(localStorage.getItem(GOOD_KEY) || '{}') || {}; const now = Date.now(); Object.keys(o).forEach((k) => { const t = Number(o[k] && o[k].t) || 0; if (!t || t > now + 36e5 || now - t > 60 * 86400e3) delete o[k]; }); return o; } catch { return {}; } };
    const saveGood = (list) => { try { const o = loadGood(); (list || []).forEach((r) => { if (r.value && r.value.d && !r.value.lastKnown) o[r.key] = { t: r.value.d.getTime(), col: r.value.col || 'import log', imported: !!r.value.imported }; }); localStorage.setItem(GOOD_KEY, JSON.stringify(o)); } catch { /* ignore */ } };
    /** Server (Apps Script last-row) + poore column ka MAX (gviz) — jo bhi LATER ho wahi "last update".
     *  Last row hamesha sabse naya nahi hoti (unsorted / backfilled rows), column max kabhi galat nahi hota. */
    function mergeList(server, g, svErr) {
      return KEYS.map((key) => {
        const sv = server && server.find((x) => x.key === key);
        const gv = (g || []).find((x) => x.key === key);
        const base = sv || gv || { key };
        const best = sv && sv.importAt ? sv.importAt : later(sv && sv.rowTime, gv && gv.value);
        const value = best || (sv && sv.value) || null;
        const fromCol = !!(best && gv && gv.value && best === gv.value);
        const out = { ...base, value, colMax: fromCol, approx: !sv, svErr: sv ? '' : svErr };
        if (gv) { out.tab = out.tab || gv.tab; out.note = out.note || gv.note; out.noCol = !value && !!gv.noCol; if (!out.err) out.err = gv.err || ''; }
        if (!out.value && !IMPORT_KEYS.includes(key)) { const gd = loadGood()[key]; if (gd) { out.value = { d: new Date(gd.t), hasTime: true, col: gd.col, imported: !!gd.imported, lastKnown: true }; out.approx = true; } else out.pending = true; }
        if (!sv && IMPORT_KEYS.includes(key)) {
          const gd = loadGood()[key];
          out.value = gd ? { d: new Date(gd.t), hasTime: true, col: gd.col, imported: true, lastKnown: true } : null;
          out.pending = !gd; out.noCol = false; out.colMax = false; out.approx = true;
        }
        return out;
      });
    }
    async function compute(onPartial) {
      const gP = gvizCompute().catch(() => []);
      const sP = serverCompute().then((list) => ({ list }), (e) => ({ err: String((e && e.message) || e) }));
      // v220 — gviz ka andaza pehle nahi dikhate (galat ho sakta hai); pakka server data aate hi dikhate hain
      const s = await sP;
      // 🛡️ v3.125.464 — gviz (browser) dheema ho to server ka pakka jawab uske liye nahi rukta (pehle yahi "checking…" par atka rehta tha)
      const g = await Promise.race([gP, new Promise((r) => setTimeout(() => r([]), s.list ? 2500 : 20000))]);
      const list = mergeList(s.list || null, g, s.err || '');
      // v3.125.673 — every sheet: the server's version check (Apps Script last row / change tracker) also knows when NEW rows arrived.
      //    If that is newer than what the card shows (or the card has nothing), show it — the card never lags behind the data on the site.
      try {
        const v = await FF.auth.api('/api/data/versions');
        const byName = { 'ff-eir': 'EIR', 'ff-stock': 'StockDataa', 'gv-master': 'GV Master', 'gv-assign': 'Tag Assignment' };
        const now = Date.now();
        list.forEach((e) => {
          const t = ((v && v.sheets) || []).find((x) => x.name === byName[e.key]);
          const at = t && Date.parse(t.changedAt || '');
          if (!at || at > now + 36e5) return;
          const shown = e.value && e.value.d ? e.value.d.getTime() : 0;
          const bad = shown && (shown > now + 36e5 || now - shown > 60 * 86400e3);
          if (!shown || bad || at > shown + 60e3) { e.value = { d: new Date(at), hasTime: true, col: 'new rows', tracked: true }; e.pending = false; e.noCol = false; e.approx = false; }
        });
      } catch { /* optional */ }
      saveGood(list);
      // 🛣️ v3.125.355 — Toll Tags (daily mail import) ka asli import time — webhook se (/api/toll-import-info)
      try {
        const r = await FF.auth.api('/api/toll-import-info');
        const t = r && r.info;
        if (t && t.at) {
          const lbl = t.reportDate ? new Date(t.reportDate + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '';
          list.push({ key: 'toll-tags', icon: '🛣️', title: 'Toll Debit · EToll mail', tab: 'Toll Tags', exact: true, lastRow: t.totalTags || 0,
            note: `${lbl ? lbl + ' report · ' : ''}${U.fmt(t.newTags)} new · ${U.fmt(t.updatedTags)} updated tags`, value: { d: new Date(t.at), hasTime: true, col: 'import log', imported: true } });
        }
      } catch { /* optional */ }
      return list;
    }
    /** Update "nahi aaya" = date-only sheet ka latest data kal se old, ya time wali sheet 24 ghante se purani. */
    const isStaleVal = (x) => !!(x && x.d && (x.hasTime ? (Date.now() - x.d.getTime()) / 3600000 > 24 : dayDiff(x.d) >= 2));
    const dayDiff = (dt) => { const a = new Date(); a.setHours(0, 0, 0, 0); const b = new Date(dt); b.setHours(0, 0, 0, 0); return Math.round((a - b) / 86400000); };
    function ago(x) {
      if (!x.hasTime) { const n = dayDiff(x.d); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; }
      const mins = Math.max(0, Math.round((Date.now() - x.d.getTime()) / 60000));
      if (mins < 1) return 'just now';
      if (mins < 60) return `${mins} min ago`;
      const h = Math.floor(mins / 60);
      if (h < 48) return `${h} h${mins % 60 ? ` ${mins % 60} min` : ''} ago`;
      return `${Math.floor(h / 24)} days ago`;
    }
    function tone(x) {
      if (!x.hasTime) { const n = dayDiff(x.d); return n <= 1 ? 'ok' : n <= 3 ? 'warn' : 'bad'; }
      const h = (Date.now() - x.d.getTime()) / 3600000; return h <= 6 ? 'ok' : h <= 30 ? 'warn' : 'bad';
    }
    const fmtDT = (x) => x.d.toLocaleString('en-IN', x.hasTime ? { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true } : { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
    /** Time kahan se aaya — saaf English line (card par dikhta hai, tooltip me nahi chhupta). */
    function sourceLine(r) {
      const v = r.value; if (!v) return '';
      const how = v.lastKnown ? 'Last known import time (live check is retrying)' : v.imported ? 'Import log time' : v.tracked ? 'Detected by change tracking (checked about every 15 min)' : v.col === 'new rows' ? 'Detected when new rows arrived' : v.col ? `From column: ${v.col}` : 'From the latest row';
      return `${how}${r.lastRow ? ` · last row #${U.fmt(r.lastRow)}` : ''}`;
    }
    function html(list, loading) {
      const rows = list.map((r) => {
        let val;
        if (!r.value) val = r.tracking ? '<span class="dim">Change tracking started — exact time appears after the next update</span>' : r.pending ? '<span class="dim fresh-wait"><span class="fresh-skel" aria-hidden="true"></span> Checking the latest import time… (server busy — will retry)</span>' : r.noCol ? '<span class="dim">No date/time column in this sheet</span>' : `<span class="dim" title="${esc(r.err || '')}">${loading ? '<span class="fresh-skel" aria-hidden="true"></span> checking…' : (r.err ? 'could not read' : '—')}</span>`;
        else val = `<b>${esc(fmtDT(r.value))}</b>${r.value.hasTime ? '' : ' <small class="dim">(date only)</small>'}`;
        const pill = r.value ? `<span class="fresh-pill ${tone(r.value)}">${esc(ago(r.value))}</span>` : '';
        // 🟢 v228 — tech notes ki jagah ek saaf status line; poori detail row ke tooltip me
        const tips = [];
        if (r.lastRow) tips.push(`Last filled row #${U.fmt(r.lastRow)}`);
        if (r.rowTime) tips.push(`Row time: ${fmtDT(r.rowTime)}`);
        if (r.file && r.file.updated) tips.push(`Sheet file last edit: ${fmtDT(r.file.updated)}${r.file.by ? ` · ${r.file.by}` : ''}`);
        if (r.value && r.value.imported) tips.push('Source: import log');
        const tn = r.value ? tone(r.value) : '';
        const status = !r.value ? (loading ? '' : ((r.noCol || r.tracking) ? '' : '<span class="fresh-status warn">⏳ Checking the sheet… the time appears as soon as it answers</span>'))
          : tn === 'ok' ? `<span class="fresh-status ok">✓ Up to date — ${esc(ago(r.value))}</span>`
            : tn === 'warn' ? `<span class="fresh-status warn">⚠ A bit old — ${esc(ago(r.value))}</span>`
              : `<span class="fresh-status bad">⚠ Old data — ${esc(ago(r.value))}. Check the import.</span>`;
        const srcTxt = sourceLine(r);
        const extra = (status || srcTxt) ? `<div class="fresh-extra">${srcTxt ? `<small class="dim fresh-how">${esc(srcTxt)}</small>` : ''}${status}</div>` : '';
        const titleAttr = tips.length ? ` title="${esc(tips.join('\n'))}"` : '';
        return `<div class="fresh-row"${titleAttr}><div class="fresh-src"><span class="fresh-ic">${r.icon}</span><div><b>${esc(r.tab)}</b><small class="dim">${esc(r.title)}${r.note ? ' · ' + esc(r.note) : ''}</small></div></div><div class="fresh-val">${val}${pill}</div>${extra}</div>`;
      }).join('');
      return `<section class="card fresh-card"><div class="card-head"><div><h3>🕒 Sheets — last data update</h3><p class="dim small">When each sheet last received data. Site loaded this data at <b>${esc(U.timeLabel(S.loadedAt || G.loadedAt || Date.now()))}</b></p></div><div class="head-actions"><button class="btn small" data-fresh-refresh="1">↻ Check again</button></div></div><div class="card-body fresh-grid">${rows}</div></section>`;
    }
    const DISMISS_KEY = 'ff_fresh_alert_dismiss';
    // 🛡️ v217 — alert sirf pakke (server / import-log) data par; gviz column-max (text dates ka max galat ho sakta hai) par nahi
    const isAlertStale = (r) => !r.approx && isStaleVal(r.value);
    const staleSig = (list) => list.filter(isAlertStale).map((r) => `${r.key}:${r.value.d.getTime()}`).join('|');
    function alertHtml(list) {
      const stale = list.filter(isAlertStale);
      if (!stale.length) return '';
      const sig = staleSig(list);
      try { const d = JSON.parse(localStorage.getItem(DISMISS_KEY) || 'null'); if (d && d.sig === sig && Date.now() - d.at < 3600e3) return ''; } catch { /* ignore */ }
      const li = stale.map((r) => `<li><b>${esc(r.icon)} ${esc(r.tab)}</b> <span class="dim">(${esc(r.title)})</span> — last data: <b>${esc(fmtDT(r.value))}</b> · <span class="fresh-pill bad">${esc(ago(r.value))}</span></li>`).join('');
      return `<div class="fresh-alert" role="alert" data-fresh-sig="${esc(sig)}"><div class="fresh-alert-ic">⚠️</div>
        <div class="fresh-alert-body"><b>No new data in ${stale.length === 1 ? 'one sheet' : stale.length + ' sheets'}</b><ul>${li}</ul><small class="dim">Check whether the Apps Script import ran — the dashboard is showing old data right now.</small></div>
        <div class="fresh-alert-act"><button class="btn small" data-fresh-refresh>↻ Retry check</button><button class="btn small" data-fresh-dismiss title="Hide for 1 hour">✕</button></div></div>`;
    }
    let alertToasted = '';
    function paintAlert(root, list, final) {
      const slot = U.$('#home-fresh-alert', root); if (!slot) return;
      const html = alertHtml(list);
      slot.innerHTML = html;
      const sig = staleSig(list);
      if (final && html && alertToasted !== sig) { alertToasted = sig; try { U.toast('⚠️ A sheet has old data — see the top of Home', 'warn'); } catch { /* ignore */ } }
    }
    function dismiss(root) {
      const el = U.$('.fresh-alert', root);
      try { localStorage.setItem(DISMISS_KEY, JSON.stringify({ sig: (el && el.dataset.freshSig) || '', at: Date.now() })); } catch { /* ignore */ }
      const slot = U.$('#home-fresh-alert', root); if (slot) slot.innerHTML = '';
    }
    async function mount(root, force) {
      const host = U.$('#home-freshness', root);   // section hide ho tab bhi alert ke liye check chalta hai
      const skeleton = [['ff-eir', '🟦', 'First Forward', 'EIR', 'Latest issue date (EIR)'], ['ff-stock', '🟦', 'First Forward', 'StockDataa', 'Latest tag / agent allocation'], ['gv-master', '🟩', 'GV Partner', 'GV Master', 'Latest issuance (date + time column)'], ['gv-assign', '🟩', 'GV Partner', 'Tag Assignment', 'Latest allocation / date column']].map(([key, icon, title, tab, note]) => ({ key, icon, title, tab, note, value: null }));
      const paint = (list, loading, final) => { if (host && host.isConnected) host.innerHTML = html(list, loading); if (final) paintAlert(root, list, final); };
      if (!force && memo && Date.now() - memoAt < 90000) { paint(memo, false, true); return; }
      paint(memo || skeleton, true, false);
      if (!inflight) inflight = compute((partial) => { if (!memo || force) paint(partial, true, false); }).finally(() => { inflight = null; });
      try { memo = await inflight; memoAt = Date.now(); paint(memo, false, true); } catch { paint(memo || skeleton, false, false); }
    }
    return { mount, dismiss, parseText, timeOfDay, mergeList, isStaleVal, alertHtml, html };
  })();
  FF.homeFreshness = freshness;

  // ---- 🗺️ Stock mapping: StockDataa ka poora stock → FF / GV / GV+FF / Office (server index se) ----
  const SMAP_BUCKETS = [['ff', '🟦 First Forward', 'mapped to FF agent IDs', 'smap-ff'], ['gv', '🟩 GV Partner', 'mapped to GV IDs only', 'smap-gv'], ['both', '🔷 GV + FF', 'mapped to both IDs', 'smap-both'], ['office', '🟧 Office stock', 'not mapped to any ID', 'smap-office']];
  const smapPct = (v, t) => (t ? Math.round((v / t) * 1000) / 10 : 0);
  function stockMapHtml(data) {
    const m = data && data.map;
    if (!m || !m.rows || !m.rows.length) return `<section class="card smap"><div class="card-head"><h3>🗺️ Stock mapping</h3></div><div class="card-body"><div class="empty">Mapping data is not available yet — the StockDataa index is being built or the sheet is empty.</div></div></section>`;
    const T = m.total, fmt = (n) => U.fmt(n);
    const tiles = SMAP_BUCKETS.map(([k, label, sub, cls]) => `<button type="button" class="smap-tile ${cls}" data-smap-b="${k}" title="Click → ${esc(label)} ke tags"><span class="smap-tl">${label}</span><b>${fmt(T[k])}</b><em>${smapPct(T[k], T.total)}% · ${sub}</em></button>`).join('')
      + `<button type="button" class="smap-tile smap-total" data-smap-b="all" title="Click → saare tags"><span class="smap-tl">📦 Grand total</span><b>${fmt(T.total)}</b><em>All StockDataa tags</em></button>`;
    const bar = SMAP_BUCKETS.map(([k, label, , cls]) => (T[k] ? `<i class="${cls}" style="flex:${T[k]}" title="${esc(label)} ${fmt(T[k])} (${smapPct(T[k], T.total)}%)"></i>` : '')).join('');
    const F = data.forecast && (data.forecast.rows || []).some((x) => x.days !== null) ? data.forecast : null, done = new Set();   // v3.125.1012 — VC4 and VC20 are one tag: the forecast stands once, for both
    const lasts = (cls) => {
      const k = cls === 'VC20' ? 'VC4' : cls, f = officeFc(data, k); if (!f || done.has(k)) return `<td class="dim">${f ? '<small>with VC4</small>' : ''}</td>`; done.add(k);
      if (f.days === null) return '<td class="dim"><small>nothing sent for a month</small></td>';
      const order = f.state === 'now' ? `<b class="fc-now">Order now${f.qty ? `, about ${fmt(f.qty)}` : ''}</b>` : f.order ? `Order by ${esc(fcDay(f.order))}${f.state === 'soon' && f.qty ? `, about ${fmt(f.qty)}` : ''}` : '';
      return `<td class="fc-cell" title="${esc(fcTip(f, F))}"><span class="fc-pill ${f.state}">${f.days < 1 ? (f.office ? 'last day' : 'finished') : `${fmt(f.days)} day${f.days > 1 ? 's' : ''}`}</span> <small class="dim">${fmt(Math.max(1, Math.round(f.perDay)))} a day</small>${order ? `<small class="fc-order">${order}</small>` : ''}</td>`;
    };
    const rows = m.rows.map((r) => `<tr><td><b>${esc(String(r.cls).replace(/^VC/, ''))}</b></td><td>${esc(r.type || '')}</td>${SMAP_BUCKETS.map(([k, , , cls]) => `<td class="num"><button type="button" class="smap-cell ${cls}" data-smap-b="${k}" data-smap-c="${esc(r.cls)}" title="${esc(r.cls)} · click → tags">${fmt(r[k])}</button></td>`).join('')}<td class="num"><button type="button" class="smap-cell smap-total" data-smap-b="all" data-smap-c="${esc(r.cls)}" title="${esc(r.cls)} · saare tags">${fmt(r.total)}</button></td>${F ? lasts(r.cls) : ''}</tr>`).join('');
    const foot = `<tr class="smap-foot"><td colspan="2"><b>Grand total</b></td>${SMAP_BUCKETS.map(([k]) => `<td class="num"><button type="button" class="smap-link" data-smap-b="${k}">${fmt(T[k])}</button></td>`).join('')}<td class="num"><button type="button" class="smap-link" data-smap-b="all">${fmt(T.total)}</button></td>${F ? '<td></td>' : ''}</tr>`;
    const g = m.gv || {};
    const gvMissing = (data && data.gvOnly && Number.isFinite(data.gvOnly.total)) ? data.gvOnly.total : (g.notInStockData || 0);
    const tl = (m.topTl || []).slice(0, 6).map((t) => `<span class="chip">${esc(t.tl)} <b>${fmt(t.ff)}</b>${t.both ? ` <small class="dim">(${fmt(t.both)} GV+FF)</small>` : ''}</span>`).join('');
    const warn = data.errors ? `<p class="dim small">⚠️ Sheet read adhura (${esc(Object.keys(data.errors).join(', '))}) — numbers may be old / incomplete.</p>` : '';
    return `<section class="card smap"><div class="card-head"><div><h3>🗺️ Stock mapping · FF vs GV vs Office</h3><span class="dim small">Every StockDataa tag was matched with GV Tag Assignment by Tag ID / Barcode · GV "not assigned" is not counted</span></div><div class="card-right"><button class="btn small" data-smap-refresh title="Reload the index">↻ Refresh</button></div></div>
      <div class="card-body">${warn}<div class="smap-tiles">${tiles}</div><div class="smap-bar" aria-hidden="true">${bar}</div>
      <div class="table-wrap"><table class="tbl compact smap-tbl"><thead><tr><th>Class</th><th>Tag type</th>${SMAP_BUCKETS.map(([, l, , cls]) => `<th class="num ${cls}-h">${l}</th>`).join('')}<th class="num">Grand total</th>${F ? '<th>Office stock lasts</th>' : ''}</tr></thead><tbody>${rows}${foot}</tbody></table></div>
      <div class="smap-notes"><span>🟩 GV Tag Assignment: <b>${fmt(g.assigned || 0)}</b> in-stock assigned · <b>${fmt(g.notAssigned || 0)}</b> not assigned${g.outStatus ? ` · <b>${fmt(g.outStatus)}</b> issued/out` : ''} (not counted)</span>${gvMissing ? `<span>🔎 GV in-stock but barcode not in FF StockDataa: <button type="button" class="smap-link" data-smap-b="gvonly"><b>${fmt(gvMissing)}</b></button></span>` : ''}<span class="dim">Office = in StockDataa but neither in an FF agent ID nor in GV</span></div>
      ${tl ? `<div class="chip-row smap-tls"><span class="dim small">Top FF TLs (mapped):</span> ${tl}</div>` : ''}</div></section>`;
  }
  /** Office stock limit se niche wali classes (Settings → Stock mapping warning). */
  // v3.125.1002 — built-in limits: an empty or lost setting never switches the warning off. 0 = no alert for that class.
  const OFFICE_LIMITS = { VC4: 10000, VC5: 1000, VC6: 1000, VC7: 1000, VC12: 1000, VC16: 1000 };
  const officeFc = (data, cls) => { const f = data && data.forecast; return (f && (f.rows || []).find((x) => x.cls === cls)) || null; };
  const fcDay = (k) => (k ? U.labelDate(U.fromDateKey(k)) : '');
  const fcTip = (f, F) => (f && f.days !== null ? `About ${U.fmt(Math.round(f.perDay))} a day leave the office (last ${F.days} days: ${U.fmt(f.sent30)}, last 10 days: ${U.fmt(f.sent10)}). New stock needs ${F.lead} days.${f.qty ? ` Order about ${U.fmt(f.qty)}.` : ''}${F.partial ? ' One dispatch sheet did not load, so it may be less.' : ''}` : '');
  function stockMapWarnings(data) {
    const cfg = (FF.auth.settings && FF.auth.settings.stockMapAlert) || {}, set = cfg.limits || {};
    const m = data && data.map;
    if (cfg.enabled === false || !m || !m.rows || !m.rows.length) return [];
    const have = new Map(m.rows.map((r) => [r.cls, r])), out = [];
    // a class with no stock row at all has 0 tags in the office
    [...new Set([...Object.keys(OFFICE_LIMITS), ...m.rows.map((r) => r.cls)])].forEach((cls) => {
      const v = set[cls], lim = v === '' || v == null || !Number.isFinite(Number(v)) ? OFFICE_LIMITS[cls] || 0 : Number(v), r = have.get(cls) || { office: 0, type: '' };
      const f = officeFc(data, cls);   // v3.125.1012 — also when it runs out before new stock can arrive, even above the limit
      if ((lim > 0 && r.office < lim) || (lim > 0 && f && f.state === 'now')) out.push({ cls, type: r.type, office: r.office, limit: lim, f });
    });
    return out.sort((x, y) => Number(x.cls.replace(/\D/g, '')) - Number(y.cls.replace(/\D/g, '')));
  }
  // the last known numbers are shown at once, and stay when the stock index cannot be read
  const OFFICE_KEY = 'ff_office_stock';
  const officeSave = (d) => { try { if (d && d.map && d.map.rows && d.map.rows.length) localStorage.setItem(OFFICE_KEY, JSON.stringify({ map: { rows: d.map.rows.map((r) => ({ cls: r.cls, type: r.type, office: r.office })) }, forecast: d.forecast || (officeLast() || {}).forecast })); } catch { /* private mode */ } };
  const officeLast = () => { try { return JSON.parse(localStorage.getItem(OFFICE_KEY) || 'null'); } catch { return null; } };
  function stockWarnHtml(list, F) {
    if (!list.length) return '';
    const now = list.filter((w) => w.f && w.f.state === 'now'), low = list.filter((w) => w.office < w.limit).length;
    const lasts = (f) => (!f || f.days === null ? '' : ` · <em class="smap-left ${f.state}">${f.days < 1 ? (f.office ? 'last day' : 'finished') : `${U.fmt(f.days)} day${f.days > 1 ? 's' : ''} left`}</em>`);
    const chips = list.map((w) => `<button type="button" class="smap-warn-chip" data-smap-b="office" data-smap-c="${esc(w.cls)}" title="${esc(fcTip(w.f, F) || 'Show the tags in the office')}"><b>${esc(w.cls)}</b> ${esc(w.type || '')} · <b>${U.fmt(w.office)}</b> <small>/ limit ${U.fmt(w.limit)}</small>${lasts(w.f)}</button>`).join('');
    return `<section class="smap-warn" role="alert"><div class="smap-warn-head"><b>⚠️ ${now.length ? 'Office stock is running out' : 'Office stock is low'}</b><span class="dim small">${low} below the class limit · click = view / download tags</span>${FF.auth.can && FF.auth.can('settings') ? '<a class="btn small" href="#/settings">⚙ Limit</a>' : ''}</div><div class="smap-warn-chips">${chips}</div>${now.length ? `<p class="smap-order">🛒 <b>Order from the bank now:</b> ${now.map((w) => `${esc(w.cls === 'VC4' ? 'VC4/VC20' : w.cls)}${w.f.qty ? ` about <b>${U.fmt(w.f.qty)}</b>` : ''}`).join(' · ')} <small>at the present pace, enough for about a month</small></p>` : ''}</section>`;
  }
  const SMAP_LABEL = { gvonly: '🔎 GV tags · not in FF stock', ff: '🟦 First Forward', gv: '🟩 GV Partner', both: '🔷 GV + FF', office: '🟧 Office stock', all: '📦 All stock' };
  async function openStockMapDrawer(bucket, cls) {
    if (!FF.app || !FF.app.openDrawer) return;
    const title = `${SMAP_LABEL[bucket] || bucket}${cls ? ` · ${cls}` : ''}`;
    const qs = (extra) => `bucket=${encodeURIComponent(bucket)}${cls ? `&cls=${encodeURIComponent(cls)}` : ''}${extra || ''}`;
    const sub = bucket === 'gvonly' ? 'GV Tag Assignment (in-stock) tags whose barcode is not in FF StockDataa' : 'StockDataa tags · FF / GV mapping';
    const body = FF.app.openDrawer({ kicker: '🗺️ Stock mapping', title, sub, body: U.spinner('Loading tags…'), wide: true });
    const host = body && body.querySelector ? body : U.$('#drawer-body');
    const state = { q: '', rows: [], total: 0, shown: 300 };   // v3.125.1135 — 10,000 rows ek saath DOM me = hang; 300 dikhao, baaki Show more
    const fetchPage = async (offset, limit, all) => {
      for (let i = 0; i < 40; i++) {
        const d = await FF.auth.api(`/api/stock-map/tags?${qs(`&offset=${offset}&limit=${limit}${all ? '&all=1' : ''}${state.q ? `&q=${encodeURIComponent(state.q)}` : ''}`)}`);
        if (d && d.pending) { await new Promise((r) => setTimeout(r, 2500)); continue; }
        return d;
      }
      throw new Error('The server index is not ready yet — try again in a while');
    };
    const paint = () => {
      const canExp = FF.auth.can('export');
      host.innerHTML = `<div class="btn-row smap-dr-bar"><input class="input" id="smap-q" placeholder="Search tag / barcode / agent / TL…" value="${esc(state.q)}">${canExp ? `<button class="btn small primary" id="smap-xlsx">⬇ Excel (all)</button><a class="btn small" id="smap-csv" href="/api/stock-map/csv?${qs(state.q ? `&q=${encodeURIComponent(state.q)}` : '')}" download>⬇ CSV</a>` : ''}<a class="btn small" href="#/stock">📦 Stock page</a><span class="dim small">${U.fmt(state.total)} tags · pehle ${U.fmt(state.rows.length)} dikh rahe</span></div>
        <div class="table-wrap kd-scroll tall"><table class="tbl compact smap-tbl"><thead><tr><th>#</th><th>Tag ID</th><th>Barcode</th><th>Class</th><th>Bucket</th><th>FF agent</th><th>FF TL</th><th>GV agent</th><th>GV TL</th><th class="num">Age</th>${bucket === 'gvonly' ? '<th>Remark</th>' : ''}</tr></thead><tbody>${state.rows.slice(0, state.shown).map((r, i) => `<tr><td class="dim">${i + 1}</td><td class="mono">${esc(r.tagId)}</td><td class="mono">${esc(r.barcode)}</td><td>${esc(r.cls)}</td><td>${esc(r.bucket)}</td><td>${esc(r.ffAgent)}${r.ffAgentId ? ` <small class="dim">${esc(r.ffAgentId)}</small>` : ''}</td><td>${esc(r.ffTl)}</td><td>${esc(r.gvAgent)}${r.gvAgentId ? ` <small class="dim">${esc(r.gvAgentId)}</small>` : ''}</td><td>${esc(r.gvTl)}</td><td class="num">${r.age === '' ? '—' : esc(r.age)}</td>${bucket === 'gvonly' ? `<td><span class="badge ${r.remark === 'Not In FF Stock' ? 'red' : 'amber'}">${esc(r.remark || '')}</span></td>` : ''}</tr>`).join('') || `<tr><td colspan="${bucket === 'gvonly' ? 11 : 10}" class="empty">No tags.</td></tr>`}</tbody></table></div>
        ${state.shown < state.rows.length || state.rows.length < state.total ? `<div class="btn-row"><button class="btn small" id="smap-more">⬇ Show more</button><span class="dim small">${U.fmt(Math.min(state.shown, state.rows.length))} of ${U.fmt(state.total)} shown</span></div>` : ''}`;
      const q = host.querySelector('#smap-q');
      let tm = null;
      if (q) q.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { state.q = q.value.trim(); load(); }, 350); });
      const more = host.querySelector('#smap-more');
      if (more) more.addEventListener('click', async () => { more.disabled = true; if (state.shown < state.rows.length) { state.shown += 500; paint(); return; } try { const d = await fetchPage(state.rows.length, 300); state.rows = state.rows.concat(d.rows || []); state.shown = state.rows.length; state.total = d.total; paint(); } catch (e) { U.toast(e.message || 'Did not load', 'err'); more.disabled = false; } });
      const x = host.querySelector('#smap-xlsx');
      if (x) x.addEventListener('click', async () => {
        x.disabled = true; const old = x.textContent; x.textContent = 'Building Excel…';
        try {
          const d = await fetchPage(0, 1000, true);
          const rows = (d.rows || []).map((r) => [r.tagId, r.barcode, r.cls, r.type, r.bucket, r.ffAgent, r.ffAgentId, r.ffTl, r.gvAgent, r.gvAgentId, r.gvTl, r.age].concat(bucket === 'gvonly' ? [r.remark || ''] : []));
          FF.xlsx.download(`stock-map-${bucket}${cls ? `-${cls}` : ''}-${U.stamp()}.xlsx`, [{ name: 'Tags', header: ['Tag ID', 'Barcode', 'Class', 'Tag type', 'Bucket', 'FF agent', 'FF agent ID', 'FF TL', 'GV agent', 'GV agent ID', 'GV TL', 'Age (days)'].concat(bucket === 'gvonly' ? ['Remark'] : []), rows }]);
        } catch (e) { U.toast(e.message || 'Excel was not created', 'err'); }
        x.disabled = false; x.textContent = old;
      });
    };
    const load = async () => {
      try { const d = await fetchPage(0, 300, bucket === 'gvonly'); state.rows = bucket === 'gvonly' ? (d.rows || []).slice(0, 10000) : (d.rows || []); state.total = d.total || 0; state.shown = 300; paint(); const q = host.querySelector('#smap-q'); if (q && state.q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
      catch (e) { host.innerHTML = U.errorBox ? U.errorBox(e) : esc(e.message); }
    };
    load();
  }

  let stockMapInflight = null;
  function fetchStockMapReady(force) {
    if (!force && stockMapInflight) return stockMapInflight;
    const p = (async () => {
      const began = Date.now();
      let first = !!force;
      for (;;) {
        const data = await FF.auth.api(first ? '/api/stock-map?fresh=1' : '/api/stock-map');
        first = false;
        if (!(data && data.pending)) return data;
        if (Date.now() - began > 4 * 60e3) throw new Error('The server is still building the stock index — Refresh in a while');
        await new Promise((r) => setTimeout(r, Math.min(8000, Math.max(1000, Number(data.retryAfterMs) || 3000))));
      }
    })().finally(() => { if (stockMapInflight === p) stockMapInflight = null; });
    if (!force) stockMapInflight = p;
    return p;
  }

  function paintGvOnlyChip(chip, data) {
    if (!chip || !chip.isConnected) return;
    const g = (data && data.gvOnly) || { total: 0, rows: [], assigned: 0, unassigned: 0 };
    const assigned = g.assigned ?? g.total, unassigned = g.unassigned || 0;
    chip._gvOnlyData = g;
    chip.querySelector('.kpi-value').textContent = U.fmt(g.total);
    chip.title = `In GV Tag Assignment (in-stock) but the barcode is not in FF StockDataa — GV Assigned: ${U.fmt(assigned)} · GV Not Assigned: ${U.fmt(unassigned)}`;
    chip.querySelector('.kpi-foot').innerHTML = g.rows.length ? g.rows.map((r) => `${esc(r.cls)} <b>${U.fmt(r.n)}</b>`).join(' · ') : 'All GV tags are in FF stock';
    const actions = chip.querySelector('.hm-gvonly-actions');
    if (actions) actions.hidden = false;
    if (!chip._gvOnlyBound) {
      chip._gvOnlyBound = true;
      const open = () => openStockMapDrawer('gvonly', '');
      const target = chip.querySelector('.hm-gvonly-open');
      target.addEventListener('click', open);
      target.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      chip.querySelector('[data-gvo-list]').addEventListener('click', open);
      chip.querySelector('[data-gvo-summary]').addEventListener('click', () => openGvOnlyDrawer(chip._gvOnlyData || g));
    }
  }

  // 🚚 v3.125.405 — StockDataa me agent blank / "Not assigned" par dispatch ledger (FF + GV) me dispatch ho chuke barcodes
  async function fetchOffDisp(extra) {
    for (let i = 0; i < 40; i++) {
      const d = await FF.auth.api(`/api/office-dispatched${extra ? `?${extra}` : ''}`);
      if (d && d.pending) { await new Promise((r) => setTimeout(r, 3000)); continue; }
      return d;
    }
    throw new Error('Dispatch data is not ready yet — try again in a while');
  }
  async function mountOffDisp(host) {
    const chip = host && host.querySelector('#hm-offdisp');
    if (!chip || !FF.auth || typeof FF.auth.api !== 'function') return;
    try {
      const d = await fetchOffDisp('limit=1');
      if (!chip.isConnected) return;
      chip.querySelector('.kpi-value').textContent = U.fmt(d.total);
      const cls = Object.entries(d.byCls || {}).sort((a, b) => b[1] - a[1]);
      chip.querySelector('.kpi-foot').innerHTML = d.total ? `${cls.map(([c, n]) => `${esc(c)} <b>${U.fmt(n)}</b>`).join(' · ')}<br><small>Office stock rows: ${U.fmt(d.officeTotal)}</small>` : 'None — office stock is fine';
      chip.title = 'The agent is blank / Not assigned in StockDataa, but it has already been dispatched in the FF or GV dispatch sheet';
      const actions = chip.querySelector('.hm-gvonly-actions'); if (actions) actions.hidden = false;
      if (!chip._odBound) {
        chip._odBound = true;
        const open = () => openOffDispDrawer(d);
        const target = chip.querySelector('.hm-gvonly-open');
        target.addEventListener('click', open);
        target.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
        chip.querySelector('[data-od-list]').addEventListener('click', open);
      }
    } catch {
      if (chip.isConnected) { chip.querySelector('.kpi-value').textContent = '—'; chip.querySelector('.kpi-foot').textContent = 'Not ready — refresh in a while'; }
    }
  }
  function openOffDispDrawer(sum) {
    if (!FF.app || !FF.app.openDrawer) return;
    const canExp = FF.auth.can('export');
    const body = FF.app.openDrawer({ kicker: '🚚 Stock check', title: 'Dispatched · still in office stock', sub: `StockDataa me agent blank / Not assigned — par dispatch sheet (FF / GV) me dispatch ho chuka · ${U.fmt(sum.total)} barcodes`, body: U.spinner('Loading the list…'), wide: true });
    const host = body && body.querySelector ? body : U.$('#drawer-body');
    if (!host) return;
    const st = { q: '', cls: '', days: 0, done: false, ch: '' };
    const CH = 400;
    const fb = (b) => { const d = String(b || '').replace(/\D/g, ''); return d.length === 16 ? `${d.slice(0, 6)}-${d.slice(6, 9)}-${d.slice(9)}` : String(b || ''); };
    const rowHtml = (r, i) => `<tr><td>${i + 1}</td><td><b>${esc(fb(r.barcode))}</b></td><td>${esc(r.tagId)}</td><td>${esc(r.cls)}</td><td>${esc(r.ch)}</td><td>${esc(r.dispDate)}</td><td>${esc(r.dispAgent)} <small class="dim">${esc(r.dispAgentId)}</small></td><td>${r.agentName ? esc(r.agentName) : '<span class="dim">Blank</span>'}</td></tr>`;
    const load = async () => {
      const d = await fetchOffDisp(`all=1${st.ch ? `&ch=${st.ch}` : ''}${st.days ? `&days=${st.days}` : ''}${st.done ? '&status=done' : ''}${st.cls ? `&cls=${encodeURIComponent(st.cls)}` : ''}${st.q ? `&q=${encodeURIComponent(st.q)}` : ''}`);
      const rows = d.rows || [];
      const clsBtns = Object.entries(sum.byCls || {}).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<button class="btn small${st.cls === c ? ' primary' : ''}" data-od-c="${esc(c)}">${esc(c)} ${U.fmt(n)}</button>`).join('');
      const csvQs = `csv=1${st.ch ? `&ch=${st.ch}` : ''}${st.days ? `&days=${st.days}` : ''}${st.done ? '&status=done' : ''}${st.cls ? `&cls=${encodeURIComponent(st.cls)}` : ''}${st.q ? `&q=${encodeURIComponent(st.q)}` : ''}`;
      const cc = d.chCounts || { FF: 0, GV: 0 };
      const chBtns = `<button class="btn small${!st.ch ? ' primary' : ''}" data-od-ch="">Total ${U.fmt((cc.FF || 0) + (cc.GV || 0))}</button><button class="btn small${st.ch === 'FF' ? ' primary' : ''}" data-od-ch="FF">🟦 FF ${U.fmt(cc.FF || 0)}</button><button class="btn small${st.ch === 'GV' ? ' primary' : ''}" data-od-ch="GV">🟩 GV ${U.fmt(cc.GV || 0)}</button>`;
      const flt = chBtns + `<button class="btn small${st.days === 30 ? ' primary' : ''}" data-od-d="30">📅 Last 30 din</button><button class="btn small${st.done ? ' primary' : ''}" data-od-done="1">✅ Issued/Done only</button>`;
      host.innerHTML = `<div class="btn-row"><input class="input" id="od-q" placeholder="Barcode / Tag ID / agent…" value="${esc(st.q)}">${flt}${clsBtns}${st.cls ? '<button class="btn small" data-od-c="">✕ All</button>' : ''}${canExp ? `<a class="btn small primary" href="/api/office-dispatched?${csvQs}" download>⬇ CSV (${U.fmt(d.filtered)})</a>` : ''}<button class="btn small" id="od-copy">📋 Copy barcodes</button></div>
        <div class="table-wrap kd-scroll tall"><table class="tbl compact"><thead><tr><th>#</th><th>Barcode</th><th>Tag ID</th><th>Class</th><th>Channel</th><th>Dispatch date</th><th>Dispatched to</th><th>Sheet agent</th></tr></thead><tbody>${rows.slice(0, CH).map(rowHtml).join('') || '<tr><td colspan="8" class="empty">No barcodes</td></tr>'}</tbody></table></div>
        <p class="dim small" id="od-count">Total <b>${U.fmt(rows.length)}</b> barcodes${rows.length > CH ? ` · <span id="od-shown">${U.fmt(Math.min(CH, rows.length))}</span> showing — scroll down, the rest will keep loading` : ''}</p>`;
      const sc = host.querySelector('.kd-scroll'), tb = host.querySelector('tbody'); let shown = Math.min(CH, rows.length);
      if (sc && tb && rows.length > CH) {
        const more = () => { if (shown >= rows.length) return; const to = Math.min(rows.length, shown + CH); tb.insertAdjacentHTML('beforeend', rows.slice(shown, to).map((r, k) => rowHtml(r, shown + k)).join('')); shown = to; const el = host.querySelector('#od-shown'); if (el) el.textContent = U.fmt(shown); };
        sc.addEventListener('scroll', () => { if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 600) more(); }, { passive: true });
      }
      const q = host.querySelector('#od-q'); let tm = null;
      q.addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(() => { st.q = q.value.trim(); load().catch(() => {}); }, 400); });
      host.querySelectorAll('[data-od-ch]').forEach((b) => b.addEventListener('click', () => { st.ch = b.dataset.odCh; load().catch(() => {}); }));
      host.querySelectorAll('[data-od-d]').forEach((b) => b.addEventListener('click', () => { st.days = st.days === 30 ? 0 : 30; load().catch(() => {}); }));
      host.querySelectorAll('[data-od-done]').forEach((b) => b.addEventListener('click', () => { st.done = !st.done; load().catch(() => {}); }));
      host.querySelectorAll('[data-od-c]').forEach((b) => b.addEventListener('click', () => { st.cls = b.dataset.odC; load().catch(() => {}); }));
      host.querySelector('#od-copy').addEventListener('click', async () => { try { await navigator.clipboard.writeText(rows.map((r) => fb(r.barcode)).join('\n')); U.toast(`${U.fmt(rows.length)} barcodes copy ho gaye`); } catch { U.toast('Copy failed', 'err'); } });
    };
    load().catch((err) => { host.innerHTML = `<div class="card-body">${esc(err.message || err)}</div>`; });
  }
  // 🔎 GV in-stock tags jinka barcode FF StockDataa me nahi — chip + class-wise drawer + download
  async function mountGvOnly(host) {
    const chip = host && host.querySelector('#hm-gvonly');
    if (!chip || !FF.auth || typeof FF.auth.api !== 'function') return;
    try {
      const data = await fetchStockMapReady(false);
      paintGvOnlyChip(chip, data);
    } catch {
      if (chip.isConnected) { chip.querySelector('.kpi-value').textContent = '—'; chip.querySelector('.kpi-foot').textContent = 'The stock index is not ready — refresh'; }
    }
  }
  function openGvOnlyDrawer(g) {
    if (!FF.app || !FF.app.openDrawer) return;
    const canExp = FF.auth.can('export');
    const assigned = g.assigned ?? g.total, unassigned = g.unassigned || 0;
    const rows = g.rows.map((r) => `<tr><td><b>${esc(r.cls)}</b></td><td>${esc(r.type)}</td><td class="num"><button type="button" class="smap-cell smap-gv" data-gvo-c="${esc(r.cls)}" title="${esc(r.cls)} tags dekho">${U.fmt(r.n)}</button></td></tr>`).join('');
    const body = FF.app.openDrawer({ kicker: '🔎 Stock check', title: 'GV tags · not in FF stock', sub: `In GV Tag Assignment (in-stock) but the barcode is not in FF StockDataa — Total: ${U.fmt(g.total)} · GV Assigned: ${U.fmt(assigned)} · GV Not Assigned: ${U.fmt(unassigned)}`, wide: false,
      body: `<div class="btn-row">${canExp ? '<button class="btn small primary" id="gvo-xlsx">⬇ Excel (all)</button><a class="btn small" href="/api/stock-map/csv?bucket=gvonly" download>⬇ CSV</a>' : ''}<button class="btn small" data-gvo-c="">📋 Saare tags</button></div>
        <div class="table-wrap"><table class="tbl compact"><thead><tr><th>Class</th><th>Tag type</th><th class="num">Tags</th></tr></thead><tbody>${rows || '<tr><td colspan="3" class="empty">No tags — all GV tags are in FF stock.</td></tr>'}<tr class="smap-foot"><td colspan="2"><b>Total</b></td><td class="num"><button type="button" class="smap-link" data-gvo-c="">${U.fmt(g.total)}</button></td></tr></tbody></table></div>` });
    const host = body && body.querySelector ? body : U.$('#drawer-body');
    if (!host) return;
    host.addEventListener('click', (e) => { const t = e.target.closest('[data-gvo-c]'); if (t) openStockMapDrawer('gvonly', t.dataset.gvoC || ''); });
    const x = host.querySelector('#gvo-xlsx');
    if (x) x.addEventListener('click', async () => {
      x.disabled = true; const old = x.textContent; x.textContent = 'Building Excel…';
      try {
        const d = await FF.auth.api('/api/stock-map/tags?bucket=gvonly&all=1');
        const out = (d.rows || []).map((r) => [r.tagId, r.barcode, r.cls, r.type, r.gvAgent, r.gvAgentId, r.gvTl, r.age, r.remark || '']);
        const sum = g.rows.map((r) => [r.cls, r.type, r.n]).concat([['GV Assigned', '', assigned], ['GV Not Assigned', '', unassigned], ['Total (not in FF barcode)', '', g.total]]);
        FF.xlsx.download(`gv-tags-not-in-ff-stock-${U.stamp()}.xlsx`, [{ name: 'Class-wise', header: ['Class', 'Tag type', 'Tags'], rows: sum }, { name: 'Tags', header: ['Tag ID', 'Barcode', 'Class', 'Tag type', 'GV agent', 'GV agent ID', 'GV TL', 'Age (days)', 'Remark'], rows: out }]);
      } catch (err) { U.toast(err.message || 'Excel was not created', 'err'); }
      x.disabled = false; x.textContent = old;
    });
  }

  // 📌 Admin: work assigned to team links (from GV & FF Agents Summary) + how many of those agents have a target set.
  /** ⏰ v3.125.677 — When are tags issued: last 30 days of EIR (ISSUE_TIME), hour of day + weekday. Built once a night on the server. */
  const IT_STATE = { ch: 'all', data: null, at: '', p: null };
  function mountIssueTime(host) {
    if (!host || !FF.auth || typeof FF.auth.api !== 'function') return;
    const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const hl = (h) => { const a = h % 12 || 12, b = (h + 1) % 12 || 12; return `${a}${h < 12 ? 'am' : 'pm'} – ${b}${h + 1 < 12 || h + 1 === 24 ? 'am' : 'pm'}`; };
    const paint = () => {
      const d = IT_STATE.data;
      if (!d) { host.innerHTML = `<section class="card it-card"><div class="card-body dim">⏰ The issue-time pattern is being built on the server (once a night, from the EIR ISSUE_TIME column)…</div></section>`; return; }
      const b = d[IT_STATE.ch] || d.all, tot = b.total || 0;
      const maxH = Math.max(...b.hours), maxD = Math.max(...b.days);
      const timed = b.hours.reduce((x, y) => x + y, 0);
      const pct = (n, of) => (of ? `${(n * 100 / of).toFixed(1)}%` : '—');
      const bar = (n, max) => `<span class="it-bar"><i style="width:${max ? Math.round(n * 100 / max) : 0}%"></i></span>`;
      const hRows = b.hours.map((n, h) => `<tr class="${n === maxH && n ? 'it-peak' : ''}"><td>${esc(hl(h))}</td><td class="num">${U.fmt(n)}</td><td class="num">${pct(n, timed)}</td><td>${bar(n, maxH)}</td></tr>`).join('');
      const dRows = b.days.map((n, i) => `<tr class="${n === maxD && n ? 'it-peak' : ''}"><td>${DAYS[i]}</td><td class="num">${U.fmt(n)}</td><td class="num">${pct(n, tot)}</td><td class="num">${U.fmt(Math.round(n / 4.3))}</td><td>${bar(n, maxD)}</td></tr>`).join('');
      const peakH = b.hours.indexOf(maxH), peakD = b.days.indexOf(maxD);
      const chBtn = (k, l) => `<button type="button" class="btn small${IT_STATE.ch === k ? ' primary' : ''}" data-it-ch="${k}">${l}</button>`;
      const at = IT_STATE.at ? new Date(IT_STATE.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
      host.innerHTML = `<section class="card it-card"><div class="card-head"><div><h3>⏰ When are tags issued · last 30 days</h3><span class="dim small">EIR ${esc(d.from)} → ${esc(d.to)} · ISSUE_TIME column (${esc(d.timeCol || '')}) · built once a night and saved on the server (updated ${esc(at)}) · ${U.fmt(tot)} tags${b.noTime ? ` · ${U.fmt(b.noTime)} without a time` : ''}</span></div><div class="btn-row">${chBtn('all', 'All')}${chBtn('ff', '🟦 FF')}${chBtn('gv', '🟩 GV')}${FF.auth.can && FF.auth.can('export') ? '<button type="button" class="btn small" data-it-csv>⬇ CSV</button>' : ''}</div></div>
        <div class="it-sum"><span>🕘 Busiest hour: <b>${maxH ? esc(hl(peakH)) : '—'}</b> (${pct(maxH, timed)})</span><span>📅 Busiest day: <b>${maxD ? DAYS[peakD] : '—'}</b> (${pct(maxD, tot)})</span></div>
        <div class="it-grid"><div class="table-wrap"><table class="tbl compact it-tbl"><thead><tr><th>Hour (24 h)</th><th class="num">Tags</th><th class="num">Share</th><th></th></tr></thead><tbody>${hRows}</tbody></table></div>
        <div class="table-wrap"><table class="tbl compact it-tbl"><thead><tr><th>Weekday</th><th class="num">Tags</th><th class="num">Share</th><th class="num">Avg / day</th><th></th></tr></thead><tbody>${dRows}</tbody></table></div></div></section>`;
      host.querySelectorAll('[data-it-ch]').forEach((x) => x.addEventListener('click', () => { IT_STATE.ch = x.dataset.itCh; paint(); }));
      const c = host.querySelector('[data-it-csv]');
      if (c) c.addEventListener('click', () => {
        const rows = [...b.hours.map((n, h) => ['Hour', hl(h), n, pct(n, timed)]), ...b.days.map((n, i) => ['Weekday', DAYS[i], n, pct(n, tot)])];
        U.downloadCsv(`When are tags issued · last 30 days · ${({ all: 'All', ff: 'FF', gv: 'GV' })[IT_STATE.ch] || 'All'} · ${d.from} to ${d.to}.csv`, ['Type', 'Slot', 'Tags', 'Share'], rows);
      });
    };
    paint();
    if (IT_STATE.data) return;
    if (!IT_STATE.p) IT_STATE.p = FF.auth.api('/api/issue-time-stats').then((r) => { if (r && r.data) { IT_STATE.data = r.data; IT_STATE.at = r.at; } return r; }).catch(() => null).finally(() => { if (!IT_STATE.data) IT_STATE.p = null; });
    IT_STATE.p.then(() => { if (host.isConnected) paint(); });
  }
  /** 🗓️ v3.125.103 — "Site par kis time ka data": har sheet / bana hua data kab update hua (server se). */
  function mountDataVersions(el) {
    if (!el || !FF.data || !FF.data.versions) return;
    const t = (iso) => {
      if (!iso) return '<span class="dim">—</span>';
      const d = new Date(iso); if (Number.isNaN(d.getTime())) return '<span class="dim">—</span>';
      const mins = Math.round((Date.now() - d.getTime()) / 60e3);
      const ago = mins < 1 ? 'just now' : mins < 60 ? `${mins} min ago` : mins < 48 * 60 ? `${Math.round(mins / 60)} hours ago` : `${Math.round(mins / 1440)} days ago`;
      return `<b>${esc(d.toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))}</b> <small class="dim">${ago}</small>`;
    };
    // v3.125.674 — one table: when new data arrived + is it SAVED on the server (instant after any deploy/restart) + force save per row
    const SAVE_OF = { EIR: 'eir', StockDataa: 'stock', 'Tag Assignment': 'stock', 'GV Master': 'gviz' };
    const DER_SAVE = (name) => (/Issue time/i.test(name) ? 'issuetime' : /ageing/i.test(name) ? 'stock' : /dispatch/i.test(name) ? 'ledger' : /KYC/i.test(name) ? 'gviz' : /GV Master/i.test(name) ? 'gviz' : '');
    const isAdmin = !!(FF.auth && FF.auth.user && FF.auth.user.role === 'admin');
    let pollT = null, lastHtml = '';
    const savedCell = (sv) => {
      if (!sv) return '<span class="dim">—</span>';
      if (sv.saving || sv.progress) return `<span class="dv-save wait">⏳ Saving now…${sv.progress ? ` ${esc(sv.progress)}` : ''}</span>`;
      if (sv.ok) { const when = sv.savedAt || sv.restoredAt; return `<span class="dv-save ok">✅ Saved${sv.old ? ' (older than 36 h)' : ''}</span> <small class="dim">${when ? esc(new Date(when).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })) : ''}${sv.detail ? ` · ${esc(sv.detail)}` : ''}${!sv.savedAt && sv.restoredAt ? ' · restored' : ''}</small>`; }
      return `<span class="dv-save bad">⚠ Not saved yet</span> <small class="dim">auto-retry every 10 min${sv.err ? ` · ${esc(String(sv.err).slice(0, 60))}` : ''}</small>`;
    };
    const btn = (key, sv) => (isAdmin && key ? `<button type="button" class="btn small${sv && !sv.ok ? ' primary' : ''}" data-dv-force="${esc(key)}" ${sv && sv.saving ? 'disabled' : ''}>💾 Force save</button>` : '<span class="dim">—</span>');
    const paint = (v) => {
      const saved = {}; (v.saved || []).forEach((x) => { saved[x.key] = x; });
      // ⚡ v3.125.711 — "Instant ready" = this sheet is answered from a server copy that belongs to the sheet's CURRENT data
      const instantCell = (x) => {
        if (!x) return '<span class="dim">—</span>';
        const when = x.at ? esc(new Date(x.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })) : '';
        if (x.ready) return `<span class="dv-save ok">⚡ Instant ready</span> <small class="dim">${x.rows != null ? `${U.fmt(x.rows)} rows · ` : ''}${when}${x.note ? ` · ${esc(x.note)}` : ''}</small>`;
        if (x.building) return '<span class="dv-save wait">⏳ Preparing instant copy…</span>';
        return `<span class="dv-save bad">⏳ Not instant yet</span> <small class="dim">${x.error ? esc(String(x.error).slice(0, 70)) : 'from Google for now · retries every 5 min'}</small>`;
      };
      const line = (label, arrived, rowsN, checked, key, inst) => { const sv = key ? saved[key] : null; return `<tr><td>${label}</td><td>${arrived}</td><td class="num">${rowsN}</td><td>${checked}</td><td>${inst === undefined ? '<span class="dim">—</span>' : instantCell(inst)}</td><td>${savedCell(sv)}</td><td>${btn(key, sv)}</td></tr>`; };
      const rows = [
        ...(v.sheets || []).map((x) => line(`📗 <b>${esc(x.name)}</b> <small class="dim">sheet</small>`, t(x.changedAt), x.rows == null ? '—' : U.fmt(x.rows), t(x.checkedAt), SAVE_OF[x.name] || '', x.instant || null)),
        ...(v.derived || []).map((x) => line(`⚙️ ${esc(x.name)} <small class="dim">${esc(x.basis || '')}</small>`, x.building ? '⏳ Building…' : /every 10 min|har 10 min/.test(x.basis || '') ? '<span class="dim">live · every 10 min</span>' : t(x.at), '—', '—', DER_SAVE(x.name))),
        ...((saved.tagneeds) ? [line('🔥 Tag Needs Agents <small class="dim">list</small>', '<span class="dim">—</span>', '—', '—', 'tagneeds')] : [])
      ].join('');
      const all = (v.saved || []), okN = all.filter((x) => x.ok).length;
      // v3.125.679 — build the frame ONCE (table + issue-time card); later refreshes replace only the table and only when something
      // changed — the old full repaint every 8 s shrank the page for a moment and made the scroll jump back up
      if (!el.querySelector('.dv-main')) { el.innerHTML = '<div class="dv-main"></div><div class="it-host"></div>'; mountIssueTime(el.querySelector('.it-host')); }
      const main = el.querySelector('.dv-main');
      const html = `<section class="card dv-card"><div class="card-head"><div><h3>🗓️ What time is the data on the site from · saved on the server</h3><span class="dim small">EIR · StockDataa · Tag Assignment change once a day — the server counts rows every ${esc(String(v.checkEveryMin || 10))} min and the site updates by itself as soon as new data arrives. <b>⚡ Instant</b> = pages get this sheet's data from a server copy of its current data (no Google wait); a query type is used only after it matched Google once. <b>Saved on server</b> = kept in the durable store, so it shows instantly after any deploy or restart. Not saved → the server retries every 10 min until it is.</span></div><div class="btn-row"><span class="dv-save ${okN === all.length ? 'ok' : 'bad'}">${okN === all.length ? '✅' : '⚠'} ${okN}/${all.length} saved</span><button type="button" class="btn small" data-dv-reload>↻ Check again</button></div></div>
        <div class="table-wrap"><table class="tbl compact dv-tbl"><thead><tr><th>Data</th><th>New data arrived</th><th class="num">Rows</th><th>Last check</th><th>⚡ Instant</th><th>Saved on server</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
      if (html !== lastHtml) {
        const h0 = main.offsetHeight; if (h0) main.style.minHeight = `${h0}px`;   // keep the height while swapping → no scroll jump
        main.innerHTML = html; lastHtml = html;
        requestAnimationFrame(() => { main.style.minHeight = ''; });
      }
      const b = main.querySelector('[data-dv-reload]'); if (b && !b.dataset.bound) { b.dataset.bound = '1'; b.addEventListener('click', () => load(true)); }
      main.querySelectorAll('[data-dv-force]:not([data-bound])').forEach((f) => { f.dataset.bound = '1'; f.addEventListener('click', async () => {
        f.disabled = true; f.textContent = '⏳ Saving…';
        try { await FF.auth.api('/api/data/force-save', 'POST', { key: f.dataset.dvForce }); U.toast('Saving started — the status updates here by itself'); } catch (err) { U.toast(err.message || 'Could not start the save', 'err'); }
        setTimeout(() => load(true), 4000);
      }); });
      clearTimeout(pollT);
      if (all.some((x) => x.saving || x.progress)) pollT = setTimeout(() => { if (el.isConnected) load(true); }, 8000);   // saving → live progress
      else if (all.some((x) => !x.ok)) pollT = setTimeout(() => { if (el.isConnected) load(true); }, 60000);   // waiting for the auto-retry → calm refresh   // keep the status live until everything is saved
    };
    const load = (fresh) => FF.data.versions(fresh).then((v) => { if (el.isConnected && v) paint(v); }).catch(() => { if (el.isConnected && !el.querySelector('.dv-main')) el.innerHTML = ''; });   // a failed refresh keeps what is shown (no jump)
    load(false);
  }
  async function mountAssignCard(el) {
    if (!el || !FF.auth || !FF.auth.user || FF.auth.user.role !== 'admin' || typeof FF.auth.api !== 'function') return;
    let links = [], targets = [];
    try {
      const [l, st] = await Promise.all([FF.auth.api('/api/personal-links'), FF.auth.api('/api/settings')]);
      links = ((l && l.links) || []).filter((x) => x && Array.isArray(x.assigned) && x.assigned.length);
      targets = ((st && st.settings && st.settings.targets) || (FF.auth.settings && FF.auth.settings.targets) || []);
    } catch { return; }
    if (!el.isConnected || !links.length) { if (el.isConnected) el.innerHTML = ''; return; }
    const ym = new Date().toISOString().slice(0, 7);
    const keyOf = (src, name) => `${src === 'gv' ? 'gv' : 'ff'}|${U.clean(name).toUpperCase().replace(/\s+/g, ' ')}`;
    const tmap = new Map(); targets.forEach((t) => { if (t && t.ym === ym && t.key) tmap.set(t.key, t); });
    let tA = 0, tT = 0, tC = 0, tAc = 0;
    const rows = links.map((l) => {
      let cnt = 0, act = 0;
      l.assigned.forEach((a) => { const t = tmap.get(keyOf(a.src, a.name)); if (!t) return; if (t.goal === 'active') act++; else if (Number(t.target) > 0 || Object.values(t.classTargets || {}).some((v) => Number(v) > 0)) cnt++; });
      const n = l.assigned.length, set = cnt + act;
      tA += n; tT += set; tC += cnt; tAc += act;
      const pct = n ? Math.round((set / n) * 100) : 0;
      return `<tr class="clickable" data-go="#/agentsOverview"><td><b>${esc(l.name)}</b> <small class="dim">${l.kind === 'tl' ? 'TL' : 'Team'}</small></td><td class="num"><b>${U.fmt(n)}</b></td><td class="num">${U.fmt(set)} <small class="dim">(${pct}%)</small></td><td class="num">${U.fmt(cnt)}</td><td class="num">${U.fmt(act)}</td><td class="num">${U.fmt(n - set)}</td></tr>`;
    });
    el.innerHTML = `<section class="card"><div class="card-head"><div><h3>📌 Assigned work by RSM</h3><span class="dim small">${U.fmt(tA)} agents assigned to ${U.fmt(links.length)} team link${links.length > 1 ? 's' : ''} · ${U.fmt(tT)} have a target set (${U.fmt(tC)} count · ${U.fmt(tAc)} Active goal) · ${U.fmt(tA - tT)} without a target</span></div><div class="card-right"><a class="btn small" href="#/agentsOverview">Assign more →</a></div></div>
      <div class="card-body"><div class="table-wrap"><table class="tbl compact"><thead><tr><th>Team link</th><th class="num">Assigned</th><th class="num">Targets set</th><th class="num">Count target</th><th class="num">Active goal</th><th class="num">No target yet</th></tr></thead><tbody>${rows.join('')}</tbody></table></div></div></section>`;
    el.querySelectorAll('tr[data-go]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.go; }));
  }
  async function mountStockMap(el, allowed) {
    if (!el || !allowed || !FF.auth || typeof FF.auth.api !== 'function') return;
    const load = async (force) => {
      el.innerHTML = `<section class="card smap"><div class="card-body">${U.spinner('Stock mapping (StockDataa × GV Tag Assignment) calculate ho raha hai…')}</div></section>`;
      try {
        const data = await fetchStockMapReady(!!force);
        if (!el.isConnected) return;
        el.innerHTML = stockMapHtml(data);
        const warnEl = document.getElementById('home-stock-warn');
        if (warnEl && data && data.map && data.map.rows && data.map.rows.length) { officeSave(data); warnEl.innerHTML = stockWarnHtml(stockMapWarnings(data), data.forecast); }
        paintGvOnlyChip(document.getElementById('hm-gvonly'), data);
      } catch (err) {
        if (el.isConnected) el.innerHTML = `<section class="card smap"><div class="card-body">${U.errorBox ? U.errorBox(err) : esc(err.message || err)}<button class="btn small" data-smap-refresh>↻ Retry</button></div></section>`;
      }
    };
    el.addEventListener('click', (e) => { if (e.target.closest('[data-smap-refresh]')) { load(true); return; } const t = e.target.closest('[data-smap-b]'); if (t) openStockMapDrawer(t.dataset.smapB, t.dataset.smapC || ''); });
    const warnHost = document.getElementById('home-stock-warn');
    if (warnHost && !warnHost.innerHTML) warnHost.innerHTML = stockWarnHtml(stockMapWarnings(officeLast()), (officeLast() || {}).forecast);
    if (warnHost) warnHost.addEventListener('click', (e) => { const t = e.target.closest('[data-smap-b]'); if (t) openStockMapDrawer(t.dataset.smapB, t.dataset.smapC || ''); });
    load(false);
  }
  const homeLayout = (() => {
    const SECTIONS = [
      ['home-todo', "✅ Today's work · Smart Notification Center"],
      ['home-stats', '📈 Top stats (MTD · last day · expected · run-rate)'],
      ['home-month', '📅 Month KPI cards'],
      ['home-overview', '📊 Overview (charts · top agents)'],
      ['home-target-alerts', '🎯 Target updates'],
      ['home-assign', '📌 Assigned work by RSM'],
      ['home-stock', '📦 Stock'],
      ['home-gv-live', '🟩 GV live today', 'classes, wrong VRN, highest issuer, forecast'],
      ['home-stock-map', '🗺️ Stock mapping (FF · GV · Office)', 'which tags are where'],
      ['home-robot-feed', '🤖 Robot updates', 'everything the robot said in 24 hours'],
      ['home-payout', '💰 Payout data', 'last update, year total, refresh'],
      ['home-freshness', '🕒 Sheets last update', 'when each sheet last got data'],
      ['home-data-versions', '🕒 What time is the data on the site from', ''],
      ['home-datainfo', '🕒 Data loaded · Sync', '']
    ];
    const FOLDED = new Set(['home-gv-live', 'home-stock-map', 'home-robot-feed', 'home-payout', 'home-freshness', 'home-data-versions', 'home-datainfo']);   // one line each until clicked
    const FOLLOW = { 'home-freshness': ['home-data-versions', 'home-datainfo'] };   // opened together, by one line
    const isFollower = (id) => Object.values(FOLLOW).some((l) => l.includes(id));
    const hint = (id) => (SECTIONS.find((x) => x[0] === id) || [])[2] || '';
    const ids = SECTIONS.map((x) => x[0]);
    const label = (id) => (SECTIONS.find((x) => x[0] === id) || [id, id])[1];
    const key = () => `ff_home_layout:${(FF.auth.user && (FF.auth.user.username || FF.auth.user.name)) || 'user'}`;
    const seen = new Set();   // lines opened by a click: until the page is loaded again, so Home stays short and fast
    const read = () => {
      let v = null;
      try { v = JSON.parse(localStorage.getItem(key()) || 'null'); } catch { v = null; }
      const mine = FF.auth.user && FF.auth.user.home;   // saved with the user: the same Home on every device
      if (mine && (!v || (Number(mine.at) || 0) > (Number(v.at) || 0))) v = mine;
      const order = (v && Array.isArray(v.order) ? v.order.filter((id) => ids.includes(id)) : []);
      ids.forEach((id) => { if (!order.includes(id)) order.splice(Math.min(ids.indexOf(id), order.length), 0, id); });
      const hidden = new Set(v && Array.isArray(v.hidden) ? v.hidden.filter((id) => ids.includes(id)) : []);
      const fold = {}; ids.forEach((id) => { const f = v && v.fold && (v.v2 || !FOLDED.has(id)) ? v.fold[id] : undefined; fold[id] = f === undefined ? FOLDED.has(id) : !!f; });
      return { order, hidden, fold };
    };
    let sendT = 0;
    const write = (layout) => {
      try {
        const v = { order: layout.order, hidden: [...layout.hidden], fold: layout.fold, v2: 1, at: Date.now() };
        localStorage.setItem(key(), JSON.stringify(v)); if (FF.auth.user) FF.auth.user.home = v;
        clearTimeout(sendT); if (!(FF.auth.viewingAs && FF.auth.viewingAs())) sendT = setTimeout(() => { try { FF.auth.api('/api/auth/profile', 'POST', { home: v }).catch(() => {}); } catch { /* optional */ } }, 1500);
      } catch { /* private mode */ }
    };
    function apply(root, layout) {
      const L = layout || read();
      const foot = root.querySelector(':scope > .foot-note');
      L.order.forEach((id) => {
        const el = root.querySelector(`:scope > #${id}`);
        if (!el) return;
        const put = (x) => { if (foot) root.insertBefore(x, foot); else root.appendChild(x); };
        const lead = Object.keys(FOLLOW).find((k) => FOLLOW[k].includes(id));
        const own = lead || id, folded = L.fold[own] ? !seen.has(own) : seen.has(own);
        let bar = root.querySelector(`:scope > [data-hl-bar="${id}"]`);
        if (!lead && (folded || FOLDED.has(id))) {
          if (!bar) { bar = document.createElement('button'); bar.type = 'button'; bar.className = 'hl-bar'; bar.dataset.hlBar = id; bar.innerHTML = `<b>${esc(label(id))}</b>${hint(id) ? `<span class="dim">${esc(hint(id))}</span>` : ''}<i aria-hidden="true">▾</i>`; }
          bar.setAttribute('aria-expanded', String(!folded)); bar.classList.toggle('home-sec-hidden', L.hidden.has(id)); put(bar);
        } else if (bar) bar.remove();
        put(el);
        el.classList.toggle('home-sec-hidden', L.hidden.has(id));
        el.classList.toggle('home-sec-folded', !!folded);
      });
      if (!root.__hlBars) { root.__hlBars = true; root.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('[data-hl-bar]'); if (!b) return;
        const id = b.dataset.hlBar; if (seen.has(id)) seen.delete(id); else seen.add(id); apply(root);   // for this visit; to keep a section open: More → Customize
        try { fillRows(root); } catch { /* optional */ }
      }); }
    }
    /** a jump to a folded section opens it first (this visit only) */
    function show(root, el) { const sec = el && el.closest && el.closest('.home-sec-folded'); if (sec) sec.classList.remove('home-sec-folded'); }
    function panelHtml(L) {
      return `<div class="card-head"><div><h3>⚙ Customize Home</h3><span class="dim small">Drag or use ↑ ↓ to reorder · untick to hide · Open / One line · saved for you on every device</span></div><div class="card-right"><button class="btn small" data-hl-reset>Reset</button><button class="btn small primary" data-hl-done>Done</button></div></div>
        <ol class="hl-list">${L.order.map((id, i) => `<li class="hl-item${L.hidden.has(id) ? ' off' : ''}" draggable="true" data-hl-id="${id}"><span class="hl-grip" aria-hidden="true">⋮⋮</span><label><input type="checkbox" data-hl-show="${id}"${L.hidden.has(id) ? '' : ' checked'}> ${esc(label(id))}</label>${isFollower(id) ? '' : `<button type="button" class="btn small hl-fold" data-hl-fold="${id}" title="Show this section as one line until it is clicked">${L.fold[id] ? '▸ One line' : '▾ Open'}</button>`}<span class="hl-move"><button class="btn small" data-hl-up="${id}" ${i === 0 ? 'disabled' : ''} aria-label="Move up">↑</button><button class="btn small" data-hl-down="${id}" ${i === L.order.length - 1 ? 'disabled' : ''} aria-label="Move down">↓</button></span></li>`).join('')}</ol>`;
    }
    function toggle(root, btn) {
      let panel = root.querySelector(':scope > .hl-panel');
      if (panel) { panel.remove(); btn.setAttribute('aria-expanded', 'false'); return; }
      const L = read();
      panel = document.createElement('section');
      panel.className = 'card hl-panel';
      const hero = root.querySelector(':scope > .home-hero');
      if (hero && hero.nextSibling) root.insertBefore(panel, hero.nextSibling); else root.prepend(panel);
      btn.setAttribute('aria-expanded', 'true');
      const paint = () => { panel.innerHTML = panelHtml(L); };
      const commit = () => { write(L); apply(root, L); paint(); };
      const move = (id, delta) => {
        const i = L.order.indexOf(id), j = i + delta;
        if (i < 0 || j < 0 || j >= L.order.length) return;
        L.order.splice(i, 1); L.order.splice(j, 0, id); commit();
        const b = panel.querySelector(`[data-hl-${delta < 0 ? 'up' : 'down'}="${id}"]`); if (b && !b.disabled) b.focus();
      };
      panel.addEventListener('click', (e) => {
        const t = e.target.closest('button'); if (!t) return;
        if (t.dataset.hlUp) move(t.dataset.hlUp, -1);
        else if (t.dataset.hlDown) move(t.dataset.hlDown, 1);
        else if (t.dataset.hlFold) { seen.delete(t.dataset.hlFold); L.fold[t.dataset.hlFold] = !L.fold[t.dataset.hlFold]; commit(); }
        else if (t.hasAttribute('data-hl-reset')) { L.order = ids.slice(); L.hidden.clear(); seen.clear(); ids.forEach((id) => { L.fold[id] = FOLDED.has(id); }); commit(); U.toast('Home layout reset', 'ok'); }
        else if (t.hasAttribute('data-hl-done')) { panel.remove(); btn.setAttribute('aria-expanded', 'false'); }
      });
      panel.addEventListener('change', (e) => {
        const id = e.target.dataset && e.target.dataset.hlShow; if (!id) return;
        if (e.target.checked) L.hidden.delete(id); else L.hidden.add(id);
        commit();
      });
      let dragId = null;
      panel.addEventListener('dragstart', (e) => { const li = e.target.closest && e.target.closest('[data-hl-id]'); if (!li) return; dragId = li.dataset.hlId; li.classList.add('dragging'); try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); } catch { /* ignore */ } });
      panel.addEventListener('dragover', (e) => { if (dragId) e.preventDefault(); });
      panel.addEventListener('drop', (e) => {
        const li = e.target.closest && e.target.closest('[data-hl-id]');
        if (!dragId || !li || li.dataset.hlId === dragId) return;
        e.preventDefault();
        const to = L.order.indexOf(li.dataset.hlId);
        L.order.splice(L.order.indexOf(dragId), 1); L.order.splice(to, 0, dragId); dragId = null; commit();
      });
      panel.addEventListener('dragend', () => { dragId = null; panel.querySelectorAll('.dragging').forEach((x) => x.classList.remove('dragging')); });
      paint();
    }
    return { apply, toggle, read, show };
  })();

  /** The last row of a KPI grid is stretched so that no empty space is left at its end. */
  function fillRows(root) {
    root.querySelectorAll('.hm-month-grid, .hm-stock-grid').forEach((g) => {
      const cards = [...g.children].flatMap((e) => (getComputedStyle(e).display === 'contents' ? [...e.children] : [e])).filter((e) => e.offsetWidth);
      if (cards.length < 2) return;
      cards.forEach((c) => { if (c.style.gridColumn) c.style.removeProperty('grid-column'); }); g.style.removeProperty('grid-template-columns');
      const cs = getComputedStyle(g), cols = cs.gridTemplateColumns.split(' ').map(parseFloat).filter((x) => x > 0), gap = parseFloat(cs.columnGap) || 0;
      if (cols.length < 2) return;
      if (cards.length < cols.length) { g.style.setProperty('grid-template-columns', `repeat(${cards.length}, minmax(0, 1fr))`, 'important'); return; }   // a single short row: equal cards
      const top = Math.max(...cards.map((c) => c.offsetTop)), last = cards.filter((c) => c.offsetTop === top);
      const span = (c) => Math.max(1, Math.round((c.offsetWidth + gap) / (cols[0] + gap)));
      let free = cols.length - last.reduce((n, c) => n + span(c), 0);
      const add = last.map(span); for (let i = 0; free > 0; i = (i + 1) % add.length) { add[i] += 1; free -= 1; }
      last.forEach((c, i) => { if (add[i] !== span(c)) c.style.setProperty('grid-column', `span ${add[i]}`, 'important'); });
    });
  }


  // ---- v3.125.556 — professional Home flow: ek hi baar reveal + baad me sirf badla hua data (flicker nahi) -------------
  const NATIVE_IH = typeof Element !== 'undefined' ? Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML') : null;
  function morphKids(oldEl, newEl) {
    const o = oldEl.childNodes, n = newEl.childNodes;
    const max = Math.max(o.length, n.length);
    for (let i = 0; i < max; i++) {
      const a = oldEl.childNodes[i], b = newEl.childNodes[i];
      if (!b) { while (oldEl.childNodes.length > n.length) oldEl.removeChild(oldEl.lastChild); break; }
      if (!a) { oldEl.appendChild(b.cloneNode(true)); continue; }
      if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { oldEl.replaceChild(b.cloneNode(true), a); continue; }
      if (a.nodeType === 3 || a.nodeType === 8) { if (a.data !== b.data) a.data = b.data; continue; }
      if (a.nodeType !== 1) continue;
      if (a.isEqualNode(b)) continue;
      if (a === document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) continue;
      const names = new Set([...a.getAttributeNames(), ...b.getAttributeNames()]);
      names.forEach((nm) => { const bv = b.getAttribute(nm); if (bv === null) a.removeAttribute(nm); else if (a.getAttribute(nm) !== bv) a.setAttribute(nm, bv); });
      if (a.tagName === 'IMG' || a.tagName === 'CANVAS') { if (a.tagName === 'CANVAS') oldEl.replaceChild(b.cloneNode(true), a); continue; }
      morphKids(a, b);
    }
  }
  function stabilize(el) {
    if (!el || el._stab || !NATIVE_IH) return; el._stab = 1; el._last = null; el._live = false;
    Object.defineProperty(el, 'innerHTML', {
      configurable: true,
      get() { return NATIVE_IH.get.call(this); },
      set(html) {
        html = String(html == null ? '' : html);
        if (!this._live) { NATIVE_IH.set.call(this, html); this._last = html; return; }
        if (html === this._last) return;      // same data → DOM ko chhua bhi nahi
        this._last = html;
        const t = document.createElement('template'); t.innerHTML = html;
        try { morphKids(this, t.content); } catch { NATIVE_IH.set.call(this, html); }
      }
    });
  }
  function homeGate(root) {
    root.classList.add('home-booting');
    if (!document.getElementById('home-gate-css')) {
      const st = document.createElement('style'); st.id = 'home-gate-css';
      st.textContent = '.home-booting{position:relative;max-height:70vh;overflow:hidden}.home-booting>:not(.home-hero):not(#home-boot-msg){position:absolute!important;left:0;right:0;visibility:hidden!important;pointer-events:none}#home-boot-msg{display:none}.home-booting #home-boot-msg{display:flex;align-items:center;justify-content:center;gap:10px;padding:46px 12px;color:var(--muted,#64748b);font-weight:600}.home-revealed>:not(.home-hero){animation:homeIn .28s ease both}@keyframes homeIn{from{opacity:0}to{opacity:1}}';
      document.head.appendChild(st);
    }
    const msg = document.createElement('div'); msg.id = 'home-boot-msg'; msg.innerHTML = '<span class="spinner"></span> The full Home data is loading together…';
    root.appendChild(msg);
    let done = false;
    const reveal = () => {
      if (done) return; done = true; clearTimeout(timer);
      root.querySelectorAll('[id^="home-"]').forEach((el) => { stabilize(el); el._live = true; try { el._last = NATIVE_IH ? NATIVE_IH.get.call(el) : ''; } catch { /* */ } });
      root.classList.remove('home-booting'); root.classList.add('home-revealed'); try { msg.remove(); } catch { /* */ }
    };
    const timer = setTimeout(reveal, 9000);
    return reveal;
  }

  async function render(root, params, renderCtx) {
    const u = FF.auth.user || {};
    const avatar = u.avatar ? `<img class="home-avatar" src="${esc(u.avatar)}" alt="">` : `<div class="home-avatar mono-logo">${esc((u.name || u.username || 'U').slice(0, 1).toUpperCase())}</div>`;
    const canFf = FF.auth.can('dashboard') || FF.auth.can('trend') || FF.auth.can('stock') || FF.auth.can('performance');
    const canGv = FF.auth.can('gvDashboard') || FF.auth.can('gvTrend') || FF.auth.can('gvStock') || FF.auth.can('gvPerformance');

    root.innerHTML = `<div id="home-focus" class="home-focus" hidden></div><div id="home-stock-warn"></div><div id="home-fresh-alert"></div><div class="home-hero v2">
        <div class="home-hero-main">
          ${avatar}
          <div>
            <h1 class="home-greeting"><span class="home-greeting-text">${esc(greeting())}</span>, <span class="home-name">${esc(u.name || u.username || 'there')}</span> <span class="home-wave" aria-hidden="true">👋</span></h1>
            <p class="sub">GV ka aaj ka live data · ${esc(U.labelYM(U.reportYm(TODAY()), true))} ke KPI cards · charts · GV &amp; FF stock</p>
            <div class="home-quick-stats" id="home-quick"></div>
          </div>
        </div>
        <div class="home-hero-side">
          ${FF.auth.can('aiAnalyst') ? '<a class="btn aa-home-btn" href="#/aiAnalyst" title="Full GV + FF review: growth, drops and what to do">🧠 AI Business Analyst</a>' : ''}
          <button class="btn" id="home-morning-card" title="WhatsApp good-morning card (PNG)">📲 Morning Card</button>
          <a class="btn" href="#/tagIssued">🏷️ Tag Issued →</a>
          <div class="home-more">
            <button type="button" class="btn" id="home-more-btn" aria-haspopup="true" aria-expanded="false" title="More Home options">⋯ More ▾</button>
            <div class="home-more-menu" role="menu" hidden>
              ${FF.auth.can('refresh') ? '<button class="btn" data-action="force-refresh" title="Clear the server and browser cache and read every sheet again">⚡ Force refresh</button>' : ''}
              <button class="btn" id="home-customize" title="Reorder or hide Home sections" aria-expanded="false">⚙ Customize</button>
            </div>
          </div>
        </div>
      </div>
      <div id="home-stats"></div>
      <div id="home-summary"></div>
      <div id="home-gv-live">${U.spinner('Loading GV live data for today…')}</div>
      <div id="home-month">${U.spinner('Building month KPI cards from the EIR sheet…')}</div>
      <div id="home-overview"></div>
      <div id="home-target-alerts"></div>
      <div id="home-assign"></div>
      <div id="home-todo"></div>
      <!-- v3.125.928 — Target achievement, Management pulse and Issuance mix · date-wise removed from Home (asked by the admin) -->
      <div id="home-stock">${U.spinner('Stock (StockDataa + Tag Assignment)…')}</div>
      <div id="home-stock-map"></div>
      <div id="home-freshness"></div>
      <div id="home-robot-feed"></div>
      <div id="home-payout"></div>
      <div id="home-data-versions"></div>
      <div id="home-datainfo" class="hero-stats">
        <div class="home-stat"><span class="dim">Data loaded</span><b id="home-loaded">${S.loadedAt || G.loadedAt ? U.timeLabel(S.loadedAt || G.loadedAt) : '—'}</b></div>
        <div class="home-stat"><span class="dim">Sync</span><b id="home-sync">${FF.preloader && FF.preloader.done ? 'All sheets ready ✓' : 'Background sync…'}</b></div>
      </div>
      <p class="foot-note">🟩 GV aaj = <b>GV Master sheet</b> (live) · 🧾 Issuance history = <b>EIR</b> (GV = master ID ${esc(FF.config.eir.gvMasterId || '5845036')}, remaining FF) · 📦 Stock = <b>StockDataa</b> (FF) + <b>Tag Assignment</b> (GV) · 🟦 FF issuance arrives T+1 · 🔎 Global search is on the top bar · full profile/results in Management → Master Search.</p>`;

    // ⚙ v3.79 — Customize Home: reorder / hide sections, saved per user on this device.
    homeLayout.apply(root);
    { let fr = 0; const go = () => { cancelAnimationFrame(fr); fr = requestAnimationFrame(() => { if (root.isConnected) fillRows(root); }); };
      const mo = new MutationObserver(go); ['home-month', 'home-stock'].forEach((id) => { const el = U.$('#' + id, root); if (el) mo.observe(el, { childList: true, subtree: true }); });
      if (window.ResizeObserver) { let w = 0; const ro = new ResizeObserver(() => { if (!root.isConnected) { ro.disconnect(); mo.disconnect(); return; } if (root.offsetWidth !== w) { w = root.offsetWidth; go(); } }); ro.observe(root); } }
    const homeReveal = homeGate(root);
    root.querySelectorAll('[id^="home-"]').forEach(stabilize);
    freshness.mount(root, false);
    mountDataVersions(U.$('#home-data-versions', root));
    // 💰 v3.125.234 — Payout refresh (months me ek baar) — admin / payout permission
    (async () => { try {
      const box = U.$('#home-payout', root);
      if (!box || !(FF.auth && (FF.auth.isAdmin() || FF.auth.can('payout')))) return;
      box.innerHTML = '<section class="card ps-home"><div class="card-body small dim">💰 Payout data — loading…</div></section>';
      if (!FF.payslip && FF.lazy && FF.lazy.inject) await FF.lazy.inject('payslip');
      if (!FF.payslip) return;
      const st = await FF.payslip.status();
      const when = st ? `${new Date(st.at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}${st.by ? ` · ${esc(st.by)}` : ''} · ${st.months.length} months` : 'not loaded yet — press refresh';
      box.innerHTML = `<section class="card ps-home"><div class="card-body"><div class="ps-home-row"><div><b>💰 Payout data (APN + FNF)</b><br><small class="dim">Last update: ${when}</small></div><button type="button" class="btn sm primary" data-ps-refresh>🔄 Payout refresh</button></div><div class="ps-home-fy small"></div><div class="ps-home-log small dim"></div></div></section>`;
      const paintFy = async () => { const host = U.$('.ps-home-fy', box); if (!host) return; const t = await FF.payslip.fyTotal(); if (!t || !t.months.length) { host.innerHTML = ''; return; } const inr = (n) => '₹' + Math.round(n).toLocaleString('en-IN'); host.innerHTML = `<div style="margin-top:8px"><b>FY ${esc(t.fy)} payout (${esc(t.months[0].label.split(' ')[0].slice(0, 3))}–${esc(t.months[t.months.length - 1].label.split(' ')[0].slice(0, 3))})</b> · net payable <b>${inr(t.net)}</b> · gross ${inr(t.gross)}<br><span class="dim">${t.months.map((m) => `${esc(m.label.split(' ')[0].slice(0, 3))} ${inr(m.net)}`).join(' · ')}</span></div>`; };
      paintFy();
      box.addEventListener('click', async (ev) => {
        const b = ev.target.closest && ev.target.closest('[data-ps-refresh]'); if (!b || b.disabled) return;
        const log = U.$('.ps-home-log', box); b.disabled = true; b.textContent = '⏳ Refreshing…'; log.innerHTML = '';
        try {
          const out = await FF.payslip.refresh((t) => { log.innerHTML += `<div>${esc(t)}</div>`; });
          log.innerHTML += `<div><b>✅ Done — ${out.months} months, ${out.kb} KB${out.durable ? ' (sheet backup ho raha hai)' : ''}. Payout will now show instantly on search.</b></div>`;
          b.textContent = '✅ Updated'; paintFy();
        } catch (err) { log.innerHTML += `<div>⚠️ ${esc((err && err.message) || err)}</div>`; b.textContent = '🔄 Payout refresh'; }
        b.disabled = false;
      });
    } catch { /* optional */ } })();
    // 🤖 v3.125.149 — robot ke saare updates Home par (dropdown, rangeen) — sirf admin
    (async () => { try { const box = U.$('#home-robot-feed', root); if (!box || !(FF.auth && FF.auth.isAdmin && FF.auth.isAdmin())) return; if (!FF.mascot && FF.lazy && FF.lazy.inject) await FF.lazy.inject('mascot'); if (FF.mascot && FF.mascot.mountHome) FF.mascot.mountHome(box); } catch { /* optional */ } })();
    root.addEventListener('click', (ev) => { const b = ev.target && ev.target.closest && ev.target.closest('[data-fresh-refresh]'); if (b) { freshness.mount(root, true); return; } const d = ev.target && ev.target.closest && ev.target.closest('[data-fresh-dismiss]'); if (d) freshness.dismiss(root); });
    // ⋯ v3.125.898 — Home header keeps 3 main buttons; the rest sit in one "More" menu (Refresh stays in the top bar)
    const moreBtn = U.$('#home-more-btn', root), moreMenu = U.$('.home-more-menu', root);
    if (moreBtn && moreMenu) {
      const setMore = (open) => { moreMenu.hidden = !open; moreBtn.setAttribute('aria-expanded', String(open)); };
      moreBtn.addEventListener('click', (e) => { e.stopPropagation(); setMore(moreMenu.hidden); });
      moreMenu.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button,a'); if (b && b.id !== 'home-sound' && b.id !== 'home-bento') setTimeout(() => setMore(false), 0); });
      const away = (e) => { if (!root.isConnected) { document.removeEventListener('click', away, true); return; } if (!moreMenu.hidden && !e.target.closest('.home-more')) setMore(false); };
      document.addEventListener('click', away, true);
      moreMenu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { setMore(false); moreBtn.focus(); } });
    }
    const custBtn = U.$('#home-customize', root);
    if (custBtn) custBtn.addEventListener('click', () => homeLayout.toggle(root, custBtn));

    const quick = U.$('#home-quick', root);
    if (quick) quick.innerHTML = `<div class="chip-row"><span class="chip on channel-badge gv">🟩 GV aaj · GV Master (live)</span><span class="chip">🧾 EIR: FF + GV history</span><span class="chip dim">📦 Stock: StockDataa + Tag Assignment</span></div>`;

    // ✅ v3.78 — "Today's work" card: pending Tag Requests + one-click shortcuts (cheap: one small API call).
    try { if (FF.targetAlerts) FF.targetAlerts.mount(U.$('#home-target-alerts', root)); } catch { /* ignore */ }
    try { mountAssignCard(U.$('#home-assign', root)); } catch { /* optional */ }
    // 🎯 v3.125.492 — "Aaj ka focus": page ke upar ek line me jo abhi dhyaan maangta hai (warnings / pending kaam).
    //    Naya data fetch nahi — jo sections ago se ban chuke unhi ko padhta hai (3 baar, phir band).
    const paintFocus = () => {
      const host = U.$('#home-focus', root);
      if (!host || !host.isConnected) return;
      const chips = [];
      const add = (el, icon, text, tone, fold) => { if (el) chips.push({ el, icon, text, tone, fold }); };
      const filled = (id) => { const el = U.$('#' + id, root); return el && el.textContent.trim() ? el : null; };
      const txt = (el, sel) => { const x = el && el.querySelector(sel); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; };
      const st = filled('home-stock-warn'), fr = filled('home-fresh-alert');
      if (st) {
        const list = [...st.querySelectorAll('.smap-warn-chip')], w = list.find((c) => c.querySelector('.smap-left')) || list[0], left = txt(w, '.smap-left');
        add(st, '📦', `Office stock low: ${txt(w, 'b')} ${left || ''}${list.length > 1 ? ` · ${list.length - 1} more` : ''}`.replace(/\s+/g, ' '), 'red', true);
      }
      if (fr) { const li = fr.querySelectorAll('li'); add(fr, '⏰', li.length > 1 ? `${li.length} sheets have old data` : `${txt(li[0], 'b').replace(/^[^A-Za-z]+/, '')} data is ${txt(li[0], '.fresh-pill').replace(' ago', '')} old`, 'bad', true); }
      root.querySelectorAll('#home-todo .todo-item.warn').forEach((a) => add(a, '⏳', a.querySelector('.todo-tx') ? a.querySelector('.todo-tx').textContent.trim() : 'Pending', 'warn'));
      const ta = U.$('#home-target-alerts', root);
      if (ta && ta.querySelector('.card, .ta-item, li')) add(ta, '🎯', 'Target updates', 'info');
      const html = chips.length ? '<span class="hf-title">🎯 Today’s focus</span>' + chips.slice(0, 6).map((c, i) => `<button type="button" class="hf-chip ${c.tone}${c.fold ? ' fold' : ''}" data-hf="${i}"${c.fold ? ` aria-expanded="${c.el.classList.contains('hf-open')}"` : ''}>${c.icon} ${esc(c.text.slice(0, 70))}</button>`).join('')
        : '<span class="hf-title">🎯 Today’s focus</span><span class="hf-chip ok">✅ All good — no pending warnings</span>';
      if (host.__html !== html) { host.__html = html; host.innerHTML = html; }
      host.hidden = false; host.__chips = chips;
      if (!host.__bound) { host.__bound = true; host.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('[data-hf]'), c = b && host.__chips[+b.dataset.hf]; if (!c || !c.el.isConnected) return;
        if (c.fold) { const on = c.el.classList.toggle('hf-open'); b.setAttribute('aria-expanded', String(on)); host.__html = ''; return; }
        homeLayout.show(root, c.el); c.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }); }
    };
    // the line follows its sources: painted as soon as a warning appears or goes away
    { let ft = 0; const later = () => { clearTimeout(ft); ft = setTimeout(() => { if (root.isConnected) paintFocus(); }, 120); };
      const mo = new MutationObserver(later); ['home-stock-warn', 'home-fresh-alert', 'home-todo'].forEach((id) => { const el = U.$('#' + id, root); if (el) mo.observe(el, { childList: true, subtree: true }); }); later(); }
    [3000, 9000, 20000].forEach((ms) => setTimeout(() => { if (!document.hidden) paintFocus(); }, ms));
    const todoMount = U.$('#home-todo', root);
    if (todoMount) {
      const canReq = FF.auth.can('tagRequest') || (u.role === 'admin');
      const link = (href, icon, label, n, tone) => `<a class="todo-item ${tone || ''}" href="${href}"><span class="todo-ic">${icon}</span><span class="todo-tx"><b>${n == null ? '' : esc(U.fmt(n))}</b> ${esc(label)}</span><span class="todo-go">→</span></a>`;
      // `info` = summary of the tag-request list (null while loading). Extra rows only appear when they are non-zero.
      const paint = (info) => {
        lastInfo = info;
        const items = [];
        if (canReq) {
          const pending = info ? info.pending : null;
          items.push(pending == null ? link('#/tagRequest', '📝', 'Tag requests — open', null) : link('#/tagRequest', pending ? '⏳' : '✅', pending ? `pending tag request${pending === 1 ? '' : 's'}` : 'No pending tag requests', pending || null, pending ? 'warn' : 'ok'));
          if (info && info.late) items.push(link('#/tagRequest', '🔥', `request${info.late === 1 ? '' : 's'} waiting 2+ days (oldest ${info.lateDays}d)`, info.late, 'warn'));
          if (info && info.toDispatch) items.push(link('#/tagRequest', '🚚', `approved — dispatch pending`, info.toDispatch, 'warn'));
          if (info && info.sheetFail) items.push(link('#/tagRequest', '📗', `Google Sheet entry failed — resend`, info.sheetFail, 'warn'));
        }
        // 🆕 v3.125.953 — New IDs · Stock Mapped (StockDataa IDs not in Sheet4) — card below; the plain row only when it is clear.
        if (FF.auth.can('newIds') && newIdsS && !newIdsS.ids) items.push(link('#/newIds', '✅', 'No new IDs with stock pending for Sheet4', null, 'ok'));
        if (FF.auth.can('stock')) items.push(link('#/stock', '📦', 'Check low-stock agents', null));
        if (FF.auth.can('performance')) items.push(link('#/performance', '🏁', 'Agent performance', null));
        if (FF.auth.can('fastagMapping')) items.push(link('#/fastagMapping', '🔗', 'FASTag Mapping — map & report', null));
        // one short line: the two counts only; the lists open on click (New IDs page, right tab)
        const nidChip = (tab, icon, label, n, extra) => `<a class="nid-line-chip nid-${tab}" href="#/newIds?tab=${tab}">${icon} ${label} <b>${esc(U.fmt(n))}</b>${extra || ''}</a>`;
        const nidStock = newIdsS && newIdsS.ids, nidFirst = newIdsF && newIdsF.count;
        const nidCard = FF.auth.can('newIds') && (nidStock || nidFirst) ? `<div class="nid-line"><span class="nid-line-t">🆕 New IDs</span>${nidFirst ? nidChip('first', '🏷️', 'New issuance', newIdsF.count) : ''}${nidStock ? nidChip('new', '📦', 'Stock mapped', newIdsS.ids, ` · ${esc(U.fmt(newIdsS.tags))} tags`) : ''}</div>` : '';
        todoMount.innerHTML = (items.length || FF.smartCenter || nidCard) ? `<section class="card todo-card"><div class="card-head"><h3>✅ Today's work</h3></div>${FF.smartCenter ? '<div id="home-smart"></div>' : ''}${nidCard}<div class="todo-row">${items.join('')}</div></section>` : '';
        if (FF.smartCenter) { const sm = todoMount.querySelector('#home-smart'); if (sm) FF.smartCenter.mount(sm); }
      };
      const summarize = (list) => {
        const now = Date.now(), DAY = 24 * 3600e3;
        let pending = 0, late = 0, lateDays = 0, toDispatch = 0, sheetFail = 0;
        list.forEach((r) => {
          const st = String((r && r.status) || 'pending').toLowerCase();
          const t = Date.parse((r && (r.at || r.updatedAt)) || '') || 0;
          if (st === 'pending') {
            pending++;
            const days = t ? Math.floor((now - t) / DAY) : 0;
            if (days >= 2) { late++; lateDays = Math.max(lateDays, days); }
          }
          if (st === 'approved') toDispatch++;
          if (st === 'approved' && r.sheetSync && r.sheetSync.error && !(r.sheetApprovalSync && r.sheetApprovalSync.at)) sheetFail++;
        });
        return { pending, late, lateDays, toDispatch, sheetFail };
      };
      let newIdsS = null, newIdsF = null, lastInfo = null;
      paint(null);
      if (FF.auth.can('newIds') && FF.auth.api) {
        const askNid = (left) => FF.auth.api('/api/new-ids?summary=1').then((o) => {
          if (o && o.pending) { if (left) setTimeout(() => { if (root.isConnected) askNid(left - 1); }, 4000); return; }
          if (o && (o.stock || o.summary)) { newIdsS = o.stock; newIdsF = o.summary; paint(lastInfo); }
        }).catch(() => {});
        askNid(3);
      }
      if (canReq && FF.auth.api) {
        FF.auth.api('/api/tag-requests').then((out) => {
          const list = (out && out.requests) || [];
          paint(summarize(list));
        }).catch(() => {});
      }
    }

    const gvLiveMount = U.$('#home-gv-live', root);
    const monthMount = U.$('#home-month', root);
    const chartMount = U.$('#home-charts', root);
    const pulseMount = U.$('#home-pulse', root);
    const targetAchievementMount = U.$('#home-target-achievement', root);
    const stockMount = U.$('#home-stock', root);
    mountStockMap(U.$('#home-stock-map', root), canFf);

    // ⚡ Home first paint: GV-only today endpoint is intentionally separate from the heavier
    // FF+GV history feed. This makes "AAJ KA LIVE" visible even when 30-day history is slow.
    const liveP = canGv
      ? FF.data.gvToday().catch((err) => ({ requestError: err && err.message ? err.message : 'GV today feed request failed' }))
      : Promise.resolve(null);
    const feedP = (canFf || canGv)
      ? FF.data.today().catch((err) => ({ requestError: err && err.message ? err.message : 'today feed request failed' }))
      : Promise.resolve(null);
    const dailyP = (canFf || canGv) ? S.need('daily', { only: true }).catch(() => null) : Promise.resolve(null);
    const stockP = canFf ? S.need('stock', { only: true }).catch(() => null) : Promise.resolve(null);
    const gvStockP = canGv ? G.need('stockClass', { only: true }).catch(() => null) : Promise.resolve(null);
    const gvMasterP = canGv ? G.need('master', { only: true }).catch(() => null) : Promise.resolve(null);
    const currentTargetYm = U.reportYm(TODAY());
    const savedTargetsForMonth = ((FF.auth.settings && FF.auth.settings.targets) || []).filter((t) => t && t.ym === currentTargetYm && classTargetsConfigured(t) && ((targetSource(t) === 'ff' && canFf) || (targetSource(t) === 'gv' && canGv)));
    const needsFfTargetData = savedTargetsForMonth.some((t) => targetSource(t) === 'ff');
    const needsGvTargetData = savedTargetsForMonth.some((t) => targetSource(t) === 'gv');
    const targetAchievementDataP = savedTargetsForMonth.length ? Promise.all([
      needsFfTargetData
        ? S.need('agentClass', { only: true }).then((rows) => ({ rows: Array.isArray(rows) ? rows : [], error: '' })).catch((err) => ({ rows: null, error: err && err.message || 'Agent class data unavailable' }))
        : Promise.resolve({ rows: [], error: '' }),
      needsGvTargetData ? gvMasterP.then((ok) => ({ ok: !!ok, error: G.error && G.error('master') || '' })).catch((err) => ({ ok: false, error: err && err.message || 'GV Master unavailable' })) : Promise.resolve({ ok: true, error: '' })
    ]).then(([ffData, gvData]) => {
      let gvRows = [];
      if (needsGvTargetData && gvData.ok && G.agentRollup) { try { gvRows = G.agentRollup(currentTargetYm) || []; } catch { gvRows = []; } }
      const error = (needsFfTargetData && ffData.error) || (needsGvTargetData && (!gvData.ok || gvData.error) ? (gvData.error || 'GV Master data unavailable') : '');
      return { ffRows: ffData.rows || [], gvRows, error };
    }) : Promise.resolve(null);

    // Repaint kit (GV Master load hone par month cards dobara banti hain — aaj ke live rows ke saath).
    const ui = { ready: false, sf: null, ctx: null, sc: null, wdBars: null, liveToday: false };
    let targetAchievementData = { ready: !savedTargetsForMonth.length, ffRows: [], gvRows: [], error: '' };
    let liveFromFeed = null;
    let feedLiveRows = [];
    let liveRows = [];
    let liveSourceReady = false;

    let liveState = {
      total: 0, vc4: 0, vc20: 0, vc5p: 0, replacement: 0, chassis: 0, wrongVrn: 0, highest: null,
      expected: null, pace: null, cached: false, stale: false,
      error: canGv ? 'Loading GV live data for today…' : '',
      source: 'feed', liveToday: false
    };
    // v3.125.517 — har deploy/restart par server cache khaali hota hai aur live feed ~45-60 s tak 0/error deta tha ("GV live bigad gaya").
    // Ab aakhri sahi aaj-ka snapshot browser me rakha jata hai; feed aane tak wahi (stale) dikhta hai, 0 nahi.
    let liveDropSkips = 0;
    const LIVE_LAST_KEY = 'ff_gv_live_last';
    const liveSaneNums = (x) => { const T = Number(x && x.total); return Number.isFinite(T) && T >= 0 && [x.vc4, x.vc20, x.vc5p, x.replacement, x.chassis].every((v) => (Number(v) || 0) <= T) && ((Number(x.vc4) || 0) + (Number(x.vc20) || 0) + (Number(x.vc5p) || 0)) <= T * 1.02 + 1; };
    function liveSaveLast(s) {
      try { if (s && Number(s.total) > 0 && liveSaneNums(s)) localStorage.setItem(LIVE_LAST_KEY, JSON.stringify({ day: todayK(), at: Date.now(), total: s.total, vc4: s.vc4, vc20: s.vc20, vc5p: s.vc5p, replacement: s.replacement, chassis: s.chassis, wrongVrn: s.wrongVrn || 0 })); } catch { /* storage optional */ }
    }
    if (canGv) {
      try {
        const L = JSON.parse(localStorage.getItem(LIVE_LAST_KEY) || 'null');
        if (L && L.day === todayK() && liveSaneNums(L) && Number(L.total) > 0) {
          liveState = { ...liveState, total: L.total, vc4: L.vc4, vc20: L.vc20, vc5p: L.vc5p, replacement: L.replacement, chassis: L.chassis, wrongVrn: L.wrongVrn || 0, stale: true, cached: true, error: '' };
        }
      } catch { /* ignore */ }
    }

    let wdBars = null;
    const hoursGone = Math.max(1, (Date.now() - new Date().setHours(0, 0, 0, 0)) / 3600000);

    function applyHistoryFeed(feed) {
      if (!feed) return;
      const historyLive = feed.gv || null;
      if (historyLive && !liveFromFeed && feedMatchesCurrentClassMap(historyLive)) {
        liveFromFeed = { ...historyLive, cached: !!(historyLive.cached || feed.cached), stale: !!historyLive.stale };
        feedLiveRows = liveRowsFromFeed(liveFromFeed);
        if (!liveSourceReady) liveRows = feedLiveRows || [];
      }
      const series = (historyLive && historyLive.series) || {};
      const tk = todayK(), wd = TODAY().getDay();
      const keys = Object.keys(series).filter((k) => k < tk).sort().reverse()
        .filter((k) => U.fromDateKey(k).getDay() === wd).slice(0, 4).reverse();
      wdBars = keys.length ? { labels: keys.map((k) => U.labelDateKey(k)), values: keys.map((k) => series[k]) } : null;
      ui.wdBars = wdBars;
      if (historyLive) {
        liveState = {
          ...liveState,
          expected: historyLive.expected != null
            ? historyLive.expected
            : (expectedFromWeekdaySeries(historyLive.series, tk) ?? liveState.expected),
          cached: !!(historyLive.cached || feed.cached),
          stale: !!historyLive.stale,
          error: historyLive.total === undefined ? liveState.error : ''
        };
      }
      paintLive();
      if (ui.ready && liveRows.length) {
        const st2 = streams(ui.sf.rows, liveRows, liveSourceReady);
        ui.sf = { rows: st2.rows, ff: st2.ff, gv: st2.gv }; homeRows = { rows: st2.rows, at: Date.now(), get ctx() { return ui.ctx; } };
        ui.sc = M.summary(st2.rows, ui.ctx.curKey);
        ui.liveToday = st2.gvLiveAdded;
        paintMonth();
        paintCharts();
      }
    }

    const fcMemo = { key: '', val: null };
    /** GV Master history (date + time) → FF.model.gvDayForecast. Memo: rows / live total badle tabhi dobara. */
    function gvForecastNow(liveTotal) {
      try {
        const all = G && G.rows ? G.rows() : [];
        if (!all.length || !M.gvDayForecast) return null;
        const tk = todayK();
        const key = `${all.length}|${liveTotal || 0}|${tk}`;
        if (fcMemo.key === key) return fcMemo.val;
        const hist = all.map((r) => ({ key: r.date ? dayKey(r.date) : '', mins: M.timeToMins(r.time) }));
        const todays = hist.filter((h) => h.key === tk);
        // Server feed sheet se aage ho (zyada tags) → cutoff = abhi ka waqt; warna sheet ki aaj ki aakhri row ka time.
        const now = new Date();
        const cutoffMins = (Number(liveTotal) || 0) > todays.length ? now.getHours() * 60 + now.getMinutes() : undefined;
        fcMemo.key = key;
        fcMemo.val = M.gvDayForecast(hist, tk, { liveTotal, cutoffMins });
        return fcMemo.val;
      } catch (e) { console.warn('GV forecast', e); return null; }
    }
    function paintLive() {
      if (!gvLiveMount || !gvLiveMount.isConnected) return;
      const pace = liveState.total > 0 ? Math.round((liveState.total / hoursGone) * 24) : null;
      liveState.pace = pace;
      try { if (FF.champions && liveState.highest) FF.champions.update(liveState.highest); } catch { /* optional */ }
      // Expected Today: pichhle same-weekday EIR (GV = master ID wali rows) se — card aur click ka drawer ek hi din / total dikhayein.
      const wdEir = ui.daily ? eirWeekdays(todayK(), ui.daily) : null;
      const bars = wdEir ? wdEir.bars : wdBars;
      const wdKeys = wdEir ? wdEir.keys : null;
      let expectedNow = wdEir && wdEir.expected != null ? wdEir.expected : liveState.expected;
      // 🎯 v3.125.27 — GV Master (tag + time) se forecast: weekday pattern × haal ka level + aaj ab tak ka intraday pace.
      const fc = gvForecastNow(liveState.total);
      if (fc && fc.expected != null) expectedNow = fc.expected;
      { const was = ui.fc ? ui.fc.expected : null; ui.fc = fc && fc.expected != null ? { expected: fc.expected, low: fc.low, high: fc.high } : null;
        if (ui.ready && (ui.fc ? ui.fc.expected : null) !== was) setTimeout(() => { try { if (root.isConnected) paintSummary(); } catch { /* optional */ } }, 0); }
      const wdNote = bars ? `average of the last ${bars.labels.length} same weekdays (${bars.labels.map((l) => `${l} = ${U.fmt(bars.values[bars.labels.indexOf(l)])}`).join(' · ')})` : '';
      // v3.125.507 — aaj ka VC4/VC20/VC5+/Replacement/Chassis aaj ke Total se bada ho hi nahi sakta (months ke number mix ho gaye the).
      // Aisa aaye to GV Master ke aaj ke rows (snapshot) se wahi fields lo; warna galat number dikhane ke bajay chhupa do.
      let shown = liveState;
      try {
        const sane = (x) => { const T = Number(x && x.total); if (!Number.isFinite(T)) return false; const v4 = Number(x.vc4) || 0, v20 = Number(x.vc20) || 0, v5 = Number(x.vc5p) || 0; return v4 <= T && v20 <= T && v5 <= T && (v4 + v20 + v5) <= T * 1.02 + 1 && (Number(x.replacement) || 0) <= T && (Number(x.chassis) || 0) <= T; };
        if (!sane(liveState)) {
          console.warn('[gv-live] impossible numbers ignored', { total: liveState.total, vc4: liveState.vc4, vc20: liveState.vc20, vc5p: liveState.vc5p, replacement: liveState.replacement, chassis: liveState.chassis, source: liveState.source });
          const snap = G && G.gvToday ? G.gvToday() : null;
          if (snap && snap.loaded && sane(snap)) shown = { ...liveState, total: snap.total, vc4: snap.vc4, vc20: snap.vc20, vc5p: snap.vc5p, replacement: snap.replacement, chassis: snap.chassis, wrongVrn: snap.wrongVrn || 0, replacementBy: snap.replacementBy, chassisBy: snap.chassisBy, wrongVrnBy: snap.wrongVrnBy, source: 'master' };
          else { const T = Number(liveState.total) || 0, cl = (v) => (Number(v) <= T ? v : 0); shown = { ...liveState, vc4: cl(liveState.vc4), vc20: cl(liveState.vc20), vc5p: cl(liveState.vc5p), replacement: cl(liveState.replacement), chassis: cl(liveState.chassis) }; }
        }
      } catch { shown = liveState; }
      gvLiveMount.innerHTML = gvLiveHtml({ ...shown, expected: expectedNow, pace: fc ? fc.expected : pace, forecast: fc, weekdayNote: wdNote, weekdayBars: bars, weekdayKeys: wdKeys });
    }
    // 🧩 Merge fix: yeh teen painter main me call hote the par define nahi the (Home render
    //    ReferenceError: paintMonth is not defined → poore KPI cards gayab). Base v3.47 se wapas.
    // 🗞️ v3.125.415 — "Aaj ka summary" strip + stock alert (class stock < 5 din ka cover → red)
    /** v3.125.698 — one summary box: top 5 direct agents | top 5 TLs, every name opens Master Search */
    // 🏆 v3.125.855 — yesterday vs day before: count · previous · ▲/▼ % per row, and the channel total in the head
    const hsChg = (v, p) => { if (!p) return v ? '<span class="hs-chg up">new</span>' : '<span class="hs-chg">—</span>'; const pc = Math.round(((v - p) / p) * 100); return `<span class="hs-chg ${pc >= 0 ? 'up' : 'dn'}">${pc >= 0 ? '▲' : '▼'} ${Math.abs(pc)}%</span>`; };
    function hsTopBox(title, ch, dirs, tls, note, lab, tot) {
      const L = lab || { v: '', p: '' };
      const head = (t) => `<div class="hs-sub hs-row"><span></span><span>${t}</span><span class="n">${esc(L.v)}</span><span class="n p">${esc(L.p)}</span><span class="n p">Change</span></div>`;
      const list = (rows, kind) => (rows.length ? rows.map((a, i) => `<div class="hs-ag hs-ag-open hs-row" role="button" tabindex="0" data-hs-q="${esc(a.nm)}" data-hs-id="${esc(a.id)}" data-hs-ch="${ch}" data-hs-k="${kind}" title="Open ${esc(a.nm)} in Master Search"><span class="hs-rank r${i + 1}">${i + 1}</span><span class="hs-ag-n">${esc(a.nm)}</span><em class="n">${U.fmt(a.v)}</em><span class="n p">${U.fmt(a.p || 0)}</span><span class="n">${hsChg(a.v, a.p)}</span></div>`).join('') : '<small class="dim">No data yet</small>');
      const totHtml = tot ? `<span class="hs-tot">${esc(ch.toUpperCase())} total: <b>${U.fmt(tot.v)}</b> vs ${U.fmt(tot.p)} ${hsChg(tot.v, tot.p)}</span>` : '';
      return `<div class="hs-box hs-top5"><div class="hs-top5-h"><span class="hs-k">🏆 ${esc(title)} · top 8</span>${totHtml}</div><div class="hs-top5-cols"><div>${head('Direct agents')}${list(dirs, 'agent')}</div><div>${head('TLs')}${list(tls, 'tl')}</div></div><small class="dim hs-note">${note}</small></div>`;
    }
    // 🟢 v3.125.727 — Today's tags box: live activity (last 5 GV tags, click to expand) + milestone bar/strip
    const LF = { open: '', seen: null };
    const MS_STEPS = (t) => { const a = [250, 500, 750, 1000]; let m = 1500; while (m <= Math.max(1500, t + 500)) { a.push(m); m += 500; } return a; };
    function lfMinutes(time) {
      const m = String(time || '').trim().match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?/i); if (!m) return null;
      let h = Number(m[1]); const mi = Number(m[2]); const ap = (m[4] || '').toLowerCase();
      if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
      return h * 60 + mi;
    }
    function lfClock(mins) { if (mins == null) return '—'; const h = Math.floor(mins / 60), m = mins % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; }
    function lfAgo(mins) {
      if (mins == null) return 'today';
      const now = new Date(); const d = now.getHours() * 60 + now.getMinutes() - mins;
      if (d <= 0) return 'now'; if (d < 60) return `${d} min`; return `${Math.floor(d / 60)}h ${d % 60}m`;
    }
    const lfIni = (nm) => String(nm || '?').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
    const LF_AV = ['#dbeafe|#1e3a8a', '#dcfce7|#166534', '#fef3c7|#92400e', '#ffedd5|#9a3412', '#e0f2fe|#075985'];
    function lfRows() {
      let rs = [];
      try { rs = (G && G.masterTodayRows) ? G.masterTodayRows() : []; } catch { rs = []; }
      const withIdx = rs.map((r, i) => ({ r, i, mins: lfMinutes(r.time) }));
      withIdx.sort((a, b) => ((b.mins ?? -1) - (a.mins ?? -1)) || (b.i - a.i));
      return withIdx.slice(0, 5);
    }
    function lfTotals(list) {
      const want = new Map(); list.forEach(({ r }) => { const k = String(r.agentId || r.agentName || '').toUpperCase(); if (k) want.set(k, { today: 0, commToday: 0, mtd: 0, commMtd: 0 }); });
      if (!want.size) return want;
      const tk = todayK(), ym = tk.slice(0, 7);
      try {
        for (const r of (G && G.masterTodayRows ? G.masterTodayRows() : [])) { const o = want.get(String(r.agentId || r.agentName || '').toUpperCase()); if (o) { o.today += 1; o.commToday += Number(r.commission) || 0; } }
        for (const r of (G && G.rows ? G.rows() : [])) {
          if (!r.date) continue; const k = dayKey(r.date); if (k.slice(0, 7) !== ym || k === tk) continue;
          const o = want.get(String(r.agentId || r.agentName || '').toUpperCase()); if (o) { o.mtd += 1; o.commMtd += Number(r.commission) || 0; }
        }
        want.forEach((o) => { o.mtd += o.today; o.commMtd += o.commToday; });
      } catch { /* totals optional */ }
      return want;
    }
    function lfHtml() {
      const list = lfRows();
      if (!list.length) return '<div class="lf-empty">Live GV tags will appear here as soon as GV Master or the GV API sends today\'s rows.</div>';
      const tot = lfTotals(list);
      const first = !LF.seen; const seen = LF.seen || new Set(); const nowSeen = new Set();
      const html = list.map(({ r, i, mins }, n) => {
        const key = `${r.serial || r.tagId || r.vrn || i}|${r.agentId}|${r.time}`; nowSeen.add(key);
        const fresh = !first && !seen.has(key);
        const open = LF.open === key;
        const av = LF_AV[n % LF_AV.length].split('|');
        const cls = r.cls || r.group || '—';
        const t = tot.get(String(r.agentId || r.agentName || '').toUpperCase()) || { today: 0, mtd: 0, commMtd: 0 };
        const barcode = r.serial || r.tagId || '—';
        const ch = esc(String(cls));
        return `<div class="lf-item${open ? ' open' : ''}">
          <button type="button" class="lf-row${fresh ? ' fresh' : ''}" data-lf="${esc(key)}" aria-expanded="${open}">
            <span class="lf-av" style="background:${av[0]};color:${av[1]}">${esc(lfIni(r.agentName || r.agentId))}</span>
            <span class="lf-nm"><b>${esc(r.agentName || r.agentId || '—')}</b><small>TL · ${esc(r.directAgent || !r.tlName ? 'Direct' : r.tlName)}</small></span>
            <span class="lf-cls npci-chip" data-vc="${esc(String(cls).toLowerCase().replace(/[^a-z0-9]/g, ''))}">${ch}</span>
            <span class="lf-ago">${esc(lfAgo(mins))}</span><span class="lf-chev" aria-hidden="true">${open ? '▾' : '▸'}</span>
          </button>
          ${open ? `<div class="lf-det">
            <div class="lf-kv"><div><small>Class</small><b>${ch}${r.group && r.group !== cls ? ` · ${esc(r.group)}` : ''}</b></div><div><small>Issued at</small><b>${esc(mins != null ? lfClock(mins) : (r.time || '—'))}</b></div><div><small>Barcode</small><b class="mono">${esc(barcode)}</b></div>
            <div><small>Vehicle no.</small><b>${esc(r.vrn || '—')}</b></div><div><small>Commission</small><b class="ok">₹${U.fmt(Number(r.commission) || 0)}</b></div><div><small>Type</small><b>${esc(r.type === 'REPLACEMENT' ? 'Replacement' : 'Issuance')}${r.tagType && r.tagType !== 'Other' ? ` · ${esc(r.tagType)}` : ''}</b></div></div>
            <div class="lf-tot"><div class="t1"><b>${U.fmt(t.today)}</b><small>Today</small></div><div class="t2"><b>${U.fmt(t.mtd)}</b><small>MTD</small></div><div class="t3"><b>₹${U.fmt(Math.round(t.commMtd))}</b><small>Comm. MTD</small></div><div class="t4"><b>${esc(r.agentId || '—')}</b><small>Agent ID</small></div></div>
            <div class="lf-act"><button type="button" class="btn small primary" data-lf-go="profile" data-q="${esc(r.agentName || '')}" data-id="${esc(r.agentId || '')}">Open profile</button><button type="button" class="btn small" data-lf-go="rows" data-q="${esc(r.agentName || '')}" data-id="${esc(r.agentId || '')}">Today's rows</button>${barcode !== '—' ? `<button type="button" class="btn small" data-lf-go="copy" data-bc="${esc(barcode)}">Copy barcode</button>` : ''}</div>
          </div>` : ''}
        </div>`;
      }).join('');
      LF.seen = nowSeen;
      return html;
    }
    function msHtml(t) {
      const steps = MS_STEPS(t); const next = steps.find((m) => m > t) || steps[steps.length - 1]; const prevM = [...steps].reverse().find((m) => m <= t) || 0;
      const pct = Math.max(0, Math.min(100, Math.round(((t - prevM) / Math.max(1, next - prevM)) * 100)));
      const chips = steps.slice(0, 4 + Math.max(0, steps.indexOf(next) - 3)).slice(-4).map((m) => `<span class="${t >= m ? 'done' : ''}">${U.fmt(m)}${t >= m ? ' ✓' : ''}</span>`).join('');
      return `<div class="ms-bar"><div class="ms-top"><span>Next milestone ${U.fmt(next)}</span><span>${U.fmt(t)} / ${U.fmt(next)}</span></div><div class="ms-track"><i style="width:${pct}%"></i></div><div class="ms-chips">${chips}</div></div>`;
    }
    function msCelebrate(mount, t) {
      try {
        const tk = todayK(); const hit = MS_STEPS(t).filter((m) => t >= m).pop(); if (!hit) return;
        const k = `ff_ms_${tk}_${hit}`; if (localStorage.getItem(k)) return; localStorage.setItem(k, '1');
        const el = document.createElement('div'); el.className = 'ms-strip'; el.setAttribute('role', 'status');
        el.innerHTML = `<span class="ms-cup" aria-hidden="true">🏆</span><div><b>${U.fmt(hit)} tags today!</b><small>Milestone crossed · next ${U.fmt(MS_STEPS(t).find((m) => m > t) || hit + 500)}</small></div><button type="button" class="ms-x" aria-label="Close">×</button>`;
        mount.parentNode.insertBefore(el, mount);   // beside the box, not inside: the next repaint turned the box itself into this strip and the timer removed it
        el.querySelector('.ms-x').onclick = () => el.remove();
        setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, 6500);
        if (FF.motion && FF.motion.confetti) FF.motion.confetti();
      } catch { /* optional */ }
    }
    const dLab = (d) => { try { return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); } catch { return ''; } };
    /** 🟩 v3.125.855 — today's GV vs yesterday's GV: % done / remaining, tags left, and the same-time pace. */
    function gvVsHtml(t, y, ySame) {
      if (!y) return '<small class="hs-vs dim">No GV tags yesterday to compare</small>';
      const done = Math.round((t / y) * 100), left = Math.max(0, y - t);
      const top = t >= y
        ? `<span class="hs-up">✅ Crossed yesterday's GV (${U.fmt(y)}) · +${U.fmt(t - y)} (${done}%)</span>`
        : `<span><b>${done}%</b> of yesterday's GV (${U.fmt(y)}) done · <b class="hs-left">${100 - done}% remaining</b></span><span class="hs-vs-n"><b>${U.fmt(left)}</b> more GV tags to match yesterday's GV</span>`;
      const pace = ySame != null && ySame > 0 ? (() => { const pc = Math.round(((t - ySame) / ySame) * 100); return `<div class="hs-pace">GV at this time yesterday: <b>${U.fmt(ySame)}</b> → today is <b class="${pc >= 0 ? 'hs-up' : 'hs-dn'}">${pc >= 0 ? '▲' : '▼'} ${Math.abs(pc)}%</b> ${pc >= 0 ? 'ahead of' : 'behind'} yesterday's pace</div>`; })() : '';
      return `<div class="hs-vs"><div class="hs-vs-top">${top}</div><div class="hs-vs-track"><i style="width:${Math.min(100, done)}%"></i></div><div class="hs-vs-foot"><span>Today GV <b>${U.fmt(t)}</b></span><span>Yesterday full day (GV) <b>${U.fmt(y)}</b></span></div>${pace}</div>`;
    }
    // 📊 v3.125.958 — GV today hour-wise graph: bars stacked by class (VC4 / VC20 / VC5+), count on top, yesterday line,
    //    expected rest-of-day (dashed) + Today expected total, range and class split from the last 7 days' hourly pattern.
    const HG_C = { vc4: '#3c37a6', vc20: '#fdba74', vc5: '#ea580c' };
    const hgH12 = (h) => (h % 12 === 0 ? 12 : h % 12);
    const hgLab = (h) => `${hgH12(h)}-${hgH12(h + 1)}${(h + 1) % 24 < 12 ? 'am' : 'pm'}`;
    function hgData(t, grp, tk, yk) {
      const now = new Date(), nowH = now.getHours(), nowMin = nowH * 60 + now.getMinutes();
      const H = Array.from({ length: 24 }, () => ({ n: 0, vc4: 0, vc20: 0, vc5: 0, rep: 0, ch: 0, y: 0, f: 0 }));
      let timed = 0, all = 0;
      try {
        for (const r of (G && G.masterTodayRows ? G.masterTodayRows() : [])) {
          all += 1; const m = lfMinutes(r.time); if (m == null) continue; timed += 1;
          const o = H[Math.min(23, Math.floor(m / 60))]; o.n += 1;
          if (r.group === 'VC4') o.vc4 += 1; else if (r.group === 'VC20') o.vc20 += 1; else o.vc5 += 1;
          if (r.type === 'REPLACEMENT') o.rep += 1;
          if (/chassis/i.test(r.vrnType || r.tagType || '')) o.ch += 1;
        }
      } catch { /* optional */ }
      const days = new Map();
      try {
        const f8 = new Date(TODAY()); f8.setDate(f8.getDate() - 8); const k8 = dayKey(f8);
        for (const r of (G && G.rows ? G.rows() : [])) {
          if (!r.date) continue; const k = dayKey(r.date); if (k >= tk || k < k8) continue;
          const m = lfMinutes(r.time); if (m == null) continue;
          const a = days.get(k) || new Array(24).fill(0); a[Math.min(23, Math.floor(m / 60))] += Number(r.n) || 1; days.set(k, a);
        }
      } catch { /* optional */ }
      const ya = days.get(yk); if (ya) ya.forEach((v, h) => { H[h].y = v; });
      const ratios = [], prof = new Array(24).fill(0); let profN = 0;
      days.forEach((a) => {
        const tot = a.reduce((x, y) => x + y, 0); if (tot < 20) return;
        let cum = 0; for (let h = 0; h < nowH; h++) cum += a[h]; cum += a[nowH] * ((nowMin % 60) / 60);
        a.forEach((v, h) => { prof[h] += v / tot; }); profN += 1;
        if (cum >= 3) ratios.push(tot / cum);
      });
      let exp = null;
      const fc = ui.fc && ui.fc.expected != null && ui.fc.expected >= t ? ui.fc : null;   // one forecast on the whole page (the backtested GV Master one)
      if (t > 0 && (fc || ratios.length >= 2)) {
        ratios.sort((a, b) => a - b);
        const q = (p) => { const i = (ratios.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return ratios[lo] + (ratios[hi] - ratios[lo]) * (i - lo); };
        const total = fc ? Math.round(fc.expected) : Math.max(t, Math.round(t * q(0.5)));
        const lo = Math.max(t, Math.min(total, Math.round(fc && fc.low != null ? fc.low : ratios.length ? t * q(0.2) : total))), hi = Math.max(total, Math.round(fc && fc.high != null ? fc.high : ratios.length ? t * q(0.8) : total));
        const sh = t > 0 ? { vc4: (grp.VC4 || 0) / t, vc20: (grp.VC20 || 0) / t } : { vc4: 0, vc20: 0 };
        const vc4 = Math.round(total * sh.vc4), vc20 = Math.round(total * sh.vc20);
        exp = { total, lo, hi, vc4, vc20, vc5: Math.max(0, total - vc4 - vc20), days: ratios.length, fc: !!fc };
        const rem = Math.max(0, total - t);
        if (rem && profN) {
          const w = prof.map((v, h) => (h > nowH ? v : h === nowH ? v * (1 - (nowMin % 60) / 60) : 0));
          const ws = w.reduce((a, b) => a + b, 0);
          if (ws > 0) w.forEach((v, h) => { if (h > nowH) H[h].f = Math.round((rem * v) / ws); });
        }
      }
      return { H, nowH, exp, timed, all };
    }
    function hgHtml(t, grp, tk, yk) {
      const d = hgData(t, grp, tk, yk), H = d.H;
      const max = Math.max(5, ...H.map((o) => Math.max(o.n, o.y, o.f))) * 1.15;
      const pc = (v) => `${Math.min(100, (v / max) * 100).toFixed(1)}%`;
      let peak = -1; H.forEach((o, h) => { if (o.n && (peak < 0 || o.n > H[peak].n)) peak = h; });
      const bars = H.map((o, h) => {
        const fut = h > d.nowH, pos = h < 3 ? ' l' : h > 20 ? ' r' : '';
        const num = o.n ? String(o.n) : (fut && o.f ? `~${o.f}` : '');
        const top = o.n ? o.n : (fut ? o.f : 0);
        const tip = `<span class="hg-tip${pos}"><span class="hg-tt"><b>${hgLab(h)}${h === d.nowH ? ' (now)' : ''}</b><b class="hg-tn">${fut ? `~${U.fmt(o.f)} expected` : `${U.fmt(o.n)} tags`}</b></span>${fut ? '' : `<span class="hg-tc"><span style="background:${HG_C.vc4}">VC4 <b>${o.vc4}</b></span><span style="background:${HG_C.vc20};color:#7c2d12">VC20 <b>${o.vc20}</b></span><span style="background:${HG_C.vc5}">VC5+ <b>${o.vc5}</b></span></span><span class="hg-tl">New <b>${Math.max(0, o.n - o.rep - o.ch)}</b> · Replace <b>${o.rep}</b> · Chassis <b>${o.ch}</b></span>`}<span class="hg-tl">Yesterday same hour: <b>${U.fmt(o.y)}</b></span></span>`;
        return `<div class="hg-b${h === d.nowH ? ' now' : ''}" tabindex="0" aria-label="${esc(hgLab(h))}: ${fut ? `about ${o.f} expected` : `${o.n} tags`}">
          ${fut && o.f ? `<i class="hg-f" style="height:${pc(o.f)}"></i>` : ''}
          ${o.n ? `<span class="hg-s" style="height:${pc(o.n)}"><em style="flex:${o.vc5};background:${HG_C.vc5}"></em><em style="flex:${o.vc20};background:${HG_C.vc20}"></em><em style="flex:${o.vc4};background:${HG_C.vc4}"></em></span>` : ''}
          ${o.y ? `<i class="hg-y" style="bottom:${pc(o.y)}"></i>` : ''}
          ${num ? `<b class="hg-n${fut ? ' fut' : ''}" style="bottom:${pc(top)}">${num}</b>` : ''}${tip}</div>`;
      }).join('');
      const labs = H.map((o, h) => `<span class="${h === d.nowH ? 'now' : ''}">${hgLab(h)}</span>`).join('');
      const e = d.exp;
      const expBox = e ? `<div class="hg-exp" title="${e.fc ? 'GV Master forecast: weekday pattern, recent level and today’s pace' : `From the last ${e.days} days' hourly pattern at this time of day`}"><div><small>TODAY EXPECTED</small><b>${U.fmt(e.total)} <em>range ${U.fmt(e.lo)}–${U.fmt(e.hi)}</em></b></div><i></i><div class="c"><b style="color:#1d4ed8">${U.fmt(e.vc4)}</b><span style="background:${HG_C.vc4}">VC4</span></div><div class="c"><b style="color:#f97316">${U.fmt(e.vc20)}</b><span style="background:${HG_C.vc20};color:#7c2d12">VC20</span></div><div class="c"><b style="color:#9a3412">${U.fmt(e.vc5)}</b><span style="background:${HG_C.vc5}">VC5+</span></div></div><span class="hg-k"><i class="d"></i>Expected (rest of day)</span>` : '<span class="hg-k">Expected total shows once there is enough tag-time history</span>';
      const untimed = d.all - d.timed;
      return `<div class="hg"><div class="hg-head"><div class="hg-hl"><b class="hg-ttl">⏱ Hour-wise today</b>${expBox}</div><span class="hg-leg"><i style="background:${HG_C.vc4}"></i>VC4 <i style="background:${HG_C.vc20}"></i>VC20 <i style="background:${HG_C.vc5}"></i>VC5+ <i class="ln"></i>Yday${peak >= 0 ? ` · Peak <b>${hgLab(peak)} (${H[peak].n})</b>` : ''}${untimed > 0 ? ` · <span title="Rows without a time are not in the bars">${U.fmt(untimed)} no time</span>` : ''}</span></div><div class="hg-plot">${bars}</div><div class="hg-x">${labs}</div></div>`;
    }
    function paintSummary() {
      const mount = U.$('#home-summary', root); if (!mount || !mount.isConnected || !ui.ready || !ui.sf) return;
      const rows = ui.sf.rows || [], tk = todayK();
      const yd = new Date(TODAY()); yd.setDate(yd.getDate() - 1); const yk = dayKey(yd);
      const y2 = new Date(TODAY()); y2.setDate(y2.getDate() - 2); const y2k = dayKey(y2);
      // 🟩 v3.125.855 — Today's tags = GV only, compared with yesterday's GV only (FF EIR arrives a day late, so FF+GV vs GV was wrong)
      const isGv = (r) => r.channel === 'GV Partner';
      // v3.125.1033 — only the rows this box needs: GV tags of today + yesterday, and the last 30 days of the month rows (was: every row, 10 times)
      const ydStart = new Date(yd.getFullYear(), yd.getMonth(), yd.getDate()), gvRows2 = (G && G.rows ? G.rows() : []).filter((r) => r.date && !(r.date < ydStart));
      const from30 = new Date(TODAY()); from30.setDate(from30.getDate() - 30); const from30K = dayKey(from30), rows30 = rows.filter((r) => r.key && r.key >= from30K);
      let t = 0, y = 0; const ag = new Map();
      for (const r of rows30) { if (!isGv(r)) continue; const n = Number(r.n) || 0; if (r.key === tk) t += n; else if (r.key === yk) y += n; }
      let ySame = 0, ySameOk = false;   // GV tags yesterday up to this time of day (needs a tag time)
      try { const nowMin = new Date().getHours() * 60 + new Date().getMinutes(); for (const r of gvRows2) { if (!r.date || dayKey(r.date) !== yk) continue; const m = lfMinutes(r.time); if (m == null) continue; ySameOk = true; if (m <= nowMin) ySame += Number(r.n) || 1; } } catch { /* optional */ }
      try { for (const r of gvRows2) { if (!r.date || dayKey(r.date) !== tk) continue; const nm = String(r.agentName || r.agentId || '').trim(); if (!nm) continue; const ak = String(r.agentId || nm).trim().toUpperCase(); const cur = ag.get(ak) || { nm, id: String(r.agentId || '').trim(), tl: '', v: 0 }; cur.v += Number(r.n) || 1; if (!cur.tl) cur.tl = String(r.tlName || '').trim(); ag.set(ak, cur); } } catch { /* gv optional */ }
      // 🏆 v3.125.698 — GV today and FF yesterday: top 5 direct agents + top 5 TLs (replaces the top-3 list and the stock box)
      const gvDir = new Map(), gvTl = new Map(), ffDir = new Map(), ffTl = new Map();
      const bumpTo = (map, key, o, n, prev) => { const k = String(key || '').toUpperCase(); if (!k) return; const c = map.get(k) || { ...o, v: 0, p: 0 }; if (prev) c.p += n; else c.v += n; map.set(k, c); };
      const tot = { gv: { v: 0, p: 0 }, ff: { v: 0, p: 0 } };
      const isDirectTl = (tl) => !tl || /^(direct|tl direct|—|-|null|n\/a)$/i.test(String(tl).trim());
      try {
        for (const r of gvRows2) {
          // 🟩 v3.125.869 — GV Top 5 = TODAY (live) vs yesterday; FF stays yesterday vs day before (EIR comes a day late)
          const dk = r.date ? dayKey(r.date) : ''; if (dk !== tk && dk !== yk) continue;
          const prev = dk === yk, n = Number(r.n) || 1;
          if (prev) tot.gv.p += n; else tot.gv.v += n;
          const nm = String(r.agentName || r.agentId || '').trim(); if (!nm) continue;
          const tl = String(r.tlName || '').trim(), dir = r.directAgent === true || isDirectTl(tl);
          if (dir) bumpTo(gvDir, r.agentId || nm, { nm, id: String(r.agentId || '').trim() }, n, prev);
          else bumpTo(gvTl, tl, { nm: tl, id: '' }, n, prev);
        }
      } catch { /* gv optional */ }
      // 🔢 v3.125.898 — one number everywhere: the GV top-5 header uses the same live count as Today's tags
      if (t > 0 || y > 0) { tot.gv.v = t; tot.gv.p = y; }
      try { FF.homeLive = { key: tk, gv: t, at: Date.now() }; } catch { /* optional */ }
      try {
        let ffLook = new Map();
        const exTl = new Set(((FF.config && (FF.config.excludeTls || (FF.config.features && FF.config.features.excludeTls))) || []).map((x) => String(x).trim().toLowerCase()));
        try { (FF.smartQ && FF.smartQ._rows ? FF.smartQ._rows.ffRows() : []).forEach((x) => ffLook.set(String(x.id || '').toUpperCase(), x)); } catch { ffLook = new Map(); }
        for (const r of (ui.daily || [])) {
          if ((r.key !== yk && r.key !== y2k) || r.channel === 'GV Partner') continue;
          const n = Number(r.n) || 0; if (!n) continue;
          const prev = r.key === y2k; if (prev) tot.ff.p += n; else tot.ff.v += n;
          const Lk = ffLook.get(String(r.agentId || '').toUpperCase());
          const nm = String((Lk && Lk.name) || r.agentName || r.agentId || '').trim(); if (!nm) continue;
          const tl = String(r.tlName || (Lk && Lk.tl) || '').trim();
          const dir = (Lk && Lk.direct) || isDirectTl(tl) || exTl.has(tl.toLowerCase());   // FF direct = agents under an excluded TL (e.g. APS)
          if (dir) bumpTo(ffDir, r.agentId || nm, { nm, id: String(r.agentId || '').trim() }, n, prev);
          else bumpTo(ffTl, tl, { nm: tl, id: '' }, n, prev);
        }
      } catch { /* ff optional */ }
      const top5 = (m) => [...m.values()].filter((a) => a.v > 0).sort((a, b) => b.v - a.v).slice(0, 8);
      let gvSnap = {}; try { gvSnap = (G && G.gvToday ? G.gvToday() : null) || {}; } catch { gvSnap = {}; }
      const grp = { VC4: 0, VC20: 0, 'VC5+': 0 }; for (const r of rows30) { if (r.key !== tk || !isGv(r)) continue; const g = r.group === 'VC4' ? 'VC4' : r.group === 'VC20' ? 'VC20' : 'VC5+'; grp[g] += Number(r.n) || 0; }
      // stock cover: pichhle 14 din ki roz ki rate se
      const alerts = [];
      const st = ui.stock;
      if (st) {
        const from = new Date(TODAY()); from.setDate(from.getDate() - 14); const fk = dayKey(from);
        const rate = (gv, vc4) => { let n = 0; for (const r of rows30) { if (!r.key || r.key < fk || r.key >= tk) continue; if ((r.channel === 'GV Partner') !== gv) continue; if ((r.group === 'VC4') !== vc4) continue; n += Number(r.n) || 0; } return n / 14; };
        [['FF', false, st.ff], ['GV', true, st.gv]].forEach(([nm, gv, sk]) => [['VC4', true, sk.vc4], ['Commercial', false, sk.comm]].forEach(([cn, v4, qty]) => {
          const rt = rate(gv, v4); if (rt < 1) return; const cov = qty / rt;
          if (cov < 5) alerts.push({ label: `${nm} ${cn}`, qty, cov });
        }));
        alerts.sort((a, b) => a.cov - b.cov);
      }
      ui.stockAlerts = alerts;
      try { const sk = `ff_stk_snd_${tk}`; if (alerts.length && !localStorage.getItem(sk)) { localStorage.setItem(sk, '1'); if (FF.motion && FF.motion.chime) FF.motion.chime('alert'); } } catch { /* optional */ }
      const al = alerts[0];
      const alertHtml = al ? `<div class="hs-box hs-alert"><span class="hs-k">🔴 Important alert</span><b>${esc(al.label)} stock only ${U.fmt(al.qty)}</b><small>about ${al.cov.toFixed(1)} days of cover${alerts.length > 1 ? ` · ${alerts.length - 1} more low` : ''}</small></div>` : `<div class="hs-box hs-ok"><span class="hs-k">✅ Alert</span><b>Stock is fine</b><small>No class has less than 5 days of stock</small></div>`;
      mount.innerHTML = `<div class="hs-strip">
        <div class="hs-box hs-today hs-t2"><div class="hs-t2-h"><span class="hs-k"><span class="ff-livedot" aria-hidden="true"></span>🏷️ Today’s tags · <b class="hs-gvonly">GV only</b> <em class="ff-livetag">LIVE</em></span><b class="kpi-value ff-live-b" data-kpi="${esc(`src=gv&scope=day&date=${tk}`)}" data-kpi-title="Today’s GV tags" role="button" tabindex="0" title="List of today's GV tags" style="cursor:pointer">${flipHtml(t, 'hs')}</b></div>${hgHtml(t, grp, tk, yk)}<div class="hs-t2-b"><div class="hs-today-l">${gvVsHtml(t, y, ySameOk ? ySame : null)}${msHtml(t)}<div class="hs-split hs-split5"><div class="s1"><b>${U.fmt(grp.VC4)}</b>VC4</div><div class="s2"><b>${U.fmt(grp.VC20)}</b>VC20</div><div class="s3"><b>${U.fmt(grp['VC5+'])}</b>VC5+</div><div class="s4"><b>${U.fmt(gvSnap.replacement || 0)}</b>Replace</div><div class="s5"><b>${U.fmt(gvSnap.chassis || 0)}</b>Chassis</div></div></div><div class="hs-today-r"><div class="lf-head"><span>Live activity · last 5</span><a href="#/gvDashboard">View all →</a></div><div class="lf-list">${lfHtml()}</div></div></div></div>
        ${hsTopBox('🟩 GV · today', 'gv', top5(gvDir), top5(gvTl), `Live from GV Master · today ${esc(dLab(TODAY()))} vs yesterday ${esc(dLab(yd))} (full day)`, { v: dLab(TODAY()), p: dLab(yd) }, tot.gv)}
        ${hsTopBox('🟦 FF · yesterday', 'ff', top5(ffDir), top5(ffTl), `EIR report · ${esc(dLab(yd))} vs ${esc(dLab(y2))}`, { v: dLab(yd), p: dLab(y2) }, tot.ff)}</div>`;
      msCelebrate(mount, t);
      if (!mount.__lfBound) {
        mount.__lfBound = true;
        mount.addEventListener('click', (e) => {
          const row = e.target.closest && e.target.closest('[data-lf]');
          if (row) {
            e.preventDefault(); e.stopPropagation();
            LF.open = LF.open === row.dataset.lf ? '' : row.dataset.lf;
            const box = mount.querySelector('.lf-list'); if (box) box.innerHTML = lfHtml();
            return;
          }
          const go = e.target.closest && e.target.closest('[data-lf-go]'); if (!go) return;
          e.preventDefault(); e.stopPropagation();
          const k = go.dataset.lfGo;
          if (k === 'copy') { try { navigator.clipboard.writeText(go.dataset.bc || ''); if (U.toast) U.toast('Barcode copied'); } catch { /* clipboard optional */ } return; }
          if (k === 'profile') { try { FF.app.navigate('masterSearch', { q: go.dataset.q || '', id: go.dataset.id || '', ch: 'gv' }); } catch { location.hash = '#/masterSearch'; } return; }
          if (k === 'rows') {
            const spec = `src=gv&scope=day&date=${todayK()}&agent=${encodeURIComponent(go.dataset.q || '')}${go.dataset.id ? `&agentId=${encodeURIComponent(go.dataset.id)}` : ''}`;
            const tmp = document.createElement('div'); tmp.setAttribute('data-kpi', spec); tmp.setAttribute('data-kpi-title', `${go.dataset.q || 'Agent'} · today`); tmp.hidden = true; mount.appendChild(tmp); tmp.click(); tmp.remove();
          }
        });
      }
      if (!mount.__hsAgBound) {
        mount.__hsAgBound = true;
        const openAg = (e) => {
          const el = e.target.closest && e.target.closest('.hs-ag-open'); if (!el) return;
          if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          try { FF.app.navigate('masterSearch', { q: el.dataset.hsQ || '', id: el.dataset.hsId || '', ch: el.dataset.hsCh || 'gv', ...(el.dataset.hsK === 'tl' ? { k: 'tl' } : {}) }); } catch { location.hash = '#/masterSearch'; }
        };
        mount.addEventListener('click', openAg); mount.addEventListener('keydown', openAg);
      }
      try { // 🎉 aaj ka record (pichhle 30 din ka best) — din me ek baar confetti
        let best = 0; const per = new Map(); const f30 = new Date(TODAY()); f30.setDate(f30.getDate() - 30); const k30 = dayKey(f30);
        for (const r of rows30) { if (r.key && r.key < tk && r.key >= k30) per.set(r.key, (per.get(r.key) || 0) + (Number(r.n) || 0)); }
        per.forEach((v) => { if (v > best) best = v; });
        if (best > 50 && t > best) { const rk = `ff_rec_${tk}`; mount.querySelector('.hs-strip').insertAdjacentHTML('afterbegin', `<div class="hs-box hs-rec"><span class="hs-k">🎉 Record!</span><b>Best day so far</b><small>Previous 30-day best was ${U.fmt(best)}</small></div>`); if (!localStorage.getItem(rk)) { localStorage.setItem(rk, '1'); if (FF.motion && FF.motion.confetti) FF.motion.confetti(); if (FF.motion.chime) FF.motion.chime('win'); } }
      } catch { /* optional */ }
      const badge = U.$('#hm-stock-badge', root);
      if (badge) { badge.hidden = !alerts.length; badge.textContent = alerts.length ? `🔴 ${alerts.length} low` : ''; }
      try {
        if (alerts.length && typeof Notification !== 'undefined' && Notification.permission === 'granted' && FF.auth.can('refresh')) {
          const nk = `ff_stk_alert_${tk}`; if (!localStorage.getItem(nk)) { localStorage.setItem(nk, '1'); new Notification('⚠️ Stock low', { body: alerts.slice(0, 3).map((a) => `${a.label}: ${U.fmt(a.qty)} (${a.cov.toFixed(1)} days)`).join('\n') }); }
        }
      } catch { /* notification optional */ }
    }
    function paintMonth() {
      try { paintSummary(); } catch { /* summary optional */ }
      if (!monthMount || !monthMount.isConnected || !ui.ready) return;
      // 📅 Month KPI cards = sirf EIR (GV = master ID 5845036 wali rows). GV Master / live rows card me plus nahi hote (double count).
      const eir = ui.daily || [];
      if (!ui.eirSf || ui.eirSf.rows !== eir || ui.eirSf.n !== eir.length) ui.eirSf = { rows: eir, n: eir.length, ff: eir.filter((r) => r.channel !== 'GV Partner'), gv: eir.filter((r) => r.channel === 'GV Partner') };
      const eirSf = ui.eirSf;
      if (ui.wrong === undefined && !ui.wrongReq) {
        ui.wrongReq = true;
        const cx = ui.ctx, day = Math.max(1, cx.observedDay);
        Promise.all([M.loadWrongVrn(cx.curKey, day), M.loadWrongVrn(cx.prevKey, Math.min(day, U.daysInMonth(cx.prevKey)))])
          .then(([cur, last]) => { ui.wrong = cur ? { cur, last } : null; }).catch(() => { ui.wrong = null; }).then(() => paintMonth());
      }
      monthMount.innerHTML = monthKpiHtml(ui.ctx, eirSf, { liveToday: false }, M.summary(eir, ui.ctx.curKey), eir, ui.wrong === undefined ? 'loading' : ui.wrong);
      paintKyc();
    }
    // 🪪 FASTag KYC ratio — EIR CUSTOMER_FULL_KYC (TRUE = full KYC, FALSE = not KYC). Ek class-wise card + do overall ratio cards.
    const kycData = { req: false, ready: false, rows: [], error: null };
    function kycLoad() {
      if (kycData.req) return;
      kycData.req = true;
      M.loadKycMonthly({}).then((rows) => { kycData.rows = rows || []; }).catch((err) => { kycData.error = (err && err.message) || 'load failed'; })
        .then(() => { kycData.ready = true; paintKyc(); });
    }
    function paintKyc() {
      const kycMount = U.$('#home-kyc', root);
      if (!kycMount || !kycMount.isConnected || !ui.ready) return;
      kycLoad();
      if (!kycData.ready) { kycMount.innerHTML = ''; return; }
      if (kycData.error) { kycMount.innerHTML = `<div class="kpi hm-kyc-cls g4"><div class="kpi-top"><span class="kpi-title">🪪 FASTag KYC ratio</span></div><div class="kpi-foot">KYC data did not load: ${esc(kycData.error)}</div></div>`; return; }
      const cx = ui.ctx, cur = cx.curKey, last = cx.prevKey;
      const pct = (p) => (p === null ? '—' : `${p.toFixed(1)}%`);
      const pick = (ym, grp) => (r) => r.ym === ym && (!grp || r.group === grp);
      const lbl = { cur: U.labelYM(cur, true), last: U.labelYM(last, true) };
      // v3.125.22 — class-wise Total · KYC · % (last + current month), poora card clickable → KYC detail.
      const pend = M.kycRatio(kycData.rows, pick(cur));
      const clsCard = `<div class="kpi g4 hm-kyc-cls" data-kpi-self="1" data-kyc-open="1" role="button" tabindex="0" data-kpi-title="FASTag KYC ratio" title="Click → KYC detail (class · channel · agent / TL)"><div class="kpi-top"><span class="kpi-title">🪪 FASTag KYC · class-wise</span><span class="kpi-icon">🪪</span></div>${M.kycClassHtml(kycData.rows, cur, last)}<div class="kpi-foot">Total = KYC checked (Full + Not)${pend.pending ? ` · ${esc(lbl.cur)} blank ${U.fmt(pend.pending)}` : ''} · click for details</div></div>`;
      kycMount.innerHTML = clsCard;
    }
    root.addEventListener('click', (ev) => {
      const c = ev.target.closest && ev.target.closest('[data-kyc-open]');
      if (!c) return;
      ev.preventDefault(); ev.stopPropagation();
      if (FF.kycDetail) FF.kycDetail.open({ title: 'FASTag KYC ratio · all agents' });
    });
    function paintTargetAchievement() {
      if (!targetAchievementMount || !targetAchievementMount.isConnected) return;
      const targets = ((FF.auth.settings && FF.auth.settings.targets) || []).filter((t) => t && t.ym === currentTargetYm && classTargetsConfigured(t) && ((targetSource(t) === 'ff' && canFf) || (targetSource(t) === 'gv' && canGv)));
      if (!targets.length) { targetAchievementMount.innerHTML = targetAchievementHtml({ configured: false }, currentTargetYm); return; }
      if (!targetAchievementData.ready) { targetAchievementMount.innerHTML = U.spinner('Calculating issuance against the saved class-wise targets…'); return; }
      if (targetAchievementData.error) { targetAchievementMount.innerHTML = card('🎯 Target Achievement · VC4 / VC20 / VC5+', `<div class="hm-target-empty">Class-wise issuance could not be loaded: ${esc(targetAchievementData.error)}<br><a class="btn small" href="#/targets">Check targets</a></div>`, ''); return; }
      const summary = targetAchievementSummary(targets, currentTargetYm, targetAchievementData.ffRows, targetAchievementData.gvRows, [canFf ? 'ff' : '', canGv ? 'gv' : ''].filter(Boolean));
      targetAchievementMount.innerHTML = targetAchievementHtml(summary, currentTargetYm);
    }
    let lastStockPulse = null; // stock total ek baar aane ke baad repaints (live/master paintAll) me bana rahe
    function paintPulse(stock) {
      if (stock) lastStockPulse = stock;
      if (!pulseMount || !pulseMount.isConnected || !ui.ready) return;
      pulseMount.innerHTML = managementPulseHtml(ui.ctx, ui.sf, liveState, lastStockPulse);
    }
    function paintCharts() {
      if (!chartMount || !chartMount.isConnected || !ui.ready) return;
      const allowedChannels = [canFf ? 'ff' : '', canGv ? 'gv' : ''].filter(Boolean);
      const explorer = explorerHtml(ui.sf.rows, allowedChannels);
      chartMount.innerHTML = explorer;
      C.mount(chartMount);
      paintOverview();
    }
    let ovTries = 0, ovLoading = false;
    function ovEnsure() {
      if (ovLoading) return; ovLoading = true;
      const again = () => setTimeout(paintOverview, 300);
      setTimeout(() => { // pehle Home ke main cards/charts load hone do, phir agents data (site halki rahe)
      try { const P = FF.pages && FF.pages.performance; if (P && P.ensureLoaded) Promise.resolve(P.ensureLoaded({ light: true })).then(again, again); } catch { /* optional */ }
      try { if (FF.gv && FF.gv.need) Promise.resolve(FF.gv.need('report', { only: true })).then(again, again); } catch { /* optional */ }
      }, (FF.lazy && FF.lazy.deviceProfile && (FF.lazy.deviceProfile().coarse || FF.lazy.deviceProfile().lowEnd)) ? 20000 : 8000);
    }
    function paintOverview() {
      const ov = U.$('#home-overview', root);
      if (!ov || !ov.isConnected || !ui.ready) return;
      ovEnsure();
      let stats = '', charts = '';
      try { T10.daily = ui.daily || (ui.sf && ui.sf.rows) || null; stats = overviewStats(ui); charts = monthCharts(ui.ctx, ui.sf, ui.sc, ui.sf.rows, { weekdayBars: ui.wdBars }); } catch (e) { stats = ''; charts = `<p class="dim small">Overview: ${esc(e && e.message || 'data')}</p>`; }
      let pn = { html: '', ready: true };
      try { pn = overviewPanels(ovTries >= 5); } catch { pn = { html: '', ready: true }; }
      const sh = U.$('#home-stats', root); if (sh) sh.innerHTML = stats;
      ov.innerHTML = `<div class="mh-charts">${charts}</div>${pn.html}`;
      C.mount(ov);
      if (!pn.ready && ovTries++ < 12) setTimeout(paintOverview, 6000); // agents data baad me aata hai
    }
    root.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-mh-sq]'); if (b && FF.smartQ) { ev.preventDefault(); FF.smartQ.open(b.dataset.mhSq, 'all'); } });
    function bindExplorerEvents() {
      if (!chartMount || chartMount.__homeExplorerBound) return;
      chartMount.__homeExplorerBound = true;
      chartMount.addEventListener('click', (event) => {
        const filterButton = event.target.closest('[data-home-exp-filter]');
        if (filterButton) {
          const [dim, value] = filterButton.dataset.homeExpFilter.split(':');
          if (!Object.prototype.hasOwnProperty.call(EXPLORER_FILTERS, dim)) return;
          const choices = dim === 'channels' ? ['ff', 'gv'] : EXPLORER_FILTERS[dim].map(([v]) => v);
          if (value === 'all') explorerFilters[dim].clear();
          else if (choices.includes(value)) {
            if (explorerFilters[dim].has(value)) explorerFilters[dim].delete(value);
            else explorerFilters[dim].add(value);
          }
          saveExplorerFilters(); paintCharts(); return;
        }
        const preset = event.target.closest('[data-home-exp-range]');
        if (preset) {
          Object.assign(explorerFilters, explorerRangePreset(preset.dataset.homeExpRange));
          saveExplorerFilters(); paintCharts(); return;
        }
        if (event.target.closest('[data-home-exp-reset]')) {
          resetExplorerFilters(); saveExplorerFilters(); paintCharts();
        }
      });
      chartMount.addEventListener('change', (event) => {
        const input = event.target.closest('[data-home-exp-date]');
        if (!input) return;
        const fromInput = U.$('#home-exp-from', chartMount), toInput = U.$('#home-exp-to', chartMount);
        const from = validExplorerDate(fromInput && fromInput.value), to = validExplorerDate(toInput && toInput.value);
        if (from && to && from > to) {
          U.toast('Select the From date before the To date', 'warn');
          if (fromInput) fromInput.value = explorerFilters.from;
          if (toInput) toInput.value = explorerFilters.to;
          return;
        }
        explorerFilters.from = from; explorerFilters.to = to;
        saveExplorerFilters(); paintCharts();
      });
    }
    bindExplorerEvents();
    function paintAll() { paintLive(); paintMonth(); paintTargetAchievement(); paintPulse(); paintCharts(); }
    targetAchievementDataP.then((result) => {
      if (result) targetAchievementData = { ready: true, ...result };
      paintTargetAchievement();
    }).catch((err) => {
      targetAchievementData = { ready: true, ffRows: [], gvRows: [], error: err && err.message || 'Class-wise target data unavailable' };
      paintTargetAchievement();
    });

    // 🟢 First visible live source: only GV Master + today, no FF/history wait.
    paintLive();
    // 🔁 GV live feed auto-retry: a failed / empty / old-class-map feed is fetched again (2s · 4s · 8s · 15s · 30s ·
    // then every 60s) until it paints, instead of staying on "live data is coming in…" forever.
    const LIVE_RETRY = [2000, 4000, 8000, 15000, 30000, 60000];
    let liveTry = 0, liveTimer = null;
    const liveDone = () => !!liveFromFeed || (liveState.source === 'master' && !liveState.error);
    function retryLive(reason) {
      clearTimeout(liveTimer);
      if (!root.isConnected || liveDone()) return;
      const wait = LIVE_RETRY[Math.min(liveTry, LIVE_RETRY.length - 1)]; liveTry++;
      liveState = { ...liveState, error: `${reason || 'GV today live feed unavailable'} — auto-retry in ${Math.round(wait / 1000)}s (attempt ${liveTry})` };
      paintLive();
      liveTimer = setTimeout(() => {
        if (!root.isConnected || liveDone()) return;
        if (document.hidden) { liveTry--; retryLive(reason); return; }
        FF.data.gvToday({ nocache: true })
          .catch((err) => ({ requestError: err && err.message ? err.message : 'GV today feed request failed' }))
          .then(handleQuick)
          .catch((err) => retryLive(err && err.message));
      }, wait);
      if (liveTimer && typeof liveTimer.unref === 'function') liveTimer.unref();
    }
    function handleQuick(quick, refreshing = false) {
      if (!root.isConnected) return;
      if (!quick || !quick.gv) { retryLive(quick && (quick.requestError || quick.error)); return; }
      // An older initial/stale feed must not replace the complete Master snapshot.
      // Scheduled fresh responses, however, must keep updating after Master has loaded.
      if (liveState.source === 'master' && (quick.gv.stale || (!refreshing && Number(quick.gv.total) < liveState.total))) return;
      // A service worker / config race may briefly give a snapshot from another CCH map. Retry twice;
      // after that paint it anyway (totals are right) — the GV Master snapshot below re-splits classes.
      // 🛡️ v3.125.732 — today's count never goes down. After a server restart the feed briefly answers 0 / a partial count:
      //    keep the last good number on screen and retry instead of flashing 0.
      { const nT = Number(quick.gv.total) || 0, have = Number(liveState.total) || 0;
        if (have > 0 && nT < have * 0.95 && liveDropSkips < 6) { liveDropSkips++; liveState = { ...liveState, stale: true }; retryLive('GV live is catching up after a server restart'); return; }
        liveDropSkips = 0; }
      if (!feedMatchesCurrentClassMap(quick.gv) && liveTry < 2) { retryLive('GV class mapping is updating'); return; }
      liveFromFeed = { ...quick.gv, cached: !!(quick.gv.cached || quick.cached), stale: !!quick.gv.stale };
      feedLiveRows = liveRowsFromFeed(liveFromFeed);
      liveRows = feedLiveRows || [];
      liveSourceReady = true;
      liveState = {
        ...liveState,
        total: Number(liveFromFeed.total) || 0,
        vc4: Number(liveFromFeed.vc4) || 0,
        vc20: Number(liveFromFeed.vc20) || 0,
        vc5p: Number(liveFromFeed.vc5p) || 0,
        replacement: Number(liveFromFeed.replacement) || 0,
        chassis: Number(liveFromFeed.chassis) || 0,
        wrongVrn: Number(liveFromFeed.wrongVrn) || 0,
        replacementBy: liveFromFeed.replacementBy || null, chassisBy: liveFromFeed.chassisBy || null, wrongVrnBy: liveFromFeed.wrongVrnBy || null,
        expected: liveFromFeed.expected != null
          ? liveFromFeed.expected
          : expectedFromWeekdaySeries(liveFromFeed.series, todayK()),
        cached: !!liveFromFeed.cached,
        stale: !!liveFromFeed.stale,
        error: '',
        source: 'feed', liveToday: true, highest: (liveState && liveState.highest) || null   // keep the class-wise highest once GV Master gave it
      };
      liveSaveLast(liveState);
      paintLive();
      if (ui.ready) {
        const st2 = streams(ui.sf.rows, liveRows, true);
        ui.sf = { rows: st2.rows, ff: st2.ff, gv: st2.gv }; homeRows = { rows: st2.rows, at: Date.now(), get ctx() { return ui.ctx; } };
        ui.sc = M.summary(st2.rows, ui.ctx.curKey);
        ui.liveToday = true;
        paintMonth();
        paintCharts();
      }
    }
    liveP.then(handleQuick).catch((err) => retryLive(err && err.message ? err.message : 'GV today feed failed'));
    // Live numbers keep refreshing while Home is open (every 60s, visible tab only).
    let liveLast = Date.now(), liveRefreshing = false;
    const syncTodayDetails = () => FF.gv && FF.gv.syncApiToday ? FF.gv.syncApiToday() : Promise.resolve(false);
    const liveRefresh = setInterval(() => {
      if (!root.isConnected) { clearInterval(liveRefresh); clearTimeout(liveTimer); return; }
      if (document.hidden || !canGv || liveRefreshing) return;
      // ⏱ Settings → GV live refresh (1 / 2 / 5 / 10 / 15 / 30 min, default 1 min)
      const gap = ([60, 120, 300, 600, 900, 1800].includes(Number(FF.config && FF.config.gvLiveEverySec)) ? Number(FF.config.gvLiveEverySec) : 60) * 1000;
      if (Date.now() - liveLast < gap - 1000) return;
      liveLast = Date.now();
      liveRefreshing = true;
      Promise.allSettled([
        FF.data.gvToday().then((q) => { if (q && q.gv && feedMatchesCurrentClassMap(q.gv)) handleQuick(q, true); }),
        syncTodayDetails()
      ]).then(() => { if (root.isConnected) applyMasterSnapshot(true); })
        .catch(() => {})
        .finally(() => { liveRefreshing = false; });
    }, 15000);
    if (FF.gv && FF.gv.syncApiToday) setTimeout(() => {
      if (root.isConnected) syncTodayDetails().then((changed) => { if (changed && root.isConnected) applyMasterSnapshot(true); }).catch(() => {});
    }, 1500);
    if (liveRefresh && typeof liveRefresh.unref === 'function') liveRefresh.unref();

    // 30-day history is background only — it supplies Expected Today / same-weekday bars and
    // must never delay the initial GV live card.
    feedP.then(applyHistoryFeed).catch(() => {});

    // GV Master load hone par usi snapshot se aaj ka poora detail (replacement/chassis/agent-wise)
    function applyMasterSnapshot(ok) {
      if (!root.isConnected) return;
      const masterError = (G.error && G.error('master')) || '';
      if (!ok || masterError || !G.gvToday) {
        if (!liveFromFeed && canGv) liveState = { ...liveState, error: masterError || 'GV Master sheet load failed.' };
        paintLive();
        return;
      }
      const snap = G.gvToday();
      if (!snap || !snap.loaded) {
        if (!liveFromFeed && canGv) liveState = { ...liveState, error: 'The GV Master snapshot did not load.' };
        paintLive();
        return;
      }
      // Incomplete client snapshot ko server ke full live total par prefer na karo.
      // Server class totals interim month rows ke liye kaam karte hain; full Master replaces them here.
      const feedTotal = liveFromFeed ? Number(liveFromFeed.total) || 0 : 0;
      const useSnap = snap.total >= feedTotal || !liveFromFeed;
      liveRows = useSnap ? (snap.rows || []) : (feedLiveRows || []);
      liveSourceReady = true;
      liveState = useSnap ? {
        ...liveState,
        total: snap.total, vc4: snap.vc4, vc20: snap.vc20, vc5p: snap.vc5p,
        replacement: snap.replacement, chassis: snap.chassis, wrongVrn: snap.wrongVrn || 0,
        replacementBy: snap.replacementBy, chassisBy: snap.chassisBy, wrongVrnBy: snap.wrongVrnBy, highest: gvTodayHighest(snap.rows),
        error: '', stale: false, source: 'master', liveToday: true
      } : { ...liveState, error: '', liveToday: true, highest: (snap.rows && snap.rows.length ? gvTodayHighest(snap.rows) : liveState.highest) || null };   // ✅ v3.125.898 — fill Today Highest Issued even when the quick feed total is ahead
      if (useSnap) liveSaveLast(liveState);
      if (ui.ready) {
        // Rebase on the current stream: refreshes must not reuse the initial render snapshot.
        const st2 = streams(ui.sf.rows, liveRows, liveSourceReady);
        ui.sf = { rows: st2.rows, ff: st2.ff, gv: st2.gv }; homeRows = { rows: st2.rows, at: Date.now(), get ctx() { return ui.ctx; } };
        ui.sc = M.summary(st2.rows, ui.ctx.curKey);
        ui.liveToday = st2.gvLiveAdded;
        paintAll();
      } else paintLive();
    }
    gvMasterP.then(applyMasterSnapshot).catch((err) => {
      if (!root.isConnected) return;
      if (!liveFromFeed && canGv) liveState = { ...liveState, error: err && err.message ? err.message : 'GV Master load failed.' };
      paintLive();
    });

    // v3.125.506 — har bhaari paint alag task me: pehla card turant dikhe, click par poora ~0.2 s ek saath screen na ruke.
    const brk = () => new Promise((r) => setTimeout(r, 0));
    const stageT = (name, fn) => { const t0 = performance.now(); try { fn(); } finally { try { (window.__homeStages = window.__homeStages || []).push([name, Math.round(performance.now() - t0)]); } catch { /* diag only */ } } };
    // ⚡ Home reveal on the FAST path: GV live + hero + Today's work / Smart Notification Center
    //    show instantly on refresh/open. The heavy 30-day history (dailyP) and stock patch in below —
    //    the whole dashboard is never held behind the slow history (pehle dailyP pe reveal rukta tha,
    //    isliye refresh par poora Home dikhne me dheer der lagti thi / sections khaali reh jaate the).
    let sf = null;
    let dailyReadyResolve;
    const dailyReady = new Promise((resolve) => { dailyReadyResolve = resolve; });
    // ⚡ v3.125.753 — don't hold the page for the slower of the two: show Home as soon as EITHER live source answers
    //   (or after 1.2 s at most); the other one patches its cards in when it arrives.
    Promise.race([Promise.any([liveP, feedP]).catch(() => null), new Promise((r) => setTimeout(r, 1200))]).then(() => { if (root.isConnected) homeReveal(); }).catch(() => {});
    Promise.allSettled([liveP, feedP]).then(() => { if (root.isConnected) homeReveal(); }).catch(() => {});
    // History-dependent sections (month KPIs · charts · expected-today · summary) paint when the
    //    30-day history resolves — after the fast reveal, so they patch in without blocking the page.
    (async () => {
      try {
        const daily = await dailyP;
        if (!root.isConnected) { dailyReadyResolve(); return; }
        const st = streams(daily || [], liveRows, liveSourceReady);
        const ctx = monthContext(st.rows);
        sf = { rows: st.rows, ff: st.ff, gv: st.gv };
        const sc = M.summary(st.rows, ctx.curKey);
        ui.ready = true; ui.daily = M.eirOnlyDaily(daily || []); ui.sf = sf; homeRows = { rows: sf.rows, at: Date.now(), get ctx() { return ui.ctx; } }; ui.ctx = ctx; ui.sc = sc; ui.liveToday = st.gvLiveAdded;
        await brk(); if (!root.isConnected) { dailyReadyResolve(); return; }
        // v3.125.659 — an empty EIR history (server restarting / Google still answering) must never be painted as "0": keep the cards as they are, show a note, retry automatically
        if (!Array.isArray(daily) || !daily.length) {
          if (!root.querySelector('.hm-daily-wait')) root.insertAdjacentHTML('afterbegin', '<div class="card hm-daily-wait"><div class="card-body"><b>⏳ EIR data is loading…</b> <span class="dim small">Month cards will appear as soon as the sheet answers. Retrying automatically.</span></div></div>');
          const tries = (ui.dailyTries = (ui.dailyTries || 0) + 1);
          if (tries <= 8) { clearTimeout(ui.dailyTimer); ui.dailyTimer = setTimeout(() => { if (root.isConnected) { try { if (FF.store && FF.store.retryNow) FF.store.retryNow(); } catch { /* optional */ } try { (FF.app.softRender || FF.app.renderCurrent)(); } catch { /* optional */ } } }, Math.min(45e3, 8e3 * tries)); }
          return;
        }
        ui.dailyTries = 0; { const w = root.querySelector('.hm-daily-wait'); if (w) w.remove(); }
        stageT('paintMonth', paintMonth);
        await brk(); if (!root.isConnected) return;
        stageT('paintLive', paintLive);   // Expected Today ab EIR weekdays se
        await brk(); if (!root.isConnected) return;
        stageT('paintTargetAchievement', paintTargetAchievement);
        await brk(); if (!root.isConnected) return;
        stageT('paintPulse', () => paintPulse());
        await brk(); if (!root.isConnected) return;
        stageT('paintCharts', paintCharts);
        await brk(); if (!root.isConnected) return;
        homeReveal();   // history ready → month/charts bhar chuke (reveal idempotent hai)
      } catch { /* history optional — fast reveal ke baad patch hota rehta hai */ } finally { dailyReadyResolve(); }
    })();
    async function paintHolders() {
      const row = (r, i, ch) => `<div class="hm-toprow"><span class="rank${i < 3 ? ' medal m' + (i + 1) : ''}">${i < 3 ? '🥇🥈🥉'.slice(i * 2, i * 2 + 2) : i + 1}</span><b>${esc(r.name)}</b><span class="tag ${ch}">${ch.toUpperCase()}</span><strong>${U.fmt(r.n)}</strong></div>`;
      const put = (ch, list) => { const box = stockMount && stockMount.querySelector(`[data-hm-hold="${ch}"]`); if (!box || !list) return; const h = stockHolders(list); box.innerHTML = h.rows.length ? `<div class="hm-toplist">${h.rows.map((r, i) => row(r, i, ch)).join('')}</div>${h.free ? `<p class="dim small hm-free">${U.fmt(h.free)} tags are not assigned to anybody in the sheet</p>` : ''}` : '<p class="dim small">The sheet has no holder names.</p>'; };
      if (canFf) S.need('stockAgents', { only: true }).then((l) => put('ff', l)).catch(() => {});
      if (canGv) G.need('stockAgent', { only: true }).then((l) => put('gv', (l || []).map((r) => ({ ...r, tlName: r.tlName, agentName: r.agentName })))).catch(() => {});
    }
    // ---- 📦 Stock (FF = StockDataa · GV = Tag Assignment) ----------------------------------------
    (async () => {
      try {
        const [stockR, gvStockR] = await Promise.all([stockP, gvStockP]);
        await dailyReady;   // stock "cover din" ke liye issuance rate (sf) chahiye — daily se milne par paint
        if (!root.isConnected || !stockMount) { homeReveal(); return; }
        const ffStockRows = stockR ? (F() ? F().stock(stockR, { src: 'ff' }) : stockR) : [];
        const ffStock = {
          total: sumN(ffStockRows),
          vc4: sumN(ffStockRows.filter((r) => r.group === 'VC4')),
          comm: sumN(ffStockRows.filter((r) => r.group !== 'VC4')),
          byCls: clsTotals(ffStockRows),
          rows: (() => {
            return [];   // filled by paintHolders
          })()
        };
        const gvStockRows = gvStockR || [];
        const gvStock = {
          total: sumN(gvStockRows),
          vc4: sumN(gvStockRows.filter((r) => r.group === 'VC4')),
          comm: sumN(gvStockRows.filter((r) => r.group !== 'VC4')),
          byCls: clsTotals(gvStockRows),
          rows: []
        };
        // A failed / half-loaded stock sheet must never be painted as "0" (that also made Dispatch Priority look wrong).
        const stockBad = (canFf && (!stockR || !(ffStock.total > 0))) || (canGv && (!gvStockR || !(gvStock.total > 0)));
        if (stockBad) {
          stageT('stockHtml', () => {
            stockMount.innerHTML = `<div class="card hm-stock-wait"><div class="card-body"><b>⏳ Stock data is loading…</b> <span class="dim small">The stock sheet did not answer yet. Retrying automatically.</span> <button type="button" class="btn small" data-hm-stock-retry>Retry now</button></div></div>`;
            const go = () => { try { if (FF.store && FF.store.retryNow) FF.store.retryNow(); } catch { /* optional */ } try { (FF.app.softRender || FF.app.renderCurrent)(); } catch { /* optional */ } };
            const btn = stockMount.querySelector('[data-hm-stock-retry]'); if (btn) btn.onclick = go;
            const tries = (ui.stockTries = (ui.stockTries || 0) + 1);
            if (tries <= 6) { clearTimeout(ui.stockTimer); ui.stockTimer = setTimeout(() => { if (root.isConnected) go(); }, Math.min(45e3, 6e3 * tries)); }
          });
          ui.stock = null; await brk(); if (!root.isConnected) return;
        } else {
          ui.stockTries = 0;
          stageT('stockHtml', () => { stockMount.innerHTML = stockHtml(ffStock, gvStock, sf || { ff: [], gv: [] }); });
          ui.stock = { ff: ffStock, gv: gvStock }; await brk(); if (!root.isConnected) return;
          paintHolders();
        }
        stageT('paintSummary', () => { try { paintSummary(); } catch { /* optional */ } });
        await brk(); if (!root.isConnected) return;
        stageT('mountGvOnly+OffDisp', () => { mountGvOnly(stockMount); mountOffDisp(stockMount); mountSplit(stockMount); });
        await brk(); if (!root.isConnected) return;
        stageT('paintPulse2', () => paintPulse({ total: ffStock.total + gvStock.total }));
        homeReveal();
      } catch { /* stock optional — patch-in */ }
    })();
    // GV agent-wise stock (agar permission/load ho to) — top holders
    const gvStockAgentP = canGv ? G.need('stockAgent', { only: true }).catch(() => null) : Promise.resolve(null);
    gvStockAgentP.then((rows) => {
      if (!rows || !stockMount.isConnected) return;
      const top = [...rows].sort((a, b) => (b.n || 0) - (a.n || 0)).slice(0, 5).map((r) => ({ name: r.agentName || r.agentId || '—', n: r.n }));
      const host = stockMount.querySelectorAll('.hm-toplist')[1];
      if (host && top.length) host.innerHTML = top.map((r, i) => `<div class="hm-toprow"><span class="rank${i < 3 ? ' medal m' + (i + 1) : ''}">${i < 3 ? '🥇🥈🥉'.slice(i * 2, i * 2 + 2) : i + 1}</span><b>${esc(r.name)}</b><span class="tag gv">GV</span><strong>${U.fmt(r.n)}</strong></div>`).join('');
    }).catch(() => {});

    const morningBtn = U.$('#home-morning-card', root);
    // 📲 Morning card module first paint ke baad load hota hai — click par load karke bana do.
    if (morningBtn) morningBtn.addEventListener('click', () => {
      if (FF.morningCard) { FF.morningCard.generate(root); return; }
      if (FF.lazy && FF.lazy.shellNeed) FF.lazy.shellNeed(['morningCard']).then(() => { if (FF.morningCard) FF.morningCard.generate(root); });
    });

    // Sync pill — chhota live status
    const syncPoll = setInterval(() => {
      const el = U.$('#home-sync', root);
      const loaded = U.$('#home-loaded', root);
      if (!root.isConnected) { clearInterval(syncPoll); return; }
      if (document.hidden) return;   // background tab me DOM update bekaar
      if (loaded) loaded.textContent = U.timeLabel(S.loadedAt || G.loadedAt || Date.now());
      if (!el) return;
      if (FF.preloader && FF.preloader.done) { el.textContent = 'All sheets ready ✓'; el.className = 'sync-fast'; }
      else if (FF.preloader && FF.preloader.running) { const p = FF.preloader.state.progress; el.textContent = `Preloading ${p.loaded}/${p.total}…`; }
      else if (FF.preloader && FF.preloader.state.errors.length) { el.textContent = 'Some sheets unavailable · retry ↻'; }
      else el.textContent = 'Background sync…';
    }, 4000);
    // 🧹 v3.60 — poore <body> par subtree MutationObserver hata diya. App har second DOM mutate karti
    // hai (toasts, polls, tables), isliye ye observer har mutation par `document.body.contains(root)`
    // chalata tha = scroll/paint ke waqt lagatar main-thread kaam (scroll leg ka ek bada karan).
    // Interval ke andar `root.isConnected` check hi kaafi hai — kaam wahi, cost zero.

    // ⚡ v3.73 — boot gate (client request): "Opening your workspace" animation ke andar Home ka
    // CORE data (GV live · today feed · stock · GV master) ready ho, phir splash hat jaye. Baaki
    // sections (30-din history · month KPIs · charts · target achievement) fast reveal ke baad
    // background me apne aap bharte hain — splash inki intezaar nahi karta (pehle sabke liye rukta
    // tha, to slow history par splash 3.9s safety cap tak khaali/semi-loaded Home dikhta tha).
    // Yahan sirf core promises ke settle hone ka intezaar hai (1.8s soft cap — uske baad bhi
    // background paint chalta rehta hai, par renderCurrent block nahi rehta).
    if (renderCtx && renderCtx.bootGate) {
      // Splash closes on the CORE visible data (GV live · today feed · stock · GV master). The
      // heavy 30-day history (dailyP) and target achievement patch in after — never hold the splash
      // behind the slow history (waise splash 3.9s safety cap par khaali/semi-loaded Home dikhta tha).
      const pending = [liveP, feedP, stockP, gvStockP, gvMasterP];
      await Promise.race([
        Promise.allSettled(pending),
        new Promise((resolve) => setTimeout(resolve, 1800))
      ]);
    }
  }

  FF.pages.home = {
    title: 'Home', render, monthKpiHtml, monthRows: () => homeRows, streams, eirWeekdays, liveRowsFromFeed, targetAchievementSummary, targetAchievementHtml,
    explorer: {
      state: explorerFilters, filterRows: filterExplorerRows, totals: explorerTotals, daily: explorerDaily, html: explorerHtml,
      dateKey: explorerDateKey, rangePreset: explorerRangePreset, reset: resetExplorerFilters,
      loadFilters: loadExplorerFilters, saveFilters: saveExplorerFilters
    }
  };
})(window.FF);
