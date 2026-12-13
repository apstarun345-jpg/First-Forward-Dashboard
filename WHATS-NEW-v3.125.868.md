# v3.125.868 — Front door answers at once (no waiting)

- **Script and style files:** a fingerprinted file (?v= / ?b=) is the same file as on disk in this deploy. The front door now sends it straight away from memory or disk, with no 0.8 s wait for the main server first.
- **The page:** once the front door has a copy of the page, it sends that copy at once and refreshes it from the main server in the background (at most every 15 s). Before, it gave the main server 1.5 s first. A browser that already has the same page gets a quick "not modified" answer.
- **Live test on 13 Dec, hard refresh right after a deploy:** first paint went from minutes (v864) to 3.6 s (v867). With this release the page and its files no longer wait for the main server at all.
