# v3.125.874

- App updates now take over by themselves: a new version could sit in "waiting" while the old one stayed in charge, so pages kept the old files (seen with the new Inventory download centre). The service worker no longer holds itself busy during a page open, asks to take over as soon as it starts installing, and the page also tells a waiting version to take over.
- Inventory Reconciliation page text now says Excel / ZIP (CSV removed).
