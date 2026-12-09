# What's new in v3.125.793

- Tag Request sheet duplicates, real root cause: when Apps Script answered HTTP 500 while the server checked the sheet for existing rows, the check was silently skipped and the rows were written again. Now it retries 4 times and, if it still cannot read the sheet, writes nothing and retries later.
- The duplicate check now also understands ISO / d-m-Y dates and matches by agent name when the Agent ID is blank.
- The read-only check endpoint no longer changes a request's sync state.
