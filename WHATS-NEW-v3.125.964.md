# v3.125.964 — WhatsApp bot understands plain Hinglish

- New admin-only endpoint `/api/bot/ask?text=…`: the WhatsApp bot sends Tarun's message as typed (e.g. "APS013441 is id ka issuance", "aaj kitne lage", "rahul ka pichhle mahine ka issuance", "RJ14AB1234 ka status") and gets a ready Hinglish answer.
- Understanding uses Gemini (server GEMINI_API_KEY) with a rule-based fallback, so it works even if Gemini is down.
- New `/api/bot/issuance`: issuance for an agent ID, agent name, TL team, or overall, for any period up to 62 days — GV (ApnaPayment API) + FF (EIR), split by VC4 / VC20 / VC5+, with today/yesterday and day-wise counts.
- Bank complaints can be asked by agent, TL or period.
