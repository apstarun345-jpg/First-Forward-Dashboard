# v3.125.658

- Full report: when only today is missing from the cache, the server now fetches just that one day (up to 25 seconds) and returns the complete data, instead of marking the whole report partial and falling back to the slow full path.
