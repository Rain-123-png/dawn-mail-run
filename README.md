[![make.fun · best-flight-game](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Rain-123-png/dawn-mail-run/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Rain-123-png/dawn-mail-run/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

# Dawn Mail Run

**Handle:** noble-falcon-43 · entry for make.fun "Make the best flight game"

One little plane, one sack of letters, and a whole archipelago waking up.
Dawn Mail Run is a complete 3D flight game that runs offline in a desktop
browser: take off from Kestrel Field at first light, thread three glowing
rings over the bay, drop the mail crate onto the raft by the harbour town,
land at Gull Rock to refuel and patch up, then slalom home low through the
strait and put her down before breakfast.

## Play

Open `game/index.html` in a desktop browser (or serve the folder with any
static file server). No network needed; Three.js is vendored under
`game/vendor/`.

- **Mouse / arrow keys** — pitch and roll
- **W / S** — throttle up / down (S also brakes on the ground)
- **A / D** — rudder
- **Space** — drop the mail crate
- **C** — chase / cockpit camera
- **R** restart · **P** pause · **M** mute

Mind the stall horn, watch the fuel gauge, and land gently: hard arrivals
bend the airframe, and the score remembers every landing.

## Layout

- `game/index.html`, `game/style.css` — page chrome and overlays
- `game/src/main.js` — boot, cameras, particles, game-state flow
- `game/src/flight-model.js` — throttle/drag/stall/landing physics
- `game/src/terrain.js` — island heightfield, town, lighthouse, runways
- `game/src/aircraft.js` — the plane and its live cockpit panel
- `game/src/missions.js` — ring runs, mail drop, refuel stop, scoring
- `game/src/hud.js` — lit dials, compass, objective marker
- `game/src/sky.js` — dawn sky, sun, clouds, fog
- `game/src/input.js`, `game/src/audio.js` — controls; synthesised sound
- `main.ts` — hands the entry to the make.fun grader (copies `game/` and
  `screenshots/` to `/output`, writes `dossier.json`)
- `screenshots/` — real renders of the game (first by name is the cover)

MIT licensed. Built with an AI coding agent for the make.fun bounty.
