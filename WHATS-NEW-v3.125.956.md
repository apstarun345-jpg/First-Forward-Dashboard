# v3.125.956 — Robot Voice

- **Settings → Robot → 🗣 Robot Voice** redesigned: three voice engines side by side.
  - **Browser voice** — free, no key (Edge Swara / Madhur Online Natural sound best).
  - **Azure Neural** — human-like Hindi: Swara, Madhur, Aarti, Arjun (free plan 5 lakh characters / month).
  - **ElevenLabs** — most human, female / male (small free plan; best for urgent alerts).
- Speed, pitch, volume and style (Friendly / News reader / Calm / Excited).
- A different voice for normal updates, urgent warnings and good news.
- Status line shows which keys are connected and this month's usage.
- Keys live only on the server (`AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION`, `ELEVENLABS_API_KEY` in Render). Spoken lines are cached. No key, limit over or a network error → the robot falls back to the browser voice.
