# v3.125.966 — WhatsApp bot: menus, trends, class filters

- When a question is open-ended, the bot asks first with a numbered menu: issuance → Today / Yesterday / This month (date-wise) / Last month / Last 7 days / 3-month trend; stock → All classes / VC4 / VC20 / VC5+. Reply with the number.
- Month-wise trend (up to 3 months): each month's total, class split, % change vs the previous month, and an expected total for the current month.
- Date-wise lists, average per day and best day for any range.
- Class filter for issuance and stock ("APS013441 ka VC4 issuance", "sabka VC5+ stock").
- Overall stock ("sabka stock"): FF (StockDataa) + GV (Tag Assignment), class-wise.
- Overall issuance no longer double-counts GV rows that EIR records under the GV master ID.
