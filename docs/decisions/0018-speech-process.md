# 0018: Speech runs in its own process, on sherpa-onnx

- Date: 2026-12-30
- Status: accepted
- Milestone: 7

## Context
Reading speech takes hundreds of milliseconds of solid CPU work in native code. In host it would
hold up the permission engine, and a native crash would take host down.

## Decision
- A second utility process, "Totum speech", with its code in `packages/host/src/speech`. It starts
  only once the models are on disk and checked (ADR 0019).
- It hears the microphone, so it can do little else: lint allows it only `path` and `module` from
  Node, `@totum/shared` and the model list. It is started with a bare environment (no model key) and
  has no database. It sends main text, never sound, and its text is not logged.
- Sound is kept in memory for one turn and then overwritten. Silence is never read, because models
  invent words for it. Long speech is read in pieces, cut at pauses.
- Sound that arrives 1.5 s or more after a turn ended means the microphone is on when it shouldn't
  be: speech tells main, and main destroys the audio page.
- Engine: `sherpa-onnx-node` 2.0.4 (Apache-2.0) with `sherpa-onnx-win-x64` (25 MB). One library for
  speech to text, voice detection, the wake word and the voice. It uses Node-API, so it needs no
  rebuild for Electron. The build copies it to `out/native`, as a native module can't be bundled.

## Alternatives considered
- In host, on a worker thread: a native crash still ends host.
- whisper.cpp: no wake word or voice, and Whisper invents words on silence.
- A cloud service: the user's voice would leave the PC.

## Consequences
About 1 GB of memory while Totum runs, nearly all of it the English model, and about 5 s after
start before voice is ready.
