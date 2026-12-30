# Milestone 7: Voice

Status: approved 2026-12-30 with the answers under "Decisions". Replaces the 2026-12-24 draft.
Stop after slice 4 for a live push-to-talk check.

## Done when

"Hey Totum", custom phrase or clap wakes it; dictation into any app; conversation with spoken replies (`docs/build-plan.md`).
Also, from `docs/progress.md`: push-to-talk works; it understands and answers aloud in English, Hindi and Hinglish; you can talk over it.

## How we'll prove it

Live in `pnpm dev`, on this laptop:

1. Hold the key, say "battery kitna hai": live transcript, then a spoken answer in Hindi. Repeat in English and Hindi.
2. "Hey Totum", your own phrase and a double clap each wake it, 9 of 10 tries. False wakes in 30 minutes of a playing video: count them, aim for 1 at most.
3. Answer inside the ~8 s window without the wake word. Talk over a reply and it stops. "Bas" ends it.
4. Hold the dictation key in Notepad, a browser and VS Code: text lands at the cursor and Enter is never pressed.
5. Mute, lock the PC, open a full-screen app: Windows' own mic icon goes off each time.
6. Network off: speech to text, wake and voice still work. No audio file is left on disk (checked by script).
7. Targets: wake to listening under 300 ms; end of speech to text under 1 s for short phrases. Report the measured numbers either way.

Plus typecheck, tests, lint and the boundary review.

## Slices (one commit each)

1. [x] **Merge `ui-screens`.** A trial merge has no conflicts. All checks green. Nothing rebuilt; the chat and memory screens come along unused.
2. [x] **Audio window, mic state, mute.** Hidden mic page, audio channel to the speech process, hold keys, the mute key, `VoiceIsland` wired to the real mic state. Tests: the page has no Node or network; the mic closes on mute, lock, hide and crash.
3. [x] **Speech process, model download, speech-to-text pick.** Prove `sherpa-onnx-node` in built Electron first. You record 20 phrases; a script reports error rate, speed and memory per model. ADR with the table.
4. [x] **Push-to-talk, end to end.** Hold, live transcript, release, normal task flow. Esc cancels before anything is sent.
   - **`/handoff` point:** push-to-talk with the existing Windows voice is usable on its own.
5. [ ] **Kokoro voice.** Spoken sentence by sentence, Hindi and English, speed, samples, Stop. Windows voice as fallback.
6. [ ] **Wake and settings.** Also the model credits (Parakeet is CC-BY-4.0). "Hey Totum", own phrase, double clap, and `VoiceSettings` wired and saved. All three wake options start off.
7. [ ] **Conversation.** Follow-up window, talk over it, "bas" / "that's all". Taint still resets only with the conversation.
8. [ ] **Dictation.** Hold, speak, text typed at the cursor. Until then its keys only cancel a talk (`VoiceController.mode`).

Close: boundary review, fixes, live check, `/handoff`.

## Boundary check

**Audio window: new `packages/audio`, a hidden sandboxed page locked down like the agent (ADR 0004)**
- May: open the mic when main says so, with echo cancellation; send 16 kHz sound to the speech process; play Totum's voice. Playback has to be here, because Chromium only cancels echo from sound it plays itself.
- May not: use Node, the network, files, the camera or screen audio; keep sound; see transcripts; talk to the agent or UI. Mic permission goes to this page only; every other window stays refused.
- Lint gets a rule for it: its own files and `@totum/shared` only.

**Speech process: code in `packages/host/src/speech`, run as a second utility process**
- Separate because recognition would block the permission engine, and a native crash would take it down.
- It gets no model key, no database and no network code (lint-enforced). Sound goes audio page -> speech process directly, never through main, the UI or the agent.

**Main** starts and stops the mic, routes text and shows state. **Host** downloads models, watches the hold keys and types dictation. **Agent** receives text only, and has no way to open the mic or dictate.

New messages get zod schemas (`ipc-message` skill): mic state, transcript, voice settings, model download. Sound frames are checked for exact size and rate.

## The mic is always visible

- One source of truth: the state the audio page reports for the real mic track, not what we asked for. Teal is drawn only from that.
- Closed means the track is stopped, so Windows' mic icon goes off too. If sound arrives while the state says closed, main kills the page.
- Two gaps in the existing UI: the resting pill shows nothing while the wake word listens, and `speaking` counts as mic closed though talk-over needs it open. Both get a small steady teal dot.
- Island hidden (full-screen app), PC locked or asleep: wake listening stops. Push-to-talk brings the island up first.

## Staying safe

- **Nothing recorded:** sound lives in memory only, about 2 s while waiting for a wake and one utterance while listening, then it is overwritten. Never on disk, in the log or in a crash report. Transcripts aren't logged.
- **Your own phrase:** the 3 recordings are checked in memory and dropped. Only the phrase text and its sensitivity are saved.
- **Your 20 test phrases:** a git-ignored folder, deleted after the pick, never pushed.
- **No audio leaves the PC. The text does:** what you say goes to the online model, like typing, and today that is NVIDIA's free tier, which may use prompts. A false wake or the follow-up window could send overheard words. So `VoiceSettings`' "Nothing is recorded or sent" must change to: "Your voice stays on this laptop. The words go to Totum's model, like typing."
- **Waking only opens the mic.** Silence for 5 s closes it. Approvals still need a click; saying "yes" never approves.
- **Hold keys:** `globalShortcut` can't see a key being released, so host checks only the configured keys about 60 times a second. No keyboard hook; other keys are never read. A hold ends after 60 s at most.
- **Double clap:** our own detector, two sharp sounds 150-600 ms apart with quiet around them.
- **Shared key:** dictation adds Right Shift to push-to-talk's Right Ctrl, so a hold that started as push-to-talk becomes dictation when Shift joins it, and is then never sent to the model.
- **Dictation:** typed as keystrokes, so the clipboard is untouched. Line breaks become spaces. If the window in front changed while you spoke, nothing is typed and the island shows the text.

## Hindi and Hinglish speech to text

- **First choice: Shruti Hindi** (sherpa-onnx build). Its card reports word error of 20% on Hindi and 35% on Hinglish, and no invented words on silent clips. It writes मेरा order कब आएगा.
- **Its weak spot:** its authors saw 63% of Indian-English clips detected as Hindi, and I found no language setting for it in the sherpa-onnx Node types. So English gets **Parakeet v2**, and slice 3 tests how Auto picks between them.
- **Dropped:** `lipi-hn` (non-commercial licence; the draft missed this) and Whisper-Hindi2Hinglish-Swift (1,676 invented words on 100 silent clips in Shruti's comparison).
- **Showing Hinglish:** the boards use Roman letters. Totum keeps Hindi script internally, which the voice needs, and shows Roman through a small converter of ours.
- Neither model streams: the live transcript re-reads the growing phrase, roughly every 0.7 s.

## Dependencies

- `sherpa-onnx-node` 2.0.4, Apache-2.0, 75 KB, plus `sherpa-onnx-win-x64` 2.0.4, Apache-2.0, 25 MB. One engine for wake, voice detection, speech to text and voice. Prebuilt with Node-API, so no rebuild expected.
- No other npm package. Keys, typing and unpacking use Windows itself.

Models (download size), about 690 MB in total:
- Silero VAD: MIT, 0.6 MB. Finds where speech starts and ends.
- Wake model `kws-zipformer-gigaspeech-3.3M`: Apache-2.0 on its card, 18 MB. Any phrase, no training.
- Shruti Hindi: Apache-2.0, 54 MB. Hindi and Hinglish.
- Parakeet TDT 0.6B v2 int8: CC-BY-4.0 (needs a credit line), 482 MB. English. Skipped if slice 3 shows Shruti is enough.
- Kokoro 82M v1.0 int8: Apache-2.0, 132 MB. English and Hindi voices. Full precision is 350 MB, if int8 sounds bad.

**On disk:** `D:\Totum\models\<name>\<version>\`, or `%LOCALAPPDATA%\Totum\models` if there is no D: drive; the folder can be changed in settings. Never in the repo or installer. Host downloads them after you click, with sizes shown, from fixed addresses, checking SHA-256 before use, wherever the folder is. Settings can delete them.

## Decisions

ADRs: 0017 audio window; 0018 speech process and sherpa-onnx; 0019 model store; 0020 speech-to-text pick; 0021 Kokoro and Hindi pronunciation; 0022 wake, mic visibility and hold keys; 0023 dictation.

Answered by the user, 2026-12-30:
1. **Hindi voice:** we write the small Hindi-script-to-sounds converter (sherpa-onnx 2.0 dropped the GPL library that did this); the user judges it by ear in slice 5. No Supertonic. The Windows voice stays the fallback.
2. **Teal dot at rest** while the wake word listens: yes.
3. **No wake word in full-screen apps:** yes. Push-to-talk still works there.
4. **Keys**, all configurable in `VoiceSettings`: push-to-talk = hold Right Ctrl; dictation = hold Right Ctrl + Right Shift; mute = Ctrl+Alt+Shift+M. The key labels in the UI code change to match (slice 2).
5. **Wake word and follow-up stay off by default** until there is a paid provider, and `VoiceSettings` says so.
6. **Models** default to `D:\Totum\models`, as above.

## Out of scope

Approving by voice, telling speakers apart, cloud speech, meeting audio, other languages, sound effects, the chat and memory screens. Replies to Hinglish you *type* in Roman letters keep today's Windows voice.
