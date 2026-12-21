# v3.125.973 — WhatsApp bot: rankings, files, charts, reminders, voice

New questions the bot understands (admin only):
- Top / bottom agents for any period ("is mahine ke top 10", "sabse kam lagane wale"), optional class.
- Agents with stock who issued 0 ("kal kisne 0 lagaye"), with the full list as a file.
- TL ranking by team issuance ("kaunse TL ki team sabse aage hai").
- Stock run-out forecast from the last 14 days' speed ("kis agent ka stock 3 din me khatam hoga").
- Compare two agents/TLs ("APS013441 vs APS010008").
- Agent profile with mobile number and this month's issuance.
- Files: TL-wise / agent-wise / 0-issuance report as an Excel-ready CSV.
- Chart data for issuance trends (the bot draws the picture).
- Pending tag requests list (approve / reject from WhatsApp uses the existing admin status action).
- Reminder list: active agents whose stock is now 0, with mobile numbers — the bot sends only after Tarun replies "haan bhejo".
- Voice notes: `/api/bot/voice` turns a Hinglish voice note into text (Gemini) and answers it.
