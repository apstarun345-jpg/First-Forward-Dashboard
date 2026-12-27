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
    [/^(degrowth|digrowth|digroth|decline|girawat|giravat)$/, 'degrowth'], [/^(growth|groth|grouth)$/, 'growth'], [/^(chassis|chesis|chesi\w*|chasis)$/, 'chassis'],
    [/^(batao|bataiye|bataie|bataen|batado|batana|bata|bolo|boliye|tell|sunao|sunaiye)$/, 'batao'], [/^(kaun|kon|koun|konsa|kaunsa|kaunsi|konsi|which)$/, 'kaun'],
    [/^(raha|rahe|rahi|rhe|rha|rhi)$/, 'rahe'], [/^(mobile|mobail|number|nambar|nanbar|nambr|phone|fon|contact)$/, 'mobile'], [/^(profile|profail|prophail|profil)$/, 'profile'],
    [/^(commercial|kamarshiyal|kamarshal|komarshal|commercal)$/, 'commercial'], [/^(boss|bos|sir|bhai|yaar|jarvis|please|plz|zara|jara|accha|achha|acha|arre|are|to|toh|hey|hello|na)$/, '']
  ];
  /** Spoken or typed text → plain words with one spelling each. `raw` keeps every word (for names). */
  function words(q) {
    const raw = ` ${String(q || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;
    const w = raw.trim().split(' ').map((x) => { const s = SAME.find(([re]) => re.test(x)); return s ? s[1] : x; }).filter(Boolean);
    return { raw, t: ` ${w.join(' ')} `, w };
  }
  const FILL = /^(haan|hai|hain|do|de|dijiye|dena|batao|kar|karo|kijiye|chalo|ab|bhi|hi|vo|wo|ye|yeh|sab|go|ahead|it|do|hoon|hu|ka|ki|ke|kholo|bol|dikhao|continue|aage)$/;
  const isYes = (x) => x.w.length > 0 && x.w.length <= 6 && !x.w.includes('nahi') && x.w.every((y) => FILL.test(y)) && x.w.some((y) => /^(haan|batao|karo|kar|chalo|kholo|dikhao|bol|continue|aage|do|go)$/.test(y));
  const isNo = (x) => x.w.length <= 5 && (x.w[0] === 'nahi' || / (rehne do|chhodo|chhod do|chodo|baad me|abhi nahi|skip|leave it|koi baat nahi|zarurat nahi|cancel) /.test(x.t));
  const BYE = / (bye|goodbye|band karo|band ho jao|chup|stop|ruk jao|ruko|bas|bus|ho gaya|that s all|alvida|good night|shubh ratri|baad me baat) /;
  const TOPICS = [
    ['stockSend', / (bhej\w*|dispatch|send) /], ['issuance', / (issuance|kitna tags?|tags? lag\w*|kaam|sale|bech\w*|lagaye|lagaya|activation) /], ['stock', / stock /],
    ['replacement', / replacement /], ['chassis', / chassis /], ['why', / (kyon|kyo|kyu|kyun|why|wajah|reason|degrowth|kami|kamiyan|kamzori|dikkat|problem|galti|sudhar\w*|improve|gir) /], ['growth', / growth /],
    ['mobile', / mobile /], ['profile', / (profile|kholo|open) /], ['review', / (kaisa|kaise|kaisi|review|haal|performance|sab kuch|poora|pura|puri|poori|detail|details|total|report|baare|bare|batao|about) /]
  ];
  const topicOf = (t) => (TOPICS.find(([, re]) => re.test(t)) || [''])[0];
  const SITE = / (site|website|total|poora|pura|puri|poori|sabka|sab ka|sabhi|overall|kul|company|sara|saara|whole|all|everyone) /, GV = / (gv|jivi|jiwi|gvi) /, FFO = / (ff|first forward|farst forward|ef ef|efef) /, OFFICE = / (office|ofis|offis|godown|warehouse|hamare paas|apne paas|hamara|apna) /;
  const PRON = / (iska|iski|iske|isko|isne|uska|uski|uske|usko|usne|inka|inki|inke|inko|inhone|unka|unki|unke|unko|unhone|same|wahi|his|her|him|their|this agent|that agent) /;

  /** H = the site: find(text), row(name, ch), status(row), mix(row), gap(row), team(name), site(), office(), watch(), mobile(row), ask(q), nm(name), now() */
  function create(H) {
    const S = { who: null, whoAt: 0, told: new Set(), offer: null, want: null, seen: new Set(), used: {}, last: null, noes: 0, idle: 0, turns: 0 };
    const now = () => (H.now ? H.now() : Date.now());
    const nm = (r) => H.nm(r.name), team = (r) => r.kind === 'tl';
    const whoHi = (r) => (team(r) ? `${nm(r)} की टीम` : nm(r)), whoEn = (r) => (team(r) ? `${r.name}'s team` : r.name);
    /** One of the wordings, never the same twice in a row. */
    const pick = (key, list) => { let i = Math.floor((H.random || Math.random)() * list.length); if (list.length > 1 && S.used[key] === i) i = (i + 1) % list.length; S.used[key] = i; return list[i]; };
    const chip = (t, q) => ({ t, q });
    const setWho = (r) => { if (!r) return; const k = `${r.kind || 'ag'}|${r.ch}|${r.name}`; if (!S.who || S.whoKey !== k) { S.told = new Set(); S.whoKey = k; } S.who = r; S.whoAt = now(); };
    const whoNow = (ms) => (S.who && now() - S.whoAt < (ms || 5 * 60e3) ? S.who : null);
    function turn(line, o) { const x = { hi: line.hi, en: line.en, rows: [], chips: [], ...(o || {}) }; S.offer = x.offer || null; S.want = x.want || null; S.last = x; return x; }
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
        { want: { kind: 'which', r }, chips: [chip('VC4/VC20', 'vc4'), chip('Commercial', 'commercial'), chip('All', 'sab')] });
      S.told.add('stock'); const z = H.status(r); let line;
      if (r.stock <= 0) line = r.cur > 0 ? L(`${w} के पास अभी एक भी टैग नहीं है, और काम चालू है।`, `${n} has no tag in stock, and work is running.`) : L(`${w} के पास अभी कोई स्टॉक नहीं है।`, `${n} has no stock.`);
      else if (which === 'vc4') line = L(`${w} के पास वी सी 4 के ${fmt(a)} टैग हैं।`, `${n} has ${fmt(a)} VC4/VC20 tags.`);
      else if (which === 'com') line = L(`${w} के पास कमर्शियल के ${fmt(b)} टैग हैं।`, `${n} has ${fmt(b)} commercial tags.`);
      else line = L(pick('st', [`${w} के पास कुल ${fmt(r.stock)} टैग हैं${split ? `, जिसमें वी सी 4 के ${fmt(a)} और कमर्शियल के ${fmt(b)} हैं` : ''}।`, `अभी ${w} के पास ${fmt(r.stock)} टैग पड़े हैं${split ? `। वी सी 4 के ${fmt(a)}, बाकी ${fmt(b)} कमर्शियल` : ''}।`]), `${n} has ${fmt(r.stock)} tags in stock${split ? `: VC4/VC20 ${fmt(a)}, commercial ${fmt(b)}` : ''}.`);
      const more = !/^(vc4|com)$/.test(which || '') && r.stock > 0 && z.endHi && r.rate >= 0.5 ? L(z.cover > 60 ? 'इतना तो दो महीने से ज़्यादा चल जाएगा।' : `इस रफ़्तार से ${z.endHi} तक चलेगा।`, z.cover > 60 ? 'That lasts more than two months.' : `At this pace it lasts until ${z.endEn}.`) : null;
      return withOffer(join(line, more), nextFor(r), { rows: chipRows(r), title: n });
    }
    function issuance(r) {
      setWho(r); S.told.add('issuance'); const w = whoHi(r), n = whoEn(r), m = H.mix(r) || {}; let line;
      if (r.cur <= 0) line = r.last > 0 ? L(`${w} ने इस महीने अभी तक एक भी टैग नहीं लगाया। पिछले महीने ${fmt(r.last)} लगाए थे।`, `${n} has issued no tag this month. Last month it was ${fmt(r.last)}.`) : L(`${w} ने इस महीने और पिछले महीने कोई टैग नहीं लगाया।`, `${n} issued no tag this month or last month.`);
      else {
        line = L(pick('is', [`इस महीने ${w} ने ${fmt(r.cur)} टैग लगाए हैं, रोज़ के करीब ${r1(r.rate)}।`, `${w} के इस महीने अब तक ${fmt(r.cur)} टैग हुए हैं, यानी रोज़ के करीब ${r1(r.rate)}।`]), `${n} issued ${fmt(r.cur)} tags this month, about ${r1(r.rate)} a day.`);
        if (r.last > 0) line = join(line, r.growth == null ? L(`पिछले महीने ${fmt(r.last)} थे।`, `Last month it was ${fmt(r.last)}.`) : r.growth >= 5 ? L(`पिछले महीने ${fmt(r.last)} थे, तो इस बार ${fmt(r.growth)} प्रतिशत ऊपर जा रहे हैं।`, `Last month ${fmt(r.last)}, so ${fmt(r.growth)}% up.`) : r.growth <= -5 ? L(`पिछले महीने ${fmt(r.last)} थे, यानी इस बार ${fmt(Math.abs(r.growth))} प्रतिशत नीचे जा रहे हैं।`, `Last month ${fmt(r.last)}, so ${fmt(Math.abs(r.growth))}% down.`) : L(`पिछले महीने ${fmt(r.last)} थे, लगभग बराबर चल रहे हैं।`, `Last month ${fmt(r.last)}, about the same.`));
        if (m.n >= 5 && num(m.rep) > 0) line = join(line, L(`इनमें ${fmt(m.rep)} रिप्लेसमेंट के हैं।`, `${fmt(m.rep)} of them are replacements.`));
      }
      return withOffer(line, nextFor(r), { rows: chipRows(r), title: n });
    }
    function review(r) {
      setWho(r); S.told.add('review'); const f = findings(r), w = whoHi(r), n = whoEn(r);
      if (!f.length) return withOffer(L(pick('ok', [`${w} में कोई कमी नहीं दिख रही बॉस, काम ठीक चल रहा है।`, `सब ठीक है बॉस, ${w} का काम सही चल रहा है।`]), `Nothing wrong with ${n}, the work runs well.`), nextFor(r), { rows: chipRows(r), title: n });
      if (f.some((x) => /^(out|high|much)$/.test(x.id))) S.told.add('send');
      const say = (x, i) => join(L(i ? pick('and', ['दूसरी बात,', 'और हाँ,', 'साथ में,']) : '', i ? 'Also:' : ''), L(x.hi, x.en), L(x.dhi, x.den));
      const top = f.slice(0, 2), rest = f.slice(2), line = join(L(pick('rv', [`देखिए बॉस, ${w} में ये दिख रहा है।`, `${w} के बारे में बताती हूँ।`]), `About ${n}:`), ...top.map(say));
      const offer = rest.length ? { hi: `${rest.length === 1 ? 'एक बात और है' : `${fmt(rest.length)} बातें और हैं`}, वो भी बता दूँ?`, en: `There ${rest.length === 1 ? 'is one more point' : `are ${fmt(rest.length)} more points`}. Shall I go on?`, run: () => withOffer(join(...rest.map(say)), nextFor(r), { title: n }) } : nextFor(r);
      return withOffer(line, offer, { rows: [...chipRows(r), ...f.map((x) => ({ name: x.en, val: '' }))], title: n });
    }
    function sendAdvice(r) {
      setWho(r); S.told.add('send'); const z = H.status(r), w = whoHi(r), n = whoEn(r); let line, yes = false;
      if (z.kind === 'out') { yes = true; line = L(`हाँ बॉस, ज़रूर भेजिए। ${w} के पास स्टॉक ज़ीरो है और काम चल रहा है। करीब ${fmt(z.send)} टैग ठीक रहेंगे।`, `Yes. ${n} has no stock and is working. About ${fmt(z.send)} tags would be right.`); }
      else if (z.kind === 'high' || z.kind === 'medium') { yes = true; line = L(`हाँ बॉस, भेज देना चाहिए। स्टॉक ${z.endHi} को ख़त्म हो जाएगा, करीब ${fmt(z.send)} टैग भेज दीजिए।`, `Yes. The stock ends on ${z.endEn}, send about ${fmt(z.send)} tags.`); }
      else if (r.cur === 0) line = r.stock > 0 ? L(`नहीं बॉस, अभी मत भेजिए। ${w} के पास पहले से ${fmt(r.stock)} टैग पड़े हैं और इस महीने एक भी नहीं लगा।`, `No, not now. ${n} already has ${fmt(r.stock)} tags and issued none this month.`) : L(`अभी मेरी सलाह है रुक जाइए। ${w} का इस महीने कोई काम नहीं है, पहले बात कर लीजिए।`, `Wait for now. ${n} has no work this month, talk first.`);
      else line = L(`नहीं बॉस, अभी ज़रूरत नहीं है। ${fmt(r.stock)} टैग हैं${z.endHi ? `, ${z.cover > 60 ? 'दो महीने से ज़्यादा चल जाएँगे' : `${z.endHi} तक चल जाएँगे`}` : ''}।`, `No need now. ${fmt(r.stock)} tags are there${z.endEn ? (z.cover > 60 ? ', enough for more than two months' : `, enough until ${z.endEn}`) : ''}.`);
      return withOffer(line, yes ? { hi: 'डिस्पैच वाला पेज खोल दूँ?', en: 'Shall I open the Dispatch Planner?', run: () => go('dispatchPlan', L('खोल दिया बॉस।', 'Opened.'), r) } : nextFor(r), { rows: chipRows(r), title: n });
    }
    function detail(r, k) {
      setWho(r); const m = H.mix(r) || {}, w = whoHi(r), n = whoEn(r), hi = k === 'rep' ? 'रिप्लेसमेंट' : 'चेसिस', en = k === 'rep' ? 'replacement' : 'chassis', v = num(m[k]);
      const line = !m.n ? L(`${w} का ये हिसाब अभी मेरे पास नहीं आया है।`, `I do not have this figure for ${n} yet.`) : L(`${w} के इस महीने ${fmt(v)} टैग ${hi} के हैं, यानी ${fmt((v / m.n) * 100)} प्रतिशत।`, `${n}: ${fmt(v)} ${en} tags this month, ${fmt((v / m.n) * 100)}%.`);
      const f = findings(r).find((x) => x.id === (k === 'rep' ? 'rep' : 'chassis'));
      return withOffer(join(line, f ? L(`ये ज़्यादा है। ${f.dhi}`, `That is high. ${f.den}`) : m.n ? L('ये ठीक है, चिंता की बात नहीं।', 'That is normal.') : null), nextFor(r), { rows: chipRows(r), title: n });
    }
    function mobile(r) { setWho(r); const m = String(H.mobile(r) || ''); return withOffer(m ? L(`${nm(r)} का नंबर है ${m.split('').join(' ')}।`, `${r.name}: ${m}`) : L(`${nm(r)} का नंबर मेरे पास नहीं है बॉस।`, `No mobile number found for ${r.name}.`), nextFor(r), { title: r.name, tel: m }); }
    const go = (page, line, r) => turn(line, { act: { kind: 'open', page, r } });
    const remind = (r) => { S.told.add('todo'); return withOffer(L(`ठीक है बॉस, कल सुबह दस बजे याद दिला दूँगी।`, `Done, I will remind you tomorrow at 10.`), lookOffer(), { act: { kind: 'remind', text: `Talk to ${r.name}` } }); };
    function about(r, k) {
      if (k === 'stock') return stock(r); if (k === 'issuance') return issuance(r); if (k === 'stockSend') return sendAdvice(r); if (k === 'replacement') return detail(r, 'rep'); if (k === 'chassis') return detail(r, 'chassis');
      if (k === 'mobile') return mobile(r); if (k === 'profile') { setWho(r); return go('profile', L(`${nm(r)} का प्रोफ़ाइल खोल दिया बॉस।`, `Opened the profile of ${r.name}.`), r); }
      if (k === 'why' || k === 'growth' || k === 'review') { setWho(r); S.told.delete('review'); const all = k === 'review' && !S.told.has('issuance') && !S.told.has('stock'); if (all) { S.told.add('stock'); S.told.add('issuance'); } const t = review(r); if (all) { const x = L(`इस महीने ${fmt(r.cur)} टैग लगे हैं, पिछले महीने ${fmt(r.last)} थे, और स्टॉक ${fmt(r.stock)} है।`, `This month ${fmt(r.cur)} tags, last month ${fmt(r.last)}, stock ${fmt(r.stock)}.`); t.hi = `${x.hi} ${t.hi}`; t.en = `${x.en} ${t.en}`; } return t; }
      setWho(r); return turn(L(pick('what', [`हाँ जी, ${whoHi(r)}। इनका क्या देखना है, स्टॉक, इश्यूएंस, या पूरा हाल बता दूँ?`, `${whoHi(r)}, ठीक है। स्टॉक बताऊँ, इश्यूएंस, या सब कुछ?`]), `${whoEn(r)}: stock, issuance, or everything?`), { want: { kind: 'topic', r }, chips: [chip('Stock', 'stock'), chip('Issuance', 'issuance'), chip('Everything', 'sab kuch batao')] });
    }

    // ---------------------------------------------------------------- the site
    /** Something he sees on the site that was not said yet in this talk. */
    function look() { const x = (H.watch() || []).find((y) => !S.seen.has(y.id)); if (x) S.seen.add(x.id); return x || null; }
    function lookTurn(before) {
      const x = look(); if (!x) return turn(join(before, L(pick('none', ['बाकी साइट पर अभी सब ठीक दिख रहा है बॉस।', 'और कुछ ख़ास नहीं है बॉस, सब ठीक चल रहा है।']), 'Everything else on the site looks fine.')), {});
      return withOffer(join(before, L(x.hi, x.en)), x.who || x.more ? { hi: x.askHi || 'पूरा बता दूँ?', en: x.askEn || 'Shall I tell you more?', run: () => { const r = x.who && H.row(x.who); return r ? about(r, 'review') : fromSite(x.more || x.who); } } : x.page ? { hi: x.askHi || 'वो पेज खोल दूँ?', en: x.askEn || 'Shall I open that page?', run: () => go(x.page, L('खोल दिया बॉस, देख लीजिए।', 'Opened.')) } : null, { rows: x.rows || [] });
    }
    function lookOffer() { return { hi: !S.told.size ? pick('lk1', ['वैसे साइट पर एक बात दिख रही है मुझे, बताऊँ?', 'बॉस, साइट पर कुछ देखा है मैंने। बता दूँ?']) : pick('lk', ['बॉस, साइट पर एक बात और दिख रही है मुझे। बता दूँ?', 'इसके अलावा साइट पर कुछ और भी देखा है मैंने, बताऊँ?']), en: 'I also see something else on the site. Shall I tell you?', run: () => lookTurn() }; }
    /** An answer made by the older question engine, with a natural way on. */
    async function fromSite(q) { const it = await H.ask(q); return after(it, q); }
    function after(it, q) {
      if (!it) return lost(q);
      const x = turn(L(it.say || '', ''), { item: it }); if (it.closeVoice || /^(⏰|🤔)$/.test(it.icon || '')) return x;
      const first = (it.rows || []).map((r) => H.row(r.name)).find(Boolean); let o = null;
      if (it.rows && it.rows.length > 1 && first) o = { hi: `इनमें सबसे ऊपर ${whoHi(first)} हैं। इनके बारे में बताऊँ?`, en: `Shall I tell you about ${whoEn(first)}?`, run: () => about(first, 'review') };
      else if (first && !whoNow()) o = { hi: 'इनका पूरा हाल बता दूँ?', en: 'Shall I tell you everything about this agent?', run: () => about(first, 'review') };
      else if (/^(mtd|rr|exp)$/.test(it.qkey || '')) o = { hi: 'बॉस, ये भी बता दूँ कि कौन गिर रहा है?', en: 'Shall I also tell you who is going down?', run: () => fromSite('degrowth agents') };
      else if ((S.turns % 2) === 0) o = lookOffer();
      if (o) { x.offer = S.offer = o; x.hi = `${x.hi} ${o.hi}`; x.en = o.en; x.chips = [chip('Yes', 'haan'), chip('No', 'nahi')]; }
      return x;
    }
    const whose = (topic) => turn(topic === 'stock' ? L(pick('whose', ['किसका स्टॉक बॉस? पूरी साइट का, ऑफिस का, या किसी एजेंट या टी एल का?', 'स्टॉक तो बता दूँगी, पर किसका? किसी एजेंट का नाम बोलिए, या पूरी साइट का?']), 'Whose stock? The whole site, the office, or an agent or TL?') : topic === 'issuance' ? L(pick('whose2', ['किसका इश्यूएंस बॉस? पूरी साइट का या किसी एजेंट का?', 'किसका देखना है, पूरी साइट का, या कोई एजेंट या टी एल?']), 'Whose issuance? The whole site, or an agent or TL?') : L('किसके बारे में बॉस? नाम बता दीजिए।', 'About whom? Tell me the name.'),
      { want: { kind: 'whose', topic }, chips: topic === 'stock' ? [chip('Whole site', 'poori site'), chip('First Forward', 'ff'), chip('GV', 'gv'), chip('Office', 'office')] : [chip('Whole site', 'poori site'), chip('First Forward', 'ff'), chip('GV', 'gv')] });
    function lost(q) {
      const r = whoNow();
      return turn(L(pick('lost', [`माफ़ कीजिए बॉस, ये मैं ठीक से नहीं समझी। ${r ? `${whoHi(r)} के बारे में पूछ रहे हैं, या कुछ और?` : 'आप किसी एजेंट की बात कर रहे हैं, या पूरी साइट की?'}`, 'एक बार फिर से बोलेंगे बॉस? नाम, स्टॉक या इश्यूएंस, जो भी जानना हो।']), r ? `Sorry, I did not get that. Is it about ${whoEn(r)}?` : 'Sorry, I did not get that. Is it about an agent or the whole site?'), { want: { kind: 'whose', topic: 'review' }, chips: [chip('Whole site', 'poori site ka haal'), chip('Who needs stock', 'kisko stock bhejna hai'), chip('Top agents', 'top agents')] });
    }
    function siteStock(x) {
      if (OFFICE.test(x.t)) { const o = H.office(); return o && o.length ? withOffer(L(`ऑफिस में अभी ${o.slice(0, 3).map((c) => `${c.cls.replace(/^VC\s?/i, 'वी सी ')} के ${fmt(c.n)}`).join(', ')} टैग हैं।${lowSay(o.filter((c) => c.low))}`, `Office stock: ${o.map((c) => `${c.cls} ${fmt(c.n)}${c.low ? ' (low)' : ''}`).join(', ')}.`), lookOffer(), { rows: o.map((c) => ({ name: c.cls, val: fmt(c.n) })) }) : turn(L('ऑफिस का स्टॉक अभी लोड नहीं हुआ बॉस। होम खोल दूँ, वहाँ दिख जाएगा?', 'The office stock is not loaded yet. Shall I open Home?'), { offer: { hi: '', en: '', run: () => go('home', L('होम खोल दिया।', 'Opened Home.')) }, chips: [chip('Yes', 'haan'), chip('No', 'nahi')] }); }
      return fromSite(`${GV.test(x.t) ? 'gv ' : FFO.test(x.t) ? 'ff ' : ''}total stock`);
    }
    const siteTopic = (k, x) => { S.whoAt = Math.min(S.whoAt, now() - 4 * 60e3); return siteAbout(k, x); };   // the talk is about the site now; "his stock" still works
    const lowSay = (low) => { const n = low.map((c) => c.cls.replace(/^VC\s?/i, 'वी सी ')); return !n.length ? '' : n.length > 3 ? ` ${fmt(n.length)} क्लास का स्टॉक लिमिट से कम है, मँगवा लेना चाहिए।` : ` ${n.length > 1 ? `${n.slice(0, -1).join(', ')} और ${n[n.length - 1]}` : n[0]} का स्टॉक कम है, मँगवा लेना चाहिए।`; };
    const siteAbout = (k, x) => (k === 'stock' ? siteStock(x) : k === 'stockSend' ? fromSite(`${GV.test(x.t) ? 'gv ' : FFO.test(x.t) ? 'ff ' : ''}kisko stock bhejna hai`) : fromSite(`${GV.test(x.t) ? 'gv ' : FFO.test(x.t) ? 'ff ' : ''}total`));

    // ---------------------------------------------------------------- small talk
    const part = () => { const h = new Date(now() + 5.5 * 3600e3).getUTCHours(); return h < 5 ? 'night' : h < 12 ? 'morning' : h < 17 ? 'noon' : h < 21 ? 'evening' : 'night'; };
    const HAIL = { morning: L('गुड मॉर्निंग बॉस!', 'Good morning, Boss!'), noon: L('नमस्ते बॉस!', 'Hello, Boss!'), evening: L('गुड ईवनिंग बॉस!', 'Good evening, Boss!'), night: L('जी बॉस, इतनी रात को भी काम!', 'Yes Boss, still working this late!') };
    function chat(x) {
      const t = x.t, is = (re) => re.test(t);
      if (is(/ (kya kar rahe|kya chal rahe|kya ho rahe|what are you doing|what s up|whats up|kya scene) /)) return lookTurn(L(pick('doing', ['बस बॉस, साइट पर नज़र रखे बैठी थी।', 'कुछ ख़ास नहीं बॉस, आपके एजेंट्स का काम देख रही थी।', 'आपकी साइट ही देख रही थी बॉस।']), 'Just watching the site, Boss.'));
      if (is(/ (kaise ho|kaisi ho|kaise hain aap|how are you|kya haal|theek ho|haan ho) /) && !H.find(x.raw)) return withOffer(L(pick('how', ['मैं बढ़िया हूँ बॉस, आप सुनाइए!', 'एकदम ठीक बॉस। आप कैसे हैं?', 'मस्त हूँ बॉस, आपकी आवाज़ सुनकर और अच्छा लगा।']), 'I am fine, Boss. How are you?'), S.turns < 3 ? lookOffer() : null);
      if (is(/ (main (bhi )?(theek|haan|accha|badhiya|mast)|badhiya|mast|i am fine|sab badhiya|sab haan) /) && x.w.length <= 6) return withOffer(L(pick('fine', ['ये सुनकर अच्छा लगा बॉस।', 'बहुत बढ़िया!']), 'Good to hear, Boss.'), lookOffer());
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
      if (is(/ (phir se|fir se|dobara|repeat|kya kaha|kya bola|sunai nahi|once more|say again) /) && S.last) { const l = S.last; return Object.assign({}, l, { hi: `${pick('rep', ['जी बॉस, फिर से बता रही हूँ।', 'ज़रूर बॉस।'])} ${l.hi}` }); }
      if (x.w.length <= 4 && (is(/ (hi|hii|namaste|namaskar|good morning|good evening|good afternoon|ram ram|suno|sun|salaam|suprabhat) /) || (!x.w.length && x.raw.trim()))) return turn(join(HAIL[part()], L(pick('hi', ['बताइए, क्या देखना है?', 'हुकुम कीजिए।', 'कहिए, क्या चल रहा है?']), 'What would you like to see?')), {});
      return null;
    }

    // ---------------------------------------------------------------- one turn
    const known = (e) => (e && e.tl ? H.team(e.tl.name) : e && e.agents && e.agents.length === 1 ? e.agents[0] : null);
    function which(e, topic) {
      const A = e.agents.slice(0, 4), many4 = e.agents.length;
      return turn(L(`इस नाम के ${many4 > 4 ? 'कई' : fmt(many4)} लोग हैं बॉस। ${A.map((r) => `${nm(r)}${r.tl && !r.direct ? `, ${H.nm(r.tl)} की टीम वाले` : ''}`).join('; ')}। कौन वाले?`, `${many4} people match: ${A.map((r) => `${r.name} (${r.ch}${r.tl && !r.direct ? `, ${r.tl}` : ', direct'})`).join('; ')}. Which one?`), { want: { kind: 'pick', list: A, topic }, rows: A.map((r) => ({ name: `${r.name} · ${r.ch}${r.tl && !r.direct ? ` · ${r.tl}` : ''}`, val: fmt(topic === 'stock' ? r.stock : r.cur) })), chips: A.map((r, i) => chip(`${i + 1}. ${r.name}${A.filter((y) => y.name === r.name).length > 1 ? ` (${r.ch})` : ''}`, `number ${i + 1}`)) });
    }
    const classOf = (t) => (/ (vc ?4|vc ?20|car|jeep|chota|chhota|vi si 4|v c 4) /.test(t) ? 'vc4' : / (commercial|vc ?5|vc ?6|vc ?7|vc ?12|vc ?16|truck|bada|bus|bada wala) /.test(t) ? 'com' : '');
    async function hear(q) {
      const x = words(q); S.turns += 1; S.idle = 0; const want = S.want, offer = S.offer; S.want = null;
      if (BYE.test(x.t) && x.w.length <= 4 && !want) return turn(L(pick('bye', ['ठीक है बॉस, मैं यहीं हूँ। जब चाहें बुला लीजिएगा।', 'ओके बॉस, फिर मिलते हैं।']), 'Okay Boss, call me any time. 👋'), { end: true });
      if (want) { const a = await fill(want, x); if (a) return a; }
      if (offer && isYes(x)) { S.noes = 0; return offer.run(); }
      if (isNo(x) && (offer || x.w.length <= 2)) {
        S.noes += 1; if (S.noes >= 2 || !offer) { S.noes = 0; return turn(L(pick('no2', ['ठीक है बॉस। कुछ और देखना हो तो बोलिए, मैं सुन रही हूँ।', 'कोई बात नहीं बॉस, मैं यहीं हूँ।']), 'Okay. I am listening if you need anything.'), {}); }
        return withOffer(L('अच्छा, ठीक है।', 'Alright.'), S.who && S.told.size && S.told.size < 5 ? lookOffer() : null);
      }
      S.noes = 0;
      const said = chat(x); if (said) return said;
      if (x.w[0] === 'haan' && x.w.length > 1) x.t = ` ${x.w.slice(1).join(' ')} `;
      const topic = topicOf(x.t), scope = SITE.test(x.t) || GV.test(x.t) || FFO.test(x.t) || OFFICE.test(x.t), listy = / (top|kaun|kisko|kiska|kiski|kisne|kiske|list|sabse|agents|tls|inactive|dead|vs|compare|best|excel|aaj|kal|tarikh|tareekh|date|run rate|target|kab|rank|kyc|commission|toll|yaad|remind|briefing|alert|page|settings) /.test(x.t);
      const e = H.find(x.raw);
      if (e && !e.pair && !e.tlPair && !listy) {
        const r = known(e); if (r) { const c = classOf(x.t); return topic === 'stock' && c ? stock(r, c) : topic === 'stock' && / (total|poora|pura|sab|kul) /.test(x.t) ? stock(r, 'all') : about(r, topic); }
        if (e.agents && e.agents.length > 1) return which(e, topic || 'review');
      }
      const cur = whoNow(PRON.test(x.t) ? 10 * 60e3 : 3 * 60e3);
      if (!e && cur && topic && !listy && !scope && (PRON.test(x.t) || x.w.length <= 4)) { const c = classOf(x.t); return topic === 'stock' && c ? stock(cur, c) : about(cur, topic); }
      if (!e && !listy && (topic === 'stock' || topic === 'issuance')) {
        if (scope) return siteTopic(topic, x);
        const un = / (?:([a-z]{3,}) )?([a-z]{3,}) (?:ka|ki|ke) (?:pass |paas )?(?:\w+ )?(?:stock|issuance) /.exec(x.t);
        if (un && !/^(iska|uska|mera|agent|site|abhi|aaj|kal|month|mahine|tag|tags)$/.test(un[2])) { const t = whose(topic); return turn(L('ये नाम मुझे लिस्ट में नहीं मिल रहा बॉस। एक बार पूरा नाम बोलेंगे?', 'I cannot find this name in the list. Could you say the full name?'), { want: t.want }); }
        if (x.w.length <= 6) return whose(topic);
      }
      const it = await H.ask(q); if (it && it.icon !== '🤔') { if (e && known(e)) setWho(known(e)); return after(it, q); }
      return lost(q);
    }
    /** The answer to something he asked. null = the user talks about something else. */
    async function fill(w, x) {
      if (w.kind === 'which') { const c = classOf(x.t); if (c) return stock(w.r, c); if (isYes(x) || / (sab|poora|pura|puri|total|dono|kul|all|both|jo bhi|kuch bhi|everything|mila) /.test(x.t)) return stock(w.r, 'all'); return null; }
      if (w.kind === 'topic') { const k = isYes(x) || / (sab|poora|pura|everything|all) /.test(x.t) ? 'review' : topicOf(x.t); return k && !H.find(x.raw) ? about(w.r, k) : null; }
      if (w.kind === 'pick') {
        const n = / (?:number )?(?:1|one|ek|pehla|pahla|pehle|pahle|first|upar) /.test(x.t) ? 0 : / (2|two|do|doosra|dusra|doosre|dusre|second) /.test(x.t) ? 1 : / (3|three|teen|teesra|tisra|teesre|third) /.test(x.t) ? 2 : / (4|four|char|chaar|chautha|fourth) /.test(x.t) ? 3 : -1;
        if (w.list[n]) return about(w.list[n], w.topic);
        const hit = w.list.filter((r) => String(`${r.name} ${r.tl || ''} ${r.ch}`).toLowerCase().split(/\s+/).some((p) => p.length > 1 && x.raw.includes(` ${p} `) && w.list.filter((y) => `${y.name} ${y.tl || ''} ${y.ch}`.toLowerCase().split(/\s+/).includes(p)).length === 1));
        return hit.length === 1 ? about(hit[0], w.topic) : null;
      }
      if (w.kind === 'whose') {
        const e = H.find(x.raw), r = known(e), k = topicOf(x.t) || w.topic; if (r) return about(r, k === 'review' && w.topic !== 'review' ? w.topic : k); if (e && e.agents && e.agents.length > 1) return which(e, w.topic);
        if (SITE.test(x.t) || GV.test(x.t) || FFO.test(x.t) || OFFICE.test(x.t)) return / haal /.test(x.t) ? lookTurn() : siteTopic(k === 'review' ? w.topic : k, x);
        if (PRON.test(x.t) && whoNow(10 * 60e3)) return about(S.who, w.topic);
      }
      return null;
    }
    /** Nobody spoke for a while → he does, like a person would. null = the talk is over. */
    async function quiet() {
      S.idle += 1; const w = S.want, o = S.offer;
      if (S.idle === 1 && w && w.kind === 'which') { const t = stock(w.r, 'all'); t.hi = `चलिए, पूरा ही बता देती हूँ। ${t.hi}`; S.idle = 1; return t; }
      if (S.idle === 1 && o) return turn(L(pick('nudge', ['बॉस, बता दूँ?', 'सुन रहे हैं बॉस? बोलिए तो बता दूँ।']), 'Shall I go on, Boss?'), { offer: o, chips: [chip('Yes', 'haan'), chip('No', 'nahi')] });
      if (S.idle === 1 && w) return turn(L(pick('nudge2', ['बॉस, नाम बता दीजिए तो मैं देख लूँ।', 'मैं सुन रही हूँ बॉस, बोलिए।']), 'I am listening, Boss.'), { want: w, chips: (S.last && S.last.chips) || [] });
      if (S.idle <= 1) { const x = (H.watch() || []).some((y) => !S.seen.has(y.id)); if (x) return lookTurn(L('वैसे बॉस,', 'By the way:')); }
      return null;
    }
    function greet() {
      S.idle = 0; S.turns = 0; S.noes = 0; const r = whoNow(10 * 60e3);
      if (r) return turn(L(pick('back', [`जी बॉस, बोलिए। ${whoHi(r)} की बात हो रही थी, वही देखें या कुछ और?`, 'हाँ बॉस, मैं सुन रही हूँ।']), 'Yes Boss, I am listening.'), {});
      return turn(join(HAIL[part()], L(pick('greet', ['बताइए, आज क्या देखना है?', 'कहिए, किसका हाल जानना है?', 'मैं तैयार हूँ, बोलिए।']), 'What shall we look at?')), { chips: [chip('What is new', 'kya khabar hai'), chip('Who needs stock', 'kisko stock bhejna hai'), chip('Yesterday', 'kal kitne tag hue'), chip('Top agents', 'top agents')] });
    }
    return { hear, quiet, greet, state: S, findings };
  }
  FF.jarvisTalk = { create, words, isYes: (q) => isYes(words(q)), isNo: (q) => isNo(words(q)) };
})(typeof window !== 'undefined' ? window.FF : null);
