/* KPI drill-down: click ANY KPI card → full breakdown of that number in a wide drawer.
   Example: "Latest day 1,000 tags" → kitne VC4 / VC5 / VC20…, GV Partner vs First Forward, Issuance vs
   Replacement, Chassis vs New VRN, class × type matrix, day-wise table, top TLs / agents, and the
   complete tag-level list (all 1,000 rows) with search + Excel download.

   Cards can describe themselves with data-kpi="src=ff&scope=day&date=2026-09-26&f=vc4":
     src   ff | gv | both            (which sheet(s))
     scope day | mtd | month | range | stock | agents | status | stockreport
     date  YYYY-MM-DD (day)   ym YYYY-MM (mtd/month)   from/to YYYY-MM-DD (range)
     f     vc4 | comm | vc20 | vc5p | repl | chassis | wrong | gv | ff
   Cards without data-kpi are understood from their title + the page they are on.

   🚨 CONVENTION (v3.37): pages that handle a card click THEMSELVES must mark the card with
   data-kpi-self="1".  app.js has one global delegated click handler for `.kpi, [data-kpi]`; without
   that marker a single click opens TWO drawers — the page's own drawer and this inferred one — and
   because this drawer is inferred from the card TITLE it ignores the page's period/flag, the last
   drawer wins and shows data unrelated to the card number.  The global handler skips any element
   inside `[data-kpi-self]`, so the page stays the single owner of that click.
   Existing examples: unusual.js anomaly cards (data-ua-flag) and agentSummary.js stock-age cards
   (data-as-age).  Settings → 🩺 Site diagnostics detects missing markers and can repair them
   site-wide (persisted attribute rules in localStorage `ff_diag_attr_repairs`). */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util;
  const esc = U.esc;
  const PAGE_SRC = { dashboard: 'ff', trend: 'ff', stock: 'ff', performance: 'ff', stockReport: 'ff', gvDashboard: 'gv', gvTrend: 'gv', gvStock: 'gv', gvStockReport: 'gv', gvPerformance: 'gv', home: 'both', tagIssued: 'both', compare: 'both', charts: 'both' };
  const malformedVrn = (r) => {
    if (/chassis/i.test(String(r && r.vrnType || ''))) return false;
    const value = String(r && r.vrn || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return !value || value.length < 6 || value.length > 13 || /^(0+|1+|9+|TEST|NA|NULL|NONE|UNKNOWN|UNAVAILABLE|XXXX|AAAA)/.test(value) || /(\d)\1{4,}/.test(value);
  };
  const FILTERS = {
    vc4: { label: 'VC4', fn: (r) => r.group === 'VC4' },
    comm: { label: 'Commercial (NVC4)', fn: (r) => r.group !== 'VC4' },
    vc20: { label: 'VC20', fn: (r) => r.group === 'VC20' },
    vc5p: { label: 'VC5+', fn: (r) => r.group === 'VC5+' },
    repl: { label: 'Replacement', fn: (r) => r.type === 'REPLACEMENT' },
    chassis: { label: 'Chassis', fn: (r) => /chassis/i.test(r.vrnType) },
    wrong: { label: 'Wrong / Invalid VRN', fn: (r) => r.ruleWrong !== undefined ? r.ruleWrong : /wrong/i.test(r.vrnType) || (!r.vrnRule && malformedVrn(r)) },
    gv: { label: 'GV Partner', fn: (r) => r.channel === 'GV Partner' },
    ff: { label: 'First Forward', fn: (r) => r.channel !== 'GV Partner' }
  };
  const clsNum = (c) => { const m = /\d+/.exec(String(c)); return m ? parseInt(m[0], 10) : 999; };   // 'VC4/20' sorts as 4
  /** f can be a comma list, e.g. "ff,vc4" = First Forward channel AND VC4. */
  function filterOf(f) {
    const list = String(f || '').split(',').map((x) => x.trim()).filter((x) => FILTERS[x]);
    if (!list.length) return null;
    return { label: list.map((x) => FILTERS[x].label).join(' + '), fn: (r) => list.every((x) => FILTERS[x].fn(r)) };
  }
  const state = { spec: null, rows: null, raw: null, rawQuery: '', history: [] };
  // 📁 v3.125.81 — file naam: "<agent / TL / title> - <kya: Chassis / VC4 / Replacement / All issuance> - <from_to>.csv"
  function kdFileName(kind, ext) {
    const sp = state.spec || {}, p = state.period || {};
    const who = sp.agent || sp.tl || (U.$('#drawer-title') || {}).textContent || sp.title || 'KPI';
    const what = [];
    const filt = filterOf(sp.f); if (filt) what.push(filt.label);
    if (sp.group) what.push(String(sp.group).replace(/^COMM$/i, 'Commercial'));
    if (sp.cls) what.push(String(sp.cls).replace(/,/g, '+'));
    if (sp.vrnKind) what.push({ chassis: 'Chassis', wrong: 'Wrong VRN', new: 'New VRN' }[sp.vrnKind] || sp.vrnKind);
    if (sp.vrnBucket) what.push(sp.vrnBucket);
    if (sp.type === 'REPLACEMENT') what.push('Replacement'); else if (sp.type === 'NOT_REPLACEMENT') what.push('Issuance');
    if (sp.scope === 'stock') what.push('Stock');
    if (sp.date) what.push(sp.date);
    if (!what.length) what.push(sp.scope === 'stock' ? 'Stock' : 'All issuance');
    const when = p.from && p.to ? (p.from === p.to ? p.from : `${p.from}_to_${p.to}`) : U.stamp();
    const clean = (v) => String(v || '').replace(/\s*·\s*(GV|FF) (agent|TL)\s*$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
    return `${[clean(who), clean([...new Set(what)].join(' + ')), kind].filter(Boolean).join(' - ')} - ${when}.${ext}`;
  }

  // ---- 📅 month helpers (v3.31) -------------------------------------------------------------
  /** "Sep" · "September" · "Sep 2026" · "September-26" · "2026-09" · "2026-09-30" → "YYYY-MM".
      Saal na ho to sabse naya saal jisme month aaj se aage na ho. Pehle Performance card ym=September bhejta
      tha → drawer me "NaN undefined NaN" + 0 tags dikhte the. */
  function normYm(value) {
    const t = String(value || '').trim();
    if (!t) return '';
    let m = t.match(/^(\d{4})-(\d{1,2})/);
    if (m) return `${m[1]}-${U.pad2(+m[2])}`;
    const viaUtil = U.parseMonthKey ? U.parseMonthKey(t) : null;
    if (viaUtil && /^\d{4}-\d{2}$/.test(viaUtil)) return viaUtil;
    m = t.match(/^([A-Za-z]{3,9})\.?$/);
    if (m) {
      const mi = U.MONTHS.findIndex((x) => x.toLowerCase() === m[1].slice(0, 3).toLowerCase());
      if (mi < 0) return '';
      const now = new Date();
      let y = now.getFullYear();
      if (mi > now.getMonth()) y -= 1;
      return `${y}-${U.pad2(mi + 1)}`;
    }
    return '';
  }
  /** Channel ka DATA month (FF kal tak ka data · GV live) — "is month" / "last month" isi se. */
  function dataYm(src) {
    try {
      const ff = U.channelBasis ? U.channelBasis('ff').ym : U.reportYm();
      const gv = U.channelBasis ? U.channelBasis('gv').ym : U.reportYm();
      return src === 'ff' ? ff : src === 'gv' ? gv : (ff > gv ? ff : gv);
    } catch { return U.reportYm(); }
  }
  const LAST_MONTH_RE = /\b(last|prev(ious)?|pichh?l[ae]|pichhle)\s+(full\s+)?(month|mahin[ae])\b|\blast\s+full\b|\bLM\b/i;
  /** Title me month ka naam (shuru me, ya "<month> issued / total / MTD") → YYYY-MM. "vs Aug" jaisa comparison nahi. */
  function monthFromTitle(title) {
    const t = String(title || '');
    const names = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
    const m = t.match(new RegExp(`^\\s*(?:[^\\w\\s]+\\s*)?(${names})\\b[\\s'-]*(\\d{4})?`, 'i'))
      || t.match(new RegExp(`(?<!vs\\.?\\s)\\b(${names})\\b[\\s'-]*(\\d{4})?\\s+(?:issued|issuance|total|mtd|tags)\\b`, 'i'));
    if (!m) return '';
    return normYm(m[2] ? `${m[1].slice(0, 3)} ${m[2]}` : m[1]);
  }
  const todayKey = () => U.dateKey(new Date());
  const yesterdayKey = () => { const d = new Date(); d.setDate(d.getDate() - 1); return U.dateKey(d); };

  // ---- spec -----------------------------------------------------------------------------------
  function currentPage() { const m = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]; return m || 'home'; }
  function inferSpec(card) {
    const page = currentPage();
    const title = (card.dataset.kpiTitle || (U.$('.kpi-title', card) || {}).textContent || '').trim();
    // <br> se alag hui lines ("…today excluded" <br> "Report till…") chipak na jaayein — drawer ki 📌 line me ' · ' se jodo.
    const footEl = U.$('.kpi-foot', card);
    let foot = '';
    if (footEl) {
      if (typeof footEl.cloneNode === 'function') { const c = footEl.cloneNode(true); c.querySelectorAll('br').forEach((b) => b.replaceWith(' · ')); foot = c.textContent || ''; } else foot = footEl.textContent || '';
    }
    const t = `${title} ${card.dataset.kpiScope || ''}`;
    const spec = { src: PAGE_SRC[page] || 'both', title, page };
    if (/\bGV\b/i.test(title) && !/vs|share|compare/i.test(title) && spec.src === 'both') spec.src = 'gv';
    if (/\bFF\b|first forward/i.test(title) && !/vs|share|compare/i.test(title) && spec.src === 'both') spec.src = 'ff';
    const stockPage = /^(stock|gvStock|stockReport|gvStockReport)$/.test(page);
    const issuanceWord = /issued|issuance|\bmtd\b|today|aaj|tags issued|activation/i.test(t);
    const monthHit = monthFromTitle(title);
    if (/stock|inventory|cover/i.test(t) || (stockPage && !issuanceWord && /class|tl|agent|stock|cover|days/i.test(t))) {
      spec.scope = page === 'stockReport' || page === 'performance' ? 'stockreport' : 'stock';
      // "Agents with Stock" / "TLs with Stock" → ginti = itne holders · list wahi
      if (/agents?\s+(with|holding)\s+stock|agents?\s+holding/i.test(t)) { spec.scope = 'stock'; spec.holders = 'agents'; }
      else if (/\btls?\s+(with|holding)\s+stock/i.test(t)) { spec.scope = 'stock'; spec.holders = 'tls'; }
    } else if (/\b(high|medium|low)\b[^·]*priority|priority\s*(high|level)?\b/i.test(t)) {
      spec.scope = 'people'; const lv = t.match(/\b(high|medium|low)\b/i); spec.level = lv ? lv[1][0].toUpperCase() + lv[1].slice(1).toLowerCase() : 'High';
    } else if (/\binactive\b/i.test(t)) { spec.scope = 'people'; spec.state = 'inactive'; }
    else if (/\bdirect\b/i.test(t) && /agent/i.test(t)) { spec.scope = 'people'; spec.state = 'direct'; }
    else if (/agents?\s*\((gv\s+)?report\)|report\)\s*$/i.test(t) && /agent/i.test(t)) { spec.scope = 'people'; }
    else if (LAST_MONTH_RE.test(t) && !/\bvs\b|growth|compare|same period/i.test(title)) { spec.scope = 'month'; spec.ym = U.prevMonthKey(dataYm(spec.src)); }
    else if (monthHit) { spec.ym = monthHit; spec.scope = monthHit === dataYm(spec.src) ? 'mtd' : 'month'; }
    else if (/agents?/i.test(t) && !/top agent/i.test(t)) spec.scope = 'agents';
    else if (/activated|hotlist|status/i.test(t)) spec.scope = 'status';
    else if (/\byesterday\b|\bkal\b/i.test(t)) { spec.scope = 'day'; spec.date = yesterdayKey(); }
    else if (/\btoday\b|\baaj\b/i.test(t)) { spec.scope = 'day'; spec.date = todayKey(); }
    else if (/\b(mon|tue|wed|thu|fri|sat|sun)\w*\s+vs\s+last\s+week/i.test(t)) spec.scope = 'day';
    else if (/latest|last day|selected day|\b\d{1,2}\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\b/i.test(t)) spec.scope = 'day';
    else spec.scope = 'mtd';
    const dm = t.match(/(\d{1,2})\s?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s?(\d{4})?/i);
    if (spec.scope === 'day' && dm) {
      const y = dm[3] ? Number(dm[3]) : new Date().getFullYear();
      const m = U.MONTHS.findIndex((x) => x.toLowerCase() === dm[2].slice(0, 3).toLowerCase());
      if (m >= 0) spec.date = `${y}-${U.pad2(m + 1)}-${U.pad2(Number(dm[1]))}`;
    }
    if (/replacement/i.test(title)) spec.f = 'repl';
    else if (/chassis/i.test(title)) spec.f = 'chassis';
    else if (/wrong vrn/i.test(title)) spec.f = 'wrong';
    else if (/commercial|nvc4/i.test(title) && !/vc4 vs|vs commercial/i.test(title)) spec.f = 'comm';
    else if (/\bVC4\b/i.test(title) && !/commercial/i.test(title)) spec.f = 'vc4';
    else if (/\bVC20\b/i.test(title)) spec.f = 'vc20';
    // Dashboard = sirf EIR (GV = master ID wali rows): uske cards ka drawer bhi EIR-only, GV Master ka plus nahi.
    if (page === 'dashboard' && (spec.src === 'both' || spec.src === 'gv')) spec.eir = '1';
    spec.foot = foot;
    return spec;
  }
  function specFrom(card) {
    const base = inferSpec(card);
    if (card.dataset.kpi) {
      const p = new URLSearchParams(card.dataset.kpi);
      p.forEach((v, k) => { base[k] = v; });
    }
    if (base.ym) base.ym = normYm(base.ym) || base.ym;
    // 📌 card ki apni value — drawer ke top par wahi number dikhta hai (derived numbers ke liye bhi)
    const valueEl = U.$('.kpi-value', card) || card.querySelector('strong, b');
    base.cardValue = (card.dataset.kpiValue || (valueEl ? valueEl.textContent : '') || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (FF.pages.tagIssued && currentPage() === 'tagIssued' && FF.pages.tagIssued.selection) {
      const sel = FF.pages.tagIssued.selection();
      if (sel && !card.dataset.kpi) { if (sel.from && sel.to && sel.from !== sel.to) { base.scope = base.scope === 'day' || base.scope === 'mtd' ? 'range' : base.scope; base.from = sel.from; base.to = sel.to; } else if (sel.date) { if (base.scope === 'mtd' || base.scope === 'day') base.scope = 'day'; base.date = sel.date; } }
    }
    return base;
  }

  // ---- data -----------------------------------------------------------------------------------
  function gvIssuanceRows() {
    const G = FF.gv;
    if (!G || !G.issuanceRows) return [];
    return G.issuanceRows().map((r) => ({ ...r, raw: null }));
  }
  /** spec.eir=1 → sirf EIR sheet (store daily): GV = EIR me master ID wali rows (5845036), GV Master ka koi plus nahi.
   *  Home / Dashboard ke month cards isi se bante hain, isliye unka drawer bhi isi mode me khulta hai. */
  const eirOnlySpec = (spec) => !!spec && String(spec.eir || '') === '1';
  async function issuanceRows(src, spec) {
    const eirOnly = eirOnlySpec(spec);
    // GV TL / agent card aur uska click ek hi tag-level source use karein. GV Master column R
    // (GV TL ID) se TL rows seedha chune jaate hain; EIR ke grouped totals ko unke upar add nahi karte.
    if (src === 'gv' && spec && FF.gv && !eirOnly) {
      const G = FF.gv;
      let master = G.get && G.get('master');
      if (!Array.isArray(master) && G.need) {
        try { master = await G.need('master', { only: true }); } catch { master = null; }
      }
      if (Array.isArray(master)) {
        let scoped = null;
        if ((spec.agent || spec.agentId) && (spec.tlId || spec.tl) && typeof G.tlIssuanceRows === 'function') {
          const teamRows = G.tlIssuanceRows(spec.tlId, spec.tl);
          if (Array.isArray(teamRows) && teamRows.length) {
            const wantedIds = [spec.agentId].filter(Boolean).map((v) => String(v).toUpperCase().replace(/[.]0+$/, '').replace(/\s+/g, ''));
            const wantedNames = [spec.agent].filter(Boolean).map((v) => String(v).toUpperCase().replace(/\s+/g, ' '));
            scoped = teamRows.filter((r) => (wantedIds.length && wantedIds.includes(String(r.agentId || '').toUpperCase().replace(/[.]0+$/, '').replace(/\s+/g, ''))) || (!wantedIds.length && wantedNames.includes(String(r.agentName || '').toUpperCase().replace(/\s+/g, ' '))));
          }
        } else if ((spec.agent || spec.agentId) && typeof G.agentIssuanceRows === 'function') {
          scoped = G.agentIssuanceRows(spec.agentId, spec.agent);
        } else if ((spec.tl || spec.tlId) && typeof G.tlIssuanceRows === 'function') {
          scoped = G.tlIssuanceRows(spec.tlId, spec.tl);
        }
        if (Array.isArray(scoped)) return scoped.map((r) => ({ ...r, raw: null }));
      }
    }
    if (FF.store.settled) { try { await FF.store.settled(15000, 'config-only'); } catch { /* ignore */ } }   // settings (columns) aa jaayein
    let daily = null;
    try { daily = await FF.store.need('daily'); } catch { daily = null; }   // sirf daily — naye columns se bana hua (remaining slow datasets ka wait nahi)
    // v3.125.51 — EIR load fail / abhi aa raha ho to 0 mat dikhao (card par number, drawer me 0 — galat lagta tha):
    // ek baar aur koshish, phir bhi na mile to saaf error (drawer me ↻ retry).
    if (!Array.isArray(daily)) {
      try { daily = await FF.store.need('daily'); }
      catch {
        await new Promise((r) => setTimeout(r, 2500));
        try { daily = await FF.store.need('daily'); }
        catch (err) { throw new Error(`The EIR (First Forward) sheet has not loaded yet — Google is slow. Reopen in a while. (${(err && err.message) || err})`); }
      }
    }
    if (eirOnly && FF.model && FF.model.eirOnlyDaily) daily = FF.model.eirOnlyDaily(daily);   // GV Master ka aaj ka live bhi nahi
    // 🟩 GV ka aaj ka data GV Master se aata hai (model/gv layer ise already splice karta hai),
    // 🟦 FF ka data EIR se. Isliye yahan sirf channel split aur T+1 lag filter hota hai.
    let rows = (daily || []).filter((r) => src === 'both' || (src === 'gv' ? r.channel === 'GV Partner' : r.channel !== 'GV Partner'));
    // 🩹 GV ka ledger = gv layer (EIR + GV Master ka per-tag supplement). Store ke GV rows usi layer se
    // bante hain, tab bhi Master ka jo hissa EIR me missing tha wo sirf `gv.issuanceRows()` me milta hai —
    // isliye GV rows ko wahin se lo, warna KPI ka number (GV Master) aur drill (sirf EIR) alag-alag dikhte hain.
    if (!eirOnly && (src === 'gv' || src === 'both') && FF.gv && typeof FF.gv.issuanceRows === 'function') {
      const gvRows = FF.gv.issuanceRows();
      if (Array.isArray(gvRows) && gvRows.length) {
        const mapGv = (r) => ({
          key: r.key || (r.date ? U.dateKey(r.date) : ''), ym: r.ym, day: r.day, cls: r.cls, group: r.group,
          type: r.type || 'ISSUANCE', status: r.status || '', tagType: r.tagType || r.vrnType || '', vrnType: r.vrnType || r.tagType || '',
          channel: 'GV Partner', agentName: r.agentName || '', agentId: r.agentId || '', tlName: r.tlName || '', tlId: r.tlId || '',
          tagId: r.tagId || '', vrn: r.vrn || '', n: r.n || 1
        });
        rows = rows.filter((r) => r.channel !== 'GV Partner').concat(gvRows.map(mapGv));
      }
    }
    // 🔁 FF issuance T+1 — jo FF date abhi reported nahi hai (aaj) wo FF/both counts me nahi.
    //    GV rows live rehti hain, isliye lag sirf First Forward par lagta hai.
    if (FF.filters && FF.filters.ffLagOn && FF.filters.ffLagOn()) return rows.filter((r) => FF.filters.ffVisible(r));
    return rows;
  }
  /** Kis date tak FF reported hai — note ke liye. */
  const ffPendingNote = (spec) => eirOnlySpec(spec)
    ? `<p class="dim small">🔁 <b>Source:</b> the <b>EIR sheet</b> only (T+1 — data up to yesterday). GV = EIR rows with master ID ${esc(FF.config.eir.gvMasterId || '5845036')}, everything else is First Forward. GV Master is not added on top, so the card number and this list never double count.</p>`
    : (FF.filters && FF.filters.ffLagOn && FF.filters.ffLagOn())
    ? `<p class="dim small">🔁 <b>Sources:</b> First Forward ka aaj ka issuance <b>EIR</b> from (T+1 — arrives tomorrow), the GV Partner issuance for today <b>GV Master</b> from the sheet (live). The ledger of older days is EIR.</p>` : '';
  function latestKey(rows) { return rows.reduce((m, r) => (r.key > m ? r.key : m), ''); }
  function period(spec, rows) {
    const latest = latestKey(rows);
    if (spec.scope === 'range' && spec.from && spec.to) return { from: spec.from, to: spec.to };
    if (spec.scope === 'day') { const d = spec.date || latest; return { from: d, to: d }; }
    if (spec.scope === 'month') {
      const ym = spec.ym || U.prevMonthKey(dataYm(spec.src));
      return { from: `${ym}-01`, to: `${ym}-${U.pad2(U.daysInMonth(ym))}` };
    }
    const ym = spec.ym || ((spec.tl || spec.tlId || spec.agent || spec.agentId) ? dataYm(spec.src) : (latest ? latest.slice(0, 7) : U.reportYm()));
    const lastDay = latest && latest.startsWith(ym) ? latest : `${ym}-${U.pad2(U.daysInMonth(ym))}`;
    return { from: `${ym}-01`, to: lastDay };
  }
  function previousPeriod(p) {
    const a = U.fromDateKey(p.from), b = U.fromDateKey(p.to);
    const days = Math.round((b - a) / 86400e3) + 1;
    if (p.from.endsWith('-01') && days > 1) {
      // month-to-date → last month same period
      const ym = U.prevMonthKey(p.from.slice(0, 7));
      const endDay = Math.min(Number(p.to.slice(8)), U.daysInMonth(ym));
      return { from: `${ym}-01`, to: `${ym}-${U.pad2(endDay)}`, label: `${U.labelYM(ym)} same period` };
    }
    const pa = new Date(a); pa.setDate(pa.getDate() - days);
    const pb = new Date(b); pb.setDate(pb.getDate() - days);
    return { from: U.dateKey(pa), to: U.dateKey(pb), label: days === 1 ? `previous day (${U.labelDate(pa)})` : `previous ${days} days` };
  }
  const inP = (r, p) => r.key >= p.from && r.key <= p.to;
  const classKey = (value) => { const text = String(value || '').toUpperCase().replace(/\s+/g, ''); return /^\d+$/.test(text) ? `VC${text}` : text; };
  // 🧮 TVC (tag vehicle class) — CCH classes fold into their TVC via Settings → TVC mapping
  // (VC4+VC20 → VC4/20, VC5+VC9 → VC5, VC6+VC8+VC11 → VC6, VC7+VC10 → VC7, VC12+VC13+VC14 → VC12, VC16+VC17 → VC16).
  const tvcGroups = () => (FF.config.tvcGroups || []).map((g) => {
    const t = String(g.tvc).replace(/^VC/i, '');
    const cch = [...new Set([`VC${t}`, ...(g.cch || []).map(classKey)])];
    return { label: t === '4' ? 'VC4/20' : `VC${t}`, cch };
  });
  const tvcOf = (cls) => { const k = classKey(cls); if (!k) return '—'; const g = tvcGroups().find((x) => x.cch.includes(k)); return g ? g.label : k; };
  /** Drill filter for a TVC row = all its CCH classes (comma list — the row filter accepts that). */
  const tvcCls = (label) => { const g = tvcGroups().find((x) => x.label === label); return g ? g.cch.join(',') : label; };
  const personKey = (value) => String(value || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  function rowMatchesSpec(r, spec) {
    const groupFilter = filterOf(spec.f);
    if (groupFilter && !groupFilter.fn(r)) return false;
    if (spec.tagId && String(r.tagId || '').trim().toUpperCase() !== String(spec.tagId).trim().toUpperCase()) return false;
    // dow = weekday (0=Sun…6=Sat) — "Expected Today" (pichhle same-weekday ka average) jaise cards ke liye
    if (spec.dow !== undefined && spec.dow !== '' && r.key && new Date(`${r.key}T00:00:00`).getDay() !== Number(spec.dow)) return false;
    if (spec.vrn && String(r.vrn || '').toUpperCase().replace(/[^A-Z0-9]/g, '') !== String(spec.vrn).toUpperCase().replace(/[^A-Z0-9]/g, '')) return false;
    const wantedGroup = String(spec.group || '').trim().toUpperCase();
    if (wantedGroup === 'VC4' && r.group !== 'VC4') return false;
    if (/^(COMM|COMMERCIAL|NVC4)$/.test(wantedGroup) && r.group === 'VC4') return false;
    if (spec.cls && !String(spec.cls).split(',').some((c) => classKey(r.cls) === classKey(c))) return false;
    if (spec.type === 'REPLACEMENT' && r.type !== 'REPLACEMENT') return false;
    if (spec.type === 'NOT_REPLACEMENT' && r.type === 'REPLACEMENT') return false;
    if (spec.vrnBucket && vrnBucket(r.vrnType) !== spec.vrnBucket) return false;
    // vrnKind: same rules as the Chassis / New-VRN stat chips (so a chip's number == the rows it opens)
    if (spec.vrnKind === 'chassis' && !/chassis/i.test(String(r.vrnType || ''))) return false;
    if (spec.vrnKind === 'wrong' && !/wrong/i.test(String(r.vrnType || ''))) return false;
    if (spec.vrnKind === 'new' && (/chassis/i.test(String(r.vrnType || '')) || /wrong/i.test(String(r.vrnType || '')))) return false;
    if ((spec.tl || spec.tlId) && !(spec.agent || spec.agentId)) {
      const wantTl = personKey(spec.tl);
      const wantId = personKey(spec.tlId);
      const matchName = wantTl && (personKey(r.tlName) === wantTl || personKey(r.agentName) === wantTl);
      const matchId = wantId && (personKey(r.tlId) === wantId || personKey(r.agentId) === wantId);
      if (!matchName && !matchId) return false;
    } else if (spec.tl && String(r.tlName || '').trim() && !/^direct$/i.test(String(r.tlName || '').trim())) {
      const wantTl = personKey(spec.tl);
      const wantId = personKey(spec.tlId);
      const matchName = wantTl && (personKey(r.tlName) === wantTl || personKey(r.agentName) === wantTl);
      const matchId = wantId && (personKey(r.tlId) === wantId || personKey(r.agentId) === wantId);
      if (!matchName && !matchId) return false;
    }
    if (spec.channel === 'gv' && r.channel !== 'GV Partner') return false;
    if (spec.channel === 'ff' && r.channel === 'GV Partner') return false;
    // 🔎 v3.125.262 — Tag Issued search (pf=1): agent ka naam / ID strict match (FF EIR rows me bhi)
    if (String(spec.pf || '') === '1' && (spec.agent || spec.agentId)) {
      const wa = personKey(spec.agent), wi = personKey(spec.agentId);
      if (!((wa && personKey(r.agentName) === wa) || (wi && personKey(r.agentId) === wi))) return false;
    }
    return true;
  }
  function tally(rows, keyFn) {
    const m = new Map();
    rows.forEach((r) => { const k = keyFn(r) || '—'; m.set(k, (m.get(k) || 0) + r.n); });
    return m;
  }
  const total = (rows) => rows.reduce((a, r) => a + r.n, 0);
  const vrnBucket = (v) => { const s = String(v || '').trim(); if (!s) return 'Not given'; if (/chassis/i.test(s)) return 'Chassis'; if (/wrong/i.test(s)) return 'Wrong VRN'; if (/new|vrn|regist/i.test(s)) return `New / VRN (${s})`; return s; };

  // ---- html helpers ---------------------------------------------------------------------------
  const pct = (v, t) => U.fmtPct(U.pctOf(v, t), v && t && v / t < 0.01 ? 2 : 1);
  function breakdownTable(title, cur, prev, totalCur, opts = {}) {
    const keys = [...new Set([...cur.keys(), ...(prev ? prev.keys() : [])])];
    const sorted = opts.sortCls ? keys.sort((a, b) => clsNum(a) - clsNum(b)) : keys.sort((a, b) => (cur.get(b) || 0) - (cur.get(a) || 0));
    if (!sorted.length) return '';
    const max = Math.max(1, ...sorted.map((k) => cur.get(k) || 0));
    return `<section class="kd-sec"><h4>${title}</h4><table class="tbl compact kd-tbl"><thead><tr><th>${esc(opts.head || 'Item')}</th><th class="num">Count</th><th class="num">Share</th>${prev ? `<th class="num">${esc(opts.prevLabel || 'Previous')}</th><th class="num">Change</th>` : ''}<th class="kd-bar-col"></th></tr></thead><tbody>
      ${sorted.map((k) => { const v = cur.get(k) || 0, pv = prev ? (prev.get(k) || 0) : null; const drill = opts.drill && opts.drill(k); return `<tr${drill ? ` class="clickable" data-kd-spec='${specAttr(drill)}' title="Click to open ${esc(k)} details"` : ''}><td><b>${esc(k)}</b></td><td class="num"><b>${U.fmt(v)}</b></td><td class="num">${pct(v, totalCur)}</td>${prev ? `<td class="num">${U.fmt(pv)}</td><td class="num">${U.deltaHtml(U.growth(v, pv), { decimals: 0 })}</td>` : ''}<td class="kd-bar-col"><span class="kd-bar" style="width:${(v / max) * 100}%"></span></td></tr>`; }).join('')}
      <tr class="kd-total"><td>Total</td><td class="num">${U.fmt(totalCur)}</td><td class="num">100%</td>${prev ? `<td class="num">${U.fmt([...prev.values()].reduce((a, b) => a + b, 0))}</td><td></td>` : ''}<td></td></tr></tbody></table></section>`;
  }
  function matrix(title, rows, rowFn, colFn, opts = {}) {
    const rk = [...new Set(rows.map(rowFn))].sort((a, b) => (opts.sortCls ? clsNum(a) - clsNum(b) : String(a).localeCompare(String(b))));
    const ck = [...new Set(rows.map(colFn))].sort();
    if (!rk.length || !ck.length) return '';
    const cell = new Map();
    rows.forEach((r) => { const k = `${rowFn(r)}\u0001${colFn(r)}`; cell.set(k, (cell.get(k) || 0) + r.n); });
    const colTot = ck.map((c) => rows.filter((r) => colFn(r) === c).reduce((a, r) => a + r.n, 0));
    return `<section class="kd-sec"><h4>${title}</h4><div class="table-wrap"><table class="tbl compact kd-tbl"><thead><tr><th>${esc(opts.head || '')}</th>${ck.map((c) => `<th class="num">${esc(c)}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
      ${rk.map((r) => { const vals = ck.map((c) => cell.get(`${r}\u0001${c}`) || 0); const drill = opts.drillRow && opts.drillRow(r); return `<tr${drill ? ` class="clickable" data-kd-spec='${specAttr(drill)}' title="Click to open ${esc(r)} details"` : ''}><td><b>${esc(r)}</b></td>${vals.map((v, i) => { const cellDrill = opts.drillCell && opts.drillCell(r, ck[i]); return `<td class="num"${cellDrill ? ` data-kd-spec='${specAttr(cellDrill)}' title="Click to open this breakdown"` : ''}>${v ? U.fmt(v) : '<span class="dim">0</span>'}</td>`; }).join('')}<td class="num"><b>${U.fmt(vals.reduce((a, b) => a + b, 0))}</b></td></tr>`; }).join('')}
      <tr class="kd-total"><td>Total</td>${colTot.map((v) => `<td class="num">${U.fmt(v)}</td>`).join('')}<td class="num">${U.fmt(colTot.reduce((a, b) => a + b, 0))}</td></tr></tbody></table></div></section>`;
  }
  /** 👥 TL team stock — TL name header, TL's own row first, every agent: name, ID, class-wise counts, grand total. */
  function teamStockTable(rows, spec, ch) {
    const tlName = U.clean(spec.tl || spec.tlName), tlId = personKey(spec.tlId);
    const list = (rows || []).filter((r) => Number(r.n) > 0 || r.n === 0);
    if (!list.length) return '';
    const classes = [...new Set(list.map((r) => classKey(r.cls) || '—'))].sort((a, b) => clsNum(a) - clsNum(b));
    const people = new Map();
    list.forEach((r) => {
      const key = personKey(r.agentId) ? `#${personKey(r.agentId)}` : personKey(r.agentName);
      const v = people.get(key) || { name: U.clean(r.agentName), id: U.clean(r.agentId), by: new Map(), n: 0 };
      const c = classKey(r.cls) || '—', n = Number(r.n) || 0;
      v.by.set(c, (v.by.get(c) || 0) + n); v.n += n;
      if (!v.id && r.agentId) v.id = U.clean(r.agentId);
      people.set(key, v);
    });
    const isSelf = (v) => (!!tlId && personKey(v.id) === tlId) || (!!tlName && personKey(v.name) === personKey(tlName));
    const all = [...people.values()].sort((a, b) => Number(isSelf(b)) - Number(isSelf(a)) || b.n - a.n);
    const colTot = classes.map((c) => all.reduce((a, v) => a + (v.by.get(c) || 0), 0));
    const grand = all.reduce((a, v) => a + v.n, 0);
    const cls = (c) => `p${classes.indexOf(c) % 8}`;
    const head = classes.map((c) => `<th class="num tm-${cls(c)}">${esc(c)}</th>`).join('');
    const body = all.map((v, i) => {
      const self = isSelf(v);
      const go = v.name ? ` class="tm-name" data-tm-go="${esc(v.name)}" data-id="${esc(v.id)}" data-ch="${esc(ch)}" role="button" tabindex="0" title="Open in Master Search"` : ' class="tm-name"';
      return `<tr class="${self ? 'tm-self' : ''}"><td>${self ? '👑' : i}</td><td><span${go}>${esc(v.name || '—')}</span>${self ? ' <span class="tm-tag">TL own</span>' : ''}</td><td class="tm-id">${esc(v.id || '—')}</td>${classes.map((c) => `<td class="num tm-${cls(c)}">${v.by.get(c) ? U.fmt(v.by.get(c)) : '<span class="dim">·</span>'}</td>`).join('')}<td class="num tm-tot">${U.fmt(v.n)}</td></tr>`;
    }).join('');
    return `<section class="kd-sec tm-sec"><div class="tm-head"><span class="tm-title">👥 ${esc(tlName || spec.tlId || 'TL')} · team stock</span><span class="tm-sub">${U.fmt(all.length)} people · <b>${U.fmt(grand)}</b> in stock</span></div>
      <div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl tm-tbl"><thead><tr><th>#</th><th>Name</th><th>ID</th>${head}<th class="num">Total</th></tr></thead><tbody>${body}
      <tr class="kd-total tm-grand"><td></td><td>Total</td><td></td>${colTot.map((v) => `<td class="num">${U.fmt(v)}</td>`).join('')}<td class="num tm-tot">${U.fmt(grand)}</td></tr></tbody></table></div></section>`;
  }
  /** data-kd-spec ke liye safe JSON (single quote escape) — drawer ke andar se filter badalne ke liye. */
  const specAttr = (obj) => esc(JSON.stringify(obj)).replace(/'/g, '&#39;');
  const stat = (label, value, sub, cls, drill) => `<div class="kd-stat ${cls || ''}${drill ? ' clickable kpi-clickable' : ''}"${drill ? ` data-kd-spec='${specAttr(drill)}' title="Click to open ${esc(label)} details"` : ''}><span>${esc(label)}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;

  // ---- issuance drill-down ---------------------------------------------------------------------
  function gvSheetContext(spec, p, ledgerTot) {
    if (!spec || !(spec.src === 'gv' || spec.channel === 'gv')) return null;
    if (['day', 'range', 'week', 'all'].includes(spec.scope)) return null;
    const isTl = !!(spec.tl || spec.tlId) && !(spec.agent || spec.agentId);
    const isAgent = !!(spec.agent || spec.agentId);
    if (!isTl && !isAgent) return null;
    // Nested agent rows from a TL's GV drawer already came from that TL's GV Master R team slice.
    // Do not let the agent's global GV REPORT snapshot replace this parent-scoped detail total.
    if (isAgent && (spec.tl || spec.tlId) && FF.gv && typeof FF.gv.tlIssuanceRows === 'function') {
      const parentRows = FF.gv.tlIssuanceRows(spec.tlId, spec.tl);
      if (Array.isArray(parentRows) && parentRows.length) return null;
    }
    const MP = FF.masterProfile;
    if (!MP || typeof MP.quick !== 'function') return null;
    const name = (isTl ? spec.tl : spec.agent) || '';
    const id = (isTl ? spec.tlId : spec.agentId) || '';
    let prof = null;
    try {
      prof = MP.quick({ kind: isTl ? 'gv-tl' : 'gv-agent', name, sub: id, id, tlSet: new Set(), classMap: new Map(), bars: new Set() });
    } catch { prof = null; }
    if (!prof || !prof.found) return null;
    const ym = (p && p.from ? p.from.slice(0, 7) : '') || spec.ym || U.reportYm();
    const nowYm = (prof.months && prof.months.cur) || U.reportYm();
    const prevYm = (prof.months && prof.months.last) || U.prevMonthKey(nowYm);
    const periodKey = ym === nowYm ? 'cur' : ym === prevYm ? 'last' : '';
    if (!periodKey) return null;
    const bins = prof.groupBins && prof.groupBins[periodKey];
    const prevBins = periodKey === 'cur' && prof.groupBins ? prof.groupBins.last : null;
    const snapshots = isTl && MP.gvTlSnapshot ? MP.gvTlSnapshot(spec.tl || prof.name, spec.tlId || prof.id) : null;
    const reportSnap = snapshots && snapshots[periodKey];
    const prevSnap = periodKey === 'cur' && snapshots ? snapshots.last : null;
    const masterTlSource = isTl && prof.issuanceSources && prof.issuanceSources[periodKey] === 'GV Master · GV TL ID';
    const previousMasterSource = isTl && prof.issuanceSources && prof.issuanceSources.last === 'GV Master · GV TL ID';
    const reportValues = (snapshot, key) => {
      if (isTl && masterTlSource && key === periodKey) {
        const totals = prof.totals || {};
        const prefix = key === 'cur' ? 'cur' : 'last';
        return { vc4: Number(totals[`${prefix}Vc4`]) || 0, comm: Number(totals[`${prefix}Comm`]) || 0, total: Number(totals[`${prefix}Total`]) || 0 };
      }
      if (isTl && key === 'last' && previousMasterSource) {
        const totals = prof.totals || {};
        return { vc4: Number(totals.lastVc4) || 0, comm: Number(totals.lastComm) || 0, total: Number(totals.lastTotal) || 0 };
      }
      if (snapshot && snapshot.total !== null && snapshot.total !== undefined) return {
        vc4: snapshot.vc4 == null ? null : Number(snapshot.vc4),
        comm: snapshot.comm == null ? null : Number(snapshot.comm),
        total: Number(snapshot.total)
      };
      return null;
    };
    const currentValues = reportValues(reportSnap, periodKey);
    const previousValues = periodKey === 'cur' ? reportValues(prevSnap, 'last') : null;
    const hasSource = masterTlSource || (bins && bins.source === 'GV REPORT sheet') || !!currentValues;
    if (!hasSource) return null;
    const fullVc4 = currentValues && currentValues.vc4 != null ? Number(currentValues.vc4) : Number((bins && bins.VC4) ?? 0);
    const fullVc20 = Number((bins && bins.VC20) ?? 0);
    const fullVc5p = Number((bins && bins['VC5+']) ?? 0);
    const fullComm = currentValues && currentValues.comm != null ? Number(currentValues.comm) : Number((bins && (bins.VC20 + bins['VC5+'])) ?? (fullVc20 + fullVc5p));
    const fullTotal = currentValues && currentValues.total != null ? Number(currentValues.total) : Number((bins && bins.total) ?? (fullVc4 + fullComm));
    const hasPrevSource = !!previousValues || !!(prevBins && prevBins.source);
    const pFullVc4 = hasPrevSource ? (previousValues && previousValues.vc4 != null ? Number(previousValues.vc4) : Number((prevBins && prevBins.VC4) ?? 0)) : null;
    const pFullVc20 = hasPrevSource ? Number((prevBins && prevBins.VC20) ?? 0) : null;
    const pFullVc5p = hasPrevSource ? Number((prevBins && prevBins['VC5+']) ?? 0) : null;
    const pFullComm = hasPrevSource ? (previousValues && previousValues.comm != null ? Number(previousValues.comm) : Number((prevBins && (prevBins.VC20 + prevBins['VC5+'])) ?? 0)) : null;
    const pFullTotal = hasPrevSource ? (previousValues && previousValues.total != null ? Number(previousValues.total) : Number((prevBins && prevBins.total) ?? 0)) : null;

    const hasAttrFilter = !!(spec.type || spec.vrnBucket || spec.vrnKind || spec.tagId || spec.vrn || ['repl', 'chassis', 'wrong'].includes(spec.f));
    const clsFilter = spec.cls ? classKey(spec.cls) : '';
    const grpFilter = String(spec.group || '').trim().toUpperCase();
    let headlineTotal = null, headlineVc4 = null, headlineComm = null, prevTotal = null, filterKind = '';
    // a stat chip can narrow a class filter (e.g. filter VC5+ → "VC4" chip = 0): then use the real rows, not a headline card value
    const classConflict = (grpFilter === 'VC4' && ['vc20', 'vc5p', 'comm'].includes(spec.f)) || (/^(COMM|COMMERCIAL|NVC4)$/.test(grpFilter) && spec.f === 'vc4')
      || (grpFilter === 'VC4' && clsFilter && clsFilter !== 'VC4') || (/^(COMM|COMMERCIAL|NVC4)$/.test(grpFilter) && clsFilter === 'VC4');
    if (!hasAttrFilter && !classConflict) {
      if (spec.f === 'vc4' || clsFilter === 'VC4' || (grpFilter === 'VC4' && !clsFilter)) {
        headlineTotal = fullVc4; headlineVc4 = fullVc4; headlineComm = 0; prevTotal = pFullVc4; filterKind = 'VC4';
      } else if (spec.f === 'vc20' || clsFilter === 'VC20') {
        headlineTotal = fullVc20; headlineVc4 = 0; headlineComm = fullVc20; prevTotal = pFullVc20; filterKind = 'VC20';
      } else if (spec.f === 'vc5p' || clsFilter === 'VC5+') {
        headlineTotal = fullVc5p; headlineVc4 = 0; headlineComm = fullVc5p; prevTotal = pFullVc5p; filterKind = 'VC5+';
      } else if (spec.f === 'comm' || (/^(COMM|COMMERCIAL|NVC4)$/.test(grpFilter) && !clsFilter)) {
        headlineTotal = fullComm; headlineVc4 = 0; headlineComm = fullComm; prevTotal = pFullComm; filterKind = 'COMM';
      } else if (!clsFilter && !grpFilter && !spec.f) {
        headlineTotal = fullTotal; headlineVc4 = fullVc4; headlineComm = fullComm; prevTotal = pFullTotal; filterKind = 'ALL';
      }
    }
    const rawCardVal = String(spec.cardValue || '').replace(/,/g, '').trim();
    const clickedInt = /^\d+$/.test(rawCardVal) ? Number(rawCardVal) : null;
    if (clickedInt !== null && Number.isFinite(ledgerTot) && clickedInt === ledgerTot && headlineTotal !== null && clickedInt !== headlineTotal) {
      headlineTotal = ledgerTot;
    }
    const rawMembers = isTl ? [...(prof.selfAgent ? [prof.selfAgent] : []), ...(prof.agents || [])] : [];
    const members = rawMembers.map((m) => {
      const mVc4 = Number(periodKey === 'last' ? m.lastVc4 : m.curVc4) || 0;
      const mComm = Number(periodKey === 'last' ? m.lastComm : m.curComm) || 0;
      const mTot = Number(periodKey === 'last' ? m.last : m.cur) || (mVc4 + mComm);
      const sheetVc4 = filterKind === 'COMM' || filterKind === 'VC20' || filterKind === 'VC5+' ? 0 : mVc4;
      const sheetComm = filterKind === 'VC4' ? 0 : mComm;
      const sheetN = filterKind === 'VC4' ? mVc4 : (filterKind === 'COMM' || filterKind === 'VC20' || filterKind === 'VC5+') ? mComm : mTot;
      return { name: m.name || '', id: m.id || '', isSelf: !!m.isSelf, tl: prof.name || spec.tl || '', sheetN, sheetVc4, sheetComm, fullTot: mTot, fullVc4: mVc4, fullComm: mComm };
    });
    return {
      isTl, isAgent, prof, periodKey, ym, nowYm, prevYm,
      fullVc4, fullVc20, fullVc5p, fullComm, fullTotal,
      pFullVc4, pFullVc20, pFullVc5p, pFullComm, pFullTotal,
      headlineTotal, headlineVc4, headlineComm, prevTotal, filterKind,
      masterTlSource, reportSnap, members
    };
  }
  function applySheetBreakdowns(sheetCtx, byChannel, byGroup, byClass, ledgerTot, displayTot) {
    if (!sheetCtx || sheetCtx.headlineTotal === null || ledgerTot === displayTot) return;
    byChannel.clear();
    if (displayTot > 0) byChannel.set('GV Partner', displayTot);
    byGroup.clear();
    const fk = sheetCtx.filterKind;
    if (fk === 'VC4') {
      if (displayTot > 0) byGroup.set('VC4', displayTot);
    } else if (fk === 'VC20') {
      if (displayTot > 0) byGroup.set('VC20', displayTot);
    } else if (fk === 'VC5+') {
      if (displayTot > 0) byGroup.set('VC5+', displayTot);
    } else if (fk === 'COMM') {
      if (sheetCtx.fullVc20 > 0) byGroup.set('VC20', sheetCtx.fullVc20);
      if (sheetCtx.fullVc5p > 0) byGroup.set('VC5+', sheetCtx.fullVc5p);
      if (!byGroup.size && displayTot > 0) byGroup.set('VC5+', displayTot);
    } else {
      if (sheetCtx.fullVc4 > 0 || (!sheetCtx.fullComm && displayTot === 0)) byGroup.set('VC4', sheetCtx.fullVc4);
      if (sheetCtx.fullVc20 > 0) byGroup.set('VC20', sheetCtx.fullVc20);
      if (sheetCtx.fullVc5p > 0) byGroup.set('VC5+', sheetCtx.fullVc5p);
      else if (sheetCtx.fullComm > 0 && !sheetCtx.fullVc20) byGroup.set('VC5+', sheetCtx.fullComm);
    }
    byClass.clear();
    for (const [k, v] of byGroup.entries()) byClass.set(k, v);
  }
  // ===================================================================================================
  // 🆕 v3.125.875 — KPI detail, new layout for an AGENT and a TL (mockup "KPI details page" · 13 Dec).
  //    Hero + KPI tiles, quick insights, class mix, issue type, VRN type, month compare, stock,
  //    daily bars, (TL) agent-wise + agent × date, day-wise, tag list. Every number opens its rows.
  // ===================================================================================================
  const K2_CLS = { 'VC4/20': '#2563eb', VC4: '#2563eb', VC20: '#0d9488', VC5: '#ea580c', VC6: '#d97706', VC7: '#16a34a', VC12: '#e0458a', VC16: '#475569' };
  const k2Color = (label) => K2_CLS[label] || '#64748b';
  const k2Pct = (v, t) => (t ? `${((v / t) * 100).toFixed(v / t < 0.1 && v ? 1 : 1)}%` : '0%');
  /** a clickable number: opens the same drawer filtered to exactly these rows */
  const k2n = (v, drill, extra) => (drill && v ? `<button type="button" class="k2-n${extra ? ` ${extra}` : ''}" data-kd-spec='${specAttr(drill)}' title="Open these ${esc(U.fmt(v))} rows">${U.fmt(v)}</button>` : `<span class="k2-n0${extra ? ` ${extra}` : ''}">${U.fmt(v)}</span>`);
  const k2Group = (r) => (r.group === 'VC4' ? 'VC4' : r.group === 'VC20' ? 'VC20' : 'VC5+');
  function k2Days(p) {
    const out = []; let d = U.fromDateKey(p.from); const end = U.fromDateKey(p.to);
    for (let i = 0; i < 62 && d <= end; i++) { out.push(U.dateKey(d)); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); }
    return out;
  }
  function k2Card(title, tone, inner, right) {
    return `<section class="k2-card"><div class="k2-card-h k2-t-${tone}"><h4>${title}</h4>${right ? `<span>${right}</span>` : ''}</div><div class="k2-card-b">${inner}</div></section>`;
  }
  function k2Stock(o) {
    if (!FF.stockAge || !FF.stockAge.forAgent) return null;
    const ch = o.isGv ? 'gv' : 'ff';
    try {
      const node = o.kind === 'agent' ? FF.stockAge.forAgent([o.id, o.name].filter(Boolean), ch) : FF.stockAge.forTl(o.tlKey || o.name, ch);
      if (!node) return null;
      const core = node.total.core || 0, comm = node.total.comm || 0, all = core + comm;
      const b = (k) => (node.counts.core[k] || 0) + (node.counts.comm[k] || 0);
      // stock-age counts are cumulative (≥ 1, ≥ 3, ≥ 5, ≥ 6 months) → turn them into bands
      const c1 = b(1), c3 = b(3), c5 = b(5), c6 = b(6), z = (v) => Math.max(0, v);
      return { all, core, comm, buckets: [z(all - c1), z(c1 - c3), z(c3 - c5), z(c5 - c6), c6] };
    } catch { return null; }
  }
  let k2Pending = null;
  function k2StockCard(stock, perDay, T, isTl) {
    const ageLbl = ['0–1 m', '1–3 m', '3–5 m', '5–6 m', '6 m+'], ageCol = ['#94a3c4', '#0f9b7a', '#2563eb', '#ea580c', '#dc2626'];
    return k2Card(isTl ? 'Team stock' : 'Stock in hand', 'green', `<div class="k2-stock"><b>${k2n(stock.all, { scope: 'stock', f: '', cls: '', type: '', vrnBucket: '', title: `${T} · stock` })}</b><small>tags not issued yet · VC4/VC20 ${U.fmt(stock.core)} · VC5+ ${U.fmt(stock.comm)}</small></div>
      <div class="k2-bar">${stock.buckets.map((v, i) => (v ? `<i style="width:${((v / (stock.all || 1)) * 100).toFixed(2)}%;background:${ageCol[i]}"></i>` : '')).join('')}</div>
      <div class="k2-ages">${stock.buckets.map((v, i) => `<span${i === 4 && v ? ' class="k2-down"' : ''}><i style="background:${ageCol[i]}"></i>${ageLbl[i]} <b>${U.fmt(v)}</b></span>`).join('')}</div>`, perDay && stock.all ? `~${U.fmt(Math.round(stock.all / perDay))} days left` : '');
  }
  /** stock index still loading when the drawer opened → fill the stock card when it is ready */
  async function k2FillStock() {
    const job = k2Pending; k2Pending = null;
    const slot = document.querySelector('#drawer [data-k2-stock]');
    if (!job || !slot) return;
    try { await Promise.race([FF.stockAge.ready(), new Promise((r) => setTimeout(r, 180000))]); } catch { /* stock optional */ }   // the index can take ~2 min right after a restart
    if (!slot.isConnected) return;
    const st = k2Stock(job.o);
    if (st && st.all) slot.outerHTML = k2StockCard(st, job.perDay, job.T, job.isTl); else slot.remove();
  }
  function k2Render(o) {
    const { cur, prev, tot, spec } = o;
    const T = spec.title || o.name;
    const isTl = o.kind === 'tl';
    const days = k2Days(o.p);
    const activeDays = new Set(cur.map((r) => r.key)).size;
    const perDay = days.length ? tot / Math.max(1, days.length) : 0;
    const g = { VC4: 0, VC20: 0, 'VC5+': 0 };
    cur.forEach((r) => { g[k2Group(r)] += r.n; });
    const repl = total(cur.filter((r) => r.type === 'REPLACEMENT'));
    const chassis = total(cur.filter((r) => /chassis/i.test(r.vrnType)));
    const fresh = o.ledgerTot - repl;
    const ptot = o.prevTot;
    const growthP = U.growth(tot, ptot);
    // agents (TL view)
    const agents = new Map();
    if (isTl) {
      cur.forEach((r) => {
        const name = r.agentName || r.agentId || 'Unknown';
        const key = personKey(r.agentId || name);
        const a = agents.get(key) || { name, id: r.agentId || '', ch: r.channel === 'GV Partner' ? 'gv' : 'ff', n: 0, VC4: 0, VC20: 0, 'VC5+': 0, repl: 0, chassis: 0, days: new Map(), prev: 0 };
        a.n += r.n; a[k2Group(r)] += r.n; if (r.type === 'REPLACEMENT') a.repl += r.n; if (/chassis/i.test(r.vrnType)) a.chassis += r.n;
        a.days.set(r.key, (a.days.get(r.key) || 0) + r.n);
        if (!a.id && r.agentId) a.id = r.agentId;
        agents.set(key, a);
      });
      prev.forEach((r) => { const a = agents.get(personKey(r.agentId || r.agentName || 'Unknown')); if (a) a.prev += r.n; });
    }
    const agentList = [...agents.values()].sort((a, b) => b.n - a.n);
    const stock = k2Stock(o);
    // ---- header strip (who + period + filter) ----
    const filt = o.filtLabel ? `<span class="k2-chip k2-chip-f">Filter: <b>${esc(o.filtLabel)}</b><button type="button" class="k2-x" data-kd-spec='${specAttr({ f: '', type: '', cls: '', vrnBucket: '', vrnKind: '', group: '', title: o.baseTitle || T })}' aria-label="Clear filter">✕</button></span>` : '';
    const chips = [`<span class="k2-chip ${o.isGv ? 'k2-gv' : 'k2-ff'}">${o.isGv ? '🟩 GV Partner' : '🟦 First Forward'}</span>`,
      isTl ? `<span class="k2-chip">Team Leader${agentList.length ? ` · ${U.fmt(agentList.length)} active agents` : ''}</span>` : `<span class="k2-chip">TL · ${esc(o.tl || 'Direct')}</span>`,
      o.id ? `<span class="k2-chip">ID ${esc(o.id)}</span>` : '', o.rank > 0 ? `<span class="k2-chip">Rank #${U.fmt(o.rank)}</span>` : '', filt].join('');
    const head = `<div class="k2-head"><div class="k2-chips">${chips}</div><div class="k2-head-r"><span class="k2-period">${esc(o.periodLabel)}</span>${o.links || ''}</div></div>`;
    // ---- hero + tiles ----
    const bar = (parts) => `<div class="k2-bar">${parts.filter((x) => x[1] > 0).map(([c, v]) => `<i style="width:${((v / (tot || 1)) * 100).toFixed(2)}%;background:${c}"></i>`).join('')}</div>`;
    const hero = `<div class="k2-hero"><span class="k2-k">${esc(isTl ? 'Team tags' : 'Tags issued')} · ${esc(o.periodShort)}</span>
      <div class="k2-big">${k2n(tot, { f: '', type: '', cls: '', vrnBucket: '', vrnKind: '', title: `${T} · all tags` }, 'k2-n-hero')}<small>tags · ${U.fmt(perDay, true)} / day</small></div>
      ${bar([['#8b9bff', g.VC4], ['#5eead4', g.VC20], ['#fdba74', g['VC5+']]])}
      <div class="k2-hero-l"><span>VC4 ${k2Pct(g.VC4, o.ledgerTot)}</span><span>VC20 ${k2Pct(g.VC20, o.ledgerTot)}</span><span>VC5+ ${k2Pct(g['VC5+'], o.ledgerTot)}</span></div>
      ${ptot || tot ? `<div class="k2-vs">${U.deltaHtml(growthP, { decimals: 0 })} <small>vs ${esc(o.prevLabel)}: <b>${U.fmt(ptot)}</b></small></div>` : ''}</div>`;
    const tile = (tone, label, v, sub, drill) => `<div class="k2-tile k2-t-${tone}"><span>${esc(label)}</span><b>${k2n(v, drill)}</b><small>${sub}</small></div>`;
    const tiles = [
      tile('violet', 'VC4 · payable', g.VC4, `${k2Pct(g.VC4, o.ledgerTot)} of tags`, { f: 'vc4', cls: '', title: `${T} · VC4` }),
      tile('teal', 'VC20', g.VC20, k2Pct(g.VC20, o.ledgerTot), { f: 'vc20', cls: '', title: `${T} · VC20` }),
      tile('orange', 'VC5+ · commercial', g['VC5+'], k2Pct(g['VC5+'], o.ledgerTot), { f: 'vc5p', cls: '', title: `${T} · VC5+` }),
      tile('red', 'Replacement', repl, `${k2Pct(repl, o.ledgerTot)} · chassis ${U.fmt(chassis)}`, { type: 'REPLACEMENT', title: `${T} · Replacement` }),
      isTl ? `<div class="k2-tile k2-t-green"><span>Active agents</span><b>${U.fmt(agentList.length)}</b><small>worked ${U.fmt(activeDays)} of ${U.fmt(days.length)} days</small></div>`
        : `<div class="k2-tile k2-t-green"><span>Active days</span><b>${U.fmt(activeDays)}<em> / ${U.fmt(days.length)}</em></b><small>${activeDays ? U.fmt(tot / activeDays, true) : 0} tags / active day</small></div>`
    ].join('');
    // ---- insights ----
    const ins = [];
    if (ptot) ins.push(['blue', `${o.periodShort} <b>${U.fmt(tot)}</b> vs ${esc(o.prevLabel)} <b>${U.fmt(ptot)}</b> · <b class="${growthP >= 0 ? 'k2-up' : 'k2-down'}">${growthP >= 0 ? '▲' : '▼'} ${Math.abs(growthP || 0).toFixed(1)}%</b>`]);
    if (o.est) ins.push(['blue', `Month-end est. <b>${U.fmt(o.est)}</b>${o.lastFull ? ` · ${esc(o.lastFull.label)} <b>${U.fmt(o.lastFull.n)}</b>` : ''}`]);
    ins.push(['orange', `Replacement <b>${U.fmt(repl)}</b> of ${U.fmt(o.ledgerTot)} (${k2Pct(repl, o.ledgerTot)})`]);
    const idle = days.length - activeDays;
    if (!isTl && idle > 0) ins.push(['red', `<b>${U.fmt(idle)}</b> day${idle === 1 ? '' : 's'} with no tag`]);
    if (isTl && agentList.length) ins.push(['blue', `Top agent <b>${esc(agentList[0].name)}</b> = ${k2Pct(agentList[0].n, o.ledgerTot)} of team`]);
    if (!chassis) ins.push(['green', 'No chassis tags']);
    if (stock && stock.all) ins.push(['green', `Stock <b>${U.fmt(stock.all)}</b>${perDay ? ` lasts ~${U.fmt(Math.round(stock.all / perDay))} days` : ''}`]);
    const insights = `<div class="k2-ins">${ins.map(([t, h]) => `<span class="k2-in k2-t-${t}"><i></i>${h}</span>`).join('')}</div>`;
    // ---- class mix ----
    const byCls = [...tally(cur, (r) => tvcOf(r.cls)).entries()].sort((a, b) => clsNum(a[0]) - clsNum(b[0]));
    const clsCard = k2Card('Class mix', 'slate', `${bar(byCls.map(([k, v]) => [k2Color(k), v]))}
      <table class="k2-t"><thead><tr><th>Class</th><th class="num">Count</th><th class="num">Share</th></tr></thead><tbody>${byCls.map(([k, v]) => `<tr><td><span class="k2-cls" style="--c:${k2Color(k)}">${esc(k)}</span></td><td class="num"><b>${k2n(v, { cls: tvcCls(k), f: '', type: '', vrnBucket: '', title: `${T} · ${k}` })}</b></td><td class="num">${k2Pct(v, o.ledgerTot)}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Total</td><td class="num">${k2n(o.ledgerTot, { f: '', cls: '', type: '', vrnBucket: '', title: `${T} · all tags` })}</td><td class="num">100%</td></tr></tfoot></table>`, `${U.fmt(o.ledgerTot)} tags`);
    // ---- issue type + VRN ----
    const issue = k2Card('Issue type', 'orange', `<div class="k2-trio">
      <div class="k2-mini k2-t-blue"><span>New</span><b>${k2n(fresh, { type: 'NOT_REPLACEMENT', cls: '', f: '', vrnBucket: '', title: `${T} · New issuance` })}</b><small>${k2Pct(fresh, o.ledgerTot)}</small></div>
      <div class="k2-mini k2-t-red"><span>Replacement</span><b>${k2n(repl, { type: 'REPLACEMENT', cls: '', f: '', vrnBucket: '', title: `${T} · Replacement` })}</b><small>${k2Pct(repl, o.ledgerTot)}</small></div>
      <div class="k2-mini ${chassis ? 'k2-t-amber' : 'k2-off'}"><span>Chassis</span><b>${k2n(chassis, { f: 'chassis', cls: '', type: '', vrnBucket: '', title: `${T} · Chassis` })}</b><small>${k2Pct(chassis, o.ledgerTot)}</small></div></div>`);
    const byVrn = [...tally(cur, (r) => vrnBucket(r.vrnType)).entries()].sort((a, b) => b[1] - a[1]);
    const vrnTone = (k) => (/replace/i.test(k) ? '#ea580c' : /without/i.test(k) ? '#0f9b7a' : /chassis/i.test(k) ? '#d97706' : /wrong|not given/i.test(k) ? '#dc2626' : '#2563eb');
    const vrn = byVrn.length ? k2Card('VRN type', 'cyan', `<div class="k2-rows">${byVrn.map(([k, v]) => `<div class="k2-row"><span>${esc(k.replace(/^New \/ VRN \((.*)\)$/, '$1'))}</span><i class="k2-track"><i style="width:${((v / (o.ledgerTot || 1)) * 100).toFixed(1)}%;background:${vrnTone(k)}"></i></i><b>${k2n(v, { vrnBucket: k, cls: '', f: '', type: '', title: `${T} · ${k}` })}</b><small>${k2Pct(v, o.ledgerTot)}</small></div>`).join('')}</div>`) : '';
    // ---- month compare ----
    const months = (o.months || []).filter((m) => m.n > 0 || m.current);
    const maxM = Math.max(1, ...months.map((m) => m.n), o.est || 0);
    const monthCard = months.length ? k2Card('Month compare', 'blue', `<div class="k2-rows">${months.map((m) => `<div class="k2-row"><span>${esc(m.label)}</span><i class="k2-track"><i style="width:${((m.n / maxM) * 100).toFixed(1)}%;background:${m.current ? '#14224d' : '#94a3c4'}"></i></i><b>${m.current ? k2n(m.n, { f: '', cls: '', type: '', vrnBucket: '', title: `${T} · all tags` }) : k2n(m.n, { scope: 'month', ym: m.ym, from: '', to: '', date: '', f: '', cls: '', type: '', vrnBucket: '', title: `${T} · ${m.label}` })}</b><small></small></div>`).join('')}
      ${o.est ? `<div class="k2-row k2-est"><span>Month-end est.</span><i class="k2-track k2-hatch"><i style="width:${((o.est / maxM) * 100).toFixed(1)}%"></i></i><b>${U.fmt(o.est)}</b><small></small></div>${o.lastFull ? `<p class="k2-note">At ${U.fmt(perDay, true)} / day the month ends near <b>${U.fmt(o.est)}</b> — <b class="${o.est >= o.lastFull.n ? 'k2-up' : 'k2-down'}">${o.est >= o.lastFull.n ? '+' : ''}${U.fmt(o.est - o.lastFull.n)} vs ${esc(o.lastFull.label)}</b></p>` : ''}` : ''}</div>`) : '';
    // ---- stock ----
    let stockCard = stock ? k2StockCard(stock, perDay, T, isTl) : '';
    if (!stock && FF.stockAge && FF.stockAge.ready) { k2Pending = { o: { kind: o.kind, id: o.id, name: o.name, tlKey: o.tlKey, isGv: o.isGv }, perDay, T, isTl }; stockCard = `<div data-k2-stock>${k2Card(isTl ? 'Team stock' : 'Stock in hand', 'green', '<p class="k2-note">Reading stock…</p>')}</div>`; }
    // ---- daily bars ----
    const perDayMap = new Map(); cur.forEach((r) => perDayMap.set(r.key, (perDayMap.get(r.key) || 0) + r.n));
    const maxD = Math.max(1, ...days.map((k) => perDayMap.get(k) || 0));
    const dayAttr = (k) => (o.kind === 'agent' ? `data-kd-agent-day="${k}"` : `data-kd-day="${k}"`);
    const avgLine = o.lastFull && o.lastFull.perDay ? Math.min(100, (o.lastFull.perDay / maxD) * 100) : 0;
    const chart = days.length > 1 ? k2Card(isTl ? 'Daily issuance · team' : 'Daily issuance', 'blue', `<div class="k2-chart">${avgLine ? `<span class="k2-avg" style="bottom:${avgLine.toFixed(1)}%"><em>${esc(o.lastFull.label)} avg ${U.fmt(o.lastFull.perDay, true)} / day</em></span>` : ''}${days.map((k) => { const v = perDayMap.get(k) || 0; return `<button type="button" class="k2-bar-d${v ? '' : ' k2-zero'}" ${v ? dayAttr(k) : 'disabled'} title="${esc(U.labelDateKey(k))} · ${U.fmt(v)} tags"><b>${v ? U.fmt(v) : ''}</b><i style="height:${v ? Math.max(4, (v / maxD) * 100).toFixed(1) : 3}%"></i><span>${Number(k.slice(8))}</span></button>`; }).join('')}</div>`, 'tap a bar for that day') : '';
    // ---- TL: agent-wise + agent × date ----
    let team = '';
    if (isTl && agentList.length) {
      const top = agentList.slice(0, 80);
      const trend = (a) => (a.prev ? `${U.fmt(a.prev)} <b class="${a.n >= a.prev ? 'k2-up' : 'k2-down'}">${a.n >= a.prev ? '▲' : '▼'}</b>` : '<span class="dim">—</span>');
      const agentAttr = (a) => `data-kd-agent="${esc(a.name)}" data-kd-agent-id="${esc(a.id)}" data-kd-agent-channel="${a.ch}"`;
      team += k2Card(`Agent-wise · ${U.fmt(agentList.length)} agents`, 'slate', `<div class="k2-scroll"><table class="k2-t k2-t-wide"><thead><tr><th>Agent</th><th class="num">Tags</th><th class="num">Share</th><th class="num k2-h-violet">VC4</th><th class="num k2-h-teal">VC20</th><th class="num k2-h-orange">VC5+</th><th class="num k2-h-red">Repl.</th><th class="num">Chassis</th><th class="num">Days</th><th class="num">${esc(o.prevShort || 'Prev')}</th></tr></thead><tbody>
        ${top.map((a) => `<tr class="k2-click" ${agentAttr(a)} title="Open ${esc(a.name)}"><td><b>${esc(a.name)}</b>${a.id ? ` <small class="dim">${esc(a.id)}</small>` : ''}</td><td class="num"><b>${U.fmt(a.n)}</b></td><td class="num">${k2Pct(a.n, o.ledgerTot)}</td><td class="num">${U.fmt(a.VC4)}</td><td class="num">${U.fmt(a.VC20)}</td><td class="num">${U.fmt(a['VC5+'])}</td><td class="num">${U.fmt(a.repl)}</td><td class="num">${U.fmt(a.chassis)}</td><td class="num">${U.fmt(a.days.size)}/${U.fmt(days.length)}</td><td class="num">${trend(a)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td>Total · ${U.fmt(agentList.length)} agents</td><td class="num">${U.fmt(o.ledgerTot)}</td><td class="num">100%</td><td class="num">${U.fmt(g.VC4)}</td><td class="num">${U.fmt(g.VC20)}</td><td class="num">${U.fmt(g['VC5+'])}</td><td class="num">${U.fmt(repl)}</td><td class="num">${U.fmt(chassis)}</td><td class="num">${U.fmt(activeDays)}/${U.fmt(days.length)}</td><td class="num">${U.fmt(o.prevLedger || 0)}</td></tr></tfoot></table></div>
        ${agentList.length > top.length ? `<p class="k2-note">Top ${top.length} shown · all ${agentList.length} in “⬇ Breakdown Excel”.</p>` : '<p class="k2-note">Tap an agent → that agent’s full detail.</p>'}`, esc(o.prevLabel ? `vs ${o.prevLabel}` : ''));
      if (days.length > 1 && days.length <= 31) {
        const heat = (v) => { if (!v) return 'k2-h0'; const r = v / maxCell; return r > 0.75 ? 'k2-h4' : r > 0.5 ? 'k2-h3' : r > 0.25 ? 'k2-h2' : 'k2-h1'; };
        const maxCell = Math.max(1, ...top.map((a) => Math.max(0, ...a.days.values())));
        team += k2Card('Agent × date issuance', 'blue', `<div class="k2-legend">0 <i class="k2-h0"></i><i class="k2-h1"></i><i class="k2-h2"></i><i class="k2-h3"></i><i class="k2-h4"></i> more · tap a cell for that agent’s day</div>
          <div class="k2-scroll"><table class="k2-t k2-heat"><thead><tr><th>Agent</th>${days.map((k) => `<th class="num">${Number(k.slice(8))}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
          ${top.slice(0, 40).map((a) => `<tr><td class="k2-click" ${agentAttr(a)}><b>${esc(a.name)}</b></td>${days.map((k) => { const v = a.days.get(k) || 0; return `<td class="num ${heat(v)}">${v ? `<button type="button" data-kd-spec='${specAttr({ agent: a.name, agentId: a.id, channel: a.ch, src: a.ch, scope: 'day', date: k, from: '', to: '', f: '', cls: '', type: '', vrnBucket: '', title: `${a.name} · ${U.labelDateKey(k)}` })}'>${U.fmt(v)}</button>` : ''}</td>`; }).join('')}<td class="num"><b>${U.fmt(a.n)}</b></td></tr>`).join('')}</tbody>
          <tfoot><tr><td>Team / day</td>${days.map((k) => `<td class="num">${U.fmt(perDayMap.get(k) || 0)}</td>`).join('')}<td class="num">${U.fmt(o.ledgerTot)}</td></tr></tfoot></table></div>${top.length > 40 ? '<p class="k2-note">Top 40 agents shown.</p>' : ''}`, 'darker = more tags · red = no tag');
      }
    }
    // ---- day-wise table (agent) ----
    const dayRows = days.slice().reverse().filter((k) => perDayMap.get(k));
    const dayTable = !isTl && dayRows.length ? k2Card(`Day-wise · ${U.fmt(dayRows.length)} active days`, 'grey', `<div class="k2-scroll"><table class="k2-t"><thead><tr><th>Date</th><th>Tags</th><th class="num k2-h-violet">VC4</th><th class="num k2-h-teal">VC20</th><th class="num k2-h-orange">VC5+</th><th class="num k2-h-red">Repl.</th><th class="num">Chassis</th></tr></thead><tbody>
      ${dayRows.map((k) => { const rs = cur.filter((r) => r.key === k); const n = total(rs); const s = (fn) => U.fmt(total(rs.filter(fn))); return `<tr class="k2-click" ${dayAttr(k)}><td><b>${esc(U.labelDateKey(k))}</b> <small class="dim">${esc(U.weekday(U.fromDateKey(k)))}</small></td><td><span class="k2-dbar"><b>${U.fmt(n)}</b><i style="width:${((n / maxD) * 100).toFixed(1)}%"></i></span></td><td class="num">${s((r) => r.group === 'VC4')}</td><td class="num">${s((r) => r.group === 'VC20')}</td><td class="num">${s((r) => k2Group(r) === 'VC5+')}</td><td class="num">${s((r) => r.type === 'REPLACEMENT')}</td><td class="num">${s((r) => /chassis/i.test(r.vrnType))}</td></tr>`; }).join('')}</tbody>
      <tfoot><tr><td>Total</td><td>${U.fmt(o.ledgerTot)}</td><td class="num">${U.fmt(g.VC4)}</td><td class="num">${U.fmt(g.VC20)}</td><td class="num">${U.fmt(g['VC5+'])}</td><td class="num">${U.fmt(repl)}</td><td class="num">${U.fmt(chassis)}</td></tr></tfoot></table></div>`, 'tap a day for its tags') : '';
    const raw = `<section class="k2-card" id="kd-raw"><div class="k2-card-h k2-t-grey"><h4>📄 All ${U.fmt(o.ledgerTot || tot)} tags · tag-level list</h4></div><div class="k2-card-b"><p class="k2-note">One row per tag: Tag ID, VRN, class, type, VRN type, status, agent, TL, channel.</p><div class="btn-row"><button class="btn primary" data-kd-raw>📄 Load all ${U.fmt(o.ledgerTot || tot)} rows</button></div><div id="kd-raw-body"></div></div></section>`;
    const col1 = [clsCard].join(''), col2 = [issue, vrn].join(''), col3 = [monthCard, stockCard].join('');
    return `<div class="k2">${head}${o.note ? `<details class="k2-src"><summary>Data source note</summary>${o.note}</details>` : ''}
      <div class="k2-kpis">${hero}${tiles}</div>${insights}
      ${o.filtLabel ? raw : ''}
      ${chart}
      <div class="k2-cols"><div class="k2-col">${col1}</div><div class="k2-col">${col2}</div><div class="k2-col">${col3}</div></div>
      ${team}${dayTable}${o.pending || ''}${o.filtLabel ? '' : raw}</div>`;
  }
  /** month compare rows + month-end estimate, from all ledger rows of this person */
  function k2MonthInfo(allRows, p) {
    const ym = p.from.slice(0, 7);
    const isMonth = p.from.endsWith('-01') && p.from.slice(0, 7) === p.to.slice(0, 7);
    if (!isMonth) return { months: [], est: 0, lastFull: null };
    const m1 = U.prevMonthKey(ym), m2 = U.prevMonthKey(m1);
    const sumYm = (k) => total(allRows.filter((r) => r.key && r.key.startsWith(k)));
    const curN = total(allRows.filter((r) => inP(r, p)));
    const od = Number(p.to.slice(8)) || 1, md = U.daysInMonth(ym);
    const full = od >= md;
    const est = full ? 0 : Math.round((curN / od) * md);
    const n1 = sumYm(m1), n2 = sumYm(m2);
    const months = [{ ym: m2, label: U.labelYM(m2), n: n2 }, { ym: m1, label: U.labelYM(m1), n: n1 }, { ym, label: `${U.labelYM(ym)}${full ? '' : ` (${od} d)`}`, n: curN, current: true }];
    return { months, est, lastFull: n1 ? { label: U.labelYM(m1), n: n1, perDay: n1 / U.daysInMonth(m1) } : null };
  }

  /** active filter on a drill (number click) → one readable label */
  function k2FilterLabel(spec) {
    const f = filterOf(spec.f), out = [];
    if (f) out.push(f.label);
    if (spec.type === 'REPLACEMENT') out.push('Replacement'); else if (spec.type === 'NOT_REPLACEMENT') out.push('New issuance');
    if (spec.cls) out.push(String(spec.cls).split(',')[0].replace(/^VC4$/, 'VC4/20'));
    if (spec.vrnBucket) out.push(String(spec.vrnBucket).replace(/^New \/ VRN \((.*)\)$/, '$1'));
    if (spec.vrnKind) out.push({ chassis: 'Chassis', wrong: 'Wrong VRN', new: 'New VRN' }[spec.vrnKind] || spec.vrnKind);
    if (spec.group) out.push(String(spec.group).replace(/^COMM$/i, 'Commercial'));
    return out.join(' + ');
  }
  const k2PeriodShort = (p) => { if (p.from === p.to) return U.labelDateKey(p.from, true); const ym = p.from.slice(0, 7); if (p.from.endsWith('-01') && p.to.slice(0, 7) === ym) return `${U.labelYM(ym)}${Number(p.to.slice(8)) >= U.daysInMonth(ym) ? '' : ' MTD'}`; return `${U.labelDateKey(p.from, true)} → ${U.labelDateKey(p.to, true)}`; };
  const k2BaseTitle = (spec) => String(spec.title || '').split(' · ')[0];

  async function issuanceDetail(spec) {
    let all;
    const wrongRule = String(spec.f || '').split(',').map((x) => x.trim()).includes('wrong') && !spec.agent && !spec.agentId && !spec.tl && !spec.tlId && spec.scope === 'mtd' && String(spec.eir) === '1' && FF.model.loadWrongVrn && FF.config.vrnRules().enabled;
    if (wrongRule) { try { all = await FF.model.loadDaily({ wrongVrn: true }); } catch { all = null; } }
    if (!all) all = await issuanceRows(spec.src, spec);
    // GV agent-wise ke liye GV Master ledger (EIR ki GV rows me agent nahi hota) — max 8s wait, na mile to Unknown hi
    if (spec.src !== 'ff' && FF.gv && FF.gv.need) { try { await Promise.race([Promise.resolve(FF.gv.need('master', { only: true })).catch(() => null), new Promise((r) => setTimeout(r, 8000))]); } catch { /* optional */ } }
    const p = period(spec, all);
    const pp = previousPeriod(p);
    const filt = filterOf(spec.f);
    const pick = (per) => all.filter((r) => inP(r, per) && (!filt || filt.fn(r)) && rowMatchesSpec(r, spec));
    const cur = pick(p), prev = pick(pp);
    state.rows = cur; state.period = p; state.spec = spec; state.raw = null;
    const ledgerTot = total(cur), ledgerPtot = total(prev);
    const ledgerVc4 = total(cur.filter((r) => r.group === 'VC4')), ledgerComm = ledgerTot - ledgerVc4;
    const sheetCtx = gvSheetContext(spec, p, ledgerTot);
    const useSheet = !!(sheetCtx && sheetCtx.headlineTotal !== null);
    const tot = useSheet ? sheetCtx.headlineTotal : ledgerTot;
    const ptot = useSheet && sheetCtx.prevTotal !== null && sheetCtx.prevTotal !== undefined ? sheetCtx.prevTotal : ledgerPtot;
    const prevLabel = useSheet && sheetCtx.prevTotal !== null && sheetCtx.prevTotal !== undefined ? `${U.labelYM(sheetCtx.prevYm)}` : pp.label;
    const vc4 = useSheet ? sheetCtx.headlineVc4 : ledgerVc4;
    const comm = useSheet ? sheetCtx.headlineComm : ledgerComm;
    const gv = useSheet ? tot : total(cur.filter((r) => r.channel === 'GV Partner')), ff = useSheet ? 0 : (tot - gv);
    const repl = total(cur.filter((r) => r.type === 'REPLACEMENT'));
    const chassis = total(cur.filter((r) => /chassis/i.test(r.vrnType)));
    const newVrn = Math.max(0, tot - chassis - total(cur.filter((r) => /wrong/i.test(r.vrnType))));
    const days = [...new Set(cur.map((r) => r.key))].sort();
    const periodLabel = p.from === p.to ? `${U.labelDateKey(p.from, true)} (${U.weekday(U.fromDateKey(p.from))})` : `${U.labelDateKey(p.from, true)} → ${U.labelDateKey(p.to, true)}`;
    // 🟩 GV aaj = GV Master sheet (live) · 🟦 FF = EIR (T+1). Purane dinon ke liye EIR ledger.
    const srcLabel = eirOnlySpec(spec) ? (spec.src === 'gv' ? 'GV Partner · EIR sheet (master ID rows)' : spec.src === 'ff' ? 'First Forward · EIR sheet (T+1)' : 'EIR sheet · First Forward + GV Partner (GV = EIR master ID rows)') : useSheet ? 'GV Partner · GV REPORT sheet + GV Master (live)' : spec.src === 'gv' ? 'GV Partner · GV Master sheet (live)' : spec.src === 'ff' ? 'First Forward issuance · EIR sheet (T+1)' : 'First Forward (EIR) + GV Partner (GV Master)';
    let reconciliationNote = '';
    if (sheetCtx && sheetCtx.isTl) {
      const reportTotal = sheetCtx.fullTotal;
      const difference = ledgerTot - reportTotal;
      const memberBreakdown = (sheetCtx.members || [])
        .filter((m) => m.fullTot > 0)
        .map((m) => `${esc(m.name)}${m.isSelf ? ' (TL own)' : ''} <b>${U.fmt(m.fullTot)}</b>`)
        .join(' + ');
      if (sheetCtx.masterTlSource) {
        const snapshot = sheetCtx.reportSnap;
        const reportComparison = snapshot && snapshot.total !== null && snapshot.total !== undefined
          ? `GV REPORT cross-check: <b>${U.fmt(snapshot.total)}</b> · Difference vs GV Master: <b>${difference > 0 ? '+' : ''}${U.fmt(snapshot.total - ledgerTot)}</b>. ` : '';
        reconciliationNote = `<div class="kd-reconciliation"><b>GV Master TL-ID calculation · no duplicate EIR add</b><span>GV Master <b>GV TL ID column (R)</b>: <b>${U.fmt(reportTotal)}</b> (VC4 <b>${U.fmt(sheetCtx.fullVc4)}</b> · Commercial <b>${U.fmt(sheetCtx.fullComm)}</b>) · clicked tag rows: <b>${U.fmt(ledgerTot)}</b>.</span><small>${reportComparison}${memberBreakdown ? `TL team rows: ${memberBreakdown}. ` : ''}Team match = GV Master GV TL ID ${esc(spec.tlId || sheetCtx.prof.id || '—')}; grouped EIR totals were not added again, so the headline and click come from the same source.</small></div>`;
      } else {
        reconciliationNote = `<div class="kd-reconciliation"><b>GV REPORT ↔ tag-ledger reconciliation</b><span>GV REPORT TL snapshot: <b>${U.fmt(reportTotal)}</b> (VC4 <b>${U.fmt(sheetCtx.fullVc4)}</b> · Commercial <b>${U.fmt(sheetCtx.fullComm)}</b>) · GV Master / EIR detail: <b>${U.fmt(ledgerTot)}</b> · Difference: <b>${difference > 0 ? '+' : ''}${U.fmt(difference)}</b>.</span><small>${memberBreakdown ? `GV REPORT team breakdown: ${memberBreakdown}. ` : ''}${difference ? 'The headline TL card uses the dedicated GV REPORT TL value; class and tag details show the live issuance ledger. A refresh or source-coverage gap can explain the difference.' : 'TL snapshot and tag-level detail currently reconcile.'}</small></div>`;
      }
    } else if (spec.src === 'gv' && spec.tl && !filt && FF.masterProfile && FF.masterProfile.gvTlSnapshot) {
      const ym = p.from.slice(0, 7), nowYm = U.reportYm();
      const snapshots = FF.masterProfile.gvTlSnapshot(spec.tl, spec.tlId);
      const report = ym === nowYm ? snapshots.cur : ym === U.prevMonthKey(nowYm) ? snapshots.last : null;
      if (report) {
        const difference = ledgerTot - report.total;
        reconciliationNote = `<div class="kd-reconciliation"><b>GV REPORT ↔ tag-ledger reconciliation</b><span>GV REPORT TL snapshot: <b>${U.fmt(report.total)}</b> · GV Master / EIR detail: <b>${U.fmt(ledgerTot)}</b> · Difference: <b>${difference > 0 ? '+' : ''}${U.fmt(difference)}</b>.</span><small>${difference ? 'The headline TL card uses the dedicated GV REPORT TL value; class and tag details show the live issuance ledger. A refresh or source-coverage gap can explain the difference.' : 'TL snapshot and tag-level detail currently reconcile.'}</small></div>`;
      }
    }
    // 🆕 v3.125.875 — TL → new KPI layout
    if ((spec.tl || spec.tlId) && !spec.agent && !spec.agentId) {
      const mine = all.filter((r) => (!filt || filt.fn(r)) && rowMatchesSpec(r, spec));
      const mi = k2MonthInfo(mine, p);
      const isGv = spec.src === 'gv' || (cur.length && cur.every((r) => r.channel === 'GV Partner'));
      const tlName = spec.tl || (sheetCtx && sheetCtx.prof && sheetCtx.prof.name) || cur.reduce((t, r) => t || r.tlName, '') || spec.tlId;
      const body = k2Render({ kind: 'tl', name: tlName, tlKey: spec.tl || spec.tlId, id: spec.tlId || '', isGv, rank: 0, spec, cur, prev, tot, ledgerTot, prevTot: ptot, prevLedger: ledgerPtot, prevLabel, prevShort: U.labelYM(pp.from.slice(0, 7)),
        p, periodLabel, periodShort: k2PeriodShort(p), months: mi.months, est: mi.est, lastFull: mi.lastFull, note: reconciliationNote, pending: ffPendingNote(spec), filtLabel: k2FilterLabel(spec), baseTitle: k2BaseTitle(spec),
        links: `<a class="btn small" href="#/masterSearch?q=${encodeURIComponent(tlName)}&k=tl${isGv ? '&ch=gv' : '&ch=ff'}">🔎 Master profile →</a>` });
      return { kicker: `KPI detail · ${isGv ? 'GV' : 'FF'} TL`, title: `${tlName} · ${isGv ? 'GV' : 'FF'} TL`, sub: `${esc(periodLabel)} · <b>${U.fmt(tot)}</b> tags${filt ? ` · ${esc(filt.label)}` : ''}`, body, exportable: true };
    }
    const byClass = tally(cur, (r) => tvcOf(r.cls)), byClassPrev = tally(prev, (r) => tvcOf(r.cls));
    const byChannel = tally(cur, (r) => r.channel), byChannelPrev = tally(prev, (r) => r.channel);
    const byType = tally(cur, (r) => (r.type === 'REPLACEMENT' ? 'Replacement' : 'New issuance')), byTypePrev = tally(prev, (r) => (r.type === 'REPLACEMENT' ? 'Replacement' : 'New issuance'));
    const byVrn = tally(cur, (r) => vrnBucket(r.vrnType)), byVrnPrev = tally(prev, (r) => vrnBucket(r.vrnType));
    const byGroup = tally(cur, (r) => r.group), byGroupPrev = tally(prev, (r) => r.group);
    applySheetBreakdowns(sheetCtx, byChannel, byGroup, byClass, ledgerTot, tot);
    const dayTable = days.length > 1 ? `<section class="kd-sec"><h4>📅 Day-wise (${days.length} days)</h4><div class="table-wrap kd-scroll"><table class="tbl compact kd-tbl"><thead><tr><th>Date</th><th class="num">Total</th><th class="num">VC4</th><th class="num">Commercial</th><th class="num">First Forward</th><th class="num">GV</th><th class="num">Replacement</th><th class="num">Chassis</th></tr></thead><tbody>${days.slice().reverse().map((k) => { const rs = cur.filter((r) => r.key === k); const t = total(rs), v = total(rs.filter((r) => r.group === 'VC4')), g = total(rs.filter((r) => r.channel === 'GV Partner')); return `<tr class="clickable" data-kd-day="${k}"><td><b>${esc(U.labelDateKey(k))}</b> <small class="dim">${esc(U.weekday(U.fromDateKey(k)))}</small></td><td class="num"><b>${U.fmt(t)}</b></td><td class="num">${U.fmt(v)}</td><td class="num">${U.fmt(t - v)}</td><td class="num">${U.fmt(t - g)}</td><td class="num">${U.fmt(g)}</td><td class="num">${U.fmt(total(rs.filter((r) => r.type === 'REPLACEMENT')))}</td><td class="num">${U.fmt(total(rs.filter((r) => /chassis/i.test(r.vrnType))))}</td></tr>`; }).join('')}<tr class="kd-total"><td><b>Grand Total</b></td><td class="num"><b>${U.fmt(ledgerTot)}</b></td><td class="num"><b>${U.fmt(ledgerVc4)}</b></td><td class="num"><b>${U.fmt(ledgerComm)}</b></td><td class="num"><b>${U.fmt(ledgerTot - total(cur.filter((r) => r.channel === 'GV Partner')))}</b></td><td class="num"><b>${U.fmt(total(cur.filter((r) => r.channel === 'GV Partner')))}</b></td><td class="num"><b>${U.fmt(repl)}</b></td><td class="num"><b>${U.fmt(chassis)}</b></td></tr></tbody></table></div><p class="dim small">Click any day → the full breakdown of that day.</p></section>` : '';
    // 📐 Projection / expected card → wahi formula (aaj − 1 basis) jisse card ka number bana
    let formula = '';
    if (!spec.view && /projected|expected|month-?end/i.test(`${spec.title || ''}`) && p.from.endsWith('-01')) {
      const ym = p.from.slice(0, 7), md = U.daysInMonth(ym);
      const b = U.channelBasis ? U.channelBasis(spec.src === 'ff' ? 'ff' : 'gv') : null;
      const fb = U.channelBasis ? U.channelBasis('ff') : null;
      const bb = spec.src === 'both' && fb && b && fb.ym === ym && b.ym !== ym ? fb : b;
      const projDays = bb && bb.ym === ym ? bb.days : Math.round((U.fromDateKey(p.to) - U.fromDateKey(p.from)) / 86400e3) + 1;
      formula = `<div class="kd-formula">📐 Month-end projection = ${U.fmt(tot)} ÷ ${U.fmt(projDays)} din (aaj − 1) × ${U.fmt(md)} din = <b>${U.fmt(U.projectMonthEnd(tot, projDays, ym))}</b></div>`;
    }
    // 🎯⚡ Home "Expected in <month>" / "Run Rate · Per Day" cards: forecast ka apna data — class-wise reported ÷ din × month-days,
    // pichhle months ke saath. (Pehle ye cards sirf MTD ke tags kholte the, jisme forecast kahin dikhta hi nahi tha.)
    let forecast = '';
    if ((spec.view === 'expected' || spec.view === 'runrate') && p.from !== p.to && p.from.endsWith('-01')) {
      const ym = p.from.slice(0, 7), md = U.daysInMonth(ym);
      const od = Math.max(1, Number(p.to.slice(8)) || 1);
      const lym = U.prevMonthKey(ym);
      const lastAll = all.filter((r) => r.key >= `${lym}-01` && r.key <= `${lym}-${U.pad2(U.daysInMonth(lym))}` && (!filt || filt.fn(r)) && rowMatchesSpec(r, spec));
      const line = (label, fn) => { const c = total(cur.filter(fn)); return { label, c, rate: c / od, exp: Math.round((c / od) * md), l: total(lastAll.filter(fn)) }; };
      const lines = [line('VC4', (r) => r.group === 'VC4'), line('VC20', (r) => r.group === 'VC20'), line('VC5+', (r) => r.group !== 'VC4' && r.group !== 'VC20'), line('Total', () => true)];
      const isRun = spec.view === 'runrate';
      const head = isRun ? `⚡ Run rate · per day — ${U.labelYM(ym)}` : `🎯 How “Expected in ${U.labelYM(ym)}” is calculated`;
      formula = `<div class="kd-formula">📐 ${isRun ? 'Run rate' : 'Month-end expected'} = ${U.fmt(ledgerTot)} tags ÷ ${U.fmt(od)} reported days${isRun ? '' : ` × ${U.fmt(md)} days`} = <b>${isRun ? `${U.fmt(ledgerTot / od, true)} / day` : U.fmt(Math.round((ledgerTot / od) * md))}</b></div>`;
      forecast = `<section class="kd-sec"><h4>${head}</h4><div class="table-wrap"><table class="tbl compact kd-tbl"><thead><tr><th>Class</th><th class="num">Reported (1–${U.fmt(od)})</th><th class="num">Per day</th><th class="num">Expected month-end</th><th class="num">${esc(U.labelYM(lym))} (full)</th><th class="num">vs last month</th></tr></thead><tbody>${lines.map((l, i) => `<tr${i === lines.length - 1 ? ' class="kd-total"' : ''}><td><b>${esc(l.label)}</b></td><td class="num">${U.fmt(l.c)}</td><td class="num">${U.fmt(l.rate, true)}</td><td class="num"><b>${U.fmt(l.exp)}</b></td><td class="num">${U.fmt(l.l)}</td><td class="num">${U.deltaHtml(U.growth(l.exp, l.l), { decimals: 1 })}</td></tr>`).join('')}</tbody></table></div><p class="dim small">Only <b>reported days</b> (1–${U.fmt(od)}) are counted — today’s partial day is excluded so the forecast is not inflated. Day-wise actuals are in the table below.</p></section>`;
    }
    // 🎯 "Expected Today" card = pichhle same-weekday ka average → wahi din + unka average yahin is shown.
    if (spec.view === 'weekday' && days.length) {
      const avg = Math.round(ledgerTot / days.length);
      formula = `<div class="kd-formula">📐 Expected today = ${days.slice().reverse().map((k) => U.fmt(total(cur.filter((r) => r.key === k)))).join(' + ')} ÷ ${U.fmt(days.length)} same-weekday days = <b>${U.fmt(avg)}</b></div>`;
    }
    const body = `<div class="kd-hero"><div><span class="kd-kicker">${esc(srcLabel)}</span><div class="kd-big">${U.fmt(tot)} <small>tags</small></div><div class="kd-sub">${esc(periodLabel)}${filt ? ` · filter: <b>${esc(filt.label)}</b>` : ''}</div>${formula}</div><div class="kd-vs">${U.deltaHtml(U.growth(tot, ptot), { decimals: 0 })}<small>vs ${esc(prevLabel)}: <b>${U.fmt(ptot)}</b></small></div></div>
      ${forecast}
      <div class="kd-stats">${stat('VC4 (payable)', U.fmt(vc4), pct(vc4, tot), 'blue', { group: 'VC4', title: `${spec.title || 'Detail'} · VC4` })}${stat('Commercial', U.fmt(comm), pct(comm, tot), 'violet', { group: 'COMM', title: `${spec.title || 'Detail'} · Commercial` })}${ff && gv ? stat('First Forward', U.fmt(ff), pct(ff, tot), 'indigo', { src: 'ff', channel: '', title: `${spec.title || 'Detail'} · First Forward` }) + stat('GV Partner', U.fmt(gv), pct(gv, tot), 'teal', { src: 'gv', channel: '', title: `${spec.title || 'Detail'} · GV Partner` }) : ''}${stat('Replacement', U.fmt(repl), pct(repl, tot), 'amber', { type: 'REPLACEMENT', title: `${spec.title || 'Detail'} · Replacement` })}${stat('Chassis', U.fmt(chassis), pct(chassis, tot), 'orange', { vrnKind: 'chassis', title: `${spec.title || 'Detail'} · Chassis` })}</div>
      <div class="kd-chips">
        ${[['both', 'FF + GV'], ['ff', '🟦 First Forward only'], ['gv', '🟩 GV Partner only']].map(([s, label]) => `<button class="kd-chip ${spec.src === s ? 'green' : ''}" data-kd-spec='${specAttr({ src: s, f: '', agent: '', channel: '', title: `${spec.title || 'Detail'} · ${label}` })}'>${label}</button>`).join('')}
        ${[['vc4', 'VC4'], ['comm', 'Commercial'], ['vc20', 'VC20'], ['vc5p', 'VC5+'], ['repl', 'Replacement'], ['chassis', 'Chassis']].map(([fl, label]) => `<button class="kd-chip ${spec.f === fl ? 'green' : ''}" data-kd-spec='${specAttr({ f: fl, agent: '', channel: '', title: `${spec.title || 'Detail'} · ${label}` })}'>${label}</button>`).join('')}
        ${(spec.f || spec.agent || spec.channel) ? `<button class="kd-chip" data-kd-spec='${specAttr({ f: '', agent: '', channel: '', src: spec.src, title: spec.title })}'>↺ Clear</button>` : ''}
      </div>
      ${agentSection(cur, spec, tot, sheetCtx, ledgerTot)}
      ${breakdownTable('🏷️ Class-wise (how many per class)', byClass, useSheet ? null : byClassPrev, tot, { head: 'Class', prevLabel: pp.label, sortCls: true, drill: (key) => ({ cls: tvcCls(key), f: '', type: '', vrnBucket: '', title: `${spec.title || 'Detail'} · ${key}` }) })}
      <details class="kd-more"><summary>➕ More breakdowns <span class="dim small">· channel, class group, issuance vs replacement, VRN type, class matrices, day-wise</span></summary>
${reconciliationNote}
      <div class="kd-grid">
        ${breakdownTable('🤝 Channel — GV or First Forward', byChannel, useSheet ? null : byChannelPrev, tot, { head: 'Channel', prevLabel: pp.label, drill: (key) => ({ src: /GV Partner/i.test(key) ? 'gv' : 'ff', channel: '', f: '', cls: '', type: '', vrnBucket: '', agent: '', agentId: '', title: `${spec.title || 'Detail'} · ${key}` }) })}
        ${breakdownTable('Class group', byGroup, useSheet ? null : byGroupPrev, tot, { head: 'Group', prevLabel: pp.label, sortCls: true, drill: (key) => ({ f: key === 'VC4' ? 'vc4' : key === 'VC20' ? 'vc20' : 'vc5p', cls: '', type: '', vrnBucket: '', title: `${spec.title || 'Detail'} · ${key}` }) })}
      </div>
      <div class="kd-grid">
        ${breakdownTable('🔁 New issuance vs Replacement', byType, byTypePrev, ledgerTot, { head: 'Type', prevLabel: pp.label, drill: (key) => ({ type: key === 'Replacement' ? 'REPLACEMENT' : 'NOT_REPLACEMENT', cls: '', f: '', vrnBucket: '', title: `${spec.title || 'Detail'} · ${key}` }) })}
        ${breakdownTable('🧩 Chassis / New VRN / Wrong VRN', byVrn, byVrnPrev, ledgerTot, { head: 'VRN type', prevLabel: pp.label, drill: (key) => ({ vrnBucket: key, cls: '', f: '', type: '', title: `${spec.title || 'Detail'} · ${key}` }) })}
      </div>
      ${matrix('🧮 Class × Issuance / Replacement', cur, (r) => tvcOf(r.cls), (r) => (r.type === 'REPLACEMENT' ? 'Replacement' : 'Issuance'), { head: 'Class', sortCls: true, drillRow: (key) => ({ cls: tvcCls(key), f: '', type: '', vrnBucket: '' }), drillCell: (cls, type) => ({ cls: tvcCls(cls), f: '', type: type === 'Replacement' ? 'REPLACEMENT' : 'NOT_REPLACEMENT', vrnBucket: '' }) })}
      ${matrix('🧮 Class × Chassis / VRN', cur, (r) => tvcOf(r.cls), (r) => vrnBucket(r.vrnType).replace(/^New \/ VRN.*/, 'New / VRN'), { head: 'Class', sortCls: true, drillRow: (key) => ({ cls: tvcCls(key), f: '', type: '', vrnBucket: '' }), drillCell: (cls, bucket) => ({ cls: tvcCls(cls), f: '', type: '', vrnBucket: bucket }) })}
      ${matrix('🧮 Class × Channel', cur, (r) => tvcOf(r.cls), (r) => r.channel, { head: 'Class', sortCls: true, drillRow: (key) => ({ cls: tvcCls(key), f: '', type: '', vrnBucket: '' }), drillCell: (cls, channel) => ({ cls: tvcCls(cls), src: /GV Partner/i.test(channel) ? 'gv' : 'ff', channel: '', f: '', type: '', vrnBucket: '' }) })}
      ${dayTable}
      </details>
      ${ffPendingNote(spec)}
      <section class="kd-sec" id="kd-raw"><h4>📄 All ${U.fmt(ledgerTot || tot)} tags (tag-level list)</h4>
        <p class="dim small">One row per tag: Tag ID, VRN, class, type, VRN type, status, agent, TL, channel. ${spec.src === 'gv' ? '' : 'First Forward rows will now come on demand from the Google Sheet (EIR).'}</p>
        <div class="btn-row"><button class="btn primary" data-kd-raw>📄 Load all ${U.fmt(ledgerTot || tot)} rows</button></div><div id="kd-raw-body"></div></section>`;
    return { kicker: `KPI detail · ${spec.page || ''}`, title: spec.title || 'KPI detail', sub: `${esc(periodLabel)} · <b>${U.fmt(tot)}</b> tags${filt ? ` · ${esc(filt.label)}` : ''}`, body, exportable: true };
  }
  /** 👥 "Kisne lagaye" — agent-wise (GV agent ya FF agent), poori clickable list.
      Har row par click → us agent ka poora detail (day-wise, class-wise, tags) usi drawer me. */
  function agentSection(cur, spec, tot, sheetCtx, ledgerTot) {
    const useSheetTeam = !!(sheetCtx && sheetCtx.isTl && sheetCtx.headlineTotal !== null && Array.isArray(sheetCtx.members) && sheetCtx.members.length);
    if (!cur.length && !useSheetTeam) return '';
    const map = new Map();
    cur.forEach((r) => {
      const name = r.agentName || r.agentId || 'Unknown';
      const key = `${r.channel}|${personKey(r.agentId || name)}`;
      const a = map.get(key) || { name, channel: r.channel, tl: r.tlName || '', id: r.agentId || '', n: 0, vc4: 0, comm: 0, repl: 0, chassis: 0, days: new Set() };
      a.n += r.n; a.days.add(r.key);
      if (r.group === 'VC4') a.vc4 += r.n;
      if (r.group !== 'VC4') a.comm += r.n;
      if (r.type === 'REPLACEMENT') a.repl += r.n;
      if (/chassis/i.test(r.vrnType || '')) a.chassis += r.n;
      if (!a.tl && r.tlName) a.tl = r.tlName;
      if (!a.id && r.agentId) a.id = r.agentId;
      map.set(key, a);
    });
    if (useSheetTeam && ledgerTot !== tot) {
      const sheetMap = new Map();
      sheetCtx.members.forEach((m) => {
        const key = `GV Partner|${personKey(m.id || m.name)}`;
        const existing = map.get(key) || map.get(`GV Partner|${personKey(m.name)}`);
        sheetMap.set(key, {
          name: m.name, channel: 'GV Partner', tl: m.tl || (existing && existing.tl) || '', id: m.id || (existing && existing.id) || '',
          isSelf: m.isSelf, n: m.sheetN, vc4: m.sheetVc4, comm: m.sheetComm,
          ledgerN: existing ? existing.n : 0,
          repl: existing ? existing.repl : 0, chassis: existing ? existing.chassis : 0,
          days: existing ? existing.days : new Set()
        });
      });
      map.clear();
      for (const [k, v] of sheetMap.entries()) map.set(k, v);
    }
    // 🟩 v3.125.282 — EIR ki GV rows me agent nahi hota ("Unknown") → GV Master ledger se usi date / class ke agent-wise numbers
    try {
      const isUnk = (r) => r.channel === 'GV Partner' && !r.agentId && !r.agentName;
      const unkRows = cur.filter(isUnk);
      const ledgerFn = FF.gv && typeof FF.gv.rows === 'function' ? FF.gv.rows : null;
      if (unkRows.length && ledgerFn && !unkRows.every((r) => r.type === 'REPLACEMENT')) {
        const keys = new Set(unkRows.map((r) => r.key)), groups = new Set(unkRows.map((r) => r.group).filter(Boolean));
        const unkTot = unkRows.reduce((x, r) => x + (Number(r.n) || 0), 0);
        const led = (ledgerFn() || []).filter((x) => x && x.date && keys.has(U.dateKey(new Date(x.date))) && (!groups.size || groups.has(x.group)));
        if (led.length) {
          for (const [k, v] of [...map.entries()]) if (v.channel === 'GV Partner' && !v.id && (!v.name || v.name === 'Unknown')) map.delete(k);
          let ledTot = 0;
          led.forEach((x) => {
            const name = x.agentName || x.agentId || 'Unknown';
            const key = `GV Partner|${personKey(x.agentId || name)}`;
            const a = map.get(key) || { name, channel: 'GV Partner', tl: x.tlName || '', id: x.agentId || '', n: 0, vc4: 0, comm: 0, repl: 0, chassis: 0, days: new Set(), fromMaster: true };
            a.n += 1; ledTot += 1; a.days.add(U.dateKey(new Date(x.date)));
            if (x.group === 'VC4') a.vc4 += 1; else a.comm += 1;
            // v3.125.935 — GV Master se Replacement (status / tag type) aur Chassis (VRN length rule / tag type) bhi gino
            if (/replacement/i.test(`${x.status || ''} ${x.tagType || ''}`)) a.repl += 1;
            if (/chassis/i.test((FF.config.vrnStatus && FF.config.vrnStatus(x.vrn)) || x.tagType || '')) a.chassis += 1;
            if (!a.tl && x.tlName) a.tl = x.tlName;
            map.set(key, a);
          });
          const left = unkTot - ledTot;
          if (left > 0) {
            // EIR (IDFC) me GV ke itne tags hain, par GV Master sheet me in dates/classes ki utni rows nahi — agent pata nahi.
            const ud = new Set(unkRows.map((r) => r.key));
            const uRepl = unkRows.filter((r) => r.type === 'REPLACEMENT').reduce((x, r) => x + (Number(r.n) || 0), 0);
            map.set('GV Partner|__unk', { name: 'GV · not in GV Master yet (agent not known)', unknown: true, channel: 'GV Partner', tl: '—', id: '', n: left, vc4: 0, comm: 0, repl: 0, chassis: 0, days: ud, note: `EIR has ${U.fmt(unkTot)} GV tags for these days, GV Master has ${U.fmt(ledTot)} → ${U.fmt(left)} tags have no agent yet${uRepl ? ` (EIR replacement rows: ${U.fmt(uRepl)})` : ''}` });
          }
        }
      }
    } catch { /* GV Master ledger optional */ }
    const all = [...map.values()].sort((a, b) => b.n - a.n);
    const gv = all.filter((a) => a.channel === 'GV Partner');
    const ff = all.filter((a) => a.channel !== 'GV Partner');
    const top = all.slice(0, 60);
    const rows = top.map((a, i) => `<tr class="clickable" data-kd-agent="${esc(a.name)}" data-kd-agent-id="${esc(a.id || '')}" data-kd-agent-channel="${a.channel === 'GV Partner' ? 'gv' : 'ff'}" title="Click → ${esc(a.name)} ka poora detail">
      <td class="dim">${i + 1}</td>
      <td><b>${esc(a.name)}</b>${a.isSelf ? ' <span class="badge blue">TL own</span>' : ''}${a.id ? ` <small class="dim">${esc(a.id)}</small>` : ''}${a.note ? `<br><small class="dim">${esc(a.note)}</small>` : ''}</td>
      <td><span class="kd-badge ${a.channel === 'GV Partner' ? 'gv' : 'ff'}">${a.channel === 'GV Partner' ? '🟩 GV' : '🟦 FF'}</span></td>
      <td>${esc(a.tl || (a.channel === 'GV Partner' ? 'Direct' : '—'))}</td>
      <td class="num"><b>${U.fmt(a.n)}</b>${a.ledgerN !== undefined && a.ledgerN !== a.n ? ` <small class="dim">(ledger ${U.fmt(a.ledgerN)})</small>` : ''}</td>
      <td class="num">${pct(a.n, tot)}</td>
      <td class="num">${a.unknown ? '—' : U.fmt(a.vc4)}</td>
      <td class="num">${a.unknown ? '—' : U.fmt(a.comm)}</td>
      <td class="num">${a.unknown ? '—' : U.fmt(a.repl)}</td>
      <td class="num">${a.unknown ? '—' : U.fmt(a.chassis)}</td>
      <td class="num">${U.fmt(a.days.size)}</td>
    </tr>`).join('');
    const tlTally = useSheetTeam && ledgerTot !== tot
      ? new Map([[`${sheetCtx.prof.name || spec.tl || 'Direct'} · GV`, tot]])
      : tally(cur, (r) => `${r.tlName || 'Direct'} · ${r.channel === 'GV Partner' ? 'GV' : 'FF'}`);
    return `<section class="kd-sec"><h4>👥 Agent-wise <span class="dim small">· ${all.length} agents · ${gv.length} GV · ${ff.length} FF</span></h4>
      <p class="dim small">Click any agent → its day-wise, class-wise and tag-level detail opens in the same drawer (you can keep clicking deeper).</p>
      <div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl"><thead><tr><th>#</th><th>Agent</th><th>Channel</th><th>TL</th><th class="num">Tags</th><th class="num">Share</th><th class="num">VC4</th><th class="num">Comm.</th><th class="num">Repl.</th><th class="num">Chassis</th><th class="num">Days</th></tr></thead><tbody>${rows}<tr class="kd-total"><td colspan="4"><b>Grand Total (${all.length} agents)</b></td><td class="num"><b>${U.fmt(tot)}</b></td><td class="num">100%</td><td class="num"><b>${U.fmt(useSheetTeam && ledgerTot !== tot ? (sheetCtx.headlineVc4 ?? U.sum(all, (a) => a.vc4)) : U.sum(all, (a) => a.vc4))}</b></td><td class="num"><b>${U.fmt(useSheetTeam && ledgerTot !== tot ? (sheetCtx.headlineComm ?? U.sum(all, (a) => a.comm)) : U.sum(all, (a) => a.comm))}</b></td><td class="num"><b>${U.fmt(U.sum(all, (a) => a.repl))}</b></td><td class="num"><b>${U.fmt(U.sum(all, (a) => a.chassis))}</b></td><td class="num">—</td></tr></tbody></table></div>
      ${all.length > top.length ? `<p class="dim small">Top ${top.length} shown — full ${all.length} the agents Excel is available from "⬇ Breakdown Excel".</p>` : ''}
      ${tlTally.size <= 1 ? '' : breakdownTable('🧑‍💼 TL-wise (with channel)', tlTally, null, tot, { head: 'TL · channel', drill: (key) => { const [tlPart, chPart] = String(key).split(' · '); return { tl: tlPart === 'Direct' ? '' : tlPart, src: chPart === 'GV' ? 'gv' : 'ff', title: `TL ${tlPart}` }; } })}
    </section>`;
  }

  /** Ek agent ka poora detail — drawer ke andar se dobara drawer (deep click-through). */
  async function agentDetail(spec) {
    const name = spec.agent;
    const src = spec.src === 'ff' || spec.src === 'gv' ? spec.src : 'both';
    const wanted = [spec.agent, spec.agentId].map(personKey).filter(Boolean);
    const all = (await issuanceRows(src, spec)).filter((r) => {
      if (!wanted.length || ![r.agentName, r.agentId].map(personKey).some((key) => wanted.includes(key))) return false;
      return rowMatchesSpec(r, spec);
    });
    const p = period(spec, all);
    const inRange = all.filter((r) => inP(r, p));
    const ledgerTot = total(inRange);
    const channel = inRange.length ? inRange[0].channel : (spec.channel === 'gv' || spec.src === 'gv' ? 'GV Partner' : 'First Forward');
    const sheetCtx = gvSheetContext(spec, p, ledgerTot);
    const useSheet = !!(sheetCtx && sheetCtx.headlineTotal !== null);
    const tot = useSheet ? sheetCtx.headlineTotal : ledgerTot;
    // TL naam — issuance rows se; na mile to stock ageing index / performance list se (v3.28: drawer me TL hamesha dikhe).
    let tl = inRange.reduce((t, r) => t || r.tlName, '') || (sheetCtx && sheetCtx.prof && sheetCtx.prof.tl && sheetCtx.prof.tl.name) || '';
    const id = inRange.reduce((t, r) => t || r.agentId, '') || spec.agentId || (sheetCtx && sheetCtx.prof && sheetCtx.prof.id) || '';
    if (!tl) {
      const node = FF.stockAge && FF.stockAge.forAgent(spec.agentId || name);
      if (node && node.tl) tl = node.tl;
      if (!tl && FF.pages.performance && FF.pages.performance.agents) {
        const a = (FF.pages.performance.agents() || []).find((x) => personKey(x.name) === personKey(name) || (spec.agentId && String(x.id) === String(spec.agentId)));
        if (a && a.tlName) tl = a.tlName;
      }
    }
    const byDay = tally(inRange, (r) => r.key);
    const byCls = tally(inRange, (r) => tvcOf(r.cls));
    const byGroup = tally(inRange, (r) => r.group);
    const byChannel = tally(inRange, (r) => r.channel);
    applySheetBreakdowns(sheetCtx, byChannel, byGroup, byCls, ledgerTot, tot);
    const byType = tally(inRange, (r) => (r.type === 'REPLACEMENT' ? 'Replacement' : 'New issuance'));
    const byVrn = tally(inRange, (r) => vrnBucket(r.vrnType));
    const days = [...byDay.keys()].sort();
    const periodLabel = p.from === p.to ? U.labelDateKey(p.from, true) : `${U.labelDateKey(p.from, true)} → ${U.labelDateKey(p.to, true)}`;
    const otherRows = (await issuanceRows('both', spec)).filter((r) => (r.agentName || '') !== name);
    const rank = [...tally(otherRows.concat(inRange), (r) => r.agentName || r.agentId || '—').entries()].sort((a, b) => b[1] - a[1]).findIndex(([k]) => k === name) + 1;
    state.rows = inRange; state.period = p; state.spec = spec; state.raw = null;
    const ledgerVc4 = total(inRange.filter((r) => r.group === 'VC4'));
    const ledgerComm = total(inRange.filter((r) => r.group !== 'VC4'));
    const totVc4 = useSheet ? sheetCtx.headlineVc4 : ledgerVc4;
    const totComm = useSheet ? sheetCtx.headlineComm : ledgerComm;
    const totChassis = total(inRange.filter((r) => /chassis/i.test(r.vrnType)));
    const totRepl = total(inRange.filter((r) => r.type === 'REPLACEMENT'));
    let reconciliationNote = '';
    if (sheetCtx) {
      const difference = ledgerTot - sheetCtx.fullTotal;
      reconciliationNote = `<div class="kd-reconciliation"><b>GV REPORT ↔ tag-ledger reconciliation</b><span>GV REPORT agent snapshot: <b>${U.fmt(sheetCtx.fullTotal)}</b> (VC4 <b>${U.fmt(sheetCtx.fullVc4)}</b> · Commercial <b>${U.fmt(sheetCtx.fullComm)}</b>) · GV Master / EIR detail: <b>${U.fmt(ledgerTot)}</b> · Difference: <b>${difference > 0 ? '+' : ''}${U.fmt(difference)}</b>.</span><small>${difference ? 'Headline & summary cards show the GV REPORT sheet value; day-wise & tag-level tables below come from the GV Master / EIR tag ledger.' : 'GV REPORT snapshot and tag-level detail currently reconcile.'}</small></div>`;
    }
    // 🆕 v3.125.875 — agent → new KPI layout
    {
      const pp = previousPeriod(p);
      const prevRows = all.filter((r) => inP(r, pp));
      const mi = k2MonthInfo(all, p);
      const isGv = channel === 'GV Partner';
      const k2body = k2Render({ kind: 'agent', name, id, tl, isGv, rank, spec, cur: inRange, prev: prevRows, tot, ledgerTot, prevTot: total(prevRows), prevLedger: total(prevRows), prevLabel: pp.label, prevShort: U.labelYM(pp.from.slice(0, 7)),
        p, periodLabel, periodShort: k2PeriodShort(p), months: mi.months, est: mi.est, lastFull: mi.lastFull, note: reconciliationNote, filtLabel: k2FilterLabel(spec), baseTitle: k2BaseTitle(spec),
        links: `<a class="btn small" href="#/performance?agent=${encodeURIComponent(name)}">🏆 Performance →</a><a class="btn small" href="#/masterSearch?q=${encodeURIComponent(name)}">🔎 Master profile →</a>` });
      return { kicker: 'KPI detail · Agent', title: `${name} · ${isGv ? 'GV' : 'FF'} agent`, sub: `${esc(periodLabel)} · <b>${U.fmt(tot)}</b> tags`, body: k2body, exportable: true, agent: name, period: p, spec };
    }
  }

  // ---- raw tag-level rows ---------------------------------------------------------------------
  // 📄 Last level = sheet ki asli rows. GV rows GV Master tab se (serial/barcode ke saath),
  //    FF rows EIR tab se — dono LIVE sheet se nikalkar dikhaye jaate hain.
  const RAW_HEAD = ['Date', 'Tag ID', 'VRN', 'Class', 'Type', 'VRN type', 'Status', 'Agent', 'Agent ID', 'TL', 'Channel', 'Barcode / serial', 'Issue time'];
  // v3.125.1029 — in tables and files the time stands next to the date; in the row itself it is last, so nothing else moves.
  const T24 = (t) => String(t || '').replace(/^(\d):/, '0$1:');   // GV Master writes 9:58:46, EIR 09:58:46
  const RAW_ORDER = [0, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const RAW_VIEW = { header: RAW_ORDER.map((i) => RAW_HEAD[i]), row: (r) => RAW_ORDER.map((i) => (i === 12 ? U.clock12(r[12]) : r[i])) };
  /** 🟩 GV Master sheet ki live rows (date range + spec filter) — asli sheet data, koi extra query nahi. */
  function gvMasterRawRows(spec, p) {
    const G = FF.gv;
    if (!G || typeof G.rows !== 'function') return [];
    const filt = filterOf(spec.f);
    const wanted = [spec.agent, spec.agentId].map(personKey).filter(Boolean);
    let sourceRows = G.rows();
    if ((spec.tlId || spec.tl) && typeof G.tlIssuanceRows === 'function') {
      const teamRows = G.tlIssuanceRows(spec.tlId, spec.tl);
      sourceRows = Array.isArray(teamRows) ? teamRows : [];
    } else if ((spec.agentId || spec.agent) && typeof G.agentIssuanceRows === 'function') {
      const agentRows = G.agentIssuanceRows(spec.agentId, spec.agent);
      if (Array.isArray(agentRows)) sourceRows = agentRows;
    }
    const out = [];
    for (const r of sourceRows) {
      const key = r.date ? U.dateKey(r.date) : '';
      if (!key || key < p.from || key > p.to) continue;
      const type = /replacement/i.test(r.status || '') ? 'REPLACEMENT' : 'ISSUANCE';
      const row = {
        key, tagId: r.tagId || '', vrn: r.vrn || '', cls: r.cls, group: r.group, type,
        vrnType: FF.config.vrnStatus(r.vrn) || r.tagType || '', vrnRule: !!FF.config.vrnStatus(r.vrn), status: r.status || '', channel: 'GV Partner',
        agentName: r.agentName || '', agentId: r.agentId || '', tlName: r.tlName || '', tlId: r.tlId || '',
        barcode: r.serial || '', amount: Number(r.amount) || 0, commission: Number(r.commission) || 0, n: 1
      };
      if (filt && !filt.fn(row)) continue;
      if (wanted.length && ![row.agentName, row.agentId].map(personKey).some((k) => wanted.includes(k))) continue;
      if (!rowMatchesSpec(row, spec)) continue;
      out.push([row.key, row.tagId, row.vrn, row.cls, row.type, row.vrnType, row.status, row.agentName, row.agentId, row.tlName, row.channel, row.barcode, T24(r.time)]);
    }
    return out;
  }

  function gvMasterScopeAvailable(spec) {
    const G = FF.gv;
    if (!G || typeof G.get !== 'function' || !Array.isArray(G.get('master'))) return false;
    if ((spec.tlId || spec.tl) && typeof G.tlIssuanceRows === 'function') return Array.isArray(G.tlIssuanceRows(spec.tlId, spec.tl));
    if ((spec.agentId || spec.agent) && typeof G.agentIssuanceRows === 'function') return Array.isArray(G.agentIssuanceRows(spec.agentId, spec.agent));
    return true;
  }
  // 💾 v3.125.526 — "Full data" tag list ki saved copy (browser IndexedDB, har user ki alag): click par turant dikhti hai,
  // naya data peeche se aata hai. Pehle har baar Google se 7 hisson me aati thi (1-3 min).
  const RAWSAVE = {
    MAX_AGE: 48 * 3600e3, MAX_ROWS: 40000, KEEP: 25, db: null,
    key(spec, p) {
      try {
        if (!spec || !p || !p.from) return '';
        const u = (FF.auth && FF.auth.user && FF.auth.user.username) || ''; if (!u) return '';
        const skip = new Set(['title', 'cardValue', 'foot', 'kicker', 'sub', '_pre', 'icon', 'tone']);
        const s = {};
        Object.keys(spec).sort().forEach((k) => { const v = spec[k]; if (!skip.has(k) && (v === null || ['string', 'number', 'boolean'].includes(typeof v))) s[k] = v; });
        return `kdraw|${u}|${p.from}|${p.to}|${JSON.stringify(s)}`;
      } catch { return ''; }
    },
    open() {
      if (RAWSAVE.db) return RAWSAVE.db;
      RAWSAVE.db = new Promise((resolve) => {
        try {
          if (typeof indexedDB === 'undefined') return resolve(null);
          const rq = indexedDB.open('ffdash-sheets', 1);   // data.js jaisa hi db/store
          rq.onupgradeneeded = () => { try { rq.result.createObjectStore('q'); } catch { /* ignore */ } };
          rq.onsuccess = () => resolve(rq.result); rq.onerror = () => resolve(null); rq.onblocked = () => resolve(null);
        } catch { resolve(null); }
      });
      return RAWSAVE.db;
    },
    async get(k) {
      try {
        if (!k) return null; const db = await RAWSAVE.open(); if (!db) return null;
        const v = await new Promise((res) => { try { const r = db.transaction('q', 'readonly').objectStore('q').get(k); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); } catch { res(null); } });
        return v && Array.isArray(v.rows) && v.rows.length && Date.now() - v.t < RAWSAVE.MAX_AGE ? v : null;
      } catch { return null; }
    },
    async put(k, rows, extra) {
      try {
        if (!k || !Array.isArray(rows) || !rows.length || rows.length > RAWSAVE.MAX_ROWS) return;
        const db = await RAWSAVE.open(); if (!db) return;
        const st = db.transaction('q', 'readwrite').objectStore('q');
        st.put({ t: Date.now(), rows, ...(extra || {}) }, k);
        // older saved copies hatao (sirf KEEP sabse nayi rakho)
        const all = [];
        const cur = st.openCursor(IDBKeyRange.bound('kdraw|', 'kdraw|\uffff'));
        cur.onsuccess = () => { const c = cur.result; if (c) { all.push({ k: c.key, t: (c.value && c.value.t) || 0 }); c.continue(); } else if (all.length > RAWSAVE.KEEP) { all.sort((x, y) => y.t - x.t).slice(RAWSAVE.KEEP).forEach((o) => { try { st.delete(o.k); } catch { /* ignore */ } }); } };
      } catch { /* quota / private mode — ignore */ }
    }
  };
  /** Saved copy dikhao (agar hai) aur peeche se naya laao. true = saved dikha di gayi. */
  async function showSavedRaw(spec, per) {
    const rk = RAWSAVE.key(spec, per);
    const saved = rk ? await RAWSAVE.get(rk) : null;
    if (!saved || state.spec !== spec) return false;
    state.raw = saved.rows; state.rawSrc = saved.src || 'EIR (saved copy)'; state.rawGv = saved.gv || 0; state.rawCache = null;
    renderRaw('');
    const el = U.$('#kd-raw-body');
    if (el) el.insertAdjacentHTML('afterbegin', `<p class="dim small kd-raw-saved">💾 Saved copy shown (${new Date(saved.t).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}) · new data is loading in the background…</p>`);
    (async () => {
      try {
        const fresh = await loadRaw(spec, per);   // specArg ke saath: state / progress ko nahi chhedta
        if (!Array.isArray(fresh)) return;
        RAWSAVE.put(rk, fresh, { src: saved.src, gv: saved.gv });
        if (state.spec === spec && U.$('#kd-raw-body')) { const q = (U.$('#kd-raw-q') || {}).value || ''; state.raw = fresh; renderRaw(q); }
      } catch { /* saved copy hi sahi — error mat dikhao */ }
    })();
    return true;
  }
  async function loadRaw(specArg, pArg) {
    const spec = specArg || state.spec, p = pArg || state.period, keep = !specArg;
    const out = [];
    const wantGv = spec.src === 'gv' || spec.src === 'both';
    const wantFf = spec.src === 'ff' || spec.src === 'both';
    // 🟩 GV side — GV Master tab se (live). Master load ho chubelongs to to Google par dobara query nahi.
    const eirOnly = eirOnlySpec(spec);
    // GV ki aaj ki rows sirf GV Master me hoti hain (EIR me nahi) — pehle master load hone do (max 25s).
    if (wantGv && !eirOnly && FF.gv && typeof FF.gv.need === 'function' && !gvMasterScopeAvailable(spec)) {
      await Promise.race([FF.gv.need('master').catch(() => null), new Promise((r) => setTimeout(r, 25000))]);
    }
    const gvRows = wantGv && !eirOnly ? gvMasterRawRows(spec, p) : [];
    const gvFromMaster = wantGv && !eirOnly && gvMasterScopeAvailable(spec);
    out.push(...gvRows);
    // 🟦 FF side (aur GV ka fallback jab GV Master load na hua ho) — EIR tab se.
    const needsEir = wantFf || (wantGv && !gvFromMaster);
    if (needsEir) {
      const e = FF.config.eir;
      const cols = [e.date, e.tagId, e.vrn, e.cls, e.type, e.vrnType, e.status, e.agentName, e.agentId, e.tlName, e.masterId, e.gvName, e.gvId, ...(e.time ? [e.time] : [])];
      // ⚡ v214 — agent / TL ki report: Google side par hi naam ke sabse lambe shabd se pre-filter (poora network nahi aata, limit me nahi katta).
      // Exact match neeche rowMatchesSpec karta hai.
      let pre = '';
      if (spec._pre) {
        const tok = String(spec.tl || spec.agent || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter((w) => w.length >= 3).sort((a, b) => b.length - a.length)[0];
        const ors = [];
        if (tok) [e.agentName, e.tlName, e.gvName].filter(Boolean).forEach((c) => ors.push(`lower(${c}) contains '${tok}'`));
        const id = String(spec.agentId || spec.tlId || '').replace(/[^A-Za-z0-9]/g, '');
        if (id) [e.agentId, e.gvId].filter(Boolean).forEach((c) => ors.push(`${c} = '${id}'`));
        if (ors.length) pre = ` and (${ors.join(' or ')})`;
      }
      // ⚡ v3.125.289 — EIR sheet bahut badi hai: ek query (1 din ki bhi) ~25-30s leti hai, poora mahina ~90s+.
      //    Isliye range ko 4-4 din ke tukdon me baant kar 4 ek saath (har tukda Google ke 45-90s timeout ke andar), progress dikhti hai.
      const spans = [];
      const addK = (k, n) => { const d = U.fromDateKey(k); d.setDate(d.getDate() + n); return U.dateKey(d); };
      for (let a = p.from; a <= p.to && spans.length < 60;) { const b0 = addK(a, 3); const b = b0 > p.to ? p.to : b0; spans.push([a, b]); a = addK(b, 1); }
      const parts = new Array(spans.length); let nextSpan = 0, doneSpans = 0, gotRows = 0;
      const prog = (msg) => {
        const el = U.$('#kd-raw-body'); const sp = el && el.querySelector('.kd-raw-prog');
        if (sp) sp.textContent = msg; else if (el && keep) el.insertAdjacentHTML('afterbegin', `<p class="dim small kd-raw-prog">${esc(msg)}</p>`);
        // v3.125.450 — smart loader: "3 / 5 hisse" par bharti bar, warna chalti hui bar
        try {
          const m = /(\d+) \/ (\d+) hisse/.exec(String(msg)); const host = el && el.querySelector('.kd-raw-prog'); if (!host) return;
          let bar = el.querySelector('.ux3-prog'); if (!bar) { host.insertAdjacentHTML('afterend', '<div class="ux3-prog"><i></i></div>'); bar = el.querySelector('.ux3-prog'); }
          if (m) { bar.classList.remove('ind'); bar.firstChild.style.width = Math.max(8, Math.round((+m[1] / +m[2]) * 100)) + '%'; } else bar.classList.add('ind');
        } catch { /* optional */ }
      };
      const tqFor = (a, b) => `select ${cols.join(', ')} where toDate(${e.date}) >= date '${a}' and toDate(${e.date}) <= date '${b}'${pre} order by ${e.date} desc limit 60000`;
      const worker = async () => {
        while (nextSpan < spans.length) {
          const k = nextSpan++;
          const [a, b] = spans[k];
          parts[k] = await FF.data.query(e.sheet, tqFor(a, b), { timeoutMs: 120000 });
          doneSpans++; gotRows += (parts[k].rows || []).length;
          if (spans.length > 1) prog(`⏳ ${doneSpans} / ${spans.length} hisse aa gaye · ${U.fmt(gotRows)} rows… (the Google Sheet is large, it takes a little time)`);
        }
      };
      // 🗂️ v3.125.291 — pehle server ka din-wise cache (kal tak ke din disk par saved, aaj live) → click par seconds me.
      let t = null; state.rawCache = null;
      try {
        prog('⏳ Rows are loading… (data up to yesterday is saved, today is live)');
        // auth.api ka 60s timeout yahan chhota — pehli baar (din save nahi) server Google se laata hai, 3 min tak ruko.
        const t0 = Date.now(); const tick = setInterval(() => prog(`⏳ Rows are loading… ${Math.round((Date.now() - t0) / 1000)}s (being saved for the first time — instant next time)`), 1000);
        const ac = new AbortController(); const tmo = setTimeout(() => ac.abort(), 180000);
        // v3.125.584 — agent / TL report: server par hi filter (pre ke wahi shabd / ID) — payload chhota, turant
        const who = spec._pre ? `${spec.agent ? `&agent=${encodeURIComponent(spec.agent)}` : ''}${spec.tl ? `&tl=${encodeURIComponent(spec.tl)}` : ''}${spec.agentId ? `&agentId=${encodeURIComponent(spec.agentId)}` : ''}${spec.tlId ? `&tlId=${encodeURIComponent(spec.tlId)}` : ''}` : '';
        let j;
        try {
          // v3.125.527 — pehle sirf saved din (turant); poora ho to wahi, nahi to neeche poora load
          try {
            const ac0 = new AbortController(); const t0m = setTimeout(() => ac0.abort(), 70000);
            const r0 = await fetch(`/api/eir-raw?fast=1&from=${encodeURIComponent(p.from)}&to=${encodeURIComponent(p.to)}${who}`, { credentials: 'same-origin', cache: 'no-store', signal: ac0.signal });
            clearTimeout(t0m);
            const j0 = r0.ok ? await r0.json().catch(() => null) : null;
            if (j0 && Array.isArray(j0.rows) && !j0.partial) j = j0;
          } catch { /* poora load neeche */ }
          // v3.125.667 — saved days still being restored (right after a server restart): ask the saved copy again for up to ~60 s
          //    instead of falling straight to the slow full Google read (that took minutes and showed "Building…")
          for (let k = 0; !j && k < 8; k++) {
            prog('⏳ Saved rows are being restored on the server… a few seconds');
            await new Promise((r) => setTimeout(r, 6000));
            try {
              const ac1 = new AbortController(); const t1m = setTimeout(() => ac1.abort(), 50000);
              const r1 = await fetch(`/api/eir-raw?fast=1&from=${encodeURIComponent(p.from)}&to=${encodeURIComponent(p.to)}${who}`, { credentials: 'same-origin', cache: 'no-store', signal: ac1.signal });
              clearTimeout(t1m);
              const j1 = r1.ok ? await r1.json().catch(() => null) : null;
              if (j1 && Array.isArray(j1.rows) && !j1.partial) j = j1;
            } catch { /* next try */ }
          }
          if (!j) {
          const res = await fetch(`/api/eir-raw?from=${encodeURIComponent(p.from)}&to=${encodeURIComponent(p.to)}${who}`, { credentials: 'same-origin', cache: 'no-store', signal: ac.signal });
          j = await res.json().catch(() => null);
          if (!res.ok) throw new Error((j && j.error) || `HTTP ${res.status}`);
          }
        } finally { clearInterval(tick); clearTimeout(tmo); }
        if (j && Array.isArray(j.rows)) { t = { rows: j.rows }; state.rawCache = { cached: j.cachedDays, fetched: j.fetchedDays, ms: j.ms, errors: (j.errors || []).length }; }
      } catch { t = null; }
      if (!t) {
        if (spans.length > 1) prog(`⏳ 0 / ${spans.length} part… tag-level rows are coming from Google Sheet`);
        await Promise.all(Array.from({ length: Math.min(4, spans.length) }, worker));
        t = { rows: parts.reduce((acc, x) => (x && x.rows ? acc.concat(x.rows) : acc), []) };
      }
      const D = FF.data;
      // 🟩 v3.125.291 — EIR ki GV rows me agent / ID khaali aur TL = "ApnaPayment" aata tha → Tag ID se GV Master
      //    me agent naam, agent ID aur GV TL bhar do (master did not load to 12s tak ruko).
      let gvByTag = null;
      if (wantGv && FF.gv && typeof FF.gv.rows === 'function') {
        if (typeof FF.gv.need === 'function' && !Array.isArray(FF.gv.get && FF.gv.get('master'))) await Promise.race([FF.gv.need('master').catch(() => null), new Promise((r) => setTimeout(r, 12000))]);
        try { gvByTag = new Map(); for (const g of FF.gv.rows() || []) { const k = String(g.tagId || '').toUpperCase().trim(); if (k) gvByTag.set(k, g); } } catch { gvByTag = null; }
      }
      const filt = filterOf(spec.f);
      for (const r of t.rows) {
        const d = D.cellDate(r[0]);
        const cls = (() => { const c = D.cellText(r[3]).toUpperCase().trim(); const k = /^\d+$/.test(c) ? `VC${c}` : c || 'NA'; return U.tvcClass ? U.tvcClass(k) : k; })();
        const channel = FF.model.channelOf(D.cellText(r[10]), D.cellText(r[9]));
        // GV rows sirf tab jab master available na ho (warna GV Master hi authority hai).
        if (channel === 'GV Partner' ? !wantGv || gvFromMaster : !wantFf) continue;
        // 🔁 FF T+1: jo FF rows abhi reported nahi (aaj) wo FF/both list me bhi nahi aati.
        if (channel !== 'GV Partner' && FF.filters && FF.filters.ffLagOn && FF.filters.ffLagOn() && !FF.filters.ffVisible({ key: d ? U.dateKey(d) : '', channel })) continue;
        const gm = channel === 'GV Partner' && gvByTag ? gvByTag.get(D.cellText(r[1]).toUpperCase().trim()) : null;
        const agentName = channel === 'GV Partner' ? ((gm && gm.agentName) || D.cellText(r[11]) || D.cellText(r[7])) : (D.cellText(r[7]) || D.cellText(r[11]));
        const agentId = channel === 'GV Partner' ? ((gm && gm.agentId) || D.cellText(r[12]) || D.cellText(r[8])) : (D.cellText(r[8]) || D.cellText(r[12]));
        const tlName = channel === 'GV Partner' ? (gm ? (gm.tlName || 'Direct (no TL)') : D.cellText(r[9])) : D.cellText(r[9]);
        const wanted = [spec.agent, spec.agentId].map(personKey).filter(Boolean);
        if (wanted.length && ![agentName, agentId].map(personKey).some((key) => wanted.includes(key))) continue;
        const row = { key: d ? U.dateKey(d) : '', tagId: D.cellText(r[1]), cls, group: FF.model.classGroup(cls), type: D.cellText(r[4]).toUpperCase() || 'ISSUANCE', vrnType: (channel === 'GV Partner' && FF.config.vrnStatus(D.cellText(r[2]))) || D.cellText(r[5]), vrnRule: channel === 'GV Partner' && !!FF.config.vrnStatus(D.cellText(r[2])), channel, agentName, agentId, tlName, n: 1, barcode: (gm && gm.serial) || '' };
        { const vs = FF.config.vrnStatus(D.cellText(r[2])); if (vs) row.ruleWrong = vs === 'Wrong VRN'; } // Wrong VRN = VRN length rule, FF + GV both
        if (filt && !filt.fn(row)) continue;
        if (!rowMatchesSpec(row, spec)) continue;
        out.push([row.key, D.cellText(r[1]), D.cellText(r[2]), cls, row.type, row.vrnType, D.cellText(r[6]), agentName, agentId, tlName, channel, row.barcode, r[13] ? D.cellText(r[13]) : '']);
      }
    }
    out.sort((a, b) => (a[0] < b[0] ? 1 : a[0] > b[0] ? -1 : T24(b[12]).localeCompare(T24(a[12]))));
    if (!keep) return out;
    state.raw = out;
    RAWSAVE.put(RAWSAVE.key(spec, p), out, { src: '', gv: gvRows.length });
    if (!needsEir) state.rawCache = null;
    state.rawGv = gvRows.length;
    state.rawSrc = eirOnly ? 'EIR (FF + GV · master ID rows = GV)' : gvFromMaster && wantGv ? (wantFf ? 'EIR (FF) + GV Master (GV)' : 'GV Master') : (wantGv && wantFf ? 'EIR (FF + GV)' : wantFf ? 'EIR' : 'EIR');
    return out;
  }
  function renderRaw(filter) {
    const el = U.$('#kd-raw-body');
    if (!el || !state.raw) return;
    const q = String(filter || '').trim().toLowerCase();
    const rows = q ? state.raw.filter((r) => r.join(' ').toLowerCase().includes(q)) : state.raw;
    const show = rows.slice(0, 500);
    const byAgent = new Map(), byTl = new Map();
    rows.forEach((r) => { byAgent.set(r[7] || '—', (byAgent.get(r[7] || '—') || 0) + 1); byTl.set(r[9] || '—', (byTl.get(r[9] || '—') || 0) + 1); });
    const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `<span class="kd-chip">${esc(k)} <b>${U.fmt(v)}</b></span>`).join('');
    el.innerHTML = `<div class="kd-raw-tools"><input class="input" id="kd-raw-q" placeholder="Search: tag / VRN / barcode / agent / TL / class…" value="${esc(filter || '')}">${FF.auth.can('export') ? '<button class="btn small" data-kd-xlsx>⬇ Excel (all rows)</button><button class="btn small" data-kd-csv>⬇ CSV</button>' : ''}</div>
      <div class="kd-chips"><span class="dim small">Top TLs:</span>${top(byTl)}</div><div class="kd-chips"><span class="dim small">Top agents:</span>${top(byAgent)}</div>
      <p class="dim small">${U.fmt(rows.length)} rows${q ? ` (search "${esc(q)}")` : ''}${rows.length > show.length ? ` · pehli ${show.length} shown — download the Excel for all` : ''} · Source: <b>${esc(state.rawSrc || 'sheet')}</b>${state.rawCache ? ` · ${state.rawCache.cached} din saved cache se, ${state.rawCache.fetched} din live (${Math.round((state.rawCache.ms || 0) / 100) / 10}s)${state.rawCache.errors ? ` · <b style="color:#dc2626">⚠ ${state.rawCache.errors} a part did not arrive from Google — close the drawer and open it again</b>` : ''}` : ''} · GV agent / ID / TL = GV Master.</p>
      <div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl"><thead><tr>${RAW_VIEW.header.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${show.map((r) => `<tr class="clickable" data-kd-tag="${esc(r[1] || '')}" data-kd-tag-date="${esc(r[0] || '')}" title="Click for this tag’s details">${RAW_VIEW.row(r).map((v, i) => `<td${i < 2 ? ' class="nowrap"' : ''}>${esc(i === 12 ? U.barcode(v) : (v || ''))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${RAW_HEAD.length}" class="empty">No rows found.</td></tr>`}</tbody></table></div>`;
    const input = U.$('#kd-raw-q');
    if (input) { input.addEventListener('input', U.debounce(() => { renderRaw(input.value); const again = U.$('#kd-raw-q'); if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); } }, 300)); }
  }

  // ---- stock / agents / status drill-downs ------------------------------------------------------
  /** Stock rows ka class filter (card "VC4 stock" / "Commercial stock" / class chip) — total wahi jo card par. */
  function stockClassFn(spec) {
    const f = String(spec.f || '').split(',').map((x) => x.trim()).find((x) => ['vc4', 'comm', 'vc20', 'vc5p'].includes(x));
    const cls = spec.cls ? classKey(spec.cls) : '';
    if (!f && !cls) return null;
    const groupOf = (r) => r.group || FF.model.classGroup(classKey(r.cls));
    return {
      label: cls || { vc4: 'VC4', comm: 'Commercial (NVC4)', vc20: 'VC20', vc5p: 'VC5+' }[f],
      fn: (r) => (cls ? classKey(r.cls) === cls : true) && (!f || (f === 'vc4' ? groupOf(r) === 'VC4' : f === 'comm' ? groupOf(r) !== 'VC4' : f === 'vc20' ? groupOf(r) === 'VC20' : groupOf(r) === 'VC5+'))
    };
  }
  const SOFT = { stock: 30000, types: 4000 };   // ek dataset ke liye max intezaar (phir drawer jo hai wahi dikhata hai) · optional "Tag type" table ka dataset (tests chhota karte hain)
  const MISSING = { missing: true };
  async function stockDetail(spec) {
    const parts = [];
    const lost = [];   // jo datasets deadline tak nahi aaye
    let grand = 0, holdersN = null;
    const cf = stockClassFn(spec);
    const keep = (r) => !cf || cf.fn(r);
    const tlWanted = U.clean(spec.tl || spec.tlName).toUpperCase();
    const tlIdWanted = personKey(spec.tlId);
    const agentIdWanted = personKey(spec.agentId), agentNameWanted = personKey(spec.agent);
    const hasAgentScope = !!(agentIdWanted || agentNameWanted);
    const agentOk = (r) => {
      if (agentIdWanted) return personKey(r.agentId) === agentIdWanted;
      return !agentNameWanted || personKey(r.agentName) === agentNameWanted;
    };
    // FF stock datasets (StockDataa) me TL ID column hota hi nahi — row par tlId na ho to TL naam se match karo,
    // warna profile ke "&tlId=…" wale saare stock clicks (VC4/VC20/VC5+/Tag-level) 0 dikhate the.
    const tlOk = (r) => {
      if (tlIdWanted && personKey(r.tlId)) return personKey(r.tlId) === tlIdWanted;
      if (tlWanted) return personKey(r.tlName) === personKey(spec.tl || spec.tlName);
      return !tlIdWanted;
    };
    // 🧩 TL own/team clicks use the same ID-aware Tag Assignment scope as the KPI.
    const part = U.clean(spec.part || '').toLowerCase();
    const selfNameOfTl = U.clean(spec.tlName || spec.tl || '');
    const selfIdOfTl = personKey(spec.tlId);
    const partOk = (r, chKey) => {
      if ((!tlWanted && !tlIdWanted) || (part !== 'own' && part !== 'team')) return true;
      const isSelf = (!!selfIdOfTl && personKey(r.agentId) === selfIdOfTl)
        || (!!selfNameOfTl && personKey(r.agentName) === personKey(selfNameOfTl));
      if (part === 'own') return isSelf;
      if (isSelf) return false;
      try { return !(FF.config && FF.config.isDirectAgent && FF.config.isDirectAgent(r, chKey)); } catch { return true; }
    };
    const teamOn = !!(tlWanted || tlIdWanted) && !hasAgentScope && !part && !cf && !spec.holders;
    const partLabel = part === 'own' ? ' · TL with (own)' : part === 'team' ? ' · agents with' : '';
    const holdersTable = (title, map, unit) => {
      const list = [...map.entries()].sort((a, b) => b[1].n - a[1].n);
      holdersN = (holdersN || 0) + list.length;
      return `<section class="kd-sec"><h4>${title} · <b>${U.fmt(list.length)}</b></h4><div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl"><thead><tr><th>#</th><th>${esc(unit)}</th><th>TL / channel</th><th class="num">Stock</th><th class="num">VC4</th><th class="num">Commercial</th></tr></thead><tbody>${list.map(([k, v], i) => `<tr${v.agent ? ` class="clickable" data-kd-agent="${esc(v.agent)}" data-kd-agent-id="${esc(v.id || '')}" data-kd-agent-channel="${v.ch}" data-kd-agent-tl="${esc(v.tl || '')}" data-kd-agent-tl-id="${esc(v.tlId || '')}"` : ''}><td class="dim">${i + 1}</td><td><b>${esc(v.name || k)}</b>${v.id ? ` <small class="dim">${esc(v.id)}</small>` : ''}</td><td class="dim">${esc(v.tl || '—')}</td><td class="num"><b>${U.fmt(v.n)}</b></td><td class="num">${U.fmt(v.vc4)}</td><td class="num">${U.fmt(v.n - v.vc4)}</td></tr>`).join('') || '<tr><td colspan="6" class="empty">None</td></tr>'}</tbody></table></div></section>`;
    };
    if (spec.src === 'ff' || spec.src === 'both') {
      let stock = FF.store.get('stock'), agents = FF.store.get('stockAgents'), types = FF.store.get('stockTypes');
      // Teeno datasets parallel (pehle ek ke baad ek — latency jod ke) aur har ek par hard limit: koi slow Google query
      // poore drawer ko "Calculating the detail…" par nahi rokti. Jo na aaye uska saaf notice + Retry.
      const soft = (key, cur, ms) => (cur !== undefined && cur !== null ? Promise.resolve(cur) : U.within(FF.store.need(key), ms || SOFT.stock, MISSING));
      // `stockTypes` (agent × type, sabse bhaari query) sirf optional "Tag type" table ke liye hai — uske liye thoda hi ruko.
      [stock, agents, types] = await Promise.all([soft('stock', stock), soft('stockAgents', agents), soft('stockTypes', types, SOFT.types)]);
      if (stock === MISSING) { stock = []; lost.push('class × TL stock'); }
      if (agents === MISSING) { agents = []; lost.push('agent-wise stock'); }
      if (types === MISSING) types = [];   // sirf "Tag type" table optional hai
      const agentRows = (agents || []).filter((r) => keep(r) && agentOk(r) && tlOk(r) && partOk(r, 'ff'));
      // agent / TL filter ho to class-wise bhi agent rows se (stock store TL × class hai, agent nahi)
      const rows = hasAgentScope || tlWanted || tlIdWanted ? agentRows.map((r) => ({ cls: r.cls, group: r.group, tlName: r.tlName, tlId: r.tlId, n: r.n })) : (stock || []).filter(keep).map((r) => ({ ...r, n: r.n }));
      const tot = total(rows); grand += tot;
      const byType = new Map(); (types || []).filter((r) => !cf || cf.fn(r)).forEach((r) => byType.set(r.tagType || '—', (byType.get(r.tagType || '—') || 0) + r.n));
      const byAgent = new Map(); agentRows.forEach((r) => byAgent.set(`${r.agentName} · ${r.tlName}`, (byAgent.get(`${r.agentName} · ${r.tlName}`) || 0) + r.n));
      let holders = '';
      if (spec.holders === 'agents' || spec.holders === 'tls') {
        const map = new Map();
        agentRows.forEach((r) => {
          const key = spec.holders === 'tls' ? (U.clean(r.tlName) || '—') : (U.clean(r.agentId) || U.clean(r.agentName) || '—');
          const v = map.get(key) || { name: spec.holders === 'tls' ? r.tlName : r.agentName, id: spec.holders === 'tls' ? '' : r.agentId, tl: spec.holders === 'tls' ? 'First Forward' : r.tlName, agent: spec.holders === 'tls' ? '' : r.agentName, ch: 'ff', n: 0, vc4: 0 };
          v.n += r.n; if (r.group === 'VC4') v.vc4 += r.n; map.set(key, v);
        });
        holders = holdersTable(spec.holders === 'tls' ? '👥 TLs with stock' : '🧑‍💼 Agents with stock', map, spec.holders === 'tls' ? 'TL' : 'Agent');
      }
      parts.push(`<h3 class="kd-h">🟦 First Forward stock (StockDataa)${cf ? ` · ${esc(cf.label)}` : ''}${spec.agent ? ` · ${esc(spec.agent)}` : tlWanted ? ` · TL ${esc(spec.tl || spec.tlName)}${partLabel}` : ''} · <b>${U.fmt(tot)}</b></h3>${holders}${teamOn ? teamStockTable(agentRows, spec, 'ff') : ''}
        <div class="kd-grid">${breakdownTable('Class-wise', tally(rows, (r) => r.cls), null, tot, { head: 'Class', sortCls: true, drill: (key) => ({ cls: key, f: '', title: `${spec.title || 'Stock'} · ${key}` }) })}${byType.size && !hasAgentScope && !tlWanted && !tlIdWanted ? breakdownTable('Tag type', byType, null, total([...byType.values()].map((n) => ({ n }))), { head: 'Tag type' }) : ''}</div>
        ${breakdownTable('TL-wise stock', tally(rows, (r) => (FF.config.isDirectAgent(r, 'gv') ? FF.config.directLabel(r, 'gv') : r.tlName)), null, tot, { head: 'TL', drill: (key) => ({ tl: key, src: 'ff', scope: 'stock', title: `TL ${key} · FF Stock` }) })}
        ${hasAgentScope ? '' : matrix('TL × class', rows, (r) => (FF.config.isDirectAgent(r, 'gv') ? FF.config.directLabel(r, 'gv') : r.tlName), (r) => r.cls, { head: 'TL', drillRow: (tl) => ({ tl, src: 'ff', scope: 'stock', title: `TL ${tl} · FF Stock` }), drillCell: (tl, cls) => ({ tl, cls, src: 'ff', scope: 'stock', title: `TL ${tl} · ${cls} Stock` }) })}
        ${breakdownTable('Top 30 agents (stock)', new Map([...byAgent.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)), null, tot, { head: 'Agent · TL', drill: (key) => { const ag = String(key).split(' · ')[0]; return { agent: ag, src: 'ff', scope: 'stock', title: `${ag} · FF Stock` }; } })}`);
    }
    if (spec.src === 'gv' || spec.src === 'both') {
      const G = FF.gv; let cls = [], tls = [], agents = [], agentCls = [];
      const gsoft = (key) => { const cur = G.get && G.get(key); return cur !== undefined && cur !== null ? Promise.resolve(cur) : U.within(G.need(key), SOFT.stock, MISSING); };
      const got = await Promise.all(['stockClass', 'stockTl', 'stockTlClass', 'stockAgent', 'stockAgentClass'].map(gsoft));
      const pickG = (v, label) => { if (v === MISSING) { if (label) lost.push(label); return []; } return v || []; };
      cls = pickG(got[0], 'GV class-wise stock'); tls = pickG(got[1], 'GV TL-wise stock');
      const tlCls = pickG(got[2], 'GV TL class-wise stock'); agents = pickG(got[3], 'GV agent-wise stock'); agentCls = pickG(got[4], '');
      // TL aggregates and holder-class rows are both keyed by Tag Assignment IDs; only legacy fixtures
      // without those IDs fall back to the exact TL's agent roster.
      const agentRowsGv = (agents || []).filter((r) => keep(r) && agentOk(r) && tlOk(r) && partOk(r, 'gv'));
      const scopedRoster = (agents || []).filter((r) => agentOk(r) && tlOk(r));
      const rosterKeys = new Set();
      scopedRoster.forEach((r) => {
        if (personKey(r.agentId)) rosterKeys.add(`#${personKey(r.agentId)}`);
        if (personKey(r.agentName)) rosterKeys.add(personKey(r.agentName));
      });
      const clsTlOk = (r) => {
        if (tlIdWanted) return personKey(r.tlId) === tlIdWanted;
        if (!tlWanted) return true;
        const rowName = personKey(r.tlName);
        if (rowName) return rowName === personKey(spec.tl || spec.tlName);
        return rosterKeys.has(`#${personKey(r.agentId)}`) || rosterKeys.has(personKey(r.agentName));
      };
      const filteredAgentCls = (agentCls || []).filter((r) => keep(r) && agentOk(r) && clsTlOk(r) && partOk(r, 'gv'));
      const tlClassScoped = (tlCls || []).filter((r) => keep(r) && tlOk(r));
      const useAgentRows = !!(cf || hasAgentScope || tlWanted || tlIdWanted || part) && filteredAgentCls.length;
      const useTlClassRows = !!(tlWanted || tlIdWanted) && !hasAgentScope && !part && tlClassScoped.length;
      const clsRows = useTlClassRows ? tlClassScoped : useAgentRows ? filteredAgentCls
        : (tlWanted || tlIdWanted || hasAgentScope || part) ? agentRowsGv : (cls || []).filter(keep);
      const tot = total(clsRows); grand += tot;
      const agentTotals = new Map();
      (useAgentRows ? filteredAgentCls : agentRowsGv).forEach((a) => {
        // Card "Agents with Stock" Tag Assignment ki (agent, TL) rows ginta hai — list bhi usi granularity par
        const key = useAgentRows ? (U.clean(a.agentId) || U.clean(a.agentName)) : [a.agentId, a.agentName, a.tlId, a.tlName].map((x) => U.clean(x)).join('|');
        const v = agentTotals.get(key) || { name: a.agentName, id: a.agentId, tl: a.tlName || '—', tlId: a.tlId || '', agent: a.agentName, ch: 'gv', n: 0, vc4: 0 };
        const n = Number(a.n) || 0; v.n += n; if (useAgentRows ? classKey(a.cls) === 'VC4' : false) v.vc4 += n; agentTotals.set(key, v);
      });
      // 🩹 v3.78 — "Agents with Stock" / "TLs with Stock" table ka VC4 column pehle hamesha 0 tha (Commercial = poora stock)
      // kyunki class-split sirf class-filter lagne par jodta tha. Ab class-wise Tag Assignment rows se asli VC4 aata hai.
      if (!useAgentRows && agentTotals.size) {
        const vc4ByAgent = new Map();
        (agentCls || []).forEach((r) => {
          if (classKey(r.cls) !== 'VC4') return;
          const k = personKey(r.agentId) ? `#${personKey(r.agentId)}` : personKey(r.agentName);
          if (k) vc4ByAgent.set(k, (vc4ByAgent.get(k) || 0) + (Number(r.n) || 0));
        });
        agentTotals.forEach((v) => {
          const hit = vc4ByAgent.get(`#${personKey(v.id)}`);
          const val = hit !== undefined ? hit : (vc4ByAgent.get(personKey(v.name)) || 0);
          v.vc4 = Math.min(v.n, val);
        });
      }
      // v3.40 — GV me bhi FF jaisa "TL × class" matrix: class rows me TL column nahi hota, isliye TL ka
      // mapping 'Stock Agent' (agent × TL) rows se jodte hain (FF drawer ke barabar detail).
      const tlOfAgent = new Map();
      (agents || []).forEach((r) => {
        const k = U.clean(r.agentName).toUpperCase(); if (!k || tlOfAgent.has(k)) return;
        tlOfAgent.set(k, r.directAgent === true || !FF.config.isRealTl(r.tlName) ? FF.config.directLabel({ tlName: r.tlName, channel: 'GV Partner' }, 'gv') : (U.clean(r.tlName) || '—'));
      });
      const gvTlClsRows = filteredAgentCls.map((r) => ({ ...r, tlName: r.tlName || tlOfAgent.get(U.clean(r.agentName).toUpperCase()) || (tlWanted ? U.clean(spec.tl || spec.tlName) : '—') }));
      let holders = '';
      if (spec.holders === 'agents') holders = holdersTable('🧑‍💼 GV agents with stock', agentTotals, 'Agent');
      else if (spec.holders === 'tls') {
        const map = new Map();
        const vc4ByTl = new Map();
        (tlCls || []).forEach((r) => {
          if (classKey(r.cls) !== 'VC4') return;
          [personKey(r.tlId) ? `#${personKey(r.tlId)}` : '', personKey(r.tlName)].filter(Boolean).forEach((k) => vc4ByTl.set(k, (vc4ByTl.get(k) || 0) + (Number(r.n) || 0)));
        });
        (tls || []).filter((t) => FF.config.isRealTl(t.tlName) && t.directAgent !== true).forEach((t) => {
          const n = Number(t.n) || 0;
          const byId = personKey(t.tlId) ? vc4ByTl.get(`#${personKey(t.tlId)}`) : undefined;
          const vc4 = byId !== undefined ? byId : (vc4ByTl.get(personKey(t.tlName)) || 0);
          map.set(t.tlName, { name: t.tlName, tl: 'GV Partner', ch: 'gv', n, vc4: Math.min(n, vc4) });
        });
        holders = holdersTable('👥 GV TLs with stock', map, 'TL');
      }
      parts.push(`<h3 class="kd-h">🟩 GV Partner stock (Tag Assignment)${cf ? ` · ${esc(cf.label)}` : ''}${spec.agent ? ` · ${esc(spec.agent)}` : (tlWanted || tlIdWanted) ? ` · TL ${esc(spec.tl || spec.tlName || spec.tlId)}${partLabel}` : ''} · <b>${U.fmt(tot)}</b></h3>${holders}${teamOn ? teamStockTable(filteredAgentCls, spec, 'gv') : ''}
        <div class="kd-grid">${breakdownTable('Class-wise', tally(clsRows, (r) => r.cls), null, tot, { head: 'Class', sortCls: true, drill: (key) => ({ ...spec, cls: key, f: '', title: `${spec.title || 'Stock'} · ${key}` }) })}${useAgentRows || useTlClassRows ? '' : breakdownTable('TL-wise', tally(tls || [], (r) => (r.directAgent === true || !FF.config.isRealTl(r.tlName) ? FF.config.directLabel({ tlName: r.tlName, channel: 'GV Partner' }, 'gv') : r.tlName)), null, total(tls || []), { head: 'TL', drill: (key) => { const t = (tls || []).find((r) => personKey(r.tlName) === personKey(key)); return { tl: key, ...(t && t.tlId ? { tlId: t.tlId } : {}), src: 'gv', scope: 'stock', title: `TL ${key} · GV Stock` }; } })}</div>
        ${breakdownTable('Top 30 agents (stock)', new Map([...agentTotals.values()].sort((a, b) => b.n - a.n).slice(0, 30).map((a) => [`${a.name} · ${a.tl || '—'}`, a.n])), null, tot, { head: 'Agent · TL', drill: (key) => { const ag = [...agentTotals.values()].find((a) => `${a.name} · ${a.tl || '—'}` === String(key)); return { agent: ag ? ag.name : String(key).split(' · ')[0], ...(ag && ag.id ? { agentId: ag.id } : {}), ...(ag && ag.tlId ? { tlId: ag.tlId, tl: ag.tl } : {}), src: 'gv', channel: 'gv', scope: 'stock', title: `${ag ? ag.name : key} · GV Stock` }; } })}
        ${hasAgentScope || !gvTlClsRows.length ? '' : matrix('TL × class', gvTlClsRows, (r) => r.tlName, (r) => r.cls, { head: 'TL', drillRow: (tl) => { const t = gvTlClsRows.find((r) => r.tlName === tl); return { tl, ...(t && t.tlId ? { tlId: t.tlId } : {}), src: 'gv', scope: 'stock', title: `TL ${tl} · GV Stock` }; }, drillCell: (tl, cls) => { const t = gvTlClsRows.find((r) => r.tlName === tl); return { tl, ...(t && t.tlId ? { tlId: t.tlId } : {}), cls, src: 'gv', scope: 'stock', title: `TL ${tl} · ${cls} Stock` }; } })}`);
    }
    const btn = (kind, label) => `<button class="btn primary" data-kd-sheetrows="${kind}">📄 ${label}</button>`;
    const rawBtns = [];
    if (spec.src === 'ff' || spec.src === 'both') rawBtns.push(btn('ff-stock', 'Load StockDataa rows'));
    if (spec.src === 'gv' || spec.src === 'both') rawBtns.push(btn('gv-stock', 'Load Tag Assignment rows'));
    if (rawBtns.length) {
      parts.push(`<section class="kd-sec"><h4>📄 Poora data — sheet ki tag-level rows</h4>
        <p class="dim small">Last level: yahan se seedha us sheet tab ki asli rows (barcode/serial ke saath) load hongi${spec.agent ? ` · filter: <b>${esc(spec.agent)}</b>` : ''}${cf ? ` · class: <b>${esc(cf.label)}</b>` : ''}.</p>
        <div class="btn-row">${rawBtns.join('')}</div><div id="kd-rows"><div class="empty">Did not load yet.</div></div></section>`);
    }
    state.spec = spec; state.rows = null; state.raw = null;
    const headline = holdersN !== null ? `<b>${U.fmt(holdersN)}</b> ${spec.holders === 'tls' ? 'TLs' : 'agents'} · ${U.fmt(grand)} tags` : `Total <b>${U.fmt(grand)}</b> tags in field${cf ? ` · ${esc(cf.label)}` : ''}`;
    const notice = lost.length ? `<div class="kd-notice" role="status">⚠️ <b>${esc([...new Set(lost)].join(' · '))}</b> has not loaded yet (Google Sheet slow / failed) — the numbers below may be incomplete. <button type="button" class="btn small" data-kd-retry>↻ Retry</button></div>` : '';
    return { kicker: 'KPI detail · Stock', title: spec.title || 'Stock in field', sub: headline, body: notice + (parts.join('') || '<div class="empty">No stock data found.</div>') };
  }
  function sheetRowsHtml(title, header, rows, note) {
    const bcCols = [];
    header.forEach((h, i) => { if (/barcode|serial/i.test(String(h || ''))) bcCols.push(i); });
    const show = rows.slice(0, 800);
    // 🎨 v3.125.709 — class column in NPCI FASTag colours (VC4 blue · VC5 orange · VC6 yellow · VC7 green · VC12 cyan · VC16 black …)
    const clsCols = [];
    header.forEach((h, i) => { if (/^(vehicle[_ ]?class|class|cls|vclass|tag[_ ]?class)$/i.test(String(h || '').trim())) clsCols.push(i); });
    const vcKey = (v) => { const t = String(v || '').toUpperCase().replace(/\s+/g, ''); const m = /^(?:VC|CLASS)?(4|5\+|5|6|7|12|15|16|20)$/.exec(t); return m ? (m[1] === '5+' ? 'vc5p' : `vc${m[1]}`) : ''; };
    const cell = (v, i) => {
      if (clsCols.includes(i)) { const k = vcKey(v); if (k) return `<span class="badge-vc ${k}" data-vc="${k}">${esc(/^\d/.test(String(v)) ? `VC${v}` : v)}</span>`; }
      return esc(bcCols.includes(i) ? U.barcode(v) : (v || ''));
    };
    return `<section class="kd-sec"><h4>📄 ${esc(title)} — <span class="dim">${U.fmt(rows.length)} rows (${esc(note)})</span></h4>
      <div class="btn-row">${FF.auth.can('export') ? '<button class="btn small" data-kd-sheetrows-xlsx>⬇ Excel (all rows)</button><button class="btn small" data-kd-sheetrows-csv>⬇ CSV</button>' : ''}<span class="dim small">These rows come directly from the sheet tab${rows.length > show.length ? ` · pehli ${U.fmt(show.length)} shown` : ''}.</span></div>
      <div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl"><thead><tr>${header.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
      <tbody>${show.map((r) => `<tr>${r.map((v, i) => `<td${clsCols.includes(i) && vcKey(v) ? ` class="kd-cls-td" style="--npci-c:var(--npci-${vcKey(v).slice(2)})"` : ''}>${cell(v, i)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${header.length}" class="empty">No rows found.</td></tr>`}</tbody></table></div></section>`;
  }
  /** FF StockDataa / GV Tag Assignment ki tag-level rows (spec ke agent/tl/cls filter ke saath). */
  // ⚡ v3.125.665 — INSTANT stock rows: the server keeps every in-stock tag (StockDataa + GV Tag Assignment) in its saved stock index
  //    (the same index the "Stock ageing" section uses). Read from it first; the slow live Google query is only the fallback.
  const STOCK_ROWS_MEMO = new Map();
  async function stockRowsFromIndex(kind, spec) {
    if (!FF.stockAge || typeof FF.stockAge.fetchTags !== 'function') return null;
    const ch = kind === 'gv-stock' ? 'gv' : 'ff';
    const sc = ageScopeOf({ ...spec, channel: ch, src: ch });
    const memoKey = JSON.stringify([ch, sc.kind, sc.key, sc.keys || [], spec.cls || '']);
    const hit = STOCK_ROWS_MEMO.get(memoKey);
    if (hit && Date.now() - hit.at < 5 * 60e3) return hit.out;
    const got = await Promise.race([FF.stockAge.fetchTags({ ...sc, ch }, 0, '', 150000), new Promise((r) => setTimeout(() => r(null), 20000))]);
    if (!got || !Array.isArray(got.rows)) return null;
    const want = spec.cls ? classKey(spec.cls) : '';
    const rows = got.rows.filter((r) => !want || classKey(r.cls) === want)
      .map((r) => [r.tagId || '', r.barcode || '', r.cls || '', r.date || '', r.agent || '', r.agentId || '', r.tl || '', r.age === null || r.age === undefined ? '' : String(r.age), ch === 'gv' ? 'GV Partner' : 'First Forward']);
    const out = { header: ['Tag ID', 'Barcode / serial', 'Class', 'Allocated date', 'Agent', 'Agent ID', 'TL', 'Age (days)', 'Channel'], rows, title: ch === 'gv' ? 'GV stock (saved stock index)' : 'FF stock (saved stock index)', fromIndex: true };
    STOCK_ROWS_MEMO.set(memoKey, { at: Date.now(), out });
    return out;
  }
  // 📦 v3.125.708 — GV rows straight from the Tag Assignment API table on the server (instant + latest). Only columns A–H that
  //    the API has; the class filter runs here (the sheet stores "VC4", not "4").
  async function gvRowsFromApi(spec) {
    const D = FF.data, A = FF.config.gv.assignment || {};
    const okCol = (L) => /^[A-H]$/i.test(String(L || ''));
    const cols = [...new Set([A.cls, A.tagId, A.serial, A.status, A.agentId, A.agentName, A.tlId, A.tlName].filter(okCol))];
    if (cols.length < 4) return null;
    const agent = U.clean(spec.agent), agentIdWanted = U.clean(spec.agentId);
    const where = [];
    if (agentIdWanted && okCol(A.agentId)) where.push(`${A.agentId} = ${D.lit(agentIdWanted)}`);
    else if (agent && okCol(A.agentName)) where.push(`lower(${A.agentName}) = ${D.lit(agent.toLowerCase())}`);
    if (spec.tlId && okCol(A.tlId)) where.push(`${A.tlId} = ${D.lit(spec.tlId)}`);
    else if ((spec.tl || spec.tlName) && okCol(A.tlName)) where.push(`${A.tlName} = ${D.lit(spec.tl || spec.tlName)}`);
    const t = await D.query(A.tab || 'Tag Assignment', `select ${cols.join(', ')}${where.length ? ` where ${where.join(' and ')}` : ''} limit 50000`, { headers: 1 });
    const rawRows = D.textRows(t), si = cols.indexOf(A.status), ci = cols.indexOf(A.cls);
    const want = spec.cls ? classKey(spec.cls) : '';
    const isOut = (row) => si >= 0 && FF.gv && FF.gv.stockStatusKind && FF.gv.stockStatusKind(row[si]) === 'out';
    const rows = rawRows.filter((row) => !isOut(row) && (!want || ci < 0 || classKey(row[ci]) === want));
    return { header: t.cols.map((c) => c.label || c.id), rows, excludedOut: rawRows.filter(isOut).length, title: 'GV stock (Tag Assignment API · live)', fromApi: true };
  }
  async function loadStockSheetRows(kind, spec) {
    if (kind === 'gv-stock') { try { const api = await gvRowsFromApi(spec); if (api) return api; } catch (err) { console.warn('GV rows API → index fallback', err); } }
    try { const fast = await stockRowsFromIndex(kind, spec); if (fast) return fast; } catch (err) { console.warn('stock rows index → Google fallback', err); }
    const D = FF.data;
    const A = FF.config.gv.assignment || {};
    const S = FF.config.stock;
    const agent = U.clean(spec.agent), agentIdWanted = U.clean(spec.agentId);
    if (kind === 'gv-stock') {
      const cols = [...new Set([A.cls, A.tagId, A.serial, A.status, A.agentId, A.agentName, A.tlId, A.tlName, A.gvUniqueId, A.gvUniqueName].filter(Boolean))];
      const where = [];
      if (agentIdWanted && A.agentId) where.push(`${A.agentId} = ${D.lit(agentIdWanted)}`);
      else if (agent && A.agentName) where.push(`lower(${A.agentName}) = ${D.lit(agent.toLowerCase())}`);
      if (spec.tlId && A.tlId) where.push(`${A.tlId} = ${D.lit(spec.tlId)}`);
      else if ((spec.tl || spec.tlName) && A.tlName) where.push(`${A.tlName} = ${D.lit(spec.tl || spec.tlName)}`);
      if (spec.cls && A.cls) where.push(`${A.cls} = ${D.lit(String(spec.cls).replace(/^VC/i, ''))}`);
      const t = await D.query(A.tab || 'Tag Assignment', `select ${cols.join(', ')}${where.length ? ` where ${where.join(' and ')}` : ''} limit 50000`, { headers: 1 });
      const rawRows = D.textRows(t), statusIndex = cols.indexOf(A.status);
      const isOut = (row) => statusIndex >= 0 && FF.gv && FF.gv.stockStatusKind && FF.gv.stockStatusKind(row[statusIndex]) === 'out';
      const rows = rawRows.filter((row) => !isOut(row));
      return { header: t.cols.map((c) => c.label || c.id), rows, excludedOut: rawRows.length - rows.length, title: `${A.tab || 'Tag Assignment'} (GV in-stock only)` };
    }
    const cols = [...new Set([S.tagId, S.barcode, S.cls, S.tagType, S.agentId, S.agentName, S.tlName, S.bcAllocatedAt, S.agentAllocatedAt].filter(Boolean))];
    const where = [];
    if (agent) where.push(`lower(${S.agentName}) = ${D.lit(agent.toLowerCase())}`);
    if (spec.cls) where.push(`${S.cls} = ${D.lit(String(spec.cls).replace(/^VC/i, ''))}`);
    const t = await D.query(S.sheet || 'StockDataa', `select ${cols.join(', ')}${where.length ? ` where ${where.join(' and ')}` : ''} limit 50000`, { headers: 1 });
    return { header: t.cols.map((c) => c.label || c.id), rows: D.textRows(t), title: `${S.sheet || 'StockDataa'} (FF stock)` };
  }
  async function stockSheetRowsSection(host, kind, spec) {
    if (!host) return;
    host.innerHTML = U.spinner('Loading tag-level rows…');
    try {
      const out = await loadStockSheetRows(kind, spec);
      state.sheetRows = out;
      host.innerHTML = sheetRowsHtml(out.title, out.header, out.rows, out.fromApi ? 'Live from the GV stock API · in-stock rows only' : out.fromIndex ? 'Instant from the saved stock index (refreshed from the sheets automatically) · in-stock rows only' : `Live from the Google Sheet · ${out.excludedOut ? `${U.fmt(out.excludedOut)} out-of-stock rows excluded` : 'in-stock rows only'}`);
    } catch (err) {
      host.innerHTML = U.errorBox(err);
    }
  }

  async function stockReportDetail(spec) {
    if (FF.pages.performance && FF.pages.performance.ensureLoaded) { try { await FF.pages.performance.ensureLoaded(); } catch (err) { console.warn('stock report', err); } }
    const agents = (FF.pages.performance && FF.pages.performance.agents ? FF.pages.performance.agents() : []).filter((a) => !a.isMaster);
    if (!agents.length) return stockDetail({ ...spec, src: 'ff' });
    const keys = [['VC4', 'stockVc4'], ['VC5', 'stockC1'], ['VC6', 'stockC2'], ['VC7', 'stockC3'], ['VC12', 'stockC4'], ['VC16', 'stockC5']];
    const cls = new Map(keys.map(([l, k]) => [l, U.sum(agents, (a) => a[k] || 0)]));
    const tot = U.sum(agents, (a) => a.stockTotal || 0);
    const byTl = new Map(); agents.forEach((a) => { const k = a.tlExcluded ? FF.config.directLabel(a, 'ff') : (a.tlName || '—'); byTl.set(k, (byTl.get(k) || 0) + (a.stockTotal || 0)); });
    const alerts = new Map(); agents.forEach((a) => { const k = String(a.tlStockAlert || '—').replace(/^[^\w]+/u, ''); alerts.set(k, (alerts.get(k) || 0) + 1); });
    const prio = new Map(); agents.forEach((a) => { const k = a.priority || '—'; prio.set(k, (prio.get(k) || 0) + 1); });
    const topAgents = new Map([...agents].sort((a, b) => (b.stockTotal || 0) - (a.stockTotal || 0)).slice(0, 30).map((a) => [`${a.name} · ${a.tlExcluded ? FF.config.directLabel(a, 'ff') : a.tlName}`, a.stockTotal || 0]));
    return { kicker: 'KPI detail · Stock Report', title: spec.title || 'Stock Report', sub: `REPORT → Agent Inventory Summary · <b>${U.fmt(tot)}</b> tags · ${agents.length} agents`, body: `<div class="kd-grid">${breakdownTable('Class-wise stock', cls, null, tot, { head: 'Class', sortCls: true, drill: (key) => ({ scope: 'stock', src: 'ff', cls: key, title: `Stock · ${key}` }) })}${breakdownTable('Dispatch priority (agents)', prio, null, agents.length, { head: 'Priority', drill: (key) => ({ scope: 'people', src: 'ff', level: key, title: `${key} priority agents` }) })}</div>${breakdownTable('TL stock alert (agents)', alerts, null, agents.length, { head: 'Alert' })}${breakdownTable('TL-wise stock', byTl, null, tot, { head: 'TL', drill: (key) => ({ scope: 'stock', src: 'ff', tl: key, title: `TL ${key} · Stock` }) })}${breakdownTable('Top 30 agents by stock', topAgents, null, tot, { head: 'Agent · TL', drill: (key) => { const ag = String(key).split(' · ')[0]; return { scope: 'stock', src: 'ff', agent: ag, title: `${ag} · Stock` }; } })}` };
  }
  async function agentsDetail(spec) {
    if (spec.list === 'report') return peopleDetail(spec);
    const out = [];
    let ffCount = null, gvCount = null;
    // v3.31: har channel apne DATA month par (FF kal tak · GV live) — pehle 'both' ka latest (aaj, GV) FF par
    // lagta tha → 1 tareekh ko FF active agents 0 dikhte the jabki card September ka number dikhata tha.
    const ffYm = spec.ym || dataYm('ff'), gvYm = spec.ym || dataYm('gv');
    if (spec.src === 'ff' || spec.src === 'both') {
      let agents = FF.store.get('agents'); try { agents = agents || await FF.store.need('agents'); } catch { agents = []; }
      const ym = ffYm;
      const cur = (agents || []).filter((a) => a.ym === ym && (spec.src === 'ff' ? a.channel !== 'GV Partner' : true));
      const per = new Map(); cur.forEach((a) => { const k = a.key; const x = per.get(k) || { name: a.name, tl: a.tlName, channel: a.channel, n: 0 }; x.n += a.n; per.set(k, x); });
      const list = [...per.values()].sort((a, b) => b.n - a.n);
      ffCount = list.length;
      const byCh = new Map(); list.forEach((a) => byCh.set(a.channel, (byCh.get(a.channel) || 0) + 1));
      const byTl = new Map(); list.forEach((a) => byTl.set(a.tl, (byTl.get(a.tl) || 0) + 1));
      out.push(`<h3 class="kd-h">${spec.src === 'ff' ? '🟦 First Forward' : '🟦 EIR (FF + GV)'} · active agents ${esc(U.labelYM(ym))}: <b>${U.fmt(list.length)}</b></h3><div class="kd-grid">${breakdownTable('Channel', byCh, null, list.length, { head: 'Channel', drill: (key) => ({ ...spec, src: /GV Partner/i.test(key) ? 'gv' : 'ff', title: `${spec.title || 'Active agents'} · ${key}` }) })}${breakdownTable('Agents per TL', new Map([...byTl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25)), null, list.length, { head: 'TL', drill: (tl) => ({ scope: 'mtd', src: spec.src || 'ff', ym, tl, title: `TL ${tl} · ${U.labelYM(ym)}` }) })}</div>
        <section class="kd-sec"><h4>All active agents (${list.length})</h4><div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl"><thead><tr><th>#</th><th>Agent</th><th>TL</th><th>Channel</th><th class="num">Tags</th></tr></thead><tbody>${list.map((a, i) => `<tr class="clickable" data-kd-agent="${esc(a.name)}" data-kd-agent-channel="${a.channel === 'GV Partner' ? 'gv' : 'ff'}"><td class="dim">${i + 1}</td><td><b>${esc(a.name)}</b></td><td>${esc(a.tl)}</td><td>${esc(a.channel)}</td><td class="num"><b>${U.fmt(a.n)}</b></td></tr>`).join('')}<tr class="kd-total"><td colspan="4"><b>Grand Total (${list.length} agents)</b></td><td class="num"><b>${U.fmt(U.sum(list, (a) => a.n))}</b></td></tr></tbody></table></div></section>`);
    }
    if (spec.src === 'gv') {
      const rows = gvIssuanceRows();
      const gym = gvYm;
      const cur = rows.filter((r) => r.ym === gym);
      const per = new Map(); cur.forEach((r) => { const k = r.agentId || r.agentName; const x = per.get(k) || { name: r.agentName || r.agentId, id: r.agentId || '', tl: r.tlName || 'Direct', n: 0 }; x.n += Number(r.n) || 1; per.set(k, x); });
      const list = [...per.values()].sort((a, b) => b.n - a.n);
      gvCount = list.length;
      out.push(`<h3 class="kd-h">🟩 GV Partner · active agents ${esc(U.labelYM(gym))}: <b>${U.fmt(list.length)}</b></h3><section class="kd-sec"><div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl"><thead><tr><th>#</th><th>Agent</th><th>TL</th><th class="num">Tags</th></tr></thead><tbody>${list.map((a, i) => `<tr class="clickable" data-kd-agent="${esc(a.name)}" data-kd-agent-id="${esc(a.id)}" data-kd-agent-channel="gv"><td class="dim">${i + 1}</td><td><b>${esc(a.name)}</b></td><td>${esc(a.tl)}</td><td class="num"><b>${U.fmt(a.n)}</b></td></tr>`).join('')}<tr class="kd-total"><td colspan="3"><b>Grand Total (${list.length} agents)</b></td><td class="num"><b>${U.fmt(U.sum(list, (a) => a.n))}</b></td></tr></tbody></table></div></section>`);
    }
    state.spec = { ...spec, scope: spec.scope, ym: spec.ym || (spec.src === 'gv' ? gvYm : ffYm) };
    const n = (ffCount || 0) + (gvCount || 0);
    return { kicker: 'KPI detail · Agents', title: spec.title || 'Active agents', sub: `<b>${U.fmt(n)}</b> active agents · ${esc(U.labelYM(spec.src === 'gv' ? gvYm : ffYm))} (kam se kam 1 tag issue kiya) · agent par click = uska detail`, body: out.join('') };
  }
  async function statusDetail(spec) {
    let status = FF.store.get('status'); try { status = status || await FF.store.need('status'); } catch { status = []; }
    const ym = spec.ym || dataYm('ff');
    const cur = (status || []).filter((s) => s.ym === ym), prev = (status || []).filter((s) => s.ym === U.prevMonthKey(ym));
    const m = tally(cur, (s) => s.status), pm = tally(prev, (s) => s.status);
    return { kicker: 'KPI detail · Tag status', title: spec.title || 'Tag status', sub: `${esc(U.labelYM(ym))} · <b>${U.fmt(total(cur))}</b> tags`, body: breakdownTable('Status-wise', m, pm, total(cur), { head: 'Status', prevLabel: U.labelYM(U.prevMonthKey(ym)) }) };
  }

  // ---- 👥 people lists (v3.31) — "GV Agents (REPORT) 60", "High Priority 12", "Inactive", "Direct agents" ----
  // Card ki ginti = list ki ginti. Har row par click → us agent ka issuance detail (same period).
  function reportPeople(src) {
    const out = [];
    if (src === 'ff' || src === 'both') {
      const list = (FF.pages.performance && FF.pages.performance.agents ? FF.pages.performance.agents() : []).filter((a) => !a.isMaster);
      list.forEach((a) => out.push({ ch: 'ff', name: a.name, id: a.agentId || a.id || '', tl: a.tlExcluded ? FF.config.directLabel(a, 'ff') : a.tlName, direct: !!a.tlExcluded, priority: a.priority || '', status: U.clean(a.agentStatus || ''), active: a.hasIssuance, cur: a.curTotal || 0, last: a.lastTotal || 0, stock: a.stockTotal || 0 }));
    }
    if (src === 'gv' || src === 'both') {
      const gvp = FF.pages.gvPerformance;
      const rows = (gvp && gvp.sourceRows && gvp.sourceRows()) || (FF.gv && FF.gv.get ? FF.gv.get('report') || [] : []);
      rows.forEach((r) => out.push({ ch: 'gv', name: r.agentName, id: r.agentId || '', tl: FF.config.isDirectAgent(r, 'gv') ? FF.config.directLabel(r, 'gv') : r.tlName, direct: !!FF.config.isDirectAgent(r, 'gv'), priority: r.priority || '', status: U.clean(r.agentStatus || ''), active: (Number(r.curTotal) || 0) > 0, cur: Number(r.curTotal) || 0, last: Number(r.lastTotal) || 0, stock: Number(r.stockTotal) || 0 }));
    }
    return out;
  }
  const num2 = (v) => (Number(v) || 0);
  async function peopleDetail(spec) {
    const src = spec.src === 'gv' || spec.src === 'ff' ? spec.src : 'both';
    if ((src === 'ff' || src === 'both') && FF.pages.performance && FF.pages.performance.ensureLoaded) { try { await FF.pages.performance.ensureLoaded(); } catch { /* */ } }
    // 🟩 v3.125.279 — GV TL ki team: sirf GV Master (issuance) + Tag Assignment (stock); TL ki apni row bhi (isSelf)
    let list = null, fromTruth = false;
    if (src === 'gv' && spec.tl && FF.gvTruth && FF.gvTruth.team) {
      if (FF.gv && FF.gv.need) { try { await Promise.all(['master', 'stockAgent', 'stockTl'].map((k) => Promise.resolve(FF.gv.need(k, { only: true })).catch(() => {}))); } catch { /* */ } }
      let tm = [];
      try { tm = FF.gvTruth.team({ kind: 'gv-tl', name: spec.tl, id: spec.tlId || '', tlId: spec.tlId || '' }) || []; } catch { tm = []; }
      if (tm.length) {
        const today = U.dateKey(new Date());
        const statusOf = (d) => { if (!d) return 'No issuance'; if (d === today) return 'Active today'; const days = Math.round((new Date(today) - new Date(d)) / 864e5); return `${days} days inactive`; };
        fromTruth = true;
        list = tm.map((a) => ({ ch: 'gv', name: a.name, id: a.id || '', tl: spec.tl, self: !!a.isSelf, direct: false, priority: '', status: statusOf(a.lastDate), last: num2(a.last), cur: num2(a.cur), stock: num2(a.stock), active: num2(a.cur) > 0 }));
      }
    }
    if (!fromTruth && (src === 'gv' || src === 'both') && FF.gv && FF.gv.need) { try { await FF.gv.need('report'); } catch { /* */ } }
    if (!list) list = reportPeople(src);
    const lvl = String(spec.level || '');
    if (lvl) list = list.filter((p) => new RegExp(`\\b${lvl}\\b`, 'i').test(p.priority));
    if (spec.state === 'inactive') list = list.filter((p) => /inactive/i.test(p.status));
    if (spec.state === 'direct') list = list.filter((p) => p.direct);
    if (spec.state === 'active') list = list.filter((p) => p.active);
    if (spec.tl && !fromTruth) list = list.filter((p) => U.clean(p.tl).toUpperCase() === U.clean(spec.tl).toUpperCase());
    // v3.40 — TL ke "Agents" card ka count = sirf agents (TL ki APNI row bahar; asli sheets me wo usi ki
    // team me ek row bankar aati hai). `self=1` par wo row dikhi degi (drawer me TL ka apna stock bhi).
    const SELF0 = spec.tl && String(spec.self == null ? '0' : spec.self) === '0';
    let selfRow = null;
    if (SELF0 && fromTruth) { selfRow = list.find((p) => p.self) || null; list = list.filter((p) => !p.self); }
    else if (SELF0) { const tn = U.clean(spec.tl).toUpperCase(); selfRow = list.find((p) => U.clean(p.name).toUpperCase() === tn) || null; list = list.filter((p) => U.clean(p.name).toUpperCase() !== tn); }
    if (spec.sort === 'stock') list.sort((a, b) => b.stock - a.stock || b.cur - a.cur);
    else list.sort((a, b) => b.cur - a.cur || b.stock - a.stock);
    const label = lvl ? `${lvl} priority` : spec.state === 'inactive' ? 'Inactive' : spec.state === 'direct' ? 'Direct (no TL)' : spec.tl ? `TL ${spec.tl} agents` : 'All agents (REPORT)';
    const byTl = tally(list.map((p) => ({ n: 1, tl: p.tl })), (r) => r.tl || '—');
    state.spec = spec; state.rows = null; state.raw = null;
    const stockSum = U.sum(list, (p) => p.stock), curSum = U.sum(list, (p) => p.cur), lastSum = U.sum(list, (p) => p.last);
    const plain = (v) => esc(String(v == null ? '' : v).replace(/^[^\w]+/u, '') || '—');
    // TL ki APNI row (agents ki list se bahar) — list ke neeche highlight karke dikhti hai, taaki
    // "TL with vs agents with" side-by-side padha ja sake aur number match kare.
    const selfRowHtml = selfRow ? `<tr class="kd-selfrow"><td class="dim">👤</td><td><b>${esc(selfRow.name)}</b><span class="kd-self-tag">TL · khud</span>${selfRow.id ? ` <small class="dim">${esc(selfRow.id)}</small>` : ''}</td><td>${selfRow.ch === 'gv' ? '🟩 GV' : '🟦 FF'}</td><td>${esc(selfRow.tl || '—')}</td><td>${plain(selfRow.priority)}</td><td class="dim">${plain(selfRow.status)}</td><td class="num">${U.fmt(selfRow.last)}</td><td class="num"><b>${U.fmt(selfRow.cur)}</b></td><td class="num"><b>${U.fmt(selfRow.stock)}</b></td></tr>` : '';
    // 🧮 v3.125.279 — TL TOTAL = agents + TL khud (issuance bhi, sirf no stock) — TL bhi issuance karte hain
    const selfFoot = selfRow ? `<tr class="kd-total"><td colspan="6"><b>= TL TOTAL (${U.fmt(list.length)} agents + TL ${esc(selfRow.name)})</b></td><td class="num"><b>${U.fmt(lastSum + num2(selfRow.last))}</b></td><td class="num"><b>${U.fmt(curSum + num2(selfRow.cur))}</b></td><td class="num"><b>${U.fmt(stockSum + num2(selfRow.stock))}</b></td></tr>` : '';

    const tlStockTot = stockSum + (selfRow ? num2(selfRow.stock) : 0), tlCurTot = curSum + (selfRow ? num2(selfRow.cur) : 0);
    const big = spec.sort === 'stock'
      ? (selfRow ? `${U.fmt(tlStockTot)} <small>tags stock · ${U.fmt(list.length)} agents ${U.fmt(stockSum)} + TL ${U.fmt(selfRow.stock)}</small>` : `${U.fmt(stockSum)} <small>tags stock · ${U.fmt(list.length)} agents</small>`)
      : `${U.fmt(list.length)} <small>agents</small>`;
    const body = `<div class="kd-hero"><div><span class="kd-kicker">${src === 'gv' ? (fromTruth ? '🟩 GV Master + Tag Assignment' : '🟩 GV REPORT') : src === 'ff' ? '🟦 FF REPORT' : 'REPORT (FF + GV)'}</span><div class="kd-big">${big}</div><div class="kd-sub">${esc(label)} · current ${U.fmt(selfRow ? tlCurTot : curSum)}${selfRow ? ` (agents ${U.fmt(curSum)} + TL ${U.fmt(selfRow.cur)})` : ''} · stock ${U.fmt(selfRow ? tlStockTot : stockSum)}</div></div></div>
      ${breakdownTable('👥 TL-wise', new Map([...byTl.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30)), null, list.length, { head: 'TL', drill: (tl) => ({ ...spec, tl, title: `TL ${tl} · ${label}` }) })}
      <section class="kd-sec"><h4>🧑‍💼 ${esc(label)} · ${U.fmt(list.length)}</h4><div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl"><thead><tr><th>#</th><th>Agent</th><th>Ch</th><th>TL</th><th>Priority</th><th>Status</th><th class="num">Last month</th><th class="num">This month</th><th class="num">Stock</th></tr></thead><tbody>${list.map((p, i) => `<tr class="clickable" data-kd-agent="${esc(p.name)}" data-kd-agent-id="${esc(p.id)}" data-kd-agent-channel="${p.ch}"><td class="dim">${i + 1}</td><td><b>${esc(p.name)}</b>${p.id ? ` <small class="dim">${esc(p.id)}</small>` : ''}</td><td>${p.ch === 'gv' ? '🟩 GV' : '🟦 FF'}</td><td>${esc(p.tl || '—')}</td><td>${esc(String(p.priority).replace(/^[^\w]+/u, '') || '—')}</td><td class="dim">${esc(String(p.status).replace(/^[^\w]+/u, '') || '—')}</td><td class="num">${U.fmt(p.last)}</td><td class="num"><b>${U.fmt(p.cur)}</b></td><td class="num">${U.fmt(p.stock)}</td></tr>`).join('') || '<tr><td colspan="9" class="empty">No agents</td></tr>'}${list.length ? `<tr class="kd-total"><td colspan="6"><b>Agents total (${list.length} agents)</b></td><td class="num"><b>${U.fmt(lastSum)}</b></td><td class="num"><b>${U.fmt(curSum)}</b></td><td class="num"><b>${U.fmt(stockSum)}</b></td></tr>${selfRowHtml}${selfFoot}` : selfRowHtml}</tbody></table></div></section>`;
    return { kicker: 'KPI detail · Agents list', title: spec.title || label, sub: spec.sort === 'stock' ? `<b>${U.fmt(stockSum)}</b> tags stock · ${U.fmt(list.length)} agents` : `<b>${U.fmt(list.length)}</b> agents · ${esc(label)}`, body };
  }
  // ---- 📋 page-registered lists — kisi bhi page ka number usi page ki exact rows kholta hai -----------
  const LISTS = new Map();
  /** FF.kpiDetail.registerList(name, (spec) => ({ title, sub, unit, columns: [[label, (row) => html, num?]], rows, agent: (row) => ({ name, id, ch }) })) */
  function registerList(name, fn) { if (name && typeof fn === 'function') LISTS.set(String(name), fn); }
  // 📞 v3.125.218 — agent mobile (server: Agent Details sheet + Address book + tag requests). Har agent list me Mobile column.
  const MOB = { data: null, at: 0, p: null };
  const canSeeMobile = () => { try { return FF.auth.isAdmin() || FF.auth.can('contacts'); } catch { return false; } };
  function loadMobiles() {
    if (MOB.data && Date.now() - MOB.at < 20 * 60e3) return Promise.resolve(MOB.data);
    if (MOB.p) return MOB.p;
    MOB.p = Promise.race([FF.auth.api('/api/agent-mobiles'), new Promise((ok) => setTimeout(() => ok(null), 20000))])
      .then((d) => { if (d && d.ok) { MOB.data = d; MOB.at = Date.now(); } return MOB.data || { ids: {}, names: {} }; })
      .catch(() => MOB.data || { ids: {}, names: {} })
      .finally(() => { MOB.p = null; });
    return MOB.p;
  }
  function mobileOf(d, a) {
    if (!d || !a) return '';
    const raw = String(a.id || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const dg = raw.replace(/\D/g, '').replace(/^0+/, '');
    const nk = String(a.name || '').toLowerCase().replace(/[^a-z]/g, '');
    return (raw && d.ids[raw]) || (dg.length >= 3 && d.ids[`#${dg}`]) || '';
  }
  /** ID se na mile to naam se (sirf jab us naam ka ek hi number ho) — label "naam se" ke saath dikhate hain. */
  function mobileByName(d, a) {
    const nk = String((a && a.name) || '').toLowerCase().replace(/[^a-z]/g, '');
    return (d && nk.length >= 4 && d.names[nk]) || '';
  }
  /** ✍️ v3.125.605 — jis agent ka number kahin not found, haath se bharo (server me save, sabko dikhta hai) */
  async function setMobile(a, mobile) {
    const r = await FF.auth.api('/api/agent-mobiles/set', 'POST', { id: a.id || '', name: a.name || '', channel: a.ch || '', mobile });
    const m = (r && r.mobile) || '';
    if (m && MOB.data) {
      const raw = String(a.id || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (raw) MOB.data.ids[raw] = m;
      const dg = raw.replace(/\D/g, '').replace(/^0+/, ''); if (dg.length >= 3) MOB.data.ids[`#${dg}`] = m;
      const nk = String(a.name || '').toLowerCase().replace(/[^a-z]/g, ''); if (nk.length >= 4 && !MOB.data.names[nk]) MOB.data.names[nk] = m;
    }
    return m;
  }
  FF.agentMobiles = { load: loadMobiles, set: setMobile, of: (a) => mobileOf(MOB.data, a) || mobileByName(MOB.data, a), canSee: canSeeMobile };
  async function listDetail(spec) {
    const fn = LISTS.get(String(spec.list || ''));
    if (!fn) return peopleDetail(spec);
    const out = (await fn(spec)) || {};
    const rows = out.rows || [];
    let cols = out.columns || [];
    if (out.agent && canSeeMobile() && !cols.some((c) => /mobile/i.test(String(c[0])))) {
      const mob = await loadMobiles();
      const ai = cols.findIndex((c) => /^agent$/i.test(String(c[0])));
      cols = cols.slice();
      cols.splice(ai >= 0 ? ai + 1 : cols.length, 0, ['Mobile', (r) => { const a = out.agent(r); const m = mobileOf(mob, a); if (m) return `<span class="kd-mob">📞 ${esc(m)}</span>`; const n = mobileByName(mob, a); return n ? `<span class="kd-mob" title="Agent ID se not found — sirf naam se match hua, ek baar confirm karein">📞 ${esc(n)} <small class="dim">naam se</small></span>` : '<span class="dim">—</span>'; }]);
    }
    state.spec = spec; state.rows = null; state.raw = null;
    const agentOf = out.agent || (() => null);
    const tlOf = out.tl || (() => null);
    const head = out.headline ? `${U.fmt(out.headline.value)} <small>${esc(out.headline.unit || '')} · ${U.fmt(rows.length)} ${esc(out.unit || 'rows')}</small>` : `${U.fmt(rows.length)} <small>${esc(out.unit || 'rows')}</small>`;
    const body = `<div class="kd-hero"><div><span class="kd-kicker">${esc(out.kicker || 'List')}</span><div class="kd-big">${head}</div><div class="kd-sub">${out.sub || ''}</div></div></div>
      ${out.top || ''}<section class="kd-sec"><div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl"><thead><tr><th>#</th>${cols.map((c) => `<th class="${c[2] ? 'num' : ''}">${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${rows.map((r, i) => { const a = agentOf(r), t = a ? null : tlOf(r); return `<tr${a ? ` class="clickable" data-kd-agent="${esc(a.name)}" data-kd-agent-id="${esc(a.id || '')}" data-kd-agent-channel="${esc(a.ch || '')}"` : t ? ` class="clickable" data-kd-tl="${esc(t.name)}" data-kd-tl-channel="${esc(t.ch || '')}"` : ''}><td class="dim">${i + 1}</td>${cols.map((c) => `<td class="${c[2] ? 'num' : ''}">${c[1](r)}</td>`).join('')}</tr>`; }).join('') || `<tr><td colspan="${cols.length + 1}" class="empty">No rows</td></tr>`}</tbody></table></div></section>${out.note ? `<p class="dim small">${out.note}</p>` : ''}`;
    return { kicker: `KPI detail · ${out.kicker || 'List'}`, title: spec.title || out.title || 'List', sub: out.headline ? `<b>${U.fmt(out.headline.value)}</b> ${esc(out.headline.unit || '')} · ${U.fmt(rows.length)} ${esc(out.unit || 'rows')}` : `<b>${U.fmt(rows.length)}</b> ${esc(out.unit || 'rows')}${out.subShort ? ` · ${out.subShort}` : ''}`, body };
  }

  // ---- GV agent stock drill-down ----------------------------------------------------------------
  async function agentStockDetail(spec) {
    const G = FF.gv, agent = String(spec.agent || '');
    let rows = G.get('stockAgentClass');
    if (rows === undefined || rows === null) { try { rows = await G.need('stockAgentClass'); } catch { rows = []; } }
    const all = rows || [];
    const wantedId = personKey(spec.agentId), wantedTlId = personKey(spec.tlId);
    let matches = wantedId
      ? all.filter((r) => personKey(r.agentId) === wantedId)
      : all.filter((r) => personKey(r.agentName) === personKey(agent));
    matches = matches.filter((r) => {
      if (wantedTlId) return personKey(r.tlId) === wantedTlId;
      return !spec.tl || personKey(r.tlName) === personKey(spec.tl);
    });
    const selected = matches.filter((r) => !spec.cls || classKey(r.cls) === classKey(spec.cls));
    const n = U.sum(selected, (r) => Number(r.n) || 0);
    let content;
    if (!spec.cls) {
      const byClass = new Map();
      matches.forEach((r) => byClass.set(r.cls, (byClass.get(r.cls) || 0) + (Number(r.n) || 0)));
      content = breakdownTable('Agent stock by class', byClass, null, U.sum([...byClass.values()].map((v) => ({ n: v })), (r) => r.n), {
        head: 'Class', sortCls: true, drill: (cls) => ({ ...spec, cls, title: `${agent} · ${cls} stock` })
      });
    } else {
      const a = (FF.config.gv || {}).assignment || {};
      const clsCol = a.cls || 'A', tagId = a.tagId || 'B', serial = a.serial || 'C', status = a.status || 'D';
      const agentId = a.agentId || 'E', agentName = a.agentName || 'F', tlId = a.tlId || 'G', tlName = a.tlName || 'H';
      const cols = [clsCol, tagId, serial, status, agentId, agentName, tlId, tlName];
      const whoCol = wantedId && a.agentId ? agentId : agentName;
      const whoValue = wantedId && a.agentId ? spec.agentId : agent;
      const where = [`${whoCol} = ${FF.data.lit(whoValue)}`];
      if (wantedTlId && a.tlId) where.push(`${tlId} = ${FF.data.lit(spec.tlId)}`);
      else if (spec.tl && a.tlName) where.push(`${tlName} = ${FF.data.lit(spec.tl)}`);
      const query = `select ${cols.join(', ')} where ${where.join(' and ')} limit 5000`;
      try {
        const table = await FF.data.query('Tag Assignment', query, {});
        const columns = table.cols.map((col) => col.label || col.id);
        const rawRows = FF.data.textRows(table).filter((r) => classKey(r[0]) === classKey(spec.cls));
        const outRows = rawRows.filter((r) => G.stockStatusKind && G.stockStatusKind(r[3]) === 'out');
        const inRows = rawRows.length - outRows.length;
        const rowHtml = rawRows.map((r) => {
          const out = G.stockStatusKind && G.stockStatusKind(r[3]) === 'out';
          return `<tr${out ? ' class="kd-out-stock" title="Out of stock — stock total mein shamil nahi"' : ''}>${r.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`;
        }).join('');
        content = `<p class="dim small">Tag Assignment source · <b>${U.fmt(inRows)} in-stock</b>${outRows.length ? ` · ${U.fmt(outRows.length)} out-of-stock rows alag se (grey)` : ''} · ${U.fmt(rawRows.length)} raw rows${rawRows.length >= 5000 ? ' · query 5,000 par limited' : ''}.</p><div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl"><thead><tr>${columns.map((col) => `<th>${esc(col)}</th>`).join('')}</tr></thead><tbody>${rowHtml || `<tr><td colspan="${columns.length}" class="empty">${esc(agent)} ke ${esc(spec.cls)} stock row not found.</td></tr>`}</tbody></table></div>`;
      } catch (err) { content = U.errorBox(err); }
    }
    state.spec = spec; state.rows = null; state.raw = null;
    return { kicker: 'KPI detail · GV agent stock', title: `${agent} · stock`, sub: `${spec.cls ? `${esc(spec.cls)} · ` : ''}<b>${U.fmt(n)}</b> in-stock tags in Tag Assignment`, body: content || '<div class="empty">No stock data found for this agent.</div>' };
  }
  async function tagDetail(spec) {
    const available = await issuanceRows(spec.src || 'both', spec);
    state.spec = spec; state.period = period(spec, available); state.rows = null; state.raw = null;
    const matches = await loadRaw();
    const row = matches[0];
    // 🏷️ Barcode yahin visibly dashed format me dikhta hai (sheet me 16 digit number ho to bhi).
    const cells = RAW_HEAD.map((label, i) => `<tr><th>${esc(label)}</th><td>${esc(i === 11 ? U.barcode(row[i]) : i === 12 ? U.clock12(row[i]) : (row[i] || ''))}</td></tr>`);
    if (row && FF.gv && typeof FF.gv.rows === 'function') {
      const hit = FF.gv.rows().find((g) => U.clean(g.tagId) === U.clean(spec.tagId) && (!spec.date || !g.date || U.dateKey(g.date) === spec.date));
      if (hit) {
        cells.push(`<tr><th>GV unique ID</th><td>${esc(hit.gvUniqueId || '—')}</td></tr>`);
        cells.push(`<tr><th>Amount</th><td>${esc(U.money ? U.money(hit.amount) : hit.amount)}</td></tr>`);
        cells.push(`<tr><th>Commission</th><td>${esc(U.money ? U.money(hit.commission) : hit.commission)}</td></tr>`);
      }
    }
    const body = row ? `<p class="dim small">Source: ${esc(state.rawSrc || row[10] || '')} · sheet ki asli row · click back to return to the full list.</p><div class="table-wrap"><table class="tbl compact kd-tbl"><tbody>${cells.join('')}</tbody></table></div>` : '<div class="empty">No source row was found for this Tag ID.</div>';
    const bar = row ? U.barcode(row[11]) : '';
    return { kicker: 'KPI detail · Tag record', title: `Tag ${spec.tagId}`, sub: `${bar ? `🏷️ ${esc(bar)} · ` : ''}${esc(spec.date || '')} · ${esc(spec.agent || '')}`, body };
  }

  /** 🧓 Drawer ka stock-ageing scope — jo number khola usi agent / TL / channel ka. */
  function ageScopeOf(spec) {
    const ch = spec.channel === 'gv' || spec.src === 'gv' ? 'gv' : spec.channel === 'ff' || spec.src === 'ff' ? 'ff' : '';
    if (spec.agent) return { kind: 'agent', key: spec.agentId || spec.agent, keys: [spec.agent].filter(Boolean), ch, title: spec.agent };
    if (spec.tl || spec.tlName) return { kind: 'tl', key: spec.tl || spec.tlName, ch, title: spec.tl || spec.tlName };
    return { kind: 'all', key: 'all', ch, open: spec.scope === 'stock' || spec.scope === 'stockreport' };
  }

  // ---- open ------------------------------------------------------------------------------------
  async function open(cardOrSpec, opts = {}) {
    const spec = cardOrSpec && cardOrSpec.nodeType ? specFrom(cardOrSpec) : { ...(cardOrSpec || {}) };
    const drawerOpen = !!(U.$('#drawer') && U.$('#drawer').classList.contains('open'));
    const parentSnap = drawerOpen && !state.spec && FF.app && FF.app.currentDrawerSnapshot ? FF.app.currentDrawerSnapshot() : null;
    const nested = opts.nested !== undefined ? opts.nested : (drawerOpen && (!!state.spec || !!parentSnap));
    if (nested && !opts.fromHistory) {
      if (state.spec) state.history.push({ ...state.spec });
      else if (parentSnap) state.history.push({ __restoreSnapshot: parentSnap });
    } else if (!nested && !opts.fromHistory) {
      state.history = [];
    }
    if (!spec.src) spec.src = PAGE_SRC[currentPage()] || 'both';
    if (!spec.scope) spec.scope = 'mtd';
    if (spec.ym) spec.ym = normYm(spec.ym) || spec.ym;
    FF.app.openDrawer({ kicker: 'KPI detail', title: spec.title || 'KPI detail', sub: 'Preparing the breakdown…', body: U.spinner('Calculating the detail…'), wide: true, loading: true });
    if (FF.notifications && FF.notifications.track) FF.notifications.track('kpi', `KPI opened: ${spec.title || spec.scope}`);
    try {
      const view = spec.tagId ? await tagDetail(spec)
        : spec.agent && spec.scope === 'stock' && (spec.channel === 'gv' || spec.src === 'gv') ? await agentStockDetail(spec)
          : spec.scope === 'stock' ? await stockDetail(spec)
          : spec.agent ? await agentDetail(spec)
          : spec.scope === 'stockreport' ? await stockReportDetail(spec)
            : spec.scope === 'list' ? await listDetail(spec)
            : spec.scope === 'people' ? await peopleDetail(spec)
            : spec.scope === 'agents' ? await agentsDetail(spec)
              : spec.scope === 'status' ? await statusDetail(spec)
                : await issuanceDetail(spec);
      const cardInfo = (spec.cardValue || spec.foot) ? `<div class="kd-card-foot">📌 <b>${esc(spec.title || 'Card')}</b>${spec.cardValue ? ` = <b class="kd-card-val">${esc(spec.cardValue)}</b>` : ''}${spec.foot ? ` · <span class="dim">${esc(spec.foot.replace(/\s+/g, ' ').trim())}</span>` : ''}</div>` : '';
      // 🧓 v3.31 — har KPI drawer me stock ageing (app.js openDrawer lagata hai): agent → us agent ka,
      // TL → us TL ka, remaining → us channel ka poora network (VC4+VC20 / VC5+, 1/3/5/6+ months, ⬇ CSV).
      const back = state.history.length ? '<button class="btn small" data-kd-back>← Back</button>' : '';
      const exportBtn = FF.auth.can('export')
        ? `${view.exportable ? '<button class="btn small" data-kd-summary-xlsx>⬇ Breakdown Excel</button>' : ''}<button class="btn small" data-drawer-csv>⬇ CSV</button><button class="btn small" data-drawer-pdf>📄 PDF</button>`
        : '';
      FF.app.openDrawer({ kicker: view.kicker, title: view.title, sub: view.sub, body: (String(view.body).startsWith('<div class="k2">') ? '' : cardInfo) + view.body, wide: true, actions: back + exportBtn, age: ageScopeOf(spec), replace: true });
      if (k2Pending) k2FillStock();
      // 💾 v3.125.526 — saved copy ho to "Full data" list drawer khulte hi dikh jaye (button dabane ki zaroorat nahi)
      if (/data-kd-raw/.test(String(view.body || ''))) setTimeout(() => { const b = document.querySelector('[data-kd-raw]'); if (b && !b.disabled && state.spec) showSavedRaw(state.spec, state.period).then((ok) => { if (ok && b.isConnected) b.remove(); }).catch(() => {}); }, 60);
    } catch (err) {
      const back = state.history.length ? '<button class="btn small" data-kd-back>← Back</button>' : '';
      FF.app.openDrawer({ kicker: 'KPI detail', title: spec.title || 'KPI detail', body: U.errorBox(err), wide: true, actions: back, replace: true });
    }
  }
  function summaryExport() {
    if (!state.rows) return;
    const cur = state.rows, tot = total(cur);
    const sheet = (name, m) => ({ name, header: [name, 'Count', 'Share %'], rows: [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v, Math.round((v / (tot || 1)) * 1000) / 10]) });
    FF.xlsx.download(kdFileName('Breakdown', 'xlsx'), [
      sheet('Class', tally(cur, (r) => r.cls)), sheet('Channel', tally(cur, (r) => r.channel)), sheet('Type', tally(cur, (r) => r.type)), sheet('VRN type', tally(cur, (r) => vrnBucket(r.vrnType))),
      { name: 'Day-wise', header: ['Date', 'Total', 'VC4', 'Commercial', 'GV', 'Replacement'], rows: [...new Set(cur.map((r) => r.key))].sort().map((k) => { const rs = cur.filter((r) => r.key === k); const t = total(rs), v = total(rs.filter((r) => r.group === 'VC4')); return [k, t, v, t - v, total(rs.filter((r) => r.channel === 'GV Partner')), total(rs.filter((r) => r.type === 'REPLACEMENT'))]; }) }
    ]);
  }
  function resetHistory() {
    state.history = [];
    state.spec = null;
  }

  document.addEventListener('click', async (e) => {
    const tmGo = e.target.closest('[data-tm-go]');
    if (tmGo) {
      const name = tmGo.getAttribute('data-tm-go'), id = tmGo.getAttribute('data-id') || '', ch = tmGo.getAttribute('data-ch') || '';
      try { if (FF.app && FF.app.closeDrawer) FF.app.closeDrawer(); } catch { /* ignore */ }
      try { FF.masterSearch.openSearchPage(name, { name, id, kind: ch ? `${ch}-agent` : '' }); } catch { location.hash = `#/masterSearch?q=${encodeURIComponent(name)}${id ? `&id=${encodeURIComponent(id)}` : ''}${ch ? `&ch=${ch}` : ''}`; }
      return;
    }
    if (e.target.closest('[data-kd-retry]')) {
      if (state.spec) open({ ...state.spec }, { nested: state.history.length > 0, fromHistory: true });
      return;
    }
    const back = e.target.closest('[data-kd-back]');
    if (back) {
      const previous = state.history.pop();
      if (previous && previous.__restoreSnapshot && FF.app && FF.app.restoreDrawerSnapshot) {
        state.spec = null;
        FF.app.restoreDrawerSnapshot(previous.__restoreSnapshot);
      } else if (previous) {
        open(previous, { nested: state.history.length > 0, fromHistory: true });
      }
      return;
    }
    if (e.target.closest('[data-kd-sheetrows]')) {
      const btn = e.target.closest('[data-kd-sheetrows]');
      const host = U.$('#kd-rows');
      if (host) { U.setButtonBusy(btn, true, 'Loading…'); stockSheetRowsSection(host, btn.dataset.kdSheetrows, state.spec || {}).finally(() => U.setButtonBusy(btn, false)); }
      return;
    }
    if (e.target.closest('[data-kd-sheetrows-csv]') || e.target.closest('[data-kd-sheetrows-xlsx]')) {
      const out = state.sheetRows;
      if (!out) return;
      if (e.target.closest('[data-kd-sheetrows-xlsx]')) FF.xlsx.download(kdFileName('Sheet rows', 'xlsx'), [{ name: 'Sheet rows', header: out.header, rows: out.rows.map((r) => r.map((v) => (/^-?\d+(\.\d+)?$/.test(v) && v.length < 15 ? Number(v) : v))) }]);
      else U.downloadCsv(kdFileName('Sheet rows', 'csv'), out.header, out.rows);
      return;
    }
    if (e.target.closest('[data-kd-raw]')) {
      const btn = e.target.closest('[data-kd-raw]');
      if (await showSavedRaw(state.spec, state.period)) { btn.remove(); return; }
      btn.disabled = true; btn.textContent = 'Loading…';
      const el = U.$('#kd-raw-body'); if (el) el.innerHTML = U.spinner('Tag-level rows are coming from Google Sheet…');
      // v3.125.524 — Google 429 par chupchap 3 baar aur try (server ~30 s me reset hota hai), user ko error nahi dikhana.
      let lastErr = null;
      for (let i = 0; i < 4; i++) {
        try { await loadRaw(); btn.remove(); renderRaw(''); lastErr = null; break; }
        catch (err) { lastErr = err; if (!(err && (err.rateLimited || /429|rate limit|too many requests/i.test(String(err.message || ''))))) break; if (el && i < 3) el.innerHTML = U.spinner('Tag-level rows are coming from Google Sheet…'); await new Promise((r) => setTimeout(r, 8000 * (i + 1))); }
      }
      if (lastErr) { if (el) el.innerHTML = U.errorBox(lastErr); btn.disabled = false; btn.textContent = '↻ Retry'; }
      return;
    }
    if (e.target.closest('[data-kd-xlsx]') && state.raw) { FF.xlsx.download(kdFileName('Tags', 'xlsx'), [{ name: 'Tags', header: RAW_VIEW.header, rows: state.raw.map(RAW_VIEW.row) }]); return; }
    if (e.target.closest('[data-kd-csv]') && state.raw) { U.downloadCsv(kdFileName('Tags', 'csv'), RAW_VIEW.header, state.raw.map(RAW_VIEW.row)); return; }
    if (e.target.closest('[data-kd-summary-xlsx]')) { summaryExport(); return; }
    const tagRow = e.target.closest('[data-kd-tag]');
    if (tagRow && state.spec) { open({ ...state.spec, tagId: tagRow.dataset.kdTag, scope: 'day', date: tagRow.dataset.kdTagDate, title: `Tag ${tagRow.dataset.kdTag}` }); return; }
    const day = e.target.closest('[data-kd-day]');
    if (day && state.spec) { open({ ...state.spec, scope: 'day', date: day.dataset.kdDay, view: '', from: '', to: '', cardValue: '', foot: '', title: `${state.spec.title} · ${U.labelDateKey(day.dataset.kdDay)}` }); return; }
    // 👥 agent row par click → us agent ka poora detail (GV agent ya FF agent) usi drawer me.
    const agentRow = e.target.closest('[data-kd-agent]');
    if (agentRow) {
      const base = state.spec || {};
      const name = agentRow.dataset.kdAgent;
      // v3.31: jis period ka number tha (din / mahina / range / last month) usi period ka agent detail —
      // pehle month / range se click par 'mtd' (this month) ho jaata tha.
      const keep = ['day', 'month', 'range', 'mtd'].includes(base.scope) ? base.scope : 'mtd';
      const ch = agentRow.dataset.kdAgentChannel || '';
      open({ ...base, agent: name, agentId: agentRow.dataset.kdAgentId || '', tl: agentRow.dataset.kdAgentTl || base.tl || '', tlId: agentRow.dataset.kdAgentTlId || base.tlId || '', channel: ch, src: ch === 'gv' ? 'gv' : ch === 'ff' ? 'ff' : (base.src || 'both'),
        // v3.125.935 — EIR GV rows me agent nahi hota: GV agent ka drill hamesha GV Master (agent-wise ledger) se, warna 0 aata tha
        eir: ch === 'gv' ? '' : base.eir, scope: keep, date: keep === 'day' ? base.date : '', list: '', level: '', state: '', holders: '', cardValue: '', foot: '', title: `${name} · ${ch === 'gv' ? 'GV' : 'FF'} agent` });
      return;
    }
    // 👥 TL row → us TL ka issuance detail (usi period ka)
    const tlRow = e.target.closest('[data-kd-tl]');
    if (tlRow) {
      const base = state.spec || {};
      const ch = tlRow.dataset.kdTlChannel || '';
      const keep = ['day', 'month', 'range', 'mtd'].includes(base.scope) ? base.scope : 'mtd';
      open({ ...base, tl: tlRow.dataset.kdTl, agent: '', agentId: '', src: ch === 'gv' ? 'gv' : ch === 'ff' ? 'ff' : (base.src || 'both'), scope: keep, list: '', level: '', state: '', holders: '', cardValue: '', foot: '', title: `TL ${tlRow.dataset.kdTl}` });
      return;
    }
    const agentDay = e.target.closest('[data-kd-agent-day]');
    if (agentDay && state.spec && state.spec.agent) { open({ ...state.spec, scope: 'day', date: agentDay.dataset.kdAgentDay, title: `${state.spec.agent} · ${U.labelDateKey(agentDay.dataset.kdAgentDay)}` }); return; }
    // Quick spec chips (channel / class / type) — drawer ke andar se filter badlo, naya drawer khulta hai.
    const chip = e.target.closest('[data-kd-spec]');
    if (chip && state.spec) { open({ ...state.spec, ...JSON.parse(chip.dataset.kdSpec || '{}') }); return; }
  });

  // ===== 🪪 FASTag KYC detail dashboard (Home KYC card + Master Search KYC box click) =====
  // EIR CUSTOMER_FULL_KYC: TRUE = full KYC, FALSE = not KYC, khali = pending (sheet me abhi update nahi).
  // KYC % = full ÷ (full + not). Pending alag dikhta hai taaki % ka base saaf rahe.
  const kycUi = { csv: { cur: null, last: null }, pane: 'cur' };
  const kPct = (p) => (p === null || p === undefined ? '—' : `${p.toFixed(1)}%`);
  const kTone = (p, ref) => (p === null || p === undefined ? '' : p >= (ref || 0) ? 'kyc-ok' : p < (ref || 0) * 0.5 ? 'kyc-bad' : 'kyc-warn');
  const kGroups = ['VC4', 'VC20', 'VC5+'];
  const kBar = (p, tone) => `<span class="kyc-bar"><i class="${tone}" style="width:${Math.max(0, Math.min(100, p || 0)).toFixed(1)}%"></i></span>`;
  function kycSum(rows, pick) {
    const o = { full: 0, not: 0, pending: 0 };
    (rows || []).forEach((r) => { if (!pick(r)) return; if (r.kyc === 'full') o.full += r.n; else if (r.kyc === 'not') o.not += r.n; else o.pending += r.n; });
    o.total = o.full + o.not; o.issued = o.total + o.pending; o.pct = o.total ? (o.full / o.total) * 100 : null;
    return o;
  }
  /** v3.125.23 — Upar overall % nahi: VC4 · VC20 · VC5+ ke tiles (last + current month: % · KYC / Total · Not KYC). */
  function kycTiles(rows, m, lbl) {
    const part = (ym, g) => {
      const o = kycSum(rows, (r) => r.ym === ym && r.group === g);
      return `<div class="kyc-cm"><small>${esc(lbl[ym])}</small><b class="${kTone(o.pct, 50)}">${kPct(o.pct)}</b><em>KYC <b>${U.fmt(o.full)}</b> / ${U.fmt(o.total)}</em><em class="kyc-bad">Not KYC ${U.fmt(o.not)}${o.pending ? ` <span class="kyc-pend">· blank ${U.fmt(o.pending)}</span>` : ''}</em></div>`;
    };
    return `<div class="kyc-tiles kyc-tiles-cls">${kGroups.map((g) => `<div class="kyc-tile"><div class="kyc-t-h">${g}</div><div class="kyc-cms">${part(m.last, g)}${part(m.cur, g)}</div></div>`).join('')}</div>`;
  }
  function kycClassSection(rows, m, lbl) {
    const cell = (ym, g) => {
      const o = kycSum(rows, (r) => r.ym === ym && (!g || r.group === g));
      return `<td class="num">${U.fmt(o.full)}</td><td class="num">${U.fmt(o.not)}</td><td class="num dim">${U.fmt(o.pending)}</td><td class="num"><b class="${kTone(o.pct, kycSum(rows, (r) => r.ym === ym).pct)}">${kPct(o.pct)}</b></td>`;
    };
    const body = kGroups.map((g) => `<tr><td><b>${g}</b></td>${cell(m.last, g)}${cell(m.cur, g)}</tr>`).join('');
    const base = rows.some((r) => r.ym === m.cur && r.kyc !== 'other') ? m.cur : m.last;
    const per = kGroups.map((g) => ({ g, o: kycSum(rows, (r) => r.ym === base && r.group === g) })).filter((x) => x.o.total > 0);
    let call = '';
    if (per.length) {
      const best = per.reduce((a, b) => (b.o.pct > a.o.pct ? b : a)), worst = per.reduce((a, b) => (b.o.pct < a.o.pct ? b : a)), mostNot = per.reduce((a, b) => (b.o.not > a.o.not ? b : a));
      call = `<div class="kyc-callouts"><div><small>Sabse zyada KYC %</small><b class="kyc-ok">${best.g} · ${kPct(best.o.pct)}</b><em>${U.fmt(best.o.full)} / ${U.fmt(best.o.total)}</em></div>
        <div><small>Sabse kam KYC %</small><b class="kyc-bad">${worst.g} · ${kPct(worst.o.pct)}</b><em>${U.fmt(worst.o.full)} / ${U.fmt(worst.o.total)}</em></div>
        <div><small>Sabse zyada Not KYC</small><b class="kyc-bad">${mostNot.g} · ${U.fmt(mostNot.o.not)}</b><em>${esc(lbl[base])}</em></div></div>`;
    }
    return `<section class="kd-sec"><h4>🏷️ Class-wise KYC (VC4 · VC20 · VC5+)</h4>${call}<div class="table-wrap"><table class="tbl compact kd-tbl"><thead>
      <tr><th rowspan="2">Class</th><th colspan="4" class="num">${esc(lbl[m.last])}</th><th colspan="4" class="num">${esc(lbl[m.cur])}</th></tr>
      <tr><th class="num">Full KYC</th><th class="num">Not KYC</th><th class="num">Pending</th><th class="num">KYC %</th><th class="num">Full KYC</th><th class="num">Not KYC</th><th class="num">Pending</th><th class="num">KYC %</th></tr></thead><tbody>${body}</tbody></table></div></section>`;
  }
  function kycChannelSection(rows, m, lbl) {
    const cell = (ym, ch) => { const o = kycSum(rows, (r) => r.ym === ym && r.channel === ch); return `<td class="num">${U.fmt(o.full)}</td><td class="num">${U.fmt(o.not)}</td><td class="num dim">${U.fmt(o.pending)}</td><td class="num"><b>${kPct(o.pct)}</b></td>`; };
    const chs = ['First Forward', 'GV Partner'].filter((ch) => rows.some((r) => r.channel === ch));
    if (!chs.length) return '';
    return `<section class="kd-sec"><h4>🔀 Channel-wise KYC</h4><div class="table-wrap"><table class="tbl compact kd-tbl"><thead>
      <tr><th rowspan="2">Channel</th><th colspan="4" class="num">${esc(lbl[m.last])}</th><th colspan="4" class="num">${esc(lbl[m.cur])}</th></tr>
      <tr><th class="num">Full KYC</th><th class="num">Not KYC</th><th class="num">Pending</th><th class="num">KYC %</th><th class="num">Full KYC</th><th class="num">Not KYC</th><th class="num">Pending</th><th class="num">KYC %</th></tr></thead><tbody>${chs.map((ch) => `<tr><td><b>${esc(ch)}</b></td>${cell(m.last, ch)}${cell(m.cur, ch)}</tr>`).join('')}</tbody></table></div></section>`;
  }
  /** Agent / TL table for one month, worst (most Not KYC) first. */
  function kycPeople(rows, ym, by) {
    const map = new Map();
    rows.forEach((r) => {
      if (r.ym !== ym) return;
      const key = by === 'tl' ? `${r.tlName}|${r.channel}` : `${r.name}|${r.tlName}|${r.channel}`;
      const o = map.get(key) || { name: by === 'tl' ? r.tlName : r.name, tl: r.tlName, ch: r.channel, agents: new Set(), rows: [] };
      o.rows.push(r); o.agents.add(r.name); map.set(key, o);
    });
    const ref = kycSum(rows, (r) => r.ym === ym).pct;
    const list = [...map.values()].map((o) => {
      const t = kycSum(o.rows, () => true), g = {};
      kGroups.forEach((k) => { g[k] = kycSum(o.rows, (r) => r.group === k); });
      return { ...o, t, g };
    }).filter((o) => o.t.issued > 0).sort((a, b) => b.t.not - a.t.not || b.t.pending - a.t.pending);
    return { list, ref };
  }
  /** v3.125.23 — Agent / TL table: saaf columns + har header par click = sort (▲/▼). Issued · KYC · Not KYC · KYC % · class-wise. */
  const KYC_COLS = [
    ['issued', 'Issued', 'Total issued tags (Full + Not + blank)'], ['full', 'KYC', 'Full KYC (TRUE)'], ['not', 'Not KYC', 'Not KYC (FALSE)'],
    ['pct', 'KYC %', 'Full ÷ (Full + Not)'], ['notpct', 'Not KYC %', 'Not ÷ (Full + Not)'],
    ['VC4', 'VC4', 'VC4 KYC % (KYC / Total)'], ['VC20', 'VC20', 'VC20 KYC % (KYC / Total)'], ['VC5+', 'VC5+', 'VC5+ KYC % (KYC / Total)']
  ];
  function kycPeopleSection(rows, m, lbl, by, icon, head) {
    const mk = (ym) => {
      const { list, ref } = kycPeople(rows, ym, by);
      const num = (v) => (v === null || v === undefined ? -1 : Number(v.toFixed ? v.toFixed(3) : v));
      const body = list.slice(0, 1000).map((o, i) => {
        const tone = kTone(o.t.pct, ref);
        const flag = o.t.total >= 5 && o.t.pct !== null && o.t.pct < ref * 0.5 ? ' <span class="kyc-flag" title="KYC % average ke aadhe se kam">⚠</span>' : '';
        const notPct = o.t.total ? (o.t.not / o.t.total) * 100 : null;
        const gc = kGroups.map((k) => `<td class="num kyc-gc" data-v="${num(o.g[k].pct)}">${o.g[k].total ? `<b class="${kTone(o.g[k].pct, ref)}">${kPct(o.g[k].pct)}</b><small>${U.fmt(o.g[k].full)} / ${U.fmt(o.g[k].total)}</small>` : '<span class="dim">—</span>'}</td>`).join('');
        const nm = o.name === 'Unknown' && o.ch === 'GV Partner' ? 'GV Partner (agent name not in EIR)' : o.name;
        return `<tr class="kyc-row" data-kyc-text="${esc(`${nm} ${o.tl} ${o.ch}`.toLowerCase())}" data-s-name="${esc(String(nm).toLowerCase())}" data-s-issued="${o.t.issued}" data-s-full="${o.t.full}" data-s-not="${o.t.not}" data-s-pct="${num(o.t.pct)}" data-s-notpct="${num(notPct)}" data-s-VC4="${num(o.g.VC4.pct)}" data-s-VC20="${num(o.g.VC20.pct)}" data-s-VC5+="${num(o.g['VC5+'].pct)}">
          <td class="num dim kyc-rn">${i + 1}</td><td class="kyc-nm"><b>${esc(nm)}</b>${flag}<small>${by === 'tl' ? `${U.fmt(o.agents.size)} agents` : esc(o.tl)} · ${o.ch === 'GV Partner' ? '🟩 GV' : '🟦 FF'}</small></td>
          <td class="num"><b>${U.fmt(o.t.issued)}</b>${o.t.pending ? `<small class="kyc-pend">blank ${U.fmt(o.t.pending)}</small>` : ''}</td><td class="num kyc-ok">${U.fmt(o.t.full)}</td><td class="num kyc-bad">${U.fmt(o.t.not)}</td>
          <td class="num kyc-pctc"><b class="${tone}">${kPct(o.t.pct)}</b>${kBar(o.t.pct, tone)}</td><td class="num kyc-bad">${kPct(notPct)}</td>${gc}</tr>`;
      }).join('');
      kycUi.csv[ym === m.cur ? 'cur' : 'last'] = kycUi.csv[ym === m.cur ? 'cur' : 'last'] || {};
      const csvRows = list.map((o) => [o.name, by === 'tl' ? o.agents.size : o.tl, o.ch, o.t.issued, o.t.full, o.t.not, o.t.pending, o.t.pct === null ? '' : o.t.pct.toFixed(1), ...kGroups.map((k) => (o.g[k].pct === null ? '' : o.g[k].pct.toFixed(1)))]);
      const slot = ym === m.cur ? 'cur' : 'last';
      kycUi.csv[slot][by] = { head: [head, by === 'tl' ? 'Agents' : 'TL', 'Channel', 'Issued', 'Full KYC', 'Not KYC', 'Pending', 'KYC %', 'VC4 %', 'VC20 %', 'VC5+ %'], rows: csvRows };
      return { body, count: list.length };
    };
    const cur = mk(m.cur), last = mk(m.last);
    const th = `<th class="num">#</th><th class="kyc-sort" data-kyc-sort="name" title="Naam se sort">${head} <i></i></th>${KYC_COLS.map(([k, l, t]) => `<th class="num kyc-sort${k === 'not' ? ' on desc' : ''}" data-kyc-sort="${k}" title="${esc(t)} · click = sort">${l} <i>${k === 'not' ? '▼' : ''}</i></th>`).join('')}`;
    const pane = (id, d) => `<div class="kyc-pane" data-kyc-pane-id="${id}"${id === kycUi.pane ? '' : ' hidden'}><div class="table-wrap kd-scroll tall"><table class="tbl compact kd-tbl kyc-ptbl"><thead><tr>${th}</tr></thead><tbody>${d.body || '<tr><td colspan="11" class="dim">No data</td></tr>'}</tbody></table></div></div>`;
    return `<section class="kd-sec kyc-people" data-kyc-by="${by}"><h4>${icon} ${esc(head)}-wise KYC <small class="dim">· header par click = sort ▲▼ · ⚠ = KYC % average ke aadhe se kam</small></h4>${pane('cur', cur)}${pane('last', last)}</section>`;
  }
  /** Header click → us column par sort (pehli baar bada→chhota, phir ulta). # dobara 1..n. */
  function kycSortTable(th) {
    const table = th.closest('table'), tb = table && table.tBodies[0]; if (!tb) return;
    const key = th.dataset.kycSort;
    const desc = th.classList.contains('on') ? !th.classList.contains('desc') : key !== 'name';
    table.querySelectorAll('th.kyc-sort').forEach((h) => { h.classList.remove('on', 'desc'); const i = h.querySelector('i'); if (i) i.textContent = ''; });
    th.classList.add('on'); if (desc) th.classList.add('desc');
    const ic = th.querySelector('i'); if (ic) ic.textContent = desc ? '▼' : '▲';
    const val = (tr) => (key === 'name' ? tr.dataset.sName || '' : Number(tr.getAttribute(`data-s-${key}`)));
    const rowsArr = [...tb.querySelectorAll('tr.kyc-row')];
    rowsArr.sort((a, b) => { const x = val(a), y = val(b); const c = key === 'name' ? String(x).localeCompare(String(y)) : x - y; return desc ? -c : c; });
    rowsArr.forEach((tr, i) => { const rn = tr.querySelector('.kyc-rn'); if (rn) rn.textContent = String(i + 1); tb.appendChild(tr); });
  }
  async function kycOpen(opts) {
    const o = opts || {}, filter = o.filter || {};
    const title = o.title || 'FASTag KYC ratio';
    const kicker = 'FASTag KYC';
    FF.app.openDrawer({ kicker, title, sub: 'EIR sheet · CUSTOMER_FULL_KYC', body: U.spinner('Calculating the KYC detail…'), wide: true, loading: true });
    try {
      // 🟩 v3.125.24 — GV agent / TL (Master Search box): GV Master tag IDs → EIR KYC; class tiles + class table.
      if (filter.gv) {
        const rows = await FF.model.loadGvKycMonthly(filter);
        const cur = U.reportYm(), m = { cur, last: U.prevMonthKey(cur) };
        const lbl = { [m.cur]: U.labelYM(m.cur, true), [m.last]: U.labelYM(m.last, true) };
        const note = `<p class="dim small kyc-note">🟩 GV: GV Master ke issued tag IDs (${filter.tl ? 'TL ID' : 'agent ID'} <b>${esc(filter.id)}</b>, last + current month) ko EIR me TAG ID se match karke CUSTOMER_FULL_KYC. Class = GV Master CCH (Settings → GV class map). GV Master issued <b>${U.fmt(rows.issued || 0)}</b> · Found in EIR <b>${U.fmt(rows.matched || 0)}</b>. KYC % = Full ÷ (Full + Not); blank = KYC empty in EIR / tag not in EIR.</p>`;
        FF.app.openDrawer({ kicker, title, sub: `GV Master × EIR · ${lbl[m.last]} vs ${lbl[m.cur]}`, body: `${kycTiles(rows, m, lbl)}${note}${kycClassSection(rows, m, lbl)}`, wide: true, replace: true });
        return;
      }
      const rows = await FF.model.loadKycPeople(filter);
      const cur = U.reportYm(), m = { cur, last: U.prevMonthKey(cur) };
      const lbl = { [m.cur]: U.labelYM(m.cur, true), [m.last]: U.labelYM(m.last, true) };
      kycUi.csv = { cur: {}, last: {} }; kycUi.pane = 'cur';
      const scopeAgent = !!filter.agent, scopeTl = !!filter.tl;
      const people = (scopeAgent ? '' : kycPeopleSection(rows, m, lbl, 'agent', '🧑‍💼', 'Agent') + (scopeTl ? '' : kycPeopleSection(rows, m, lbl, 'tl', '👥', 'TL')));
      const chips = people ? `<div class="kyc-toolbar"><span class="dim small">Agent / TL list:</span><button type="button" class="btn small kyc-chip on" data-kyc-pane="cur">${esc(lbl[m.cur])}</button><button type="button" class="btn small kyc-chip" data-kyc-pane="last">${esc(lbl[m.last])}</button><input type="search" class="kyc-q" data-kyc-q placeholder="Agent / TL search…" autocomplete="off"></div>` : '';
      const note = `<p class="dim small kyc-note">KYC % = Full KYC ÷ (Full KYC + Not KYC). <b>Pending</b> = CUSTOMER_FULL_KYC in EIR is still empty (the sheet updates later) — not counted in %. Issued = Full + Not + Pending.</p>`;
      const body = `${kycTiles(rows, m, lbl)}${note}${kycClassSection(rows, m, lbl)}${kycChannelSection(rows, m, lbl)}${chips}${people}`;
      const actions = people ? '<button class="btn small" data-kyc-csv>⬇ Excel (agent list)</button>' : '';
      FF.app.openDrawer({ kicker, title, sub: `EIR sheet · CUSTOMER_FULL_KYC · ${lbl[m.last]} vs ${lbl[m.cur]}`, body, wide: true, actions, replace: true });
    } catch (err) {
      FF.app.openDrawer({ kicker, title, body: U.errorBox(err), wide: true, replace: true });
    }
  }
  document.addEventListener('click', (e) => {
    const sth = e.target.closest && e.target.closest('th[data-kyc-sort]');
    if (sth) { e.preventDefault(); kycSortTable(sth); return; }
    const chip = e.target.closest && e.target.closest('[data-kyc-pane]');
    if (chip) {
      kycUi.pane = chip.dataset.kycPane === 'last' ? 'last' : 'cur';
      document.querySelectorAll('[data-kyc-pane]').forEach((b) => b.classList.toggle('on', b.dataset.kycPane === kycUi.pane));
      document.querySelectorAll('[data-kyc-pane-id]').forEach((p) => { p.hidden = p.dataset.kycPaneId !== kycUi.pane; });
      return;
    }
    if (e.target.closest && e.target.closest('[data-kyc-csv]')) {
      const d = kycUi.csv[kycUi.pane] && kycUi.csv[kycUi.pane].agent;
      if (d) U.downloadCsv(`kyc-agents-${kycUi.pane}-${U.stamp()}.csv`, d.head, d.rows);
    }
  });
  document.addEventListener('input', (e) => {
    const q = e.target.closest && e.target.closest('[data-kyc-q]');
    if (!q) return;
    const t = q.value.trim().toLowerCase();
    document.querySelectorAll('.kyc-row').forEach((tr) => { tr.hidden = !!t && !String(tr.dataset.kycText || '').includes(t); });
  });
  FF.kycDetail = { open: kycOpen, _tiles: kycTiles, _people: kycPeopleSection, _sort: kycSortTable };

  /** ⬇ v214 — Master Search full report: kisi bhi spec + period ki tag-level issuance rows (drawer state ko chhede bina). */
  function rawRowsFor(spec, p) { return loadRaw({ ...spec, _pre: true }, p); }
  FF.kpiDetail = { open, rawRowsFor, stockRows: (kind, spec) => loadStockSheetRows(kind, spec), RAW_HEAD, RAW_VIEW, specFrom, registerList, normYm, resetHistory, _infer: inferSpec, _rowMatchesSpec: rowMatchesSpec, _stockDetail: stockDetail, _peopleDetail: peopleDetail, _issuanceDetail: issuanceDetail, _agentDetail: agentDetail, _limits: SOFT };
})(window.FF);
