# What's new in v3.125.734

- Fewer server restarts. The server was restarting every 5–10 minutes because several big background reads ran at the same time and filled the memory. Now:
  - Every periodic background job (GV stock API, commission, EIR cache, profile pack, dispatch warm-up, bundles, saves, Robot, TIH and more) runs one at a time, and only when memory is low.
  - The 30-day issue-time pattern reads EIR in 5-day slices instead of one big read.
- Result: Home and other pages stop getting stuck or showing 0 while the server restarts.
