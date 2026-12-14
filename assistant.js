/* 🎙️ Dashboard Voice/Text Assistant — mic se pucho, turant jawab pao.
   "Aaj ka Rahul ka issuance", "stock kya hai", "chassis ke kitne" — sab preloaded data se
   turant answer (koi extra Google query nahi). Mic = Web Speech API (hi-IN/en-IN), jawab
   speechSynthesis se bol kar bhi sun sakte hain.
   ✍️ Speak-to-type — bol kar input box me likho, edit karke send karo (dictation mode).
   🎛 Voice Studio — default system voices (Hindi/English + speed + pitch) YA "Meri awaaz":
   apni voice ka sample record/upload karo → uski pitch/pace/timbre analyze kar ke assistant
   usi tone me bolta hai (browser TTS tone-match; profile localStorage me, audio store nahi hota).
   🌐 Hinglish ⇄ English toggle (panel header) + 🧠 context memory — "Rahul ka issuance" ke
   baad "iska stock?" bhi samajh aata hai. Feature flag: features.askBox. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util, S = FF.store, G = FF.gv, M = FF.model;
  const esc = U.esc, clean = U.clean;
  const norm = (v) => clean(v).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const money = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  let mounted = false, panel = null, log = null, speakOn = true, busy = false;
  let lang = U.voicePrefs().lang === 'hi' ? 'hi' : 'en';   // English by default
  // 🧠 conversation context — pichhle agent ka naam follow-up questions ke liye.
  const ctx = { agent: null, chips: [], lastBot: '' };
  // 🎧 hands-free conversation mode (Alexa-style) — jawab ke baad khud dobara sunta hai.
  let convMode = U.voicePrefs().convMode === true, convTurns = 0, greeted = false;

  // ---------- helpers ----------
  const fmt = (v) => U.fmt(v);
  const T = (hi, en) => (lang === 'en' ? en : hi);
  async function safe(p, fallback) { try { return await p; } catch { return fallback; } }
  const ymNow = () => U.reportYm();
  const todayKey = () => U.dateKey(new Date());
  const dayOffsetKey = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return U.dateKey(d); };

  // ---------- 🌅 time-aware greeting (login par voice welcome) ----------
  const greetingWord = (at) => {
    const h = (at instanceof Date ? at : new Date()).getHours();
    return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : h < 21 ? 'Good evening' : 'Good night';
  };
  const userName = () => {
    const u = (FF.auth && FF.auth.user) || {};
    return clean(u.name || u.username || '') || 'Boss';
  };
  const greetingText = (name, at) => {
    const who = clean(name) || userName();
    const g = greetingWord(at);
    return T(`${g} ${who}! 🙏 How ho aap?`, `${g} ${who}! 🙏 How are you?`);
  };
  const ASK_PROMPT = {
    hi: 'What would you like to know from me today? Ask — wrong VRN, top VC4, top GV agents, total issuance, stock… anything!',
    en: 'What would you like to know today? Say — wrong VRN, top VC4, top GV agents, total issuance, stock… anything!'
  };
  const SUGGEST_CHIPS = () => [
    ['wrong VRN kitne', T('❌ Wrong VRN?', '❌ Wrong VRN?')],
    ['top vc4 agents', T('Top VC4', 'Top VC4')],
    ['top gv agents', T('🟩 Top GV agents', '🟩 Top GV agents')],
    ['briefing do', T('☀️ Briefing', '☀️ Briefing')],
    ['aaj ka total issuance', T('📊 Aaj ka total', "📊 Today's total")],
    ['stock kya hai', T('📦 Stock status', '📦 Stock status')],
    ['system health', T('🩺 System health', '🩺 System health')],
    ['site speed', T('⚡ Site speed', '⚡ Site speed')]
  ];

  const setLang = (v) => { lang = v === 'en' ? 'en' : 'hi'; U.setVoicePrefs({ lang }); syncLangUI(); };
  const getLang = () => lang;

  async function loadAll() {
    // EIR readiness comes first: G.issuanceRows() has a legacy pre-readiness fallback for old
    // embeds, but production assistant answers must never observe that fallback as issuance.
    let daily = [], eirReady = true;
    try { daily = await S.need('daily') || []; } catch { eirReady = false; }
    const [agents, stockAgents, gvOperational, gvStock, agentClass] = await Promise.all([
      safe(S.need('agents'), []), safe(S.need('stockAgents'), []), safe(G.need('master'), []),
      safe(G.need('stockAgent'), []), safe(S.need('agentClass'), [])
    ]);
    // Production G.issuanceRows() is the EIR-authoritative view. The fallback keeps the
    // assistant usable for older embed/test adapters that expose only GV Master through need(),
    // but a failed/empty EIR load is never replaced with a Master issuance snapshot.
    const gvMaster = eirReady ? (G.issuanceRows ? G.issuanceRows() : (G.rows ? G.rows() : (gvOperational || []))) : [];
    return { daily, agents: agents || [], stockAgents: stockAgents || [], gvMaster, gvOperational: gvOperational || [], gvStock: gvStock || [], agentClass: agentClass || [] };
  }

  const gvCount = (rows, predicate) => (rows || []).reduce((n, r) => (!predicate || predicate(r) ? n + (Number(r.n) || 1) : n), 0);
  const gvOperational = (D) => D.gvOperational || [];
  const STOP = /KA|KI|KE|HAI|KYA|BATAO|KITNE|KITNA|AAJ|TODAY|MONTH|MAHINE|STOCK|ISSUANCE|COMMISSION|CHASSIS|TAG|TAGS|SHOW|TOTAL|WRONG|VRN|REPLACEMENT|VC4|VC20|TOP|CHAMPION|NAAM|THE|AND|WHAT|WHATS|WHO|HOW|MANY|MUCH|IS|ARE|ME|TELL|GIVE|DOES|DID/;
  /** Fuzzy agent find: name tokens FF agents + GV master me. Returns { name, id, key } */
  function findAgent(D, text) {
    const words = norm(text).split(' ').filter((w) => w.length >= 3 && !STOP.test(w));
    if (!words.length) return null;
    const pool = new Map();
    D.agents.filter((a) => a.channel === 'First Forward').forEach((a) => { const k = norm(a.name); if (k && !pool.has(k)) pool.set(k, { name: a.name, id: a.id }); });
    D.gvMaster.forEach((r) => { const k = norm(r.agentName); if (k && !pool.has(k)) pool.set(k, { name: r.agentName, id: r.agentId }); });
    let best = null, bestScore = 0;
    pool.forEach((v, k) => {
      let score = 0;
      words.forEach((w) => { if (k.includes(w)) score += w.length; });
      if (score > bestScore) { bestScore = score; best = { key: k, ...v }; }
    });
    return bestScore >= 3 ? best : null;
  }

  // ---------- answer engine (Hinglish + English, context-aware) ----------
  /** Answer + chips set karke bhejo. chips = [[question, label], …] follow-up suggestions. */
  const ans = (hi, en, chips) => {
    ctx.chips = Array.isArray(chips) ? chips : [];
    return T(hi, en);
  };

  // ---------- 🤖 JARVIS (AI + task queue) ----------
  const TASK_RE = /(portal|login|download|report\s*(nikal|download|laa)|daily\s*report|sheet\s*(me|mein)\s*(daal|update)|bhej\s*do|kar\s*do|task)/i;
  const jvHist = [];
  const plain = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  async function jarvisFallback(qRaw) {
    const A = FF.auth && FF.auth.api; if (!A || !(FF.auth.user && FF.auth.user.role === 'admin')) return null;
    const q = clean(qRaw);
    if (/\btasks?\b.*(dikha|list|status|kya hua|batao)|(dikha|list|status|batao).*\btasks?\b/i.test(q)) {
      try {
        const r = await A('/api/jarvis/tasks');
        const ic = { pending: '⏳', done: '✅', failed: '❌', needs_login: '🔑', needs_recipe: '🧩' };
        const rows = (r.tasks || []).slice(0, 8).map((t) => `${ic[t.status] || '•'} ${esc(t.text)}${t.note ? ' — ' + esc(t.note) : ''}`).join('<br>') || 'No tasks.';
        return ans(`📋 <b>JARVIS tasks</b><br>${rows}`, `📋 <b>JARVIS tasks</b><br>${rows}`);
      } catch { return null; }
    }
    if (TASK_RE.test(q) && /(portal|download|report|login|sheet|task)/i.test(q)) {
      try {
        await A('/api/jarvis/tasks', 'POST', { text: q });
        return ans(`📝 Task queue me daal diya: <b>${esc(q)}</b><br>Mac par <b>JARVIS Helper</b> chalu hoga to wo ise utha kar kar dega. Status dekhne ko bolo <i>"tasks dikhao"</i>.`,
          `📝 Task queued: <b>${esc(q)}</b><br>The <b>JARVIS Helper</b> on your Mac picks it up when running. Say <i>"show tasks"</i> for status.`);
      } catch { return null; }
    }
    // thode dashboard facts de do (rule-based jawab se) taaki AI hawa me number na bole
    let facts = '';
    for (const fq of ['aaj ka total issuance', 'stock kya hai']) { try { facts += fq + ': ' + plain(await answer(fq)).slice(0, 900) + '\n'; } catch { /* optional */ } }
    // 🆓 Chrome ka built-in on-device AI (Gemini Nano) — bina key, bina internet kharch. Only desktop Chrome jab model available ho.
    try {
      const LM = window.LanguageModel || (window.ai && window.ai.languageModel);
      if (LM && LM.create) {
        const av = LM.availability ? await LM.availability() : 'available';
        if (av === 'available' || av === 'readily') {
          const sess = await LM.create({ initialPrompts: [{ role: 'system', content: 'You are JARVIS, the assistant of the ApnaPayment FASTag dashboard. Answer in 2-3 lines of English. Speak only from the given facts; if you do not know, say "I do not have this". Do not make up numbers.\nFACTS:\n' + facts }] });
          const txt = String(await sess.prompt(q) || '').trim(); try { sess.destroy && sess.destroy(); } catch { /* ok */ }
          if (txt) { const html = esc(txt).replace(/\n/g, '<br>'); return ans(`🤖 ${html}`, `🤖 ${html}`); }
        }
      }
    } catch { /* built-in AI na ho to aage */ }
    try {
      const r = await A('/api/jarvis/ask', 'POST', { q, facts, history: jvHist });
      if (r && r.ok && r.text) {
        jvHist.push({ role: 'user', content: q }, { role: 'assistant', content: r.text }); while (jvHist.length > 8) jvHist.shift();
        const html = esc(r.text).replace(/\n/g, '<br>');
        return ans(`🤖 ${html}`, `🤖 ${html}`);
      }
      if (r && r.reason === 'no_key') return ans('🤖 JARVIS AI is off right now. In desktop Chrome <b>chrome://flags</b> kholo → <b>Prompt API for Gemini Nano</b> aur <b>Optimization Guide On Device Model</b> set to Enabled → restart Chrome → <b>chrome://components</b> update "Optimization Guide On Device Model". Everything runs on your own computer, no key.', '🤖 JARVIS AI is off. In desktop Chrome open <b>chrome://flags</b> → enable <b>Prompt API for Gemini Nano</b> and <b>Optimization Guide On Device Model</b> → restart → update the model in <b>chrome://components</b>. Runs fully on your computer, no key.');
    } catch { /* fallback */ }
    return null;
  }

  async function answer(qRaw) {
    const q = norm(qRaw);
    const words = new Set(q.split(' '));
    const has = (...keys) => keys.some((k) => q.includes(k));
    const hasW = (...ws) => ws.some((w) => words.has(w));
    // Operations queries use lightweight server endpoints and must not trigger a full Sheets load.
    if (has('SYSTEM HEALTH', 'SITE HEALTH', 'SERVER STATUS', 'HEALTH CHECK', 'SYSTEM STATUS', 'SITE KI HEALTH', 'SERVER HEALTH')) {
      const h = await safe(FF.auth && FF.auth.api ? FF.auth.api('/api/health') : Promise.reject(new Error('Login required')), null);
      if (!h || !h.ok) return ans('🩺 The live health check could not run. Check login/session and try again.', '🩺 Live health check could not complete. Check your login/session and retry.');
      const st = h.storage || {}, push = h.push || {}, age = h.stockAge || {};
      const storageOk = st.durable === true && !st.error;
      const pushText = !push.enabled ? 'not configured' : (push.selfTest && push.selfTest.ok ? 'self-test OK' : 'needs attention');
      return ans(
        `🩺 <b>Live System Health</b><br>API: <b>OK</b> · version <b>${esc(h.version || '—')}</b><br>Storage: <b>${esc(st.backend || 'unknown')}</b> · ${storageOk ? 'durable' : 'check storage status'}<br>Mobile push: <b>${esc(pushText)}</b><br>Stock-age index: <b>${age.ready ? 'ready' : age.building ? 'building' : 'not ready'}</b><br>Server cache: <b>${esc(String(h.cached ?? '—'))}</b> entries · TTL ${esc(String(h.cacheSeconds ?? '—'))}s`,
        `🩺 <b>Live System Health</b><br>API: <b>OK</b> · version <b>${esc(h.version || '—')}</b><br>Storage: <b>${esc(st.backend || 'unknown')}</b> · ${storageOk ? 'durable' : 'check storage status'}<br>Mobile push: <b>${esc(pushText)}</b><br>Stock-age index: <b>${age.ready ? 'ready' : age.building ? 'building' : 'not ready'}</b><br>Server cache: <b>${esc(String(h.cached ?? '—'))}</b> entries · TTL ${esc(String(h.cacheSeconds ?? '—'))}s`,
        [['site speed', 'Site speed'], ['data kab update hua', 'Data freshness'], ['help', 'Help']]
      );
    }
    if (has('SITE SPEED', 'SYSTEM PERFORMANCE', 'SERVER PERFORMANCE', 'SLOW QUERY', 'PERFORMANCE CHECK')) {
      if (!(FF.auth && FF.auth.isAdmin && FF.auth.isAdmin())) return ans('⚡ Detailed server performance is admin-only. Run this command from the admin account.', '⚡ Detailed server performance is admin-only. Run this from an admin account.');
      const r = await safe(FF.auth.api('/api/perf'), null), perf = r && r.perf;
      if (!perf) return ans('⚡ Performance data is not available yet. Open Home/Trend and check again in a while.', '⚡ Performance data is not available yet. Open Home/Trend and retry shortly.');
      const slow = (perf.slowest || []).slice(0, 3);
      const q = perf.queries || [], calls = q.reduce((n, x) => n + (Number(x.calls) || 0), 0), hits = q.reduce((n, x) => n + (Number(x.cacheHits) || 0), 0);
      const hitPct = calls ? Math.round(hits / calls * 100) : 0;
      return ans(`⚡ <b>Server performance</b><br>Cache hit rate: <b>${hitPct}%</b> · ${esc(String(perf.cacheEntries || 0))}/${esc(String(perf.cacheEntriesMax || 0))} cache entries<br>${slow.length ? 'Slowest queries:<br>' + slow.map((x) => `• ${esc(x.key)} — avg ${esc(String(x.avgMs))} ms / max ${esc(String(x.maxMs))} ms`).join('<br>') : 'No query timing recorded yet.'}`, `⚡ <b>Server performance</b><br>Cache hit rate: <b>${hitPct}%</b> · ${esc(String(perf.cacheEntries || 0))}/${esc(String(perf.cacheEntriesMax || 0))} cache entries<br>${slow.length ? 'Slowest queries:<br>' + slow.map((x) => `• ${esc(x.key)} — avg ${esc(String(x.avgMs))} ms / max ${esc(String(x.maxMs))} ms`).join('<br>') : 'No query timings recorded yet.'}`, [['system health', 'System health'], ['data kab update hua', 'Data freshness']]);
    }
    const D = await loadAll();
    const m = ymNow();

    // ---- help ----
    if (has('HELP', 'KYA KYA', 'KAR SAKTE', 'WHAT CAN', 'COMMANDS')) {
      return ans(
        'You can ask me all of this 📋 — <b>totals</b>: "aaj ka total", "kal ka total", "week ka total" · <b>agent</b>: "Rahul ka issuance", "iska stock", "iski commission", "Rahul ka full summary" · <b>categories</b>: "chassis ke kitne", "wrong VRN", "replacement kitne", "VC4 vs commercial" · <b>compare</b>: "FF vs GV", "growth vs last month" · <b>browse</b>: "top agent kaun", "agent list", "data kab update hua". Mic 🎙️ = bol kar pucho, ✍️ = bol kar likho.',
        'You can ask 📋 — <b>totals</b>: "today\'s total", "yesterday\'s total", "this week" · <b>agent</b>: "Rahul\'s issuance", "his stock", "his commission", "Rahul full summary" · <b>categories</b>: "how many chassis", "wrong VRN", "replacements", "VC4 vs commercial" · <b>compare</b>: "FF vs GV", "growth vs last month" · <b>browse</b>: "top agent", "agent list", "data freshness". Mic 🎙️ = ask by voice, ✍️ = speak to type.',
        [['aaj ka total issuance', 'Aaj ka total'], ['top agent kaun', 'Top agent'], ['agent list', 'Agent list']]
      );
    }

    // ---- briefing on/off (v3.10 morning auto-briefing ka switch) ----
    if (has('BRIEFING BAND', 'BRIEFING OFF', 'NO BRIEFING', 'BRIEFING STOP', 'STOP BRIEFING')) {
      U.setVoicePrefs({ brief: false });
      return ans('Okay — morning auto-briefing turned OFF 🔕. Say \"turn on briefing\" to turn it back on.', 'Okay — morning auto-briefing is OFF 🔕. Say "turn on briefing" to turn it back on.');
    }
    if (has('BRIEFING CHALU', 'BRIEFING ON', 'START BRIEFING', 'BRIEFING SHURU')) {
      U.setVoicePrefs({ brief: true });
      return ans('Morning auto-briefing turned ON 🔔 — I will read it out on the first login of the day.', 'Morning auto-briefing is ON 🔔 — I will brief you on the first login of the day.');
    }

    // ---- voice navigation (v3.8.3) — "X kholo / open X / X page" ----
    if (has('KHOLO', 'KHOL DO', 'KHOLNA', 'OPEN', 'DIKHAO', 'SHOW ME', 'NAVIGATE', 'GO TO', 'CHALAO', 'PAGE')) {
      const NAV_MAP = [
        { keys: ['DATA QUALITY'], page: 'dataQuality', label: 'Data Quality Center' },
        { keys: ['DISPATCH'], page: 'dispatchPlan', label: 'Dispatch Planner' },
        { keys: ['GV DASHBOARD'], page: 'gvDashboard', label: 'GV Partner Dashboard' },
        { keys: ['GV STOCK REPORT'], page: 'gvStockReport', label: 'GV Stock Report' },
        { keys: ['GV STOCK'], page: 'gvStock', label: 'GV Stock' },
        { keys: ['DASHBOARD'], page: 'dashboard', label: 'FF Dashboard' },
        { keys: ['STOCK REPORT'], page: 'stockReport', label: 'FF Stock Report' },
        { keys: ['STOCK'], page: 'stock', label: 'FF Stock' },
        { keys: ['TREND'], page: 'trend', label: 'Trend' },
        { keys: ['HOME'], page: 'home', label: 'Home' }
      ];
      const hit = NAV_MAP.find((n) => n.keys.some((k) => q.includes(k)));
      if (hit) {
        if (FF.auth && typeof FF.auth.can === 'function' && !FF.auth.can(hit.page)) {
          return ans(`${hit.label} access is not available on your account 🔒 — ask the admin for permission (Settings → Access matrix).`, `Your account does not have access to ${hit.label} 🔒 — ask an admin (Settings → Access matrix).`);
        }
        if (FF.app && typeof FF.app.navigate === 'function') {
          FF.app.navigate(hit.page, {});
          return ans(`${hit.label} opened ✅`, `Opened ${hit.label} ✅`, [['aaj ka total issuance', 'Aaj ka total'], ['help', 'Help']]);
        }
        return ans(`${hit.label} is in the sidebar — open it from there.`, `${hit.label} is in the sidebar — open it from there.`);
      }
    }

    // ---- data freshness ----
    if (has('DATA KAB', 'FRESH', 'UPDATE HUA', 'LAST UPDATE', 'REFRESH HUA')) {
      const ffDates = D.daily.map((r) => r.key).filter(Boolean).sort();
      const gvDates = D.gvMaster.map((r) => (r.date ? U.dateKey(r.date) : '')).filter(Boolean).sort();
      const ffLast = ffDates.at(-1) || '—', gvLast = gvDates.at(-1) || '—';
      return ans(
        `Data freshness — the newest day in FF EIR daily: <b>${esc(ffLast)}</b> · GV EIR me: <b>${esc(gvLast)}</b>. The ↩ Refresh in the dashboard top bar pulls new data from the sheet.`,
        `Data freshness — latest day in FF EIR daily: <b>${esc(ffLast)}</b> · GV EIR: <b>${esc(gvLast)}</b>. Use the ↩ Refresh button in the top bar to pull fresh sheet data.`,
        [['aaj ka total issuance', 'Aaj ka total'], ['stock kya hai', 'Stock status']]
      );
    }

    // ---- 🗣 Alexa-style chit-chat (small talk — "main theek hu", "kaise ho", "bye"…) ----
    if (has('KAISE HO', 'KAISE HAIN', 'KYA HAAL', 'HOW ARE YOU', 'KYA CHAL RAHA')) {
      return ans(
        'I am doing great! 🙌 All the dashboard data is ready. You tell me — what would you like to know today? Top VC4, top GV agents, wrong VRN, stock… or <b>briefing do</b> boliye!',
        'I am great! 🙌 All dashboard data is ready. You tell me — what would you like to know today? Top VC4, top GV agents, wrong VRN, stock… or just say <b>give me a briefing</b>!',
        SUGGEST_CHIPS()
      );
    }
    if (has('MAIN THEEK', 'MAI THEEK', 'THEEK HOON', 'THIK HOON', 'I AM FINE', 'I M FINE', 'ALL GOOD', 'BADHIYA HU', 'BADIYA HU', 'ACCHA HU', 'EKDUM THEEK', 'BILKUL THEEK', 'I AM GOOD', 'MAI ACCHA', 'MAI BADIYA')) {
      return ans(
        'Achha sun kar acha laga! 😊 Chaliye kaam ki baat karein — aaj kya batau? Top agents, wrong VRN, chassis, replacement, ya kisi agent ka issuance?',
        'Glad to hear that! 😊 Let us get to work — what should I tell you today? Top agents, wrong VRN, chassis, replacements, or any agent\'s issuance?',
        SUGGEST_CHIPS()
      );
    }
    if (has('SHUKRIYA', 'SHUKRIA', 'THANK', 'DHANYAVAD', 'THANKYOU', 'THANK YOU')) {
      return ans(
        'You are welcome! 🙏 Want to know anything else — go ahead, I am ready.',
        'You are welcome! 🙏 Anything else you want to know — just say it, I am ready.',
        SUGGEST_CHIPS()
      );
    }
    if (hasW('BYE', 'ALVIDA', 'CHALTA', 'TATA') || has('GOOD NIGHT', 'SEE YOU', 'MILTE HAI')) {
      convMode = false; try { U.setVoicePrefs({ convMode: false }); } catch { /* optional */ }
      return ans(
        'Bye bye! 👋 Take care. Whenever you need data — just open the assistant and speak, I am right here!',
        'Bye bye! 👋 Take care. Whenever you need data — just open the assistant and ask, I am right here!',
        []
      );
    }
    if (has('TUM KAUN', 'AAP KAUN', 'WHO ARE YOU', 'TUMHARA NAAM', 'YOUR NAME', 'APNA NAAM', 'KAUN HO TUM')) {
      return ans(
        'Main aapka <b>Dashboard Assistant</b> 🤖 — the complete First Forward + GV Partner data is at my fingertips. Ask about issuance, stock, commission, top agents, wrong VRN… anything!',
        'I am your <b>Dashboard Assistant</b> 🤖 — I know the full First Forward + GV Partner data by heart. Ask me about issuance, stock, commission, top agents, wrong VRN… anything!',
        SUGGEST_CHIPS()
      );
    }
    // ---- 🎧 hands-free conversation mode (Alexa-style) ----
    if (has('BAND KARO', 'SO JAO', 'CHUP HO', 'STOP LISTENING', 'STOP SUN', 'LISTENING BAND') || (hasW('STOP') && has('LISTEN', 'SUN', 'MODE', 'BAATEIN', 'CONVERSATION'))) {
      convMode = false; try { U.setVoicePrefs({ convMode: false }); } catch { /* optional */ }
      return ans('Okay 🤫 — hands-free mode off. Whenever you need me, press 🎧 or call me by voice!', 'Okay 🤫 — hands-free mode is off. Whenever you need me, tap 🎧 or just ask!', []);
    }
    if (has('HANDS FREE', 'HANDSFREE', 'BAATEIN SHURU', 'CONTINUOUS SUN', 'SUNTE RAHO', 'ALWAYS LISTEN') || (hasW('SUNO') && has('BAATEIN', 'HAMESHA', 'CONTINUOUS'))) {
      convMode = true; convTurns = 0; try { U.setVoicePrefs({ convMode: true }); } catch { /* optional */ }
      return ans('Let us go! 🎧 Hands-free mode ON — I will keep listening on my own after every answer. Just speak! Say "Stop listening" to turn it off.', 'Let us go! 🎧 Hands-free mode is ON — I will keep listening after every answer. Just speak! Say "stop listening" to turn it off.', SUGGEST_CHIPS());
    }
    if (has('GOOD MORNING', 'GOOD AFTERNOON', 'GOOD EVENING', 'GOOD NIGHT', 'SHUBH', 'NAMASKAR')) {
      if (has('GOOD NIGHT')) return ans('Good night! 🌙 Sweet dreams — see you tomorrow. Take care!', 'Good night! 🌙 Sweet dreams — see you tomorrow. Take care!', []);
      return ans(`${greetingWord()}! 🙏 How ho aap? Batao aaj kya janna chahte ho — top agents, wrong VRN, ya briefing?`,
        `${greetingWord()}! 🙏 How are you? Tell me what you want to know today — top agents, wrong VRN, or a briefing?`, SUGGEST_CHIPS());
    }
    if (has('JOKE', 'HASAO', 'FUNNY', 'MAZAK')) {
      const jokes = [
        T('An agent said — "stock is finished!" The manager said — "so what, we are selling a dashboard 😄". Okay okay, shall I tell you the data now? 📊',
          'An agent said — "my stock ran out!" The manager said — "so what, we sell dashboards 😄". Okay okay, now want some data? 📊'),
        T('Teacher: "why are the numbers low in the report?" Student: "sir, the Wi-Fi was weak!" 🤣 Okay now seriously — how much was issued?',
          'Teacher: "why are the report numbers low?" Student: "sir, the Wi-Fi was weak!" 🤣 Okay, serious now — how much issuance happened?'),
        T('FASTag said — "I am fast at the toll!" Stock said — "but you are slow in the field 😂". By the way, want to check stock?',
          'The FASTag said — "I am fast at the toll!" Stock said — "but slow in the field 😂". By the way, want to check stock?')
      ];
      return ans(jokes[Math.floor(Math.random() * jokes.length)], jokes[0], SUGGEST_CHIPS());
    }
    if (has('TIME KYA', 'SAMAY', 'KITNE BAJE', 'WHAT TIME', 'TIME BATAO', 'DATE KYA', 'AAJ KYA TAREEKH')) {
      const now = new Date();
      return ans(
        `Abhi ${now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })} are in progress, ${now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}. ⏰ Ask me if you need data!`,
        `It is ${now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}, ${now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}. ⏰ Say the word if you need data!`,
        SUGGEST_CHIPS()
      );
    }
    if (has('BRIEFING', 'BRIEF DO', 'AAJ KA HAL', 'SAB BATAO', 'DAILY BRIEF', 'MORNING BRIEF', 'SUBAH KI', 'BRIEFING DO', 'SUMMARY DO')) {
      const yKey = dayOffsetKey(-1);
      const yTotal = D.daily.filter((r) => r.key === yKey).reduce((n, r) => n + (Number(r.n) || 0), 0);
      const today = todayKey();
      const tTotal = D.daily.filter((r) => r.key === today).reduce((n, r) => n + (Number(r.n) || 0), 0);
      const gvToday = gvCount(D.gvMaster, (r) => r.date && U.dateKey(r.date) === today);
      const ffM = D.daily.filter((r) => r.ym === m && r.channel === 'First Forward').reduce((n, r) => n + r.n, 0);
      const gvM = gvCount(D.gvMaster, (r) => r.ym === m);
      const ffS = D.stockAgents.reduce((n, r) => n + r.n, 0), gvS = D.gvStock.reduce((n, r) => n + r.n, 0);
      const wrong = D.daily.filter((r) => r.ym === m && /wrong/i.test(r.vrnType || '')).reduce((n, r) => n + (r.channel === 'First Forward' ? r.n : 0), 0);
      const ffAgg = new Map();
      D.agents.filter((a) => a.ym === m && a.channel === 'First Forward').forEach((a) => ffAgg.set(a.name, (ffAgg.get(a.name) || 0) + a.n));
      const topEntry = [...ffAgg.entries()].sort((a, b) => b[1] - a[1])[0];
      return ans(
        `☀️ ${esc(greetingWord())} briefing — kal total ${fmt(yTotal)} tags · aaj ab tak ${fmt(tTotal)} (combined EIR; GV ${fmt(gvToday)}) · is month FF ${fmt(ffM)} + GV ${fmt(gvM)} · stock FF ${fmt(ffS)} + GV ${fmt(gvS)} · wrong VRN ${fmt(wrong)} · top agent: ${topEntry ? `${esc(topEntry[0])} (${fmt(topEntry[1])})` : '—'}. Want more detail?`,
        `☀️ ${esc(greetingWord())} briefing — yesterday total ${fmt(yTotal)} tags · today so far ${fmt(tTotal)} (combined EIR; GV ${fmt(gvToday)}) · this month FF ${fmt(ffM)} + GV ${fmt(gvM)} · stock FF ${fmt(ffS)} + GV ${fmt(gvS)} · wrong VRN ${fmt(wrong)} · top agent: ${topEntry ? `${esc(topEntry[0])} (${fmt(topEntry[1])})` : '—'}. Want more detail?`,
        SUGGEST_CHIPS()
      );
    }

    if (has('DOBARA', 'SUNAO', 'REPEAT', 'PHIR SE', 'AUR BATAO', 'EK BAAR')) {
      return ans(
        `Zaroor ☝️ ${ctx.lastBot ? 'Jo abhi bola tha woh dobara bol raha hoon…' : 'Pehle kuch poochiye — phir main dobara bol dunga!'}`,
        `Sure ☝️ ${ctx.lastBot ? 'Repeating what I just said…' : 'Ask me something first — then I can repeat it!'}`, SUGGEST_CHIPS()
      );
    }

    // ---- hello ----
    if (has('HELLO', 'HI ', 'HEY', 'NAMASTE', 'NAMASKAR') || q === 'HI') return ans(
      'Hello! 🙏 I am the dashboard assistant. Ask — "Rahul issuance", "what is the total stock", "how many chassis", "who is the top agent"… What would you like to know from me today?',
      'Hello! 🙏 I am your dashboard assistant. Ask me — "Rahul\'s issuance", "total stock", "how many chassis", "who is the top agent"… What would you like to know today?', SUGGEST_CHIPS());

    // ---- top / champions (metric-aware: total, VC4, chassis, commercial, replacement, wrong VRN) ----
    if (has('TOP', 'CHAMPION', 'SABSE ZYADA', 'NUMBER ONE', 'NO 1')) {
      const metric = has('WRONG') ? 'wrongVrn' : has('REPLACE') ? 'replacement' : has('CHASSIS') ? 'chassis' : has('COMMERCIAL') ? 'commercial' : has('VC4') ? 'vc4' : 'total';
      const metricLabel = { total: '', vc4: ' (VC4 ke hisaab se)', commercial: ' (commercial ke hisaab se)', chassis: ' (chassis ke hisaab se)', replacement: ' (replacement ke hisaab se)', wrongVrn: ' (wrong VRN ke hisaab se)' }[metric];
      const ffAgg = new Map();
      if (metric === 'total') {
        D.agents.filter((a) => a.ym === m && a.channel === 'First Forward').forEach((a) => ffAgg.set(a.name, (ffAgg.get(a.name) || 0) + a.n));
      } else {
        D.agentClass.filter((r) => r.ym === m && r.channel === 'First Forward').forEach((r) => {
          const hit = metric === 'vc4' ? (r.group || '') === 'VC4'
            : metric === 'commercial' ? (r.group || '') !== 'VC4'
            : metric === 'chassis' ? /chassis/i.test(r.vrnType || '')
            : metric === 'replacement' ? /replacement/i.test(r.type || r.status || '')
            : /wrong/i.test(r.vrnType || '');
          if (hit) ffAgg.set(r.name, (ffAgg.get(r.name) || 0) + (Number(r.n) || 1));
        });
      }
      const gvAgg = new Map();
      if (metric !== 'wrongVrn') {
        D.gvMaster.filter((r) => r.ym === m).forEach((r) => {
          const isVc4 = ((r.group || r.cls || '') + '').toUpperCase().includes('VC4');
          const hit = metric === 'total' ? true
            : metric === 'vc4' ? isVc4
            : metric === 'commercial' ? !isVc4
            : metric === 'chassis' ? /chassis/i.test(r.vrnType || r.tagType || '')
            : /replacement/i.test(r.type || r.status || '');
          if (hit) gvAgg.set(r.agentName, (gvAgg.get(r.agentName) || 0) + (Number(r.n) || 1));
        });
      }
      const top = (mp) => [...mp.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([n, v], i) => `${['🥇', '🥈', '🥉'][i]} ${n} — ${fmt(v)}`).join(' · ');
      if (has('GV')) return ans(`GV Partner ke top 3${metricLabel} (is month): ${top(gvAgg) || 'no data'}`, `GV Partner top 3${metricLabel} (this month): ${top(gvAgg) || 'no data'}`, [['agent list', T('Agent list', 'Agent list')]]);
      if (has('FF', 'FIRST')) return ans(`First Forward ke top 3${metricLabel} (is month): ${top(ffAgg) || 'no data'}`, `First Forward top 3${metricLabel} (this month): ${top(ffAgg) || 'no data'}`, [['agent list', T('Agent list', 'Agent list')]]);
      return ans(`Is month ke top 3${metricLabel} — FF: ${top(ffAgg) || '—'} · GV: ${top(gvAgg) || '—'}. Open the FASTag Champions page for details.`,
        `This month's top 3${metricLabel} — FF: ${top(ffAgg) || '—'} · GV: ${top(gvAgg) || '—'}. Open the FASTag Champions page for details.`,
        [['agent list', T('Agent list', 'Agent list')], ['growth vs last month', T('Growth?', 'Growth?')]]);
    }

    // ---- follow-up pronouns ("iska stock?") → last discussed agent ----
    const isFollowUp = hasW('ISKA', 'ISKI', 'ISKE', 'USKA', 'USKI', 'USKE', 'INKA', 'INKI', 'INKE', 'ISKA', 'HIS', 'HER', 'THEIR');
    const found = findAgent(D, qRaw);
    const agent = found || (isFollowUp && ctx.agent ? ctx.agent : null);
    if (agent) ctx.agent = { key: agent.key, name: agent.name, id: agent.id };

    // ---- yesterday / week ----
    if (hasW('KAL', 'YESTERDAY') && !has('CHASSIS', 'WRONG', 'REPLACEMENT', 'COMMISSION')) {
      const key = dayOffsetKey(-1);
      const ffT = D.daily.filter((r) => r.key === key && r.channel === 'First Forward').reduce((n, r) => n + r.n, 0);
      const gvT = gvCount(D.gvMaster, (r) => r.date && U.dateKey(r.date) === key);
      return ans(`Kal (${esc(key)}): FF ${fmt(ffT)} + GV ${fmt(gvT)} = <b>${fmt(ffT + gvT)}</b> tags.`,
        `Yesterday (${esc(key)}): FF ${fmt(ffT)} + GV ${fmt(gvT)} = <b>${fmt(ffT + gvT)}</b> tags.`,
        [['aaj ka total issuance', 'Aaj ka total'], ['week ka total', 'Is hafte ka total']]);
    }
    if (hasW('HAFTA', 'HAFTE', 'HAFTEY', 'WEEK') || has('LAST 7', '7 DIN', 'SEVEN DAY')) {
      const keys = new Set([0, -1, -2, -3, -4, -5, -6].map(dayOffsetKey));
      const ffW = D.daily.filter((r) => keys.has(r.key) && r.channel === 'First Forward').reduce((n, r) => n + r.n, 0);
      const gvW = gvCount(D.gvMaster, (r) => r.date && keys.has(U.dateKey(r.date)));
      return ans(`Pichhle 7 din: FF ${fmt(ffW)} + GV ${fmt(gvW)} = <b>${fmt(ffW + gvW)}</b> tags.`,
        `Last 7 days: FF ${fmt(ffW)} + GV ${fmt(gvW)} = <b>${fmt(ffW + gvW)}</b> tags.`,
        [['aaj ka total issuance', 'Aaj ka total'], ['kal ka total', 'Kal ka total']]);
    }

    // ---- VC4 / commercial class mix (issuance) ----
    if ((hasW('VC4', 'VC20', 'VC5') && !has('CHASSIS', 'STOCK')) || has('CLASS MIX', 'SPLIT') || (has('COMMERCIAL') && has('KITNE', 'SPLIT', 'MIX', 'VERSUS', 'VS'))) {
      const ffVc4 = D.agentClass.filter((r) => r.ym === m && r.channel === 'First Forward' && (r.group || '') === 'VC4').reduce((n, r) => n + r.n, 0);
      const ffAll = D.agentClass.filter((r) => r.ym === m && r.channel === 'First Forward').reduce((n, r) => n + r.n, 0);
      const gvVc4 = gvCount(D.gvMaster, (r) => r.ym === m && ((r.group || r.cls || '') + '').toUpperCase().includes('VC4'));
      const gvAll = gvCount(D.gvMaster, (r) => r.ym === m);
      return ans(`Is month class mix — FF: VC4 ${fmt(ffVc4)} vs commercial ${fmt(Math.max(0, ffAll - ffVc4))} (total ${fmt(ffAll)}) · GV: VC4 ${fmt(gvVc4)} vs commercial ${fmt(Math.max(0, gvAll - gvVc4))} (total ${fmt(gvAll)}).`,
        `This month's class mix — FF: VC4 ${fmt(ffVc4)} vs commercial ${fmt(Math.max(0, ffAll - ffVc4))} (total ${fmt(ffAll)}) · GV: VC4 ${fmt(gvVc4)} vs commercial ${fmt(Math.max(0, gvAll - gvVc4))} (total ${fmt(gvAll)}).`,
        [['chassis ke kitne', 'Chassis?'], ['replacement kitne', 'Replacement?']]);
    }

    // ---- growth / month comparison ----
    if (has('GROWTH', 'PICHLE MONTH', 'LAST MONTH', 'PREVIOUS MONTH', 'MONTH COMPARE')) {
      const prev = U.prevMonthKey ? U.prevMonthKey(m) : (() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return U.ymKey(d); })();
      const ff = (ym) => D.daily.filter((r) => r.ym === ym && r.channel === 'First Forward').reduce((n, r) => n + r.n, 0);
      const gv = (ym) => gvCount(D.gvMaster, (r) => r.ym === ym);
      const pct = (a, b) => b ? `${a >= b ? '+' : ''}${(((a - b) / b) * 100).toFixed(1)}%` : '—';
      const pctH = (a, b) => b ? U.pctHtml(((a - b) / b) * 100) : '—';
      return ans(`Growth — FF: ${fmt(ff(m))} is month vs ${fmt(ff(prev))} (${esc(U.labelYM(prev))}) → ${pctH(ff(m), ff(prev))} · GV: ${fmt(gv(m))} vs ${fmt(gv(prev))} → ${pctH(gv(m), gv(prev))}.`,
        `Growth — FF: ${fmt(ff(m))} this month vs ${fmt(ff(prev))} (${esc(U.labelYM(prev))}) → ${pct(ff(m), ff(prev))} · GV: ${fmt(gv(m))} vs ${fmt(gv(prev))} → ${pct(gv(m), gv(prev))}.`,
        [['aaj ka total issuance', 'Aaj ka total'], ['top agent kaun', 'Top agent']]);
    }

    // ---- chassis / wrong vrn / replacement (agent-aware) ----
    if (has('CHASSIS')) {
      if (agent) {
        const ffC = D.agentClass.filter((r) => r.ym === m && r.channel === 'First Forward' && norm(r.name) === agent.key && /chassis/i.test(r.vrnType || '')).reduce((n, r) => n + r.n, 0);
        const gvC = gvCount(D.gvMaster, (r) => r.ym === m && norm(r.agentName) === agent.key && /chassis/i.test(r.vrnType || r.tagType || ''));
        return ans(`${agent.name} ke chassis tags (is month): FF ${fmt(ffC)} · GV ${fmt(gvC)} — total ${fmt(ffC + gvC)}.`,
          `${agent.name}'s chassis tags (this month): FF ${fmt(ffC)} · GV ${fmt(gvC)} — total ${fmt(ffC + gvC)}.`,
          [[`${agent.name} ka stock`, 'Iska stock'], [`${agent.name} ka full summary`, 'Full summary']]);
      }
      const ffC = D.daily.filter((r) => r.ym === m && /chassis/i.test(r.vrnType || '')).reduce((n, r) => n + (r.channel === 'First Forward' ? r.n : 0), 0);
      const gvC = gvCount(D.gvMaster, (r) => r.ym === m && /chassis/i.test(r.vrnType || r.tagType || ''));
      return ans(`Is month chassis tags — FF ${fmt(ffC)} · GV ${fmt(gvC)}, total ${fmt(ffC + gvC)}.`,
        `Chassis tags this month — FF ${fmt(ffC)} · GV ${fmt(gvC)}, total ${fmt(ffC + gvC)}.`,
        [['replacement kitne', 'Replacement?'], ['wrong VRN kitne', 'Wrong VRN?']]);
    }
    if (has('WRONG')) {
      if (agent) {
        const ffW = D.agentClass.filter((r) => r.ym === m && r.channel === 'First Forward' && norm(r.name) === agent.key && /wrong/i.test(r.vrnType || '')).reduce((n, r) => n + r.n, 0);
        return ans(`${agent.name} ke Wrong VRN tags (is month, FF EIR): ${fmt(ffW)}.`,
          `${agent.name}'s Wrong-VRN tags (this month, FF EIR): ${fmt(ffW)}.`,
          [[`${agent.name} ka full summary`, 'Full summary']]);
      }
      const ffW = D.daily.filter((r) => r.ym === m && /wrong/i.test(r.vrnType || '')).reduce((n, r) => n + (r.channel === 'First Forward' ? r.n : 0), 0);
      return ans(`Is month Wrong VRN tags (FF EIR): ${fmt(ffW)}. The wrong-VRN flag is not tracked separately in GV EIR.`,
        `Wrong-VRN tags this month (FF EIR): ${fmt(ffW)}. The GV EIR does not track a wrong-VRN flag separately.`,
        [['chassis ke kitne', 'Chassis?']]);
    }
    if (has('REPLACEMENT', 'REPLACE')) {
      if (agent) {
        const ffR = D.agentClass.filter((r) => r.ym === m && r.channel === 'First Forward' && norm(r.name) === agent.key && /replacement/i.test(r.type || r.status || '')).reduce((n, r) => n + r.n, 0);
        const gvR = gvCount(D.gvMaster, (r) => r.ym === m && norm(r.agentName) === agent.key && /replacement/i.test(r.type || r.status || ''));
        return ans(`${agent.name} ke replacement tags (is month): FF ${fmt(ffR)} · GV ${fmt(gvR)} — total ${fmt(ffR + gvR)}.`,
          `${agent.name}'s replacement tags (this month): FF ${fmt(ffR)} · GV ${fmt(gvR)} — total ${fmt(ffR + gvR)}.`,
          [[`${agent.name} ka stock`, 'Iska stock']]);
      }
      const ffR = D.daily.filter((r) => r.ym === m && r.type === 'REPLACEMENT' && r.channel === 'First Forward').reduce((n, r) => n + r.n, 0);
      const gvR = gvCount(D.gvMaster, (r) => r.ym === m && /replacement/i.test(r.type || r.status || ''));
      return ans(`Is month replacement tags — FF ${fmt(ffR)} · GV ${fmt(gvR)}, total ${fmt(ffR + gvR)}.`,
        `Replacement tags this month — FF ${fmt(ffR)} · GV ${fmt(gvR)}, total ${fmt(ffR + gvR)}.`,
        [['chassis ke kitne', 'Chassis?'], ['wrong VRN kitne', 'Wrong VRN?']]);
    }

    // ---- stock ----
    if (has('STOCK')) {
      if (agent) {
        const ffS = D.stockAgents.filter((r) => norm(r.agentName) === agent.key).reduce((n, r) => n + r.n, 0);
        const gvS = D.gvStock.filter((r) => norm(r.agentName) === agent.key).reduce((n, r) => n + r.n, 0);
        return ans(`${agent.name} stock with: FF ${fmt(ffS)} tags · GV ${fmt(gvS)} tags — total ${fmt(ffS + gvS)}.`,
          `${agent.name} has stock of: FF ${fmt(ffS)} tags · GV ${fmt(gvS)} tags — total ${fmt(ffS + gvS)}.`,
          [[`${agent.name} ki commission`, 'Iski commission'], [`${agent.name} ka issuance`, 'Iska issuance']]);
      }
      const ffS = D.stockAgents.reduce((n, r) => n + r.n, 0), gvS = D.gvStock.reduce((n, r) => n + r.n, 0);
      const ffVc4 = D.stockAgents.filter((r) => r.group === 'VC4').reduce((n, r) => n + r.n, 0);
      return ans(`Total field stock — FF ${fmt(ffS)} (VC4 ${fmt(ffVc4)}, commercial ${fmt(ffS - ffVc4)}) · GV ${fmt(gvS)} · combined ${fmt(ffS + gvS)} tags.`,
        `Total field stock — FF ${fmt(ffS)} (VC4 ${fmt(ffVc4)}, commercial ${fmt(ffS - ffVc4)}) · GV ${fmt(gvS)} · combined ${fmt(ffS + gvS)} tags.`,
        [['top agent kaun', 'Top agent'], ['aaj ka total issuance', 'Aaj ka total']]);
    }

    // ---- commission ----
    if (has('COMMISSION', 'KAMAI', 'PAYOUT')) {
      if (agent) {
        const gvC = gvOperational(D).filter((r) => r.ym === m && norm(r.agentName) === agent.key).reduce((n, r) => n + (r.commission || 0), 0);
        const gvN = gvCount(D.gvMaster, (r) => r.ym === m && norm(r.agentName) === agent.key);
        return ans(`${agent.name} ki GV commission (is month): ${money(gvC)} · ${fmt(gvN)} tags. FF commission comes from the REPORT sheet — see the FF Commission page.`,
          `${agent.name}'s GV commission (this month): ${money(gvC)} · ${fmt(gvN)} tags. FF commission comes from the REPORT sheet — see the FF Commission page.`,
          [[`${agent.name} ka stock`, 'Iska stock']]);
      }
      const gvC = gvOperational(D).filter((r) => r.ym === m).reduce((n, r) => n + (r.commission || 0), 0);
      return ans(`GV Partner ki total commission (is month): ${money(gvC)}. Open the FF Commission page for the exact FF earned amount.`,
        `GV Partner total commission (this month): ${money(gvC)}. Open the FF Commission page for FF's exact earned figure.`,
        [['top agent kaun', 'Top agent']]);
    }

    // ---- agent full summary (360) ----
    if (agent && has('FULL', 'SAB KUCH', 'SUMMARY', 'PROFILE', '360', 'REPORT')) {
      const today = todayKey();
      const ffMonth = D.agents.filter((a) => a.ym === m && a.channel === 'First Forward' && norm(a.name) === agent.key).reduce((n, a) => n + a.n, 0);
      const gvMonth = gvCount(D.gvMaster, (r) => r.ym === m && norm(r.agentName) === agent.key);
      const ffS = D.stockAgents.filter((r) => norm(r.agentName) === agent.key).reduce((n, r) => n + r.n, 0);
      const gvS = D.gvStock.filter((r) => norm(r.agentName) === agent.key).reduce((n, r) => n + r.n, 0);
      const gvC = gvOperational(D).filter((r) => r.ym === m && norm(r.agentName) === agent.key).reduce((n, r) => n + (r.commission || 0), 0);
      const chassis = D.agentClass.filter((r) => r.ym === m && r.channel === 'First Forward' && norm(r.name) === agent.key && /chassis/i.test(r.vrnType || '')).reduce((n, r) => n + r.n, 0)
        + gvCount(D.gvMaster, (r) => r.ym === m && norm(r.agentName) === agent.key && /chassis/i.test(r.vrnType || r.tagType || ''));
      return ans(`📊 <b>${esc(agent.name)}</b> (${esc(agent.id || 'ID blank')}) — full summary:<br>· Issuance (is month): FF ${fmt(ffMonth)} + GV ${fmt(gvMonth)} = <b>${fmt(ffMonth + gvMonth)}</b> tags<br>· Stock: FF ${fmt(ffS)} + GV ${fmt(gvS)} = <b>${fmt(ffS + gvS)}</b> tags<br>· GV commission: ${money(gvC)}<br>· Chassis tags: ${fmt(chassis)}`,
        `📊 <b>${esc(agent.name)}</b> (${esc(agent.id || 'ID blank')}) — full summary:<br>· Issuance (this month): FF ${fmt(ffMonth)} + GV ${fmt(gvMonth)} = <b>${fmt(ffMonth + gvMonth)}</b> tags<br>· Stock: FF ${fmt(ffS)} + GV ${fmt(gvS)} = <b>${fmt(ffS + gvS)}</b> tags<br>· GV commission: ${money(gvC)}<br>· Chassis tags: ${fmt(chassis)}`,
        [[`${agent.name} ka stock`, 'Stock detail'], [`${agent.name} ki commission`, 'Commission detail']]);
    }

    // ---- agent-wise issuance (aaj / month) ----
    if (agent && has('ISSUANCE', 'TAG', 'KITNE', 'KITNA', 'LAGAYE', 'LAGE', 'KAAM')) {
      const today = todayKey();
      const gvToday = gvCount(D.gvMaster, (r) => norm(r.agentName) === agent.key && r.date && U.dateKey(r.date) === today);
      const gvMonth = gvCount(D.gvMaster, (r) => norm(r.agentName) === agent.key && r.ym === m);
      const ffMonth = D.agents.filter((a) => a.ym === m && a.channel === 'First Forward' && norm(a.name) === agent.key).reduce((n, a) => n + a.n, 0);
      if (has('AAJ', 'TODAY')) {
        const ffToday = D.daily.filter((r) => r.key === today && r.channel === 'First Forward').reduce((n, r) => n + r.n, 0);
        return ans(`${agent.name} — aaj GV ${fmt(gvToday)} tags. The FF side does not show today agent-wise records in the EIR summary; FF month-to-date ${fmt(ffMonth)} tags (the whole FF channel today ${fmt(ffToday)} tags lagaye).`,
          `${agent.name} — today GV ${fmt(gvToday)} tags. Agent-wise FF record for today is not in the EIR summary; FF month-to-date is ${fmt(ffMonth)} tags (the whole FF channel issued ${fmt(ffToday)} tags today).`,
          [[`${agent.name} ka stock`, 'Iska stock'], [`${agent.name} ka full summary`, 'Full summary']]);
      }
      return ans(`${agent.name} ka issuance (is month): FF ${fmt(ffMonth)} · GV ${fmt(gvMonth)} — total ${fmt(ffMonth + gvMonth)} tags.`,
        `${agent.name}'s issuance (this month): FF ${fmt(ffMonth)} · GV ${fmt(gvMonth)} — total ${fmt(ffMonth + gvMonth)} tags.`,
        [[`${agent.name} ka stock`, 'Iska stock'], [`${agent.name} ki commission`, 'Iski commission']]);
    }

    // ---- totals ----
    if (has('TOTAL', 'ISSUANCE', 'KITNE TAG', 'BUSINESS')) {
      const ffM = D.daily.filter((r) => r.ym === m && r.channel === 'First Forward').reduce((n, r) => n + r.n, 0);
      const gvM = gvCount(D.gvMaster, (r) => r.ym === m);
      const today = todayKey();
      const ffT = D.daily.filter((r) => r.key === today && r.channel === 'First Forward').reduce((n, r) => n + r.n, 0);
      const gvT = gvCount(D.gvMaster, (r) => r.date && U.dateKey(r.date) === today);
      return ans(`Aaj: FF ${fmt(ffT)} + GV ${fmt(gvT)} = ${fmt(ffT + gvT)} tags. Is month: FF ${fmt(ffM)} + GV ${fmt(gvM)} = ${fmt(ffM + gvM)} tags.`,
        `Today: FF ${fmt(ffT)} + GV ${fmt(gvT)} = ${fmt(ffT + gvT)} tags. This month: FF ${fmt(ffM)} + GV ${fmt(gvM)} = ${fmt(ffM + gvM)} tags.`,
        [['kal ka total', 'Kal ka total'], ['growth vs last month', 'Growth?'], ['top agent kaun', 'Top agent']]);
    }

    // ---- agent list / browse ----
    if (has('AGENT LIST', 'LIST AGENT', 'KAUN KAUN', 'SAARE AGENT', 'SAB AGENT', 'AGENTON')) {
      const ffAgg = new Map();
      D.agents.filter((a) => a.ym === m && a.channel === 'First Forward').forEach((a) => ffAgg.set(a.name, (ffAgg.get(a.name) || 0) + a.n));
      const gvAgg = new Map();
      D.gvMaster.filter((r) => r.ym === m).forEach((r) => gvAgg.set(r.agentName, (gvAgg.get(r.agentName) || 0) + (Number(r.n) || 1)));
      const topList = (mp, n) => [...mp.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, v]) => `${esc(name)} (${fmt(v)})`).join(', ') || '—';
      return ans(`Top agents (is month) — FF: ${topList(ffAgg, 5)} · GV: ${topList(gvAgg, 5)}. The full leaderboard is on the FASTag Champions page.`,
        `Top agents (this month) — FF: ${topList(ffAgg, 5)} · GV: ${topList(gvAgg, 5)}. The full leaderboard is on the FASTag Champions page.`,
        [['top agent kaun', 'Top 3'], ['growth vs last month', 'Growth?']]);
    }

    if (agent) return ans(`${agent.name} mila (${agent.id || 'ID blank'}). Issuance/stock/commission puchne ke liye "Rahul ka issuance", "Rahul ka stock", "Rahul ki commission" bolo.`,
      `Found ${agent.name} (${agent.id || 'ID blank'}). Ask "Rahul's issuance", "Rahul's stock" or "Rahul's commission".`,
      [[`${agent.name} ka full summary`, 'Full summary'], [`${agent.name} ka stock`, 'Iska stock']]);

    // ---- casual catch — chhoti baat ("acha", "nice", "aur kuch") ka friendly jawab ----
    const qWords = q.split(' ').filter(Boolean);
    if (qWords.length && qWords.length <= 3) {
      return ans(
        `Hmm "${esc(clean(qRaw))}"— okay! 😄 But I am a data assistant — what would you like to know today? Top VC4, top GV agents, wrong VRN, stock, or <b>"Rahul ka issuance"</b>!`,
        `Hmm "${esc(clean(qRaw))}" — okay! 😄 But I am a data assistant — what would you like to know? Top VC4, top GV agents, wrong VRN, stock, or <b>"Rahul's issuance"</b>!`,
        SUGGEST_CHIPS()
      );
    }

    // 🤖 v3.125.588 JARVIS — rule se jawab na mile to AI (admin) ya kaam ki queue
    const jv = await jarvisFallback(qRaw);
    if (jv) return jv;
    return ans('I did not understand that 🤔. You can ask — "today total issuance", "Rahul issuance", "what is the stock", "Rahul stock", "how many chassis", "wrong VRN", "how many replacements", "Rahul commission", "who is the top agent". Or <b>help</b> bolo.',
      'I did not understand that 🤔. Try — "today\'s total issuance", "Rahul\'s issuance", "what is the stock", "Rahul\'s stock", "how many chassis", "wrong VRN", "how many replacements", "Rahul\'s commission", "who is the top agent". Or say <b>help</b>.',
      [['help', 'View help'], ['aaj ka total issuance', 'Aaj ka total']]);
  }

  // ---------- voice output (default voices + "Meri awaaz" profile) ----------
  /** speak(text, { onEnd, onError, cancel, force }) — chaining ke liye onEnd; cancel:false se queue hota hai.
      onError(reason) browser ke autoplay/voice error par chalta hai (Office Bell isi se ting par fallback karta hai). */
  function speak(text, opts) {
    const o = opts || {};
    let done = false;
    const finish = () => { if (!done) { done = true; if (robotState === 'speaking') setState('idle'); if (o.onEnd) { try { o.onEnd(); } catch { /* listener */ } } } };
    const fail = (reason) => { if (done) return; if (o.onError) { try { o.onError(reason); } catch { /* listener */ } } finish(); };
    if (!('speechSynthesis' in window)) { fail('unsupported'); return; }
    if (!speakOn && !o.force) { fail('muted'); return; }
    setState('speaking');
    try {
      if (o.cancel !== false) window.speechSynthesis.cancel();
      const plain = String(text).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
      const u = new SpeechSynthesisUtterance(plain);
      const vs = window.speechSynthesis.getVoices() || [];
      const p = U.voicePrefs();
      const prof = U.voiceProfile();
      const v = U.matchVoice(vs, lang, prof);
      if (v) u.voice = v;
      u.lang = (v && v.lang) || (lang === 'en' ? 'en-IN' : 'hi-IN');
      // pitch/rate: "Meri awaaz" profile apply hone par woh values prefs me aa chuki hote hain.
      u.rate = Number(p.rate) > 0 ? Number(p.rate) : 1.02;
      u.pitch = Number(p.pitch) > 0 ? Number(p.pitch) : 1;
      u.onend = finish;
      // Chrome autoplay policy: bina user gesture ke speak() "not-allowed" error deta hai.
      u.onerror = (ev) => fail((ev && ev.error) || 'error');
      window.speechSynthesis.speak(u);
    } catch (err) { fail(err && err.message ? err.message : 'exception'); }
  }

  // ---------- UI ----------
  const CHIP_Q = {
    hi: [['aaj ka total issuance', 'Aaj ka total'], ['stock kya hai', 'Stock kya hai'], ['chassis ke kitne', 'Chassis kitne'], ['top agent kaun', 'Top agent'], ['help', 'Help']],
    en: [["today's total issuance", "Today's total"], ['what is the stock', 'Stock?'], ['how many chassis', 'Chassis count'], ['who is top agent', 'Top agent'], ['help', 'Help']]
  };
  const WELCOME = {
    hi: 'Hello! 🙏 I am the dashboard assistant — ask by voice with the mic 🎙️, dictate with ✍️, or type: <b>"Rahul ka issuance"</b>, <b>"stock kya hai"</b>, <b>"chassis ke kitne"</b>, <b>"top agent kaun"</b>… You can change the voice from ⚙️ — default voices or upload/record your own voice.',
    en: 'Hello! 🙏 I am your dashboard assistant — ask with the mic 🎙️, dictate with ✍️, or type: <b>"Rahul\'s issuance"</b>, <b>"what is the stock"</b>, <b>"how many chassis"</b>, <b>"who is the top agent"</b>… Change the voice via ⚙️ — default voices or upload/record your own voice.'
  };
  const HINT = {
    hi: 'Ask in plain words — instant answers from preloaded data',
    en: 'Ask in English or Hinglish — instant answers from preloaded data'
  };
  const PLACEHOLDER = { hi: 'e.g. "Rahul issuance" or "what is the stock"…', en: 'e.g. "Rahul\'s issuance" or "what is the stock"…' };
  const MIC_TITLE = { hi: '🎤 Ask by voice (instant answer)', en: '🎤 Ask by voice (instant answer)' };
  const MIC_HINT = { hi: '🎤 Speak — "Rahul issuance", "what is the stock"…', en: '🎤 Speak — "Rahul\'s issuance", "what is the stock"…' };
  const DICTATE_TITLE = { hi: '✍️ Dictate — it will be typed into the input, edit and send', en: '✍️ Speak to type — text lands in the box, edit then send' };
  const DICTATE_HINT = { hi: '✍️ Speak… whatever you say will be written into the input box', en: '✍️ Speak… your words will be typed into the box' };

  function bubble(text, who) {
    const el = document.createElement('div');
    el.className = `ask-msg ${who}`;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (who === 'me') {
      el.innerHTML = `${esc(text)}<div class="ask-meta"><span>${time}</span></div>`;
    } else {
      el.innerHTML = `${text}<div class="ask-meta"><span>${time}</span><button class="ask-copy" type="button">📋 Copy</button></div>`;
      const copyBtn = el.querySelector('.ask-copy');
      if (copyBtn) copyBtn.addEventListener('click', () => {
        const plain = String(text).replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '');
        U.copyText ? U.copyText(plain) : navigator.clipboard && navigator.clipboard.writeText(plain);
        copyBtn.textContent = '✓ Copied';
        setTimeout(() => { copyBtn.textContent = '📋 Copy'; }, 1200);
      });
    }
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function renderFollowups() {
    const old = panel && panel.querySelector('.ask-followups');
    if (old) old.remove();
    if (!panel || !ctx.chips || !ctx.chips.length || !log) return;
    const wrap = document.createElement('div');
    wrap.className = 'ask-followups';
    wrap.innerHTML = ctx.chips.map(([q, label]) => `<button type="button" data-q="${esc(q)}">${esc(label)} ↻</button>`).join('');
    wrap.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { ask(b.dataset.q); }));
    log.appendChild(wrap);
    log.scrollTop = log.scrollHeight;
  }

  async function ask(text) {
    if (!text || busy) return;
    busy = true;
    setState('thinking');
    ctx.chips = [];
    const oldChips = panel && panel.querySelector('.ask-followups');
    if (oldChips) oldChips.remove();
    bubble(text, 'me');
    const wait = document.createElement('div');
    wait.className = 'ask-msg bot dim';
    wait.textContent = T('…checking', '…checking');
    log.appendChild(wait); log.scrollTop = log.scrollHeight;
    let a;
    try { a = await answer(text); } catch (e) { a = T(`Data did not load (${esc(e.message || 'error')}) — try again in a while.`, `Could not load data (${esc(e.message || 'error')}) — please try again shortly.`); }
    wait.remove();
    const botEl = bubble(a, 'bot');
    // 📊 Chat ke andar hi chart — "last 7 days ka graph", "monthly trend", "VC4 vs commercial",
    // "GV vs FF" jaise sawaal par bubble me chart mount ho jaata hai (koi page change nahi).
    // 🧹 v3.62 — wowzone ab background me load nahi hota (site halki rehti hai), isliye chart
    // chahiye to usi waqt module load karo. Feature pehle jaisa hi kaam karta hai.
    if (!FF.wowzone && FF.lazy && FF.lazy.need && FF.config.feat && FF.config.feat('chatCharts') !== false) {
      try { await FF.lazy.need(['wowzone']); } catch { /* chart optional */ }
    }
    if (FF.wowzone && FF.wowzone.chatChart) {
      try { await FF.wowzone.chatChart(text, botEl); } catch { /* chart optional */ }
    }
    ctx.lastBot = a;
    if (robotState === 'thinking') setState('idle');
    speak(a, { onEnd: () => { if (convMode) scheduleListen(); } });
    renderFollowups();
    busy = false;
  }

  // ---------- 👂 Wake word ("Hey JARVIS" → assistant active) ----------
  // Settings: U.voicePrefs().wake (on/off, default ON) + .wakeWord (default "Hey JARVIS").
  // Web Speech recognition continuous chalata hai; word sunte hi panel khulta hai aur mic question sunta hai.
  let wakeRec = null, wakeRestartTimer = null, wakeCooldownUntil = 0, wakeDeniedToast = false, wakeGestureBound = false;
  const wakeCfg = () => {
    let p = {}; try { p = U.voicePrefs(); } catch { /* optional */ }
    return { on: p.wake !== false, word: (/^\s*(hey|hii?)\s+gems?\s*$/i.test(String(p.wakeWord || '')) ? '' : String(p.wakeWord || '').trim()) || 'Hey JARVIS' };
  };
  const wakeSupported = () => typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const wakeAllowed = () => !(FF.auth && FF.auth.can) || FF.auth.can('voiceAssistant'); // admin-gated
  function updateWakeBadge() {
    try { const fab = typeof document !== 'undefined' && document.getElementById('ask-fab'); if (fab) fab.classList.toggle('wake-on', !!wakeRec); } catch { /* optional */ }
  }
  function stopWake() {
    if (wakeRestartTimer) { clearTimeout(wakeRestartTimer); wakeRestartTimer = null; }
    const rec = wakeRec; wakeRec = null;
    if (rec) { try { if (rec.abort) rec.abort(); else rec.stop(); } catch { /* already ending */ } }
    updateWakeBadge();
  }
  function startWake() {
    const cfg = wakeCfg();
    if (!cfg.on || !wakeSupported() || !wakeAllowed()) { stopWake(); return; }
    try { if (FF.mascot && FF.mascot.wakeOwns && FF.mascot.wakeOwns()) { stopWake(); return; } } catch { /* optional */ } // 🤖 JARVIS robot khud "Hey JARVIS" sun raha hai — do mic ek saath nahi chalte
    if (wakeRec || wakeRestartTimer) return;
    if (convMode) return; // hands-free already listening
    if (Date.now() < wakeCooldownUntil) { wakeRestartTimer = setTimeout(() => { wakeRestartTimer = null; startWake(); }, Math.max(400, wakeCooldownUntil - Date.now())); return; }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let rec;
    try { rec = new SR(); } catch { return; }
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = lang === 'en' ? 'en-IN' : 'hi-IN';
    let fired = false;
    rec.onresult = (e) => {
      if (fired) return;
      let text = '';
      for (let i = Math.max(0, (e.resultIndex || 0)); i < e.results.length; i++) {
        const t = e.results[i] && e.results[i][0] ? String(e.results[i][0].transcript) : '';
        if (t) text += (text ? ' ' : '') + t;
      }
      if (text && U.wakeWordMatch(text, cfg.word)) { fired = true; onWakeHeard(cfg.word); }
    };
    rec.onerror = (e) => {
      const code = e && e.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        if (!wakeDeniedToast) { wakeDeniedToast = true; showMicChip(cfg.word); }
        stopWake();
      }
      // no-speech / aborted / network → onend se restart hoga
    };
    rec.onend = () => {
      if (wakeRec !== rec) return;
      wakeRec = null;
      updateWakeBadge();
      if (fired) return; // trigger ke baad flow khud resume karega
      const c2 = wakeCfg();
      if (c2.on && wakeSupported() && wakeAllowed() && !convMode) { wakeRestartTimer = setTimeout(() => { wakeRestartTimer = null; startWake(); }, 400); }
    };
    try { rec.start(); wakeRec = rec; updateWakeBadge(); } catch { /* already started */ }
  }
  // 🔕 v3.125.890 — No popups: a blocked microphone shows a small "Mic off" chip in the top bar
  // instead of an orange toast over the page. Clicking it explains how to allow the mic.
  function showMicChip(word) {
    const bar = typeof document !== 'undefined' && document.getElementById('top-actions');
    const msg = `The wake word "${word}" needs the microphone. Allow Microphone from the lock icon in the address bar, then reload.`;
    if (!bar) { U.toast(`👂 ${msg}`, 'warn'); return; }
    if (document.getElementById('ff-mic-chip')) return;
    const chip = U.h(`<button type="button" class="calm-chip" id="ff-mic-chip" title="${U.esc(msg)}">🎙 Mic off</button>`);
    chip.addEventListener('click', () => { U.toast(`👂 ${msg}`, 'info'); chip.remove(); });
    const anchor = bar.querySelector('.notification-wrap');
    if (anchor) bar.insertBefore(chip, anchor); else bar.appendChild(chip);
  }
  /** Mic busy ho (ask/dictate/conv) to wake side me chala jao; khali hone par wapas. */
  function wakePause() { stopWake(); }
  function wakeResumeSoon(ms) { if (convMode) return; stopWake(); wakeRestartTimer = setTimeout(() => { wakeRestartTimer = null; startWake(); }, ms || 900); }
  function wakeBeep() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ac = new AC(); const o = ac.createOscillator(); const g = ac.createGain();
      o.connect(g); g.connect(ac.destination);
      o.frequency.setValueAtTime(880, ac.currentTime); o.frequency.setValueAtTime(1320, ac.currentTime + 0.09);
      g.gain.setValueAtTime(0.0001, ac.currentTime);
      g.gain.exponentialRampToValueAtTime(0.18, ac.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.22);
      o.start(); o.stop(ac.currentTime + 0.24);
      o.onended = () => { try { ac.close(); } catch { /* optional */ } };
    } catch { /* optional */ }
  }
  function onWakeHeard(word) {
    stopWake();
    wakeCooldownUntil = Date.now() + 6000;
    wakeBeep();
    if (panel) {
      if (panel.hidden) {
        log = panel.querySelector('.ask-log');
        panel.hidden = false;
        if (log && !log.children.length) bubble(WELCOME[lang], 'bot');
      }
      bubble(T(`👂 "${word}"heard — go ahead, I am listening!`, `👂 Heard "${word}" — speak, I'm listening!`), 'bot');
    }
    setTimeout(() => { if (panel) { const mic = panel.querySelector('.ask-mic'); if (mic) micListen(mic); } }, 400);
  }
  /** Settings/voice-prefs change → wake sync (word badla ya on/off hua). */
  function syncWake() { const cfg = wakeCfg(); if (cfg.on && wakeSupported() && wakeAllowed() && !convMode) { stopWake(); startWake(); } else stopWake(); }
  /** Pehli user gesture ke baad wake start karo (mic permission prompt gesture ke baad hi sahi lagta hai). */
  function bindWakeGesture() {
    if (wakeGestureBound || typeof window === 'undefined') return;
    wakeGestureBound = true;
    const go = () => { window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); setTimeout(startWake, 900); };
    window.addEventListener('pointerdown', go);
    window.addEventListener('keydown', go);
  }

  function micListen(btn) {
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch { /* barge-in */ }
    wakePause(); // ek waqt par ek hi mic session
    setState('listening');
    U.voiceInput((t) => ask(t), MIC_HINT[lang], { lang: lang === 'en' ? 'en-IN' : 'hi-IN', button: btn, onEnd: () => { if (robotState === 'listening') setState('idle'); if (!convMode) wakeResumeSoon(); } });
  }

  // 🎧 hands-free loop — jawab bolne ke baad khud dobara sunna shuru (Alexa-style).
  function scheduleListen() {
    if (!convMode || !panel || panel.hidden) return;
    if (convTurns >= 8) {
      convTurns = 0; convMode = false;
      try { U.setVoicePrefs({ convMode: false }); } catch { /* optional */ }
      syncLangUI();
      bubble(T('🎧 8 turns done — hands-free mode turned off automatically for security. Press 🎧 to turn it back on.', '🎧 8 turns done — hands-free mode auto-paused. Tap 🎧 to resume.'), 'bot');
      return;
    }
    convTurns++;
    setTimeout(() => {
      if (convMode && panel && !panel.hidden) micListen(panel.querySelector('.ask-mic'));
    }, 450);
  }

  // ---------- ✍️ speak-to-type (dictation → input box, live interim preview) ----------
  function dictate(btn) {
    const inp = panel.querySelector('.ask-input');
    const hint = panel.querySelector('.ask-dictate-hint');
    if (!inp) return;
    if (btn.classList.contains('listening')) { U.voiceInput(() => {}, '', { button: btn }); return; } // stop toggle
    wakePause();
    let base = inp.value.replace(/\s+$/, '');
    if (hint) { hint.classList.add('on'); hint.innerHTML = `<b>✍️ Listening…</b> ${esc(DICTATE_HINT[lang])}`; }
    inp.classList.add('dictating');
    U.voiceInput((finalText) => {
      base = `${base ? `${base} ` : ''}${finalText}`.trim();
      inp.value = `${base} `;
      inp.focus();
      if (hint) hint.innerHTML = `<b>✍️ Written ✓</b> ${esc(lang === 'en' ? 'Edit if needed, then hit ➤ to ask.' : 'Chaho to edit karo, phir ➤ dabakar bhejo.')}`;
    }, DICTATE_HINT[lang], {
      lang: lang === 'en' ? 'en-IN' : 'hi-IN',
      button: btn,
      dictation: true,
      onInterim: (t) => {
        if (t) inp.value = `${base ? `${base} ` : ''}${t}`;
        else inp.value = `${base} `;
      },
      onEnd: () => {
        inp.classList.remove('dictating');
        if (hint) hint.classList.remove('on');
        if (!convMode) wakeResumeSoon();
      }
    });
  }

  // ---------- 🌅 login greeting (Alexa-style: "Good morning <name>! How ho aap?") ----------
  function openPanel() {
    if (!panel) return null;
    log = panel.querySelector('.ask-log');
    panel.hidden = false;
    return log;
  }

  /** Greeting flow: awaaz me greeting + phir "aaj kya janna chahte ho?" + suggestion chips. */
  function startGreeting(kind) {
    if (!panel) return;
    if (U.voicePrefs && U.voicePrefs().greet === false) return;
    if (kind !== 'login' && greeted) return;
    greeted = true;
    try { sessionStorage.setItem('ff-greeted', '1'); } catch { /* optional */ }
    openPanel();
    const g = greetingText();
    bubble(g, 'bot');
    ctx.lastBot = g;
    ctx.chips = SUGGEST_CHIPS();
    renderFollowups();
    speak(g, {
      onEnd: () => {
        if (!panel || panel.hidden) return;
        const p = lang === 'en' ? ASK_PROMPT.en : ASK_PROMPT.hi;
        bubble(p, 'bot');
        ctx.lastBot = p;
        renderFollowups();
        speak(p, { onEnd: () => { if (convMode) scheduleListen(); } });
      }
    });
    // v3.10 🌅 Morning auto-briefing: din ke pehle login par greeting ke baad khud "briefing do" chalta hai
    // (ek baar per din · Voice prefs me brief:false se band ho sakta hai).
    try {
      const todayK = U.dateKey(new Date());
      const briefOff = U.voicePrefs && typeof U.voicePrefs === 'function' && U.voicePrefs().brief === false;
      if (!briefOff && localStorage.getItem('ff-brief-day') !== todayK) {
        localStorage.setItem('ff-brief-day', todayK);
        setTimeout(() => { if (panel && !panel.hidden) ask(lang === 'en' ? 'morning brief' : 'briefing do'); }, 4200);
      }
    } catch { /* optional */ }
    // autoplay-policy fallback: sound block ho to friendly hint.
    setTimeout(() => {
      try {
        if ('speechSynthesis' in window && speakOn && !window.speechSynthesis.speaking && !window.speechSynthesis.pending) {
          bubble(T('🔇 The browser blocked sound — click anywhere on the page and start speaking again, the sound will start.', '🔇 The browser blocked sound — click anywhere on the page and ask again, audio will start.'), 'bot');
        }
      } catch { /* optional */ }
    }, 1600);
  }

  function maybeGreet() {
    if (!panel || greeted) return;
    let seen = '';
    try { seen = sessionStorage.getItem('ff-greeted') || ''; } catch { /* optional */ }
    if (seen) return;
    startGreeting('restore');
  }

  // ff-login event (auth.js dispatch) — fresh login par turant greeting; build se pehle bhi aaye to miss nahi hona chahiye.
  let pendingGreet = null;
  function onLoginEvent() {
    // Assistant popup is opt-in: logging in must not force-open the panel.
    // Keep the greeting available through FF.assistant.startGreeting() when explicitly requested.
    pendingGreet = null;
  }
  try { if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('ff-login', onLoginEvent); } catch { /* non-browser */ }

  // ---------- 🎛 Voice Studio — default voices + "Meri awaaz" upload/record ----------
  let studio = null;
  function voiceOptionsHtml(p, key) {
    let vs = [];
    try { vs = ('speechSynthesis' in window) ? (window.speechSynthesis.getVoices() || []) : []; } catch { vs = []; }
    const score = (v) => (/^hi[-_]/i.test(v.lang) ? 0 : /^en[-_]IN/i.test(v.lang) ? 1 : /^en/i.test(v.lang) ? 2 : 3);
    const sorted = vs.slice().sort((a, b) => score(a) - score(b) || String(a.name).localeCompare(String(b.name)));
    const cur = key === 'en' ? p.en : p.hi;
    return `<option value="">🎲 Auto — browser default</option>${sorted.map((v) => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === cur ? 'selected' : ''}>${esc(v.name)} · ${esc(v.lang)}${v.localService ? '' : ' · 🟣'}</option>`).join('')}`;
  }

  function openVoiceStudio() {
    if (!panel) return;
    const p = U.voicePrefs();
    const prof = U.voiceProfile();
    const old = document.getElementById('ask-voice-studio');
    if (old) old.remove();
    const dialog = document.createElement('dialog');
    dialog.id = 'ask-voice-studio';
    dialog.className = 'ask-studio';
    const profChips = prof
      ? `<div class="ask-voice-chips"><span class="ins-pill hot">🎤 ${esc(prof.name)}</span><span class="ins-pill">Pitch ~${esc(prof.hz)} Hz · ${esc(prof.gender === 'male' ? 'deep' : 'soft')}</span><span class="ins-pill">Speed ${Number(prof.rate).toFixed(2)}×</span><span class="ins-pill">Tone ${esc((prof.brightness || 0) > 1400 ? 'bright' : 'warm')}</span></div>`
      : `<div class="ask-voice-chips"><span class="ins-pill">No personal voice profile yet — the default voice is in use.</span></div>`;
    dialog.innerHTML = `
      <div class="ask-studio-head"><div style="flex:1"><b>🎛 Voice Studio</b><small>Assistant ki awaaz yahan se set karo</small></div><button class="ask-ico" data-close title="Close">✕</button></div>
      <div class="ask-studio-body">
        <div class="ask-studio-tabs" role="tablist">
          <button class="on" data-tab="default" role="tab">🗣 Default voices</button>
          <button data-tab="mine" role="tab">🎤 Meri awaaz</button>
          <button data-tab="wake" role="tab">👂 Wake word</button>
        </div>
        <div class="ask-studio-pane on" data-pane="default">
          <p class="ask-studio-note">Browser ki system voices — Hindi/English ke liye alag voice, speed aur pitch choose karo. 🟣 = online voice (zyada natural).</p>
          <label class="fld"><span>🌐 Assistant language</span><select class="input" data-vkey="lang"><option value="en" ${p.lang !== 'hi' ? 'selected' : ''}>English</option><option value="hi" ${p.lang === 'hi' ? 'selected' : ''}>हिंदी</option></select></label>
          <label class="fld"><span>🗣 Hindi / Hinglish awaaz</span><select class="input" data-vkey="hi">${voiceOptionsHtml(p, 'hi')}</select></label>
          <label class="fld"><span>🗣 English awaaz</span><select class="input" data-vkey="en">${voiceOptionsHtml(p, 'en')}</select></label>
          <label class="fld"><span>⚡ Speed <b data-vval="rate">${Number(p.rate) > 0 ? Number(p.rate) : 1.02}</b></span><input type="range" data-vkey="rate" min="0.5" max="1.5" step="0.05" value="${Number(p.rate) > 0 ? Number(p.rate) : 1.02}"></label>
          <label class="fld"><span>🎵 Pitch <b data-vval="pitch">${Number(p.pitch) > 0 ? Number(p.pitch) : 1}</b></span><input type="range" data-vkey="pitch" min="0.5" max="1.5" step="0.05" value="${Number(p.pitch) > 0 ? Number(p.pitch) : 1}"></label>
          <div class="btn-row"><button class="btn small" data-test="hi">🔊 Hindi test</button><button class="btn small" data-test="en">🔊 English test</button><button class="btn small" data-reset>↺ Default</button></div>
        </div>
        <div class="ask-studio-pane" data-pane="mine">
          <p class="ask-studio-note"><b>Meri awaaz 🎤</b> — apni voice ka 5–15 second ka sample record karo ya audio file upload karo. Assistant uski <b>pitch, speed aur tone</b> analyze kar ke usi style me bolne lagta hai (browser TTS tone-match — real voice cloning jaisa feel). Audio file sirf analyze ke liye hoti hai, save nahi hoti.</p>
          ${profChips}
          <div class="voice-drop" data-drop><b>📁 Voice sample upload karo</b><small>MP3 / WAV / M4A / WEBM — ya yahan drag & drop karo</small><input type="file" accept="audio/*" hidden data-file></div>
          <div class="voice-rec-row"><button class="btn" data-rec>⏺ Record</button><span class="dim small" data-rec-status>5–15 second clear bolo (mic permission maangega)</span></div>
          <div data-preview-wrap hidden><audio class="ask-audio-preview" controls data-preview></audio></div>
          <div class="ask-voice-chips" data-analysis></div>
          <div class="btn-row"><button class="btn primary" data-apply hidden>✅ Meri awaaz lagao</button><button class="btn small" data-test-mine hidden>🔊 Test meri awaaz me</button>${prof ? '<button class="btn small danger" data-clear>🗑 Remove profile</button>' : ''}</div>
        </div>
        <div class="ask-studio-pane" data-pane="wake">
          <p class="ask-studio-note"><b>Wake word 👂</b> — jab aap ye word bolenge (jaise <b>"Hey JARVIS"</b>), assistant khud active ho jayega aur aapka sawaal sunega. Alexa/Siri jaisa hands-free start. Word apna khud ka bhi rakh sakte ho.</p>
          <label class="check" style="display:flex;gap:8px;align-items:center;font-weight:750"><input type="checkbox" data-wake-on ${p.wake !== false ? 'checked' : ''}> <span>👂 Wake word <b>ON</b> — word bolte hi assistant active</span></label>
          <label class="fld"><span>🗣 Wake word (which word to listen for)</span><input class="input" data-wake-word value="${esc(p.wakeWord || 'Hey JARVIS')}" maxlength="30" placeholder="Hey JARVIS"></label>
          <div class="ask-voice-chips"><span class="ins-pill" data-wake-status>…</span></div>
          <div class="btn-row"><button class="btn small" data-wake-test>🧪 Abhi test karo (10 sec sunega)</button></div>
          <p class="ask-studio-note dim">Note: wake word browser ki speech recognition se suna jaata hai — Chrome/Edge me best chalta hai aur mic permission maangega. Word 2–3 shabdon ka rakho taaki galat trigger na ho.</p>
        </div>
      </div>`;
    document.body.appendChild(dialog);
    studio = dialog;

    // ---- common ----
    // 🎙 Recording handle yahan rehta hai — dialog band hone par bhi mic stream zaroor ruko,
    // warna browser me mic indicator jalata rehta tha.
    let capture = null;
    const stopCapture = async () => {
      if (!capture) return null;
      const handle = capture; capture = null;
      try { return await handle.stop(); } catch { return null; }
    };
    const close = () => {
      stopCapture().catch(() => {});
      try { dialog.close(); } catch { /* open nahi */ }
      dialog.remove(); studio = null;
    };
    dialog.querySelector('[data-close]').addEventListener('click', close);
    dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
    // tabs
    dialog.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      dialog.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
      dialog.querySelectorAll('[data-pane]').forEach((paneEl) => paneEl.classList.toggle('on', paneEl.dataset.pane === b.dataset.tab));
    }));
    // ---- default voices pane ----
    dialog.querySelectorAll('[data-vkey]').forEach((el) => {
      el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
        const key = el.dataset.vkey;
        if (el.tagName === 'SELECT') {
          if (key === 'lang') { U.setVoicePrefs({ lang: el.value }); setLang(el.value); }
          else U.setVoicePrefs({ [key]: el.value });
        } else {
          U.setVoicePrefs({ [key]: Number(el.value) });
          const out = dialog.querySelector(`[data-vval="${key}"]`);
          if (out) out.textContent = el.value;
        }
      });
    });
    const speakSample = (langKey) => {
      if (!('speechSynthesis' in window)) return U.toast('Speech synthesis is not supported in this browser — try Chrome/Edge.', 'warn');
      try {
        window.speechSynthesis.cancel();
        const text = langKey === 'en' ? 'Hello! I am your First Forward dashboard assistant. Rahul issued forty tags today.' : 'Namaste! Main First Forward dashboard assistant hoon. Aaj Rahul ke chaalis tags lage.';
        const pp = U.voicePrefs();
        const u = new SpeechSynthesisUtterance(text);
        const vs = window.speechSynthesis.getVoices() || [];
        const v = U.matchVoice(vs, langKey === 'en' ? 'en' : 'hi', U.voiceProfile());
        if (v) u.voice = v;
        u.lang = (v && v.lang) || (langKey === 'en' ? 'en-IN' : 'hi-IN');
        u.rate = Number(pp.rate) > 0 ? Number(pp.rate) : 1.02;
        u.pitch = Number(pp.pitch) > 0 ? Number(pp.pitch) : 1;
        window.speechSynthesis.speak(u);
      } catch { /* optional */ }
    };
    dialog.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', () => speakSample(b.dataset.test)));
    const resetBtn = dialog.querySelector('[data-reset]');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      U.setVoiceProfile(null);
      U.setVoicePrefs({ lang: 'en' });
      setLang('en');
      U.toast('🎙 Voice settings default par reset ✓', 'ok');
      close(); openVoiceStudio();
    });

    // ---- meri awaaz pane ----
    const drop = dialog.querySelector('[data-drop]');
    const fileInput = dialog.querySelector('[data-file]');
    const analysisEl = dialog.querySelector('[data-analysis]');
    const previewWrap = dialog.querySelector('[data-preview-wrap]');
    const preview = dialog.querySelector('[data-preview]');
    const applyBtn = dialog.querySelector('[data-apply]');
    const testMine = dialog.querySelector('[data-test-mine]');
    const recBtn = dialog.querySelector('[data-rec]');
    const recStatus = dialog.querySelector('[data-rec-status]');
    let analyzed = null;
    const showAnalysis = (res, blob) => {
      analyzed = res;
      analysisEl.innerHTML = `<span class="ins-pill hot">Pitch ~${esc(res.hz)} Hz · ${esc(res.gender === 'male' ? 'deep voice' : 'soft voice')}</span><span class="ins-pill">Speed ${res.rate}× (${esc(res.syllPerSec)} syll/sec)</span><span class="ins-pill">Tone ${esc((res.brightness || 0) > 1400 ? 'bright' : 'warm')}</span><span class="ins-pill">Duration ${esc(res.seconds)}s ✓</span>`;
      if (blob) { try { preview.src = URL.createObjectURL(blob); previewWrap.hidden = false; } catch { /* optional */ } }
      applyBtn.hidden = false;
      if (testMine) testMine.hidden = false;
    };
    const handleBlob = async (blob, name) => {
      if (!blob) return;
      if (blob.size > 25 * 1024 * 1024) return U.toast('The file is too large — give a sample smaller than 25MB.', 'warn');
      analysisEl.innerHTML = '<span class="ins-pill">🔍 Analyzing the voice…</span>';
      try {
        const res = await U.analyzeVoiceBlob(blob);
        if (!res.ok) { analysisEl.innerHTML = `<span class="ins-pill">⚠️ ${esc(res.reason)}</span>`; return; }
        res.name = name || 'Meri awaaz';
        showAnalysis(res, blob);
        U.toast('Voice analyzed — press "Use my voice" ✓', 'ok');
      } catch (err) {
        analysisEl.innerHTML = `<span class="ins-pill">⚠️ ${esc(err.message || 'Decode nahi hua')}</span>`;
      }
    };
    // Bug fix: fileInput drop ke ANDAR hai — .click() ka synthetic click bubble kar ke drop
    // handler dobara chala deta tha aur file dialog turant cancel ho jaata tha ("upload kaam nahi karta").
    drop.addEventListener('click', (e) => { if (e.target === fileInput) return; fileInput.click(); });
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('drag'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
    drop.addEventListener('drop', (e) => {
      e.preventDefault(); drop.classList.remove('drag');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) handleBlob(f, f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'Meri awaaz');
    });
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      if (f) handleBlob(f, f.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 40) || 'Meri awaaz');
      fileInput.value = ''; // same file dobara select karne par bhi change fire ho
    });
    // 🎙 Recording — U.startVoiceCapture: blob ke saath RAW PCM bhi capture hota hai, isliye
    // analysis browser audio-decode par depend nahi karti (pehle kai browsers me silently fail hota tha).
    // ⚠️ v3.23 fix: Stop par `handle.stop()` se ASLI audio result (blob + PCM) lena is required —
    // pehle handle hi analyze ko de diya jaata tha jisme .pcm/.blob hote hi nahi the, isliye
    // "Meri awaaz" record flow hamesha "Recording ka audio no data mila" par fail hota tha.
    recBtn.addEventListener('click', async () => {
      if (capture) {
        recBtn.disabled = true;
        recBtn.textContent = '⏹ Stopping…';
        recStatus.textContent = 'Recording complete ✓ analyzing…';
        const cap = await stopCapture();
        recBtn.disabled = false;
        recBtn.textContent = '⏺ Record';
        recBtn.classList.remove('danger');
        if (!cap || (!cap.pcm && !cap.blob)) {
          recStatus.textContent = '⚠️ No recording audio found — check the mic permission and record again.';
          return;
        }
        try {
          const res = await U.analyzeVoiceCapture(cap);
          if (!res.ok) { analysisEl.innerHTML = `<span class="ins-pill">⚠️ ${esc(res.reason)}</span>`; recStatus.textContent = '⚠️ ' + res.reason; return; }
          res.name = 'Meri awaaz';
          showAnalysis(res, cap.blob);
          recStatus.textContent = 'Recording complete ✓';
          U.toast('Voice analyzed — press "Use my voice" ✓', 'ok');
        } catch (err) {
          analysisEl.innerHTML = `<span class="ins-pill">⚠️ ${esc(err.message || 'Analyze nahi hua')}</span>`;
          recStatus.textContent = `⚠️ ${err.message || 'Analyze nahi hua'}`;
        }
        return;
      }
      try {
        capture = await U.startVoiceCapture();
        recBtn.textContent = '⏹ Stop';
        recBtn.classList.add('danger');
        recStatus.textContent = '⏺ Recording… speak now (5–15 seconds)';
      } catch (err) {
        capture = null;
        U.toast(err.message || 'Mic permission is needed — allow it for recording.', 'err');
        recStatus.textContent = `⚠️ ${err.message || 'Mic permission chahiye — Allow karo'}`;
      }
    });
    applyBtn.addEventListener('click', () => {
      if (!analyzed) return;
      U.setVoiceProfile(analyzed);
      U.toast('✅ My voice is set — the assistant will now speak in this tone!', 'ok');
      close(); openVoiceStudio();
    });
    if (testMine) testMine.addEventListener('click', () => speakSample(lang));
    const clearBtn = dialog.querySelector('[data-clear]');
    if (clearBtn) clearBtn.addEventListener('click', () => {
      U.setVoiceProfile(null);
      U.toast('🗑 Voice profile removed — back to the default voice.', 'ok');
      close(); openVoiceStudio();
    });

    // ---- 👂 wake word pane ----
    const wakeOn = dialog.querySelector('[data-wake-on]');
    const wakeWordInput = dialog.querySelector('[data-wake-word]');
    const wakeStatusEl = dialog.querySelector('[data-wake-status]');
    const wakeStatus = () => {
      if (!wakeStatusEl) return;
      const cfg = wakeCfg();
      if (!wakeSupported()) wakeStatusEl.textContent = '⚠️ Speech recognition is not available in this browser — use Chrome/Edge.';
      else if (!cfg.on) wakeStatusEl.textContent = '🔕 Wake word is OFF.';
      else wakeStatusEl.textContent = `🟢 ON — "${cfg.word}" bolte hi assistant active hoga.`;
    };
    wakeStatus();
    if (wakeOn) wakeOn.addEventListener('change', () => {
      U.setVoicePrefs({ wake: wakeOn.checked });
      wakeStatus();
      U.toast(wakeOn.checked ? `👂 Wake word ON — "${(wakeWordInput && wakeWordInput.value.trim()) || 'Hey JARVIS'}" bolo to assistant active.` : '🔕 Wake word OFF.', 'ok');
    });
    if (wakeWordInput) {
      let saveTimer = null;
      wakeWordInput.addEventListener('input', () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
          const word = wakeWordInput.value.trim();
          if (word.length < 2) { wakeStatusEl && (wakeStatusEl.textContent = '⚠️ Word kam se kam 2 letters ka rakho.'); return; }
          U.setVoicePrefs({ wakeWord: word });
          wakeStatus();
        }, 500);
      });
    }
    const wakeTestBtn = dialog.querySelector('[data-wake-test]');
    if (wakeTestBtn) wakeTestBtn.addEventListener('click', () => {
      if (!wakeSupported()) return U.toast('Speech recognition is not supported in this browser — try Chrome/Edge.', 'warn');
      const cfg = wakeCfg();
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      let rec;
      try { rec = new SR(); } catch { return U.toast('Speech recognition did not start.', 'err'); }
      rec.lang = lang === 'en' ? 'en-IN' : 'hi-IN';
      rec.interimResults = true;
      let done = false;
      const finish = (msg, tone) => { if (done) return; done = true; try { rec.stop(); } catch { /* ending */ } U.toast(msg, tone || 'info'); };
      rec.onresult = (e) => {
        let t = '';
        for (let i = 0; i < e.results.length; i++) t += (t ? ' ' : '') + (e.results[i][0] ? String(e.results[i][0].transcript) : '');
        if (U.wakeWordMatch(t, cfg.word)) finish(`✅ Sun liya — "${cfg.word}" match hua! Assistant active ho jata.`, 'ok');
      };
      rec.onerror = (e) => { if (e && e.error === 'not-allowed') finish('🎤 Mic permission is needed — allow it.', 'err'); };
      rec.onend = () => finish('⏱ Did not hear the word in 10 seconds — try again or pick an easier word.', 'warn');
      try { rec.start(); } catch { return U.toast('Speech recognition did not start.', 'err'); }
      U.toast(`🧪 Listening — now say "${cfg.word}" bolo…`, 'info');
      setTimeout(() => finish('⏱ 10 seconds passed — did not hear the word. Try again.', 'warn'), 10000);
    });

    // 🗣 Chrome voices list async load hoti hai — dialog ke baad aane par dropdown bhar do,
    // warna "Meri awaaz"/default voices me sirf "Auto" dikhta tha (voice choose hi nahi ho paati thi).
    try {
      if ('speechSynthesis' in window) {
        const refillVoices = () => {
          ['hi', 'en'].forEach((k) => {
            const sel = dialog.querySelector(`select[data-vkey="${k}"]`);
            if (sel && sel.options && sel.options.length <= 1) sel.innerHTML = voiceOptionsHtml(U.voicePrefs(), k);
          });
        };
        if (window.speechSynthesis.addEventListener) window.speechSynthesis.addEventListener('voiceschanged', refillVoices, { once: true });
        setTimeout(refillVoices, 500);
      }
    } catch { /* optional */ }

    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
  }

  function syncLangUI() {
    if (!panel) return;
    const chips = panel.querySelector('.ask-chips');
    if (chips) {
      chips.innerHTML = (CHIP_Q[lang] || CHIP_Q.hi).map(([q, label]) => `<button data-q="${esc(q)}">${esc(label)}</button>`).join('');
      chips.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => ask(b.dataset.q)));
    }
    const inp = panel.querySelector('.ask-input');
    if (inp) inp.placeholder = PLACEHOLDER[lang];
    setState(robotState);
    const mic = panel.querySelector('.ask-mic');
    if (mic) { mic.title = MIC_TITLE[lang]; }
    const dic = panel.querySelector('.ask-dictate');
    if (dic) { dic.title = DICTATE_TITLE[lang]; }
    const conv = panel.querySelector('[data-act="conv"]');
    if (conv) {
      conv.classList.toggle('on', convMode);
      conv.title = convMode ? '🎧 Hands-free ON — it listens on its own after answering' : '🎧 Turn on hands-free mode (Alexa-style)';
    }
    const langBtn = panel.querySelector('[data-act="lang"]');
    if (langBtn) { langBtn.textContent = lang === 'en' ? 'हिं' : 'EN'; langBtn.title = lang === 'en' ? 'Switch to Hinglish' : 'Switch to English'; }
  }


  // ---------- 🤖 Animated robot (FAB + header + hero) — state: idle / listening / thinking / speaking ----------
  // 🤖 v3.125.120 — naya robot icon (image); state animation CSS se (.ask-fab[data-state] img.ff-robot)
  const robotSvg = (cls) => `<img class="ff-robot ${cls || ''}" src="./robot.png?v=1" alt="" aria-hidden="true" draggable="false">`;
  const STATE_TXT = () => ({
    idle: T('Online · speak or type', 'Online · speak or type'),
    listening: T('Listening… go ahead', 'Listening… go ahead'),
    thinking: T('Thinking…', 'Thinking…'),
    speaking: T('Speaking…', 'Speaking…')
  });
  let robotState = 'idle';
  function setState(next) {
    robotState = next || 'idle';
    const fab = typeof document !== 'undefined' ? document.getElementById('ask-fab') : null;
    if (fab) fab.dataset.state = robotState;
    if (!panel) return;
    panel.dataset.state = robotState;
    const small = panel.querySelector('.ask-head small');
    if (small) small.textContent = STATE_TXT()[robotState];
  }

  function build() {
    if (mounted || !(FF.config.feat ? FF.config.feat('askBox') !== false : true)) return;
    // 🔐 Admin decide karta hai kise voice assistant milega (Settings → Access matrix → voiceAssistant).
    if (FF.auth && FF.auth.can && !FF.auth.can('voiceAssistant')) return;
    mounted = true;
    const fab = document.createElement('button');
    fab.id = 'ask-fab';
    fab.className = 'ask-fab';
    fab.type = 'button';
    fab.title = '🤖 JARVIS assistant — ask anything';
    fab.setAttribute('aria-label', 'Open the dashboard assistant');
    fab.dataset.state = 'idle';
    fab.innerHTML = '<span class="ask-ring"></span><span class="ask-ring r2"></span>' + robotSvg('fab-robot') + '<span class="ask-fab-mic" aria-hidden="true">🎙</span>';
    document.body.appendChild(fab);
    // 📱 v227 — phone par neeche scroll karte waqt robot chhup jaata hai (KPI ke number na dhake), upar scroll / ruke to wapas.
    try {
      let lastY = window.scrollY || 0, ticking = false, idleT = null;
      const onScroll = () => {
        if (ticking) return; ticking = true;
        requestAnimationFrame(() => {
          ticking = false;
          if (!document.documentElement.classList.contains('mobile-ui')) return;
          const y = window.scrollY || 0;
          if (y > lastY + 6 && y > 120) fab.classList.add('fab-hide'); else if (y < lastY - 6) fab.classList.remove('fab-hide');
          lastY = y;
          clearTimeout(idleT); idleT = setTimeout(() => fab.classList.remove('fab-hide'), 1600);
        });
      };
      window.addEventListener('scroll', onScroll, { passive: true });
    } catch { /* optional */ }

    const wrap = document.createElement('div');
    wrap.id = 'ask-panel';
    wrap.hidden = true;
    wrap.innerHTML = `
      <div class="ask-head"><span class="ask-avatar">${robotSvg('head-robot')}</span><div class="ask-title"><b>JARVIS Assistant</b><small>${STATE_TXT().idle}</small></div>
        <button class="ask-ico" data-act="lang" title="${lang === 'en' ? 'Switch to Hinglish' : 'Switch to English'}">${lang === 'en' ? 'हिं' : 'EN'}</button>
        <button class="ask-ico" data-act="voice" title="🎛 Voice Studio — default voices / meri awaaz">🎛️</button>
        <button class="ask-ico${convMode ? ' on' : ''}" data-act="conv" title="${convMode ? '🎧 Hands-free ON — it listens on its own after answering' : '🎧 Turn on hands-free mode (Alexa-style)'}">🎧</button>
        <button class="ask-ico" data-act="speak" title="Jawab bol kar sunao (on/off)">🔊</button>
        ${FF.auth && FF.auth.isAdmin && FF.auth.isAdmin() ? '<button class="ask-ico" data-act="mascot" title="🤖 Robot dost — abhi update dikhao (sirf admin)">🤖</button>' : ''}
        <button class="ask-ico" data-act="close" title="Close">✕</button></div>
      <div class="ask-log" aria-live="polite"></div>
      <div class="ask-chips">${(CHIP_Q[lang] || CHIP_Q.hi).map(([q, label]) => `<button data-q="${esc(q)}">${esc(label)}</button>`).join('')}</div>
      <form class="ask-form"><button type="button" class="ask-mic" title="${MIC_TITLE[lang]}">🎙️</button><button type="button" class="ask-dictate" title="${DICTATE_TITLE[lang]}">✍️</button><input class="ask-input" placeholder="${esc(PLACEHOLDER[lang])}" autocomplete="off"><button class="ask-send" type="submit">➤</button></form>
      <div class="ask-dictate-hint"></div>`;
    document.body.appendChild(wrap);
    panel = wrap;

    fab.addEventListener('click', () => {
      log = wrap.querySelector('.ask-log');
      wrap.hidden = !wrap.hidden;
      if (!wrap.hidden && !log.children.length) {
        const hero = document.createElement('div');
        hero.className = 'ask-hero';
        hero.innerHTML = robotSvg('hero-robot') + `<div><b>${T('Namaste! Main JARVIS hoon 👋', 'Hi! I am JARVIS 👋')}</b><small>${esc(HINT[lang])}</small></div>`;
        log.appendChild(hero);
        bubble(WELCOME[lang], 'bot');
      }
      if (!wrap.hidden) wrap.querySelector('.ask-input').focus();
    });
    wrap.querySelector('[data-act="close"]').addEventListener('click', () => { wrap.hidden = true; });
    wrap.querySelector('[data-act="lang"]').addEventListener('click', () => setLang(lang === 'en' ? 'hi' : 'en'));
    wrap.querySelector('[data-act="voice"]').addEventListener('click', () => openVoiceStudio());
    wrap.querySelector('[data-act="mascot"]')?.addEventListener('click', async () => {
      wrap.hidden = true;
      try { if (!FF.mascot && FF.lazy && FF.lazy.inject) await FF.lazy.inject('mascot'); } catch { /* optional */ }
      if (FF.mascot) FF.mascot.now();
    });
    wrap.querySelector('[data-act="speak"]').addEventListener('click', (e) => {
      speakOn = !speakOn;
      e.currentTarget.textContent = speakOn ? '🔊' : '🔇';
      if (!speakOn && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    });
    wrap.querySelector('[data-act="conv"]').addEventListener('click', (e) => {
      convMode = !convMode; convTurns = 0;
      try { U.setVoicePrefs({ convMode }); } catch { /* optional */ }
      e.currentTarget.classList.toggle('on', convMode);
      e.currentTarget.title = convMode ? '🎧 Hands-free ON — it listens on its own after answering' : '🎧 Turn on hands-free mode (Alexa-style)';
      if (convMode) {
        stopWake(); // hands-free khud sun raha hai — wake word ki zaroorat nahi
        bubble(T('🎧 Hands-free mode ON — ab main har jawab ke baad khud sunta rahunga. Bas boliye! "Stop listening" bolo toh band.', '🎧 Hands-free mode ON — I will keep listening after every answer. Just speak! Say "stop listening" to stop.'), 'bot');
        scheduleListen();
      } else {
        try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch { /* optional */ }
        bubble(T('🎧 Hands-free mode OFF — answers only on tap/type.', '🎧 Hands-free mode OFF — I will answer only on tap/type.'), 'bot');
        wakeResumeSoon(1200);
      }
    });
    wrap.querySelector('.ask-mic').addEventListener('click', (e) => micListen(e.currentTarget));
    wrap.querySelector('.ask-dictate').addEventListener('click', (e) => dictate(e.currentTarget));
    wrap.querySelectorAll('.ask-chips button').forEach((b) => b.addEventListener('click', () => ask(b.dataset.q)));
    wrap.querySelector('.ask-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const inp = wrap.querySelector('.ask-input');
      const v = inp.value.trim();
      if (v) { ask(v); inp.value = ''; }
    });

    // Settings page se voice/language badle to panel turant sync ho jaye.
    window.addEventListener('ff-voice-prefs', (e) => {
      const next = e && e.detail && e.detail.lang === 'en' ? 'en' : 'hi';
      if (next !== lang) { lang = next; syncLangUI(); }
      if (e && e.detail && typeof e.detail.convMode === 'boolean' && e.detail.convMode !== convMode) {
        convMode = e.detail.convMode;
        const conv = panel.querySelector('[data-act="conv"]');
        if (conv) conv.classList.toggle('on', convMode);
        if (convMode) stopWake(); else wakeResumeSoon(1200);
      }
      syncWake(); // wake word on/off ya word badla → listener restart
    });

    // Popup stays closed on app startup. User can open it from the floating 🎙 button.
    // Do not auto-run login/restore greeting here; it previously forced the panel open on launch.
    // 👂 Wake word ("Hey JARVIS") — first user gesture ke baad sunna shuru.
    bindWakeGesture();
  }

  // Mount jab login ho jaye (sidebar user-chip aa jaye) — lightweight poll, ek hi baar.
  (function waitAuth() {
    if (typeof document === 'undefined') return; // node/test env — sirf engine expose karo
    if (FF.auth && FF.auth.user && document.body) { build(); return; }
    let tries = 0;
    const t = setInterval(() => {
      tries++;
      if (FF.auth && FF.auth.user && document.body && document.querySelector('.sidebar')) { clearInterval(t); build(); }
      else if (tries > 150) clearInterval(t); // ~2 min ke baad chhod do (login screen par mat dikhao)
    }, 800);
  })();

  FF.assistant = { ask, answer, getLang, setLang, speak, openVoiceStudio, startGreeting, greetingWord, greetingText, startWake, stopWake, wakeCfg, wakeSupported, get context() { return ctx; } };
})(window.FF);
