# 0011: An open question waits for the user, with no time limit

- Date: 2026-12-24
- Status: accepted
- Milestone: 4 (fix after the live check)

## Context
"Open Microsoft Store" ended `not_granted`, approver Nobody: the question was on the other
monitor. Three timers could end a question by themselves (main 5 min, host 6 min, main's
call timeout 10 min), and losing focus shrank it to the pill.

## Decision
A question stays on screen until the user answers it, presses Stop, or its process goes away.
No timer ends it, and losing focus doesn't put it aside. A new question appears on the monitor
with the cursor. The agent's and host's request timeouts pause while one is open.

## Alternatives considered
- A longer expiry: still ends by itself, only later.
- Keeping "set aside on click-away": the window can't tell a click elsewhere from an app
  coming to the front, which launched apps now do (`packages/host/src/os/front.ts`).

## Consequences
Waiting is still fail-closed: nothing runs without a click, and the engine re-checks scope and
description right before running. Putting a question off now means rejecting it. `timeout` is
left only for "no window to ask in".
