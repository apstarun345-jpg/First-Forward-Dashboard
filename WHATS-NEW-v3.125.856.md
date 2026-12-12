# v3.125.856 — Server: stop the memory crashes after every GV stock refresh

- **Cause.** On 12 Dec the server restarted about every 10 minutes. Each crash came about a minute after a GV stock API refresh. Right after new GV stock data arrived, the server rebuilt every cached Tag Assignment answer in a row (113k-row answers, each turned into JSON and compressed). That pushed the heap past its 320 MB limit ("JavaScript heap out of memory", exit 134), past the 512 MB plan limit (OOM kill), or past the memory guard (clean restart, exit 1).
- **Fix.** New GV stock data now drops the cached Tag Assignment answers instead of rebuilding them all at once. The next request for one of them is answered from the in-memory GV stock table straight away, one query at a time, with no Google call.
- **The daily data check** does the same for Tag Assignment while the GV stock API is active.
- **Heap guard.** A GV stock refresh now also waits while the heap is above 230 MB, not only while the process memory is high, because it briefly holds the old and the new table together.
- **GV stock refresh every 12 hours.** The GV stock API now refreshes every 12 hours by default, and this deploy moves the current setting to 12 hours once. Settings → GV stock API → Refresh gap adds "6 hours" and "12 hours"; a gap picked there later is kept. The server still reads the API once after each restart.
