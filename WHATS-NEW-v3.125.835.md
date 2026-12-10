# v3.125.835 — No more out-of-memory restarts right after start

- The GV stock API's first load after a restart now waits 8 minutes (and for memory below 320 MB) instead of 2.5 minutes. It used to land on the boot memory peak and push the server over 512 MB (two restarts on 10 Dec, 11:45 and 11:49 UTC).
- Refreshing the cached Tag Assignment answers stops early when memory is high and finishes on the next tick.
