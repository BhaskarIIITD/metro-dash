# THREATS.md — Metro Dash Day 4/5 (MCP + Playtest Workflow)

## Scope

This document covers the local Day 4/5 Game Lab tooling added to Metro Dash:
- `mcp-server/` (local MCP stdio server for deterministic playtesting)
- `opencode.jsonc` (OpenCode MCP config)
- `.opencode/skills/playtest/`, `.opencode/commands/ship.md`, `.opencode/agents/reviewer.md`

The browser game itself remains a static HTML/CSS/JS app with no backend and no runtime dependency on the MCP server.

## Assets / trust boundaries

- **Game runtime (browser):** static files served locally or via GitHub Pages; stores best score/campaign progress in browser `localStorage` only.
- **MCP server (local dev tool):** runs locally via Node.js stdio transport; reads game logic modules from `../js/*.js`; returns JSON results to the MCP client.
- **OpenCode config/skills/commands/agent:** prompt/config files that influence agent behavior.
- **Untrusted inputs:** MCP tool arguments, command arguments, repository diffs/code being reviewed, and any external prompt content.

## Threats and mitigations

### 1. Prompt injection (skill/command/agent/repo content)
- **Risk:** Malicious instructions in issues/files/diffs could try to convince the agent to run unsafe commands, exfiltrate data, weaken tests, or commit/push/deploy.
- **Mitigations:**
  - `/ship` and `reviewer` explicitly forbid commit/push/deploy and gameplay changes.
  - Reviewer agent denies `edit` and denies shell by default; only read-only git commands are allowlisted.
  - Playtest skill requires evidence-based reporting and forbids weakening assertions.
  - MCP server exposes no shell-exec tool and no file-write tool.
- **Residual risk:** Prompt-injected agent behavior is still possible in the host LLM; human review remains required before commit/deploy.

### 2. Invalid/malicious MCP inputs
- **Risk:** Oversized or malformed tool inputs could crash server, hang simulation, or produce unsafe behavior.
- **Mitigations:**
  - Zod schemas validate enums/ranges/types for all tools.
  - Bounds enforced: seeds uint32 (max 20), seconds capped (simulate 0.1–180, playtest 10–120), max steps 10800, actions max 200, playtest max 40 runs.
  - Unknown campaign level/difficulty rejected.
  - `mcp-server/eval.mjs` includes invalid/boundary/protocol tests.
- **Residual risk:** Legitimate but expensive bounded runs still consume CPU.

### 3. Resource exhaustion / denial of service (local)
- **Risk:** Very large simulations could consume CPU/time.
- **Mitigations:**
  - Hard caps on run count, duration, and step count.
  - Deterministic fixed-step loop (no unbounded while loops based on input).
  - No background daemons; process exits on stdio close.
- **Residual risk:** Repeated max-size calls can still be slow; caller should use defaults.

### 4. Arbitrary code/command execution
- **Risk:** Tool could be abused to execute shell commands or access filesystem/network.
- **Mitigations:**
  - No `child_process`, no `eval`, no dynamic shell execution in server.
  - No filesystem write APIs; server only imports fixed local `../js/*.js` modules.
  - No HTTP server/listener; MCP stdio transport only.
  - OpenCode config uses local stdio command (`node mcp-server/server.mjs`).
- **Residual risk:** Node runtime itself executes local code; only run trusted repo code.

### 5. Unauthorized actions (git/deploy/release)
- **Risk:** Automated workflow could commit/push/deploy accidentally.
- **Mitigations:**
  - `/ship` and reviewer instructions explicitly prohibit commit/push/deploy.
  - Reviewer cannot edit files and has no mutating shell allowlist.
  - MCP server has no git/deploy capabilities.
- **Residual risk:** Human operator can still run commands manually.

### 6. Data leakage / secrets exposure
- **Risk:** Secrets accidentally committed or emitted in logs.
- **Mitigations:**
  - Repo scan found no obvious secret patterns.
  - MCP server does not read environment secrets or external services.
  - `.gitignore` ignores `mcp-server/node_modules/` and local temp/noise.
  - No API keys/tokens required.
- **Residual risk:** Future edits could introduce secrets; keep scanning before release.

### 7. Supply-chain risk (MCP deps)
- **Risk:** MCP SDK dependencies could contain vulnerabilities.
- **Mitigations:**
  - Dependencies isolated under `mcp-server/` (game runtime remains dependency-free).
  - Small dependency surface (`@modelcontextprotocol/sdk`, `zod`).
  - No postinstall scripts required by project.
- **Residual risk:** Transitive npm vulnerabilities may exist; audit/update intentionally when needed.

## Verification performed (Day 5)

- MCP valid/invalid/boundary/protocol evaluation: `mcp-server/eval.mjs` PASS (18/18).
- MCP tool smoke: `test_collision` 9/9 PASS, `test_campaign` 51/51 PASS, `run_playtest` PASS (30 runs, 0 issues).
- Secret-pattern scan: no obvious matches for common key/token patterns.
- Reviewer/ship workflow: independent reviewer invoked and `/ship` executed with PASS (non-blocking notes).

## Limitations

- Deterministic logic simulation does not fully cover browser rendering, real touch feel, audio gesture policies, or device-specific performance.
- Prompt injection cannot be fully eliminated by prompts alone; permissions and human approval are required.
- The eval suite is focused smoke/fixture coverage, not formal proof or line-coverage instrumentation.
