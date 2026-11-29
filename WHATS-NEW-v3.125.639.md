# v3.125.639

- Tag Request (employee link and app): new **Tag Needs Agents** tab. It lists agents by dispatch priority (Urgent / High / Medium / Low) with GV / FF filters, search, sort, per-row Add, bulk "Add selected + suggested qty", Copy list and CSV export.
- Home: the Smart Notification Center no longer disappears when Home repaints; the last good view stays visible while data refreshes.
- Dispatch priority is now one rule everywhere: Tag Request badges use the same cover calculation and thresholds as the Dispatch Planner and the Home counts (lower of VC4/VC20 and VC5+ cover, channel-wise run-rate). Planner "High" = Urgent + High. The old growth bump and last-month floor were removed because they made GV and FF counts differ.
