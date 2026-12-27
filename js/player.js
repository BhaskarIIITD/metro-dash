import { PLAYER, TRACK } from './config.js';

const TAU = Math.PI * 2;
const LANE_COUNT = 3;

export class Player {
  constructor() {
    this.reset();
  }

  reset() {
    this.lane = PLAYER.startLane;
    this.fromLane = this.lane;
    this.toLane = this.lane;
    this.laneT = 1;
    this.pendingLaneDir = 0;
    this.x = TRACK.laneX[this.lane];

    this.y = 0;
    this.vy = 0;
    this.airborne = false;
    this.fastFall = false;
    this.sliding = false;
    this.slideTimer = 0;
    this.jumpBuffer = 0;
    this.runPhase = 0;
    this.state = 'run';

    // One-frame gameplay signals consumed by feedback (audio/particles).
    this.justLanded = false;
    this.justLandedHard = false;
  }

  handleAction(action) {
    let event = null;
    if (action === 'left') event = this.moveLane(-1);
    else if (action === 'right') event = this.moveLane(1);
    else if (action === 'jump') event = this.pressJump();
    else if (action === 'slide') event = this.pressSlide();
    this.refreshState();
    return event;
  }

  moveLane(dir) {
    if (this.laneT >= 1) {
      const next = this.lane + dir;
      if (next < 0 || next >= LANE_COUNT) return null;
      this.fromLane = this.lane;
      this.lane = next;
      this.toLane = next;
      this.laneT = 0;
      return 'lane';
    }

    // One lane change can be queued while another is in progress.
    if (this.pendingLaneDir !== 0) return null;
    const next = this.lane + dir;
    if (next < 0 || next >= LANE_COUNT) return null;
    this.pendingLaneDir = dir;
    return 'lane';
  }

  pressJump() {
    if (this.airborne) {
      // Up cancels a fast-fall and queues a jump for landing.
      this.fastFall = false;
      this.jumpBuffer = PLAYER.jumpBufferTime;
      return null;
    }
    this.startJump();
    return 'jump';
  }

  pressSlide() {
    if (this.airborne) {
      // Down drops quickly and slides on touchdown. The latest air input wins.
      this.fastFall = true;
      this.jumpBuffer = 0;
      return 'slide';
    }
    if (!this.sliding) {
      this.startSlide();
      return 'slide';
    }
    return null;
  }

  startJump() {
    this.sliding = false;
    this.slideTimer = 0;
    this.airborne = true;
    this.fastFall = false;
    this.vy = PLAYER.jumpVelocity;
    this.y = 0;
    this.jumpBuffer = 0;
    this.refreshState();
  }

  startSlide() {
    this.sliding = true;
    this.slideTimer = PLAYER.slideTime;
    this.fastFall = false;
  }

  refreshState() {
    if (this.airborne) this.state = this.fastFall ? 'fastfall' : 'jump';
    else if (this.sliding) this.state = 'slide';
    else this.state = 'run';
  }

  update(dt) {
    this.justLanded = false;
    this.justLandedHard = false;

    if (this.jumpBuffer > 0) {
      this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    }

    if (this.laneT < 1) {
      this.laneT = Math.min(1, this.laneT + dt / PLAYER.laneChangeTime);
      if (this.laneT >= 1) {
        this.fromLane = this.lane;
        this.toLane = this.lane;

        if (this.pendingLaneDir !== 0) {
          const dir = this.pendingLaneDir;
          this.pendingLaneDir = 0;
          const next = this.lane + dir;
          if (next >= 0 && next < LANE_COUNT) {
            this.fromLane = this.lane;
            this.lane = next;
            this.toLane = next;
            this.laneT = 0;
          }
        }
      }

      if (this.laneT < 1) {
        const remaining = 1 - this.laneT;
        const eased = 1 - remaining * remaining * remaining;
        const fromX = TRACK.laneX[this.fromLane];
        const toX = TRACK.laneX[this.toLane];
        this.x = fromX + (toX - fromX) * eased;
      } else {
        this.x = TRACK.laneX[this.lane];
      }
    }

    if (this.sliding) {
      this.slideTimer -= dt;
      if (this.slideTimer <= 0) {
        this.slideTimer = 0;
        this.sliding = false;
      }
    }

    if (this.airborne) {
      const gravity = PLAYER.gravity * (this.fastFall ? PLAYER.fastFallGravityScale : 1);
      this.vy -= gravity * dt;
      this.y += this.vy * dt;

      if (this.y <= 0) {
        this.y = 0;
        this.vy = 0;
        this.airborne = false;
        this.justLanded = true;
        this.justLandedHard = this.fastFall;

        if (this.fastFall) {
          this.fastFall = false;
          this.jumpBuffer = 0;
          this.startSlide();
        } else if (this.jumpBuffer > 0) {
          this.jumpBuffer = 0;
          this.startJump();
        }
      }
    }

    if (!this.airborne) {
      if (!this.sliding) {
        this.runPhase += dt * PLAYER.runCycleSpeed;
        if (this.runPhase >= TAU) this.runPhase -= TAU;
      }
    } else {
      this.runPhase += dt * 4.5;
      if (this.runPhase >= TAU) this.runPhase -= TAU;
    }

    this.refreshState();
  }
}
