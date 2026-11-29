# v3.125.635 — Tag Request: step header text fixed

- The Employee / Agents / Review labels were hidden because older global styles (`.tr-step` background rules) painted a light background behind the white label text. The wizard header now uses its own class names (`tr-wz-*`), so no legacy rule can touch it.
- The Request ID box on the success screen also had a name clash with an older style; it now has its own class.
