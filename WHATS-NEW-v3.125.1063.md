# v3.125.1063 — The bank report sheet stays in step by itself

The Google Sheet "Chassis Auto Closer Report" (Tag In Hand, Bank complaints, Sheet1):

- **Tag In Hand no longer goes empty.** After a restart the storage was sometimes busy. The site took "could not read" for "no data" and wrote an empty list over the tab. A failed read is now tried again, and an empty list is never written over the tab.
- **New bank complaints arrive again.** Since 22 December the bank writes the mail subject in a slightly different way, so those mails were not found. Both ways are found now.
- **Chassis closures keep their history.** The same "could not read" mistake dropped older days. Days that only the sheet, or only the other copy of the site, still has are put back.
- **Compared all the time.** Tag In Hand and Bank complaints are compared with the sheet itself: every 5 minutes for new data, and again after 2 minutes if the sheet was busy. Rows deleted there by mistake come back.
- On the 1st of a month Tag In Hand keeps showing the last month until the first new report arrives.
- The live site writes the Tag In Hand and Bank complaints tabs; the Mac copy no longer writes them as well.
