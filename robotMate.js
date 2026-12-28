/* 🤝 v3.125.1058 — the robot as a colleague: it has an opinion (what comes first and why), it sees what he got done, and in the evening it
   talks about the day in a few sentences. Plain functions (FF.robotMate), tested in dev/robot-mate.test.js; robotPlus.js brings the figures.
   Every sentence stands on a figure of the site: no praise without work, no opinion without a reason. */
(function (root) {
  'use strict';
  const FF = root.FF = root.FF || {}, HOUR = 3600e3, fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-IN'), up = (s) => String(s || '').replace(/\s+/g, ' ').trim().toUpperCase();
  const words = (q) => ` ${String(q || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;
  /** 'opinion' for "tumhari kya raay hai", "pehle kya karu"; 'day' for "aaj ka din kaisa raha"; else '' */
  function asks(q) {
    const t = words(q);
    if (/ (aaj|din|day) /.test(t) && / (kaisa|kaisi) (raha|rahaa|gaya|gayaa|tha|gya) /.test(t) && !/ (stock|issuance|kaam|kam) /.test(t)) return 'day';
    if (/ (tumhari|tumhaari|aapki|apki|teri|tumhare|tumhaare|aapke|apke) (kya )?(raay|ray|raai|rai|salah|salaah|hisab|hisaab|khayal) /.test(t) || / (raay|raai|salah|salaah) (do|dijiye|batao|kya) /.test(t)) return 'opinion';
    if (/ (pehle|pahle|sabse pehle|sabse pahle|ab|aaj|abhi) (main |mai |mujhe )?(kya|konsa kaam|kaunsa kaam) (karu|karun|karoon|kare|karna chahiye|karna hai) /.test(t) || / (kahan|kaha|kahaan) se (shuru|suru) (karu|karun|kare) /.test(t)) return 'opinion'; return '';
  }
  const CALL = { out: ['उनका स्टॉक ख़त्म है और काम चालू है', 'no stock, but working'], low: ['उनका स्टॉक जल्दी ख़त्म हो जाएगा', 'stock ends soon'], stopped: ['पिछले महीने अच्छा काम था, इस महीने एक भी टैग नहीं लगा', 'worked last month, nothing this month'], drop: ['उनका काम पिछले महीने से काफ़ी कम हो गया है', 'far fewer tags than last month'], idle: ['उनके पास टैग पड़े हैं पर काम नहीं हो रहा', 'tags lie unused'], kyc: ['उनके टैग में के वाई सी बहुत कम पूरी हो रही है', 'very low full KYC'] };
  const who = (x, nm) => `${x.kind === 'tl' || x.agents ? 'टी एल ' : ''}${nm(x.name)}`;
  /**
   * What he should do, the weightiest first. x: { now, pend: [{ name, at }], open: [names with an open request], out: [{ name, rate, send, agents }], calls: [{ name, kind, k }], nm }
   * → [{ k, name, why (Hindi), next (Hindi, as a second step), en, act }]
   */
  function steps(x) {
    const out = [], nm = x.nm, busy = new Set((x.open || []).map(up)), P = [...(x.pend || [])].sort((a, b) => a.at - b.at), old = P[0], h = old ? (x.now - old.at) / HOUR : 0;
    if (old) out.push({ k: 'req', w: h >= 20 ? 100 : 60, name: old.name, why: P.length > 1 ? `पहले रिक्वेस्ट निपटा लीजिए। ${fmt(P.length)} रुकी हुई हैं${h >= 20 ? `, और ${nm(old.name)} की तो ${h >= 44 ? `${fmt(h / 24)} दिन से` : 'कल से'} रुकी है` : ''}। जब तक आप हाँ नहीं करेंगे, टैग निकलेंगे नहीं।` : `पहले ${nm(old.name)} की रिक्वेस्ट देख लीजिए${h >= 20 ? `, वो ${h >= 44 ? `${fmt(h / 24)} दिन से` : 'कल से'} रुकी है` : ''}। आपके हाँ करते ही टैग निकल पाएँगे।`, next: P.length > 1 ? `${fmt(P.length)} रिक्वेस्ट निपटा दीजिए` : `${nm(old.name)} की रिक्वेस्ट देख लीजिए`, en: `${fmt(P.length)} request${P.length > 1 ? 's' : ''} waiting${h >= 20 ? `, the oldest since ${Math.max(1, Math.round(h / 24))} day${h >= 36 ? 's' : ''}` : ''}`, act: { t: `🏷️ Requests (${fmt(P.length)})`, k: 'ask', v: 'pending request dikhao' } });
    const o = (x.out || []).find((s) => !busy.has(up(s.name)));   // somebody whose request is already on its way is no advice
    if (o) out.push({ k: 'out', w: o.rate >= 3 ? 80 : 50, name: o.name, why: `पहले ${who(o, nm)} को स्टॉक भेजिए। ${o.rate >= 1.5 ? `रोज़ करीब ${fmt(o.rate)} टैग लगाते हैं` : 'काम चालू है'}, और अभी उनके पास एक भी टैग नहीं है। यानी काम रुका पड़ा है।`, next: `${who(o, nm)} को स्टॉक भेज दीजिए`, en: `Send about ${fmt(o.send)} tags to ${o.name}: working, no stock`, act: { t: '🚚 Who needs stock', k: 'ask', v: 'kisko stock bhejna hai' } });
    const c = (x.calls || []).find((z) => !(o && up(z.name) === up(o.name)) && !(busy.has(up(z.name)) && /^(out|low)$/.test(z.k)));
    if (c) out.push({ k: 'call', w: 55, name: c.name, why: `पहले ${who(c, nm)} को फ़ोन कीजिए। ${(CALL[c.k] || ['आज की लिस्ट में सबसे ऊपर वही हैं'])[0]}। उनसे बात करने का सबसे ज़्यादा फ़र्क पड़ेगा।`, next: `${who(c, nm)} को फ़ोन कर लीजिए`, en: `Call ${c.name}: ${(CALL[c.k] || ['', 'first on the list of today'])[1]}`, act: { t: "📞 Today's calls", k: 'hash', v: '#/calls' } });
    return out.sort((a, b) => b.w - a.w);
  }
  /** One or two sentences: "मेरे हिसाब से …। उसके बाद …।" short: only the first step. */
  function opinion(x, short) {
    const S = steps(x); if (!S.length) return { S, say: 'मेरे हिसाब से अभी कोई ज़रूरी काम रुका हुआ नहीं है। आप आराम से अपना काम कीजिए।', en: 'Nothing urgent is waiting' };
    return { S, say: `मेरे हिसाब से ${S[0].why}${!short && S[1] ? ` उसके बाद ${S[1].next}।` : ''}`, en: S[0].en };
  }
  /** A talk that brought nothing: what to do differently this time. m: memo, o: { state } of robotMind.outcome */
  function again(m, o) {
    const n = (m.told && m.told.n) || 0; if (o.state === 'better') return n ? 'दोबारा याद दिलाना काम आया।' : 'आपकी बात का असर दिख रहा है।'; if (o.state === 'open') return '';
    if (m.topic === 'stock') return 'मेरी राय में अब इंतज़ार मत कीजिए, टैग आज ही भेज दीजिए।'; if (m.how === 'wa') return 'मेरी राय में इस बार मैसेज नहीं, सीधे फ़ोन कीजिए।';
    if (m.said) return 'जो कहा था वो हुआ नहीं। मेरी राय में इस बार उनसे पक्की तारीख़ ले लीजिए।'; if (n) return m.kind === 'tl' ? 'मेरी राय में अब टी एल से टीम के एक-एक एजेंट की बात कीजिए।' : 'मेरी राय में अब पूछिए कि दिक्कत क्या है, सिर्फ़ याद दिलाने से बात नहीं बन रही।'; return 'एक बार और पूछ लीजिए।';
  }
  /** What he got done, worth a word — or null. s: { calls, callN, req, pend } of today, all his own; told: keys said today */
  function cheer(s, told) {
    const T = told || [], is = (k, say, title, head) => (T.includes(k) ? null : { k, say, title, head });
    if (s.callN >= 2 && s.calls >= s.callN) return is('calls', `बॉस, आज के ${s.callN === 2 ? 'दोनों' : `सारे ${fmt(s.callN)}`} कॉल हो गए। बढ़िया काम किया आपने।`, "All of today's calls are done", `${fmt(s.calls)} of ${fmt(s.callN)}`);
    if (s.callN >= 4 && s.calls >= Math.ceil(s.callN / 2)) return is('half', `बॉस, ${fmt(s.calls)} कॉल आपने निपटा दिए, अब ${fmt(s.callN - s.calls)} ही बाकी ${s.callN - s.calls > 1 ? 'हैं' : 'है'}।`, 'More than half of the calls are done', `${fmt(s.calls)} of ${fmt(s.callN)}`);
    if (s.req >= 3 && s.pend === 0) return is('req', `बॉस, आपने आज ${fmt(s.req)} रिक्वेस्ट निपटा दीं, अब एक भी बाकी नहीं है। ये अच्छा हुआ, किसी का काम नहीं रुकेगा।`, 'No request is waiting', `You handled ${fmt(s.req)} today`); return null;
  }
  /** The day in a few sentences. x: { gv, avg, calls, callN, req, pend, S (steps for tomorrow), evening, over: the working day is over (before that a low figure is no slow day) } */
  function day(x) {
    const r = x.avg > 0 ? x.gv / x.avg : null, d = Math.round(Math.abs(x.gv - x.avg)), a = [];
    a.push(!x.gv ? 'आज जी वी का आँकड़ा अभी तक नहीं आया है।' : r === null ? `आज जी वी के ${fmt(x.gv)} टैग लगे।` : r >= 1.1 ? `आज का दिन अच्छा रहा। जी वी के ${fmt(x.gv)} टैग लगे, रोज़ से ${fmt(d)} ज़्यादा।` : !x.over ? `आज जी वी के अब तक ${fmt(x.gv)} टैग लगे हैं। पूरे दिन में रोज़ करीब ${fmt(x.avg)} लगते हैं।` : r >= 0.85 ? `आज का दिन ठीक रहा। जी वी के ${fmt(x.gv)} टैग लगे, लगभग रोज़ जितने।` : `आज काम थोड़ा धीमा रहा। जी वी के ${fmt(x.gv)} टैग लगे, रोज़ करीब ${fmt(x.avg)} लगते हैं।`);
    const did = [x.calls ? `${fmt(x.calls)} लोगों से बात की` : '', x.req ? `${fmt(x.req)} रिक्वेस्ट निपटाईं` : ''].filter(Boolean); if (did.length) a.push(`आपने आज ${did.join(' और ')}।`);
    const n = (x.S || [])[0]; if (n) a.push(`${x.evening ? 'कल सुबह सबसे पहले' : 'अभी सबसे पहले'} ${n.next}।`); else a.push(x.evening ? 'कल के लिए कुछ रुका हुआ नहीं है, आराम कीजिए।' : 'अभी कुछ रुका हुआ नहीं है।'); return a.join(' ');
  }
  FF.robotMate = { asks, steps, opinion, again, cheer, day };
  if (typeof module === 'object' && module.exports) module.exports = FF.robotMate;
})(typeof window !== 'undefined' ? window : globalThis);
