/* 🤖 v3.125.121 — JARVIS robot (assistant ka hi robot) site par
   Purana 🎙 FAB ki jagah yahi robot kone me rehta hai, beech-beech me idhar-udhar ghoomta/naachta hai,
   aur naya update ho to board leke batata hai (growth / de-growth agents & TLs, inactive, low cover,
   wapas aaye agents, girawat, scoreboard, naya data). Click → last 24h ki unique history; drag → jagah
   badlo. JARVIS se baat: history board → 🎙. Sound ON → bol kar. Settings per viewer (localStorage). */
(function (FF) {
  'use strict';
  if (!FF || typeof document === 'undefined' || FF.mascot) return;
  const U = FF.util || {};
  const esc = U.esc || ((s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
  const fmt = (n) => (U.fmt ? U.fmt(Math.round(Number(n) || 0)) : String(Math.round(Number(n) || 0)));
  const IMG_V = 2;
  // absolute URL — robot pop-out (Picture-in-Picture) window me bhi images sahi load hon
  const ASSET = (f) => { try { return new URL(`./${f}?v=${IMG_V}`, location.href).href; } catch { return `./${f}?v=${IMG_V}`; } };

  // ---------------------------------------------------------------- per-viewer settings
  const LS = 'ff_mascot_v1';
  const load = () => { try { return JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch { return {}; } };
  const cfg = Object.assign({ on: true, sound: false, everySec: 10, idx: 0, seen: {}, snoozeDay: '' }, load());
  // 🔋 v3.125.177 — "Hey JARVIS" sunna ab default BAND (mic hamesha on = battery). User khud ON kare tabhi.
  if (!cfg.wakeV2) { cfg.wake = false; cfg.wakeV2 = 1; try { localStorage.setItem('ffMascotWakeV2', '1'); } catch { /* ignore */ } }
  const save = () => { try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch { /* private mode */ } };
  // 🤖 v3.125.486 — robot ab default BAND (app me lag karta tha). Settings → ⚡ Speed & Robot se ON.
  if (cfg.offV486 !== 1) { cfg.on = false; cfg.offV486 = 1; save(); }
  // 🎅 v3.125.1009 — Santa's voice was asked for: sound goes on once; the 🔊 button on the board turns it off for good
  if (cfg.santaSnd !== 1 && /^12-2[0-6]$/.test(new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(5, 10))) { cfg.sound = true; cfg.santaSnd = 1; save(); }
  const today = () => new Date().toISOString().slice(0, 10);
  // v3.125.122: robot ki chaal user ne khud maangi hai (aur ⚙ me band ho sakti hai) — OS ka reduced-motion ise nahi rokta
  const reduced = () => false;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const rnd = (a, b) => a + Math.random() * (b - a);
  // pop-out window khuli ho to uske timer (site ka tab background me ho to Chrome uske timer dheeme kar deta hai)
  const tw = () => { try { return (pipWin && !pipWin.closed) ? pipWin : window; } catch { return window; } };
  const wait = (ms) => new Promise((r) => tw().setTimeout(r, ms));

  // ---------------------------------------------------------------- insights (data → board)
  // 🎯 TL ke neeche wale agents robot me nahi dikhte — sirf direct agents + TLs (agent row: direct=false aur TL naam 'Direct' nahi)
  const tlAgentRow = (x) => !!x && x.direct === false && !!String(x.tl || '').trim() && !/direct/i.test(String(x.tl));
  const sqRaw = (id, n) => { try { return FF.smartQ && FF.smartQ.answer ? FF.smartQ.answer(id, n) : null; } catch { return null; } };
  const sq = (id, n) => {
    try {
      if (!(FF.smartQ && FF.smartQ.answer)) return null;
      const big = n > 1000 ? n : 100000;
      const a = FF.smartQ.answer(id, big);
      if (!a || !Array.isArray(a.rows)) return a;
      const rows = a.rows.filter((x) => !tlAgentRow(x));
      return rows.length === a.rows.length && big === n ? a : { ...a, rows: rows.slice(0, n) };
    } catch { return null; }
  };
  // 🗣 bolne ke liye naam: 'RAHUL SHARMA' → 'Rahul Sharma' (caps ko voice A-B-C ki tarah padhti thi)
  // ⟪…⟫ = naam (bolte waqt Hinglish→Hindi shabd-badal naam par na lage: 'OLD AGENT' 'एजेंट' na bane)
  const nm = (s) => `⟪${String(s || '').toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase())}⟫`;
  const pct = (g) => (g == null ? '' : `${g > 0 ? '+' : ''}${fmt(g)}%`);

  const BUILDERS = [
    function highAgents() {
      const a = sq('high|all', 5); if (!a || !a.rows.length) return null;
      const r = a.rows[0];
      return {
        key: 'high', mood: 'happy', icon: '🚀', title: pick(['Rocket mode ON!', 'On fire! 🔥', 'Growth stars']),
        head: `${r.name} grew ${pct(r.growth)}`, view: 'bars',
        rows: a.rows.map((x) => ({ name: x.name, sub: `${x.ch}${x.tl ? ' · TL ' + x.tl : ''} · ${fmt(x.cur)} tags`, val: pct(x.growth), w: Math.max(0, Number(x.growth) || 0), tone: 'up' })),
        say: `शाबाश! ${nm(r.name)} ने पिछले महीने से ${fmt(r.growth)} प्रतिशत ज़्यादा ग्रोथ दी है।${a.rows[1] ? ` उसके बाद ${nm(a.rows[1].name)}, फिर ${a.rows[2] ? nm(a.rows[2].name) : ''}।` : ''}`,
        q: 'high|all'
      };
    },
    function degrowthAgents() {
      const a0 = sq('degrowth|all', 12); if (!a0) return null;
      const a = { ...a0, rows: a0.rows.filter((x) => Number(x.cur) > 0).slice(0, 5) }; // 0 wale "neend" me — -100% de-growth nahi
      if (!a.rows.length) return null;
      const r = a.rows[0];
      return {
        key: 'degrowth', mood: 'sad', icon: '📉', title: pick(['Needs attention', 'Drop alert', 'Keep an eye on these']),
        head: `${r.name} ${fmt(Math.abs(r.growth || 0))}% are below`, view: 'list',
        rows: a.rows.map((x) => ({ name: x.name, sub: `last ${fmt(x.last)} → now ${fmt(x.cur)}${x.tl ? ' · TL ' + x.tl : ''}`, val: pct(x.growth), tone: 'down' })),
        say: `${nm(r.name)} की इशुअंस पिछले महीने से ${fmt(Math.abs(r.growth || 0))} प्रतिशत कम चल रही है। एक कॉल कर लो।`,
        q: 'degrowth|all'
      };
    },
    function highTls() {
      const a = sq('highgrowthtl|all', 5); if (!a || !a.rows.length) return null;
      const r = a.rows[0];
      return {
        key: 'hightl', mood: 'happy', icon: '👑', title: pick(['TL champions', 'Team stars']),
        head: `TL ${r.name}'s team is up ${pct(r.growth)}`, view: 'bars',
        rows: a.rows.map((x) => ({ name: x.name, sub: `${fmt(x.agents)} agents · ${fmt(x.cur)} tags`, val: pct(x.growth), w: Math.max(0, Number(x.growth) || 0), tone: 'up' })),
        say: `टी एल ${nm(r.name)} की टीम इस महीने ${fmt(r.growth)} प्रतिशत ऊपर है। ज़बरदस्त!`,
        q: 'highgrowthtl|all'
      };
    },
    function degrowthTls() {
      const a = sq('degrowthtl|all', 5); if (!a || !a.rows.length) return null;
      const r = a.rows[0];
      return {
        key: 'degrowthtl', mood: 'sad', icon: '🧭', title: pick(['TL team is down', 'The team needs a boost']),
        head: `TL ${r.name}'s team is down ${fmt(Math.abs(r.growth || 0))}%`, view: 'list',
        rows: a.rows.map((x) => ({ name: x.name, sub: `${fmt(x.agents)} agents · last ${fmt(x.last)} → ${fmt(x.cur)}`, val: pct(x.growth), tone: 'down' })),
        say: `टी एल ${nm(r.name)} की टीम पिछले महीने से ${fmt(Math.abs(r.growth || 0))} प्रतिशत पीछे है।`,
        q: 'degrowthtl|all'
      };
    },
    function inactive() {
      const a = sq('inactive|all', 500); if (!a || !a.rows.length) return null;
      const n = a.rows.length;
      return {
        key: 'inactive', mood: 'sleepy', icon: '😴', title: pick(['Who is asleep?', 'Wake them up']),
        head: 'agents issued no tag this month', view: 'big', big: fmt(n),
        rows: a.rows.slice(0, 5).map((x) => ({ name: x.name, sub: `last month ${fmt(x.last)}${x.stock ? ' · stock ' + fmt(x.stock) : ''}`, val: '0', tone: 'down' })),
        say: `${n} एजेंट्स ने इस महीने अभी तक एक भी टैग इशू नहीं किया। इनको जगाओ!`,
        q: 'inactive|all'
      };
    },
    function newAgents() {
      const a = sq('newagents|all', 5); if (!a || !a.rows.length) return null;
      const r = a.rows[0];
      return {
        key: 'newagents', mood: 'happy', icon: '👋', title: pick(['Welcome back!', 'New players']),
        head: `${r.name} is back with ${fmt(r.cur)} tags`, view: 'list',
        rows: a.rows.map((x) => ({ name: x.name, sub: `last month 0 · ${x.ch}`, val: fmt(x.cur), tone: 'up' })),
        say: `${nm(r.name)} पिछले महीने ज़ीरो थे, इस महीने ${fmt(r.cur)} टैग्स कर चुके हैं। वेलकम बैक!`,
        q: 'newagents|all'
      };
    },
    function drop() {
      const a = sq('biggestdrop|all', 5); if (!a || !a.rows.length) return null;
      const r = a.rows[0];
      return {
        key: 'drop', mood: 'alert', icon: '🧯', title: pick(['Biggest drop', 'The fire is dying down here']),
        head: `${r.name}: ${fmt(r.last)} → ${fmt(r.cur)}`, view: 'list',
        rows: a.rows.map((x) => ({ name: x.name, sub: `last ${fmt(x.last)} → now ${fmt(x.cur)}`, val: `−${fmt(x.drop)}`, tone: 'down' })),
        say: `${nm(r.name)} पिछले महीने ${fmt(r.last)} पर थे, अभी तक सिर्फ़ ${fmt(r.cur)}।`,
        q: 'biggestdrop|all'
      };
    },
    function scoreboard() {
      const a = sq('summary|all'); if (!a || !a.rows.length) return null;
      const t = a.rows[0]; if (!t || !(t.cur || t.last)) return null;
      const d = new Date(), day = d.getDate(), days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      const pace = day > 1 ? Math.round((t.cur / (day - 1 || 1)) * days) : 0;
      const prog = t.last ? Math.min(100, Math.round((t.cur / t.last) * 100)) : 100;
      return {
        key: 'summary', mood: pace >= t.last ? 'happy' : 'info', icon: '📊', title: pick(['Month scoreboard', 'Tally so far']),
        head: `${prog}% of last month's ${fmt(t.last)}`, view: 'big', big: fmt(t.cur), prog,
        rows: [{ name: 'VC4', val: fmt(t.vc4) }, { name: 'VC20', val: fmt(t.vc20) }, { name: 'VC5+', val: fmt(t.vc5) }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
        foot: pace ? `At this speed, month forecast ≈ ${fmt(pace)} ${pace >= t.last ? '🎯' : ''}` : '',
        say: `इस महीने अभी तक ${fmt(t.cur)} टैग्स, पिछले महीने का ${prog} प्रतिशत।${pace ? ` इसी स्पीड से लगभग ${fmt(pace)} तक जाएँगे।` : ''}`,
        q: 'summary|all'
      };
    }
  ];

  // ---------------------------------------------------------------- 📊 v3.125.125: issuance + stock + dispatch + KYC — sab kuch
  // ek generic builder: smartQ ka koi bhi sawaal → 5 naam ka board + Hindi awaaz
  const chTag = (x) => (x.ch ? String(x.ch).toUpperCase() : '');
  function mk(id, o) {
    return function () {
      const a = sq(id, 5); if (!a || !a.rows.length) return null;
      const r = a.rows[0];
      return {
        key: o.key, mood: o.mood || 'happy', icon: o.icon, title: pick(o.titles), head: o.head(r, a), view: o.bars ? 'bars' : 'list',
        rows: a.rows.map((x) => ({ name: x.name, sub: o.sub(x), val: o.val(x), w: o.bars ? Math.max(0, Number(o.w ? o.w(x) : 0) || 0) : 0, tone: o.tone || 'up' })),
        say: o.say(r, a), q: id
      };
    };
  }
  const tlS = (x) => `${chTag(x)}${x.tl ? ' · TL ' + x.tl : ''}`;
  BUILDERS.push(
    mk('top|all', { key: 'top', icon: '🏆', titles: ['Issuance leaders', 'Top 5 agents'], bars: true, w: (x) => x.cur,
      head: (r) => `${r.name} leads with ${fmt(r.cur)} tags`, sub: (x) => `${tlS(x)} · last ${fmt(x.last)}`, val: (x) => fmt(x.cur),
      say: (r, a) => `इस महीने सबसे ज़्यादा इशुअंस ${nm(r.name)} की है, ${fmt(r.cur)} टैग्स। दूसरे नंबर पर ${nm((a.rows[1] || {}).name)}।` }),
    mk('vc4|all', { key: 'vc4', icon: '🚗', titles: ['VC4 leaders', 'Car tag champions'], bars: true, w: (x) => x.vc4,
      head: (r) => `${r.name} — ${fmt(r.vc4)} VC4`, sub: tlS, val: (x) => fmt(x.vc4),
      say: (r) => `वी सी 4 में सबसे आगे ${nm(r.name)}, ${fmt(r.vc4)} टैग्स।` }),
    mk('vc20|all', { key: 'vc20', icon: '🚐', titles: ['VC20 champions', 'VC20 leaders'], bars: true, w: (x) => x.vc20,
      head: (r) => `${r.name} — ${fmt(r.vc20)} VC20`, sub: tlS, val: (x) => fmt(x.vc20),
      say: (r) => `वी सी 20 में ${nm(r.name)} सबसे आगे, ${fmt(r.vc20)} टैग्स।` }),
    mk('vc5|all', { key: 'vc5', icon: '🚛', titles: ['VC5+ commercial stars', 'Big vehicle leaders'], bars: true, w: (x) => x.vc5,
      head: (r) => `${r.name} — ${fmt(r.vc5)} VC5+`, sub: tlS, val: (x) => fmt(x.vc5),
      say: (r) => `कमर्शियल वी सी 5 प्लस में ${nm(r.name)} सबसे आगे, ${fmt(r.vc5)} टैग्स।` }),
    mk('stockhigh|all', { key: 'stockhigh', mood: 'info', icon: '📦', titles: ['Most stock', 'Warehouse full'], bars: true, w: (x) => x.stock, tone: 'chip',
      head: (r) => `${r.name} with ${fmt(r.stock)} tag stock`, sub: (x) => `${tlS(x)} · this month ${fmt(x.cur)}`, val: (x) => fmt(x.stock),
      say: (r) => `सबसे ज़्यादा स्टॉक ${nm(r.name)} के पास है, ${fmt(r.stock)} टैग्स।` }),
    mk('deadstock|all', { key: 'deadstock', mood: 'sleepy', icon: '🪦', titles: ['Stock is available, issuance is zero', 'Sleeping stock'], tone: 'warn',
      head: (r) => `${r.name}: ${fmt(r.stock)} stock, 0 this month`, sub: (x) => `${tlS(x)} · last ${fmt(x.last)}`, val: (x) => fmt(x.stock),
      say: (r) => `${nm(r.name)} के पास ${fmt(r.stock)} टैग्स का स्टॉक पड़ा है, पर इस महीने एक भी इशू नहीं हुआ।` }),
    mk('dispatch|all', { key: 'dispatchneed', mood: 'alert', icon: '🚚', titles: ['Needs dispatch', 'Send tags to these'], tone: 'warn',
      head: (r) => `${r.name} needs ~${fmt(r.need)} tags`, sub: (x) => `stock ${fmt(x.stock)} · this month ${fmt(x.cur)}`, val: (x) => fmt(x.need),
      say: (r) => `${nm(r.name)} को लगभग ${fmt(r.need)} टैग्स भेजने चाहिए।` }),
    mk('runrate|all', { key: 'runrate', icon: '⚡', titles: ['Fastest run-rate', 'Run-rate leaders'], bars: true, w: (x) => x.rate,
      head: (r) => `${r.name} — daily ~${fmt(r.rate)} tags`, sub: tlS, val: (x) => `${fmt(x.rate)}/day`,
      say: (r) => `सबसे तेज़ रन रेट ${nm(r.name)} का है, रोज़ लगभग ${fmt(r.rate)} टैग्स।` }),
    mk('toptl|all', { key: 'toptl', icon: '🥇', titles: ['Top TL teams', 'TL leaderboard'], bars: true, w: (x) => x.cur,
      head: (r) => `TL ${r.name} — ${fmt(r.cur)} tags`, sub: (x) => `${fmt(x.agents)} agents · last ${fmt(x.last)}`, val: (x) => fmt(x.cur),
      say: (r) => `टी एल में सबसे आगे ${nm(r.name)} की टीम, ${fmt(r.cur)} टैग्स।` }),
    mk('stocktl|all', { key: 'stocktl', mood: 'info', icon: '🏬', titles: ['TL stock', 'How much stock each TL has'], bars: true, w: (x) => x.stock, tone: 'chip',
      head: (r) => `TL ${r.name}'s team with ${fmt(r.stock)} stock`, sub: (x) => `${fmt(x.agents)} agents · this month ${fmt(x.cur)}`, val: (x) => fmt(x.stock),
      say: (r) => `सबसे ज़्यादा स्टॉक टी एल ${nm(r.name)} की टीम के पास, ${fmt(r.stock)} टैग्स।` }),
    mk('dispatchtl|all', { key: 'dispatchtl', mood: 'alert', icon: '📮', titles: ['Dispatch to TLs', 'The team needs stock'], tone: 'warn',
      head: (r) => `TL ${r.name}'s team needs ~${fmt(r.need)} tags`, sub: (x) => `stock ${fmt(x.stock)} · this month ${fmt(x.cur)}`, val: (x) => fmt(x.need),
      say: (r) => `टी एल ${nm(r.name)} की टीम को लगभग ${fmt(r.need)} टैग्स चाहिए।` }),
    mk('inactagentstl|all', { key: 'inacttl', mood: 'sleepy', icon: '💤', titles: ['Inactive agents by TL', 'Quiet teams'], tone: 'down',
      head: (r) => `TL ${r.name}: ${fmt(r.inact)} agents inactive`, sub: (x) => `${fmt(x.active)} active / ${fmt(x.agents)}`, val: (x) => fmt(x.inact),
      say: (r) => `टी एल ${nm(r.name)} के ${fmt(r.inact)} एजेंट्स इस महीने इनएक्टिव हैं।` }),
    mk('vc4tl|all', { key: 'vc4tl', icon: '🚙', titles: ['VC4 TL champions'], bars: true, w: (x) => x.vc4,
      head: (r) => `TL ${r.name} — ${fmt(r.vc4)} VC4`, sub: (x) => `${fmt(x.agents)} agents`, val: (x) => fmt(x.vc4),
      say: (r) => `वी सी 4 में टी एल ${nm(r.name)} की टीम सबसे आगे, ${fmt(r.vc4)}।` }),
    function lowIssue() { // stock hai par issuance bahut kam
      const a = sq('lowissue|all', 5); if (!a || !a.rows.length) return null;
      const rows = a.rows;
      if (!rows.length) return null;
      const r = rows[0];
      return { key: 'lowissue', mood: 'sad', icon: '🐢', title: pick(['Low issuance', 'Stock is available, speed is low']), head: `${r.name}: stock ${fmt(r.stock)}, issued only ${fmt(r.cur)}`, view: 'list',
        rows: rows.map((x) => ({ name: x.name, sub: `stock ${fmt(x.stock)} · ${tlS(x)}`, val: fmt(x.cur), tone: 'down' })),
        say: `${nm(r.name)} के पास ${fmt(r.stock)} टैग्स का स्टॉक है, पर इस महीने सिर्फ़ ${fmt(r.cur)} इशू हुए।`, q: 'lowissue|all' };
    },
    function siteTotal() { // poori site ka hisaab
      const t = sq('summary|all'), act = sq('top|all', 100000), st = sq('stockhigh|all', 100000), ina = sq('inactive|all', 100000), dn = sq('dispatch|all', 100000);
      if (!t || !t.rows.length) return null;
      const s0 = t.rows[0], stock = st ? st.rows.reduce((m, x) => m + (Number(x.stock) || 0), 0) : 0, need = dn ? dn.rows.reduce((m, x) => m + (Number(x.need) || 0), 0) : 0;
      const nAct = act ? act.rows.length : 0, nIna = ina ? ina.rows.length : 0;
      return { key: 'sitetotal', mood: 'excited', icon: '🧾', title: 'Whole site total', head: `issuance this month so far · last month ${fmt(s0.last)}`, view: 'big', big: fmt(s0.cur),
        rows: [{ name: '📦 Stock', val: fmt(stock) }, { name: '🟢 Active', val: fmt(nAct) }, { name: '😴 Inactive', val: fmt(nIna) }, { name: '🚚 Dispatch need', val: fmt(need) }, { name: 'VC4', val: fmt(s0.vc4) }, { name: 'VC20', val: fmt(s0.vc20) }, { name: 'VC5+', val: fmt(s0.vc5) }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
        say: `पूरी साइट का हिसाब: इस महीने अभी तक ${fmt(s0.cur)} टैग्स। स्टॉक ${fmt(stock)}। ${fmt(nAct)} एजेंट्स एक्टिव, ${fmt(nIna)} इनएक्टिव।`, q: 'summary|all' };
    },
    function kycLow() { // issuance zyada, KYC ratio kam
      if (!kycCache.rows || !kycCache.rows.length) return null;
      const rows = kycCache.rows.slice(0, 5), r = rows[0];
      return { key: 'kyclow', mood: 'alert', icon: '🪪', title: pick(['High issuance, low KYC', 'Check the KYC']), head: `${r.name}: ${fmt(r.n)} tags, full KYC only ${r.pct}%`, view: 'list',
        rows: rows.map((x) => ({ name: x.name, sub: `${x.ch.toUpperCase()} · ${fmt(x.full)}/${fmt(x.n)} full KYC`, val: `${x.pct}%`, tone: 'down' })),
        say: `${nm(r.name)} ने इस महीने ${fmt(r.n)} टैग्स किए, पर फ़ुल के वाई सी सिर्फ़ ${r.pct} प्रतिशत है।`, q: '' };
    },
    function lastDispatch() { // 🚚 tag dispatch (ledger) — aakhri din
      const d = dispCache.data; if (!d || !d.latest) return null;
      const dt = new Date(`${d.latest}T00:00:00`), lbl = dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
      const cls = Object.entries(d.latestCls || {}).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c, n]) => ({ name: c, val: fmt(n), sub: '', tone: 'chip' }));
      return { key: `dispatch:${d.latest}`, mood: 'excited', icon: '🚚', title: `Tag dispatch · ${lbl}`, head: `Sent to ${d.agentCount} agents · FF ${fmt(d.latestFf)} · GV ${fmt(d.latestGv)}`, view: 'big', big: fmt(d.latestTotal),
        rows: cls.concat((d.agents || []).slice(0, 5).map((x) => ({ name: `${x.name}`, val: fmt(x.qty), sub: '', tone: 'up' }))),
        foot: (d.days || []).slice(1, 4).map((x) => `${new Date(`${x.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}: ${fmt(x.total)}`).join(' · '),
        say: `${lbl} को ${fmt(d.latestTotal)} टैग्स डिस्पैच हुए, ${d.agentCount} एजेंट्स को। सबसे ज़्यादा ${nm(((d.agents || [])[0] || {}).name)} को।`, q: '' };
    }
  );
  // ---------------------------------------------------------------- 📈 v3.125.130: months ka run-rate, andaaza, best din, champions (FF + GV)
  const MSHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let msCache = { at: 0, v: null };
  function monthStats() {
    let hAt = 0; try { const h = FF.pages && FF.pages.home && FF.pages.home.monthRows && FF.pages.home.monthRows(); hAt = (h && h.at) || 0; } catch { hAt = 0; }
    if (msCache.v && Date.now() - msCache.at < 5 * 60e3 && hAt <= msCache.at) return msCache.v; // Home naya bana → turant naya total
    if (!U.reportYm) return null;
    const cur = U.reportYm(), prev = U.prevMonthKey ? U.prevMonthKey(cur) : '';
    // 🔢 v3.125.153: total wahi jo Home "MTD total" dikhata hai — Home ki rows (FF + GV + aaj ka GV live).
    // Home abhi tak nahi bana to wahi store 'daily' (dono channel). GV agents ke naam ke liye GV issuance rows.
    let all = [], hCtx = null;
    try { const h = FF.pages && FF.pages.home && FF.pages.home.monthRows && FF.pages.home.monthRows(); if (h && h.rows && h.rows.length) { all = h.rows; hCtx = h.ctx || null; } } catch { all = []; }
    if (!all.length) try { all = (FF.store && FF.store.get && FF.store.get('daily')) || []; } catch { all = []; }
    const ff = all.filter((r) => r.channel !== 'GV Partner');
    let gv = all.filter((r) => r.channel === 'GV Partner');
    let gvNames = [];
    try { gvNames = (FF.gv && FF.gv.issuanceRows ? FF.gv.issuanceRows() : []) || []; } catch { gvNames = []; }
    if (!gv.length && gvNames.length) { gv = gvNames; gvNames = []; } // store me GV nahi (sirf GV user) → GV rows hi
    if (!ff.length && !gv.length) return null;
    // 📅 Home jaisa: total = abhi tak (GV ka aaj ka live bhi), lekin run-rate / andaaza / din-wise = kal tak (report-cutoff). Home ka observedDay.
    const dim0 = U.daysInMonth ? U.daysInMonth(cur) : 30;
    const rd = Math.max(1, Math.min(dim0, Number(hCtx && hCtx.observedDay) || (new Date().getDate() - 1) || 1));
    const blank = () => ({ total: 0, vc4: 0, vc20: 0, vc5: 0, rep: 0, days: new Map(), agents: new Map(), prevTotal: 0, prevSame: 0, lastDay: 0, rd, r: { total: 0, vc4: 0, vc20: 0, vc5: 0 }, todayGv: 0 });
    const out = { ff: blank(), gv: blank(), all: blank(), cur, prev };
    const add = (ch, r) => {
      const q = Number(r.n) || 0; if (!q) return;
      const cls = r.group === 'VC4' ? 'vc4' : r.group === 'VC20' ? 'vc20' : 'vc5';
      for (const o of [out[ch], out.all]) {
        if (r.ym === cur) {
          o.total += q; o[cls] += q;
          if (String(r.type || '').toUpperCase() === 'REPLACEMENT') o.rep += q;
          if (r.day <= rd) { const d = o.days.get(r.day) || { total: 0, vc4: 0, vc20: 0, vc5: 0 }; d.total += q; d[cls] += q; o.days.set(r.day, d); }
          if (r.day <= rd) { o.r.total += q; o.r[cls] += q; if (r.day > o.lastDay) o.lastDay = r.day; } else o.todayGv += q;
          const name = r.agentName || r.agentId || '?', a = o.agents.get(`${ch}|${name}`) || { name, ch, total: 0, vc4: 0, vc20: 0, vc5: 0, rep: 0 };
          a.total += q; a[cls] += q; if (String(r.type || '').toUpperCase() === 'REPLACEMENT') a.rep += q; o.agents.set(`${ch}|${name}`, a);
        } else if (r.ym === prev) { o.prevTotal += q; o.__prevDays = o.__prevDays || []; o.__prevDays.push([r.day, q]); }
      }
    };
    ff.forEach((r) => add('ff', r)); gv.forEach((r) => add('gv', r));
    // GV ke agent naam: EIR GV rows aksar bina naam ke — champions/agents GV issuance rows se (total nahi chhedte)
    if (gvNames.length) {
      const named = new Map();
      gvNames.forEach((r) => { if (r.ym !== cur || !(Number(r.n) > 0)) return; const name = r.agentName || r.agentId; if (!name) return; const cls = r.group === 'VC4' ? 'vc4' : r.group === 'VC20' ? 'vc20' : 'vc5'; const a = named.get(`gv|${name}`) || { name, ch: 'gv', total: 0, vc4: 0, vc20: 0, vc5: 0, rep: 0 }; const q = Number(r.n) || 0; a.total += q; a[cls] += q; if (String(r.type || '').toUpperCase() === 'REPLACEMENT') a.rep += q; named.set(`gv|${name}`, a); });
      if (named.size) {
        for (const o of [out.gv, out.all]) { [...o.agents.keys()].filter((k) => k.startsWith('gv|')).forEach((k) => o.agents.delete(k)); named.forEach((v, k) => o.agents.set(k, { ...v })); }
      }
    }
    const dim = U.daysInMonth ? U.daysInMonth(cur) : 30;
    for (const k of ['ff', 'gv', 'all']) {
      const o = out[k], days = rd;
      o.prevSame = (o.__prevDays || []).filter(([d]) => d <= rd).reduce((m, [, q]) => m + q, 0);
      o.rate = { total: o.r.total / days, vc4: o.r.vc4 / days, vc20: o.r.vc20 / days, vc5: o.r.vc5 / days };
      o.exp = { total: Math.round(o.rate.total * dim), vc4: Math.round(o.rate.vc4 * dim), vc20: Math.round(o.rate.vc20 * dim), vc5: Math.round(o.rate.vc5 * dim) };
      o.dim = dim;
    }
    msCache = { at: Date.now(), v: out };
    return out;
  }
  const dLabel = (ym, d) => `${d} ${MSHORT[Number(String(ym).slice(5, 7)) - 1] || ''}`;
  const r1 = (x) => (x >= 10 ? fmt(x) : (Math.round(x * 10) / 10).toString());
  const chName = (k) => (k === 'ff' ? 'First Forward' : 'GV Partner');
  const chSay = (k) => (k === 'ff' ? 'फ़र्स्ट फ़ॉरवर्ड' : 'जी वी पार्टनर');
  BUILDERS.push(
    function runRateNow() {
      const m = monthStats(); if (!m || !m.all.total) return null;
      const a = m.all;
      return { key: 'rr', mood: 'info', icon: '⚡', title: 'Current run-rate', view: 'big', big: `${r1(a.rate.total)}/day`, head: `${fmt(a.r.total)} tags in ${a.rd} days up to yesterday`,
        rows: [{ name: 'VC4', val: `${r1(a.rate.vc4)}/day` }, { name: 'VC20', val: `${r1(a.rate.vc20)}/day` }, { name: 'VC5+', val: `${r1(a.rate.vc5)}/day` }, { name: 'First Forward', val: `${r1(m.ff.rate.total)}/day` }, { name: 'GV Partner', val: `${r1(m.gv.rate.total)}/day` }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
        foot: `At this speed, month forecast ≈ ${fmt(a.exp.total)}`,
        say: `अभी हमारा रन रेट रोज़ लगभग ${fmt(a.rate.total)} टैग्स का है। इसमें वी सी 4 रोज़ ${r1(a.rate.vc4)}, वी सी 20 रोज़ ${r1(a.rate.vc20)}, और वी सी 5 प्लस रोज़ ${r1(a.rate.vc5)}। फ़र्स्ट फ़ॉरवर्ड रोज़ ${fmt(m.ff.rate.total)} और जी वी पार्टनर रोज़ ${fmt(m.gv.rate.total)} कर रहे हैं।`, q: 'runrate|all' };
    },
    function expected() {
      const m = monthStats(); if (!m || !m.all.total) return null;
      const a = m.all, g = a.prevTotal ? Math.round(((a.exp.total - a.prevTotal) / a.prevTotal) * 100) : null;
      const sp = a.prevSame ? Math.round(((a.r.total - a.prevSame) / a.prevSame) * 100) : null;
      return { key: 'exp', mood: g != null && g < 0 ? 'alert' : 'excited', icon: '🎯', title: 'This month forecast', view: 'big', big: fmt(a.exp.total), head: `last month ${fmt(a.prevTotal)}${g != null ? ` · ${pct(g)}` : ''}`,
        rows: [{ name: 'VC4', val: fmt(a.exp.vc4) }, { name: 'VC20', val: fmt(a.exp.vc20) }, { name: 'VC5+', val: fmt(a.exp.vc5) }, { name: 'First Forward', val: fmt(m.ff.exp.total) }, { name: 'GV Partner', val: fmt(m.gv.exp.total) }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
        prog: a.exp.total ? Math.min(100, Math.round((a.total / a.exp.total) * 100)) : 0,
        foot: sp != null ? `By day ${a.rd} last month it was ${fmt(a.prevSame)}, so far ${fmt(a.r.total)} (${pct(sp)})` : '',
        say: `इसी स्पीड से चले तो इस महीने लगभग ${fmt(a.exp.total)} टैग्स होंगे${g != null ? `, जो पिछले महीने से ${Math.abs(g)} प्रतिशत ${g >= 0 ? 'ज़्यादा' : 'कम'} है` : ''}। वी सी 4 लगभग ${fmt(a.exp.vc4)}, वी सी 20 लगभग ${fmt(a.exp.vc20)}, और वी सी 5 प्लस लगभग ${fmt(a.exp.vc5)}।${sp != null ? ` पिछले महीने इसी दिन तक ${fmt(a.prevSame)} थे, अभी ${fmt(a.total)} हैं।` : ''}`, q: 'summary|all' };
    },
    function bestDays() {
      const m = monthStats(); if (!m || !m.all.days.size) return null;
      const top = [...m.all.days.entries()].sort((x, y) => y[1].total - x[1].total).slice(0, 5);
      const [d0, v0] = top[0];
      return { key: 'bestday', mood: 'happy', icon: '📅', title: 'Best days this month', head: `Most on ${dLabel(m.cur, d0)}: ${fmt(v0.total)} tags`, view: 'bars',
        rows: top.map(([d, v]) => ({ name: dLabel(m.cur, d), sub: `VC4 ${fmt(v.vc4)} · VC20 ${fmt(v.vc20)} · VC5+ ${fmt(v.vc5)}`, val: fmt(v.total), w: v.total, tone: 'up' })),
        say: `इस महीने सबसे ज़्यादा इशुअंस ${d0} ${MON_HI[Number(m.cur.slice(5, 7)) - 1]} को हुई, पूरे ${fmt(v0.total)} टैग्स।${top[1] ? ` दूसरे नंबर पर ${top[1][0]} तारीख़, ${fmt(top[1][1].total)} टैग्स।` : ''}`, q: '' };
    },
    function lastDayIssue() {
      const m = monthStats(); if (!m || !m.all.lastDay) return null;
      const d = m.all.lastDay, v = m.all.days.get(d) || { total: 0, vc4: 0, vc20: 0, vc5: 0 };
      const ff = (m.ff.days.get(d) || { total: 0 }).total, gv = (m.gv.days.get(d) || { total: 0 }).total;
      const ist = istNow(), mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
      const partial = `${m.cur}-${String(d).padStart(2, '0')}` === istToday() && mins < 20 * 60;   // ⚖️ v3.125.898 — today so far vs usual pace by now
      const base = partial ? ((m.gv.rate && m.gv.rate.total) || 0) : m.all.rate.total, val = partial ? gv : v.total;   // today: GV only (FF comes a day late)
      const avg = base * (partial ? Math.min(1, Math.max(0.1, (mins - 540) / 660)) : 1), diff = avg ? Math.round(((val - avg) / avg) * 100) : 0;
      return { key: `lastday:${d}:${v.total}`, mood: diff >= 0 ? 'happy' : 'sad', icon: '🗓', title: `${dLabel(m.cur, d)} issuance`, view: 'big', big: fmt(v.total), head: `${pct(diff)} vs ${partial ? 'usual GV pace by now' : 'average'} · FF ${fmt(ff)} · GV ${fmt(gv)}`,
        rows: [{ name: 'VC4', val: fmt(v.vc4) }, { name: 'VC20', val: fmt(v.vc20) }, { name: 'VC5+', val: fmt(v.vc5) }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
        say: `${d} ${MON_HI[Number(m.cur.slice(5, 7)) - 1]} को कुल ${fmt(v.total)} टैग्स इशू हुए — फ़र्स्ट फ़ॉरवर्ड ${fmt(ff)} और जी वी ${fmt(gv)}। ये रोज़ के एवरेज से ${Math.abs(diff)} प्रतिशत ${diff >= 0 ? 'ज़्यादा' : 'कम'} है।`, q: '' };
    },
    ...['ff', 'gv'].map((ch) => function champions() {
      const m = monthStats(); if (!m || !m[ch].agents.size) return null;
      const ag = [...m[ch].agents.values()];
      const best = (k) => ag.slice().sort((x, y) => y[k] - x[k])[0];
      const t = best('total'), a4 = best('vc4'), a20 = best('vc20'), a5 = best('vc5'), rp = best('rep');
      const rows = [
        { name: `🏆 ${t.name}`, sub: 'Highest total', val: fmt(t.total), n: t.total },
        { name: `🚗 ${a4.name}`, sub: 'VC4 king', val: fmt(a4.vc4), n: a4.vc4 },
        { name: `🚐 ${a20.name}`, sub: 'VC20 king', val: fmt(a20.vc20), n: a20.vc20 },
        { name: `🚛 ${a5.name}`, sub: 'VC5+ king', val: fmt(a5.vc5), n: a5.vc5 }
      ].filter((x) => x.n > 0);
      const parts = [a4.vc4 ? `वी सी 4 में ${nm(a4.name)}` : '', a20.vc20 ? `वी सी 20 में ${nm(a20.name)}` : '', a5.vc5 ? `वी सी 5 प्लस में ${nm(a5.name)}` : ''].filter(Boolean);
      if (rp && rp.rep) rows.push({ name: `🔁 ${rp.name}`, sub: 'Most replacements', val: fmt(rp.rep) });
      return { key: `champ:${ch}`, mood: 'excited', icon: ch === 'ff' ? '🥇' : '🏅', title: `${chName(ch)} champions`, head: `This month ${fmt(m[ch].total)} tags · ${m[ch].agents.size} agents`, view: 'list',
        rows: rows.map((x) => ({ ...x, tone: 'up' })),
        say: `${chSay(ch)} के चैंपियंस! सबसे ज़्यादा टैग्स ${nm(t.name)} के, ${fmt(t.total)}।${parts.length ? ` ${parts.join(', ')} सबसे आगे हैं।` : ''}`, q: 'top|all' };
    }),
    function ffVsGv() {
      const m = monthStats(); if (!m || !m.all.total) return null;
      const share = Math.round((m.ff.total / m.all.total) * 100);
      const lead = m.ff.total >= m.gv.total ? 'ff' : 'gv';
      return { key: 'ffvsgv', mood: 'excited', icon: '⚔️', title: 'First Forward vs GV Partner', head: `${chName(lead)} ahead · FF ${share}% / GV ${100 - share}%`, view: 'list',
        rows: [['Total', 'total'], ['VC4', 'vc4'], ['VC20', 'vc20'], ['VC5+', 'vc5']].map(([n, k]) => ({ name: n, sub: `FF ${fmt(m.ff[k])}  vs  GV ${fmt(m.gv[k])}`, val: m.ff[k] >= m.gv[k] ? 'FF 🏆' : 'GV 🏆', tone: 'chip' }))
          .concat([{ name: 'Run-rate', sub: `FF ${r1(m.ff.rate.total)}/day vs GV ${r1(m.gv.rate.total)}/day`, val: m.ff.rate.total >= m.gv.rate.total ? 'FF 🏆' : 'GV 🏆', tone: 'chip' }]),
        say: `मुक़ाबला! इस महीने फ़र्स्ट फ़ॉरवर्ड के ${fmt(m.ff.total)} टैग्स और जी वी पार्टनर के ${fmt(m.gv.total)}। अभी ${chSay(lead)} आगे है।`, q: '' };
    },
    function topTodayAgents() {
      const m = monthStats(); if (!m || !m.all.lastDay) return null;
      // aakhri din ke top agents — daily rows se dobara (day-level agent map nahi rakha)
      const d = m.all.lastDay, map = new Map();
      const scan = (rows, ch) => rows.forEach((r) => { if (r.ym === m.cur && r.day === d) { const k = `${ch}|${r.agentName || r.agentId}`; const o = map.get(k) || { name: r.agentName || r.agentId, ch, n: 0 }; o.n += Number(r.n) || 0; map.set(k, o); } });
      try { let ff = FF.store.get('daily') || []; if (FF.filters && FF.filters.dropLaggedFf) ff = FF.filters.dropLaggedFf(ff); scan(ff.filter((r) => r.channel !== 'GV Partner'), 'ff'); } catch { /* ignore */ }
      try { scan(FF.gv.issuanceRows() || [], 'gv'); } catch { /* ignore */ }
      const top = [...map.values()].sort((a, b) => b.n - a.n).slice(0, 5); if (!top.length) return null;
      return { key: `daystar:${d}:${top[0].name}`, mood: 'happy', icon: '🌟', title: `Star agents on ${dLabel(m.cur, d)}`, head: `${top[0].name} issued ${fmt(top[0].n)} tags that day`, view: 'bars',
        rows: top.map((x) => ({ name: x.name, sub: x.ch === 'ff' ? 'First Forward' : 'GV Partner', val: fmt(x.n), w: x.n, tone: 'up' })),
        say: `${d} ${MON_HI[Number(m.cur.slice(5, 7)) - 1]} के स्टार एजेंट ${nm(top[0].name)} रहे, ${fmt(top[0].n)} टैग्स के साथ।${top[1] ? ` उनके बाद ${nm(top[1].name)}।` : ''}`, q: '' };
    }
  );

  // ---------------------------------------------------------------- 🆕 v3.125.131: record, pehla tag, stock khatam kab, dispatch ka asar, KYC sudhra/bigda, replacement, quiz, shabaashi
  const NK = (x) => String(x || '').trim().toUpperCase();
  const isoOf = (ym, d) => `${ym}-${String(d).padStart(2, '0')}`;
  const dLbl = (iso) => { const [, mo, d] = String(iso).split('-'); return `${Number(d)} ${MSHORT[Number(mo) - 1] || ''}`; };
  const dSay = (iso) => { const [, mo, d] = String(iso).split('-'); return `${Number(d)} ${MON_HI[Number(mo) - 1] || ''}`; };
  let serCache = { at: 0, v: null };
  function series() { // agent → { din → tags } (FF + GV, saare months jo load hain)
    if (serCache.v && Date.now() - serCache.at < 5 * 60e3) return serCache.v;
    const ag = new Map(), site = new Map(), gvSite = new Map();
    const scan = (rows, ch) => rows.forEach((r) => {
      if (!r.ym || !r.day) return;
      const iso = isoOf(r.ym, r.day), q = Number(r.n) || 0; if (!q) return;
      const name = r.agentName || r.agentId; if (!name) return;
      const k = `${ch}|${NK(name)}`;
      let o = ag.get(k); if (!o) { o = { name, ch, days: new Map(), rep: 0 }; ag.set(k, o); }
      o.days.set(iso, (o.days.get(iso) || 0) + q);
      site.set(iso, (site.get(iso) || 0) + q);
      if (ch === 'gv') gvSite.set(iso, (gvSite.get(iso) || 0) + q);
    });
    try { let ff = FF.store.get('daily') || []; if (FF.filters && FF.filters.dropLaggedFf) ff = FF.filters.dropLaggedFf(ff); scan(ff.filter((r) => r.channel !== 'GV Partner'), 'ff'); } catch { /* ignore */ }
    try { scan(FF.gv.issuanceRows() || [], 'gv'); } catch { /* ignore */ }
    if (!ag.size) return null;
    const last = [...site.keys()].sort().pop();
    serCache = { at: Date.now(), v: { ag, site, gvSite, last } };
    return serCache.v;
  }
  const stockOpt = () => { const c = FF.config || {}, t = c.thresholds || {}, f = c.features || {}; return { days: Number(f.suggestDays) || 15, red: Number(t.coverRed) || 7, orange: Number(t.coverOrange) || 15 }; };
  /** Direct agents one by one, TL teams as a whole (an agent under a TL is never named). ch: '' | 'FF' | 'GV' */
  function stockPlan(ch) {
    if (!FF.robotStock) return null;
    const rows = allAgentRows().filter((r) => !ch || r.ch === ch); if (!rows.length) return null;
    const teams = new Map(), list = [];
    rows.forEach((r) => {
      if (!tlAgentRow(r)) { list.push(r); return; }
      const k = `${r.ch}|${NK(r.tl)}`, o = teams.get(k) || { ch: r.ch, name: r.tl, cur: 0, last: 0, stock: 0, rate: 0, agents: 0 };
      o.cur += Number(r.cur) || 0; o.last += Number(r.last) || 0; o.stock += Number(r.stock) || 0; o.rate += Number(r.rate) || 0; o.agents += 1; teams.set(k, o);
    });
    // a TL's own ID can stand in the list as a direct row: it belongs to his team
    const own = list.filter((r) => { const o = teams.get(`${r.ch}|${NK(r.name)}`); if (!o) return true; o.cur += Number(r.cur) || 0; o.stock += Number(r.stock) || 0; o.rate += Number(r.rate) || 0; return false; });
    return FF.robotStock.plan([...own, ...teams.values()], stockOpt());
  }
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
  BUILDERS.push(
    function records() { // 🏅 apna sabse best din (aakhri din)
      const S = series(); if (!S) return null;
      const out = [];
      for (const o of S.ag.values()) {
        const v = o.days.get(S.last) || 0; if (v < 10) continue;
        let best = 0; for (const [d, n] of o.days) if (d !== S.last && n > best) best = n;
        if (best && v > best) out.push({ name: o.name, ch: o.ch, v, best });
      }
      const sv = S.site.get(S.last) || 0; let sb = 0; for (const [d, n] of S.site) if (d !== S.last && n > sb) sb = n;
      out.sort((a, b) => b.v - a.v);
      if (!out.length && !(sv > sb && sb)) return null;
      const rows = out.slice(0, 5).map((x) => ({ name: x.name, sub: `${x.ch === 'ff' ? 'FF' : 'GV'} · pichla best ${fmt(x.best)}`, val: fmt(x.v), tone: 'up' }));
      if (sv > sb && sb) rows.unshift({ name: '🌐 Whole site', sub: `previous best day ${fmt(sb)}`, val: fmt(sv), tone: 'up' });
      const r = out[0];
      return { key: `record:${S.last}`, mood: 'excited', cls: 'greet', icon: '🏅', title: 'New record!', head: `${dLbl(S.last)} was the best day`, view: 'list', rows: rows.slice(0, 5),
        say: `${dSay(S.last)} को रिकॉर्ड टूटा!${sv > sb && sb ? ` पूरी साइट का अब तक का सबसे अच्छा दिन, ${fmt(sv)} टैग्स।` : ''}${r ? ` ${nm(r.name)} ने ${fmt(r.v)} टैग्स किए, उनका पिछला बेस्ट ${fmt(r.best)} था।` : ''} शाबाश!`, q: 'top|all' };
    },
    function firstTag() { // 🎈 naye agent ka pehla tag
      const S = series(); if (!S) return null;
      const out = [];
      for (const o of S.ag.values()) {
        const ds = [...o.days.keys()].sort(); const f = ds[0];
        if (f && daysBetween(f, S.last) <= 3 && daysBetween([...S.site.keys()].sort()[0], f) > 20) out.push({ name: o.name, ch: o.ch, f, n: [...o.days.values()].reduce((a, b) => a + b, 0) });
      }
      if (!out.length) return null;
      out.sort((a, b) => b.n - a.n);
      const r = out[0];
      return { key: `first:${out.map((x) => x.name).join(',')}`, mood: 'happy', cls: 'greet', icon: '🎈', title: 'New agent\'s first tag!', head: `${r.name} started on ${dLbl(r.f)}`, view: 'list',
        rows: out.slice(0, 5).map((x) => ({ name: x.name, sub: `${x.ch === 'ff' ? 'First Forward' : 'GV Partner'} · pehla tag ${dLbl(x.f)}`, val: fmt(x.n), tone: 'up' })),
        say: `स्वागत है! ${nm(r.name)} ने ${dSay(r.f)} को अपना पहला टैग किया, अब तक ${fmt(r.n)} टैग्स।${out[1] ? ` और ${out.length - 1} नए एजेंट भी शुरू हुए हैं।` : ''}`, q: '' };
    },
    // 📦 v3.125.1038 — no stock · high · medium: three cards of their own (smartQ.js → FF.robotStock)
    function stockOut() { const P = stockPlan(); return P && FF.robotStock.card('out', P.out, nm); },
    function stockEnd() { const P = stockPlan(); return P && FF.robotStock.card('high', P.high, nm); },
    function stockMedium() { const P = stockPlan(); return P && FF.robotStock.card('medium', P.medium, nm); },
    function dispatchEffect() { // 🚚→📈 dispatch ke baad asar
      const S = series(), d = dispCache.data; if (!S || !d || !Array.isArray(d.recent)) return null;
      const rate = (o, from, to) => { let n = 0; for (const [k, v] of o.days) if (k >= from && k < to) n += v; return n / Math.max(1, daysBetween(from, to)); };
      const add = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
      const out = [];
      for (const x of d.recent) {
        if (x.qty < 20 || daysBetween(x.date, S.last) < 3) continue;
        const o = S.ag.get(`${x.ch}|${NK(x.name)}`); if (!o) continue;
        const before = rate(o, add(x.date, -7), x.date), after = rate(o, add(x.date, 1), add(S.last, 1));
        out.push({ ...x, before, after, gain: after - before });
      }
      if (out.length < 2) return null;
      const good = out.slice().sort((a, b) => b.gain - a.gain).slice(0, 3), idle = out.filter((x) => x.after < 0.5).sort((a, b) => b.qty - a.qty).slice(0, 2);
      const rows = good.map((x) => ({ name: x.name, sub: `${dLbl(x.date)} got ${fmt(x.qty)} tags → daily ${r1(x.before)} to ${r1(x.after)}`, val: x.gain >= 0 ? '📈' : '📉', tone: x.gain >= 0 ? 'up' : 'down' }))
        .concat(idle.map((x) => ({ name: x.name, sub: `${dLbl(x.date)} ko ${fmt(x.qty)} tags found — no issuance`, val: '😴', tone: 'down' })));
      const g = good[0];
      return { key: `dispfx:${S.last}`, mood: 'info', icon: '🚚', title: 'Effect after dispatch', head: `${g.name}: per day ${r1(g.before)} → ${r1(g.after)}`, view: 'list', rows,
        say: `डिस्पैच का असर: ${nm(g.name)} को ${dSay(g.date)} को ${fmt(g.qty)} टैग्स मिले, उसके बाद रोज़ ${r1(g.before)} से बढ़कर ${r1(g.after)} हो गए।${idle[0] ? ` पर ${nm(idle[0].name)} को ${fmt(idle[0].qty)} टैग्स मिले और अभी तक इशू नहीं हुए।` : ''}`, q: '' };
    },
    function kycBetter() {
      const c = (kycCache.cmp || []).filter((x) => x.d >= 10).sort((a, b) => b.d - a.d); if (!c.length) return null;
      const r = c[0];
      return { key: 'kycup', mood: 'happy', icon: '📗', title: 'KYC improved 👍', head: `${r.name}: ${r.prev}% → ${r.pct}%`, view: 'list',
        rows: c.slice(0, 5).map((x) => ({ name: x.name, sub: `${x.ch.toUpperCase()} · last month ${x.prev}% → now ${x.pct}%`, val: `+${x.d}%`, tone: 'up' })),
        say: `के वाई सी में सुधार! ${nm(r.name)} का फ़ुल के वाई सी पिछले महीने ${r.prev} प्रतिशत था, अब ${r.pct} प्रतिशत है।`, q: '' };
    },
    function kycWorse() {
      const c = (kycCache.cmp || []).filter((x) => x.d <= -10).sort((a, b) => a.d - b.d); if (!c.length) return null;
      const r = c[0];
      return { key: 'kycdown', mood: 'sad', icon: '📕', title: 'KYC dropped 👎', head: `${r.name}: ${r.prev}% → ${r.pct}%`, view: 'list',
        rows: c.slice(0, 5).map((x) => ({ name: x.name, sub: `${x.ch.toUpperCase()} · last month ${x.prev}% → now ${x.pct}%`, val: `${x.d}%`, tone: 'down' })),
        say: `ध्यान दो, ${nm(r.name)} का फ़ुल के वाई सी पिछले महीने ${r.prev} प्रतिशत था, अब गिरकर ${r.pct} प्रतिशत रह गया है।`, q: '' };
    },
    function replacementHigh() {
      const m = monthStats(); if (!m || !m.all.total) return null;
      const avg = m.all.rep / m.all.total;
      const ag = [...m.all.agents.values()].filter((a) => a.rep >= 5 && a.total >= 10 && a.rep / a.total > Math.max(0.15, avg * 2)).sort((a, b) => b.rep - a.rep);
      if (!ag.length) return null;
      const r = ag[0];
      return { key: 'rephigh', mood: 'alert', icon: '🔁', title: 'High replacements', head: `${r.name}: ${fmt(r.rep)} replacement (${Math.round((r.rep / r.total) * 100)}%)`, view: 'list',
        rows: ag.slice(0, 5).map((x) => ({ name: x.name, sub: `${x.ch === 'ff' ? 'FF' : 'GV'} · of ${fmt(x.total)} · site avg ${Math.round(avg * 100)}%`, val: `${Math.round((x.rep / x.total) * 100)}%`, tone: 'warn' })),
        say: `${nm(r.name)} के ${fmt(r.total)} टैग्स में से ${fmt(r.rep)} रिप्लेसमेंट हैं, जो साइट के एवरेज से बहुत ज़्यादा है। एक बार चेक कर लो।`, q: '' };
    },
    function shabaashi() { // 👏 taaliyan
      const S = series(); if (!S) return null;
      let best = null; for (const o of S.ag.values()) { const v = o.days.get(S.last) || 0; if (!best || v > best.v) best = { name: o.name, ch: o.ch, v }; }
      if (!best || best.v < 5) return null;
      return { key: `clap:${S.last}:${best.name}`, mood: 'excited', fx: 'clap', cls: 'mc-wave', icon: '👏', title: `Well done ${best.name}!`, head: `${fmt(best.v)} tags on ${dLbl(S.last)}, the most of anyone! 👏👏👏`, view: 'text',
        say: `शाबाश ${nm(best.name)}! ${dSay(S.last)} को ${fmt(best.v)} टैग्स, सबसे आगे! ज़ोरदार तालियाँ!`, q: '' };
    },
    function quiz() { // ❓ quiz — 5 sec sochne do, phir jawab
      const m = monthStats(); if (!m || m.all.agents.size < 3) return null;
      const ag = [...m.all.agents.values()];
      const qs = [];
      const topBy = (k, list) => list.slice().sort((a, b) => b[k] - a[k]);
      [['vc4', 'VC4', 'वी सी 4'], ['vc20', 'VC20', 'वी सी 20'], ['vc5', 'VC5+', 'वी सी 5 प्लस'], ['total', 'total issuance', 'कुल इशुअंस']].forEach(([k, l, h]) => {
        const t = topBy(k, ag); if (!t[0] || !t[0][k]) return;
        qs.push({ q: `Who leads ${l} this month?`, qs: `इस महीने ${h} में सबसे आगे कौन है?`, a: t[0].name, val: fmt(t[0][k]), wrong: t.slice(1, 6).map((x) => x.name) });
      });
      ['ff', 'gv'].forEach((ch) => { const t = topBy('total', [...m[ch].agents.values()]); if (t[0] && t.length > 2) qs.push({ q: `${chName(ch)} ka champion kaun?`, qs: `${chSay(ch)} का चैंपियन कौन है?`, a: t[0].name, val: fmt(t[0].total), wrong: t.slice(1, 6).map((x) => x.name) }); });
      if (m.all.days.size > 2) { const td = [...m.all.days.entries()].sort((a, b) => b[1].total - a[1].total); qs.push({ q: 'Which day had the most issuance this month?', qs: 'इस महीने किस दिन सबसे ज़्यादा इशुअंस हुई?', a: dLabel(m.cur, td[0][0]), val: fmt(td[0][1].total), wrong: td.slice(1, 6).map(([d]) => dLabel(m.cur, d)) }); }
      if (!qs.length) return null;
      const Q = qs[(Number(cfg.qz) || 0) % qs.length]; cfg.qz = (Number(cfg.qz) || 0) + 1; save();
      const wrong = Q.wrong.filter((w) => w !== Q.a).sort(() => Math.random() - 0.5).slice(0, 2);
      const opts = [Q.a, ...wrong].sort(() => Math.random() - 0.5);
      const ans = opts.indexOf(Q.a);
      return { key: `quiz:${Q.q}`, fun: true, mood: 'curious', icon: '❓', title: 'Quiz time!', head: Q.q, view: 'quiz', stay: 9000,
        quiz: { opts, ans, val: Q.val }, say: `क्विज़ टाइम! ${Q.qs} सोचो सोचो…`, sayAns: `सही जवाब है ${/\d/.test(Q.a) ? Q.a : nm(Q.a)}, ${Q.val} टैग्स के साथ!`, q: '' };
    }
  );

  // ---------------------------------------------------------------- 🆕 v3.125.132: comeback, ek-din wale, ghante ka pattern, chassis, milestones, site activity, data late, motivation, andaaza, robot ka mood
  let presCache = { at: 0, people: [] }, verCache = null;
  const istNow = () => new Date(Date.now() + 5.5 * 3600e3);
  const istToday = () => istNow().toISOString().slice(0, 10);
  const istHour = () => istNow().getUTCHours();
  const firstName = () => { const u = FF.auth && FF.auth.user; return String((u && (u.name || u.username)) || '').split(/\s+/)[0]; };
  function siteAvg(S, n) { const ks = [...S.site.keys()].sort().slice(-(n || 14) - 1, -1); return ks.length ? ks.reduce((a, k) => a + S.site.get(k), 0) / ks.length : 0; }
  BUILDERS.push(
    function comeback() { // 🔙 7+ din chup, ab wapas
      const S = series(); if (!S) return null;
      const out = [];
      for (const o of S.ag.values()) {
        if (!o.days.get(S.last)) continue;
        const ds = [...o.days.keys()].filter((d) => d < S.last).sort(); const prev = ds[ds.length - 1];
        if (prev && daysBetween(prev, S.last) >= 8) out.push({ name: o.name, ch: o.ch, gap: daysBetween(prev, S.last) - 1, n: o.days.get(S.last) });
      }
      if (!out.length) return null;
      out.sort((a, b) => b.gap - a.gap);
      const r = out[0];
      return { key: `comeback:${S.last}`, mood: 'happy', cls: 'greet', icon: '🔙', title: 'Comeback!', head: `${r.name} is back after ${r.gap} days with ${fmt(r.n)} tags`, view: 'list',
        rows: out.slice(0, 5).map((x) => ({ name: x.name, sub: `${x.ch === 'ff' ? 'FF' : 'GV'} · ${x.gap} quiet days`, val: fmt(x.n), tone: 'up' })),
        say: `कमबैक! ${nm(r.name)} ${r.gap} दिन बाद वापस आए और ${dSay(S.last)} को ${fmt(r.n)} टैग्स किए।`, q: '' };
    },
    function oneDayers() { // 1️⃣ months me sirf ek din
      const S = series(), m = monthStats(); if (!S || !m) return null;
      const out = [];
      for (const o of S.ag.values()) {
        const ds = [...o.days.keys()].filter((d) => d.startsWith(m.cur));
        if (ds.length === 1 && daysBetween(ds[0], S.last) >= 5) out.push({ name: o.name, ch: o.ch, d: ds[0], n: o.days.get(ds[0]) });
      }
      if (out.length < 1) return null;
      out.sort((a, b) => b.n - a.n);
      return { key: `oneday:${out.length}:${S.last}`, mood: 'curious', icon: '1️⃣', title: 'Worked one day, then stopped', head: `${out.length} agents worked only one day this month`, view: 'list',
        rows: out.slice(0, 5).map((x) => ({ name: x.name, sub: `${x.ch === 'ff' ? 'FF' : 'GV'} · only on ${dLbl(x.d)}`, val: fmt(x.n), tone: 'warn' })),
        say: `${out.length} एजेंट्स ने इस महीने सिर्फ़ एक दिन काम किया और फिर ग़ायब हो गए। जैसे ${nm(out[0].name)}, सिर्फ़ ${dSay(out[0].d)} को। इनसे बात कर लो।`, q: '' };
    },
    function hourPattern() { // 🕐 din ke kis waqt sabse zyada (GV Master me time hai)
      let rows = []; try { rows = (FF.gv && FF.gv.rows ? FF.gv.rows() : []) || []; } catch { rows = []; }
      if (!rows.length || !FF.model || !FF.model.timeToMins) return null;
      const cut = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10), h = new Array(24).fill(0);
      let tot = 0;
      for (const r of rows) { const k = r.date ? String(r.date instanceof Date ? r.date.toISOString() : r.date).slice(0, 10) : ''; if (k && k < cut) continue; const mn = FF.model.timeToMins(r.time); if (!Number.isFinite(mn)) continue; h[Math.floor(mn / 60)] += 1; tot += 1; }
      if (tot < 50) return null;
      const order = h.map((n, i) => [i, n]).sort((a, b) => b[1] - a[1]);
      const lab = (i) => `${i % 12 || 12}${i < 12 ? ' AM' : ' PM'}–${(i + 1) % 12 || 12}${i + 1 < 12 || i + 1 === 24 ? ' AM' : ' PM'}`;
      const sayH = (i) => `${i < 12 ? 'सुबह' : i < 16 ? 'दोपहर' : i < 20 ? 'शाम' : 'रात'} ${i % 12 || 12} से ${(i + 1) % 12 || 12} बजे`;
      const top = order.slice(0, 5);
      return { key: `hours:${top[0][0]}`, mood: 'info', icon: '🕐', title: 'Busiest time of day', head: `Most tags at ${lab(top[0][0])} (GV, 30 days)`, view: 'bars',
        rows: top.map(([i, n]) => ({ name: lab(i), sub: `${Math.round((n / tot) * 100)}% tags`, val: fmt(n), w: n, tone: 'up' })),
        say: `पिछले तीस दिन में सबसे ज़्यादा टैग्स ${sayH(top[0][0])} के बीच होते हैं। उसके बाद ${sayH(top[1][0])}। इसी टाइम पर एजेंट्स को एक्टिव रखो।`, q: '' };
    },
    function chassis() { // 🔩 chassis / VRN wale tag
      const m = monthStats(); if (!m) return null;
      const map = new Map(); let tot = 0;
      const scan = (rows, ch) => rows.forEach((r) => { if (r.ym !== m.cur || !/chassis/i.test(r.vrnType || '')) return; const q = Number(r.n) || 0; tot += q; const k = `${ch}|${r.agentName || r.agentId}`; const o = map.get(k) || { name: r.agentName || r.agentId, ch, n: 0 }; o.n += q; map.set(k, o); });
      try { let ff = FF.store.get('daily') || []; if (FF.filters && FF.filters.dropLaggedFf) ff = FF.filters.dropLaggedFf(ff); scan(ff.filter((r) => r.channel !== 'GV Partner'), 'ff'); } catch { /* ignore */ }
      try { scan(FF.gv.issuanceRows() || [], 'gv'); } catch { /* ignore */ }
      if (!tot) return null;
      const top = [...map.values()].sort((a, b) => b.n - a.n).slice(0, 5);
      return { key: `chassis:${tot}`, mood: 'info', icon: '🔩', title: 'Tags on chassis numbers', head: `This month ${fmt(tot)} tags on chassis numbers (${Math.round((tot / Math.max(1, m.all.total)) * 100)}%)`, view: 'bars',
        rows: top.map((x) => ({ name: x.name, sub: x.ch === 'ff' ? 'First Forward' : 'GV Partner', val: fmt(x.n), w: x.n, tone: 'chip' })),
        say: `इस महीने ${fmt(tot)} टैग्स चेसिस नंबर पर लगे। सबसे ज़्यादा ${nm(top[0].name)} के, ${fmt(top[0].n)}।`, q: '' };
    },
    function siteMilestone() { // 🎯 site ne 1000 / 5000 … paar kiye
      const m = monthStats(); if (!m || !m.all.total) return null;
      const T = [500, 1000, 2000, 3000, 5000, 7500, 10000, 15000, 20000, 30000, 50000, 75000, 100000];
      const hit = T.filter((t) => m.all.total >= t).pop(); if (!hit) return null;
      return { key: `mile:${m.cur}:${hit}`, mood: 'excited', fx: 'clap', cls: 'mc-disco', icon: '🎯', title: `${fmt(hit)} tags crossed!`, head: `This month so far ${fmt(m.all.total)}, next milestone ${fmt(T.find((t) => t > m.all.total) || hit * 2)}`, view: 'big', big: fmt(m.all.total),
        rows: [{ name: 'First Forward', val: fmt(m.ff.total) }, { name: 'GV Partner', val: fmt(m.gv.total) }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
        say: `बधाई हो! इस महीने साइट ने ${fmt(hit)} टैग्स का आँकड़ा पार कर लिया। अभी तक ${fmt(m.all.total)} टैग्स। अगला पड़ाव ${fmt(T.find((t) => t > m.all.total) || hit * 2)}!`, q: 'summary|all' };
    },
    function agentMilestone() { // 💯 agent ke 100 / 250 / 500 / 1000 this month
      const S = series(), m = monthStats(); if (!S || !m) return null;
      const T = [100, 250, 500, 1000, 2000];
      const out = [];
      for (const o of S.ag.values()) {
        let tot = 0; for (const [d, n] of o.days) if (d.startsWith(m.cur)) tot += n;
        const before = tot - (o.days.get(S.last) || 0);
        const t = T.filter((x) => before < x && tot >= x).pop();
        if (t) out.push({ name: o.name, ch: o.ch, t, tot });
      }
      if (!out.length) return null;
      out.sort((a, b) => b.t - a.t);
      const r = out[0];
      return { key: `amile:${S.last}`, mood: 'excited', fx: 'clap', icon: '💯', title: 'Agent milestone!', head: `${r.name} crossed ${fmt(r.t)} tags this month`, view: 'list',
        rows: out.slice(0, 5).map((x) => ({ name: x.name, sub: `${x.ch === 'ff' ? 'FF' : 'GV'} · ${fmt(x.t)} paar`, val: fmt(x.tot), tone: 'up' })),
        say: `मुबारक हो ${nm(r.name)}! इस महीने ${fmt(r.t)} टैग्स पूरे हो गए, अभी ${fmt(r.tot)} पर हैं।`, q: '' };
    },
    function siteActivity() { // 👀 aaj site par kaun kitna active
      const L = visitDay(presCache.visits || []).sort((a, b) => b.on - a.on || b.out - a.out); if (!L.length) return null; const on = L.filter((x) => x.on);
      const rows = L.slice(0, 5).map((x) => ({ name: x.n, sub: `${clock(x.runs[0].in)} to ${x.on ? 'now' : clock(x.out)}${x.runs.length > 1 ? ` · ${x.runs.length} visits` : ''}`, val: `${x.on ? '🟢 ' : ''}${stay(x.ms)}`, tone: 'chip' }));
      return { key: `act:${L.map((x) => x.u).join(',')}`, mood: 'curious', icon: '👀', title: 'Who visited the site today', head: `${L.length} ${L.length === 1 ? 'person' : 'people'} on the site today · ${on.length} online now`, view: 'list', rows,
        say: `आज ${L.length} लोग साइट पर आए। ${on.length ? `अभी ${on.map((x) => nm(x.n)).slice(0, 3).join(', ')} ऑनलाइन हैं।` : ''}`, q: '#/settings?tab=visits' };
    },
    function dataLate() { // ⏰ subah sheet update nahi hui
      if (!verCache || !Array.isArray(verCache.sheets) || istHour() < 11) return null;
      const t = istToday();
      const late = verCache.sheets.filter((x) => /eir|stock/i.test(x.name || '') && x.changedAt && new Date(Date.parse(x.changedAt) + 5.5 * 3600e3).toISOString().slice(0, 10) !== t);
      if (!late.length) return null;
      return { key: `late:${t}:${late.map((x) => x.name).join(',')}`, mood: 'alert', icon: '⏰', title: 'Today data is late!', head: `${late.map((x) => x.name).join(', ')} not updated yet today`, view: 'list',
        rows: late.slice(0, 5).map((x) => ({ name: x.name, sub: 'aakhri update', val: new Date(x.changedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), tone: 'warn' })),
        say: `ध्यान दो! ${late.map((x) => x.name).join(' और ')} आज अभी तक अपडेट नहीं हुई। शीट चेक कर लो।`, q: '#/' };
    },
    function motivation() { // 🌅 subah ki ek line
      if (istHour() >= 12 || cfg.motivDay === istToday()) return null;
      const n = firstName(), L = [
        ['Aaj ka din aapbelongs to! Har ek tag ek naya customer hai 🚀', 'आज का दिन आपका है! हर एक टैग एक नया कस्टमर है।'],
        ['Small steps every day — the big target at month end 🎯', 'छोटे कदम रोज़, बड़ा टारगेट महीने के एंड में।'],
        ['Jo agent aaj call karega, wahi kal record todega 📞', 'जो एजेंट आज कॉल करेगा, वही कल रिकॉर्ड तोड़ेगा।'],
        ['Stock bharo, speed badhao, team ko jagao — chalo shuru karein 💪', 'स्टॉक भरो, स्पीड बढ़ाओ, टीम को जगाओ, चलो शुरू करें!'],
        ['Better than yesterday — that is all you need to do today 🌟', 'कल से बेहतर, बस इतना ही करना है आज।']
      ];
      const [h, sy] = L[new Date().getDate() % L.length];
      return { onShow: () => { cfg.motivDay = istToday(); save(); }, key: `motiv:${istToday()}`, fun: true, cls: 'greet', mood: 'happy', icon: '🌅', title: `Good morning${n ? ' ' + n : ''}!`, head: h, view: 'text', stay: 7000,
        say: `गुड मॉर्निंग${n ? ' ' + nm(n) : ''}! ${sy}` };
    },
    function guess() { // 🔮 aaj ka andaaza + kal ka hisaab
      const S = series(); if (!S) return null;
      const g = cfg.guess;
      if (g && g.date && !g.done && S.site.has(g.date)) { // asal aa gaya → result
        const act = S.site.get(g.date), err = act ? Math.round((Math.abs(g.n - act) / act) * 100) : 0;
        return { onShow: () => { cfg.guess = { ...g, done: 1 }; cfg.guessLog = (cfg.guessLog || []).concat([{ d: g.date, r: act / Math.max(1, g.n) }]).slice(-20); save(); }, key: `guessres:${g.date}`, mood: err <= 10 ? 'excited' : err <= 25 ? 'happy' : 'laugh', fx: err <= 10 ? 'clap' : '', icon: '🔮', title: 'How was my forecast?', head: `${dLbl(g.date)}: andaaza ${fmt(g.n)} · asal ${fmt(act)} — ${100 - Math.min(100, err)}% sahi`, view: 'big', big: fmt(act),
          rows: [{ name: 'Mera andaaza', val: fmt(g.n) }, { name: 'Asal', val: fmt(act) }, { name: 'Farak', val: `${act >= g.n ? '+' : '−'}${fmt(Math.abs(act - g.n))}` }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
          say: `${dSay(g.date)} के लिए मेरा अंदाज़ा ${fmt(g.n)} था, असल में ${fmt(act)} टैग्स हुए। ${err <= 10 ? 'वाह, लगभग सही!' : err <= 25 ? 'काफ़ी पास था!' : 'इस बार चूक गया, हा हा!'}`, q: '' };
      }
      const t = istToday();
      if (g && g.date === t) return null;
      if (S.site.has(t)) return null;
      // same weekday ka pichle 4 hafte ka average × haal ka level
      const wd = new Date(`${t}T00:00:00Z`).getUTCDay(), same = [];
      for (const [k, v] of S.site) if (new Date(`${k}T00:00:00Z`).getUTCDay() === wd && k < t) same.push([k, v]);
      same.sort((a, b) => (a[0] < b[0] ? 1 : -1));
      const base = same.slice(0, 4).map((x) => x[1]); if (!base.length) return null;
      // 🧠 seekhna: pichle andaazon me asal / andaaza ka median — har din correction
      const logs = (cfg.guessLog || []).slice(-10).map((x) => x.r).filter((r) => r > 0.2 && r < 5).sort((a, b) => a - b);
      const bias = logs.length >= 2 ? logs[Math.floor(logs.length / 2)] : 1;
      const est = Math.round(((base.reduce((a, b) => a + b, 0) / base.length) * 0.5 + siteAvg(S, 7) * 0.5) * bias);
      return { onShow: () => { cfg.guess = { date: t, n: est }; save(); }, key: `guess:${t}`, mood: 'curious', icon: '🔮', title: 'How many tags will there be today?', head: `Mera andaaza: aaj ~${fmt(est)} tags (kal data aane par batata hoon kitna sahi tha)`, view: 'big', big: `~${fmt(est)}`,
        rows: [{ name: 'Last 7 days avg', val: fmt(siteAvg(S, 7)) }, { name: 'Same weekday avg', val: fmt(base.reduce((a, b) => a + b, 0) / base.length) }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
        say: `मेरा अंदाज़ा है आज लगभग ${fmt(est)} टैग्स होंगे। कल डेटा आने पर बताऊँगा कितना सही था!`, q: '' };
    },
    function robotMood() { // 😄/😢 robot ka mood + kaaran
      const S = series(); if (!S) return null;
      // ⚖️ v3.125.898 — fair check: before 8 PM, today (GV only — FF arrives a day late) is compared with the usual GV pace up to this time
      const ist = istNow(), mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
      const partial = S.last === istToday() && mins < 20 * 60;
      const gvAvg = () => { const ks = [...S.gvSite.keys()].filter((k) => k < S.last).sort().slice(-14); return ks.length ? ks.reduce((a, k) => a + S.gvSite.get(k), 0) / ks.length : 0; };
      const v = partial ? (S.gvSite.get(S.last) || 0) : (S.site.get(S.last) || 0), avg0 = partial ? gvAvg() : siteAvg(S, 14); if (!avg0) return null;
      const frac = partial ? Math.min(1, Math.max(0.1, (mins - 9 * 60) / (11 * 60))) : 1;
      const avg = avg0 * frac;
      const d = Math.round(((v - avg) / avg) * 100);
      const reasons = [{ name: partial ? 'Today so far' : `${dLbl(S.last)} issuance`, sub: partial ? `GV usual by now ${fmt(Math.round(avg))} · GV 14-day avg ${fmt(avg0)}` : `14-day avg ${fmt(avg0)}`, val: pct(d), tone: d >= 0 ? 'up' : 'down' }];
      const lc = sq('lowcover|all', 500), ina = sq('inactive|all', 5000), hi = sq('high|all', 5000), kl = kycCache.rows || [];
      if (hi && hi.rows.length) reasons.push({ name: 'High growth agents', sub: '', val: fmt(hi.rows.length), tone: 'up' });
      if (lc && lc.rows.length) reasons.push({ name: 'Running out of stock', sub: '', val: fmt(lc.rows.length), tone: 'warn' });
      if (ina && ina.rows.length) reasons.push({ name: 'Inactive agents', sub: '', val: fmt(ina.rows.length), tone: 'down' });
      if (kl.length) reasons.push({ name: 'Low KYC', sub: '', val: fmt(kl.length), tone: 'down' });
      const mood = d >= 10 ? 'excited' : d >= -5 ? 'happy' : d >= -20 ? 'sad' : 'sleepy';
      const face = { excited: '🤩 Very happy', happy: '😊 Happy', sad: '😟 A bit sad', sleepy: '😢 Sad' }[mood];
      return { key: `rmood2:${S.last}:${mood}`, mood, icon: '🤖', title: `My mood today: ${face}`, head: partial ? (d >= 0 ? `Today is ${d}% ahead of the usual pace by this time!` : `Today is ${Math.abs(d)}% behind the usual pace by this time`) : (d >= 0 ? `Because ${dLbl(S.last)} had ${d}% more tags than average!` : `Because ${dLbl(S.last)} had ${Math.abs(d)}% fewer tags than average`), view: 'list', rows: reasons.slice(0, 5),
        say: d >= 0 ? `आज मेरा मूड बहुत अच्छा है, क्योंकि ${dSay(S.last)} को एवरेज से ${d} प्रतिशत ज़्यादा टैग्स हुए!` : `आज मैं थोड़ा उदास हूँ, क्योंकि ${dSay(S.last)} को एवरेज से ${Math.abs(d)} प्रतिशत कम टैग्स हुए। चलो आज ज़्यादा करते हैं!`, q: '' };
    }
  );

  // KYC + dispatch: async data, cache me (KYC 30 min, dispatch 10 min)
  const kycCache = { at: 0, rows: [] }, dispCache = { at: 0, data: null };
  async function refreshExtras() {
    if (!allowed()) return;
    if (Date.now() - dispCache.at > 10 * 60e3) {
      try { const d = await api('/api/robot/dispatch'); if (d && !d.pending) { dispCache.data = d; dispCache.at = Date.now(); } } catch { /* ignore */ }
    }
    if (Date.now() - kycCache.at > 30 * 60e3 && FF.model && FF.model.loadKycAll) {
      try {
        const all = await FF.model.loadKycAll();
        const cur = U.reportYm ? U.reportYm() : '';
        const m = new Map();
        for (const r of all || []) {
          if (cur && r.ym !== cur) continue;
          const name = r.gvName || r.agent; if (!name) continue;
          const ch = r.gvName ? 'gv' : 'ff', k = `${ch}|${name}`;
          let o = m.get(k); if (!o) { o = { ch, name, n: 0, full: 0 }; m.set(k, o); }
          o.n += r.n; if (r.kyc === 'full') o.full += r.n;
        }
        kycCache.all = m;
        kycCache.rows = [...m.values()].filter((o) => o.n >= 15).map((o) => ({ ...o, pct: Math.round((o.full / o.n) * 100) }))
          .filter((o) => o.pct < 70).sort((a, b) => b.n - a.n);
        // v3.125.131 — pichle months se KYC ratio tulna (sudhra / bigda)
        const prevYm = U.prevMonthKey ? U.prevMonthKey(cur) : '', pm = new Map();
        for (const r of all || []) {
          if (r.ym !== prevYm) continue;
          const name = r.gvName || r.agent; if (!name) continue;
          const k = `${r.gvName ? 'gv' : 'ff'}|${name}`;
          let o = pm.get(k); if (!o) { o = { n: 0, full: 0 }; pm.set(k, o); }
          o.n += r.n; if (r.kyc === 'full') o.full += r.n;
        }
        kycCache.cmp = [...m.entries()].map(([k, o]) => { const p0 = pm.get(k); if (!p0 || p0.n < 15 || o.n < 15) return null; const a = Math.round((o.full / o.n) * 100), b = Math.round((p0.full / p0.n) * 100); return { ...o, pct: a, prev: b, d: a - b }; }).filter(Boolean);
        kycCache.at = Date.now();
      } catch { /* ignore */ }
    }
  }

  function insights() {
    const out = [];
    BUILDERS.forEach((b) => { try { const x = b(); if (x) out.push(withRanks(withWhy(withTl(x)))); } catch { /* data abhi nahi */ } });
    return out;
  }
  // 🔎 v3.125.149 — kyon hua? growth / girawat ke saath wajah (kitne din kaam, kab se band, stock)
  function whyText(name, ch) {
    try {
      const S = series(), m = monthStats(); if (!S || !m) return '';
      const nmK = String(name || '').trim().toUpperCase();
      const o = (/gv/i.test(ch || '') ? S.ag.get(`gv|${nmK}`) : S.ag.get(`ff|${nmK}`)) || S.ag.get(`gv|${nmK}`) || S.ag.get(`ff|${nmK}`); if (!o) return '';
      const lastD = Number(S.last.slice(8, 10));
      const cd = [...o.days.keys()].filter((d) => d.startsWith(m.cur) && d <= S.last && o.days.get(d) > 0).length;
      const pd = [...o.days.keys()].filter((d) => d.startsWith(m.prev) && Number(d.slice(8, 10)) <= lastD && o.days.get(d) > 0).length;
      const why = [];
      if (pd && cd !== pd) why.push(`${cd < pd ? 'fewer' : 'more'} working days (${cd} vs ${pd})`);
      const ds = [...o.days.keys()].filter((d) => o.days.get(d) > 0).sort(), ld = ds[ds.length - 1];
      if (ld && ld < S.last) { const gap = daysBetween(ld, S.last); if (gap >= 2) why.push(`0 for ${gap} days`); }
      return why.join(' · ');
    } catch { return ''; }
  }
  function withWhy(it) {
    if (!it || !Array.isArray(it.rows) || !/^(high|degrowth|drop|lowissue)$/.test(it.key || '')) return it;
    it.rows.forEach((r) => { const w = whyText(r.name, (r.sub || '').slice(0, 2)); if (w) r.sub = `${r.sub ? `${r.sub} · ` : ''}🔎 ${w}`; r.why = w; });
    const w0 = it.rows[0] && it.rows[0].why;
    if (w0 && it.say) it.say += ` वजह: ${w0.replace(/kam din kaam|fewer working days/, 'कम दिन काम').replace(/zyada din kaam|more working days/, 'ज़्यादा दिन काम').replace(/din se 0/, 'दिन से ज़ीरो').replace(/0 for (\d+) days/, '$1 दिन से ज़ीरो')}।`;
    return it;
  }
  // 🗣 v3.125.144 — sirf pehla naam nahi: list me se top 3 bolo (pehle, doosre, teesre number par…)
  function withRanks(it) {
    if (!it || it.full || !it.say || !Array.isArray(it.rows) || it.rows.length < 2 || !/^(list|bars)$/.test(it.view || '') || /^champ:/.test(it.key || '')) return it;
    const one = (r) => `${nm(String(r.name || '').replace(/^[^\p{L}\d]+/u, ''))}${r.tl && !/^(direct|aps)/i.test(r.tl) ? `, टी एल ${nm(r.tl)} की टीम से` : ''}${r.val ? `, ${r.val}` : ''}`;
    it.say = `${it.say} उनके बाद ${one(it.rows[1])}${it.rows[2] ? `, और फिर ${one(it.rows[2])}` : ''}।`;
    return it;
  }
  // 👤 v3.125.133 — har agent ke saath uska TL (board + notification)
  let tlCache = { at: 0, map: null };
  function tlMap() {
    if (tlCache.map && Date.now() - tlCache.at < 5 * 60e3) return tlCache.map;
    const m = new Map();
    ['top|all', 'inactive|all', 'stockhigh|all', 'deadstock|all', 'degrowth|all'].forEach((id) => { const a = sq(id, 100000); (a && a.rows || []).forEach((r) => { if (r && r.name && r.tl) m.set(String(r.name).trim().toUpperCase(), r.tl); }); });
    tlCache = { at: Date.now(), map: m };
    return m;
  }
  function withTl(it) {
    const m = tlMap(); if (!m.size || !it || !Array.isArray(it.rows)) return it;
    it.rows.forEach((r) => {
      const raw = String(r.name || '').replace(/^[^\p{L}]+/u, '').trim(), tl = m.get(raw.toUpperCase());
      if (!tl || tl.toUpperCase() === raw.toUpperCase()) return;
      r.tl = tl;
      if (!/\bTL\b/.test(r.sub || '')) r.sub = r.sub ? `${r.sub} · TL ${tl}` : `TL ${tl}`;
    });
    return it;
  }
  const CLIENT_PUSH = /^(stockend|stockmed|nostock|deadstock|stockhigh|dispatchneed|stocktl|dispatchtl|kyclow|kycup|kycdown|dispfx|rephigh|hours|chassis|oneday|late|lowissue|inacttl|runrate|vc4tl)\b/;
  // 📱 robot ki khabar → app + web push (server dedupe + rate limit karta hai)
  function pushRobot(it) {
    if (!it || it.fun || cfg.push === false || !updatesOn() || !allowed() || !FF.auth || !FF.auth.api) return;
    // issuance / growth / TL / champions / record / milestone / dispatch / stock total ab SERVER khud bhejta hai (dashboard band ho tab bhi);
    // yahan se sirf wo jo server nahi banata — agent-wise stock, KYC, dispatch ka asar, replacement, busy time, chassis, data late…
    if (!CLIENT_PUSH.test(String(it.key || ''))) return;
    const lines = (it.rows || []).slice(0, 5).map((r) => `• ${r.name}${r.tl ? ` (TL ${r.tl})` : ''}${r.val ? ` — ${r.val}` : ''}`);
    const body = [it.big ? `${it.big} · ${it.head || ''}` : it.head, ...lines, it.foot || ''].filter(Boolean).join('\n');
    const key = `${it.key}|${it.head}|${(it.rows || []).map((r) => r.val).join(',')}|${it.big || ''}`.slice(0, 200);
    if (pushQ.some((x) => x.key === key)) return;
    pushQ.push({ key, title: `🤖 ${it.icon || ''} ${it.title}`.replace(/\s+/g, ' ').trim(), body, link: it.q && it.q[0] === '#' ? it.q : '#/' });
    if (pushQ.length > 30) pushQ.splice(0, pushQ.length - 30);
  }
  // server 25 sec me ek push leta hai → queue se ek-ek karke (koi khabar chhoote nahi)
  const pushQ = [];
  setInterval(() => {
    const x = pushQ.shift(); if (!x || !FF.auth || !FF.auth.api) return;
    FF.auth.api('/api/robot/notify', 'POST', x).then((r) => { if (r && r.reason === 'rate') pushQ.unshift(x); }).catch(() => {});
  }, 27e3);

  // "🆕 naya data aaya" — server ke daily versions se
  const prio = [];
  async function checkVersions() {
    try {
      if (!FF.data || !FF.data.versions) return;
      const v = await FF.data.versions(true); verCache = v;
      const fresh = [];
      (v && v.sheets || []).forEach((s) => {
        const at = Date.parse(s.changedAt || '') || 0;
        if (!at) return;
        const seen = Number(cfg.seen[s.name]) || 0;
        if (at > seen) {
          if (seen || Date.now() - at < 12 * 3600e3) fresh.push({ name: s.name, at, rows: s.rows });
          cfg.seen[s.name] = at;
        }
      });
      save();
      if (fresh.length) {
        const t = (ms) => new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
        prio.push({
          key: 'data', mood: 'excited', icon: '🆕', title: pick(['New data has arrived!', 'Fresh news!']),
          head: fresh.length === 1 ? `${fresh[0].name} update hua` : `${fresh.length} sheets update hui`, view: 'list',
          rows: fresh.slice(0, 4).map((x) => ({ name: x.name, sub: x.rows != null ? `${fmt(x.rows)} rows` : '', val: t(x.at), tone: 'chip' })),
          say: `नया डेटा आ गया है! ${fresh.map((x) => x.name).join(', ')} अपडेट हो गया। अब सब नंबर ताज़ा हैं।`,
          q: '#home'
        });
        schedule(4000);
      }
    } catch { /* login nahi / offline */ }
  }

  // ---------------------------------------------------------------- history: last 24h, sirf unique
  const HK = 'ff_mascot_hist_v1', DAY = 24 * 3600e3;
  const sigOf = (it) => `${it.key}|${it.head}|${(it.rows || []).map((r) => `${r.name}:${r.val}`).join(',')}|${it.big || ''}`;
  function histLoad() { // v3.125.900: old mood lines (FF+GV pace, key rmood:) are dropped
    try { const a = JSON.parse(localStorage.getItem(HK) || '[]'); return Array.isArray(a) ? a.filter((h) => h && Date.now() - h.at < DAY && !String(h.key || '').startsWith('rmood:')) : []; } catch { return []; }
  }
  function histSave(a) { try { localStorage.setItem(HK, JSON.stringify(a.slice(0, 60))); } catch { /* private mode */ } }
  function histAdd(it, at) {
    const sig = sigOf(it);
    const isMood = String(it.key || '').startsWith('rmood2:');
    const a = histLoad().filter((h) => h.sig !== sig && !(isMood && String(h.key || '').startsWith('rmood2:'))); // mood: only the newest one stays · same baat dobara → purani entry hatao, ek hi rahe
    const rows = (it.rows || []).slice(0, 7).map((r) => ({ name: String(r.name || '').slice(0, 60), sub: String(r.sub || '').slice(0, 110), val: String(r.val == null ? '' : r.val).slice(0, 40), tone: r.tone || '', tl: r.tl || '' })); // Home ki list ke liye (dropdown khali na rahe)
    a.unshift({ sig, at: at || Date.now(), key: it.key, icon: it.icon, title: it.title, head: it.head, big: it.big || '', q: it.q || '', mood: it.mood, rows, foot: String(it.foot || '').slice(0, 160) });
    a.sort((x, y) => y.at - x.at);
    histSave(a);
    try { homeBump(it); } catch { /* home band */ }
  }
  // v3.125.1007 — same news twice: one topic = title + first name on the list. Live numbers change every minute, so the
  // exact text (sigOf) never matched and the robot told the same topic again and again.
  const plain = (s) => String(s == null ? '' : s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const topicOf = (it) => `${plain(it.title)}|${plain(((it.rows || [])[0] || {}).name)}`;
  const TOPIC_GAP = 60 * 60e3;
  const topicSaid = (it, L) => { const t = topicOf(it); return (L || histLoad()).some((h) => topicOf(h) === t && Date.now() - h.at < TOPIC_GAP); };
  // a notification / audit line is told once, also when a second tab of the site picks it up later
  const toldOnce = (it) => /^(notif|audit|ver|brief):/.test(String(it.key || '')) && histLoad().some((h) => h.key === it.key);
  const saidWithin = (it, ms) => { const sig = sigOf(it); return histLoad().some((h) => h.sig === sig && Date.now() - h.at < ms); };
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'now' : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60 ? (m % 60) + 'm' : ''}`.trim(); };
  function runQ(q) {
    if (!q) return;
    try { if (q === '@notif') { if (FF.app && FF.app.openNotifications) FF.app.openNotifications('center'); } else if (q[0] === '#') location.hash = q; else if (FF.smartQ) FF.smartQ.open(q, 'all'); /* 🤖 robot board se → poori list (scroll + Excel) */ } catch { /* optional */ }
  }
  function openAssistant() { const f = document.getElementById('ask-fab'); if (f) f.click(); }

  // ---------------------------------------------------------------- DOM — assistant ka hi robot (JARVIS) site par
  let el = null, bot = null, board = null, stick = null, bubble = null, bubbleTimer = null, mode = 'dock', busy = false, timer = 0;
  let current = null, hover = false, skip = null, pos = [0, 0], dragged = false;
  const root = document.documentElement;

  function showBubble(txt, ms) {
    if (!bubble || !txt) return;
    const span = bubble.querySelector('.mc-bubble-txt');
    if (span) span.textContent = txt;
    bubble.hidden = false;
    bubble.classList.add('in');
    clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => {
      bubble.classList.remove('in');
      setTimeout(() => { if (!bubble.classList.contains('in')) bubble.hidden = true; }, 260);
    }, ms || 4500);
  }
  function hideBubble() {
    if (!bubble) return;
    bubble.classList.remove('in');
    bubble.hidden = true;
  }

  // 🛸 Smart Command Wheel / Quick-HUD Orbit Menu
  function updateHudOrbit() {
    if (!el) return;
    const hud = el.querySelector('.mc-orbit-hud');
    if (!hud) return;
    const g = (typeof geo === 'function') ? geo() : { vw: window.innerWidth, vh: window.innerHeight };
    const nearRight = pos[0] > (g.vw - 160);
    const nearLeft = pos[0] < 120;
    const nearTop = pos[1] < 140;
    let angles;
    if (nearRight) {
      angles = [-185, -155, -125, -95, -65];
    } else if (nearLeft) {
      angles = [-115, -85, -55, -25, 5];
    } else if (nearTop) {
      angles = [0, 45, 90, 135, 180];
    } else {
      angles = [-160, -125, -90, -55, -20];
    }
    const radius = 74;
    const btns = hud.querySelectorAll('.mc-hud-btn');
    btns.forEach((btn, idx) => {
      const angle = angles[idx] != null ? angles[idx] : -90;
      const rad = (angle * Math.PI) / 180;
      const x = Math.round(Math.cos(rad) * radius);
      const y = Math.round(Math.sin(rad) * radius);
      btn.style.setProperty('--hx', `${x}px`);
      btn.style.setProperty('--hy', `${y}px`);
    });
  }

  function toggleHud() {
    if (!el) return;
    el.classList.toggle('hud-open');
    if (el.classList.contains('hud-open')) updateHudOrbit();
  }

  function closeHud() {
    if (!el) return;
    el.classList.remove('hud-open');
  }

  function handleHudAction(act) {
    closeHud();
    if (act === 'ask') {
      openAssistant();
    } else if (act === 'stock') {
      location.hash = '#/stock';
    } else if (act === 'analytics') {
      location.hash = '#/aiAnalyst';
    } else if (act === 'mapping') {
      location.hash = '#/mapping';
    } else if (act === 'notif') {
      try {
        if (window.FF && FF.app && FF.app.openNotifications) FF.app.openNotifications('center');
        else location.hash = '#/notifications';
      } catch {
        location.hash = '#/notifications';
      }
    }
  }

  function build() {
    if (el) return;
    el = document.createElement('div');
    el.id = 'ff-mascot';
    el.className = 'mc';
    el.innerHTML = `
      <div class="mc-stick" aria-hidden="true"></div>
      <div class="mc-board" role="status" aria-live="polite"></div>
      <div class="mc-bubble" role="status" aria-live="polite" hidden><span class="mc-bubble-txt"></span><i class="mc-bubble-tail"></i></div>
      <div class="mc-orbit-hud" role="toolbar" aria-label="JARVIS Command HUD">
        <button type="button" class="mc-hud-btn" data-hud="ask" title="Talk with JARVIS AI" aria-label="Ask AI"><span class="mc-hud-ico">🎙</span><span class="mc-hud-tip">JARVIS AI</span></button>
        <button type="button" class="mc-hud-btn" data-hud="stock" title="FASTag Stock" aria-label="Stock"><span class="mc-hud-ico">📦</span><span class="mc-hud-tip">Stock</span></button>
        <button type="button" class="mc-hud-btn" data-hud="analytics" title="AI Analyst" aria-label="AI Analyst"><span class="mc-hud-ico">🧠</span><span class="mc-hud-tip">Analyst</span></button>
        <button type="button" class="mc-hud-btn" data-hud="mapping" title="FASTag Mapping Hub" aria-label="Mapping"><span class="mc-hud-ico">⚡</span><span class="mc-hud-tip">Mapping</span></button>
        <button type="button" class="mc-hud-btn" data-hud="notif" title="Notifications & Activity" aria-label="Alerts"><span class="mc-hud-ico">🔔</span><span class="mc-hud-tip">Alerts</span></button>
      </div>
      <span class="mc-mb" aria-hidden="true"></span>
      <button type="button" class="mc-bot" aria-label="JARVIS robot — kya kya bataya (24h history)" title="🤖 JARVIS — click: what I reported (24h) · drag: move">
        <i class="mc-glow" aria-hidden="true"></i>
        <i class="mc-halo" aria-hidden="true"></i>
        <span class="mc-arm l"><img src="${ASSET('robot-arm-l.png')}" alt="" draggable="false"></span>
        <span class="mc-arm r"><img src="${ASSET('robot-arm-r.png')}" alt="" draggable="false"></span>
        <img class="mc-body" src="${ASSET('robot-torso.png')}" alt="" draggable="false">
        <span class="mc-headwrap"><img class="mc-head" src="${ASSET('robot-head.png')}" alt="" draggable="false"><i class="mc-eye l"><b></b></i><i class="mc-eye r"><b></b></i><i class="mc-mouth"><b></b></i></span>
        <span class="mc-fx" aria-hidden="true"></span><span class="mc-hat" aria-hidden="true"></span>
        <span class="mc-dot" hidden></span>
        <span class="mc-hud-toggle" title="Quick Actions HUD" aria-label="Quick Actions">⚡</span>
      </button>`;
    document.body.appendChild(el);
    bot = el.querySelector('.mc-bot');
    board = el.querySelector('.mc-board');
    stick = el.querySelector('.mc-stick');
    bubble = el.querySelector('.mc-bubble');
    if (bubble) {
      bubble.addEventListener('click', (e) => {
        e.stopPropagation();
        hideBubble();
        if (mode === 'show' || busy) { histSoon(); return; }
        if (mode === 'hist') closeHist(); else openHist();
      });
    }
    el.addEventListener('mouseenter', () => { hover = true; updateHudOrbit(); });
    el.addEventListener('mouseleave', () => { hover = false; });
    const toggle = el.querySelector('.mc-hud-toggle');
    if (toggle) {
      toggle.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleHud();
      });
    }
    bot.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      e.stopPropagation();
      toggleHud();
    });
    const hud = el.querySelector('.mc-orbit-hud');
    if (hud) {
      hud.addEventListener('click', (e) => {
        const b = e.target.closest('.mc-hud-btn');
        if (!b) return;
        e.stopPropagation();
        handleHudAction(b.dataset.hud);
      });
    }
    board.addEventListener('click', (e) => {
      const b = e.target.closest('[data-mc]');
      if (b) { e.stopPropagation(); onCtl(b.dataset.mc, b); return; }
      const li = e.target.closest('[data-q]');
      if (li) { runQ(li.dataset.q); closeHist(); return; }
      if (mode === 'show' && current) { runQ(current.q); if (skip) skip(); }
    });
    board.addEventListener('submit', (e) => { const f = e.target.closest('[data-mcf="ask"]'); if (!f) return; e.preventDefault(); const q = (f.q.value || '').trim(); if (q) { closeHist(); askRobot(q); } });
    board.addEventListener('keydown', (e) => { if (e.target && e.target.tagName === 'INPUT') e.stopPropagation(); });
    // drag → nayi jagah (dock) · click → history
    let start = null;
    bot.addEventListener('pointerdown', (e) => {
      if (mode !== 'dock' && mode !== 'hist') return;
      start = { x: e.clientX, y: e.clientY, p: pos.slice() }; dragged = false;
      try { bot.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    });
    bot.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!dragged && Math.hypot(dx, dy) < 8) return;
      if (!dragged) { dragged = true; closeHist(); el.classList.add('drag'); }
      const g = geo();
      place([Math.max(4, Math.min(g.vw - g.W - 4, start.p[0] + dx)), Math.max(g.minY, Math.min(g.vh - g.H - 4, start.p[1] + dy))]);
    });
    const end = () => {
      if (!start) return;
      start = null; el.classList.remove('drag');
      if (dragged && !pipWin) { const g = geo(); cfg.dock = { r: Math.round(g.vw - g.W - pos[0]), b: Math.round(g.vh - g.H - pos[1]) }; save(); }
    };
    bot.addEventListener('pointerup', end);
    bot.addEventListener('pointercancel', end);
    bot.addEventListener('click', (e) => {
      e.stopPropagation();
      if (dragged) { dragged = false; return; }
      hoHo();
      if (mode === 'show' || busy) { histSoon(); return; } // board running ho tab bhi click → history (sawaal poochhne ke liye)
      if (mode === 'hist') closeHist(); else openHist();
    });
    document.addEventListener('click', (e) => {
      if (mode === 'hist' && !el.contains(e.target)) closeHist();
      if (el && el.classList.contains('hud-open') && !el.contains(e.target)) closeHud();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (el && el.classList.contains('hud-open')) closeHud();
        else if (mode === 'hist') closeHist();
        else if (skip) skip();
      }
    });
    window.addEventListener('resize', () => { if (mode === 'dock') place(dockPos()); });
    // JARVIS assistant ki state robot par bhi: sun raha / soch raha / bol raha
    const fab = document.getElementById('ask-fab');
    if (fab && window.MutationObserver) {
      const sync = () => { el.dataset.astate = fab.dataset.state || 'idle'; };
      new MutationObserver(sync).observe(fab, { attributes: true, attributeFilter: ['data-state'] });
      sync();
    }
    place(dockPos());
    applyFestival();
    applyOn();
  }
  function applyOn() {
    const hid = cfg.hideDay === istToday(); // 🙈 v3.125.220 — "aaj ke liye chhupao"
    const on = !!cfg.on && allowed() && !hid; // 👑 sirf admin
    root.classList.toggle('mc-on', on && !pipWin); // robot pop-out me ho to site par 🎙 button wapas
    if (el) { const was = el.hidden; el.hidden = !on; if (was !== el.hidden) setTimeout(xmasSky, 0); }
    showPeek(!!cfg.on && allowed() && hid && !pipWin);
  }

  function rowsHtml(it) {
    const rows = it.rows || [];
    const max = Math.max(1, ...rows.map((r) => r.w || 0));
    if (it.view === 'text') return `<div class="mc-headline mc-textv"><span class="mc-type" data-text="${esc(it.head)}"></span></div>`;
    if (it.view === 'html') return `<div class="mc-headline mc-textv">${esc(it.head || '')}</div><div class="mc-html">${it.html || ''}</div>`;
    if (it.view === 'todo') return `<div class="mc-headline mc-textv">${esc(it.head || '')}</div><ol class="mc-todo">${(it.todo || []).map((t, i) => `<li class="${(cfg.todoDone || {})[`${it.key}|${i}`] ? 'done' : ''}"><button type="button" data-mc="tdo" data-key="${esc(it.key)}" data-i="${i}">✔</button><span>${esc(t)}</span></li>`).join('')}</ol>`;
    if (it.view === 'quiz' && it.quiz) return `<div class="mc-headline mc-textv"><span class="mc-type" data-text="${esc(it.head)}"></span></div><ol class="mc-quiz">${it.quiz.opts.map((o, i) => `<li class="${i === it.quiz.ans ? 'ok' : ''}"><b>${'ABC'[i]}</b> ${esc(o)}${i === it.quiz.ans ? ` <small>· ${esc(it.quiz.val)}</small>` : ''}</li>`).join('')}</ol><div class="mc-qtimer"><i></i></div>`;
    if (it.view === 'big') {
      return `<div class="mc-big"><b>${esc(it.big)}</b><span>${esc(it.head)}</span></div>`
        + (it.prog != null ? `<div class="mc-prog"><i style="width:${it.prog}%"></i></div>` : '')
        + (rows.length ? `<div class="mc-chips">${rows.map((r) => `<span class="mc-chip ${r.tone || ''}"><small>${esc(r.name)}</small> <b>${esc(r.val)}</b></span>`).join('')}</div>` : '');
    }
    return `<div class="mc-headline"><span class="mc-type" data-text="${esc(it.head)}"></span></div><ol class="mc-rows ${it.view === 'bars' ? 'bars' : ''}">${rows.map((r, i) => `
      <li style="--d:${0.5 + i * 0.25}s">${it.view === 'bars' ? `<i class="mc-bar" style="--w:${Math.max(8, Math.round((r.w || 0) / max * 100))}%"></i>` : ''}
        <span class="mc-n">${esc(r.name)}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span><b class="mc-v ${r.tone || ''}">${esc(r.val)}</b></li>`).join('')}</ol>`;
  }
  const EVERY = [[10, '10 sec'], [20, '20 sec'], [30, '30 sec'], [60, '1 min'], [120, '2 min'], [300, '5 min'], [600, '10 min']];
  const menuHtml = () => `
      <div class="mc-menu" hidden>
        <label>📣 Updates ON (OFF = koi update nahi) <input type="checkbox" data-mc="updates"${cfg.updates !== false ? ' checked' : ''}></label>
        <label>New update kitni der me
          <select data-mc="every">${EVERY.map(([v, l]) => `<option value="${v}"${(Number(cfg.everySec) || 10) === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
        <label>Idhar-udhar ghoomna <input type="checkbox" data-mc="roam"${cfg.roam !== false ? ' checked' : ''}></label>
        <label>Masti (dance + jokes) <input type="checkbox" data-mc="fun"${cfg.fun !== false ? ' checked' : ''}></label>
        ${festival() && festival().id === 'xmas' ? `<label>🎅 Santa Tarun (off = robot Santa) <input type="checkbox" data-mc="santame"${cfg.santaMe !== false ? ' checked' : ''}></label><label>🎙 Santa voice <select data-mc="santavoice">${[['hi', 'Hindi (Indian)'], ['en', 'English (deep)'], ['off', 'Normal robot']].map(([v, l]) => `<option value="${v}"${santaVoice() === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label><label>❄️ Snow and lights on Home <input type="checkbox" data-mc="snow"${cfg.snow !== false ? ' checked' : ''}></label>` : ''}
        <label>🎵 Dhun (jingle) <input type="checkbox" data-mc="jingle"${cfg.jingle !== false ? ' checked' : ''}></label>
        <label>📏 Robot ka size
          <select data-mc="size"><option value="s"${cfg.size === 's' ? ' selected' : ''}>Chhota</option><option value="m"${!cfg.size || cfg.size === 'm' ? ' selected' : ''}>Normal</option><option value="l"${cfg.size === 'l' ? ' selected' : ''}>Bada</option></select></label>
        <label>💡 Page ke hisaab se tips <input type="checkbox" data-mc="tips"${cfg.tips !== false ? ' checked' : ''}></label>
        <label>🎉 Badi khushi (poori screen confetti) <input type="checkbox" data-mc="party"${cfg.party !== false ? ' checked' : ''}></label>
        <button type="button" data-mc="home">🏠 Wapas kone me (default jagah)</button>
        <button type="button" data-mc="hide">🙈 Aaj ke liye robot chhupao (kone me 🤖 se wapas)</button>
        <button type="button" data-mc="today">😴 Aaj ke liye updates band</button>
        <button type="button" data-mc="off">⛔ Robot band karo (old 🎙 button)</button>
        <small>Wapas chalu: Settings → 🔔 Sound → 🤖 Robot dost (ya JARVIS panel → 🤖)</small>
      </div>`;
  // 🔗 v3.125.353 — har khabar ke saath uske related clickable buttons: 🖥️ Live screen · 👤 agent · 🧑‍💼 TL · 🔍 search
  function actsOf(it) {
    if (!it) return [];
    if (Array.isArray(it.acts)) return it.acts;
    const out = [], seen = new Set();
    (it.rows || []).slice(0, 8).forEach((r) => {
      const n = String((r && r.name) || '').trim();
      if (!n || n.length < 3 || seen.has(n.toLowerCase()) || /^(total|sab|all|ff|gv)$/i.test(n) || /^[\d.,%\s-]+$/.test(n)) return;
      seen.add(n.toLowerCase());
      if (out.length < 3) out.push({ t: `👤 ${n.length > 22 ? n.slice(0, 21) + '…' : n}`, k: 'find', v: n, ttl: `${n} — Open in Master search` });
    });
    return out;
  }
  function actsHtml(it) {
    const a = actsOf(it);
    if (!a.length) return '';
    return `<div class="ops-acts mc-acts">${a.map((x, i) => `<button type="button" class="ops-btn${x.k === 'live' ? ' live' : ''}${x.k === 'profile' ? ' mc-prof' : ''}" data-mc="go:${i}" title="${esc(x.ttl || x.t)}">${esc(x.t)}</button>`).join('')}</div>`;
  }
  async function goAct(a) {
    if (!a) return;
    try {
      if (a.k === 'live') {
        if (!FF.liveView && FF.lazy && FF.lazy.inject) await FF.lazy.inject('liveView');
        if (a.u) { if (FF.liveView && FF.liveView.watch) FF.liveView.watch(a.u); else location.hash = '#/home'; } else if (FF.liveView && FF.liveView.watchPublic) FF.liveView.watchPublic(a.v); else location.hash = '#/settings?tab=links';
      } else if (a.k === 'profile') {   // 🎯 v3.125.942 — straight to the Master Search profile (ID + channel + agent/TL)
        location.hash = `#/masterSearch?q=${encodeURIComponent(a.v)}${a.id ? `&id=${encodeURIComponent(a.id)}` : ''}${a.ch ? `&ch=${encodeURIComponent(a.ch)}` : ''}&k=${a.kind === 'tl' ? 'tl' : 'agent'}`;
      } else if (a.k === 'find') {
        location.hash = `#/masterSearch?q=${encodeURIComponent(a.v)}${a.ch ? `&ch=${encodeURIComponent(a.ch)}` : ''}`;
      } else if (a.k === 'hash') {
        location.hash = a.v;
      }
    } catch { /* ignore */ }
  }
  function boardHtml(it0) {
    let it = it0;
    if (it.head && plain(it.head) === plain(it.title)) it = it.view === 'text' ? { ...it, title: 'JARVIS update' } : { ...it, head: '' }; // title and first line are the same words → once
    return `<div class="mc-bh"><span class="mc-ic">${it.icon}</span><b>${esc(it.title)}</b></div>
      <div class="mc-bb">${rowsHtml(it)}${it.foot ? `<div class="mc-foot">${esc(it.foot)}</div>` : ''}${actsHtml(it)}</div>
      <div class="mc-ctl">
        <span class="mc-go">${it.q ? 'Tap → full list' : ''}</span>
        <button type="button" data-mc="sound" title="Bol kar sunao (on/off)">${cfg.sound ? '🔊' : '🔇'}</button>
        <button type="button" data-mc="next" title="Agla update">⏭</button>
        <button type="button" data-mc="menu" title="Robot settings">⚙</button>
        <button type="button" data-mc="close" title="Hide now">✕</button>
      </div>${menuHtml()}`;
  }
  function pageSmartQuestions() {
    const hash = String((typeof location !== 'undefined' && location.hash) || '').toLowerCase();
    if (hash.includes('tagrequest')) {
      return [
        { label: '⏳ Pending requests?', q: 'pending tag requests' },
        { label: '🚚 Aakhri dispatch?', q: 'last dispatch' },
        { label: '🏷️ FASTag total stock?', q: 'stock' }
      ];
    }
    if (hash.includes('complaint')) {
      return [
        { label: '📨 Pending POS cases?', q: 'pending complaints' },
        { label: '✅ Solved complaints?', q: 'solved complaints' }
      ];
    }
    if (hash.includes('target')) {
      return [
        { label: '🎯 Target achieve kisne kiya?', q: 'target achieved' },
        { label: '🏆 Top 5 agents?', q: 'top agents' }
      ];
    }
    if (hash.includes('fastagmapping') || hash.includes('mapping')) {
      return [
        { label: '📦 StockDataa total tags?', q: 'total stock' },
        { label: '🧍 Direct agents count?', q: 'direct agents' }
      ];
    }
    if (hash.includes('npci')) {
      return [
        { label: '🛰️ NPCI status?', q: 'npci status' },
        { label: '🚨 Unusual tags?', q: 'unusual activity' }
      ];
    }
    return [
      { label: '🎯 Aaj ka expected?', q: 'aaj ka expected' },
      { label: '🚀 Top growth agents?', q: 'growth agents' },
      { label: '📦 Zero stock agents?', q: 'zero stock' }
    ];
  }
  function histHtml() {
    const a = histLoad();
    const list = a.length
      ? `<ol class="mc-hist">${a.map((h) => `<li${h.q ? ` data-q="${esc(h.q)}"` : ''} class="m-${esc(h.mood || 'info')}"><span class="mc-hi">${h.icon || '🤖'}</span>
          <span class="mc-n">${esc(h.title)}<small>${h.big ? `<b>${esc(h.big)}</b> ` : ''}${esc(h.head)}</small></span><b class="mc-v">${ago(h.at)}</b></li>`).join('')}</ol>`
      : '<div class="mc-empty">Nothing reported in the last 24 hours.<br>✨ <b>New update</b> press — I will tell you right now!</div>';
    const smartPills = pageSmartQuestions().map((p) => `<button type="button" class="mc-chip-pill" data-q="${esc(p.q)}" title="Poochho: ${esc(p.q)}">💡 ${esc(p.label)}</button>`).join('');
    return `<div class="mc-sheet-pill" aria-hidden="true"></div>
      <div class="mc-bh"><span class="mc-ic">🕘</span><b>Maine kya bataya · 24h</b><small class="mc-cnt">${a.length} unique</small></div>
      <form class="mc-askf" data-mcf="ask"><input type="text" name="q" placeholder="Robot se poochho… (jaise: Rahul ka stock / kal 9 baje yaad dilana)" autocomplete="off"><button type="button" data-mc="mic" title="Bolkar poochho">🎙</button><button type="submit" title="Poochho">➤</button></form>
      <div class="mc-smart-pills"><div class="mc-pills-row">${smartPills}</div></div>
      <div class="mc-quick"><button type="button" data-mc="talk">🎙 Hey JARVIS — talk</button><button type="button" data-mc="wake" title="ON: the mic always listens (more battery). OFF: only when 🎙 is pressed.">${cfg.wake === true ? '🟢 "Hey JARVIS" listening: ON' : '⚪ "Hey JARVIS" listening: OFF'}</button><button type="button" data-mc="todo">📋 Today’s to-dos</button><button type="button" data-mc="rems">⏰ Reminders</button><button type="button" data-mc="badges">🎖 Badges</button></div>
      <div class="mc-bb">${list}</div>
      <div class="mc-ctl wide">
        <button type="button" class="mc-pill" data-mc="ask">🎙 JARVIS se poochho</button>
        <button type="button" class="mc-pill" data-mc="now">✨ New update</button>
        <button type="button" class="mc-pill" data-mc="tower" title="Robot Control Tower — is the robot really working?">🛰 Control Tower</button>
        <button type="button" class="mc-pill" data-mc="follows">📌 Follow-ups</button>
        ${pipWin ? '<button type="button" class="mc-pill pip" data-mc="popin">↩️ Back to the site</button>' : ''}
        <span class="mc-go"></span>
        <button type="button" data-mc="sound" title="Bol kar sunao (on/off)">${cfg.sound ? '🔊' : '🔇'}</button>
        <button type="button" data-mc="menu" title="Robot settings">⚙</button>
        <button type="button" data-mc="close" title="Close">✕</button>
      </div>${menuHtml()}`;
  }

  function onCtl(k, b) {
    if (k === 'sound') {
      cfg.sound = !cfg.sound; save(); b.textContent = cfg.sound ? '🔊' : '🔇';
      if (cfg.sound && current) say(current.say); else stopSpeech();
    } else if (k === 'next') { if (skip) skip('next'); }
    else if (k === 'close') { if (mode === 'hist') closeHist(); else if (skip) skip(); }
    else if (k === 'menu') { const m = board.querySelector('.mc-menu'); if (m) { m.hidden = !m.hidden; layoutBoard(geo(), el.dataset.side || 'left'); } hover = true; }
    else if (k === 'today') { cfg.snoozeDay = today(); save(); if (skip) skip(); closeHist(); }
    else if (k === 'off') { cfg.on = false; save(); if (skip) skip(); closeHist(); applyOn(); }
    else if (k === 'hide') { cfg.hideDay = istToday(); save(); if (skip) skip(); closeHist(); applyOn(); }
    else if (k === 'tower') { closeHist(); if (FF.ops) FF.ops.openTower(); }
    else if (k === 'follows') { closeHist(); if (FF.ops) FF.ops.showFollowList(); }
    else if (k.startsWith('go:')) { hover = true; const src = current || null; const a = actsOf(src)[Number(k.slice(3))]; if (a) goAct(a); if (a && a.k !== 'live' && skip) skip(); }
    else if (k.startsWith('ops:')) { hover = true; const r = k.slice(4), i = r.indexOf(':'); if (FF.ops) FF.ops.act(i < 0 ? r : r.slice(0, i), i < 0 ? '' : r.slice(i + 1), b); }
    else if (k === 'home') { delete cfg.dock; save(); closeHist(); fly([pos, dockPos()], 900); }
    else if (k === 'ask') { closeHist(); openAssistant(); }
    else if (k === 'now') { closeHist(); now(true); }
    else if (k === 'pop') { closeHist(); popOut(); }
    else if (k === 'popin') { closeHist(); popIn(); }
    else if (k === 'mic') { closeHist(); wakeFlow(''); }
    else if (k === 'talk') { closeHist(); wakeFlow(''); }
    else if (k === 'wake') { cfg.wake = !(cfg.wake === true); wakeDenied = false; wakeNoted = false; save(); if (!cfg.wake) wakeStop(); else wakeTick(); b.textContent = cfg.wake ? '🟢 "Hey JARVIS" listening: ON' : '⚪ "Hey JARVIS" listening: OFF'; note(cfg.wake ? '🎙 It will now listen when you say "Hey JARVIS" (the mic will stay on)' : '🔋 Mic band — baat karne ke liye 🎙 dabao'); }
    else if (k === 'todo') { closeHist(); const t = srvItem(/^srv:todo:/); if (t) show(t); else show({ key: 'todo-none', fun: true, mood: 'curious', icon: '📋', title: 'Today\'s to-dos', head: 'The to-do list is not ready yet — let the server data arrive (morning).', view: 'text', stay: 5000 }); }
    else if (k === 'badges') { closeHist(); const t = srvItem(/^srv:badges:/); if (t) show(t); else show({ key: 'bdg-none', fun: true, mood: 'curious', icon: '🎖', title: 'Badges', head: 'No new badge yet.', view: 'text', stay: 5000 }); }
    else if (k === 'rems') { closeHist(); showReminders(); }
    else if (k === 'remdel') { delReminder(b.dataset.id); }
    else if (k === 'tdo') { const st = cfg.todoDone || (cfg.todoDone = {}); const key = `${b.dataset.key}|${b.dataset.i}`; st[key] = !st[key]; save(); b.closest('li').classList.toggle('done', !!st[key]); hover = true; }
  }
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || !t.closest || !t.closest('#ff-mascot')) return;
    if (t.dataset.mc === 'every') { cfg.everySec = Number(t.value) || 10; save(); schedule(); }
    if (t.dataset.mc === 'updates') { cfg.updates = !!t.checked; if (cfg.updates) cfg.snoozeDay = ''; save(); if (!cfg.updates && skip) skip(); schedule(cfg.updates ? 1500 : undefined); }
    if (t.dataset.mc === 'roam') { cfg.roam = !!t.checked; save(); }
    if (t.dataset.mc === 'fun') { cfg.fun = !!t.checked; save(); }
    if (t.dataset.mc === 'santame') { cfg.santaMe = !!t.checked; save(); applyFestival(); place(mode === 'dock' ? dockPos() : pos); }
    if (t.dataset.mc === 'santavoice') { cfg.santaVoice = t.value; cfg.sound = true; save(); if (t.value === 'off') say('नमस्ते, अब मैं अपनी आवाज़ में बोलूँगा।', { force: true }); else santaLaugh(true); }
    if (t.dataset.mc === 'snow') { cfg.snow = !!t.checked; save(); xmasSky(); }
    if (t.dataset.mc === 'jingle') { cfg.jingle = !!t.checked; save(); }
    if (t.dataset.mc === 'size') { cfg.size = ['s', 'm', 'l'].includes(t.value) ? t.value : 'm'; save(); place(mode === 'dock' ? dockPos() : pos); }
    if (t.dataset.mc === 'tips') { cfg.tips = !!t.checked; save(); }
    if (t.dataset.mc === 'party') { cfg.party = !!t.checked; save(); }
  });

  // ---------------------------------------------------------------- 🗣 voice (v3.125.124: sahi Hindi uchcharan)
  // Hindi voice Roman Hinglish ("ne", "kiya", "hai") ko angrezi akshar ki tarah padhti thi → bolne se pehle
  // Devanagari me badlo, naam Title-case, VC4/TL/% ko bol-chaal me; sabse achhi Hindi voice (Natural/Online/Google).
  const HI = {
    ne: 'ने', ki: 'की', ka: 'का', ke: 'के', ko: 'को', hai: 'है', hain: 'हैं', tha: 'था', the: 'थे', thi: 'थी', kiya: 'किया', kiye: 'किए', kar: 'कर', karo: 'करो',
    kare: 'करे', diya: 'दिया', di: 'दी', liya: 'लिया', aaj: 'आज', abhi: 'अभी', naya: 'नया', nayi: 'नई', naye: 'नए', aaya: 'आया', aaye: 'आए', aayi: 'आई',
    wapas: 'वापस', ho: 'हो', hua: 'हुआ', hui: 'हुई', gaya: 'गया', gayi: 'गई', gaye: 'गए', se: 'से', me: 'में', mein: 'में', par: 'पर', aur: 'और', ek: 'एक',
    bhi: 'भी', nahi: 'नहीं', nahin: 'नहीं', kam: 'कम', zyada: 'ज़्यादा', jyada: 'ज़्यादा', months: 'महीने', mahina: 'महीना', din: 'दिन', sirf: 'सिर्फ़',
    badla: 'बदला', badli: 'बदली', badle: 'बदले', kisi: 'किसी', koi: 'कोई', kaun: 'कौन', log: 'लोग', maange: 'माँगे', maanga: 'माँगा', ye: 'ये', yeh: 'यह',
    wo: 'वो', woh: 'वह', is: 'इस', us: 'उस', inko: 'इनको', unko: 'उनको', tak: 'तक', pe: 'पे', jaldi: 'जल्दी', bahut: 'बहुत', achha: 'अच्छा', accha: 'अच्छा',
    sabse: 'सबसे', sab: 'सब', upar: 'ऊपर', neeche: 'नीचे', chal: 'चल', rahe: 'रहे', raha: 'रहा', rahi: 'रही', bacha: 'बचा', khatam: 'ख़त्म', wala: 'वाला',
    wale: 'वाले', wali: 'वाली', aage: 'आगे', peeche: 'पीछे', pichle: 'पिछले', agla: 'अगला', agle: 'अगले', kitne: 'कितने', kitna: 'कितना', hisaab: 'हिसाब',
    dhyaan: 'ध्यान', do: 'दो', lo: 'लो', dekho: 'देखो', chalo: 'चलो', bolo: 'बोलो', mera: 'मेरा', meri: 'मेरी', main: 'मैं', aap: 'आप', aapka: 'आपका',
    tags: 'टैग्स', tag: 'टैग', agents: 'एजेंट्स', agent: 'एजेंट', stock: 'स्टॉक', report: 'रिपोर्ट', update: 'अपडेट', today: 'आज', total: 'टोटल',
    issuance: 'इशुअंस', growth: 'ग्रोथ', team: 'टीम', sheet: 'शीट', data: 'डेटा', online: 'ऑनलाइन', settings: 'सेटिंग्स', user: 'यूज़र', search: 'सर्च',
    request: 'रिक्वेस्ट', dispatch: 'डिस्पैच', all: 'ऑल', last: 'लास्ट', month: 'मंथ', replace: 'रिप्लेस', chassis: 'चेसिस', partner: 'पार्टनर'
  };
  const MON_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
  const MON_EN = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
  // v3.125.130 — insaan jaisi bol-chaal: date pehle ("2026-11-08" → "8 नवंबर", minus nahi), symbols → shabd
  function toSpeech(text) {
    let t = String(text || '').replace(/\p{Extended_Pictographic}️?/gu, ' ');
    const yr = new Date().getFullYear();
    t = t.replace(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, (m, y, mo, d) => `${Number(d)} ${MON_HI[Number(mo) - 1] || ''}${Number(y) !== yr ? ` ${y}` : ''}`)
      .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (m, d, mo, y) => `${Number(d)} ${MON_HI[Number(mo) - 1] || ''}${Number(y) !== yr ? ` ${y}` : ''}`)
      .replace(/\b(\d{1,2})\s(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*\b\.?/gi, (m, d, mo) => `${Number(d)} ${MON_HI[MON_EN[mo.toLowerCase()]]}`)
      .replace(/\b(\d{1,2}):(\d{2})\s?(am|pm)\b/gi, (m, h, mi, ap) => `${/p/i.test(ap) ? (Number(h) >= 6 && Number(h) < 12 ? 'शाम' : 'दोपहर') : 'सुबह'} ${Number(h)} ${Number(mi) ? `बजकर ${Number(mi)} मिनट` : 'बजे'}`).replace(/\bFirst Forward\b/g, 'फ़र्स्ट फ़ॉरवर्ड').replace(/बजे पर/g, 'बजे');
    t = t.replace(/\bVC\s?5\s?\+/gi, 'वी सी 5 प्लस').replace(/\bVC\s?(\d+)/gi, 'वी सी $1').replace(/\bTLs?\b/g, 'टी एल').replace(/\bKYC\b/gi, 'के वाई सी')
      .replace(/\bGV\b/g, 'जी वी').replace(/\bFF\b/g, 'फ़र्स्ट फ़ॉरवर्ड').replace(/\bEIR\b/g, 'ई आई आर')
      .replace(/(\d+)\s?\/\s?din\b/gi, '$1 रोज़').replace(/(\d+)\s?\/\s?(\d+)/g, '$2 में से $1')
      .replace(/(\d)\s?%/g, '$1 प्रतिशत').replace(/~\s?|≈\s?/g, 'लगभग ').replace(/\s→\s|→/g, ' से ')
      .replace(/(^|[\s(,])\+(\d)/g, '$1प्लस $2').replace(/(^|[\s(,])[−–-](\d)/g, '$1माइनस $2')
      .replace(/[·|•]/g, ', ').replace(/\s*:\s+/g, ', ').replace(/\s[–—-]\s/g, ', ');
    // ALL CAPS naam → Title case (warna voice R-A-H-U-L padhti hai)
    t = t.replace(/\b[A-Z]{3,}\b/g, (w) => (/^(IDFC|NHAI|VRN)$/.test(w) ? w.split('').join(' ') : w[0] + w.slice(1).toLowerCase()));
    t = t.split(/(⟪[^⟫]*⟫)/).map((seg) => (seg[0] === '⟪' ? seg.slice(1, -1) : seg.replace(/\b[A-Za-z]+\b/g, (w) => HI[w.toLowerCase()] || w))).join('');
    return t.replace(/\s+([,।.!?])/g, '$1').replace(/(,\s*){2,}/g, ', ').replace(/\s+/g, ' ').trim();
  }
  // 🗣 v3.125.148 — robot ki awaaz chuno: 👩 ladki · 👨 ladka · 🧒 bachcha · ya koi bhi exact voice; speed slider.
  // Sabse natural: Edge me "Microsoft Swara / Madhur Online (Natural)", Mac par "Lekha (Enhanced)", Chrome me "Google हिन्दी".
  const FEMALE = /swara|lekha|kalpana|heera|kiyara|aditi|raveena|veena|neerja|ananya|google\s*(हिन्दी|hindi)|female|woman|priya|isha|sapna|aarohi|kavya|dhwani|neeta|shruti|sonia|soumya/i;
  const MALE = /madhur|hemant|rishi|prabhat|aarav|arjun|kunal|\bmale\b|\bman\b|ravi|rohan|vihaan|aryan|ajay/i;
  const naturalScore = (v) => (/natural|neural/i.test(v.name) ? 0 : /online/i.test(v.name) ? 1 : /enhanced|premium|siri/i.test(v.name) ? 2 : /google/i.test(v.name) ? 3 : 4);
  const genderOf = (v) => (MALE.test(v.name) ? 'male' : FEMALE.test(v.name) ? 'female' : '');
  const PRESET = { auto: { pitch: 1, rate: 0.96 }, female: { pitch: 1, rate: 0.96 }, male: { pitch: 1, rate: 0.95 }, kid: { pitch: 1.5, rate: 1.04 } };
  function voiceList() {
    try {
      return (window.speechSynthesis.getVoices() || []).filter((v) => /^hi([-_]|$)/i.test(v.lang))
        .map((v) => ({ v, uri: v.voiceURI, name: v.name, lang: v.lang, gender: genderOf(v), nat: naturalScore(v) }))
        .sort((a, b) => a.nat - b.nat || a.name.localeCompare(b.name));
    } catch { return []; }
  }
  // preset → voice + pitch/rate (male voice na mile to sabse achhi voice thodi bhaari pitch ke saath)
  function voicePlan() {
    const vc = cfg.voice || {}, preset = PRESET[vc.preset] ? vc.preset : 'auto', L = voiceList();
    let pick = vc.uri && L.find((x) => x.uri === vc.uri);
    let pitch = PRESET[preset].pitch;
    if (!pick) {
      const want = preset === 'male' ? 'male' : preset === 'auto' ? '' : 'female';
      pick = (want && L.find((x) => x.gender === want)) || L.find((x) => x.gender !== 'male') || L[0];
      if (preset === 'male' && pick && pick.gender !== 'male') pitch = 0.78;
    }
    const rate = Number(vc.rate) > 0 ? Number(vc.rate) : PRESET[preset].rate;
    return { voice: pick ? pick.v : null, name: pick ? pick.name : '', nat: pick ? pick.nat : 9, pitch, rate, preset };
  }
  try { if ('speechSynthesis' in window) window.speechSynthesis.getVoices(); } catch { /* ignore */ }
  let talking = false, sayGen = 0;
  // ---------------------------------------------------------------- 🗣️ v3.125.1041: the natural voice (Kokoro, Hindi, a woman)
  //  Made by the Mac copy (POST /api/robot/voice); the live site gets it from there. Not there (Mac off, first download, too slow) → the browser's voice.
  const NV = {
    ctx: null, now: null, offUntil: 0, state: '', kept: new Map(),
    want: () => (cfg.voice || {}).natural !== false && !!(window.AudioContext || window.webkitAudioContext),
    speed: () => Math.max(0.7, Math.min(1.3, Number((cfg.voice || {}).rate) || PRESET.auto.rate)),
    stop() { const n = NV.now; NV.now = null; if (n) { try { n.onended = null; n.stop(); } catch { /* ended */ } } },
    async ask(body, ms) {
      const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
      try {
        const r = await fetch('/api/robot/voice', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: c.signal });
        NV.state = r.headers.get('X-Robot-Voice') || NV.state;
        return r.status === 200 ? await r.arrayBuffer() : null;
      } finally { clearTimeout(t); }
    },
    /** Gets the voice ready before the first line, so that line starts at once. */
    wake() { if (NV.want() && cfg.on && cfg.sound && allowed()) NV.ask({ wake: true }, 8000).catch(() => {}); },
    async clip(part, ms) {
      const k = `${NV.speed()}|${part}`, had = NV.kept.get(k); if (had) return had;
      const raw = await NV.ask({ text: part, speed: NV.speed() }, ms); if (!raw) return null;
      const buf = await new Promise((ok, no) => { const q = NV.ctx.decodeAudioData(raw, ok, no); if (q && q.catch) q.catch(no); });
      NV.kept.set(k, buf); if (NV.kept.size > 24) NV.kept.delete(NV.kept.keys().next().value);
      return buf;
    },
    /** Plays the lines one after the other → how many were said. The next line is made while this one is heard. */
    async play(parts, my) {
      if (Date.now() < NV.offUntil) return 0;
      let i = 0;
      try {
        if (!NV.ctx) NV.ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (NV.ctx.state !== 'running') await Promise.race([NV.ctx.resume(), wait(600)]);
        if (NV.ctx.state !== 'running') return 0;
        const get = (k, ms) => (k < parts.length ? NV.clip(parts[k], ms).catch(() => null) : null);
        let next = get(0, 8000);
        for (; i < parts.length; i++) {
          const buf = await next; if (my !== sayGen) return parts.length;
          if (!buf) { NV.offUntil = Date.now() + (/^(ready|busy|)$/.test(NV.state) ? 15e3 : 60e3); return i; }
          next = get(i + 1, 20000);
          await new Promise((ok) => {
            const n = NV.ctx.createBufferSource(); n.buffer = buf; n.connect(NV.ctx.destination); NV.now = n;
            const t = setInterval(() => { if (my !== sayGen) end(); }, 200), late = setTimeout(() => end(), buf.duration * 1000 + 3000);
            const end = () => { clearInterval(t); clearTimeout(late); if (NV.now === n) NV.stop(); ok(); };
            n.onended = end; n.start();
          });
          if (my !== sayGen) return parts.length;
          if (i < parts.length - 1) await wait(/[,;]$/.test(parts[i]) ? 120 : 300);
        }
      } catch { /* the rest in the browser's voice */ }
      return i;
    }
  };
  setTimeout(() => NV.wake(), 6000);
  function stopSpeech() { sayGen += 1; NV.stop(); try { if (window.speechSynthesis) window.speechSynthesis.cancel(); } catch { /* ignore */ } talking = false; if (el) el.classList.remove('talk'); }
  // insaan jaisa: lambe vaakya comma par tod ke chhote tukde (saans), har tukde ke beech halka viraam
  function chunks(t) {
    const out = [];
    (t.match(/(?:[^।.!?]|\.(?=\d))+[।.!?]*/g) || []).map((x) => x.trim()).filter(Boolean).forEach((sent) => {
      if (sent.length <= 140) { out.push(sent); return; }
      let cur = '';
      sent.split(/,\s+/).map((x, i, A) => (i < A.length - 1 ? `${x},` : x)).forEach((piece) => { if ((cur + ' ' + piece).length > 140 && cur) { out.push(cur.trim()); cur = piece; } else cur += ` ${piece}`; });
      if (cur.trim()) out.push(cur.trim());
    });
    return out;
  }
  // ---------------------------------------------------------------- 🎅 v3.125.1009: Santa's voice (20–26 Dec)
  //  v3.125.1010: he talks like an Indian person — everyday Hindi in the most natural Hindi voice of the device (a man's voice
  //  where there is one, otherwise a little lower), with small openers. Menu: Hindi / English (deep old man) / normal voice.
  const santaVoice = () => { const f = festival(); return f && f.id === 'xmas' ? (['en', 'off'].includes(cfg.santaVoice) ? cfg.santaVoice : 'hi') : 'off'; };
  const SANTA_EN = [/^grandpa.*united states/i, /^grandpa.*(kingdom|english)/i, /^rocko.*united states/i, /(christopher|guy|roger|davis|steffan).*(natural|online)/i, /google uk english male/i, /microsoft (david|mark|george)/i, /^(daniel|ralph|rishi)\b/i];
  function santaEn() {
    let L = []; try { L = (window.speechSynthesis.getVoices() || []).filter((v) => /^en/i.test(v.lang)); } catch { /* ignore */ }
    for (const re of SANTA_EN) { const v = L.find((x) => re.test(x.name)); if (v) return { voice: v, name: v.name, pitch: /^grandpa/i.test(v.name) ? 0.7 : 0.55, rate: 0.84 }; }
    return null;
  }
  function santaHi() {
    const L = voiceList(), best = L.filter((x) => x.nat <= 3), v = best.find((x) => x.gender === 'male') || best[0] || L.find((x) => x.gender === 'male') || L[0];
    return { voice: v ? v.v : null, name: v ? v.name : '', pitch: v && v.gender === 'male' ? 0.92 : 0.72, rate: 0.95 };
  }
  // how a person starts a sentence — not on every line, and never on a warning
  const OPEN = ['अरे सुनो भाई,', 'देखो भाई,', 'अच्छा सुनो,', 'लो जी,', 'हाँ तो,'];
  let openAt = 0;
  function desi(text, it) {
    let t = text;
    if (it && it.grp === 'data-arrival' && (it.rows || []).length) { // this line comes in English from the server
      const r = it.rows.filter((x) => /\d/.test(x.val)).slice(0, 3).map((x) => `${x.name} में ${String(x.val).replace(/^[+]/, '')}`);
      t = r.length ? `नया डेटा आ गया है। ${r.join(', ')} नई एंट्री।` : 'शीट में नया डेटा आ गया है।';
    }
    const calm = it && !it.fun && it.mood !== 'alert' && it.mood !== 'sad' && !/^\s*(नमस्ते|अरे|देखो|वाह|लो |अच्छा|हो,)/.test(t);
    return calm && openAt++ % 2 === 0 ? `${OPEN[(openAt >> 1) % OPEN.length]} ${t}` : t;
  }
  const HINGLISH = /\b(hai|hain|ka|ki|ke|ko|kar|karo|karke|kiya|gaya|gayi|aaj|abhi|nahi|bhai|yaar|kya|kyu|kaise|raha|rahe|rahi|aur|sirf|sabse|poori|wala|wale|mera|tera|roz|din|se|mein|par|lo|dekho|batao)\b/gi;
  function enSpeech(text) {
    return String(text || '').replace(/▲\s?/g, 'up ').replace(/▼\s?/g, 'down ').replace(/\p{Extended_Pictographic}️?/gu, ' ')
      .replace(/\bVC\s?(\d+)\s?\+/gi, 'V C $1 plus').replace(/\bVC\s?(\d+)/gi, 'V C $1').replace(/\bTL(s?)\b/g, 'T L$1').replace(/\bGV\b/g, 'G V').replace(/\bFF\b/g, 'First Forward').replace(/\bEIR\b/g, 'E I R').replace(/\bKYC\b/gi, 'K Y C')
      .replace(/(\d)\s?%/g, '$1 percent').replace(/(\d)\s?\/\s?day\b/gi, '$1 per day').replace(/[~≈]\s?/g, 'about ').replace(/(^|[\s(,])\+(?=\d)/g, '$1plus ').replace(/(^|[\s(,])[−–-](?=\d)/g, '$1minus ').replace(/→/g, ' to ')
      .replace(/\b[A-Z]{4,}\b/g, (w) => w[0] + w.slice(1).toLowerCase()).replace(/[·|•—–]/g, ', ').replace(/\s+([,.!?])/g, '$1').replace(/(,\s*){2,}/g, ', ').replace(/\s+/g, ' ').trim();
  }
  /** What Santa reads from a board, in English. '' when the board is written in Hinglish (→ the Hindi line is used). */
  function santaLine(it) {
    if (!it || it.view === 'quiz') return '';
    const head = plain(it.head) === plain(it.title) ? '' : it.head;
    const txt = [it.title, it.view === 'big' && it.big ? it.big : '', head].filter(Boolean).join('. ');
    if (!txt || /[\u0900-\u097F]/.test(txt) || (txt.match(HINGLISH) || []).length > 1) return '';
    const rows = (it.rows || []).slice(0, 2).map((r) => [r.name, r.val].filter(Boolean).join(', ')).filter((x) => !/[\u0900-\u097F]/.test(x));
    return enSpeech([txt, ...rows].map((x) => String(x).replace(/[.!?\s]+$/, '')).join('. ') + '.');
  }
  let hoAt = 0;
  /** → { parts, plan, ho } for Santa, or null = the usual voice */
  function santaSpeech(text, it) {
    const mode = santaVoice(); if (mode === 'off') return null;
    const en = mode === 'en' ? santaEn() : null, line = en && it ? santaLine(it) : '';
    // one laugh in front of good news, at most every 5 minutes — always in the voice that speaks after it
    const ho = !!it && (/^(fest:|greet)/.test(it.key || '') || ((it.mood === 'happy' || it.mood === 'excited') && Date.now() - hoAt > 5 * 60e3));
    if (ho) hoAt = Date.now();
    if (line) return { parts: chunks(line), plan: en, ho: ho ? 'Ho, ho, ho!' : '' };
    return { parts: chunks(toSpeech(mode === 'hi' ? desi(text, it) : text)), plan: santaHi(), ho: ho ? 'हो, हो, हो!' : '' };
  }
  /** Click / test: the laugh alone */
  function santaLaugh(force) {
    const mode = santaVoice(); if (mode === 'off' || (!cfg.sound && !force) || (talking && !force)) return;
    const en = mode === 'en' ? santaEn() : null;
    say('x', { force: true, ready: en ? { parts: ['Merry Christmas!'], plan: en, ho: 'Ho, ho, ho!' } : { parts: ['मैरी क्रिसमस भाई! सब बढ़िया?'], plan: santaHi(), ho: 'हो, हो, हो!' } });
  }
  function say(text, opts) {
    return new Promise((resolve) => {
      const force = opts && opts.force;
      const act = navigator.userActivation ? navigator.userActivation.hasBeenActive : true;
      const synth = 'speechSynthesis' in window;
      if ((!cfg.sound && !force) || !text || !act || (!synth && !NV.want())) return resolve(false);
      const santa = (opts && opts.ready) || santaSpeech(text, opts && opts.it);
      let parts = santa ? [santa.ho, ...santa.parts].filter(Boolean) : chunks(toSpeech(text));
      if (!parts.length) return resolve(false);
      let left = parts.length, fin = false, poll = 0;
      NV.stop(); const my = ++sayGen; let t0 = Date.now();
      const done = (ok) => { if (fin) return; fin = true; clearInterval(poll); if (my === sayGen) { talking = false; if (el) el.classList.remove('talk'); } resolve(ok !== false && my === sayGen); };
      talking = true; if (el) el.classList.add('talk');
      const browserVoice = () => { try {
        if (!synth) return done(false);
        window.speechSynthesis.cancel();
        const plan = santa ? santa.plan : voicePlan();
        parts.forEach((part, i) => {
          const u = new SpeechSynthesisUtterance(part);
          if (plan.voice) u.voice = plan.voice;
          u.lang = (plan.voice && plan.voice.lang) || 'hi-IN';
          const q = /\?$/.test(part) ? 0.06 : 0;
          u.pitch = Math.max(0.5, Math.min(2, plan.pitch + q));
          u.rate = Math.max(0.6, Math.min(1.4, plan.rate * (i === parts.length - 1 && parts.length > 1 ? 0.97 : 1)));
          u.onend = () => { left -= 1; if (left <= 0) done(); };
          u.onerror = () => { left -= 1; if (left <= 0) done(); };
          if (santa && santa.ho && i === 0) { u.rate = plan.voice && /^hi/i.test(plan.voice.lang) ? 0.78 : 0.62; u.pitch = Math.max(0.5, plan.pitch - 0.12); } // the belly laugh: slower and deeper
          window.speechSynthesis.speak(u);
        });
        poll = setInterval(() => {
          if (my !== sayGen) return done(false);
          const ss = window.speechSynthesis, e0 = Date.now() - t0;
          if (e0 > 1500 && !ss.speaking && !ss.pending) done();
          else if (e0 > 150000) { try { ss.cancel(); } catch { /* ignore */ } done(); }
        }, 400);
      } catch { done(); } };
      if (santa || !NV.want()) return browserVoice();
      try { if (synth) window.speechSynthesis.cancel(); } catch { /* ignore */ }
      NV.play(parts, my).then((said) => {
        if (my !== sayGen) return done(false);
        if (said >= parts.length) return done();
        parts = parts.slice(said); left = parts.length; t0 = Date.now(); browserVoice();
      });
    });
  }


  // ---------------------------------------------------------------- motion
  function geo() {
    const w = win(), vw = w.innerWidth, vh = w.innerHeight, mob = vw < 760;
    const SZ = { s: 0.72, m: 1, l: 1.3 }[cfg.size] || 1; // 📏 v3.125.220 — robot chhota / bada (menu se)
    const W = Math.round((mob ? 62 : 84) * SZ);
    const me = meOn(), H = Math.round(W * (me ? 1.5 : 1.208)), hat = me ? Math.round(W * 0.42) : 0; // Santa Tarun is taller: boots below, hat above
    const BW = Math.min(mob ? 260 : 330, vw - W - 30);
    if (pipWin) return { vw, vh, mob, W, H, BW, minY: 8, maxY: vh - H - 10 };
    return { vw, vh, mob, W, H, BW, minY: (mob ? 64 : 72) + hat, maxY: vh - H - (mob ? 84 : 16) };
  }
  function dockPos() {
    const g = geo(), d = pipWin ? { r: 12, b: 12 } : cfg.dock || { r: g.mob ? 10 : 16, b: g.mob ? 84 : 14 };
    return [Math.max(4, Math.min(g.vw - g.W - 4, g.vw - g.W - d.r)), Math.max(g.minY, Math.min(g.vh - g.H - 4, g.vh - g.H - d.b))];
  }
  const tf = (p, extra) => `translate3d(${Math.round(p[0])}px, ${Math.round(p[1])}px, 0)${extra || ''}`;
  function place(p) { pos = [p[0], p[1]]; if (el) { el.style.setProperty('--w', `${geo().W}px`); el.style.transform = tf(pos); updateHudOrbit(); } }
  const clampP = (g, p) => [Math.max(6, Math.min(g.vw - g.W - 6, p[0])), Math.max(g.minY - 20, Math.min(g.vh - g.H - 6, p[1]))];

  // Raste: arc · zig-zag · loop-de-loop · pehle upar phir side (right→up) · hop-hop
  function path(from, to, style) {
    const g = geo(), [x0, y0] = from, [x1, y1] = to, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    let pts;
    switch (style) {
      case 'zigzag': pts = [from, [x0 + (x1 - x0) * 0.25, my - 90], [x0 + (x1 - x0) * 0.5, my + 70], [x0 + (x1 - x0) * 0.75, my - 70], to]; break;
      case 'loop': { const r = 70, c = [mx, my - 40]; pts = [from, [c[0], c[1] + r]]; for (let i = 1; i <= 6; i++) { const a = Math.PI / 2 + (i * Math.PI) / 3; pts.push([c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]); } pts.push(to); break; }
      case 'up': pts = [from, [x0, g.minY + 10], [x1, g.minY + 10], to]; break;
      case 'hop': pts = [from, [x0 + (x1 - x0) / 3, Math.min(y0, y1) - 110], [x0 + (x1 - x0) * 0.5, Math.max(y0, y1)], [x0 + (x1 - x0) * 2 / 3, Math.min(y0, y1) - 90], to]; break;
      default: pts = [from, [mx, Math.min(y0, y1) - 130], to];
    }
    return pts.map((p) => clampP(g, p));
  }
  // v3.125.1007 — one soft curve through the points, equal steps along it (before: straight lines with sharp corners)
  function curve(pts, n) {
    const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))], fine = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2);
      for (let s = 0; s < 24; s++) {
        const t = s / 24, f = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t);
        fine.push([f(0), f(1)]);
      }
    }
    fine.push(P(pts.length - 1));
    const len = [0]; for (let i = 1; i < fine.length; i++) len.push(len[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
    const all = len[len.length - 1], out = []; let j = 0;
    for (let q = 0; q <= n; q++) {
      const want = all * q / n; while (j < len.length - 2 && len[j + 1] < want) j++;
      const u = Math.min(1, Math.max(0, (want - len[j]) / ((len[j + 1] - len[j]) || 1)));
      out.push([fine[j][0] + (fine[j + 1][0] - fine[j][0]) * u, fine[j][1] + (fine[j + 1][1] - fine[j][1]) * u]);
    }
    return out;
  }
  async function fly(pts, ms) {
    const last = pts[pts.length - 1];
    if (aborted) return;
    if (!el.animate || reduced() || !ms) { place(last); return; }
    const dx = last[0] - pts[0][0];
    el.style.setProperty('--lean', `${Math.max(-14, Math.min(14, dx / 40))}deg`);
    el.classList.add('moving');
    const frames = curve(pts, 48).map((p) => ({ transform: `translate3d(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px, 0)` }));
    const a = el.animate(frames, { duration: ms, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    await Promise.race([new Promise((r) => { a.onfinish = r; a.oncancel = r; }), wait(ms + 400)]); // chhupe tab me animation ruk jaati hai — timeout
    if (aborted) { el.classList.remove('moving'); return; } // masti beech me roki gayi (tab wapas aaya) — purani jagah par mat rakho
    place(last);
    try { a.cancel(); } catch { /* ignore */ }
    el.classList.remove('moving');
  }

  function layoutBoard(g, side) {
    if (pipWin) { // 📌 pop-out: board poori chaudai me robot ke upar — saaf dikhe
      const bw = g.vw - 16;
      board.style.width = `${bw}px`;
      el.dataset.side = 'pip';
      const bh = board.offsetHeight;
      let top = -bh - 6;
      if (pos[1] + top < 8) top = 8 - pos[1];
      board.style.top = `${Math.round(top)}px`;
      board.style.left = `${Math.round(8 - pos[0])}px`;
      stick.style.cssText = 'display:none';
      return;
    }
    board.style.width = `${g.BW}px`;
    el.dataset.side = side;
    const bh = board.offsetHeight;
    // board seene ki height par; screen ke upar se bahar na jaye, neeche bhi na kate
    let bTop = g.W * 0.85 - bh;
    bTop = Math.max(bTop, g.minY - 8 - pos[1]);
    bTop = Math.min(bTop, g.vh - 8 - pos[1] - bh);
    board.style.top = `${Math.round(bTop)}px`;
    board.style.left = side === 'right' ? `${g.W + 10}px` : `${-g.BW - 10}px`;
    // haath (60° upar uthaya, CSS .holding) ka sira — danda yahin se board tak
    const aW = g.W * 0.196, aH = g.W * 0.292, aT = g.W * 0.8064, L = aH * 0.85;
    const px = side === 'right' ? g.W * 0.798 + aW * 0.3 : g.W * 0.006 + aW * 0.7, py = aT + aH * 0.08;
    const hx = side === 'right' ? px + L * 0.866 : px - L * 0.866, hy = py + L * 0.5;
    const bx = side === 'right' ? g.W + 26 : -26, by = Math.min(bTop + bh - 8, Math.max(bTop + 20, g.W * 0.85 - 6));
    const len = Math.hypot(bx - hx, by - hy), ang = Math.atan2(by - hy, bx - hx) * 180 / Math.PI;
    stick.style.cssText = `left:${hx}px;top:${hy}px;width:${len}px;transform:rotate(${ang}deg)`;
  }
  const sideFor = (g) => (pos[0] + g.W / 2 > g.vw / 2 ? 'left' : 'right');

  function typewriter(from) {
    const t = board.querySelector('.mc-type'); if (!t) return Promise.resolve();
    const s = t.dataset.text || '';
    if (reduced()) { t.textContent = s; return Promise.resolve(); }
    return new Promise((r) => {
      let i = Math.max(0, Math.min(s.length - 1, from || 0)); el.classList.add('talk');
      const step = () => { i += 1; t.textContent = s.slice(0, i); if (i < s.length) tw().setTimeout(step, 28); else { t.classList.add('done'); if (!talking) el.classList.remove('talk'); r(); } };
      step();
    });
  }
  function confetti(kind) {
    const fx = el.querySelector('.mc-fx'); if (!fx || reduced()) return;
    const set = kind === 'clap' ? ['👏', '👏', '🎉', '🏆', '⭐'] : kind === 'laugh' ? ['😂', '🤣', 'ha', 'HA', '😆'] : kind === 'sad' ? ['💧'] : kind === 'sleepy' ? ['💤', 'z', 'Z'] : kind === 'alert' ? ['❗', '⚠️'] : kind === 'curious' ? ['❔', '👀'] : ['🎉', '✨', '⭐', '🎊', '💥'];
    const n = kind === 'happy' || kind === 'excited' ? 7 : kind === 'clap' ? 12 : kind === 'laugh' ? 5 : 2;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      s.textContent = pick(set);
      s.style.setProperty('--tx', `${Math.round(rnd(-90, 90))}px`);
      s.style.setProperty('--ty', `${Math.round(rnd(-120, -40))}px`);
      s.style.setProperty('--r', `${Math.round(rnd(-180, 180))}deg`);
      s.style.animationDelay = `${(i * 0.06).toFixed(2)}s`;
      fx.appendChild(s);
      setTimeout(() => s.remove(), 2400);
    }
  }
  function dance(mood, ms) {
    el.dataset.mood = mood;
    el.classList.add('rest');
    confetti(mood);
    if (ms) setTimeout(() => { el.dataset.mood = current ? current.mood : ''; if (!current) el.classList.remove('rest'); }, ms);
  }
  function dot(on) { const d = el && el.querySelector('.mc-dot'); if (d) d.hidden = !on; }

  // ---------------------------------------------------------------- 📌 pop-out: har tab / WhatsApp ke upar
  // Chrome/Edge (desktop) Document Picture-in-Picture: chhoti "always on top" window — robot usme chala jaata
  // hai, to Chrome ke dusre tab, WhatsApp ya kisi bhi app par ho, robot upar tairta + updates batata rahega.
  let pipWin = null, pipClosedByUser = false, leavingPage = false;
  window.addEventListener('pagehide', () => { leavingPage = true; });
  function win() { return (el && el.ownerDocument && el.ownerDocument.defaultView) || window; }
  const pipOk = () => typeof window !== 'undefined' && 'documentPictureInPicture' in window;
  function note(t) { try { if (U.toast) U.toast(t, 'warn'); } catch { /* ignore */ } }
  async function popOut() {
    if (!pipOk()) { note('📌 Pop-out works only in Chrome / Edge (computer)'); return false; }
    if (pipWin) { try { pipWin.focus(); } catch { /* ignore */ } return true; }
    build();
    let w;
    try { w = await window.documentPictureInPicture.requestWindow({ width: 430, height: 620 }); } catch (e) { note('📌 The pop-out did not open — click the robot and try again'); return false; }
    pipWin = w;
    const d = w.document;
    d.documentElement.className = `${document.documentElement.className} mc-pip`.replace('mc-on', '');
    [...document.documentElement.attributes].forEach((a) => { if (/^data-/.test(a.name)) d.documentElement.setAttribute(a.name, a.value); });
    d.title = '🤖 JARVIS — live updates';
    document.querySelectorAll('link[rel="stylesheet"], style').forEach((n) => {
      if (n.tagName === 'LINK') { const l = d.createElement('link'); l.rel = 'stylesheet'; l.href = n.href; d.head.appendChild(l); } else d.head.appendChild(n.cloneNode(true));
    });
    const tip = d.createElement('div'); tip.className = 'mc-tip'; tip.textContent = '🤖 JARVIS live — har tab / app ke upar · band karne ko ✕ (window)'; d.body.appendChild(tip);
    if (skip) skip(); closeHist();
    d.body.appendChild(el);
    d.addEventListener('click', (e) => { if (mode === 'hist' && !el.contains(e.target)) closeHist(); });
    d.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (mode === 'hist') closeHist(); else if (skip) skip(); } });
    w.addEventListener('resize', () => { if (mode === 'dock') place(dockPos()); });
    w.addEventListener('pagehide', () => {
      pipWin = null;
      if (skip) skip();
      document.body.appendChild(el);
      busy = false; mode = 'dock'; el.classList.remove('rest', 'holding', 'moving'); board.classList.remove('in', 'hist');
      place(dockPos()); applyOn();
      cfg.pip = false; save();
      if (!leavingPage) pipClosedByUser = true; // khud band kiya → is page load me dobara apne aap nahi
    });
    cfg.pip = true; save();
    applyOn();
    place(dockPos());
    dance('happy', 1800);
    schedule(2500);
    return true;
  }
  function popIn() { try { if (pipWin) pipWin.close(); } catch { /* ignore */ } }

  // ---------------------------------------------------------------- history board (bot par click)
  async function histSoon() {
    if (!busy) return openHist();
    if (skip) skip('hist');
    let n = 0; while (busy && n++ < 60) await wait(100);
    openHist();
  }
  function openHist() {
    if (busy) return;
    mode = 'hist'; dot(false);
    const g = geo();
    board.innerHTML = histHtml();
    board.classList.add('hist');
    layoutBoard(g, sideFor(g));
    el.classList.add('rest', 'holding'); el.dataset.mood = 'info';
    setTimeout(() => board.classList.add('in'), 30);
  }
  function closeHist() {
    if (mode !== 'hist') return;
    board.classList.remove('in', 'hist');
    el.classList.remove('rest', 'holding'); el.dataset.mood = '';
    mode = 'dock';
  }

  // ---------------------------------------------------------------- announce one update
  // rs = dusre tab se wapas aaye: udna / bolna / history nahi — wahi jagah, wahi board, typing wahin se, bacha hua time
  async function show(it, rs) {
    if (convo && !rs && it && !it.convoOk) return; // baat-cheet chal rahi hai: beech me koi update nahi
    if (busy || !it) return '';
    const sc = santaCls(it); if (sc) it = { ...it, cls: sc };
    busy = true; current = it; build(); closeHist();
    mode = 'show';
    const g = geo();
    el.dataset.mood = 'fly';
    board.innerHTML = boardHtml(it);
    board.classList.remove('in', 'hist', 'instant');
    el.classList.remove('rest', 'talk');
    // jahan hai uske ulti taraf jao — left↔right, kabhi pehle upar
    let goLeft = rs && rs.side ? rs.side === 'right' : pos[0] + g.W / 2 > g.vw / 2;
    board.style.width = `${g.BW}px`;
    const bh = board.offsetHeight || 170;
    const yLo = Math.min(g.maxY, g.minY + bh - g.W * 0.85 + 10);
    // 🧭 roam ON → har update par alag jagah: left / right / top / bottom (pichli jagah not again); board hamesha screen ke andar
    let spot = null;
    if (!rs && !pipWin && cfg.roam !== false) {
      const zones = ['left', 'right', 'top', 'bottom'].filter((z) => z !== cfg.lastZone);
      const z = pick(zones); cfg.lastZone = z; save();
      const fitR = (x) => x + g.W + 10 + g.BW <= g.vw - 6, fitL = (x) => x - g.BW - 10 >= 6;
      let x, y;
      if (z === 'left') { x = 12; y = Math.round(rnd(Math.min(yLo, g.maxY), g.maxY)); }
      else if (z === 'right') { x = g.vw - g.W - 12; y = Math.round(rnd(Math.min(yLo, g.maxY), g.maxY)); }
      else {
        x = Math.round(rnd(12, Math.max(13, g.vw - g.W - 12)));
        y = z === 'top' ? Math.round(rnd(g.minY, g.minY + 40)) : g.maxY;
      }
      // board kis taraf khule: jahan jagah ho (dono me ho to screen ke beech ki taraf)
      let side = x + g.W / 2 > g.vw / 2 ? 'left' : 'right';
      if (side === 'right' && !fitR(x)) side = fitL(x) ? 'left' : 'right';
      else if (side === 'left' && !fitL(x)) side = fitR(x) ? 'right' : 'left';
      if (side === 'right' && !fitR(x)) x = Math.max(6, g.vw - g.W - g.BW - 16);   // chhoti screen — robot ko khisko
      if (side === 'left' && !fitL(x)) x = Math.min(g.vw - g.W - 6, g.BW + 16);
      spot = { rest: [x, Math.max(g.minY, Math.min(g.maxY, y))], side };
      goLeft = side === 'right';   // (old naam: goLeft=true ⇒ board robot ke daayen)
    }
    const still = cfg.roam === false && !rs;   // 🛑 'Idhar-udhar ghoomna' band → robot apni jagah par hi rahe, board wahin khule
    if (still && !pipWin) {   // board robot with, screen ke andar: jis taraf jagah ho (dono me ho to screen ke beech ki taraf)
      const x = pos[0], fitR = x + g.W + 10 + g.BW <= g.vw - 6, fitL = x - g.BW - 10 >= 6;
      const side = fitR && fitL ? (x + g.W / 2 > g.vw / 2 ? 'left' : 'right') : fitR ? 'right' : fitL ? 'left' : (x + g.W / 2 > g.vw / 2 ? 'left' : 'right');
      goLeft = side === 'right';
    }
    const rest = still ? [pos[0], pos[1]] : spot ? spot.rest : pipWin ? dockPos() : rs && rs.fx != null ? [Math.max(6, Math.min(g.vw - g.W - 6, rs.fx * g.vw)), Math.max(g.minY, Math.min(g.maxY, rs.fy * g.vh))] : [goLeft ? 12 : g.vw - g.W - 12, Math.round(rnd(Math.min(yLo, g.maxY), g.maxY))];
    const style = pick(['arc', 'arc', 'up']);
    if (rs || still) place(rest); else await fly(path(pos, rest, style), it.fast || it.fun ? 2000 : 2700);
    layoutBoard(g, pipWin ? 'pip' : goLeft ? 'right' : 'left');
    if (rs) { el.dataset.mood = it.mood || 'happy'; el.classList.add('rest'); } else dance(it.mood);
    if (!rs) { clearTimeout(extSayT); pendSay = null; stopSpeech(); } // purani / extension wali awaaz band — ab sirf isi board ki (resume me awaaz chhedna nahi)
    el.classList.add('holding');
    if (it.cls) el.classList.add(it.cls);
    if (rs) board.classList.add('instant'); // resume: board turant (animation ke bina)
    board.classList.add('in');
    hideBubble(); // v3.125.1007: the board already says it — the bubble above the head repeated the same line
    if (!rs) {
      try { if (it.onShow) it.onShow(); } catch { /* ignore */ }
      if (/^srv:/.test(it.key || '')) { cfg.srvIdx = (Number(cfg.srvIdx) || 0) + 1; save(); }
      if (!it.fun) { histAdd(it); pushRobot(it); } // masti/jokes history / push me nahi
      toExt(it);
    }
    if (rs) {
      // 🎬 dusre tab se wapas: board seedha poora, typing wahin se; bolna nahi (awaaz wahi pehle wali chal rahi hai)
      const t = board.querySelector('.mc-type'), full = t ? (t.dataset.text || '') : '', from = Math.floor((rs.elapsed || 0) / 28);
      if (t && from >= full.length) { t.textContent = full; t.classList.add('done'); } else if (t) { t.textContent = full.slice(0, from); typewriter(from); }
      if (it.view === 'quiz' && rs.ms < 9000) board.classList.add('reveal');
      let reasonR = ''; const endedR = new Promise((res) => { skip = (why) => { reasonR = why || 'skip'; res(); }; });
      await Promise.race([wait(Math.max(1500, rs.ms)), endedR]);
      skip = null; stopSpeech();
      hideBubble();
      board.classList.remove('in'); el.classList.remove('holding', 'rest'); if (it.cls) el.classList.remove(it.cls);
      extEnd(it); el.dataset.mood = 'fly'; await wait(250);
      await fly(path(pos, dockPos(), 'arc'), 1700);
      el.dataset.mood = ''; current = null; busy = false; hover = false; mode = 'dock';
      return reasonR;
    }
    await wait(480); // 🔄 v3.125.151: board poora khul jaye (transition .45s) — tab hi koi awaaz
    let reason = '';
    const ended = new Promise((res) => { skip = (why) => { reason = why || 'skip'; res(); }; });
    if (it.fx) confetti(it.fx);
    if (it.party || (it.fx === 'clap' && /mile|rec|srec|record|champ/.test(it.key || ''))) bigParty(it.key);
    const jk = /record|mile|badges|rec:|clap|champ/.test(it.key || '') || it.fx === 'clap' ? 'record' : /anom|late|stzero|nostock/.test(it.key || '') ? 'alert' : it.mood === 'excited' || it.mood === 'happy' ? 'win' : '';
    const jingled = jk ? jingle(jk) : 0;
    // board dikhte hi typing + bolna saath-saath (dhun bajı ho to uske khatam hone ke baad)
    const spoken = Promise.all([typewriter(), (jingled ? wait(Math.min(jingled, 750)) : Promise.resolve()).then(() => (current === it ? say(it.say, { it }) : false))]).then(async () => {
      if (it.view !== 'quiz') return;
      board.classList.add('quiz-run'); await wait(5000); // ⏳ sochne ka time
      board.classList.add('reveal'); dance('happy'); await say(it.sayAns);
    });
    lastSpoken = spoken;
    const minStay = wait(it.stay || Math.max(10000, String(it.say || '').length * 60)); // kam se kam 10 sec board
    const stay = (async () => { await Promise.all([Promise.race([spoken, wait(25000 + String(it.say || '').length * 110)]), minStay]); while ((hover || convo) && !reason) await wait(500); })();
    await Promise.race([stay, ended]);
    skip = null; stopSpeech(); extEnd(it); hideBubble();
    board.classList.remove('in'); el.classList.remove('holding');
    if (it.cls) el.classList.remove(it.cls);
    el.dataset.mood = 'fly';
    el.classList.remove('rest');
    await wait(250);
    await fly(path(pos, dockPos(), 'arc'), 2000);
    el.dataset.mood = ''; current = null; busy = false; hover = false; mode = 'dock';
    if (reason !== 'next' && !it.fun) dot(true); // history me naya hai
    return reason;
  }

  // ---------------------------------------------------------------- 📡 site ki har khabar (admin feeds)
  //  🔔 notifications (tag requests, search, login, anomaly…) · ⚙️ audit (settings / users / links…) ·
  //  👀 kaun online hai · 🆕 site version — har naya item ek baar board par, history me bhi.
  const AUDIT_TXT = {
    settings_update: '⚙️ Settings badli', user_create: '👤 New user created', user_update: '👤 User update hua', user_delete: '🗑 User hata',
    password_changed: '🔑 Password badla', announcement: '📣 Announcement', backup_export: '💾 Backup export', email_test: '✉️ Test email',
    link_assign: '🔗 Link assign', link_create: '🔗 New link', link_revoke: '⛔ Link revoke', link_toggle: '🔗 Link on/off', link_update: '🔗 Link update',
    live_assist_accept: '🤝 Live assist accept', live_assist_decline: '🙅 Live assist decline', live_assist_end: '🤝 Live assist khatam', live_assist_request: '🆘 Live assist request',
    public_tag_form_config: '📝 Tag form config', saved_view_created: '⭐ Saved view bana', saved_view_deleted: '🗑 Saved view hata',
    tag_request_bulk_status: '🏷 Tag requests bulk status', tag_request_created: '🏷 New tag request', tag_request_deleted: '🗑 Tag request delete',
    tag_request_recovered: '♻️ Tag request restored', tag_request_updated: '🏷 Tag request update', tag_sheet_config: '📄 Tag sheet config', tag_sheet_push: '📤 Tag sheet push'
  };
  const AUD_TWIN = /^tag_request_(created|public_created|from_copy)$/; // these also come as a 🔔 notification → the robot told every request twice
  const emo = (s) => { const m = String(s || '').match(/^\s*(\p{Extended_Pictographic}️?)/u); return m ? m[1] : ''; };
  const noEmo = (s) => String(s || '').replace(/^\s*\p{Extended_Pictographic}️?\s*/u, '');
  const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const tm = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : ''; };
  const queued = new Set();
  function enqueue(it) {
    if (!it || queued.has(it.id)) return; queued.add(it.id);
    // same type ki purani khabar line me ho to hatao — sirf sabse nayi dikhe (purani history me)
    if (it.grp) { for (let i = prio.length - 1; i >= 0; i--) if (prio[i].grp === it.grp) { const old = prio.splice(i, 1)[0]; if (!old.fun) histAdd(old, old.at); } }
    prio.push(it); if (prio.length > 40) prio.splice(0, prio.length - 40);
    if (it.fast) urgentKick();
  }
  // ⚡ v3.125.181 — taaza notification (user activity waghairah): robot jo masti / purani khabar dikha raha ho use chhodkar turant ye bataye
  let kickT = 0;
  function urgentKick() {
    clearTimeout(kickT);
    kickT = setTimeout(() => {
      try {
        if (convo || asking || mode === 'hist' || document.hidden || !cfg.on) return;
        if (busy) { const c = current; if (c && (c.fun || !c.fast) && !/^(ans|wake|alerts):/.test(String(c.key || ''))) { try { abortFun(); } catch { /* ignore */ } if (skip) skip('next'); } else if (!c) { try { abortFun(); } catch { /* ignore */ } } }
        try { timerWin.clearTimeout(timer); } catch { /* ignore */ }
        timerWin = tw(); timer = timerWin.setTimeout(() => tick(true), busy ? 900 : 150);
      } catch { /* ignore */ }
    }, 200);
  }
  // 🔔 v3.125.141 — site / app khulte hi: har type ki SIRF sabse nayi khabar board par; purani (raat wali) seedhe history me.
  //    v3.125.143: 20 min se purani khabar board par nahi aati (history me rehti hai).
  function latestOnly(list, grpOf, timeOf, build) {
    const by = new Map();
    for (const x of list) { const g = grpOf(x); const cur = by.get(g); if (!cur || timeOf(x) >= timeOf(cur)) by.set(g, x); }
    for (const x of list) {
      const it = build(x); it.grp = grpOf(x); it.at = timeOf(x);
      if (by.get(it.grp) === x && Date.now() - it.at < 20 * 60e3) enqueue(it); // sirf abhi ki (20 min) — purani history me
      else histAdd(it, it.at);
    }
  }
  const api = (p) => (FF.auth && FF.auth.api ? FF.auth.api(p) : Promise.reject(new Error('no api')));
  const firstRun = (k) => !cfg[k];
  /** Activity (personal link / employee link) notification → 🖥️ Live screen + jis agent/TL/search went to uska button. */
  function notifActs(x) {
    const a = [], meta = (x && x.meta) || {}, body = String((x && x.body) || '');
    if (meta.publicSessionId) a.push({ t: '🖥️ Live screen', k: 'live', v: meta.publicSessionId, ttl: 'Watch this visitor screen live — see what they are doing' });
    else if (meta.username && !/^public-link$/.test(meta.username) && meta.username !== (FF.auth && FF.auth.user && FF.auth.user.username)) a.push({ t: '🖥️ Live screen', k: 'live', u: meta.username, ttl: `${meta.username} ki screen live dekho — kya kar raha hai` });
    if (meta.entityName) a.push({ t: `${meta.entityKind === 'tl' ? '🧑‍💼' : '👤'} ${meta.entityName}`, k: 'find', v: meta.entityName, ch: meta.entityCh, ttl: `${meta.entityName} kholo` });
    else { const mq = body.match(/"([^"]{2,60})"/); if (mq) a.push({ t: `🔍 ${mq[1]}`, k: 'find', v: mq[1], ttl: `"${mq[1]}" Open in Master search` }); }
    if (meta.personalLinkId) a.push({ t: '🔗 Link', k: 'hash', v: '#/settings?tab=links', ttl: 'Personal links settings' });
    return a.length ? a : undefined;
  }
  /** 📥 v3.125.906 — "New data arrived" notification → robot board: one row per sheet (EIR / StockDataa / Tag Assignment)
   *  with the change and the new total, and a short English voice line built on the server ("1,240 new rows arrived in EIR."). */
  function dataArrivalItem(x, link) {
    const m = (x && x.meta) || {};
    if (!m.dataArrival || !Array.isArray(m.rows) || !m.rows.length) return null;
    const f = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
    const rows = m.rows.slice(0, 5).map((r) => {
      const d = Number(r.delta) || 0;
      return { name: String(r.name || r.source || ''), sub: String(r.sub || ''), val: d ? `${d > 0 ? '+' : '−'}${f(Math.abs(d))}` : 'updated', tone: d < 0 ? 'down' : d > 0 ? 'up' : 'chip' };
    });
    const total = m.rows.reduce((a, r) => a + Math.max(0, Number(r.delta) || 0), 0);
    return {
      id: `n:${x.id}`, key: `notif:${x.id}`, grp: 'data-arrival', mood: 'excited', icon: '📥', acts: [], // sheet names are not agents → no 👤 button repeating the row
     
      title: 'New data arrived', head: total ? `${f(total)} new rows/tags across ${m.rows.length} sheet${m.rows.length > 1 ? 's' : ''}` : 'Sheets were updated',
      view: 'list', rows, foot: `🔔 ${tm(x.createdAt)}`,
      say: clip(String(m.voice || `${noEmo(x.title)}.`), 220), q: link && link[0] === '#' ? link : '@notif', fast: true
    };
  }
  // 🔔 v3.125.907 — stock out / EIR late / new agents in Sheet4: a list card from meta.alertCard + its own clear voice
  function alertCardItem(x, link) {
    const m = (x && x.meta) || {}, c = m.alertCard;
    if (!c || !Array.isArray(c.rows) || !c.rows.length) return null;
    const tones = new Set(['up', 'down', 'chip']);
    const rows = c.rows.slice(0, 6).map((r) => ({ name: String(r.name || ''), sub: String(r.sub || ''), val: String(r.val || ''), tone: tones.has(r.tone) ? r.tone : 'chip' }));
    return {
      id: `n:${x.id}`, key: `notif:${x.id}`, grp: 'data-alert', mood: x.type === 'alert' ? 'alert' : 'excited', icon: emo(x.title) || '🔔',
      title: clip(String(c.title || noEmo(x.title)), 46), head: clip(String(c.head || x.body || ''), 160),
      view: 'list', rows, foot: `🔔 ${tm(x.createdAt)}`,
      say: clip(String(m.voice || `${noEmo(x.title)}.`), 220), q: link && link[0] === '#' ? link : '@notif', fast: true
    };
  }
  // 🎯 v3.125.942 — "👤 Name · GV Direct update" card: same look, plus Class · Type (New / Replacement / Chassis) · Commission
  //    boxes (from meta.tags, GV direct agents) and an "Open profile" button straight to the Master Search profile.
  const TYPE_TONE = { New: ['#dcfce7', '#166534'], Replacement: ['#fef3c7', '#92400e'], Chassis: ['#e2e8f0', '#0f172a'] };
  const CLS_TONE = { VC4: '#2563eb', VC5: '#0f766e', VC6: '#0891b2', VC7: '#059669', VC8: '#65a30d', VC9: '#ca8a04', VC10: '#d97706', VC11: '#ea580c', VC12: '#c72f72', VC13: '#b45309', VC14: '#0d9488', VC15: '#1d4ed8', VC16: '#475569', VC20: '#1e3a8a' };
  function entityItem(x, link) {
    const m = (x && x.meta) || {};
    if (m.source !== 'entity-update' || !m.entityName) return null;
    const tags = Array.isArray(m.tags) ? m.tags.filter((t) => t && t.cls) : [];
    const f = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN');
    let boxes = '';
    if (tags.length) {
      const cnt = (key) => { const o = {}; tags.forEach((t) => { o[t[key]] = (o[t[key]] || 0) + 1; }); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
      const many = tags.length > 1;
      const chip = (bg, col, txt) => `<span class="mc-ec" style="background:${bg};color:${col}">${esc(txt)}</span>`;
      const clsH = cnt('cls').map(([k, n]) => chip(CLS_TONE[k] || '#475569', '#fff', many ? `${k} ×${n}` : k)).join('');
      const typH = cnt('type').map(([k, n]) => { const t = TYPE_TONE[k] || TYPE_TONE.New; return chip(t[0], t[1], many ? `${k} ×${n}` : k); }).join('');
      const comm = tags.reduce((a, t) => a + (Number(t.comm) || 0), 0);
      boxes = `<div class="mc-eb"><div class="mc-ebx"><small>Class</small><div>${clsH}</div></div><div class="mc-ebx"><small>Type</small><div>${typH}</div></div>${comm > 0 ? `<div class="mc-ebx mc-ebc"><small>Commission</small><b>₹${f(comm)}</b></div>` : ''}</div>`;
    }
    const kind = m.entityKind === 'tl' ? 'tl' : 'agent', ch = m.entityCh || '';
    const head = clip(x.body || x.title, 160);
    const t0 = tags[0];
    const sayX = t0 ? ` ${t0.cls}, ${t0.type === 'New' ? 'naya' : t0.type === 'Replacement' ? 'replacement' : 'chassis'} tag${tags.reduce((a, t) => a + (Number(t.comm) || 0), 0) > 0 ? `, commission ${f(tags.reduce((a, t) => a + (Number(t.comm) || 0), 0))} rupaye` : ''}.` : '';
    return {
      id: `n:${x.id}`, key: `notif:${x.id}`, mood: 'excited', icon: kind === 'tl' ? '🧑‍💼' : '👤',
      title: clip(noEmo(x.title), 46) || m.entityName, head, view: boxes ? 'html' : 'text', html: boxes, foot: `🔔 ${tm(x.createdAt)}`,
      say: clip(t0 ? `${noEmo(x.title)}.${sayX}` : `${noEmo(x.title)}. ${noEmo(x.body || '')}.`, 240), q: link && link[0] === '#' ? link : '@notif', fast: true,
      acts: [{ t: '👤 Open profile', k: 'profile', v: m.entityName, id: m.entityId || '', ch, kind, ttl: `${m.entityName} — open the full profile in Master Search` }]
    };
  }
  // ⚡ v3.125.352 — notifications (link open / search / tab…) har ~3s me; naya aate hi robot turant bole
  let notifBusy = false;
  async function pollNotifs() {
    if (notifBusy || !allowed() || !cfg.on || document.hidden || convo || botOff()) return;
    notifBusy = true;
    const cutoff = Date.now() - 30 * 60e3;
    try {
      const last = Date.parse(cfg.lastNotif || '') || 0;
      const r = await api('/api/notifications' + (last ? `?since=${encodeURIComponent(cfg.lastNotif)}` : ''));
      const fresh = (r && r.items || []).filter((x) => { const t = Date.parse(x.createdAt) || 0; return t > last && (last || t > cutoff); })
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
      const top = (r && r.items || []).reduce((m, x) => Math.max(m, Date.parse(x.createdAt) || 0), last);
      if (top) cfg.lastNotif = new Date(top).toISOString();
      latestOnly(fresh, (x) => `n|${x.type || ''}|${noEmo(x.title)}|${(x.meta && (x.meta.username || x.meta.publicSessionId)) || ''}`, (x) => Date.parse(x.createdAt) || 0, (x) => {
        const ic = emo(x.title) || '🔔';
        const link = x.meta && x.meta.link ? String(x.meta.link) : '';
        const arr = dataArrivalItem(x, link);   // 📥 v3.125.906 — new EIR / StockDataa / Tag Assignment data: one row per sheet + clear voice
        if (arr) return arr;
        const ent = entityItem(x, link);   // 🎯 v3.125.942 — direct agent / TL update: class · type · commission + Open profile
        if (ent) return ent;
        const card = alertCardItem(x, link);
        if (card) return card;
        return {
          id: `n:${x.id}`, key: `notif:${x.id}`, mood: /delete|fail|error|alert|drop|girawat|⚠|❌|🚨/i.test(x.title + x.type) ? 'alert' : x.type === 'search' ? 'curious' : 'excited',
          icon: ic, title: clip(noEmo(x.title), 46) || 'New alert', head: clip(x.body || x.title, 160), view: 'text', foot: `🔔 ${tm(x.createdAt)}`,
          say: clip(`${noEmo(x.title)}. ${x.body || ''}`, 220), q: link && link[0] === '#' ? link : '@notif', fast: true,
          acts: notifActs(x)
        };
      });
      cfg.notifInit = 1;
    } catch { /* login nahi */ } finally { notifBusy = false; }
  }
  // v3.125.940 — robot switched off from the corner menu → no polling at all (saves network + CPU)
  function botOff() { const h = document.documentElement.classList; return h.contains('sr-on') && !h.contains('sr-robot'); }
  // 🕒 v3.125.1020 — came / left with the times (server: visit-log.js, both sites)
  const stay = (ms) => { const m = Math.round(ms / 60e3); return m < 1 ? '<1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
  const clock = (t) => new Date(t).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }).toUpperCase();
  function visitDay(visits) { // user → { n, on, in, out, ms, earlier } — visits at both sites at one moment count once
    const by = new Map(); visits.slice().sort((a, b) => a.in - b.in).forEach((x) => { const o = by.get(x.u) || by.set(x.u, { u: x.u, n: x.n || x.u, runs: [] }).get(x.u), l = o.runs[o.runs.length - 1]; if (l && x.in <= l.out) { l.out = Math.max(l.out, x.out); l.on = l.on || x.on; } else o.runs.push({ in: x.in, out: x.out, on: !!x.on }); });
    return [...by.values()].map((o) => { const l = o.runs[o.runs.length - 1]; return { ...o, on: l.on, in: l.in, out: l.out, ms: o.runs.reduce((n, x) => n + x.out - x.in, 0) }; });
  }
  function visitCards(visits) {
    const all = visitDay(visits), on = all.filter((x) => x.on).sort((a, b) => b.in - a.in), gone = all.filter((x) => !x.on).sort((a, b) => b.out - a.out), sig = on.map((x) => x.u).sort().join('|'); if (sig === (cfg.visitSig || '')) return;
    const prev = new Set(String(cfg.visitSig || '').split('|').filter(Boolean)), came = on.filter((x) => !prev.has(x.u)), left = gone.filter((x) => prev.has(x.u) && Date.now() - x.out < 20 * 60e3); cfg.visitSig = sig;
    const range = (x) => `${clock(x.in)} to ${clock(x.out)}`, before = (x) => { const e = x.runs[x.runs.length - 2]; return e ? ` · earlier ${range(e)}` : ''; };
    const onRow = (x) => ({ name: x.n, sub: `Came ${clock(x.in)}${before(x)}`, val: `🟢 ${stay(Date.now() - x.in)}`, tone: 'chip' }), goneRow = (x) => ({ name: x.n, sub: `${range(x)}${x.runs.length > 1 ? ` · ${x.runs.length} visits today` : ''}`, val: stay(x.out - x.in), tone: 'chip' });
    const names = (L) => `${L.slice(0, 2).map((x) => x.n).join(', ')}${L.length > 2 ? ` +${L.length - 2}` : ''}`, foot = `Online now: ${on.length} · today: ${all.length} ${all.length === 1 ? 'person' : 'people'}`, common = { view: 'list', foot, q: '#/settings?tab=visits', fast: true };
    if (left.length) enqueue({ ...common, id: `pl:${sig}:${Date.now()}`, key: `left:${left.map((x) => x.u + x.out).join('|')}`, mood: 'info', icon: '👋', title: 'Who left the site', head: `${names(left)} left at ${clock(left[0].out)}`, rows: [...left.map(goneRow), ...on.map(onRow)].slice(0, 5), say: `${left.slice(0, 3).map((x) => nm(x.n)).join(', ')} साइट से चले गए।` });
    if (came.length) enqueue({ ...common, id: `p:${sig}:${Date.now()}`, key: `online:${came.map((x) => x.u + x.in).join('|')}`, mood: 'happy', icon: '👀', title: 'Who came to the site', head: `${names(came)} came at ${clock(came[0].in)}`, rows: [...came.map(onRow), ...on.filter((x) => !came.includes(x)).map(onRow), ...gone.map(goneRow)].slice(0, 5), say: `${came.slice(0, 3).map((x) => nm(x.n)).join(', ')} अभी साइट पर आए हैं।` });
  }
  async function pollFeeds() {
    if (!allowed() || !cfg.on || document.hidden || convo || botOff()) return;
    const cutoff = Date.now() - 30 * 60e3; // pehli baar: sirf pichle 30 min ka
    await pollNotifs();
    // ⚙️ audit (admin)
    try {
      const r = await api('/api/audit');
      const last = Date.parse(cfg.lastAudit || '') || 0;
      const fresh = (r && r.entries || []).filter((x) => { const t = Date.parse(x.at) || 0; return !AUD_TWIN.test(x.action || '') && t > last && (last || t > cutoff); })
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
      const top = (r && r.entries || []).reduce((m, x) => Math.max(m, Date.parse(x.at) || 0), last);
      if (top) cfg.lastAudit = new Date(top).toISOString();
      latestOnly(fresh, (x) => `a|${x.action}|${x.target || ''}`, (x) => Date.parse(x.at) || 0, (x) => {
        const lbl = AUDIT_TXT[x.action] || `⚙️ ${String(x.action || 'change').replace(/_/g, ' ')}`;
        return {
          id: `a:${x.at}:${x.action}:${x.target}`, key: `audit:${x.at}:${x.action}`, mood: /delete|revoke|decline/.test(x.action) ? 'alert' : 'info',
          icon: emo(lbl) || '⚙️', title: noEmo(lbl), head: clip(`${x.actor || 'koi'} ne ${x.target ? `"${x.target}" ` : ''}${noEmo(lbl).toLowerCase()}${x.note ? ` — ${x.note}` : ''}`, 160),
          view: 'text', foot: `📜 Audit · ${tm(x.at)}`, say: clip(`${x.actor || 'Kisi'} ne ${noEmo(lbl)}. ${x.note || ''}`, 200), q: '#/settings?tab=audit', fast: true
        };
      });
      cfg.auditInit = 1;
    } catch { /* admin nahi */ }
    // 👀 online log (sirf jab list badle)
    try {
      const r = await api('/api/presence'); presCache = { at: Date.now(), people: (r && r.people) || [], visits: (r && r.visits) || [] };
      visitCards((r && r.visits) || []);
    } catch { /* admin only */ }
    // 🆕 site version
    try {
      const r = await api('/api/version');
      const v = r && r.version ? String(r.version) : '';
      if (v && cfg.lastVer && v !== cfg.lastVer) {
        enqueue({ id: `v:${v}`, key: `ver:${v}`, mood: 'excited', icon: '🚀', title: 'Site update arrived!', head: `New version live: ${v.replace(/^apnapayment-/, '')} — refresh the page to get the new features`, view: 'text', say: 'साइट का नया वर्ज़न आ गया है। एक बार रिफ्रेश कर लो।', q: '', fast: true });
      }
      if (v) cfg.lastVer = v;
    } catch { /* ignore */ }
    save();
  }

  // ---------------------------------------------------------------- 🧠 v3.125.146: server ke 100+ updates site ke robot par bhi
  const srvCache = { at: 0, items: [] };
  async function refreshSrv() {
    if (!allowed() || Date.now() - srvCache.at < 8 * 60e3) return;
    try { const r = await api('/api/robot/feed'); if (r && Array.isArray(r.items)) { srvCache.items = r.items; srvCache.at = Date.now(); } } catch { /* ignore */ }
  }
  function srvToItem(x) {
    const title = String(x.title || '').replace(/^🤖\s*/, '').replace(/^✅ Sahi \(GV ke saath\) · /, '');
    const icon = emo(title) || '🤖', t2 = noEmo(title);
    const lines = String(x.body || '').split('\n').filter(Boolean);
    const isTodo = /^srv:todo:/.test(x.key);
    const whyL = new Map(); // "🔎 wajah" line → upar wali row ka sub
    lines.forEach((l, i) => { if (/^\s*🔎/u.test(l) && i > 0) whyL.set(lines[i - 1], l.trim()); });
    const bullets = lines.filter((l) => /^(•|\d+\.|⭐|🏆|🚗|🚐|🚛|🔻|🔺)/u.test(l.trim()));
    const other = lines.filter((l) => !bullets.includes(l) && !/^\s*🔎/u.test(l));
    const rows = bullets.slice(0, 7).map((l) => {
      const t = l.replace(/^(•|\d+\.)\s*/, '').trim(), i = t.lastIndexOf(' — '), why = whyL.get(l) || '';
      return i > 0 ? { name: t.slice(0, i), sub: why, val: t.slice(i + 3), tone: /-\d|neeche|0 par|khatam/.test(t) ? 'down' : 'up' } : { name: t, sub: why, val: '', tone: 'chip' };
    });
    const mood = /🚨|📉|😴|⛽|🚫|🪦|🧭|kam/.test(title) ? 'alert' : /🚀|🏅|💯|🎯|🥇|🎖|👑|🔙|🎈/.test(title) ? 'excited' : 'info';
    const sayLines = [t2, ...other.slice(0, 2), ...bullets.slice(0, 3).map((l) => l.replace(/^(•|\d+\.)\s*/, ''))].join('. ');
    if (isTodo) return { key: x.key, mood: 'info', icon: '📋', title: t2, head: 'Ek-ek karke tick karte jao ✔', view: 'todo', todo: lines.map((l) => l.replace(/^\d+\.\s*/, '')), say: sayLines, q: '', stay: 14000 };
    return { key: x.key, mood, icon, title: t2.slice(0, 60), head: other.join(' · ').slice(0, 170) || t2, view: rows.length ? 'list' : 'text', rows, say: sayLines, q: x.link && x.link[0] === '#' ? x.link : '' };
  }
  const srvItem = (re) => { const x = (srvCache.items || []).find((i) => re.test(i.key)); return x ? srvToItem(x) : null; };
  BUILDERS.push(...Array.from({ length: 12 }, (_, k) => function srvFeed() {
    // har baari 12 me se ek slot → rotation me server ke saare updates dheere-dheere aate rahen
    const L = srvCache.items || [];
    if (!L.length) return null;
    const pos = ((Number(cfg.srvIdx) || 0) + k) % L.length;
    return srvToItem(L[pos]);
  }));
  // ---------------------------------------------------------------- 💬 robot se poochho + ⏰ reminders
  function parseReminder(q) {
    const t = q.toLowerCase();
    if (!/(yaad|remind|reminder|याद)/.test(t)) return null;
    const now = new Date();
    let at = null;
    const rel = t.match(/(\d+)\s*(min|minute|mint|ghante|ghanta|hour|hr|din|day)/);
    if (rel) { const n = Number(rel[1]), u = rel[2]; at = Date.now() + n * (/^min|mint/.test(u) ? 60e3 : /din|day/.test(u) ? 864e5 : 3600e3); }
    const tm = t.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(baje|bje|am|pm|o'?clock)/);
    if (tm) {
      let h = Number(tm[1]); const mi = Number(tm[2] || 0);
      if (/pm/.test(tm[3]) && h < 12) h += 12;
      if (/shaam|sham|raat|evening|night/.test(t) && h < 12) h += 12;
      if (/dopahar|dopher|afternoon/.test(t) && h < 6) h += 12;
      const d = new Date(now); d.setHours(h, mi, 0, 0);
      if (/kal|tomorrow/.test(t)) d.setDate(d.getDate() + 1);
      else if (/parso/.test(t)) d.setDate(d.getDate() + 2);
      else if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
      at = d.getTime();
    } else if (!rel && /kal|tomorrow/.test(t)) { const d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); at = d.getTime(); }
    if (!at) return null;
    const text = q.replace(/\b(kal|aaj|parso|subah|shaam|sham|dopahar|raat|baje|bje|mujhe|yaad\s*dila(na|o|dena)?|remind( me)?|reminder|ko)\b/gi, ' ').replace(/\d+\s*(min|minute|ghante|ghanta|hour|din)\s*(baad)?/gi, ' ').replace(/\d{1,2}([:.]\d{2})?\s*(am|pm)?/gi, ' ').replace(/\s+/g, ' ').trim() || q;
    return { at, text };
  }
  // jawab ka board-item (site ke robot aur extension dono ke liye)
  // 🔤 v3.125.159 — Hindi (Devanagari) bolna → Latin Hinglish, taaki har sawaal samjhe (mic hi-IN me Devanagari likhta hai)
  const DV_WORDS = [
    ['रन रेट', 'run rate'], ['रनरेट', 'run rate'], ['अंदाज़ा', 'andaza'], ['अंदाजा', 'andaza'], ['अनुमान', 'andaza'], ['टोटल', 'total'], ['कुल', 'total'], ['महीने', 'months'], ['महीना', 'months'], ['मंथ', 'month'], ['नवंबर', 'november'], ['नवम्बर', 'november'],
    ['स्टॉक', 'stock'], ['खत्म', 'khatam'], ['डिस्पैच', 'dispatch'], ['इनएक्टिव', 'inactive'], ['टॉप', 'top'], ['एजेंट्स', 'agents'], ['एजेंट', 'agent'], ['टीएल', 'tl'], ['टी एल', 'tl'], ['केवाईसी', 'kyc'], ['केवायसी', 'kyc'],
    ['परफॉर्मेंस', 'performance'], ['परफारमेंस', 'performance'], ['खोलो', 'kholo'], ['खोल दो', 'kholo'], ['खोलिए', 'kholo'], ['सेटिंग्स', 'settings'], ['सेटिंग', 'settings'], ['आवाज़', 'awaaz'], ['आवाज', 'awaaz'], ['बंद', 'band'], ['चालू', 'chalu'], ['आज', 'aaj'], ['कल', 'kal'], ['चुप', 'chup'],
    ['काम', 'kaam'], ['सिंह', 'singh'], ['सिंघ', 'singh'], ['माल', 'maal'], ['हाई', 'high'], ['मीडियम', 'medium'], ['डी ग्रोथ', 'degrowth'], ['टीओ 2', 'to2'], ['सौ', 'sau'], ['ज़ीरो', 'zero'], ['जीरो', 'zero'], ['नंबर वन', 'number one'],
    ['क्या', 'kya'], ['कितना', 'kitna'], ['कितने', 'kitne'], ['कितनी', 'kitni'], ['बताओ', 'batao'], ['बताइए', 'batao'], ['बताएं', 'batao'], ['बता दो', 'batao'], ['दिखाओ', 'dikhao'], ['कौन', 'kaun'], ['सबसे', 'sabse'], ['ज्यादा', 'zyada'], ['ज़्यादा', 'zyada'], ['कम', 'kam'], ['है', 'hai'], ['हैं', 'hain'], ['का', 'ka'], ['की', 'ki'], ['के', 'ke'], ['में', 'me'], ['पर', 'par'], ['और', 'aur'],
    ['इश्यू', 'issuance'], ['इशू', 'issuance'], ['टैग्स', 'tags'], ['टैग', 'tag'], ['गिरावट', 'degrowth'], ['डीग्रोथ', 'degrowth'], ['ग्रोथ', 'growth'], ['जीवी', 'gv'], ['जी वी', 'gv'], ['फर्स्ट फॉरवर्ड', 'first forward'], ['फर्स्ट फारवर्ड', 'first forward'], ['एफएफ', 'ff'],
    ['रिमाइंडर', 'reminder'], ['याद दिलाना', 'yaad dilana'], ['कमीशन', 'commission'], ['चेसिस', 'chassis'], ['वीसी', 'vc'], ['कैसे', 'kaise'], ['कहाँ', 'kahan'], ['कहां', 'kahan'], ['मदद', 'madad'], ['धन्यवाद', 'dhanyawad'], ['शुक्रिया', 'shukriya'], ['थैंक यू', 'thank you'], ['हेल्प', 'help'], ['पेज', 'page'], ['टैब', 'tab']
  ].sort((a, b) => b[0].length - a[0].length);
  const DV_V = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऋ': 'ri' };
  const DV_M = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ृ': 'ri' };
  const DV_C = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'f', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'ळ': 'l', 'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f' };
  // spoken Hindi spelling → the spelling the questions are written in
  const DV_FIX = { tim: 'team', time: 'time', riport: 'report', chahie: 'chahiye', bhejun: 'bheju', nanbar: 'number', nambar: 'number', opan: 'open', vhatsaep: 'whatsapp', vhatsep: 'whatsapp', raink: 'rank', korporeshan: 'corporation', ofis: 'office', pichhale: 'pichle', pichhala: 'pichla', pichhe: 'peeche', roj: 'roz', prayoriti: 'priority', praioriti: 'priority', ded: 'dead', nahin: 'nahi', achchha: 'accha', achchhi: 'acchi', klas: 'class', vaij: 'wise', vaiz: 'wise', riplesament: 'replacement', riplesment: 'replacement', kuchh: 'kuch', brifing: 'briefing', hom: 'home', jok: 'joke', gud: 'good', bay: 'bye', rahane: 'rehne', rikvest: 'request', apruval: 'approval', matalab: 'matlab', pahala: 'pehla', pahale: 'pehle', dusara: 'doosra', dusare: 'doosre', tisara: 'teesra', tisare: 'teesre', vala: 'wala', vale: 'wale', vali: 'wali', vapas: 'wapas', taraget: 'target', parason: 'parso', ektiv: 'active', kamarshiyal: 'commercial', khatm: 'khatam', huaa: 'hua', planar: 'planner', mastar: 'master', sarch: 'search', kantekt: 'contact', kaul: 'call', kol: 'call', saptah: 'hafte', yad: 'yaad', bhul: 'bhool', thik: 'theek', direkt: 'direct', nae: 'naye', aedres: 'address', dushaman: 'dushman', eport: 'report' };
  function devaWord(w) {
    let o = '', ch = [...w.normalize('NFC')];
    for (let i = 0; i < ch.length; i++) {
      const c = ch[i], nx = ch[i + 1];
      if (DV_C[c] !== undefined) {
        o += DV_C[c];
        if (nx === '़') { i++; }
        const n2 = ch[i + 1];
        if (n2 === '्') { i++; continue; }
        if (n2 && (DV_M[n2] !== undefined)) continue;
        if (n2 === 'ं' || n2 === 'ँ' || n2 === 'ः') { o += 'a'; continue; }
        if (n2 && DV_C[n2] !== undefined) o += 'a'; else if (n2) o += 'a'; // beech ka akshar: schwa; shabd ke ant me nahi
      } else if (DV_V[c] !== undefined) o += DV_V[c];
      else if (DV_M[c] !== undefined) o += DV_M[c];
      else if (c === 'ं' || c === 'ँ') o += 'n';
      else if (c === 'ः') o += 'h';
      else if (c === '्' || c === '़' || c === '।') o += c === '।' ? ' ' : '';
      else o += c;
    }
    return o;
  }
  function deva(q) {
    let t = String(q || '');
    if (!/[ऀ-ॿ]/.test(t)) return t;
    t = ` ${t} `;
    t = t.replace(/[।,.!?]/g, ' ').replace(/\s+/g, ' ');
    DV_WORDS.forEach(([h, l]) => { t = t.split(` ${h} `).join(` ${l} `); }); // sirf poora shabd — naam ke andar ka 'के' nahi
    DV_WORDS.forEach(([h, l]) => { t = t.split(` ${h} `).join(` ${l} `); }); // saath-saath wale shabd (doosri baar)
    return t.split(/(\s+)/).map((w) => (/[ऀ-ॿ]/.test(w) ? ((o) => DV_FIX[o] || o)(devaWord(w)) : w)).join('').replace(/\b(is|us|in|un|kis|kin|jis)a([kn])([aieo])\b/g, '$1$2$3').replace(/\b(bhej|kar|dekh|mil|jaan)an([aei])\b/g, '$1n$2').replace(/\s+/g, ' ').trim();   // इसको → isko, किसका → kiska
  }
  // 👤 v3.125.166 — sawaal me kisi agent / TL ka naam ho (kaise bhi bola ho) → usi ka card
  const skel = (w) => { const x = String(w || '').toLowerCase().replace(/w/g, 'v').replace(/ph/g, 'f').replace(/z/g, 'j').replace(/ee/g, 'i').replace(/oo/g, 'u'); return x[0] + x.slice(1).replace(/[aeiouyh]/g, '').replace(/(.)\1+/g, '$1'); };
  const Q_STOP = new Set('stock total kitna kitne kitni hai hain ka ki ke ko pas paas pass me mein par aur ya is us ye wo kya kaun batao bata bataiye dikhao issuance issue tag tags agent agents tl team leader aaj kal month months mahina abhi tak sabse zyada jyada kam top best run rate andaza dispatch need kyc growth degrowth commission target wala wale hua hue kiya kitna the tha se liye mujhe mera meri ab bhi nahi haan gems hey hii hello please sir ji bhai ok gv ff first forward partner site pura poora sara saara kul overall last pichle inactive active report data number count list all sab sabka unka uska iska apna apne hamara summary scoreboard hisab record settings setting page kholo help madad november nov day din best wrong vrn chassis replacement reminder performance home awaaz sound band chalu expected projection forecast speed khatam wapas kaise kahan kab kyun kyon hone vala wala hoga raha rahe rahi chahiye bhejna maal kiski kiska kiske kisko kisne kiskee kaunsa kaunsi konsi konsa toll tol debit txn transaction transactions gaadi gaadiyan class classwise tvc cch alert alerts dhyan khatra problem dikkat gadbad warning pending kharab accha achha badhiya min full kisne wrong kyon kyu kyun kyo why wajah reason karan kaaran rank ranking position sthan konse chalega bachega karne karna pahunchne roz daily rozana lakh hazar thousand average avg ausat star kisne under kiske konsa members member kaun vs versus compare tulna mukable profile detail details excel download sheet export puri nikalo tareekh tarikh taarikh date week hafte hafta din days kab band active aage peeche piche khol open aakhri akhri time baar kaam kiye kiya kare karta dead low cover zero bina new naye naya direct high badh badi team teams commercial drop bada first pehle log same samay tak one two between dono boss jarvis suno dekho dekh dikha sunao bol bolo batana bataen bataiye btao bata mujhko humko hum tum aap main mai mein mere tere tera teri apni hame hamare yaar bhaiya accha theek thik haan han nahin nai mat rehne chhodo phir fir dobara wapis kuch koi jaise jis jab tab agar lekin magar kyunki isliye matlab yaani samjha samajh yaad rakho rakhna bhool karna karo karke kar raha rhe rha rahe rahi gaya gayi gaye jaa jao aana aaya aaye aayi dena dedo diya liya lena lao laga lage lagaya lagaye lagayi lagwa bana banao bhej bheju bhejo bheja bhejna bhejwa ruk chal chala chalo chalu request whatsapp message call baat number mobile phone address pata pincode kaisa kaise kaisi haal kaam karwao kami kamiyan galti sudhar problem poocha pucha poochna office poori sirf bas thoda zara jara jaldi abhi abhie waise vaise aisa aise waisa uske iske unke inke usko isko unko inko usse isse isme usme unme inme jiska jisko jinka jinke wahan yahan idhar udhar and the what how much many who which show tell give have has does about please send open know want need with this that his her their him them for from issued today yesterday month week disanbar december navambar november janavari january pharavari february ant end tak maine mene hum humne tune aapne pucha poocha puchha tha bola kaha chahta matlab good morning evening night thanks thank you great nice okay yes'.split(' '));
  /** One spelling for names that sound the same: Pooja/Puja, Choudhary/Chaudhari, Meena/Mina. */
  const nkey = (w) => String(w || '').toLowerCase().replace(/oo|ou(?=r)/g, 'u').replace(/ou/g, 'au').replace(/ee|ii/g, 'i').replace(/aa/g, 'a').replace(/w/g, 'v').replace(/ph/g, 'f').replace(/z/g, 'j').replace(/(.)\1+/g, '$1').replace(/ngh$/, 'nh').replace(/y$/, 'i').replace(/(?<=[bcdfgjklmnprstv])h(?=[aeiou])/g, '');
  let lastEnt = null;
  /** The first three of a list as a spoken sentence. */
  function listSay(L, val) {
    const v = (r) => { const x = String(val(r) || ''); return `${nm(r.name)}${x ? `, ${x}` : ''}`; };
    if (L.length === 1) return `इस लिस्ट में सिर्फ़ एक नाम है: ${v(L[0])}।`;
    return `इस लिस्ट में सबसे ऊपर हैं ${v(L[0])}। उनके बाद ${v(L[1])}${L[2] ? `, और फिर ${v(L[2])}` : ''}।${L.length > 3 ? ' बाकी नाम स्क्रीन पर हैं।' : ''}`;
  }
  function allAgentRows() { try { const R = FF.smartQ && FF.smartQ._rows; return R ? [...(R.ffRows() || []), ...(R.gvRows() || [])] : []; } catch { return []; } }
  /** All rows of one name (FF and GV) as one person, as everywhere in the talk. */
  function onePerson(L) { if (L.length < 2) return L[0] || null; const mg = { ...L.slice().sort((a, b) => (b.cur + b.stock) - (a.cur + a.stock))[0] }; ['cur', 'last', 'vc4', 'vc20', 'vc5', 'stock', 'st4', 'rate', 'need', 'proj'].forEach((k) => { mg[k] = L.reduce((x, r) => x + (Number(r[k]) || 0), 0); }); mg.growth = mg.last ? Math.round(((mg.proj || mg.cur) - mg.last) / mg.last * 100) : mg.growth; mg.ch = [...new Set(L.map((r) => r.ch))].join('+'); mg.parts = L; return mg; }
  const samePerson = (r) => (r.parts ? r : onePerson(allAgentRows().filter((x) => NK(x.name) === NK(r.name))) || r);
  let pplMemo = { at: 0, v: [] };
  const people = () => { if (Date.now() - pplMemo.at < 3000 && pplMemo.v.length) return pplMemo.v; const by = new Map(); allAgentRows().forEach((r) => { const k = NK(r.name); (by.get(k) || by.set(k, []).get(k)).push(r); }); pplMemo = { at: Date.now(), v: [...by.values()].map(onePerson) }; return pplMemo.v; };
  function findEntity(t) {
    const idM = / (\d{4,12}) /.exec(` ${t} `); if (idM) { const L = allAgentRows().filter((r) => String(r.id) === idM[1]); if (L.length) return { agents: L }; }
    const words = t.trim().split(' ').filter((w) => w.length >= 3 && !Q_STOP.has(w) && !/^\d+$/.test(w));
    if (!words.length) return null;
    const wk = words.map(skel), rows = allAgentRows(); if (!rows.length) return null;
    const wn = words.map(nkey), hitTok = (tok) => { const k = skel(tok), n = nkey(tok); for (let i = 0; i < words.length; i++) if (words[i] === tok || wn[i] === n || (k.length >= 3 && wk[i] === k)) return true; return false; };
    const score = (name) => { const tk = [...new Set(String(name || '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((x) => x.length >= 3))]; if (!tk.length) return 0; const h = tk.filter(hitTok).length; return h ? h + h / tk.length : 0; };
    let best = 0; const ag = [];
    rows.forEach((r) => { const sc = score(r.name); if (sc > best + 1e-9) { best = sc; ag.length = 0; ag.push(r); } else if (sc && Math.abs(sc - best) < 1e-9) ag.push(r); });
    const tls = new Map(); rows.forEach((r) => { if (r.tl && !r.direct) { const sc = score(String(r.tl).replace(/^tl\s+/i, '')); if (sc) { const o = tls.get(r.tl) || { name: r.tl, sc, agents: 0, active: 0, cur: 0, last: 0, stock: 0, need: 0 }; o.agents++; if (r.cur > 0) o.active++; o.cur += r.cur; o.last += r.last; o.stock += r.stock; o.need += r.need || 0; tls.set(r.tl, o); } } });
    const tlBest = [...tls.values()].sort((a, b) => b.sc - a.sc)[0];
    if (/ (vs|versus|compare|tulna|mukable|muqable|ya|aur|and|or) /.test(t)) { // do alag log?
      const full = rows.map((r) => ({ r, sc: score(r.name) })).filter((x) => x.sc >= 1).sort((a, b) => b.sc - a.sc || (b.r.cur + b.r.stock) - (a.r.cur + a.r.stock));
      const tokOf = (r) => String(r.name).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((x) => x.length >= 3 && hitTok(x));
      if (full.length >= 2) { const a0 = full[0], ta = new Set(tokOf(a0.r)); const b0 = full.find((x) => x.r !== a0.r && !tokOf(x.r).some((k) => ta.has(k))); if (b0) { const A = samePerson(a0.r), B = samePerson(b0.r); return { agents: [A, B], pair: [A, B] }; } }
    }
    if (/ (vs|versus|compare|tulna|mukable) /.test(t) && tls.size >= 2) { const T = [...tls.values()].sort((a, b) => b.sc - a.sc || b.cur - a.cur); const agHit = rows.some((r) => score(r.name) >= 2); if (!agHit || / (tl|team) /.test(t)) return { tlPair: [T[0], T[1]] }; }
    const wantTl = / (tl|team leader|team) /.test(t);
    if (tlBest && (wantTl || tlBest.sc > best)) return { tl: tlBest };
    if (ag.length > 1) { const names = new Set(ag.map((r) => String(r.name).trim().toUpperCase())); if (names.size === 1) { const mg = { ...ag.slice().sort((a, b) => (b.cur + b.stock) - (a.cur + a.stock))[0] }; ['cur', 'last', 'vc4', 'vc20', 'vc5', 'stock', 'st4', 'rate', 'need', 'proj'].forEach((k) => { mg[k] = ag.reduce((x, r) => x + (Number(r[k]) || 0), 0); }); mg.growth = mg.last ? Math.round(((mg.proj || mg.cur) - mg.last) / mg.last * 100) : mg.growth; mg.ch = [...new Set(ag.map((r) => r.ch))].join('+'); mg.parts = ag.slice(); ag.length = 0; ag.push(mg); } }
    if (ag.length > 1) { const by = new Map(); ag.forEach((r) => { const k = NK(r.name); if (!by.has(k)) by.set(k, samePerson(r)); }); ag.length = 0; ag.push(...by.values()); }
    if (best >= 1.5 || (best >= 1 && ag.length <= 6)) return { agents: ag.sort((a, b) => (b.cur + b.stock) - (a.cur + a.stock)) };
    return null;
  }
  function entityItem(t, has) {
    let e = findEntity(t);
    if (!e && lastEnt && Date.now() - lastEnt.at < 240000 && has(/ (iska|uska|inka|unka|iski|uski|inki|unki|iske|uske|inke|unke|isne|usne|inhone|unhone|wahi|same|ye|yeh|is agent|us agent) /) && has(/ (stock|maal|issuance|issue|tag|tags|kyc|profile|band|kab|din|dispatch|tl|team|best|aaj|kal|tareekh|pichle|last|detail|kholo) /)) e = lastEnt.e;
    if (!e) return null;
    if (e.tlPair) { /* tulna: yaad nahi rakhna */ } else if (e.tl || (e.agents && e.agents.length === 1)) lastEnt = { at: Date.now(), e: e.tl ? { tl: e.tl } : { agents: e.agents } };
    const base = { key: `ans:${Date.now()}`, fun: true, mood: 'happy', stay: 16000 };
    const wStock = has(/ (stock|maal) /), wDisp = has(/ (dispatch|bhejna|need) /), wLast = has(/ (pichle|last|previous) /);
    if (e.tlPair) { const [x, y] = e.tlPair, row = (n, k) => ({ name: n, val: `${fmt(x[k] || 0)}  |  ${fmt(y[k] || 0)}`, sub: '', tone: 'chip' }), win = x.cur === y.cur ? null : x.cur > y.cur ? x : y;
      return { ...base, icon: '🆚', title: `${x.name}  vs  ${y.name}`, head: win ? `${win.name} ki team aage — ${fmt(Math.abs(x.cur - y.cur))} tag se` : 'dono barabar', view: 'list', rows: [row('This month', 'cur'), row('Last month', 'last'), row('Stock', 'stock'), row('Agents', 'agents'), row('Active', 'active'), row('Dispatch need', 'need')],
        say: `${nm(x.name)} की टीम ने ${fmt(x.cur)} टैग्स किए और ${nm(y.name)} की टीम ने ${fmt(y.cur)}। ${win ? `${nm(win.name)} आगे हैं।` : ''}` }; }
    if (e.tl && has(/ (kaun kaun|agents?|team me|members?|list|inactive|top|best|sabse) /) && !has(/ (kitna|kitne|total) (stock|issuance|tag|tags) /)) {
      const L = allAgentRows().filter((r) => r.tl === e.tl.name), ina = has(/ (inactive|band|nahi chal) /), stk = has(/ (stock|maal) /);
      const F = (ina ? L.filter((r) => r.cur === 0) : L).sort((a, b) => (stk ? b.stock - a.stock : ina ? b.last - a.last : b.cur - a.cur));
      return { ...base, icon: '👥', title: `${e.tl.name}: ${ina ? 'inactive agents' : 'team'} (${F.length})`, head: ina ? '0 issuance this month — last month number' : stk ? 'stock ke hisaab se' : 'based on this month issuance', view: 'list',
        rows: F.slice(0, 10).map((r) => ({ name: r.name, sub: `stock ${fmt(r.stock)}`, val: fmt(stk ? r.stock : ina ? r.last : r.cur), tone: 'chip' })),
        say: F.length ? `${nm(e.tl.name)} की टीम में ${F.length} ${ina ? 'इनएक्टिव ' : ''}एजेंट हैं। ${F.slice(0, 3).map((r) => `${nm(r.name)} ${fmt(stk ? r.stock : ina ? r.last : r.cur)}`).join(', ')}।` : 'इस लिस्ट में कोई नहीं है।' };
    }
    if (e.tl) { const o = e.tl; return { ...base, icon: '👥', title: o.name, view: 'big', big: wStock ? fmt(o.stock) : fmt(o.cur), head: wStock ? 'team ka total stock' : 'team issuance this month', q: 'toptl|all',
      rows: [{ name: 'Is month issuance', val: fmt(o.cur) }, { name: 'Last month', val: fmt(o.last) }, { name: 'Stock', val: fmt(o.stock) }, { name: 'Agents', val: `${o.active} active / ${o.agents}` }, { name: 'Dispatch need', val: fmt(o.need) }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
      say: wStock ? `${nm(o.name)} की टीम के पास कुल ${fmt(o.stock)} टैग्स का स्टॉक है।` : `${nm(o.name)} की टीम ने इस महीने ${fmt(o.cur)} टैग्स किए, पिछले महीने ${fmt(o.last)}। स्टॉक ${fmt(o.stock)}।` }; }
    const A = e.agents;
    // 🆚 do alag naam + "vs / compare / ya / aur" → tulna
    if (e.pair) { const [x, y] = e.pair; const row = (n, k, f) => ({ name: n, val: `${(f || fmt)(x[k] || 0)}  |  ${(f || fmt)(y[k] || 0)}`, sub: '', tone: 'chip' }); const win = x.cur === y.cur ? null : x.cur > y.cur ? x : y;
      return { ...base, icon: '🆚', title: `${x.name}  vs  ${y.name}`, head: win ? `${win.name} aage — ${fmt(Math.abs(x.cur - y.cur))} tag se` : 'dono barabar', view: 'list',
        rows: [row('This month', 'cur'), row('Last month', 'last'), row('Stock', 'stock'), row('Run-rate /day', 'rate', r1), row('VC4', 'vc4'), row('VC20', 'vc20'), row('Dispatch need', 'need')],
        say: `${nm(x.name)} ने इस महीने ${fmt(x.cur)} टैग्स किए और ${nm(y.name)} ने ${fmt(y.cur)}। ${win ? `${nm(win.name)} आगे हैं।` : 'दोनों बराबर हैं।'}` }; }
    if (A.length === 1) {
      const r0 = A[0];
      if (has(/ (kyon|kyu|kyun|kyo|why|wajah|reason|karan|kaaran) /)) { let w = ''; try { w = whyText(r0.name, r0.ch); } catch { w = ''; } const g0 = r0.growth != null ? pct(r0.growth) : '';
        return { ...base, icon: '🔎', title: `${r0.name}: kyon?`, view: 'text', head: w || `Is month ${fmt(r0.cur)} · last month ${fmt(r0.last)}${g0 ? ` · growth ${g0}` : ''} · stock ${fmt(r0.stock)}. Day-wise reason data is not available yet.`, rows: [], say: `${nm(r0.name)} ने इस महीने ${fmt(r0.cur)} टैग्स किए, पिछले महीने ${fmt(r0.last)}। स्टॉक ${fmt(r0.stock)} है।` }; }
      if (has(/ (rank|ranking|position|number|sthan|kaun se number|konse number) /)) { const all = people().filter((x) => x.cur > 0).sort((x, y) => y.cur - x.cur), i = all.findIndex((x) => NK(x.name) === NK(r0.name)), ahead = i > 0 ? all[i - 1] : null;
        return { ...base, icon: '🏅', title: `${r0.name}: rank`, view: 'big', big: i >= 0 ? `#${i + 1}` : '—', head: i >= 0 ? `${fmt(all.length)} active agents me · ${fmt(r0.cur)} tags` : 'no tag this month yet', rows: ahead ? [{ name: `Aage: ${ahead.name}`, val: `+${fmt(ahead.cur - r0.cur)}`, sub: '', tone: 'chip' }] : [], say: i >= 0 ? `${nm(r0.name)} इस महीने ${i + 1} नंबर पर हैं, ${fmt(r0.cur)} टैग्स के साथ।${ahead ? ` एक रैंक ऊपर जाने के लिए ${fmt(ahead.cur - r0.cur + 1)} टैग्स और चाहिए।` : ''}` : `${nm(r0.name)} ने इस महीने अभी कोई टैग नहीं किया।` }; }
      if (FF.robotStock && (wDisp || (has(/ (stock|maal|स्टॉक) /) && has(/ (kitne din|kab tak|kab|chalega|khatam|khtam|cover|bachega|end) /)))) { const z = FF.robotStock.status(r0, stockOpt()), ends = z.kind === 'out' || z.stock <= 0;
        return { ...base, mood: /^(out|high)$/.test(z.kind) ? 'alert' : 'info', icon: ends ? '🚫' : '⏳', title: `${r0.name}: stock`, view: 'big', big: ends ? 'No stock' : z.endEn || fmt(z.stock), full: true,
          head: z.kind === 'out' ? `Working without stock. Send ${fmt(z.send)} tags now` : z.kind === 'idle' ? 'No tag issued this month' : z.endEn ? `Stock ends on this day${z.kind === 'high' ? ' · high priority, dispatch today' : z.kind === 'medium' ? ' · medium priority' : ''}` : 'tags in stock',
          rows: [{ name: 'Stock', val: fmt(z.stock) }, { name: 'This month', val: fmt(z.cur) }, { name: 'Run-rate', val: `${r1(z.rate)}/day` }, { name: 'Send', val: fmt(z.kind === 'idle' ? 0 : z.send) }].map((x) => ({ ...x, sub: '', tone: 'chip' })), say: FF.robotStock.sayOne(z, nm) }; }
      if (has(/ (kiske under|kis tl|tl kaun|kaun sa tl|kiski team|konsa tl) /)) return { ...base, icon: '👤', title: r0.name, view: 'big', big: r0.tl || 'Direct', head: r0.tl ? 'inka TL' : 'this is a direct agent (no TL)', rows: [], say: r0.tl ? `${nm(r0.name)} ${nm(r0.tl)} की टीम में हैं।` : `${nm(r0.name)} डायरेक्ट एजेंट हैं।` };
      if (has(/ (profile|detail|details|kholo|khol|open) /)) { try { FF.masterSearch.openSearchPage(r0.name); } catch { /* ignore */ } return { ...base, icon: '👤', title: `${r0.name} ka profile`, head: 'Opened the profile.', view: 'text', stay: 6000, closeVoice: true, say: `${nm(r0.name)} का प्रोफ़ाइल खोल दिया।` }; }
      // din-wise: last active, kis tareekh ko kitne, kitne din kaam, best din, aaj / kal
      let o = null, S = null; try { S = series(); const K = String(r0.name).trim().toUpperCase(); o = S && (S.ag.get(`${r0.ch === 'GV' ? 'gv' : 'ff'}|${K}`) || S.ag.get(`ff|${K}`) || S.ag.get(`gv|${K}`)); } catch { o = null; }
      const ymC = U.reportYm ? U.reportYm() : '', dOf = (iso) => `${Number(iso.slice(8, 10))} ${new Date(`${iso}T00:00:00`).toLocaleString('en-IN', { month: 'short' })}`;
      if (o) {
        const dl = [...o.days.entries()].filter(([, v]) => v > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1)), curD = dl.filter(([d]) => d.startsWith(ymC));
        const dm = / (\d{1,2}) (tareekh|tarikh|date|ko|nov|november|taarikh) /.exec(t);
        const mk = (title, big, head, sayT) => ({ ...base, icon: '👤', title: `${r0.name}: ${title}`, view: 'big', big, head, rows: curD.slice(-7).reverse().map(([d, v]) => ({ name: dOf(d), val: fmt(v), sub: '', tone: 'chip' })), say: sayT });
        if (dm) { const iso = `${ymC}-${String(Number(dm[1])).padStart(2, '0')}`, v = o.days.get(iso) || 0; return mk(`${Number(dm[1])} tareekh`, fmt(v), 'us din ke tags', `${nm(r0.name)} ने ${Number(dm[1])} तारीख़ को ${fmt(v)} टैग्स किए।`); }
        if (has(/ (kab se|last active|aakhri|akhri|last tag|kab kiya|band hai|band kyon|kab se band|last time|pichli baar) /)) { const l = dl[dl.length - 1]; if (l) { const gap = S.last ? daysBetween(l[0], S.last) : 0; return mk('aakhri kaam', dOf(l[0]), gap > 0 ? `${gap} days with no tag · that day ${fmt(l[1])} tags` : `us din ${fmt(l[1])} tags (active now)`, `${nm(r0.name)} ने आख़िरी बार ${Number(l[0].slice(8, 10))} तारीख़ को ${fmt(l[1])} टैग्स किए थे।${gap > 0 ? ` ${gap} दिन से बंद हैं।` : ''}`); } }
        if (has(/ (kitne din|active din|din kaam|days) /)) return mk('kaam ke din', `${curD.length} din`, `this month ${fmt(r0.cur)} tags`, `${nm(r0.name)} ने इस महीने ${curD.length} दिन काम किया और ${fmt(r0.cur)} टैग्स किए।`);
        if (has(/ (best din|best day|sabse accha din|sabse zyada din|record) /) && curD.length) { const bd = curD.slice().sort((a, b) => b[1] - a[1])[0]; return mk('best din', fmt(bd[1]), `${dOf(bd[0])} ko`, `${nm(r0.name)} का सबसे अच्छा दिन ${Number(bd[0].slice(8, 10))} तारीख़ था, ${fmt(bd[1])} टैग्स।`); }
        if (has(/ (aaj|today|kal|yesterday) /)) { const kal = has(/ (kal|yesterday) /), iso = new Date(Date.now() + 5.5 * 3600e3 - (kal ? 864e5 : 0)).toISOString().slice(0, 10), v = o.days.get(iso) || 0; return mk(kal ? `kal (${dOf(iso)})` : 'aaj', fmt(v), kal ? 'aakhri data wale din ke tags' : 'today so far (FF today data arrives tomorrow)', `${nm(r0.name)} ने ${kal ? 'कल' : 'आज'} ${fmt(v)} टैग्स किए।`); }
      }
      if (has(/ kyc /) && kycCache.all) { const kk = kycCache.all.get(`${r0.ch === 'GV' ? 'gv' : 'ff'}|${r0.name}`) || [...kycCache.all.values()].find((z) => String(z.name).toUpperCase() === String(r0.name).toUpperCase()); if (kk && kk.n) { const p = Math.round((kk.full / kk.n) * 100); return { ...base, icon: '🪪', title: `${r0.name}: KYC`, view: 'big', big: `${p}%`, head: `full KYC ${fmt(kk.full)} / ${fmt(kk.n)} tags (is month)`, rows: [], say: `${nm(r0.name)} का फ़ुल के वाई सी ${p} प्रतिशत है।` }; } }
      if (has(/ kyc /)) return { ...base, icon: '🪪', title: `${r0.name}: KYC`, view: 'text', head: 'No KYC data found for this agent this month (the name is not in the KYC report).', rows: [], say: `${nm(r0.name)} का के वाई सी डेटा नहीं मिला।` };
    }
    if (A.length > 1) { const k = wStock ? 'stock' : 'cur'; return { ...base, icon: '🔎', title: `${A.length} agents found`, head: wStock ? 'in sabka stock' : 'everyone issuance this month (say the full name for a single detail)', view: 'list',
      rows: A.slice(0, 7).map((r) => ({ name: r.name, sub: `${r.ch || ''} · ${r.tl || 'Direct'} · ${wStock ? `issue ${fmt(r.cur)}` : `stock ${fmt(r.stock)}`}`, val: fmt(r[k]), tone: 'chip' })),
      say: `इस नाम के ${A.length} एजेंट मिले। ${A.slice(0, 3).map((r) => `${nm(r.name)} ${wStock ? 'स्टॉक' : ''} ${fmt(r[k])}`).join(', ')}।` }; }
    const r = A[0], g = r.growth != null ? pct(r.growth) : '';
    const big = wStock ? fmt(r.stock) : wDisp ? fmt(r.need || 0) : wLast ? fmt(r.last) : fmt(r.cur);
    const head = wStock ? 'tag stock now' : wDisp ? 'tag dispatch needed' : wLast ? 'last month issuance' : 'this month issuance';
    return { ...base, icon: '👤', title: r.name, view: 'big', big, head: `${head} · ${r.ch || ''} · ${r.tl || 'Direct'}`,
      rows: [{ name: 'Stock', val: fmt(r.stock) }, { name: 'This month', val: fmt(r.cur) }, { name: 'Last month', val: fmt(r.last) }, { name: 'VC4 / VC20 / VC5+', val: `${fmt(r.vc4)} / ${fmt(r.vc20)} / ${fmt(r.vc5)}` }, { name: 'Run-rate', val: `${r1(r.rate || 0)}/day` }, { name: 'Dispatch need', val: fmt(r.need || 0) }, ...(g ? [{ name: 'Growth', val: g }] : [])].map((x) => ({ ...x, sub: '', tone: 'chip' })),
      say: wLast ? `${nm(r.name)} ने पिछले महीने ${fmt(r.last)} टैग लगाए थे, और इस महीने अब तक ${fmt(r.cur)} लगाए हैं।` : `${wStock ? '' : `${nm(r.name)} ने इस महीने अब तक ${fmt(r.cur)} टैग लगाए हैं। पिछले पूरे महीने में ${fmt(r.last)} लगाए थे। `}${FF.robotStock ? FF.robotStock.sayOne(FF.robotStock.status(r, stockOpt()), nm).replace(`${nm(r.name)} के पास`, wStock ? `${nm(r.name)} के पास` : 'इनके पास') : `स्टॉक ${fmt(r.stock)} है।`}` };
  }
  function totalsItem(t, has) { // "total stock", "kitne agent active", "total dispatch"
    const rows = allAgentRows(); if (!rows.length) return null;
    const gvQ = has(/ gv /), ffQ = !gvQ && has(/ (ff|first forward) /);
    const R = rows.filter((r) => (gvQ ? r.ch === 'GV' : ffQ ? r.ch !== 'GV' : true)), lab = gvQ ? 'GV Partner' : ffQ ? 'First Forward' : 'Whole site';
    const sum = (k, L) => (L || R).reduce((m, r) => m + (Number(r[k]) || 0), 0);
    const base = { key: `ans:${Date.now()}`, fun: true, mood: 'info', view: 'big', stay: 15000 };
    const chip = (a) => a.map((x) => ({ ...x, sub: '', tone: 'chip' }));
    const split = gvQ || ffQ ? [] : [{ name: 'First Forward', k: 'ff' }, { name: 'GV Partner', k: 'gv' }];
    const part = (k, f) => split.map((x) => ({ name: x.name, val: fmt(f(rows.filter((r) => (x.k === 'gv' ? r.ch === 'GV' : r.ch !== 'GV')))) }));
    const listy = has(/ (sabse|top|kiske|kiska|kaun|khatam|low|kam|zyada|jyada|highest|lowest|wale|list|excel|download|export|sheet|nikalo|dead|zero|bina) /);
    if (has(/ (stock|maal) /) && !listy && !has(/ (kisko|kisse|kinko|bhejna|bhejne|bheju|bhejo|bheje|chahiye) /)) { const tot = sum('stock'), n = R.filter((r) => r.stock > 0).length, z = R.filter((r) => r.cur > 0 && r.stock <= 0).length;
      return { ...base, icon: '📦', title: `${lab}: total stock`, big: fmt(tot), head: `${fmt(n)} agents have stock`, q: 'stockhigh|all', rows: chip([...part('stock', (L) => sum('stock', L)), { name: 'Stock wale agents', val: fmt(n) }, { name: 'Issuing continues, stock 0', val: fmt(z) }, { name: 'Dispatch need', val: fmt(sum('need')) }]),
        say: `${lab === 'Whole site' ? 'पूरी साइट' : lab} का कुल स्टॉक ${fmt(tot)} टैग्स है, ${fmt(n)} एजेंट्स के पास।` }; }
    if (has(/ (dispatch|bhejna) /) && has(/ (total|kul|kitna|kitne|overall) /) && !listy) { const tot = sum('need'), n = R.filter((r) => r.need > 0).length;
      return { ...base, icon: '🚚', title: `${lab}: total dispatch need`, big: fmt(tot), head: `${fmt(n)} agents need tags`, q: 'dispatch|all', rows: chip(part('need', (L) => sum('need', L))), say: `कुल ${fmt(tot)} टैग्स डिस्पैच करने हैं, ${fmt(n)} एजेंट्स को।` }; }
    if (has(/ (agent|agents) /) && has(/ (kitne|total|count|kul|how many) /) && !has(/ (stock|dispatch|tag|tags) /)) { const act = R.filter((r) => r.cur > 0).length, ina = R.filter((r) => r.cur === 0 && (r.last > 0 || r.stock > 0)).length;
      const inaQ = has(/ (inactive|band|nahi chal) /), actQ = !inaQ && has(/ (active|chal rahe|chalu) /);
      return { ...base, icon: '🧑‍🤝‍🧑', title: `${lab}: agents`, big: fmt(inaQ ? ina : actQ ? act : R.length), head: inaQ ? 'inactive (is month 0 issuance)' : actQ ? 'active (is month issue kiya)' : 'total agents', q: inaQ ? 'inactive|all' : 'top|all',
        rows: chip([{ name: 'Total', val: fmt(R.length) }, { name: '🟢 Active', val: fmt(act) }, { name: '😴 Inactive', val: fmt(ina) }]), say: `कुल ${fmt(R.length)} एजेंट्स हैं। ${fmt(act)} एक्टिव और ${fmt(ina)} इनएक्टिव।` }; }
    return null;
  }
  // 🚨 v3.125.171 — Alerts (khud batana) + aur data: KYC, commission, wrong VRN / chassis / replacement agent-wise
  function alertsList() {
    const out = [], R = allAgentRows();
    try { // 1) chalte hue agent ka stock 2days to run out
      R.filter((r) => !tlAgentRow(r) && r.rate >= 3 && r.stock >= 0 && r.stock / r.rate <= 2).sort((a, b) => b.rate - a.rate).slice(0, 4)
        .forEach((r) => out.push({ k: `stk:${r.name}`, sev: 3, icon: '📦', name: r.name, val: r.stock <= 0 ? 'stock 0' : `${r1(r.stock / r.rate)} din`, sub: `stock ${fmt(r.stock)} · per day ${r1(r.rate)} · ${r.tl || 'Direct'}`, say: FF.robotStock ? FF.robotStock.sayOne(FF.robotStock.status(r, stockOpt()), nm).replace(/।$/, '') : `${nm(r.name)} का स्टॉक ${r.stock <= 0 ? 'ख़त्म है' : `${r1(r.stock / r.rate)} दिन में ख़त्म होगा`}` }));
    } catch { /* ignore */ }
    try { // 2) bade agent 3+ din se band
      const S = series(); if (S && S.last) R.filter((r) => r.last >= 80 || r.cur >= 60).forEach((r) => { const K = String(r.name).trim().toUpperCase(), o = S.ag.get(`${r.ch === 'GV' ? 'gv' : 'ff'}|${K}`); if (!o) return; const dl = [...o.days.entries()].filter(([, v]) => v > 0).map(([d]) => d).sort(); const l = dl[dl.length - 1]; if (!l) return; const gap = daysBetween(l, S.last); if (gap >= 3 && gap <= 20) out.push({ k: `off:${r.name}`, sev: 2, icon: '😴', name: r.name, val: `${gap} din se band`, sub: `last month ${fmt(r.last)} · stock ${fmt(r.stock)} · ${r.tl || 'Direct'}`, say: `${nm(r.name)} ${gap} दिन से बंद हैं`, w: r.last }); });
    } catch { /* ignore */ }
    try { // 3) kal ka din kamzor · 4) mahina last month se peeche
      const m = monthStats(); if (m && m.all && m.all.total) { const a = m.all, d1 = (a.days.get(a.rd) || {}).total || 0, d0 = (a.days.get(a.rd - 1) || {}).total || 0;
        const sunY = (() => { try { const p = String(m.cur).split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, a.rd).getDay() === 0; } catch { return false; } })(); // Sunday ko kam hona aam baat — alert nahi
        if (!sunY && a.rd >= 3 && d1 > 0 && a.rate.total > 0 && d1 < a.rate.total * 0.8) out.push({ k: `day:${a.rd}`, sev: 2, icon: '📉', name: `Yesterday (date ${a.rd}) was weak`, val: fmt(d1), sub: `${Math.round((1 - d1 / a.rate.total) * 100)}% below the run-rate of ${r1(a.rate.total)}/day${d0 ? ` · usse pehle din ${fmt(d0)}` : ''}`, say: `कल सिर्फ़ ${fmt(d1)} टैग्स हुए, जो रन रेट से ${Math.round((1 - d1 / a.rate.total) * 100)} प्रतिशत नीचे है` });
        if (a.prevSame > 0 && a.r.total < a.prevSame * 0.9) out.push({ k: `mon:${a.rd}`, sev: 2, icon: '🐢', name: 'The month is behind last month', val: `-${fmt(a.prevSame - a.r.total)}`, sub: `${fmt(a.r.total)} by day ${a.rd} · last month ${fmt(a.prevSame)}`, say: `हम पिछले महीने से ${fmt(a.prevSame - a.r.total)} टैग्स पीछे हैं` }); }
    } catch { /* ignore */ }
    try { // 5) kal ka toll debit run-rate se 20% neeche (sirf tab jab toll data load ho chuka ho)
      const T = FF.tollDebit; if (T && T._state.days.length) { const M = T.month(); const L = M.last; if (L && M.days.length >= 4) { const others = M.days.filter((d) => d !== L), avg = others.reduce((x, d) => x + d.amt, 0) / others.length; if (avg > 0 && L.amt < avg * 0.8 && new Date(`${L.date}T00:00:00`).getDay() !== 0) out.push({ k: `toll:${L.date}`, sev: 2, icon: '🛣', name: `Toll debit kam (${T.dLabel(L.date)})`, val: T.rsShort(L.amt), sub: `average of the remaining days ${T.rsShort(avg)} se ${Math.round((1 - L.amt / avg) * 100)}% neeche`, say: `कल का टोल डेबिट औसत से ${Math.round((1 - L.amt / avg) * 100)} प्रतिशत कम रहा` }); } }
    } catch { /* ignore */ }
    const off = out.filter((x) => x.k.startsWith('off:')).sort((a, b) => (b.w || 0) - (a.w || 0)).slice(0, 4);
    return [...out.filter((x) => !x.k.startsWith('off:')), ...off].sort((a, b) => b.sev - a.sev);
  }
  function alertsItem(spoken) {
    const L = alertsList();
    if (!L.length) return spoken ? { key: `ans:${Date.now()}`, fun: true, mood: 'happy', icon: '✅', title: 'All good', head: 'No major problem visible right now.', view: 'text', stay: 6000, say: 'अभी सब ठीक है, कोई बड़ी दिक्कत नहीं दिख रही।' } : null;
    return { key: `alerts:${Date.now()}`, fun: true, mood: 'alert', icon: '🚨', title: `Dhyan do — ${L.length} baatein`, head: L[0].name, view: 'list', stay: 20000, rows: L.slice(0, 8).map((x) => ({ name: `${x.icon} ${x.name}`, sub: x.sub, val: x.val, tone: 'chip' })), sug: ['dispatch kitna chahiye', 'dead stock wale agent', 'inactive agents', 'briefing do'],
      say: `${L.length} बातों पर ध्यान दीजिए। ${L.slice(0, 3).map((x) => x.say).join('। ')}।`, sig: L.map((x) => x.k).sort().join(',') };
  }
  // khud batana: naya alert aaye to (2 ghante me ek baar se zyada nahi; wahi purani baat not again)
  setInterval(() => {
    try {
      if (!allowed() || !cfg.on || !updatesOn() || cfg.alerts === false || cfg.snoozeDay === today() || busy || convo || asking || document.hidden) return;
      let st = {}; try { st = JSON.parse(localStorage.getItem('gemsAlert') || '{}'); } catch { st = {}; }
      if (Date.now() - (st.at || 0) < 2 * 3600e3) return;
      try { if (FF.auth.can && FF.auth.can('tollDebit')) { if (!FF.tollDebit && FF.lazy && FF.lazy.inject) FF.lazy.inject('tollDebit').then(() => FF.tollDebit.load(false)).catch(() => {}); else if (FF.tollDebit) FF.tollDebit.load(false).catch(() => {}); } } catch { /* ignore */ }
      const it = alertsItem(false); if (!it) return;
      const seen = new Set(String(st.sig || '').split(',')), fresh = it.sig.split(',').filter((k) => !seen.has(k));
      if (!fresh.length && st.day === today()) return;
      localStorage.setItem('gemsAlert', JSON.stringify({ at: Date.now(), sig: it.sig, day: today() }));
      show(it);
    } catch { /* ignore */ }
  }, 5 * 60e3);
  async function loadKycMap() { // KYC (this month) — seedha model se, 20 min cache
    if (kycCache.all && Date.now() - (kycCache.allAt || 0) < 20 * 60e3) return;
    try { const all = await FF.model.loadKycAll(), cur = U.reportYm ? U.reportYm() : '', m = new Map();
      for (const r of all || []) { if (cur && r.ym !== cur) continue; const name = r.gvName || r.agent; if (!name) continue; const ch = r.gvName ? 'gv' : 'ff', k = `${ch}|${name}`; let o = m.get(k); if (!o) { o = { ch, name, n: 0, full: 0 }; m.set(k, o); } o.n += r.n; if (r.kyc === 'full') o.full += r.n; }
      if (m.size) { kycCache.all = m; kycCache.allAt = Date.now(); }
    } catch { /* ignore */ }
  }
  async function dataItem(q) { // async data: wrong VRN / chassis / replacement / commission / KYC
    const t = ` ${String(q || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `, has = (re) => re.test(t);
    const B = () => ({ key: `ans:${Date.now()}`, fun: true, mood: 'info', stay: 16000 });
    const listQ = has(/ (top|sabse|kiske|kiska|kiski|kaun|agent|agents|wale|list|kis ne|kisne) /);
    const nM = / (?:top|pehle|first) (\d{1,3}) /.exec(t), n = nM ? Math.max(1, Math.min(30, Number(nM[1]))) : 8;
    const cur = U.reportYm ? U.reportYm() : '';
    const kind = has(/ wrong /) ? 'wrong' : has(/ chassis /) ? 'chassis' : has(/ (replacement|replace) /) ? 'replacement' : '';
    if (kind && listQ) {
      const e = findEntity(t); if (e && e.agents && e.agents.length === 1) return null; // ek agent ka sawaal → assistant
      const map = new Map(), add = (name, ch, q0) => { if (!name || !q0) return; const k = `${ch}|${name}`, o = map.get(k) || { name, ch, n: 0 }; o.n += q0; map.set(k, o); };
      const hit = (r) => (kind === 'replacement' ? /replacement/i.test(`${r.type || ''} ${r.status || ''}`) : new RegExp(kind, 'i').test(`${r.vrnType || ''} ${r.tagType || ''}`));
      try { const ac = await FF.store.need('agentClass'); (ac || []).forEach((r) => { if (r.ym === cur && r.channel === 'First Forward' && hit(r)) add(r.name, 'FF', Number(r.n) || 0); }); } catch { /* ignore */ }
      if (kind !== 'wrong') { try { (FF.gv.issuanceRows() || []).forEach((r) => { if (r.ym === cur && hit(r)) add(r.agentName, 'GV', Number(r.n) || 1); }); } catch { /* ignore */ } }
      const L = [...map.values()].sort((a, b) => b.n - a.n), tot = L.reduce((x, r) => x + r.n, 0), lab = kind === 'wrong' ? 'Wrong VRN' : kind === 'chassis' ? 'Chassis' : 'Replacement';
      if (!L.length) return { ...B(), icon: '✅', title: `${lab} tags`, head: 'None found this month.', view: 'text', say: `इस महीने ${lab} का कोई टैग नहीं मिला।` };
      return { ...B(), icon: kind === 'wrong' ? '⚠️' : '🔧', title: `${lab}: agent-wise (this month)`, head: `total ${fmt(tot)} · ${fmt(L.length)} agents${kind === 'wrong' ? ' · sirf FF (GV me alag track nahi hota)' : ''}`, view: 'list', chart: true, rows: L.slice(0, n).map((r) => ({ name: r.name, sub: r.ch, val: fmt(r.n), tone: 'chip' })), say: `इस महीने ${lab} के कुल ${fmt(tot)} टैग्स। सबसे ज़्यादा ${L.slice(0, 3).map((r) => `${nm(r.name)} ${fmt(r.n)}`).join(', ')}।` };
    }
    if (has(/ (commission|payout|kamai) /) && (listQ || has(/ (total|kul|kitna|kitni) /))) {
      const e = findEntity(t); if (e && e.agents && e.agents.length === 1) return null;
      let rows = []; try { rows = (await FF.gv.need('master')) || []; } catch { rows = []; }
      const map = new Map(); let tot = 0, tags = 0; rows.forEach((r) => { if (r.ym !== cur) return; const c = Number(r.commission) || 0; tot += c; tags += Number(r.n) || 1; const o = map.get(r.agentName) || { name: r.agentName, c: 0, n: 0 }; o.c += c; o.n += Number(r.n) || 1; map.set(r.agentName, o); });
      const L = [...map.values()].filter((x) => x.name && x.c > 0).sort((a, b) => b.c - a.c), rs = (v) => `₹${fmt(Math.round(v))}`;
      if (!L.length) return null;
      return { ...B(), icon: '💰', title: 'GV commission (this month)', view: 'big', big: rs(tot), head: `${fmt(tags)} tags · ${fmt(L.length)} agents · FF ka commission "FF Commission" page par`, chart: true, rows: L.slice(0, n).map((r) => ({ name: r.name, sub: `${fmt(r.n)} tags`, val: rs(r.c), tone: 'chip' })), sug: ['ff commission page kholo', 'top 5 gv agents', 'gv ka total'], say: `जी वी का इस महीने कुल कमीशन ${fmt(Math.round(tot))} रुपये है। सबसे ज़्यादा ${L.slice(0, 2).map((r) => `${nm(r.name)} ${fmt(Math.round(r.c))} रुपये`).join(', ')}।` };
    }
    if (has(/ kyc /)) {
      const e = findEntity(t); if (e && e.agents && e.agents.length === 1) return null;
      await loadKycMap();
      const all = kycCache.all ? [...kycCache.all.values()] : []; if (!all.length) return null;
      const gvQ = has(/ gv /), ffQ = !gvQ && has(/ (ff|first forward) /), A = all.filter((o) => (gvQ ? o.ch === 'gv' : ffQ ? o.ch === 'ff' : true));
      const N = A.reduce((x, o) => x + o.n, 0), F = A.reduce((x, o) => x + o.full, 0), p = N ? Math.round((F / N) * 100) : 0, P = (o) => Math.round((o.full / o.n) * 100);
      const best = has(/ (best|accha|achha|badhiya|sabse zyada|sabse jyada|top|full kyc wale) /) && !has(/ (kam|low|pending|kharab|bura|min) /);
      const L = A.filter((o) => o.n >= 10).sort((a, b) => (best ? P(b) - P(a) || b.n - a.n : P(a) - P(b) || b.n - a.n));
      return { ...B(), icon: '🪪', title: `KYC${gvQ ? ' · GV' : ffQ ? ' · FF' : ''} (this month)`, view: 'big', big: `${p}%`, head: `full KYC ${fmt(F)} / ${fmt(N)} tags · min-KYC pending ${fmt(N - F)} · neeche ${best ? 'sabse acche' : 'sabse kam KYC wale'} agents`, rows: L.slice(0, n).map((o) => ({ name: o.name, sub: `${o.ch.toUpperCase()} · ${fmt(o.full)}/${fmt(o.n)}`, val: `${P(o)}%`, tone: 'chip' })), say: `इस महीने फ़ुल के वाई सी ${p} प्रतिशत है, ${fmt(N - F)} टैग्स पेंडिंग हैं।${L.length ? ` ${best ? 'सबसे अच्छे' : 'सबसे कम'} ${L.slice(0, 2).map((o) => `${nm(o.name)} ${P(o)} प्रतिशत`).join(', ')}।` : ''}` };
    }
    return null;
  }
  // 🛣 v3.125.172 — Toll debit ke sawaal ("kal kitna toll debit hua", "VC4 ka toll", "toll ka graph")
  async function tollItem(q) {
    const t = ` ${String(q || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `, has = (re) => re.test(t);
    if (!has(/ (toll|tol|टोल) /)) return null;
    if (!FF.tollDebit && FF.lazy && FF.lazy.inject) { try { await FF.lazy.inject('tollDebit'); } catch { /* ignore */ } }
    if (!FF.tollDebit) return null;
    const B = { key: `ans:${Date.now()}`, fun: true, mood: 'info', stay: 16000, sug: ['toll hafte wise', 'toll ka graph', 'vc4 ka toll kitna', 'toll debit page kholo'] };
    try { await FF.tollDebit.load(false); } catch (e) { return { ...B, icon: '🛣', title: 'Toll debit', head: String(e.message || e), view: 'text', say: 'टोल डेबिट का डेटा अभी नहीं मिल पाया।' }; }
    const cchQ = has(/ cch /), T = FF.tollDebit, M = T.month('', cchQ), dcl = (d) => (cchQ ? d.cch : d.cls), rs = T.rs, sh = T.rsShort, chip = (L) => L.map((x) => ({ ...x, sub: x.sub || '', tone: 'chip' }));
    if (!M.days.length) return { ...B, icon: '🛣', title: 'Toll debit', head: 'The sheet has no data yet.', view: 'text', say: 'टोल डेबिट का डेटा अभी नहीं है।' };
    if (has(/ (kholo|khol|open|page) /)) { location.hash = '#/tollDebit'; return { ...B, icon: '🛣', title: 'Opened the Toll Debit page', head: 'Reports → Toll Debit', view: 'text', stay: 6000, closeVoice: true, say: 'टोल डेबिट का पेज खोल दिया।' }; }
    const spk = (v) => (v >= 1e7 ? `${(v / 1e7).toFixed(2)} करोड़` : v >= 1e5 ? `${(v / 1e5).toFixed(1)} लाख` : fmt(Math.round(v)));
    const clsM = / (vc ?\d{1,2}) /.exec(t), ck = clsM ? clsM[1].replace(/\s/g, '').toUpperCase() : '';
    const dayM = / (\d{1,2}) (tareekh|tarikh|taarikh|date|ko|nov|november) /.exec(t);
    const pick = dayM ? M.days.find((d) => d.day === Number(dayM[1])) : has(/ (kal|yesterday|aakhri|last day|latest) /) ? M.last : null;
    if (dayM && !pick) return { ...B, icon: '🛣', title: `${Number(dayM[1])} tareekh ka toll`, head: 'This day data is not in the sheet (the mail link expired or has not arrived yet).', view: 'text', say: 'इस दिन का टोल डेटा नहीं है।' };
    if (pick) { const c = ck && dcl(pick)[ck];
      return { ...B, icon: '🛣', title: `Toll debit: ${T.dLabel(pick.date)}${ck ? ` · ${ck}` : ''}`, view: 'big', big: sh(c ? c.amt : pick.amt), head: `${fmt(c ? c.n : pick.txn)} transactions${!ck && pick.veh ? ` · ${fmt(pick.veh)} gaadiyan` : ''} · ${M.basis} wise`, chart: true,
        rows: chip(Object.entries(dcl(pick)).sort((a, b) => b[1].amt - a[1].amt).slice(0, 8).map(([k, v]) => ({ name: k, sub: `${fmt(v.n)} txn`, val: rs(v.amt) }))),
        say: `${pick.day} तारीख़ को ${ck ? `${ck} का ` : ''}टोल डेबिट ${spk(c ? c.amt : pick.amt)} रुपये रहा, ${fmt(c ? c.n : pick.txn)} ट्रांज़ैक्शन।` }; }
    if (has(/ (hafte|hafta|week|weekly|saptah) /)) { const W = T.weeks(M, cchQ); return { ...B, icon: '📈', title: 'Toll debit: hafte-wise', view: 'big', big: sh(M.amt), head: `${W.length} hafte · per day ka average ${sh(M.avgAmt)}`, chart: true, rows: chip(W.map((w) => ({ name: `${T.dLabel(w.from).split(' · ')[0]} – ${T.dLabel(w.to).split(' · ')[0]}`, sub: `${w.n} din · per day ${sh(w.avgAmt)}${w.chg != null ? ` · ${w.chg >= 0 ? '▲' : '▼'}${Math.abs(w.chg)}%` : ''}`, val: rs(w.amt) }))), say: W.length ? `इस हफ़्ते अभी तक ${spk(W[W.length - 1].amt)} रुपये का टोल डेबिट हुआ, रोज़ औसतन ${spk(W[W.length - 1].avgAmt)} रुपये।${W[W.length - 1].chg != null ? ` पिछले हफ़्ते से ${Math.abs(W[W.length - 1].chg)} प्रतिशत ${W[W.length - 1].chg >= 0 ? 'ज़्यादा' : 'कम'}।` : ''}` : '' }; }
    if (has(/ (pichle|pichhle|last|previous) /) && has(/ (months|mahina|month) /)) { const C = T.compare(M); if (!C) return { ...B, icon: '📅', title: 'Toll debit: since last month', head: 'The sheet has no toll data for last month, so a comparison is not possible yet.', view: 'text', say: 'पिछले महीने का टोल डेटा शीट में नहीं है।' };
      return { ...B, icon: C.amtPct >= 0 ? '📈' : '📉', mood: C.amtPct >= 0 ? 'excited' : 'alert', title: 'Toll debit: since last month', view: 'big', big: `${C.amtPct >= 0 ? '+' : ''}${C.amtPct}%`, head: `same ${C.days} dates: ${sh(C.amt)} → ${sh(C.curAmt)}`, rows: chip([{ name: `This month (${C.days} din)`, val: rs(C.curAmt) }, { name: 'Last month (the same day)', val: rs(C.amt) }, { name: 'Txn', val: `${fmt(C.txn)} → ${fmt(C.curTxn)}` }, { name: 'The whole last month', val: rs(C.fullAmt) }]), say: `पिछले महीने के इन्हीं दिनों से टोल डेबिट ${Math.abs(C.amtPct)} प्रतिशत ${C.amtPct >= 0 ? 'ज़्यादा' : 'कम'} है।` }; }
    if (has(/ (graph|chart|trend|din wise|dinwise|day wise|daywise|roz ka|daily) /)) return { ...B, icon: '📊', title: `Toll debit: din-wise${ck ? ` · ${ck}` : ''}`, view: 'big', big: sh(M.amt), head: `${M.days.length} din · per day ka average ${sh(M.avgAmt)}`, chart: true, rows: chip(M.days.map((d) => ({ name: T.dLabel(d.date), val: rs(ck ? (dcl(d)[ck] || { amt: 0 }).amt : d.amt) }))), say: `इस महीने रोज़ औसतन ${spk(M.avgAmt)} रुपये का टोल डेबिट हो रहा है।` };
    if (ck) { const c = M.classes.find((x) => x.k === ck); if (c) return { ...B, icon: '🚗', title: `Toll debit: ${ck} (this month)`, view: 'big', big: sh(c.amt), head: `${fmt(c.n)} transactions · total ka ${M.amt ? (c.amt / M.amt * 100).toFixed(1) : 0}% · avg ${rs(c.amt / Math.max(1, c.n))}/txn`, chart: true, rows: chip(M.days.map((d) => ({ name: T.dLabel(d.date), val: rs((dcl(d)[ck] || { amt: 0 }).amt) }))), say: `इस महीने ${ck} का टोल डेबिट ${spk(c.amt)} रुपये है, ${fmt(c.n)} ट्रांज़ैक्शन।` }; }
    if (has(/ (best|sabse zyada|sabse jyada|sabse bada|highest|record) /) && has(/ (din|day) /) && M.best) return { ...B, icon: '🏆', title: 'Toll debit: biggest day', view: 'big', big: sh(M.best.amt), head: `${T.dLabel(M.best.date)} · ${fmt(M.best.txn)} txn`, rows: [], say: `सबसे ज़्यादा टोल डेबिट ${M.best.day} तारीख़ को हुआ, ${spk(M.best.amt)} रुपये।` };
    if (has(/ (class|classwise|class wise|tvc|cch|kis class|kaun si class|gaadi) /) || has(/ (sabse zyada|sabse jyada|top) /)) return { ...B, icon: '🚗', title: `Toll debit: class-wise (${M.basis})`, view: 'big', big: sh(M.amt), head: `${fmt(M.txn)} transactions · ${M.days.length} din`, chart: true, rows: chip(M.classes.slice(0, 12).map((c) => ({ name: c.k, sub: `${fmt(c.n)} txn`, val: rs(c.amt) }))), say: `सबसे ज़्यादा टोल ${M.classes.slice(0, 3).map((c) => `${c.k} का ${spk(c.amt)}`).join(', ')} रुपये।` };
    return { ...B, icon: '🛣', title: 'Toll debit (this month)', view: 'big', big: sh(M.amt), head: `${fmt(M.txn)} transactions · ${M.days.length} days of data · ${sh(M.avgAmt)} a day${M.missing.length ? ` · ${M.missing.length} days missing` : ''}`,
      rows: chip([...(M.last ? [{ name: `Aakhri din (${T.dLabel(M.last.date)})`, val: rs(M.last.amt) }] : []), ...(M.best ? [{ name: `Sabse bada din (${T.dLabel(M.best.date)})`, val: rs(M.best.amt) }] : []), ...M.classes.slice(0, 4).map((c) => ({ name: c.k, sub: `${fmt(c.n)} txn`, val: rs(c.amt) }))]),
      say: `इस महीने अभी तक ${spk(M.amt)} रुपये का टोल डेबिट हुआ, ${fmt(M.txn)} ट्रांज़ैक्शन। रोज़ का औसत ${spk(M.avgAmt)} रुपये।${M.last ? ` आख़िरी दिन ${spk(M.last.amt)} रुपये।` : ''}` };
  }
  // 🧠 v3.125.156 — sawaal → wahi item jo Home / robot board dikhata hai (numbers hamesha Home jaise)
  function intentItem(q) {
    const t = ` ${String(q || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;
    const has = (re) => re.test(t);
    const tl = has(/ (tl|tls|team leaders?|टीएल|टी एल) /);
    const finish = (it) => it && { ...it, key: `ans:${Date.now()}`, qkey: it.key, fun: true, stay: Math.max(Number(it.stay) || 0, 14000) };
    const byKey = (...ks) => { let L = []; try { L = insights(); } catch { L = []; } for (const k of ks) { const f = L.find((x) => x.key === k); if (f) return finish(f); } return null; };
    if (has(/ (thank|thanks|thank you|shukriya|dhanyawad|धन्यवाद|शुक्रिया|थैंक) /)) return { key: `ans:${Date.now()}`, fun: true, mood: 'happy', cls: 'greet', icon: '😊', title: 'No problem!', head: 'Kabhi bhi poochho, main yahin hoon.', view: 'text', stay: 5000, say: `कोई बात नहीं ${firstName() || 'Tarun'} सर, कभी भी पूछिए।` };
    if (has(/ (kaun ho|kaun hai tu|who are you|tum kaun|aap kaun|तुम कौन|आप कौन) /)) return { key: `ans:${Date.now()}`, fun: true, mood: 'happy', cls: 'greet', icon: '🤖', title: 'Main JARVIS hoon', head: 'The ApnaPayment dashboard robot — I can tell you any data on the site.', view: 'text', stay: 7000, say: 'मैं जेम्स हूँ, आपकी साइट का रोबोट। यहाँ का हर डेटा पूछिए।' };
    const txt = (title, head, say, extra) => ({ key: `ans:${Date.now()}`, fun: true, mood: 'happy', icon: '🤖', title, head, view: 'text', stay: 9000, say, ...(extra || {}) });
    // 🎛 robot ko control: awaaz / band / chup
    if (has(/ (sound|awaaz|आवाज़|आवाज) /) && has(/ (band|off|mute|बंद|chup|चुप) /)) { cfg.sound = false; save(); return txt('Awaaz band', 'I will not speak now, I will only show the board.', ''); }
    if (has(/ (sound|awaaz|आवाज़|आवाज) /) && has(/ (on|chalu|start|चालू|shuru|शुरू) /)) { cfg.sound = true; save(); return txt('Awaaz chalu', 'Ab main bolunga bhi.', 'ठीक है, अब मैं बोलूँगा भी।'); }
    if (has(/ (aaj|आज) /) && has(/ (chup|chhupo|snooze|mat dikhao|चुप|छुप) /)) { cfg.snoozeDay = today(); save(); return txt('Aaj chhutti', 'Aaj ke liye main chup rahunga.', 'ठीक है, आज मैं चुप रहूँगा।'); }
    if (has(/ (hey gems|wake word|hii gems) /) && has(/ (band|off|बंद) /)) { cfg.wake = false; save(); wakeStop(); return txt('Hey JARVIS band', 'You can turn it back on from Settings → Sound & voice.', 'ठीक है, अब मैं नहीं सुनूँगा।'); }
    // 🧭 site ke pages: "performance kholo", "stock dikhao"
    if (has(/ (kholo|khol|open|chalo|jao|jaao|le chalo|go to|खोलो|चलो|जाओ) /) || has(/ (page|tab|section|पेज|टैब) /)) {
      let tabs = []; try { tabs = FF.config.allTabs(true); } catch { tabs = []; }
      const nz = (x) => String(x || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
      const can = (id) => { try { return !FF.auth.can || FF.auth.can(id); } catch { return true; } };
      const hit = tabs.map((tb) => { const w = nz(`${tb.label} ${tb.id}`).split(' ').filter((x) => x.length > 2); const sc = w.filter((x) => t.includes(` ${x}`) ).length; return { tb, sc }; }).filter((x) => x.sc && can(x.tb.id)).sort((a, b) => b.sc - a.sc)[0];
      if (has(/ (setting|settings|सेटिंग|सेटिंग्स) /) ) { location.hash = '#/settings'; return txt('Opened Settings', 'Tabs: My account · Diagnostics · Sound & voice · Branding · Sheets & tabs · Access · Data source · Direct agents · Thresholds · Features · Contacts · Users · Links · Audit log · Backup', 'सेटिंग्स खोल दी हैं। यहाँ अकाउंट, साउंड और वॉइस, ब्रांडिंग, डेटा सोर्स, थ्रेशोल्ड, फीचर्स, यूज़र्स, ऑडिट लॉग और बैकअप के टैब हैं।', { closeVoice: true }); }
      if (hit) { location.hash = `#/${hit.tb.id}`; return txt(`${hit.tb.label} khol diya`, 'The page is open — you can now ask about its data too.', `${hit.tb.label} खोल दिया।`, { closeVoice: true }); }
    }
    if (has(/ (setting|settings|सेटिंग|सेटिंग्स) /)) return txt('What is in Settings', 'My account · Site diagnostics · Sound & voice (robot, Hey JARVIS, extension) · Branding · Sheets & tabs · Access matrix · Data source · Direct agents · Thresholds · Features · Contacts & sharing · Users & access · Personal links · Audit log · Storage & backup. "settings kholo" bolo to main khol dunga.', 'सेटिंग्स में अकाउंट, साउंड और वॉइस, ब्रांडिंग, डेटा सोर्स, थ्रेशोल्ड, फीचर्स, यूज़र्स, ऑडिट लॉग और बैकअप हैं। कहिए तो खोल दूँ।', { stay: 14000 });
    if (has(/ (kya kya|options?|features?|help|madad|मदद|kar sakte|कर सकते|kya kar sakta|क्या क्या) /)) {
      let names = ''; try { names = FF.config.allTabs(true).map((x) => x.label).slice(0, 14).join(' · '); } catch { names = ''; }
      return txt('What I can do', `${names ? `Pages: ${names}. ` : ''}Ask about: run-rate, forecast, total, top agents/TL, stock, dispatch, inactive, KYC, de-growth, FF vs GV, any agent issuance. Say: "open performance", "open settings", "voice off", "quiet today", "set a reminder".`, 'मैं साइट का हर पेज खोल सकता हूँ, रन रेट, अंदाज़ा, टोटल, टॉप एजेंट, स्टॉक, डिस्पैच, इनएक्टिव, केवाईसी, सब बता सकता हूँ। रिमाइंडर भी लगा सकता हूँ।', { stay: 16000 });
    }
    if (!has(/ (commission|payout|wrong vrn|chassis|replacement|reminder|yaad) /)) { const ei = entityItem(t, has) || totalsItem(t, has); if (ei) return ei; }
    // "Rahul ka issuance / stock / commission" — kisi agent ka sawaal: site-wide intent nahi, assistant ko do
    const GEN = /^(aaj|kal|total|site|sabka|sabki|mera|meri|hamara|hamari|is|us|ye|wo|pura|poora|poori|gv|ff|first|forward|partner|top|kul|abhi|uska|iska|pichle|last|months|month|agent|agents|tl|tls)$/;
    const nmQ = /(?:^| )([a-z][a-z.]{2,}(?: [a-z][a-z.]{2,})?) (?:ka|ki|ke) (?:issuance|issue|stock|commission|tag|tags|kyc|target|performance)(?: |$)/.exec(t.trim());
    if (nmQ && !nmQ[1].split(' ').every((w) => GEN.test(w))) return null;
    if (has(/ (samajh nahi aaya|miss hue|kya nahi samjha|unanswered) /)) { let L = []; try { L = JSON.parse(localStorage.getItem('gemsMiss') || '[]'); } catch { L = []; } return { key: `ans:${Date.now()}`, fun: true, mood: 'info', icon: '📝', title: `Questions I did not understand (${L.length})`, head: L.length ? 'Send this list to the developer — they will be added' : 'Got everything so far 👍', view: 'list', stay: 15000, rows: L.slice(0, 10).map((x) => ({ name: x, sub: '', val: '', tone: 'chip' })), say: L.length ? `${L.length} सवाल मैं नहीं समझ पाया।` : 'अभी तक सब समझ आया।' }; }
    if (has(/ (briefing|brief|aaj ka haal|aaj ka hal|sab batao|sab kuch batao|poora haal|pura hal|subah ki report|daily report|overview|status batao|kya running) /)) {
      const m = monthStats();
      if (m && m.all && m.all.total) {
        const a = m.all, R = allAgentRows(), act = R.filter((r) => r.cur > 0).length, ina = R.filter((r) => r.cur === 0 && (r.last > 0 || r.stock > 0)).length, stock = R.reduce((x, r) => x + (r.stock || 0), 0), need = R.reduce((x, r) => x + (r.need || 0), 0);
        const diff = a.r.total - a.prevSame, top = R.slice().sort((x, y) => y.cur - x.cur)[0], g = a.prevTotal ? Math.round(((a.exp.total - a.prevTotal) / a.prevTotal) * 100) : null;
        return { key: `ans:${Date.now()}`, fun: true, mood: diff >= 0 ? 'excited' : 'alert', icon: '🗞', title: 'Today’s briefing', view: 'big', big: fmt(a.total), head: 'this month so far (including today GV live)', stay: 22000,
          rows: [{ name: '⚡ Run-rate (to yesterday)', val: `${r1(a.rate.total)}/day` }, { name: '🎯 Month forecast', val: `${fmt(a.exp.total)}${g != null ? ` (${pct(g)})` : ''}` }, { name: diff >= 0 ? '📈 Ahead of last month' : '📉 Behind last month', val: fmt(Math.abs(diff)) }, { name: 'FF / GV', val: `${fmt(m.ff.total)} / ${fmt(m.gv.total)}` }, ...(top ? [{ name: '🏆 Top agent', val: `${top.name} · ${fmt(top.cur)}` }] : []), { name: '🟢 Active / 😴 Inactive', val: `${fmt(act)} / ${fmt(ina)}` }, { name: '📦 Total stock', val: fmt(stock) }, { name: '🚚 Dispatch need', val: fmt(need) }, { name: '🚨 Alerts', val: String(alertsList().length) }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
          sug: ['koi alert hai', 'top agents', 'inactive agents', 'pichle 7 din ka total'],
          say: `आज की ब्रीफ़िंग। इस महीने अभी तक ${fmt(a.total)} टैग्स। रन रेट रोज़ ${fmt(a.rate.total)}, महीने का अंदाज़ा ${fmt(a.exp.total)}। पिछले महीने से हम ${fmt(Math.abs(diff))} टैग्स ${diff >= 0 ? 'आगे' : 'पीछे'} हैं।${top ? ` टॉप एजेंट ${nm(top.name)}, ${fmt(top.cur)} टैग्स।` : ''} ${fmt(act)} एजेंट एक्टिव, ${fmt(ina)} इनएक्टिव। कुल स्टॉक ${fmt(stock)}।` };
      }
    }
    // 🎯 v3.125.168 — "30000 karne ke liye roz kitna", "last month barabar karne ke liye", class mix, replacement, aaj ke star, kitne din bache
    {
      const m = monthStats();
      if (m && m.all && m.all.total) {
        const a = m.all, dim = U.daysInMonth ? U.daysInMonth(m.cur) : 30, left = Math.max(0, dim - a.rd), B = { key: `ans:${Date.now()}`, fun: true, view: 'big', stay: 15000 };
        const chip = (L) => L.map((x) => ({ ...x, sub: '', tone: 'chip' }));
        const numM = / (\d{4,6}) /.exec(t.replace(/(\d),(\d)/g, '$1$2')), lakhM = / (\d+(?:\.\d+)?) ?(lakh|lac|हजार|hazar|hajar|thousand|k) /.exec(t);
        const goal = numM ? Number(numM[1]) : lakhM ? Math.round(Number(lakhM[1]) * (/lakh|lac/.test(lakhM[2]) ? 100000 : 1000)) : 0;
        const needQ = has(/ (roz|daily|per day|har din|rozana) /) && has(/ (chahiye|karna|karne|lagega|zaruri|need|required|padega) /);
        if ((goal >= 1000 && has(/ (karne|pahunch\w*|target|tak|complete|pura|poora|achieve|chahiye) /)) || (needQ && has(/ (pichle|last|barabar|beat|todne|cross|target) /))) {
          const g = goal >= 1000 ? goal : a.prevTotal, rem = Math.max(0, g - a.total), per = left ? rem / left : rem;
          if (g > 0) return { ...B, mood: per <= a.rate.total ? 'excited' : 'alert', icon: '🎯', title: `To reach ${fmt(g)}`, big: left ? `${fmt(Math.ceil(per))}/day` : fmt(rem), head: rem <= 0 ? 'Already reached! 🎉' : `${fmt(rem)} tags to go · ${left} days left · current run-rate ${r1(a.rate.total)}/day`,
            rows: chip([{ name: 'Abhi tak', val: fmt(a.total) }, { name: 'Baki', val: fmt(rem) }, { name: 'Din bache', val: String(left) }, { name: 'Isi speed se andaaza', val: fmt(a.exp.total) }]),
            say: rem <= 0 ? `${fmt(g)} का आँकड़ा पार हो चुका है।` : `${fmt(g)} तक पहुँचने के लिए ${fmt(rem)} टैग्स बाकी हैं। बचे ${left} दिन में रोज़ ${fmt(Math.ceil(per))} टैग्स चाहिए। अभी रन रेट ${fmt(a.rate.total)} है।` }; }
        if (has(/ (kitne din|din bache|days left|din baki|days left) /) && has(/ (bache|baki|remaining|left|months|month) /)) return { ...B, mood: 'info', icon: '📅', title: 'Days in month', big: `${left} days`, head: `left · ${a.rd} days of data in`, rows: [], say: `इस महीने के ${left} दिन बचे हैं।` };
        if (has(/ (vc ?4|vc ?20|vc ?5|commercial|class mix|class wise|classwise|car|truck) /) && !has(/ (top|best|sabse|kaun|kiska|agent|agents) /)) { const p = (x) => (a.total ? `${Math.round((x / a.total) * 100)}%` : '');
          return { ...B, mood: 'info', icon: '🚗', title: 'Class-wise (this month)', big: fmt(has(/ vc ?20 /) ? a.vc20 : has(/ (vc ?5|commercial|truck) /) ? a.vc5 : a.vc4), head: has(/ vc ?20 /) ? 'VC20 tags' : has(/ (vc ?5|commercial|truck) /) ? 'VC5+ (commercial) tags' : 'VC4 tags',
            rows: chip([{ name: 'VC4', val: `${fmt(a.vc4)} · ${p(a.vc4)}` }, { name: 'VC20', val: `${fmt(a.vc20)} · ${p(a.vc20)}` }, { name: 'VC5+', val: `${fmt(a.vc5)} · ${p(a.vc5)}` }, { name: 'Roz VC4 / VC20 / VC5+', val: `${r1(a.rate.vc4)} / ${r1(a.rate.vc20)} / ${r1(a.rate.vc5)}` }]),
            say: `इस महीने वी सी 4 के ${fmt(a.vc4)}, वी सी 20 के ${fmt(a.vc20)}, और वी सी 5 प्लस के ${fmt(a.vc5)} टैग्स हुए।` }; }
        if (has(/ (aaj|kal|today|yesterday) /) && has(/ (top|star|best|sabse|kisne|kaun) /)) { let L = []; try { L = insights(); } catch { L = []; } const f = L.find((x) => /^daystar:/.test(x.key)); if (f) return finish(f); }
        if (has(/ (average|avg|ausat|per agent|har agent) /) && has(/ (agent|agents) /)) { const R = allAgentRows(), act = R.filter((r) => r.cur > 0).length; if (act) return { ...B, mood: 'info', icon: '➗', title: 'Per agent average', big: fmt(a.total / act), head: `tags per active agent · ${fmt(act)} active agents`, rows: [], say: `हर एक्टिव एजेंट औसतन ${fmt(a.total / act)} टैग्स कर रहा है।` }; }
      }
    }
    // 📦 "kiska stock khatam", "kisko stock bhejna hai", "high priority kaun" → no stock · high · medium, each with what to do
    if (!has(/ (excel|download|export|poori list|puri list|full list|nikalo|total|kul|kitna|kitne|tl|tls|dead|direct) /) && ((has(/ (stock|maal|tag|tags|स्टॉक|टैग) /) && has(/ (khatam|khtam|khatm|end|low|kam|bhejna|bhejne|bheju|bhejo|bheje|chahiye|zero|0|खत्म|ख़त्म|कम|भेजना|भेजें) /)) || has(/ (dispatch|डिस्पैच|high priority|medium priority|priority|low cover|stock cover|jaldi khatam) /))) {
      const P = stockPlan(has(/ gv /) ? 'GV' : has(/ (ff|first forward) /) ? 'FF' : ''), only = !P ? '' : has(/ high /) ? 'high' : has(/ medium /) ? 'medium' : has(/ (zero|bina|0) /) ? 'out' : '';
      if (P) return finish((only && FF.robotStock.card(only, P[only], nm)) || { key: 'stockask', ...FF.robotStock.answer(P, nm) });
    }
    // 📚 smartQ ki poori catalog — list wale sawaal (top N, FF / GV, TL), "excel / poori list" bolo to panel khulta hai
    {
      const ch = has(/ gv /) ? 'gv' : has(/ (ff|first forward) /) ? 'ff' : 'all';
      const nM = / (?:top|pehle|first) (\d{1,3}) /.exec(t) || / (\d{1,3}) (?:agent|agents|tl|tls|log) /.exec(t), n = nM ? Math.max(1, Math.min(50, Number(nM[1]))) : 7;
      const C = [
        [/ dead ?stock /, 'deadstock'], [/ (stock|maal) .*(par|lekin|but) .*(inactive|band|kaam nahi) /, 'deadstock'], [/ (inactive|band) .*(stock|maal) /, 'deadstock'],
        [/ (zero stock|stock zero|bina stock|no stock hai|stock 0) /, 'nostock'],
        [/ (new|naye|naya|nae) (agent|agents|id) /, 'newagents'], [/ (reactivat\w*|wapas aaye|comeback) /, 'newagents'],
        [/ (biggest drop|bada drop|sabse (zyada|jyada|bada) (gir|drop|nuksan)\w*) /, 'biggestdrop'],
        [/ (pichle|last) (months|month) .*(top|best|sabse) /, tl ? 'lasttl' : 'lastmonth'], [/ (top|best|sabse) .*(pichle|last) (months|month) /, tl ? 'lasttl' : 'lastmonth'],
        [/ (badi team|badi teams|biggest team|sabse (zyada|jyada) agent) /, 'bigtl'], [/ (tl|team) .*inactive agent/, 'inactagentstl'],
        [/ (high growth|growth wale|badh rahe|badhat|improv\w*) /, tl ? 'highgrowthtl' : 'high'],
        [/ direct (agent|agents) /, has(/ (dispatch|bhejna) /) ? 'dispatchDirect' : 'direct'],
        [/ (top|best|sabse) .*vc ?4 /, 'vc4'], [/ vc ?4 .*(top|best|sabse|kaun|kiska) /, 'vc4'], [/ (top|best|sabse) .*vc ?20 /, 'vc20'], [/ vc ?20 .*(top|best|sabse|kaun|kiska) /, 'vc20'], [/ (top|best|sabse) .*(vc ?5|commercial) /, 'vc5'], [/ (vc ?5|commercial) .*(top|best|sabse|kaun|kiska) /, 'vc5'],
        [/ run ?rate .*(agent|kiska|kiski|sabse|top|kaun) /, 'runrate'], [/ (agent|kiska|sabse|top|kaun) .*run ?rate /, 'runrate'],
        [/ inactive (tl|tls|team) /, 'inactivetl']
      ];
      const VAL = { inactive: 'last', top: 'cur', high: 'growth', degrowth: 'growth', dispatch: 'need', dispatchDirect: 'need', vc4: 'vc4', vc20: 'vc20', vc5: 'vc5', nostock: 'cur', direct: 'cur', toptl: 'cur', inactivetl: 'last', degrowthtl: 'growth', highgrowthtl: 'growth', stocktl: 'stock', dispatchtl: 'need', inactagentstl: 'inact', lasttl: 'last', bigtl: 'agents', stockhigh: 'stock', deadstock: 'stock', lowcover: 'stock', lastmonth: 'last', newagents: 'cur', runrate: 'rate' };
      const SUB = { deadstock: 'stock is available, work stopped', lowcover: 'stock for under 5 days', nostock: 'issuing continues, stock 0', newagents: 'new / returned', biggestdrop: 'biggest drop from last month', bigtl: 'agents', inactagentstl: 'inactive agents', runrate: 'tags/day' };
      const hitC = C.find(([re]) => re.test(t));
      const wantList = has(/ (excel|download|sheet|export|poori list|puri list|full list|list nikalo|nikalo) /);
      let key = hitC ? hitC[1] : '';
      if (!key && wantList) key = has(/ (stock|maal) /) ? (tl ? 'stocktl' : 'stockhigh') : has(/ inactive /) ? 'inactive' : has(/ (dispatch|bhejna) /) ? (tl ? 'dispatchtl' : 'dispatch') : has(/ (degrowth|girawat) /) ? (tl ? 'degrowthtl' : 'degrowth') : tl ? 'toptl' : 'top';
      if (key) {
        let a = sqRaw(`${key}|${ch}`, wantList ? 100000 : n) || (ch !== 'all' ? sqRaw(`${key}|all`, wantList ? 100000 : n) : null);
        if (a && a.rows && a.def) {
          const title = `${a.def.title}${ch !== 'all' ? ` · ${ch.toUpperCase()}` : ''}`;
          if (wantList) { setTimeout(() => { try { FF.smartQ.open(a.def.id, 'all'); } catch { /* ignore */ } }, 600); return { key: `ans:${Date.now()}`, fun: true, mood: 'happy', icon: '📥', title, head: `${fmt(a.rows.length)} opened the full list of rows — press the "Excel" button above to download.`, view: 'text', stay: 7000, closeVoice: true, say: `${fmt(a.rows.length)} की पूरी लिस्ट खोल दी है। एक्सेल बटन दबाइए।` }; }
          if (!a.rows.length) return { key: `ans:${Date.now()}`, fun: true, mood: 'happy', icon: '✅', title, head: 'None in this list yet.', view: 'text', stay: 6000, say: 'इस लिस्ट में अभी कोई नहीं है।' };
          const vk = VAL[key] || 'cur', fv = (r) => (vk === 'growth' ? pct(r.growth) : vk === 'rate' ? `${r1(r.rate || 0)}/day` : fmt(r[vk]));
          return { key: `ans:${Date.now()}`, fun: true, mood: 'info', icon: '📋', title, head: `${SUB[key] || a.def.note || ''}`.slice(0, 90), view: 'list', stay: 16000, q: a.def.id,
            rows: a.rows.slice(0, Math.min(n, 10)).map((r) => ({ name: r.name, sub: [r.ch, r.tl].filter(Boolean).join(' · '), val: fv(r), tone: 'chip' })),
            say: listSay(a.rows, (r) => fv(r).replace('/day', ' टैग रोज़').replace('%', ' प्रतिशत')) };
        }
      }
    }
    if (has(/ (run ?rate|रन ?रेट|raftaar|रफ्तार|speed|roz ka|per day|रोज का|रोज़ का|daily average|din ka average) /)) return byKey('rr');
    if (has(/ (andaz\w*|andaj\w*|अंदाज़\w*|अंदाज\w*|expected|projection|forecast|kitna hoga|कितना होगा|month end|months ke ant|महीने के अंत|estimate) /)) return byKey('exp', 'rr');
    if (has(/ (de ?growth|degrowth|girawat|गिरावट|gir (gaya|gaye|rahe|raha)|ghat (gaya|gaye|rahe|raha)|गिर गए|घट) /)) return byKey(tl ? 'degrowthtl' : 'degrowth', 'degrowth');
    if (has(/ (inactive|inactiv|nahi chal rahe|band hain|बंद|इनएक्टिव) /)) return byKey(tl ? 'inacttl' : 'inactive');
    if (has(/ (stock|स्टॉक) /) && has(/ (khatam|end|low|kam|खत्म|कम) /)) return byKey(tl ? 'stocktl' : 'stockend', 'stockend', 'nostock');
    if (has(/ (dispatch|डिस्पैच|bhejna|भेजना) /)) return byKey(tl ? 'dispatchtl' : 'dispatchneed', 'dispatchneed');
    if (has(/ (stock|स्टॉक) /)) return byKey(tl ? 'stocktl' : 'stockhigh', 'stockhigh');
    if (has(/ (kyc|केवाईसी) /)) return byKey('kycdown', 'kyclow', 'kycup');
    if (has(/ (best day|record|sabse (accha|achha|badhiya) din|सबसे अच्छा दिन) /)) return byKey('bestday');
    if (has(/ (ff|first forward|फर्स्ट फॉरवर्ड) /) && has(/ (gv|जीवी) /)) return byKey('ffvsgv');
    if (!has(/ (commission|payout|rate card) /) && / (?:top|pehle|first) (\d{1,3}) /.test(t)) { const n = Math.max(1, Math.min(50, Number(/ (?:top|pehle|first) (\d{1,3}) /.exec(t)[1]))), ch = has(/ gv /) ? 'gv' : has(/ (ff|first forward) /) ? 'ff' : 'all', k = tl ? 'toptl' : has(/ (stock|maal) /) ? 'stockhigh' : 'top', a = sq(`${k}|${ch}`, n);
      if (a && a.rows && a.rows.length) { const vk = k === 'stockhigh' ? 'stock' : 'cur'; return { key: `ans:${Date.now()}`, fun: true, mood: 'happy', icon: '🏆', title: `Top ${n} ${tl ? 'TL' : 'agents'}${ch !== 'all' ? ` · ${ch.toUpperCase()}` : ''}${k === 'stockhigh' ? ' (stock)' : ''}`, head: `${a.rows[0].name} sabse aage — ${fmt(a.rows[0][vk])}`, view: 'list', chart: true, stay: 16000, q: `${k}|${ch}`, rows: a.rows.slice(0, n).map((r, i) => ({ name: `${i + 1}. ${r.name}`, sub: [r.ch, r.tl].filter(Boolean).join(' · '), val: fmt(r[vk]), tone: 'chip' })), say: `टॉप ${n} में सबसे आगे ${nm(a.rows[0].name)}, ${fmt(a.rows[0][vk])}। फिर ${a.rows.slice(1, 3).map((r) => `${nm(r.name)} ${fmt(r[vk])}`).join(', ')}।` }; } }
    if (!has(/ (commission|payout|rate card) /) && has(/ (top|best|sabse (zyada|jyada|upar|aage)|number (one|1)|leader|टॉप|सबसे ज्यादा|सबसे आगे) /)) return byKey(tl ? 'toptl' : 'top', 'top');
    if (has(/ (total|kul|abhi tak|kitne tag|kitne tags|kitna hua|scoreboard|summary|hisab|nov|november|month|mahin\w*|tags? hue|tag hue|hue) /) || has(/ (aaj|kal|today|yesterday|pichle|last|previous|purane) .*(total|tag|tags|issue|issuance|hue|hua) /) || has(/ (graph|chart|trend|din wise|dinwise|day wise|daywise) /) || has(/ \d{1,2} (tareekh|tarikh|taarikh|date) /) || has(/ (hafte|hafta|week|saptah) /) || has(/ (pichle|last|past) \d{1,2} (din|days|day) /) || (has(/ (aage|peeche|piche|behind|ahead) /) && has(/ (pichle|last|previous) /))) {
      const m = monthStats();
      if (m && m.all && m.all.total) {
        const gvQ = has(/ (gv|जीवी) /), ffQ = !gvQ && has(/ (ff|first forward) /);
        const sc = gvQ ? m.gv : ffQ ? m.ff : m.all, lab = gvQ ? 'GV Partner' : ffQ ? 'First Forward' : 'Whole site';
        const d = new Date(), mon = d.toLocaleString('en-IN', { month: 'long' });
        const prevQ = has(/ (pichle|pichla|last|previous|purane|पिछले) /), kalQ = has(/ (kal|yesterday) /), aajQ = has(/ (aaj|today) /) && !kalQ;
        let rowsH = []; let rd = m.all.rd; try { const h = FF.pages.home.monthRows(); rowsH = h.rows || []; } catch { rowsH = []; }
        const dayTotal = (dd) => { const o = { total: 0, vc4: 0, vc20: 0, vc5: 0 }; rowsH.filter((r) => r.day === dd && r.ym === m.cur && (gvQ ? r.channel === 'GV Partner' : ffQ ? r.channel !== 'GV Partner' : true)).forEach((r) => { const q = Number(r.n) || 0; o.total += q; o[r.group === 'VC4' ? 'vc4' : r.group === 'VC20' ? 'vc20' : 'vc5'] += q; }); return o; };
        const chips = (o) => [{ name: 'VC4', val: fmt(o.vc4) }, { name: 'VC20', val: fmt(o.vc20) }, { name: 'VC5+', val: fmt(o.vc5) }].map((x) => ({ ...x, sub: '', tone: 'chip' }));
        const base = { key: `ans:${Date.now()}`, qkey: 'mtd', fun: true, view: 'big', stay: 16000, q: 'summary|all' };
        const dayM = / (\d{1,2}) (tareekh|tarikh|taarikh|date|ko|nov|november) /.exec(t);
        const lastN = / (?:pichle|last|past) (\d{1,2}) (?:din|days|day) /.exec(t), weekQ = has(/ (hafte|hafta|week|saptah) /);
        if (dayM && Number(dayM[1]) >= 1 && Number(dayM[1]) <= 31) { const dd = Number(dayM[1]), o = dayTotal(dd); return { ...base, mood: 'info', icon: '🗓', title: `${lab}: ${dd} ${mon}`, big: fmt(o.total), head: dd > rd ? 'the full data of this day has not arrived yet (only GV live)' : 'us din ka total', rows: chips(o), say: `${dd} तारीख़ को ${fmt(o.total)} टैग्स हुए।` }; }
        const trendQ = has(/ (graph|chart|trend|din wise|dinwise|daily|day wise|daywise|roz ka) /) && !has(/ run ?rate /);
        if (lastN || weekQ || trendQ) { const n = Math.max(1, Math.min(rd, lastN ? Number(lastN[1]) : trendQ ? rd : 7)); const L = []; let tot = 0; for (let dd = rd; dd > rd - n; dd--) { const o = dayTotal(dd); tot += o.total; L.push({ name: `${dd} ${mon.slice(0, 3)}`, val: fmt(o.total), sub: '', tone: 'chip' }); }
          return { ...base, chart: true, mood: 'info', icon: '📆', title: `${lab}: pichle ${n} din`, big: fmt(tot), head: `${rd - n + 1}–${rd} ${mon} · per day ka average ${fmt(tot / n)}`, rows: L, say: `पिछले ${n} दिन में ${fmt(tot)} टैग्स हुए, रोज़ का औसत ${fmt(tot / n)}।` }; }
        if (has(/ (aage|peeche|piche|behind|ahead|same din|same day|is samay|isi din tak|compare|tulna|vs) /) && has(/ (pichle|last|previous) /)) { const diff = sc.r.total - sc.prevSame, pp = sc.prevSame ? Math.round((diff / sc.prevSame) * 100) : null;
          return { ...base, mood: diff >= 0 ? 'excited' : 'alert', icon: diff >= 0 ? '📈' : '📉', title: `${lab}: is month vs last month`, big: `${diff >= 0 ? '+' : ''}${fmt(diff)}`, head: `${rd} tareekh tak: is month ${fmt(sc.r.total)} · last month ${fmt(sc.prevSame)}${pp != null ? ` (${pct(pp)})` : ''}`, rows: [{ name: 'Is month (kal tak)', val: fmt(sc.r.total) }, { name: 'Last month same din tak', val: fmt(sc.prevSame) }, { name: 'Last month poora', val: fmt(sc.prevTotal) }, { name: 'Is month andaaza', val: fmt(sc.exp.total) }].map((x) => ({ ...x, sub: '', tone: 'chip' })),
            say: `${rd} तारीख़ तक इस महीने ${fmt(sc.r.total)} टैग्स हुए, पिछले महीने इसी दिन तक ${fmt(sc.prevSame)} थे। यानी हम ${fmt(Math.abs(diff))} टैग्स ${diff >= 0 ? 'आगे' : 'पीछे'} हैं।` }; }
        if (prevQ) return { ...base, mood: 'info', icon: '📅', title: `${lab}: last month`, big: fmt(sc.prevTotal), head: 'the total of the whole last month', rows: [], say: `पिछले महीने ${lab === 'Whole site' ? 'पूरी साइट' : lab} का टोटल ${fmt(sc.prevTotal)} टैग्स था।` };
        if (kalQ) { const o = dayTotal(rd); return { ...base, mood: 'info', icon: '🗓', title: `${lab}: kal (${rd} ${mon})`, big: fmt(o.total), head: 'yesterday total (the data that came in Home)', rows: chips(o), say: `कल ${rd} तारीख़ को ${fmt(o.total)} टैग्स हुए।` }; }
        if (aajQ) { const o = dayTotal(d.getDate()); return { ...base, mood: 'info', icon: '☀️', title: `${lab}: aaj`, big: fmt(o.total), head: 'today so far (only GV is live, FF today data arrives tomorrow)', rows: chips(o), say: `आज अभी तक ${fmt(o.total)} टैग्स हुए। ध्यान रहे, आज का सिर्फ़ जी वी लाइव आता है।` }; }
        const g = sc.prevTotal ? Math.round(((sc.exp.total - sc.prevTotal) / sc.prevTotal) * 100) : null;
        return { ...base, mood: g != null && g < 0 ? 'alert' : 'excited', icon: '📊', title: `${lab}: ${mon} ka total`, big: fmt(sc.total), head: '1 se aaj tak (aaj ka GV live milakar)',
          rows: [{ name: 'VC4', val: fmt(sc.vc4) }, { name: 'VC20', val: fmt(sc.vc20) }, { name: 'VC5+', val: fmt(sc.vc5) }, ...(gvQ || ffQ ? [] : [{ name: 'First Forward', val: fmt(m.ff.total) }, { name: 'GV Partner', val: fmt(m.gv.total) }])].map((x) => ({ ...x, sub: '', tone: 'chip' })),
          foot: `Kal tak run-rate ${r1(sc.rate.total)}/day · month forecast ≈ ${fmt(sc.exp.total)}${g != null ? ` (${pct(g)})` : ''}`,
          say: `${lab === 'Whole site' ? 'पूरी साइट' : lab} का इस महीने अभी तक कुल ${fmt(sc.total)} टैग्स। रोज़ का रन रेट लगभग ${fmt(sc.rate.total)}, और महीने के आख़िर तक करीब ${fmt(sc.exp.total)} का अंदाज़ा है।` };
      }
      return byKey('sitetotal', 'summary');
    }
    return null;
  }
  // 🔎 samajh nahi aaya? → sabse milta sawaal (smartQ) ka jawab, warna madad ki list
  async function fuzzyItem(q) {
    try {
      if (!FF.smartQ && FF.lazy && FF.lazy.inject) await FF.lazy.inject('smartQ');
      const sg = FF.smartQ && FF.smartQ.suggest ? FF.smartQ.suggest(` ${q}`, 3) : [];
      const hit = (sg || []).find((x) => x && x.q && x.q !== '__catalog');
      if (hit) {
        const a = FF.smartQ.answer(hit.q, hit.qn || 10);
        if (a && a.rows && a.rows.length) {
          const cols = (a.def.cols || []).filter((k) => k !== 'name');
          const num = cols.find((k) => typeof a.rows[0][k] === 'number') || cols[0];
          const rows = a.rows.slice(0, 7).map((r) => ({ name: r.name || r.tl || '—', sub: r.ch || '', val: num ? fmt(r[num]) : '', tone: 'chip' }));
          const title = a.def.title || 'Jawab';
          return { key: `ans:${Date.now()}`, fun: true, mood: 'happy', icon: '💬', title, head: `"${q}" ke liye sabse milta sawaal`, view: 'list', rows, stay: 14000, q: hit.q,
            say: listSay(rows, (r) => r.val) };
        }
      }
    } catch { /* ignore */ }
    try { const L = JSON.parse(localStorage.getItem('gemsMiss') || '[]'); if (!L.includes(q)) { L.unshift(String(q).slice(0, 120)); localStorage.setItem('gemsMiss', JSON.stringify(L.slice(0, 30))); } } catch { /* ignore */ }
    return { key: `ans:${Date.now()}`, fun: true, mood: 'curious', icon: '🤔', title: 'Tell me a bit more', head: 'Ask like this: "run rate", "this month total", "top agents", "stock running out", "Rahul issuance", "open performance", "open settings".', view: 'text', stay: 12000,
      say: 'थोड़ा और साफ़ बताइए। जैसे रन रेट, इस महीने का टोटल, टॉप एजेंट, या किसी एजेंट का नाम।' };
  }
  // 📥 jawab se pehle data pakka load ho (kisi bhi page par — pehle sirf Home / Performance khula ho tab hi sahi aata tha)
  let ensAt = 0, ensP = null;
  const ffLoaded = () => { try { return FF.smartQ._rows.ffRows().length > 0; } catch { return false; } };
  function ensureData() {
    if (ffLoaded() && Date.now() - ensAt < 5 * 60e3) return Promise.resolve();
    if (ensP) return ensP;
    const jobs = [];
    try { if (FF.lazy && FF.lazy.need) jobs.push(Promise.resolve(FF.lazy.need('performance')).then(() => { const P = FF.pages && FF.pages.performance; return P && P.ensureLoaded ? P.ensureLoaded({ light: true }) : null; })); } catch { /* ignore */ }
    try { if (FF.gv && FF.gv.need) jobs.push(FF.gv.need('report')); } catch { /* ignore */ }
    ensP = Promise.race([Promise.allSettled(jobs), wait(ffLoaded() ? 4000 : 20000)]).then(() => { ensAt = Date.now(); ensP = null; });
    return ensP;
  }
  async function answerItem(q) {
    q = deva(q);
    try { await ensureData(); } catch { /* ignore */ }
    if (!FF.smartQ && FF.lazy && FF.lazy.inject) { try { await FF.lazy.inject('smartQ'); } catch { /* optional */ } }
    for (const fn of ctxFns) { try { const it = fn(q); if (it) return it; } catch { /* next */ } }
    if (q === '@todo') return srvItem(/^srv:todo:/) || { key: 'todo-none', fun: true, mood: 'curious', icon: '📋', title: 'Today\'s to-dos', head: 'The to-do list is not ready yet — let the data arrive in the morning.', view: 'text', stay: 5000 };
    if (q === '@badges') return srvItem(/^srv:badges:/) || { key: 'bdg-none', fun: true, mood: 'curious', icon: '🎖', title: 'Badges', head: 'No new badge yet.', view: 'text', stay: 5000 };
    if (q === '@rems') {
      let L = []; try { L = ((await FF.auth.api('/api/robot/remind')) || {}).items || []; } catch { /* ignore */ }
      return { key: `rems:${Date.now()}`, fun: true, mood: 'info', icon: '⏰', title: `Reminders (${L.length})`, head: L.length ? 'What to remind about' : 'No reminders', view: 'list', stay: 10000, rows: L.slice(0, 7).map((r) => ({ name: r.text, sub: '', val: new Date(r.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), tone: 'chip' })) };
    }
    const rem = parseReminder(q);
    if (rem) {
      await FF.auth.api('/api/robot/remind', 'POST', { at: rem.at, text: rem.text });
      const when = new Date(rem.at).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
      return { key: `rem:${rem.at}`, fun: true, mood: 'happy', cls: 'greet', icon: '⏰', title: 'Okay, I will remind you!', head: `${when} — "${rem.text}"`, view: 'text', stay: 6000, say: `ठीक है, ${new Date(rem.at).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })} पर याद दिला दूँगा: ${rem.text}` };
    }
    if (/\b(alert|alerts|dhyan|khatra|problem|dikkat|pareshani|kya gadbad|gadbad|warning|chetavni)\b/i.test(q)) return alertsItem(true);
    if (/\bkyc\b/i.test(q)) await loadKycMap();
    try { const ti = await tollItem(q); if (ti) return ti; } catch { /* ignore */ }
    try { const di = await dataItem(q); if (di) return di; } catch { /* ignore */ }
    const ii = intentItem(q);
    if (ii) { if (!ffLoaded() && /^(👤|👥|🔎|🆚|📦|🚚|🧑‍🤝‍🧑|🏅|⛽|🏆|📋|🗞)$/.test(ii.icon || '')) { ii.foot = '⚠ First Forward data has not loaded yet (Google Sheet is slow) — this answer may be incomplete, ask again after 1 minute.'; ii.say = `ध्यान दें, फ़र्स्ट फ़ॉरवर्ड का डेटा अभी लोड नहीं हुआ, जवाब अधूरा हो सकता है। ${ii.say || ''}`; } return ii; }
    try { // "अंकुर की कमीशन / wrong vrn / chassis" → assistant ko saaf naam do
      const tq = ` ${String(q).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;
      const kw = /(commission|payout|kamai|wrong vrn|wrong|chassis|replacement)/.exec(tq);
      if (kw) { const e = findEntity(tq); if (e && e.agents && e.agents.length === 1) q = `${e.agents[0].name} ka ${kw[1] === 'kamai' || kw[1] === 'payout' ? 'commission' : kw[1]}`; }
    } catch { /* ignore */ }
    if (!FF.assistant && FF.lazy && FF.lazy.inject) await FF.lazy.inject('assistant');
    let html = FF.assistant && FF.assistant.answer ? await FF.assistant.answer(q) : '';
    if (!html || /Ye samajh nahi aaya|JARVIS AI is off|did not understand|main data assistant hoon|I am a data assistant/i.test(String(html))) { const fb = await fuzzyItem(q); if (fb) return fb; }
    const tmp = document.createElement('div'); tmp.innerHTML = String(html || 'I do not have an answer to this yet 🙈');
    tmp.querySelectorAll('script,style,iframe').forEach((n) => n.remove());
    const tx = tmp.cloneNode(true); tx.querySelectorAll('td,th,li,p,div,tr,br,b').forEach((n) => n.append(' ')); tx.querySelectorAll('tr,li,p').forEach((n) => n.append(' · '));
    const text = (tx.textContent || '').replace(/\s+/g, ' ').replace(/(\s·\s*)+/g, ' · ').trim();
    return { key: `ans:${Date.now()}`, fun: true, mood: 'happy', icon: '💬', title: 'JARVIS answer', head: q, view: 'html', html: tmp.innerHTML, text: text.slice(0, 900), stay: Math.min(25000, 6000 + text.length * 40), say: text.slice(0, 400) };
  }
  let asking = false;
  async function askRobot(q, inConvo) {
    asking = true; // tick beech me apna update na daale
    if (skip) skip('ask');
    if (el) { el.dataset.mood = 'curious'; el.classList.add('rest'); confetti('curious'); }
    let item;
    try { item = await answerItem(String(q || '')); } catch (e) { item = { key: `ans:${Date.now()}`, fun: true, mood: 'sad', icon: '🙈', title: 'No answer found', head: String(e.message || e), view: 'text', stay: 5000 }; }
    let n = 0; while (busy && n++ < 80) await wait(100);
    asking = false;
    item.convoOk = true;
    const p = show(item);
    return inConvo ? item : p;
  }
  function listen(btn) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { note('🎙 Asking by voice does not work in this browser — type your question'); return; }
    const r = new SR(); r.lang = 'hi-IN'; r.interimResults = false; r.maxAlternatives = 1;
    if (btn) btn.classList.add('rec');
    r.onresult = (e) => { const q = e.results[0][0].transcript; closeHist(); askRobot(q); };
    r.onend = () => { if (btn) btn.classList.remove('rec'); };
    r.onerror = () => { if (btn) btn.classList.remove('rec'); };
    try { r.start(); } catch { /* already */ }
  }
  // 🎙 v3.125.156 — "Hey JARVIS / Hii JARVIS" bolo → "hii Tarun Sir, main aapki kya help karu?" → then kuch bhi poochho
  let convo = false, lastSpoken = null;
  let wakeR = null, wakeLastErr = '', wakeLang = 'hi-IN', wakeDenied = false, wakeBusy = false, wakeNoted = false;
  const WAKE_RE = /(jarvis|jarvish|jaarvis|जार्विस|जारविस|जर्विस|जार्विज|gems?|jems?|jem|james|games|जेम्स?|जैम्स?|जेम्ज|जेमस|जेंस|जिम्स|जेम|जैम|गेम्स|जेन्स)/i;
  const SRC = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  function wakeStop() { const r = wakeR; wakeR = null; if (r) { try { r.onresult = r.onend = r.onerror = null; r.abort(); } catch { /* ignore */ } } }
  function listenOnce(ms) { // ek sawaal sunke text lauta do ('' = nothing bola)
    return new Promise((resolve) => {
      const SR = SRC(); if (!SR) return resolve('');
      const r = new SR(); r.lang = 'hi-IN'; r.interimResults = false; r.maxAlternatives = 1; let got = '', fin = false;
      const end = () => { if (fin) return; fin = true; clearTimeout(tm); try { r.abort(); } catch { /* ignore */ } resolve(got); };
      const tm = setTimeout(end, ms || 9000);
      r.onresult = (e) => { got = (e.results[0] && e.results[0][0] && e.results[0][0].transcript) || ''; end(); };
      r.onend = end; r.onerror = end;
      try { r.start(); } catch { end(); }
    });
  }
  // 💬 v3.125.164 — JARVIS Voice: ChatGPT / Google Assistant jaisa baat-cheet screen (live bolna, typing jawab, orb animation)
  const GV_CSS = `#gems-voice{position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;background:rgba(10,14,30,.99);color:#eff6ff;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;animation:gvIn .22s ease}
@media(min-width:760px){#gems-voice{inset:auto 18px 18px auto;width:420px;height:min(680px,86vh);border-radius:22px;box-shadow:0 20px 60px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.12)}}
@keyframes gvIn{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
#gems-voice .gv-h{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid rgba(255,255,255,.08)}
#gems-voice .gv-h b{font-size:16px;flex:1}#gems-voice .gv-x{background:none;border:0;color:#cbd5e1;font-size:22px;cursor:pointer;padding:4px 8px}
#gems-voice .gv-orb{width:34px;height:34px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#8ab4ff,#2563eb 60%,#0b2a5b);box-shadow:0 0 0 0 rgba(56,189,248,.6);flex:none}
#gems-voice[data-s=listen] .gv-orb{animation:gvPulse 1.3s infinite}
#gems-voice[data-s=think] .gv-orb{animation:gvSpin 1s linear infinite;background:conic-gradient(#8ab4ff,#2563eb,#5eead4,#8ab4ff)}
#gems-voice[data-s=speak] .gv-orb{animation:gvBeat .5s ease-in-out infinite alternate}
@keyframes gvPulse{0%{box-shadow:0 0 0 0 rgba(56,189,248,.65)}100%{box-shadow:0 0 0 22px rgba(56,189,248,0)}}
@keyframes gvSpin{to{transform:rotate(360deg)}}@keyframes gvBeat{from{transform:scale(.88)}to{transform:scale(1.18)}}
#gems-voice .gv-wave-wrap{display:none;padding:8px 16px 2px;justify-content:center;align-items:center;background:linear-gradient(180deg,rgba(37,99,235,.12),transparent)}
#gems-voice[data-s=listen] .gv-wave-wrap,#gems-voice[data-s=speak] .gv-wave-wrap{display:flex}
#gems-voice .gv-wave{display:flex;align-items:center;gap:4px;height:32px}
#gems-voice .gv-wave i{width:4px;height:12px;border-radius:4px;background:linear-gradient(180deg,#38bdf8,#60a5fa,#f59e0b);animation:gvWaveBounce 1.1s ease-in-out infinite alternate}
#gems-voice[data-s=listen] .gv-wave i{background:linear-gradient(180deg,#22c55e,#06b6d4,#2563eb);animation-duration:.75s}
#gems-voice .gv-wave i.wv-1{animation-delay:0.05s}#gems-voice .gv-wave i.wv-2{animation-delay:0.18s}#gems-voice .gv-wave i.wv-3{animation-delay:0.32s}#gems-voice .gv-wave i.wv-4{animation-delay:0.12s}
#gems-voice .gv-wave i.wv-5{animation-delay:0.25s}#gems-voice .gv-wave i.wv-6{animation-delay:0.42s}#gems-voice .gv-wave i.wv-7{animation-delay:0.15s}#gems-voice .gv-wave i.wv-8{animation-delay:0.35s}
#gems-voice .gv-wave i.wv-9{animation-delay:0.22s}#gems-voice .gv-wave i.wv-10{animation-delay:0.48s}#gems-voice .gv-wave i.wv-11{animation-delay:0.28s}#gems-voice .gv-wave i.wv-12{animation-delay:0.1s}
@keyframes gvWaveBounce{0%{height:6px;opacity:.45}50%{height:28px;opacity:1}100%{height:12px;opacity:.7}}
#gems-voice .gv-log{flex:1;overflow:auto;padding:14px 14px 6px;display:flex;flex-direction:column;gap:10px;scroll-behavior:smooth}
#gems-voice .gv-m{max-width:88%;padding:10px 13px;border-radius:16px;font-size:15px;line-height:1.45;word-wrap:break-word;animation:gvIn .2s ease}
#gems-voice .gv-m.me{align-self:flex-end;background:#1d4ed8;border-bottom-right-radius:5px}
#gems-voice .gv-m.bot{align-self:flex-start;background:rgba(255,255,255,.09);border-bottom-left-radius:5px}
#gems-voice .gv-m.live{opacity:.65;font-style:italic}
#gems-voice .gv-dots i{display:inline-block;width:7px;height:7px;margin:0 2px;border-radius:50%;background:#93c5fd;animation:gvDot 1s infinite}
#gems-voice .gv-dots i:nth-child(2){animation-delay:.15s}#gems-voice .gv-dots i:nth-child(3){animation-delay:.3s}
@keyframes gvDot{0%,80%,100%{opacity:.25;transform:translateY(0)}40%{opacity:1;transform:translateY(-4px)}}
#gems-voice .gv-card{margin-top:8px;padding:8px 10px;border-radius:12px;background:rgba(0,0,0,.25);animation:gvIn .35s ease;max-height:42vh;overflow:auto;font-size:14px}
#gems-voice .gv-big{font-size:28px;font-weight:800;color:#7dd3fc}
#gems-voice .gv-r{display:flex;justify-content:space-between;gap:10px;padding:3px 0;border-bottom:1px dashed rgba(255,255,255,.08)}
#gems-voice .gv-r span:last-child{font-weight:700;color:#bae6fd}#gems-voice .gv-foot{margin-top:6px;opacity:.75;font-size:12.5px}
#gems-voice table{width:100%;border-collapse:collapse;font-size:13px}#gems-voice td,#gems-voice th{padding:3px 5px;border-bottom:1px solid rgba(255,255,255,.08);text-align:left}
#gems-voice .gv-bar{display:grid;grid-template-columns:minmax(64px,38%) 1fr auto;gap:8px;align-items:center;padding:3px 0;font-size:13px}#gems-voice .gv-bar span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#gems-voice .gv-bar i{height:9px;background:rgba(255,255,255,.08);border-radius:6px;overflow:hidden}#gems-voice .gv-bar b{display:block;height:100%;border-radius:6px;background:linear-gradient(90deg,#2563eb,#38bdf8);animation:gvGrow .6s ease}#gems-voice .gv-bar em{font-style:normal;font-weight:700;color:#bae6fd}@keyframes gvGrow{from{width:0}}
#gems-voice .gv-sug{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}#gems-voice .gv-sug button{background:rgba(56,189,248,.16);border:1px solid rgba(56,189,248,.35);color:#e0f2fe;border-radius:16px;padding:5px 10px;font-size:12.5px;cursor:pointer}
#gems-voice .gv-f{display:flex;gap:8px;padding:10px 12px 14px;align-items:center;border-top:1px solid rgba(255,255,255,.08)}
#gems-voice .gv-f input{flex:1;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);color:#fff;border-radius:22px;padding:10px 14px;font-size:15px;outline:none}
#gems-voice .gv-mic{width:46px;height:46px;border-radius:50%;border:0;background:#2563eb;color:#fff;font-size:20px;cursor:pointer;flex:none}
#gems-voice[data-s=listen] .gv-mic{background:#e11d48;animation:gvPulse 1.3s infinite}
#gems-fab{position:fixed;left:12px;bottom:92px;z-index:2147482000;width:48px;height:48px;border-radius:50%;border:0;background:linear-gradient(135deg,#2563eb,#0ea5e9);color:#fff;font-size:22px;box-shadow:0 6px 18px rgba(37,99,235,.45);cursor:pointer}
@media(min-width:760px){#gems-fab{bottom:20px;left:20px;width:44px;height:44px}}
#gems-voice .gv-h small{display:block;font-size:12px;font-weight:500;opacity:.75;letter-spacing:0}
#gems-voice .gv-orb{cursor:pointer}#gems-voice .gv-m.me code{font:inherit;background:none;border:0;padding:0;color:inherit;white-space:normal}
#gems-voice .gv-t{background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:#e2e8f0;border-radius:14px;font-size:12px;padding:5px 9px;cursor:pointer;white-space:nowrap}
#gems-voice .gv-t[aria-pressed=true]{background:rgba(34,197,94,.18);border-color:rgba(34,197,94,.55);color:#bbf7d0}
#gems-voice .gv-m.filler{opacity:.7;font-size:13.5px}
#gems-voice .gv-sug button:first-child:nth-last-child(n+2){border-color:rgba(56,189,248,.8)}
#gems-voice .gv-wa{margin-top:6px;padding:9px 11px;border-radius:10px;background:rgba(34,197,94,.12);border:1px solid rgba(34,197,94,.35)}#gems-voice .gv-wa code{font:inherit;white-space:pre-line;background:none;border:0;padding:0;color:inherit}#gems-voice .gv-sug2{display:flex;gap:8px;margin-top:8px}#gems-voice a.gv-t{text-decoration:none}
#gems-voice .gv-learn{position:absolute;inset:62px 0 0 0;background:#0a0e1e;z-index:3;overflow:auto;padding:14px 16px 24px;border-radius:0 0 22px 22px;font-size:14px}#gems-voice .gv-learn h4{margin:14px 0 6px;font-size:13px;color:#7dd3fc}#gems-voice .gv-learn p{margin:4px 0;opacity:.8;line-height:1.45}#gems-voice .gv-lr{display:flex;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,.08)}#gems-voice .gv-lr>span{flex:1;min-width:0;overflow-wrap:anywhere}#gems-voice .gv-lr small{opacity:.6}#gems-voice .gv-lr input{flex:1;min-width:0;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.16);color:#fff;border-radius:10px;padding:6px 9px;font-size:13px}#gems-voice .gv-lr code{font:inherit;background:none;border:0;padding:0;color:inherit}
@media(max-width:480px){#gems-voice .gv-t .tx{display:none}}`;
  let gvEl = null, gvRec = null, gvOpen = false, gvGen = 0;
  const gvSet = (st) => { if (!gvEl) return; gvEl.dataset.s = st; const e = gvEl.querySelector('.gv-st'); if (e) e.textContent = { listen: 'Listening…', think: 'Checking…', speak: 'Speaking · tap to stop', idle: 'Ready' }[st] || ''; };
  const BYE_RE = /(^|\s)(bas|bus|ruko|ruk jao|stop|band karo|chup|ho gaya|bye|goodbye|that'?s all|dhanyawad bas|thank you bas|बस|रुको|रुक जाओ|चुप|बंद करो|हो गया|बाय)(\s|$)/i;
  function gvMsg(role, html, cls) {
    const log = gvEl && gvEl.querySelector('.gv-log'); if (!log) return null;
    const d = document.createElement('div'); d.className = `gv-m ${role}${cls ? ` ${cls}` : ''}`; d.innerHTML = html; log.appendChild(d); log.scrollTop = log.scrollHeight; return d;
  }
  const gvScroll = () => { const l = gvEl && gvEl.querySelector('.gv-log'); if (l) l.scrollTop = l.scrollHeight; };
  const mine = (t) => `<code>${esc(t)}</code>`;   // the user's own words: the page translator leaves <code> alone
  function gvCard(it) {
    let h = '';
    if (it.big) h += `<div class="gv-big">${esc(it.big)}</div>`;
    if (it.view === 'html' && it.html) h += `<div>${it.html}</div>`;
    else if (it.chart && (it.rows || []).length) { const num = (v) => Number(String(v).replace(/[^\d.-]/g, '')) || 0, mx = Math.max(1, ...it.rows.map((r) => num(r.val))); h += it.rows.slice(0, 31).map((r) => `<div class="gv-bar"><span>${esc(r.name)}</span><i><b style="width:${Math.max(3, Math.round((num(r.val) / mx) * 100))}%"></b></i><em>${esc(r.val)}</em></div>`).join(''); }
    else if ((it.rows || []).length) h += (it.rows || []).slice(0, 12).map((r) => `<div class="gv-r"><span>${esc(r.name || '')}${r.sub ? ` <small style="opacity:.6">${esc(r.sub)}</small>` : ''}</span><span>${esc(r.val == null ? '' : r.val)}</span></div>`).join('');
    if (it.foot) h += `<div class="gv-foot">${esc(it.foot)}</div>`;
    return h;
  }
  async function gvType(el, text, gen) { // ek-ek akshar, ChatGPT jaisa
    const t = String(text || ''); el.textContent = '';
    const step = Math.max(1, Math.round(t.length / 160));
    for (let i = 0; i < t.length; i += step) { if (gen !== gvGen) return; el.textContent = t.slice(0, i + step); gvScroll(); await new Promise((r) => setTimeout(r, 16)); }
    el.textContent = t;
  }
  function gvListen(onInterim, maxMs) { // → final text ('' agar chup)
    return new Promise((resolve) => {
      const SR = SRC(); if (!SR) return resolve({ text: '', err: 'nosr' });
      try { if (FF.assistant && FF.assistant.stopWake) FF.assistant.stopWake(); } catch { /* ignore */ }
      let r = null, again = 0, t0 = 0;
      let fin = false, got = '', er = '', part = '';
      const end = () => { if (fin) return; if (!got && !er && !part && Date.now() - t0 < 1500 && again++ < 4 && gvOpen) { setTimeout(begin, 250); return; } if (!got && part) got = part; fin = true; clearTimeout(tm); gvRec = null; try { r.abort(); } catch { /* ignore */ } resolve({ text: got, err: er }); };
      const tm = setTimeout(() => { again = 9; if (part) { clearTimeout(more); more = setTimeout(() => { fin || end(); }, 2500); } else end(); }, maxMs || 8000); let more = 0;
      const begin = () => {
        if (fin) return; r = new SR(); gvRec = r; r.lang = wakeLang; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1; t0 = Date.now();
        r.onresult = (e) => { let t = ''; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; part = t; if (onInterim) onInterim(t); if (e.results[e.results.length - 1].isFinal) { got = t; end(); } };
        r.onerror = (e) => { er = (e && e.error) || ''; if (er === 'no-speech' || er === 'aborted') er = ''; if (er) end(); };
        r.onend = end;
        try { r.start(); } catch { setTimeout(end, 200); }
      };
      begin();
    });
  }
  function gvClose(why) {
    gvGen += 1; gvOpen = false; convo = false; wakeBusy = false;
    try { if (gvRec) gvRec.abort(); } catch { /* ignore */ } gvRec = null;
    stopSpeech(); diarySave();
    const e = gvEl; gvEl = null; if (e) { e.style.transition = 'opacity .2s'; e.style.opacity = '0'; setTimeout(() => e.remove(), 220); }
    topBtn();
    if (skip && why !== 'quiet') skip('convo');
  }
  // ---------------------------------------------------------------- 🗣️ v3.125.1042: a talk like between two people (jarvisTalk.js decides what is said)
  let talk = null, talkReq = { at: 0, n: 0 }, mixAll = null;
  /** This month's kinds of tags per agent: { n, rep, chassis, wrong, com } */
  function mixMap() {
    if (mixAll && Date.now() - mixAll.at < 3 * 60e3) return mixAll;
    const by = new Map(), site = { n: 0, rep: 0, chassis: 0, com: 0 }, cur = U.reportYm ? U.reportYm() : '';
    const add = (ch, r, q) => { if (!q || r.ym !== cur) return; const k = `${ch}|${NK(r.name || r.agentName)}`, o = by.get(k) || { n: 0, rep: 0, chassis: 0, wrong: 0 }, kind = `${r.vrnType || ''} ${r.tagType || ''}`, rep = /replacement/i.test(`${r.type || ''} ${r.status || ''}`), cha = /chassis/i.test(kind);
      o.n += q; site.n += q; if (rep) { o.rep += q; site.rep += q; } if (cha) { o.chassis += q; site.chassis += q; } if (/wrong/i.test(kind)) o.wrong += q; if (!/^VC(4|20)$/.test(String(r.group || ''))) site.com += q; by.set(k, o); };
    try { (FF.store.get('agentClass') || []).forEach((r) => { if (r.channel === 'First Forward') add('FF', r, Number(r.n) || 0); }); } catch { /* not loaded */ }
    try { (FF.gv.issuanceRows() || []).forEach((r) => add('GV', r, Number(r.n) || 1)); } catch { /* not loaded */ }
    site.com = site.n ? site.com / site.n : 0;
    return (mixAll = { at: Date.now(), by, site });
  }
  const sumRows = (A, k) => A.reduce((n, r) => n + (Number(r[k]) || 0), 0);
  /** Tags a day that are needed from now on to reach last month. */
  function catchUp(r) { try { const m = monthStats(); if (!m || !(r.last > r.cur)) return 0; const left = m.all.dim - m.all.rd; return left > 0 ? Math.ceil((r.last - r.cur) / left) : 0; } catch { return 0; } }
  function teamOf(name) {
    const A = allAgentRows().filter((r) => !r.direct && r.tl && NK(r.tl) === NK(name)); if (!A.length) return null;
    const o = { kind: 'tl', name, ch: [...new Set(A.map((r) => r.ch))].join('+'), direct: true, tl: '', agents: A.length, active: A.filter((r) => r.cur > 0).length, list: A };
    ['cur', 'last', 'vc4', 'vc20', 'vc5', 'stock', 'st4', 'rate', 'need', 'proj'].forEach((k) => { o[k] = sumRows(A, k); });
    const exp = A.reduce((n, r) => n + (Number(r.proj) || (r.last > 0 && r.growth != null ? r.last * (1 + r.growth / 100) : r.cur)), 0); o.growth = o.last > 0 ? Math.round((exp / o.last - 1) * 100) : null; o.catchUp = catchUp(o); return o;
  }
  const dress = (r) => (r && r.kind !== 'tl' ? { ...r, growth: r.growth == null ? null : Math.round(r.growth), catchUp: catchUp(r) } : r);
  const partsOf = (r) => (r.kind === 'tl' ? r.list : r.parts || [r]);
  function mixOf(r) { const m = mixMap(), o = { n: 0, rep: 0, chassis: 0, wrong: 0 }; partsOf(r).forEach((x) => { const y = m.by.get(`${x.ch}|${NK(x.name)}`); if (y) Object.keys(o).forEach((k) => { o[k] += y[k]; }); }); return o; }
  function gapOf(r) { const S = series(); if (!S || !S.last) return null; let best = ''; partsOf(r).forEach((x) => { const o = S.ag.get(`${x.ch === 'GV' ? 'gv' : 'ff'}|${NK(x.name)}`); if (o) for (const [d, v] of o.days) if (v > 0 && d > best) best = d; }); if (!best) return null; const m = monthStats(), upTo = m ? `${m.cur}-${String(m.all.rd).padStart(2, '0')}` : S.last; return Math.max(0, daysBetween(best, upTo < S.last ? upTo : S.last)); }
  function officeNow() { try { const d = JSON.parse(localStorage.getItem('ff_office_stock') || 'null'), lim = { VC4: 10000, VC5: 1000, VC6: 1000, VC7: 1000, VC12: 1000, VC16: 1000 }, set = ((FF.auth.settings || {}).stockMapAlert || {}).limits || {}; return d && d.map ? d.map.rows.map((r) => ({ cls: r.cls, n: Number(r.office) || 0, low: (Number(r.office) || 0) < (set[r.cls] === '' || set[r.cls] == null || !Number.isFinite(Number(set[r.cls])) ? lim[r.cls] || 0 : Number(set[r.cls])) })).sort((a, b) => b.n - a.n) : null; } catch { return null; } }
  const diarySave = () => { try { const d = talk && talk.diary(); if (d) mindSave(d, []); } catch { /* optional */ } };
  async function talkFresh() { // what he can bring up by himself; asked at the start of a talk
    try { if (FF.store && FF.store.need) FF.store.need('agentClass').then(() => { mixAll = null; }).catch(() => {}); } catch { /* optional */ }
    try { const d = await FF.auth.api('/api/tag-requests'); talkReq = { at: Date.now(), n: ((d && d.requests) || []).filter((r) => r.status === 'pending' || r.status === 'submitted').length }; } catch { /* optional */ }
  }
  /** Things on the site worth saying, most important first. Direct agents and TL teams only. */
  function watchList() {
    const out = [], route = ((location.hash || '').match(/^#\/([\w-]+)/) || [])[1] || 'home', add = (id, hi, en, x) => out.push({ id, hi, en, ...(x || {}) });
    try { const P = stockPlan(''); if (P && P.out.length) { const a = P.out[0], n = P.out.length, w = a.agents ? `टी एल ${nm(a.name)} की टीम` : nm(a.name); add('out', `${n > 1 ? `${fmt(n)} लोग काम कर रहे हैं पर उनके पास स्टॉक ही नहीं है। सबसे ज़्यादा काम ${w} का है, इस महीने ${fmt(a.cur)} टैग।` : `${w} का काम चालू है पर स्टॉक ज़ीरो है।`}`, `${n > 1 ? `${fmt(n)} are working without stock, first ${a.name}` : `${a.name} is working without stock`} (${fmt(a.cur)} tags this month).`, { askHi: 'सबकी लिस्ट बता दूँ?', askEn: 'Shall I read the list?', more: 'zero stock priority' }); }
      if (P && P.high.length) { const a = P.high[0], n = P.high.length; add('high', `हाई प्रायोरिटी में ${fmt(n)} ${n > 1 ? 'लोग हैं' : 'नाम है'}, ${a.agents ? `टी एल ${nm(a.name)} की टीम` : nm(a.name)} का स्टॉक ${a.endHi} को ख़त्म हो जाएगा।`, `High priority: ${fmt(n)}. The stock of ${a.name} ends on ${a.endEn}.`, { askHi: 'किसको कितना भेजना है, बता दूँ?', askEn: 'Shall I tell you how much to send?', more: 'high priority kaun hai' }); } } catch { /* ignore */ }
    if (talkReq.n > 0) add(`req${talkReq.n}`, `${fmt(talkReq.n)} टैग रिक्वेस्ट अप्रूवल के लिए रुकी हुई ${talkReq.n > 1 ? 'हैं' : 'है'}।`, `${fmt(talkReq.n)} tag request${talkReq.n > 1 ? 's are' : ' is'} waiting for approval.`, route === 'tagRequest' ? {} : { page: 'tagRequest', askHi: 'वो पेज खोल दूँ?' });
    try { alertsList().filter((a) => !/^stk:/.test(a.k)).forEach((a) => { const r = /^off:/.test(a.k) && allAgentRows().find((x) => x.name === a.name); if (r && tlAgentRow(r)) return; add(a.k, `${String(a.say || '').replace(/।$/, '')}।`, `${a.name}: ${a.val}.`, r ? { askHi: 'इनका पूरा हाल बता दूँ?', askEn: 'Shall I tell you more?', who: r.name } : /^toll/.test(a.k) ? { page: 'tollDebit' } : { askHi: 'कौन गिर रहा है, ये बता दूँ?', askEn: 'Shall I tell you who is going down?', more: 'degrowth agents' }); }); } catch { /* ignore */ }
    try { const low = (officeNow() || []).filter((c) => c.low); if (low.length) add('office', `ऑफिस में ${low.slice(0, 2).map((c) => c.cls.replace(/^VC\s?/i, 'वी सी ')).join(' और ')} का स्टॉक कम है, सिर्फ़ ${fmt(low[0].n)} बचे हैं।`, `Office stock is low: ${low.map((c) => `${c.cls} ${fmt(c.n)}`).join(', ')}.`, route === 'home' ? {} : { page: 'home' }); } catch { /* ignore */ }
    try { const up = allAgentRows().filter((r) => !tlAgentRow(r) && r.growth >= 30 && r.cur >= 50).sort((a, b) => b.cur - a.cur)[0]; if (up) add(`up:${up.name}`, `एक अच्छी बात भी है, ${nm(up.name)} इस महीने ${fmt(up.growth)} प्रतिशत ऊपर जा रहे हैं।`, `Good news: ${up.name} is ${fmt(up.growth)}% up this month.`, {}); } catch { /* ignore */ }
    try { const m = monthStats(); if (m && m.all && m.all.total) { const a = m.all, g = a.prevTotal ? Math.round((a.exp.total / a.prevTotal - 1) * 100) : null; add('month', `इस महीने अब तक पूरी साइट के ${fmt(a.total)} टैग हुए हैं${g == null ? '' : `, और इस रफ़्तार से पिछले महीने से ${fmt(Math.abs(g))} प्रतिशत ${g >= 0 ? 'ऊपर' : 'नीचे'} रहेंगे`}।`, `This month so far ${fmt(a.total)} tags${g == null ? '' : `, heading ${fmt(Math.abs(g))}% ${g >= 0 ? 'above' : 'below'} last month`}.`, {}); } } catch { /* ignore */ }
    return out;
  }
  // ---------------------------------------------------------------- 🧠 v3.125.1043: memory (server: jarvisMind, both sites), the AI brain, the page that is open
  const mind = { map: {}, at: 0, brain: { state: '' } };
  async function mindLoad() { try { const r = await FF.auth.api('/api/jarvis/mind'); if (r && r.mind) { mind.map = r.mind; mind.at = Date.now(); mind.brain = r.brain || mind.brain; } } catch { /* offline: this talk only */ } }
  function mindSave(set, del) { Object.entries(set || {}).forEach(([k, v]) => { mind.map[k] = { ...v, at: Date.now() }; }); (del || []).forEach((k) => { delete mind.map[k]; }); if (!mind.dry) FF.auth.api('/api/jarvis/mind', 'POST', { set: set || {}, del: del || [] }).catch(() => {}); }
  async function brainAsk(b) { if (!/^(ready|)$/.test(mind.brain.state || '')) return null; const r = await FF.auth.api('/api/jarvis/think', 'POST', b); if (r && r.state) mind.brain = { ...mind.brain, state: r.state }; return (r && r.out) || null; }
  /** A name that was heard almost right: "rajendar kumavt" → RAJENDRA KUMAWAT. Only one clear winner counts. */
  function similar(raw) {
    const near = (a, b) => { if (a === b) return 0; const n = a.length, m = b.length; if (Math.abs(n - m) > 2) return 9; let p = Array.from({ length: m + 1 }, (_, i) => i); for (let i = 1; i <= n; i++) { const c = [i]; for (let j = 1; j <= m; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[m]; };
    const W = raw.trim().split(' ').filter((w) => w.length >= 4 && !Q_STOP.has(w) && !/\d/.test(w)); if (!W.length || W.length > 4) return null;
    const best = []; allAgentRows().forEach((r) => { const T = String(r.name).toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((x) => x.length >= 4); let hit = 0, off = 0; W.forEach((w) => { const d = Math.min(...T.map((x) => near(w, x)), 9); if (d <= (w.length >= 7 ? 2 : 1)) { hit++; off += d; } }); if (hit && hit >= Math.min(2, W.length, T.length)) best.push({ r, s: hit * 10 - off - Math.abs(T.length - W.length) }); });
    best.sort((a, b) => b.s - a.s || (b.r.cur + b.r.stock) - (a.r.cur + a.r.stock)); if (!best.length || (best[1] && best[1].s === best[0].s && NK(best[1].r.name) !== NK(best[0].r.name))) return null;
    return { r: dress(best[0].r), said: W.join(' ') };
  }
  /** The page that is open and the agents that can be read on it. */
  function pageNow() {
    const route = ((location.hash || '').match(/^#\/([\w-]+)/) || [])[1] || 'home'; let tab = null; try { tab = FF.config.allTabs(true).find((x) => x.id === route); } catch { tab = null; }
    const label = (tab && String(tab.label || '').replace(/^[^\p{L}\p{N}]+/u, '')) || route.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()), by = new Map(); allAgentRows().forEach((r) => { const k = NK(r.name); if (!by.has(k)) by.set(k, r); });
    const root = document.getElementById('main') || document.body, seen = new Map(); [...root.querySelectorAll('td,th,b,a,.name,strong')].slice(0, 6000).forEach((n) => { if (n.children.length > 2) return; const k = NK(n.textContent); if (k.length > 2 && k.length < 60 && by.has(k) && n.offsetParent) seen.set(k, by.get(k)); });
    return { label, hi: { home: 'होम', stock: 'स्टॉक', tagRequest: 'टैग रिक्वेस्ट', dispatchPlan: 'डिस्पैच', performance: 'परफॉर्मेंस', settings: 'सेटिंग' }[route] || label, rows: [...seen.values()].map(dress) };
  }
  function yesterdayNow() { const m = monthStats(); if (!m || !m.all || !m.all.total) return null; const a = m.all, d = (a.days.get(a.rd) || {}).total || 0, avg = a.rate.total, y = new Date(Date.now() + 5.5 * 3600e3 - 864e5).getUTCDate() === a.rd; return { total: d, diff: avg ? Math.round((d / avg - 1) * 100) : 0, label: y ? 'कल' : `${a.rd} तारीख़ को`, labelEn: y ? 'Yesterday' : `On day ${a.rd}` }; }
  function factsNow(r) { // what the AI may use; figures that are not here are never spoken
    const out = [], m = monthStats(); if (m && m.all && m.all.total) { const a = m.all; out.push(`This month so far ${Math.round(a.total)} tags (First Forward ${Math.round(m.ff.total)}, GV ${Math.round(m.gv.total)}); ${Math.round(a.rate.total)} a day; expected ${Math.round(a.exp.total)}; last month ${Math.round(a.prevTotal)}.`); }
    try { const P = stockPlan(''); if (P) out.push(`Working without stock: ${P.out.slice(0, 3).map((x) => x.name).join(', ') || 'nobody'}. High priority: ${P.high.slice(0, 3).map((x) => x.name).join(', ') || 'nobody'}.`); } catch { /* ignore */ }
    if (r) out.push(`${r.name}: stock ${Math.round(r.stock)}, this month ${Math.round(r.cur)}, last month ${Math.round(r.last)}${r.growth == null ? '' : `, growth ${Math.round(r.growth)}%`}.`);
    return out.join('\n');
  }
  async function addressOf(r) { const q = new URLSearchParams({ id: r.id || '', mobile: '' }), o = await FF.auth.api(`/api/address-book/lookup?${q}`), e = (o && o.existing && o.existing[0]) || null; return e ? { address: e.address, pincode: e.pincode, mobile: (o.found && o.found.mobile) || '' } : null; }
  async function requestMake({ r, items, addr, id }) {
    const mob = String((addr && addr.mobile) || (FF.agentMobiles && FF.agentMobiles.of && FF.agentMobiles.of({ id: r.id, name: r.name })) || '').replace(/\D/g, '').slice(-10);
    const o = await FF.auth.api('/api/tag-requests', 'POST', { submissionId: id, itemName: 'FASTag', note: 'Made by voice with JARVIS', agents: [{ agentId: r.id, agentName: r.name, tl: r.tl || '', channel: r.ch === 'GV' ? 'gv' : 'ff', mobile: mob.length === 10 ? mob : '', address: (addr && addr.address) || '', pincode: /^\d{6}$/.test((addr && addr.pincode) || '') ? addr.pincode : '', rows: items.map((x) => ({ cls: x.cls, approved: x.n })) }] });
    const q = o && (o.request || (o.requests || [])[0]); return { ok: !!(o && o.ok && q), no: q ? q.no || q.id : '' };
  }
  const waitingNow = () => { const o = { out: 0, high: 0, req: talkReq.n }; try { const P = stockPlan(''); if (P) { o.out = P.out.length; o.high = P.high.length; } } catch { /* ignore */ } return o; };
  /** Once a day, when nobody is talking: goes over the sentences he did not understand and over a fixed exam, and keeps what he can answer now. */
  async function study(force) {
    const day = today(), k = `d:${day}`, d = mind.map[k] || {}; if (!force && (d.exam || !allowed() || gvOpen || document.hidden)) return null;
    await ensureData(); if (!ffLoaded()) return null; await talkReady(); if (!FF.smartQ) await FF.lazy.inject('smartQ'); if (!mind.at) await mindLoad();
    const P = stockPlan(''), who = allAgentRows().filter((r) => r.cur > 0).sort((a, b) => b.cur - a.cur)[0], tl = allAgentRows().find((r) => r.tl && !r.direct), set = {}, del = [];
    const T = FF.jarvisTalk.create({ ...talkHost(), learn: () => {}, think: null, remind: async () => true, request: async () => ({ ok: true }) }); let ok = 0, bad = [], learned = 0;
    const EXAM = ['total stock', 'gv total stock', 'ff total stock', 'total issuance', 'gv total', 'ff total', 'kal kitne tag hue', 'pichle 7 din ka total', 'run rate', 'month end andaza', 'pichle mahine se aage ya peeche', 'kisko stock bhejna hai', 'high priority kaun hai', 'zero stock wale agent', 'dead stock', 'inactive agents', 'degrowth agents', 'high growth agents', 'top agents', 'top tl', 'briefing do', 'alerts', 'office ka stock', 'is page par kya hai', ...(who ? ['ka stock', 'ka issuance', 'kaisa kaam kar raha hai', 'ko stock bhejna chahiye kya', 'ka replacement', 'ka whatsapp message bana do', 'ki rank', 'kab se band hai'].map((x) => `${who.name} ${x}`) : []), ...(tl ? [`${tl.tl} ki team ka stock`] : [])];
    void P; const hush = asking; asking = true;
    try {
      for (const q of EXAM) { try { const a = await T.dry(q); T.state.want = T.state.offer = null; if (a && a.k !== 'lost') ok++; else bad.push(q); } catch { bad.push(q); } await wait(30); }
      for (const [mk, v] of Object.entries(mind.map).filter(([x]) => x.startsWith('m:')).slice(-25)) {
        if (gvOpen) break; T.state.want = T.state.offer = null; T.state.who = null; let a = null; try { a = await T.dry(v.q); } catch { a = null; }
        if (a && a.k !== 'lost') { del.push(mk); learned++; continue; }   // a newer version understands it already
        let o = null; try { o = await brainAsk({ text: v.q, who: '', facts: '', talk: [] }); } catch { o = null; } if (!o || o.kind !== 'ask') continue;
        try { a = await T.dry(o.q); } catch { a = null; } if (a && a.k !== 'lost') { set[`s:${mk.slice(2)}`] = { q: o.q, by: 'study', n: 0 }; del.push(mk); learned++; }
      }
    } finally { asking = hush; }
    set[k] = { ...d, exam: `${ok}/${EXAM.length}`, bad: bad.slice(0, 5), learned: num0(d.learned) + learned }; mindSave(set, del); return set[k];
  }
  const num0 = (v) => Number(v) || 0;
  setTimeout(() => { setInterval(() => { if (cfg.on || cfg.wake === true || cfg.wakeV3) study().catch(() => {}); }, 20 * 60e3); }, 3 * 60e3);
  async function talkReady() {
    if (talk) return talk;
    try { if (FF.store && FF.store.need) await Promise.race([FF.store.need('agentClass'), wait(4000)]); } catch { /* the figures come later */ }
    if (!FF.jarvisExamples) await FF.lazy.inject('jarvisExamples').catch(() => {});
    if (!FF.jarvisTalk) await FF.lazy.inject('jarvisTalk');
    talk = FF.jarvisTalk.create(talkHost());
    return talk;
  }
  const plainOf = (q) => ` ${deva(q).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;
  function talkHost() {
    return { nm, now: Date.now, find: (t) => { const e = findEntity(plainOf(t)); return e && e.agents ? { ...e, agents: e.agents.map(dress) } : e; }, team: teamOf,
      row: (name, ch) => { const L = allAgentRows().filter((x) => NK(x.name) === NK(name)), r = (ch && L.find((x) => x.ch === ch)) || onePerson(L); return r ? dress(r) : teamOf(name); },
      status: (r) => FF.robotStock.status(r, stockOpt()), mix: mixOf, gap: gapOf, site: () => ({ mix: mixMap().site }), rows: allAgentRows, strange: (raw) => raw.trim().split(' ').filter((w) => w.length >= 3 && !Q_STOP.has(w) && !/\d/.test(w)), sure: (raw, e) => { const W = raw.trim().split(' ').filter((w) => w.length >= 3 && !Q_STOP.has(w)).map(nkey); return (e.tl ? [e.tl] : e.agents || []).some((r) => String(r.name).toLowerCase().split(/[^a-z]+/).some((y) => y.length >= 3 && W.includes(nkey(y)))) || / \d{4,} /.test(raw); }, byClass: () => { const o = {}, cur = U.reportYm ? U.reportYm() : ''; try { (FF.store.get('daily') || []).forEach((r) => { if (r.ym === cur && r.cls) { const c = String(r.cls).toUpperCase().replace(/\s+/g, ''); o[c] = (o[c] || 0) + (Number(r.n) || 0); } }); } catch { /* not loaded */ } return o; }, isName: (w, r) => { const n = nkey(w), k = skel(w); return `${r.name} ${r.tl || ''}`.toLowerCase().split(/[^a-z0-9]+/).some((y) => y.length > 1 && (nkey(y) === n || (k.length >= 3 && skel(y) === k))); }, office: officeNow, watch: watchList, ask: (q) => answerItem(q),
      mobile: (r) => { try { return (FF.agentMobiles && FF.agentMobiles.of && FF.agentMobiles.of({ id: r.id, name: r.name })) || ''; } catch { return ''; } },
      mind: () => mind.map, learn: mindSave, think: brainAsk, similar: (t) => similar(plainOf(t)), page: pageNow, yesterday: yesterdayNow, waiting: waitingNow, facts: factsNow, address: addressOf, request: requestMake,
      remind: async (at, text) => { const o = await FF.auth.api('/api/robot/remind', 'POST', { at, text }); return !!(o && o.ok); } };
  }
  const pageOpen = (a) => { // → true when the page needs the whole screen (phone)
    if (a.page === 'profile') { try { FF.masterSearch.openSearchPage(a.r.name); } catch { /* ignore */ } } else location.hash = `#/${a.page}`;
    return window.innerWidth < 760;
  };
  /** While he speaks the mic stays open. His own words (from the speaker) are recognised by their text and ignored; anything else stops him. → what was said, or '' */
  function gvBarge(own, gen) {
    const SR = SRC(); if (!SR || cfg.barge === false || cfg.talkMute || !matchMedia('(pointer:fine)').matches) return { stop: async () => '' };
    const toks = (t) => plainOf(t).trim().split(' ').filter(Boolean).map((w) => skel(w)), mineSet = new Set(toks(toSpeech(own).replace(/[⟪⟫]/g, ' '))), raw = new Set(plainOf(own).trim().split(' ')), CUT = /(^|\s)(ruko|ruk|suno|bas|chup|jarvis|ek minute|ek min|stop|wait|nahi|listen)(\s|$)/;
    let r = null, over = false, cut = false, text = '', done; const said = new Promise((ok) => { done = ok; }); let tail = 0;
    const strange = (t) => plainOf(t).trim().split(' ').filter((w) => w.length > 1 && !raw.has(w) && !mineSet.has(skel(w)) && ![...mineSet].some((x) => x.length > 3 && skel(w).length > 2 && (x.startsWith(skel(w)) || skel(w).startsWith(x))));
    const finish = () => { clearTimeout(tail); over = true; try { if (r) { r.onresult = r.onend = r.onerror = null; r.abort(); } } catch { /* ended */ } done(text); };
    const open = () => {
      if (over || gen !== gvGen) return; r = new SR(); r.lang = wakeLang; r.continuous = true; r.interimResults = true;
      r.onresult = (e) => {
        if (over) return; const x = e.results[e.results.length - 1], t = x[0].transcript || '', S1 = strange(t), n = plainOf(t).trim().split(' ').length;
        if (!cut && !(S1.length >= 2 && S1.length / n > 0.5) && !(CUT.test(plainOf(t)) && !CUT.test(plainOf(own)) && S1.length)) return;
        if (!cut) { cut = true; stopSpeech(); gvSet('listen'); }
        text = S1.length / n > 0.8 ? t.trim() : plainOf(t).trim().split(' ').slice(Math.max(0, plainOf(t).trim().split(' ').indexOf(S1[0]))).join(' ');   // his words in front are dropped
        clearTimeout(tail); tail = setTimeout(finish, x.isFinal ? 350 : 1600);
      };
      r.onend = () => { if (!over && !cut) setTimeout(open, 150); else if (cut && !over) finish(); }; r.onerror = (e) => { if (/not-allowed|service|audio-capture/.test((e && e.error) || '')) over = true; };
      try { r.start(); } catch { over = true; }
    };
    open(); return { get cut() { return cut; }, stop: () => { if (cut) return said; finish(); return Promise.resolve(''); } };
  }
  /** Speaks and shows one turn. */
  async function gvTurn(x, gen, bubble) {
    if (!x || gen !== gvGen) return;
    const it = x.item, th = bubble || gvMsg('bot', ''); let close = !!x.end;
    if (th) th.innerHTML = '';
    if (x.act) { if (x.act.kind === 'open') close = pageOpen(x.act) || close; }
    const shown = it ? [it.view === 'html' && it.text ? it.text : [it.title, it.big && !it.rows ? it.big : '', it.head].filter(Boolean).join(' — '), x.en].filter(Boolean).join('\n') : x.en;
    gvSet('speak');
    const sp = x.hi && !cfg.talkMute ? say(x.hi, { force: true }) : Promise.resolve(false);
    const ear = x.hi && !cfg.talkMute && !close ? gvBarge(x.hi, gen) : null;
    if (th) { th.style.whiteSpace = 'pre-line'; await gvType(th, shown, gen); }
    if (gen !== gvGen) { if (ear) ear.stop(); return; }
    const html = it ? gvCard(it) : gvCard({ rows: x.rows, foot: '' }) + (x.tel ? `<a class="gv-foot" style="color:#7dd3fc" href="tel:${esc(x.tel)}">📞 Call ${esc(x.tel)}</a>` : '') + (x.msg ? `<div class="gv-wa"><code>${esc(x.msg.text)}</code></div><div class="gv-sug2"><a class="gv-t" target="_blank" rel="noopener" href="https://wa.me/${x.msg.tel ? `91${esc(x.msg.tel.replace(/\D/g, '').slice(-10))}` : ''}?text=${encodeURIComponent(x.msg.text)}">Open WhatsApp</a> <button type="button" class="gv-t" data-gvcopy>Copy</button></div>` : '');
    if (html && th) { const c = document.createElement('div'); c.className = 'gv-card'; c.innerHTML = html; th.appendChild(c); gvScroll(); }
    if (gvEl) gvEl.querySelectorAll('.gv-sug').forEach((n) => n.remove());
    if (th && (x.chips || []).length && !close) { const c = document.createElement('div'); c.className = 'gv-sug'; c.innerHTML = x.chips.slice(0, 6).map((y) => `<button type="button" data-gvq="${esc(y.q)}">${esc(y.t)}</button>`).join(''); th.appendChild(c); gvScroll(); }
    await sp; const b = ear ? await ear.stop() : ''; if (b && gen === gvGen) return b; await wait(ear ? 350 : 200);
    if ((close || (it && it.closeVoice && window.innerWidth < 760)) && gen === gvGen) { await wait(700); if (gen === gvGen) gvClose('quiet'); }
  }
  async function gvAnswer(q, gen) {
    gvSet('think');
    const th = gvMsg('bot', '<span class="gv-dots"><i></i><i></i><i></i></span>');
    // a person says "one second" when it takes longer
    let slow = null; const tm = setTimeout(() => { if (gen === gvGen && !cfg.talkMute) slow = say(['एक सेकंड बॉस, देखती हूँ।', 'हम्म, अभी देख कर बताती हूँ।'][Date.now() % 2], { force: true }); }, 1600);
    let x; try { await ensureData(); if (!mind.at) await mindLoad(); const T = await talkReady(); if (!FF.smartQ) await FF.lazy.inject('smartQ'); x = await T.hear(deva(String(q))); } catch (e) { console.warn('jarvis:', e && e.message); x = { hi: 'माफ़ कीजिए बॉस, अभी जवाब नहीं मिल पाया। एक बार फिर से पूछिए।', en: 'Sorry, no answer right now. Please ask again.' }; }
    clearTimeout(tm); if (slow) await slow;
    if (gen !== gvGen) return;
    return gvTurn(x, gen, th);
  }
  async function gvLoop(gen, first) {
    let cutIn = first || '';
    while (gen === gvGen && gvOpen) {
      if (cutIn) { const t = cutIn; gvMsg('me', mine(t)); cutIn = await gvAnswer(t, gen) || ''; continue; }
      gvSet('listen');
      let live = null;
      const res = await gvListen((t) => { if (!live) live = gvMsg('me', '', 'live'); if (live) { live.innerHTML = mine(t); gvScroll(); } }, 9000);
      if (gen !== gvGen) return;
      if (res.err === 'not-allowed' || res.err === 'service-not-allowed') { if (live) live.remove(); gvMsg('bot', '🎙 Mic permission is off. Allow the microphone in the browser or phone settings, or type below.'); gvSet('idle'); return; }
      if (res.err === 'nosr') { if (live) live.remove(); gvMsg('bot', 'This browser cannot hear by voice. Type below, I will still answer by voice.'); gvSet('idle'); return; }
      const heard = (res.text || '').trim();
      if (!heard) {
        if (live) live.remove();
        if (res.err) { gvMsg('bot', 'The voice service is not reachable. Type below or press the mic again.'); gvSet('idle'); return; }
        const x = talk ? await talk.quiet() : null; if (gen !== gvGen) return;
        if (!x) { await gvTurn({ hi: 'ठीक है बॉस, मैं यहीं हूँ। ज़रूरत हो तो बुला लीजिएगा।', en: cfg.wake === true ? 'I am here. Say "Hey JARVIS" whenever you need me. 👋' : 'I am here. Press JARVIS whenever you need me. 👋', end: true }, gen); return; }
        cutIn = await gvTurn(x, gen) || ''; continue;
      }
      if (live) { live.classList.remove('live'); live.innerHTML = mine(heard); }
      cutIn = await gvAnswer(heard, gen) || '';
    }
  }
  /** What he has learned: names, sentences, open questions. Everything can be taught or deleted here. */
  async function learnPanel() {
    if (!gvEl) return; const old = gvEl.querySelector('.gv-learn'); if (old) { old.remove(); return; }
    const box = document.createElement('div'); box.className = 'gv-learn'; gvEl.appendChild(box); box.innerHTML = '<p>Loading…</p>'; stopSpeech(); await mindLoad();
    const BY = { taught: 'you taught it', heard: 'from a talk', rephrase: 'from a talk', brain: 'by the AI', study: 'studied by himself' }, B = mind.brain || {};
    const st = B.state === 'ready' ? 'The AI brain is ready (free, on the Mac).' : B.state === 'downloading' ? `The AI brain is being set up on the Mac: ${B.percent || 0}%.` : B.state === 'no-room' ? `The AI brain cannot be set up: ${B.error || 'not enough room on the Mac'}.` : B.state === 'mac-off' ? 'The Mac is off, so JARVIS uses only his fixed rules now.' : 'The AI brain is not running now. JARVIS uses his fixed rules.';
    const draw = () => {
      const M = mind.map, L = (p) => Object.entries(M).filter(([k]) => k.startsWith(p)).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)), n = L('n:'), sL = L('s:'), m = L('m:'), d = L('d:')[0], c = (t) => `<code>${esc(t)}</code>`, x = (k) => `<button type="button" class="gv-t" data-lx="${esc(k)}" title="Delete">✕</button>`;
      box.innerHTML = `<p>${esc(st)}</p>${d && d[1].exam ? `<p>Daily self-check: ${esc(d[1].exam)} answered${d[1].learned ? `, ${fmt(d[1].learned)} learned` : ''}.</p>` : ''}
        <h4>Not understood yet (${m.length})</h4>${m.length ? m.slice(0, 40).map(([k, v]) => `<div class="gv-lr"><span>${c(v.q)}</span></div><form class="gv-lr" data-lt="${esc(k)}"><input name="q" placeholder="What did you mean? For example: total stock"><button class="gv-t">Teach</button>${x(k)}</form>`).join('') : '<p>Nothing open.</p>'}
        <h4>Names (${n.length})</h4>${n.slice(0, 100).map(([k, v]) => `<div class="gv-lr"><span>${c(k.slice(2))} = ${c(v.name)} <small>${esc(BY[v.by] || '')}</small></span>${x(k)}</div>`).join('') || '<p>Say for example: Raju matlab Rajendra Kumawat.</p>'}
        <h4>Sentences (${sL.length})</h4>${sL.slice(0, 150).map(([k, v]) => `<div class="gv-lr"><span>${c(k.slice(2))} = ${c(v.q)} <small>${esc(BY[v.by] || '')}</small></span>${x(k)}</div>`).join('') || '<p>Nothing learned yet.</p>'}`;
    }; draw();
    box.addEventListener('click', (e) => { const b = e.target.closest('[data-lx]'); if (b) { mindSave({}, [b.dataset.lx]); draw(); } });
    box.addEventListener('submit', (e) => { e.preventDefault(); const f = e.target, q = f.q.value.trim(), k = f.dataset.lt; if (!q) return; mindSave({ [`s:${k.slice(2)}`]: { q, by: 'taught', n: 0 } }, [k]); draw(); });
  }
  /** The JARVIS button in the top bar (index.html) shows what he does. */
  function topBtn() {
    const f = document.getElementById('gems-fab'); if (f) f.remove();
    const b = document.getElementById('jarvis-btn'); if (!b) return;
    b.dataset.s = gvOpen ? 'on' : cfg.wake === true && wakeR ? 'wake' : ''; b.setAttribute('aria-pressed', gvOpen ? 'true' : 'false');
    b.title = cfg.wake === true && SRC() ? 'Talk to JARVIS. Click, or say "Hey JARVIS"' : 'Talk to JARVIS';
  }
  async function wakeFlow(rest, byButton) {
    if (gvOpen) { if (byButton) gvClose(); return; }
    wakeBusy = true; convo = true; gvOpen = true; wakeStop();
    const gen = ++gvGen;
    try {
      // whatever the robot was doing stops: you come first
      stopSpeech(); try { if (skip) skip('ask'); } catch { /* ignore */ } try { abortFun(); } catch { /* ignore */ }
      if (byButton && !cfg.wakeV3) { cfg.wakeV3 = 1; if (SRC()) cfg.wake = true; save(); }   // the button was used once → "Hey JARVIS" works too (switch in the window)
      if (!document.getElementById('gems-voice-css')) { const st = document.createElement('style'); st.id = 'gems-voice-css'; st.textContent = GV_CSS; document.head.appendChild(st); }
      gvEl = document.createElement('div'); gvEl.id = 'gems-voice'; gvEl.dataset.s = 'idle'; gvEl.setAttribute('role', 'dialog'); gvEl.setAttribute('aria-label', 'JARVIS');
      gvEl.innerHTML = `<div class="gv-h"><span class="gv-orb" title="Click to interrupt"></span><b>JARVIS<small class="gv-st">Ready</small></b>${SRC() ? '<button type="button" class="gv-t" data-gvt="wake" title="Listen for Hey JARVIS while the site is open (the mic stays on)">👂<span class="tx"> Hey JARVIS</span></button>' : ''}<button type="button" class="gv-t" data-gvlearn title="What JARVIS has learned">📒</button><button type="button" class="gv-t" data-gvt="mute" title="Voice on or off">🔊</button><button type="button" class="gv-x" aria-label="Close">✕</button></div>
        <div class="gv-wave-wrap" aria-hidden="true"><div class="gv-wave">${Array.from({ length: 12 }, (_, i) => `<i class="wv-${i + 1}"></i>`).join('')}</div></div>
        <div class="gv-log" aria-live="polite"></div>
        <form class="gv-f"><input type="text" name="q" placeholder="Speak, or type here…" autocomplete="off"><button type="button" class="gv-mic" aria-label="Speak">🎙</button></form>`;
      document.body.appendChild(gvEl); topBtn();
      const tg = () => { gvEl.querySelectorAll('[data-gvt]').forEach((b) => { const w = b.dataset.gvt === 'wake', on = w ? cfg.wake === true : !cfg.talkMute; b.setAttribute('aria-pressed', on); if (!w) b.textContent = on ? '🔊' : '🔇'; }); }; tg();
      const cut = () => { stopSpeech(); try { if (gvRec) gvRec.abort(); } catch { /* ignore */ } gvGen += 1; return gvGen; };
      const ask = async (q, shown) => { const g = cut(); gvMsg('me', mine(shown || q)); const c = await gvAnswer(q, g); if (g === gvGen && gvOpen) gvLoop(g, c); };
      gvEl.querySelector('.gv-x').addEventListener('click', () => gvClose());
      gvEl.addEventListener('click', (ev) => {
        const b = ev.target.closest && ev.target.closest('[data-gvq],[data-gvt],[data-gvlearn],[data-gvcopy]'); if (!b) return;
        if (b.dataset.gvlearn != null) { learnPanel(); return; }
        if (b.dataset.gvcopy != null) { const c = b.closest('.gv-card').querySelector('.gv-wa code'); try { navigator.clipboard.writeText(c.textContent); b.textContent = 'Copied'; } catch { /* not allowed */ } return; }
        if (b.dataset.gvq) { ask(b.dataset.gvq, b.textContent); return; }
        if (b.dataset.gvt === 'wake') { cfg.wake = cfg.wake !== true; wakeDenied = false; wakeNoted = false; } else { cfg.talkMute = !cfg.talkMute; if (cfg.talkMute) stopSpeech(); }
        save(); tg(); topBtn();
      });
      gvEl.querySelector('.gv-f').addEventListener('submit', (ev) => { ev.preventDefault(); const inp = ev.target.q, q = inp.value.trim(); if (!q) return; inp.value = ''; ask(q); });
      const listenNow = () => { if (gvEl.dataset.s === 'listen') return; gvLoop(cut()); };   // speaking? stop and listen, as when somebody cuts in
      gvEl.querySelector('.gv-mic').addEventListener('click', listenNow); gvEl.querySelector('.gv-orb').addEventListener('click', listenNow);
      FF.auth.api('/api/jarvis/think', 'POST', { wake: true }).catch(() => {}); const fresh = Promise.race([Promise.allSettled([talkFresh(), mind.at && Date.now() - mind.at < 60e3 ? null : mindLoad(), ensureData()]), wait(6000)]);
      let c0 = ''; const q0 = String(rest || '').replace(/^[\s,.!?।]+/, '').trim();
      if (q0.split(/\s+/).filter(Boolean).length >= 2) { gvMsg('me', mine(q0)); c0 = await gvAnswer(q0, gen); }
      else { gvSet('think'); await fresh; const T = await talkReady(); if (gen === gvGen) c0 = await gvTurn(T.greet(), gen); }
      if (gen === gvGen && gvOpen) gvLoop(gen, c0);
    } catch (e) { console.warn('jarvis:', e && e.message); gvClose(); }
  }
  function wakeTick() {
    const SR = SRC();
    const want = SR && cfg.wake === true && allowed() && !wakeDenied && !document.hidden && !pipWin;
    if (!want || wakeBusy || gvOpen) { if (wakeR) wakeStop(); return; }
    if (wakeR) return;
    try { if (FF.assistant && FF.assistant.stopWake) FF.assistant.stopWake(); } catch { /* ignore */ } // old assistant wala wake band — warna dono ek dusre ka mic kaat dete hain
    const r = new SR(); r.lang = wakeLang; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    let fired = false;
    r.onresult = (e) => {
      if (fired) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const tx = (e.results[i][0] && e.results[i][0].transcript) || '';
        const m = WAKE_RE.exec(tx);
        if (m && /(hey|hay|hi|hii|hello|helo|ok|okay|ey|हे|है|हैं|हेय|ए|एय|ये|अबे|सुनो|हाय|हाई|हेलो|हैलो|ओके|अरे|^\s*(jarvis|jarvish|जार्विस|जारविस|जर्विस|gems?|jems?|जेम्स?|जैम्स?|जेंस))/i.test(tx.slice(0, m.index + m[0].length))) {
          if (!e.results[i].isFinal && tx.slice(m.index + m[0].length).trim().length < 1) { fired = true; wakeFlow(''); return; }
          if (e.results[i].isFinal) { fired = true; wakeFlow(tx.slice(m.index + m[0].length)); return; }
        }
      }
    };
    r.onerror = (e) => {
      const er = e && e.error; wakeLastErr = er || '';
      if (er === 'not-allowed' || er === 'service-not-allowed') { wakeDenied = true; if (!wakeNoted) { wakeNoted = true; note('🎙 "Hey JARVIS" ke liye mic ki permission do (address bar ka 🔒 / app Settings → Microphone), phir robot menu → 🎙 dabao'); } }
      else if (er === 'network' && !wakeNoted) { wakeNoted = true; note('🎙 Internet / Google voice service is needed to understand speech — check your connection'); }
      else if (er === 'audio-capture' && !wakeNoted) { wakeNoted = true; note('🎙 Another app is using the mic — close it'); }
      else if (er === 'language-not-supported') { wakeLang = 'en-IN'; }
    };
    r.onend = () => { if (wakeR === r) wakeR = null; };
    wakeR = r;
    try { r.start(); } catch { wakeR = null; }
  }
  setInterval(wakeTick, 1500);
  setInterval(() => { try { topBtn(); } catch { /* ignore */ } }, 3000);
  // 📱 phone / app me mic ki permission aur pehla start user ke touch se hi milta hai → pehle touch par wake sunna shuru
  let wakeRetry = 0, noSrNoted = false;
  ['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => {
    try {
      if (!allowed() || (!cfg.on && cfg.wake !== true)) return;
      if (!SRC()) { if (!noSrNoted) { noSrNoted = true; note('🎙 Listening for "Hey JARVIS" is not supported in this app / browser. Press JARVIS at the top and type, or use the keyboard mic.'); } return; }
      if (cfg.wake !== true) return;
      if (wakeDenied && wakeRetry < 3) { wakeRetry += 1; wakeDenied = false; wakeNoted = false; } // permission ab touch ke saath dobara maango
      if (!wakeR && !wakeDenied) wakeTick();
    } catch { /* ignore */ }
  }, { passive: true }));
  async function showReminders() {
    let L = [];
    try { L = ((await FF.auth.api('/api/robot/remind')) || {}).items || []; } catch { /* ignore */ }
    show({ key: `rems:${Date.now()}`, fun: true, mood: 'info', icon: '⏰', title: `Reminders (${L.length})`, head: L.length ? 'What to remind about' : 'No reminders — type: "remind me about Rahul stock tomorrow at 9"', view: 'html', stay: 12000,
      html: L.map((r) => `<div class="mc-rem"><b>${esc(new Date(r.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}</b><span>${esc(r.text)}</span><button type="button" data-mc="remdel" data-id="${esc(r.id)}">✕</button></div>`).join('') });
  }
  async function delReminder(id) { try { await FF.auth.api(`/api/robot/remind?id=${encodeURIComponent(id)}`, 'DELETE'); } catch { /* ignore */ } if (skip) skip(); showReminders(); }
  // ---------------------------------------------------------------- 🎉 tyohaar ke kapde
  function festival() {
    const d = istNow(), md = `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`, y = d.getUTCFullYear();
    const F = [
      ['diwali', '🪔', 'Happy Diwali!', 'दिवाली की बहुत-बहुत शुभकामनाएँ!', (y === 2026 && md >= '11-05' && md <= '11-12') || (y === 2027 && md >= '10-26' && md <= '11-01')],
      ['xmas', '🎅', 'Merry Christmas!', 'मैरी क्रिसमस!', md >= '12-20' && md <= '12-26'],
      ['newyear', '🎉', 'Happy New Year!', 'नया साल मुबारक हो!', md >= '12-31' || md <= '01-02'],
      ['republic', '🇮🇳', 'Happy Republic Day!', 'गणतंत्र दिवस की शुभकामनाएँ!', md >= '01-25' && md <= '01-26'],
      ['holi', '🌈', 'Happy Holi!', 'होली मुबारक!', y === 2027 && md >= '03-20' && md <= '03-23'],
      ['independence', '🇮🇳', 'Happy Independence Day!', 'स्वतंत्रता दिवस की शुभकामनाएँ!', md >= '08-14' && md <= '08-15']
    ];
    const f = F.find((x) => x[4]);
    return f ? { id: f[0], hat: f[1], title: f[2], say: f[3] } : null;
  }
  function applyFestival() {
    const f = festival(); if (!el) return;
    const xmas = !!f && f.id === 'xmas';
    el.dataset.fest = f ? f.id : '';
    const h = el.querySelector('.mc-hat'); if (h) h.textContent = f && !xmas ? f.hat : '';
    dressSanta(xmas); xmasSky();
  }
  // ---------------------------------------------------------------- 🎅 v3.125.1007: Santa JARVIS (20–26 Dec)
  //  The suit is drawn over the same robot parts, so the hands, eyes and mouth keep working. Off on 27 Dec by itself.
  const SX = {
    DEFS: '<defs><linearGradient id="mcx-red" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0403c"/><stop offset=".55" stop-color="#d41f24"/><stop offset="1" stop-color="#9c1016"/></linearGradient><linearGradient id="mcx-fur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#dbe4ee"/></linearGradient><linearGradient id="mcx-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#d99411"/></linearGradient><linearGradient id="mcx-sack" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b9854d"/><stop offset="1" stop-color="#7a4f24"/></linearGradient></defs>',
    HAT: '<g class="hat"><path d="M27 20 C32 -18 62 -46 98 -44 C136 -42 160 -20 168 12 C170 22 160 24 156 15 C151 2 142 -7 130 -8 C138 0 141 10 142 20 Z" fill="url(#mcx-red)"/><path d="M130 -8 C120 -9 110 -14 104 -22" fill="none" stroke="#8d0f15" stroke-width="3" stroke-linecap="round" opacity=".55"/><path d="M48 2 C56 -16 74 -29 94 -31" fill="none" stroke="#ff9a90" stroke-width="5" stroke-linecap="round" opacity=".6"/><circle cx="163" cy="24" r="12.5" fill="url(#mcx-fur)" stroke="#c9d5e2" stroke-width="1.2"/><path d="M20 28 C10 24 12 10 23 11 C25 2 38 0 42 6 C48 -3 60 -4 65 2 C72 -6 88 -7 95 0 C102 -6 115 -5 119 3 C126 -2 138 1 140 10 C152 8 157 22 147 28 C140 34 131 30 126 25 C118 31 107 29 103 23 C96 29 80 29 74 22 C68 29 55 30 50 24 C43 32 28 34 20 28 Z" fill="url(#mcx-fur)" stroke="#c9d5e2" stroke-width="1.2"/></g>',
    BEARD: '<g class="beard"><path d="M22 66 C24 100 46 134 84 136 C122 134 144 100 146 66 C140 76 130 84 118 85 C108 86 98 84 84 84 C70 84 60 86 50 85 C38 84 28 76 22 66 Z" fill="url(#mcx-fur)" stroke="#c9d5e2" stroke-width="1.2"/><path d="M46 94 C50 108 58 118 66 123 M68 94 C70 110 76 120 82 127 M100 94 C98 110 92 120 87 127 M122 94 C118 108 110 118 102 123" fill="none" stroke="#c4d0de" stroke-width="2.4" stroke-linecap="round"/><path d="M84 87 C74 80 60 84 50 95 C62 99 76 98 84 90 C92 98 106 99 118 95 C108 84 94 80 84 87 Z" fill="#fff" stroke="#c9d5e2" stroke-width="1.2"/></g>',
    COAT: '<g class="coat"><path d="M52 101 C26 103 12 122 2 146 L32 158 C36 142 42 134 60 128 Z M116 101 C142 103 156 122 166 146 L136 158 C132 142 126 134 108 128 Z" fill="url(#mcx-red)"/><path d="M33 103 C29 128 27 160 32 184 Q84 200 136 184 C141 160 139 128 135 103 Q84 118 33 103 Z" fill="url(#mcx-red)"/><path d="M84 108 V194" stroke="#fff" stroke-width="13"/><path d="M84 108 V194" stroke="#e3ebf3" stroke-width="1.5" transform="translate(6.5 0)"/><path d="M31 183 Q84 203 137 183" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/><path d="M29 156 Q84 170 139 156 L139 169 Q84 184 29 169 Z" fill="#1c1f26"/><rect x="71" y="156" width="26" height="21" rx="4" fill="none" stroke="url(#mcx-gold)" stroke-width="5"/></g>',
    SLEEVE: '<g><path d="M4 2 C-1 14 -1 24 3 32 L30 32 C34 24 34 14 29 2 C22 -3 11 -3 4 2 Z" fill="url(#mcx-red)"/><rect x="-1" y="28" width="35" height="10" rx="5" fill="url(#mcx-fur)" stroke="#cdd9e5" stroke-width=".8"/></g>',
    SACK: '<g class="sack"><path d="M128 118 C120 92 156 78 178 92 C206 108 214 160 200 190 C188 204 138 204 126 190 C116 166 120 138 128 118 Z" fill="url(#mcx-sack)"/><path d="M136 100 Q156 112 180 98" stroke="#e8c27f" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="142" y="62" width="24" height="26" rx="3" fill="#1d8f4e"/><path d="M154 62 V88 M142 74 H166" stroke="#ffd766" stroke-width="4"/><path d="M154 62 C146 50 138 58 154 62 C170 58 162 50 154 62" fill="none" stroke="#ffd766" stroke-width="3.5"/><rect x="164" y="74" width="21" height="22" rx="3" fill="#2563eb" transform="rotate(14 174 85)"/><path d="M174 73 V97 M163 85 H186" stroke="#fff" stroke-width="3.5" transform="rotate(14 174 85)"/></g>',
    SLED: '<path d="M20 176 H214 C240 176 250 160 246 146" fill="none" stroke="url(#mcx-gold)" stroke-width="9" stroke-linecap="round"/><path d="M60 176 V150 M170 176 V150" stroke="url(#mcx-gold)" stroke-width="7"/><path d="M10 74 C16 120 26 152 60 154 H176 C212 154 226 126 222 96 C206 116 190 118 170 112 C132 102 80 112 58 92 C44 80 34 60 10 74 Z" fill="url(#mcx-red)"/><path d="M10 74 C34 60 44 80 58 92 C80 112 132 102 170 112 C190 118 206 116 222 96" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>',
    GIFT: '<rect x="0" y="22" width="92" height="66" rx="5" fill="#1d8f4e"/><rect x="40" y="22" width="13" height="66" fill="#ffd766"/><g class="lid"><rect x="-6" y="4" width="104" height="22" rx="4" fill="#23a85c"/><rect x="40" y="4" width="13" height="22" fill="#ffd766"/><path d="M46 4 C24 -26 4 -4 46 4 C88 -4 68 -26 46 4" fill="none" stroke="#ffd766" stroke-width="7"/></g>'
  };
  // v3.125.1008 — Santa Tarun: a drawn cartoon face (no photo in the site), so the eyes and lips can move.
  const ME = {
    BACK: '<defs><linearGradient id="mcm-sk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#b97c57"/><stop offset=".22" stop-color="#dca27b"/><stop offset=".6" stop-color="#e2ab86"/><stop offset="1" stop-color="#bd8059"/></linearGradient><linearGradient id="mcm-sh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5a2f1a" stop-opacity=".55"/><stop offset="1" stop-color="#5a2f1a" stop-opacity="0"/></linearGradient><linearGradient id="mcm-fr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4a2210"/><stop offset=".45" stop-color="#7c3a17"/><stop offset=".7" stop-color="#b9652a"/><stop offset="1" stop-color="#6e3214"/></linearGradient></defs><path d="M806 452 C828 446 842 470 836 505 C831 545 818 580 802 592 Z" fill="#c98c66"/><path d="M812 474 C824 474 827 496 820 522" fill="none" stroke="#99603f" stroke-width="5" stroke-linecap="round"/><path d="M456 320 L812 320 C816 420 814 520 804 600 C790 700 700 770 624 770 C548 770 470 700 455 600 C447 520 450 420 456 320 Z" fill="url(#mcm-sk)"/><path d="M452 320 H474 C462 370 462 410 459 452 L451 470 Z M816 320 H792 C806 370 806 410 808 452 L815 470 Z" fill="#17140f"/><path d="M456 340 H812 V430 H456 Z" fill="url(#mcm-sh)"/><g class="me-brow"><path d="M472 424 C490 392 540 386 586 406 C582 418 578 422 570 421 C536 412 502 414 474 420 Z" fill="#1d1713"/><path d="M784 424 C766 392 712 386 650 406 C654 418 658 422 668 421 C706 412 752 414 782 420 Z" fill="#1d1713"/></g><g class="me-eye"><path d="M488 463 C504 438 552 436 578 466 C556 482 510 482 488 463 Z" fill="#fbf7f2"/><g class="me-pup"><circle cx="534" cy="460" r="15.5" fill="#3a2213"/><circle cx="534" cy="460" r="7.5" fill="#0d0805"/><circle cx="540" cy="453" r="4.6" fill="#fff"/></g><path d="M484 465 C502 435 554 433 581 467" fill="none" stroke="#1a100b" stroke-width="7" stroke-linecap="round"/></g><g class="me-eye"><path d="M664 466 C690 436 738 438 756 463 C734 482 686 482 664 466 Z" fill="#fbf7f2"/><g class="me-pup"><circle cx="710" cy="460" r="15.5" fill="#3a2213"/><circle cx="710" cy="460" r="7.5" fill="#0d0805"/><circle cx="716" cy="453" r="4.6" fill="#fff"/></g><path d="M661 467 C688 433 740 435 760 465" fill="none" stroke="#1a100b" stroke-width="7" stroke-linecap="round"/></g><path d="M498 494 C520 504 552 503 572 492 M674 492 C694 503 726 504 748 494" fill="none" stroke="#a96d49" stroke-width="4" stroke-linecap="round" opacity=".7"/><path d="M606 430 C600 480 590 512 573 532 C566 552 586 562 600 558 C610 566 630 566 640 558 C654 562 672 552 665 532 C650 512 640 480 634 430 Z" fill="#e9b692"/><path d="M573 530 C565 550 584 563 600 558 M665 530 C673 550 654 563 640 558" fill="none" stroke="#9d6040" stroke-width="5" stroke-linecap="round"/><ellipse cx="619" cy="524" rx="15" ry="19" fill="#f6d0b2" opacity=".75"/><ellipse cx="596" cy="553" rx="9" ry="4.500" fill="#6e3a22"/><ellipse cx="643" cy="553" rx="9" ry="4.500" fill="#6e3a22"/><path d="M458 412 C500 402 556 402 590 412 C602 420 598 470 584 500 C574 528 556 532 526 532 C486 530 464 516 458 476 C454 452 452 424 458 412 Z M646 412 C682 402 740 402 784 412 C790 424 788 452 784 476 C776 518 752 534 712 534 C684 534 666 528 656 500 C642 470 636 420 646 412 Z" fill="#dff0ff" fill-opacity=".13" stroke="url(#mcm-fr)" stroke-width="9" stroke-linejoin="round"/><path d="M586 409 H650 M594 434 C606 428 630 428 642 434" fill="none" stroke="url(#mcm-fr)" stroke-width="9" stroke-linecap="round"/><path d="M458 436 L434 440 M786 436 L812 446" stroke="#b5642a" stroke-width="11" stroke-linecap="round"/><path d="M474 500 L508 424 M492 512 L520 452 M752 424 L722 494" stroke="#fff" stroke-width="7" stroke-linecap="round" opacity=".28"/>',
    MOUTH: '<g class="me-shut"><path d="M556 618 C580 606 604 602 616 608 C628 602 652 606 676 618 C654 646 578 646 556 618 Z" fill="#ad6a5c"/><path d="M550 612 C580 630 652 630 682 612" fill="none" stroke="#7c3630" stroke-width="5" stroke-linecap="round"/><path d="M596 634 C608 638 624 638 636 634" fill="none" stroke="#cf9080" stroke-width="4" stroke-linecap="round"/></g><g class="me-open"><path d="M552 610 C580 600 652 600 680 610 C676 662 646 680 616 680 C586 680 556 662 552 610 Z" fill="#5a1714" stroke="#ad6a5c" stroke-width="8" stroke-linejoin="round"/><path d="M564 612 C590 606 642 606 668 612 C664 626 640 629 616 629 C592 629 568 626 564 612 Z" fill="#fff"/><path d="M584 662 C598 646 634 646 648 662 C638 673 594 673 584 662 Z" fill="#d96a63"/></g>',
    COAT: '<g class="coat"><path d="M50 104 C34 106 22 118 12 136 L34 152 L60 140 Z M118 104 C134 106 146 118 156 136 L134 152 L108 140 Z" fill="url(#mcx-red)"/><circle cx="25" cy="141" r="15" fill="#d41f24"/><circle cx="143" cy="141" r="15" fill="#c01c22"/><path d="M33 103 C29 128 27 160 32 184 Q84 200 136 184 C141 160 139 128 135 103 Q84 118 33 103 Z" fill="url(#mcx-red)"/><path d="M84 108 V194" stroke="#fff" stroke-width="13"/><path d="M84 108 V194" stroke="#e3ebf3" stroke-width="1.5" transform="translate(6.5 0)"/><path d="M31 183 Q84 203 137 183" fill="none" stroke="#fff" stroke-width="13" stroke-linecap="round"/><path d="M29 156 Q84 170 139 156 L139 169 Q84 184 29 169 Z" fill="#1c1f26"/><path d="M71 158 H97 V176 H71 Z" fill="#1c1f26"/><rect x="71" y="156" width="26" height="21" rx="4" fill="none" stroke="url(#mcx-gold)" stroke-width="5"/></g>',
    BOOT: '<path d="M46 188 H80 V222 H46 Z M88 188 H122 V222 H88 Z" fill="#b01a20"/><path d="M42 214 H82 V240 C82 248 78 250 70 250 H36 C26 250 26 238 36 234 L42 230 Z M86 214 H126 V230 L132 234 C142 238 142 250 132 250 H98 C90 250 86 248 86 240 Z" fill="#1c1f26"/><rect x="38" y="208" width="47" height="11" rx="5.5" fill="#f3f7fb"/><rect x="83" y="208" width="47" height="11" rx="5.5" fill="#f3f7fb"/>'
  };
  const isXmas = () => !!el && el.dataset.fest === 'xmas';
  const meOn = () => { const f = festival(); return !!f && f.id === 'xmas' && cfg.santaMe !== false; };
  function dressSanta(on) {
    if (!el || !bot) return;
    el.dataset.look = on && cfg.santaMe !== false ? 'tarun' : '';
    if (!!el.querySelector('.mc-sx') === on) return;
    if (!on) { el.querySelectorAll('.mc-sx').forEach((x) => x.remove()); return; }
    const add = (where, pos, cls, box, art) => where.insertAdjacentHTML(pos, `<svg class="mc-sx ${cls}" viewBox="${box}" aria-hidden="true">${art}</svg>`);
    const body = el.querySelector('.mc-body');
    add(body, 'beforebegin', 'sx-sack', '0 0 168 203', SX.DEFS + SX.SACK);
    add(body, 'afterend', 'sx-coat', '0 0 168 203', SX.COAT);
    el.querySelectorAll('.mc-arm').forEach((a) => add(a, 'beforeend', 'sx-sleeve', '0 0 33 49', SX.SLEEVE));
    add(el.querySelector('.mc-head'), 'afterend', 'sx-beard', '0 0 168 100', SX.BEARD);
    add(el.querySelector('.mc-headwrap'), 'beforeend', 'sx-hat', '0 0 168 100', SX.HAT);
    // Santa Tarun: photo-size drawing (300…980 × 20…1080) scaled into the robot's own box
    const pic = (f) => `<image href="${ASSET(f)}" x="300" y="20" width="680" height="1060"/>`;
    add(el.querySelector('.mc-headwrap'), 'beforeend', 'me-head', '0 0 168 100', `<g transform="translate(-78.5 -99.2) scale(.26)">${ME.BACK}${pic('santa-beard.webp')}${ME.MOUTH}${pic('santa-top.webp')}</g>`);
    add(body, 'afterend', 'me-coat', '0 0 168 203', ME.COAT);
    add(body, 'beforebegin', 'me-boot', '0 0 168 203', ME.BOOT);
    add(bot, 'beforeend', 'sx-sled', '0 0 168 203', `<g transform="translate(-52 62) scale(1.12)">${SX.SLED}</g>`);
    add(bot, 'beforeend', 'sx-gift', '0 0 168 203', `<g transform="translate(47 128) scale(.8)">${SX.GIFT}</g>`);
  }
  function hoHo() { // click → laugh
    if (!isXmas()) return;
    santaLaugh();
    el.classList.add('mc-ho'); mbSay('Ho ho ho! 🎅', 1800);
    clearTimeout(hoHo.t); hoHo.t = setTimeout(() => el.classList.remove('mc-ho'), 1800);
  }
  // new data → a gift opens · dispatch → the sleigh
  const santaCls = (it) => (!isXmas() || !it || it.cls ? '' : it.grp === 'data-arrival' ? 'mc-gift' : /dispatch/i.test(`${it.key || ''} ${it.title || ''}`) ? 'mc-sleigh' : '');
  // ❄️ snow on Home (20–26 Dec) and 💡 lights under the top bar (24–26 Dec); only while the robot is on
  let sky = null;
  function xmasSky() {
    const f = festival(), day = istNow().getUTCDate();
    const on = !!f && f.id === 'xmas' && cfg.snow !== false && !!el && !el.hidden && allowed() && /^(#\/?(home)?([?].*)?)?$/.test(location.hash || '');
    if (!on) { if (sky) { sky.remove(); sky = null; } return; }
    if (sky && sky.isConnected && sky.dataset.day === String(day)) return;
    if (sky) sky.remove();
    sky = document.createElement('div'); sky.className = 'mc-sky'; sky.dataset.day = day; sky.setAttribute('aria-hidden', 'true');
    let h = '';
    for (let i = 0, n = window.innerWidth < 760 ? 12 : 24; i < n; i++) {
      const s = rnd(5, 11), t = rnd(11, 20);
      h += `<i class="fl" style="left:${rnd(0, 99).toFixed(1)}%;width:${s.toFixed(1)}px;height:${s.toFixed(1)}px;--dx:${Math.round(rnd(-50, 50))}px;animation-duration:${t.toFixed(1)}s;animation-delay:-${rnd(0, t).toFixed(1)}s"></i>`;
    }
    if (day >= 24) {
      const bar = document.querySelector('.topbar'), top = bar ? Math.max(0, Math.round(bar.getBoundingClientRect().bottom)) : 0;
      let w = '', b = '';
      for (let x = 0; x < window.innerWidth; x += 56) { w += ` Q${x + 28} 20 ${x + 56} 3`; b += `<ellipse cx="${x + 28}" cy="18" rx="4.5" ry="6.5" fill="${['#dc2626', '#16a34a', '#f59e0b', '#2563eb'][x / 56 % 4]}"/>`; }
      h += `<svg class="gl" style="top:${top}px" width="100%" height="28"><path d="M0 3${w}" fill="none" stroke="#14532d" stroke-width="2"/>${b}</svg>`;
    }
    sky.innerHTML = h; document.body.appendChild(sky);
    clearInterval(xmasSky.t);
    const blink = () => { const g = sky && sky.querySelector('.gl'); if (!g) { clearInterval(xmasSky.t); return; } if (!document.hidden) g.classList.toggle('on2'); };
    if (day >= 24 && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) xmasSky.t = setInterval(blink, 1200);
  }
  window.addEventListener('hashchange', xmasSky);
  const festGreet = () => {
    const f = festival(); if (!f || cfg.festDay === istToday() || load().festDay === istToday()) return null;
    return { onShow: () => { cfg.festDay = istToday(); save(); }, key: `fest:${istToday()}`, fun: true, cls: f.id === 'xmas' ? 'greet' : 'mc-disco', fx: 'clap', mood: 'excited', icon: f.hat, title: f.title, head: f.id === 'xmas' ? 'Santa JARVIS is here with today\'s FASTag updates' : `Poori ApnaPayment team ko ${f.title.replace(/^Happy |!$/g, '')} ki shubhkamnayein ${f.hat}`, view: 'text', stay: 7000, say: f.say };
  };
  BUILDERS.push(festGreet);

  // ---------------------------------------------------------------- 💬 short speech bubble + 🎵 jingle
  function mbSay(t, ms) {
    const b = el && el.querySelector('.mc-mb'); if (!b) return;
    b.textContent = t; b.classList.add('on');
    clearTimeout(mbSay.t); mbSay.t = setTimeout(() => b.classList.remove('on'), ms || 2600);
  }
  // 🎵 chhoti dhun (WebAudio) — sound ON ho tab
  let actx = null;
  function jingle(kind) {
    if (!cfg.sound || cfg.jingle === false) return 0;
    try {
      const act = navigator.userActivation ? navigator.userActivation.hasBeenActive : true; if (!act) return 0;
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const N = { win: [523, 659, 784, 1047], record: [392, 523, 659, 784, 659, 1047], alert: [440, 330, 440, 330], pop: [660, 880] }[kind] || [523, 784];
      let t = actx.currentTime + 0.02;
      N.forEach((f, i) => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.type = kind === 'alert' ? 'square' : 'triangle'; o.frequency.value = f;
        const d = kind === 'record' && i === N.length - 1 ? 0.45 : 0.14;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(kind === 'alert' ? 0.05 : 0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02); t += d * 0.85;
      });
      return Math.round((t - actx.currentTime) * 1000) + 150;
    } catch { /* audio nahi */ }
    return 0;
  }
  // ---------------------------------------------------------------- 🏠 v3.125.149: Home par robot ke saare updates (dropdown, rangeen)
  const CATS = [
    ['all', '🗂 Sab updates'], ['iss', '📊 Issuance / run-rate'], ['grow', '🚀 Growth / de-growth'], ['agent', '👤 Agents spotlight'], ['tl', '🧑‍💼 TL'],
    ['stock', '📦 Stock / dispatch'], ['kyc', '🪪 KYC'], ['alert', '🚨 Alerts'], ['champ', '🏆 Champions / badges / record'], ['todo', '📋 Today\'s to-dos'], ['other', '✨ Rest']
  ];
  function catOf(k) {
    k = String(k || '');
    if (/todo/.test(k)) return 'todo';
    if (/anom|late|nostock|stzero|stlow|lowcover|stockend|dispatchneed|dispatchtl/.test(k)) return /stzero|stlow|lowcover|stockend|nostock|dispatchneed|dispatchtl/.test(k) ? 'stock' : 'alert';
    if (/kyc/.test(k)) return 'kyc';
    if (/stock|stbig|stdead|stold|stslow|sttl|deadstock|disp|dispfx/.test(k)) return 'stock';
    if (/champ|badges|rec|record|mile|amile|smile|best|clap|daystar/.test(k)) return 'champ';
    if (/spot:/.test(k)) return 'agent';
    if (/tl|inatl|clstl/.test(k)) return 'tl';
    if (/high|low|degrowth|wk|grow|drop|lowissue|comeback|back|new|inactive|first|oneday/.test(k)) return 'grow';
    if (/day|rr|exp|run|mix|need|week|ffgv|ffvsgv|summary|sitetotal|top|vc4|vc20|vc5|cls|gvlive|hours|chassis/.test(k)) return 'iss';
    return 'other';
  }
  // v3.125.150: live — robot jo bhi bole turant yahan sabse upar; 4 dikhte, remaining scroll
  const home = { box: null, live: new Map(), t: 0, iv: 0 };
  function homeBump(it) {
    if (it && it.key && !it.fun) home.live.set(it.key, { ...it, at: Date.now() });
    if (!home.box) return;
    clearTimeout(home.t); home.t = setTimeout(() => homeRender(), 250);
  }
  function homeItems(list) {
    const pool = new Map();
    (list || insights()).filter((x) => x && !x.fun).forEach((x) => pool.set(x.key, x));
    (srvCache.items || []).map(srvToItem).forEach((x) => { if (x && !pool.has(x.key)) pool.set(x.key, x); });
    const out = [], seen = new Set();
    const add = (x, at) => { if (!x || !x.key || seen.has(x.key)) return; seen.add(x.key); out.push({ ...x, at: at || 0, cat: catOf(x.key) }); };
    // 1) jo robot ne bola (24h) — naya sabse upar
    const said = [...home.live.values()].map((x) => ({ x, at: x.at }));
    const byTitle = new Map(); pool.forEach((x) => { if (x.title && !byTitle.has(x.title)) byTitle.set(x.title, x); });
    histLoad().forEach((h) => {
      if (home.live.has(h.key)) return;
      // key roz badalti hai (date wali) → title se bhi dhoondo; warna history me rakhi list dikhao
      const p = pool.get(h.key) || byTitle.get(h.title), base = { key: h.key, icon: h.icon, title: h.title, head: h.head, big: h.big, mood: h.mood, q: h.q, rows: h.rows || [], foot: h.foot || '' };
      said.push({ x: p ? { ...p, key: h.key } : base, at: h.at });
    });
    said.sort((a, b) => b.at - a.at).forEach((s) => add(pool.get(s.x.key) && !(s.x.rows || []).length ? pool.get(s.x.key) : s.x, s.at));
    // 2) remaining saare (abhi tak nahi bole)
    pool.forEach((x) => add(x, 0));
    return out;
  }
  /** Home update par click → Smart Sawaal ka complete, scrollable table.
   * `smartQ.open(..., 'all')` ke andar CSV aur Excel dono milte hain. Preview ke 5/7
   * naam sirf card ko compact rakhne ke liye hain; yahan kabhi result truncate nahi hota. */
  function openFullRobotList(it) {
    const query = String((it && it.q) || '');
    if (!/^[^#@]+\|(ff|gv|all)$/.test(query)) return false;
    const open = () => { try { if (FF.smartQ && FF.smartQ.open) FF.smartQ.open(query, 'all'); } catch { /* optional */ } };
    if (FF.smartQ && FF.smartQ.open) { open(); return true; }
    if (FF.lazy && FF.lazy.inject) { FF.lazy.inject('smartQ').then(open).catch(() => {}); return true; }
    return false;
  }
  /** v3.125.1033 — the ~40 updates are worked out one by one with a pause after every 12 ms, so the page never stops for a second. */
  async function insightsSlow() {
    const out = []; let t = performance.now();
    for (const b of [...BUILDERS]) {
      try { const x = b(); if (x) out.push(withRanks(withWhy(withTl(x)))); } catch { /* no data yet */ }
      if (performance.now() - t > 12) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
    }
    return out;
  }
  async function homeSlow() {
    if (home.slow) return; home.slow = true;
    try { const list = await insightsSlow(); if (home.box && home.box.isConnected) homeRender(homeItems(list)); } finally { home.slow = false; }
  }
  function homeRender(pre) {
    const box = home.box;
    if (!box || !box.isConnected) { home.box = null; clearInterval(home.iv); return; }
    // v3.125.1012 — this card is far down on Home: it is worked out when somebody scrolls near it, not while Home is opening and not every minute
    if (window.IntersectionObserver && !home.near && !home.first) {
      home.wait = true;
      if (!home.io || home.ioBox !== box) { if (home.io) home.io.disconnect(); home.ioBox = box; home.io = new IntersectionObserver((es) => { home.near = es[es.length - 1].isIntersecting; clearTimeout(home.nearT); if (home.near && home.wait) home.nearT = setTimeout(() => { if (!home.near) return; home.wait = false; if (window.requestIdleCallback) requestIdleCallback(() => homeRender(), { timeout: 1500 }); else homeRender(); }, Date.now() - home.at0 < 6000 ? 2500 : 60); }, { rootMargin: '700px 0px' }); home.io.observe(box); }
      return;
    }
    if (!pre) { home.wait = false; homeSlow(); return; }
    home.first = false; home.wait = false;
    const all = pre || homeItems();
    const c = cfg.homeCat || 'all', L = all.filter((x) => c === 'all' || x.cat === c);
    const cnt = (k) => (k === 'all' ? all.length : all.filter((x) => x.cat === k).length);
    const tone = (m) => (m === 'alert' || m === 'sad' ? 'r' : m === 'excited' || m === 'happy' ? 'g' : m === 'sleepy' ? 's' : 'b');
    const prev = box.querySelector('.rf-list'), open = new Set([...box.querySelectorAll('.rf-card[open]')].map((d) => d.dataset.k)), top = prev ? prev.scrollTop : 0;
    const sub = (x) => {
      const h = String(x.head || '').trim();
      if (h && h !== x.title) return x.big ? `${x.big} · ${h}` : h;
      const r = (x.rows || []).slice(0, 3).map((r) => `${r.name}${r.val ? ` ${r.val}` : ''}`).join(' · ');
      return r || x.big || '';
    };
    const card = (x) => {
      const fresh = x.at && Date.now() - x.at < 15 * 60e3;
      // SmartQ wali updates (Dispatch / stock / agent / TL) ek click me complete list kholti hain.
      // Server-only notices aur robot jokes normal expand hi hote hain.
      const full = /^[^#@]+\|(ff|gv|all)$/.test(String(x.q || ''));
      return `<details class="rf-card rf-${tone(x.mood)}${fresh ? ' rf-new' : ''}" data-k="${esc(x.key)}"${full ? ` data-rf-full="${esc(x.key)}"` : ''}${open.has(x.key) ? ' open' : ''}><summary><span class="rf-ic">${x.icon || '🤖'}</span><span class="rf-t"><b>${esc(x.title)}</b><small>${esc(sub(x))}</small></span>
      <span class="rf-meta">${full ? '<span class="rf-full">📜 Full list · CSV</span>' : ''}${x.at ? `<span class="rf-time">${fresh ? '🆕 ' : '🕒 '}${ago(x.at)}${ago(x.at) === 'now' ? '' : ' ago'}</span>` : ''}<span class="rf-cat">${esc((CATS.find((k) => k[0] === x.cat) || ['', ''])[1])}</span></span></summary>
      ${(x.rows || []).length ? `<ol class="rf-rows">${x.rows.slice(0, 7).map((r) => `<li><span>${esc(r.name)}${r.tl ? ` <em class="rf-tl">TL ${esc(r.tl)}</em>` : ''}${r.sub ? `<small>${esc(r.sub)}</small>` : ''}</span><b class="rf-v ${esc(r.tone || '')}">${esc(r.val || '')}</b></li>`).join('')}</ol>` : ''}
      ${x.view === 'todo' ? `<ol class="rf-rows">${(x.todo || []).map((t) => `<li><span>${esc(t)}</span></li>`).join('')}</ol>` : ''}
      ${!(x.rows || []).length && x.view !== 'todo' ? `<div class="rf-foot">${esc(String(x.head || '').trim() && x.head !== x.title ? x.head : 'This update\'s list has not loaded yet. Press "Hear from robot" or open it again in a minute.')}</div>` : ''}
      ${x.foot ? `<div class="rf-foot">${esc(x.foot)}</div>` : ''}<div class="rf-act"><button type="button" class="btn small ghost" data-rf-show="${esc(x.key)}">🤖 Hear from robot</button>${full ? `<button type="button" class="btn small primary" data-rf-list="${esc(x.key)}">📜 Full list · CSV</button>` : ''}</div></details>`;
    };
    const saidN = all.filter((x) => x.at).length;
    box.innerHTML = `<section class="card rf-wrap"><div class="rf-head"><b>🤖 Robot updates</b><span class="dim small">${all.length} updates · ${saidN} spoken (24h) · live</span>
      <select class="input rf-sel">${CATS.map(([k, l]) => `<option value="${k}" ${k === c ? 'selected' : ''}>${l} (${cnt(k)})</option>`).join('')}</select></div>
      <div class="rf-list">${L.slice(0, 120).map(card).join('') || '<div class="dim">Nothing in this category yet.</div>'}</div></section>`;
    const list = box.querySelector('.rf-list'); if (list) list.scrollTop = top;
    box.querySelector('.rf-sel').addEventListener('change', (e) => { cfg.homeCat = e.target.value; save(); homeRender(); });
    // Update card par direct click = poori agent/TL list. `details` tabhi expand hota hai jab full data table available nahi hai.
    box.querySelectorAll('[data-rf-full] > summary, [data-rf-list]').forEach((el) => el.addEventListener('click', (e) => {
      const key = el.dataset.rfList || (el.closest('[data-rf-full]') && el.closest('[data-rf-full]').dataset.rfFull);
      const it = all.find((x) => x.key === key);
      if (it && openFullRobotList(it)) { e.preventDefault(); e.stopPropagation(); }
    }));
    box.querySelectorAll('[data-rf-show]').forEach((b) => b.addEventListener('click', (e) => { e.preventDefault(); const it = all.find((x) => x.key === b.dataset.rfShow); if (it) { build(); if (skip) skip(); setTimeout(() => show(it), 400); } }));
  }
  async function mountHome(box) {
    if (!box || !allowed()) return;
    home.box = box; if (home.ioBox !== box) { home.near = false; home.at0 = Date.now(); }   // while Home is filling up the page is short and everything looks near
    // v3.125.503 — pehle page paint ho (Home turant khule), phir robot updates ban kar aaye (pehle ~200 ms screen jam karta tha).
    if (!box.firstChild) box.innerHTML = '<section class="card rf-wrap"><div class="rf-head"><b>🤖 Robot updates</b><span class="dim small">loading…</span></div></section>';
    await new Promise((res) => setTimeout(res, 120));
    homeRender();
    await refreshSrv().catch(() => {}); homeRender();
    // v3.125.1013 — once by itself when Home has been open for a few seconds, so it is ready before somebody scrolls there
    clearTimeout(home.firstT); home.firstT = setTimeout(() => { const go = () => { if (home.box !== box || box.querySelector('.rf-list')) return; home.first = true; homeRender(); }; if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 3000 }); else go(); }, 5000);
    clearInterval(home.iv);
    home.iv = setInterval(async () => { if (!home.box || !home.box.isConnected) { clearInterval(home.iv); home.box = null; return; } if (document.hidden) return; await refreshSrv().catch(() => {}); homeRender(); }, 60e3);
  }

  // ---------------------------------------------------------------- 🎭 masti: jab koi nayi khabar nahi
  const JOKES = [
    ['🤖', 'Robot ka sach', 'I never take leave… because I do not know how to fill in a leave form 😅', 'मैं कभी छुट्टी नहीं लेता… क्योंकि मुझे लीव फ़ॉर्म भरना ही नहीं आता! हा हा हा!'],
    ['🏷', 'FASTag gyaan', 'Who is fastest on the toll? The FASTag one… and on the dashboard? Me! 🏎️', 'टोल पर सबसे फ़ास्ट कौन? फ़ास्टैग वाला… और डैशबोर्ड पर? मैं!'],
    ['📈', 'Motivation', 'Growth graph and gym — both need a little progress every day 💪', 'ग्रोथ ग्राफ़ और जिम — दोनों में रोज़ थोड़ा ऊपर जाना पड़ता है!'],
    ['☕', 'Chai break?', 'Data loading… how about a tea meanwhile? I will charge my battery 🔋', 'डेटा लोड हो रहा है… तब तक एक चाय हो जाए? मैं बैटरी चार्ज कर लेता हूँ।'],
    ['🕺', 'Dance time', 'When VC4 grows, I dance like this! Look look 🎶', 'जब वी सी 4 बढ़ता है, मैं ऐसे नाचता हूँ! देखो देखो!'],
    ['🧮', 'Robot maths', 'Ek agent + ek call = do guna tag. Ye formula maine khud banaya 🤓', 'एक एजेंट प्लस एक कॉल, बराबर दो गुना टैग। ये फ़ॉर्मूला मैंने ख़ुद बनाया!'],
    ['😴', 'Inactive agents ke liye', 'Sleep is a good thing… but not at month end! ⏰', 'नींद अच्छी चीज़ है… पर महीने के एंड में नहीं!'],
    ['🎯', 'Target', 'Does the target feel far? I fly there every day, you come too! 🚀', 'टारगेट दूर लग रहा है? मैं तो रोज़ उड़ के जाता हूँ, आप भी चलो!'],
    ['📦', 'Stock tip', 'Dispatch before stock runs out — otherwise I get sad 🥺', 'स्टॉक ख़त्म होने से पहले डिस्पैच — वरना मैं उदास हो जाता हूँ।'],
    ['🦾', 'Boss alert', 'The boss is online — everyone sit up straight! 😎', 'बॉस ऑनलाइन है — सब लोग सीधे बैठ जाओ! हा हा!']
  ];
  function joke() {
    const i = (Number(cfg.jk) || 0) % JOKES.length; cfg.jk = i + 1; save();
    const [icon, title, head, hi] = JOKES[i];
    return { key: `joke:${i}`, mood: 'laugh', icon, title, head, view: 'text', fun: true, stay: 7000, say: hi };
  }
  const XDANCE = ['wave', 'sleigh', 'disco', 'ho', 'peek'];
  const DANCE = ['disco', 'moonwalk', 'spinjump', 'peek', 'nap', 'robot', 'wave'];
  // ⚡ tab wapas aane par masti turant rukti hai (robot ko wahi jagah chahiye) — abortFun()
  let aborted = false, abortR = null;
  function abortFun() { if (mode !== 'fun') return; aborted = true; try { if (abortR) abortR(); } catch { /* ignore */ } try { el.getAnimations().forEach((x) => x.cancel()); } catch { /* ignore */ } }
  async function funAct() {
    const g = geo();
    const LIST = isXmas() ? XDANCE : DANCE, a = LIST[(Number(cfg.dn) || 0) % LIST.length]; cfg.dn = (Number(cfg.dn) || 0) + 1; save();
    busy = true; mode = 'fun'; aborted = false;
    const abortP = new Promise((r) => { abortR = r; });
    const RC = (pr) => (aborted ? Promise.resolve() : Promise.race([pr, abortP]));
    const go = async (to, style, ms) => { if (aborted) return; el.dataset.mood = 'fly'; el.classList.remove('rest'); await RC(fly(path(pos, to, style), ms || 2200)); };
    const home = async () => { await go(dockPos(), 'arc', 1800); };
    const act = async (cls, ms, mood) => { if (aborted) return; el.dataset.mood = mood || 'happy'; el.classList.add('rest', cls); confetti(mood || 'happy'); await RC(wait(ms)); el.classList.remove(cls); };
    try {
      if (a === 'disco') { await go([rnd(g.vw * 0.25, g.vw * 0.7), g.maxY], 'loop', 2600); await act('mc-disco', 4200, 'excited'); }
      else if (a === 'moonwalk') {
        const y = g.maxY, left = pos[0] > g.vw / 2;
        await go([left ? g.vw - g.W - 20 : 20, y], 'hop', 1600);
        el.classList.add('rest', 'mc-moon'); el.dataset.mood = 'happy';
        await RC(fly([pos, [left ? g.vw * 0.35 : g.vw * 0.6, y]], 3800)); el.classList.remove('mc-moon');
      } else if (a === 'sleigh') { // 🛷 across the screen and back to the corner
        const left = pos[0] > g.vw / 2, y = Math.max(g.minY + 40, g.vh * 0.45);
        el.classList.add('mc-sleigh'); el.classList.toggle('to-left', left);
        await RC(fly(path(pos, [left ? 30 : g.vw - g.W - 30, y], 'arc'), 4200));
        el.classList.toggle('to-left', !left);
        await RC(fly(path(pos, dockPos(), 'arc'), 4200));
      } else if (a === 'ho') {
        santaLaugh(); mbSay('Ho ho ho! 🎅', 2400); await act('mc-ho', 2600, 'laugh');
      } else if (a === 'spinjump') { await go([rnd(g.vw * 0.2, g.vw * 0.8), rnd(g.minY + 80, g.maxY)], 'zigzag', 2400); await act('mc-spin', 2600, 'excited'); }
      else if (a === 'peek') {
        const right = Math.random() < 0.5, y = rnd(g.minY + 60, g.maxY);
        await go([right ? g.vw - g.W * 0.45 : -g.W * 0.55, y], 'arc', 2200);
        await act(right ? 'mc-peek-r' : 'mc-peek-l', 3600, 'curious');
      } else if (a === 'nap') { await act('mc-nap', 4200, 'sleepy'); el.dataset.mood = 'alert'; confetti('alert'); await act('mc-startle', 900, 'alert'); }
      else if (a === 'robot') { await go([rnd(g.vw * 0.3, g.vw * 0.7), rnd(g.minY + 80, g.maxY)], 'up', 2600); await act('mc-robot', 4000, 'happy'); }
      else { await act('mc-wave', 2600, 'happy'); }
      if (!/^(nap|wave|ho|sleigh)$/.test(a)) await home();
    } finally { el.classList.remove('rest', 'mc-disco', 'mc-spin', 'mc-wave', 'mc-robot', 'mc-nap', 'mc-moon', 'mc-startle', 'mc-peek-r', 'mc-peek-l', 'mc-sleigh', 'to-left', 'mc-ho'); el.dataset.mood = ''; aborted = false; busy = false; mode = 'dock'; }
  }

  // ---------------------------------------------------------------- scheduler
  function allowed() { try { return !!(FF.auth && FF.auth.isAdmin && FF.auth.isAdmin()); } catch { return false; } }
  function blocked(soft) {
    if (!cfg.on || !allowed()) return true;
    if (!soft && cfg.snoozeDay === today()) return true;
    if (pipWin) return false; // 📌 pop-out window me: dusre tab / WhatsApp par bhi chalta rahe
    if (document.hidden) return true;
    if (document.body.classList.contains('no-scroll')) return true; // modal/drawer is open
    const ask = document.getElementById('ask-panel');
    if (ask && !ask.hidden) return true;
    return false;
  }
  // 🎚 v3.125.182 — zaruri baat pehle, shor kam: har update ka darja (3 = dhyan do, 2 = mukhya number, 1 = remaining)
  //    darja 3 pehle aata hai aur 3 ghante me dobara; darja 2 → 4 ghante; darja 1 → 8 ghante (pehle sab 3 ghante me ghoomte the).
  function impOf(it) {
    const k = String((it && it.key) || '');
    if (/^(alerts:|notif:|audit:|ver:)/.test(k) || /(stockend|dispatch|inactive|inact|degrowth|kycdown|kyclow|nostock|deadstock|lowcover|biggestdrop|:low:|:tllow:|:stock|:inactive|:dead|:dispatch|:drop)/i.test(k) || (it && (it.mood === 'alert' || it.mood === 'sad'))) return 3;
    if (/^(rr|exp|summary|sitetotal|ffvsgv|top|toptl|bestday|mtd)$/.test(k) || /(daystar|:high:|:tlhigh:|:total|:summary|:today|:record|:milestone)/i.test(k)) return 2;
    return 1;
  }
  const IMP_GAP = { 3: 3 * 3600e3, 2: 4 * 3600e3, 1: 8 * 3600e3 };
  const updatesOn = () => cfg.updates !== false;   // ⚙️ Settings → 🤖 Robot → "Updates ON/OFF"
  const lastSaidAt = (it) => { const sig = sigOf(it); let t = 0; for (const h of histLoad()) if (h.sig === sig && h.at > t) t = h.at; return t; };
  function nextItem(force) {
    if (!force && !updatesOn()) { prio.length = 0; return null; }   // updates OFF → robot kuch announce nahi karta (sirf masti / jokes)
    while (prio.length) { const p = prio.shift(); if (!toldOnce(p)) return p; }
    const said = histLoad(), list = insights().filter((x) => force || !topicSaid(x, said)), n = list.length; if (!n) return null;
    const start = Number(cfg.idx) || 0, min = cfg.keyOnly ? 2 : 1;
    // darja 3 → 2 → 1; har darje ke andar apni baari (rotation) se
    for (const tier of [3, 2, 1]) {
      if (tier < min && !force) break;
      for (let k = 0; k < n; k++) {
        const i = (start + k) % n, it = list[i];
        if (impOf(it) !== tier) continue;
        if (force || !saidWithin(it, IMP_GAP[tier])) { cfg.idx = i + 1; save(); return it; }
      }
    }
    // 🔁 Updates ON hain par sab purani-nayi khabar abhi bata chuka (3-8 ghante ka gap) → robot chup na baithe:
    //    sabse purani bataayi hui khabar (kam se kam 1 ghanta purani) dobara, taaki update lagatar milte rahein.
    let best = null, bestAt = Infinity;
    for (let k = 0; k < n; k++) {
      const it = list[(start + k) % n], at = lastSaidAt(it);
      if (Date.now() - at >= TOPIC_GAP && at < bestAt) { best = it; bestAt = at; }
    }
    if (best) { cfg.idx = list.indexOf(best) + 1; save(); return best; }
    return null;
  }
  const gapMs = () => Math.max(10, Number(cfg.everySec) || 10) * 1e3;
  let timerWin = window;
  function schedule(ms) {
    try { timerWin.clearTimeout(timer); } catch { /* window band */ }
    timerWin = tw();
    timer = timerWin.setTimeout(tick, ms == null ? gapMs() : ms);
  }
  // 🧩 Chrome extension "JARVIS Robot" laga ho → remaining saare tabs par sirf robot (bina window); ye tab dimaag
  const extOn = () => document.documentElement.dataset.ffRobotExt === '1';
  function extEnd(it) { if (!extOn() || !it) return; try { window.postMessage({ source: 'ff-robot-page', msg: { type: 'end', key: it.key } }, location.origin); } catch { /* ignore */ } }
  function toExt(it, stageOnly) {
    if (!extOn() || !it) return;
    const slim = { key: it.key, mood: it.mood, icon: it.icon, title: it.title, head: it.head, view: it.view, big: it.big, prog: it.prog, foot: it.foot, q: it.q, fun: !!it.fun, stay: it.stay, quiz: it.quiz, fx: it.fx, cls: it.cls,
      rows: (it.rows || []).slice(0, 7).map((r) => ({ name: r.name, sub: r.sub, val: r.val, w: r.w, tone: r.tone })) };
    // 🎬 jagah + board ki taraf (viewport ke fraction me) — dusre tab par robot bilkul yahin aaye
    let st = null; try { const g = geo(); st = { fx: +(pos[0] / g.vw).toFixed(4), fy: +(pos[1] / g.vh).toFixed(4), side: el && el.dataset.side === 'right' ? 'right' : 'left' }; } catch { st = null; }
    try { window.postMessage({ source: 'ff-robot-page', msg: stageOnly ? { type: 'stage', key: it.key, ...st, t0: Date.now() } : { type: 'show', item: slim, st } }, location.origin); } catch { /* ignore */ }
  }
  // tab wapas dikha: chal rahi khabar ka board poora + sahi jagah (chhupe tab me animation / typing ruk jaati hai)
  function snapBoard() {
    if (!el || mode !== 'show' || !board) return;
    try { const t = board.querySelector('.mc-type'); if (t && t.dataset.text && !t.classList.contains('done')) { t.textContent = t.dataset.text; t.classList.add('done'); } el.classList.remove('moving'); layoutBoard(geo(), el.dataset.side || 'left'); } catch { /* ignore */ }
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(snapBoard, 80); });
  let extTurn = 0, extSayT = 0;
  // 🧩 dusre tab wala robot pehle ~2.2s udta hai, phir board khulta hai → awaaz tab hi (aage-peeche nahi)
  // awaaz tabhi jab extension bole 'board dikh gaya' (shown → speak). Board nahi dikha to awaaz bhi nahi.
  let pendSay = null;
  function extSay(text, key) { clearTimeout(extSayT); pendSay = text ? { text, key } : null; extSayT = setTimeout(() => { pendSay = null; }, 20000); }
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.source !== 'ff-robot-ext' || !e.data.msg) return;
    const m = e.data.msg;
    if (m.type === 'open') { runQ(m.q || ''); return; }
    if (m.type === 'resume' && m.item) {
      if (convo) return; // baat-cheet me old board wapas nahi // 🎬 dusre tab se dashboard par wapas: wahi jagah, wahi board
      (async () => {
        if (!cfg.on || !allowed()) return;
        if (busy && current && current.key === m.item.key) { snapBoard(); return; } // yahi chal rahi thi — bas sahi jagah / poora board
        let n = 0; if (busy && skip) skip('swap'); abortFun(); while (busy && n++ < 120) await new Promise((r) => setTimeout(r, 25));
        if (!busy) show({ ...m.item, say: '' }, { ms: Number(m.ms) || 4000, elapsed: Number(m.elapsed) || 0, fx: m.fx, fy: m.fy, side: m.side });
      })();
      return;
    }
    if (m.type === 'speak') { if (pendSay && (!m.key || pendSay.key === m.key) && !busy) { const t = pendSay.text; pendSay = null; clearTimeout(extSayT); say(t); } return; }
    if (m.type === 'drop') return; // doosre tab ne le liya — yahan awaaz chalti rehne do (sound ek hi jagah se)
    if (m.type === 'end') { if (current && current.key === m.key && skip) skip('ended'); return; } // dusre tab ke robot ki khabar khatam
    if (m.type === 'ask') { // 🧩 dusre tab ke robot ka sawaal → jawab wapas
      (async () => {
        let item;
        try { item = await answerItem(String(m.q || '')); } catch (err) { item = { key: 'askerr', fun: true, mood: 'sad', icon: '🙈', title: 'No answer found', head: String(err.message || err), view: 'text', stay: 5000 }; }
        const slim = { ...item, html: undefined, say: undefined, onShow: undefined };
        try { window.postMessage({ source: 'ff-robot-page', msg: { type: 'answer', tab: m.tab, item: slim } }, location.origin); } catch { /* ignore */ }
        if (cfg.sound && item.say) extSay(item.say, item.key);
      })();
      return;
    }
    if (m.type === 'pull') {
      if (!cfg.on || !allowed() || cfg.snoozeDay === today() || pipWin || convo) return;
      extTurn += 1;
      const it = nextItem(false) || (cfg.fun !== false && extTurn % 2 ? joke() : null);
      if (!it) return;
      try { if (it.onShow) it.onShow(); } catch { /* ignore */ }
      if (!it.fun) { histAdd(it); dot(true); pushRobot(it); }
      toExt(it);
      if (cfg.sound) extSay(it.say, it.key);
    }
  });
  let lastNote = 0;
  async function notifyHidden() {
    if (convo) return;
    try {
      if (cfg.push !== false) { // server push (app + web dono) — local notification ki zarurat nahi
        if (Date.now() - lastNote < Math.max(30e3, gapMs())) return;
        const it = nextItem(false); if (!it || it.fun) return;
        lastNote = Date.now();
        try { if (it.onShow) it.onShow(); } catch { /* ignore */ }
        histAdd(it); pushRobot(it); dot(true);
        return;
      }
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      if (Date.now() - lastNote < Math.max(60e3, gapMs())) return;
      const it = nextItem(false); if (!it) return;
      lastNote = Date.now();
      try { if (it.onShow) it.onShow(); } catch { /* ignore */ }
      if (!it.fun) histAdd(it);
      const lines = (it.rows || []).slice(0, 5).map((r) => `• ${r.name}${r.val ? ` — ${r.val}` : ''}`).join('\n');
      const body = `${it.big ? `${it.big} · ` : ''}${it.head || ''}${lines ? `\n${lines}` : ''}`.slice(0, 400);
      const opts = { body, icon: ASSET('robot.png'), badge: ASSET('robot.png'), tag: `ff-robot-${it.key}`, renotify: true, data: { link: it.q && it.q[0] === '#' ? it.q : '#/', robot: 1 } };
      const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
      if (reg) await reg.showNotification(`🤖 ${it.icon || ''} ${it.title}`.trim(), opts); else new Notification(`🤖 ${it.title}`, opts);
      dot(true);
      if (cfg.sound) say(it.say);
    } catch { /* ignore */ }
  }
  // 📌 site par pehla click → robot apne aap pop-out window me (browser click ke bina window kholne nahi deta)
  function armAutoPip() {
    const go = () => {
      if (!cfg.on || !allowed() || true || pipWin || pipClosedByUser || !pipOk() || extOn()) return; // extension hai to window ki zarurat nahi
      popOut();
    };
    const once = (e) => {
      if (e.isTrusted === false) return;
      if (el && el.contains(e.target)) return; // robot ke apne buttons
      try { if ('Notification' in window && Notification.permission === 'default' && cfg.notify !== false) Notification.requestPermission().catch(() => {}); } catch { /* ignore */ }
      go();
    };
    document.addEventListener('pointerup', once, true);
    document.addEventListener('keydown', once, true);
    // Chrome (naye version) tab badalne par khud PiP de sakta hai — mil gaya to badhiya
    try { navigator.mediaSession && navigator.mediaSession.setActionHandler('enterpictureinpicture', () => { /* 📌 pop-out hata diya */ void 0; }); } catch { /* unsupported */ }
  }

  let funTurn = 0, lastUpd = 0;
  async function tick(force) {
    applyOn();
    if (busy || asking || convo || mode === 'hist') return schedule(prio.some((x) => x.fast) ? 700 : 4e3);
    // 🔔 site ka tab peeche (dusra tab / WhatsApp) aur pop-out nahi → system notification se update
    if (!force && document.hidden && !pipWin && extOn()) return schedule(30e3); // extension har 30 sec "pull" karta hai
    if (!force && document.hidden && !pipWin && cfg.on && allowed() && updatesOn() && cfg.notify !== false && cfg.snoozeDay !== today()) { await notifyHidden(); return schedule(60e3); }
    if (!force && blocked()) return schedule(15e3);
    if (!FF.smartQ && FF.lazy && FF.lazy.inject) { try { await FF.lazy.inject('smartQ'); } catch { /* optional */ } }
    // update ka time (default 10 sec) ho gaya → agli khabar; beech ka time masti me, kabhi khaali khada nahi
    const due = force || Date.now() - lastUpd >= gapMs();
    const it = due ? nextItem(force) : null;
    if (it) { const why = await show(it); lastUpd = Date.now(); return schedule(why === 'next' ? 600 : 1500); }
    if (cfg.fun !== false) {
      funTurn += 1;
      // 🛑 roam band → udne wali masti (dance / moonwalk / peek…) nahi; sirf jokes, robot apni jagah par
      if (funTurn % 4 === 0) await show(joke()); else if (cfg.roam !== false) await funAct(); else return schedule(6000);
      return schedule(1500);
    }
    if (cfg.roam !== false) { await funAct(); return schedule(4000); }
    schedule();
  }

  // ---------------------------------------------------------------- public (Settings → 🔔 Sound → 🤖 Robot dost)
  function now(force) {
    if (busy || !allowed()) return;
    cfg.on = true; cfg.snoozeDay = ''; save(); build(); applyOn();
    clearTimeout(timer); tick(force !== false);
  }
  function toggle(on) {
    cfg.on = on == null ? !cfg.on : !!on; if (cfg.on) cfg.snoozeDay = ''; save(); build(); applyOn();
    if (cfg.on) schedule(1500); else if (skip) skip();
    return cfg.on;
  }
  function setCfg(o) {
    Object.assign(cfg, o || {});
    if (o && 'on' in o && o.on) cfg.snoozeDay = '';
    save(); build(); applyOn();
    if (!cfg.on && skip) skip();
    if (o && ('everySec' in o || 'on' in o)) schedule(1500);
    return getCfg();
  }
  const getCfg = () => ({ on: !!cfg.on, sound: !!cfg.sound, everySec: Number(cfg.everySec) || 10, roam: cfg.roam !== false, fun: cfg.fun !== false, updates: cfg.updates !== false, autoPip: false, wake: cfg.wake === true, alerts: cfg.alerts !== false, keyOnly: !!cfg.keyOnly, brief: cfg.brief !== false, notify: cfg.notify !== false, push: cfg.push !== false, voice: cfg.voice || {} });
  function clearHistory() { histSave([]); dot(false); }

  // ================================================================ 🎉 v3.125.220 — badi khushi (poori screen confetti)
  function bigParty(key) {
    try {
      if (cfg.party === false || reduced() || document.hidden) return;
      const k = String(key || 'x');
      const done = cfg.partyDone || (cfg.partyDone = {});
      if (done[k]) return;                                   // ek khushi ek hi baar
      done[k] = Date.now();
      Object.keys(done).forEach((x) => { if (Date.now() - done[x] > 20 * 864e5) delete done[x]; });
      save();
      const doc = (el && el.ownerDocument) || document;
      const layer = doc.createElement('div');
      layer.className = 'mc-party'; layer.setAttribute('aria-hidden', 'true');
      const COL = ['#f43f5e', '#f59e0b', '#22c55e', '#3b82f6', '#0d9488', '#06b6d4', '#facc15'];
      const EMO = ['🎉', '🏆', '⭐', '🎊', '💯'];
      for (let i = 0; i < 90; i++) {
        const b = doc.createElement('i');
        if (i % 9 === 0) { b.textContent = pick(EMO); b.className = 'emo'; } else b.style.background = pick(COL);
        b.style.left = `${rnd(0, 100).toFixed(1)}%`;
        b.style.setProperty('--dx', `${Math.round(rnd(-120, 120))}px`);
        b.style.setProperty('--rot', `${Math.round(rnd(360, 1080))}deg`);
        b.style.animationDelay = `${rnd(0, 0.9).toFixed(2)}s`;
        b.style.animationDuration = `${rnd(2.4, 3.8).toFixed(2)}s`;
        layer.appendChild(b);
      }
      doc.body.appendChild(layer);
      setTimeout(() => layer.remove(), 5200);
      if (el) { el.classList.add('mc-disco'); setTimeout(() => el && el.classList.remove('mc-disco'), 4200); }
    } catch { /* masti optional */ }
  }
  // 🏅 site ka record din: aakhri din this month ka sabse best (kam se kam 5 din ho chuke)
  BUILDERS.push(function siteRecordDay() {
    const S = series(); if (!S || !S.last) return null;
    const ym = S.last.slice(0, 7);
    const days = [...S.site.entries()].filter(([d]) => d.startsWith(ym));
    if (days.length < 5) return null;
    const lastN = S.site.get(S.last) || 0;
    const prevBest = Math.max(0, ...days.filter(([d]) => d !== S.last).map(([, n]) => n));
    if (!lastN || lastN <= prevBest) return null;
    return { key: `srec:${S.last}`, party: true, mood: 'excited', fx: 'clap', cls: 'mc-disco', icon: '🏆', title: 'New record day!', view: 'big', big: fmt(lastN),
      head: `${S.last.slice(8)} ${new Date(S.last).toLocaleString('en-IN', { month: 'short' })} — highest this month (previous best ${fmt(prevBest)})`,
      rows: [{ name: 'Record se upar', val: `+${fmt(lastN - prevBest)}`, tone: 'up' }],
      say: `वाह! ${fmt(lastN)} टैग्स के साथ ये इस महीने का सबसे बढ़िया दिन रहा। पिछला सबसे अच्छा ${fmt(prevBest)} था।`, q: '#/tagIssued' };
  });

  // ================================================================ 🙈 chhupa robot → kone me chhota 🤖 (click = wapas)
  var peek = null; // var: applyOn pehle bhi chal sakta hai (TDZ se bachao)
  function showPeek(on) {
    try {
      if (!on) { if (peek) peek.hidden = true; return; }
      if (!peek) {
        peek = document.createElement('button');
        peek.type = 'button'; peek.className = 'mc-peek'; peek.title = 'Bring the robot back'; peek.setAttribute('aria-label', 'Bring the robot back');
        peek.textContent = '🤖';
        peek.addEventListener('click', () => { cfg.hideDay = ''; save(); peek.hidden = true; build(); applyOn(); place(dockPos()); });
        document.body.appendChild(peek);
      }
      peek.hidden = false;
    } catch { /* ignore */ }
  }

  // ================================================================ 💡 page ke hisaab se tips
  const tipSeen = new Map();
  const extraTips = {}, ctxFns = []; // 🧠 v3.125.221 — opsBrain se aur pages ki tips + baat-cheet ka context
  let tipTimer = 0;
  const routeOf = () => { const h = location.hash || ''; return { r: (h.match(/^#\/([\w-]+)/) || [])[1] || 'home', q: new URLSearchParams(h.split('?')[1] || '') }; };
  const tipApi = (path, m, b) => FF.auth.api(path, m, b);
  const TIPS = {
    async tagRequest() {
      const d = await tipApi('/api/tag-requests'); const L = (d && d.requests) || [];
      const pend = L.filter((r) => r.status === 'pending' || r.status === 'submitted').length;
      const open = L.filter((r) => !/^(rejected|dispatched|delivered|cancelled)$/.test(String(r.status || '')) && Date.now() - (Date.parse(r.at || 0) || 0) < 15 * 864e5); // sirf pichhle 15 din ki khuli requests
      const noMob = open.filter((r) => !(r.agent && String(r.agent.mobile || '').replace(/\D/g, '').length >= 10)).length;
      const noAddr = open.filter((r) => !(r.agent && r.agent.address && r.agent.pincode)).length;
      if (!pend && !noMob && !noAddr) return null;
      const bits = [pend ? `${fmt(pend)} requests are waiting for approval` : '', noMob ? `${fmt(noMob)} me mobile missing` : '', noAddr ? `${fmt(noAddr)} me address/PIN missing` : ''].filter(Boolean);
      return { key: `tr:${pend}:${noMob}:${noAddr}`, icon: '🏷️', title: 'Tag requests need attention', head: bits.join(' · '), mood: pend ? 'alert' : 'curious',
        say: `ध्यान दें: ${bits.join(', ')}।` };
    },
    async masterSearch(q) {
      const id = q.get('id') || '', ch = (q.get('ch') || '').toLowerCase(), name = q.get('q') || '';
      if (!id || !/^(gv|ff)$/.test(ch)) return null;
      const d = await tipApi('/api/dispatch-by', 'POST', { ch, names: name ? [name] : [], ids: [id] });
      let notAsg = 0, n = 0;
      for (const r of ((d && d.recent) || []).slice(0, 3)) {
        const rg = (r.ranges || []).map((x) => ({ first: x.first, last: x.last })); if (!rg.length) continue;
        const st = await tipApi('/api/dispatch-status', 'POST', { ch, ranges: rg });
        (st && st.rows || []).forEach((x) => { n++; if (x.status === 'stock' && /not assigned/i.test(String(x.agentId || ''))) notAsg++; });
      }
      if (!notAsg) return null;
      return { key: `ms:${id}:${notAsg}`, icon: '📦', title: 'Tags not assigned', mood: 'alert',
        head: `Iske haal ke dispatch ke ${fmt(notAsg)} tags are still "Not Assigned" — in the portal ${id} par assign karwao, tab own stock me aayenge.`,
        say: `इस एजेंट के ${fmt(notAsg)} टैग अभी असाइन नहीं हुए हैं। पोर्टल में असाइन करवाइए।` };
    },
    async tagIssued() {
      const S = series(); if (!S || !S.last) return null;
      const ks = [...S.site.keys()].sort(); const i = ks.indexOf(S.last); if (i < 1) return null;
      const a = S.site.get(S.last) || 0, b = S.site.get(ks[i - 1]) || 0; if (!b) return null;
      const pc = Math.round((a - b) / b * 100);
      return { key: `ti:${S.last}`, icon: pc >= 0 ? '📈' : '📉', title: 'Last day summary', mood: pc >= 0 ? 'happy' : 'sad',
        head: `${S.last.slice(8)} tareekh: ${fmt(a)} tags — from the day before that ${pc >= 0 ? '▲' : '▼'} ${Math.abs(pc)}% (${fmt(b)})`,
        say: `आख़िरी दिन ${fmt(a)} टैग्स लगे, पिछले दिन से ${Math.abs(pc)} प्रतिशत ${pc >= 0 ? 'ज़्यादा' : 'कम'}।` };
    },
    async agentsOverview() {
      return { key: `aov:${istToday()}`, icon: '📞', title: 'Call the inactive agents', mood: 'curious',
        head: 'Click any card — the list has every agent 📞 mobile. Call the inactive / de-growth agents today to activate them.', say: '' };
    },
    async gvApiReport() {
      return { key: `gvr:${istToday()}`, icon: '🔎', title: 'Tip', mood: 'curious',
        head: 'Paste many VRN / barcode / Tag ID together in Multiple search — they are checked directly through the API.', say: '' };
    }
  };
  async function pageTip() {
    try {
      if (!cfg.on || !allowed() || cfg.tips === false || cfg.hideDay === istToday() || cfg.snoozeDay === today() || document.hidden) return;
      const { r, q } = routeOf();
      const fn = TIPS[r] || extraTips[r]; if (!fn) return;
      const it = await Promise.race([fn(q), wait(25000).then(() => null)]);
      if (!it || routeOf().r !== r) return;                   // user aage badh gaya
      const k = `tip:${it.key}`;
      if (tipSeen.has(k) && Date.now() - tipSeen.get(k) < 45 * 60e3) return;
      tipSeen.set(k, Date.now());
      enqueue({ id: `${k}:${Date.now()}`, key: k, grp: 'pagetip', fast: true, mood: it.mood || 'curious', icon: it.icon || '💡', title: it.title, head: it.head, view: 'text', say: it.say || '', q: it.q || '' });
    } catch { /* tip optional */ }
  }
  window.addEventListener('hashchange', () => { clearTimeout(tipTimer); tipTimer = setTimeout(pageTip, 2000); });
  setTimeout(pageTip, 9000);

  FF.mascot = { talk: () => wakeFlow('', true), _talk: async (q) => { await ensureData(); return (await talkReady()).hear(deva(q)); }, _study: () => study(true), _fresh: async (x) => { await talkReady(); lastEnt = null; return FF.jarvisTalk.create({ ...talkHost(), learn: () => {}, mind: () => ({}), think: null, remind: async () => true, request: async () => ({ ok: true, no: "0000" }), ...(x || {}) }); }, _mind: mind, _similar: (t) => similar(plainOf(t)), _deva: deva, _watch: watchList, speaksNotifs: () => { try { return !!(allowed() && cfg.on && updatesOn()); } catch { return false; } }, addBuilder: (fn) => { if (typeof fn === 'function') BUILDERS.push(fn); }, addPageTips: (m) => Object.assign(extraTips, m || {}), addContext: (fn) => { if (typeof fn === 'function') ctxFns.push(fn); }, push: (it) => it && enqueue({ ...it, id: it.id || `${it.key}:${Date.now()}` }), mountHome, voiceList: () => voiceList().map(({ v, ...x }) => x), naturalVoice: async () => { try { await NV.ask({ wake: true }, 8000); } catch { NV.state = 'off'; } if (/^ready/.test(NV.state)) NV.offUntil = 0; return { on: NV.want(), state: NV.state }; }, voicePlan: () => { const p = voicePlan(); return { name: p.name, nat: p.nat, pitch: p.pitch, rate: p.rate, preset: p.preset }; }, preview: (t) => say(t || 'नमस्ते! मैं जेम्स हूँ। आज फ़र्स्ट फ़ॉरवर्ड ने 688 टैग्स किए, और जी वी पार्टनर ने 751। शाबाश टीम!', { force: true }), _sp: toSpeech, _show: (it) => show(it), _ask: (q) => answerItem(q), wakeOwns: () => !!(cfg.on && allowed()), _voice: (q) => wakeFlow(q || ""), wakeStatus: () => ({ sr: !!SRC(), running: !!wakeR, denied: wakeDenied, err: wakeLastErr, lang: wakeLang, on: cfg.wake === true, convo }), _wake: () => ({ re: WAKE_RE.source }), get _st() { return { busy, mode, cur: current && current.key }; }, now, toggle, setCfg, popOut, popIn, pipOk, get popped() { return !!pipWin; }, getCfg, allowed, clearHistory, history: histLoad, openHistory: () => { build(); histSoon(); }, get on() { return cfg.on; }, get sound() { return cfg.sound; }, setSound(v) { cfg.sound = !!v; save(); }, insights, pollFeeds };

  const start = () => {
    // sirf admin ko — login/auth ready hone tak check karte raho
    let tries = 0;
    const boot = () => {
      if (!allowed()) { applyOn(); if (++tries < 90) setTimeout(boot, 2000); return; }
      build();
      // 👋 pehli mulaqat: haath hila ke namaste (din me ek baar)
      const u = FF.auth && FF.auth.user ? String(FF.auth.user.name || FF.auth.user.username || '').split(/\s+/)[0] : '';
      if (cfg.greetDay !== today() && !(festival() && cfg.festDay !== istToday())) { // festival greeting comes instead of Namaste, not both
        cfg.greetDay = today(); save();
        setTimeout(() => { if (!busy && !blocked()) show({ key: 'greet', fun: true, cls: 'greet', mood: 'happy', icon: '👋', title: `Namaste ${u}!`.trim(), head: 'Main JARVIS hoon — aaj site ki har khabar main board par dunga 😎', view: 'text', stay: 5500, say: `नमस्ते ${nm(u)}! मैं जेम्स हूँ। आज साइट की हर ख़बर मैं दूँगा।` }); }, 2500);
      }
      const fg = festGreet(); if (fg) setTimeout(() => { if (!busy && !blocked()) show(fg); }, 2500); // first thing on the first visit of the day
      schedule(9e3);
      // 🧠 v3.125.221 — JARVIS AI Operations Manager (alerts + TL + root cause + dispatch + prediction + briefing)
      setTimeout(async () => { try { if (!FF.smartQ && FF.lazy) await FF.lazy.inject('smartQ'); if (!FF.ops && FF.lazy) await FF.lazy.inject('opsBrain'); } catch { /* optional */ } }, 6e3);
      setTimeout(checkVersions, 12e3);
      setInterval(checkVersions, 10 * 60e3);
      setTimeout(pollFeeds, 4e3);
      // 🗞 v3.125.182 — din me pehli baar site kholte hi robot khud "Aaj ki briefing" de (ek hi baar; Settings se band ho sakta hai)
      const autoBrief = async (tryN) => {
        try {
          if (cfg.brief === false || !updatesOn() || !cfg.on || !allowed() || cfg.briefDay === today() || cfg.snoozeDay === today() || new Date().getHours() < 7) return;
          if (document.hidden || busy || convo || asking) { if (tryN < 8) setTimeout(() => autoBrief(tryN + 1), 20e3); return; }
          await ensureData();
          const it = intentItem('briefing do'); if (!it || !it.big) { if (tryN < 8) setTimeout(() => autoBrief(tryN + 1), 30e3); return; }
          cfg.briefDay = today(); save();
          it.key = `brief:${today()}`; it.fun = false; it.title = `🌅 ${firstName() ? `${firstName()} Sir, a` : 'A'}aj ki briefing`; it.fast = true;
          enqueue({ ...it, id: it.key });
        } catch { /* ignore */ }
      };
      setTimeout(() => autoBrief(0), 30e3);
      setInterval(pollNotifs, /^(localhost|127\.0\.0\.1)$|\.ts\.net$/.test(location.hostname) ? 2.5e3 : 8e3);   // the Mac answers from its own memory: told almost at once   // v3.125.940: was 3 s — push / tab-focus already trigger an instant check
      setInterval(pollFeeds, 12e3); // pehle 30s — ab 12s (halka call)
      // ⚡ v3.125.181 — push aate hi (service worker se signal) turant robot bataye; tab par wapas aate hi bhi
      let instT = 0; const instant = () => { clearTimeout(instT); instT = setTimeout(() => { try { pollFeeds(); } catch { /* ignore */ } }, 350); };
      try { if (navigator.serviceWorker && navigator.serviceWorker.addEventListener) navigator.serviceWorker.addEventListener('message', (e) => { const d = e && e.data; if (d && (d.type === 'ff-push' || d.type === 'ff-speak-push') && !/^robot/.test(String(d.pushType || ''))) instant(); }); } catch { /* ignore */ }
      document.addEventListener('visibilitychange', () => { if (!document.hidden) instant(); });
      document.addEventListener('ff:notify', instant);
      armAutoPip();
      applyFestival(); setInterval(applyFestival, 30 * 60e3);
      setTimeout(refreshSrv, 8e3); setInterval(refreshSrv, 10 * 60e3);
      setTimeout(refreshExtras, 15e3);
      setInterval(refreshExtras, 5 * 60e3);
      window.addEventListener('ff:data-fresh', () => setTimeout(checkVersions, 3000));
    };
    boot();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window.FF);
