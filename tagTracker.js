/* 🧭 Tag Tracker (v3.125.1015) — one page for every question about a tag: paste barcodes, tag IDs or vehicle numbers (mixed, one or thousands),
   or give the first and last barcode. All results · Full movement of one tag · First to last map · Vehicles. Takes the place of Barcode Checker,
   Bulk Tag Status and Tag life story. Server: /api/tag-track (tag-track.js) for lists, /api/tag-story for one tag. Tools: tagTools.js, tagAudit.js. */
window.FF = window.FF || {}; FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc, fmt = (n) => U.fmt(Number(n) || 0), MAX = 5000, PART = 250;
  const ST = { iss: ['Issued', '#15803d', '#e3f8ea', '#4ab978'], ag: ['With agent', '#1d4ed8', '#e2effe', '#5b9df5'], off: ['In the office', '#b4400c', '#fff0e0', '#f2994a'], bad: ['Needs a look', '#b91c1c', '#fde8e8', '#e5686b'], nf: ['Not found', '#475569', '#eef1f5', '#a3afc0'] };
  const TAB = { all: ['All results', '#1d4ed8', '#e2effe'], move: ['Full movement', '#0f766e', '#dff7ee'], range: ['First to last', '#b4400c', '#fff0e0'], car: ['Vehicles', '#854d0e', '#fff4cc'], np: ['NPCI status', '#155e75', '#dcf5f9'] };
  const IC = { bank: 'M3 10 12 4l9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18', box: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10', truck: 'M2 6h12v10H2zM14 10h4l4 3v3h-8zM6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4', man: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0', tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01', toll: 'M4 21V7h4v14M8 9l13-4M8 13h4M2 21h20', car: 'M4 16v-4l2-6h12l2 6v4zM4 12h16M7 16v3M17 16v3M7.5 14h.01M16.5 14h.01', mail: 'M3 6h18v12H3zM3 7l9 7 9-7', move: 'M4 8h13l-3-3M20 16H7l3 3', note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7M9 16h7', check: 'M3 7l9-4 9 4v10l-9 4-9-4zM8 12l3 3 5-6' };
  const KIND = { stock: ['bank', '#1e3a8a', '#e0ecfe'], dispatch: ['truck', '#92400e', '#fef3d0'], agent: ['man', '#075985', '#dff3fe'], moved: ['move', '#155e75', '#dcf5f9'], issued: ['tag', '#166534', '#ddf8e6'], toll: ['toll', '#115e59', '#d5f7f1'], complaint: ['mail', '#991b1b', '#fde8e8'], request: ['note', '#0f766e', '#dcf5ee'], courier: ['truck', '#b45309', '#fef3c7'], delivered: ['check', '#15803d', '#dcfce7'] };
  const svg = (n, c, z) => `<svg aria-hidden="true" width="${z || 22}" height="${z || 22}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${IC[n]}"></path></svg>`;
  const TOOLS = [['scan', '📷', 'Scan with camera'], ['photo', '🖼️', 'Read from photos'], ['emp', '👥', 'Employee scans'], ['dup', '🔁', 'Same barcode twice'], ['audit', '🧾', 'Sold tags missing in GV']];
  const v = { root: null, text: '', first: '', last: '', view: 'all', f: 'all', who: '', find: '', rows: [], range: [], cars: new Map(), pick: '', story: null, busy: 0, done: 0, all: 0, seq: 0, limit: 100, tool: '', npci: true, toll: true, err: '', wait: '', np: null };
  const up = (t) => String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, ''), nice = (b) => (/^\d{16}$/.test(b) ? `${b.slice(0, 6)}-${b.slice(6, 9)}-${b.slice(9)}` : b);
  const day = (k) => (/^\d{4}-\d{2}-\d{2}$/.test(k || '') ? new Date(`${k}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''), gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

  // ---------------------------------------------------------------- what was typed
  const chassis = (w) => /^[A-HJ-NPR-Z0-9]{11,17}$/.test(w) && /[G-Z]/.test(w) && (w.match(/\d/g) || []).length >= 4 && (w.match(/[A-Z]/g) || []).length >= 2;   // v3.125.1094 — chassis number of a chassis tag
  const kindOf = (w) => (/^\d{12,20}$/.test(w) ? 'bar' : /^[0-9A-F]{16,24}$/.test(w) && /[A-F]/.test(w) && /\d/.test(w) ? 'tag' : /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{1,4}$/.test(w) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(w) || chassis(w) ? 'vrn' : '');
  function spread(a, b) { let x = BigInt(up(a)), y = BigInt(up(b)); if (x > y) [x, y] = [y, x]; if (y - x >= BigInt(MAX)) throw new Error(`Between these two barcodes are ${(y - x + 1n).toLocaleString('en-IN')} tags. At most ${fmt(MAX)} at once.`); const L = up(a).length, out = []; for (let n = x; n <= y; n++) out.push(n.toString().padStart(L, '0')); return out; }
  /** text → { items, bar, tag, vrn, bad: [text] }. "A to B" is a range; a vehicle number may be written with spaces (RJ 14 AB 1234). */
  function read(text) {
    const o = { items: [], bar: 0, tag: 0, vrn: 0, bad: [] }, seen = new Set(), add = (w) => { const k = kindOf(w); if (!k) return false; if (!seen.has(w)) { seen.add(w); o.items.push(w); o[k]++; } return true; };
    const t = String(text || '').replace(/(\d[\d-]{10,}\d)\s*(?:to|se|till|tak|→|->|–|—|\s-\s)\s*(\d[\d-]{10,}\d)/gi, (m, a, b) => { spread(a, b).forEach(add); return ' '; });
    for (const line of t.split(/[\n,;\t|]+/)) {
      if (!line.trim() || add(up(line))) continue; const w = line.trim().split(/\s+/);
      for (let i = 0; i < w.length; i++) { let n = 0; for (let j = Math.min(w.length, i + 5); j > i; j--) if (add(up(w.slice(i, j).join('')))) { n = j - i; break; } if (n) i += n - 1; else if (/\d/.test(w[i]) && w[i].length > 5) o.bad.push(w[i]); }
    }
    return o;
  }
  // ---------------------------------------------------------------- asking the server, in portions
  const api = (p, m, b) => FF.auth.api(p, m || 'GET', b), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /** Answers already in the page (typed a moment ago, or looked up before): kept 2 minutes, shown at once. */
  const memo = new Map(), memoGet = (w) => { const h = memo.get(w); return h && Date.now() - h.at < 120e3 ? h.rows : null; };
  const memoPut = (rows) => { const by = new Map(); (rows || []).forEach((r) => { const k = up(r.q); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }); const at = Date.now(); by.forEach((g, k) => { if (!g.some((r) => r.wait || r.state === 'nf')) memo.set(k, { at, rows: g }); }); if (memo.size > 6000) memo.clear(); };
  async function ask(items, seq, onRows) {
    const known = [], rest = []; items.forEach((w) => { const g = memoGet(w); if (g) known.push(...g); else rest.push(w); });
    if (known.length) { onRows(known, -1); v.done += items.length - rest.length; soon(); } items = rest; if (!items.length) return;
    const parts = []; for (let i = 0; i < items.length; i += PART) parts.push(items.slice(i, i + PART)); let next = 0;
    const one = async () => {
      while (next < parts.length && seq === v.seq) {
        const k = next++; let part = parts[k], r = null;
        for (let n = 0; seq === v.seq; n++) { try { r = await api('/api/tag-track', 'POST', { items: part, toll: false }); } catch (e) { if (n > 3 || (e && e.status && e.status < 500 && e.status !== 429)) throw e; r = { pending: true }; } if (!r.pending || Array.isArray(r.pending)) break; if (n > 40) throw new Error('The stock is still loading on the server. Please try again in a minute.'); v.wait = 'The stock is loading on the server…'; paintBusy(); await wait(Math.min(6000, Number(r.retryAfterMs) || 3000)); }
        if (seq !== v.seq) return; v.wait = ''; memoPut(r.rows); onRows(r.rows, k); v.done += part.length; soon();
        if (r.pending.length) again(r.pending, seq, 0);
      }
    };
    await Promise.all([one(), one(), one()]);
  }
  /** Google was busy for some: only those once more, a little later. */
  async function again(list, seq, n) {
    await wait([5000, 9000, 15000, 30000][n]); if (seq !== v.seq) return; let r; try { r = await api('/api/tag-track', 'POST', { items: list, toll: false }); } catch { r = null; }
    if (seq !== v.seq) return; if (r && Array.isArray(r.rows)) { const m = new Map(); r.rows.forEach((x) => m.set(x.q, [...(m.get(x.q) || []), x])); for (const f of ['rows', 'range']) v[f] = v[f].flatMap((x) => { const g = m.get(x.q); if (!g) return [x]; if (x.nth) return []; return g; }); soon(); }
    const left = r && Array.isArray(r.pending) ? r.pending : list; if (left.length && n < 3) again(left, seq, n + 1);
  }
  let painting = 0, lastPaint = 0; const soon = () => { if (painting) return; const go = () => { painting = 0; lastPaint = Date.now(); paintBusy(); paintTabs(); paintView(); }; const due = Math.max(0, 120 - (Date.now() - lastPaint)); painting = setTimeout(() => (window.requestAnimationFrame ? requestAnimationFrame(go) : go()), due); };
  async function run() {
    const o = read(v.text); let R = []; v.err = '';
    try { if (up(v.first) || up(v.last)) { if (kindOf(up(v.first)) !== 'bar' || kindOf(up(v.last)) !== 'bar') throw new Error('Please enter both the first and the last barcode in full.'); R = spread(v.first, v.last); } if (!o.items.length && !R.length) throw new Error(o.bad.length ? 'No full barcode, tag ID or vehicle number was recognised.' : 'Please paste a number, or enter the first and last barcode.'); if (o.items.length > MAX) throw new Error(`At most ${fmt(MAX)} numbers at once; there are ${fmt(o.items.length)}.`); } catch (e) { v.err = e.message; paint(); return; }
    const seq = ++v.seq; Object.assign(v, { rows: [], range: [], cars: new Map(), f: 'all', who: '', find: '', limit: 100, story: null, pick: '', np: null, busy: 1, done: 0, all: o.items.length + R.length, view: !R.length && o.items.length === 1 ? 'move' : !o.items.length ? 'range' : 'all', tool: '' }); closeTool(); paint();
    if (v.view === 'move') openStory(o.items[0]);
    const A = [], B = [];
    try { let A0 = [], B0 = []; await Promise.all([ask(o.items, seq, (r, k) => { if (k < 0) A0 = r; else A[k] = r; v.rows = [...A0, ...A.flat()]; }), ask(R, seq, (r, k) => { if (k < 0) B0 = r; else B[k] = r; v.range = [...B0, ...B.flat()]; })]); } catch (e) { if (seq === v.seq) v.err = String(e.message || e); }
    if (seq !== v.seq) return; v.busy = 0; paint(); if (v.npci) npci(seq); tolls(seq, [...v.rows, ...v.range]);
  }
  /** Toll trips fill in after the list: the toll sheet is a second, slower question to Google. */
  async function tolls(seq, rows) {
    if (!v.toll) return; const want = rows.filter((r) => r.tagId && r.vrn && !r.toll), T = [...new Set(want.map((r) => r.tagId))].slice(0, 1600);
    for (let i = 0; i < T.length && seq === v.seq; i += 160) { try { const r = await api('/api/tag-track', 'POST', { tollOf: T.slice(i, i + 160) }), m = new Map(r.toll || []); if (!m.size) continue; want.forEach((x) => { const t = m.get(x.tagId); if (t) x.toll = t; }); soon(); } catch { /* the list stays complete without toll */ } }
  }
  const canNpci = () => FF.auth.can && FF.auth.can('npci');
  const npciText = (row) => { const L = (row && row.records) || [], p = L.find((d) => d.TAGSTATUS === 'A' || /^active$/i.test(d.npci_ExcCode)) || L[0]; return p ? String(p.npci_ExcCode || p.tagDetails_npci_ExcCode || p.tagDetails_cardStage || (p.TAGSTATUS === 'A' ? 'Active' : 'No status given')) : ''; };
  const npKey = (r) => r.tagId || (r.kind === 'vrn' ? r.q : '');
  const npAsk = async (items) => (await api('/api/npci/check', 'POST', { items })).rows || [];
  const npBusy = (x) => !x.ok && !(x.records || []).length && (x.retry || /busy|429|time out|fail$/i.test(x.msg || ''));
  const npFill = (rows) => { const m = new Map(rows.map((x) => [up(x.input), x])); allRows().forEach((r) => { const x = m.get(npKey(r)); if (x && !npBusy(x)) r.npci = npciText(x) || 'Not in NPCI'; }); };
  /** The NPCI tab. Without a list: whatever is typed on the page, no tracking needed first. A barcode is asked by its tag ID, 17 characters as a chassis. */
  async function npOpen(list) {
    const NMAX = 300, me = { rows: [], busy: 1, n: 0, more: 0, lost: [] }; v.err = '';
    try {
      if (!list) {
        const o = read(v.text), R = up(v.first) && up(v.last) ? spread(v.first, v.last) : []; list = [...o.items, ...o.bad.map(up).filter((x) => /^(?=.*\d)(?=.*[A-Z])[A-Z0-9]{17}$/.test(x)), ...R];
        if (!list.length) throw new Error('Please paste a vehicle number, tag ID or barcode first.');
      }
    } catch (e) { v.err = String(e.message || e); paint(); return; }
    list = [...new Set(list.map(up))]; me.more = Math.max(0, list.length - NMAX); list = list.slice(0, NMAX); me.n = list.length; v.np = me; v.view = 'np'; v.limit = 100; paint(); v.root.querySelector('[data-tt-tabs]').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    try {
      const tag = new Map(allRows().filter((r) => r.barcode && r.tagId).map((r) => [up(r.barcode), r.tagId])), ask0 = list.filter((x) => kindOf(x) === 'bar' && !tag.has(x));
      if (ask0.length) { let r; for (let n = 0; n < 20 && v.np === me; n++) { r = await api('/api/tag-track', 'POST', { items: ask0, toll: false }); if (!r.pending || Array.isArray(r.pending)) break; await wait(3000); } ((r && r.rows) || []).forEach((x) => { if (x.tagId) tag.set(up(x.q), x.tagId); }); }
      const Q = list.map((x) => [x, kindOf(x) === 'bar' ? tag.get(x) : x]); me.lost = Q.filter((x) => !x[1]).map((x) => x[0]); const go = Q.filter((x) => x[1]); me.n = go.length;
      for (let i = 0; i < go.length && v.np === me; i += 25) { const part = go.slice(i, i + 25), m = new Map((await npAsk(part.map((x) => x[1]))).map((x) => [up(x.input), x])); if (v.np !== me) return; part.forEach(([q, k]) => me.rows.push({ ...(m.get(up(k)) || { ok: false, retry: true, records: [] }), q })); npFill([...m.values()]); soon(); }
    } catch (e) { me.err = String((e && e.message) || e); }
    me.busy = 0; if (v.np === me) paint();
  }
  const npTone = (t) => (/^active$/i.test(t) ? ['#15803d', '#e3f8ea'] : /low/i.test(t) ? ['#92400e', '#fef3c7'] : /black|hot|not in|no answer/i.test(t) ? ['#b91c1c', '#fde8e8'] : ['#475569', '#eef1f5']);
  const npPill = (t) => { const [c, b] = npTone(t); return `<span class="tt-pill" style="--c:${c};--b:${b}">${esc(t)}</span>`; };
  const npCell = (r) => { const k = npKey(r); if (!k || !canNpci()) return esc(r.npci || '—'); return `<button type="button" class="tt-np" data-tt-np="${esc(r.vrn || k)}" title="Every NPCI tag of ${esc(r.vrn || k)}">${r.npci ? npPill(r.npci) : 'Check NPCI'}</button>`; };
  const npLines = () => ((v.np || {}).rows || []).flatMap((x) => { const L = (x.records || []).slice().sort((a, b) => (/^active$/i.test(b.npci_ExcCode) || b.TAGSTATUS === 'A') - (/^active$/i.test(a.npci_ExcCode) || a.TAGSTATUS === 'A')); return L.length ? L.map((d, i) => ({ q: x.q, i, n: L.length, vrn: d.REGNUMBER, tag: d.TAGID, bank: d.BANKID, cls: d.cch, com: d.commVeh, on: d.activationDt, off: d.closeDt, st: String(d.npci_ExcCode || d.tagDetails_npci_ExcCode || d.tagDetails_cardStage || (d.TAGSTATUS === 'A' ? 'Active' : 'No status given')), stage: d.tagDetails_cardStage || '', tdx: d.tagDetails_npci_ExcCode || '', nx: d.npci_ExcCode || '' })) : [{ q: x.q, i: 0, n: 0, st: npBusy(x) ? 'No answer, try again' : 'Not in NPCI' }]; });
  const bankOf = (id) => (FF.npciBank ? FF.npciBank(id) : '');
  const NPH = ['Number', 'NPCI status', 'tagDetails_cardStage', 'tagDetails_npci_ExcCode', 'npci_ExcCode', 'Vehicle', 'Tag ID', 'Bank', 'Bank ID', 'Class', 'Commercial', 'Activated on', 'Closed on'];
  function viewNp() {
    const o = v.np; if (!o) return none('Press “NPCI status” above, or “Check NPCI” beside a tag.'); const L = npLines(), c = new Map(); L.filter((x) => !x.i).forEach((x) => c.set(x.st, (c.get(x.st) || 0) + 1));
    return `<div class="tt-top"><div><h2>NPCI status now</h2><p class="dim">Asked live from NPCI. A vehicle shows its tags of every bank, the active one first.</p></div><div class="tt-acts">${o.busy || !(o.err || o.rows.some(npBusy)) ? '' : '<button type="button" class="btn small" data-tt-npagain>Check again</button>'}${L.length && FF.auth.can('export') ? '<button type="button" class="btn small" data-tt-x="np">⬇ Excel</button>' : ''}</div></div>
      ${o.busy ? `<div class="tt-prog"><i style="width:${Math.max(4, Math.round(o.rows.length * 100 / Math.max(1, o.n)))}%"></i></div><small>${fmt(o.rows.length)} of ${fmt(o.n)} checked</small>` : ''}${o.err ? `<div class="notice warn">${esc(o.err)}</div>` : ''}
      ${o.more ? `<div class="notice warn">Only the first 300 are checked here. The other ${fmt(o.more)} can be checked on the NPCI Status page.</div>` : ''}${o.lost.length ? `<div class="notice warn">${fmt(o.lost.length)} barcode${o.lost.length > 1 ? 's have' : ' has'} no known tag ID, so NPCI cannot be asked: ${esc(o.lost.slice(0, 5).map(nice).join(', '))}${o.lost.length > 5 ? '…' : ''}</div>` : ''}
      ${c.size ? `<div class="tt-legend">${[...c].sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span>${npPill(k)} <b>${fmt(n)}</b></span>`).join('')}</div>` : ''}
      ${L.length ? `<div class="table-wrap"><table class="tbl tt-tbl" style="--h:#d3f1f7"><thead><tr>${NPH.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${L.slice(0, v.limit).map((x) => `<tr><td>${x.i ? '' : `<b>${esc(nice(x.q))}</b>`}${x.n > 1 ? `<small>Tag ${x.i + 1} of ${x.n}</small>` : ''}</td><td>${npPill(x.st)}</td><td>${x.stage ? npPill(x.stage) : '—'}</td><td>${x.tdx ? npPill(x.tdx) : '—'}</td><td>${x.nx ? npPill(x.nx) : '—'}</td><td>${esc(x.vrn || '—')}</td><td>${x.tag ? `<button type="button" class="tt-link" data-tt-open="${esc(x.tag)}">${esc(x.tag)}</button>` : '—'}</td><td>${x.bank ? (bankOf(x.bank) ? `<b>${esc(bankOf(x.bank))}</b>` : 'Name not known') : '—'}</td><td>${esc(x.bank || '—')}</td><td>${esc(x.cls || '—')}</td><td>${esc(x.com || '—')}</td><td>${esc(x.on || '—')}</td><td>${esc(x.off || '—')}</td></tr>`).join('')}</tbody></table></div>${more(L.length)}` : ''}`;
  }
  async function npci(seq) {
    if (!canNpci()) return; const want = [...v.rows, ...v.range].filter((r) => npKey(r) && (r.state === 'iss' || r.state === 'bad' || r.kind === 'vrn') && !r.npci).slice(0, 100);
    for (let i = 0; i < want.length && seq === v.seq; i += 25) { try { npFill(await npAsk(want.slice(i, i + 25).map(npKey))); soon(); } catch { return; } }
  }

  // ---------------------------------------------------------------- pieces
  const pill = (r) => `<span class="tt-pill" style="--c:${ST[r.state][1]};--b:${ST[r.state][2]}">${ST[r.state][0]}</span>`;
  const label = (r) => (r.kind === 'vrn' ? r.q : r.kind === 'tag' ? r.q : nice(r.q));
  const allRows = () => [...v.rows, ...v.range];
  const vis = () => { const q = v.find.trim().toUpperCase(), d = q.replace(/[^0-9A-Z]/g, ''); return allRows().filter((r) => (v.f === 'all' || r.state === v.f) && (!v.who || `${r.ch}|${r.who}` === v.who) && (!q || `${r.who} ${r.whoId} ${r.tl} ${r.cls} ${r.note}`.toUpperCase().includes(q) || (d && `${r.barcode} ${r.tagId} ${r.vrn}`.includes(d)))); };
  const none = (t) => `<div class="tt-none">${t}</div>`;
  const more = (n) => (n > v.limit ? `<button type="button" class="btn" data-tt-more>Show more (${fmt(n - v.limit)})</button>` : '');
  function paintBusy() { const el = v.root && v.root.querySelector('[data-tt-busy]'); if (!el) return; el.innerHTML = v.err ? `<div class="notice warn">${esc(v.err)}</div>` : v.busy ? `<div class="tt-prog"><i style="width:${Math.max(4, Math.round(v.done * 100 / Math.max(1, v.all)))}%"></i></div><small>${esc(v.wait || `${fmt(v.done)} of ${fmt(v.all)} checked`)}</small>` : ''; }
  function paintTabs() {
    const el = v.root && v.root.querySelector('[data-tt-tabs]'); if (!el) return; const cars = new Set(allRows().filter((r) => r.vrn).map((r) => r.vrn)).size, n = { all: v.rows.length + v.range.length, move: '', range: v.range.length, car: cars, np: v.np ? v.np.n : '' };
    el.innerHTML = v.all || v.story || v.np ? Object.entries(TAB).filter(([k]) => k !== 'np' || canNpci()).map(([k, [l, c, b]]) => `<button type="button" data-tt-view="${k}" aria-pressed="${v.view === k}" style="--c:${c};--b:${b}">${l}${n[k] ? ` <span>${fmt(n[k])}</span>` : ''}</button>`).join('') : '';
  }
  function viewAll() {
    const A = allRows(), cnt = {}; A.forEach((r) => { cnt[r.state] = (cnt[r.state] || 0) + 1; }); if (!A.length) return v.busy ? U.spinner('Looking up the tags…') : none('Nothing yet.');
    const L = vis(), by = new Map(); A.forEach((r) => { if (!r.who || r.state === 'off') return; const k = `${r.ch}|${r.who}`, o = by.get(k) || { r, n: 0, iss: 0, ag: 0, bad: 0 }; o.n++; o[r.state] = (o[r.state] || 0) + 1; by.set(k, o); }); const G = [...by.entries()].sort((a, b) => b[1].n - a[1].n);
    const hasN = canNpci() || A.some((r) => r.npci);
    return `<div class="tt-chips">${[['all', 'All', '#0b1f4d', '#e3ecfb', A.length], ...Object.entries(ST).map(([k, s]) => [k, s[0], s[1], s[2], cnt[k] || 0])].map(([k, l, c, b, n]) => `<button type="button" data-tt-f="${k}" aria-pressed="${v.f === k}" style="--c:${c};--b:${b}"><span>${l}</span><b>${fmt(n)}</b></button>`).join('')}</div>
      <div class="tt-bar"><input class="input" data-tt-find placeholder="Find an agent, TL, vehicle, class…" value="${esc(v.find)}" aria-label="Find in the results">${v.who ? `<button type="button" class="btn small" data-tt-who="">${esc(v.who.split('|')[1])} ✕</button>` : ''}<span class="tt-sp"></span><button type="button" class="btn small" data-tt-copy>Copy barcodes</button>${FF.auth.can('export') ? '<button type="button" class="btn small" data-tt-x="rows">⬇ Excel, results</button><button type="button" class="btn small" data-tt-x="steps">⬇ Excel, every step</button>' : ''}</div>
      ${G.length > 1 ? `<details class="tt-by"><summary>By agent (${fmt(G.length)})</summary><div class="tt-agents">${G.slice(0, 60).map(([k, o]) => `<button type="button" data-tt-who="${esc(k)}" aria-pressed="${v.who === k}"><b>${esc(o.r.who)}</b><small>${esc([o.r.ch, o.r.tl].filter(Boolean).join(', '))}</small><span>${fmt(o.n)} tags${o.iss ? ` · ${fmt(o.iss)} issued` : ''}${o.ag ? ` · ${fmt(o.ag)} in stock` : ''}</span></button>`).join('')}</div></details>` : ''}
      <p class="dim small">Showing ${fmt(Math.min(v.limit, L.length))} of ${fmt(L.length)}. Tap a number to see its full movement.</p>
      <div class="table-wrap"><table class="tbl tt-tbl" style="--h:#dcebfc"><thead><tr><th>Number</th><th>Where is it now</th><th>With / issued by</th><th>Vehicle</th><th>Class</th><th>Last movement</th>${hasN ? '<th>NPCI now</th>' : ''}</tr></thead><tbody>
      ${L.slice(0, v.limit).map((r) => `<tr><td>${r.state === 'bad' && !r.barcode && !r.tagId ? `<b>${esc(r.q)}</b>` : `<button type="button" class="tt-link" data-tt-open="${esc(r.barcode || r.tagId || r.q)}">${esc(r.kind === 'vrn' && r.nth ? nice(r.barcode) || r.tagId : label(r))}</button>`}<small>${r.kind === 'vrn' ? `Vehicle${r.of > 1 ? `, tag ${r.nth + 1} of ${r.of}` : ''}${r.barcode && !r.nth ? ` · ${esc(nice(r.barcode))}` : ''}` : r.kind === 'tag' ? (r.barcode ? esc(nice(r.barcode)) : 'Tag ID') : r.tagId ? esc(r.tagId) : 'Barcode'}</small></td><td>${pill(r)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</td><td>${esc(r.who || '—')}<small>${esc([r.ch, r.whoId, r.tl ? `TL ${r.tl}` : ''].filter(Boolean).join(' · '))}</small></td><td>${r.vrn ? `<button type="button" class="tt-link" data-tt-car="${esc(r.vrn)}">${esc(r.vrn)}</button>` : '—'}</td><td>${esc(r.cls || '—')}</td><td>${esc(r.last || '—')}<small>${esc(day(r.date2 || r.date))}${r.time && !r.date2 ? ` · ${esc(U.clock12(r.time))}` : ''}${r.date2 && r.date ? ` · issued ${esc(day(r.date))}${r.time ? ` ${esc(U.clock12(r.time))}` : ''}` : ''}${r.disp && r.disp[0] ? `${r.date ? ' · ' : ''}sent ${esc(day(r.disp[0].d))} to ${esc(r.disp[0].who || r.disp[0].id)}` : ''}</small></td>${hasN ? `<td>${npCell(r)}</td>` : ''}</tr>`).join('') || `<tr><td colspan="7">${none('Nothing matches.')}</td></tr>`}
      </tbody></table></div>${more(L.length)}`;
  }
  async function openStory(q) {
    v.pick = q; v.story = null; v.view = 'move'; paintTabs(); paintView(); const my = ++openStory.n;
    for (let n = 0; n < 4; n++) {
      let s; try { s = await api(`/api/tag-story?q=${encodeURIComponent(q)}`); } catch (e) { s = { ok: false, message: String(e.message || e) }; }
      if (my !== openStory.n) return; v.story = s; if (v.view === 'move') paintView(); paintTabs();
      if (!s.ok || !s.sources || !Object.values(s.sources).includes('slow')) break; await wait(6000); if (my !== openStory.n) return;   // a slow source: the server goes on, ask once more
    }
    const s = v.story; if (v.npci && canNpci() && s && s.ok && s.tagId) try { const r = await api('/api/npci/check', 'POST', { items: [s.tagId] }); if (my === openStory.n) { s.npciNow = npciText(r.rows && r.rows[0]) || (npBusy((r.rows || [])[0] || {}) ? 'No answer' : 'Not in NPCI'); if (v.view === 'move') paintView(); } } catch { /* the rest is shown */ }
  }
  openStory.n = 0;
  /** 🗄️ v3.125.1113 — rows of this tag in the Mac's 1-year archive (FF EIR / GV Master), for tags older than the sheets' ~95 days */
  function archHtml(s) {
    const L = (s && s.archive) || []; if (!L.length) return '';
    const mon = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleString('en-IN', { month: 'short', year: 'numeric' });
    const pick = (h, re) => { const i = h.cols.findIndex((c) => re.test(c)); return i >= 0 ? h.row[i] : ''; };
    return `<h3 class="tt-arch-h"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/></svg>In the 1-year archive on this Mac <small>${L.length} row${L.length > 1 ? 's' : ''}</small></h3>
      <div class="tt-arch">${L.map((h) => { const facts = [['Date', pick(h, /date|issu.*on|txn/i)], ['Tag ID', pick(h, /tag.?id|^tag$/i)], ['Vehicle', pick(h, /vrn|vehicle|reg/i)], ['Class', pick(h, /class|cch|vc/i)], ['Agent', pick(h, /agent.*name|^name$/i)], ['TL', pick(h, /tl.*name|team/i)]].filter(([, x]) => x);
        return `<details class="tt-arch-i"><summary><span class="tt-pill" style="--c:#1e3a8a;--b:#dbeafe">${h.src === 'gv' ? 'GV Master' : 'FF EIR'} · ${esc(mon(h.ym))}</span>${facts.map(([k, x]) => `<span><small>${k}</small> ${esc(x)}</span>`).join('')}</summary><div class="table-wrap"><table class="tbl tt-tbl"><tbody>${h.cols.map((c, i) => (h.row[i] ? `<tr><td>${esc(c)}</td><td>${esc(h.row[i])}</td></tr>` : '')).join('')}</tbody></table></div></details>`; }).join('')}</div>`;
  }
  function viewMove() {
    const s = v.story; if (!v.pick) return none('Tap a number in “All results” to see its full movement.'); if (!s) return U.spinner('Putting the movement together…'); if (!s.ok) return (s.archive || []).length ? archHtml(s) : none(esc(s.message || 'The movement could not be loaded.'));
    const E = s.events || [], rail = E.length > 12 ? [...E.slice(0, 5), ...E.slice(-7)] : E, tone = { good: 'iss', warn: 'iss', info: 'ag', none: 'nf' }[s.now && s.now.tone] || 'nf', S = ST[/office/i.test((s.now || {}).text) ? 'off' : tone], h = s.holder;
    const short = { stock: 'Came into stock', dispatch: 'Parcel sent', agent: 'Given to the agent', moved: 'Moved', issued: 'Issued', complaint: 'Complaint', request: 'Asked for', courier: 'Sent by courier', delivered: 'Delivered' };
    const facts = [['Barcode', nice(s.barcode)], ['Tag ID', s.tagId], ['Class', s.cls], ['Agent and TL', h ? [h.who, h.id, h.tl ? `TL ${h.tl}` : '', h.ch].filter(Boolean).join(', ') : ''], ['Vehicle', s.vrn || 'Not issued yet'], ...(s.toll ? [['Toll', `${fmt(s.toll.txns)} trips, ₹${fmt(s.toll.amount)}`]] : []), ...(s.npciNow ? [['NPCI now', s.npciNow]] : [])].filter((x) => x[1]);
    return `<div class="tt-top"><div><h2>${esc(s.barcode ? nice(s.barcode) : s.vrn || s.tagId || v.pick)}</h2><p><span class="tt-pill" style="--c:${S[1]};--b:${S[2]}">${esc((s.now || {}).text || '')}</span></p></div><div class="tt-acts"><button type="button" class="btn small" data-tt-text>Copy as text</button>${canNpci() && (s.vrn || s.tagId) ? `<button type="button" class="btn small" data-tt-np="${esc(s.vrn || s.tagId)}">NPCI status</button>` : ''}${s.barcode ? `<button type="button" class="btn small" data-tt-near="${esc(s.barcode)}">50 tags around it</button>` : ''}</div></div>
      ${journeyHtml(s)}
      ${rail.length ? `<ol class="tt-rail">${rail.map((e, i) => { const K = KIND[e.kind] || KIND.stock, n = rail[i + 1], g = n && e.date && n.date ? gap(e.date, n.date) : null; return `<li><div style="--c:${K[1]};--b:${K[2]}"><span>${svg(e.kind === 'toll' && /latest/i.test(e.title) ? 'car' : K[0], K[1])}</span><b>${esc(e.kind === 'toll' ? e.title : short[e.kind] || e.title)}</b><small>${esc(day(e.date) || 'Date not known')}${e.time ? ` · ${esc(U.clock12(e.time))}` : ''}</small><small>${esc((e.kind === 'toll' ? (e.detail || '').split(' · ')[0] : e.to || e.detail) || '')}</small></div><em>${n ? (g === null ? 'then' : g ? `then ${fmt(g)} day${g === 1 ? '' : 's'}` : 'same day') : e.date ? (g0(e.date) ? `${fmt(g0(e.date))} days ago` : 'today') : ''}</em></li>`; }).join('')}</ol>` : none('No dated step was found for this tag.')}
      <div class="tt-facts">${facts.map(([k, x]) => `<div><small>${k}</small><b>${esc(x)}</b></div>`).join('')}</div>
      ${(s.otherTags || []).length ? `<div class="tt-other"><b>Other tags of this vehicle:</b> ${s.otherTags.map((t) => `<button type="button" class="tt-link" data-tt-open="${esc(t)}">${esc(t)}</button>`).join(' ')}</div>` : ''}
      ${E.length ? `<h3>Every step</h3><div class="table-wrap"><table class="tbl tt-tbl" style="--h:#d3f3ea"><thead><tr><th>Date</th><th>What happened</th><th>From</th><th>To</th><th>Details</th></tr></thead><tbody>${E.slice().reverse().map((e) => `<tr><td><b>${esc(day(e.date) || 'Not known')}</b>${e.time ? `<small>${esc(U.clock12(e.time))}</small>` : ''}</td><td style="color:${(KIND[e.kind] || KIND.stock)[1]};font-weight:700">${esc(short[e.kind] || e.title)}</td><td>${esc(e.from || '—')}</td><td>${esc(e.to || '—')}</td><td>${esc(e.kind === 'complaint' ? `${e.title} ${e.detail}` : e.detail || '')}<small>${esc([e.src, e.ch].filter(Boolean).join(' · '))}</small></td></tr>`).join('')}</tbody></table></div>` : ''}
      ${Object.values(s.sources || {}).includes('slow') ? '<p class="dim small">One source is still answering; the page fills in by itself.</p>' : ''}
      ${archHtml(s)}`;
  }
  /** 🧭 v3.125.1094 — the whole trip in one line: where it came from, each step with its day and the days in between, where it is now */
  function journeyHtml(s) {
    const E = (s.events || []).filter((e) => e && e.kind !== 'toll' || /first/i.test((e && e.title) || '')), out = [];
    const name = (e) => {
      if (e.kind === 'stock') return ['From IDFC FIRST Bank', 'into office stock'];
      if (e.kind === 'request') return [e.title.replace('Asked for in tag request', 'Request'), e.from && e.from !== 'Agent' ? `by ${e.from}` : ''];
      if (e.kind === 'dispatch') return ['Dispatched', e.title.replace(/^Dispatched to\s*/, 'to ')];
      if (e.kind === 'courier') return [e.title.replace('Parcel sent by ', '').replace('Parcel sent', 'Courier'), e.detail || ''];
      if (e.kind === 'delivered') return ['Delivered', e.detail && /days/.test(e.detail) ? e.detail : ''];
      if (e.kind === 'agent') return ['With agent', e.title.replace(/^Mapped to\s*/, '')];
      if (e.kind === 'moved') return ['Moved', e.title.replace(/^Moved to\s*/, 'to ')];
      if (e.kind === 'issued') return ['Sold', e.title.replace(/^Issued\s*/, '').replace(/^on /, 'on ')];
      if (e.kind === 'toll') return ['First toll', ''];
      return [short(e.kind, e), e.detail || ''];
    };
    const short = (k, e) => (e && e.title) || k;
    E.forEach((e, i) => {
      const [a, b] = name(e), prev = E[i - 1], g = prev && prev.date && e.date ? gap(prev.date, e.date) : null;
      if (i) out.push(`<span class="tt-j-arrow" aria-hidden="true">${g != null && g > 0 ? `<em>${g} day${g === 1 ? '' : 's'}</em>` : ''}</span>`);
      const K = KIND[e.kind] || KIND.stock;
      out.push(`<span class="tt-j-step" style="--c:${K[1]};--b:${K[2]}"><b>${esc(a)}</b>${b ? `<small>${esc(b)}</small>` : ''}<i>${esc(day(e.date) || 'day not known')}</i></span>`);
    });
    if (!out.length) return '';
    const now = (s.now || {}).text || '';
    return `<div class="tt-journey"><div class="tt-j-head">The whole trip</div><div class="tt-j-line">${out.join('')}${now ? `<span class="tt-j-arrow" aria-hidden="true"></span><span class="tt-j-step tt-j-now"><b>Now</b><small>${esc(now)}</small></span>` : ''}</div></div>`;
  }
  const g0 = (d) => Math.max(0, gap(d, U.dateKey(new Date())));
  /** neighbours that went out in the same parcel */
  function partsOf(rows) {
    const out = []; let cur = null;
    for (const r of rows) { const p = r.disp && r.disp[0], k = p ? `p|${p.d}|${p.id || p.who}|${p.first}` : r.state === 'nf' ? 'nf' : 'none'; if (!cur || cur.k !== k) out.push(cur = { k, p, a: r.barcode || r.q, b: '', n: 0, iss: 0, ag: 0, off: 0, bad: 0, nf: 0 }); cur.b = r.barcode || r.q; cur.n++; cur[r.state]++; }
    return out;
  }
  function viewRange() {
    const R = v.range; if (!R.length) return v.busy ? U.spinner('Checking every tag of the series…') : none('Enter the first and the last barcode above and press “Track all”.');
    const cnt = {}, cls = {}; R.forEach((r) => { cnt[r.state] = (cnt[r.state] || 0) + 1; if (r.cls) cls[r.cls] = (cls[r.cls] || 0) + 1; }); const P = partsOf(R), lines = []; for (let i = 0; i < R.length; i += 50) lines.push(R.slice(i, i + 50));
    return `<div class="tt-top"><div><h2>${esc(nice(R[0].q))} to ${esc(nice(R[R.length - 1].q).slice(-7))}</h2><p class="dim">${fmt(R.length)} tags${Object.keys(cls).length ? `, ${esc(Object.entries(cls).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${fmt(n)}`).join(', '))}` : ''}. One square is one tag, each line has 50. Tap a square for its movement.</p></div>${FF.auth.can('export') ? '<div class="tt-acts"><button type="button" class="btn small" data-tt-x="range">⬇ Excel, all of them</button></div>' : ''}</div>
      <div class="tt-legend">${Object.entries(ST).filter(([k]) => cnt[k]).map(([k, s]) => `<span><i style="background:${s[3]}"></i>${s[0]} <b>${fmt(cnt[k])}</b></span>`).join('')}</div>
      <div class="tt-map" data-tt-map>${lines.map((L, y) => `<div><small>${esc(L[0].q.slice(-7))}</small><p>${L.map((r, x) => `<i data-i="${y * 50 + x}" title="${esc(nice(r.q))}: ${ST[r.state][0]}${r.who ? `, ${esc(r.who)}` : ''}" style="background:${ST[r.state][3]}"></i>`).join('')}</p></div>`).join('')}</div>
      <div class="table-wrap"><table class="tbl tt-tbl" style="--h:#ffe6cc"><thead><tr><th>Barcodes</th><th class="num">Tags</th><th>Parcel sent to</th><th>Sent on</th><th class="num">Issued</th><th class="num">With agent</th><th class="num">Office</th><th class="num">Needs a look</th><th class="num">Not found</th></tr></thead><tbody>
      ${P.slice(0, 400).map((x) => `<tr><td><b>${esc(x.a.slice(-7))} to ${esc(x.b.slice(-7))}</b></td><td class="num">${fmt(x.n)}</td><td>${x.p ? `${esc(x.p.who || x.p.id)}<small>${esc([x.p.ch, x.p.id].filter(Boolean).join(' · '))}</small>` : x.nf === x.n ? '<span class="tt-red">Not in any sheet</span>' : 'No parcel in the dispatch sheet'}</td><td>${esc(x.p ? day(x.p.d) : '')}</td>${['iss', 'ag', 'off', 'bad', 'nf'].map((k) => `<td class="num${x[k] ? '' : ' dim'}"${x[k] && (k === 'bad' || k === 'nf') ? ' style="color:#b91c1c;font-weight:700"' : ''}>${fmt(x[k])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  async function loadCars() {
    const seq = v.seq, have = new Set(allRows().filter((r) => r.kind === 'vrn').map((r) => r.q)), need = [...new Set(allRows().map((r) => r.vrn).filter((x) => x && kindOf(x) === 'vrn' && !have.has(x) && !v.cars.has(x)))].slice(0, 300); if (!need.length) return;
    need.forEach((x) => v.cars.set(x, null));
    try { for (let i = 0; i < need.length && seq === v.seq; i += 60) { const r = await api('/api/tag-track', 'POST', { items: need.slice(i, i + 60), toll: false }); if (seq !== v.seq) return; need.slice(i, i + 60).forEach((x) => v.cars.set(x, (r.rows || []).filter((y) => y.q === x && y.tagId))); if (v.view === 'car') paintView(); tolls(seq, need.slice(i, i + 60).flatMap((x) => v.cars.get(x) || [])); } } catch { need.forEach((x) => { if (!v.cars.get(x)) v.cars.delete(x); }); }
  }
  function viewCar() {
    const G = new Map(); allRows().forEach((r) => { if (!r.vrn) return; const L = G.get(r.vrn) || []; if (!r.tagId || !L.some((x) => x.tagId === r.tagId)) L.push(r); G.set(r.vrn, L); }); v.cars.forEach((L, k) => (L || []).forEach((r) => { const g = G.get(k); if (g && !g.some((x) => x.tagId === r.tagId)) g.push(r); }));
    if (!G.size) return v.busy ? U.spinner('Looking up the vehicles…') : none('No vehicle yet. Paste vehicle numbers, or barcodes that are already issued.'); const loading = [...v.cars.values()].some((x) => x === null);
    const L = [...G.entries()].map(([k, l]) => [k, l.sort((a, b) => String(b.date).localeCompare(String(a.date)))]).sort((a, b) => b[1].length - a[1].length);
    return `<div class="tt-top"><div><h2>Every tag a vehicle has had</h2><p class="dim">Present, old and replaced tags together; vehicles with more than one tag come first.${loading ? ' Older tags are still being looked up…' : ''}</p></div></div>
      ${L.slice(0, v.limit).map(([k, l]) => `<h3>${esc(k)} <small>${l.some((r) => r.tagId) ? `${l.length} tag${l.length > 1 ? 's' : ''}${l[0].cls ? `, ${esc(l[0].cls)}` : ''}` : esc(l[0].note || 'No tag found')}</small>${canNpci() ? ` <button type="button" class="tt-np" data-tt-np="${esc(k)}">Check NPCI</button>` : ''}</h3>${l.some((r) => r.tagId) ? `<div class="table-wrap"><table class="tbl tt-tbl" style="--h:#fdeeb3"><thead><tr><th>Tag</th><th>Issued on</th><th>Issued by</th><th>Type</th><th>Toll trips</th><th>NPCI now</th></tr></thead><tbody>${l.filter((r) => r.tagId).map((r, i) => `<tr><td><button type="button" class="tt-link" data-tt-open="${esc(r.barcode || r.tagId)}">${esc(r.barcode ? nice(r.barcode) : r.tagId)}</button><small>${i ? 'Earlier tag' : 'Latest tag'}</small></td><td>${esc(day(r.date) || '—')}</td><td>${esc(r.who || '—')}<small>${esc([r.ch, r.whoId, r.tl ? `TL ${r.tl}` : ''].filter(Boolean).join(' · '))}</small></td><td>${esc(r.type || '—')}<small>${esc(r.status || '')}</small></td><td>${r.toll ? `${fmt(r.toll.txns)}, ₹${fmt(r.toll.amount)}<small>last ${esc(day(r.toll.last))}</small>` : '—'}</td><td>${esc(r.npci || '—')}</td></tr>`).join('')}</tbody></table></div>` : ''}`).join('')}${more(L.length)}`;
  }
  function paintView() {
    const el = v.root && v.root.querySelector('[data-tt-out]'); if (!el) return; if (!v.all && !v.pick && !v.np) { el.hidden = true; return; } el.hidden = false; const f = document.activeElement, keep = f && f.matches && f.matches('[data-tt-find]') ? f.selectionStart : -1, by = el.querySelector('.tt-by'), was = by && by.open;
    el.innerHTML = { all: viewAll, move: viewMove, range: viewRange, car: viewCar, np: viewNp }[v.view](); if (was) { const d = el.querySelector('.tt-by'); if (d) d.open = true; } if (keep >= 0) { const i = el.querySelector('[data-tt-find]'); if (i) { i.focus(); try { i.setSelectionRange(keep, keep); } catch { /* fine */ } } }
    if (v.view === 'car' && !v.busy) loadCars();
  }
  function paintSeen() { const el = v.root.querySelector('[data-tt-seen]'); if (!el) return; let o; try { o = read(v.text); } catch (e) { el.innerHTML = `<span class="tt-red">${esc(e.message)}</span>`; return; } el.innerHTML = [['#bfdbfe', '#1e3a8a', o.bar, 'barcode'], ['#bbf0d6', '#14532d', o.vrn, 'vehicle'], ['#fde3a7', '#713f12', o.tag, 'tag ID']].filter((x) => x[2]).map(([b, c, n, l]) => `<span style="background:${b};color:${c}"><b>${fmt(n)}</b> ${l}${n > 1 ? 's' : ''}</span>`).join('') + (o.bad.length ? `<span style="background:#fecaca;color:#7f1d1d" title="${esc(o.bad.slice(0, 20).join(', '))}"><b>${fmt(o.bad.length)}</b> not readable</span>` : ''); }
  function paintBetween() { const el = v.root.querySelector('[data-tt-between]'); if (!el) return; const a = up(v.first), b = up(v.last); let t = 'Every tag from the first to the last is checked'; if (kindOf(a) === 'bar' && kindOf(b) === 'bar') { const n = BigInt(b) - BigInt(a), k = (n < 0n ? -n : n) + 1n; t = `<b>${k.toLocaleString('en-IN')} tag${k === 1n ? '' : 's'}</b> in this series${k > BigInt(MAX) ? `, at most ${fmt(MAX)} at once` : ''}`; } el.innerHTML = t; }
  function paintClear() { if (!v.root) return; const has = { text: !!v.text.trim(), ends: !!(v.first.trim() || v.last.trim()) }; has.all = has.text || has.ends || !!v.all || !!v.pick || !!v.np || !!v.err; v.root.querySelectorAll('[data-tt-clear]').forEach((b) => { b.hidden = !has[b.dataset.ttClear]; }); }
  /** 'text' or 'ends': that box and its results; 'all': everything, also a search that is still running. */
  function clear(what) {
    if (what !== 'ends') { v.text = ''; v.rows = []; } if (what !== 'text') { v.first = v.last = ''; v.range = []; }
    const left = v.rows.length + v.range.length;
    if (what === 'all' || v.busy || !left) { v.seq++; Object.assign(v, { rows: [], range: [], busy: 0, done: 0, all: 0, wait: '', view: 'all' }); if (what === 'all') closeTool(); } else { v.all = left; if (v.view === 'range' && !v.range.length) v.view = 'all'; }
    Object.assign(v, { np: null, cars: new Map(), pick: '', story: null, err: '', f: 'all', who: '', find: '', limit: 100 }); if (v.view === 'move' || v.view === 'np') v.view = 'all';
    try { history.replaceState(null, '', '#/tagTracker'); } catch { /* the address keeps the number */ } v.key = '{}';   // a redraw must not search it again
    const $ = (q) => v.root.querySelector(q); $('[data-tt-text0]').value = v.text; $('[data-tt-end="first"]').value = v.first; $('[data-tt-end="last"]').value = v.last;
    paintSeen(); paintBetween(); paint(); $(what === 'ends' ? '[data-tt-end="first"]' : '[data-tt-text0]').focus({ preventScroll: true });
  }
  function paint() { paintClear(); paintBusy(); paintTabs(); paintView(); const b = v.root && v.root.querySelector('[data-tt-go]'); if (b) { b.disabled = !!v.busy; b.textContent = v.busy ? 'Tracking…' : 'Track all'; } if (v.root) v.root.querySelectorAll('[data-tt-tool]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.ttTool === v.tool))); }

  // ---------------------------------------------------------------- tools
  function closeTool() { v.tool = ''; if (FF.tagTools) FF.tagTools.unmount(); const el = v.root && v.root.querySelector('[data-tt-toolbox]'); if (el) { el.hidden = true; el.innerHTML = ''; } }
  async function openTool(k) {
    if (v.tool === k) { closeTool(); paint(); return; } closeTool(); v.tool = k; paint(); const T = TOOLS.find((x) => x[0] === k), el = v.root.querySelector('[data-tt-toolbox]'); el.hidden = false;
    el.innerHTML = `<div class="tt-top"><h2>${T[1]} ${T[2]}</h2><div class="tt-acts">${k === 'scan' || k === 'photo' ? '<button type="button" class="btn small primary" data-tt-take>Track these tags</button>' : ''}<button type="button" class="btn small" data-tt-toolx>Close</button></div></div><div data-tt-host>${U.spinner('Opening…')}</div>`;
    const host = el.querySelector('[data-tt-host]'); try { await FF.lazy.inject(k === 'audit' ? 'tagAudit' : 'tagTools'); if (v.tool !== k || !host.isConnected) return; if (k === 'audit') { host.innerHTML = ''; FF.tagAudit.mount(host); } else FF.tagTools.mount(host, k); } catch (e) { host.innerHTML = U.errorBox(e); }
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  const b64 = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => no(new Error('The file could not be read')); r.readAsDataURL(f); });
  async function upload(f) {
    try { if (f.size > 4.2 * 1048576) throw new Error('The file is larger than 4 MB.'); const r = await api('/api/tag-track/file', 'POST', { name: f.name, data: await b64(f) }); if (!r.items.length) throw new Error('No barcode, tag ID or vehicle number was found in this file.'); v.text = r.items.join('\n'); v.root.querySelector('[data-tt-text0]').value = v.text; paintSeen(); U.toast(`${fmt(r.items.length)} numbers read from ${f.name}${r.more ? ` (the first ${fmt(MAX)})` : ''}`, 'success'); run(); } catch (e) { U.toast(String(e.message || e), 'error'); }
  }
  const HEAD = ['Number', 'Where is it now', 'Barcode', 'Tag ID', 'Class', 'Vehicle', 'With / issued by', 'ID', 'TL', 'Channel', 'Last movement', 'Date', 'Issue time', 'Parcel sent on', 'Parcel sent to', 'Toll trips', 'Toll amount', 'Latest toll', 'NPCI now', 'Note'];
  const line = (r) => [label(r), ST[r.state][0], nice(r.barcode), r.tagId, r.cls, r.vrn, r.who, r.whoId, r.tl, r.ch, r.last, r.date, U.clock12(r.time), r.disp && r.disp[0] ? r.disp[0].d : '', r.disp && r.disp[0] ? r.disp[0].who : '', r.toll ? r.toll.txns : '', r.toll ? r.toll.amount : '', r.toll ? r.toll.last : '', r.npci || '', r.note];
  function steps(r) { const o = [], put = (d, w, f, t, x) => o.push([label(r), nice(r.barcode), r.tagId, d || '', w, f, t, x || '']); if (r.inAt) put(r.inAt, 'Came into stock', 'IDFC FIRST Bank', 'Office stock'); (r.disp || []).slice().reverse().forEach((d) => put(d.d, 'Parcel sent', 'Office stock', `${d.who} ${d.id ? `(${d.id})` : ''}`.trim(), `${d.qty} tags, ${d.ch}`)); if (r.held) put(r.held.at, 'Given to the agent', 'Office stock', `${r.held.who} (${r.held.id})`, r.held.ch); if (r.vrn && r.date && (r.state === 'iss' || /Issued/.test(r.last))) put([r.date, U.clock12(r.time)].filter(Boolean).join(' '), 'Issued', r.who, r.vrn, [r.type, r.status].filter(Boolean).join(', ')); if (r.toll) { put(r.toll.first, 'First toll', r.vrn, ''); if (r.toll.last !== r.toll.first) put(r.toll.last, 'Latest toll', r.vrn, '', `${r.toll.txns} trips, ₹${r.toll.amount}`); } if (!o.length) put('', ST[r.state][0], '', '', r.note); return o; }
  async function excel(kind) { if (!FF.xlsx) await FF.lazy.inject('xlsx'); if (kind === 'np') return FF.xlsx.download(`npci-status-${U.stamp()}.xlsx`, [{ name: 'NPCI status', header: NPH, rows: npLines().map((x) => [nice(x.q), x.st, x.stage || '', x.tdx || '', x.nx || '', x.vrn || '', x.tag || '', bankOf(x.bank), x.bank || '', x.cls || '', x.com || '', x.on || '', x.off || '']) }]); const L = kind === 'range' ? v.range : vis(); if (kind === 'steps') return FF.xlsx.download(`tag-movement-${U.stamp()}.xlsx`, [{ name: 'Every step', header: ['Number', 'Barcode', 'Tag ID', 'Date', 'What happened', 'From', 'To', 'Details'], rows: L.flatMap(steps) }]); const by = new Map(); L.forEach((r) => { const k = `${r.ch}|${r.who || 'Not known'}`, o = by.get(k) || [r.who || 'Not known', r.ch, r.tl, 0, 0, 0, 0, 0, 0]; o[3]++; o[4 + ['iss', 'ag', 'off', 'bad', 'nf'].indexOf(r.state)]++; by.set(k, o); });
    return FF.xlsx.download(`tag-tracker-${U.stamp()}.xlsx`, [{ name: 'Tags', header: HEAD, rows: L.map(line) }, { name: 'By agent', header: ['Agent', 'Channel', 'TL', 'Tags', ...Object.values(ST).map((s) => s[0])], rows: [...by.values()].sort((a, b) => b[3] - a[3]) }, ...(kind === 'range' ? [{ name: 'Parcels', header: ['First', 'Last', 'Tags', 'Sent to', 'ID', 'Sent on', ...Object.values(ST).map((s) => s[0])], rows: partsOf(v.range).map((x) => [nice(x.a), nice(x.b), x.n, x.p ? x.p.who : '', x.p ? x.p.id : '', x.p ? x.p.d : '', x.iss, x.ag, x.off, x.bad, x.nf]) }] : [])]); }
  async function copy(t, what) { const ok = U.copyText ? await U.copyText(t) : false; U.toast(ok ? `${what} copied` : 'Copying did not work in this browser', ok ? 'success' : 'error'); }

  /** While the person types: the numbers already complete are asked quietly, so pressing Track (or Enter) shows them at once. */
  let preBusy = 0;
  async function prefetch() {
    if (preBusy || v.busy) return; let o; try { o = read(v.text); } catch { return; }
    const want = o.items.filter((w) => !memoGet(w)).slice(0, 25); if (!want.length || o.items.length > 25) return;
    preBusy = 1; try { const r = await api('/api/tag-track', 'POST', { items: want, toll: false }); if (r && Array.isArray(r.rows) && !(r.pending && !Array.isArray(r.pending))) memoPut(r.rows); } catch { /* the real search asks again */ } finally { preBusy = 0; }
  }
  function wire(root) {
    root.addEventListener('click', (e) => {
      const sq = e.target.closest('[data-tt-map] i'); if (sq) { const r = v.range[+sq.dataset.i]; if (r) openStory(r.barcode || r.q); return; }
      const t = e.target.closest('button'); if (!t || !root.contains(t)) return; const D = t.dataset;
      if ('ttGo' in D) run(); else if (D.ttClear) clear(D.ttClear); else if ('ttNp' in D) npOpen(D.ttNp ? [D.ttNp] : null); else if ('ttNpagain' in D && v.np) npOpen([...v.np.rows.map((x) => x.q), ...v.np.lost]); else if (D.ttTool) openTool(D.ttTool); else if ('ttToolx' in D) { closeTool(); paint(); }
      else if ('ttTake' in D) { const L = FF.tagTools.codes(); if (!L.length) { U.toast('Nothing is in the list yet', 'error'); return; } v.text = L.join('\n'); v.first = v.last = ''; root.querySelector('[data-tt-text0]').value = v.text; root.querySelectorAll('[data-tt-end]').forEach((x) => { x.value = ''; }); paintSeen(); paintBetween(); run(); }
      else if (D.ttView) { v.view = D.ttView; v.limit = 100; paintTabs(); paintView(); } else if (D.ttF) { v.f = D.ttF; v.limit = 100; paintView(); } else if ('ttWho' in D) { v.who = v.who === D.ttWho ? '' : D.ttWho; v.limit = 100; paintView(); } else if ('ttMore' in D) { v.limit += 300; paintView(); }
      else if (D.ttOpen) { openStory(D.ttOpen); root.querySelector('[data-tt-tabs]').scrollIntoView({ block: 'start', behavior: 'smooth' }); } else if (D.ttCar) openStory(D.ttCar);
      else if ('ttCopy' in D) copy(vis().map((r) => nice(r.barcode) || r.tagId || r.q).join('\n'), 'Barcodes'); else if (D.ttX) excel(D.ttX).catch((x) => U.toast(String(x.message || x), 'error'));
      else if (D.ttNear) { const n = BigInt(D.ttNear), f = (x) => x.toString().padStart(16, '0'); v.first = nice(f(n - 25n)); v.last = nice(f(n + 24n)); v.text = ''; root.querySelector('[data-tt-text0]').value = ''; root.querySelector('[data-tt-end="first"]').value = v.first; root.querySelector('[data-tt-end="last"]').value = v.last; paintSeen(); paintBetween(); run(); }
      else if ('ttText' in D && v.story) { const s = v.story; copy([`${nice(s.barcode) || s.tagId || s.vrn}${s.cls ? ` (${s.cls})` : ''}`, (s.now || {}).text, s.vrn ? `Vehicle: ${s.vrn}` : '', '', ...(s.events || []).map((x) => `${day(x.date) || 'Date not known'}: ${x.title}${x.detail ? ` (${x.detail})` : ''}`)].filter((x, i) => x || i === 3).join('\n'), 'Movement'); }
    });
    let q, pre; root.addEventListener('input', (e) => { const t = e.target; if (t.matches('[data-tt-text0]')) { v.text = t.value; paintClear(); clearTimeout(q); q = setTimeout(paintSeen, 200); clearTimeout(pre); pre = setTimeout(prefetch, 350); } else if (t.dataset.ttEnd) { v[t.dataset.ttEnd] = t.value; paintClear(); paintBetween(); } else if (t.matches('[data-tt-find]')) { v.find = t.value; clearTimeout(q); q = setTimeout(() => { v.limit = 100; paintView(); }, 200); } });
    root.addEventListener('change', (e) => { const t = e.target; if (t.dataset.ttOpt) v[t.dataset.ttOpt] = t.checked; if ('ttFile' in t.dataset && t.files[0]) { upload(t.files[0]); t.value = ''; } });
    root.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.isComposing) return; const box = e.target.matches('[data-tt-text0]'); if (e.target.dataset.ttEnd || (box && (e.ctrlKey || e.metaKey || (!e.shiftKey && !/\n/.test(e.target.value.trim()))))) { e.preventDefault(); if (!v.busy) run(); } });
  }
  function render(root, p) {
    p = p || {}; try { ['ff_bcc_scan', 'ff_bcc_vm', 'ffBtsAuditV1'].forEach((k) => { if (!localStorage.getItem('ff_tt_clean')) localStorage.removeItem(k); }); localStorage.setItem('ff_tt_clean', '1'); } catch { /* private mode */ }   // what the old pages had kept in this browser
    if (!/tagTracker/.test(location.hash)) try { history.replaceState(null, '', location.hash.replace(/^#\/?\w+/, '#/tagTracker')); } catch { /* old link stays */ }
    const key = JSON.stringify(p), again0 = v.key === key && (v.all || v.pick || v.tool || v.np), was = again0 ? v.tool : ''; v.key = key;   // drawn again in the background: nothing starts anew
    const box = document.createElement('div'); box.className = 'tt'; root.innerHTML = ''; root.appendChild(box); v.root = box; const ask0 = p.q || p.list || '', way = [['bank', '#1e3a8a', '#dbeafe'], ['box', '#9a3412', '#ffedd5'], ['truck', '#92400e', '#fef3c7'], ['man', '#075985', '#e0f2fe'], ['tag', '#166534', '#dcfce7'], ['toll', '#115e59', '#ccfbf1']];
    if (again0) { /* what was typed stays */ } else if (ask0) { v.text = String(ask0); v.first = v.last = ''; } if (!again0 && p.first && p.last) { v.first = p.first; v.last = p.last; if (!ask0) v.text = ''; }
    const tools = TOOLS.filter(([k]) => k !== 'dup' || FF.auth.can('sheet:StockDataa') || FF.auth.can('sheet:Tag Assignment'));
    box.innerHTML = `<header class="tt-head"><div><h1>Tag Tracker</h1><p>Barcode, tag ID, vehicle number or chassis number. One or thousands, from the bank to the last toll.</p></div><ol aria-label="The way of a tag: bank, office, parcel, agent, vehicle, toll">${way.map(([n, c, b]) => `<li style="background:${b}">${svg(n, c)}</li>`).join('')}</ol></header>
      <section class="card tt-card"><div class="tt-in"><div class="tt-a"><div class="tt-lab"><label for="tt-many">Paste anything: barcodes, tag IDs, vehicle numbers, mixed is fine</label><button type="button" class="tt-x" data-tt-clear="text" aria-label="Clear this box" hidden>✕ Clear</button></div><textarea id="tt-many" class="input" rows="5" data-tt-text0 spellcheck="false" placeholder="608116-040-0870512&#10;RJ14AB1234&#10;34161FA820328EE850000001">${esc(v.text)}</textarea><div class="tt-seen" data-tt-seen aria-live="polite"></div></div>
        <div class="tt-b"><div class="tt-lab"><label for="tt-first">First barcode</label><button type="button" class="tt-x" data-tt-clear="ends" aria-label="Clear first and last barcode" hidden>✕ Clear</button></div><input id="tt-first" class="input" data-tt-end="first" value="${esc(v.first)}" placeholder="608116-040-0870501" autocomplete="off" inputmode="numeric"><label for="tt-last">Last barcode</label><input id="tt-last" class="input" data-tt-end="last" value="${esc(v.last)}" placeholder="608116-040-0871000" autocomplete="off" inputmode="numeric"><p data-tt-between></p></div></div>
        <div class="tt-go"><button type="button" class="btn primary" data-tt-go>Track all</button><button type="button" class="btn tt-clr" data-tt-clear="all" hidden>✕ Clear all</button>${canNpci() ? '<button type="button" class="btn tt-npb" data-tt-np="">🛰️ NPCI status</button>' : ''}<label class="btn tt-up">Upload Excel or CSV<input type="file" accept=".xlsx,.xlsm,.xls,.csv,.tsv,.txt" data-tt-file></label>${tools.map(([k, i, l]) => `<button type="button" class="btn tt-tool" data-tt-tool="${k}" aria-pressed="false">${i} ${l}</button>`).join('')}</div>
        <div class="tt-opts">${canNpci() ? `<label><input type="checkbox" data-tt-opt="npci"${v.npci ? ' checked' : ''}> Ask NPCI too</label>` : ''}<label><input type="checkbox" data-tt-opt="toll"${v.toll ? ' checked' : ''}> Show toll trips</label></div></section>
      <section class="card tt-card" data-tt-toolbox hidden></section><div class="tt-busy" data-tt-busy aria-live="polite"></div><nav class="tt-tabs" data-tt-tabs aria-label="Results"></nav><section class="card tt-card" data-tt-out hidden></section>`;
    wire(box); paintSeen(); paintBetween(); v.tool = '';
    if (!again0 && (ask0 || (p.first && p.last))) run(); else paint(); const tool = again0 ? was : p.tool || p.tab; if (TOOLS.some((x) => x[0] === tool)) openTool(tool);
  }
  try { window.addEventListener('hashchange', () => { if (!/tagTracker/.test(location.hash)) v.tool = ''; }); } catch { /* tests */ }
  FF.pages.tagTracker = { title: 'Tag Tracker', render };
  FF.tagTracker = { read, spread, partsOf, steps, _v: v };
})(window.FF);
