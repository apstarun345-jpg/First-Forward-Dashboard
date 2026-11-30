# v3.125.657

- Home "EIR" freshness card: it no longer shows "Could not read this sheet". The server now checks the EIR sheet through Apps Script (last row, a few seconds) instead of the heavy Google count/max query that took 40-65 seconds and often failed.
- If the live read still fails, the card shows when the server last saw new EIR rows.
- This also fixes the "new EIR data arrived" trigger, so the Full report cache refreshes as soon as new rows come in.
