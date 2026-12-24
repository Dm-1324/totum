# Progress

The handoff note between Claude Code sessions. Read it first; update it last
(`/handoff`). Keep it under ~60 lines: current state, not history.

## Current state

- **Milestone 5 (MVP scope) closed 2026-12-25** (`docs/plans/m5.md`, ADRs 0013-0016) with MVP-day Session D (spoken replies). Live checks passed that day: find + summarise a PDF, copy, `files.open`, `context.active`, spoken reply stopped with Esc.
- Last full run (2026-12-25): 1,261 tests green (shared 154, host 420, agent 338, ui 137, main 212); typecheck and lint clean. Boundary review: one blocker (folder grants reached subfolders), fixed after the live checks; the rest is listed below.
- **Files** (`host/src/capabilities/files-*.ts`): Documents, Downloads, Desktop only; links off the computer refused; PDF and .docx parsed in a killable worker. A folder grant is that folder only (ADR 0016).
- **Permissions:** a step needing a grant and an approval asks once, granting for the session (ADR 0014). `CallRefused` fails impossible calls before any question. Scope and `describe()` are re-checked right before `run`. Untrusted results taint the conversation: every later call asks.
- **Agent** (`agent/src/loop.ts`): 10 steps; one retry for a bad tool call and one for a false reply: claimed actions (`claims.ts`), denied abilities (`inability.ts`), PC state answered from memory (`live.ts`). New conversation or Stop restarts it (memory and taint reset).
- **Speech:** host speaks replies with System.Speech when "Speak replies" is on (saved, off by default; ADR 0015).
- **Model: NVIDIA NIM** (`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`), env `TOTUM_MODEL_BASE_URL`, `TOTUM_MODEL`, `TOTUM_MODEL_KEY`; calls go agent -> main -> host, 12 per task. The free tier may use prompts: **no real personal data until a paid provider**.

## Next

1. Milestone 7, voice (`docs/plans/m7-voice.md`, a draft to approve first). Done when: "Hey Totum", a custom phrase or a double clap wakes it; push-to-talk works; it understands and answers aloud in English, Hindi and Hinglish; you can talk over it; dictation types into any app.
2. Then milestones 6 (shell) and 8, in the MVP-day order (`docs/plans/mvp-day.md`).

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
  - `os/parse.ts`: the parser worker inherits `TOTUM_MODEL_KEY`; pass `env: {}`. A separate process is milestone 9 (ADR 0013).
  - `os/clipboard.ts`: the private marker and the text are read in separate clipboard accesses; use one data object.
  - `os/active-window.ts`: Totum's path goes to PowerShell as raw UTF-8, so a non-ASCII install path may not be skipped; send base64.
  - "Tier 1 · can be undone" (`format.ts`, `approval-words.ts`) is untrue for `files.open` and `app.open`.
  - Guessed file names can be probed without a grant ("no such file", "type not opened"); accept and note in ADR 0013, or change.
  - `files-read.ts`: no test reaches the file-swap check (`changed_since_asked`).
- `files.search` seemed to take ~25 s live: the walk is ~30 ms; the wait was the next model call on NIM's free tier (~30 s).
- Esc stops speech only while the island has focus. `supervisor.process.test.ts` (5 s limit) times out if all suites run at once.
- A hung host is noticed only by timeouts; a ping from main would catch it.
- **Milestone 9 (hardening):** approving without a pointer (screen readers); DPAPI for `TOTUM_MODEL_KEY`; a full `.lnk` parser for app.open; volume undo via Core Audio; `test.danger` text can understate what runs; undo tokens skip redaction; rejected approvals have no same-action memory. Packaging: no DevTools in production, the installer's AppUserModelId.
- A new capability needs words in `shared/capabilities/labels.ts`, `agent/outcomes.ts`, `phrases.ts`, `claims.ts`, `inability.ts`, and its entry removed from `missing.ts`; `live.ts` too if it reads PC state.
- `reminder.set` takes minutes only, so "at 5 pm" relies on the model's arithmetic. `media.control` play/pause/next has had no live run through the model.
- Main's own errors are English. Tool names the agent wasn't offered are refused before the audit log. Trim URLs from agent console logs (`agent-window.ts`).
- Full-screen hiding covers all displays. Questions never expire (ADR 0011) and have no Edit or "later". Agent code changes need an app restart in dev. If chat history is ever reloaded into a restarted agent, restore the taint too.
