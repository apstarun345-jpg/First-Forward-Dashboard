/* 🔎 MASTER SEARCH (v3.11) — poori site ke liye universal search bar.
     • Topbar me ek visible search bar (har page par) — type karte hi dropdown suggestions,
       aur suggestion box input ke NEECHE khulta hai (kabhi typed text ke upar overlap nahi karta;
       layout U.suggest belongs to jo body-portal + viewport placement karta hai).
     • Home panel me bada master search bar — search karne par "poori kundli" khulti hai:
       colourful profile cards + data tables (FF + GV issuance, stock, barcode/tag register).
     • Kya-kya search hota hai: agent name, TL name, agent ID, TL ID, GV unique ID / GV name,
       barcode, tag ID / serial, GV TL — dono channels (First Forward + GV Partner) ek saath.

   Do-layer index (fast rahega):
     Layer 1 (light, instant)  → EIR/stock/GV aggregated rows = people + ids.
     Layer 2 (heavy, background) → FF StockDataa + GV Tag Assignment ke barcode-level rows
                                   (FF.insights.loadDetails() — wahi cache jo Master Stock page use karta hai).
   Heavy layer aate hi suggestions apne aap upgrade ho jaate hain. */
window.FF = window.FF || {};
FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util;
  const esc = U.esc, clean = U.clean;
  // Sheet IDs can arrive as numeric cells with a trailing ".0"; strip that before punctuation
  // removal so the sheet's UNIQUE_ID / TL ID still matches the value typed by the user.
  const normId = (v) => clean(v).replace(/\.0+$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const normName = (v) => clean(v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  function expandNumericId(value) {
    const raw = clean(value).replace(/[,\s-]/g, '');
    const m = raw.match(/^([+-]?)(\d+)(?:\.(\d*))?[eE]([+-]?\d+)$/);
    if (!m) return raw;
    const sign = m[1] || '', whole = m[2], fraction = m[3] || '', digits = whole + fraction;
    const decimalAt = whole.length + Number(m[4]);
    if (decimalAt <= 0) return sign + '0.' + '0'.repeat(Math.min(1000, -decimalAt)) + digits;
    if (decimalAt >= digits.length) return sign + digits + '0'.repeat(Math.min(1000, decimalAt - digits.length));
    return sign + digits.slice(0, decimalAt) + '.' + digits.slice(decimalAt);
  }
  const normBar = (v) => normId(expandNumericId(v));
  const KIND_LABEL = { 'ff-agent': 'FF Agent', 'gv-agent': 'GV Agent', 'ff-tl': 'FF TL', 'gv-tl': 'GV TL', 'gv-id': 'GV ID', 'agent-id': 'Agent ID' };
  const KIND_ICON = { 'ff-agent': '🧑‍💼', 'gv-agent': '🧑‍💼', 'ff-tl': '👥', 'gv-tl': '👥', 'gv-id': '🆔', 'agent-id': '🆔' };

  const state = { generation: 0, light: null, lightPromise: null, full: null, fullPromise: null, fullError: null, lastQuery: '', results: null, listeners: new Set() };
  const emit = () => state.listeners.forEach((fn) => { try { fn(); } catch { /* ignore */ } });
  const onIndexReady = (fn) => { state.listeners.add(fn); return () => state.listeners.delete(fn); };

  // ---------------------------------------------------------------- index builders
  function newIndex() {
    return {
      people: new Map(),   // `${kind}|${normName(name)}` → { kind, name, sub, tlSet, classMap, bars, last, n }
      personGrams: new Map(), // normalized 2-character search gram → people (substring lookup)
      bars: new Map(),     // normBar(barcode) → { key, ff: [], gv: [] }
      barKeys: [],         // barcode keys, insertion order — search seedha isi par chalti hai (neeche search() dekho)
      tlInfo: new Map(),   // `${kind}|${tlName}` → { direct, label, real } (person() ka memo — config calls lakhon baar nahi)
      ids: new Map(),      // normId(id) → { name, kind, tl }
      idBuckets: new Map(), // first 4 normalized ID characters → entries
      mobiles: new Map(), // 10-digit mobile → { name, kind, tl } (agent + TL mobile search)
      mobileGrams: new Map() // 5-digit mobile gram → matching contact entries
    };
  }
  /** TL naam → site-wide label (direct placeholder ko "Direct Agent (APS)/(no TL)" banao). */
  function tlText(name, channel) {
    const n = clean(name);
    if (!n) return '';
    const ch = channel || '';
    if (!FF.config.isRealTl(n)) return FF.config.directLabel({ tlName: n }, ch || 'ff');
    return n;
  }
  /** TL naam ke hisaab se (direct? label? asli TL?) — ek idx me har distinct (kind, TL) ek hi baar nikalta hai. */
  function tlInfoOf(idx, kind, tl) {
    const k = `${kind}|${tl}`;
    let info = idx.tlInfo.get(k);
    if (info) return info;
    const isAgent = kind === 'ff-agent' || kind === 'gv-agent';
    const ch = kind === 'gv-agent' ? 'gv' : 'ff';
    const direct = isAgent && FF.config.isDirectAgent({ tlName: tl, channel: ch === 'gv' ? 'GV Partner' : 'First Forward' }, ch);
    info = { direct: !!direct, label: direct ? FF.config.directLabel({ tlName: tl }, ch) : '', real: !!tl && FF.config.isRealTl(tl) };
    idx.tlInfo.set(k, info);
    return info;
  }
  function person(idx, kind, name, tlName, cls, sub) {
    const nm = clean(name);
    if (!nm) return null;
    // 🧍 Placeholder TL names ("APS", "Direct", "Unassigned") kabhi TL card nahi banate.
    if (kind === 'ff-tl' || kind === 'gv-tl') { if (!FF.config.isRealTl(nm)) return null; }
    const identity = clean(sub).replace(/\.0+$/, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const k = `${kind}|${identity || normName(nm)}`;
    let p = idx.people.get(k);
    if (!p) { p = { kind, name: nm, sub: sub || '', tlSet: new Set(), tlIds: new Set(), ids: new Set(), alias: new Set(), classMap: new Map(), bars: new Set(), last: '', n: 0, direct: false }; idx.people.set(k, p); }
    if (sub && !p.sub) p.sub = clean(sub);
    const tl = clean(tlName);
    if (kind === 'ff-agent' || kind === 'gv-agent') {
      const info = tlInfoOf(idx, kind, tl);
      // v3.125.778 — a real TL on any row wins: one blank-TL row must not turn a TL's agent into a "Direct Agent"
      if (tl && tlInfoOf(idx, 'tl', tl).real && !info.direct) { p.realTl = true; p.direct = false; p.directLabel = ''; }
      else if (info.direct && !p.realTl) { p.direct = true; p.directLabel = info.label; }
    }
    if (tl && !(p.direct && !tlInfoOf(idx, 'tl', tl).real)) p.tlSet.add(tl);
    const c = clean(cls);
    if (c) p.classMap.set(c, (p.classMap.get(c) || 0) + 1);
    return p;
  }
  /** v3.125.999 — one ID, two names over time (APS020013: SHWETA CHAUHAN until 21 Oct, then RUDRA ENTERPRISES): the name on the newest row
   *  is the name; the earlier one stays searchable and is shown as "earlier …". Before, the first (oldest) row gave the name. */
  function newestName(p, name, at) {
    const nm = clean(name), t = Number(at) || 0;
    if (!p || !nm || !t || normId(nm) === normId(p.sub)) return;
    if (t < (p.nameAt || 0)) { if (normName(nm) !== normName(p.name)) { (p.oldNames ||= new Map()).set(normName(nm), nm); p.alias.add(nm); } return; }
    p.nameAt = t;
    if (normName(nm) === normName(p.name)) return;
    if (normId(p.name) !== normId(p.sub)) { (p.oldNames ||= new Map()).set(normName(p.name), p.name); p.alias.add(p.name); }
    p.name = nm; if (p.oldNames) p.oldNames.delete(normName(nm));
  }
  const earlierName = (p) => { const o = p && p.oldNames ? [...p.oldNames.values()].filter((n) => !sameHuman(n, p.name)) : []; return o.length ? `earlier ${o.slice(-2).join(', ')}` : ''; };
  function pushBucket(map, key, value) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(value);
  }
  /** Build small, reusable lookup indexes once per data layer, not once per keystroke. */
  function indexLookups(idx) {
    const peopleGrams = new Map();
    idx.people.forEach((p) => {
      const tl = [...p.tlSet].map(normName).join(' ');
      const aliases = p.alias ? [...p.alias].map(normName).join(' ') : '';
      const hay = `${normName(p.name)} ${normName(p.sub)} ${tl} ${aliases}`.trim();
      p._searchHay = hay;
      const grams = new Set();
      for (let i = 0; i < hay.length - 1; i++) grams.add(hay.slice(i, i + 2));
      grams.forEach((gram) => pushBucket(peopleGrams, gram, p));
    });
    idx.personGrams = peopleGrams;

    const idBuckets = new Map();
    idx.ids.forEach((value, id) => { if (id.length >= 4) pushBucket(idBuckets, id.slice(0, 4), { id, value }); });
    idx.idBuckets = idBuckets;

    const mobileGrams = new Map();
    idx.mobiles.forEach((value) => {
      const mobile = String(value.mobile || '').replace(/\D/g, '');
      const grams = new Set();
      for (let i = 0; i <= mobile.length - 5; i++) grams.add(mobile.slice(i, i + 5));
      grams.forEach((gram) => pushBucket(mobileGrams, gram, value));
    });
    idx.mobileGrams = mobileGrams;
  }
  // Pehle har barcode ke liye 6-char gram + 4-char prefix index banta tha (2.3 lakh barcodes par ~1.2 s CPU + ~127 MB heap, phone par
  // freeze/crash) jabki seedha key-list scan sirf 2-18 ms leta hai — isliye ab sirf barKeys (insertion order) rakhte hain.
  const barEntry = (idx, key) => {
    let e = idx.bars.get(key);
    if (e) return e;
    e = { key, ff: [], gv: [] };
    idx.bars.set(key, e);
    idx.barKeys.push(key);
    return e;
  };

  /** Layer 1 — aggregated rows (instant, never blocks on barcode scans). */
  const LIMITS = { lightSoftMs: 1500, liveFallbackMs: 300, liveTtlMs: 60000, liveRetryMs: 2000 };   // itni der baad jo datasets aa chuke unse index banao; remaining aate hi index me judte hain (tests chhota karte hain)
  /** Sabhi promises ka intezaar — par `ms` se zyada nahi. Return: { name: { status, value|reason } } (pending wale missing). */
  function settleSoon(sources, ms) {
    const out = {};
    const tracked = Object.keys(sources).map((name) => Promise.resolve(sources[name]).then(
      (value) => { out[name] = { status: 'fulfilled', value }; },
      (reason) => { out[name] = { status: 'rejected', reason }; }
    ));
    let timer;
    const deadline = new Promise((resolve) => { timer = setTimeout(resolve, ms); });
    return Promise.race([Promise.all(tracked), deadline]).then(() => { clearTimeout(timer); return { ...out }; });
  }
  async function buildLight() {
    if (state.light) return state.light;
    if (state.lightPromise) return state.lightPromise;
    const generation = state.generation;
    state.lightPromise = (async () => {
      const idx = newIndex();
      let tick = 0;
      const sources = {
        // ⚡ Search cold-start: identity comes from GV Master directly. Do not block on large FF daily/EIR history.
        agents: FF.store.need('agents'), stockAgents: FF.store.need('stockAgents'), gvMaster: FF.gv.need('master'),
        gvReport: FF.gv.need('report'), gvStockAgent: FF.gv.need('stockAgent'), gvStockTl: FF.gv.need('stockTl'),
        // 🔎 FF REPORT: old/alt agent ID (ID column) · TL ID · TL mobile — search me bhi aayenge
        ffReport: (async () => {
          // Master Search/top-bar can open before the lazy Performance module exists.
          // Load it on demand so FF REPORT's canonical TL roster is indexed in both search bars.
          try {
            let P = FF.pages && FF.pages.performance;
            if (!P && FF.lazy && FF.lazy.need) await FF.lazy.need('performance');
            P = FF.pages && FF.pages.performance;
            if (P && P.ensureLoaded) await P.ensureLoaded();
            return P && P.agents ? (P.agents() || []) : [];
          } catch (err) {
            console.warn('Master Search FF REPORT index unavailable:', err && err.message);
            return [];
          }
        })()
      };
      const canMob = (() => { try { return !FF.auth || FF.auth.can('contacts'); } catch { return true; } })();
      const addAlias = (p, ...vals) => { if (!p) return; p.alias = p.alias || new Set(); vals.forEach((v) => { const t = clean(v); if (t && !/^na$/i.test(t)) p.alias.add(t); }); };
      const addMobile = (m, name, kind, tl) => { if (!canMob) return; const d = String(m || '').replace(/\D/g, '').slice(-10); if (d.length === 10) idx.mobiles.set(`${d}|${kind}|${normName(name)}`, { mobile: d, name: clean(name), kind, tl: clean(tl) }); };
      const rememberId = (p, id) => {
        const value = clean(id);
        if (!p || !value || /^na$/i.test(value)) return '';
        p.ids = p.ids || new Set(); p.ids.add(value);
        p.alias = p.alias || new Set(); p.alias.add(value);
        return value;
      };
      const rememberTlId = (p, id) => {
        const value = clean(id);
        if (!p || !value || /^na$/i.test(value)) return '';
        p.tlIds = p.tlIds || new Set(); p.tlIds.add(value);
        return value;
      };
      const indexId = (id, value) => {
        const raw = clean(id), key = normId(raw);
        if (!key || /^na$/i.test(raw)) return;
        const old = idx.ids.get(key);
        if (old && old.kind === value.kind && normName(old.name) === normName(value.name) && old.tl === value.tl) return;
        idx.ids.set(key, { ...value, id: raw });
      };
      const ingest = {};
      ingest.ffReport = async (rows) => {
        for (const a of rows || []) {
          if (++tick % 400 === 0) await U.breathe();
          const ap = person(idx, 'ff-agent', a.name || a.agentId, a.tlName, '', a.agentId || a.id);
          addAlias(ap, a.agentId, a.id, a.gvIdFound);
          [a.agentId, a.id].forEach((v) => { rememberId(ap, v); indexId(v, { name: clean(a.name || v), kind: 'ff-agent', tl: clean(a.tlName) }); });
          rememberTlId(ap, a.tlId);
          addMobile(a.mobile || (/^\d{10}$/.test(clean(a.agentId)) ? a.agentId : ''), a.name, 'ff-agent', a.tlName);
          if (clean(a.tlName) && FF.config.isRealTl(clean(a.tlName))) {
            const tp = person(idx, 'ff-tl', a.tlName, '', '', a.tlId);
            addAlias(tp, a.tlId, canMob ? a.tlMobile : '');
            rememberId(tp, a.tlId);
            indexId(a.tlId, { name: clean(a.tlName), kind: 'ff-tl' });
            addMobile(a.tlMobile, a.tlName, 'ff-tl', '');
          }
        }
      };
      // FF agents (EIR) — id + name + TL + ids
      ingest.agents = async (rows) => {
        for (const a of rows || []) {
          if (++tick % 400 === 0) await U.breathe();
          const p = person(idx, 'ff-agent', a.name || a.id, a.tlName, '', a.id);
          if (p) { p.bars = p.bars; p.issuanceN = (p.issuanceN || 0) + (Number(a.n) || 0); p.n += Number(a.n) || 0; rememberId(p, a.id); rememberTlId(p, a.tlId); }
          if (clean(a.id)) indexId(a.id, { name: clean(a.name || a.id), kind: 'ff-agent', tl: clean(a.tlName) });
          if (clean(a.tlName)) {
            const t = person(idx, 'ff-tl', a.tlName, '', '', a.tlId || '');
            if (t) { t.n += Number(a.n) || 0; rememberId(t, a.tlId); if (clean(a.tlId)) indexId(a.tlId, { name: clean(a.tlName), kind: 'ff-tl' }); }
          }
        }
      };
      // FF stock (agent × class) — IDs + TL from StockDataa
      ingest.stockAgents = async (rows) => {
        for (const r of rows || []) {
          if (++tick % 400 === 0) await U.breathe();
          const p = person(idx, 'ff-agent', r.agentName || r.agentId, r.tlName, r.cls, r.agentId);
          if (p) { p.n += Number(r.n) || 0; rememberId(p, r.agentId); rememberTlId(p, r.tlId); }
          if (clean(r.agentId)) indexId(r.agentId, { name: clean(r.agentName || r.agentId), kind: 'ff-agent', tl: clean(r.tlName) });
          if (clean(r.tlName)) {
            const t = person(idx, 'ff-tl', r.tlName, '', r.cls, r.tlId || '');
            rememberId(t, r.tlId);
            if (clean(r.tlId)) indexId(r.tlId, { name: clean(r.tlName), kind: 'ff-tl' });
          }
        }
      };
      // GV Master — agent id / name / TL id / TL name / GV unique id + name
      ingest.gvMaster = async (rows) => {
        for (const r of rows || []) {
          if (++tick % 400 === 0) await U.breathe();
          const p = person(idx, 'gv-agent', r.agentName || r.agentId, r.tlName, '', r.agentId);
          // GV Master: AGENT_ID is its UNIQUE_ID column. Retain all TL identifiers too:
          // column C (supervisor/TL ID) is the lookup alias, while column R (GV TL ID) is
          // the canonical team-attribution key used by GV issuance and stock profiles.
          if (p) { p.issuanceN = (p.issuanceN || 0) + 1; const cls = clean(r.cls); if (cls) p.classMap.set(cls, (p.classMap.get(cls) || 0) + 1); }
          newestName(p, r.agentName, r.date && +r.date);
          rememberId(p, r.agentId);
          rememberTlId(p, r.tlId);
          rememberTlId(p, r.gvTlId);
          rememberTlId(p, r.supervisorId);
          if (clean(r.agentId)) indexId(r.agentId, { name: clean(r.agentName || r.agentId), kind: 'gv-agent', tl: clean(r.tlName) });
          const tlIds = [r.tlId, r.gvTlId, r.supervisorId].filter((id) => clean(id));
          const tl = clean(r.tlName) ? person(idx, 'gv-tl', r.tlName, '', r.cls, r.tlId || r.gvTlId || r.supervisorId) : null;
          newestName(tl, r.tlName, r.date && +r.date);
          tlIds.forEach((id) => {
            rememberId(tl, id);
            indexId(id, { name: clean(r.tlName || id), kind: 'gv-tl' });
          });
          if (clean(r.gvUniqueId) || clean(r.gvUniqueName)) {
            const g = person(idx, 'gv-id', r.gvUniqueName || r.gvUniqueId, r.tlName, r.cls, r.gvUniqueId);
            if (g) g.n += 1;
            if (clean(r.gvUniqueId)) idx.ids.set(normId(r.gvUniqueId), { name: clean(r.gvUniqueName || r.gvUniqueId), kind: 'gv-id', tl: clean(r.tlName) });
          }
        }
      };
      // GV REPORT (agent + TL + supervisor ids)
      ingest.gvReport = async (rows) => {
        for (const r of rows || []) {
          if (++tick % 400 === 0) await U.breathe();
          const ap = person(idx, 'gv-agent', r.agentName || r.agentId, r.tlName, '', r.agentId);
          rememberId(ap, r.agentId); rememberTlId(ap, r.tlId); rememberTlId(ap, r.supervisorId);
          if (clean(r.agentId)) indexId(r.agentId, { name: clean(r.agentName || r.agentId), kind: 'gv-agent', tl: clean(r.tlName) });
          addAlias(ap, r.agentId, canMob ? r.mobile : '');
          addMobile(r.mobile, r.agentName || r.agentId, 'gv-agent', r.tlName);
          if (clean(r.tlName) && FF.config.isRealTl(clean(r.tlName))) {
            const tp = person(idx, 'gv-tl', r.tlName, '', '', clean(r.tlId || r.supervisorId));
            [r.tlId, r.supervisorId].forEach((id) => { rememberId(tp, id); if (clean(id)) indexId(id, { name: clean(r.tlName), kind: 'gv-tl' }); });
            addAlias(tp, canMob ? r.tlMobile : '');
          }
          if (r.tlMobile) addMobile(r.tlMobile, r.tlName, 'gv-tl', '');
        }
      };
      // GV stock (Tag Assignment aggregates)
      ingest.gvStockAgent = async (rows) => {
        for (const r of rows || []) {
          if (++tick % 400 === 0) await U.breathe();
          const p = person(idx, 'gv-agent', r.agentName || r.agentId, r.tlName, '', r.agentId);
          if (p) { p.n += Number(r.n) || 0; rememberId(p, r.agentId); rememberTlId(p, r.tlId); }
          if (clean(r.agentId)) indexId(r.agentId, { name: clean(r.agentName || r.agentId), kind: 'gv-agent', tl: clean(r.tlName) });
        }
      };
      ingest.gvStockTl = async (rows) => {
        for (const r of rows || []) {
          const p = person(idx, 'gv-tl', r.tlName, '', '', clean(r.tlId));
          rememberId(p, r.tlId);
          if (clean(r.tlId)) indexId(r.tlId, { name: clean(r.tlName || r.tlId), kind: 'gv-tl' });
        }
      };
      // Canonical order (pehle jaisa): jo datasets deadline tak aa gaye unhe isi order me jodo — slow dataset search ko nahi rokta.
      const ORDER = ['ffReport', 'agents', 'stockAgents', 'gvMaster', 'gvReport', 'gvStockAgent', 'gvStockTl'];
      const settled = await settleSoon(sources, LIMITS.lightSoftMs);
      for (const name of ORDER) if (settled[name] && settled[name].status === 'fulfilled') await ingest[name](settled[name].value);
      // v3.125.622 — Sheet4 (agent master) ke agents jinka stock/issuance nahi: unka bhi profile (search me aaye).
      const ingestRegistry = (rows) => {
        let added = 0;
        for (const r of rows || []) {
          const a = clean(r.a || r.b), nm = clean(r.n);
          if (!a || !nm || /^na$/i.test(a)) continue;
          if (idx.ids.has(normId(a))) continue;
          const p = person(idx, 'ff-agent', nm, r.tn, '', a);
          if (!p) continue;
          rememberId(p, a); if (clean(r.b) && clean(r.b) !== a) rememberId(p, r.b); rememberTlId(p, r.tid);
          indexId(a, { name: nm, kind: 'ff-agent', tl: clean(r.tn) });
          addMobile(r.mo, nm, 'ff-agent', r.tn);
          added++;
        }
        return added;
      };
      try { if (FF.aliases && FF.aliases.all) ingestRegistry(FF.aliases.all()); } catch { /* optional */ }
      indexLookups(idx);
      try {   // list abhi load nahi hui thi → aate hi jodo
        if (FF.aliases && FF.aliases.load && !(FF.aliases.all && FF.aliases.all().length)) FF.aliases.load().then(() => { if (generation !== state.generation) return; if (ingestRegistry(FF.aliases.all())) { indexLookups(idx); emit(); } }).catch(() => {});
      } catch { /* optional */ }
      if (generation !== state.generation) return state.light;
      state.light = idx;
      state.lightPromise = null;
      // Deadline tak jo nahi aaye (slow Google query) — aate hi index me jod do aur dropdown refresh; search pehle se chal rahi hai.
      const late = ORDER.filter((name) => !settled[name]);
      if (late.length) {
        idx.partial = true;
        let left = late.length;
        late.forEach((name) => {
          Promise.resolve(sources[name]).then(async (value) => { if (generation === state.generation) await ingest[name](value); }, () => {})
            .catch(() => {})
            .finally(() => { if (generation !== state.generation) return; indexLookups(idx); if (--left === 0) idx.partial = false; emit(); });
        });
      }
      emit();
      return idx;
    })().catch((err) => { if (generation === state.generation) state.lightPromise = null; throw err; });
    return state.lightPromise;
  }

  /** Layer 2 — barcode-level register (FF StockDataa + GV Tag Assignment). Background load. */
  async function buildFull() {
    if (state.full) return state.full;
    if (state.fullPromise) return state.fullPromise;
    // ⚡ insights.js ab lazy module hai — barcode register ke liye usko on-demand load karo.
    if (!FF.insights || !FF.insights.loadDetails) {
      if (!FF.lazy || !FF.lazy.inject) return null;
      await FF.lazy.inject('insights');
      if (!FF.insights || !FF.insights.loadDetails) return null;
    }
    const generation = state.generation;
    state.fullPromise = (async () => {
      const idx = state.light || await buildLight();
      const details = await FF.insights.loadDetails();
      const stamp = (d) => (d ? (d instanceof Date ? U.dateKey(d) : U.parseDate(d) ? U.dateKey(U.parseDate(d)) : '') : '');
      let tick = 0;
      const stop = async () => { if (++tick % 400) return false; await U.breathe(); return generation !== state.generation; };
      for (const r of details.stock || []) {
        if (await stop()) return state.full;
        const keys = [...new Set([r.barcode, r.tagId].map(normBar).filter(Boolean))];
        if (!keys.length) continue;
        const owner = clean(r.agentName || r.agentId);
        for (const key of keys) {
          const e = barEntry(idx, key);
          if (!e.ff.some((x) => normName(x.agentName) === normName(owner) && normId(x.agentId) === normId(r.agentId) && normId(x.tagId) === normId(r.tagId))) {
            e.ff.push({ barcode: key, tagId: clean(r.tagId), agentId: clean(r.agentId), agentName: owner, tlName: clean(r.tlName), cls: clean(r.cls), allocated: stamp(r.agentAllocatedAt || r.bcAllocatedAt), source: 'StockDataa' });
          }
          const p = person(idx, 'ff-agent', owner, r.tlName, r.cls, r.agentId);
          if (p) { p.bars.add(key); if (!p.last) p.last = stamp(r.agentAllocatedAt || r.bcAllocatedAt); }
          if (clean(r.tlName)) { const t = person(idx, 'ff-tl', r.tlName, '', r.cls, ''); if (t) t.bars.add(key); }
        }
      }
      for (const r of details.assignment || []) {
        if (await stop()) return state.full;
        const keys = [...new Set([r.serial, r.tagId].map(normBar).filter(Boolean))];
        if (!keys.length) continue;
        const owner = clean(r.agentName || r.agentId);
        for (const key of keys) {
          const e = barEntry(idx, key);
          if (!e.gv.some((x) => normId(x.gvId) === normId(r.gvUniqueId) && normName(x.agentName) === normName(owner) && normId(x.tagId) === normId(r.tagId))) {
            e.gv.push({ barcode: key, tagId: clean(r.tagId), agentId: clean(r.agentId), agentName: owner, tlName: clean(r.tlName), cls: clean(r.cls), gvId: clean(r.gvUniqueId), gvName: clean(r.gvUniqueName), allocated: stamp(r.allocatedAt), source: 'Tag Assignment' });
          }
          const p = person(idx, 'gv-agent', owner, r.tlName, r.cls, r.agentId);
          if (p) { p.bars.add(key); if (!p.last) p.last = stamp(r.allocatedAt); }
          if (clean(r.tlName)) { const t = person(idx, 'gv-tl', r.tlName, '', r.cls, ''); if (t) t.bars.add(key); }
          if (clean(r.gvUniqueName) || clean(r.gvUniqueId)) {
            const g = person(idx, 'gv-id', r.gvUniqueName || r.gvUniqueId, r.tlName, r.cls, r.gvUniqueId);
            if (g) g.bars.add(key);
          }
        }
      }
      // Index issued tags from GV Master too (they may no longer exist in the stock/assignment tabs).
      for (const r of details.rawMaster || []) {
        if (await stop()) return state.full;
        const keys = [...new Set([r.serial, r.tagId].map(normBar).filter(Boolean))];
        if (!keys.length) continue;
        const owner = clean(r.agentName || r.agentId);
        for (const key of keys) {
          const e = barEntry(idx, key);
          if (!e.gv.some((x) => x.source === 'GV Master' && normName(x.agentName) === normName(owner) && normId(x.tagId) === normId(r.tagId))) {
            e.gv.push({ barcode: key, tagId: clean(r.tagId), agentId: clean(r.agentId), agentName: owner, tlName: clean(r.tlName), cls: clean(r.cls), gvId: clean(r.gvUniqueId), gvName: clean(r.gvUniqueName), allocated: stamp(r.date), source: 'GV Master' });
          }
          const p = person(idx, 'gv-agent', owner, r.tlName, r.cls, r.agentId);
          if (p) { p.bars.add(key); if (!p.last) p.last = stamp(r.date); }
          if (clean(r.tlName)) { const t = person(idx, 'gv-tl', r.tlName, '', r.cls, ''); if (t) t.bars.add(key); }
        }
      }
      // EIR is FF's issue ledger: retain a tag lookup even when the tag is no longer in StockDataa.
      for (const r of details.eir || []) {
        if (await stop()) return state.full;
        const key = normBar(r.tagId);
        if (!key) continue;
        const e = barEntry(idx, key);
        const owner = clean(r.agentName || r.agentId);
        if (!e.ff.some((x) => x.source === 'EIR' && normId(x.tagId) === normId(r.tagId) && normId(x.agentId) === normId(r.agentId))) {
          e.ff.push({ barcode: key, tagId: clean(r.tagId), agentId: clean(r.agentId), agentName: owner, tlName: clean(r.tlName), cls: clean(r.cls), allocated: stamp(r.date), source: 'EIR' });
        }
        const p = person(idx, 'ff-agent', owner, r.tlName, r.cls, r.agentId);
        if (p) { p.bars.add(key); if (!p.last) p.last = stamp(r.date); }
        if (clean(r.tlName)) { const t = person(idx, 'ff-tl', r.tlName, '', r.cls, ''); if (t) t.bars.add(key); }
      }
      indexLookups(idx);
      if (generation !== state.generation) return state.full;
      idx.fullLoaded = true;
      state.full = idx;
      state.fullPromise = null;
      emit();
      return idx;
    })().catch((err) => {
      if (generation === state.generation) {
        state.fullPromise = null;
        state.fullError = String(err && (err.message || err) || 'Barcode register load failed');
        emit();
      }
      return state.light;
    });
    return state.fullPromise;
  }
  /** Kick the heavy layer off in the background (non-blocking) — suggestions upgrade automatically. */
  function warmFull(opts) {
    GVC.load();
    // 🏷️ Barcode register ke liye insights.js chahiye — wo ab lazy module hai, isliye pehle background
    // me load karo (topbar search khulte hi register bhi taiyaar ho jata hai).
    const ready = (name) => (typeof FF[name] !== 'undefined' ? Promise.resolve() : (FF.lazy && FF.lazy.inject ? FF.lazy.inject(name) : Promise.resolve()));
    ready('masterProfile').then(() => {
      // Har dataset aate hi dropdown / kundli refresh (pehle sab ke khatam hone tak "REPORT loading…" rehta tha).
      if (FF.masterProfile && FF.masterProfile.onData && !state.mpSub) state.mpSub = FF.masterProfile.onData(emit);
      if (FF.masterProfile && FF.masterProfile.warm) return FF.masterProfile.warm();
    }).then(emit).catch(() => {});
    // ⚠️ fullPromise ko yahan reset NAHI karte: har keystroke/render par warmFull() chalta hai, aur reset se
    // har call naya 2.3 lakh-row barcode build shuru kar deta tha (page hang). buildFull() khud dedupe karta hai.
    // ⚡ v3.125.16 — 3.5 lakh-row barcode register ab har page-load par auto nahi banta (server memory limit par restart
    //    hota tha → remaining boxes ko 502). Barcode search live lookup se hoti hai; register sirf `warmFull({ barcodes: true })` par.
    if (!(opts && opts.barcodes)) return;
    ready('insights').then(() => { if (!state.full && !state.fullPromise) return buildFull(); }).catch((err) => {
      state.fullError = String(err && (err.message || err) || 'Barcode register module load failed');
      emit();
    });
  }
  const MP = () => (FF.masterProfile && FF.masterProfile.supports ? FF.masterProfile : null);

  // 💸 v3.90 — GV agent / TL ka latest commission (Settings → "GV agent commission box"). Server ek chhota map deta hai
  // (agent ID → latest commission, TL ID → max/min); ek baar load, phir har jagah sync + instant (dropdown, kundli, profile box).
  const GVC = {
    data: null, promise: null, failAt: 0,
    load(force) {
      if (!force && this.data) return Promise.resolve(this.data);
      if (this.promise) return this.promise;
      if (!force && this.failAt && Date.now() - this.failAt < 60e3) return Promise.resolve(null);
      if (!FF.auth || !FF.auth.api || !FF.auth.user) return Promise.resolve(null);
      this.promise = FF.auth.api('/api/gv-agent-commission' + (force ? '?fresh=1' : '')).then((d) => {
        this.data = d && d.ok && d.enabled !== false ? d : null;
        if (!this.data) this.failAt = Date.now();
        this.fill(document);
        return this.data;
      }).catch(() => { this.failAt = Date.now(); return null; }).finally(() => { this.promise = null; });
      return this.promise;
    },
    isGv: (p) => /^gv/.test(String((p && p.kind) || '')),
    idOf: (id) => String(id || '').trim().toUpperCase(),
    entry(id, isTl) {
      const d = this.data, k = this.idOf(id);
      if (!d || !k) return null;
      const a = d.agents && d.agents[k], t = isTl && d.tls && d.tls[k];
      if (!a && !t) return null;
      const amount = Math.max(a ? a.a : 0, t ? t.max : 0);
      return { amount, date: a ? a.d : '', min: t ? t.min : (a ? a.a : 0), n: t ? t.n : 0, own: !!a };
    },
    money(v) { const d = this.data || {}; return `${d.currency === undefined ? '₹' : d.currency}${U.fmt(v)}${d.suffix === undefined ? '/tag' : d.suffix}`; },
    text(id, isTl) {
      const d = this.data, e = this.entry(id, isTl);
      if (!d) return '';
      return `${d.label || 'VC4'} max ${e ? this.money(e.amount) : '—'}`;
    },
    subText(p) { return this.isGv(p) && this.data ? (this.entry(p.sub || p.id, /tl$/.test(String(p.kind || ''))) ? `💸 ${this.text(p.sub || p.id, /tl$/.test(String(p.kind || '')))}` : '') : ''; },
    inner(id, isTl, mode) {
      if (!this.data) return mode === 'val' ? '…' : mode === 'sub' ? 'loading…' : '💸 …';
      const e = this.entry(id, isTl), d = this.data;
      if (mode === 'val') return e ? this.money(e.amount) : '<span class="dim">—</span>';
      if (mode === 'sub') {
        if (!e) return `${esc(d.label || 'VC4')} · no commission record found for this ID`;
        const bits = [`${esc(d.label || 'VC4')} max · latest commission`];
        if (isTl && e.n) bits.push(`${U.fmt(e.n)} agents · ${this.money(e.min)} – ${this.money(e.amount)}`);
        if (e.date) bits.push(`as of ${esc(e.date)}`);
        return bits.join(' · ');
      }
      return `💸 ${esc(this.text(id, isTl))}`;
    },
    chip(p) {
      if (!this.isGv(p)) return '';
      const id = p.sub || p.id || '', isTl = /tl$/.test(String(p.kind || ''));
      if (!id) return '';
      return ` <span class="gvc-chip" data-gvc="${esc(this.idOf(id))}|${isTl ? 1 : 0}" data-gvc-mode="chip" title="GV Master · latest commission (from product ID)">${this.inner(id, isTl, 'chip')}</span>`;
    },
    boxHtml(pr, isTl) {
      const id = pr && pr.id;
      if (!id) return '';
      const key = `${esc(this.idOf(id))}|${isTl ? 1 : 0}`;
      return `<div class="mp-kpi msp-kpi k12 gvc-box" title="GV Master · latest commission for the product ID"><small>💸 Commission</small><b class="gvc-val" data-gvc="${key}" data-gvc-mode="val">${this.inner(id, isTl, 'val')}</b><em class="gvc-sub" data-gvc="${key}" data-gvc-mode="sub">${this.inner(id, isTl, 'sub')}</em></div>`;
    },
    fill(root) {
      if (!root || !root.querySelectorAll) return;
      root.querySelectorAll('[data-gvc]').forEach((el) => {
        const [id, tl] = String(el.dataset.gvc || '').split('|');
        el.innerHTML = this.inner(id, tl === '1', el.dataset.gvcMode || 'chip');
      });
    }
  };
  // ⚡ v3.125.88 — har call par 3,700 ka naya array nahi (suggest me 14+ baar bulaya jaata tha)
  const apCache = { m: null, n: -1, list: [] };
  const allPeople = () => { const m = (state.full || state.light || {}).people; if (!m) return []; if (apCache.m !== m || apCache.n !== m.size) { apCache.m = m; apCache.n = m.size; apCache.list = [...m.values()]; } return apCache.list; };
  const personByKey = (key) => ((state.full || state.light || {}).people || new Map()).get(key) || null;
  const personKey = (p) => `${p.kind}|${normName(p.name)}|${normId(p.sub || p.id || [...(p.ids || [])][0] || '')}`;

  // ---------------------------------------------------------------- identity resolver
  /**
   * Canonical person resolver:
   * - exact ID ka authoritative channel idx.ids me already indexed hota is (GV Master ke IDs last me ingest hote hain).
   * - FF row me gvIdFound / alias ho aur wahi ID GV canonical registry me ho to GV person return karo.
   * - same-name duplicates ko bina identity proof ke merge nahi karta.
   */
  /** 🛡 v3.125.226 — do naam ek hi insaan ke lagte hain? (APS / FF / DT / JI jaise suffix hata kar, koi asli shabd common ho).
   *  FF REPORT ka "GV ID Found" kabhi galat hota hai (Ashish Yadav Aps → APS020683 = RAKESH YADAV) — naam na mile to merge nahi. */
  const NAME_STOP = new Set(['APS', 'FF', 'GV', 'DT', 'JI', 'MR', 'MRS', 'SHRI', 'KUMAR', 'SINGH', 'BHAI', 'BEN', 'US', 'SS', 'JS', 'CN', 'KS', 'NA']);
  function sameHuman(a, b) {
    const tok = (x) => normName(x).toUpperCase().split(/[^A-Z]+/).filter((w) => w.length >= 3 && !NAME_STOP.has(w));
    const A = tok(a), B = new Set(tok(b));
    if (!A.length || !B.size) return normName(a) === normName(b);
    // pehla naam milna chahiye (sirf surname "YADAV" common hona kaafi nahi: Ashish Yadav ≠ Rakesh Yadav)
    const Bl = [...B];
    if (A[0] === Bl[0]) return true;
    // "SONUKHAN FST" ↔ "sonu khan": jude hue naam
    const ja = A.join(''), jb = Bl.join('');
    return (ja.length >= 6 && (ja.startsWith(jb) || jb.startsWith(ja))) || (A[0].length >= 5 && jb.startsWith(A[0])) || (Bl[0].length >= 5 && ja.startsWith(Bl[0]));
  }
  function canonicalPerson(p, idx) {
    if (!p || !idx) return p;
    // A GV person that is both agent and TL keeps its own kind (separate suggestion rows).
    if (/^gv-(agent|tl)$/.test(String(p.kind || ''))) return p;
    const ids = new Set([p.sub, ...(p.ids || []), ...(p.alias || [])].map(normId).filter((x) => x && x.length >= 4));
    for (const id of ids) {
      const canonical = idx.ids && idx.ids.get(id);
      if (!canonical || !/^gv-/.test(String(canonical.kind || ''))) continue;
      if (!sameHuman(p.name, canonical.name)) continue;      // galat "GV ID Found" → FF agent ko kisi aur ke GV card me mat chhupao
      const gv = [...idx.people.values()].find((x) => /^gv-agent$|^gv-tl$/.test(String(x.kind || ''))
        && normName(x.name) === normName(canonical.name || p.name)
        && ([x.sub, ...(x.ids || []), ...(x.alias || [])].map(normId).includes(id)));
      if (gv) return gv;
    }
    return p;
  }

  function canonicalPeople(list, idx, askedNi) {
    const out = [], seen = new Set();
    for (const p of list || []) {
      // v3.125.622 — FF agent ki apni ID (jaise 18-digit) type ki ho to FF card hi rahe, GV card se replace na ho.
      const keepFf = askedNi && askedNi.length >= 8 && /^ff-/.test(String(p.kind || '')) && normId(p.sub || '') === askedNi;
      const cp = keepFf ? p : canonicalPerson(p, idx);
      const key = `${cp.kind}|${normName(cp.name)}|${normId(cp.sub || '')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(cp);
    }
    return out;
  }

  // ---------------------------------------------------------------- query
  // ⚡ v3.125.11 — Live barcode lookup: poora register (3.5 lakh barcodes, 4 sheets) load hone me 1-3 min lagta hai,
  // tab tak barcode search khali dikhti thi. Ab typed barcode/tag ke liye 4 chhoti targeted queries (1-9 s) chalti hain
  // aur register ready hote hi normal index le leta hai.
  const live = { map: new Map(), order: [] };
  // ⚡ v3.125.40 — Browser snapshot: poora barcode/tag register (StockDataa + Tag Assignment) IndexedDB me.
  // Type karte hi browser me hi dhoondo (~1 ms) — server restart ho ya Google slow, result turant. Har 20 min background refresh.
  const SNAP = {
    ready: false, at: 0, lines: null, keys: '', kStarts: null, loading: null, nextTry: 0,
    REFRESH_MS: 20 * 60e3,
    idb(mode, fn) {
      return new Promise((resolve) => {
        try {
          if (typeof indexedDB === 'undefined') return resolve(null);
          const rq = indexedDB.open('ffdash-snap', 1);
          rq.onupgradeneeded = () => { try { rq.result.createObjectStore('kv'); } catch { /* ignore */ } };
          rq.onerror = () => resolve(null);
          rq.onsuccess = () => {
            try {
              const db = rq.result, tx = db.transaction('kv', mode), st = tx.objectStore('kv');
              const r = fn(st);
              tx.oncomplete = () => { db.close(); resolve(r && 'result' in r ? r.result : true); };
              tx.onerror = tx.onabort = () => { db.close(); resolve(null); };
            } catch { resolve(null); }
          };
        } catch { resolve(null); }
      });
    },
    use(text) {
      const body = String(text || '');
      const m = /^#at\t(\d+)\n/.exec(body);
      if (!m) return false;
      const lines = body.slice(m[0].length).split('\n').filter(Boolean);
      const keyLines = lines.map((l) => { const f = l.split('\t', 4); return `${f[1] || ''} ${f[3] || ''}`; });
      const kStarts = new Int32Array(keyLines.length + 1);
      let pos = 0;
      for (let i = 0; i < keyLines.length; i++) { kStarts[i] = pos; pos += keyLines[i].length + 1; }
      kStarts[keyLines.length] = pos;
      Object.assign(SNAP, { lines, keys: keyLines.join('\n'), kStarts, at: Number(m[1]), ready: lines.length > 0 });
      live.map.clear(); live.order.length = 0;
      return SNAP.ready;
    },
    /** IndexedDB se turant load, phir server se naya (old / missing ho to). */
    ensure() {
      if (SNAP.loading || !(FF.auth && FF.auth.api)) return SNAP.loading;
      SNAP.loading = (async () => {
        if (!SNAP.ready) { const t = await SNAP.idb('readonly', (st) => st.get('barcodes')); if (t) { SNAP.use(t); emit(); } }
        if (SNAP.ready && Date.now() - SNAP.at < SNAP.REFRESH_MS) return;
        if (Date.now() < SNAP.nextTry) return;
        try {
          const r = await fetch(`/api/barcode-snapshot${SNAP.at ? `?at=${SNAP.at}` : ''}`, { credentials: 'same-origin', headers: FF.auth.headers ? FF.auth.headers() : {} });
          const ct = r.headers.get('content-type') || '';
          if (!r.ok) throw new Error('HTTP ' + r.status);
          if (/json/.test(ct)) { const d = await r.json(); SNAP.nextTry = Date.now() + (d && d.same ? SNAP.REFRESH_MS : 45e3); return; }
          const text = await r.text();
          if (SNAP.use(text)) { await SNAP.idb('readwrite', (st) => st.put(text, 'barcodes')); emit(); }
        } catch { SNAP.nextTry = Date.now() + 60e3; }
      })().finally(() => { SNAP.loading = null; });
      return SNAP.loading;
    },
    lineOf(p) { let lo = 0, hi = SNAP.lines.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (SNAP.kStarts[m] <= p) lo = m; else hi = m - 1; } return lo; },
    /** v3.125.1094 — a barcode that is not there: the ones it was probably meant to be (one digit wrong, two digits swapped, one missing or extra) */
    near(query, limit = 8) {
      if (!SNAP.ready) return [];
      const b = String(query || '').replace(/\D/g, ''); if (b.length < 12) return [];
      if (!SNAP.byBar || SNAP.byBarAt !== SNAP.at) { const m = new Map(); SNAP.lines.forEach((l, i) => { const f = l.split('\t', 4); if (f[2]) m.set(f[2].replace(/\D/g, ''), i); }); SNAP.byBar = m; SNAP.byBarAt = SNAP.at; }
      const M = SNAP.byBar; if (M.has(b)) return [];
      const seen = new Set(), out = [], tryIt = (x, how) => { if (seen.has(x) || x === b) return; seen.add(x); const i = M.get(x); if (i != null && out.length < limit) out.push({ barcode: x, how, row: SNAP.lines[i].split('\t') }); };
      for (let i = 0; i < b.length; i++) for (let d = 0; d <= 9; d++) { const c = String(d); if (c !== b[i]) tryIt(b.slice(0, i) + c + b.slice(i + 1), `digit ${i + 1} is ${c}`); }
      for (let i = 0; i + 1 < b.length; i++) if (b[i] !== b[i + 1]) tryIt(b.slice(0, i) + b[i + 1] + b[i] + b.slice(i + 2), `digits ${i + 1}–${i + 2} swapped`);
      for (let i = 0; i < b.length; i++) tryIt(b.slice(0, i) + b.slice(i + 1), `one digit extra`);
      for (let i = 0; i <= b.length; i++) for (let d = 0; d <= 9; d++) tryIt(b.slice(0, i) + d + b.slice(i), `one digit missing`);
      return out;
    },
    /** query → rows [ch, key, barcode, tagId, cls, day, agent, agentId, tl, inStock] (exact barcode / tag pehle). */
    find(query, limit = 30) {
      if (!SNAP.ready) return null;
      const raw = String(query || '').trim();
      const hex = /[a-f]/i.test(raw.replace(/[^0-9a-z]/gi, ''));
      const needle = hex ? raw.toUpperCase().replace(/[^0-9A-Z]/g, '') : raw.replace(/\D/g, '').replace(/^0+/, '');
      if (needle.length < 4) return [];
      const keys = SNAP.keys, out = [], seen = new Set();
      const addAt = (p) => { const i = SNAP.lineOf(p); if (!seen.has(i)) { seen.add(i); out.push(SNAP.lines[i].split('\t')); } return i; };
      const exact = (tok, off) => { let p = keys.indexOf(tok); while (p >= 0 && out.length < limit) { const at = p + off; if (at === 0 || keys[at - 1] === '\n' || keys[at - 1] === ' ') addAt(at); p = keys.indexOf(tok, p + tok.length); } };
      exact(`${needle} `, 0); exact(` ${needle}\n`, 1);
      if (out.length < limit && keys.endsWith(` ${needle}`)) addAt(keys.length - needle.length);
      let p = keys.indexOf(needle);
      while (p >= 0 && out.length < limit) { const i = addAt(p); p = keys.indexOf(needle, SNAP.kStarts[i + 1]); }
      return out;
    }
  };
  // Long barcode/tag input can use the fast lane without waiting for the people/REPORT index.
  // Already-known person IDs stay in the person flow (including long numeric legacy IDs).
  function isBarcodeQuery(q) {
    const key = normBar(q), idx = state.full || state.light;
    if (/^\+\d/.test(clean(q)) || /^91[6-9]\d{9}$/.test(key)) return false; // mobile with country code
    return (/^\d{12,16}$/.test(key) || (/^[0-9A-F]{12,}$/i.test(key) && /[A-F]/i.test(key) && /\d/.test(key)))
      && !(idx && idx.ids.has(normId(q)));
  }
  const liveSafe = (q) => String(q || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function liveLookup(query) {
    const key = normBar(query);
    if (key.length < 4 || !/\d/.test(query)) return null;
    let rec = live.map.get(key);
    if (rec && (rec.pending || Date.now() - rec.at < (rec.failed ? LIMITS.liveRetryMs : LIMITS.liveTtlMs))) return rec;
    const D = FF.data, c = FF.config || {};
    const hasApi = !!(FF.auth && FF.auth.api);
    if ((!D || !D.query) && !hasApi) return null;
    rec = { key, pending: true, entries: new Map(), failed: 0, at: Date.now() };
    if (live.map.has(key)) live.order.splice(live.order.indexOf(key), 1);
    live.map.set(key, rec); live.order.push(key);
    if (live.order.length > 30) live.map.delete(live.order.shift());
    // ⚡ Browser snapshot me mila → turant (koi network nahi). Na mile to neeche server / sheet / EIR (issued tag).
    const local = SNAP.find(query, 30);
    if (local && local.length) {
      const clsL = (v) => (FF.gv && FF.gv.normClass ? FF.gv.normClass(v) : v);
      const dayIso = (d) => (Number(d) ? new Date(Number(d) * 86400e3).toISOString().slice(0, 10) : '');
      local.forEach((f) => {
        const k = normBar(f[2] || f[3]); if (!k) return;
        let en = rec.entries.get(k); if (!en) { en = { key: k, ff: [], gv: [] }; rec.entries.set(k, en); }
        const r = { barcode: k, tagId: clean(f[3]), agentId: clean(f[7]), agentName: clean(f[6]) || clean(f[7]), tlName: clean(f[8]), cls: clsL(f[4]), allocated: dayIso(f[5]) };
        if (f[0] === 'gv') en.gv.push({ ...r, source: 'Tag Assignment' }); else en.ff.push({ ...r, source: 'StockDataa' });
      });
      rec.pending = false; rec.instantHit = true; rec.local = true; rec.at = Date.now();
      return rec;
    }
    // ⚡ v3.125.308 — GV Master memory me load ho to turant (koi network nahi): issued tag ka agent / VRN / date foran dikhe.
    //   Network wali search neeche bhi chalti hai (poori history ke liye); duplicate row mergeTagEntries hata deta hai.
    try {
      const mr = FF.gv && FF.gv.masterRows ? FF.gv.masterRows() : null;
      if (mr && mr.length && key.length >= 8) {
        const stamp2 = (d, tm) => `${d instanceof Date ? d.toISOString().slice(0, 10) : clean(d)}${tm ? ' ' + tm : ''}`;
        let n = 0;
        for (let i = mr.length - 1; i >= 0 && n < 5; i--) {
          const x = mr[i];
          if (normBar(x.serial) !== key && normBar(x.tagId) !== key) continue;
          n++;
          const k = normBar(x.serial) || normBar(x.tagId);
          let en = rec.entries.get(k); if (!en) { en = { key: k, ff: [], gv: [] }; rec.entries.set(k, en); }
          en.gv.push({ issued: true, barcode: k, tagId: clean(x.tagId), agentId: clean(x.agentId), agentName: clean(x.agentName) || clean(x.agentId), tlName: clean(x.tlName), cls: clean(x.cls), vrn: clean(x.vrn), customer: clean(x.customer), status: clean(x.status), gvId: clean(x.gvUniqueId), gvName: clean(x.gvUniqueName), allocated: stamp2(x.date, x.time), source: 'GV Master' });
        }
      }
    } catch { /* optional */ }
    // Sheet me barcode dash ke saath bhi hota hai (608116-011-0558357) — raw aur bina-dash dono roop dhoondo.
    const raw = String(query || '').trim().toLowerCase().replace(/[^a-z0-9\-\/ ]/g, '');
    const needles = [...new Set([key.toLowerCase(), liveSafe(query), raw].filter((x) => x && x.length >= 4))];
    const s = c.stock || {}, a = (c.gv && c.gv.assignment) || {}, e = c.eir || {};
    const gen = state.generation;
    // Format dekh kar sirf zaroori column scan karo (kam conditions = tez query):
    //   • 608116-011-… ya sirf digits → barcode/serial column (EIR me barcode nahi hota → EIR skip)
    //   • hex tag ID (34161FA8…)     → tag ID column
    const kindOf = /[a-z]/i.test(key) ? 'tag' : (/-/.test(String(query)) || /^60\d{4}/.test(key)) ? 'barcode' : 'both';
    const pick = (barCol, tagCol) => (kindOf === 'tag' ? [tagCol] : kindOf === 'barcode' ? [barCol] : [barCol, tagCol]);
    const add = (barcode, rowFn) => {
      const k = normBar(barcode); if (!k) return;
      let en = rec.entries.get(k); if (!en) { en = { key: k, ff: [], gv: [] }; rec.entries.set(k, en); }
      rowFn(en, k);
    };
    const find = (sheet, cols, idCols, onRow) => {
      if (!D || !D.query) { rec.failed++; return Promise.resolve(); }
      const list = [...new Set(cols.filter(Boolean))];
      const cond = idCols.filter(Boolean).flatMap((col) => needles.map((n) => `lower(${col}) contains '${n}'`)).join(' or ');
      if (!list.length || !cond) return Promise.resolve();
      const idx = new Map(list.map((col, i) => [col, i]));
      const val = (row, col) => { const i = idx.get(col); return i === undefined ? '' : clean(D.identifierText ? D.identifierText(row[i]) : D.cellText(row[i])); };
      const txt = (row, col) => { const i = idx.get(col); return i === undefined ? '' : clean(D.cellText(row[i])); };
      // Server gviz gate `limit ≤ 200` wali queries ko queue ke aage rakhta hai (bade register pages ke peeche nahi atakti).
      return D.query(sheet, `select ${list.join(', ')} where ${cond} limit 40`, { timeoutMs: 40000 })
        .then((t) => { if (gen === state.generation && !rec.instantHit) (t.rows || []).forEach((row) => onRow(row, val, txt)); })
        .catch(() => { if (!rec.instantHit) rec.failed++; })
        .finally(() => { if (gen === state.generation) emit(); });
    };
    const cls = (v) => (FF.gv && FF.gv.normClass ? FF.gv.normClass(v) : v);
    const eirOnly = () => (kindOf === 'barcode' ? Promise.resolve() : find(e.sheet || 'EIR', [e.tagId, e.agentId, e.agentName, e.tlName, e.cls, e.date, e.vrn, e.time], [e.tagId], (row, val, txt) => {
      add(val(row, e.tagId), (en, k) => en.ff.push({ issued: true, vrn: val(row, e.vrn), barcode: k, tagId: val(row, e.tagId), agentId: val(row, e.agentId), agentName: txt(row, e.agentName) || val(row, e.agentId), tlName: txt(row, e.tlName), cls: txt(row, e.cls), allocated: [txt(row, e.date), e.time ? U.clock12(txt(row, e.time)) : ''].filter(Boolean).join(' '), source: 'EIR' }));
    }));
    // 🟩 v3.125.308 — stock not found in = issue ho chuka ho sakta hai. GV Master me sno (barcode) / tag ID se dhoondo —
    //   mile to "✅ Issued" + VRN / customer / date ke saath. (EIR me barcode column nahi hota; hex tag ID par EIR bhi chalta hai.)
    const gm = (c.gv && c.gv.master) || {};
    const gvMasterOnly = () => (!gm.serial && !gm.tagId ? Promise.resolve() : find(gm.tab || 'GV Master', [gm.serial, gm.tagId, gm.vrn, gm.uniqueId, gm.agentName, gm.tlName, gm.cch, gm.vClass, gm.customer, gm.status, gm.date, gm.time, gm.gvUniqueId, gm.gvUniqueName], pick(gm.serial, gm.tagId), (row, val, txt) => {
      add(val(row, gm.serial) || val(row, gm.tagId), (en, k) => en.gv.push({ issued: true, barcode: k, tagId: val(row, gm.tagId), agentId: val(row, gm.uniqueId), agentName: txt(row, gm.agentName) || val(row, gm.uniqueId), tlName: txt(row, gm.tlName), cls: cls(txt(row, gm.cch) || txt(row, gm.vClass)), vrn: txt(row, gm.vrn), customer: txt(row, gm.customer), status: txt(row, gm.status), gvId: txt(row, gm.gvUniqueId), gvName: txt(row, gm.gvUniqueName), allocated: [txt(row, gm.date), U.clock12(txt(row, gm.time)) || txt(row, gm.time)].filter(Boolean).join(' '), source: 'GV Master' }));
    }));
    let apiPending = hasApi, sheetFinished = false;
    const done = () => { rec.pending = apiPending && !rec.instantHit; if (!rec.pending) rec.at = Date.now(); if (gen === state.generation) emit(); };
    // Prefer the small server index. If the request is slow, start sheet fallback promptly,
    // but KEEP listening for its response: a late index hit must still paint immediately.
    let sheetStarted = false;
    let fallbackTimer;
    if (hasApi) {
      fallbackTimer = setTimeout(sheetSearch, LIMITS.liveFallbackMs);
      let instant;
      try { instant = FF.auth.api(`/api/barcode-lookup?q=${encodeURIComponent(String(query || '').trim())}&limit=30`); }
      catch { instant = Promise.resolve(null); }
      Promise.resolve(instant).catch(() => null).then((d) => {
        clearTimeout(fallbackTimer);
        apiPending = false;
        if (gen !== state.generation) return;
        if (d && d.ok && (d.rows || []).length) {
          if (!d.pending) { rec.instantHit = true; rec.failed = 0; rec.entries.clear(); }
          d.rows.forEach((r) => {
            const rowRec = { tagId: clean(r.tagId), agentId: clean(r.agentId), agentName: clean(r.agent) || clean(r.agentId), tlName: clean(r.tl), cls: cls(r.cls), allocated: clean(r.date) };
            add(r.barcode || r.tagId, (en, k) => (r.ch === 'gv' ? en.gv.push({ barcode: k, ...rowRec, source: 'Tag Assignment' }) : en.ff.push({ barcode: k, ...rowRec, source: 'StockDataa' })));
          });
          if (!d.pending) { done(); return; }
          emit(); // use a ready channel immediately while the missing channel falls back
        }
        if (d && d.ok && !d.pending) {
          // A stock miss can still be an issued tag. Never make a barcode wait for EIR.
          if (!sheetStarted) { rec.instantMiss = true; Promise.all([eirOnly(), gvMasterOnly()]).finally(done); }
          else if (sheetFinished) done();
          return;
        }
        sheetSearch();
        if (sheetFinished) done();
      });
    } else sheetSearch();
    return rec;
    function sheetSearch() {
      if (sheetStarted || gen !== state.generation || rec.instantHit) return;
      sheetStarted = true;
      Promise.all([
        find(s.sheet || 'StockDataa', [s.barcode, s.tagId, s.agentId, s.agentName, s.tlName, s.cls, s.agentAllocatedAt, s.bcAllocatedAt], pick(s.barcode, s.tagId), (row, val, txt) => {
          [val(row, s.barcode) || val(row, s.tagId)].forEach((b) => add(b, (en, k) => en.ff.push({ barcode: k, tagId: val(row, s.tagId), agentId: val(row, s.agentId), agentName: txt(row, s.agentName) || val(row, s.agentId), tlName: txt(row, s.tlName), cls: cls(txt(row, s.cls)), allocated: txt(row, s.agentAllocatedAt) || txt(row, s.bcAllocatedAt), source: 'StockDataa' })));
        }),
        find('Tag Assignment', [a.serial, a.tagId, a.agentId, a.agentName, a.tlName, a.cls, a.gvUniqueId, a.gvUniqueName, a.allocatedAt], pick(a.serial, a.tagId), (row, val, txt) => {
          [val(row, a.serial) || val(row, a.tagId)].forEach((b) => add(b, (en, k) => en.gv.push({ barcode: k, tagId: val(row, a.tagId), agentId: val(row, a.agentId), agentName: txt(row, a.agentName) || val(row, a.agentId), tlName: txt(row, a.tlName), cls: cls(txt(row, a.cls)), gvId: txt(row, a.gvUniqueId), gvName: txt(row, a.gvUniqueName), allocated: txt(row, a.allocatedAt), source: 'Tag Assignment' })));
        }),
        eirOnly(),
        gvMasterOnly()
      ]).finally(() => { sheetFinished = true; done(); });
    }
  }

  /** v3.125.14 — Ek tag ke do keys (barcode + tag ID) index me alag entries hain; result me ek hi row dikhao.
      Row ka key hamesha barcode/serial (agar mile), tag ID apne column me rehta hai. Index entries mutate nahi hote. */
  function mergeTagEntries(tags) {
    const groups = new Map(), order = [];
    const recKey = (x) => [x.source, normName(x.agentName), normId(x.agentId), normId(x.tagId), normId(x.gvId)].join('|');
    for (const t of tags) {
      const recs = [...(t.ff || []), ...(t.gv || [])];
      const tid = normBar((recs.find((x) => x && x.tagId) || {}).tagId);
      const barcodeKey = normBar((recs.find((x) => x && x.barcode && normBar(x.barcode) !== tid) || {}).barcode);
      const id = tid || t.key;
      let g = groups.get(id);
      if (!g) { g = { key: t.key, ff: [], gv: [], seen: new Set(), tid }; groups.set(id, g); order.push(g); }
      if (t.key !== tid) g.key = t.key; else if (g.key === tid && barcodeKey) g.key = barcodeKey;
      for (const side of ['ff', 'gv']) for (const x of t[side] || []) { const k = side + recKey(x); if (!g.seen.has(k)) { g.seen.add(k); g[side].push(x); } }
    }
    return order.map((g) => ({ key: g.key, ff: g.ff, gv: g.gv }));
  }

  const MSP_DET = { paint: null };   // v3.125.776 — latest card painter (an address lookup started by an earlier render still repaints)
  const ADDR_CACHE = new Map();   // v3.125.321 — agent address (Master Search card)
  // 🧑‍💼 v3.125.413 — roz raat server par bana Address pack: ek baar aata hai (ETag), phir har profile ka address browser me turant.
  const ADDR_PACK = { state: 'idle', p: null, ff: null, byId: new Map(), byMob: new Map(), byName: new Map(), at: 0, day: '' };
  const packNorm = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  function addrPackLoad() {
    if (ADDR_PACK.p) return ADDR_PACK.p;
    ADDR_PACK.state = 'loading';
    ADDR_PACK.p = (async () => {
      for (let k = 0; k < 8; k++) {
        let r = null;
        try { r = await fetch('/api/profile-pack', { credentials: 'same-origin', cache: 'no-cache' }); } catch { r = null; }
        if (!r || !r.ok) { await new Promise((ok) => setTimeout(ok, 3000)); continue; }
        const j = await r.json();
        if (j.pending) { await new Promise((ok) => setTimeout(ok, j.retryAfterMs || 5000)); continue; }
        const idx = { byId: new Map(), byMob: new Map(), byName: new Map() };
        const put = (m, key, row) => { if (!key) return; const a = m.get(key); if (a) a.push(row); else m.set(key, [row]); };
        (j.addr || []).forEach((a) => {
          const row = { channel: a[0], id: a[1], name: a[2], mobile: a[3], address: a[4], pincode: a[5], tl: a[6], src: a[7] || 'Address' };
          put(idx.byId, `${row.channel}|${packNorm(row.id)}`, row);
          const m10 = String(row.mobile || '').replace(/\D/g, '').slice(-10); if (m10.length === 10) put(idx.byMob, `${row.channel}|${m10}`, row);
          put(idx.byName, `${row.channel}|${packNorm(row.name)}`, row);
        });
        Object.assign(ADDR_PACK, idx, { state: 'ready', at: j.at || 0, day: j.day || '', none: !!j.none });
        return true;
      }
      ADDR_PACK.state = 'failed'; ADDR_PACK.p = null; return false;
    })();
    return ADDR_PACK.p;
  }
  function addrPackFind(ch, id, mob, name) {
    if (ADDR_PACK.state !== 'ready') return null;
    const pick = (a) => (a && a.length ? a : null);
    let r = id ? pick(ADDR_PACK.byId.get(`${ch}|${packNorm(id)}`)) : null;
    if (!r && mob && mob.length === 10) r = pick(ADDR_PACK.byMob.get(`${ch}|${mob}`));
    if (!r && name) { const a = ADDR_PACK.byName.get(`${ch}|${packNorm(name)}`); if (a && a.length === 1) r = a; }
    return r ? r.map((x) => ({ ...x })) : [];
  }
  function search(q) {
    const idx = state.full || state.light;
    // v3.125.283 — "varsha kanwar TL" / "TL varsha" / "ramesh agent" → role shabd hata ke naam se dhoondo, sirf wahi role
    //    (lekin agar poora text kisi ke NAAM me hai — jaise "Naya Agent" — to role shabd mat hatao)
    let roleWant = '';
    let query = clean(q);
    const roleRx = /(^|\s)(tl|t\.l\.?|team\s*leader|agent)(?=\s|$)/i;
    const rm = roleRx.exec(query);
    if (rm && query.replace(roleRx, ' ').trim().length >= 2) {
      const full = normName(query);
      const idx0 = state.full || state.light;
      const pool = idx0 ? (idx0.personGrams ? (idx0.personGrams.get(full.slice(0, 2)) || []) : idx0.people.values()) : [];
      let nameHit = false;
      for (const p of pool) { if (normName(p.name || '').includes(full)) { nameHit = true; break; } }
      if (!nameHit) { roleWant = /agent/i.test(rm[2]) ? 'agent' : 'tl'; query = clean(query.replace(roleRx, ' ')); }
    }
    const out = { q: query, people: [], tags: [], ids: [], heavy: !!(state.full && state.full.fullLoaded), matched: 0 };
    if (!query) return out;
    const nql = query.toLowerCase();
    const nn = normName(query);
    const ni = normId(query);
    const barcodeQuery = normBar(query);
    const wantsTags = barcodeQuery.length >= 4 && /\d/.test(query);

    // people by name / TL / id / GV id — 2-gram index avoids scanning every person on each key.
    if (idx && nn.length >= 2) {
      const candidates = idx.personGrams ? (idx.personGrams.get(nn.slice(0, 2)) || []) : idx.people.values();
      for (const p of candidates) if ((p._searchHay || '').includes(nn)) out.people.push(p);
      // v3.125.282 — jiske NAAM me query ho (TL ho ya agent) wo pehle; sirf TL-naam se match hue agents baad me.
      //    Pehle "varsha" par Varsha Kanwar ke 300 agents stock se upar aa jaate the aur TL khud 60 ke bahar kat jaata tha.
      const nameRank = (p) => { const n = normName(p.name || ''); return n === nn ? 0 : n.startsWith(nn) ? 1 : n.includes(nn) ? 2 : String(p.sub || '').toUpperCase().includes(query.toUpperCase()) ? 2 : 3; };
      const tlBoost = (p) => (/-tl$/.test(p.kind || '') ? 0 : 1);
      if (roleWant) out.people = out.people.filter((p) => (roleWant === 'tl' ? /-tl$/.test(p.kind || '') : /-agent$/.test(p.kind || '')));
      out.people.sort((a, b) => (nameRank(a) - nameRank(b)) || (tlBoost(a) - tlBoost(b)) || (b.bars.size - a.bars.size) || (b.n - a.n));
      // 🔀 v3.125.319 — cap channel-wise: pehle top-60 me zyada tags wale GV agents aa jaate the aur kam tags wala FF agent
      //    (jaise "IRFAN AHMED LRFAN") kat jaata tha. Ab FF aur GV dono ke apne 40-40.
      if (out.people.length > 60) {
        const cnt = { ff: 0, gv: 0 }, keep = [];
        for (const p of out.people) { const ch = /^gv/.test(String(p.kind || '')) ? 'gv' : 'ff'; if (cnt[ch] < 40) { cnt[ch]++; keep.push(p); } }
        out.people = keep;
      }
    }
    // exact / prefix ID hits — only inspect IDs sharing the first 4 normalized characters.
    if (idx && ni.length >= 4) {
      const candidates = idx.idBuckets ? (idx.idBuckets.get(ni.slice(0, 4)) || []) : [...idx.ids].map(([id, value]) => ({ id, value }));
      for (const entry of candidates) if (entry.id === ni || entry.id.startsWith(ni)) out.ids.push({ id: entry.id, ...entry.value });
      out.ids.sort((a, b) => a.id.length - b.id.length);
      if (out.ids.length > 40) out.ids.length = 40;
    }
    // 🤝 v3.125.43 — Assistant ID / purani Agent ID (Sheet4) → us agent (ya kai agents) ki New ID.
    if (FF.aliases && FF.aliases.hits && ni.length >= 4) {
      const have = new Set(out.ids.map((v) => v.id));
      FF.aliases.hits(query).forEach((h) => {
        const id = normId(h.to); if (have.has(id)) return; have.add(id);
        const known = idx && idx.ids && idx.ids.get(id);
        const r = h.row || {};
        out.ids.unshift({ id, name: (known && known.name) || clean(r.n) || h.to, kind: (known && known.kind) || 'ff-agent', tl: (known && known.tl) || clean(r.tn), via: h.kind });
      });
    }
    // 📞 mobile number (agent + TL) — poora ya aakhri digits, indexed by 5-digit fragments.
    const dq = query.replace(/\D/g, '');
    if (dq.length >= 5 && dq.length <= 13 && !/[a-z]/i.test(query) && idx && idx.mobiles) {
      const want = dq.slice(-10);
      const candidates = idx.mobileGrams ? (idx.mobileGrams.get(want.slice(0, 5)) || []) : idx.mobiles.values();
      for (const v of candidates) if (v.mobile === want || v.mobile.includes(want) || want.includes(v.mobile)) out.ids.push({ id: v.mobile, name: v.name, kind: v.kind, tl: v.tl, via: 'Mobile' });
      if (out.ids.length > 40) out.ids.length = 40;
    }
    // barcode / tag / serial — partial barcode (prefix / beech ke digits) bhi.
    if (wantsTags && idx && idx.bars.size) {
      // Seedha key-list scan (2.3 lakh keys ≈ 2-18 ms) — exact / prefix, aur 6+ digit par substring (middle ke digits bhi).
      const keys = idx.barKeys && idx.barKeys.length ? idx.barKeys : [...idx.bars.keys()];
      const substring = ni.length >= 6;
      for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (key === barcodeQuery || key.startsWith(barcodeQuery) || (substring && key.includes(barcodeQuery))) { const entry = idx.bars.get(key); if (entry) out.tags.push(entry); }
      }
      out.tags.sort((a, b) => a.key.length - b.key.length || (b.ff.length + b.gv.length) - (a.ff.length + a.gv.length));
      if (out.tags.length > 120) out.tags.length = 120;
    }
    // Register abhi ban raha hai → typed barcode ko seedha sheet se live dhoondo.
    if (wantsTags && !out.heavy) {
      const rec = liveLookup(query);
      if (rec) {
        out.livePending = rec.pending;
        out.liveFailed = !rec.pending && rec.failed > 0;
        const have = new Set(out.tags.map((t) => t.key));
        rec.entries.forEach((en, k) => { if (!have.has(k) && out.tags.length < 120) { out.tags.push(en); have.add(k); } });
        out.tags.sort((a, b) => a.key.length - b.key.length || (b.ff.length + b.gv.length) - (a.ff.length + a.gv.length));
      }
    }
    if (out.tags.length > 1) out.tags = mergeTagEntries(out.tags);
    out.people = canonicalPeople(out.people, idx, ni);
    suppressFalseFfMatches(out);
    out.matched = out.people.length + out.ids.length + out.tags.length;
    return out;
  }

  /** Ye ID is insaan ki apni hai? Agent: sub / ids / alias. TL: inke saath TL IDs bhi. (Agent ke tlIds = uske TL ki ID — identity nahi.) */
  function ownIdMatch(p, want) {
    if (!p || !want) return false;
    if (normId(p.sub || p.id) === want) return true;
    if ([...(p.ids || []), ...(p.alias || [])].some((id) => normId(id) === want)) return true;
    return /tl$/.test(String(p.kind || '')) && [...(p.tlIds || [])].some((id) => normId(id) === want);
  }
  /** Exact agent/TL ID match wins before name/TL substring matches.
      GV Master: A=UNIQUE_ID (agent), C=TL ID, R=GV TL ID alias. */
  function preferNameMatches(people, query) {
    const list = people || [];
    const ni = normId(query);
    if (ni.length >= 4) {
      const exact = list.filter((p) => {
        if (normId(p.sub) === ni) return true;
        if (p.ids && [...p.ids].some((id) => normId(id) === ni)) return true;
        if (p.tlIds && [...p.tlIds].some((id) => normId(id) === ni)) return true;
        return false;
      });
      if (exact.length) {
        exact.sort((a, b) => {
          const aTl = /-tl$/.test(String(a.kind)) ? 1 : 0;
          const bTl = /-tl$/.test(String(b.kind)) ? 1 : 0;
          return bTl - aTl || (b.n - a.n);
        });
        return exact;
      }
    }
    const nn = normName(query);
    if (nn.length < 2) return list;
    const matches = list.filter((p) => {
      const name = normName(p.name);
      return name === nn || name.startsWith(nn);
    });
    return matches.length ? matches : list;
  }

  function identityIds(p) {
    if (!p) return [];
    return [...new Set([p.sub, ...(p.ids || []), ...(p.alias || [])].map(normId).filter((v) => v && v.length >= 4))];
  }
  /** v3.125.888 — two people with the same name: show the ID on the chip so the chips differ. */
  const twinIdTxt = (groups, gp) => { if (groups.filter((x) => normName(x.name) === normName(gp.name)).length < 2) return ''; const p0 = gp.ff || gp.gv; return p0 && (p0.sub || p0.id) ? ` · ${esc(p0.sub || p0.id)}` : ' · no ID'; };
  function identitiesLinked(a, b) { const A = new Set(identityIds(a)); return A.size > 0 && identityIds(b).some((id) => A.has(id)); }
  function suppressFalseFfMatches(res) {
    if (!res || !res.people || !res.people.length) return res;
    const queryName = normName(res.q), ni = normId(res.q);
    const gvPeople = res.people.filter((p) => /^gv-/.test(String(p.kind || '')) && (p.kind === 'gv-agent' || p.kind === 'gv-tl'));
    const exactGv = gvPeople.filter((p) => (queryName && normName(p.name) === queryName) || (ni.length >= 4 && identityIds(p).includes(ni)));
    if (!exactGv.length) return res;
    // TL cards are never suppressed: an FF TL and a GV TL with the same name are two real TLs (both channels).
    res.people = res.people.filter((p) => {
      if (!/^ff-/.test(String(p.kind || '')) || p.kind === 'ff-tl') return true;
      const same = exactGv.filter((g) => normName(g.name) === normName(p.name));
      return !same.length || same.some((g) => identitiesLinked(g, p));
    });
    res.ids = (res.ids || []).filter((v) => {
      if (!/^ff-/.test(String(v.kind || '')) || v.kind === 'ff-tl') return true;
      const same = exactGv.filter((g) => normName(g.name) === normName(v.name));
      return !same.length || same.some((g) => identitiesLinked(g, { sub: v.id, ids: [v.id] }));
    });
    return res;
  }

  /** Suggestions for U.suggest() — label + sub + kind chip. */
  /** Suggestions for U.suggest() — direct/fallback matching so 1-2 letters bhi reliably dropdown me aaye. */
  // 🎯 Filter chips (All · GV · FF · Agent · TL · Barcode) — top search dropdown ko narrow karte hain.
  const CHIP_FILTERS = [['', 'All'], ['gv', '🟩 GV'], ['ff', '🟦 FF'], ['agent', 'Agent'], ['tl', 'TL'], ['barcode', 'Barcode']];
  let chipFilter = '';
  function chipMatch(it, f) {
    if (!f || it.none) return true;
    const pk = String((it.person && it.person.kind) || '');
    if (f === 'gv' || f === 'ff') return it.kind === f || pk.startsWith(f + '-');
    if (f === 'agent') return /agent$/.test(pk) || /agent/i.test(String(it.kindLabel || ''));
    if (f === 'tl') return /tl$/.test(pk) || /\bTL\b/.test(String(it.kindLabel || ''));
    if (f === 'barcode') return /barcode|tag/i.test(String(it.kindLabel || ''));
    return true;
  }
  // v3.125.68 — ❓ smart sawaal (Inactive / Top 10 / High growth / Dispatch need / Direct / Top VC4·VC20·VC5): dropdown me sabse upar.
  const smartQs = (q) => { try { return FF.smartQ && FF.smartQ.suggest ? FF.smartQ.suggest(q, 8) : []; } catch { return []; } };
  function suggestItems(q) {
    const qs = smartQs(q);
    const base = suggestItemsRaw(q);
    const items = qs.length ? qs.concat(base.filter((it) => !it.none)) : base;
    if (!chipFilter) return items;
    const kept = items.filter((it) => it.q || chipMatch(it, chipFilter));
    return kept.length ? kept : [{ kind: 'cls', kindLabel: 'Filter', label: 'Nothing found for this filter', sub: 'Pick the "All" chip at the top', value: clean(q), none: true }];
  }
  function suggestItemsRaw(q) {
    const query = clean(q);
    if (!query) return [];
    if (!state.light) {
      buildLight().catch(() => {});
      warmFull();
    }

    let r = null;
    try { r = search(query) || { q: query, people: [], tags: [], ids: [], matched: 0, heavy: false }; }
    catch (err) { console.warn('Master Search suggestion search error:', err && err.message); r = { q: query, people: [], tags: [], ids: [], matched: 0, heavy: false }; }

    // Primary path = indexed search. Fallback = direct scan of the lightweight people index.
    // Isse short-name typing aur stale/missing 2-gram buckets dono cases me dropdown guaranteed hai.
    let people = Array.isArray(r.people) ? r.people.slice() : [];
    if (!people.length) {
      const nq = normName(query);
      const ni = normId(query);
      const all = allPeople();
      const scored = [];
      for (const p of all) {
        const name = normName(p.name);
        const sub = normId(p.sub);
        const tl = [...(p.tlSet || [])].map(normName);
        const aliases = [...(p.alias || [])].map(normName);
        const ids = [...(p.ids || [])].map(normId);
        const hay = [name, sub, ...tl, ...aliases, ...ids].filter(Boolean);
        let score = 0;
        if (nq && name === nq) score = 1000;
        else if (nq && name.startsWith(nq)) score = 850;
        else if (nq && name.includes(nq)) score = 700;
        else if (ni && (sub === ni || ids.includes(ni))) score = 950;
        else if (ni && hay.some((x) => x.startsWith(ni))) score = 800;
        else if (hay.some((x) => x.includes(nq || ni))) score = 500;
        if (score) scored.push({ p, score });
      }
      scored.sort((x, y) => y.score - x.score || (Number(y.p.n) || 0) - (Number(x.p.n) || 0) || String(x.p.name).localeCompare(String(y.p.name)));
      people = scored.slice(0, 60).map((x) => x.p);
    }

    // v3.78 — ranking: jinka NAAM query se match kare (TL cards bhi) pehle; sirf TL naam ki wajah se match
    // hone wale agents baad me. Pehle agents (zyada bars) upar aate the aur 14 ki cap me TL cards kat jaate the.
    const nqRank = normName(query);
    const nameHit = (p) => !!nqRank && normName(p.name).includes(nqRank);
    const isTlRank = (p) => /tl$/.test(String(p.kind || ''));
    // 🧩 v3.125.345 — same kind + same ID + same insaan (naam ek dusre ka hissa) → ek hi suggestion. Pehle ek naam stock me aur
    //    doosra issuance me hone se (ALHAMZA / ALHAMZA ALHAMZA, dono APS022435) do row aati thi.
    {
      const byId = new Map(), outP = [];
      for (const p of people) {
        const id = normId(p.sub || [...(p.ids || [])][0] || '');
        if (!id || id.length < 4 || /tl$/.test(String(p.kind || ''))) { outP.push(p); continue; }
        const k = `${p.kind}|${id}`, ex = byId.get(k);
        if (!ex) { byId.set(k, p); outP.push(p); continue; }
        if (!sameHuman(ex.name, p.name)) { outP.push(p); continue; }
        // merge p into ex (clone once, original index object untouched)
        const keep = (ex.__merged ? ex : { ...ex, __merged: true, tlSet: new Set(ex.tlSet || []), tlIds: new Set(ex.tlIds || []), ids: new Set(ex.ids || []), alias: new Set(ex.alias || []), classMap: new Map(ex.classMap || []), bars: new Set(ex.bars || []) });
        if (keep !== ex) { outP[outP.indexOf(ex)] = keep; byId.set(k, keep); }
        (p.tlSet || []).forEach((v) => keep.tlSet.add(v)); (p.tlIds || []).forEach((v) => keep.tlIds.add(v)); (p.ids || []).forEach((v) => keep.ids.add(v)); (p.alias || []).forEach((v) => keep.alias.add(v)); (p.bars || []).forEach((v) => keep.bars.add(v));
        (p.classMap || new Map()).forEach((n, c) => keep.classMap.set(c, (keep.classMap.get(c) || 0) + n));
        keep.n = (Number(keep.n) || 0) + (Number(p.n) || 0);
        if (String(p.name || '').length > String(keep.name || '').length && (p.bars ? p.bars.size : 0) >= (ex.bars ? ex.bars.size : 0)) keep.name = p.name;
        if (String(p.last || '') > String(keep.last || '')) keep.last = p.last;
      }
      people = outP;
    }
    const filteredPeople = people
      .map((p, i) => ({ p, i }))
      .sort((a, b) => (nameHit(b.p) - nameHit(a.p)) || (isTlRank(b.p) - isTlRank(a.p)) || (a.i - b.i))
      .map((x) => x.p);
    // 🔀 v3.125.319 — dropdown me FF aur GV dono ko barabar jagah: dono channel ki sorted list se baari-baari (round-robin),
    //    taaki ek channel ke 14+ naam doosre ko dropdown se bahar na dhakel dein.
    {
      const isGvP = (p) => /^gv/.test(String(p.kind || ''));
      const a = filteredPeople.filter((p) => !isGvP(p)), b = filteredPeople.filter(isGvP), mixed = [];
      for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i]) mixed.push(a[i]); if (b[i]) mixed.push(b[i]); }
      filteredPeople.length = 0; filteredPeople.push(...mixed);
    }
    const items = [];
    filteredPeople.slice(0, 14).forEach((rawP) => {
      const p = canonicalPerson(rawP, state.full || state.light);
      const tl = [...(p.tlSet || [])][0] || '';
      let q1 = null;
      if (people.length === 1 && MP()) { try { q1 = MP().quick(p); } catch (err) { console.warn('Master Search quick preview:', err && err.message); } }
      const isTlKind = /tl$/.test(p.kind);
      const extra = q1 ? [
        q1.mobile && (!FF.auth || FF.auth.can('contacts')) ? `📞 ${q1.mobile}` : '',
        `📦 ${U.fmt(q1.stock.total)}${isTlKind && q1.tlStock && q1.tlStock.own && q1.tlStock.agents ? ` (own ${U.fmt(q1.tlStock.own.total)} + agents ${U.fmt(q1.tlStock.agents.total)})` : ''}${!isTlKind && q1.tlStock && q1.tlStock.has ? ` · TL ${U.fmt(q1.tlStock.total)}${q1.tlStock.own && q1.tlStock.agents ? ` (own ${U.fmt(q1.tlStock.own.total)} + agents ${U.fmt(q1.tlStock.agents.total)})` : ''}` : ''}`,
        (q1.totals && (q1.totals.curTotal || q1.totals.lastTotal)) ? `🏷️ Total ${U.fmt(q1.totals.curTotal)} · 📅 last month ${U.fmt(q1.totals.lastTotal)}` : '',
        q1.tagRequired ? `🏷️ TAG ${U.sugText(q1.calc.total.net, q1.calc.total.gross)}` : (!q1.direct && q1.calc && (q1.calc.total.net || q1.calc.total.gross) ? `🎯 dispatch ${U.sugText(q1.calc.total.net, q1.calc.total.gross)}` : ''),
        q1.calc && q1.calc.total.rate > 0 ? `⚡ ${U.fmt(q1.calc.total.rate, true)}/day` : '',
        q1.calc && q1.calc.total.cover != null ? `⏳ cover ${U.fmt(q1.calc.total.cover, true)} days` : ''
      ].filter(Boolean) : [];
      items.push({
        kind: p.kind.startsWith('gv') ? 'gv' : 'ff',
        kindLabel: KIND_LABEL[p.kind] || p.kind,
        label: p.name,
        sub: [p.sub ? `ID ${p.sub}` : '', earlierName(p), GVC.subText(p), tl ? `TL ${p.direct ? (p.directLabel || tl) : tl}` : '', ...extra, !q1 && (p.issuanceN || p.bars.size || p.n) ? `${U.fmt(p.issuanceN || p.bars.size || p.n)} tags` : ''].filter(Boolean).join(' · '),
        badge: q1 && q1.priority ? q1.priority : ((p.issuanceN || p.bars.size) ? `${U.fmt(p.issuanceN || p.bars.size)}` : ''),
        keywords: `${p.sub} ${tl} ${[...(p.classMap || new Map()).keys()].join(' ')}`,
        value: p.name,
        person: p
      });
    });

    // 🔗 FF + GV merged option (same insaan dono platform par) — sabse upar
    try {
      const mergedItems = [], seenM = new Set();
      filteredPeople.slice(0, 14).forEach((rawP) => {
        const p = canonicalPerson(rawP, state.full || state.light);
        const q = partnerFor(p);
        if (!q) return;
        const ff = /^ff/.test(p.kind) ? p : q, gv = ff === p ? q : p;
        const key = `${personKey(ff)}§${personKey(gv)}`;
        if (seenM.has(key)) return; seenM.add(key);
        const role = /tl$/.test(ff.kind) || /tl$/.test(gv.kind) ? 'TL' : 'Agent';
        mergedItems.push({ kind: 'cls', kindLabel: `🔗 FF + GV ${role}`, label: ff.name === gv.name ? ff.name : `${ff.name} + ${gv.name}`,
          sub: [`🟦 FF${ff.sub ? ' ' + ff.sub : ''}`, `🟩 GV${gv.sub ? ' ' + gv.sub : ''}`, 'issuance from both platforms together'].join(' · '),
          value: ff.name, merged: { ff, gv } });
      });
      if (mergedItems.length) items.unshift(...mergedItems.slice(0, 4));
    } catch { /* merge optional */ }
    const shownIds = new Set(filteredPeople.slice(0, 14).flatMap((p) => [p.sub, ...(p.ids || [])].map((id) => `${p.kind}|${normId(id)}`)));   // v3.125.999 — the person is already in the list: not a second time by ID
    (r.ids || []).filter((v) => v.via || !shownIds.has(`${v.kind}|${normId(v.id)}`)).slice(0, 6).forEach((v) => items.push({
      kind: 'cls', kindLabel: KIND_LABEL[v.kind] || 'ID', label: `${v.name} · ${v.id}`,
      sub: [`ID ${v.id}`, v.tl ? `TL ${v.tl}` : '', v.via ? `🤝 ${v.via} match` : ''].filter(Boolean).join(' · '), value: v.name, personKey: `${v.kind}|${normName(v.name)}`
    }));
    (r.tags || []).slice(0, 8).forEach((t) => {
      const f = t.ff[0], g = t.gv[0];
      items.push({
        kind: 'cls', kindLabel: 'Barcode',
        label: U.barcode(t.key),
        sub: [((f && f.tagId) || (g && g.tagId)) && normBar((f && f.tagId) || (g && g.tagId)) !== t.key ? `Tag ${(f && f.tagId) || (g && g.tagId)}` : '',
          f ? (f.issued ? `✅ Issued · FF ${f.agentName || f.agentId}${f.vrn ? ' · ' + f.vrn : ''}${f.allocated ? ' · ' + f.allocated : ''}` : clean(f.agentName) ? `FF ${f.agentName}${f.tlName ? ' (TL ' + f.tlName + ')' : ''}` : 'FF stock · agent not assigned') : 'FF not mapped',
          g ? (g.issued ? `✅ Issued · GV ${g.agentName || g.agentId}${g.vrn ? ' · ' + g.vrn : ''}${g.allocated ? ' · ' + g.allocated : ''}` : clean(g.agentName) ? `GV ${g.agentName}${g.tlName ? ' (TL ' + g.tlName + ')' : ''}` : 'GV stock · agent not assigned') : 'GV not mapped',
          (f && f.cls) || (g && g.cls) || ''].filter(Boolean).join(' · '),
        keywords: `${t.key} ${query}`,
        value: t.key, barcode: t.key, where: tagWhere(t)
      });
    });
    if (!items.length && !state.light && !r.livePending) items.push({ kind: 'cls', kindLabel: 'Search', label: `“${query}” searching…`, sub: 'building the index (agents + TLs + IDs)', value: query, none: true });
    if (!items.length && r.livePending) items.push({ kind: 'cls', kindLabel: 'Barcode', label: `“${query}” searching…`, sub: 'barcode / tag search', value: query, none: true });
    if (!items.length && query.length >= 2) items.push({ kind: 'cls', kindLabel: 'Search', label: `“${query}” nothing found`, sub: 'Try another name / ID / barcode', value: query, none: true });
    return items;
  }
  // ---------------------------------------------------------------- results panel (kundli)
  const classPills = (map) => [...(map || new Map()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([c, n]) => `<span class="ms-pill">${esc(c)} <b>${U.fmt(n)}</b></span>`).join('') || '<span class="dim small">no class data</span>';

  /** Issued tag ki detail — VRN · customer · status (GV Master / EIR se). */
  function issuedDetail(f, g) {
    const r = [f, g].find((x) => x && x.issued);
    if (!r) return '<span class="dim">—</span>';
    const parts = [r.vrn ? `<span class="tg-vrn">🚗 ${esc(r.vrn)}</span>` : '', realName(r.customer) ? `<span>👤 ${esc(r.customer)}</span>` : '', r.status ? `<span class="tg-stat">${esc(r.status)}</span>` : '', r.source ? `<span class="tg-src">${esc(r.source)}</span>` : ''].filter(Boolean);
    return `<div class="tg-issued">${parts.join('')}</div>`;
  }
  /** Sheet ke placeholder ("Not Assigned", "-", "NA"…) ko khaali maano — holder / mapping dono me. */
  const PLACEHOLDER_RX = /^(not\s*assigned|not\s*mapped|unassigned|none|null|n\/?a|-+|—|0)$/i;
  function realName(v) { const x = clean(v); return x && !PLACEHOLDER_RX.test(x) ? x : ''; }
  /** v3.125.340 — tag kahan hai: Office Stock · GV Partner · First Forward · GV+FF (dono me mapped) · Not mapped. */
  function tagWhere(t) {
    const f = t.ff[0], g = t.gv[0];
    const held = (r) => !!(r && (realName(r.agentName) || realName(r.agentId) || realName(r.gvName) || realName(r.gvId)));
    const hf = held(f), hg = held(g);
    if (hf && hg) return { text: 'GV+FF', icon: '🔷', cls: 'both' };
    if (hg) return { text: 'GV Partner', icon: '🟩', cls: 'gv' };
    if (hf) return { text: 'First Forward', icon: '🟦', cls: 'ff' };
    if (f || g) return { text: 'Office Stock', icon: '🏢', cls: 'office' };   // table row me nahi dikhta (whereBadge(t, '', true)); header + suggestion me dikhta hai
    return { text: 'Not mapped', icon: '⚪', cls: 'none' };
  }
  const whereBadge = (t, extra, hideOffice) => { const w = tagWhere(t); return w && !(hideOffice && w.cls === 'office') ? `<span class="tg-where tgw-${w.cls}${extra || ''}">${w.icon} ${esc(w.text)}</span>` : ''; };
  /** v3.125.344 — result header: status ke baad jis side (FF / GV) me tag mapped hai uska agent naam + ID (alag alag copy button). */
  const holdersHtml = (t) => {
    const f = t.ff[0] || {}, g = t.gv[0] || {};
    const one = (lbl, cls, name, id) => {
      const n = realName(name), i = realName(id); if (!n && !i) return '';
      const cp = (v, what) => `<button type="button" class="cp-btn" data-copy="${esc(v)}" title="Copy ${what}" aria-label="Copy ${what}">📋</button>`;
      return `<span class="tg-holder"><span class="tg-hl ${cls}">${lbl}</span>${n ? ` <b class="tg-hn">${esc(n)}</b>${cp(n, 'name')}` : ''}${i ? ` <span class="tg-hid">ID <b>${esc(i)}</b></span>${cp(i, 'ID')}` : ''}</span>`;
    };
    return one('FF', 'ff', f.agentName, f.agentId) + one('GV', 'gv', g.agentName || g.gvName, g.agentId || g.gvId);
  };
  /** v3.125.1133 — kis stock sheet me hai: FF StockDataa (agent ya office) · GV Tag Assignment. Issued rows stock nahi ginte. */
  const OFFICE_ID = () => clean((FF.config && FF.config.eir && FF.config.eir.gvMasterId) || '5845036');
  const OFFICE_NAME = 'APNA PAYEMENT';
  function stockSheets(t) {
    const f = (t.ff || []).find((r) => r && !r.issued && r.source === 'StockDataa') || null;
    const g = (t.gv || []).find((r) => r && !r.issued && r.source === 'Tag Assignment') || null;
    const fAgent = f && (realName(f.agentName) || realName(f.agentId)) ? true : false;
    const gAgent = g && (realName(g.agentName) || realName(g.agentId) || realName(g.gvName) || realName(g.gvId)) ? true : false;
    const ff = f ? { in: true, office: !fAgent, id: fAgent ? clean(f.agentId) : OFFICE_ID(), name: fAgent ? (realName(f.agentName) || clean(f.agentId)) : OFFICE_NAME, tl: fAgent ? tlText(f.tlName, 'ff') : '', cls: clean(f.cls), at: clean(f.allocated) } : { in: false };
    const gv = g ? { in: true, office: !gAgent, id: gAgent ? (realName(g.agentId) || realName(g.gvId)) : '', name: gAgent ? (realName(g.agentName) || realName(g.gvName) || clean(g.agentId)) : 'Not Assigned', tl: gAgent ? tlText(g.tlName, 'gv') : '', cls: clean(g.cls), at: clean(g.allocated) } : { in: false };
    const key = ff.in && gv.in ? 'both' : ff.in ? 'ff' : gv.in ? 'gv' : 'none';
    const label = { both: 'FF + GV dono stock me', ff: 'Sirf FF StockDataa me', gv: 'Sirf GV Tag Assignment me', none: 'Kisi stock sheet me nahi' }[key];
    return { ff, gv, key, label };
  }
  const SVG_OK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
  const SVG_NO = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>';
  const sheetsChip = (t) => { const s = stockSheets(t); return `<span class="tg-where ms-st-chip ms-st-${s.key}">${s.key === 'none' ? SVG_NO : SVG_OK}${esc(s.label)}</span>`; };
  const yesNo = (v) => `<span class="ms-yn ${v ? 'y' : 'n'}">${v ? 'Yes' : 'No'}</span>`;
  function stockCardsHtml(t) {
    const s = stockSheets(t);
    const cp = (v, what) => (v ? `<button type="button" class="cp-btn" data-copy="${esc(v)}" title="Copy ${what}" aria-label="Copy ${what}"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg></button>` : '');
    const field = (lbl, val, mono, copy) => `<div class="ms-sc-f"><small>${esc(lbl)}</small><div class="ms-sc-v"><b class="${mono ? 'mono' : ''}">${val ? esc(val) : '<span class="dim">—</span>'}</b>${copy ? cp(val, lbl) : ''}</div></div>`;
    const card = (side, title, sheet, x) => `<div class="ms-sc ms-sc-${side}${x.in ? '' : ' off'}"><div class="ms-sc-h"><span class="ms-sc-tag">${side.toUpperCase()}</span><b>${esc(title)}</b><span class="ms-sc-sub">${esc(sheet)}</span><span class="ms-yn-pill ${x.in ? 'y' : 'n'}">${x.in ? SVG_OK + 'Sheet me hai' : SVG_NO + 'Sheet me nahi'}</span></div>${x.in ? `<div class="ms-sc-g">${field(side === 'ff' ? 'Holder ID' : 'Agent ID', x.id, true, true)}${field(side === 'ff' ? 'Holder name' : 'Agent name', x.name, false, true)}${field('TL', x.tl || (x.office ? (side === 'ff' ? 'Office' : 'Not Assigned') : ''), false, false)}<div class="ms-sc-f"><small>Kahan</small><span class="ms-where-pill ${x.office ? 'off' : 'ag'}">${x.office ? 'Office stock' : 'Agent ke paas'}</span></div></div><div class="ms-sc-foot dim">Class ${esc(x.cls || '—')}${x.at ? ` · allocated ${esc(x.at)}` : ''}</div>` : `<div class="ms-sc-empty dim">Ye barcode ${esc(sheet)} me nahi mila</div>`}</div>`;
    return `<div class="ms-sc-wrap">${card('ff', 'First Forward', 'StockDataa', s.ff)}${card('gv', 'GV Partner', 'Tag Assignment', s.gv)}</div>`;
  }
  const headExtra = (t) => sheetsChip(t) + whereBadge(t, ' tg-where-lg') + holdersHtml(t);
  function tagStatus(t) {
    const f = t.ff[0], g = t.gv[0];
    // Holder = agent / GV naam with tag assign hai. Dono me koi holder nahi → 🏢 OFFICE STOCK.
    const held = (r) => !!(r && (realName(r.agentName) || realName(r.agentId) || realName(r.gvName) || realName(r.gvId)));
    const office = !held(f) && !held(g);
    const one = (r) => (held(r) ? { text: 'Mapped', tone: 'green' } : { text: 'Not mapped', tone: 'red' });   // v3.125.342 — sirf Mapped / Not mapped
    const st = { ff: one(f), gv: one(g), office };
    st.t = (f && f.issued) || (g && g.issued) ? 'Issued' : office ? 'Not mapped' : (held(f) && held(g) ? 'FF + GV' : held(f) ? 'FF' : 'GV');
    return st;
  }
  /** Kundli card ke andar quick stats — mobile · TL · stock · TL stock · priority · suggested (data load hone par). */
  function kundliProfileStats(p) {
    const q1 = MP() ? MP().quick(p) : null;
    if (!q1) {
      if (!(MP() && MP().supports(p))) return '';
      // Data aa chubelongs to par is naam ki REPORT row nahi → "load ho raha hai" hamesha nahi (misleading) — saaf message.
      const loaded = !!(MP().isLoaded && MP().isLoaded());
      return `<div class="ms-kundli-stats ms-prof"><div><small>Stock / priority</small><b class="dim">${loaded ? 'No row for this name in REPORT' : 'REPORT loading…'}</b></div></div>`;
    }
    const isTlKind = /tl$/.test(p.kind);
    const contacts = !FF.auth || FF.auth.can('contacts');
    const d = q1.dispatch || {};
    const tlStockDetail = q1.tlStock && q1.tlStock.own && q1.tlStock.agents
      ? `Own ${U.fmt(q1.tlStock.own.total)} + agents ${U.fmt(q1.tlStock.agents.total)}` : '';
    // v3.40 — TL stock ka split do clickable chips: "TL with (own)" drawer me sirf TL ki rows, "agents"
    // me sirf agents ki — aur Agents block click par wahi list (TL ki apni row count me nahi ginti jaati).
    const tlNameForSpec = isTlKind ? p.name : ((q1.tl && q1.tl.name) || '');
    const tlStockBaseSpec = !isTlKind && q1.direct ? '' : `src=${q1.ch}&scope=stock&tl=${encodeURIComponent(tlNameForSpec)}${q1.ch === 'gv' ? (isTlKind ? (q1.id ? `&tlId=${encodeURIComponent(q1.id)}` : '') : (q1.tl && q1.tl.id ? `&tlId=${encodeURIComponent(q1.tl.id)}` : '')) : ''}`;
    const splitChips = q1.tlStock && q1.tlStock.own && q1.tlStock.agents && tlStockBaseSpec
      ? `<span class="mp-part own" data-kpi="${esc(`${tlStockBaseSpec}&part=own`)}" title="TL (own) stock only">own ${U.fmt(q1.tlStock.own.total)}</span> + <span class="mp-part team" data-kpi="${esc(`${tlStockBaseSpec}&part=team`)}" title="Agents with stock only">agents ${U.fmt(q1.tlStock.agents.total)}</span>`
      : '';
    const peopleSpec = isTlKind ? `src=${q1.ch}&scope=people&tl=${encodeURIComponent(p.name)}&self=0&sort=stock` : '';
    const p1 = q1.projT1 || null;   // 📈 growth % + expected month-end
    const mode = U.suggestMode ? U.suggestMode() : 'both';
    // 🎯 v3.51 — upar ke boxes me HAMESHA dono numbers (stock ke baad + without stock ghataye).
    // Pehle settings ka mode 'net' hone par box me sirf 0 dikhta tha, jabki neeche table me
    // "without stock deduction" ka data pada hota tha — confusing tha.
    const pair = (net, gross) => `<span class="sug-pair sug-pair-tight"><span class="sug-result net" title="Required − stock"><small>After stock</small><b class="sug-chip">${U.fmt(net)}</b></span><span class="sug-result gross" title="Run-rate × days, stock not subtracted"><small>W/o stock</small><b class="sug-chip wo">${U.fmt(gross)}</b></span></span>`;
    let sugStats = '';
    if (q1.tagRequired) {
      sugStats = `<div class="ms-sug-full"><small>🏷️ Tags required · ${U.fmt(d.days)} days</small><b><span class="sug-pair sug-pair-tight"><span class="sug-result net"><small>After stock</small><span class="sug-chip direct">🏷️ ${U.fmt(d.sugVc4)} + ${U.fmt(d.sugComm)}</span></span><span class="sug-result gross"><small>W/o stock</small><span class="sug-chip wo">🏷️ ${U.fmt((d.sugVc4Gross || 0) + (d.sugCommGross || 0))}</span></span></span></b></div>`;
    } else if (q1.direct) {
      sugStats = '<div class="ms-sug-full"><small>Suggested dispatch</small><b class="dim">No dispatch</b></div>';
    } else {
      const ct = q1.calc.total;
      sugStats = `<div><small>Sug. VC4 <em>(after stock · w/o stock)</em></small><b>${pair(d.sugVc4, d.sugVc4Gross || 0)}</b></div>
      <div><small>Sug. Comm. <em>(after stock · w/o stock)</em></small><b>${pair(d.sugComm, d.sugCommGross || 0)}</b></div>
      <div class="ms-sug-full"><small>🎯 Dispatch · all tags · ${U.fmt(ct.days)} days</small><b>${pair(ct.net, ct.gross)}</b></div>`;
    }
    return `<div class="ms-kundli-stats ms-prof">
      <div><small>${isTlKind ? 'TL mobile' : 'Mobile'}</small><b>${contacts ? (q1.mobile ? esc(q1.mobile) : '—') : '🔒'}</b></div>
      <div><small>Priority</small><b>${esc(q1.priority || '—')}</b></div>
      ${isTlKind
        ? `<div><small>Stock split (own + agents)</small><b>${splitChips ? 'click 👇' : tlStockDetail || U.fmt(q1.stock.total)}</b>${splitChips ? `<em>${splitChips}</em>` : ''}</div>
      <div${` class=\"ms-stat-click\" data-kpi=\"${esc(peopleSpec)}\" title=\"Full list of these agents\"`}><small>Agents</small><b>${U.fmt(q1.agentCount)}${q1.selfAgent ? ' + TL' : ''}</b>${q1.selfAgent ? `<em>TL own stock separately</em>` : ''}</div>`
        : `<div${q1.tlStock && q1.tlStock.has ? ` class=\"ms-stat-click\" data-kpi=\"${esc(tlStockBaseSpec)}\" title=\"TL stock details\"` : ''}><small>Stock under the TL</small><b>${q1.tlStock && q1.tlStock.has && !p.direct ? U.fmt(q1.tlStock.total) : '—'}</b>${p.direct ? '<em>Direct — no TL</em>' : (splitChips || tlStockDetail ? `<em>${splitChips || tlStockDetail}</em>` : '')}</div>
      <div><small>TL</small><b>${esc((q1.tl && q1.tl.name) ? tlText(q1.tl.name, q1.ch) : (p.direct ? (p.directLabel || 'Direct') : '—'))}</b></div>`}
      ${sugStats}
      <div><small>Run-rate / day <em>(${q1.calc.total.span ? esc(q1.calc.total.basis) : `÷ ${U.fmt(q1.calc.total.elapsed)} days`})</em></small><b>${U.fmt(q1.calc.total.rate, true)}</b></div>
      <div><small>Cover</small><b>${q1.calc.total.cover != null ? `${U.fmt(q1.calc.total.cover, true)} days` : '—'}</b></div>
      <div class="ms-growth"><small>Growth % <em>${p1 && p1.basis && p1.basis.shortLabel ? `till ${esc(p1.basis.shortLabel)}` : ''}</em></small><b>${p1 && p1.num !== null && p1.num !== undefined && Number.isFinite(p1.num) ? U.pctHtml(p1.num, { decimals: 0 }) : `<span class=\"dim\">—</span>`}</b></div>
      <div><small>Expected month-end</small><b>${p1 ? U.fmt(p1.total) : '—'}</b></div>
    </div>`;
  }
  const SR = () => (FF.searchReport && FF.searchReport.groupPeople ? FF.searchReport : null);
  // 🔗 v3.125.75 — FF + GV merge: search results me doosre channel ka partner bhi jodo (Settings → FF + GV merge).
  function partnerFor(p) { try { const sr = SR(); return sr && sr.partnerOf ? sr.partnerOf(p, allPeople()) : null; } catch { return null; } }
  function withPartners(people) {
    const out = [...(people || [])], seen = new Set(out);
    (people || []).slice(0, 30).forEach((p) => { const q = partnerFor(p); if (q && !seen.has(q)) { seen.add(q); out.push(q); } });
    return out;
  }
  /** Agent search par usi channel ka TL resolve karo — naam preferred, dono GV Master TL IDs fall back. */
  function linkedTlFor(agent) {
    const idx = state.full || state.light;
    if (!idx || !agent || !/-agent$/.test(String(agent.kind || '')) || agent.direct) return null;
    const channel = String(agent.kind).startsWith('gv') ? 'gv' : 'ff';
    const tlKind = `${channel}-tl`;
    const tls = [...idx.people.values()].filter((p) => p.kind === tlKind);
    const names = [...(agent.tlSet || [])].filter((name) => clean(name) && FF.config.isRealTl(clean(name))).reverse();
    for (const name of names) {
      const hit = tls.find((tl) => normName(tl.name) === normName(name));
      if (hit) return hit;
    }
    const ids = new Set([...(agent.tlIds || [])].map(normId).filter(Boolean));
    if (!ids.size) return null;
    return tls.find((tl) => [tl.sub, ...((tl.ids && [...tl.ids]) || []), ...((tl.alias && [...tl.alias]) || [])]
      .some((id) => ids.has(normId(id)))) || null;
  }
  /** Per-agent search me TL ka poora team profile bhi kholna: all agents + TL self stock/issuance. */
  function teamPeopleFor(group) {
    const out = [], sr = SR();
    for (const ch of ['ff', 'gv']) {
      const agent = group && group[ch];
      if (!agent || /-tl$/.test(String(agent.kind || ''))) continue;
      const tl = linkedTlFor(agent);
      if (!tl) continue;
      const teamGroup = sr && sr.groupPeople ? sr.groupPeople([tl])[0] : null;
      out.push({ channel: ch, person: tl, group: teamGroup || {
        key: normName(tl.name), name: tl.name, ff: ch === 'ff' ? tl : null, gv: ch === 'gv' ? tl : null
      } });
    }
    return out;
  }
  let lastPeople = [];   // abhi dikh rahe result ke log (card ke inline report ko same-naam FF + GV jodne ke liye)
  /** v3.41 — Ek hi insaan (same naam, FF + GV dono) match ho to poori report inline khol do: upar channel toggle
   *  (⚖ FF + GV · 🟦 FF · 🟩 GV). Pehle sirf EXACTLY ek person par khulti thi — FF + GV dono me naam ho to 2 card
   *  aate the aur kuch khulta hi nahi tha. */
  function inlineSingle(container, res) {
    try {
      if (!container || !MP() || !res || res.tags.length || !res.people.length) return;
      const sr = SR();
      const groups = sr ? sr.groupPeople(res.people) : [];
      const single = sr ? groups.length === 1 : (res.people.length === 1 && MP().supports(res.people[0]));
      if (!single) return;
      const first = container.querySelector && container.querySelector('.ms-section');
      if (!first || !first.insertAdjacentHTML) return;
      first.insertAdjacentHTML('beforebegin', '<section class="ms-section ms-profile-inline"><h3>📊 Full report</h3><div class="ms-profile-slot"></div></section>');
      const slot = container.querySelector('.ms-profile-inline .ms-profile-slot');
      if (!slot) return;
      if (sr) sr.render(slot, groups[0]);
      else MP().renderInto(slot, res.people[0]);
    } catch { /* ignore */ }
  }
  /** Kai log match hon to card ke neeche usi ka inline report (same FF + GV toggle) — "📂 Full report here". */
  function toggleCardInline(btn) {
    const sr = SR();
    if (!sr || !btn) return;
    const person = personByKey(btn.dataset.msInline);
    const card = btn.closest('.ms-kundli');
    if (!person || !card) return;
    const next = card.nextElementSibling;
    if (next && next.classList && next.classList.contains('ms-card-inline')) { next.remove(); btn.classList.remove('active'); btn.textContent = '📂 Full report here'; return; }
    const group = sr.groupPeople(lastPeople.filter((p) => normName(p.name) === normName(person.name)))[0] || sr.groupPeople([person])[0];
    if (!group) return;
    card.insertAdjacentHTML('afterend', '<div class="ms-card-inline"><div class="ms-profile-slot"></div></div>');
    sr.render(card.nextElementSibling.querySelector('.ms-profile-slot'), group);
    btn.classList.add('active'); btn.textContent = '🔽 Close report';
  }
  function personKundli(p) {
    const tl = p.direct ? (p.directLabel || 'Direct Agent') : [...p.tlSet].slice(0, 4).map((n) => tlText(n, p.kind === 'gv-agent' ? 'gv' : 'ff')).join(', ');
    const row = MP() && MP().reportDataRow ? MP().reportDataRow(p) : null;   // REPORT tab ke same numbers
    const strip = row ? `<div class="ms-data-strip">
      <div class="dcell stock" data-kpi="${esc(`src=${row.ch}&scope=stock&${row.isTl ? `tl=${encodeURIComponent(row.name)}${row.id ? `&tlId=${encodeURIComponent(row.id)}` : ''}` : `agent=${encodeURIComponent(row.name)}${row.id ? `&agentId=${encodeURIComponent(row.id)}` : ''}`}`)}" role="button" tabindex="0" title="Stock ki detail">
        <small>📦 ${row.isTl ? 'TL Stock · own + agents' : 'Agent Stock'}</small><b>${U.fmt(row.stock)}</b><em>VC4 ${U.fmt(row.stockVc4)} · Comm ${U.fmt(row.stockComm)}${row.isTl && row.ownStock != null ? ` · own ${U.fmt(row.ownStock)} + agents ${U.fmt(row.agentsStock || 0)}` : ''}</em></div>
      <div class="dcell cur" data-kpi="${esc(`src=${row.ch}&scope=mtd&ym=${encodeURIComponent(row.curYm || '')}&${row.isTl ? `tl=${encodeURIComponent(row.name)}${row.id ? `&tlId=${encodeURIComponent(row.id)}` : ''}` : `agent=${encodeURIComponent(row.name)}${row.id ? `&agentId=${encodeURIComponent(row.id)}` : ''}`}`)}" role="button" tabindex="0" title="Total issuance ki detail">
        <small>🏷️ Total Issuance${row.isTl ? ' · TL + agents' : ' · MTD'}</small><b>${U.fmt(row.cur)}</b><em>VC4 ${U.fmt(row.curVc4)} · Comm ${U.fmt(row.curComm)}</em></div>
      <div class="dcell last" data-kpi="${esc(`src=${row.ch}&scope=month&ym=${encodeURIComponent(row.lastYm || '')}&${row.isTl ? `tl=${encodeURIComponent(row.name)}${row.id ? `&tlId=${encodeURIComponent(row.id)}` : ''}` : `agent=${encodeURIComponent(row.name)}${row.id ? `&agentId=${encodeURIComponent(row.id)}` : ''}`}`)}" role="button" tabindex="0" title="Last month issuance ki detail">
        <small>📅 Last Month</small><b>${U.fmt(row.last)}</b><em>VC4 ${U.fmt(row.lastVc4)} · Comm ${U.fmt(row.lastComm)}</em></div>
      <div class="dcell grow"><small>📈 Growth</small><b>${U.pctHtml(row.growth, { decimals: 0 })}</b><em>last vs MTD</em></div>
    </div>` : '';
    return `<article class="ms-kundli v2" data-ms-person="${esc(`${p.kind}|${normName(p.name)}`)}">
      <div class="ms-kundli-head">
        <span class="ms-avatar ${p.kind.startsWith('gv') ? 'gv' : 'ff'}">${esc(p.name.slice(0, 1).toUpperCase())}</span>
        <div class="ms-kundli-id">
          <b>${esc(p.name)}</b>
          <small><span class="badge ${p.kind.startsWith('gv') ? 'green' : 'blue'} channel-badge ${p.kind.startsWith('gv') ? 'gv' : 'ff'}">${p.kind.startsWith('gv') ? '🟩 GV Partner' : '🟦 First Forward'}</span> <span class="badge ${/tl$/.test(p.kind) ? 'purple' : 'blue'}">${esc(KIND_LABEL[p.kind] || p.kind)}</span>${p.sub ? ` · ID <b class="mono">${esc(p.sub)}</b>` : ''}${GVC.chip(p)}</small>
        </div>
      </div>
      ${strip}
      ${row && row.issuance && MP() && MP().issuanceCardsHtml ? MP().issuanceCardsHtml(row.issuance) : ''}
      <div class="ms-kundli-stats">
        <div><small>TL</small><b>${p.direct ? `<span class="direct-chip">🚫 ${esc(tl)}</span>` : (row && row.tlName && !p.direct ? `<button type="button" class="mp-link-btn" data-ms-open-tl="1" data-ms-tl-name="${esc(row.tlName)}" data-ms-tl-id="${esc(row.tlId || '')}" data-ms-tl-ch="${esc(row.ch || (p.kind.startsWith('gv') ? 'gv' : 'ff'))}">${esc(row.tlName)}</button>` : esc(tl || '—'))}</b>${row && row.tlId && !p.direct ? `<em>${esc(row.tlId)}</em>` : ''}</div>
        <div><small>Tags / barcodes</small><b>${p.bars.size ? U.fmt(p.bars.size) : U.fmt(p.n)}</b></div>
        <div><small>Activity rows</small><b>${U.fmt(p.n)}</b></div>
        <div><small>Last allocation</small><b>${esc(p.last || '—')}</b></div>
      </div>
      ${kundliProfileStats(p)}
      <div class="ms-pill-row">${classPills(p.classMap)}</div>
      <div class="ms-kundli-actions">
        ${MP() && SR() && MP().supports(p) ? `<button class="btn small primary" data-ms-inline="${esc(personKey(p))}">📂 Full report here</button>` : ''}
        ${MP() && MP().supports(p) ? `<button class="btn small${SR() ? '' : ' primary'}" data-ms-profile="${esc(personKey(p))}">📊 Full report${SR() ? ' (drawer)' : ''}</button>` : ''}
        ${p.kind.includes('agent') ? `<button class="btn small" data-ms-agent360="${esc(p.name)}">👁 Agent 360</button>` : ''}
        <button class="btn small" data-ms-tags="${esc(p.name)}">🏷️ Tags</button>
      </div>
    </article>`;
  }

  /* 📒 Dispatch date / naam — IDFC Stock Sheet + GV Stock Sheet ranges (server expand). Async fill, cache per barcode. */
  const dispCache = new Map();
  // 💾 v3.125.529 — dispatch date/naam browser me SAVE (localStorage, user-wise): khulte hi turant, naya peeche se (pehle har baar "searching…")
  const dsUser = () => { try { return (FF.auth && FF.auth.user && FF.auth.user.username) || ''; } catch { return ''; } };
  const DS_BC_KEY = () => `ff_disp_bc_v1|${dsUser()}`, DS_BY_KEY = () => `ff_disp_by_v1|${dsUser()}`;
  const dispVerified = new Set();   // is session me server se confirm hue barcode
  let dsHydrated = '';
  function dsHydrate() {
    const u = dsUser(); if (!u || dsHydrated === u) return; dsHydrated = u;
    try { const o = JSON.parse(localStorage.getItem(DS_BC_KEY()) || 'null'); if (o && o.m) Object.keys(o.m).forEach((k) => { if (!dispCache.has(k)) dispCache.set(k, o.m[k]); }); } catch { /* optional */ }
  }
  function dsPersist() {
    try {
      const m = {}; let n = 0;
      for (const [k, v] of dispCache) { if (v && ((v.ff && v.ff.length) || (v.gv && v.gv.length))) { m[k] = v; n++; } }
      const keys = Object.keys(m); if (keys.length > 1500) keys.slice(0, keys.length - 1500).forEach((k) => delete m[k]);
      localStorage.setItem(DS_BC_KEY(), JSON.stringify({ at: Date.now(), m }));
    } catch { /* storage full / optional */ }
  }
  const bcKey = (b) => String(b || '').replace(/\D/g, '').replace(/^0+/, '');
  function dispText(hit) {
    if (!hit) return { date: '—', name: '—', title: '' };
    const parts = [];
    ['ff', 'gv'].forEach((ch) => (hit[ch] || []).slice(0, 1).forEach((e) => parts.push({ ch, e, more: (hit[ch + 'Count'] || 1) - 1 })));
    if (!parts.length) return { date: '—', name: '—', title: '' };
    const two = parts.length > 1;
    const dl = (iso) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? U.labelDateKey(iso, true) : (iso || '—'));
    return {
      date: parts.map((x) => `${two ? x.ch.toUpperCase() + ' ' : ''}${dl(x.e.date)}`).join(' | '),
      name: parts.map((x) => `${two ? x.ch.toUpperCase() + ' · ' : ''}${x.e.agent || '—'}${x.e.agentId ? ` (${x.e.agentId})` : ''}${x.e.approx ? ' ~' : ''}${x.more > 0 ? ` +${x.more}` : ''}`).join(' | '),
      title: parts.map((x) => `${x.ch.toUpperCase()}: ${x.e.first} → ${x.e.last} · ${x.e.src || ''}${x.e.row ? ` · row ${x.e.row}` : ""}${x.e.approx ? ' (approx range)' : ''}`).join('\n')
    };
  }
  function dispCellsHtml(key) {
    dsHydrate();
    const k = bcKey(key), d = dispCache.has(k) ? dispText(dispCache.get(k)) : null;
    return `<td data-ms-disp="${esc(k)}" data-f="date" style="white-space:nowrap"${d && d.title ? ` title="${esc(d.title)}"` : ''}>${d ? esc(d.date) : '<span class="dim">🔎 searching…</span>'}</td><td data-ms-disp="${esc(k)}" data-f="name"${d && d.title ? ` title="${esc(d.title)}"` : ''}>${d ? esc(d.name) : '<span class="dim">🔎 searching…</span>'}</td>`;
  }
  async function loadDispatch(keys) {
    dsHydrate();
    const need = [...new Set((keys || []).map(bcKey).filter((k) => k && !dispVerified.has(k)))];
    if (!need.length || !FF.data || !FF.data.dispatchLookup) return null;
    const { map, meta } = await FF.data.dispatchLookup(need);
    need.forEach((k) => { const got = map.get(k) || null; dispVerified.add(k); if (got || !dispCache.get(k)) dispCache.set(k, got); });   // saved hit ko khaali jawab se mat mitao
    dsPersist();
    return meta;
  }
  async function fillDispatch(root, res) {
    if (!root || !res || !(res.tags || []).length) return;
    try {
      dsHydrate();
      root.querySelectorAll('td[data-ms-disp]').forEach((td) => { const c = dispCache.get(td.dataset.msDisp); if (!c) return; const d = dispText(c); td.textContent = td.dataset.f === 'date' ? d.date : d.name; if (d.title) td.title = d.title; });
      const meta = await loadDispatch(res.tags.slice(0, 60).map((t) => t.key));
      const first = root.querySelector('td[data-ms-disp]');
      const wrapEl = first && first.closest('.table-wrap');
      if (wrapEl && meta) {
        const errs = Object.values(meta.errors || {}), srcs = (meta.sources || []).map((s) => `${s.ok ? '✅' : '❌'} ${esc(s.label)}`).join(' · ');
        const old = wrapEl.previousElementSibling; if (old && old.classList.contains('ms-disp-note')) old.remove();
        if (errs.length) wrapEl.insertAdjacentHTML('beforebegin', `<p class="dim small ms-disp-note">⚠️ Dispatch ledger — ${srcs ? srcs + ' · ' : ''}${errs.map(esc).join(' · ')}</p>`);
      }
      root.querySelectorAll('td[data-ms-disp]').forEach((td) => {
        const d = dispText(dispCache.get(td.dataset.msDisp));
        td.textContent = td.dataset.f === 'date' ? d.date : d.name;
        if (d.title) td.title = d.title;
      });
    } catch (err) {
      root.querySelectorAll('td[data-ms-disp] .dim').forEach((sp) => { sp.textContent = '⚠'; sp.title = String((err && err.message) || err); });
    }
  }

  function resultsHtml(res) {
    if (!res.matched && res.livePending) return U.spinner(`“${res.q}” — searching for the barcode…`);
    if (!res.matched && res.liveFailed) return '<div class="ms-empty"><b>The barcode lookup is not complete yet.</b><p>Check your connection and press Enter again.</p></div>';
    if (!res.matched) {
      return `<div class="ms-empty"><b>“${esc(res.q)}” nothing found</b>
        <p>Search by name, TL, agent ID, TL ID, GV ID, barcode or tag ID. Part of a spelling or a few digits of an ID is enough.</p>
        ${res.heavy || res.livePending === false ? '' : '<p class="dim small">Enter 4+ digits of the barcode — live search will run.</p>'}</div>`;
    }
    lastPeople = res.people || [];
    const parts = [];
    if (res.people.length) {
      const rows = MP() && MP().reportDataRow ? res.people.slice(0, 60).map((p) => MP().reportDataRow(p)) : [];
      const table = rows.length ? `<section class="ms-section ms-data-section">
        <h3>📊 REPORT data at a glance <span class="dim small">FF → REPORT tab · GV → GV REPORT tab · Summary pages ke same numbers</span></h3>
        <p class="dim small ms-data-note">Har row: <b>Agent · TL · 📦 Stock · 🏷️ Total Issuance · 📅 Last Month</b> · TL rows show stock/issuance as <b>own + agents</b> (rollup). Click a number for the detail drawer, click a row for the full report 👇</p>
        ${MP().peopleTableHtml(rows, { id: 'ms-home-data', footer: true, limit: 25, sourceNote: 'Source: FF REPORT / GV REPORT' })}
      </section>` : '';
      parts.push(`${table}<section class="ms-section"><h3>🧑‍💼 Agents & TLs — full profile <span class="dim small">${U.fmt(res.people.length)} match</span></h3>
        <div class="ms-kundli-grid">${res.people.slice(0, 24).map(personKundli).join('')}</div></section>`);
    }
    if (res.tags.length) {
      const bcTid = res.tags.slice(0, 60).map((t) => { const f = t.ff[0] || {}, g = t.gv[0] || {}; return `${U.barcode(t.key)}\t${(f.tagId || g.tagId) || ''}`; }).join('\n');
      parts.push(`<section class="ms-section"><h3>🏷️ Tags / barcodes <span class="dim small">${U.fmt(res.tags.length)} match</span> <button type="button" class="cp-btn" data-copy="${esc(bcTid)}" title="Copy barcode + Tag ID" aria-label="Copy barcode and Tag ID">📋 Copy barcode + Tag ID</button></h3>
        ${res.tags.length === 1 ? stockCardsHtml(res.tags[0]) : ''}
        <div class="table-wrap tg-wrap"><table class="tbl compact tg-tbl"><thead><tr><th>Barcode / serial</th><th>Tag ID</th><th class="ms-th-ff">In StockDataa</th><th class="ms-th-ff">FF holder</th><th class="ms-th-ff">FF TL</th><th class="ms-th-ff">FF mapping</th><th class="ms-th-gv">In GV stock</th><th class="ms-th-gv">GV holder</th><th class="ms-th-gv">GV TL</th><th class="ms-th-gv">GV unique</th><th class="ms-th-gv">GV mapping</th><th>Class</th><th>Allocated / Issued</th><th>Issued details</th><th>Dispatch date</th><th>Dispatched to</th></tr></thead><tbody>
        ${res.tags.slice(0, 60).map((t) => {
        const f = t.ff[0] || {}, g = t.gv[0] || {};
        const st = tagStatus(t), ss = stockSheets(t);
        const dash = (v) => { const x = realName(v); return x ? esc(x) : '<span class="dim">—</span>'; };
        const rowCls = st.office ? 'tg-office' : (st.ff.tone === 'green' || st.gv.tone === 'green') ? 'tg-mapped' : 'tg-stock';
        return `<tr class="${rowCls}"><td class="tg-bar"><b>${esc(U.barcode(t.key))}</b></td><td class="tg-tid">${esc((f.tagId || g.tagId) || '—')}</td>
            <td>${yesNo(ss.ff.in)}</td>
            <td>${ss.ff.in && ss.ff.office ? `<b>${esc(ss.ff.name)}</b><small>${esc(ss.ff.id)} · Office</small>` : `${dash(f.agentName)}${realName(f.agentId) ? `<small>${esc(f.agentId)}</small>` : ''}`}</td><td>${dash(tlText(f.tlName, 'ff'))}</td>
            <td>${ss.ff.in && ss.ff.office ? '<span class="badge ms-off">Office stock</span>' : `<span class="badge ${st.ff.tone}">${esc(st.ff.text)}</span>`}</td>
            <td>${yesNo(ss.gv.in)}</td>
            <td>${dash(g.agentName)}${realName(g.agentId) ? `<small>${esc(g.agentId)}</small>` : ''}</td><td>${dash(tlText(g.tlName, 'gv'))}</td>
            <td>${dash(g.gvName)}${realName(g.gvId) ? `<small>${esc(g.gvId)}</small>` : ''}</td><td><span class="badge ${st.gv.tone}">${esc(st.gv.text)}</span></td>
            <td><span class="tg-cls">${esc(f.cls || g.cls || '—')}</span></td><td class="tg-nowrap">${esc(f.allocated || g.allocated || '—')}</td><td class="tg-nowrap">${issuedDetail(f, g)}</td>${dispCellsHtml(t.key)}</tr>`;
      }).join('')}
        </tbody></table></div>${res.tags.length > 60 ? `<p class="dim small">First 60 rows shown — the full list is in the CSV.</p>` : ''}</section>`);
    }
    if (res.ids.length) {
      parts.push(`<section class="ms-section"><h3>🆔 ID matches <span class="dim small">${U.fmt(res.ids.length)}</span></h3>
        <div class="table-wrap"><table class="tbl compact"><thead><tr><th>ID</th><th>Naam</th><th>Role</th><th>TL</th><th></th></tr></thead><tbody>
        ${res.ids.slice(0, 40).map((v) => `<tr><td><b>${esc(v.id)}</b></td><td>${esc(v.name || '—')}</td><td>${esc(KIND_LABEL[v.kind] || v.kind)}${v.via ? ` <small class="dim">· ${esc(v.via)}</small>` : ''}</td><td>${esc(tlText(v.tl, v.kind && v.kind.startsWith('gv') ? 'gv' : 'ff') || '—')}</td><td><button class="btn tiny" data-ms-again="${esc(v.name || v.id)}">🔎 Open</button></td></tr>`).join('')}
        </tbody></table></div></section>`);
    }
    return parts.join('');
  }

  function openPanel(q, opts) {
    closePanel();
    let res = typeof q === 'object' && q !== null ? q : search(q);
    const o = opts || {};
    const wrap = U.h(`<div class="ms-panel" id="ms-panel" role="dialog" aria-modal="true" aria-label="Master search results">
      <div class="ms-panel-backdrop" data-ms-close></div>
      <div class="ms-panel-box">
        <div class="ms-panel-head">
          <div><span class="ms-panel-kicker">🔎 Master search</span><h2 data-ms-title>${esc(/^\d{12,20}$/.test(clean(res.q)) ? U.barcode(res.q) : (res.q || o.title || 'Results'))}${res.tags && res.tags.length === 1 ? headExtra(res.tags[0]) : ''}</h2>
            <small class="dim" data-ms-result-state>${U.fmt(res.matched)} match · ${res.heavy ? 'barcode register ready ✓' : (res.livePending ? 'barcode live search…' : 'barcode register loading… (live search on)')}</small></div>
          <div class="btn-row">
            ${res.tags && res.tags.length === 1 ? `<button class="btn small" type="button" data-ts-story="${esc(res.tags[0].key || res.q)}">🧭 Full movement</button>` : ''}
            <button class="btn small" data-ms-csv>⬇ CSV</button>
            <button class="btn small" data-ms-pdf>📄 PDF</button>
            <button class="btn small" data-ms-close>✕ Close</button>
          </div>
        </div>
        <div class="ms-panel-body">${resultsHtml(res)}</div>
      </div>
    </div>`);
    document.body.appendChild(wrap);
    document.body.classList.add('no-scroll');
    const body = wrap.querySelector('.ms-panel-body');
    const paint = () => {
      body.innerHTML = resultsHtml(res);
      try { const ttl = wrap.querySelector('[data-ms-title]');
      if (ttl) { Array.prototype.slice.call(ttl.querySelectorAll('.tg-where,.tg-holder,.ms-st-chip')).forEach((x) => x.remove()); if (res.tags && res.tags.length === 1) ttl.insertAdjacentHTML('beforeend', headExtra(res.tags[0])); } } catch { /* title badge optional */ }
      const status = wrap.querySelector('[data-ms-result-state]');
      if (status) status.textContent = `${U.fmt(res.matched)} match · ${res.livePending ? 'barcode live search…' : res.liveFailed ? 'lookup incomplete — retry' : 'search complete ✓'}`;
      if (FF.app && FF.app.enhanceTables) FF.app.enhanceTables(wrap);
      inlineSingle(body, res);
      fillDispatch(body, res);
    };
    paint();
    let stopWatching = null;
    if (res.livePending) stopWatching = onIndexReady(() => {
      if (!wrap.isConnected) { if (stopWatching) stopWatching(); return; }
      res = search(res.q);
      paint();
      if (!res.livePending && stopWatching) stopWatching();
    });
    wrap.__msStopWatching = () => { if (stopWatching) stopWatching(); };
    wrap.addEventListener('click', async (e) => {
      if (e.target.closest('[data-ms-close]')) { closePanel(); return; }
      if (e.target.closest('[data-mp-agent]')) { closePanel(); return; }
      if (e.target.closest('[data-kpi]')) { closePanel(); return; }
      const inl = e.target.closest('[data-ms-inline]');
      if (inl) { toggleCardInline(inl); return; }
      const prof = e.target.closest('[data-ms-profile]');
      if (prof) { const person = personByKey(prof.dataset.msProfile); if (person && MP()) { closePanel(); MP().open(person); } return; }
      const a = e.target.closest('[data-ms-agent360]');
      if (a) { closePanel(); if (FF.cockpit && FF.cockpit.agent360) FF.cockpit.agent360({ name: a.dataset.msAgent360 }).catch(() => {}); return; }
      const t = e.target.closest('[data-ms-tags]');
      if (t) { const name = t.dataset.msTags; closePanel(); FF.app.navigate('masterStock', { q: name }); return; }
      const again = e.target.closest('[data-ms-again]');
      if (again) { const nq = again.dataset.msAgain; closePanel(); const input = U.$('#master-search-input'); if (input) input.value = nq; openPanel(nq); return; }
      const csv = e.target.closest('[data-ms-csv]');
      if (csv) {
        if ((res.tags || []).length) { try { await loadDispatch(res.tags.map((t) => t.key)); } catch { /* CSV bina dispatch columns ke bhi chalegi */ } }
        const rows = [];
        res.tags.forEach((tt) => { const f = tt.ff[0] || {}, g = tt.gv[0] || {}; const st = tagStatus(tt); const d = dispText(dispCache.get(bcKey(tt.key))); rows.push(['Tag', U.barcode(tt.key), f.agentName || '', f.tlName || '', g.agentName || '', g.tlName || '', g.gvName || '', f.cls || g.cls || '', st.t, f.allocated || g.allocated || '', 1, d.date === '—' ? '' : d.date, d.name === '—' ? '' : d.name, (() => { const ss = stockSheets(tt); return ss.label; })(), (() => { const ss = stockSheets(tt); return ss.ff.in ? `${ss.ff.id} · ${ss.ff.name}${ss.ff.office ? ' (office)' : ''}` : ''; })()]); });
        res.people.forEach((p) => rows.push(['Person', p.name, KIND_LABEL[p.kind] || p.kind, [...p.tlSet].join(' / '), p.sub || '', '', '', [...p.classMap.keys()].join(' '), '', p.last || '', p.bars.size || p.n || 0, '', '']));
        res.ids.forEach((v) => rows.push(['ID', v.id, v.name || '', KIND_LABEL[v.kind] || v.kind, v.tl || '', '', '', '', '', '', 1, '', '']));
        const totCount = U.sum(rows, (r) => Number(r[10]) || 0);
        rows.push(['Grand Total', `${rows.length} matches`, '', '', '', '', '', '', '', '', totCount, '', '']);
        U.downloadCsv(`master-search-${U.slug(res.q || 'results')}-${U.stamp()}.csv`,
          ['Type', 'Key / Name', 'FF or Agent', 'TL / Role', 'GV holder / ID', 'GV TL', 'GV unique', 'Class', 'Status', 'Allocated / Last', 'Count', 'Dispatch date', 'Dispatched to', 'Stock sheets', 'StockDataa holder'], rows);
        return;
      }
      const pdfBtn = e.target.closest('[data-ms-pdf]');
      if (pdfBtn) {
        const pdfName = `master-search-${U.slug(res.q || 'results')}-${U.stamp()}.pdf`;
        if (U.downloadStart) U.downloadStart(pdfName, 'Preparing PDF…');
        if (U.downloadYield) await U.downloadYield();
        try {
          if (!FF.pdf && FF.lazy && FF.lazy.need) await FF.lazy.need('pdf');
          if (!FF.pdf || !FF.pdf.doc) throw new Error('The PDF module did not load');
          U.setButtonBusy(pdfBtn, true, 'PDF…');
          const rows = [];
          res.tags.forEach((tt) => { const f = tt.ff[0] || {}, g = tt.gv[0] || {}; const st = tagStatus(tt); rows.push(['Tag', U.barcode(tt.key), f.agentName || g.agentName || '', f.tlName || g.tlName || '', f.cls || g.cls || '', st.t, 1]); });
          res.people.forEach((p) => rows.push(['Person', p.name, KIND_LABEL[p.kind] || p.kind, [...p.tlSet].join(' / '), [...p.classMap.keys()].join(' '), p.last || '', p.bars.size || p.n || 0]));
          res.ids.forEach((v) => rows.push(['ID', v.id, v.name || '', KIND_LABEL[v.kind] || v.kind, v.tl || '', '', 1]));
          const totCount = U.sum(rows, (r) => Number(r[6]) || 0);
          const tblHtml = `<table style="width:100%;border-collapse:collapse;font-size:10.5px"><thead><tr style="background:#f1f5f9"><th style="border:1px solid #cbd5e1;padding:5px">Type</th><th style="border:1px solid #cbd5e1;padding:5px">Key / Name</th><th style="border:1px solid #cbd5e1;padding:5px">Role / Holder</th><th style="border:1px solid #cbd5e1;padding:5px">TL</th><th style="border:1px solid #cbd5e1;padding:5px">Class</th><th style="border:1px solid #cbd5e1;padding:5px">Status / Last</th><th style="border:1px solid #cbd5e1;padding:5px;text-align:right">Count</th></tr></thead><tbody>${rows.slice(0, 120).map((r) => `<tr>${r.map((c, i) => `<td style="border:1px solid #e2e8f0;padding:4px 6px;${i === 6 ? 'text-align:right;font-weight:700' : ''}">${esc(c)}</td>`).join('')}</tr>`).join('')}<tr style="background:#eff6ff;font-weight:800"><td colspan="6" style="border:1px solid #cbd5e1;padding:5px 6px">Grand Total (${rows.length} matches)</td><td style="border:1px solid #cbd5e1;padding:5px 6px;text-align:right">${U.fmt(totCount)}</td></tr></tbody></table>`;
          const page = FF.pdf.doc({ title: `Master Search · ${res.q || 'Results'}`, sub: `${U.fmt(res.matched)} matches`, meta: new Date().toLocaleString('en-IN'), body: tblHtml });
          await FF.pdf.download([page], pdfName);
          U.toast('Master search PDF downloaded ✓', 'ok');
        } catch (err) {
          if (U.downloadFail) U.downloadFail(pdfName, (err && err.message) || 'Master Search PDF failed');
          throw err;
        } finally {
          U.setButtonBusy(pdfBtn, false);
        }
        return;
      }
      if (!e.target.closest('.ms-panel-box')) closePanel();
    });
    // ESC closes (only while this panel is on top)
    const onKey = (ev) => { if (ev.key === 'Escape') { closePanel(); document.removeEventListener('keydown', onKey); } };
    document.addEventListener('keydown', onKey);
    wrap.addEventListener('ms:closed', () => document.removeEventListener('keydown', onKey));
    return res;
  }
  function closePanel() {
    const el = U.$('#ms-panel');
    if (el) { if (el.__msStopWatching) el.__msStopWatching(); el.dispatchEvent(new Event('ms:closed')); el.remove(); }
    if (!U.$('.drawer.open') && !U.$('.palette-backdrop:not([hidden])')) document.body.classList.remove('no-scroll');
  }

  // ---------------------------------------------------------------- topbar search bar
  let suggestApi = null;
  let mountedTopbar = false;
  /** 🔎 Naya flow (v3.46): naam / ID search → seedha Management → **Master Search page**,
   *  jahan click karte hi uska poora related data (FF + GV) khul jaata hai — koi results list / modal box nahi.
   *  Barcode / tag-ID searches purane panel (tag-level rows) me hi jaate hain. */
  function openSearchPage(q, person) {
    // Barcode Enter stays on the light tag panel: no profile modules/REPORT load in its way.
    if (!person && isBarcodeQuery(q)) { state.lastQuery = clean(q); openPanel(q); return true; }
    if (!person && FF.aliases) q = FF.aliases.map(q);   // Assistant / Agent ID (Sheet4) → New ID
    if (person && person.merged) {
      const m = person.merged; state.mergedPick = m;
      const params = { q: clean(m.ff.name), mg: '1' };
      try { if (FF.app && FF.app.navigate) { FF.app.navigate('masterSearch', params); return true; } } catch {}
      try { location.hash = `#/masterSearch?q=${encodeURIComponent(params.q)}&mg=1`; return true; } catch { return false; }
    }
    const p = person || {};
    // A selected suggestion is authoritative: route using the selected person's canonical name,
    // not the stale/free-typed query text. This prevents URL q=one-name + id=another-person mismatches.
    const name = clean(p.name || q);
    if (name.length < 2) { U.toast('Type at least 2 letters / digits', 'warn'); return false; }
    const kind = clean(p.kind);
    const id = clean(p.id || p.sub);
    const ch = /^gv-/i.test(kind) ? 'gv' : /^ff-/i.test(kind) ? 'ff' : '';
    state.lastQuery = name;
    const params = { q: name };
    if (id) params.id = id;
    if (ch) params.ch = ch;
    // v3.125.278 — TL aur agent ki ID same ho sakti hai (Sumit Dixit APS016090): jo chuna wahi khule
    if (/tl$/i.test(kind)) params.k = 'tl'; else if (/agent$/i.test(kind)) params.k = 'agent';
    // Canonical route: every topbar / Master Search selection opens the same Master Search renderer.
    try { if (FF.app && FF.app.navigate) { FF.app.navigate('masterSearch', params); return true; } } catch {}
    try { const extra = `${id ? `&id=${encodeURIComponent(id)}` : ''}${ch ? `&ch=${encodeURIComponent(ch)}` : ''}${params.k ? `&k=${params.k}` : ''}`; location.hash = `#/masterSearch?q=${encodeURIComponent(name)}${extra}`; return true; } catch { return false; }
  }

  function mountTopbar(force) {
    // Access gate: bina 'masterSearch' permission ke top-bar search dikhna hi nahi chahiye.
    if (!(FF.auth && typeof FF.auth.can === 'function' && FF.auth.can('masterSearch'))) {
      const stale = document.getElementById('master-search');
      if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
      mountedTopbar = false;
      return false;
    }
    if (force === true) mountedTopbar = false;
    try { if (FF.aliases && FF.aliases.load) FF.aliases.load().then(() => emit()).catch(() => {}); } catch { /* ignore */ }
    try { SNAP.ensure(); if (!SNAP.timer) { SNAP.timer = setInterval(() => SNAP.ensure(), 5 * 60e3); } } catch { /* ignore */ }
    const actions = U.$('#top-actions');
    // Guard: dobara mount na ho (querySelector par bharosa nahi — DOM shim/iframe me naya element
    // bhi mil sakta hai, isliye innerHTML + module flag dono check karte hain).
    if (!actions || mountedTopbar || /master-search/.test(String(actions.innerHTML || ''))) return false;
    mountedTopbar = true;
    const wrap = U.h(`<div class="master-search" id="master-search">
      <div class="master-search-row">
        <div class="master-search-input">
          <span class="ms-ico" aria-hidden="true">🔎</span>
          <input id="master-search-input" class="input" type="search" placeholder="Search agent, TL, ID, barcode or VRN" autocomplete="off"
            aria-label="Global search across First Forward and GV agents, TLs, IDs, barcodes and tag IDs">
          <button class="ms-clear" id="master-search-clear" type="button" title="Clear search" aria-label="Clear search" hidden>✕</button>
          <kbd class="ms-kbd">/</kbd>
        </div>
        <button class="ms-range-btn" id="master-search-range" type="button" title="📅 Open the Date range (from → to) report" aria-label="Date range search">📅</button>
      </div>
      <div class="ms-range-pop" id="ms-range-pop" hidden>
        <b>📅 Range report: from date to date</b>
        <div class="ms-range-inputs">
          <label>From <input class="input" type="date" id="ms-range-from"></label>
          <label>To <input class="input" type="date" id="ms-range-to"></label>
        </div>
        <div class="ms-range-chips" id="ms-range-chips"></div>
        <div class="ms-range-actions">
          <button class="btn small primary" id="ms-range-go">📊 Open report</button>
          <button class="btn small" id="ms-range-cancel">✕</button>
        </div>
      </div>
      <div class="ms-hint" id="master-search-hint" hidden></div>
    </div>`);
    // Pehle slot me lagao (title ke turant baad) — insertBefore na ho to prepend/appendChild.
    if (typeof actions.insertBefore === 'function' && actions.firstChild !== undefined) actions.insertBefore(wrap, actions.firstChild);
    else if (typeof actions.prepend === 'function') actions.prepend(wrap);
    else actions.appendChild(wrap);
    const input = U.$('#master-search-input', wrap);
    const hint = U.$('#master-search-hint', wrap);
    warmFull();
    try { if (!FF.smartQ && FF.lazy && FF.lazy.inject) FF.lazy.inject('smartQ').catch(() => {}); } catch { /* optional */ }
    suggestApi = U.suggest(input, {
      min: 1, max: 16,
      submitOnEnter: (q) => normBar(q).length >= 4 && /\d/.test(q),
      items: () => suggestItems(input.value),
      onPick: (it) => {
        // Hard cleanup + suspend current instance so no async refresh can reopen the dropdown.
        try { if (suggestApi && suggestApi.suspend) suggestApi.suspend(); } catch {}
        try { if (suggestApi && suggestApi.close) suggestApi.close(); } catch {}
        if (it.none) return;
        if (it.merged) { try { remember(it.label); } catch { /* optional */ } openSearchPage(it.merged.ff.name, { merged: it.merged }); return; }
        if (it.q && FF.smartQ) { if (it.q === '__catalog') FF.smartQ.openCatalog(); else FF.smartQ.open(it.q, it.qn || 10); return; }
        try { remember(it.label || (it.person && it.person.name) || it.barcode); } catch { /* optional */ }
        if (it.barcode) { openPanel(it.barcode); return; }              // 🏷️ barcode/tag = tag-level rows (list yahan theek)
        // v3.125.278 — click turant: input blur (dropdown wapas na khule) + agle frame me profile (click hang na lage)
        try { input.blur(); } catch { /* ignore */ }
        if (it.person && it.person.name) { const pp = it.person; requestAnimationFrame(() => openSearchPage(pp.name, pp)); return; }
        openSearchPage(it.label);
      },
      onEnter: (q) => {
        try { if (suggestApi && suggestApi.suspend) suggestApi.suspend(); } catch {}
        try { if (suggestApi && suggestApi.close) suggestApi.close(); } catch {}
        const sq = smartQs(q);
        if (sq.length && !suggestItemsRaw(q).some((it) => it.person || it.barcode)) { if (sq[0].q === '__catalog') FF.smartQ.openCatalog(); else FF.smartQ.open(sq[0].q, sq[0].qn || 10); return; }
        if (clean(q).length >= 2) { try { remember(q); } catch { /* optional */ } openSearchPage(q); }
      }
    });
    // 🕘⭐ Recent + pinned searches — shown when the box is focused and empty (this device only).
    const RKEY = 'ff_ms_recent';
    const readR = () => { try { const a = JSON.parse(localStorage.getItem(RKEY) || '[]'); return Array.isArray(a) ? a.filter((x) => x && x.label) : []; } catch { return []; } };
    const writeR = (a) => { try { localStorage.setItem(RKEY, JSON.stringify(a.slice(0, 40))); } catch { /* private mode */ } };
    const remember = (label) => {
      label = clean(label); if (label.length < 2) return;
      const a = readR(); const i = a.findIndex((x) => x.label.toLowerCase() === label.toLowerCase());
      const pinned = i >= 0 && a[i].pinned; if (i >= 0) a.splice(i, 1);
      a.unshift({ label, pinned: !!pinned, at: Date.now() });
      const keep = a.filter((x) => x.pinned).concat(a.filter((x) => !x.pinned).slice(0, 8));
      writeR(keep);
    };
    remember.read = readR; remember.write = writeR;
    mountTopbar.remember = remember;
    const panel = U.h('<div class="ms-recent" id="master-search-recent" hidden></div>');
    wrap.appendChild(panel);
    const chips = U.h('<div class="ms-chips" id="master-search-chips" role="group" aria-label="Search filter" hidden></div>');
    wrap.appendChild(chips);
    const paintChips = () => { chips.innerHTML = CHIP_FILTERS.map(([k, l]) => `<button type="button" class="ms-chip${chipFilter === k ? ' on' : ''}" data-ms-chip="${k}" aria-pressed="${chipFilter === k}">${l}</button>`).join(''); };
    paintChips();
    input.addEventListener('focus', () => { chips.hidden = false; });
    document.addEventListener('mousedown', (e) => { if (!chips.hidden && !wrap.contains(e.target)) chips.hidden = true; });
    chips.addEventListener('mousedown', (e) => e.preventDefault());
    chips.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('[data-ms-chip]'); if (!b) return;
      chipFilter = b.dataset.msChip; paintChips();
      try { if (suggestApi && suggestApi.refresh && clean(input.value).length >= 1) suggestApi.refresh(); } catch { /* ignore */ }
      input.focus();
    });
    const paintRecent = () => {
      const a = readR();
      const pinned = a.filter((x) => x.pinned), recent = a.filter((x) => !x.pinned).slice(0, 6);
      if (!pinned.length && !recent.length) { panel.hidden = true; return; }
      const row = (x) => `<div class="ms-recent-row"><button type="button" class="ms-recent-go" data-ms-go="${esc(x.label)}">${x.pinned ? '⭐' : '🕘'} ${esc(x.label)}</button><button type="button" class="ms-recent-pin" data-ms-pin="${esc(x.label)}" title="${x.pinned ? 'Unpin' : 'Pin'}">${x.pinned ? '★' : '☆'}</button></div>`;
      panel.innerHTML = (pinned.length ? '<div class="ms-recent-h">Pinned</div>' + pinned.map(row).join('') : '') + (recent.length ? '<div class="ms-recent-h">Recent</div>' + recent.map(row).join('') : '');
      panel.hidden = false;
    };
    input.addEventListener('focus', () => { if (!clean(input.value)) paintRecent(); });
    input.addEventListener('input', () => { panel.hidden = true; });
    document.addEventListener('mousedown', (e) => { if (!panel.hidden && !wrap.contains(e.target)) panel.hidden = true; });
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape') panel.hidden = true; });
    panel.addEventListener('mousedown', (e) => e.preventDefault()); // input ka focus na jaye
    panel.addEventListener('click', (e) => {
      const go = e.target.closest && e.target.closest('[data-ms-go]');
      const pin = e.target.closest && e.target.closest('[data-ms-pin]');
      if (pin) { const a = readR(); const it = a.find((x) => x.label === pin.dataset.msPin); if (it) { it.pinned = !it.pinned; writeR(a); paintRecent(); } return; }
      if (go) { panel.hidden = true; input.value = go.dataset.msGo; remember(go.dataset.msGo); openSearchPage(go.dataset.msGo); }
    });
    // Index / data ready hote hi khula dropdown refresh — warna "search ho raha hai…" placeholder agli key tak atka rehta tha.
    let refreshTimer = 0;
    onIndexReady(() => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        try { if (suggestApi && suggestApi.refresh && input.isConnected && document.activeElement === input && clean(input.value).length >= 2) suggestApi.refresh(); } catch { /* ignore */ }
      }, 150);
    });
    // ✕ Clear button — input khali karo, suggestions band, wapas focus
    const clearBtn = U.$('#master-search-clear', wrap);
    const syncClear = () => { if (clearBtn) clearBtn.hidden = !input.value; };
    input.addEventListener('input', syncClear);
    if (clearBtn) clearBtn.addEventListener('click', () => {
      input.value = '';
      syncClear();
      if (suggestApi && suggestApi.close) suggestApi.close();
      input.focus();
    });
    syncClear();
    // 📅 Date-range (from → to) popover — Range Report kholta hai
    const rangeBtn = U.$('#master-search-range', wrap);
    const pop = U.$('#ms-range-pop', wrap);
    if (rangeBtn && pop) {
      const dk = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const today = new Date();
      const back = (days) => { const d = new Date(today); d.setDate(d.getDate() - days + 1); return dk(d); };
      const presets = [
        { label: 'Aaj', from: dk(today), to: dk(today) },
        { label: 'Last 7 days', from: back(7), to: dk(today) },
        { label: 'This month', from: dk(new Date(today.getFullYear(), today.getMonth(), 1)), to: dk(today) },
        { label: 'Last month', from: dk(new Date(today.getFullYear(), today.getMonth() - 1, 1)), to: dk(new Date(today.getFullYear(), today.getMonth(), 0)) },
        { label: 'Last 30 days', from: back(30), to: dk(today) }
      ];
      const chipsBox = U.$('#ms-range-chips', pop);
      const fromI = U.$('#ms-range-from', pop), toI = U.$('#ms-range-to', pop);
      if (chipsBox) chipsBox.innerHTML = presets.map((p) => `<button class="chip" data-msr-from="${p.from}" data-msr-to="${p.to}">${p.label}</button>`).join('');
      const openPop = () => {
        if (!fromI.value) fromI.value = dk(new Date(today.getFullYear(), today.getMonth(), 1));
        if (!toI.value) toI.value = dk(today);
        pop.hidden = false;
      };
      rangeBtn.addEventListener('click', (e) => { e.stopPropagation(); if (pop.hidden) openPop(); else pop.hidden = true; });
      pop.addEventListener('click', (e) => {
        e.stopPropagation();
        const chip = e.target.closest('[data-msr-from]');
        if (chip) { fromI.value = chip.dataset.msrFrom; toI.value = chip.dataset.msrTo; return; }
        if (e.target.closest('#ms-range-go')) {
          let f = fromI.value, t = toI.value;
          if (!f || !t) { U.toast('Select both the From and To dates', 'warn'); return; }
          if (f > t) { const x = f; f = t; t = x; }
          pop.hidden = true;
          if (FF.app && FF.app.navigate) FF.app.navigate('rangeReport', { from: f, to: t });
          else location.hash = `#/rangeReport?from=${f}&to=${t}`;
        }
        if (e.target.closest('#ms-range-cancel')) pop.hidden = true;
      });
      document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && e.target !== rangeBtn) pop.hidden = true; });
    }
    // '/' focuses the search bar (Google style) unless already typing in a field
    if (!mountTopbar.boundSlash) {
      mountTopbar.boundSlash = true;
      document.addEventListener('keydown', (e) => {
        if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
        const el = document.activeElement;
        const tag = el && el.tagName ? el.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select' || (el && el.isContentEditable)) return;
        e.preventDefault();
        const box = U.$('#master-search-input');
        if (box) box.focus();
      });
    }
    onIndexReady(() => { if (hint) { hint.hidden = false; hint.textContent = state.full && state.full.fullLoaded ? '✓ barcode / tag register ready' : ''; } });
    return true;
  }

  // ---------------------------------------------------------------- home page big search
  function invalidate() {
    state.generation++;
    state.light = null; state.lightPromise = null;
    state.full = null; state.fullPromise = null; state.fullError = null;
    state.results = null;
    live.map.clear(); live.order.length = 0;
    emit();
  }

  // -------------------------------------------------------------------------------------------------
  // 🔎 Management → Master Search (page)  (v3.46)
  //
  //   Seedha naam / ID / mobile type karo → click karo → us insaan ka POORA related data (FF + GV
  //   dono ka combined report + per-channel profile) usi page par khul jaata hai. Koi results list /
  //   modal box nahi — ek se zyada log match hon to sirf ek line ke naam-chips.
  //
  //   Report component FF.searchReport.render() belongs to (numbers 100% masterProfile / GV truth se).
  // -------------------------------------------------------------------------------------------------
  function pageRender(root, params) {
    // Reusing #main must not accumulate old click/index handlers and duplicate each open.
    if (root.__mspCleanup) root.__mspCleanup();
    const pageOffs = [];
    // v3.125.278 — topbar search ka dropdown mat todo (pehle har page render par wo bhi destroy ho jaata tha)
    try { if (U.destroyAllSuggestions) U.destroyAllSuggestions(suggestApi || undefined); } catch { /* stale suggestion portals */ }
    // v3.125.278 — page dobara render ho (data update / same-link click) to jo type kar rahe the wo na mite
    const prevQ = root.querySelector ? root.querySelector('#msp-q') : null;
    const keepTyped = prevQ && prevQ.isConnected ? { v: prevQ.value, focus: document.activeElement === prevQ, pos: prevQ.selectionStart } : null;
    try { if (root.__mspSuggestDestroy) root.__mspSuggestDestroy(); } catch { /* stale suggestion portal */ }
    root.__mspSuggestDestroy = null;
    const asked = clean((params && (params.q || params.name)) || '');
    const askedId = clean((params && (params.id || params.agentId || params.tlId)) || '');
    let chFilter = (params && (params.ch || params.channel)) || '';   // '' = dono · 'ff' · 'gv'
    const askedKind = String((params && params.k) || '').toLowerCase();   // 'tl' | 'agent' | ''
    const wantMerged = !!(params && String(params.mg) === '1');
    let groups = [];
    let current = null;
    let runSeq = 0, stopTagWatch = null;

    /** ⚡ v3.125.502 — naam par click karte hi (data aane se pehle) profile ka dhancha + animation: koi blank/'loading' ruka hua nahi lagta. */
    const profileShell = (nm) => `<div class="msp-shell" role="status" aria-live="polite">
      <div class="msp-hero msp-shell-hero"><span class="ms-avatar ff">${esc(String(nm || '?').slice(0, 1).toUpperCase())}</span>
        <div class="msp-hero-id"><b>${esc(nm || '')}</b><div class="msp-shell-sub">the profile is opening<span class="msp-dots"><i></i><i></i><i></i></span></div></div></div>
      <div class="msp-shell-grid">${'<div class="skel skel-card"></div>'.repeat(4)}</div>
      <div class="skel skel-line w80"></div><div class="skel skel-line w60"></div><div class="skel skel-block"></div></div>`;
    const nextPaint = () => new Promise((ok) => { let d = false; const f = () => { if (!d) { d = true; ok(); } }; try { requestAnimationFrame(() => setTimeout(f, 0)); } catch { /* ignore */ } setTimeout(f, 80); });
    root.innerHTML = `<div class="page msp-page">
      <div class="card msp-search-card msp-compact"><div class="card-body">
        <div class="msp-search">
          <h1 class="msp-title" title="GV + First Forward · name · agent · TL · ID · mobile · barcode">🔎 Master Search</h1>
          <input id="msp-q" class="input" type="search" value="${esc(asked)}" placeholder="Name / ID / mobile / barcode… then Enter" autocomplete="off" aria-label="Master search">
          <button class="btn primary" data-msp-go>Search</button>
          <div class="msp-filters">
            <button class="chip${chFilter === '' ? ' on' : ''}" data-msp-ch="">🎯 Dono</button>
            <button class="chip${chFilter === 'ff' ? ' on' : ''}" data-msp-ch="ff">🟦 FF</button>
            <button class="chip${chFilter === 'gv' ? ' on' : ''}" data-msp-ch="gv">🟩 GV</button>
            <span class="ms-register-state" id="msp-state"></span>
          </div>
          <a class="btn small msp-bcr" href="#/tagTracker" title="Tag Tracker: barcodes, tag IDs or vehicles, one or thousands">🧭 Tag Tracker</a>
          <button class="btn small" data-msp-refresh title="Index refresh">🔄</button>
        </div>
        <div class="msp-chips" id="msp-quick"></div>
      </div></div>
      <div id="msp-out">${asked && asked.length >= 2 && !/^\d{8,}$/.test(asked.replace(/\D/g, '')) ? profileShell(asked) : '<div class="card"><div class="card-body empty">👆 <b>Type a name or ID</b> — the full FF + GV data of that person will appear here.</div></div>'}</div>
      <div id="msp-trend"></div>
    </div>`;

    const input = U.$('#msp-q', root);
    if (keepTyped && keepTyped.focus && keepTyped.v && keepTyped.v !== asked && input) {
      input.value = keepTyped.v;
      try { input.focus(); if (keepTyped.pos != null) input.setSelectionRange(keepTyped.pos, keepTyped.pos); } catch { /* ignore */ }
    }
    const out = U.$('#msp-out', root);
    const quick = U.$('#msp-quick', root);
    const stateEl = U.$('#msp-state', root);
    const paintState = () => { if (stateEl) stateEl.innerHTML = (state.full && state.full.fullLoaded) ? '<span class="badge green">barcode register ready ✓</span>' : '<span class="badge green">⚡ Barcode live lookup</span>'; };
    paintState();
    pageOffs.push(onIndexReady(paintState));

    const isTlP = (p) => /tl$/.test(String(p && p.kind));
    const chOfP = (p) => (String(p && p.kind).startsWith('gv') ? 'gv' : 'ff');
    const tlOfP = (p) => { try { return ((p.tlSet && [...p.tlSet][0]) || p.tl || ''); } catch { return ''; } };
    const gvSpec = (p) => ({ kind: p.kind, name: p.name, id: p.sub || p.id || '', tlName: tlOfP(p), direct: !!p.direct });
    const lightPeople = () => { try { return state.light && state.light.people ? [...state.light.people.values()] : []; } catch { return []; } };

    function paintQuick() {
      if (!quick) return;
      // One chip per NAME (the same TL/agent used to appear twice — once per channel); channel dots show where they exist.
      const byName = new Map();
      lightPeople()
        .filter((p) => !chFilter || chOfP(p) === chFilter)
        .sort((a, b) => (isTlP(b) ? 1 : 0) - (isTlP(a) ? 1 : 0) || String(a.name).localeCompare(String(b.name)))
        .forEach((p) => {
          const k = normName(p.name);
          const hit = byName.get(k);
          if (hit) { hit.chs.add(chOfP(p)); hit.tl = hit.tl || isTlP(p); return; }
          byName.set(k, { p, chs: new Set([chOfP(p)]), tl: isTlP(p) });
        });
      const list = [...byName.values()].slice(0, 10);
      quick.innerHTML = list.length
        ? `<span class="dim small">⚡ Open instantly:</span>${list.map(({ p, chs, tl }) => `<button type="button" class="msp-chip" data-msp-name="${esc(p.name)}" data-msp-person="${esc(p.kind + '|' + normId(p.sub || p.id || ''))}">${tl ? '👥' : '🧑‍💼'} ${esc(p.name)} <small>${chs.has('ff') ? '🟦' : ''}${chs.has('gv') ? '🟩' : ''}</small></button>`).join('')}`
        : '<span class="dim small">Building the index — suggestions will appear in 2 seconds.</span>';
    }
    paintQuick();

    /** One slim "pulse" line under the KPI cards — only what the cards above do NOT already show
     *  (GV: today's live count · FF: latest day + last 7 days). Month / last-month / stock live in the KPI cards. */
    const pulseItem = (label, value, sub) => `<span class="msp-pulse-i"><small>${label}</small><b>${value}</b>${sub ? `<em>${sub}</em>` : ''}</span>`;
    function gvStripHtml(person) {
      if (!person || chOfP(person) !== 'gv' || !FF.gvTruth || !FF.gvTruth.person) return '';
      let t = null;
      try { t = FF.gvTruth.person(gvSpec(person)); } catch { return ''; }
      if (!t) return '';
      const tk = (FF.gv && FF.gv.todayKey) ? FF.gv.todayKey() : U.dateKey(new Date());
      const warn = (t.warnings && t.warnings.length) ? `<span class="msp-pulse-warn" title="${esc(t.warnings.join(' · '))}">⚠️ ${esc(t.warnings[0])}</span>` : '';
      return `<div class="msp-pulse" data-msp-pulse="gv"><span class="msp-pulse-h">🟩 GV · live</span>${pulseItem(`Today · ${esc(U.labelDateKey(tk))}`, U.fmt(t.ledger.today.total), `VC4 ${U.fmt(t.ledger.today.vc4)} · Comm ${U.fmt(t.ledger.today.comm)}`)}${warn}</div>`;
    }

    /** 🟦 FF — EIR daily rows (First Forward data arrives T+1, so "today" alone is usually 0). */
    function ffStripHtml(person) {
      if (!person || chOfP(person) !== 'ff') return '';
      const daily = (FF.store && FF.store.get && FF.store.get('daily')) || [];
      const tk = U.dateKey(new Date());
      const nk = normName(person.name);
      const isT = isTlP(person), id = clean(person.sub || person.id || '');
      const mine = daily.filter((r) => r.channel !== 'GV Partner' && (isT ? normName(r.tlName) === nk : (normName(r.agentName) === nk || (id && normName(r.agentId) === normName(id)))));
      const sumOn = (key) => mine.filter((r) => r.key === key).reduce((s, r) => s + (Number(r.n) || 0), 0);
      const back = (days) => { const d = new Date(); d.setDate(d.getDate() - days); return U.dateKey(d); };
      const lastKey = mine.map((r) => String(r.key)).filter((k) => k < tk).sort().pop() || back(1);
      const from7 = back(7);
      const bins = { vc4: 0, vc20: 0, vc5p: 0, total: 0 };
      mine.filter((r) => String(r.key) >= from7 && String(r.key) < tk).forEach((r) => { const q = Number(r.n) || 0; bins.total += q; if (r.group === 'VC4') bins.vc4 += q; else if (r.group === 'VC20') bins.vc20 += q; else bins.vc5p += q; });
      return `<div class="msp-pulse" data-msp-pulse="ff"><span class="msp-pulse-h">🟦 FF · EIR</span>${pulseItem(`Latest day · ${esc(U.labelDateKey(lastKey))}`, U.fmt(sumOn(lastKey)), 'FF data arrives T+1')}${pulseItem('Last 7 days', U.fmt(bins.total), `VC4 ${U.fmt(bins.vc4)} · VC20 ${U.fmt(bins.vc20)} · VC5+ ${U.fmt(bins.vc5p)}`)}</div>`;
    }

    // ---- 📅 v3.51 — Date-wise issuance trend (agent / TL) --------------------------------------
    // Apna search bar: naam likho → us agent / TL ka ROZ ka issuance (VC4 · VC20 · VC5+ · total).
    // FF (EIR) ka data T+1 aata hai isliye aaj ki FF rows hata di jaati hain; GV ki bhi aaj ki row
    // is trend me nahi dikhti (user rule — 5 Oct jaisi aaj ki date kabhi na aaye).
    const trendEl = U.$('#msp-trend', root);
    const trend = { q: '', kind: 'agent', channel: '', ym: '' };
    const trendDaily = () => {
      let rows = (FF.store && FF.store.get && FF.store.get('daily')) || [];
      try { if (FF.filters && FF.filters.dropLaggedFf) rows = FF.filters.dropLaggedFf(rows); } catch { /* optional */ }
      // 🗓️ Aaj ki rows kabhi nahi (FF ka data T+1 aata hai; GV bhi is trend me kal tak hi) — user rule.
      const tk = U.dateKey(new Date());
      return rows.filter((r) => String(r.key) < tk);
    };
    function trendPickRows() {
      const chOk = (r) => !trend.channel || (trend.channel === 'gv' ? r.channel === 'GV Partner' : r.channel !== 'GV Partner');
      const rows = trendDaily().filter(chOk);
      const q = normName(trend.q);
      if (!q) return rows;
      return rows.filter((r) => (trend.kind === 'tl'
        ? normName(r.tlName) === q || normName(r.agentName) === q
        : normName(r.agentName) === q));
    }
    function trendHtml() {
      const rows = trendPickRows();
      const months = U.uniq(rows.map((r) => r.ym)).sort().slice(-6);
      const ym = months.includes(trend.ym) ? trend.ym : (months[months.length - 1] || U.reportYm());
      trend.ym = ym;
      const inMonth = rows.filter((r) => r.ym === ym);
      const byDay = new Map();
      inMonth.forEach((r) => {
        const d = byDay.get(r.day) || { day: r.day, vc4: 0, vc20: 0, vc5p: 0, total: 0 };
        const n = Number(r.n) || 0;
        d.total += n;
        if (r.group === 'VC4') d.vc4 += n; else if (r.group === 'VC20') d.vc20 += n; else d.vc5p += n;
        byDay.set(r.day, d);
      });
      const days = [...byDay.values()].sort((a, b) => a.day - b.day);
      const tot = (k) => U.sum(days, (d) => d[k]);
      // v3.52 — chart bhi VC4 · VC20 · VC5+ (stacked) — pehle sirf "Total tags" ki ek series thi.
      const chart = (days.length && FF.charts) ? FF.charts.bars({
        labels: days.map((d) => String(d.day)), ym, height: 220, showValues: true, legendAlways: true,
        series: [
          { name: 'VC4', values: days.map((d) => d.vc4), color: '#3c37a6' },
          { name: 'VC20', values: days.map((d) => d.vc20), color: '#fdba74' },
          { name: 'VC5+', values: days.map((d) => d.vc5p), color: '#c2410c' }
        ]
      }) : '';
      const pct = (n) => (tot('total') ? ` <small class="dim">${Math.round((n / tot('total')) * 100)}%</small>` : '');
      const peak = days.reduce((best, d) => (d.total > (best ? best.total : -1) ? d : best), null);
      const classChips = days.length ? `<div class="msp-trend-sum">
          <span class="msp-tsum vc4"><small>VC4</small><b>${U.fmt(tot('vc4'))}</b>${pct(tot('vc4'))}</span>
          <span class="msp-tsum vc20"><small>VC20</small><b>${U.fmt(tot('vc20'))}</b>${pct(tot('vc20'))}</span>
          <span class="msp-tsum vc5p"><small>VC5+</small><b>${U.fmt(tot('vc5p'))}</b>${pct(tot('vc5p'))}</span>
          <span class="msp-tsum total"><small>🏷️ Total · ${U.fmt(days.length)} days</small><b>${U.fmt(tot('total'))}</b> <small class="dim">avg ${U.fmt(tot('total') / Math.max(1, days.length), true)}/day</small></span>
          ${peak ? `<span class="msp-tsum peak"><small>⭐ Best day</small><b>${esc(U.labelDateKey(`${ym}-${U.pad2(peak.day)}`, true))}</b> <small class="dim">${U.fmt(peak.total)} tags</small></span>` : ''}
        </div>` : '';
      let cum = 0;
      const table = days.length ? `<div class="table-wrap tall"><table class="tbl compact msp-trend-tbl">
        <thead><tr><th>Date</th><th class="num">VC4</th><th class="num">VC20</th><th class="num">VC5+</th><th class="num">Total</th><th class="num">Cumulative</th></tr></thead>
        <tbody>${days.map((d) => { cum += d.total; return `<tr><td><b>${esc(U.labelDateKey(`${ym}-${U.pad2(d.day)}`, true))}</b></td><td class="num">${U.fmt(d.vc4)}</td><td class="num">${U.fmt(d.vc20)}</td><td class="num">${U.fmt(d.vc5p)}</td><td class="num"><b>${U.fmt(d.total)}</b></td><td class="num dim">${U.fmt(cum)}</td></tr>`; }).join('')}</tbody>
        <tfoot><tr class="row-total"><td>${U.fmt(days.length)} days</td><td class="num">${U.fmt(tot('vc4'))}</td><td class="num">${U.fmt(tot('vc20'))}</td><td class="num">${U.fmt(tot('vc5p'))}</td><td class="num">${U.fmt(tot('total'))}</td><td class="num dim">—</td></tr></tfoot></table></div>`
        : `<div class="empty-state">📅 No issuance found for this ${trend.q ? `name (<b>${esc(trend.q)}</b>)` : 'filter'} in ${U.labelYM(ym, true)} — try another month / channel.</div>`;
      return `<div class="card msp-trend-card"><div class="card-head"><div>
          <h3>📅 Date-wise issuance trend <span class="dim small">· agent ya TL</span></h3>
          <p class="dim small">Enter a name → daily issuance (VC4 · VC20 · VC5+). FF today data arrives tomorrow and the GV row of today is also not shown in this trend — today date is never shown.</p></div>
        <div class="card-right dim small">${trend.q ? `${trend.kind === 'tl' ? '👥' : '👤'} ${esc(trend.q)}${trend.channel ? ` · ${trend.channel === 'gv' ? '🟩 GV' : '🟦 FF'}` : ''}` : `Sab (${trend.channel ? (trend.channel === 'gv' ? '🟩 GV' : '🟦 FF') : 'FF + GV'} · kul ${U.fmt(trendDaily().length)} rows)`}</div></div>
        <div class="card-body">
          <div class="msp-trend-controls">
            <span class="msp-trend-find"><input class="input" id="msp-trend-q" type="search" placeholder="🔎 Enter Agent / TL name (empty = all)" value="${esc(trend.q)}" autocomplete="off" aria-label="Agent or TL for the date-wise trend"></span>
            <span class="msp-trend-kind"><button type="button" class="chip${trend.kind === 'agent' ? ' on' : ''}" data-msp-tkind="agent">🧑‍💼 Agent</button><button type="button" class="chip${trend.kind === 'tl' ? ' on' : ''}" data-msp-tkind="tl">👥 TL (whole team)</button></span>
            <span class="msp-trend-ch"><button type="button" class="chip${trend.channel === '' ? ' on' : ''}" data-msp-tch="">Dono</button><button type="button" class="chip${trend.channel === 'ff' ? ' on' : ''}" data-msp-tch="ff">🟦 FF</button><button type="button" class="chip${trend.channel === 'gv' ? ' on' : ''}" data-msp-tch="gv">🟩 GV</button></span>
            <label class="msp-trend-month">Mahina <select class="input" id="msp-trend-ym">${(months.length ? months : [ym]).map((m) => `<option value="${esc(m)}" ${m === ym ? 'selected' : ''}>${esc(U.labelYM(m, true))}</option>`).join('')}</select></label>
            <button type="button" class="btn small" data-msp-tclear ${trend.q ? '' : 'disabled'}>✕ Clear</button>
          </div>
          ${classChips}
          ${chart ? `<div class="msp-trend-chart">${chart}</div>` : ''}
          ${table}
        </div></div>`;
    }
    function paintTrend() {
      if (!trendEl || !trendEl.isConnected) return;
      trendEl.innerHTML = trendHtml();
      const input = U.$('#msp-trend-q', trendEl);
      // Purana dropdown hatao (har paint par naya input banta hai — warna body me orphan boxes jama hote).
      if (paintTrend._sug) { try { paintTrend._sug.destroy(); } catch { /* ignore */ } paintTrend._sug = null; }
      if (input) {
        paintTrend._sug = U.suggest(input, {
          items: () => lightPeople().slice(0, 400).map((p) => ({
            kind: isTlP(p) ? 'tl' : 'agent', kindLabel: isTlP(p) ? 'TL' : 'Agent', label: p.name,
            sub: `${chOfP(p) === 'gv' ? '🟩 GV' : '🟦 FF'}${tlOfP(p) ? ` · TL ${tlOfP(p)}` : ''}`, value: p.name
          })),
          onPick: (it) => { trend.q = it.value; trend.kind = it.kind; paintTrend(); },
          onEnter: (q) => { trend.q = clean(q || ''); paintTrend(); },
          min: 0
        });
        // v3.52 — type karte waqt suggestions dikhte hain (pick / Enter se apply); poora card tabhi
        // repaint hota hai jab box khaali ho jaaye ya naam exact match kare — warna dropdown har key par mar jaata tha.
        input.addEventListener('input', () => {
          const v = clean(input.value);
          clearTimeout(paintTrend._t);
          paintTrend._t = setTimeout(() => {
            const exact = v && lightPeople().some((p) => normName(p.name) === normName(v));
            if ((!v && trend.q) || (exact && normName(v) !== normName(trend.q))) {
              trend.q = v; const keep = document.activeElement === input; paintTrend();
              const box = U.$('#msp-trend-q', trendEl); if (box && keep) { box.focus(); try { box.setSelectionRange(box.value.length, box.value.length); } catch { /* ignore */ } }
            }
          }, 350);
        });
      }
      trendEl.querySelectorAll('[data-msp-tch]').forEach((b) => b.addEventListener('click', () => { trend.channel = b.dataset.mspTch; paintTrend(); }));
      trendEl.querySelectorAll('[data-msp-tkind]').forEach((b) => b.addEventListener('click', () => { trend.kind = b.dataset.mspTkind; paintTrend(); }));
      const ymSel = U.$('#msp-trend-ym', trendEl);
      if (ymSel) ymSel.addEventListener('change', () => { trend.ym = ymSel.value; paintTrend(); });
      const clr = trendEl.querySelector('[data-msp-tclear]');
      if (clr) clr.addEventListener('click', () => { trend.q = ''; paintTrend(); });
    }
    if (trendEl) {
      paintTrend();
      const need = (FF.store && FF.store.need) ? FF.store.need('daily') : Promise.resolve(null);
      Promise.resolve(need).catch(() => null).then(() => paintTrend());
    }
    /** Koi insaan khola → trend card usi ka ho jaata hai (ek click me date-wise data). */
    const trendFollow = (person) => { if (!trendEl || !person) return; trend.q = person.name; trend.kind = isTlP(person) ? 'tl' : 'agent'; trend.ym = ''; paintTrend(); };

    // ---- 📦 v3.52 — upar ke boxes: stock · issuance (VC4 · VC20 · VC5+) · priority · suggested dispatch ----
    // Pehle search ke upar sirf "aaj ka snapshot" tha (FF me to bas "aaj 0 — data kal aayega") aur
    // priority / suggested sirf neeche channel-tab kholne par milta tha. Ab har channel (FF / GV) ke
    // liye ek KPI card — numbers 100% masterProfile (REPORT + EIR + stock) ke, wahi jo report me hain.
    const num = (v) => Number(v) || 0;
    const prioChip = (p) => (p ? `<span class="badge ${/high/i.test(p) ? 'red' : /medium/i.test(p) ? 'amber' : 'green'}">${esc(p)}</span>` : '<span class="dim">—</span>');
    const sugPair = (net, gross) => `<span class="sug-pair sug-pair-tight"><span class="sug-result net" title="Required − stock"><small>After stock</small><b class="sug-chip">${U.fmt(net)}</b></span><span class="sug-result gross" title="Run-rate × days, stock not subtracted"><small>W/o stock</small><b class="sug-chip wo">${U.fmt(gross)}</b></span></span>`;
    const ymLabel = (ym) => { try { return ym ? U.labelYM(ym, true) : ''; } catch { return String(ym || ''); } };
    /** 🕒 Latest issuance (n>0) — din + us din ka sabse late time + qty + kitne days ago. {key,time,qty,days} ya null. */
    function lastActInfo(who, isTl, ch) {
      try {
        let rows = [];
        if (ch === 'gv' && FF.gv && FF.gv.liveDailyRows) { try { rows = FF.gv.liveDailyRows() || []; } catch { rows = []; } }
        if (!rows.length) rows = (FF.store && FF.store.get && FF.store.get('daily')) || [];
        const nk = normName(who.name), id = normName(who.id || '');
        const isGv = (r) => r.channel === 'GV Partner';
        let best = '', qty = 0, time = '';
        for (const r of rows) {
          if ((ch === 'gv') !== isGv(r)) continue;
          if (!(Number(r.n) > 0)) continue;
          const rid = normName(r.agentId);
          const hit = isTl ? (normName(r.tlName) === nk || normName(r.agentName) === nk)
            : (id && rid ? (rid === id || (rid.length !== id.length && normName(r.agentName) === nk)) : normName(r.agentName) === nk);   // same-type ID alag = doosra agent
          if (!hit) continue;
          const k = String(r.key || ''); if (!k) continue;
          if (k > best) { best = k; qty = 0; time = ''; }
          if (k === best) {
            qty += Number(r.n) || 0;
            const tm = String(r.time || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/);
            if (tm) { const t = `${tm[1].padStart(2, '0')}:${tm[2]}:${tm[3] || '00'}`; if (t > time) time = t; }
          }
        }
        if (!best) return null;
        const tk = U.dateKey(new Date());
        const days = Math.max(0, Math.round((new Date(tk + 'T00:00:00') - new Date(best + 'T00:00:00')) / 86400000));
        let t12 = '';
        if (time) { const [hh, mi, ss] = time.split(':').map(Number); t12 = `${String(((hh + 11) % 12) + 1).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(ss || 0).padStart(2, '0')} ${hh >= 12 ? 'PM' : 'AM'}`; }
        return { key: best, time: t12, qty, days };
      } catch { return null; }
    }
    /** 🕒 Last active — date + time + kitne days ago (card ke header me). */
    function lastActiveHtml(pr, isTl, ch) {
      const li = lastActInfo(pr, isTl, ch);
      if (!li) return ' · <span class="badge amber" title="No issuance data for this name">🕒 Last active: —</span>';
      const ago = li.days === 0 ? 'aaj' : li.days === 1 ? 'kal' : `${li.days} days ago`;
      const cls = li.days <= 3 ? 'green' : li.days <= 10 ? 'amber' : 'red';
      return ` · <span class="badge ${cls}" title="Latest issuance day (${esc(U.fmt(li.qty))} tags)">🕒 Last active: ${esc(U.labelDateKey(li.key))}${li.time ? ` · ${esc(li.time)}` : ''} · ${ago}</span>`;
    }
    /** Working days = distinct days this month with issuance (n>0) for this agent / TL. */
    function workedDays(pr, isTl, ch, ym) {
      try {
        let rows = [];
        if (ch === 'gv' && FF.gv && FF.gv.liveDailyRows) { try { rows = FF.gv.liveDailyRows() || []; } catch { rows = []; } }
        if (!rows.length) rows = (FF.store && FF.store.get && FF.store.get('daily')) || [];
        const nk = normName(pr.name), id = normName(pr.id || '');
        const days = new Set();
        for (const r of rows) {
          if ((ch === 'gv') !== (r.channel === 'GV Partner')) continue;
          if (!(Number(r.n) > 0)) continue;
          const k = String(r.key || ''); if (!k || (ym && k.slice(0, 7) !== ym)) continue;
          const hit = isTl ? (normName(r.tlName) === nk || normName(r.agentName) === nk) : (normName(r.agentName) === nk || (id && normName(r.agentId) === id));
          if (hit) days.add(k);
        }
        return days.size;
      } catch { return 0; }
    }
    /** 📈 v3.125.1093 — expected per class from each class' own pace, fitted to the expected total */
    function smartExpMap(sm, total) {
      const E = sm.expClasses || {}, sum = Object.values(E).reduce((a, b) => a + (Number(b) || 0), 0);
      if (!sum || !total) return E;
      const o = {}; let used = 0, big = null;
      Object.keys(E).forEach((k) => { o[k] = Math.round(total * (Number(E[k]) || 0) / sum); used += o[k]; if (!big || E[k] > E[big]) big = k; });
      if (big) o[big] += total - used;
      return o;
    }
    function kpiStripHtml(pr) {
      if (!pr) return '';
      const isTl = /tl$/.test(String(pr.kind || '')), ch = pr.ch || chOfP(pr);
      const s = pr.stock || {}, t = pr.totals || {}, d = pr.dispatch || {}, ts = pr.tlStock || {}, m = pr.months || {};
      const rcRows = rcRowsFor(pr, ch, isTl);   // 🎨 v3.125.700 — replacement / chassis per class
      /** v3.125.1120 — replacements / chassis expected this month: their share of the last 28 days (one day of the new month is too little to go by) */
      const rcExpected = (tot) => {
        const keys = rcRows.map((r) => r.key).filter(Boolean).sort(), last = keys[keys.length - 1]; if (!last || !(tot > 0)) return rcSums(rcRows, { ym: m.cur });
        const from = new Date(Date.parse(`${last}T00:00:00Z`) - 27 * 864e5).toISOString().slice(0, 10), W = rcRows.filter((r) => r.key >= from), n = W.reduce((a, r) => a + r.n, 0);
        return rcSums(W, {}, n ? tot / n : 0);
      };
      const rcMap = (map, binsObj, total) => { const sum = Object.values(map || {}).reduce((a, b) => a + (Number(b) || 0), 0); if (sum || !(Number(total) > 0)) return map || {}; const b = binsObj || {}; return { VC4: Number(b.VC4) || 0, VC20: Number(b.VC20) || 0, 'VC5+': Number(b['VC5+']) || 0 }; };
      const c = (pr.calc && pr.calc.total) || {};
      const p1 = pr.projT1 || null;
      // 🚦 Priority = stock cover (din) se — sheet ki priority sirf cover na ho tab fallback.
      const th = (FF.config && FF.config.thresholds) || {};
      const prioEff = c.cover != null ? (c.cover < (th.coverRed || 7) ? 'High' : c.cover < (th.coverOrange || 15) ? 'Medium' : 'Low') : (pr.priority || '');
      let bins = {};
      try { bins = (MP() && MP().groupBinsFor && MP().groupBinsFor(pr)) || {}; } catch { bins = {}; }
      // v3.100 — VC4 / VC20 / VC5+ = bold coloured tiles (ek line me), total optional
      const vcTiles = (v, total) => `<div class="msp-vcs">${[['VC4', 'v4'], ['VC20', 'v20'], ['VC5+', 'v5']].map(([k, c]) => `<span class="vc ${c}"><i>${k}</i><b>${U.fmt((v && v[k]) || 0)}</b></span>`).join('')}${total != null ? `<span class="vc tt"><i>Total</i><b>${U.fmt(total)}</b></span>` : ''}</div>`;
      const mix = (b) => (b && (num(b.VC4) || num(b.VC20) || num(b['VC5+'])) ? vcTiles(b) : '');
      // v3.125.852 — stock: VC4 and VC20 are the same tag → one "VC4/VC20" tile (issuance tiles keep VC4 / VC20 apart)
      const stockTiles = (b) => `<div class="msp-vcs"><span class="vc v4"><i>VC4/VC20</i><b>${U.fmt(num(b && b.VC4) + num(b && b.VC20))}</b></span><span class="vc v5"><i>VC5+</i><b>${U.fmt(num(b && b['VC5+']))}</b></span></div>`;
      const stockMix = bins.stock && (num(bins.stock.VC4) || num(bins.stock.VC20) || num(bins.stock['VC5+'])) ? stockTiles(bins.stock) : stockTiles({ VC4: s.vc4, 'VC5+': s.comm });
      // Sheet bins khaali → GV Master / EIR tag ledger (pr.classBins) — isme VC20 alag hota hai (pehle VC20 hamesha 0 dikhta tha).
      const cb = pr.classBins || {};
      const curMix = mix(bins.cur) || mix(cb.cur) || vcTiles({ VC4: t.curVc4, 'VC5+': t.curComm });
      const lastMix = mix(bins.last) || mix(cb.last) || vcTiles({ VC4: t.lastVc4, 'VC5+': t.lastComm });
      const who = isTl ? `tl=${encodeURIComponent(pr.name)}${pr.id && ch === 'gv' ? `&tlId=${encodeURIComponent(pr.id)}` : ''}` : `agent=${encodeURIComponent(pr.name)}${pr.id ? `&agentId=${encodeURIComponent(pr.id)}` : ''}`;
      const spec = (scope, ym) => `src=${ch}&scope=${scope}${ym ? `&ym=${encodeURIComponent(ym)}` : ''}&${who}`;
      const peopleSpec = `src=${ch}&scope=people&tl=${encodeURIComponent(pr.name)}${pr.id ? `&tlId=${encodeURIComponent(pr.id)}` : ''}&self=0&sort=stock`;
      const box = (cls, label, value, sub, kpi, attrs) => `<div class="mp-kpi msp-kpi ${cls}${kpi || attrs ? ' kpi-clickable' : ''}"${attrs ? ` ${attrs} role="button" tabindex="0" title="Click for details"` : (kpi ? ` data-kpi="${esc(kpi)}" role="button" tabindex="0" title="Open details"` : '')}><small>${label}</small><b>${value}</b>${sub ? `<em>${sub}</em>` : ''}</div>`;
      // Class-wise plan: two groups — VC4 / VC20 (combined) and VC5+ — each with its own run-rate and stock.
      const days = num(c.days) || num(d.days) || 25, elapsed = Math.max(1, num(c.elapsed) || 1);
      const lastDays = (() => { try { return U.daysInMonth(m.last) || 30; } catch { return 30; } })();
      const grpOf = (cls) => { const k = String(cls || '').toUpperCase().replace(/\s+/g, ''); return k === 'VC4' || k === 'VC20' ? 'A' : 'B'; };
      const fromClasses = (key) => { const o = { A: 0, B: 0 }; (pr.classes || []).forEach((x) => { o[grpOf(x.cls)] += Math.max(0, num(x[key])); }); return o; };
      const pick = (b, key) => {
        const o = { A: num(b && b.VC4) + num(b && b.VC20), B: num(b && b['VC5+']) };
        if (o.A || o.B) return o;
        const f = fromClasses(key);
        return (f.A || f.B) ? f : null;
      };
      const stk = pick(bins.stock, 'stock') || { A: num(s.vc4), B: num(s.comm) };
      const cu = pick(bins.cur, 'cur') || { A: num(t.curVc4), B: num(t.curComm) };
      const la = pick(bins.last, 'last') || { A: num(t.lastVc4), B: num(t.lastComm) };
      const redD = th.coverRed || 7, orgD = th.coverOrange || 15;
      const plan = [['A', 'VC4 / VC20'], ['B', 'VC5+']].map(([g, k]) => {
        const stock = stk[g], cur = cu[g], last = la[g];
        let rate = cur / elapsed, basis = '';
        // v3.125.1120 — the same pace as Dispatch and Expected (last 28 days, the last 7 count double), not this month ÷ a wrong number of days
        const SC = pr.smart && pr.smart.classes ? Object.entries(pr.smart.classes) : null;
        if (SC) rate = SC.reduce((n, [cls, v]) => n + (grpOf(cls) === g ? Number(v) || 0 : 0), 0);
        else if (!cur && last) { rate = last / lastDays; basis = 'last month'; }
        const cover = rate > 0 ? stock / rate : null;
        const prio = rate <= 0 ? 'None' : cover < redD ? 'High' : cover < orgD ? 'Medium' : 'Low';
        const gross = Math.ceil(rate * days), net = Math.max(0, gross - stock);
        return { k, stock, cur, last, rate, basis, cover, prio, gross, net };
      });
      const rank = { High: 3, Medium: 2, Low: 1, None: 0 };
      const worst = plan.reduce((a, x) => (rank[x.prio] > rank[a] ? x.prio : a), 'None');
      const sm = '';
      const chipOf = (p) => (p === 'None' ? '<span class="badge">No issuance</span>' : prioChip(p));
      // v3.125.142 — cover ke saath stock khatam hone ki tareekh; 1–10 din red · 11–20 yellow · 20+ green (bold)
      const coverPill = (c) => {
        const d = Math.max(0, c), tone = d <= 10 ? 'r' : d <= 20 ? 'y' : 'g';
        const end = new Date(Date.now() + d * 864e5);
        const lbl = d > 3650 ? '10+ saal' : end.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: end.getFullYear() !== new Date().getFullYear() ? '2-digit' : undefined });
        const longCover = d > 3650;
        return `<span class="msp-cov ${tone}" title="${longCover ? `Estimated cover ${U.fmt(c, true)} days; shown as 10+ years to avoid false precision` : `Estimated cover ${U.fmt(c, true)} days`}"><b>${longCover ? '10+ years' : `${U.fmt(c, true)} d`}</b><i>${longCover ? 'very low demand' : `⏳ ${esc(lbl)}`}</i></span>`;
      };
      const prioBody = plan.map((x) => `<div class="msp-cls-line"><span class="c1">${esc(x.k)}</span><span class="c2">${chipOf(x.prio)}</span><span class="c3">${x.cover != null ? coverPill(x.cover) : '<span class="dim">no run-rate</span>'}</span></div>`).join('');
      const prioSub = plan.map((x) => `${esc(x.k)}: stock ${U.fmt(x.stock)} ÷ ${U.fmt(x.rate, true)}/day`).join(' · ');
      // v3.90 — class-wise dispatch: VC4/VC20 ek jagah, remaining TVC-wise (Settings → TVC mapping); neeche VC4/VC20 aur VC5+ totals.
      const calcRow = (label, stock, cur, last) => {
        let rate = cur / elapsed, basis = '';
        if (!cur && last) { rate = last / lastDays; basis = 'last month'; }
        const cover = rate > 0 ? stock / rate : null;
        const prio = rate <= 0 ? 'None' : cover < redD ? 'High' : cover < orgD ? 'Medium' : 'Low';
        const gross = Math.ceil(rate * days), net = Math.max(0, gross - stock);
        return { k: label, stock, cur, last, rate, basis, cover, prio, gross, net };
      };
      const tvcPlan = (() => {
        const list = Array.isArray(pr.classes) ? pr.classes : [];
        const hasClassData = list.some((x) => num(x.stock) || num(x.cur) || num(x.last));
        if (!hasClassData) return { rows: plan, totals: false };
        const normK = (v) => String(v || '').toUpperCase().replace(/\s+/g, '');
        const groups = (FF.config.tvcGroups || []).map((g) => ({ tvc: String(g.tvc), cch: new Set([...(g.cch || []).map(normK), `VC${g.tvc}`]) }));
        const isCoreGroup = (g) => [...g.cch].every((c) => c === 'VC4' || c === 'VC20' || c === `VC${g.tvc}`) && g.tvc === '4';
        const rows = [plan[0]];
        let sumS = 0, sumC = 0, sumL = 0;
        groups.filter((g) => !isCoreGroup(g)).forEach((g) => {
          let s = 0, cu1 = 0, la1 = 0;
          list.forEach((x) => { if (g.cch.has(normK(x.cls))) { s += Math.max(0, num(x.stock)); cu1 += Math.max(0, num(x.cur)); la1 += Math.max(0, num(x.last)); } });
          sumS += s; sumC += cu1; sumL += la1;
          if (s || cu1 || la1) rows.push(calcRow(`VC${g.tvc}`, s, cu1, la1));
        });
        const rs = Math.max(0, stk.B - sumS), rc = Math.max(0, cu.B - sumC), rl = Math.max(0, la.B - sumL);
        if (rs || rc || rl) rows.push(calcRow('Other', rs, rc, rl));
        return { rows, totals: rows.length > 2 };
      })();
      const needCls = (x) => (x.prio === 'None' || !x.net ? 'green' : x.prio === 'High' ? 'red' : 'amber');
      const planLine = (x) => `<div class="msp-cls-line"><span class="c1">${esc(x.k)}</span><span class="c2"><span class="msp-hl ${needCls(x)}">need ${x.prio === 'None' ? '0' : U.fmt(x.net)}</span></span><span class="c3"><span class="msp-hl blue">w/o stock ${U.fmt(x.gross)}</span></span></div>`;
      const commRows = tvcPlan.rows.slice(1);
      const commNet = commRows.reduce((a, x) => a + (x.prio === 'None' ? 0 : x.net), 0), commGross = commRows.reduce((a, x) => a + x.gross, 0);
      const totLine = (label, net, gross) => `<div class="msp-cls-line msp-tot-line"><span class="c1">${label}</span><span class="c2"><span class="msp-hl ${net ? 'amber' : 'green'}">need ${U.fmt(net)}</span></span><span class="c3"><span class="msp-hl blue">w/o stock ${U.fmt(gross)}</span></span></div>`;
      const planBody = `<div class="msp-plan">${tvcPlan.rows.map(planLine).join('')}</div>` + (tvcPlan.totals
        ? `<div class="msp-tot">${totLine('Total VC4/VC20', tvcPlan.rows[0].prio === 'None' ? 0 : tvcPlan.rows[0].net, tvcPlan.rows[0].gross)}${totLine('Total VC5+', commNet, commGross)}</div>` : '');
      const planSub = tvcPlan.rows.map((x) => `${esc(x.k)}: ${U.fmt(x.rate, true)}/day × ${U.fmt(days)} − stock ${U.fmt(x.stock)}${x.basis ? ` (${x.basis} rate)` : ''}`).join(' · ');
      // ---- v3.96 — simple mini tables: VC4 / VC20 / VC5+ + Total
      const miniHtml = (vals, total, tail) => `${vcTiles(vals, total)}${tail ? `<span class="msp-mini-tail">${tail}</span>` : ''}`;
      const hasB = (b) => b && (num(b.VC4) || num(b.VC20) || num(b['VC5+']));
      const srcB = hasB(bins.cur) ? bins.cur : hasB(cb.cur) ? cb.cur : null;
      const curBins = srcB ? { VC4: num(srcB.VC4), VC20: num(srcB.VC20), 'VC5+': num(srcB['VC5+']) } : { VC4: num(t.curVc4), VC20: 0, 'VC5+': num(t.curComm) };
      const expTotal = Math.round(pr.smart ? pr.smart.expected : (p1 && p1.basis && Number.isFinite(Number(p1.basis.projectedCurrent))) ? Number(p1.basis.projectedCurrent) : (p1 && Number.isFinite(Number(p1.total)) ? Number(p1.total) : 0));
      const expSplit = (() => {
        const sum = curBins.VC4 + curBins.VC20 + curBins['VC5+'];
        if (!sum || !expTotal) return { VC4: 0, VC20: 0, 'VC5+': 0 };
        const o = {}; let used = 0, big = 'VC4';
        ['VC4', 'VC20', 'VC5+'].forEach((k) => { o[k] = Math.round(expTotal * curBins[k] / sum); used += o[k]; if (curBins[k] > curBins[big]) big = k; });
        o[big] += expTotal - used;   // total hamesha match
        return o;
      })();
      // Expected month-end, class-wise: this-month class mix ko expected total par scale karo (total hamesha match).
      let expMap = {};
      const expGrid = (() => {
        const cm = clsSumsFor(pr, 'cur', m.cur);
        const sum = Object.values(cm).reduce((a2, b2) => a2 + b2, 0);
        if (!sum || !expTotal) return '';
        const o = {}; let used = 0, big = null;
        Object.keys(cm).forEach((k) => { o[k] = Math.round(expTotal * cm[k] / sum); used += o[k]; if (!big || cm[k] > cm[big]) big = k; });
        o[big] += expTotal - used;
        expMap = o;
        return clsGrid(o, CLS7);
      })();
      // v3.125.95/96 — pichhle se last month (Nov → Sep): box + growth dono me
      const last2 = (() => {
        const ym2 = m.last && U.prevMonthKey ? U.prevMonthKey(m.last) : '';
        if (!ym2) return { ym2: '', tot: 0, map: {} };
        const pid = normId(pr.id || pr.sub || ''), pn = normName(pr.name);
        let rows = [];
        try {
          if (ch === 'gv') {
            rows = ((FF.gv && FF.gv.issuanceRows && FF.gv.issuanceRows()) || []).filter((r) => r.ym === ym2 && (isTl
              ? ((pid && (normId(r.tlId) === pid || normId(r.gvTlId) === pid || normId(r.agentId) === pid)) || (!pid && normName(r.tlName) === pn))
              : (pid ? normId(r.agentId) === pid : normName(r.agentName) === pn)));
          } else {
            rows = ((FF.store && FF.store.get && FF.store.get('agentClass')) || []).filter((r) => r.ym === ym2 && r.channel !== 'GV Partner' && (isTl ? (normName(r.tlName) === pn || (/^(APS|NA|-|)$/i.test(String(r.tlName || '').trim()) && normName(r.name) === pn)) : normName(r.name) === pn));
          }
        } catch { rows = []; }
        const tot = rows.reduce((a2, r) => a2 + (Number(r.n) || 1), 0);
        return { ym2, tot, map: clsSums(rows.map((r) => ({ cls: r.cls || r.group, n: Number(r.n) || 1 })), 'n', true) };
      })();
      const last2Box = last2.ym2 ? box('k8 k8b', `📅 ${esc(ymLabel(last2.ym2))}`, U.fmt(last2.tot), rcBlock(last2.map, rcSums(rcRows, { ym: last2.ym2 }), spec('month', last2.ym2)), spec('month', last2.ym2)) : '';
      const dayChip = (() => {
        try {
          const nk = normName(pr.name), pid = normName(pr.id || '');
          // v3.125.377 — ID tabhi decide kare jab dono ek hi tarah ki ID hon (purani 8-digit vs nayi 18-digit alag hoti hain → naam se)
          const idEq = (a, b, nameOk) => { const x = normName(a); if (!pid || !x) return nameOk; if (x === pid) return true; return x.length === pid.length ? false : nameOk; };
          const same = (r) => (isTl
            ? idEq(r.tlId, null, normName(r.tlName) === nk)
            : idEq(r.agentId, null, normName(r.agentName) === nk));
          let rows, key, label, icon, tail;
          if (ch === 'gv') {
            rows = (FF.gv && FF.gv.issuanceRows && FF.gv.issuanceRows()) || [];
            key = (FF.gv && FF.gv.todayKey) ? FF.gv.todayKey() : U.dateKey(new Date());
            label = 'Today · live'; icon = '⚡'; tail = 'GV Master live';
          } else {
            rows = ((FF.store && FF.store.get && FF.store.get('daily')) || []).filter((r) => r.channel !== 'GV Partner');
            const yd = new Date(); yd.setDate(yd.getDate() - 1); key = U.dateKey(yd);
            label = 'Yesterday'; icon = '🕘'; tail = 'FF EIR data';
          }
          const vals = { VC4: 0, VC20: 0, 'VC5+': 0 }; let total = 0;
          const byCls = []; let lastT = '';
          rows.forEach((r) => {
            const k = String(r.key || U.dateKey(r.date || r.d || new Date(0)));
            if (k !== key || !same(r)) return;
            const n = Number(r.n) || 0; total += n;
            const tm = String(r.time || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?/); if (tm) { const hhmmss = `${tm[1].padStart(2, '0')}:${tm[2]}:${tm[3] || '00'}`; if (hhmmss > lastT) lastT = hhmmss; }
            vals[r.group === 'VC4' ? 'VC4' : r.group === 'VC20' ? 'VC20' : 'VC5+'] += n;
            byCls.push({ cls: r.cls || r.group, n });
          });
          const grid = clsOr(clsSums(byCls, 'n', true), CLS7, total, vcTiles(vals));
          let lastTag = '';
          if (lastT && total > 0) {
            const [hh, mi, ss] = lastT.split(':').map(Number);
            const ist = new Date(Date.now() + 5.5 * 3600e3), nowMin = ist.getUTCHours() * 60 + ist.getUTCMinutes();
            const ago = nowMin - (hh * 60 + mi);
            const agoTxt = ago >= 0 ? (ago < 1 ? 'just now' : ago < 60 ? `${ago} min ago` : `${Math.floor(ago / 60)} h ${ago % 60} min ago`) : '';
            const h12 = ((hh + 11) % 12) + 1;
            lastTag = `<span class="msp-lasttag">🕒 Last tag: <b>${String(h12).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(ss || 0).padStart(2, '0')} ${hh >= 12 ? 'PM' : 'AM'}</b>${agoTxt ? ` <small>(${agoTxt})</small>` : ''}</span>`;
          }
          return box('k13', `${icon} ${label} · ${esc(U.labelDateKey ? U.labelDateKey(key) : key)}`, U.fmt(total), `${rcBlock(rcMap(clsSums(byCls, 'n', true), vals, total), rcSums(rcRows, { key }), `${spec('day', '')}&date=${encodeURIComponent(key)}`)}${lastTag}<span class="msp-mini-tail">${esc(tail)}</span>`, `${spec('day', '')}&date=${encodeURIComponent(key)}`);
        } catch { return ''; }
      })();
      const wd = workedDays(pr, isTl, ch, m.cur);
      const ownAgents = ts.own && ts.agents ? `own ${U.fmt(ts.own.total)} + agents ${U.fmt(ts.agents.total)}` : '';
      // TL Summary: quick team-health snapshot; current-month issuance is the active definition.
      const teamRows = isTl && Array.isArray(pr.agents) ? pr.agents : [];
      const teamActive = teamRows.filter((a) => num(a.cur) > 0).length;
      const teamNoMtd = Math.max(0, teamRows.length - teamActive);
      const teamStockHolders = teamRows.filter((a) => num(a.stockTotal) > 0).length;
      const teamTop3 = teamRows.filter((a) => num(a.cur) > 0)
        .slice().sort((a, b) => num(b.cur) - num(a.cur)).slice(0, 3);
      const segX = isTl ? teamSegments(pr, ch, m, t) : null;
      const agentSummarySub = segX
        ? `${segAgentsHtml(segX)}${teamTop3.length ? `<span class="msp-agent-top">🏆 Top: ${teamTop3.map((a) => `${esc(a.name)} ${U.fmt(a.cur)}`).join(' · ')}</span>` : ''}<span class="msp-mini-tail">Click a number → agents · click the box → full list</span>`
        : teamRows.length
        ? `<span class="msp-agent-stats"><span class="msp-agent-stat good">🟢 Active MTD ${U.fmt(teamActive)}</span><span class="msp-agent-stat muted">⚪ No MTD issuance ${U.fmt(teamNoMtd)}</span><span class="msp-agent-stat stock">📦 Stock holders ${U.fmt(teamStockHolders)}</span></span>${teamTop3.length ? `<span class="msp-agent-top">🏆 Top: ${teamTop3.map((a) => `${esc(a.name)} ${U.fmt(a.cur)}`).join(' · ')}</span>` : ''}<span class="msp-mini-tail">Click → complete agent list with stock and issuance</span>`
        : 'click → agents list (with stock · issuance)';
      const tlName = (pr.tl && pr.tl.name) || '';
      // 🎯 v3.125.59 — Dispatch = run-rate/day × Settings ke din (Suggested dispatch days) − stock, class-wise.
      // Run-rate = this month issuance ÷ din (this month nothing to pichhle months ka). Direct / priority se farak nahi.
      const sDays = (U.suggestDays ? U.suggestDays() : 0) || days || 15;
      const expA = num(expSplit.VC4) + num(expSplit.VC20), expB = num(expSplit['VC5+']);
      const curA = num(curBins.VC4) + num(curBins.VC20), curB = num(curBins['VC5+']);
      // 📈 v3.125.1093 — pace from the agent's own days (pace.js via masterProfile): first sale / restart, last 28 days, last 7 double
      const SM = pr.smart || null;
      const smartOf = (set) => { if (!SM || !SM.classes) return null; let r = 0; Object.entries(SM.classes).forEach(([k, v]) => { if (set.has(k) || set.has(k.replace(/^VC/, 'VC'))) r += Number(v) || 0; }); return r; };
      const needRow = (label, cur, last, stock, exp, set) => {
        let rate = cur / elapsed, basis = '';
        const sr = set ? smartOf(set) : null;
        if (sr != null) { rate = sr; basis = ''; }
        else if (!cur && last) { rate = last / lastDays; basis = 'last month'; }
        const need = Math.ceil(rate * sDays);
        return { label, rate, basis, need, stock, exp, dispatch: Math.max(0, need - stock) };
      };
      // Class-wise (TVC): VC4/VC20 · VC5 · VC6 · VC7 · VC12 · VC16 — har class ka apna run-rate, need, stock, final.
      const dl = (() => {
        const list = Array.isArray(pr.classes) ? pr.classes : [];
        const nk = (v) => String(v || '').toUpperCase().replace(/\s+/g, '');
        const groups = (FF.config.tvcGroups || []).map((g) => ({ label: String(g.tvc) === '4' ? 'VC4 / VC20' : `VC${g.tvc}`, set: new Set([...(g.cch || []).map(nk), `VC${g.tvc}`]) }));
        if (!list.some((x) => num(x.stock) || num(x.cur) || num(x.last)) || !groups.length) {
          return [needRow('VC4 / VC20', curA, num(la.A), num(stk.A), expA, SM ? new Set(['VC4', 'VC20']) : null), needRow('VC5+', curB, num(la.B), num(stk.B), expB, SM ? new Set(Object.keys(SM.classes || {}).filter((k) => k !== 'VC4' && k !== 'VC20')) : null)];
        }
        if (!groups.some((g) => g.set.has('VC20'))) { const g4 = groups.find((g) => g.set.has('VC4')); if (g4) g4.set.add('VC20'); }
        const rows = groups.map((g) => {
          let st = 0, cu = 0, l = 0;
          list.forEach((x) => { if (g.set.has(nk(x.cls))) { st += Math.max(0, num(x.stock)); cu += Math.max(0, num(x.cur)); l += Math.max(0, num(x.last)); } });
          return needRow(g.label, cu, l, st, 0, SM ? g.set : null);
        });
        const known = new Set(groups.flatMap((g) => [...g.set]));
        let st = 0, cu = 0, l = 0;
        list.forEach((x) => { if (!known.has(nk(x.cls))) { st += Math.max(0, num(x.stock)); cu += Math.max(0, num(x.cur)); l += Math.max(0, num(x.last)); } });
        if (st || cu || l) {   // no class known for these: they are counted in a real class, never in an "Other" row
          const lump = list.some((x) => /^(COMMERCIAL|VC5\+)$/.test(nk(x.cls)));
          const unk = new Set(Object.keys((SM && SM.classes) || {}).filter((k) => !known.has(k)));
          if (lump) rows.push(needRow('VC5+', cu, l, st, 0, SM ? unk : null));
          else { const raw = (g) => { let a = 0, b = 0, c = 0; list.forEach((x) => { if (g.set.has(nk(x.cls))) { a += Math.max(0, num(x.stock)); b += Math.max(0, num(x.cur)); c += Math.max(0, num(x.last)); } }); return [b, c, a]; };
            const at = rows.reduce((m, r, i) => (r.need > rows[m].need ? i : m), 0), [b, c, a] = raw(groups[at]); rows[at] = needRow(groups[at].label, b + cu, c + l, a + st, 0, SM ? new Set([...groups[at].set, ...unk]) : null); }
        }
        return rows;
      })();
      const dSum = (k) => dl.reduce((n, x) => n + x[k], 0);
      // 🎯 v3.125.923 — compact "without stock − stock = after stock" layout (Option E): one total line, then one slim row per class
      const tNeed = dSum('need'), tStock = dSum('stock');
      const dpKey = (x) => ((/VC\d+/i.exec(String(x.label)) || ['other'])[0]).toLowerCase();
      // 🎯 v3.125.1035 — back to the table he knows: without stock − stock = with stock, class by class; both result columns stand out
      const dpChip = (x) => `<span class="msp-dt-cls cg-tag cg-${dpKey(x)}">${esc(x.label)}</span>`;
      const dpTip = (x) => esc(`${U.fmt(x.rate, true)}/day × ${U.fmt(sDays)} days${x.basis ? ' (last month run-rate)' : SM ? ` · pace ${SM.basis}` : ''}`);
      const tSend = dSum('dispatch');
      const dpWith = (n, extra) => `<span class="msp-dq-v with${n ? '' : ' none'}"${extra > 0 ? ` title="${U.fmt(extra)} tags more than needed"` : ''}>${U.fmt(n)}</span>`;
      const dQ = dl.filter((x) => x.need > 0 && /VC\d+$/i.test(dpKey(x))).map((x) => `${dpKey(x).toUpperCase()}:${x.need}`).join(',');
      const dReq = dQ && FF.auth && FF.auth.can('tagRequest') ? `<a class="msp-ds-req" href="#/tagRequest?agent=${encodeURIComponent(pr.name)}&id=${encodeURIComponent(pr.id || '')}&ch=${ch}${isTl ? '&kind=tl' : ''}&q=${encodeURIComponent(dQ)}" title="Open the tag request form with these quantities filled in">🏷️ Create request</a>` : '';
      const dpRow = (cls, name, need, sup, stock, send, tip) => `<div class="msp-dq-row${cls}"><span>${name}</span><span class="msp-dq-v need"${tip ? ` title="${tip}"` : ''}>${U.fmt(need)}${sup ? '<sup>*</sup>' : ''}</span><span class="msp-dq-op">−</span><span class="msp-dq-v stk">${U.fmt(stock)}</span><span class="msp-dq-op">=</span>${dpWith(send, stock - need)}</div>`;
      const sugBody = `<div class="msp-dq">${dReq ? `<div class="msp-dq-top">${dReq}</div>` : ''}
        <div class="msp-dq-row head"><span>Class</span><span>Without stock</span><span></span><span>Stock</span><span></span><span>With stock</span></div>
        ${dl.map((x) => dpRow(x.need || x.stock ? '' : ' zero', dpChip(x), x.need, x.basis, x.stock, x.dispatch, dpTip(x))).join('')}
        ${dpRow(' tot', 'Total', tNeed, false, tStock, tSend, 'Class by class: extra stock of one class is not used for another')}
      </div>`;
      const sug = box('k4', `🎯 Dispatch · ${U.fmt(sDays)} days`, sugBody,
        `<span title="${esc(`Month-end expected ${U.fmt(expA + expB)}`)}">Without stock = run-rate/day × ${U.fmt(sDays)} days (Settings) · With stock = after subtracting stock${dl.some((x) => x.basis) ? ' · * last month run-rate' : ''}${pr.direct ? ` · ${esc(pr.directLabel || 'Direct')}` : ''}</span>`, spec('mtd', m.cur));
    /** 📈 Growth card: comparable MTD growth + expected month-end growth vs previous full month. */
    const growthNum = (pr.growthNum !== null && pr.growthNum !== undefined && Number.isFinite(Number(pr.growthNum))) ? Number(pr.growthNum) : null;
    const projectedGrowthNum = (p1 && p1.projectedGrowth !== null && p1.projectedGrowth !== undefined && Number.isFinite(Number(p1.projectedGrowth)))
      ? Number(p1.projectedGrowth) : null;
    const previousMonthLabel = m.last ? ymLabel(m.last) : 'previous month';
    const growthPill = (v) => (v === null || v === undefined || !Number.isFinite(Number(v))
      ? '<span class="dim">—</span>' : U.pctHtml(v, { decimals: 1 }));
    const mtdGrowthLabel = p1 && p1.basis && p1.basis.growthSource === 'mtd'
      ? `MTD vs ${esc(previousMonthLabel)} · same days`
      : p1 && p1.basis && p1.basis.growthSource === 'runrate'
        ? `Run-rate vs ${esc(previousMonthLabel)} avg/day`
        : 'MTD growth';
    const projectedGrowthLabel = `Expected vs ${esc(previousMonthLabel)} full month`;
    // 📅 pichhle se last month (Nov → Sep): expected month-end uske poore total se
    const l2 = (typeof last2 !== 'undefined' && last2 && last2.ym2 && last2.tot > 0) ? last2 : null;
    const expForL2 = p1 ? (Number.isFinite(Number(p1.projectedCurrent)) ? Number(p1.projectedCurrent) : Number(p1.total)) : NaN;
    const growthVsL2 = l2 && Number.isFinite(expForL2) && expForL2 > 0 ? ((expForL2 - l2.tot) / l2.tot) * 100 : null;
    const growth2Html = `<span class="msp-g2">
      <span class="msp-g2-row"><small>${mtdGrowthLabel}</small>${growthPill(growthNum)}</span>
      <span class="msp-g2-row"><small>${projectedGrowthLabel}</small>${growthPill(projectedGrowthNum)}</span>${l2 ? `
      <span class="msp-g2-row"><small>Expected vs ${esc(ymLabel(l2.ym2))} full month</small>${growthPill(growthVsL2)}</span>` : ''}
    </span>`;
    const growthSub = (p1, m) => {
      const b = (p1 && p1.basis) || {}, parts = [];
      const currentMonthLabel = m.cur ? ymLabel(m.cur) : 'this month';
      const prevLabel = m.last ? ymLabel(m.last) : 'previous month';
      if (b.growthSource === 'mtd' && p1.comparableLast != null) {
        const day = U.fmt(b.growthElapsed);
        parts.push(`MTD: ${currentMonthLabel} 1–${day} = ${U.fmt(p1.comparableCurrent)} vs ${prevLabel} 1–${day} = ${U.fmt(p1.comparableLast)}`);
      } else if (b.growthSource === 'runrate') {
        parts.push(`Comparable MTD rows unavailable · run-rate ${U.fmt(b.ratePerDay, true)}/day vs ${prevLabel} avg ${U.fmt(b.prevRatePerDay, true)}/day`);
      } else {
        parts.push('Same-day comparison unavailable');
      }
      const expected = p1 && Number.isFinite(Number(p1.projectedCurrent))
        ? Number(p1.projectedCurrent) : (p1 && Number(p1.total));
      const previousFull = Number(b.previousFull !== undefined ? b.previousFull : (p1 && p1.last));
      if (Number.isFinite(Number(expected)) && Number.isFinite(previousFull) && previousFull > 0) {
        parts.push(`Month-end forecast: ${U.fmt(expected)} vs ${prevLabel} full month: ${U.fmt(previousFull)}`);
      } else {
        parts.push('Month-end comparison unavailable');
      }
      if (l2 && Number.isFinite(expForL2)) parts.push(`${ymLabel(l2.ym2)} full month: ${U.fmt(l2.tot)} → expected ${U.fmt(expForL2)}`);
      return parts.join(' · ');
    };
    const growthHtml = growthNum === null ? '<span class="dim">—</span>' : U.pctHtml(growthNum, { decimals: 1 });
      const notFound = pr.found === false
        ? `<p class="dim small msp-kpi-note">⚠️ ${ch === 'gv' ? 'GV REPORT' : 'REPORT'} tab has no row for this ${isTl ? 'TL' : 'agent'} — stock / priority did not come from the sheet (check the name spelling); issuance is from the tag ledger (EIR).</p>` : '';
      // 🍩 v3.91 — class-wise donuts (last month · this month · stock) summary ke niche; har legend/segment clickable → kpi drill (rows + CSV).
      const donutBlock = (() => {
        const rows = Array.isArray(pr.classes) ? pr.classes : [];
        const C = FF.charts;
        if (!C || !C.donut || !rows.length) return '';
        const mm = pr.months || {};
        const spec2 = (scope, ym, cls) => `src=${ch}&scope=${scope}${ym ? `&ym=${encodeURIComponent(ym)}` : ''}&${who}&cls=${encodeURIComponent(cls)}`;
        const nk = (v) => String(v || '').toUpperCase().replace(/\s+/g, '');
        const grps = (FF.config.tvcGroups || []).map((g) => ({ lab: `VC${g.tvc}`, set: new Set([...(g.cch || []).map(nk), `VC${g.tvc}`]) }));
        const bucketOf = (cls) => { const g = grps.find((x) => x.set.has(nk(cls))); return g ? g.lab : (cls || 'NA'); };
        const mk = (key, scope, ym, title) => {
          const m = new Map();
          rows.forEach((c) => {
            const v = Number(c[key]) || 0; if (v <= 0) return;
            const b = bucketOf(c.cls), o = m.get(b) || { label: b, value: 0, cls: [] };
            o.value += v; if (c.cls && !o.cls.includes(c.cls)) o.cls.push(c.cls); m.set(b, o);
          });
          return [...m.values()].sort((x, y) => y.value - x.value).map((o) => ({
            label: o.label, value: o.value,
            attr: `data-kpi="${esc(spec2(scope, ym, o.cls.join(',') || o.label))}" data-kpi-title="${esc(`${title} · ${o.label}`)}" title="${esc(o.label + (o.cls.length ? ' = ' + o.cls.join(' + ') : '') + ' · click = rows')}" style="cursor:pointer"`
          }));
        };
        const l2d = (typeof last2 !== 'undefined' && last2 && last2.ym2 && last2.tot > 0) ? last2 : null;
        const mkL2 = () => {
          const m2 = new Map();
          Object.entries(l2d.map || {}).forEach(([cls, v]) => { const n = Number(v) || 0; if (n <= 0) return; const b = bucketOf(cls), o = m2.get(b) || { label: b, value: 0, cls: [] }; o.value += n; if (!o.cls.includes(cls)) o.cls.push(cls); m2.set(b, o); });
          return [...m2.values()].sort((x, y) => y.value - x.value).map((o) => ({
            label: o.label, value: o.value,
            attr: `data-kpi="${esc(spec2('month', l2d.ym2, o.cls.join(',') || o.label))}" data-kpi-title="${esc(`Month before last · ${o.label}`)}" title="${esc(o.label + (o.cls.length ? ' = ' + o.cls.join(' + ') : '') + ' · click = rows')}" style="cursor:pointer"`
          }));
        };
        const one = (title, items, sub) => `<section class="card gs-card"><div class="card-head"><h3>${title}</h3><span class="dim small">click = rows</span></div><div class="card-body">${items.length ? C.donut({ items, size: 150, subtitle: sub }) : '<div class="empty">No data</div>'}</div></section>`;
        // v3.125.1119 — in month order: this month · last month · the month before · stock
        const sm = (ym) => { const { y, m } = U.ymParts(ym); return `${new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'short' }).slice(0, 3)} ${y}`; };
        return `<div class="gs-grid3 msp-donuts${l2d ? ' msp-d4' : ''}">${one(`🏷️ This month${mm.cur ? ` · ${esc(sm(mm.cur))}` : ''}`, mk('cur', 'mtd', mm.cur, 'This month'), 'tags')}${one(`📅 Last month${mm.last ? ` · ${esc(sm(mm.last))}` : ''}`, mk('last', 'month', mm.last, 'Last month'), 'tags')}${l2d ? one(`🗓️ Before last · ${esc(sm(l2d.ym2))}`, mkL2(), 'tags') : ''}${one('📦 Stock in hand', mk('stock', 'stock', '', 'Stock in hand'), 'in stock')}</div>`;
      })();
      // v3.125.186 — Direct agent ka koi TL nahi: pehle yahan saare "Direct" agents ka joda hua stock (jaise 617) "Stock under the TL" ban kar dikhta tha
      const tsOk = !!(ts && ts.has && !pr.direct);
      return `<section class="card msp-kpi-card" data-msp-kpi-ch="${ch}"><div class="card-head"><div>
          <h3>${ch === 'gv' ? '🟩 GV Partner' : '🟦 First Forward'} · ${isTl ? 'TL summary' : 'Agent summary'}</h3>
          <p class="dim small">${isTl ? 'TL + all agents combined' : `This agent only${tlName && !pr.direct ? ` · TL ${esc(tlName)}` : ''}`}${pr.partial ? ' · <span class="badge amber">⏳ loading…</span>' : ''}</p></div>
          <div class="card-right">${ch === 'gv' ? GVC.chip({ kind: isTl ? 'gv_tl' : 'gv_agent', sub: pr.id, id: pr.id, channel: 'gv' }) : ''}${prioChip(worst === 'None' ? prioEff : worst)}</div></div>
        <div class="card-body"><div class="mp-kpis msp-kpis msp-uni">
          ${box('k1', `📦 Stock${isTl ? ' · TL total' : ' · own'}`, `${U.fmt(s.total)}${c.cover != null ? ` <span class="msp-cover ${c.cover < 7 ? 'bad' : c.cover < 20 ? 'warn' : 'ok'}" title="Based on run-rate ${U.fmt(c.rate, true)}/day">⏳ ~${U.fmt(Math.round(c.cover))} days</span>` : ''}`, `${clsOr(clsSums(pr.classes, 'stock', false), TVC6, s.total, stockMix)}${(isTl && ownAgents) || c.cover != null ? `<span class="msp-mini-tail">${isTl && ownAgents ? `${ownAgents}` : ''}${isTl && ownAgents && c.cover != null ? ' · ' : ''}${c.cover != null ? `run-rate ${U.fmt(c.rate, true)}/day` : ''}</span>` : ''}${segX ? segStockHtml(segX) : ''}`, spec('stock'))}
          ${isTl
    ? box('k2', '🧑‍💼 Agents', `${U.fmt(pr.agentCount)}${pr.selfAgent ? ' + TL' : ''}`, agentSummarySub, peopleSpec)
    : box('k2', '📦 Stock under the TL', tsOk ? U.fmt(ts.total) : '—', tsOk ? `${tlClsRows(ts)}<span class="msp-mini-tail">${ownAgents ? `${ownAgents} · ` : ''}TL ${esc(tlName || '—')}</span>${tlIssuedHtml(pr, ch, ymLabel)}` : (pr.direct ? `🚫 ${esc(pr.directLabel || 'Direct — no TL')}` : 'TL stock not found'), tsOk && tlName ? `src=${ch}&scope=stock&tl=${encodeURIComponent(tlName)}${pr.tl && pr.tl.id && ch === 'gv' ? `&tlId=${encodeURIComponent(pr.tl.id)}` : ''}` : '')}
          ${dayChip}
          ${box('k6', `🏷️ Issued this month${m.cur ? ` · ${esc(ymLabel(m.cur))}` : ''}`, U.fmt(t.curTotal), `${rcBlock(rcMap(clsSumsFor(pr, 'cur', m.cur), curBins, t.curTotal), rcSums(rcRows, { ym: m.cur }), spec('mtd', m.cur))}<span class="msp-mini-tail">🗓️ Worked <span class="msp-hl blue">${U.fmt(wd)} of ${U.fmt(Math.max(elapsed, wd))} days</span></span>`, spec('mtd', m.cur))}
          ${box('k8', `📅 Last month${m.last ? ` · ${esc(ymLabel(m.last))}` : ''}`, U.fmt(t.lastTotal), rcBlock(rcMap(clsSumsFor(pr, 'last', m.last), (bins.last && (num(bins.last.VC4) || num(bins.last.VC20) || num(bins.last['VC5+']))) ? bins.last : (cb.last || { VC4: t.lastVc4, 'VC5+': t.lastComm }), t.lastTotal), rcSums(rcRows, { ym: m.last }), spec('month', m.last)), spec('month', m.last))}
          ${last2Box}
          ${box('k3', '🚦 Priority · by class', prioBody, prioSub, isTl ? peopleSpec : spec('stock'))}
          ${sug}
          ${box('k0', `📈 Growth${(p1 && (p1.growthThrough || (p1.basis && p1.basis.growthThrough) || (p1.basis && p1.basis.shortLabel))) ? ` <small class="dim">till ${esc(p1.growthThrough || (p1.basis && p1.basis.growthThrough) || p1.basis.shortLabel)}</small>` : ''}`, growth2Html, growthSub(p1, m), spec('mtd', m.cur), `data-msp-growth="${ch}"`)}
          ${box('k10', pr.smart ? '🎯 Expected this month' : '🎯 Expected this month · Run-rate', U.fmt(expTotal), `${(void expGrid, rcBlock(pr.smart && Object.keys(pr.smart.expClasses || {}).length ? smartExpMap(pr.smart, expTotal) : Object.keys(expMap).length ? expMap : expSplit, rcExpected(expTotal), spec('mtd', m.cur)))}${pr.smart
            ? `<span class="msp-mini-tail" title="${esc(`Sold so far ${U.fmt(pr.smart.soFar)} (till ${pr.smart.lastKey}) + ${U.fmt(pr.smart.rate, true)}/day for the ${pr.smart.daysLeft} days left, Sundays and slow weekdays weighted · pace ${pr.smart.basis}`)}">Range <span class="msp-hl blue">${U.fmt(pr.smart.low)} – ${U.fmt(pr.smart.high)}</span> · ${U.fmt(pr.smart.rate, true)}/day · ${esc(pr.smart.since === 'new' ? `started ${U.labelDateKey ? U.labelDateKey(pr.smart.start, true) : pr.smart.start}` : pr.smart.since === 'restart' ? `restarted ${U.labelDateKey ? U.labelDateKey(pr.smart.start, true) : pr.smart.start}` : 'last 28 days')}</span>`
            : `<span class="msp-mini-tail">run-rate ${U.fmt(c.rate, true)}/day × ${U.fmt(U.daysInMonth(m.cur || U.reportYm()))} days</span>`}`, spec('mtd', m.cur))}
          ${ageBoxHtml(pr, isTl, ch)}
          ${dispBoxHtml(pr, isTl, ch)}
          ${kycBoxHtml(pr, isTl, ch)}
          ${issBoxHtml(pr, isTl, ch)}
          ${payBoxHtml(pr, isTl, ch, { ym: m.cur, last: m.last, cur: clsSumsFor(pr, 'cur', m.cur), prev: clsSumsFor(pr, 'last', m.last), elapsed, days: m.cur ? U.daysInMonth(m.cur) : 30, mtd: growthNum, exp: projectedGrowthNum })}
          ${ch === 'gv' ? GVC.boxHtml(pr, isTl) : ''}
        </div>${notFound}</div></section>${monBoxHtml(pr, isTl, ch)}${donutBlock}`;
    }
    const kpiLoadingHtml = (name, ch) => `<section class="card msp-kpi-card" data-msp-kpi-ch="${ch}"><div class="card-body">${U.spinner(`${esc(name)} · ${ch === 'gv' ? '🟩 GV' : '🟦 FF'} stock · issuance · priority · suggested loading…`)}</div></section>`;
    /** Group (FF + GV) ke har channel ka KPI card — pehle quick (memory wala data), phir poora profile aate hi upgrade. */
    // 🧾 v3.125.372 — Profile ke neeche: Tag Requests · Complaints · Notes (+ share). Data /api/master/agent-extras se (har ek apni permission se).
    const EX_CACHE = new Map();
    const exFetch = (name, id, mobile, force) => {
      const key = `${normName(name)}|${normName(id)}|${mobile}`, hit = EX_CACHE.get(key);
      if (!force && hit && Date.now() - hit.at < 60e3) return Promise.resolve(hit.data);
      return FF.auth.api(`/api/master/agent-extras?name=${encodeURIComponent(name)}&id=${encodeURIComponent(id || '')}&mobile=${encodeURIComponent(mobile || '')}`)
        .then((d) => { EX_CACHE.set(key, { at: Date.now(), data: d }); exSave(key, d); return d; });
    };
    // ⚡ v3.125.898 — last saved copy of each profile's extras (this browser only): shown at once, then quietly replaced
    const EX_LS = 'ff_msp_ex_v1';
    const exKey = (name, id, mobile) => `${normName(name)}|${normName(id)}|${mobile}`;
    const exLoad = (key) => { try { const all = JSON.parse(localStorage.getItem(EX_LS) || '{}'); const h = all[key]; return h && h.d && Date.now() - h.at < 7 * 864e5 ? h : null; } catch { return null; } };
    function exSave(key, d) {
      try {
        if (!d || (!d.requests && !d.complaints && !d.notes)) return;
        const all = JSON.parse(localStorage.getItem(EX_LS) || '{}'); all[key] = { at: Date.now(), d };
        const keys = Object.keys(all).sort((x, y) => all[y].at - all[x].at); keys.slice(25).forEach((k) => delete all[k]);
        localStorage.setItem(EX_LS, JSON.stringify(all));
      } catch { /* storage full or blocked */ }
    }
    const savedAtLbl = (at) => { try { return new Date(at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }); } catch { return ''; } };
    const EX_ST = { pending: ['amber', '⏳ Pending'], approved: ['green', '✅ Approved'], dispatched: ['blue', '🚚 Dispatched'], delivered: ['green', '📦 Delivered'], rejected: ['red', '⛔ Rejected'], cancelled: ['red', '⛔ Cancelled'] };
    const exDate = (v) => { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : ''; };
    function paintExtras(g, host, force) {
      if (!host || !FF.auth || !FF.auth.api) return;
      const pp = g.ff || g.gv; if (!pp) return;
      let q = null; try { q = MP() && MP().supports(pp) ? MP().quick(pp) : null; } catch { q = null; }
      const id = (q && q.id) || pp.sub || '', mobile = String((q && q.mobile) || '').replace(/\D/g, '').slice(-10);
      const saved = force ? null : exLoad(exKey(g.name, id, mobile));
      if (!saved) host.innerHTML = '<section class="card msp-ex-card"><div class="card-body"><span class="ux-sk" aria-hidden="true"><i></i><i></i><i></i></span><span class="dim small">Loading Requests · Complaints · Notes…</span></div></section>';
      let fresh = false;
      const draw = (d, savedAt) => {
        if (!host.isConnected) return;
        const R = d && d.requests, C = d && d.complaints, N = d && d.notes;
        if (!R && !C && !N) { host.innerHTML = ''; return; }
        const reqPan = R ? `<div class="msp-ex-pan req"><div class="msp-ex-h"><b>🏷️ Tag Requests</b><span>${U.fmt(R.total)} · ${U.fmt(R.tags)} tags</span></div>
          <div class="msp-ex-chips">${Object.keys(R.byStatus || {}).map((k) => `<span class="badge ${(EX_ST[k] || ['gray'])[0]}">${esc((EX_ST[k] || [0, k])[1])} ${R.byStatus[k]}</span>`).join('') || '<span class="dim small">No requests</span>'}</div>
          <div class="msp-ex-list">${R.rows.map((r) => { const st = EX_ST[r.status] || ['gray', r.status]; return `<div class="msp-ex-row"><div><b>#${esc(r.id)}</b> <span class="dim">${esc(exDate(r.at))}</span> <span class="badge ${st[0]}">${esc(st[1])}</span>${r.sheet ? ' <span class="badge green" title="Entered in Google Sheet">📗</span>' : r.sheetErr ? ' <span class="badge red" title="Sheet entry fail">📗!</span>' : ''}${r.courier ? ` <span class="badge blue">🚚 ${esc(r.courier)}</span>` : ''}</div>
            <div class="msp-ex-sub">${r.classes.map((c) => `<span class="vc"><i>${esc(c.cls)}</i><b>${U.fmt(c.qty)}</b></span>`).join('')}<span class="msp-ex-tot">Total ${U.fmt(r.total)}</span></div></div>`; }).join('')}</div>
          ${R.total > R.rows.length ? `<p class="dim small">Pehli ${R.rows.length} shown — the rest are on the Tag Request page.</p>` : ''}</div>` : '';
        const cmpPan = C ? `<div class="msp-ex-pan cmp"><div class="msp-ex-h"><b>📣 Complaints</b><span>${U.fmt(C.total)} · <em>${U.fmt(C.open)} open</em></span></div>
          <div class="msp-ex-list">${C.rows.length ? C.rows.map((r) => `<div class="msp-ex-row"><div><b>${esc(r.caseNo)}</b> <span class="dim">${esc(exDate(r.date))}</span> <span class="badge ${/solved|closed|resolved/i.test(r.status) ? 'green' : 'amber'}">${esc(r.status || 'Open')}</span>${r.deducted ? ` <span class="badge red">₹${U.fmt(r.deducted)} deduct</span>` : ''}</div>
            <div class="msp-ex-sub"><span class="dim">${esc([r.vrn, r.tagId].filter(Boolean).join(' · '))}</span>${r.description ? ` <span>${esc(r.description)}</span>` : ''}</div></div>`).join('') : `<p class="dim small">${C.error ? 'Complaints are not loaded yet — open the Complaints page once.' : '✅ No complaints found for this agent.'}</p>`}</div></div>` : '';
        const canNote = !!N;
        const notePan = N ? `<div class="msp-ex-pan note"><div class="msp-ex-h"><b>📝 Notes / Follow-up</b><span>${U.fmt(N.total)}</span></div>
          <div class="msp-ex-list">${N.rows.length ? N.rows.map((n) => `<div class="msp-ex-row"><div>${esc(n.text)}</div><div class="msp-ex-sub"><span class="badge ${n.status === 'done' ? 'green' : n.status === 'waiting' ? 'blue' : 'amber'}">${esc(n.status)}</span>${n.priority === 'high' ? ' <span class="badge red">High</span>' : ''}${n.dueAt ? ` <span class="dim">⏰ ${esc(exDate(n.dueAt))}</span>` : ''} <span class="dim">${esc(n.createdBy)} · ${esc(exDate(n.updatedAt))}</span></div></div>`).join('') : '<p class="dim small">No notes yet.</p>'}</div>
          <div class="msp-ex-add"><input class="input" data-ex-text placeholder="New note — e.g. call tomorrow" maxlength="400"><input class="input" type="date" data-ex-due title="Reminder date (optional)"><button type="button" class="btn small primary" data-ex-save>➕ Save</button></div></div>` : '';
        host.innerHTML = `<section class="card msp-ex-card"><div class="card-head"><h3>🧾 Requests · Complaints · Notes</h3><div class="card-right">${savedAt ? `<span class="dim small msp-ex-saved">saved ${esc(savedAtLbl(savedAt))}, updating…</span>` : ''}<button type="button" class="btn small" data-ex-share="wa" title="Send a short summary of this profile on WhatsApp">🟢 WhatsApp</button> <button type="button" class="btn small" data-ex-share="copy" title="Copy summary">📋 Copy</button></div></div>
          <div class="card-body"><div class="msp-ex-grid">${reqPan}${cmpPan}${notePan}</div></div></section>`;
        const summary = () => {
          const L = [`*${g.name}*${id ? ` (${id})` : ''}`];
          ['ff', 'gv'].forEach((c) => {
            const pr = REPORT_CTX.prs && REPORT_CTX.prs[c]; if (!pr) return;
            const li = lastActInfo(pr, /tl$/.test(String(pr.kind || '')), c);
            L.push(`${c === 'gv' ? '🟩 GV' : '🟦 FF'}: stock ${U.fmt((pr.stock || {}).total || 0)} · this month ${U.fmt((pr.totals || {}).curTotal || 0)} · pichhle months ${U.fmt((pr.totals || {}).lastTotal || 0)}${li ? ` · last activation ${U.labelDateKey(li.key)}${li.time ? ' ' + li.time : ''}` : ''}`);
          });
          if (R) L.push(`🏷️ Tag requests: ${R.total} (${U.fmt(R.tags)} tags)`);
          if (C) L.push(`📣 Complaints: ${C.total} (${C.open} open)`);
          return L.join('\n');
        };
        host.querySelectorAll('[data-ex-share]').forEach((b) => { b.onclick = () => {
          const t = summary();
          if (b.dataset.exShare === 'wa') { window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_blank', 'noopener'); return; }
          (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { b.textContent = '✅ Copied'; setTimeout(() => { b.textContent = '📋 Copy'; }, 1500); }).catch(() => U.toast('Copy failed', 'warn'));
        }; });
        const sv = host.querySelector('[data-ex-save]');
        if (sv && canNote) sv.onclick = async () => {
          const txt = (host.querySelector('[data-ex-text]') || {}).value || '', due = (host.querySelector('[data-ex-due]') || {}).value || '';
          if (!txt.trim()) { U.toast('Write a note', 'warn'); return; }
          sv.disabled = true;
          try {
            await FF.auth.api('/api/workspace/notes', 'POST', { entityType: pp.kind && /tl$/.test(String(pp.kind)) ? 'tl' : 'agent', entityName: g.name, entityKey: g.name, channel: g.ff && g.gv ? 'both' : g.gv ? 'gv' : 'ff', text: txt.trim(), dueAt: due ? `${due}T09:00:00+05:30` : undefined });
            U.toast('📝 Note saved', 'ok'); EX_CACHE.clear(); paintExtras(g, host, true);
          } catch (err) { U.toast('The note was not saved: ' + ((err && err.message) || ''), 'err'); sv.disabled = false; }
        };
      };
      if (saved) draw(saved.d, saved.at);
      exFetch(g.name, id, mobile, force).then((d) => { fresh = true; draw(d, 0); })
        .catch(() => { if (!host.isConnected || fresh) return; if (saved) { const t = host.querySelector('.msp-ex-saved'); if (t) t.textContent = `saved ${savedAtLbl(saved.at)}`; } else host.innerHTML = ''; });
    }
    async function paintKpis(g, host) {
      if (!host || !MP()) return;
      const chans = ['ff', 'gv'].filter((c) => g[c]);
      const html = {};
      const sourceKey = g && (g._sourceKey || g.key);
      const active = () => host.isConnected !== false && root.isConnected !== false &&
        host === U.$('#msp-kpis', out) && current &&
        (current === g || (sourceKey && (current._sourceKey || current.key) === sourceKey));
      // A channel-filtered view is a derived object, while `current` deliberately remains the
      // original dual-channel group so the user can switch back to "Dono". Compare source keys,
      // not object identity, or async KPI upgrades remain stuck on the loading placeholder.
      const paint = () => {
        if (active()) {
          host.innerHTML = chans.map((ch) => html[ch] || '').join('');
          fillAgeBoxes(host);
          fillDispBoxes(host);
          fillKycBoxes(host);
          fillIssBoxes(host);
          fillMonBoxes(host);
          if (FF.payslip) FF.payslip.fill(host);
        }
      };
      // 💰 v3.125.230 — payout box module (payslip.js) on demand; aate hi KPI card dobara paint.
      if (!FF.payslip && payCanSee() && FF.lazy && FF.lazy.inject) FF.lazy.inject('payslip').then(() => { if (FF.payslip && host.isConnected !== false) FF.payslip.fill(host); });
      REPORT_CTX.name = g.name; REPORT_CTX.prs = {};
      chans.forEach((c) => {
        let q = null;
        try { q = MP().quick(g[c]); } catch { q = null; }
        if (q) REPORT_CTX.prs[c] = q;
        html[c] = q ? kpiStripHtml({ ...q, partial: true }) : kpiLoadingHtml(g.name, c);
      });
      paint();
      await Promise.all(chans.map(async (c) => {
        try {
          const pr = await MP()._buildSoon(g[c], (late) => {
            if (!active()) return;
            REPORT_CTX.prs[c] = late; html[c] = kpiStripHtml(late); paint();
            paintRank(c, late); prefetchReport(c, late);
          });
          if (!active()) return;
          REPORT_CTX.prs[c] = pr;
          html[c] = kpiStripHtml(pr);
          paintRank(c, pr);
          prefetchReport(c, pr);
        } catch (err) {
          html[c] = `<section class="card msp-kpi-card" data-msp-kpi-ch="${c}"><div class="card-body dim small">⚠️ The ${c === 'gv' ? 'GV' : 'FF'} profile could not load just now. Search again to retry.</div></section>`;
        }
        paint();
      }));
    }

    function displayGroupForChannel(g, channel) {
      if (!g) return g;
      if (!g.ff || !g.gv || !channel || channel === 'both') return g;
      return {
        ...g,
        key: `${g.key || normName(g.name)}|${channel}`,
        ff: channel === 'ff' ? g.ff : null,
        gv: channel === 'gv' ? g.gv : null,
        _selectedChannel: channel,
        _channelChoice: true,
        _sourceKey: g.key || normName(g.name)
      };
    }
    const channelChoiceHtml = (g, selected) => {
      if (!g || !g.ff || !g.gv) return '';
      const pick = (key, label) => `<button type="button" class="chip${selected === key ? ' on' : ''}" data-msp-channel="${key}" aria-pressed="${selected === key}">${label}</button>`;
      return `<div class="msp-channel-choice">
        <div><b>⚖ This agent / TL is in both FF + GV</b><small class="dim">Select a channel to avoid a data mix-up.</small></div>
        <div class="msp-channel-choice-btns">${pick('both','⚖ Dono')}${pick('ff','🟦 First Forward')}${pick('gv','🟩 GV Partner')}</div>
      </div>`;
    };
    function openGroup(g, channelOverride) {
      if (!g || !out) return;
      ++runSeq;
      if (stopTagWatch) { stopTagWatch(); stopTagWatch = null; }
      const selected = g.ff && g.gv ? (channelOverride || g._selectedChannel || 'both') : (g.ff ? 'ff' : 'gv');
      g._selectedChannel = selected;
      current = g;
      const viewGroup = displayGroupForChannel(g, selected);
      const person = viewGroup.ff || viewGroup.gv;
      if (trendEl) trendEl.hidden = true;     // the person's own day-wise chart + table now live inside the profile (no 2nd copy)
      const linkedTeams = teamPeopleFor(viewGroup);
      const pill = (p, cls, label) => (p ? `<span class="msp-pill ${cls} channel-badge">${label} ${isTlP(p) ? 'TL' : 'Agent'}${p.sub ? ` <b>${esc(p.sub)}</b> <button type="button" class="cp-btn" data-copy="${esc(p.sub)}" title="Copy ID" aria-label="Copy ID">📋</button>` : ''}</span>` : '');
      // 🆕 NEW Agent tag — sirf agents (TL nahi); data aane par bharta hai
      const heroNewTags = (vg) => ['ff', 'gv'].map((c) => { const p = vg[c]; return p && !isTlP(p) ? `<span class="new-agent-slot" data-new-agent="${c}|${esc(p.sub || '')}|${esc(String(p.name || '').replace(/\|/g, ' '))}">${FF.newAgentTag ? FF.newAgentTag.html(c, p.sub, p.name) : ''}</span>` : ''; }).join('');
      const bits = `${pill(viewGroup.ff, 'ff', '🟦 First Forward')}${pill(viewGroup.gv, 'gv', '🟩 GV Partner')}`;
      const chips = groups.length > 1
        ? `<div class="msp-matches"><span class="dim small">${U.fmt(groups.length)} people found — click:</span>${groups.slice(0, 12).map((gp, i) => `<button type="button" class="msp-chip${gp === g ? ' on' : ''}" data-msp-g="${i}">${esc(gp.name)}${twinIdTxt(groups, gp)}${gp.ff && gp.gv ? ' ⚖' : gp.gv ? ' 🟩' : ' 🟦'}</button>`).join('')}</div>`
        : '';
      const teamCards = linkedTeams.map((team) => {
        const chLabel = team.channel === 'gv' ? '🟩 GV Partner' : '🟦 First Forward';
        const id = team.person.sub ? ` · TL ID ${esc(team.person.sub)}` : '';
        return `<section class="card msp-team-card"><div class="card-head"><div><h3>👥 ${esc(team.person.name)} · ${chLabel} TL team${id}</h3><p class="dim small">Stock + issuance of all agents; the TL own issuance and stock in a separate row.</p></div></div><div class="card-body"><div class="msp-report" data-msp-team="${team.channel}"></div></div></section>`;
      }).join('');
      out.classList.remove('msp-in'); void out.offsetWidth; out.classList.add('msp-in');
      out.innerHTML = `${channelChoiceHtml(g, selected)}${chips}
        <div class="msp-hero">
          <span class="ms-avatar ${viewGroup.gv ? 'gv' : 'ff'}">${esc(String(g.name || '?').slice(0, 1).toUpperCase())}</span>
          <div class="msp-hero-id"><b>${esc(g.name)}</b> <button type="button" class="cp-btn" data-copy="${esc(g.name)}" title="Copy name" aria-label="Copy name">📋</button>${heroNewTags(viewGroup)}<div class="msp-pills">${bits || '<span class="msp-pill">Report</span>'}${viewGroup.ff && !isTlP(viewGroup.ff) ? `<span data-alias-of="${esc(viewGroup.ff.sub || '')}"></span>` : ''}</div></div>
          ${person ? `<div class="msp-hero-act">${FF.auth && FF.auth.can && FF.auth.can('export') ? '<button class="btn small primary" data-msp-report title="Choose: Full report / Stock + pivot (ageing auto) / Current month / Last month — Excel">⬇ Full report</button>' : ''}<button class="btn small" data-ms-tags="${esc(person.name)}">🏷️ Tag-level rows</button>${anBtn({ ch: viewGroup.ff ? 'ff' : 'gv', kind: isTlP(person) ? 'tl' : 'agent', id: person.sub || '', name: person.name, tl: person.tl || '', pk: person.kind })}</div>` : ''}
        </div>
        <div id="msp-det" class="msp-det"></div>
        <div id="msp-kpis" class="msp-kpis-wrap">${['ff', 'gv'].filter((c) => viewGroup[c]).map((c) => kpiLoadingHtml(g.name, c)).join('')}</div>
        <div id="msp-extras" class="msp-extras"></div>
        <div id="msp-rank"></div>
        ${gvStripHtml(viewGroup.gv)}${ffStripHtml(viewGroup.ff)}
        <div class="msp-report" id="msp-report"></div>${teamCards}`;
      // 📍 v3.125.321 — agent / TL ka address (Agents Address book se): Name · Mobile Number · Address with Pincode + copy.
      const copyBuf = [], addBuf = [];
      const aNorm = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const addrLoad = (pp, ch, q) => {
        const id = (q && q.id) || pp.sub || '', mob = String((q && q.mobile) || '').replace(/\D/g, '').slice(-10);
        const key = `${ch}|${aNorm(id)}|${mob}|${aNorm(pp.name)}`;
        if (ADDR_CACHE.has(key)) return ADDR_CACHE.get(key);
        // ⚡ pack ready ho to turant (nothing mila to bhi turant "not found"; background me old tarika sirf aaj ke naye address pakadne ke liye)
        const fast = addrPackFind(ch, id, mob, pp.name);
        if (fast && fast.length) { ADDR_CACHE.set(key, fast); return fast; }
        if (ADDR_PACK.state === 'idle') addrPackLoad();
        if (fast && !fast.length) {
          ADDR_CACHE.set(key, []);
          (async () => { try { const tries2 = []; if (id) tries2.push(['id', id]); if (mob.length === 10) tries2.push(['mobile', mob]); for (const [fld, val] of tries2) { const j = await FF.auth.api(`/api/address-book?channel=${ch}&fields=${fld}&q=${encodeURIComponent(val)}&limit=5`); const r = (j.rows || []).filter((x) => (fld === 'id' ? aNorm(x.id) === aNorm(val) : String(x.mobile || '').replace(/\D/g, '').slice(-10) === val)); if (r.length) { ADDR_CACHE.set(key, r); if (current === g) paintDet(); else if (MSP_DET.paint) MSP_DET.paint(); return; } } } catch { /* optional */ } })();
          return [];
        }
        ADDR_CACHE.set(key, 'loading');
        (async () => {
          let rows = [];
          if (ADDR_PACK.p) { try { await Promise.race([ADDR_PACK.p, new Promise((ok) => setTimeout(ok, 2500))]); const again = addrPackFind(ch, id, mob, pp.name); if (again && again.length) { ADDR_CACHE.set(key, again); if (current === g) paintDet(); else if (MSP_DET.paint) MSP_DET.paint(); return; } } catch { /* fallback below */ } }
          const tries = [];
          if (id) tries.push(['id', id]);
          if (mob.length === 10) tries.push(['mobile', mob]);
          tries.push(['name', pp.name]);
          try {
            for (const [fld, val] of tries) {
              const j = await FF.auth.api(`/api/address-book?channel=${ch}&fields=${fld}&q=${encodeURIComponent(val)}&limit=20`);
              let r = j.rows || [];
              if (fld === 'id') r = r.filter((x) => aNorm(x.id) === aNorm(val));
              else if (fld === 'mobile') r = r.filter((x) => String(x.mobile || '').replace(/\D/g, '').slice(-10) === val);
              else { r = r.filter((x) => aNorm(x.name) === aNorm(val)); if (r.length !== 1) r = []; }   // sirf naam se: tabhi jab ek hi insaan ho
              if (r.length) { rows = r; break; }
            }
          } catch { rows = []; }
          // v3.125.322 — Agents Address se na mile (ya permission/error) to tag-request wale lookup se (ID/naam/mobile) dhundo
          if (!rows.length) {
            try {
              const qs = new URLSearchParams({ agentId: String(id || '').trim(), agentName: pp.name || '', channel: ch });
              const j = await FF.auth.api('/api/tag-request/contact?' + qs.toString());
              const c = j && j.contact;
              if (c && (c.address || c.pincode)) rows = [{ name: pp.name, mobile: c.mobile || (mob.length === 10 ? mob : ''), address: c.address || '', pincode: c.pincode || '', src: 'Address' }];
            } catch { /* optional */ }
          }
          ADDR_CACHE.set(key, rows.length ? rows : (rows.failed ? 'none' : rows));
          if (current === g) paintDet(); else if (MSP_DET.paint) MSP_DET.paint();
        })();
        return 'loading';
      };
      const addrBlock = (pp, ch, q) => {
        const r = addrLoad(pp, ch, q);
        if (r === 'loading') return '<div class="msp-det-addr opa-addr"><span class="opa-pin">📍</span><div class="opa-at"><small class="dim">Checking address…</small></div></div>';
        if (r === 'none') return '';
        if (!r.length) {
          const canAdd = FF.auth && FF.auth.can && FF.auth.can('addressUpload');
          addBuf.push({ pp, ch, q, key: `${ch}|${aNorm((q && q.id) || pp.sub || '')}|${String((q && q.mobile) || '').replace(/\D/g, '').slice(-10)}|${aNorm(pp.name)}` });
          return `<div class="msp-det-addr opa-addr miss"><span class="opa-pin">📍</span><div class="opa-at"><b>Address not saved</b></div>${canAdd ? `<button type="button" class="btn small ab-addbtn" data-addr-add="${addBuf.length - 1}">➕ Add address</button>` : ''}</div>`;
        }
        const row = r.find((x) => x.src === 'Tag request') || r[0];
        const withPin = `${row.address || ''}${row.pincode && !String(row.address || '').includes(row.pincode) ? `${row.address ? ', ' : ''}${row.pincode}` : ''}`.trim();
        { // name, mobile, address with pincode: ready to paste on a parcel or in WhatsApp
          const pin = String(row.pincode || '').trim(), mob = [row.mobile, q && q.mobile].map((m) => String(m || '').replace(/\D/g, '').slice(-10)).find((m) => m.length === 10) || '';
          const street = pin ? String(row.address || '').split(pin).join('').replace(/\s+/g, ' ').replace(/[\s,.\-–]+$/, '').replace(/,\s*,/g, ',').trim() : String(row.address || '').replace(/\s+/g, ' ').trim();
          copyBuf.push([`Name: ${row.name || pp.name}`, mob ? `Mobile: ${mob}` : '', `Address: ${street}${pin ? `${street ? ' - ' : ''}${pin}` : ''}`].filter(Boolean).join('\n'));
        }
        const i = copyBuf.length - 1;
        return `<div class="msp-det-addr opa-addr"><span class="opa-pin">📍</span><div class="opa-at"><small>Address${r.length > 1 ? ` · +${r.length - 1} more in Agents Address` : ''}</small><b>${esc(withPin) || '<span class="dim">—</span>'}</b>${row.name || row.mobile ? `<em class="opa-am">${row.name ? `👤 ${esc(row.name)}` : ''}${row.mobile ? `${row.name ? ' · ' : ''}📱 <b class="mono">${esc(String(row.mobile).replace(/\D/g, '').slice(-10))}</b>` : ''}</em>` : ''}</div><span class="opa-ib">${withPin ? `<a class="opa-b" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(withPin)}" target="_blank" rel="noopener" title="Open in Google Maps">Map</a>` : ''}<button type="button" class="opa-b" data-addr-copy="${i}" title="Copy name, mobile and address with pincode">Copy</button></span></div>`;
      };
      const paintDet = () => {
        MSP_DET.paint = () => { if (out.isConnected) paintDet(); };
        const host = out.querySelector('#msp-det');
        if (!host || current !== g) return;
        const contacts = !FF.auth || !FF.auth.can || FF.auth.can('contacts');
        const f = (k, v, mono) => `<div class="msp-det-f"><small>${k}</small><b${mono ? ' class="mono"' : ''}>${v ? esc(v) : '<span class="dim">—</span>'}</b></div>`;
        const mob = (m) => contacts ? (m && !/^na$/i.test(String(m)) ? esc(m) : '<span class="dim">—</span>') : '🔒';
        const card = (pp, ch) => {
          if (!pp) return '';
          let q = null;
          try { q = MP() && MP().supports(pp) ? MP().quick(pp) : null; } catch { q = null; }
          const tlKind = isTlP(pp);
          const id = (q && q.id) || pp.sub || '';
          const tl = q && q.tl ? q.tl : {};
          const tlName = tlKind ? pp.name : (tl.name || [...(pp.tlSet || [])][0] || '');
          const tlId = tlKind ? id : (tl.id || '');
          const tlMob = tlKind ? (q && q.mobile) : tl.mobile;
          // v3.125.770 — Option A profile card (owner's pick): identity left, commission + activity right.
          const digits = (m) => String(m || '').replace(/\D/g, '').slice(-10);
          const mobTile = (label, m) => {
            const d = digits(m);
            if (!contacts) return `<div class="opa-t"><small>${label}</small><b>🔒</b></div>`;
            if (d.length < 10) return `<div class="opa-t"><small>${label}</small><b class="dim">—</b></div>`;
            return `<div class="opa-t"><small>${label}</small><div class="opa-tv"><b class="mono">${esc(d.slice(0, 5))} ${esc(d.slice(5))}</b><span class="opa-ib"><a class="opa-b call" href="tel:+91${d}" title="Call">📞</a><a class="opa-b wa" href="https://wa.me/91${d}" target="_blank" rel="noopener" title="WhatsApp">🟢</a><button type="button" class="opa-b" data-copy="${d}" title="Copy mobile">📋</button></span></div></div>`;
          };
          const ar = addrLoad(pp, ch, q);
          const arMob = Array.isArray(ar) && ar.length ? ((ar.find((x) => x.src === 'Tag request') || ar[0]).mobile || '') : '';
          const ownMob = digits(q && q.mobile).length === 10 ? q.mobile : arMob;   // address book mobile when the master sheet has none
          const li = lastActInfo({ name: pp.name, id: id }, tlKind, ch);
          const tone = li ? (li.days <= 3 ? 'green' : li.days <= 10 ? 'amber' : 'red') : '';
          const actBadge = li ? `<span class="opa-badge act ${tone}"><i></i>${li.days === 0 ? 'Active today' : li.days === 1 ? 'Active yesterday' : `${li.days} days ago`}${li.days >= 15 ? ' · inactive' : ''}</span>` : (q && q.lastActive ? `<span class="opa-badge">Last active ${esc(q.lastActive)}</span>` : '');
          // v3.125.1128 — new, came back or inactive since when, over every saved month; and since when this person works
          const tot = (q && q.totals) || {}, life = FF.life ? FF.life.status(ch, { id: [id, pp.sub].filter(Boolean), name: pp.name, tl: tlKind }, { cur: tot.curTotal || (li && li.key.slice(0, 7) === U.reportYm() ? 1 : 0), last: tot.lastTotal, lastKey: li ? li.key : '' }) : null;
          if (FF.life && !FF.life.on && !MSP_DET.life) { MSP_DET.life = true; FF.life.ready(15000).then((ok) => { if (ok && MSP_DET.paint) MSP_DET.paint(); }); }
          const lifeBadge = !life || !life.known ? '' : `${life.k === 'back' ? `<span class="opa-badge life back">${esc(life.text)}</span>` : life.k === 'idle' ? `<span class="opa-badge life idle">${esc(life.short)}</span>` : life.k === 'never' ? '<span class="opa-badge life">No tag yet</span>' : life.k === 'new' && tlKind ? '<span class="opa-badge life back">New this month</span>' : ''}${life.seen && life.sinceText && life.k !== 'never' && life.k !== 'new' ? `<span class="opa-badge life" title="From every month the site has saved">${esc(life.sinceText)}</span>` : ''}`;
          const actTile = li ? `<div class="opa-t msp-det-act ${tone}"><small>Last activation</small><b>${esc(U.labelDateKey(li.key))}${li.time ? `, ${esc(li.time.replace(/^0/, '').replace(/:\d\d (?=[AP]M)/, ' '))}` : ''}</b><em>${esc(U.fmt(li.qty))} tag${li.qty === 1 ? '' : 's'}</em></div>` : '';
          const tlTiles = tlKind ? '' : `${pp.direct || !tlName ? `<div class="opa-t"><small>TL</small><b>${esc(pp.direct ? 'Direct Agent (APS)' : (tlName || '—'))}</b></div>` : `<div class="opa-t"><small>TL${tlId ? ` · ${esc(tlId)}` : ''}</small><b><button type="button" class="mp-link-btn" data-ms-open-tl="1" data-ms-tl-name="${esc(tlName)}" data-ms-tl-id="${esc(tlId || '')}" data-ms-tl-ch="${ch}" title="${esc(tlName)} — Open in Master Search">${esc(tlName)} ↗</button></b></div>`}${pp.direct ? '' : mobTile('TL mobile', tlMob)}`;
          const acts = `${FF.auth && FF.auth.can && FF.auth.can('export') ? '<button class="btn small primary" data-msp-report title="Choose: Full report / Stock + pivot (ageing auto) / Current month / Last month — Excel">⬇ Full report</button>' : ''}<button class="btn small" data-ms-tags="${esc(pp.name)}">🏷️ Tag-level rows</button>${anBtn({ ch, kind: tlKind ? 'tl' : 'agent', id, name: pp.name, tl: tlName || '', pk: pp.kind })}`;
          // 🕘 v3.125.1037 — working pattern (best weekday, best time, day or night)
          const wpQ = { ch, id, name: pp.name, tl: tlKind }, wpAgain = () => { if (MSP_DET.paint) MSP_DET.paint(); };
          if (!FF.workPattern && FF.lazy && FF.lazy.inject && !MSP_DET.wp) { MSP_DET.wp = true; Promise.resolve(FF.lazy.inject('workPattern')).then(wpAgain).catch(() => { MSP_DET.wp = false; }); }
          const newTag = !tlKind ? `<span class="new-agent-slot" data-new-agent="${ch}|${esc(pp.sub || '')}|${esc(String(pp.name || '').replace(/\|/g, ' '))}">${FF.newAgentTag ? FF.newAgentTag.html(ch, pp.sub, pp.name) : ''}</span>` : '';
          // v3.125.1039 — compact card (owner's mockup): one head line, one line of facts, then the working pattern. Growth is in the KPI boxes below.
          return `<div class="msp-det-card opa opc ${ch}">
            <div class="opc-h"><span class="ms-avatar ${ch}">${esc(String(pp.name || '?').slice(0, 1).toUpperCase())}</span>
              <div class="opa-nm"><b>${esc(pp.name)}</b> <button type="button" class="opa-b" data-copy="${esc(pp.name)}" title="Copy name">📋</button>${newTag}${ch === 'ff' && !tlKind ? `<span data-alias-of="${esc(pp.sub || '')}"></span>` : ''}</div>
              <div class="opa-badges"><span class="opa-badge ${ch}">${ch === 'gv' ? 'GV Partner' : 'First Forward'}</span><span class="opa-badge role">${tlKind ? 'Team Leader' : 'Agent'}</span>${q && q.status && !li ? `<span class="opa-badge">${esc(q.status)}</span>` : ''}${actBadge}${lifeBadge}${FF.workPattern ? FF.workPattern.badge(wpQ, wpAgain) : ''}</div>
              <div class="opa-act">${acts}</div></div>
            <div class="opc-f">
              <div class="opa-t"><small>${tlKind ? 'TL ID' : 'Agent ID'}</small><div class="opa-tv"><b class="mono">${id ? esc(id) : '<span class="dim">—</span>'}</b>${id ? `<button type="button" class="opa-b" data-copy="${esc(id)}" title="Copy ID">📋</button>` : ''}</div></div>
              ${mobTile('Mobile', ownMob)}${tlTiles}${actTile}${pp.last ? `<div class="opa-t"><small>Last allocation</small><b>${esc(pp.last)}</b></div>` : ''}
              ${ch === 'gv' ? '<div class="msp-hero-com opa-com"></div>' : ''}
              ${addrBlock(pp, ch, q)}
            </div>
            ${FF.workPattern ? FF.workPattern.html(wpQ, wpAgain) : ''}
          </div>`;
        };
        copyBuf.length = 0; addBuf.length = 0;
        host.innerHTML = [card(viewGroup.ff, 'ff'), card(viewGroup.gv, 'gv')].join('');
        try { if (FF.profileInsights && FF.profileInsights.bindHero) FF.profileInsights.bindHero(host, (ch2) => { const person = ch2 === 'gv' ? viewGroup.gv : viewGroup.ff; if (person && MP()) MP().open(person); }); } catch { /* optional */ }
        host.querySelectorAll('[data-addr-add]').forEach((b) => { b.onclick = async () => {
          const it = addBuf[Number(b.dataset.addrAdd)]; if (!it) return;
          try { if (!FF.addressBook && FF.lazy) await FF.lazy.inject('addressBook'); } catch { /* ignore */ }
          if (!FF.addressBook) { U.toast('The address form did not load — add it from the Agents Address page', 'warn'); return; }
          const q0 = it.q || {};
          FF.addressBook.add({ name: it.pp.name, mobile: String(q0.mobile || '').replace(/\D/g, '').slice(-10), id: q0.id || it.pp.sub || '', channel: it.ch, tl: q0.tlName || '', onSaved: () => { ADDR_CACHE.delete(it.key); paintDet(); } });
        }; });
        host.querySelectorAll('[data-addr-copy]').forEach((b) => { b.onclick = () => { const t = copyBuf[Number(b.dataset.addrCopy)] || ''; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { b.textContent = '✅ Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1400); }).catch(() => { try { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); b.textContent = '✅'; } catch { /* ignore */ } }); }; });
      };
      paintDet();
      try { if (MP() && MP().loadFor) [viewGroup.ff, viewGroup.gv].filter(Boolean).forEach((pp) => { if (MP().supports(pp)) MP().loadFor(pp).then(paintDet).catch(() => {}); }); } catch { /* optional */ }
      paintKpis(viewGroup, U.$('#msp-kpis', out)).catch(() => {});
      try { paintExtras(viewGroup, U.$('#msp-extras', out)); } catch { /* extras optional */ }
      try { if (FF.newAgentTag) FF.newAgentTag.paint(out); if (FF.aliases) FF.aliases.paint(out); } catch { /* ignore */ }
      const host = U.$('#msp-report', out);
      const sr = SR();
      if (sr && host) sr.render(host, viewGroup);
      else if (host && FF.masterProfile && FF.masterProfile.renderInto && person) FF.masterProfile.renderInto(host, person);
      else if (host) host.innerHTML = '<div class="card"><div class="card-body empty">The report module did not load — reload the page.</div></div>';
      linkedTeams.forEach((team) => {
        const teamHost = out.querySelector(`[data-msp-team="${team.channel}"]`);
        if (sr && teamHost) sr.render(teamHost, team.group);
        else if (teamHost && FF.masterProfile && FF.masterProfile.renderInto) FF.masterProfile.renderInto(teamHost, team.person);
      });
      try { FF.charts && FF.charts.mount && FF.charts.mount(out); } catch { /* charts optional */ }
    }


    const fallbackGroup = (p) => ({ key: normName(p.name), name: p.name, ff: chOfP(p) === 'ff' ? p : null, gv: chOfP(p) === 'gv' ? p : null });

    /** Ek se zyada match — sirf ek line ke naam-chips (koi list nahi); click par poora data. */
    function chipsOnly() {
      out.innerHTML = `<div class="card"><div class="card-body">
        <p class="dim small" style="margin:0 0 8px">${U.fmt(groups.length)} people found — <b>click a name</b>, its full FF + GV data opens below:</p>
        <div class="msp-matches">${groups.slice(0, 20).map((gp, i) => `<button type="button" class="msp-chip" data-msp-g="${i}">${esc(gp.name)}${twinIdTxt(groups, gp)}${gp.ff && gp.gv ? ' <small>⚖</small>' : gp.gv ? ' <small>🟩</small>' : ' <small>🟦</small>'}</button>`).join('')}</div>
      </div></div>`;
    }

    function showTagResults(res, seq) {
      const paint = (next) => {
        const nearB = !next.livePending && !(next.tags || []).length && /^\d{12,20}$/.test(normBar(next.q || res.q || '')) ? SNAP.near(next.q || res.q) : [];
        if (nearB.length) {   // v3.125.1094 — typed barcode is not in the data: show the ones it was probably meant to be
          out.innerHTML = `<div class="card"><div class="card-body"><h3 class="msp-h">No tag with barcode ${esc(next.q || res.q)}</h3><p class="dim small">Did you mean one of these? They differ by one digit.</p><div class="msp-near">${nearB.map((x) => `<a class="msp-near-item" href="#/masterSearch?q=${encodeURIComponent(x.barcode)}"><b>${esc(x.barcode)}</b><small>${esc(x.how)}${x.row[6] ? ` · ${esc(x.row[6])}` : ''}${x.row[4] ? ` · ${esc(x.row[4])}` : ''} · ${x.row[0] === 'gv' ? 'GV' : 'FF'}</small></a>`).join('')}</div></div></div>`;
          return;
        }
        out.innerHTML = `<div class="card"><div class="card-body"><h3 class="msp-h">🔖 ID / tag match${next.tags && next.tags.length === 1 ? ` <button class="btn small" type="button" data-ts-story="${esc(next.tags[0].key || next.q)}">🧭 Full movement</button>` : ''}</h3>${resultsHtml(next)}</div></div>`;
        fillDispatch(out, next);
      };
      paint(res);
      if (res.livePending) stopTagWatch = onIndexReady(() => {
        if (seq !== runSeq || !out.isConnected) { stopTagWatch(); stopTagWatch = null; return; }
        const next = search(res.q);
        paint(next);
        if (!next.livePending) { stopTagWatch(); stopTagWatch = null; }
      });
    }
    async function run(query, opts) {
      const seq = ++runSeq;
      if (stopTagWatch) { stopTagWatch(); stopTagWatch = null; }
      const open = !opts || opts.open !== false;
      const q = clean(query);
      if (trendEl) trendEl.hidden = false;     // empty / list states keep the date-wise finder; openGroup hides it (profile has its own chart)
      if (q.length < 2) { out.innerHTML = '<div class="card"><div class="card-body empty">Type at least 2 letters / digits.</div></div>'; return; }
      // v3.125.1094 — several at once: names, IDs, mobiles or barcodes separated by commas / new lines → one table
      const parts = String(query || '').split(/[,;\n]+/).map((x) => clean(x)).filter((x) => x.length >= 2);
      if (parts.length >= 2) { runMany(parts.slice(0, 40), seq); return; }
      // v3.125.1094 — a chassis number (chassis tag): Tag Tracker finds its tag
      const vin = normBar(q).toUpperCase();
      if (/^[A-HJ-NPR-Z0-9]{11,17}$/.test(vin) && /[G-Z]/.test(vin) && (vin.match(/\d/g) || []).length >= 4 && (vin.match(/[A-Z]/g) || []).length >= 2 && !/\s/.test(q.trim()) && !((state.full || state.light) && (state.full || state.light).ids && (state.full || state.light).ids.has(normId(q)))) { location.hash = `#/tagTracker?q=${encodeURIComponent(vin)}`; return; }
      // Dispatch lookup synchronously on Enter; barcode results must not wait for agent/TL sheets.
      const immediate = search(q);
      if (isBarcodeQuery(q) || (immediate.tags.length && !immediate.people.length && !immediate.ids.length)) {
        showTagResults(immediate, seq);
        if (!state.light) buildLight().then(() => { if (seq === runSeq && out.isConnected) { paintState(); paintQuick(); } }).catch(() => {});
        return;
      }
      out.innerHTML = profileShell(q);
      try { await buildLight(); } catch { /* index fail — neeche message */ }
      if (seq !== runSeq || !out.isConnected) return;
      await nextPaint();
      if (seq !== runSeq || !out.isConnected) return;
      paintState(); paintQuick();
      if (!state.light) { out.innerHTML = '<div class="card"><div class="card-body empty">The search index did not load — check your internet and press “🔄 Index refresh”.</div></div>'; return; }
      if (seq !== runSeq || !out.isConnected) return;
      const res = search(q);
      // Exact URL/selection ID wins over same-name duplicates. Requested channel is authoritative.
      let exactRequestedPerson = null;
      if (askedId && chFilter) {
        const want = normId(askedId);
        const idx = state.full || state.light;
        // v3.125.30 — ID us insaan ki APNI honi chahiye. Agent ke `tlIds` (uske TL ki ID) se match nahi —
        // warna "SUNIL MATALE (TL) · APN2405" kholne par uske under ka koi agent (jiska TL bhi APN2405) khul jaata tha.
        // Kai match hon to typed naam wala pehle.
        const cands = idx && idx.people ? [...idx.people.values()].filter((p) => chOfP(p) === chFilter && ownIdMatch(p, want)) : [];
        const qn = normName(q);
        const kindOk = (p) => !askedKind || (askedKind === 'tl' ? isTlP(p) : !isTlP(p));
        exactRequestedPerson = cands.find((p) => kindOk(p) && normName(p.name) === qn) || cands.find((p) => kindOk(p)) || cands.find((p) => normName(p.name) === qn) || cands.find((p) => isTlP(p)) || cands[0] || null;
      }
      const channelPeople = exactRequestedPerson ? [exactRequestedPerson] : (res.people || []).filter((p) => !chFilter || chOfP(p) === chFilter);
      const people0 = preferNameMatches(channelPeople, q);
      const people = chFilter ? people0 : withPartners(people0);
      const sr = SR();
      groups = sr ? sr.groupPeople(people) : people.map(fallbackGroup);
      // Exact-name cross-channel match: keep one group with a visible FF/GV chooser so
      // the report never silently mixes the two datasets.
      const exactName = normName(q);
      if (exactName) {
        const sameName = groups.filter((g) => normName(g.name) === exactName);
        const hasFf = sameName.some((g) => !!g.ff), hasGv = sameName.some((g) => !!g.gv);
        if (hasFf && hasGv && sameName.length > 1) {
          const first = sameName[0];
          const merged = { ...first, ff: sameName.find((g) => g.ff)?.ff || null, gv: sameName.find((g) => g.gv)?.gv || null, _selectedChannel: 'both', _channelChoice: true };
          groups = [merged, ...groups.filter((g) => !sameName.includes(g))];
        }
      }
      groups.sort((a, b) => Number(!!b.gv) - Number(!!a.gv) || Number(!!b.ff) - Number(!!a.ff) || String(a.name).localeCompare(String(b.name)));
      // v3.125.17 — Index abhi aadha (kuch sheets late / Google 429) aur nothing mila → "not found" mat dikhao;
      // index pura hote hi khud dobara search (deep link ?q=…&id=… bhi seedha profile khole).
      if (!groups.length && state.light && state.light.partial && !(opts && opts.final) && !res.tags.length && !res.livePending) {
        out.innerHTML = U.spinner(`“${q}” — loading data, opening the profile…`);
        const off = onIndexReady(() => {
          if (seq !== runSeq) { off(); return; }
          // Har late sheet aate hi check: match mil gaya ya index pura → dobara run (pura FF REPORT ka wait nahi).
          const done = !(state.light && state.light.partial);
          let found = false;
          try { found = (search(q).people || []).some((p) => !chFilter || chOfP(p) === chFilter); } catch { /* ignore */ }
          if (done || found) { off(); run(query, { ...(opts || {}), final: done }); }
        });
        stopTagWatch = off;
        return;
      }
      if (groups.length) {
        let exactIdGroup = null, exactIdChannel = chFilter || '';
        if (askedId) {
          const want = normId(askedId);
          const matchId = (p) => !!p && ownIdMatch(p, want);
          const qn = normName(q);
          const hits = groups.filter((g) => (chFilter ? matchId(g[chFilter]) : matchId(g.gv) || matchId(g.ff)));
          exactIdGroup = hits.find((g) => normName(g.name) === qn) || hits[0] || null;
          if (exactIdGroup && !chFilter) {
            if (matchId(exactIdGroup.gv)) exactIdChannel = 'gv';
            else if (matchId(exactIdGroup.ff)) exactIdChannel = 'ff';
          }
        }
        const mergedG = wantMerged ? groups.find((g) => g.ff && g.gv) : null;
        if (mergedG) { openGroup(mergedG, 'both'); warmFull(); return; }
        const preferred = exactIdGroup || (chFilter && groups.find((g) => !!g[chFilter])) || groups[0];
        if (open || groups.length === 1) openGroup(preferred, exactIdChannel || undefined); else chipsOnly();
        warmFull();
        return;
      }
      if ((res.ids || []).length || (res.tags || []).length || res.livePending || res.liveFailed) {
        showTagResults(res, seq);
        return;
      }
      out.innerHTML = `<div class="card"><div class="card-body empty">“${esc(q)}” nothing found — try another name / ID / mobile${chFilter ? ' (or clear the channel filter)' : ''}.</div></div>`;
    }

    /** v3.125.1094 — several searches in one table: each name / ID / mobile → the person (channel, TL, stock, this month), each barcode → its tag */
    async function runMany(parts, seq) {
      out.innerHTML = U.spinner(`Searching ${parts.length} items…`);
      try { await buildLight(); } catch { /* the rows say not found */ }
      if (seq !== runSeq || !out.isConnected) return;
      const rows = parts.map((q) => {
        const bar = isBarcodeQuery(q); let r = null; try { r = search(q); } catch { r = null; }
        if (bar) { const t = r && (r.tags || [])[0]; const f = !t && SNAP.ready ? (SNAP.find(q, 1) || [])[0] : null; return { q, kind: 'tag', t, f }; }
        const ppl = r ? preferNameMatches((r.people || []).filter((p) => !chFilter || chOfP(p) === chFilter), q) : [];
        return { q, kind: 'person', p: ppl[0] || null, more: Math.max(0, ppl.length - 1) };
      });
      const quickOf = (p) => { try { return MP() && MP().quick ? MP().quick(p) : null; } catch { return null; } };
      const found = rows.filter((x) => x.p || x.t || x.f).length;
      const tr = (x) => {
        if (x.kind === 'person') {
          if (!x.p) return `<tr class="msp-many-miss"><td>${esc(x.q)}</td><td colspan="6">Not found</td></tr>`;
          const p = x.p, qk = quickOf(p) || {}, st = qk.stock || {}, t = qk.totals || {}, ch = chOfP(p);
          return `<tr><td>${esc(x.q)}</td><td><a href="#/masterSearch?q=${encodeURIComponent(p.name)}${p.sub ? `&id=${encodeURIComponent(p.sub)}` : ''}&ch=${ch}"><b>${esc(p.name)}</b></a>${x.more ? ` <small class="dim">+${x.more} more</small>` : ''}</td><td><span class="msp-many-ch ${ch}">${ch === 'gv' ? 'GV' : 'FF'}</span> ${isTlP(p) ? 'TL' : 'Agent'}</td><td>${esc(p.sub || '')}</td><td>${esc(((qk.tl && qk.tl.name) || p.tlName || [...(p.tlSet || [])][0] || ''))}</td><td class="num">${st.total != null ? U.fmt(st.total) : '—'}</td><td class="num">${t.curTotal != null ? U.fmt(t.curTotal) : '—'}</td></tr>`;
        }
        if (x.t) return `<tr><td>${esc(x.q)}</td><td colspan="4"><a href="#/tagTracker?q=${encodeURIComponent(x.q)}"><b>Tag ${esc(x.t.key || x.q)}</b></a></td><td colspan="2">Open in Tag Tracker</td></tr>`;
        if (x.f) return `<tr><td>${esc(x.q)}</td><td colspan="2"><a href="#/tagTracker?q=${encodeURIComponent(x.f[2] || x.q)}"><b>${esc(x.f[2] || x.q)}</b></a> <small class="dim">${esc(x.f[4] || '')}</small></td><td>${esc(x.f[7] || '')}</td><td>${esc(x.f[6] ? `${x.f[6]}${x.f[8] ? ` · TL ${x.f[8]}` : ''}` : 'In office stock')}</td><td colspan="2">${x.f[0] === 'gv' ? 'GV' : 'FF'}${x.f[5] ? ` · ${esc(x.f[5])}` : ''}</td></tr>`;
        const near = SNAP.near(x.q, 2);
        return `<tr class="msp-many-miss"><td>${esc(x.q)}</td><td colspan="6">Not found${near.length ? ` · did you mean ${near.map((n) => `<a href="#/masterSearch?q=${encodeURIComponent(n.barcode)}">${esc(n.barcode)}</a>`).join(' or ')}?` : ''}</td></tr>`;
      };
      out.innerHTML = `<div class="card"><div class="card-body"><h3 class="msp-h">${U.fmt(parts.length)} searches · ${U.fmt(found)} found</h3>
        <div class="table-wrap"><table class="tbl msp-many"><thead><tr><th>You searched</th><th>Found</th><th>Channel</th><th>ID</th><th>TL / where</th><th class="num">Stock</th><th class="num">This month</th></tr></thead><tbody>${rows.map(tr).join('')}</tbody></table></div>
        <p class="dim small">Separate names, IDs, mobiles or barcodes with commas or new lines (up to 40).</p></div></div>`;
    }
    async function runSelectedPerson(person) {
      const seq = ++runSeq;
      if (stopTagWatch) { stopTagWatch(); stopTagWatch = null; }
      if (!person) return;
      const q = clean(person.name || person.sub || '');
      if (!q) return;
      if (input) input.value = q;
      out.innerHTML = profileShell(q);
      // A picked suggestion already contains canonical identity; never wait for unrelated sheets.
      if (!state.light) buildLight().catch(() => {});
      if (seq !== runSeq || !out.isConnected) return;
      await nextPaint();   // shell pehle screen par aa jaye, phir profile ka bhaari kaam
      if (seq !== runSeq || !out.isConnected) return;
      const idx = state.full || state.light;
      const cp = canonicalPerson(person, idx) || person;
      const sr = SR();
      const gp = sr && sr.groupPeople ? sr.groupPeople([cp])[0] : fallbackGroup(cp);
      if (!gp) return;
      groups = [gp];
      openGroup(gp, chOfP(cp));
      try { warmFull(); } catch {}
    }

    async function runMerged(m) {
      const seq = ++runSeq;
      if (stopTagWatch) { stopTagWatch(); stopTagWatch = null; }
      if (!m || !m.ff || !m.gv) return;
      if (input) input.value = clean(m.ff.name);
      out.innerHTML = profileShell(m.ff.name);
      if (!state.light) buildLight().catch(() => {});
      await nextPaint();
      if (seq !== runSeq || !out.isConnected) return;
      const idx = state.full || state.light;
      const ff = canonicalPerson(m.ff, idx) || m.ff, gv = canonicalPerson(m.gv, idx) || m.gv;
      const sr = SR();
      const gp = sr && sr.groupPeople ? (sr.groupPeople([ff, gv]).find((g) => g.ff && g.gv) || { key: `${personKey(ff)}§${personKey(gv)}`, name: ff.name, ff, gv }) : null;
      if (!gp) return;
      if (!gp.ff || !gp.gv) { gp.ff = ff; gp.gv = gv; }
      groups = [gp];
      openGroup(gp, 'both');
      try { warmFull(); } catch {}
    }

    if (input) {
      // 🔎 v3.52 — type karte hi suggestion dropdown (topbar wale search jaisa): agent / TL / ID /
      // mobile / barcode — har item ke saath stock · MTD · suggested. Pick → usi ka poora data.
      // (Enter ab U.suggest ke onEnter se chalta hai — pehle wala alag keydown handler double-run karta tha.)
      let sug = null;
      try {
        sug = U.suggest(input, {
          min: 1, max: 14,
          submitOnEnter: (q) => normBar(q).length >= 4 && /\d/.test(q),
          items: () => suggestItems(input.value),
          onPick: (it) => {
            if (!it || it.none) return;
            // Lock this page's suggestion instance after a selection. This prevents
            // onIndexReady / async refresh from reopening the exact same dropdown.
            try { if (sug && sug.suspend) sug.suspend(); } catch {}
            try { if (U.destroyAllSuggestions) U.destroyAllSuggestions(sug); } catch {}
            if (it.merged) { runMerged(it.merged); return; }
            if (it.q && FF.smartQ) { if (it.q === '__catalog') FF.smartQ.openCatalog(); else FF.smartQ.open(it.q, it.qn || 10); return; }
            if (it.barcode) { run(it.barcode); return; }
            const person = it.person ? canonicalPerson(it.person, state.full || state.light) : null;
            if (person) { runSelectedPerson(person); return; }
            const name = it.value || it.label;
            run(name);
          },
          onEnter: (q) => {
            try { if (sug && sug.suspend) sug.suspend(); } catch {}
            if (clean(q).length >= 2) run(q);
          }
        });
      } catch { sug = null; }
      if (!sug) input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(input.value); } });
      // 📋 v3.125.799 — paste a whole WhatsApp message / label / address into the search box → the useful key is picked out and searched
      // (barcode → agent ID (APS / WL) → mobile). One short value is left as it is.
      input.addEventListener('paste', (e) => {
        const txt = String((e.clipboardData || window.clipboardData || { getData: () => '' }).getData('text') || '');
        if (txt.length < 25 && !/\n/.test(txt)) return;
        const flat = txt.replace(/[\u00a0\t]+/g, ' ');
        const pick = (re) => { const m = flat.match(re); return m ? m[1].replace(/[\s-]/g, '') : ''; };
        const bc = pick(/\b(608\d{3}[-\s]?\d{3}[-\s]?\d{7})\b/);
        const aid = pick(/\b((?:APS|WL|APN)\s?\d{3,})\b/i).toUpperCase();
        const mob = pick(/(?:\+?91[-\s]?)?\b([6-9]\d{4}[-\s]?\d{5})\b/);
        const key = bc || aid || mob;
        if (!key) return;
        e.preventDefault();
        input.value = key;
        U.toast(`📋 From the paste: ${bc ? 'barcode' : aid ? 'agent ID' : 'mobile'} ${key} — searching`, 'ok');
        try { if (sug && sug.suspend) sug.suspend(); } catch { /* ignore */ }
        run(key);
      });
      // Index / REPORT data aate hi khula dropdown refresh (warna "search ho raha hai…" atka rehta).
      let refreshT = 0;
      pageOffs.push(onIndexReady(() => { clearTimeout(refreshT); refreshT = setTimeout(() => { try { if (sug && sug.refresh && input.isConnected && document.activeElement === input && clean(input.value).length >= 2) sug.refresh(); } catch { /* ignore */ } }, 150); }));
      pageOffs.push(() => clearTimeout(refreshT));
      root.__mspSuggestDestroy = () => { if (stopTagWatch) { stopTagWatch(); stopTagWatch = null; } try { if (sug && sug.destroy) sug.destroy(); else if (sug && sug.close) sug.close(); } catch {} };
      // Khaali page par cursor seedha search me; URL me naam ho to focus nahi (warna dropdown report ke upar khul jaata).
      if (!asked) setTimeout(() => { try { input.focus(); } catch { /* ignore */ } }, 60);
    }
    const pageClick = (e) => {
      if (e.target.closest('[data-msp-go]')) { if (input) run(input.value); return; }
      if (e.target.closest('[data-msp-refresh]')) {
        invalidate(); out.innerHTML = U.spinner('Rebuilding the index…');
        buildLight().then(() => { paintState(); paintQuick(); if (current) openGroup(current); else out.innerHTML = '<div class="card"><div class="card-body empty">Index ready ✓ — type a name.</div></div>'; }).catch(() => {});
        return;
      }
      const ch = e.target.closest('[data-msp-ch]');
      if (ch) { chFilter = ch.dataset.mspCh || ''; root.querySelectorAll('[data-msp-ch]').forEach((b) => b.classList.toggle('on', b === ch)); paintQuick(); if (input && clean(input.value).length >= 2) run(input.value, { open: false }); return; }
      const nm = e.target.closest('[data-msp-name]');
      if (nm) {
        const nmKey = normName(nm.dataset.mspName);
        const candidates = lightPeople()
          .filter((x) => normName(x.name) === nmKey && (!chFilter || chOfP(x) === chFilter))
          .sort((a, b) => (chOfP(a) === chFilter ? -1 : 1) || (isTlP(b) ? 1 : 0) - (isTlP(a) ? 1 : 0));
        const idPick = nm.dataset.mspPerson ? candidates.find((x) => `${x.kind}|${normId(x.sub || x.id || '')}` === nm.dataset.mspPerson) : null;
        const p = idPick || candidates[0];
        if (p) {
          try { if (U.destroyAllSuggestions) U.destroyAllSuggestions(); } catch {}
          if (input) input.value = p.name;
          const sr = SR();
          const gp = sr ? sr.groupPeople([p])[0] : fallbackGroup(p);
          openGroup(gp, chFilter || undefined);
        }
        return;
      }
      const channelBtn = e.target.closest('[data-msp-channel]');
      if (channelBtn && current) {
        const choice = channelBtn.dataset.mspChannel || 'both';
        openGroup(current, choice);
        return;
      }
      const gb = e.target.closest('[data-msp-g]');
      if (gb) { const gp = groups[Number(gb.dataset.mspG)]; if (gp) openGroup(gp); return; }
      const again = e.target.closest('[data-ms-again]');
      if (again) { const query = again.dataset.msAgain || ''; if (input) input.value = query; run(query); return; }
      const tlOpen = e.target.closest('[data-ms-open-tl]');
      if (tlOpen && FF.app && FF.app.navigate) { FF.app.navigate('masterSearch', { q: tlOpen.dataset.msTlName || '', id: tlOpen.dataset.msTlId || '', ch: tlOpen.dataset.msTlCh || '' }); return; }
      const rmB = e.target.closest('[data-rem-open]');
      if (rmB) { let info = null; try { info = JSON.parse(rmB.dataset.remOpen); } catch { info = null; } if (info && FF.lazy) Promise.resolve(FF.lazy.need('reminders')).then(() => FF.reminders && FF.reminders.open(info)).catch(() => U.toast('Reminders could not open. Please try again.', 'error')); return; }
      const anB = e.target.closest('[data-an-open]');
      if (anB) { let info = null; try { info = JSON.parse(anB.dataset.anOpen); } catch { info = null; } if (info && FF.lazy) Promise.resolve(FF.lazy.need('agentNotes')).then(() => FF.agentNotes && FF.agentNotes.open(info)).catch(() => U.toast('Notes could not open. Please try again.', 'error')); return; }
      const tags = e.target.closest('[data-ms-tags]');
      if (tags && FF.app && FF.app.navigate) { FF.app.navigate('masterStock', { q: tags.dataset.msTags }); return; }
    };
    root.addEventListener('click', pageClick);
    root.__mspCleanup = () => {
      ++runSeq;
      if (stopTagWatch) { stopTagWatch(); stopTagWatch = null; }
      pageOffs.forEach((off) => off());
      root.removeEventListener('click', pageClick);
    };
    if (asked && wantMerged && state.mergedPick && normName(state.mergedPick.ff.name) === normName(asked)) { const m = state.mergedPick; state.mergedPick = null; runMerged(m); }
    else if (asked) run(asked);
    else { buildLight().then(() => { paintState(); paintQuick(); }).catch(() => {}); }
  }

  // ===== ⬇ v214 — Stock ageing box + Full report (Stock pivot · Issuance pivot · Ageing · tag rows) =====
  const REPORT_CTX = { name: '', prs: {}, cache: new Map() };
  const AGE_BUCKETS = [
    { k: 'a0', label: '0–1 month', min: 0, max: 29, tone: 'ok' },
    { k: 'a1', label: '1–3 months', min: 30, max: 89, tone: 'ok2' },
    { k: 'a3', label: '3–5 months', min: 90, max: 149, tone: 'warn' },
    { k: 'a5', label: '5–6 months', min: 150, max: 179, tone: 'warn2' },
    { k: 'a6', label: '6 months +', min: 180, max: 1e9, tone: 'bad' }
  ];
  const bucketOfAge = (age) => (age === null || age === undefined || age === '' || !Number.isFinite(Number(age)) ? null : AGE_BUCKETS.find((b) => Number(age) >= b.min && Number(age) <= b.max) || null);
  function ageScopeOfPr(pr, isTl, ch) {
    return isTl ? { kind: 'tl', key: pr.name, ch, title: pr.name } : { kind: 'agent', key: pr.id || pr.name, keys: [pr.name, pr.id].filter(Boolean), ch, title: pr.name };
  }
  // ===== 🚚 Last dispatch — Stock-sheet ledger (IDFC Stock Sheet FF / GV Stock Sheet): which date, which classes, how many =====
  const dispByCache = new Map();
  const dispTvc = (cls) => {
    const k = String(cls || '').toUpperCase().replace(/\s+/g, '');
    const g = (FF.config.tvcGroups || []).find((x) => `VC${x.tvc}` === k || (x.cch || []).some((c) => String(c).toUpperCase().replace(/\s+/g, '') === k));
    return g ? (String(g.tvc) === '4' ? 'VC4/20' : `VC${g.tvc}`) : (k || '—');
  };
  // v3.125.72 — class-wise colourful grid (har class ka pakka rang, poori Master Search me same).
  const CLS7 = ['VC4', 'VC20', 'VC5', 'VC6', 'VC7', 'VC12', 'VC16'];
  const TVC6 = ['VC4', 'VC5', 'VC6', 'VC7', 'VC12', 'VC16'];
  const normCls = (v) => String(v || '').toUpperCase().replace(/\s+/g, '');
  function clsKeyOf(raw, keep20) {
    const k = normCls(raw);
    if (k === 'VC20') return keep20 ? 'VC20' : 'VC4';
    if (k === 'VC4') return 'VC4';
    const g = ((FF.config && FF.config.tvcGroups) || []).find((x) => `VC${x.tvc}` === k || (x.cch || []).some((c) => normCls(c) === k));
    if (g) return String(g.tvc) === '4' ? (keep20 && k === 'VC20' ? 'VC20' : 'VC4') : `VC${g.tvc}`;
    return CLS7.includes(k) ? k : 'Other';
  }
  /** list = [{cls, <field>}] → { VC4: n, … } (keep20 = VC20 alag rakho). */
  function clsSums(list, field, keep20) {
    const o = {};
    (Array.isArray(list) ? list : []).forEach((x) => { const n = Math.max(0, Number(x && x[field]) || 0); if (!n) return; const k = clsKeyOf(x.cls, keep20); o[k] = (o[k] || 0) + n; });
    return o;
  }
  /** v3.125.628 — When the report only has a lump "Commercial" (VC20 + VC5+ …), split it into TVC classes using the agent's real tag rows (Master). */
  function clsSumsFor(pr, field, ym) {
    const map = clsSums(pr && pr.classes, field, true);
    if (!(Number(map.Other) > 0) || !ym || !pr) return map;
    let rows = null;
    try { rows = FF.gv && FF.gv.get ? FF.gv.get('master') : null; if (rows && !Array.isArray(rows)) rows = rows.rows; } catch { rows = null; }
    if (!Array.isArray(rows) || !rows.length) return map;
    const ids = new Set([pr.id, pr.name].filter(Boolean).map((v) => String(v).trim().toUpperCase()));
    const cnt = {};
    rows.forEach((r) => {
      if (r.ym !== ym) return;
      if (!(ids.has(String(r.agentId || '').trim().toUpperCase()) || ids.has(String(r.gvUniqueId || '').trim().toUpperCase()) || ids.has(String(r.agentName || '').trim().toUpperCase()))) return;
      const k = clsKeyOf(r.cls, true);
      if (k !== 'VC4' && k !== 'Other') cnt[k] = (cnt[k] || 0) + 1;
    });
    const sum = Object.values(cnt).reduce((a, b) => a + b, 0);
    if (!sum) return map;
    const out = { ...map };
    Object.keys(cnt).forEach((k) => { out[k] = (out[k] || 0) + cnt[k]; });
    out.Other = Math.max(0, map.Other - sum);
    if (!out.Other) delete out.Other;
    return out;
  }
  // v3.125.201 — Issued/Last month cards: VC4 · VC20 · VC5+ ka highlighted count (VC5+ = VC5…VC16)
  function vc3Strip(map) {
    map = map || {};
    const n = (k) => Math.max(0, Number(map[k]) || 0);
    const v4 = n('VC4'), v20 = n('VC20');
    const v5p = Object.keys(map).reduce((a, k) => (k === 'VC4' || k === 'VC20' ? a : a + n(k)), 0);
    return `<div class="msp-vc3"><span class="a"><small>VC4</small><b>${U.fmt(v4)}</b></span><span class="b"><small>VC20</small><b>${U.fmt(v20)}</b></span><span class="c"><small>VC5+</small><b>${U.fmt(v5p)}</b></span></div>`;
  }
  // 🎨 v3.125.700 — NPCI-coloured class tiles (VC4 / VC20 / VC5+) that expand on click, + Replacement and Chassis rows
  const RC_SUBS = ['VC5', 'VC6', 'VC7', 'VC12', 'VC16'];
  const RC_GRP = (k) => (k === 'VC4' ? 'VC4' : k === 'VC20' ? 'VC20' : 'VC5+');
  /** Person's tag rows (FF: EIR daily · GV: issuance rows) → { cls, n, ym, key, rep, cha } */
  function rcRowsFor(pr, ch, isTl) {
    const pid = normId(pr && (pr.id || pr.sub) || ''), pn = normName(pr && pr.name);
    const out = [];
    const isRep = (r) => String(r.type || '').toUpperCase() === 'REPLACEMENT' || /replacement/i.test(String(r.status || ''));
    const isCha = (r) => /chassis/i.test(`${r.vrnType || ''} ${r.tagType || ''} ${(r.vrn && FF.config && FF.config.vrnStatus) ? FF.config.vrnStatus(r.vrn) : ''}`);
    try {
      if (ch === 'gv') {
        ((FF.gv && FF.gv.issuanceRows && FF.gv.issuanceRows()) || []).forEach((r) => {
          const hit = isTl ? ((pid && (normId(r.tlId) === pid || normId(r.gvTlId) === pid || normId(r.agentId) === pid)) || (!pid && normName(r.tlName) === pn))
            : (pid ? normId(r.agentId) === pid : normName(r.agentName) === pn);
          if (hit) out.push({ cls: clsKeyOf(r.cls || r.group, true), n: Number(r.n) || 1, ym: r.ym, key: String(r.key || (r.date ? U.dateKey(r.date) : '')), rep: isRep(r), cha: isCha(r) });
        });
      } else {
        ((FF.store && FF.store.get && FF.store.get('daily')) || []).forEach((r) => {
          if (r.channel === 'GV Partner') return;
          const hit = isTl ? (normName(r.tlName) === pn || (/^(APS|NA|-|)$/i.test(String(r.tlName || '').trim()) && normName(r.agentName || r.name) === pn)) : (normName(r.agentName) === pn || (pid && normId(r.agentId) === pid));
          if (hit) out.push({ cls: clsKeyOf(r.cls || r.group, true), n: Number(r.n) || 0, ym: r.ym, key: String(r.key || ''), rep: isRep(r), cha: isCha(r) });
        });
      }
    } catch { /* optional data */ }
    return out;
  }
  /** rows → { rep: {cls:n}, cha: {cls:n} } for one month (ym) or one day (key); scale > 0 = projected (expected box) */
  function rcSums(rows, filt, scale) {
    const rep = {}, cha = {};
    (rows || []).forEach((r) => {
      if (filt.ym && r.ym !== filt.ym) return;
      if (filt.key && r.key !== filt.key) return;
      if (r.rep) rep[r.cls] = (rep[r.cls] || 0) + r.n;
      if (r.cha) cha[r.cls] = (cha[r.cls] || 0) + r.n;
    });
    if (scale && scale > 0) [rep, cha].forEach((o) => Object.keys(o).forEach((k) => { o[k] = Math.round(o[k] * scale); }));
    return { rep, cha };
  }
  let RC_SEQ = 0;
  /** The approved box body: 3 NPCI tiles (click = class detail: Issued · Replacement · Chassis), then Replacement and Chassis rows. */
  /** TVC label → every class code that belongs to it (cch), for the drill-down cls= filter */
  function rcClsList(k) {
    if (k === 'VC20') return ['VC20'];
    const g = ((FF.config && FF.config.tvcGroups) || []).find((x) => `VC${x.tvc}` === k);
    const set = new Set([k, ...((g && g.cch) || []).map((c) => normCls(c)).filter((c) => c && c !== 'VC20')]);
    return [...set];
  }
  function rcBlock(map, rc, base) {
    map = map || {}; rc = rc || { rep: {}, cha: {} };
    const kpi = (cls, f) => (base ? ` data-kpi="${esc(`${base}${cls && cls.length ? `&cls=${encodeURIComponent(cls.join(','))}` : ''}${f ? `&f=${f}` : ''}`)}" role="button" tabindex="0"` : '');
    const grpCls = (grp) => (grp === 'VC5+' ? [...RC_SUBS, ...Object.keys(map).filter((k) => RC_GRP(k) === 'VC5+' && !RC_SUBS.includes(k) && k !== 'Other')].flatMap(rcClsList) : rcClsList(grp));
    const n = (o, k) => Math.max(0, Number(o && o[k]) || 0);
    const g = (o, grp) => (grp === 'VC5+' ? Object.keys(o || {}).reduce((a, k) => (RC_GRP(k) === 'VC5+' ? a + n(o, k) : a), 0) : n(o, grp));
    const tot = (o) => Object.keys(o || {}).reduce((a, k) => a + n(o, k), 0);
    const id = `rc${++RC_SEQ}`;
    const detail = (grp) => {
      const ks = grp === 'VC5+' ? [...RC_SUBS, ...Object.keys(map).filter((k) => RC_GRP(k) === 'VC5+' && !RC_SUBS.includes(k) && k !== 'Other'), ...(n(map, 'Other') || n(rc.rep, 'Other') || n(rc.cha, 'Other') ? ['Other'] : [])] : [grp];
      const has = ks.filter((k) => n(map, k) || n(rc.rep, k) || n(rc.cha, k));   // v3.125.1111: only the classes that were issued, no rows of zeros
      if (!has.length) return `<div class="rc-ex" data-rc-panel="${grp}" hidden><p class="rc-none">No ${esc(grp)} tags in this period</p></div>`;
      return `<div class="rc-ex" data-rc-panel="${grp}" hidden><div class="rc-open"${kpi(grpCls(grp), '')}>Open all ${esc(grp)} rows ↗</div><table><thead><tr><th>Class</th><th>Issued</th><th>Replacement</th><th>Chassis</th></tr></thead><tbody>${has.map((k) => { const a = n(map, k), r = n(rc.rep, k), c = n(rc.cha, k); const cl = k === 'Other' ? null : rcClsList(k);
        return `<tr><td${kpi(cl, '')} title="Open all ${esc(k)} rows"><span class="rc-chip" data-vc="${k.toLowerCase()}">${esc(k)}</span> <span class="rc-go">↗</span></td><td${kpi(cl, '')} title="Open ${esc(k)} issued rows">${U.fmt(a)}</td><td${kpi(cl, 'repl')} title="Open ${esc(k)} replacement rows">${U.fmt(r)}</td><td${kpi(cl, 'chassis')} title="Open ${esc(k)} chassis rows">${U.fmt(c)}</td></tr>`; }).join('')}</tbody></table></div>`;
    };
    const row = (lab, icon, o, cls, f) => `<div class="rc-lab">${icon} ${lab}</div><div class="rc-row">${['VC4', 'VC20', 'VC5+'].map((k) => `<span class="rc-s" data-g="${k === 'VC5+' ? 'v5' : k.toLowerCase()}"${kpi(grpCls(k), f)} title="Open ${k} ${lab.toLowerCase()} rows"><small>${k}</small><b>${U.fmt(g(o, k))}</b></span>`).join('')}<span class="rc-s rc-t ${cls}"${kpi(null, f)} title="Open all ${lab.toLowerCase()} rows"><small>Total</small><b>${U.fmt(tot(o))}</b></span></div>`;
    return `<div class="rc" id="${id}"><div class="rc-tiles">${['VC4', 'VC20', 'VC5+'].map((k) => `<button type="button" class="rc-tile" data-g="${k === 'VC5+' ? 'v5' : k.toLowerCase()}" data-rc-k="${k}" aria-expanded="false" title="Show ${k} class detail"><small>${k} <span class="rc-car">▾</span></small><b>${U.fmt(g(map, k))}</b></button>`).join('')}</div>${['VC4', 'VC20', 'VC5+'].map(detail).join('')}${row('Replacement', '🔁', rc.rep, 'rep', 'repl')}${row('Chassis', '🚚', rc.cha, 'cha', 'chassis')}${base ? '<div class="rc-hint">Tap a class to see its detail · tap any number to open its rows</div>' : ''}</div>`;
  }
  // one delegated click handler for every rc block on the page
  if (typeof document !== 'undefined' && !window.__rcBound) {
    window.__rcBound = true;
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('.rc-tile'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      const box = b.closest('.rc'); if (!box) return;
      const k = b.dataset.rcK, open = b.getAttribute('aria-expanded') !== 'true';
      box.querySelectorAll('.rc-tile').forEach((x) => x.setAttribute('aria-expanded', 'false'));
      box.querySelectorAll('[data-rc-panel]').forEach((p) => { p.hidden = true; });
      if (open) { b.setAttribute('aria-expanded', 'true'); const p = box.querySelector(`[data-rc-panel="${CSS.escape(k)}"]`); if (p) p.hidden = false; }
    }, true);
  }
  /* 🧩 v3.125.716 — TL summary: small clickable segment tiles inside the 📦 Stock and 🧑‍💼 Agents boxes.
     Stock: inactive-agents stock / active-agents stock, class-wise (VC4 · VC5 · VC6 · VC7 · VC12 · Total).
     Agents: Active MTD · Inactive this month · Inactive 2 months · Inactive 3+ months · Stock holders · No stock · All no MTD.
     Every number opens the agent list (with stock + issuance); stock ones also download the tag-level stock rows. */
  const SEG = new Map(); let segSeq = 0;
  const SEG_CLS = ['VC4', 'VC5', 'VC6', 'VC7', 'VC12'];
  const segClsOf = (k) => { const t = String(k || '').toUpperCase().replace(/\s+/g, ''); return /^\d+$/.test(t) ? `VC${t}` : t; };
  function teamSegments(pr, ch, m, tt) {
    // v3.125.719 — the TL is counted too (own issuance + own stock): an active TL is "Active", its own stock is in the stock rows
    const team = (Array.isArray(pr.agents) ? pr.agents : []).filter((a) => a && !a.isSelf);
    const self = pr.selfAgent || null;
    if (self) team.unshift({ ...self, isTl: true });
    else if (Number(pr.totals && pr.totals.curTotal) >= 0 && pr.tlStock && pr.tlStock.own) team.unshift({ name: pr.name, id: pr.id, isTl: true, cur: 0, last: 0, classStock: {}, stockTotal: Number(pr.tlStock.own.total) || 0 });
    const nId = (v) => String(v || '').trim().toUpperCase().replace(/^0+/, '');
    const nNm = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
    // last month with issuance, per agent (from the month-wise issuance the page already has)
    const lastYm = new Map();
    const note = (id, nm, ym, n) => { if (!ym || !(Number(n) > 0)) return; for (const k of [id ? `#${nId(id)}` : '', nm ? `n:${nNm(nm)}` : ''].filter(Boolean)) { if (!lastYm.has(k) || lastYm.get(k) < ym) lastYm.set(k, ym); } };
    try {
      if (ch === 'gv') ((FF.gv && FF.gv.issuanceRows && FF.gv.issuanceRows()) || []).forEach((r) => note(r.agentId, r.agentName, r.ym, r.n == null ? 1 : r.n));
      else ((FF.store && FF.store.get && FF.store.get('agentClass')) || []).forEach((r) => { if (r.channel !== 'GV Partner') note(r.agentId, r.name, r.ym, r.n); });
    } catch { /* optional */ }
    const cur = m.cur || U.reportYm(), last = m.last || U.prevMonthKey(cur), last2 = U.prevMonthKey(last);
    const lastOf = (a) => { const x = (a.id && lastYm.get(`#${nId(a.id)}`)) || lastYm.get(`n:${nNm(a.name)}`) || ''; if (x || !FF.life) return x; const M = FF.life.monthsOf(ch, { id: a.id, name: a.name, tl: false }); return M[M.length - 1] || ''; };   // v3.125.1128 — older saved months too
    const N = (v) => Number(v) || 0;
    const N0 = (v) => Number(v) || 0;
    const tlRow = team.find((a) => a.isTl);
    if (tlRow) {
      const agentsCur = team.filter((a) => !a.isTl).reduce((t, a) => t + N0(a.cur), 0), agentsLast = team.filter((a) => !a.isTl).reduce((t, a) => t + N0(a.last), 0);
      // TL's own issuance = the TL total shown on the page (TL + agents) minus what the agents issued
      const T = tt || pr.totals || {}, tCur = N0(T.curTotal), tLast = N0(T.lastTotal);
      if (!N0(tlRow.cur) && tCur > agentsCur) tlRow.cur = tCur - agentsCur;
      if (!N0(tlRow.last) && tLast > agentsLast) tlRow.last = tLast - agentsLast;
    }
    const rows = team.map((a) => {
      const cs = {}; let tot = 0;
      Object.entries(a.classStock || {}).forEach(([k, v]) => { const c = segClsOf(k), n = N(v); if (!n) return; cs[c] = (cs[c] || 0) + n; tot += n; });
      const stockTotal = N(a.stockTotal) || tot;
      const ly = N(a.cur) > 0 ? cur : N(a.last) > 0 ? last : lastOf(a);
      return { a, cs, stockTotal, cur: N(a.cur), last: N(a.last), ly };
    });
    const g = {
      active: rows.filter((r) => r.cur > 0),
      inMonth: rows.filter((r) => !r.cur && r.last > 0),
      in2: rows.filter((r) => !r.cur && !r.last && r.ly === last2),
      in3: rows.filter((r) => !r.cur && !r.last && r.ly !== last2),
      holders: rows.filter((r) => r.stockTotal > 0),
      noStock: rows.filter((r) => !r.stockTotal),
      noMtd: rows.filter((r) => !r.cur)
    };
    const token = `s${++segSeq}`;
    SEG.set(token, { ch, tl: pr.name, tlId: pr.id || '', stockTlId: pr.stockTlId || pr.id || '', g, months: { cur, last, last2 } });
    if (SEG.size > 40) SEG.delete(SEG.keys().next().value);
    return { token, g };
  }
  const segStock = (list) => { const o = { total: 0 }; SEG_CLS.forEach((c) => { o[c] = 0; }); list.forEach((r) => { o.total += r.stockTotal; SEG_CLS.forEach((c) => { o[c] += r.cs[c] || 0; }); }); return o; };
  function segStockHtml(seg) {
    const line = (key, icon, label) => {
      const list = seg.g[key], st = segStock(list);
      return `<div class="msp-seg-st"><button type="button" class="msp-seg-h" data-mseg="${seg.token}|${key}|stock" title="Agents + their stock · tag download">${icon} ${label} <b>${U.fmt(list.length)}</b> agents · <b>${U.fmt(st.total)}</b> tags</button><div class="msp-seg-cls">${SEG_CLS.map((c) => `<button type="button" class="msp-seg-c" data-vc="${c.toLowerCase()}" data-mseg="${seg.token}|${key}|stock|${c}" title="${label} · ${c} stock"><small>${c}</small><b>${U.fmt(st[c])}</b></button>`).join('')}<button type="button" class="msp-seg-c tot" data-mseg="${seg.token}|${key}|stock" title="${label} · all stock"><small>Total</small><b>${U.fmt(st.total)}</b></button></div></div>`;
    };
    return `<div class="msp-seg">${line('noMtd', '😴', 'Inactive agents')}${line('active', '🟢', 'Active agents')}</div>`;
  }
  const SEG_LABEL = { active: '🟢 Active MTD', inMonth: '🟠 Inactive this month', in2: '🔴 Inactive 2 months', in3: '⚫ Inactive 3+ months', holders: '📦 Stock holders', noStock: '🚫 No stock', noMtd: '⚪ All no MTD' };
  const SEG_SHORT = { active: '🟢 Active MTD', inMonth: '🟠 Inactive 1M', in2: '🔴 Inactive 2M', in3: '⚫ Inactive 3M+', holders: '📦 Stock', noStock: '🚫 No stock', noMtd: '⚪ No MTD' };
  function segAgentsHtml(seg) {
    return `<div class="msp-seg msp-seg-ag">${Object.keys(SEG_LABEL).map((k) => `<button type="button" class="msp-seg-a k-${k}" data-mseg="${seg.token}|${k}" title="${SEG_LABEL[k].replace(/^\S+\s/, '')} · click = agent list"><small>${SEG_SHORT[k]}</small><b>${U.fmt(seg.g[k].length)}</b></button>`).join('')}</div>`;
  }
  async function openSeg(token, key, mode, cls) {
    const seg = SEG.get(token); if (!seg || !FF.app || !FF.app.openDrawer) return;
    let list = seg.g[key] || [];
    if (mode === 'stock') list = list.filter((r) => r.stockTotal > 0 && (!cls || (r.cs[cls] || 0) > 0));
    const label = (mode === 'stock' ? { noMtd: '😴 Inactive agents', active: '🟢 Active agents' }[key] || SEG_LABEL[key] : SEG_LABEL[key]) + (mode === 'stock' ? ` · stock${cls ? ` ${cls}` : ''}` : '');
    const ymL = (ym) => { try { return ym ? U.labelYM(ym, true) : '—'; } catch { return ym || '—'; } };
    const head = ['Agent', 'Agent ID', `MTD ${ymL(seg.months.cur)}`, `Last month ${ymL(seg.months.last)}`, 'Last active month', ...SEG_CLS, 'Other', 'Stock total'];
    const data = list.slice().sort((a, b) => (b.a.isTl ? 1 : 0) - (a.a.isTl ? 1 : 0) || b.stockTotal - a.stockTotal || b.cur - a.cur).map((r) => { const known = SEG_CLS.reduce((t, c) => t + (r.cs[c] || 0), 0); return [r.a.isTl ? `${r.a.name} (TL)` : r.a.name, r.a.id || '', r.cur, r.last, r.ly || '', ...SEG_CLS.map((c) => r.cs[c] || 0), Math.max(0, r.stockTotal - known), r.stockTotal]; });
    const st = segStock(list);
    const chips = `<div class="msp-seg-sum">${SEG_CLS.map((c) => `<span class="badge-vc ${c.toLowerCase()}">${c} ${U.fmt(st[c])}</span>`).join(' ')} <b>Total ${U.fmt(st.total)}</b> · ${U.fmt(list.length)} agents</div>`;
    const table = data.length ? `<div class="table-wrap"><table class="table"><thead><tr>${head.map((h, i) => `<th${i >= 2 && i !== 4 ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${data.map((r) => `<tr>${r.map((v, i) => `<td${i >= 2 && i !== 4 ? ' class="num"' : ''}>${i >= 2 && i !== 4 ? U.fmt(v) : esc(i === 4 ? ymL(v) : v)}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr class="row-total"><td colspan="2"><b>Total</b></td><td class="num"><b>${U.fmt(list.reduce((t, r) => t + r.cur, 0))}</b></td><td class="num"><b>${U.fmt(list.reduce((t, r) => t + r.last, 0))}</b></td><td></td>${SEG_CLS.map((c) => `<td class="num"><b>${U.fmt(st[c])}</b></td>`).join('')}<td class="num"><b>${U.fmt(Math.max(0, st.total - SEG_CLS.reduce((t, c) => t + st[c], 0)))}</b></td><td class="num"><b>${U.fmt(st.total)}</b></td></tr></tfoot></table></div>` : '<div class="empty">No agents in this group</div>';
    const btns = `<div class="msp-seg-btns"><button type="button" class="btn small" data-seg-csv="1">⬇ Agent list CSV</button>${mode === 'stock' || key === 'holders' ? `<button type="button" class="btn small primary" data-seg-tags="1">⬇ Tag-level stock CSV${cls ? ` (${cls})` : ''}</button>` : ''}<span class="dim small" data-seg-msg></span></div>`;
    const fname = (x) => `${U.slug(seg.tl || 'tl')}-${U.slug(label.replace(/^\W+/, ''))}-${x}-${U.stamp()}.csv`;
    FF.app.openDrawer({ kicker: `${seg.ch === 'gv' ? 'GV Partner' : 'First Forward'} · TL ${esc(seg.tl)}`, title: label, sub: `${U.fmt(list.length)} incl. the TL (own issuance + own stock)`, body: `${chips}${btns}${table}`, wide: true, age: false });
    const lastOf = (sel) => { const all = document.querySelectorAll(sel); return all.length ? all[all.length - 1] : null; };
    const csvBtn = lastOf('[data-seg-csv]'), root = (csvBtn && csvBtn.closest('.msp-seg-btns')) || document; if (csvBtn) csvBtn.onclick = () => U.downloadCsv(fname('agents'), head, data.map((r) => r.map((v, i) => (i === 4 ? ymL(v) : v))));
    const tagBtn = lastOf('[data-seg-tags]');
    if (tagBtn) tagBtn.onclick = async () => {
      const msg = root.querySelector('[data-seg-msg]'); tagBtn.disabled = true; if (msg) msg.textContent = 'Loading tag rows…';
      try {
        const kind = seg.ch === 'gv' ? 'gv-stock' : 'ff-stock';
        const got = await FF.kpiDetail.stockRows(kind, { src: seg.ch, scope: 'stock', tl: seg.tl, tlName: seg.tl, tlId: seg.ch === 'gv' ? seg.stockTlId : '' });
        if (!got || !Array.isArray(got.rows)) throw new Error('No stock rows');
        const h = got.header.map((x) => String(x || ''));
        const iId = h.findIndex((x) => /agent[_ ]?id/i.test(x)), iNm = h.findIndex((x) => /agent[_ ]?name|^agent$/i.test(x)), iCls = h.findIndex((x) => /class/i.test(x));
        const ids = new Set(list.map((r) => String(r.a.id || '').trim().toUpperCase()).filter(Boolean)), names = new Set(list.map((r) => String(r.a.name || '').trim().toLowerCase()));
        const tlIn = list.some((r) => r.a.isTl), iTlId = h.findIndex((x) => /supervisor[_ ]?id|tl[_ ]?id/i.test(x));
        const rows = got.rows.filter((row) => {
          const id = iId >= 0 ? String(row[iId] || '').trim().toUpperCase() : '', nm = iNm >= 0 ? String(row[iNm] || '').trim().toLowerCase() : '';
          if (!((id && ids.has(id)) || (nm && names.has(nm)))) return false;
          if (!tlIn && iTlId >= 0 && id && String(row[iTlId] || '').trim().toUpperCase() === id) return false;
          return !cls || iCls < 0 || segClsOf(row[iCls]) === cls;
        });
        U.downloadCsv(fname('tags'), h, rows);
        if (msg) msg.textContent = `${U.fmt(rows.length)} tag rows downloaded`;
      } catch (err) { if (msg) msg.textContent = `Could not load the tag rows: ${String(err && err.message || err).slice(0, 80)}`; }
      finally { tagBtn.disabled = false; }
    };
  }
  if (typeof document !== 'undefined' && !window.__msegBound) {
    window.__msegBound = true;
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('[data-mseg]'); if (!b) return;
      e.preventDefault(); e.stopPropagation();
      const [token, key, mode, cls] = String(b.dataset.mseg || '').split('|');
      openSeg(token, key, mode || '', cls || '').catch((err) => console.warn('segment', err));
    }, true);
  }
  const clsKnown = (map, keys) => keys.some((k) => Number(map && map[k]) > 0);
  function clsGrid(map, keys, force) {
    if (!force && (!map || !clsKnown(map, keys))) return '';
    map = map || {};
    const items = keys.map((k) => [k, Number(map[k]) || 0]);
    if (Number(map.Other) > 0) items.push(['Other', Number(map.Other)]);
    return `<div class="cg cg-n${items.length}">${items.map(([k, n]) => `<span class="cg-c cg-${k.toLowerCase()}${n ? '' : ' z'}"><i>${esc(k)}</i><b>${U.fmt(n)}</b></span>`).join('')}</div>`;
  }
  /** Class grid; data na ho to: total > 0 → old mix (fallback), total 0 → saari classes 0 (same layout). */
  const clsOr = (map, keys, total, fallback) => clsGrid(map, keys) || (Number(total) > 0 ? fallback : clsGrid({}, keys, true));
  function tlClsRows(ts) {
    const rows = ts && ts.classRows;
    const map = clsSums((rows || []).map((r) => ({ cls: r.cls, n: r.n })), 'n', false);
    const g = clsGrid(map, TVC6);
    if (g) return g;
    return ts && (ts.vc4 || ts.comm) ? clsGrid({ VC4: ts.vc4 || 0, Other: ts.comm || 0 }, ['VC4']) : '';
  }
  /** v3.125.1104 — the TL's own full profile for an agent card, so its issuance is the same number as on the TL's page. */
  const tlProfOf = new WeakMap();
  function tlProfileFor(pr, ch) {
    if (!pr || pr.direct || !pr.tl || !pr.tl.name) return null;
    if (tlProfOf.has(pr)) return tlProfOf.get(pr);
    let tl = null;
    try {
      const who = { kind: `${ch}-tl`, name: pr.tl.name, sub: pr.tl.id || '', tlSet: new Set(), classMap: new Map(), bars: new Set() };
      tl = MP().buildNow(who);
      if (!tl || tl.found === false || !tl.totals) tl = null;
    } catch { tl = null; }
    tlProfOf.set(pr, tl);
    return tl;
  }
  /** "Issued under the TL": total and class-wise, whole team, under the stock in the same box. */
  function tlIssuedHtml(pr, ch, ymLabel) {
    const tl = tlProfileFor(pr, ch); if (!tl) return '';
    const m = tl.months || pr.months || {}, t = tl.totals || {}, total = Number(t.curTotal) || 0;
    const sums = clsSumsFor(tl, 'cur', m.cur), v20 = Number(sums.VC20) || 0, map = { ...sums, VC4: (Number(sums.VC4) || 0) + v20 }; delete map.VC20;
    const grid = clsOr(map, TVC6, total, clsGrid({ VC4: Number(t.curVc4) || 0, Other: Number(t.curComm) || 0 }, ['VC4'], true));
    const spec = `src=${ch}&scope=mtd${m.cur ? `&ym=${encodeURIComponent(m.cur)}` : ''}&tl=${encodeURIComponent(tl.name || pr.tl.name)}${ch === 'gv' && (tl.id || pr.tl.id) ? `&tlId=${encodeURIComponent(tl.id || pr.tl.id)}` : ''}`;
    return `<span class="tlx" data-kpi="${esc(spec)}" role="button" tabindex="0" title="Whole team, TL and agents. Tap to open the TL's issuance details"><span class="tlx-h"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11V4a1 1 0 0 1 1-1h7l10 10-8 8z"/><path d="M7.5 7.5h.01"/></svg><span>Issued under the TL</span><span class="tlx-m">${esc(m.cur ? ymLabel(m.cur).replace(/^([A-Za-z]{3})[a-z]*/, '$1') : 'This month')}</span></span><span class="tlx-n">${U.fmt(total)}</span>${grid}<span class="msp-mini-tail">${v20 ? `VC4 incl. VC20 ${U.fmt(v20)}` : 'whole team'} · last month ${U.fmt(t.lastTotal || 0)}</span></span>`;
  }
  const dispClsNum = (c) => { const m = /\d+/.exec(String(c)); return m ? Number(m[0]) : 999; };
  const dispSplit = (clsMap) => {
    const m = new Map();
    Object.entries(clsMap || {}).forEach(([c, n]) => { const l = dispTvc(c); m.set(l, (m.get(l) || 0) + (Number(n) || 0)); });
    return [...m.entries()].filter(([, n]) => n > 0).sort((a, b) => dispClsNum(a[0]) - dispClsNum(b[0]));
  };
  const dispDate = (k) => { try { return U.labelDateKey ? U.labelDateKey(k) : k; } catch { return k; } };
  const dispAgo = (k) => {
    try { if (!/^\d{4}-\d{2}-\d{2}/.test(String(k || ''))) return 'no date in the sheet'; const d = U.fromDateKey(k), n = Math.round((new Date().setHours(0, 0, 0, 0) - d.getTime()) / 864e5); return !Number.isFinite(n) ? '' : n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; } catch { return ''; }
  };
  function dispSpecOf(pr, isTl, ch) {
    const names = [pr.name], ids = [...new Set([pr.id, pr.sub, ...(isTl && pr.tlIds ? [...pr.tlIds] : [])].map((x) => String(x || '').trim()).filter((x) => x.length >= 3))].slice(0, 6);
    return { ch, names, ids, title: pr.name, isTl: !!isTl };
  }
  // 💰 v3.125.230 — payout box placeholder; payslip.js (on demand) isse bharta hai.
  /** 🗒️ v3.125.1101 — Notes & decisions button (admin), highlighted so it is easy to find */
  function anBtn(info) {
    if (!(FF.auth && FF.auth.isAdmin && FF.auth.isAdmin())) return '';
    return `<button type="button" class="btn small an-open" data-an-open="${esc(JSON.stringify(info))}" title="Write a Hold, Increment, Rate change or other note · saved to the sheet"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h12l4 4v12H4z"/><path d="M8 10h8M8 14h8M8 18h5"/></svg>Notes &amp; decisions</button><button type="button" class="btn small" data-rem-open="${esc(JSON.stringify(info))}" title="Set a reminder for this profile"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M5 3L2.5 5.5M19 3l2.5 2.5"/></svg>Remind me</button>`;
  }
  function payCanSee() { try { return FF.auth.isAdmin() || FF.auth.can('payout'); } catch { return false; } }
  function payBoxHtml(pr, isTl, ch, cmIn) {
    if (ch === 'gv' || !payCanSee()) return '';
    const ids = [pr.id, pr.sub, ...(pr.ids ? [...pr.ids] : []), ...(pr.alias ? [...pr.alias] : []), ...(pr.tlIds ? [...pr.tlIds] : [])]
      .map((x) => String(x || '').trim()).filter((x) => x && !/^APS\d/i.test(x) && x.length >= 3);
    // 📈 chalu months ka class-wise data (payslip growth ke liye): MTD, the whole of last month, site ki MTD same-days growth
    let cm = null;
    try {
      if (cmIn && cmIn.ym) {
        const v3 = (mp) => { mp = mp || {}; const n = (k) => Math.max(0, Number(mp[k]) || 0); const vc4 = n('VC4'), vc20 = n('VC20'); const rest = Object.keys(mp).reduce((a, k) => (k === 'VC4' || k === 'VC20' ? a : a + n(k)), 0); return { vc4, vc20, rest, total: vc4 + vc20 + rest }; };
        const fin = (x) => (x === null || x === undefined || !Number.isFinite(Number(x)) ? null : Math.round(Number(x) * 10) / 10);
        cm = { ym: cmIn.ym, last: cmIn.last || '', cur: v3(cmIn.cur), prev: v3(cmIn.prev), elapsed: Number(cmIn.elapsed) || 1, days: Number(cmIn.days) || 30, mtd: fin(cmIn.mtd), exp: fin(cmIn.exp) };
      }
    } catch { cm = null; }
    const sc = { ids: [...new Set(ids)].slice(0, 12), name: pr.name || '', tl: !!isTl, cm };
    return `<div class="mp-kpi msp-kpi k12 msp-pay-box" data-msp-pay-box="${esc(JSON.stringify(sc))}"><small>💰 IDFC payout · last 6 months</small><div class="ps-body"><span class="dim small">Loading payout…</span></div></div>`;
  }
  function dispBoxHtml(pr, isTl, ch) {
    const sc = dispSpecOf(pr, isTl, ch);
    return `<div class="mp-kpi msp-kpi k12 msp-disp-box kpi-clickable" data-msp-disp-box="${esc(JSON.stringify(sc))}" role="button" tabindex="0" title="Click for all recent dispatches"><small>🚚 Last dispatch</small><b class="msp-disp-main">…</b><em class="msp-disp-sub">${esc(ch === 'gv' ? 'GV Stock Sheet' : 'IDFC Stock Sheet')} · searching…</em></div>`;
  }
  function dsBySaved(sc) { try { const o = JSON.parse(localStorage.getItem(DS_BY_KEY()) || 'null'); const e = o && o.m && o.m[JSON.stringify(sc)]; return e && e.d && e.d.ok ? e.d : null; } catch { return null; } }
  function dsBySave(sc, d) {
    try {
      const o = JSON.parse(localStorage.getItem(DS_BY_KEY()) || 'null') || { m: {} }; o.m = o.m || {};
      o.m[JSON.stringify(sc)] = { at: Date.now(), d };
      const ks = Object.keys(o.m).sort((x, y) => o.m[x].at - o.m[y].at); while (ks.length > 40) delete o.m[ks.shift()];
      localStorage.setItem(DS_BY_KEY(), JSON.stringify(o));
    } catch { /* optional */ }
  }
  async function dispFetch(sc) {
    const key = JSON.stringify(sc);
    if (!dispByCache.has(key)) {
      const pr = (async () => {
        let data = null;
        for (let i = 0; i < 40; i++) {
          data = await FF.auth.api('/api/dispatch-by', 'POST', { ch: sc.ch, names: sc.names, ids: sc.ids, tl: !!sc.isTl });
          if (!(data && data.pending)) break;
          await new Promise((r) => setTimeout(r, 2500));
        }
        if (!data || !data.ok || data.pending) throw new Error('Dispatch ledger is not ready yet');
        dsBySave(sc, data);
        return data;
      })();
      dispByCache.set(key, pr);
      pr.catch(() => dispByCache.delete(key));
    }
    return dispByCache.get(key);
  }
  // v3.125.70 — last 5 dispatches: date (with year) · total · class-wise pills (VC4 50 · VC5 5) in an aligned grid.
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dispDateY = (k) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(k || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1] || ''} ${m[1]}` : 'Date ?'; };
  const dispClassPairs = (clsMap) => {
    const m = new Map();
    Object.entries(clsMap || {}).forEach(([c, n]) => {
      const k0 = String(c || '').toUpperCase().replace(/\s+/g, ''); const k = !k0 || k0 === '—' || k0 === '-' ? 'N/A' : k0;
      m.set(k, (m.get(k) || 0) + (Number(n) || 0));
    });
    return [...m.entries()].filter(([, n]) => n > 0).sort((a, b) => dispClsNum(a[0]) - dispClsNum(b[0]));
  };
  const dispPills = (cls) => dispClassPairs(cls).map(([c, n]) => `<span class="dsp-pill cg-${c === 'N/A' ? 'other na' : c.toLowerCase()}"><i>${esc(c === 'N/A' ? 'Class ?' : c)}</i><b>${U.fmt(n)}</b></span>`).join('');
  // v3.125.454 — Last dispatch: date → class-wise  Dispatched | Issued | In stock  (compact table; Issued / In stock par click = list + CSV)
  const dispKey = (c) => { const k0 = String(c || '').toUpperCase().replace(/\s+/g, ''); return !k0 || k0 === '—' || k0 === '-' ? 'N/A' : k0; };
  const dtbPill = (c) => `<span class="dsp-pill cg-${c === 'N/A' ? 'other na' : String(c).toLowerCase()}"><i>${esc(c === 'N/A' ? 'Class ?' : c)}</i></span>`;
  function dispTableHtml(list) {
    const rows = list.map((r, i) => {
      const cl = dispClassPairs(r.cls), multi = cl.length > 1, pend = (r.ranges || []).length ? '<span class="dtb-w">⏳</span>' : '<span class="dtb-z">—</span>';
      const span = (cl.length || 1) + (multi ? 1 : 0), g = `${i === 0 ? ' f' : ''}${i % 2 ? ' odd' : ''}`;
      const who = (r.who || []).map((w) => `<span class="dtb-who${w.team ? ' team' : ''}"><b>${esc(w.name || w.id)}</b>${w.id && w.name ? `<i>ID ${esc(w.id)}</i>` : ''}</span>`).join('');
      const dt = `<td class="dt" rowspan="${span}"><b>${esc(dispDateY(r.date))}</b><small>${esc(dispAgo(r.date))}</small>${who}</td>`;
      const cell = (key, kind) => `<td class="n" data-dtb="${i}|${esc(key)}|${kind}">${pend}</td>`;
      const resOf = (c) => { const L = [...new Set((r.ranges || []).filter((x) => !c || dispKey(x.cls) === c).map((x) => String(x.res || '').trim()).filter(Boolean))]; return L.length ? `<span class="dtb-res ${L.every((x) => /^(done|issued|ok|yes)$/i.test(x)) ? 'ok' : 'no'}" title="RESULT in the dispatch sheet">${esc(L.join(' / '))}</span>` : ''; };
      const body = (cl.length ? cl : [['', r.total]]).map(([c, n], j) => `<tr class="g${g}${j === 0 ? ' g0' : ''}">${j === 0 ? dt : ''}<td class="c">${c ? dtbPill(c) : '<span class="dtb-z">—</span>'}${resOf(c)}</td><td class="n d">${U.fmt(n)}</td>${cell(c, 'i')}${cell(c, 's')}</tr>`).join('');
      const tot = multi ? `<tr class="g t${g}"><td class="c">Total</td><td class="n d">${U.fmt(r.total)}</td>${cell('', 'i')}${cell('', 's')}</tr>` : '';
      return body + tot;
    }).join('');
    return `<div class="dtb-wrap"><table class="dtb"><thead><tr><th>Date · sent to</th><th>Class</th><th class="n">Dispatched</th><th class="n">Issued</th><th class="n">In stock</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function dtbSet(box, i, key, kind, v) {
    const td = box.querySelector(`[data-dtb="${i}|${key}|${kind}"]`); if (!td) return false;
    const val = Number(v) || 0, name = kind === 'i' ? 'issued' : 'stock';
    td.innerHTML = `<button type="button" class="dtb-b ${kind === 'i' ? 'iss' : 'stk'}${val ? '' : ' zero'}" data-dsp-open="${i}|${name}|${esc(key)}" title="${kind === 'i' ? 'Already issued' : 'In stock now'} — click = list + CSV">${U.fmt(val)}</button>`;
    return true;
  }
  function dtbFill(box, i, cls, c) {   // cls = {KEY:{issued,stock}} (optional), c = totals {issued, stock}
    let any = false;
    Object.entries(cls || {}).forEach(([k, v]) => { const key = dispKey(k); if (dtbSet(box, i, key, 'i', v.issued)) any = true; dtbSet(box, i, key, 's', v.stock); });
    const hadTot = dtbSet(box, i, '', 'i', c.issued); dtbSet(box, i, '', 's', c.stock);
    if (!any && !hadTot) {   // ek hi class / class pata nahi — pehli row me totals
      const tdI = box.querySelector(`[data-dtb^="${i}|"][data-dtb$="|i"]`), tdS = box.querySelector(`[data-dtb^="${i}|"][data-dtb$="|s"]`);
      if (tdI) { const k = tdI.dataset.dtb.split('|')[1]; dtbSet(box, i, k, 'i', c.issued); dtbSet(box, i, k, 's', c.stock); }
    }
    box.querySelectorAll(`[data-dtb^="${i}|"] .dtb-w`).forEach((w) => { w.parentNode.innerHTML = '<span class="dtb-z">—</span>'; });
  }
  function dispPaint(box, d) {
    const main = box.querySelector('.msp-disp-main'), sub = box.querySelector('.msp-disp-sub');
    if (!main || !sub) return;
    if (d.none) { main.textContent = '—'; sub.textContent = d.reason || 'Dispatch ledger not set'; return; }
    if (!d.last) { main.textContent = 'No dispatch found'; sub.textContent = 'Not in the Stock sheet under this name / ID'; return; }
    const list = (d.recent || []).slice(0, d.tl ? 8 : 5);
    main.innerHTML = `${esc(dispDateY(d.last.date))} <small class="dim">${esc(dispAgo(d.last.date))}</small>${d.tl ? ` <small class="dtb-team">TL and ${U.fmt(d.team || 0)} agents of the team</small>` : ''}`;
    sub.innerHTML = `${dispTableHtml(list)}${d.totalDispatches > list.length ? `<div class="dim small dsp-more">+${U.fmt(d.totalDispatches - list.length)} more · click to see all</div>` : ''}`;
  }
  // v3.125.82 — har dispatch: first–last barcode expand → kitne ISSUED (EIR me) aur kitne abhi STOCK me.
  const dspStCache = new Map();
  async function dspStatusOf(r) {
    const key = `${r.date}|${(r.ranges || []).map((x) => `${x.first}-${x.last}`).join(',')}`;
    let today = U.dateKey ? U.dateKey(new Date()) : new Date().toISOString().slice(0, 10);
    // v3.125.103 — din ki jagah stock data ka version: stock sheet badle tabhi naya check, warna saved result
    try { const v = await Promise.race([FF.data.versions(), new Promise((_, no) => setTimeout(() => no(new Error('t')), 2500))]); if (v && v.v && v.v.stock && !/^0\|/.test(v.v.stock)) today = `s${String(v.v.stock).replace(/[|]/g, '_')}`; } catch { /* din wala key */ }
    const lsKey = `ff_dspst|${today}|v4|${r.ch || ''}|${key}`;
    if (!dspStCache.has(key)) {
      try {
        const hit = localStorage.getItem(lsKey);
        if (hit) { const rows = JSON.parse(hit); if (Array.isArray(rows)) { dspStCache.set(key, Promise.resolve(rows)); return rows; } }
      } catch { /* storage optional */ }
      const job = (async () => {
        let res = null;
        for (let i = 0; i < 20; i++) {
          res = await FF.auth.api('/api/dispatch-status', 'POST', { ch: r.ch || 'ff', ranges: (r.ranges || []).map((x) => ({ first: x.first, last: x.last })) });
          if (!(res && res.pending)) break;
          await new Promise((ok) => setTimeout(ok, 4000));
        }
        if (!res || res.pending) throw new Error('The stock index is being built');
        const rows = (res.rows || []).map((x) => ({ ...x, k: x.status === 'stock' ? 'st' : 'iss' }));
        // v3.125.495 — Tag IDs abhi peeche bhar rahe hain: list turant dikhao, par aaj ke liye save mat karo; 12 s baad dobara lena
        if (res.partial) { setTimeout(() => dspStCache.delete(key), 12e3); return rows; }
        // 💾 din bhar ke liye yaad rakho (roz naya din = naya check). Purane din ki keys hata do.
        try {
          for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('ff_dspst|') && !k.startsWith(`ff_dspst|${today}|`)) localStorage.removeItem(k); }
          localStorage.setItem(lsKey, JSON.stringify(rows.map((x) => ({ barcode: x.barcode, k: x.k, tagId: x.tagId, cls: x.cls, agent: x.agent, agentId: x.agentId, tl: x.tl, date: x.date, time: x.time, vrn: x.vrn, src: x.src, note: x.note, range: x.range }))));
        } catch { /* quota full — sirf memory cache */ }
        return rows;
      })();
      dspStCache.set(key, job); job.catch(() => dspStCache.delete(key));
    }
    return dspStCache.get(key);
  }
  const dspKind = (k) => (k === 'iss' ? 'issued' : (k === 'st' || k === 'bc') ? 'stock' : 'nf');
  async function fillDispStatus(box, d) {
    let sc0 = {}; try { sc0 = JSON.parse(box.dataset.mspDispBox); } catch { /* ignore */ }
    const list = (d.recent || []).slice(0, 5).map((x) => ({ ...x, ch: d.ch || sc0.ch || 'ff' }));
    box.__dspRows = box.__dspRows || {};
    for (let i = 0; i < list.length; i++) {
      if (!box.querySelector(`[data-dtb^="${i}|"]`) || !(list[i].ranges || []).length) continue;
      // v3.125.105 — server ne count saath bhej diya (stock index se, din me ek baar) → turant; list click par hi
      if (list[i].st) {
        box.__dspRows[i] = { lazy: true, r: list[i] };
        dtbFill(box, i, list[i].stCls || null, list[i].st);
        // v3.125.493 — last dispatch ki barcode list peeche se already le lo (server cache + localStorage) → click par instant
        if (i === 0) setTimeout(() => { if (box.isConnected) dspStatusOf(list[0]).then((rows) => { if (box.__dspRows && box.__dspRows[0]) box.__dspRows[0] = { rows, r: list[0] }; }).catch(() => {}); }, 1200);
        continue;
      }
      try {
        const rows = await dspStatusOf(list[i]);
        box.__dspRows[i] = { rows, r: list[i] };
        const c = { issued: 0, stock: 0, nf: 0 }; rows.forEach((x) => { c[dspKind(x.k)]++; });
        if (!box.isConnected) return;
        dtbFill(box, i, null, c);
      } catch (err) { box.querySelectorAll(`[data-dtb^="${i}|"]`).forEach((td) => { td.innerHTML = `<span class="dtb-z" title="${esc(String((err && err.message) || err))}">—</span>`; }); }
    }
  }
  function openDspStatus(box, idx, kind, clsF) {
    const pack = box.__dspRows && box.__dspRows[idx]; if (!pack) return;
    if (pack.lazy) {   // count server se aaya tha — barcode list ab lao
      if (FF.app && FF.app.openDrawer) FF.app.openDrawer({ kicker: 'Dispatch', title: 'Barcode list', body: U.spinner('Fetching barcodes…'), wide: true, loading: true });
      dspStatusOf(pack.r).then((rows) => { box.__dspRows[idx] = { rows, r: pack.r }; openDspStatus(box, idx, kind, clsF); }).catch((err) => { if (FF.app && FF.app.openDrawer) FF.app.openDrawer({ kicker: 'Dispatch', title: 'Barcode list', body: U.errorBox(err), wide: true, replace: true }); });
      return;
    }
    const lab0 = { issued: '✅ Issued', stock: '📦 Stock', nf: '❔ Not found', all: 'All' }[kind] || kind;
    // v3.125.107 — class cell click → sirf us class ki dispatch ranges
    const normC = (c) => (c && c !== '—' ? String(c).toUpperCase() : 'N/A');
    const rangeSet = clsF ? new Set((pack.r.ranges || []).filter((r) => normC(r.cls) === clsF).map((r) => `${r.first} → ${r.last}`)) : null;
    const base = rangeSet ? pack.rows.filter((x) => rangeSet.has(x.range)) : pack.rows;
    const lab = clsF ? `${lab0} · ${clsF === 'N/A' ? 'Class ?' : clsF}` : lab0;
    const rows = kind === 'all' ? base : base.filter((x) => dspKind(x.k) === kind);
    let sc = {}; try { sc = JSON.parse(box.dataset.mspDispBox); } catch { /* ignore */ }
    const head = ['Barcode', 'Status', 'Tag ID', 'Class', 'Agent', 'Agent ID', 'TL', 'Date', 'Time', 'VRN', 'Source', 'Note', 'Dispatch range'];
    const st = (x) => (dspKind(x.k) === 'issued' ? 'Issued' : 'Stock');
    const data = rows.map((x) => [x.barcode, st(x), x.tagId || '', x.cls || '', x.agent || '', x.agentId || '', x.tl || '', x.date || '', x.time || '', x.vrn || '', ({ gv: 'GV Master', eir: 'EIR', pending: 'Pending' })[x.src] || '', x.note || '', x.range || '']);
    const fname = `${sc.title || 'Agent'} - Dispatch ${dispDateY(pack.r.date)} - ${lab.replace(/^\W+\s*/, '')}.csv`;
    const tabs = ['issued', 'stock', 'nf', 'all'].map((k) => `<button type="button" class="btn small${k === kind ? ' primary' : ''}" data-dsp-tab="${idx}|${k}">${{ issued: '✅ Issued', stock: '📦 Stock', nf: '❔ Not found', all: 'All' }[k]} ${U.fmt(k === 'all' ? pack.rows.length : pack.rows.filter((x) => dspKind(x.k) === k).length)}</button>`).join(' ');
    // 🎨 v3.125.374 — colourful table: status badge · class pill · agent+ID · date/time · VRN plate · source (GV Master / EIR / Pending)
    const srcOf = (x) => (x.src === 'gv' ? ['gv', '🟩 GV Master'] : x.src === 'eir' ? ['eir', '🟦 EIR'] : x.src === 'pending' ? ['pend', '⏳ Pending'] : null);
    const dtxt = (k) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(k || '')); return m ? `${Number(m[3])} ${MON[Number(m[2]) - 1] || ''} ${m[1]}` : esc(k || ''); };
    const cnt = { gv: 0, eir: 0, pend: 0, none: 0 };
    rows.forEach((x) => { if (dspKind(x.k) !== 'issued') return; const sv = srcOf(x); if (sv) cnt[sv[0]]++; else cnt.none++; });
    const issuedN = cnt.gv + cnt.eir + cnt.pend + cnt.none;
    const summary = issuedN ? `<div class="dsx-sum"><span class="dsx-chip gv">🟩 GV Master <b>${U.fmt(cnt.gv)}</b></span><span class="dsx-chip eir">🟦 EIR <b>${U.fmt(cnt.eir)}</b></span><span class="dsx-chip pend">⏳ Pending <b>${U.fmt(cnt.pend)}</b></span><span class="dsx-chip none">❔ No data <b>${U.fmt(cnt.none)}</b></span></div>` : '';
    const rowHtml = (x) => {
      const kind = dspKind(x.k), sv = srcOf(x);
      const cl = String(x.cls || '').toUpperCase().replace(/\s+/g, '');
      return `<tr class="dsx-r ${kind}"><td class="mono dsx-bc">${esc(x.barcode)}</td>
        <td><span class="dsp-sb ${kind === 'issued' ? 'iss' : kind === 'stock' ? 'stk' : 'nf'}"><i>${kind === 'issued' ? 'Issued' : 'Stock'}</i></span></td>
        <td class="mono dsx-tag">${esc(x.tagId || '')}</td>
        <td>${cl ? `<span class="dsp-pill cg-${esc(cl.toLowerCase())}"><i>${esc(cl)}</i></span>` : ''}</td>
        <td>${x.agent ? `<div class="dsx-ag"><b>${esc(x.agent)}</b>${x.agentId ? `<small>${esc(x.agentId)}</small>` : ''}</div>` : ''}</td>
        <td class="dsx-tl">${esc(x.tl || '')}</td>
        <td class="dsx-dt">${x.date ? `<b>${dtxt(x.date)}</b>${x.time ? `<small>${esc(U.clock12(x.time) || x.time)}</small>` : ''}` : ''}</td>
        <td>${x.vrn ? `<span class="dsx-plate">${esc(x.vrn)}</span>` : ''}</td>
        <td>${sv ? `<span class="dsx-src ${sv[0]}">${sv[1]}</span>` : ''}</td>
        <td class="dsx-note">${esc(x.note || '')}</td><td class="dsx-rg">${esc(x.range || '')}</td></tr>`;
    };
    const body = `<div class="btn-row" style="margin-bottom:8px">${tabs}<button type="button" class="btn small" data-dsp-csv>⬇ CSV</button></div>${summary}
      <div class="table-wrap dsx-wrap"><table class="tbl compact dsx-tbl"><thead><tr>${['Barcode', 'Status', 'Tag ID', 'Class', 'Agent', 'TL', 'Date · Time', 'VRN', 'Source', 'Note', 'Dispatch range'].map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(rowHtml).join('') || '<tr><td colspan="11" class="dim">No barcodes</td></tr>'}</tbody></table></div>`;
    if (!FF.app || !FF.app.openDrawer) return;
    FF.app.openDrawer({ kicker: `${sc.ch === 'gv' ? 'GV' : 'FF'} dispatch · ${dispDateY(pack.r.date)}`, title: `${sc.title || ''} · ${lab}`, sub: `${U.fmt(pack.r.total)} tags dispatch · ${U.fmt(rows.length)} ${lab.replace(/^\W+\s*/, '').toLowerCase()}`, body, wide: true });
    const dr = document.getElementById('drawer-body');
    if (dr) {
      const h = (e) => {
        const c = e.target.closest && e.target.closest('[data-dsp-csv]');
        if (c) { U.downloadCsv(fname, head, data); return; }
        const t = e.target.closest && e.target.closest('[data-dsp-tab]');
        if (t) { const [i2, k2] = t.dataset.dspTab.split('|'); openDspStatus(box, Number(i2), k2); }
      };
      if (dr.__dspH) dr.removeEventListener('click', dr.__dspH);
      dr.__dspH = h; dr.addEventListener('click', h);
    }
  }
  function fillDispBoxes(host) {
    const boxes = host ? host.querySelectorAll('[data-msp-disp-box]') : [];
    boxes.forEach((box) => {
      if (box.__dispDone) return; box.__dispDone = true;
      let sc; try { sc = JSON.parse(box.dataset.mspDispBox); } catch { return; }
      const saved = dsBySaved(sc);
      if (saved) { box.__disp = saved; try { dispPaint(box, saved); } catch { /* fresh aane par */ } }   // turant saved dikhao
      dispFetch(sc).then((d) => { if (box.isConnected) { box.__disp = d; dispPaint(box, d); fillDispStatus(box, d).catch(() => {}); } }).catch((err) => {
        if (!box.isConnected) return;
        if (saved) return;   // saved dikh raha hai — error se mat bigaado
        const sub = box.querySelector('.msp-disp-sub'), main = box.querySelector('.msp-disp-main');
        box.__dispDone = false;
        if (autoRetryBox(box, '__dispDone', fillDispBoxes, host)) { if (sub) sub.textContent = 'A bit busy — reloading automatically…'; return; }
        if (main) main.textContent = '—'; if (sub) sub.textContent = 'Could not load just now. Open the profile again to retry.';
      });
    });
  }
  function openDispDrawer(box) {
    const d = box.__disp; let sc; try { sc = JSON.parse(box.dataset.mspDispBox); } catch { return; }
    if (!d || !d.recent || !d.recent.length || !FF.app || !FF.app.openDrawer) return;
    const rows = d.recent.map((r) => `<tr><td>${esc(dispDate(r.date))}<br><small class="dim">${esc(dispAgo(r.date))}</small></td><td>${(r.who || []).map((w) => `<b>${esc(w.name || '—')}</b><br><small class="dim">${w.id ? `ID ${esc(w.id)}` : 'ID not in the sheet'}</small>`).join('<br>') || '—'}</td><td class="num"><b>${U.fmt(r.total)}</b></td><td>${dispPills(r.cls)}</td><td class="small">${(r.ranges || []).map((x) => `${esc(x.cls || '')} ${U.fmt(x.qty)}: ${esc(x.first)} → ${esc(x.last)}${x.res ? ` · <b>${esc(x.res)}</b>` : ''}`).join('<br>')}</td></tr>`).join('');
    FF.app.openDrawer({ kicker: `${sc.ch === 'gv' ? 'GV' : 'FF'} dispatch ledger`, title: `${sc.title} · recent dispatches`, sub: `${U.fmt(d.totalDispatches || d.recent.length)} dispatch dates found · showing latest ${d.recent.length}`, body: `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Date</th><th>Sent to (agent · ID)</th><th class="num">Tags</th><th>Class-wise</th><th>Barcode range</th></tr></thead><tbody>${rows}</tbody></table></div>` });
  }
  // ===== 📊 v3.125.112 — Roz ka issuance (agent / TL): current · last · before-last month, hover = VC4 / VC20 / VC5+ / Replacement / Chassis =====
  const ISS_ICO = { bar: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/></svg>', line: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-9"/><path d="M15 6h6v6"/></svg>' };
  function issBoxHtml(pr, isTl, ch) {
    const sc = { ch, isTl: !!isTl, name: pr.name || '', id: String(pr.id || pr.sub || '').trim() };
    const S = pr.smart;
    if (S && S.expClasses && S.expected > 0) {   // v3.125.1120 — the month-end numbers of "Expected this month", so both places say the same
      const g = { vc4: 0, vc20: 0, vc5p: 0 }; Object.entries(S.expClasses).forEach(([c, v]) => { const k = normCls(c); g[k === 'VC4' ? 'vc4' : k === 'VC20' ? 'vc20' : 'vc5p'] += Number(v) || 0; });
      const sum = g.vc4 + g.vc20 + g.vc5p; if (sum) { const vc20 = Math.round(S.expected * g.vc20 / sum), vc5p = Math.round(S.expected * g.vc5p / sum); sc.exp = { ym: (pr.months && pr.months.cur) || '', vc4: S.expected - vc20 - vc5p, vc20, vc5p, total: S.expected }; }
    }
    const chn = ch === 'gv' ? 'GV Partner' : 'First Forward';
    return `<div class="mp-kpi msp-kpi k12 msp-iss-box" data-msp-iss-box="${esc(JSON.stringify(sc))}"><div class="iss-h"><b>${ISS_ICO.bar}Daily issuance <span>· ${chn}</span></b></div><div class="msp-iss-body"><span class="dim small">Loading…</span></div></div>
      <div class="mp-kpi msp-kpi k12 msp-isy-box" data-msp-isy hidden><div class="iss-h"><b>${ISS_ICO.line}Monthly issuance <span>· ${chn}</span></b></div><div class="msp-isy-body"></div></div>`;
  }
  function issRowsFor(sc) {
    const gv = sc.ch === 'gv', nk = normName(sc.name), id = normName(sc.id);
    if (gv) {
      // v3.125.114 — GV: GV module ki EIR rows (agent / TL IDs GV Master se resolve) — summary boxes wale hi numbers
      let rows = [];
      try { rows = (FF.gv && FF.gv.issuanceRows ? FF.gv.issuanceRows() : []) || []; } catch { rows = []; }
      if (sc.isTl) return rows.filter((r) => (id && (normName(r.tlId) === id || normName(r.gvTlId) === id || normName(r.agentId) === id)) || (!id && normName(r.tlName) === nk));
      return rows.filter((r) => (id && normName(r.agentId) === id) || normName(r.agentName) === nk);
    }
    let rows = (FF.store && FF.store.get && FF.store.get('daily')) || [];
    try { if (FF.filters && FF.filters.dropLaggedFf) rows = FF.filters.dropLaggedFf(rows); } catch { /* optional */ }
    rows = rows.filter((r) => r.channel !== 'GV Partner');
    if (sc.isTl) return rows.filter((r) => normName(r.tlName) === nk || (id && normName(r.agentId) === id));
    return rows.filter((r) => normName(r.agentName) === nk || (id && normName(r.agentId) === id));
  }
  function issRender(box) {
    let sc; try { sc = JSON.parse(box.dataset.mspIssBox); } catch { return; }
    const body = box.querySelector('.msp-iss-body'); if (!body) return;
    const cur = U.reportYm(), m1 = U.prevMonthKey(cur), m2 = U.prevMonthKey(m1);
    const yms = [cur, m1, m2];
    const last12 = []; { let k = cur; for (let i = 0; i < 12; i++) { last12.unshift(k); k = U.prevMonthKey(k); } }   // 🗄️ v3.125.1114 — a year of months (the Mac archive keeps them)
    const ym = (allMonths() ? last12 : yms).includes(box.__issYm) ? box.__issYm : cur;
    if (!yms.includes(ym)) yms.push(ym);
    if (!box.__issRows || !box.__issRows.length) box.__issRows = issRowsFor(sc);   // khaali = data abhi load ho raha ho sakta hai — agli baar phir dekho
    const rows = box.__issRows;
    const n = U.daysInMonth(ym);
    const days = Array.from({ length: n }, (_, i) => ({ total: 0, vc4: 0, vc20: 0, vc5p: 0, rep: 0, chs: 0 }));
    for (const r of rows) {
      if (r.ym !== ym || !(r.day >= 1 && r.day <= n)) continue;
      const d = days[r.day - 1], q = Number(r.n) || 0;
      d.total += q;
      if (r.group === 'VC4') d.vc4 += q; else if (r.group === 'VC20') d.vc20 += q; else d.vc5p += q;
      if (String(r.type || '').toUpperCase() === 'REPLACEMENT') d.rep += q;
      if (/chassis/i.test(r.vrnType || '')) d.chs += q;
    }
    const sum = (k) => days.reduce((a, d) => a + d[k], 0);
    const mName = (k) => { const { y, m } = U.ymParts(k); return new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'short' }); };
    const tabs = yms.map((k) => `<button type="button" class="msp-iss-tab ${k === ym ? 'on' : ''}" data-iss-ym="${k}">${esc(mName(k))} ${esc(k.slice(0, 4))}</button>`).join('');
    const { y, m } = U.ymParts(ym);
    const lab = (i) => `${String(i + 1).padStart(2, '0')} ${mName(ym)}`;
    // v3.125.1123 — bars only: the run-rate table and the count chips are gone, a day's numbers show on hover / tap
    const top = issTop(Math.max(0, ...days.map((d) => d.total))), pc = (v) => `${((v / top.max) * 100).toFixed(2)}%`;
    const bars = days.map((d, i) => `<div class="iss-d" tabindex="0" aria-label="${esc(lab(i))}: ${U.fmt(d.total)} tags" data-tip="${esc(`<b>${esc(lab(i))}</b><br>Total: <b>${U.fmt(d.total)}</b><br>VC4: <b>${U.fmt(d.vc4)}</b><br>VC20: <b>${U.fmt(d.vc20)}</b><br>VC5+: <b>${U.fmt(d.vc5p)}</b><br>Replacement: <b>${U.fmt(d.rep)}</b><br>Chassis: <b>${U.fmt(d.chs)}</b>`)}"><span class="iss-st">${d.vc5p ? `<i class="c5" style="height:${pc(d.vc5p)}"></i>` : ''}${d.vc20 ? `<i class="c20" style="height:${pc(d.vc20)}"></i>` : ''}${d.vc4 ? `<i class="c4" style="height:${pc(d.vc4)}"></i>` : ''}</span><small>${i + 1}</small></div>`).join('');
    const chart = `<div class="iss-plot"><div class="iss-in"><div class="iss-grid" aria-hidden="true">${top.ticks.map((v) => `<span style="bottom:${pc(v)}"><em>${U.fmt(v)}</em></span>`).join('')}</div><div class="iss-days">${bars}</div></div></div>`;
    const old = monCover(ym, monOldest(sc.ch));
    body.innerHTML = `<div class="iss-top"><div class="msp-iss-tabs">${tabs}</div>${issKey(false)}</div>${sum('total') ? chart : `<div class="dim small iss-none">${old ? `The day by day rows of ${esc(mName(ym))} ${y} are no longer on the site.` : `No issuance in ${esc(mName(ym))} ${y}.`}</div>`}`;
    const yb = box.nextElementSibling && box.nextElementSibling.matches('[data-msp-isy]') ? box.nextElementSibling : null;
    if (yb) {
      const h = allMonths() ? issYearHtml(rows, last12, ym, mName, histFor(sc, rows, () => { if (box.isConnected) { try { issRender(box); } catch { /* next repaint */ } } }), monOldest(sc.ch), sc.exp) : '';
      yb.hidden = !h; yb.querySelector('.msp-isy-body').innerHTML = h;
    }
  }
  /** Axis: a round top and its steps for a largest value. */
  function issTop(mx) {
    if (!(mx > 0)) return { max: 4, ticks: [0, 1, 2, 3, 4] };
    const raw = mx / 4, e = 10 ** Math.floor(Math.log10(raw)), step = Math.max(1, [1, 2, 2.5, 5, 10].map((k) => k * e).find((k) => k >= raw && (k >= 10 || Number.isInteger(k))) || 10 * e), n = Math.ceil(mx / step);
    return { max: n * step, ticks: Array.from({ length: n + 1 }, (_, i) => i * step) };
  }
  const issKey = (combo) => `<div class="iss-key"><span><i class="c4"></i>VC4</span><span><i class="c20"></i>VC20</span><span><i class="c5"></i>VC5+</span>${combo ? '<span><i class="c42"></i>VC4 and VC20 together</span>' : ''}</div>`;
  /** 🗄️ v3.125.1114/1115 — the person's last 12 months: bars split by class (VC4 · VC20 · VC5+), tap a month to open it above.
   *  Under it: replacement rate, commercial share then → now, first tag, best month and the longest gap without a sale. */
  function issYearHtml(rows, last12, on, mName, H, from, exp) {
    const M = {}; for (const k of last12) M[k] = { t: 0, vc4: 0, vc20: 0, vc5: 0, rep: 0 };
    const all = { t: 0, rep: 0 }, days = new Set(); let first = '', bestK = '';
    for (const r of rows) {
      const q = Number(r.n) || 0; if (!q) continue;
      if (!first || r.key < first) first = r.key;
      const o = M[r.ym]; if (!o) continue;
      o.t += q; if (r.group === 'VC4') o.vc4 += q; else if (r.group === 'VC20') o.vc20 += q; else o.vc5 += q;
      const rep = String(r.type || '').toUpperCase() === 'REPLACEMENT'; if (rep) o.rep += q;
      all.t += q; if (rep) all.rep += q; days.add(r.key);
    }
    let repOf = all.t;   // tags of the months whose replacements are known
    for (const k of last12) { const h = histOf(H, k, from, M[k].t); if (!h || !h.t) continue; all.t += h.t - M[k].t; all.rep -= M[k].rep; repOf -= M[k].t; const rp = h.r ? h.r.reduce((a, b) => a + (b || 0), 0) : 0; if (h.r) { all.rep += rp; repOf += h.t; } M[k] = { t: h.t, vc4: h.v[0], vc20: h.v[1], vc5: h.v[2] + (h.v[3] || 0), rep: rp, hist: 1, combo: h.combo }; }
    const have = last12.filter((k) => M[k].t > 0); if (have.length < 2) return '';
    for (const k of have) if (!bestK || M[k].t > M[bestK].t) bestK = k;
    const avg = all.t / have.length;
    const cur = last12[last12.length - 1], { y, m } = U.ymParts(cur), lyKey = `${y - 1}-${String(m).padStart(2, '0')}`;
    let ly = 0; for (const r of rows) if (r.ym === lyKey) ly += Number(r.n) || 0;
    const full = (k) => { const p = U.ymParts(k); return `${mName(k)} ${p.y}`; };
    const sorted = [...days].sort(); let gap = 0, gapFrom = '';
    for (let i = 1; i < sorted.length; i++) { const d = Math.round((new Date(sorted[i]) - new Date(sorted[i - 1])) / 864e5) - 1; if (d > gap) { gap = d; gapFrom = sorted[i - 1]; } }
    const repPct = repOf ? (all.rep / repOf) * 100 : 0;
    const comm = (k) => (M[k].t ? Math.round(((M[k].vc5) / M[k].t) * 100) : null), c0 = comm(have[0]), c1 = comm(have[have.length - 1]);
    const niceDay = (k) => new Date(k).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const facts = [
      [`Replacement ${repPct.toFixed(1)}%`, `${U.fmt(all.rep)} of ${U.fmt(repOf)} tags in these months were replacements`, repPct >= 10 ? 'bad' : repPct >= 5 ? 'warn' : ''],
      c0 != null && c1 != null ? [`VC5+ share ${c0}% → ${c1}%`, `Commercial (VC5+) share of the month, ${full(have[0])} to ${full(have[have.length - 1])}`, c1 > c0 ? 'good' : c1 < c0 ? 'warn' : ''] : null,
      first && !last12.some((k) => M[k].hist && k < first.slice(0, 7)) ? [`First tag ${niceDay(first)}`, 'The first tag in the data the site has (the sheet plus the archive on the Mac)', ''] : null,
      [`Best month ${full(bestK)} · ${U.fmt(M[bestK].t)}`, 'The month with the most tags', ''],
      gap >= 3 ? [`Longest gap ${gap} days`, `No tag for ${gap} days after ${niceDay(gapFrom)}`, gap >= 14 ? 'warn' : ''] : null
    ].filter(Boolean);
    // v3.125.1123 — the same months twice: a line for the trend, stacked bars for the classes
    const L = last12.slice(last12.indexOf(have[0])), n = L.length, run = cur === U.ymKey(new Date()), expN = run && exp && exp.ym === cur && exp.total > M[cur].t ? exp.total : 0;
    const A = issTop(Math.max(expN, ...L.map((k) => M[k].t))), W = 640, HH = 240, l = 44, r = 16, b = 28, cw = (W - l - r) / n, X = (i) => l + cw * (i + 0.5), hasDays = (k) => !M[k].hist && M[k].t > 0;
    const grid = (Y) => A.ticks.map((v) => `<line class="g" x1="${l}" x2="${W - r}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/><text class="ax" x="${l - 7}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${v >= 10000 ? U.fmtShort(v) : U.fmt(v)}</text>`).join('');
    const names = L.map((k, i) => `<text class="mo${k === on ? ' on' : ''}" x="${X(i).toFixed(1)}" y="${HH - 8}" text-anchor="middle">${esc(mName(k).slice(0, 3))}${k.endsWith('-01') ? ` ${esc(k.slice(2, 4))}` : ''}</text>`).join('');
    const tip = (k) => { const o = M[k]; return esc(`<b>${esc(full(k))}</b><br>Total: <b>${U.fmt(o.t)}</b><br>${o.combo ? `VC4 and VC20: <b>${U.fmt(o.vc4)}</b>` : `VC4: <b>${U.fmt(o.vc4)}</b><br>VC20: <b>${U.fmt(o.vc20)}</b>`}<br>VC5+: <b>${U.fmt(o.vc5)}</b>${o.rep ? `<br>Replacement: <b>${U.fmt(o.rep)}</b>` : ''}`); };
    const tap = (k) => (hasDays(k) ? ` data-iss-ym="${k}" role="button" tabindex="0" aria-label="Open the days of ${esc(full(k))}"` : '');
    const line = (() => {
      const t = 42, Y = (v) => t + (HH - t - b) * (1 - v / A.max), P = L.map((k, i) => [X(i), Y(M[k].t), k]), F = expN ? P.slice(0, -1) : P;
      const d = F.map(([x, y2], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y2.toFixed(1)}`).join(' ');
      const pts = F.map(([x, y2, k], i) => {
        const v = M[k].t, pv = i ? M[F[i - 1][2]].t : 0, nx = i < F.length - 1 ? M[F[i + 1][2]].t : null, ch = pv ? Math.round(((v - pv) / pv) * 100) : null;
        const low = i > 0 && nx !== null && v < pv && v < nx && y2 + 40 < HH - b, y3 = low ? y2 + 21 : y2 - (ch === null ? 12 : 26), y4 = low ? y2 + 35 : y2 - 12;
        return `<g data-tip="${tip(k)}"${tap(k)}><rect class="hit" x="${(x - cw / 2).toFixed(1)}" y="0" width="${cw.toFixed(1)}" height="${HH}"/><circle class="pt${k === bestK ? ' best' : ''}" cx="${x.toFixed(1)}" cy="${y2.toFixed(1)}" r="${k === bestK ? 5.5 : 4.5}"/><text class="v" x="${x.toFixed(1)}" y="${y3.toFixed(1)}" text-anchor="middle">${U.fmt(v)}</text>${ch === null ? '' : `<text class="p ${ch >= 0 ? 'up' : 'dn'}" x="${x.toFixed(1)}" y="${y4.toFixed(1)}" text-anchor="middle">${ch > 0 ? '+' : ch < 0 ? '−' : ''}${Math.abs(ch)}%</text>`}</g>`;
      }).join('');
      const e = expN ? [X(n - 1), Y(expN)] : null, z = F[F.length - 1];
      return `<svg class="iss-svg" viewBox="0 0 ${W} ${HH}" role="img" aria-label="Tags per month">${grid(Y)}${F.length > 1 ? `<path class="area" d="${d} L${z[0].toFixed(1)} ${Y(0).toFixed(1)} L${F[0][0].toFixed(1)} ${Y(0).toFixed(1)} Z"/><path class="ln" d="${d}"/>` : ''}${e ? `${z ? `<path class="ln dash" d="M${z[0].toFixed(1)} ${z[1].toFixed(1)} L${e[0].toFixed(1)} ${e[1].toFixed(1)}"/>` : ''}<g data-tip="${tip(cur)}<br>${esc(`Expected: <b>${U.fmt(expN)}</b>`)}"${tap(cur)}><rect class="hit" x="${(e[0] - cw / 2).toFixed(1)}" y="0" width="${cw.toFixed(1)}" height="${HH}"/><circle class="pt ex" cx="${e[0].toFixed(1)}" cy="${e[1].toFixed(1)}" r="4.5"/><text class="v" x="${e[0].toFixed(1)}" y="${(e[1] - 12).toFixed(1)}" text-anchor="middle">${U.fmt(expN)}</text><text class="ax" x="${e[0].toFixed(1)}" y="${(e[1] + 20 > HH - b - 2 ? e[1] - 28 : e[1] + 20).toFixed(1)}" text-anchor="middle">expected</text></g>` : ''}${pts}${names}</svg>`;
    })();
    const bars = (() => {
      const t = 26, hh = HH - t - b, Y = (v) => t + hh * (1 - v / A.max), bw = Math.min(40, cw * 0.62);
      return `<svg class="iss-svg" viewBox="0 0 ${W} ${HH}" role="img" aria-label="Tags per month by class">${grid(Y)}${L.map((k, i) => {
        const o = M[k]; let y2 = Y(0); const part = [[o.vc4, o.combo ? 'c42' : 'c4'], [o.vc20, 'c20'], [o.vc5, 'c5']].map(([v, c]) => { if (!v) return ''; const h = Math.max(1.5, (hh * v) / A.max); y2 -= h; return `<rect class="${c}" x="${(X(i) - bw / 2).toFixed(1)}" y="${y2.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}"/>`; }).join('');
        return `<g data-tip="${tip(k)}"${tap(k)}><rect class="hit${k === on ? ' on' : ''}" x="${(X(i) - cw / 2 + 2).toFixed(1)}" y="2" width="${(cw - 4).toFixed(1)}" height="${HH - 4}" rx="8"/>${part}${o.t ? `<text class="v" x="${X(i).toFixed(1)}" y="${(y2 - 7).toFixed(1)}" text-anchor="middle">${U.fmt(o.t)}</text>` : ''}</g>`;
      }).join('')}${names}</svg>`;
    })();
    return `<p class="dim small iss-sum">${esc(full(L[0]))} – ${esc(full(cur))} · ${U.fmt(all.t)} tags · average ${U.fmt(Math.round(avg))} a month${ly ? ` · ${esc(full(lyKey))}: ${U.fmt(ly)}` : ''}</p>
      <div class="iss-two"><div><h4>Trend <small>change from the month before</small></h4><div class="iss-sc">${line}</div></div><div><h4>By class <small>tap a month to open its days above</small></h4><div class="iss-sc">${bars}</div></div></div>
      <div class="iss-foot">${issKey(L.some((k) => M[k].combo))}<div class="msp-year-facts">${facts.map(([t, tp, tone]) => `<span class="msp-fact ${tone}" title="${esc(tp)}">${esc(t)}</span>`).join('')}</div></div>`;
  }
  function fillIssBoxes(host) {
    const boxes = host ? host.querySelectorAll('[data-msp-iss-box]') : [];
    boxes.forEach((box) => {
      const go = () => { try { issRender(box); } catch (err) { const b = box.querySelector('.msp-iss-body'); if (b) b.innerHTML = '<span class="dim small">Could not show the daily issuance just now.</span>'; } };
      const daily = FF.store && FF.store.get && FF.store.get('daily');
      if (daily && daily.length) go();
      else if (FF.store && FF.store.need) Promise.resolve(FF.store.need('daily')).then(() => { box.__issRows = null; go(); }).catch(go);
      else go();
    });
  }
  // ===== 📆 v3.125.1117 — Issuance by month: a card a month (6, "Show 6 more" = 12), under the TL / agent summary =====
  // Each card: total · change · VC4 / VC20 / VC5+ (tap VC5+ = each commercial class) · replacement and chassis by group · per day.
  const MON_ST = new Map();   // scope → { more, open:Set } (kept across repaints of the profile)
  let monMin = { n: -1, from: '' };
  function monBoxHtml(pr, isTl, ch) {
    const sc = { ch, isTl: !!isTl, name: pr.name || '', id: String(pr.id || pr.sub || '').trim() };
    return `<section class="card msp-mon-card" data-msp-mon="${esc(JSON.stringify(sc))}"><div class="card-head"><div><h3>Issuance by month · ${ch === 'gv' ? 'GV Partner' : 'First Forward'}</h3><p class="dim small msp-mon-sub">${isTl ? 'TL + all agents' : 'This agent'} · tap VC5+ for each class</p></div><div class="card-right msp-mon-right"></div></div><div class="card-body msp-mon-body"><span class="dim small">Loading…</span></div></section>`;
  }
  function monOldest(ch) {   // where the site's data really starts: walk back from the newest day while the days keep coming (gaps of ≤ 5 days).
    // The sheet keeps about 95 days and may hold a few stray older rows; the Mac archive adds whole months before that.
    let src = [];
    try { src = ch === 'gv' ? ((FF.gv && FF.gv.issuanceRows && FF.gv.issuanceRows()) || []) : ((FF.store && FF.store.get && FF.store.get('daily')) || []); } catch { src = []; }
    const key = `${ch}|${src.length}`;
    if (monMin.n === key) return monMin.from;
    const ds = new Set();
    for (const r of src) { if (!r) continue; const k = r.key && /^\d{4}-\d{2}-\d{2}$/.test(r.key) ? r.key : (r.ym && r.day ? `${r.ym}-${String(r.day).padStart(2, '0')}` : ''); if (k) ds.add(k); }
    const days = [...ds].sort();
    let from = days.length ? days[days.length - 1] : '';
    for (let i = days.length - 1; i > 0; i--) { const gap = (new Date(days[i]) - new Date(days[i - 1])) / 864e5; if (gap > 5) break; from = days[i - 1]; }
    monMin = { n: key, from }; return from;
  }
  // 'old' = before the data starts · 'part' = the data starts inside this month (more than 4 days missing) · '' = whole month
  function monCover(k, from) {
    if (!from) return '';
    const fy = from.slice(0, 7);
    if (k < fy) return 'old';
    if (k === fy && Number(from.slice(8, 10)) > 5) return 'part';
    return '';
  }
  // 🗂️ v3.125.1119 — months older than the daily rows: counts per agent (FF from the payout sheet, GV from the GV API). A whole month of daily rows always wins.
  const HIST = new Map();
  /** v3.125.1121 — the owner's rule: months before "before last" are only for an admin on the Mac. The live site and every other user see three months. */
  const allMonths = () => { try { return (!!FF.isMac || /^(localhost|127\.0\.0\.1)$|\.ts\.net$/.test(location.hostname)) && FF.auth.isAdmin(); } catch { return false; } };
  function histFor(sc, rows, done) {
    if (!allMonths()) return null;
    const ids = [sc.id], from = new Set(); if (sc.isTl) for (const r of rows || []) { const t = String(r.tlId || '').trim(); if (t && !from.has(t) && normName(r.tlName) === normName(sc.name)) from.add(t); }
    if (from.size <= 3) ids.push(...from);
    const key = [sc.ch, sc.isTl ? 1 : 0, sc.name, ...ids].join('|'), hit = HIST.get(key);
    if (hit && (hit.p || Date.now() - hit.at < (hit.busy ? 60e3 : 30 * 60e3))) { if (hit.p && done) hit.p.then(done); return hit.m || null; }
    if (!FF.auth || !FF.auth.api) return null;
    const o = { at: Date.now(), m: hit ? hit.m : null, busy: false }; HIST.set(key, o); if (HIST.size > 60) HIST.delete(HIST.keys().next().value);
    o.p = FF.auth.api(`/api/month-counts?ch=${sc.ch}&tl=${sc.isTl ? 1 : 0}&ids=${encodeURIComponent(ids.filter(Boolean).join(','))}&name=${encodeURIComponent(sc.name || '')}`)
      .then((d) => { o.m = (d && d.months) || null; if (o.m) Object.defineProperty(o.m, '__o', { value: { tags: new Set((d && d.tags) || []), ids: ids.filter(Boolean) }, enumerable: false }); o.busy = !!(d && d.busy); }).catch(() => { o.busy = true; }).then(() => { o.at = Date.now(); o.p = null; });
    if (done) o.p.then(done);
    return o.m;
  }
  /** The counts to show for a month, or null when the daily rows have it whole. */
  const histOf = (H, k, from, have) => { const h = H && H[k]; return h && monCover(k, from) && h.t >= (have || 0) ? h : null; };
  function monRender(box) {
    let sc; try { sc = JSON.parse(box.dataset.mspMon); } catch { return; }
    const body = box.querySelector('.msp-mon-body'), right = box.querySelector('.msp-mon-right'); if (!body) return;
    const stKey = box.dataset.mspMon;
    const st = MON_ST.get(stKey) || { more: false, open: new Set() }; MON_ST.set(stKey, st);
    const rows = issRowsFor(sc);
    const today = new Date(), cur = U.ymKey(today), from = monOldest(sc.ch);
    const blank = () => ({ t: 0, g: { VC4: 0, VC20: 0, 'VC5+': 0 }, c5: {}, rep: { t: 0, VC4: 0, VC20: 0, 'VC5+': 0 }, cha: { t: 0, VC4: 0, VC20: 0, 'VC5+': 0 } });
    const M = new Map();
    for (const r of rows) {
      const q = Number(r.n) || 0; if (!q || !r.ym) continue;
      const g = r.group === 'VC4' ? 'VC4' : r.group === 'VC20' ? 'VC20' : 'VC5+';
      const o = M.get(r.ym) || blank(); o.t += q; o.g[g] += q;
      if (g === 'VC5+') { const c = String(r.cls || 'VC5+').toUpperCase().replace(/\s+/g, ''); o.c5[c] = (o.c5[c] || 0) + q; }
      if (String(r.type || '').toUpperCase() === 'REPLACEMENT') { o.rep.t += q; o.rep[g] += q; }
      if (/chassis/i.test(r.vrnType || '')) { o.cha.t += q; o.cha[g] += q; }
      M.set(r.ym, o);
    }
    const H = histFor(sc, rows, () => { if (box.isConnected) { try { monRender(box); } catch { /* next repaint */ } } });
    const HM = new Map();
    for (const k of Object.keys(H || {})) {
      const h = histOf(H, k, from, (M.get(k) || {}).t); if (!h) continue; HM.set(k, h);
      const grp = (a) => ({ t: a.reduce((x, y) => x + (y || 0), 0), VC4: a[0] || 0, VC20: a[1] || 0, 'VC5+': a[2] || 0 });
      M.set(k, { t: h.t, g: grp(h.v), c5: h.c || {}, rep: h.r ? grp(h.r) : null, cha: h.h ? grp(h.h) : null });
    }
    if (![...M.values()].some((o) => o.t)) { body.innerHTML = '<span class="dim small">No issuance in the months the site has.</span>'; if (right) right.innerHTML = ''; return; }
    const list = []; { let k = cur; for (let i = 0; i < 12; i++) { list.push(k); k = U.prevMonthKey(k); } }
    const all = allMonths(), show = list.slice(0, !all ? 3 : st.more ? 12 : 6);
    const max = Math.max(1, ...show.map((k) => (M.get(k) || {}).t || 0));
    const mName = (k) => { const { y, m } = U.ymParts(k); return `${new Date(y, m - 1, 1).toLocaleString('en-IN', { month: 'short' })} ${y}`; };
    const f1 = (v) => (v >= 10 ? U.fmt(Math.round(v)) : (Math.round(v * 10) / 10).toFixed(1));
    const mini = (o, combo, k, f) => (!o ? '' : `<p${combo ? ' class="two"' : ''}>${(combo ? ['VC4', 'VC5+'] : ['VC4', 'VC20', 'VC5+']).map((g) => `<span class="${g === 'VC4' ? 'm4' : g === 'VC20' ? 'm20' : 'm5'}"${combo ? '' : act(k, o[g], g, f, `${g} ${f === 'repl' ? 'replacement' : 'chassis'} tags`)}>${combo && g === 'VC4' ? 'VC4/20' : g} ${U.fmt(o[g])}</span>`).join('')}</p>`);
    // 🏷️ v3.125.1122 — numbers open the tags behind them: the three newest months in the usual list, older months from the Mac's archive
    const who = sc.isTl ? `tl=${encodeURIComponent(sc.name)}${sc.id && sc.ch === 'gv' ? `&tlId=${encodeURIComponent(sc.id)}` : ''}` : `agent=${encodeURIComponent(sc.name)}${sc.id ? `&agentId=${encodeURIComponent(sc.id)}` : ''}`;
    const near = new Set(list.slice(0, 3)), arch = (H && H.__o) || null;
    const tagBy = (k) => (near.has(k) ? 'kpi' : arch && arch.tags.has(k) ? 'arch' : '');
    const act = (k, n, cls, f, label, plain) => {
      const by = tagBy(k); if (!by || !n) return '';
      const tail = `${plain ? '' : ' role="button" tabindex="0"'} title="Open ${esc(label)}"`;
      if (by === 'kpi') { const L = !cls ? [] : cls === 'VC5+' ? ((FF.config && FF.config.tvcGroups) || []).filter((g) => String(g.tvc) !== '4').flatMap((g) => rcClsList(`VC${g.tvc}`)) : rcClsList(cls); return ` data-kpi="${esc(`src=${sc.ch}&scope=${k === cur ? 'mtd' : 'month'}&ym=${k}&${who}${L.length ? `&cls=${encodeURIComponent([...new Set(L)].join(','))}` : ''}${f ? `&f=${f}` : ''}`)}"${tail}`; }
      return ` data-msp-tags="${esc(JSON.stringify({ ch: sc.ch, tl: sc.isTl ? 1 : 0, name: sc.name, ids: arch.ids, ym: k, cls: cls || '', f: f || '' }))}"${tail}`;
    };
    const cards = show.map((k) => {
      const o = M.get(k) || blank(), isCur = k === cur, h = HM.get(k), combo = !!(h && h.combo), cov = h ? '' : monCover(k, from);
      if (cov === 'old') return `<div class="msp-mon-c old"><div class="msp-mon-h"><b>${esc(mName(k))}</b></div><div class="dim small">Older than the data on the site${sc.ch === 'gv' ? '' : ' (the sheet keeps about 95 days)'}</div></div>`;
      const fromLbl = cov === 'part' ? new Date(from).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
      const days = isCur ? Math.max(0, Math.min(U.daysInMonth(k), sc.ch === 'gv' ? today.getDate() : today.getDate() - 1)) : U.daysInMonth(k);
      const pk = U.prevMonthKey(k), pv = M.get(pk);
      let delta = '';
      if (pv && pv.t && o.t && days && !cov && (HM.has(pk) || !monCover(pk, from))) {
        const a = isCur ? o.t / days : o.t, b = isCur ? pv.t / U.daysInMonth(pk) : pv.t, c = Math.round(((a - b) / b) * 100);
        delta = `<span class="msp-mon-d ${c >= 0 ? 'up' : 'down'}" title="${isCur ? `Per day so far vs ${esc(mName(pk))} per day` : `vs ${esc(mName(pk))}`}">${c >= 0 ? '▲' : '▼'} ${Math.abs(c)}%</span>`;
      }
      const c5n = Object.values(o.c5).reduce((a, n) => a + n, 0), can5 = o.g['VC5+'] > 0 && c5n > 0, open = st.open.has(k) && can5;
      const c5 = Object.entries(o.c5).sort((a, b) => (Number(a[0].replace(/\D/g, '')) || 99) - (Number(b[0].replace(/\D/g, '')) || 99));
      return `<div class="msp-mon-c${isCur ? ' cur' : ''}${cov ? ' part' : ''}"><div class="msp-mon-h"><b>${esc(mName(k))}${isCur ? ' <small>so far</small>' : ''}</b>${delta}${cov ? `<span class="msp-mon-p" title="The data on the site starts on ${esc(fromLbl)}, so this month is not complete">from ${esc(fromLbl)}</span>` : ''}</div>
        <div class="msp-mon-n"><span${act(k, o.t, '', '', `all tags of ${mName(k)}`)}>${U.fmt(o.t)}</span></div><div class="msp-mon-bar"><i style="width:${Math.round((o.t / max) * 100)}%"></i></div>
        <div class="msp-mon-g${combo ? ' two' : ''}"><span class="vc4"${combo ? '' : act(k, o.g.VC4, 'VC4', '', 'VC4 tags')}><small>${combo ? 'VC4/20' : 'VC4'}</small><b>${U.fmt(o.g.VC4)}</b></span>${combo ? '' : `<span class="vc20"${act(k, o.g.VC20, 'VC20', '', 'VC20 tags')}><small>VC20</small><b>${U.fmt(o.g.VC20)}</b></span>`}<button type="button" class="vc5${open ? ' on' : ''}" data-msp-mon5="${k}"${can5 ? '' : ' disabled'} title="${can5 ? 'Tap to see each commercial class' : o.g['VC5+'] ? 'This month has only the VC5+ total' : 'No VC5+ tag'}"><small>VC5+${can5 ? (open ? ' ▴' : ' ▾') : ''}</small><b>${U.fmt(o.g['VC5+'])}</b></button></div>
        ${open ? `<div class="msp-mon-x">${c5.map(([c, n]) => `<span class="c-${esc(c.toLowerCase().replace(/[^a-z0-9]/g, ''))}"${act(k, n, /^VC\d+$/.test(c) ? c : 'VC5+', '', `${c} tags`)}><small>${esc(c)}</small><b>${U.fmt(n)}</b></span>`).join('')}</div>` : ''}
        <div class="msp-mon-l"><div class="rep"><span>Replace</span><b${o.rep ? act(k, o.rep.t, '', 'repl', 'replacement tags') : ''}>${o.rep ? U.fmt(o.rep.t) : '—'}</b></div>${mini(o.rep, combo, k, 'repl')}<div class="cha"><span>Chassis</span><b${o.cha ? act(k, o.cha.t, '', 'chassis', 'chassis tags') : ''}>${o.cha ? U.fmt(o.cha.t) : '—'}</b></div>${mini(o.cha, combo, k, 'chassis')}</div>
        <div class="msp-mon-f">${cov ? 'Part of the month only' : o.t && days ? `${f1(o.t / days)} a day` : o.t ? '' : 'No tags'}${h ? `<span class="msp-mon-s" title="${h.src === 'api' ? 'Counted from the GV API for this month' : 'Total from the payout (APN) sheet: the daily rows of this month are no longer on the site'}">${h.src === 'api' ? 'GV API' : 'Payout sheet'}</span>` : ''}${tagBy(k) && o.t ? `<button type="button" class="msp-mon-t"${act(k, o.t, '', '', `all tags of ${mName(k)}`, true)}>Tag details</button>` : h && o.t ? '<span class="msp-mon-o">Only totals</span>' : ''}${h && h.v[3] ? ` · ${U.fmt(h.v[3])} without class` : ''}</div></div>`;
    }).join('');
    const canMore = all && list.slice(6).some((k) => HM.has(k) || monCover(k, from) !== 'old');
    if (right) right.innerHTML = all && (canMore || st.more) ? `<button type="button" class="btn small" data-msp-mon-more="1">${st.more ? 'Show only 6 months' : 'Show 6 more months'}</button>` : '';
    const sub = box.querySelector('.msp-mon-sub');
    if (sub) sub.textContent = `${sc.isTl ? 'TL + all agents' : 'This agent'} · ${mName(show[show.length - 1])} – ${mName(show[0])} · tap VC5+ for each class`;
    body.innerHTML = `<div class="msp-mon-grid${all ? '' : ' three'}">${cards}</div>`;
  }
  function fillMonBoxes(host) {
    const boxes = host ? host.querySelectorAll('[data-msp-mon]') : [];
    boxes.forEach((box) => {
      const go = () => { try { monRender(box); } catch { const b = box.querySelector('.msp-mon-body'); if (b) b.innerHTML = '<span class="dim small">Could not show the months just now.</span>'; } };
      const daily = FF.store && FF.store.get && FF.store.get('daily');
      if (daily && daily.length) go();
      else if (FF.store && FF.store.need) Promise.resolve(FF.store.need('daily')).then(go).catch(go);
      else go();
    });
  }
  const openTags = (b) => { let q = null; try { q = JSON.parse(b.dataset.mspTags); } catch { q = null; } if (q && FF.lazy) Promise.resolve(FF.lazy.need('monthTags')).then(() => FF.monthTags && FF.monthTags.open(q)).catch(() => {}); };
  document.addEventListener('click', (e) => { const b = e.target && e.target.closest && e.target.closest('[data-msp-tags]'); if (!b) return; e.preventDefault(); e.stopPropagation(); openTags(b); }, true);
  document.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; const b = e.target && e.target.matches && e.target.matches('span[data-msp-tags], b[data-msp-tags]') ? e.target : null; if (b) { e.preventDefault(); openTags(b); } });
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('[data-msp-mon5], [data-msp-mon-more]'); if (!b) return;
    const box = b.closest('[data-msp-mon]'); if (!box) return;
    e.preventDefault(); e.stopPropagation();
    const st = MON_ST.get(box.dataset.mspMon) || { more: false, open: new Set() }; MON_ST.set(box.dataset.mspMon, st);
    if (b.dataset.mspMonMore) st.more = !st.more; else { const k = b.dataset.mspMon5; if (st.open.has(k)) st.open.delete(k); else st.open.add(k); }
    try { monRender(box); } catch { /* shown on the next repaint */ }
  }, true);
  document.addEventListener('click', (e) => {
    const tb = e.target && e.target.closest && e.target.closest('[data-iss-ym]');
    if (!tb) return;
    const yb = tb.closest('[data-msp-isy]'), box = yb ? yb.previousElementSibling : tb.closest('[data-msp-iss-box]'); if (!box || !box.matches('[data-msp-iss-box]')) return;
    e.preventDefault(); e.stopPropagation();
    box.__issYm = tb.dataset.issYm; issRender(box); if (yb) box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, true);
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('g[data-iss-ym]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
  // ===== 🪪 FASTag KYC box — EIR CUSTOMER_FULL_KYC (TRUE = full KYC, FALSE = not KYC): last + current month, class-wise =====
  const kycByCache = new Map();
  const kycPct = (p) => (p === null || p === undefined ? '—' : `${p.toFixed(1)}%`);
  function kycBoxHtml(pr, isTl, ch) {
    // GV: EIR me GV agent ka naam nahi hota → GV Master ke tag IDs se EIR KYC (model.loadGvKycMonthly).
    const f = ch === 'gv' ? { gv: 1, id: pr.id || pr.sub || '', tl: isTl ? 1 : 0 } : (isTl ? { tl: pr.name } : { agent: pr.name });
    return `<div class="mp-kpi msp-kpi k12 msp-disp-box msp-kyc-box kpi-clickable" data-msp-kyc-box="${esc(JSON.stringify({ f, t: pr.name }))}" role="button" tabindex="0" title="Click for detailed KYC dashboard"><small>🪪 FASTag KYC ratio</small><b class="msp-kyc-main">…</b><em class="msp-disp-sub"><span class="dim small">Loading…</span></em></div>`;
  }
  function kycFetch(f) {
    const key = JSON.stringify(f);
    if (!kycByCache.has(key)) {
      // v3.125.103 — KYC sirf EIR badalne par dobara: browser me EIR version ke saath saved result
      const p = (async () => {
        let ver = '';
        try { const v = await Promise.race([FF.data.versions(), new Promise((_, no) => setTimeout(() => no(new Error('t')), 2500))]); ver = (v && v.v && v.v.eir && !/^\|/.test(v.v.eir)) ? v.v.eir : ''; } catch { /* no version */ }
        const lsKey = ver ? `ff_kyc|${ver}|${key}` : '';
        if (lsKey) {
          try {
            const hit = JSON.parse(localStorage.getItem(lsKey) || 'null');
            if (hit && Array.isArray(hit.rows)) { const rows = hit.rows; if (hit.issued !== undefined) { rows.issued = hit.issued; rows.matched = hit.matched; } return rows; }
          } catch { /* storage optional */ }
        }
        const rows = await (f && f.gv ? FF.model.loadGvKycMonthly(f) : FF.model.loadKycMonthly(f));
        kycKeepLast(key, rows);
        if (lsKey && Array.isArray(rows)) {
          try {
            for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith('ff_kyc|') && !k.startsWith(`ff_kyc|${ver}|`)) localStorage.removeItem(k); }
            localStorage.setItem(lsKey, JSON.stringify({ rows: [...rows], issued: rows.issued, matched: rows.matched }));
          } catch { /* quota */ }
        }
        return rows;
      })();
      kycByCache.set(key, p); p.catch(() => kycByCache.delete(key));
    }
    return kycByCache.get(key);
  }
  // ⚡ v3.125.898 — last KYC result per agent (any EIR version): painted at once with "saved", then replaced when fresh data comes
  const KYC_LAST = 'ff_kyc_last_v1';
  function kycKeepLast(key, rows) {
    try {
      if (!Array.isArray(rows)) return;
      const all = JSON.parse(localStorage.getItem(KYC_LAST) || '{}'); all[key] = { at: Date.now(), rows: [...rows], issued: rows.issued, matched: rows.matched };
      Object.keys(all).sort((x, y) => all[y].at - all[x].at).slice(25).forEach((k) => delete all[k]);
      localStorage.setItem(KYC_LAST, JSON.stringify(all));
    } catch { /* quota */ }
  }
  function kycLast(f) {
    try { const h = JSON.parse(localStorage.getItem(KYC_LAST) || '{}')[JSON.stringify(f)]; if (!h || !Array.isArray(h.rows) || Date.now() - h.at > 7 * 864e5) return null; const rows = h.rows; if (h.issued !== undefined) { rows.issued = h.issued; rows.matched = h.matched; } return rows; } catch { return null; }
  }
  function kycPaint(box, rows) {
    const main = box.querySelector('.msp-kyc-main'), sub = box.querySelector('.msp-disp-sub');
    if (!main || !sub) return;
    const cur = FF.util.reportYm(), last = FF.util.prevMonthKey(cur);
    const M = FF.model, U = FF.util;
    const pk = (ym, g) => (r) => r.ym === ym && (!g || r.group === g);
    const c = M.kycRatio(rows, pk(cur)), l = M.kycRatio(rows, pk(last));
    if (!c.total && !l.total) {
      main.textContent = '—';
      const gvNote = rows && rows.issued !== undefined ? ` (${U.fmt(rows.issued)} tags issued in GV Master · KYC found in EIR ${U.fmt(rows.matched || 0)})` : '';
      sub.innerHTML = `<span class="dim small">No KYC data found in EIR for this agent / TL${esc(gvNote)}</span>`; return;
    }
    // v3.125.22 — monthly overall % nahi; sirf VC4 / VC20 / VC5+ vertical: Total · KYC · %.
    main.innerHTML = '';
    main.hidden = true;
    sub.innerHTML = M.kycClassHtml(rows, cur, last);
  }
  /** Box fail hua (server restart / Google 429) → kuch der baad khud dobara (max 4 baar), user ko Retry nahi dabana. */
  function autoRetryBox(box, flag, fill, host) {
    const n = (box.__autoRetry || 0) + 1;
    if (n > 4) return false;
    box.__autoRetry = n;
    setTimeout(() => { if (box.isConnected) { box[flag] = false; fill(host); } }, [8000, 20000, 35000, 60000][n - 1]);
    return true;
  }
  // ⚡ v3.125.105 — saare agents ka KYC ek baar peeche se (pehla search bhi turant)
  setTimeout(() => { try { if (FF.auth && FF.auth.user && FF.model && FF.model.loadKycAll) FF.model.loadKycAll().catch(() => {}); } catch { /* optional */ } }, 8000);
  function fillKycBoxes(host) {
    const boxes = host ? host.querySelectorAll('[data-msp-kyc-box]') : [];
    boxes.forEach((box) => {
      if (box.__kycDone) return; box.__kycDone = true;
      let f; try { f = JSON.parse(box.dataset.mspKycBox).f; } catch { return; }
      const savedK = kycLast(f);
      if (savedK) { try { kycPaint(box, savedK); } catch { /* fresh data will paint */ } }
      kycFetch(f).then((rows) => { if (box.isConnected) kycPaint(box, rows || []); }).catch((err) => {
        if (!box.isConnected || savedK) return;
        const main = box.querySelector('.msp-kyc-main'), sub = box.querySelector('.msp-disp-sub');
        box.__kycDone = false;
        if (autoRetryBox(box, '__kycDone', fillKycBoxes, host)) { if (sub) sub.innerHTML = '<span class="dim small">A bit busy — reloading automatically…</span>'; return; }
        if (main) main.textContent = '—'; if (sub) sub.textContent = 'Could not load just now. Open the profile again to retry.';
      });
    });
  }
  function ageBoxHtml(pr, isTl, ch) {
    if (!FF.stockAge) return '';
    const sc = ageScopeOfPr(pr, isTl, ch);
    return `<div class="mp-kpi msp-kpi k11 msp-age-box" data-msp-age="${esc(JSON.stringify(sc))}"><small>🧓 Stock ageing <button type="button" class="msp-age-dl" data-msp-age-dl title="All stock tags (with age) Excel">⬇</button></small><div class="msp-age-list">${U.loader ? U.loader('', { size: 'sm' }) : '…'}</div></div>`;
  }
  /** Node (cumulative ≥1/3/5/6 months) → alag-alag buckets. */
  function ageSplit(node) {
    const g = ['core', 'comm'];
    const sum = (f) => g.reduce((t, x) => t + (f(x) || 0), 0);
    const total = sum((x) => node.total[x]), unk = sum((x) => node.unknown[x]);
    const c = (m) => sum((x) => node.counts[x][m]);
    const known = total - unk;
    return { total, unk, n: [known - c(1), c(1) - c(3), c(3) - c(5), c(5) - c(6), c(6)].map((v) => Math.max(0, v)) };
  }
  function fillAgeBoxes(host) {
    const boxes = host ? host.querySelectorAll('[data-msp-age]') : [];
    if (!boxes.length || !FF.stockAge) return;
    FF.stockAge.ready().then(() => {
      boxes.forEach((box) => {
        if (!box.isConnected) return;
        const list = box.querySelector('.msp-age-list');
        let sc; try { sc = JSON.parse(box.dataset.mspAge); } catch { return; }
        const node = FF.stockAge.nodeFor(sc);
        if (!node) {
          if (FF.stockAge.error && autoRetryBox(box, '__ageNo', () => fillAgeBoxes(host), host)) { list.innerHTML = '<span class="dim small">A bit busy — reloading automatically…</span>'; return; }
          list.innerHTML = `<span class="dim small">${FF.stockAge.error ? esc(FF.stockAge.error) : 'Ageing no data mila'}</span>`; return;
        }
        const a = ageSplit(node);
        const max = Math.max(1, ...a.n);
        list.innerHTML = AGE_BUCKETS.map((b, i) => `<button type="button" class="msp-age-row ${b.tone}" data-msp-age-b="${i}" title="See ${esc(b.label)} tags"><span>${b.label}</span><i style="--w:${Math.round((a.n[i] / max) * 100)}%"></i><b>${U.fmt(a.n[i])}</b></button>`).join('')
          + (a.unk ? `<span class="dim small msp-age-unk">No date: ${U.fmt(a.unk)}</span>` : '');
      });
    }).catch(() => {});
  }
  async function stockTagsFor(sc) {
    const key = `age|${JSON.stringify(sc)}`;
    if (!REPORT_CTX.cache.has(key)) {
      const pr = FF.stockAge.ready().then(() => FF.stockAge.fetchTags(sc, 0, '', 150000)).then((r) => (r && r.rows) || []);
      REPORT_CTX.cache.set(key, pr);
      pr.catch(() => REPORT_CTX.cache.delete(key));
    }
    return REPORT_CTX.cache.get(key);
  }
  const ageRowCells = (x) => [x.ch === 'gv' ? 'GV Partner' : 'First Forward', x.tagId, U.barcode ? U.barcode(x.barcode) : x.barcode, x.cls, x.agent, x.agentId || '', x.tl, x.date, x.age === null || x.age === undefined ? '' : x.age, (bucketOfAge(x.age) || { label: 'No date' }).label];
  const AGE_HEAD = ['Channel', 'Tag ID', 'Barcode / serial', 'Class', 'Agent', 'Agent ID', 'TL', 'Allocated date', 'Age (days)', 'Age bucket'];
  async function openAgeBucket(box, idx) {
    let sc; try { sc = JSON.parse(box.dataset.mspAge); } catch { return; }
    const b = AGE_BUCKETS[idx];
    FF.app.openDrawer({ kicker: 'Stock ageing', title: `${sc.title} · ${b.label}`, body: U.spinner('Fetching tags…'), wide: true, loading: true, age: false });
    try {
      const rows = (await stockTagsFor(sc)).filter((x) => bucketOfAge(x.age) === b);
      const show = rows.slice(0, 500);
      const byAgent = new Map(); rows.forEach((x) => byAgent.set(x.agent || '—', (byAgent.get(x.agent || '—') || 0) + 1));
      const top = [...byAgent.entries()].sort((p, q) => q[1] - p[1]).slice(0, 12).map(([k, v]) => `<span class="kd-chip">${esc(k)} <b>${U.fmt(v)}</b></span>`).join('');
      const body = `<p class="dim small">${U.fmt(rows.length)} tags · ${esc(b.label)} old (from allocation date)${rows.length > show.length ? ' · first 500 shown, use ⬇ Excel for all' : ''}</p>${top ? `<div class="kd-chips">${top}</div>` : ''}
        <div class="table-wrap"><table class="tbl compact"><thead><tr>${AGE_HEAD.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${show.map((x) => `<tr>${ageRowCells(x).map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${AGE_HEAD.length}" class="empty">No tags in this bucket 🎉</td></tr>`}</tbody></table></div>`;
      const dl = FF.auth.can('export') ? '<button class="btn small" data-msp-age-xlsx>⬇ Excel</button>' : '';
      FF.app.openDrawer({ kicker: 'Stock ageing', title: `${sc.title} · ${b.label}`, sub: `${U.fmt(rows.length)} tags`, body, wide: true, actions: dl, age: false, replace: true });
      const btn = document.querySelector('#drawer-actions [data-msp-age-xlsx]');
      if (btn) btn.onclick = () => FF.xlsx.download(`stock-age-${U.slug(sc.title)}-${b.k}-${U.stamp()}.xlsx`, [{ name: b.label, header: AGE_HEAD, rows: rows.map(ageRowCells) }]);
    } catch (err) {
      FF.app.openDrawer({ kicker: 'Stock ageing', title: sc.title, body: U.errorBox(err), wide: true, replace: true, age: false });
    }
  }
  async function downloadAgeAll(box) {
    let sc; try { sc = JSON.parse(box.dataset.mspAge); } catch { return; }
    U.toast('⬇ Building the Stock ageing Excel…', 'info');
    const rows = await stockTagsFor(sc);
    const piv = pivot(rows, (x) => x.agent || '—', (x) => (bucketOfAge(x.age) || { label: 'No date' }).label, [...AGE_BUCKETS.map((b) => b.label), 'No date']);
    FF.xlsx.download(`stock-age-${U.slug(sc.title)}-${U.stamp()}.xlsx`, [
      { name: 'Ageing pivot', header: ['Agent', ...piv.cols, 'Total'], rows: piv.rows },
      { name: 'Stock tags', header: AGE_HEAD, rows: rows.map(ageRowCells) }
    ]);
  }
  /** Rows → pivot (rowKey × colKey count) + Total row/column. */
  function pivot(rows, rowKey, colKey, fixedCols) {
    const m = new Map(), colSet = new Set(fixedCols || []);
    rows.forEach((x) => { const r = rowKey(x), c = colKey(x); colSet.add(c); if (!m.has(r)) m.set(r, new Map()); const mm = m.get(r); mm.set(c, (mm.get(c) || 0) + 1); });
    const cols = fixedCols ? [...colSet] : [...colSet].sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }));
    const out = [...m.entries()].map(([r, mm]) => { const vals = cols.map((c) => mm.get(c) || 0); return [r, ...vals, vals.reduce((t, v) => t + v, 0)]; }).sort((a, b) => b[b.length - 1] - a[a.length - 1]);
    const tot = cols.map((_, i) => out.reduce((t, r) => t + r[i + 1], 0));
    out.push(['TOTAL', ...tot, tot.reduce((t, v) => t + v, 0)]);
    return { cols, rows: out };
  }
  const ymOf = (d) => String(d || '').slice(0, 7);
  function reportSpecs(pr, ch) {
    const isTl = /tl$/.test(String(pr.kind || ''));
    const m = pr.months || {};
    const cur = m.cur || U.reportYm(), last = m.last || U.prevMonthKey(cur);
    const spec = isTl ? { src: ch, tl: pr.name, tlId: ch === 'gv' ? (pr.id || '') : '' } : { src: ch, agent: pr.name, agentId: pr.id || '' };
    return { isTl, spec, from: `${last}-01`, to: `${cur}-${U.pad2(U.daysInMonth(cur))}`, cur, last };
  }
  /** Data jutao (cache) — profile khulte hi peeche shuru, click par turant. */
  function reportData(ch, pr, needStock = true) {
    const key = `rep|${ch}|${pr.name}|${pr.id || ''}|${needStock ? 's' : 'n'}`;
    if (REPORT_CTX.cache.has(key)) return REPORT_CTX.cache.get(key);
    if (!needStock) { const full = REPORT_CTX.cache.get(`rep|${ch}|${pr.name}|${pr.id || ''}|s`); if (full && full.done) return full; }   // v3.125.773/774 — only when it is already ready — reuse the prefetched full data → instant
    // Keep issuance-only work independent: a prefetched full report may still be waiting
    // up to 25 seconds for stock. The issuance adapter already coalesces its own reads.
    const r = reportSpecs(pr, ch);
    const sc = ageScopeOfPr(pr, r.isTl, ch);
    // v3.125.117 — stock only jab report me chahiye; aur server ka stock data ban raha ho to 25 s se zyada intezaar nahi
    // (pehle "Current month issuance" bhi stock ke liye atak jaati thi — button "Building…" par)
    const stockP = (needStock && FF.stockAge) ? Promise.race([stockTagsFor(sc).catch(() => []), new Promise((res) => setTimeout(() => res(Object.assign([], { timedOut: true })), 60000))]) : Promise.resolve([]);
    // v3.125.670 — issuance is retried (3 tries) instead of silently becoming an EMPTY list; a failed / partial result is never cached
    const issueP = (async () => {
      if (!(FF.kpiDetail && FF.kpiDetail.rawRowsFor)) return [];
      let lastErr = null;
      for (let k = 0; k < 3; k++) {
        try { const rows = await FF.kpiDetail.rawRowsFor(r.spec, { from: r.from, to: r.to }); if (Array.isArray(rows)) return rows; } catch (err) { lastErr = err; }
        await new Promise((res) => setTimeout(res, 4000 * (k + 1)));
      }
      return Object.assign([], { failed: true, error: String((lastErr && lastErr.message) || lastErr || 'issuance did not load') });
    })();
    const stockP2 = stockP.then((s) => (s && s.timedOut && needStock && FF.stockAge ? Promise.race([stockTagsFor(sc).catch(() => s), new Promise((res) => setTimeout(() => res(s), 45000))]) : s));
    const job = Promise.all([stockP2, issueP]).then(([stock, issue]) => ({ ...r, stock, issue, sc }));
    job.then(() => { job.done = true; }, () => {});
    REPORT_CTX.cache.set(key, job);
    job.then((d) => { if (d && ((d.stock && d.stock.timedOut) || (d.issue && d.issue.failed))) REPORT_CTX.cache.delete(key); }, () => REPORT_CTX.cache.delete(key));   // adhura (stock ban raha tha) cache mat rakho
    setTimeout(() => REPORT_CTX.cache.delete(key), 10 * 60e3);
    return job;
  }
  function prefetchReport(ch, pr) {
    if (!pr || pr.partial || !(FF.auth && FF.auth.can && FF.auth.can('export'))) return;
    const both = () => { reportData(ch, pr, false).catch(() => {}); reportData(ch, pr).catch(() => {}); };   // v3.125.774 — issuance-only parts ready fast too
    const go = () => { if (FF.kpiDetail && FF.stockAge) both(); else if (FF.lazy && FF.lazy.shellNeed) FF.lazy.shellNeed(['kpiDetail', 'stockAge']).then(both).catch(() => {}); };
    (window.requestIdleCallback || ((f) => setTimeout(f, 1200)))(go, { timeout: 4000 });
  }
  async function downloadFullReport(btn, parts) {
    const want = (k) => !parts || parts.includes(k);   // parts: 'stock' | 'cur' | 'last' (undefined = everything)
    // Capture the clicked profile before any await; navigation must not change an export in flight.
    const profiles = { ...REPORT_CTX.prs }, reportName = REPORT_CTX.name;
    const chans = ['ff', 'gv'].filter((c) => profiles[c]);
    if (!chans.length) { U.toast('The profile is still loading — try again in 2 sec', 'warn'); return; }
    const old = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Building…'; }
    try {
      const needStock = !parts || parts.includes('stock');
      if (FF.lazy && FF.lazy.shellNeed) await FF.lazy.shellNeed(needStock ? ['kpiDetail', 'stockAge'] : ['kpiDetail']);
      const sets = await Promise.all(chans.map((c) => reportData(c, profiles[c], needStock).then((d) => ({ ch: c, pr: profiles[c], d }))));
      if (sets.some((x) => x.d.issue && x.d.issue.failed)) U.toast('Issuance rows could not be read yet — the report has the stock part only. Try again in a minute.', 'warn');
      if (needStock && sets.some((x) => x.d.stock && x.d.stock.timedOut)) U.toast('Stock data is still being built on the server — the report is without the stock list; fetch it again in 2-3 min', 'warn');
      const sheets = [];
      const two = sets.length > 1;
      const sfx = (ch) => (two ? (ch === 'gv' ? ' GV' : ' FF') : '');
      const summary = [['Name', reportName], ['Report time', new Date().toLocaleString('en-IN')]];
      sets.forEach(({ ch, pr, d }) => {
        const c = (pr.calc && pr.calc.total) || {}, t = pr.totals || {}, s = pr.stock || {};
        const ages = AGE_BUCKETS.map((b) => d.stock.filter((x) => bucketOfAge(x.age) === b).length);
        summary.push([], [`${ch === 'gv' ? '🟩 GV Partner' : '🟦 First Forward'} · ${d.isTl ? 'TL' : 'Agent'}`, pr.name],
          ['Stock (total)', s.total || d.stock.length], ['Stock cover (days)', c.cover != null ? Math.round(c.cover) : ''], ['Run-rate / day', c.rate != null ? Math.round(c.rate * 10) / 10 : ''],
          [`Issued ${U.labelYM ? U.labelYM(d.cur) : d.cur}`, t.curTotal || 0], [`Issued ${U.labelYM ? U.labelYM(d.last) : d.last}`, t.lastTotal || 0], ['Priority', pr.priority || ''],
          ...AGE_BUCKETS.map((b, i) => [`Ageing · ${b.label}`, ages[i], d.stock.length ? ages[i] / d.stock.length : '']), ...(d.stock.length > ages.reduce((n, x) => n + x, 0) ? [['Ageing · No date', d.stock.length - ages.reduce((n, x) => n + x, 0), 1 - ages.reduce((n, x) => n + x, 0) / d.stock.length]] : []));
        const L = (ym) => (U.labelYM ? U.labelYM(ym) : ym);
        // 1) Stock + pivot — ageing buckets are added to the stock pivot automatically.
        const sp = pivot(d.stock, (x) => x.agent || '—', (x) => x.cls || 'NA');
        const ageCols = [...AGE_BUCKETS.map((b) => b.label), 'No date'];
        const ap = pivot(d.stock, (x) => x.agent || '—', (x) => (bucketOfAge(x.age) || { label: 'No date' }).label, ageCols);
        const ageMap = new Map(ap.rows.map((r) => [r[0], r.slice(1, 1 + ageCols.length)]));
        if (want('stock')) sheets.push({ name: `Stock pivot${sfx(ch)}`, header: ['Agent', ...sp.cols, 'Total', ...ageCols.map((c) => `Age · ${c}`), 'Age · 6 months + %'], rows: sp.rows.map((r) => { const a = ageMap.get(r[0]) || ageCols.map(() => 0), n = r[r.length - 1]; return [...r, ...a, n ? a[AGE_BUCKETS.length - 1] / n : 0]; }) });
        // the tags to use or call back first, oldest at the top
        const old6 = want('stock') ? d.stock.filter((x) => bucketOfAge(x.age) === AGE_BUCKETS[AGE_BUCKETS.length - 1]) : [];
        if (old6.length) sheets.push({ name: `6 months + tags${sfx(ch)}`, header: AGE_HEAD, rows: old6.slice().sort((x, y) => y.age - x.age).map(ageRowCells) });
        if (want('stock')) sheets.push({ name: `Stock${sfx(ch)}`, header: AGE_HEAD, rows: d.stock.map(ageRowCells) });
        // 2) Current month issuance + pivot, 3) Last month issuance + pivot
        [[d.cur, 'Current', 'cur'], [d.last, 'Last', 'last']].filter((x) => want(x[2])).forEach(([ym, lbl]) => {
          const rows = d.issue.filter((r) => ymOf(r[0]) === ym);
          const ip = pivot(rows, (r) => r[7] || '—', (r) => r[3] || 'NA');
          sheets.push({ name: `${lbl} issuance pivot${sfx(ch)}`.slice(0, 31), header: [`Agent · ${L(ym)}`, ...ip.cols, 'Total'], rows: ip.rows });
          sheets.push({ name: `${lbl} issuance${sfx(ch)}`.slice(0, 31), header: (FF.kpiDetail && FF.kpiDetail.RAW_VIEW && FF.kpiDetail.RAW_VIEW.header) || ['Date', 'Tag ID', 'VRN', 'Class', 'Type', 'VRN type', 'Status', 'Agent', 'Agent ID', 'TL', 'Channel', 'Barcode / serial'], rows: FF.kpiDetail && FF.kpiDetail.RAW_VIEW ? rows.map(FF.kpiDetail.RAW_VIEW.row) : rows });
        });
      });
      sheets.unshift({ name: 'Summary', header: ['Field', 'Value', '% of stock'], rows: summary });
      FF.xlsx.download(`${U.slug(reportName)}-${!parts ? 'full-report' : parts.join('-')}-${U.stamp()}.xlsx`, sheets);
      U.toast(parts ? '✅ Report downloaded' : '✅ Full report downloaded', 'ok');
    } catch (err) {
      U.toast('The report was not created: ' + ((err && err.message) || err), 'err');
    } finally { if (btn) { btn.disabled = false; btn.textContent = old; } }
  }
  // ===== 📈 Growth drill — what is driving growth up / down (agent-wise for a TL, class-wise always) =====
  const growthGrp = (cls) => { const k = String(cls || '').toUpperCase().replace(/\s+/g, ''); return k === 'VC4' ? 'VC4' : k === 'VC20' ? 'VC20' : 'VC5+'; };
  const num = (v) => Number(v) || 0;
  function growthBreakdown(d, pr) {
    const p1 = pr.projT1 || {};
    const cut = Math.max(1, Math.round(num((p1.basis && p1.basis.growthElapsed) || (pr.calc && pr.calc.total && pr.calc.total.elapsed) || 31)));
    const people = new Map(), classes = new Map();
    const touch = (map, key, init) => { if (!map.has(key)) map.set(key, { ...init, curN: 0, lastN: 0, lastFull: 0, curFull: 0 }); return map.get(key); };
    d.issue.forEach((r) => {
      const ym = ymOf(r[0]), day = Number(String(r[0]).slice(8, 10)) || 0;
      if (ym !== d.cur && ym !== d.last) return;
      const p = touch(people, r[8] || r[7] || '—', { name: r[7] || '—', id: r[8] || '' });
      const c = touch(classes, growthGrp(r[3]), { name: growthGrp(r[3]) });
      [p, c].forEach((o) => {
        if (ym === d.cur) { o.curFull += 1; if (day <= cut) o.curN += 1; } else { o.lastFull += 1; if (day <= cut) o.lastN += 1; }
      });
    });
    const status = (o) => (o.curN > 0 && o.lastFull === 0 ? (o.id !== undefined && FF.life && FF.life.isOld(pr.ch, { id: o.id, name: o.name }, d.last) ? 'back' : 'new') : o.curN === 0 && o.lastN > 0 ? 'stopped' : o.curN > o.lastN ? 'up' : o.curN < o.lastN ? 'down' : 'flat');
    const fin = (map) => [...map.values()].map((o) => ({ ...o, delta: o.curN - o.lastN, st: status(o) })).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.curN - a.curN);
    const P = fin(people), C = fin(classes);
    const tot = P.reduce((a, o) => ({ cur: a.cur + o.curN, last: a.last + o.lastN }), { cur: 0, last: 0 });
    return { cut, P, C, tot };
  }
  const GROWTH_ST = { back: '<span class="msp-hl green">↩ Came back</span>', new: '<span class="msp-hl blue">🆕 New</span>', stopped: '<span class="msp-hl red">⏹ Stopped</span>', up: '<span class="msp-hl green">▲ Existing · up</span>', down: '<span class="msp-hl amber">▼ Existing · down</span>', flat: '<span class="msp-hl">= Existing · same</span>' };
  async function openGrowth(ch) {
    const pr = REPORT_CTX.prs[ch];
    if (!pr) { U.toast('The profile is still loading — try again in 2 sec', 'warn'); return; }
    const isTl = /tl$/.test(String(pr.kind || ''));
    FF.app.openDrawer({ kicker: 'Growth drivers', title: pr.name, body: U.spinner('Loading growth data…'), wide: true, loading: true, age: false });
    try {
      // Growth uses issuance only; an unrelated stock/ageing query must not delay the drawer.
      if (FF.lazy && FF.lazy.shellNeed) await FF.lazy.shellNeed(['kpiDetail']);
      const d = await reportData(ch, pr, false);
      const g = growthBreakdown(d, pr);
      const pct = g.tot.last ? ((g.tot.cur - g.tot.last) / g.tot.last) * 100 : null;
      const L = (ym) => (U.labelYM ? U.labelYM(ym, true) : ym);
      const chip = (o) => `<span class="kd-chip">${esc(o.name)} <b>${o.delta > 0 ? '+' : ''}${U.fmt(o.delta)}</b></span>`;
      const ups = g.P.filter((o) => o.delta > 0).slice(0, 6), downs = g.P.filter((o) => o.delta < 0).slice(0, 6);
      const share = (o) => (g.tot.cur - g.tot.last ? `${Math.round((o.delta / (g.tot.cur - g.tot.last)) * 100)}%` : '—');
      const peopleTbl = `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>${isTl ? 'Agent' : 'Agent'}</th><th>ID</th><th>Status</th><th class="num">${esc(L(d.last))} (1–${g.cut})</th><th class="num">${esc(L(d.cur))} (1–${g.cut})</th><th class="num">Change</th><th class="num">Share of change</th><th class="num">Last month full</th></tr></thead><tbody>${g.P.map((o) => `<tr><td><b>${esc(o.name)}</b></td><td>${esc(o.id)}</td><td>${GROWTH_ST[o.st]}</td><td class="num">${U.fmt(o.lastN)}</td><td class="num">${U.fmt(o.curN)}</td><td class="num"><b style="font-size:inherit;display:inline;color:${o.delta > 0 ? '#16a34a' : o.delta < 0 ? '#dc2626' : 'inherit'}">${o.delta > 0 ? '+' : ''}${U.fmt(o.delta)}</b></td><td class="num">${share(o)}</td><td class="num">${U.fmt(o.lastFull)}</td></tr>`).join('') || '<tr><td colspan="8" class="dim">No issuance in these two months</td></tr>'}</tbody></table></div>`;
      const classTbl = `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Class</th><th class="num">${esc(L(d.last))} (1–${g.cut})</th><th class="num">${esc(L(d.cur))} (1–${g.cut})</th><th class="num">Change</th><th class="num">Growth</th></tr></thead><tbody>${['VC4', 'VC20', 'VC5+'].map((k) => g.C.find((o) => o.name === k) || { name: k, curN: 0, lastN: 0, delta: 0 }).map((o) => `<tr><td><b>${esc(o.name)}</b></td><td class="num">${U.fmt(o.lastN)}</td><td class="num">${U.fmt(o.curN)}</td><td class="num">${o.delta > 0 ? '+' : ''}${U.fmt(o.delta)}</td><td class="num">${o.lastN ? U.pctHtml((o.delta / o.lastN) * 100, { decimals: 0 }) : (o.curN ? '<span class="msp-hl blue">new</span>' : '—')}</td></tr>`).join('')}</tbody></table></div>`;
      const newN = g.P.filter((o) => o.st === 'new').length, stopN = g.P.filter((o) => o.st === 'stopped').length;
      const body = `<p class="dim small">Same period compared: days 1–${g.cut} of ${esc(L(d.cur))} vs days 1–${g.cut} of ${esc(L(d.last))}. New = first tags ever. Came back = an old agent with none last month. Stopped = issued last month, none this month.</p>
        <p><b>${U.fmt(g.tot.last)}</b> → <b>${U.fmt(g.tot.cur)}</b> · ${pct === null ? 'no base' : U.pctHtml(pct, { decimals: 1 })} · ${U.fmt(g.P.length)} ${g.P.length === 1 ? 'agent' : 'agents'} · <span class="msp-hl blue">${U.fmt(newN)} new</span> <span class="msp-hl red">${U.fmt(stopN)} stopped</span></p>
        ${isTl && ups.length ? `<h4>▲ Growth is up because of</h4><div class="kd-chips">${ups.map(chip).join('')}</div>` : ''}
        ${isTl && downs.length ? `<h4>▼ Growth is down because of</h4><div class="kd-chips">${downs.map(chip).join('')}</div>` : ''}
        <h4>By class</h4>${classTbl}
        <h4>${isTl ? 'Agent-wise' : 'Agent'} change</h4>${peopleTbl}`;
      const dl = FF.auth.can('export') ? '<button class="btn small" data-msp-growth-xlsx>⬇ Excel</button>' : '';
      FF.app.openDrawer({ kicker: 'Growth drivers', title: `${pr.name} · growth`, sub: `${U.fmt(g.tot.last)} → ${U.fmt(g.tot.cur)}`, body, wide: true, actions: dl, age: false, replace: true });
      const btn = document.querySelector('#drawer-actions [data-msp-growth-xlsx]');
      if (btn) btn.onclick = () => FF.xlsx.download(`growth-${U.slug(pr.name)}-${U.stamp()}.xlsx`, [
        { name: 'Agents', header: ['Agent', 'ID', 'Status', `${L(d.last)} 1-${g.cut}`, `${L(d.cur)} 1-${g.cut}`, 'Change', 'Last month full', 'This month full'], rows: g.P.map((o) => [o.name, o.id, o.st, o.lastN, o.curN, o.delta, o.lastFull, o.curFull]) },
        { name: 'Classes', header: ['Class', `${L(d.last)} 1-${g.cut}`, `${L(d.cur)} 1-${g.cut}`, 'Change'], rows: ['VC4', 'VC20', 'VC5+'].map((k) => { const o = g.C.find((x) => x.name === k) || { lastN: 0, curN: 0, delta: 0 }; return [k, o.lastN, o.curN, o.delta]; }) }
      ]);
    } catch (err) {
      FF.app.openDrawer({ kicker: 'Growth drivers', title: pr.name, body: U.errorBox(err), wide: true, replace: true, age: false });
    }
  }
  document.addEventListener('click', (e) => {
    const gt = e.target && e.target.closest && e.target.closest('[data-msp-growth]');
    if (gt) { e.preventDefault(); e.stopImmediatePropagation(); openGrowth(gt.dataset.mspGrowth).catch(() => {}); }
  }, true);
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    const rep = t.closest('[data-msp-report]');
    const pick = t.closest('[data-msp-rep-part]');
    if (pick) {
      e.preventDefault();
      const menu = pick.closest('.msp-rep-menu'); const btn = menu && menu.previousElementSibling; if (menu) menu.remove();
      const v = pick.dataset.mspRepPart; downloadFullReport(btn && btn.matches('[data-msp-report]') ? btn : null, v === 'all' ? null : v.split(','));
      return;
    }
    if (rep) {
      e.preventDefault();
      const open = rep.nextElementSibling && rep.nextElementSibling.classList.contains('msp-rep-menu');
      document.querySelectorAll('.msp-rep-menu').forEach((m) => m.remove());
      if (open) return;
      const m = document.createElement('div'); m.className = 'msp-rep-menu';
      m.innerHTML = '<button type="button" data-msp-rep-part="all">📦 Full report (everything)</button><button type="button" data-msp-rep-part="stock">📊 Stock + pivot (ageing auto)</button><button type="button" data-msp-rep-part="cur">📅 Current month issuance + pivot</button><button type="button" data-msp-rep-part="last">📆 Last month issuance + pivot</button><button type="button" data-msp-rep-part="stock,cur">📊📅 Stock + Current month</button>';
      rep.insertAdjacentElement('afterend', m);
      return;
    }
    if (!t.closest('.msp-rep-menu')) document.querySelectorAll('.msp-rep-menu').forEach((m) => m.remove());
    const dl = t.closest('[data-msp-age-dl]');
    if (dl) { e.preventDefault(); e.stopPropagation(); const box = dl.closest('[data-msp-age]'); if (box) downloadAgeAll(box).catch((err) => U.toast(String((err && err.message) || err), 'err')); return; }
    const kbox = t.closest('[data-msp-kyc-box]');
    if (kbox) { e.preventDefault(); e.stopPropagation(); try { const sp = JSON.parse(kbox.dataset.mspKycBox); if (FF.kycDetail) FF.kycDetail.open({ title: `${sp.t} · FASTag KYC`, filter: sp.f }); } catch { /* ignore */ } return; }
    const dso = t.closest('[data-dsp-open]');
    if (dso) { e.preventDefault(); e.stopPropagation(); const b = dso.closest('[data-msp-disp-box]'); const [i, k, c] = dso.dataset.dspOpen.split('|'); if (b) openDspStatus(b, Number(i), k, c || ''); return; }
    const dbox = t.closest('[data-msp-disp-box]');
    if (dbox) { e.preventDefault(); e.stopPropagation(); openDispDrawer(dbox); return; }
    const row = t.closest('[data-msp-age-b]');
    if (row) { e.preventDefault(); e.stopPropagation(); const box = row.closest('[data-msp-age]'); if (box) openAgeBucket(box, Number(row.dataset.mspAgeB)); }
  }, true);

  // ===== 🏆 v215 — Agent ranking in TL (score = issuance 50% + sell-through 30% + growth 20%) =====
  const RANK = { sort: 'score', data: {} };
  function rankRows(pr) {
    const c = (pr.calc && pr.calc.total) || {};
    const el = Math.max(1, Number(c.elapsed) || new Date().getDate());
    const m = pr.months || {};
    const lastDays = m.last ? U.daysInMonth(m.last) : 30;
    const list = (pr.agents || []).filter((a) => a && a.name && (a.cur || a.last || a.stockTotal));
    const maxCur = Math.max(1, ...list.map((a) => a.cur || 0));
    const rows = list.map((a) => {
      const rate = a.paceVc4 != null ? num(a.paceVc4) + num(a.paceComm) : (a.cur || 0) / el, lastRate = (a.last || 0) / lastDays;
      const growth = lastRate ? ((rate - lastRate) / lastRate) * 100 : (rate ? 100 : 0);
      const sell = (a.cur || 0) + (a.stockTotal || 0) ? (a.cur || 0) / ((a.cur || 0) + (a.stockTotal || 0)) * 100 : 0;
      const cover = rate ? (a.stockTotal || 0) / rate : null;
      const score = Math.round(((a.cur || 0) / maxCur) * 50 + (sell / 100) * 30 + (Math.max(-100, Math.min(100, growth)) + 100) / 200 * 20);
      return { name: a.name, id: a.id || '', cur: a.cur || 0, last: a.last || 0, stock: a.stockTotal || 0, rate, growth, sell, cover, score, priority: a.priority || '' };
    });
    return rows;
  }
  function rankSorted(rows, by) {
    const k = { score: (x) => -x.score, cur: (x) => -x.cur, growth: (x) => -x.growth, sell: (x) => -x.sell, cover: (x) => (x.cover == null ? 1e9 : x.cover) }[by] || ((x) => -x.score);
    return rows.slice().sort((a, b) => k(a) - k(b) || b.cur - a.cur);
  }
  function rankHtml(ch, pr) {
    const rows = RANK.data[ch] && RANK.data[ch].rows;
    if (!rows || rows.length < 2) return '';
    const by = RANK.sort, list = rankSorted(rows, by), n = list.length;
    const medal = (i) => (i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`);
    const chip = (k, label) => `<button type="button" class="chip${by === k ? ' on' : ''}" data-msp-rank-sort="${k}">${label}</button>`;
    const coverTxt = (x) => (x.cover == null ? (x.stock ? '<span class="badge red">∞ (0 issuance)</span>' : '—') : `${U.fmt(Math.round(x.cover))} days`);
    const body = list.map((x, i) => `<tr class="${i < 3 ? 'msp-rank-top' : i >= n - 3 && n > 6 ? 'msp-rank-bottom' : ''}">
        <td class="num"><b>${medal(i)}</b></td>
        <td><a href="#/masterSearch?q=${encodeURIComponent(x.name)}${x.id ? `&id=${encodeURIComponent(x.id)}` : ''}&ch=${ch}"><b>${esc(x.name)}</b></a>${x.priority ? ` <small class="dim">${esc(x.priority)}</small>` : ''}</td>
        <td class="num"><b>${U.fmt(x.score)}</b><i class="msp-rank-bar" style="--w:${x.score}%"></i></td>
        <td class="num">${U.fmt(x.cur)}</td><td class="num">${U.fmt(x.last)}</td>
        <td class="num">${U.pctHtml ? U.pctHtml(x.growth, { decimals: 0 }) : `${Math.round(x.growth)}%`}</td>
        <td class="num">${U.fmt(x.stock)}</td><td class="num">${U.fmt(Math.round(x.sell))}%</td><td class="num">${coverTxt(x)}</td></tr>`).join('');
    return `<section class="card msp-rank-card" data-msp-rank-ch="${ch}"><div class="card-head"><div>
        <h3>🏆 Agent ranking · ${esc(pr.name)} ki team ${ch === 'gv' ? '🟩 GV' : '🟦 FF'}</h3>
        <p class="dim small">Score (0–100) = Issuance 50% + Stock use (sell-through) 30% + Growth (run-rate vs last month) 20% · 🟩 top 3 · 🟥 bottom 3</p></div>
        <div class="card-right">${FF.auth && FF.auth.can && FF.auth.can('export') ? `<button class="btn small" data-msp-rank-xlsx="${ch}">⬇ Excel</button>` : ''}</div></div>
      <div class="card-body"><div class="chip-row msp-rank-sorts"><span class="dim small">Sort:</span>${chip('score', '🏆 Score')}${chip('cur', '🏷️ Issuance')}${chip('growth', '📈 Growth')}${chip('sell', '🔄 Stock use')}${chip('cover', '⏳ Cover (kam ago)')}</div>
      <div class="table-wrap"><table class="tbl compact msp-rank-tbl"><thead><tr><th>Rank</th><th>Agent</th><th class="num">Score</th><th class="num">MTD</th><th class="num">Last month</th><th class="num">Growth</th><th class="num">Stock</th><th class="num">Stock use</th><th class="num">Cover</th></tr></thead><tbody>${body}</tbody></table></div></div></section>`;
  }
  function paintRank(ch, pr) {
    if (!pr || pr.partial || !/tl$/.test(String(pr.kind || ''))) return;
    RANK.data[ch] = { pr, rows: rankRows(pr) };
    const host = document.getElementById('msp-rank');
    if (!host) return;
    const old = host.querySelector(`[data-msp-rank-ch="${ch}"]`);
    const html = rankHtml(ch, pr);
    if (old) old.outerHTML = html; else host.insertAdjacentHTML(ch === 'ff' ? 'afterbegin' : 'beforeend', html);
  }

  document.addEventListener('click', (e) => {
    const t = e.target; if (!t || !t.closest) return;
    const srt = t.closest('[data-msp-rank-sort]');
    if (srt) { RANK.sort = srt.dataset.mspRankSort; Object.keys(RANK.data).forEach((ch) => { const host = document.getElementById('msp-rank'); const old = host && host.querySelector(`[data-msp-rank-ch="${ch}"]`); if (old) old.outerHTML = rankHtml(ch, RANK.data[ch].pr); }); return; }
    const rx = t.closest('[data-msp-rank-xlsx]');
    if (rx) {
      const d = RANK.data[rx.dataset.mspRankXlsx]; if (!d) return;
      FF.xlsx.download(`${U.slug(d.pr.name)}-agent-ranking-${U.stamp()}.xlsx`, [{ name: 'Ranking', header: ['Rank', 'Agent', 'Agent ID', 'Score', 'MTD', 'Last month', 'Growth %', 'Stock', 'Stock use %', 'Cover (days)', 'Priority'], rows: rankSorted(d.rows, RANK.sort).map((x, i) => [i + 1, x.name, x.id, x.score, x.cur, x.last, Math.round(x.growth), x.stock, Math.round(x.sell), x.cover == null ? '' : Math.round(x.cover), x.priority]) }]);
      return;
    }
  });

  FF.pages.masterSearch = { title: 'Master Search', render: (...a) => { try { if (FF.auth && (FF.auth.isAdmin && FF.auth.isAdmin() || FF.auth.can && (FF.auth.can('addressFF') || FF.auth.can('addressGV')))) addrPackLoad(); } catch { /* optional */ }
    // 💰 v3.125.908 — payout copy warms up as soon as Master Search opens (first search no longer waits for it)
    try { if (payCanSee()) { if (FF.payslip) FF.payslip.warm(); else if (FF.lazy && FF.lazy.inject) FF.lazy.inject('payslip').then(() => FF.payslip && FF.payslip.warm && FF.payslip.warm()).catch(() => {}); } } catch { /* optional */ }
    return pageRender(...a); } };

  /** v3.78 — barcode suggestions (Fastag Mapping ke barcode box ke liye). Barcode ke prefix/beech ke digits se
   *  match; har item me tag ID, agent, TL, class. Full (barcode) index ready na ho to pending:true deta hai. */
  function barcodeSuggest(q, limit) {
    const want = normBar(q);
    const idx = state.full || state.light;
    if (!idx || !idx.bars || !idx.bars.size) { try { warmFull({ barcodes: true }); } catch { /* ignore */ } return { pending: true, items: [] }; }
    if (want.length < 3) return { pending: false, items: [] };
    const cap = Math.max(1, Math.min(30, Number(limit) || 12));
    const items = [];
    const keys = idx.barKeys && idx.barKeys.length ? idx.barKeys : [...idx.bars.keys()];
    const substring = want.length >= 6;
    for (let i = 0; i < keys.length && items.length < cap; i++) {
      const key = keys[i];
      if (!(key.startsWith(want) || (substring && key.includes(want)))) continue;
      const e = idx.bars.get(key); if (!e) continue;
      const pool = e.ff.length ? e.ff : e.gv;
      const r = pool.find((x) => x && (x.agentName || x.agentId)) || pool[0] || {};
      const src = e.ff.length ? 'FF' : 'GV';
      items.push({ barcode: key, tagId: r.tagId || '', agentId: r.agentId || '', agentName: r.agentName || '', tlName: r.tlName || '', cls: r.cls || '', channel: src, owners: e.ff.length + e.gv.length });
    }
    items.sort((a, b) => (b.barcode === want) - (a.barcode === want) || (a.barcode.length - b.barcode.length));
    return { pending: false, items };
  }

  // 🧭 v3.125.1015 — one tag's whole journey is a view of Tag Tracker
  function openTagStory(q) { location.hash = `#/tagTracker${q ? `?q=${encodeURIComponent(q)}` : ''}`; }
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest && e.target.closest('[data-ts-story]');
    if (!b) return;
    e.preventDefault();
    let q = b.dataset.tsStory || '';
    if (!q) { const inp = U.$('#msp-q') || U.$('#master-search-input'); q = inp ? String(inp.value || '').trim() : ''; }
    if (document.getElementById('ms-panel')) closePanel();
    openTagStory(q);
  });

  FF.masterSearch = {
    buildLight, buildFull, warmFull, barcodeSuggest, allPeople, invalidate, search, preferNameMatches, suggestItems, resultsHtml, openPanel, closePanel, openTagStory,
    mountTopbar, openSearchPage, onIndexReady, personByKey, linkedTlFor, teamPeopleFor, _limits: LIMITS,
    gvc: GVC,
    reloadCommission() { GVC.data = null; GVC.failAt = 0; return GVC.load(true); },
    get ready() { return !!(state.light); }, get heavyReady() { return !!(state.full && state.full.fullLoaded); },
    get topbarMounted() { return mountedTopbar; },
    _snap: SNAP, _addr: ADDR_CACHE, _addrPack: ADDR_PACK,
    label: KIND_LABEL
  };
})(window.FF);