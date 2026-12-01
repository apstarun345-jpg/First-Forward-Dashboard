# v3.125.682

- Tag Needs Agents always shows the exact stock: when the list is opened, every agent's and TL's stock is taken from the saved stock index (StockDataa for FF, Tag Assignment for GV), and cover, priority and suggested quantity are recalculated from it. Rows that turn out to have enough stock are removed. This corrects a list that was built while a stock sheet was only partly loaded, without waiting for the nightly rebuild.
- The nightly Tag Request sync (which loads the whole site model) now waits until server memory is low and is postponed if it stays high. Before, it could crash the server (memory limit).
