/**
 * Fixed-timestep simulation with interpolated rendering.
 * Game speed stays constant on 60Hz, 90Hz, and 120Hz displays.
 */
export class FixedStepLoop {
  constructor({ step, maxFrame = 0.1, maxSubSteps = 6, update, render }) {
    this.step = step;
    this.maxFrame = maxFrame;
    this.maxSubSteps = maxSubSteps;
    this.update = update;
    this.render = render;
    this.running = false;
    this.paused = false;
    this.lastTime = null;
    this.accumulator = 0;
    this.rafId = 0;
    this.frame = this.frame.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTime = null;
    this.accumulator = 0;
    this.rafId = requestAnimationFrame(this.frame);
  }

  stop() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
  }

  setPaused(paused) {
    if (this.paused === paused) return;
    this.paused = paused;
    this.lastTime = null;
    this.accumulator = 0;
  }

  frame(now) {
    if (!this.running) return;

    if (this.lastTime === null) this.lastTime = now;
    const elapsed = Math.min((now - this.lastTime) / 1000, this.maxFrame);
    this.lastTime = now;

    if (!this.paused) {
      this.accumulator += elapsed;
      let steps = 0;
      while (this.accumulator >= this.step && steps < this.maxSubSteps) {
        this.update(this.step);
        this.accumulator -= this.step;
        steps += 1;
        // An update (run over, pause) can freeze the loop mid-frame; stop
        // stepping and drop the leftover accumulator so nothing extrapolates.
        if (this.paused) {
          this.accumulator = 0;
          break;
        }
      }
      if (steps === this.maxSubSteps) this.accumulator = 0;
      this.render(this.paused ? 1 : this.accumulator / this.step);
    }

    this.rafId = requestAnimationFrame(this.frame);
  }
}
