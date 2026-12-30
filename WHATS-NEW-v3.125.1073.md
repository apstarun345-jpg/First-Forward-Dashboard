# What's new in v3.125.1073

## Master Search: Last dispatch finds more, and says who it went to
- **Agent profile (FF and GV):** the dispatch sheets are now searched by the agent's name **and** by the agent's IDs. The IDs are found from the name in Sheet4 (Agent master), StockDataa and Tag Assignment, so a parcel written in the sheet under the ID only (or under a slightly different name) is found too. A name shared by several agents is not used this way, so nobody else's parcel shows up.
- **TL profile (FF and GV):** the box now shows the dispatches of the TL **and of every agent in the team** (agents from StockDataa / Tag Assignment and Sheet4), one row per agent per day, newest first, up to 15. The box title says "TL and N agents of the team".
- Every dispatch now says **who it was sent to**: the agent's name and ID under the date, in the same aligned table (Date · sent to, Class, Dispatched, Issued, In stock).
- "Click to see all" also has a new column **Sent to (agent · ID)**.
