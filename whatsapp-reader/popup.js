const $ = (id) => document.getElementById(id);
chrome.storage.sync.get(['site', 'key', 'chats', 'on']).then((x) => { $('site').value = x.site || 'https://macbook-air.tailc25ba9.ts.net'; $('key').value = x.key || ''; $('chats').value = x.chats || ''; $('on').checked = x.on !== false; });
const show = () => chrome.storage.local.get(['stats']).then(({ stats: s }) => { const el = $('st'); if (!s) return; el.className = `st${s.error ? ' err' : ''}`; el.textContent = s.error ? s.error : `Read ${s.sent} asks · ${s.requests} requests made · ${s.unclear} need a look · last ${s.last || '—'}`; });
show();
$('save').addEventListener('click', async () => { await chrome.storage.sync.set({ site: $('site').value.trim(), key: $('key').value.trim(), chats: $('chats').value, on: $('on').checked }); $('save').textContent = 'Saved'; setTimeout(() => { $('save').textContent = 'Save'; }, 1400); });
