# v3.125.909 — Tag Request: Material and Biometric approved item-wise

- The admin detail panel now shows every item the agent asked for, not only FASTag. A request with FASTag + Umbrella used to hide the umbrella.
- New summary cards at the top: FASTag, Material, Biometric, with the status of each.
- Material section: each item with the asked qty, a −/+ send qty and Approve / Hold / Reject.
- Biometric section: device name, asked count, −/+ send count, a serial number box per device, and Approve / Hold / Reject.
- "Last material" / "Last device" line from earlier requests of the same agent.
- The Approve button names everything that goes, e.g. "✓ Approve 50 tags + 2 Umbrella". Held or rejected items are listed next to it and are left out of the label and the sheet.
- The request list shows Material and Biometric chips under the FASTag classes.
- What the agent asked is kept safely in the request (itemAsked), so changing the qty never loses the original.
