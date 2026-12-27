# v3.125.1046 — private talk with the Telegram bot

- Settings → Telegram → "Private talk with the bot": connect your Telegram with a one-time link, then write or speak to the bot in your own chat. It answers from the site's data: issuance, stock, top agents, team leaders, stock running out, complaints, tag status, pending requests and CSV reports.
- Free talk works too (Google Gemini, free plan). It remembers the last few messages, so "uska stock" is understood. Figures come only from the site's data.
- Only connected admins get an answer, and only in a private chat. Other people of the same bot see nothing; groups are never answered.
- When another program already receives the messages of the bot, nothing is changed. A bot of its own can be used with TELEGRAM_CHAT_BOT_TOKEN in Render.
- Telegram alerts and scheduled reports keep their settings; nothing new is sent by itself.
- GV agents are found by name, not only by ID. Several people of one name are offered as buttons.
