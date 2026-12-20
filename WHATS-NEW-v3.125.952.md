# v3.125.952 — Stock vs Issuance: next-days projection

- New Projection switch (Next 15 / 30 / 45 / 60 days, default 30). The projection = tags issued in the last 30 days ÷ 30 × the chosen days, per agent, TL and class.
- Extra tags = stock − projection (not MTD issuance); a minus shows how many tags an agent will be short.
- New KPI "Next 30 days projection"; tables show Last 30 d issued, Next N d projection, Extra after N d and Cover; class strip shows the projection per class.
- Dead stock now means nothing issued in the last 30 days; High stock = stock ≥ 2× projection.
