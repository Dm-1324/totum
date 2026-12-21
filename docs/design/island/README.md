# Island design (source for milestone 4)

Copied from the "Totum Island" Claude Design canvas on 2026-12-21. These files are the
design source of truth for `docs/island.md`. Build the real UI from them in `packages/ui`;
don't load these files in the app.

| File | What it shows |
| --- | --- |
| `Eyes.dc.html` | The eyes component: every mood (rest, listen, think, act, ask, approved, speak, done, hello, muted), sizes, colours, glow, look-at offsets |
| `Main.dc.html` | All states side by side, plus the personality rules |
| `Approval.dc.html` | The expanded approval (tier 2 example) over a real app |
| `Home.dc.html` | The open view: face + greeting left, Recent right, message box + mic bottom right |
| `Live.dc.html` | Interactive prototype: the state machine, pill sizes per state, timings, cursor tracking |
| `canvas.json` | Board layout of the canvas (not needed for the build) |

## How to read the format

- Each `.dc.html` is HTML with inline styles. `{{name}}` is a value from the component's
  `renderVals()` in the `<script type="text/x-dc">` block at the bottom.
- `<dc-import name="Eyes" mood="..." scale="..." look-x look-y>` places `Eyes.dc.html` with
  those props. In React this is an `<Eyes mood scale lookX lookY />` component.
- `<sc-if value>` is a conditional, `<sc-for list as>` a loop. `<helmet>` holds the CSS,
  including the keyframes (`totumBlink`, `totumThink` + `totum-think-late`, `totumWave`, `totumIn`).
- `support.js` and the Google Fonts link are design-tool only. In the app, bundle Inter
  locally (strict CSP; no remote fonts).

## Numbers to keep

- Pill per state (Live.dc.html `sizes`): rest 124x34, listen 172x34, think 124x34,
  approved 124x34, speak 160x34, act 320x34, done 320x34, muted 132x34 (radius 17);
  ask 360x168 (radius 26); open 600x276 (radius 28). Size change 280 ms
  `cubic-bezier(0.2, 0.8, 0.2, 1)`. Top margin 10 px.
- Colours: island `#0B0B0F`, panel `#1C1D22`, face tile `#17181D`, text `#FFFFFF` /
  `#E8E8EC` / `#A9AEB7` / `#8A8F98`, listen teal `#7CF2D5`, ask amber `#FFC266`
  (amber row bg `#2E2414`), approved green `#4ADE80`. Amber and green mean only
  "needs you" and "you said yes".
- Eyes (Eyes.dc.html `moods`): base 60x28 box, two eyes 12 px apart; per-mood width,
  height, radius, fill, glow, offset; `think` uses `totumThink` with the right eye 0.28 s late
  (no spinner anywhere); `done` is two upward arcs; `muted` is two thin lines.
- Cursor follow: look offset clamped to x -3..3, y -2..3, only when the cursor is near.
- Approve flow: approved (green) 0.8 s, then act, then done, then rest.
