/* 🧬 Tag life story — panel (opened from Master Search on a barcode / Tag ID, or by typing a vehicle number in it).
 * One tag's journey in date order: came into stock → dispatched → mapped to an agent → issued → first / latest toll → complaints.
 * The server asks every source for this ONE tag only (/api/tag-story); nothing is kept in the browser after the panel closes. */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util || window.U || {};
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const bc = (v) => (U.barcode ? U.barcode(v) : String(v || ''));
  const ICON = { stock: '📦', dispatch: '🚚', agent: '🧑‍💼', issued: '✅', toll: '🛣️', complaint: '📮' };
  const SOURCE = { stock: 'Stock', dispatch: 'Dispatch', issued: 'EIR', toll: 'Toll', complaints: 'Complaints' };
  const fmtDay = (d) => {
    if (!d) return 'Date not known';
    const t = new Date(d + 'T00:00:00+05:30');
    return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
  };
  const gap = (a, b) => { if (!a || !b) return ''; const n = Math.round((Date.parse(b) - Date.parse(a)) / 864e5); return n > 0 ? `${n} day${n === 1 ? '' : 's'} later` : ''; };

  let current = null;
  function close() {
    if (!current) return;
    current.remove(); current = null;
    document.body.classList.remove('no-scroll');
    document.removeEventListener('keydown', onKey);
  }
  function onKey(e) { if (e.key === 'Escape') close(); }

  function sourcesLine(s) {
    const parts = Object.keys(SOURCE).map((k) => {
      const v = s && s[k];
      if (v === 'ok') return `<span class="ts-src ok">${SOURCE[k]} ✓</span>`;
      if (v === 'slow') return `<span class="ts-src slow">${SOURCE[k]} still loading</span>`;
      if (v === 'off') return '';
      return `<span class="ts-src none">${SOURCE[k]} · nothing</span>`;
    }).filter(Boolean);
    return `<div class="ts-sources">${parts.join('')}</div>`;
  }

  function storyHtml(st) {
    if (!st || !st.ok) return `<div class="empty">${esc((st && st.message) || 'Type a barcode, a Tag ID or a vehicle number.')}</div>`;
    const facts = [
      st.barcode ? `<div><span>Barcode</span><b>${esc(bc(st.barcode))}</b></div>` : '',
      st.tagId ? `<div><span>Tag ID</span><b class="ts-mono">${esc(st.tagId)}</b></div>` : '',
      st.vrn ? `<div><span>Vehicle</span><b>${esc(st.vrn)}</b></div>` : '',
      st.cls ? `<div><span>Class</span><b>${esc(st.cls)}</b></div>` : '',
      st.toll ? `<div><span>Toll so far</span><b>₹${Number(st.toll.amount || 0).toLocaleString('en-IN')} · ${Number(st.toll.txns || 0).toLocaleString('en-IN')} trips</b></div>` : ''
    ].join('');
    let prev = '';
    const items = (st.events || []).map((e) => {
      const g = gap(prev, e.date); if (e.date) prev = e.date;
      return `<li class="ts-ev ts-${esc(e.kind)}">
        <div class="ts-dot">${ICON[e.kind] || '•'}</div>
        <div class="ts-body">
          <div class="ts-when">${esc(fmtDay(e.date))}${g ? ` <small>· ${esc(g)}</small>` : ''}${e.ch ? ` <span class="ts-ch">${esc(e.ch)}</span>` : ''}</div>
          <div class="ts-title">${esc(e.title)}</div>
          ${e.detail ? `<div class="ts-detail dim">${esc(e.detail)}</div>` : ''}
        </div></li>`;
    }).join('');
    const other = (st.otherTags || []).length ? `<p class="dim small">Earlier tags on this vehicle: ${st.otherTags.map((t) => `<button type="button" class="ts-link" data-ts-open="${esc(t)}">${esc(t)}</button>`).join(', ')}</p>` : '';
    return `<div class="ts-now ts-${esc(st.now && st.now.tone)}">${esc(st.now ? st.now.text : '')}</div>
      <div class="ts-facts">${facts}</div>
      ${items ? `<ol class="ts-line">${items}</ol>` : '<div class="empty">No dated steps found for this tag.</div>'}
      ${other}
      ${st.npci && st.tagId ? '<div class="ts-npci" data-ts-npci><button type="button" class="btn small" data-ts-npci-go>🛰️ Check NPCI status now</button></div>' : ''}
      ${sourcesLine(st.sources)}`;
  }

  async function fetchStory(q) {
    const r = await fetch(`/api/tag-story?q=${encodeURIComponent(q)}`, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    let j = null; try { j = await r.json(); } catch { j = null; }
    if (!r.ok || !j) return { ok: false, message: (j && (j.message || j.error)) || 'The tag story could not be loaded just now. Please try again in a minute.' };
    return j;
  }

  async function npciCheck(box, tagId) {
    box.innerHTML = '<span class="dim small">Checking NPCI…</span>';
    try {
      const r = await fetch('/api/npci/check', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: [tagId] }) });
      const j = await r.json().catch(() => null);
      const row = j && j.rows && j.rows[0];
      const recs = (row && row.records) || [];
      const p = recs.find((d) => d.TAGSTATUS === 'A' || /^active$/i.test(d.npci_ExcCode)) || recs[0];
      if (!p) { box.innerHTML = '<span class="dim small">NPCI did not return this tag right now.</span>'; return; }
      const status = p.npci_ExcCode || p.tagDetails_npci_ExcCode || (p.TAGSTATUS === 'A' ? 'Active' : 'No status given');
      box.innerHTML = `<div class="ts-npci-row"><b>NPCI now:</b> ${esc(status)}${p.REGNUMBER ? ` · vehicle ${esc(p.REGNUMBER)}` : ''}${p.activationDt ? ` · activated ${esc(String(p.activationDt).slice(0, 10))}` : ''}${p.BANKID ? ` · bank ${esc(p.BANKID)}` : ''}</div>`;
    } catch {
      box.innerHTML = '<span class="dim small">NPCI did not answer just now. Please try again in a minute.</span>';
    }
  }

  async function open(query) {
    close();
    const q = String(query || '').trim();
    const wrap = document.createElement('div');
    wrap.className = 'ms-panel ts-panel';
    wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', 'Tag life story');
    wrap.innerHTML = `<div class="ms-panel-backdrop" data-ts-close></div>
      <div class="ms-panel-box ts-box">
        <div class="ms-panel-head">
          <div><span class="ms-panel-kicker">🧬 Tag life story</span>
            <form class="ts-search" data-ts-form><input type="search" class="input" data-ts-q value="${esc(/^\d{12,20}$/.test(q.replace(/\D/g, '')) && !/[A-Za-z]/.test(q) ? bc(q) : q)}" placeholder="Barcode, Tag ID or vehicle number" aria-label="Barcode, Tag ID or vehicle number"><button class="btn small primary" type="submit">Show</button></form></div>
          <div class="btn-row"><button class="btn small" data-ts-close>✕ Close</button></div>
        </div>
        <div class="ms-panel-body ts-out"></div>
      </div>`;
    document.body.appendChild(wrap);
    document.body.classList.add('no-scroll');
    document.addEventListener('keydown', onKey);
    current = wrap;
    const out = wrap.querySelector('.ts-out');
    let story = null, seq = 0;
    const load = async (text) => {
      const my = ++seq;
      out.innerHTML = U.spinner ? U.spinner('Putting the story together…') : '<div class="empty">Putting the story together…</div>';
      const st = await fetchStory(text);
      if (my !== seq || !wrap.isConnected) return;
      story = st;
      out.innerHTML = storyHtml(st);
      // A source that was slow: ask once more a little later (the server keeps going in the background).
      if (st.ok && st.sources && Object.values(st.sources).includes('slow')) {
        setTimeout(async () => {
          if (my !== seq || !wrap.isConnected) return;
          const again = await fetchStory(text);
          if (my !== seq || !wrap.isConnected || !again.ok) return;
          story = again; out.innerHTML = storyHtml(again);
        }, 6000);
      }
    };
    wrap.addEventListener('click', (e) => {
      if (e.target.closest('[data-ts-close]')) { close(); return; }
      const o = e.target.closest('[data-ts-open]');
      if (o) { const t = o.dataset.tsOpen; wrap.querySelector('[data-ts-q]').value = t; load(t); return; }
      if (e.target.closest('[data-ts-npci-go]') && story && story.tagId) { npciCheck(wrap.querySelector('[data-ts-npci]'), story.tagId); }
    });
    wrap.querySelector('[data-ts-form]').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = wrap.querySelector('[data-ts-q]').value.trim();
      if (v) load(v);
    });
    if (q) load(q); else out.innerHTML = storyHtml(null);
  }

  FF.tagStoryPanel = { open, close, _storyHtml: storyHtml };
})(window.FF);
