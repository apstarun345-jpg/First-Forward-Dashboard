/* Reminders (v3.125.1106) — the admin's own reminders. Three parts: the page (set one, see the list), the popup that comes at the set
   time on whatever page is open (soft bell at full volume, then the robot says it, for a minute unless it is answered), and "Remind me" on an agent / TL profile.
   Server: /api/reminders (GET list, POST add / change) and /api/reminders/act. Phone and Telegram are sent by the server. */
window.FF = window.FF || {}; FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, DAY = 864e5;
  const IC = {
    alarm: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M5 3L2.5 5.5M19 3l2.5 2.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/>',
    mute: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', sound: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>', open: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>'
  };
  const svg = (n, s) => `<svg width="${s || 18}" height="${s || 18}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;
  const REP = [['once', 'Once'], ['day', 'Every day'], ['week', 'Every week'], ['month', 'Every month']], VIA = [['screen', 'On screen'], ['robot', 'Robot voice'], ['phone', 'Phone'], ['tg', 'Telegram']];
  const S = { items: [], done: [], tg: null, at: 0, skew: 0, err: '' };
  let root = null, timer = null, form = null;
  const now = () => Date.now() + S.skew, mine = () => { try { return !!(FF.auth && FF.auth.isAdmin && FF.auth.isAdmin()); } catch { return false; } };
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }, hm = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const clock = (t) => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }).toUpperCase();
  const dayName = (t) => { const k = ymd(t); return k === ymd(now()) ? 'Today' : k === ymd(now() + DAY) ? 'Tomorrow' : k === ymd(now() - DAY) ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', ...(new Date(t).getFullYear() !== new Date(now()).getFullYear() ? { year: 'numeric' } : {}) }); };
  const late = (r) => now() - r.due > 10 * 60e3;

  // ------------------------------------------------------------------ list from the server
  function take(d) {
    if (!d || !d.ok) return; S.items = d.items || []; S.done = d.done || []; S.tg = d.tg; S.skew = (Number(d.now) || Date.now()) - Date.now(); S.at = Date.now(); S.err = '';
    paintList(); plan(); popup();
  }
  async function load() { if (!mine()) return; try { take(await FF.auth.api('/api/reminders')); } catch (e) { S.err = (e && e.message) || 'The reminders could not be read.'; paintList(); plan(); } }
  async function act(r, what, min) {
    const due = what === 'done' || what === 'later' || what === 'tomorrow' ? r.due : 0;
    closeCard(r.id);
    try { take(await FF.auth.api('/api/reminders/act', 'POST', { id: r.id, do: what, due, min })); return true; } catch (e) { U.toast((e && e.message) || 'Not saved. Please try again.', 'error'); load(); return false; }
  }
  /** Wakes at the next due time; asks the server again first, because it may have been answered on the phone. */
  function plan() {
    clearTimeout(timer); if (!mine()) return;
    const n = now(), next = Math.min(...S.items.flatMap((r) => [r.due, r.next]).filter((t) => t > n), n + 10 * 60e3);
    timer = setTimeout(load, Math.max(500, next - n + 250));
  }

  // ------------------------------------------------------------------ sound
  let ac = null, bellOut = null;
  function audio() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume().catch(() => {}); } catch { ac = null; } return ac; }
  const allowed = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
  /** The soft bell, as loud as the device is set to. → resolves when it has rung (false: the browser did not let it) */
  async function bell() {
    if (!allowed()) return false; const c = audio(); if (!c) return false;
    if (c.state !== 'running') await Promise.race([c.resume().catch(() => {}), new Promise((ok) => setTimeout(ok, 800))]); if (c.state !== 'running') return false;
    const out = c.createDynamicsCompressor(); out.threshold.value = -8; out.ratio.value = 12; out.connect(c.destination); bellOut = out; const t0 = c.currentTime + 0.05;
    [0, 1.1].forEach((s) => [[880, 1, 1.5], [1760, 0.45, 1], [2640, 0.2, 0.6]].forEach(([f, g, d]) => {
      const o = c.createOscillator(), a = c.createGain(); o.frequency.value = f; a.gain.setValueAtTime(0.0001, t0 + s); a.gain.exponentialRampToValueAtTime(g, t0 + s + 0.012); a.gain.exponentialRampToValueAtTime(0.0001, t0 + s + d); o.connect(a).connect(out); o.start(t0 + s); o.stop(t0 + s + d + 0.05);
    }));
    await new Promise((ok) => setTimeout(ok, 2500)); return true;
  }
  /** What the robot says: the hour in Hindi, then his own words. */
  function words(r) {
    if (late(r)) return `बॉस, एक रिमाइंडर छूट गया था: ${r.text}`;
    const d = new Date(r.due), h = d.getHours() % 12 || 12, m = d.getMinutes();
    return `बॉस, ${m ? `${h} बजकर ${m} मिनट हो गए हैं` : h === 1 ? '1 बज गया है' : `${h} बज गए हैं`}। याद दिला दूँ: ${r.text}`;
  }
  async function speak(text) {
    if (FF.mascot && FF.mascot.preview) { const t = Date.now(); try { if (await FF.mascot.preview(text) !== false || Date.now() - t > 600) return; } catch { /* the browser's voice */ } }
    try {
      const sy = window.speechSynthesis; if (!sy) return; const u = new SpeechSynthesisUtterance(text); u.lang = 'hi-IN'; u.volume = 1; u.rate = 0.95;
      const v = sy.getVoices().find((x) => /^hi/i.test(x.lang)); if (v) u.voice = v; sy.cancel(); sy.speak(u);
    } catch { /* no voice on this device */ }
  }
  // It rings for one minute (v3.125.1108): the bell every few seconds, the robot at the start and again half way, until it is answered
  // or Stop sound is pressed. Each turn rings in one tab only.
  const RING_MS = 60e3, TALK_MS = 28e3, GAP_MS = 2500, RANG = 'ffRemRang', rang = () => { try { return JSON.parse(localStorage.getItem(RANG) || '{}') || {}; } catch { return {}; } };
  const ringing = new Map();   // id → { due, end, talk: when the robot says it next }
  let loop = false, wake = null;
  const rest = (ms) => new Promise((ok) => { const t = setTimeout(ok, ms); wake = () => { clearTimeout(t); ok(); }; });
  const live = () => { for (const [id, x] of ringing) if (shown.get(id) !== x.due || Date.now() >= x.end) ringing.delete(id); stopBtn(); return ringing.size; };
  const stopBtn = () => document.querySelectorAll('#rem-pop [data-rem-quiet]').forEach((b) => { b.hidden = !ringing.has(b.closest('[data-rem-card]').dataset.remCard); });
  /** Silent at once. Without an id: all of them. */
  function quiet(id) {
    if (id ? !ringing.delete(id) : !ringing.size) return; if (!id) ringing.clear(); stopBtn(); if (ringing.size) return;
    if (bellOut) { try { bellOut.disconnect(); } catch { /* already */ } bellOut = null; }
    try { if (FF.mascot && FF.mascot.hushNow) FF.mascot.hushNow(); else window.speechSynthesis.cancel(); } catch { /* no voice */ }
    if (wake) wake();
  }
  function mark(list) { const L = rang(), keep = new Set(S.items.map((r) => r.id)); for (const r of list) L[r.id] = r.due; for (const k of Object.keys(L)) if (!keep.has(k)) delete L[k]; try { localStorage.setItem(RANG, JSON.stringify(L)); } catch { /* private window */ } }
  function begin(list) { const L = rang(), t = Date.now(), fresh = list.filter((r) => L[r.id] !== r.due && shown.get(r.id) === r.due); for (const r of fresh) ringing.set(r.id, { due: r.due, end: t + RING_MS, talk: t }); return fresh; }
  async function ring(list) {
    if (loop) { mark(begin(list)); stopBtn(); return; }   // this tab is ringing already: the new one joins in
    const go = async () => {
      const first = begin(list); if (!first.length) return; loop = true;
      try {
        if (!await bell()) { ringing.clear(); stopBtn(); return 'blocked'; }
        mark(first); let asked = Date.now();
        while (live()) {
          for (const [id, x] of [...ringing]) {
            const r = S.items.find((y) => y.id === id); if (!r || !ringing.has(id) || Date.now() < x.talk || !r.via.includes('robot')) continue;
            x.talk = Date.now() + TALK_MS; await Promise.race([speak(words(r)), rest(15e3)]);
          }
          if (!live()) break; await rest(GAP_MS); if (!live()) break;
          if (Date.now() - asked > 10e3) { asked = Date.now(); load(); }   // answered on the phone or in Telegram: stop here too
          await Promise.race([bell(), new Promise((ok) => setTimeout(ok, 4000))]);
        }
      } finally { loop = false; }
    };
    let out; try { if (navigator.locks && navigator.locks.request) out = await navigator.locks.request('ff-reminder-ring', { ifAvailable: true }, (l) => (l ? go() : null)); else out = await go(); } catch { /* silent */ }
    if (out !== 'blocked') return;
    // The browser keeps a page silent until it has been clicked once: ring with the first click, if it is still waiting then.
    const again = () => { document.removeEventListener('pointerdown', again, true); document.removeEventListener('keydown', again, true); setTimeout(() => { const still = S.items.filter((r) => shown.get(r.id) === r.due); if (still.length) ring(still); }, 400); };
    document.addEventListener('pointerdown', again, true); document.addEventListener('keydown', again, true);
  }

  // ------------------------------------------------------------------ popup
  const shown = new Map();   // id → due of the cards on screen
  const wrap = () => { let el = document.getElementById('rem-pop'); if (!el) { el = U.h('<div id="rem-pop" class="rem-pop" role="alertdialog" aria-modal="true" aria-label="Reminder"></div>'); document.body.appendChild(el); el.addEventListener('click', onCard); } return el; };
  function closeCard(id) { if (!shown.delete(id)) return; quiet(id); const el = document.getElementById('rem-pop'); if (!el) return; el.querySelector(`[data-rem-card="${CSS.escape(id)}"]`)?.remove(); if (!shown.size) el.remove(); }
  function popup() {
    const n = now(), due = S.items.filter((r) => r.due <= n && (r.via.includes('screen') || r.via.includes('robot')));
    for (const id of [...shown.keys()]) { const r = due.find((x) => x.id === id); if (!r || r.due !== shown.get(id)) closeCard(id); }
    const fresh = due.filter((r) => !shown.has(r.id)); if (!fresh.length) return;
    const el = wrap();
    for (const r of fresh) {
      shown.set(r.id, r.due);
      el.appendChild(U.h(`<section class="rem-card" data-rem-card="${esc(r.id)}"><div class="rem-card-h"><span class="rem-card-i">${svg('alarm', 30)}</span><div><span class="rem-card-t">${late(r) ? 'Missed reminder' : 'Reminder'}, ${late(r) && dayName(r.due) !== 'Today' ? `${esc(dayName(r.due))} ` : ''}${esc(clock(r.due))}</span><h2>${esc(r.text)}</h2></div><button type="button" class="rem-quiet" data-rem-quiet hidden>${svg('mute', 18)}Stop sound</button></div>
        ${r.link ? `<a class="rem-link" href="${esc(r.link)}" data-rem-go>${svg('open', 16)}Open the profile</a>` : ''}
        <button type="button" class="rem-done" data-rem-do="done">Done</button>
        <div class="rem-later"><button type="button" data-rem-do="later" data-min="10">In 10 min</button><button type="button" data-rem-do="later" data-min="60">In 1 hour</button><button type="button" data-rem-do="tomorrow">Tomorrow</button></div></section>`));
    }
    if (!el.contains(document.activeElement)) { const b = el.querySelector('.rem-done'); if (b && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) b.focus({ preventScroll: true }); }
    ring(fresh);
  }
  function onCard(e) {
    const card = e.target.closest('[data-rem-card]'), b = e.target.closest('[data-rem-do]'), id = card && card.dataset.remCard, r = id && S.items.find((x) => x.id === id);
    if (e.target.closest('[data-rem-go]')) { document.getElementById('rem-pop')?.remove(); shown.clear(); quiet(); timer && clearTimeout(timer); timer = setTimeout(load, 2 * 60e3); return; }   // it comes back if it is not answered
    if (e.target.closest('[data-rem-quiet]')) { quiet(id); card.querySelector('.rem-done').focus(); return; }
    if (b && r) act(r, b.dataset.remDo, Number(b.dataset.min) || 0);
  }

  // ------------------------------------------------------------------ form (page and "Remind me")
  const quicks = () => {
    const n = new Date(now()), at = (d, h) => new Date(n.getFullYear(), n.getMonth(), n.getDate() + d, h).getTime(), mon = ((8 - n.getDay()) % 7) || 7, L = [['In 30 min', now() + 30 * 60e3], ['In 1 hour', now() + 60 * 60e3]];
    if (at(0, 17) > now() + 60 * 60e3) L.push(['Today 5 PM', at(0, 17)]); L.push(['Tomorrow 10 AM', at(1, 10)]); if (mon > 1) L.push(['Monday 10 AM', at(mon, 10)]); return L;
  };
  const fresh = (o) => ({ id: '', text: '', at: now() + 60 * 60e3, quick: 'In 1 hour', rep: 'once', via: ['screen', 'robot', 'tg'], link: '', busy: false, ...(o || {}) });
  function formHtml(f) {
    const chip = (attr, k, l, on) => `<button type="button" class="rem-chip${on ? ' on' : ''}" ${attr}="${esc(k)}" aria-pressed="${on}">${esc(l)}</button>`;
    return `<label class="rem-l">Remind me to<input class="input" data-rem-text maxlength="300" value="${esc(f.text)}" placeholder="Call the bank about VC4 stock" autocomplete="off" aria-describedby="rem-err"></label>
      <div class="rem-f"><span class="rem-lt">Quick time</span><div class="rem-chips">${quicks().map(([l]) => chip('data-rem-quick', l, l, f.quick === l)).join('')}</div></div>
      <div class="rem-two"><label class="rem-l">Date<input class="input" type="date" data-rem-date value="${ymd(f.at)}" min="${ymd(now())}"></label><label class="rem-l">Time<input class="input" type="time" data-rem-time value="${hm(f.at)}"></label></div>
      <div class="rem-f"><span class="rem-lt">Repeat</span><div class="rem-chips">${REP.map(([k, l]) => chip('data-rem-rep', k, l, f.rep === k)).join('')}</div></div>
      <div class="rem-f"><span class="rem-lt">Tell me by</span><div class="rem-chips">${VIA.map(([k, l]) => chip('data-rem-via', k, l, f.via.includes(k))).join('')}</div>${f.via.includes('tg') && S.tg === false ? '<small class="rem-hint">Your private Telegram bot is not connected yet, so nothing can come there.</small>' : ''}</div>
      <p class="rem-err" id="rem-err" data-rem-err aria-live="polite"></p>
      <div class="rem-foot"><button type="submit" class="btn primary rem-save">${f.id ? 'Save changes' : 'Set reminder'}</button>${f.id ? '<button type="button" class="btn" data-rem-cancel>Cancel</button>' : ''}</div>`;
  }
  /** Makes `el` (a <form>) work. after(): called when it was saved. */
  function bindForm(el, f, after) {
    const paint = () => { el.innerHTML = formHtml(f); }, read = () => { f.text = el.querySelector('[data-rem-text]').value; };
    const err = (t) => { const p = el.querySelector('[data-rem-err]'); if (p) p.textContent = t || ''; };
    paint();
    el.addEventListener('input', (e) => {
      err(''); if (e.target.matches('[data-rem-text]')) read();
      if (e.target.matches('[data-rem-date],[data-rem-time]')) { const t = new Date(`${el.querySelector('[data-rem-date]').value}T${el.querySelector('[data-rem-time]').value || '10:00'}:00`).getTime(); f.at = Number.isFinite(t) ? t : 0; f.quick = ''; el.querySelectorAll('[data-rem-quick]').forEach((b) => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); }); }
    });
    el.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.type === 'submit') return; read();
      if (b.dataset.remQuick) { f.quick = b.dataset.remQuick; f.at = (quicks().find((q) => q[0] === f.quick) || [])[1] || f.at; } else if (b.dataset.remRep) f.rep = b.dataset.remRep; else if (b.dataset.remVia) { const k = b.dataset.remVia; f.via = f.via.includes(k) ? f.via.filter((x) => x !== k) : [...f.via, k]; } else if ('remCancel' in b.dataset) return after(false); else return;
      const a = ['remQuick', 'remRep', 'remVia'].find((k) => b.dataset[k]), sel = `[data-rem-${a.slice(3).toLowerCase()}="${b.dataset[a]}"]`; paint(); el.querySelector(sel)?.focus();
    });
    el.addEventListener('submit', async (e) => {
      e.preventDefault(); if (f.busy) return; read();
      if (!f.text.trim()) { err('Write what to remind you about.'); el.querySelector('[data-rem-text]').focus(); return; }
      if (f.quick && /^In /.test(f.quick)) f.at = quicks().find((q) => q[0] === f.quick)[1];
      if (!f.at || f.at < now() - 30e3) { err('Choose a time that is still to come.'); return; }
      if (!f.via.length) { err('Choose at least one way to be told.'); return; }
      f.busy = true; el.querySelector('.rem-save').disabled = true; audio();   // the click also allows the sound later
      try { const d = await FF.auth.api('/api/reminders', 'POST', { id: f.id || undefined, text: f.text, at: f.at, rep: f.rep, via: f.via, link: f.link }); take(d); U.toast(`Reminder set for ${dayName(f.at)}, ${clock(f.at)}`, 'success'); after(true); } catch (x) { err((x && x.message) || 'Not saved. Please try again.'); }
      f.busy = false; const sv = el.querySelector('.rem-save'); if (sv) sv.disabled = false;
    });
  }

  // ------------------------------------------------------------------ page
  const meta = (r) => `${(REP.find((x) => x[0] === r.rep) || REP[0])[1]} · ${VIA.filter(([k]) => r.via.includes(k)).map((x) => x[1]).join(', ')}${r.snoozed ? ' · asked again later' : ''}`;
  function paintList() {
    if (!root || !root.isConnected) return; const out = root.querySelector('[data-rem-list]'), nx = S.items.find((r) => r.due > now()), head = root.querySelector('[data-rem-next]');
    head.innerHTML = nx ? `${svg('alarm', 20)}<span>Next: ${esc(nx.text)}, ${esc(dayName(nx.due).replace(/^T/, 't'))} ${esc(clock(nx.due))}</span>` : '';
    if (!S.at) { out.innerHTML = S.err ? `<p class="empty-state">${esc(S.err)}</p>` : U.spinner('Reading your reminders'); return; }
    const row = (r) => `<li class="rem-row${r.done ? ' is-done' : r.due <= now() ? ' is-due' : ''}"><div class="rem-when"><b>${esc(clock(r.done ? r.doneAt : r.due))}</b><span>${esc(dayName(r.done ? r.doneAt : r.due))}</span></div>
      <div class="rem-what"><b>${r.link ? `<a href="${esc(r.link)}">${esc(r.text)}</a>` : esc(r.text)}</b><span>${r.done ? 'Done' : esc(meta(r))}</span></div>
      <div class="rem-acts">${r.done ? '' : `<button type="button" class="rem-ib" data-rem-edit="${esc(r.id)}" aria-label="Change: ${esc(r.text)}" title="Change">${svg('edit', 17)}</button>`}<button type="button" class="rem-ib" data-rem-del="${esc(r.id)}" aria-label="Delete: ${esc(r.text)}" title="Delete">${svg('bin', 17)}</button><button type="button" class="rem-ok" data-rem-${r.done ? 'undo' : 'ok'}="${esc(r.id)}" aria-label="${r.done ? 'Undo' : 'Done'}: ${esc(r.text)}">${r.done ? 'Undo' : 'Done'}</button></div></li>`;
    out.innerHTML = `<div class="rem-lh"><h2>Coming up</h2><span>${U.fmt(S.items.length)} pending</span></div>${S.items.length ? `<ul class="rem-ul">${S.items.map(row).join('')}</ul>` : '<p class="rem-none">No reminders yet. Write one in the form and choose a time.</p>'}
      ${S.done.length ? `<div class="rem-lh rem-lh2"><h2>Done</h2><span>last ${U.fmt(S.done.length)}</span></div><ul class="rem-ul">${S.done.map(row).join('')}</ul>` : ''}`;
  }
  function paintForm(f) {
    const old = root.querySelector('[data-rem-form]'), el = old.cloneNode(false); old.replaceWith(el); form = f || fresh();
    root.querySelector('[data-rem-ft]').textContent = form.id ? 'Change reminder' : 'New reminder'; bindForm(el, form, () => paintForm());
  }
  function render(el) {
    root = el;
    el.innerHTML = `<div class="rem"><header class="rem-head"><div><span>Management</span><h1>Reminders</h1></div><div class="rem-next" data-rem-next></div></header>
      <div class="rem-cols"><section class="rem-box rem-new"><div class="rem-lh"><h2 data-rem-ft>New reminder</h2><button type="button" class="btn small" data-rem-test>${svg('sound', 16)} Test sound</button></div><form class="rem-form" data-rem-form novalidate></form></section>
      <section class="rem-box rem-listbox" data-rem-list></section></div></div>`;
    paintForm(); paintList();
    el.querySelector('.rem').addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset, id = d.remEdit || d.remDel || d.remOk || d.remUndo, r = id && [...S.items, ...S.done].find((x) => x.id === id);
      if ('remTest' in d) { b.disabled = true; const ok = await bell(); if (ok) await speak('बॉस, रिमाइंडर की आवाज़ ऐसी आएगी।'); else U.toast('The browser did not allow the sound. Click once more.', 'warn'); b.disabled = false; return; }
      if (!r) return;
      if (d.remEdit) { paintForm(fresh({ id: r.id, text: r.text, at: r.due, quick: '', rep: r.rep, via: r.via.slice(), link: r.link })); root.querySelector('.rem-new').scrollIntoView({ block: 'nearest' }); root.querySelector('[data-rem-text]').focus(); } else if (d.remOk) act(r, 'done'); else if (d.remUndo) act(r, 'undo'); else if (d.remDel) {
        if (d.sure) { act(r, 'delete'); return; } d.sure = '1'; b.classList.add('sure'); b.textContent = 'Delete?'; setTimeout(() => { if (b.isConnected) { delete d.sure; b.classList.remove('sure'); b.innerHTML = svg('bin', 17); } }, 3500);
      }
    });
    load();
  }
  FF.pages.reminders = { title: 'Reminders', render };

  /** "Remind me" on a profile. info: { ch, kind, name, id, mobile } */
  function open(info) {
    if (!info || !info.name) return; document.getElementById('rem-dlg')?.remove();
    let mob = String(info.mobile || '').replace(/\D/g, '').slice(-10);
    if (!mob) { try { const q = FF.masterProfile && FF.masterProfile.quick({ kind: `${info.ch}-${info.kind}`, name: info.name, sub: info.id || '', tlSet: new Set(), classMap: new Map(), bars: new Set() }); mob = String((q && q.mobile) || '').replace(/\D/g, '').slice(-10); } catch { /* without the number */ } }
    const el = U.h(`<div class="rem-dlg" id="rem-dlg" role="dialog" aria-modal="true" aria-labelledby="rem-dt"><div class="rem-box"><div class="rem-lh"><h2 id="rem-dt">Remind me</h2><button type="button" class="rem-ib" data-rem-x aria-label="Close">${svg('x')}</button></div><form class="rem-form" novalidate></form></div></div>`);
    const back = document.activeElement, close = () => { el.remove(); document.removeEventListener('keydown', key); if (back && back.focus) back.focus(); }, key = (e) => { if (e.key === 'Escape') close(); };
    const link = `#/masterSearch?q=${encodeURIComponent(info.name)}${info.id ? `&id=${encodeURIComponent(info.id)}` : ''}&ch=${info.ch === 'gv' ? 'gv' : 'ff'}`;
    document.body.appendChild(el); document.addEventListener('keydown', key); el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-rem-x]')) close(); });
    bindForm(el.querySelector('form'), fresh({ text: `Call ${info.name}${mob.length === 10 ? `, ${mob}` : ''}`, link: link.replace(/'/g, '%27').replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29')) }), close); el.querySelector('[data-rem-text]').focus(); if (!S.at) load();
  }
  FF.reminders = { open, load, _state: S, _words: words, _bell: bell };

  // ------------------------------------------------------------------ always on, for the admin
  let tries = 0; const start = () => { if (mine()) return load(); if (++tries < 60) setTimeout(start, 3000); }; start();
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - S.at > 60e3) load(); });
  window.addEventListener('online', () => load());
})(window.FF);
