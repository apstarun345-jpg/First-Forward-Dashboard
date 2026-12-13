# v3.125.867 — Front door builds the CSS bundle itself

- The live test after v866 showed the page itself and 44 files came quickly on a hard refresh right after a deploy. But the one combined stylesheet (`shell-bundle.css`), which the main server builds, still waited for the busy main server. The page cannot draw until that file arrives.
- When the main server does not answer within 0.8 s, the front door now builds the same bundle from this deploy's files: the stylesheets after styles.css in index.html, in the same order. It is sent gzipped.
