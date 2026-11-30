# Tag Request: nightly snapshots and lighter navigation

## Scope

Tag Request (admin and employee link) now reads a shared saved FF/GV agent, stock and issuance snapshot. Opening the form, searching agents, opening the stock board or reading requests no longer starts a REPORT/EIR/inventory rebuild. This is **not** a site-wide freeze: Home/GV live feeds, other pages' existing loaders, storage writes, address lookups and request/status APIs retain their existing behavior.

## Daily operation

- Server scheduler: most recent **02:00 Asia/Kolkata** boundary; checks once per minute. A running server needs no open browser or admin login.
- One automatic attempt per window per running process. A successful snapshot's timestamp prevents another same-window build after restart. Sleep/downtime means catch-up on next startup, not a guaranteed execution while the host is asleep.
- **Abhi sync karo** is admin-only, asynchronous, single-flight and rate-limited. The browser polls sync status, not Google Sheets, then revalidates the saved snapshot.
- The nightly batch deduplicates identical queries and reuses queries already fetched during the nightly window. It reads grouped EIR data, REPORT/GV REPORT and grouped inventory; it does not promise literally one HTTP request for an entire spreadsheet.
- Existing browser parsers and identity/class rules are reused in an isolated application context. Inventory reconciliation is performed during the server batch rather than on every admin visit.
- A failed source, invalid/partial report, major agent-count loss or failed durable save leaves the previous published agent snapshot unchanged.
- Local copy: `DATA_DIR/tag-agents-snapshot.json`. Cloud backends also use the existing Apps Script snapshot protocol in `CACHE_TAGAGENTS`; startup restores that copy even if the local disk was lost.
- Tag Needs rows are built from the same loaded batch through the Dispatch Planner and saved with its existing `CACHE_TAGNEEDS` mechanism. If its stock-completeness check fails, its previous list is retained.
- UI shows Last synced in IST, a warning after 30 hours, and the last server sync error for admins. Missing snapshots are retried for a bounded period; they never trigger browser-side sheet reads.
- Requests, duplicate checks, approvals, dispatch, notifications and configured transactional Sheet writes remain live. The request-list cache lasts 30 seconds; its refresh button bypasses that cache.

## UI work

- Initial request rows: 150 → 40; Show more still exposes the remaining rows.
- PDF is loaded on export, not on initial Tag Request navigation.
- Agent search debounces expensive hints/dropdown work by 140 ms, reuses normalized search fields and stops after 24 agent matches. Identity/contact clearing remains immediate.
- Repeated request-list reads share pending work. Selection toolbar expands selected requests once rather than repeatedly per button.
- Removed the admin-browser 45-second snapshot warm-up; the server owns scheduled builds.

## Validation

- `npm run check`: passed (166 root modules).
- Final focused Tag Request/public form/identity/UI/snapshot selection: 71 passed, 0 failed.
- New behavioral tests cover the IST boundary, daily due/attempt gates, snapshot-only browser loads, request-cache/deduplication, real sync API concurrency, admin-only access, unchanged snapshot ETags, no upstream reads on repeat snapshot requests, failed-sync preservation, disk restart and cloud restore after deleting the local snapshot.
- Recovery tests in isolation: 4 passed, 0 failed.
- A broader run initially reported 75/79 passing. Three failures in `tag-sheet-sync` / `v355-tagreq-bulk-status` were reproduced on an untouched baseline extraction. One recovery assertion failed under the broad concurrent run but passed in both the baseline comparison and an isolated current-tree run. Those unrelated tests were not weakened or silently fixed.
- Existing translated stock-board label assertions were updated to the current English UI; the older lazy-dependency assertion now checks snapshot-first loading while retaining its explicit REPORT self-heal check.

No production accounts, source Sheets or deployment were accessed or changed. Real-device performance and production nightly scheduling still require verification after deployment.
