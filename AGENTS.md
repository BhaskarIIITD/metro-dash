# AGENTS.md — Metro Dash

Original 3-lane endless runner with a Delhi metro-inspired look, built with plain HTML, CSS, JavaScript, and Canvas 2D.

## Run
From the project root: `python -m http.server 8000`, then open `http://localhost:8000`.

## Deploy
The game must be playable on a phone via GitHub Pages. Keep it a static site with `index.html` at the repo root, relative asset paths, no backend, and no build step. Publishing to GitHub Pages is part of done.

## Non-negotiables
- No libraries, frameworks, build tools, external fonts, or downloaded assets.
- Mobile portrait first, and fully playable with touch on a phone. Desktop shows a centered portrait stage.
- Controls: swipe left/right/up/down on touch; arrow keys on desktop. Left/right changes lane, up jumps, down slides.
- No copyrighted assets: no DMRC logo, map, or exact livery; no brand marks, third-party sprites, music, or existing characters. All art and sound must be original or procedural. Delhi is inspiration only.
- Procedural Web Audio sound effects, particles, and screen shake are mandatory in v1. Unlock audio on the first user gesture and fail silently if audio is unavailable.
- Target 60fps: fixed timestep, device pixel ratio capped at 2, pooled obstacles/tokens/particles, no per-frame allocations.
- Change only what the current step needs. No speculative abstractions, extra modes, or unrequested features.

## v1 scope — must ship today
- One endless mode: title → running → paused → game over → restart.
- Three lanes; lane switch, jump, and slide with small input buffering.
- Three obstacles: low barrier (jump), overhead banner (slide), full-height blocker (switch lane).
- Metro-token pickups; score = distance + tokens; best score saved in localStorage.
- Fair procedural spawner: hand-written patterns, speed ramps to a cap, at least one safe route always, first 10 seconds easy.
- Straight three-track elevated viaduct with simple Delhi-inspired skyline, props, and original station-name signs.
- HUD with score, tokens, and pause button; game-over panel with restart.
- Controls shown on the title screen; no separate tutorial flow.
- Procedural Web Audio effects for lane change, jump, slide, token pickup, crash, and new best; landing dust, token sparkle, crash shake, and light speed feedback.
- Touch controls, keyboard controls, local serving, and the GitHub Pages deployment all verified.

## Not in v1
Music or voice, power-ups or shields, multiple biomes/weather, detailed frame-by-frame character animation, online leaderboards, backend, PWA/offline support, settings or accessibility toggles, external images/fonts.
