# v3.125.1097 — Render Limits page (admin)

- New admin page **Render Limits** (Management): how much of Render's free plan this month has used.
  - Data sent against the 5 GB limit, with the month-end at this pace.
  - Awake hours against 750, and whether the night sleep (10 PM–6 AM) is on now.
  - Day by day chart with the daily share that keeps the month under 5 GB.
  - What sends the most: pages and answers, and saves/calls to the Google Sheet.
- Render counts these itself every 5 minutes and saves them in the settings every 30 minutes, so a restart or sleep does not reset the month, and the Mac site shows the same numbers.
