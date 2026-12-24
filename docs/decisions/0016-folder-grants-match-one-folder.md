# 0016: A folder grant covers that folder only

- Date: 2026-12-25
- Status: accepted
- Milestone: 5 (boundary review)

## Context
Grants on a folder also covered everything under it. files.read and files.open are scoped to the
file's folder, so "Read notes.txt?" on a file directly in Documents, answered "Always allow", let
every file in the whole tree be sent to the model from then on. The Hinglish and Hindi questions
didn't say so.

## Decision
`scopeCovers` matches folders exactly (canonical path, ignoring case). files.list reads one level,
so exact is right there too. Older `always` grants narrow by themselves; no migration.

## Alternatives considered
- Saying "and below" in every language: honest, but a question about one file still opened a tree.
- Granting the single file: a question per file, and people stop reading them.

## Consequences
Work across subfolders asks more often. A grant still covers every present and future file directly
in the folder. A capability that needs a project tree (files.write, shell.execute) must add an
explicit "this folder and everything in it" scope that the dialog names.
