# What's new in v3.125.1087

## Tag Request: courier status of the parcels (admin)
- A new **Courier** bar above the request list counts the parcels found in the Trackon and DTDC sheets: **Delivered · On the way · Stuck 5+ days · Coming back · Not in the sheet yet**. Each count is a filter, and **All couriers / Trackon / DTDC** narrows it to one courier. It also shows when the sheets were last read.
- Works in both the inbox view and the table view.

## Alerts that come by themselves (robot card, voice and phone)
- **Parcel coming back:** when a request's parcel turns "coming back" in a courier sheet, the robot says whose parcel it is and which courier ("बॉस, … का पार्सल वापस आ रहा है"). Each parcel is told once.
- **Mac:** a sheet that is really red for 15 minutes, and a toll import late by 36 hours, are told once a day with a link to Data Status.

## Steadier Apps Script reads
- Whole-tab reads through the Apps Script (dispatch sheet, courier sheets, toll log, tag sheet scan) now run two at a time, so they stop pushing each other past their time limit. Time spent waiting in the queue does not count toward a read's own limit.

## Removed
- The WhatsApp reader (Chrome extension, its key and the reader drawer in Tag Request). Requests it made earlier keep their "WhatsApp" label.
