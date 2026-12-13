# v3.125.860 — Agent snapshot sync no longer starts on top of a restart

- On 13 Dec 07:01 IST the memory guard restarted the server once during the morning rush. After that restart, the nightly agent-snapshot sync (~150 MB) started straight away, on top of the boot warm-up, and pushed memory over the limit 3 more times (07:03, 07:06, 07:08).
- Boot now only loads the saved agent snapshot. The sync runs through the one-at-a-time memory queue, only after 10 minutes of uptime, never in crash-loop safe mode, and only while memory is low.
- When the 02:00 IST sync is postponed for memory, it now really retries every 10 minutes that night (before, it waited for the next restart).
