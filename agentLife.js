/* 🧭 v3.125.1128 — New, came back or inactive (and for how long): one rule for every page, over every month the site has saved.
   New = the first tag ever is this month. Came back = tags this month, none last month, but tags before that. Inactive = counted from the last tag.
   FF.life.ready() → Promise · FF.life.status(ch, { id, name, tl }, { cur, last, lastKey, p2 }) → { k, n, days, since, text, short, … } */
(function (FF) {
  'use strict';
  const idNorm = (s) => { const t = String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^\d+$/.test(t) ? t.replace(/^0+/, '') : t; };
  const nameNorm = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const num = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
  const back = (ym, n) => { const t = num(ym) - n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`; };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], ymText = (ym) => `${MON[Number(ym.slice(5, 7)) - 1]} ${ym.slice(0, 4)}`;
  const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
  let D = null, IX = {}, at = 0, busy = null;
  function build(d) {
    IX = {};
    for (const ch of ['ff', 'gv']) for (const kind of ['a', 't']) {
      const L = d && d[ch]; const ids = new Map(), names = new Map();
      for (const r of (L && L[kind]) || []) { for (const x of String(r[0]).split('|')) if (x) ids.set(x, r); if (r[1]) names.set(r[1], names.has(r[1]) ? null : r); }
      IX[ch + kind] = { ids, names };
    }
    D = d && d.ok ? d : null;
  }
  /** Loads once (again after 30 min); never waits more than `ms` and never throws. */
  function ready(ms) {
    if (!(D && Date.now() - at < 30 * 60e3) && !busy && FF.auth && FF.auth.api) {
      busy = Promise.resolve().then(() => FF.auth.api('/api/agent-life')).then((d) => { if (d && d.ok) { build(d); at = Date.now(); try { window.dispatchEvent(new Event('ff:life')); } catch { /* pages use it from the next paint */ } } }).catch(() => {}).finally(() => { busy = null; });
    }
    return !busy || D ? Promise.resolve(!!D) : Promise.race([busy, new Promise((r) => setTimeout(r, ms || 5000))]).then(() => !!D);
  }
  const chOf = (ch) => (/^gv/i.test(String(ch || '')) ? 'gv' : 'ff');
  function find(ch, who) {
    const ix = IX[chOf(ch) + (who && who.tl ? 't' : 'a')]; if (!ix || !who) return null;
    const ids = [].concat(who.id || [], who.ids || []).map(idNorm).filter((x) => x.length >= 5);
    for (const x of ids) { const r = ix.ids.get(x); if (r) return r; }
    return ix.names.get(nameNorm(who.name)) || null;
  }
  const curYm = () => { try { return FF.util.reportYm(); } catch { return new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 7); } };
  const today = () => new Date(Date.now() + 330 * 60e3).toISOString().slice(0, 10);
  /** The months with tags of one person, oldest first ([] when unknown). */
  const monthsOf = (ch, who) => { const r = find(ch, who), L = D && D[chOf(ch)]; return r && L ? L.yms.filter((_, i) => r[2] & (1 << i)) : []; };
  /** now: { cur, last, p2 } = tags this month / last month / the month before, lastKey = day of the last tag the page knows, ym = the page's "this month". */
  function status(ch, who, now) {
    const c = chOf(ch), L = D && D[c], r = find(c, who), n0 = now || {}, ym = n0.ym || curYm(), l1 = back(ym, 1), cur = Number(n0.cur) || 0;
    const M = new Set(monthsOf(c, who)); if (Number(n0.last) > 0) M.add(l1); if (Number(n0.p2) > 0) M.add(back(ym, 2)); if (cur > 0) M.add(ym);
    let day = (r && r[3]) || ''; if (n0.lastKey && n0.lastKey > day) day = n0.lastKey; if (/^\d{4}-\d{2}/.test(day)) M.add(day.slice(0, 7)); else day = '';
    const S = [...M].filter((y) => y <= ym).sort(), old = !!(r && r[4]), clip = !!(D && D.clip), from = L ? L.from : '';
    const first = S[0] || '', before = S.filter((y) => y < ym).pop() || '', o = { known: !!L, seen: !!r, old, first, months: S.length, lastKey: day, days: null, k: '', n: 0, more: false };
    if (day) { const t = today(); o.days = Math.max(0, Math.round((Date.parse(`${t}T00:00:00Z`) - Date.parse(`${day}T00:00:00Z`)) / 864e5)); }
    o.since = old ? '' : first; o.sinceText = old ? (clip ? 'Working for more than 3 months' : `Working since ${ymText(from)} or before`) : first ? (from && first === from ? (clip ? 'Working for 3 months or more' : `Working since ${ymText(first)} or before`) : `Working since ${ymText(first)}`) : '';
    if (cur > 0) {
      if (before === l1) o.k = 'on';
      else if (before || old) { o.k = 'back'; o.n = before ? num(ym) - num(before) - 1 : 3; o.more = !before; }
      else o.k = L || n0.sure ? 'new' : 'new?';
      o.text = o.k === 'back' ? (o.more ? 'Back after a long break' : `Back after ${plural(o.n, 'month')} off`) : o.k === 'on' ? 'Active' : 'New this month';
      o.short = o.k === 'back' ? 'Came back' : o.k === 'on' ? 'Active' : 'New';
      return o;
    }
    if (before) { o.k = 'idle'; o.n = num(ym) - num(before); } else if (old) { o.k = 'idle'; o.n = 3; o.more = true; } else if (!L) { o.k = 'idle'; o.n = 2; o.more = true; } else { o.k = 'never'; o.n = 99; }   // without the saved months: only what the page itself sees
    const dText = o.days != null ? plural(o.days, 'day') : '';
    o.short = o.k === 'never' ? 'No tag yet' : o.n === 1 ? 'Inactive this month' : `Inactive ${o.n}${o.more ? '+' : ''} months`;
    o.text = o.k === 'never' ? (L ? `No tag since ${ymText(from)}` : 'No tag on record') : dText ? `${o.short} · ${dText}` : o.more || !before ? o.short : `${o.short} · last tag in ${ymText(before)}`;
    return o;
  }
  /** New agents only: false for an old agent who came back; null when nothing is known. */
  const isOld = (ch, who, ym) => { const r = find(ch, who); if (!r) return null; const L = D[chOf(ch)]; return !!r[4] || L.yms.some((y, i) => y < ym && r[2] & (1 << i)); };
  FF.life = { ready, status, monthsOf, isOld, ymText, get on() { return !!D; }, get full() { return !!(D && !D.clip); }, _set: (d) => { build(d); at = Date.now(); }, clear: () => { at = 0; } };
})(window.FF = window.FF || {});
