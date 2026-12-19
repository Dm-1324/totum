# 0008: One OpenAI-compatible model provider in host; model calls routed agent -> main -> host

- Date: 2026-12-20
- Status: accepted
- Milestone: 3

## Context
The agent loop needs a model. Tonight's target is a local model (Ollama, `llama3.2:3b`:
3 correct tool calls in 1.4 s warm, ~30 s cold load from a USB drive), with NVIDIA NIM and
Gemini later. Provider keys must never sit in the sandboxed agent window, and the agent
should keep `connect-src 'none'` (ADR 0004).

## Decision
- One provider, OpenAI-compatible `POST {base}/chat/completions`, in `packages/host`
  (plain `fetch`, no new dependency), behind the provider-neutral `ModelProvider`
  interface in `packages/shared/src/model.ts`: `complete({messages, tools}) -> {text,
  toolCalls, usage}`. Non-streaming.
- Config from env, read by host only: `TOTUM_MODEL_BASE_URL`, `TOTUM_MODEL_KEY`
  (optional for Ollama), `TOTUM_MODEL`. Switching to NIM or Gemini's OpenAI endpoint is an
  env change.
- Ollama specifics, sent to every provider (others ignore unknown fields):
  `reasoning_effort: "none"` (thinking off), `keep_alive: "30m"`; host sends a warm-up
  request when it starts; any `<think>…</think>` block is stripped from replies.
  System prompt + tool list stay well under the 4096-token context.
- Model calls travel agent -> main -> host (`model.request` / `model.result`). Main stamps
  the task id and refuses calls outside a task (audited) and beyond 12 per task. Host
  audits each call as a `model.complete` row: provider host, model, token counts; never
  the messages.
- `app.open` (tier 1) has an honest undo: it refuses (`not_undoable`, "close it
  yourself"). Killing processes by name could close the user's other windows. It
  launches only entries from host's own index: Start-menu `.lnk` files plus packaged apps
  from the OS Start list (`Get-StartApps`), because Windows 11 Notepad has no `.lnk`.

## Alternatives considered
- Model calls from the agent with `fetch`: the key would live in the agent window and the
  CSP would need a provider host. Rejected.
- Provider SDKs (openai, @google/genai): a dependency per provider for one endpoint shape.
- Claude API now (build-plan recommendation): kept for later; it is not OpenAI-compatible,
  so it becomes a second `ModelProvider` implementation, not an env change.

## Consequences
- The CLAUDE.md exception for the agent's model adapter now means "builds requests and
  sends them over the bridge"; the agent has no network at all.
- Keys sit in the environment until milestone 9 moves them to DPAPI storage in host.
- Each model call takes a main hop; negligible next to model latency.
