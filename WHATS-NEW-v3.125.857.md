# v3.125.857 — POS complaint alerts go out once

- **Problem:** the same POS complaint alert (new complaint, bank deduction, reminder) was mailed again after every server restart. One case went out about 25 times on 11–12 Dec.
- **Cause:** the "already sent" record was kept inside the large notifications record, which is saved only every 5 minutes. The server was restarting about every 10 minutes (memory limit), so the record was often lost before it was saved.
- **Fix:**
  - The sent record now lives in a small record inside settings (`complaintMailLedger`).
  - Each alert is marked as sent and the save is confirmed **before** the mail goes out. If the save fails, the alert waits for the next check instead of risking a repeat.
  - If a send fails, its mark is taken back, so it is tried again.
  - Existing sent marks are carried over automatically on the first run.
  - The record is never taken from the browser, never rolled back by the settings vault or a backup restore, and is hidden from non-admin users.
