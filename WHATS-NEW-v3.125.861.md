# v3.125.861 — Site opens instantly on refresh

- **Instant page on refresh:** when the app has been opened before, a refresh (or opening the app) now shows the saved page straight away. Before, the service worker waited up to 3.5 seconds for the server first, and much longer when the server was restarting or busy. A fresh copy still downloads in the background, and new versions arrive through the normal update toast.
- **Faster saved data:** when the server is slow, the last saved data now shows after 0.7 s instead of 1.6 s, and fresh data replaces it as soon as it arrives.
- **Why it was slow this morning:** on 13 Dec 09:35 IST the server froze for about 3 minutes close to its 512 MB memory limit, and the watchdog restarted it at 09:38. A refresh during that time waited for the server. The page now opens even then; numbers fill in once the server answers.
