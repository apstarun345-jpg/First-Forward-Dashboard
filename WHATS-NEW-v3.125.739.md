# What's new in v3.125.739

- Barcode Checker → Photo: every number read from the photo is now matched with the real barcodes (stock and issued).
  - A misread digit is fixed to the closest real barcode. Digits that look alike (8/9, 6/8, 4/6, 1/7 …) count as a smaller difference.
  - The same tag read twice (same spot in the photo, or two reads that point to the same real barcode) is unticked as a duplicate.
  - A number that matches nothing is unticked with a note and the closest real barcodes, so you can pick the right one.
  - Each row shows "✓ in stock", "fixed from …" or the reason it was unticked, and the header counts only the ticked tags.
- New endpoint /api/barcode-near for this check.
