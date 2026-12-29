# DEMO.md — Metro Dash (5-minute presentation guide)

## Goal (30 sec)
Show Metro Dash as a static, mobile-first Delhi-metro-inspired 3-lane endless runner, then show the Day 4/5 AI Game Lab workflow (MCP playtest + review + ship gate).

## Setup (before demo)
- Game: `python -m http.server 8000` then open `http://localhost:8000`.
- MCP server deps (first time only): `cd mcp-server && npm install`.
- OpenCode uses project `opencode.jsonc` to start `metro-dash-lab` (`node mcp-server/server.mjs`).

## 1) Day 1 — Playable core game (60 sec)
- Open title screen: show "How to play" controls (swipe/arrows, jump/slide, tokens/power-ups).
- Start **Endless run**.
- Demonstrate: lane switch, jump over low barrier/crate, slide under banner/beam, collect token.
- Show HUD: score, tokens, pause/resume, game-over/restart.
- Mention constraints: plain HTML/CSS/JS/Canvas, no deps, no copyrighted assets, procedural audio/visuals.

## 2) Day 2 — Agent Lab (45 sec)
- From title, open **Agent Lab**.
- Pick a scenario (e.g. `token-score-check`) and run Step/Auto-run.
- Point out Think/Act/Observe/Repeat, tool call, REAL vs SIMULATED result, context window.
- Show all 4 scenarios exist: `loop`, `speed-check`, `low-barrier-debug`, `token-score-check`.

## 3) Day 3 — Campaign + power-ups + progression (75 sec)
- Open **Campaign mode**.
- Show 5 levels with locked/unlocked/completed states and best scores.
- Start Level 1 (Rajiv Chowk) and show objective HUD.
- Explain power-ups when seen: shield (one hit), magnet (pulls tokens), 2x multiplier (timed) with HUD indicator.
- Mention progression persistence in `localStorage` and Reset campaign progress (confirm).
- Mention campaign completion celebration when all 5 routes cleared.

## 4) Day 4 — MCP server + Playtest Skill + /ship + reviewer (75 sec)
- Show `mcp-server/server.mjs` and tools: `get_game_config`, `simulate_run`, `test_collision`, `test_campaign`, `run_playtest`.
- Show OpenCode wiring: `opencode.jsonc`, `.opencode/skills/playtest/SKILL.md`, `.opencode/commands/ship.md`, `.opencode/agents/reviewer.md`.
- Run MCP checks (or show saved results): collision/campaign/playtest.
- Explain `/ship` gate: git state + playtest + regressions/docs + independent reviewer => PASS/FAIL; never commits/pushes/deploys.

## 5) Day 5 — Polish, evaluation, security (45 sec)
- Point to UI polish: clearer instructions, power-up feedback, mobile tweaks, campaign celebration.
- Run evaluation: `cd mcp-server && node eval.mjs` (valid/invalid/boundary + fixtures + MCP protocol checks).
- Open `THREATS.md`: prompt injection, input validation, resource limits, unauthorized actions, secrets, mitigations.
- Close with release-readiness evidence and known non-blocking limitation (Step 5 baseline token-count expectation pre-existing at e65ca3e).

## Backup talking points (if time)
- Fair spawner: hand-written patterns, safe route, speed ramp, deterministic seeded tests.
- No gameplay changes required for Day 4/5 tooling; game remains static/deployable.
