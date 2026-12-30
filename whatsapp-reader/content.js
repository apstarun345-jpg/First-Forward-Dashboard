// First Forward · WhatsApp tag reader. It never types or sends anything in WhatsApp.
// 1) The chat list: when a chosen chat shows a new last message, that preview is read.
// 2) The open chat: every new incoming message is read in full.
// 3) Scan (button in the extension, or the auto-scan timer): opens each chosen chat in turn,
//    scrolls up to the look-back day, reads the asks and moves on. Opening a chat is the only click it makes.
(() => {
  'use strict';
  const sent = new Set(), lastPreview = new Map(), queue = [];
  let cfg = { on: true, chats: [], names: [], back: 1, auto: 0 };
  let scanning = false;
  const load = () => chrome.storage.sync.get(['on', 'chats', 'back', 'auto', 'all']).then((x) => {
    const names = String(x.chats || '').split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
    const a = Number(x.auto) || 0;
    cfg = { on: x.on !== false, names, chats: names.map((s) => s.toLowerCase()), back: Math.max(1, Number(x.back) || 1), auto: Math.max(0, a), quick: a < 0 ? -a : 0, all: x.all === true };
  }).catch(() => {});
  load();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const wanted = (chat) => { const c = norm(chat); return !!c && (cfg.all || cfg.chats.some((w) => c.includes(norm(w)))); };
  const looksLikeAsk = (t) => /\b(vc|class|cl)\s*-?\s*\d{1,2}\b|\b\d{1,2}\s*(wala|wale|wali)\s*\d|\b\d{1,4}\s*(pcs|tags?)\b/i.test(t);
  const push = (m) => { const k = `${m.chat}|${m.sender}|${m.text.replace(/\s+/g, ' ')}|${m.at.slice(0, 10)}`; if (sent.has(k) || !looksLikeAsk(m.text)) return; sent.add(k); if (sent.size > 5000) sent.clear(); queue.push(m); };

  // "[3:45 pm, 30/12/2026] Ramesh: " → { when: Date, sender }
  function readPre(pre) {
    const m = /^\[([^\]]+)\]\s*(.*?):\s*$/.exec(String(pre || '').trim() + ' ') || /^\[([^\]]+)\]\s*(.*?):/.exec(String(pre || ''));
    if (!m) return null;
    const dm = /(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})/.exec(m[1]); const tm = /(\d{1,2})[:.](\d{2})\s*([ap]\.?\s?m\.?)?/i.exec(m[1]);
    let when = null;
    if (dm) {
      let [a, b, c] = [Number(dm[1]), Number(dm[2]), Number(dm[3])], y, mo, d;
      if (a > 31) { y = a; mo = b; d = c; } else { y = c < 100 ? 2000 + c : c; if (b > 12) { mo = a; d = b; } else { d = a; mo = b; } }
      let h = tm ? Number(tm[1]) : 0; const mi = tm ? Number(tm[2]) : 0;
      if (tm && tm[3]) { const pm = /p/i.test(tm[3]); if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0; }
      when = new Date(y, mo - 1, d, h, mi);
      if (Number.isNaN(when.getTime())) when = null;
    }
    return { when, sender: m[2].trim() };
  }
  function openChatName() {
    const h = document.querySelector('#main header');
    if (!h) return '';
    const s = h.querySelector('span[dir="auto"][title]') || h.querySelector('[title]') || h.querySelector('span[dir="auto"]');
    return ((s && (s.getAttribute('title') || s.textContent)) || h.innerText.split('\n')[0] || '').trim();
  }
  const headerText = () => { const h = document.querySelector('#main header'); return h ? h.innerText.replace(/\s+/g, ' ').trim() : ''; };
  const isOpen = (title) => { const t = norm(title), n = norm(openChatName()); return !!n && (n === t || n.includes(t) || t.includes(n) || norm(headerText()).includes(t)); };
  function readOpenChat(cutoff) {
    let chat = openChatName(); if (!wanted(chat)) { const ht = norm(headerText()); const w = cfg.names.find((x) => ht.includes(norm(x))); if (!w) { if (!cfg.all || !ht) return 0; chat = openChatName() || ht.slice(0, 60); } else chat = w; }
    let n = 0;
    document.querySelectorAll('#main [data-pre-plain-text]').forEach((el) => {
      const box = el.closest('[data-id]') || el.parentElement;
      if (el.closest('.message-out') || (box && box.querySelector('[data-icon^="msg-"], [data-icon="tail-out"]'))) return;   // your own message (ticks): not an ask
      const info = readPre(el.getAttribute('data-pre-plain-text'));
      if (cutoff && (!info || !info.when || info.when < cutoff)) return;
      const body = el.querySelector('span.selectable-text, .copyable-text span') || el;
      const text = (body.innerText || '').trim();
      if (!text) return;
      const before = queue.length;
      push({ chat, sender: (info && info.sender) || chat, at: info && info.when ? stamp(info.when) : stamp(new Date()), text, from: cutoff ? 'scan' : 'open' });
      if (queue.length > before) n += 1;
    });
    return n;
  }
  const rowTitle = (row) => { const t = row.querySelector('span[dir="auto"][title]'); return t ? t.getAttribute('title').trim() : ''; };
  function readList() {
    const side = document.querySelector('#pane-side'); if (!side) return;
    side.querySelectorAll('[role="listitem"], [role="row"]').forEach((row) => {
      const chat = rowTitle(row);
      if (!wanted(chat)) return;
      const lines = (row.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const prev = lines.filter((x) => x !== chat && !/^\d{1,2}:\d{2}(\s?[ap]m)?$|^(yesterday|today)$|^\d{1,3}$|^\d{1,2}\/\d{1,2}\/\d{2,4}$/i.test(x)).sort((a, b) => b.length - a.length)[0] || '';
      if (!prev || lastPreview.get(chat) === prev) return;
      const first = !lastPreview.has(chat); lastPreview.set(chat, prev);
      if (first) return;   // what was already there when the page opened is not new
      const m = /^([^:]{2,40}):\s*(.+)$/.exec(prev);
      if (m && /^you$/i.test(m[1].trim())) return;   // your own message
      push({ chat, sender: m ? m[1] : chat, at: stamp(new Date()), text: m ? m[2] : prev, from: 'list' });
    });
  }
  function flush() {
    if (!queue.length) return Promise.resolve();
    const batch = queue.splice(0, 20);
    return new Promise((done) => {
      try { chrome.runtime.sendMessage({ type: 'wa-send', messages: batch }, () => { void chrome.runtime.lastError; done(); }); } catch { done(); }
    });
  }

  // ---- Scan: open each chosen chat, scroll back to the look-back day, read ----
  // The chat list: WhatsApp changes its page often, so look for the chat's name anywhere outside the open chat.
  const norm = (t) => String(t || '').toLowerCase().normalize('NFKC').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u00a0\u200b-\u200f\u202a-\u202e\u2060\ufe0f]/g, ' ').replace(/\s+/g, ' ').trim();
  const listRoot = () => document.querySelector('#pane-side') || document.querySelector('[aria-label*="chat list" i]') || document.querySelector('#side') || document.body;
  function nameHits(want) {
    const root = listRoot(), main = document.querySelector('#main'), out = [];
    root.querySelectorAll('[title], span[dir="auto"]').forEach((el) => {
      if (main && main.contains(el)) return;
      const t = norm(el.getAttribute('title') || el.textContent);
      if (t && t.length < 200 && t.includes(want)) out.push(el);
    });
    return out;
  }
  const rowOf = (el) => el.closest('[role="listitem"], [role="row"], [role="gridcell"], [role="button"], [tabindex]') || el.parentElement;
  function scrollerOf(el) {
    let x = el;
    while (x && x !== document.body) { const st = getComputedStyle(x); if (/(auto|scroll)/.test(st.overflowY) && x.scrollHeight > x.clientHeight + 20) return x; x = x.parentElement; }
    return null;
  }
  let lastWhy = '';
  async function findRow(name) {
    const want = norm(name);
    let hit = nameHits(want)[0];
    if (hit) return rowOf(hit);
    const any = listRoot().querySelector('span[dir="auto"][title], [role="listitem"], [role="row"]');
    const box = (any && scrollerOf(any)) || document.querySelector('#pane-side');
    if (box) {
      box.scrollTop = 0; await sleep(400);
      for (let i = 0; i < 80; i += 1) {
        hit = nameHits(want)[0]; if (hit) return rowOf(hit);
        const top = box.scrollTop; box.scrollTop = top + box.clientHeight * 0.8; await sleep(350);
        if (box.scrollTop === top) break;
      }
      box.scrollTop = 0;
    }
    lastWhy = `list:${document.querySelector('#pane-side') ? 'pane' : listRoot() === document.body ? 'none' : 'other'} rows:${document.querySelectorAll('[role="listitem"], [role="row"]').length} scroll:${box ? 'yes' : 'no'}`;
    return null;
  }
  function fire(el) {
    const r = el.getBoundingClientRect(), o = { bubbles: true, cancelable: true, view: window, button: 0, buttons: 1, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    try { el.dispatchEvent(new PointerEvent('pointerdown', { ...o, pointerType: 'mouse', isPrimary: true })); } catch { /* old browser */ }
    el.dispatchEvent(new MouseEvent('mousedown', o));
    try { el.dispatchEvent(new PointerEvent('pointerup', { ...o, buttons: 0, pointerType: 'mouse', isPrimary: true })); } catch { /* old browser */ }
    el.dispatchEvent(new MouseEvent('mouseup', { ...o, buttons: 0 }));
    el.dispatchEvent(new MouseEvent('click', { ...o, buttons: 0 }));
  }
  async function openRow(row, title) {
    row.scrollIntoView({ block: 'center' }); await sleep(250);
    const t = row.querySelector('span[dir="auto"][title]');
    const tries = [row.querySelector('[role="gridcell"]'), row.querySelector('div[tabindex]'), t, row].filter(Boolean);
    for (const el of tries) {
      fire(el);
      for (let i = 0; i < 12; i += 1) { if (isOpen(title)) return true; await sleep(250); }
    }
    const f = row.querySelector('[tabindex]') || row;   // last try: keyboard Enter on the row
    try { f.focus(); for (const type of ['keydown', 'keyup']) f.dispatchEvent(new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true })); } catch { /* ignore */ }
    for (let i = 0; i < 12; i += 1) { if (isOpen(title)) return true; await sleep(250); }
    return false;
  }
  function msgScroller() {
    let el = document.querySelector('#main [data-pre-plain-text]');
    while (el && el !== document.body) {
      const s = getComputedStyle(el);
      if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 20) return el;
      el = el.parentElement;
    }
    return null;
  }
  function oldestShown() {
    const all = document.querySelectorAll('#main [data-pre-plain-text]');
    for (const el of all) { const i = readPre(el.getAttribute('data-pre-plain-text')); if (i && i.when) return i.when; }
    return null;
  }
  async function scanChat(name, cutoff, maxUp = 50) {
    const row = await findRow(name);
    if (!row) return { name, state: `not found in the chat list (${lastWhy})` };
    const tEl = row.querySelector('span[dir="auto"][title], [title]');
    const title = ((tEl && (tEl.getAttribute('title') || tEl.textContent)) || name).trim();
    if (!(await openRow(row, title))) { const ht = headerText(); return { name, state: `could not open (open chat shows: ${ht ? ht.slice(0, 50) : 'nothing'})` }; }
    await sleep(1200);
    let still = 0, lastCount = 0, n = 0;
    for (let i = 0; i < maxUp; i += 1) {
      n += readOpenChat(cutoff);   // read what is on screen before going further up: WhatsApp drops the newer messages from the page as older ones load
      const old = oldestShown();
      if (old && old < cutoff) break;
      const box = msgScroller(); if (!box) break;
      box.scrollTop = 0; await sleep(1300);
      const count = document.querySelectorAll('#main [data-pre-plain-text]').length;
      if (count === lastCount) { still += 1; if (still >= 3) break; } else still = 0;   // the start of the chat
      lastCount = count;
    }
    n += readOpenChat(cutoff);
    while (queue.length) await flush();
    lastPreview.delete(title);   // the list reader takes the current preview as already seen
    return { name: title, state: 'read', asks: n };
  }
  async function activeChats() {
    const box = document.querySelector('#pane-side'); if (!box) return [];
    const out = []; box.scrollTop = 0; await sleep(500);
    for (let i = 0; i < 80 && out.length < 60; i += 1) {
      let older = 0;
      box.querySelectorAll('[role="row"], [role="listitem"]').forEach((row) => {
        const t = row.querySelector('span[dir="auto"][title]'); if (!t) return;
        const title = t.getAttribute('title').trim();
        const today = (row.innerText || '').split('\n').some((x) => /^\d{1,2}:\d{2}(\s?[ap]\.?m\.?)?$/i.test(x.trim()));
        if (!today) { older += 1; return; }
        if (!out.includes(title)) out.push(title);
      });
      if (older > 8) break;   // past today's chats (pinned old chats at the top are skipped)
      const top = box.scrollTop; box.scrollTop = top + box.clientHeight * 0.8; await sleep(400);
      if (box.scrollTop === top) break;
    }
    box.scrollTop = 0;
    return out;
  }
  async function scanAll(why) {
    if (scanning || (!cfg.names.length && !cfg.all)) return;
    scanning = true;
    let names = cfg.names;
    if (!names.length) names = await activeChats();   // every chat: those with a message today (time shown in the list), newest first
    const t0 = new Date(), cutoff = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - (cfg.back - 1));
    const out = [];
    quickSeen.clear();
    await chrome.storage.local.set({ scan: { running: true, at: t0.toLocaleString(), why, chats: [] } }).catch(() => {});
    try {
      for (const name of names) {
        let r; try { r = await scanChat(name, cutoff); } catch { r = { name, state: 'could not read' }; }
        out.push(r);
        await chrome.storage.local.set({ scan: { running: true, at: t0.toLocaleString(), why, chats: out } }).catch(() => {});
      }
    } finally {
      scanning = false;
      await chrome.storage.local.set({ scan: { running: false, at: t0.toLocaleString(), done: new Date().toLocaleString(), why, chats: out }, lastScan: Date.now() }).catch(() => {});
    }
  }

  // Quick watch (every few seconds): only a chosen chat whose last message in the list changed is opened and read.
  const quickSeen = new Map();
  let quickBusy = false;
  const badgeOf = (row) => { const n = (row.innerText || '').split('\n').map((x) => x.trim()).filter((x) => /^\d{1,3}$/.test(x)).map(Number); return n.length ? n[n.length - 1] : 0; };
  async function quickWatch() {
    if (!cfg.on || !cfg.quick || scanning || quickBusy || !document.querySelector('#pane-side')) return;
    if (!cfg.all && !cfg.names.length) return;
    quickBusy = true;
    try {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const todo = [];
      document.querySelectorAll('#pane-side [role="row"], #pane-side [role="listitem"]').forEach((row) => {
        const t = row.querySelector('span[dir="auto"][title]'); if (!t) return;
        const title = t.getAttribute('title').trim(); if (!wanted(title)) return;
        const sig = (row.innerText || '').replace(/\s+/g, ' ').trim();
        const was = quickSeen.get(title); quickSeen.set(title, sig);
        if (was === undefined || was === sig) return;   // first look, or nothing new
        // one new message: the chat list already shows it in full (read by the list reader). Two or more: open the chat to read them all.
        if (badgeOf(row) >= 2 && !isOpen(title)) todo.push(title);
      });
      for (const title of todo.slice(0, 5)) {
        scanning = true;
        try { await scanChat(title, today, 2); } catch { /* try again next round */ } finally { scanning = false; }
        const hit = nameHits(norm(title))[0], row = hit && (hit.closest('[role="row"], [role="listitem"]') || rowOf(hit));
        if (row) quickSeen.set(title, (row.innerText || '').replace(/\s+/g, ' ').trim());
        await chrome.storage.local.set({ quick: { at: new Date().toLocaleTimeString(), chat: title } }).catch(() => {});
      }
    } finally { quickBusy = false; }
  }
  setInterval(() => { quickWatch(); }, 5000);

  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === 'sync') load();
    if (area === 'local' && ch.scanAsk && ch.scanAsk.newValue) setTimeout(() => load().then(() => scanAll('button')), 100);
  });
  setInterval(() => {
    if (!cfg.on || scanning) return;
    try { readList(); readOpenChat(null); } catch { /* the page is still loading */ }
    flush();
  }, 3000);
  setInterval(async () => {   // auto scan
    if (!cfg.on || scanning || !cfg.auto || cfg.quick || !document.querySelector('#pane-side')) return;
    const { lastScan } = await chrome.storage.local.get(['lastScan']).catch(() => ({}));
    if (!lastScan || Date.now() - lastScan >= cfg.auto * 60e3) scanAll('auto');
  }, 60e3);
})();
