# v3.125.650

- Fixed the root cause of the Tag Needs Agents list disappearing after a restart: the durable store tab (CACHE_TAGNEEDS) was never created, because the "tab not found" error text was not recognised. The store now creates any missing tab automatically.
