/* 🏷️ monthTags.js — v3.125.1122: every tag of a person in an older month (Issuance by month → a number), from the tag-level archive
   on the Mac (/api/month-tags). Class and type buttons, search, a list by agent, and the same selection as an Excel file. */
(function (FF) {
  'use strict';
  if (!FF || FF.monthTags) return;
  const U = FF.util, esc = U.esc, STEP = 200;
  const ico = (d, n) => `<svg width="${n || 16}" height="${n || 16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = { tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><path d="M7.5 7.5h.01"/>', x: '<path d="M18 6 6 18M6 6l12 12"/>', down: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>' };
  const C = { date: 0, time: 1, tag: 2, vrn: 3, sno: 4, cls: 5, type: 6, st: 7, an: 8, ai: 9, tn: 10, ti: 11, cust: 12, cid: 13, kyc: 14, prod: 15, com: 16 };
  const hit = (r, cls, f) => (!cls || (cls === 'VC5+' ? /^VC/.test(r[C.cls]) && r[C.cls] !== 'VC4' && r[C.cls] !== 'VC20' : cls === 'none' ? !r[C.cls] : r[C.cls] === cls)) && (!f || (f === 'repl' ? r[C.type] === 'Replacement' : r[C.type] === 'Chassis'));
  const day = (k) => { const d = new Date(`${k}T00:00:00`); return isNaN(d) ? k : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); };
  function open(q) {
    document.getElementById('mtg-pop')?.remove();
    const st = { cls: q.cls || '', f: q.f || '', s: '', view: 'tags', n: STEP, rows: null }, back = document.activeElement;
    const mon = new Date(Number(q.ym.slice(0, 4)), Number(q.ym.slice(5)) - 1, 1).toLocaleString('en-IN', { month: 'long', year: 'numeric' });
    const el = U.h(`<div class="mtg-wrap" id="mtg-pop" role="dialog" aria-modal="true" aria-labelledby="mtg-t"><div class="mtg-box"><div class="mtg-head">${ico(I.tag, 20)}<div><b id="mtg-t">${esc(q.name)} · ${esc(mon)}</b><small>${q.ch === 'gv' ? 'GV Partner' : 'First Forward'} ${q.tl ? 'TL + all agents' : 'agent'} · every tag, from the archive on this Mac</small></div><button type="button" class="mtg-x" data-x aria-label="Close">${ico(I.x, 20)}</button></div><div class="mtg-body"><p class="dim small">Reading the tags…</p></div></div></div>`);
    const body = el.querySelector('.mtg-body'), base = `ch=${q.ch}&tl=${q.tl ? 1 : 0}&ym=${q.ym}&ids=${encodeURIComponent((q.ids || []).join(','))}&name=${encodeURIComponent(q.name)}`;
    const close = () => { el.remove(); document.removeEventListener('keydown', key); try { back && back.focus(); } catch { /* gone */ } };
    const key = (e) => { if (e.key === 'Escape') close(); };
    const count = (cls, f) => st.rows.reduce((a, r) => a + (hit(r, cls, f) ? 1 : 0), 0);
    const chosen = () => { const s = st.s.trim().toUpperCase(); return st.rows.filter((r) => hit(r, st.cls, st.f) && (!s || [C.tag, C.vrn, C.sno, C.an, C.ai, C.cust, C.cid].some((i) => String(r[i]).toUpperCase().includes(s)))); };
    const list = () => {
      const L = chosen(), box = body.querySelector('[data-list]');
      if (!L.length) { box.innerHTML = '<p class="dim small mtg-none">No tag matches.</p>'; return; }
      if (st.view === 'agents') {
        const M = new Map(); for (const r of L) { const k = r[C.ai] || r[C.an], o = M.get(k) || { n: r[C.an], id: r[C.ai], t: 0, a: 0, b: 0, c: 0, rp: 0, ch: 0, d: new Set() }; o.t++; if (r[C.cls] === 'VC4') o.a++; else if (r[C.cls] === 'VC20') o.b++; else o.c++; if (r[C.type] === 'Replacement') o.rp++; if (r[C.type] === 'Chassis') o.ch++; o.d.add(r[C.date]); M.set(k, o); }
        const A = [...M.values()].sort((x, y) => y.t - x.t);
        box.innerHTML = `<div class="table-wrap no-tools"><table class="tbl mtg-tbl no-grid"><thead><tr><th class="n">#</th><th>Agent</th><th>Agent ID</th><th class="n">Tags</th><th class="n">VC4</th><th class="n">VC20</th><th class="n">${q.ch === 'gv' ? 'VC5+ / no class' : 'VC5+'}</th><th class="n">Replace</th><th class="n">Chassis</th><th class="n">Days worked</th></tr></thead><tbody>${A.map((o, i) => `<tr><td class="n">${i + 1}</td><td><b>${esc(o.n || '—')}</b></td><td>${esc(o.id)}</td><td class="n"><b>${U.fmt(o.t)}</b></td><td class="n">${U.fmt(o.a)}</td><td class="n">${U.fmt(o.b)}</td><td class="n">${U.fmt(o.c)}</td><td class="n">${U.fmt(o.rp)}</td><td class="n">${U.fmt(o.ch)}</td><td class="n">${o.d.size}</td></tr>`).join('')}</tbody></table></div><p class="dim small mtg-foot">${U.fmt(A.length)} agents · ${U.fmt(L.length)} tags</p>`; return;
      }
      const ex = [[C.sno, 'Serial number'], [C.cust, 'Customer'], [C.kyc, 'KYC'], [C.com, 'Commission']].filter(([i]) => L.some((r) => r[i]));
      box.innerHTML = `<div class="table-wrap no-tools"><table class="tbl mtg-tbl no-grid"><thead><tr><th>Date</th><th>Time</th><th>Tag ID</th><th>Vehicle</th><th>Class</th><th>Type</th><th>Status</th>${q.tl ? '<th>Agent</th>' : ''}${ex.map(([, h]) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${L.slice(0, st.n).map((r) => `<tr><td>${esc(day(r[C.date]))}</td><td>${esc(r[C.time])}</td><td class="m">${esc(r[C.tag])}</td><td class="m">${esc(r[C.vrn])}</td><td>${r[C.cls] ? esc(r[C.cls]) : '<span class="dim">—</span>'}</td><td><span class="mtg-ty ${r[C.type] === 'Replacement' ? 'r' : r[C.type] === 'Chassis' ? 'c' : ''}">${esc(r[C.type])}</span></td><td>${esc(r[C.st])}</td>${q.tl ? `<td>${esc(r[C.an])}<small>${esc(r[C.ai])}</small></td>` : ''}${ex.map(([i]) => `<td>${esc(r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="dim small mtg-foot">Showing ${U.fmt(Math.min(st.n, L.length))} of ${U.fmt(L.length)} tags, newest first${L.length > st.n ? ' <button type="button" class="btn small" data-more>Show more</button>' : ''}</p>`;
    };
    const paint = () => {
      const cl = [['', 'All'], ['VC4', 'VC4'], ['VC20', 'VC20'], ...[...new Set(st.rows.map((r) => r[C.cls]).filter((c) => c && c !== 'VC4' && c !== 'VC20'))].sort((a, b) => Number(a.slice(2)) - Number(b.slice(2))).map((c) => [c, c]), ...(st.rows.some((r) => !r[C.cls]) ? [['none', 'No class']] : [])];
      if (st.cls === 'VC5+') cl.splice(3, 0, ['VC5+', 'VC5+']);
      const chip = (a, v, l, n, on) => `<button type="button" class="mtg-c${on ? ' on' : ''}" aria-pressed="${on}" data-${a}="${esc(v)}">${esc(l)}<b>${U.fmt(n)}</b></button>`;
      body.innerHTML = `<div class="mtg-row"><div class="mtg-cs">${cl.map(([v, l]) => chip('cls', v, l, count(v, st.f), st.cls === v)).join('')}</div><div class="mtg-cs">${[['', 'Every type'], ['repl', 'Replacement'], ['chassis', 'Chassis']].map(([v, l]) => chip('f', v, l, count(st.cls, v), st.f === v)).join('')}</div></div>
        <div class="mtg-row"><input class="input" data-s type="search" placeholder="Search tag ID, vehicle, serial, agent or customer" aria-label="Search the tags" value="${esc(st.s)}">${q.tl ? `<div class="mtg-cs">${[['tags', 'Tags'], ['agents', 'By agent']].map(([v, l]) => `<button type="button" class="mtg-c${st.view === v ? ' on' : ''}" aria-pressed="${st.view === v}" data-view="${v}">${l}</button>`).join('')}</div>` : ''}<a class="btn small primary mtg-dl" href="/api/month-tags?${base}&excel=1&cls=${encodeURIComponent(st.cls)}&f=${st.f}" download>${ico(I.down, 15)}Excel</a></div><div data-list></div>`;
      list();
    };
    let t = 0;
    el.addEventListener('click', (e) => {
      if (e.target === el || e.target.closest('[data-x]')) return close();
      const b = e.target.closest('button'); if (!b || !st.rows) return;
      if ('cls' in b.dataset) { st.cls = b.dataset.cls; st.n = STEP; paint(); } else if ('f' in b.dataset) { st.f = b.dataset.f; st.n = STEP; paint(); } else if (b.dataset.view) { st.view = b.dataset.view; paint(); } else if ('more' in b.dataset) { st.n += 500; list(); }
    });
    el.addEventListener('input', (e) => { if (!e.target.matches('[data-s]')) return; st.s = e.target.value; st.n = STEP; clearTimeout(t); t = setTimeout(list, 150); });
    document.addEventListener('keydown', key); document.body.appendChild(el); el.querySelector('[data-x]').focus();
    FF.auth.api(`/api/month-tags?${base}`).then((d) => { if (!el.isConnected) return; if (!d.saved || !d.rows.length) { body.innerHTML = '<p class="dim small mtg-none">The archive has no tag of this person in this month.</p>'; return; } st.rows = d.rows; paint(); }).catch(() => { if (el.isConnected) body.innerHTML = '<p class="dim small mtg-none">The tags could not be read just now. Please close this and try again.</p>'; });
  }
  FF.monthTags = { open };
})(window.FF);
