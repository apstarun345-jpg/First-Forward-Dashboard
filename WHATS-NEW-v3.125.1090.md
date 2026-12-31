# What's new in v3.125.1090

## Warning before approving
- A pending request whose agent's last parcel was delivered but has sold nothing for 7+ days shows a **No sale since last parcel** badge in Tag Requests, with the request number and the day it was sent.
- Approve (one, from the panel, or several at once) asks once: "… no tag has been sold since. Approve anyway?"

## When the stock runs out
- Once a day the site works out how many days each stock lasts at the pace of the last 7 finished days, for FF and GV, with **VC4 + VC20 as one stock** and VC5+ apart.
- Stock page → Days of stock left now also shows **"runs out around <date>"** for each.
- A stock with under 10 days left comes as an alert (robot, phone) once a day.

## A parcel that came back
- A request whose parcel is "Coming back" gets a **Send again** button (list and panel). It opens the form with the same agent, mobile, address, PIN and quantities, and a note saying which request came back. Check it and send.
- The return alert and the robot now point to this button.
