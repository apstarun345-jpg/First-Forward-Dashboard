# What's new in v3.125.791

- Tag Request sheet: fixed the cause of duplicate rows. When an automatic sheet push was unconfirmed and someone clicked the manual sheet entry, the check that looks for the rows in the sheet only understood d-m-Y dates, so with ISO dates (2026-12-09) it could not tell and wrote the rows a second time. It now understands both date formats, and a manual entry always checks the sheet first.
