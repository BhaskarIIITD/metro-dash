# Metro Dash

**[▶ Play Metro Dash](https://bhaskariiitd.github.io/metro-dash/)**

Metro Dash is a small, original three-lane endless runner inspired by the energy of Delhi metro rides. It is built with plain HTML, CSS, JavaScript, and Canvas 2D — no libraries, build tools, external fonts, or downloaded assets.

## Play

- **Local:** from the project root, run `python -m http.server 8000` and open `http://localhost:8000`.
- **GitHub Pages:** the game is a static site (`index.html` at the repo root, relative asset paths), so it can be deployed directly with GitHub Pages.

## Controls

- **Mobile / touch:** swipe left/right to change lanes, swipe up to jump, swipe down to slide.
- **Desktop / keyboard:** Arrow keys (or WASD) for lane change, jump, and slide.
- **Pause:** use the Pause button or press `Escape`.
- **Debug hitboxes:** press `H` during a run.

## Gameplay

- Endless 3-lane run: **Start menu → Running → Paused → Game over → Restart**.
- Obstacles: low barrier (jump), overhead banner (slide), full-height blocker (switch lanes).
- Collect metro tokens for bonus score.
- Score = distance + tokens. Best score is saved locally in your browser (`localStorage`).
- Speed ramps up over time with a fair pattern mix and a safe route.

## Audio / Visuals

- Procedural Web Audio sound effects (lane change, jump, slide, token, crash, new best), unlocked on the first user gesture.
- Procedural particles, crash screen shake, and light speed feedback.
- Original procedural art and UI; no copyrighted logos, maps, characters, or third-party assets.

## Project Structure

- `index.html` — page shell and UI overlays
- `styles.css` — layout and HUD/menu styling
- `js/main.js` — game state, UI wiring, loop/render coordination
- `js/loop.js` — fixed-timestep loop
- `js/config.js` — tuning/constants
- `js/input.js` — touch/keyboard input
- `js/player.js` — runner movement/state
- `js/run.js` — spawning, scoring, collisions
- `js/renderer.js` — Canvas 2D rendering
- `js/backdrop.js` — procedural skyline/backdrop
- `js/audio.js` — procedural Web Audio SFX
- `js/fx.js` — pooled particles and shake state
- `js/rng.js` — small deterministic helpers

## Notes

- Designed mobile-portrait first; also playable on desktop in a centered portrait stage.
- Audio may be blocked until a user gesture depending on browser policy.
- Best score is stored per browser/device. Private mode may limit persistence.
