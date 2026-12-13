# v3.125.865 — Front door: a hard refresh opens instantly too

A hard refresh (Ctrl/Cmd + Shift + R) skips the browser's saved copy and asks the server directly. On the free plan the server's main thread is sometimes busy or frozen for minutes (warm-up after a restart, big Google reads). On 13 Dec a hard refresh then stayed on "loading" for more than 30 s, because the page files waited behind that work.

- **A separate "front door" thread now owns the public port.** It keeps a copy of the page and all its script and style files in memory (filled seconds after start), so:
  - Script and style files are answered at once from the copy, even while the main server is busy, frozen or restarting.
  - The page itself waits at most 1.5 s for the main server; after that, the last good copy is sent.
  - Live data (/api/…), logins, uploads and live streams pass straight through as before.
  - If the main server cannot be reached at all, the app gets a short "starting, retrying…" answer, which it already handles. A page that was never saved shows a small "starting…" screen that reloads itself.
- The main server now listens on 127.0.0.1 behind the front door. Client IP detection (X-Forwarded-For) is unchanged.
- The front door can be switched off with the FRONT_DOOR=0 environment variable.
