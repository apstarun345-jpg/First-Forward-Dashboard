# v3.125.936 — KPI detail: GV agent click shows its real tags

- In a KPI detail (for example GV & FF Tag Issued → VC20 + VC5+), clicking a **GV agent** used to open with 0 tags, because the EIR rows for GV carry no agent. The GV agent drill now reads that agent's rows from **GV Master**, so tags, classes, daily bars, replacement and chassis show correctly. The filter you had (for example Commercial) and the period stay the same.
