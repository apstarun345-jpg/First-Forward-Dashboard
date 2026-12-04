# What's new in v3.125.708

- KPI detail → "Full data — tag-level rows" for GV stock now loads instantly from the GV stock API (latest data), instead of the slow Google Sheet query. The stock index and the Google Sheet stay as fallbacks.
- Fixed: the class filter on GV tag-level rows (the sheet stores "VC4", the old query looked for "4").
