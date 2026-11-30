# v3.125.661

- Free plan stability: after a restart, about 20 heavy warm-up jobs (stock index, dispatch ledger, profile pack, EIR raw days, Google query snapshot, personal links and others) used to start within the first 3 minutes and overlap. That memory spike triggered Render's memory-limit restart, which started the same jobs again.
- These jobs now run one at a time through a boot queue. A job starts only when memory is below 330 MB, and each job gets at most 2 minutes before the next one starts.
- The Google query snapshot now loads first (3 seconds after start), so the dashboard shows saved data right away.
