# v3.125.647

- Barcode Checker: when the same barcode series was dispatched more than once (given to more than one agent), Dispatch date and Dispatched to now list every dispatch, oldest first and numbered (1, 2, 3 …), with the agent name and ID. Before, only the first one was shown with a "+N" count.
- The ledger lookup returns up to 25 dispatches per channel (was 3). The ledger itself is already built every night and saved, so a search is answered instantly.
