# v3.125.911 — Compare with an old report: IDFC EToll file works

- "Compare with an old report" now also takes the raw IDFC EToll Tag Inventory Report (TAG_ID, BARCODE, AGENT_ID, AGENT_ALLOCATED_AT …). Before, it showed "No tag-wise rows found".
- Only tags allocated to an agent are compared (office stock rows are skipped). The as-on date is read from the file name, e.g. …_2026-12-16_0900.csv.
- The age bucket is worked out from the agent allocation date, and the TL is filled in from the site's agent list.
