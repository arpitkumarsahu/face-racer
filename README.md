# Face Racer

A 3D endless driving game for the browser where your own photo becomes the driver.
No sign-up, no server, nothing stored. Plan and roadmap: `../FaceRacer-Plan.md`.

**Status:** Phase 0 (foundation) and Phase 1 (driving) are done, with a realistic visual style. Phase 2 (your face) is next.

Asset credits: `CREDITS.md` (all CC0, Poly Haven).

## Run it

```bash
npm install
npm run dev            # http://localhost:5173
npm run dev -- --host  # also reachable from a phone on the same Wi-Fi
npm run build          # type-check + production build into dist/
npm run preview        # serve the production build
```

Add `?debug` to the URL (or press <kbd>`</kbd>) for FPS, draw calls and quality info.

## Vehicles

Pick one on the start screen:

- **Sports Coupe**: six-cylinder, six-speed manual-style automatic.
- **Sierra EV**: pearl-white electric SUV modelled on the Tata Sierra EV (no logos), green EV plate `OD 15 AG 2814`, single-speed drive with motor whine and low-speed pedestrian warning tone.

Vehicle models live in `src/engine/player/vehicles/`.

## Controls

| | Keyboard | Touch |
|---|---|---|
| Steer | A / D or ← / → | ◀ ▶ buttons (bottom left) |
| Gas | W or ↑ | Gas (bottom right) |
| Brake | S or ↓ | Brake |
| Horn | H | Horn button |
| Mute | M | Speaker button (top right) |
| Pause | Esc or P | Pause button (top right) |

## How the code is organised

- `src/engine/` is plain TypeScript + Three.js. It never imports React.
  - `core/` game loop (fixed 60 Hz timestep), renderer + quality presets, chase camera, input, device detection
  - `world/` endless road generator, terrain, chunk streaming, instanced village props
  - `player/` arcade car physics (in road space), car model, cartoon driver
  - `audio/` all sound, synthesised live with the Web Audio API (engine, tyres, wind, horn, countryside)
- `src/ui/` is React only: menu, HUD, pause menu, touch controls.
- `src/store/gameStore.ts` (Zustand) is the only bridge between the two.
- `src/config.ts` holds every tunable number (speeds, steering, camera, quality presets).
