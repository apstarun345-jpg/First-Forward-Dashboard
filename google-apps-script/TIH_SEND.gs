/**
 * 📤 TIH SEND — Tag In Hand report mailer (bound to the "Chassis Auto Closer Report" sheet)
 *
 * Paste in: sheet → Extensions → Apps Script → replace Code.gs → Save → reload the sheet.
 * A menu "📤 TIH Send" appears:
 *   🔄 Refresh rows            — "Tag In Hand" tab (filled by the dashboard every 5 min) → "TIH Send" tab, keeps ticks + Status
 *   ✅ Send ticked rows        — only rows whose "Send" box is ticked
 *   📨 Send all pending        — every row whose Status is not "Sent"
 *   🧪 Test (one TL → me)      — one TL's PDF to an email you type (Status not marked Sent)
 *   ⏱️ Auto refresh ON (10 min)
 * Rule: TL name contains "APS" → each agent gets his own mail · otherwise one mail per TL with all its agents ·
 *       blank agent (GV) → one mail to the email in G1. Every mail has a PDF of that recipient's rows.
 * Mails go from the Google account that runs the menu (open the sheet as tarun.kumawat@apnapayment.com to send from it).
 */
var DATA = 'Tag In Hand', SEND = 'TIH Send', MASTER = 'Agent Master';
var SENDER_NAME = 'Tarun Kumawat';
var HEAD = ['Report Date', 'Channel', 'Tag ID', 'VRN', 'Reason', 'Agent ID', 'Agent Name', 'TL ID', 'TL Name', 'Send To', 'Recipient', 'Email', 'Send', 'Status', 'Row Key', 'Phone Number'];
var C = { day: 0, ch: 1, tag: 2, vrn: 3, reason: 4, aid: 5, an: 6, tlId: 7, tlName: 8, to: 9, rc: 10, em: 11, send: 12, st: 13, key: 14, ph: 15 };
var FIRST = 3;   // data starts on row 3 (row 1 = controls, row 2 = headers)

function onOpen() {
  SpreadsheetApp.getUi().createMenu('📤 TIH Send')
    .addItem('🔄 Refresh rows', 'refreshRows')
    .addSeparator()
    .addItem('✅ Send ticked rows', 'sendTicked')
    .addItem('📨 Send all pending', 'sendAllPending')
    .addItem('🧪 Test (one TL → my email)', 'sendTest')
    .addSeparator()
    .addItem('⏱️ Auto refresh ON (every 10 min)', 'setupTrigger')
    .addToUi();
}

function formulas_(n) {
  var M = "'" + MASTER + "'";
  var tlId = '=IF($F' + n + '="","",IFERROR(INDEX(' + M + '!$D:$D,MATCH($F' + n + ',' + M + '!$A:$A,0)),IFERROR(INDEX(' + M + '!$D:$D,MATCH($F' + n + ',' + M + '!$B:$B,0)),"")))';
  var tlName = '=IF($F' + n + '="","",IFERROR(INDEX(' + M + '!$E:$E,MATCH($F' + n + ',' + M + '!$A:$A,0)),IFERROR(INDEX(' + M + '!$E:$E,MATCH($F' + n + ',' + M + '!$B:$B,0)),"")))';
  var sendTo = '=IF($C' + n + '="","",IF($F' + n + '="","GV",IF($I' + n + '="","",IF(ISNUMBER(SEARCH("APS",$I' + n + ')),"Agent","TL"))))';
  var recip = '=IF($J' + n + '="","",IF($J' + n + '="GV","GV (blank agent)",IF($J' + n + '="Agent",$G' + n + ',$I' + n + ')))';
  var email = '=IF($J' + n + '="","",IF($J' + n + '="GV",$G$1,IF($J' + n + '="Agent",IFERROR(INDEX(' + M + '!$F:$F,MATCH($F' + n + ',' + M + '!$A:$A,0)),IFERROR(INDEX(' + M + '!$F:$F,MATCH($F' + n + ',' + M + '!$B:$B,0)),"")),IFERROR(INDEX(' + M + '!$G:$G,MATCH($H' + n + ',' + M + '!$H:$H,0)),""))))';
  return [tlId, tlName, sendTo, recip, email];
}

function sheet_(name) {
  var sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error('Tab "' + name + '" not found');
  return sh;
}

function ensureMaster_() {
  var ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(MASTER);
  if (!sh) { sh = ss.insertSheet(MASTER); sh.hideSheet(); }
  if (!sh.getRange('A1').getFormula()) {
    var id = '1AQZC4i7-MdO1jMC3PS-sWZHrizzaJm7G-tLW81gBdjk';
    sh.getRange('A1').setFormula('=IMPORTRANGE("' + id + '","Sheet4!A:E")');
    sh.getRange('F1').setFormula('=IMPORTRANGE("' + id + '","Sheet4!I:I")');
    sh.getRange('G1').setFormula('=IMPORTRANGE("' + id + '","TL_Email_Pivot!D:E")');
  }
}

/** "Tag In Hand" → "TIH Send" (newest first), keeping each row's tick + Status by Row Key */
function refreshRows() {
  ensureMaster_();
  var dsh = sheet_(DATA), ssh = sheet_(SEND);
  var d = dsh.getDataRange().getDisplayValues();
  var h = d[0] || [], ix = function (n) { return h.indexOf(n); };
  var di = { day: ix('Report Date'), vrn: ix('VRN'), tag: ix('Tag ID'), reason: ix('Reason'), aid: ix('Agent ID'), an: ix('Agent Name'), ch: ix('Channel'), key: ix('Row Key'), ph: ix('Phone Number') };
  if (di.key < 0 || di.tag < 0) throw new Error('"Tag In Hand" tab has no Row Key / Tag ID column yet');
  // keep old ticks + status
  var keep = {}, last = ssh.getLastRow();
  if (last >= FIRST) {
    var old = ssh.getRange(FIRST, 1, last - FIRST + 1, HEAD.length).getValues();
    old.forEach(function (r) { var k = String(r[C.key] || ''); if (k) keep[k] = { send: r[C.send] === true, st: String(r[C.st] || '') }; });
  }
  var rows = d.slice(1).filter(function (r) { return r[di.tag]; });
  var out = rows.map(function (r, i) {
    var n = FIRST + i, f = formulas_(n), k = keep[r[di.key]] || {};
    return [r[di.day], r[di.ch], r[di.tag], r[di.vrn], r[di.reason], r[di.aid], r[di.an], f[0], f[1], f[2], f[3], f[4], /^sent/i.test(k.st || '') ? false : !!k.send, k.st || '', r[di.key], di.ph >= 0 ? r[di.ph] : ''];
  });
  // controls (row 1) + headers (row 2)
  var gv = String(ssh.getRange('G1').getValue() || '');
  ssh.getRange(1, 1, 1, 10).setValues([['📤 Use the menu: TIH Send ▸ Send ticked / Send all pending', '', '', '', '', 'GV (blank agent) email →', gv, '', 'Last run', String(ssh.getRange('J1').getValue() || '')]]);
  ssh.getRange(2, 1, 1, HEAD.length).setValues([HEAD]);
  if (last >= FIRST) ssh.getRange(FIRST, 1, last - FIRST + 1, Math.max(HEAD.length, ssh.getLastColumn())).clearContent();
  if (out.length) {
    ssh.getRange(FIRST, 6, out.length, 1).setNumberFormat('@');
    ssh.getRange(FIRST, C.ph + 1, out.length, 1).setNumberFormat('@');          // long agent IDs stay text
    ssh.getRange(FIRST, 1, out.length, HEAD.length).setValues(out);
    ssh.getRange(FIRST, C.send + 1, out.length, 1).insertCheckboxes();
  }
  SpreadsheetApp.flush();
  return out.length;
}

function readSend_() {
  var ssh = sheet_(SEND), last = ssh.getLastRow();
  if (last < FIRST) return [];
  var v = ssh.getRange(FIRST, 1, last - FIRST + 1, HEAD.length).getDisplayValues();
  var chk = ssh.getRange(FIRST, C.send + 1, last - FIRST + 1, 1).getValues();
  return v.map(function (r, i) { return { row: FIRST + i, day: r[C.day], ch: r[C.ch], tag: r[C.tag], vrn: r[C.vrn], reason: r[C.reason], aid: r[C.aid], an: r[C.an], tlId: r[C.tlId], tlName: r[C.tlName], to: r[C.to], rc: r[C.rc], em: r[C.em], send: chk[i][0] === true, st: r[C.st], key: r[C.key], ph: r[C.ph] }; })
    .filter(function (x) { return x.key; });
}

function groups_(rows) {
  var map = {}, order = [];
  rows.forEach(function (r) {
    if (!r.to) return;
    var k = r.to === 'GV' ? 'G' : r.to === 'Agent' ? 'A:' + (r.aid || r.an) : 'T:' + String(r.tlId || r.tlName).toUpperCase();
    if (!map[k]) { map[k] = { kind: r.to === 'GV' ? 'GV' : r.to === 'Agent' ? 'Agent' : 'TL', name: r.to === 'GV' ? 'GV' : r.rc, email: r.em, rows: [] }; order.push(k); }
    if (!map[k].email && r.em) map[k].email = r.em;
    map[k].rows.push(r);
  });
  return order.map(function (k) { return map[k]; });
}

function esc_(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

function tableHtml_(g) {
  var rows = g.rows.slice().sort(function (a, b) { return String(a.an).localeCompare(String(b.an)) || String(a.day).localeCompare(String(b.day)); });
  var th = 'style="background:#0b1f4d;color:#fff;padding:6px 8px;text-align:left;font-size:11px"';
  var td = 'style="padding:5px 8px;border-bottom:1px solid #e2e8f0;font-size:11px"';
  return '<table style="border-collapse:collapse;width:100%;font-family:Arial,sans-serif"><tr><th ' + th + '>#</th><th ' + th + '>Report Date</th><th ' + th + '>Agent ID</th><th ' + th + '>Agent Name</th><th ' + th + '>Tag ID</th><th ' + th + '>VRN</th><th ' + th + '>Reason</th><th ' + th + '>Phone</th></tr>' +
    rows.map(function (r, i) { return '<tr' + (i % 2 ? ' style="background:#f8fafc"' : '') + '><td ' + td + '>' + (i + 1) + '</td><td ' + td + '>' + esc_(r.day) + '</td><td ' + td + '>' + esc_(r.aid || '—') + '</td><td ' + td + '>' + esc_(r.an || '—') + '</td><td ' + td + '>' + esc_(r.tag) + '</td><td ' + td + '>' + esc_(r.vrn) + '</td><td ' + td + '>' + esc_(r.reason) + '</td><td ' + td + '>' + esc_(r.ph || '') + '</td></tr>'; }).join('') + '</table>';
}

function mailFor_(g) {
  var days = []; g.rows.forEach(function (r) { if (r.day && days.indexOf(r.day) < 0) days.push(r.day); });
  var agents = {}; g.rows.forEach(function (r) { agents[r.aid || r.an || '-'] = 1; });
  var nA = Object.keys(agents).length;
  var who = g.kind === 'GV' ? 'GV (blank agent)' : g.kind + ' ' + g.name;
  var subject = 'Tag In Hand · ' + who;   // e.g. "Tag In Hand · TL UMESH SHARMA"
  var intro = g.kind === 'GV' ? 'Hi Team,' : 'Dear ' + esc_(g.name) + ',';
  var line = g.kind === 'TL' ? 'In the bank Tag In Hand report, ' + g.rows.length + ' tags of your ' + nA + ' agents have been hotlisted.' : 'In the bank Tag In Hand report, ' + g.rows.length + ' tags have been hotlisted.';
  var table = tableHtml_(g);
  var html = '<div style="font-family:Arial,sans-serif;font-size:13px;color:#0f172a">' + intro + '<br><br>' + line + ' Please contact the customer and get the tag affixed / resolved. The full list is attached as a PDF.<br><br>' + table + '<br>Regards,<br>' + SENDER_NAME + '<br>Apna Payment</div>';
  var pdf = pdfDoc_(g, who, days, nA);
  return { subject: subject, html: html, pdf: pdf };
}

/** PDF via a temporary Google Doc (keeps header colours + alignment exactly), then the Doc is trashed */
function pdfDoc_(g, who, days, nA) {
  var NAVY = '#0b1f4d', ZEBRA = '#f1f5f9', LINE = '#cbd5e1';
  var doc = DocumentApp.create('TIH_' + who.replace(/[^A-Za-z0-9]+/g, '_') + '_' + Date.now());
  var body = doc.getBody();
  body.setPageWidth(842).setPageHeight(595).setMarginTop(28).setMarginBottom(28).setMarginLeft(28).setMarginRight(28);
  body.clear();
  // title bar
  var t = body.appendTable([['Tag In Hand Report — ' + who]]);
  t.setBorderWidth(0);
  var tc = t.getCell(0, 0);
  tc.setBackgroundColor(NAVY).setPaddingTop(8).setPaddingBottom(8).setPaddingLeft(12);
  tc.editAsText().setBold(true).setFontSize(15).setForegroundColor('#ffffff').setFontFamily('Arial');
  var sub = body.appendParagraph(g.rows.length + ' tags  ·  ' + nA + ' agent(s)  ·  Report dates: ' + days.join(', '));
  sub.editAsText().setFontSize(10).setForegroundColor('#334155').setBold(false).setFontFamily('Arial');
  sub.setSpacingBefore(6).setSpacingAfter(8);
  // data table
  var head = ['#', 'Report Date', 'Agent ID', 'Agent Name', 'Tag ID', 'VRN', 'Reason', 'Phone'];
  var rows = g.rows.slice().sort(function (a, b) { return String(a.an).localeCompare(String(b.an)) || String(a.day).localeCompare(String(b.day)); });
  var cells = [head].concat(rows.map(function (r, i) { return [String(i + 1), r.day || '', r.aid || '—', r.an || '—', r.tag || '', r.vrn || '', r.reason || '', r.ph || '']; }));
  var tb = body.appendTable(cells);
  tb.setBorderColor(LINE).setBorderWidth(0.5);
  var widths = [24, 64, 116, 112, 148, 74, 172, 76];
  for (var c = 0; c < widths.length; c++) tb.setColumnWidth(c, widths[c]);
  for (var r = 0; r < tb.getNumRows(); r++) {
    var row = tb.getRow(r);
    for (var k = 0; k < row.getNumCells(); k++) {
      var cell = row.getCell(k);
      cell.setPaddingTop(3).setPaddingBottom(3).setPaddingLeft(5).setPaddingRight(5).setVerticalAlignment(DocumentApp.VerticalAlignment.CENTER);
      var p = cell.getChild(0).asParagraph();
      p.setAlignment(k === 0 ? DocumentApp.HorizontalAlignment.CENTER : DocumentApp.HorizontalAlignment.LEFT).setSpacingBefore(0).setSpacingAfter(0);
      var tx = cell.editAsText().setFontFamily('Arial');
      if (r === 0) { cell.setBackgroundColor(NAVY); tx.setBold(true).setFontSize(9).setForegroundColor('#ffffff'); }
      else { if (r % 2 === 0) cell.setBackgroundColor(ZEBRA); tx.setBold(false).setFontSize(8.5).setForegroundColor('#0f172a'); }
    }
  }
  var foot = body.appendParagraph('Apna Payment · generated ' + Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd-MM-yyyy HH:mm') + ' IST');
  foot.editAsText().setFontSize(8).setForegroundColor('#64748b').setBold(false);
  foot.setSpacingBefore(8);
  doc.saveAndClose();
  var file = DriveApp.getFileById(doc.getId());
  var pdf = file.getAs('application/pdf').setName('TagInHand_' + who.replace(/[^A-Za-z0-9]+/g, '_') + '.pdf');
  file.setTrashed(true);
  return pdf;
}

function send_(picked, testTo) {
  var ssh = sheet_(SEND), gs = groups_(picked), ok = 0, bad = 0;
  var stamp = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd-MM-yyyy HH:mm');
  for (var i = 0; i < gs.length; i++) {
    var g = gs[i], to = testTo || g.email, status;
    if (!to) { status = 'Not sent: no email'; bad++; }
    else if (MailApp.getRemainingDailyQuota() < 1) { status = 'Not sent: daily mail limit reached'; bad++; }
    else {
      try {
        var m = mailFor_(g);
        MailApp.sendEmail({ to: to, subject: (testTo ? '[TEST] ' : '') + m.subject, htmlBody: m.html, name: SENDER_NAME, attachments: [m.pdf] });
        status = (testTo ? 'TEST ✓ ' : 'Sent ✓ ') + stamp + ' → ' + to; ok++;
      } catch (e) { status = 'Not sent: ' + String(e && e.message || e).slice(0, 80); bad++; }
    }
    g.rows.forEach(function (r) { ssh.getRange(r.row, C.st + 1).setValue(status); ssh.getRange(r.row, C.send + 1).setValue(false); });
    if (testTo) break;
  }
  ssh.getRange('J1').setValue(stamp + ' · ' + ok + ' sent' + (bad ? ' · ' + bad + ' not sent' : '') + (testTo ? ' (test)' : ''));
  SpreadsheetApp.flush();
  return { ok: ok, bad: bad };
}

function sendTicked() {
  refreshRows();
  var rows = readSend_().filter(function (r) { return r.send && !/^sent/i.test(r.st); });
  if (!rows.length) { SpreadsheetApp.getUi().alert('No ticked rows to send.'); return; }
  var r = send_(rows);
  SpreadsheetApp.getUi().alert('Done: ' + r.ok + ' mail(s) sent' + (r.bad ? ', ' + r.bad + ' not sent (see Status)' : '') + '.');
}

function sendAllPending() {
  refreshRows();
  var rows = readSend_().filter(function (r) { return !/^sent/i.test(r.st); });
  if (!rows.length) { SpreadsheetApp.getUi().alert('Nothing pending.'); return; }
  var n = groups_(rows).length;
  var ui = SpreadsheetApp.getUi();
  if (ui.alert('Send ' + n + ' mail(s) for ' + rows.length + ' rows?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var r = send_(rows);
  ui.alert('Done: ' + r.ok + ' mail(s) sent' + (r.bad ? ', ' + r.bad + ' not sent (see Status)' : '') + '.');
}

function sendTest() {
  refreshRows();
  var ui = SpreadsheetApp.getUi();
  var p = ui.prompt('Test mail', 'Send ONE TL report (PDF) to this email:', ui.ButtonSet.OK_CANCEL);
  if (p.getSelectedButton() !== ui.Button.OK) return;
  var to = String(p.getResponseText() || '').trim();
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(to)) { ui.alert('Email is not valid.'); return; }
  var tl = readSend_().filter(function (r) { return r.to === 'TL'; });
  if (!tl.length) { ui.alert('No TL rows found.'); return; }
  var first = groups_(tl)[0];
  send_(first.rows, to);
  ui.alert('Test sent to ' + to + ' (TL ' + first.name + ', ' + first.rows.length + ' tags).');
}

function setupTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'refreshRows') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('refreshRows').timeBased().everyMinutes(10).create();
  SpreadsheetApp.getUi().alert('Auto refresh is ON — "TIH Send" updates every 10 minutes.');
}
