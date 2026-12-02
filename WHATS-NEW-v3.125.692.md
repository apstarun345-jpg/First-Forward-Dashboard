# What's new in v3.125.692

- Tag Request → "Google Sheet direct entry" settings are now fully protected. Cause of the reset: after a server restart the saved copy sometimes came back old or empty, the default settings (sync OFF, columns A to R) were rebuilt, and that default was saved over the real settings.
- A third durable copy of these settings is now kept in its own storage tab. On every start, the newest copy that an admin really saved always wins. A rebuilt default is never kept over it.
- First start after this update: if the settings had already been replaced by the default, the newest real copy is found in the storage history and restored automatically.
