/* 📈 pace.js — v3.125.1093: one way to work out how fast an agent (or a TL's team) sells, used for
   "Expected this month" and "Dispatch" in Master Search and for the quantity suggestion in Tag Request.

   The old way divided this month's total by the days gone, so:
   - an agent who started on the 20th looked four times slower than he is,
   - on the 1st every number was 0 (or last month's whole-month average),
   - a slow first week pulled the whole month down.

   Here, from the agent's own day-by-day issuance (EIR, both channels):
   - the days counted start on the agent's first sale, or on his restart after 14+ quiet days,
   - at most the last 28 days, and the last 7 days count double, so a change shows quickly,
   - only finished days count (today is still running),
   - "expected this month" = sold so far + pace × the days left, each day weighted by how that
     weekday usually goes for the whole channel (Sundays are slow),
   - a low / high range from the last-7-day and the 28-day pace. */
(function (root) {
  'use strict';
  const DAY = 864e5;
  const t0 = (k) => Date.parse(`${k}T00:00:00Z`);
  const addDays = (k, n) => new Date(t0(k) + n * DAY).toISOString().slice(0, 10);
  const gapDays = (a, b) => Math.round((t0(b) - t0(a)) / DAY);
  const isMap = (m) => !!m && typeof m.get === 'function' && typeof m.keys === 'function';
  const dim = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();

  /** series: Map or object key(YYYY-MM-DD) → tags · lastKey: the last finished day with data.
   *  → { rate, rate7, rate28, start, since, activeDays, basis } (tags per calendar day) */
  function pace(series, lastKey, o) {
    o = o || {};
    const W = o.window || 28, GAP = o.gap || 14, dataStart = o.dataStart || '';
    const get = isMap(series) ? (k) => Number(series.get(k)) || 0 : (k) => Number(series && series[k]) || 0;
    const keys = (isMap(series) ? [...series.keys()] : Object.keys(series || {})).filter((k) => k <= lastKey && get(k) > 0).sort();
    if (!lastKey || !keys.length) return { rate: 0, rate7: 0, rate28: 0, start: '', since: 'none', activeDays: 0, basis: 'No sale in the data yet' };
    let start = keys[0], since = dataStart && start <= addDays(dataStart, 2) ? 'old' : 'new';
    for (let i = 1; i < keys.length; i++) if (gapDays(keys[i - 1], keys[i]) > GAP) { start = keys[i]; since = 'restart'; }
    const from = start > addDays(lastKey, -(W - 1)) ? start : addDays(lastKey, -(W - 1));
    const span = gapDays(from, lastKey) + 1;
    let sw = 0, sn = 0, n7 = 0, d7 = 0, n28 = 0, active = 0;
    for (let i = 0; i < span; i++) {
      const k = addDays(from, i), v = get(k), recent = gapDays(k, lastKey) < 7, w = recent ? 2 : 1;
      sw += w; sn += w * v; n28 += v; if (v > 0) active++;
      if (recent) { n7 += v; d7++; }
    }
    const floor = Math.max(span, 3);   // a brand-new agent with 1–2 days is not judged on one lucky day
    const scale = floor / span;
    const rate = sn / (sw * scale), rate28 = n28 / floor, rate7 = d7 ? n7 / Math.max(d7, Math.min(3, floor)) : rate;
    const basis = since === 'new' ? `since the first sale on ${start} (${span} day${span === 1 ? '' : 's'})`
      : since === 'restart' ? `since the restart on ${start} (${span} day${span === 1 ? '' : 's'})`
      : `last ${span} days, the last 7 count double`;
    return { rate, rate7, rate28, start, since, activeDays: active, span, basis };
  }

  /** weekday weights (0 = Sunday) from the channel's daily totals of the last `weeks` weeks; 1 = an average day */
  function weekdayWeights(totals, lastKey, weeks) {
    const W = (weeks || 6) * 7, sum = [0, 0, 0, 0, 0, 0, 0], cnt = [0, 0, 0, 0, 0, 0, 0];
    const get = isMap(totals) ? (k) => Number(totals.get(k)) || 0 : (k) => Number(totals && totals[k]) || 0;
    const have = (isMap(totals) ? [...totals.keys()] : Object.keys(totals || {})).filter((k) => k <= lastKey).sort();
    if (!have.length) return [1, 1, 1, 1, 1, 1, 1];
    const from = have[0] > addDays(lastKey, -(W - 1)) ? have[0] : addDays(lastKey, -(W - 1));
    for (let k = from; k <= lastKey; k = addDays(k, 1)) { const wd = new Date(t0(k)).getUTCDay(); sum[wd] += get(k); cnt[wd]++; }
    const avg = sum.reduce((a, b) => a + b, 0) / Math.max(1, cnt.reduce((a, b) => a + b, 0));
    if (!(avg > 0)) return [1, 1, 1, 1, 1, 1, 1];
    return sum.map((s, i) => (cnt[i] ? Math.max(0.2, Math.min(2.5, s / cnt[i] / avg)) : 1));
  }

  /** expected month total. soFar = sold this month through lastKey. Days after lastKey to the month end are forecast. */
  function expectMonth(p, soFar, lastKey, ym, weights) {
    const wts = weights || [1, 1, 1, 1, 1, 1, 1], end = `${ym}-${String(dim(ym)).padStart(2, '0')}`;
    let k = lastKey && lastKey.slice(0, 7) === ym ? addDays(lastKey, 1) : `${ym}-01`, wsum = 0, left = 0;
    for (; k <= end; k = addDays(k, 1)) { wsum += wts[new Date(t0(k)).getUTCDay()]; left++; }
    const base = Number(soFar) || 0, r = p || {};
    const lo = Math.min(r.rate7 || 0, r.rate28 || 0, r.rate || 0), hi = Math.max(r.rate7 || 0, r.rate28 || 0, r.rate || 0);
    return { expected: Math.round(base + (r.rate || 0) * wsum), low: Math.round(base + lo * wsum), high: Math.round(base + hi * wsum), soFar: base, daysLeft: left, weightedDays: wsum };
  }

  /** v3.125.1120 — where the data really starts: back from the newest day while the days keep coming (gaps of at most 5 days).
   *  A few stray old rows in the sheet made everybody look "started" on the sheet's first whole day. */
  function dataStartOf(days) {
    const L = [...new Set(days)].sort(); let from = L[L.length - 1] || '';
    for (let i = L.length - 1; i > 0; i--) { if (gapDays(L[i - 1], L[i]) > 5) break; from = L[i - 1]; }
    return from;
  }

  root.pace = { pace, dataStartOf, weekdayWeights, expectMonth, addDays, gapDays };
})(typeof window !== 'undefined' ? (window.FF = window.FF || {}) : globalThis);
