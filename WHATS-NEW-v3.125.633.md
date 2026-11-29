# v3.125.633 — Tag Request: faster, smarter, with notifications

- **Quantity entry:** − / + steppers on every class, +10 / +25 / +50 chips, and a **Use suggested** button that fills all classes from stock and daily run-rate.
- **Success screen:** large Request ID with copy, a status timeline (Submitted → Pending → Approved → Dispatched), WhatsApp share and New request.
- **Employee notifications (no login):** after submitting, an employee can tap "Notify me" and gets a phone or browser notification when the admin approves, dispatches or rejects the request.
- **Admin notifications:** in-app, web push and the Telegram robot now also announce requests that stay Pending for more than 3 hours.
- **Draft banner:** an unfinished form is restored with a clear "Draft restored — Keep / Start fresh" banner.
- **Fast loading:** the agents snapshot is compressed once on the server and served with an ETag (repeat opens are a 304). Any admin session refreshes a stale snapshot quietly in the background, and a daily warning is sent if it is more than 30 hours old.
