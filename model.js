/* Analytics model: aggregated views of EIR (issuance) & StockDataa (inventory) built from gviz group-by queries. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util;
  const D = FF.data;
  const lit = (value) => typeof D.lit === 'function' ? D.lit(value) : `"${String(value ?? '').replace(/["\\]/g, '')}"`;

  // Normalise a class cell: EIR has "VC4", StockDataa has "4" → both become "VC4".
  // v3.125.33 — class = TVC (VC4 / VC20 alag, remaining CCH → TVC via Settings TVC mapping).
  const normClass = (raw) => { const c = U.clean(raw).toUpperCase(); if (!c) return 'NA'; const k = /^\d+$/.test(c) ? `VC${c}` : c; return U.tvcClass ? U.tvcClass(k) : k; };
  const classGroup = (cls) => {
    const c = normClass(cls);
    if (c === 'VC4') return 'VC4';
    if (c === 'VC20') return 'VC20';
    return 'VC5+';
  };
  const channelOf = (masterId, tlName) => {
    const e = FF.config.eir || {};
    // EIR is the bank-backed issuance ledger for both channels. The configured master ID is
    // the authoritative GV discriminator; the legacy TL-name fallback is retained only for old
    // rows where that EIR cell is blank. Never infer GV from an agent name or an averaged total.
    const gvId = U.clean(e.gvMasterId || '5845036').replace(/\.0+$/, '');
    const id = U.clean(masterId).replace(/\.0+$/, '');
    const gvTl = U.clean(e.gvChannelTl || 'ApnaPayment Pvt. Ltd.').toLowerCase();
    // The configured master ID is authoritative. The TL-name rule is only a legacy bridge for
    // rows whose master-ID cell is genuinely blank; a different populated ID remains FF.
    return (gvId && id === gvId) || (!id && gvTl && U.clean(tlName).toLowerCase() === gvTl) ? 'GV Partner' : 'First Forward';
  };
  const channelName = (value) => /^gv|green/i.test(String(value || '').trim()) ? 'GV Partner' : /^ff|first/i.test(String(value || '').trim()) ? 'First Forward' : String(value || '').trim();
  const channelRows = (rows, channel) => {
    const wanted = channelName(channel);
    return (rows || []).filter((r) => !wanted || channelName(r.channel) === wanted);
  };

  /** gviz condition for rows whose VRN length falls in a "wrong" band of Settings → VRN length rules ('' when off). */
  function wrongVrnCond() {
    const rules = FF.config.vrnRules();
    const bands = rules.enabled ? rules.bands.filter((b) => b.status === 'wrong') : [];
    // length = letters + digits only: separators (space, -) may sit anywhere and are ignored.
    const pat = (b) => `[^A-Za-z0-9]*([A-Za-z0-9][^A-Za-z0-9]*){${Math.max(1, Number(b.min) || 1)},${Math.min(999, Number(b.max) || 999)}}`;
    return bands.length ? `(${bands.map((b) => `${FF.config.eir.vrn} matches '${pat(b)}'`).join(' or ')})` : '';
  }

  function whereClause(filter) {
    const e = FF.config.eir;
    const parts = [`${e.date} is not null`];
    if (filter && filter.tl) parts.push(`${e.tlName} = ${lit(filter.tl)}`);
    if (filter && filter.agent) parts.push(`(${e.agentName} = ${lit(filter.agent)} or ${e.gvName} = ${lit(filter.agent)})`);
    if (filter && filter.wrongVrn) { const w = wrongVrnCond(); if (w) parts.push(w); }
    const gvId = U.clean(e.gvMasterId || '5845036').replace(/\.0+$/, '');
    const gvTl = U.clean(e.gvChannelTl || 'ApnaPayment Pvt. Ltd.');
    const gvWhere = `(${e.masterId} = ${lit(gvId)} or (${e.masterId} is null and ${e.tlName} = ${lit(gvTl)}))`;
    if (filter && filter.channel === 'GV Partner') parts.push(gvWhere);
    if (filter && filter.channel === 'First Forward') parts.push(`not ${gvWhere}`);
    return parts.join(' and ');
  }

  /** ⚠️ Wrong VRN count (month, day 1..upToDay) — VRN length rules (Settings) on EIR column B, FF and GV both.
   *  Returns { ff:{total,by}, gv:{total,by} } or null when rules are off / no wrong band. */
  async function loadWrongVrn(ym, upToDay, opts) {
    const cond = wrongVrnCond();
    if (!cond || !/^\d{4}-\d{2}$/.test(String(ym || ''))) return null;
    const e = FF.config.eir;
    const last = Math.min(Math.max(1, Number(upToDay) || 1), U.daysInMonth(ym));
    const from = `${ym}-01`, to = `${ym}-${String(last).padStart(2, '0')}`;
    const tq = `select ${e.masterId}, ${e.tlName}, ${e.cls}, count(${e.tagId}) where ${e.date} >= date '${from}' and ${e.date} <= date '${to}' and ${cond} group by ${e.masterId}, ${e.tlName}, ${e.cls}`;
    const t = await D.query(e.sheet, tq, opts);
    const mk = () => ({ total: 0, by: { VC4: 0, VC20: 0, 'VC5+': 0 } });
    const out = { ff: mk(), gv: mk() };
    for (const r of t.rows) {
      const n = D.cellNumber(r[3]);
      if (!n) continue;
      const o = channelOf(D.cellText(r[0]), D.cellText(r[1])) === 'GV Partner' ? out.gv : out.ff;
      o.total += n;
      o.by[classGroup(D.cellText(r[2]))] += n;
    }
    return out;
  }

  // 🗄️ v3.125.1104 — Issuance archive (Mac only). The EIR sheet keeps about 95 days. Every finished month that the sheet still has
  //    whole is saved on the Mac (/api/eir-archive, never replaced by a smaller copy); a month whose first day is no longer in the
  //    sheet is taken from the archive instead, so the pages keep a year and more of issuance.
  const ARCH = { idx: null, at: 0, off: false, months: new Map(), posted: new Set(), sheetMin: '', sheetTot: null };
  const archOnMac = () => !!FF.isMac || /^(localhost|127\.0\.0\.1)$|\.ts\.net$/.test(location.hostname);
  const archPack = (r) => [r.key, r.cls, r.type, r.vrnType, r.channel, r.masterId, r.agentId, r.agentName, r.tlId, r.tlName, r.n];
  function archRow(a) {
    const key = String(a[0]), d = new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));
    return { key, d, date: d, ym: key.slice(0, 7), day: d.getDate(), cls: a[1], group: classGroup(a[1]), type: a[2] || 'ISSUANCE', vrnType: a[3] || '', channel: a[4], masterId: a[5] || '', agentId: a[6] || '', agentName: a[7] || '', tlId: a[8] || '', tlName: a[9] || '', n: Number(a[10]) || 0, archived: true };
  }
  async function withArchive(rows, filter) {
    if (ARCH.off || !archOnMac() || !FF.auth || !FF.auth.api) return rows;
    try {
      const curYm = U.ymKey(new Date());
      if (!ARCH.idx || Date.now() - ARCH.at > 10 * 60e3) { const o = await FF.auth.api('/api/eir-archive'); if (!o || !o.on) { ARCH.off = true; return rows; } ARCH.idx = o.months || {}; ARCH.at = Date.now(); }
      if (!filter) {
        const tot = {}, dayset = {}; let minKey = '';
        for (const r of rows) { tot[r.ym] = (tot[r.ym] || 0) + r.n; (dayset[r.ym] = dayset[r.ym] || new Set()).add(r.key); if (!minKey || r.key < minKey) minKey = r.key; }
        if (minKey) ARCH.sheetMin = minKey; ARCH.sheetTot = tot;
        for (const ym of Object.keys(tot)) {   // save finished months the sheet still has from their first day (in the background)
          const have = ARCH.idx[ym], tag = `${ym}|${tot[ym]}`;
          if (ym >= curYm || !minKey || minKey > `${ym}-01` || (dayset[ym] || new Set()).size < U.daysInMonth(ym) - 4 || (have && have.total >= tot[ym]) || ARCH.posted.has(tag)) continue;   // only a month the sheet has day by day
          ARCH.posted.add(tag);
          const pack = rows.filter((r) => r.ym === ym).map(archPack);
          FF.auth.api('/api/eir-archive', 'POST', { ym, rows: pack }).then((o) => { if (o && o.saved) { ARCH.idx[ym] = { total: o.kept, rows: pack.length, at: Date.now() }; ARCH.months.delete(ym); } }).catch(() => ARCH.posted.delete(tag));
        }
      }
      if (!ARCH.sheetTot) return rows;
      const use = Object.keys(ARCH.idx).filter((ym) => ym < curYm && ARCH.idx[ym].total > (ARCH.sheetTot[ym] || 0)).sort().slice(-24);   // v3.125.1116 — where the archive has more of a month than the sheet
      if (!use.length) return rows;
      const keep = rows.filter((r) => !use.includes(r.ym)), add = [];
      for (const ym of use) {
        let list = ARCH.months.get(ym);
        if (!list) { const o = await FF.auth.api(`/api/eir-archive?ym=${ym}`); list = ((o && o.rows) || []).map(archRow); ARCH.months.set(ym, list); }
        for (const r of list) {
          if (filter && filter.tl && r.tlName !== filter.tl) continue;
          if (filter && filter.agent && r.agentName !== filter.agent) continue;
          if (filter && filter.channel && r.channel !== filter.channel) continue;
          add.push({ ...r });
        }
      }
      return add.length ? add.concat(keep) : rows;
    } catch { return rows; }   // the archive never breaks the pages: the sheet rows are used as they are
  }
  async function archiveStatus() { try { const o = await FF.auth.api('/api/eir-archive'); return o && o.on ? o.months || {} : null; } catch { return null; } }

  /** Daily rows: [{ key, d, ym, day, cls, group, type, vrnType, channel, n }] */
  async function loadDaily(filter, opts) {
    const e = FF.config.eir;
    // TL name bhi select karo: kuch legacy GV rows me master ID blank hai, lekin GV channel TL
    // present hai. Only master ID dekhne se woh galat First Forward totals me jud jaate the.
    const tq = `select ${e.date}, ${e.cls}, ${e.type}, ${e.vrnType}, ${e.masterId}, ${e.tlName}, count(${e.tagId}), ${e.agentId}, ${e.agentName}, ${e.gvId}, ${e.gvName}, ${e.tlId} where ${whereClause(filter)} group by ${e.date}, ${e.cls}, ${e.type}, ${e.vrnType}, ${e.masterId}, ${e.tlName}, ${e.agentId}, ${e.agentName}, ${e.gvId}, ${e.gvName}, ${e.tlId} order by ${e.date}`;
    const t = await D.query(e.sheet, tq, opts);
    const rows = [];
    for (const r of t.rows) {
      const d = D.cellDate(r[0]);
      const n = D.cellNumber(r[6]);
      if (!d || !n) continue;
      const cls = normClass(D.cellText(r[1]));
      const channel = channelOf(D.cellText(r[4]), D.cellText(r[5]));
      const ffAgentId = U.clean(D.cellText(r[7]));
      const gvAgentId = U.clean(D.cellText(r[9]));
      // GV REPORT's AGENT_ID is the GV-specific ID (EIR GV_ID / AW), not necessarily the
      // First Forward agent ID (J). Use the channel's canonical ID first so GV daily issuance
      // joins correctly to GV REPORT, stock and drawer rows even when both IDs are populated.
      const agentId = channel === 'GV Partner' ? (gvAgentId || ffAgentId) : (ffAgentId || gvAgentId);
      const agentName = U.clean(channel === 'GV Partner' ? (D.cellText(r[10]) || D.cellText(r[8])) : (D.cellText(r[8]) || D.cellText(r[10])));
      rows.push({
        key: U.dateKey(d), d, date: d, ym: U.ymKey(d), day: d.getDate(), cls, group: classGroup(cls),
        type: D.cellText(r[2]).toUpperCase() || 'ISSUANCE', vrnType: D.cellText(r[3]),
        channel, masterId: U.clean(D.cellText(r[4])), agentId, agentName, tlId: U.clean(D.cellText(r[11])), tlName: U.clean(D.cellText(r[5])), n
      });
    }
    if (filter && filter.wrongVrn) { rows.forEach((r) => { r.ruleWrong = true; }); return rows; } // wrong-VRN drilldown: EIR only
    return applyGvLiveToday(await withArchive(rows, filter));
  }

  /**
   * 🟩 GV AAJ = GV Master sheet (live) — user rule.
   * First Forward ka aaj ka issuance EIR se aata hai, lekin GV Partner ka aaj ka number GV ke apne
   * "GV Master" tab se hi liya jaata hai (EIR me GV ka aaj ka data late/partial ho sakta hai).
   * Ye *replace* hai, add nahi — isliye ek tag do baar kabhi nahi ginta.
   */
  async function applyGvLiveToday(rows) {
    const G = FF.gv;
    if (!G || typeof G.masterTodayRows !== 'function') return rows;
    if (typeof G.enabled === 'function' && G.enabled() === false) return rows;
    if (typeof G.get === 'function' && !Array.isArray(G.get('master')) && typeof G.need === 'function') {
      // GV Master background me load ho raha hai to uska intezaar (max 10s) — warna aaj ka GV
      // number ek adhoori EIR row se ban jaata.
      await Promise.race([G.need('master', { only: true }).catch(() => {}), new Promise((resolve) => setTimeout(resolve, 10000))]);
    }
    if (typeof G.get !== 'function' || !Array.isArray(G.get('master'))) return rows;
    const tk = U.dateKey(new Date());
    const live = G.masterTodayRows();
    const kept = rows.filter((r) => !(r.channel === 'GV Partner' && r.key === tk));
    for (const r of live) kept.push(r);
    // Asli EIR rows (GV Master ka aaj ka replace hone se pehle) — "sirf EIR" wale cards / drawers (Home month cards, Dashboard) inhe use karte hain.
    try { Object.defineProperty(kept, 'eirRows', { value: rows, enumerable: false }); } catch { /* frozen */ }
    return kept;
  }
  /** Daily rows sirf EIR se: GV = master ID wali rows, GV Master ka aaj ka live replace nahi. */
  const eirOnlyDaily = (daily) => (Array.isArray(daily) && Array.isArray(daily.eirRows) ? daily.eirRows : daily);

  /** Today's agent × class × tag-type totals — supports daily leaderboards and profile drill-downs. */
  async function loadAgentDailyClass(opts) {
    const e = FF.config.eir;
    const today = U.dateKey(new Date());
    const fields = [e.agentId, e.agentName, e.gvId, e.gvName, e.date, e.cls, e.type, e.vrnType, e.masterId, e.tlId, e.tlName];
    const tq = `select ${fields.join(', ')}, count(${e.tagId}) where ${e.date} = date '${today}' and ${e.tagId} is not null group by ${fields.join(', ')} order by ${e.agentName}`;
    const t = await D.query(e.sheet, tq, opts);
    const rows = [];
    for (const r of t.rows) {
      const date = D.cellDate(r[4]);
      const n = D.cellNumber(r[11]);
      if (!date || !n) continue;
      const ffAgentId = U.clean(D.cellText(r[0]));
      const ffAgentName = U.clean(D.cellText(r[1]));
      const gvId = U.clean(D.cellText(r[2]));
      const gvName = U.clean(D.cellText(r[3]));
      const tlId = U.clean(D.cellText(r[9]));
      const rawTlName = U.clean(D.cellText(r[10]));
      const masterId = U.clean(D.cellText(r[8]));
      const channel = channelOf(masterId, rawTlName);
      const agentId = channel === 'GV Partner' ? (gvId || ffAgentId) : (ffAgentId || gvId);
      const name = channel === 'GV Partner' ? (gvName || ffAgentName || agentId) : (ffAgentName || gvName || agentId);
      if (!name) continue;
      const cls = normClass(D.cellText(r[5]));
      rows.push({
        id: agentId, agentId, name, agentName: name,
        gvId, gvName, key: `${channel}|${agentId || gvId}|${name}`,
        channel, tlId, tlName: rawTlName || (tlId ? `TL ${tlId}` : 'Direct'),
        date, dateKey: U.dateKey(date), cls, group: classGroup(cls),
        type: U.clean(D.cellText(r[6])).toUpperCase() || 'ISSUANCE',
        vrnType: U.clean(D.cellText(r[7])), n
      });
    }
    return rows;
  }

  /** Agents by month: [{ id, name, channel, tlId, tlName, gvId, gvName, ym, n }] */
  async function loadAgents(opts) {
    const e = FF.config.eir;
    const tq = `select ${e.agentId}, ${e.agentName}, ${e.gvId}, ${e.gvName}, ${e.tlId}, ${e.tlName}, ${e.masterId}, year(${e.date}), month(${e.date}), count(${e.tagId}) where ${e.date} is not null group by ${e.agentId}, ${e.agentName}, ${e.gvId}, ${e.gvName}, ${e.tlId}, ${e.tlName}, ${e.masterId}, year(${e.date}), month(${e.date})`;
    const t = await D.query(e.sheet, tq, opts);
    const rows = [];
    for (const r of t.rows) {
      const y = D.cellNumber(r[7]), m = D.cellNumber(r[8]), n = D.cellNumber(r[9]);
      if (y === null || m === null || !n) continue;
      const agentId = U.clean(D.cellText(r[0])), agentName = U.clean(D.cellText(r[1]));
      const gvId = U.clean(D.cellText(r[2])), gvName = U.clean(D.cellText(r[3]));
      const tlName = D.cellText(r[5]);
      const channel = channelOf(D.cellText(r[6]), tlName);
      const id = channel === 'GV Partner' ? (gvId || agentId) : (agentId || gvId);
      const name = channel === 'GV Partner' ? (gvName || agentName || (id ? `Agent ${id}` : 'Unknown')) : (agentName || gvName || (id ? `Agent ${id}` : 'Unknown'));
      rows.push({ id, name, key: `${channel}|${id}|${name}`, channel, tlId: D.cellText(r[4]), tlName: tlName || '—', gvId, gvName, masterId: U.clean(D.cellText(r[6])), ym: `${y}-${U.pad2(m + 1)}`, n });
    }
    return rows;
  }

  /** Tag status by month: [{ ym, status, n }] */
  async function loadStatus(opts) {
    const e = FF.config.eir;
    const tq = `select year(${e.date}), month(${e.date}), ${e.status}, count(${e.tagId}) where ${e.date} is not null group by year(${e.date}), month(${e.date}), ${e.status}`;
    const t = await D.query(e.sheet, tq, opts);
    return t.rows.map((r) => {
      const y = D.cellNumber(r[0]), m = D.cellNumber(r[1]);
      return y === null || m === null ? null : { ym: `${y}-${U.pad2(m + 1)}`, status: D.cellText(r[2]).toUpperCase() || 'UNKNOWN', n: D.cellNumber(r[3]) || 0 };
    }).filter(Boolean);
  }

  /** Stock by class × TL: [{ cls, group, tlName, n }] */
  async function loadStock(opts) {
    const s = FF.config.stock;
    const tq = `select ${s.cls}, ${s.tlName}, count(${s.tagId}) where ${s.tagId} is not null group by ${s.cls}, ${s.tlName}`;
    const t = await D.query(s.sheet, tq, opts);
    return t.rows.map((r) => {
      const cls = normClass(D.cellText(r[0]));
      return { cls, group: classGroup(cls), tlName: D.cellText(r[1]) || '—', n: D.cellNumber(r[2]) || 0 };
    });
  }

  /** Stock by agent × class: [{ agentId, agentName, tlName, cls, n }] */
  async function loadStockAgents(opts) {
    const s = FF.config.stock;
    const tq = `select ${s.agentId}, ${s.agentName}, ${s.tlName}, ${s.cls}, count(${s.tagId}) where ${s.tagId} is not null group by ${s.agentId}, ${s.agentName}, ${s.tlName}, ${s.cls}`;
    const t = await D.query(s.sheet, tq, opts);
    return t.rows.map((r) => {
      const raw = D.cellText(r[3]);
      const cls = normClass(raw);
      return { agentId: D.cellText(r[0]), agentName: D.cellText(r[1]) || '—', tlName: D.cellText(r[2]) || '—', cls, group: classGroup(cls), n: D.cellNumber(r[4]) || 0 };
    });
  }

  /** Agent × TL × month × class group: [{ id, name, tlName, channel, ym, group, type, n }] — powers
      the VC4 / VC20 / VC5+ last-vs-current comparison for any agent or TL without extra queries.
      vrnType bhi group-by me hai taaki FASTag Champions per-agent Chassis / Wrong-VRN counts
      bina extra query ke ban sakein. */
  async function loadAgentClassMonthly(opts) {
    const e = FF.config.eir;
    const tq = `select ${e.agentName}, ${e.gvName}, ${e.tlName}, ${e.masterId}, year(${e.date}), month(${e.date}), ${e.cls}, ${e.type}, ${e.vrnType}, count(${e.tagId}) where ${e.date} is not null group by ${e.agentName}, ${e.gvName}, ${e.tlName}, ${e.masterId}, year(${e.date}), month(${e.date}), ${e.cls}, ${e.type}, ${e.vrnType}`;
    const t = await D.query(e.sheet, tq, opts);
    const rows = [];
    for (const r of t.rows) {
      const y = D.cellNumber(r[4]), m = D.cellNumber(r[5]), n = D.cellNumber(r[9]);
      if (y === null || m === null || !n) continue;
      const agentName = U.clean(D.cellText(r[0])), gvName = U.clean(D.cellText(r[1])), tlName = U.clean(D.cellText(r[2])) || '—';
      const cls = normClass(D.cellText(r[6]));
      const channel = channelOf(D.cellText(r[3]), tlName);
      const name = channel === 'GV Partner' ? (gvName || agentName || 'Unknown') : (agentName || gvName || 'Unknown');
      rows.push({ name, gvName, agentName, tlName, channel, ym: `${y}-${U.pad2(m + 1)}`, cls, group: classGroup(cls), type: D.cellText(r[7]).toUpperCase() || 'ISSUANCE', vrnType: D.cellText(r[8]), n });
    }
    return rows;
  }

  /**
   * Exact custom-range people rows. Grouping by date keeps active-day counts accurate while Google
   * does the heavy aggregation (the browser never downloads raw EIR rows).
   * [{ id, name, tlName, channel, key, cls, group, type, dateKey, n }]
   */
  async function loadRangePeople(from, to, opts) {
    const iso = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
    const start = iso(from), end = iso(to);
    if (!start || !end || start > end) throw new Error('The date range is not valid.');
    const e = FF.config.eir;
    const tq = `select ${e.agentId}, ${e.agentName}, ${e.gvId}, ${e.gvName}, ${e.tlId}, ${e.tlName}, ${e.masterId}, ${e.date}, ${e.cls}, ${e.type}, count(${e.tagId}) where ${e.date} >= date '${start}' and ${e.date} <= date '${end}' and ${e.tagId} is not null group by ${e.agentId}, ${e.agentName}, ${e.gvId}, ${e.gvName}, ${e.tlId}, ${e.tlName}, ${e.masterId}, ${e.date}, ${e.cls}, ${e.type}`;
    const t = await D.query(e.sheet, tq, opts);
    const rows = [];
    for (const r of t.rows) {
      const d = D.cellDate(r[7]);
      const n = D.cellNumber(r[10]);
      if (!d || !n) continue;
      const agentId = D.cellText(r[0]), agentName = U.clean(D.cellText(r[1]));
      const gvId = D.cellText(r[2]), gvName = U.clean(D.cellText(r[3]));
      const tlName = U.clean(D.cellText(r[5])) || 'Direct';
      const channel = channelOf(D.cellText(r[6]), tlName);
      const id = channel === 'GV Partner' ? (gvId || agentId) : (agentId || gvId);
      const name = channel === 'GV Partner' ? (gvName || agentName || id) : (agentName || gvName || id);
      if (!name) continue;
      const cls = normClass(D.cellText(r[8]));
      rows.push({ id, name, tlId: D.cellText(r[4]), tlName, channel, key: `${channel}|${id || name}`, cls, group: classGroup(cls), type: D.cellText(r[9]).toUpperCase() || 'ISSUANCE', dateKey: U.dateKey(d), n });
    }
    return rows;
  }

  /**
   * Optional unified stock-movement ledger (First Forward spreadsheet).
   * Expected columns are configurable: Date, Channel, Type, Quantity, Class, From, To, Reference, Note.
   * Returns signed stock impact without guessing unknown movement types.
   */
  async function loadStockMovements(from, to, opts) {
    const m = FF.config.stockMovement || {};
    if (m.enabled !== true) return { configured: false, rows: [], invalid: [] };
    const iso = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
    const start = iso(from), end = iso(to);
    if (!start || !end || start > end) throw new Error('The movement date range is not valid.');
    const required = ['date', 'channel', 'type', 'quantity'];
    if (!m.sheet || required.some((key) => !/^[A-Z]{1,3}$/i.test(String(m[key] || '')))) throw new Error('The stock movement ledger mapping is incomplete.');
    const selected = [['date', m.date], ['channel', m.channel], ['type', m.type], ['quantity', m.quantity], ['cls', m.cls], ['from', m.from], ['to', m.to], ['reference', m.reference], ['note', m.note]]
      .map(([key, col]) => [key, String(col || '').trim().toUpperCase()]).filter(([, col]) => col);
    const index = Object.fromEntries(selected.map(([key], i) => [key, i]));
    const select = selected.map(([, col]) => col).join(', ');
    const tq = `select ${select} where ${m.date} >= date '${start}' and ${m.date} <= date '${end}' and ${m.quantity} is not null order by ${m.date}`;
    const t = await D.query(m.sheet, tq, opts);
    const normalizeChannel = (value) => {
      const x = U.clean(value).toUpperCase();
      if (/\bGV\b|GV PARTNER/.test(x)) return 'GV Partner';
      if (/\bFF\b|FIRST FORWARD/.test(x)) return 'First Forward';
      return '';
    };
    const signedImpact = (type, quantity) => {
      const x = U.clean(type).toUpperCase().replace(/[_-]+/g, ' '), q = Number(quantity);
      if (!Number.isFinite(q) || q === 0) return null;
      if (/TRANSFER\s*IN|^IN$|INWARD|RECEIPT|RECEIVED|RESTOCK|RETURN\s*IN/.test(x)) return Math.abs(q);
      if (/TRANSFER\s*OUT|^OUT$|OUTWARD|DAMAGE|DAMAGED|LOSS|LOST|WRITE\s*OFF|RETURN\s*OUT/.test(x)) return -Math.abs(q);
      if (/^TRANSFER$|INTERNAL\s*TRANSFER/.test(x)) return 0;
      if (/ADJUST/.test(x)) return q;
      return null;
    };
    const rows = [], invalid = [];
    t.rows.forEach((r, rowIndex) => {
      const at = (key) => index[key] === undefined ? null : r[index[key]];
      const date = D.cellDate(at('date')), channel = normalizeChannel(D.cellText(at('channel'))), type = D.cellText(at('type')), quantity = D.cellNumber(at('quantity'));
      const impact = signedImpact(type, quantity);
      const row = { date, dateKey: date ? U.dateKey(date) : '', channel, type, quantity: Number(quantity) || 0, impact,
        cls: D.cellText(at('cls')) || 'NA', from: D.cellText(at('from')), to: D.cellText(at('to')), reference: D.cellText(at('reference')), note: D.cellText(at('note')), row: rowIndex + 2 };
      if (!date || !channel || impact === null) invalid.push(row); else rows.push(row);
    });
    return { configured: true, rows, invalid, source: m.sheet };
  }

  /** Raw StockDataa rows for one agent / TL / class (used for Excel export). Returns { header, rows } */
  async function loadStockRows(filter, opts) {
    const s = FF.config.stock;
    const parts = [`${s.tagId} is not null`];
    if (filter.agent) parts.push(`${s.agentName} = ${lit(filter.agent)}`);
    if (filter.agentId) parts.push(`${s.agentId} = ${lit(filter.agentId)}`);
    if (filter.tl) parts.push(`${s.tlName} = ${lit(filter.tl)}`);
    if (filter.cls) parts.push(`${s.cls} = ${lit(String(filter.cls).replace(/^VC/i, ''))}`);
    const tq = `select * where ${parts.join(' and ')}${filter.limit ? ` limit ${filter.limit}` : ''}`;
    const t = await D.query(s.sheet, tq, opts);
    // Friendly names for known StockDataa columns — ABSOLUTE sheet column letter (config ke
    // id/name/tagId/… letters) se map hote hain, taaki manual range (A5:M, B2:N …) badalne par bhi
    // Excel header column ka sahi naam rakhe.
    const friendly = {};
    [['id', 'ID'], ['name', 'Name'], ['tagId', 'Tag ID'], ['barcode', 'Barcode'], ['cls', 'Class'], ['tagType', 'Tag Type'], ['bcAllocatedAt', 'BC Allocated At'], ['agentId', 'Agent ID'], ['agentName', 'Agent Name'], ['agentAllocatedAt', 'Agent Allocated At'], ['tlName', 'TL Name']].forEach(([k, label]) => {
      const L = String(s[k] || '').trim().toUpperCase(); if (L) friendly[L] = label;
    });
    // Manual range ka start column (Settings → sheets & tabs) — returned columns isi se absolute hote hain.
    const tab = (FF.config.sheetByName && FF.config.sheetByName(s.sheet)) || null;
    const rangeStr = String((tab && tab.range) || '').toUpperCase();
    const mRange = rangeStr.match(/^([A-Z]+)\d*/);
    const startLetter = (mRange ? mRange[1] : String((tab && tab.startCol) || 'A')).toUpperCase() || 'A';
    const startIdx = Math.max(0, U.colIndex(startLetter));
    const labels = t.cols.map((c) => U.clean(c.label));
    const isLetterLabel = (v) => /^[A-Z]{1,3}$/.test(String(v || '').trim().toUpperCase());
    const looksLikeData = (v) => {
      const x = String(v || '');
      if (!x) return false;
      if (/^-?\d+(\.\d+)?$/.test(x)) return true;                 // pure number (id, count)
      if (/\d{3,}/.test(x)) return true;                          // tag / agent IDs, serials, dates
      if (/^Date\(/.test(x)) return true;                         // gviz Date(…) cell
      return /\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/.test(x);         // 12/05/2026 style date
    };
    const parsedHeader = Number(t.headers || 0) > 0;
    const dataCols = labels.filter((v) => v && !isLetterLabel(v) && looksLikeData(v)).length;
    // Bug fix: manual range header row se shuru na ho to gviz pehle DATA row ko hi header bana
    // deta hai — Excel (Summary + StockDataa rows) me "header" row me IDs aur naam aa jaate the.
    // Pehchano: header agar data jaisa dikhe to config se banao aur khedi gayi data row wapas jodo.
    const bogusHeader = parsedHeader && dataCols > 0 && (dataCols >= 2 || dataCols / Math.max(1, labels.length) >= 0.15);
    let rows = D.textRows(t);
    let header;
    if (parsedHeader && !bogusHeader) {
      header = labels.map((l, i) => {
        const abs = U.colLetter(startIdx + i);
        // Letter label (koi header parse nahi hua) → config ka naam; real header text hi asli header.
        if (l && isLetterLabel(l)) return friendly[abs] || abs;
        return l || friendly[abs] || abs;
      });
    } else {
      header = t.cols.map((c, i) => {
        const abs = U.colLetter(startIdx + i);
        const lbl = labels[i];
        // Data row header ban chuki ho ya letter labels hon → config ke naam (absolute column se).
        if (bogusHeader || (lbl && isLetterLabel(lbl))) return friendly[abs] || abs;
        return friendly[abs] || lbl || abs;
      });
      // gviz ne header banai hui data row Excel me row-1 thi, rows me nahi aayi — wapas jodo taaki
      // ek bhi StockDataa row export se drop na ho.
      if (bogusHeader) rows = [labels.map((l) => l || ''), ...rows];
    }
    return { header, rows, cols: t.cols };
  }

  /** Stock per agent × tag type × class (for the agent pivot). */
  async function loadStockAgentTypes(opts) {
    const s = FF.config.stock;
    const tq = `select ${s.agentId}, ${s.agentName}, ${s.tlName}, ${s.cls}, ${s.tagType}, count(${s.tagId}) where ${s.tagId} is not null group by ${s.agentId}, ${s.agentName}, ${s.tlName}, ${s.cls}, ${s.tagType}`;
    const t = await D.query(s.sheet, tq, opts);
    return t.rows.map((r) => {
      const raw = D.cellText(r[3]);
      const cls = normClass(raw);
      return { agentId: D.cellText(r[0]), agentName: D.cellText(r[1]) || '—', tlName: D.cellText(r[2]) || '—', cls, group: classGroup(cls), tagType: D.cellText(r[4]) || '—', n: D.cellNumber(r[5]) || 0 };
    });
  }

  /**
   * 🧓 Aged stock — kitna stock kitne din old (bcAllocatedAt se). Buckets: 0-15 / 16-30 / 31-60 / 60+.
   * Fail-safe: sheet/date parse fail ho to { error } return — card dim note dikhata hai.
   */
  async function loadStockAging(opts) {
    const s = FF.config.stock;
    const bc = String(s.bcAllocatedAt || '').trim().toUpperCase();
    if (!bc || !s.tagId) return { error: 'BC Allocated At column not set (Settings → Sheets & tabs)' };
    const tq = `select ${s.tagId}, ${bc} where ${s.tagId} is not null`;
    const t = await D.query(s.sheet, tq, opts);
    const rows = D.textRows(t);
    const parseDay = (v) => {
      const x = String(v || '');
      let m = x.match(/Date\((\d{4}),(\d{1,2}),(\d{1,2})/);
      if (m) return Date.UTC(+m[1], +m[2], +m[3]);
      m = x.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3]);
      m = x.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/); // dd/MM/yyyy (IST sheet format)
      if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return Date.UTC(y, +m[2] - 1, +m[1]); }
      return 0;
    };
    const now = Date.now();
    const b = { '0-15': 0, '16-30': 0, '31-60': 0, '60+': 0 };
    let unknown = 0, total = 0, oldest = 0;
    for (const r of rows) {
      total++;
      const day = parseDay(r[1]);
      if (!day) { unknown++; continue; }
      const age = Math.floor((now - day) / 86400e3);
      if (age > oldest) oldest = age;
      if (age <= 15) b['0-15']++;
      else if (age <= 30) b['16-30']++;
      else if (age <= 60) b['31-60']++;
      else b['60+']++;
    }
    return { buckets: b, unknown, total, oldest };
  }

  // ---- derived helpers ---------------------------------------------------------
  function months(daily) { return U.uniq((daily || []).map((r) => r.ym)).sort(); }
  function latestDate(daily) { return (daily || []).reduce((acc, r) => (!acc || r.d > acc ? r.d : acc), null); }

  /** Per-day totals for a month: { days:[1..N], labels, totals[], byGroup:{...} } */
  function dailySeries(daily, ym, dimFn) {
    const n = U.daysInMonth(ym);
    const totals = new Array(n).fill(0);
    const dims = new Map();
    for (const r of daily) {
      if (r.ym !== ym) continue;
      totals[r.day - 1] += r.n;
      if (dimFn) {
        const k = dimFn(r);
        if (!dims.has(k)) dims.set(k, new Array(n).fill(0));
        dims.get(k)[r.day - 1] += r.n;
      }
    }
    const { y, m } = U.ymParts(ym);
    const days = Array.from({ length: n }, (_, i) => i + 1);
    return { ym, days, labels: days.map(String), dates: days.map((d) => new Date(y, m - 1, d)), totals, dims };
  }

  /** Summary for one month. `channelOnly` = 'First Forward' | 'GV Partner' → sirf us channel ke rows
      (EIR me GV master ID 5845036 wali rows) count hote hain — combined totals me double count nahi. */
  // v3.125.1033 — Home asks for the same month 8–10 times per paint; a big list that has not changed is added up once.
  const sumMemo = new WeakMap();
  function summary(daily, ym, upToDay, channelOnly) {
    if (!Array.isArray(daily) || daily.length < 2000) return summaryBuild(daily, ym, upToDay, channelOnly);
    let day = ''; try { day = typeof U.channelBasis === 'function' ? U.channelBasis(channelOnly || 'ff', { force: true }).days : ''; } catch { /* optional */ }
    const k = [ym, upToDay || 0, channelOnly || '', daily.length, day, U.reportYm ? U.reportYm() : ''].join('|');
    let m = sumMemo.get(daily); if (!m) sumMemo.set(daily, m = new Map());
    let s = m.get(k); if (!s) { if (m.size > 24) m.clear(); m.set(k, s = summaryBuild(daily, ym, upToDay, channelOnly)); }
    return { ...s, days: new Set(s.days), replacementBy: { ...s.replacementBy }, chassisBy: { ...s.chassisBy }, wrongVrnBy: { ...s.wrongVrnBy } };
  }
  function summaryBuild(daily, ym, upToDay, channelOnly) {
    const s = { ym, total: 0, vc4: 0, vc20: 0, vc5p: 0, comm: 0, issuance: 0, replacement: 0, chassis: 0, wrongVrn: 0, replacementBy: { VC4: 0, VC20: 0, 'VC5+': 0 }, chassisBy: { VC4: 0, VC20: 0, 'VC5+': 0 }, wrongVrnBy: { VC4: 0, VC20: 0, 'VC5+': 0 }, ff: 0, gv: 0, days: new Set(), lastDay: 0, channelOnly: channelOnly || '' };
    for (const r of daily) {
      if (r.ym !== ym) continue;
      if (upToDay && r.day > upToDay) continue;
      if (channelOnly && r.channel !== channelOnly) continue;
      s.total += r.n;
      if (r.group === 'VC4') s.vc4 += r.n; else if (r.group === 'VC20') s.vc20 += r.n; else s.vc5p += r.n;
      const grp = r.group === 'VC4' ? 'VC4' : r.group === 'VC20' ? 'VC20' : 'VC5+';
      if (r.type === 'REPLACEMENT') { s.replacement += r.n; s.replacementBy[grp] += r.n; } else s.issuance += r.n;
      if (/chassis/i.test(r.vrnType)) { s.chassis += r.n; s.chassisBy[grp] += r.n; }
      if (/wrong/i.test(r.vrnType)) { s.wrongVrn += r.n; s.wrongVrnBy[grp] += r.n; }
      if (r.channel === 'GV Partner') s.gv += r.n; else s.ff += r.n;
      s.days.add(r.day);
      if (r.day > s.lastDay) s.lastDay = r.day;
    }
    s.comm = s.vc20 + s.vc5p;
    s.activeDays = s.days.size;
    s.avgPerDay = s.activeDays ? s.total / s.activeDays : 0;
    s.daysInMonth = U.daysInMonth(ym);
    let projectionTotal = s.total;
    let projectionDays = s.lastDay;
    try {
      const currentYm = U.reportYm();
      if (ym === currentYm && typeof U.channelBasis === 'function') {
        const basis = U.channelBasis(channelOnly || 'ff', { force: true });
        projectionDays = Math.max(1, Number(basis.days) || projectionDays || 1);
        projectionTotal = 0;
        for (const rr of daily) {
          if (rr.ym !== ym) continue;
          if (upToDay && rr.day > upToDay) continue;
          if (channelOnly && rr.channel !== channelOnly) continue;
          if (Number(rr.day) > projectionDays) continue;
          projectionTotal += Number(rr.n) || 0;
        }
      }
    } catch {}
    s.projectionDays = projectionDays;
    s.projected = projectionTotal && projectionDays
      ? Math.round((projectionTotal / projectionDays) * s.daysInMonth)
      : 0;
    return s;
  }

  function byDim(daily, ym, dimFn) {
    const map = new Map();
    for (const r of daily) { if (ym && r.ym !== ym) continue; const k = dimFn(r); map.set(k, (map.get(k) || 0) + r.n); }
    return map;
  }

  // 🪪 FASTag KYC ratio — EIR CUSTOMER_FULL_KYC (TRUE = full KYC, FALSE = not KYC), class-wise, last + current month.
  const kycOf = (v) => { const t = String(v === null || v === undefined ? '' : v).trim().toLowerCase(); return t === 'true' ? 'full' : t === 'false' ? 'not' : 'other'; };
  // Bank ne KYC flag do naam se bheja hai: CUSTOMER_FULL_KYC (purane rows) aur IS_FULL_KYC (naye rows) — pehla non-blank le.
  const kycPick = (a, b) => { const x = kycOf(a); return x !== 'other' ? x : kycOf(b); };
  const kycCols = (e) => [e.kyc || 'AK', e.kyc2].filter(Boolean);
  const kycCache = new Map();
  /** Rows: [{ ym, channel, group, kyc: 'full'|'not'|'other', n }] — sirf last + current month, filter ke saath (channel / tl / agent). */
  /** ⚡ v3.125.105 — SAARE agents / TLs ka KYC ek hi query me (month-wise group): server cache EIR badalne tak same,
   *  browser me bhi saved → kisi bhi agent / TL ka KYC box turant (pehle har search par alag EIR query). */
  let kycAllP = null, kycAllKey = '';
  function loadKycAll(opts) {
    const e = FF.config.eir, kc = kycCols(e), kycSel = kc.join(', ');
    const cur = U.reportYm(), prev = U.prevMonthKey(cur);
    const key = `${cur}|${kycSel}|${e.agentName}|${e.gvName}|${e.tlName}`;
    if (kycAllP && kycAllKey === key) return kycAllP;
    kycAllKey = key;
    const tq = `select year(${e.date}), month(${e.date}), ${e.cls}, ${kycSel}, ${e.masterId}, ${e.tlName}, ${e.agentName}, ${e.gvName}, count(${e.tagId}) where ${e.date} >= date '${prev}-01' group by year(${e.date}), month(${e.date}), ${e.cls}, ${kycSel}, ${e.masterId}, ${e.tlName}, ${e.agentName}, ${e.gvName}`;
    kycAllP = D.query(e.sheet, tq, opts).then((t) => {
      const k = kc.length, out = [];
      for (const r of t.rows) {
        const y = D.cellNumber(r[0]), mo = D.cellNumber(r[1]), n = D.cellNumber(r[7 + k]);
        if (!y || mo === null || mo === undefined || !n) continue;
        const ym = `${y}-${String(Number(mo) + 1).padStart(2, '0')}`;   // gviz month() 0-based
        if (ym !== cur && ym !== prev) continue;
        out.push({ ym, cls: D.cellText(r[2]), kyc: kycPick(D.cellText(r[3]), k > 1 ? D.cellText(r[4]) : ''), master: D.cellText(r[3 + k]), tl: D.cellText(r[4 + k]), agent: D.cellText(r[5 + k]), gvName: D.cellText(r[6 + k]), n });
      }
      return out;
    });
    kycAllP.catch(() => { kycAllP = null; });
    return kycAllP;
  }
  async function loadKycMonthly(filter, opts) {
    const e = FF.config.eir, kc = kycCols(e), kycSel = kc.join(', ');
    const cur = U.reportYm(), prev = U.prevMonthKey(cur);
    const key = `${cur}|${kycSel}|${JSON.stringify(filter || {})}`;
    const hit = kycCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.rows;
    // sirf agent / TL filter (koi channel / wrongVrn nahi) → saare-agents wale data se filter (turant)
    const f = filter || {};
    if ((f.agent || f.tl) && !f.channel && !f.wrongVrn && Object.keys(f).every((x) => ['agent', 'tl'].includes(x))) {
      try {
        const all = await loadKycAll(opts);
        const agg = new Map();
        for (const r of all) {
          if (f.tl && r.tl !== f.tl) continue;
          if (f.agent && r.agent !== f.agent && r.gvName !== f.agent) continue;
          const channel = channelOf(r.master, r.tl), group = classGroup(r.cls);
          const gk = `${r.ym}|${channel}|${group}|${r.kyc}`;
          const o = agg.get(gk) || { ym: r.ym, channel, group, kyc: r.kyc, n: 0 };
          o.n += r.n; agg.set(gk, o);
        }
        const rows = [...agg.values()];
        kycCache.set(key, { at: Date.now(), rows });
        return rows;
      } catch { /* bada query fail → old per-agent query */ }
    }
    const where = `${whereClause(filter)} and ${e.date} >= date '${prev}-01'`;
    const tq = `select ${e.date}, ${e.cls}, ${kycSel}, ${e.masterId}, ${e.tlName}, count(${e.tagId}) where ${where} group by ${e.date}, ${e.cls}, ${kycSel}, ${e.masterId}, ${e.tlName}`;
    const t = await D.query(e.sheet, tq, opts);
    const k = kc.length;   // KYC columns ki ginti (1 ya 2): r[2..1+k]
    const agg = new Map();
    for (const r of t.rows) {
      const d = D.cellDate(r[0]); const n = D.cellNumber(r[4 + k]);
      if (!d || !n) continue;
      const ym = U.ymKey(d);
      if (ym !== cur && ym !== prev) continue;
      const channel = channelOf(D.cellText(r[2 + k]), D.cellText(r[3 + k]));
      const group = classGroup(D.cellText(r[1]));
      const kyc = kycPick(D.cellText(r[2]), k > 1 ? D.cellText(r[3]) : '');
      const gk = `${ym}|${channel}|${group}|${kyc}`;
      const o = agg.get(gk) || { ym, channel, group, kyc, n: 0 };
      o.n += n; agg.set(gk, o);
    }
    const rows = [...agg.values()];
    kycCache.set(key, { at: Date.now(), rows });
    return rows;
  }
  /** 🟩 v3.125.17 — GV agent / TL ka KYC ratio. GV ke tags EIR me GV agent ke naam se nahi hote, isliye:
   *  GV Master (agent ID = A, ya TL ID = C / R) se last + current month ke issued TAG IDs → EIR me wahi TAG ID dhoondh kar
   *  CUSTOMER_FULL_KYC (kyc / kyc2) status. Month + class GV Master ka. Rows loadKycMonthly jaise: [{ ym, channel, group, kyc, n }]. */
  const gvKycCache = new Map();
  async function loadGvKycMonthly(f, opts) {
    const g = (FF.config.gv && FF.config.gv.master) || {}, e = FF.config.eir, kc = kycCols(e);
    const cur = U.reportYm(), prev = U.prevMonthKey(cur);
    const id = String((f && f.id) || '').trim().replace(/'/g, '');
    if (!id) return [];
    const key = `${cur}|${kc.join(',')}|${f.tl ? 'tl' : 'agent'}|${id}|${FF.config.gvClassMapVersion ? FF.config.gvClassMapVersion() : ''}`;
    const hit = gvKycCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.rows;
    const who = f.tl ? [g.tlId, g.gvTlId].filter(Boolean).map((c) => `${c} = '${id}'`).join(' or ') : `${g.uniqueId} = '${id}'`;
    // Class wahi jo remaining GV boxes (Issued this month etc.) me: CCH (G) + Settings → GV class map, fallback VEHICLE_CLASS (F).
    const cchCol = g.cch || g.vClass, vcCol = g.vClass || g.cch;
    const gvGroup = (cch, vc) => (FF.gv && FF.gv.configuredGroup ? FF.gv.configuredGroup(cch, vc || cch) : classGroup(vc || cch));
    const q = { ...(opts || {}), priority: true, timeoutMs: 60000 };
    const t = await D.query(g.tab || 'GV Master', `select ${g.tagId}, ${g.date}, ${cchCol}, ${vcCol} where (${who}) and ${g.date} >= date '${prev}-01'`, q);
    const tags = new Map();   // TAG_ID → { ym, group }
    for (const r of t.rows || []) {
      const tag = U.clean(D.identifierText ? D.identifierText(r[0]) : D.cellText(r[0])).toUpperCase();
      const d = D.cellDate(r[1]);
      if (!tag || !d) continue;
      const ym = U.ymKey(d);
      if (ym !== cur && ym !== prev) continue;
      tags.set(tag, { ym, group: gvGroup(D.cellText(r[2]), D.cellText(r[3])) });
    }
    const kycOfTag = new Map();
    const ids = [...tags.keys()].filter((x) => /^[A-Z0-9]+$/.test(x));
    const CHUNK = 150, chunks = [];
    for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK));
    const sel = [e.tagId, ...kc].join(', ');
    let next = 0;
    const worker = async () => {
      while (next < chunks.length) {
        const list = chunks[next++];
        const res = await D.query(e.sheet, `select ${sel} where upper(${e.tagId}) matches '(${list.join('|')})'`, q);
        for (const r of res.rows || []) {
          const tag = U.clean(D.identifierText ? D.identifierText(r[0]) : D.cellText(r[0])).toUpperCase();
          const k = kycPick(D.cellText(r[1]), kc.length > 1 ? D.cellText(r[2]) : '');
          if (tag && (!kycOfTag.has(tag) || kycOfTag.get(tag) === 'other')) kycOfTag.set(tag, k);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, chunks.length) }, worker));
    const agg = new Map();
    tags.forEach((v, tag) => {
      const kyc = kycOfTag.get(tag) || 'other';
      const gk = `${v.ym}|${v.group}|${kyc}`;
      const o = agg.get(gk) || { ym: v.ym, channel: 'GV Partner', group: v.group, kyc, n: 0 };
      o.n++; agg.set(gk, o);
    });
    const rows = [...agg.values()];
    rows.matched = kycOfTag.size; rows.issued = tags.size;
    gvKycCache.set(key, { at: Date.now(), rows });
    return rows;
  }
  /** 🪪 v3.125.22 — Class-wise KYC table (VC4 · VC20 · VC5+ — monthly overall nahi): har class ke liye last + current month
   *  me Total (KYC checked = Full + Not) · KYC (Full) · %. Home card aur Master Search box dono yahi use karte hain. */
  function kycClassHtml(rows, cur, last) {
    const esc = U.esc, fmt = U.fmt;
    const pick = (ym, g) => (r) => r.ym === ym && r.group === g;
    const cell = (x) => (x.total || x.pending
      ? `<b class="kyc-pct">${x.pct === null ? '—' : `${x.pct.toFixed(1)}%`}</b><small class="kyc-cnt">KYC <b>${fmt(x.full)}</b> / ${fmt(x.total)}${x.pending ? ` <i title="KYC is still empty in EIR">+${fmt(x.pending)} blank</i>` : ''}</small>`
      : '<span class="dim">—</span>');
    const head = `<div class="kyc-trow kyc-thead"><span>Class</span><span>${esc(U.labelYM(last, true))}</span><span>${esc(U.labelYM(cur, true))}</span></div>`;
    const body = ['VC4', 'VC20', 'VC5+'].map((g) => `<div class="kyc-trow" data-kyc-group="${g}"><span class="kyc-vlbl">${g}</span><span class="kyc-tc">${cell(kycRatio(rows, pick(last, g)))}</span><span class="kyc-tc">${cell(kycRatio(rows, pick(cur, g)))}</span></div>`).join('');
    return `<div class="kyc-table">${head}${body}</div>`;
  }
  /** 🎯 v3.125.27 — GV "Expected Today" forecast (GV Master tag-level history, time column ke saath).
   *  1) Base  = weekday index (pichhle 8 hafte) × level (pichhle 14 din, weekday-adjusted, min/max trim)
   *  2) Intraday: pichhle 21 din me "is waqt tak" din ka kitna hissa issue ho chuka tha (same weekday ko double weight) →
   *     aaj ab tak ÷ wo hissa. "Is waqt" = sheet ki aaj ki AAKHRI row ka time (sheet 1-2 ghante peeche chalti hai).
   *  3) Blend: subah base, din badhne ke saath intraday (w = hissa^0.8); kabhi "ab tak" se kam nahi.
   *  4) Backtest: pichhle 14 din par yahi model (sirf us din se pehle ka data) same waqt par → avg error = accuracy.
   *  rows: [{ key:'YYYY-MM-DD', mins: 0..1439 | null }]  →  { expected, base, intraday, frac, soFar, cutoffMins, accuracy, low, high, days } */
  function gvDayForecast(rows, todayKey, opts) {
    const o = opts || {};
    const byDay = new Map();
    for (const r of rows || []) {
      if (!r || !r.key) continue;
      const d = byDay.get(r.key) || { n: 0, mins: [] };
      d.n++; if (Number.isFinite(r.mins)) d.mins.push(r.mins);
      byDay.set(r.key, d);
    }
    byDay.forEach((d) => d.mins.sort((a, b) => a - b));
    const wdOf = (k) => new Date(`${k}T00:00:00Z`).getUTCDay();
    const today = byDay.get(todayKey) || { n: 0, mins: [] };
    const soFar = Math.max(today.n, Number(o.liveTotal) || 0);
    let cutoff = Number.isFinite(o.cutoffMins) ? o.cutoffMins : (today.mins.length ? today.mins[today.mins.length - 1] : null);
    const countUpTo = (mins, c) => { let lo = 0, hi = mins.length; while (lo < hi) { const m = (lo + hi) >> 1; if (mins[m] <= c) lo = m + 1; else hi = m; } return lo; };
    const run = (before, cut, haveSoFar) => {
      const past = [...byDay.keys()].filter((k) => k < before).sort().slice(-56).filter((k) => byDay.get(k).n > 0);
      if (past.length < 7) return null;
      const all = past.map((k) => byDay.get(k).n), mean = all.reduce((a, b) => a + b, 0) / all.length;
      const wdSum = new Array(7).fill(0), wdCnt = new Array(7).fill(0);
      past.forEach((k) => { const w = wdOf(k); wdSum[w] += byDay.get(k).n; wdCnt[w]++; });
      const idx = wdSum.map((v, w) => (wdCnt[w] ? (v / wdCnt[w]) / mean : 1));
      const lastDs = past.slice(-14).map((k) => byDay.get(k).n / Math.max(0.2, idx[wdOf(k)])).sort((a, b) => a - b);
      const trimmed = lastDs.length > 4 ? lastDs.slice(1, -1) : lastDs;
      const level = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
      const twd = wdOf(before);
      const base = level * idx[twd];
      let frac = null;
      if (cut !== null && cut !== undefined) {
        let fw = 0, fs = 0;
        past.slice(-21).forEach((k) => {
          const d = byDay.get(k); if (!d.mins.length) return;
          const w = wdOf(k) === twd ? 2 : 1;
          fs += w * (countUpTo(d.mins, cut) / d.mins.length); fw += w;
        });
        frac = fw ? fs / fw : null;
      }
      let intraday = null, expected = base;
      if (frac !== null && frac >= 0.03 && haveSoFar > 0) {
        intraday = haveSoFar / frac;
        const cond = haveSoFar + base * (1 - frac);
        const w = Math.min(1, Math.pow(frac, 0.8));
        expected = w * intraday + (1 - w) * cond;
      } else if (frac !== null && haveSoFar > 0) expected = haveSoFar + base * (1 - frac);
      expected = Math.max(haveSoFar, expected);
      return { expected: Math.round(expected), base: Math.round(base), intraday: intraday === null ? null : Math.round(intraday), frac, idx: idx[twd] };
    };
    const now = run(todayKey, cutoff, soFar);
    if (!now) return null;
    // Backtest — pichhle 14 poore din, aaj jaise waqt (cutoff) par.
    const errs = [];
    [...byDay.keys()].filter((k) => k < todayKey).sort().slice(-14).forEach((k) => {
      const d = byDay.get(k); if (!d || d.n < 5) return;
      const have = cutoff === null ? 0 : (d.mins.length ? Math.round(countUpTo(d.mins, cutoff) * (d.n / d.mins.length)) : 0);
      const f = run(k, cutoff, have);
      if (f) errs.push(Math.abs(f.expected - d.n) / d.n);
    });
    const mape = errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : null;
    const band = mape === null ? null : Math.round(now.expected * mape);
    return { ...now, soFar, cutoffMins: cutoff, accuracy: mape === null ? null : Math.max(0, 100 - mape * 100), low: band === null ? null : Math.max(soFar, now.expected - band), high: band === null ? null : now.expected + band, days: errs.length };
  }
  /** 🎯 v3.125.1138 — how right the forecast was: for each of the last `days` full days, what it would have said at the given times
   *  (only the data from before that day, plus that day's tags up to that time) against the day's real total.
   *  → { days: [{ key, actual, at: [{ cut, expected, err }] }], cuts, avg: [accuracy % per cut], within10: [days within ±10% per cut] } */
  function gvForecastCheck(rows, todayKey, opts) {
    const o = opts || {}, cuts = o.cuts || [0, 720, 960], want = o.days || 30;
    const all = (rows || []).filter((r) => r && r.key), count = new Map();
    for (const r of all) count.set(r.key, (count.get(r.key) || 0) + 1);
    const keys = [...count.keys()].filter((k) => k < todayKey && count.get(k) >= 5).sort().slice(-want);
    const out = [];
    for (const k of keys) {
      const actual = count.get(k), at = [];
      for (const cut of cuts) {
        const part = all.filter((r) => r.key < k || (r.key === k && Number.isFinite(r.mins) && r.mins <= cut));
        const f = gvDayForecast(part, k, { cutoffMins: cut });
        at.push(f ? { cut, expected: f.expected, soFar: f.soFar, err: (f.expected - actual) / actual } : { cut, expected: null, err: null });
      }
      out.push({ key: k, actual, at });
    }
    const avg = cuts.map((_, i) => { const e = out.map((d) => d.at[i].err).filter((x) => x !== null); return e.length ? Math.max(0, 100 - (e.reduce((a, b) => a + Math.abs(b), 0) / e.length) * 100) : null; });
    const within10 = cuts.map((_, i) => out.filter((d) => d.at[i].err !== null && Math.abs(d.at[i].err) <= 0.1).length);
    return { days: out, cuts, avg, within10 };
  }
  /** "18:28:20" / "6:28 PM" → minutes of day. */
  function timeToMins(t) {
    const m = String(t || '').match(/(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp][Mm])?/);
    if (!m) return null;
    let h = Number(m[1]) % 24; const mi = Number(m[2]);
    if (m[3]) { const pm = /p/i.test(m[3]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
    return h * 60 + mi;
  }
  /** Ratio = full ÷ (full + not). 'other' (blank/unknown) ginti me nahi. */
  function kycRatio(rows, pick = () => true) {
    let full = 0, not = 0, pending = 0;
    for (const r of rows || []) { if (!pick(r)) continue; if (r.kyc === 'full') full += r.n; else if (r.kyc === 'not') not += r.n; else pending += r.n; }
    const total = full + not;   // total = KYC-checked (TRUE + FALSE). pending = CUSTOMER_FULL_KYC khali (sheet me abhi update nahi)
    return { full, not, pending, total, issued: total + pending, pct: total ? (full / total) * 100 : null };
  }

  /** Agent-level KYC rows (click-through dashboard): [{ name, tlName, channel, ym, group, kyc, n }] — last + current month. */
  const kycPeopleCache = new Map();
  async function loadKycPeople(filter, opts) {
    const e = FF.config.eir, kc = kycCols(e), kycSel = kc.join(', ');
    const cur = U.reportYm(), prev = U.prevMonthKey(cur);
    const key = `${cur}|${kycSel}|${JSON.stringify(filter || {})}`;
    const hit = kycPeopleCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.rows;
    const where = `${whereClause(filter)} and ${e.date} >= date '${prev}-01'`;
    const tq = `select ${e.agentName}, ${e.gvName}, ${e.tlName}, ${e.masterId}, year(${e.date}), month(${e.date}), ${e.cls}, ${kycSel}, count(${e.tagId}) where ${where} group by ${e.agentName}, ${e.gvName}, ${e.tlName}, ${e.masterId}, year(${e.date}), month(${e.date}), ${e.cls}, ${kycSel}`;
    const t = await D.query(e.sheet, tq, opts);
    const k = kc.length;
    const agg = new Map();
    for (const r of t.rows) {
      const y = D.cellNumber(r[4]), m = D.cellNumber(r[5]), n = D.cellNumber(r[7 + k]);
      if (y === null || m === null || !n) continue;
      const ym = `${y}-${U.pad2(m + 1)}`;
      if (ym !== cur && ym !== prev) continue;
      const agentName = U.clean(D.cellText(r[0])), gvName = U.clean(D.cellText(r[1])), tlName = U.clean(D.cellText(r[2])) || '—';
      const channel = channelOf(D.cellText(r[3]), tlName);
      const name = channel === 'GV Partner' ? (gvName || agentName || 'Unknown') : (agentName || gvName || 'Unknown');
      const group = classGroup(D.cellText(r[6]));
      const kyc = kycPick(D.cellText(r[7]), k > 1 ? D.cellText(r[8]) : '');
      const gk = `${name}|${tlName}|${channel}|${ym}|${group}|${kyc}`;
      const o = agg.get(gk) || { name, tlName, channel, ym, group, kyc, n: 0 };
      o.n += n; agg.set(gk, o);
    }
    const rows = [...agg.values()];
    kycPeopleCache.set(key, { at: Date.now(), rows });
    return rows;
  }

  /** 📦 v3.125.1031 — stock that is with somebody. Tags without any agent or TL in the sheet cannot be issued, so they do not count for "days left". */
  function heldStock(rows) {
    const none = (v) => !v || /^(—|-|na|n\/a|direct|unassigned|not assigned)$/i.test(String(v).trim()), o = { n: 0, free: 0, core: 0, comm: 0, byClass: new Map() };
    (rows || []).forEach((r) => { const n = Number(r.n) || 0; if (!n) return; if (none(r.agentName) && none(r.tlName)) { o.free += n; return; } o.n += n; if (classGroup(r.cls) === 'VC5+') o.comm += n; else o.core += n; o.byClass.set(r.cls, (o.byClass.get(r.cls) || 0) + n); });
    return o;
  }
  FF.model = { gvForecastCheck, archiveStatus, classGroup, heldStock, channelOf, eirOnlyDaily, loadDaily, loadWrongVrn, loadAgentDailyClass, loadAgents, loadStatus, loadStock, loadStockAgents, loadAgentClassMonthly, loadKycMonthly, loadKycAll, loadGvKycMonthly, loadKycPeople, kycRatio, kycClassHtml, gvDayForecast, timeToMins, loadRangePeople, loadStockMovements, loadStockRows, loadStockAgentTypes, loadStockAging, months, latestDate, dailySeries, summary, byDim };
})(window.FF);
