# 0015: Spoken replies with Windows' built-in voice

- Date: 2026-12-25
- Status: accepted
- Milestone: MVP day, Session D

## Decision
Host speaks the final reply with System.Speech in Windows PowerShell: no new dependency. Text
goes on stdin as base64. One process per reply, so Stop and Esc kill it and the sound ends at
once. Host owns the "Speak replies" setting (SQLite, off by default); main sends every reply and
host decides. Hindi and Hinglish replies use an installed hi-IN voice if there is one.

## Consequences
- System.Speech sees only the classic (SAPI) voices, not the newer ones added in Windows
  settings, so many PCs have no Hindi voice for it: the default voice is used and reads
  Devanagari badly or not at all. A better voice belongs to the voice milestone.
- Speech starts about a second after the reply (PowerShell start-up).
