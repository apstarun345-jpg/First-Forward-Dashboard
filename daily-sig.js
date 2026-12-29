// 🗓️ 16 Dec — EIR "new data" check. EIR's version is read two ways: Apps Script (last filled row + the last row's date,
// "2026-12-15 17:30:00") and, when Apps Script is busy, Google's count(A) + max(date) ("Date(2026,11,15)"). The two
// gave different text and a row count one apart (Apps Script counted the header row), so every 10 min the version
// flipped 99685 ↔ 99684 and the server took it as new data: cached EIR queries were re-read from Google, the EIR copy
// stopped matching and was built again (busy / timeout), and memory stayed high enough to stop the StockDataa copy.
// These helpers put both readings in one form and treat them as the same version.

/** Day of a date value in either form → 'YYYY-MM-DD' ('' when it is not a date). gviz months are 0-based. */
export function eirDayKey(v) {
  const s = String(v == null ? '' : v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^Date\((\d{4}),\s*(\d{1,2}),\s*(\d{1,2})/);
  if (m) return `${m[1]}-${String(Number(m[2]) + 1).padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  return '';
}

/** Data rows from Apps Script sheetmeta: lastRow is the last filled key-column row and includes the header row. */
export function eirRowsFromMeta(tab, headers = 1) {
  const last = Number(tab && (tab.lastRow || tab.totalRows)) || 0;
  return Math.max(0, last - Math.max(0, Number(headers) || 0));
}

/**
 * Same EIR version? Same row count, or a row count at most one apart with the same latest day: the two ways of
 * reading differ by the header row, while new daily data adds many rows and/or a new day.
 */
export function eirSigSame(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const [ca, da] = String(a).split('|'), [cb, db] = String(b).split('|');
  const na = Number(String(ca || '').replace(/[^\d.]/g, '')), nb = Number(String(cb || '').replace(/[^\d.]/g, ''));
  if (!Number.isFinite(na) || !Number.isFinite(nb) || !ca || !cb) return false;
  if (na === nb) return true;
  // 29 Dec — rows without a tag ID: Apps Script counts them, Google's count(A) does not (100263 / 99429). Two ways of reading are
  // compared by the latest day only; new rows of the same day are seen at the next reading of the same kind.
  const google = (d) => /^Date\(/.test(String(d || '').trim());
  if (da && db && google(da) !== google(db)) return !!eirDayKey(da) && eirDayKey(da) === eirDayKey(db);
  const ka = eirDayKey(da), kb = eirDayKey(db);
  return Math.abs(na - nb) <= 1 && !!ka && ka === kb;
}
