# v3.125.912 — Compare with an old report, rebuilt

- New rule: a tag that is in the old report but not in today's stock counts as **Issued**. Nothing else is looked up, so the numbers always add up: old = still in stock + issued.
- Cards: In old report, Still in stock, Issued (with %), New since report.
- A bar showing old → still / issued, an age-wise table (age on the old report date: in old, still, issued, % issued, aged into an older bucket) and an "Issued tags kitne purane the" chart.
- TL-wise table with issued tags split by age (< 1 m … 6 m +). Click a TL to see its agents.
- Agent-wise table with the same columns. "Tags ▾" opens that agent's issued barcodes: barcode, tag ID, class, allocated date, age and bucket.
- Search box with a TL / agent dropdown to see only that TL or agent; ✕ clears it.
- Downloads: "Issued tags · CSV" (every issued barcode with channel, TL, agent, tag ID, class, allocated date, age, bucket, report date) and "Agent-wise · CSV". Both follow the TL / agent selected.
- The result stays on screen when the page refreshes its data.
