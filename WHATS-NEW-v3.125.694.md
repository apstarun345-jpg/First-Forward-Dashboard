# What's new in v3.125.694

- Config vault: every admin setting is now also kept in its own encrypted storage tab. This covers Settings page values, personal links, sheet links, targets, Telegram and smart-alert settings, the public tag form, Tag Request sheet entry, saved views and notes, and user accounts.
- Why: after a server restart the main storage sometimes came back as an older copy (a save still pending when the process stopped). That could silently undo any setting, not only Tag Request.
- On every start, any tracked setting that came back older is put back to the newest saved value. Nothing is tracked until the vault has loaded, so an old copy is never written into it. User accounts are only ever added back, never removed.
- Request lists, address book and logs keep their own existing protection.
