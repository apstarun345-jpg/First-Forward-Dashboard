# v3.125.977 — WhatsApp bot: suggested replies

- New admin-only `/api/bot/draft`: for a message Tarun received, Gemini writes the reply he would send, in his own style (learned from his recent replies that the bot sends along), and says whether a reply is needed at all.
- If the message asks for business data (an ID, VRN, tag, stock or issuance), the real dashboard answer is fetched first and given to the draft as facts, so no numbers are invented.
- Nothing is sent from the server: the bot shows the draft to Tarun and sends only after he confirms.
