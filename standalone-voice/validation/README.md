# Conversation synchronization — 2027-01-01

- 54 Node server tests and 40 frontend voice state-machine tests passed.
- TypeScript check and Vite production client bundle passed using the
  checked-in font assets; the deployed build retains the existing shared
  Vosk assets and pinned Persian model preparation.
- Actual Persian Vosk 0.42 (same model as current app), using three
  licensed recordings, processed real PCM frames through VoiceTurnManager.
  A 1.12-second internal pause was inserted in the first utterance.
  Exactly three distinct turns were produced, no accidental barge-in or
  extra utterance. The second utterance had one word recognition error.
- The resulting three transcripts then passed through the actual local
  protected HTTP routes, VoiceConversation, SSE, readiness and audio
  serialization with MOCK upstream text and PCM. Three successful turns,
  one active synthesis request max, no errors. No live model or GPU charge.
- Full real-browser mic/playback integration was not run: headless
  Chromium binary absent and download blocked. Unit tests cover playback
  errors and cancellation, not real mobile echo suppression.
- The Render voice worker is currently disconnected; no GPU endpoint is
  activated by these changes. The next live demo must be privately
  authorized, cost-bounded and prewarmed. No production LMS change.
- Existing demo quotas are retained. The separate Modal stage candidate
  has an authenticated CPU-only readiness endpoint, 12 synth requests,
  expiring after 12 minutes. It must not be deployed without fresh approval.
