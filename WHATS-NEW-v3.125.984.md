# v3.125.984 — the Mac copy shows its data right after a start

- On the admin's own copy (Mac) the saved stock, issuance, addresses and last dispatch open together right after a start, instead of one after another over several minutes.
- The 20-minute "safe mode" after several starts and the night-only rules are for the small live server and no longer apply on the copy.
- Saved data is kept for 8 days, so a Mac that was off over a weekend still opens with data; the new data comes in behind it.
- Nothing changes on the live site.
- The full EIR and StockDataa tables are put into the Mac's memory right after a start (it used to begin after 10 minutes, one column at a time).
