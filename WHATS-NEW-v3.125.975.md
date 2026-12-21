# v3.125.975 — WhatsApp bot: group-wise data

- `/api/bot/ask` takes an optional `tl` (a TL / partner name). With it, overall questions answer for that team only: issuance, stock, chart and complaints become the TL's team, and top / bottom, 0-issuance, TL ranking, stock run-out and Excel files are filtered to agents under that TL.
- New `/api/bot/tls`: the list of TL names (from current stock), so the bot can match a WhatsApp group's name (e.g. "Toccopay") to its TL automatically.
