# v3.125.1048 — GV figures are in the Telegram bot

- GV issuance of the bot now comes from the GV Master sheet, read together in one go. Before, it was asked from the GV service one day at a time, and when that failed the bot showed no GV figures and said nothing.
- GV classes are shown one by one (VC5, VC7, VC12 …), also for new rows that only carry the class code.
- A GV agent whose new rows have no team leader yet gets the team leader from older rows or from the stock sheet.
- When GV does not load, the bot says so and tries again soon.
- "gv", "aaj ki gv issuance", "gv stock agent wise", "november gv tl wise" and "gv dispatch priority" can be typed or spoken in one line. Before, "gv" was taken for the name of an agent.
