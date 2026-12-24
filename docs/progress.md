# Progress

The handoff note between Claude Code sessions. Read it first; update it last
(`/handoff`). Keep it under ~60 lines: current state, not history.

## Current state

- Milestones 1-4 closed. **M4 (island) closed 2026-12-22** (plan `docs/plans/m4.md`, ADR 0010): the live
  recheck passed all four slice-8 fixes (open view fits, Recent labels, Ctrl+Shift+Space, no happy
  eyes on refusals). **M3 closed 2026-12-20** (plan `docs/plans/m3.md`, ADR 0008):
  in `pnpm dev` on local Ollama `llama3.2:3b`, "battery kitna hai, notepad khol do, aur 2 minute
  ka timer lagao" ran `system.status`, `app.open`, `reminder.set` in 3 of 3 runs (5-16 s each),
  and every reminder fired. Last full run (2026-12-24): 1007 tests green (shared 136, host 271,
  agent 270, ui 120, main 210); typecheck and lint clean. Boundary review: all issues fixed (2 passes,
  ADR 0009: honest tier-1 undo, `tierOf`, app.open asks every time for risky entries).
- **Model since 2026-12-21: NVIDIA NIM** (`nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`), not
  Ollama. The free tier is for testing and NVIDIA may use prompts: **no real personal data until
  a paid provider**. Reasoning is off for NIM (4/4 tasks in ~2 s; on: 4/7 in 19-55 s) and any
  that still comes never leaves host. 429: one wait and retry, then the user is told.
- **Host crash fixed 2026-12-21:** `readLnkHints` decoded an odd number of UTF-16 bytes at an odd
  address, which corrupts memory in Electron's Node only (plain Node is fine), so host died while
  indexing the Start menu. `host-stall.process.test.ts` runs the built host to guard it. The
  2026-12-20 symptom was a hang; only crashes were reproduced (see Known issues).
- Model calls: host's OpenAI-compatible provider (plain fetch), env `TOTUM_MODEL_BASE_URL`,
  `TOTUM_MODEL`, `TOTUM_MODEL_KEY`. Calls go agent -> main -> host; main stamps the task id,
  caps 12 per task; host audits each call (`model.complete`, token counts, never messages).
  The agent has no network (`connect-src 'none'` for good).
- Agent loop (`packages/agent/src/loop.ts`): 10 steps, one retry for bad tool calls, stops on
  `approval_reject_limit`, untrusted results labelled as data, replies list failed steps
  from the real results, the only reasons shown (`reasons.ts` drops the model's own). New conversation restarts the agent (taint resets).
  Main also restarts the agent after a request timeout (no stale run under a new task id).
- Engine re-checks scope and `describe()` right before `run` (`changed_since_asked`).
- Host: `node:sqlite`, `GrantStore`, `AuditLog`, `PermissionEngine`; programs spawned by absolute
  path, cwd System32 (`packages/host/src/os/powershell.ts`).

## Next

1. MVP day (`docs/plans/mvp-day.md`): Session A done; the manual M2 check passed on
   2026-12-22, all 8 steps (Claude ran it on screen).
2. Session B: milestone 4 (island) done.
3. Session E: the four bugs from the 2026-12-22 live check are fixed (claimed actions, launched apps
   to the front, questions on the user's monitor, language mirroring). The 2026-12-24 live check found
   four more, now fixed: stuck scroll gate, plain grant questions (ADR 0012), plain refusals, and
   questions answered with "not done". **Live recheck 2026-12-24 passed.** Two small fixes from it, not
   yet checked live: only the real reason for a failed step, and "I can't do that yet" (with an offer)
   for things Totum has no capability for.

## Done

| Milestone | Date | Notes |
| --- | --- | --- |
| 0 Setup | 2026-10-03 | Context, skills, guardrails, workspace skeleton |
| 1 Process skeleton | 2026-10-03 | Typed IPC, supervised agent + host, agent in sandboxed renderer (ADRs 0002-0004) |
| 2 Permission spine | 2026-11-17 | Engine, grants, audit, dialogs, undo; boundary review done (ADRs 0005, 0007) |
| 3 Agent loop + 4 capabilities | 2026-12-20 | Local model, loop, system.status, media.control, app.open, reminder.set (ADRs 0008, 0009) |
| 4 Island | 2026-12-22 | Island window and UI, questions, Recent, Stop, hotkey, full-screen hide (ADR 0010) |

## Open questions

- Speech-to-text: decided, local sherpa-onnx (ADR 0006, `docs/toolkit.md`).
- Trademark check for the name "Totum".

## Known issues and notes for later

- Main restarts a host that exits, but nothing notices a host that hangs (requests just time
  out). A ping from main would catch it. If host stops answering again, note whether the console
  says "host exited unexpectedly".
- **Milestone 9 (hardening):** an accessible approve path for screen-reader users (e.g.
  hold-to-confirm): approving needs a real pointer click (ADR 0010); DPAPI storage for `TOTUM_MODEL_KEY` (env for now); full `.lnk`
  parser for app.open risk (now a list, ADR 0009); volume undo via Core Audio; denied grants
  match the exact scope only (ADR 0005); `test.danger` approval text can understate what runs;
  undo tokens skip redaction; rejected approvals have no same-action memory.
- Reply language is decided per message in the agent (`language.ts`); the model is told, not checked.
  Main's own errors (e.g. a timeout) are still English.
- A new capability needs its fixed words in `shared/capabilities/labels.ts` and `agent/outcomes.ts`;
  "what can you do?" is answered from those words without the model (`abilities.ts`).
- `missing.ts` lists requests Totum can't do yet (photos, email, closing apps...): when a capability
  for one ships, remove its entry or Totum will keep refusing.
- `claims.ts` is pattern lists: a new capability that acts needs its wordings added there. Clock-time reminders ("at 5 pm") rely on
  the model counting minutes; `reminder.set` takes minutes only (two time fields confused it).
- `media.control` uses SendKeys with VK codes (verified volume up/down here); no live run of
  play/pause/next through the model yet.
- The agent refuses tool names it didn't offer before sending (one retry), so those never reach
  the audit log. Log them if it matters.
- **Stop loses the conversation** (M4): it restarts the agent so nothing of the task keeps running.
- Full-screen hiding is all-displays (Windows says only that a full-screen app is running).
- Questions never expire or shrink by themselves (ADR 0011); there is no "later", only Reject.
- Approval dialog has no Edit yet; planned for M5.
- Trim URLs from agent console logs (`agent-window.ts`).
- Dev: agent code changes need an app restart. `agent-sandbox.test.ts` launches Electron (~10 s).
- If a future milestone reloads chat history into a restarted agent, restore the taint with it.
- Packaging: disable DevTools in the UI window for production; set the AppUserModelId to the
  installer's id (dev uses the Electron path so notifications show).
