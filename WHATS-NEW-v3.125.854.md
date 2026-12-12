# v3.125.854 — New dispatch label (auto height, no empty space)

The old label is replaced everywhere (Print and Download PDF) by the approved mockup "Option B".

- **Top band:** "DELIVER TO" with the item type and date. The band is blue for FASTag, orange for Material and green for Biometric; Standard B&W prints it black. The request number is no longer printed.
- **Aligned rows:** Name, Mob and Address, plus Agent / TL when the dispatch name differs, are printed as label : value with the colons lined up.
- **Right box:** a big PINCODE and the total (TAGS, or PCS for material and devices).
- **Item-wise table, horizontal:** the first row is the names and the second row is QTY.
  - FASTag → "FASTAG CLASS" (VC4, VC5 …).
  - Biometric → "DEVICE NAME" (no serial number).
  - Material → "ITEM" (Umbrella, Bag …).
  - Older material requests are split from their saved material details.
- **Auto height:** every label is only as tall as its text and labels are packed two per row, so a sheet holds more labels and there is no empty space. The PDF packs each label into the shorter column. The "Per page" buttons are gone because they are no longer needed.
- **Footer:** From (sender) on the left, Courier on the right.
- **Tests:** the label tests were updated, and the TL stock-box test was updated for the v852 "VC4/VC20" merged figure.
