# v3.125.673

- Home "Sheets — last data update": every card (EIR, StockDataa, GV Master, Tag Assignment) now also uses the server's own new-rows check. When that is newer than the time on the card, or the card has no time, the card shows it, so it never lags behind the data already on the site.
- EIR: new data is detected only when the row count changes. Before this, the two ways of reading EIR produced different text and could look like a change.
- A time saved in the browser that is in the future or older than 60 days (a misread date such as 12 Jan for 1 Dec) is no longer reused.
- Service worker cache name follows the version rule again.
