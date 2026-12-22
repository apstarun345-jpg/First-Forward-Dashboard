# v3.125.982 — approve from the Google Sheet

- Every 2 minutes the site looks for waiting tag requests that are already in the Google Sheet, because they were approved on the other copy of the site.
- Such a request becomes Approved here with the quantities from the sheet. No second sheet entry is written.
- The request number, the agent and the date must all match. A request that the admin moved back to Pending stays Pending.
