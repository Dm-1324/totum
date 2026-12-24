# 0014: One question when a step needs a grant and an approval

- Date: 2026-12-25
- Status: accepted
- Milestone: 5 (fix after the MVP live check)

## Context
A step shaped by outside content (or tier 2/3) with no grant yet asked twice in a row: may this
capability touch this scope, then may this exact call run. Two dialogs for one step teach
people to click without reading.

## Decision
When both are missing, host sends one approval ask with `grantsSession: true`: the exact action
and scope, and a line saying approving also allows it there until Totum closes. Only `approve`
answers it. It counts against both the grant-question and the rejection limits, and refusing it
is remembered for that target for the rest of the task.

## Alternatives considered
- Approving without storing a grant: the dialog would ask the same way each time anyway, but an
  unshaped tier 0/1 step later would ask again for a scope the user just approved.
- A grant question that also runs the call: grants don't show the exact action.

## Consequences
`always` is never offered for such steps. A grant still never replaces an approval: the next
shaped or tier 2/3 step asks again. Grant questions are now only for unshaped tier 0/1 steps.
