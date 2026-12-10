# What's new in v3.125.826

- Inventory Reconciliation: stock now counts only tags in the StockDataa sheet. FF = tags held by a field agent in StockDataa; GV = those same barcodes / tag IDs when they are assigned in the GV Tag Assignment sheet (not-assigned and issued GV rows are no longer counted). A tag held by both sides counts once in the "All" total.
- Search by TL or agent name now shows a download bar: all tags in one CSV, agent-wise CSVs in a ZIP, a pivot (tag count per agent by age), or a complete pack ZIP. Only the matching agents' tags are fetched, so it is instant.
- Fixed the page title being dark on the midnight-blue header.
