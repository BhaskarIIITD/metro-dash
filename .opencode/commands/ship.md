---
description: Run Metro Dash release-readiness checks (playtest, docs, regressions) and produce a PASS/FAIL report. Never commits/pushes/deploys.
agent: general
---

# /ship - Metro Dash release readiness check

Run a release-readiness check for Metro Dash. **Never commit, push, deploy, or modify gameplay.** Do not create unnecessary scripts/dependencies.

## 1) Repo state (read-only)

Check git status and changed files:
!`git status --short`
!`git diff --stat`

Summarize what changed (staged/unstaged/untracked) and flag any unexpected/risky files.

## 2) Playtest (required)

Load and follow the `playtest` skill (`.opencode/skills/playtest/SKILL.md`) using the existing `metro-dash-lab` MCP tools.
At minimum run:
- `test_collision()`
- `test_campaign()`
- `run_playtest({ seeds: [1,2,3,42,12345], seconds: 45, difficulties: ["easy","normal","hard"], includeCampaign: true })`

If any issue is found, reproduce it with `simulate_run(...)` using the exact seed/difficulty/mode/level. Distinguish confirmed bugs from the known Step 5 baseline token-count expectation (pre-existing at e65ca3e).

## 3) Regression/docs checks

- Run relevant existing regression unit tests (Step 4/6, campaign, session2, session3; include Step 5 but treat its known baseline failure as known unless behavior changed).
- Check docs are present/updated as needed: `README.md`, `BUILDLOG.md`, `CHANGELOG.md`, `AGENTS.md` constraints.
- Confirm no gameplay files changed for a docs/tooling-only release, or justify any gameplay diff.

## 4) Independent review (required before PASS)

Launch the **`reviewer` subagent** (`.opencode/agents/reviewer.md`) for an independent read-only review. Provide it:
- the git status/diff summary,
- playtest results (collision/campaign/run_playtest and any reproductions),
- regression results with exact counts,
- docs changed.

Wait for its findings. Do **not** mark PASS until the independent reviewer has reported and no blocking findings remain. If reviewer reports blocking findings, verdict is FAIL.

## 5) Release readiness report (PASS/FAIL)

Produce a clear report with:
- **Verdict:** PASS or FAIL
- **Git state:** changed files summary
- **Playtest results:** collision/campaign/playtest counts, seeds/difficulties used, any issues
- **Regressions:** each suite pass/fail with counts; mark known failures explicitly
- **Independent review:** reviewer verdict, key findings, blocking/non-blocking items
- **Docs:** OK/missing/outdated notes
- **Confirmed bugs:** none or list with reproduction (seed/difficulty/mode/level)
- **Known non-blocking issues:** list (include Step 5 stale expectation if still unchanged)
- **Blocking items:** exact items required before release
- **Actions taken:** none (no commit/push/deploy)

If there are confirmed bugs, missing required checks, or reviewer blocking findings, verdict is FAIL. If only known non-blocking baseline failures remain, all required checks pass, and independent reviewer has no blocking findings, verdict can be PASS with notes.
