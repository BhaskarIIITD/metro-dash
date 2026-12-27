import { LOOP, PREVIEW } from './config.js';
import { InputController } from './input.js';
import { FixedStepLoop } from './loop.js';
import { Player } from './player.js';
import { Renderer } from './renderer.js';

const TAU = Math.PI * 2;

const stage = document.getElementById('stage');
const canvas = document.getElementById('game');
const screens = {
  title: document.getElementById('title-screen'),
  pause: document.getElementById('pause-screen'),
  gameover: document.getElementById('gameover-screen'),
};
const debugBadge = document.getElementById('debug-badge');
const previewBtn = document.getElementById('preview-btn');
const pauseBtn = document.getElementById('pause-btn');
const resumeBtn = document.getElementById('resume-btn');
const pauseHomeBtn = document.getElementById('pause-home-btn');
const againBtn = document.getElementById('again-btn');
const homeBtn = document.getElementById('home-btn');

const query = new URLSearchParams(window.location.search);
const renderer = new Renderer(canvas);
const player = new Player();
const prevPlayer = { x: player.x, y: player.y, runPhase: player.runPhase };
const viewPlayer = {
  x: player.x,
  y: player.y,
  runPhase: player.runPhase,
  state: player.state,
  airborne: player.airborne,
  fastFall: player.fastFall,
};
const sim = { distance: 0, previousDistance: 0 };
let screen = null;
let resizeFrame = 0;
let showHitbox = query.get('hitbox') === '1';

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

const loop = new FixedStepLoop({
  step: LOOP.step,
  maxFrame: LOOP.maxFrame,
  maxSubSteps: LOOP.maxSubSteps,
  update(step) {
    sim.previousDistance = sim.distance;
    sim.distance += PREVIEW.speed * step;

    if (screen === 'running') {
      snapshotPlayer();
      player.update(step);
    }
  },
  render(alpha) {
    const distance = sim.previousDistance + (sim.distance - sim.previousDistance) * alpha;
    if (screen === 'title') renderer.render(distance);
    else renderer.render(distance, viewAt(alpha), showHitbox);
  },
});

function renderAtRest() {
  if (screen === 'title') renderer.render(sim.distance);
  else renderer.render(sim.distance, viewAt(1), showHitbox);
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
    player.handleAction(action);
  },
});

previewBtn.addEventListener('click', () => {
  resetPlayer();
  setScreen('running');
  pauseBtn.focus({ preventScroll: true });
});

pauseBtn.addEventListener('click', () => {
  if (screen !== 'running') return;
  setScreen('paused');
  resumeBtn.focus({ preventScroll: true });
});

resumeBtn.addEventListener('click', () => {
  if (screen !== 'paused') return;
  setScreen('running');
  pauseBtn.focus({ preventScroll: true });
});

pauseHomeBtn.addEventListener('click', () => {
  resetPlayer();
  setScreen('title');
  previewBtn.focus({ preventScroll: true });
});

// These two buttons are preview-only until run results exist in Step 7.
againBtn.addEventListener('click', () => {
  resetPlayer();
  setScreen('running');
  pauseBtn.focus({ preventScroll: true });
});

homeBtn.addEventListener('click', () => {
  resetPlayer();
  setScreen('title');
  previewBtn.focus({ preventScroll: true });
});

document.addEventListener('keydown', (event) => {
  if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape') {
    if (screen === 'running') {
      setScreen('paused');
      resumeBtn.focus({ preventScroll: true });
    } else if (screen === 'paused') {
      setScreen('running');
      pauseBtn.focus({ preventScroll: true });
    }
  } else if (event.code === 'KeyH' && screen === 'running') {
    showHitbox = !showHitbox;
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (screen === 'running') setScreen('paused');
  }
  syncLoop();
});

window.addEventListener('blur', () => {
  if (screen === 'running') setScreen('paused');
});

new ResizeObserver(requestMeasure).observe(stage);
window.addEventListener('resize', requestMeasure, { passive: true });

resetPlayer();
measureStage();

const requested = query.get('screen');
setScreen(requested === 'paused' || requested === 'gameover' || requested === 'running' ? requested : 'title');
loop.start();
