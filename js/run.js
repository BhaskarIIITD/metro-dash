import { COLLISION, OBSTACLE, PLAYER, POWERUP, RUN, TOKEN, TRACK } from './config.js';
import { mulberry32 } from './rng.js';

// ---------------------------------------------------------------------------
// Hand-written patterns.
//
// Fairness rules every pattern follows (enforced by the unit tests):
//  - One lane is completely free for the whole pattern.
//  - Each other lane is either blocked outright by a full-height blocker, or
//    holds only jump/slide obstacles at least 0.9s apart in that lane, so
//    staying put never asks for two actions in quick succession.
//  - No obstacle follows a blocker in the same lane.
//  - The first obstacle comes at least 0.24s after the pattern start and the
//    gap after a pattern is at least 0.72s, so consecutive patterns are always
//    more than a second apart: enough to cross two lanes and react.
//  - Tokens never lead into a blocker, sit in a jump arc only over a low
//    barrier and under a banner only at slide height.
// ---------------------------------------------------------------------------

function line(lane, start, count, step, y = 1.0) {
  const out = [];
  for (let i = 0; i < count; i += 1) out.push({ t: start + i * step, lane, y });
  return out;
}

function arc(lane, centerT, heights, step = 0.13) {
  const mid = (heights.length - 1) / 2;
  return heights.map((y, i) => ({ t: centerT + (i - mid) * step, lane, y }));
}

function under(lane, centerT, y = 0.62) {
  return [centerT - 0.12, centerT, centerT + 0.12].map((t) => ({ t, lane, y }));
}

function obs(t, lane, type) {
  return { t, lane, type };
}

function pattern(id, tier, gap, obstacles, tokens, mirror = false) {
  let span = 0;
  for (const o of obstacles) span = Math.max(span, o.t);
  for (const t of tokens) span = Math.max(span, t.t);
  return Object.freeze({
    id,
    tier,
    gap,
    mirror,
    span,
    obs: Object.freeze(obstacles.map((o) => Object.freeze(o))),
    toks: Object.freeze(tokens.map((t) => Object.freeze(t))),
  });
}

const ARC = [1.0, 1.4, 1.72, 1.4, 1.0];

// First ten seconds: a token trail, then one centred obstacle at a time.
// firstPatternAt + these gaps place the low barrier at 4.02s, the banner at
// 5.91s and the blocker at 7.67s; the first pool pattern then arrives at
// 9.81s, so no pool obstacle can reach the player before the 10-second mark.
const INTRO = Object.freeze([
  pattern('intro-tokens', 0, 1.2, [], line(1, 0, 5, 0.2)),
  pattern('intro-low', 0, 1.27, [obs(0.4, 1, 'low')], [
    ...arc(1, 0.4, ARC),
    ...line(0, 0.05, 4, 0.15),
  ]),
  pattern('intro-banner', 0, 1.26, [obs(0.36, 1, 'banner')], [
    ...under(1, 0.36),
    ...line(2, 0.05, 4, 0.15),
  ]),
  pattern('intro-block', 0, 1.85, [obs(0.36, 1, 'block')], line(0, 0.05, 5, 0.15)),
]);

// Easy: one obstacle (or none), one comfortable action.
const EASY = Object.freeze([
  pattern('low-arc-center', 1, 1.3, [obs(0.36, 1, 'low')], [
    ...arc(1, 0.36, ARC),
    ...line(0, 0.05, 4, 0.15),
  ]),
  pattern('low-arc-side', 1, 1.3, [obs(0.36, 0, 'low')], [
    ...arc(0, 0.36, ARC),
    ...line(2, 0.05, 4, 0.15),
  ], true),
  pattern('banner-slide-center', 1, 1.3, [obs(0.34, 1, 'banner')], [
    ...under(1, 0.34),
    ...line(2, 0.05, 4, 0.15),
  ]),
  pattern('banner-slide-side', 1, 1.3, [obs(0.34, 0, 'banner')], [
    ...under(0, 0.34),
    ...line(2, 0.05, 4, 0.15),
  ], true),
  pattern('block-center', 1, 1.25, [obs(0.34, 1, 'block')], line(0, 0.05, 5, 0.15), true),
  pattern('block-side', 1, 1.25, [obs(0.34, 0, 'block')], line(2, 0.05, 5, 0.15), true),
  pattern('token-sides', 1, 1.0, [], [
    ...line(0, 0, 5, 0.17),
    ...line(2, 0, 5, 0.17),
  ]),
  pattern('token-slalom', 1, 1.1, [], [
    ...line(0, 0, 4, 0.16),
    ...line(1, 0.32, 4, 0.16),
    ...line(2, 0.64, 4, 0.16),
  ]),
]);

// Medium: two obstacles, either in different lanes or the same action in two
// lanes at once. Still one free lane for the whole pattern.
const MEDIUM = Object.freeze([
  pattern('block-then-low', 2, 0.9, [obs(0.28, 0, 'block'), obs(0.7, 1, 'low')], [
    ...line(2, 0.05, 5, 0.16),
    ...arc(1, 0.7, ARC),
  ], true),
  pattern('banner-then-block', 2, 0.9, [obs(0.28, 0, 'banner'), obs(0.68, 1, 'block')], [
    ...under(0, 0.28),
    ...line(2, 0.05, 5, 0.15),
  ], true),
  pattern('double-low', 2, 0.95, [obs(0.34, 0, 'low'), obs(0.52, 1, 'low')], [
    ...arc(0, 0.34, ARC),
    ...arc(1, 0.52, ARC),
    ...line(2, 0.05, 5, 0.15),
  ], true),
  pattern('double-banner', 2, 1.0, [obs(0.32, 0, 'banner'), obs(0.32, 1, 'banner')], [
    ...under(0, 0.32),
    ...under(1, 0.32),
    ...line(2, 0.05, 5, 0.15),
  ], true),
  pattern('double-block-stagger', 2, 0.85, [obs(0.28, 0, 'block'), obs(0.72, 2, 'block')], line(1, 0.05, 6, 0.15)),
  pattern('low-then-banner', 2, 0.9, [obs(0.28, 0, 'low'), obs(0.66, 1, 'banner')], [
    ...arc(0, 0.28, ARC),
    ...under(1, 0.66),
    ...line(2, 0.05, 5, 0.15),
  ], true),
]);

// Hard: 3-4 obstacles across two lanes at once. One lane stays free; the
// other two ask for a jump and/or a slide at least 0.9s apart, or are dead.
const HARD = Object.freeze([
  // Left lane blocked; right lane jumps a low barrier, then slides a banner.
  pattern('weave-jump-slide', 3, 0.78, [
    obs(0.24, 0, 'block'),
    obs(0.56, 1, 'low'),
    obs(1.5, 1, 'banner'),
  ], [
    ...line(2, 0.05, 8, 0.15),
    ...arc(1, 0.56, ARC),
    ...under(1, 1.5),
  ], true),
  // Left lane slides a banner; right lane jumps a low barrier, then the lane
  // is closed by a blocker 0.98s later so there is time to step out.
  pattern('weave-low-block', 3, 0.78, [
    obs(0.24, 0, 'banner'),
    obs(0.56, 1, 'low'),
    obs(1.54, 1, 'block'),
  ], [
    ...under(0, 0.24),
    ...line(2, 0.05, 8, 0.15),
    ...arc(1, 0.56, ARC),
  ], true),
  // Left lane blocked; right lane slides a banner, then jumps a low barrier
  // 0.98s later.
  pattern('weave-slide-jump', 3, 0.8, [
    obs(0.24, 0, 'block'),
    obs(0.3, 2, 'banner'),
    obs(1.28, 2, 'low'),
  ], [
    ...line(1, 0.05, 8, 0.15),
    ...under(2, 0.3),
    ...arc(2, 1.28, ARC),
  ], true),
  // Both side lanes jump, then both slide 1.02s later; the centre stays free.
  pattern('double-gate', 3, 0.8, [
    obs(0.28, 0, 'low'),
    obs(0.28, 1, 'low'),
    obs(1.3, 0, 'banner'),
    obs(1.3, 1, 'banner'),
  ], [
    ...arc(0, 0.28, ARC),
    ...arc(1, 0.28, ARC),
    ...under(0, 1.3),
    ...under(1, 1.3),
    ...line(2, 0.05, 8, 0.15),
  ], true),
  // Left lane jumps then slides; right lane slides then jumps 1.02s later.
  pattern('cross-gates', 3, 0.8, [
    obs(0.28, 0, 'low'),
    obs(0.28, 1, 'banner'),
    obs(1.3, 0, 'banner'),
    obs(1.3, 1, 'low'),
  ], [
    ...arc(0, 0.28, ARC),
    ...under(1, 0.28),
    ...under(0, 1.3),
    ...arc(1, 1.3, ARC),
    ...line(2, 0.05, 8, 0.15),
  ], true),
  // Staggered lows on the side lanes; the right lane follows with a banner
  // 0.94s after its low. Centre lane stays free.
  pattern('stagger-sides', 3, 0.78, [
    obs(0.26, 0, 'low'),
    obs(0.58, 2, 'low'),
    obs(1.52, 2, 'banner'),
  ], [
    ...arc(0, 0.26, ARC),
    ...arc(2, 0.58, ARC),
    ...under(2, 1.52),
    ...line(1, 0.05, 8, 0.15),
  ], true),
]);

export const PATTERNS = Object.freeze({
  intro: INTRO,
  easy: EASY,
  medium: MEDIUM,
  hard: HARD,
});

// ---------------------------------------------------------------------------
// Speed and distance curve shared by the simulation and the spawner.
// ---------------------------------------------------------------------------

function capFor(cfg) {
  const capTime = (cfg.speedMax - cfg.speedStart) / cfg.speedAccel;
  return {
    capTime,
    capDistance: cfg.speedStart * capTime + 0.5 * cfg.speedAccel * capTime * capTime,
  };
}

const DEFAULT_CAP = capFor(RUN);

export function speedAtTime(time, cfg = RUN) {
  if (time <= 0) return cfg.speedStart;
  return Math.min(cfg.speedMax, cfg.speedStart + cfg.speedAccel * time);
}

export function distanceAtTime(time, cfg = RUN) {
  if (time <= 0) return 0;
  const { capTime, capDistance } = cfg === RUN ? DEFAULT_CAP : capFor(cfg);
  if (time < capTime) {
    return cfg.speedStart * time + 0.5 * cfg.speedAccel * time * time;
  }
  return capDistance + cfg.speedMax * (time - capTime);
}

// ---------------------------------------------------------------------------
// Difficulty ramp: tier shares for a pattern that reaches the player at
// `time` seconds into the run. Tiers cross-fade instead of switching in one
// step, and everything is measured in play time, not spawn time.
// ---------------------------------------------------------------------------

function ramp(from, to, time) {
  const t = Math.min(1, Math.max(0, (time - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** Returns [easy, medium, hard] shares (summing to 1) for a pattern arrival time. */
export function tierWeightsAt(time, cfg = RUN) {
  if (time <= cfg.easyOnlyUntil) return [1, 0, 0];
  if (time < cfg.mediumRampEnd) {
    const medium = ramp(cfg.easyOnlyUntil, cfg.mediumRampEnd, time);
    return [1 - medium, medium, 0];
  }
  if (time <= cfg.hardRampStart) return [0, 1, 0];
  const hard = cfg.hardShare * ramp(cfg.hardRampStart, cfg.hardRampEnd, time);
  return [0, 1 - hard, hard];
}

// ---------------------------------------------------------------------------
// Run simulation: pooled obstacles/tokens, procedural spawner, collisions.
// Patterns are scheduled by the play time at which they reach the player, so
// gaps and tier thresholds mean exactly what they say at every speed.
// ---------------------------------------------------------------------------

export class Run {
  constructor(config = RUN) {
    // Back-compat: older code passed a numeric seed.
    if (typeof config === 'number') {
      this.cfg = { ...RUN, rngSeed: config >>> 0 };
    } else {
      this.cfg = { ...RUN, ...config };
    }
    this.obstacles = new Array(this.cfg.obstaclePool);
    for (let i = 0; i < this.cfg.obstaclePool; i += 1) {
      this.obstacles[i] = { active: false, type: 'low', lane: 0, at: 0 };
    }
    this.tokens = new Array(this.cfg.tokenPool);
    for (let i = 0; i < this.cfg.tokenPool; i += 1) {
      this.tokens[i] = { active: false, lane: 0, y: 1, at: 0, phase: 0 };
    }
    this.powerups = new Array(POWERUP.pool);
    for (let i = 0; i < this.powerups.length; i += 1) {
      this.powerups[i] = { active: false, kind: 'shield', lane: 1, y: 1, at: 0, phase: 0 };
    }
    // Fixed scratch for feedback: token pickups collected during the last update.
    this.pickups = new Array(8);
    for (let i = 0; i < this.pickups.length; i += 1) {
      this.pickups[i] = { lane: 0, y: 0, z: 0 };
    }
    this.pickupCount = 0;
    this.powerupPickup = null;
    this.reset(this.cfg.rngSeed);
  }

  reset(seed = this.cfg.rngSeed, config = null) {
    if (config && typeof config === 'object') this.cfg = { ...RUN, ...config };
    if (typeof seed === 'object' && seed !== null) {
      this.cfg = { ...RUN, ...seed };
      seed = this.cfg.rngSeed;
    }
    for (let i = 0; i < this.obstacles.length; i += 1) this.obstacles[i].active = false;
    for (let i = 0; i < this.tokens.length; i += 1) this.tokens[i].active = false;
    for (let i = 0; i < this.powerups.length; i += 1) this.powerups[i].active = false;

    this.elapsed = 0;
    this.distance = 0;
    this.previousDistance = 0;
    this.speed = this.cfg.speedStart;
    this.score = 0;
    this.scoreBonus = 0;
    this.tokensCollected = 0;
    this.crashed = false;

    this.rng = mulberry32((seed >>> 0));
    this.nextArrival = this.cfg.firstPatternAt;
    this.introIndex = 0;
    this.lastPattern = null;
    this.tokenSerial = 0;
    this.pickupCount = 0;
    this.powerupPickup = null;
    this.nextPowerupAt = this.cfg.powerupsEnabled ? (14 + this.rng() * 6) : Infinity;
    this.shieldCharges = 0;
    this.magnetTime = 0;
    this.multiplierTime = 0;
    this.multiplier = 1;

    this.fillSpawner();
  }

  /** Picks the next pattern for the play time it will reach the player at. */
  nextPattern(arrival) {
    if (this.introIndex < INTRO.length) {
      const pattern = INTRO[this.introIndex];
      this.introIndex += 1;
      return pattern;
    }

    const weights = tierWeightsAt(arrival, this.cfg);
    const roll = this.rng();
    let pool = EASY;
    if (roll >= weights[0]) {
      pool = roll < weights[0] + weights[1] ? MEDIUM : HARD;
    }

    let index = Math.floor(this.rng() * pool.length);
    if (pool.length > 1 && pool[index] === this.lastPattern) {
      index = (index + 1) % pool.length;
    }
    this.lastPattern = pool[index];
    return pool[index];
  }

  fillSpawner() {
    const horizon = this.elapsed + this.cfg.spawnLead;
    while (this.nextArrival < horizon) {
      const pattern = this.nextPattern(this.nextArrival);
      this.spawnPattern(pattern, this.nextArrival);
      this.nextArrival += pattern.span + pattern.gap;
    }
  }

  /** Places a pattern so its item at offset `t` reaches the player at start + t. */
  spawnPattern(pattern, startTime) {
    const mirrored = pattern.mirror && this.rng() < 0.5;
    const flip = (lane) => (mirrored ? 2 - lane : lane);

    for (let i = 0; i < pattern.obs.length; i += 1) {
      const o = pattern.obs[i];
      for (let k = 0; k < this.obstacles.length; k += 1) {
        const slot = this.obstacles[k];
        if (slot.active) continue;
        slot.active = true;
        let type = o.type;
        // Session 2: fair variants (same action category), only when enabled by level config.
        if (this.cfg.enableNewObstacles && this.introIndex >= INTRO.length) {
          const roll = this.rng();
          if (type === 'low' && roll < 0.35) type = 'crate';
          else if (type === 'banner' && roll < 0.35) type = 'beam';
        }
        slot.type = type;
        slot.lane = flip(o.lane);
        slot.at = distanceAtTime(startTime + o.t, this.cfg) + PLAYER.z;
        break;
      }
    }

    for (let i = 0; i < pattern.toks.length; i += 1) {
      const t = pattern.toks[i];
      for (let k = 0; k < this.tokens.length; k += 1) {
        const slot = this.tokens[k];
        if (slot.active) continue;
        slot.active = true;
        slot.lane = flip(t.lane);
        slot.y = t.y;
        slot.at = distanceAtTime(startTime + t.t, this.cfg) + PLAYER.z;
        slot.phase = this.tokenSerial * 1.7;
        this.tokenSerial += 1;
        break;
      }
    }
  }

  spawnPowerup() {
    // Pick a free slot.
    let slot = null;
    for (let i = 0; i < this.powerups.length; i += 1) {
      if (!this.powerups[i].active) { slot = this.powerups[i]; break; }
    }
    if (!slot) return;
    const kinds = ['shield', 'magnet', 'multiplier'];
    const kind = kinds[Math.floor(this.rng() * kinds.length)];
    // Choose lane that is not blocked near the spawn point.
    const at = this.distance + speedAtTime(this.elapsed, this.cfg) * 2.2 + PLAYER.z;
    const lanes = [0,1,2];
    // shuffle lightly
    for (let i = lanes.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = lanes[i]; lanes[i] = lanes[j]; lanes[j] = tmp;
    }
    let lane = lanes[0];
    for (let i = 0; i < lanes.length; i += 1) {
      const l = lanes[i];
      let blocked = false;
      for (let k = 0; k < this.obstacles.length; k += 1) {
        const o = this.obstacles[k];
        if (!o.active || o.lane !== l) continue;
        if (Math.abs(o.at - at) < 4.5) { blocked = true; break; }
      }
      if (!blocked) { lane = l; break; }
    }
    slot.active = true;
    slot.kind = kind;
    slot.lane = lane;
    slot.y = 1.0;
    slot.at = at;
    slot.phase = this.tokenSerial * 0.7;
    this.tokenSerial += 1;
    this.nextPowerupAt = this.elapsed + POWERUP.spawnEveryMin + this.rng() * (POWERUP.spawnEveryMax - POWERUP.spawnEveryMin);
  }

  activatePowerup(kind) {
    const dur = POWERUP.duration[kind] || 6;
    if (kind === 'shield') {
      this.shieldCharges = 1;
    } else if (kind === 'magnet') {
      this.magnetTime = Math.max(this.magnetTime, dur);
    } else if (kind === 'multiplier') {
      this.multiplierTime = Math.max(this.multiplierTime, dur);
      this.multiplier = POWERUP.multiplier;
    }
    this.powerupPickup = { kind };
  }

  update(dt, player) {
    this.previousDistance = this.distance;
    this.elapsed += dt;
    this.speed = speedAtTime(this.elapsed, this.cfg);
    this.distance += this.speed * dt;
    this.pickupCount = 0;
    this.powerupPickup = null;

    if (this.magnetTime > 0) this.magnetTime = Math.max(0, this.magnetTime - dt);
    if (this.multiplierTime > 0) {
      this.multiplierTime = Math.max(0, this.multiplierTime - dt);
      if (this.multiplierTime === 0) this.multiplier = 1;
    }

    this.fillSpawner();
    if (this.cfg.powerupsEnabled && this.elapsed >= this.nextPowerupAt) this.spawnPowerup();

    const sliding = player.state === 'slide';
    const halfWidth = ((sliding ? PLAYER.slideWidth : PLAYER.standWidth) * 0.5);
    const height = sliding
      ? PLAYER.slideHeight
      : player.airborne
        ? PLAYER.airHeight
        : PLAYER.standHeight;
    const bottom = player.y;
    const top = player.y + height;
    const playerZ = PLAYER.z;
    const magnetActive = this.magnetTime > 0;

    // Token pickups (magnet can pull nearby tokens).
    for (let i = 0; i < this.tokens.length; i += 1) {
      const token = this.tokens[i];
      if (!token.active) continue;
      const z = token.at - this.distance;
      if (magnetActive) {
        const dx = Math.abs(player.x - TRACK.laneX[token.lane]);
        const dz = Math.abs(z - playerZ);
        const dy = Math.abs((bottom + top) * 0.5 - token.y);
        if (dx <= POWERUP.magnetRadiusX && dz <= POWERUP.magnetRadiusZ && dy <= POWERUP.magnetY) {
          // Pull toward player lane/height for collection.
          token.lane = player.lane;
          token.y = Math.max(0.8, Math.min(1.8, (bottom + top) * 0.5));
        }
      }
      const z2 = token.at - this.distance;
      if (Math.abs(z2 - playerZ) > COLLISION.playerHalfDepth + TOKEN.halfDepth) continue;
      if (Math.abs(player.x - TRACK.laneX[token.lane]) > halfWidth + TOKEN.halfWidth) continue;
      if (bottom > token.y + TOKEN.halfHeight || top < token.y - TOKEN.halfHeight) continue;
      token.active = false;
      this.tokensCollected += 1;
      if (this.multiplier > 1) this.scoreBonus += (this.multiplier - 1) * this.cfg.tokenValue;
      if (this.pickupCount < this.pickups.length) {
        const p = this.pickups[this.pickupCount];
        p.lane = token.lane;
        p.y = token.y;
        p.z = z2;
        this.pickupCount += 1;
      }
    }

    // Power-up pickups.
    for (let i = 0; i < this.powerups.length; i += 1) {
      const p = this.powerups[i];
      if (!p.active) continue;
      const z = p.at - this.distance;
      if (Math.abs(z - playerZ) > COLLISION.playerHalfDepth + POWERUP.halfDepth) continue;
      if (Math.abs(player.x - TRACK.laneX[p.lane]) > halfWidth + POWERUP.halfWidth) continue;
      if (bottom > p.y + POWERUP.halfHeight || top < p.y - POWERUP.halfHeight) continue;
      p.active = false;
      this.activatePowerup(p.kind);
    }

    // Obstacle collisions.
    let crashed = false;
    for (let i = 0; i < this.obstacles.length; i += 1) {
      const obstacle = this.obstacles[i];
      if (!obstacle.active) continue;
      const type = OBSTACLE[obstacle.type];
      if (!type) continue;
      const z = obstacle.at - this.distance;
      if (Math.abs(z - playerZ) > COLLISION.playerHalfDepth + type.halfDepth) continue;
      if (Math.abs(player.x - TRACK.laneX[obstacle.lane]) > halfWidth + type.halfWidth) continue;
      if (top <= type.bottom || bottom >= type.top) continue;
      if (this.shieldCharges > 0) {
        this.shieldCharges -= 1;
        obstacle.active = false; // consume shield + clear obstacle
        this.powerupPickup = { kind: 'shield-break' };
        continue;
      }
      crashed = true;
      break;
    }

    // Recycle whatever has passed behind the camera.
    for (let i = 0; i < this.obstacles.length; i += 1) {
      const obstacle = this.obstacles[i];
      if (obstacle.active && obstacle.at - this.distance < OBSTACLE.nearCull) {
        obstacle.active = false;
      }
    }
    for (let i = 0; i < this.tokens.length; i += 1) {
      const token = this.tokens[i];
      if (token.active && token.at - this.distance < TOKEN.nearCull) {
        token.active = false;
      }
    }
    for (let i = 0; i < this.powerups.length; i += 1) {
      const p = this.powerups[i];
      if (p.active && p.at - this.distance < POWERUP.nearCull) p.active = false;
    }

    this.score = Math.floor(this.distance) + this.tokensCollected * this.cfg.tokenValue + this.scoreBonus;
    if (crashed) this.crashed = true;
    return crashed;
  }
}
