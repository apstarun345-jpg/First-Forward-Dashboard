/***************************************************************
 * FF REPORT SYNC — fills the "REPORT" tab with plain values
 *
 * Spreadsheet: 1ZHzmu7xtXl7trZDOXUbFmclJGffy98U4kz2QBSKsfwc (tab REPORT)
 *
 * Same idea as the GV REPORT sync: every column is worked out by this
 * script from the raw tabs (StockDataa, EIR, Payout, Biomatric Devices,
 * Sheet4, FF Stock, GV REPORT) and written as values. No heavy
 * COUNTIFS / IMPORTRANGE formulas, so the sheet opens fast and the
 * numbers never break.
 *
 *  - Agents: everyone holding FF stock (StockDataa) PLUS everyone who
 *    issued last month or this month (EIR) — new agents come in by
 *    themselves, agents with 0 stock but still issuing are not lost.
 *  - Months: same rule as the old formulas. The "current" month is the
 *    month of yesterday (EIR arrives one day late), so on the 1st the
 *    sheet still shows the month that just ended.
 *  - Every column keeps its old meaning (formula logic copied 1:1).
 *  - The old formulas are saved once as text in "REPORT · formulas
 *    backup" before the first write.
 *  - Row 1502 (totals, SUBTOTAL formulas) is kept. If agents ever pass
 *    1499, rows are inserted above the total row by themselves.
 *
 * Run once:  ffReportSetup()   → saves the backup, syncs, adds the
 *                                 hourly trigger (06:00–23:00 IST).
 * Any time:  ffReportSync()
 ***************************************************************/

var FFR = {
  SS_ID: '1ZHzmu7xtXl7trZDOXUbFmclJGffy98U4kz2QBSKsfwc',
  TAB: 'REPORT',
  BACKUP_TAB: 'REPORT · formulas backup',
  FIRST_ROW: 3,
  TOTAL_ROW: 1502,          // totals row at the start (moves down if rows are inserted)
  COLS: 77,                 // A..BY
  TZ: 'Asia/Kolkata',
  OFFICE_ID: '5845036',     // ApnaPayment office / GV master ID
  OFFICE_NAME: 'APNA PAYEMENT',
  AGENT_MASTER: { id: '1AQZC4i7-MdO1jMC3PS-sWZHrizzaJm7G-tLW81gBdjk', tab: 'Sheet4' },   // A new ID, B old ID, C name, D TL ID, E TL name, H mobile
  FF_STOCK: { id: '1IWQfXDDM67gtZdjM21_WfvN-tVRZz4GxA3DeOnHuGj4', tab: 'FF Stock' },     // B agent ID, L GV ID, N remark
  GV_REPORT: { id: '1LkYX746lGZQKhl5ueoKe3kYOo4SNtu47p5-jkVNUiBA', tab: 'GV REPORT', firstRow: 5 }
};

/** One-time: backup old formulas, first sync, hourly trigger. */
function ffReportSetup() {
  ffReportBackup_();
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'ffReportTick') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('ffReportTick').timeBased().everyHours(1).create();
  ffReportSync();
}

/** Hourly trigger: runs 06:00–23:00 IST only. */
function ffReportTick() {
  var h = Number(Utilities.formatDate(new Date(), FFR.TZ, 'H'));
  if (h < 6 || h > 23) return;
  ffReportSync();
}

/** Saves the current REPORT formulas once, as plain text (no recalculation). */
function ffReportBackup_() {
  var ss = SpreadsheetApp.openById(FFR.SS_ID);
  if (ss.getSheetByName(FFR.BACKUP_TAB)) return;
  var rep = ss.getSheetByName(FFR.TAB);
  var rng = rep.getRange(1, 1, rep.getLastRow(), rep.getLastColumn());
  var f = rng.getFormulas(), v = rng.getValues();
  var out = f.map(function (row, i) { return row.map(function (x, j) { return x ? "'" + x : v[i][j]; }); });
  var bk = ss.insertSheet(FFR.BACKUP_TAB);
  if (bk.getMaxColumns() < out[0].length) bk.insertColumnsAfter(bk.getMaxColumns(), out[0].length - bk.getMaxColumns());
  if (bk.getMaxRows() < out.length) bk.insertRowsAfter(bk.getMaxRows(), out.length - bk.getMaxRows());
  bk.getRange(1, 1, out.length, out[0].length).setValues(out);
  bk.getRange('A1').setNote('Old REPORT formulas saved as text on ' + Utilities.formatDate(new Date(), FFR.TZ, 'dd MMM yyyy, hh:mm a') + ' before FF Report Sync started writing values.');
}

/* ---------------- helpers ---------------- */
function ffId_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(Math.round(v));
  return String(v).trim().replace(/\.0+$/, '');
}
function ffDayKey_(v) {   // → 'yyyy-MM-dd' or ''
  if (!v) return '';
  if (Object.prototype.toString.call(v) === '[object Date]') return isNaN(v) ? '' : Utilities.formatDate(v, FFR.TZ, 'yyyy-MM-dd');
  var s = String(v).trim(), m;
  var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  if ((m = s.match(/^(\d{1,2})[-\/ ]([A-Za-z]{3,})[-\/ ](\d{4})/))) { var mo = MON[m[2].slice(0, 3).toLowerCase()]; if (mo) return m[3] + '-' + ('0' + mo).slice(-2) + '-' + ('0' + m[1]).slice(-2); }
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1] + '-' + m[2] + '-' + m[3];
  if ((m = s.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})/))) return m[3] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[1]).slice(-2);
  return '';
}
function ffHeaderCol_(headers, names, fallback) {   // 0-based column by header name
  var H = headers.map(function (h) { return String(h || '').trim().toUpperCase(); });
  for (var i = 0; i < names.length; i++) { var k = H.indexOf(names[i].toUpperCase()); if (k >= 0) return k; }
  return fallback;
}
function ffReadCol_(sh, col1, rows) { return rows > 0 ? sh.getRange(2, col1, rows, 1).getValues() : []; }
function ffPct_(cur, last, dayPassed, dimRep) {   // "▲ +12%" / "▼ -30%" like the old formula
  if (cur === 0) return '▼ -100%';
  if (last === 0) return '▲ +100%';
  var r = ((cur / Math.max(1, dayPassed)) * dimRep) / last - 1;
  var p = Math.round(r * 100);
  return r >= 0 ? '▲ +' + p + '%' : '▼ ' + p + '%';
}
function ffGrowth_(cur, last, dToday, dimToday, bothZero, notCur) {
  if (cur === 0 && last === 0) return bothZero;
  if (cur === 0) return notCur;
  if (last === 0) return '🚀 High Growth';
  var p = (cur / Math.max(1, dToday - 1)) * dimToday, r = p / last;
  return r < 0.5 ? '🔻 High De-Growth' : r < 0.8 ? ' De-Growth' : r < 1 ? '🟡 Slight Low' : r <= 1.2 ? '🟢 Growth' : '🚀 High Growth';
}
function ffLastActive_(lastDay, todayKey) {
  if (!lastDay) return 'Inactive In Month';
  var n = Math.max(0, Math.round((new Date(todayKey + 'T00:00:00Z') - new Date(lastDay + 'T00:00:00Z')) / 864e5) - 1);
  return n === 0 ? '🟢 Active' : n <= 3 ? '🟡 ' + n + ' days inactive' : '🔴 ' + n + ' days inactive';
}
function ffStockAlert_(stock, rate, required) {
  if (rate === 0) return '🔴 Risk';
  var d = stock / rate;
  return d > 70 ? '🔴 Over Stocked (>50 days)' : d > 50 ? '🟠 High Stock (25–35 days)' : d > 40 ? '🟡 Watch (12–20 days)' : d < 10 ? '✅ Stock Required' : d < 15 ? required : '🟢 Stock OK';
}
var ffBlank_ = function (n) { return n ? n : ''; };

/* ---------------- main ---------------- */
function ffReportSync() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) { Logger.log('FF Report sync already running.'); return; }
  try { ffReportSyncInner_(); } finally { lock.releaseLock(); }
}

function ffReportSyncInner_() {
  var t0 = Date.now(), lap = function (s) { Logger.log(s + ' · ' + Math.round((Date.now() - t0) / 1000) + 's'); };
  var ss = SpreadsheetApp.openById(FFR.SS_ID);
  var rep = ss.getSheetByName(FFR.TAB);
  if (!rep) throw new Error('REPORT tab not found');
  if (!ss.getSheetByName(FFR.BACKUP_TAB)) ffReportBackup_();

  // ---- dates (old formulas: TODAY()-1 decides the month) ----
  var now = new Date();
  var todayKey = Utilities.formatDate(now, FFR.TZ, 'yyyy-MM-dd');
  var yest = new Date(now.getTime() - 864e5);
  var yKey = Utilities.formatDate(yest, FFR.TZ, 'yyyy-MM-dd');
  var curYm = yKey.slice(0, 7);
  var cy = Number(curYm.slice(0, 4)), cm = Number(curYm.slice(5, 7));
  var lastYm = cm === 1 ? (cy - 1) + '-12' : cy + '-' + ('0' + (cm - 1)).slice(-2);
  var dayPassed = Number(yKey.slice(8, 10));                                     // DAY(TODAY()-1)
  var dimRep = new Date(Date.UTC(cy, cm, 0)).getUTCDate();                        // DAY(EOMONTH(TODAY()-1,0))
  var tY = Number(todayKey.slice(0, 4)), tM = Number(todayKey.slice(5, 7));
  var dToday = Number(todayKey.slice(8, 10));                                     // DAY(TODAY())
  var dimToday = new Date(Date.UTC(tY, tM, 0)).getUTCDate();                      // DAY(EOMONTH(TODAY(),0))
  var last7 = [];
  for (var k = 7; k >= 1; k--) last7.push(Utilities.formatDate(new Date(now.getTime() - k * 864e5), FFR.TZ, 'yyyy-MM-dd'));

  // ---- StockDataa: stock per agent and class ----
  var st = ss.getSheetByName('StockDataa');
  var stN = st.getLastRow() - 1;
  var stH = st.getRange(1, 1, 1, st.getLastColumn()).getValues()[0];
  var sId = ffHeaderCol_(stH, ['ID'], 0), sName = ffHeaderCol_(stH, ['Name'], 1), sCls = ffHeaderCol_(stH, ['TAG_CLASS'], 4);
  var sIdV = ffReadCol_(st, sId + 1, stN), sNameV = ffReadCol_(st, sName + 1, stN), sClsV = ffReadCol_(st, sCls + 1, stN);
  var stock = {}, names = {};
  for (var i = 0; i < stN; i++) {
    var id = ffId_(sIdV[i][0]); if (!id) continue;
    var c = ffId_(sClsV[i][0]);
    var o = stock[id] || (stock[id] = { 4: 0, 5: 0, 6: 0, 7: 0, 12: 0, 16: 0 });
    if (o[c] !== undefined) o[c]++;
    if (!names[id] && sNameV[i][0]) names[id] = String(sNameV[i][0]).trim();
  }
  lap('stock read');

  // ---- EIR: issuance (last month, current month, last 7 days) ----
  var eir = ss.getSheetByName('EIR');
  var eN = eir.getLastRow() - 1;
  var eH = eir.getRange(1, 1, 1, eir.getLastColumn()).getValues()[0];
  var cTvc = ffHeaderCol_(eH, ['TVC'], 2), cAg = ffHeaderCol_(eH, ['TAG_ISSUING_AGENT_ID'], 9), cAgN = ffHeaderCol_(eH, ['TAG_ISSUING_AGENT_NAME'], 11);
  var cDate = ffHeaderCol_(eH, ['ISSUE_DATE'], 26), cVrn = ffHeaderCol_(eH, ['VRN Type', 'VRN TYPE'], 50);
  var fromKey = lastYm + '-01';
  // read the date column once, then the other columns only from the first row that is in range (EIR is appended day by day)
  var eDateAll = ffReadCol_(eir, cDate + 1, eN), first = eN;
  for (var z = 0; z < eN; z++) { var dz = ffDayKey_(eDateAll[z][0]); if (dz && dz >= fromKey) { first = z; break; } }
  var part = eN - first;
  var rd = function (c0) { return part > 0 ? eir.getRange(2 + first, c0 + 1, part, 1).getValues() : []; };
  var eDate = eDateAll.slice(first), eAg = rd(cAg), eAgN = rd(cAgN), eTvc = rd(cTvc), eVrn = rd(cVrn);
  eN = part;
  var iss = {};   // id → { last:{4,n4}, cur:{4,5,6,7,12,16}, lastDays:{}, curDays:{}, wrong, day:{key:n}, lastActive }
  var eirRows = [];
  for (var r = 0; r < eN; r++) {
    var dk = ffDayKey_(eDate[r][0]);
    if (!dk || dk < fromKey || dk >= todayKey) continue;
    var a = ffId_(eAg[r][0]) || FFR.OFFICE_ID;                                     // old AU: blank agent = office
    var tvc = ffId_(eTvc[r][0]);
    var x = iss[a] || (iss[a] = { l4: 0, ln4: 0, cur: { 4: 0, 5: 0, 6: 0, 7: 0, 12: 0, 16: 0 }, lDays: {}, cDays: {}, wrong: 0, day: {}, la: '' });
    var ym = dk.slice(0, 7);
    if (ym === lastYm) { if (tvc === '4') x.l4++; else x.ln4++; x.lDays[dk] = 1; }
    if (ym === curYm) {
      if (x.cur[tvc] !== undefined) x.cur[tvc]++;
      x.cDays[dk] = 1;
      if (/^wron/i.test(String(eVrn[r][0] || ''))) x.wrong++;
      if (dk > x.la) x.la = dk;
    }
    x.day[dk] = (x.day[dk] || 0) + 1;
    if (!names[a] && eAgN[r][0]) names[a] = String(eAgN[r][0]).trim();
    eirRows.push([a, dk]);
  }
  lap('EIR read (' + eirRows.length + ' rows in range)');

  // ---- Sheet4 (agent master): old ID, TL, mobile ----
  var master = {};
  try {
    var m4 = SpreadsheetApp.openById(FFR.AGENT_MASTER.id).getSheetByName(FFR.AGENT_MASTER.tab);
    var mv = m4.getRange(2, 1, Math.max(1, m4.getLastRow() - 1), 8).getValues();
    mv.forEach(function (row) { var k = ffId_(row[0]); if (k && !master[k]) master[k] = { old: ffId_(row[1]), name: String(row[2] || '').trim(), tlId: ffId_(row[3]), tlName: String(row[4] || '').trim(), mobile: ffId_(row[7]) }; });
  } catch (e) { Logger.log('Sheet4 read failed: ' + e); }
  lap('Sheet4 read');

  // ---- FF Stock: GV ID where remark = DOUBLE MAP ----
  var gvId = {};
  try {
    var fs = SpreadsheetApp.openById(FFR.FF_STOCK.id).getSheetByName(FFR.FF_STOCK.tab);
    var fn = fs.getLastRow() - 1;
    var fB = ffReadCol_(fs, 2, fn), fL = ffReadCol_(fs, 12, fn), fNn = ffReadCol_(fs, 14, fn);
    for (var q = 0; q < fn; q++) { var ag = ffId_(fB[q][0]); if (ag && !gvId[ag] && String(fNn[q][0]).trim().toUpperCase() === 'DOUBLE MAP' && fL[q][0]) gvId[ag] = String(fL[q][0]).trim(); }
  } catch (e) { Logger.log('FF Stock read failed: ' + e); }
  lap('FF Stock read');

  // ---- GV REPORT (GV stock / issuance of the linked GV ID) ----
  var gvRep = {};
  try {
    var gs = SpreadsheetApp.openById(FFR.GV_REPORT.id).getSheetByName(FFR.GV_REPORT.tab);
    var gn = gs.getLastRow() - FFR.GV_REPORT.firstRow + 1;
    if (gn > 0) gs.getRange(FFR.GV_REPORT.firstRow, 1, gn, 38).getValues().forEach(function (row) {
      var k = String(row[1] || '').trim(); if (k) gvRep[k.toUpperCase()] = { vc4: row[7], nvc4: row[12], last: row[22], cur: row[37] };   // H, M, W, AL
    });
  } catch (e) { Logger.log('GV REPORT read failed: ' + e); }
  lap('GV REPORT read');

  // ---- Payout (commission rate, col AJ by agent ID in col B) and biometric list ----
  var payout = {};
  var pay = ss.getSheetByName('Payout');
  if (pay && pay.getLastRow() > 1) pay.getRange(1, 2, pay.getLastRow(), 35).getValues().forEach(function (row) { var k = ffId_(row[0]); if (k && payout[k] === undefined) payout[k] = (typeof row[34] === 'number' ? row[34] : (/^#/.test(String(row[34])) ? 0 : row[34])); });
  var bio = {};
  var bs = ss.getSheetByName('Biomatric Devices');
  if (bs && bs.getLastRow() > 0) bs.getRange(1, 1, bs.getLastRow(), 1).getValues().forEach(function (row) { var k = ffId_(row[0]); if (k) bio[k] = 1; });

  // ---- agent list: stock holders + issued last/current month; office first, then by name ----
  var ids = {};
  Object.keys(stock).forEach(function (k) { ids[k] = 1; });
  Object.keys(iss).forEach(function (k) { var x = iss[k]; if (x.l4 + x.ln4 + x.cur[4] + x.cur[5] + x.cur[6] + x.cur[7] + x.cur[12] + x.cur[16] > 0) ids[k] = 1; });
  var list = Object.keys(ids).map(function (id) {
    var s = stock[id] || { 4: 0, 5: 0, 6: 0, 7: 0, 12: 0, 16: 0 };
    var x = iss[id] || { l4: 0, ln4: 0, cur: { 4: 0, 5: 0, 6: 0, 7: 0, 12: 0, 16: 0 }, lDays: {}, cDays: {}, wrong: 0, day: {}, la: '' };
    var mm = master[id] || null, office = id === FFR.OFFICE_ID;
    var H = s[4], O = s[5] + s[6] + s[7] + s[12] + s[16];
    var X = x.l4, Y = x.ln4, AC = x.cur[4], AI = x.cur[5] + x.cur[6] + x.cur[7] + x.cur[12] + x.cur[16];
    return {
      id: id, office: office, name: names[id] || (mm && mm.name) || (office ? FFR.OFFICE_NAME : ''),
      A: office ? FFR.OFFICE_ID : (mm ? mm.old : 'NA'),
      E: office ? FFR.OFFICE_ID : (mm ? mm.tlId : 'NA'),
      F: office ? 'NA' : (mm ? mm.mobile : 'NA'), G: office ? 'NA' : (mm ? mm.tlName : 'NA'),
      s: s, H: H, O: O, N: H + O,
      W: Object.keys(x.lDays).length, X: X, Y: Y, Z: X + Y,
      wrong: x.wrong, AB: payout[id] !== undefined && payout[id] !== '' ? payout[id] : 0,
      cur: x.cur, AC: AC, AI: AI, AJ: AC + AI, AR: Object.keys(x.cDays).length, la: x.la, day: x.day,
      D: office ? '' : (gvId[id] || '')
    };
  });
  list.sort(function (a, b) { if (a.office !== b.office) return a.office ? -1 : 1; return String(a.name).toLowerCase() < String(b.name).toLowerCase() ? -1 : String(a.name).toLowerCase() > String(b.name).toLowerCase() ? 1 : 0; });

  // ---- TL sums (SUMIFS by TL ID in column E) + TL last active (EIR rows whose agent belongs to the TL) ----
  var tl = {};
  list.forEach(function (a) {
    if (a.E === 'NA' || a.E === 'N/A' || !a.E) return;
    var t = tl[a.E] || (tl[a.E] = { T: 0, U: 0, AZ: 0, BA: 0, BD: 0, BE: 0, BF: 0, la: '' });
    t.T += a.H; t.U += a.O; t.AZ += a.X; t.BA += a.Y; t.BD += a.AC; t.BE += a.AI; t.BF += a.AJ;
  });
  eirRows.forEach(function (er) {
    var tlId = er[0] === FFR.OFFICE_ID ? FFR.OFFICE_ID : (master[er[0]] && master[er[0]].tlId);
    if (tlId && tl[tlId] && er[1].slice(0, 7) === curYm && er[1] > tl[tlId].la) tl[tlId].la = er[1];
  });

  // ---- rows (A..BY = 77 columns, same order as the sheet) ----
  var out = list.map(function (a) {
    var t = tl[a.E] || { T: 0, U: 0, AZ: 0, BA: 0, BD: 0, BE: 0, BF: 0, la: '' };
    var T = t.T, U = t.U, V = T + U, BB = t.AZ + t.BA;
    var BG = t.BD / dayPassed, BH = t.BE / dayPassed, BI = t.BF / dayPassed;
    var P = Math.abs(BI) < 0.05 ? 0 : T / BI;
    var R = (a.G === 'APS' && a.AJ > 0 && a.N === 0) ? '🔴 High' : P === 0 ? '🟢 Low' : P < 10 ? '🔴 High' : P < 15 ? '🟡 Medium' : '🟢 Low';
    var AN = a.AJ / dayPassed, BN = AN;
    var BO = BN === 0 ? 0 : a.H / BN;
    var BQ = BH === 0 ? 0 : U / BH;
    var gv = a.D ? gvRep[a.D.toUpperCase()] : null;
    return [
      a.A, a.id, a.name, a.D, a.E, a.F, a.G,                                                  // A-G
      ffBlank_(a.s[4]), ffBlank_(a.s[5]), ffBlank_(a.s[6]), ffBlank_(a.s[7]), ffBlank_(a.s[12]), ffBlank_(a.s[16]), // H-M
      a.N, a.O, P, BI * 30, R, ffStockAlert_(T, BI, '🟣 Required Soon'),                       // N-S
      T, U, V,                                                                                // T-V
      a.W, a.X, a.Y, a.Z, a.wrong ? a.wrong : '0', a.AB,                                      // W-AB
      ffBlank_(a.cur[4]), ffBlank_(a.cur[5]), ffBlank_(a.cur[6]), ffBlank_(a.cur[7]), ffBlank_(a.cur[12]), ffBlank_(a.cur[16]), // AC-AH
      a.AI, a.AJ, AN * dimToday, a.AR ? a.AC / a.AR : 0, a.AR ? a.AI / a.AR : 0, AN,           // AI-AN
      ffPct_(a.AJ, a.Z, dayPassed, dimRep), ffLastActive_(a.la, todayKey),                     // AO-AP
      ffGrowth_(a.AJ, a.Z, dToday, dimToday, 'Inactive By 2 Month', '🔴 Inactive In Current Month'), // AQ
      a.AR                                                                                    // AR
    ].concat(last7.map(function (d) { return a.day[d] || 0; }))                               // AS-AY
     .concat([
      t.AZ, t.BA, BB, BB / 28,                                                                // AZ-BC
      t.BD, t.BE, t.BF, BG, BH, BI,                                                           // BD-BI
      ffPct_(t.BF, BB, dayPassed, dimRep), ffLastActive_(t.la, todayKey),                     // BJ-BK
      ffGrowth_(t.BF, BB, dToday, dimToday, '🔴 Inactive', '🔴 Inactive In Current Month'),   // BL
      BI * dimRep, BN, BO,                                                                    // BM-BO
      BO === 0 ? '🟢 Low' : BO < 10 ? '🔴 High' : BO < 15 ? '🟡 Medium' : '🟢 Low',           // BP
      BQ, BG * 15,                                                                            // BQ-BR
      BQ === 0 ? '🟢 Low' : BQ < 15 ? '🔴 High' : BQ < 25 ? '🟡 Medium' : '🟢 Low',           // BS
      ffStockAlert_(U, BH, '✅ Required Soon'),                                                // BT
      bio[a.A] ? 'YES' : 'NO',                                                                // BU
      gv ? gv.vc4 : '', gv ? gv.nvc4 : '', gv ? gv.last : '', gv ? gv.cur : ''                // BV-BY
    ]);
  });
  lap('rows built: ' + out.length);

  // ---- make room above the total row if needed ----
  var totalRow = FFR.TOTAL_ROW;
  var tf = rep.createTextFinder('=SUBTOTAL(109,H3:H').matchFormulaText(true).findNext();
  if (tf) totalRow = tf.getRow();
  var room = totalRow - FFR.FIRST_ROW;
  if (out.length > room) { rep.insertRowsBefore(totalRow, out.length - room + 20); totalRow += out.length - room + 20; room = totalRow - FFR.FIRST_ROW; }

  // ---- write ----
  rep.getRange(FFR.FIRST_ROW, 1, room, FFR.COLS).clearContent();
  if (out.length) rep.getRange(FFR.FIRST_ROW, 1, out.length, FFR.COLS).setValues(out);
  var mLast = Utilities.formatDate(new Date(Date.UTC(cm === 1 ? cy - 1 : cy, (cm === 1 ? 12 : cm - 1) - 1, 15)), 'UTC', 'MMMM');
  var mCur = Utilities.formatDate(new Date(Date.UTC(cy, cm - 1, 15)), 'UTC', 'MMMM');
  rep.getRange('W1').setValue('Agent Performance In - ' + mLast);
  rep.getRange('AA1').setValue('Agent Performance In - ' + mCur);
  rep.getRange(2, 45, 1, 7).setValues([last7.map(function (d) { return new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))); })]);  // AS2:AY2
  rep.getRange('A1').setNote('Auto-synced ' + Utilities.formatDate(now, FFR.TZ, 'dd MMM yyyy, hh:mm a') + ' · ' + out.length + ' agents · current month ' + mCur + ' (till ' + yKey + ') · from StockDataa + EIR + Sheet4 + Payout');
  SpreadsheetApp.flush();
  lap('written');
}
