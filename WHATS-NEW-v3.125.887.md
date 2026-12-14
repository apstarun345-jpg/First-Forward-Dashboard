# v3.125.887 — Site health pass

- **No more morning restarts from the alert watcher:** the agent watcher ran every 3 minutes and saved the whole 10 MB notifications record each time, even when nothing had changed. That save pushed memory past the limit and restarted the server twice on 14 Dec (05:38 and 06:52 IST), and each run froze the server for about 2.5 seconds. It now skips the save when nothing changed, keeps its baseline out of the urgent-save check, and runs every 10 minutes.
- **English everywhere:** Hindi-English text was replaced with English on Home (Today's focus, robot updates), GV API Report, Tag In Hand, NPCI Status, Stock, Stock Radar, Dispatch Planner, AI Analyst, Tag Issued, Toll Debit, Multiple Customer ID, Master Search, Agent 360, Settings, the sidebar descriptions and the robot feed.
- **No purple or pink:** every purple and pink colour left in the stylesheets and page scripts is now blue (or crimson for warnings). The "Royal Purple" theme is now "Royal Blue", and the purple square icon for GV + FF stock is now a blue diamond.
- **Loading screen:** the exit animation and shimmer on the loading screen were broken by two bad characters in the stylesheet and now work.
- **GV API Report:** when the GV API refuses a request (for example when it is not set up), the page stops at once instead of retrying three times.
