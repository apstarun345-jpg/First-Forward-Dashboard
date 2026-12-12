# v3.125.850 — Agent's last dispatch in the Admin inbox

- Detail panel has a new **"🕘 Is agent ki pichhli requests"** block: last dispatch (how many days ago, date, tags, courier), and the agent's earlier requests (request date, number, tags, status, dispatch date, courier), with the total tags dispatched.
- If the last dispatch was within 7 days and this request is still pending/approved, the block turns orange ("itni jaldi dobara request?") and the row in the list gets a "🔁 3d pehle bheja" badge — repeat requests are easy to catch.
- The server now saves the exact dispatch time (`dispatchedAt`). Older requests show their last-update date with a "~" mark.
- Agents are matched by channel + agent ID (name when there is no ID); the same key is used for "unique agents" under a priority filter.
