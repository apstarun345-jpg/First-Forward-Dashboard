# v3.125.1029 — Settings stay as saved, issue time, live activity on the Mac

- Fixed: a setting could go back to an older value after a site restart (GV stock API 6 hours → 30 min), and then on the Mac too. Every setting and user now carries the time of its last change; the newest one always wins, on both sites and in the safety copy. A failed safety copy is tried again.
- Fixed: the audit log was empty after every restart.
- Robot on the Mac: what users do on the live site (login, page, search, click, settings) is told within a few seconds.
- Issue time (GV Master and EIR) next to the date in the tag lists, their Excel / CSV files, Live tags, Tag Tracker, Barcode Checker, Multiple Customer ID, GV drill-downs and tag search.
