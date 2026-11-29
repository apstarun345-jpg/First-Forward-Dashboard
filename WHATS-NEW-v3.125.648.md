# v3.125.648

- Tag Needs Agents list is now saved with the same durable store as the dispatch ledger (CACHE_TAGNEEDS sheet tab) and loaded back after every restart or deploy. The previous copy inside the notification store was not surviving.
