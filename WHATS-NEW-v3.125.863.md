# v3.125.863 — Memory: stop the repeated FF copy spikes, and measure what holds memory

- **FF instant copy (EIR / StockDataa) waits after a failure.** When a copy stopped because memory went high, it was tried again every 5 minutes. On 12–13 Dec that happened about 15 times in 12 hours, and every try read 100+ MB before giving up, which caused regular memory spikes. Now a failed copy waits 1 hour before the next try, then 2, 4 and 8 hours, up to 12 hours. A successful copy resets the wait.
- **Smaller reads per copy step.** Each Apps Script read now asks for 2 columns instead of 4, so each step needs about half the memory.
- **Memory census in the logs.** Every 30 minutes, 12 minutes after boot, and just before any memory-guard restart, the log shows the estimated size of the biggest in-memory holders (stock index, gviz cache, EIR caches, dispatch and ledger caches, snapshots …). The next memory reductions will target the largest holder in these lines.
