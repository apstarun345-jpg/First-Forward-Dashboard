# v3.125.662

- Home "Sheets — last data update": opens instantly. The server returns the saved answer at once and refreshes it in the background, instead of making the page wait 10-40 seconds for the live check.
- Each sheet's last good time (EIR, StockDataa, GV Master, Tag Assignment) is saved in settings and survives restarts. When a sheet answers slowly or not at all, its last known time is shown.
- The red "Could not read this sheet" message is removed. If no time is known yet, the card shows "Checking the sheet…" until it answers.
