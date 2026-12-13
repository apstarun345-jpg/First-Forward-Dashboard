# v3.125.866 — Front door: instant even right after a deploy

- Right after a deploy or restart, the front door's in-memory copy is still empty, and the main server is at its busiest. So the first hard refresh still waited for it.
- Now, when the main server does not answer within 0.8 s, the front door reads a script or style file from this deploy's files on disk and sends it gzipped.
- When the main server does not answer the page itself within 1.5 s, the plain index.html is sent. It loads the same files, all from disk.
- The disk files follow the same rules as the main server: server code, data and settings files are never sent. Bundled stylesheets (?b=) still come from the main server.
