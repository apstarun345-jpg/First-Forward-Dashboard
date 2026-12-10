# What's new in v3.125.814

- Login no longer hangs or shows an error while the server is restarting: it retries automatically (up to ~4 times) and shows "Server is starting up".
- Fewer server restarts: the server was being killed for using more than 512 MB. Google reads now run 4 at a time (was 6) and slow down earlier when memory is high.
