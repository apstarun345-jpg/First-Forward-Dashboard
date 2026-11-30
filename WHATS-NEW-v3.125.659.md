# v3.125.659

- Memory limit restarts (Render "exceeded its memory limit" email): the EIR raw snapshot is now saved and restored one day at a time, with each day compressed separately, instead of holding every day's rows and one huge JSON string in memory. The Full report request keeps only the requested agent's rows while reading days. Saving and warming are skipped while memory is high and retried later.
- Home: an empty EIR history is no longer painted as "0" on the month cards. A waiting note is shown and the load is retried automatically.
- The Google query snapshot limit was raised from 2.5 MB to 6.5 MB, so stock, issuance and other heavy queries come back instantly after a restart or deploy. It is also saved just before the server shuts down.
