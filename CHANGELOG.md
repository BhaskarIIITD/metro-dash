# Changelog

## v1.0.0 - 2026-04-27

### Added
- Initial Metro Dash v1 release: an original Delhi metro-inspired 3-lane endless runner built with plain HTML, CSS, JavaScript, and Canvas 2D.
- Core gameplay loop: title screen, running, pause, game over, and restart.
- Three-lane movement with swipe/keyboard controls (lane switch, jump, slide) and small input buffering.
- Procedural obstacle spawning with fair, hand-written patterns and a speed ramp (easy intro, then mixed difficulty).
- Obstacles: low barrier, overhead banner, and full-height blocker.
- Metro token pickups, distance+token scoring, and local best-score persistence.
- Procedural Delhi-inspired backdrop, track, obstacles, runner, and UI.
- Procedural Web Audio sound effects (lane, jump, slide, landing, token, crash, new best) with first-gesture unlock and silent fallback.
- Pooled particle effects, crash screen shake, and light speed feedback.
- Mobile-portrait layout and desktop centered-stage support.
- README with local run and GitHub Pages deployment notes.

## Day 2 - Agent Lab

### Added
- Agent Lab overlay with scenario select, Run step / Auto-run / Reset controls, agent loop phase chips (Think, Act, Observe, Repeat), context window card (with budget bar), tool call card, execution log card, and a REAL/SIMULATED legend.
- Four Agent Lab scenarios: `loop`, `speed-check`, `low-barrier-debug`, and `token-score-check`.
- REAL tools: `get_game_state`, `get_config_snapshot`, `sample_speed_curve`, `sample_tier_weights`, `run_collision_probe`, `run_token_score_probe`.
- SIMULATED tool: `propose_fix` (returns `proposal_only`; no code or game state changed).
- Real isolated probe APIs: `run_collision_probe` and `run_token_score_probe`, using fresh `Run`/`Player` instances so live game state is untouched.
- Token score probe results compare expected score (`floor(distance) + tokensCollected * RUN.tokenValue`) against the actual run score and report `scoreMatches` / PASS/FAIL.
- Context management: per-scenario character budgets (900 or 950 chars), pinned items never pruned, oldest non-pinned items pruned when over budget, and tool-result context items with one-line summaries.
- Documentation: README gained an Agent Lab section (features, usage, four scenarios, agent loop, tool calling, context management, REAL vs SIMULATED).

### Changed
- Tool result rendering: tool call output is presented in a card with a status line; tool result body is capped (max-height 340px) with internal scrolling.
- Execution log entries: REAL vs SIMULATED entries are visually distinguished (mode accent classes, stronger badge styling); tool detail lines use a dedicated style.
- Lab layout: at ≥700px the scenario field sits beside the action buttons, `.lab-grid` and the legend are 2 columns; at ≤420px the tool/context/log max-heights reduce to 180px.
- Overflow guards (`min-width: 0` on card heads) and focus-visible styles for the lab select, close button, and phase chips.
- `openLab()` now pauses the live gameplay loop unconditionally while the lab is open.

### Fixed
- Registry/API mismatch: the registry expected `run_token_score_probe` but `js/main.js` exposed `runTokenScoreProbe`; the method name was aligned.
- Token probe result `note` was nested inside `result`; moved to top level to match the collision probe.
- Tool-result context summaries (e.g., `expected=70, actual=70, status=PASS, tokens=1, distance=69.26`) are now included in the execution log.

## Day 3 - Marathon

### Added (Session 1 - Campaign foundation)
- 5-level campaign mode with level selection and level-complete screens.
- Per-level objectives (distance/tokens/score/survive), station names, and progressive speed/difficulty tuning.
- Campaign objective HUD during runs; campaign-aware pause/gameover actions.

### Added (Session 2 - Environments, obstacles, power-ups)
- 5 distinct procedural Delhi station environment themes (Rajiv Chowk, Kashmere Gate, Hauz Khas, Central Secretariat, New Delhi).
- 2 new obstacle types: crate (jump) and beam (slide), spawned as fair same-category variants when enabled.
- Power-ups: shield (one-hit), magnet (timed token pull), 2x score multiplier (timed), with HUD status/duration indicators.
- Power-up pool/effects in run logic; pickup/shield feedback reusing existing SFX/particles.

### Added (Session 3 - Persistent progression)
- Campaign progression persistence in localStorage (`metroDash.campaign.v1`) with safe normalization for missing/corrupted data.
- Level unlock/completion tracking, locked/unlocked/completed UI, per-level best scores.
- Campaign progress reset with confirmation.

### Added (Session 4 - Final regression/docs)
- Final regression test pass across unit and browser smoke tests.
- Documentation updates for campaign, power-ups, progression, and test results.

### Fixed
- Session 2: power-up spawn RNG consumption was gated behind `powerupsEnabled` to preserve deterministic default-run tests.
- Session 4: restored deterministic default-run RNG by not consuming power-up RNG when power-ups are disabled.

### Notes
- Endless mode and Day 2 Agent Lab preserved.
- No external dependencies/assets added.
