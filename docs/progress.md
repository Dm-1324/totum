# Progress

The handoff note between Claude Code sessions. Read it first; update it last
(`/handoff`). Keep it under ~60 lines: current state, not history.

## Current state

- **Milestone 7 (voice) is halfway: slices 1-4 of 8 done** (`docs/plans/m7-voice.md`, approved; ADRs 0017-0020). The user's live push-to-talk check passed on 2026-12-31: physical Right Ctrl, English and Hinglish heard and answered. Transcripts read well; one miss so far: "Close Notepad" came out as "Loes Notepad", because the first ~0.1 s was lost while the microphone opened. Fixed: it is ready about 80 ms after the key (was 150-440 ms); no pre-roll, as that needs an always-open microphone (ADR 0017).
- **Push-to-talk:** hold Right Ctrl, live words on the island, let go, normal task flow, reply in the Windows voice. `main/src/voice.ts` decides everything: only letting go sends; Esc, mute, lock, a crash or 60 s cancel. Mute is Ctrl+Alt+Shift+M.
- **Processes:** `packages/audio` holds the microphone and sends sound straight to the speech process (`host/src/speech`, sherpa-onnx). Shruti reads Hindi/Hinglish, Parakeet English; about 1 GB of memory.
- **Models** (716 MB) download from the open view after a click (progress, Cancel, Retry), to `D:\Totum\models` (locked to the user and SYSTEM, else `%LOCALAPPDATA%`), SHA-256 checked at every start.
- Proven in real Electron with recorded clips as the microphone: text 0.8 s after Hinglish, 1.2-1.7 s after English. The real app also opens the real microphone 0.2 s after a simulated Right Ctrl; speech through it isn't checked yet.
- **Full screen** (`host/src/os/fullscreen.ts`, `main/src/visibility.ts`): only an ordinary window that is in front and covers its screen hides the island. Before, any see-through overlay (screenshot or automation tools) did. The terminal says why it hides, shows, or doesn't listen; host's lines now reach it too (`utility.ts`).
- Last full run (2026-12-31): 1,578 tests green (shared 163, host 505, agent 431, audio 7, ui 206, main 266); typecheck and lint clean. No boundary review of milestone 7 yet: it runs at the close.
- **Files** (`host/src/capabilities/files-*.ts`): Documents, Downloads, Desktop only; links off the computer refused; PDF and .docx parsed in a killable worker. A folder grant is that folder only (ADR 0016).
- **Permissions:** a step needing a grant and an approval asks once, granting for the session (ADR 0014). `CallRefused` fails impossible calls before any question. Scope and `describe()` are re-checked right before `run`. Untrusted results taint the conversation: every later call asks.
- **Agent** (`agent/src/loop.ts`): 10 steps; an order ("open Brave") is done only if its tool was called (`demands.ts`), and past turns keep the calls (outcomes only), or the model copies "X is open" without calling; one retry for a bad tool call and one for a false reply: claimed actions (`claims.ts`), denied abilities (`inability.ts`), PC state answered from memory (`live.ts`). New conversation or Stop restarts it (memory and taint reset).
- **app.close** (`host/src/capabilities/app-close.ts`, `os/close-app.ts`): WM_CLOSE to an app's windows, then checks they are gone; "still open" when it asks to save. Never ends a process; refuses Totum and system programs (File Explorer too); terminals ask every time. Proven live on Notepad in English, Hinglish and Hindi.
- **Speech:** host speaks replies with System.Speech when "Speak replies" is on (saved, off by default; ADR 0015).
- **Model: NVIDIA NIM** (`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`), env `TOTUM_MODEL_BASE_URL`, `TOTUM_MODEL`, `TOTUM_MODEL_KEY`; calls go agent -> main -> host, 12 per task. The free tier may use prompts: **no real personal data until a paid provider**.

## Next

1. The user's live check again, after restarting `pnpm dev`: hold Right Ctrl (between Fn and the left arrow), speak English, Hindi and Hinglish. Fix what it shows.
2. The user records 20 phrases (`node scripts/voice-phrases.mjs record`, then `measure`, then `delete`); ADR 0020 goes from provisional to accepted, or changes.
3. Milestone 7 slices 5-8: Kokoro voice, wake word and settings, conversation, dictation; then boundary review and close. Done when: "Hey Totum", a custom phrase or a double clap wakes it; push-to-talk works; it understands and answers aloud in English, Hindi and Hinglish; you can talk over it; dictation types into any app.
4. Then milestones 6 (shell) and 8, in the MVP-day order (`docs/plans/mvp-day.md`).

## Done

| Milestone | Date | Notes |
| --- | --- | --- |
| 0 Setup | 2026-10-03 | Context, skills, guardrails, workspace skeleton |
| 1 Process skeleton | 2026-10-03 | Typed IPC, supervised agent + host, sandboxed agent (ADRs 0002-0004) |
| 2 Permission spine | 2026-11-17 | Engine, grants, audit, dialogs, undo (ADRs 0005, 0007) |
| 3 Agent loop + 4 capabilities | 2026-12-20 | Model, loop, system.status, media.control, app.open, reminder.set (ADRs 0008, 0009) |
| 4 Island | 2026-12-22 | Island window and UI, questions, Recent, Stop, hotkey (ADRs 0010-0012) |
| 5 Files, clipboard, context (MVP scope) | 2026-12-25 | 7 capabilities, one-question approvals, spoken replies (ADRs 0013-0016) |

## Open questions

- Trademark check for the name "Totum".

## Known issues and notes for later

- **No Hindi voice installed** on the user's PC (only David and Zira), and System.Speech sees classic voices only: Hindi replies use the English voice and read badly. Milestone 7 brings its own voice.
- **The exact-action line of an approval (tier 2/3 and shaped steps) is still English**; titles, cues and buttons follow the user's language.
- From the 2026-12-25 review, not fixed:
  - `engine.ts`: a call refused before asking logs `{ refused: true }`, not which file. Store the redacted input.
  - `os/active-window.ts`: Totum's path goes to PowerShell as raw UTF-8, so a non-ASCII install path may not be skipped; send base64.
  - "Tier 1 · can be undone" (`format.ts`, `approval-words.ts`) is untrue for `files.open`, `app.open` and `app.close`.
  - Guessed file names can be probed without a grant ("no such file", "type not opened"); accept and note in ADR 0013, or change.
  - `files-read.ts`: no test reaches the file-swap check (`changed_since_asked`).
- `files.search` seemed to take ~25 s live: the walk is ~30 ms; the wait was the next model call on NIM's free tier (~30 s).
- Esc stops speech only while the island has focus. `supervisor.process.test.ts` (5 s limit) times out if all suites run at once; `host-db.process.test.ts` sometimes fails deleting its temp folder (Windows still holds the database), a rerun passes.
- Voice: Esc with Right Ctrl held also opens the Start menu. While someone speaks English, the live text can flash Hindi script. Hindi shows in its own script until the converter in slice 5. `.claude/hooks/check-boundary.mjs` doesn't cover `packages/audio` or `host/src/speech`; lint does.
- For the milestone 7 boundary review: a `D:\Totum` that another account made first is trusted too much (`models/store.ts`, `os/lock-folder.ts`). An existing parent isn't locked, owners aren't checked, and `icacls /reset /T` could follow a planted link. Folders host makes itself are fine.
- A hung host is noticed only by timeouts; a ping from main would catch it.
- **Milestone 9 (hardening):** approving without a pointer (screen readers); DPAPI for `TOTUM_MODEL_KEY`; a full `.lnk` parser for app.open; volume undo via Core Audio; `test.danger` text can understate what runs; undo tokens skip redaction; rejected approvals have no same-action memory. Packaging: no DevTools in production, the installer's AppUserModelId.
- A new capability needs words in `shared/capabilities/labels.ts`, `agent/outcomes.ts`, `phrases.ts`, `claims.ts`, `inability.ts`, and its entry removed from `missing.ts`; `live.ts` too if it reads PC state.
- `reminder.set` takes minutes only, so "at 5 pm" relies on the model's arithmetic. `media.control` play/pause/next has had no live run through the model.
- Main's own errors are English. Tool names the agent wasn't offered are refused before the audit log. Trim URLs from agent console logs (`agent-window.ts`).
- Full-screen hiding covers all displays. Questions never expire (ADR 0011) and have no Edit or "later". Agent code changes need an app restart in dev. If chat history is ever reloaded into a restarted agent, restore the taint too.
