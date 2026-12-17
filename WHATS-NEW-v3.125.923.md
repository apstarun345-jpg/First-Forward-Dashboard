# v3.125.923 — Master Search: compact Dispatch card (without stock − stock = after stock)

- The 🎯 Dispatch card in the agent / TL profile now reads like a sum, and keeps the size of the other cards:
  - Top line: total without stock − stock = after stock ("29 to send", or a green "0 · enough").
  - One slim row per class: **Without stock** (run-rate × days) − **Stock** = **After stock** (red +N to send, or green "0 · N extra").
  - Total row at the bottom.
- Worked out class by class: extra stock of one class is not counted against another. Hover a "without stock" number to see run-rate/day × days.
