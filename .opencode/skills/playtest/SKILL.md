---
name: Metro Dash Playtest
description: Run deterministic Metro Dash playtests with the existing metro-dash-lab MCP tools, report reproducible bugs with seed/difficulty, and distinguish confirmed regressions from known baseline failures.
---

# Metro Dash Playtest Skill

Use this skill when validating Metro Dash gameplay logic, checking regressions, or investigating a reported bug. This project is a static HTML/CSS/JS Canvas game (no build step). Do not add dependencies or modify gameplay unless a bug is confirmed.

## MCP tools (existing, use these)

The project MCP server is `metro-dash-lab` (configured in `opencode.jsonc`). Use its tools; do not invent new test harnesses.

Code Mode namespace (default): `tools["metro-dash-lab"]...`
- `get_game_config({ section? })`
- `test_collision()`
- `test_campaign()`
- `simulate_run({ seed?, seconds?, mode?, levelId?, difficulty?, autopilot?, actions? })`
- `run_playtest({ seeds?, seconds?, difficulties?, includeCampaign? })`

If tools are exposed directly (non-Code Mode), use the equivalent `metro-dash-lab_*` tool names.

## Required playtest pass

1. **Collision/mechanics check** (MCP): run `test_collision()`.
   - Expect all checks pass. Any failure is a confirmed collision/scoring/mechanics bug unless proven otherwise.
2. **Campaign check** (MCP): run `test_campaign()`.
   - Validates 5 levels, objectives, progression rules, corrupted-data normalization, and campaign sims.
3. **Multi-seed deterministic playtest** (MCP): run `run_playtest(...)` with multiple seeds and difficulties.
   - Minimum: seeds `[1,2,3,42,12345]`, difficulties `["easy","normal","hard"]`, `includeCampaign: true`.
   - For a quick smoke: seeds `[1,2,3]`, seconds `20`, difficulties `["easy","normal"]`.
4. **Targeted reproduction** (when an issue is found): use `simulate_run(...)` with the exact `seed`, `difficulty`, `mode`, `levelId`, and `seconds` to reproduce.
   - Record the full reproduction input and the observed crash/issue (elapsed, crash type/lane/z, score, objective state).
5. **Existing regression unit tests** (shell, read-only): run relevant temp/project tests when available.
   - Known baseline: `node %TEMP%\opencode\metro-step5-unit.mjs` currently has 1 pre-existing failure: `idle run reaches the centre low barrier with 7 tokens` expects 7 got 8 (confirmed against Day 2 baseline e65ca3e). This is a **known failure**, not a Day 4 regression.
   - Canonical passing suites (verified ok/FAIL line counts): `metro-step4-unit.mjs` (44/44), `metro-step6-unit.mjs` (62/62), `metro-campaign-unit3.mjs` (18/18), `metro-session2-unit.mjs` (15/15), `metro-session3-unit.mjs` (12/12).

## Bug reporting format

For every confirmed bug, report:
- **Status:** confirmed bug / suspected / known failure
- **Area:** collision | scoring | spawn/fairness | campaign objective | progression | UI | other
- **Reproduction:** exact MCP call or command (seed, difficulty, mode, levelId, seconds/autopilot)
- **Expected vs actual:** concrete values
- **Evidence:** tool output snippet (crash t/type/lane, score mismatch, issue payload)
- **Impact:** gameplay effect and severity

## Distinguish confirmed bugs from known failures

- **Known failure (do not treat as regression):** Step 5 token-count expectation (`7` expected, `8` observed) in `metro-step5-unit.mjs`, pre-existing at e65ca3e baseline.
- **Confirmed bug:** reproducible by MCP tool or existing canonical test, not on the known-failure list, and evidence shows incorrect behavior.
- **Suspected:** cannot reproduce deterministically or depends on browser-only/manual behavior; label clearly and give reproduction attempt.

## After a fix

1. Re-run the exact failing reproduction (same seed/difficulty/mode/levelId).
2. Re-run `test_collision()`, `test_campaign()`, and `run_playtest()` multi-seed matrix.
3. Re-run relevant existing regression unit tests.
4. Report before/after evidence. Do not weaken assertions to make tests pass.
