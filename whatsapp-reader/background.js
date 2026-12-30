// Sends the messages the content script found to the dashboard (a background worker may call the site; WhatsApp's page may not).
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (!msg || msg.type !== 'wa-send') return false;
  (async () => {
    const { site, key } = await chrome.storage.sync.get(['site', 'key']);
    if (!site || !key) return reply({ ok: false, error: 'Open the extension and fill in the site address and key.' });
    try {
      const r = await fetch(`${String(site).replace(/\/+$/, '')}/api/wa-inbox`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-WA-Key': key }, body: JSON.stringify({ messages: msg.messages }) });
      const j = await r.json().catch(() => ({}));
      const st = (await chrome.storage.local.get(['stats'])).stats || { sent: 0, requests: 0, unclear: 0 };
      if (r.ok) { st.sent += msg.messages.length; st.requests += j.requests || 0; st.unclear += j.unclear || 0; st.last = new Date().toLocaleString(); st.error = ''; }
      else st.error = j.error || `The site answered ${r.status}`;
      await chrome.storage.local.set({ stats: st });
      reply({ ok: r.ok, ...j });
    } catch (e) {
      const st = (await chrome.storage.local.get(['stats'])).stats || { sent: 0, requests: 0, unclear: 0 };
      st.error = 'The site could not be reached (is the Mac on?)'; await chrome.storage.local.set({ stats: st });
      reply({ ok: false, error: st.error });
    }
  })();
  return true;
});
