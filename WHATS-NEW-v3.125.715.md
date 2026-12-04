# What's new in v3.125.715

- Tag Request → Google Sheet: before writing, the server now reads the sheet. A row with the same date, agent ID, class and quantity that is already in the sheet is never written again, whatever caused the repeat (server restart, slow Google, auto + manual push). If all rows are already there, the request is simply marked as synced.
