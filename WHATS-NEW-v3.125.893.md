# v3.125.893 — Faster, smoother pages

- **Less background work:** Small text changes on a page (counting tiles, clocks, the alert ticker) no longer make the whole page get re-checked again and again. Pages scroll and respond more smoothly.
- **Quicker start:** The first 20 seconds after opening the site do far fewer repeat passes, so the first screen settles faster.
- **Home:** The top tiles add up the day's numbers only when the data changes, and the sheet status badge only updates when its text really changes.
- **Background tabs:** The alert ticker and the sheet status badge rest while the tab is hidden.
- **No server errors:** The server no longer tries to answer the same request twice, which used to log an error.
