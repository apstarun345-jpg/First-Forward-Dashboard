# What's new in v3.125.1095 — Render inside its free limits

Render suspended the site on 31 Dec for an unpaid bill: the free plan has 5 GB of bandwidth a month, and the site used that up in the first days of every month (the rest was billed at $15 per 100 GB). This version keeps Render within the free limits.

## Much less data leaves Render
- **Saved data is gzipped.** Users, settings and the workspace (about 10 MB) were sent to the Google Sheet uncompressed, 10–13 MB each time, several times an hour, day and night. They now go gzipped (about a tenth of the size). Old saved records are still read.
- **Background state is saved less often.** Alerts, courier days and other background notes ride on a save every 20 minutes on Render (the Mac keeps 5). Your own work (requests, approvals, notes) is still saved within seconds, several changes in one save.
- **Open pages read new sheet rows at most every 15 minutes on Render** (the Mac at once).

## Render sleeps 10 PM – 6 AM (free instance hours)
- Render no longer pings itself at night.
- The Mac does not call Render at night: checking the live site, sending and taking requests and settings wait until 6 AM, with no error shown. The Mac site works all night as before.
- At 6 AM the Mac's first check wakes Render; a visit wakes it too (the first page then takes about a minute).
- This keeps Render at about 16 hours a day, inside the 750 free hours.

## Bandwidth meter
- Admin: `/api/egress` shows how much each kind of answer and the storage writes sent since the last start, and Render's log prints a summary every hour.
