# 0020: Shruti for Hindi and Hinglish, Parakeet for English

- Date: 2026-12-30
- Status: provisional, until measured on the user's own 20 phrases
- Milestone: 7

## Context
The user speaks English, Hindi and Hinglish, often in one sentence. No single small model does all
three well, and models that invent words on silence are out.

## Decision
Shruti (Udgam Labs, Apache-2.0, 53 MB) reads every turn first. If its answer has any Hindi script,
that is the answer: it writes Hindi in its own script and English words in Latin letters. If not,
the turn was English, and Parakeet TDT 0.6B v2 int8 (NVIDIA, CC-BY-4.0, credit shown, 661 MB) reads
it again. The live text while talking comes from Shruti alone.

Measured on this laptop (i5-9300H), 41 public clips of about 5 s, wrong words:

| Reader | Hinglish (16) | Hindi (9) | Indian English (16) | Average time |
|---|---|---|---|---|
| Shruti | 31% | 49% | 24% | 0.6 s |
| Parakeet | 84% | 108% | 9% | 0.6 s |
| Both, as above | 30% | 49% | 9% | 0.8 s |

The numbers are pessimistic for Hindi and Hinglish: these clips' reference texts spell English
words in Hindi script, and several don't match their recording. In the built app, 12 clips played
at normal speed all went to the right model; the text came 0.4 to 0.9 s after the end of Hindi and
Hinglish speech, and 0.9 to 1.6 s after English.

## Alternatives considered
- `lipi-hn`: non-commercial licence.
- Whisper-Hindi2Hinglish-Swift: 1,676 invented words on 100 silent clips in Shruti's comparison.
- Shruti alone: 1 GB less memory, but more than twice the errors in English.

## Consequences
English takes two readings, so it is the slowest. While someone speaks English, the live text can
briefly show Hindi script. `scripts/voice-phrases.mjs` repeats the table on the user's own phrases;
this ADR becomes accepted, or changes, after that.
