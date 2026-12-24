# 0012: A grant question names its target in the user's language

- Date: 2026-12-24
- Status: accepted
- Milestone: 4 (fix after the live check)

## Context
The grant question showed the capability's description, which is written for the model
(examples, JSON), and its id. Only host knows which app a name resolved to, and a packaged
app id is hard to read. Host never learns the user's language.

## Decision
A capability may implement `targetName(input)`; host sends the result with the grant question.
The title and one short line are fixed words per capability in `shared/capabilities/labels.ts`,
in the task's language, which main adds from the agent's call. The scope stays below the name.

## Alternatives considered
- Showing `describe(input)`: host writes it in English, and a grant covers more than one call.
- Sending the language to host: host needs no words, so it needs no language.

## Consequences
Names can come from other programs, so the exact scope is always shown and hidden characters
are written out. A new capability needs its words in `labels.ts`; until then the question falls
back to its id and description. Approvals still show host's exact action, in English.
