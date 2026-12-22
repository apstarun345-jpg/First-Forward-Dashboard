# v3.125.983 — requests from the Mac copy reach the live site

- A new tag request made on the admin's own copy of the site is sent to the live site within about 15 seconds and shows there as Pending.
- Each request is sent once and tried again until the live site has saved it. Requests that are already here are never changed.
- The two sites recognise each other by a signature. No password or key is sent.
