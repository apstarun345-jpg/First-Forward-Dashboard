# What's new in v3.125.811

- New login page: midnight-blue brand panel with a clean white sign-in card, a matching mobile layout and a matching OTP screen.
- Instant login: you no longer get sent back to the login page right after signing in when the server is slow (an old request that started before login was being read as "session expired"). The login screen now asks the server once before showing "session expired", and the workspace opens immediately after sign-in.
- Tag Request form: the courier field always starts blank. It is no longer filled from an old draft; the employee picks it each time.
- Removed a stray duplicate line at the end of the Tag Request script that could break the page if the script loaded twice.
