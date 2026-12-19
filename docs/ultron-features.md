# Features taken from Ultron (and how Totum does them its own way)

Source: github.com/AbuZar-Ansarii/Ultron (Python, Gemini Live, one process with full OS
access). We take ideas, never code or architecture. Reviewed 2026-12-15.

## Totum's way (the rules that keep it from "taking over")

- Totum acts only when asked. Proactive features suggest; they never act on their own.
- Every action is a capability through the permission engine: tier, grant, approval, audit, undo.
- Calm and brief. No persona that dominates; eyes on the island, not a face or a voice warp.
- No surveillance: no webcam watching, no network or Bluetooth scanning, no intruder mode.
- No self-modifying code. New capabilities come only through the `add-capability` skill.
- Understands English, Hindi and Hinglish ("chrome khol do", "volume kam karo").

## Adopt

| Ultron feature | Totum version | Capability (tier) | Milestone |
| --- | --- | --- | --- |
| open_app | Open an installed app by name (Start menu index), no arbitrary paths | `app.open` (1) | 3 (moved up) |
| system_monitor | Battery, CPU, RAM, disk, uptime | `system.status` (0) | 3 |
| computer_settings, audio | Volume up/down/mute, play/pause/next | `media.control` (1) | 3 |
| quick_timer, reminder | Timer or reminder shown on the island at the time | `reminder.set` (1, undo = cancel) | 3 |
| clipboard_control | Read/write clipboard | `clipboard.read` (0), `clipboard.write` (1) | 5 |
| file_processor | Read PDF, Word, PowerPoint, text (content marked untrusted) | `files.read` (0) | 5 |
| web_search | Search results as untrusted text | `web.search` (0, untrusted) | 5 |
| optical_hud (OCR) | Read the active window on call (Windows.Media.Ocr) | `screen.capture` (0) | 5 |
| war_room, desktop | Arrange windows: snap left/right, move to monitor 2 | `window.arrange` (1) | 6 |
| workspace_matrix ("coding mode") | **Routines**: user-defined steps (apps, folder, volume) shown as one approval listing every step; each step still goes through its own capability | `routine.run` (max tier of its steps) | 6 |
| git_sentinel, code_helper | Wedge 1: "why is this build failing?" | `shell.execute` (2) | 6 |
| viseme / lip-sync | Island eyes pulse with Totum's speech amplitude (`speak` mood) | none (ui) | 7 |
| wake_word | Already planned with sherpa-onnx (not openWakeWord: non-commercial models) | none | 7 |
| meeting_scribe | Opt-in, visible recording indicator, local transcript only | `audio.transcribe` (0) | later |
| cerebro_memory | **Remember**: only what you say "remember that..."; local SQLite FTS5; list and delete from the island | `memory.remember` (1), `memory.recall` (0) | 10 |
| chronos_predictive | **Suggestions**: off by default; a quiet dot on the island ("you've been coding 3 h"), never changes settings itself | none | 10 |
| dashboard (phone), telegram_bot | Later, only with pairing and end-to-end auth | — | post-10 |

## Skip (and why)

- self_evolution: the model writing and loading its own code breaks the one rule.
- ghost_pilot / computer_control (free mouse and keyboard): Stage 3 at the earliest, tier 2.
- sentry_protocol, biometric_sentinel, gesture_control: webcam always on; surveillance.
- network_scanner, network_auditor, airspace_sentinel: scanning tools, not an assistant's job.
- drone_swarm (sub-agents), iot_overlord, purge_protocol, bounty_hunter, flight_finder: out of scope for Stage 1.
- Persona voice warp and "Boss": not Totum's character.
- plugin_loader (drop-in .py files): capabilities only through the contract.

REA (github.com/morluto/rea) is not needed here: Ultron's source is open. Use REA with
Claude Code only to study closed apps we're allowed to examine (e.g. how a dictation app
pastes text).
