# 0017: The microphone lives in its own hidden, sandboxed page

- Date: 2026-12-30
- Status: accepted
- Milestone: 7

## Context
Totum needs the microphone without giving the UI, the agent or main a way to listen, and the
user must always be able to see when it is open.

## Decision
- `packages/audio` is a hidden page locked down like the agent (ADR 0004): no Node, no network,
  own in-memory session. Its session grants one permission, the microphone, and only while main
  is asking for it. Camera, screen audio and everything else are refused.
- Main sends `mic.open` / `mic.close` over a control port; the page answers with the state of the
  real track. The island draws teal only from that answer: a listening face, or a small dot when
  another face is showing. If a close isn't confirmed within 1 s, main destroys the page.
- Sound leaves through a second port that goes straight to the speech process: 512 samples
  (32 ms) of 16 kHz, 16-bit mono per message. Main, the UI and the agent never carry it.
- The microphone is open only while a key is held, 60 s at most, never while muted or locked.
- So there is no pre-roll (sound from before the press): that needs a microphone that is always open.
  Instead the page has everything else ready at start and keeps Chromium's audio service awake, with
  no device open. First sound after opening, on the user's laptop: ~80 ms, from ~440 ms the first
  time and 150-230 ms later. Losing 60 ms is enough to turn "Close" into "Loes".
- Host watches the hold keys: one PowerShell process asks Windows about the configured keys only
  (`GetAsyncKeyState`, ~60 times a second), and about Esc while one of them is down.
  `globalShortcut` can't see a key being released, and Windows keeps Ctrl+Esc for itself.
- Only letting go of the key, after at least 0.3 s, sends what was said. A hold that ends any other
  way (Esc, mute, lock, dictation, the time limit, a crash, host losing track of the keys) is
  cancelled and its words are dropped. While the last words are read, Esc is a global shortcut.

## Alternatives considered
- A native capture module in host: more moving parts, and no echo cancellation.
- Letting the island open the microphone: the window that shows untrusted text would hold it.
- A keyboard hook (`uiohook-napi`): sees every key the user presses.

## Consequences
One more renderer and one more PowerShell process run while Totum does. The hold keys aren't
seen while an administrator's window is in front. Esc pressed with Ctrl held also opens Start. Totum's voice must be played by this page for
echo cancellation to work.
