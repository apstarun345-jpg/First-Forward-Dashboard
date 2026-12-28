/* v3.125.1053 — talking with the robot (mascot.js): "Hey Robot", talking on without a button, open questions answered by the AI from the
   figures of the site, showing where something is, a tag request filled in by voice, the robot's own name and manner, and the meeting mode.
   Rules are plain functions (FF.robotTalk.rules), tested in dev/robot-talk.test.js. Screen English, voice Hindi. */
(function (root) {
  'use strict';
  const FF = root.FF = root.FF || {};
  const words = (q) => ` ${String(q || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;

  // ---------------------------------------------------------------- numbers and classes, as they are spoken
  const ONE = { ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhah: 6, chhe: 6, cheh: 6, saat: 7, aath: 8, nau: 9, das: 10, dus: 10, gyarah: 11, barah: 12, baarah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20, bis: 20, pachees: 25, pachis: 25, tees: 30, tis: 30, paintis: 35, chalis: 40, chaalis: 40, paintalis: 45, pachas: 50, pachaas: 50, saath: 60, sath: 60, sattar: 70, pachhattar: 75, assi: 80, nabbe: 90, twenty: 20, fifty: 50, ten: 10, hundred: 100, dedh: 1.5, dhai: 2.5, adhai: 2.5 };
  const BIG = { sau: 100, so: 100, hundred: 100, hazaar: 1000, hazar: 1000, hajar: 1000, hajaar: 1000, thousand: 1000 };
  const CLS = { 4: 'VC4', for: 'VC4', four: 'VC4', phor: 'VC4', char: 'VC4', chaar: 'VC4', 5: 'VC5', five: 'VC5', faiv: 'VC5', phaiv: 'VC5', paanch: 'VC5', panch: 'VC5', 6: 'VC6', six: 'VC6', siks: 'VC6', chhah: 'VC6', 7: 'VC7', seven: 'VC7', sevan: 'VC7', saat: 'VC7', 12: 'VC12', twelve: 'VC12', tvelv: 'VC12', twelv: 'VC12', barah: 'VC12', baarah: 'VC12', 16: 'VC16', sixteen: 'VC16', sikstin: 'VC16', solah: 'VC16', 20: 'VC4', twenty: 'VC4', tventi: 'VC4', bees: 'VC4' };   // VC4 and VC20 are the same tag
  /** "50 vc4 aur 10 vc12", "vc4 50 vc12 10", "pachas vc for" → { VC4: 50, VC12: 10 }; used: the words that belonged to it. */
  function quantities(q) {
    const w = words(q).replace(/ (?:vc|v c|visi|veesi|vici|bc|wc|class|klas) ?(\d+) /g, ' vc $1 ').replace(/ vc(\d+)/g, ' vc $1').trim().split(' '), T = [], used = new Set();
    for (let i = 0; i < w.length; i++) {
      if (/^(vc|visi|veesi|vici|class|klas)$/.test(w[i]) && CLS[w[i + 1]]) { T.push({ c: CLS[w[i + 1]] }); used.add(i).add(i + 1); i++; continue; }
      let n = /^\d{1,5}$/.test(w[i]) ? Number(w[i]) : ONE[w[i]], j = i; if (n === undefined && BIG[w[i]]) n = 1, j = i - 1; if (w[i] === 'do' && !BIG[w[i + 1]] && /^(bhej|bana|kar|de|daal|dal|laga|bhar|likh|bol)$/.test(w[i - 1] || '')) continue; if (n === undefined) continue;
      if (BIG[w[j + 1]]) { n *= BIG[w[j + 1]]; j++; } T.push({ n }); for (let k = i; k <= j; k++) used.add(k); i = Math.max(i, j);
    }
    const out = {}, first = T.findIndex((x) => x.n !== undefined), cls = T.findIndex((x) => x.c); if (first < 0 || cls < 0) return { q: null, rest: w.filter((x, i) => !used.has(i)).join(' ') };
    const before = first < cls; for (let i = 0; i < T.length; i++) if (T[i].c) { const x = before ? T[i - 1] : T[i + 1]; if (x && x.n >= 1) out[T[i].c] = (out[T[i].c] || 0) + Math.round(x.n); }
    return { q: Object.keys(out).length ? out : null, rest: w.filter((x, i) => !used.has(i)).join(' ') };
  }
  const REQ = / (requests?|rikvests?|rikvaist|rikuest|order) /, SEND = / (bana\w*|bhej\w*|dispatch|create|chahiye|daal\w*|dal\w*|make|send|bhar\w*) /, PAST = / (approve\w*|apruv\w*|manjoor|manzoor|reject\w*|rijekt\w*|ne|tha|thi|gaye|gaya|gayi|chuke|chuka|lagaye|kitn\w*|kya|kab|kyon|kyun) /;
  const DROP = new Set('ko ke ki ka liye se tag tags fastag aur and request requests rikvest rikvests rikuest order banao bana bhejo bhej bhejna bhejana bhejni do dena dijiye karo kar de create send make please ek nayi naya new the for daalo dalo bharo chahiye chahie hai wali wala dispatch ji sir abhi mujhe gv jivi jeevi partner ff first forward forvard'.split(' '));
  /** "Raju ko 50 VC4 aur 10 VC12 ki request banao" → { who, q } or null */
  function orderOf(q) { const t = words(q), x = quantities(q); if (!x.q || !(REQ.test(t) || SEND.test(t)) || PAST.test(t)) return null; const who = x.rest.split(' ').filter((w) => w && !DROP.has(w)).join(' '); return who ? { who, q: x.q, ch: / (gv|jivi|jeevi|partner) /.test(t) ? 'GV' : / (ff|first) /.test(t) ? 'FF' : '' } : null; }

  // ---------------------------------------------------------------- what kind of sentence
  const WAKE = /(?:^|\s)(?:hey|he|hay|hei|hai|hi|hello|helo|ok|okay|are|arey|suno|हे|हेलो|हैलो|अरे|सुनो|ओके|है|हाय)\s+(?:robot|robo|robat|robert|रोबोट|रोबो|रोबॉट|रॉबर्ट|रोबर्ट)(?=\s|$|[,.!?])/i;
  /** The words behind "Hey Robot" (or behind its own name), '' when only the name was called, null when it was not called. */
  function woken(text, name) {
    const t = ` ${String(text || '').trim()} `; let m = WAKE.exec(t); if (!m && name) { const N = String(name).trim().toLowerCase().replace(/[^\p{L}\p{N} ]/gu, ''); if (N.length >= 3) m = new RegExp(`(?:^|\\s)(?:hey|he|hello|ok|suno|are|हे|हेलो|अरे|सुनो|ओके)\\s+${N}(?=\\s|$|[,.!?])`, 'iu').exec(t.toLowerCase()); }
    return m ? t.slice(m.index + m[0].length).replace(/^[\s,.!?]+/, '').trim() : null;
  }
  const BYE = / (bas|bye|chup|ruko|ruk jao|stop|band karo|rehne do|thank you|thanks|shukriya|dhanyawad|alvida|itna hi|ho gaya) /;
  const isBye = (q) => { const t = words(q); return t.trim().split(' ').length <= 4 && BYE.test(t); };
  const WHERE = / (kahan|kaha|kidhar|where|kahaan) /, WHY = / (kyon|kyun|kyu|kyo|wajah|vajah|reason|karan|kaaran|why|kaise badh\w*|kaise sudh\w*|kya kar\w*|kya karna|salah|suggest\w*|sujhav|advice|plan|strategy|samjha\w*|analysis|analyse|vishleshan|tulna|farq|sochte|rai|opinion|agar|kaisa chal|kaisi chal|aage kya|kya lagta) /;
  const MEET = / (meeting|miting|presentation|prezentation|prejentation|boss|slide show|slideshow) /;
  /** 'meeting' | 'where' | 'open' | '' */
  function kind(q) { const t = words(q); if (MEET.test(t) && / (mode|mod|shuru|start|chalu|dikhao|dikha|karo|kholo|samjha\w*|presentation|prezentation) /.test(t)) return 'meeting'; if (WHERE.test(t)) return 'where'; return WHY.test(t) ? 'open' : ''; }

  // ---------------------------------------------------------------- the figures for the AI: only totals and names of agents and TLs
  /** S = series(), m = monthStats(), rows = agent rows, P = stockPlan() */
  function factsOf({ S, m, rows, P, today }) {
    const r1 = (n) => Math.round(n * 10) / 10, pc = (a, b) => (b ? Math.round((a - b) / b * 100) : null), f = { today, note: 'FF = First Forward, GV = GV Partner. FF data comes one day late.' }; if (!m || !m.all) return null;
    const ch = (o) => ({ thisMonth: o.r.total, lastMonthSameDays: o.prevSame, difference: o.r.total - o.prevSame, differenceSize: Math.abs(o.r.total - o.prevSame), percent: pc(o.r.total, o.prevSame), percentSize: Math.abs(pc(o.r.total, o.prevSame) || 0), lastMonthWhole: o.prevTotal, perDay: r1(o.rate.total), forecastMonthEnd: o.exp.total, forecastPercent: pc(o.exp.total, o.prevTotal), classes: { VC4: o.r.vc4, VC20: o.r.vc20, 'VC5+': o.r.vc5 } });
    f.days = { countedTo: m.all.rd, daysInMonth: m.all.dim, left: m.all.dim - m.all.rd }; f.total = ch(m.all); f.FF = ch(m.ff); f.GV = ch(m.gv); f.GV.todayLive = m.gv.todayGv || 0;
    if (S) {
      const keys = [...S.site.keys()].sort(), last = keys.filter((d) => d < today).slice(-14); f.lastDays = last.map((d) => ({ day: `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`, FF: (S.site.get(d) || 0) - (S.gvSite.get(d) || 0), GV: S.gvSite.get(d) || 0 }));
      const L = []; for (const o of S.ag.values()) { let a = 0, b = 0; for (const [d, n] of o.days) { if (d.startsWith(m.cur) && Number(d.slice(8)) <= m.all.rd) a += n; else if (d.startsWith(m.prev) && Number(d.slice(8)) <= m.all.rd) b += n; } if (a || b) L.push({ name: o.name, channel: o.ch.toUpperCase(), now: a, before: b, change: a - b }); }
      for (let i = L.length - 1; i >= 0; i--) if (/^GV PARTNER|^FIRST FORWARD/i.test(L[i].name) || L[i].now + L[i].before === m[L[i].channel.toLowerCase()].r.total + m[L[i].channel.toLowerCase()].prevSame) L.splice(i, 1);   // the channel itself, booked under one name
      const row = (rows || []), tl = new Map(row.map((r) => [`${/gv/i.test(r.ch) ? 'GV' : 'FF'}|${String(r.name).trim().toUpperCase()}`, r])), more = (x) => { const r = tl.get(`${x.channel}|${String(x.name).trim().toUpperCase()}`); return { ...x, changeSize: Math.abs(x.change), ...(r ? { tl: r.tl && !r.direct ? r.tl : 'Direct', stock: r.stock } : {}) }; };
      for (const c of ['FF', 'GV']) { const X = L.filter((x) => x.channel === c), stopped = X.filter((x) => !x.now && x.before > 0), fresh = X.filter((x) => x.now && !x.before), down = X.filter((x) => x.change < 0), upp = X.filter((x) => x.change > 0), sum = (A, k) => A.reduce((n, x) => n + x[k], 0);
        Object.assign(f[c], { agentsWorkingNow: X.filter((x) => x.now).length, agentsWorkingLastMonth: X.filter((x) => x.before).length, stoppedAgents: stopped.length, tagsLostFromStopped: sum(stopped, 'before'), newAgents: fresh.length, tagsFromNew: sum(fresh, 'now'), fallingAgents: down.length, tagsLostFromFalling: -sum(down, 'change'), growingAgents: upp.length, tagsGainedFromGrowing: sum(upp, 'change'), biggestFalls: down.sort((a, b) => a.change - b.change).slice(0, 6).map(more), biggestRises: upp.sort((a, b) => b.change - a.change).slice(0, 5).map(more) }); }
    }
    if (P) f.stock = { withoutStockButWorking: P.out.length, endsSoon: P.high.length, medium: P.medium.length, tagsToSend: [...P.out, ...P.high].reduce((n, s) => n + s.send, 0), first: [...P.out, ...P.high].slice(0, 6).map((s) => ({ name: s.name, team: !!s.agents, channel: s.ch, stock: s.stock, thisMonth: s.cur, ends: s.endEn || 'no stock', send: s.send })) };
    if (rows && rows.length) { const idle = rows.filter((r) => r.stock > 0 && !r.cur); f.idleStock = { agents: idle.length, tags: idle.reduce((n, r) => n + (Number(r.stock) || 0), 0) }; f.totalStockWithAgents = rows.reduce((n, r) => n + (Number(r.stock) || 0), 0); }
    return f;
  }
  FF.robotTalk = { rules: { quantities, orderOf, woken, isBye, kind, factsOf }, create };

  // ================================================================ in the page (h: what mascot.js lends)
  function create(h) {
    const { fmt, nm, esc, cfg, save, U } = h, ans = (o) => ({ key: `ans:${Date.now()}`, fun: true, mood: 'info', icon: '🤖', view: 'text', stay: 15000, rows: [], acts: [], ...o }), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    let order = null; const talk = [];

    // ---- a request by voice: the form is filled, checked, shown, and sent only after "yes"
    const FIELD = { name: ['Employee name', 'कर्मचारी का नाम'], pick: ['What to dispatch', 'क्या भेजना है'], agent: ['Agent', 'एजेंट'], idIn: ['Agent ID', 'एजेंट आईडी'], dispatchName: ['Dispatch name', 'डिस्पैच का नाम'], mapName: ['Mapping name', 'मैपिंग का नाम'], mobile: ['Mobile number', 'मोबाइल नंबर'], address: ['Address', 'पता'], pincode: ['Pincode', 'पिनकोड'], qty: ['Quantity', 'गिनती'] };
    const form = () => FF.pages && FF.pages.tagRequest && FF.pages.tagRequest.robot, sigOf = (c) => JSON.stringify(c.agents);
    async function fill(o, p) {
      const q = Object.entries(o.q).map(([c, n]) => `${c}:${n}`).join(','); location.hash = `#/tagRequest?agent=${encodeURIComponent(p.name)}&id=${encodeURIComponent(p.id)}&ch=${/gv/i.test(p.ch) ? 'gv' : 'ff'}${p.kind === 'tl' ? '&kind=tl' : ''}&q=${q}`;
      let c = null; for (let i = 0; i < 60; i++) { await wait(400); c = form() && form().check(); if (c && !c.wait) break; } const K = String(p.name).trim().toUpperCase();
      if (!c || c.wait) return ans({ mood: 'sad', icon: '🏷️', title: 'The form is still loading', head: 'It will be filled in a moment. Please send it yourself.', say: 'फ़ॉर्म अभी लोड हो रहा है। भरने के बाद आप खुद भेज दीजिए।' });
      if (!c.agents.some((a) => String(a.name).trim().toUpperCase() === K)) return ans({ mood: 'sad', icon: '🏷️', title: 'Please fill it in by hand', head: `${p.name} could not be filled into the form.`, say: `${nm(p.name)} फ़ॉर्म में नहीं भर पाया। इसे हाथ से भर दीजिए।` });
      if (!c.ready) { const M = [...new Set(c.missing)].map((x) => FIELD[String(x).replace(/_\d+_\w+$/, '')] || [x, 'एक खाना']); return ans({ mood: 'curious', icon: '🏷️', title: 'The form is filled, something is missing', head: `Missing: ${M.map((x) => x[0]).join(', ')}. Please fill it in and send the form.`, say: `फ़ॉर्म भर दिया है, बस ${M.map((x) => x[1]).join(' और ')} बाकी है। वो भरकर भेज दीजिए।` }); }
      return confirm(c);
    }
    function confirm(c, changed) {
      order = { at: Date.now(), sig: sigOf(c) }; const n = c.agents.length;
      return ans({ key: `ask:new:${Date.now()}`, mood: 'ask', icon: '🏷️', title: changed ? 'The form has changed. Send it?' : 'Send this request?', head: c.agents.map((a) => `${a.name}${a.ch ? ` · ${a.ch}` : ''}`).join(', '), view: 'html', stay: 60000,
        html: `${c.agents.map((a) => `<div class="rp-req">${n > 1 ? `<b>${esc(a.name)}</b>` : ''}${a.rows.map((x) => `<span>${esc(x.cls)} ${fmt(x.n)}</span>`).join('')}</div>`).join('')}<div class="ops-sub">Total ${fmt(c.total)} tags${n > 1 ? ` for ${n} agents` : ''}</div><div class="ops-acts mc-acts"><button type="button" class="ops-btn rp-go" data-mc="rt:send">✅ Yes, send</button><button type="button" class="ops-btn" data-mc="rt:no">No</button></div>`,
        say: `${c.agents.map((a) => `${a.ch === 'GV' ? 'जी वी के ' : a.ch === 'FF' ? 'फ़र्स्ट फ़ॉरवर्ड के ' : ''}${nm(a.name)} के लिए ${a.rows.map((x) => `${fmt(x.n)} ${x.cls}`).join(' और ')}`).join(', ')}। कुल ${fmt(c.total)} टैग। क्या मैं रिक्वेस्ट भेज दूँ? हाँ या ना बोलिए।` });
    }
    async function send() {
      const o = order; order = null; const c = form() && form().check(); if (!o || Date.now() - o.at > 3 * 60e3 || !c || c.wait) return ans({ title: 'Nothing was sent', head: 'The form is still filled in. Please send it yourself or ask again.', say: 'कुछ नहीं भेजा। फ़ॉर्म भरा हुआ है, आप खुद भेज सकते हैं।' });
      if (!c.ready) return ans({ title: 'Something is missing', head: 'Please check the red boxes in the form.', mood: 'curious', say: 'फ़ॉर्म में कुछ बाकी है। लाल खाने देख लीजिए।' }); if (sigOf(c) !== o.sig) return confirm(c, true);
      FF._robotDid = { at: Date.now(), name: c.agents[0].name }; const ok = await form().send(); return ok ? ans({ mood: 'proud', icon: '✅', title: 'Request sent', head: `${c.agents.map((a) => a.name).join(', ')} · ${fmt(c.total)} tags. It is pending now.`, say: `हो गया बॉस, ${nm(c.agents[0].name)} की रिक्वेस्ट भेज दी है। अब बस अप्रूव करनी है।` }) : ans({ mood: 'sad', icon: '⚠️', title: 'It was not sent', head: 'Please look at the form.', say: 'रिक्वेस्ट नहीं गई। फ़ॉर्म एक बार देख लीजिए।' });
    }

    // ---- open questions
    async function open(q) {
      const f = factsOf({ S: h.series(), m: h.monthStats(), rows: h.rows(), P: h.stockPlan(), today: h.day() }); if (!f) return null; const e = h.findEntity(words(q)), p = e && !e.tlPair && !e.pair && h.person((e.tl && e.tl.name) || (e.agents && e.agents.length === 1 && e.agents[0].name) || '');
      if (p) { f.asked = { name: p.name, kind: p.kind === 'tl' ? 'team leader with the whole team' : 'agent', channel: p.ch, thisMonth: p.cur, stock: p.stock, perDay: Math.round(p.rate * 10) / 10 }; const o = p.kind === 'agent' && h.series().ag.get(`${/gv/i.test(p.ch) ? 'gv' : 'ff'}|${String(p.name).trim().toUpperCase()}`); if (o) f.asked.days = [...o.days.entries()].sort().slice(-30).map(([d, n]) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}: ${n}`); }
      let r = null; try { r = await FF.auth.api('/api/robot/ask', 'POST', { q: String(q).slice(0, 300), talk: talk.slice(-4), facts: f, manner: cfg.manner || 'plain', name: cfg.name || '' }); } catch { r = null; } if (!r || !r.ok) return null; talk.push({ q: String(q).slice(0, 200), a: String(r.say || '').slice(0, 400) }); if (talk.length > 6) talk.shift();
      return ans({ mood: 'proud', icon: '🧠', title: r.title || 'My view', head: '', view: 'html', stay: 30000, acts: (r.next || []).slice(0, 2).map((x) => ({ t: `💬 ${x}`, k: 'ask', v: x })), html: `<ul class="rt-points">${(r.points || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul><div class="ops-sub">Written by AI from the figures of this site</div>`, say: r.say, full: true });
    }

    // ---- "where is …?"
    const shown = (x) => { if (!x || !x.offsetParent && getComputedStyle(x).position !== 'fixed') return false; const r = x.getBoundingClientRect(); return r.width > 8 && r.height > 8 && !x.closest('#ff-mascot'); };
    function placeOf(name) {   // the smallest visible thing that carries the name
      const K = String(name).trim().toUpperCase(); let best = null, size = Infinity;
      for (const x of document.querySelectorAll('td, th, a, button, b, h1, h2, h3, h4, li, label, span, .kpi-title')) { const t = x.textContent; if (!t || t.length > 120 || !t.toUpperCase().replace(/\s+/g, ' ').includes(K) || !shown(x)) continue; const l = t.length + (x.closest('main, #app') ? 0 : 40); if (l < size) { size = l; best = x; } }
      return best && (best.closest('tr, li, .kpi, a, button') || best);
    }
    const FILL = new Set('kahan kaha kidhar kahaan where hai hain is ka ki ke ko mein me par page site button option wala wali dikhao batao ye wo the mera meri kholna milega milegi milta'.split(' '));
    function thing(q) {   // a menu entry, button or card by its words
      const w = words(q).trim().split(' ').filter((x) => x.length > 1 && !FILL.has(x)); if (!w.length) return null; let best = null, top = 0;
      for (const x of document.querySelectorAll('a[href^="#/"], button, .kpi, h2, h3, label, select, input[placeholder]')) { const t = words(`${x.dataset.kpiTitle || ''} ${x.getAttribute('aria-label') || ''} ${x.title || ''} ${x.placeholder || ''} ${x.matches('.kpi, select') ? '' : x.textContent}`).slice(0, 140); const n = w.filter((k) => t.includes(` ${k}`) || t.split(' ').some((y) => y.length > 3 && h.skel(y) === h.skel(k))).length; if (!n || n < Math.ceil(w.length * 0.6)) continue; const s = n * 10 - t.length / 20 + (x.closest('main, #app') ? 1 : 0); if (s > top && shown(x)) { top = s; best = x; } }
      return best;
    }
    async function where(q) {
      const e = h.findEntity(words(q)), name = e && (e.tl ? e.tl.name : e.agents && e.agents.length ? e.agents[0].name : ''); let x = name ? placeOf(name) : thing(q);
      if (x) return { point: x, again: () => (name ? placeOf(name) : thing(q)), say: name ? `${nm(name)} यहाँ है।` : 'ये रहा, यहाँ है।', text: name || 'Here it is' };
      if (name) { const p = h.person(name); if (p) { location.hash = `#/masterSearch?q=${encodeURIComponent(p.name)}${p.id ? `&id=${encodeURIComponent(p.id)}` : ''}&ch=${/gv/i.test(p.ch) ? 'gv' : 'ff'}&k=${p.kind}`; const find = () => [...document.querySelectorAll('main h1, main h2, main h3, main b, main strong')].find((y) => shown(y) && y.textContent.length < 90 && y.textContent.toUpperCase().includes(p.name.trim().toUpperCase())) || null; let was = -1; for (let i = 0; i < 25; i++) { await wait(500); x = find(); const at = x ? Math.round(x.getBoundingClientRect().top + scrollY) : -1; if (x && i > 3 && at === was) break; was = at; } if (x) return { point: x, again: find, say: `${nm(p.name)} इस पेज पर नहीं था, इसलिए प्रोफ़ाइल खोल दी है। ये रहा।`, text: p.name }; } }
      return { item: ans({ mood: 'curious', icon: '🔎', title: 'I do not see it here', head: 'Say the name as it stands on the page, or ask me to open a page.', say: 'मुझे ये इस पेज पर नहीं दिख रहा। नाम वैसे ही बोलिए जैसे पेज पर लिखा है।' }) };
    }

    /** → { item } an answer, { point } something to show, or null = not for this module */
    async function answer(q0, hint) {
      const q = h.deva(q0);
      if (order && Date.now() - order.at < 3 * 60e3) { const y = FF.robotPlus.rules.yesNo(q); if (y === 'yes') return { item: await send() }; if (y === 'no') return { item: no() }; } order = null;
      const o = orderOf(q); if (o) { const e = h.findEntity(words(o.who)), n = e && (e.tl ? e.tl.name : e.agents && e.agents.length === 1 ? e.agents[0].name : ''), p = n && h.person(n, o.ch); if (p) return { item: await fill(o, p) }; if (e && e.agents && e.agents.length > 1) return { item: ans({ mood: 'curious', icon: '🔎', title: 'Which one?', head: 'Say the full name', view: 'list', rows: e.agents.slice(0, 6).map((a) => ({ name: a.name, sub: `${a.ch} · ${a.tl || 'Direct'}`, val: `stock ${fmt(a.stock)}`, tone: 'chip' })), say: `इस नाम के ${fmt(e.agents.length)} लोग हैं। पूरा नाम बोलिए।` }) }; return { item: ans({ mood: 'sad', icon: '🔎', title: `I did not find “${o.who}”`, head: 'Please say the name again, as it is in the agent list.', say: 'ये नाम मुझे नहीं मिला। एक बार फिर से नाम बोलिए।' }) }; }
      const k = kind(q); if (k === 'meeting') { h.meeting(); return { done: true }; } if (k === 'where') return where(q);
      if (k === 'open' && hint !== 'late') { const it = await open(q); return it ? { item: it } : null; } return null;
    }
    const no = () => { order = null; return ans({ title: 'Nothing was sent', head: 'The form stays filled in.', say: 'ठीक है, कुछ नहीं भेजा।' }); };
    async function ctl(k) { return k === 'send' ? send() : k === 'no' ? no() : null; }

    // ---- 👂 "Hey Robot": only while this tab is open and visible, and only when it was switched on
    const SR = root.SpeechRecognition || root.webkitSpeechRecognition, canHear = !!SR && !/Android|iPhone|iPad/i.test(navigator.userAgent); let ear = null, earT = 0, fails = 0;
    const mayListen = () => cfg.wake === true && cfg.on && canHear && h.allowed() && !document.hidden && !h.speaking() && !h.listening() && !document.querySelector('.rm-stage');
    function listen() {
      clearTimeout(earT); if (ear || !mayListen()) { if (cfg.wake === true && canHear) earT = setTimeout(listen, 1500); h.ears(false); return; }
      const r = new SR(); ear = r; r.lang = 'hi-IN'; r.continuous = true; r.interimResults = true; let done = false; const began = Date.now();
      r.onresult = (e) => { for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i], t = x[0] ? x[0].transcript : '', w = woken(t, cfg.name); if (w === null || done) continue; if (!x.isFinal && w) continue; done = true; stopEar(); h.called(w); return; } };
      r.onerror = (e) => { if (/not-allowed|service-not-allowed|audio-capture/.test(e.error)) { cfg.wake = false; save(); U.toast('“Hey Robot” is off: the browser does not allow the microphone.', 'warn'); } else if (e.error === 'network') fails += 3; };
      r.onend = () => { if (ear === r) ear = null; fails = Date.now() - began < 2000 ? fails + 1 : 0; h.ears(false); earT = setTimeout(listen, Math.min(60e3, 400 + fails * 2000)); };
      try { r.start(); h.ears(true); } catch { ear = null; earT = setTimeout(listen, 5000); }
    }
    function stopEar() { const r = ear; ear = null; if (r) { try { r.onresult = null; r.abort(); } catch { /* ended */ } } h.ears(false); }
    setInterval(() => { if (ear && !mayListen()) stopEar(); else if (!ear && cfg.wake === true) listen(); }, 1500);

    // ---- the manner of speaking. Fixed lines only, so they come in the natural voice too
    const FUN_IN = ['अरे वाह, सुनिए!', 'लो जी, मज़ेदार बात!', 'ज़रा कान इधर कीजिए!'], FUN_OUT = ['बोलो, कैसी रही?', 'चाय बनती है इस बात पर!', 'मैं हूँ ना, टेंशन मत लीजिए!'];
    function manner(say, it) {
      const t = String(say || ''), serious = it && (/^(ask|brief|eve|notif|audit)/.test(it.key || '') || /alert|sad|worry|ask/.test(it.mood || '')); if (!t || cfg.manner === 'plain' || !cfg.manner) return t;
      if (cfg.manner === 'short') { const S = t.match(/[^।!?]+[।!?]+/g) || [t]; return /^(ask|brief|eve)/.test((it && it.key) || '') ? t : S.slice(0, 2).join('').trim(); }
      if (cfg.manner === 'fun' && !serious && t.length < 260 && Math.random() < 0.45) return Math.random() < 0.5 ? `${FUN_IN[Math.floor(Math.random() * FUN_IN.length)]} ${t}` : `${t} ${FUN_OUT[Math.floor(Math.random() * FUN_OUT.length)]}`; return t;
    }
    return { answer, open, ctl, manner, isBye, waiting: () => !!order && Date.now() - order.at < 3 * 60e3, forget: () => { order = null; }, listen, stopEar, canHear };
  }
})(typeof window !== 'undefined' ? window : globalThis);
