// v3.125.982 — requests that another copy of the site (for example the one on the admin's Mac) already approved and wrote to the
// Google Sheet. Pure functions: the sheet is only read, nothing here writes to it.
const text = (v) => String(v === null || v === undefined ? '' : v).trim();
const norm = (v) => text(v).toUpperCase().replace(/\s+/g, ' ');
export const istDay = (v) => { const t = Date.parse(v || ''); return Number.isFinite(t) ? new Date(t + 5.5 * 3600e3).toISOString().slice(0, 10) : ''; };
export function sheetDay(v) {
  const t = text(v); let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = t.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : '';
}
/** Google keeps only 15 digits of a long number, so long IDs are compared by those. */
const sameId = (a, b) => { const x = norm(a).replace(/^APS(?=\d)/, ''), y = norm(b).replace(/^APS(?=\d)/, ''); return !!x && !!y && (x === y || (/^\d{16,}$/.test(x) && /^\d{16,}$/.test(y) && x.length === y.length && x.slice(0, 15) === y.slice(0, 15))); };

/** Only a request that is waiting and was never approved here: one that the admin moved back to Pending stays Pending. */
export const canScan = (r) => !!r && r.status === 'pending' && !!r.id && !r.approvedAt && !r.sheetApprovalSync && !r.sheetSync && !(r.sheetPartsDone && Object.keys(r.sheetPartsDone).length);

/** rows: [{ key, date, agentId, agent, cls, qty }] of one tab → the rows that belong to this request, or null.
 *  The request number alone is not enough (a deleted request's number can be used again): agent and date must fit too. */
export function sheetMatch(req, ch, rows) {
  const id = text(req.id), from = istDay(req.at);
  if (!id || !from) return null;
  const people = [...(Array.isArray(req.rows) ? req.rows : []).map((x) => ({ ids: [x.agentId, x.rawId], name: x.agentName })), ...(req.agent ? [{ ids: [req.agent.agentId, req.agent.mapId], name: req.agent.name }] : [])];
  const mine = (rows || []).filter((s) => {
    const p = text(s.key).split('|');
    if (p.length < 3 || p[0] !== id || p[1] !== ch) return false;
    const day = sheetDay(s.date); if (!day || day < from) return false;
    return people.some((a) => a.ids.some((x) => sameId(x, s.agentId)) || (norm(a.name) && norm(a.name) === norm(s.agent)));
  });
  return mine.length ? mine : null;
}

/** The quantities that were approved there → the request's rows ("requested" keeps what was asked). Returns a new list. */
export function withSheetQty(reqRows, found) {
  const next = (Array.isArray(reqRows) ? reqRows : []).map((x) => ({ ...x }));
  const seen = new Map();
  for (const s of found || []) {
    const cls = norm(s.cls), q = Number(text(s.qty)); if (!/^VC\d{1,2}$/.test(cls) || text(s.qty) === '' || !Number.isFinite(q) || q < 0) continue;
    const hits = next.filter((x) => norm(x.cls) === cls), n = seen.get(cls) || 0; seen.set(cls, n + 1);
    let hit = hits[n];
    if (!hit && n === 0 && q > 0 && next.length) { const t = next[0]; hit = { agentId: t.agentId || '', agentName: t.agentName || '', tl: t.tl || '', channel: t.channel || 'ff', cls, last: 0, cur: 0, stock: 0, cover: null, priority: '', growth: 0, sugNet: 0, sugGross: 0, requested: 0, approved: 0, remark: '' }; next.push(hit); }
    if (!hit) continue;
    if (hit.requested === undefined) hit.requested = Number(hit.approved) || 0;
    hit.approved = Math.round(q);
  }
  return next;
}
