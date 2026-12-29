# Metro Dash

**Play Metro Dash** (https://bhaskariiitd.github.io/metro-dash/)

Metro Dash is a small, original three-lane endless runner inspired by the energy of Delhi metro rides. It is built with plain HTML, CSS, JavaScript, and Canvas 2D; no libraries, build tools, external fonts, or downloaded assets.

## Play

- **Local:** from the project root, run `python -m http.server 8000` and open `http://localhost:8000`.
- **GitHub Pages:** the game is a static site (`index.html` at the repo root, relative asset paths), so it can be deployed directly with GitHub Pages.

## Controls

- **Mobile / touch:** swipe left/right to change lanes, swipe up to jump, swipe down to slide.
- **Desktop / keyboard:** Arrow keys (or WASD) for lane change, jump, slide.
- **Pause:** use the Pause button or press `Escape`.
- **Debug hitboxes:** press `H` during a run.

## Gameplay

- **Endless mode:** 3-lane run: **Start menu → Running → Paused → Game over → Restart**.
- **Campaign mode (Day 3):** 5 progressively difficult levels with clear objectives, distinct Delhi station environments/themes, level selection, completion screen, locked/unlocked/completed states, per-level best scores, and persistent progression (`localStorage`) with reset option.
- **Obstacles:** low barrier (jump), overhead banner (slide), full-height blocker (switch lanes), crate (jump), beam (slide).
- **Power-ups:** shield (absorbs one hit), magnet (pulls nearby tokens), 2x score multiplier (timed). Active power-up status/duration is shown in the HUD.
- Collect metro tokens for bonus score.
- Score = distance + tokens (+ multiplier bonus while active). Endless best score is saved in your browser (`localStorage`).
- Speed ramps up over time with a fair pattern mix and a safe route.

## Audio / Visuals

- Procedural Web Audio sound effects (lane, jump, slide, landing, token, crash, new best), unlocked on the first user gesture.
- Procedural particles, crash screen shake, and light speed feedback.
- Original procedural art and UI; no copyrighted logos, maps, characters, or brand marks.

## Project Structure

- `index.html` — page shell and UI overlays
- `styles.css` — layout and HUD/menu styling
- `js/main.js` — game state, UI wiring, loop/render coordination, probe APIs
- `js/loop.js` — fixed-timestep loop
- `js/config.js` — tuning/constants
- `js/input.js` — touch/keyboard input
- `js/player.js` — runner movement/state
- `js/run.js` — spawning, scoring, collisions, power-ups
- `js/renderer.js` — Canvas 2D rendering
- `js/backdrop.js` — procedural skyline/backdrop/themes
- `js/audio.js` — procedural Web Audio SFX
- `js/fx.js` — pooled particles + shake state
- `js/rng.js` — small deterministic helpers
- `js/levels.js` — campaign level definitions/objective helpers
- `js/progress.js` — campaign progression save/load/reset (localStorage)
- `js/agent-lab.js` — Agent Lab engine: tool registry, scenario runner, context window, execution log
- `js/agent-scenarios.js` — the four Agent Lab scenarios
- `mcp-server/` — local MCP playtest server (Node.js, separate deps; not used by the game runtime)
- `.opencode/` — OpenCode project skill/command/agent config for Day 4 Game Lab
- `opencode.jsonc` — OpenCode MCP server configuration

## Agent Lab

The Agent Lab is an in-browser, educational simulation of an AI agent loop over Metro Dash. It does not run a real LLM; steps are defined in scenarios and executed against real browser APIs or simulated results.

### Usage

- Start the game, open the title screen, and click **Open Agent Lab**. Opening the lab pauses the live gameplay loop.
- In the lab, pick a scenario from the Scenario select, then use **Run step** (execute one step) or **Auto-run** (repeat with ~1.4 s between steps). **Reset** clears the run.
- The lab shows the scenario/controls row, the agent loop phase chips (Think, Act, Observe, Repeat), a Context window (with a character budget bar), a Tool call panel, and an Execution log.

### Agent loop

Steps cycle through the phases **think → act → observe → repeat**. Each step may add context items, call a tool, and record an observation. The phase chips highlight the current phase; the execution log lists numbered entries with phase and REAL/SIMULATED badge.

### Tool calling

Tools are registered in `js/agent-lab.js` with a mode: `real` or `simulated`.

- **REAL tools** execute in the browser via API functions in `js/main.js`:
  - `get_game_state`
  - `get_config_snapshot`
  - `sample_speed_curve`
  - `sample_tier_weights`
  - `run_collision_probe`
  - `run_token_score_probe`
- **SIMULATED tools** return planned results (currently `propose_fix`) without changing code or game state.

### Context management

- Each scenario seeds a context window (System/Goal pinned, plus Project facts and constraints) with a character budget (900 or 950 chars).
- Added items count toward the budget; oldest non-pinned items are pruned to stay within budget. Pinned items are never pruned.
- Tool results are added as context items with a one-line summary (for example `expected=70, actual=70, status=PASS, tokens=1, distance=69.26`), which is also written to the execution log.

### REAL vs SIMULATED

- **REAL:** executed in this browser against real game code. Isolated probes use fresh `Run`/`Player` instances, so live game state is untouched.
- **SIMULATED:** planned/mocked results from scenario definitions; no code or game state changed.

### Scenarios

Four scenarios (select in the lab):

- `loop` — "Agent loop: check Metro Dash readiness": reads the current game state via simulated `get_game_state`.
- `speed-check` — "Speed & difficulty check (real config)": reads real config, samples the real speed curve and tier weights (REAL), then proposes a fix (SIMULATED).
- `low-barrier-debug` — "Low barrier collision debugging (real probe)": runs real isolated collision probes (no jump; jump) against a low barrier, then proposes a fix (SIMULATED).
- `token-score-check` — "Token scoring check (real isolated test)": runs real isolated token score probes with 300 and 600 steps; each reports expected vs actual with PASS/FAIL.

## Day 3 Campaign

- 5 levels: Rajiv Chowk, Kashmere Gate, Hauz Khas, Central Secretariat, New Delhi.
- Each level has a clear objective (distance/tokens/score/survive), a distinct procedural environment theme, and progressive difficulty.
- Progression is saved locally (unlocks, completion, per-level best scores). Use **Reset campaign progress** on the level select screen to clear it (confirmation required).

## Day 4 Game Lab (MCP + Playtest)

Day 4 adds a **local** developer playtesting workflow. It does not change the game runtime and keeps MCP dependencies separate from the static game.

### What it includes

- `mcp-server/server.mjs` — local Node.js MCP server (official `@modelcontextprotocol/sdk`, stdio transport) using actual game logic from `js/`.
- `opencode.jsonc` — OpenCode project MCP config (`metro-dash-lab`).
- `.opencode/skills/playtest/SKILL.md` — reusable Playtest skill.
- `.opencode/commands/ship.md` — `/ship` release-readiness command.
- `.opencode/agents/reviewer.md` — independent read-only reviewer subagent.

### MCP tools

- `get_game_config` — returns actual game config/levels/pattern metadata.
- `simulate_run` — deterministic run simulation (seed, seconds, endless/campaign, difficulty, autopilot, scripted actions) using real `Run` + `Player`.
- `test_collision` — deterministic collision/scoring/mechanics checks.
- `test_campaign` — campaign config/objective/progression validation + simulations.
- `run_playtest` — deterministic multi-seed/difficulty automated playtest; reports collision, scoring, unfair-spawn, and campaign-objective issues.

All tool inputs are validated (zod) and simulations are bounded (seeds/seconds/steps/actions/runs capped). No shell-exec tools, no REST/dashboard/public backend.

### Usage

1. Install MCP server deps (separate from game): `cd mcp-server && npm install`
2. OpenCode project config (`opencode.jsonc`) points to `node mcp-server/server.mjs` (stdio).
3. In OpenCode, use the `metro-dash-lab` MCP tools directly, or run the `playtest` skill for the standard collision/campaign/multi-seed workflow.
4. Run `/ship` for release-readiness checks (git state, playtest, regressions/docs, independent reviewer) and a PASS/FAIL report. `/ship` never commits, pushes, or deploys.

### Security / Evaluation (Day 5)

- Threat model: see `THREATS.md`.
- Reproducible MCP evaluation suite: `cd mcp-server && node eval.mjs` (or `npm run eval`).
- The evaluation covers valid/invalid/boundary MCP inputs, deterministic playtests, controlled bug-detection fixtures, and stdio protocol validation.

## Notes

- The MCP server is for local development/testing only; GitHub Pages deployment remains static.
- Known pre-existing baseline test expectation: Step 5 temp unit test expects 7 tokens before the intro low-barrier crash but the actual value is 8 (confirmed against Day 2 baseline `e65ca3e`); not a Day 3/4 regression.

## Notes

- Designed mobile-portrait first; also playable on desktop in a centered portrait stage.
- Audio may be blocked until a user gesture depending on browser policy.
- Best score and campaign progression are stored per browser/device. Private mode may limit persistence.
