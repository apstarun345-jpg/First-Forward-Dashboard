# What's new in v3.125.700

- Every user now gets the data instantly on a new laptop or browser. The server keeps one ready bundle of the saved answers for all sheet queries the dashboard uses, so a first visit takes one request instead of 20–30 separate sheet requests. The live refresh still follows in the background. Cause: on the free plan the server has only 0.15 CPU, so many separate requests from a new browser queued behind each other and took minutes, while the admin's browser already had its own saved copy.
- Master Search boxes in NPCI FASTag colours: VC4 violet, VC20 teal, VC5+ and VC5 orange, VC6 yellow, VC7 green, VC12 pink, VC16 black. Each box has its own coloured top bar.
- Today, Issued this month, Last month, the month before and Expected this month now show Replacement and Chassis rows (VC4, VC20, VC5+, Total).
- Click VC4, VC20 or VC5+ in these boxes to open the class detail: Issued, Replacement and Chassis. VC5+ lists VC5, VC6, VC7, VC12 and VC16 separately. Click again to close.
