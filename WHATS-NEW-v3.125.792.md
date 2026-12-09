# What's new in v3.125.792

- Tag Request sheet duplicates: the real cause was that the sheet is private, so the old "is it already there?" check (public Google query) always failed with 401 and never protected anything. The check now reads the tab through Apps Script, row by row. If all rows are already there nothing is written; if only some are there it stops with a clear message instead of writing the whole batch again.
