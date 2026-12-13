# v3.125.884 — Master Search profile: overlap, alignment and duplicate fixes

- Card headers (What to do now, Team health, Agent ranking) sat in a small centred box and bold numbers broke onto their own lines. An old login-screen style for `.v4-card` was hitting the new profile cards; it now applies only on the login screen.
- "Dispatch need" no longer drops to its own double-width row (an old "span 2" rule for `.msp-kpi.k4`). On a phone the last odd KPI card spans the full width and the section tabs scroll in one line.
- No pink: the Growth / Idle stock / Stock 6 months+ cards use the light red tint.
- "N found" chips: the same TL coming from two sheets (one row with ID, one without) is now one result; if two people really share a name, each chip shows its ID.
- Info strip: TL "LAST ACTIVE … team · N tags this month" and agent "worked N of M days" were always 0 (month key compared on 6 characters instead of 7). "TL own stock" showed "—" (the value is an object). TL "LAST DISPATCH" shows the team's latest allocation; it used a helper that did not exist.
- FF·EIR strip: "Last 7 days" counted everything *before* the last 7 days (9,672 for a TL with 1,194 MTD). "Latest day" now shows the newest day that has tags.
- Team health: inactive buckets use the same month logic as the Team tiles (Inactive 1 month / 2 months / 3+ months). Before, nearly everyone landed in "Inactive this month".
- Agent ranking: sorted by tags by default (Score is still a sort chip). DAYS reads the day-wise rows by agent ID or name (many agents showed 0/12 with tags); "—" when no rows. No ▲ for an agent with no tags in either month. Shows the top 10 with "Show all N agents".
- Agent KPIs: "vs Nov same 12 days (0)" hides the 0; Month-end est. compared to the month before last (Oct 188) under the label "Nov full" — now last month's full total with a % sign. Last dispatch shows the date from the search index.
- Dispatch & priority: classes with no need, no stock and nothing to send are hidden.
