# v3.125.871 — Memory census always starts

- The memory census from v3.125.863 sat in a boot block that did not run its log line on the live server. No census line appeared 15 minutes after the 13 Dec restart.
- It now starts as soon as the server listens: once at 12 minutes after start, and then every 30 minutes. A failed census is logged instead of being silently skipped.
- Checked locally: the census line appears with the top memory holders.
