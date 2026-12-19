# Dawn Mail Run

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Rain-123-png/dawn-mail-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Rain-123-png/dawn-mail-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A dawn archipelago mail-flight game for the
[make.fun best-flight-game bounty](https://make.fun/bounty/best-flight-game-20261219-1200).
You fly the morning mail in a teal prop plane as the sun comes up over the
bay: thread the glowing rings, drop the crate on the harbour raft, refuel
at Gull Rock, slalom home through the strait, and bring her back to
Kestrel Field for a grade. Fuel, airframe and the stall all have opinions.

## Play

Serve `game/` with any static HTTP server and open `index.html` in desktop
Chrome. No build step, no network requests: Three.js is vendored under
`game/vendor/`, every model is built from primitives and canvas textures,
and every sound is synthesised with WebAudio.

## Controls

| Keys | Action |
| --- | --- |
| ↑ ↓ ← → or mouse | pitch & roll (pull back / mouse low = nose up) |
| W / S | throttle |
| A / D | rudder |
| Space | drop the mail crate |
| B | brake |
| C | cockpit / chase camera |
| P | pause |
| R | restart sortie |
| M | mute |

Rotate at about 55 knots; the stall horn sounds below 45. The cockpit view
has a live six-pack instrument panel, moving yoke and throttle lever.

## The run

1. **Wheels up** — take off from Kestrel Field (+100).
2. **Ring run over the bay** — three glowing rings (150 each, 220 dead
   centre, 60 and a dent if you clip the rim).
3. **Mail drop** — parachute the crate onto the raft (up to 400 for a
   bullseye).
4. **Refuel at Gull Rock** — land and stop: fuel, repairs, fresh mail (+300).
5. **Slalom home** — four low rings through the strait.
6. **Bring her home** — land at Kestrel Field and stop for a time bonus
   and an S/A/B/C/D grade.

Smooth landings pay 200, firm ones 110, hard ones 40 and a repair bill.
Full throttle burns about 16% of the tank in 77 seconds, so the Gull Rock
stop is a real decision, not a formality.

## Layout

- `game/src/flight-model.js` — arcade flight physics (pure, headless-tested)
- `game/src/terrain.js` — islands, harbour town, lighthouse, runways, raft
- `game/src/sky.js` — dawn shader dome, clouds, light rig
- `game/src/aircraft.js` — the plane and its cockpit instrument panel
- `game/src/missions.js` — the mail-run stage chain, rings, crate, scoring
- `game/src/hud.js` — canvas HUD: dials, horizon, compass, mission card
- `game/src/input.js`, `game/src/audio.js` — controls, synthesised sound
- `game/src/main.js` — boot, cameras, particles, game-state flow
- `main.ts` — make.fun hand-in: copies `game/` + `screenshots/`, writes
  `dossier.json` via `vendor/makefun-game.ts`

## License

MIT — see `LICENSE`. Three.js (r160) is vendored under its own MIT license.
