# What's new in v3.125.1089

## Tags lying with an agent (Tag Request + robot)
- Once a day after 10 AM the site checks each delivered parcel. If the agent has not sold a single tag in the 7+ days since the parcel was sent, the robot and the phone say so once per parcel, with the TL whose team has the most.
- The Tag Request courier bar gets a **No sale 7+ days** filter that lists those requests.

## Follow-up message for stuck parcels
- When parcels are stuck 5+ days, the courier bar shows **Follow-up message**. It writes one ready message per courier sheet (Trackon / DTDC) with the AWB, the day it was sent and the agent and PIN. **Copy message** copies it to paste into WhatsApp or mail.

## Regular agents at 0 for 3 days (robot + optional TL mail)
- Once a day: agents who sold 5+ tags in the two weeks before but none in the last 3 days of issuance, grouped by TL, as an admin alert. The robot names only the TL with the most.
- Settings → Features → **Mail each TL the agents at 0 for 3 days** sends each TL their own list (from the TL email in the Agent master). It is **off** until you turn it on, and only the Render site sends it, so a TL never gets the mail twice.
