const NOTES = Object.freeze({
  lane: 420,
  jump: 280,
  slide: 140,
  token: 880,
  crash: 90,
  best: 660,
});

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Procedural Web Audio SFX.
 * - Created lazily and unlocked on the first user gesture.
 * - All calls fail silently when Web Audio is unavailable or blocked.
 * - No music, no external assets.
 */
export class AudioFx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.enabled = true;
  }

  unlock() {
    if (!this.enabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) {
        this.enabled = false;
        return;
      }
      if (!this.ctx) {
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
        this.noiseBuffer = this.makeNoiseBuffer();
      }
      if (this.ctx.state === 'suspended') {
        // resume() is async; ignore result/failure.
        const p = this.ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      }
    } catch {
      this.enabled = false;
    }
  }

  makeNoiseBuffer() {
    try {
      const size = Math.floor(this.ctx.sampleRate * 0.2);
      const buffer = this.ctx.createBuffer(1, size, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      // Deterministic-enough noise is not required; Math.random is fine here (one-time).
      for (let i = 0; i < size; i += 1) data[i] = Math.random() * 2 - 1;
      return buffer;
    } catch {
      return null;
    }
  }

  ready() {
    return this.enabled && this.ctx && this.master && this.ctx.state !== 'closed';
  }

  now() {
    return this.ctx.currentTime;
  }

  tone({
    freq = 440,
    endFreq = freq,
    type = 'sine',
    duration = 0.12,
    gain = 0.08,
    attack = 0.005,
    release = 0.06,
    delay = 0,
    out = null,
  }) {
    if (!this.ready()) return;
    const t0 = this.now() + delay;
    const t1 = t0 + duration;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(40, freq), t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t1);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    osc.connect(g);
    g.connect(out || this.master);
    osc.start(t0);
    osc.stop(t1 + release);
  }

  noise({
    duration = 0.12,
    gain = 0.06,
    attack = 0.004,
    release = 0.05,
    delay = 0,
    highpass = 500,
    lowpass = 6000,
    out = null,
  }) {
    if (!this.ready() || !this.noiseBuffer) return;
    const t0 = this.now() + delay;
    const t1 = t0 + duration;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const g = this.ctx.createGain();
    let node = src;
    if (highpass) {
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = highpass;
      node.connect(hp);
      node = hp;
    }
    if (lowpass) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpass;
      node.connect(lp);
      node = lp;
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, gain), t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);
    node.connect(g);
    g.connect(out || this.master);
    src.start(t0);
    src.stop(t1 + release);
  }

  lane() {
    if (!this.ready()) return;
    this.tone({ freq: NOTES.lane, endFreq: 620, type: 'triangle', duration: 0.07, gain: 0.055, release: 0.04 });
    this.tone({ freq: 220, endFreq: 180, type: 'sine', duration: 0.05, gain: 0.02, release: 0.03 });
  }

  jump() {
    if (!this.ready()) return;
    this.tone({ freq: NOTES.jump, endFreq: 760, type: 'square', duration: 0.11, gain: 0.045, attack: 0.004, release: 0.05 });
    this.tone({ freq: 560, endFreq: 980, type: 'sine', duration: 0.09, gain: 0.03, delay: 0.01, release: 0.04 });
  }

  slide() {
    if (!this.ready()) return;
    this.noise({ duration: 0.16, gain: 0.07, highpass: 700, lowpass: 4200, release: 0.08 });
    this.tone({ freq: NOTES.slide, endFreq: 90, type: 'triangle', duration: 0.12, gain: 0.04, release: 0.06 });
  }

  land() {
    if (!this.ready()) return;
    this.noise({ duration: 0.07, gain: 0.04, highpass: 300, lowpass: 2200, release: 0.04 });
    this.tone({ freq: 120, endFreq: 70, type: 'sine', duration: 0.06, gain: 0.03, release: 0.03 });
  }

  token() {
    if (!this.ready()) return;
    this.tone({ freq: NOTES.token, endFreq: 1320, type: 'sine', duration: 0.08, gain: 0.06, release: 0.05 });
    this.tone({ freq: 1320, endFreq: 1760, type: 'triangle', duration: 0.09, gain: 0.028, delay: 0.03, release: 0.05 });
  }

  crash() {
    if (!this.ready()) return;
    this.noise({ duration: 0.28, gain: 0.16, highpass: 120, lowpass: 3200, attack: 0.002, release: 0.12 });
    this.tone({ freq: NOTES.crash, endFreq: 38, type: 'sawtooth', duration: 0.24, gain: 0.07, attack: 0.002, release: 0.1 });
    this.tone({ freq: 180, endFreq: 60, type: 'triangle', duration: 0.18, gain: 0.035, delay: 0.01, release: 0.08 });
  }

  newBest() {
    if (!this.ready()) return;
    this.tone({ freq: NOTES.best, endFreq: 660, type: 'sine', duration: 0.1, gain: 0.05, delay: 0, release: 0.06 });
    this.tone({ freq: 880, endFreq: 880, type: 'sine', duration: 0.1, gain: 0.05, delay: 0.08, release: 0.06 });
    this.tone({ freq: 1320, endFreq: 1320, type: 'triangle', duration: 0.16, gain: 0.045, delay: 0.16, release: 0.1 });
  }
}
