# What's new in v3.125.710

- Stability: the server was running out of memory (free plan, 512 MB) and restarting many times a day; right after each restart pages showed errors until the data loaded again.
- Crash-loop breaker: if the server starts 3 or more times within 30 minutes, the optional warm-up jobs are skipped for 20 minutes, so it does not crash again while warming up. Data still loads on demand and from the saved snapshots.
- Memory log: every memory warning and every sudden memory jump now records which page requests, background job and Google reads were running, so the exact cause can be fixed next.
