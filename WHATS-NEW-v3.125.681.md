# v3.125.681

- Tag Needs Agents: the stock of each agent now comes from the exact inventory (StockDataa for FF, Tag Assignment for GV), the same numbers Master Search shows. Before, the server-built list took GV stock from the GV report, so agents such as APS012291 (398 in stock) were listed with 0 stock and High priority.
- A list built while stock was only partly loaded is no longer saved: if more than 25% of the agents issuing 30+ tags this month show zero stock, the previous list is kept and the build is retried.
- The list rule version was raised, so the wrong list is rebuilt.
