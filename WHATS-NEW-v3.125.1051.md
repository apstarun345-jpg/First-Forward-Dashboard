# v3.125.1051 — the robot speaks in one voice

- When the site opened, the robot said its first lines in the old browser voice and changed to the natural voice later. The natural voice needs some seconds to wake up, and the robot did not wait for it. Now the board is shown at once and the robot starts to speak when its own voice is ready.
- The voice wakes up earlier: right after the page opens, and again while the robot is still flying to a new update.
- A message is never spoken in two voices. The browser voice is used only when the natural voice cannot come: the Mac is off, or the voice is still being downloaded.
- On phones the first touch opens the sound for the natural voice.
