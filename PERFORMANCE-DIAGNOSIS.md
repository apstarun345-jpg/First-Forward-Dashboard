# Full-site performance diagnosis

**Date:** 30 November 2026 · **Baseline:** `f802c08d657f2a59c0ae7464cf3ee69fd6a71177` · Node 22.22.3

## Merge scope and critical-data safety (follow-up verification)

The user requires stock, issuance, dispatch details and downloads to stay immediately available without optimization-induced delay. **This PR is diagnostic-only:** the report and two opt-in developer utilities. It does not remove preload/warm paths, add client delays, change cache freshness, touch exports, or change stock/issuance/dispatch data code. Recommendations below are **not implemented** and need separate measured changes.

Before PR creation, this branch was fast-forwarded to latest main **`78a122c` (v3.125.661)**. That main already contains memory-safe per-day snapshots, batched durable writes, Home empty-history handling and a memory-gated boot warm queue. Those are pre-existing main changes, not this PR's changes. The original audit tables below describe `f802c08`; the server warm-queue recommendations must be considered alongside these newer fixes.

**What can be confirmed:** this PR introduces no production loading/download behavior changes. **What cannot be certified:** zero existing bugs, always-instant live Google reads, or real-user download latency. Production network, data volume and cold-cache conditions were not measured. Existing test failures are disclosed, not waived or hidden.

## Short answer

**Haan, site aur halki ho sakti hai.** Best next work: route-specific data loading, smaller initial JS/CSS, fewer overlapping DOM enhancement passes, and smaller lazy dependency groups. Sirf server RAM badhana, cache clear karna, ya animations visually hide karna complete solution nahi hai.

This is a **source audit + synthetic local HTTP/server diagnosis**, not a production Lighthouse or real-phone profile. No production account or private Sheet was used. No application behavior, permissions, live mutations, or nightly schedules were changed in this diagnosis. The added developer utilities and this report are diagnostic-only.

## 1. Measured asset baseline

Read-only inventory: `node dev/performance-audit.mjs /tmp/ff-assets.json`.

| Asset set | Files | Raw KiB | Estimated gzip KiB |
| --- | ---: | ---: | ---: |
| Eager JavaScript in `index.html` | 40 | 1,309.0 | 417.7 |
| Eager stylesheets in `index.html` | 26 | 1,041.4 | 221.7 |
| Selected UI enhancement scripts already included above | 15 | 132.5 | 51.3 |
| Default shell extras, mascot off | 11 | 821.6 | 243.4 |
| Desktop background warm, expanded dependencies | 22 | 2,408.7 | 680.2 |
| Unique eager JS + default shell + desktop warm dependencies | 71 | 4,337.7 | 1,284.4 |

**How to read this:** eager JS + CSS is about **2.30 MiB uncompressed / 639.4 KiB estimated gzip**, before HTML, fonts, images, API data and lazy CSS/dictionaries. The other rows overlap: **do not add them together**. The 71-file union is configured eventual desktop JS, not initial transfer, not guaranteed execution for every session. Browser/server caching and device guards matter.

Gzip estimates use level 6, one file at a time. Actual Brotli transfer can differ. In the local HTTP probe, all **66 eager JS/CSS asset requests returned 200**, with **654,756 response-body bytes total using gzip**, confirming compression is already working. HTTP headers, HTML, fonts and images are excluded from that total.

### Main eager contributors

- `app.js`: approximately 183 KiB raw.
- `home.js`: approximately 182 KiB raw.
- `i18n-en.js`: approximately 148 KiB raw.
- `util.js` and `gv.js`: approximately 99 KiB each raw.
- `styles.css`: 718,709 bytes raw, 144,205 bytes in the sampled gzip response.

`server.js` is server-side: its large source file is **not** part of browser startup download. Likewise repository size is not page weight.

## 2. Prioritized findings and changes

### P1 — Login loads more data than the current route necessarily needs

**Evidence:** `app.js` → `warmCriticalData()` and `onLogin()`; `preload.js`; `store.js` → `preload()`; `gv.js` → `wanted()`.

- Login starts critical FF daily/stock/report and today feeds, then starts `preloadAll(false)`.
- FF store enumerates all **9 datasets**, with a 3-worker queue.
- GV preload is permission-aware and can include up to **7 datasets**. It is not always seven.
- Exact duplicate jobs are already single-flight/deduplicated. These dataset counts are **not an exact count of upstream Google HTTP requests**.
- `onLogin()` awaits the initial route render, not the entire `preloadPromise`. Home's boot-gated render still waits for its own required sections, while other preload work competes for resources.

**Recommended:** build an explicit route → required-dataset map. Render using only required, authorized data; queue nonessential aggregates after the route is usable. Fetch report/agent breakdowns when their feature actually opens. Preserve the existing fully populated Home behavior unless deliberately changing that UX; do not replace unknown values with misleading zeroes.

**Validation:** cold/warm login for Home, direct links to Tag Request/Settings/Performance, restricted users, offline fallback, one slow/failing channel, and all drilldowns. Compare critical API calls and route-ready time before/after.

### P1 — Reduce eager shell weight and decorative startup work

**Evidence:** 40 scripts / 26 CSS files in `index.html`. Fifteen selected enhancement scripts alone contribute 132.5 KiB raw. They are not all disposable: e.g. `ui-plus.js` also provides barcode formatting/copy behavior.

**Recommended:** separate essential formatting/accessibility/security from optional effects. Load route-specific Settings, champions and other applicable styling/helpers only where needed. Load purely decorative effects after useful content or on explicit enablement. Avoid moving mixed-purpose files wholesale without checking their functional hooks.

**Expected benefit:** less startup download, parsing, initialization and style work. **No measured percentage or seconds improvement is claimed.**

### P1 — Unify DOM enhancement passes; scope translation and formatting

**Evidence:** the eager JS inventory contains **27 `new MutationObserver(...)` source sites** and **22 `setInterval(...)` source sites**. These are static code sites, **not counts of simultaneously active observers/timers**; some are conditional, transient or create multiple instances.

Specific hotspots:

- `i18n.js` observes body subtree/text/selected attributes and scans descendant elements during translation.
- `ui-motion.js` queues added elements and runs about ten enhancement functions per queued root.
- `ui-extra.js`, `ux3.js` and `ui-plus.js` have additional subtree passes. Overlapping parent/child roots can repeat work.
- `fx.js` observes body mutations and schedules a document-wide KPI shine scan.
- Animated numeric text can also generate translation/barcode observer notifications. Actual CPU cost needs a browser trace.

**Recommended:** one shared, scoped enhancement queue; discard disconnected nodes and children of already-queued parents; mark processed elements; perform translation/formatting at render boundaries where practical. Essential barcode/translation behavior must survive. Pause cosmetic work when hidden and disconnect route-only watchers on teardown.

**Validation:** a large table insertion, KPI updates, language changes, drawer open/close and 20 route transitions. Measure long tasks, DOM node growth and retained listeners; do not infer a memory leak from source alone.

### P1/P2 — Lazy routes still bring large dependency groups

`lazy.js` loads each dependency list sequentially. `ensure()` additionally loads KPI helpers for certain modules. The following figures include that conditional helper expansion, deduplicated within each route:

| Route | JS files | Raw KiB | Estimated gzip KiB |
| --- | ---: | ---: | ---: |
| GV Agent Summary | 17 | 1,807.6 | 502.5 |
| Settings | 15 | 1,689.4 | 471.5 |
| Master Search | 15 | 1,516.3 | 425.2 |
| Performance | 14 | 1,227.8 | 340.1 |
| Tag Request | 1 | 409.9 | 118.9 |

These are **cold JS dependency totals**, not incremental transfer after Home/shell caching. Lazy CSS and translation chunks are extra.

**Recommended:** split shared core, profile drawer, charts, exports, audit tools and admin diagnostics. Settings should not need a complete profile/summary feature stack before its basic controls work. Keep dependency order where modules rely on globals; only independent work should run concurrently. Continue loading heavy PDF/export libraries on actual use.

### P2 — Background warming is broader than needed

**Evidence:** `lazy.js` desktop `WARM` lists 12 targets. Expanding `ensure()` dependencies yields 22 unique JS files / 2,408.7 KiB raw. It includes Settings, Insights and Tag Request even if those pages never open. Shell extras add search, drilldown, assistant and other code; mascot is **already off by default**.

Phones already have a smaller three-target list, delayed warming, and save-data guards. However the current warm-list selection is `coarse ? (lowEnd ? [] : WARM_TOUCH) : WARM`, so **low-end non-touch devices still use the desktop list**. Shell extras are not restricted in the same way as the warm list.

There are also intent-prefetch paths in `app.js`, `lazy.js` and `fx.js`. Loader promises prevent identical script injection, but overlapping handlers still deserve consolidation. `app.js`/`lazy.js` intent paths can warm data as well as code.

**Recommended:** permission/device/network-aware, capped warming; warm only likely next routes. Keep explicit click paths working immediately. Apply one intent-prefetch policy with dwell/focus intent, not indiscriminate hover-driven data fetches. Preserve notifications, pending background jobs and global-search availability.

Tag Request's saved-only reference reads remain correct; **downloading its module in the desktop warm list is a separate optimization opportunity**, not evidence of a daytime Sheet snapshot rebuild.

### P2 — CSS layering and motion policy need cleanup

**Evidence:** 26 eager CSS files, approximately **3,025 `!important` declarations and 242 keyframe declarations** in those files (static text counts, not necessarily all distinct or active). Core and successive override/theme packs coexist.

`ui-motion.js` explicitly ignores OS reduced-motion in places; `ui-extra.js` contains a reduced-motion media condition combined with `min-width: 99999px`. Existing `ff-fast` / `ff-no-anim` / lite preferences help, but visually disabling effects does not automatically remove all observers, code downloads or ticker polling.

**Recommended:** consolidate cascade layers with before/after screenshots, extract remaining page-specific CSS, and make optional motion initialization honor a consistent policy. Respecting OS reduced-motion is an accessibility improvement as well. Do not blindly delete overrides, animations or classes based on filename alone.

### P2 — Service-worker installation fans out eagerly

**Evidence:** `sw.js` discovers eager assets from `index.html` and uses `Promise.allSettled(urls.map(put))`, without a concurrency cap. It also precaches both PNG and WebP boot-logo variants.

**Recommended:** a bounded install queue, minimal offline-critical shell, runtime caching for optional styles/effects, and only necessary logo formats. Preserve offline startup, push delivery, auth-cache boundaries, content fingerprints and partial-download resilience.

This is a concurrency/fill-policy issue, **not proof that every install redownloads every byte**; HTTP/browser cache behavior must be measured.

### P2 — Coordinate server background work before increasing memory

**Evidence:** `server.js` has independent report, complaints, commission, profile, cache, dispatch, robot and other warm/check loops. Many already have enablement, due-time, cache, single-flight or memory guards. A timer tick is **not automatically a Google query**.

A synthetic local server, tiny 60-agent fixture, temporary file storage, no browser JS execution:

| Elapsed time | RSS MiB | Heap used MiB | Cached entries | Cumulative mock upstream requests |
| --- | ---: | ---: | ---: | ---: |
| ~1 s | 118 | 16 | 6 | 6 |
| ~31 s | 171 | 36 | 16 | 36 |
| ~66 s | 136 | 25 | 17 | 62 |

The request count includes the probe's explicit feed reads, retries/fallbacks and background requests. It is **not a production rate**. The mock lacks a Sheet4 CSV export route, so its two CSV 404 fallbacks are fixture limitations, not demonstrated production defects. The falling final memory sample does not establish a leak.

**Recommended:** shared background job budget; visible-user requests first; stagger heavy jobs; stop/skip work at memory or rate-limit pressure; measure each job's actual upstream misses and duration. Preserve overnight snapshots and required operational schedules. The production start script already limits old-space to 320 MiB and semi-space to 8 MiB; the probe uses plain Node with exposed GC, not those production heap limits. Do **not** blindly raise limits on a 512 MiB instance.

### P3 — Profile synchronous JSON/compression paths under concurrency

**Evidence:** `sendJson()` synchronously stringifies and compresses JSON >1 KiB; packed cache entries synchronously decompress on `.body` access. These can block the event loop for large bodies. Static assets already have asynchronous/memoized compression paths, so recommending generic “enable gzip” would miss the real issue.

**Recommended:** prioritize large, frequently returned responses. Reuse serialized/compressed snapshots and ETags where safe; evaluate async compression/worker processing above a measured threshold. Do not weaken cache invalidation or return stale mutation results. Measure event-loop lag under concurrent real-sized workloads first.

## 3. Things already working — keep them

- Content-fingerprinted static assets, immutable caching, gzip/Brotli support.
- Lazy route modules, page CSS/dictionary chunks, single-flight script/data jobs.
- Three-worker FF preload queue and permission-aware GV dataset selection.
- Auto-sync already probes today totals and skips unchanged heavy refreshes within its 30-minute heavy-refresh age window. Current periodic client auto-sync is **10 minutes**, not the 15 minutes described in old `SPEED.md`; visibility sync is gated/throttled too.
- Performance tables already default to 50 rows. Sheet tables default to 100 rows, with server paging for large data and a 2,500-row full-load threshold. Tag Request is already paginated at 40. Do not claim every table renders the entire Sheet.
- Tag Request's nightly saved reference snapshot, last-good preservation and live submit/approve/dispatch operations must remain unchanged.

## 4. Validation performed / limits

### Executed

- Asset/dependency inventory: passed, no missing referenced files in audited groups.
- Local synthetic HTTP probe: all 66 eager JS/CSS responses HTTP 200; compressed responses confirmed. Temporary mock/server processes are stopped on completion, temporary account/data removed.
- `npm run check`: passed (existing syntax checks, 166 modules).
- `node --check` on both added diagnostic utilities: passed.
- Full existing suite with bounded execution:
  `node --test --test-force-exit --test-concurrency=4 --test-timeout=60000 dev/*.test.js`
  Result: **1,177 tests; 1,141 passed; 32 failed; 2 cancelled; 2 skipped**, approximately 141 seconds.

**The full suite is not green.** It was launched before these diagnostic files were added and no application code was changed. Failures include legacy translation/voice/static-HTML expectations, dictionary/CSS snapshot consistency, GV/profile/summary assertions, tag-sheet-sync/bulk-status assertions, and bounded test cancellation. This diagnosis does not repair or establish the cause of every failure. Resolve/re-baseline relevant failures before using the entire suite as an optimization regression gate; do not silently remove failing tests.

### Follow-up on latest main (`78a122c`)

- Re-ran 20 critical stock/issuance/dispatch/nightly-snapshot test files: **100 tests, 99 passed, 1 failed, no cancellations/skips**. Includes stock CSV endpoint freshness/numeric barcodes, stock export-header preservation, issuance report CSV, dispatch CSV/mobile-permission behavior, ledger/report data and nightly snapshot guards.
- The sole failure is `dev/dispatch-planner.test.js:175`: it expects the Hinglish substring `/class columns nahi/`, while current HTML says `no class columns in the source sheet`. This is an existing empty-state wording assertion, **not a demonstrated stock-total error**. The test is left unchanged, not deleted or skipped.
- Synthetic XLSX download path: **10,000 rows × 10 columns**, build + download callback **374 ms** locally, **6,792,226 bytes**. ZIP CRCs and worksheet XML verified: 10,001 rows including the header. This measures in-memory export generation, **not browser/network save time or production data-fetch latency**; no timing threshold is asserted.
- Latest main syntax: **166 modules scanned, 0 errors**. Both diagnostic utilities parse successfully; source inventory regenerated successfully.

### Not measured

No installed browser was available for this audit: **no Lighthouse score, FCP/LCP/INP/CLS, actual phone scrolling trace, browser heap profile, production p95 latency, live Google latency, or production memory leak conclusion**. Local fixture HTTP timings are intentionally not presented as real-user performance.

Existing production diagnostics can provide the next evidence, through an authorized admin session:

- `/api/admin/client-health`: page timing distributions and browser errors.
- `/api/perf`: upstream-query timings and cache hit/miss counts.
- `/api/health`: RSS/heap/external memory and cache sizes.

Do not publish raw diagnostic payloads containing usernames, query URLs or account details.

## 5. Suggested rollout / acceptance criteria

1. **Baseline browser traces first:** cold/warm Home, Tag Request, Master Search, Settings and Performance; desktop + a mid-range Android phone; normal network + throttled mobile; restricted account + admin.
2. **Batch A:** route-specific essential data and bounded device-aware warm/prefetch. No data-freshness or permission changes.
3. **Batch B:** shared scoped DOM enhancement queue and consistent fast/reduced-motion initialization.
4. **Batch C:** split lazy dependency groups and CSS, with visual regression screenshots for mobile, dark/light and print.
5. **Batch D:** shared server background-work budget and large-response optimization, guided by real timings/cache misses.

Track before/after: first-route-ready time, LCP/INP, startup requests/bytes, main-thread long tasks, hidden-tab network calls, route-switch DOM/listener growth, upstream misses, event-loop delay and server RSS. Set numerical budgets from those actual baseline traces; do not invent a guaranteed speedup from this source inventory.

**Safety checks for every batch:** permissions and visible totals unchanged; no blank-to-zero data substitution; direct deep links and lazy failures recover; Tag Request nightly/admin/manual sync and last-good behavior remain correct; submissions/status/dispatch stay live; exports, language switching, offline/PWA and push still work.

## Reproduce

```sh
# Source-only inventory; writes JSON only when an output path is given.
node dev/performance-audit.mjs /tmp/ff-assets.json

# Local mock + isolated temporary server/data; about 70 seconds, then cleans up.
# This is not a browser benchmark or a substitute for production-sized fixtures.
node dev/local-performance-probe.mjs /tmp/ff-local-probe.json
```

`SPEED.md` contains useful historical context but outdated numbers. Use this report and regenerated measurements for the current baseline.
