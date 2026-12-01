# v3.125.671

- Personal links (/p/) use much less memory:
  - Built report pages are kept GZIP-compressed in memory (about 5-10 times smaller) and unpacked only when the link is opened. They still open instantly, and the last built page is still shown for up to 6 hours while a fresh one is built.
  - At most 25 built pages are kept (was 40). The short-term copy is also compressed, with at most 20 entries (was 80 full pages).
  - Background pre-building is lighter: only links used in the last 3 days, at most 3, only while memory is below 330 MB, and it stops when memory is high.
