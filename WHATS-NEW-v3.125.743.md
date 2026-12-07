# What's new in v3.125.743

- Agents Address → Save is instant. The popup closes at once and the save runs in the background (retries 3 times if the server is busy). Finding the agent's ID / TL / channel from the mobile now happens after the save instead of before it. After saving, the list searches the new mobile so you see the row straight away.
- Fixed: saving an address for a name that already had a different mobile kept the OLD mobile and address, so the new one could not be found. Now both are kept (the new one as its own row).
- Fixed: an address typed or pasted on this page is no longer overwritten by an older Tag Request copy of the same agent.
- Paste box takes many people at once. Separate them with a blank line, or just paste them one after another (each new mobile starts the next person). The popup then shows small boxes — addresses found, complete, no pincode, no / wrong mobile, no name, no address, ready to save — and one editable row per person with its status. "Save N addresses" saves all ready rows together in one go.
