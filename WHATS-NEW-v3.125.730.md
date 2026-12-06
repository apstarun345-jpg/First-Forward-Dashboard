# What's new in v3.125.730

- NPCI Status is faster and steadier. The NPCI API's web server allows only about one call every 3 seconds from our server. The speed control could not go slower than one call every 2.5 seconds, so it kept getting "429 Too Many Requests" and waiting longer and longer. It can now slow down as far as needed, so calls stop failing and keep a steady pace.
- A single check from the Check box reuses any result from the last 5 minutes, so it comes back instantly with no API call.
- A run you stop is no longer restarted automatically when the page reloads.
