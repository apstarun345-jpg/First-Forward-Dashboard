import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../util.js', import.meta.url), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); };
const code = cut("  let dlContextOverride = '';", '  /** Ek call ke liye context set karo');
const agents = [{ name: 'DINESH KUMAR DAMOR', agentId: '34264777', tlName: 'KALURAM MEENA', tlId: '9' }, { name: 'HARIJAN KALURAM', agentId: '39234725', tlName: 'APS' }, { name: 'KALURAM MEENA', agentId: '9', tlName: 'KALURAM MEENA', tlId: '9' }];
const gv = [{ agentName: 'Sunil Kumar', agentId: 'A1', tlName: 'Dheeraj Kumar' }, { agentName: 'SUNIL KUMAR', agentId: 'A2', tlName: '' }];
const make = (opt = {}) => {
  const util = { reportPerson: opt.person ? () => opt.person : null };
  const FF = { util, config: { isRealTl: (t) => !/^(aps|direct)$/i.test(t) }, pages: { performance: { agents: () => agents } }, gv: { get: (k) => (k === 'report' ? gv : []) }, store: { get: () => [] } };
  const el = (t) => ({ textContent: t, cloneNode() { return { textContent: t, querySelectorAll: () => [] }; }, classList: { contains: () => true } });
  const document = { addEventListener() {}, getElementById: (id) => (!opt.drawer ? null : el(opt.drawer)), querySelector: (q) => (/h1/.test(q) && opt.h1 ? el(opt.h1) : null) };
  return new Function('FF', 'document', 'location', 'pad2', 'stamp', `${code}; return niceFileName;`)(FF, document, { hash: opt.hash || '#/x' }, (n) => String(n).padStart(2, '0'), () => new Date().toISOString().slice(0, 10));
};
const d = new Date(), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], T = `${d.getDate()} ${M[d.getMonth()]} ${d.getFullYear()}`, iso = d.toISOString().slice(0, 10);
test('agent + TL + what + day', () => {
  const f = make();
  assert.equal(f(`dinesh-kumar-damor-stock-old-${iso}.csv`), `Dinesh Kumar Damor - Kaluram Meena - Stock Old - ${T}.csv`);
  assert.equal(f('DINESH KUMAR DAMOR - VC4 Issuance 2026-12.csv'), 'Dinesh Kumar Damor - Kaluram Meena - VC4 Issuance - Dec 2026.csv');
  assert.equal(f('Dinesh Kumar Damor - Chassis - Tags - 2026-12-01_to_2026-12-24.xlsx'), 'Dinesh Kumar Damor - Kaluram Meena - Chassis Tags - 1-24 Dec 2026.xlsx');
});
test('APS, TL itself and namesakes: no TL name', () => {
  const f = make();
  assert.equal(f('HARIJAN KALURAM - Stock.csv'), `Harijan Kaluram - Stock - ${T}.csv`);
  assert.equal(f('ff-team-pack-kaluram-meena.pdf'), `Kaluram Meena - Team Pack - ${T}.pdf`);
  assert.equal(f('sunil-kumar-total-stock.csv'), `Sunil Kumar - Total Stock - ${T}.csv`);
});
test('the open page or drawer says whose list it is', () => {
  const p = { name: 'DINESH KUMAR DAMOR', id: '34264777', tl: 'KALURAM MEENA' };
  assert.equal(make({ person: p, h1: 'Agent / TL Summary i Search name, agent name, TL name' })(`Table - ${iso}.csv`), `Dinesh Kumar Damor - Kaluram Meena - Report - ${T}.csv`.replace('Report', 'Table'));
  assert.equal(make({ person: p })('FF All Agents Issuance 2026-12.xlsx'), 'FF All Agents Issuance - Dec 2026.xlsx');
  assert.equal(make({ drawer: 'Dinesh Kumar Damor · FF agent' })('stock-age-all.csv'), `Dinesh Kumar Damor - Kaluram Meena - Stock Age All - ${T}.csv`);
});
test('lists: short name, asked twice stays the same', () => {
  const f = make({ h1: 'Dispatch Planner' }), a = f(`dispatch-planner-agents-${iso}.csv`);
  assert.equal(a, `Dispatch Planner Agents - ${T}.csv`); assert.equal(f(a), a);
  assert.equal(make()('gv-stock-report.xlsx'), `GV Stock Report - ${T}.xlsx`);
  assert.ok(f(`${'very long words '.repeat(20)}.csv`).length < 85);
});
