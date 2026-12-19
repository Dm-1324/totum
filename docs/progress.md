# Progress

The handoff note between Claude Code sessions. Read it first; update it last
(`/handoff`). Keep it under ~60 lines: current state, not history.

## Current state

- Milestones 1-2 closed. **M3 done-when met 2026-12-20** (plan `docs/plans/m3.md`, ADR 0008):
  in `pnpm dev` on local Ollama `llama3.2:3b`, "battery kitna hai, notepad khol do, aur 2 minute
  ka timer lagao" ran `system.status`, `app.open`, `reminder.set` in 3 of 3 runs (5-16 s each),
  and every reminder fired. Last full run: 619 tests green (shared 126, host 200, agent 51,
  ui 65, main 177); typecheck and lint clean. Boundary review: see Next.
- Model: host's OpenAI-compatible provider (plain fetch), env `TOTUM_MODEL_BASE_URL`,
  `TOTUM_MODEL`, `TOTUM_MODEL_KEY`. Calls go agent -> main -> host; main stamps the task id,
  caps 12 per task; host audits each call (`model.complete`, token counts, never messages).
  The agent has no network (`connect-src 'none'` for good).
- Agent loop (`packages/agent/src/loop.ts`): 10 steps, one retry for bad tool calls, stops on
  `approval_reject_limit`, untrusted results labelled as data, replies list failed steps
  ("Not done: ...") from the real results. New conversation restarts the agent (taint resets).
  Main also restarts the agent after a request timeout (no stale run under a new task id).
- Engine re-checks scope and `describe()` right before `run` (`changed_since_asked`).
- Host: `node:sqlite`, `GrantStore`, `AuditLog`, `PermissionEngine`; programs spawned by absolute
  path, cwd System32 (`packages/host/src/os/powershell.ts`).

## Next

1. **M3 boundary review: FAIL, 6 issues; 5 and 6 fixed** (fallback Windows path now fails
   closed; spawned programs don't inherit `TOTUM_MODEL_*`). Still open:
   - (1) Decision for the user: app.open is tier 1 with an undo that refuses, which breaks
     host.md. Either move it to tier 2, or amend host.md and the tier guide in an ADR.
   - (2) app.open: grant scope and dialog should name the target (.lnk path / packaged id), not
     the display name; index dedupes "Notepad" and "Notepad++" by normalized name.
   - (3) app.open: Start-menu names reach the model as `untrusted: false` (ambiguous list,
     `output.opened`). Plan: mark the list untrusted; `opened` echoes the model's own words.
   - (4) media.control undo: mute/play_pause/next/prev can't be undone honestly (no token);
     volume undo should check the level (Core Audio) or be documented.
   Then re-run boundary-reviewer, `/handoff`, close M3.
2. Milestone 4 (island) per `docs/build-plan.md`.
3. The manual M2 check (`docs/plans/m2-manual-check.md`) was never run by Claude: do it once.

## Done

| Milestone | Date | Notes |
| --- | --- | --- |
| 0 Setup | 2026-10-03 | Context, skills, guardrails, workspace skeleton |
| 1 Process skeleton | 2026-10-03 | Typed IPC, supervised agent + host, agent in sandboxed renderer (ADRs 0002-0004) |
| 2 Permission spine | 2026-11-17 | Engine, grants, audit, dialogs, undo; boundary review done (ADRs 0005, 0007) |

## Open questions

- Speech-to-text: decided, local sherpa-onnx (ADR 0006, `docs/toolkit.md`).
- Trademark check for the name "Totum".

## Known issues and notes for later

- **Milestone 9 (hardening):** DPAPI storage for `TOTUM_MODEL_KEY` (env for now); denied grants
  match the exact scope only (ADR 0005); `test.danger` approval text can understate what runs;
  undo tokens skip redaction; rejected approvals have no same-action memory.
- Small model limits (llama3.2:3b): replies sometimes switch Hinglish to Devanagari; it once
  claimed a refused step (now caught by "Not done"). Clock-time reminders ("at 5 pm") rely on
  the model counting minutes; `reminder.set` takes minutes only (two time fields confused it).
- `media.control` uses SendKeys with VK codes (verified volume up/down here); no live run of
  play/pause/next through the model yet.
- The agent refuses tool names it didn't offer before sending (one retry), so those never reach
  the audit log. Log them if it matters.
- The task view has no Stop button yet (ui rules); arrives with the island (M4).
- Approval dialog has no Edit yet; planned for M5.
- Trim URLs from agent console logs (`agent-window.ts`).
- Dev: agent code changes need an app restart. `agent-sandbox.test.ts` launches Electron (~10 s).
- If a future milestone reloads chat history into a restarted agent, restore the taint with it.
- Packaging: disable DevTools in the UI window for production; set the AppUserModelId to the
  installer's id (dev uses the Electron path so notifications show).
