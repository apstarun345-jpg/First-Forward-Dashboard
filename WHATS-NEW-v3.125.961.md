# v3.125.961 — Bank complaints sheet (auto)

- The chassis Google Sheet's **Bank complaints** tab now updates by itself: every 30 minutes the server checks the bank POS complaint mails (Agents Complaints Summary, from 1 Oct 2026) and rewrites the tab when anything changed — new cases, bank deductions, your mail replies.
- One row per case: Month, Date, Complaint No, Channel, Agent ID / Name, TL, BC, VRN, Tag ID, Issue, Extra amount, Deducted by Bank, Status, Closed On, mail link, plus a TOTAL row.
