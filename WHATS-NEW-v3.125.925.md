# v3.125.925 — Inventory Reconciliation: mobile and activity in the agent / TL table

- Two new columns in the agent-wise / TL-wise stock table:
  - **Mobile** — from the agent address list (tap to call). Shown to users who may see contacts.
  - **Status this month** — from the issuance record: **Active** (issued this month), **Inactive this month** (last issuance last month), **Inactive 2 months**, **Inactive 3+ months** (or no issuance on record), with the last issuance date and how many days ago. A TL row shows its latest agent issuance and how many of its agents are active.
- New **Status** filter next to the Tag age chips, so you can see, for example, agents inactive for 3+ months together with their 6 m + tags.
- FF issuance comes in a day late (T+1), so early on the 1st of a month an FF agent can show as inactive until that day's data arrives.
