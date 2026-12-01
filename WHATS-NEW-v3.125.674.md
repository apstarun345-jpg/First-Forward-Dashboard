# v3.125.674

Home → "What time is the data on the site from" table:

- New column "Saved on server" for every row: shows whether the prepared data (EIR issuance days, stock index for StockDataa / Tag Assignment / stock ageing, last dispatch ledger, sheet answers for KYC and GV Master, Tag Needs list) is kept in the durable store, so it shows instantly after any deploy or restart. It shows when it was saved or restored.
- Anything not saved is retried automatically by the server every 10 minutes until it is saved.
- New "Force save" button on every row (admin only) to save that data right away. The table refreshes itself every 20 seconds until everything is saved, and the header shows how many are saved (for example 5/5 saved).
- Column names and notes are in English ("Last check", "Building…", "daily at 1 am", "every 10 min").
