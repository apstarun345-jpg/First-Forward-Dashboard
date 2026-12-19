# v3.125.946 — Tag In Hand in the Google Sheet + PDF send

- The Chassis sheet gets a "Tag In Hand" tab with every Tag In Hand mail of the current month (Report Date, VRN, Tag ID, Reason, Issue Date, Agent ID, Agent Name, Distributor, Channel). It refreshes every 5 minutes; the mail check now runs every 10 minutes.
- New "TIH Send" tab: the same rows with formulas that bring TL ID, TL Name and emails from the Agent Details sheet (Sheet4 and TL_Email_Pivot via an "Agent Master" helper tab). TL name containing "APS" → sent to each agent; otherwise one mail per TL with all of its agents.
- Tick "Send" on rows (or "Send all pending") → within 5 minutes each TL / agent gets one email with a PDF of their rows, and the Status column shows "Sent ✓ date → email".
- Admin API POST /api/tih/sheet (test email sends one TL PDF to that address only).
