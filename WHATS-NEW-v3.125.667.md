# v3.125.667

- Master Search → Full report ("Building…" for a long time): right after a server restart the saved EIR days are restored from the sheet snapshot, which takes about a minute. During that time the report saw "partial" data and fell back to the slow full Google read, which took several minutes. Now the server waits for the restore (up to 40 seconds) before answering, and the browser asks the saved copy again for up to about a minute before any slow fallback.
- The earlier Full report and stock fixes are unchanged.
