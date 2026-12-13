# v3.125.876

- KPI detail (agent + TL): table headers now use the light look from the mockup instead of the dark site-wide header; the stock card fills in by itself once stock data is ready (it was missing when the drawer opened first); the TL agent table shows last period's count with a ▲ / ▼ arrow.
- App updates: every background job of the service worker now has a time limit, and no request is held open for ever, so a new version no longer gets stuck behind the old one.
