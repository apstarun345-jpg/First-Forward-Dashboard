# v3.125.665

- KPI detail → Stock → "Full data — tag-level rows" for any agent or TL (FF and GV) now loads instantly from the server's saved stock index (the same data as the Stock ageing section), and the CSV / Excel download is ready at once. Before this every click ran a live Google Sheet query of up to 50,000 rows. The live query is kept only as a fallback.
- Opened lists are remembered for 5 minutes, so reopening is immediate.
