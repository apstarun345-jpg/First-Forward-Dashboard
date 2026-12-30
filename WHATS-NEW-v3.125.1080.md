# What's new in v3.125.1080

## FF dispatch now comes from the main IDFC Stock Sheet
- Found with Aman Rathore: his last dispatch (29 Dec 2026, 125 VC4, done) is in the main **IDFC Stock Sheet**, but the site was reading another tab (FF Stock Sheet, Sheet11), where that barcode range is written under a different name on 27 Dec. So Master Search showed 17 Nov.
- The main IDFC Stock Sheet is not shared by link, so Google refused the site's normal read. A dispatch sheet like that is now read through the Apps Script, which uses the owner's own access. No sharing is needed.
- The FF dispatch source is switched to the main IDFC Stock Sheet (Sheet11 is turned off), so every agent's and TL's last dispatch comes from the main sheet.
