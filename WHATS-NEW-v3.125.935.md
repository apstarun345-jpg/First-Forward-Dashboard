# v3.125.935 — KPI detail agent table: GV replacement / chassis + clear "unknown" row

- **KPI detail → Agent-wise**: GV agents now show their real **Replacement** and **Chassis** counts from GV Master (status / tag type and the VRN length rule). Before, these were always 0 for GV agents.
- The old row "GV — agent unknown (no row in GV Master)" is now **"GV · not in GV Master yet (agent not known)"**. It explains itself: how many GV tags EIR has for those days, how many GV Master has, and the difference with no agent yet. Its class columns show "—" because the class split is not known.
