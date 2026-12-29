import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { pathToFileURL } from 'node:url';

import { COLLISION, OBSTACLE, PLAYER, POWERUP, RUN, TOKEN, TRACK } from '../js/config.js';
import { Player } from '../js/player.js';
import { Run, PATTERNS, distanceAtTime, speedAtTime, tierWeightsAt } from '../js/run.js';
import { CAMPAIGN_LEVELS, getLevelById, objectiveMet, objectiveProgress, objectiveText } from '../js/levels.js';
import * as progressApi from '../js/progress.js';

const MAX_SEEDS = 20;
const MAX_SECONDS = 180;
const MAX_STEPS = MAX_SECONDS * 60; // 10800
const MAX_PLAYTEST_RUNS = 40;
const DT = 1 / 60;

function clampInt(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(v)));
}

function clampNum(n, min, max, fallback) {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

function ok(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: undefined };
}

function err(message, details = undefined) {
  return { content: [{ type: 'text', text: JSON.stringify({ ok: false, error: message, details }, null, 2) }], isError: true };
}

function makePlayer() { return new Player(); }

function laneOf(player) { return player.lane; }

function obstacleNear(run, player) {
  const half = (player.state === 'slide' ? PLAYER.slideWidth : PLAYER.standWidth) / 2;
  const height = player.state === 'slide' ? PLAYER.slideHeight : player.airborne ? PLAYER.airHeight : PLAYER.standHeight;
  for (const o of run.obstacles) {
    if (!o.active) continue;
    const type = OBSTACLE[o.type];
    if (!type) continue;
    const z = o.at - run.distance;
    if (Math.abs(z - PLAYER.z) > COLLISION.playerHalfDepth + type.halfDepth) continue;
    if (Math.abs(player.x - TRACK.laneX[o.lane]) > half + type.halfWidth) continue;
    if (player.y + height <= type.bottom || player.y >= type.top) continue;
    return { type: o.type, lane: o.lane, z, bottom: type.bottom, top: type.top };
  }
  return null;
}

// Simple deterministic lane-switch autopilot (proves free route exists).
function makeLaneAutopilot(reactSeconds = 0.46) {
  const NEAR = [0, 0, 0];
  return (run, player) => {
    const speed = Math.max(1, run.speed);
    const lookZ = speed * (run.cfg?.spawnLead ?? RUN.spawnLead);
    for (let lane = 0; lane < 3; lane += 1) NEAR[lane] = Infinity;
    for (let i = 0; i < run.obstacles.length; i += 1) {
      const o = run.obstacles[i];
      if (!o.active) continue;
      const type = OBSTACLE[o.type];
      if (!type) continue;
      const dz = o.at - run.distance - (PLAYER.z + COLLISION.playerHalfDepth + type.halfDepth);
      if (dz < -1 || dz > lookZ) continue;
      const ahead = Math.max(0, dz);
      if (ahead < NEAR[o.lane]) NEAR[o.lane] = ahead;
    }
    const clear = (lane) => NEAR[lane] / speed;
    let current = player.lane;
    if (player.laneT < 1) {
      current += player.pendingLaneDir;
      if (player.pendingLaneDir !== 0) return null;
    }
    if (clear(current) > reactSeconds) return null;
    let bestLane = current;
    let bestClear = clear(current);
    for (let lane = 0; lane < 3; lane += 1) {
      if (lane === current) continue;
      let safe = true;
      const step = lane > current ? 1 : -1;
      for (let l = current + step, k = 1; l !== lane + step; l += step, k += 1) {
        if (clear(l) <= k * PLAYER.laneChangeTime + 0.05) { safe = false; break; }
      }
      if (!safe) continue;
      if (clear(lane) > bestClear + 1e-6) { bestClear = clear(lane); bestLane = lane; }
    }
    if (bestLane === current) return null;
    return bestLane < current ? 'left' : 'right';
  };
}

// Smarter autopilot: lane switch when possible, else jump/slide for low/banner.
function makeSmartAutopilot() {
  const laneBot = makeLaneAutopilot(0.46);
  return (run, player) => {
    // Prefer lane switch decisions from lane bot.
    const laneAction = laneBot(run, player);
    if (laneAction) return laneAction;

    // If current lane has imminent obstacle, try jump/slide.
    const speed = Math.max(1, run.speed);
    let nearest = null;
    for (let i = 0; i < run.obstacles.length; i += 1) {
      const o = run.obstacles[i];
      if (!o.active || o.lane !== player.lane) continue;
      const type = OBSTACLE[o.type];
      if (!type) continue;
      const dz = o.at - run.distance - (PLAYER.z + COLLISION.playerHalfDepth + type.halfDepth);
      if (dz < -0.2 || dz > speed * 1.2) continue;
      if (!nearest || dz < nearest.dz) nearest = { o, type, dz };
    }
    if (!nearest) return null;
    const timeToHit = nearest.dz / speed;
    if (nearest.o.type === 'low' || nearest.o.type === 'crate') {
      if (!player.airborne && timeToHit < 0.38) return 'jump';
    } else if (nearest.o.type === 'banner' || nearest.o.type === 'beam') {
      if (!player.airborne && player.state !== 'slide' && timeToHit < 0.32) return 'slide';
    }
    return null;
  };
}

function buildRunConfig({ mode = 'endless', levelId = 1, difficulty = 'normal' } = {}) {
  let cfg = { ...RUN, rngSeed: RUN.rngSeed };
  let level = null;
  if (mode === 'campaign') {
    level = getLevelById(Number(levelId));
    if (!level) throw new Error(`Unknown campaign level: ${levelId}`);
    cfg = { ...cfg, ...level.run, rngSeed: RUN.rngSeed };
  }
  // Optional difficulty overlay for playtesting.
  const d = String(difficulty || 'normal').toLowerCase();
  if (d === 'easy') {
    cfg.speedStart = Math.max(10, cfg.speedStart - 1.5);
    cfg.speedMax = Math.max(cfg.speedStart + 2, cfg.speedMax - 2.5);
    cfg.speedAccel *= 0.8;
    cfg.hardShare = Math.max(0, (cfg.hardShare ?? RUN.hardShare) - 0.2);
  } else if (d === 'hard') {
    cfg.speedStart += 1;
    cfg.speedMax += 2;
    cfg.speedAccel *= 1.15;
    cfg.hardShare = Math.min(0.95, (cfg.hardShare ?? RUN.hardShare) + 0.1);
    cfg.enableNewObstacles = true;
    cfg.powerupsEnabled = true;
  } else if (d === 'normal') {
    // no-op
  } else {
    throw new Error(`Invalid difficulty: ${difficulty}`);
  }
  return { cfg, level };
}

function simulateRun({
  seed = RUN.rngSeed,
  seconds = 20,
  mode = 'endless',
  levelId = 1,
  difficulty = 'normal',
  autopilot = 'smart', // none|lane|smart
  actions = [], // [{at:number, action:string}]
} = {}) {
  const boundedSeconds = clampNum(seconds, 0.1, MAX_SECONDS, 20);
  const totalSteps = Math.min(MAX_STEPS, Math.round(boundedSeconds / DT));
  const seedU32 = (Number(seed) >>> 0);
  const { cfg, level } = buildRunConfig({ mode, levelId, difficulty });
  const run = new Run(cfg);
  run.reset(seedU32);
  const player = new Player();
  player.reset();

  const bot = autopilot === 'lane' ? makeLaneAutopilot(0.46)
    : autopilot === 'smart' ? makeSmartAutopilot()
    : null;

  // sanitize actions
  const script = Array.isArray(actions) ? actions
    .filter((a) => a && typeof a === 'object')
    .map((a) => ({ at: clampNum(a.at, 0, boundedSeconds, 0), action: String(a.action || '') }))
    .filter((a) => ['left','right','jump','slide'].includes(a.action))
    .sort((a,b)=>a.at-b.at)
    .slice(0, 200) : [];
  let scriptIdx = 0;

  const issues = [];
  let crashed = false;
  let crashInfo = null;
  let maxObs = 0;
  let maxTok = 0;
  let prevScore = 0;
  let prevDistance = 0;
  let pickupEvents = 0;

  for (let i = 0; i < totalSteps; i += 1) {
    const t = i * DT;
    while (scriptIdx < script.length && script[scriptIdx].at <= t + 1e-9) {
      player.handleAction(script[scriptIdx].action);
      scriptIdx += 1;
    }
    if (bot) {
      const a = bot(run, player);
      if (a) player.handleAction(a);
    }

    player.update(DT);
    const before = { score: run.score, tokens: run.tokensCollected, distance: run.distance, bonus: run.scoreBonus };
    const wasCrash = run.update(DT, player);

    // scoring invariants
    const expectedScore = Math.floor(run.distance) + run.tokensCollected * cfg.tokenValue + run.scoreBonus;
    if (run.score !== expectedScore) {
      issues.push({ type: 'scoring', step: i, t: +t.toFixed(3), message: 'score formula mismatch', actual: run.score, expected: expectedScore });
    }
    if (run.score < prevScore) {
      issues.push({ type: 'scoring', step: i, t: +t.toFixed(3), message: 'score decreased', prev: prevScore, actual: run.score });
    }
    if (run.distance < prevDistance - 1e-9) {
      issues.push({ type: 'scoring', step: i, t: +t.toFixed(3), message: 'distance decreased' });
    }
    if (run.tokensCollected < before.tokens) {
      issues.push({ type: 'scoring', step: i, t: +t.toFixed(3), message: 'token count decreased' });
    }
    if (run.scoreBonus < before.bonus) {
      issues.push({ type: 'scoring', step: i, t: +t.toFixed(3), message: 'scoreBonus decreased' });
    }
    if (run.pickupCount > 0) pickupEvents += run.pickupCount;

    // collision consistency check when crash reported
    if (wasCrash) {
      const culprit = obstacleNear(run, player);
      // culprit may be null because run.update already marked crashed; we check against state at impact.
      // Do a manual re-check using current positions: obstacle that overlaps.
      if (!culprit) {
        // Diagnostic only: crash was reported by actual game logic; post-update geometry scan did not re-find culprit.
        issues.push({ type: 'collision_warning', step: i, t: +t.toFixed(3), message: 'run reported crash but no overlapping active obstacle found by post-update geometry scan (diagnostic)', player: { lane: player.lane, x: +player.x.toFixed(3), y: +player.y.toFixed(3), state: player.state } });
      } else {
        crashInfo = { t: +(t + DT).toFixed(3), ...culprit };
      }
      crashed = true;
      break;
    }

    // pool / spawn sanity
    let activeObs = 0; for (const o of run.obstacles) if (o.active) activeObs++;
    let activeTok = 0; for (const tkn of run.tokens) if (tkn.active) activeTok++;
    if (activeObs > maxObs) maxObs = activeObs;
    if (activeTok > maxTok) maxTok = activeTok;
    if (activeObs > run.obstacles.length) issues.push({ type: 'spawn', step: i, message: 'active obstacles exceed pool' });
    if (activeTok > run.tokens.length) issues.push({ type: 'spawn', step: i, message: 'active tokens exceed pool' });

    prevScore = run.score;
    prevDistance = run.distance;
  }

  const objective = level ? level.objective : null;
  return {
    ok: issues.length === 0 && !crashed,
    clean: issues.length === 0 && !crashed,
    issuesCount: issues.length,
    mode,
    level: level ? { id: level.id, name: level.name, objective: level.objective } : null,
    difficulty,
    seed: seedU32,
    seconds: boundedSeconds,
    elapsed: +run.elapsed.toFixed(3),
    distance: +run.distance.toFixed(3),
    speed: +run.speed.toFixed(3),
    score: run.score,
    tokensCollected: run.tokensCollected,
    scoreBonus: run.scoreBonus,
    crashed,
    crash: crashInfo,
    objective: objective ? {
      label: objectiveText(objective),
      target: objective.target,
      progress: objectiveProgress(run, objective),
      met: objectiveMet(run, objective),
    } : null,
    autopilot,
    peakActiveObstacles: maxObs,
    peakActiveTokens: maxTok,
    pickupEvents,
    issues,
  };
}

function testCollisionScenarios() {
  const results = [];
  const push = (name, pass, detail = {}) => results.push({ name, pass, ...detail });

  // 1. Idle into low barrier should crash.
  {
    const { cfg } = buildRunConfig({ mode: 'endless' });
    const run = new Run(cfg); run.reset(1);
    const player = new Player(); player.reset();
    let crashed = false; let tCrash = null;
    for (let i = 0; i < 600; i++) { player.update(DT); if (run.update(DT, player)) { crashed = true; tCrash = run.elapsed; break; } }
    push('idle hits low barrier', crashed && tCrash > 3.8 && tCrash < 4.2, { crashed, tCrash, tokens: run.tokensCollected });
  }

  // 2. Jump clears low barrier.
  {
    const { cfg } = buildRunConfig({ mode: 'endless' });
    const run = new Run(cfg); run.reset(1);
    const player = new Player(); player.reset();
    let crashed = false; let crashType = null;
    for (let i = 0; i < 600; i++) {
      const t = i * DT;
      if (Math.abs(t - 3.62) < DT/2) player.handleAction('jump'); // before low barrier at ~4.02
      player.update(DT);
      if (run.update(DT, player)) { crashed = true; crashType = obstacleNear(run, player)?.type || 'unknown'; break; }
    }
    // After jumping low, should not crash on 'low' as first crash; may crash later on banner/block.
    push('jump clears low barrier (first crash is not low)', crashed && crashType !== 'low', { crashed, crashType });
  }

  // 3. Slide clears banner after jumping low.
  {
    const { cfg } = buildRunConfig({ mode: 'endless' });
    const run = new Run(cfg); run.reset(1);
    const player = new Player(); player.reset();
    let crashed = false; let crashType = null;
    for (let i = 0; i < 700; i++) {
      const t = i * DT;
      if (Math.abs(t - 3.62) < DT/2) player.handleAction('jump');
      if (Math.abs(t - 5.55) < DT/2) player.handleAction('slide');
      player.update(DT);
      if (run.update(DT, player)) { crashed = true; crashType = obstacleNear(run, player)?.type || 'unknown'; break; }
    }
    push('jump+slide clears low and banner (first crash is block)', crashed && crashType === 'block', { crashed, crashType });
  }

  // 4. Jumping into banner still crashes.
  {
    const { cfg } = buildRunConfig({ mode: 'endless' });
    const run = new Run(cfg); run.reset(1);
    const player = new Player(); player.reset();
    let crashed = false; let crashType = null;
    for (let i = 0; i < 700; i++) {
      const t = i * DT;
      if (Math.abs(t - 3.62) < DT/2) player.handleAction('jump');
      if (Math.abs(t - 5.55) < DT/2) player.handleAction('jump'); // wrong action
      player.update(DT);
      if (run.update(DT, player)) { crashed = true; crashType = obstacleNear(run, player)?.type || 'unknown'; break; }
    }
    push('jumping into banner crashes on banner', crashed && crashType === 'banner', { crashed, crashType });
  }

  // 5. Lane switch avoids block.
  {
    const { cfg } = buildRunConfig({ mode: 'endless' });
    const run = new Run(cfg); run.reset(1);
    const player = new Player(); player.reset();
    let crashed = false;
    for (let i = 0; i < 900; i++) {
      const t = i * DT;
      if (Math.abs(t - 3.62) < DT/2) player.handleAction('jump');
      if (Math.abs(t - 5.55) < DT/2) player.handleAction('slide');
      if (Math.abs(t - 7.0) < DT/2) player.handleAction('left');
      player.update(DT);
      if (run.update(DT, player)) { crashed = true; break; }
    }
    push('lane switch avoids full-height block in intro', !crashed, { crashed, elapsed: run.elapsed, tokens: run.tokensCollected });
  }

  // 6. Score formula matches distance+tokens.
  {
    const { cfg } = buildRunConfig({ mode: 'endless' });
    const run = new Run(cfg); run.reset(1);
    const player = new Player(); player.reset();
    for (let i = 0; i < 300; i++) { player.update(DT); run.update(DT, player); if (run.crashed) break; }
    const expected = Math.floor(run.distance) + run.tokensCollected * cfg.tokenValue + run.scoreBonus;
    push('score formula matches', run.score === expected, { score: run.score, expected, distance: run.distance, tokens: run.tokensCollected, bonus: run.scoreBonus });
  }

  // 7. Shield absorbs one crash.
  {
    const { cfg } = buildRunConfig({ mode: 'endless' });
    cfg.powerupsEnabled = false;
    const run = new Run(cfg); run.reset(1);
    const player = new Player(); player.reset();
    // force shield
    run.shieldCharges = 1;
    let crashed = false;
    let sawAbsorb = false;
    for (let i = 0; i < 600; i++) {
      player.update(DT);
      const didCrash = run.update(DT, player);
      if (!sawAbsorb && run.elapsed > 4.05 && run.shieldCharges === 0) sawAbsorb = true;
      if (didCrash) { crashed = true; break; }
    }
    // with shield, the low barrier should be absorbed (no crash at ~4s); may crash later
    push('shield absorbs first obstacle hit', sawAbsorb && (!crashed || run.elapsed > 4.5), { crashed, elapsed: run.elapsed, shieldCharges: run.shieldCharges, sawAbsorb });
  }

  // 8. Multiplier gives bonus on token pickup.
  {
    const { cfg } = buildRunConfig({ mode: 'endless' });
    const run = new Run(cfg); run.reset(1);
    const player = new Player(); player.reset();
    // simulate until first token pickup
    let baseScore = null;
    for (let i = 0; i < 200; i++) { player.update(DT); run.update(DT, player); if (run.tokensCollected > 0) { baseScore = run.scoreBonus; break; } }
    // new run with multiplier
    const run2 = new Run(cfg); run2.reset(1);
    const player2 = new Player(); player2.reset();
    run2.multiplier = 2; run2.multiplierTime = 5;
    let bonusScore = null;
    for (let i = 0; i < 200; i++) { player2.update(DT); run2.update(DT, player2); if (run2.tokensCollected > 0) { bonusScore = run2.scoreBonus; break; } }
    push('multiplier adds score bonus on token pickup', bonusScore > baseScore && run2.tokensCollected > 0, { baseScore, bonusScore, tokens: run2.tokensCollected });
  }

  // 9. Magnet pulls nearby token into collection (deterministic setup).
  {
    const { cfg } = buildRunConfig({ mode: 'endless' });
    const run = new Run(cfg); run.reset(1);
    const player = new Player(); player.reset();
    // Deterministic setup: one token in adjacent lane at player Z/Y, magnet active.
    for (const t of run.tokens) t.active = false;
    for (const o of run.obstacles) o.active = false;
    run.magnetTime = 5;
    run.tokensCollected = 0;
    run.score = 0;
    run.scoreBonus = 0;
    const token = run.tokens[0];
    token.active = true;
    token.lane = 0; // different lane than player (starts lane 1)
    token.y = 1.0;
    token.at = run.distance + PLAYER.z; // exactly at player z
    token.phase = 0;
    player.lane = 1; player.fromLane = 1; player.toLane = 1; player.laneT = 1; player.x = TRACK.laneX[1];
    player.y = 0; player.vy = 0; player.airborne = false; player.sliding = false; player.state = 'run';
    player.update(DT);
    run.update(DT, player);
    push('magnet pulls nearby token into collection', run.tokensCollected === 1 && token.active === false, { tokensCollected: run.tokensCollected, tokenActive: token.active, magnetTime: run.magnetTime });
  }

  const passed = results.filter(r => r.pass).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

function testCampaign() {
  const results = [];
  const push = (name, pass, detail = {}) => results.push({ name, pass, ...detail });

  push('has 5 campaign levels', CAMPAIGN_LEVELS.length === 5, { count: CAMPAIGN_LEVELS.length });
  const ids = CAMPAIGN_LEVELS.map(l => l.id);
  push('level ids are 1-5 unique', JSON.stringify(ids) === JSON.stringify([1,2,3,4,5]), { ids });

  const seenNames = new Set();
  for (const level of CAMPAIGN_LEVELS) {
    push(`level ${level.id} has name/station/theme`, !!(level.name && level.station && level.theme), { name: level.name, station: level.station, theme: level.theme });
    push(`level ${level.id} has valid objective`, !!level.objective && ['distance','tokens','score','survive'].includes(level.objective.type) && Number(level.objective.target) > 0 && !!level.objective.label, { objective: level.objective });
    push(`level ${level.id} run config has speed bounds`, level.run.speedStart > 0 && level.run.speedMax >= level.run.speedStart && level.run.speedAccel > 0, { speedStart: level.run.speedStart, speedMax: level.run.speedMax, speedAccel: level.run.speedAccel });
    push(`level ${level.id} theme is non-empty string`, typeof level.theme === 'string' && level.theme.length > 0, { theme: level.theme });
    seenNames.add(level.name);
  }
  push('level names unique', seenNames.size === CAMPAIGN_LEVELS.length, { unique: seenNames.size });

  // objective helpers
  {
    const fake = { distance: 100.9, tokensCollected: 5, score: 250, elapsed: 33.2 };
    push('objectiveProgress distance', objectiveProgress(fake, {type:'distance',target:1}) === 100);
    push('objectiveProgress tokens', objectiveProgress(fake, {type:'tokens',target:1}) === 5);
    push('objectiveProgress score', objectiveProgress(fake, {type:'score',target:1}) === 250);
    push('objectiveProgress survive', objectiveProgress(fake, {type:'survive',target:1}) === 33);
    push('objectiveMet true', objectiveMet(fake, {type:'distance',target:100}) === true);
    push('objectiveMet false', objectiveMet(fake, {type:'distance',target:101}) === false);
  }

  // progression logic (actual module)
  {
    const fresh = progressApi.loadProgress({ getItem: () => null });
    push('fresh progress unlocks only level 1', fresh.unlocked === 1 && Array.isArray(fresh.completed) && fresh.completed.length === 0, fresh);
    const after1 = progressApi.markLevelComplete(fresh, 1, 123);
    push('completing level 1 unlocks level 2', after1.unlocked === 2 && after1.completed.includes(1), after1);
    const after1b = progressApi.recordLevelBest(after1, 1, 50);
    push('lower best does not replace', progressApi.bestScoreForLevel(after1b,1) === 123);
    const after1c = progressApi.recordLevelBest(after1b, 1, 200);
    push('higher best replaces', progressApi.bestScoreForLevel(after1c,1) === 200);
    const corrupted = progressApi.loadProgress({ getItem: () => '{not json' });
    push('corrupted storage falls back safely', corrupted.unlocked === 1 && corrupted.completed.length === 0, corrupted);
    const weird = progressApi.loadProgress({ getItem: () => JSON.stringify({ unlocked: 99, completed: [2,'x',2], bestScores: {1: -5, 2: 30.9} }) });
    push('invalid fields normalized', weird.unlocked === 3 && JSON.stringify(weird.completed) === JSON.stringify([2]) && progressApi.bestScoreForLevel(weird,2)===30 && progressApi.bestScoreForLevel(weird,1)===0, weird);
    const reset = progressApi.resetProgress({ removeItem: () => {} });
    push('reset returns default progress', reset.unlocked === 1 && reset.completed.length === 0, reset);
  }

  // Simulate each campaign level briefly (deterministic) with smart autopilot.
  for (const level of CAMPAIGN_LEVELS) {
    const sim = simulateRun({ seed: 12345, seconds: Math.min(30, MAX_SECONDS), mode: 'campaign', levelId: level.id, difficulty: 'normal', autopilot: 'smart' });
    push(`level ${level.id} sim runs without scoring/spawn issues`, sim.issues.length === 0, { issues: sim.issues.slice(0,3), score: sim.score, crashed: sim.crashed, elapsed: sim.elapsed });
    push(`level ${level.id} objective is tracked`, !!sim.objective && sim.objective.target === level.objective.target && sim.objective.label === level.objective.label, sim.objective);
    // level should not crash in first 2 seconds under smart autopilot (sanity)
    push(`level ${level.id} survives first 2s (smart autopilot)`, sim.elapsed >= 2 || !sim.crashed, { elapsed: sim.elapsed, crashed: sim.crashed, crash: sim.crash });
  }

  const passed = results.filter(r => r.pass).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

function patternFairnessAudit() {
  const results = [];
  const push = (name, pass, detail = {}) => results.push({ name, pass, ...detail });
  const all = [...PATTERNS.intro, ...PATTERNS.easy, ...PATTERNS.medium, ...PATTERNS.hard];

  // unique ids
  const ids = new Set();
  const dupes = [];
  for (const p of all) { if (ids.has(p.id)) dupes.push(p.id); ids.add(p.id); }
  push('pattern ids unique', dupes.length === 0, { dupes });

  // every pattern leaves at least one free lane
  const badFree = all.filter(p => [0,1,2].every(l => p.obs.some(o => o.lane === l))).map(p=>p.id);
  push('every pattern leaves a free lane', badFree.length === 0, { badFree });

  // no obstacle after block in same lane; same-lane jump/slide gap >= 0.9
  const laneIssues = [];
  for (const p of all) {
    for (let lane=0; lane<3; lane++) {
      const seq = p.obs.filter(o=>o.lane===lane).sort((a,b)=>a.t-b.t);
      let seenBlock=false; let lastAction=null;
      for (const o of seq) {
        if (seenBlock) laneIssues.push(`${p.id}:lane${lane}:after-block`);
        if (o.type==='block') seenBlock=true;
        else {
          if (lastAction !== null && (o.t-lastAction) < 0.9 - 1e-9) laneIssues.push(`${p.id}:lane${lane}:action-gap:${(o.t-lastAction).toFixed(3)}`);
          lastAction = o.t;
        }
      }
    }
  }
  push('no obstacle after block / action gap >= 0.9s', laneIssues.length === 0, { laneIssues: laneIssues.slice(0,10) });

  // tokens not on blockers / not baiting
  const tokenIssues = [];
  for (const p of all) {
    for (const t of p.toks) {
      for (const o of p.obs) {
        if (o.lane !== t.lane) continue;
        const dt = Math.abs(o.t - t.t);
        if (o.type === 'block' && dt <= 0.3) tokenIssues.push(`${p.id}:token-on-block`);
        if (o.type === 'low' && dt <= 0.3 && t.y < 1.0 - 1e-9) tokenIssues.push(`${p.id}:low-token-too-low`);
        if (o.type === 'banner' && dt <= 0.3 && t.y > 0.8 + 1e-9) tokenIssues.push(`${p.id}:banner-token-too-high`);
      }
    }
  }
  push('tokens do not bait unsafe actions', tokenIssues.length === 0, { tokenIssues: tokenIssues.slice(0,10) });

  // gaps
  const smallGap = all.filter(p => p.gap < 0.72).map(p=>p.id);
  push('pattern gaps >= 0.72s', smallGap.length === 0, { smallGap });

  const passed = results.filter(r=>r.pass).length;
  return { ok: passed === results.length, passed, total: results.length, results };
}

function liveSpawnAudit({ seeds=[1,2,3,42,12345], seconds=60, mode='endless', levelId=1, difficulty='normal', autopilot='lane' } = {}) {
  const findings = [];
  const boundedSeeds = seeds.slice(0, 8).map(s => (Number(s)>>>0));
  const boundedSeconds = clampNum(seconds, 10, 120, 60);

  for (const seed of boundedSeeds) {
    const sim = simulateRun({ seed, seconds: boundedSeconds, mode, levelId, difficulty, autopilot });
    // scoring issues
    for (const issue of sim.issues) findings.push({ seed, mode, levelId, difficulty, ...issue });

    // survival/fairness: lane autopilot should survive; if not, flag unfair/possible bug
    if (sim.crashed) {
      findings.push({ type: 'fairness_or_collision', seed, mode, levelId, difficulty, message: 'lane/smart autopilot crashed (possible unfair spawn or collision issue)', crash: sim.crash, elapsed: sim.elapsed, score: sim.score });
    }

    // active pool sanity
    if (sim.peakActiveObstacles >= RUN.obstaclePool) {
      findings.push({ type: 'spawn', seed, mode, levelId, difficulty, message: 'obstacle pool saturated', peakActiveObstacles: sim.peakActiveObstacles, pool: RUN.obstaclePool });
    }
    if (sim.peakActiveTokens >= RUN.tokenPool) {
      findings.push({ type: 'spawn', seed, mode, levelId, difficulty, message: 'token pool saturated', peakActiveTokens: sim.peakActiveTokens, pool: RUN.tokenPool });
    }
  }

  return { ok: findings.length === 0, seeds: boundedSeeds, seconds: boundedSeconds, findings };
}

function runPlaytest({ seeds = [1,2,3,42,12345], seconds = 45, difficulties = ['easy','normal','hard'], includeCampaign = true } = {}) {
  const boundedSeeds = Array.isArray(seeds) ? seeds.slice(0, MAX_SEEDS).map(s => (Number(s)>>>0)) : [1,2,3];
  const boundedSeconds = clampNum(seconds, 10, 120, 45);
  const diffs = Array.isArray(difficulties) ? difficulties.map(String).filter(d=>['easy','normal','hard'].includes(d)).slice(0,3) : ['normal'];
  const useDiffs = diffs.length ? diffs : ['normal'];

  const report = {
    ok: true,
    deterministic: true,
    seeds: boundedSeeds,
    seconds: boundedSeconds,
    difficulties: useDiffs,
    checks: {},
    issues: [],
    summary: {},
  };

  // Static pattern fairness
  const patternAudit = patternFairnessAudit();
  report.checks.patternFairness = { ok: patternAudit.ok, passed: patternAudit.passed, total: patternAudit.total };
  for (const r of patternAudit.results) if (!r.pass) report.issues.push({ category: 'unfair_obstacle_spawning', ...r });

  // Static campaign checks
  const campaignAudit = testCampaign();
  report.checks.campaign = { ok: campaignAudit.ok, passed: campaignAudit.passed, total: campaignAudit.total };
  for (const r of campaignAudit.results) if (!r.pass) report.issues.push({ category: 'campaign_objective_error', ...r });

  // Live endless runs across seed/difficulty matrix
  let liveRuns = 0;
  let liveCrashes = 0;
  for (const difficulty of useDiffs) {
    for (const seed of boundedSeeds) {
      if (liveRuns >= MAX_PLAYTEST_RUNS) break;
      const sim = simulateRun({ seed, seconds: boundedSeconds, mode: 'endless', difficulty, autopilot: 'lane' });
      liveRuns++;
      if (sim.crashed) { liveCrashes++; report.issues.push({ category: 'collision_or_fairness', mode:'endless', difficulty, seed, message:'lane autopilot crashed', crash: sim.crash, elapsed: sim.elapsed }); }
      for (const issue of sim.issues) {
        const category = issue.type === 'scoring' ? 'scoring_error'
          : issue.type === 'collision' ? 'collision_error'
          : issue.type === 'collision_warning' ? 'collision_warning'
          : issue.type === 'spawn' ? 'unfair_obstacle_spawning'
          : 'other';
        report.issues.push({ category, mode:'endless', difficulty, seed, ...issue });
      }
    }
  }

  // Campaign objective reachability/simulation
  const campaignSims = [];
  if (includeCampaign) {
    for (const level of CAMPAIGN_LEVELS) {
      for (const seed of boundedSeeds.slice(0, 3)) {
        if (liveRuns >= MAX_PLAYTEST_RUNS) break;
        // simulate long enough to potentially meet objective
        const targetSeconds = level.objective.type === 'survive' ? Math.min(MAX_SECONDS, level.objective.target + 10) : Math.min(90, boundedSeconds);
        const sim = simulateRun({ seed, seconds: targetSeconds, mode: 'campaign', levelId: level.id, difficulty: 'normal', autopilot: 'lane' });
        liveRuns++;
        campaignSims.push({ levelId: level.id, seed, crashed: sim.crashed, elapsed: sim.elapsed, objective: sim.objective, issues: sim.issues.length });
        for (const issue of sim.issues) {
          const category = issue.type === 'scoring' ? 'scoring_error'
            : issue.type === 'collision' ? 'collision_error'
            : issue.type === 'collision_warning' ? 'collision_warning'
            : issue.type === 'spawn' ? 'unfair_obstacle_spawning'
            : 'other';
          report.issues.push({ category, mode:'campaign', levelId: level.id, seed, ...issue });
        }
        // Survive objective: lane autopilot should survive to target.
        if (level.objective.type === 'survive' && sim.crashed && sim.elapsed < level.objective.target) {
          report.issues.push({ category: 'campaign_objective_error', mode:'campaign', levelId: level.id, seed, message: 'campaign survive objective appears unreachable/crash before target under lane autopilot', elapsed: sim.elapsed, target: level.objective.target, crash: sim.crash });
        }
        // Distance/score objectives: should not crash before a reasonable window (heuristic) - flag as warning via issue only when clearly broken.
        if (['distance','score','tokens'].includes(level.objective.type) && sim.crashed && sim.elapsed < 5) {
          report.issues.push({ category: 'collision_or_fairness', mode:'campaign', levelId: level.id, seed, message: 'campaign level crashed too early under lane autopilot', elapsed: sim.elapsed, crash: sim.crash });
        }
      }
    }
  }

  // Dedupe-ish summary
  const byCategory = {};
  for (const issue of report.issues) {
    byCategory[issue.category] = (byCategory[issue.category] || 0) + 1;
  }
  report.summary = {
    totalRuns: liveRuns,
    liveCrashes,
    campaignSimulations: campaignSims.length,
    issueCount: report.issues.length,
    byCategory,
    passed: report.issues.length === 0,
  };
  report.ok = report.issues.length === 0;
  report.checks.liveSimulation = { ok: liveCrashes === 0, runs: liveRuns, crashes: liveCrashes };
  report.campaignSimulations = campaignSims;
  return report;
}

const server = new McpServer({
  name: 'metro-dash-lab',
  version: '0.1.0',
});

server.tool(
  'get_game_config',
  'Return Metro Dash game configuration and level data used by the actual game logic.',
  {
    section: z.enum(['all','run','player','obstacles','tokens','powerups','collision','track','campaign','patterns']).optional().describe('Config section to return (default: all)'),
  },
  async ({ section = 'all' }) => {
    const data = {
      run: RUN,
      player: PLAYER,
      obstacles: OBSTACLE,
      tokens: TOKEN,
      powerups: POWERUP,
      collision: COLLISION,
      track: TRACK,
      campaign: CAMPAIGN_LEVELS,
      patterns: {
        introCount: PATTERNS.intro.length,
        easyCount: PATTERNS.easy.length,
        mediumCount: PATTERNS.medium.length,
        hardCount: PATTERNS.hard.length,
        ids: {
          intro: PATTERNS.intro.map(p=>p.id),
          easy: PATTERNS.easy.map(p=>p.id),
          medium: PATTERNS.medium.map(p=>p.id),
          hard: PATTERNS.hard.map(p=>p.id),
        },
      },
    };
    const payload = section === 'all' ? data : { [section]: data[section] };
    return ok({ ok: true, section, config: payload });
  }
);

server.tool(
  'simulate_run',
  'Deterministically simulate a Metro Dash run using the actual game logic. Bounded for safety.',
  {
    seed: z.number().int().min(0).max(4294967295).optional().describe('Deterministic RNG seed (uint32)'),
    seconds: z.number().min(0.1).max(MAX_SECONDS).optional().describe(`Simulation duration in seconds (max ${MAX_SECONDS})`),
    mode: z.enum(['endless','campaign']).optional().describe('Run mode'),
    levelId: z.number().int().min(1).max(5).optional().describe('Campaign level id (1-5), used when mode=campaign'),
    difficulty: z.enum(['easy','normal','hard']).optional().describe('Difficulty overlay for playtesting'),
    autopilot: z.enum(['none','lane','smart']).optional().describe('Deterministic autopilot (default smart)'),
    actions: z.array(z.object({
      at: z.number().min(0).max(MAX_SECONDS).describe('Time in seconds'),
      action: z.enum(['left','right','jump','slide']),
    })).max(200).optional().describe('Optional scripted actions'),
  },
  async (args) => {
    try {
      const result = simulateRun({
        seed: args.seed ?? RUN.rngSeed,
        seconds: args.seconds ?? 20,
        mode: args.mode ?? 'endless',
        levelId: args.levelId ?? 1,
        difficulty: args.difficulty ?? 'normal',
        autopilot: args.autopilot ?? 'smart',
        actions: args.actions ?? [],
      });
      return ok(result);
    } catch (e) {
      return err(e.message || String(e));
    }
  }
);

server.tool(
  'test_collision',
  'Run deterministic collision/scoring/mechanics checks against actual Metro Dash logic.',
  {},
  async () => {
    try {
      return ok(testCollisionScenarios());
    } catch (e) {
      return err(e.message || String(e));
    }
  }
);

server.tool(
  'test_campaign',
  'Validate campaign levels, objectives, progression rules, and basic campaign simulations using actual game logic.',
  {},
  async () => {
    try {
      return ok(testCampaign());
    } catch (e) {
      return err(e.message || String(e));
    }
  }
);

server.tool(
  'run_playtest',
  'Run deterministic automated playtests across multiple seeds and difficulties. Reports collision/scoring/spawn/campaign issues.',
  {
    seeds: z.array(z.number().int().min(0).max(4294967295)).min(1).max(MAX_SEEDS).optional().describe('Seeds to test (max 20)'),
    seconds: z.number().min(10).max(120).optional().describe('Seconds per simulation (max 120)'),
    difficulties: z.array(z.enum(['easy','normal','hard'])).min(1).max(3).optional().describe('Difficulty overlays to test'),
    includeCampaign: z.boolean().optional().describe('Include campaign simulations (default true)'),
  },
  async (args) => {
    try {
      const result = runPlaytest({
        seeds: args.seeds ?? [1,2,3,42,12345],
        seconds: args.seconds ?? 45,
        difficulties: args.difficulties ?? ['easy','normal','hard'],
        includeCampaign: args.includeCampaign ?? true,
      });
      return ok(result);
    } catch (e) {
      return err(e.message || String(e));
    }
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[metro-dash-lab] MCP server running on stdio');
}

const isDirectRun = !!(process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href);

if (isDirectRun) {
  main().catch((error) => {
    console.error('[metro-dash-lab] fatal:', error);
    process.exit(1);
  });
}

export { simulateRun, testCollisionScenarios, testCampaign, runPlaytest, patternFairnessAudit };
