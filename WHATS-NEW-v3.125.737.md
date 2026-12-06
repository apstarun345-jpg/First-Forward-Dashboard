# What's new in v3.125.737

- The Tag Request safety check no longer downloads the whole storage sheet (about 20 MB) every 3 minutes. It reads it only when another process has saved Tag Requests after this server, which keeps memory steady and stops many restarts.
