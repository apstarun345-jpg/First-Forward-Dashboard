# v3.125.837 — Tag Request → Google Sheet: instant and duplicate-proof

- **One call instead of five:** an approved Tag Request is now written to the sheet with a single Apps Script call (Code.gs v3.90). The old flow pinged the script, read the whole tab to look for duplicates, wrote the rows, and read the tab again after a timeout — often 20–60 seconds.
- **Never waits behind other saves:** the new call uses its own lock, so it no longer queues behind login / settings saves ("busy, retry").
- **No duplicates, ever:** every row gets a unique key (request ID + channel + row number) in a hidden **Entry Key** column at the end of the tab. The script skips any key it already has, so a retry after a timeout or a server restart can never write a row twice. Rows written before this update are matched by date + agent ID + class + qty (last 400 rows).
- **Needs the new Apps Script:** paste `google-apps-script/Code.gs` (v3.90) into the script editor → Deploy → Manage deployments → Edit → New version → Deploy. Until then the old path keeps working.
