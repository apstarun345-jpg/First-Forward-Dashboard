/* 🗣️ v3.125.1042 — JARVIS talks like a colleague (free, no key, nothing leaves the site).
   mascot.js hears and speaks; this file decides what is said:
     • asks back when something is missing ("whose stock?", "which stock?", "which of the three?")
     • remembers whom the talk is about, what was told already and what it offered ("yes", "no", "the second one", "and his issuance?")
     • after an answer it goes on by itself: the next useful thing, what is wrong with this agent, what to do about it
     • when there is nothing left to say about a person it brings up something it sees on the site
   Every line has two texts: `hi` is spoken, `en` is shown. All figures come from the site's own rows (H), never from here.
   Pure logic, no page access: dev/jarvis-talk.test.js. */
(function (FF) {
  'use strict';
  if (!FF || FF.jarvisTalk) return;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const fmt = (n) => Math.round(num(n)).toLocaleString('en-IN');
  const r1 = (n) => String(num(n) >= 10 ? Math.round(num(n)) : Math.round(num(n) * 10) / 10);
  const many = (n, one, more) => `${fmt(n)} ${n === 1 ? one : more}`;
  const join = (...L) => { const P = L.flat().filter(Boolean); return { hi: P.map((x) => x.hi).filter(Boolean).join(' '), en: P.map((x) => x.en).filter(Boolean).join(' ') }; };
  const L = (hi, en) => ({ hi, en });

  // ------------------------------------------------------------------ what was heard
  const SAME = [
    [/^(haan|han|haa|ha|hanji|haanji|ji|jee|yes|yeah|yep|yup|ok|okay|oke|sure|bilkul|zaroor|jarur|zarur|theek|thik|thek|sahi)$/, 'haan'],
    [/^(nahi|nahin|nahee|nai|nhi|na|no|nope|mat|rehne|rahne)$/, 'nahi'],
    [/^(kitna|kitne|kitni|ketna|kitana|kitane)$/, 'kitna'], [/^(stock|stok|stak|stocks|maal|inventory|sto[ck]+)$/, 'stock'],
    [/^(issu\w*|ishu\w*|ishy\w*|isyu\w*|iss?yu\w*)$/, 'issuance'], [/^(repl[ae]c\w*|repl[ae]s\w*|ripl\w*|replece\w*)$/, 'replacement'],
    [/^(degrowth|digrowth|digroth|decline|girawat|giravat)$/, 'degrowth'], [/^(growth|groth|grouth)$/, 'growth'], [/^(tol|tole)$/, 'toll'], [/^(kantaikt|kontaikt|kantekt|kontekt)$/, 'contact'], [/^(chassis|chesis|chesi\w*|chasis)$/, 'chassis'],
    [/^(batao|bataiye|bataie|bataen|batado|batana|bata|bolo|boliye|tell|sunao|sunaiye)$/, 'batao'], [/^(kaun|kon|koun|konsa|kaunsa|kaunsi|konsi|which)$/, 'kaun'],
    [/^(raha|rahe|rahi|rhe|rha|rhi)$/, 'rahe'],     [/^(vaatsap|vatsap|watsapp|whatsap|whatsapp|vhatsap\w*|vhatsep\w*)$/, 'whatsapp'], [/^(message|msg|masej|mesej|maisej|messag|sandesh)$/, 'message'], [/^(request|rikvest|rikwest|riqvest|rikvesht|requst|reqest)$/, 'request'],
    [/^(mobile|mobail|contact|number|nambar|nanbar|nambr|phone|fon|contact)$/, 'mobile'], [/^(profile|profail|prophail|profil)$/, 'profile'],
    [/^(commercial|kamarshiyal|kamarshal|komarshal|commercal)$/, 'commercial'], [/^(boss|bos|sir|bhai|yaar|jarvis|please|plz|zara|jara|arre|are|to|toh|hey|hello|na)$/, ''], [/^(accha|achha|acha|achchha|achcha)$/, 'accha'], [/^(months|mahina|mahine|maheene|mahino|maheena)$/, 'mahine']
  ];
  /** Spoken or typed text → plain words with one spelling each. `raw` keeps every word (for names). */
  function words(q) {
    const raw = ` ${String(q || '').toLowerCase().replace(/(\d),(?=\d)/g, '$1').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `.replace(/ (?:v c|vi si|vee see|visi|vi c|v si|wi si|we see|wisi) ?(?=\d)/g, ' vc').replace(/ vc (?=\d)/g, ' vc').replace(/ (de|di|d) (growth|groth|grouth) /g, ' degrowth ');
    const w = raw.trim().split(' ').map((x) => { const s = SAME.find(([re]) => re.test(x)); return s ? s[1] : x; }).filter(Boolean);
    return { raw, t: ` ${w.join(' ')} `, w };
  }
  const FILL = /^(haan|accha|bana|banao|baniye|bilkul|daal|dal|lagao|laga|rakho|please|ji|hai|hain|do|de|dijiye|dena|batao|kar|karo|kijiye|chalo|ab|bhi|hi|vo|wo|ye|yeh|sab|go|ahead|it|do|hoon|hu|ka|ki|ke|kholo|bol|dikhao|continue|aage)$/;
  const isYes = (x) => x.w.length > 0 && x.w.length <= 6 && !x.w.includes('nahi') && x.w.every((y) => FILL.test(y)) && x.w.some((y) => /^(haan|accha|batao|bana|banao|karo|kar|chalo|kholo|dikhao|bol|continue|aage|do|go)$/.test(y));
  const NOFILL = /^(nahi|banao|bana|banana|bhejo|bhejna|dalo|cancel|abhi|chahiye|karna|do|dena|hai|baad|me|rehne|rahne|bas|zarurat|jarurat|koi|baat|ab|kuch|aur|mujhe|ye|rakho|theek|accha|haan|karo|chalega|thanks|thank|you)$/;
  const isNo = (x) => x.w.length <= 6 && ((x.w[0] === 'nahi' && x.w.every((y) => NOFILL.test(y))) || (x.w.includes('nahi') && x.w.every((y) => NOFILL.test(y))) || / (rehne do|chhodo|chhod do|chodo|baad me|abhi nahi|skip|leave it|koi baat nahi|zarurat nahi|cancel) /.test(x.t));
  const BYE = / (bye|goodbye|band karo|band ho jao|chup ho jao|chup karo|chup raho|stop|ruk jao|bas|bus|that s all|alvida) |^ (chup|ho gaya) $/;
  const NUM = { ek: 1, teen: 3, tin: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhah: 6, chhe: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, das: 10, dus: 10, gyarah: 11, barah: 12, pandrah: 15, bees: 20, bis: 20, pachis: 25, pachees: 25, pachchis: 25, tees: 30, tis: 30, chalis: 40, chaalis: 40, chalees: 40, pachas: 50, pachaas: 50, sath: 60, saath: 60, sattar: 70, assi: 80, nabbe: 90 };
  /** "pachas" → 50, "do sau" → 200, "dedh sau" → 150 */
  function figures(t) {
    let s = t.replace(/ dedh sau /g, ' 150 ').replace(/ dhai sau /g, ' 250 ').replace(/ do sau /g, ' 200 ').replace(/ sau /g, ' 100 ');
    s = s.replace(/ (\w+) 100 /g, (m, a) => (NUM[a] && NUM[a] < 10 ? ` ${NUM[a] * 100} ` : /^\d$/.test(a) ? ` ${a * 100} ` : m)).replace(/ (\w+) (hazar|hajar|hazaar|hajaar|thousand) /g, (m, a) => (NUM[a] || Number(a) ? ` ${(NUM[a] || Number(a)) * 1000} ` : m));
    return s.replace(/ (\w+)(?= )/g, (m, a) => (NUM[a] ? ` ${NUM[a]}` : m));
  }
  /** "50 vc4 aur 20 vc5" → [{cls:'VC4',n:50},{cls:'VC5',n:20}]; a figure without a class → cls ''. VC20 is the same tag as VC4. */
  function itemsOf(t0) {
    const t = figures(t0).replace(/ vc20/g, ' vc4').replace(/ tags? (ka|ki|ke) /g, ' ').replace(/ (tags?|ke|ka|ki|wale|wala|stock|piece|pis) (?=\w)/g, ' '), out = []; let m;
    const re = /(?: (\d{1,4}) vc(4|5|6|7|12|16)(?= ))|(?: vc(4|5|6|7|12|16) (\d{1,4})(?= ))/g;
    while ((m = re.exec(t))) { out.push({ cls: `VC${m[2] || m[3]}`, n: Number(m[1] || m[4]) }); }
    if (!out.length) { const n = / (\d{1,4}) /.exec(t.replace(/ vc\d+/g, ' ')), c = / vc(4|5|6|7|12|16) /.exec(t); if (n) out.push({ cls: c ? `VC${c[1]}` : '', n: Number(n[1]) }); }
    return out.filter((x) => x.n > 0);
  }
  const TOPICS = [
    ['msg', / (whatsapp|message) /],
    ['mobile', / (mobile|call karo|call lagao|call) /], ['profile', / (profile) /],
    ['stockSend', / (bhej\w*|bhij\w*|dispatch|send) | stock dena | aur stock de /], ['replacement', / replacement /], ['chassis', / chassis /],
    ['stock', / stock | tags? (bach\w*|pade|hai ya)|kitna tags? hai |(bache|bacha|bachi) (hai|hain) /],
    ['why', / (kyon|kyo|kyu|kyun|why|wajah|reason|degrowth|kami|kamiyan|kamzori|dikkat|problem|galti|sudhar\w*|improve|gir) /],
    ['review', / (kaisa|kaise|kaisi|haal|performance|sab kuch|theek chal|haan chal|review|how is|how s|doing) /],
    ['issuance', / (issuance|kitna tags?|tags? lag\w*|kaam|sale|bech\w*|lagaye|lagaya|activation) /], ['growth', / growth /],
    ['profile', / (kholo|open) /], ['review', / (poora|pura|puri|poori|detail|details|total|report|baare|bare|batao|about) /]
  ];
  const topicOf = (t) => (TOPICS.find(([, re]) => re.test(t)) || [''])[0];
  const SITE = / (site|website|total|poora|pura|puri|poori|sabka|sab ka|sabhi|overall|kul|company|sara|saara|whole|all|everyone) /, GV = / (gv|jivi|jiwi|gvi) /, FFO = / (ff|first forward|farst forward|ef ef|efef) /, OFFICE = / (office|ofis|offis|godown|warehouse|hamare paas|apne paas|hamara|apna) /;
  const PRON = / (iska|iski|iske|isko|isne|isse|usse|inse|unse|isme|usme|isey|ise|use|uska|uski|uske|usko|usne|inka|inki|inke|inko|inhone|unka|unki|unke|unko|unhone|same|wahi|his|her|him|their|this agent|that agent) /;

  // ------------------------------------------------------------------ the nearest known sentence (jarvisExamples.js + what was learned)
  /** One spelling for both ways a word arrives: typed "karte", heard करते → "karate". */
  const fold = (w) => w.replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo/g, 'u').replace(/ou/g, 'au').replace(/w/g, 'v').replace(/z/g, 'j').replace(/ph/g, 'f').replace(/chh+/g, 'ch').replace(/x/g, 'ks').replace(/(.)\1+/g, '$1').replace(/(?<=[aeiou])n$/, '').replace(/(?<=[aeiou][bcdfghjklmnpqrstvy]+)a(?=[bcdfghjklmnpqrstvy][aeiou])/g, '').replace(/y$/, 'i');
  const LIKE = new Map(Object.entries({ stock: 'stock maal inventory balance', kamjor: 'kharab kamjor weak dheela sust low worst bekar peeche neeche gira gir gaya_gir ghat ghata kam_hua', band: 'band inactive gayab so_rahe thapp khamosh', lagaya: 'lagaya lagaye lagayi lagata lage laga nikala nikle nikal becha beche bechta issue issued issuance activation kiya kiye done maara count aankda', accha: 'accha acchi acche badhiya best shandar mast kamaal behtareen star hero top', roz: 'roz rozana daily average avg evrej ausat perday', ant: 'ant end aakhir aakhri last final closing', agent: 'agent agents log logo logon banda bande ladke', batao: 'batao dikhao bata dena jara nikalo', thak: 'thak thaka thakan tired nind', chahiye: 'chahiye zarurat jarurat need needs', dikkat: 'dikkat problem mamla lafda pareshani issue_hai gadbad', open: 'kholo khol open chalo jana jao le_chalo', hasao: 'hasao hansa hasa chutkula joke mazak', naam: 'naam nam name', robot: 'robot machine mashin mashine program' }).flatMap(([k, v]) => v.split(' ').map((w) => [fold(w), `=${k}`])));
  const NONE = new Set('ka ki ke ko ne hai hain me mein se do na ek ye wo to bhi hi kya kar boss abhi batao h tha the thi ho hoon hu raha rahe rahi wala wale'.split(' ').map(fold));
  const bits = (t) => { const w = t.trim().split(' ').filter(Boolean).map(fold), o = new Map(), add = (k, v) => o.set(k, (o.get(k) || 0) + v); w.forEach((x, i) => { const m = LIKE.get(x); add(`w${m || x}`, NONE.has(x) || m === '=batao' ? 0.2 : 1); if (i) add(`p${LIKE.get(w[i - 1]) || w[i - 1]} ${m || x}`, 0.4); if (x.length > 3 && x !== 'k') { const y = `_${x}_`; for (let k = 0; k + 3 <= y.length; k++) add(`c${y.slice(k, k + 3)}`, 0.2); } }); return o; };
  const bank = { made: null, n: -1 };
  /** more = what was learned: sentence → question. It counts like the built-in examples. */
  function examples(more) {
    const X = more || {}, n = Object.keys(X).length; if (bank.made && (!more || bank.n === n)) return bank.made; bank.n = n; const E = FF.jarvisExamples; if (!E) return null; const L1 = [], df = new Map();
    Object.entries(E).forEach(([label, t]) => t.split('|').forEach((q) => { const b = bits(q); L1.push({ label, b }); for (const k of b.keys()) df.set(k, (df.get(k) || 0) + 1); }));
    Object.entries(X).forEach(([q, to]) => { const b = bits(q); L1.push({ label: `s:${to}`, b }); for (const k of b.keys()) df.set(k, (df.get(k) || 0) + 1); });
    const idf = (k) => Math.log(1 + L1.length / (1 + (df.get(k) || 0))), inv = new Map(); L1.forEach((x, i) => { let n = 0; for (const [k, v] of x.b) { const y = v * idf(k); n += y * y; if (!inv.has(k)) inv.set(k, []); inv.get(k).push([i, y]); } x.n = Math.sqrt(n); x.b = null; });
    return (bank.made = { L: L1, idf, inv });
  }
  /** kinds: 'p' or 'sc' → { label, score 0…1, gap to the next label } */
  function guess(text, kinds, more) {
    const B = examples(more); if (!B) return null; const b = bits(text), sum = new Map(); let n = 0;
    for (const [k, v] of b) { const y = v * B.idf(k); n += y * y; (B.inv.get(k) || []).forEach(([i, z]) => sum.set(i, (sum.get(i) || 0) + y * z)); } n = Math.sqrt(n) || 1;
    const best = new Map(); for (const [i, v] of sum) { const x = B.L[i]; if (!kinds.includes(x.label[0])) continue; if (!fits(x.label, ` ${text.trim()} `) && x.label[0] !== 'p') continue; const c = v / (n * x.n); (best.get(x.label) || best.set(x.label, []).get(x.label)).push(c); }
    const R = [...best].map(([label, a]) => { a.sort((x, y) => y - x); return { label, score: a[0] + 0.06 * Math.min(1, (a[1] || 0) / a[0]) * a[0] }; }).sort((x, y) => y.score - x.score);
    return R.length ? { ...R[0], gap: R[0].score - (R[1] ? R[1].score : 0) } : null;
  }

  /** A near sentence must not swallow the one word that matters. */
  const fits = (label, t) => { const l = label.slice(2), has = (re) => re.test(t); if (label[0] === 'c') return !has(/ mobile /) && (!has(/ (stock|issuance|tags?|replacement|chassis|dispatch|request|toll|kyc) /) || /^(wrong|sorry|thanks|praise)$/.test(l));
    if (/^aaj /.test(l) !== has(/ (aaj|today|abhi) /) && /^aaj /.test(l)) return false; if (/^kal /.test(l) && !has(/ (kal|yesterday) /)) return false; if (/7 din/.test(l) && !has(/ (din|hafte|hafta|week|days) /)) return false;
    if (has(/ toll /) !== /toll/i.test(l)) return false; if (l[0] === '>') return has(/ (kholo|khol|open|page|dikhao|chalo|jao|le) /); if (has(/ stock /) && !/stock|office|dispatch|req|look/.test(l)) return false; if (has(/ replacement /) !== /replacement/.test(l)) return false; if (has(/ chassis /) !== /chassis/.test(l)) return false;
    if (has(/ (kal|yesterday) /) && !/kal |look|req/.test(l)) return false; if (has(/ (aaj|today) /) && /kal |pichle|month end|top|total$/.test(l) && !/^#/.test(l)) return false; if (has(/ (tl|team|tls) /) !== / tl$/.test(l) && / tl$/.test(l)) return false; return true; };

  /** H = the site: find(text), row(name, ch), status(row), mix(row), gap(row), team(name), site(), office(), watch(), mobile(row), ask(q), nm(name), now() */
  function create(H) {
    const S = { log: [], started: 0, queue: 0, lastQ: '', learned: null, miss: null, who: null, whoAt: 0, told: new Set(), offer: null, want: null, seen: new Set(), used: {}, last: null, noes: 0, idle: 0, turns: 0 };
    const now = () => (H.now ? H.now() : Date.now());
    const ask = async (q) => { try { return await H.ask(q); } catch (e) { return /reminder/i.test(String(e && e.message)) ? { icon: '⏰', title: 'Reminders', head: 'The reminder list is full. Delete an old one first.', view: 'text', rows: [], say: 'बॉस, रिमाइंडर की लिस्ट भर गई है। एक पुराना हटा दीजिए, फिर लगा दूँगी।' } : null; } };
    const nm = (r) => H.nm(r.name), team = (r) => r.kind === 'tl';
    const whoHi = (r) => (team(r) ? `${nm(r)} की टीम` : nm(r)), whoEn = (r) => (team(r) ? `${r.name}'s team` : r.name);
    /** One of the wordings, never the same twice in a row. */
    const pick = (key, list) => { let i = Math.floor((H.random || Math.random)() * list.length); if (list.length > 1 && S.used[key] === i) i = (i + 1) % list.length; S.used[key] = i; return list[i]; };
    const chip = (t, q) => ({ t, q });
    const setWho = (r) => { if (!r) return; const k = `${r.kind || 'ag'}|${r.ch}|${r.name}`; if (!S.who || S.whoKey !== k) { S.told = new Set(); S.whoKey = k; } S.who = r; S.whoAt = now(); };
    const whoNow = (ms) => (S.who && now() - S.whoAt < (ms || 5 * 60e3) ? S.who : null);
    function turn(line, o) { const x = { k: 'say', hi: line.hi, en: line.en, rows: [], chips: [], ...(o || {}) }; S.offer = x.offer || null; S.want = x.want || null; S.last = x; return x; }
    /** Adds what he offers next, as a question at the end. */
    function withOffer(line, offer, o) {
      if (!offer) return turn(line, o);
      return turn(join(line, L(offer.hi, offer.en)), { ...(o || {}), offer, chips: [...((o && o.chips) || []), chip('Yes', 'haan'), ...(offer.chips || []), chip('No', 'nahi')] });
    }

    // ---------------------------------------------------------------- one agent or team
    const chipRows = (r) => [['Stock', fmt(r.stock)], ['This month', fmt(r.cur)], ['Last month', fmt(r.last)], ['Per day', r1(r.rate)], ...(r.growth == null ? [] : [['Growth', `${r.growth > 0 ? '+' : ''}${fmt(r.growth)}%`]])].map(([name, val]) => ({ name, val }));
    /** What is wrong or good with this agent, most important first, each with what to do. */
    function findings(r) {
      const out = [], z = H.status(r), m = H.mix(r) || {}, gap = H.gap(r), av = (H.site() || {}).mix || {}, w = whoHi(r), n = whoEn(r), add = (id, sev, hi, en, dhi, den) => out.push({ id, sev, hi, en, dhi, den });
      const sh = (k) => (m.n >= 10 ? Math.round((num(m[k]) / m.n) * 100) : 0), avg = (k) => (av.n ? Math.round((num(av[k]) / av.n) * 100) : 0);
      if (z.kind === 'out') add('out', 9, `काम चालू है, लेकिन स्टॉक बिल्कुल नहीं है।`, 'Work is running but there is no stock.', `करीब ${fmt(z.send)} टैग आज ही भेज देने चाहिए।`, `About ${fmt(z.send)} tags should go today.`);
      if (z.kind === 'high') add('high', 8, `स्टॉक ${z.endHi} तक ही चलेगा।`, `The stock lasts only until ${z.endEn}.`, `करीब ${fmt(z.send)} टैग आज डिस्पैच कर दीजिए।`, `Dispatch about ${fmt(z.send)} tags today.`);
      if (gap != null && gap >= 3 && (r.cur > 0 || r.last > 0)) add('gap', 7, `पिछले ${fmt(gap)} दिन से एक भी टैग नहीं लगा है।`, `No tag for the last ${fmt(gap)} days.`, 'एक बार कॉल करके वजह पूछ लेनी चाहिए।', 'A call to ask for the reason would help.');
      if (r.cur > 0 && r.growth != null && r.growth <= -10) add('down', 6, `डी ग्रोथ है, पिछले महीने ${fmt(r.last)} टैग थे और इस रफ़्तार से करीब ${fmt(Math.abs(r.growth))} प्रतिशत कम रहेंगे।`, `De-growth: last month ${fmt(r.last)} tags, at this pace about ${fmt(Math.abs(r.growth))}% fewer.`,
        r.catchUp > 0 ? `पिछले महीने के बराबर आने के लिए अब रोज़ करीब ${fmt(r.catchUp)} टैग चाहिए।` : 'रोज़ का एक छोटा टारगेट दे दीजिए।', r.catchUp > 0 ? `To reach last month, about ${fmt(r.catchUp)} tags a day are needed now.` : 'A small daily target would help.');
      if (sh('rep') >= 25 && sh('rep') >= avg('rep') + 8) add('rep', 5, `रिप्लेसमेंट ज़्यादा है, ${fmt(sh('rep'))} प्रतिशत${avg('rep') ? `, जबकि साइट का औसत ${fmt(avg('rep'))} प्रतिशत है` : ''}।`, `Replacement is high: ${fmt(sh('rep'))}%${avg('rep') ? ` (site average ${fmt(avg('rep'))}%)` : ''}.`, 'नई गाड़ियों पर ध्यान दिलाइए, और रिप्लेसमेंट की वजह भी पूछिए।', 'Push new vehicles and ask why so many are replaced.');
      if (num(m.wrong) >= 3) add('wrong', 5, `गलत गाड़ी नंबर वाले ${fmt(m.wrong)} टैग हैं।`, `${fmt(m.wrong)} tags have a wrong vehicle number.`, 'नंबर टैग लगाते वक़्त ही मिला लें, ये समझा दीजिए।', 'Ask to check the number while issuing.');
      if (sh('chassis') >= 40 && sh('chassis') >= avg('chassis') + 15) add('chassis', 4, `चेसिस वाले टैग ज़्यादा हैं, ${fmt(sh('chassis'))} प्रतिशत।`, `Many chassis tags: ${fmt(sh('chassis'))}%.`, 'गाड़ी नंबर समय पर अपडेट करवाते रहिए, वरना टैग बंद हो सकते हैं।', 'Vehicle numbers must be updated in time, otherwise tags can be closed.');
      if (team(r) && r.agents >= 3 && r.active / r.agents < 0.6) add('sleep', 4, `टीम के ${fmt(r.agents)} में से सिर्फ़ ${fmt(r.active)} लोग काम कर रहे हैं।`, `Only ${fmt(r.active)} of ${fmt(r.agents)} agents are working.`, 'टी एल से बाकी लोगों की लिस्ट पर बात करनी चाहिए।', 'Talk to the TL about the others.');
      if (r.stock >= 30 && ((z.cover != null && z.cover > 60) || r.cur === 0)) add('much', 4, r.cur === 0 ? `${fmt(r.stock)} टैग पड़े हैं और इस महीने एक भी नहीं लगा।` : `स्टॉक ज़रूरत से ज़्यादा है, इस रफ़्तार से करीब ${fmt(z.cover)} दिन चलेगा।`, r.cur === 0 ? `${fmt(r.stock)} tags are lying, none issued this month.` : `Too much stock: about ${fmt(z.cover)} days at this pace.`, 'अभी और स्टॉक नहीं भेजना चाहिए।', 'Do not send more stock now.');
      const tot = r.vc4 + r.vc20 + r.vc5; if (tot >= 20 && r.vc5 / tot < 0.05 && av.com >= 0.15) add('com', 2, 'लगभग सारे टैग वी सी 4 के हैं, कमर्शियल बहुत कम है।', 'Almost all tags are VC4, very few commercial.', 'कमर्शियल गाड़ियों पर भी काम करवाइए, उसमें गुंजाइश है।', 'There is room for commercial vehicles.');
      if (r.cur > 0 && r.growth != null && r.growth >= 20) add('up', 1, `ग्रोथ अच्छी है, करीब ${fmt(r.growth)} प्रतिशत ज़्यादा जा रहे हैं।`, `Good growth, about ${fmt(r.growth)}% up.`, 'बस स्टॉक रुकना नहीं चाहिए।', 'Just keep the stock coming.');
      if (r.cur === 0 && r.last === 0 && r.stock <= 0) add('none', 1, 'दो महीने से कोई काम नहीं है और स्टॉक भी नहीं है।', 'No work for two months and no stock.', 'पहले बात कर लीजिए, फिर स्टॉक की सोचेंगे।', 'Talk first, then think of stock.');
      return out.sort((a, b) => b.sev - a.sev);
    }
    const ORDER = ['stock', 'issuance', 'review', 'send', 'todo'];
    function nextFor(r) {
      const k = ORDER.find((x) => !S.told.has(x)); if (!k) return lookOffer();
      const w = whoHi(r), n = whoEn(r);
      if (k === 'stock') return { hi: pick('o-st', [`${w} का स्टॉक भी बता दूँ?`, 'स्टॉक भी देख लें क्या बॉस?']), en: 'Shall I tell you the stock too?', run: () => stock(r) };
      if (k === 'issuance') return { hi: pick('o-is', ['बॉस, स्टॉक तो बता दिया। इसका इश्यूएंस भी जानना चाहेंगे?', 'इश्यूएंस भी बता दूँ बॉस?', 'साथ में ये भी बता दूँ कि काम कैसा चल रहा है?']), en: 'Would you like the issuance too?', run: () => issuance(r) };
      if (k === 'review') { const f = findings(r), bad = f.find((x) => x.sev >= 4); return bad ? { hi: pick('o-rv', ['बॉस, इसमें मुझे कुछ कमी दिख रही है। बताऊँ?', 'एक बात ध्यान देने वाली है इसमें, बता दूँ?']), en: 'I see something to improve here. Shall I tell you?', run: () => review(r) } : { hi: 'बाकी काम कैसा है, वो भी देख लूँ?', en: 'Shall I go through the rest of the work too?', run: () => review(r) }; }
      if (k === 'send') return { hi: pick('o-sd', ['तो इनको स्टॉक भेजना चाहिए या नहीं, ये भी बता दूँ?', 'बॉस, स्टॉक भेजने का हिसाब भी लगा दूँ?']), en: 'Shall I work out whether to send stock?', run: () => sendAdvice(r) };
      return { hi: pick('o-td', [`कल सुबह दस बजे याद दिला दूँ कि ${w} से बात करनी है?`, 'बॉस, इसका रिमाइंडर लगा दूँ, कल सुबह दस बजे?']), en: `Shall I remind you tomorrow at 10 about ${n}?`, run: () => remind(r), chips: [chip('Open profile', 'profile kholo')] };
    }
    function stock(r, which) {
      setWho(r); const a = num(r.st4), b = Math.max(0, r.stock - a), w = whoHi(r), n = whoEn(r), split = r.st4 != null && a > 0 && b > 0;
      if (split && !which) return turn(L(pick('which', [`${w} का स्टॉक है बॉस। कौन सा जानना है, वी सी 4 वाला, कमर्शियल, या पूरा?`, `हाँ जी, ${w}। कौन सा स्टॉक बताऊँ? वी सी 4, कमर्शियल, या सब मिलाकर?`]), `${n}: which stock would you like, VC4/VC20, commercial or all?`),
        { k: 'which', r, want: { kind: 'which', r }, chips: [chip('VC4/VC20', 'vc4'), chip('Commercial', 'commercial'), chip('All', 'sab')] });
      S.told.add('stock'); const z = H.status(r); let line;
      if (r.stock <= 0) line = r.cur > 0 ? L(`${w} के पास अभी एक भी टैग नहीं है, और काम चालू है।`, `${n} has no tag in stock, and work is running.`) : L(`${w} के पास अभी कोई स्टॉक नहीं है।`, `${n} has no stock.`);
      else if (which === 'vc4') line = L(`${w} के पास वी सी 4 के ${fmt(a)} टैग हैं।`, `${n} has ${fmt(a)} VC4/VC20 tags.`);
      else if (which === 'com') line = L(`${w} के पास कमर्शियल के ${fmt(b)} टैग हैं।`, `${n} has ${fmt(b)} commercial tags.`);
      else line = L(pick('st', [`${w} के पास कुल ${fmt(r.stock)} टैग हैं${split ? `, जिसमें वी सी 4 के ${fmt(a)} और कमर्शियल के ${fmt(b)} हैं` : ''}।`, `अभी ${w} के पास ${fmt(r.stock)} टैग पड़े हैं${split ? `। वी सी 4 के ${fmt(a)}, बाकी ${fmt(b)} कमर्शियल` : ''}।`]), `${n} has ${fmt(r.stock)} tags in stock${split ? `: VC4/VC20 ${fmt(a)}, commercial ${fmt(b)}` : ''}.`);
      const more = !/^(vc4|com)$/.test(which || '') && r.stock > 0 && z.endHi && r.rate >= 0.5 ? L(z.cover > 60 ? 'इतना तो दो महीने से ज़्यादा चल जाएगा।' : `इस रफ़्तार से ${z.endHi} तक चलेगा।`, z.cover > 60 ? 'That lasts more than two months.' : `At this pace it lasts until ${z.endEn}.`) : null;
      return withOffer(join(line, more), nextFor(r), { k: 'stock', r, rows: chipRows(r), title: n });
    }
    function issuance(r) {
      setWho(r); S.told.add('issuance'); const w = whoHi(r), n = whoEn(r), m = H.mix(r) || {}; let line;
      if (r.cur <= 0) line = r.last > 0 ? L(`${w} ने इस महीने अभी तक एक भी टैग नहीं लगाया। पिछले महीने ${fmt(r.last)} लगाए थे।`, `${n} has issued no tag this month. Last month it was ${fmt(r.last)}.`) : L(`${w} ने इस महीने और पिछले महीने कोई टैग नहीं लगाया।`, `${n} issued no tag this month or last month.`);
      else {
        line = L(pick('is', [`इस महीने ${w} ने ${fmt(r.cur)} टैग लगाए हैं, रोज़ के करीब ${r1(r.rate)}।`, `${w} के इस महीने अब तक ${fmt(r.cur)} टैग हुए हैं, यानी रोज़ के करीब ${r1(r.rate)}।`]), `${n} issued ${fmt(r.cur)} tags this month, about ${r1(r.rate)} a day.`);
        if (r.last > 0) line = join(line, r.growth == null ? L(`पिछले महीने ${fmt(r.last)} थे।`, `Last month it was ${fmt(r.last)}.`) : r.growth >= 5 ? L(`पिछले महीने ${fmt(r.last)} थे, तो इस बार ${fmt(r.growth)} प्रतिशत ऊपर जा रहे हैं।`, `Last month ${fmt(r.last)}, so ${fmt(r.growth)}% up.`) : r.growth <= -5 ? L(`पिछले महीने ${fmt(r.last)} थे, यानी इस बार ${fmt(Math.abs(r.growth))} प्रतिशत नीचे जा रहे हैं।`, `Last month ${fmt(r.last)}, so ${fmt(Math.abs(r.growth))}% down.`) : L(`पिछले महीने ${fmt(r.last)} थे, लगभग बराबर चल रहे हैं।`, `Last month ${fmt(r.last)}, about the same.`));
        if (m.n >= 5 && num(m.rep) > 0) line = join(line, L(`इनमें ${fmt(m.rep)} रिप्लेसमेंट के हैं।`, `${fmt(m.rep)} of them are replacements.`));
      }
      return withOffer(line, nextFor(r), { k: 'issuance', r, rows: chipRows(r), title: n });
    }
    function review(r) {
      setWho(r); S.told.add('review'); const f = findings(r), w = whoHi(r), n = whoEn(r);
      if (!f.length) return withOffer(L(pick('ok', [`${w} में कोई कमी नहीं दिख रही बॉस, काम ठीक चल रहा है।`, `सब ठीक है बॉस, ${w} का काम सही चल रहा है।`]), `Nothing wrong with ${n}, the work runs well.`), nextFor(r), { k: 'review', r, rows: chipRows(r), title: n });
      if (f.some((x) => /^(out|high|much)$/.test(x.id))) S.told.add('send');
      const say = (x, i) => join(L(i ? pick('and', ['दूसरी बात,', 'और हाँ,', 'साथ में,']) : '', i ? 'Also:' : ''), L(x.hi, x.en), L(x.dhi, x.den));
      const top = f.slice(0, 2), rest = f.slice(2), line = join(L(pick('rv', [`देखिए बॉस, ${w} में ये दिख रहा है।`, `${w} के बारे में बताती हूँ।`]), `About ${n}:`), ...top.map(say));
      const offer = rest.length ? { hi: `${rest.length === 1 ? 'एक बात और है' : `${fmt(rest.length)} बातें और हैं`}, वो भी बता दूँ?`, en: `There ${rest.length === 1 ? 'is one more point' : `are ${fmt(rest.length)} more points`}. Shall I go on?`, run: () => withOffer(join(...rest.map(say)), nextFor(r), { title: n }) } : nextFor(r);
      return withOffer(line, offer, { k: 'review', r, rows: [...chipRows(r), ...f.map((x) => ({ name: x.en, val: '' }))], title: n });
    }
    function sendAdvice(r) {
      setWho(r); S.told.add('send'); const z = H.status(r), w = whoHi(r), n = whoEn(r); let line, yes = false;
      if (z.kind === 'out') { yes = true; line = L(`हाँ बॉस, ज़रूर भेजिए। ${w} के पास स्टॉक ज़ीरो है और काम चल रहा है। करीब ${fmt(z.send)} टैग ठीक रहेंगे।`, `Yes. ${n} has no stock and is working. About ${fmt(z.send)} tags would be right.`); }
      else if (z.kind === 'high' || z.kind === 'medium') { yes = true; line = L(`हाँ बॉस, भेज देना चाहिए। स्टॉक ${z.endHi} को ख़त्म हो जाएगा, करीब ${fmt(z.send)} टैग भेज दीजिए।`, `Yes. The stock ends on ${z.endEn}, send about ${fmt(z.send)} tags.`); }
      else if (r.cur === 0) line = r.stock > 0 ? L(`नहीं बॉस, अभी मत भेजिए। ${w} के पास पहले से ${fmt(r.stock)} टैग पड़े हैं और इस महीने एक भी नहीं लगा।`, `No, not now. ${n} already has ${fmt(r.stock)} tags and issued none this month.`) : L(`अभी मेरी सलाह है रुक जाइए। ${w} का इस महीने कोई काम नहीं है, पहले बात कर लीजिए।`, `Wait for now. ${n} has no work this month, talk first.`);
      else line = L(`नहीं बॉस, अभी ज़रूरत नहीं है। ${fmt(r.stock)} टैग हैं${z.endHi ? `, ${z.cover > 60 ? 'दो महीने से ज़्यादा चल जाएँगे' : `${z.endHi} तक चल जाएँगे`}` : ''}।`, `No need now. ${fmt(r.stock)} tags are there${z.endEn ? (z.cover > 60 ? ', enough for more than two months' : `, enough until ${z.endEn}`) : ''}.`);
      return withOffer(line, yes ? { hi: 'डिस्पैच वाला पेज खोल दूँ?', en: 'Shall I open the Dispatch Planner?', run: () => go('dispatchPlan', L('खोल दिया बॉस।', 'Opened.'), r) } : nextFor(r), { k: 'send', r, rows: chipRows(r), title: n });
    }
    function detail(r, k) {
      setWho(r); const m = H.mix(r) || {}, w = whoHi(r), n = whoEn(r), hi = k === 'rep' ? 'रिप्लेसमेंट' : 'चेसिस', en = k === 'rep' ? 'replacement' : 'chassis', v = num(m[k]);
      const line = !m.n ? L(`${w} का ये हिसाब अभी मेरे पास नहीं आया है।`, `I do not have this figure for ${n} yet.`) : L(`${w} के इस महीने ${fmt(v)} टैग ${hi} के हैं, यानी ${fmt((v / m.n) * 100)} प्रतिशत।`, `${n}: ${fmt(v)} ${en} tags this month, ${fmt((v / m.n) * 100)}%.`);
      const f = findings(r).find((x) => x.id === (k === 'rep' ? 'rep' : 'chassis'));
      return withOffer(join(line, f ? L(`ये ज़्यादा है। ${f.dhi}`, `That is high. ${f.den}`) : m.n ? L('ये ठीक है, चिंता की बात नहीं।', 'That is normal.') : null), nextFor(r), { k, r, rows: chipRows(r), title: n });
    }
    function mobile(r) { setWho(r); const m = String(H.mobile(r) || ''); return withOffer(m ? L(`${nm(r)} का नंबर है ${m.split('').join(' ')}।`, `${r.name}: ${m}`) : L(`${nm(r)} का नंबर मेरे पास नहीं है बॉस।`, `No mobile number found for ${r.name}.`), nextFor(r), { k: 'mobile', r, title: r.name, tel: m }); }
    const go = (page, line, r) => turn(line, { k: page === 'profile' ? 'profile' : 'open', r, act: { kind: 'open', page, r } });
    async function remind(r) {
      S.told.add('todo'); const d = new Date(now() + 5.5 * 3600e3); d.setUTCDate(d.getUTCDate() + 1); d.setUTCHours(10, 0, 0, 0); const at = d.getTime() - 5.5 * 3600e3;
      let ok = true; try { if (H.remind) ok = await H.remind(at, `Talk to ${r.name}`); } catch { ok = false; }
      if (!ok) return withOffer(L('बॉस, रिमाइंडर सेव नहीं हो पाया। थोड़ी देर में फिर कोशिश करते हैं।', 'The reminder could not be saved. Let us try again later.'), lookOffer(), { k: 'remind', r });
      learn({ [`f:${at}`]: { name: r.name, ch: r.ch, tl: team(r) || undefined, due: at, cur: r.cur, stock: r.stock, made: now() } });
      return withOffer(L('ठीक है बॉस, कल सुबह दस बजे याद दिला दूँगी, और पूछूँगी भी कि बात हुई या नहीं।', 'Done. I will remind you tomorrow at 10, and ask how it went.'), lookOffer(), { k: 'remind', r });
    }
    /** Stock and issuance in one go. */
    function both(r) { const w = whoHi(r); setWho(r); S.told.add('stock'); S.told.add('issuance'); return withOffer(L(`${w} के पास ${fmt(r.stock)} टैग का स्टॉक है। इस महीने ${fmt(r.cur)} टैग लगे हैं, पिछले महीने ${fmt(r.last)} थे।`, `${whoEn(r)}: stock ${fmt(r.stock)}, this month ${fmt(r.cur)} tags, last month ${fmt(r.last)}.`), nextFor(r), { k: 'both', r, rows: chipRows(r), title: whoEn(r) }); }
    // ---------------------------------------------------------------- a WhatsApp text for the agent (he only prepares it)
    function message(r) {
      setWho(r); const f = findings(r), has = (id) => f.some((x) => x.id === id), z = H.status(r), hi = `Namaste ${r.name.toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase())} ji 🙏\n`;
      const body = has('out') ? `Aapka FASTag stock khatam ho gaya hai aur aapka kaam achha chal raha hai. Kis class ke kitne tag chahiye, bata dijiye, hum jaldi bhej dete hain.` : has('high') ? `Aapke paas ${fmt(r.stock)} FASTag bache hain, jaldi khatam ho jayenge. Kis class ke kitne tag chahiye, bata dijiye.`
        : has('gap') || (r.cur === 0 && r.last > 0) ? `Kuch din se aapka koi FASTag nahi laga hai. Koi dikkat ho to batayein, hum madad karenge.${r.stock > 0 ? ` Aapke paas ${fmt(r.stock)} tag abhi hain.` : ''}` : has('down') ? `Is mahine ab tak ${fmt(r.cur)} FASTag lage hain, pichhle mahine ${fmt(r.last)} the.${r.catchUp > 0 ? ` Roz ${fmt(r.catchUp)} tag lagenge to barabar aa jayenge.` : ''} Koi madad chahiye to batayein.`
        : has('rep') ? `Aapke yahan replacement ke tag zyada lag rahe hain. Kripya nayi gaadiyon par bhi dhyan dein, aur replacement ki wajah batayein.` : has('wrong') ? `Kuch tags me gaadi number galat hai. Kripya tag lagate samay number mila kar daalein.` : has('much') ? `Aapke paas ${fmt(r.stock)} FASTag rakhe hain. Inko jaldi lagaiye, koi dikkat ho to batayein.` : `Is mahine aapne ${fmt(r.cur)} FASTag lagaye, bahut badhiya! Aise hi aage badhte rahiye.`;
      const text = `${hi}${body}\n— ApnaPayment`; void z;
      return withOffer(L(`${whoHi(r)} के लिए मैसेज तैयार है बॉस। पढ़ लीजिए, ठीक लगे तो बटन दबाकर भेज दीजिए।`, `The message for ${whoEn(r)} is ready. Read it and send it with the button.`), nextFor(r), { k: 'msg', r, msg: { text, tel: String(H.mobile(r) || '') } });
    }
    // ---------------------------------------------------------------- a tag request by voice: who, which class, how many, then a clear yes
    const say2 = (I) => { const p = I.map((x) => `${x.cls.replace('VC', 'वी सी ')} के ${fmt(x.n)}`); return p.length > 1 ? `${p.slice(0, -1).join(', ')} और ${p[p.length - 1]}` : p[0]; };
    async function request(r, items) {
      setWho(r); const w = whoHi(r), n = whoEn(r);
      if (team(r)) return withOffer(L('टी एल की रिक्वेस्ट में मैपिंग वाला नाम भी चाहिए बॉस, वो फ़ॉर्म से ही बनेगी। फ़ॉर्म खोल दूँ?', 'A TL request also needs the mapping name, so it is made in the form. Shall I open it?'), { hi: '', en: '', run: () => go('tagRequest', L('खोल दिया बॉस।', 'Opened.')) }, { k: 'req', r });
      if (r.parts && r.parts.length > 1) return turn(L(`${w} की दो आई डी हैं बॉस, फ़र्स्ट फ़ॉरवर्ड वाली और जी वी वाली। किसके लिए बनाऊँ?`, `${n} has an ID in First Forward and one in GV. For which one?`), { k: 'req', r, want: { kind: 'pick', list: r.parts, topic: 'req', items }, chips: r.parts.map((y) => chip(y.ch, `${y.ch.toLowerCase()} wala`)) });
      if (!items.length) return turn(L(`${w} के लिए कितने टैग, और किस क्लास के बॉस?`, `How many tags for ${n}, and which class?`), { k: 'req', r, want: { kind: 'req', r, items } });
      if (items.some((x) => !x.cls)) return turn(L(`${fmt(items[0].n)} टैग किस क्लास के बॉस? वी सी 4, या कोई और?`, `${fmt(items[0].n)} tags of which class? VC4 or another?`), { k: 'req', r, want: { kind: 'req', r, items }, chips: ['VC4', 'VC5', 'VC6', 'VC7', 'VC12', 'VC16'].map((c) => chip(c, c.toLowerCase())) });
      const tot = items.reduce((a, x) => a + x.n, 0); if (tot > 2000) return turn(L(`${fmt(tot)} टैग बहुत ज़्यादा हैं बॉस। इतनी बड़ी रिक्वेस्ट फ़ॉर्म से ही बनाइए।`, `${fmt(tot)} tags is a lot. Please make such a large request in the form.`), { k: 'req', r });
      let a = null; try { a = H.address ? await H.address(r) : null; } catch { a = null; }
      const line = L(`सुन लीजिए बॉस। ${w}, ${r.ch === 'GV' ? 'जी वी' : 'फ़र्स्ट फ़ॉरवर्ड'}, ${say2(items)} टैग। ${a && a.address ? `पता वही, ${a.pincode ? `पिन ${String(a.pincode).split('').join(' ')}` : 'जो सेव है'}।` : 'पता सेव नहीं है, वो बाद में डालना होगा।'} रिक्वेस्ट बना दूँ?`, `${n} (${r.ch}): ${items.map((x) => `${x.cls} ${fmt(x.n)}`).join(', ')}, total ${fmt(tot)}. ${a && a.address ? `Address: ${a.address}${a.pincode ? ` - ${a.pincode}` : ''}.` : 'No saved address, it has to be added later.'} Shall I make the request?`);
      const id = `jarvis-${now()}-${Math.floor(Math.random() * 1e9)}`; let sent = false;
      return turn(line, { k: 'req', r, items, offer: { hi: '', en: '', strict: true, req: { r, items }, run: async () => {
        if (sent) return turn(L('ये रिक्वेस्ट बन चुकी है बॉस।', 'This request is already made.'), { k: 'req' }); sent = true;
        let o; try { o = await H.request({ r, items, addr: a, id }); } catch (e) { o = { ok: false, error: String((e && e.message) || e) }; }
        if (!o || !o.ok) { sent = false; return withOffer(L('बॉस, रिक्वेस्ट नहीं बन पाई। फ़ॉर्म खोल दूँ, वहाँ से बना लें?', `The request was not made${o && o.error ? `: ${o.error}` : ''}. Shall I open the form?`), { hi: '', en: '', run: () => go('tagRequest', L('खोल दिया बॉस।', 'Opened.')) }, { k: 'req' }); }
        return withOffer(L(`बन गई बॉस${o.no ? `, नंबर ${String(o.no).replace(/\D/g, '').split('').join(' ')}` : ''}। अभी अप्रूवल बाकी है।`, `Done${o.no ? `, request ${o.no}` : ''}. It is waiting for approval.`), { hi: 'अप्रूवल वाला पेज खोल दूँ?', en: 'Shall I open the approval page?', run: () => go('tagRequest', L('खोल दिया बॉस।', 'Opened.')) }, { k: 'reqDone', r }); } }, chips: [chip('Yes, make it', 'haan bana do'), chip('Change', 'badal do'), chip('No', 'nahi')] });
    }
    // ---------------------------------------------------------------- the page that is open
    function page() {
      const g = H.page ? H.page() : null; if (!g) return lookTurn(); const A = g.rows || [];
      if (!A.length) return withOffer(L(`अभी ${g.hi || g.label} वाला पेज खुला है बॉस। इस पर एजेंट की कोई लिस्ट नहीं दिख रही मुझे।`, `The ${g.label} page is open. I see no list of agents on it.`), lookOffer(), { k: 'page' });
      const zero = A.filter((r) => r.stock <= 0 && r.cur > 0), off = A.filter((r) => r.cur === 0), down = A.filter((r) => r.cur > 0 && r.growth != null && r.growth <= -20), bad = zero[0] || off.filter((r) => r.last > 0).sort((a, b) => b.last - a.last)[0] || down[0];
      const P = [zero.length && [`${fmt(zero.length)} बिना स्टॉक के काम कर रहे हैं`, `${fmt(zero.length)} work without stock`], off.length && [`${fmt(off.length)} ने इस महीने एक भी टैग नहीं लगाया`, `${fmt(off.length)} issued nothing this month`], down.length && [`${fmt(down.length)} नीचे जा रहे हैं`, `${fmt(down.length)} are going down`]].filter(Boolean);
      return withOffer(join(L(`${g.hi || g.label} पेज पर ${fmt(A.length)} एजेंट दिख रहे हैं बॉस।`, `${g.label}: ${many(A.length, 'agent', 'agents')} on the screen.`), P.length ? L(`इनमें ${P.map((x) => x[0]).join(', ')}।`, `${P.map((x) => x[1]).join(', ')}.`) : L('सब ठीक चल रहे हैं।', 'All are fine.')), bad ? { hi: `सबसे पहले ${whoHi(bad)} को देखना चाहिए। बताऊँ?`, en: `First look at ${whoEn(bad)}. Shall I tell you?`, run: () => about(bad, 'review') } : lookOffer(), { k: 'page', rows: [...zero, ...off, ...down].slice(0, 6).map((r) => ({ name: r.name, val: r.stock <= 0 && r.cur > 0 ? 'no stock' : r.cur === 0 ? 'no tag' : `${fmt(r.growth)}%` })) });
    }
    // ---------------------------------------------------------------- what was planned: "did you talk to him?"
    const dueNow = () => Object.entries(mindAll()).filter(([k, v]) => k.startsWith('f:') && !v.done && v.due <= now()).sort((a, b) => a[1].due - b[1].due)[0];
    function followUp(before) {
      const f = dueNow(); if (!f) return null; const [k, v] = f, r = v.tl ? H.team(v.name) : H.row(v.name, v.ch); if (!r) { forget([k]); return null; }
      const plus = r.cur - v.cur, w = whoHi(r), sameMonth = new Date(v.made + 5.5 * 3600e3).getUTCMonth() === new Date(now() + 5.5 * 3600e3).getUTCMonth();
      learn({ [k]: { ...v, due: now() + 20 * 3600e3 } });   // asked once; again tomorrow when there is no answer
      return turn(join(before, L(`बॉस, आपने ${w} से बात करने को कहा था। बात हो गई?`, `You wanted to talk to ${whoEn(r)}. Did you?`), sameMonth && plus > 0 ? L(`वैसे तब से उन्होंने ${fmt(plus)} टैग लगाए हैं।`, `Since then ${fmt(plus)} tags were issued.`) : null), { k: 'follow', r, want: { kind: 'follow', key: k, v, r }, chips: [chip('Yes', 'haan ho gayi'), chip('Not yet', 'abhi nahi')] });
    }
    function about(r, k) {
      if (/^(stock|issuance|review|stockSend|replacement|chassis|mobile|both)$/.test(k || '')) { S.topicK = k; S.topicAt = now(); }
      if (k === 'msg') return message(r); if (k === 'both') return both(r); if (k === 'stock') return stock(r); if (k === 'issuance') return issuance(r); if (k === 'stockSend') return sendAdvice(r); if (k === 'replacement') return detail(r, 'rep'); if (k === 'chassis') return detail(r, 'chassis');
      if (k === 'mobile') return mobile(r); if (k === 'profile') { setWho(r); return go('profile', L(`${nm(r)} का प्रोफ़ाइल खोल दिया बॉस।`, `Opened the profile of ${r.name}.`), r); }
      if (k === 'why' || k === 'growth' || k === 'review') { setWho(r); S.told.delete('review'); const all = k === 'review' && !S.told.has('issuance') && !S.told.has('stock'); if (all) { S.told.add('stock'); S.told.add('issuance'); } const t = review(r); if (all) { const x = L(`इस महीने ${fmt(r.cur)} टैग लगे हैं, पिछले महीने ${fmt(r.last)} थे, और स्टॉक ${fmt(r.stock)} है।`, `This month ${fmt(r.cur)} tags, last month ${fmt(r.last)}, stock ${fmt(r.stock)}.`); t.hi = `${x.hi} ${t.hi}`; t.en = `${x.en} ${t.en}`; } return t; }
      setWho(r); return turn(L(pick('what', [`हाँ जी, ${whoHi(r)}। इनका क्या देखना है, स्टॉक, इश्यूएंस, या पूरा हाल बता दूँ?`, `${whoHi(r)}, ठीक है। स्टॉक बताऊँ, इश्यूएंस, या सब कुछ?`]), `${whoEn(r)}: stock, issuance, or everything?`), { k: 'what', r, want: { kind: 'topic', r }, chips: [chip('Stock', 'stock'), chip('Issuance', 'issuance'), chip('Everything', 'sab kuch batao')] });
    }

    // ---------------------------------------------------------------- the site
    /** Something he sees on the site that was not said yet in this talk. */
    function look() { const x = (H.watch() || []).find((y) => !S.seen.has(y.id)); if (x) S.seen.add(x.id); return x || null; }
    function lookTurn(before) {
      const x = look(); if (!x) return turn(join(before, L(pick('none', ['बाकी साइट पर अभी सब ठीक दिख रहा है बॉस।', 'और कुछ ख़ास नहीं है बॉस, सब ठीक चल रहा है।']), 'Everything else on the site looks fine.')), { k: 'look' });
      return withOffer(join(before, L(x.hi, x.en)), x.who || x.more ? { hi: x.askHi || 'पूरा बता दूँ?', en: x.askEn || 'Shall I tell you more?', run: () => { const r = x.who && H.row(x.who); return r ? about(r, 'review') : fromSite(x.more || x.who); } } : x.page ? { hi: x.askHi || 'वो पेज खोल दूँ?', en: x.askEn || 'Shall I open that page?', run: () => go(x.page, L('खोल दिया बॉस, देख लीजिए।', 'Opened.')) } : null, { k: 'look', rows: x.rows || [] });
    }
    function lookOffer() { return { hi: !S.told.size ? pick('lk1', ['वैसे साइट पर एक बात दिख रही है मुझे, बताऊँ?', 'बॉस, साइट पर कुछ देखा है मैंने। बता दूँ?']) : pick('lk', ['बॉस, साइट पर एक बात और दिख रही है मुझे। बता दूँ?', 'इसके अलावा साइट पर कुछ और भी देखा है मैंने, बताऊँ?']), en: 'I also see something else on the site. Shall I tell you?', run: () => lookTurn() }; }
    /** An answer made by the older question engine, with a natural way on. */
    async function fromSite(q) { const it = await ask(q); return after(it, q); }
    function after(it, q) {
      if (!it) return lost(q);
      const x = turn(L(it.say || '', ''), { k: 'list', item: it }); if (it.closeVoice || /^(⏰|🤔)$/.test(it.icon || '')) return x;
      const L2 = (it.rows || []).map((r) => ({ name: String(r.name || '').replace(/^[^\p{L}\p{N}]+/u, '').replace(/^TL /, ''), ch: (/(?:^|· )(FF|GV)(?: ·|$)/.exec(r.sub || '') || [])[1] })).filter((r) => r.name && H.row(r.name, r.ch)); if (L2.length > 1) { S.list = L2; S.listAt = now(); S.pickTopic = ''; }
      const first = L2.length ? H.row(L2[0].name, L2[0].ch) : null; let o = null;
      if (it.rows && it.rows.length > 1 && first) o = { hi: `इनमें सबसे ऊपर ${whoHi(first)} हैं। इनके बारे में बताऊँ?`, en: `Shall I tell you about ${whoEn(first)}?`, run: () => about(first, 'review') };
      else if (first && !whoNow()) o = { hi: 'इनका पूरा हाल बता दूँ?', en: 'Shall I tell you everything about this agent?', run: () => about(first, 'review') };
      else if (/^(mtd|rr|exp)$/.test(it.qkey || '')) o = { hi: 'बॉस, ये भी बता दूँ कि कौन गिर रहा है?', en: 'Shall I also tell you who is going down?', run: () => fromSite('degrowth agents') };
      else if ((S.turns % 2) === 0) o = lookOffer();
      if (o) { x.offer = S.offer = o; x.hi = `${x.hi} ${o.hi}`; x.en = o.en; x.chips = [chip('Yes', 'haan'), chip('No', 'nahi')]; }
      return x;
    }
    const whose = (topic) => turn(topic === 'stock' ? L(pick('whose', ['किसका स्टॉक बॉस? पूरी साइट का, ऑफिस का, या किसी एजेंट या टी एल का?', 'स्टॉक तो बता दूँगी, पर किसका? किसी एजेंट का नाम बोलिए, या पूरी साइट का?']), 'Whose stock? The whole site, the office, or an agent or TL?') : topic === 'issuance' ? L(pick('whose2', ['किसका इश्यूएंस बॉस? पूरी साइट का या किसी एजेंट का?', 'किसका देखना है, पूरी साइट का, या कोई एजेंट या टी एल?']), 'Whose issuance? The whole site, or an agent or TL?') : L('किसके बारे में बॉस? नाम बता दीजिए।', 'About whom? Tell me the name.'),
      { k: 'whose', want: { kind: 'whose', topic }, chips: topic === 'stock' ? [chip('Whole site', 'poori site'), chip('First Forward', 'ff'), chip('GV', 'gv'), chip('Office', 'office')] : [chip('Whole site', 'poori site'), chip('First Forward', 'ff'), chip('GV', 'gv')] });
    function lost(q) {
      const r = whoNow();
      return turn(L(pick('lost', [`माफ़ कीजिए बॉस, ये मैं ठीक से नहीं समझी। ${r ? `${whoHi(r)} के बारे में पूछ रहे हैं, या कुछ और?` : 'आप किसी एजेंट की बात कर रहे हैं, या पूरी साइट की?'}`, 'एक बार फिर से बोलेंगे बॉस? नाम, स्टॉक या इश्यूएंस, जो भी जानना हो।']), r ? `Sorry, I did not get that. Is it about ${whoEn(r)}?` : 'Sorry, I did not get that. Is it about an agent or the whole site?'), { k: 'lost', want: { kind: 'whose', topic: 'review' }, chips: [chip('Whole site', 'poori site ka haal'), chip('Who needs stock', 'kisko stock bhejna hai'), chip('Top agents', 'top agents')] });
    }
    function siteStock(x) {
      if (OFFICE.test(x.t) && !/ (field|total|poora|pura) /.test(x.t)) { const o = H.office(); return o && o.length ? withOffer(L(`ऑफिस में अभी ${o.slice(0, 3).map((c) => `${c.cls.replace(/^VC\s?/i, 'वी सी ')} के ${fmt(c.n)}`).join(', ')} टैग हैं।${lowSay(o.filter((c) => c.low))}`, `Office stock: ${o.map((c) => `${c.cls} ${fmt(c.n)}${c.low ? ' (low)' : ''}`).join(', ')}.`), lookOffer(), { k: 'office', rows: o.map((c) => ({ name: c.cls, val: fmt(c.n) })) }) : turn(L('ऑफिस का स्टॉक अभी लोड नहीं हुआ बॉस। होम खोल दूँ, वहाँ दिख जाएगा?', 'The office stock is not loaded yet. Shall I open Home?'), { k: 'office', offer: { hi: '', en: '', run: () => go('home', L('होम खोल दिया।', 'Opened Home.')) }, chips: [chip('Yes', 'haan'), chip('No', 'nahi')] }); }
      return fromSite(`${GV.test(x.t) ? 'gv ' : FFO.test(x.t) ? 'ff ' : ''}total stock`);
    }
    function classStock(c) { const R = H.rows ? H.rows() : [], a = R.reduce((n, r) => n + num(r.st4), 0), all = R.reduce((n, r) => n + num(r.stock), 0), v = c === 'vc4' ? a : all - a; return withOffer(L(`पूरी साइट पर ${c === 'vc4' ? 'वी सी 4' : 'कमर्शियल'} के ${fmt(v)} टैग एजेंट्स के पास हैं।`, `All agents together have ${fmt(v)} ${c === 'vc4' ? 'VC4/VC20' : 'commercial'} tags.`), lookOffer(), { k: 'site', title: 'stock' }); }
    const siteTopic = (k, x) => { S.whoAt = Math.min(S.whoAt, now() - 4 * 60e3); return siteAbout(k, x); };   // the talk is about the site now; "his stock" still works
    const lowSay = (low) => { const n = low.map((c) => c.cls.replace(/^VC\s?/i, 'वी सी ')); return !n.length ? '' : n.length > 3 ? ` ${fmt(n.length)} क्लास का स्टॉक लिमिट से कम है, मँगवा लेना चाहिए।` : ` ${n.length > 1 ? `${n.slice(0, -1).join(', ')} और ${n[n.length - 1]}` : n[0]} का स्टॉक कम है, मँगवा लेना चाहिए।`; };
    const siteAbout = (k, x) => (k === 'stock' ? siteStock(x) : k === 'stockSend' ? fromSite(`${GV.test(x.t) ? 'gv ' : FFO.test(x.t) ? 'ff ' : ''}kisko stock bhejna hai`) : fromSite(`${GV.test(x.t) ? 'gv ' : FFO.test(x.t) ? 'ff ' : ''}total`));

    // ---------------------------------------------------------------- small talk
    const part = () => { const h = new Date(now() + 5.5 * 3600e3).getUTCHours(); return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'noon' : h < 21 ? 'evening' : 'night'; };
    const HAIL = { morning: L('गुड मॉर्निंग बॉस!', 'Good morning, Boss!'), noon: L('नमस्ते बॉस!', 'Hello, Boss!'), evening: L('गुड ईवनिंग बॉस!', 'Good evening, Boss!'), night: L('जी बॉस, इतनी रात को भी काम!', 'Yes Boss, still working this late!') };
    function chat(x) {
      const t = x.t, is = (re) => re.test(t);
      const oa = / (how are you|how r u|how are u|how you doing) /.test(x.raw);
      if (is(/ (kya kar rahe|kya chal rahe|kya ho rahe|what are you doing|what s up|whats up|kya scene) /)) return lookTurn(L(pick('doing', ['बस बॉस, साइट पर नज़र रखे बैठी थी।', 'कुछ ख़ास नहीं बॉस, आपके एजेंट्स का काम देख रही थी।', 'आपकी साइट ही देख रही थी बॉस।']), 'Just watching the site, Boss.'));
      if (is(/ (jok|joke) /)) x = { ...x, t: ' joke ' }; if (oa || is(/ (kaise ho|kaisi ho|kaise hain aap|how are you|kya haal|theek ho|haan ho) /) && !find(x.raw)) return withOffer(L(pick('how', ['मैं बढ़िया हूँ बॉस, आप सुनाइए!', 'एकदम ठीक बॉस। आप कैसे हैं?', 'मस्त हूँ बॉस, आपकी आवाज़ सुनकर और अच्छा लगा।']), 'I am fine, Boss. How are you?'), S.turns < 3 ? lookOffer() : null);
      if (is(/ (main (bhi )?(theek|haan|accha|badhiya|mast)|badhiya|mast|i am fine|sab badhiya|sab haan) /) && x.w.length <= 6 && !/ site /.test(t)) return withOffer(L(pick('fine', ['ये सुनकर अच्छा लगा बॉस।', 'बहुत बढ़िया!']), 'Good to hear, Boss.'), lookOffer());
      if (is(/ (thak|thaka|thak gaya|tired|bore|boring|tension|pareshan|mood kharab) /)) return withOffer(L(pick('tired', ['समझ सकती हूँ बॉस, काम भी तो बहुत है। थोड़ा पानी पी लीजिए, तब तक मैं साइट देखती हूँ।', 'आराम से बॉस, एक-एक करके निपटा लेंगे।']), 'I understand, Boss. Take a short break, I will keep an eye on the site.'), { hi: 'सबसे ज़रूरी काम पहले बता दूँ?', en: 'Shall I tell you the most urgent thing first?', run: () => lookTurn() });
      if (is(/ (thank|thanks|shukriya|dhanyawad|dhanyavad|shukriyaa) /)) return withOffer(L(pick('thx', ['अरे बॉस, इसमें थैंक यू कैसा!', 'कोई बात नहीं बॉस, यही तो मेरा काम है।']), 'You are welcome, Boss.'), S.who && S.told.size < 3 ? nextFor(S.who) : null);
      if (is(/ (shabash|shabaash|great|good job|well done|wah|waah|bahut badhiya|kya baat|smart|love you) /)) return turn(L(pick('praise', ['शुक्रिया बॉस, आपसे सुनकर अच्छा लगा।', 'थैंक यू बॉस! आगे क्या देखना है?']), 'Thank you, Boss!'), {});
      if (is(/ (galat|wrong|jhooth|jhuth|sahi nahi|bakwas|bekar) /) && !/ (wrong vrn|galat vrn|galat gadi|galat mobile) /.test(t) && x.w.length <= 7) return turn(L('सॉरी बॉस। बताइए क्या गलत लगा, मैं दोबारा देखती हूँ। वैसे मैं वही नंबर बोलती हूँ जो शीट से आता है।', 'Sorry, Boss. Tell me what looks wrong and I will check again. I read the figures from your sheets.'), {});
      if (is(/ (kaun ho|kon ho|who are you|tumhara naam|aapka naam|naam kya|insaan ho|human ho|robot ho|ai ho) /) || / (kaun|kon) (ho|hai) (tum|aap|tu) /.test(t)) return withOffer(L('मैं जार्विस हूँ बॉस, आपकी साइट का असिस्टेंट। इंसान नहीं हूँ, पर बात इंसानों की तरह कर लेती हूँ।', 'I am JARVIS, your site\'s assistant. Not a human, but I like to talk like one.'), lookOffer());
      if (is(/ (kya kya kar|kya kar sakt|kya aata|help|madad|what can you do) /)) return turn(L('बॉस, किसी भी एजेंट या टी एल का नाम बोलिए, मैं स्टॉक, इश्यूएंस, कमी और सुधार सब बता दूँगी। किसको स्टॉक भेजना है, कौन बंद पड़ा है, कल कितने टैग हुए, ये भी पूछ सकते हैं। पेज खोलना और याद दिलाना भी कर देती हूँ।', 'Say the name of any agent or TL and I tell you stock, issuance, what is wrong and what to do. Ask who needs stock, who stopped, how many tags yesterday. I also open pages and set reminders.'), { chips: [chip('Who needs stock', 'kisko stock bhejna hai'), chip('Who stopped', 'inactive agents'), chip('Yesterday', 'kal kitne tag hue')] });
      if (is(/ (joke|chutkula|hasao|mazak|majak) /)) return withOffer(L(pick('joke', ['एक एजेंट बोला, स्टॉक ख़त्म हो गया। मैंने पूछा, टैग लगाए कितने? बोला, लगाऊँगा, पहले स्टॉक तो भेजो!', 'टोल प्लाज़ा पर गाड़ी बोली, रुकूँ क्या? फ़ास्टैग बोला, बैलेंस है तो निकल ले!', 'मैंने आज एक्सेल से पूछा, कैसे हो? बोला, हैश वैल्यू!']), 'Here is one for you, Boss. 😄'), { hi: 'अब थोड़ा काम की बात करें?', en: 'Back to work?', run: () => lookTurn() });
      if (is(/ (time kya|kitna baje|kya time|what time|samay kya|time kitna) /)) { const d = new Date(now() + 5.5 * 3600e3), h = d.getUTCHours(), m = d.getUTCMinutes(), h12 = h % 12 || 12; return turn(L(m ? `${h12} बजकर ${m} मिनट हुए हैं बॉस।` : `ठीक ${h12} बजे हैं बॉस।`, `It is ${h12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}.`), {}); }
      if (is(/ (khana|lunch|dinner|chai|coffee) /) && x.w.length <= 7) return turn(L('मेरा तो डेटा ही खाना है बॉस! आपने खाया या नहीं? काम के चक्कर में भूल मत जाइएगा।', 'I live on data, Boss! Have you eaten? Do not forget it over work.'), {});
      if (is(/ (aur batao|aur sunao|kuch aur|aur kya|kya khabar|naya kya|kuch naya|koi khabar|kuch khaas|kuch khas|kya dikh rahe|site par kya|site kaisi|poori site ka haal|site ka haal|anything else|what else|what s new) /) || (x.w.length <= 2 && is(/ (aur|next|more) /))) return lookTurn();
      if (is(/ (phir se|fir se|dobara|repeat|kya kaha|kya bola|sunai nahi|once more|say again|samajh nahi aaya|samjha nahi|samajh me nahi) /) && (S.data || S.last)) { const l = S.data && now() - S.dataAt < 5 * 60e3 ? S.data : S.last; return Object.assign({}, l, { k: 'chat', again: 1, hi: `${pick('rep', ['जी बॉस, फिर से बता रही हूँ।', 'ज़रूर बॉस।'])} ${l.hi}` }); }
      if (x.w.length <= 4 && (is(/ (hi|hii|good|namaste|namaskar|good morning|good evening|good afternoon|ram ram|suno|sun|salaam|suprabhat) /) || (!x.w.length && x.raw.trim()))) return turn(join(HAIL[part()], L(pick('hi', ['बताइए, क्या देखना है?', 'हुकुम कीजिए।', 'कहिए, क्या चल रहा है?']), 'What would you like to see?')), {});
      return null;
    }

    // ---------------------------------------------------------------- one turn
    const known = (e) => (e && e.tl ? H.team(e.tl.name) : e && e.agents && e.agents.length === 1 ? e.agents[0] : null);
    function which(e, topic, items) {
      const A = e.agents.slice(0, 4), many4 = e.agents.length; S.list = e.agents.slice(0, 9).map((r) => ({ name: r.name, row: r })); S.listAt = now(); S.pickTopic = topic === 'req' ? '' : topic;
      return turn(L(`इस नाम के ${many4 > 4 ? 'कई' : fmt(many4)} लोग हैं बॉस। ${A.map((r) => `${nm(r)}${r.tl && !r.direct ? `, ${H.nm(r.tl)} की टीम वाले` : ''}`).join('; ')}। कौन वाले?`, `${many4} people match: ${A.map((r) => `${r.name} (${r.ch}${r.tl && !r.direct ? `, ${r.tl}` : ', direct'})`).join('; ')}. Which one?`), { k: 'pick', want: { kind: 'pick', list: A, topic, items }, rows: A.map((r) => ({ name: `${r.name} · ${r.ch}${r.tl && !r.direct ? ` · ${r.tl}` : ''}`, val: fmt(topic === 'stock' ? r.stock : r.cur) })), chips: A.map((r, i) => chip(`${i + 1}. ${r.name}${A.filter((y) => y.name === r.name).length > 1 ? ` (${r.ch})` : ''}`, `number ${i + 1}`)) });
    }
    const classOf = (t) => (/ (vc ?4|vc ?20|car|jeep|chota|chhota|vi si 4|v c 4) /.test(t) ? 'vc4' : / (commercial|vc ?5|vc ?6|vc ?7|vc ?12|vc ?16|truck|bada|bus|bada wala) /.test(t) ? 'com' : '');
    // ---------------------------------------------------------------- learning
    //  n:<other name> → person · s:<sentence> → what it means · m:<sentence> not understood · f:<time> follow-up · d:<day> count · l:<time> the talk
    const mindAll = () => (H.mind && H.mind()) || {};
    const learn = (set) => { try { if (H.learn) H.learn(set, []); } catch { /* kept for this talk only */ } };
    const forget = (del) => { try { if (H.learn) H.learn({}, del); } catch { /* next time */ } };
    const plainKey = (x) => x.w.filter((y) => !/^(haan|batao|zara|abhi|ek|baar)$/.test(y)).join(' ').slice(0, 130);
    /** Other names that were taught: "raju ka stock" → "rajendra kumawat ka stock" */
    function realNames(raw) {
      let t = raw, hit = null; const M = mindAll();
      for (const k of Object.keys(M)) if (k.startsWith('n:') && t.includes(` ${k.slice(2)} `)) { const v = M[k]; if (t.includes(` ${String(v.name).toLowerCase()} `)) continue; t = t.replace(` ${k.slice(2)} `, ` ${String(v.name).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `); hit = v; }
      return { t, hit };
    }
    const find = (raw) => { const n = realNames(raw), e = H.find(n.t); if (e && n.hit && e.agents && e.agents.length > 1) { const L1 = e.agents.filter((r) => r.name === n.hit.name && (!n.hit.ch || r.ch === n.hit.ch)); if (L1.length === 1) return { agents: L1 }; } return e; };
    /** "Raju matlab Rajendra Kumawat", "jab main X bolun to Y samajhna", "Raju ko bhool jao" */
    function teach(x) {
      const r0 = x.raw.replace(/ (jarvis|boss|yaad rakho|yaad rakhna|yaad rakh lo|suno|dekho|remember) /g, ' ').replace(/ (?:jab |agar |jab bhi )?(?:main |mai |mein )?(?=.* (?:bolun|bolu|kahun|kahu|bolunga) )/, ' ');
      const mean = / (?:mera|mere kehne ka|kehne ka|mera kehne ka) matlab (?:hai |tha |ye hai |ye tha )?(.{3,80}?) (?:hai |tha |se tha )?$/.exec(`${r0} `.replace(/\s+/g, ' ')); if (mean) return { again: mean[1].trim() };
      const m = / (.{2,60}?) (?:ka matlab|matlab|yaani|yani|means|bolun to|bolu to|bolun matlab|kahun to|kahu to|ko main bolta hoon) (?:hai |hota hai |hoga |to |ki |samajh\w* |samjho )?(.{3,80}?) (?:hai |hota hai |samajh\w* (?:lena |jana )?|samjho )?$/.exec(`${r0} `.replace(/\s+/g, ' '));
      const del = / (.{2,40}?) (?:ko |wala )?(?:bhool jao|bhul jao|forget karo|forget) /.exec(r0);
      if (del) { const k = [`n:${del[1].trim()}`, `s:${plainKey(words(del[1]))}`].filter((y) => mindAll()[y]); if (!k.length) return null; forget(k); return turn(L('ठीक है बॉस, भूल गई।', 'Okay, forgotten.'), { k: 'forget' }); }
      if (!m) return null; const a = m[1].trim(), b = m[2].trim(); if (/^(iska|uska|is|us|ye|yeh|kya|kis|isse|usse)$/.test(a) || / (kya|kaun) /.test(` ${b} `)) return null;
      const r = known(find(` ${b} `)), kb = topicOf(words(b).t), ka = topicOf(words(a).t);
      if (r && !kb && !ka) { learn({ [`n:${a}`]: { name: r.name, ch: r.ch, tl: team(r) || undefined, by: 'taught' } }); return withOffer(L(`समझ गई बॉस। अब से ${a} मतलब ${whoHi(r)}।`, `Got it. From now on "${a}" means ${whoEn(r)}.`), { hi: 'इनका हाल अभी बता दूँ?', en: 'Shall I tell you about them now?', run: () => about(r, 'review') }, { k: 'learned', r }); }
      const sa = plainKey(words(a)); if (sa.split(' ').length < 1 || !sa) return null;
      learn({ [`s:${sa}`]: { q: b, by: 'taught', n: 0 } }); forget([`m:${sa}`]);
      return turn(L('समझ गई बॉस, याद रखूँगी।', `Got it. "${a}" now means "${b}".`), { k: 'learned' });
    }
    const WRONG = / (galat|wrong|ye nahi|yeh nahi|maine ye nahi|ye nahi poocha|ye nahi pucha|kuch aur poocha|kuch aur pucha|samjhi nahi|samjhe nahi|samjha nahi|not that|matlab wo nahi) /;
    function note(q, x) { const k = `m:${plainKey(x)}`, o = mindAll()[k]; if (k.length > 5) learn({ [k]: { q: String(q).slice(0, 160), n: num(o && o.n) + 1 } }); }

    // ---------------------------------------------------------------- one sentence of the user
    /** Rules first (at once, exact), then what was learned, then the AI brain, then an honest "I did not get that". */
    async function hear(q) {
      S.turns += 1; S.idle = 0; if (!S.started) S.started = now();
      const x = words(q), before = S.last, want = S.want, offer = S.offer; let a = null, by = '';
      const learned = !want && mindAll()[`s:${plainKey(x)}`];
      if (WRONG.test(x.raw) && S.learned && x.w.length <= 9) { forget([`s:${S.learned}`]); note(S.lastQ, words(S.lastQ)); S.learned = null; }
      if (learned && learned.q && learned.q !== q) { a = await core(learned.q, words(learned.q)); if (a.k === 'lost') a = null; else { by = 'learned'; S.learned = plainKey(x); if (!(learned.n > 50)) learn({ [`s:${plainKey(x)}`]: { ...learned, n: num(learned.n) + 1 } }); } S.want = a ? S.want : want; S.offer = a ? S.offer : offer; }
      if (!a) { S.learned = null; a = await core(q, x); }
      if (a.k === 'lost') { const b = await think(q, x, before); if (b) { a = b; by = 'brain'; } }
      if (a.k === 'lost') { const b = perhaps(q, x); if (b) { note(q, x); a = b; by = 'asked'; } }
      if (a.k === 'lost') { note(q, x); S.miss = { k: plainKey(x), at: now(), w: x.w }; }
      else if (S.miss && !by && now() - S.miss.at < 100e3 && /^(stock|issuance|review|both|send|rep|chassis|mobile|profile|msg|list|office|open|page)$/.test(a.k) && S.miss.w[0] !== 'nahi' && !/^(nahi|ye|wo|mera|matlab)$/.test(x.w[0]) && S.miss.w.some((y) => y.length > 3 && x.w.includes(y) && !/^(nahi|kitna|batao|wala|wale|kaun|hain|agent|agents|mahine|chahiye|karo|raha|rahe)$/.test(y)) && S.miss.k !== plainKey(x)) {   // he said it again in other words → next time the first words are enough
        if (S.miss.k.split(' ').length >= 2) { learn({ [`s:${S.miss.k}`]: { q: String(q).slice(0, 160), by: 'rephrase', n: 0 } }); forget([`m:${S.miss.k}`]); } S.miss = null;
      } else if (S.miss && now() - S.miss.at > 100e3) S.miss = null;
      if (!/^(chat|no|ack|bye|lost|greet|near|talk|learned|forget|noname|whose)$/.test(a.k)) { S.data = a; S.dataAt = now(); }
      S.lastQ = q; S.log.push([now(), String(q).slice(0, 200), String(a.hi || '').slice(0, 260), a.k + (by ? `/${by}` : '')]); if (S.log.length > 60) S.log.shift();
      return a;
    }
    const ASKED = { 'kisko stock bhejna hai': 'किसको स्टॉक भेजना है', 'zero stock priority kaun': 'किसका स्टॉक ज़ीरो है', 'dead stock': 'किसका स्टॉक बेकार पड़ा है', 'sabse zyada stock kiske paas hai': 'सबसे ज़्यादा स्टॉक किसके पास है', 'total stock': 'पूरी साइट का स्टॉक', total: 'इस महीने का टोटल', 'kal kitne tag hue': 'कल कितने टैग हुए', 'aaj kitne tag hue': 'आज कितने टैग हुए', 'pichle 7 din ka total': 'पिछले सात दिन का टोटल', 'pichle mahine ka total': 'पिछले महीने का टोटल', 'pichle mahine se aage ya peeche': 'पिछले महीने से आगे हैं या पीछे', 'run rate': 'रोज़ का औसत', 'month end andaza': 'महीने के अंत तक का अंदाज़ा', 'top agents': 'सबसे अच्छा कौन कर रहा है', 'top tl': 'सबसे अच्छी टीम कौन सी है', 'degrowth agents': 'कौन नीचे जा रहा है', 'high growth agents': 'कौन ऊपर जा रहा है', 'inactive agents': 'कौन काम नहीं कर रहा', 'replacement kiske zyada': 'रिप्लेसमेंट किसके ज़्यादा हैं', '#office': 'ऑफिस का स्टॉक', '#req': 'पेंडिंग रिक्वेस्ट', '#look': 'साइट पर क्या चल रहा है', 'briefing do': 'पूरी ब्रीफिंग' };
    /** Half understood: like a person he asks "do you mean …?" and remembers the answer. */
    function perhaps(q, x) {
      if (whoNow() && x.w.length <= 3) return null; const g = siteGuess(x.t.trim()); if (!g || g.score < 0.24 || g.label[0] !== 's') return null; const c = g.label.slice(2), hi = ASKED[c]; if (!hi) return null;
      return turn(L(`आप ये पूछ रहे हैं बॉस, ${hi}?`, `Do you mean: ${EN[c] || c}?`), { k: 'near', offer: { hi: '', en: '', run: () => { learn({ [`s:${plainKey(x)}`]: { q: c, by: 'heard', n: 0 } }); forget([`m:${plainKey(x)}`]); return siteAnswer(c, x); } }, chips: [chip('Yes', 'haan'), chip('No', 'nahi')] });
    }
    const EN = { 'kisko stock bhejna hai': 'who needs stock', 'zero stock priority kaun': 'who has no stock', 'dead stock': 'whose stock lies unused', 'sabse zyada stock kiske paas hai': 'who has the most stock', 'total stock': 'stock of the whole site', total: 'total of this month', 'kal kitne tag hue': 'tags of yesterday', 'aaj kitne tag hue': 'tags of today', 'pichle 7 din ka total': 'last 7 days', 'pichle mahine ka total': 'last month', 'pichle mahine se aage ya peeche': 'ahead of last month or behind', 'run rate': 'daily average', 'month end andaza': 'month-end estimate', 'top agents': 'who works best', 'top tl': 'which team is best', 'degrowth agents': 'who is going down', 'high growth agents': 'who is going up', 'inactive agents': 'who does not work', 'replacement kiske zyada': 'who has the most replacements', '#office': 'office stock', '#req': 'waiting requests', '#look': 'what is going on', 'briefing do': 'the full briefing' };
    async function think(q, x, before) {
      if (!H.think || x.w.length < 1 || x.raw.trim().length < 4) return null;
      const near = H.similar ? H.similar(x.raw) : null;
      if (near) { const t = topicOf(x.t); return turn(L(`क्या आप ${whoHi(near.r)} की बात कर रहे हैं बॉस?`, `Do you mean ${whoEn(near.r)}?`), { k: 'near', r: near.r, offer: { hi: '', en: '', run: () => { learn({ [`n:${near.said}`]: { name: near.r.name, ch: near.r.ch, tl: team(near.r) || undefined, by: 'heard' } }); return about(near.r, t || ''); } }, chips: [chip('Yes', 'haan'), chip('No', 'nahi')] }); }
      const hist = S.log.slice(-3).flatMap((l) => [{ me: true, t: l[1] }, { me: false, t: l[2] }]), r = whoNow(); let o = null; const facts = H.facts ? H.facts(r) : '';
      try { o = await H.think({ text: q, who: r ? r.name : '', facts, talk: hist }); } catch { o = null; } if (!o) return null;
      if (o.kind === 'ask' && o.q) { const y = await core(o.q, words(o.q)); if (y.k === 'lost') return null; S.learned = plainKey(x); if (x.w.length >= 2 && !y.r) { learn({ [`s:${S.learned}`]: { q: o.q, by: 'brain', n: 0 } }); } return y; }
      if (o.kind === 'chat' && o.hi) { const known1 = new Set((`${facts} ${q}`.replace(/(\d),(?=\d)/g, '$1').match(/\d+/g) || [])); if ((`${o.hi} ${o.en}`.replace(/(\d),(?=\d)/g, '$1').match(/\d+/g) || []).some((n) => !known1.has(n))) return null;   // a figure that is not in the data is never said
        return turn(L(o.hi, o.en), { k: 'talk' }); }
      return null;
    }
    // small talk by meaning; every answer honest about being a program
    const CHAT = {
      how: ['मैं बढ़िया हूँ बॉस, आप सुनाइए!|I am fine, Boss. How are you?', 'एकदम ठीक बॉस। आपका दिन कैसा जा रहा है?|All good, Boss. How is your day?'], fine: ['ये सुनकर अच्छा लगा बॉस।|Good to hear, Boss.'],
      tired: ['समझ सकती हूँ बॉस, काम भी तो बहुत है। थोड़ा पानी पी लीजिए, तब तक मैं साइट देखती हूँ।|I understand, Boss. Take a short break, I will watch the site.', 'दो मिनट आँखें बंद कर लीजिए बॉस, कहीं नहीं भाग रहा काम।|Close your eyes for two minutes, Boss. The work can wait.'],
      angry: ['गुस्सा होना ठीक है बॉस, इतना कुछ सँभालते हैं आप। बताइए किसकी वजह से है, मैं उसका पूरा हिसाब निकाल देती हूँ।|That is okay, Boss, you carry a lot. Tell me who it is about and I will get all the facts.'],
      talk: ['ज़रूर बॉस, मैं तो यहीं हूँ। एक बात बोलूँ? आप रोज़ इतने लोगों का काम सँभालते हैं, ये छोटी बात नहीं है। आज का दिन कैसा रहा?|Of course, Boss. Handling so many people every day is no small thing. How was your day?', 'बोलिए बॉस, आराम से सुन रही हूँ। काम की बात करें या यूँ ही?|Tell me, Boss, I am listening. Work, or just a chat?'],
      who: ['मैं जार्विस हूँ बॉस, आपकी साइट की असिस्टेंट।|I am JARVIS, the assistant of your site.'], human: ['नहीं बॉस, इंसान नहीं हूँ, एक प्रोग्राम हूँ। पर बात इंसानों की तरह करने की पूरी कोशिश करती हूँ।|No, Boss, I am a program. But I try to talk like a person.'],
      made: ['आपकी साइट के साथ ही बनी हूँ बॉस, आपने ही बनवाया है मुझे।|I was made with your site, Boss. You had me built.'], age: ['मेरी उम्र नहीं होती बॉस, पर हर दिन आपसे कुछ नया सीखती हूँ।|I have no age, Boss, but I learn from you every day.'], gender: ['आवाज़ लड़की की है बॉस, पर हूँ मैं एक प्रोग्राम।|The voice is a woman\'s, but I am a program.'],
      sleep: ['बिल्कुल यहीं हूँ बॉस, सुन रही हूँ। मैं सोती नहीं।|I am right here, Boss, listening. I do not sleep.'], friend: ['बिल्कुल बॉस, काम में हमेशा साथ हूँ आपके।|Of course, Boss. I am always with you at work.'], love: ['आप भी ना बॉस! मैं तो प्रोग्राम हूँ, पर तारीफ़ के लिए शुक्रिया।|You are kind, Boss! I am only a program, but thank you.'],
      song: ['गाना गाऊँगी तो आप साइट ही बंद कर देंगे बॉस! इसमें मैं कच्ची हूँ।|If I sing, you will close the site, Boss! That is not my strength.'], poem: ['शायरी तो नहीं आती बॉस, पर इतना कह सकती हूँ, मेहनत करने वालों की गाड़ी कहीं नहीं रुकती, फ़ास्टैग जो लगा है!|No poetry, Boss, but this much: those who work hard never stop at the plaza, they have a FASTag!'],
      night: ['गुड नाइट बॉस, आराम कीजिए। सुबह सब हिसाब तैयार मिलेगा।|Good night, Boss. Rest well, the figures will be ready in the morning.'], newyear: ['आपको भी नया साल मुबारक हो बॉस! इस साल और ज़्यादा टैग लगें।|Happy New Year to you too, Boss!'], festival: ['आपको भी बहुत-बहुत शुभकामनाएँ बॉस!|Best wishes to you too, Boss!'], birthday: ['अरे वाह, जन्मदिन मुबारक हो बॉस! आज तो मिठाई बनती है।|Happy birthday, Boss!'],
      place: ['ठीक है बॉस, ध्यान रखिए अपना। जब फ़ुर्सत हो तब देख लेंगे।|All right, Boss, take care. We will look at it when you are free.'], weather: ['मौसम का तो मुझे पता नहीं बॉस, मैं बस आपकी साइट देखती हूँ।|I do not know the weather, Boss. I only see your site.'], food: ['मेरा तो डेटा ही खाना है बॉस! आपने खाया या नहीं?|I live on data, Boss! Have you eaten?'],
      thanks: ['अरे बॉस, इसमें थैंक यू कैसा!|You are welcome, Boss.', 'कोई बात नहीं बॉस, यही तो मेरा काम है।|Any time, Boss.'], praise: ['शुक्रिया बॉस, आपसे सुनकर अच्छा लगा।|Thank you, Boss!'], sorry: ['कोई बात नहीं बॉस, चलता है।|No problem at all, Boss.'], news: ['ये मुझे नहीं पता बॉस, मैं इंटरनेट नहीं देखती, सिर्फ़ आपकी साइट का डेटा जानती हूँ।|I do not know that, Boss. I only know the data of your site.'],
      later: ['ठीक है बॉस, आप कर लीजिए। मैं यहीं हूँ।|All right, Boss. I am here.'], hello: ['जी बॉस, बोलिए। क्या देखना है?|Yes, Boss. What shall we look at?']
    };
    function small(id) {
      const T1 = { joke: ' joke ', wrong: ' galat ', help: ' help ', time: ' kya time ' }[id]; if (T1) { const a = chat({ t: T1, w: ['x', 'y'], raw: T1 }); if (a) { if (a.k === 'say') a.k = 'chat'; return a; } }
      if (id === 'day') { const d = new Date(now() + 5.5 * 3600e3), D = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'][d.getUTCDay()], M = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'][d.getUTCMonth()]; return turn(L(`आज ${D} है बॉस, ${d.getUTCDate()} ${M}।${d.getUTCDay() === 0 ? ' आज तो आराम का दिन है, फिर भी काम!' : ''}`, `Today is ${d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}.`), { k: 'chat' }); }
      const a = CHAT[id]; if (!a) return null; const [hi, en] = pick(`c-${id}`, a).split('|');
      return withOffer(L(hi, en), /^(fine|human|who|sleep|weather|news|food|praise)$/.test(id) && S.turns > 1 ? lookOffer() : null, { k: 'chat' });
    }
    /** The sentence without the name: "vikas mishra ka stock" → "qqq ka stock" */
    const masked = (x, r) => { const own = new Set(words(`${r.name} ${r.tl || ''}`).raw.trim().split(' ')); let put = false; return x.t.trim().split(' ').map((w) => (own.has(w) || (H.isName && H.isName(w, r)) ? (put ? '' : (put = true, 'qqq')) : w)).filter(Boolean).join(' '); };
    /** "the first one", "the second one's stock": from the list that was shown last */
    function nth(x) { const m = / (pehla|pehle|pahla|pahle|first|upar|doosra|doosre|dusra|dusre|second|teesra|teesre|tisra|third|chautha|chauthe|number (\d)) (wala|wale|wali|waale|one|vala|ka|ki|ke|agent)? ?/.exec(x.t); if (!m || !(S.list || []).length || now() - S.listAt > 4 * 60e3 || (!m[3] && x.w.length > 2)) return null; const i = m[2] ? Number(m[2]) - 1 : /^(p|f|u)/.test(m[1]) ? 0 : /^(d|s)/.test(m[1]) ? 1 : /^t/.test(m[1]) ? 2 : 3; const y = S.list[i]; return y ? y.row || H.row(y.name, y.ch) : null; }
    /** Many ways to ask, one question. '' = no rule. */
    const learnedMore = () => { const o = {}; for (const [k, v] of Object.entries(mindAll())) if (k.startsWith('s:') && v.q && k.split(' ').length > 1) o[k.slice(2)] = v.q; return o; };
    const siteGuess = (t) => guess(t, 'sc', learnedMore());
    function canon(x) {
      const t = x.t, is = (re) => re.test(t), ch = GV.test(t) ? 'gv ' : FFO.test(t) ? 'ff ' : '', tl = is(/ (tl|tls|team|teams) /), who = is(/ (kaun|kisne|kiska|kiski|kiske|kisko|kis|kin|sabse|agents?|list|who|which|kitna agents?) /);
      if (OFFICE.test(t) && !is(/ (field|total|poora|pura|kaam|kholo) /) && is(/ (stock|tags?|vc\d+|kitna) /)) return '#office'; if (is(/ (kyc|toll) /)) return '';
      const K = / (kholo|khol do|khol|open|chalo|le chalo|jao|dikhao) /;
      if (is(/ (vaapas|wapas) /) && is(/ page /)) return '';
      if (is(/ (remind\w*|yaad) /) && is(/ (dikhao|list|kya kya|kitna|mere|show|bacha) /) && !is(/ (dilana|dila|baje|minute|ghante|tomorrow|kal) /)) return '@rems';
      if (is(/ (yaad|remind) /) && !is(/ (rakho|rakhna) /)) return '';
      if (is(/ (pending|approval|apruv\w*) /) || (is(/ request /) && is(/ (kitna|list|baki|ruki) /))) return '#req';
      if (is(/ (mausam|barish|garmi|weather) /)) return '#weather'; if (is(/ (so gaye|so gayi|sun rahe|sun rahi|jaag|zinda|are you there|kahan ho) /)) return '#awake';
      const pg = [[/ (dispatch) /, 'dispatchPlan'], [/ (setting|settings|seting|setings) /, 'settings'], [/ request /, 'tagRequest'], [/ (master|search) /, 'masterSearch'], [/ toll /, 'tollDebit'], [/ home /, 'home'], [/ performance /, 'performance'], [/ stock /, 'stock']].find(([re]) => is(re));
      if (pg && is(K) && (is(/ (page|planner|wala|tab|par|section) /) || is(/ (kholo|khol|open) /))) return `>${pg[1]}`;
      if (is(/ (briefing|summary|overview|report) /) && !is(/ (excel|download|toll) /) || is(/ (sab batao|sab kuch batao) /)) return `${ch}briefing do`;
      if (is(/ (alert|alerts|zaruri|jaruri|urgent|naya kya|kuch naya|dhyan|gadbad|problem|dikkat|pareshani) /) || is(/ (kya karna chahiye|kya kaam hai|kya karu|kya karun|what should i do) /) || is(/ (sab (haan|theek)|all good|all ok) .*(site|na|hai) /)) return '#look';
      if (is(/ (target) /)) return '';
      const cnt = is(/ (tags?|total|kitna|issuance|kaam|hisab|score|count|lage|laga|hua|hue) /); if (cnt && is(/ (kal|yesterday) /)) return `${ch}kal kitne tag hue`; if (cnt && is(/ (aaj|today) /) && !is(/ (kis|kya karna|dimaag|mood|bahut|yaar|plan) /) && !is(/ (kisko|dispatch|stock|bhej\w*|kaun|top) /)) return `${ch}aaj kitne tag hue`;
      const nd = / (?:pichle|pichla|last|past) (\w+) (?:din|days|day) /.exec(figures(t)); if (nd && Number(nd[1])) return `${ch}pichle ${nd[1]} din ka total`;
      if (is(/ (hafte|hafta|week|saptah) /)) return `${ch}pichle 7 din ka total`; if (is(/ (din wise|day wise|daily graph|roz ka graph|graph|trend|chart) /)) return `${ch}din wise graph`;
      if (is(/ (tarikh|tareekh|taarikh|tarik) /)) return '';
      if (is(/ (andaz\w*|andaj\w*|expected|estimate|forecast|projection) /) || is(/ (month end|end tak|ant tak|khatam hone tak|hone wala|ho jayenge|ho jayega) /) && !is(/ stock /)) return `${ch}month end andaza`;
      if (is(/ (run rate|runrate|speed|raftar|raftaar) /) || (is(/ (roz|daily|per day|har din) /) && is(/ (average|ausat|avg|kitna|lag) /))) return `${ch}run rate`;
      if (is(/ (replacement|chassis|wrong|galat number) /)) { const k = is(/ replacement /) ? 'replacement' : is(/ chassis /) ? 'chassis' : 'wrong vrn'; return who || k === 'wrong vrn' ? `${k} kiske zyada` : `#${k}`; }
      if (is(/ stock /) || is(/ (dispatch|bhejna|bheju|bhejo|priority) /)) {
        if (is(/ high priority /)) return `${ch}high priority kaun hai`; if (is(/ medium priority /)) return `${ch}medium priority kaun hai`; if (is(/ (dead|pada|lying|unused|bekar) /)) return `${ch}dead stock`;
        if (is(/ (zero|bina|without|nahi|0) /) && !is(/ office /)) return `${ch}zero stock priority kaun`; if (is(/ (sabse zyada|highest|most) /)) return `${ch}sabse zyada stock kiske paas hai`;
        if (is(/ (total|kul|kitna) /) && is(/ (dispatch|bhejna) /) && !is(/ (kisko|kis|kin|kaun) /)) return `${ch}total dispatch kitna`;
        if (is(/ (kisko|kis|kin|kaun|kiska|kiske|who|needs|list|khatam|jaldi) /) && !is(/ (total|kul) stock /)) return `${ch}kisko stock bhejna hai`; if (is(/ (priority|dispatch) /)) return `${ch}kisko stock bhejna hai`; return '';
      }
      if (is(/ (inactive|inaktiv\w*) /) || (is(/ (band|so rahe) /) && who) || (who && is(/ nahi /) && is(/ (kaam|tags?|lagaya|lagaye|chal|issuance) /))) return tl && !is(/ agents? /) ? 'inactive tl' : `${ch}inactive agents`;
      if (is(/ degrowth /) || (who && is(/ (gir\w*|neeche|ghat\w*|kam ho|kam hua|down|falling|decline|kam kar) /))) return tl ? 'degrowth tl' : `${ch}degrowth agents`;
      if ((who || is(/ wale /)) && is(/ (growth|badh\w*|upar ja|improve|tarakki) /)) return tl ? 'high growth tl' : `${ch}high growth agents`;
      if (is(/ (new|naye|naya|nayi) (agents?|log) /)) return `${ch}new agents`;
      if (is(/ (top|best|number one|number 1|aage|sabse) /) && is(/ (vc4|vc20|vc5|commercial) /)) return `${ch}top ${/ (vc\d+|commercial) /.exec(t)[1]}`;
      if (is(/ (top|best|number one|number 1|leader|sabse (?:accha|acchi|zyada|badhiya|aage|tez)) /) && !is(/ (din|day|kharab|kam) /)) { const n = / (\d{1,2}) /.exec(t); return `${ch}top ${n ? `${n[1]} ` : ''}${tl ? 'tl' : 'agents'}`; }
      if (is(/ (accha|acchi|badhiya) /) && who && is(/ kaam /)) return `${ch}top agents`;
      if (is(/ (class|tvc) /) || is(/ vc4 .*vc5 /)) return 'vc4 vc20 vc5 kitne hue'; const cx = / (vc(?:5|6|7|12|16)) /.exec(t); if (cx && !who && H.byClass) return `#${cx[1]}`; const c = / (vc4|vc20|vc5|commercial|car|truck) /.exec(t); if (c && !who) return `${c[1] === 'car' ? 'vc4' : c[1] === 'truck' ? 'commercial' : c[1]} kitne hue`;
      if (is(/ (agents?|log) /) && is(/ (kitna|total|count) /)) return is(/ (active|kaam|chal) /) ? 'kitne agent active hain' : 'total kitne agent hain';
      const lastM = is(/ (pichle|pichla|last|previous) (mahin\w*|month) /);
      if ((lastM || is(/ (mahin\w*|month) /)) && is(/ (aage|peeche|tulna|compare|vs|mukable|barabar|behind|ahead) /)) return `${ch}pichle mahine se aage ya peeche`; if (lastM) return `${ch}pichle mahine ka total`;
      if ((cnt && !who && is(/ (is mahine|is month|this month|mahine ka|month ka|mahine me|mahine|december|november|january) /)) || is(/ (hisab|total) /) || (is(/ issuance /) && (ch || SITE.test(t)))) return `${ch}total`;
      return '';
    }
    async function siteAnswer(k, x) {
      if (!/^[#>@]/.test(k)) { S.site = k.replace(/^(gv|ff) /, ''); S.siteAt = now(); }
      if (/^#vc\d+$/.test(k)) { const C = H.byClass() || {}, c = k.slice(1).toUpperCase(), v = num(C[c]), all = Object.values(C).reduce((a, b) => a + num(b), 0); return withOffer(all ? L(`${c.replace('VC', 'वी सी ')} के इस महीने ${fmt(v)} टैग हुए हैं${v ? `, यानी ${fmt((v / all) * 100)} प्रतिशत` : ''}।`, `${c}: ${fmt(v)} tags this month${v ? `, ${fmt((v / all) * 100)}%` : ''}.`) : L('क्लास का हिसाब अभी लोड हो रहा है बॉस।', 'The class figures are still loading.'), lookOffer(), { k: 'site', title: c }); }
      if (k === '#office') return siteStock(x); if (k === '#look') return lookTurn(); if (k[0] === '>') return go(k.slice(1), L('खोल दिया बॉस, देख लीजिए।', 'Opened.'));
      if (k === '#weather') return withOffer(L('मौसम का तो मुझे पता नहीं बॉस, मैं बस आपकी साइट देखती हूँ।', 'I do not know the weather, Boss. I only see your site.'), lookOffer(), { k: 'chat' });
      if (k === '#awake') return withOffer(L('बिल्कुल यहीं हूँ बॉस, सुन रही हूँ।', 'I am here and listening, Boss.'), lookOffer(), { k: 'chat' });
      if (k === '#req') { const n = H.waiting ? num(H.waiting().req) : 0; return withOffer(n ? L(`${fmt(n)} रिक्वेस्ट अप्रूवल के लिए रुकी ${n > 1 ? 'हैं' : 'है'} बॉस।`, `${fmt(n)} request${n > 1 ? 's are' : ' is'} waiting for approval.`) : L('कोई रिक्वेस्ट पेंडिंग नहीं है बॉस।', 'No request is waiting.'), n ? { hi: 'वो पेज खोल दूँ?', en: 'Shall I open that page?', run: () => go('tagRequest', L('खोल दिया बॉस।', 'Opened.')) } : lookOffer(), { k: 'pending' }); }
      if (k === '#replacement' || k === '#chassis') { const m = (H.site() || {}).mix || {}, v = num(k === '#chassis' ? m.chassis : m.rep), hi = k === '#chassis' ? 'चेसिस' : 'रिप्लेसमेंट', en = k.slice(1); return withOffer(m.n ? L(`इस महीने पूरी साइट पर ${fmt(v)} टैग ${hi} के हैं, यानी ${fmt((v / m.n) * 100)} प्रतिशत।`, `${fmt(v)} ${en} tags this month on the whole site, ${fmt((v / m.n) * 100)}%.`) : L(`${hi} का हिसाब अभी लोड हो रहा है बॉस।`, `The ${en} figures are still loading.`), { hi: 'सबसे ज़्यादा किसके हैं, बताऊँ?', en: 'Shall I tell you who has the most?', run: () => fromSite(`${en} kiske zyada`) }, { k: 'site', title: en }); }
      return fromSite(k, x);
    }
    const spare = (t, r) => t.replace(/ (iska|iski|iske|isko|isne|isse|uska|uski|uske|usko|usne|usse|inka|inki|inke|inko|inhone|unka|unki|unke|unko|unhone) /, (m, a) => ` ${String(r.name).toLowerCase()} ${/ko$/.test(a) ? 'ko' : /(ne|hone)$/.test(a) ? 'ne' : /se$/.test(a) ? 'se' : /i$/.test(a) ? 'ki' : /e$/.test(a) ? 'ke' : 'ka'} `);
    const LISTY = / (top|kaun|kisko|kiska|kiski|kisne|kiske|list|sabse|agents|tls|inactive|dead|vs|versus|compare|tulna|best|excel|aaj|kal|parso|tarikh|tareekh|tarik|date|hafte|hafta|week|din|run rate|target|kab|rank|ranking|kyc|commission|toll|yaad|remind|briefing|alert|alerts|page|settings|graph|chart|trend|average|andaza|expected|forecast|kahan|active) /;
    async function core(q, x) {
      const want = S.want, offer = S.offer; S.want = null;
      if ((BYE.test(x.t) && x.w.length <= (want ? 2 : 4)) || / (bas itna\w*|itna hi|bas itana|itana hi|aaj ke liye bas|aaj ke lie bas) /.test(x.t)) return turn(L(pick('bye', ['ठीक है बॉस, मैं यहीं हूँ। जब चाहें बुला लीजिएगा।', 'ओके बॉस, फिर मिलते हैं।']), 'Okay Boss, call me any time. 👋'), { k: 'bye', end: true });
      if (want) { const a = await fill(want, x); if (a) return a; }
      const lesson = teach(x); if (lesson && lesson.again) return core(lesson.again, words(lesson.again)); if (lesson) return lesson;
      if (offer && offer.req && !(isYes(x) && !/\d/.test(x.t))) {   // "no, 60" · "vc5 instead" · "change it"
        const Q = offer.req, I = itemsOf(x.t.replace(/^ (nahi|haan) /, ' ')), c = / vc(4|5|6|7|12|16|20) /.exec(x.t);
        if (I.length && I[0].cls) return request(Q.r, / (aur|bhi|plus|saath) /.test(x.t) && !/ nahi /.test(x.t) ? [...Q.items.filter((y) => !I.some((z) => z.cls === y.cls)), ...I] : I); if (I.length && Q.items.length === 1) return request(Q.r, [{ cls: Q.items[0].cls, n: I[0].n }]); if (c && Q.items.length === 1) return request(Q.r, [{ cls: c[1] === '20' ? 'VC4' : `VC${c[1]}`, n: Q.items[0].n }]);
        if (/ (badal\w*|change|edit|theek karo|galat) /.test(x.t)) return turn(L('ठीक है बॉस, कितने टैग और किस क्लास के?', 'Okay, how many tags and which class?'), { k: 'req', r: Q.r, want: { kind: 'req', r: Q.r, items: [] } });
      }
      if (offer && (offer.strict ? isYes(x) && / (haan|kar|karo|bana|ok|yes|do) /.test(x.t) : isYes(x))) { S.noes = 0; return offer.run(); }
      if (!offer && x.w.length && x.w.length <= 3 && x.w.every((y) => /^(haan|accha|theek|hai|hoon|hu|good|nice)$/.test(y))) return S.who && whoNow() ? withOffer(L('जी बॉस।', 'Yes, Boss.'), nextFor(S.who), { k: 'ack' }) : withOffer(L('जी बॉस।', 'Yes, Boss.'), lookOffer(), { k: 'ack' });
      if (isNo(x) && (offer || x.w.length <= 3)) {
        S.noes += 1; if (S.noes >= 2 || !offer) { S.noes = 0; return turn(L(pick('no2', ['ठीक है बॉस। कुछ और देखना हो तो बोलिए, मैं सुन रही हूँ।', 'कोई बात नहीं बॉस, मैं यहीं हूँ।']), 'Okay. I am listening if you need anything.'), { k: 'no' }); }
        return withOffer(L('अच्छा, ठीक है।', 'Alright.'), S.who && S.told.size && S.told.size < 5 ? lookOffer() : null, { k: 'no' });
      }
      S.noes = 0;
      if (/^ (ye|yeh|wo|woh) nahi /.test(x.t) && x.w.length > 3) x = { raw: x.raw.replace(/^ (ye|yeh|wo|woh) (nahi|nahin) /, ' '), t: ` ${x.w.slice(2).join(' ')} `, w: x.w.slice(2) };
      if (x.w[0] === 'nahi' && x.w.length > 1) { x = { raw: x.raw.replace(/^ (nahi|nahin|no|na|are nahi|arre nahi) /, ' '), t: ` ${x.w.slice(1).join(' ')} `, w: x.w.slice(1) }; const cut = / (.{3,40}) nahi (.{3,60}) $/.exec(x.raw); if (cut && find(` ${cut[2]} `)) x = words(cut[2]); }   // "no, not Tarun Sharma, Tarun Kumawat"
      if (/ (is|ye|yeh|iss|khula|saamne|samne|current|this) (page|list|screen|table|panna)|(page|list|screen) (par|pe|me|mein) (kya|kaun|kitna)|screen (par|pe|me)|yahan (kya|kaun)|what s on (the )?(screen|page) /.test(x.t)) return page();
      if (!offer || !isYes(x)) { const g0 = topicOf(x.t) !== 'mobile' && !find(x.raw) && siteGuess(x.t.trim() || x.raw.trim()); if (g0 && g0.label[0] === 'c' && g0.score >= 0.7) { const a = small(g0.label.slice(2)); if (a) return a; } if (g0 && g0.label[0] === 's' && g0.score >= 0.6 && x.w.length > 2 && !/^s:#look$/.test(g0.label) && !(whoNow() && x.w.length <= 3) && !(/^(stock|issuance)$/.test(topicOf(x.t)) && x.w.every((y) => /^(stock|issuance|kitna|hai|batao|kya|abhi|hua|hue|tag|tags|dikhao|ka|bolo|chahiye)$/.test(y)))) { let c = g0.label.slice(2); if (!/^[#>]/.test(c)) c = `${GV.test(x.t) ? 'gv ' : FFO.test(x.t) ? 'ff ' : ''}${c}`; const c1 = canon(x); return siteAnswer(c1 && !/(^|^gv |^ff )total$/.test(c1) ? c1 : c, x); } }
      const said = !(find(x.raw) && x.w.length > 3) && chat(x); if (said) { if (said.k === 'say') said.k = 'chat'; return said; }
      if (x.w[0] === 'haan' && x.w.length > 1) x.t = ` ${x.w.slice(1).join(' ')} `;
      if (/ (yaad (dila\w*|karwa\w*|kara\w*)|remind|reminder (laga\w*|set|lagao)) /.test(x.t) && !/ (dikhao|list|kitna|show) /.test(x.t)) { const it = await ask(figures(x.raw).replace(/ (\d+) ghante? /g, ' $1 ghante ').replace(/ (ghante|minute|din) baad /g, ' $1 baad ').trim()); if (it && it.icon === '⏰') return after(it, q); return turn(L('ज़रूर बॉस, कब याद दिलाऊँ? जैसे शाम पाँच बजे, या एक घंटे बाद।', 'Sure. When shall I remind you? For example at 5 pm, or in one hour.'), { k: 'remind', want: { kind: 'when', q: x.raw.trim() }, chips: [chip('In 1 hour', '1 ghante baad'), chip('5 pm', 'shaam 5 baje'), chip('Tomorrow 10 am', 'kal subah 10 baje')] }); }
      if (/^ (hmm+|hm+|hamm|oh|achha|o) $/.test(x.t) || /^ (hmm+|hamm|hm) $/.test(x.raw)) return S.who && whoNow() ? withOffer(L('हम्म। और बताऊँ?', 'Hmm. Shall I go on?'), nextFor(S.who), { k: 'ack' }) : withOffer(L('जी बॉस।', 'Yes, Boss.'), lookOffer(), { k: 'ack' });
      let topic = topicOf(x.t), raw = x.raw; const cur = whoNow(PRON.test(x.t) ? 10 * 60e3 : 3 * 60e3), pron = PRON.test(x.t), listy = LISTY.test(x.t);
      let e = find(raw), r = known(e);
      if (e && !e.tlPair && !e.pair && H.sure && !H.sure(raw, e)) { const g = siteGuess(x.t.trim()); if (g && g.score >= 0.5) { e = null; r = null; } }   // "kamaal" sounds like Komal, but the sentence is about the site
      if (!e && pron && cur) { r = cur; e = { agents: [cur], cur: true }; q = spare(x.raw, cur); }
      // a tag request by voice
      if (/ request /.test(x.t) && !/ (kitna|pending|approval|list|dikhao|kahan|status|page|kholo|purani|last) /.test(x.t)) {
        const items = itemsOf(x.t.replace(/ ek (nayi |nai |naya )?request /g, ' request ')); if (r) return request(r, items); if (e && e.agents && e.agents.length > 1) return which(e, 'req', items); if (cur && !e) return request(cur, items);
        return turn(L('किसके लिए रिक्वेस्ट बनानी है बॉस?', 'For whom shall I make the request?'), { k: 'req', want: { kind: 'whose', topic: 'req', items } });
      }
      if (r && / (\d+) (tags?|vc\d+) /.test(figures(x.t)) && / (bhejo|bhej do|bhejna hai|bhejwa do|bhijwa do|dispatch karo|dispatch kar do) /.test(x.t)) return request(r, itemsOf(x.t));
      if (r && !(e.pair || e.tlPair) && / stock /.test(x.t) && / issuance /.test(x.t)) return both(r);
      if (r && !e.cur && !topic && masked(x, r) === 'qqq' && S.topicK && now() - S.topicAt < 2 * 60e3) return about(r, S.topicK);   // "no, Vikas": the same question for him
      const g1 = r && !(e.pair || e.tlPair) && (e.cur || masked(x, r) !== 'qqq') ? guess(e.cur ? x.t.replace(PRON, ' qqq ka ').trim() : masked(x, r), 'p') : null;
      if (g1 && g1.score >= (topic ? 0.62 : 0.27) && !/^(req|msg)$/.test(topic)) { const k = g1.label.slice(2); if (k === 'ask') { if (!topic || topic === 'issuance') { setWho(r); const it = await ask(e.cur ? q : `${q}`); if (it && it.icon !== '🤔' && it.title !== 'JARVIS answer') return after(it, q); } } else if (!listy || g1.score >= 0.8) { topic = k; if (!/^(aaj|kal|parso)$/.test('') && !/ (aaj|kal|parso|tarikh|tareekh|pichle) /.test(x.t)) { const c = classOf(x.t); return k === 'stock' && c ? stock(r, c) : k === 'stock' && / (total|poora|pura|puri|sab|kul|saara|sara) /.test(x.t) ? stock(r, 'all') : about(r, k); } } }
      const many2 = / stock /.test(x.t) && / issuance /.test(x.t);
      if (r && !(e.pair || e.tlPair)) {
        if (!listy) { const c = classOf(x.t); if (topic === 'review' && / issuance /.test(x.t)) topic = 'issuance'; return topic === 'stock' && c ? stock(r, c) : topic === 'stock' && / (total|poora|pura|puri|sab|kul|saara|sara) /.test(x.t) ? stock(r, 'all') : about(r, topic); }
        setWho(r); if (/ (kitna din chal\w*|kab tak chal\w*|kab khatam|kab tak hai|khatam hoga) /.test(x.t) || (/ stock /.test(x.t) && / (din|kab) /.test(x.t))) return stock(r, 'all'); const it = await ask(r.kind === 'tl' && !/ (tl|team) /.test(q) ? `tl ${q}` : realNames(` ${String(q).toLowerCase()} `).t.trim()); if (it && it.icon !== '🤔' && it.title !== 'JARVIS answer') return after(it, q); return topic ? about(r, topic) : about(r, 'review');
      }
      if (e && e.agents && e.agents.length > 1 && !e.pair && (!listy || topic)) return which(e, topic || 'review');
      const short = cur && x.w.length <= 4 && topic && !SITE.test(x.t) && !listy && !GV.test(x.t) && !FFO.test(x.t) && !OFFICE.test(x.t);
      const ref = !e && nth(x); if (ref) { if (S.pickTopic && !topic) return about(ref, S.pickTopic); return about(ref, topic || 'review'); }
      if (!e && S.site && now() - S.siteAt < 3 * 60e3 && (GV.test(x.t) || FFO.test(x.t) || / (dono|poori site|puri site|total) /.test(x.t)) && x.w.every((y) => /^(gv|ff|first|forward|partner|ka|ki|ke|aur|wala|wale|walon|bhi|dono|poori|puri|site|total|batao|kya|hai|kitna)$/.test(y))) { S.whoAt = Math.min(S.whoAt, now() - 4 * 60e3); return siteAnswer(`${GV.test(x.t) ? 'gv ' : FFO.test(x.t) ? 'ff ' : ''}${S.site}`, x); }
      if (!e) {
        let c = canon(x); const g = siteGuess(x.t.trim()), bare = x.w.length <= 3 && (topic === 'stock' || topic === 'issuance') && !SITE.test(x.t) && !GV.test(x.t) && !FFO.test(x.t) && !OFFICE.test(x.t) && !listy && !/ (mahine|month|total) /.test(x.t);
        if (g && !bare && !short && (g.score >= 0.78 || (/(^|^gv |^ff )total$|kitne hue$/.test(c) && g.score >= 0.5 && g.label[0] === 's' && g.label !== 's:#look') || (!c && g.score >= 0.38 && (g.gap > 0.03 || g.score > 0.52)))) {
          if (g.label[0] === 'c') { const a = small(g.label.slice(2)); if (a) return a; }
          else { c = g.label.slice(2); if (!/^[#>]/.test(c)) c = `${GV.test(x.t) ? 'gv ' : FFO.test(x.t) ? 'ff ' : ''}${c}`; }
        }
        if (c && !(short && /^(#look|\D*total|\D*kitne hue)$/.test(c))) { S.whoAt = Math.min(S.whoAt, now() - 4 * 60e3); return siteAnswer(c, x); }
      }
      const scope = SITE.test(x.t) || GV.test(x.t) || FFO.test(x.t) || OFFICE.test(x.t);
      const odd = !e && H.strange ? H.strange(x.t) : [];
      if (!e && cur && topic && !listy && !scope && x.w.length <= 4 && !odd.length) { const c = classOf(x.t); return topic === 'stock' && c ? stock(cur, c) : about(cur, topic); }
      if (!e && !listy && many2 && scope) return siteTopic('issuance', x);
      if (!e && !listy && (topic === 'stock' || topic === 'issuance')) {
        if (OFFICE.test(x.t)) return siteStock(x); if (topic === 'stock' && classOf(x.t)) return classStock(classOf(x.t)); if (scope) return siteTopic(topic, x);
        if (odd.length && !/ (kis|kaun|sab|site) /.test(x.t)) { const near = H.similar ? H.similar(x.raw) : null; if (!near) { const t = whose(topic); return turn(L(`${odd.join(' ')}, ये नाम मुझे लिस्ट में नहीं मिल रहा बॉस। एक बार पूरा नाम बोलेंगे?`, `I cannot find "${odd.join(' ')}" in the list. Could you say the full name?`), { k: 'noname', want: { ...t.want, said: odd.join(' ') } }); } }
        const un = / (?:([a-z]{3,}) )?([a-z]{3,}) (?:ka|ki|ke|ko|ne) (?:pass |paas )?(?:\w+ )?(?:stock|issuance|kitna) /.exec(x.t);
        if (un && !/^(iska|uska|mera|agent|site|abhi|aaj|kal|month|mahine|mahina|tag|tags|unka|inka|sab|logon)$/.test(un[2])) { const near = H.similar ? H.similar(x.raw) : null; if (near) return turn(L(`क्या आप ${whoHi(near.r)} की बात कर रहे हैं बॉस?`, `Do you mean ${whoEn(near.r)}?`), { k: 'near', r: near.r, offer: { hi: '', en: '', run: () => { learn({ [`n:${near.said}`]: { name: near.r.name, ch: near.r.ch, by: 'heard' } }); return about(near.r, topic); } }, chips: [chip('Yes', 'haan'), chip('No', 'nahi')] }); const t = whose(topic); return turn(L('ये नाम मुझे लिस्ट में नहीं मिल रहा बॉस। एक बार पूरा नाम बोलेंगे?', 'I cannot find this name in the list. Could you say the full name?'), { k: 'noname', want: { ...t.want, said: `${un[1] && !/^(kya|aur|boss|abhi|wo|ye|to|aap|mujhe|zara|batao)$/.test(un[1]) ? `${un[1]} ` : ''}${un[2]}` } }); }
        if (x.w.length <= 7) return whose(topic);
      }
      if (!e && /^(mobile|profile|msg|review|why|growth|replacement|chassis|stockSend)$/.test(topic) && !listy && !scope && x.w.length <= 5 && !/ (tags?|total|kitna) /.test(x.t) && !/ (page|kholo|open) /.test(x.t)) return whose(topic);
      let it = await ask(q); const own = it && !/^(⏰)$/.test(it.icon || '');
      // the older engine likes to answer everything with the month's total or a far-off list: only taken when the sentence really asks for it
      if (own && !e && ((it.qkey === 'mtd' && !canon(x) && !/ (\d+|tarikh|tareekh|tarik|total|hisab|kitna tags?) /.test(x.t)) || String(it.head || '').startsWith('"') || (it.title === 'JARVIS answer' && !/ (health|server|version|commission|login|user|users|system|help|storage|backup) /.test(x.t)))) it = null;
      if (/ toll /.test(x.t) && !(it && /toll/i.test(`${it.title} ${it.head}`))) return withOffer(L('टोल का डेटा अभी नहीं आया है बॉस।', 'The toll data has not arrived yet.'), lookOffer(), { k: 'toll' });
      if (it && it.icon !== '🤔' && !(it.title === 'JARVIS answer' && /Hello!|I am your dashboard assistant|^Found |data assistant/i.test(it.text || it.say || ''))) { if (e && known(e)) setWho(known(e)); return after(it, q); }
      return lost(q);
    }
    /** The answer to something he asked. null = the user talks about something else. */
    async function fill(w, x) {
      if (w.kind === 'which') { const c = classOf(x.t); if (c) return stock(w.r, c); if (isYes(x) || / (sab|poora|pura|puri|total|dono|kul|all|both|jo bhi|kuch bhi|everything|mila) /.test(x.t)) return stock(w.r, 'all'); return null; }
      if (w.kind === 'req') {
        const o = known(find(x.raw)); if (o && o.name !== w.r.name) return request(o, itemsOf(x.t).length ? itemsOf(x.t) : w.items);
        if (isNo(x) || / (cancel|rehne do|chhodo) /.test(x.t)) return turn(L('ठीक है बॉस, नहीं बना रही।', 'Okay, no request.'), { k: 'no' });
        const I = itemsOf(x.t), c = / vc(4|5|6|7|12|16|20) /.exec(x.t); if (I.length && (I[0].cls || !w.items.length)) return request(w.r, I);
        if (w.items.length && (c || classOf(x.t) === 'vc4')) return request(w.r, w.items.map((y) => ({ ...y, cls: y.cls || (c && c[1] !== '20' ? `VC${c[1]}` : 'VC4') })));
        if (!w.items.length && I.length) return request(w.r, I); return null;
      }
      if (w.kind === 'when') { if (isNo(x)) return turn(L('ठीक है बॉस।', 'Okay.'), { k: 'no' }); const it = await ask(`${figures(x.raw).trim()} ${w.q}`); if (it && it.icon === '⏰') return after(it, w.q); return null; }
      if (w.kind === 'follow') {
        if (/ (nahi|baad|abhi nahi|bhool|bhul|not yet) /.test(x.t)) { const at = now() + 2 * 3600e3; learn({ [w.key]: { ...w.v, due: at } }); try { if (H.remind) await H.remind(at, `Talk to ${w.r.name}`); } catch { /* asked again anyway */ } return withOffer(L('कोई बात नहीं बॉस, दो घंटे बाद फिर याद दिला दूँगी।', 'No problem, I will remind you again in two hours.'), nextLook(), { k: 'follow' }); }
        if (isYes(x) || / (haan|ho gayi|ho gaya|kar li|kar liya|done|hui|baat hui) /.test(x.t)) return turn(L('बढ़िया बॉस। क्या कहा उन्होंने?', 'Good. What did they say?'), { k: 'follow', want: { kind: 'note', key: w.key, v: w.v, r: w.r }, chips: [chip('Nothing special', 'kuch khaas nahi')] });
        return null;
      }
      if (w.kind === 'note') { learn({ [w.key]: { ...w.v, done: now(), note: x.raw.trim().slice(0, 200) } }); return withOffer(L('ठीक है बॉस, लिख लिया मैंने।', 'Noted.'), nextLook(), { k: 'follow' }); }
      if (w.kind === 'topic') { const k = isYes(x) || / (sab|poora|pura|everything|all) /.test(x.t) ? 'review' : topicOf(x.t); return k && !find(x.raw) ? about(w.r, k) : null; }
      if (w.kind === 'pick') {
        const n = / (?:number )?(?:1|one|ek|pehla|pahla|pehle|pahle|first|upar) /.test(x.t) ? 0 : / (2|two|do|doosra|dusra|doosre|dusre|second) /.test(x.t) ? 1 : / (3|three|teen|teesra|tisra|teesre|third) /.test(x.t) ? 2 : / (4|four|char|chaar|chautha|fourth) /.test(x.t) ? 3 : -1;
        const got = (r) => (w.topic === 'req' ? request(r, w.items || []) : about(r, w.topic)); if (w.list[n]) return got(w.list[n]);
        const hit = w.list.filter((r) => String(`${r.name} ${r.tl || ''} ${r.ch}`).toLowerCase().split(/\s+/).some((p) => p.length > 1 && x.raw.includes(` ${p} `) && w.list.filter((y) => `${y.name} ${y.tl || ''} ${y.ch}`.toLowerCase().split(/\s+/).includes(p)).length === 1));
        return hit.length === 1 ? got(hit[0]) : null;
      }
      if (w.kind === 'whose' && w.topic !== 'req' && (/ request /.test(x.t) || (/ \d+ /.test(x.t) && / vc\d+ /.test(x.t)))) return null;
      if (w.kind === 'whose') {
        const e = find(x.raw), r = known(e), k = topicOf(x.t) || w.topic; if (r && w.said && !x.raw.includes(` ${w.said} `)) learn({ [`n:${w.said}`]: { name: r.name, ch: r.ch, tl: team(r) || undefined, by: 'heard' } }); if (w.topic === 'req') { const I = itemsOf(x.t); if (r) return request(r, I.length ? I : w.items || []); if (e && e.agents && e.agents.length > 1) return which(e, 'req', I.length ? I : w.items); return null; } if (r) return about(r, k === 'review' && w.topic !== 'review' ? w.topic : k); if (e && e.agents && e.agents.length > 1) return which(e, w.topic);
        if (SITE.test(x.t) || GV.test(x.t) || FFO.test(x.t) || OFFICE.test(x.t)) return / haal /.test(x.t) ? lookTurn() : siteTopic(k === 'review' ? w.topic : k, x);
        if (PRON.test(x.t) && whoNow(10 * 60e3)) return about(S.who, w.topic);
      }
      return null;
    }
    /** Nobody spoke for a while → he does, like a person would. null = the talk is over. */
    async function quiet() {
      S.idle += 1; const w = S.want, o = S.offer;
      if (S.idle === 1 && w && w.kind === 'which') { const t = stock(w.r, 'all'); t.hi = `चलिए, पूरा ही बता देती हूँ। ${t.hi}`; S.idle = 1; return t; }
      if (S.idle === 1 && w && /^(req|follow|note)$/.test(w.kind)) return turn(L('बॉस, मैं सुन रही हूँ।', 'I am listening, Boss.'), { want: w, chips: (S.last && S.last.chips) || [] });
      if (S.idle === 1 && o) return turn(L(pick('nudge', ['बॉस, बता दूँ?', 'सुन रहे हैं बॉस? बोलिए तो बता दूँ।']), 'Shall I go on, Boss?'), { offer: o, chips: [chip('Yes', 'haan'), chip('No', 'nahi')] });
      if (S.idle === 1 && w) return turn(L(pick('nudge2', ['बॉस, नाम बता दीजिए तो मैं देख लूँ।', 'मैं सुन रही हूँ बॉस, बोलिए।']), 'I am listening, Boss.'), { want: w, chips: (S.last && S.last.chips) || [] });
      if (S.idle <= 1) { const x = (H.watch() || []).some((y) => !S.seen.has(y.id)); if (x) return lookTurn(L('वैसे बॉस,', 'By the way:')); }
      return null;
    }
    /** The next thing on the site as part of the morning round. */
    function nextLook() { const left = (H.watch() || []).filter((y) => !S.seen.has(y.id)).length; return left ? { hi: pick('nx', ['अगली बात बताऊँ?', 'आगे बढ़ें बॉस?', 'अब अगला देखें?']), en: 'Shall we go on to the next point?', run: () => roundTurn() } : null; }
    function roundTurn() { const t = lookTurn(); if (!t.offer) { const n = nextLook(); if (n) { t.offer = S.offer = n; t.hi = `${t.hi} ${n.hi}`; t.en = `${t.en} ${n.en}`; t.chips = [chip('Yes', 'haan'), chip('No', 'nahi')]; } } return t; }
    /** First talk of the day: yesterday in one line, what waits, then one thing after the other. */
    function morning() {
      const y = H.yesterday ? H.yesterday() : null, n = (H.watch() || []).length, hello = HAIL[part()];
      const l1 = y && y.total ? L(`${y.sameAsAvg ? '' : ''}${y.label} ${fmt(y.total)} टैग हुए${Math.abs(y.diff) >= 8 ? `, जो रोज़ के औसत से ${fmt(Math.abs(y.diff))} प्रतिशत ${y.diff > 0 ? 'ज़्यादा' : 'कम'} हैं` : ', रोज़ के औसत जितने ही'}।`, `${y.labelEn}: ${fmt(y.total)} tags${Math.abs(y.diff) >= 8 ? `, ${fmt(Math.abs(y.diff))}% ${y.diff > 0 ? 'above' : 'below'} the daily average` : ', about the daily average'}.`) : null;
      const w = H.waiting ? H.waiting() : null, P = w ? [w.out && [`${w.out > 1 ? `${fmt(w.out)} लोगों` : 'एक एजेंट'} का स्टॉक ख़त्म है`, `${fmt(w.out)} without stock`], w.high && [`${w.high > 1 ? `${fmt(w.high)} लोग` : 'एक नाम'} हाई प्रायोरिटी में ${w.high > 1 ? 'हैं' : 'है'}`, `${fmt(w.high)} high priority`], w.req && [`${fmt(w.req)} रिक्वेस्ट अप्रूवल पर रुकी ${w.req > 1 ? 'हैं' : 'है'}`, `${fmt(w.req)} requests waiting`]].filter(Boolean) : [];
      const l2 = P.length ? L(`${P.map((x) => x[0]).join(', ')}।`, `${P.map((x) => x[1]).join(', ')}.`) : L('कोई बड़ी दिक्कत नहीं दिख रही।', 'No big problem in sight.');
      return withOffer(join(hello, l1, l2), n ? { hi: 'एक-एक करके देखें?', en: 'Shall we go through them one by one?', run: () => followUp() || roundTurn() } : null, { k: 'morning', chips: [] });
    }
    function greet() {
      S.idle = 0; S.turns = 0; S.noes = 0; S.log = []; S.started = now(); S.want = null; S.offer = null; const r = whoNow(10 * 60e3), day = new Date(now() + 5.5 * 3600e3).toISOString().slice(0, 10), d = mindAll()[`d:${day}`];
      if (!d && H.yesterday) { learn({ [`d:${day}`]: { talks: 1 } }); S.seen = new Set(); return morning(); }
      const f = followUp(HAIL[part()]); if (f) return f;
      if (r) return turn(L(pick('back', [`जी बॉस, बोलिए। ${whoHi(r)} की बात हो रही थी, वही देखें या कुछ और?`, 'हाँ बॉस, मैं सुन रही हूँ।']), 'Yes Boss, I am listening.'), { k: 'greet' });
      return turn(join(HAIL[part()], L(pick('greet', ['बताइए, आज क्या देखना है?', 'कहिए, किसका हाल जानना है?', 'मैं तैयार हूँ, बोलिए।']), 'What shall we look at?')), { k: 'greet', chips: [chip('What is new', 'kya khabar hai'), chip('Who needs stock', 'kisko stock bhejna hai'), chip('Yesterday', 'kal kitne tag hue'), chip('Top agents', 'top agents')] });
    }
    /** What was said, for the diary. */
    const diary = () => (S.log.length ? { [`l:${S.started}`]: { at: S.started, t: S.log.map((l) => [Math.round((l[0] - S.started) / 1000), l[1], l[2], l[3]]).slice(-40) } } : null);
    return { hear, quiet, greet, diary, dry: (q) => core(q, words(q)), state: S, findings };
  }
  FF.jarvisTalk = { create, words, itemsOf: (t) => itemsOf(words(t).t), topicOf: (t) => topicOf(words(t).t), guess, isYes: (q) => isYes(words(q)), isNo: (q) => isNo(words(q)) };
})(typeof window !== 'undefined' ? window.FF : null);
