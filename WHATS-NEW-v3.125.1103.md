# What's new in v3.125.1103

- Render (free plan): the restart copies (stock, dispatch, office, issued barcodes, profile packs, payout) are saved to the Google Sheet at most once every 6 hours per copy. Each save sent several MB and this was the biggest part of Render's bandwidth.
- Render: an open page reads new sheet rows at most every 30 minutes (was 15). The Mac site is unchanged.
