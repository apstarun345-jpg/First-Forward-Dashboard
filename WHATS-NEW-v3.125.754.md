# What's new in v3.125.754

- Faster opening on this device: the site opens straight away with the last login check kept here (same user, under 12 hours old) and confirms with the server in the background. If the session has ended, the login screen comes up; if your access changed, the page redraws with the new access.
- Pages open ahead: resting the mouse on a sidebar link (or touching it on a phone) starts loading that page, so the click opens it sooner.
- Fewer server restarts in the daytime: the night-only jobs (sheet answers save, profile pack, dispatch ledger rebuild) no longer run again after a daytime restart, and missing-snapshot saves wait for free memory in the daytime.
- Tag Request courier: starts blank on every new request and stays blank until you pick one (the last chosen courier is no longer filled in by itself). "By BUS" is always in the courier list and cannot be removed from Settings.
