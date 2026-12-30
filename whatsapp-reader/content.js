// First Forward · WhatsApp tag reader. READ-ONLY: looks at the page, never types, clicks or sends anything in WhatsApp.
// 1) The chat list: when a chosen chat shows a new last message, that preview is read.
// 2) The open chat: every new incoming message is read in full.
(() => {
  'use strict';
  const sent = new Set(), lastPreview = new Map();
  let cfg = { on: true, chats: [] };
  const load = () => chrome.storage.sync.get(['on', 'chats']).then((x) => { cfg = { on: x.on !== false, chats: String(x.chats || '').split(/[\n,]/).map((s) => s.trim().toLowerCase()).filter(Boolean) }; }).catch(() => {});
  load(); chrome.storage.onChanged.addListener(load);
  const wanted = (chat) => { const c = String(chat || '').trim().toLowerCase(); return !!c && (cfg.chats.length ? cfg.chats.some((w) => c.includes(w)) : false); };
  const looksLikeAsk = (t) => /\b(vc|class|cl)\s*-?\s*\d{1,2}\b|\b\d{1,2}\s*(wala|wale|wali)\s*\d|\b\d{1,4}\s*(pcs|tags?)\b/i.test(t);
  const queue = [];
  const push = (m) => { const k = `${m.chat}|${m.sender}|${m.text}`; if (sent.has(k) || !looksLikeAsk(m.text)) return; sent.add(k); if (sent.size > 3000) sent.clear(); queue.push(m); };
  function openChatName() {
    const h = document.querySelector('#main header');
    const s = h && (h.querySelector('span[dir="auto"][title]') || h.querySelector('span[dir="auto"]'));
    return s ? (s.getAttribute('title') || s.textContent || '').trim() : '';
  }
  function readOpenChat() {
    const chat = openChatName(); if (!wanted(chat)) return;
    document.querySelectorAll('#main .message-in [data-pre-plain-text]').forEach((el) => {
      const pre = el.getAttribute('data-pre-plain-text') || '';   // "[3:45 pm, 30/12/2026] Ramesh: "
      const m = /^\[([^\]]+)\]\s*([^:]+):\s*$/.exec(pre.trim() + ' ') || /^\[([^\]]+)\]\s*(.*?):/.exec(pre);
      const body = el.querySelector('span.selectable-text, .copyable-text span') || el;
      const text = (body.innerText || '').trim();
      if (text) push({ chat, sender: m ? m[2].trim() : chat, at: m ? m[1] : '', text, from: 'open' });
    });
  }
  function readList() {
    const side = document.querySelector('#pane-side'); if (!side) return;
    side.querySelectorAll('[role="listitem"], [role="row"]').forEach((row) => {
      const title = row.querySelector('span[dir="auto"][title]'); const chat = title ? title.getAttribute('title').trim() : '';
      if (!wanted(chat)) return;
      const lines = (row.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean);
      const prev = lines.filter((x) => x !== chat && !/^\d{1,2}:\d{2}(\s?[ap]m)?$|^(yesterday|today)$|^\d{1,3}$|^\d{1,2}\/\d{1,2}\/\d{2,4}$/i.test(x)).sort((a, b) => b.length - a.length)[0] || '';
      if (!prev || lastPreview.get(chat) === prev) return;
      const first = !lastPreview.has(chat); lastPreview.set(chat, prev);
      if (first) return;   // what was already there when the page opened is not new
      const m = /^([^:]{2,40}):\s*(.+)$/.exec(prev);
      push({ chat, sender: m ? m[1] : chat, at: new Date().toISOString().slice(0, 16), text: m ? m[2] : prev, from: 'list' });
    });
  }
  function flush() {
    if (!queue.length) return;
    const batch = queue.splice(0, 20);
    try { chrome.runtime.sendMessage({ type: 'wa-send', messages: batch }, () => void chrome.runtime.lastError); } catch { /* extension reloaded: next page load */ }
  }
  setInterval(() => { if (!cfg.on) return; try { readList(); readOpenChat(); } catch { /* the page is still loading */ } flush(); }, 4000);
})();
