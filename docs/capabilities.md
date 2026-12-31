# Capabilities

The registry of every capability, its tier and status. Update this file whenever
a capability is added or changed (the `add-capability` skill does this).

Tiers: 0 observe · 1 reversible local · 2 local, hard to undo · 3 leaves the machine.

## Test capabilities (milestone 2, dev and test builds only)

Exercise the permission spine against Totum's own database. Not in production
bundles (checked by `production-build.test.ts`).

| Capability | Tier | Status |
| --- | --- | --- |
| `test.echo` (returns text, marked untrusted) | 0 | done |
| `test.note` (undoable note) | 1 | done |
| `test.danger` (clears notes) | 2 | done |
| `test.send` (local outbox) | 3 | done |

## Milestone 3 (real capabilities, `docs/ultron-features.md`)

| Capability | Tier | Scope | Notes | Status |
| --- | --- | --- | --- | --- |
| `system.status` (battery, CPU, RAM, disk, uptime) | 0 | app `windows-system` | OS numbers, trusted | done |
| `media.control` (volume, mute, play/pause, next/prev) | 1 | app `windows-media` | media virtual keys; undo for volume only (ADR 0009) | done |
| `app.open` (installed apps by name) | 1/2 | app `<target>` | scope = shortcut path or packaged id; tier 2 for installers, shells, regedit, admin (ADR 0009); no undo | done |
| `app.close` (an open app by name) | 1/2 | app `<target>` | same names and risky entries as `app.open`; WM_CLOSE to its windows, so the app can ask to save; reports "still open" unless they are gone; never ends a process; refuses Totum and the programs Windows runs on (File Explorer too); no undo; added in milestone 7 | done |
| `reminder.set` (timer, minutes from now) | 1 | app `totum-reminders` | SQLite; main shows a notification; undo = cancel | done |

## Milestone 5 (files and context, `docs/plans/m5.md`)

Files are only ever inside Documents, Downloads and Desktop, named like `Downloads\a.pdf`.

| Capability | Tier | Scope | Notes | Status |
| --- | --- | --- | --- | --- |
| `files.search` (name, type, age) | 0 | app `totum-user-files` | names only; 20 results by default; untrusted | done |
| `files.list` (one folder) | 0 | folder | links never followed; untrusted | done |
| `files.read` (text, PDF, .docx) | 0 | the file's folder | 10 MB and 30 page caps, first 8000 characters; PDF/.docx in a worker with a 15 s limit; untrusted | done |
| `files.open` (default app) | 1 | the file's folder | listed document, picture, music and video types only, the rest refused unasked; no undo | done |
| `context.active` (app, window title) | 0 | app `windows-active-window` | read on call; skips Totum's own windows; titles untrusted | done |
| `clipboard.read` | 0 | app `windows-clipboard` | untrusted; refuses what a password manager marked private, checked again after reading | done |
| `clipboard.write` | 1 | app `windows-clipboard` | log keeps the size only; undo from memory, not after a restart or over an image | done |

## Stage 1: must have

| Capability | Tier | Milestone | Status |
| --- | --- | --- | --- |
| `context.active`: selection and focused file | 0 | later | planned |
| `screen.capture` (active window) | 0 | 4 | planned |
| `files.write` (automatic backup) | 1 | 5 | planned |
| `shell.execute` (PowerShell, scoped folder) | 2 | 5 | planned |
| `email.draft` (Gmail, Outlook) | 1 | 7 | planned |
| `contacts.lookup` (both accounts) | 0 | 7 | planned |

## Stage 1: should have

| Capability | Tier | Status |
| --- | --- | --- |
| `ui.read` (Windows UI Automation tree) | 0 | later |
| `files.contentSearch` | 0 | later |
| `files.move`, `files.rename` | 2 | later |

## Could have / later stages

| Capability | Tier |
| --- | --- |
| `email.send`, `message.send` | 3 |
| `calendar.read` / `calendar.create` | 0 / 3 |
| `browser.*` (Stage 2) | 0-3 |
| `keyboard.type`, `mouse.control` (Stage 3) | 2 |

## Test capabilities (milestone 2; dev and test builds only)

Registered only when `__TOTUM_DEV__` is true; production bundles leave them out.
They touch only Totum's own database (`test_notes`, `test_outbox`).

| Capability | Tier | Scope | Purpose | Status |
| --- | --- | --- | --- | --- |
| `test.echo` | 0 | app `totum-test` | Exercises the grant path | done |
| `test.note` | 1 | app `totum-test-notes` | Exercises audit + undo | done |
| `test.danger` | 2 | app `totum-test-notes` | Exercises the approval dialog (clears notes) | done |
| `test.send` | 3 | account `totum-test-outbox` | Exercises the tier-3 dialog (local outbox only) | done |
