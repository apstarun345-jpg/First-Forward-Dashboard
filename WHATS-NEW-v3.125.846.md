# v3.125.846 — Label font choice

- The dispatch label window has a new **Font** switch: Default (Inter) · Georgia · Roboto Serif.
- The choice is remembered on the device and used for Print, Colorful label and the PDF download (the PDF waits for the font to load, so it prints in the chosen font).
- Roboto Serif is self-hosted (`/fonts/roboto-serif-latin-400/700/800-normal.woff2`, SIL Open Font License) — no outside font server. Georgia uses the computer's own Georgia (phones without it fall back to a serif font).
