# v3.125.926 — Inventory Reconciliation: mobiles from Sheet4, table CSV

- Mobile numbers now also come from the Agent master (Sheet4, mobile column), which has a number for nearly every agent. The address list is still used first where it has one.
- Status this month also looks up the agent's other IDs from Sheet4 (New ID / Agent ID / Assistant ID), so an agent whose stock file ID differs from the issuance ID is no longer shown as "no issuance on record".
- New **⬇ CSV** button on the agent-wise / TL-wise table: every row that matches the current filters (search, TL/agent picked, tag age, status, minimum tags), with channel, agent, ID, type, TL, mobile, status, last issuance, days since, tags by age and total. The file is named "Inventory Reconciliation - Agents - <filters> - <date>.csv".
