# v3.125.940 — Robot in the corner instead of "?"

- The robot helper now shows by default and takes the bottom-right corner; the round "?" button hides while the robot is on screen.
- When the robot is hidden (or for users without the robot), the corner button shows a small robot face instead of "?".
- The robot keeps announcing new data (Tag Assignment, StockDataa, EIR and others) as soon as it arrives.
- Smoother: notification checks every 8 s instead of 3 s (push and tab focus still trigger an instant check), and no polling at all while the robot is switched off.
