# v3.125.668

- Full report speed: the server read and parsed every saved EIR day file again for each report request, and several requests at once (report + retries) blocked the whole server for up to 40 seconds. Now:
  - Saved days are checked from a small in-memory list without re-reading the files.
  - File reading pauses between files so other requests keep running.
  - The same person and date range is computed once and shared by all callers, and a complete answer is remembered for 5 minutes.
  - When only today is missing, only today is fetched from Google (not all days again).
