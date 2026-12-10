# v3.125.834 — Root cause of the long freezes fixed

- **Found the job that froze the site for 4–5 minutes:** after every restart, "auto-save missing snapshots" compressed multi-MB snapshots with the strongest gzip setting on the main thread. On the 0.15-CPU plan this blocked every request for 276 s (10 Dec 11:34) and 274 s (09:57, the login hang). Compression now runs in the background thread pool at normal strength, so pages keep answering while it works.
- The auto-save no longer runs in the first 30 minutes after a restart during working hours (8 am – 10 pm IST), and the heavy rebuilds (stock index, EIR days, issue-time pattern) only run at night.
