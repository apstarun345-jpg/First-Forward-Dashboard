# v3.125.833 — Site stability fix

- **Restart loop fixed:** the freeze watchdog added in v3.125.825 was restarting a healthy server every few minutes (6 restarts in 22 minutes on 10 Dec, memory was normal each time). It now never acts in the first 5 minutes, must see the freeze twice in a row, and only restarts at the memory limit or after a 10-minute freeze.
- **Inventory Reconciliation no longer slows the whole site:** each page open used to scan ~1 lakh StockDataa rows three times and block the server for 6–9 seconds. The result is now kept per stock build (byte-capped, cleared on the next build), so repeat opens and downloads are instant and other pages are not held up.
- The tag list is no longer fetched just because the mouse passed over the Download centre.
