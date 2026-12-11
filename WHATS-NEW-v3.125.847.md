# v3.125.847 — Payout payslip (PDF) and Excel fixes

## Opening balance
- Checked against the real APN + FNF data: the APN "TL / agents opening balance" equals last month's FNF closing balance for every payee, so it is the right opening figure.
- PDF net box now adds up on the page: net payable this month + opening balance (last month closing) ± other adjustment (when the sheet's "final with opening" differs) = net incl. opening.
- Agent statements: the opening balance belongs to the payee (TL). It sits on one agent row in the sheet, so an agent's payslip/Excel used to show the TL's whole opening as the agent's own. Now the agent's statement shows opening 0 and a note "Opening balance is kept at payee (TL) level" with the payee's figure.
- "TL + agents sum (w/o opening)" is repeated on every row of a payee — it was 0 in the PDF and multiplied in the Excel total. Now it is taken once.
- Excel month sheet totals now include every row (the TL's opening can sit on an inactive row and was dropped from the total).
- PDF month-wise summary has Opening and Net incl. opening columns.

## Layout
- Long names and values no longer overlap their labels — they shrink a little, then wrap onto the next line.
- Table cells wrap instead of being cut with "…" (agent names, status, UTR); headers wrap without splitting words; rows grow to fit.
- Wider name column in the agent breakdown table.
- The company name in the page header shrinks if needed so it never runs into the page title.
