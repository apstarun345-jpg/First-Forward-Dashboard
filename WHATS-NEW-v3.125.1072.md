# What's new in v3.125.1072

## Data Status page (Mac site only)
- New page **Management → Data Status**, shown only on the Mac site, for admins.
- One table of every sheet the Mac site and the robot use, in groups: main sheets (EIR, StockDataa, Tag Assignment, GV Master), dispatch sheets, courier sheets (Trackon, DTDC), other sheets (Toll Tags, Chassis Tag Closure) and the data worked out on the Mac (stock ageing, courier status of requests, EIR issuance days, KYC ratio and GV totals, issue time pattern, working pattern, Tag Needs Agents).
- For each one: which pages and the robot use it, when the sheet last changed, when the Mac last read it, rows, the status now in plain words (Ready / Getting ready / Problem), whether a copy is kept on the Mac, the next automatic check, and a Refresh button.
- At the top: when the Mac was opened today, how many are ready, a progress bar, and the oldest sheet. Filters for Ready / Getting ready / Problem / Used by the robot, and a search box.
- Problems are written in plain words ("Google did not answer · trying again by itself"), never as technical errors.

## A data light on every Mac page
- Under the menu's data line: "Getting data ready · 9 of 17", "All data ready · 10:14 am" or "1 sheet has a problem". Tap it to open Data Status.

## Everything gets ready when the Mac opens
- A few seconds after the Mac site starts, the dispatch sheets, both courier sheets and the stock ageing start loading together in the background (EIR, StockDataa and GV Master already did). Meanwhile pages answer from the copies kept on the Mac.
- The courier sheets are now kept fresh by themselves every few minutes, not only when a request list is opened.

## Tracking on My requests and Tag Requests
- Why it showed sometimes and not other times: the page asked before the courier sheets had been read, showed "—", and stopped asking after 3 minutes.
- Now, while the sheets are being read, the courier cells say "Checking courier sheets…", and the page keeps asking every 20 seconds (up to 20 minutes) until the tracking is there.
- When a recent dispatch is really not in either courier sheet, it says "Not in the courier sheets yet" with the time of the last check, instead of "—".
