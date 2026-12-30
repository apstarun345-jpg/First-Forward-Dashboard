const $ = (id) => document.getElementById(id);
chrome.storage.sync.get(['site', 'key', 'chats', 'on', 'back', 'auto', 'all']).then((x) => { $('all').checked = x.all === true; $('back').value = String(x.back || 1); $('auto').value = String(x.auto || 0); $('site').value = x.site || 'https://macbook-air.tailc25ba9.ts.net'; $('key').value = x.key || ''; $('chats').value = x.chats || ''; $('on').checked = x.on !== false; });
const show = () => chrome.storage.local.get(['stats']).then(({ stats: s }) => { const el = $('st'); if (!s) return; el.className = `st${s.error ? ' err' : ''}`; el.textContent = s.error ? s.error : `Read ${s.sent} asks · ${s.requests} requests made · ${s.unclear} need a look · last ${s.last || '—'}`; });
show();
$('save').addEventListener('click', async () => { await chrome.storage.sync.set({ site: $('site').value.trim(), key: $('key').value.trim(), chats: $('chats').value, on: $('on').checked, back: Number($('back').value), auto: Number($('auto').value), all: $('all').checked }); $('save').textContent = 'Saved'; setTimeout(() => { $('save').textContent = 'Save'; }, 1400); });

const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const showScan = () => chrome.storage.local.get(['scan', 'quick']).then(({ scan: s, quick: q }) => {
  const el = $('scanst'); const ql = q ? `<br>Quick watch: last read ${esc(q.chat)} at ${esc(q.at)}` : ''; if (!s) { if (q) { el.innerHTML = ql.slice(4); return; } el.textContent = 'Keep web.whatsapp.com open in a tab, then press Scan.'; return; }
  const rows = (s.chats || []).map((c) => `${esc(c.name)}: ${c.state === 'read' ? `${c.asks} new ask${c.asks === 1 ? '' : 's'}` : esc(c.state)}`).join('<br>');
  el.innerHTML = `<b>${s.running ? 'Scanning…' : `Last scan ${esc(s.done || s.at)}`}</b>${rows ? `<br>${rows}` : ''}${ql}`;
});
showScan(); chrome.storage.onChanged.addListener(() => { show(); showScan(); });
$('scan').addEventListener('click', async () => {
  await chrome.storage.sync.set({ site: $('site').value.trim(), key: $('key').value.trim(), chats: $('chats').value, on: $('on').checked, back: Number($('back').value), auto: Number($('auto').value), all: $('all').checked });
  if (!$('chats').value.trim() && !$('all').checked) { $('scanst').textContent = 'Write the chat names first.'; return; }
  await chrome.storage.local.set({ scanAsk: Date.now() });
  $('scanst').innerHTML = '<b>Scanning…</b> keep the WhatsApp tab open.';
});
