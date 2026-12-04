# What's new in v3.125.706

- GV stock now comes straight from the Tag Assignment API every 5 minutes, instead of the Google Sheet copy (which was 10–15 minutes behind). Every place that shows GV stock uses it: Home, Master Search, Stock, Cockpit, GV agents and TL pages, KPI details and the stock index.
- The API data is read as a stream and kept in a compact table (about 17 MB), so memory stays safe on the server.
- Safety: if the API fails, sends cut-off data, sends no rows, or sends less than half of the last good count, the new data is ignored and the last good data (or the Google Sheet) is used. Queries that need sheet-only columns still go to the Google Sheet.
- Barcode Checker, stock ageing and Tag Needs (built from the stock index) follow the API at most every 20 minutes, to keep the server light.
- Status: /api/health → gvStockApi (rows, age, how many queries were answered from the API).
