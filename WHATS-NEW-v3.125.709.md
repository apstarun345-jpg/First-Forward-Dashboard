# What's new in v3.125.709

- Every GV Tag Assignment query on the site now comes from the GV stock API, including the ones that also asked for the old "GV unique ID / name" columns (those columns are not row data in the sheet; they now come back empty instead of sending the whole query to Google).
- KPI detail → tag-level rows: the class column shows NPCI FASTag colours (VC4 violet, VC5 orange, VC6 yellow, VC7 green, VC12 pink, VC16 black …).
