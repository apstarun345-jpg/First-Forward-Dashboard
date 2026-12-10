# What's new in v3.125.807

- Site slow to open right after a deploy (hard refresh): the new stall log showed the server frozen for up to 11.5 s while it restored its saved query cache — no file or page could be sent in that time. Snapshots are now unzipped off the main thread and restored a few at a time, so pages keep loading during the restore.
