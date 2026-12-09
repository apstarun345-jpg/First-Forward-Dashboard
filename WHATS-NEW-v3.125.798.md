# What's new in v3.125.798

- Memory: Google answers are now read fewer-at-a-time when memory is high (6 → 3 → 2 → 1), so 6–8 big EIR/StockDataa answers no longer land together and push the server over its limit (the cause of most restarts in the log). EIR raw pre-warm reads smaller spans; the boot recovery history check waits while memory is high.
- Biometric / Material tabs: no blank spacer row between entries.
