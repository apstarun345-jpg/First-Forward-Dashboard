# v3.125.655

- Full report download: the saved EIR day cache now keeps each day's data signature in the durable snapshot. Before this, the last 3 days were treated as invalid after every restart, so every click fell back to the slow Google path (30-90 seconds) and could return partial data.
- After a restart the server restores the snapshot and then immediately fills any missing days in the background.
- A morning job (06:30 IST onward) saves yesterday's EIR rows every day, so the report is instant afterwards.
- The report now waits up to 60 seconds for the stock list (was 25 seconds) before building without it.
