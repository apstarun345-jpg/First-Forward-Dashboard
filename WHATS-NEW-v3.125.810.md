# What's new in v3.125.810

- Faster first load after a deploy: big Google answers (full StockDataa / EIR / GV Master reads) are now compressed for the cache in the background instead of on the main thread, which froze every request for 10+ s when several arrived together. Cache size limits are unchanged.
