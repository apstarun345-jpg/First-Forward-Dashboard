# v3.125.938 — Chassis Tag Auto Closure import

- New server job: reads the daily IDFC "Chassis Tag Auto Closure Report" mails, downloads each CSV while its link is still valid, and keeps the last 95 days.
- Date-time columns are split into separate Date and Time columns; a "Report Date" column is added.
- The data is mirrored to the "Chassis Auto Closer Report" Google Sheet every day after 12:00 IST (and once right after a deploy to backfill).
- Admin API: GET /api/chassis, POST /api/chassis/run.
