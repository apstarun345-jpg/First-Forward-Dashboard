/* 📦 AI Business Analyst → "Stock vs Issuance" tab (v3.125.943)
   Kiske paas stock zyada hai par us hisaab se issuance nahi — agents aur TLs alag, GV aur FF alag, class-wise.
   Data: FF stock = StockDataa (agent × class) · FF issuance = EIR (master ID ≠ GV ID) · GV stock = Tag Assignment (agent × class)
         · GV issuance = GV Master. Sab current month (MTD).
   Rules (same as profile "Stock & dispatch"): per day = MTD issued ÷ days passed · need = per day × suggest days (Settings, default 15)
         · extra = stock − need · High stock = stock ≥ 2× need · Dead = stock > 0 and MTD issued 0 · Short = need > stock · cover = stock ÷ per day. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc;
  const clean = (v) => U.clean(v);
  const norm = (v) => clean(v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const fmt = (n) => U.fmt(Math.round(Number(n) || 0));
  const CLS_C = { VC4: '#2563eb', VC5: '#0f766e', VC6: '#0891b2', VC7: '#059669', VC8: '#65a30d', VC9: '#ca8a04', VC10: '#d97706', VC11: '#ea580c', VC12: '#c72f72', VC13: '#b45309', VC14: '#0d9488', VC15: '#1d4ed8', VC16: '#475569', VC20: '#1e3a8a' };
  const clsNum = (c) => { const m = /VC\s*(\d+)/i.exec(c || ''); return m ? Number(m[1]) : 999; };
  const clsSort = (a, b) => clsNum(a) - clsNum(b) || String(a).localeCompare(String(b));
  const ST = { high: ['High stock', '#ffedd5', '#9a3412'], dead: ['Dead stock', '#fee2e2', '#991b1b'], short: ['Short', '#dbeafe', '#1e3a8a'], ok: ['OK', '#dcfce7', '#166534'], none: ['No stock', '#f1f5f9', '#475569'] };
  const UIK = 'ff-svi-ui-v1';
  const ui = (() => { const d = { ch: 'gv', lvl: 'agent', seg: 'all', cls: 'all', st: 'all', q: '', tl: '', sort: 'extra', dir: 'desc', show: 50, open: '', pd: '30' };
    try { const s = JSON.parse(localStorage.getItem(UIK) || '{}'); ['ch', 'lvl', 'seg', 'cls', 'st', 'sort', 'dir', 'pd'].forEach((k) => { if (typeof s[k] === 'string') d[k] = s[k].slice(0, 20); }); } catch { /* default */ }
    return d; })();
  const save = () => { try { localStorage.setItem(UIK, JSON.stringify({ ch: ui.ch, lvl: ui.lvl, seg: ui.seg, cls: ui.cls, st: ui.st, sort: ui.sort, dir: ui.dir, pd: ui.pd })); } catch { /* optional */ } };

  let DATA = null, LOADING = null;
  // v3.125.951 — projection window (Next 15 / 30 / 45 / 60 days), default 30
  const daysCfg = () => ([15, 30, 45, 60].includes(Number(ui.pd)) ? Number(ui.pd) : 30);
  const isFake = (r) => !!(FF.config.isGvFakeTl && FF.config.isGvFakeTl(r));
  const isDirect = (r, ch) => (ch === 'gv' && r.directAgent === true) || !!(FF.config.isDirectAgent && FF.config.isDirectAgent(r, ch));

  async function load(force) {
    if (DATA && !force && Date.now() - DATA.at < 120000) return DATA;
    if (LOADING) return LOADING;
    LOADING = (async () => {
      const S = FF.store, G = FF.gv;
      const gvOn = !!(G && G.enabled && G.enabled());
      const [ffSt, ffDaily, gvSt, gvMaster] = await Promise.allSettled([S.need('stockAgents'), S.need('daily'), gvOn ? G.need('stockAgentClass') : Promise.resolve([]), gvOn ? G.need('master') : Promise.resolve(null)]);
      const errors = [];
      const gvId = clean((FF.config.eir && FF.config.eir.gvMasterId) || '5845036').replace(/\.0+$/, '');
      const daily = ffDaily.status === 'fulfilled' ? (ffDaily.value || []) : [];
      if (ffDaily.status !== 'fulfilled') errors.push('FF EIR did not load');
      if (ffSt.status !== 'fulfilled') errors.push('FF StockDataa did not load');
      if (gvOn && gvSt.status !== 'fulfilled') errors.push('GV Tag Assignment did not load');
      const gvRows = gvOn && gvMaster.status === 'fulfilled' ? ((G.rows && G.rows()) || []) : [];
      const latestOf = (rows) => { let l = null; rows.forEach((r) => { const d = r.date || r.d; if (d && (!l || d > l)) l = d; }); return l; };
      const ffRows = daily.filter((r) => (r.masterId !== undefined ? clean(r.masterId).replace(/\.0+$/, '') !== gvId : r.channel !== 'GV Partner'));
      const out = { at: Date.now(), errors, ch: {} };
      const build = (ch, stockRows, issRows, latest) => {
        const ym = latest ? U.ymKey(latest) : U.ymKey(new Date());
        const day = latest ? latest.getDate() : 1;
        const map = new Map();
        const keyOf = (id, name) => (clean(id) ? 'I' + norm(id).replace(/ /g, '') : 'N' + norm(name));
        const get = (id, name, tl, src) => {
          const k = keyOf(id, name);
          let a = map.get(k);
          if (!a) map.set(k, a = { key: `${ch}:${k}`, ch, id: clean(id).replace(/\.0+$/, ''), name: clean(name) || clean(id) || '—', tl: '', cls: {}, stock: 0, iss: 0, i30: 0, direct: false, fk: false, dirVotes: 0, rows: 0 });
          if (tl && (!a.tl || src === 'iss')) a.tl = clean(tl);
          return a;
        };
        const cell = (a, c) => a.cls[c] || (a.cls[c] = { st: 0, iss: 0, i30: 0 });
        // VC20 issuance uses VC4 tags → one bucket "VC4" (stock sheets never carry VC20)
        const clsOf = (r) => { const c = clean(r.cls) || 'NA'; return /^VC\s*20$/i.test(c) ? 'VC4' : c; };
        // unassigned / office stock (no agent) is not an agent's stock
        const UNASSIGNED = /^(—|-|–|na|n\/a|nil|none|not assigned|unassigned|un assigned|blank|0)?$/i;
        let unassigned = 0;
        (stockRows || []).forEach((r) => { const n = Number(r.n) || 0; if (!n) return; if (UNASSIGNED.test(clean(r.agentName)) && (!clean(r.agentId) || UNASSIGNED.test(clean(r.agentId)))) { unassigned += n; return; } if (/^not assigned$/i.test(clean(r.agentName))) { unassigned += n; return; } const a = get(r.agentId, r.agentName, r.tlName, 'st'); const c = clsOf(r); cell(a, c).st += n; a.stock += n;
          const d = isDirect({ ...r, name: r.agentName }, ch); a.rows++; if (d) { a.dirVotes++; if (ch === 'gv' && isFake(r)) a.fk = true; } });
        // last 30 days window (for the projection) + MTD
        const DAY = 864e5, t1 = latest ? latest.getTime() : Date.now(), t0 = t1 - 29 * DAY;
        let earliest = t1;
        (issRows || []).forEach((r) => { const dd = r.date || r.d; const t = dd && dd.getTime ? dd.getTime() : NaN; if (Number.isFinite(t) && t < earliest) earliest = t; });
        const span = Math.max(1, Math.min(30, Math.round((t1 - Math.max(earliest, t0)) / DAY) + 1));
        (issRows || []).forEach((r) => { const dd = r.date || r.d; const t = dd && dd.getTime ? dd.getTime() : NaN; const inWin = Number.isFinite(t) && t >= t0 && t <= t1 + DAY; const inMtd = r.ym === ym; if (!inWin && !inMtd) return;
          const n = ch === 'ff' ? (Number(r.n) || 0) : 1; if (!n) return; const a = get(r.agentId, r.agentName, r.tlName, 'iss'); const c = clsOf(r); const x = cell(a, c);
          if (inWin) { x.i30 += n; a.i30 += n; }
          if (!inMtd) return;
          x.iss += n; a.iss += n;
          const d = isDirect({ ...r, name: r.agentName }, ch); a.rows++; if (d) { a.dirVotes++; if (ch === 'gv' && isFake(r)) a.fk = true; } });
        // v3.125.1006 — TL names and their TL IDs, from the rows of their agents. A TL has no TL of his own in the sheet, so he used to count as Direct.
        const tlIds = new Map();
        [...(stockRows || []), ...(issRows || [])].forEach((r) => { const n = norm(r.tlName); if (!n || /^(DIRECT|NA|N A)$/.test(n) || n === norm(r.agentName) || isDirect({ ...r, name: r.agentName }, ch)) return; if (!tlIds.has(n)) tlIds.set(n, new Set()); [r.gvTlId, r.tlId].forEach((x) => { const i = norm(x); if (i && i !== 'NA') tlIds.get(n).add(i); }); });
        const D = daysCfg();
        const agents = [...map.values()].filter((a) => a.stock > 0 || a.iss > 0 || a.i30 > 0).map((a) => {
          a.direct = a.rows > 0 && a.dirVotes / a.rows >= 0.5;
          if (!a.direct) a.fk = false;
          const ids = tlIds.get(norm(a.name));   // GV: the TL ID decides, so a namesake stays an agent
          if (!a.fk && ids && (ch === 'ff' || !ids.size || ids.has(norm(a.id)))) { a.own = true; a.direct = false; a.tl = a.name; }
          else if (ch === 'ff' && !a.direct && norm(a.tl) && FF.aiAnalyst && FF.aiAnalyst.TL_STOCK_IDS && FF.aiAnalyst.TL_STOCK_IDS.has(a.id)) a.own = true;
          a.span = span;
          return finish(a, span, D);
        });
        return { ym, day, latest, agents, unassigned, span };
      };
      out.ch.ff = build('ff', ffSt.status === 'fulfilled' ? ffSt.value : [], ffRows, latestOf(ffRows));
      if (gvOn) out.ch.gv = build('gv', gvSt.status === 'fulfilled' ? gvSt.value : [], gvRows, latestOf(gvRows));
      DATA = out; return out;
    })();
    try { return await LOADING; } finally { LOADING = null; }
  }
  /** rate = last-30-days issued ÷ days in that window · projection (need) = rate × Next N days · extra = stock − projection */
  function finish(a, span, D) {
    const day = span;
    a.rate = (a.i30 || 0) / Math.max(1, day);
    a.need = a.rate * D;
    a.extra = Math.max(0, a.stock - a.need);
    a.short = Math.max(0, a.need - a.stock);
    a.cover = a.rate > 0 ? a.stock / a.rate : (a.stock > 0 ? Infinity : 0);
    a.st = a.stock <= 0 ? (a.i30 > 0 ? 'short' : 'none') : a.i30 <= 0 ? 'dead' : a.stock >= 2 * a.need ? 'high' : a.need > a.stock ? 'short' : 'ok';
    Object.keys(a.cls).forEach((c) => { const x = a.cls[c]; x.rate = (x.i30 || 0) / Math.max(1, day); x.need = x.rate * D; x.extra = Math.max(0, x.st - x.need); x.short = Math.max(0, x.need - x.st); x.cover = x.rate > 0 ? x.st / x.rate : (x.st > 0 ? Infinity : 0); });
    return a;
  }
  // v3.125.1004 — a TL's own ID mostly holds the team's stock: it is judged by the whole team, never by its own issuance
  const ownTl = (a) => a.own === true;
  /** 'gv|TL NAME' → the whole team as one row, same rules as an agent */
  function teamsOf(list) {
    const m = new Map();
    tlRows(list).forEach((t) => {
      const cls = {}, o = { ...t, id: '', tl: t.name, direct: false, stock: 0, iss: 0, i30: 0, cls };
      Object.entries(t.cls).forEach(([c, x]) => { cls[c] = { st: x.st, iss: x.iss, i30: x.i30 }; o.stock += x.st; o.iss += x.iss; o.i30 += x.i30; });
      m.set(t.key.slice(3), finish(o, (DATA.ch[t.ch] && DATA.ch[t.ch].span) || 30, daysCfg()));
    });
    return m;
  }
  const segOk = (a) => (ui.seg === 'all' ? true : ui.seg === 'tl' ? !a.direct : ui.seg === 'direct' ? a.direct && !a.fk : a.direct);
  function pool() {
    if (!DATA) return [];
    const chs = ui.ch === 'all' ? ['gv', 'ff'] : [ui.ch];
    return chs.flatMap((c) => (DATA.ch[c] ? DATA.ch[c].agents : []));
  }
  /** class filter → numbers of that class only */
  function view(a) {
    if (ui.cls === 'all') return a;
    const x = a.cls[ui.cls] || { st: 0, iss: 0, i30: 0, rate: 0, need: 0, extra: 0, short: 0, cover: 0 };
    const st = x.st <= 0 ? (x.i30 > 0 ? 'short' : 'none') : x.i30 <= 0 ? 'dead' : x.st >= 2 * x.need ? 'high' : x.need > x.st ? 'short' : 'ok';
    return { ...a, stock: x.st, iss: x.iss, i30: x.i30, rate: x.rate, need: x.need, extra: x.extra, short: x.short, cover: x.cover, st };
  }
  function tlRows(list) {
    const m = new Map();
    list.filter((a) => !a.direct).forEach((a) => {
      const k = `${a.ch}|${norm(a.tl) || 'UNKNOWN'}`;
      let t = m.get(k);
      if (!t) m.set(k, t = { key: 'TL:' + k, ch: a.ch, name: a.tl || 'Unknown TL', agents: 0, stock: 0, iss: 0, need: 0, extra: 0, short: 0, high: 0, dead: 0, cls: {} });
      const v = view(a);
      t.agents++; t.stock += v.stock; t.iss += v.iss; t.i30 = (t.i30 || 0) + (v.i30 || 0); t.need += v.need; t.extra += v.extra; t.short += v.short; if (!ownTl(a)) { if (v.st === 'high') t.high++; if (v.st === 'dead') t.dead++; }
      Object.entries(a.cls).forEach(([c, x]) => { const y = t.cls[c] || (t.cls[c] = { st: 0, iss: 0, i30: 0 }); y.st += x.st; y.iss += x.iss; y.i30 += x.i30 || 0; });
    });
    return [...m.values()].map((t) => {
      const ch = DATA.ch[t.ch]; const day = Math.max(1, ch ? ch.day : 1);
      t.rate = (t.i30 || 0) / Math.max(1, ch ? ch.span || 30 : 30); t.cover = t.rate > 0 ? t.stock / t.rate : (t.stock > 0 ? Infinity : 0);
      let worst = null; Object.entries(t.cls).forEach(([c, x]) => { const r = (x.i30 || 0) / Math.max(1, ch ? ch.span || 30 : 30), cv = r > 0 ? x.st / r : (x.st > 0 ? Infinity : 0); if (x.st >= 5 && (!worst || cv > worst.cv)) worst = { c, cv }; });
      t.worst = worst;
      return t;
    });
  }
  // 📊 v3.125.1138 — Used = share of the tags an agent had in the last 30 days that were issued: issued 30 d ÷ (issued 30 d + stock now)
  const usedOf = (w) => { const t = (Number(w.i30) || 0) + (Number(w.stock) || 0); return t > 0 ? (Number(w.i30) || 0) / t : null; };
  const usedTone = (u) => (u === null ? '' : u < 0.2 ? 'low' : u < 0.5 ? 'mid' : 'good');
  const usedHtml = (w) => { const u = usedOf(w); if (u === null) return '<span class="dim">—</span>'; const pc = Math.round(u * 100); return `<span class="svi-used ${usedTone(u)}" title="${fmt(w.i30)} issued in 30 days out of ${fmt((Number(w.i30) || 0) + (Number(w.stock) || 0))}"><i style="width:${Math.max(3, pc)}%"></i></span><b class="svi-up">${pc}%</b>`; };
  const coverTxt = (c) => (c === Infinity ? '—' : c >= 999 ? '999+ d' : `${Math.round(c)} d`);
  const coverTone = (c) => (c === Infinity || c >= 30 ? 'hot' : c >= 15 ? 'warm' : 'ok');
  const chip = (c, txt) => `<span class="svi-cc" style="--c:${CLS_C[c] || '#475569'}">${esc(txt || c)}</span>`;
  const stChip = (k) => { const s = ST[k] || ST.none; return `<span class="svi-st" style="background:${s[1]};color:${s[2]}">${s[0]}</span>`; };
  const chB = (ch) => `<span class="svi-chb ${ch}">${ch === 'gv' ? 'GV' : 'FF'}</span>`;

  function suggestions(list, q) {
    const n = norm(q); if (n.length < 2) return [];
    const ag = list.filter((a) => norm(a.name).includes(n) || norm(a.id).replace(/ /g, '').includes(n.replace(/ /g, ''))).sort((x, y) => y.stock - x.stock).slice(0, 8);
    const tls = tlRows(list).filter((t) => norm(t.name).includes(n)).sort((x, y) => y.stock - x.stock).slice(0, 5);
    return { ag, tls };
  }
  function aiLine(a, list) {
    const cls = Object.entries(a.cls).filter(([, x]) => x.st > 0).sort((p, q) => q[1].extra - p[1].extra);
    const top = cls[0];
    if (!top || top[1].extra < 1) return { txt: a.st === 'short' ? `Stock is low — ${fmt(a.short)} more tags needed for ${daysCfg()} days.` : 'Stock matches the issuance.', recv: [] };
    const [c, x] = top;
    const months = x.cover === Infinity ? null : x.cover / 30;
    const txt = x.iss <= 0 ? `${fmt(x.st)} ${c} tags are lying idle — not one issued this month. Move ${fmt(x.extra)} tags to agents who are short on ${c}.`
      : `${c} stock will last ${months >= 1 ? `${months.toFixed(1)} months` : `${Math.round(x.cover)} days`} at the current pace. Move ${fmt(x.extra)} tags to agents who are short on ${c}.`;
    const recv = list.filter((b) => b.ch === a.ch && b.key !== a.key && b.cls[c] && b.cls[c].short >= 1).sort((p, q) => (norm(q.tl) === norm(a.tl)) - (norm(p.tl) === norm(a.tl)) || q.cls[c].short - p.cls[c].short).slice(0, 3)
      .map((b) => ({ name: b.name, short: b.cls[c].short, sameTl: norm(b.tl) === norm(a.tl) }));
    return { txt, recv, cls: c };
  }

  function draw(host) {
    save();
    if (!DATA) return;
    const all = pool();
    const segL = all.filter(segOk);
    const qn = norm(ui.q);
    const matchQ = (a) => !qn || norm(a.name).includes(qn) || norm(a.id).replace(/ /g, '').includes(qn.replace(/ /g, '')) || norm(a.tl) === qn;
    let base = segL.filter(matchQ);
    if (ui.tl) base = base.filter((a) => `${a.ch}|${norm(a.tl) || 'UNKNOWN'}` === ui.tl);
    const teams = teamsOf(all), teamOf = (a) => (ownTl(a) ? teams.get(`${a.ch}|${norm(a.tl)}`) || null : null);
    // totals keep the ID's own stock (nothing twice); status, extra and the row itself come from the team
    const vl = base.map((a) => { const v = view(a), f = teamOf(a); if (!f) return v; const t = view(f); return { ...v, team: t, st: v.stock > 0 ? t.st : v.st, extra: Math.min(v.stock, t.extra), short: 0, cover: t.cover }; });
    const cnt = (k) => vl.filter((a) => a.st === k).length;
    const totStock = vl.reduce((t, a) => t + a.stock, 0), totIss = vl.reduce((t, a) => t + a.iss, 0);
    const dayAvg = (() => { const chs = ui.ch === 'all' ? ['gv', 'ff'] : [ui.ch]; const ds = chs.map((c) => DATA.ch[c] && (DATA.ch[c].span || 30)).filter(Boolean); return ds.length ? Math.max(...ds) : 1; })();
    const tot30 = vl.reduce((t, a) => t + (a.i30 || 0), 0), totProj = vl.reduce((t, a) => t + (a.need || 0), 0);
    const avgCover = tot30 > 0 ? totStock / (tot30 / dayAvg) : Infinity;
    const highL = vl.filter((a) => a.st === 'high'), deadL = vl.filter((a) => a.st === 'dead');
    const extraT = vl.filter((a) => a.st === 'high' || a.st === 'dead').reduce((t, a) => t + a.extra, 0);
    const chName = ui.ch === 'all' ? 'GV + FF' : ui.ch.toUpperCase();
    const kpi = (cls, t, v, s) => `<div class="svi-k ${cls}"><small>${t}</small><b>${v}</b><em>${s}</em></div>`;
    // class strip (channel + segment + search, all classes)
    const cAgg = {};
    base.forEach((a) => Object.entries(a.cls).forEach(([c, x]) => { const y = cAgg[c] || (cAgg[c] = { st: 0, iss: 0, i30: 0, dead: 0 }); y.st += x.st; y.iss += x.iss; y.i30 += x.i30 || 0; const tm = teamOf(a), tx = tm ? tm.cls[c] : x; if (x.st > 0 && !(tx && tx.i30 > 0)) y.dead += x.st; }));
    const classes = Object.keys(cAgg).filter((c) => cAgg[c].st > 0 || cAgg[c].iss > 0).sort(clsSort);
    const mxC = Math.max(1, ...classes.map((c) => cAgg[c].st));
    const strip = classes.map((c) => { const x = cAgg[c], r = x.i30 / dayAvg, cv = r > 0 ? x.st / r : (x.st > 0 ? Infinity : 0); const tone = x.st > 0 && !(x.i30 > 0) ? 'dead' : coverTone(cv);
      const lbl = tone === 'dead' ? 'Dead · no issuance' : `cover ${coverTxt(cv)} · ${tone === 'hot' ? 'High' : tone === 'warm' ? 'Watch' : 'OK'}`;
      return `<button type="button" class="svi-cls ${ui.cls === c ? 'on' : ''}" data-svi-cls="${esc(c)}">${chip(c)}<span class="svi-cl-n">Stock <b>${fmt(x.st)}</b> · Next ${daysCfg()} d <b>${fmt(r * daysCfg())}</b></span><span class="svi-cl-bar"><i style="width:${(x.st / mxC * 100).toFixed(0)}%;background:${CLS_C[c] || '#475569'}"></i></span><span class="svi-cl-t ${tone}">${lbl}</span></button>`; }).join('');
    // list
    const D = daysCfg();
    let body = '';
    if (ui.lvl === 'tl') {
      const tl = tlRows(base).filter((t) => t.stock > 0 || t.iss > 0);
      const so = ui.sort in { name: 1, agents: 1, stock: 1, iss: 1, need: 1, cover: 1, high: 1, dead: 1, extra: 1, used: 1 } ? ui.sort : 'extra';
      const tv = (t) => (so === 'name' ? String(t.name) : so === 'cover' ? (t.cover === Infinity ? 1e9 : t.cover) : so === 'used' ? (usedOf(t) ?? -1) : t[so]);
      tl.sort((x, y) => { const p = tv(x), q = tv(y); return (p > q ? 1 : p < q ? -1 : 0) * (ui.dir === 'asc' ? 1 : -1); });
      host.__svi = { csv: () => U.downloadCsv(`stock-vs-issuance-tl-${U.stamp()}.csv`, ['Channel', 'TL', 'Agents', 'Team stock', 'MTD issued', `Next ${D} d projection`, 'Cover days', 'Used % (30 d)', 'Overstocked agents', 'Dead agents', 'Extra tags', 'Worst class'], tl.map((t) => [t.ch.toUpperCase(), t.name, t.agents, t.stock, t.iss, Math.round(t.need), t.cover === Infinity ? '' : Math.round(t.cover), usedOf(t) === null ? '' : Math.round(usedOf(t) * 100), t.high, t.dead, Math.round(t.extra), t.worst ? t.worst.c : ''])) };
      const th = (k, h, cls) => `<th class="${cls || ''} svi-s ${ui.sort === k ? 'on' : ''}" data-svi-sort="${k}">${h}${ui.sort === k ? (ui.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`;
      body = `<div class="svi-scroll"><table class="svi-t"><thead><tr><th class="c">#</th>${th('name', 'TL')}${th('agents', 'Agents', 'r')}${th('stock', 'Team stock', 'r')}${th('iss', 'MTD issued', 'r')}${th('need', `Next ${D} d projection`, 'r')}${th('cover', 'Cover', 'r')}${th('used', 'Used · 30 d')}${th('high', 'Overstocked', 'r')}${th('dead', 'Dead', 'r')}${th('extra', 'Extra tags', 'r')}<th>Worst class</th></tr></thead><tbody>
        ${tl.slice(0, ui.show).map((t, i) => `<tr class="svi-click" data-svi-tl="${esc(t.key.slice(3))}"><td class="c dim">${i + 1}</td><td><b>${esc(t.name)}</b> ${chB(t.ch)}</td><td class="r">${fmt(t.agents)}</td><td class="r"><b>${fmt(t.stock)}</b></td><td class="r">${fmt(t.iss)}</td><td class="r"><b>${fmt(t.need)}</b></td><td class="r"><span class="svi-cv ${coverTone(t.cover)}">${coverTxt(t.cover)}</span></td><td class="svi-uc">${usedHtml(t)}</td><td class="r">${t.high || '<span class="dim">0</span>'}</td><td class="r">${t.dead || '<span class="dim">0</span>'}</td><td class="r svi-x">${t.extra >= 1 ? '+' + fmt(t.extra) : '<span class="dim">0</span>'}</td><td>${t.worst ? chip(t.worst.c, `${t.worst.c} · ${t.worst.cv === Infinity ? 'no issuance' : coverTxt(t.worst.cv)}`) : '<span class="dim">—</span>'}</td></tr>`).join('') || '<tr><td colspan="12" class="svi-empty">Nothing in this filter</td></tr>'}
        </tbody></table></div>${tl.length > ui.show ? `<button type="button" class="svi-more" data-svi-more="1">Show more (${tl.length - ui.show} left)</button>` : ''}`;
    } else {
      let rows = vl.filter((a) => ui.st === 'all' || a.st === ui.st);
      if (ui.st === 'all') rows = rows.filter((a) => a.stock > 0);
      rows = rows.map((a) => (a.team ? { ...a.team, key: a.key, name: a.name, id: a.id, tl: a.tl, team: a.team } : a));   // sorted, shown and exported with the team's numbers
      const so = ui.sort;
      const val = (a) => (so === 'name' ? String(a.name).toLowerCase() : so === 'cover' ? (a.cover === Infinity ? 1e9 : a.cover) : so === 'used' ? (usedOf(a) ?? -1) : Number(a[so]) || 0);
      rows.sort((x, y) => { const p = val(x), q = val(y); return (p > q ? 1 : p < q ? -1 : 0) * (ui.dir === 'asc' ? 1 : -1) || y.stock - x.stock; });
      host.__svi = { csv: () => U.downloadCsv(`stock-vs-issuance-agents-${U.stamp()}.csv`, ['Channel', 'Agent', 'ID', 'TL', 'Direct', 'Stock', 'MTD issued', 'Last 30 d issued', `Next ${D} d projection`, `Extra after ${D} d`, 'Short', 'Cover days', 'Used % (30 d)', 'Status', 'Class-wise stock/issued'],
        rows.map((a) => [a.ch.toUpperCase(), a.name, a.id, a.direct ? 'Direct' : a.tl, a.direct ? 'Yes' : 'No', a.stock, a.iss, a.i30, Math.round(a.need), Math.round(a.extra), Math.round(a.short), a.cover === Infinity ? '' : Math.round(a.cover), usedOf(a) === null ? '' : Math.round(usedOf(a) * 100), (ST[a.st] || ST.none)[0], Object.entries(a.cls).sort((p, q) => clsSort(p[0], q[0])).map(([c, x]) => `${c} ${x.st}/${x.iss}`).join(' · ')])) };
      const th = (k, h, cls) => `<th class="${cls || ''} svi-s ${ui.sort === k ? 'on' : ''}" data-svi-sort="${k}">${h}${ui.sort === k ? (ui.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`;
      const full = new Map(all.map((a) => [a.key, a]));
      body = `<div class="svi-scroll"><table class="svi-t"><thead><tr><th class="c">#</th>${th('name', 'Agent')}<th>TL</th>${th('stock', 'Stock', 'r')}${th('iss', 'MTD issued', 'r')}${th('i30', 'Last 30 d issued', 'r')}${th('need', `Next ${D} d projection`, 'r')}${th('extra', `Extra after ${D} d`, 'r')}${th('cover', 'Cover', 'r')}${th('used', 'Used · 30 d')}<th>Class-wise · stock / issued</th><th class="c">Status</th><th></th></tr></thead><tbody>
        ${rows.slice(0, ui.show).map((v, i) => { const own = full.get(v.key) || v, tm = v.team ? teamOf(own) : null, a = tm ? { ...own, cls: tm.cls } : own, w = v.team || v; const open = ui.open === a.key;
          const cc = Object.entries(a.cls).filter(([, x]) => x.st > 0 || x.iss > 0).sort((p, q) => clsSort(p[0], q[0])).map(([c, x]) => chip(c, `${c} ${fmt(x.st)}/${fmt(x.iss)}`)).join(' ');
          let det = '';
          if (open) { const ai = tm ? { txt: `This is the TL's own ID. The whole team holds ${fmt(tm.stock)} tags and issued ${fmt(tm.i30)} in the last 30 days. ${fmt(own.stock)} of the stock is still in this ID.`, recv: [] } : aiLine(a, all);
            det = `<tr class="svi-det"><td colspan="13"><div class="svi-dbox"><div><small>CLASS DETAIL</small>${Object.entries(a.cls).filter(([, x]) => x.st > 0 || x.iss > 0).sort((p, q) => clsSort(p[0], q[0])).map(([c, x]) => `<div class="svi-dl">${chip(c)} stock <b>${fmt(x.st)}</b> · issued <b>${fmt(x.iss)}</b> · cover <b>${coverTxt(x.cover)}</b> · ${x.extra >= 1 ? `<b class="svi-mv">extra ${fmt(x.extra)}</b>` : x.short >= 1 ? `<b class="svi-sh">short ${fmt(x.short)}</b>` : '<b class="svi-okt">OK</b>'}</div>`).join('')}</div>
              <div><small>AI SAYS</small><p>${esc(ai.txt)}</p></div>
              <div><small>SUGGESTED MOVE</small>${ai.recv.length ? ai.recv.map((r) => `<div class="svi-dl">→ <b>${esc(r.name)}</b> (short ${fmt(r.short)}${r.sameTl ? ' · same TL' : ''})</div>`).join('') : `<p class="dim">${tm ? 'Open the TLs view for the team.' : 'No short agent found for this class.'}</p>`}<button type="button" class="svi-lnk" data-svi-prof="${esc(a.name)}" data-id="${esc(a.id)}" data-ch="${a.ch}">Open profile →</button></div></div></td></tr>`; }
          return `<tr class="svi-click ${open ? 'open' : ''}" data-svi-open="${esc(a.key)}"><td class="c dim">${i + 1}</td><td><b>${esc(a.name)}</b><div class="svi-sub">${esc(a.id || '—')} · ${chB(a.ch)}${tm ? ` · TL, whole team · ${fmt(own.stock)} in own ID` : ''}${a.direct ? ` · ${a.fk ? 'Direct (TL setting)' : 'Direct'}` : ''}</div></td><td>${a.direct ? '<span class="dim">Direct</span>' : esc(a.tl || '—')}</td><td class="r"><b>${fmt(w.stock)}</b></td><td class="r">${fmt(w.iss)}</td><td class="r">${fmt(w.i30)}</td><td class="r"><b>${fmt(w.need)}</b></td><td class="r svi-x">${w.extra >= 1 ? '+' + fmt(w.extra) : w.short >= 1 ? `<span class="svi-sh">−${fmt(w.short)}</span>` : '<span class="dim">0</span>'}</td><td class="r"><span class="svi-cv ${w.st === 'dead' ? 'hot' : coverTone(w.cover)}">${coverTxt(w.cover)}</span></td><td class="svi-uc">${usedHtml(w)}</td><td class="svi-ccs">${cc}</td><td class="c">${stChip(v.st)}</td><td><button type="button" class="svi-lnk" data-svi-prof="${esc(a.name)}" data-id="${esc(a.id)}" data-ch="${a.ch}">Profile →</button></td></tr>${det}`; }).join('') || '<tr><td colspan="13" class="svi-empty">Nothing in this filter 🎉</td></tr>'}
        </tbody></table></div>${rows.length > ui.show ? `<button type="button" class="svi-more" data-svi-more="1">Show more (${rows.length - ui.show} left)</button>` : ''}`;
    }
    const seg = (k, opts) => `<div class="svi-seg" data-svi-grp="${k}">${opts.map(([v, l]) => `<button type="button" class="${ui[k] === v ? 'on' : ''}" data-svi-set="${k}:${v}">${l}</button>`).join('')}</div>`;
    const sug = ui.__sugOpen ? suggestions(segL, ui.q) : null;
    const tlName = ui.tl ? (tlRows(segL).find((t) => t.key === 'TL:' + ui.tl) || {}).name : '';
    const days = ['gv', 'ff'].filter((c) => DATA.ch[c] && (ui.ch === 'all' || ui.ch === c)).map((c) => `${c.toUpperCase()} ${DATA.ch[c].latest ? U.labelDate(DATA.ch[c].latest) : '—'}`).join(' · ');
    host.innerHTML = `${DATA.errors.length ? `<div class="alert warn">${DATA.errors.map(esc).join(' · ')}</div>` : ''}
      <section class="svi">
        <div class="svi-bar">
          <div class="svi-f"><small>CHANNEL</small>${seg('ch', [['gv', '🟩 GV'], ['ff', '🟦 FF'], ['all', 'GV + FF']])}</div>
          <div class="svi-f"><small>LEVEL</small>${seg('lvl', [['agent', '👤 Agents'], ['tl', '🧑‍💼 TLs']])}</div>
          <div class="svi-f"><small>PROJECTION</small>${seg('pd', [['15', 'Next 15 d'], ['30', 'Next 30 d'], ['45', 'Next 45 d'], ['60', 'Next 60 d']])}</div>
          <div class="svi-f"><small>SEGMENT</small>${seg('seg', [['all', 'All'], ['tl', 'TL team'], ['direct', 'Direct'], ['adirect', 'Actual Direct']])}</div>
          <div class="svi-f svi-qf"><small>SEARCH AGENT / TL / ID</small><input type="search" class="input" id="svi-q" autocomplete="off" placeholder="Type 2+ letters…" value="${esc(ui.q)}">
            ${sug && (sug.ag.length || sug.tls.length) ? `<div class="svi-dd">${sug.ag.length ? `<div class="svi-ddh">AGENTS · ${sug.ag.length}</div>${sug.ag.map((a) => `<button type="button" class="svi-ddi" data-svi-pick="ag|${esc(a.key)}"><b>${esc(a.name)}</b><span class="dim">${esc(a.id || '')}</span>${chB(a.ch)}${stChip(a.st)}<em>stock ${fmt(a.stock)}</em></button>`).join('')}` : ''}${sug.tls.length ? `<div class="svi-ddh">TLs · ${sug.tls.length}</div>${sug.tls.map((t) => `<button type="button" class="svi-ddi" data-svi-pick="tl|${esc(t.key.slice(3))}"><b>${esc(t.name)}</b><span class="dim">${t.agents} agents</span>${chB(t.ch)}${t.high ? `<span class="svi-st" style="background:#ffedd5;color:#9a3412">${t.high} overstocked</span>` : ''}<em>stock ${fmt(t.stock)}</em></button>`).join('')}` : ''}</div>` : ''}</div>
        </div>
        ${ui.tl || ui.q || ui.cls !== 'all' ? `<div class="svi-flt">${ui.tl ? `<button type="button" data-svi-clr="tl">TL: <b>${esc(tlName || ui.tl)}</b> ✕</button>` : ''}${ui.q ? `<button type="button" data-svi-clr="q">Search: <b>${esc(ui.q)}</b> ✕</button>` : ''}${ui.cls !== 'all' ? `<button type="button" data-svi-clr="cls">Class: <b>${esc(ui.cls)}</b> ✕</button>` : ''}</div>` : ''}
        <div class="svi-ks">
          ${kpi('', `Total stock · ${chName}`, fmt(totStock), `MTD issued ${fmt(totIss)}${ui.cls !== 'all' ? ` · ${esc(ui.cls)}` : ''}`)}
          ${kpi('o', '🟠 Overstocked agents', fmt(highL.length), `stock ≥ 2× projection · ${fmt(highL.reduce((t, a) => t + a.stock, 0))} tags`)}
          ${kpi('r', '⚫ Dead stock', `${fmt(deadL.reduce((t, a) => t + a.stock, 0))} tags`, `${deadL.length} agents · nothing issued in 30 days`)}
          ${kpi('', `📈 Next ${D} days projection`, fmt(totProj), `tags needed · last 30 d issued ${fmt(tot30)}`)}
          ${kpi('b', `Extra after next ${D} days`, fmt(extraT), 'stock − projection · high + dead')}
          ${kpi('', 'Avg stock cover', avgCover === Infinity ? '—' : `${Math.round(avgCover)} days`, 'stock ÷ daily issuance')}
        </div>
        <div class="svi-card"><div class="svi-h"><h3>🚗 Class-wise · stock vs issuance</h3><span>Click a class to filter · bar = stock · cover = days the stock lasts</span></div><div class="svi-strip">${strip || '<div class="svi-empty">No stock data</div>'}</div></div>
        <div class="svi-card"><div class="svi-h"><h3>${ui.lvl === 'tl' ? '🧑‍💼 TLs' : '👤 Agents'} · ${chName} · stock zyada, issuance kam</h3>
          <div class="svi-hr">${ui.lvl === 'agent' ? [['all', 'All', vl.filter((a) => a.stock > 0).length], ['high', '🟠 High stock', cnt('high')], ['dead', '⚫ Dead stock', cnt('dead')], ['short', '🔵 Short', cnt('short')], ['ok', '🟢 OK', cnt('ok')]].map(([k, l, n]) => `<button type="button" class="svi-fc ${ui.st === k ? 'on' : ''}" data-svi-set="st:${k}">${l} <b>${n}</b></button>`).join('') : '<span class="dim">Tap a TL → its agents</span>'}<button type="button" class="btn small" data-svi-csv="1">⬇ CSV</button></div></div>${body}</div>
        <p class="svi-note">How it works: per day = tags issued in the last 30 days ÷ 30 · <b>Next ${D} d projection</b> = per day × ${D} · <b>Extra</b> = stock − projection (minus = short) · <b>High stock</b> = stock ≥ 2× projection · <b>Dead</b> = stock &gt; 0 and nothing issued in 30 days · cover = stock ÷ per day. FF stock = StockDataa, FF issuance = EIR · GV stock = Tag Assignment, GV issuance = GV Master · VC20 issuance is counted against VC4 stock · unassigned stock (no agent) left out: ${['gv', 'ff'].filter((c) => DATA.ch[c] && (ui.ch === 'all' || ui.ch === c)).map((c) => `${c.toUpperCase()} ${fmt(DATA.ch[c].unassigned || 0)}`).join(' · ')} · data till ${esc(days)}.</p>
      </section>`;
    const q = host.querySelector('#svi-q');
    if (q && ui.__focus) { q.focus(); const n = q.value.length; try { q.setSelectionRange(n, n); } catch { /* ignore */ } }
  }

  function wire(host) {
    if (host.__sviWired) return; host.__sviWired = true;
    host.addEventListener('click', (e) => {
      const t = e.target;
      const set = t.closest('[data-svi-set]'); if (set) { const [k, v] = set.dataset.sviSet.split(':'); ui[k] = v; if (k === 'pd' && DATA) Object.values(DATA.ch).forEach((c) => c && c.agents.forEach((a) => finish(a, c.span || 30, daysCfg()))); if (k === 'lvl') { ui.sort = 'extra'; ui.dir = 'desc'; } ui.show = 50; ui.open = ''; draw(host); return; }
      const cl = t.closest('[data-svi-cls]'); if (cl) { ui.cls = ui.cls === cl.dataset.sviCls ? 'all' : cl.dataset.sviCls; ui.show = 50; draw(host); return; }
      const so = t.closest('[data-svi-sort]'); if (so) { const k = so.dataset.sviSort; ui.dir = ui.sort === k ? (ui.dir === 'desc' ? 'asc' : 'desc') : (k === 'used' ? 'asc' : 'desc'); ui.sort = k; draw(host); return; }
      const pr = t.closest('[data-svi-prof]'); if (pr) { e.stopPropagation(); location.hash = `#/masterSearch?q=${encodeURIComponent(pr.dataset.sviProf)}${pr.dataset.id ? `&id=${encodeURIComponent(pr.dataset.id)}` : ''}&ch=${pr.dataset.ch}&k=agent`; return; }
      const pk = t.closest('[data-svi-pick]'); if (pk) { const [kind, val] = pk.dataset.sviPick.split('|'); ui.__sugOpen = false; ui.__focus = false;
        if (kind === 'tl') { ui.tl = val; ui.q = ''; ui.lvl = 'agent'; } else { const a = pool().find((x) => x.key === val); if (a) { ui.q = a.name; ui.open = a.key; ui.lvl = 'agent'; ui.st = 'all'; } }
        draw(host); return; }
      const tl = t.closest('[data-svi-tl]'); if (tl) { ui.tl = tl.dataset.sviTl; ui.lvl = 'agent'; ui.sort = 'extra'; ui.dir = 'desc'; ui.st = 'all'; draw(host); return; }
      const op = t.closest('[data-svi-open]'); if (op) { ui.open = ui.open === op.dataset.sviOpen ? '' : op.dataset.sviOpen; draw(host); return; }
      const clr = t.closest('[data-svi-clr]'); if (clr) { const k = clr.dataset.sviClr; if (k === 'cls') ui.cls = 'all'; else ui[k] = ''; draw(host); return; }
      if (t.closest('[data-svi-more]')) { ui.show += 100; draw(host); return; }
      if (t.closest('[data-svi-csv]')) { if (host.__svi) host.__svi.csv(); return; }
      if (ui.__sugOpen && !t.closest('.svi-qf')) { ui.__sugOpen = false; draw(host); }
    });
    let tmr = 0;
    host.addEventListener('input', (e) => { if (e.target.id !== 'svi-q') return; ui.q = e.target.value; ui.__sugOpen = norm(ui.q).length >= 2; ui.__focus = true; ui.open = ''; clearTimeout(tmr); tmr = setTimeout(() => draw(host), 180); });
    host.addEventListener('keydown', (e) => { if (e.target.id === 'svi-q' && e.key === 'Escape') { ui.__sugOpen = false; draw(host); } });
  }

  async function mount(host, opts) {
    if (!host) return;
    ensureCss();
    wire(host);
    if (opts && ['gv', 'ff', 'all'].includes(opts.ch) && opts.ch !== 'all') ui.ch = opts.ch;
    if (!DATA) host.innerHTML = U.spinner('Stock vs issuance — loading stock and issuance…');
    else draw(host);
    try { await load(!!(opts && opts.force)); if (host.isConnected) draw(host); } catch (err) { if (!DATA) host.innerHTML = U.errorBox(err); }
  }
  function ensureCss() {
    if (document.getElementById('svi-css')) return;
    const s = document.createElement('style'); s.id = 'svi-css';
    s.textContent = `.svi{display:flex;flex-direction:column;gap:14px}
.svi-bar{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start;background:var(--card,#fff);border:1px solid var(--line,#dbe3ef);border-radius:14px;padding:12px 14px}
.svi-f{display:flex;flex-direction:column;gap:4px}.svi-f small,.svi-k small,.svi-dbox small{font-size:11px;font-weight:700;color:#64748b;letter-spacing:.04em}
.svi-seg{display:flex;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden}.svi-seg button{border:0;background:#fff;padding:8px 12px;font-weight:600;font-size:13px;font-family:inherit;cursor:pointer;color:#0f172a}.svi-seg button+button{border-left:1px solid #e2e8f0}.svi-seg button.on{background:#0b1f4d;color:#fff}
.svi-qf{flex:1 1 300px;position:relative}.svi-qf input{width:100%;box-sizing:border-box}
.svi-dd{position:absolute;top:100%;left:0;right:0;margin-top:4px;background:#fff;border:1px solid #cbd5e1;border-radius:12px;box-shadow:0 14px 30px rgba(15,23,42,.18);z-index:30;max-height:360px;overflow:auto}
.svi-ddh{padding:6px 12px;font-size:11px;font-weight:700;color:#64748b;background:#f8fafc}.svi-ddi{display:flex;gap:8px;align-items:center;width:100%;border:0;border-top:1px solid #f1f5f9;background:#fff;padding:8px 12px;text-align:left;cursor:pointer;font-weight:500;font-size:13px;font-family:inherit;color:#0f172a}.svi-ddi:hover{background:#eff6ff}.svi-ddi em{margin-left:auto;font-style:normal;font-size:12px;color:#475569}
.svi-flt{display:flex;gap:6px;flex-wrap:wrap}.svi-flt button{border:1px solid #bfdbfe;background:#eff6ff;color:#1e3a8a;border-radius:999px;padding:4px 10px;font-weight:500;font-size:12px;font-family:inherit;cursor:pointer}
.svi-ks{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px}.svi-k{background:#fff;border:1px solid #dbe3ef;border-radius:14px;padding:12px 14px;display:flex;flex-direction:column;gap:2px}.svi-k b{font-size:24px;font-weight:800;color:#0f172a}.svi-k em{font-style:normal;font-size:12px;color:#64748b}
.svi-k.o{background:#fff7ed;border-color:#fed7aa}.svi-k.o b,.svi-k.o small,.svi-k.o em{color:#9a3412}.svi-k.r{background:#fef2f2;border-color:#fecaca}.svi-k.r b,.svi-k.r small,.svi-k.r em{color:#991b1b}.svi-k.b b{color:#1d4ed8}
.svi-card{background:#fff;border:1px solid #dbe3ef;border-radius:14px;overflow:hidden}.svi-h{display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;padding:12px 14px}.svi-h h3{margin:0;font-size:15px;color:#0f172a}.svi-h>span{font-size:12px;color:#64748b}.svi-hr{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.svi-fc{border:1px solid #e2e8f0;background:#f8fafc;border-radius:999px;padding:5px 10px;font-weight:600;font-size:12px;font-family:inherit;cursor:pointer;color:#0f172a}.svi-fc.on{background:#0f172a;color:#fff;border-color:#0f172a}
.svi-strip{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));border-top:1px solid #eef2f7}.svi-cls{display:flex;flex-direction:column;gap:6px;align-items:flex-start;border:0;border-right:1px solid #eef2f7;border-bottom:1px solid #eef2f7;background:#fff;padding:12px;cursor:pointer;text-align:left;font:inherit}.svi-cls.on{background:#eff6ff;box-shadow:inset 0 0 0 2px #1d4ed8}
.svi-cl-n{font-size:12px;color:#64748b}.svi-cl-n b{color:#0f172a}.svi-cl-bar{display:block;width:100%;height:7px;background:#eef2f7;border-radius:4px;overflow:hidden}.svi-cl-bar i{display:block;height:100%;border-radius:4px}
.svi-cl-t{font-size:12px;font-weight:700}.svi-cl-t.ok{color:#047857}.svi-cl-t.warm{color:#b45309}.svi-cl-t.hot{color:#c2410c}.svi-cl-t.dead{color:#b91c1c}
.svi-cc{display:inline-block;background:var(--c);color:#fff;font-size:11px;font-weight:800;padding:1px 8px;border-radius:999px;white-space:nowrap;margin:1px 0}
.svi-st{display:inline-block;font-size:11px;font-weight:800;padding:2px 8px;border-radius:999px;white-space:nowrap}
.svi-chb{display:inline-block;font-size:10px;font-weight:800;padding:1px 6px;border-radius:5px}.svi-chb.gv{background:#ccfbf1;color:#115e59}.svi-chb.ff{background:#dbeafe;color:#1e3a8a}
.svi-scroll{overflow-x:auto}.svi-t{width:100%;border-collapse:collapse;font-size:13px}.svi-t th{background:#f1f5f9 !important;color:#475569 !important;-webkit-text-fill-color:#475569 !important;font-size:11px;font-weight:700;text-align:left;padding:9px 10px;white-space:nowrap}
.svi-t td{padding:8px 10px;border-top:1px solid #eef2f7;white-space:nowrap;vertical-align:middle;color:#0f172a}.svi-t .r{text-align:right;font-variant-numeric:tabular-nums}.svi-t .c{text-align:center}.svi-s{cursor:pointer;user-select:none}.svi-s.on{color:#1d4ed8 !important;-webkit-text-fill-color:#1d4ed8 !important}
.svi-click{cursor:pointer}.svi-click:hover td,.svi-click.open td{background:#f8fafc}.svi-sub{font-size:11px;color:#64748b}.svi-x{color:#1d4ed8;font-weight:800}.svi-ccs{white-space:normal !important;min-width:200px}
.svi-cv{font-weight:700}.svi-cv.ok{color:#047857}.svi-cv.warm{color:#b45309}.svi-cv.hot{color:#c2410c}
.svi-uc{white-space:nowrap;min-width:108px}.svi-used{display:inline-block;vertical-align:middle;width:64px;height:7px;border-radius:4px;background:#e2e8f0;overflow:hidden;margin-right:6px}.svi-used i{display:block;height:100%;border-radius:4px;background:#15803d}.svi-used.mid i{background:#d97706}.svi-used.low i{background:#dc2626}.svi-up{font-size:12px;font-variant-numeric:tabular-nums}
.svi-det td{background:#fff !important;padding:0 10px 10px !important;border-top:0 !important;white-space:normal !important}.svi-dbox{border:1px solid #bfdbfe;background:#eff6ff;border-radius:12px;padding:12px 14px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px}.svi-dbox p{margin:6px 0 0;font-size:13px;line-height:1.5}.svi-dl{font-size:13px;margin-top:6px}
.svi-mv{color:#c2410c}.svi-sh{color:#1d4ed8}.svi-okt{color:#047857}.svi-lnk{border:0;background:none;color:#1d4ed8;font-weight:700;font-size:12px;font-family:inherit;cursor:pointer;padding:0;margin-top:6px}
.svi-more{display:block;margin:10px auto;border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:6px 14px;font-weight:600;font-size:12px;font-family:inherit;cursor:pointer}.svi-empty{text-align:center;color:#64748b;padding:18px}.svi-note{font-size:12px;color:#475569;line-height:1.6;margin:0}
html[data-theme="dark"] .svi-bar,html[data-theme="dark"] .svi-k,html[data-theme="dark"] .svi-card,html[data-theme="dark"] .svi-cls,html[data-theme="dark"] .svi-seg button,html[data-theme="dark"] .svi-dd,html[data-theme="dark"] .svi-ddi{background:#0f172a;color:#e2e8f0;border-color:#334155}
html[data-theme="dark"] .svi-t td,html[data-theme="dark"] .svi-h h3,html[data-theme="dark"] .svi-k b{color:#e2e8f0}`;
    document.head.appendChild(s);
  }
  FF.aiSvi = { mount, load, _ui: ui, _finish: finish };
})(window.FF);
