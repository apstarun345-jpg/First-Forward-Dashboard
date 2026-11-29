# v3.125.640

- Tag Needs Agents: fixed the all-zero counts (the priority was calculated from the wrong record shape).
- Now shows only High and Medium priority agents (High = Urgent + High), with agent name, agent ID, TL, channel, stock, cover and suggested qty.
- Search and sort controls removed; list is always ordered High first, then lowest cover.
- Data comes from the nightly agents snapshot, so the tab opens instantly without a heavy sheet load.
