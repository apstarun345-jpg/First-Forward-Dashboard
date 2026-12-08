/* v3.125.757 — Master Search profile: the approved "complete page" layout.
   The existing profile engine (masterSearch.js) still builds every box and fetches every number; this file only
   arranges the result into the new order and adds the summary cards from the same data:
     header (sticky · commission · activity strip) → status + calendar + 3 alerts → team health (TL) →
     class mix → agent summary boxes → trend (daily chart · month compare · growth drill · last 7 days) →
     dispatch & KYC → records (address · requests / complaints / notes · timeline).
   Old extras (pulse strip, long report, team report cards) are hidden on the profile. Nothing is deleted. */
(function (FF) {
  'use strict';
  if (!FF || typeof document === 'undefined' || FF.mspPage) return;
  const D = document;
  const U = () => FF.util || {};
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => { try { return (Number(n) || 0).toLocaleString('en-IN'); } catch { return String(n); } };
  const nId = (v) => String(v || '').trim().toUpperCase().replace(/\.0+$/, '').replace(/[^A-Z0-9]/g, '');
  const nNm = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const onPage = () => /^#\/?masterSearch/.test(location.hash || '');
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const ymOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  const prevYm = (ym) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 2, 1); return ymOf(d); };
  const dim = (ym) => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
  const mName = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MON[m - 1]} ${y}`; };
  const grpOf = (r) => { const g = String(r.group || r.cls || '').toUpperCase().replace(/\s+/g, ''); return g === 'VC4' ? 'VC4' : g === 'VC20' ? 'VC20' : 'VC5+'; };
  const isRep = (r) => String(r.type || '').toUpperCase() === 'REPLACEMENT' || /replacement/i.test(String(r.status || ''));
  const isCha = (r) => /chassis/i.test(`${r.vrnType || ''} ${r.tagType || ''}`);

  /* ---------- who is on screen ---------- */
  function who(out) {
    const card = out.querySelector('.msp-det-card') || out.querySelector('.msp-kpi-card');
    const ch = card && card.classList.contains('ff') ? 'ff' : (card && card.classList.contains('gv') ? 'gv' : '');
    const h = String(location.hash || ''); const q = new URLSearchParams(h.split('?')[1] || '');
    const name = ((out.querySelector('.msp-hero-id > b') || {}).textContent || q.get('q') || '').trim();
    const head = (out.querySelector('.msp-det-h') || {}).textContent || '';
    const isTl = /team leader/i.test(head) || q.get('k') === 'tl';
    let id = q.get('id') || '';
    if (!id) out.querySelectorAll('.msp-det-f').forEach((f) => { const k = (f.querySelector('small') || {}).textContent || ''; if (/agent id|tl id/i.test(k)) id = (f.querySelector('b') || {}).textContent || ''; });
    return { name, id: String(id).trim(), ch: ch || q.get('ch') || 'gv', isTl };
  }
  /* ---------- issuance rows of this person (same sources as the boxes) ---------- */
  function rowsFor(p) {
    const id = nId(p.id), nm = nNm(p.name);
    let src = [];
    try {
      if (p.ch === 'gv') {
        src = (FF.gv && FF.gv.issuanceRows && FF.gv.issuanceRows()) || [];
        return src.filter((r) => p.isTl ? ((id && (nId(r.tlId) === id || nId(r.gvTlId) === id || nId(r.agentId) === id)) || (!id && nNm(r.tlName) === nm)) : ((id && nId(r.agentId) === id) || nNm(r.agentName) === nm));
      }
      src = ((FF.store && FF.store.get && FF.store.get('daily')) || []).filter((r) => r.channel !== 'GV Partner');
      return src.filter((r) => p.isTl ? (nNm(r.tlName) === nm || (id && nId(r.agentId) === id)) : (nNm(r.agentName || r.name) === nm || (id && nId(r.agentId) === id)));
    } catch { return []; }
  }
  function dayKey(r) { if (r.key && /^\d{4}-\d{2}-\d{2}$/.test(r.key)) return r.key; if (r.ym && r.day) return `${r.ym}-${pad(r.day)}`; if (r.date instanceof Date) return keyOf(r.date); return ''; }
  function stats(rows) {
    const byDay = new Map(), byYm = new Map();
    for (const r of rows) {
      const k = dayKey(r); if (!k) continue; const q = Number(r.n) || 0; if (!q) continue;
      const g = grpOf(r), ym = k.slice(0, 7);
      const d = byDay.get(k) || { t: 0, VC4: 0, VC20: 0, 'VC5+': 0 }; d.t += q; d[g] += q; byDay.set(k, d);
      const m = byYm.get(ym) || { t: 0, VC4: 0, VC20: 0, 'VC5+': 0, rep: 0, cha: 0, days: new Set(), early: {} };
      m.t += q; m[g] += q; if (isRep(r)) m.rep += q; if (isCha(r)) m.cha += q; m.days.add(k);
      const dn = Number(k.slice(8, 10)); m.early[dn] = (m.early[dn] || 0) + q;
      byYm.set(ym, m);
    }
    return { byDay, byYm };
  }
  const upTo = (m, n) => (m ? Object.entries(m.early).reduce((a, [d, v]) => a + (Number(d) <= n ? v : 0), 0) : 0);

  /* ---------- computed cards ---------- */
  function statusHtml(p, s, out) {
    const today = new Date(), ym = ymOf(today), n = today.getDate();
    let cal = '';
    for (let d = 1; d <= n; d++) {
      const k = `${ym}-${pad(d)}`, v = (s.byDay.get(k) || {}).t || 0, isToday = d === n;
      cal += `<i class="mpx-cd${v ? ' on' : ''}${isToday ? ' td' : ''}" title="${d} ${MON[today.getMonth()]}: ${v} tag${v === 1 ? '' : 's'}">${d}</i>`;
    }
    const keys = [...s.byDay.keys()].sort(); const last = keys[keys.length - 1];
    const ago = last ? Math.round((new Date(keyOf(today)) - new Date(last)) / 864e5) : null;
    const det = out.querySelector('.msp-det-grid');
    return `<div class="mpx-card mpx-status" style="--ac:#f59e0b"><div class="mpx-ch"><span class="mpx-ci">🟡</span><b>Status</b><span class="mpx-cm">${last ? `last tag ${esc(Number(last.slice(8, 10)))} ${MON[Number(last.slice(5, 7)) - 1]}${ago !== null ? ` · ${ago === 0 ? 'today' : `${ago} day${ago === 1 ? '' : 's'} ago`}` : ''}` : 'no tags yet'}</span></div>
      <div class="mpx-slot" data-mpx-slot="detgrid">${det ? '' : '<span class="dim small">Loading…</span>'}</div>
      <div class="mpx-cal">${cal}</div><div class="mpx-ft">${esc(MON[today.getMonth()])} days · blue = tag issued · today outlined</div></div>`;
  }
  function alertsHtml(p, s, out) {
    const today = new Date(), ym = ymOf(today), pym = prevYm(ym), n = Math.max(1, today.getDate() - (p.ch === 'ff' ? 1 : 0));
    const cur = upTo(s.byYm.get(ym), n), prev = upTo(s.byYm.get(pym), n);
    const pct = prev ? Math.round((cur - prev) * 100 / prev) : null;
    const keys = [...s.byDay.keys()].sort(); const last = keys[keys.length - 1];
    const ago = last ? Math.round((new Date(keyOf(today)) - new Date(last)) / 864e5) : null;
    const out1 = (ago !== null && ago >= 3) || (pct !== null && pct < 0)
      ? ['📉', pct !== null && pct < 0 ? 'Slow this month' : `${ago} days without a tag`, `${fmt(cur)} tags in ${n} days vs ${fmt(prev)} last month same days${pct !== null ? ` (${pct > 0 ? '+' : ''}${pct}%)` : ''}`, 'bad', 'wa', 'WhatsApp reminder']
      : ['📈', 'Doing well', `${fmt(cur)} tags in ${n} days vs ${fmt(prev)} last month same days${pct !== null ? ` (+${pct}%)` : ''}`, 'ok', '', ''];
    const addrMissing = !!out.querySelector('.msp-det-addr [data-addr-add]') || /address not found/i.test((out.querySelector('.msp-det-addr') || {}).textContent || '');
    const addrTxt = ((out.querySelector('.msp-det-addr') || {}).textContent || '');
    const addrWait = /searching/i.test(addrTxt), addrNone = !out.querySelector('.msp-det-addr');
    const out2 = addrMissing ? ['📍', 'Address not found', 'needed for the dispatch label', 'warn', 'addr', '+ Add address']
      : addrWait ? ['📍', 'Checking address…', 'looking in Agents Address', 'ok', '', ''] : addrNone ? ['📍', 'Address', 'see Agents Address', 'ok', 'addrbook', 'Open'] : ['📍', 'Address saved', 'ready for dispatch labels', 'ok', '', ''];
    const k1 = out.querySelector('.msp-kpi.k1');
    const k1b = k1 && k1.querySelector(':scope > b'); const stock = k1b ? Number((((k1b.firstChild && k1b.firstChild.textContent) || k1b.textContent || '').match(/[\d,]+/) || ['0'])[0].replace(/,/g, '')) || 0 : null;
    const dm = k1 ? ((k1.textContent || '').match(/~\s*([\d,]+)\s*days/) || [])[1] : '';
    const days = dm ? Number(dm.replace(/,/g, '')) : null;
    const out3 = stock === null ? ['📦', 'Stock', 'loading…', 'ok', '', ''] : (days !== null && days < 15) || stock === 0
      ? ['📦', stock === 0 ? 'No stock' : 'Stock running low', `${fmt(stock)} in hand${days !== null ? ` · ~${fmt(days)} days left` : ''}`, 'bad', 'req', '+ Tag request']
      : ['📦', 'Stock is fine', `${fmt(stock)} in hand${days !== null ? ` · ~${fmt(days)} days` : ''}`, 'ok', 'stock', 'See stock'];
    return [out1, out2, out3].map(([ic, t, d, tone, act, lbl]) => `<div class="mpx-card mpx-alert ${tone}"><div class="mpx-al-h"><span>${ic}</span><div><b>${esc(t)}</b><small>${esc(d)}</small></div></div>${act ? `<button type="button" class="btn small" data-mpx-act="${act}">${esc(lbl)}</button>` : ''}</div>`).join('');
  }
  function compareHtml(p, s) {
    const today = new Date(), ym = ymOf(today), m1 = prevYm(ym), m2 = prevYm(m1);
    const n = Math.max(1, today.getDate() - (p.ch === 'ff' ? 1 : 0)), days = dim(ym);
    const M = (k) => s.byYm.get(k) || { t: 0, VC4: 0, VC20: 0, 'VC5+': 0, rep: 0, cha: 0, days: new Set(), early: {} };
    const a = M(m2), b = M(m1), c = M(ym), f = days / n;
    const ex = (v) => Math.round(v * f);
    const row = (lab, v, hi) => `<tr${hi ? ' class="hi"' : ''}><th>${lab}</th>${v.map((x, i) => `<td class="${i === 2 ? 'cur' : i === 3 ? 'exp' : ''}">${x}</td>`).join('')}</tr>`;
    return `<div class="mpx-card"><div class="mpx-ch"><span class="mpx-ci">📅</span><b>Month compare</b><span class="mpx-cm">same days = 1–${n}</span></div>
      <div class="mpx-tw"><table class="mpx-t"><thead><tr><th></th><th>${mName(m2)}</th><th>${mName(m1)}</th><th>${MON[today.getMonth()]} (till ${n})</th><th>${MON[today.getMonth()]} expected</th></tr></thead><tbody>
      ${row('Total tags', [fmt(a.t), fmt(b.t), fmt(c.t), fmt(ex(c.t))], true)}
      ${row('VC4', [fmt(a.VC4), fmt(b.VC4), fmt(c.VC4), fmt(ex(c.VC4))])}
      ${row('VC20', [fmt(a.VC20), fmt(b.VC20), fmt(c.VC20), fmt(ex(c.VC20))])}
      ${row('VC5+', [fmt(a['VC5+']), fmt(b['VC5+']), fmt(c['VC5+']), fmt(ex(c['VC5+']))])}
      ${row('🔁 Replacement', [fmt(a.rep), fmt(b.rep), fmt(c.rep), fmt(ex(c.rep))])}
      ${row('🚚 Chassis', [fmt(a.cha), fmt(b.cha), fmt(c.cha), fmt(ex(c.cha))])}
      ${row(`First ${n} days`, [fmt(upTo(a, n)), fmt(upTo(b, n)), fmt(upTo(c, n)), '—'])}
      ${row('Days worked', [`${a.days.size} / ${dim(m2)}`, `${b.days.size} / ${dim(m1)}`, `${c.days.size} / ${n}`, '—'])}
      </tbody></table></div></div>`;
  }
  function drillHtml(p, s) {
    const today = new Date(), ym = ymOf(today), m1 = prevYm(ym), n = Math.max(1, today.getDate() - (p.ch === 'ff' ? 1 : 0));
    const cur = {}, prv = {};
    for (const [k, d] of s.byDay) { const dn = Number(k.slice(8, 10)); if (dn > n) continue; const tgt = k.startsWith(ym) ? cur : k.startsWith(m1) ? prv : null; if (!tgt) continue; ['VC4', 'VC20', 'VC5+'].forEach((g) => { tgt[g] = (tgt[g] || 0) + d[g]; }); }
    const items = ['VC4', 'VC20', 'VC5+'].map((g) => ({ g, d: (cur[g] || 0) - (prv[g] || 0), c: cur[g] || 0, p: prv[g] || 0 }));
    const mx = Math.max(1, ...items.map((x) => Math.abs(x.d)));
    const col = { VC4: '#7c3aed', VC20: '#fdba74', 'VC5+': '#c2410c' };
    const months = []; let k = ym; for (let i = 0; i < 6; i++) { months.unshift(k); k = prevYm(k); }
    const mv = months.map((m) => { const x = s.byYm.get(m) || {}; return { m, t: x.t || 0, a: x.VC4 || 0, b: x.VC20 || 0, c: x['VC5+'] || 0 }; });
    const mm = Math.max(1, ...mv.map((x) => x.t));
    return `<div class="mpx-card"><div class="mpx-ch"><span class="mpx-ci">📈</span><b>Growth drill</b><span class="mpx-cm">vs last month · same ${n} days</span></div>
      ${items.map((x) => `<div class="mpx-dr"><span class="mpx-chip" data-g="${x.g === 'VC5+' ? 'v5' : x.g.toLowerCase()}">${x.g}</span><div class="mpx-bar"><i style="width:${Math.max(3, Math.abs(x.d) * 100 / mx)}%;background:${x.d >= 0 ? '#16a34a' : '#dc2626'}"></i></div><b class="${x.d >= 0 ? 'up' : 'dn'}">${x.d > 0 ? '+' : ''}${fmt(x.d)}</b><small>${fmt(x.p)} → ${fmt(x.c)}</small></div>`).join('')}
      <div class="mpx-sub">Monthly trend · 6 months</div>
      <div class="mpx-mt">${mv.map((x) => `<div title="${mName(x.m)}: ${x.t} (VC4 ${x.a} · VC20 ${x.b} · VC5+ ${x.c})"><b>${fmt(x.t)}</b><div class="mpx-mtb" style="height:${Math.max(3, x.t * 90 / mm)}px">${x.a ? `<i style="flex:${x.a};background:${col.VC4}"></i>` : ''}${x.b ? `<i style="flex:${x.b};background:${col.VC20}"></i>` : ''}${x.c ? `<i style="flex:${x.c};background:${col['VC5+']}"></i>` : ''}</div><small>${MON[Number(x.m.slice(5, 7)) - 1]}</small></div>`).join('')}</div></div>`;
  }
  function last7Html(s) {
    const t = new Date(); const cells = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() - i); const v = (s.byDay.get(keyOf(d)) || {}).t || 0; cells.push(`<div class="mpx-l7${v ? ' on' : ''}${d.getDay() === 0 ? ' sun' : ''}"><small>${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.getDay()]} ${pad(d.getDate())}</small><b>${fmt(v)}</b></div>`); }
    return `<div class="mpx-card"><div class="mpx-ch"><span class="mpx-ci">🗓️</span><b>Last 7 days</b><span class="mpx-cm">tags per day</span></div><div class="mpx-l7w">${cells.join('')}</div></div>`;
  }
  function timelineHtml(s, out) {
    const ev = [];
    [...s.byDay.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 8).forEach(([k, d]) => ev.push({ k, t: `${fmt(d.t)} tag${d.t === 1 ? '' : 's'} issued`, x: ['VC4', 'VC20', 'VC5+'].filter((g) => d[g]).map((g) => `${g} ${d[g]}`).join(' · '), c: '#1e3a8a' }));
    const box = out.querySelector('[data-msp-disp-box]');
    const dsp = box && box.__disp && Array.isArray(box.__disp.recent) ? box.__disp.recent : [];
    dsp.slice(0, 4).forEach((r) => { const dd = r.date ? new Date(r.date) : null; if (!dd || isNaN(dd)) return; ev.push({ k: keyOf(dd), t: `Stock dispatched · ${fmt(r.total)} tags`, x: Array.isArray(r.cls) ? r.cls.map((c) => `${c.cls || c.k || ''} ${c.n || c.qty || ''}`).join(' · ') : '', c: '#0f766e' }); });
    ev.sort((a, b) => (a.k < b.k ? 1 : -1));
    const lab = (k) => `${Number(k.slice(8, 10))} ${MON[Number(k.slice(5, 7)) - 1]}`;
    return `<div class="mpx-card"><div class="mpx-ch"><span class="mpx-ci">🕒</span><b>Timeline</b><span class="mpx-cm">newest first</span></div>${ev.length ? `<div class="mpx-tl">${ev.slice(0, 10).map((e) => `<div class="mpx-te"><i style="background:${e.c}"></i><small>${lab(e.k)}</small><div><b>${esc(e.t)}</b>${e.x ? ` <span>${esc(e.x)}</span>` : ''}</div></div>`).join('')}</div>` : '<p class="dim small">Nothing yet.</p>'}</div>`;
  }

  /* ---------- header (mockup): name, chips, id line, buttons ---------- */
  function detFields(out) {
    const f = {};
    out.querySelectorAll('.msp-det-f').forEach((x) => { const k = ((x.querySelector('small') || {}).textContent || '').trim().toLowerCase(); const b = x.querySelector('b'); if (k && b) f[k] = (b.textContent || '').trim(); });
    return f;
  }
  function headerHtml(p, out) {
    const f = detFields(out);
    const status = f.status || '';
    const kc = out.querySelector('.msp-kpi-card .card-right');
    const prio = kc ? ([...kc.querySelectorAll('.badge')].map((b) => (b.textContent || '').trim()).find((t) => /^(High|Medium|Low|Urgent)$/i.test(t)) || '') : '';
    const gv = out.querySelector('.msp-in .msp-kpi.gvc-box .gvc-val') || out.querySelector('.msp-kpi.gvc-box .gvc-val');
    const com = gv ? (gv.textContent || '').trim() : '';
    const mob = ((f.mobile || f['tl mobile'] || f['agent mobile'] || '').match(/[6-9]\d{9}/) || [])[0] || '';
    const id = f['agent id'] || f['tl id'] || p.id || '';
    const tl = p.isTl ? '' : (f['tl name'] || '');
    const laEl = [...out.querySelectorAll('.msp-det-grid > *')].find((x) => /last activation/i.test(x.textContent || ''));
    const laTxt = laEl ? [...laEl.children].filter((c) => !/last activation/i.test(c.textContent || '')).map((c) => (c.textContent || '').trim()).filter(Boolean).join(' · ') : '';
    const chip = (t, cls) => (t ? `<span class="mpx-hc ${cls || ''}">${esc(t)}</span>` : '');
    const range = D.getElementById('master-search-range');
    return `<div class="mpx-hn"><b>${esc(p.name)}</b>${chip(p.ch === 'gv' ? 'GV Partner' : 'First Forward', p.ch === 'gv' ? 'gv' : 'ff')}${chip(p.isTl ? 'TL' : 'Agent')}${status ? chip(status.replace(/^[^A-Za-z0-9]+/, ''), /inactive|no mtd/i.test(status) ? 'warn' : 'ok') : ''}${prio ? chip(`Priority ${prio}`, prio === 'High' || prio === 'Urgent' ? 'bad' : 'ok') : ''}${com && !/loading|…/.test(com) ? chip(`💸 ${com} VC4`, 'com') : ''}</div>
      <div class="mpx-hi">${id ? `${p.isTl ? 'TL' : 'Agent'} ID <b>${esc(id)}</b>` : ''}${p.isTl ? '' : ` · ${tl && !/direct/i.test(tl) ? `TL <b>${esc(tl)}</b>` : 'Direct agent (no TL)'}`} · Mobile ${mob ? `<b>${esc(mob)}</b>` : '—'}${laTxt ? ` · last activation <b>${esc(laTxt)}</b>` : ''}</div>
      <div class="mpx-hb">${mob ? `<a class="btn small mpx-wa" href="https://wa.me/91${mob}" target="_blank" rel="noopener">WhatsApp</a><a class="btn small" href="tel:${mob}">Call</a>` : '<button type="button" class="btn small" disabled>WhatsApp</button><button type="button" class="btn small" disabled>Call</button>'}<button type="button" class="btn small" data-mpx-act="copy">Copy details</button>${range ? '<button type="button" class="btn small" data-mpx-act="range">📅 Range report</button>' : ''}${out.querySelector('[data-msp-report]') ? '<button type="button" class="btn small" data-mpx-act="full">📊 Full report</button>' : ''}${out.querySelector('.msp-hero [data-ms-tags]') ? '<button type="button" class="btn small" data-mpx-act="tags">🏷️ Tag rows</button>' : ''}<button type="button" class="btn small" data-mpx-act="pdf">Share PDF</button><button type="button" class="btn small mpx-pri" data-mpx-act="req">+ Tag request</button></div>`;
  }
  function statusCardHtml(p, s, out) {
    const today = new Date(), ym = ymOf(today), n = today.getDate();
    let cal = '';
    for (let d = 1; d <= n; d++) { const k = `${ym}-${pad(d)}`, v = (s.byDay.get(k) || {}).t || 0; cal += `<i class="mpx-cd${v ? ' on' : ''}${d === n ? ' td' : ''}" title="${d} ${MON[today.getMonth()]}: ${v} tag${v === 1 ? '' : 's'}">${d}</i>`; }
    const st = detFields(out).status || '';
    return `<div class="mpx-card mpx-st" style="--ac:#f59e0b"><div class="mpx-ch"><span class="mpx-ci">🟡</span><b>Status</b><span class="mpx-cm">vs same days</span></div>${st ? `<span class="mpx-hc ${/inactive|no mtd/i.test(st) ? 'warn' : 'ok'}" style="align-self:flex-start">${esc(st.replace(/^[^A-Za-z0-9]+/, ''))}</span>` : ''}<div class="mpx-gr" data-mpx-slot="growth"></div><div class="mpx-cal">${cal}</div><div class="mpx-ft">${MON[today.getMonth()]} days · blue = tag issued · today outlined</div></div>`;
  }
  function commissionHtml(out) {
    const box = out.querySelector('.msp-kpi.gvc-box'); if (!box) return '';
    const val = ((box.querySelector('.gvc-val') || {}).textContent || '').trim();
    const sub = ((box.querySelector('.gvc-sub') || {}).textContent || '').trim();
    const nums = (sub.match(/₹\s?([\d,]+)/g) || []).map((x) => Number(x.replace(/[^\d]/g, ''))).filter(Boolean);
    const lo = nums.length >= 2 ? Math.min(...nums) : 0, hi = nums.length >= 2 ? Math.max(...nums) : 0;
    const cur = Number((val.match(/[\d,]+/) || ['0'])[0].replace(/,/g, ''));
    const at = (sub.match(/as of\s+([\d-]+)/i) || [])[1] || '';
    const pos = hi > lo ? Math.round(((cur - lo) * 100) / (hi - lo)) : 100;
    return `<div class="mpx-card mpx-com" style="--ac:#0f766e"><div class="mpx-ch"><span class="mpx-ci">💸</span><b>Commission</b><span class="mpx-cm">${at ? `as of ${esc(at)}` : ''}</span></div><div class="mpx-cv"><b>${esc(val.replace(/\/tag/i, '') || '…')}</b><small>/ tag · VC4 max</small></div><div class="mpx-cs">${esc(sub.replace(/\s*·\s*as of.*$/i, ''))}</div>${hi > lo ? `<div class="mpx-cr"><i style="width:${pos}%"></i></div><div class="mpx-crl"><span>₹${fmt(lo)}</span><span>₹${fmt(hi)}</span></div>` : ''}</div>`;
  }
  function tagsReqHtml(out) {
    const k4 = out.querySelector('.msp-kpi.k4'); if (!k4) return '';
    const tr = [...k4.querySelectorAll('tr')].find((r) => /^\s*total/i.test((r.cells[0] || {}).textContent || ''));
    if (!tr) return '';
    const v = [...tr.cells].slice(1).map((c) => (c.textContent || '').trim());
    const days = (((k4.querySelector(':scope > small') || {}).textContent || '').match(/(\d+)\s*days?/) || [])[1] || '15';
    return `<div class="mpx-card"><div class="mpx-ch"><span class="mpx-ci">🧮</span><b>Tags required · ${esc(days)} days</b><span class="mpx-cm">need − stock = send</span></div><div class="mpx-tq"><div><small>Need</small><b>${esc(v[0] || '—')}</b></div><div><small>Stock</small><b>${esc(v[1] || '—')}</b></div><div class="${/^0$/.test(v[2] || '') ? 'ok' : 'bad'}"><small>Send</small><b>${esc(v[2] || '—')}</b></div></div><div class="mpx-ft">${/^0$/.test(v[2] || '') ? '✓ stock covers the next ' + esc(days) + ' days' : 'dispatch needed'}</div></div>`;
  }
  function miniBars(out) {
    const minis = [...out.querySelectorAll('.pf-minis .pf-m')]; if (!minis.length) return;
    const total = Number(((minis[0].querySelector('b') || {}).textContent || '').replace(/[^\d]/g, '')) || 0;
    minis.forEach((m, i) => {
      if (m.querySelector('.mpx-mb')) return;
      const v = Number(((m.querySelector('b') || {}).textContent || '').replace(/[^\d]/g, '')) || 0;
      const pct = total ? Math.round((v * 100) / total) : 0;
      m.insertAdjacentHTML('beforeend', `${i ? `<em class="mpx-mp">${pct}% of agents</em>` : '<em class="mpx-mp">every agent under this TL</em>'}<span class="mpx-mb"><i style="width:${i ? pct : 100}%"></i></span><span class="mpx-mv">view ›</span>`);
    });
  }

  /* ---------- layout ---------- */
  const SECTIONS = [
    ['status', 'Status', 'activity · address · stock at a glance'],
    ['team', 'Team health & performance', 'TL team · click a box to see exactly which agents are in it'],
    ['mix', 'Class mix', 'last month · this month · stock in hand · click = rows'],
    ['summary', 'Agent summary', 'tap any number to open its rows'],
    ['trend', 'Trend', 'day by day and month by month'],
    ['dispatch', 'Dispatch & KYC', 'what was sent and how much is used'],
    ['records', 'Records', 'address, requests, complaints, notes and history']
  ];
  function skeleton(out) {
    let wrap = out.querySelector(':scope > .mpx-new');
    if (wrap) return wrap;
    wrap = D.createElement('div'); wrap.className = 'mpx-new';
    wrap.innerHTML = SECTIONS.map(([k, t, s]) => `<section class="mpx-sec" data-mpx-sec="${k}"><div class="mpx-lab"><span></span><b>${t}</b><small>${s}</small></div><div class="mpx-body" data-mpx-body="${k}"></div></section>`).join('');
    const hero = out.querySelector(':scope > .msp-hero');
    if (hero) hero.after(wrap); else out.prepend(wrap);
    out.classList.add('mpx-on');
    return wrap;
  }
  const body = (wrap, k) => wrap.querySelector(`[data-mpx-body="${k}"]`);
  function put(slot, node) { if (!slot || !node || slot.contains(node)) return false; slot.replaceChildren(node); return true; }
  function area(b, name, cls) { let a = b.querySelector(`:scope > [data-mpx-area="${name}"]`); if (!a) { a = D.createElement('div'); a.dataset.mpxArea = name; a.className = cls || ''; b.appendChild(a); } return a; }

  let busy = false;
  function layout(out) {
    if (busy || !out || !out.isConnected) return;
    if (!out.querySelector('.msp-hero')) return;
    busy = true;
    try {
      const wrap = skeleton(out);
      const p = who(out);
      const rows = rowsFor(p), s = stats(rows);
      const det = out.querySelector('#msp-det'), kpis = out.querySelector('#msp-kpis'), ext = out.querySelector('#msp-extras'), rank = out.querySelector('#msp-rank');
      // header: the 6-number activity strip
      const hero = out.querySelector('.msp-hero');
      const tiles = det && det.querySelector('.pf-tiles');
      if (hero && tiles) { let hs = hero.querySelector(':scope > .mpx-hstrip'); if (!hs) { hs = D.createElement('div'); hs.className = 'mpx-hstrip'; hero.appendChild(hs); } put(hs, tiles); }
      if (hero) {
        let hd = hero.querySelector(':scope > .mpx-head');
        if (!hd) { hd = D.createElement('div'); hd.className = 'mpx-head'; const av = hero.querySelector('.ms-avatar'); if (av) av.after(hd); else hero.prepend(hd); hero.classList.add('mpx-hero'); }
        const hh = headerHtml(p, out);
        if (hd.__h !== hh) { hd.__h = hh; hd.innerHTML = hh; }
      }
      // status
      const sb = body(wrap, 'status');
      const sig = JSON.stringify([p, rows.length, s.byDay.size, ((out.querySelector('.msp-det-addr') || {}).textContent || '').slice(0, 40), (out.querySelector('.msp-kpi.k1 > b') || {}).textContent || '', ((out.querySelector('.msp-kpi.gvc-box') || {}).textContent || '').slice(0, 120), detFields(out).status || '', ((out.querySelector('.msp-kpi.k4') || {}).textContent || '').length, !!(out.querySelector('[data-msp-disp-box]') || {}).__disp]);
      if (sb.dataset.sig !== sig) {
        sb.dataset.sig = sig;
        const keepGrid = sb.querySelector('.msp-det-grid');
        sb.innerHTML = `<div class="mpx-g-status5">${statusCardHtml(p, s, out)}${commissionHtml(out)}${alertsHtml(p, s, out)}</div>`;
        void keepGrid;
        const tb = body(wrap, 'trend');
        const tc = area(tb, 'calc', 'mpx-g2');
        tc.innerHTML = compareHtml(p, s) + drillHtml(p, s);
        const t7 = area(tb, 'l7', 'mpx-g-l7');
        t7.innerHTML = last7Html(s) + tagsReqHtml(out);
        const rb = body(wrap, 'records');
        const tl = area(rb, 'timeline', 'mpx-rec-tl');
        tl.innerHTML = timelineHtml(s, out);
      }
      { const gs = sb.querySelector('[data-mpx-slot="growth"]'); const src = [...out.querySelectorAll('#msp-det .msp-det-f')].find((x) => /status|growth/i.test((x.querySelector('small') || {}).textContent || '')); if (gs && src) { const chips = [...src.children].filter((c) => c.tagName !== 'SMALL' && c.tagName !== 'B'); const h2 = chips.map((c) => c.outerHTML).join(''); if (gs.__h !== h2) { gs.__h = h2; gs.innerHTML = h2; } } }
      // team (TL): the rest of the activity block (team boxes) + ranking
      const tbd = body(wrap, 'team');
      const pf = det && det.querySelector('.pf');
      if (pf && pf.querySelector('.pf-minis, .pi-boxes')) put(area(tbd, 'pf', ''), pf);
      miniBars(out);
      const tg = area(tbd, 'grid', 'mpx-g-team');
      if (rank && rank.firstElementChild) put(area(tg, 'rank', 'mpx-rank'), rank.firstElementChild);
      const shSec = [...out.querySelectorAll('#msp-report section.mp-sec')].find((x) => /stock health/i.test(((x.querySelector('h4, h3') || {}).textContent || '')));
      if (shSec && p.isTl) put(area(tg, 'sh', 'mpx-sh'), shSec);
      wrap.querySelector('[data-mpx-sec="team"]').hidden = !tbd.querySelector('[data-mpx-area] > *, [data-mpx-area] [data-mpx-area] > *');
      // class mix + summary boxes (all channels, in order)
      if (kpis) {
        const donuts = [...kpis.querySelectorAll(':scope > .msp-donuts, :scope > .gs-grid3')];
        const cards = [...kpis.querySelectorAll(':scope > .msp-kpi-card')];
        const mb = area(body(wrap, 'mix'), 'donuts', 'mpx-stack');
        if (donuts.length) { mb.replaceChildren(...donuts); }
        const sbx = area(body(wrap, 'summary'), 'cards', 'mpx-stack');
        if (cards.length) {
          // the boxes that live in other sections now
          const tr = area(body(wrap, 'trend'), 'iss', 'mpx-stack');
          const dp = area(body(wrap, 'dispatch'), 'boxes', 'mpx-g-dsp');
          const iss = [], dsp = [];
          cards.forEach((c) => { c.querySelectorAll('.msp-iss-box').forEach((b) => iss.push(b)); c.querySelectorAll('.msp-disp-box').forEach((b) => dsp.push(b)); });
          if (iss.length) tr.replaceChildren(...iss);
          if (dsp.length) dp.replaceChildren(...dsp);
          const calc = body(wrap, 'trend').querySelector('[data-mpx-area="calc"]'), l7 = body(wrap, 'trend').querySelector('[data-mpx-area="l7"]');
          if (calc && tr.nextElementSibling !== calc) { body(wrap, 'trend').append(tr, calc, l7 || ''); }
          sbx.replaceChildren(...cards);
        }
        wrap.querySelector('[data-mpx-sec="mix"]').hidden = !mb.children.length;
      }
      // records: address + requests / complaints / notes + timeline
      const rb = body(wrap, 'records');
      const addr = det && det.querySelector('.msp-det-addr');
      const ra = area(rb, 'addr', 'mpx-card mpx-addr');
      if (addr) { ra.innerHTML = '<div class="mpx-ch"><span class="mpx-ci">📍</span><b>Address</b><span class="mpx-cm">used on dispatch labels</span></div>'; ra.appendChild(addr); }
      if (ext && ext.firstElementChild) put(area(rb, 'ext', 'mpx-rec-ext'), ext.firstElementChild);
      const tlA = rb.querySelector('[data-mpx-area="timeline"]');
      if (tlA) rb.appendChild(tlA);
      let more = wrap.querySelector(':scope > .mpx-more');
      if (!more) { more = D.createElement('div'); more.className = 'mpx-more'; wrap.appendChild(more); }
      const mh = `<b>More</b>${D.getElementById('master-search-range') ? '<button type="button" class="btn small" data-mpx-act="range">📅 Date-range report</button>' : ''}${out.querySelector('[data-msp-report]') ? '<button type="button" class="btn small" data-mpx-act="full">📊 Full report (everything)</button>' : ''}${out.querySelector('.msp-hero [data-ms-tags]') ? '<button type="button" class="btn small" data-mpx-act="tags">🏷️ Tag-level rows / barcodes</button>' : ''}<button type="button" class="btn small" data-mpx-act="pdf">🧾 Save as PDF</button><button type="button" class="btn small" data-mpx-act="note">📝 Add follow-up · due date</button>`;
      if (more.__h !== mh) { more.__h = mh; more.innerHTML = mh; }
      try { if (FF.payslip && FF.payslip.fill) FF.payslip.fill(wrap); } catch { /* optional */ }
    } catch (err) { console.warn('mspPage:', err && err.message); } finally { busy = false; }
  }

  // actions on the alert buttons
  D.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-mpx-act]'); if (!b) return;
    const out = b.closest('.msp-in'); if (!out) return;
    const a = b.dataset.mpxAct;
    if (a === 'addr') { const x = out.querySelector('[data-addr-add]'); if (x) x.click(); }
    else if (a === 'stock') { const k1 = out.querySelector('.msp-kpi.k1'); if (k1) k1.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    else if (a === 'req') location.hash = '#/tagRequest';
    else if (a === 'addrbook') location.hash = '#/addressBook';
    else if (a === 'full') { const x = out.querySelector('[data-msp-report]'); if (x) x.click(); }
    else if (a === 'tags') { const x = out.querySelector('.msp-hero [data-ms-tags]'); if (x) x.click(); }
    else if (a === 'range') { const x = D.getElementById('master-search-range'); if (x) { window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => x.click(), 250); } }
    else if (a === 'pdf') { try { window.print(); } catch { /* optional */ } }
    else if (a === 'note') { const x = out.querySelector('#msp-extras textarea, .mpx-new textarea, .mpx-new input[type="text"][placeholder*="note" i], .mpx-new input[placeholder*="note" i]'); if (x) { x.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => x.focus(), 300); } }
    else if (a === 'copy') {
      const f = detFields(out); const nm = ((out.querySelector('.mpx-hn b') || {}).textContent || '').trim();
      const addr = ((out.querySelector('.msp-det-addr') || {}).textContent || '').replace(/➕.*$/, '').trim();
      const txt = [nm, f['agent id'] || f['tl id'] ? `ID: ${f['agent id'] || f['tl id']}` : '', f.mobile ? `Mobile: ${f.mobile}` : '', f['tl name'] ? `TL: ${f['tl name']}` : '', addr && !/not found|searching/i.test(addr) ? `Address: ${addr}` : ''].filter(Boolean).join('\n');
      (navigator.clipboard ? navigator.clipboard.writeText(txt) : Promise.reject()).then(() => { if (FF.util && FF.util.toast) FF.util.toast('Details copied', 'ok'); }).catch(() => {});
    }
    else if (a === 'wa') { const m = ((out.querySelector('.msp-det-grid') || {}).textContent || '').match(/[6-9]\d{9}/); if (m) window.open(`https://wa.me/91${m[0]}`, '_blank', 'noopener'); else if (FF.util && FF.util.toast) FF.util.toast('No mobile number saved for this agent', 'warn'); }
  });

  // run after every repaint of the profile (debounced)
  let t = 0;
  function schedule() { clearTimeout(t); t = setTimeout(() => { if (!onPage()) return; D.querySelectorAll('#main .msp-in').forEach(layout); }, 90); }
  function boot() {
    const main = D.getElementById('main'); if (!main) return;
    new MutationObserver((list) => { if (!onPage() || busy) return; if (list.some((m) => !(m.target.closest && m.target.closest('.mpx-new') && !m.target.closest('[data-mpx-area="cards"], [data-mpx-area="donuts"], [data-mpx-area="iss"], [data-mpx-area="boxes"], [data-mpx-area="ext"], [data-mpx-area="pf"], [data-mpx-area="rank"], [data-mpx-slot]')))) schedule(); }).observe(main, { childList: true, subtree: true });
    window.addEventListener('hashchange', schedule);
    try { window.addEventListener('ff:data-fresh', schedule); } catch { /* optional */ }
    setInterval(() => { if (onPage() && !D.hidden) schedule(); }, 12000);
    schedule();
  }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();
  FF.mspPage = { layout, _who: who, _rows: rowsFor };
})(window.FF = window.FF || {});
