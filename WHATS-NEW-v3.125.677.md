# v3.125.677

- Data table "Saved on server": a saved item no longer flips back to "Not saved yet". Data restored from the durable store after a restart now counts as saved (before, a restored dispatch ledger older than 36 hours showed as not saved). Very old saves are labelled "older than 36 h" but stay saved. The first automatic save check runs 4 minutes after start.
- New table under it: "When are tags issued · last 30 days". It uses the EIR ISSUE_TIME column and shows tags per hour of the day (24 slots) and per weekday (Monday to Sunday), with share, average per weekday, the busiest hour and busiest day highlighted, a switch for All / FF / GV, and CSV download.
- The pattern is built once a night (after 02:30 IST) and saved on the server, so opening Home does not query the sheet. It also appears as a row in the data table with its update time, saved status and Force save.
