# Chat app design (source for the chat app window)

Copied from the "Chat app" boards of the Totum Island Claude Design canvas on 2026-12-22.
Same format as `docs/design/island/README.md` (read that first). Eyes come from
`docs/design/island/Eyes.dc.html`.

| File | What it shows |
| --- | --- |
| `ChatWelcome.dc.html` | New chat: sidebar, face, a greeting that changes per new chat (time of day, the user's name, sometimes Hinglish), composer, 4 suggestions |
| `Chat.dc.html` | Conversation: user bubbles right, Totum left with the eyes as avatar (mood per message), step chips for what ran, an approval card inside the chat, composer |

## Rules carried over from the island

- Colours: page `#0B0B0F`, sidebar `#111217`, borders `#1F2127` / `#2A2C33`, panels `#1C1D22` /
  `#17181D`; teal `#7CF2D5` only for voice and "online"; amber `#FFC266` only when Totum
  needs you; green only for "you said yes".
- The in-chat approval follows the island approval: exact action, scope, tier badge,
  Reject focused, Enter and Esc reject, only a click approves.
- Step chips come from fixed capability labels, never from model text.
- Sidebar: chats grouped by day, search, Online/Offline brain indicator, Private mode
  switch, "Log and permissions".
- Composer: attach, "Use what's on my screen", mic (teal), send. Replies follow the
  language and script of the user's latest message.
- Layout is fluid: the sidebar stacks above the chat on narrow windows.
