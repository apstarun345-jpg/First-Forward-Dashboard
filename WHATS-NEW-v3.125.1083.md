# What's new in v3.125.1083

## Toll Tags import fixed (Apps Script `TOLL_TAGS_IMPORT.gs`)
- The script imported the same report day again and again (up to ~49 times a day). The sheet turned the report date in IMPORT_LOG into a date value, and the "already imported" check never matched it. Every repeat added that day's toll amount and trips again, so **Toll Amount and Toll Txns in the "Toll Tags" tab are far too high**, and the import fell days behind.
- The check now reads the date in both forms, and the log keeps it as text. Right before writing, the script checks once more so the same day is never added twice.
- New `tollRebuildAll()`: run it once after pasting the new script. It empties the Toll Tags tab (headings stay) and imports every report of the last 90 days once, oldest first. The 5-minute trigger does this by itself, about one day per run.
- The script now tells both the live site and the Mac copy after each import.

## Mac copy
- **Toll Tags status:** the Mac reads the newest import from the sheet's own IMPORT_LOG tab every 30 minutes. Before, it showed "last import 221 h ago" because only the live site was told.
- **Faster after waking:** when new GV stock arrives, the old Tag Assignment answers are kept and shown at once while the new ones are built behind them, one at a time. Before, they were dropped and the first pages waited 30–300 s.
- **DNS fallback:** if the Mac's own DNS does not answer, the site looks names up once more through public DNS (1.1.1.1 / 8.8.8.8), so Google reads keep working. The Mac's update service also retries GitHub through DNS over HTTPS, and logs one line per outage instead of one every few minutes.
