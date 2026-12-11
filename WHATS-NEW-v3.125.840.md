# v3.125.840

- Admin self-test for the Tag Request sheet entry (`POST /api/tag-request-sheet/selftest`): writes 2 rows to a separate "Sheet Test (safe to delete)" tab, sends the same rows again and checks that the second call adds nothing. The real Tag Requests tab is never touched.
