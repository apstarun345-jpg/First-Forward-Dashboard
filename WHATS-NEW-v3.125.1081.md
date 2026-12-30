# What's new in v3.125.1081

## WhatsApp reader: tag requests from WhatsApp Web
- A small Chrome extension (folder `whatsapp-reader`) reads the WhatsApp Web chats you choose. It only reads: it never sends, types or clicks anything in WhatsApp.
- A message that asks for tags, like "Ramesh 7004xxxxxx VC4 50, VC5 10" or "Aman Rathore 4 wala 125", becomes a **Pending** tag request with a **WhatsApp** label. The agent is found by ID, mobile number (address book) or a name that belongs to one agent; the address is filled from the address book when known. Approving stays with the admin.
- The robot / notifications tell the admin when a WhatsApp request comes in. Plain chat messages are ignored, and the same message is never made into two requests.
- A message with classes and quantities but no agent is listed as **Needs a look** with the reason.
- **Tag Request → WhatsApp reader** (admin): the site address, the reader key (copy / new key), setup steps, and the last messages it read with what became of each.
