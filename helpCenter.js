/* ❔ Help Center + What's New (v3.125.1099)
   - Help Center page (#/help): a short guide for every page the person can open, with search, and the release notes.
   - What's New card: after a new version, once per person and device, the notes since the version they last saw.
   Server: /api/whats-new?since=<version>&n=<count> (reads the WHATS-NEW-v*.md files). */
window.FF = window.FF || {}; FF.pages = FF.pages || {};
(function (FF) {
  'use strict';
  const U = FF.util, esc = U.esc;
  const IC = {
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6"/><path d="M12 17h.01"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M8 7h7"/>',
    spark: '<path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
    arrow: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
    chev: '<path d="M9 6l6 6-6 6"/>'
  };
  const svg = (n, s) => `<svg width="${s || 16}" height="${s || 16}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[n]}</svg>`;

  // ---- the guides: what the page is for, how to use it, one tip. Keyed by page id; only pages the person can open are shown ----
  const G = {
    home: ['Today at a glance for First Forward and GV.', ['Open Home after login: the cards show today, this month and the change from last month.', 'Tap a card or a chart to open the page with the full detail.', 'The robot button (bottom right) answers questions in plain words.'], 'The data line in the sidebar shows when the sheets were last read.'],
    aiAnalyst: ['A full business review of GV and FF: what is growing, who is down and what to do next.', ['Pick the channel and month at the top.', 'Read the summary cards first, then open the tabs (for example New agents).', 'Tap an agent or TL name to open the full profile.'], 'The New agents tab shows when the first parcel was dispatched, delivered and when the first tag was sold.'],
    addressBook: ['Address, mobile, PIN and TL of every agent.', ['Search by name, ID, mobile or PIN; several at once with commas.', 'Use the FF / GV filter to narrow the list.', 'Edit or add an address; a file upload adds many at once.'], 'Dispatch and courier pages use these addresses, so keep them correct.'],
    agentFinder: ['Find agents by PIN, area, city, district, state, TL or name.', ['Type a PIN (full or first digits), a place or a name and press Enter.', 'With a full PIN, choose the distance (5 to 100 km) to see agents around it, nearest first.', 'Use the chips to narrow by state, district or TL, and sort by nearest or most sold.'], 'Download the list as CSV with the button above the table.'],
    tagIssued: ['Date-wise tag issuance for GV and FF, VC4 against commercial classes.', ['Choose the dates at the top.', 'Switch between FF and GV or see both.', 'Open a day to see the agents behind it.'], 'Use Excel export for a copy you can share.'],
    targets: ['Targets for a shortlist of agents and how far each one has got.', ['Pick the month and add agents to the shortlist.', 'Set the target for each agent.', 'Watch progress; export to Excel when needed.'], 'Progress updates by itself as new issuance comes in.'],
    tagRequest: ['Tag requests from agents: check, approve, dispatch and follow the courier.', ['New requests come to the admin table; open one to see stock, pace and the suggested quantity.', 'Select requests and Approve; a warning shows if the agent still has unsold stock.', 'After dispatch, the courier bar shows parcels on the way, delivered and returned.'], 'The Courier report shows which courier is faster for each PIN area.'],
    masterSearch: ['One search box for every agent and TL, GV and FF, straight to the full profile.', ['Type a name, ID, mobile or barcode.', 'Several at once: separate with commas (up to 40) for one table.', 'The profile shows stock, this month, expected month-end and the dispatch suggestion.'], 'Admins: Notes & decisions on a profile saves a Hold, Increment, Rate change or other note, straight into the AGENT_NOTES sheet tab.'],
    complaints: ['Bank POS complaints from Gmail in one table: case, VRN, tag, agent, TL and status.', ['Choose the dates at the top.', 'Filter by status: Pending, Solved by you or Bank.', 'Open a case to see the full detail.'], 'Pending cases at the top need action first.'],
    tagInHand: ['Tag In Hand from the bank mail, month-wise, by agent and TL.', ['Pick the month.', 'Filter FF / GV or a TL.', 'Add a remark, or send the bulk mail to TLs.'], 'Remarks stay with the row for the next month too.'],
    calls: ['The ten people to phone today and why.', ['Open the list in the morning.', 'Call, then write what they said.', 'The result is kept so the next list knows what happened.'], 'People with stock and no sales come first.'],
    newIds: ['Agent IDs that are in EIR but not yet in the agent master sheet.', ['Check the list for new names.', 'See month-wise issuance and the assistant.', 'Add them to the agent master sheet.'], 'A new ID with sales but no TL needs attention first.'],
    tagTracker: ['Where a tag is now, and its whole trip from office stock to sale.', ['Enter a barcode, tag ID, vehicle number or chassis number; one or thousands.', 'Open Full movement to see every step in one line.', 'Export the result to Excel.'], 'The whole trip line shows the request, courier, delivery and sale with the days between.'],
    dashboard: ['KPIs and charts for FF and GV together.', ['Choose the dates with the filters at the top.', 'Tap a chart to drill into it.', 'Export with the buttons above the tables.'], 'Use the same filters on Trend to compare.'],
    trend: ['Daily and monthly issuance, last month against this month.', ['Switch between daily and monthly.', 'Pick FF, GV or both.', 'Hover or tap a point to see the numbers.'], 'A drop shows early here before the month ends.'],
    performance: ['Agent and TL performance for FF and GV.', ['Pick the month.', 'Sort by issuance, growth or stock.', 'Open a name for the full profile.'], 'Quiet agents with stock are worth a call.'],
    stock: ['Stock with agents and in office, by class.', ['Search an agent, TL or class.', 'Use the pivot to see stock by class and TL.', 'The runs out around chips show when core stock may finish.'], 'Export to Excel for a shareable copy.'],
    gvDashboard: ['GV issuance, stock and performance.', ['Choose the dates.', 'Read the cards, then the tables.', 'Open an agent or TL for detail.'], ''],
    gvTrend: ['GV daily and monthly issuance.', ['Switch between daily and monthly.', 'Compare with last month.'], ''],
    gvPerformance: ['GV agents and TLs from the GV report.', ['Pick the month.', 'Sort by issuance or stock.', 'Open a name for the profile.'], ''],
    gvStock: ['GV stock from Tag Assignment.', ['Search an agent, TL or barcode.', 'Filter by class.'], ''],
    gvStockReport: ['GV report by agent, TL, class and dispatch.', ['Pick the filters at the top.', 'Export the table.'], ''],
    gvApiReport: ['The direct API report for GV: date range, agent and TL filters, VRN or tag search, commission by class.', ['Choose the date range.', 'Filter an agent or TL, or search several VRNs / tags.', 'Read the class-wise commission at the bottom.'], ''],
    fastagMapping: ['Barcode range, tag ID and agent mapping from StockDataa.', ['Enter a barcode range or tag ID.', 'See which agent it is mapped to.', 'Download CSV.'], ''],
    dataQuality: ['Finds problems in the data: issuance drops, zero-activity agents, duplicate IDs and mismatches.', ['Open the page and read the list from the top.', 'Tap a row to see why it was flagged.'], 'Fix the sheet and the row goes away by itself.'],
    timeMachine: ['Stock of any saved day, what changed, the morning report and backups.', ['Pick a day.', 'Compare with another day to see what changed.'], ''],
    dispatchPlan: ['An automatic box plan for dispatch, a printable pick list and a WhatsApp message.', ['Choose the requests to dispatch.', 'Check the box plan.', 'Print the pick list or share on WhatsApp.'], ''],
    multiCustomer: ['Customer IDs with two or more tags, month-wise, with the issuing agent.', ['Pick the month.', 'Open a customer ID to see its tags.'], ''],
    directAgents: ['Direct agents and TLs for FF and GV, with the same rule on every page.', ['Check the list.', 'Open a name for the profile.'], ''],
    npciStatus: ['NPCI status of a tag ID, VRN or chassis number.', ['Enter one or many (bulk).', 'Read the status for each.', 'Download CSV.'], ''],
    invRecon: ['Inventory reconciliation for direct agents and TLs, by tag age.', ['Choose the as-on date.', 'Read the 1-3, 3-5, 5-6 and 6+ month columns.', 'Export Excel or ZIP.'], 'Old stock (6 months and more) needs follow-up first.'],
    reminders: ['Your own reminders, seen by nobody else.', ['Write what to remind you about and choose a time, or tap a quick time.', 'Choose how often it repeats and how you want to be told: on screen, robot voice, phone, Telegram.', 'When it comes, it rings for one minute unless you press Done or Stop sound. Press Done, or ask for it again in 10 minutes, in 1 hour or tomorrow.'], 'Use Remind me on an agent profile to get the name and number filled in. Test sound plays the bell and the robot.'],
    renderMeter: ["How much of Render's free plan this month has used.", ['Read the bandwidth card (5 GB) and the awake hours card (750).', 'The day chart shows which days went over the daily share.', 'The lists show what sends the most data.'], 'Yellow means close to the limit, red means it will cross it at this pace.'],
    dataStatus: ['On the Mac: every sheet the site and the robot use, and whether it is ready.', ['Read the ready count at the top.', 'A row with Problem shows why.', 'Refresh a sheet or all of them.'], ''],
    sheetGuard: ['Every sheet at a glance, and the parcels of both courier sheets.', ['Read the sheet list for anything not updated.', 'Check the parcel list for tracking and status.'], ''],
    monthVideo: ['A 30 second film of any month with sound, as MP4 for WhatsApp.', ['Pick the month.', 'Play it, then download the MP4.'], ''],
    chassisClosure: ['Chassis tags closed by IDFC, agent-wise, with negative balance.', ['Pick the dates (up to 95 days).', 'Read day-wise or class-wise.'], ''],
    tollDebit: ['Daily toll debit, date-wise and class-wise, count and amount.', ['Choose the dates.', 'Switch between count and amount.'], ''],
    agentsOverview: ['Agents with stock: direct against TL, active against inactive.', ['Tap a number to open the list behind it.'], ''],
    ffAgentSummary: ['An agent or TL summary: stock, issuance and ageing, as PDF.', ['Search the agent or TL.', 'Read the summary; download PDF.'], ''],
    gvAgentSummary: ['A GV agent or TL summary: stock, issuance and ageing, as PDF.', ['Search the agent or TL.', 'Read the summary; download PDF.'], '']
  };
  const FAQ = [
    ['The numbers look old', 'The sidebar line shows when the data was last read. Use the refresh button at the top; pages update by themselves when new data arrives.'],
    ['A page says something is not ready', 'The sheet behind it is still being read. Wait a minute; it fills in by itself.'],
    ['How do I install the site as an app?', 'In Chrome or Safari use Add to Home Screen (phone) or Install (computer). It opens like an app.'],
    ['I cannot see a page', 'Pages follow your access. Ask the admin to give access to that page.'],
    ['Where do I see what changed in the site?', "Open the What's new tab on this page. A card also shows the changes once after each new version."]
  ];

  // ---- tiny markdown (headings, bullets, bold, code) — the notes are written by the team, still escaped first ----
  function md(text) {
    const inl = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
    let out = '', list = 0;
    const close = () => { while (list > 0) { out += '</ul>'; list--; } };
    for (const raw of String(text || '').split('\n')) {
      const line = raw.replace(/\s+$/, ''), m = /^(\s*)[-*] (.*)$/.exec(line), h = /^(#{1,4}) (.*)$/.exec(line);
      if (m) { const lvl = Math.min(3, Math.floor(m[1].length / 2) + 1); while (list < lvl) { out += '<ul>'; list++; } while (list > lvl) { out += '</ul>'; list--; } out += `<li>${inl(m[2])}</li>`; continue; }
      close();
      if (h) { if (h[1].length > 1) out += `<h4>${inl(h[2])}</h4>`; continue; }   // the # title is shown as the version line
      if (line.trim()) out += `<p>${inl(line)}</p>`;
    }
    close(); return out;
  }
  const titleOf = (n) => { const m = /^# (.*)$/m.exec(n.md || ''); return m ? m[1].replace(/^What's new in\s*/i, '').replace(/^v?\d+(\.\d+)+\s*([—:-]\s*)?/, '').trim() : ''; };
  const noteHtml = (n) => `<article class="hc-note"><div class="hc-note-h"><span class="hc-ver">v${esc(n.v)}</span><b>${esc(titleOf(n))}</b></div>${md(n.md)}</article>`;

  // ---- the page ----
  const v = { root: null, tab: 'guides', q: '', open: '', news: null };
  const canOpen = (id) => { try { return FF.app && FF.app.allowed ? FF.app.allowed(id) : true; } catch { return false; } };
  function pageList() {
    const P = (FF.app && FF.app.PAGES) || [], seen = new Set();
    return P.filter((p) => G[p.id] && !seen.has(p.id) && seen.add(p.id) && canOpen(p.id) && (!p.adminOnly || (FF.auth.isAdmin && FF.auth.isAdmin())) && (!p.macOnly || FF.isMac));
  }
  function guidesHtml() {
    const q = v.q.trim().toLowerCase(), L = pageList().filter((p) => { if (!q) return true; const g = G[p.id]; return `${p.label} ${p.desc || ''} ${g[0]} ${g[1].join(' ')} ${g[2]}`.toLowerCase().includes(q); });
    const F = FAQ.filter(([a, b]) => !q || `${a} ${b}`.toLowerCase().includes(q));
    const groups = [...new Set(L.map((p) => p.group || 'Other'))];
    return `${groups.map((gr) => `<h3 class="hc-group">${esc(gr)} <span>· ${L.filter((p) => (p.group || 'Other') === gr).length}</span></h3><div class="hc-list">${L.filter((p) => (p.group || 'Other') === gr).map((p) => { const g = G[p.id], on = v.open === p.id || !!q; return `<section class="hc-item${on ? ' open' : ''}"><button type="button" class="hc-item-h" data-hc-open="${esc(p.id)}" aria-expanded="${on}"><b>${esc(p.label)}</b><small>${esc(g[0])}</small>${svg('chev', 16)}</button>${on ? `<div class="hc-item-b"><ol>${g[1].map((s) => `<li>${esc(s)}</li>`).join('')}</ol>${g[2] ? `<p class="hc-tip">${svg('bulb', 15)}${esc(g[2])}</p>` : ''}<a class="btn small" href="#/${esc(p.id)}">Open ${esc(p.label)} ${svg('arrow', 14)}</a></div>` : ''}</section>`; }).join('')}</div>`).join('')}
      ${F.length ? `<h3 class="hc-group">Common questions</h3><div class="hc-list">${F.map(([a, b]) => `<section class="hc-item open hc-faq"><div class="hc-item-h"><b>${esc(a)}</b></div><div class="hc-item-b"><p>${esc(b)}</p></div></section>`).join('')}</div>` : ''}
      ${!L.length && !F.length ? '<p class="dim hc-none">Nothing matches. Try another word.</p>' : ''}`;
  }
  function newsHtml() {
    if (!v.news) return '<p class="dim">Reading the notes…</p>';
    return v.news.length ? v.news.map(noteHtml).join('') : '<p class="dim">No notes yet.</p>';
  }
  function paint() {
    const el = v.root; if (!el) return;
    const keep = document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-hc-q]');
    el.innerHTML = `<div class="hc-head"><h1>${svg('help', 24)} Help Center</h1><p class="dim">How each page works, and what changed in the site.</p></div>
      <div class="hc-bar"><button type="button" class="hc-tab${v.tab === 'guides' ? ' on' : ''}" data-hc-tab="guides">${svg('book', 15)} Guides</button><button type="button" class="hc-tab${v.tab === 'news' ? ' on' : ''}" data-hc-tab="news">${svg('spark', 15)} What's new</button>
        ${v.tab === 'guides' ? `<label class="hc-search">${svg('search', 15)}<input class="input" data-hc-q placeholder="Search: approve, courier, barcode, PIN…" value="${esc(v.q)}" aria-label="Search the guides"></label>` : ''}</div>
      <div class="hc-body">${v.tab === 'guides' ? guidesHtml() : newsHtml()}</div>`;
    if (keep) { const i = el.querySelector('[data-hc-q]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }
  async function loadNews() {
    try { const out = await FF.auth.api('/api/whats-new?n=12'); v.news = out.notes || []; } catch { v.news = v.news || []; }
    if (v.tab === 'news') paint();
  }
  function render(root, params) {
    root.innerHTML = '<div class="hc"></div>'; v.root = root.firstChild;
    const t = params && params.tab; v.tab = t === 'news' ? 'news' : 'guides';
    paint(); loadNews();
    v.root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hc-tab],[data-hc-open]'); if (!b) return;
      if (b.dataset.hcTab) { v.tab = b.dataset.hcTab; paint(); } else { v.open = v.open === b.dataset.hcOpen ? '' : b.dataset.hcOpen; paint(); }
    });
    let qt; v.root.addEventListener('input', (e) => { if (e.target.matches('[data-hc-q]')) { v.q = e.target.value; clearTimeout(qt); qt = setTimeout(paint, 150); } });
  }
  FF.pages.help = { title: 'Help Center', render };

  // ---- What's New card: once per person and device after a new version ----
  const KEY = 'ff_news_seen';
  async function newsCheck() {
    if (document.getElementById('hc-news')) return;
    let seen = ''; try { seen = localStorage.getItem(KEY) || ''; } catch { return; }
    let latest = ''; try { latest = (await FF.auth.api('/api/whats-new?n=1')).latest || ''; } catch { return; }
    if (!latest || seen === latest) return;
    const mark = () => { try { localStorage.setItem(KEY, latest); } catch { /* private mode */ } };
    if (!seen) { mark(); return; }            // first visit on this device: nothing to compare with
    let out; try { out = await FF.auth.api(`/api/whats-new?since=${encodeURIComponent(seen)}&n=5`); } catch { return; }
    const notes = (out && out.notes) || []; if (!notes.length) { mark(); return; }
    const el = U.h(`<div class="hc-news-wrap" id="hc-news" role="dialog" aria-modal="true" aria-labelledby="hc-news-t"><div class="hc-news">
      <div class="hc-news-h">${svg('spark', 20)}<b id="hc-news-t">What's new in the site</b><button type="button" class="hc-x" data-hc-close aria-label="Close">${svg('x', 18)}</button></div>
      <div class="hc-news-b">${notes.map(noteHtml).join('')}</div>
      <div class="hc-news-f"><a class="btn small" href="#/help?tab=news" data-hc-close>All notes</a><button type="button" class="btn small primary" data-hc-close>Got it</button></div></div></div>`);
    const close = () => { mark(); el.classList.add('out'); setTimeout(() => el.remove(), 200); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-hc-close]')) close(); });
    document.addEventListener('keydown', onKey);
    document.body.appendChild(el);
    const b = el.querySelector('.btn.primary'); if (b) b.focus();
  }
  FF.helpCenter = { newsCheck, md };
})(window.FF);
