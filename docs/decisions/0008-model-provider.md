# 0008: One OpenAI-compatible model provider in host; model calls routed agent -> main -> host

- Date: 2026-12-20
- Status: accepted (updated 2026-12-21: NVIDIA NIM instead of local Ollama)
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

## Update 2026-12-21: NVIDIA NIM
- The model is now NVIDIA NIM, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`, through the
  same provider and env variables. Ollama is no longer used.
- **The NIM free tier is for testing, and NVIDIA may use the prompts. No real personal data
  goes through it until Totum is on a paid provider.**
- Correction: remote providers do not ignore unknown fields. NIM answers HTTP 400 to
  `keep_alive`. `keep_alive`, `reasoning_effort` and the warm-up now go only to a model on
  this machine (localhost, 127.0.0.1, ::1).
- It is a reasoning model; host turns reasoning off for NIM only
  (`chat_template_kwargs: {enable_thinking: false}`). Measured on the M3 Hinglish task with fake
  capabilities: off, 4 of 4 correct in about 2 s; on, 4 of 7 correct in 19-55 s, with steps
  claimed but never run.
- As a backstop, no reasoning leaves host: NIM sends reasoning in `reasoning_content`, which host never reads;
  `<think>` text is stripped from the reply and from in front of tool arguments. A reply cut
  off while reasoning is an error, not an empty "Done.".
- HTTP 429 (about 40 requests a minute): host waits (Retry-After, at most 30 s; 10 s if not
  given) and retries once, inside the 90 s call timeout. Then `model_rate_limited` tells the user.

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
