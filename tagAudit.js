/* 🧾 Tag Tracker → sold tags that are missing in GV Master: EIR rows without an issuing agent, compared with the Tag IDs of GV Master, day by day.
   (Was the audit of the old Bulk Tag Status page; the rest of that page is Tag Tracker now.) */
window.FF = window.FF || {};
(function (FF) {
  'use strict';

  const U = FF.util || {};
  const D = FF.data || {};
  const PAGE_TITLE = 'Bulk Tag Status';
  const MAX_RECORDS = 250;
  const QUERY_CHUNK = 25;
  const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
  const AUDIT_PAGE_SIZE = 25000;
  const AUDIT_HARD_CAP = 250000;
  const AUDIT_DETAIL_PAGE_SIZE = 50;
  const state = {
    root: null, results: [], filter: 'all', query: '', busy: false,
    fresh: true, selectedFile: '', lastCheckedAt: '', warnings: [],
    parsedCount: 0, errors: {}, queryGeneration: 0,
    audit: {
      loading: false, loaded: false, generation: 0, fresh: true,
      groups: [], detailRows: [], detailHeaders: [], expandedDate: '',
      detailPage: 0, detailLoading: false, warnings: [], error: '',
      eirBlankRows: 0, skippedNoTagId: 0, gvTagCount: 0, checkedAt: '',
      truncatedEir: false, truncatedGv: false, eirSheet: 'EIR', eirCols: [],
      tagColumn: '', dateColumn: '', issuingColumn: '', masterTagColumn: ''
    }
  };

  const esc = (v) => typeof U.esc === 'function'
    ? U.esc(String(v == null ? '' : v))
    : String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clean = (v) => String(v == null ? '' : v).replace(/^\uFEFF/, '').trim();
  const normId = (v) => clean(v).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const normHeader = (v) => clean(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const validCol = (v) => /^[A-Z]{1,3}$/i.test(String(v || '').trim());
  const uniq = (a) => [...new Set((a || []).filter(Boolean))];
  const chunks = (a, size) => {
    const out = [];
    for (let i = 0; i < a.length; i += size) out.push(a.slice(i, i + size));
    return out;
  };
  const col = (key, fallback) => {
    const v = clean(key || fallback || '').toUpperCase();
    return validCol(v) ? v : '';
  };
  const valAt = (row, letters) => {
    const out = {};
    const labels = uniq(letters.map((x) => x.col));
    letters.forEach((x) => {
      const idx = labels.indexOf(x.col);
      out[x.key] = idx >= 0 ? clean(D.cellText ? D.cellText(row[idx]) : row[idx]) : '';
    });
    return out;
  };
  const dateRank = (v) => {
    const d = U.parseDate ? U.parseDate(v) : null;
    if (d instanceof Date && !isNaN(d.getTime())) return d.getTime();
    const n = Date.parse(v || '');
    return Number.isFinite(n) ? n : 0;
  };
  const dateLabel = (v) => clean(v) || '—';
  const sourceText = (v) => clean(v) || '—';
  const rowSignature = (src, r) => [
    src, normId(r.tagId), normId(r.vrn), normId(r.barcode || r.serial),
    normId(r.agentId), normId(r.agentName), normId(r.date), normId(r.status)
  ].join('|');
  const rowKeys = (r) => uniq([r.tagId, r.vrn, r.regNumber, r.barcode, r.serial].map(normId).filter(Boolean));




  /** Sheet me jo column hai hi nahi (NO_COLUMN: M) use query se hata kar dobara try — poora source fail nahi hota. */
  function showToast(message, kind) {
    if (U && U.toast) U.toast(message, kind || 'info');
  }

  // --------------------------------------- EIR blank-issuer audit
  function columnName(index) {
    if (U.colLetter) return U.colLetter(index);
    let n = Number(index) + 1, out = '';
    while (n > 0) { const r = (n - 1) % 26; out = String.fromCharCode(65 + r) + out; n = Math.floor((n - 1) / 26); }
    return out;
  }
  function headerIndex(cols, aliases) {
    for (const alias of aliases || []) {
      const wanted = normId(alias);
      for (let i = 0; i < (cols || []).length; i++) {
        const label = normId(cols[i] && cols[i].label || '');
        if (label && label === wanted) return i;
      }
    }
    return -1;
  }
  function rowText(row, index, cols) {
    if (index < 0 || index >= (row || []).length) return '';
    return clean(D.cellText ? D.cellText(row[index], (cols || [])[index]) : row[index]);
  }
  function dateKeyFromCell(cell, colMeta) {
    let d = D.cellDate ? D.cellDate(cell, colMeta) : null;
    if (!d || typeof d.getTime !== 'function' || !Number.isFinite(d.getTime())) {
      const textValue = D.cellText ? D.cellText(cell, colMeta) : cell;
      d = U.parseDate ? U.parseDate(textValue) : null;
    }
    if (!d || typeof d.getTime !== 'function' || !Number.isFinite(d.getTime())) return '';
    return U.dateKey ? U.dateKey(d) : [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  }
  function auditDateLabel(key) {
    if (!key || key === '__NO_DATE__') return 'Date not available';
    const d = U.parseDate ? U.parseDate(key) : new Date(key + 'T00:00:00');
    return d && !isNaN(d.getTime()) && U.labelDate ? U.labelDate(d, true) : key;
  }
  function queryGid(sheet) {
    const cfg = FF.config || {};
    const tab = cfg.tabBy ? cfg.tabBy(sheet) : null;
    if (sheet === 'GV Master') return (cfg.gv && cfg.gv.master && cfg.gv.master.gid) || (tab && tab.gid) || '';
    return (tab && tab.gid) || '';
  }
  async function discoverColumns(sheet, fresh) {
    const table = await D.query(sheet, 'select * limit 1', {
      gid: queryGid(sheet), fresh: !!fresh, timeoutMs: 55000
    });
    if (!table || !Array.isArray(table.cols) || !table.cols.length) throw new Error(sheet + ' column headings not found.');
    return table.cols;
  }
  function buildAuditGroups(candidateRows, gvTagIds, tagIndex, dateIndex, issuerIndex, cols) {
    const groups = new Map();
    let eirBlankRows = 0, skippedNoTagId = 0;
    for (const row of candidateRows || []) {
      if (rowText(row, issuerIndex, cols)) continue;
      eirBlankRows++;
      const tagId = rowText(row, tagIndex, cols);
      const normalized = normId(tagId);
      if (!normalized) { skippedNoTagId++; continue; }
      if (gvTagIds.has(normalized)) continue;
      const dateKey = dateKeyFromCell(row[dateIndex], cols[dateIndex]) || '__NO_DATE__';
      let group = groups.get(dateKey);
      if (!group) {
        group = { key: dateKey, tagIds: new Map(), eirRows: 0 };
        groups.set(dateKey, group);
      }
      group.eirRows++;
      if (!group.tagIds.has(normalized)) group.tagIds.set(normalized, tagId);
    }
    const list = [...groups.values()].map((g) => ({
      key: g.key, label: auditDateLabel(g.key),
      count: g.tagIds.size, eirRows: g.eirRows,
      tagIds: [...g.tagIds.values()], normalizedIds: [...g.tagIds.keys()]
    })).sort((a, b) => {
      if (a.key === '__NO_DATE__') return 1;
      if (b.key === '__NO_DATE__') return -1;
      return b.key.localeCompare(a.key);
    });
    return { groups: list, eirBlankRows, skippedNoTagId };
  }
  async function fetchPagedRows(sheet, selectPart, wherePart, fresh, onPage) {
    const rows = [];
    let offset = 0, truncated = false, cols = [];
    while (offset < AUDIT_HARD_CAP) {
      const tq = 'select ' + selectPart + ' where ' + wherePart + ' limit ' + AUDIT_PAGE_SIZE + ' offset ' + offset;
      const table = await D.query(sheet, tq, { gid: queryGid(sheet), fresh: !!fresh, timeoutMs: 55000 });
      const pageRows = table && Array.isArray(table.rows) ? table.rows : [];
      if (!cols.length && table && Array.isArray(table.cols)) cols = table.cols;
      rows.push(...pageRows);
      offset += pageRows.length;
      if (typeof onPage === 'function') onPage(rows.length);
      if (pageRows.length < AUDIT_PAGE_SIZE) return { rows, cols, truncated: false };
      if (offset >= AUDIT_HARD_CAP) {
        const probe = await D.query(sheet, 'select ' + selectPart + ' where ' + wherePart + ' limit 1 offset ' + offset, {
          gid: queryGid(sheet), fresh: !!fresh, timeoutMs: 55000
        });
        truncated = !!(probe && probe.rows && probe.rows.length);
        break;
      }
    }
    return { rows, cols, truncated };
  }
  async function fetchMasterTagIds(tagCol, fresh, onPage) {
    const ids = new Set();
    let offset = 0, truncated = false;
    while (offset < AUDIT_HARD_CAP) {
      const tq = 'select ' + tagCol + ' where ' + tagCol + ' is not null limit ' + AUDIT_PAGE_SIZE + ' offset ' + offset;
      const table = await D.query('GV Master', tq, { gid: queryGid('GV Master'), fresh: !!fresh, timeoutMs: 55000 });
      const rows = table && Array.isArray(table.rows) ? table.rows : [];
      rows.forEach((row) => {
        const id = normId(rowText(row, 0, table.cols || []));
        if (id) ids.add(id);
      });
      offset += rows.length;
      if (typeof onPage === 'function') onPage(ids.size);
      if (rows.length < AUDIT_PAGE_SIZE) return { ids, truncated: false };
      if (offset >= AUDIT_HARD_CAP) {
        const probe = await D.query('GV Master', 'select ' + tagCol + ' where ' + tagCol + ' is not null limit 1 offset ' + offset, {
          gid: queryGid('GV Master'), fresh: !!fresh, timeoutMs: 55000
        });
        truncated = !!(probe && probe.rows && probe.rows.length);
        break;
      }
    }
    return { ids, truncated };
  }
  async function runBlankIssuerAudit(root, opts) {
    const auto = !!(opts && opts.auto);   // page khulte hi background scan: cache use, toast nahi
    const audit = state.audit;
    if (audit.loading) return;
    const generation = ++audit.generation;
    // 🚀 v3.125.179 — scan ab page se bandha nahi: background me (page khule bina) bhi chalta hai, aur
    // dobara scan ke dauraan old result dikhta rehta hai (keep) — page kholte hi data turant.
    const keep = auto && audit.loaded && audit.groups.length > 0;
    audit.loading = true; audit.error = ''; audit.warnings = keep ? audit.warnings : [];
    if (!keep) { audit.loaded = false; audit.groups = []; audit.detailRows = []; audit.detailHeaders = []; audit.expandedDate = ''; audit.detailPage = 0; }
    audit.fresh = auto ? false : !!((root && root.querySelector('#bts-fresh')) || {}).checked;
    audit.startedAt = Date.now();
    audit.truncatedEir = false; audit.truncatedGv = false;
    renderAudit(state.root);
    const btn = () => state.root && state.root.querySelector('#bts-audit-scan');
    if (btn()) { btn().disabled = true; btn().textContent = '⏳ Scanning…'; }
    try {
      const eCfg = (FF.config && FF.config.eir) || {};
      const mCfg = (((FF.config || {}).gv || {}).master) || {};
      const eirName = eCfg.sheet || 'EIR';
      const eirCols = await discoverColumns(eirName, audit.fresh);
      const issuerIdx = headerIndex(eirCols, ['TAG_ISSUING_AGENT_ID']);
      if (issuerIdx < 0) throw new Error('The EIR heading "TAG_ISSUING_AGENT_ID" was not found. Check the EIR header row and the exact column heading.');
      let tagIdx = headerIndex(eirCols, ['TAG_ID_NUMBER', 'TAG_ID', 'TAGID', 'FASTAG_TAG_ID', 'FASTAG_ID']);
      if (tagIdx < 0) {
        const fallback = col(eCfg.tagId, 'A');
        tagIdx = U.colIndex ? U.colIndex(fallback) : -1;
      }
      let dateIdx = headerIndex(eirCols, ['TAG_ISSUANCE_DATE', 'TAG_ISSUED_DATE', 'ISSUANCE_DATE', 'ISSUE_DATE', 'TXN_DATE', 'TRANSACTION_DATE', 'DATE']);
      if (dateIdx < 0) {
        const fallback = col(eCfg.date, 'AA');
        dateIdx = U.colIndex ? U.colIndex(fallback) : -1;
      }
      if (tagIdx < 0 || tagIdx >= eirCols.length) throw new Error('The Tag ID column was not identified in EIR.');
      if (dateIdx < 0 || dateIdx >= eirCols.length) throw new Error('The date column was not identified in EIR.');
      const issuerCol = columnName(issuerIdx), tagCol = columnName(tagIdx), dateCol = columnName(dateIdx);
      audit.eirSheet = eirName; audit.eirCols = eirCols;
      audit.tagColumn = tagCol; audit.dateColumn = dateCol; audit.issuingColumn = issuerCol;
      auditProg('GV Master ke Tag IDs loading…', 5);
      const masterCols = await discoverColumns('GV Master', audit.fresh);
      let gvTagIdx = headerIndex(masterCols, ['TAG_ID_NUMBER', 'TAG_ID', 'TAGID', 'FASTAG_TAG_ID', 'FASTAG_ID']);
      if (gvTagIdx < 0) {
        const fallback = col(mCfg.tagId, 'I');
        gvTagIdx = U.colIndex ? U.colIndex(fallback) : -1;
      }
      if (gvTagIdx < 0 || gvTagIdx >= masterCols.length) throw new Error('The Tag ID column was not identified in GV Master.');
      const gvTagCol = columnName(gvTagIdx);
      audit.masterTagColumn = gvTagCol;
      const master = await fetchMasterTagIds(gvTagCol, audit.fresh, (n) => auditProg('GV Master tag IDs loaded: ' + n.toLocaleString('en-IN'), 5 + Math.min(35, n / AUDIT_HARD_CAP * 35)));
      audit.truncatedGv = master.truncated;
      if (master.truncated) audit.warnings.push('GV Master reached the 2,50,000 rows scan limit. Treat the summary as partial; there is no guarantee that all tags were excluded.');
      auditProg('Scanning the blank TAG_ISSUING_AGENT_ID rows of EIR…', 42);
      const eir = await fetchPagedRows(eirName, [tagCol, dateCol, issuerCol].join(', '), issuerCol + ' is null', audit.fresh, (n) => auditProg('EIR blank issuer rows scanned: ' + n.toLocaleString('en-IN'), 42 + Math.min(45, n / AUDIT_HARD_CAP * 45)));
      const remapped = buildAuditGroups(eir.rows, master.ids, 0, 1, 2, eir.cols);
      audit.groups = remapped.groups;
      audit.eirBlankRows = remapped.eirBlankRows;
      audit.skippedNoTagId = remapped.skippedNoTagId;
      audit.gvTagCount = master.ids.size;
      audit.truncatedEir = eir.truncated;
      if (audit.truncatedEir) audit.warnings.push('The EIR scan reached the 2,50,000 rows limit. Date-wise counts are partial.');
      if (audit.truncatedGv) audit.warnings.push('Some IDs may not have been excluded because of the GV Master scan limit; be sure to verify the latest full check.');
      if (keep) { audit.detailRows = []; audit.detailHeaders = []; audit.expandedDate = ''; audit.detailPage = 0; }
      audit.loaded = true; audit.fromCache = false;
      audit.checkedAt = new Date().toISOString();
      auditPersist();
      auditProg('Scan complete · ' + audit.groups.reduce((n, g) => n + g.count, 0).toLocaleString('en-IN') + ' eligible unique tags', 100);
      renderAudit(state.root);
      if (!auto) showToast('✅ Date-wise EIR audit complete: ' + audit.groups.reduce((n, g) => n + g.count, 0).toLocaleString('en-IN') + ' unique tags.', 'ok');
    } catch (err) {
      if (generation === audit.generation) {
        if (keep) { audit.warnings = ['The background refresh could not run (' + clean(err && err.message || err) + ') — the old result is shown below. Press "Scan & Count by Date" and try again.']; renderAudit(state.root); return; }
        audit.error = clean(err && err.message || err);
        audit.loaded = false;
        renderAudit(state.root);
        if (!auto) showToast('EIR blank-issuer audit fail: ' + audit.error, 'err');
      }
    } finally {
      if (generation === audit.generation) {
        audit.loading = false;
        if (btn()) { btn().disabled = false; btn().textContent = '🔄 Scan & Count by Date'; }
        renderAudit(state.root);
      }
    }
  }
  const AUDIT_LS = 'ffBtsAuditV1';
  function auditProg(label, percent) { state.audit.prog = { label: label || '', pct: Number(percent) || 0 }; paintAuditProgress(state.root, label, percent); }
  function auditPersist() {
    const a = state.audit;
    const base = { at: a.checkedAt, eirBlankRows: a.eirBlankRows, skippedNoTagId: a.skippedNoTagId, gvTagCount: a.gvTagCount, truncatedEir: a.truncatedEir, truncatedGv: a.truncatedGv, eirSheet: a.eirSheet, eirCols: a.eirCols, tagColumn: a.tagColumn, dateColumn: a.dateColumn, issuingColumn: a.issuingColumn, masterTagColumn: a.masterTagColumn, warnings: a.warnings };
    try { localStorage.setItem(AUDIT_LS, JSON.stringify({ ...base, groups: a.groups })); }
    catch { try { localStorage.setItem(AUDIT_LS, JSON.stringify({ ...base, groups: a.groups.map((g) => ({ ...g, normalizedIds: [] })) })); } catch { /* quota: sirf memory me */ } }
  }
  function auditRestore() { // reload ke baad bhi pichhla result turant (12 ghante tak)
    try {
      const o = JSON.parse(localStorage.getItem(AUDIT_LS) || 'null'), a = state.audit;
      if (!o || !o.at || !Array.isArray(o.groups) || Date.now() - new Date(o.at).getTime() > 12 * 3600e3) return;
      Object.assign(a, { groups: o.groups, eirBlankRows: o.eirBlankRows || 0, skippedNoTagId: o.skippedNoTagId || 0, gvTagCount: o.gvTagCount || 0, truncatedEir: !!o.truncatedEir, truncatedGv: !!o.truncatedGv, eirSheet: o.eirSheet || 'EIR', eirCols: o.eirCols || [], tagColumn: o.tagColumn || '', dateColumn: o.dateColumn || '', issuingColumn: o.issuingColumn || '', masterTagColumn: o.masterTagColumn || '', warnings: o.warnings || [], checkedAt: o.at, loaded: true, fromCache: true });
    } catch { /* ignore */ }
  }
  const auditStale = (ms) => { const a = state.audit; return !a.checkedAt || (Date.now() - new Date(a.checkedAt).getTime()) > ms; };
  /** Background me pehle se taiyaar rakho (site khulte hi + har 20 min) — page kholne par intezaar nahi. */
  function prewarmAudit() {
    const a = state.audit;
    if (a.loading || a.error && !a.loaded) { if (a.loading) return; }
    if (a.loaded && !auditStale(2 * 3600e3)) return;
    a.error = '';
    runBlankIssuerAudit(state.root, { auto: true });
  }
  function paintAuditProgress(root, label, percent) {
    const wrap = root && root.querySelector('#bts-audit-progress');
    const text = root && root.querySelector('#bts-audit-progress-label');
    const bar = root && root.querySelector('#bts-audit-progress-fill');
    if (text) text.textContent = label || '';
    if (bar) bar.style.width = Math.max(0, Math.min(100, Number(percent) || 0)) + '%';
    if (wrap) wrap.hidden = !label;
  }
  function auditCsvDownload(filename, headers, rows) {
    const csv = [headers, ...(rows || [])].map((row) => row.map((v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"').join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = ((window.FF && FF.util && FF.util.niceFileName) ? FF.util.niceFileName(filename) : filename);
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  async function loadAuditDateDetails(root, dateKey) {
    const audit = state.audit;
    const group = audit.groups.find((g) => g.key === dateKey);
    if (!group || audit.detailLoading) return;
    const generation = audit.generation;
    audit.detailLoading = true; audit.expandedDate = dateKey; audit.detailRows = []; audit.detailPage = 0;
    renderAudit(root);
    try {
      const requested = new Set(group.normalizedIds);
      const issuerCol = audit.issuingColumn, dateCol = audit.dateColumn;
      let resultRows = [], queryTruncated = false;
      if (dateKey !== '__NO_DATE__') {
        const where = issuerCol + " is null and " + dateCol + " = date '" + dateKey + "'";
        try {
          const result = await fetchPagedRows(audit.eirSheet, '*', where, audit.fresh, () => {});
          resultRows = result.rows; queryTruncated = result.truncated;
        } catch (err) {
          audit.warnings.push('Date-wise full-row query failed; exact Tag ID fallback use hoga: ' + clean(err && err.message || err));
        }
      }
      const tagIndex = U.colIndex ? U.colIndex(audit.tagColumn) : -1;
      const dateIndex = U.colIndex ? U.colIndex(audit.dateColumn) : -1;
      const issuerIndex = U.colIndex ? U.colIndex(audit.issuingColumn) : -1;
      const filtered = (rows) => rows.filter((row) => {
        const id = normId(rowText(row, tagIndex, audit.eirCols));
        const issuing = rowText(row, issuerIndex, audit.eirCols);
        const day = dateKeyFromCell(row[dateIndex], audit.eirCols[dateIndex]) || '__NO_DATE__';
        return requested.has(id) && !issuing && day === dateKey;
      });
      let matching = filtered(resultRows);
      // Some sheets store date-time or text-formatted values. If direct date query has no exact
      // rows, look up the date's candidate Tag IDs and re-check date + blank issuer client-side.
      if (!matching.length && requested.size) {
        audit.warnings.push('The date filter returned no direct rows; the exact Tag ID fallback was used.');
        const ids = [...group.tagIds];
        const blocks = chunks(ids, 25);
        const fallbackRows = [];
        for (let i = 0; i < blocks.length; i++) {
          if (generation !== audit.generation) return;
          const predicates = blocks[i].map((id) => audit.tagColumn + ' = ' + (D.lit ? D.lit(id) : '"' + id.replace(/"/g, '') + '"'));
          const where = issuerCol + ' is null and (' + predicates.join(' or ') + ')';
          const t = await D.query(audit.eirSheet, 'select * where ' + where + ' limit 5000', {
            gid: queryGid(audit.eirSheet), fresh: audit.fresh, timeoutMs: 55000
          });
          fallbackRows.push(...(t.rows || []));
          if ((t.rows || []).length >= 5000) queryTruncated = true;
        }
        resultRows = fallbackRows;
        matching = filtered(resultRows);
      }
      audit.detailHeaders = audit.eirCols.map((colDef, i) => ({
        letter: columnName(i), label: clean(colDef && colDef.label) || columnName(i),
        header: columnName(i) + ' · ' + (clean(colDef && colDef.label) || 'Column ' + columnName(i))
      }));
      audit.detailRows = matching.map((row) => audit.detailHeaders.map((h, i) => rowText(row, i, audit.eirCols)));
      audit.detailLoading = false;
      if (queryTruncated) audit.warnings.push('The detailed query for this date reached the 2,50,000 row limit; the export/details may be partial.');
      if (!audit.detailRows.length) audit.warnings.push('Tags were found in the summary, but the exact match was not verified in the detailed query. Check the EIR row format/date type.');
      renderAudit(root);
    } catch (err) {
      audit.detailLoading = false;
      audit.warnings.push('Detail query failed: ' + clean(err && err.message || err));
      renderAudit(root);
      showToast('Date detail load fail: ' + clean(err && err.message || err), 'err');
    }
  }
  function renderAudit(root) {
    if (!root || state.root !== root) return;
    const audit = state.audit;
    const summaryHost = root.querySelector('#bts-audit-summary');
    const detailHost = root.querySelector('#bts-audit-details');
    const exportButton = root.querySelector('#bts-audit-export');
    if (exportButton) exportButton.disabled = !audit.groups.length;
    { const pg = audit.prog || {}, ageMin = audit.checkedAt ? Math.max(0, Math.round((Date.now() - new Date(audit.checkedAt).getTime()) / 60e3)) : 0;
      paintAuditProgress(root, audit.loading ? ((audit.loaded ? '🔄 A new scan is running in the background (below ' + ageMin + ' min old result) · ' : '') + (pg.label || 'The EIR audit scan is running…')) : (audit.loaded && ageMin >= 1 ? '✅ ' + ageMin + ' min ago ka scan' : ''), audit.loading ? (pg.pct || 3) : (audit.loaded ? 100 : 0)); }
    if (!summaryHost) return;
    if (audit.error) {
      summaryHost.innerHTML = '<div class="bts-audit-error"><b>The audit scan could not run</b><p>' + esc(audit.error) + '</p><small>Verify the exact EIR heading TAG_ISSUING_AGENT_ID, the Tag ID and the date column.</small></div>';
    } else if (!audit.loaded) {
      summaryHost.innerHTML = '<div class="bts-empty"><span class="bts-empty-icon">🧾</span><b>The date-wise audit has not run yet</b><small>On scanning, the blank TAG_ISSUING_AGENT_ID rows in EIR are compared with the GV Master Tag IDs. Only tags absent from GV Master are counted.</small></div>';
    } else {
      const groups = audit.groups || [];
      const eligible = groups.reduce((n, g) => n + g.count, 0);
      const warnHtml = audit.warnings.length ? '<div class="bts-warnings"><b>⚠️ Audit warning</b><ul>' + uniq(audit.warnings).slice(0, 5).map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul></div>' : '';
      const rows = groups.map((g) => '<tr><td><button type="button" class="btn small bts-audit-date" data-bts-audit-date="' + esc(g.key) + '">' + esc(g.label) + '</button></td><td class="num"><button type="button" class="btn small primary bts-audit-count" data-bts-audit-date="' + esc(g.key) + '" title="Is date ka poora data dekhein">' + g.count.toLocaleString('en-IN') + '</button></td><td class="num">' + g.eirRows.toLocaleString('en-IN') + '</td></tr>').join('');
      summaryHost.innerHTML = '<div class="bts-audit-metrics"><div><span>Eligible unique tags</span><b>' + eligible.toLocaleString('en-IN') + '</b></div><div><span>Blank issuer rows scanned</span><b>' + audit.eirBlankRows.toLocaleString('en-IN') + '</b></div><div><span>GV Master tag IDs compared</span><b>' + audit.gvTagCount.toLocaleString('en-IN') + '</b></div><div><span>Rows skipped (Tag ID blank)</span><b>' + audit.skippedNoTagId.toLocaleString('en-IN') + '</b></div></div>' + warnHtml
        + (groups.length ? '<div class="bts-table-wrap bts-audit-summary-wrap"><table class="tbl compact bts-audit-summary-table"><thead><tr><th>EIR date</th><th class="num">Unique missing-in-GV Tag IDs · click count</th><th class="num">EIR rows</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
        + '<p class="dim small">Scanned ' + esc(audit.checkedAt ? new Date(audit.checkedAt).toLocaleString() : '—') + ' · EIR column ' + esc(audit.issuingColumn) + ' (TAG_ISSUING_AGENT_ID) blank · Tag ID column ' + esc(audit.tagColumn) + ' · date column ' + esc(audit.dateColumn) + (audit.truncatedEir || audit.truncatedGv ? ' · <b>PARTIAL SCAN</b>' : '') + '</p>'
        : '<div class="bts-empty"><b>No matching tags</b><small>No Tag ID that is absent from GV Master was found in the blank TAG_ISSUING_AGENT_ID rows.</small></div>');
    }
    if (!detailHost) return;
    const g = audit.groups.find((x) => x.key === audit.expandedDate);
    if (!g) {
      detailHost.hidden = true;
      detailHost.innerHTML = '';
      return;
    }
    detailHost.hidden = false;
    if (audit.detailLoading) {
      detailHost.innerHTML = '<div class="bts-empty"><span class="bts-spin"></span><b>' + esc(g.label) + ' ka detail loading…</b><small>Reading the matching full rows from EIR.</small></div>';
      return;
    }
    const start = audit.detailPage * AUDIT_DETAIL_PAGE_SIZE;
    const pageRows = audit.detailRows.slice(start, start + AUDIT_DETAIL_PAGE_SIZE);
    const tableHeader = audit.detailHeaders.map((h) => '<th title="' + esc(h.label) + '">' + esc(h.header) + '</th>').join('');
    const tableRows = pageRows.map((row) => '<tr>' + row.map((v) => '<td>' + esc(v) + '</td>').join('') + '</tr>').join('');
    const pages = Math.max(1, Math.ceil(audit.detailRows.length / AUDIT_DETAIL_PAGE_SIZE));
    detailHost.innerHTML = '<div class="bts-audit-detail-head"><div><h4>📄 ' + esc(g.label) + ' · ' + audit.detailRows.length.toLocaleString('en-IN') + ' matching EIR rows</h4><p class="dim small">Full EIR columns · scroll horizontally to see all fields. The summary counts unique Tag IDs; duplicate EIR rows also appear in the detail.</p></div><div class="bts-export-actions"><button type="button" class="btn small" data-bts-audit-action="back">← Date list</button><button type="button" class="btn small" data-bts-audit-action="export" ' + (!audit.detailRows.length ? 'disabled' : '') + '>⬇ Download all rows CSV</button></div></div>'
      + (audit.detailRows.length ? '<div class="bts-table-wrap bts-audit-detail-wrap"><table class="tbl compact bts-audit-detail-table"><thead><tr>' + tableHeader + '</tr></thead><tbody>' + tableRows + '</tbody></table></div><div class="bts-audit-pager"><span>Rows ' + (start + 1).toLocaleString('en-IN') + '–' + Math.min(start + pageRows.length, audit.detailRows.length).toLocaleString('en-IN') + ' of ' + audit.detailRows.length.toLocaleString('en-IN') + ' · page ' + (audit.detailPage + 1) + ' / ' + pages + '</span><div><button type="button" class="btn small" data-bts-audit-action="prev" ' + (audit.detailPage <= 0 ? 'disabled' : '') + '>← Previous</button><button type="button" class="btn small" data-bts-audit-action="next" ' + (audit.detailPage + 1 >= pages ? 'disabled' : '') + '>Next →</button></div></div>'
      : '<div class="bts-empty"><b>Exact full rows not found</b><small>Check the audit warning; the detail query may be empty because the source date type or Tag ID formatting does not match.</small></div>');
  }
  function handleAuditSummaryClick(root, event) {
    const target = event && event.target;
    const btn = target && target.closest ? target.closest('[data-bts-audit-date]') : null;
    if (btn) return loadAuditDateDetails(root, btn.getAttribute('data-bts-audit-date') || btn.dataset.btsAuditDate);
  }
  function handleAuditDetailClick(root, event) {
    const target = event && event.target;
    const btn = target && target.closest ? target.closest('[data-bts-audit-action]') : null;
    if (!btn) return;
    const action = btn.getAttribute('data-bts-audit-action') || (btn.dataset && btn.dataset.btsAuditAction) || '';
    const audit = state.audit;
    if (action === 'back') {
      audit.expandedDate = ''; audit.detailRows = []; audit.detailHeaders = []; audit.detailPage = 0;
      renderAudit(root);
    } else if (action === 'prev') {
      audit.detailPage = Math.max(0, audit.detailPage - 1); renderAudit(root);
    } else if (action === 'next') {
      audit.detailPage = Math.min(Math.max(0, Math.ceil(audit.detailRows.length / AUDIT_DETAIL_PAGE_SIZE) - 1), audit.detailPage + 1); renderAudit(root);
    } else if (action === 'export') {
      auditCsvDownload('EIR-Blank-Issuing-Agent-' + (audit.expandedDate || 'No-Date') + '.csv', audit.detailHeaders.map((h) => h.header), audit.detailRows);
    }
  }

  const EXPORT_HEADERS = ['Input','Input Type','Status','Note','Matched Sources','VRN','Tag ID','Barcode / Serial','Class','Agent','TL','Date','Raw Status','Matched Row Details'];
  function mount(root) {
    installStyles();
    state.root = root;
    root.innerHTML = '<div class="bts-page">'
      + '<section class="card bts-audit-card"><div class="card-head"><div><h3>🧾 EIR Blank Issuing Agent · Date-wise Audit</h3><p class="dim small">in EIR <b>TAG_ISSUING_AGENT_ID blank</b> and Tag ID <b>is not in GV Master</b> — such tags will be counted date-wise.</p></div><div class="bts-audit-actions"><button type="button" class="btn primary" id="bts-audit-scan"' + (state.audit.loading ? ' disabled' : '') + '>🔄 Scan &amp; Count by Date</button><button type="button" class="btn small" id="bts-audit-export" disabled>⬇ Download date counts CSV</button></div></div><div class="card-body"><div class="bts-audit-rule"><span>① EIR: TAG_ISSUING_AGENT_ID blank</span><span>② EIR Tag ID ≠ GV Master Tag ID</span><span class="bts-audit-note">Count = unique Tag IDs. Count par click karke selected date ka full EIR data dekhein. Uses the Fresh source check option above.</span></div><div class="bts-progress" id="bts-audit-progress" hidden><div class="bts-progress-track"><span id="bts-audit-progress-fill"></span></div><small id="bts-audit-progress-label"></small></div><div id="bts-audit-summary"><div class="bts-empty"><span class="bts-empty-icon">🧾</span><b>The date-wise audit has not run yet</b><small>Scan &amp; Count by Date dabayein.</small></div></div><div id="bts-audit-details" hidden></div></div></section>'
      + '</div>';
    bind(root);
    renderAudit(root);
    const a = state.audit;
    if (!a.loading && (!a.loaded || auditStale(30 * 60e3)) && !a.error) setTimeout(() => { if (state.root === root && !state.audit.loading) runBlankIssuerAudit(root, { auto: true }); }, 400);
  }
  function bind(root) {
    const auditScan = root.querySelector('#bts-audit-scan');
    if (auditScan) auditScan.addEventListener('click', () => runBlankIssuerAudit(root));
    const auditExport = root.querySelector('#bts-audit-export');
    if (auditExport) auditExport.addEventListener('click', () => {
      const a = state.audit;
      const headers = ['EIR Date', 'Unique Tag ID Count', 'EIR Rows'];
      const rows = a.groups.map((g) => [g.label, g.count, g.eirRows]);
      if (rows.length) auditCsvDownload('EIR-Blank-Issuing-Agent-Datewise-Counts.csv', headers, rows);
    });
    const auditSummary = root.querySelector('#bts-audit-summary');
    if (auditSummary) auditSummary.addEventListener('click', (event) => handleAuditSummaryClick(root, event));
    const auditDetails = root.querySelector('#bts-audit-details');
    if (auditDetails) auditDetails.addEventListener('click', (event) => handleAuditDetailClick(root, event));
  }

  function installStyles() {
    if (document.getElementById('bts-style')) return;
    const style = document.createElement('style');
    style.id = 'bts-style';
    style.textContent = [
      '.bts-page{display:grid;gap:16px;min-width:0;color:var(--ink,#172033)}',
      '.bts-hero{display:flex;align-items:center;gap:16px;padding:22px 24px;border:1px solid var(--line,#dce2ee);border-radius:22px;background:linear-gradient(125deg,#eff6ff 0%,#f8fbff 52%,#ecfeff 100%);box-shadow:0 12px 32px rgba(30,41,59,.06);min-width:0}',
      '.bts-hero-icon{width:58px;height:58px;flex:0 0 58px;border-radius:18px;display:grid;place-items:center;background:linear-gradient(140deg,#1e40af,#0f766e);color:#fff;font-size:30px;box-shadow:0 8px 20px rgba(30,64,175,.2)}',
      '.bts-hero-copy{min-width:0;flex:1}.bts-eyebrow{font-size:11px;font-weight:900;letter-spacing:.14em;color:#1d4ed8}.bts-hero h1{margin:3px 0 5px;font-size:clamp(23px,2.2vw,31px);letter-spacing:-.03em}.bts-hero p{margin:0;line-height:1.55;color:#46536b;max-width:820px}',
      '.bts-hero-chip{border:1px solid #bfdbfe;background:rgba(255,255,255,.75);padding:9px 12px;border-radius:999px;font-size:12px;font-weight:800;color:#1e3a8a;white-space:nowrap}',
      '.bts-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}.bts-kpi{min-width:0;padding:14px 15px;border:1px solid var(--line,#e2e8f0);border-radius:16px;background:var(--card,#fff);display:grid;gap:5px}.bts-kpi span{font-size:12px;font-weight:800;color:var(--muted,#64748b)}.bts-kpi b{font-size:27px;line-height:1.1;letter-spacing:-.04em;color:#172033;font-variant-numeric:tabular-nums}.bts-kpi small{font-size:11px;color:var(--muted,#64748b)}',
      '.bts-blue{border-top:3px solid #2563eb}.bts-green{border-top:3px solid #16a34a}.bts-indigo{border-top:3px solid #2563eb}.bts-teal{border-top:3px solid #0d9488}.bts-amber{border-top:3px solid #d97706}.bts-gray{border-top:3px solid #94a3b8}',
      '.bts-input-card .card-body,.bts-results-card .card-body{padding:18px}.bts-input-grid{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(270px,1fr);gap:18px}.bts-paste-col,.bts-upload-col{min-width:0;display:grid;align-content:start;gap:8px}.bts-paste-col label{font-size:14px}.bts-textarea{width:100%;min-height:190px;resize:vertical;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px;line-height:1.65;white-space:pre;overflow:auto;border-radius:13px;padding:13px}.bts-input-hint{font-size:12px;color:var(--muted,#64748b);line-height:1.5}',
      '.bts-upload-box{display:grid;justify-items:center;text-align:center;gap:8px;border:1.5px dashed #93c5fd;background:#f8faff;border-radius:16px;padding:18px 14px}.bts-upload-icon{font-size:30px}.bts-upload-box>b{font-size:15px}.bts-upload-box>span{font-size:12px;color:#64748b}.bts-upload-btn{cursor:pointer;background:#eff6ff;color:#1e3a8a;border:1px solid #bfdbfe}.bts-upload-box input[type=file]{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0)}.bts-file-info{font-size:12px;color:#475569;max-width:100%;overflow-wrap:anywhere}.bts-sample{display:grid;gap:5px;padding:11px 12px;border:1px solid var(--line,#e2e8f0);border-radius:13px;background:var(--soft,#f8fafc)}.bts-sample b{font-size:12px}.bts-sample code{font-size:12px;color:#1e3a8a}.bts-sample small{font-size:11px;line-height:1.45;color:#64748b}',
      '.bts-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px solid var(--line,#e2e8f0)}.bts-fresh{display:flex;align-items:flex-start;gap:8px;flex:1;min-width:240px;font-size:12px}.bts-fresh input{margin-top:3px}.bts-fresh span{display:grid;gap:3px}.bts-fresh small{color:var(--muted,#64748b);font-weight:400}.bts-check-btn{min-width:155px;min-height:42px}.bts-progress{margin-top:15px;display:grid;gap:7px}.bts-progress[hidden]{display:none}.bts-progress-track{height:7px;border-radius:999px;background:#e2e8f0;overflow:hidden}.bts-progress-track span{display:block;width:0;height:100%;background:linear-gradient(90deg,#1d4ed8,#0d9488);transition:width .2s}.bts-progress small{font-size:12px;color:#64748b}',
      '.bts-export-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.bts-filter{width:auto;min-width:148px}.bts-table-wrap{width:100%;overflow:auto;border:1px solid var(--line,#e2e8f0);border-radius:12px;max-height:70vh}.bts-table{min-width:1450px;margin:0}.bts-table th{position:sticky;top:0;z-index:2;white-space:nowrap;background:var(--table-head,#f1f5f9)}.bts-table td{vertical-align:top;max-width:270px;overflow-wrap:anywhere}.bts-table td small{display:block;line-height:1.4}.bts-table .bts-num{color:#64748b;font-variant-numeric:tabular-nums}.bts-table .bts-detail{min-width:260px;font-size:11px;line-height:1.55}.bts-muted{font-size:11px!important;color:var(--muted,#64748b);margin-top:4px}.bts-badge{display:inline-flex;align-items:center;padding:5px 8px;border-radius:999px;font-size:11px;line-height:1.25;font-weight:900;white-space:normal;max-width:200px}.bts-badge-green{background:#dcfce7;color:#166534}.bts-badge-blue{background:#dbeafe;color:#1d4ed8}.bts-badge-teal{background:#ccfbf1;color:#115e59}.bts-badge-amber{background:#fef3c7;color:#92400e}.bts-badge-red{background:#fee2e2;color:#991b1b}.bts-badge-gray{background:#e2e8f0;color:#334155}.bts-empty{min-height:155px;display:grid;place-content:center;justify-items:center;text-align:center;gap:8px;color:#64748b;padding:20px}.bts-empty b{color:var(--ink,#172033);font-size:15px}.bts-empty small{max-width:440px;line-height:1.5}.bts-empty-icon{font-size:30px}.bts-spin{width:24px;height:24px;border:3px solid #bfdbfe;border-top-color:#1d4ed8;border-radius:50%;animation:bts-spin 1s linear infinite}@keyframes bts-spin{to{transform:rotate(360deg)}}',
      '.bts-warnings{padding:11px 13px;margin-bottom:12px;border-radius:12px;border:1px solid #fcd34d;background:#fffbeb;color:#854d0e;font-size:12px}.bts-warnings ul{margin:7px 0 0;padding-left:19px}.bts-warnings li{margin:3px 0}.bts-result-foot,.bts-footnote{font-size:12px;color:var(--muted,#64748b);line-height:1.55;padding:8px 2px}.bts-footnote{padding:0 4px}.bts-results-card .card-head{gap:12px;flex-wrap:wrap}',
      '.bts-audit-card{min-width:0;border:1px solid #bfdbfe}.bts-audit-card>.card-head{align-items:flex-start;gap:12px;flex-wrap:wrap}.bts-audit-card .card-head h3{margin:0 0 5px}.bts-audit-card .card-head p{margin:0;max-width:820px;line-height:1.5}.bts-audit-actions{display:flex;gap:8px;flex-wrap:wrap}.bts-audit-rule{display:flex;gap:10px 14px;align-items:center;flex-wrap:wrap;padding:11px 13px;margin-bottom:14px;border-radius:12px;background:#f5f7ff;border:1px solid #dbeafe;color:#1e3a8a;font-size:12px;font-weight:800}.bts-audit-note{font-weight:500;color:#64748b;flex-basis:100%;line-height:1.45}.bts-audit-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin:4px 0 13px}.bts-audit-metrics>div{display:grid;gap:5px;padding:12px;border:1px solid var(--line,#e2e8f0);border-radius:12px;background:var(--card,#fff)}.bts-audit-metrics span{font-size:11px;color:var(--muted,#64748b);font-weight:800}.bts-audit-metrics b{font-size:22px;font-variant-numeric:tabular-nums;color:var(--ink,#172033)}.bts-audit-summary-wrap{max-height:55vh}.bts-audit-summary-table{min-width:620px}.bts-audit-summary-table td{vertical-align:middle}.bts-audit-summary-table .bts-audit-count{font-weight:900;min-width:84px}.bts-audit-detail-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;padding:16px 0 12px;margin-top:12px;border-top:1px solid var(--line,#e2e8f0)}.bts-audit-detail-head h4{margin:0 0 5px;font-size:17px}.bts-audit-detail-head p{margin:0;line-height:1.5}.bts-audit-detail-wrap{max-height:65vh}.bts-audit-detail-table{min-width:1600px;margin:0}.bts-audit-detail-table th{position:sticky;top:0;z-index:2;white-space:nowrap;background:var(--table-head,#f1f5f9)}.bts-audit-detail-table td{vertical-align:top;max-width:300px;overflow-wrap:anywhere;white-space:pre-wrap}.bts-audit-pager{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:11px 2px;color:var(--muted,#64748b);font-size:12px}.bts-audit-pager>div{display:flex;gap:7px}.bts-audit-error{padding:14px;border:1px solid #fecaca;background:#fff1f2;border-radius:12px;color:#991b1b}.bts-audit-error p{margin:7px 0}.bts-audit-error small{color:#7f1d1d}.bts-audit-date{font-weight:800}',
      '@media(max-width:1100px){.bts-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.bts-input-grid{grid-template-columns:minmax(0,1fr) minmax(240px,.8fr)}}',
      '@media(max-width:1100px){.bts-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}.bts-audit-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.bts-input-grid{grid-template-columns:minmax(0,1fr) minmax(240px,.8fr)}}',
      '@media(max-width:700px){.bts-hero{align-items:flex-start;flex-wrap:wrap;padding:17px;border-radius:17px}.bts-hero-icon{width:46px;height:46px;flex-basis:46px;font-size:24px}.bts-hero-copy{flex-basis:calc(100% - 70px)}.bts-hero-chip{margin-left:61px}.bts-kpis{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.bts-kpi{padding:11px}.bts-kpi b{font-size:23px}.bts-audit-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.bts-audit-actions{width:100%}.bts-audit-actions>.btn{flex:1}.bts-audit-pager{align-items:flex-start}.bts-audit-pager button{flex:1}.bts-audit-pager>div{width:100%}.bts-input-grid{grid-template-columns:minmax(0,1fr)}.bts-controls{align-items:stretch}.bts-fresh{flex-basis:100%}.bts-check-btn,.bts-controls>.btn{flex:1}.bts-export-actions{width:100%}.bts-filter{flex:1;min-width:120px}.bts-table-wrap{max-height:65vh}.bts-input-card .card-body,.bts-results-card .card-body{padding:12px}}',
      '@media(prefers-reduced-motion: reduce) and (min-width: 99999px){.bts-progress-track span,.bts-spin{animation:none;transition:none}}'
    ].join('\n');
    document.head.appendChild(style);
  }

  auditRestore();
  FF.tagAudit = { mount, prewarmAudit, get state() { return state; }, _test: { normId, buildAuditGroups, dateKeyFromCell, headerIndex } };
})(window.FF);
