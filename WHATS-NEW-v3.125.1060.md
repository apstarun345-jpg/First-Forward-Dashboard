# v3.125.1060 – The Mac site: the sheet first, everything else behind it

- While a new EIR or StockDataa is being read into the Mac's memory, background work waits for it instead of asking Google for the same sheet as well. The reading is no longer held up, and it goes to the front of the queue.
- The questions that find the new rows go to Google together, not one after the other.
- A sheet that changes while it is being read is used and then followed up, not thrown away.
