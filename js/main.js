import { LOOP, PLAYER, PREVIEW, RUN, TRACK } from './config.js';
import { AudioFx } from './audio.js';
import { Fx } from './fx.js';
import { InputController } from './input.js';
import { FixedStepLoop } from './loop.js';
import { Player } from './player.js';
import { Renderer } from './renderer.js';
import { Run } from './run.js';

const TAU = Math.PI * 2;
const BEST_KEY = 'metroDash.best';

const stage = document.getElementById('stage');
const canvas = document.getElementById('game');
const screens = {
  title: document.getElementById('title-screen'),
  pause: document.getElementById('pause-screen'),
  gameover: document.getElementById('gameover-screen'),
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
    if (screen === 'running') {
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
