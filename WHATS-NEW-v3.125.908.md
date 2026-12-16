# v3.125.908

Master Search — IDFC payout box no longer hangs on "Loading payout…":

- The payout copy now starts loading as soon as Master Search opens, so the first search shows payout at once (after that it comes from the browser's own copy, instantly).
- A request the server never answers is cut after 45 s and tried again, instead of leaving the box on "Loading payout…" for good.
- Right after a server restart the box says the server is preparing payout data (takes 1–2 min) and keeps waiting by itself, instead of giving up after a minute.
- The server now prepares its payout copy 8 s after a restart (was 45 s).
