# What's new in v3.125.723

- Tag Request: an approval (or any status change) is now confirmed only after it is saved in the durable store (the server waits up to 40 seconds instead of 8). Before, the reply could come first; when the server restarted a minute later the old "Pending" copy came back and the approval was silently lost — then "Sheet entry" failed with "Approve the Tag Request first".
- If saving is slow, the page says so and re-checks the status after 45 seconds and 2 minutes. If a restart brought an old status back, it shows a clear warning with the request numbers so they can be approved again.
- The "Sheet push fail: Approve the Tag Request first" message now explains the cause and refreshes the list.
