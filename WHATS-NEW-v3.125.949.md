# v3.125.949 — TIH mails from the sheet's own Apps Script

- New google-apps-script/TIH_SEND.gs, to paste into the Chassis sheet (Extensions → Apps Script). It adds a "📤 TIH Send" menu: Refresh rows, Send ticked rows, Send all pending, Test, and auto refresh every 10 minutes.
- Mails and PDFs now go from the Google account that runs the menu, so opening the sheet as tarun.kumawat@apnapayment.com sends from that address.
- The dashboard now only fills the "Tag In Hand" tab; it no longer writes "TIH Send" or sends mails itself, so the two never clash.
