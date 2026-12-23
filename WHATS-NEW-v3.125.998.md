# v3.125.998 — no more memory restarts on Render

- Saving tag requests, addresses and notifications needs about a tenth of the memory it did. These saves pushed the 512 MB server over its limit and restarted it on 22 and 23 December, just after the morning stock arrived.
- After a start, nothing is saved before the stored data has been read.
- A save that Google confirms late no longer makes the server read the whole storage again.
- The nightly "Dispatched · still in office stock" list cleans up memory first and writes to the log when it has to wait, instead of silently staying on yesterday's list.
