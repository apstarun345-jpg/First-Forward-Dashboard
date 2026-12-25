/* 🧾 GV TRUTH ENGINE (v3.45) — GV Partner ke saare number ek hi jagah, source ke saath.
 *
 *  User rule (confirmed):
 *    • GV MASTER (tag ledger: VRN barcode, TAG_ID, agent name, date, class…) = FINAL issuance.
 *    • TAG ASSIGNMENT                                                        = FINAL stock.
 *    • GV REPORT (sheet ke bane-banaye month/stock numbers)                  = cross-check.
 *  Har KPI ke saath ye bhi dikhta hai ki dusre source me kitna likha hai aur farq kyun hai — kuch
 *  chhupta nahi. Drill-down har number ke NEECHE ki tag rows dikhata hai (VRN barcode / tag id / date /
 *  class / status / agent / TL), taaki number ko ginti se verify kiya ja sake.
 *
 *  Ye module sirf padhta hai (koi sheet write nahi) aur FF.gv ke already-loaded datasets par chalta hai
 *  (GV Master poora load hota hai; Tag Assignment aggregated + on-demand tag query). Ek index ek baar
 *  banta hai (data identity par cache), isliye 200+ agents/TLs ki list bhi turant banti hai.
 */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util;
  const clean = U.clean;

  const norm = (s) => clean(s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const idKey = (v) => clean(v).toUpperCase().replace(/\.0+$/, '').replace(/\s+/g, '');
  const nameKey = (v) => clean(v).toUpperCase().replace(/\s+/g, ' ');
  const sum = (list, f) => (list || []).reduce((n, x) => n + (Number(f(x)) || 0), 0);

  const G = () => FF.gv;
  const todayKey = () => (G() && G().todayKey ? G().todayKey() : U.dateKey(new Date()));
  // GV Master raw rows have no `key` (only `date`) — derive it so 'today' counts are never silently 0.
  const rowKey = (r) => (r && r.key) || (r && r.date ? U.dateKey(r.date) : '');
  const curYm = () => U.reportYm();
  const prevYmOf = (ym) => U.prevMonthKey(ym || curYm());
  const daysIn = (ym) => (U.daysInMonth ? U.daysInMonth(ym) : 30);

  // ---- source accessors ----------------------------------------------------------------------------
  const ledgerRows = () => { try { return (G() && G().rows()) || []; } catch { return []; } };
  // 🚫 v3.125.276 — GV ke liye GV REPORT se nothing liya jaata: issuance = GV Master, stock = Tag Assignment (Tarun ka faisla).
  const reportRows = () => [];
  const stockAgentRows = () => { try { return (G() && G().get('stockAgent')) || []; } catch { return []; } };
  const stockAgentClassRows = () => { try { return (G() && G().get('stockAgentClass')) || []; } catch { return []; } };
  const stockTlRows = () => { try { return (G() && G().get('stockTl')) || []; } catch { return []; } };
  const stockTlClassRows = () => { try { return (G() && G().get('stockTlClass')) || []; } catch { return []; } };
  const stockClassRows = () => { try { return (G() && G().get('stockClass')) || []; } catch { return []; } };
  const eirDaily = () => { try { return (FF.store && FF.store.get('daily')) || []; } catch { return []; } };
  const eirAgentClass = () => { try { return (FF.store && FF.store.get('agentClass')) || []; } catch { return []; } };

  // ---- one-pass index (data identity par cached) ----------------------------------------------------
  function push(map, key, row) { if (!key) return; const list = map.get(key); if (list) list.push(row); else map.set(key, [row]); }
  function dataKey() {
    const d = (G() && G().state && G().state.data) || {};
    const len = (a) => (Array.isArray(a) ? a.length : -1);
    return [len(d.master), len(d.stockAgent), len(d.stockAgentClass), len(d.stockTl), len(d.stockTlClass), len(d.report), todayKey()].join('|');
  }
  let idxCache = { key: '', refs: [], value: null };
  function invalidateIndex() { idxCache = { key: '', refs: [], value: null }; }
  function index() {
    const key = dataKey();
    const data = (G() && G().state && G().state.data) || {};
    const refs = ['master', 'stockAgent', 'stockAgentClass', 'stockTl', 'stockTlClass', 'report'].map((k) => data[k]);
    if (idxCache.key === key && idxCache.value && refs.every((ref, i) => ref === idxCache.refs[i])) return idxCache.value;
    const ledger = { byAgentId: new Map(), byAgentName: new Map(), byTlId: new Map(), byTlName: new Map() };
    for (const r of ledgerRows()) {
      push(ledger.byAgentId, idKey(r.agentId), r);
      push(ledger.byAgentName, nameKey(r.agentName), r);
      // ⚠️ GV Unique ID/Name se index NAHI karte: wo GV side ka shared id hota hai (ek hi value kai
      // agents par), isliye usse match karne par sab rows jod me aa jaati thi.
      [r.tlId, r.supervisorId, r.gvTlId].forEach((id) => push(ledger.byTlId, idKey(id), r));
      push(ledger.byTlName, nameKey(r.tlName), r);
    }
    const stock = {
      byAgentId: new Map(), byAgentName: new Map(), byTlId: new Map(), byTlName: new Map(),
      tlTotalsById: new Map(), tlTotalsByName: new Map(),
      classByAgentId: new Map(), classByAgent: new Map(), classByTlId: new Map(), classByTl: new Map()
    };
    for (const r of stockAgentRows()) {
      push(stock.byAgentId, idKey(r.agentId), r);
      push(stock.byAgentName, nameKey(r.agentName), r);
      push(stock.byTlId, idKey(r.tlId), r);
      push(stock.byTlName, nameKey(r.tlName), r);
    }
    for (const r of stockTlRows()) {
      push(stock.tlTotalsById, idKey(r.tlId), r);
      push(stock.tlTotalsByName, nameKey(r.tlName), r);
    }
    for (const r of stockAgentClassRows()) {
      push(stock.classByAgentId, idKey(r.agentId), r);
      push(stock.classByAgent, nameKey(r.agentName), r);
    }
    for (const r of stockTlClassRows()) {
      push(stock.classByTlId, idKey(r.tlId), r);
      push(stock.classByTl, nameKey(r.tlName), r);
    }
    const sheet = { byAgentId: new Map(), byAgentName: new Map(), byTlId: new Map(), byTlName: new Map() };
    for (const r of reportRows()) {
      push(sheet.byAgentId, idKey(r.agentId), r);
      push(sheet.byAgentName, nameKey(r.agentName), r);
      push(sheet.byTlId, idKey(r.tlId), r);
      push(sheet.byTlId, idKey(r.supervisorId), r);
      push(sheet.byTlName, nameKey(r.tlName), r);
    }
    const value = { key, ledger, stock, sheet };
    idxCache = { key, refs, value };
    return value;
  }

  // ---- identity ------------------------------------------------------------------------------------
  function identityOf(spec) {
    const isTl = /tl$/.test(String(spec.kind || ''));
    const ids = [], names = [];
    if (spec.id) ids.push(idKey(spec.id));
    // ⚠️ v3.97 — agent ki identity me uske TL ka ID NAHI jodte: pehle agent profile me TL ki khud ki
    // issued rows bhi jud jaati thi (Vishal 177 + TL Suraj ki rows = 387). TL ID sirf TL identity ka hissa hai.
    if (isTl) {
      if (spec.tlId) ids.push(idKey(spec.tlId));
      (spec.tlIds || []).forEach((x) => ids.push(idKey(x)));
    }
    if (isTl) (spec.altIds || []).forEach((x) => ids.push(idKey(x)));
    if (spec.name) names.push(nameKey(spec.name));
    return { isTl, ids: [...new Set(ids.filter(Boolean))], names: [...new Set(names.filter(Boolean))] };
  }
  // 🆔 v3.125.477 — ID di gayi ho par uski rows na hon (naya agent / issuance nahi) to same-NAAM wale dusre agent ki rows mat lo
  //    (Sushil Kumar APS111 ko APS023113 ka issuance/profile dikh raha tha). Naam se sirf tab, jab wo sab rows isi ID ki hon.
  function nameRowsFor(rows, id, field) {
    if (!id || !rows.length) return rows;
    const ids = new Set(rows.map((r) => idKey(r && r[field || 'agentId'])).filter(Boolean));
    return ids.size === 1 && ids.has(id) ? rows : [];
  }
  function lookup(map, keys) {
    const out = [];
    const seen = new Set();
    for (const k of keys) for (const r of (map.get(k) || [])) { if (!seen.has(r)) { seen.add(r); out.push(r); } }
    return out;
  }
  /** ID aur naam dono se milne wali rows ko ek baar hi lo (same row do baar nahi ginti). */
  function mergeLookups(a, b) {
    const out = [], seen = new Set();
    for (const r of a.concat(b)) { if (!seen.has(r)) { seen.add(r); out.push(r); } }
    return out;
  }
  function ledgerFor(spec) {
    const id = identityOf(spec);
    const ix = index();
    if (id.isTl) {
      // v3.125.87 — TL ki APNI issued rows bhi (GV Master me A = TL ki ID, par TL column khaali ya kisi aur TL ka) —
      // pehle sirf "TL ID = is TL" wali rows aati thi, to TL ka khud ka issuance chhoot jaata tha (Sumit Dixit Oct: 60 dikhta, sahi 104).
      const own = spec.id ? lookup(ix.ledger.byAgentId, [idKey(spec.id)]) : [];
      const direct = mergeLookups(mergeLookups(lookup(ix.ledger.byTlId, id.ids), lookup(ix.ledger.byTlName, id.names)), own);
      if (direct.length) return direct;
      if (G() && G().tlIssuanceRows) {
        const rows = G().tlIssuanceRows(spec.id || '', spec.name || '');
        if (Array.isArray(rows) && rows.length) return rows;
      }
      return [];
    }
    // ID mile to sirf ID wali rows (same naam ke doosre agent ki rows nahi judti); ID na mile tab naam se.
    const byId = lookup(ix.ledger.byAgentId, id.ids);
    return byId.length ? byId : nameRowsFor(lookup(ix.ledger.byAgentName, id.names), id.ids[0] || '');
  }

  // ---- stats ---------------------------------------------------------------------------------------
  function dailySeries(rows) {
    const map = new Map();
    for (const r of rows) {
      const day = Number(r.day) || 0;
      if (!day) continue;
      const b = map.get(day) || { day, n: 0, vc4: 0, comm: 0 };
      const n = Number(r.n) || 1;
      b.n += n; if (r.group === 'VC4') b.vc4 += n; else b.comm += n;
      map.set(day, b);
    }
    return [...map.values()].sort((a, b) => a.day - b.day);
  }
  function monthStat(rows) {
    const byClass = {};
    const days = new Set();
    let vc4 = 0, comm = 0, replacement = 0, chassis = 0, commission = 0, amount = 0, units = 0;
    for (const r of rows) {
      const n = Number(r.n) || 1;
      units += n;
      const cls = U.clean(r.cls) || 'NA';
      byClass[cls] = (byClass[cls] || 0) + n;
      if (r.group === 'VC4') vc4 += n; else comm += n;
      if (/replacement/i.test(`${r.type || ''} ${r.status || ''}`)) replacement += n;
      if (/chassis/i.test(`${r.vrnType || ''} ${r.tagType || ''}`)) chassis += n;
      commission += Number(r.commission) || 0;
      amount += Number(r.amount) || 0;
      if (r.day) days.add(Number(r.day));
    }
    const dayList = [...days].sort((a, b) => a - b);
    return {
      total: units, units, vc4, comm, byClass, replacement, chassis, vrn: units - chassis, commission, amount,
      rowCount: rows.length, days: days.size, firstDay: dayList[0] || 0, lastDay: dayList[dayList.length - 1] || 0,
      daily: dailySeries(rows)
    };
  }
  function monthStatOf(rows, ym) { return monthStat(rows.filter((r) => r.ym === ym)); }

  // ---- stock ---------------------------------------------------------------------------------------
  function classSplit(rows) {
    const byClass = new Map();
    (rows || []).forEach((r) => {
      const cls = clean(r && r.cls) || 'Commercial';
      const group = r && r.group || (/^VC4$/i.test(cls) ? 'VC4' : 'COMM');
      const c = byClass.get(cls) || { cls, group, n: 0, nAll: 0 };
      c.n += Number(r && r.n) || 0;
      c.nAll += r && r.nAll !== undefined ? (Number(r.nAll) || 0) : (Number(r && r.n) || 0);
      byClass.set(cls, c);
    });
    const list = [...byClass.values()].sort((a, b) => b.n - a.n);
    const total = sum(list, (c) => c.n);
    const nAll = sum(list, (c) => c.nAll);
    const vc4 = sum(list.filter((c) => c.group === 'VC4' || /^VC4$/i.test(c.cls)), (c) => c.n);
    return { total, nAll, vc4, comm: total - vc4, excluded: Math.max(0, nAll - total), byClass: list };
  }
  /** ID is authoritative when available; a same-name holder must never be merged into it. */
  function preferredRows(byId, byName, rawId, rawName, ownerField) {
    const id = idKey(rawId);
    const exact = id ? lookup(byId, [id]) : [];
    if (exact.length) return exact;
    const name = nameKey(rawName);
    const named = name ? lookup(byName, [name]) : [];
    // When an ID was requested, a name fallback is safe only if every named row has that same owner ID.
    // Missing IDs are ambiguous too; do not quietly merge same-name people/TLs.
    if (id && named.length) {
      const field = ownerField || 'agentId';
      const ids = new Set(named.map((r) => idKey(r && r[field])).filter(Boolean));
      if (ids.size !== 1 || !ids.has(id)) return [];
    }
    return named;
  }
  function fitClassSplit(split, target) {
    const want = Math.max(0, Math.round(Number(target) || 0));
    const rows = (split.byClass || []).map((r) => ({ ...r, n: Math.max(0, Number(r.n) || 0) }));
    const have = sum(rows, (r) => r.n);
    if (have === want) return { ...split, total: want, byClass: rows };
    if (!want) return { ...classSplit([]), byClass: [] };
    if (!have) rows.push({ cls: 'Commercial', group: 'COMM', n: want, nAll: want });
    else if (have < want) rows.push({ cls: 'Commercial', group: 'COMM', n: want - have, nAll: want - have });
    else {
      let used = 0;
      rows.forEach((r, i) => {
        r.n = i === rows.length - 1 ? want - used : Math.floor((r.n / have) * want);
        r.nAll = Math.min(Number(r.nAll) || r.n, r.n);
        used += r.n;
      });
    }
    return classSplit(rows);
  }
  function assignmentLoaded(key) {
    try { return Array.isArray(G() && G().get && G().get(key)); } catch { return false; }
  }
  function agentStock(spec) {
    const ix = index();
    const tlId = clean(spec.tlId || spec.supervisorId || '');
    // TL scope only disambiguates a NAME match. An exact agent-ID match is final — Tag Assignment often has a
    // blank supervisor (direct agent) while GV Master shows the agent as its own TL (self-supervised).
    const inTlScope = (r) => !tlId || !clean(r && r.tlId) || idKey(r && r.tlId) === idKey(tlId) || idKey(r && r.tlId) === idKey(spec.id);
    const byIdOnly = (map) => (spec.id ? lookup(map, [idKey(spec.id)]) : []);
    const pickRows = (byId, byName) => { const exact = byIdOnly(byId); return exact.length ? exact : preferredRows(byId, byName, spec.id, spec.name, 'agentId').filter(inTlScope); };
    const rows = pickRows(ix.stock.byAgentId, ix.stock.byAgentName);
    const cls = pickRows(ix.stock.classByAgentId, ix.stock.classByAgent);
    const total = rows.length ? sum(rows, (r) => r.n) : sum(cls, (r) => r.n);
    const split = fitClassSplit(classSplit(cls.length ? cls : rows), total);
    const byStatus = {};
    rows.forEach((r) => Object.entries(r.byStatus || {}).forEach(([k, v]) => { byStatus[k] = (byStatus[k] || 0) + v; }));
    const one = rows[0] || {};
    return { ...split, byStatus, tlName: one.tlName || '', tlId: one.tlId || '', own: split.total, agentsTotal: 0, agentCount: rows.length ? 1 : 0, source: 'Tag Assignment', authoritative: rows.length > 0 || cls.length > 0 };
  }
  function sameSelf(row, tlId, tlName) {
    return (!!tlId && idKey(row && row.agentId) === idKey(tlId)) || (!!tlName && nameKey(row && row.agentName) === nameKey(tlName));
  }
  function tlStock(spec) {
    const ix = index();
    const tlId = clean(spec.tlId || spec.id || (spec.tlIds || [])[0] || '');
    const tlName = clean(spec.name || '');
    const directRows = preferredRows(ix.stock.tlTotalsById, ix.stock.tlTotalsByName, tlId, tlName, 'tlId');
    const tlClassRows = preferredRows(ix.stock.classByTlId, ix.stock.classByTl, tlId, tlName, 'tlId');
    const agentRows = preferredRows(ix.stock.byTlId, ix.stock.byTlName, tlId, tlName, 'tlId');
    const assignmentAuthoritative = assignmentLoaded('stockTl') || assignmentLoaded('stockTlClass');
    // 🧮 v3.125.273 — TL ki APNI holder row (agent ID == TL ID) Tag Assignment me kisi aur TL / "Direct" ke neeche ho
    //    (Sumit Dixit APS016090: apne paas 246, sheet ka TL total sirf agents ka 36) → TL total = own + agents.
    // 🧩 v3.125.782 — Tag Assignment me is TL ke naam par koi row hi nahi (saare agents "Direct"/blank TL tagged) par ledger me
    //    agent is TL ke neeche hai (Kundan APS05860 → KRISHNA SAHU) → TL stock 0 dikhta tha. Roster = ledger me latest TL.
    const rosterRows = (() => {
      if (!tlId || agentRows.length || directRows.length || tlClassRows.length) return [];
      const latest = new Map();
      for (const r of ledgerRows()) {
        const a = idKey(r && r.agentId); if (!a || !r.tlId) continue;
        const d = String(r.date || ''); const cur = latest.get(a);
        if (!cur || d >= cur.d) latest.set(a, { d, tl: idKey(r.tlId) });
      }
      const out = [];
      latest.forEach((v, a) => { if (v.tl === idKey(tlId) && a !== idKey(tlId)) lookup(ix.stock.byAgentId, [a]).forEach((x) => out.push(x)); });
      return out;
    })();
    const ownOutside = tlId ? lookup(ix.stock.byAgentId, [idKey(tlId)]).filter((r) => !agentRows.includes(r) && idKey(r && r.tlId) !== idKey(tlId)) : [];
    const ownOutsideTotal = sum(ownOutside, (r) => r.n);
    const exactBase = directRows.length ? sum(directRows, (r) => r.n) : tlClassRows.length ? sum(tlClassRows, (r) => r.n) : rosterRows.length ? sum(rosterRows, (r) => r.n) : null;
    const exactTotal = exactBase === null ? null : exactBase + ownOutsideTotal;

    // Agent × class is keyed by holder IDs and TL IDs (not just a shared display name).
    const classRows = stockAgentClassRows();
    const rosterIdSet = new Set(rosterRows.map((r) => idKey(r.agentId)));
    const scopedClassRows = classRows.filter((r) => {
      if (rosterIdSet.size) return rosterIdSet.has(idKey(r && r.agentId));
      const rowTlId = clean(r && r.tlId);
      if (tlId) return !!rowTlId && idKey(rowTlId) === idKey(tlId);
      return !!tlName && nameKey(r && r.tlName) === nameKey(tlName);
    });
    const peopleForClass = (people) => {
      const picked = [], seen = new Set();
      for (const person of people || []) {
        const id = idKey(person.agentId), name = nameKey(person.agentName);
        let matches = id ? scopedClassRows.filter((r) => idKey(r.agentId) === id) : [];
        if (!matches.length && name) {
          const namedRows = scopedClassRows.filter((r) => nameKey(r.agentName) === name);
          const rowIds = new Set(namedRows.map((r) => idKey(r.agentId)).filter(Boolean));
          const rosterIds = new Set(agentRows.filter((r) => nameKey(r.agentName) === name).map((r) => idKey(r.agentId)).filter(Boolean));
          const safeNameFallback = !id
            ? rowIds.size <= 1
            : rowIds.size === 0 && rosterIds.size === 1 && rosterIds.has(id);
          if (safeNameFallback) matches = namedRows;
        }
        matches.forEach((r) => { if (!seen.has(r)) { seen.add(r); picked.push(r); } });
      }
      return picked;
    };
    const ownOutsideClass = ownOutside.length ? classRows.filter((r) => idKey(r && r.agentId) === idKey(tlId) && !scopedClassRows.includes(r)) : [];
    const selfRows = agentRows.filter((r) => sameSelf(r, tlId, tlName)).concat(ownOutside);
    const members = rosterRows.length ? rosterRows.filter((r) => !sameSelf(r, tlId, tlName)) : agentRows.filter((r) => !sameSelf(r, tlId, tlName)
      && !(r.directAgent === true || safeDirectAgent(r)));
    const selfClassRows = peopleForClass(selfRows).concat(ownOutsideClass);
    const memberClassRows = peopleForClass(members);
    const classSource = (tlClassRows.length ? tlClassRows : scopedClassRows).concat(ownOutsideClass.length ? ownOutsideClass : ownOutside);
    const rawClass = classSplit(classSource);
    const derivedTotal = sum(agentRows, (r) => r.n) + ownOutsideTotal;
    const total = exactTotal === null ? (rawClass.total || derivedTotal) : exactTotal;
    const split = fitClassSplit(rawClass, total);

    // Own + team are explanatory parts only. The TL × class / TL total aggregate stays authoritative;
    // any incomplete agent list is reconciled downward/upward to the same Tag Assignment total.
    const ownRaw = sum(selfRows, (r) => r.n);
    const agentsRaw = sum(members, (r) => r.n);
    let ownTotal = Math.min(ownRaw, total);
    if (!ownRaw && !members.length && total) ownTotal = total;
    if (ownRaw >= total && agentsRaw > 0) ownTotal = Math.max(0, total - Math.min(total, agentsRaw));
    const agentsTotal = Math.max(0, total - ownTotal);
    const own = fitClassSplit(classSplit(selfClassRows), ownTotal);
    const agents = fitClassSplit(classSplit(memberClassRows), agentsTotal);
    const byStatus = {};
    directRows.forEach((r) => Object.entries(r.byStatus || {}).forEach(([k, v]) => { byStatus[k] = (byStatus[k] || 0) + v; }));
    const nAll = directRows.length ? sum(directRows, (r) => r.nAll === undefined ? r.n : r.nAll) : split.nAll;
    return {
      ...split, byStatus, own: ownTotal, agentsTotal,
      ownParts: { ...own, total: ownTotal }, agents: { ...agents, total: agentsTotal },
      agentCount: members.length, source: 'Tag Assignment',
      authoritative: assignmentAuthoritative || directRows.length > 0 || tlClassRows.length > 0 || rosterRows.length > 0,
      nAll: Math.max(total, nAll), excluded: Math.max(0, nAll - total)
    };
  }
  const stockFor = (spec) => (identityOf(spec).isTl ? tlStock(spec) : agentStock(spec));
  function safeDirectAgent(row) {
    try { return !!(FF.config && FF.config.isDirectAgent && FF.config.isDirectAgent(row, 'gv')); } catch { return false; }
  }

  // ---- GV REPORT (sheet) cross-check ---------------------------------------------------------------
  function reportRowFor(spec) {
    const id = identityOf(spec);
    const ix = index();
    if (!id.isTl) return (lookup(ix.sheet.byAgentId, id.ids)[0]) || (nameRowsFor(lookup(ix.sheet.byAgentName, id.names), id.ids[0] || '')[0]) || null;
    const team = mergeLookups(lookup(ix.sheet.byTlId, id.ids), lookup(ix.sheet.byTlName, id.names));
    if (team.length) {
      // TL snapshot sheet ki har team row par repeat hota hai — koi bhi ek row ka snapshot wahi hota hai.
      const withSnapshot = team.find((r) => r.tlCurAvailable || r.tlLastAvailable || r.tlStockAvailable);
      return withSnapshot || team[0];
    }
    // TL na mile to khud TL ki row (AGENT_ID = TL ID) dhoondho
    return (lookup(ix.sheet.byAgentId, id.ids)[0]) || (lookup(ix.sheet.byAgentName, id.names)[0]) || null;
  }
  function sheetFor(spec) {
    const r = reportRowFor(spec);
    if (!r) return null;
    const isTl = identityOf(spec).isTl;
    const pick = (tlKey, agentKey) => {
      const v = isTl ? r[tlKey] : r[agentKey];
      return v === null || v === undefined ? null : v;
    };
    return {
      found: true, agentName: r.agentName, agentId: r.agentId, tlName: r.tlName, tlId: r.tlId,
      cur: pick('tlCurTotal', 'curTotal'), curVc4: pick('tlCurVc4', 'curVc4'), curComm: pick('tlCurComm', 'curComm'),
      last: pick('tlLastTotal', 'lastTotal'), lastVc4: pick('tlLastVc4', 'lastVc4'), lastComm: pick('tlLastComm', 'lastComm'),
      stock: pick('tlStockTotal', 'stockTotal'), stockVc4: pick('tlStockVc4', 'stockVc4'), stockComm: pick('tlStockComm', 'stockComm'),
      curAvailable: !!r.tlCurAvailable || !!r.curAvailable, lastAvailable: !!r.tlLastAvailable || !!r.lastAvailable,
      stockAvailable: !!r.tlStockAvailable || !!r.stockClassAvailable, todayIssued: r.todayIssued,
      growth: r.growth, priority: r.priority, perf: r.agentPerf, status: r.agentStatus, curDays: r.curDays, lastDays: r.lastDays,
      tlTeam: !!r.tlName
    };
  }

  // ---- EIR cross-check (First Forward sheet ka GV ledger) ------------------------------------------
  function eirFor(spec, ym) {
    const id = identityOf(spec);
    const y = ym || curYm();
    const wantId = !id.isTl && id.ids[0] ? id.ids[0] : '';
    const matchRow = (r) => (id.isTl
      ? id.names.includes(nameKey(r.tlName))
      : (id.names.includes(nameKey(r.name)) || id.names.includes(nameKey(r.agentName)) || id.names.includes(nameKey(r.gvName)))
        && (!wantId || !idKey(r.agentId || r.id) || idKey(r.agentId || r.id) === wantId));   // same naam, dusra ID = alag agent
    const rows = eirAgentClass().filter((r) => /gv/i.test(String(r.channel || '')) && matchRow(r));
    const out = { cur: 0, last: 0, today: 0, rows: rows.length };
    rows.forEach((r) => {
      if (r.ym === y) out.cur += Number(r.n) || 0;
      else if (r.ym === prevYmOf(y)) out.last += Number(r.n) || 0;
    });
    const tk = todayKey();
    out.today = eirDaily().filter((r) => r.channel === 'GV Partner' && r.key === tk && matchRow(r)).reduce((n, r) => n + (Number(r.n) || 0), 0);
    return out;
  }

  // ---- person truth --------------------------------------------------------------------------------
  function person(spec) {
    const ym = spec.ym || curYm();
    const id = identityOf(spec);
    const isTl = id.isTl;
    const all = ledgerFor(spec);
    const curRows = all.filter((r) => r.ym === ym);
    const lastRows = all.filter((r) => r.ym === prevYmOf(ym));
    const last2Rows = all.filter((r) => r.ym === prevYmOf(prevYmOf(ym)));   // v3.125.95 — pichhle se last month
    const tk = todayKey();
    const todayRows = all.filter((r) => (r.key ? r.key === tk : r.date && U.dateKey(r.date) === tk));
    const monthSet = [...new Set(all.map((r) => r.ym).filter(Boolean))].sort();
    const ledger = {
      cur: monthStat(curRows), last: monthStat(lastRows), last2: monthStat(last2Rows), today: monthStat(todayRows),
      months: monthSet, rows: { cur: curRows, last: lastRows, last2: last2Rows, today: todayRows, all }
    };
    const sheet = sheetFor(spec);
    const stock = stockFor(spec);
    const eir = eirFor(spec, ym);
    const warnings = [];
    if (stock.excluded > 0) warnings.push(`Tag Assignment me ${stock.excluded} tag rows have an out-of-stock status (issued/returned) — they were not counted in stock.`);
    if (!all.length) warnings.push('GV Master me is person ki koi tag row nahi mili — naam/ID check karein (ya sheet me hi no data hai).');
    const checks = [
      { metric: `Issuance · this month (${ym})`, final: ledger.cur.total, others: [
        sheet && sheet.curAvailable ? { label: 'GV REPORT sheet', value: sheet.cur } : null,
        { label: 'EIR ledger', value: eir.cur }] },
      { metric: `Issuance · last month (${prevYmOf(ym)})`, final: ledger.last.total, others: [
        sheet && sheet.lastAvailable ? { label: 'GV REPORT sheet', value: sheet.last } : null,
        { label: 'EIR ledger', value: eir.last }] },
      { metric: 'Stock in hand (live)', final: stock.total, others: [
        sheet && sheet.stockAvailable ? { label: 'GV REPORT sheet', value: sheet.stock } : null] }
    ].map((c) => ({ ...c, others: c.others.filter(Boolean).map((o) => ({ ...o, diff: c.final - (Number(o.value) || 0) })) }));
    // GV Master (final) ka supervisor — agent ka TL yahin se (GV REPORT / Tag Assignment me aksar blank hota hai).
    const ledgerTl = (() => {
      if (isTl) return null;
      const cnt = new Map();
      all.forEach((r) => {
        const tid = clean(r.tlId || r.supervisorId || r.gvTlId), tn = clean(r.tlName);
        if (!tid && !tn) return;
        if (tid && id.ids.includes(idKey(tid))) return;        // khud ka supervisor = koi TL nahi
        const k = `${tid}|${tn}`; cnt.set(k, (cnt.get(k) || 0) + 1);
      });
      const best = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0];
      if (!best) return null;
      const [tid, tn] = best[0].split('|');
      return { id: tid, name: tn || tid };
    })();
    return {
      ch: 'gv', kind: isTl ? 'tl' : 'agent', name: spec.name, id: spec.id || (sheet && sheet.agentId) || '', mobile: spec.mobile || '',
      direct: ledgerTl ? false : !!spec.direct, ledgerTl,
      tlName: spec.tlName || (ledgerTl && ledgerTl.name) || (sheet && !isTl ? sheet.tlName : '') || stock.tlName || '',
      tlId: spec.tlId || (ledgerTl && ledgerTl.id) || (sheet && sheet.tlId) || stock.tlId || '',
      ym, lastYm: prevYmOf(ym), last2Ym: prevYmOf(prevYmOf(ym)), ledger, sheet, stock, eir, checks, warnings, source: 'GV Master (final) · Tag Assignment (stock) · GV REPORT (cross-check)',
      generatedAt: Date.now()
    };
  }

  // ---- people list (ledger se, bina kisi heavy join ke) --------------------------------------------
  function reportDataRowFromTruth(spec) { return person(spec); }
  /** GV ke agents + TLs — ledger (issuance) + Tag Assignment (stock) + sheet cross-check ek jagah. */
  function people() {
    const ix = index();
    const map = new Map(), byName = new Map();
    const ensure = (kind, name, id, extra = {}) => {
      const nm = clean(name);
      if (!nm) return null;
      // v3.125.346 — ID pehle: same naam ke do alag agents (Sandeep Kumar APS109 / APS020903) ek me merge nahi hote.
      const nk = `${kind}|${nameKey(nm)}`, ik = idKey(id), idk = ik ? `${kind}|id:${ik}` : '';
      let e = idk ? map.get(idk) : null;
      if (!e) {
        const sameName = byName.get(nk) || [];
        e = ik ? (sameName.find((x) => !idKey(x.id)) || null) : (sameName[0] || null);   // bina-ID row: pehle wale same-naam person se jodo
        if (e && ik) { e.id = clean(id); map.set(idk, e); }
      }
      if (!e) {
        const placeholder = kind === 'gv-tl' && !!(FF.config && FF.config.isExcludedTl && FF.config.isExcludedTl(nm));
        e = { kind, name: nm, id: clean(id), tlName: '', tlId: '', cur: 0, last: 0, today: 0, stock: 0, sheetCur: null, sheetLast: null, sheetStock: null, isDirect: false, isPlaceholder: placeholder, altIds: new Set(), mobile: '' };
        map.set(idk || `${nk}|noid${byName.get(nk) ? byName.get(nk).length : 0}`, e);
        if (!byName.has(nk)) byName.set(nk, []);
        byName.get(nk).push(e);
      }
      if (!e.id && id) e.id = clean(id);
      Object.assign(e, extra);
      return e;
    };
    for (const r of ledgerRows()) {
      const direct = FF.config.isDirectAgent ? FF.config.isDirectAgent(r, 'gv') : !!r.directAgent;
      const a = ensure('gv-agent', r.agentName, r.agentId, { tlName: r.tlName, tlId: r.tlId, isDirect: direct });
      if (a) {
        const n = Number(r.n) || 1;
        if (r.ym === curYm()) a.cur += n;
        else if (r.ym === prevYmOf(curYm())) a.last += n;
        if (rowKey(r) === todayKey()) a.today += n;
      }
      const tlId = clean(r.tlId || r.supervisorId || r.gvTlId);
      const tlName = clean(r.tlName) || (tlId ? `TL ${tlId}` : '');
      if (!direct && (tlName || tlId)) {
        const t = ensure('gv-tl', tlName, tlId);
        if (t) {
          const n = Number(r.n) || 1;
          if (r.ym === curYm()) t.cur += n;
          else if (r.ym === prevYmOf(curYm())) t.last += n;
          if (rowKey(r) === todayKey()) t.today += n;
          [r.tlId, r.supervisorId, r.gvTlId].forEach((id) => { if (id) t.altIds.add(clean(id)); });
        }
      }
    }
    for (const r of stockAgentRows()) {
      const a = ensure('gv-agent', r.agentName, r.agentId, { tlName: r.tlName, tlId: r.tlId });
      if (a) a.stock += Number(r.n) || 0;
    }
    for (const r of stockTlRows()) {
      if (!clean(r.tlName) && !clean(r.tlId)) continue;
      const t = ensure('gv-tl', r.tlName || `TL ${r.tlId}`, r.tlId, {});
      if (t) t.stock = Math.max(t.stock, Number(r.n) || 0);
    }
    // 🧮 v3.125.275 — list / dropdown me bhi TL stock = Tag Assignment TL total + TL ki apni holder row jo kisi aur TL / Direct ke neeche hai
    //    (tlStock() jaisa hi; Sumit Dixit: 36 + 246 = 282).
    for (const t of map.values()) {
      if (t.kind !== 'gv-tl' || !t.id) continue;
      const own = lookup(ix.stock.byAgentId, [idKey(t.id)]).filter((r) => idKey(r && r.tlId) !== idKey(t.id));
      if (own.length) t.stock += sum(own, (r) => r.n);
    }
    for (const r of reportRows()) {
      const a = ensure('gv-agent', r.agentName, r.agentId, { tlName: r.tlName, tlId: r.tlId });
      if (a) {
        if (r.curAvailable) a.sheetCur = r.curTotal;
        if (r.lastAvailable) a.sheetLast = r.lastTotal;
        if (r.stockClassAvailable) a.sheetStock = r.stockTotal;
        if (r.mobile) a.mobile = r.mobile;
      }
      if (clean(r.tlName) && clean(r.tlId)) {
        const t = ensure('gv-tl', r.tlName, r.tlId, {});
        if (t) {
          if (r.tlCurAvailable && t.sheetCur === null) t.sheetCur = r.tlCurTotal;
          if (r.tlLastAvailable && t.sheetLast === null) t.sheetLast = r.tlLastTotal;
          if (r.tlStockAvailable && t.sheetStock === null) t.sheetStock = r.tlStockTotal;
        }
      }
    }
    // Asli log pehle (jin ka issuance/stock hai), placeholder TL (Unassigned/Direct…) sabse aakhir me —
    // page ka default pick hamesha kisi kaam ke person par hi jaye.
    return [...map.values()].map((e) => ({ ...e, altIds: [...e.altIds] }))
      .sort((a, b) => (Number(a.isPlaceholder) - Number(b.isPlaceholder)) || ((b.cur + b.stock) - (a.cur + a.stock)) || a.name.localeCompare(b.name));
  }

  // ---- TL team rollup (ledger + stock + sheet, per agent) -------------------------------------------
  function team(spec) {
    const id = identityOf(spec);
    if (!id.isTl) return [];
    const isSelf = (agentId, agentName) => !!((agentId && id.ids.includes(idKey(agentId))) || (agentName && id.names.includes(nameKey(agentName))));
    const ym = spec.ym || curYm();
    const map = new Map();
    const ensure = (agentId, agentName) => {
      const k = idKey(agentId) || nameKey(agentName);
      if (!k) return null;
      let e = map.get(k);
      if (!e) { e = { key: k, name: clean(agentName) || clean(agentId), id: clean(agentId), isSelf: isSelf(agentId, agentName), cur: 0, last: 0, today: 0, stock: 0, lastDate: '', sheetCur: null, sheetLast: null, sheetStock: null, classes: {} }; map.set(k, e); }
      if (!e.id && agentId) e.id = clean(agentId);
      if (!e.name && agentName) e.name = clean(agentName);
      return e;
    };
    // 🧮 v3.125.279 — TL ki APNI rows (agent ID == TL ID) bhi team me (isSelf) — chahe GV Master / Tag Assignment me
    //    wo kisi aur TL / "Direct" ke neeche hon (Sumit Dixit: apna issuance 41 + stock 246).
    const ownLedger = id.ids.length ? lookup(index().ledger.byAgentId, id.ids) : [];
    for (const r of mergeLookups(mergeLookups(lookup(index().ledger.byTlId, id.ids), lookup(index().ledger.byTlName, id.names)), ownLedger)) {
      const e = ensure(r.agentId, r.agentName);
      if (!e) continue;
      const n = Number(r.n) || 1;
      const dk = rowKey(r); if (dk && dk > e.lastDate) e.lastDate = dk;
      if (r.ym === ym) e.cur += n;
      else if (r.ym === prevYmOf(ym)) e.last += n;
      if (rowKey(r) === todayKey()) e.today += n;
      const cls = U.clean(r.cls) || 'NA';
      e.classes[cls] = (e.classes[cls] || 0) + n;
    }
    for (const r of stockAgentRows()) {
      if (!(id.ids.includes(idKey(r.tlId)) || id.names.includes(nameKey(r.tlName)) || (id.ids.length && id.ids.includes(idKey(r.agentId))))) continue;
      const e = ensure(r.agentId, r.agentName);
      if (e) e.stock += Number(r.n) || 0;
    }
    for (const r of reportRows()) {
      if (!(id.ids.includes(idKey(r.tlId)) || id.names.includes(nameKey(r.tlName)))) continue;
      const e = ensure(r.agentId, r.agentName);
      if (!e) continue;
      if (r.curAvailable) e.sheetCur = r.curTotal;
      if (r.lastAvailable) e.sheetLast = r.lastTotal;
      if (r.stockClassAvailable) e.sheetStock = r.stockTotal;
    }
    return [...map.values()].sort((a, b) => (b.cur + b.stock) - (a.cur + a.stock));
  }

  // ---- tag-level drill -----------------------------------------------------------------------------
  async function drill(spec) {
    const scope = spec.scope || 'cur';
    const p = spec.truth || person(spec);
    const cls = clean(spec.cls).toUpperCase();
    const isTl = p.kind === 'tl';
    const who = `${p.name}${p.id ? ` (${p.id})` : ''}`;
    if (scope === 'stock') {
      let rows = await stockTagRows({ ...spec, truth: p });
      const classKey = (v) => clean(v).toUpperCase().replace(/\s+/g, '');
      if (cls) rows = rows.filter((r) => classKey(r.cls) === classKey(cls));
      const part = clean(spec.part).toLowerCase();
      if (isTl && (part === 'own' || part === 'team')) {
        const selfId = idKey(p.tlId || p.id || spec.tlId || spec.id);
        const selfName = nameKey(p.name || spec.tl || spec.name);
        const isSelf = (r) => (selfId && idKey(r.agentId) === selfId) || (selfName && nameKey(r.agentName) === selfName);
        rows = rows.filter((r) => {
          if (part === 'own') return isSelf(r);
          if (isSelf(r)) return false;
          try { return !(FF.config && FF.config.isDirectAgent && FF.config.isDirectAgent(r, 'gv')); } catch { return true; }
        });
      }
      const shown = rows.filter((r) => r.inStock);
      const out = rows.filter((r) => !r.inStock);
      return {
        title: `📦 Stock in hand · ${who}${cls ? ` · ${cls}` : ''}`, source: 'Tag Assignment (GV Partner sheet)',
        note: `${isTl ? (part === 'own' ? 'TL own' : part === 'team' ? 'TL ke agents' : 'TL + uske agents') : 'Is agent'} ke ${shown.length} matching tag rows are in stock${out.length ? ` · ${out.length} rows ka status out-of-stock tha (list me grey)` : ''}. Har row = ek tag (TAG_ID, serial/barcode, class, status, holder, TL).`,
        columns: ['TAG_ID', 'SERIAL / BARCODE', 'CLASS', 'STATUS', 'AGENT', 'AGENT ID', 'TL', 'TL ID', 'GV UNIQUE ID'],
        rows: rows.map((r) => [r.tagId || '—', r.serial || r.barcode || '—', r.cls || '—', r.status || '—', r.agentName || '—', r.agentId || '—', r.tlName || '—', r.tlId || '—', r.gvUniqueId || '—']),
        rowFlags: rows.map((r) => (r.inStock ? '' : 'out')),
        raw: rows, truth: p
      };
    }
    const base = scope === 'last' ? p.ledger.rows.last : scope === 'last2' ? (p.ledger.rows.last2 || []) : scope === 'today' ? p.ledger.rows.today : p.ledger.rows.cur;
    const rows = cls ? base.filter((r) => (U.clean(r.cls) || 'NA').toUpperCase() === cls) : base;
    const label = scope === 'last' ? `Last month (${p.lastYm})` : scope === 'last2' ? `Month before (${p.last2Ym || ''})` : scope === 'today' ? `Today (${todayKey()})` : `This month (${p.ym})`;
    const total = rows.reduce((n, r) => n + (Number(r.n) || 1), 0);
    return {
      title: `🏷️ ${label} · ${who}${cls ? ` · ${cls}` : ''}`, source: 'GV Master (GV Partner sheet)',
      note: `${rows.length} tag rows GV Master ledger me — column A = agent ID, I = TAG_ID, E = VRN, F = class, P = date. Inka jod = ${total} tag.`,
      columns: ['DATE', 'TIME', 'VRN / BARCODE', 'TAG_ID', 'SERIAL', 'CLASS', 'TYPE', 'STATUS', 'AGENT', 'TL'],
      rows: rows.map((r) => [
        r.date ? U.labelDate(r.date, true) : (r.key || '—'),
        U.clock12(r.time) || '—', r.vrn || '—', r.tagId || '—', r.serial || '—', r.cls || '—',
        (/chassis/i.test(`${r.vrnType || ''}`) ? 'Chassis' : 'VRN'), r.status || '—', r.agentName || '—', r.tlName || '—'
      ]),
      raw: rows, truth: p
    };
  }
  /** Tag Assignment se tag-level rows (on demand) — sirf us person ke tags. */
  async function stockTagRows(spec) {
    const id = identityOf(spec);
    const truth = spec.truth || {};
    const a = (FF.config.gv && FF.config.gv.assignment) || {};
    const map = (G() && G().ensureAssignmentMap) ? await G().ensureAssignmentMap({ only: true }).catch(() => null) : null;
    const letter = (field, fallback) => U.colLetter(map && map.idx && map.idx[field] !== undefined ? map.idx[field] : U.colIndex(fallback));
    const L = {
      cls: letter('cls', a.cls), tagId: letter('tagId', a.tagId), serial: letter('serial', a.serial), status: letter('status', a.status),
      agentId: letter('agentId', a.agentId), agentName: letter('agentName', a.agentName), tlId: letter('tlId', a.tlId),
      tlName: letter('tlName', a.tlName), gvUniqueId: letter('gvUniqueId', a.gvUniqueId || 'L')
    };
    const lit = (v) => `'${String(v).replace(/'/g, "\\'")}'`;
    const cols = `${L.cls}, ${L.tagId}, ${L.serial}, ${L.status}, ${L.agentId}, ${L.agentName}, ${L.tlId}, ${L.tlName}, ${L.gvUniqueId}`;
    const limit = Math.max(1, Math.min(5000, Number(spec.limit) || 3000));
    const where = [];
    if (id.isTl) {
      const tName = truth.tlName || spec.tl || spec.name;
      const tId = truth.tlId || spec.tlId || spec.id;
      // Do not OR an exact TL ID with the display name: duplicate names would leak another TL's rows.
      // TL's own tags can carry a blank TL column — include rows held under the TL's own agent ID too.
      where.push(tId ? `(${L.tlId} = ${lit(tId)} or ${L.agentId} = ${lit(tId)})` : `${L.tlName} = ${lit(tName)}`);
    } else if (spec.id || truth.id) {
      // Exact agent ID only: direct / self-TL agents have a blank or self TL in Tag Assignment.
      where.push(`${L.agentId} = ${lit(spec.id || truth.id)}`);
    } else {
      where.push(`${L.agentName} = ${lit(spec.name)}`);
    }
    let t = null;
    try { t = await FF.data.query('Tag Assignment', `select ${cols} where ${where.join(' and ')} order by ${L.cls} limit ${limit}`, { only: true }); }
    catch (err) { t = null; }
    if (!t && id.isTl && !(truth.tlId || spec.tlId || spec.id)) {
      try { t = await FF.data.query('Tag Assignment', `select ${cols} where ${L.tlName} = ${lit(truth.tlName || spec.tl || spec.name)} limit ${limit}`, { only: true }); }
      catch (err) { t = null; }
    }
    if (!t && !id.isTl) {
      try { t = await FF.data.query('Tag Assignment', `select ${cols} where ${L.agentName} = ${lit(spec.name)} limit ${limit}`, { only: true }); }
      catch (err) { t = null; }
    }
    const kindOf = (G() && G().stockStatusKind) || (() => 'other');
    const normClass = (G() && G().normClass) || ((x) => clean(x));
    return ((t && t.rows) || []).map((r) => {
      const status = FF.data.cellText(r[3]);
      return {
        cls: normClass(FF.data.cellText(r[0])), tagId: FF.data.cellText(r[1]), serial: FF.data.cellText(r[2]), barcode: FF.data.cellText(r[2]),
        status, agentId: FF.data.cellText(r[4]), agentName: FF.data.cellText(r[5]), tlId: FF.data.cellText(r[6]), tlName: FF.data.cellText(r[7]), gvUniqueId: FF.data.cellText(r[8]),
        inStock: kindOf(status) !== 'out'
      };
    });
  }

  // ---- mapping / data-check ------------------------------------------------------------------------
  function mapping() {
    const m = (G() && G().mapping) ? G().mapping() : {};
    const raw = (G() && G().mappingWarnings) ? G().mappingWarnings() : [];
    const warnings = raw.map((w) => (typeof w === 'string' ? w : `${(w && w.dataset) || 'sheet'}: ${(w && w.text) || ''}`)).filter(Boolean);
    const labels = (G() && G().labels) || {};
    return {
      datasets: m, warnings,
      tabs: [
        { key: 'master', label: 'GV Master · issuance (final)', labels: labels.master || [] },
        { key: 'assignment', label: 'Tag Assignment · stock (final)', labels: labels.assignment || [] }
      ],
      checkedAt: Date.now()
    };
  }
  function health() {
    const rows = ledgerRows(), rep = reportRows(), stock = stockAgentRows();
    const statuses = {};
    stock.forEach((r) => Object.entries(r.byStatus || {}).forEach(([k, v]) => { statuses[k] = (statuses[k] || 0) + v; }));
    const m = mapping();
    return {
      loaded: { ledger: rows.length, sheet: rep.length, stockAgents: stock.length, stockTls: stockTlRows().length, stockClasses: stockClassRows().length },
      months: [...new Set(rows.map((r) => r.ym).filter(Boolean))].sort(),
      statuses, warnings: m.warnings, mapping: m.datasets, tabs: m.tabs
    };
  }

  FF.gvTruth = { person, people, team, drill, stockTagRows, mapping, health, index, invalidateIndex, ledgerRows, reportRows, reportRowFor, sheetFor, stockFor, identityOf, monthStat, todayKey };
})(window.FF);