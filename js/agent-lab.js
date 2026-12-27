import { createScenarios } from './agent-scenarios.js';

const PHASES = ['think', 'act', 'observe', 'repeat'];
const AUTO_MS = 1400;
const DEFAULT_CONTEXT_BUDGET = 900;

function fmtArgs(value) {
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function summarizeResult(result) {
  if (result && typeof result === 'object' && result.input && result.result && typeof result.result === 'object') {
    const r = result.result;
    if (r.expectedScore !== undefined) {
      return `expected=${r.expectedScore}, actual=${r.actualScore}, status=${r.scoreMatches ? 'PASS' : 'FAIL'}, tokens=${r.tokensCollected}, distance=${r.distance}`;
    }
    return `action=${result.input.playerAction}, collided=${r.collided}, passed=${r.passed}, maxY=${r.maxPlayerY}, step=${r.collidedAtStep ?? r.passedAtStep ?? '-'}`;
  }
  const text = typeof result === 'string' ? result : fmtArgs(result);
  return text.length > 140 ? `${text.slice(0, 137)}...` : text;
}

function createToolRegistry(api) {
  return {
    get_game_state: { mode: 'real', run: () => api.getGameState() },
    get_config_snapshot: { mode: 'real', run: () => api.getConfigSnapshot() },
    sample_speed_curve: { mode: 'real', run: () => api.sampleSpeedCurve() },
    sample_tier_weights: { mode: 'real', run: () => api.sampleTierWeights() },
    run_collision_probe: { mode: 'real', run: (args) => api.runCollisionProbe(args) },
    run_token_score_probe: { mode: 'real', run: (args) => api.runTokenScoreProbe(args) },
    propose_fix: {
      mode: 'simulated',
      run: (args) => args.result || {
        status: 'proposal_only',
        recommendation: args.recommendation || 'No recommendation provided.',
        note: 'Simulated recommendation only. No code or game state changed.',
      },
    },
  };
}

export function initAgentLab(elements) {
  const {
    scenarioSelect,
    stepBtn,
    autoBtn,
    resetBtn,
    chips,
    toolMeta,
    toolBody,
    logMeta,
    logBody,
    contextMeta,
    contextFill,
    contextBody,
    api = {},
  } = elements;

  const scenarios = createScenarios();
  const tools = createToolRegistry(api);
  const chipByPhase = new Map();
  for (const chip of chips) chipByPhase.set(chip.dataset.phase, chip);

  let scenarioIndex = 0;
  let stepIndex = 0;
  let iteration = 1;
  let logs = [];
  let autoTimer = 0;
  let finished = false;
  let contextItems = [];
  let contextBudget = DEFAULT_CONTEXT_BUDGET;
  let contextSeq = 0;

  function currentScenario() {
    return scenarios[scenarioIndex];
  }

  function activeContextChars() {
    let total = 0;
    for (const item of contextItems) {
      if (item.status === 'active') total += item.chars;
    }
    return total;
  }

  function setActivePhase(phase) {
    for (const name of PHASES) {
      const chip = chipByPhase.get(name);
      if (chip) chip.classList.toggle('is-active', name === phase);
    }
  }

  function makeContextItem(source, text, pinned = false) {
    contextSeq += 1;
    return {
      id: `ctx-${contextSeq}`,
      source,
      text,
      pinned,
      status: 'active',
      chars: text.length,
    };
  }

  function resetContext() {
    const scenario = currentScenario();
    contextBudget = scenario.contextBudget || DEFAULT_CONTEXT_BUDGET;
    contextSeq = 0;
    contextItems = (scenario.contextSeed || []).map((item) => {
      const entry = makeContextItem(item.source || 'Context', item.text || '', !!item.pinned);
      entry.id = item.id || entry.id;
      return entry;
    });
  }

  function renderContext() {
    const used = activeContextChars();
    contextMeta.textContent = `${used} / ${contextBudget} chars`;
    const pct = contextBudget > 0 ? Math.min(100, (used / contextBudget) * 100) : 0;
    contextFill.style.width = `${pct}%`;
    contextFill.classList.toggle('is-tight', used > contextBudget * 0.85);

    contextBody.innerHTML = '';
    if (contextItems.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'lab-empty';
      empty.textContent = 'Context window will appear here.';
      contextBody.appendChild(empty);
      return;
    }

    for (const item of contextItems) {
      const row = document.createElement('div');
      row.className = `lab-context-item${item.status === 'pruned' ? ' is-pruned' : ''}`;

      const head = document.createElement('div');
      head.className = 'lab-context-item__head';

      const source = document.createElement('span');
      source.className = 'lab-context-source';
      source.textContent = item.source;
      head.appendChild(source);

      const stateBadge = document.createElement('span');
      stateBadge.className = `lab-badge ${item.status === 'pruned' ? 'lab-badge--pruned' : item.pinned ? 'lab-badge--pin' : 'lab-badge--sim'}`;
      stateBadge.textContent = item.status === 'pruned' ? 'PRUNED' : item.pinned ? 'PINNED' : 'ACTIVE';
      head.appendChild(stateBadge);

      const size = document.createElement('span');
      size.className = 'lab-context-size';
      size.textContent = `${item.chars} chars`;
      head.appendChild(size);

      const text = document.createElement('p');
      text.className = 'lab-context-text';
      text.textContent = item.text;

      row.append(head, text);
      contextBody.appendChild(row);
    }
  }

  function pushContextEvent(text) {
    logs.push({
      index: logs.length + 1,
      iteration,
      phase: 'observe',
      mode: 'simulated',
      tool: null,
      args: null,
      result: null,
      status: 'ok',
      text,
      isContextEvent: true,
    });
  }

  function pruneContextIfNeeded() {
    let prunedAny = false;
    while (activeContextChars() > contextBudget) {
      const candidate = contextItems.find((item) => item.status === 'active' && !item.pinned);
      if (!candidate) break;
      candidate.status = 'pruned';
      pushContextEvent(`[Context] Pruned oldest non-pinned item "${candidate.source}" (${candidate.chars} chars) to stay within ${contextBudget} chars.`);
      prunedAny = true;
    }
    if (!prunedAny && activeContextChars() > contextBudget) {
      pushContextEvent(`[Context] Budget exceeded (${activeContextChars()}/${contextBudget} chars) but no non-pinned items can be pruned.`);
    }
  }

  function addContextItems(items) {
    for (const item of items) {
      contextItems.push(makeContextItem(item.source || 'Context', item.text || '', !!item.pinned));
      if (item.summary) {
        pushContextEvent(`[Context] Added ${item.source || 'Context'}: ${item.summary}`);
      } else {
        pushContextEvent(`[Context] Added ${item.source || 'Context'} (${item.text ? item.text.length : 0} chars).`);
      }
    }
    pruneContextIfNeeded();
  }

  function contextItemsForStep(step, result) {
    const items = [];
    if (Array.isArray(step.contextAdd)) {
      for (const item of step.contextAdd) items.push(item);
    }
    if (step.contextAddFromResult && result !== null && result !== undefined) {
      const label = step.contextAddFromResult.label || step.tool || 'tool';
      const summary = summarizeResult(result);
      items.push({
        source: step.contextAddFromResult.source || 'Tool result',
        text: `${label}: ${summary}`,
        summary,
      });
    }
    return items;
  }

  function renderTool(entry) {
    if (!entry || entry.phase !== 'act' || !entry.tool) {
      toolMeta.textContent = 'No tool call yet';
      toolBody.innerHTML = '<p class="lab-empty">Tool name, args, and REAL/SIMULATED result will appear here.</p>';
      return;
    }

    const mode = entry.mode === 'real' ? 'REAL' : 'SIMULATED';
    const badgeClass = mode === 'REAL' ? 'lab-badge--real' : 'lab-badge--sim';
    toolMeta.textContent = `${mode} tool call`;
    toolBody.innerHTML = '';

    const wrap = document.createElement('div');
    wrap.className = 'lab-tool';

    const top = document.createElement('div');
    top.className = 'lab-tool-top';

    const name = document.createElement('p');
    name.className = 'lab-tool-name';
    name.textContent = entry.tool;

    const badge = document.createElement('span');
    badge.className = `lab-badge ${badgeClass}`;
    badge.textContent = mode;
    top.append(name, badge);

    const status = document.createElement('p');
    status.className = 'lab-tool-status';
    status.textContent = `Status: ${entry.status || 'ok'}`;

    const argsLabel = document.createElement('p');
    argsLabel.className = 'lab-tool-label';
    argsLabel.textContent = 'Args';

    const args = document.createElement('pre');
    args.className = 'lab-code';
    args.textContent = fmtArgs(entry.args || {});

    const resultLabel = document.createElement('p');
    resultLabel.className = 'lab-tool-label';
    resultLabel.textContent = 'Result';

    const result = document.createElement('pre');
    result.className = 'lab-code';
    result.textContent = fmtArgs(entry.result || {});

    wrap.append(top, status, argsLabel, args, resultLabel, result);
    toolBody.appendChild(wrap);
  }

  function renderLogs() {
    logMeta.textContent = `${logs.length} step${logs.length === 1 ? '' : 's'}`;
    logBody.innerHTML = '';

    if (logs.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'lab-empty';
      empty.textContent = 'Step-by-step agent actions will appear here.';
      logBody.appendChild(empty);
      return;
    }

    for (const entry of logs) {
      const item = document.createElement('div');
      const real = entry.mode === 'real';
      item.className = `lab-log-entry${real ? ' is-real' : ' is-sim'}`;

      const head = document.createElement('div');
      head.className = 'lab-log-entry__head';

      const phase = document.createElement('span');
      phase.className = 'lab-log-phase';
      phase.textContent = entry.isContextEvent ? `${entry.index}. CONTEXT` : `${entry.index}. ${entry.phase.toUpperCase()}`;
      head.appendChild(phase);

      const badge = document.createElement('span');
      badge.className = `lab-badge ${real ? 'lab-badge--real' : 'lab-badge--sim'}`;
      badge.textContent = real ? 'REAL' : 'SIMULATED';
      head.appendChild(badge);

      const text = document.createElement('p');
      text.className = 'lab-log-text';
      text.textContent = entry.text;
      item.append(head, text);

      if (entry.tool) {
        const detail = document.createElement('p');
        detail.className = 'lab-log-tool';
        detail.textContent = `Tool: ${entry.tool} (${real ? 'real execution' : 'simulated'})${entry.status === 'error' ? ' — error' : ''}`;
        item.appendChild(detail);
      }

      logBody.appendChild(item);
    }

    logBody.scrollTop = logBody.scrollHeight;
  }

  function render() {
    const scenario = currentScenario();
    scenarioSelect.innerHTML = '';
    for (let i = 0; i < scenarios.length; i += 1) {
      const item = scenarios[i];
      const option = document.createElement('option');
      option.value = item.id;
      option.textContent = item.name;
      option.selected = i === scenarioIndex;
      scenarioSelect.appendChild(option);
    }
    scenarioSelect.disabled = scenarios.length <= 1;

    let activeStep = null;
    for (let i = logs.length - 1; i >= 0; i -= 1) {
      if (!logs[i].isContextEvent) {
        activeStep = logs[i];
        break;
      }
    }

    let lastToolStep = null;
    for (let i = logs.length - 1; i >= 0; i -= 1) {
      if (logs[i].tool) {
        lastToolStep = logs[i];
        break;
      }
    }

    setActivePhase(activeStep ? activeStep.phase : null);
    renderTool(lastToolStep);
    renderContext();
    renderLogs();

    stepBtn.disabled = finished;
    autoBtn.disabled = finished;
    autoBtn.textContent = autoTimer ? 'Pause auto' : 'Auto-run';
    resetBtn.disabled = false;
  }

  function stopAuto() {
    if (autoTimer) {
      clearTimeout(autoTimer);
      autoTimer = 0;
    }
    autoBtn.textContent = 'Auto-run';
  }

  function reset() {
    stopAuto();
    stepIndex = 0;
    iteration = 1;
    logs = [];
    finished = false;
    resetContext();
    render();
  }

  function executeTool(step) {
    const tool = tools[step.tool];
    if (!tool) {
      return { status: 'error', result: { error: `Unknown tool: ${step.tool}` } };
    }
    if (step.mode === 'real') {
      try {
        return { status: 'ok', result: tool.run(step.args || {}, api) };
      } catch (error) {
        return { status: 'error', result: { error: String(error && error.message ? error.message : error) } };
      }
    }
    return { status: 'ok', result: step.result || tool.run(step.args || {}, api) };
  }

  function runStep() {
    if (finished) return false;
    const scenario = currentScenario();
    const step = scenario.steps[stepIndex];
    if (!step) {
      finished = true;
      stopAuto();
      render();
      return false;
    }

    let status = 'ok';
    let result = null;
    if (step.phase === 'act' && step.tool) {
      const executed = executeTool(step);
      status = executed.status;
      result = executed.result;
    }

    logs.push({
      index: logs.length + 1,
      iteration,
      phase: step.phase,
      mode: step.mode || 'simulated',
      tool: step.tool || null,
      args: step.args || null,
      result,
      status,
      text: step.text,
      isContextEvent: false,
    });

    const contextAdds = contextItemsForStep(step, result);
    if (contextAdds.length > 0) addContextItems(contextAdds);

    stepIndex += 1;
    if (step.phase === 'repeat') iteration += 1;
    if (stepIndex >= scenario.steps.length || step.done) {
      finished = true;
      stopAuto();
    }
    render();
    return !finished;
  }

  function scheduleAuto() {
    stopAuto();
    autoTimer = window.setTimeout(() => {
      autoTimer = 0;
      const hasMore = runStep();
      if (hasMore) scheduleAuto();
      else render();
    }, AUTO_MS);
    autoBtn.textContent = 'Pause auto';
  }

  function toggleAuto() {
    if (finished) return;
    if (autoTimer) {
      stopAuto();
      render();
      return;
    }
    const hasMore = runStep();
    if (hasMore) scheduleAuto();
  }

  scenarioSelect.addEventListener('change', () => {
    const next = scenarios.findIndex((item) => item.id === scenarioSelect.value);
    scenarioIndex = next >= 0 ? next : 0;
    reset();
  });

  stepBtn.addEventListener('click', () => {
    stopAuto();
    runStep();
  });
  autoBtn.addEventListener('click', toggleAuto);
  resetBtn.addEventListener('click', reset);

  reset();

  return { reset, stopAuto };
}
