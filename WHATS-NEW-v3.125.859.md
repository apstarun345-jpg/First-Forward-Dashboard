# v3.125.859 — Cache save no longer crashes the server

- **Problem:** Render restarted the dashboard for going over its 512 MB memory limit (12 Dec, 9:35 PM IST). The memory guard also caught near-misses all afternoon (486, 512 and 527 MB), each time while the cache save was running.
- **Cause:** every 10 minutes the server writes its query cache to disk. To do that it unzipped every cached Google answer in full (twice per answer) and made one more JSON copy. Big answers (EIR, StockDataa, GV Master) are tens of MB each once unzipped, so one save could add 100–250 MB in a few seconds.
- **Fix:**
  - The save now writes the zipped bytes that are already in memory, as they are. Nothing is unzipped.
  - At boot the saved bytes are loaded back as they are, with no re-zipping (less CPU right after a restart).
  - The old cache file is still read once and then replaced.
  - Test (one ~31 MB answer): extra memory during the save went from about 93 MB to about 0, and time from 760 ms to 20 ms.
