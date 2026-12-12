# v3.125.853 — Agent ID asked when the agent is not in the data

- **Tag Request form:** when the agent / TL name is not found in the data, or the agent is found but has no Agent ID (for example GV agents booked under the master account), a new **🆔 Agent ID \*** box appears under the name. The request cannot be sent without it, and the ID goes into the sheet's Agent ID column.
- **Clear hint:** the search label and placeholder now say "Enter Agent ID — don't enter User ID / User code".
- **Why some IDs were missing in the sheet:** 40 of 268 requests had no Agent ID — mostly agents whose record in the data carries no ID (only 4 were brand-new agents). Those now require the ID to be typed.
