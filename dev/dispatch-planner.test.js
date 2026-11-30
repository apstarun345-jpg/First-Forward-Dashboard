/* 🧾 v3.13 — master search rich profile (mobile, TL, stock, priority, suggested qty, class-wise issuance,
   TL totals) + Direct High/Medium "tag required" rules. Pure logic; DOM smoke lives in smoke.js. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
globalThis.window = globalThis;
const ls = new Map();
globalThis.localStorage = { getItem: (k) => (ls.has(k) ? ls.get(k) : null), setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
globalThis.addEventListener = () => {}; globalThis.removeEventListener = () => {};
globalThis.document = {
  documentElement: { dataset: {}, style: { setProperty() {}, removeProperty() {} } }, title: '', hidden: false,
  body: { appendChild() {}, classList: { add() {}, remove() {}, toggle() {} }, contains: () => true },
  addEventListener() {}, removeEventListener() {},
  createElement: () => ({ style: {}, classList: { add() {} }, setAttribute() {}, appendChild() {}, addEventListener() {}, getContext: () => null }),
  querySelector: () => null, querySelectorAll: () => [], getElementById: () => null
};
['config', 'util', 'model', 'gv', 'store', 'charts'].forEach((f) => require(path.join(ROOT, `${f}.js`)));
const FF = globalThis.FF;
const U = FF.util;
U.runRateDays = () => 28;   // aaj 29 tareekh → 29 − 1 = 28 din
FF.config.features.suggestDays = 25;

const A = (o) => ({ week: [0, 0, 0, 0, 0, 0, 0], curVc4: 0, curNvc4: 0, curTotal: 0, lastVc4: 0, lastNvc4: 0, lastTotal: 0, stockVc4: 0, stockNvc4: 0, stockTotal: 0, tlExcluded: false, agentStatus: 'Active', ...o });
const ffAgents = [
  A({ name: 'Ravi Kumar', agentId: 'R1', tlName: 'TL One', tlId: 'T1', priority: 'High', curVc4: 280, curNvc4: 0, curTotal: 280, lastVc4: 200, lastTotal: 200, stockVc4: 100, stockTotal: 100, stockByClass: { VC4: 70, VC5: 30 }, stockClassAvailable: true, tlStockVc4: 300, tlStockTotal: 300, tlPriority: 'Medium' }),
  A({ name: 'Sita Devi', agentId: 'R2', tlName: 'TL One', tlId: 'T1', priority: 'Low', curVc4: 56, curTotal: 56, lastVc4: 90, lastTotal: 90, stockVc4: 500, stockTotal: 500, stockByClass: { VC4: 500 }, stockClassAvailable: true, tlStockVc4: 300, tlStockTotal: 300, tlPriority: 'Medium' }),
  A({ name: 'Direct Dev', agentId: 'D1', tlName: 'APS', agentPriority: 'Medium', priority: 'Medium', tlExcluded: true, curVc4: 84, curTotal: 84, stockVc4: 10, stockTotal: 10 }),
  A({ name: 'Source Review', agentId: 'D2', tlName: 'APS', agentPriority: 'Review soon', priority: 'High', tlExcluded: true, curVc4: 40, curTotal: 40 })
];
const gvRows = [
  { agentId: 'G1', agentName: 'GV Ramesh', tlId: 'GT1', tlName: 'GV TL', priority: 'High', stockVc4: 0, stockComm: 0, stockTotal: 0, stockByClass: { VC4: 0, VC5: 0, VC7: 0 }, stockClassAvailable: true, curVc4: 140, curComm: 28, curTotal: 168, lastVc4: 100, lastComm: 20, lastTotal: 120, agentStatus: 'Active' },
  { agentId: 'G2', agentName: 'GV Free', tlId: '', tlName: '', priority: 'Low', stockVc4: 5, stockComm: 0, stockTotal: 5, stockByClass: { VC4: 5, VC6: 0 }, stockClassAvailable: true, curVc4: 28, curComm: 0, curTotal: 28, lastVc4: 0, lastComm: 0, lastTotal: 0 }
];
FF.pages = { performance: { ensureLoaded: async () => {}, agents: () => ffAgents } };
FF.gv.enabled = () => true; FF.gv.need = async () => gvRows; FF.gv.get = (k) => (k === 'report' ? gvRows : []);
require(path.join(ROOT, 'directAgents.js'));
require(path.join(ROOT, 'dispatchPlanner.js'));
const DP = FF.dispatchPlanner;

const rows = () => DP.collectAgents().map((r) => DP.withCalc(r, 'total'));

test('agents from FF + GV in one shape, direct flag + priority normalised', () => {
  const list = DP.collectAgents();
  assert.equal(list.length, 6);
  assert.equal(list.filter((r) => r.ch === 'ff').length, 4); assert.equal(list.filter((r) => r.ch === 'gv').length, 2);
  assert.equal(list.filter((r) => r.direct).length, 3, 'FF APS + GV no-TL');
  assert.equal(list.find((r) => r.name === 'GV Free').priority, 'Low');
  assert.equal(list.find((r) => r.name === 'Source Review').priority, 'Review soon', 'unknown source label is preserved instead of being called Low');
});

test('run-rate = issued ÷ (today−1); required = rate × settings days; with / w/o stock; cover', () => {
  const r = rows().find((x) => x.name === 'Ravi Kumar');
  assert.equal(r.rate, 10);                 // 280 ÷ 28
  assert.equal(r.required, 250);            // 10 × 25
  assert.equal(r.gross, 250); assert.equal(r.net, 150);   // 250 − stock 100
  assert.equal(r.cover, 10);                // 100 ÷ 10
  const s = rows().find((x) => x.name === 'Sita Devi');
  assert.equal(s.net, 0, 'stock 500 already covers'); assert.equal(s.action.t, '✅ Covered');
  const g = rows().find((x) => x.name === 'GV Ramesh');
  assert.equal(g.rate, 6); assert.equal(g.net, 150); assert.equal(g.cover, 0);
});

test('tag basis VC4 / Commercial / total', () => {
  const g = DP.collectAgents().find((x) => x.name === 'GV Ramesh');
  assert.equal(DP.withCalc(g, 'vc4').rate, 5); assert.equal(DP.withCalc(g, 'comm').rate, 1);
  assert.equal(DP.withCalc(g, 'total').required, 150);
});

test('Dispatch Planner shows per-agent stock class counts for FF and GV', () => {
  const agents = DP.collectAgents();
  const ravi = DP.withCalc(agents.find((a) => a.name === 'Ravi Kumar'), 'total');
  const gv = DP.withCalc(agents.find((a) => a.name === 'GV Free'), 'total');
  assert.deepEqual(ravi.stockClasses, { VC4: 70, VC5: 30 });
  assert.equal(DP.stockClassText(ravi), 'VC4 70 · VC5 30');
  assert.match(DP.stockClassCell(ravi), /VC4[\s\S]*70[\s\S]*VC5[\s\S]*30/);
  assert.deepEqual(gv.stockClasses, { VC4: 5, VC6: 0 });
  assert.match(DP.stockClassCell(gv), /VC4[\s\S]*5/);
  const tl = DP.collectTls(agents).find((row) => row.name === 'TL One');
  assert.deepEqual(tl.stockClasses, { VC4: 570, VC5: 30 }, 'TL breakdown sums member-agent class stock');
  assert.match(DP.tableHtml([ravi], 'agents'), /All stock[\s\S]*class-wise mix[\s\S]*VC4[\s\S]*70[\s\S]*VC5[\s\S]*30/);
  const agentCsvHead = DP.csvHead('agents'), agentCsv = DP.csvRow(ravi, 'agents');
  assert.equal(agentCsv[agentCsvHead.indexOf('All stock · class-wise mix')], 'VC4 70 · VC5 30');
  const tlCalc = DP.withCalc(tl, 'total'), tlCsvHead = DP.csvHead('tls'), tlCsv = DP.csvRow(tlCalc, 'tls');
  assert.equal(tlCsv[tlCsvHead.indexOf('Agents stock · class-wise sum')], 'VC4 570 · VC5 30');
});

test('direct agents: tags for High/Medium, none for Low', () => {
  const d = rows().find((x) => x.name === 'Direct Dev');
  assert.equal(d.direct, true); assert.equal(d.tagged, true); assert.match(d.action.t, /Tags/);
  // Priority is derived from cover (stock ÷ run-rate): GV Free has 5 tags vs 1/day → High → tags needed.
  const f = rows().find((x) => x.name === 'GV Free');
  assert.equal(f.priority, 'High'); assert.equal(f.tagged, true);
  const covered = DP.withCalc({ ...DP.collectAgents().find((x) => x.name === 'GV Free'), stock: { vc4: 500, comm: 0, total: 500 } }, 'total');
  assert.equal(covered.priority, 'Low'); assert.equal(covered.tagged, false); assert.equal(covered.action.t, 'No dispatch');
  const raw = rows().find((x) => x.name === 'Source Review');
  assert.equal(raw.sheetPriority, 'Review soon', 'sheet value is kept for reference'); assert.equal(raw.priority, 'High', 'no stock + issuance = High by cover');
});

test('TL-wise rows: TL stock from sheet, direct group per channel, priority', () => {
  const agents = DP.collectAgents();
  const tls = DP.collectTls(agents).map((t) => DP.withCalc(t, 'total'));
  const one = tls.find((t) => t.name === 'TL One');
  assert.equal(one.agents, 2); assert.equal(one.curV, 336); assert.equal(one.rate, 12);
  assert.equal(one.stockV, 300, 'TL stock (sheet) not agent sum');
  assert.equal(one.net, 0); assert.equal(one.required, 300);
  assert.equal(one.priority, 'Low', 'TL cover 300 ÷ 12 = 25 days');
  assert.equal(tls.filter((t) => t.direct).length, 2, 'FF + GV direct groups');
  const gvTl = tls.find((t) => t.ch === 'gv' && !t.direct);
  assert.equal(gvTl.name, 'GV TL');
  assert.equal(gvTl.priority, 'High', 'GV TL has no stock but issuance → High by cover');
});

test('filters + sort + totals', () => {
  const all = rows();
  DP.state.ch = 'ff'; DP.state.type = 'managed'; DP.state.prio = 'all'; DP.state.need = 'all'; DP.state.tl = ''; DP.state.q = '';
  assert.deepEqual(all.filter((r) => DP.passes(r)).map((r) => r.name).sort(), ['Ravi Kumar', 'Sita Devi']);
  DP.state.type = 'all'; DP.state.prio = 'Medium';
  assert.deepEqual(all.filter((r) => DP.passes(r)).map((r) => r.name), ['Ravi Kumar']);
  DP.state.ch = 'all'; DP.state.prio = 'all'; DP.state.need = 'need';
  const need = DP.sortRows(all.filter((r) => DP.passes(r)), { key: 'net', dir: 'desc' });
  assert.deepEqual(need.map((r) => r.name).sort(), ['GV Ramesh', 'Ravi Kumar']);
  const t = DP.agg(need);
  assert.equal(t.net, 300); assert.equal(t.gross, 400);
  const byCover = DP.sortRows([...all, { ...all[0], name: 'Idle', cover: null }], { key: 'cover', dir: 'asc' });
  assert.equal(byCover[0].name, 'GV Ramesh'); assert.equal(byCover[byCover.length - 1].cover, null);
  DP.state.need = 'all'; DP.state.q = 'gv f';
  assert.deepEqual(all.filter((r) => DP.passes(r)).map((r) => r.name), ['GV Free']);
  DP.state.q = '';
});

test('table html: sortable headers, clickable rows, formula columns', () => {
  const list = DP.sortRows(rows(), { key: 'net', dir: 'desc' });
  const html = DP.tableHtml(list, 'agents');
  for (const s of ['data-dp-sort="net"', 'data-dp-sort="coverA"', 'data-dp-sort="coverB"', 'data-dp-open="', 'WITH stock', 'VC4 / VC20', 'VC5+', 'Last month', 'This month', '÷ 28 din', 'rate × 25 din', 'data-dp-tl="ff|TL One"']) assert.ok(html.includes(s), s);
  assert.doesNotMatch(html, /NaN|undefined/);
  assert.match(DP.kpiHtml(DP.agg(list), 'agents'), /data-dp-kpi="net"/);
});

test('class-wise stock summary: FF/GV split, class order, unmapped bucket', () => {
  const agents = DP.collectAgents();
  const mix = DP.classStockSummary(agents);
  assert.equal(mix.available, true);
  // Ravi 70 VC4 + 30 VC5 · Sita 500 VC4 · Direct Dev 10 VC4 · Source Review 0 · GV Ramesh 0 · GV Free 5 VC4
  assert.deepEqual(mix.items.map((c) => [c.name, c.total, c.ff, c.gv]), [
    ['VC4', 585, 580, 5],
    ['VC5', 30, 30, 0]
  ]);
  assert.equal(mix.stockTotal, 615);
  assert.equal(mix.unmapped, 0);
  const html = DP.classMixHtml(agents);
  assert.match(html, /Stock · class-wise/);
  assert.match(html, /VC4[\s\S]*585[\s\S]*FF 580[\s\S]*GV 5/);
  assert.match(html, /VC5[\s\S]*30[\s\S]*FF 30[\s\S]*GV 0/);
  assert.doesNotMatch(html, /NaN|undefined/);
});

test('class-wise stock summary: unmapped rows + TL aggregation + empty state', () => {
  const rowsList = [
    { kind: 'agent', ch: 'ff', stockClassAvailable: true, stockClasses: { VC4: 10 }, stock: { total: 14 } },
    { kind: 'agent', ch: 'gv', stockClassAvailable: true, stockClasses: { VC12: 6 }, stock: { total: 6 } },
    { kind: 'agent', ch: 'ff', stockClassAvailable: false, stock: { total: 9 } }
  ];
  const mix = DP.classStockSummary(rowsList);
  assert.deepEqual(mix.items.map((c) => [c.name, c.total, c.ff, c.gv]), [['VC4', 10, 10, 0], ['VC12', 6, 0, 6]]);
  assert.equal(mix.unmapped, 4, 'sheet total se kam class data → unmapped bucket');
  assert.match(DP.classMixHtml(rowsList), /Other[\s\S]*4[\s\S]*unmapped/);
  const tl = DP.classStockSummary([{ kind: 'tl', ch: 'ff', stockClassAvailable: true, stockClasses: { VC4: 2 }, stock: { total: 99 } }]);
  assert.equal(tl.unmapped, 0, 'TL sheet total alag hota hai — unmapped bucket nahi');
  const none = DP.classMixHtml([{ kind: 'agent', ch: 'ff', stockClassAvailable: false, stock: { total: 0 } }]);
  // Current UI is English; keep checking the actual missing-mapping explanation.
  assert.match(none, /no class columns in the source sheet/);
  assert.match(none, /VC4 · VC5 · VC6 · VC7 · VC12 · VC16/);
});

test('v3.125.256 — VC4/VC20 aur VC5+ ka alag cover: kisi ek group me kam cover ho to bhi High priority', () => {
  // VC5+ stock bahut, VC4 stock khatam → total cover theek lagta tha, par VC4 group High hona chahiye
  const r = { kind: 'agent', ch: 'gv', name: 'X', id: 'X1', tl: 'TL', direct: false, priority: '',
    cur: { vc4: 100, comm: 10, total: 110 }, last: { vc4: 100, comm: 10, total: 110 }, stock: { vc4: 5, comm: 400, total: 405 } };
  const c = DP.withCalc(r, 'total');
  assert.ok(c.coverA != null && c.coverA < 7, 'VC4/VC20 cover kam');
  assert.ok(c.coverB > 15, 'VC5+ cover zyada');
  assert.equal(c.priority, 'High');
  assert.ok(c.netA > 0 && c.netB === 0);
  assert.equal(c.net, c.netA + c.netB);
});

test('v3.125.257 — VC5+ ka cover 0 (stock 0) priority nahi banata', () => {
  const r = { kind: 'agent', ch: 'gv', name: 'Y', id: 'Y1', tl: 'TL', direct: false, priority: '',
    cur: { vc4: 50, comm: 5, total: 55 }, last: { vc4: 50, comm: 5, total: 55 }, stock: { vc4: 400, comm: 0, total: 400 } };
  const c = DP.withCalc(r, 'total');
  assert.equal(c.coverB, 0);
  assert.notEqual(c.priority, 'High');
});

test('v3.125.306: FF + GV agents ka mobile — table column + CSV (sirf admin / contacts permission)', () => {
  const gv = gvRows[0], ff = ffAgents[0];
  const prevAuth = FF.auth;
  gv.mobile = '9876543210'; ff.mobile = '9123456780';
  try {
    FF.auth = undefined;
    const noPerm = DP.collectAgents().map((r) => DP.withCalc(r, 'total'));
    assert.doesNotMatch(DP.tableHtml(noPerm, 'agents'), /9876543210|<span>Mobile/, 'permission nahi → mobile nahi');
    assert.equal(DP.csvRow(noPerm.find((r) => r.name === 'GV Ramesh'), 'agents')[DP.csvHead('agents').indexOf('Mobile')], '');
    FF.auth = { isAdmin: () => true, can: () => true };
    const list = DP.collectAgents().map((r) => DP.withCalc(r, 'total'));
    const html = DP.tableHtml(list, 'agents');
    assert.match(html, /<span>Mobile/);
    assert.match(html, /tel:9876543210/); assert.match(html, /tel:9123456780/);
    const head = DP.csvHead('agents');
    assert.equal(DP.csvRow(list.find((r) => r.name === 'GV Ramesh'), 'agents')[head.indexOf('Mobile')], '9876543210');
    assert.equal(DP.csvRow(list.find((r) => r.name === 'Ravi Kumar'), 'agents')[head.indexOf('Mobile')], '9123456780');
    // har row me utne hi cells jitne header (Mobile column se columns khiske nahi)
    const cols = (html.match(/<thead>[\s\S]*?<\/thead>/)[0].match(/<th\b/g) || []).length;
    const firstRow = html.match(/<tr class="dp2-row[\s\S]*?<\/tr>/)[0];
    assert.equal((firstRow.match(/<td\b/g) || []).length, cols);
    assert.equal((html.match(/<tfoot>[\s\S]*?<\/tfoot>/)[0].replace(/colspan="1"/g, '').match(/<td\b/g) || []).length, cols);
    assert.ok(DP.passes(list.find((r) => r.name === 'GV Ramesh')) !== undefined);
  } finally { FF.auth = prevAuth; delete gv.mobile; delete ff.mobile; }
});
