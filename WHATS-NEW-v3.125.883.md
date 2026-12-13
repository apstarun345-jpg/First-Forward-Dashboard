# v3.125.883 — One Google read at a time near the memory limit

- On 13 Dec 16:53 IST four big Google Sheet reads (Tag Assignment ×2, EIR, GV Master) ran together at 463 MB, and the memory guard restarted the server at 482 MB. Page reads were allowed to skip the memory limit.
- Now above 440 MB only one Google read runs at a time (2 above 400 MB, 3 above 375 MB, as before). Page reads still go to the front of the queue, but above 400 MB they no longer skip the limit.
- Near the limit some pages may take a few seconds longer instead of the server restarting.
