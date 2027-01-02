// 📆 v3.125.1119 — Month counts per agent for the months the sheets no longer hold tag by tag.
//   FF: the payout (APN) sheet, one tab a month, "Total Issuance" per agent (the same number as the EIR sheet).
//   GV: the GV API, added up per agent.
// Pure functions (server + tests). A row: { i: [ids], n: name, t: TL id, tn: TL name, v: [VC4, VC20, VC5+, no class], r: [VC4, VC20, VC5+] | null,
//   h: chassis, the same | null, c: { class: tags } | undefined }. A month with `combo` has VC4 and VC20 in one number (kept under VC4).
import { hnorm, idNorm, amt } from './payout-core.js';

const nm = (s) => String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, ' ');
const NO_TL = /^(aps|na|n\/a|-|—|direct|0|)$/i;

/** The values of an APN tab → { combo, rows, total } (rows without any tag are left out, their IDs stay in `alias`). */
export function countsFromApn(values) {
  const V = Array.isArray(values) ? values : [];
  let hi = -1;
  for (let i = 0; i < Math.min(V.length, 6); i++) if ((V[i] || []).some((c) => hnorm(c) === 'agentid')) { hi = i; break; }
  if (hi < 0) return null;
  const H = V[hi].map(hnorm), at = (k) => H.indexOf(k);
  const combo = at('vc4') < 0 && at('vc420') >= 0;
  const C = { id: at('agentid'), nid: at('newagentid'), uid: at('userid'), name: at('agentname'), tl: at('agenttlid'), tln: at('agenttlname'), total: at('totalissuance'),
    v: combo ? [at('vc420'), -1, at('restclass')] : [at('vc4'), at('vc20'), at('restclass')],
    r: combo ? [at('replacementvc420'), -1, at('replacementrestclass')] : [at('replacementvc4'), at('replacementvc20'), at('replacementrestclass')],
    h: combo ? [at('vc420chasis'), -1, at('restclasschasis')] : [at('chassisvc4'), at('chassisvc20'), at('restclasschasis')] };
  if (C.total < 0 || C.v[0] < 0) return null;
  const txt = (r, i) => (i >= 0 ? String(r[i] == null ? '' : r[i]).trim() : ''), num = (r, i) => (i >= 0 ? Math.round(amt(r[i])) : 0);
  const rows = [], alias = []; let total = 0;
  for (let k = hi + 1; k < V.length; k++) {
    const r = V[k] || [], a = idNorm(txt(r, C.id)), b = idNorm(txt(r, C.nid)); if (!a && !b) continue;
    if (a && b && a !== b) alias.push([a, b]);
    const v = C.v.map((i) => num(r, i)), sum = v[0] + v[1] + v[2], t = num(r, C.total) || sum; if (!t) continue;
    const ids = [...new Set([b, a, idNorm(txt(r, C.uid))].filter((x) => x && x !== '0'))];
    rows.push({ i: ids, n: txt(r, C.name), t: idNorm(txt(r, C.tl)), tn: txt(r, C.tln), v: [...v, Math.max(0, t - sum)], r: C.r[0] >= 0 ? C.r.map((i) => num(r, i)) : null, h: C.h[0] >= 0 ? C.h.map((i) => num(r, i)) : null });
    total += t;
  }
  return { combo, rows, alias, total };
}

/** GV tags ({ id, name, tlId, tlName, cls, rep, cha }) → the same shape. */
export function gvCounter() {
  const M = new Map(); let total = 0;
  return {
    add(x) {
      const k = `${idNorm(x.id) || nm(x.name)}|${idNorm(x.tlId)}`;
      let o = M.get(k); if (!o) { o = { i: [idNorm(x.id)].filter(Boolean), n: String(x.name || '').trim(), t: idNorm(x.tlId), tn: String(x.tlName || '').trim(), v: [0, 0, 0, 0], r: [0, 0, 0], h: [0, 0, 0], c: {} }; M.set(k, o); }
      const c = String(x.cls || '').toUpperCase().replace(/\s+/g, ''), g = c === 'VC4' ? 0 : c === 'VC20' ? 1 : /^VC\d+/.test(c) ? 2 : 3;
      o.v[g]++; total++; if (g === 2) o.c[c] = (o.c[c] || 0) + 1;
      if (g < 3) { if (x.rep) o.r[g]++; if (x.cha) o.h[g]++; } else if (x.rep) o.r[3] = (o.r[3] || 0) + 1;
    },
    done: () => ({ combo: false, rows: [...M.values()], alias: [], total })
  };
}

/** One person's months. book = { ym: month }, want = { tl: bool, ids: [], name } → { ym: { t, v, r, h, c, combo, src } | { t: 0 } } */
export function personMonths(book, want) {
  const ids = new Set((want.ids || []).map(idNorm).filter((x) => x.length >= 3)), name = nm(want.name), out = {};
  for (let pass = 0; pass < 2; pass++) for (const m of Object.values(book)) for (const [a, b] of (m && m.alias) || []) { if (ids.has(a)) ids.add(b); else if (ids.has(b)) ids.add(a); }
  for (const [ym, m] of Object.entries(book)) {
    if (!m || m.none || !m.rows) continue;
    let L = m.rows.filter((r) => r.i.some((x) => ids.has(x)) || (want.tl && r.t && ids.has(r.t)));
    if (!L.length && name.length >= 3 && !NO_TL.test(name)) {
      L = m.rows.filter((r) => nm(want.tl ? r.tn : r.n) === name);
      if (new Set(L.map((r) => (want.tl ? r.t : r.i[0]))).size > 1) L = [];   // two people of the same name: not a guess
    }
    const o = { t: 0, v: [0, 0, 0, 0], r: [0, 0, 0], h: [0, 0, 0], c: {}, combo: !!m.combo, src: m.src || '' };
    for (const r of L) {
      r.v.forEach((n, i) => { o.v[i] += n; o.t += n; });
      if (!r.r) o.r = null; else if (o.r) r.r.forEach((n, i) => { o.r[Math.min(i, 3)] = (o.r[Math.min(i, 3)] || 0) + n; });
      if (!r.h) o.h = null; else if (o.h) r.h.forEach((n, i) => { o.h[i] += n; });
      for (const [c, n] of Object.entries(r.c || {})) o.c[c] = (o.c[c] || 0) + n;
    }
    out[ym] = o;
  }
  return out;
}
