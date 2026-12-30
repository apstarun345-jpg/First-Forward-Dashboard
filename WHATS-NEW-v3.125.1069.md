# What's new in v3.125.1069

## NPCI: card stage and both exception codes, shown properly
- **Tag Tracker → NPCI status** now has three new columns: `tagDetails_cardStage`, `tagDetails_npci_ExcCode` and `npci_ExcCode`. They are in the Excel download too.
- **NPCI Status page:** when NPCI sends no exception code, the status now shows the card stage (for example "Hotlisted by Operation") instead of "Blank (NPCI gave no status)". The same goes for the status chips, filters, Last 5 checks, Telegram and the Tag Tracker status pill.
- Card stage is shown as a coloured label in the table, like the two codes.
- The PDF now has all three: cardStage, tagDetails_npci_ExcCode and npci_ExcCode.
- The three fields are read even if NPCI changes the spelling or case of the field name, and number codes are turned into names (01 Hotlist, 02 Exempted, 03 Low Balance, 04 Invalid Carriage, 05 Blacklist, 06 Closed/Replaced).
- When NPCI sends one tag in each list but the tag IDs do not match exactly, the details are still joined.
- A hotlisted tag is no longer picked as the "current" tag when the vehicle has another usable tag.
