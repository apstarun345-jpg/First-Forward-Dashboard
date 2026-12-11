# v3.125.841

- **Tag Request bulk status no longer gets stuck:** after Approve / Dispatch / Set status the "4 / 4 · Done" box closes at once — the rows already show the new status. The server now waits at most 4 s for the storage save (it carries on in the background and the page re-checks in a minute); before it could wait up to 40 s, and longer while the server was busy. If the server refuses, the old status comes back with a message.
