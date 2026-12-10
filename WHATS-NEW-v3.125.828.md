# v3.125.828 — Inventory Reconciliation

- **Stock count fixed:** "Total tags in stock" is now the whole StockDataa sheet (field agents plus master / office stock), counted once. Office stock has its own tab and a "No agent (master / BC stock)" row, and is unticked by default in the Download centre.
- **Search dropdown:** typing a TL, agent name or ID shows a floating list (Team leaders, Agents) with agent / tag counts on the right, one line per row, no text overlap. Arrow keys, Enter and Esc work.
- **Download centre now owns the TL / agent download:** the option bar above the table is gone. After picking from the search, the Download centre shows the selection chip (with Clear) and the pack options.
- **New pack "Pivot + stock · one CSV":** one CSV with two separate tables — the pivot (tag count per agent by age, with TOTAL) and the tag / barcode-wise stock list. "Pivot only" is also available, with or without a selection.
