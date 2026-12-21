# 0010: The island window, click-only approval, Stop, and the full-screen check

- Date: 2026-12-22
- Status: accepted
- Milestone: 4

## Context
The island replaces the normal window. The sandboxed renderer can't see the screen, so
something else has to handle click-through, the cursor, full-screen apps and stopping a task.

## Decision
- One transparent, always-on-top window, sized to the pill plus its shadow. Main polls the
  cursor (50 ms) for click-through, eye direction and which display to sit on. The Log and
  Grants are a second, ordinary window that may read, undo and revoke, never chat or approve.
- Allowing or approving needs a pointer press and click on the button itself. Keys and
  simulated clicks (UI Automation invoke) can only refuse.
- Stop aborts the task in host, refuses its open questions and restarts the agent, which
  forgets the conversation.
- "Is a full-screen app running" comes from one long-lived PowerShell process in host calling
  `SHQueryUserNotificationState` every 2 s. If it dies or hangs, the island stays visible.
- Inter is bundled from `@fontsource-variable/inter` (OFL); the CSP allows no remote or data fonts.

## Alternatives considered
- `koffi` for the Windows call: lighter to run, but a native module and a new FFI surface.
- Stopping only the agent loop with a message: a hung or steered agent could ignore it.
- Keyboard approval: a stray Enter, or Totum's own future UI automation, could approve.

## Consequences
Screen-reader users can't approve yet (milestone 9: hold-to-confirm). One extra PowerShell
process runs while Totum does. The island hides on every display, not only the full-screen one.
