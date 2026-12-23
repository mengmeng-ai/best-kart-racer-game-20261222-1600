# Sundae Sprint GP

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/mengmeng-ai/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/mengmeng-ai/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

A tiny, original top-down kart racer in plain HTML/CSS/JavaScript — no build
step, no network requests, every sound synthesized with WebAudio.

Race three laps of **Sundae Coast** against seven AI rivals (Mabel, Pip,
Ziggy, Noor, Bram, Suki and Otto). Start 4th on the grid, fight through the
pack, and cross the finish line first.

## How to play

Serve the `game/` folder with any static server (or run `node serve.ts` in
this repo) and open it in desktop Chrome. Click **START RACE** or press Enter.

- **W A S D / arrow keys** — drive and steer
- **Shift** (or hold the mouse button) — drift through corners; release a
  charged drift for a mini-turbo
- **Space** (or click the item slot) — use the item you are holding
- **P / Esc** — pause · **R** — restart · **M** — mute

## Racecraft

- **Item boxes** glow on the racing line. They hand out a **Turbo Chili**
  boost, a **Bubble Shield**, a **Slippy Peel** trap, or a **Seeker Sprocket**
  that hunts the kart ahead. Racers at the back draw stronger items, so
  comebacks are always on.
- **Boost pads** (orange chevrons) reward the brave line.
- A **gravel shortcut** (watch for the wooden sign) cuts the top-right
  hairpin: shorter, but the loose surface scrubs your speed — worth it
  only with a clean entry, ideally carrying a Turbo Chili.
- Grass is slow, kerbs are fine, and a charged drift is the fastest way
  through the esses.
- The HUD tracks position, lap, race time, live standings and a minimap;
  the results screen shows the podium and full classification.

## Screenshots

![Racing lap 2 with item boxes ahead](screenshots/1-cover-race.jpg)
![Countdown on the starting grid](screenshots/2-grid.jpg)
![Charged drift on the final lap](screenshots/3-drift-items.jpg)
![Crossing the finish line first](screenshots/4-finish.jpg)

## Source layout

- `game/src/main.js` — game flow: title, countdown, race, results, input
- `game/src/track.js` — Sundae Coast spline, pre-rendered circuit art, surfaces
- `game/src/karts.js` — racers, driving model, AI rivals, lap/position maths
- `game/src/items.js` — item boxes, peels, sprockets, comeback-weighted draws
- `game/src/render.js` — karts, HUD, minimap, title/countdown/results screens
- `game/src/audio.js` — synthesized engine, music loop and effects
- `main.ts` — hands `game/` and `screenshots/` in with a dossier

## License

MIT — see [LICENSE](LICENSE).
