/* v3.125.1056 — what makes the robot a colleague: it remembers whom he spoke to and comes back with what became of it, and it waits for the
   right moment (not while he types or is on a call) and then tells what happened in between in two lines.
   Rules are plain functions (FF.robotMind.rules), tested in dev/robot-mind.test.js. The memory lies on the server, the same on both sites. */
(function (root) {
  'use strict';
  const FF = root.FF = root.FF || {}, DAY = 864e5, IST = 5.5 * 3600e3;
  const words = (q) => ` ${String(q || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `.replace(/ lie /g, ' liye ').replace(/ usako /g, ' usko ').replace(/ isako /g, ' isko ').replace(/ kisako /g, ' kisko ').replace(/ kisako /g, ' kisko ').replace(/ vali /g, ' wali ').replace(/ huaa? /g, ' hua ').replace(/ ke vai si /g, ' kyc '), dayOf = (t) => Math.floor((t + IST) / DAY), fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN'), up = (s) => String(s || '').replace(/\s+/g, ' ').trim().toUpperCase();

  // ---------------------------------------------------------------- what he says
  const TOLD = / (bol|bata|baata|kah|kaha|samjha|samajha|phone|fon|call|kol|baat|bat|massage|message|maisej|whatsapp|vhatsaip) (diya|di|dia|dee|tha|thi|kiya|kia|ki|kar|karke|ho|hui|liya|li|chuka|bheja|bhej)( (diya|di|tha|thi|hai|gayi|gai|chuki|chuka|liya|li|kiya|hun|hoon))* /;
  const ASKS = / (kya|kab|kisko|kisse|kis|kaun|kitna|kitne|kitni|kyon|kyun|kyo|karo|kar do|karna|bolo|banao|dikhao) /;
  const TOPIC = [['kyc', / (kyc|kevaisi|kevaaisi|ke vai si|k y c) /], ['stock', / (stock|stok|maal|dispatch) /], ['work', / (kaam|kam|issuance|growth|tag|tags|target|degrowth|girawat|performance) /]];
  const topicOf = (t) => (TOPIC.find(([, re]) => re.test(t)) || [''])[0];
  const DROP = new Set('mujhe wali wala ko se ke ki ka ne liye bare mein me par aur maine main mene hamne humne usko unko use unhe isko inko inse unse usse ye wo yeh woh aaj kal abhi ji sir bhai boss robot haan ha ok thik theek hai hain tha thi kyc kevaisi stock stok maal dispatch kaam kam issuance growth tag tags target degrowth girawat performance bol bata baata kah kaha samjha samajha phone fon call kol baat bat massage message maisej whatsapp vhatsaip diya di dia dee kiya kia kar karke ho hui liya li chuka chuki bheja bhej gayi gai hun hoon badhane badhao poora pura karne karo bolkar'.split(' '));
  /** "Prakhar ko KYC ke liye bol diya" → { who, topic, how }; who '' = the person the robot has just spoken of. */
  function told(q) { const t = words(q); if (!TOLD.test(t) || ASKS.test(t) || / (nahi|nahin|mat) /.test(t)) return null; return { who: t.trim().split(' ').filter((w) => !DROP.has(w)).join(' '), topic: topicOf(t), how: / (phone|fon|call|kol) /.test(t) ? 'call' : / (massage|message|maisej|whatsapp|vhatsaip) /.test(t) ? 'wa' : 'told' }; }
  /** "Raju bola kal se shuru karega" → { who, said } */
  function heard(q0, deva) {
    const m = /^(.{2,40}?)\s+(?:ने\s+)?(?:ne\s+)?(?:बोला|कहा|बताया|बोल रहा|कह रहा|bola|kaha|bataya|bol raha|keh raha)(?:\s+(?:है|था|hai|tha))?(?:\s+(?:कि|की|ki|ke))?\s+(.{4,160})$/i.exec(String(q0 || '').trim()); if (!m) return null; const who = words(deva ? deva(m[1]) : m[1]).trim().split(' ').filter((w) => !DROP.has(w)).join(' '), said = m[2].trim(); if (!who || /^(kya|kab|क्या|कब)\b/i.test(said) || /\?$/.test(said)) return null;
    return { who, said, topic: topicOf(words(deva ? deva(said) : said)) };
  }
  /** What he asks of the memory: { act: 'list' } | { act: 'who', who } | { act: 'drop', who } | null */
  function asks(q) {
    const t = words(q), name = (re) => t.replace(re, ' ').trim().split(' ').filter((w) => !DROP.has(w) && !/^(kya|hua|hui|wali|wala|bhool|bhul|jao|chhodo|chodo|yaad|rakha|rakho|mat)$/.test(w)).join(' ');
    if (/ (kisko|kis kisko|kis ko|kin ko|kinko) .*(bola|bol|baat|kaha|call|phone) /.test(t) || / (kya kya|kya) yaad /.test(t) || / (follow up|followup|falo ap) /.test(t)) return { act: 'list' };
    if (/ (bhool|bhul) (jao|ja|jaao) /.test(t) || / (baat|yaad) (hata|chhod|chod)/.test(t)) return { act: 'drop', who: name(/ (bhool|bhul) (jao|ja|jaao) /) }; if (/ ka kya hua | ki baat ka kya | ne kya kiya /.test(t)) return { act: 'who', who: name(/ ka kya hua | ki baat ka kya | ne kya kiya /) }; return null;
  }
  const NUM = { das: 10, dus: 10, pandrah: 15, bees: 20, bis: 20, tees: 30, tis: 30, aadha: 30, adha: 30, ek: 60, do: 120 };
  /** "main call par hu", "20 minute chup raho" → { min } ; "ab bolo" → { min: 0 } */
  function hush(q) {
    const t = words(q); if (/ (meeting|miting) (mode|mod) /.test(t)) return null;
    if (/ (ab|abhi|haan) (bolo|bol|batao|bol sakte ho|bol sakti ho) $/.test(t) || / (call|kol|meeting|miting|kaam) (khatam|ho gaya|ho gayi|ho gai|khatm|over) /.test(t) || / (wapas|vapas) aa gaya /.test(t)) return { min: 0 };
    const quiet = / (chup|shant|shaant|khamosh) (raho|rehna|rahna|rah|ho|baitho)/.test(t) || / (abhi )?mat bol(o|na|iye)? /.test(t) || / (disturb|distarb|pareshan) mat /.test(t) || / (call|kol|phone|fon|meeting|miting) (par|pe|me|mein) (hu|hun|hoon|hoo|hai|hain|ja) /.test(t); if (!quiet || / (aaj|din bhar) /.test(t)) return null;
    const n = /(\d+)\s*(minute|minat|min|mint|ghante|ghanta|hour)/.exec(t), w = / (das|dus|pandrah|bees|bis|tees|tis|aadha|adha|ek|do) (minute|minat|ghante|ghanta) /.exec(t); let min = 30; if (n) min = Number(n[1]) * (/gh|hour/.test(n[2]) ? 60 : 1); else if (w) min = /gh/.test(w[2]) ? NUM[w[1]] : { ek: 1, do: 2 }[w[1]] || NUM[w[1]]; return { min: Math.max(1, Math.min(240, min)) };
  }

  // ---------------------------------------------------------------- what became of it
  const ago = (at, now) => { const d = dayOf(now) - dayOf(at); return d <= 0 ? ['आज', 'today'] : d === 1 ? ['कल', 'yesterday'] : d === 2 ? ['परसों', 'two days ago'] : [`${fmt(d)} दिन पहले`, `${fmt(d)} days ago`]; };
  /** m: memo, f: the figures now { ym, n, full, cur, stock } → { state: 'better' | 'same' | 'quiet' | 'open', say, en } */
  function outcome(m, f) {
    const b = m.base || {}, same = b.ym === f.ym && !(m.topic === 'kyc' && !b.n), pct = (o) => (o && o.n > 0 ? Math.round(o.full / o.n * 100) : null);
    if (m.topic === 'kyc') { const p0 = pct(b), p = pct(f); if (p === null) return { state: 'open', say: '', en: 'No KYC figures yet' }; const dn = same ? f.n - (b.n || 0) : f.n, df = same ? f.full - (b.full || 0) : f.full;
      if (same && dn <= 0) return { state: 'quiet', say: 'उसके बाद उन्होंने कोई टैग नहीं लगाया है।', en: `No tag since then · KYC ${p}%` }; if (p0 !== null && p >= p0 + 10 || dn >= 3 && df / dn >= 0.7) return { state: 'better', say: dn >= 3 && same ? `अब सुधार है। उसके बाद के ${fmt(dn)} में से ${fmt(df)} टैग का के वाई सी पूरा है।` : `अब सुधार है, ${fmt(p0)} से ${fmt(p)} प्रतिशत हो गया है।`, en: `KYC ${p0 === null ? '' : `${p0}% → `}${p}%` };
      return { state: 'same', say: same && dn > 0 ? `पर अभी भी वही हाल है। उसके बाद के ${fmt(dn)} में से सिर्फ़ ${fmt(Math.max(0, df))} का के वाई सी पूरा है।` : `पर अभी भी ${fmt(p)} प्रतिशत ही है।`, en: `KYC still ${p}%` }; }
    if (m.topic === 'stock') { if (f.stock > (b.stock || 0)) return { state: 'better', say: `अब उनके पास ${fmt(f.stock)} टैग हैं।`, en: `Stock ${fmt(b.stock)} → ${fmt(f.stock)}` }; return { state: 'same', say: f.stock > 0 ? `अभी उनके पास ${fmt(f.stock)} टैग हैं।` : 'पर अभी भी उनके पास एक भी टैग नहीं है।', en: `Stock ${fmt(f.stock)}` }; }
    const d = same ? f.cur - (b.cur || 0) : f.cur; if (d > 0) return { state: 'better', say: `उसके बाद उन्होंने ${fmt(d)} टैग लगाए हैं।`, en: `${fmt(d)} tags since then` }; return { state: 'quiet', say: 'पर उसके बाद एक भी टैग नहीं लगाया है।', en: 'No tag since then' };
  }
  const STEP = [1, 3, 7];
  /** Is it time to come back to it? After 1, 3 and 7 days, from nine in the morning, never on the day itself. */
  function due(m, now) { const k = (m.told && m.told.n) || 0; if (m.status === 'done' || k >= STEP.length) return false; const h = new Date(now + IST).getUTCHours(); return h >= 9 && h < 21 && dayOf(now) - dayOf(m.at) >= STEP[k] && (!m.told || dayOf(now) > dayOf(m.told.at)); }
  const VERB = { told: 'से बात की थी', call: 'को फ़ोन किया था', wa: 'को मैसेज भेजा था' }, FOR = { kyc: 'के वाई सी के लिए ', stock: 'स्टॉक के लिए ', work: 'काम बढ़ाने के लिए ' };
  const opener = (m, now, nm) => (m.said ? `${ago(m.at, now)[0]} ${nm(m.name)} ने कहा था${/[\u0900-\u097f]/.test(m.said) ? `, ${m.said.replace(/[।.]+$/, '')}` : ' कि वो ध्यान देंगे'}।` : `${ago(m.at, now)[0]} आपने ${FOR[m.topic] || ''}${nm(m.name)} ${VERB[m.how] || VERB.told}।`);
  const english = (m, now) => (m.said ? `${m.name} gave you his word ${ago(m.at, now)[1]}` : `You ${{ call: 'called', wa: 'messaged' }[m.how] || 'spoke to'} ${m.name} ${ago(m.at, now)[1]}${m.topic ? ` about ${{ kyc: 'KYC', stock: 'stock', work: 'the work' }[m.topic]}` : ''}`);

  // ---------------------------------------------------------------- after a quiet time: two lines
  /** L: [{ b: { k, names, n, now, did, who } , title }] oldest first → { say, rows } */
  function digest(L, why, nm) {
    const G = {}; for (const x of L) { const b = x.b || { k: 'other' }; (G[b.k] = G[b.k] || []).push({ ...b, title: x.title }); } const names = (A) => [...new Set(A.flatMap((b) => b.names || []))], some = (N) => (N.length <= 2 ? N.map(nm).join(' और ') : N.length === 3 ? `${nm(N[0])}, ${nm(N[1])} और ${nm(N[2])}` : `${nm(N[0])}, ${nm(N[1])} और ${fmt(N.length - 2)} और`), out = [], rows = [], add = (say, name, val) => { out.push(say); rows.push({ name, sub: '', val: String(val), tone: 'chip' }); };
    if (G.out) { const N = names(G.out); add(`${N.length ? `${some(N)} का` : 'कुछ लोगों का'} स्टॉक ख़त्म हो गया है`, `Out of stock: ${N.slice(0, 3).join(', ')}`, N.length || '!'); } if (G.req) { const N = names(G.req), n = G.req.reduce((s, b) => s + (b.many || 1), 0); add(`${fmt(n)} रिक्वेस्ट आई ${n > 1 ? 'हैं' : 'है'}${N.length ? `, ${some(N)} की` : ''}`, `New requests: ${N.slice(0, 3).join(', ')}`, n); }
    if (G.gv) { const b = G.gv[G.gv.length - 1]; add(`जी वी का आज का टोटल ${fmt(b.now)} हो गया है`, 'GV tags today', fmt(b.now)); } if (G.tags) { const N = names(G.tags); add(`${some(N)} ने टैग लगाए हैं`, `Tags issued: ${N.slice(0, 3).join(', ')}`, fmt(G.tags.reduce((s, b) => s + (b.n || 0), 0))); }
    const rest = Object.keys(G).filter((k) => !['out', 'req', 'gv', 'tags'].includes(k)).flatMap((k) => G[k]), told2 = out.slice(0, 3), more = rest.length + (out.length - told2.length); for (const b of rest.slice(0, Math.max(0, 5 - rows.length))) rows.push({ name: b.title || 'News', sub: '', val: '', tone: 'chip' });
    const head = why === 'call' ? 'बॉस, जब आप कॉल पर थे, तब की बात बता दूँ।' : why === 'asked' ? 'बॉस, इस बीच की बात बता दूँ।' : why === 'many' ? 'बॉस, कुछ बातें एक साथ आई हैं।' : 'बॉस, आप काम में थे, इसलिए रुक गया था।';
    return { say: `${head} ${told2.length ? `${told2.join(', और ')}।` : ''}${more ? ` ${told2.length ? 'बाकी ' : ''}${fmt(more)} ${more > 1 ? 'छोटी बातें' : 'छोटी बात'} बोर्ड पर ${more > 1 ? 'हैं' : 'है'}।` : ''}`.replace(/\s+/g, ' '), rows };
  }
  FF.robotMind = { rules: { told, heard, asks, hush, outcome, due, ago, digest, opener, english }, create };

  // ================================================================ in the page (h: what mascot.js lends)
  function create(h) {
    const { nm, cfg, save, U, esc } = h; let list = [], at = 0, loading = null; const ans = (o) => ({ key: `ans:${Date.now()}`, fun: true, mood: 'info', icon: '📌', view: 'text', stay: 12000, rows: [], acts: [], ...o });
    async function load(force) { if (!force && Date.now() - at < 10 * 60e3) return list; if (loading) return loading; loading = (async () => { try { const r = await FF.auth.api(`/api/robot/memo${force ? `?t=${Date.now()}` : ''}`); if (r && Array.isArray(r.items)) { list = r.items; at = Date.now(); } } catch { /* later */ } finally { loading = null; } return list; })(); return loading; }
    const put = async (m) => { const i = list.findIndex((x) => x.id === m.id); if (i >= 0) list[i] = m; else list.unshift(m); const r = await FF.auth.api('/api/robot/memo', 'POST', m); return !!(r && r.ok); };
    const now = (m) => h.facts(m.name, m.ch), live = () => list.filter((m) => m.status !== 'done' && Date.now() - m.at < 30 * DAY), of = (name, ch) => live().find((m) => up(m.name) === up(name) && (!ch || !m.ch || m.ch === ch));
    /** Keeps one thing he did for one person. */
    async function keep(p, o) {
      const ch = /gv/i.test(p.ch) ? 'gv' : 'ff', topic = o.topic || '', old = live().find((m) => up(m.name) === up(p.name) && m.ch === ch && (m.topic || '') === topic && !m.said === !o.said), m = { id: old ? old.id : `mm${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, name: p.name, ch, kind: p.kind || 'agent', topic, how: o.how || 'told', said: String(o.said || '').slice(0, 160), at: Date.now(), base: h.facts(p.name, ch), told: null, status: 'open' }; let ok = false; try { ok = await put(m); } catch { ok = false; } if (!ok) list = list.filter((x) => x.id !== m.id); return ok ? m : null;
    }
    const quote = (m) => (m.said ? ` <code class="rt-said">“${esc(m.said)}”</code>` : '');   // his words as he said them: <code> is not translated
    const kept = (m) => (m ? ans({ mood: 'happy', title: 'I will remember this', head: `${english(m, Date.now())}. I will tell you tomorrow what became of it.`, ...(m.said ? { view: 'html', html: quote(m) } : {}), say: m.said ? `ठीक है बॉस, ${nm(m.name)} की बात याद रखूँगा, और कल आपको याद दिलाऊँगा।` : `ठीक है बॉस, याद रखूँगा। कल देखकर बताऊँगा कि ${nm(m.name)} ${m.topic === 'kyc' ? 'के के वाई सी में फ़र्क पड़ा या नहीं' : 'ने कुछ किया या नहीं'}।` }) : ans({ mood: 'sad', title: 'Not saved', head: 'Please say it again in a moment.', say: 'ये अभी सेव नहीं हो पाया। थोड़ी देर में फिर से कहिए।' }));
    function card(m, extra) {
      const f = now(m), o = f ? outcome(m, f) : { state: 'open', say: '', en: '' }, t = Date.now(), next = FF.robotMate && cfg.mate !== false ? ` ${FF.robotMate.again(m, o)}` : o.state === 'better' ? ' अच्छा असर हुआ।' : o.state === 'open' || m.said ? '' : ` ${((m.told && m.told.n) || 0) ? 'एक बार और बात करनी पड़ेगी।' : 'एक बार और पूछ लीजिए।'}`;
      return ans({ key: `memo:${m.id}:${dayOf(t)}`, fun: false, mood: o.state === 'better' ? 'proud' : o.state === 'open' ? 'curious' : 'worry', title: o.state === 'better' ? 'It helped' : 'You asked for this', head: english(m, t), view: 'html', stay: 20000, full: true, html: `${quote(m)}${o.en ? `<div class="rp-req"><span>${esc(o.en)}</span></div>` : ''}<div class="ops-acts mc-acts"><button type="button" class="ops-btn rp-go" data-mc="mm:done:${esc(m.id)}">✅ Done</button><button type="button" class="ops-btn" data-mc="mm:again:${esc(m.id)}">📌 Spoke again</button></div>`, say: `बॉस, ${opener(m, t, nm)} ${o.say}${next}`.replace(/\s+/g, ' '), state: o.state, ...extra });
    }
    /** The next thing to come back to, or null. */
    async function next() {
      await load(); const t = Date.now(), m = list.filter((x) => due(x, t) && h.ready(x)).sort((a, b) => a.at - b.at)[0]; if (!m) return null; const it = card(m);
      return { ...it, id: `memo:${m.id}:${dayOf(t)}`, onShow: () => { const n = ((m.told && m.told.n) || 0) + 1; put({ ...m, told: { at: t, n }, status: it.state === 'better' || n >= STEP.length ? 'done' : 'open' }).catch(() => {}); } };
    }
    /** News about somebody he has spoken to: the robot knows it and does not ask him to call again. */
    function touch(it) {
      const r = (it && it.rows && it.rows[0]) || null, k = String((it && it.key) || ''); if (!r || it.fun || /^(memo|brief|eve|notif|audit|ans|ask)/.test(k)) return it; const m = of(String(r.name || '').replace(/^[^\p{L}\d]+/u, ''), ''); if (!m || !it.say || !it.say.includes(nm(m.name))) return it;
      const S = (it.say.match(/[^।!?]+[।!?]+/g) || [it.say]).map((x) => x.trim()).filter((x) => !/(बोल दीजिए|बात कर लीजिए|बात कीजिए|फ़ोन कर|फ़ोन करना|पूछ लीजिए|ध्यान देना होगा)/.test(x)); return { ...it, say: `${S.join(' ')} ${opener(m, Date.now(), nm).replace(`${nm(m.name)} `, 'इन')}`.trim() };
    }
    async function answer(q0) {
      const q = h.deva(q0), H = hush(q); if (H) { cfg.hushTill = H.min ? Date.now() + H.min * 60e3 : 0; save(); return { item: H.min ? ans({ icon: '🤫', title: 'Quiet', head: `I stay quiet for ${H.min} minutes, then I tell you what happened. Say “ab bolo” to end it.`, stay: 6000, say: 'ठीक है बॉस, आप आराम से बात कीजिए। बाद में सब बता दूँगा।' }) : ans({ icon: '👋', title: 'I am back', head: 'I tell you the news again.', stay: 4000, say: 'जी बॉस, मैं यहीं हूँ।' }), end: true }; }
      const A = asks(q); if (A) { await load(); if (A.act === 'list') { const L = live(); return { item: ans({ title: `I remember ${L.length} ${L.length === 1 ? 'thing' : 'things'}`, head: L.length ? 'What you asked people for' : 'Tell me, for example: “Raju ko KYC ke liye bol diya”', view: 'html', stay: 25000, html: `<div class="rp-list">${L.slice(0, 8).map((m) => `<button type="button" data-mc="mm:show:${esc(m.id)}"><b>${esc(m.name)}</b><small>${esc(english(m, Date.now()))}${quote(m)}</small></button>`).join('')}</div>`, say: L.length ? `बॉस, आपने ${L.slice(0, 3).map((m) => nm(m.name)).join(', ')} ${L.length > 3 ? `और ${fmt(L.length - 3)} और लोगों ` : ''}से बात की है।` : 'बॉस, अभी मुझे ऐसी कोई बात याद नहीं है। आप किसी से बात करें तो मुझे बता दीजिए।' }) }; }
        const p = A.who ? h.who(A.who) : h.lastPerson(), m = p && (of(p.name, /gv/i.test(p.ch) ? 'gv' : 'ff') || of(p.name)); if (A.act === 'drop') { if (!m) return null; await put({ ...m, status: 'done' }); return { item: ans({ title: 'Forgotten', head: `${m.name}: I will not bring it up again.`, say: `ठीक है, ${nm(m.name)} वाली बात अब नहीं पूछूँगा।` }) }; } return m ? { item: card(m, { fun: true, key: `ans:${Date.now()}` }) } : null; }
      const S = heard(q0, h.deva); if (S) { const p = h.who(S.who); if (p) return { item: kept(await keep(p, { topic: S.topic, how: 'told', said: S.said })) }; }
      const N = told(q); if (N) { const p = N.who ? h.who(N.who) : h.lastPerson(); if (p) return { item: kept(await keep(p, { topic: N.topic || (N.who ? '' : p.topic) || '', how: N.how })) }; if (!N.who) return { item: ans({ mood: 'curious', title: 'Whom?', head: 'Say the name too, for example: “Raju ko bol diya”.', say: 'किसको बॉस? नाम भी बता दीजिए।' }) }; } return null;
    }
    async function ctl(k) { const [a, id] = k.split(':'), m = list.find((x) => x.id === id); if (!m) return null; if (a === 'show') return card(m, { fun: true, key: `ans:${Date.now()}` }); if (a === 'done') { await put({ ...m, status: 'done' }).catch(() => {}); return null; } if (a === 'again') return kept(await keep(m, { topic: m.topic, how: 'told', said: '' })); return null; }

    // ---- the right moment
    let typedAt = 0, call = { at: 0, on: false, off: 0 }; const field = (x) => !!x && x.nodeType === 1 && !x.closest('#ff-mascot') && (x.isContentEditable || x.matches('textarea, input:not([type]), input[type="text"], input[type="search"], input[type="number"], input[type="tel"], input[type="email"], input[type="password"], input[type="date"]'));
    for (const e of ['input', 'keydown']) document.addEventListener(e, (x) => { if (x.isTrusted !== false && field(x.target) && !/^(Escape|Tab|Shift|Meta|Control|Alt)$/.test(x.key || '')) typedAt = Date.now(); }, true);
    const onMac = /Mac/i.test(navigator.platform || '') && !/iPhone|iPad/i.test(navigator.userAgent) && !(navigator.maxTouchPoints > 1);
    /** Is the microphone of the Mac in use (a call)? Asked at most every ten seconds; unknown counts as no. */
    async function onCall() { if (!onMac || cfg.wake === true || h.listening() || Date.now() < call.off) return false; if (Date.now() - call.at < 10e3) return call.on; call.at = Date.now(); try { const r = await FF.auth.api('/api/robot/onair'); if (!r || r.on === null || r.on === undefined) { call.off = Date.now() + 5 * 60e3; call.on = false; } else call.on = !!r.on; } catch { call.off = Date.now() + 5 * 60e3; call.on = false; } return call.on; }
    /** Why the robot should wait now: 'asked' | 'typing' | 'call' | '' */
    async function wait() { if (Number(cfg.hushTill) > Date.now()) return 'asked'; if (cfg.polite === false) return ''; if (Date.now() - typedAt < 7000) return 'typing'; return await onCall() ? 'call' : ''; }
    return { answer, ctl, next, touch, keep, load, wait, digest: (L, why) => digest(L, why, nm), of, _typed: () => { typedAt = Date.now(); }, _list: () => list };
  }
})(typeof window !== 'undefined' ? window : globalThis);
