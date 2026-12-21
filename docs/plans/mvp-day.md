# MVP day (2026-12-21)

Goal: by tonight Totum looks and works the way we imagined, in a first version.
An island with eyes at the top of the screen; you type (voice comes next); it
answers with NVIDIA NIM, works with your apps, files and clipboard, asks in the
island before anything risky, and can speak its reply.

## MVP done-when (all in `pnpm dev`)

1. The old window is gone: a black island with eyes sits top centre, clicks pass
   through around it, and the eyes follow the cursor.
2. Click the island (or press the hotkey): the open view shows face + greeting, Recent
   tasks from the audit log, and a message box (the mic button is there, disabled: "voice soon").
3. "battery kitna hai, notepad khol do, aur 2 minute ka timer lagao" runs on NIM:
   think -> act (step text) -> done, 3 of 3 times, and the reminder fires.
4. A tier-2 call expands the island into the approval: Reject focused, Enter and Esc
   reject, only a click approves, eyes flash green on approve.
5. "find the PDF I downloaded this week and tell me what it's about" finds it,
   reads it (as untrusted data) and answers.
6. "copy that summary" puts it on the clipboard.
7. Speak replies (toggle in the open view, off by default): Totum reads the reply aloud
   with Windows' built-in voice, and the island shows Speaking.

Not today: wake word and voice input (M7), email (M8), shell (M6), screen capture.

## Two agents in parallel

Claude Code (Claude Pro limit) does everything touching safety: host, main, IPC,
approvals, capabilities, reviews. Antigravity (`agy`, Google AI Pro quota) does the
island's visual components in parallel, in its own git worktree so the two never edit
the same files. agy follows `AGENTS.md`. Run it from Tandem (agy only mode) or a second
terminal.

Setup once (PowerShell, in the totum folder):

```text
git worktree add ..\totum-ui -b m4-island-ui
```

### Track U: island components (agy, in C:\Users\anupa\Projects\totum-ui, parallel to Session A)

Prompt for agy:

```text
Read AGENTS.md, CLAUDE.md, docs/island.md, docs/design/island/README.md and the
.dc.html files in docs/design/island/. Work only in packages/ui on this branch
(m4-island-ui).

Build the island's visual components in React, matching the design numbers exactly:
- Eyes: props mood (rest, listen, think, act, ask, approved, speak, done, hello,
  muted), scale, lookX, lookY; random blink every 4-6 s (not in rhythm); think =
  eyes squeeze one after the other (no spinner anywhere); respects
  prefers-reduced-motion.
- Island pill: one component that renders each state with the pill sizes and the
  280 ms size transition from the README: rest, listen (teal bars), think, act (step
  text), done (one line), speak (white bars), muted (mic-off icon), approved (green).
- IslandApproval: title, exact action text, scope, tier badge, Reject (focused) and
  Approve; Enter and Esc call onReject; only a click on Approve calls onApprove.
  Props in, callbacks out; no IPC in this component.
- IslandOpen: face with smile + greeting (by time of day), Recent list (props: items
  with text, time, needsYou), Review button, message box (Enter calls onSend), mic
  button disabled with tooltip "Voice coming soon", Stop button when busy, New
  conversation, a "Log" link (callback).
- A dev-only preview page (like the Live prototype) that shows every state with fake
  data, so a person can click through them.
Pure components: props and callbacks only, no window.totum / IPC calls, no new
dependencies (Inter font: leave a TODO, Claude will bundle it). Tests with the
existing ui test setup for: Enter/Esc reject, Approve needs a click, Reject has
focus on mount, each mood renders, reduced motion stops animation.
pnpm typecheck, pnpm test, pnpm lint must pass. Commit in small steps on
m4-island-ui. Final report as AGENTS.md says.
```

Then Session B (Claude) reviews and merges `m4-island-ui` and wires it to main.

## Sessions (Claude Code), in order

Each session: `/clear`, set the model, paste the prompt. Commit per slice. If a 5-hour
limit hits mid-session: fresh session, "Read docs/progress.md and docs/plans/mvp-day.md,
finish the current session's work."

### Session A: NIM + host stall fix (Opus, ~1 h)

Before: the user sets `TOTUM_MODEL_BASE_URL=https://integrate.api.nvidia.com/v1`,
`TOTUM_MODEL_KEY` (NVIDIA key), `TOTUM_MODEL=nvidia/nemotron-3-super-120b-a12b`
(confirm the exact id on build.nvidia.com), and runs the PowerShell tool-call test.

Prompt:

```text
Read docs/plans/mvp-day.md. This is Session A.

1. Model: switch from local Ollama to NVIDIA NIM (env already set:
   TOTUM_MODEL_BASE_URL / TOTUM_MODEL_KEY / TOTUM_MODEL). Same OpenAI-compatible
   provider. Ollama is no longer used: make the Ollama-only parts (keep_alive,
   warm-up load) harmless for a remote provider. Turn the model's reasoning off if
   the model card says how. On HTTP 429 (free tier ~40 requests/min) wait and retry
   once, then tell the user. Update ADR 0008 and progress.md: NIM free tier is for
   testing and may use prompts, so no real personal data until a paid provider.

2. Bug, find the root cause, don't guess: on 2026-12-20, after pnpm dev the host
   stopped answering for minutes. Evidence: Ollama got exactly one request from
   Totum (the warm-up, 200 after 36.66 s) and no later model request ever reached it.
   A chat task got "main: host request timed out { timeoutMs: 120000 }"; then
   /call test.echo showed no grant dialog, "agent request timed out 30000", and later
   "agent: dropped a capability result with an unknown id" (host answered late);
   Log and Grants reads timed out at 5000 ms twice (plus one 600000). Log showed
   "No calls yet". Last night's M3 run worked 3/3. Check anything that blocks host's
   event loop or serialises messages behind the warm-up or a spawned process
   (Start-menu index, battery query, reminders.start), the utility-process port, and
   main's host-client. Add a regression test: host with a slow fake model (36 s
   warm-up) must answer a capability call, an audit.list and a model request on time
   during the warm-up.

Full suite + lint, commit each part, 5-line report. Then tell me to run pnpm dev.
```

After: the user runs `pnpm dev`; Claude (in chat, controlling the screen) runs the
M2 manual check (`docs/plans/m2-manual-check.md`) and the Hinglish task.

### Session B: Milestone 4, the island (Opus plans, Sonnet builds, ~2-3 h)

Prompt (Opus):

```text
/milestone 4

Read docs/plans/mvp-day.md (Session B), docs/island.md and docs/design/island/
(README first). Antigravity built the island's visual components on branch
m4-island-ui (packages/ui only, see its report). First run the boundary-reviewer
on that branch's diff, fix or reject anything wrong, then merge it and wire it up;
don't rebuild what's already there. Match the numbers in the design README.
Scope for today:
- Main: a frameless, transparent, always-on-top window at the top centre of the
  display under the cursor; click-through outside the pill (setIgnoreMouseEvents
  with forward); resized per state; hidden over full-screen apps; the old window
  goes (keep the Log and Grants views reachable from the open view, e.g. a small
  "Log" link that opens them in a normal window).
- UI: Eyes component (all moods, blink every 4-6 s at random, think = eyes as the
  loader, no spinner), states rest / think / act (step text) / ask / approved /
  done / open, plus listen / speak / muted visuals driven by state (voice comes
  later). Eyes follow the cursor when it's near (main sends the cursor position;
  the ui has no screen access).
- Approvals render inside the island: exact action text, scope, tier, Reject
  focused, Enter and Esc reject, only a click approves, the 500 ms guard still in
  main, green flash on approve.
- Open view: face + greeting, Recent (last tasks from the audit log; amber row +
  Review for anything waiting on the user), message box (Enter sends), mic button
  disabled with "voice soon", a Stop button while a task runs, New conversation.
- Global hotkey opens the island with the message box focused.
- Bundle Inter locally (strict CSP). Respect prefers-reduced-motion.
Plan as slices; after I approve, build back to back, commit each, full suite + lint
after each, stop only for my decisions. Done when MVP items 1, 2 and 4 work.
```

After the plan is approved: `/model sonnet` for the build slices.

### Session C: Milestone 5-lite, files + clipboard + context (Sonnet; Opus for review, ~2 h)

```text
/milestone 5

Read docs/plans/mvp-day.md (Session C). MVP scope of milestone 5, via the
add-capability skill (tests: missing grant, approval, audit; content untrusted):
- files.search (0): name, extension, modified date, in Documents, Downloads, Desktop
  (resolve with app.getPath in host). Default limit 20 results.
- files.list (0): one folder inside those roots.
- files.read (0): text from .txt/.md/.csv/.json, PDF and .docx (say why before adding
  any parser dependency; check docs/toolkit.md first). Size cap; untrusted; taint.
- files.open (1): open a found file with its default app; same risky-type rules as
  app.open (no .exe/.bat/.ps1/.lnk/.msi etc.: those ask every time or are refused).
- clipboard.read (0, untrusted) and clipboard.write (1, undo restores the old text).
- context.active (0): foreground app name and window title, read on call only.
Scopes: canonical paths, the TOCTOU note in progress.md applies.
Done when MVP items 5 and 6 work in pnpm dev. Boundary review (Opus) at the end.
```

### Session D (stretch): spoken replies (Sonnet, ~45 min)

```text
Read docs/plans/mvp-day.md (Session D). Add spoken replies: host speaks the final
reply text with Windows' built-in voice (System.Speech via PowerShell, no new
dependency), only when "Speak replies" is on (open view toggle, off by default,
saved). Island shows Speaking while it talks; Stop stops speech. Text is passed
safely (no command injection: stdin or an argument array, never string-built).
Tests, commit, then /handoff.
```

## End of day

- Boundary review (Opus) on the day's whole diff, fix blockers.
- `/handoff`, `git push`.
- Next: Milestone 7 voice (sherpa-onnx wake word + speech-to-text), then 6 and 8.
