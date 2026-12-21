# v3.125.971 — WhatsApp bot: faster, lighter on memory

- Clear questions (stock, issuance, tag, complaints, report, an ID) are understood by the built-in rules; Gemini is used only for unclear ones — saves 1–3 s per question.
- GV issuance for the bot comes from a small per-day copy (tag, agent, TL, class only). Past days stay cached for 12 h, today for 1 min.
- Old days fetched only for the bot are dropped from the raw GV API cache, so long trends no longer fill memory.
- GV days are fetched 3 at a time, and GV + FF run together instead of one after the other.
- This month and last month are pre-loaded 10 min after start and every 6 h, so the first question is quick too.
