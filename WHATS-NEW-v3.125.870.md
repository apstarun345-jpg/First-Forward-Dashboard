# v3.125.870 — New versions reach phones even while the server is busy

- **What went wrong:** the live check after v869 showed the browser was still on v864. Its update check fetches sw.js, and the front door sent that request to the busy main server, where it waited. So five releases (v865–v869) had not reached the app yet.
- **Fix:** other static files (sw.js, manifest, icons…) now get 1.2 s from the main server. After that, the front door sends the file from this deploy's disk (no-cache). New versions are found right away, and the update toast appears as usual.
