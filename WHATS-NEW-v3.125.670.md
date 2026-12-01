# v3.125.670

- Removed the "sheets that failed loaded via auto-retry" pop-up. It was a success message but read like an error. Sheets now heal silently, and the Home badge (bottom-right) shows the status.
- Full report: if the issuance rows fail to load, they are retried 3 times instead of silently becoming an empty list. A failed or partial result is never kept in the report cache, so the next click tries again. If stock was still being built, it is fetched once more before the report is made.
- Agent / TL profile "Activity & run-rate": on the 1st of a month it now shows the previous month as "This month", because the EIR report arrives a day late. Before this it showed 0 for the new month.
