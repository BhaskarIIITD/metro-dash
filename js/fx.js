import { FX } from './config.js';

const TAU = Math.PI * 2;
const DUST_COLOR = 'rgba(255, 224, 190, 1)';
const DUST_COLOR_2 = 'rgba(255, 184, 120, 1)';
const SPARK_COLOR = 'rgba(255, 242, 170, 1)';
const SPARK_COLOR_2 = 'rgba(255, 214, 90, 1)';
const CRASH_COLOR = 'rgba(255, 120, 90, 1)';
const CRASH_COLOR_2 = 'rgba(255, 245, 220, 1)';

function makeParticle() {
  return {
    active: false,
    kind: 'dust',
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    size: 0.05,
    rot: 0,
    vr: 0,
    color: DUST_COLOR,
    alpha: 1,
  };
}

/**
 * Pooled visual effects: particles + screen shake.
 * All arrays are preallocated; update/spawn never create objects.
 */
export class Fx {
  constructor() {
    this.particles = new Array(FX.maxParticles);
    for (let i = 0; i < FX.maxParticles; i += 1) this.particles[i] = makeParticle();
    this.shakeTime = 0;
    this.shakeDuration = 0;
    this.shakeStrength = 0;
    this.shakeDecay = FX.shakeCrashDecay;
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakePhase = 0;
  }

  reset() {
    for (let i = 0; i < this.particles.length; i += 1) this.particles[i].active = false;
    this.shakeTime = 0;
    this.shakeDuration = 0;
    this.shakeStrength = 0;
    this.shakeDecay = FX.shakeCrashDecay;
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakePhase = 0;
  }

  spawnParticle(kind, x, y, z, vx, vy, vz, life, size, rot, vr, color, alpha) {
    const list = this.particles;
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      if (p.active) continue;
      p.active = true;
      p.kind = kind;
      p.x = x;
      p.y = y;
      p.z = z;
      p.vx = vx;
      p.vy = vy;
      p.vz = vz;
      p.life = life;
      p.maxLife = life;
      p.size = size;
      p.rot = rot;
      p.vr = vr;
      p.color = color;
      p.alpha = alpha;
      return p;
    }
    return null;
  }

  spawnDust(x, z, count = FX.dustCount, spread = 1) {
    for (let i = 0; i < count; i += 1) {
      const t = count > 1 ? i / (count - 1) : 0.5;
      const angle = -Math.PI * (0.15 + 0.7 * t);
      const speed = (0.7 + (i % 3) * 0.18) * spread;
      const vx = Math.cos(angle) * speed * (0.7 + (i % 2) * 0.5) * (i % 2 === 0 ? -1 : 1);
      const vy = (0.55 + (i % 4) * 0.12) * spread;
      const vz = -0.15 + (i % 3) * 0.1;
      const size = 0.045 + (i % 4) * 0.012;
      const life = 0.28 + (i % 5) * 0.035;
      this.spawnParticle(
        'dust',
        x + (i % 2 === 0 ? -1 : 1) * (0.04 + (i % 3) * 0.03),
        0.02 + (i % 3) * 0.015,
        z + ((i % 3) - 1) * 0.05,
        vx,
        vy,
        vz,
        life,
        size,
        t * TAU,
        (i % 2 === 0 ? 1 : -1) * (2 + (i % 3)),
        i % 2 === 0 ? DUST_COLOR : DUST_COLOR_2,
        0.55,
      );
    }
  }

  spawnLanding(x, z, hard = false) {
    this.spawnDust(x, z, hard ? FX.dustSlideCount : FX.dustCount, hard ? 1.1 : 0.85);
  }

  spawnSparkle(x, y, z) {
    for (let i = 0; i < FX.sparkleCount; i += 1) {
      const a = (i / FX.sparkleCount) * TAU;
      const speed = 0.35 + (i % 3) * 0.12;
      const vx = Math.cos(a) * speed * 0.7;
      const vy = 0.45 + Math.sin(a) * 0.25 + (i % 2) * 0.12;
      const vz = Math.sin(a * 1.3) * 0.22;
      const size = 0.03 + (i % 3) * 0.008;
      const life = 0.34 + (i % 4) * 0.04;
      this.spawnParticle(
        'sparkle',
        x + Math.cos(a) * 0.05,
        y + (i % 3) * 0.03,
        z + Math.sin(a) * 0.04,
        vx,
        vy,
        vz,
        life,
        size,
        a,
        (i % 2 === 0 ? 1 : -1) * 4,
        i % 2 === 0 ? SPARK_COLOR : SPARK_COLOR_2,
        0.95,
      );
    }
  }

  spawnCrash(x, y, z) {
    for (let i = 0; i < FX.crashCount; i += 1) {
      const a = (i / FX.crashCount) * TAU;
      const speed = 0.8 + (i % 5) * 0.2;
      const vx = Math.cos(a) * speed;
      const vy = 0.3 + Math.abs(Math.sin(a)) * 0.9 + (i % 3) * 0.15;
      const vz = Math.sin(a) * 0.45;
      const size = 0.04 + (i % 4) * 0.012;
      const life = 0.22 + (i % 5) * 0.03;
      this.spawnParticle(
        'crash',
        x + Math.cos(a) * 0.06,
        Math.max(0.15, y + Math.sin(a) * 0.12),
        z + (i % 3 - 1) * 0.05,
        vx,
        vy,
        vz,
        life,
        size,
        a,
        (i % 2 === 0 ? 1 : -1) * (5 + (i % 3)),
        i % 3 === 0 ? CRASH_COLOR_2 : CRASH_COLOR,
        0.95,
      );
    }
  }

  shake(strength = FX.shakeCrash, duration = 0.22, decay = FX.shakeCrashDecay) {
    // Keep the stronger shake if one is already active.
    if (this.shakeTime > 0 && this.shakeStrength > strength) return;
    this.shakeStrength = strength;
    this.shakeTime = duration;
    this.shakeDuration = duration;
    this.shakeDecay = decay;
  }

  hasActiveParticles() {
    const list = this.particles;
    for (let i = 0; i < list.length; i += 1) {
      if (list[i].active) return true;
    }
    return false;
  }

  update(dt) {
    // Particles.
    const list = this.particles;
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.kind === 'dust') {
        p.vy -= 1.4 * dt;
        if (p.y < 0.01) {
          p.y = 0.01;
          p.vy *= -0.15;
          p.vx *= 0.82;
        }
        p.vx *= 0.96;
      } else if (p.kind === 'sparkle') {
        p.vy -= 0.8 * dt;
        p.vx *= 0.97;
        p.vz *= 0.97;
      } else {
        p.vy -= 3.2 * dt;
        if (p.y < 0.03) {
          p.y = 0.03;
          p.vy *= -0.25;
          p.vx *= 0.8;
        }
        p.vx *= 0.98;
      }
      p.rot += p.vr * dt;
    }

    // Screen shake (deterministic, decaying).
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      const t = this.shakeDuration > 0 ? this.shakeTime / this.shakeDuration : 0;
      const amp = this.shakeStrength * t * t;
      this.shakePhase += dt * 42;
      this.shakeX = Math.sin(this.shakePhase * 1.7) * amp;
      this.shakeY = Math.cos(this.shakePhase * 2.3) * amp * 0.7;
    } else {
      this.shakeX = 0;
      this.shakeY = 0;
    }
  }
}
