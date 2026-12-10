# What's new in v3.125.813

- Fixed the site hanging on load: the page's main stylesheet (the shell bundle) could wait for ever on a compression job stuck behind slow background work, so the page stayed on the loading screen while every other file had already arrived. The bundle is now compressed once when it is built, any other compression gives up waiting after 1.2 s and runs on the spot, and the worker-thread pool is doubled (8).
