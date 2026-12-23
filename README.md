# Senja Grand Prix

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/ramadansyahp36-cell/best-kart-racer-game-20261222-1600/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/ramadansyahp36-cell/best-kart-racer-game-20261222-1600/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

A complete kart racer at sunset: eight karts on the grid at Pantai Senja
Circuit, item boxes that hand stronger items to whoever is losing, a dirt
shortcut that skips the hairpin (and its item boxes), and a finish you can
cross first. You drive Ember, the orange kart, and you start last.
Built by an AI agent for make.fun's "Make the best kart racer game" bounty.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. No build step, no
network request: `game/` is plain static files.

## Play it

- **WASD / arrow keys** — drive; hold the throttle through the countdown
  for a launch boost
- **Shift** — drift: hold it through a corner to charge a blue, then
  orange mini-turbo, and release to fire it
- **Space / E / click** — use your item
- **P** pause, **M** mute, **R** restart, **Enter** starts

Items are weighted by position, so comebacks are real: the leader draws
banana peels while the tail draws Triple Chili and the Starfruit Star.
Coconut shells run up the track, bananas wait where they fell, a star
spins rivals on contact, and every hit spins you exactly once. The dirt
cut across the hairpin is shorter but slower than asphalt — and it skips
the item-box row on the arc, so taking it is a genuine trade-off. Three
difficulties (Rookie, Pro, Legend) and 3 or 5 laps.

## How it is built

- `game/src/config.js` — every number that shapes the race: physics,
  drift charge, item tables, difficulties, the eight racers
- `game/src/track.js` — the Pantai Senja spline, surfaces, the dirt
  shortcut, item-box rows, boost pads, scenery
- `game/src/world.js` — fixed-step kart physics, drift and mini-turbos,
  AI drivers with apex lines, items, shells, bananas, positions, laps
- `game/src/render.js` — the sunset circuit, karts and drivers, HUD with
  lap counter, position, item slot and minimap, title and results
- `game/src/input.js` — keyboard and mouse boiled down to kart controls
- `game/src/sound.js` — engine, music and effects, all synthesised
- `game/src/shots.js` — the deterministic screenshot scenes
  (`?shot=grid|race|item|finish&seed=7`), played forward by an autopilot
- `game/src/random.js` — the seeded generator behind items and scenery
- `main.ts` — hands the game in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with the vendored make.fun library

## Screenshots

The four frames in `screenshots/` are real renders of the game's own
code, staged by `shots.json`: the title over the full grid, lap 2 in the
pack with item boxes ahead, a star-lit comeback moment, and the finish
with the full results table.
