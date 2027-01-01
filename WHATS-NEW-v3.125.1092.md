# What's new in v3.125.1092

## Which courier works best (Tag Request, admin)
- **Courier report** in the courier bar: for each courier (DTDC, Delhivery via Trackon, India Post via Trackon …) the parcels sent in the last two months, the share delivered (of parcels sent 7+ days ago), coming back, stuck 5+ days, and the average days to deliver.
- **By area** (first 3 digits of the PIN, with the place): each courier's record there and which one to use when two or more have sent parcels there.
- **Dispatch:** under the courier box the site now says which courier did best for that PIN.
- The courier sheets do not have the day a parcel arrived, so the site now notes it itself each time it reads the sheets. The average days fill in from today.

## New agents (AI Business Analyst → New agents)
- Every new FF and GV agent with where they stand: first request (number, day, tags) → dispatched (day, courier, AWB) → delivered → first tag (day, and days after delivery) → tags so far.
- Filters: FF / GV, Needs a push (delivered with no sale, stuck, coming back), On the way, Selling. Totals at the top, including the average days from parcel to first tag.
- No new alert was added: a delivered parcel with no sale for 7 days is already told by the existing alert.
