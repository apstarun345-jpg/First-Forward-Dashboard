# v3.125.918 — Inventory Reconciliation: Compare and Tag check buttons, no surprise reloads

- Two new buttons beside the stock tabs (after Office stock): **Compare with an old report** and **Tag check**. Each opens its own view on the same page; the stock table hides while it is open. Click the button again, or any stock tab, to go back.
- **Tag check** — paste barcodes or tag IDs (one per line, comma or space; an Excel column works). It checks by itself after a paste, or with "Check tags". Up to 5,000 at once.
  - For every tag: barcode, tag ID, class, agent name + ID, TL name + TL ID, allocated date, age in days and age bucket, status (With agent / Office stock / Not in stock).
  - Cards: Entered, With agent (agents · TLs), Office stock, Not in stock.
  - Age filter (< 1 m … 6 m +) and status filter; "⬇ CSV" downloads what the filters show, named "Inventory Reconciliation - Tag check - <date>.csv".
- The view, the pasted list, the tag-check result and the comparison stay put when the page refreshes its data.
- A new site version no longer reloads a tab you are working in. It reloads by itself only when the tab is in the background or idle for 10 minutes; otherwise the "new version" toast shows and you reload when you are ready.
