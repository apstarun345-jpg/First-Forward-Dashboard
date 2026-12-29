# v3.125.1066: courier status and tracking number in Tag Request

**Tag Requests (admin):** every dispatched request has a line with the courier, the status and the tracking number, with Copy and Track. The detail panel shows everything: name, mobile, courier, tracking number, day sent, place, how it was found and when it was last checked. "Copy full details" copies all of it as text, "WhatsApp agent" opens a chat with the text filled in.

**My requests and Status (employee link):** the same parcel in each request card: name, mobile, courier, status, tracking number, day sent, Track and Copy details. No address is shown.

**How a parcel is found:** the agent's mobile number is looked up in both courier sheets (DTDC Gokul Nagar and Trackon Packets). A parcel older than the request is never shown. When the sheet row has no mobile number, first name and pincode are used, and only when one agent fits. Two parcels of the same day are both shown.

**Status:** On the way, Out for delivery, Delivered, Returned, Stuck (5 days or more), Not in the courier sheet yet. If the sheets do not have a parcel, the admin can type the tracking number in the request.

**Also:** the old DTDC tracking link no longer worked and is replaced. The CSV has courier, tracking number, status and day sent. "Meri requests" is now "My requests".

The courier sheets are only read, never written.
