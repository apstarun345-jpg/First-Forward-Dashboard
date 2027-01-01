/* 🗒️ Notes & decisions (v3.125.1100) — Master Search: a button on an agent / TL opens this popup. Pick a type (Hold, Increment,
   Rate change …), write the note, Save: it is kept on both sites and goes at once as a row into the AGENT_NOTES tab of the sheet,
   with the stock, this month and expected month-end of that moment. Server: /api/agent-notes (GET list · POST save). */
window.FF = window.FF || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc;
  const IC = {
    notes: '<path d="M4 4h12l4 4v12H4z"/><path d="M8 10h8M8 14h8M8 18h5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    Hold: '<rect x="7" y="5" width="3" height="14" rx="1"/><rect x="14" y="5" width="3" height="14" rx="1"/>',
    Increment: '<path d="M4 17l6-6 4 4 6-6"/><path d="M14 9h6v6"/>',
    'Rate change': '<path d="M7 5h10M7 9h10M13 19L7 9h3a4 4 0 0 0 0-8"/>',
    'Follow-up': '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    Warning: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>', Other: '<circle cx="5" cy="12" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="19" cy="12" r="1.5"/>',
    ok: '<path d="M20 6L9 17l-5-5"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
  };
  const svg = (n, s) => `<svg width="${s || 16}" height="${s || 16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n] || ''}</svg>`;
  const TYPES = ['Hold', 'Increment', 'Rate change', 'Follow-up', 'Warning', 'Other'];
  // what each type asks for, besides the note (kept short, joined into "Details")
  const FIELDS = {
    Hold: [['till', 'Hold till', 'date']],
    Increment: [['amount', 'Increment (₹ or %)', 'text']],
    'Rate change': [['cls', 'Class', 'text', 'VC4'], ['old', 'Old rate ₹', 'number'], ['new', 'New rate ₹', 'number'], ['from', 'From', 'date']],
    'Follow-up': [['on', 'Follow up on', 'date']],
    Warning: [], Other: []
  };
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

  /** Stock, this month and expected month-end from the profile the site already has in memory (nothing extra is read). */
  function snapshot(info) {
    const out = { stock: null, month: null, expected: '' };
    try {
      const MP = FF.masterProfile; if (!MP || !MP.buildNow) return out;
      const pr = MP.buildNow({ kind: info.pk || `${info.ch}-${info.kind}`, name: info.name, sub: info.id, id: info.id });
      if (!pr || !pr.found) return out;
      const pick = (...v) => { for (const x of v) { const n = num(x); if (n != null) return n; } return null; };
      out.stock = pick(pr.stockTotal, pr.stock && pr.stock.total, pr.g && pr.g.total && pr.g.total.stock, pr.totalStock);
      out.month = pick(pr.totals && pr.totals.curTotal, pr.curTotal, pr.cur && pr.cur.total, pr.mtd, pr.currentTotal);
      const p = pr.projT1 || {};
      if (num(p.low) != null && num(p.high) != null && p.low !== p.high) out.expected = `${Math.round(p.low)}–${Math.round(p.high)}`;
      else if (num(p.total) != null) out.expected = String(Math.round(p.total));
    } catch { /* the note is saved without the numbers */ }
    return out;
  }

  const when = (ms) => { const d = new Date(ms); return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); };
  const tone = { Hold: 'amber', Increment: 'green', 'Rate change': 'blue', 'Follow-up': 'teal', Warning: 'red', Other: 'gray' };
  function itemHtml(n) {
    const fresh = n.sheet === 'pending' && Date.now() - n.at < 90e3;
    const s = n.sheet === 'saved' ? `<span class="an-st ok" title="Saved in the sheet">${svg('ok', 14)}Sheet</span>` : fresh ? `<span class="an-st go" title="The note is saved; the row is being added to the sheet">${svg('clock', 14)}Adding to sheet</span>` : `<span class="an-st wait" title="${esc(n.sheetErr || 'Waiting for the sheet')}">${svg('clock', 14)}Sheet pending</span>`;
    const nums = [n.stock !== '' && n.stock != null ? `stock ${U.fmt(n.stock)}` : '', n.month !== '' && n.month != null ? `month ${U.fmt(n.month)}` : '', n.expected ? `expected ${esc(n.expected)}` : ''].filter(Boolean).join(' · ');
    return `<li class="an-item"><span class="an-tag ${tone[n.type] || 'gray'}">${esc(n.type)}</span><div class="an-item-b">${n.details ? `<b>${esc(n.details)}</b>` : ''}${n.note ? `<p>${esc(n.note)}</p>` : ''}<small>${esc(n.by || '')} · ${esc(when(n.at))}${nums ? ` · ${nums}` : ''}</small></div>${s}</li>`;
  }

  function open(info) {
    if (!info || !info.name) return;
    document.getElementById('an-pop')?.remove();
    const st = { type: 'Hold', busy: false, items: null, snap: snapshot(info) };
    const el = U.h(`<div class="an-wrap" id="an-pop" role="dialog" aria-modal="true" aria-labelledby="an-t"><form class="an-box" novalidate>
      <div class="an-head">${svg('notes', 20)}<div><b id="an-t">Notes &amp; decisions</b><small>${esc(info.name)} · ${info.ch === 'gv' ? 'GV' : 'FF'} ${info.kind === 'tl' ? 'TL' : 'agent'}${info.id ? ` · ${esc(info.id)}` : ''}</small></div><button type="button" class="an-x" data-an-close aria-label="Close">${svg('x', 18)}</button></div>
      <div class="an-body">
        <div class="an-types" role="radiogroup" aria-label="Type">${TYPES.map((t) => `<button type="button" role="radio" class="an-type" data-an-type="${esc(t)}">${svg(t, 15)}${esc(t)}</button>`).join('')}</div>
        <div class="an-fields" data-an-fields></div>
        <label class="an-l"><span>Note</span><textarea class="input" data-an-note rows="3" maxlength="600" placeholder="What was decided and why" aria-describedby="an-err"></textarea></label>
        <p class="an-snap" data-an-snap></p>
        <p class="an-err" id="an-err" aria-live="polite"></p>
        <div class="an-foot"><button type="button" class="btn small" data-an-close>Cancel</button><button type="submit" class="btn small primary" data-an-save>Save</button></div>
        <h4 class="an-h">History</h4><ul class="an-list" data-an-list><li class="dim small">Reading…</li></ul>
      </div></form></div>`);
    const $ = (s) => el.querySelector(s);
    const paintType = () => {
      el.querySelectorAll('[data-an-type]').forEach((b) => { const on = b.dataset.anType === st.type; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
      $('[data-an-fields]').innerHTML = (FIELDS[st.type] || []).map(([k, l, t, ph]) => `<label class="an-l"><span>${esc(l)}</span><input class="input" data-an-f="${k}" type="${t}"${ph ? ` placeholder="${esc(ph)}"` : ''}${t === 'number' ? ' min="0" step="any"' : ''}></label>`).join('');
    };
    const s = st.snap, snapTxt = [s.stock != null ? `stock ${U.fmt(s.stock)}` : '', s.month != null ? `this month ${U.fmt(s.month)}` : '', s.expected ? `expected ${s.expected}` : ''].filter(Boolean).join(' · ');
    $('[data-an-snap]').textContent = snapTxt ? `Saved with: ${snapTxt}` : '';
    const paintList = () => { const L = st.items; $('[data-an-list]').innerHTML = !L ? '<li class="dim small">The notes could not be read just now.</li>' : L.length ? L.map(itemHtml).join('') : '<li class="dim small">No notes yet.</li>'; };
    const details = () => {
      const v = (k) => { const i = el.querySelector(`[data-an-f="${k}"]`); return i ? String(i.value || '').trim() : ''; };
      const day = (x) => (x ? new Date(x).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
      if (st.type === 'Hold') return v('till') ? `Hold till ${day(v('till'))}` : 'Hold';
      if (st.type === 'Increment') return v('amount') ? `Increment ${v('amount')}` : '';
      if (st.type === 'Rate change') { const c = v('cls') || ''; const a = v('old'), b = v('new'); return [c, a || b ? `₹${a || '?'} → ₹${b || '?'}` : '', v('from') ? `from ${day(v('from'))}` : ''].filter(Boolean).join(' '); }
      if (st.type === 'Follow-up') return v('on') ? `Follow up on ${day(v('on'))}` : '';
      return '';
    };
    const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 180); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-an-close]')) { close(); return; }
      const t = e.target.closest('[data-an-type]'); if (t) { st.type = t.dataset.anType; paintType(); $('#an-err').textContent = ''; }
    });
    el.addEventListener('input', () => { $('#an-err').textContent = ''; });
    const q = new URLSearchParams({ ch: info.ch, kind: info.kind, id: info.id || '', name: info.name });
    const read = () => FF.auth.api(`/api/agent-notes?${q}`).then((o) => (o && o.items) || []);
    // v3.125.1110 — while a row is on its way to the sheet, look every 2 s, so "Sheet" appears by itself
    let watchT = null; const watch = (left) => { clearTimeout(watchT); if (left <= 0 || !el.isConnected || !(st.items || []).some((n) => n.sheet === 'pending')) return; watchT = setTimeout(() => read().then((l) => { const mine = (st.items || []).filter((n) => n.local && !l.some((x) => x.id === n.id)); st.items = [...mine, ...l]; paintList(); }).catch(() => {}).then(() => watch(left - 1)), left > 30 ? 2000 : 6000); };
    // The note stands in the history at the moment of the click; the server's answer replaces it.
    el.querySelector('form').addEventListener('submit', (e) => {
      e.preventDefault();
      const box = $('[data-an-note]'), note = String(box.value || '').trim(), det = details(), type = st.type;
      if (!note && !det) { $('#an-err').textContent = 'Write a note first.'; box.focus(); return; }
      if (st.last && st.last.k === `${type}|${det}|${note}` && Date.now() - st.last.t < 1500) return;   // a double click is one note
      st.last = { k: `${type}|${det}|${note}`, t: Date.now() };
      const u = (FF.auth && FF.auth.user) || {}, tmp = { id: `local${Date.now()}`, local: true, at: Date.now(), by: u.displayName || u.name || u.username || '', type, details: det, note, stock: s.stock, month: s.month, expected: s.expected, sheet: 'pending' };
      st.items = [tmp, ...(st.items || [])]; paintList(); box.value = ''; paintType();
      const gone = () => { st.items = (st.items || []).filter((n) => n !== tmp); };
      FF.auth.api('/api/agent-notes', 'POST', { ch: info.ch, kind: info.kind, agentId: info.id, name: info.name, tl: info.tl, type, details: det, note, stock: s.stock, month: s.month, expected: s.expected }).then((out) => {
        gone(); if (out && out.item) st.items = [out.item, ...(st.items || []).filter((n) => n.id !== out.item.id)];
        paintList(); U.toast('Note saved', 'ok'); watch(45);
      }).catch(() => { gone(); paintList(); st.last = null; if (!box.value) box.value = note; $('#an-err').textContent = 'The note could not be saved. Please try again.'; U.toast('The note could not be saved', 'err'); });
    });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(el); paintType(); $('[data-an-note]').focus();
    read().then((l) => { st.items = [...(st.items || []).filter((n) => n.local || !l.some((x) => x.id === n.id)), ...l]; paintList(); watch(45); }).catch(() => { if (!st.items) paintList(); });
  }
  FF.agentNotes = { open, snapshot };
})(window.FF);
