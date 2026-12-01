# v3.125.676

Faster, reliable saving to the durable store:

- Bigger writes: about 5 MB per Apps Script call instead of 1.8 MB, so a big snapshot needs about 3 times fewer round trips.
- A save identical to what is already stored is skipped, so it finishes at once. Force save on unchanged data is instant.
- The sheet-answers snapshot (KYC, GV Master, totals) was saved again every 30 minutes even when nothing changed, because its check used the refresh time. It now uses the content, so it saves only real changes and does not block other saves.
- Force save for EIR days saves what is already on the server first (seconds). Missing days are fetched from Google only if needed.
- Snapshot size limit raised (700 chunks instead of 300). Before this an EIR snapshot near the limit could fail without an error.
- The data table shows live progress (for example "Saving now… 2/4") and refreshes every 8 seconds while something is saving.
