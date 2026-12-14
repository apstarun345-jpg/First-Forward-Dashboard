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
  // v3.125.884 — "N days ago" for a YYYY-MM-DD key (U.daysAgoLabel kabhi bana hi nahi tha → strip ka dispatch cell toot jaata)
  const daysAgoOf = (key) => { const d = new Date(`${String(key || '').slice(0, 10)}T00:00:00`); if (Number.isNaN(d.getTime())) return '—'; const t = new Date(); t.setHours(0, 0, 0, 0); return String(Math.max(0, Math.round((t - d) / 86400000))); };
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
          rememberId(p, r.agentId);
          rememberTlId(p, r.tlId);
          rememberTlId(p, r.gvTlId);
          rememberTlId(p, r.supervisorId);
          if (clean(r.agentId)) indexId(r.agentId, { name: clean(r.agentName || r.agentId), kind: 'gv-agent', tl: clean(r.tlName) });
          const tlIds = [r.tlId, r.gvTlId, r.supervisorId].filter((id) => clean(id));
          const tl = clean(r.tlName) ? person(idx, 'gv-tl', r.tlName, '', r.cls, r.tlId || r.gvTlId || r.supervisorId) : null;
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
      return ` <span class="gvc-chip" data-gvc="${esc(this.idOf(id))}|${isTl ? 1 : 0}" data-gvc-mode="chip" title="GV Master · latest commission (product ID se)">${this.inner(id, isTl, 'chip')}</span>`;
    },
    boxHtml(pr, isTl) {
      const id = pr && pr.id;
      if (!id) return '';
      const key = `${esc(this.idOf(id))}|${isTl ? 1 : 0}`;
      return `<div class="mp-kpi msp-kpi k12 gvc-box" title="GV Master · product ID ka latest commission"><small>💸 Commission</small><b class="gvc-val" data-gvc="${key}" data-gvc-mode="val">${this.inner(id, isTl, 'val')}</b><em class="gvc-sub" data-gvc="${key}" data-gvc-mode="sub">${this.inner(id, isTl, 'sub')}</em></div>`;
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
    const eirOnly = () => (kindOf === 'barcode' ? Promise.resolve() : find(e.sheet || 'EIR', [e.tagId, e.agentId, e.agentName, e.tlName, e.cls, e.date, e.vrn], [e.tagId], (row, val, txt) => {
      add(val(row, e.tagId), (en, k) => en.ff.push({ issued: true, vrn: val(row, e.vrn), barcode: k, tagId: val(row, e.tagId), agentId: val(row, e.agentId), agentName: txt(row, e.agentName) || val(row, e.agentId), tlName: txt(row, e.tlName), cls: txt(row, e.cls), allocated: txt(row, e.date), source: 'EIR' }));
    }));
    // 🟩 v3.125.308 — stock not found in = issue ho chuka ho sakta hai. GV Master me sno (barcode) / tag ID se dhoondo —
    //   mile to "✅ Issued" + VRN / customer / date ke saath. (EIR me barcode column nahi hota; hex tag ID par EIR bhi chalta hai.)
    const gm = (c.gv && c.gv.master) || {};
    const gvMasterOnly = () => (!gm.serial && !gm.tagId ? Promise.resolve() : find(gm.tab || 'GV Master', [gm.serial, gm.tagId, gm.vrn, gm.uniqueId, gm.agentName, gm.tlName, gm.cch, gm.vClass, gm.customer, gm.status, gm.date, gm.time, gm.gvUniqueId, gm.gvUniqueName], pick(gm.serial, gm.tagId), (row, val, txt) => {
      add(val(row, gm.serial) || val(row, gm.tagId), (en, k) => en.gv.push({ issued: true, barcode: k, tagId: val(row, gm.tagId), agentId: val(row, gm.uniqueId), agentName: txt(row, gm.agentName) || val(row, gm.uniqueId), tlName: txt(row, gm.tlName), cls: cls(txt(row, gm.cch) || txt(row, gm.vClass)), vrn: txt(row, gm.vrn), customer: txt(row, gm.customer), status: txt(row, gm.status), gvId: txt(row, gm.gvUniqueId), gvName: txt(row, gm.gvUniqueName), allocated: [txt(row, gm.date), txt(row, gm.time)].filter(Boolean).join(' '), source: 'GV Master' }));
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
    return kept.length ? kept : [{ kind: 'cls', kindLabel: 'Filter', label: 'Nothing found for this filter', sub: 'Upar se "All" chip dabao', value: clean(q), none: true }];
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
        q1.calc && q1.calc.total.cover != null ? `⏳ cover ${U.fmt(q1.calc.total.cover, true)} din` : ''
      ].filter(Boolean) : [];
      items.push({
        kind: p.kind.startsWith('gv') ? 'gv' : 'ff',
        kindLabel: KIND_LABEL[p.kind] || p.kind,
        label: p.name,
        sub: [p.sub ? `ID ${p.sub}` : '', GVC.subText(p), tl ? `TL ${p.direct ? (p.directLabel || tl) : tl}` : '', ...extra, !q1 && (p.issuanceN || p.bars.size || p.n) ? `${U.fmt(p.issuanceN || p.bars.size || p.n)} tags` : ''].filter(Boolean).join(' · '),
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
          sub: [`🟦 FF${ff.sub ? ' ' + ff.sub : ''}`, `🟩 GV${gv.sub ? ' ' + gv.sub : ''}`, 'dono platform ka issuance ek saath'].join(' · '),
          value: ff.name, merged: { ff, gv } });
      });
      if (mergedItems.length) items.unshift(...mergedItems.slice(0, 4));
    } catch { /* merge optional */ }
    (r.ids || []).slice(0, 6).forEach((v) => items.push({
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
  const headExtra = (t) => whereBadge(t, ' tg-where-lg') + holdersHtml(t);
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
      return `<div class="ms-kundli-stats ms-prof"><div><small>Stock / priority</small><b class="dim">${loaded ? 'REPORT me is naam row not found' : 'REPORT loading…'}</b></div></div>`;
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
    const pair = (net, gross) => `<span class="sug-pair sug-pair-tight"><span class="sug-result net" title="Required − stock"><small>After stock</small><b class="sug-chip">${U.fmt(net)}</b></span><span class="sug-result gross" title="Run-rate × din, stock ghata kar nahi"><small>W/o stock</small><b class="sug-chip wo">${U.fmt(gross)}</b></span></span>`;
    let sugStats = '';
    if (q1.tagRequired) {
      sugStats = `<div class="ms-sug-full"><small>🏷️ Tags required · ${U.fmt(d.days)} din</small><b><span class="sug-pair sug-pair-tight"><span class="sug-result net"><small>After stock</small><span class="sug-chip direct">🏷️ ${U.fmt(d.sugVc4)} + ${U.fmt(d.sugComm)}</span></span><span class="sug-result gross"><small>W/o stock</small><span class="sug-chip wo">🏷️ ${U.fmt((d.sugVc4Gross || 0) + (d.sugCommGross || 0))}</span></span></span></b></div>`;
    } else if (q1.direct) {
      sugStats = '<div class="ms-sug-full"><small>Suggested dispatch</small><b class="dim">No dispatch</b></div>';
    } else {
      const ct = q1.calc.total;
      sugStats = `<div><small>Sug. VC4 <em>(after stock · w/o stock)</em></small><b>${pair(d.sugVc4, d.sugVc4Gross || 0)}</b></div>
      <div><small>Sug. Comm. <em>(after stock · w/o stock)</em></small><b>${pair(d.sugComm, d.sugCommGross || 0)}</b></div>
      <div class="ms-sug-full"><small>🎯 Dispatch · all tags · ${U.fmt(ct.days)} din</small><b>${pair(ct.net, ct.gross)}</b></div>`;
    }
    return `<div class="ms-kundli-stats ms-prof">
      <div><small>${isTlKind ? 'TL mobile' : 'Mobile'}</small><b>${contacts ? (q1.mobile ? esc(q1.mobile) : '—') : '🔒'}</b></div>
      <div><small>Priority</small><b>${esc(q1.priority || '—')}</b></div>
      ${isTlKind
        ? `<div><small>Stock split (own + agents)</small><b>${splitChips ? 'click karo 👇' : tlStockDetail || U.fmt(q1.stock.total)}</b>${splitChips ? `<em>${splitChips}</em>` : ''}</div>
      <div${` class=\"ms-stat-click\" data-kpi=\"${esc(peopleSpec)}\" title=\"In agents ki poori list\"`}><small>Agents</small><b>${U.fmt(q1.agentCount)}${q1.selfAgent ? ' + TL' : ''}</b>${q1.selfAgent ? `<em>TL own stock separately</em>` : ''}</div>`
        : `<div${q1.tlStock && q1.tlStock.has ? ` class=\"ms-stat-click\" data-kpi=\"${esc(tlStockBaseSpec)}\" title=\"TL stock ki detail\"` : ''}><small>TL ke under stock</small><b>${q1.tlStock && q1.tlStock.has && !p.direct ? U.fmt(q1.tlStock.total) : '—'}</b>${p.direct ? '<em>Direct — no TL</em>' : (splitChips || tlStockDetail ? `<em>${splitChips || tlStockDetail}</em>` : '')}</div>
      <div><small>TL</small><b>${esc((q1.tl && q1.tl.name) ? tlText(q1.tl.name, q1.ch) : (p.direct ? (p.directLabel || 'Direct') : '—'))}</b></div>`}
      ${sugStats}
      <div><small>Run-rate / day <em>(÷ ${U.fmt(q1.calc.total.elapsed)} din)</em></small><b>${U.fmt(q1.calc.total.rate, true)}</b></div>
      <div><small>Cover</small><b>${q1.calc.total.cover != null ? `${U.fmt(q1.calc.total.cover, true)} din` : '—'}</b></div>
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
      first.insertAdjacentHTML('beforebegin', '<section class="ms-section ms-profile-inline"><h3>📊 Poori report</h3><div class="ms-profile-slot"></div></section>');
      const slot = container.querySelector('.ms-profile-inline .ms-profile-slot');
      if (!slot) return;
      if (sr) sr.render(slot, groups[0]);
      else MP().renderInto(slot, res.people[0]);
    } catch { /* ignore */ }
  }
  /** Kai log match hon to card ke neeche usi ka inline report (same FF + GV toggle) — "📂 Yahin poori report". */
  function toggleCardInline(btn) {
    const sr = SR();
    if (!sr || !btn) return;
    const person = personByKey(btn.dataset.msInline);
    const card = btn.closest('.ms-kundli');
    if (!person || !card) return;
    const next = card.nextElementSibling;
    if (next && next.classList && next.classList.contains('ms-card-inline')) { next.remove(); btn.classList.remove('active'); btn.textContent = '📂 Yahin poori report'; return; }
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
        ${MP() && SR() && MP().supports(p) ? `<button class="btn small primary" data-ms-inline="${esc(personKey(p))}">📂 Yahin poori report</button>` : ''}
        ${MP() && MP().supports(p) ? `<button class="btn small${SR() ? '' : ' primary'}" data-ms-profile="${esc(personKey(p))}">📊 Poori report${SR() ? ' (drawer)' : ''}</button>` : ''}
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
        <h3>📊 REPORT data — ek nazar me <span class="dim small">FF → REPORT tab · GV → GV REPORT tab · Summary pages ke same numbers</span></h3>
        <p class="dim small ms-data-note">Har row: <b>Agent · TL · 📦 Stock · 🏷️ Total Issuance · 📅 Last Month</b> — TL rows me stock/issuance = <b>own + agents</b> (rollup). Number par click → detail drawer · row par click → poori report 👇</p>
        ${MP().peopleTableHtml(rows, { id: 'ms-home-data', footer: true, limit: 25, sourceNote: 'Source: FF REPORT / GV REPORT' })}
      </section>` : '';
      parts.push(`${table}<section class="ms-section"><h3>🧑‍💼 Agents & TLs — poori kundli <span class="dim small">${U.fmt(res.people.length)} match</span></h3>
        <div class="ms-kundli-grid">${res.people.slice(0, 24).map(personKundli).join('')}</div></section>`);
    }
    if (res.tags.length) {
      const bcTid = res.tags.slice(0, 60).map((t) => { const f = t.ff[0] || {}, g = t.gv[0] || {}; return `${U.barcode(t.key)}\t${(f.tagId || g.tagId) || ''}`; }).join('\n');
      parts.push(`<section class="ms-section"><h3>🏷️ Tags / barcodes <span class="dim small">${U.fmt(res.tags.length)} match</span> <button type="button" class="cp-btn" data-copy="${esc(bcTid)}" title="Copy barcode + Tag ID" aria-label="Copy barcode and Tag ID">📋 Copy barcode + Tag ID</button></h3>
        <div class="table-wrap tg-wrap"><table class="tbl compact tg-tbl"><thead><tr><th>Barcode / serial</th><th>Tag ID</th><th>FF holder</th><th>FF TL</th><th>FF mapping</th><th>GV holder</th><th>GV TL</th><th>GV unique</th><th>GV mapping</th><th>Class</th><th>Allocated / Issued</th><th>Issued details</th><th>Dispatch date</th><th>Dispatched to</th></tr></thead><tbody>
        ${res.tags.slice(0, 60).map((t) => {
        const f = t.ff[0] || {}, g = t.gv[0] || {};
        const st = tagStatus(t);
        const dash = (v) => { const x = realName(v); return x ? esc(x) : '<span class="dim">—</span>'; };
        const rowCls = st.office ? 'tg-office' : (st.ff.tone === 'green' || st.gv.tone === 'green') ? 'tg-mapped' : 'tg-stock';
        return `<tr class="${rowCls}"><td class="tg-bar"><b>${esc(U.barcode(t.key))}</b></td><td class="tg-tid">${esc((f.tagId || g.tagId) || '—')}</td>
            <td>${dash(f.agentName)}${realName(f.agentId) ? `<small>${esc(f.agentId)}</small>` : ''}</td><td>${dash(tlText(f.tlName, 'ff'))}</td>
            <td><span class="badge ${st.ff.tone}">${esc(st.ff.text)}</span></td>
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
      if (ttl) { Array.prototype.slice.call(ttl.querySelectorAll('.tg-where,.tg-holder')).forEach((x) => x.remove()); if (res.tags && res.tags.length === 1) ttl.insertAdjacentHTML('beforeend', headExtra(res.tags[0])); } } catch { /* title badge optional */ }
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
        res.tags.forEach((tt) => { const f = tt.ff[0] || {}, g = tt.gv[0] || {}; const st = tagStatus(tt); const d = dispText(dispCache.get(bcKey(tt.key))); rows.push(['Tag', U.barcode(tt.key), f.agentName || '', f.tlName || '', g.agentName || '', g.tlName || '', g.gvName || '', f.cls || g.cls || '', st.t, f.allocated || g.allocated || '', 1, d.date === '—' ? '' : d.date, d.name === '—' ? '' : d.name]); });
        res.people.forEach((p) => rows.push(['Person', p.name, KIND_LABEL[p.kind] || p.kind, [...p.tlSet].join(' / '), p.sub || '', '', '', [...p.classMap.keys()].join(' '), '', p.last || '', p.bars.size || p.n || 0, '', '']));
        res.ids.forEach((v) => rows.push(['ID', v.id, v.name || '', KIND_LABEL[v.kind] || v.kind, v.tl || '', '', '', '', '', '', 1, '', '']));
        const totCount = U.sum(rows, (r) => Number(r[10]) || 0);
        rows.push(['Grand Total', `${rows.length} matches`, '', '', '', '', '', '', '', '', totCount, '', '']);
        U.downloadCsv(`master-search-${U.slug(res.q || 'results')}-${U.stamp()}.csv`,
          ['Type', 'Key / Name', 'FF or Agent', 'TL / Role', 'GV holder / ID', 'GV TL', 'GV unique', 'Class', 'Status', 'Allocated / Last', 'Count', 'Dispatch date', 'Dispatched to'], rows);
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
          <input id="master-search-input" class="input" type="search" placeholder="Search agent, TL, ID, barcode… ya sawaal (inactive, top 10, dispatch need)" autocomplete="off"
            aria-label="Global search across First Forward and GV agents, TLs, IDs, barcodes and tag IDs">
          <button class="ms-clear" id="master-search-clear" type="button" title="Clear search" aria-label="Clear search" hidden>✕</button>
          <kbd class="ms-kbd">/</kbd>
        </div>
        <button class="ms-range-btn" id="master-search-range" type="button" title="📅 Open the Date range (from → to) report" aria-label="Date range search">📅</button>
      </div>
      <div class="ms-range-pop" id="ms-range-pop" hidden>
        <b>📅 Range report — from se to tak</b>
        <div class="ms-range-inputs">
          <label>From <input class="input" type="date" id="ms-range-from"></label>
          <label>To <input class="input" type="date" id="ms-range-to"></label>
        </div>
        <div class="ms-range-chips" id="ms-range-chips"></div>
        <div class="ms-range-actions">
          <button class="btn small primary" id="ms-range-go">📊 Report kholo</button>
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
      const row = (x) => `<div class="ms-recent-row"><button type="button" class="ms-recent-go" data-ms-go="${esc(x.label)}">${x.pinned ? '⭐' : '🕘'} ${esc(x.label)}</button><button type="button" class="ms-recent-pin" data-ms-pin="${esc(x.label)}" title="${x.pinned ? 'Pin hatao' : 'Pin karo'}">${x.pinned ? '★' : '☆'}</button></div>`;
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
        { label: 'Last 7 din', from: back(7), to: dk(today) },
        { label: 'This month', from: dk(new Date(today.getFullYear(), today.getMonth(), 1)), to: dk(today) },
        { label: 'Last month', from: dk(new Date(today.getFullYear(), today.getMonth() - 1, 1)), to: dk(new Date(today.getFullYear(), today.getMonth(), 0)) },
        { label: 'Last 30 din', from: back(30), to: dk(today) }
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
            <button class="chip${chFilter === '' ? ' on' : ''}" data-msp-ch="">Both</button>
            <button class="chip${chFilter === 'ff' ? ' on' : ''}" data-msp-ch="ff">FF</button>
            <button class="chip${chFilter === 'gv' ? ' on' : ''}" data-msp-ch="gv">GV</button>
            <span class="ms-register-state" id="msp-state"></span>
          </div>
          <a class="btn small msp-bcr" href="#/barcodeChecker" title="Barcode Checker — range / multiple barcodes">🔢 Barcodes</a>
          <button class="btn small" data-msp-refresh title="Index refresh">↻</button>
          <div class="msp-found" id="msp-found" hidden></div>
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
        ? `<span class="dim small">Open instantly:</span>${list.map(({ p, chs, tl }) => `<button type="button" class="msp-chip" data-msp-name="${esc(p.name)}" data-msp-person="${esc(p.kind + '|' + normId(p.sub || p.id || ''))}">${esc(p.name)}${tl ? ' · TL' : ''}</button>`).join('')}`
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
          { name: 'VC4', values: days.map((d) => d.vc4), color: '#2563eb' },
          { name: 'VC20', values: days.map((d) => d.vc20), color: '#fb923c' },
          { name: 'VC5+', values: days.map((d) => d.vc5p), color: '#c2410c' }
        ]
      }) : '';
      const pct = (n) => (tot('total') ? ` <small class="dim">${Math.round((n / tot('total')) * 100)}%</small>` : '');
      const peak = days.reduce((best, d) => (d.total > (best ? best.total : -1) ? d : best), null);
      const classChips = days.length ? `<div class="msp-trend-sum">
          <span class="msp-tsum vc4"><small>VC4</small><b>${U.fmt(tot('vc4'))}</b>${pct(tot('vc4'))}</span>
          <span class="msp-tsum vc20"><small>VC20</small><b>${U.fmt(tot('vc20'))}</b>${pct(tot('vc20'))}</span>
          <span class="msp-tsum vc5p"><small>VC5+</small><b>${U.fmt(tot('vc5p'))}</b>${pct(tot('vc5p'))}</span>
          <span class="msp-tsum total"><small>🏷️ Total · ${U.fmt(days.length)} din</small><b>${U.fmt(tot('total'))}</b> <small class="dim">avg ${U.fmt(tot('total') / Math.max(1, days.length), true)}/din</small></span>
          ${peak ? `<span class="msp-tsum peak"><small>⭐ Best din</small><b>${esc(U.labelDateKey(`${ym}-${U.pad2(peak.day)}`, true))}</b> <small class="dim">${U.fmt(peak.total)} tags</small></span>` : ''}
        </div>` : '';
      let cum = 0;
      const table = days.length ? `<div class="table-wrap tall"><table class="tbl compact msp-trend-tbl">
        <thead><tr><th>Date</th><th class="num">VC4</th><th class="num">VC20</th><th class="num">VC5+</th><th class="num">Total</th><th class="num">Cumulative</th></tr></thead>
        <tbody>${days.map((d) => { cum += d.total; return `<tr><td><b>${esc(U.labelDateKey(`${ym}-${U.pad2(d.day)}`, true))}</b></td><td class="num">${U.fmt(d.vc4)}</td><td class="num">${U.fmt(d.vc20)}</td><td class="num">${U.fmt(d.vc5p)}</td><td class="num"><b>${U.fmt(d.total)}</b></td><td class="num dim">${U.fmt(cum)}</td></tr>`; }).join('')}</tbody>
        <tfoot><tr class="row-total"><td>${U.fmt(days.length)} din</td><td class="num">${U.fmt(tot('vc4'))}</td><td class="num">${U.fmt(tot('vc20'))}</td><td class="num">${U.fmt(tot('vc5p'))}</td><td class="num">${U.fmt(tot('total'))}</td><td class="num dim">—</td></tr></tfoot></table></div>`
        : `<div class="empty-state">📅 Is ${trend.q ? `naam (<b>${esc(trend.q)}</b>)` : 'filter'} ke liye ${U.labelYM(ym, true)} no issuance found — try another month / channel.</div>`;
      return `<div class="card msp-trend-card"><div class="card-head"><div>
          <h3>📅 Date-wise issuance trend <span class="dim small">· agent ya TL</span></h3>
          <p class="dim small">Enter a name → daily issuance (VC4 · VC20 · VC5+). FF today data arrives tomorrow and the GV row of today is also not shown in this trend — today date is never shown.</p></div>
        <div class="card-right dim small">${trend.q ? `${trend.kind === 'tl' ? '👥' : '👤'} ${esc(trend.q)}${trend.channel ? ` · ${trend.channel === 'gv' ? '🟩 GV' : '🟦 FF'}` : ''}` : `Sab (${trend.channel ? (trend.channel === 'gv' ? '🟩 GV' : '🟦 FF') : 'FF + GV'} · kul ${U.fmt(trendDaily().length)} rows)`}</div></div>
        <div class="card-body">
          <div class="msp-trend-controls">
            <span class="msp-trend-find"><input class="input" id="msp-trend-q" type="search" placeholder="🔎 Enter Agent / TL name (empty = all)" value="${esc(trend.q)}" autocomplete="off" aria-label="Date-wise trend ke liye agent ya TL"></span>
            <span class="msp-trend-kind"><button type="button" class="chip${trend.kind === 'agent' ? ' on' : ''}" data-msp-tkind="agent">🧑‍💼 Agent</button><button type="button" class="chip${trend.kind === 'tl' ? ' on' : ''}" data-msp-tkind="tl">👥 TL (poori team)</button></span>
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
    const sugPair = (net, gross) => `<span class="sug-pair sug-pair-tight"><span class="sug-result net" title="Required − stock"><small>After stock</small><b class="sug-chip">${U.fmt(net)}</b></span><span class="sug-result gross" title="Run-rate × din, stock ghata kar nahi"><small>W/o stock</small><b class="sug-chip wo">${U.fmt(gross)}</b></span></span>`;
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
      if (!li) return ' · <span class="badge amber" title="Is naam ka koi issuance no data mila">🕒 Last active: —</span>';
      const ago = li.days === 0 ? 'aaj' : li.days === 1 ? 'kal' : `${li.days} days ago`;
      const cls = li.days <= 3 ? 'green' : li.days <= 10 ? 'amber' : 'red';
      return ` · <span class="badge ${cls}" title="Latest issuance wala din (${esc(U.fmt(li.qty))} tags)">🕒 Last active: ${esc(U.labelDateKey(li.key))}${li.time ? ` · ${esc(li.time)}` : ''} · ${ago}</span>`;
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
    function kpiStripHtml(pr) {
      if (!pr) return '';
      const isTl = /tl$/.test(String(pr.kind || '')), ch = pr.ch || chOfP(pr);
      const s = pr.stock || {}, t = pr.totals || {}, d = pr.dispatch || {}, ts = pr.tlStock || {}, m = pr.months || {};
      const rcRows = rcRowsFor(pr, ch, isTl);   // 🎨 v3.125.700 — replacement / chassis per class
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
        if (!cur && last) { rate = last / lastDays; basis = 'last month'; }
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
      const expTotal = Math.round((p1 && p1.basis && Number.isFinite(Number(p1.basis.projectedCurrent))) ? Number(p1.basis.projectedCurrent) : (p1 && Number.isFinite(Number(p1.total)) ? Number(p1.total) : 0));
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
      const needRow = (label, cur, last, stock, exp) => {
        let rate = cur / elapsed, basis = '';
        if (!cur && last) { rate = last / lastDays; basis = 'last month'; }
        const need = Math.ceil(rate * sDays);
        return { label, rate, basis, need, stock, exp, dispatch: Math.max(0, need - stock) };
      };
      // Class-wise (TVC): VC4/VC20 · VC5 · VC6 · VC7 · VC12 · VC16 — har class ka apna run-rate, need, stock, final.
      const dl = (() => {
        const list = Array.isArray(pr.classes) ? pr.classes : [];
        const nk = (v) => String(v || '').toUpperCase().replace(/\s+/g, '');
        const groups = (FF.config.tvcGroups || []).map((g) => ({ label: String(g.tvc) === '4' ? 'VC4 / VC20' : `VC${g.tvc}`, set: new Set([...(g.cch || []).map(nk), `VC${g.tvc}`]) }));
        if (!list.some((x) => num(x.stock) || num(x.cur) || num(x.last)) || !groups.length) {
          return [needRow('VC4 / VC20', curA, num(la.A), num(stk.A), expA), needRow('VC5+', curB, num(la.B), num(stk.B), expB)];
        }
        if (!groups.some((g) => g.set.has('VC20'))) { const g4 = groups.find((g) => g.set.has('VC4')); if (g4) g4.set.add('VC20'); }
        const rows = groups.map((g) => {
          let st = 0, cu = 0, l = 0;
          list.forEach((x) => { if (g.set.has(nk(x.cls))) { st += Math.max(0, num(x.stock)); cu += Math.max(0, num(x.cur)); l += Math.max(0, num(x.last)); } });
          return needRow(g.label, cu, l, st, 0);
        });
        const known = new Set(groups.flatMap((g) => [...g.set]));
        let st = 0, cu = 0, l = 0;
        list.forEach((x) => { if (!known.has(nk(x.cls))) { st += Math.max(0, num(x.stock)); cu += Math.max(0, num(x.cur)); l += Math.max(0, num(x.last)); } });
        if (st || cu || l) rows.push(needRow('Other', cu, l, st, 0));
        return rows;
      })();
      const dSum = (k) => dl.reduce((n, x) => n + x[k], 0);
      const dFinal = (n) => `<span class="msp-dt-pill ${n ? 'red' : 'green'}">${U.fmt(n)}</span>`;
      const sugBody = `<div class="msp-dtable-wrap"><table class="msp-dtable"><thead><tr><th>Class</th><th>Need</th><th>Stock</th><th>Final</th></tr></thead><tbody>
        ${dl.map((x) => `<tr${x.need || x.stock ? '' : ' class="zero"'}><td><span class="msp-dt-cls cg-tag cg-${((/VC\d+/i.exec(String(x.label)) || ['other'])[0]).toLowerCase()}">${esc(x.label)}</span></td><td title="${esc(`${U.fmt(x.rate, true)}/day × ${U.fmt(sDays)} din${x.basis ? ' (last month run-rate)' : ''}`)}">${U.fmt(x.need)}${x.basis ? '<sup>*</sup>' : ''}</td><td>${U.fmt(x.stock)}</td><td>${dFinal(x.dispatch)}</td></tr>`).join('')}
        <tr class="tot"><td>Total</td><td>${U.fmt(dSum('need'))}</td><td>${U.fmt(dSum('stock'))}</td><td>${dFinal(dSum('dispatch'))}</td></tr></tbody></table></div>`;
      const sug = box('k4', `🎯 Dispatch · ${U.fmt(sDays)} din`, sugBody,
        `Need = run-rate/day × ${U.fmt(sDays)} din (Settings) · Final = Need − Stock${dl.some((x) => x.basis) ? ' · * last month run-rate' : ''} · month-end expected ${U.fmt(expA + expB)}${pr.direct ? ` · ${esc(pr.directLabel || 'Direct')}` : ''}`, spec('mtd', m.cur));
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
        ? `<p class="dim small msp-kpi-note">⚠️ ${ch === 'gv' ? 'GV REPORT' : 'REPORT'} tab me is ${isTl ? 'TL' : 'agent'} row not found — stock / priority did not come from the sheet (check the name spelling); issuance is from the tag ledger (EIR).</p>` : '';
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
            attr: `data-cls="${esc(o.label)}" data-kpi="${esc(spec2(scope, ym, o.cls.join(',') || o.label))}" data-kpi-title="${esc(`${title} · ${o.label}`)}" title="${esc(o.label + (o.cls.length ? ' = ' + o.cls.join(' + ') : '') + ' · click = rows')}" style="cursor:pointer"`
          }));
        };
        const l2d = (typeof last2 !== 'undefined' && last2 && last2.ym2 && last2.tot > 0) ? last2 : null;
        const mkL2 = () => {
          const m2 = new Map();
          Object.entries(l2d.map || {}).forEach(([cls, v]) => { const n = Number(v) || 0; if (n <= 0) return; const b = bucketOf(cls), o = m2.get(b) || { label: b, value: 0, cls: [] }; o.value += n; if (!o.cls.includes(cls)) o.cls.push(cls); m2.set(b, o); });
          return [...m2.values()].sort((x, y) => y.value - x.value).map((o) => ({
            label: o.label, value: o.value,
            attr: `data-cls="${esc(o.label)}" data-kpi="${esc(spec2('month', l2d.ym2, o.cls.join(',') || o.label))}" data-kpi-title="${esc(`Month before last · ${o.label}`)}" title="${esc(o.label + (o.cls.length ? ' = ' + o.cls.join(' + ') : '') + ' · click = rows')}" style="cursor:pointer"`
          }));
        };
        const one = (title, items, sub, icon) => {
          const tot = items.reduce((a, x) => a + (Number(x.value) || 0), 0);
          return `<section class="v4-card v4-donut-card"><div class="v4-donut-h"><span class="v4-donut-ico">${icon || '🏷️'}</span><b>${esc(title)}</b><span>tap = rows</span></div><div class="v4-donut-b">${items.length ? C.donut({ items, size: 150, subtitle: sub, title: U.fmt(tot) }) : '<div class="empty">No data</div>'}</div></section>`;
        };
        return `<div class="v4-donuts">${l2d ? one(`Month before last · ${ymLabel(l2d.ym2)}`, mkL2(), 'tags', '🗓️') : ''}${one(`Last month${mm.last ? ` · ${ymLabel(mm.last)}` : ''}`, mk('last', 'month', mm.last, 'Last month'), 'tags', '📅')}${one(`This month${mm.cur ? ` · ${ymLabel(mm.cur)}` : ''}`, mk('cur', 'mtd', mm.cur, 'This month'), 'tags', '🏷️')}${one(isTl ? 'Team stock in hand' : 'Stock in hand', mk('stock', 'stock', '', 'Stock in hand'), 'in stock', '📦')}</div>`;
      })();
      // v3.125.186 — Direct agent ka koi TL nahi: pehle yahan saare "Direct" agents ka joda hua stock (jaise 617) "TL ke under stock" ban kar dikhta tha
      // 🧭 v3.125.879 — profile v2 (approved mockup, 13 Dec): month table · all-classes table · what to do now · who to call
      const v2Months = (() => {
        try {
          const curMap = clsSumsFor(pr, 'cur', m.cur), lastMap = clsSumsFor(pr, 'last', m.last);
          const rc = (ym) => { const o = rcSums(rcRows, { ym }); return { rep: v2Sum(o.rep), cha: v2Sum(o.cha) }; };
          const rcCur = rc(m.cur), scale = num(t.curTotal) > 0 ? expTotal / num(t.curTotal) : 0;
          const l2Growth = l2 && num(t.lastTotal) > 0 ? ((num(t.lastTotal) - l2.tot) / l2.tot) * 100 : null;
          const rows = [
            { label: m.cur ? ymLabel(m.cur) : 'This month', sub: `${U.fmt(elapsed)} d`, map: Object.keys(curMap).length ? curMap : curBins, total: num(t.curTotal), ...rcCur, vs: growthNum, spec: spec('mtd', m.cur), cur: true },
            expTotal ? { label: 'Month-end est.', map: Object.keys(expMap).length ? expMap : expSplit, total: expTotal, rep: Math.round(rcCur.rep * scale), cha: Math.round(rcCur.cha * scale), vs: projectedGrowthNum, est: true } : null,
            { label: m.last ? ymLabel(m.last) : 'Last month', map: lastMap, total: num(t.lastTotal), ...rc(m.last), vs: l2Growth, spec: spec('month', m.last) },
            l2 ? { label: ymLabel(l2.ym2), map: l2.map, total: l2.tot, ...rc(l2.ym2), vs: null, spec: spec('month', l2.ym2) } : null
          ].filter(Boolean);
          return v2MonthTable(rows, `${m.cur ? esc(ymLabel(m.cur)) : 'This month'} "vs prev" compares the same days of ${m.last ? esc(ymLabel(m.last)) : 'last month'}. Replacement and chassis are already inside the totals.`);
        } catch { return ''; }
      })();
      const v2Classes = (() => {
        try {
          const cols = [];
          if (l2) cols.push({ label: ymLabel(l2.ym2), map: l2.map, spec: spec('month', l2.ym2) });
          cols.push({ label: m.last ? ymLabel(m.last) : 'Last month', map: clsSumsFor(pr, 'last', m.last), spec: spec('month', m.last) });
          cols.push({ label: `${m.cur ? ymLabel(m.cur) : 'This month'} MTD`, map: clsSumsFor(pr, 'cur', m.cur), spec: spec('mtd', m.cur) });
          cols.push({ label: 'Stock', map: clsSums(pr.classes, 'stock', true), spec: spec('stock') });
          return v2ClassTable(cols);
        } catch { return ''; }
      })();
      const v2Todo = (() => {
        try {
          const items = [];
          const sendAll = dSum('dispatch'), stockAll = num(s.total);
          const hot = dl.filter((x) => x.dispatch > 0).sort((a, b) => b.dispatch - a.dispatch);
          if (hot.length) items.push(['red', `Send <b>${U.fmt(sendAll)}</b> tags for the next ${U.fmt(sDays)} days (${hot.slice(0, 3).map((x) => `${esc(x.label)} ${U.fmt(x.dispatch)}`).join(', ')}).`]);
          else if (stockAll > 0) items.push(['green', `No dispatch needed for the next ${U.fmt(sDays)} days${c.cover != null ? `: stock covers about <b>${U.fmt(Math.round(c.cover))} days</b>` : ''}.`]);
          if (growthNum !== null && growthNum <= -10) items.push(['red', `Issuance is down <b>${Math.abs(growthNum).toFixed(1)}%</b> against the same days of ${m.last ? esc(ymLabel(m.last)) : 'last month'}.`]);
          else if (growthNum !== null && growthNum >= 10) items.push(['green', `Issuance is up <b>${growthNum.toFixed(1)}%</b> against the same days of ${m.last ? esc(ymLabel(m.last)) : 'last month'}.`]);
          if (isTl && teamRows.length) {
            const idle = teamRows.filter((a) => !num(a.cur) && num(a.stockTotal) > 0);
            const idleStock = idle.reduce((a, x) => a + num(x.stockTotal), 0);
            if (idle.length) items.push(['amber', `<b>${U.fmt(idle.length)}</b> agents with no tag this month hold <b>${U.fmt(idleStock)}</b> tags. Calling the biggest holders first frees the most stock.`]);
          } else if (wd && elapsed > wd && num(t.curTotal) > 0) {
            items.push(['amber', `No tag on <b>${U.fmt(elapsed - wd)}</b> of ${U.fmt(elapsed)} days this month.`]);
          } else if (!num(t.curTotal) && stockAll > 0) {
            items.push(['red', `No tag issued this month while <b>${U.fmt(stockAll)}</b> tags are in stock.`]);
          }
          return v2TodoHtml(items.slice(0, 4));
        } catch { return ''; }
      })();
      const v2Call = isTl ? v2CallHtml(teamRows, ch) : '';
      // v3.125.880 — mockup Overview tiles: active agents · idle stock (TL only)
      const v3TeamTiles = (() => {
        try {
          if (!isTl || !teamRows.length) return '';
          const idle = teamRows.filter((a) => !num(a.cur) && num(a.stockTotal) > 0);
          const idleStock = idle.reduce((sum, a) => sum + num(a.stockTotal), 0);
          const stockAll = num(s.total);
          return `${box('k2', '🟢 Active agents', `${U.fmt(teamActive)} <small class="dim">/ ${U.fmt(teamRows.length)}</small>`, `<span class="msp-mini-tail">${U.fmt(teamNoMtd)} issued nothing this month</span>`, peopleSpec)}${box('k11', '😴 Idle stock', U.fmt(idleStock), `<span class="msp-mini-tail">with ${U.fmt(idle.length)} inactive agents${stockAll ? ` (${Math.round(idleStock * 100 / stockAll)}% of stock)` : ''}</span>`, peopleSpec)}`;
        } catch { return ''; }
      })();
      const tsOk = !!(ts && ts.has && !pr.direct);
      // ═══════════════════ 🎯 v4 mockup (approved 13 Dec 2026) — har number real data se ═══════════════════
      const ownOnly = V4.scopeOwn && isTl;
      const gp = (v) => (v == null || !Number.isFinite(Number(v)) ? '<span class="v4-dim">—</span>' : `<span class="${Number(v) < 0 ? 'v4-dn' : 'v4-up'}">${Number(v) < 0 ? '▼' : '▲'} ${Math.abs(Number(v)).toFixed(1)}%</span>`);
      const lastLab = m.last ? ymLabel(m.last) : 'last month';
      const mon = (ym) => { try { const yp = U.ymParts(ym); return new Date(2000, yp.m - 1, 1).toLocaleString('en-US', { month: 'short' }); } catch { return ''; } };
      const lastLabS = m.last ? mon(m.last) : 'last';
      const cmpDays = p1 && p1.basis && p1.basis.growthElapsed ? p1.basis.growthElapsed : elapsed;
      const cmpVal = p1 && p1.comparableLast != null ? p1.comparableLast : (p1 && p1.basis && p1.basis.comparableLast);
      const cmpLast = Number(cmpVal) > 0 ? `(${U.fmt(cmpVal)})` : '';   // "(0)" next to a % change read as wrong data
      const lastMap = rcMap(clsSumsFor(pr, 'last', m.last), (bins.last && (num(bins.last.VC4) || num(bins.last.VC20) || num(bins.last['VC5+']))) ? bins.last : (cb.last || { VC4: t.lastVc4, 'VC5+': t.lastComm }), t.lastTotal);
      const splitTxt = (mp) => [mp.VC4 ? `VC4 ${U.fmt(mp.VC4)}` : '', mp.VC20 ? `VC20 ${U.fmt(mp.VC20)}` : '', mp['VC5+'] ? `VC5+ ${U.fmt(mp['VC5+'])}` : ''].filter(Boolean).join(' · ');
      const gLines = [
        `<span class="v4-growth-line"><span>MTD vs same days</span>${gp(growthNum)}</span>`,
        `<span class="v4-growth-line"><span>Month-end vs ${esc(lastLabS)}</span>${gp(projectedGrowthNum)}</span>`,
        l2 ? `<span class="v4-growth-line"><span>Month-end vs ${esc(mon(l2.ym2))}</span>${gp(growthVsL2)}</span>` : ''
      ].join('');
      const coverDin = c.cover != null ? Math.round(c.cover) : null;
      const fin = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
      const finT = (x) => (x != null && typeof x === 'object' ? fin(x.total) : fin(x));   // tlStock.own / .agents are { total, … } objects
      const tlOwn = pr.tlStock ? finT(pr.tlStock.own) : null;
      const tlAg = pr.tlStock ? finT(pr.tlStock.agents) : null;
      const stockVal = ownOnly && tlOwn != null ? tlOwn : s.total;
      // ── KPI row 1 (5 cards) ──────────────────────────────────────────────
      const kpiRow1 = `<div class="v4-kpis">
        ${box('k6 v4k-navy', `${m.cur ? ymLabel(m.cur) : 'This month'} · MTD`, U.fmt(t.curTotal), `${gp(growthNum)}<span class="v4-vs"> vs ${esc(lastLabS)} same ${U.fmt(cmpDays)} days ${cmpLast}</span>${isTl ? '' : ` · <span class="v4-wd">worked ${U.fmt(wd)} of ${U.fmt(Math.max(elapsed, wd))} days</span>`}`, spec('mtd', m.cur))}
        ${box('k8', `Last month${m.last ? ` · ${esc(ymLabel(m.last))}` : ''}`, U.fmt(t.lastTotal), `${splitTxt(lastMap)}${l2 ? ` · ${esc(ymLabel(l2.ym2))} was ${U.fmt(l2.tot)}` : ''}`, spec('month', m.last))}
        ${box(`k0 ${isTl ? 'v4k-red' : 'v4k-green'}`, 'Growth', `<span class="v4-growth-big">${growthNum == null ? '—' : `${growthNum < 0 ? '▼' : '▲'} ${Math.abs(growthNum).toFixed(1)}%`}</span>`, gLines, null, `data-kpi="${esc(spec('mtd', m.cur))}" data-msp-growth="${ch}"`)}
        ${box('k10 v4k-blue', 'Month–end est.', U.fmt(expTotal), `run-rate ${U.fmt(c.rate, true)} / day × ${U.fmt(U.daysInMonth(m.cur || U.reportYm()))} days${!isTl && num(t.lastTotal) > 0 && projectedGrowthNum != null ? ` · ${esc(lastLabS)} full ${U.fmt(t.lastTotal)} → <b class="${projectedGrowthNum < 0 ? 'v4-dn' : 'v4-up'}">${projectedGrowthNum >= 0 ? '+' : ''}${Math.round(projectedGrowthNum)}%</b>` : ''}`, spec('mtd', m.cur))}
        ${box('k1 v4k-teal', isTl ? 'Team stock' : 'Stock in hand', U.fmt(stockVal), isTl
          ? (tlOwn != null
            ? `TL own ${U.fmt(tlOwn)} + agents ${U.fmt(tlAg != null ? tlAg : Math.max(0, s.total - tlOwn))} · ${coverDin != null ? `~${U.fmt(coverDin)} days` : ''}`
            : `team total ${U.fmt(s.total)} · ${coverDin != null ? `~${U.fmt(coverDin)} days` : ''}`)
          : `lasts ~${U.fmt(coverDin)} days · ${U.fmt(c.rate, true)} / day`, spec('stock'))}
      </div>`;
      // ── KPI row 2 (3 cards) ──────────────────────────────────────────────
      const idleList = isTl ? teamRows.filter((a) => !num(a.cur) && num(a.stockTotal) > 0) : [];
      const idleStock = idleList.reduce((x, a) => x + num(a.stockTotal), 0);
      const stockAll = num(s.total);
      const idlePct = stockAll ? Math.round(idleStock * 100 / stockAll) : 0;
      // profile me allocation date nahi aati — search index ki person row me hoti hai (wahi jo strip dikhata hai)
      const agLastDisp = isTl ? '' : (pr.last || (() => {
        try {
          const idx = state.full || state.light; const nk = normName(pr.name), pid = normId(pr.id || pr.sub || ''); let best = '';
          if (idx && idx.people) for (const p of idx.people.values()) {
            if (!p || !p.last || isTlP(p) || chOfP(p) !== ch || normName(p.name) !== nk) continue;
            if (pid && p.sub && normId(p.sub) !== pid) continue;
            if (String(p.last) > best) best = String(p.last);
          }
          return best;
        } catch { return ''; }
      })());
      const kpiRow2 = `<div class="v4-kpis row2">
        ${isTl
          ? box('k2 v4k-white-o', 'Active agents', `${U.fmt(teamActive)} <span class="v4-sub-of">/ ${U.fmt(teamRows.length)}</span>`, `${U.fmt(teamNoMtd)} issued nothing this month`, peopleSpec)
          : box('k4 v4k-white-o', 'Dispatch need · 30 d', U.fmt(dSum('dispatch')), `need ${U.fmt(dSum('need'))} · stock ${U.fmt(dSum('stock'))}`)}
        ${isTl
          ? box('k11 v4k-red', 'Idle stock', U.fmt(idleStock), `with ${U.fmt(idleList.length)} inactive agents${stockAll ? ` (${idlePct}%)` : ''}`, peopleSpec)
          : `<div class="msp-kpi v4k-red kpi-clickable" data-v4-oldstock="${esc(JSON.stringify(ageScopeOfPr(pr, isTl, ch)))}" data-v4-scroll="stk" role="button" tabindex="0"><small>Stock 6 months +</small><b data-v4-oldstock-v>…</b><em data-v4-oldstock-s>of stock is old</em></div>`}
        ${isTl
          ? box('k4 v4k-white2', 'Dispatch need · 30 d', U.fmt(dSum('dispatch')), `need ${U.fmt(dSum('need'))} · stock ${U.fmt(dSum('stock'))}`)
          : box('kld v4k-white2', 'Last dispatch', agLastDisp ? esc(U.labelDateKey(agLastDisp)) : '—', agLastDisp ? `${esc(daysAgoOf(agLastDisp))} days ago · tap for all dispatches` : 'tap for all dispatches', null, `data-v4-scroll="stk"`)}
      </div>`;
      // ── Team health (TL) ─────────────────────────────────────────────────
      const laDays = (str0) => {
        const str = String(str0 || '');
        if (!str) return null;
        if (/today/i.test(str)) return 0;
        let x = str.match(/(\d+(?:\.\d+)?)\s*month/i); if (x) return Math.round(parseFloat(x[1]) * 30);
        x = str.match(/(\d+(?:\.\d+)?)\s*day/i); if (x) return Math.round(parseFloat(x[1]));
        return null;
      };
      const v4TeamHealth = (() => {
        if (!isTl || !teamRows.length) return '';
        const total = teamRows.length;
        const act = [], b1 = [], b2 = [], b3 = [], degr = [], high = [];
        const elR = Math.max(1, num((pr.calc && pr.calc.total && pr.calc.total.elapsed)) || new Date().getDate());
        const lastDaysR = m.last ? U.daysInMonth(m.last) : 30;
        for (const a of teamRows) {
          const cu = num(a.cur), la = num(a.last);
          const rate = cu / elR, lastRate = la / lastDaysR;   // same-days run-rate se growth (mockup jaisa)
          if (lastRate > 0) { const g2 = ((rate - lastRate) / lastRate) * 100; if (g2 < 0) degr.push(a); else if (g2 >= 20) high.push(a); }
          if (cu > 0) act.push(a);
        }
        // inactive buckets = same month logic as the Team segment tiles (last month issued → 1 month · month before → 2 · older/never → 3+).
        // Pehle "lastActive" text parse hota tha jo zyada tar khali tha → sab "Inactive this month" me chale jaate the.
        const segG = segX && segX.g;
        if (segG) {
          const pick = (rows) => rows.filter((r) => !r.a.isTl).map((r) => r.a);
          b1.push(...pick(segG.inMonth)); b2.push(...pick(segG.in2)); b3.push(...pick(segG.in3));
        } else {
          for (const a of teamRows) {
            if (num(a.cur) > 0) continue;
            const dd = laDays(a.lastActive);
            if (num(a.last) > 0) b1.push(a); else if (dd != null && dd < 60) b2.push(a); else b3.push(a);
          }
        }
        V4.buckets = { act, b1, b2, b3, degr, high, all: teamRows };
        const pctOf = (n) => (total ? Math.round(n * 100 / total) : 0);
        const seg = `<div class="v4-segbar">${act.length ? `<i class="s1" style="flex:${act.length}"></i>` : ''}${b1.length ? `<i class="s2" style="flex:${b1.length}"></i>` : ''}${b2.length ? `<i class="s3" style="flex:${b2.length}"></i>` : ''}${b3.length ? `<i class="s4" style="flex:${b3.length}"></i>` : ''}</div>`;
        const tile = (cls, key, label, n2) => `<button type="button" class="v4-th-tile ${cls}" data-v4-agents="${key}"><small>${label}</small><b>${U.fmt(n2)} <span>${pctOf(n2)}%</span></b></button>`;
        const top3 = (typeof teamTop3 !== 'undefined' ? teamTop3 : []) || [];
        return `<div class="v4-card tint-green"><div class="v4-card-h"><b>Team health · ${U.fmt(total)} agents</b><span>tap a box → its agents</span></div><div class="v4-card-b">
          ${seg}
          <div class="v4-th-grid">${tile('g', 'act', 'Active this month', act.length)}${tile('a', 'b1', 'Inactive 1 month', b1.length)}${tile('r', 'b2', 'Inactive 2 months', b2.length)}${tile('s', 'b3', 'Inactive 3+ months', b3.length)}${tile('r', 'degr', 'De-growth', degr.length)}${tile('b', 'high', 'High growth ≥ 20%', high.length)}</div>
          <div class="v4-th-foot">Stock: <b>${U.fmt(teamStockHolders)}</b> agents hold stock · <b>${U.fmt(Math.max(0, total - num(teamStockHolders)))}</b> have none${top3.length ? ` · top 3 by MTD tags: ${top3.map((a) => `${esc(a.name)} ${U.fmt(num(a.cur))}`).join(' · ')}` : ''}</div>
        </div></div>`;
      })();
      // ── All agents card (TL) ─────────────────────────────────────────────
      const v4AllAgents = isTl ? `<div class="v4-card"><div class="v4-card-h"><b>All agents table</b><span>TL own row separate</span></div><div class="v4-card-b">
        <p class="v4-agents-copy">Every agent with stock, MTD, last month, growth, cover and priority, plus the TL's own row kept separate. Own + agents = TL total, so nothing is counted twice.</p>
        <div class="v4-agents-btns"><button type="button" class="btn" data-v4-agents="all">Open all ${U.fmt(teamRows.length)} agents</button>${FF.auth && FF.auth.can && FF.auth.can('export') ? `<button type="button" class="btn" data-msp-rank-xlsx="${ch}">Excel</button>` : ''}</div>
      </div></div>` : '';
      // ── Dec day-by-day chart ─────────────────────────────────────────────
      const v4Days = (() => {
        try {
          const ym = m.cur || U.reportYm();
          const n = U.daysInMonth(ym);
          let rows = [];
          if (ch === 'gv' && FF.gv && FF.gv.liveDailyRows) { try { rows = FF.gv.liveDailyRows() || []; } catch { rows = []; } }
          if (!rows.length) rows = (FF.store && FF.store.get && FF.store.get('daily')) || [];
          const nk = normName(pr.name), pid = normId(pr.id || pr.sub || '');
          const mine = (r) => {
            const aid = normId(r.agentId || '');
            if (isTl) return normName(r.tlName || '') === nk || (pid && aid && normId(r.tlId || '') === pid);
            if (pid && aid && aid.length === pid.length) return aid === pid;
            return normName(r.agentName || '') === nk;
          };
          const days = Array.from({ length: n }, () => 0);
          let pmTot = 0;
          const pm = U.prevMonthKey(ym);
          for (const r of rows) {
            if (!(Number(r.n) > 0) || !mine(r)) continue;
            if (r.ym === pm) { pmTot += Number(r.n) || 0; continue; }
            if (r.ym !== ym) continue;
            const dd = Number(r.day) || Number(String(r.key || '').slice(8, 10));
            if (dd >= 1 && dd <= n) days[dd - 1] += Number(r.n) || 0;
          }
          const el = Math.max(1, Math.min(n, elapsed || new Date().getDate()));
          const shown = days.slice(0, el);
          const pmDays = pm ? U.daysInMonth(pm) : 30;
          const prevAvg = pmTot > 0 ? pmTot / pmDays : 0;
          const thr = prevAvg > 0 ? Math.max(1, Math.floor(prevAvg * 0.6)) : 0;
          const maxV = Math.max(1, ...shown, prevAvg);
          const low = (v) => v === 0 || (thr > 0 && v < thr);
          const lastIdx = shown.length - 1;
          const active = shown.filter((x) => x > 0).length;
          const bars = shown.map((v, i) => `<div class="v4-days-col${low(v) ? ' low' : ''}${i === lastIdx ? ' last' : ''}" title="${esc(`${i + 1} ${ymLabel(ym)}: ${U.fmt(v)} tags`)}"><i style="height:${Math.max(2, Math.round((v / maxV) * 100))}%"></i></div>`).join('');
          const labs = shown.map((v, i) => `<span class="${low(v) ? 'low' : ''}">${i + 1}</span>`).join('');
          const vals = shown.map((v) => `<span class="${low(v) ? 'low' : ''}">${U.fmt(v)}</span>`).join('');
          const zero = shown.map((v, i) => (v === 0 ? i + 1 : 0)).filter(Boolean);
          const bestI = shown.indexOf(Math.max(...shown));
          const note = isTl
            ? `Dashed line = ${esc(lastLab)} average ${prevAvg ? U.fmt(Math.round(prevAvg)) : '—'} / day · red = under ${U.fmt(thr)}`
            : `Best: ${bestI >= 0 ? `${bestI + 1} ${ymLabel(ym)} · ${U.fmt(shown[bestI])}` : '—'}${zero.length ? ` · no tag on ${zero.join(', ')}` : ''}`;
          return `<div class="v4-card"><div class="v4-card-h"><b>${esc(ymLabel(ym))} · ${isTl ? 'team day by day' : 'day by day'}</b><span>${isTl ? `${esc(lastLab)} avg ${prevAvg ? U.fmt(Math.round(prevAvg)) : '—'} / day` : `${U.fmt(active)} of ${U.fmt(el)} days active`}</span></div>
            <div class="v4-card-b"><div class="v4-days">
              <div class="v4-days-bars">${prevAvg > 0 ? `<div class="v4-days-avg" style="top:${Math.round((1 - prevAvg / maxV) * 100)}%"></div>` : ''}${bars}</div>
              <div class="v4-days-labels">${labs}</div>
              <div class="v4-days-vals">${vals}</div>
            </div><p class="v4-note">${note}</p></div></div>`;
        } catch { return ''; }
      })();
      // ── Team stock / Stock in hand (age bar async) ───────────────────────
      const ageSegs = '<div class="v4-age-bar"><i style="flex:1"></i><i style="flex:1"></i><i style="flex:1"></i><i style="flex:1"></i><i style="flex:1"></i></div>';
      const ageLegend = `<div class="v4-age-legend">${AGE_BUCKETS.map((b, i) => `<span class="${i === 4 ? 'old' : ''}"><i style="background:${['#64748b', '#14b8a6', '#2563eb', '#f97316', '#ef4444'][i]}"></i>${esc(b.label)} <b data-v4-age-n="${i}">…</b></span>`).join('')}</div>`;
      const v4Stock = (() => {
        const scopeAttr = `data-v4-age="${esc(JSON.stringify(ageScopeOfPr(pr, isTl, ch)))}"`;
        if (!isTl) {
          return `<div class="v4-card"><div class="v4-card-h"><b>Stock in hand</b><span>${coverDin != null ? `~${U.fmt(coverDin)} days` : ''}</span></div><div class="v4-card-b" ${scopeAttr}>
            ${ageSegs}${ageLegend}<p class="v4-note">Age = days since allocation. Tap the KPI card for the 6-month+ list.</p></div></div>`;
        }
        const stMap = clsSums(pr.classes, 'stock', false);
        const tone = { VC4: 't4', VC20: 't20', VC5: 't5', VC6: 't6', VC7: 't7', VC12: 't12', VC16: 't16' };
        const keys = [...CLS7].filter((k) => num(stMap[k]) > 0);
        if (num(stMap.Other)) keys.push('Other');
        const tiles = keys.map((k) => `<button type="button" class="v4-stk-tile ${tone[k] || 'to'}" data-kpi="${esc(`${spec('stock')}&cls=${encodeURIComponent(k === 'Other' ? 'Other' : rcClsList(k).join(','))}`)}"><small>${esc(k)}</small><b>${U.fmt(stMap[k])}</b></button>`).join('');
        let actStock = 0, inactStock = 0;
        for (const a of teamRows) { if (num(a.cur) > 0) actStock += num(a.stockTotal); else inactStock += num(a.stockTotal); }
        return `<div class="v4-card tint-green teamstock"><div class="v4-card-h"><b>Team stock · ${U.fmt(s.total)}</b><span class="v4-pill green">${coverDin != null ? `~${U.fmt(coverDin)} days` : ''}</span></div><div class="v4-card-b" ${scopeAttr}>
          <div class="v4-stk-tiles">${tiles}</div>
          <div class="v4-stk-sum">${tlOwn != null
            ? `TL own <b>${U.fmt(tlOwn)}</b> + agents <b>${U.fmt(tlAg != null ? tlAg : Math.max(0, s.total - tlOwn))}</b> = <b>${U.fmt(s.total)}</b>`
            : `Team total <b>${U.fmt(s.total)}</b>`} &nbsp;&nbsp; Active agents <b>${U.fmt(actStock)}</b> · <span class="red">inactive ${U.fmt(inactStock)}</span></div>
          <div class="v4-age-label">Stock age</div>${ageSegs}${ageLegend}</div></div>`;
      })();
      // ── Dispatch & priority · next 30 days ────────────────────────────────
      const v4Dp = (() => {
        if (!dl.length) return '';
        // khali classes (need 0 · stock 0 · send 0) ki "Low —" rows hata do — total wahi rehta hai
        const dlShow = dl.filter((x) => num(x.need) || num(x.stock) || num(x.dispatch));
        const rowsH = (dlShow.length ? dlShow : dl).map((x) => {
          const rate = num(x.rate), need = num(x.need), stock = num(x.stock), send = num(x.dispatch);
          const cover = rate > 0 ? Math.round(stock / rate) : null;
          const pv = cover == null ? 'Low' : cover < 7 ? 'High' : cover < 15 ? 'Medium' : 'Low';
          const pc = pv === 'High' ? ' high' : pv === 'Medium' ? ' med' : '';
          return `<tr><td class="cls">${esc(x.label)}</td><td class="num">${U.fmt(need)}</td><td class="num">${U.fmt(stock)}</td><td class="num">${cover == null ? '—' : `${U.fmt(cover)} d`}</td><td class="prio"><span class="prio-pill${pc}">${pv}</span></td><td class="num send${send > 0 ? ' need' : ''}">${send > 0 ? U.fmt(send) : '—'}</td></tr>`;
        }).join('');
        const sendAll = dSum('dispatch');
        return `<div class="v4-card tint-peach"><div class="v4-card-h"><b>Dispatch &amp; priority · next 30 days</b><span class="v4-pill ${sendAll > 0 ? 'navy' : 'green'}">${sendAll > 0 ? `Send ${U.fmt(sendAll)}` : 'None needed'}</span></div>
          <div class="v4-card-b flush"><div class="v4-scroll"><table class="v4-tbl v4-dp">
            <thead><tr><th>CLASS</th><th class="num">NEED</th><th class="num">STOCK</th><th class="num">COVER</th><th>PRIORITY</th><th class="num">SEND</th></tr></thead>
            <tbody>${rowsH}</tbody>
            <tfoot><tr><td>Total</td><td class="num">${U.fmt(dSum('need'))}</td><td class="num">${U.fmt(dSum('stock'))}</td><td></td><td></td><td class="num">${sendAll > 0 ? U.fmt(sendAll) : '—'}</td></tr></tfoot>
          </table></div><div class="v4-card-b"><p class="v4-note">Need = run-rate per day × 30 days · Send = Need − Stock · Priority from days of cover.</p></div></div></div>`;
      })();
      // ── Dispatch history (async: dispFetch + status) ──────────────────────
      const v4Dh = `<div class="v4-card" data-v4-dh="${esc(JSON.stringify(dispSpecOf(pr, isTl, ch)))}"><div class="v4-card-h"><b>Dispatch history</b><span>sent → used</span></div>
        <div class="v4-card-b flush"><div class="v4-scroll"><table class="v4-tbl v4-dh"><thead><tr><th>DATE</th><th class="num">SENT</th><th class="num">USED</th><th class="num">LEFT</th></tr></thead><tbody><tr><td colspan="4" class="dim">Loading…</td></tr></tbody></table></div><div class="v4-card-b" data-v4-dh-note></div></div></div>`;
      // ── Payout + KYC cards ────────────────────────────────────────────────
      const payOpts = { ym: m.cur, last: m.last, cur: clsSumsFor(pr, 'cur', m.cur), prev: clsSumsFor(pr, 'last', m.last), elapsed, days: m.cur ? U.daysInMonth(m.cur) : 30, mtd: growthNum, exp: projectedGrowthNum };
      const payCard = payBoxHtml(pr, isTl, ch, payOpts) ? `<div class="v4-card tint-cream"><div class="v4-card-h"><b>IDFC payout · last 6 months</b><span>tap a month for details</span></div><div class="v4-card-b flush">${payBoxHtml(pr, isTl, ch, payOpts)}</div></div>` : '';
      const kycCard = kycBoxHtml(pr, isTl, ch) ? `<div class="v4-card tint-blue"><div class="v4-card-h"><b>FASTag KYC ratio</b><span>tap for detail</span></div><div class="v4-card-b">${kycBoxHtml(pr, isTl, ch)}</div></div>` : '';
      const gvcCard = ch === 'gv' && GVC.boxHtml ? `<div class="v4-card"><div class="v4-card-h"><b>GV commission</b></div><div class="v4-card-b">${GVC.boxHtml(pr, isTl)}</div></div>` : '';
      // ── Register tiles (Records) ──────────────────────────────────────────
      const canExpR = FF.auth && FF.auth.can && FF.auth.can('export');
      const v4Reg = `<div class="msp-v2-sec" data-v2-sec="rec"><h4 class="v2-h">Records</h4><div class="v4-reg-grid">
        <button type="button" class="v4-reg-tile" data-ms-tags="${esc(pr.name)}"><b>Tag-level rows</b><small>One row per tag: date, class, status</small></button>
        <button type="button" class="v4-reg-tile" data-ms-tags="${esc(pr.name)}"><b>Register · tags</b><small>Month register — poora hisaab</small></button>
        <button type="button" class="v4-reg-tile" data-v4-kpi><b>Agent 360</b><small>KPI details — har number ki rows</small></button>
        <button type="button" class="v4-reg-tile"${canExpR ? ' data-msp-report' : ' disabled'}><b>PDF · CSV · Copy</b><small>Report export options</small></button>
      </div></div>`;
      return `<section class="card msp-kpi-card msp-v2" data-msp-kpi-ch="${ch}"><div class="card-head"><div>
          <h3>${ch === 'gv' ? '🟩 GV Partner' : '🟦 First Forward'} · ${isTl ? 'TL summary' : 'Agent summary'}</h3>
          <p class="dim small">${isTl ? 'TL + all agents combined' : `This agent only${tlName && !pr.direct ? ` · TL ${esc(tlName)}` : ''}`}${pr.partial ? ' · <span class="badge amber">⏳ loading…</span>' : ''}</p></div>
          <div class="card-right">${ch === 'gv' ? GVC.chip({ kind: isTl ? 'gv_tl' : 'gv_agent', sub: pr.id, id: pr.id, channel: 'gv' }) : ''}${prioChip(worst === 'None' ? prioEff : worst)}</div></div>
        <div class="card-body">
        <div class="msp-v2-sec" data-v2-sec="ov"><h4 class="v2-h">Overview</h4>${kpiRow1}${kpiRow2}${v2Todo}</div>
        ${isTl ? `<div class="msp-v2-sec" data-v2-sec="team"><h4 class="v2-h">Team</h4>${v4TeamHealth}${rankHtml(ch, pr)}${v2Call}${v4AllAgents}</div>` : ''}
        <div class="msp-v2-sec" data-v2-sec="iss"><h4 class="v2-h">Issuance</h4><div class="v4-row">${isTl ? v2Months : issBoxHtml(pr, isTl, ch)}${v4Days}</div>${donutBlock}${isTl ? '' : v2Classes}</div>
        <div class="msp-v2-sec" data-v2-sec="stk"><h4 class="v2-h">Stock &amp; dispatch</h4>${isTl ? `<div class="v4-row3">${v4Stock}${v4Dp}${v4Dh}</div>` : `<div class="v4-row">${v4Stock}${v4Dp}</div>`}</div>
        <div class="msp-v2-sec" data-v2-sec="pay"><h4 class="v2-h">${isTl ? 'Payout &amp; KYC' : 'KYC'}</h4>${isTl ? `<div class="v4-row">${payCard}${kycCard}${gvcCard}</div>` : `${kycCard}${gvcCard}`}</div>
        ${v4Reg}${notFound}</div></section>`;    }
    const kpiLoadingHtml = (name, ch) => `<section class="card msp-kpi-card" data-msp-kpi-ch="${ch}"><div class="card-body">${U.spinner(`${esc(name)} ka ${ch === 'gv' ? '🟩 GV' : '🟦 FF'} stock · issuance · priority · suggested loading…`)}</div></section>`;
    /** Group (FF + GV) ke har channel ka KPI card — pehle quick (memory wala data), phir poora profile aate hi upgrade. */
    // 🧾 v3.125.372 — Profile ke neeche: Tag Requests · Complaints · Notes (+ share). Data /api/master/agent-extras se (har ek apni permission se).
    const EX_CACHE = new Map();
    const exFetch = (name, id, mobile, force) => {
      const key = `${normName(name)}|${normName(id)}|${mobile}`, hit = EX_CACHE.get(key);
      if (!force && hit && Date.now() - hit.at < 60e3) return Promise.resolve(hit.data);
      return FF.auth.api(`/api/master/agent-extras?name=${encodeURIComponent(name)}&id=${encodeURIComponent(id || '')}&mobile=${encodeURIComponent(mobile || '')}`)
        .then((d) => { EX_CACHE.set(key, { at: Date.now(), data: d }); return d; });
    };
    const EX_ST = { pending: ['amber', '⏳ Pending'], approved: ['green', '✅ Approved'], dispatched: ['blue', '🚚 Dispatched'], delivered: ['green', '📦 Delivered'], rejected: ['red', '⛔ Rejected'], cancelled: ['red', '⛔ Cancelled'] };
    const exDate = (v) => { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : ''; };
    function paintExtras(g, host, force) {
      if (!host || !FF.auth || !FF.auth.api) return;
      const pp = g.ff || g.gv; if (!pp) return;
      let q = null; try { q = MP() && MP().supports(pp) ? MP().quick(pp) : null; } catch { q = null; }
      const id = (q && q.id) || pp.sub || '', mobile = String((q && q.mobile) || '').replace(/\D/g, '').slice(-10);
      host.innerHTML = '<div class="v4-card msp-ex-card v4-ex"><div class="v4-card-h"><b>Requests · complaints · notes</b></div><div class="v4-card-b"><p class="dim small" style="margin:0">⏳ Loading…</p></div></div>';
      exFetch(g.name, id, mobile, force).then((d) => {
        if (!host.isConnected) return;
        const R = d && d.requests, C = d && d.complaints, N = d && d.notes;
        if (!R && !C && !N) { host.innerHTML = ''; return; }
        const reqPan = R ? `<div class="msp-ex-pan req"><div class="msp-ex-h"><b>Tag requests</b><span>${U.fmt(R.total)} · ${U.fmt(R.tags)} tags</span></div>
          <div class="msp-ex-chips">${Object.keys(R.byStatus || {}).map((k) => `<span class="badge ${(EX_ST[k] || ['gray'])[0]}">${esc((EX_ST[k] || [0, k])[1])} ${R.byStatus[k]}</span>`).join('') || '<span class="dim small">No requests</span>'}</div>
          <div class="msp-ex-list">${R.rows.map((r) => { const st = EX_ST[r.status] || ['gray', r.status]; return `<div class="msp-ex-row"><div><b>#${esc(r.id)}</b> <span class="dim">${esc(exDate(r.at))}</span> <span class="badge ${st[0]}">${esc(st[1])}</span>${r.sheet ? ' <span class="badge green" title="Google Sheet me entry ho gayi">📗</span>' : r.sheetErr ? ' <span class="badge red" title="Sheet entry fail">📗!</span>' : ''}${r.courier ? ` <span class="badge blue">🚚 ${esc(r.courier)}</span>` : ''}</div>
            <div class="msp-ex-sub">${r.classes.map((c) => `<span class="vc"><i>${esc(c.cls)}</i><b>${U.fmt(c.qty)}</b></span>`).join('')}<span class="msp-ex-tot">Total ${U.fmt(r.total)}</span></div></div>`; }).join('')}</div>
          ${R.total > R.rows.length ? `<p class="dim small">Pehli ${R.rows.length} shown — the rest are on the Tag Request page.</p>` : ''}</div>` : '';
        const cmpPan = C ? `<div class="msp-ex-pan cmp"><div class="msp-ex-h"><b>Complaints</b><span>${U.fmt(C.total)} · <em>${U.fmt(C.open)} open</em></span></div>
          <div class="msp-ex-list">${C.rows.length ? C.rows.map((r) => `<div class="msp-ex-row"><div><b>${esc(r.caseNo)}</b> <span class="dim">${esc(exDate(r.date))}</span> <span class="badge ${/solved|closed|resolved/i.test(r.status) ? 'green' : 'amber'}">${esc(r.status || 'Open')}</span>${r.deducted ? ` <span class="badge red">₹${U.fmt(r.deducted)} deduct</span>` : ''}</div>
            <div class="msp-ex-sub"><span class="dim">${esc([r.vrn, r.tagId].filter(Boolean).join(' · '))}</span>${r.description ? ` <span>${esc(r.description)}</span>` : ''}</div></div>`).join('') : `<p class="dim small">${C.error ? 'Complaints are not loaded yet — open the Complaints page once.' : '✅ No complaints found for this agent.'}</p>`}</div></div>` : '';
        const canNote = !!N;
        const notePan = N ? `<div class="msp-ex-pan note"><div class="msp-ex-h"><b>Notes &amp; follow-up</b><span>${U.fmt(N.total)}</span></div>
          <div class="msp-ex-list">${N.rows.length ? N.rows.map((n) => `<div class="msp-ex-row"><div>${esc(n.text)}</div><div class="msp-ex-sub"><span class="badge ${n.status === 'done' ? 'green' : n.status === 'waiting' ? 'blue' : 'amber'}">${esc(n.status)}</span>${n.priority === 'high' ? ' <span class="badge red">High</span>' : ''}${n.dueAt ? ` <span class="dim">⏰ ${esc(exDate(n.dueAt))}</span>` : ''} <span class="dim">${esc(n.createdBy)} · ${esc(exDate(n.updatedAt))}</span></div></div>`).join('') : '<p class="dim small">No notes yet.</p>'}</div>
          <div class="msp-ex-add"><input class="input" data-ex-text placeholder="New note — e.g. call tomorrow" maxlength="400"><input class="input" type="date" data-ex-due title="Reminder date (optional)"><button type="button" class="btn small primary" data-ex-save>➕ Save</button></div></div>` : '';
        host.innerHTML = `<div class="v4-card msp-ex-card v4-ex"><div class="v4-card-h"><b>Requests · complaints · notes</b><button type="button" class="v4-mini" data-ex-share="copy" title="Copy summary">Copy summary</button></div>
          <div class="v4-card-b"><div class="v4-ex-grid">${reqPan}${cmpPan}${notePan}</div></div></div>`;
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
        // v4 cards ke andar KYC + payout boxes isi extras host se bharte hain
        try { fillKycBoxes(host); } catch {}
        try {
          if (FF.payslip) FF.payslip.fill(host);
          else if (payCanSee() && FF.lazy && FF.lazy.inject) FF.lazy.inject('payslip').then(() => { if (FF.payslip && host.isConnected !== false) FF.payslip.fill(host); });
        } catch {}
        V4.summary = summary;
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
      }).catch(() => { if (host.isConnected) host.innerHTML = ''; });
    }
    async function paintKpis(g, host) {
      if (!host || !MP()) return;
      // 🎯 v4: ek hi profile (mockup jaisa) — 'both' me sirf primary channel (ff, warna gv)
      const chans0 = ['ff', 'gv'].filter((c) => g[c]);
      const chans = (g._selectedChannel === 'both' || !g._selectedChannel) ? chans0.filter((c) => c === 'ff' || !g.ff) : chans0;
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
          html[c] = `<section class="card msp-kpi-card" data-msp-kpi-ch="${c}"><div class="card-body dim small">⚠️ ${c === 'gv' ? 'GV' : 'FF'} the profile could not be created: ${esc((err && err.message) || err)}</div></section>`;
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
      // 🎯 v4 mockup: "N found" chips live in the search row (page head), not inside the profile body.
      const foundEl = U.$('#msp-found');
      if (foundEl) {
        if (groups.length > 1) {
          foundEl.hidden = false;
          foundEl.innerHTML = `<span class="v4-found-n">${U.fmt(groups.length)} found:</span>${groups.slice(0, 12).map((gp, i) => {
            const p0 = gp.ff || gp.gv;
            const chs = gp.ff && gp.gv ? 'FF + GV' : gp.gv ? 'GV' : 'FF';
            // same naam do baar ho to ID bhi dikhao — warna do bilkul ek jaise chips dikhte the
            const twin = groups.filter((x) => normName(x.name) === normName(gp.name)).length > 1;
            const idTxt = twin && p0 && (p0.sub || p0.id) ? ` · ${esc(p0.sub || p0.id)}` : (twin ? ' · no ID' : '');
            return `<button type="button" class="msp-chip${gp === g ? ' on' : ''}" data-msp-g="${i}">${esc(gp.name)} · ${chs}${p0 && isTlP(p0) ? ' TL' : ''}${idTxt}</button>`;
          }).join('')}`;
        } else { foundEl.hidden = true; foundEl.innerHTML = ''; }
      }
      // 🦸 v4 mockup hero: ek hi unified hero (naam · badges · actions) — pehle wale FF/GV alag cards hata diye.
      const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => (w[0] || '')).join('').toUpperCase() || '?';
      const heroHtml = () => {
        const chP = viewGroup.gv && !viewGroup.ff ? 'gv' : 'ff';
        const isTl = !!person && isTlP(person);
        let q = null;
        try { q = person && MP() && MP().quick ? MP().quick(person) : null; } catch { q = null; }
        const li = person ? lastActInfo({ name: person.name, id: (q && q.id) || person.sub || person.id }, isTl, chP) : null;
        const growth = q && q.growthNum != null && Number.isFinite(Number(q.growthNum)) ? Number(q.growthNum) : null;
        let prio = (q && q.priority) || (person && person.priority) || '';
        if (!prio && q && q.calc && q.calc.total && q.calc.total.cover != null) {
          const th2 = (FF.config && FF.config.thresholds) || {};
          const cv = Number(q.calc.total.cover);
          prio = cv < (th2.coverRed || 7) ? 'High' : cv < (th2.coverOrange || 15) ? 'Medium' : 'Low';
        }
        const badges = [];
        if (viewGroup.ff) badges.push('<span class="v4-hb ch">First Forward</span>');
        if (viewGroup.gv) badges.push('<span class="v4-hb ch gv">GV Partner</span>');
        if (person) {
          if (isTl) {
            const n = (q && q.agentCount != null ? q.agentCount : null);
            badges.push(`<span class="v4-hb">Team Leader${n != null ? ` · ${U.fmt(n)} agents` : ''}</span>`);
          } else {
            badges.push('<span class="v4-hb">Agent</span>');
            if (person.direct || (q && q.direct)) badges.push(`<span class="v4-hb">Direct agent · ${esc((q && q.tlName) || person.tlName || 'APS')}</span>`);
          }
          if (li) badges.push(`<span class="v4-hb act"><i class="dot"></i>${li.days === 0 ? 'Active today' : li.days === 1 ? 'Active yesterday' : `${U.fmt(li.days)} days ago`} · ${U.fmt(li.qty)} tags</span>`);
          if (growth != null) badges.push(growth >= 0 ? '<span class="v4-hb up">▲ Growing</span>' : '<span class="v4-hb dn">▼ De-growth</span>');
          if (prio) badges.push(`<span class="v4-hb prio">Priority: ${esc(prio)}</span>`);
        }
        const canExp = FF.auth && FF.auth.can && FF.auth.can('export');
        const acts = [];
        if (canExp) acts.push('<button class="btn primary" data-msp-report title="Full report — Excel (stock + pivot, ageing auto)">⬇ Full report</button>');
        if (isTl) {
          acts.push('<button class="btn" data-v4-kpi title="Open KPI details">KPI details</button>');
          acts.push('<button class="btn" data-v4-pay title="Payslip — PDF / Excel">Payslip</button>');
        } else {
          acts.push(`<button class="btn" data-v4-tagreq="${esc(person ? person.name : '')}" title="New tag request">+ Tag request</button>`);
        }
        if (person) acts.push(`<button class="btn" data-ms-tags="${esc(person.name)}" title="Every tag row of this ${isTl ? 'TL' : 'agent'}">Tag-level rows</button>`);
        if (person && !isTl) acts.push('<button class="btn" data-v4-wa title="Share this profile on WhatsApp">WhatsApp summary</button>');
        acts.push('<button class="btn icon" data-v4-more title="More actions">⋯</button>');
        return `<div class="v4-hero ${chP}${isTl ? '' : ' agent'}">
          <span class="ms-avatar ${chP}">${esc(initials(g.name))}</span>
          <div class="v4-hero-id"><b>${esc(g.name)}</b>${heroNewTags(viewGroup)}<div class="v4-hero-badges">${badges.join('')}${viewGroup.ff && !isTlP(viewGroup.ff) ? `<span data-alias-of="${esc(viewGroup.ff.sub || '')}"></span>` : ''}</div></div>
          <div class="v4-hero-act">${acts.join('')}</div>
        </div>`;
      };
      out.classList.remove('msp-in'); void out.offsetWidth; out.classList.add('msp-in');
      // v3.125.881/882 — page tabs stick right under the top bar and the LIVE ticker (its height changes with the filter bar / banners)
      try {
        let top = 0;
        document.querySelectorAll('.topbar, .global-filter-bar, .viewas-banner, #ux4-tick').forEach((el) => {
          const cs = getComputedStyle(el); if (cs.display === 'none' || !/sticky|fixed/.test(cs.position)) return;
          top = Math.max(top, (parseFloat(cs.top) || 0) + el.getBoundingClientRect().height);
        });
        if (top > 0 && top < 240) out.style.setProperty('--msp-top', `${Math.round(top) + 6}px`);
      } catch { /* default 64px */ }
      out.innerHTML = `<div class="msp-prof v4${V4.scopeOwn && person && isTlP(person) ? ' scope-own' : ''}">
        ${heroHtml()}        <div id="msp-det" class="msp-det"></div>
        ${person ? v2TabsHtml(isTlP(person), person) : ''}
        <div id="msp-strip">${v4StripHtml(viewGroup)}</div>
        <div id="msp-kpis" class="msp-kpis-wrap">${['ff', 'gv'].filter((c) => viewGroup[c]).map((c) => kpiLoadingHtml(g.name, c)).join('')}</div>
        <div id="msp-extras" class="msp-extras"></div>
      </div>`;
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
        copyBuf.push(`Name - ${row.name}\nMobile Number - ${row.mobile}\nAddress with Pincode - ${withPin}`);
        const i = copyBuf.length - 1;
        return `<div class="msp-det-addr opa-addr"><span class="opa-pin">📍</span><div class="opa-at"><small>Address${r.length > 1 ? ` · +${r.length - 1} more in Agents Address` : ''}</small><b>${esc(withPin) || '<span class="dim">—</span>'}</b>${row.name || row.mobile ? `<em class="opa-am">${row.name ? `👤 ${esc(row.name)}` : ''}${row.mobile ? `${row.name ? ' · ' : ''}📱 <b class="mono">${esc(String(row.mobile).replace(/\D/g, '').slice(-10))}</b>` : ''}</em>` : ''}</div><span class="opa-ib">${withPin ? `<a class="opa-b" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(withPin)}" target="_blank" rel="noopener" title="Open in Google Maps">🗺️</a>` : ''}<button type="button" class="opa-b" data-addr-copy="${i}" title="Copy Name · Mobile · Address">📋</button></span></div>`;
      };
      const PI_CACHE = new WeakMap();
      const profileInfoFor = (pp, ch) => {
        const none = { hero: '', growth: '' };
        try {
          if (!MP() || !MP().buildNow || !FF.profileInsights || !FF.profileInsights.heroHtml) return none;
          const loaded = MP().isLoaded ? MP().isLoaded() : true;
          let c = PI_CACHE.get(pp);
          if (!c || c.loaded !== loaded) { c = { loaded, pr: MP().buildNow(pp) }; c.hero = FF.profileInsights.heroHtml(c.pr, { ch }); c.growth = FF.profileInsights.growthHtml(c.pr); PI_CACHE.set(pp, c); }
          return { hero: c.hero || '', growth: c.growth || '' };
        } catch { return none; }
      };
      const paintDet = () => {
        MSP_DET.paint = () => { if (out.isConnected) paintDet(); };
        const host = out.querySelector('#msp-det');
        if (!host || current !== g) return;
        const contacts = !FF.auth || !FF.auth.can || FF.auth.can('contacts');
        const monthInfo = (pp, ch, tlKind) => {
          try {
            let rows = [];
            if (ch === 'gv' && FF.gv && FF.gv.liveDailyRows) { try { rows = FF.gv.liveDailyRows() || []; } catch { rows = []; } }
            if (!rows.length) rows = (FF.store && FF.store.get && FF.store.get('daily')) || [];
            const nk = normName(pp.name); const ym = U.ymKey(new Date());
            let n = 0; const daySet = new Set();
            for (const r of rows) {
              if (!(Number(r.n) > 0)) continue;
              if (tlKind ? normName(r.tlName) !== nk : normName(r.agentName) !== nk) continue;
              if (ym && String(r.ym || String(r.key || '').slice(0, 7)) === ym) { n += Number(r.n) || 0; if (r.key) daySet.add(String(r.key)); }
            }
            return { n, days: daySet.size };
          } catch { return { n: 0, days: 0 }; }
        };
        // 🎯 v4 mockup strip — ek hi white 6-col strip (ID · Mobile · Agents/TL · Dispatch · Active · Address)
        const strip = (pp, ch) => {
          if (!pp) return '';
          let q = null;
          try { q = MP() && MP().supports(pp) ? MP().quick(pp) : null; } catch { q = null; }
          const tlKind = isTlP(pp);
          const id = (q && q.id) || pp.sub || '';
          const tl = q && q.tl ? q.tl : {};
          const digits = (m) => String(m || '').replace(/\D/g, '').slice(-10);
          const ar = addrLoad(pp, ch, q);
          const arMob = Array.isArray(ar) && ar.length ? ((ar.find((x) => x.src === 'Tag request') || ar[0]).mobile || '') : '';
          const ownMob = digits(q && q.mobile).length === 10 ? q.mobile : arMob;
          const li = lastActInfo({ name: pp.name, id: id }, tlKind, ch);
          const idCell = `<div class="v4-det-f"><small>${tlKind ? 'TL ID' : 'AGENT ID'}</small><div class="v4-det-v"><b class="mono">${id ? esc(id) : '<span class="dim">—</span>'}</b>${id ? `<button type="button" class="v4-mini" data-copy="${esc(id)}">Copy</button>` : ''}</div></div>`;
          const md = digits(ownMob);
          const mobCell = !contacts
            ? `<div class="v4-det-f"><small>MOBILE</small><div class="v4-det-v"><b>🔒</b></div></div>`
            : md.length === 10
              ? `<div class="v4-det-f"><small>MOBILE</small><div class="v4-det-v"><b class="mono">${esc(md.slice(0, 5))} ${esc(md.slice(5))}</b><a class="v4-mini" href="tel:+91${md}">Call</a><a class="v4-mini wa" href="https://wa.me/91${md}" target="_blank" rel="noopener">WhatsApp</a></div></div>`
              : `<div class="v4-det-f"><small>MOBILE</small><div class="v4-det-v"><b class="dim">—</b></div></div>`;
          const agCell = tlKind
            ? `<div class="v4-det-f"><small>AGENTS</small><div class="v4-det-v"><b>${q && q.agentCount != null ? U.fmt(q.agentCount) : '—'}</b></div>${(() => { const o = q && q.tlStock && q.tlStock.own; const v = o == null ? null : (typeof o === 'object' ? o.total : o); return v != null && Number.isFinite(Number(v)) ? `<span class="v4-det-sub">TL own stock · ${U.fmt(Number(v))}</span>` : ''; })()}</div>`
            : (() => {
                const tlName = (tl.name || [...(pp.tlSet || [])][0] || '');
                const tlId = tl.id || '';
                const val = pp.direct
                  ? '<b>Direct agent (APS)</b>'
                  : tlName
                    ? `<button type="button" class="v4-mini" data-ms-open-tl="1" data-ms-tl-name="${esc(tlName)}" data-ms-tl-id="${esc(tlId || '')}" data-ms-tl-ch="${ch}">${esc(tlName)} ↗</button>`
                    : '<b class="dim">—</b>';
                return `<div class="v4-det-f"><small>TEAM LEADER</small><div class="v4-det-v">${val}</div>${tlId && !pp.direct ? `<span class="v4-det-sub">TL ID ${esc(tlId)}</span>` : ''}</div>`;
              })();
          // TL ki apni row me allocation date nahi hoti — team ki sabse nayi allocation dikhao (label saaf "to team")
          const lastDisp = (() => {
            if (pp.last) return { k: pp.last, team: false };
            if (!tlKind) return null;
            try {
              const idx = state.full || state.light; const nk = normName(pp.name); let best = '';
              if (idx && idx.people) for (const p of idx.people.values()) {
                if (!p || !p.last || isTlP(p) || chOfP(p) !== ch) continue;
                if ([...(p.tlSet || [])].some((t) => normName(t) === nk) && String(p.last) > best) best = String(p.last);
              }
              return best ? { k: best, team: true } : null;
            } catch { return null; }
          })();
          const disCell = lastDisp
            ? `<div class="v4-det-f"><small>LAST DISPATCH</small><div class="v4-det-v"><b class="red">${esc(U.labelDateKey(lastDisp.k))}</b><span class="v4-det-x">· ${esc(daysAgoOf(lastDisp.k))} days ago</span></div>${lastDisp.team ? '<span class="v4-det-sub">latest allocation in the team</span>' : ''}</div>`
            : `<div class="v4-det-f" data-v4-lastdisp="${esc(JSON.stringify(dispSpecOf({ name: pp.name, id }, tlKind, ch)))}"><small>LAST DISPATCH</small><div class="v4-det-v"><b class="dim">…</b></div><span class="v4-det-sub">checking the stock sheet</span></div>`;
          // 🎯 agent strip: STATUS cell (worked X of Y days) — TL ke liye LAST DISPATCH
          const nowS = new Date(); const ymS = U.ymKey(nowS);
          const elapsedS = Math.max(1, Math.min(U.daysInMonth(ymS), ch === 'gv' ? nowS.getDate() : nowS.getDate() - 1));
          const mi = monthInfo(pp, ch, false);
          const statusVal = (q && q.status) || (li ? (li.days <= 15 ? 'Active' : 'Inactive') : '');
          const statusCell = `<div class="v4-det-f"><small>STATUS</small><div class="v4-det-v"><b>${statusVal ? esc(statusVal) : '<span class="dim">—</span>'}</b></div><span class="v4-det-sub">worked ${U.fmt(mi.days)} of ${U.fmt(elapsedS)} days in ${esc(nowS.toLocaleString('en-US', { month: 'short' }))}</span></div>`;
          let actVal = '', actSub = '';
          if (li) {
            actVal = `${esc(U.labelDateKey(li.key))}${li.time ? ` · ${esc(li.time)}` : ''}`;
            const miTl = monthInfo(pp, ch, true);
            actSub = tlKind
              ? `team · ${U.fmt(q && q.totals && Number(q.totals.curTotal) > 0 ? Number(q.totals.curTotal) : miTl.n)} tags this month`
              : `last tag · ${U.fmt(li.qty)} ${li.days === 0 ? 'today' : li.days === 1 ? 'yesterday' : `${li.days} days ago`}`;
          } else if (q && q.lastActive) { actVal = esc(q.lastActive); }
          const actCell = `<div class="v4-det-f"><small>LAST ACTIVE</small><div class="v4-det-v">${actVal ? `<b>${actVal}</b>` : '<b class="dim">—</b>'}</div>${actSub ? `<span class="v4-det-sub">${esc(actSub)}</span>` : ''}</div>`;
          let addrInner = addrBlock(pp, ch, q);
          if (addrInner && addrInner !== 'loading') addrInner = addrInner.split('🗺️').join('Map ↗').split('📋').join('Copy');
          const addrCell = `<div class="v4-det-f"><small>ADDRESS</small><div class="v4-det-addr">${addrInner && addrInner !== 'none' ? addrInner : '<div class="opa-at"><b class="dim">—</b></div>'}</div></div>`;
          return `<div class="v4-det">${idCell}${mobCell}${agCell}${tlKind ? disCell : statusCell}${actCell}${addrCell}</div>`;
        };
        copyBuf.length = 0; addBuf.length = 0;
        host.innerHTML = strip(person, person === viewGroup.gv ? 'gv' : 'ff');
        try { fillV4LastDisp(host); } catch { /* optional */ }
        // 🦸 hero badges data ke saath refresh (quick → full ke baad)
        try {
          const heroEl = out.querySelector('.v4-hero');
          if (heroEl) {
            heroEl.outerHTML = heroHtml();
            if (FF.newAgentTag) FF.newAgentTag.paint(out);
            if (FF.aliases) FF.aliases.paint(out);
          }
        } catch { /* hero optional */ }
        try { if (FF.profileInsights && FF.profileInsights.bindHero) FF.profileInsights.bindHero(host, (ch2) => { const person = ch2 === 'gv' ? viewGroup.gv : viewGroup.ff; if (person && MP()) MP().open(person); }); } catch { /* optional */ }
        host.querySelectorAll('[data-addr-add]').forEach((b) => { b.onclick = async () => {
          const it = addBuf[Number(b.dataset.addrAdd)]; if (!it) return;
          try { if (!FF.addressBook && FF.lazy) await FF.lazy.inject('addressBook'); } catch { /* ignore */ }
          if (!FF.addressBook) { U.toast('The address form did not load — add it from the Agents Address page', 'warn'); return; }
          const q0 = it.q || {};
          FF.addressBook.add({ name: it.pp.name, mobile: String(q0.mobile || '').replace(/\D/g, '').slice(-10), id: q0.id || it.pp.sub || '', channel: it.ch, tl: q0.tlName || '', onSaved: () => { ADDR_CACHE.delete(it.key); paintDet(); } });
        }; });
        host.querySelectorAll('[data-addr-copy]').forEach((b) => { b.onclick = () => { const t = copyBuf[Number(b.dataset.addrCopy)] || ''; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => { b.textContent = '✅'; setTimeout(() => { b.textContent = '📋'; }, 1200); }).catch(() => { try { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); b.textContent = '✅'; } catch { /* ignore */ } }); }; });
      };
      paintDet();
      try { if (MP() && MP().loadFor) [viewGroup.ff, viewGroup.gv].filter(Boolean).forEach((pp) => { if (MP().supports(pp)) MP().loadFor(pp).then(paintDet).catch(() => {}); }); } catch { /* optional */ }
      paintKpis(viewGroup, U.$('#msp-kpis', out)).catch(() => {});
      try { paintExtras(viewGroup, U.$('#msp-extras', out)); } catch { /* extras optional */ }
      try { if (FF.newAgentTag) FF.newAgentTag.paint(out); if (FF.aliases) FF.aliases.paint(out); } catch { /* ignore */ }
      try { FF.charts && FF.charts.mount && FF.charts.mount(out); } catch { /* charts optional */ }
    }


    const fallbackGroup = (p) => ({ key: normName(p.name), name: p.name, ff: chOfP(p) === 'ff' ? p : null, gv: chOfP(p) === 'gv' ? p : null });

    /** Ek se zyada match — sirf ek line ke naam-chips (koi list nahi); click par poora data. */
    function chipsOnly() {
      out.innerHTML = `<div class="card"><div class="card-body">
        <p class="dim small" style="margin:0 0 8px">${U.fmt(groups.length)} people found — <b>click a name</b>, its full FF + GV data opens below:</p>
        <div class="msp-matches">${groups.slice(0, 20).map((gp, i) => `<button type="button" class="msp-chip" data-msp-g="${i}">${esc(gp.name)}${gp.ff && gp.gv ? ' <small>⚖</small>' : gp.gv ? ' <small>🟩</small>' : ' <small>🟦</small>'}</button>`).join('')}</div>
      </div></div>`;
    }

    function showTagResults(res, seq) {
      const paint = (next) => {
        out.innerHTML = `<div class="card"><div class="card-body"><h3 class="msp-h">🔖 ID / tag match</h3>${resultsHtml(next)}</div></div>`;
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
      try { const fe = U.$('#msp-found'); if (fe) { fe.hidden = true; fe.innerHTML = ''; } } catch { /* head optional */ }
      const open = !opts || opts.open !== false;
      const q = clean(query);
      if (trendEl) trendEl.hidden = false;     // empty / list states keep the date-wise finder; openGroup hides it (profile has its own chart)
      if (q.length < 2) { out.innerHTML = '<div class="card"><div class="card-body empty">Type at least 2 letters / digits.</div></div>'; return; }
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
      out.innerHTML = `<div class="card"><div class="card-body empty">“${esc(q)}” nothing found — try another name / ID / mobile${chFilter ? ' (ya channel filter hatao)' : ''}.</div></div>`;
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
    // 🎯 v4: team-bucket / all-agents modal (Team health tiles · Open all agents · ranking header)
    const openAgentsModal = (list, title, chA) => {
      if (!list || !list.length) { U.toast('No agents here', 'warn'); return; }
      let ov = document.getElementById('v4-agents-ov');
      if (!ov) { ov = document.createElement('div'); ov.id = 'v4-agents-ov'; ov.className = 'ops-ov'; document.body.appendChild(ov); }
      const rows = list.map((a, i) => `<tr data-am-i="${i}" style="cursor:pointer"><td><b>${esc(a.name)}</b><br><small class="dim">${esc(a.id || '')}</small></td><td class="num">${U.fmt(a.stockTotal || 0)}</td><td class="num">${U.fmt(a.cur || 0)}</td><td class="num">${U.fmt(a.last || 0)}</td><td class="small dim">${esc(a.lastActive || '')}</td></tr>`).join('');
      ov.innerHTML = `<div class="ops-tower v4-am"><div class="ops-tw-h"><b>${esc(title)}</b><span class="dim small">${U.fmt(list.length)} agents</span><button type="button" class="ops-x" data-v4-am-x>✕</button></div>
        <div class="v4-am-scroll"><table class="v4-tbl"><thead><tr><th>AGENT</th><th class="num">STOCK</th><th class="num">MTD</th><th class="num">LAST MONTH</th><th>LAST ACTIVE</th></tr></thead><tbody>${rows}</tbody></table></div>
        <div class="ops-tw-f"><small class="dim">Kisi bhi agent par click = uska poora profile khulega.</small></div></div>`;
      ov.hidden = false;
      ov.onclick = (ev) => {
        if (ev.target === ov || ev.target.closest('[data-v4-am-x]')) { ov.hidden = true; return; }
        const tr = ev.target.closest('[data-am-i]');
        if (!tr) return;
        const a = list[Number(tr.dataset.amI)];
        if (!a) return;
        ov.hidden = true;
        try {
          const pp = { kind: chA === 'gv' ? 'gv' : 'ff', name: a.name, sub: a.id || '', id: a.id || '' };
          const sr = SR();
          const gp = sr && sr.groupPeople ? sr.groupPeople([pp])[0] : null;
          openGroup(gp || fallbackGroup(pp), chA || undefined);
        } catch (err) { U.toast(String((err && err.message) || err), 'err'); }
      };
    };
    const pageClick = (e) => {
      try { if (e.target && e.target.closest && !e.target.closest('.v4-menu') && !e.target.closest('[data-v4-more]')) document.querySelectorAll('.v4-menu').forEach((m) => m.remove()); } catch { /* ignore */ }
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
      const tags = e.target.closest('[data-ms-tags]');
      if (tags && FF.app && FF.app.navigate) { FF.app.navigate('masterStock', { q: tags.dataset.msTags }); return; }
      // ── 🎯 v4 hero / card actions ────────────────────────────────────────
      const v4a = e.target.closest('[data-v4-scope]');
      if (v4a) {
        V4.scopeOwn = v4a.dataset.v4Scope === 'own';
        if (current) openGroup(current, current._selectedChannel || undefined);
        return;
      }
      const v4k = e.target.closest('[data-v4-kpi]');
      if (v4k) {
        const prof = v4k.closest('.msp-prof') || document;
        const el = prof.querySelector('.v4-kpis [data-kpi]');
        if (el) el.click(); else U.toast('KPI details abhi load ho raha hai', 'warn');
        return;
      }
      const v4p = e.target.closest('[data-v4-pay]');
      if (v4p) {
        const prof = v4p.closest('.msp-prof') || document;
        const pb = prof.querySelector('[data-msp-pay-box]');
        if (pb && pb.__pay && FF.payslip && FF.payslip.openPicker) FF.payslip.openPicker(pb.__pay.d, pb.__pay.spec);
        else U.toast('Payout sheet abhi load ho raha hai — thodi der baad try karein', 'warn');
        return;
      }
      const v4t = e.target.closest('[data-v4-tagreq]');
      if (v4t) {
        const nm2 = v4t.dataset.v4Tagreq || '';
        if (FF.app && FF.app.navigate) FF.app.navigate('tagRequest', {});
        if (nm2) U.toast(`Tag Request page — agent: ${nm2}`, 'ok');
        return;
      }
      const v4w = e.target.closest('[data-v4-wa]');
      if (v4w) {
        const mm0 = v4w.closest('.v4-menu'); if (mm0) mm0.remove();
        const t = V4.summary ? V4.summary() : (current ? current.name : '');
        if (t) window.open(`https://wa.me/?text=${encodeURIComponent(t)}`, '_blank', 'noopener');
        else U.toast('Summary abhi ready nahi hai', 'warn');
        return;
      }
      const v4cs = e.target.closest('[data-v4-copy-sum]');
      if (v4cs) {
        const mm1 = v4cs.closest('.v4-menu'); if (mm1) mm1.remove();
        const b2el = (v4cs.closest('.msp-prof') || document).querySelector('[data-ex-share="copy"]');
        if (b2el) b2el.click();
        return;
      }
      const v4m = e.target.closest('[data-v4-more]');
      if (v4m) {
        const act = v4m.closest('.v4-hero-act');
        const prof = v4m.closest('.msp-prof');
        if (!act || !prof) return;
        const old = act.querySelector('.v4-menu');
        if (old) { old.remove(); return; }
        const menu = document.createElement('div');
        menu.className = 'v4-menu';
        menu.innerHTML = `<button type="button" data-v4-wa>WhatsApp summary</button><button type="button" data-v4-copy-sum>Copy summary</button><button type="button" data-copy="${esc(current ? current.name : '')}">Copy name</button>`;
        act.appendChild(menu);
        return;
      }
      const v4ag = e.target.closest('[data-v4-agents]');
      if (v4ag) {
        const key = v4ag.dataset.v4Agents;
        const chA = current && current._selectedChannel === 'gv' ? 'gv' : 'ff';
        const list = (V4.buckets && V4.buckets[key]) || [];
        const title = (v4ag.textContent || '').replace(/→/g, '').trim() || 'Agents';
        openAgentsModal(list, title, chA);
        return;
      }
      const v4s = e.target.closest('[data-v4-scroll]');
      if (v4s) {
        const prof = v4s.closest('.msp-prof');
        const sec = prof && prof.querySelector(`.msp-v2-sec[data-v2-sec="${v4s.dataset.v4Scroll}"]`);
        if (sec) { try { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { sec.scrollIntoView(); } }
        return;
      }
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
      return `<div class="rc-ex" data-rc-panel="${grp}" hidden><div class="rc-open"${kpi(grpCls(grp), '')}>Open all ${esc(grp)} rows ↗</div><table><thead><tr><th>Class</th><th>Issued</th><th>Replacement</th><th>Chassis</th></tr></thead><tbody>${ks.map((k) => { const a = n(map, k), r = n(rc.rep, k), c = n(rc.cha, k); const cl = k === 'Other' ? null : rcClsList(k);
        return `<tr class="${a || r || c ? '' : 'z'}"><td${kpi(cl, '')} title="Open all ${esc(k)} rows"><span class="rc-chip" data-vc="${k.toLowerCase()}">${esc(k)}</span> <span class="rc-go">↗</span></td><td${kpi(cl, '')} title="Open ${esc(k)} issued rows">${U.fmt(a)}</td><td${kpi(cl, 'repl')} title="Open ${esc(k)} replacement rows">${U.fmt(r)}</td><td${kpi(cl, 'chassis')} title="Open ${esc(k)} chassis rows">${U.fmt(c)}</td></tr>`; }).join('')}</tbody></table></div>`;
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
  /* 🧭 v3.125.879 — profile v2 (approved mockup, 13 Dec): Overview · Issuance · Stock & dispatch · Payout & KYC.
     Every old box stays (same numbers, same clicks); these helpers only add the month table, the all-classes table,
     the "What to do now" card and the TL "Who to call" list. Pure string building — no fetch, no extra memory. */
  const v2N = (v) => Math.max(0, Number(v) || 0);
  const v2Sum = (o) => Object.keys(o || {}).reduce((a, k) => a + v2N(o[k]), 0);
  function v2Grp(map) { const o = { VC4: 0, VC20: 0, 'VC5+': 0 }; Object.keys(map || {}).forEach((k) => { if (k !== 'Other') o[RC_GRP(k)] += v2N(map[k]); else o['VC5+'] += v2N(map[k]); }); return o; }
  const v2Go = (spec, title) => (spec ? ` data-kpi="${esc(spec)}"${title ? ` data-kpi-title="${esc(title)}"` : ''} role="button" tabindex="0"` : '');
  const v2Pct = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '<span class="v2-dim">—</span>' : `<b class="${Number(v) >= 0 ? 'v2-up' : 'v2-dn'}">${Number(v) >= 0 ? '▲' : '▼'} ${Math.abs(Number(v)).toFixed(1)}%</b>`);
  const V4 = { scopeOwn: false };   // 🎯 v4 mockup state — TL profile scope (all agents / own only)
  /** 🎯 v4 mockup FF·EIR strip — LATEST DAY + LAST 7 DAYS (per channel chip). */
  function v4StripHtml(vg) {
    try {
      const dayKey = U.dateKey(new Date());
      const yestD = new Date(); yestD.setDate(yestD.getDate() - 1);
      const yestKey = U.dateKey(yestD);
      const wkD = new Date(); wkD.setDate(wkD.getDate() - 7);
      const wk = U.dateKey(wkD);
      const mk = (person, ch) => {
        if (!person) return '';
        let rows = [];
        if (ch === 'gv' && FF.gv && FF.gv.liveDailyRows) { try { rows = FF.gv.liveDailyRows() || []; } catch { rows = []; } }
        if (!rows.length) rows = (FF.store && FF.store.get && FF.store.get('daily')) || [];
        const nk = normName(person.name);
        const pid = normId(person.sub || person.id || '');
        const isTl = /tl$/.test(String(person && person.kind));   // module-scope: pageRender ka isTlP yahan nahi dikhta
        const own = rows.filter((r) => {
          if (!(Number(r.n) > 0)) return false;
          const aid = normId(r.agentId || '');
          if (isTl) return normName(r.tlName || '') === nk || (pid && aid && normId(r.tlId || '') === pid);
          if (pid && aid && aid.length === pid.length) return aid === pid;
          return normName(r.agentName || '') === nk;
        });
        if (!own.length) return '';
        // latest day = sabse nayi date jisme tags hain (aaj tak) — pehle aaj/kal na ho to "Yesterday · 0" dikhta tha
        let lk = '';
        own.forEach((r) => { const k = String(r.key || ''); if (k && k <= dayKey && k > lk) lk = k; });
        if (!lk) return '';
        const wkC = { VC4: 0, VC20: 0, VC5p: 0, all: 0 };
        own.forEach((r) => { const k = String(r.key || ''); if (!k || k <= wk || k > dayKey) return; wkC.all += Number(r.n) || 0; wkC[r.cls === 'VC20' ? 'VC20' : (CLS7.includes(String(r.cls || 'VC4')) && r.cls !== 'VC4' ? 'VC5p' : 'VC4')] += Number(r.n) || 0; });
        const lC = { VC4: 0, VC20: 0, VC5p: 0, all: 0 };
        own.forEach((r) => { if (String(r.key || '') !== lk) return; lC.all += Number(r.n) || 0; lC[r.cls === 'VC20' ? 'VC20' : (CLS7.includes(String(r.cls || 'VC4')) && r.cls !== 'VC4' ? 'VC5p' : 'VC4')] += Number(r.n) || 0; });
        const label = lk === dayKey ? 'Today' : lk === yestKey ? 'Yesterday' : U.labelDateKey(lk);
        const chip = ch === 'gv' ? '<span class="v4-strip-chip gv">GV·EIR</span>' : '<span class="v4-strip-chip">FF·EIR</span>';
        return `${chip}
          <div class="v4-strip-it"><small>Latest day</small><b>${esc(label)} · ${U.fmt(lC.all)} tags</b><em>${U.fmt(lC.VC4)} VC4 · ${U.fmt(lC.VC20)} VC20 · ${U.fmt(lC.VC5p)} VC5+</em></div>
          <div class="v4-strip-it"><small>Last 7 days</small><b>${U.fmt(wkC.all)} tags</b><em>${U.fmt(wkC.VC4)} VC4 · ${U.fmt(wkC.VC20)} VC20${wkC.VC5p ? ` · ${U.fmt(wkC.VC5p)} VC5+` : ''}</em></div>`;
      };
      // mockup jaisa: sirf primary channel ka strip (FF prefer; explicit gv select par gv)
      const selP = vg && vg._selectedChannel;
      const html = selP === 'gv' && vg.gv ? mk(vg.gv, 'gv') : mk(vg.ff || vg.gv, vg.ff ? 'ff' : 'gv');
      return html ? `<div class="v4-strip">${html}</div>` : '';
    } catch { return ''; }
  }
  function v2TabsHtml(isTl, person) {
    const t = [['ov', 'Overview'], ...(isTl ? [['team', 'Team']] : []), ['iss', 'Issuance'], ['stk', 'Stock &amp; dispatch'], ['pay', isTl ? 'Payout &amp; KYC' : 'KYC'], ['rec', 'Records']];
    const now = new Date();
    const hrs = now.getHours(); const h12 = hrs % 12 || 12;
    const stamp = `${now.getDate()} ${now.toLocaleString('en-US', { month: 'short' })}, ${h12}:${String(now.getMinutes()).padStart(2, '0')} ${hrs < 12 ? 'am' : 'pm'}`;
    const right = isTl
      ? `<div class="v4-tabs-right"><div class="v4-scope"><button type="button" data-v4-scope="all" class="${V4.scopeOwn ? '' : 'on'}">TL + all agents</button><button type="button" data-v4-scope="own" class="${V4.scopeOwn ? 'on' : ''}">TL own only</button></div></div>`
      : `<div class="v4-tabs-right"><span class="v4-data-status">Data ${stamp} · all sheets ready</span></div>`;
    return `<nav class="v2-tabs v3-tabs" aria-label="Profile sections">${t.map(([k, l], i) => `<button type="button" class="v2-tab${i ? '' : ' on'}" data-v2-go="${k}">${l}</button>`).join('')}${right}</nav>`;
  }
  function v2MonthTable(rows, note) {
    if (!rows || !rows.length) return '';
    const cell = (r, k, v) => `<td class="num${r.est ? ' v2-est' : ''}"${r.spec ? v2Go(`${r.spec}${k ? `&cls=${encodeURIComponent((k === 'VC5+' ? RC_SUBS.flatMap(rcClsList) : rcClsList(k)).join(','))}` : ''}`, `${r.label}${k ? ` · ${k}` : ''}`) : ''}>${v}</td>`;
    const body = rows.map((r) => {
      const g = v2Grp(r.map), has = v2Sum(g) > 0;
      const vc = (k) => cell(r, k, has ? U.fmt(g[k]) : '<span class="v2-dim">—</span>');
      return `<tr class="${r.cur ? 'v2-cur' : ''}${r.est ? ' v2-estrow' : ''}"><th scope="row">${esc(r.label)}${r.sub ? ` <small>· ${esc(r.sub)}</small>` : ''}</th>${vc('VC4')}${vc('VC20')}${vc('VC5+')}${cell(r, '', `<b>${U.fmt(r.total)}</b>`)}<td class="num${r.est ? ' v2-est' : ''}"${r.spec ? v2Go(`${r.spec}&f=repl`, `${r.label} · Replacement`) : ''}>${U.fmt(r.rep)}</td><td class="num${r.est ? ' v2-est' : ''}"${r.spec ? v2Go(`${r.spec}&f=chassis`, `${r.label} · Chassis`) : ''}>${U.fmt(r.cha)}</td><td class="num">${v2Pct(r.vs)}</td></tr>`;
    }).join('');
    return `<div class="v2-card"><div class="v2-ch"><b>Issuance · month by month</b><small>tap any number for its rows</small></div><div class="v2-scroll"><table class="v2-t v2-mt"><thead><tr><th scope="col">Month</th><th scope="col" class="num v2-c4">VC4</th><th scope="col" class="num v2-c20">VC20</th><th scope="col" class="num v2-c5">VC5+</th><th scope="col" class="num">Total</th><th scope="col" class="num v2-cr">Replace</th><th scope="col" class="num">Chassis</th><th scope="col" class="num">vs prev</th></tr></thead><tbody>${body}</tbody></table></div><p class="v2-note">${note || ''}</p></div>`;
  }
  function v2ClassTable(cols) {
    if (!cols || !cols.length) return '';
    const keys = [...CLS7];
    cols.forEach((c) => Object.keys(c.map || {}).forEach((k) => { if (!keys.includes(k) && k !== 'Other') keys.push(k); }));
    if (cols.some((c) => v2N(c.map && c.map.Other))) keys.push('Other');
    const used = keys.filter((k) => cols.some((c) => v2N(c.map && c.map[k])));
    if (!used.length) return '';
    const dot = (k) => `<i class="v2-dot" data-v2c="${esc(String(k).toLowerCase())}"></i>`;
    const body = used.map((k) => `<tr><th scope="row">${dot(k)}${esc(k)}</th>${cols.map((c) => { const v = v2N(c.map && c.map[k]); return `<td class="num"${v && c.spec && k !== 'Other' ? v2Go(`${c.spec}&cls=${encodeURIComponent(rcClsList(k).join(','))}`, `${c.label} · ${k}`) : ''}>${v ? U.fmt(v) : '<span class="v2-dim">0</span>'}</td>`; }).join('')}</tr>`).join('');
    const foot = cols.map((c) => `<td class="num">${U.fmt(v2Sum(c.map))}</td>`).join('');
    return `<div class="v2-card"><div class="v2-ch"><b>All classes · three months + stock</b><small>tap a number for its rows</small></div><div class="v2-scroll"><table class="v2-t v2-ct"><thead><tr><th scope="col">Class</th>${cols.map((c) => `<th scope="col" class="num">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${body}</tbody><tfoot><tr><th scope="row">Total</th>${foot}</tr></tfoot></table></div></div>`;
  }
  function v2TodoHtml(items) {
    if (!items || !items.length) return '';
    return `<div class="v4-card v4-todo"><div class="v4-card-h"><b>What to do now</b><span class="v4-pill new">NEW</span><span>from the numbers on this page</span></div><div class="v4-card-b"><ol>${items.map(([tone, txt], i) => `<li class="t-${tone}"><i>${i + 1}</i><span>${txt}</span></li>`).join('')}</ol></div></div>`;
  }
  // v3.125.881 — "Who to call" mobile: agent row → agent master (aliases / GV) → Agents Address book. The address book
  // can still be loading when the page opens, so the empty cells fill in once it is ready.
  const v2Ten = (v) => ((String(v || '').replace(/\D/g, '').match(/[6-9]\d{9}$/) || [])[0] || '');
  const v2CallBtn = (mb) => `<a class="v2-call-btn" href="tel:${mb}" title="Call ${mb}">📞 ${mb}</a>`;
  function v2Mob(a, ch) {
    if (FF.auth && FF.auth.can && !FF.auth.can('contacts')) return '';
    let mb = v2Ten(a.mobile || a.phone || a.mob);
    if (!mb) { try { mb = v2Ten(MP() && MP().mobileFor ? MP().mobileFor(a.name, a.id, '') : ''); } catch { mb = ''; } }
    if (!mb) { const r = addrPackFind(ch, a.id || '', '', a.name); if (r && r.length) mb = v2Ten((r.find((x) => v2Ten(x.mobile)) || {}).mobile); }
    return mb;
  }
  function v2FillMobs() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('[data-v2-mob]').forEach((el) => {
      const [ch, id, ...nm] = String(el.dataset.v2Mob || '').split('|');
      const mb = v2Mob({ id, name: nm.join('|') }, ch);
      if (mb) el.outerHTML = v2CallBtn(mb); else el.removeAttribute('data-v2-mob');
    });
  }
  function v2CallHtml(agents, ch) {
    const idle = (Array.isArray(agents) ? agents : []).filter((a) => a && a.name && !v2N(a.cur) && v2N(a.stockTotal) > 0)
      .sort((a, b) => v2N(b.stockTotal) - v2N(a.stockTotal));
    if (!idle.length) return '';
    const tot = idle.reduce((s, a) => s + v2N(a.stockTotal), 0);
    const mob = (a) => { try { return v2Mob(a, ch) || ''; } catch { return ((String(a.mobile || a.phone || a.mob || '').match(/[6-9]\d{9}/) || [])[0] || ''); } };
    const mtdLab = (() => { try { const d = new Date(); return d.toLocaleString('en-US', { month: 'short' }).toUpperCase(); } catch { return 'MTD'; } })();
    const rows = idle.slice(0, 8).map((a) => {
      const mb = mob(a);
      return `<tr><th scope="row"><a href="#/masterSearch?q=${encodeURIComponent(a.name)}${a.id ? `&id=${encodeURIComponent(a.id)}` : ''}&ch=${ch}">${esc(a.name)}</a></th><td class="num"><b>${U.fmt(a.stockTotal)}</b></td><td class="num">${U.fmt(a.cur || 0)}</td><td class="small">${a.lastActive ? esc(a.lastActive) : '<span class="v4-dim">—</span>'}</td><td>${mb ? `<a class="v4-call" href="tel:${mb}">Call</a>` : '<span class="v4-dim">—</span>'}</td></tr>`;
    }).join('');
    return `<div class="v4-card tint-peach"><div class="v4-card-h"><b>Who to call · idle stock</b><span class="v4-pill new">NEW</span><span>${U.fmt(idle.length)} inactive · ${U.fmt(tot)} tags</span></div>
      <div class="v4-card-b flush"><div class="v4-scroll"><table class="v4-tbl"><thead><tr><th>AGENT</th><th class="num">STOCK</th><th class="num">${esc(mtdLab)}</th><th>LAST TAG</th><th><span class="v2-sr">Call</span></th></tr></thead><tbody>${rows}</tbody></table></div>
      <div class="v4-card-b"><p class="v4-note">Inactive agents sorted by stock held, so the first call frees the most tags.${idle.length > 8 ? ` Showing 8 of ${U.fmt(idle.length)}; the full list is in the Agents box.` : ''}</p></div></div></div>`;  }
  if (typeof document !== 'undefined' && !window.__v2TabsBound) {
    window.__v2TabsBound = true;
    document.addEventListener('click', (e) => {
      const b = e.target && e.target.closest && e.target.closest('[data-v2-go]'); if (!b) return;
      const prof = b.closest('.msp-prof') || b.closest('.msp-kpi-card'); if (!prof) return;
      const k = b.dataset.v2Go;
      const sec = k === 'rec' ? prof.querySelector('#msp-extras')
        : (prof.querySelector(`.msp-v2-sec[data-v2-sec="${k}"]`) || (k === 'team' ? (prof.querySelector('[data-v4-rank]') || prof.querySelector('#msp-rank')) : null));
      if (!sec) return;
      prof.querySelectorAll('.v2-tab').forEach((x) => x.classList.toggle('on', x === b));
      try { sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { sec.scrollIntoView(); }
    });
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
    const lastOf = (a) => { const x = (a.id && lastYm.get(`#${nId(a.id)}`)) || lastYm.get(`n:${nNm(a.name)}`) || ''; return x; };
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
    const names = [pr.name], ids = [pr.id].filter(Boolean);
    return { ch, names, ids, title: pr.name, isTl: !!isTl };
  }
  // 💰 v3.125.230 — payout box placeholder; payslip.js (on demand) isse bharta hai.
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
          data = await FF.auth.api('/api/dispatch-by', 'POST', { ch: sc.ch, names: sc.names, ids: sc.ids });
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
      const dt = `<td class="dt" rowspan="${span}"><b>${esc(dispDateY(r.date))}</b><small>${esc(dispAgo(r.date))}</small></td>`;
      const cell = (key, kind) => `<td class="n" data-dtb="${i}|${esc(key)}|${kind}">${pend}</td>`;
      const body = (cl.length ? cl : [['', r.total]]).map(([c, n], j) => `<tr class="g${g}${j === 0 ? ' g0' : ''}">${j === 0 ? dt : ''}<td class="c">${c ? dtbPill(c) : '<span class="dtb-z">—</span>'}</td><td class="n d">${U.fmt(n)}</td>${cell(c, 'i')}${cell(c, 's')}</tr>`).join('');
      const tot = multi ? `<tr class="g t${g}"><td class="c">Total</td><td class="n d">${U.fmt(r.total)}</td>${cell('', 'i')}${cell('', 's')}</tr>` : '';
      return body + tot;
    }).join('');
    return `<div class="dtb-wrap"><table class="dtb"><thead><tr><th>Date</th><th>Class</th><th class="n">Dispatched</th><th class="n">Issued</th><th class="n">In stock</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  }
  function dtbSet(box, i, key, kind, v) {
    const td = box.querySelector(`[data-dtb="${i}|${key}|${kind}"]`); if (!td) return false;
    const val = Number(v) || 0, name = kind === 'i' ? 'issued' : 'stock';
    td.innerHTML = `<button type="button" class="dtb-b ${kind === 'i' ? 'iss' : 'stk'}${val ? '' : ' zero'}" data-dsp-open="${i}|${name}|${esc(key)}" title="${kind === 'i' ? 'Issue ho chuke' : 'Abhi stock me'} — click = list + CSV">${U.fmt(val)}</button>`;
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
    const list = (d.recent || []).slice(0, 5);
    main.innerHTML = `${esc(dispDateY(d.last.date))} <small class="dim">${esc(dispAgo(d.last.date))}</small>`;
    sub.innerHTML = `${dispTableHtml(list)}${d.totalDispatches > list.length ? `<div class="dim small dsp-more">+${U.fmt(d.totalDispatches - list.length)} and · click for all</div>` : ''}`;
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
        <td class="dsx-dt">${x.date ? `<b>${dtxt(x.date)}</b>${x.time ? `<small>${esc(x.time)}</small>` : ''}` : ''}</td>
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
  async function fillV4Dh(host) {
    const el = host && host.querySelector('[data-v4-dh]');
    if (!el || el.__v4dh) return;
    el.__v4dh = true;
    const body = el.querySelector('tbody');
    const noteEl = el.querySelector('[data-v4-dh-note]');
    let sc = {}; try { sc = JSON.parse(el.dataset.v4Dh); } catch { return; }
    try {
      const d = await dispFetch(sc);
      const list = (d.recent || []).slice(0, 5);
      if (d.none) { if (body) body.innerHTML = `<tr><td colspan="4" class="dim">${esc(d.reason || 'Dispatch ledger sheet is not configured (Settings → Dispatch ledger).')}</td></tr>`; return; }
      if (!list.length) { if (body) body.innerHTML = '<tr><td colspan="4" class="dim">Stock sheet me koi dispatch nahi mila.</td></tr>'; return; }
      const rows = list.map((r) => {
        const st = r.st || null;
        const used = st && st.issued != null ? U.fmt(st.issued) : '—';
        const left = st && st.stock != null ? U.fmt(st.stock) : '—';
        return `<tr><td class="date">${esc(dispDate(r.date))}</td><td class="num">${U.fmt(r.total)}</td><td class="num">${used}</td><td class="num left">${left}</td></tr>`;
      });
      if (body) body.innerHTML = rows.join('');
      if (noteEl) {
        const last = list[0] && list[0].date;
        let note = '';
        if (last) {
          const days = Math.max(0, Math.round((Date.now() - new Date(String(last).slice(0, 10) + 'T00:00:00')) / 86400000));
          note = days > 45
            ? `<p class="v4-note red">Last dispatch ${U.fmt(days)} days ago — current stock came another way.</p>`
            : `<p class="v4-note">Last dispatch ${U.fmt(days)} days ago.</p>`;
        }
        noteEl.innerHTML = note;
      }
    } catch (err) {
      if (body) body.innerHTML = `<tr><td colspan="4" class="dim">${esc(String((err && err.message) || err))}</td></tr>`;
    }
  }
  // v3.125.885 — strip ka LAST DISPATCH: index me date na ho (TL ki apni row) to dispatch ledger (Stock sheet) se bharo.
  function fillV4LastDisp(host) {
    const el = host && host.querySelector('[data-v4-lastdisp]');
    if (!el || el.__v4ld) return;
    el.__v4ld = true;
    let sc; try { sc = JSON.parse(el.dataset.v4Lastdisp); } catch { return; }
    const paint = (d) => {
      if (!el.isConnected) return;
      const v = el.querySelector('.v4-det-v'), sub = el.querySelector('.v4-det-sub');
      const k = d && d.last && d.last.date;
      if (!k) { if (v) v.innerHTML = '<b class="dim">—</b>'; if (sub) sub.textContent = d && d.none ? 'dispatch ledger not set' : 'no dispatch in the stock sheet'; return; }
      if (v) v.innerHTML = `<b class="red">${esc(dispDateY(k))}</b><span class="v4-det-x">· ${esc(dispAgo(k))}</span>`;
      if (sub) sub.textContent = d.last.total ? `${U.fmt(d.last.total)} tags sent` : 'from the stock sheet';
    };
    const saved = dsBySaved(sc);
    if (saved) paint(saved);
    dispFetch(sc).then(paint).catch(() => { if (!saved) paint(null); });
  }
  function fillDispBoxes(host) {
    try { fillV4Dh(host).catch(() => {}); } catch { /* optional */ }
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
        if (main) main.textContent = '—'; if (sub) sub.textContent = String((err && err.message) || err);
      });
    });
  }
  function openDispDrawer(box) {
    const d = box.__disp; let sc; try { sc = JSON.parse(box.dataset.mspDispBox); } catch { return; }
    if (!d || !d.recent || !d.recent.length || !FF.app || !FF.app.openDrawer) return;
    const rows = d.recent.map((r) => `<tr><td>${esc(dispDate(r.date))}<br><small class="dim">${esc(dispAgo(r.date))}</small></td><td class="num"><b>${U.fmt(r.total)}</b></td><td>${dispPills(r.cls)}</td><td class="small">${(r.ranges || []).map((x) => `${esc(x.cls || '')} ${U.fmt(x.qty)}: ${esc(x.first)} → ${esc(x.last)}`).join('<br>')}</td></tr>`).join('');
    FF.app.openDrawer({ kicker: `${sc.ch === 'gv' ? 'GV' : 'FF'} dispatch ledger`, title: `${sc.title} · recent dispatches`, sub: `${U.fmt(d.totalDispatches || d.recent.length)} dispatch dates found · showing latest ${d.recent.length}`, body: `<div class="table-wrap"><table class="tbl compact"><thead><tr><th>Date</th><th class="num">Tags</th><th>Class-wise</th><th>Barcode range</th></tr></thead><tbody>${rows}</tbody></table></div>` });
  }
  // ===== 📊 v3.125.112 — Roz ka issuance (agent / TL): current · last · before-last month, hover = VC4 / VC20 / VC5+ / Replacement / Chassis =====
  function issBoxHtml(pr, isTl, ch) {
    const sc = { ch, isTl: !!isTl, name: pr.name || '', id: String(pr.id || pr.sub || '').trim() };
    return `<div class="mp-kpi msp-kpi k12 msp-iss-box" data-msp-iss-box="${esc(JSON.stringify(sc))}"><small>📊 Daily issuance · ${ch === 'gv' ? 'GV Partner' : 'First Forward'}</small><div class="msp-iss-body"><span class="dim small">Loading…</span></div></div>`;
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
    const ym = yms.includes(box.__issYm) ? box.__issYm : cur;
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
    const tips = days.map((d, i) => `<b>${esc(lab(i))}</b><br>VC4: <b>${U.fmt(d.vc4)}</b><br>VC20: <b>${U.fmt(d.vc20)}</b><br>VC5+: <b>${U.fmt(d.vc5p)}</b><br>🔁 Replacement: <b>${U.fmt(d.rep)}</b><br>🔧 Chassis: <b>${U.fmt(d.chs)}</b><br>Total: <b>${U.fmt(d.total)}</b>`);
    const chart = FF.charts ? FF.charts.bars({
      labels: days.map((_, i) => String(i + 1)), tipLabels: days.map((_, i) => lab(i)), tips, height: 190, showValues: true, ym,
      // 🌈 v3.125.271 — roz ka bar class ke rang me: VC4 neela · VC20 halka orange · VC5+ gehra orange
      // v3.125.755 — owner's colours: VC4 blue (no purple) · VC20 light orange · VC5+ dark orange
      series: [{ name: 'VC4', values: days.map((d) => d.vc4), color: '#2563eb', force: true }, { name: 'VC20', values: days.map((d) => d.vc20), color: '#fdba74', force: true }, { name: 'VC5+', values: days.map((d) => d.vc5p), color: '#c2410c', force: true }],
      legendAlways: true
    }) : '';
    const active = days.filter((d) => d.total > 0).length;
    // v3.125.115 — Run-rate table: per day (calendar din) + month-end expected; pichhle months ke per-day se tulna
    const today = new Date();
    const isCur = ym === U.reportYm();
    const elapsed = isCur ? Math.max(1, Math.min(n, sc.ch === 'gv' ? today.getDate() : today.getDate() - 1)) : n;
    const prevYm = U.prevMonthKey(ym), pn = U.daysInMonth(prevYm);
    const prevSum = { vc4: 0, vc20: 0, vc5p: 0, total: 0 };
    for (const r of rows) { if (r.ym !== prevYm) continue; const q = Number(r.n) || 0; prevSum.total += q; if (r.group === 'VC4') prevSum.vc4 += q; else if (r.group === 'VC20') prevSum.vc20 += q; else prevSum.vc5p += q; }
    const rr = (v, d) => (d ? v / d : 0);
    const f1 = (v) => (v >= 10 ? U.fmt(Math.round(v)) : (Math.round(v * 10) / 10).toFixed(1));
    const rrRow = (cls, label, k) => {
      const v = sum(k), rate = rr(v, elapsed), prate = rr(prevSum[k], pn);
      const ch = prate ? Math.round(((rate - prate) / prate) * 100) : null;
      const chHtml = ch === null ? '<span class="dim">—</span>' : `<span class="${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch)}%</span>`;
      return `<tr class="${cls}"><th>${label}</th><td>${U.fmt(v)}</td><td><b>${f1(rate)}</b></td>${isCur ? `<td><b>${U.fmt(Math.round(rate * n))}</b></td>` : ''}<td>${f1(prate)}</td><td>${chHtml}</td></tr>`;
    };
    const rrTable = `<div class="msp-rr-wrap"><table class="msp-rr"><thead><tr><th>Run-rate</th><th>Issued</th><th>Per day</th>${isCur ? '<th>Expected month-end</th>' : ''}<th>${esc(mName(prevYm))} per day</th><th>vs ${esc(mName(prevYm))}</th></tr></thead><tbody>
      ${rrRow('vc4', 'VC4', 'vc4')}${rrRow('vc20', 'VC20', 'vc20')}${rrRow('vc5p', 'VC5+', 'vc5p')}${rrRow('tot', 'Total', 'total')}
    </tbody></table><div class="dim small">Per day = issued ÷ ${elapsed} din${isCur ? ` (1–${elapsed} ${esc(mName(ym))}${sc.ch === 'gv' ? '' : ' · FF data T+1'})` : ''} · ${esc(mName(prevYm))} = poora mahina ÷ ${pn} din</div></div>`;
    const chip = (cls, k, v) => `<span class="msp-iss-chip ${cls}"><i>${k}</i><b>${U.fmt(v)}</b></span>`;
    body.innerHTML = `<div class="msp-iss-head"><div class="msp-iss-tabs">${tabs}</div><div class="msp-iss-chips">${chip('vc4', 'VC4', sum('vc4'))}${chip('vc20', 'VC20', sum('vc20'))}${chip('vc5p', 'VC5+', sum('vc5p'))}${chip('rep', '🔁 Replace', sum('rep'))}${chip('chs', '🔧 Chassis', sum('chs'))}${chip('tot', `Total · ${active} din`, sum('total'))}</div></div>
      ${rrTable}
      ${sum('total') ? chart : `<div class="dim small" style="padding:18px 4px">${esc(mName(ym))} ${y} me no issuance.</div>`}`;
    void m;
  }
  function fillIssBoxes(host) {
    const boxes = host ? host.querySelectorAll('[data-msp-iss-box]') : [];
    boxes.forEach((box) => {
      const go = () => { try { issRender(box); } catch (err) { const b = box.querySelector('.msp-iss-body'); if (b) b.innerHTML = `<span class="dim small">${esc(String((err && err.message) || err))}</span>`; } };
      const daily = FF.store && FF.store.get && FF.store.get('daily');
      if (daily && daily.length) go();
      else if (FF.store && FF.store.need) Promise.resolve(FF.store.need('daily')).then(() => { box.__issRows = null; go(); }).catch(go);
      else go();
    });
  }
  document.addEventListener('click', (e) => {
    const tb = e.target && e.target.closest && e.target.closest('[data-iss-ym]');
    if (!tb) return;
    const box = tb.closest('[data-msp-iss-box]'); if (!box) return;
    e.preventDefault(); e.stopPropagation();
    box.__issYm = tb.dataset.issYm; issRender(box);
  }, true);
  // ===== 🪪 FASTag KYC box — EIR CUSTOMER_FULL_KYC (TRUE = full KYC, FALSE = not KYC): last + current month, class-wise =====
  const kycByCache = new Map();
  const kycPct = (p) => (p === null || p === undefined ? '—' : `${p.toFixed(1)}%`);
  function kycBoxHtml(pr, isTl, ch) {
    // GV: EIR me GV agent ka naam nahi hota → GV Master ke tag IDs se EIR KYC (model.loadGvKycMonthly).
    const f = ch === 'gv' ? { gv: 1, id: pr.id || pr.sub || '', tl: isTl ? 1 : 0 } : (isTl ? { tl: pr.name } : { agent: pr.name });
    return `<div class="mp-kpi msp-kpi k12 msp-disp-box msp-kyc-box kpi-clickable" data-msp-kyc-box="${esc(JSON.stringify({ f, t: pr.name }))}" role="button" tabindex="0" title="Click for detailed KYC dashboard"><small>🪪 FASTag KYC ratio · last vs current month</small><b class="msp-kyc-main">…</b><em class="msp-disp-sub"><span class="dim small">Loading…</span></em></div>`;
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
  function kycPaint(box, rows) {
    const main = box.querySelector('.msp-kyc-main'), sub = box.querySelector('.msp-disp-sub');
    if (!main || !sub) return;
    const cur = FF.util.reportYm(), last = FF.util.prevMonthKey(cur);
    const M = FF.model, U = FF.util;
    const pk = (ym, g) => (r) => r.ym === ym && (!g || r.group === g);
    const c = M.kycRatio(rows, pk(cur)), l = M.kycRatio(rows, pk(last));
    if (!c.total && !l.total) {
      main.textContent = '—';
      const gvNote = rows && rows.issued !== undefined ? ` (GV Master me ${U.fmt(rows.issued)} tag issued · KYC found in EIR ${U.fmt(rows.matched || 0)})` : '';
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
      kycFetch(f).then((rows) => { if (box.isConnected) kycPaint(box, rows || []); }).catch((err) => {
        if (!box.isConnected) return;
        const main = box.querySelector('.msp-kyc-main'), sub = box.querySelector('.msp-disp-sub');
        box.__kycDone = false;
        if (autoRetryBox(box, '__kycDone', fillKycBoxes, host)) { if (sub) sub.innerHTML = '<span class="dim small">A bit busy — reloading automatically…</span>'; return; }
        if (main) main.textContent = '—'; if (sub) sub.textContent = String((err && err.message) || err);
      });
    });
  }
  function ageBoxHtml(pr, isTl, ch) {
    if (!FF.stockAge) return '';
    const sc = ageScopeOfPr(pr, isTl, ch);
    return `<div class="mp-kpi msp-kpi k11 msp-age-box" data-msp-age="${esc(JSON.stringify(sc))}"><small>🧓 Stock ageing <button type="button" class="msp-age-dl" data-msp-age-dl title="Saare stock tags (age ke saath) Excel">⬇</button></small><div class="msp-age-list">${U.loader ? U.loader('', { size: 'sm' }) : '…'}</div></div>`;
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
    const v4boxes = host ? host.querySelectorAll('[data-v4-age], [data-v4-oldstock]') : [];
    if ((!boxes.length && !v4boxes.length) || !FF.stockAge) return;
    FF.stockAge.ready().then(() => {
      // 🎯 v4: stock-age bar (Team stock / Stock in hand) + "Stock 6 months +" KPI
      v4boxes.forEach((el) => {
        if (el.__v4ageDone) return;
        let sc; try { sc = JSON.parse(el.dataset.v4Age || el.dataset.v4Oldstock); } catch { return; }
        const node = FF.stockAge.nodeFor(sc);
        if (!node) return;
        el.__v4ageDone = true;
        const a = ageSplit(node);
        const tot = a.n.reduce((x, y) => x + y, 0) || 1;
        if (el.hasAttribute('data-v4-age')) {
          const bars = el.querySelectorAll('.v4-age-bar i');
          bars.forEach((b, i) => { b.style.flex = String(Math.max(a.n[i] > 0 ? 1 : 0.0001, a.n[i] || 0)); if (!a.n[i]) b.style.opacity = '0.25'; });
          el.querySelectorAll('[data-v4-age-n]').forEach((sp) => { const i = Number(sp.dataset.v4AgeN); sp.textContent = U.fmt(a.n[i] || 0); });
        } else {
          const v = el.querySelector('[data-v4-oldstock-v]'), sp = el.querySelector('[data-v4-oldstock-s]');
          if (v) v.textContent = U.fmt(a.n[4] || 0);
          if (sp) sp.textContent = `${Math.round(((a.n[4] || 0) * 100) / tot)}% of stock is old`;
        }
      });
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
        list.innerHTML = AGE_BUCKETS.map((b, i) => `<button type="button" class="msp-age-row ${b.tone}" data-msp-age-b="${i}" title="${esc(b.label)} wale tags dekho"><span>${b.label}</span><i style="--w:${Math.round((a.n[i] / max) * 100)}%"></i><b>${U.fmt(a.n[i])}</b></button>`).join('')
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
      const body = `<p class="dim small">${U.fmt(rows.length)} tags · ${esc(b.label)} purane (allocation date se)${rows.length > show.length ? ' · pehli 500 shown — sab ke liye ⬇ Excel' : ''}</p>${top ? `<div class="kd-chips">${top}</div>` : ''}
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
      const summary = [['Naam', reportName], ['Report time', new Date().toLocaleString('en-IN')]];
      sets.forEach(({ ch, pr, d }) => {
        const c = (pr.calc && pr.calc.total) || {}, t = pr.totals || {}, s = pr.stock || {};
        const ages = AGE_BUCKETS.map((b) => d.stock.filter((x) => bucketOfAge(x.age) === b).length);
        summary.push([], [`${ch === 'gv' ? '🟩 GV Partner' : '🟦 First Forward'} · ${d.isTl ? 'TL' : 'Agent'}`, pr.name],
          ['Stock (total)', s.total || d.stock.length], ['Stock cover (din)', c.cover != null ? Math.round(c.cover) : ''], ['Run-rate / day', c.rate != null ? Math.round(c.rate * 10) / 10 : ''],
          [`Issued ${U.labelYM ? U.labelYM(d.cur) : d.cur}`, t.curTotal || 0], [`Issued ${U.labelYM ? U.labelYM(d.last) : d.last}`, t.lastTotal || 0], ['Priority', pr.priority || ''],
          ...AGE_BUCKETS.map((b, i) => [`Ageing · ${b.label}`, ages[i]]));
        const L = (ym) => (U.labelYM ? U.labelYM(ym) : ym);
        // 1) Stock + pivot — ageing buckets are added to the stock pivot automatically.
        const sp = pivot(d.stock, (x) => x.agent || '—', (x) => x.cls || 'NA');
        const ageCols = [...AGE_BUCKETS.map((b) => b.label), 'No date'];
        const ap = pivot(d.stock, (x) => x.agent || '—', (x) => (bucketOfAge(x.age) || { label: 'No date' }).label, ageCols);
        const ageMap = new Map(ap.rows.map((r) => [r[0], r.slice(1, 1 + ageCols.length)]));
        if (want('stock')) sheets.push({ name: `Stock pivot${sfx(ch)}`, header: ['Agent', ...sp.cols, 'Total', ...ageCols.map((c) => `Age · ${c}`)], rows: sp.rows.map((r) => [...r, ...(ageMap.get(r[0]) || ageCols.map(() => 0))]) });
        if (want('stock')) sheets.push({ name: `Stock${sfx(ch)}`, header: AGE_HEAD, rows: d.stock.map(ageRowCells) });
        // 2) Current month issuance + pivot, 3) Last month issuance + pivot
        [[d.cur, 'Current', 'cur'], [d.last, 'Last', 'last']].filter((x) => want(x[2])).forEach(([ym, lbl]) => {
          const rows = d.issue.filter((r) => ymOf(r[0]) === ym);
          const ip = pivot(rows, (r) => r[7] || '—', (r) => r[3] || 'NA');
          sheets.push({ name: `${lbl} issuance pivot${sfx(ch)}`.slice(0, 31), header: [`Agent · ${L(ym)}`, ...ip.cols, 'Total'], rows: ip.rows });
          sheets.push({ name: `${lbl} issuance${sfx(ch)}`.slice(0, 31), header: (FF.kpiDetail && FF.kpiDetail.RAW_HEAD) || ['Date', 'Tag ID', 'VRN', 'Class', 'Type', 'VRN type', 'Status', 'Agent', 'Agent ID', 'TL', 'Channel', 'Barcode / serial'], rows });
        });
      });
      sheets.unshift({ name: 'Summary', header: ['Field', 'Value'], rows: summary });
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
    const status = (o) => (o.curN > 0 && o.lastFull === 0 ? 'new' : o.curN === 0 && o.lastN > 0 ? 'stopped' : o.curN > o.lastN ? 'up' : o.curN < o.lastN ? 'down' : 'flat');
    const fin = (map) => [...map.values()].map((o) => ({ ...o, delta: o.curN - o.lastN, st: status(o) })).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.curN - a.curN);
    const P = fin(people), C = fin(classes);
    const tot = P.reduce((a, o) => ({ cur: a.cur + o.curN, last: a.last + o.lastN }), { cur: 0, last: 0 });
    return { cut, P, C, tot };
  }
  const GROWTH_ST = { new: '<span class="msp-hl blue">🆕 New</span>', stopped: '<span class="msp-hl red">⏹ Stopped</span>', up: '<span class="msp-hl green">▲ Existing · up</span>', down: '<span class="msp-hl amber">▼ Existing · down</span>', flat: '<span class="msp-hl">= Existing · same</span>' };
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
      const body = `<p class="dim small">Same period compared: days 1–${g.cut} of ${esc(L(d.cur))} vs days 1–${g.cut} of ${esc(L(d.last))}. New = no issuance at all last month. Stopped = issued last month, none this month.</p>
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
  const RANK = { sort: 'cur', data: {}, open: false };   // v3.125.884 — header "Dec MTD" + TAGS column → default sort by tags
  function rankRows(pr, ch) {
    const c = (pr.calc && pr.calc.total) || {};
    const el = Math.max(1, Number(c.elapsed) || new Date().getDate());
    const m = pr.months || {};
    const lastDays = m.last ? U.daysInMonth(m.last) : 30;
    const list = (pr.agents || []).filter((a) => a && a.name && (a.cur || a.last || a.stockTotal));
    const maxCur = Math.max(1, ...list.map((a) => a.cur || 0));
    // 🎯 v4: per-agent VC4 (sheet) + REPL · worked DAYS (daily rows) — ek hi pass
    const curYm = m.cur || U.ymKey(new Date());
    const repl = new Map(), daySets = new Map();
    try {
      let daily = [];
      if (ch === 'gv' && FF.gv && FF.gv.liveDailyRows) { try { daily = FF.gv.liveDailyRows() || []; } catch { daily = []; } }
      if (!daily.length) daily = (FF.store && FF.store.get && FF.store.get('daily')) || [];
      const isRep = (r) => String(r.type || '').toUpperCase() === 'REPLACEMENT' || /replacement/i.test(String(r.status || ''));
      for (const r of daily) {
        if (!(Number(r.n) > 0)) continue;
        if (String(r.ym || String(r.key || '').slice(0, 6)) !== curYm) continue;
        // ID aur naam dono keys par rakho — sheet ki agent ID aur daily ki ID kabhi alag format me hoti hai (pehle "0/12" aata tha)
        const keys = [r.agentId ? `#${normId(r.agentId)}` : '', r.agentName ? `n:${normName(r.agentName)}` : ''].filter((k) => k && k !== '#' && k !== 'n:');
        if (!keys.length) continue;
        for (const akey of keys) {
          if (isRep(r)) repl.set(akey, (repl.get(akey) || 0) + (Number(r.n) || 0));
          if (r.key) { let s2 = daySets.get(akey); if (!s2) { s2 = new Set(); daySets.set(akey, s2); } s2.add(String(r.key)); }
        }
      }
    } catch { /* optional data */ }
    const rows = list.map((a) => {
      const rate = (a.cur || 0) / el, lastRate = (a.last || 0) / lastDays;
      const growth = lastRate ? ((rate - lastRate) / lastRate) * 100 : (rate ? 100 : 0);
      const sell = (a.cur || 0) + (a.stockTotal || 0) ? (a.cur || 0) / ((a.cur || 0) + (a.stockTotal || 0)) * 100 : 0;
      const cover = rate ? (a.stockTotal || 0) / rate : null;
      const score = Math.round(((a.cur || 0) / maxCur) * 50 + (sell / 100) * 30 + (Math.max(-100, Math.min(100, growth)) + 100) / 200 * 20);
      const kId = a.id ? `#${normId(a.id)}` : '', kNm = `n:${normName(a.name)}`;
      const akey = kId && daySets.has(kId) ? kId : kNm;
      return { name: a.name, id: a.id || '', cur: a.cur || 0, last: a.last || 0, stock: a.stockTotal || 0, rate, growth, sell, cover, score, priority: a.priority || '',
        vc4: Number(a.curVc4) || 0, repl: repl.get(akey) || 0, days: (daySets.get(akey) || new Set()).size, hasDays: daySets.has(akey) };
    });
    return rows;
  }
  function rankSorted(rows, by) {
    const k = { score: (x) => -x.score, cur: (x) => -x.cur, growth: (x) => -x.growth, sell: (x) => -x.sell, cover: (x) => (x.cover == null ? 1e9 : x.cover) }[by] || ((x) => -x.score);
    return rows.slice().sort((a, b) => k(a) - k(b) || b.cur - a.cur);
  }
  function rankHtml(ch, pr) {
    if (!pr || !/tl$/.test(String(pr.kind || ''))) return '';
    const rows = rankRows(pr, ch);
    if (rows.length < 2) return '';
    RANK.data[ch] = { pr, rows };
    const by = RANK.sort, list = rankSorted(rows, by), n = list.length;
    const chip = (k, label) => `<button type="button" class="chip${by === k ? ' on' : ''}" data-msp-rank-sort="${k}">${label}</button>`;
    const m = pr.months || {};
    const mshort = m.cur ? new Date(Number(m.cur.slice(0, 4)), Number(m.cur.slice(5, 7)) - 1, 1).toLocaleString('en-US', { month: 'short' }) : '';
    const elapsedR = Math.max(1, Number((pr.calc && pr.calc.total && pr.calc.total.elapsed) || new Date().getDate()));
    const sumCur = list.reduce((a, x) => a + x.cur, 0) || 1;
    const sum = (k) => list.reduce((a, x) => a + (Number(x[k]) || 0), 0);
    const SHOW = 10;
    const body = list.map((x, i) => `<tr class="${i < 3 ? 'top' + (i + 1) : ''}${i >= SHOW ? ' more' : ''}">
        <td class="rk">#${i + 1}</td>
        <td class="nm"><a href="#/masterSearch?q=${encodeURIComponent(x.name)}${x.id ? `&id=${encodeURIComponent(x.id)}` : ''}&ch=${ch}">${esc(x.name)}</a></td>
        <td class="num"><b>${U.fmt(x.cur)}</b></td>
        <td class="num share">${((x.cur / sumCur) * 100).toFixed(1)}%</td>
        <td class="num c4">${U.fmt(x.vc4)}</td>
        <td class="num rp">${x.repl ? U.fmt(x.repl) : '—'}</td>
        <td class="num days">${x.hasDays || !x.cur ? `${U.fmt(x.days)}/${U.fmt(elapsedR)}` : '<span class="v4-dim" title="Day-wise rows not found for this agent">—</span>'}</td>
        <td class="num">${U.fmt(x.stock)}</td>
        ${!x.cur && !x.last ? '<td class="num tr"><span class="v4-dim" title="No tags this month or last month">—</span></td>' : `<td class="num tr ${x.growth >= 0 ? 'up' : 'dn'}" title="vs last month ${x.growth >= 0 ? '+' : ''}${Math.round(x.growth)}%">${x.growth >= 0 ? '▲' : '▼'}</td>`}
      </tr>`).join('');
    const foot = `<tr class="teamrow"><th colspan="2">Team · ${U.fmt(n)} agents</th><td class="num">${U.fmt(sum('cur'))}</td><td class="num">100%</td><td class="num">${U.fmt(sum('vc4'))}</td><td class="num">${U.fmt(sum('repl'))}</td><td class="num">${U.fmt(elapsedR)}/${U.fmt(elapsedR)}</td><td class="num">${U.fmt(sum('stock'))}</td><td></td></tr>`;
    const canX = FF.auth && FF.auth.can && FF.auth.can('export');
    const moreBtn = n > SHOW ? `<button type="button" class="v4-rank-more" data-v4-rank-more>${RANK.open ? `Show top ${SHOW} only` : `Show all ${U.fmt(n)} agents`}</button>` : '';
    return `<div data-v4-rank><section class="v4-card v4-rank${RANK.open ? ' open' : ''}" data-msp-rank-ch="${ch}"><div class="v4-card-h"><b>Agent ranking · ${esc(mshort)} MTD</b><button type="button" class="linkbtn" data-v4-agents="all">All ${U.fmt((pr.agentCount != null ? pr.agentCount : n))} agents →</button></div>
      <div class="v4-card-b flush"><div class="v4-scroll"><table class="v4-tbl v4-rank-tbl"><thead><tr><th>#</th><th>AGENT</th><th class="num">TAGS</th><th class="num">SHARE</th><th class="num c4">VC4</th><th class="num rp">REPL.</th><th class="num">DAYS</th><th class="num">STOCK</th><th class="num">TREND</th></tr></thead><tbody>${body}</tbody><tfoot>${foot}</tfoot></table></div>${moreBtn}</div>
      <div class="v4-rank-sorts"><span class="dim small">Sort:</span>${chip('score', 'Score')}${chip('cur', 'Issuance')}${chip('growth', 'Growth')}${chip('sell', 'Stock use')}${chip('cover', 'Cover')}${canX ? `<button type="button" class="chip" data-msp-rank-xlsx="${ch}">⬇ Excel</button>` : ''}</div>
      <div class="v4-card-b" style="padding-top:0"><p class="v4-rank-note">Sort by score, MTD, growth, stock or cover — download the ranking as Excel.</p></div></section></div>`;
  }
  function paintRank(ch, pr) {
    if (!pr || pr.partial || !/tl$/.test(String(pr.kind || ''))) return;
    RANK.data[ch] = { pr, rows: rankRows(pr, ch) };
    const host = document.querySelector('.msp-prof.v4 [data-v4-rank]') || document.getElementById('msp-rank');
    if (!host) return;
    const old = host.querySelector(`[data-msp-rank-ch="${ch}"]`);
    const html = rankHtml(ch, pr);
    if (!html) return;
    if (old) old.outerHTML = html; else host.insertAdjacentHTML('beforeend', html);
  }

  document.addEventListener('click', (e) => {
    const t = e.target; if (!t || !t.closest) return;
    const rmore = t.closest('[data-v4-rank-more]');
    if (rmore) {
      e.preventDefault();
      RANK.open = !RANK.open;
      const sec = rmore.closest('.v4-rank');
      if (sec) { sec.classList.toggle('open', RANK.open); const n2 = sec.querySelectorAll('.v4-rank-tbl tbody tr').length; rmore.textContent = RANK.open ? 'Show top 10 only' : `Show all ${U.fmt(n2)} agents`; }
      return;
    }
    const srt = t.closest('[data-msp-rank-sort]');
    if (srt) { RANK.sort = srt.dataset.mspRankSort; Object.keys(RANK.data).forEach((ch) => { const host = document.querySelector('.msp-prof.v4 [data-v4-rank]') || document.getElementById('msp-rank'); const old = host && host.querySelector(`[data-msp-rank-ch="${ch}"]`); if (old) old.outerHTML = rankHtml(ch, RANK.data[ch].pr); }); return; }
    const rx = t.closest('[data-msp-rank-xlsx]');
    if (rx) {
      const d = RANK.data[rx.dataset.mspRankXlsx]; if (!d) return;
      FF.xlsx.download(`${U.slug(d.pr.name)}-agent-ranking-${U.stamp()}.xlsx`, [{ name: 'Ranking', header: ['Rank', 'Agent', 'Agent ID', 'Score', 'MTD', 'Last month', 'Growth %', 'Stock', 'Stock use %', 'Cover (din)', 'Priority'], rows: rankSorted(d.rows, RANK.sort).map((x, i) => [i + 1, x.name, x.id, x.score, x.cur, x.last, Math.round(x.growth), x.stock, Math.round(x.sell), x.cover == null ? '' : Math.round(x.cover), x.priority]) }]);
      return;
    }
  });

  FF.pages.masterSearch = { title: 'Master Search', render: (...a) => { try { if (FF.auth && (FF.auth.isAdmin && FF.auth.isAdmin() || FF.auth.can && (FF.auth.can('addressFF') || FF.auth.can('addressGV')))) addrPackLoad(); } catch { /* optional */ } return pageRender(...a); } };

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

  FF.masterSearch = {
    buildLight, buildFull, warmFull, barcodeSuggest, allPeople, invalidate, search, preferNameMatches, suggestItems, resultsHtml, openPanel, closePanel,
    mountTopbar, openSearchPage, onIndexReady, personByKey, linkedTlFor, teamPeopleFor, _limits: LIMITS,
    gvc: GVC,
    reloadCommission() { GVC.data = null; GVC.failAt = 0; return GVC.load(true); },
    get ready() { return !!(state.light); }, get heavyReady() { return !!(state.full && state.full.fullLoaded); },
    get topbarMounted() { return mountedTopbar; },
    _snap: SNAP, _addr: ADDR_CACHE, _addrPack: ADDR_PACK,
    label: KIND_LABEL
  };
})(window.FF);