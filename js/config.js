export const LOOP = Object.freeze({
  step: 1 / 60,
  maxFrame: 0.1,
  maxSubSteps: 6,
});

export const PREVIEW = Object.freeze({
  speed: 13.5,
  rngSeed: 0x4d455452,
});

export const CAMERA = Object.freeze({
  focalWidthFactor: 1.04,
  nearZ: 4.6,
  nearScreenY: 0.9,
  horizonY: 0.333,
});

export const TRACK = Object.freeze({
  laneX: Object.freeze([-1.16, 0, 1.16]),
  deckHalf: 2.08,
  edgeStripInner: 1.83,
  edgeStripOuter: 1.95,
  curbOuter: 2.08,
  geometryNearZ: 1.5,
  farZ: 150,
  sleeperSpacing: 0.82,
  sleeperHalfLength: 0.47,
  sleeperDepth: 0.16,
  sleeperMaxZ: 66,
  railGauge: 0.62,
  railTopY: 0.095,
  railBaseWidth: 0.09,
  railTopWidth: 0.038,
  railNearZ: 2.1,
  curbY: 0.055,
});

export const RAILING = Object.freeze({
  inset: 0.1,
  height: 0.84,
  postSpacing: 4.2,
  postWidth: 0.075,
  postNearZ: 2.6,
  postMaxZ: 72,
  beamWidth: 0.055,
});

export const MASTS = Object.freeze({
  inset: 0.07,
  height: 2.45,
  spacing: 11.5,
  nearZ: 2.4,
  maxZ: 108,
  poleWidth: 0.052,
  armLength: 0.44,
  armThickness: 0.042,
  lampRadius: 0.088,
});

export const PLAYER = Object.freeze({
  z: 4.6,
  startLane: 1,
  laneChangeTime: 0.12,
  jumpVelocity: 7.8,
  gravity: 22.5,
  fastFallGravityScale: 3.2,
  jumpBufferTime: 0.14,
  slideTime: 0.62,
  standWidth: 0.46,
  standHeight: 1.56,
  airHeight: 1.54,
  slideWidth: 0.72,
  slideHeight: 0.8,
  runCycleSpeed: 13.5,
});

export const RUN = Object.freeze({
  speedStart: 13.5,
  speedMax: 24,
  speedAccel: 0.14, // reaches speedMax at 75s
  tokenValue: 1,
  spawnLead: 4.6, // seconds of look-ahead the spawner keeps filled
  firstPatternAt: 1.62, // play time when the first intro tokens arrive
  // Difficulty ramp, in seconds of play time when a pattern reaches the player.
  easyOnlyUntil: 22, // intro + easy patterns only
  mediumRampEnd: 34, // easy fades out, medium fades in over [easyOnlyUntil, mediumRampEnd]
  hardRampStart: 44, // medium starts fading to hard here
  hardRampEnd: 66, // hard reaches hardShare here
  hardShare: 0.8, // hard share once the ramp is done (medium keeps 1 - hardShare)
  obstaclePool: 64,
  tokenPool: 192,
  rngSeed: 0x4d455452,
});

export const OBSTACLE = Object.freeze({
  low: Object.freeze({ halfWidth: 0.46, halfDepth: 0.32, bottom: 0, top: 0.92 }),
  banner: Object.freeze({ halfWidth: 0.5, halfDepth: 0.3, bottom: 0.98, top: 2.12 }),
  block: Object.freeze({ halfWidth: 0.46, halfDepth: 0.36, bottom: 0, top: 2.35 }),
  nearCull: 2.15,
  drawFar: 86,
  fadeSpan: 20,
});

export const TOKEN = Object.freeze({
  halfWidth: 0.24,
  halfHeight: 0.24,
  halfDepth: 0.26,
  nearCull: 2.2,
  drawFar: 88,
  fadeSpan: 22,
});

export const COLLISION = Object.freeze({
  playerHalfDepth: 0.3,
});

export const FX = Object.freeze({
  maxParticles: 180,
  shakeCrash: 0.22,
  shakeCrashDecay: 7,
  shakeLand: 0.05,
  shakeLandDecay: 9,
  dustCount: 8,
  dustSlideCount: 10,
  sparkleCount: 9,
  crashCount: 18,
  speedLineCount: 8,
});

export const COLORS = Object.freeze({
  skyTop: '#060a24',
  skyMid: '#272769',
  skyLow: '#e9796f',
  skyHorizon: '#ffc57a',
  sunHigh: '#fff0bd',
  sunLow: '#ff9f5a',
  star: 'rgba(255, 244, 220, 0.85)',
  hazeTop: '#ef8e79',
  hazeMid: '#8d5e86',
  hazeDeep: '#342c65',
  hazeBottom: '#090c22',
  skylineFar: '#5b4783',
  skylineFarWindow: 'rgba(255, 220, 160, 0.38)',
  skylineNear: '#1a1b45',
  skylineNearWindow: 'rgba(255, 208, 122, 0.68)',
  skylineRim: 'rgba(255, 198, 142, 0.42)',
  skylineMetro: '#7866a4',
  skylineTrain: '#9279bc',
  skylineTrainWindow: 'rgba(255, 231, 178, 0.92)',
  deck: '#2e315a',
  deckAltLight: 'rgba(255, 255, 255, 0.035)',
  deckAltDark: 'rgba(4, 7, 22, 0.12)',
  curb: '#a09cc2',
  edgeYellow: '#f2b62f',
  sleeper: '#161935',
  sleeperTop: '#262b58',
  railBase: '#4c547e',
  railTop: '#e2e6f3',
  railShadow: 'rgba(4, 7, 20, 0.5)',
  railingPost: 'rgba(198, 196, 226, 0.82)',
  railingBeam: 'rgba(221, 218, 242, 0.75)',
  mast: 'rgba(205, 203, 232, 0.9)',
  mastGlow: 'rgba(255, 190, 92, 0.2)',
  mastLight: '#ffe7a8',
  mastBeam: 'rgba(214, 212, 238, 0.62)',
  wire: 'rgba(232, 230, 250, 0.44)',
  wireFade: 'rgba(232, 230, 250, 0)',
  fog: 'rgba(240, 146, 124, 0.34)',
  hitbox: 'rgba(125, 245, 233, 0.95)',
  runnerShadow: 'rgba(3, 5, 18, 0.42)',
  runnerJacket: '#ffc52e',
  runnerJacketShade: '#d48a12',
  runnerPants: '#1c2248',
  runnerPantsShade: '#121632',
  runnerShoe: '#fff0d2',
  runnerShoeSole: '#df644f',
  runnerSkin: '#c9855b',
  runnerSkinShade: '#a76845',
  runnerHair: '#171530',
  runnerBackpack: '#28b8aa',
  runnerBackpackShade: '#168c85',
  runnerBackpackLight: 'rgba(255, 255, 255, 0.24)',
  runnerScarf: '#f2685a',
  runnerScarfShade: '#c9483e',
  runnerBand: 'rgba(255, 244, 220, 0.86)',
  runnerHeadphones: '#1a2048',
  runnerHeadphonesTrim: '#2bb3a6',
  runnerStrap: '#11756f',
  runnerPocketMark: '#ffe07a',
  obstacleShadow: 'rgba(3, 5, 18, 0.55)',
  lowFront: '#ef8a2d',
  lowTop: '#ffcb5e',
  lowSide: '#bf5f1b',
  lowStripe: '#1b2047',
  lowLip: '#ffe2a6',
  lowBase: '#1b2048',
  lowReflector: '#fff4dc',
  bannerPost: '#cbc7e8',
  bannerPostShade: '#8f8cba',
  bannerFront: '#1d8b94',
  bannerTop: '#4cc3c0',
  bannerSide: '#13616c',
  bannerBand: '#ffe7b0',
  bannerSign: '#fff1cf',
  bannerSignInk: '#0f5d6a',
  bannerLip: '#ffd23f',
  blockFront: '#2d326b',
  blockTop: '#5b62a8',
  blockSide: '#1b1f4c',
  blockBand: '#ffd23f',
  blockStripe: '#191c3f',
  blockCap: '#f2685a',
  blockGlyph: '#fff4dc',
  blockHighlight: '#3c4390',
  blockPlinth: '#14183c',
  blockTrim: '#ffe7b0',
  tokenGlow: 'rgba(255, 201, 46, 0.16)',
  tokenGold: '#ffd23f',
  tokenGoldDark: '#d98a10',
  tokenGoldLight: '#fff0b0',
  tokenCore: '#a85f08',
  tokenRing: 'rgba(255, 243, 192, 0.8)',
  speedLine: 'rgba(255, 244, 220, 1)',
});
