/* v3.125.1052 — more of the robot (mascot.js): work by voice with a confirmation, follow-up questions, fewer and more important updates,
   the first briefing of the day, the evening summary, the page in two lines, and work buttons on the board.
   The rules are plain functions (FF.robotPlus.rules), tested in dev/robot-plus.test.js. Everything on screen is English, the voice is Hindi. */
(function (root) {
  'use strict';
  const FF = root.FF = root.FF || {};
  const words = (q) => ` ${String(q || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;

  // ---------------------------------------------------------------- what was asked for
  const APPROVE = / (approve\w*|aprove\w*|aproov\w*|aprooov\w*|apruv\w*|apprur\w*|manzoor|manzur|manjoor|manjur|sweekar|svikar) /, REJECT = / (reject\w*|rijekt\w*|rijaikt\w*|radd|namanzoor|namanjur) /;
  const REQ = / (requests?|rikvests?|rikvaist|rikuest|req) /, NOT = / (mat|nahi|nahin|nahee|na|dont|not) /;
  const YES = / (haan|haa|ha|han|hanji|ji|yes|yeah|ok|okay|theek|thik|confirm|pakka|kar do|kardo|kar de|bilkul|sahi) /, NO = / (nahi|nahin|nahee|na|no|nope|cancel|kainsal|rehne|rahne|ruko|ruk|mat|galat|band) /;
  const CMD_DROP = new Set('ki ka ke ko kaa kii request requests rikvest rikvests rikuest req number no tag tags wali wala wale karo kar kardo do de dena dijiye kijiye karna karwa please zara jara abhi ek the this and aur approve approved reject rejected sab saari sari all bana banao banana bano nayi naya new create make whatsapp vhatsaep vhaatsaep watsapp message bhejo bhej send par pe pending baaki dikhao dikha batao hai hain usko isko uski iski unki inki agent tl sir ji bhai'.split(' '));
  /** → { act: approve | reject | list | request | whatsapp, who, no, all } or null. "approve mat karo" only shows the request. */
  function command(q) {
    const t = words(q), rest = t.trim().split(' ').filter((w) => w && !CMD_DROP.has(w) && !APPROVE.test(` ${w} `) && !REJECT.test(` ${w} `) && !NOT.test(` ${w} `)), no = (rest.find((w) => /^\d{3,7}$/.test(w)) || ''), who = rest.filter((w) => !/^\d+$/.test(w)).join(' ');
    const out = (act) => ({ act, who, no, all: / (sab|saari|sari|sabhi|all) /.test(t) });
    if (APPROVE.test(t) || REJECT.test(t)) return out(NOT.test(t) ? 'list' : REJECT.test(t) && !APPROVE.test(t) ? 'reject' : 'approve');
    if (REQ.test(t) && / (bana\w*|create|make|new|nayi|naya) /.test(t) && who) return out('request');
    if (/ (whatsapp|watsapp|vhatsaep|vhaatsaep) /.test(t) && who) return out('whatsapp');
    if (REQ.test(t) && / (pending|baaki|baki|dikhao|dikha|batao|kitni|kitne|show|list) /.test(t)) return out('list');
    return null;
  }
  /** Answer to "are you sure?" → 'yes' | 'no' | ''. A sentence with both is a no. */
  const yesNo = (q) => { const t = words(q); return t.trim().split(' ').length > 7 ? '' : NO.test(t) ? 'no' : YES.test(t) ? 'yes' : ''; };
  const signOf = (r) => JSON.stringify([(r.rows || []).map((x) => [x.cls, Number(x.approved) || 0, x.agentName || '']), r.matUnits || [], r.bioUnits || [], Number(r.total) || 0]);
  const pendingOf = (L) => (L || []).filter((r) => r && (r.status || 'pending') === 'pending');
  /** Pending requests that fit the spoken name or number; the best fitting ones only. */
  function findRequests(L, c, same) {
    const P = pendingOf(L); if (c.no) { const n = P.filter((r) => String(r.id) === c.no || String(r.no || '') === c.no); if (n.length) return n; }
    const w = words(c.who).trim().split(' ').filter((x) => x.length > 2); if (!w.length) return P;
    const score = (r) => { const names = [(r.agent && r.agent.name) || '', ...(r.rows || []).map((x) => x.agentName || '')].join(' ').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean); return w.filter((x) => names.some((n) => same(x, n))).length; };
    const S = P.map((r) => [r, score(r)]), best = Math.max(0, ...S.map((x) => x[1])); return best ? S.filter((x) => x[1] === best).map((x) => x[0]) : [];
  }

  // ---------------------------------------------------------------- "aur issuance?" after "Raju ka stock?"
  const TOPICS = [['stock', / (stock|maal|istok) /], ['issuance', / (issuance|issue|tag|tags|lagaye|lage) /], ['dispatch', / (dispatch|dispaich|bhejna|bheje|bheju) /], ['kyc', / kyc /], ['tl', / (tl|team) /], ['mobile', / (mobile|number|phone|call) /], ['growth', / (growth|kyon|kyun|kyu|wajah) /], ['commission', / (commission|kamishan|payout) /], ['chassis', / chass?is /], ['wrong vrn', / wrong vrn /], ['rank', / rank /], ['kal', / kal /], ['aaj', / aaj /], ['profile', / profile /]];
  const topicOf = (t) => { const x = TOPICS.find(([, re]) => re.test(t)); return x ? x[0] : ''; };
  const WIDE = / (total|kul|top|sab|sabse|sabka|all|site|gv|ff|first|forward|list|kitne agent|kitne log|kaun|kis|kiska|kisko|pending|requests?|page|briefing|inactive|dead|zero|khatam|agents|tls|run rate|target|kholo|open|band|chalu|month|mahina|mahine) /;
  const FILL = new Set('aur or ab phir to toh ka ki ke ko kaa hai hain kya kitna kitne kitni batao bata bataiye dikhao iska iski iske isko uska uski uske usko inka inki inke unka unki unke unko inko ye yeh wo woh same wahi and also what about the abhi bhi'.split(' '));
  /** The whole question behind a short one, from what was talked about before (mem: { name, topic, q, at }); the question itself when nothing is missing. */
  function followUp(q, mem, hasName, now) {
    const t = words(q), w = t.trim().split(' ').filter(Boolean); if (!mem || (now || Date.now()) - mem.at > 10 * 60e3 || !w.length || w.length > 6) return q;
    const left = w.filter((x) => !FILL.has(x)), topic = topicOf(t), named = hasName(q);
    if (named) return mem.topic && !topic && !WIDE.test(t) ? `${q} ka ${mem.topic}` : q;                              // "aur Mohit?" → the same thing about Mohit
    const ch = / gv /.test(t) ? 'gv' : / (ff|first forward) /.test(t) ? 'ff' : '';
    if (ch && mem.q && left.every((x) => /^(gv|ff|first|forward|partner)$/.test(x))) return `${ch} ${words(mem.q).replace(/ (gv|ff|first forward) /g, ' ').trim()}`;   // "aur GV ka?"
    if (mem.name && topic && !WIDE.test(t)) return `${mem.name} ka ${left.join(' ')}`;                                   // "aur issuance?"
    return q;
  }
  const remember = (mem, q, name, now) => ({ name: name || (mem && mem.name) || '', topic: topicOf(words(q)) || (mem && mem.topic) || '', q, at: now || Date.now() });

  // ---------------------------------------------------------------- speak less, first what matters
  const GAP = { 3: 5 * 3600e3, 2: 20 * 3600e3, 1: 24 * 3600e3 };
  const kindOf = (it) => String(it.key || '').replace(/[\d-]{4,}.*$/, '').replace(/[:|]+$/, '') || String(it.title || '');
  const cleanName = (n) => String(n || '').replace(/^[^\p{L}\d]+/u, '').trim().toUpperCase();
  const numOf = (v) => { const m = /-?\d[\d,]*(?:\.\d+)?/.exec(String(v == null ? '' : v)); return m ? Number(m[0].replace(/,/g, '')) : null; };
  const factOf = (it) => ({ k: kindOf(it), who: (it.rows || []).slice(0, 3).map((r) => cleanName(r.name)).join('|'), n: numOf(it.big) ?? numOf(((it.rows || [])[0] || {}).val) });
  /** Is this news? Not told yet, or other names, or the number moved by 15% or more — and never twice within an hour. */
  function isNews(it, tier, told, now) {
    const f = factOf(it), o = told[f.k]; if (!o) return true; const age = now - o.at; if (age < 3600e3) return false; if (age > GAP[tier]) return true;
    return o.who !== f.who || (o.n != null && f.n != null && Math.abs(f.n - o.n) > Math.max(1, Math.abs(o.n) * 0.15));
  }
  const WEIGHT = [[/^(nostock|out)/, 60], [/stockend/, 52], [/alert/, 48], [/dispatch/, 40], [/drop|degrowth/, 30], [/stockmed/, 26], [/inact/, 22], [/summary|sitetotal|^rr$|^exp$/, 18], [/top|high/, 12]];
  const weight = (it) => { const k = String(it.key || ''), w = WEIGHT.find(([re]) => re.test(k)); return w ? w[1] : 5; };
  /** The next thing worth saying, or null. told: { kind: { at, who, n } }, people: { NAME: at } — a person who was just named waits unless it is urgent. */
  function pickNews(list, tierOf, told, people, now) {
    let best = null, top = -1;
    for (const it of list) {
      const tier = tierOf(it); if (!isNews(it, tier, told, now)) continue; const p = cleanName(((it.rows || [])[0] || {}).name), just = p && now - (people[p] || 0) < 3 * 3600e3; if (just && tier < 3) continue;
      const s = tier * 100 + weight(it) - (just ? 45 : 0) - (told[kindOf(it)] ? 15 : 0); if (s > top) { top = s; best = it; }
    }
    return best;
  }
  function noteNews(it, told, people, now) { const f = factOf(it); told[f.k] = { at: now, who: f.who, n: f.n }; const p = cleanName(((it.rows || [])[0] || {}).name); if (p) people[p] = now; for (const o of [told, people]) for (const k of Object.keys(o)) if (now - (o[k].at || o[k]) > 48 * 3600e3) delete o[k]; }
  /** Time to the next spoken update: quick at the start of a visit, then slower. */
  const pace = (said) => (said < 3 ? 20e3 : said < 8 ? 90e3 : 240e3);

  FF.robotPlus = { rules: { command, yesNo, findRequests, signOf, followUp, remember, topicOf, isNews, pickNews, noteNews, pace, factOf }, create };
  if (typeof module === 'object' && module.exports) module.exports = FF.robotPlus;

  // ================================================================ in the page (h: what mascot.js lends)
  function create(h) {
    const { fmt, nm, esc, cfg, save, skel } = h, same = (a, b) => a === b || (a.length > 2 && b.length > 2 && skel(a) === skel(b)), box = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || '') || d; } catch { return d; } }, put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
    const day = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10), hour = () => { const d = new Date(Date.now() + 5.5 * 3600e3); return d.getUTCHours() + d.getUTCMinutes() / 60; };
    const ans = (o) => ({ key: `ans:${Date.now()}`, fun: true, mood: 'info', icon: '🏷️', view: 'text', stay: 15000, rows: [], ...o }), btn = (k, t, cls) => `<button type="button" class="ops-btn${cls ? ` ${cls}` : ''}" data-mc="rp:${k}">${esc(t)}</button>`, btns = (L) => `<div class="ops-acts mc-acts">${L.join('')}</div>`;
    let ask = null, mem = null, byVoice = false; const told = box('ff_robot_told', {}), people = box('ff_robot_people', {}); let saidNow = 0;

    // ---- requests by voice or typing
    const load = async () => ((await FF.auth.api('/api/tag-requests')) || {}).requests || [], nameOf = (r) => String((r.agent && r.agent.name) || r.byName || 'Request'), what = (r) => [...(r.rows || []).filter((x) => Number(x.approved) || Number(x.requested)).map((x) => `${x.cls} ${fmt(Number(x.approved) || Number(x.requested))}`), ...(r.matUnits || []).map((u) => `${u.item} ${u.qty || 1}`), ...(r.bioUnits || []).map((u) => u.device || 'Biometric device')];
    const sayWhat = (r) => (r.rows && r.rows.length ? `कुल ${fmt(r.total)} टैग` : 'मटेरियल');
    function confirmCard(r, act) {
      ask = { id: String(r.id), act, sig: signOf(r), name: nameOf(r), at: Date.now(), r };
      return ans({ key: `ask:${r.id}:${Date.now()}`, mood: 'ask', icon: act === 'approved' ? '✅' : '❌', title: act === 'approved' ? 'Approve this request?' : 'Reject this request?', head: `${nameOf(r)}${r.agent && r.agent.agentId ? ` · ${r.agent.agentId}` : ''}`, view: 'html', stay: 60000, acts: [],
        html: `<div class="rp-req">${what(r).map((x) => `<span>${esc(x)}</span>`).join('')}</div><div class="ops-sub">Total ${fmt(r.total)} tags · request #${esc(r.no || r.id)}${r.dupCount ? ` · ⚠️ ${fmt(r.dupCount)} earlier request(s) of this agent` : ''}</div>${btns([btn('yes', act === 'approved' ? '✅ Yes, approve' : '❌ Yes, reject', 'rp-go'), btn('no', 'No'), btn('open', '🏷️ Open requests')])}`,
        say: `${nm(nameOf(r))} की रिक्वेस्ट है, ${sayWhat(r)}।${r.dupCount ? ' ध्यान दें, इस एजेंट की पहले भी रिक्वेस्ट है।' : ''} क्या मैं इसे ${act === 'approved' ? 'अप्रूव' : 'रिजेक्ट'} कर दूँ? हाँ या ना बोलिए।`, q: '' });
    }
    const listCard = (L, title, say, act) => ans({ title, head: L.length ? 'Choose one to see its details' : 'No request is waiting', mood: L.length ? 'curious' : 'happy', view: 'html', stay: 30000, acts: [], html: `<div class="rp-list">${L.slice(0, 6).map((r) => `<button type="button" data-mc="rp:${act === 'rejected' ? 'rej' : 'pick'}:${esc(r.id)}"><b>${esc(nameOf(r))}</b><small>${esc(what(r).join(' · '))}</small><em>${fmt(r.total)}</em></button>`).join('')}</div>${L.length > 6 ? `<div class="ops-sub">and ${fmt(L.length - 6)} more</div>` : ''}${btns([btn('open', '🏷️ Open requests')])}`, say });
    async function requestCard(c) {
      let L; try { L = await load(); } catch { return ans({ mood: 'sad', title: 'Requests did not load', head: 'Please try again in a moment.', say: 'रिक्वेस्ट अभी लोड नहीं हुई। थोड़ी देर में फिर कहिए।' }); }
      const P = pendingOf(L), act = c.act === 'reject' ? 'rejected' : 'approved'; if (!P.length) return listCard([], 'No pending request', 'अभी कोई रिक्वेस्ट पेंडिंग नहीं है।');
      const F = findRequests(L, c, same), named = !!(c.who || c.no); if (!F.length) return listCard(P, `No pending request of ${c.who || c.no}`, `इस नाम की कोई पेंडिंग रिक्वेस्ट नहीं मिली। अभी ${fmt(P.length)} रिक्वेस्ट पेंडिंग हैं।`, act);
      if (c.act === 'list' || F.length > 1 || !named && P.length > 1) return listCard(F, `Pending requests (${fmt(F.length)})`, c.all && c.act !== 'list' ? 'एक साथ सब नहीं, मैं एक-एक करके पूछूँगा। पहले कौन सी?' : `${fmt(F.length)} रिक्वेस्ट पेंडिंग ${F.length > 1 ? 'हैं' : 'है'}। ${F.slice(0, 3).map((r) => nm(nameOf(r))).join(', ')}।${c.act === 'list' ? '' : ' कौन सी करनी है?'}`, act);
      return confirmCard(F[0], act);
    }
    async function finish() {
      const p = ask; ask = null; if (!p || Date.now() - p.at > 3 * 60e3) return ans({ title: 'Too late', head: 'Please ask again, nothing was changed.', mood: 'curious', say: 'समय निकल गया, कुछ भी नहीं बदला। फिर से कहिए।' });
      try {
        const r = (await load()).find((x) => String(x.id) === p.id); if (!r || (r.status || 'pending') !== 'pending') return ans({ title: 'Already done', head: `${p.name}: this request is not pending any more.`, say: 'इस रिक्वेस्ट पर पहले ही काम हो चुका है।' });
        if (signOf(r) !== p.sig) { const c = confirmCard(r, p.act); return { ...c, title: 'The request has changed', say: `रिक्वेस्ट इस बीच बदल गई है। ${c.say}` }; }
        FF._robotDid = { at: Date.now(), name: p.name }; await FF.auth.api(`/api/tag-requests/${encodeURIComponent(p.id)}`, 'PUT', { status: p.act }); const ok = p.act === 'approved', left = pendingOf(await load().catch(() => [])).filter((x) => String(x.id) !== p.id).length;
        return ans({ mood: ok ? 'proud' : 'info', icon: ok ? '✅' : '❌', title: ok ? 'Approved' : 'Rejected', head: `${p.name} · ${fmt(p.r.total)} tags${left ? ` · ${fmt(left)} more pending` : ''}`, view: 'html', acts: [], html: left ? btns([btn('list', `🏷️ Next request (${fmt(left)})`)]) : '', say: `हो गया बॉस, ${nm(p.name)} की रिक्वेस्ट ${ok ? 'अप्रूव' : 'रिजेक्ट'} कर दी है।${left ? ` अभी ${fmt(left)} रिक्वेस्ट और बाकी ${left > 1 ? 'हैं' : 'है'}।` : ' अब कोई रिक्वेस्ट बाकी नहीं है।'}` });
      } catch { return ans({ mood: 'sad', icon: '⚠️', title: 'It did not work', head: 'Please check the request on the Tag request page.', say: 'ये नहीं हो पाया। टैग रिक्वेस्ट पेज पर एक बार देख लीजिए।' }); }
    }

    // ---- one person: request, WhatsApp
    /** The agent or TL behind a name; ch: 'GV' | 'FF' when the board says it (two people can have one name). */
    const person = (name, ch) => { const K = cleanName(name); if (!K) return null; const R = h.rows().filter((r) => !ch || (/gv/i.test(r.ch) ? 'GV' : 'FF') === ch), a = R.filter((r) => cleanName(r.name) === K).sort((x, y) => (y.cur + y.stock) - (x.cur + x.stock))[0], team = R.filter((r) => r.tl && !r.direct && cleanName(r.tl) === K); if (team.length) { const S = (k) => team.reduce((n, r) => n + (Number(r[k]) || 0), 0); return { kind: 'tl', name: team[0].tl, id: (a && a.id) || '', ch: team[0].ch, cur: S('cur'), stock: S('stock'), rate: S('rate') }; } return a ? { kind: 'agent', name: a.name, id: a.id || '', ch: a.ch, cur: a.cur, stock: a.stock, rate: a.rate } : null; };
    const need = (p) => { const z = FF.robotStock && FF.robotStock.status(p, h.stockOpt()); return z && z.kind !== 'idle' ? Math.ceil(z.send / 5) * 5 : 0; };
    const reqLink = (p) => { const n = need(p); return `#/tagRequest?agent=${encodeURIComponent(p.name)}&id=${encodeURIComponent(p.id)}&ch=${/gv/i.test(p.ch) ? 'gv' : 'ff'}${p.kind === 'tl' ? '&kind=tl' : ''}${n ? `&q=VC4:${n}` : ''}`; };
    function waLink(p) {
      let m = ''; try { m = String((FF.agentMobiles && FF.agentMobiles.of({ id: p.id, name: p.name })) || '').replace(/\D/g, '').slice(-10); } catch { m = ''; }
      const z = FF.robotStock && FF.robotStock.status(p, h.stockOpt()), team = p.kind === 'tl' ? 'your team has' : 'you have', line = !z || z.kind === 'ok' ? `This month: ${fmt(p.cur)} tags. Stock: ${fmt(p.stock)} tags.` : z.kind === 'out' ? `${team} no FASTag in stock. Please confirm how many tags you need, we will send them today.` : z.kind === 'idle' ? (p.stock > 0 ? `${team} ${fmt(p.stock)} FASTags in stock, but no tag was issued this month. Is there any problem? Please tell us.` : 'no tag was issued this month. Please tell us if you want to start again.') : `${team} ${fmt(p.stock)} FASTags left, enough till ${z.endEn}. Please confirm how many tags you need.`;
      return `https://wa.me/${m.length === 10 ? `91${m}` : ''}?text=${encodeURIComponent(`Hello ${p.name}, ${line}\n- ApnaPayment`)}`;
    }
    /** Buttons under a board: the people on it, a request, WhatsApp, the Excel list. Names that are no agent or TL get no button. */
    function acts(it, base) {
      const out = [], seen = new Set(), P = []; if (!h.rows().length) return base;
      for (const [n, sub] of [...(it.rows || []).slice(0, 6).map((r) => [r.name, r.sub]), [String(it.title || '').split(/:| — /)[0], it.head]]) { const c = /(^|· |\()(GV|FF)(\)| ·|$)/.exec(String(sub || '')), p = person(n, c ? c[2] : ''); if (p && !seen.has(p.name)) { seen.add(p.name); P.push(p); } }
      P.slice(0, 2).forEach((p) => out.push({ t: `${p.kind === 'tl' ? '🧑‍💼' : '👤'} ${p.name.slice(0, 22)}`, k: 'profile', v: p.name, id: p.id, ch: /gv/i.test(p.ch) ? 'gv' : 'ff', kind: p.kind, ttl: `${p.name}: open the profile` }));
      const p = P[0]; if (p) { if (need(p) > 0) out.push({ t: `🏷️ Request ${fmt(need(p))} tags`, k: 'hash', v: reqLink(p), ttl: `Tag request form for ${p.name}, filled in` }); out.push({ t: '💬 WhatsApp', k: 'wa', p, it, ttl: `Message to ${p.name}` }); if (h.topicOf && h.topicOf(it)) out.push({ t: '📌 I spoke to them', k: 'memo', p, it, ttl: `The robot comes back tomorrow with what became of it` }); }
      if (sheetOf(it)) out.push({ t: '⬇ Excel', k: 'xls', it, ttl: 'Download the whole list' }); return out;
    }
    function sheetOf(it) {
      if (it.xls) return it.xls; const q = String(it.q || ''); if (!/^[^#@]+\|(ff|gv|all)$/.test(q) || !FF.smartQ || !FF.smartQ.sheet) return null;
      return () => { const a = FF.smartQ.answer(q, 'all'); return a && a.rows.length ? FF.smartQ.sheet(a, a.def.title) : null; };
    }
    async function act(a) {
      if (a.k === 'wa') { root.open(waLink(a.p), '_blank', 'noopener'); if (h.remember) h.remember(a.p, { how: 'wa', topic: h.topicOf(a.it) || '' }); return true; }
      if (a.k !== 'xls') return false;
      try { if (!FF.xlsx) await FF.lazy.inject('xlsx'); const s = sheetOf(a.it)(); if (!s) return true; const f = `${String(s.name || 'List').replace(/[^\w ]+/g, ' ').trim()} ${day()}.xlsx`; FF.xlsx.download(FF.util.niceFileName ? FF.util.niceFileName(f) : f, [s]); FF.util.toast(`Excel: ${fmt(s.rows.length)} rows`, 'ok'); } catch { FF.util.toast('The Excel file could not be made. Please try again.', 'err'); } return true;
    }
    const stockSheet = (P) => () => ({ name: 'Dispatch priority', header: ['#', 'Priority', 'Name', 'Channel', 'Type', 'This month', 'Per day', 'Stock', 'Stock ends', 'Send'], rows: [...P.out, ...P.high, ...P.medium].map((s, i) => [i + 1, { out: 'No stock, working', high: 'High', medium: 'Medium' }[s.kind], s.name, s.ch || '', s.agents ? 'TL team' : 'Direct agent', s.cur, Math.round(s.rate * 10) / 10, s.stock, s.endEn || '-', s.send]) });

    // ---- the first briefing of the day and the evening summary
    const sirName = () => 'बॉस';
    async function pendingN() { try { return pendingOf(await load()); } catch { return null; } }
    // ---- 🤝 robotMate.js: an opinion, a word about his work, the day in a few sentences
    const mate = () => (cfg.mate !== false ? FF.robotMate : null), istDay = (x) => { const v = Date.parse(x || ''); return v ? new Date(v + 5.5 * 3600e3).toISOString().slice(0, 10) : ''; };
    async function mateFacts(R0) {
      if (!FF.callList && FF.lazy) await FF.lazy.inject('callList').catch(() => {}); if (FF.callList) await Promise.race([FF.callList.today().catch(() => null), new Promise((ok) => setTimeout(ok, 20000))]);
      let R = R0; if (!R) { try { R = await load(); } catch { R = null; } } const t = day(), me = String((FF.auth.user && FF.auth.user.username) || ''), C = FF.callList && FF.callList.state(), P = h.stockPlan(), S = h.series(), m = h.monthStats(), L = R || [], names = (r) => [nameOf(r), ...(r.rows || []).map((x) => x.agentName || '')].filter(Boolean);
      const gvD = S ? [...S.gvSite.entries()].filter(([d]) => d < t).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(-14).map((x) => x[1]) : [];
      return { nm, now: Date.now(), pend: pendingOf(L).map((r) => ({ name: nameOf(r), at: Date.parse(r.at || '') || Date.now() })), open: L.filter((r) => r.status === 'pending' || r.status === 'approved' || (r.status === 'dispatched' && Date.now() - Date.parse(r.dispatchedAt || r.updatedAt || 0) < 5 * 864e5)).flatMap(names), out: P ? P.out : [], calls: C ? C.left : [],
        s: { calls: C ? Object.values(C.marks).filter((x) => x.s === 'done' && x.by === me).length : 0, callN: C ? C.list.length - Object.values(C.marks).filter((x) => x.s === 'skip').length : 0, req: L.filter((r) => r.updatedBy === me && /^(approved|rejected|dispatched)$/.test(r.status) && istDay(r.status === 'rejected' ? r.updatedAt : r.approvedAt || r.updatedAt) === t).length, pend: R ? pendingOf(L).length : -1 }, gv: m ? Number(m.gv.todayGv) || 0 : 0, avg: gvD.length ? gvD.reduce((a, b) => a + b, 0) / gvD.length : 0 };
    }
    async function opinionCard() { const M = FF.robotMate, x = await mateFacts(), O = M.opinion(x); return ans({ icon: '🤝', mood: O.S.length ? 'curious' : 'happy', title: 'What I would do', head: O.en, view: O.S.length ? 'list' : 'text', full: true, stay: 25000, rows: O.S.map((s, i) => ({ name: `${i + 1}. ${s.en}`, sub: '', val: '' })), acts: O.S.map((s) => s.act), say: `बॉस, ${O.say}`, q: '' }); }
    async function dayCard() { const M = FF.robotMate, x = await mateFacts(), S = M.steps(x); return ans({ icon: '🌤️', mood: 'info', title: 'The day so far', view: 'big', big: fmt(x.gv), head: 'GV tags today', full: true, stay: 25000, rows: dayRows(x), acts: S.slice(0, 2).map((s) => s.act), say: `बॉस, ${M.day({ ...x, ...x.s, S, evening: hour() >= 18, over: hour() >= 20 })}`, q: '' }); }
    const dayRows = (x) => [{ name: 'Usual day', val: fmt(x.avg) }, ...(x.s.callN ? [{ name: 'Your calls', val: `${fmt(x.s.calls)}/${fmt(x.s.callN)}` }] : []), { name: 'Requests you handled', val: fmt(x.s.req) }, ...(x.s.pend >= 0 ? [{ name: 'Still pending', val: fmt(x.s.pend) }] : [])].map((r) => ({ ...r, sub: '', tone: 'chip' }));
    /** A word about what he got done, each at most once a day; null when there is nothing to say. */
    async function cheer() { const M = mate(); if (!M) return null; const x = await mateFacts(), t = day(), told = cfg.cheered && cfg.cheered.day === t ? cfg.cheered.k : [], c = M.cheer(x.s, told); if (!c) return null; cfg.cheered = { day: t, k: [...told, c.k] }; save(); return { key: `cheer:${c.k}:${t}`, id: `cheer:${c.k}:${t}`, fast: true, mood: 'proud', icon: '👏', title: c.title, head: c.head, view: 'text', rows: [], full: true, stay: 12000, say: c.say, q: '' }; }
    async function morning() {
      const S = h.series(), m = h.monthStats(), P = h.stockPlan(); if (!S || !m || !m.all.total || !P) return null; const t = day(), days = [...S.site.keys()].filter((d) => d < t).sort(), both = days.filter((d) => (S.site.get(d) || 0) - (S.gvSite.get(d) || 0) > 0), y = both.pop() || days.pop(); if (!y) return null;
      if (!FF.callList && FF.lazy) await FF.lazy.inject('callList').catch(() => {}); const CL = FF.callList ? await Promise.race([FF.callList.today().then((c) => c.list.length, () => 0), new Promise((ok) => setTimeout(() => ok(0), 20000))]) : 0, all = S.site.get(y) || 0, gv = S.gvSite.get(y) || 0, a = m.all, diff = a.r.total - a.prevSame, yest = y === new Date(Date.parse(t) - 864e5).toISOString().slice(0, 10), R = await pendingN(), who = (L) => L.slice(0, 2).map((s) => `${s.agents ? 'टी एल ' : ''}${nm(s.name)}`).join(' और '), dn = Number(y.slice(8)); let op = ''; if (mate()) { try { const O = mate().opinion(await mateFacts(), true); if (O.S.length) op = O.say; } catch { op = ''; } }
      return { key: `brief:${t}`, id: `brief:${t}`, fast: true, mood: diff >= 0 ? 'happy' : 'info', icon: '🌅', title: `Good morning${h.firstName() ? `, ${h.firstName()}` : ''}`, view: 'big', big: fmt(all), head: yest ? 'tags yesterday' : `tags on day ${dn}, the last day with data`, stay: 30000, full: true, xls: stockSheet(P),
        rows: [{ name: 'First Forward / GV', val: `${fmt(all - gv)} / ${fmt(gv)}` }, { name: `This month to day ${a.rd}`, val: fmt(a.r.total) }, { name: diff >= 0 ? 'Ahead of last month' : 'Behind last month', val: fmt(Math.abs(diff)) }, { name: 'No stock, working', val: fmt(P.out.length) }, { name: 'High priority', val: fmt(P.high.length) }, ...(R ? [{ name: 'Requests pending', val: fmt(R.length) }] : [])].map((x) => ({ ...x, sub: '', tone: 'chip' })),
        acts: [...(CL ? [{ t: `📞 Today's calls (${fmt(CL)})`, k: 'hash', v: '#/calls' }] : []), { t: '🚚 Who needs stock', k: 'ask', v: 'kisko stock bhejna hai' }, ...(R && R.length ? [{ t: `🏷️ Requests (${fmt(R.length)})`, k: 'ask', v: 'pending request dikhao' }] : []), { t: '⬇ Excel', k: 'xls', it: { xls: stockSheet(P) } }],
        say: [`नमस्ते ${sirName()}। ${yest ? 'कल' : `${dn} तारीख़ को`} कुल ${fmt(all)} टैग लगे, फ़र्स्ट फ़ॉरवर्ड के ${fmt(all - gv)} और जी वी के ${fmt(gv)}।`, `इस महीने हम पिछले महीने से ${fmt(Math.abs(diff))} टैग ${diff >= 0 ? 'आगे' : 'पीछे'} हैं।`, P.out.length ? `${fmt(P.out.length)} लोगों का स्टॉक ख़त्म है और काम चालू है${op ? '' : `, सबसे पहले ${who(P.out)} को स्टॉक भेजिए`}।` : '', P.high.length ? `${fmt(P.high.length)} लोगों का स्टॉक जल्दी ख़त्म होने वाला है।` : '', R && R.length ? `${fmt(R.length)} टैग रिक्वेस्ट पेंडिंग ${R.length > 1 ? 'हैं' : 'है'}।` : '', CL ? `आज ${fmt(CL)} ${CL > 1 ? 'लोगों' : 'एजेंट'} को फ़ोन करना है, लिस्ट तैयार है।` : '', op].filter(Boolean).join(' '), q: '' };
    }
    async function evening() {
      const m = h.monthStats(), P = h.stockPlan(); if (!m || !P) return null; const t = day(), ist = (x) => { const v = Date.parse(x || ''); return v ? new Date(v + 5.5 * 3600e3).toISOString().slice(0, 10) : ''; }; let L = null; try { L = await load(); } catch { L = null; }
      const gv = Number(m.gv.todayGv) || 0, came = L ? L.filter((r) => ist(r.at) === t).length : 0, gone = L ? L.filter((r) => r.status === 'dispatched' && ist(r.dispatchedAt || r.updatedAt) === t).length : 0, pend = L ? pendingOf(L).length : 0, N = [...P.out, ...P.high], first = N.slice(0, 3).map((s) => `${s.agents ? 'टी एल ' : ''}${nm(s.name)}`);
      if (mate()) { const x = await mateFacts(L), S = mate().steps(x); return { key: `eve:${t}`, id: `eve:${t}`, fast: true, mood: 'proud', icon: '🌆', title: 'How the day went', view: 'big', big: fmt(gv), head: 'GV tags today · First Forward comes tomorrow morning', stay: 30000, full: true, xls: stockSheet(P), rows: [...dayRows({ ...x, gv }), ...S.slice(0, 1).map((s) => ({ name: `Tomorrow first: ${s.en}`, sub: '', val: '' }))], acts: [...S.slice(0, 2).map((s) => s.act), { t: '⬇ Excel', k: 'xls', it: { xls: stockSheet(P) } }], say: `बॉस, ${mate().day({ ...x, ...x.s, gv, S, evening: true, over: hour() >= 20 })}`, q: '' }; }
      return { key: `eve:${t}`, id: `eve:${t}`, fast: true, mood: 'proud', icon: '🌆', title: 'The day in short', view: 'big', big: fmt(gv), head: 'GV tags today · First Forward comes tomorrow morning', stay: 30000, full: true, xls: stockSheet(P),
        rows: [...(L ? [{ name: 'New requests today', val: fmt(came), sub: '', tone: 'chip' }, { name: 'Dispatched today', val: fmt(gone), sub: '', tone: 'chip' }, { name: 'Still pending', val: fmt(pend), sub: '', tone: 'chip' }] : []), ...N.slice(0, 4).map((s) => ({ name: s.name, sub: s.kind === 'out' ? 'no stock, working' : `stock ends ${s.endEn}`, val: `Send ${fmt(s.send)}`, tone: s.kind === 'out' ? 'down' : 'warn' }))],
        acts: [{ t: '🚚 Dispatch list', k: 'ask', v: 'kisko stock bhejna hai' }, { t: '⬇ Excel', k: 'xls', it: { xls: stockSheet(P) } }],
        say: [`${sirName()}, आज का हिसाब सुनिए।`, gv ? `जी वी के ${fmt(gv)} टैग लगे। फ़र्स्ट फ़ॉरवर्ड का आँकड़ा कल सुबह आएगा।` : '', L ? `आज ${came ? `${fmt(came)} नई रिक्वेस्ट ${came > 1 ? 'आईं' : 'आई'}` : 'कोई नई रिक्वेस्ट नहीं आई'}, ${gone ? `${fmt(gone)} डिस्पैच ${gone > 1 ? 'हुईं' : 'हुई'}` : 'डिस्पैच कोई नहीं हुई'}, और ${pend ? `${fmt(pend)} अभी पेंडिंग ${pend > 1 ? 'हैं' : 'है'}` : 'अभी कुछ भी पेंडिंग नहीं है'}।` : '', first.length ? `कल सबसे पहले ${first.length > 1 ? `${first.slice(0, -1).join(', ')} और ${first[first.length - 1]}` : first[0]} को स्टॉक भेजना है।` : 'कल के लिए कोई ज़रूरी डिस्पैच नहीं है।'].filter(Boolean).join(' '), q: '' };
    }
    /** true while the first briefing of the day is still to come: the robot keeps other news back for a minute. */
    const briefDue = () => cfg.brief !== false && cfg.briefDay !== h.today() && hour() >= 6;
    const eveDue = () => cfg.evening !== false && cfg.eveDay !== day() && hour() >= 18.5 && hour() < 23;

    // ---- the open page in two lines
    const PAGE = {
      stock: () => { const P = h.stockPlan(); if (!P) return null; const R = h.rows(), tot = R.reduce((n, r) => n + (Number(r.stock) || 0), 0); return { head: `${fmt(tot)} tags are with agents. ${fmt(P.out.length)} work without stock and ${fmt(P.high.length)} run out soon.`, say: `एजेंट्स के पास कुल ${fmt(tot)} टैग हैं। ${fmt(P.out.length)} लोग बिना स्टॉक के काम कर रहे हैं और ${fmt(P.high.length)} का स्टॉक जल्दी ख़त्म होगा।`, mood: P.out.length ? 'worry' : 'happy', xls: stockSheet(P), rows: [...P.out, ...P.high].slice(0, 2).map(FF.robotStock.row) }; },
      home: () => { const m = h.monthStats(); if (!m || !m.all.total) return null; const a = m.all, d = a.r.total - a.prevSame; return { head: `${fmt(a.r.total)} tags to day ${a.rd}, ${fmt(Math.abs(d))} ${d >= 0 ? 'ahead of' : 'behind'} last month. Forecast: ${fmt(a.exp.total)}.`, say: `इस महीने अब तक ${fmt(a.r.total)} टैग लगे हैं, पिछले महीने से ${fmt(Math.abs(d))} ${d >= 0 ? 'ज़्यादा' : 'कम'}। इसी रफ़्तार से महीना ${fmt(a.exp.total)} पर रुकेगा।`, mood: d >= 0 ? 'happy' : 'worry' }; },
      performance: () => { const R = h.rows(); if (!R.length) return null; const A = R.filter((r) => r.cur > 0), off = R.filter((r) => !r.cur && r.last > 0), T = A.slice().sort((x, y) => y.cur - x.cur)[0]; return T ? { head: `${fmt(A.length)} agents work this month, ${fmt(off.length)} have stopped. ${T.name} leads with ${fmt(T.cur)}.`, say: `इस महीने ${fmt(A.length)} एजेंट काम कर रहे हैं और ${fmt(off.length)} रुक गए हैं। सबसे आगे ${nm(T.name)} हैं, ${fmt(T.cur)} टैग के साथ।`, mood: 'info' } : null; },
      dispatchPlanner: () => PAGE.stock()
    };
    const label = (r) => { const a = [...document.querySelectorAll(`a[href="#/${r}"]`)].map((x) => x.textContent.replace(/\s+/g, ' ').replace(/[^\p{L}\p{N}&\s-]/gu, '').replace(/\s*\d+\s*$/, '').trim()).find((x) => x.length > 2 && x.length < 32); return a || ''; };
    /** The figures that stand on the page: the first cards with a number. */
    function cards() {
      const out = [], seen = new Set(); for (const c of document.querySelectorAll('main .kpi, #app .kpi, .page .kpi')) {
        if (!c.offsetParent || c.closest('#ff-mascot')) continue; const v = String(((c.querySelector('.kpi-value') || {}).textContent) || '').replace(/\s+/g, ' ').trim(), t = String(c.dataset.kpiTitle || ((c.querySelector('.kpi-title') || {}).textContent) || '').replace(/[^\p{L}\p{N}\s%/+().-]/gu, '').replace(/\s+/g, ' ').trim();
        if (!t || !/\d/.test(v) || v.length > 16 || /^0(\D|$)/.test(v) || seen.has(t)) continue; seen.add(t); out.push({ name: t, val: v }); if (out.length >= 4) break;
      } return out;
    }
    async function pageCard(route, params, tip) {
      const L = label(route) || 'This page'; let c = null; try { c = PAGE[route] && PAGE[route](); } catch { c = null; } if (!c && tip) { try { c = await Promise.race([Promise.resolve(tip(params)), new Promise((ok) => setTimeout(() => ok(null), 15000))]); } catch { c = null; } }
      const K = cards(); if (!c && !K.length) return null; const rows = (c && c.rows && c.rows.length ? c.rows : K.map((x) => ({ ...x, sub: '', tone: 'chip' })));
      return { mood: (c && c.mood) || 'curious', icon: '💡', title: `${L.replace(/^[^\p{L}]+/u, '')}: in short`, head: c ? c.head : K.slice(0, 2).map((x) => `${x.name}: ${x.val}`).join(' · '), view: 'list', rows, xls: c && c.xls, say: (c && c.say) || `इस पेज पर ${K.slice(0, 2).map((x) => `${x.name} ${x.val}`).join(' और ')} है।`, full: true, q: '' };
    }

    // ---- questions: the confirmation first, then commands, then the follow-up
    async function answer(q0, voice) {
      byVoice = !!voice; const q = h.deva(q0);
      if (ask && Date.now() - ask.at < 3 * 60e3) { const y = yesNo(q); if (y === 'yes') return { item: await finish() }; if (y === 'no') { ask = null; return { item: ans({ title: 'Nothing was changed', head: 'The request stays pending.', mood: 'info', say: 'ठीक है, कुछ नहीं बदला।' }) }; } } ask = null;
      if (/ (page|pej) /.test(words(q)) && / (samjha\w*|nichod|short|kya|explain|batao|bata) /.test(words(q)) && !/ (kholo|open) /.test(words(q))) { const it = await pageCard(h.route().r, h.route().q, h.tipOf(h.route().r)); return { item: it ? ans(it) : ans({ title: 'Nothing to read yet', head: 'The figures of this page are still loading.', say: 'इस पेज के आँकड़े अभी आ रहे हैं।' }) }; }
      { const w = FF.robotMate ? FF.robotMate.asks(q) : ''; if (w) return { item: await (w === 'day' ? dayCard() : opinionCard()) }; }
      const c = command(q);
      if (c && /^(approve|reject|list)$/.test(c.act)) return { item: await requestCard(c) };
      if (c) { const e = h.findEntity(words(c.who)), n = e && (e.tl ? e.tl.name : e.agents && e.agents.length === 1 ? e.agents[0].name : ''), p = n && person(n); if (p) { if (c.act === 'request') location.hash = reqLink(p); return { item: ans({ icon: c.act === 'request' ? '🏷️' : '💬', mood: 'happy', title: p.name, head: c.act === 'request' ? 'The request form is open and filled in. Please check it and send it.' : 'The message is ready. Press the button to open WhatsApp.', rows: [], acts: c.act === 'request' ? [] : [{ t: '💬 Open WhatsApp', k: 'wa', p }], say: c.act === 'request' ? `${nm(p.name)} की रिक्वेस्ट का फ़ॉर्म भर दिया है। देखकर भेज दीजिए।` : `${nm(p.name)} के लिए मैसेज तैयार है। बटन दबाइए।` }) }; } }
      const ent = (x) => { const e = h.findEntity(words(x)); return !e || e.tlPair || e.pair ? '' : e.tl ? e.tl.name : e.agents && e.agents.length === 1 ? e.agents[0].name : ''; };
      const full = followUp(q, mem, (x) => !!h.findEntity(words(x))); mem = remember(mem, full, ent(full)); return { q: full };
    }
    async function ctl(k) {
      const [a, id] = k.split(':'); if (a === 'open') { location.hash = '#/tagRequest'; return null; } if (a === 'no') { ask = null; return ans({ title: 'Nothing was changed', head: 'The request stays pending.', say: 'ठीक है, कुछ नहीं बदला।' }); } if (a === 'yes') return finish(); if (a === 'list') return requestCard({ act: 'list', who: '', no: '' });
      if (a === 'pick' || a === 'rej') { const r = (await load().catch(() => [])).find((x) => String(x.id) === id && (x.status || 'pending') === 'pending'); return r ? confirmCard(r, a === 'rej' ? 'rejected' : 'approved') : ans({ title: 'Already done', head: 'This request is not pending any more.', say: 'इस रिक्वेस्ट पर पहले ही काम हो चुका है।' }); } return null;
    }
    return { answer, ctl, acts, act, morning, evening, cheer, briefDue, eveDue, pageCard, person, day,
      waiting: () => !!ask && byVoice, briefDone: () => { cfg.briefDay = h.today(); save(); }, eveDone: () => { cfg.eveDay = day(); save(); },
      next: (list, tierOf) => pickNews(list, tierOf, told, people, Date.now()), gap: () => pace(saidNow),
      said: (it) => { saidNow++; noteNews(it, told, people, Date.now()); put('ff_robot_told', told); put('ff_robot_people', people); }, _mem: () => mem };
  }
})(typeof window !== 'undefined' ? window : globalThis);
