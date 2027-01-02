// 🚗 v3.125.1138 — the same vehicle (VRN) with two or more tags in the EIR rows the site has (FF and GV).
// Two new issuances for one vehicle is the alert; a replacement for a vehicle that already had a tag is shown apart, lower.
// rows: EIR raw rows [date, tagId, vrn, cls, type, vrnType, status, agentName, agentId, tlName, masterId, gvName, gvId, time?] as gviz cells.
const cv = (c) => (c && c.v != null ? String(c.v) : c == null ? '' : typeof c === 'object' ? '' : String(c));
export const vrnKey = (v) => { const k = String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return k.length >= 6 && !/^(.)\1+$/.test(k) && !/^(NA|NULL|NEW|NONE|TEST)/.test(k) ? k : ''; };
const idOf = (v) => String(v || '').trim().replace(/\.0+$/, '');

export function findTwice(rows, { gvId = '5845036', dayOf = (c) => cv(c).slice(0, 10), limit = 500 } = {}) {
  const by = new Map();
  for (const r of rows) {
    const k = vrnKey(cv(r[2])); if (!k) continue;
    const tag = cv(r[1]).trim().toUpperCase(); if (!tag) continue;
    const gv = idOf(cv(r[10])) === gvId;
    const one = { date: dayOf(r[0]), time: cv(r[13]), tag, cls: cv(r[3]), type: cv(r[4]).toUpperCase() || 'ISSUANCE', status: cv(r[6]), ch: gv ? 'gv' : 'ff',
      agent: (gv ? cv(r[11]) : '') || cv(r[7]), agentId: idOf((gv ? cv(r[12]) : '') || cv(r[8])), tl: gv ? '' : cv(r[9]) };
    let g = by.get(k); if (!g) by.set(k, g = new Map());
    if (!g.has(tag)) g.set(tag, one);   // the same tag read twice is one tag
  }
  const groups = [];
  for (const [vrn, m] of by) {
    if (m.size < 2) continue;
    const tags = [...m.values()].sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
    const iss = tags.filter((t) => !/REPL/.test(t.type)).length;
    const agents = new Set(tags.map((t) => `${t.ch}|${t.agentId || t.agent}`));
    groups.push({ vrn, kind: iss >= 2 ? 'twice' : 'repl', n: tags.length, last: tags[tags.length - 1].date, first: tags[0].date, sameAgent: agents.size === 1, tags });
  }
  groups.sort((a, b) => (a.kind !== b.kind ? (a.kind === 'twice' ? -1 : 1) : a.last < b.last ? 1 : a.last > b.last ? -1 : 0));
  const twice = groups.filter((g) => g.kind === 'twice');
  const who = new Map();
  for (const g of twice) for (const t of g.tags.slice(1)) { const k = `${t.ch}|${t.agentId || t.agent}`; const w = who.get(k) || { ch: t.ch, name: t.agent, id: t.agentId, tl: t.tl, n: 0 }; w.n += 1; who.set(k, w); }
  return { twice: twice.length, repl: groups.length - twice.length, groups: groups.slice(0, limit), more: Math.max(0, groups.length - limit), byAgent: [...who.values()].sort((a, b) => b.n - a.n).slice(0, 15) };
}
