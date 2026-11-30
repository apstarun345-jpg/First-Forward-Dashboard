# v3.125.663 — Recovery diagnostics and background-job safety

- Heavy boot jobs keep their queue slot until the real promise settles. A 2-minute warning no longer lets another job overlap uncancelled work. Memory above 330 MiB defers optional queued jobs rather than force-starting them after 3 minutes. A genuinely stuck promise deliberately holds the optional queue; foreground endpoints remain independent.
- The nested heavy warm-up sequence follows the same warning-without-release policy. Profile/dispatch/Tag Request nightly wrappers return their work so the boot queue can await it. Existing nightly windows, user data reads, preloads, mutations and exports remain unchanged.
- Read-only recovery-history checks use one 30-second Apps Script attempt per diagnostic check and up to three spaced automatic retries (1, 5, 15 minutes). This is in addition to the initial check, not a per-request retry storm. Persistent deployment/auth errors are shown without automatic retry. Provider/network timeouts can still happen; this change handles them rather than guaranteeing their elimination.
- History checks preserve their last successful counts/timestamps after a failed refresh. Settings shows last success, error, retry time and a manual retry button. Manual retry after exhaustion performs another check; success resets the retry budget. Runtime diagnostic metadata is not persisted across restarts.
- Diagnostic reads cannot clear or overwrite the storage client's existing error state. They never restore users/settings/requests. History failure also no longer overwrites the independent Tag Request recovery result or claims a timeout means Code.gs must be redeployed.
- Added admin-only `POST /api/storage/history/check`; no restore/write action. Both new backend helper modules are blocked from public static serving.
- Updated the dispatch class-mapping empty-state regression to check the actual English explanation plus all expected class labels instead of the obsolete Hinglish phrase. Calculation assertions remain intact.

## Validation

New deterministic tests cover: a slow uncancelled job retaining its slot, serial execution after rejection, named-job deduplication, prolonged high memory, single-flight history reads, last-good preservation, retry exhaustion/recovery, permanent errors, independent diagnostic callbacks and storage-error isolation.

An isolated mock-Apps-Script/server integration checks anonymous/non-admin denial, admin retry, health metadata, backend-source blocking and unchanged user identities/passwords. Critical stock/issuance/dispatch CSV/export and Tag Request nightly/idempotency suites are also run. No production/private Sheet is modified by tests.

This is not an always-instant data or zero-bug guarantee. It does not globally serialize periodic jobs or cancel arbitrary underlying operations; the guarantee is that the boot queue and nested warm sequence do not advance on a fake timeout. Existing legacy full-suite failures are reported separately in the PR.

## Verified results (30 November 2026)

- Focused suite: **123/123 passed**, no failures/cancellations/skips.
- Syntax checks: **168 root modules, 0 errors**, with explicit parse checks for the new ES modules.
- Same bounded full-suite command on untouched `1069447` and final code (`--test-force-exit --test-concurrency=4 --test-timeout=60000`):
  - Baseline: **1,177 tests; 1,138 passed; 35 failed; 2 cancelled; 2 skipped**.
  - Final: **1,186 tests; 1,148 passed; 34 failed; 2 cancelled; 2 skipped**.
  - Compared failed/cancelled test titles: **no newly failing title**; the corrected dispatch empty-state test now passes. Both runs reproduce the same remaining failure/cancellation titles. This comparison does not prove every existing assertion is harmless; the full suite remains red.
- CI now runs the new queue/history tests plus storage-recovery integration as an explicit step before the legacy full suite. No existing test is skipped or removed.
