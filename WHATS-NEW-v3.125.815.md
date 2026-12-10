# What's new in v3.125.815

- Fewer server restarts: the server was running out of memory (512 MB) a few minutes after every start, while it re-saved the EIR snapshot it had just restored. That save now waits until 10 minutes after start and only runs when memory is below 360 MB.
