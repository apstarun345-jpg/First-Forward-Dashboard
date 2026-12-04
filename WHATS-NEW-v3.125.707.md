# What's new in v3.125.707

- Settings → GV: new option "GV stock API — refresh gap" (5, 10, 15, 30 or 60 min). It sets how often the server reads GV stock from the Tag Assignment API. Default is now 30 min.
- If a read fails, the server tries again after 5 min instead of waiting for the full gap.
