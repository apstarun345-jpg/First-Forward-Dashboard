# v3.125.1047 — the Telegram bot asks with buttons, answers with coloured tables and sends Excel and PDF

- "Hii" opens a menu with ten choices: issuance, stock, payout, dispatch priority, not working, top and bottom, NPCI tag status, find an agent or TL, files, pending requests. Press a button or type its number.
- The bot asks what is missing: which time or month, which class, whose; then class-wise, agent-wise, TL-wise or day-wise, FF, GV or both.
- Answers are coloured tables as pictures: everything in the middle of its column, one colour per class, totals in their own row. Long lists have a button for the next names.
- Every list can be downloaded as Excel and as PDF.
- Payout: month, all payees, paid, on hold, in process, and the statement of one agent or TL.
- Much faster: the figures of two months and the stock are kept ready in the server's memory and read again every ten minutes. Buttons and plain questions do not go through the AI any more.
- When a sheet did not load, the bot says that the figures are incomplete, without technical words.
