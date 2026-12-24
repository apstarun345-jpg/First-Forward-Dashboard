# v3.125.1023 — No tag request lost or doubled while the site is being updated

- Every new request is also written to a small record of its own within seconds. A starting server reads it several times, so a request that reached the server before is taken over.
- The Mac copy asks the live site which requests are there: a doubled one is dropped, a lost one is given back, and the request numbers are the same on both sites.
- Tag Request: the agent numbers (stock cover, run rate) are built again when the new EIR / stock rows of the day have come; before, a list built early in the morning stayed until the next day.
