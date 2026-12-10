# What's new in v3.125.809

- Rollback of v3.125.808: fast gzip made the biggest Google answers too large to keep in the cache, so they were fetched and processed again and again and the server froze for minutes. Back to the previous compression.
