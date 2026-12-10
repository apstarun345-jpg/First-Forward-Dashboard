# What's new in v3.125.825

- Stability: fixed a server freeze (about 4.5 minutes, 10 Dec) that left the login page on "Authenticating..." and the site not opening.
  - Complaint-mail attachments are no longer kept in memory without a limit (max about 10 MB, shorter hold time, very large ones skipped).
  - A watchdog now restarts the server within about a minute if it ever freezes at the memory limit, instead of staying dead for minutes.
