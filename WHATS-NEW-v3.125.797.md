# What's new in v3.125.797

- Tag Request settings: new **Google Sheet health** card — approved requests (30 days) not yet in the sheet with their state (waiting / sending / failed / held), one safe "Send all again" button (sheet is checked first), duplicate check, today's summary.
- Biometric / Material: when a request is dispatched (or its courier changes), the Status and Courier cells of its row in the tab are updated — no new row.
- One-click backfill of old Biometric / Material requests into their tabs (skips any Request ID already there).
- Automatic: 8 pm daily summary (FASTag tags, devices, material — new / approved / dispatched, pending, not in sheet) and 9 pm duplicate check of the sheet tabs (alert only, nothing deleted).
