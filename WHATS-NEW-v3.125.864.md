# v3.125.864 — The page never waits on a busy server

On 13 Dec the server was busy (frozen on the free plan's small CPU). A refresh then showed the loading screen for minutes: the saved page asked for a stylesheet the phone or browser had not saved yet, and waited for the server forever.

- **The page opens from the saved copy at once.** The saved page (index.html) is now written only together with all the files it needs, when a new version installs. Before, a newer page could be saved without its files, and then waited for them.
- **No file waits more than 4 seconds.** If the server does not answer a script or stylesheet within 4 s, the closest saved copy of that file is used. Before, it waited with no limit.
- **Releases no longer re-download everything.** When a new version installs, files that did not change are copied from the old saved copy. Before, about 50 files were downloaded again from a server that was still starting up. Page modules opened earlier are kept too.
- **Updates still arrive.** Each open checks for a new version in the background, and the update toast appears as before.
