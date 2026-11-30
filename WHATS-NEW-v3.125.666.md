# v3.125.666

Protection for the four core sheets: EIR, StockDataa, GV Master and Tag Assignment.

- An empty answer for EIR issuance or StockDataa stock is no longer accepted as success. The last good data stays on screen and the load is retried until real rows arrive.
- Retries now go through the server cache, which serves the last saved answer at once and refreshes it in the background. Before this, every retry forced a slow direct Google read. After the first quick retries, failed sheets keep retrying every 30 seconds until they succeed.
- Server side: a sheet query that fails with nothing saved keeps retrying in the background (30 seconds up to 10 minutes apart, for up to 6 hours) until Google answers.
- The saved query snapshot is kept for 7 days instead of 26 hours, so after any deploy or restart the data shows instantly and refreshes behind.
- New badge on Home (bottom-right): "All 4 sheets loaded" appears only when all four sheets have really loaded with rows. Until then it names the sheets that are still retrying.
