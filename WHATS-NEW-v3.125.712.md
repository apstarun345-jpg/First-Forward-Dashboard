# What's new in v3.125.712

- Tag Request → 📗 Sheet entry: no more double entries. When an automatic sheet entry reported a failure but had actually been written (Google slow), the manual button wrote the rows again. Now the button first checks with the sheet script whether that entry is already there; if it is, the request is marked as synced and nothing is written again.
