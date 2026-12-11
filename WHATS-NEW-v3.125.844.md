# v3.125.844 — New admin Tag Request inbox

## What changed
- **Admin Tag Requests page rebuilt** (the old wide table with 90+ columns is gone for admins):
  - KPI strip: Pending (tags, oldest), Urgent/High, Approved waiting for dispatch, Dispatched today, Google Sheet status.
  - Queue on the left: status tabs with counts, search, a Filters panel (source, priority, dates, priority-first). Pending and Approved queues are sorted by priority, then oldest first.
  - Detail panel on the right: stock cover, run rate, expected month, suggestion, a class-wise table (stock · last month · MTD · per day · suggestion · editable send qty with −/+ and "use suggestion"), dispatch address with copy/WhatsApp, courier, first/last barcode with a count check, items, admin note, label print/PDF/copy, sheet entry, delete.
  - One-click actions on every row (✓ Approve / 🚚 Dispatch). Selecting rows shows a navy action bar (Approve, Dispatch, Labels, Set status, Sheet entry, CSV).
  - Dispatch sheet: barcodes + courier per request (or one courier for all), barcode-count check, print labels / PDF, one Confirm. Pending requests in it are approved first (sheet entry), then dispatched.
  - Every action is instant (optimistic) with **Undo** in the toast; a failed save puts the old state back and says so.
  - Keyboard: ↑/↓ (or J/K) move, A approve, D dispatch, X select, / search.
  - New requests appear by themselves (refresh every 30 s while the page is open).
  - Employees (non-admin) keep their existing "my requests" view.
- **Google Sheet — faster and complete**
  - On approval the sheet write now starts immediately (before the storage save wait), so the row appears within seconds.
  - Courier, first/last barcode and status changes made after the sheet entry are written into the same sheet rows (found by the hidden Entry Key column, never appended — no duplicates). Works with the deployed Code.gs v3.90; no new script needed.
