# Totum roadmap (agreed 2026-12-22)

The final goal: a personal assistant that works with you all day. You ask, it plans,
shows the plan, does the work across your apps, checks its own result, and reports.
It talks, listens, remembers you, sits in your meetings, and can reach you on WhatsApp
or by phone. The rule that keeps it from becoming Ultron: **the more Totum can do, the
clearer the plan it shows first. You approve outcomes, not every click, and anything
that sends, posts, pays or deletes always waits for you.**

`docs/build-plan.md` holds the milestone details and done-when lines; this file is the
order and the big picture. Each milestone gets its own plan in `docs/plans/` when it starts.

## Now: a daily-usable Totum

1. Bug fixes from the 2026-12-22 live check: a reply must never claim an action with no
   successful result; launched apps come to the front; questions appear on the monitor
   the user is on; replies mirror the user's language and script per turn.
2. Files, clipboard, active window (Session C of `docs/plans/mvp-day.md`).
3. Spoken replies with the Windows voice (Session D).
4. Offline brain: local model (Ollama, `llama3.2:3b`) when the online model is
   unreachable; Private mode forces local; the island shows when it's offline.
5. Chat app: a second window beside the island, built from the "Chat app" boards in
   the Totum Island design (`docs/design/`), sharing conversations, approvals and the log.

## Then

| # | Milestone | What you get |
| --- | --- | --- |
| 7 | Voice | push-to-talk, "Hey Totum" / own phrase / clap, local speech-to-text (sherpa-onnx), Kokoro voice, conversation mode with barge-in, dictation into any app; language follows the speaker per sentence |
| 8 | Brain | setup chat and "About you" profile; "remember that…"; memory page (see, edit, delete); only the relevant memories go with each request; suggestions and routines from the log; import memories from Claude / ChatGPT. Memories come only from the user or approved suggestions, never from files, web or email |
| 9 | Browser hands | Totum's own browser profile (user signs in once); YouTube Music, websites, forms; page content is untrusted |
| 10 | Long tasks + delegation | plan -> approve once -> run with progress on the island -> self-review with screenshots -> report; coding and website work delegated to Claude Code / Antigravity in a project folder (Tandem pattern), never by driving the claude.ai website |
| 11 | App hands + screen vision | Windows UI Automation (FlaUI) first; screen + mouse/keyboard as fallback (tier 2) |
| 12 | Meeting companion | Meet / Teams: system audio + mic, local live transcript, notes, decisions, action items to a task board; "what did Rahul say?" during the call; visible recording state and a "Totum is taking notes" message (consent) |
| 13 | WhatsApp | message Totum from your phone, and let it read / send WhatsApp (see below) |
| 14 | Phone calls | Totum can call you (task done, meeting in 5 min, needs approval) and you can call it with voice commands (see below) |
| then | Email, hardening, installer | email drafts (Gmail, Outlook); injection tests, crash resume, cost meter, sounds, DevTools off, installer |

A paid, image-capable model is needed from milestone 9 on (Claude API or Gemini on AI Pro
credits): NVIDIA NIM's free tier is for testing only.

## WhatsApp (milestone 13): options found 2026-12-22

| Option | What it is | Fit |
| --- | --- | --- |
| `lharries/whatsapp-mcp` (MIT, Go, ~6k stars) | links to a WhatsApp account as a WhatsApp Web device; read chats, search, send | most popular; unofficial, so automating a number risks restriction or a ban |
| `personal-whatsapp-mcp` (pip) | self-hosted, one number, QR link, local web UI | same approach, simpler to run |
| Meta WhatsApp Cloud API (official) | a business number Totum owns; you message it | safe and supported; can't read your personal chats |

Plan: start with the official Cloud API on a separate number ("Totum's WhatsApp") so you
can message Totum from anywhere. Reading or sending from your own personal chats only via
an unofficial bridge, opt-in, on your own risk, preferably on a second SIM. Capabilities:
`whatsapp.read` (0, untrusted), `whatsapp.send` (3, always asks). Inbound messages count as
commands only from your own number; everything else is untrusted data.

## Phone calls (milestone 14): options found 2026-12-22

| Option | What it is | Notes |
| --- | --- | --- |
| `jaylfc/dialtone` | framework-agnostic VoIP/IVR service connecting any agent to a real number via Twilio | best fit for a custom agent like Totum; check licence |
| `hail-hq/hail` | phone number + email inbox for agents, self-hostable (Docker), LiveKit | AGPL-3.0: fine for personal use; licence trap if Totum is ever distributed with it modified |
| `AgentLineHQ/AgentLine` | FastAPI + SignalWire + Deepgram, MCP, inbound/outbound + SMS | small and young |

Plan: Totum calls **you** first (alerts, "your task is done", "approve on the island"),
then you can call Totum. Calling anyone else is tier 3: asks every time and states it's
an AI at the start of the call. Costs: numbers and minutes are paid (Twilio / SignalWire /
Telnyx); Indian numbers need KYC, so a provider with Indian support may be needed.

Both need a public address for incoming messages and calls, and the laptop sits behind
a home router: use a small relay on the Oracle Always Free server, which forwards to the
laptop over an outbound connection. Keys stay in host (DPAPI), never in the relay's logs.
