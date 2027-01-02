/* 💤 v3.125.1031 — Sleeping stock: tags with agents who issued nothing this month. TL by TL, then the agents, with mobile, Excel and a
   WhatsApp text for the TL. Same agents and numbers as "GV & FF Agents Summary" (FF.agentsOverview). Opened from Stock, Agents Summary and Home. */
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, fmt = (n) => U.fmt(Number(n) || 0), CLS = ['VC4', 'VC5', 'VC6', 'VC7', 'VC12', 'VC16'], lab = (c) => (c === 'VC4' ? 'VC4/VC20' : c);
  const v = { ch: 'both', kind: 'all', q: '', open: '', limit: 60 };
  let rows = [], bound = false;
  const canMob = () => { try { return FF.auth.isAdmin() || FF.auth.can('contacts'); } catch { return false; } };
  const mob = (r) => { if (!canMob()) return ''; let m = ''; try { m = (FF.masterProfile && FF.masterProfile.mobileFor && FF.masterProfile.mobileFor(r.name, r.id, r.mobile || '')) || ''; } catch { /* optional */ } if (!m) try { m = (FF.agentMobiles && FF.agentMobiles.of && FF.agentMobiles.of({ id: r.id, name: r.name })) || ''; } catch { /* optional */ } m = String(m || r.mobile || '').trim(); return /\d{10}/.test(m.replace(/\D/g, '')) ? m : ''; };
  const sum = (l) => l.reduce((n, r) => n + r.stock, 0);
  const split = (l) => CLS.map((c) => [c, l.reduce((n, r) => n + ((r.cls && r.cls[c]) || 0), 0)]).filter((x) => x[1]);
  const chips = (l) => split(l).map(([c, n]) => `<span class="cg-tag cg-${c.toLowerCase()}">${lab(c)} <b>${fmt(n)}</b></span>`).join('');
  const list = () => rows.filter((r) => (v.ch === 'both' || r.ch === v.ch) && (v.kind === 'all' || r.status === v.kind));
  function groups(l) {
    const m = new Map(), q = v.q.toLowerCase();
    l.forEach((r) => { if (q && !`${r.name} ${r.id} ${r.tlName}`.toLowerCase().includes(q)) return; const name = r.direct || !r.tlName || r.tlName === 'Direct' ? 'Direct agents' : r.tlName, k = `${r.ch}|${name.toUpperCase()}`, g = m.get(k) || { k, ch: r.ch, name, rows: [] }; g.rows.push(r); m.set(k, g); });
    const out = [...m.values()]; out.forEach((g) => { g.stock = sum(g.rows); g.rows.sort((a, b) => b.stock - a.stock); }); return out.sort((a, b) => b.stock - a.stock);
  }
  async function load() {
    if (!FF.agentsOverview) await FF.lazy.ensure('agentsOverview');
    const all = await FF.agentsOverview.load(); rows = (all || []).filter((r) => r.status !== 'active' && r.stock > 0); return rows;
  }
  const text = (g) => [`*Sleeping stock · ${g.name}*`, `${g.rows.length} agents hold ${fmt(g.stock)} tags and issued nothing this month.`, '', ...g.rows.slice(0, 25).map((r, i) => `${i + 1}. ${r.name}${r.id ? ` (${r.id})` : ''}: ${fmt(r.stock)} tags`), g.rows.length > 25 ? `… and ${g.rows.length - 25} more` : '', '', 'Please start issuing or move this stock to an active agent.'].filter((x, i, a) => x || a[i - 1]).join('\n');
  function html() {
    const l = list(), G = groups(l), pill = (dim, val, t) => `<button type="button" class="chip${v[dim] === val ? ' on' : ''}" data-ssk="${dim}:${val}">${t}</button>`;
    return `<div class="ssk"><div class="ssk-bar">${pill('ch', 'both', 'FF + GV')}${pill('ch', 'ff', '🟦 FF')}${pill('ch', 'gv', '🟩 GV')}<i></i>${pill('kind', 'all', 'All')}${pill('kind', 'in1', 'Stopped this month')}${pill('kind', 'in2', 'None in 2 months')}<input class="input" data-ssk-q placeholder="TL, agent or ID" value="${esc(v.q)}">${FF.auth.can('export') ? '<button type="button" class="btn small primary" data-ssk-x>⬇ Excel</button>' : ''}</div>
      <div class="ssk-sum"><b>${fmt(sum(l))}</b> tags with <b>${fmt(l.length)}</b> agents <span>${chips(l)}</span></div>
      ${G.slice(0, v.limit).map((g) => { const on = v.open === g.k; return `<div class="ssk-g${on ? ' on' : ''}"><button type="button" class="ssk-h" data-ssk-open="${esc(g.k)}" aria-expanded="${on}"><span>${g.ch === 'gv' ? '🟩' : '🟦'} <b>${esc(g.name)}</b><small>${fmt(g.rows.length)} agents</small></span><span class="ssk-c">${chips(g.rows)}</span><b class="ssk-n">${fmt(g.stock)}</b><em>▾</em></button>
        ${on ? `<div class="ssk-in"><div class="ssk-act"><button type="button" class="btn small" data-ssk-wa="${esc(g.k)}">📲 WhatsApp text</button><button type="button" class="btn small" data-ssk-copy="${esc(g.k)}">Copy</button></div><div class="table-wrap no-tools"><table class="tbl compact"><thead><tr><th>Agent</th>${canMob() ? '<th>Mobile</th>' : ''}<th>Classes</th><th class="num">Tags</th><th class="num">Last month</th><th>Last issued</th></tr></thead><tbody>${g.rows.slice(0, 200).map((r) => { const m = mob(r); return `<tr><td><a href="#/masterSearch?q=${encodeURIComponent(r.name)}${r.id ? `&id=${encodeURIComponent(r.id)}` : ''}&ch=${r.ch}"><b>${esc(r.name)}</b></a> <small class="dim">${esc(r.id || '')}</small></td>${canMob() ? `<td>${m ? `<a href="tel:${esc(m)}">${esc(m)}</a>` : '<span class="dim">—</span>'}</td>` : ''}<td><span class="ssk-c">${chips([r])}</span></td><td class="num"><b>${fmt(r.stock)}</b></td><td class="num">${fmt(r.last)}</td><td>${esc(r.lastActive || '—')}</td></tr>`; }).join('')}</tbody></table></div></div>` : ''}</div>`; }).join('') || '<p class="dim">Nothing found.</p>'}
      ${G.length > v.limit ? `<button type="button" class="btn small" data-ssk-more>Show ${fmt(G.length - v.limit)} more</button>` : ''}</div>`;
  }
  const body = () => U.$('#drawer-body');
  const paint = () => { const b = body(); if (b && b.querySelector('.ssk')) { const at = b.scrollTop; b.innerHTML = html(); b.scrollTop = at; } };
  async function excel() {
    if (!FF.xlsx) await FF.lazy.inject('xlsx'); const l = list(), G = groups(l);
    FF.xlsx.download(`sleeping-stock-${U.stamp()}.xlsx`, [
      { name: 'By TL', header: ['Channel', 'TL', 'Agents', 'Tags', ...CLS.map(lab)], rows: G.map((g) => { const s = Object.fromEntries(split(g.rows)); return [g.ch.toUpperCase(), g.name, g.rows.length, g.stock, ...CLS.map((c) => s[c] || 0)]; }) },
      { name: 'Agents', header: ['Channel', 'TL', 'Agent', 'ID', ...(canMob() ? ['Mobile'] : []), 'Tags', ...CLS.map(lab), 'Last month', 'Last issued', 'Status'], rows: G.flatMap((g) => g.rows.map((r) => [g.ch.toUpperCase(), g.name, r.name, r.id || '', ...(canMob() ? [mob(r)] : []), r.stock, ...CLS.map((c) => (r.cls && r.cls[c]) || 0), r.last, (r.life && r.life.lastKey) || r.lastActive || '', r.life && r.life.n > 1 ? r.life.short : r.status === 'in1' ? 'Stopped this month' : 'None in 2 months'])) }]);
  }
  function bind() {
    if (bound) return; bound = true;
    document.addEventListener('click', (e) => {
      const t = e.target.closest && e.target.closest('[data-ssk],[data-ssk-open],[data-ssk-x],[data-ssk-wa],[data-ssk-copy],[data-ssk-more]'); if (!t || !t.closest('.ssk')) return; const D = t.dataset, g = groups(list()).find((x) => x.k === (D.sskWa || D.sskCopy));
      if (D.ssk) { const [k, val] = D.ssk.split(':'); v[k] = val; v.open = ''; paint(); } else if ('sskOpen' in D) { v.open = v.open === D.sskOpen ? '' : D.sskOpen; paint(); } else if ('sskX' in D) excel(); else if ('sskMore' in D) { v.limit += 200; paint(); } else if (g && D.sskWa) window.open(`https://wa.me/?text=${encodeURIComponent(text(g).slice(0, 1800))}`, '_blank', 'noopener'); else if (g) U.copyText(text(g)).then((ok) => U.toast(ok ? 'Copied' : 'Could not copy', ok ? 'ok' : 'err'));
    });
    document.addEventListener('input', (e) => { if (!e.target.matches || !e.target.matches('[data-ssk-q]')) return; const p = e.target.selectionStart; v.q = e.target.value.trim(); paint(); const i = document.querySelector('[data-ssk-q]'); if (i) { i.focus(); i.setSelectionRange(p, p); } });
  }
  async function open() {
    bind(); const head = { kicker: 'Stock', title: '💤 Sleeping stock', sub: 'Tags with agents who issued nothing this month', wide: true };
    FF.app.openDrawer({ ...head, body: U.spinner('Loading the agents…'), loading: true });
    try { await load(); if (canMob() && !FF.masterProfile) FF.lazy.inject('masterProfile').then(paint).catch(() => {}); FF.app.openDrawer({ ...head, body: html(), replace: true }); } catch (err) { FF.app.openDrawer({ ...head, body: U.errorBox(err), replace: true }); }
  }
  /** one line on a page; the numbers come when they are ready */
  async function line(el) {
    if (!el) return; bind(); el.innerHTML = '<button type="button" class="ssk-line" data-ssk-go><b>💤 Sleeping stock</b><span>tags with agents who issued nothing this month</span><em>Open ›</em></button>';
    el.onclick = (e) => { if (e.target.closest('[data-ssk-go]')) open(); };
    try { await load(); const s = el.querySelector('span'); if (s) s.innerHTML = `<b>${fmt(sum(rows))}</b> tags with <b>${fmt(rows.length)}</b> agents who issued nothing this month`; } catch { /* the line still opens the list */ }
  }
  FF.sleepStock = { open, line, text, groups, _set: (r) => { rows = r; } };
})(window.FF);
