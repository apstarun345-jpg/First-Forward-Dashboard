# What's new in v3.125.1085

## Data Status: Ready when a good copy is in use
- **FF · IDFC Stock Sheet "Problem":** one read through the Apps Script took too long while other jobs used it. The site kept the copy it had (28,000 rows), but the row still showed red. A read that fails while a good copy is in use now shows **Ready**, with the note "Using the copy from HH:MM · the last read did not finish, trying again by itself". Only a sheet that cannot be opened at all (moved or not shared) stays red.
- **Fewer slow reads:** the Last dispatch summary now uses the rows the dispatch index read minutes earlier. Before, it read the same 28,000-row tab a second time.
- **EIR issuance days "Problem":** after every restart it showed "Could not be read" for 10 minutes. That was a Render memory guard, not a real error. On the Mac the guard is relaxed, "retrying soon" shows as Saving, and the EIR days kept on the Mac's disk count as a good copy.
