# What's new in v3.125.1084

- Mac copy, Toll Tags status: the IMPORT_LOG time column comes from the sheet as a date without a time. The new reader skipped such rows and kept showing "last import 221 h ago". Date-only rows are read now, and a failed read writes one line to the log instead of failing silently.
