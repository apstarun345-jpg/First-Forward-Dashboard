# What's new in v3.125.800

- Fix: the site did not load after v3.125.798. The new memory gate slowed Google reads already at 350 MB (normal level), so page data waited past 45 s. It now only slows down near the restart line (435 MB+), and interactive lookups are never held back.
