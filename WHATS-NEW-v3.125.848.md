# v3.125.848 — Suggested quantity matches the priority

- Bug: a request could show priority **High** but **Suggested 0**. The priority is worked out per class group (VC4/VC20 and VC5+), but the total suggestion was "total run-rate × 15 days − total stock", so spare VC5+ stock hid a VC4 shortage (e.g. VC4 short by 11 while 25 VC5+ tags sat unused → 0).
- Now the total suggestion is the sum of the group suggestions (VC4/VC20 + VC5+), in the Admin inbox, the old table, the form's stock boxes and the "need" used for sorting. Spare stock of one class no longer cancels another class's need.
