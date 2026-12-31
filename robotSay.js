/* v3.125.1054 — how the robot tells news: like a colleague, in whole Hindi sentences, instead of reading out the text of a notification.
   Every kind of notification, activity and daily report line has its own sentence; an unknown one is only announced, never read letter by letter.
   Plain functions without the page (FF.robotSay), tested in dev/robot-say.test.js. say = spoken (Hindi), head/title = on the board (English). */
(function (root) {
  'use strict';
  const FF = root.FF = root.FF || {};
  const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN'), noEmo = (s) => String(s || '').replace(/^[\s\p{Extended_Pictographic}\uFE0F\u200D]+/u, ''), num = (s) => { const m = String(s || '').replace(/(\d),(?=\d)/g, '$1').match(/\d+(?:\.\d+)?/g); return m ? m.map(Number) : []; };
  let turn = 0; const pick = (L) => L[turn++ % L.length];
  const cap = (s) => String(s || '').replace(/\s+/g, ' ').trim(), short = (s) => (/^(admin|owner|administrator|public-link|anon|scheduler|system)$/i.test(cap(s)) ? '' : cap(s));
  const PAGES = { home: 'होम', stock: 'स्टॉक', tagissued: 'टैग इश्यूएंस', tagrequest: 'टैग रिक्वेस्ट', dispatchplan: 'डिस्पैच प्लानर', performance: 'परफ़ॉर्मेंस', targets: 'टारगेट', mastersearch: 'मास्टर सर्च', complaints: 'शिकायतों', dashboard: 'डैशबोर्ड', trend: 'ट्रेंड', settings: 'सेटिंग', gv: 'जी वी', tolldebit: 'टोल डेबिट', mapping: 'मैपिंग', aianalyst: 'एनालिस्ट' };
  const SHEETS = { eir: 'फ़र्स्ट फ़ॉरवर्ड की शीट', stockdataa: 'स्टॉक की शीट', 'tag assignment': 'टैग असाइनमेंट की शीट' };
  /** "RAHUL 60, MOHIT 20 (📮302001) +2" → [{name, n}] */
  const people = (s) => String(s || '').split(/,\s*/).map((x) => { const m = /^(.+?)\s+(\d[\d,]*)\b/.exec(noEmo(x)); return m ? { name: m[1].trim(), n: num(m[2])[0] } : null; }).filter(Boolean);

  function create({ nm, me = () => '' }) {
    const mine = (u) => !!u && String(u).toLowerCase() === String(me() || '').toLowerCase(), who = (n) => { const s = short(n); return s ? nm(s) : ''; };
    const listOf = (L) => (L.length === 1 ? nm(L[0]) : L.length === 2 ? `${nm(L[0])} और ${nm(L[1])}` : `${nm(L[0])}, ${nm(L[1])} और दूसरों`), spoke = new Map();
    const open = () => pick(['बॉस, ', 'सुनिए बॉस, ', 'बॉस, ']);

    // ---------------------------------------------------------------- 🏷 what was done with tag requests
    const DID = { approved: ['अप्रूव', 'approved'], rejected: ['रिजेक्ट', 'rejected'], dispatched: ['डिस्पैच', 'marked as dispatched'], pending: ['वापस पेंडिंग', 'set back to pending'] };
    /** o: { did, names, total, left, actor, mine } */
    function request(o) {
      const D = DID[o.did], n = o.names.length, whose = n ? `${listOf(o.names)} की` : 'एक', by = o.mine ? 'आपने' : o.actor ? `${nm(o.actor)} ने` : '', en = `${o.mine ? 'You' : o.actor || 'Somebody'} ${D ? D[1] : 'changed'} ${o.many > 1 ? `${fmt(o.many)} requests` : 'the request'}${n ? ` of ${o.names.slice(0, 3).join(', ')}${n > 3 ? ` and ${n - 3} more` : ''}` : ''}${o.total ? ` · ${fmt(o.total)} tags` : ''}`;
      const req = o.many > 1 ? `${n ? `${listOf(o.names)} की ` : ''}${fmt(o.many)} रिक्वेस्ट` : `${whose} रिक्वेस्ट`, tags = o.total ? `${fmt(o.total)} टैग` : ''; let say;
      if (o.did === 'approved') say = by ? pick([`बॉस, ${by} ${req} अप्रूव ${o.many > 1 ? 'कर दी हैं' : o.mine ? 'की थी, वो हो गई है' : 'कर दी है'}।${tags ? ` अब ${tags} भेजने हैं।` : ''}`, `बॉस, ${req} अप्रूव हो गई ${o.many > 1 ? 'हैं' : 'है'}।${tags ? ` उन्हें ${tags} भेजने हैं।` : ''}`, `बॉस, ${req} का काम हो गया है।${tags ? ` ${tags} अप्रूव हो चुके हैं।` : ' अप्रूव हो चुकी है।'}`]) : `बॉस, ${req} अप्रूव हो गई है।${tags ? ` अब ${tags} भेजने हैं।` : ''}`;
      else if (o.did === 'dispatched') say = pick([`बॉस, ${req} डिस्पैच हो गई ${o.many > 1 ? 'हैं' : 'है'}।${tags ? ` ${tags} निकल चुके हैं।` : ''}`, `बॉस, ${n ? `${listOf(o.names)} के` : ''} ${tags || 'टैग'} भेज दिए गए हैं।`]);
      else if (o.did === 'rejected') say = by ? `बॉस, ${by} ${req} रिजेक्ट कर दी है।` : `बॉस, ${req} रिजेक्ट हो गई है।`;
      else if (o.did === 'pending') say = `बॉस, ${req} फिर से पेंडिंग में डाल दी गई है।`;
      else if (o.did === 'deleted') say = `बॉस, ${by ? `${by} ` : ''}${req} हटा दी${by ? ' है' : ' गई है'}।`;
      else say = `बॉस, ${by ? `${by} ` : ''}${req.replace(/रिक्वेस्ट$/, 'रिक्वेस्ट में')} बदलाव ${by ? 'किया' : 'हुआ'} है। वो सेव हो गया है।`;
      if (o.did === 'approved' || o.did === 'rejected') { if (o.left > 0) say += pick([` अभी ${fmt(o.left)} रिक्वेस्ट और बाकी ${o.left > 1 ? 'हैं' : 'है'}।`, ` ${fmt(o.left)} और रिक्वेस्ट आपका इंतज़ार कर रही ${o.left > 1 ? 'हैं' : 'है'}।`]); else if (o.left === 0) say += ' अब कोई रिक्वेस्ट बाकी नहीं है।'; }
      return { say: say.replace(/\s+/g, ' '), title: o.did === 'deleted' ? 'Request deleted' : D ? `Request ${D[1].replace('marked as ', '')}` : 'Request changed', head: o.did === 'deleted' ? en.replace('changed', 'deleted') : en };
    }
    /** Several requests handled one after the other become one sentence. entries: oldest first. */
    function gather(entries) {
      const out = []; for (const a of entries) { const d = a.data, last = out[out.length - 1], p = last && last.data;
        if (d && p && a.action === last.action && a.actor === last.actor && d.did === p.did && d.did && Date.parse(a.at) - Date.parse(last.at) < 5 * 60e3) { last.data = { ...p, names: [...new Set([...(p.names || []), ...(d.names || [])])], total: (p.total || 0) + (d.total || 0), many: (p.many || 1) + (d.many || 1), left: d.left }; last.at = a.at; last.target = a.target; } else out.push({ ...a }); }
      return out;
    }

    // ---------------------------------------------------------------- ⚙ what somebody did on the site (the audit list)
    const ACT = {   // [own: "आपने …", somebody else: "X ने …"] end of the sentence, English end
      settings_update: ['सेटिंग बदली है, वो सेव हो गई है', 'changed the settings'], user_create: ['एक नया यूज़र बनाया है', 'created a user'], user_update: ['एक यूज़र की जानकारी बदली है', 'changed a user'], user_delete: ['एक यूज़र हटा दिया है', 'deleted a user'], password_changed: ['पासवर्ड बदल लिया है', 'changed the password'],
      announcement: ['सबके लिए एक सूचना भेजी है', 'sent an announcement'], backup_export: ['बैकअप डाउनलोड किया है', 'downloaded a backup'], backup_restore: ['बैकअप से पुराना डेटा वापस लाया है', 'restored a backup'], email_test: ['टेस्ट ईमेल भेजा है', 'sent a test email'],
      link_create: ['एक नया लिंक बनाया है', 'created a link'], link_assign: ['लिंक किसी के नाम किया है', 'assigned a link'], link_revoke: ['एक लिंक बंद कर दिया है', 'closed a link'], link_toggle: ['एक लिंक चालू या बंद किया है', 'switched a link'], link_update: ['एक लिंक में बदलाव किया है', 'changed a link'],
      live_assist_request: ['लाइव मदद के लिए कहा है', 'asked for live help'], live_assist_accept: ['लाइव मदद की हाँ कर दी है', 'allowed live help'], live_assist_decline: ['लाइव मदद के लिए मना कर दिया है', 'declined live help'], live_assist_end: ['लाइव मदद बंद कर दी है', 'ended live help'],
      public_tag_form_config: ['रिक्वेस्ट फ़ॉर्म की सेटिंग बदली है', 'changed the request form'], saved_view_created: ['एक लिस्ट सेव की है', 'saved a view'], saved_view_deleted: ['सेव की हुई एक लिस्ट हटा दी है', 'deleted a view'], tag_request_recovered: ['पुरानी रिक्वेस्ट वापस ला दी हैं', 'restored requests'],
      tag_sheet_config: ['शीट की सेटिंग बदली है', 'changed the sheet settings'], tag_sheet_push: ['रिक्वेस्ट शीट में लिखवा दी है', 'wrote requests to the sheet'], tag_sheet_retry_all: ['अटकी हुई रिक्वेस्ट दोबारा शीट में भेजी हैं', 'resent requests to the sheet'], tag_item_lists: ['सामान की लिस्ट बदली है', 'changed the item lists'],
      telegram_config: ['टेलीग्राम की सेटिंग बदली है', 'changed Telegram settings'], telegram_send: ['टेलीग्राम पर मैसेज भेजा है', 'sent a Telegram message'], telegram_test: ['टेलीग्राम का टेस्ट मैसेज भेजा है', 'sent a Telegram test'], telegram_auto: ['टेलीग्राम के अपने आप जाने वाले मैसेज बदले हैं', 'changed automatic Telegram messages'], telegram_chat_link: ['टेलीग्राम जोड़ लिया है', 'connected Telegram'], telegram_chat_off: ['टेलीग्राम हटा दिया है', 'disconnected Telegram']
    };
    /** a: { at, actor, who, action, target, note, data } → { say, title, head } ; say '' = only in the history */
    function audit(a) {
      const own = mine(a.actor), name = short(a.who) || short(a.actor), d = a.data || {};
      if (/^tag_request_(updated|bulk_status|deleted)$/.test(a.action)) { const did = d.did || (a.action === 'tag_request_deleted' ? 'deleted' : ''), S = /(\d+) requests → (\w+)/.exec(a.note || ''); return request({ did: did || (S ? S[2] : ''), names: d.names || [], total: d.total || 0, many: d.many || (S ? Number(S[1]) : 1), left: d.left, actor: name, mine: own }); }
      const A = ACT[a.action]; if (!A) return { say: '', title: 'Activity on the site', head: `${own ? 'You' : name || 'The site'}: ${String(a.action || 'change').replace(/_/g, ' ')}${a.note ? ` · ${a.note}` : ''}` };
      if (!own && !name) return { say: '', title: 'Done automatically', head: `The site ${A[1]}` };
      return { say: `बॉस, ${own ? 'आपने' : `${nm(name)} ने`} ${A[0]}।`, title: own ? 'Done' : 'Activity on the site', head: `${own ? 'You' : name} ${A[1]}${a.target && !/^\d+$/.test(a.target) ? ` · ${a.target}` : ''}` };
    }

    // ---------------------------------------------------------------- 🔔 notifications
    const LIVE = { '🔍': 'साइट पर कुछ ढूँढ रहे हैं', '📄': 'साइट देख रहे हैं', '🪟': 'साइट देख रहे हैं', '👆': 'साइट पर काम कर रहे हैं', '🔽': 'साइट पर काम कर रहे हैं', '✅': 'अभी एक फ़ॉर्म भेज चुके हैं', '📊': 'नंबर देख रहे हैं' };
    const LINK = [[/logged in/i, 'अपने लिंक से लॉगिन कर चुके हैं'], [/failed login/i, 'लॉगिन करने की कोशिश कर रहे हैं, पर नहीं हो पाया'], [/link opened/i, 'ने अपना लिंक खोला है'], [/report opened/i, 'अपनी रिपोर्ट देख रहे हैं'], [/searched|opened result/i, 'अपने लिंक पर कुछ ढूँढ रहे हैं'], [/export/i, 'ने अपनी रिपोर्ट डाउनलोड की है'], [/target/i, 'ने टारगेट सेट किया है'], [/logged out/i, 'अपने लिंक से निकल गए हैं'], [/dispatch/i, 'डिस्पैच देख रहे हैं'], [/./, 'अपना लिंक देख रहे हैं']];
    /** The same person's clicks are told once in ten minutes. */
    const once = (k, say, now) => { const t = spoke.get(k) || 0; if (now - t < 10 * 60e3) return ''; spoke.set(k, now); if (spoke.size > 200) spoke.delete(spoke.keys().next().value); return say; };
    const CLS = (t) => String(t || '').replace(/^VC/i, 'VC');
    function arrival(m) {
      const L = m.rows || [], gv = L.find((r) => /^gv master$/i.test(r.source || r.name)), toll = L.find((r) => /^toll/i.test(r.source || r.name)), rest = L.filter((r) => r !== gv && r !== toll), out = [];
      if (gv && gv.delta > 0) out.push(pick([`जी वी के ${fmt(gv.delta)} नए टैग लगे हैं। आज का टोटल अब ${fmt(gv.now)} हो गया है।`, `जी वी में ${fmt(gv.delta)} टैग और लग गए। आज अब तक ${fmt(gv.now)} हो चुके हैं।`]));
      if (toll) { const amt = /₹\s?([\d,]+)/.exec(toll.sub || ''); out.push(`टोल की ताज़ा रिपोर्ट आ गई है।${amt ? ` उसमें ${fmt(num(amt[1])[0])} रुपये का टोल कटा है।` : ''}`); }
      if (rest.length) { const names = rest.slice(0, 2).map((r) => SHEETS[String(r.source || r.name).toLowerCase()] || 'शीट'); out.push(`${[...new Set(names)].join(' और ')} में नया डेटा आ गया है।`); } return out.length ? `बॉस, ${out.join(' ')}` : '';
    }
    function note(x, now = Date.now()) {
      const m = x.meta || {}, t = noEmo(x.title), body = String(x.body || ''), ic = (/^\s*(\p{Extended_Pictographic})/u.exec(String(x.title || '')) || [])[1] || '', n = num(t)[0], tail = cap(t.split(' · ').slice(1).join(' · ')), out = (say, o) => ({ say, ...o });
      // tag requests
      if (x.type === 'request') {
        if (/has been sent/i.test(t)) return out('', { quiet: true });   // the same request also comes as the admin's own notification
        const P = people((/tags — (.+)$/.exec(body) || [])[1]), names = (Array.isArray(m.names) && m.names.length ? m.names : P.map((p) => p.name)).slice(0, 12), total = m.total || num((/·\s*([\d,]+) tags/.exec(body) || [])[1])[0] || P.reduce((s, p) => s + p.n, 0), by = tail || '', own = mine(m.username);
        if (/edit/i.test(t)) { const e = /^(.+?): (.+?) — /.exec(body); return out(`बॉस, ${e && short(e[1]) ? `${nm(e[1])} ने ` : ''}${e ? `${nm(e[2])} की ` : 'एक '}रिक्वेस्ट में बदलाव ${e && short(e[1]) ? 'किया' : 'हुआ'} है। एक बार देख लीजिए।`); }
        if (/duplicate/i.test(t)) return out(`बॉस, ध्यान दीजिए। ${who(by) ? `${who(by)} ने ` : ''}${names.length ? `${listOf(names)} की ` : ''}रिक्वेस्ट दोबारा भेज दी है। अप्रूव करने से पहले देख लीजिए।`);
        if (own) return out(`बॉस, आपकी रिक्वेस्ट लग गई है।${names.length ? ` ${listOf(names)} के लिए ${total ? `${fmt(total)} टैग` : 'सामान'} माँगे हैं।` : ''} अब बस अप्रूव करनी है।`);
        return out(pick([`${open()}${who(by) ? `${who(by)} ने` : 'किसी ने'} अभी एक रिक्वेस्ट भेजी है।${names.length ? ` ${listOf(names)} को ${total ? `${fmt(total)} टैग` : 'सामान'} चाहिए।` : ''} देखकर अप्रूव कर दीजिए।`, `बॉस, अभी एक रिक्वेस्ट आई है। ${names.length ? `${listOf(names)} को ${total ? `${fmt(total)} टैग` : 'सामान'} चाहिए` : 'टैग चाहिए'}${who(by) ? `, ${who(by)} ने भेजी है` : ''}।`]));
      }
      if (/waiting for approval/i.test(t)) return out(`बॉस, ${fmt(n || 1)} रिक्वेस्ट काफ़ी देर से आपका इंतज़ार कर रही ${n > 1 ? 'हैं' : 'है'}। समय मिले तो देख लीजिए।`);
      if (m.dataArrival) return out(arrival(m)); 
      if (m.source === 'stock-out') { const R = ((m.alertCard || {}).rows || []).map((r) => String(r.name || '').split(' · ')[0]).filter(Boolean); return out(`बॉस, ${R.length ? `${listOf(R)} का` : 'कुछ एजेंट का'} स्टॉक ख़त्म हो गया है। इन्हें टैग भेजने होंगे।`); }
      if (m.source === 'eir-late') return out('बॉस, फ़र्स्ट फ़ॉरवर्ड का आज का डेटा अभी तक नहीं आया है। एक बार शीट देख लीजिए।');
      if (m.source === 'new-agents') { const one = /New agent in Sheet4 · (.+)$/.exec(t); return out(one ? `बॉस, एक नए एजेंट जुड़े हैं, ${nm(one[1])}।` : `बॉस, ${fmt(n || 1)} नए एजेंट जुड़े हैं।`); }
      if (m.source === 'entity-update' && m.entityName) {
        const tags = Array.isArray(m.tags) ? m.tags.filter((g) => g && g.cls) : [], N = nm(m.entityName), tl = m.entityKind === 'tl', c = tags.reduce((s, g) => s + (Number(g.comm) || 0), 0), cnt = tags.length || num(tail)[0] || 1, st = /Stock ([+-]?[\d,]+), now ([\d,]+)/.exec(body);
        if (/stock update/i.test(t)) { const d = st ? num(st[1])[0] : 0, less = st && /^-/.test(st[1]); return out(d ? `बॉस, ${N}${tl ? ' की टीम' : ''} ${less ? `का स्टॉक ${fmt(d)} टैग कम हुआ है` : `को ${fmt(d)} टैग मिले हैं`}। अब ${fmt(num(st[2])[0])} बचे हैं।` : ''); }
        const kind = tags.length === 1 ? { Replacement: ' रिप्लेसमेंट', Chassis: ' चेसिस वाला' }[tags[0].type] || '' : '', same = tags.length && tags.every((g) => g.cls === tags[0].cls);
        return out(pick([`बॉस, ${N}${tl ? ' की टीम' : ''} ने अभी ${cnt === 1 ? 'एक' : fmt(cnt)}${same ? ` ${CLS(tags[0].cls)} का` : ''}${kind} टैग ${cnt === 1 ? 'लगाया है' : 'लगाए हैं'}।`, `बॉस, ${N}${tl ? ' की टीम' : ''} के ${cnt === 1 ? 'एक' : fmt(cnt)}${kind} टैग और लग गए${same ? `, ${CLS(tags[0].cls)} के` : ''}।`]) + (c > 0 ? ` कमीशन ${fmt(c)} रुपये बना।` : ''));
      }
      if (x.routeKey === 'entityUpdate' || /more direct agent/i.test(t)) return out(`बॉस, ${fmt(n || 1)} और एजेंट के टैग लगे हैं। पूरी लिस्ट बोर्ड पर है।`);
      // people on the site
      if (m.live) { const [w] = t.split(' · '); return out(once(`live:${w}`, `बॉस, ${who(w) || 'कोई'} ${LIVE[ic] || 'साइट पर हैं'}।`, now)); }
      if (m.personalLinkId) { const L = LINK.find((r) => r[0].test(tail))[1], w = nm(t.split(' · ')[0]); return out(once(`link:${m.personalLinkId}:${/failed|export|target/i.test(tail) ? tail : ''}`, `बॉस, ${w} ${L}।`, now)); }
      if (/Tag Request form open|Employee Tag Request link opened/i.test(t)) { const w = m.employeeName || ''; return out(once(`form:${w || m.publicSessionId}`, w ? `बॉस, ${nm(w)} ने रिक्वेस्ट का फ़ॉर्म खोला है। शायद कोई रिक्वेस्ट आने वाली है।` : 'बॉस, किसी ने रिक्वेस्ट का फ़ॉर्म खोला है।', now)); }
      if (/opened a page/i.test(t)) { const w = (/^(.+?) opened "/.exec(body) || [])[1], pg = PAGES[String(m.page || '').toLowerCase()]; return out(once(`page:${w}`, `बॉस, ${who(w) || 'किसी'} ने ${pg ? `${pg} वाला पेज` : 'एक पेज'} खोला है।`, now)); }
      if (/barcode scan/i.test(t)) return out(`बॉस, ${m.employeeName ? `${nm(m.employeeName)} ने ` : ''}${fmt(m.count || n)} बारकोड स्कैन किए हैं।`);
      if (x.type === 'search') return out(once(`s:${m.username}`, `बॉस, ${who(m.name || m.username) || 'कोई'} साइट पर कुछ ढूँढ रहे हैं।`, now)); if (x.type === 'click') return out(once(`c:${m.username}`, `बॉस, ${who(m.name || m.username) || 'कोई'} साइट पर काम कर रहे हैं।`, now));
      if (x.type === 'login') return out(mine(m.username) || String(x.target || '').startsWith('user:') ? '' : `बॉस, ${who((/^(.+?) logged in/.exec(body) || [])[1] || m.username) || 'कोई'} ने अभी लॉगिन किया है।`);
      if (/Login from a new IP/i.test(t)) return out(`बॉस, ध्यान दीजिए। ${who(t.split('— ')[1]) || 'आपके अकाउंट'} ${who(t.split('— ')[1]) ? 'का अकाउंट' : 'में'} किसी और जगह से ${who(t.split('— ')[1]) ? 'खुला है' : 'लॉगिन हुआ है'}। अगर ये आप नहीं हैं, तो पासवर्ड बदल दीजिए।`);
      if (x.type === 'signup') return out(`बॉस, ${m.name ? nm(m.name) : 'किसी'} ने नया अकाउंट बनाया है। आप अप्रूव करेंगे तभी वो अंदर आ पाएँगे।`);
      if (/Password reset request/i.test(t)) return out(`बॉस, ${who(m.name || m.username) || 'एक यूज़र'} अपना पासवर्ड भूल गए हैं। उनका पासवर्ड बदलना है।`); if (/Password changed/i.test(t)) return out(mine(m.username) || !m.username ? 'बॉस, आपका पासवर्ड बदल गया है।' : `बॉस, ${nm(m.username)} ने अपना पासवर्ड बदल लिया है।`);
      if (/Profile updated/i.test(t)) return out(mine(m.username) ? '' : `बॉस, ${nm(m.name || m.username)} ने अपनी जानकारी बदली है।`); if (x.type === 'location') return out(`बॉस, ${who(m.username) || 'एक यूज़र'} ने अपनी लोकेशन भेजी है।`);
      if (/New user created|User updated|User deleted|Settings changed|Settings update|Settings reset/i.test(t)) return out('', { quiet: true });   // told from the activity list
      // figures and reminders
      if (m.band) return out(`बॉस, VC4 का स्टॉक ${m.band === 'red' ? 'बहुत कम रह गया' : 'कम हो रहा'} है। अभी की रफ़्तार से करीब ${fmt(m.cover)} दिन चलेगा।`);
      if (m.parcelBack) { const N = Number(m.count) || 1, nmz = (Array.isArray(m.names) ? m.names : []).filter(Boolean); return out(N === 1 ? `बॉस, ${nmz[0] ? `${nm(nmz[0])} का` : 'एक'} पार्सल वापस आ रहा है${m.courier ? `, ${m.courier} से` : ''}। टैग रिक्वेस्ट में "Send again" दबाकर दोबारा भेज सकते हैं।` : `बॉस, ${fmt(N)} पार्सल वापस आ रहे हैं${nmz[0] ? `, जिनमें ${nm(nmz[0])} का भी है` : ''}। टैग रिक्वेस्ट में "Coming back" दबाकर देख लीजिए।`); }
      if (m.sheetProblem) return out(`बॉस, ${m.name || 'एक'} शीट पढ़ने में दिक्कत आ रही है। साइट खुद दोबारा कोशिश कर रही है, डेटा स्टेटस में देख लीजिए।`);
      if (m.idleStock) { const N = Number(m.count) || 1, T = (Array.isArray(m.tls) ? m.tls : []).filter((t) => t && t.tl); return out(`बॉस, ${fmt(N)} ${N === 1 ? 'एजेंट' : 'एजेंट्स'} के पास पार्सल पहुँचे 7 दिन से ज़्यादा हो गए, पर तब से एक भी टैग नहीं बिका${T[0] ? `। सबसे ज़्यादा TL ${nm(T[0].tl)} की टीम में हैं` : ''}। टैग रिक्वेस्ट में "No sale 7+ days" दबाकर देख लीजिए।`); }
      if (m.agentsQuiet) { const N = Number(m.count) || 1, T = (Array.isArray(m.tls) ? m.tls : []).filter((t) => t && t.tl); return out(`बॉस, ${fmt(N)} रेगुलर ${N === 1 ? 'एजेंट ने' : 'एजेंट्स ने'} 3 दिन से एक भी टैग नहीं किया${T[0] ? `। सबसे ज़्यादा TL ${nm(T[0].tl)} की टीम में हैं (${fmt(T[0].n)})` : ''}। एक बार कॉल करवा लीजिए।`); }
      if (m.stockForecast) { const L = (Array.isArray(m.items) ? m.items : []).filter(Boolean); const x = L[0] || {}; return out(`बॉस, ${x.ch === 'gv' ? 'GV' : 'FF'} का ${x.name || 'स्टॉक'} लगभग ${fmt(Math.max(1, Number(x.days) || 1))} दिन में खत्म हो जाएगा${L.length > 1 ? `, और ${fmt(L.length - 1)} स्टॉक भी 10 दिन से कम का है` : ''}। ऑर्डर का टाइम है।`); }
      if (m.tollLate) return out(`बॉस, टोल का डेटा ${fmt(m.hours)} घंटे से नहीं आया है। टोल वाली स्क्रिप्ट एक बार देख लीजिए।`);
      if (x.type === 'digest') return out(`बॉस, आज की रिपोर्ट तैयार है।${m.ffMtd !== undefined ? ` इस महीने फ़र्स्ट फ़ॉरवर्ड के ${fmt(m.ffMtd)} और जी वी के ${fmt(m.gvMtd)} टैग हो चुके हैं।` : ''}`);
      if (Array.isArray(m.champions) && m.champions[0]) return out(`बॉस, पिछले महीने के चैंपियन ${nm(m.champions[0].name)} हैं, ${fmt(m.champions[0].total)} टैग के साथ। उन्हें बधाई दे दीजिए।`); if (x.type === 'monthly') return out('बॉस, पिछले महीने की पूरी रिपोर्ट तैयार है। डैशबोर्ड पर देख सकते हैं।');
      if (/target miss/i.test(t)) return out(`बॉस, आधा महीना निकल गया है और हम टारगेट से पीछे हैं।${m.totalTarget ? ` ${fmt(m.totalTarget)} में से ${fmt(m.achieved)} ही हुए हैं।` : ''}`); if (/Inactive users/i.test(t)) return out(`बॉस, ${fmt(n)} यूज़र काफ़ी दिनों से साइट पर नहीं आए हैं।`);
      if (/0 issuance so far/i.test(t)) return out('बॉस, आज अभी तक एक भी टैग नहीं दिख रहा है। हो सकता है शीट अपडेट न हुई हो।'); if (/Sharp drop/i.test(t)) return out(`बॉस, आज काम बहुत कम हुआ है। अभी तक ${fmt(m.today)} टैग लगे हैं, जबकि रोज़ करीब ${fmt(m.prevAvg)} लगते हैं।`);
      if (/(Agent|TL) anomaly/i.test(t)) { const tl = /^TL/i.test(t), f = (/^(.+?) \(/.exec(body) || [])[1]; return out(`बॉस, आज ${fmt(m.count || n)} ${tl ? 'टीमों' : 'एजेंट'} का काम अचानक गिर गया है।${f ? ` इनमें ${nm(f)}${tl ? ' की टीम' : ''} भी है।` : ''}`); }
      if (/silent for/i.test(t)) return out(Number(m.count || n) === 1 ? `बॉस, एक एजेंट ${fmt(m.days)} दिन से चुप है। उसे एक फ़ोन कर लेना चाहिए।` : `बॉस, ${fmt(m.count || n)} एजेंट ${fmt(m.days)} दिन से चुप हैं। इन्हें एक फ़ोन कर लेना चाहिए।`); if (/Due follow-ups/i.test(t)) return out(`बॉस, आज ${fmt(m.count || n)} लोगों से बात करनी थी। याद दिला रहा हूँ।`);
      if (m.schedule) return out(/[\u0900-\u097f]/.test(body) ? `बॉस, आपने याद दिलाने को कहा था। ${body}` : 'बॉस, आपने एक बात याद दिलाने को कहा था। वो बोर्ड पर लिखी है।');
      if (m.announce) return out(mine(m.by) ? '' : `बॉस, ${who(tail) || 'ऑफ़िस'} की तरफ़ से एक सूचना है। बोर्ड पर पढ़ लीजिए।`); if (/Toll Tags imported/i.test(t)) return out('बॉस, टोल की ताज़ा रिपोर्ट आ गई है।'); if (/backup is old/i.test(t)) return out(`बॉस, बैकअप लिए हुए ${fmt(m.ageDays || n)} दिन हो गए हैं। एक नया बैकअप ले लीजिए।`);
      if (/entries are stuck|Sheet entry unconfirmed/i.test(t)) return out('बॉस, अप्रूव की हुई रिक्वेस्ट शीट में नहीं लिख पाई। एक बार टैग रिक्वेस्ट पेज देख लीजिए।'); if (/duplicate row/i.test(t)) return out(`बॉस, रिक्वेस्ट वाली शीट में ${fmt(n)} लाइन दो बार लिख गई हैं। देख लीजिए।`); if (/can be recovered|restored|recovery/i.test(t)) return out(`बॉस, ${n ? `${fmt(n)} पुरानी रिक्वेस्ट` : 'पुराने डेटा'} के बारे में एक सूचना है। बोर्ड पर देख लीजिए।`);
      if (/Live Assist/i.test(t)) return out(/allowed/i.test(t) ? 'बॉस, लाइव मदद शुरू हो गई है।' : /declined/i.test(t) ? 'बॉस, उन्होंने लाइव मदद के लिए मना कर दिया है।' : 'बॉस, लाइव मदद की बात आई है।'); if (m.smart || x.routeKey === 'smartAlert' || /Action Required/i.test(t)) return out('बॉस, आज कुछ बातों पर ध्यान देना है। मैंने बोर्ड पर लिख दी हैं।');
      return out(x.type === 'alert' ? 'बॉस, एक ज़रूरी बात है। बोर्ड पर लिखी है, एक नज़र डाल लीजिए।' : 'बॉस, अभी एक सूचना आई है। बोर्ड पर देख लीजिए।');
    }

    // ---------------------------------------------------------------- 📊 the server's daily lines and the alerts of the operations module
    const row0 = (r) => { const s = String((r && r.name) || ''), tl = /^TL\s/i.test(s); return { name: s.replace(/^TL\s+/i, '').replace(/\s*\(TL [^)]*\)/g, '').split(' · ')[0].trim(), v: num(r && r.val), pct: (/([+-−–]?)\s?(\d+(?:\.\d+)?)%/.exec(String((r && r.val) || '')) || [])[2], tl }; };
    function feed(key, title, rows) {
      const k = String(key).replace(/^srv:/, '').split(':')[0], r = row0((rows || [])[0]), N = r.name ? nm(r.name) : '', v = r.v, t = num(title), T = N ? `${N} की टीम` : '';
      const S = {
        day: () => `बॉस, पिछले दिन कुल ${fmt(t[1] || t[0])} टैग लगे।${N && v.length ? ` सबसे आगे ${N} रहे।` : ''}`, rr: () => `बॉस, अभी हम रोज़ करीब ${fmt(t[0])} टैग लगा रहे हैं। इसी रफ़्तार से महीना ${fmt(t[1])} तक जाएगा।`, high: () => `बॉस, अच्छी ख़बर है। ${N} पिछले महीने से बहुत आगे चल रहे हैं${r.pct ? `, करीब ${fmt(r.pct)} प्रतिशत ज़्यादा` : ''}।`, low: () => `बॉस, ${N} का काम पिछले महीने से कम हो गया है${r.pct ? `, करीब ${fmt(r.pct)} प्रतिशत` : ''}। इनसे बात कर लीजिए।`,
        tlhigh: () => `बॉस, ${T} इस महीने बहुत अच्छा कर रही है।`, tllow: () => `बॉस, ${T} इस महीने पीछे चल रही है। उनसे वजह पूछ लीजिए।`, rec: () => `बॉस, ${N} ने अपना रिकॉर्ड तोड़ दिया है! एक दिन में ${fmt(v[0])} टैग लगाए।`, mile: () => `बॉस, ${N} ने इस महीने ${fmt(v[0])} टैग पूरे कर लिए हैं। शाबाशी तो बनती है।`, back: () => `बॉस, ${N} ${fmt(v[0])} दिन बाद फिर से काम पर लौट आए हैं।`, new: () => `बॉस, ${N} ने अपना पहला टैग लगा दिया है। नए एजेंट हैं।`,
        inactive: () => `बॉस, ${fmt(t[0])} एजेंट ने इस महीने एक भी टैग नहीं लगाया है।`, smile: () => `बॉस, मुबारक हो! इस महीने हमने ${fmt(t[0])} टैग पार कर लिए हैं।`, ffgv: () => `बॉस, इस महीने फ़र्स्ट फ़ॉरवर्ड के ${fmt(t[0])} और जी वी के ${fmt(t[1])} टैग हुए हैं।`, stbig: () => `बॉस, सबसे ज़्यादा स्टॉक ${N} के पास है, ${fmt(v[0])} टैग।`, stlow: () => `बॉस, ${N} का स्टॉक ख़त्म होने वाला है। सिर्फ़ ${fmt(v[0])} टैग बचे हैं, जल्दी भेज दीजिए।`, stzero: () => `बॉस, ${N} बिना स्टॉक के काम कर रहे हैं। इन्हें आज ही टैग भेजने चाहिए।`, stdead: () => `बॉस, ${N} के पास ${fmt(v[0])} टैग पड़े हैं, पर इस महीने एक भी नहीं लगाया।`, stold: () => `बॉस, ${N} के पास ${fmt(v[0])} दिन पुराना स्टॉक पड़ा है।`, stslow: () => `बॉस, ${N} के पास स्टॉक तो है, पर काम धीमा चल रहा है।`, sttl: () => `बॉस, टीमों में सबसे ज़्यादा स्टॉक ${T} के पास है।`,
        week: () => `बॉस, पिछले सात दिनों में ${fmt(t[1])} टैग लगे हैं।`, wkup: () => `बॉस, इस हफ़्ते सबसे तेज़ ${N} रहे।`, wkdn: () => `बॉस, इस हफ़्ते ${N} का काम सबसे ज़्यादा कम हुआ है।`, need: () => (/Crossed/i.test(title) ? 'बॉस, हम पिछले महीने का आँकड़ा पार कर चुके हैं!' : `बॉस, पिछले महीने से आगे निकलने के लिए रोज़ ${fmt(t[1])} टैग चाहिए।`), anom0: () => `बॉस, ${fmt(t[1] || t[0])} एजेंट रोज़ काम करते थे, पर पिछले दिन एक भी टैग नहीं लगाया।`, anomup: () => `बॉस, ${N} के टैग अचानक बहुत बढ़ गए हैं। एक बार देख लीजिए।`, anomtl: () => `बॉस, ${T} का काम अचानक गिर गया है।`,
        best: () => (/Record/i.test(title) ? 'बॉस, रिकॉर्ड बन गया! पिछला दिन अब तक का सबसे अच्छा दिन रहा।' : 'बॉस, पिछला दिन इस महीने का सबसे अच्छा दिन रहा।'), badges: () => `बॉस, आज का बैज ${N} को जाता है।`, gvlive: () => `बॉस, आज अब तक जी वी के ${fmt(t[0])} टैग लग चुके हैं।`, disp: () => `बॉस, पिछले डिस्पैच में ${fmt(t[t.length - 1])} टैग भेजे गए थे।`, stock: () => `बॉस, अभी कुल ${fmt(t[0])} टैग का स्टॉक है।`, kyc: () => `बॉस, इस महीने फ़र्स्ट फ़ॉरवर्ड का फ़ुल के वाई सी ${fmt(t[0])} प्रतिशत है और जी वी का ${fmt(t[1])} प्रतिशत।`, kyclow: () => `बॉस, ${N} टैग तो अच्छे लगा रहे हैं, पर उनका के वाई सी कम है।`, kycbest: () => `बॉस, के वाई सी में सबसे अच्छा काम ${N} का है।`, kyctl: () => `बॉस, के वाई सी में ${T} सबसे पीछे है।`, inatl: () => `बॉस, ${/TL (.+?): (\d+)/.test(title) ? `${nm(RegExp.$1)} की टीम के ${fmt(RegExp.$2)} एजेंट` : 'एक टीम के कई एजेंट'} इस महीने बंद पड़े हैं।`,
        spot: () => { const q = /#(\d+) (.+?)(?: \(TL|\s·|$)/.exec(title); return q ? `बॉस, इस महीने ${fmt(q[1])} नंबर पर ${nm(q[2])} चल रहे हैं।` : ''; }, tlspot: () => { const q = /TL (.+?) · \S+: ([\d,]+)/.exec(title); return q ? `बॉस, ${nm(q[1])} की टीम ने इस महीने ${fmt(num(q[2])[0])} टैग लगाए हैं।` : ''; }, cls: () => { const q = /(VC\d+\+?).*: (.+?) \(([\d,]+)\)/.exec(title); return q ? `बॉस, ${q[1]} में सबसे आगे ${nm(q[2])} हैं, ${fmt(num(q[3])[0])} टैग के साथ।` : ''; }, clstl: () => { const q = /(VC\d+\+?).*: (.+)$/.exec(title); return q ? `बॉस, ${q[1]} में सबसे आगे ${nm(q[2])} की टीम है।` : ''; }, mix: () => `बॉस, इस महीने के टैग में ${fmt(t[1])} प्रतिशत VC4 हैं।`, champ: () => (N ? `बॉस, इस महीने के चैंपियन बोर्ड पर हैं।` : ''), todo: () => `बॉस, आज के ${fmt((rows || []).length || t[0])} ज़रूरी काम मैंने लिख दिए हैं। एक-एक करके निपटा लेते हैं।`
      }[k];
      try { const s = S ? S() : ''; return /NaN|undefined/.test(s) || (/⟪⟫/.test(s)) ? '' : s; } catch { return ''; }
    }
    /** x: an alert of opsBrain.js */
    function ops(x) {
      const a = x.ag || {}, N = nm((x.a && x.a.name) || a.name || ''), z = {
        nostock: `बॉस, ${N} के पास एक भी टैग नहीं बचा है। इन्हें तुरंत स्टॉक भेजना होगा।`, lowcover: `बॉस, ${N} के पास सिर्फ़ ${fmt(a.stock)} टैग बचे हैं, जो एक दो दिन ही चलेंगे। जल्दी भेज दीजिए।`, deadstock: `बॉस, ${N} के पास ${fmt(a.stock)} टैग पड़े हैं, पर इस महीने एक भी नहीं लगाया। एक बार फ़ोन कर लीजिए।`, lowissue: `बॉस, ${N} के पास स्टॉक बहुत है, पर काम बहुत धीमा चल रहा है।`, crash: `बॉस, ${N} का काम पिछले तीन दिन से अचानक गिर गया है। उनसे पूछ लीजिए क्या हुआ।`, stale: 'बॉस, टैग का डेटा पुराना हो गया है, नया अभी तक नहीं आया। शीट एक बार देख लीजिए।', degrowth: `बॉस, ${N} इस बार पिछले महीने से पीछे चल रहे हैं। एक बार बात कर लीजिए।`, growth: `बॉस, ${N} बहुत अच्छा काम कर रहे हैं, ${fmt(a.cur)} टैग लगा चुके हैं। उनकी तारीफ़ कर दीजिए।` };
      return z[x.type] || 'बॉस, एक बात पर ध्यान देना है। बोर्ड पर देख लीजिए।';
    }
    /** The same news as a few facts, for the short account after a quiet time (robotMind.js digest). */
    function brief(x) {
      const m = x.meta || {}, t = noEmo(x.title); if (x.type === 'request' && !/edit/i.test(t)) { const P = people((/tags — (.+)$/.exec(x.body || '') || [])[1]), names = (Array.isArray(m.names) && m.names.length ? m.names : P.map((p) => p.name)).slice(0, 12); return { k: 'req', names, many: Number(m.agents) || names.length || 1 }; }
      if (m.dataArrival) { const g = (m.rows || []).find((r) => /^gv master$/i.test(r.source || r.name)); return g ? { k: 'gv', n: g.delta, now: g.now } : { k: 'data' }; } if (m.source === 'stock-out') return { k: 'out', names: ((m.alertCard || {}).rows || []).map((r) => String(r.name || '').split(' · ')[0]).filter(Boolean) };
      if (m.source === 'entity-update' && m.entityName && !/stock update/i.test(t)) return { k: 'tags', names: [m.entityName], n: Array.isArray(m.tags) && m.tags.length ? m.tags.length : num(t.split(' · ').slice(1).join(' '))[0] || 1 }; return { k: 'other' };
    }
    return { note, audit, gather, feed, ops, brief };
  }
  /** Agents carry a short sign behind the name, to tell people of one name apart (PRAKHAR SINGH US, AMAN KUMAR APS): it is said letter by letter.
   *  Signs without a vowel (NH, KT) can be no word; those with one are listed, so that Das, Ali or Rao stay names. */
  const SIGN = /^(aps|us|am|as|toc|ab|ak|ag|al|av|agr|um|ada|ob|ic|io|ap|up|ml|ib|eb|oc|ot|ut)$/;
  const spell = (name) => { const w = String(name || '').replace(/[-_/.]+/g, ' ').split(/\s+/).filter(Boolean); return w.map((x, i) => { const l = x.toLowerCase(); return i && /^[a-z]{2,5}$/.test(l) && (i === w.length - 1 || l === 'aps') && !/^(md|ltd|pvt|mr|mrs|dr)$/.test(l) && (SIGN.test(l) || !/[aeiouy]/.test(l)) ? l.toUpperCase().split('').join(' ') : x; }).join(' '); };
  /** Does the robot tell the news aloud here? Then the bell and the push voice keep quiet: one voice, each piece of news once. */
  const talks = () => {
    try { if (FF.mascot && FF.mascot.talks) return FF.mascot.talks(); const u = FF.auth && FF.auth.user; if (!u || u.role !== 'admin') return false; const c = JSON.parse(localStorage.getItem('ff_mascot_v1') || '{}'); return c.on !== false && c.sound === true && c.updates !== false; } catch { return false; }
  };
  const line = (item) => { try { return create({ nm: (n) => spell(n).toLowerCase().replace(/\b\p{L}/gu, (c) => c.toUpperCase()), me: () => (FF.auth && FF.auth.user && FF.auth.user.username) || '' }).note(item).say; } catch { return ''; } };
  FF.robotSay = { create, talks, line, spell };
})(typeof window !== 'undefined' ? window : globalThis);
