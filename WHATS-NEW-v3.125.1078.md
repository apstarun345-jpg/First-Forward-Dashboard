# What's new in v3.125.1078

## Last dispatch: the newest parcel shows the same day
- Found with Aman Rathore: the sheet has a dispatch on 29 Dec 2026, but Master Search still showed 17 Nov. The "Last dispatch" summary was only rebuilt once a night (and the Mac kept it for days).
- Now the summary is rebuilt from every fresh read of the dispatch sheets. The Mac reads them every 10 minutes, so a new row in the sheet shows in Master Search within minutes.
- The name written with a small spelling mistake in the sheet ("AMAN RATHOE") is still found through the agent ID (8142005).

## Dispatch cards: whom it went to and the sheet's result
- Every dispatch card now has a line under the date with the **agent name and ID** it was sent to, so a TL sees which agent of the team got each parcel.
- Beside each class, the **RESULT** from the dispatch sheet is shown (for example DONE in green; anything else in amber). For GV, which has no RESULT column, the Tag Mapping status is used.
- "Click to see all" also shows the result after each barcode range.
