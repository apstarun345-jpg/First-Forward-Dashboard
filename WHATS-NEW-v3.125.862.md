# v3.125.862 — Restore the site styles that v3.125.861 overwrote by mistake

- The v3.125.861 release (instant open) accidentally included old copies of 33 stylesheet files. Because of that:
  - Purple and pink colours came back.
  - The new Home styles (Today's tags vs yesterday's GV, and the Top 5 change columns) were missing, so text ran together and overlapped.
  - Several page styles went back to older versions.
- Every one of those files is now restored exactly as it was before v3.125.861. Three stylesheet files that the bad release re-added (mascot, multi-customer, toll-debit) are removed again.
- The instant-open service worker change from v3.125.861 is kept.
