# What's new in v3.125.711

- FF instant copy: the server keeps a copy of the FF EIR and StockDataa tabs, read straight from the sheet with Apps Script (seconds, instead of the 40–110 s Google queries that caused the errors).
- Full proof: a type of query is answered from the copy only after one real Google answer of that type matched the copy cell by cell. Until then Google answers it as before. A type that differs stays on Google.
- If Google fails or is too slow, a current copy answers instead of showing an error.
- The copy is used only while it belongs to the sheet's current data; when new data arrives it is rebuilt in the background. It is skipped automatically when server memory is high.
- Home → data table has a new column "⚡ Instant": "Instant ready" means the sheet is served from the server copy of its current data (EIR, StockDataa, and Tag Assignment from the GV stock API).
