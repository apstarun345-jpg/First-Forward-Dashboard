# What's new in v3.125.794

- Tag Request → Google Sheet: Biometric Device and Material can now go to their own sheet tab (Settings → Tag Request → new card "Biometric & Material — separate sheet tabs"). Own sheet link, or leave the link empty to use the FASTag sheet in a different tab. FASTag stays in its tab; a request with FASTag + a device goes to both.
- The Biometric / Material tab gets one row per request: Date, Request ID, Agent, Agent ID, Channel (First Forward / GV Partner), TL, Item, Qty, device / material details, agent mobile / address / pincode, courier, status.
- The request form now asks the quantity for Biometric devices and Material (admin can edit it too).
- Duplicate-proof: the tab is read first by Request ID; if it cannot be read, nothing is written and it retries.
