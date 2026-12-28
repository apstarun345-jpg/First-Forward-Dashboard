/* 📞 v3.125.1057 — Today's calls: the ten people to phone today and why, what they answered, and what became of the earlier calls.
   One list a day, the same on both sites (/api/calls). Direct agents one by one, TL teams as a whole: an agent under a TL is never named.
   Rules are plain functions (FF.callList.rules), tested in dev/call-list.test.js. What was said goes to the robot's memory (robotMind.js). */
(function (root) {
  'use strict';
  const FF = root.FF = root.FF || {}, DAY = 864e5, IST = 5.5 * 3600e3;
  const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; }, up = (s) => String(s || '').replace(/\s+/g, ' ').trim().toUpperCase(), fmt = (n) => Math.round(num(n)).toLocaleString('en-IN');
  const dayKey = (t) => new Date((t || Date.now()) + IST).toISOString().slice(0, 10), dim = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); }, chOf = (c) => (/gv/i.test(c) ? 'gv' : 'ff'), keyOf = (x) => `${chOf(x.ch)}~${up(x.name)}`;

  // ================================================================ RULES
  /** Direct agents and TL teams; the names of a team are kept to add up its KYC. */
  function units(rows) {
    const under = (r) => r.direct === false && String(r.tl || '').trim() && !/direct/i.test(r.tl), T = new Map(), L = [];
    const add = (o, r) => { for (const f of ['cur', 'last', 'stock', 'rate']) o[f] += num(r[f]); o.names.push(up(r.name)); };
    for (const r of rows || []) { if (!r || !r.name) continue; if (!under(r)) { L.push(r); continue; } const k = `${chOf(r.ch)}~${up(r.tl)}`; let o = T.get(k); if (!o) { o = { name: r.tl, id: '', ch: chOf(r.ch), kind: 'tl', cur: 0, last: 0, stock: 0, rate: 0, team: 0, names: [] }; T.set(k, o); } o.team++; add(o, r); }
    const own = []; for (const r of L) { const o = T.get(keyOf(r)); if (o) { o.id = r.id || o.id; add(o, r); } else own.push({ name: r.name, id: r.id || '', ch: chOf(r.ch), kind: 'agent', cur: num(r.cur), last: num(r.last), stock: num(r.stock), rate: num(r.rate), team: 0, names: [up(r.name)] }); }
    return [...own, ...T.values()];
  }
  /** Why to phone this person: [{ t: topic, w: tags at stake in a month, en, ask }], the weightiest first. o: { ym, d, days, red } */
  function reasons(u, k, o) {
    const out = [], part = Math.min(1, o.d / 30), send = Math.max(0, Math.ceil(u.rate * o.days - u.stock)), box = Math.max(5, Math.ceil(send / 5) * 5), team = u.kind === 'tl' ? 'The team' : 'He';
    if (u.cur > 0 && u.stock <= 0) out.push({ t: 'stock', k: 'out', w: Math.max(u.cur, u.rate * 25) * 1.2, en: `No stock, but working: ${fmt(u.cur)} tags this month`, ask: `Ask which classes are needed. About ${fmt(box)} tags last ${o.days} days.`, send: box });
    else if (u.cur > 0 && u.rate >= 1 && u.stock / u.rate < o.red) out.push({ t: 'stock', k: 'low', w: u.rate * 20, en: `Stock for ${fmt(Math.max(0, Math.floor(u.stock / u.rate)))} more days (${fmt(u.stock)} tags)`, ask: `Ask which classes are needed. About ${fmt(box)} tags last ${o.days} days.`, send: box });
    if (o.d >= 5) {
      const want = u.last * part;
      if (!u.cur && u.last >= 10) out.push({ t: 'work', k: 'stopped', w: u.last, en: `Stopped: ${fmt(u.last)} tags last month, none this month`, ask: u.stock > 0 ? `${fmt(u.stock)} tags lie there. Ask what keeps the work from going on.` : 'Ask why the work stopped and if stock is needed.' });
      else if (u.cur && u.last >= 30 && u.cur < want * 0.6) out.push({ t: 'work', k: 'drop', w: (want - u.cur) / part, en: `Down ${fmt((1 - u.cur / want) * 100)}%: ${fmt(u.cur)} tags, last month ${fmt(want)} by this day`, ask: 'Ask what changed since last month.' });
      else if (!u.cur && u.last < 10 && u.stock >= 50) out.push({ t: 'work', k: 'idle', w: u.stock * 0.2, en: `${fmt(u.stock)} tags lie unused`, ask: 'Ask if the work starts again, or take the stock back.' });
    }
    if (k && k.n >= 15 && k.full / k.n < 0.5) out.push({ t: 'kyc', k: 'kyc', w: (k.n - k.full) * 0.5, en: `Full KYC only ${Math.round(k.full / k.n * 100)}% (${fmt(k.full)} of ${fmt(k.n)} tags)`, ask: 'Ask to complete the KYC of every customer at the time of issue.' });
    return out.sort((a, b) => b.w - a.w);
  }
  /** The list of one day. memos: the robot's memory; a person he spoke to in the last three days is left in peace, later he comes back when nothing got better. */
  function build(x) {
    const now = x.now || Date.now(), today = dayKey(now), ym = x.ym || today.slice(0, 7), o = { days: num(x.days) || 15, red: num(x.red) || 7, d: ym === today.slice(0, 7) ? Math.max(0, Number(today.slice(8)) - 1) : dim(ym) };
    const K = new Map(); if ((x.kyc || []).some((k) => num(k.full) > 0)) for (const k of x.kyc) K.set(keyOf(k), k);
    const M = new Map(); for (const m of x.memos || []) { const k = keyOf(m), p = M.get(k); if (!p || m.at > p.at) M.set(k, m); }
    const L = [];
    for (const u of units(x.rows)) {
      const k = u.names.reduce((s, n) => { const z = K.get(`${u.ch}~${n}`); if (z) { s.n += num(z.n); s.full += num(z.full); } return s; }, { n: 0, full: 0 }), R = reasons(u, k, o); if (!R.length) continue;
      const m = M.get(keyOf(u)), age = m ? Math.round((Date.parse(today) - Date.parse(dayKey(m.at))) / DAY) : null; if (m && age < 3 && age >= 0) continue;
      const again = m && age <= 21; L.push({ name: u.name, id: u.id, ch: u.ch, kind: u.kind, team: u.team, why: R.slice(0, 2).map((r) => r.en), ask: R[0].ask, t: R[0].t, k: R[0].k, send: R[0].send || 0, again: again ? `You spoke ${age} days ago${m.said ? `: “${String(m.said).slice(0, 70)}”` : ''}` : '', w: (R[0].w + R.slice(1).reduce((s, r) => s + r.w * 0.3, 0)) * (again ? 1.15 : 1), base: { ym, n: k.n, full: k.full, cur: u.cur, stock: u.stock } });
    }
    L.sort((a, b) => b.w - a.w); const n = x.n || 10, out = [], per = {}; for (const c of L) if (out.length < n && (per[c.t] || 0) < Math.ceil(n * 0.4)) { per[c.t] = (per[c.t] || 0) + 1; out.push(c); }
    for (const c of L) { if (out.length >= n) break; if (!out.includes(c)) out.push(c); }
    return out.sort((a, b) => b.w - a.w).map(({ w, ...c }) => c);
  }
  const words = (q) => ` ${String(q || '').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()} `;
  /** "aaj kisko call karna hai", "aaj ke 10 call dikhao" — a question about today, not about whom he has already phoned. */
  function asks(q) {
    const t = words(q), call = / (call|calls|kol|phone|fon|baat|bat) /.test(t); if (!call || / (tha|thi|kiya|kia|hua|hui|par|pe) /.test(t)) return false;
    return / (kisko|kisse|kis kis ko|kis ko|kinko|kin ko|kis se|kaun|whom) .*(karna|karni|karu|karun|karo|lagana|lagau|lagaun|to call) /.test(t) || / (aaj ke|aaj ki|today s|todays|roz ke|10|das) .*(call|calls|kol|phone|fon) /.test(t) || / (call|kol|phone) (list|ki list|wali list) /.test(t);
  }

  const M = { day: '', list: null, marks: {}, p: null, kyc: true };
  FF.callList = { rules: { units, reasons, build, asks, keyOf, dayKey }, today, card, state: () => (M.day === dayKey() && M.list ? { list: M.list, left: left(), marks: M.marks } : null) };
  if (typeof document === 'undefined') return;

  // ================================================================ DATA
  const api = (p, m, b) => FF.auth.api(`/api/calls${p}`, m || 'GET', b), within = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), ms))]);
  const rowsNow = () => { try { const R = FF.smartQ && FF.smartQ._rows; return R ? [...(R.ffRows() || []), ...(R.gvRows() || [])] : []; } catch { return []; } };
  async function data() {
    const jobs = [FF.smartQ ? null : FF.lazy.inject('smartQ'), FF.gv && FF.gv.need ? FF.gv.need('report') : null, FF.lazy.need('performance').then(() => { const P = FF.pages && FF.pages.performance; return P && P.ensureLoaded ? P.ensureLoaded() : null; }), mobiles()];
    await within(Promise.allSettled(jobs), 60e3); const rows = rowsNow(); if (!rows.some((r) => chOf(r.ch) === 'ff') || !rows.some((r) => chOf(r.ch) === 'gv')) throw new Error('not ready'); return rows;
  }
  async function mobiles() { try { if (!FF.agentMobiles) await FF.lazy.inject('kpiDetail'); if (FF.agentMobiles && FF.agentMobiles.canSee()) await FF.agentMobiles.load(); } catch { /* no numbers */ } }
  async function kycNow() {
    const all = FF.model && FF.model.loadKycAll ? await within(FF.model.loadKycAll(), 45e3) : null; if (!all) return null; const cur = FF.util.reportYm ? FF.util.reportYm() : '', m = new Map();
    for (const r of all) { if (cur && r.ym !== cur) continue; const name = r.gvName || r.agent; if (!name) continue; const x = { ch: r.gvName ? 'gv' : 'ff', name }, k = keyOf(x), o = m.get(k) || { ...x, n: 0, full: 0 }; o.n += num(r.n); if (r.kyc === 'full') o.full += num(r.n); m.set(k, o); } return [...m.values()];
  }
  const memos = async () => { try { return ((await FF.auth.api(`/api/robot/memo?t=${Date.now()}`)) || {}).items || []; } catch { return []; } };
  const take = (r) => { M.day = r.day; M.list = r.list; M.marks = r.marks || {}; M.kyc = r.kyc !== false; return M; };
  /** Today's list: the saved one, or a new one as soon as the figures of both channels are there. fresh: make it again (what is done stays done). */
  function today(fresh) {
    if (!fresh && M.day === dayKey() && M.list) return Promise.resolve(M); if (M.p) return M.p;
    M.p = (async () => {
      const r = await api(`?t=${Date.now()}`); if (!fresh && r.list) return take(r); const [rows, kyc, mem] = await Promise.all([data(), kycNow(), memos()]), c = FF.config || {}, f = c.features || {}, th = c.thresholds || {};
      const done = Object.values(r.marks || {}).filter((x) => x.s === 'done').map((x) => x.k), old = fresh ? (r.list || []).filter((x) => done.includes(keyOf(x))) : [];
      const list = [...old, ...build({ rows, kyc: kyc || [], memos: mem, days: f.suggestDays, red: th.coverRed, ym: FF.util.reportYm ? FF.util.reportYm() : '' }).filter((x) => !old.some((y) => keyOf(y) === keyOf(x)))].slice(0, 10);
      return take(await api('', 'POST', { day: r.day, list, kyc: !!kyc, fresh: !!fresh }));
    })().finally(() => { M.p = null; }); return M.p;
  }
  const left = () => (M.list || []).filter((x) => !['done', 'skip'].includes((M.marks[keyOf(x)] || {}).s));
  const HI = { out: 'स्टॉक ख़त्म है और काम चालू है', low: 'स्टॉक जल्दी ख़त्म होने वाला है', stopped: 'इस महीने काम बंद है', drop: 'काम काफ़ी कम हो गया है', idle: 'स्टॉक पड़ा है पर काम नहीं हो रहा', kyc: 'के वाई सी बहुत कम पूरी हो रही है' };
  /** Board card and sentence of the robot. */
  async function card(nm) {
    try { await today(); } catch { return { mood: 'curious', icon: '📞', title: 'The list is not ready yet', head: 'The figures are still loading. Please ask again in a minute.', view: 'text', rows: [], say: 'लिस्ट अभी बन रही है। एक मिनट बाद फिर पूछ लीजिए।' }; }
    const L = left(), go = [{ t: "📞 Open today's calls", k: 'hash', v: '#/calls' }]; if (!L.length) return { mood: 'happy', icon: '📞', title: "Today's calls are done", head: 'Nobody is left on the list.', view: 'text', rows: [], acts: go, say: 'आज के सारे कॉल हो गए बॉस। अब कोई बाकी नहीं है।' };
    return { mood: 'info', icon: '📞', title: `${L.length} ${L.length === 1 ? 'person' : 'people'} to call today`, head: L[0].why[0], view: 'list', full: true, acts: go, rows: L.slice(0, 5).map((x) => ({ name: x.name, sub: `${x.ch === 'gv' ? 'GV' : 'FF'} · ${x.why[0]}`, val: '' })),
      say: `बॉस, आज ${L.length === 1 ? 'एक ही फ़ोन बाकी है' : `${fmt(L.length)} लोगों को फ़ोन करना है`}। ${L.slice(0, 2).map((x, i) => `${i ? 'फिर ' : L.length > 1 ? 'सबसे पहले ' : ''}${x.kind === 'tl' ? 'टी एल ' : ''}${nm(x.name)}, ${HI[x.k] || 'बात करनी है'}।`).join(' ')}${L.length > 2 ? ' बाकी नाम लिस्ट में हैं।' : ''}` };
  }

  // ================================================================ PAGE
  const v = { root: null, open: '', past: null, busy: '' }, TP = { stock: ['Stock', '#c2410c'], work: ['Work', '#1d4ed8'], kyc: ['KYC', '#0f766e'] }, ST = { done: ['✅ Spoke', 'ok'], noans: ['📵 No answer', 'warn'], skip: ['⏭ Not today', 'mute'] };
  const esc = (s) => FF.util.esc(s), mob = (x) => { try { return String((FF.agentMobiles && FF.agentMobiles.canSee() && FF.agentMobiles.of({ id: x.id, name: x.name })) || '').replace(/\D/g, '').slice(-10); } catch { return ''; } };
  const message = (x) => `Hello ${x.name}, ${{ out: 'your FASTag stock is finished. Please tell us how many tags you need, class-wise, and we will send them.', low: 'your FASTag stock is about to run out. Please tell us how many tags you need, class-wise.', stopped: 'no tag was issued this month. Is there any problem? Please tell us, we will help.', drop: 'your issuance is lower than last month. Is there any problem? Please tell us, we will help.', idle: 'you have FASTags in stock, but no tag was issued this month. Is there any problem? Please tell us.', kyc: 'many of your tags are without full KYC this month. Please complete the KYC of every customer at the time of issue.' }[x.k]}\n- ApnaPayment`;
  function row(x, i) {
    const k = keyOf(x), m = M.marks[k], s = m && ST[m.s], n = mob(x), [tn, tc] = TP[x.t], sure = v.open === k, fin = m && m.s !== 'noans';
    return `<li class="cl-row${fin ? ' fin' : ''}" data-k="${esc(k)}"><span class="cl-n">${fin ? '✓' : i + 1}</span><div class="cl-who"><a href="#/masterSearch?q=${encodeURIComponent(x.name)}&id=${encodeURIComponent(x.id || '')}&ch=${x.ch}"><b>${esc(x.name)}</b></a><small>${x.ch === 'gv' ? 'GV Partner' : 'First Forward'} · ${x.kind === 'tl' ? `TL, team of ${fmt(x.team)}` : 'direct agent'}</small><span class="cl-tag" style="--c:${tc}">${tn}</span>${s ? `<span class="cl-st ${s[1]}">${s[0]}</span>` : ''}</div>
      <div class="cl-why">${x.why.map((w, j) => `<p${j ? ' class="two"' : ''}>${esc(w)}</p>`).join('')}<p class="cl-ask">${esc(x.ask)}</p>${x.again ? `<p class="cl-again">📌 <code>${esc(x.again)}</code></p>` : ''}${m && m.note ? `<p class="cl-note">💬 <code>${esc(m.note)}</code></p>` : ''}</div>
      <div class="cl-do">${n ? `<a class="btn primary" href="tel:${n}">📞 ${n}</a><a class="btn" target="_blank" rel="noopener" href="https://wa.me/91${n}?text=${encodeURIComponent(message(x))}">💬 WhatsApp</a>` : '<small class="dim">No mobile number saved</small>'}${fin ? `<button type="button" class="btn small" data-cl="undo">↺ Undo</button>` : `<button type="button" class="btn cl-ok" data-cl="open">✅ Spoke</button><button type="button" class="btn small" data-cl="noans">📵 No answer</button><button type="button" class="btn small" data-cl="skip">⏭ Not today</button>`}${x.send && !fin ? `<a class="btn small" href="#/tagRequest?agent=${encodeURIComponent(x.name)}&id=${encodeURIComponent(x.id || '')}&ch=${x.ch}${x.kind === 'tl' ? '&kind=tl' : ''}&q=VC4:${x.send}">🏷️ Request ${fmt(x.send)}</a>` : ''}</div>
      ${sure ? `<form class="cl-form"><input class="input" name="note" maxlength="160" placeholder="What did they say? For example: sends the order tomorrow" autocomplete="off"><button class="btn primary">Save</button><button type="button" class="btn" data-cl="close">Cancel</button></form>` : ''}</li>`;
  }
  /** Calls of the last two weeks with what became of them. */
  function past() {
    const R = FF.robotMind && FF.robotMind.rules; if (!R || !v.past) return ''; const U = units(rowsNow()), now = Date.now(), t0 = dayKey(now), ym = FF.util.reportYm ? FF.util.reportYm() : t0.slice(0, 7);
    const L = v.past.memos.filter((m) => dayKey(m.at) < t0 && now - m.at < 14 * DAY).map((m) => { const u = U.find((z) => keyOf(z) === keyOf(m)); if (!u || !m.base || (m.topic === 'kyc' && !v.past.kyc)) return null; const k = (v.past.kyc || []).filter((z) => chOf(z.ch) === u.ch && u.names.includes(up(z.name))).reduce((s, z) => ({ n: s.n + z.n, full: s.full + z.full }), { n: 0, full: 0 }); return { m, o: R.outcome(m, { ym, ...k, cur: u.cur, stock: u.stock }) }; }).filter(Boolean); if (!L.length) return '';
    const good = L.filter((x) => x.o.state === 'better').length;
    return `<section class="card cl-past"><h3>What became of the earlier calls</h3><p class="cl-sum"><b>${fmt(good)}</b> of ${fmt(L.length)} calls of the last 14 days helped</p><ul>${L.map(({ m, o }) => `<li class="${o.state}"><span>${o.state === 'better' ? '✅' : '⏳'}</span><div><b>${esc(m.name)}</b><small>${new Date(m.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}${m.said ? ` · <code>“${esc(m.said)}”</code>` : ''}</small></div><em>${esc(o.en)}</em></li>`).join('')}</ul></section>`;
  }
  function paint() {
    const el = v.root; if (!el || !el.isConnected || !M.list) return; const L = M.list, S = (s) => L.filter((x) => (M.marks[keyOf(x)] || {}).s === s).length, d = S('done'), open = left().length, order = [...L].sort((a, b) => { const f = (x) => ({ done: 2, skip: 2, noans: 1 }[(M.marks[keyOf(x)] || {}).s] || 0); return f(a) - f(b); });
    el.innerHTML = `<section class="card cl-top"><div><h2>📞 Today's calls</h2><p>${L.length ? (open ? `${fmt(open)} left${open > 1 ? ', the most important first' : ''}` : 'All calls of today are done') : 'Nobody needs a call today'}</p></div><div class="cl-bar" role="img" aria-label="${d} of ${L.length} done"><i style="width:${L.length ? Math.round(d / L.length * 100) : 100}%"></i></div><b class="cl-cnt">${fmt(d)}/${fmt(L.length)}</b><button type="button" class="btn small" data-cl="fresh">↻ Make the list again</button></section>
      ${M.kyc ? '' : '<div class="notice small">The KYC figures had not arrived when this list was made. Make the list again to include them.</div>'}<ol class="cl-list">${order.map(row).join('')}</ol>${past()}`;
    const i = el.querySelector('.cl-form input'); if (i) i.focus();
  }
  async function mark(k, s, note) {
    const x = M.list.find((z) => keyOf(z) === k); if (!x || v.busy) return; v.busy = k; const old = M.marks[k];
    try {
      const r = await api('/mark', 'POST', { day: M.day, k, s, note: note || '' }); M.marks = r.marks; v.open = '';
      if (s === 'done') {
        const L = await memos(), was = L.find((m) => keyOf(m) === k && m.status !== 'done' && m.topic === x.t), id = was ? was.id : `mm${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
        await FF.auth.api('/api/robot/memo', 'POST', { id, name: x.name, ch: x.ch, kind: x.kind, topic: x.t, how: 'call', said: note || '', at: Date.now(), base: x.base, told: null, status: 'open' }); FF.util.toast('Saved. The robot tells you tomorrow what became of it.', 'ok');
        await api('/mark', 'POST', { day: M.day, k, s, note: note || '', memo: id }).then((z) => { M.marks = z.marks; });
      } else if (!s && old && old.memo) { const m = (await memos()).find((z) => z.id === old.memo); if (m) await FF.auth.api('/api/robot/memo', 'POST', { ...m, status: 'done', at: Date.now() - 40 * DAY }); }
      if (FF.mascot && FF.mascot._mind && FF.mascot._mind()) FF.mascot._mind().load(true); if (s === 'done' && FF.mascot && FF.mascot.cheer) FF.mascot.cheer();
    } catch { FF.util.toast('This could not be saved. Please try again.', 'err'); } finally { v.busy = ''; paint(); }
  }
  function wire(el) {
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-cl]'); if (!b) return; const a = b.dataset.cl, r = b.closest('[data-k]'), k = r && r.dataset.k; if (a === 'open') { v.open = k; paint(); } else if (a === 'close') { v.open = ''; paint(); } else if (a === 'fresh') { b.disabled = true; b.textContent = 'Making the list…'; today(true).then(() => load(), () => FF.util.toast('The figures are still loading. Please try again in a minute.', 'err')).finally(paint); } else mark(k, a === 'undo' ? '' : a); });
    el.addEventListener('submit', (e) => { e.preventDefault(); mark(e.target.closest('[data-k]').dataset.k, 'done', e.target.note.value.trim()); });
  }
  async function load() { if (!FF.robotMind) await FF.lazy.inject('robotMind').catch(() => {}); const [rows, mem, kyc] = await Promise.all([data().catch(() => null), memos(), kycNow()]); if (rows) v.past = { memos: mem, kyc }; }
  async function render(host) {
    host.innerHTML = '<div class="cl"></div>'; v.root = host.firstChild; v.open = ''; wire(v.root); v.root.innerHTML = FF.util.spinner("Making today's list from issuance, stock and KYC…");
    const mine = v.root, go = async (n) => { try { await today(); } catch { if (n < 20 && mine.isConnected) { setTimeout(() => go(n + 1), 6000); return; } if (mine.isConnected) mine.innerHTML = '<section class="card"><p>The figures are still loading. Please open this page again in a few minutes.</p></section>'; return; } if (!mine.isConnected) return; paint(); await mobiles(); if (v.open === '') paint(); await load(); if (v.open === '') paint(); };
    M.day = ''; void go(0);
  }
  FF.pages = FF.pages || {}; FF.pages.calls = { title: "Today's calls", render };
})(typeof window !== 'undefined' ? window : globalThis);
