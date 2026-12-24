# Milestone 7: Voice (plan draft, 2026-12-24)

Done when (from `docs/build-plan.md`, extended): "Hey Totum", a custom phrase or a double
clap wakes it; push-to-talk works; it understands English, Hindi and Hinglish; it answers
aloud in the same language; a conversation keeps going for ~8 s after each reply without the
wake word; you can talk over it to interrupt; dictation types into any app. All speech
processing runs on the laptop.

Models: Opus 5.6 plans (`/milestone 7`) and reviews; Sonnet 5.6 builds slices; Antigravity
builds the voice UI pieces in parallel from the design boards ("Voice" in the Totum Island
canvas, copied to `docs/design/voice/`).

## Decisions to record (ADRs)

1. **Where the microphone is captured.** Recommended: a hidden, sandboxed "audio" renderer
   that only calls `getUserMedia` (with Chromium's echo cancellation, noise suppression,
   auto gain) and streams 16 kHz mono PCM over a MessagePort to host. No native audio
   dependency, and echo cancellation makes barge-in work while Totum speaks. It gets no other
   powers (no network, no IPC besides the audio port). Alternative: a native capture module
   in host (portaudio): more moving parts, no built-in echo cancellation.
2. **Speech engine:** `sherpa-onnx-node` (Apache-2.0, N-API so it works under Electron's
   Node) in host for VAD (Silero), keyword spotting, speech-to-text and text-to-speech.
   Pin the version; models downloaded on first use with SHA-256 checks into
   `%LOCALAPPDATA%\Totum\models`, never bundled.
3. **Speech-to-text models** (spike in slice 2, pick by measured accuracy and speed on this
   laptop; check each licence before use):
   - English: a sherpa-onnx streaming Zipformer or Parakeet model.
   - Hindi / Hinglish candidates: `Oriserve/Whisper-Hindi2Hinglish` (Apache-2.0, Whisper
     based, writes Hinglish in Roman letters; large), `hitl-systems/lipi-hn` (14 MB,
     streaming, CPU, Roman script), `udgamlabs/shruti` (29.5 MB, Hindi + English + Hinglish;
     check runtime format), a small Whisper fine-tune via sherpa-onnx's Whisper support.
   - Roman-script Hinglish output is preferred: it matches how the user types and keeps
     language mirroring simple.
   - Online mode may later use a cloud speech API; offline must always work.
4. **Voice:** Kokoro 82M via sherpa-onnx (English and Hindi voices), Windows SAPI as the
   fallback (already used by Session D).
5. **Wake:** sherpa-onnx open-vocabulary keyword spotting for "Hey Totum" and the user's own
   phrase (typed, then confirmed by saying it 3 times); our own double-clap detector
   (two sharp onsets 150-600 ms apart, energy and spectral checks). openWakeWord models
   are non-commercial, so not used.

## Slices

| # | Slice | Model | Notes |
| --- | --- | --- | --- |
| 1 | ADRs above; audio window + PCM stream to host; mic permission and a visible mic state on the island (muted / listening) | Opus plan, Sonnet build | the island shows whenever the mic is open |
| 2 | Speech-to-text spike: 3 candidate models, 20 recorded test phrases (English, Hinglish, Hindi, noisy), word error rate + latency table, pick and record | Sonnet | test phrases kept in `fixtures/voice/` with consent (user's own voice) |
| 3 | Push-to-talk (hold a hotkey or the mic button): VAD + chosen STT, live transcript in the island, final text into the normal task flow | Sonnet | transcript is the user's own words (trusted like typing) |
| 4 | Spoken replies with Kokoro, language per reply (follows language mirroring), Speaking state, Stop | Sonnet | SAPI fallback |
| 5 | Wake word + custom phrase + double clap; Muted state and a global mute key; settings screen | Sonnet | wake only opens the mic, never acts by itself |
| 6 | Conversation mode: ~8 s follow-up window, barge-in (stop speaking when the user talks, using echo-cancelled input), "bye / bas" ends it | Opus review | taint resets per conversation as before |
| 7 | Dictation: hold a key, speak, text is typed at the cursor of the active app (a user action in main, not an agent capability), Hinglish punctuation | Sonnet | never auto-sends |
| 8 | Boundary review, latency budget check (wake -> listening < 300 ms; end of speech -> text < 1 s for short phrases), /handoff | Opus | |

## Safety notes

- Audio never leaves the laptop in offline/private mode; nothing is recorded to disk except
  the test fixtures the user records on purpose.
- Voice commands go through the same permission engine; approvals still need a click (no
  "yes" by voice for tier 2/3 in this milestone).
- Text heard from other people or from speakers (a video playing) is not the user: the
  wake word gates it, and in conversation mode echo cancellation plus VAD reduce it.
