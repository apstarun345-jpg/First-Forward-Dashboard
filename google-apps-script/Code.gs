/**
 * ApnaPayment / First Forward Dashboard — permanent storage in Google Sheets.
 *
 * Users, settings, sessions, password-reset requests and notifications are saved in a hidden
 * tab "APP_STORAGE" of the spreadsheet this script is attached to. Data arrives ALREADY ENCRYPTED
 * by the dashboard server, so the cells only contain unreadable text. Do not edit that tab by hand.
 *
 * v3.58 — "Could not save users/notify" fix + easy debugging:
 *   • SECRET AUTO-SETUP (TOFU): agar Script Property APPS_SCRIPT_SECRET abhi set NAHI hai, to
 *     pehli hi server call ka secret (>=16 chars) yahan save ho jata hai — setAppSecretOnce()
 *     bhoolne par bhi save fail nahi hota. (Secret set hone ke BAAD mismatch par pehle jaisa
 *     'unauthorized' hi milta hai — security same rehti hai.)
 *   • WRITE VERIFY: har 'write' ke baad script row ko dobara padh kar confirm karta hai ki data
 *     sach me sheet me utar gaya (response me verified:true) — "save not confirmed" ab sirf
 *     real failure par aayega.
 *   • BUSY RETRY: lock busy hone par script khud thoda ruk kar dobara koshish karta hai, aur
 *     dashboard server bhi 'busy' par ab retry karta hai.
 *   • checkSetup(): editor me ▶ Run karo — poori setup checklist (secret, tabs, mail permission)
 *     Logger me mil jaati hai. Browser me /exec URL kholne par bhi ab status dikhta hai
 *     (secretSet, storage rows, history rows — koi secret leak nahi hota).
 *   ⚠️ Paste karne ke baad: Deploy → Manage deployments → ✏️ Edit → Version: "New version" →
 *   Deploy — nahi to purana code hi chalta rehta hai!
 *
 * v3.48 — history recovery. The dashboard can now LIST the encrypted saves in APP_STORAGE_HISTORY
 * (action 'history') and bring an older save back (Settings → ☁️ Storage & backup → ⏪ Recovery).
 * Still ciphertext-only: this script never decrypts anything. You MUST paste this file and deploy a
 * NEW VERSION to use recovery — see RECOVERY.md.
 *
 * v3.28 — encrypted APP_STORAGE history backup added. Before any users/settings/sessions/reset/notify record is overwritten, the previous encrypted record is copied to APP_STORAGE_HISTORY. This never decrypts or exposes passwords.
 *
 * v3.27 — tag requests ab kisi BHI Google Sheet me ja sakti hain: dashboard sheet ka link/ID bhejta
 * hai aur ye script SpreadsheetApp.openById() se usi sheet me rows append karta hai (us sheet par
 * is Google account ka edit access hona chahiye). Purane deployments me sirf 'ping'/'appendrows'
 * the — naye 'sheettest' action + openById ke liye ye code dobara paste karke
 * Deploy → Manage deployments → Edit → Version: "New version" → Deploy karo.
 *
 * SETUP (one time, ~5 minutes) — see STORAGE_SETUP.md in the repository:
 *  1. Open the Google Sheet (a new private sheet is best) → Extensions → Apps Script.
 *  2. Delete the sample code, paste this whole file, and set SECRET below to a long random value
 *     (at least 16 characters, e.g. 32 random letters/numbers). Save.
 *  3. Deploy → New deployment → type "Web app" → Execute as: Me → Who has access: Anyone → Deploy.
 *     Allow the permissions. Copy the Web app URL (ends with /exec).
 *  4. Render → your service → Environment: add
 *        APPS_SCRIPT_URL    = <the /exec URL>
 *        APPS_SCRIPT_SECRET = <the same SECRET as below>
 *     Save → Render redeploys. /api/health will show storage.backend = "appsscript".
 *
 * NEVER change SECRET after data is saved (the old records could no longer be decrypted).
 */
// 🔐 Secret is kept in Apps Script Script Properties, NOT in GitHub.
// Set it once by running setAppSecretOnce('YOUR_SECRET') in the Apps Script editor.
function appSecret_() {
  return String(PropertiesService.getScriptProperties().getProperty('APPS_SCRIPT_SECRET') || '').trim();
}

// Final production targets supplied for this dashboard.
const DASHBOARD_BASE_URL = 'https://first-forward-dashboard.onrender.com';
const GV_SPREADSHEET_ID = String(PropertiesService.getScriptProperties().getProperty('GV_SPREADSHEET_ID') || '').trim();
const GV_SHEET_NAME = String(PropertiesService.getScriptProperties().getProperty('GV_SHEET_NAME') || 'GV Master').trim();
const TAG_REQUEST_SPREADSHEET_ID = '13eyCSDnXysQM-nWymBE5yPeKw8fnbVCY-hCTqJSPUsM';
const TAG_REQUEST_DEFAULT_TAB = 'Tag Requests';

// 📋 Tag Request column/order settings.
// Dashboard Admin Settings may send body.columnOrder as an array of header names,
// e.g. ['Name', 'Agent ID', 'Date', 'Mobile', 'Address'].
// Any selected columns not mentioned in columnOrder are kept after the requested order.
// These are server-side fallbacks only; dashboard/admin settings can override them per request.
const TAG_REQUEST_DEFAULT_COLUMN_ORDER = ['Name', 'Agent ID', 'Date'];
const TAG_REQUEST_DEFAULT_AGENT_COLUMN = 'Agent Name';
const TAG_REQUEST_SPACER_DEFAULT = true;
const TAG_REQUEST_COLUMN_ORDER_PROPERTY = 'TAG_REQUEST_COLUMN_ORDER';
const TAG_REQUEST_AGENT_COLUMN_PROPERTY = 'TAG_REQUEST_AGENT_COLUMN';
const TAB = 'APP_STORAGE';
const CHUNK = 45000; // a Google Sheets cell holds max 50,000 characters
const KINDS = ['users', 'sessions', 'settings', 'resets', 'notify'];
const HISTORY_TAB = 'APP_STORAGE_HISTORY';
const HISTORY_MAX_ROWS = 30; // 30 snapshots tak — sheet size limit se bachao (live data APP_STORAGE me alag rehta hai, history sirf purane backup copies hain)
const CODE_VERSION = 'v3.90';

/** Run this ONCE from the Apps Script editor (▶ Run) to grant the "send email" permission. */
function authorizeMail() { Logger.log('Mail quota left today: ' + MailApp.getRemainingDailyQuota()); }

/**
 * 🩺 Editor me ▶ Run karo — poori setup checklist Logger (View → Logs / Execution log) me aati hai.
 * "Could not save … to Google Sheets" dikhe to SABSE PEHLE yahi chalao.
 */
function checkSetup() {
  var lines = ['— ApnaPayment storage checkSetup (' + CODE_VERSION + ') —'];
  var secret = appSecret_();
  lines.push(secret.length >= 16
    ? '✅ APPS_SCRIPT_SECRET set hai (' + secret.length + ' characters). Render ke APPS_SCRIPT_SECRET se EXACT same hona chahiye.'
    : '⚠️ APPS_SCRIPT_SECRET abhi set NAHI hai — ya to setAppSecretOnce(\'...\') chalao, ya kuch mat karo: server ki PEHLI call par ye khud save ho jayega (auto-setup).');
  try {
    var ss = SpreadsheetApp.getActive();
    lines.push('✅ Script is spreadsheet se bandha hai: "' + ss.getName() + '"');
    if (ss.getSheetByName('EIR') || ss.getSheetByName('StockDataa')) {
      lines.push('⚠️ WARNING: Ye Apps Script First Forward ki MAIN business sheet ("' + ss.getName() + '") me laga hai!');
      lines.push('   Main business sheet me bohot zyada rows (60,000+ EIR, 100,000+ StockDataa) hoti hain,');
      lines.push('   jisse Google "The document cannot be modified. Perhaps it has grown too large" error deta hai.');
      lines.push('   👉 FIX: Hamesha ek NAYI, ALAG private Google Sheet banayein aur Apps Script usme deploy karein.');
    }
    var sh = ss.getSheetByName(TAB);
    lines.push(sh
      ? '✅ ' + TAB + ' tab maujood hai (' + Math.max(0, sh.getLastRow() - 1) + ' records).'
      : 'ℹ️ ' + TAB + ' tab abhi nahi hai — pehli save par apne aap ban jayega.');
    var h = ss.getSheetByName(HISTORY_TAB);
    lines.push(h ? '✅ ' + HISTORY_TAB + ' me ' + Math.max(0, h.getLastRow() - 1) + ' purani saves hain.' : 'ℹ️ ' + HISTORY_TAB + ' pehli overwrite par banega.');
  } catch (e) {
    lines.push('❌ Spreadsheet access error: ' + String(e && e.message || e));
  }
  try { lines.push('✅ Mail permission OK — aaj ka quota: ' + MailApp.getRemainingDailyQuota()); }
  catch (e) { lines.push('⚠️ Mail permission missing — authorizeMail() chala kar Allow karo (OTP/digest emails ke liye).'); }
  lines.push('ℹ️ Code paste karne ke baad: Deploy → Manage deployments → ✏️ Edit → Version: "New version" → Deploy. /exec URL wahi rehta hai.');
  lines.push('ℹ️ Web app settings: Execute as: Me · Who has access: Anyone.');
  var out = lines.join('\n');
  Logger.log('\n' + out);
  return out;
}

/**
 * 🧹 "The document cannot be modified. Perhaps it has grown too large" fix:
 * Editor me ye function chuno aur ▶ Run dabao.
 * Ye APP_STORAGE_HISTORY tab ko clean/trim karta hai aur empty rows/columns hatata hai.
 */
function cleanStorageHistory() {
  var ss = SpreadsheetApp.getActive();
  var log = [];
  try {
    var h = ss.getSheetByName(HISTORY_TAB);
    if (h) {
      var last = h.getLastRow();
      if (last > 20) {
        h.deleteRows(2, last - 20);
        log.push('APP_STORAGE_HISTORY trimmed to latest 20 rows.');
      } else {
        log.push('APP_STORAGE_HISTORY already has only ' + Math.max(0, last - 1) + ' rows.');
      }
    }
    var sh = ss.getSheetByName(TAB);
    if (sh) {
      if (sh.getMaxRows() > 20) {
        sh.deleteRows(21, sh.getMaxRows() - 20);
        log.push('APP_STORAGE unused rows deleted.');
      }
      if (sh.getMaxColumns() > 15) {
        sh.deleteColumns(16, sh.getMaxColumns() - 15);
        log.push('APP_STORAGE unused columns deleted.');
      }
    }
  } catch (e) {
    log.push('cleanStorageHistory error: ' + (e && e.message || e));
  }
  var msg = log.join('\n');
  Logger.log(msg);
  return msg;
}

/**
 * 🔐 Run ONCE after pasting this file. Do NOT put the secret into GitHub.
 * Example: setAppSecretOnce('your-secret-here');
 */
function setAppSecretOnce(secret) {
  secret = String(secret || '').trim();
  if (secret.length < 16) throw new Error('Secret must be at least 16 characters.');
  PropertiesService.getScriptProperties().setProperty('APPS_SCRIPT_SECRET', secret);
  Logger.log('APPS_SCRIPT_SECRET saved in Script Properties.');
  return 'OK';
}
/**
 * 📡 INSTANT GV MASTER EDIT → SERVER SNAPSHOT → PHONE PUSH
 *
 * Configure the dashboard URL + GV spreadsheet ID, then run setupInstantSheetPush() once.
 * This project can be bound to APP_STORAGE and still watch the separate GV spreadsheet: the
 * account executing this script must have Editor access to that GV spreadsheet.
 * The server verifies the edit by re-reading its live GV Master feed before it sends an alert.
 * Its 15-second server poll remains the fallback for imports, formulas and API/script writes that
 * do not fire Google Sheets onEdit triggers.
 */
function setDashboardPushUrl(url, spreadsheetId, sheetName) {
  url = String(url || '').trim().replace(/\/+$/, '');
  if (!/^https:\/\//i.test(url) || !/\/api\/push\/sheet-update$/i.test(url)) {
    throw new Error('Dashboard URL should end with /api/push/sheet-update and use HTTPS.');
  }
  var props = PropertiesService.getScriptProperties();
  props.setProperty('DASHBOARD_PUSH_URL', url);
  if (spreadsheetId) props.setProperty('DASHBOARD_PUSH_SPREADSHEET_ID', String(spreadsheetId).trim());
  else props.deleteProperty('DASHBOARD_PUSH_SPREADSHEET_ID');
  props.setProperty('DASHBOARD_PUSH_SHEET_NAME', String(sheetName || 'GV Master').trim());
  Logger.log('Dashboard push URL and GV source saved.');
  return url;
}

/** Edit the three placeholders, run this once, then keep/remove this helper as preferred. */
function configureInstantGvPushOnce() {
  if (!GV_SPREADSHEET_ID) throw new Error('GV_SPREADSHEET_ID Script Property missing. Run setGvSourceOnce(gvSpreadsheetId, "GV Master") first.');
  setDashboardPushUrl(DASHBOARD_BASE_URL + '/api/push/sheet-update', GV_SPREADSHEET_ID, GV_SHEET_NAME);
  return setupInstantSheetPush();
}

/** Optional: configure the separate GV Master source for instant edit push. */
function setGvSourceOnce(spreadsheetId, sheetName) {
  spreadsheetId = String(spreadsheetId || '').trim();
  sheetName = String(sheetName || 'GV Master').trim();
  if (!spreadsheetId) throw new Error('GV spreadsheet ID required.');
  PropertiesService.getScriptProperties().setProperty('GV_SPREADSHEET_ID', spreadsheetId);
  PropertiesService.getScriptProperties().setProperty('GV_SHEET_NAME', sheetName);
  Logger.log('GV source saved: ' + spreadsheetId + ' / ' + sheetName);
  return 'OK';
}

function setupInstantSheetPush() {
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('DASHBOARD_PUSH_URL');
  if (!url) throw new Error('First configure setDashboardPushUrl(url, gvSpreadsheetId, "GV Master").');
  var spreadsheetId = props.getProperty('DASHBOARD_PUSH_SPREADSHEET_ID');
  var sheetName = props.getProperty('DASHBOARD_PUSH_SHEET_NAME') || 'GV Master';
  var ss = spreadsheetId ? SpreadsheetApp.openById(spreadsheetId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('GV spreadsheet nahi mila — setDashboardPushUrl me uska spreadsheet ID do.');
  if (!ss.getSheetByName(sheetName)) throw new Error('GV tab "' + sheetName + '" is spreadsheet me nahi mila.');
  // Replace any prior trigger for this handler, including one installed on the storage workbook.
  ScriptApp.getProjectTriggers().forEach(function(trigger) {
    if (trigger.getHandlerFunction() === 'instantSheetEditPush') ScriptApp.deleteTrigger(trigger);
  });
  ScriptApp.newTrigger('instantSheetEditPush').forSpreadsheet(ss).onEdit().create();
  Logger.log('Instant GV edit push installed: ' + ss.getName() + ' → ' + sheetName);
  return 'OK';
}

function instantSheetEditPush(e) {
  try {
    if (!e || !e.range) return;
    var props = PropertiesService.getScriptProperties();
    var url = props.getProperty('DASHBOARD_PUSH_URL');
    if (!url) return;
    var range = e.range;
    var sheet = range.getSheet();
    var sheetName = props.getProperty('DASHBOARD_PUSH_SHEET_NAME') || 'GV Master';
    if (sheet.getName() !== sheetName) return;
    var source = e.source || sheet.getParent();
    var spreadsheetId = source && source.getId ? source.getId() : '';
    var configuredId = props.getProperty('DASHBOARD_PUSH_SPREADSHEET_ID') || '';
    if (configuredId && spreadsheetId !== configuredId) return;
    var numRows = range.getNumRows();
    var numCols = range.getNumColumns();
    var payload = {
      secret: appSecret_(),
      title: 'GV Partner live update',
      sheet: sheetName,
      spreadsheetId: spreadsheetId,
      range: range.getA1Notation(),
      changed: numRows === 1 && numCols === 1 ? 'Cell updated' : numRows + ' rows × ' + numCols + ' columns updated',
      editor: (e.user && e.user.getEmail) ? e.user.getEmail() : '',
      at: new Date().toISOString()
    };
    var response = UrlFetchApp.fetch(url, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    var code = response.getResponseCode();
    if (code < 200 || code >= 300) {
      console.error('GV live push webhook HTTP ' + code + ': ' + String(response.getContentText() || '').slice(0, 300));
    }
  } catch (err) {
    console.error('instantSheetEditPush:', err && err.message || err);
  }
}

function doGet() {
  // 🩺 Browser me /exec URL kholo → ye status dikhta hai (koi secret/ciphertext leak nahi hota).
  var out = { ok: true, service: 'apnapayment-storage', version: CODE_VERSION, time: new Date().toISOString(), note: 'Storage is working if you can see this. Saves happen via POST only.' };
  try {
    out.secretSet = appSecret_().length >= 16;
    if (!out.secretSet) out.hint = 'Secret abhi set nahi — server ki pehli call par auto-set hoga, ya editor me setAppSecretOnce(\'...\') chalao.';
  } catch (e) { out.secretSet = false; }
  try {
    var ss = SpreadsheetApp.getActive();
    out.spreadsheet = ss.getName();
    var sh = ss.getSheetByName(TAB);
    out.storageTab = !!sh;
    if (sh && sh.getLastRow() >= 2) {
      var meta = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
      out.records = meta
        .filter(function (r) { return KINDS.indexOf(String(r[0] || '')) >= 0; })
        .map(function (r) { return { kind: String(r[0]), updatedAt: String(r[2] || ''), chunks: Number(r[3]) || 0 }; });
    }
    var h = ss.getSheetByName(HISTORY_TAB);
    out.historyRows = h ? Math.max(0, h.getLastRow() - 1) : 0;
  } catch (e) { out.sheetError = String(e && e.message || e); }
  try { out.mailQuota = MailApp.getRemainingDailyQuota(); } catch (e) { out.mailQuota = 'permission missing — run authorizeMail()'; }
  return json_(out);
}

function doPost(e) {
  let body;
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, error: 'invalid JSON' }); }
  let SECRET = appSecret_();
  if (!SECRET || SECRET.length < 16) {
    // 🔓 v3.58 AUTO-SETUP (trust-on-first-use): secret abhi set nahi hai, isliye pehli authorized
    // call ka secret yahan save kar lo — setAppSecretOnce() bhoolne par bhi saves fail nahi hote.
    // Ek baar set hone ke baad mismatch par hamesha 'unauthorized' hi milta hai.
    const candidate = String(body.secret || '').trim();
    if (candidate.length >= 16) {
      PropertiesService.getScriptProperties().setProperty('APPS_SCRIPT_SECRET', candidate);
      SECRET = candidate;
      console.log('APPS_SCRIPT_SECRET was empty — saved from the first authorized call (auto-setup).');
    } else {
      return json_({ ok: false, error: 'APPS_SCRIPT_SECRET missing — run setAppSecretOnce(secret) once (or simply retry: the first server call sets it automatically), then deploy a new version.' });
    }
  }
  if (body.secret !== SECRET) return json_({ ok: false, error: 'unauthorized (secret mismatch) — Render env APPS_SCRIPT_SECRET aur yahan Script Property APPS_SCRIPT_SECRET exact same hone chahiye. Editor me checkSetup() chalao.' });

  // 💰 v3.76 — readtab: poora tab ek call me (READ-ONLY, isliye LOCK NAHI — storage writes ko nahi rokta).
  // Payout payslip (APN / FNF sheets) ke liye. body: { spreadsheetId, tab, maxRows?, maxCols? }
  if (body.action === 'readtab') {
    try {
      var ssT = target_(body.spreadsheetId);
      var shT = ssT.getSheetByName(String(body.tab || '').slice(0, 80));
      if (!shT) return json_({ ok: false, error: 'Tab "' + body.tab + '" is sheet me nahi mila.' });
      var lrT = Math.min(shT.getLastRow(), Math.max(1, Number(body.maxRows) || 6000));
      var lcT = Math.min(shT.getLastColumn(), Math.max(1, Number(body.maxCols) || 120));
      if (lrT < 1 || lcT < 1) return json_({ ok: true, values: [], tab: body.tab });
      var valsT = shT.getRange(1, 1, lrT, lcT).getValues().map(function (r) {
        return r.map(function (v) {
          if (v === null || v === undefined) return '';
          if (typeof v === 'number') return (Math.floor(v) === v && Math.abs(v) < 1e21) ? Utilities.formatString('%.0f', v) : String(v);
          if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
          return String(v);
        });
      });
      return json_({ ok: true, values: valsT, tab: body.tab, spreadsheet: ssT.getName() });
    } catch (errT) { return json_({ ok: false, error: String(errT && errT.message || errT) }); }
  }

  // 💰 v3.77 — readmatch: sirf matching rows (READ-ONLY, LOCK NAHI). Server ki memory bachane ke liye — poora tab
  // Render par nahi aata. body: { spreadsheetId, tab, keys:[A-Z0-9 normalized], keyCols?:8, headerRows?:6, maxCols? }
  // Ek row tab match jab pehle keyCols columns me se kisi cell ka normalized text keys me ho.
  if (body.action === 'readmatch') {
    try {
      var ssM = target_(body.spreadsheetId);
      var shM = ssM.getSheetByName(String(body.tab || '').slice(0, 80));
      if (!shM) return json_({ ok: false, error: 'Tab "' + body.tab + '" is sheet me nahi mila.' });
      var lrM = shM.getLastRow(), lcM = Math.min(shM.getLastColumn(), Math.max(1, Number(body.maxCols) || 120));
      if (lrM < 1 || lcM < 1) return json_({ ok: true, head: [], rows: [] });
      var keysM = {}; (Array.isArray(body.keys) ? body.keys : []).slice(0, 60).forEach(function (k) { var t = String(k || ''); if (t.length >= 3) keysM[t] = 1; });
      var kc = Math.min(lcM, Math.max(1, Number(body.keyCols) || 8)), hr = Math.min(lrM, Math.max(1, Number(body.headerRows) || 6));
      var fmtM = function (v) {
        if (v === null || v === undefined) return '';
        if (typeof v === 'number') return (Math.floor(v) === v && Math.abs(v) < 1e21) ? Utilities.formatString('%.0f', v) : String(v);
        if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        return String(v);
      };
      var normM = function (v) { var t = String(v == null ? '' : fmtM(v)).toUpperCase().replace(/[^A-Z0-9]/g, ''); return /^\d+$/.test(t) ? t.replace(/^0+/, '') : t; };
      var allM = shM.getRange(1, 1, lrM, lcM).getValues();
      var outM = [];
      for (var i = hr; i < allM.length && outM.length < 400; i++) {
        var rM = allM[i];
        for (var j = 0; j < kc; j++) { if (keysM[normM(rM[j])]) { outM.push(rM.map(fmtM)); break; } }
      }
      return json_({ ok: true, head: allM.slice(0, hr).map(function (r) { return r.map(fmtM); }), rows: outM, tab: body.tab });
    } catch (errM) { return json_({ ok: false, error: String(errM && errM.message || errM) }); }
  }

  // 📞 v3.78 — readcols: chune hue columns (READ-ONLY, LOCK NAHI) + pehle column par dedupe (pehli row jeetti hai).
  // Bade transaction tabs (70k rows) se agent → mobile list bina lock ke, chhota response. body: { spreadsheetId, tab, columns:['A','L'], startRow }
  if (body.action === 'readcols') {
    try {
      var ssC = target_(body.spreadsheetId);
      var shC = ssC.getSheetByName(String(body.tab || '').slice(0, 80));
      if (!shC) return json_({ ok: false, error: 'Tab "' + body.tab + '" is sheet me nahi mila.' });
      var colsC = (Array.isArray(body.columns) ? body.columns : []).map(function (c) { return colIndex_(c); }).filter(function (n) { return n > 0; }).slice(0, 8);
      if (!colsC.length) return json_({ ok: false, error: 'columns required' });
      var startC = Math.max(1, Number(body.startRow) || 1), lastC = shC.getLastRow();
      if (lastC < startC) return json_({ ok: true, rows: [] });
      var vals = shC.getRange(startC, 1, lastC - startC + 1, Math.max.apply(null, colsC)).getValues();
      var seenC = {}, outC = [];
      for (var i = 0; i < vals.length; i++) {
        var row = colsC.map(function (ci) { var v = vals[i][ci - 1]; if (v === null || v === undefined) return ''; if (typeof v === 'number') return (Math.floor(v) === v && Math.abs(v) < 1e21) ? Utilities.formatString('%.0f', v) : String(v); if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd'); return String(v); });
        var k = String(row[0] || '').trim().toUpperCase();
        if (!k || seenC[k]) continue;
        seenC[k] = 1; outC.push(row);
      }
      return json_({ ok: true, rows: outC, scanned: vals.length });
    } catch (errC) { return json_({ ok: false, error: String(errC && errC.message || errC) }); }
  }

  // 📧 Mail relay (HTTPS) — Render free blocks SMTP ports, so the dashboard can send its emails
  // (login OTP, daily digest, champion certificates, test mail) THROUGH this script via Gmail.
  // First time: after pasting this code, run any function once (e.g. authorizeMail) OR redeploy
  // as "New version" and click Allow when Google asks for the "send email" permission.
  if (body.action === 'mailping') {
    try { var al = []; try { al = GmailApp.getAliases(); } catch (e0) {} return json_({ ok: true, quota: MailApp.getRemainingDailyQuota(), account: Session.getEffectiveUser().getEmail(), aliases: al }); }
    catch (err) { return json_({ ok: false, error: 'mail permission missing — Deploy → Manage deployments → Edit → New version, then Allow email permission (' + String(err && err.message || err) + ')' }); }
  }
  // 📨 Agents Complaints Summary (v3.112) — bank complaint mails ko Gmail se padho (READ-ONLY, kuch delete/send nahi hota).
  // body: { query: 'subject:("POS Related-Request") after:2026/10/01', start: 0, max: 100 }
  // Thread-wise data deta hai; dashboard server status/table khud nikalta hai. Pehli baar: Deploy → New version → Allow (Gmail read).
  if (body.action === 'complaints') {
    try {
      const q = String(body.query || '').slice(0, 600);
      if (!q) return json_({ ok: false, error: 'query missing' });
      const start = Math.max(0, Number(body.start) || 0), max = Math.min(100, Math.max(1, Number(body.max) || 100));
      const me = [Session.getEffectiveUser().getEmail()];
      try { GmailApp.getAliases().forEach(function (a) { me.push(a); }); } catch (e) {}
      const threads = GmailApp.search(q, start, max);
      const out = threads.map(function (th) {
        const msgs = th.getMessages().slice(0, 25).map(function (m, i) {
          let html = '';
          if (i === 0) { html = String(m.getBody() || ''); if (!/<table/i.test(html)) html = ''; else if (html.length > 90000) html = html.slice(0, 90000); }
          return { id: m.getId(), from: m.getFrom(), date: m.getDate().getTime(), plain: String(m.getPlainBody() || '').slice(0, 3000), html: html };
        });
        return { id: th.getId(), subject: th.getFirstMessageSubject(), messages: msgs };
      });
      return json_({ ok: true, me: me, threads: out, more: threads.length === max });
    } catch (err) {
      return json_({ ok: false, error: 'Gmail read permission missing — editor me authorizeComplaints() ek baar Run karo, phir Deploy → Manage deployments → Edit → New version → Deploy (' + String(err && err.message || err) + ')' });
    }
  }
  // 📎 Complaint mail ki attachments / screenshots (sirf pehli mail) — dashboard mail bhejte waqt maangta hai.
  // body: { threadId } → { ok, files: [{ name, type, size, b64 }] } (chhote signature icons skip, max 6 files / ~12 MB)
  if (body.action === 'complaintfiles') {
    try {
      const th = GmailApp.getThreadById(String(body.threadId || ''));
      if (!th) return json_({ ok: true, files: [] });
      const msg = th.getMessages()[0];
      const files = [];
      let total = 0;
      msg.getAttachments({ includeInlineImages: true, includeAttachments: true }).forEach(function (a) {
        const size = a.getBytes().length;
        const type = a.getContentType() || 'application/octet-stream';
        if (/^image\//i.test(type) && size < 6000) return;           // signature / tracking icons
        if (size > 4 * 1024 * 1024 || total + size > 12 * 1024 * 1024 || files.length >= 6) return;
        total += size;
        files.push({ name: a.getName() || ('attachment-' + (files.length + 1)), type: type, size: size, b64: Utilities.base64Encode(a.getBytes()) });
      });
      return json_({ ok: true, files: files });
    } catch (err) {
      return json_({ ok: false, error: String(err && err.message || err) });
    }
  }
  // 📗 v3.90 — TAG REQUEST UPSERT: one call, its OWN lock (never waits behind storage saves), duplicate-proof.
  // Every data row carries a unique key (request ID + channel + class …) that is kept in a hidden "Entry Key" column.
  // Rows whose key is already in the tab are skipped, so a retry after a timeout can never write twice.
  // body: { action:'tagupsert', spreadsheetId, tab, header:[...], positions:[0-based col per header], rows:[[...]], keys:['k' | '' for spacer], fp:[iDate,iId,iCls,iQty] }
  if (body.action === 'tagupsert') {
    var tl = LockService.getUserLock();
    if (!tl.tryLock(25000)) return json_({ ok: false, error: 'busy, retry', retryable: true });
    try { return json_(tagUpsert_(body)); }
    catch (err) { return json_({ ok: false, error: String(err && err.message || err) }); }
    finally { try { tl.releaseLock(); } catch (e) {} }
  }
  if (body.action === 'mail') {
    try {
      const m = body.mail || {};
      const to = String(m.to || '').split(/[,;]/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (!to.length || to.length > 20) return json_({ ok: false, error: 'invalid recipients' });
      if (!m.subject || String(m.subject).length > 300) return json_({ ok: false, error: 'invalid subject' });
      const opts = { to: to.join(','), subject: String(m.subject), body: String(m.body || ' '), name: String(m.name || '') || 'Dashboard' };
      if (m.htmlBody) opts.htmlBody = String(m.htmlBody);
      if (m.replyTo && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(String(m.replyTo))) opts.replyTo = String(m.replyTo);   // jawab is mail par aaye
      const files = (m.attachments || []).slice(0, 5).map(function (a) {
        return Utilities.newBlob(Utilities.base64Decode(String(a.content || '')), String(a.type || 'text/csv'), String(a.name || 'report.csv'));
      });
      if (files.length) opts.attachments = files;
      // 📤 From: sirf Gmail "Send mail as" alias (is account me verified) ho to us ID se jaati hai, warna script account se
      var wantFrom = String(m.from || '').trim().toLowerCase(), useAlias = '';
      if (wantFrom) { try { GmailApp.getAliases().forEach(function (a) { if (String(a).toLowerCase() === wantFrom) useAlias = a; }); } catch (e1) {} }
      if (useAlias) {
        var go = { name: opts.name, from: useAlias };
        if (opts.htmlBody) go.htmlBody = opts.htmlBody;
        if (opts.replyTo) go.replyTo = opts.replyTo;
        if (files.length) go.attachments = files;
        GmailApp.sendEmail(opts.to, opts.subject, opts.body, go);
        return json_({ ok: true, sent: to.length, from: useAlias, quota: MailApp.getRemainingDailyQuota() });
      }
      MailApp.sendEmail(opts);
      return json_({ ok: true, sent: to.length, quota: MailApp.getRemainingDailyQuota() });
    } catch (err) {
      return json_({ ok: false, error: String(err && err.message || err) });
    }
  }

  // v3.75 — 'ping' is read-only: answer BEFORE taking the lock, so a slow storage save never makes the
  // dashboard think the script is down (it used to wait up to ~23s behind a settings/users save).
  if (body.action === 'ping') {
    var apTitle = '', apUrl = '';
    try { apTitle = SpreadsheetApp.getActive().getName(); apUrl = SpreadsheetApp.getActive().getUrl(); } catch (e) {}
    return json_({ ok: true, version: CODE_VERSION, tab: TAB, spreadsheet: apTitle, url: apUrl });
  }
  const lock = LockService.getScriptLock();
  // v3.58 — lock busy ho to turant give-up mat karo: thoda ruk kar ek aur koshish (total ~26s).
  if (!lock.tryLock(18000)) {
    Utilities.sleep(1500 + Math.floor(Math.random() * 1500));
    if (!lock.tryLock(5000)) return json_({ ok: false, error: 'busy, retry' });
  }
  try {
    const sheet = sheet_();
    if (body.action === 'ping') return json_({ ok: true, version: CODE_VERSION, tab: TAB, spreadsheet: SpreadsheetApp.getActive().getName(), url: SpreadsheetApp.getActive().getUrl() });
    // 📗 Tag Request (v3.27) — dashboard se aayi rows ko kisi bhi NORMAL tab me direct append karo.
    // body: { tab: 'Tag Requests', header: [...], rows: [[...], ...], spreadsheetId?: '<alag sheet ka ID>' }
    // Tab na ho to ban jaata hai; tab khaali ho to pehle header row likhi jaati hai.
    // spreadsheetId diya ho to entry US sheet me hoti hai (us sheet par is Google account ka edit access
    // hona chahiye — Sheet → Share). Nahi diya to script jis sheet se bandha hai usi me.
    if (body.action === 'sheettest') {
      var ssT = target_(body.spreadsheetId);
      var tabT = String(body.tab || 'Tag Requests').slice(0, 80);
      return json_({ ok: true, spreadsheet: ssT.getName(), spreadsheetId: ssT.getId(), url: ssT.getUrl(), tab: tabT, exists: !!ssT.getSheetByName(tabT) });
    }
    // v3.82 — timeout ke baad: kya ye requestKey wali entry sheet me ja chuki hai? (dashboard retry se pehle poochta hai)
    if (body.action === 'appendstatus') {
      var stKey = appendKeyGet_(String(body.requestKey || '').slice(0, 200));
      return json_(stKey ? { ok: true, exists: true, added: stKey.added, tab: stKey.tab, atRow: stKey.atRow } : { ok: true, exists: false });
    }
    if (body.action === 'appendrows') {
      var tabName = String(body.tab || TAG_REQUEST_DEFAULT_TAB).slice(0, 80);
      // v3.82 — IDEMPOTENCY: dashboard har push ke saath ek stable requestKey bhejta hai. Wahi key dobara aaye (timeout ke baad retry)
      // to row DOBARA nahi likhi jaati — pehle wala jawab hi lauta diya jata hai. Duplicate rows hamesha ke liye band.
      var reqKey = String(body.requestKey || '').slice(0, 200);
      if (reqKey) { var seenKey = appendKeyGet_(reqKey); if (seenKey) { seenKey.ok = true; seenKey.duplicate = true; return json_(seenKey); } }
      if (tabName === TAB && !body.spreadsheetId) return json_({ ok: false, error: 'APP_STORAGE tab me likhna allowed nahi — koi doosra tab naam do.' });
      var ss = target_(body.spreadsheetId || TAG_REQUEST_SPREADSHEET_ID);
      var sh = ss.getSheetByName(tabName);
      if (!sh) sh = ss.insertSheet(tabName);
      var incomingHeader = Array.isArray(body.header)
        ? body.header.map(function (h) { return String(h == null ? '' : h).trim(); })
        : [];
      var rows = Array.isArray(body.rows) ? body.rows.slice(0, 500) : [];
      rows.forEach(function (r) {
        if (!Array.isArray(r)) throw new Error('rows must be arrays of values');
      });
      if (!incomingHeader.length && rows.length) {
        throw new Error('header is required when rows are supplied');
      }
      // 🔤 v3.74 — COLUMN-LETTER mode: body.positions = 0-based sheet column index for every incoming column.
      // Values go to EXACTLY those columns (A=0, B=1 …) on the next free row — no heading matching, no column moves.
      if (Array.isArray(body.positions) && body.positions.length && body.positions.length === incomingHeader.length) {
        var pos = body.positions.map(function (n) { return Math.max(0, Math.min(200, Number(n) || 0)); });
        var maxPos = Math.max.apply(null, pos);
        if (sh.getMaxColumns() < maxPos + 1) sh.insertColumnsAfter(sh.getMaxColumns(), maxPos + 1 - sh.getMaxColumns());
        var lastRowAll = sh.getLastRow();
        // header text only where the cell in row 1 is still empty (never overwrites your headings)
        var row1 = sh.getRange(1, 1, 1, Math.max(sh.getMaxColumns(), maxPos + 1)).getValues()[0];
        pos.forEach(function (c, i) { if (incomingHeader[i] && !String(row1[c] == null ? '' : row1[c]).trim()) { var hc = sh.getRange(1, c + 1); hc.setValue(incomingHeader[i]); try { hc.setFontWeight('bold'); } catch (e) {} } });
        // next free row = below the last filled cell of the MAPPED columns
        var lastMapped = 1;
        if (lastRowAll > 1) {
          pos.forEach(function (c) {
            var colVals = sh.getRange(1, c + 1, lastRowAll, 1).getValues();
            for (var k = colVals.length - 1; k >= 1; k--) { if (String(colVals[k][0] == null ? '' : colVals[k][0]).trim() !== '') { if (k + 1 > lastMapped) lastMapped = k + 1; break; } }
          });
        }
        var startAt = lastMapped + 1;
        if (rows.length && sh.getMaxRows() < startAt + rows.length - 1) sh.insertRowsAfter(sh.getMaxRows(), startAt + rows.length - 1 - sh.getMaxRows());
        // write each contiguous block of mapped columns in one call (other columns are not touched)
        var order = pos.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { return a.c - b.c; });
        var blocks = [], cur = null;
        order.forEach(function (o) { if (cur && o.c === cur.last + 1) { cur.items.push(o); cur.last = o.c; } else { cur = { first: o.c, last: o.c, items: [o] }; blocks.push(cur); } });
        blocks.forEach(function (b) {
          var vals = rows.map(function (r) { return b.items.map(function (o) { var v = r[o.i]; v = v === undefined || v === null ? '' : v; return typeof v === 'object' ? JSON.stringify(v) : v; }); });
          if (vals.length) sh.getRange(startAt, b.first + 1, vals.length, b.items.length).setValues(vals);
        });
        SpreadsheetApp.flush();
        return appendDone_(reqKey, { ok: true, positional: true, tab: tabName, added: rows.length, atRow: startAt, columns: pos, spreadsheet: ss.getName(), spreadsheetId: ss.getId(), url: ss.getUrl() });
      }
      // Admin setting can control exact column order. The same API works with
      // { columnOrder: ['Name', 'Agent ID', 'Date', ...] } from the dashboard.
      var desiredOrder = tagRequestColumnOrder_(body, incomingHeader);
      var orderedHeader = reorderHeader_(incomingHeader, desiredOrder);
      var orderedRows = reorderRows_(rows, desiredOrder);
      // Create/update the header only when the sheet is new/empty.
      // Existing sheets keep their physical columns; incoming rows are mapped to that header.
      var sheetHeader = [];
      if (sh.getLastRow() >= 1 && sh.getLastColumn() >= 1) {
        sheetHeader = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0]
          .map(function (h) { return String(h == null ? '' : h).trim(); });
        if (sheetHeader.every(function (h) { return !h; })) {
          if (sh.getLastRow() > 1) {
            var existingRows = sh.getRange(2, 1, sh.getLastRow() - 1, sh.getLastColumn()).getDisplayValues();
            var hasUnlabelledData = existingRows.some(function (row) {
              return row.some(function (v) { return String(v == null ? '' : v).trim() !== ''; });
            });
            if (hasUnlabelledData) {
              throw new Error('Google Sheet me row 1 ke headings khaali hain, lekin purana data maujood hai. Pehle headings sahi karo ya naya tab use karo; wrong-column entry rok di gayi.');
            }
          }
          sheetHeader = [];
        }
      }
      if (!sheetHeader.length && orderedHeader.length) {
        sheetHeader = orderedHeader.slice();
        if (sh.getMaxColumns() < sheetHeader.length) {
          sh.insertColumnsAfter(sh.getMaxColumns(), sheetHeader.length - sh.getMaxColumns());
        }
        sh.getRange(1, 1, 1, sheetHeader.length).setValues([sheetHeader]);
        try { sh.getRange(1, 1, 1, sheetHeader.length).setFontWeight('bold'); } catch (e) {}
      }
      // Add newly selected columns first without deleting any legacy/unselected columns.
      // The following reorder step applies this request's incoming Admin order to the physical
      // sheet too, while retaining all existing data in its matching column.
      var finalHeader = sheetHeader.slice();
      orderedHeader.forEach(function (h) {
        if (!h) return;
        if (finalHeader.map(normalizeTagHeader_).indexOf(normalizeTagHeader_(h)) < 0) finalHeader.push(h);
      });
      if (finalHeader.length !== sheetHeader.length) {
        if (sh.getMaxColumns() < finalHeader.length) {
          sh.insertColumnsAfter(sh.getMaxColumns(), finalHeader.length - sh.getMaxColumns());
        }
        sh.getRange(1, 1, 1, finalHeader.length).setValues([finalHeader]);
        sheetHeader = finalHeader;
        try { sh.getRange(1, 1, 1, sheetHeader.length).setFontWeight('bold'); } catch (e) {}
      }
      // ✅ Critical fix: keep the actual Google Sheet columns in the same order as the UI and
      // incoming rows. Earlier versions mapped values by header but left the old physical order,
      // which made the saved Date → Agent → Agent ID order appear to write into the wrong layout.
      if (orderedHeader.length && sheetHeader.length) {
        sheetHeader = reorderExistingTagSheetColumns_(sh, sheetHeader, orderedHeader);
      }

      var headerIndex = {};
      sheetHeader.forEach(function (h, i) {
        var key = normalizeTagHeader_(h);
        if (key && headerIndex[key] === undefined) headerIndex[key] = i;
      });
      var padded = orderedRows.map(function (r) {
        var outRow = new Array(sheetHeader.length).fill('');
        orderedHeader.forEach(function (h, orderedIdx) {
          var hi = headerIndex[normalizeTagHeader_(h)];
          if (hi === undefined) return;
          var v = r[orderedIdx];
          outRow[hi] = typeof v === 'object' && v !== null ? JSON.stringify(v) : v;
        });
        return outRow;
      });
      var added = 0;
      if (padded.length) {
        var spacerEnabled = body.blankRowBetweenAgents === undefined
          ? tagRequestSpacerEnabled_()
          : body.blankRowBetweenAgents !== false;
        var agentColumnName = String(
          body.agentColumn ||
          PropertiesService.getScriptProperties().getProperty(TAG_REQUEST_AGENT_COLUMN_PROPERTY) ||
          TAG_REQUEST_DEFAULT_AGENT_COLUMN
        ).trim();
        var agentIdx = findAgentColumnIndex_(sheetHeader, agentColumnName);
        appendRowsWithAgentSpacers_(sh, sheetHeader, padded, {
          agentIndex: agentIdx,
          enabled: spacerEnabled
        });
        added = padded.length;
      }
      SpreadsheetApp.flush();
      return appendDone_(reqKey, {
        ok: true,
        tab: tabName,
        added: added,
        atRow: Math.max(2, sh.getLastRow() - Math.max(0, padded.length) + 1),
        columns: sheetHeader,
        columnOrderApplied: orderedHeader,
        blankRowBetweenAgents: padded.length ? (body.blankRowBetweenAgents === undefined ? tagRequestSpacerEnabled_() : body.blankRowBetweenAgents !== false) : false,
        agentColumn: sheetHeader[findAgentColumnIndex_(sheetHeader, String(body.agentColumn || '').trim())] || '',
        spreadsheet: ss.getName(),
        spreadsheetId: ss.getId(),
        url: ss.getUrl()
      });
    }
    // 📇 Agent Address Book — central sheet tab, automatically created and de-duplicated.
    // body: { tab: 'Address', rows: [{key,agentId,agent,channel,mobile,address,pincode,tl,updatedAt}], spreadsheetId?: '<sheet id>' }
    if (body.action === 'readaddresses') {
      var aTab = String(body.tab || 'Address').slice(0, 80);
      var aSs = target_(body.spreadsheetId);
      var aSh = aSs.getSheetByName(aTab);
      if (!aSh || aSh.getLastRow() < 2) return json_({ ok: true, tab: aTab, rows: [], spreadsheet: aSs.getName(), spreadsheetId: aSs.getId(), url: aSs.getUrl() });
      var aLastRow = aSh.getLastRow();
      var aWidth = Math.min(9, Math.max(1, aSh.getLastColumn()));
      var aVals = aSh.getRange(2, 1, aLastRow - 1, aWidth).getValues();
      var aOut = aVals.map(function (r) {
        return {
          key: String(r[0] || '').trim(), agentId: String(r[1] || '').trim(), agent: String(r[2] || '').trim(),
          channel: String(r[3] || '').trim().toLowerCase() === 'gv' ? 'gv' : 'ff',
          mobile: String(r[4] || '').trim(), address: String(r[5] || '').trim(),
          pincode: String(r[6] || '').replace(/\\D/g, '').slice(0, 6),
          tl: String(r[7] || '').trim(), updatedAt: r[8] instanceof Date ? r[8].toISOString() : String(r[8] || '')
        };
      }).filter(function (x) { return !!x.key; });
      return json_({ ok: true, tab: aTab, rows: aOut.slice(-20000), spreadsheet: aSs.getName(), spreadsheetId: aSs.getId(), url: aSs.getUrl() });
    }

    if (body.action === 'deleteaddresses') {
      var dTab = String(body.tab || 'Address').slice(0, 80);
      var dKeys = {}; (Array.isArray(body.keys) ? body.keys : []).forEach(function (k) { dKeys[String(k || '').trim()] = true; });
      var dSh = target_(body.spreadsheetId).getSheetByName(dTab);
      var dGone = 0;
      if (dSh && dSh.getLastRow() >= 2) {
        var dVals = dSh.getRange(2, 1, dSh.getLastRow() - 1, 1).getValues();
        for (var di2 = dVals.length - 1; di2 >= 0; di2--) { if (dKeys[String(dVals[di2][0] || '').trim()]) { dSh.deleteRow(di2 + 2); dGone++; } }
        SpreadsheetApp.flush();
      }
      return json_({ ok: true, deleted: dGone });
    }
    if (body.action === 'upsertaddresses') {
      var uTab = String(body.tab || 'Address').slice(0, 80);
      var uRows = Array.isArray(body.rows) ? body.rows.slice(0, 500) : [];
      var uSs = target_(body.spreadsheetId);
      var uSh = uSs.getSheetByName(uTab);
      if (!uSh) uSh = uSs.insertSheet(uTab);
      var uHeader = ['Key', 'Agent ID', 'Agent', 'Channel', 'Mobile', 'Address', 'Pincode', 'TL', 'Updated At'];
      if (uSh.getMaxColumns() < uHeader.length) uSh.insertColumnsAfter(uSh.getMaxColumns(), uHeader.length - uSh.getMaxColumns());
      if (uSh.getLastRow() < 1) uSh.getRange(1, 1, 1, uHeader.length).setValues([uHeader]);
      else {
        var hNow = uSh.getRange(1, 1, 1, uHeader.length).getValues()[0];
        var hEmpty = hNow.every(function (v) { return !String(v || '').trim(); });
        if (hEmpty) uSh.getRange(1, 1, 1, uHeader.length).setValues([uHeader]);
      }

      var existing = {};
      var dupRows = {};
      var last = uSh.getLastRow();
      if (last >= 2) {
        var vals = uSh.getRange(2, 1, last - 1, uHeader.length).getValues();
        vals.forEach(function (r, idx) {
          var key = String(r[0] || '').trim();
          if (!key) return;
          var rowNo = idx + 2;
          if (existing[key]) {
            if (!dupRows[key]) dupRows[key] = [];
            dupRows[key].push(rowNo);
          } else existing[key] = rowNo;
        });
      }

      var added = 0, updated = 0, deduped = 0;
      uRows.forEach(function (x) {
        if (!x || typeof x !== 'object') return;
        var key = String(x.key || '').trim();
        if (!key) return;
        var valsOut = [[
          key,
          String(x.agentId || '').trim(),
          String(x.agent || '').trim(),
          String(x.channel || '').trim().toLowerCase() === 'gv' ? 'gv' : 'ff',
          String(x.mobile || '').trim(),
          String(x.address || '').trim(),
          String(x.pincode || '').replace(/\\D/g, '').slice(0, 6),
          String(x.tl || '').trim(),
          String(x.updatedAt || new Date().toISOString())
        ]];

        if (existing[key]) {
          var rowNo = existing[key];
          uSh.getRange(rowNo, 1, 1, uHeader.length).setValues(valsOut);
          updated++;
          var ds = dupRows[key] || [];
          for (var di = ds.length - 1; di >= 0; di--) {
            uSh.deleteRow(ds[di]);
            deduped++;
          }
          delete dupRows[key];
        } else {
          var nr = Math.max(2, uSh.getLastRow() + 1);
          uSh.getRange(nr, 1, 1, uHeader.length).setValues(valsOut);
          existing[key] = nr;
          added++;
        }
      });
      try { uSh.getRange(1, 1, 1, uHeader.length).setFontWeight('bold'); } catch (e) { /* cosmetic */ }
      try { uSh.setFrozenRows(1); } catch (e) { /* cosmetic */ }
      SpreadsheetApp.flush();
      return json_({ ok: true, tab: uTab, added: added, updated: updated, deduped: deduped, spreadsheet: uSs.getName(), spreadsheetId: uSs.getId(), url: uSs.getUrl() });
    }

    // 🔗 FASTag Mapping (v3.71) — kisi bhi Google Sheet tab se columns padho / "done" jaisa mark likho.
    // readrange : { spreadsheetId, tab, startRow, columns:['A','B',...] } → { rows:[[...]], startRow }
    //             Har row ki values usi order me jis order me columns diye; row i ki sheet row = startRow + i.
    // writecells: { spreadsheetId, tab, column:'F', writes:[{row, value}] } → { written }
    //             Sirf us ek column ke cells badalte hain; formulas wale baaki cells jaise the waise rehte hain.
    // 🕒 v3.73 — Home "Sheets last data update": har tab ki LAST FILLED row + file ka edit history.
    // body: { spreadsheetId, tabs: [{ tab, keyCol }] }  →  { file: { updated, by, revisions[] }, tabs: [{ tab, lastRow, cells:[{h,v}] }] }
    // (Google row-level edit time nahi deta; file ki last edit + revision history aur last row ke date/time cells milte hain.)
    if (body.action === 'sheetmeta') {
      var ssM = target_(body.spreadsheetId);
      var tz = Session.getScriptTimeZone();
      var fmtM = function (v) {
        if (v === null || v === undefined) return '';
        if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd HH:mm:ss');
        return String(v).slice(0, 80);
      };
      var fileM = { updated: '', by: '', revisions: [], note: '' };
      try { fileM.updated = Utilities.formatDate(DriveApp.getFileById(ssM.getId()).getLastUpdated(), tz, 'yyyy-MM-dd HH:mm:ss'); }
      catch (eF) { fileM.note = 'Drive permission nahi: ' + String(eF && eF.message || eF).slice(0, 120); }
      try {
        if (typeof Drive !== 'undefined' && Drive.Revisions) {
          var revs = [];
          try { var r2 = Drive.Revisions.list(ssM.getId(), { maxResults: 200 }); revs = (r2.items || []).map(function (x) { return { time: x.modifiedDate, by: (x.lastModifyingUserName || (x.lastModifyingUser && x.lastModifyingUser.displayName) || '') }; }); }
          catch (e2) { var r3 = Drive.Revisions.list(ssM.getId(), { fields: 'revisions(modifiedTime,lastModifyingUser(displayName))', pageSize: 200 }); revs = (r3.revisions || []).map(function (x) { return { time: x.modifiedTime, by: (x.lastModifyingUser && x.lastModifyingUser.displayName) || '' }; }); }
          revs = revs.slice(-3).reverse();
          fileM.revisions = revs.map(function (x) { return { time: x.time ? Utilities.formatDate(new Date(x.time), tz, 'yyyy-MM-dd HH:mm:ss') : '', by: x.by || '' }; });
          if (fileM.revisions[0]) { fileM.by = fileM.revisions[0].by; if (!fileM.updated) fileM.updated = fileM.revisions[0].time; }
        }
      } catch (eR) { fileM.note = (fileM.note ? fileM.note + ' · ' : '') + 'Revision history: ' + String(eR && eR.message || eR).slice(0, 100); }
      var tabsM = (Array.isArray(body.tabs) ? body.tabs : []).slice(0, 6).map(function (t) {
        var name = String(t && t.tab || '').slice(0, 80);
        var shM = ssM.getSheetByName(name);
        if (!shM) return { tab: name, error: 'Tab nahi mila' };
        var keyIdx = colIndex_(t && t.keyCol) || 1;
        var lastAny = shM.getLastRow();
        if (lastAny < 1) return { tab: name, lastRow: 0, cells: [] };
        var keyVals = shM.getRange(1, keyIdx, lastAny, 1).getValues();
        var lastFilled = 0;
        for (var i = keyVals.length - 1; i >= 0; i--) { if (String(keyVals[i][0]).replace(/\s+/g, '') !== '') { lastFilled = i + 1; break; } }
        if (!lastFilled) return { tab: name, lastRow: 0, cells: [] };
        var width = Math.min(shM.getLastColumn(), 60);
        var headers = shM.getRange(1, 1, 1, width).getValues()[0];
        var row = shM.getRange(lastFilled, 1, 1, width).getValues()[0];
        var cells = [];
        for (var c = 0; c < width; c++) { var cv = fmtM(row[c]); if (cv !== '') cells.push({ h: fmtM(headers[c]), v: cv, col: c + 1 }); }
        var resM = { tab: name, lastRow: lastFilled, totalRows: lastAny, cells: cells };
        // 🕒 v3.77 — jis tab me date/time column nahi (jaise Tag Assignment): key + sigCols columns ka fingerprint (MD5) yaad rakho.
        // Fingerprint badla = content badla → us waqt ka time "trackedMs". Pehli baar dekhne par sirf baseline banta hai (trackBaseline).
        var sigIdx = (Array.isArray(t && t.sigCols) ? t.sigCols : []).map(function (c) { return colIndex_(c); }).filter(function (n) { return n > 0; }).slice(0, 3);
        if (sigIdx.length) {
          try {
            var props = PropertiesService.getScriptProperties();
            var pk = ('FP|' + ssM.getId() + '|' + name).slice(0, 120);
            var prev = null; try { prev = JSON.parse(props.getProperty(pk) || 'null'); } catch (eP) { prev = null; }
            var nowMs = Date.now();
            var rec;
            if (prev && prev.fp && prev.chk && nowMs - prev.chk < 120000) { rec = prev; }   // 2 min ke andar dobara bhaari padhna nahi
            else {
              var parts = [String(lastAny), String(lastFilled)];
              [keyIdx].concat(sigIdx).forEach(function (ci) {
                var vals = shM.getRange(1, ci, lastAny, 1).getValues();
                var joined = vals.map(function (r) { return r[0]; }).join('\u0001');
                parts.push(Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, joined)));
              });
              var fp = parts.join('|');
              if (!prev || !prev.fp) rec = { fp: fp, ms: 0, chk: nowMs };
              else if (prev.fp !== fp) rec = { fp: fp, ms: nowMs, chk: nowMs };
              else rec = { fp: prev.fp, ms: prev.ms || 0, chk: nowMs };
              props.setProperty(pk, JSON.stringify(rec));
            }
            resM.trackedMs = rec.ms || 0;
            resM.trackBaseline = !rec.ms;
          } catch (eT) { resM.trackError = String(eT && eT.message || eT).slice(0, 120); }
        }
        return resM;
      });
      return json_({ ok: true, file: fileM, tabs: tabsM, tz: tz, spreadsheet: ssM.getName() });
    }
    if (body.action === 'readrange') {
      var ssR = target_(body.spreadsheetId);
      var shR = ssR.getSheetByName(String(body.tab || '').slice(0, 80));
      if (!shR) return json_({ ok: false, error: 'Tab "' + body.tab + '" is sheet me nahi mila.' });
      var colsR = (Array.isArray(body.columns) ? body.columns : []).map(function (c) { return colIndex_(c); }).filter(function (n) { return n > 0; }).slice(0, 8);
      if (!colsR.length) return json_({ ok: false, error: 'columns required' });
      var startR = Math.max(1, Number(body.startRow) || 1);
      var lastR = shR.getLastRow();
      if (lastR < startR) return json_({ ok: true, rows: [], startRow: startR, spreadsheet: ssR.getName() });
      var widthR = Math.max.apply(null, colsR);
      var valsR = shR.getRange(startR, 1, lastR - startR + 1, widthR).getValues();
      var outR = valsR.map(function (r) {
        return colsR.map(function (ci) {
          var v = r[ci - 1];
          if (v === null || v === undefined) return '';
          if (typeof v === 'number') return (Math.floor(v) === v && Math.abs(v) < 1e21) ? Utilities.formatString('%.0f', v) : String(v);
          if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
          return String(v);
        });
      });
      return json_({ ok: true, rows: outR, columns: body.columns, startRow: startR, spreadsheet: ssR.getName() });
    }
    if (body.action === 'writecells') {
      var ssW = target_(body.spreadsheetId);
      var shW = ssW.getSheetByName(String(body.tab || '').slice(0, 80));
      if (!shW) return json_({ ok: false, error: 'Tab "' + body.tab + '" is sheet me nahi mila.' });
      var colW = colIndex_(body.column);
      if (colW < 1) return json_({ ok: false, error: 'column letter galat hai' });
      var wr = (Array.isArray(body.writes) ? body.writes : []).filter(function (w) { return w && Number(w.row) >= 1; });
      if (!wr.length) return json_({ ok: true, written: 0 });
      var minW = wr[0].row, maxW = wr[0].row;
      wr.forEach(function (w) { if (w.row < minW) minW = w.row; if (w.row > maxW) maxW = w.row; });
      if (shW.getMaxRows() < maxW) shW.insertRowsAfter(shW.getMaxRows(), maxW - shW.getMaxRows());
      if (shW.getMaxColumns() < colW) shW.insertColumnsAfter(shW.getMaxColumns(), colW - shW.getMaxColumns());
      var rngW = shW.getRange(minW, colW, maxW - minW + 1, 1);
      var fW = rngW.getFormulas(), vW = rngW.getValues();
      var merged = vW.map(function (r, i) { return [fW[i][0] ? fW[i][0] : r[0]]; });
      wr.forEach(function (w) { merged[w.row - minW][0] = String(w.value == null ? '' : w.value); });
      rngW.setValues(merged);
      SpreadsheetApp.flush();
      return json_({ ok: true, written: wr.length });
    }
    if (body.action === 'read') return json_({ ok: true, records: readAll_(sheet) });
    if (body.action === 'write') {
      const records = body.records || {};
      const kinds = Object.keys(records);
      if (!kinds.length) return json_({ ok: false, error: 'write me koi record nahi diya.' });
      kinds.forEach(function (kind) { if (KINDS.indexOf(kind) < 0) throw new Error('unknown kind ' + kind); });

      // 🔐 Transactional save:
      // old rows → encrypted history backup → replace → exact verify → rollback on ANY failure.
      // Isse partial/half-saved Settings ya users kabhi active state nahi bante.
      const originals = captureRows_(sheet, kinds);
      const nowIso = new Date().toISOString();
      try {
        kinds.forEach(function (kind) { writeRecord_(sheet, kind, records[kind], nowIso); });
        SpreadsheetApp.flush();
        verifyWrite_(sheet, records, nowIso);
        return json_({ ok: true, savedAt: nowIso, kinds: kinds, verified: true, transactional: true });
      } catch (err) {
        try {
          restoreCapturedRows_(sheet, originals);
          SpreadsheetApp.flush();
        } catch (rollbackErr) {
          throw new Error('write failed AND rollback failed: ' + String(err && err.message || err) + ' | ' + String(rollbackErr && rollbackErr.message || rollbackErr));
        }
        throw err;
      }
    }
    // ⏪ Recovery (v3.48) — APP_STORAGE_HISTORY ke purane encrypted records ki list.
    //   body: { rows?: [rowNumbers], withData?: true }
    //   Sirf metadata (row, savedAt, kind, size) bhejta hai; `data` tabhi jab withData + rows diye hon.
    //   Ye kabhi decrypt nahi karta — ciphertext hi aata/jaata hai.
    if (body.action === 'history') {
      const h = historySheet_(sheet.getParent());
      const want = Array.isArray(body.rows) ? body.rows.map(Number).filter(function (n) { return n >= 2; }) : null;
      const hist = readHistory_(h, want, !!body.withData && !!want);
      return json_({ ok: true, tab: HISTORY_TAB, entries: hist.entries, truncated: hist.truncated });
    }
    return json_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

/** Entry kis sheet me jaani hai — ID diya ho to wahi (alag sheet), warna wahi sheet jisme ye
 *  script bana hai. Alag sheet par is Google account ka EDIT access hona chahiye. */
/**
 * 🧩 Tag Request helpers
 *
 * Admin/dashboard may send:
 *   columnOrder: ['Name', 'Agent ID', 'Date', ...]
 *   agentColumn: 'Agent Name'
 *   blankRowBetweenAgents: true/false
 *
 * If columnOrder is omitted, the dashboard's incoming header order is authoritative.
 * This is important because Admin already sends header + values in the saved UI order.
 * TAG_REQUEST_COLUMN_ORDER remains available for the explicit one-time reorder helper only.
 */
function normalizeTagHeader_(value) {
  var key = String(value == null ? '' : value).trim().toLowerCase().replace(/\s+/g, ' ');
  // Common heading variations resolve to the same logical column.
  var aliases = {
    'agent name': 'agent',
    'tag issuing agent name': 'agent',
    'agent_name': 'agent',
    'name': 'agent',
    'tl name': 'tl'
  };
  return aliases[key] || key;
}

function tagRequestColumnOrder_(body, header) {
  // The dashboard already sends header + row values in the saved Admin UI order.
  // Respect that order unless the caller explicitly includes columnOrder. In particular,
  // do NOT apply a hard-coded default that silently changes Date → Agent → Agent ID back
  // to the old Agent ID → Date → Agent order.
  var requested = Array.isArray(body && body.columnOrder) ? body.columnOrder.slice() : [];
  if (!requested.length) return header.map(function (_, idx) { return idx; });

  var headerNorm = header.map(normalizeTagHeader_);
  var used = {};
  var order = [];
  requested.forEach(function (wanted) {
    var w = normalizeTagHeader_(wanted);
    if (!w) return;
    var idx = headerNorm.indexOf(w);
    if (idx >= 0 && !used[idx]) {
      used[idx] = true;
      order.push(idx);
    }
  });
  // Keep every header not explicitly ordered. Nothing is silently dropped.
  header.forEach(function (_, idx) {
    if (!used[idx]) {
      used[idx] = true;
      order.push(idx);
    }
  });
  return order;
}

function reorderHeader_(header, order) {
  return order.map(function (idx) { return header[idx]; });
}
function reorderRows_(rows, order) {
  return rows.map(function (row) {
    return order.map(function (idx) {
      return row[idx] === undefined ? '' : row[idx];
    });
  });
}


/**
 * Reorder physical columns in an existing Tag Requests tab to match Admin's saved order.
 * Uses Sheet.moveColumns so values, formulas, and formatting move together. All columns not
 * selected by Admin stay to the right in their existing relative order.
 */
function reorderExistingTagSheetColumns_(sh, currentHeader, desiredHeader) {
  var liveHeader = currentHeader.slice();
  var liveKeys = liveHeader.map(normalizeTagHeader_);
  var desiredKeys = desiredHeader.map(normalizeTagHeader_);
  var seenLive = {};
  var seenDesired = {};

  liveKeys.forEach(function (key, idx) {
    if (!key) return; // Preserve legacy blank-header columns at the far right.
    if (seenLive[key]) {
      throw new Error('Google Sheet row 1 me duplicate heading "' + liveHeader[idx] + '" hai. Duplicate header fix karo; wrong-column entry rok di gayi.');
    }
    seenLive[key] = true;
  });
  desiredKeys.forEach(function (key, idx) {
    if (!key) throw new Error('Admin settings me blank column heading hai; settings me columns check karo.');
    if (seenDesired[key]) {
      throw new Error('Admin settings me duplicate column "' + desiredHeader[idx] + '" select hai. Duplicate selection hatao.');
    }
    seenDesired[key] = true;
    if (liveKeys.indexOf(key) < 0) {
      throw new Error('Google Sheet me "' + desiredHeader[idx] + '" column nahi mila. Sheet header row 1 check karo; wrong-column entry rok di gayi.');
    }
  });

  // Insertion-sort each selected column into its target position. Since earlier columns have
  // already been fixed, the next desired column must be at or to the right of its target.
  desiredKeys.forEach(function (key, targetIdx) {
    var fromIdx = liveKeys.indexOf(key);
    if (fromIdx < 0) throw new Error('Column "' + desiredHeader[targetIdx] + '" reorder ke dauran nahi mila.');
    if (fromIdx === targetIdx) return;
    if (fromIdx < targetIdx) {
      throw new Error('Column order ambiguous near "' + desiredHeader[targetIdx] + '". Duplicate headings check karo.');
    }
    // Apps Script destinationIndex is 1-based and inserts the selected source columns before it.
    sh.moveColumns(sh.getRange(1, fromIdx + 1, sh.getMaxRows(), 1), targetIdx + 1);
    var movedHeader = liveHeader.splice(fromIdx, 1)[0];
    var movedKey = liveKeys.splice(fromIdx, 1)[0];
    liveHeader.splice(targetIdx, 0, movedHeader);
    liveKeys.splice(targetIdx, 0, movedKey);
  });

  // Normalize selected legacy aliases (e.g. Agent Name → Agent) to current canonical labels.
  var finalHeader = desiredHeader.slice().concat(liveHeader.slice(desiredHeader.length));
  if (finalHeader.length) {
    sh.getRange(1, 1, 1, finalHeader.length).setValues([finalHeader]);
    try { sh.getRange(1, 1, 1, finalHeader.length).setFontWeight('bold'); } catch (e) {}
  }
  return finalHeader;
}
function findAgentColumnIndex_(header, preferred) {
  var pref = normalizeTagHeader_(preferred);
  if (pref) {
    var exact = header.map(normalizeTagHeader_).indexOf(pref);
    if (exact >= 0) return exact;
  }
  var aliases = [
    'agent name',
    'agent',
    'agent name/id',
    'agent_name',
    'tag issuing agent name',
    'name'
  ];
  var norm = header.map(normalizeTagHeader_);
  for (var i = 0; i < aliases.length; i++) {
    var idx = norm.indexOf(normalizeTagHeader_(aliases[i]));
    if (idx >= 0) return idx;
  }
  // Agent ID is a safer fallback than using an unrelated column.
  for (var j = 0; j < norm.length; j++) {
    if (norm[j] === 'agent id' || norm[j] === 'agent_id' || norm[j] === 'agentid') return j;
  }
  return -1;
}
function tagRequestSpacerEnabled_() {
  var saved = PropertiesService.getScriptProperties().getProperty('TAG_REQUEST_SPACER_ENABLED');
  if (saved === null || saved === '') return TAG_REQUEST_SPACER_DEFAULT;
  return String(saved).toLowerCase() !== 'false';
}
/**
 * Append rows while inserting exactly one physical blank row whenever the
 * Agent value changes. It also avoids adding a duplicate blank row at the
 * existing sheet boundary.
 */
function appendRowsWithAgentSpacers_(sh, header, rows, options) {
  if (!rows || !rows.length) return 0;
  options = options || {};
  var enabled = options.enabled !== false;
  var agentIndex = Number.isFinite(options.agentIndex) ? options.agentIndex : -1;
  var width = header.length;
  if (sh.getMaxColumns() < width) {
    sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
  }
  if (!enabled || agentIndex < 0) {
    var start = Math.max(2, sh.getLastRow() + 1);
    sh.getRange(start, 1, rows.length, width).setValues(rows);
    return rows.length;
  }
  function agentKey_(row) {
    if (!row || agentIndex < 0 || agentIndex >= row.length) return '';
    return normalizeAgentValue_(row[agentIndex]);
  }
  var lastDataAgent = '';
  var lastRow = sh.getLastRow();
  if (lastRow >= 2) {
    var previous = sh.getRange(lastRow, 1, 1, width).getValues()[0];
    lastDataAgent = agentKey_(previous);
  }
  var expanded = [];
  var previousAgent = lastDataAgent;
  rows.forEach(function (row) {
    var currentAgent = agentKey_(row);
    var lastOut = expanded.length ? expanded[expanded.length - 1] : null;
    var lastWasBlank = !!lastOut && lastOut.every(function (v) { return String(v == null ? '' : v).trim() === ''; });
    // The dashboard may already send its own blank spacer row — never add a second one.
    if (currentAgent && previousAgent && currentAgent !== previousAgent && !lastWasBlank) {
      expanded.push(new Array(width).fill(''));
    }
    expanded.push(row.slice(0, width));
    while (expanded[expanded.length - 1].length < width) expanded[expanded.length - 1].push('');
    if (currentAgent) previousAgent = currentAgent;
  });
  var startRow = Math.max(2, sh.getLastRow() + 1);
  sh.getRange(startRow, 1, expanded.length, width).setValues(expanded);
  return rows.length;
}
function normalizeAgentValue_(value) {
  return String(value == null ? '' : value).trim().toLowerCase().replace(/\s+/g, ' ');
}
/**
 * 🔧 Save the admin's default column order in Script Properties.
 * Example:
 *   setTagRequestColumnOrderOnce(['Name', 'Agent ID', 'Date', 'Mobile', 'TL']);
 */
function setTagRequestColumnOrderOnce(order) {
  if (!Array.isArray(order) || !order.length) {
    throw new Error('order must be a non-empty array of column names.');
  }
  var cleaned = order.map(function (x) {
    return String(x == null ? '' : x).trim();
  }).filter(Boolean);
  if (!cleaned.length) throw new Error('No valid column names supplied.');
  PropertiesService.getScriptProperties().setProperty(
    TAG_REQUEST_COLUMN_ORDER_PROPERTY,
    JSON.stringify(cleaned)
  );
  Logger.log('TAG_REQUEST_COLUMN_ORDER saved: ' + JSON.stringify(cleaned));
  return cleaned;
}
/** Save which header should be used to group agents for blank spacer rows. */
function setTagRequestAgentColumnOnce(columnName) {
  columnName = String(columnName || '').trim();
  if (!columnName) throw new Error('Agent column name required.');
  PropertiesService.getScriptProperties().setProperty(
    TAG_REQUEST_AGENT_COLUMN_PROPERTY,
    columnName
  );
  Logger.log('TAG_REQUEST_AGENT_COLUMN saved: ' + columnName);
  return columnName;
}
/**
 * Existing-sheet one-time fixer:
 * Inserts exactly one blank row between consecutive Agent groups.
 * It does not reorder or delete existing data.
 */
function fixTagRequestAgentSpacersNow() {
  var ss = target_(TAG_REQUEST_SPREADSHEET_ID);
  var sh = ss.getSheetByName(TAG_REQUEST_DEFAULT_TAB);
  if (!sh) throw new Error('Tag Requests sheet not found.');
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return 'No data to fix.';
  var header = sh.getRange(1, 1, 1, lastCol).getValues()[0];
  var agentIdx = findAgentColumnIndex_(header, '');
  if (agentIdx < 0) {
    throw new Error('Agent column not found. Run setTagRequestAgentColumnOnce("Agent Name") first.');
  }
  var values = sh.getRange(2, 1, lastRow - 1, lastCol).getValues();
  var dataRows = [];
  var prevAgent = '';
  // Remove old spacer rows and rebuild them from Agent changes, so the final
  // layout has exactly one blank row between Agent groups.
  values.forEach(function (row) {
    var rowHasAnyValue = row.some(function (v) { return String(v == null ? '' : v).trim() !== ''; });
    if (!rowHasAnyValue) return;
    var key = normalizeAgentValue_(row[agentIdx]);
    if (!key) {
      // Rows without an Agent value are ignored by the fixer. New imports will
      // still use the configured agentColumn, preventing accidental grouping.
      return;
    }
    if (prevAgent && key !== prevAgent) {
      dataRows.push(new Array(lastCol).fill(''));
    }
    dataRows.push(row);
    prevAgent = key;
  });
  sh.getRange(2, 1, Math.max(1, lastRow - 1), lastCol).clearContent();
  if (dataRows.length) {
    sh.getRange(2, 1, dataRows.length, lastCol).setValues(dataRows);
  }
  SpreadsheetApp.flush();
  return 'Done — existing Tag Requests sheet now has exactly one blank row between Agent groups.';
}
/**
 * Optional utility for admin:
 * Reorders the physical sheet columns once, using the supplied order.
 * Existing data is preserved; unspecified columns remain after the requested ones.
 */
function reorderTagRequestColumnsNow(order) {
  var ss = target_(TAG_REQUEST_SPREADSHEET_ID);
  var sh = ss.getSheetByName(TAG_REQUEST_DEFAULT_TAB);
  if (!sh) throw new Error('Tag Requests sheet not found.');
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return 'No columns to reorder.';
  var header = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (x) { return String(x || '').trim(); });
  var idxOrder = tagRequestColumnOrder_({ columnOrder: order }, header);
  var newHeader = reorderHeader_(header, idxOrder);
  var values = lastRow > 1 ? sh.getRange(1, 1, lastRow, lastCol).getValues() : [header];
  var reordered = values.map(function (row) {
    return idxOrder.map(function (idx) { return row[idx]; });
  });
  sh.getRange(1, 1, lastRow, lastCol).clearContent();
  sh.getRange(1, 1, lastRow, lastCol).setValues(reordered);
  SpreadsheetApp.flush();
  setTagRequestColumnOrderOnce(newHeader);
  return newHeader;
}
function target_(ssId) {
  var id = String(ssId || '').trim();
  if (!id) return SpreadsheetApp.getActive();
  try { return SpreadsheetApp.openById(id); }
  catch (err) {
    throw new Error('Sheet ID ' + id + ' nahi khuli — us sheet ko is Google account (jo Apps Script chala raha hai) ke saath Share → Editor karke add karo. (' + String(err && err.message || err) + ')');
  }
}

function sheet_() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(TAB);
  if (!sh) {
    sh = ss.insertSheet(TAB);
    sh.getRange(1, 1, 1, 4).setValues([['kind', 'version', 'updatedAt', 'chunks']]);
    try { sh.hideSheet(); } catch (e) { /* the only sheet cannot be hidden */ }
  }
  return sh;
}

function readAll_(sh) {
  const out = {};
  const lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 4) return out;
  const values = sh.getRange(2, 1, lastRow - 1, lastCol).getValues();
  values.forEach(function (row) {
    const kind = String(row[0] || '');
    if (KINDS.indexOf(kind) < 0) return;
    const count = Number(row[3]) || 0;
    const parts = [];
    for (let i = 0; i < count; i++) parts.push(String(row[4 + i] || '').replace(/^~/, ''));
    out[kind] = { v: String(row[1] || ''), data: parts.join(''), updatedAt: row[2] ? String(row[2]) : '' };
  });
  return out;
}

function captureRows_(sh, kinds) {
  const wanted = new Set(kinds);
  const lastRow = sh.getLastRow();
  const lastCol = Math.max(4, sh.getLastColumn());
  const rows = [];
  if (lastRow >= 2) {
    const values = sh.getRange(2, 1, lastRow - 1, lastCol).getValues();
    for (let i = 0; i < values.length; i++) {
      const kind = String(values[i][0] || '');
      if (wanted.has(kind)) rows.push({ row: i + 2, values: values[i].slice() });
    }
  }
  return { lastRow: lastRow, lastCol: lastCol, kinds: kinds.slice(), rows: rows };
}

function restoreCapturedRows_(sh, snap) {
  const wanted = new Set((snap.kinds || snap.rows.map(function (x) {
    return x && x.values ? String(x.values[0] || '') : '';
  })).filter(Boolean));
  // Roll back ONLY the record kinds in this transaction. Never clear unrelated APP_STORAGE rows.
  const lastRow = sh.getLastRow();
  const lastCol = Math.max(4, sh.getLastColumn());
  if (lastRow >= 2 && wanted.size) {
    const values = sh.getRange(2, 1, lastRow - 1, lastCol).getValues();
    for (let i = 0; i < values.length; i++) {
      if (wanted.has(String(values[i][0] || ''))) {
        sh.getRange(i + 2, 1, 1, lastCol).clearContent();
      }
    }
  }
  // Restore the exact previous row contents for each affected kind.
  snap.rows.forEach(function (item) {
    if (item.row < 2 || !item.values || !item.values.length) return;
    const width = Math.max(4, item.values.length);
    if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
    sh.getRange(item.row, 1, 1, width).setValues([item.values]);
  });
}



function historySheet_(ss) {
  let h = ss.getSheetByName(HISTORY_TAB);
  if (!h) {
    h = ss.insertSheet(HISTORY_TAB);
    h.getRange(1, 1, 1, 5).setValues([['savedAt', 'kind', 'version', 'chunks', 'encryptedDataChunks']]);
    try { h.hideSheet(); } catch (e) { /* cosmetic */ }
  }
  return h;
}

/** Sheet me date auto-format ho jaaye to bhi ISO string hi mile — recovery isi par snapshots group karti hai. */
function isoOf_(v) {
  if (v instanceof Date) return v.toISOString();
  const s = String(v == null ? '' : v);
  const d = new Date(s);
  return isNaN(d.getTime()) ? s : d.toISOString();
}

/**
 * ⏪ Recovery (v3.48) — APP_STORAGE_HISTORY ke purane encrypted records.
 * Default: sirf metadata (row, savedAt, kind, size). `withData` + `rows` dene par ciphertext bhi.
 * Ye kabhi decrypt nahi karta — data hamesha encrypted rehta hai.
 */
function readHistory_(h, rows, withData) {
  const out = [];
  const lastRow = h.getLastRow(), lastCol = h.getLastColumn();
  if (lastRow < 2 || lastCol < 5) return { entries: out, truncated: false };
  const want = rows && rows.length ? rows.slice(0, 40) : null;
  const maxChars = 6 * 1000 * 1000; // ek response me kitna ciphertext bhej sakte hain (safety)
  let used = 0, truncated = false;
  // Metadata (savedAt/kind/version/chunks) EK hi call me padho — 2000 rows par bhi turant chalta hai.
  const meta = h.getRange(2, 1, lastRow - 1, 4).getValues();
  for (let i = 0; i < meta.length; i++) {
    const r = i + 2;
    const row = meta[i];
    const kind = String(row[1] || '');
    if (KINDS.indexOf(kind) < 0) continue;
    if (want && want.indexOf(r) < 0) continue;
    const chunks = Number(row[3]) || 0;
    const entry = { row: r, savedAt: isoOf_(row[0]), kind: kind, version: String(row[2] || ''), chunks: chunks, bytes: chunks * CHUNK };
    if (withData) {
      const width = Math.max(1, Math.min(lastCol, 4 + chunks) - 4);
      const dataRow = h.getRange(r, 5, 1, width).getValues()[0];
      const parts = [];
      for (let j = 0; j < chunks; j++) parts.push(String(dataRow[j] || '').replace(/^~/, ''));
      const data = parts.join('');
      if (used + data.length > maxChars) truncated = true;
      else { entry.data = data; used += data.length; }
    }
    out.push(entry);
  }
  out.reverse(); // nayi save pehle
  return { entries: out, truncated: truncated };
}

/**
 * Keep the previous encrypted record before it is replaced.
 * IMPORTANT: this copies ciphertext only. It never decrypts passwords/settings.
 */
function backupPreviousRecord_(sh, rowIndex, kind) {
  try {
    if (rowIndex < 2) return;
    // sessions change constantly on every single login and have no recovery value.
    if (kind === 'sessions') return;
    const lastCol = sh.getLastColumn();
    if (lastCol < 5) return;
    const row = sh.getRange(rowIndex, 1, 1, lastCol).getValues()[0];
    if (String(row[0] || '') !== kind) return;
    const chunkCount = Number(row[3]) || 0;
    if (!chunkCount) return;
    const h = historySheet_(sh.getParent());
    const chunks = row.slice(4, 4 + chunkCount);
    // Trim BEFORE append so the journal stays bounded.
    const keepBeforeAppend = Math.max(1, HISTORY_MAX_ROWS - 1);
    const excessBefore = h.getLastRow() - 1 - keepBeforeAppend;
    if (excessBefore > 0) h.deleteRows(2, excessBefore);
    const next = h.getLastRow() + 1;
    h.getRange(next, 1, 1, 1).setNumberFormat('@'); // savedAt hamesha TEXT rahe (date auto-format se bachao)
    h.getRange(next, 1, 1, 4 + chunks.length).setValues([[
      new Date().toISOString(),
      String(row[0] || ''),
      String(row[1] || ''),
      String(row[3] || ''),
    ].concat(chunks)]);
    // Keep the history bounded so this protection cannot grow forever.
    const excess = h.getLastRow() - HISTORY_MAX_ROWS;
    if (excess > 0) h.deleteRows(2, excess);
  } catch (err) {
    // 🔐 Fail closed for every durable record except transient sessions.
    if (kind !== 'sessions') throw new Error('history backup failed for "' + kind + '": ' + String(err && err.message || err));
    Logger.log('backupPreviousRecord_ non-fatal error: ' + (err && err.message || err));
  }
}

function writeRecord_(sh, kind, record, nowIso) {
  if (!record || typeof record.data !== 'string') throw new Error('bad record for ' + kind);
  const chunks = [];
  for (let i = 0; i < record.data.length; i += CHUNK) chunks.push('~' + record.data.slice(i, i + CHUNK));
  if (!chunks.length) chunks.push('~');
  const width = 4 + chunks.length;
  if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
  let rowIndex = -1;
  const lastRow = sh.getLastRow();
  if (lastRow >= 2) {
    const kinds = sh.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < kinds.length; i++) if (String(kinds[i][0]) === kind) { rowIndex = i + 2; break; }
  }
  if (rowIndex < 0) rowIndex = Math.max(2, lastRow + 1);
  // Preserve the existing encrypted record BEFORE clearing/replacing it.
  backupPreviousRecord_(sh, rowIndex, kind);
  const lastCol = Math.max(sh.getLastColumn(), width);
  sh.getRange(rowIndex, 1, 1, lastCol).clearContent();
  const range = sh.getRange(rowIndex, 1, 1, width);
  range.setNumberFormat('@');
  range.setValues([[kind, record.v || '', String(nowIso || new Date().toISOString()), String(chunks.length)].concat(chunks)]);
}

/**
 * v3.58 — write ke turant baad sheet ko dobara padh kar confirm karo ki har record sach me
 * utar gaya: kind row mile, timestamp wahi ho jo abhi likha, aur chunk count expected se match kare.
 * Mismatch par throw — server ko saaf error milta hai (silent data-loss nahi).
 */
function verifyWrite_(sh, records, nowIso) {
  const lastRow = sh.getLastRow();
  const lastCol = sh.getLastColumn();
  if (lastRow < 2 || lastCol < 5) throw new Error('write verify failed: ' + TAB + ' tab is empty after save');
  const values = sh.getRange(2, 1, lastRow - 1, lastCol).getValues();
  Object.keys(records).forEach(function (kind) {
    const source = records[kind] || {};
    const expectedData = String(source.data || '');
    const expectedChunks = Math.max(1, Math.ceil(expectedData.length / CHUNK));
    let found = null;
    for (let i = 0; i < values.length; i++) if (String(values[i][0]) === kind) { found = values[i]; break; }
    if (!found) throw new Error('write verify failed: row for "' + kind + '" not found after save');
    if (String(found[2]) !== String(nowIso)) throw new Error('write verify failed: "' + kind + '" timestamp mismatch after save');
    if ((Number(found[3]) || 0) !== expectedChunks) throw new Error('write verify failed: "' + kind + '" chunk count ' + found[3] + ' ≠ expected ' + expectedChunks);
    const parts = [];
    for (let j = 0; j < expectedChunks; j++) parts.push(String(found[4 + j] || '').replace(/^~/, ''));
    if (parts.join('') !== expectedData) throw new Error('write verify failed: "' + kind + '" encrypted payload mismatch after save');
  });
}


function colIndex_(letters) {
  var s = String(letters || '').trim().toUpperCase();
  if (!/^[A-Z]{1,3}$/.test(s)) return 0;
  var n = 0;
  for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
  return n;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}


/** ▶ Editor me ek baar Run karo — Gmail READ permission maangta hai (Agents Complaints Summary ke liye). */
function authorizeComplaints() {
  const n = GmailApp.search('subject:"POS Related-Request"', 0, 1).length;
  Logger.log('Gmail read OK · test search threads: ' + n + ' · account: ' + Session.getEffectiveUser().getEmail());
}

// ---- v3.82: append idempotency log (last ~60 keys, ScriptProperties) -----------------------------------
var APPEND_KEYS_PROP = 'APPEND_KEYS_V1';
function appendKeysLoad_() {
  try { return JSON.parse(PropertiesService.getScriptProperties().getProperty(APPEND_KEYS_PROP) || '{}') || {}; } catch (e) { return {}; }
}
function appendKeyGet_(key) {
  if (!key) return null;
  var m = appendKeysLoad_();
  return m[key] ? { added: m[key].a, tab: m[key].t, atRow: m[key].r, spreadsheet: m[key].s || '', spreadsheetId: m[key].i || '', url: m[key].u || '' } : null;
}
function appendDone_(key, result) {
  try {
    if (key && result && result.ok) {
      var m = appendKeysLoad_();
      m[key] = { a: result.added, t: result.tab, r: result.atRow, s: result.spreadsheet || '', i: result.spreadsheetId || '', u: result.url || '', at: Date.now() };
      var ks = Object.keys(m);
      if (ks.length > 60) { ks.sort(function (a, b) { return m[a].at - m[b].at; }); ks.slice(0, ks.length - 60).forEach(function (k) { delete m[k]; }); }
      PropertiesService.getScriptProperties().setProperty(APPEND_KEYS_PROP, JSON.stringify(m));
    }
  } catch (e) { /* log optional — entry already written */ }
  return json_(result);
}


// ---- v3.90: duplicate-proof Tag Request writer ------------------------------------------------------
var TAG_KEY_HEAD = 'Entry Key';
function tagUpsert_(body) {
  var tabName = String(body.tab || TAG_REQUEST_DEFAULT_TAB).slice(0, 80);
  if (tabName === TAB && !body.spreadsheetId) throw new Error('APP_STORAGE tab me likhna allowed nahi — koi doosra tab naam do.');
  var ss = target_(body.spreadsheetId || TAG_REQUEST_SPREADSHEET_ID);
  var sh = ss.getSheetByName(tabName) || ss.insertSheet(tabName);
  var header = (Array.isArray(body.header) ? body.header : []).map(function (h) { return String(h == null ? '' : h).trim(); });
  var rows = Array.isArray(body.rows) ? body.rows.slice(0, 500) : [];
  var keys = Array.isArray(body.keys) ? body.keys.map(function (k) { return String(k || '').slice(0, 200); }) : [];
  var pos = Array.isArray(body.positions) ? body.positions.map(function (n) { return Math.max(0, Math.min(200, Number(n) || 0)); }) : [];
  if (!header.length || pos.length !== header.length || keys.length !== rows.length) throw new Error('bad tagupsert body');
  var maxPos = Math.max.apply(null, pos);
  // key column: found by its heading in row 1, else the first column after everything in use
  var lastCol = Math.max(sh.getLastColumn(), maxPos + 1);
  if (sh.getMaxColumns() < lastCol) sh.insertColumnsAfter(sh.getMaxColumns(), lastCol - sh.getMaxColumns());
  var row1 = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (v) { return String(v == null ? '' : v).trim(); });
  var kc = row1.indexOf(TAG_KEY_HEAD);
  if (kc < 0) {
    kc = Math.max(lastCol, maxPos + 1);
    if (sh.getMaxColumns() < kc + 1) sh.insertColumnsAfter(sh.getMaxColumns(), kc + 1 - sh.getMaxColumns());
    sh.getRange(1, kc + 1).setValue(TAG_KEY_HEAD);
    try { sh.hideColumns(kc + 1); } catch (e) {}
  }
  pos.forEach(function (c, i) { if (header[i] && !(row1[c] || '')) { var hc = sh.getRange(1, c + 1); hc.setValue(header[i]); try { hc.setFontWeight('bold'); } catch (e) {} } });
  var lastRow = sh.getLastRow();
  // keys already written
  var have = {};
  if (lastRow > 1) sh.getRange(2, kc + 1, lastRow - 1, 1).getValues().forEach(function (r) { var k = String(r[0] || '').trim(); if (k) have[k] = 1; });
  // rows written before v3.90 have no key: match them by date + agent ID + class + qty in the last 400 rows
  var fp = Array.isArray(body.fp) && body.fp.length === 4 ? body.fp.map(Number) : null, old = {};
  var tz = Session.getScriptTimeZone(), pad = function (x) { return ('0' + x).slice(-2); };
  var norm = function (v) {
    if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
    var t = String(v == null ? '' : v).trim().toUpperCase().replace(/\.0+$/, '');
    var m = t.match(/^(\d{1,2})[-\/](\d{1,2})[-\/](\d{4})$/); if (m) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);   // dd-mm-yyyy
    m = t.match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : t;
  };
  if (fp && lastRow > 1) {
    var from = Math.max(2, lastRow - 399), n = lastRow - from + 1;
    var cols = fp.map(function (i) { return sh.getRange(from, pos[i] + 1, n, 1).getValues(); });
    for (var r = 0; r < n; r++) { var f = cols.map(function (c) { return norm(c[r][0]); }); if (f[0] && f[1]) old[f.join('|')] = 1; }
  }
  var isBlank = function (r) { return !r.some(function (v) { return String(v == null ? '' : v).trim() !== ''; }); };
  var out = [], outKeys = [], skipped = 0;
  rows.forEach(function (r, i) {
    if (isBlank(r)) { out.push(r); outKeys.push(''); return; }
    var dup = (keys[i] && have[keys[i]]) || (fp && old[fp.map(function (j) { return norm(r[j]); }).join('|')]);
    if (dup) { skipped++; return; }
    out.push(r); outKeys.push(keys[i]);
  });
  // tidy spacers: none at the end, never two in a row, none at the very top of an empty tab
  var tidy = [], tk = [];
  out.forEach(function (r, i) { if (isBlank(r) && (!tidy.length ? lastRow <= 1 : isBlank(tidy[tidy.length - 1]))) return; tidy.push(r); tk.push(outKeys[i]); });
  while (tidy.length && isBlank(tidy[tidy.length - 1])) { tidy.pop(); tk.pop(); }
  var added = tidy.filter(function (r) { return !isBlank(r); }).length;
  if (!added) return { ok: true, tab: tabName, added: 0, skipped: skipped, spreadsheet: ss.getName(), spreadsheetId: ss.getId(), url: ss.getUrl() };
  // next free row = below the last filled cell of the mapped columns (other columns of the tab are never touched)
  var lastMapped = 1;
  if (lastRow > 1) pos.concat([kc]).forEach(function (c) { var v = sh.getRange(1, c + 1, lastRow, 1).getValues(); for (var k = v.length - 1; k >= 1; k--) { if (String(v[k][0] == null ? '' : v[k][0]).trim() !== '') { if (k + 1 > lastMapped) lastMapped = k + 1; break; } } });
  var startAt = lastMapped + 1;
  if (sh.getMaxRows() < startAt + tidy.length - 1) sh.insertRowsAfter(sh.getMaxRows(), startAt + tidy.length - 1 - sh.getMaxRows());
  var order = pos.map(function (c, i) { return { c: c, i: i }; }).sort(function (a, b) { return a.c - b.c; });
  var blocks = [], cur = null;
  order.forEach(function (o) { if (cur && o.c === cur.last + 1) { cur.items.push(o); cur.last = o.c; } else { cur = { first: o.c, last: o.c, items: [o] }; blocks.push(cur); } });
  // keys first: if Google stops half-way, a retry still sees these rows as written
  sh.getRange(startAt, kc + 1, tk.length, 1).setValues(tk.map(function (k) { return [k]; }));
  blocks.forEach(function (b) {
    var vals = tidy.map(function (r) { return b.items.map(function (o) { var v = r[o.i]; v = v === undefined || v === null ? '' : v; return typeof v === 'object' ? JSON.stringify(v) : v; }); });
    sh.getRange(startAt, b.first + 1, vals.length, b.items.length).setValues(vals);
  });
  SpreadsheetApp.flush();
  return { ok: true, tab: tabName, added: added, skipped: skipped, atRow: startAt, spreadsheet: ss.getName(), spreadsheetId: ss.getId(), url: ss.getUrl() };
}
