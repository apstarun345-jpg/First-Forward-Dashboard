# v3.125.1065 — Sheet Guard

The site now watches every sheet it lives on, all day, and the robot tells when something is wrong. New page: **Management → Sheet Guard**.

**Every sheet in one list:** EIR, StockDataa, GV Master, Tag Assignment, Tag In Hand, Bank complaints, Chassis closures, Toll Tags, the dispatch sheets, Tag Requests, the agent master (Sheet4) and both payout sheets. For each: is it up to date, up to which day, and what is wrong. Found by itself: not updated today, empty, suddenly much less data, a report that did not come, a missing month tab, an approved request that is not in the sheet, a sheet that cannot be read.

**Both courier sheets (Trackon Packets, APS 796 Gokul Nagar):** the tab of the current month is found by itself, also in a new month. The page shows how many parcels were sent, delivered, are on the way, out for delivery, coming back or have no status, and lists

- parcels on the way for 5 days or more,
- rows to correct: a status that is no status, a tracking number that stands twice, a wrong date,
- parcels sent on the site that stand in no courier sheet.

Search by name, mobile, pincode or tracking number, and Excel.

**The robot:** tells each trouble once a day, three or more together, and says when a sheet is fine again. Ask: "sab sheet theek hai kya", "kaunse parcel atke hain", "Raju ka parcel kahan hai".

The guard only reads. It never writes to a sheet.
