# What's new in v3.125.1105

- Tag Requests: an agent with a GV ID (APS00001, 000222 …) is always treated as GV, so the approved entry goes to the GV sheet and tab chosen in Settings. Requests that came by WhatsApp were marked FF and went to the FF sheet.
- Tag Requests: the list no longer flickers. Only the rows that really changed are drawn again, a late answer never puts an old status back, and new sheet data does not redraw this page.
- Tag Requests: a request is shown once, and a row says "Possible double of #…" when the same agent and class are already in another open request or one sent in the last 7 days, even if the agent ID was typed wrong.
