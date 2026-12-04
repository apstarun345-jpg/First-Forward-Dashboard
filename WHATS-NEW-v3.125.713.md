# What's new in v3.125.713

- Stability fix: new GV stock API data rebuilt the whole stock index (which also re-reads all of FF StockDataa from Google) — right after every restart too. That pushed memory over the limit and the server restarted again and again. Now GV stock moves never force that rebuild; the stock index refreshes at most every 3 hours and only while memory is low.
- The GV stock API's first read and the FF instant copy now start only after the server has settled (4 and 10 minutes after a start) and only while memory is low.
