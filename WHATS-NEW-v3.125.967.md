# v3.125.967 — WhatsApp bot: GV stock by unique ID, long questions finish

- GV agent stock now matches the GV unique ID column (APS…) as well as the agent ID column in Tag Assignment.
- Long bot questions (e.g. a 3-month trend) no longer start over when the 45-second guard answers 503: the bot's retry joins the work already running and gets the result.
