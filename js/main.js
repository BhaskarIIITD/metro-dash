import { LOOP, PLAYER, PREVIEW, RUN, TRACK } from './config.js';
import { AudioFx } from './audio.js';
import { Fx } from './fx.js';
import { InputController } from './input.js';
import { FixedStepLoop } from './loop.js';
import { Player } from './player.js';
import { Renderer } from './renderer.js';
import { Run, speedAtTime, tierWeightsAt } from './run.js';
import { initAgentLab } from './agent-lab.js';

const TAU = Math.PI * 2;
const BEST_KEY = 'metroDash.best';

const stage = document.getElementById('stage');
const canvas = document.getElementById('game');
const screens = {
  title: document.getElementById('title-screen'),
  pause: document.getElementById('pause-screen'),
  gameover: document.getElementById('gameover-screen'),
  lab: document.getElementById('lab-screen'),
};
const gameoverPanel = screens.gameover.querySelector('.panel--score');
const gameoverEyebrow = document.getElementById('gameover-eyebrow');
const debugBadge = document.getElementById('debug-badge');
const scoreEl = document.getElementById('score');
const tokensEl = document.getElementById('tokens');
const finalScoreEl = document.getElementById('final-score');
const finalTokensEl = document.getElementById('final-tokens');
const finalBestEl = document.getElementById('final-best');
const titleBestEl = document.getElementById('title-best-value');
const previewBtn = document.getElementById('preview-btn');
const pauseBtn = document.getElementById('pause-btn');
const resumeBtn = document.getElementById('resume-btn');
const pauseHomeBtn = document.getElementById('pause-home-btn');
const againBtn = document.getElementById('again-btn');
const homeBtn = document.getElementById('home-btn');
const labBtn = document.getElementById('lab-btn');
const labCloseBtn = document.getElementById('lab-close-btn');

const agentLab = initAgentLab({
  scenarioSelect: document.getElementById('lab-scenario'),
  stepBtn: document.getElementById('lab-step-btn'),
  autoBtn: document.getElementById('lab-auto-btn'),
  resetBtn: document.getElementById('lab-reset-btn'),
  chips: Array.from(document.querySelectorAll('.lab-chip[data-phase]')),
  toolMeta: document.getElementById('lab-tool-meta'),
  toolBody: document.getElementById('lab-tool'),
  logMeta: document.getElementById('lab-log-meta'),
  logBody: document.getElementById('lab-log'),
  contextMeta: document.getElementById('lab-context-meta'),
  contextFill: document.getElementById('lab-context-fill'),
  contextBody: document.getElementById('lab-context'),
  api: {
    getGameState() {
      return {
        screen,
        score: run.score,
        tokens: run.tokensCollected,
        bestScore,
        distance: Math.floor(run.distance),
        speed: Number(run.speed.toFixed(2)),
        elapsed: Number(run.elapsed.toFixed(2)),
        crashed: run.crashed,
        player: {
          lane: player.lane,
          state: player.state,
          y: Number(player.y.toFixed(2)),
          airborne: player.airborne,
          sliding: player.sliding,
        },
        audio: {
          unlocked: !!audio.ctx,
          state: audio.ctx ? audio.ctx.state : 'locked',
        },
        hitbox: showHitbox,
      };
    },
    getConfigSnapshot() {
      return {
        speedStart: RUN.speedStart,
        speedMax: RUN.speedMax,
        speedAccel: RUN.speedAccel,
        easyOnlyUntil: RUN.easyOnlyUntil,
        mediumRampEnd: RUN.mediumRampEnd,
        hardRampStart: RUN.hardRampStart,
        hardRampEnd: RUN.hardRampEnd,
        hardShare: RUN.hardShare,
        spawnLead: RUN.spawnLead,
        firstPatternAt: RUN.firstPatternAt,
        playerLaneChange: PLAYER.laneChangeTime,
        jumpVelocity: PLAYER.jumpVelocity,
        slideTime: PLAYER.slideTime,
      };
    },
    sampleSpeedCurve() {
      return [0, 10, 30, 60, 75].map((t) => ({ t, speed: Number(speedAtTime(t).toFixed(2)) }));
    },
    sampleTierWeights() {
      return [0, 10, 22, 34, 44, 66, 90].map((t) => {
        const [easy, medium, hard] = tierWeightsAt(t);
        return {
          t,
          easy: Number(easy.toFixed(2)),
          medium: Number(medium.toFixed(2)),
          hard: Number(hard.toFixed(2)),
        };
      });
    },
    runCollisionProbe({
      lane = PLAYER.startLane,
      obstacleType = 'low',
      playerAction = 'none',
      obstacleLead = 10,
      jumpLead = 4.5,
      steps = 180,
    } = {}) {
      const probeRun = new Run(RUN.rngSeed);
      probeRun.reset(RUN.rngSeed);
      probeRun.nextArrival = Infinity;
      for (let i = 0; i < probeRun.obstacles.length; i += 1) probeRun.obstacles[i].active = false;
      for (let i = 0; i < probeRun.tokens.length; i += 1) probeRun.tokens[i].active = false;

      const obstacle = probeRun.obstacles[0];
      obstacle.active = true;
      obstacle.type = obstacleType;
      obstacle.lane = lane;
      obstacle.at = probeRun.distance + PLAYER.z + obstacleLead;

      const probePlayer = new Player();
      probePlayer.reset();
      probePlayer.lane = lane;
      probePlayer.fromLane = lane;
      probePlayer.toLane = lane;
      probePlayer.x = TRACK.laneX[lane];

      let actionAppliedAtStep = null;
      let collidedAtStep = null;
      let collidedAtDistance = null;
      let passedAtStep = null;
      let minClearance = Infinity;
      let maxY = 0;
      const dt = 1 / 60;

      for (let i = 0; i < steps; i += 1) {
        const zBefore = obstacle.at - probeRun.distance;
        if (actionAppliedAtStep === null && playerAction === 'jump' && zBefore <= PLAYER.z + jumpLead) {
          probePlayer.handleAction('jump');
          actionAppliedAtStep = i + 1;
        }

        probePlayer.update(dt);
        const crashed = probeRun.update(dt, probePlayer);
        const z = obstacle.at - probeRun.distance;
        const clearance = Math.abs(z - PLAYER.z);

        if (z >= 0 && clearance < minClearance) minClearance = clearance;
        if (probePlayer.y > maxY) maxY = probePlayer.y;

        if (crashed) {
          collidedAtStep = i + 1;
          collidedAtDistance = Number(probeRun.distance.toFixed(2));
          break;
        }

        if (z < -1) {
          passedAtStep = i + 1;
          break;
        }
      }

      return {
        input: { lane, obstacleType, playerAction, obstacleLead, jumpLead, steps },
        result: {
          collided: collidedAtStep !== null,
          passed: passedAtStep !== null,
          collidedAtStep,
          collidedAtDistance,
          passedAtStep,
          actionAppliedAtStep,
          maxPlayerY: Number(maxY.toFixed(3)),
          minObstacleDistance: Number.isFinite(minClearance) ? Number(minClearance.toFixed(3)) : null,
          finalPlayerState: probePlayer.state,
        },
        note: 'Isolated probe used real Run/Player update logic on fresh instances. Live game state was not modified.',
      };
    },
    runTokenScoreProbe({
      steps = 300,
    } = {}) {
      const probeRun = new Run(RUN.rngSeed);
      probeRun.reset(RUN.rngSeed);
      probeRun.nextArrival = Infinity;
      for (let i = 0; i < probeRun.obstacles.length; i += 1) probeRun.obstacles[i].active = false;
      for (let i = 0; i < probeRun.tokens.length; i += 1) probeRun.tokens[i].active = false;

      const probePlayer = new Player();
      probePlayer.reset();
      probePlayer.lane = PLAYER.startLane;
      probePlayer.x = TRACK.laneX[probePlayer.lane];

      // Force one token into the player's lane so collection is exercised.
      const tokenSlot = probeRun.tokens.find((slot) => !slot.active);
      tokenSlot.active = true;
      tokenSlot.lane = probePlayer.lane;
      tokenSlot.y = 1;
      tokenSlot.at = probeRun.distance + PLAYER.z + 0.05;
      tokenSlot.phase = 0;

      let crashed = false;
      const dt = 1 / 60;
      for (let i = 0; i < steps; i += 1) {
        probePlayer.update(dt);
        if (probeRun.update(dt, probePlayer)) {
          crashed = true;
          break;
        }
      }

      const distance = probeRun.distance;
      const tokensCollected = probeRun.tokensCollected;
      const expectedScore = Math.floor(distance) + tokensCollected * RUN.tokenValue;
      return {
        input: { steps },
        result: {
          steps,
          tokensCollected,
          distance: Number(distance.toFixed(2)),
          expectedScore,
          actualScore: probeRun.score,
          scoreMatches: probeRun.score === expectedScore,
          crashed,
          playerState: probePlayer.state,
        },
        note: 'Isolated probe used real Run/Player update logic on fresh instances. Live game state was not modified.',
      };
    },
  },
});

function loadBest() {
  try {
    const value = Number(window.localStorage.getItem(BEST_KEY));
    return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Private mode or blocked storage: keep the best score for this session.
  }
}

/** Mirrors the in-memory best into the title chip and game-over panel. */
function refreshBest() {
  titleBestEl.textContent = bestScore > 0 ? String(bestScore).padStart(4, '0') : '—';
  finalBestEl.textContent = String(bestScore);
}

const query = new URLSearchParams(window.location.search);
const renderer = new Renderer(canvas);
const player = new Player();
const run = new Run();
const audio = new AudioFx();
const fx = new Fx();
const prevPlayer = { x: player.x, y: player.y, runPhase: player.runPhase };
const viewPlayer = {
  x: player.x,
  y: player.y,
  runPhase: player.runPhase,
  state: player.state,
  airborne: player.airborne,
  fastFall: player.fastFall,
};
const titleWorld = { distance: 0, previousDistance: 0 };
let screen = null;
let resizeFrame = 0;
let showHitbox = query.get('hitbox') === '1';
let runCount = 0;
let hudScore = -1;
let hudTokens = -1;
let bestScore = loadBest();
let labOpen = false;

function snapshotPlayer() {
  prevPlayer.x = player.x;
  prevPlayer.y = player.y;
  prevPlayer.runPhase = player.runPhase;
}

function resetPlayer() {
  player.reset();
  snapshotPlayer();
}

/** Interpolates the simulated player for display without allocating. */
function viewAt(alpha) {
  viewPlayer.x = prevPlayer.x + (player.x - prevPlayer.x) * alpha;
  viewPlayer.y = prevPlayer.y + (player.y - prevPlayer.y) * alpha;

  let turn = player.runPhase - prevPlayer.runPhase;
  if (turn < -Math.PI) turn += TAU;
  else if (turn > Math.PI) turn -= TAU;
  const phase = prevPlayer.runPhase + turn * alpha;
  viewPlayer.runPhase = phase < 0 ? phase + TAU : phase >= TAU ? phase - TAU : phase;

  viewPlayer.state = player.state;
  viewPlayer.airborne = player.airborne;
  viewPlayer.fastFall = player.fastFall;
  return viewPlayer;
}

function updateHud() {
  if (run.score !== hudScore) {
    hudScore = run.score;
    scoreEl.textContent = String(hudScore).padStart(4, '0');
  }
  if (run.tokensCollected !== hudTokens) {
    const pickedUp = hudTokens >= 0 && run.tokensCollected > hudTokens;
    hudTokens = run.tokensCollected;
    tokensEl.textContent = String(hudTokens);
    if (pickedUp) {
      tokensEl.classList.remove('is-bumped');
      void tokensEl.offsetWidth;
      tokensEl.classList.add('is-bumped');
    }
  }
}

function finishRun() {
  const score = run.score;
  const newBest = score > bestScore;
  if (newBest) {
    bestScore = score;
    saveBest(bestScore);
  }
  refreshBest();
  finalScoreEl.textContent = String(score);
  finalTokensEl.textContent = String(run.tokensCollected);
  gameoverPanel.classList.toggle('is-new-best', newBest);
  gameoverEyebrow.textContent = newBest ? 'New best · End of the line' : 'End of the line';
  if (newBest) audio.newBest();
  triggerScreenShake();
  setScreen('gameover');
  againBtn.focus({ preventScroll: true });
}

const loop = new FixedStepLoop({
  step: LOOP.step,
  maxFrame: LOOP.maxFrame,
  maxSubSteps: LOOP.maxSubSteps,
  update(step) {
    if (screen === 'title') {
      titleWorld.previousDistance = titleWorld.distance;
      titleWorld.distance += PREVIEW.speed * step;
      return;
    }
    if (screen !== 'running') return;

    snapshotPlayer();
    player.update(step);
    if (player.justLanded) {
      fx.spawnLanding(player.x, PLAYER.z, player.justLandedHard);
      audio.land();
    }

    const crashed = run.update(step, player);
    for (let i = 0; i < run.pickupCount; i += 1) {
      const p = run.pickups[i];
      fx.spawnSparkle(TRACK.laneX[p.lane], p.y, p.z);
    }
    if (run.pickupCount > 0) audio.token();

    if (crashed) {
      fx.spawnCrash(player.x, Math.max(0.45, player.y + 0.7), PLAYER.z);
      fx.shake();
      audio.crash();
    }

    fx.update(step);
    updateHud();
    if (crashed) finishRun();
  },
  render(alpha) {
    if (screen === 'title') {
      const distance =
        titleWorld.previousDistance + (titleWorld.distance - titleWorld.previousDistance) * alpha;
      renderer.render(distance, null, false, null, null, PREVIEW.speed);
      return;
    }
    const distance = run.previousDistance + (run.distance - run.previousDistance) * alpha;
    renderer.render(distance, viewAt(alpha), showHitbox, run, fx, run.speed);
  },
});

function renderAtRest() {
  if (screen === 'title') renderer.render(titleWorld.distance, null, false, null, fx, PREVIEW.speed);
  else renderer.render(run.distance, viewAt(1), showHitbox, run, fx, 0);
}

function triggerScreenShake() {
  stage.classList.remove('is-shaking');
  // Restart the CSS animation.
  void stage.offsetWidth;
  stage.classList.add('is-shaking');
}

function syncLoop() {
  const canAdvance = screen === 'title' || screen === 'running';
  loop.setPaused(!canAdvance || document.hidden);
}

function setScreen(next) {
  if (screen === next) return;
  screen = next;
  stage.dataset.screen = next;

  const overlay = next === 'paused' ? 'pause' : next;
  for (const name of Object.keys(screens)) {
    screens[name].hidden = name !== overlay;
  }
  debugBadge.hidden = next !== 'running';
  pauseBtn.disabled = next !== 'running';
  if (next !== 'running') input.cancel();

  syncLoop();
}

function openLab() {
  if (labOpen) return;
  if (screen === 'running') pauseRun();
  labOpen = true;
  for (const name of Object.keys(screens)) {
    screens[name].hidden = name !== 'lab';
  }
  debugBadge.hidden = true;
  pauseBtn.disabled = true;
  input.cancel();
  loop.setPaused(true);
  labCloseBtn.focus({ preventScroll: true });
}

function closeLab() {
  if (!labOpen) return;
  labOpen = false;
  agentLab.stopAuto();
  const overlay = screen === 'paused' ? 'pause' : screen;
  for (const name of Object.keys(screens)) {
    screens[name].hidden = name !== overlay;
  }
  debugBadge.hidden = screen !== 'running';
  pauseBtn.disabled = screen !== 'running';
  syncLoop();

  if (screen === 'paused') {
    resumeBtn.focus({ preventScroll: true });
  } else if (screen === 'gameover') {
    againBtn.focus({ preventScroll: true });
  } else {
    labBtn.focus({ preventScroll: true });
  }
}

function measureStage() {
  const rect = stage.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width));
  const height = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.resize(width, height, dpr);
  renderAtRest();
}

function requestMeasure() {
  if (resizeFrame) return;
  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = 0;
    measureStage();
  });
}

const input = new InputController({
  element: canvas,
  isEnabled: () => screen === 'running' && !document.hidden,
  onAction(action) {
    if (screen !== 'running') return;
    audio.unlock();
    const event = player.handleAction(action);
    if (event === 'lane') audio.lane();
    else if (event === 'jump') {
      audio.jump();
      fx.spawnDust(player.x, PLAYER.z, 5, 0.55);
    } else if (event === 'slide') audio.slide();
  },
});

window.addEventListener('pointerdown', () => audio.unlock(), { passive: true });
window.addEventListener('keydown', () => audio.unlock());

function startRun() {
  stage.classList.remove('is-shaking');
  fx.reset();
  audio.unlock();
  runCount += 1;
  run.reset((RUN.rngSeed ^ Math.imul(runCount, 0x9e3779b9)) >>> 0);
  resetPlayer();
  hudScore = -1;
  hudTokens = -1;
  tokensEl.classList.remove('is-bumped');
  updateHud();
  setScreen('running');
  pauseBtn.focus({ preventScroll: true });
}

function goToTitle() {
  stage.classList.remove('is-shaking');
  fx.reset();
  resetPlayer();
  titleWorld.distance = 0;
  titleWorld.previousDistance = 0;
  setScreen('title');
  previewBtn.focus({ preventScroll: true });
}

function pauseRun() {
  if (screen !== 'running') return;
  setScreen('paused');
  resumeBtn.focus({ preventScroll: true });
}

previewBtn.addEventListener('click', startRun);
pauseBtn.addEventListener('click', pauseRun);
labBtn.addEventListener('click', openLab);
labCloseBtn.addEventListener('click', closeLab);

resumeBtn.addEventListener('click', () => {
  if (screen !== 'paused') return;
  setScreen('running');
  pauseBtn.focus({ preventScroll: true });
});

pauseHomeBtn.addEventListener('click', goToTitle);
againBtn.addEventListener('click', startRun);
homeBtn.addEventListener('click', goToTitle);

document.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape') {
    if (labOpen) {
      closeLab();
    } else if (screen === 'running') {
      pauseRun();
    } else if (screen === 'paused') {
      setScreen('running');
      pauseBtn.focus({ preventScroll: true });
    }
  } else if (event.code === 'KeyH' && screen === 'running') {
    showHitbox = !showHitbox;
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) pauseRun();
  syncLoop();
});

window.addEventListener('blur', pauseRun);

new ResizeObserver(requestMeasure).observe(stage);
window.addEventListener('resize', requestMeasure, { passive: true });

refreshBest();
resetPlayer();
measureStage();

const requested = query.get('screen');
setScreen(requested === 'paused' || requested === 'gameover' || requested === 'running' ? requested : 'title');
loop.start();
