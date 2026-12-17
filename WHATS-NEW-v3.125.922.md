# v3.125.922 — New versions show up on the next reload

- After a release, a reload (or a new tab) could keep showing the old version for a long time: the old background worker stays busy with the page's live data requests and cannot hand over to the new one. Now, when a newer version is already waiting, a reload takes the page straight from the server, so the new version shows at once. Offline, the saved copy is still used.
