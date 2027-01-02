# What's new in v3.125.1119

- Master Search: the pie charts are in month order: this month, last month, before last, stock.
- Issuance by month and the 12-month bars now go back further than the sheet. First Forward months that are no longer there tag by tag take their totals from the payout sheet (marked "Payout sheet"), GV months from the GV API (marked "GV API"). A month that the site has tag by tag always comes first, so these totals leave the 12 months by themselves as new months are saved.
- Until July 2026 the payout sheet has VC4 and VC20 in one number, so those cards show "VC4/20".
- On the Mac, GV months are saved tag by tag from the GV API, and the running month is saved every night as well.
- Fixed: the issuance archive on the Mac had wrong TL names, so a TL would have lost a month once the sheet dropped it. The archive is now made from the tag-level rows, and the saved months are made again by themselves.
- Data Status (Mac) lists the months that have totals.
