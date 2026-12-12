# v3.125.858 — Phone layout: cards and text fit the screen

- **Agent profile KPI boxes.** A later style forced 4 columns on every screen, so on a phone each box was about 80px wide and the numbers and labels wrapped out of line. Phones now show 2 columns on wider phones and tablets, and 1 column on normal phones.
- **Cards cut off on the right.** Several card grids (Radar, KPI detail, profile details, Settings, Campaign templates, Tag request list, Range config, Notify routes, Dispatch slip, Approvals) asked for a column 300–360px wide, which is wider than a phone card. Those columns now shrink to the screen width on phones.
- **Trend sparkline rows** no longer push the value off the right edge on small phones.
- **Name hover card** stays inside the screen.
- **Long titles** in card and page headers wrap instead of overflowing.
- **Desktop does not change.** All new rules sit in mobile-polish.css, apply only to phones and the installed app (html.mobile-ui), and load after every other stylesheet so no later layer can undo them.
