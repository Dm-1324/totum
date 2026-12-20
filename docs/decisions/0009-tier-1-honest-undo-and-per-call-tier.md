# 0009: Tier 1 means "low harm, reversible in one step"; a call can raise its own tier

- Date: 2026-12-20
- Status: accepted
- Milestone: 3

## Context
The M3 boundary review found `app.open` (tier 1) has an undo that always refuses, and
`media.control` can't undo mute, play/pause or track skips honestly. The rule said tier 1
must be fully undoable by Totum. Closing an app by process name could close the user's
other windows; a blind toggle can't know whether the user changed it since. Asking approval
every time for "notepad khol do" or "volume kam karo" defeats the point. Separately, some
Start-menu entries are not harmless: a shortcut can start a shell, an installer or an
elevated program.

## Decision
- Tier 1 = changes only local state, low harm, and reversible by the user in one obvious
  step (close the app, press the key again). Totum implements `undo` where it can do so
  honestly; where it can't, `run` returns no undo token, the log shows the step as not
  undoable, and `undo` refuses with `not_undoable`. Tier-1 capabilities still must define
  `undo` (the engine checks).
- Capabilities may rate a single call higher with `tierOf(input)` (contract change in
  `packages/shared/src/capability.ts`). The engine takes the higher of the spec tier and
  `tierOf`; a throwing `tierOf` counts as tier 2. The rated tier drives grants (no `always`
  above tier 1), approvals and the audit row.
- `app.open` rates these entries tier 2 (approval every time, reason shown in the dialog):
  installers, uninstallers and setup; terminals and shells (cmd, PowerShell, Windows Terminal,
  WSL and its distros, Git Bash); the registry editor; anything that runs as administrator.
  Host decides from the display name (also "remove", "repair"), the packaged app id, and the
  `.lnk` file itself: its run-as-administrator header flag; shell and system programs named in
  it (cmd, PowerShell, wt, WSL, bash, regedit, mshta, wscript, cscript, msiexec, rundll32,
  regsvr32, conhost, forfiles, schtasks, unins*.exe); and script or installer files as targets
  (.bat .cmd .ps1 .vbs .js .wsf .hta .msi .reg ...). An unreadable or malformed shortcut counts
  as risky. A name that resolves to no entry is scoped `name:<text>`, which never equals a real
  target. A full `.lnk` parser (target ID list, LinkInfo, string data) is on the milestone 9 list.
- Engine refusals (`rejected`, `not_granted`) use fixed wording and never quote `describe()`
  or the scope, which can hold outside text such as an app's display name.

## Alternatives considered
- Move `app.open` and `media.control` to tier 2: safest, but every everyday request shows a
  dialog.
- Undo `app.open` by killing the launched process: packaged apps and single-instance apps
  reuse processes, so this could close windows the user opened.

## Consequences
- `.claude/rules/host.md` and the add-capability tier guide state the new tier-1 rule.
- Risk detection is a list, not a proof: a shortcut to an ordinary-looking program can still
  do harm. Grants name the exact target (shortcut path or packaged id), so a grant never
  silently moves to a different program.
- `media.control` volume undo presses the inverse key; at 0% or 100% it is approximate.
  Checking the actual level needs Core Audio (milestone 9).
