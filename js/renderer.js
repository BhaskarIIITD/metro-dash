import { Backdrop } from './backdrop.js';
import { CAMERA, COLORS, MASTS, MARKERS, PLAYER, PREVIEW, RAILING, TRACK } from './config.js';
import { clamp, mod, smoothstep } from './rng.js';

const TAU = Math.PI * 2;
const HITBOX_DASH = [5, 4];

/**
 * Projects a straight track into a fake-3D perspective.
 * World axes: x = lateral, y = height above the deck, z = distance ahead.
 */
export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.backdrop = new Backdrop(PREVIEW.rngSeed);
    this.width = 0;
    this.height = 0;
    this.cx = 0;
    this.horizonY = 0;
    this.focal = 1;
    this.cameraHeight = 1;
    this.fog = null;
  }

  resize(width, height, dpr) {
    this.width = width;
    this.height = height;
    this.cx = width / 2;
    this.horizonY = height * CAMERA.horizonY;
    this.focal = width * CAMERA.focalWidthFactor;
    this.cameraHeight =
      (CAMERA.nearZ * (height * CAMERA.nearScreenY - this.horizonY)) / this.focal;

    this.canvas.width = Math.max(1, Math.round(width * dpr));
    this.canvas.height = Math.max(1, Math.round(height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.backdrop.resize(width, height, dpr);

    const fogTop = this.horizonY - 1;
    const fog = this.ctx.createLinearGradient(0, fogTop, 0, this.horizonY + height * 0.14);
    fog.addColorStop(0, COLORS.fog);
    fog.addColorStop(0.26, COLORS.fog);
    fog.addColorStop(1, 'rgba(240, 146, 124, 0)');
    this.fog = fog;
  }

  render(distance, player, showHitbox = false) {
    this.backdrop.draw(this.ctx, distance);
    this.drawDeck(distance);
    this.drawRailings(distance);
    this.drawMasts(distance);
    this.drawFog();
    this.drawMarkers(distance);
    if (player) this.drawPlayer(player, showHitbox);
  }

  /** Flat band at a fixed height, spanning from zNear to zFar. */
  groundQuad(x1, x2, zNear, zFar, y, fill) {
    const sN = this.focal / zNear;
    const sF = this.focal / zFar;
    const yN = this.horizonY + (this.cameraHeight - y) * sN;
    const yF = this.horizonY + (this.cameraHeight - y) * sF;
    const ctx = this.ctx;

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(this.cx + x1 * sN, yN);
    ctx.lineTo(this.cx + x2 * sN, yN);
    ctx.lineTo(this.cx + x2 * sF, yF);
    ctx.lineTo(this.cx + x1 * sF, yF);
    ctx.closePath();
    ctx.fill();
  }

  drawDeck(distance) {
    const zN = TRACK.geometryNearZ;
    const zF = TRACK.farZ;

    // Viaduct deck, then subtle lane beds so all three lanes read instantly.
    this.groundQuad(-TRACK.deckHalf, TRACK.deckHalf, zN, zF, 0, COLORS.deck);
    for (let lane = 0; lane < 3; lane += 1) {
      const x = TRACK.laneX[lane];
      const tint = lane === 1 ? COLORS.deckAltDark : COLORS.deckAltLight;
      this.groundQuad(x - 0.5, x + 0.5, zN, zF, 0.003, tint);
    }

    // Curbs and the yellow platform-edge strips.
    const curbY = TRACK.curbY;
    this.groundQuad(-TRACK.curbOuter, -TRACK.edgeStripOuter, zN, zF, curbY, COLORS.curb);
    this.groundQuad(TRACK.edgeStripOuter, TRACK.curbOuter, zN, zF, curbY, COLORS.curb);
    this.groundQuad(-TRACK.edgeStripOuter, -TRACK.edgeStripInner, zN, zF, curbY, COLORS.edgeYellow);
    this.groundQuad(TRACK.edgeStripInner, TRACK.edgeStripOuter, zN, zF, curbY, COLORS.edgeYellow);

    this.drawSleepers(distance);
    this.drawRails();
  }

  drawSleepers(distance) {
    const spacing = TRACK.sleeperSpacing;
    const scroll = mod(distance, spacing);
    const count = Math.ceil((TRACK.sleeperMaxZ - TRACK.geometryNearZ) / spacing) + 1;
    const depth = TRACK.sleeperDepth;
    const halfLength = TRACK.sleeperHalfLength;

    for (let k = count; k >= 0; k -= 1) {
      const z = TRACK.geometryNearZ + k * spacing - scroll;
      if (z < TRACK.geometryNearZ + 0.55 || z > TRACK.sleeperMaxZ) continue;
      for (let lane = 0; lane < 3; lane += 1) {
        const x = TRACK.laneX[lane];
        this.groundQuad(x - halfLength, x + halfLength, z - depth / 2, z + depth / 2, 0.038, COLORS.sleeper);
      }
    }
  }

  drawRails() {
    const zN = TRACK.railNearZ;
    const zF = TRACK.farZ;
    const halfGauge = TRACK.railGauge / 2;
    const baseHalf = TRACK.railBaseWidth / 2;
    const topHalf = TRACK.railTopWidth / 2;

    for (let lane = 0; lane < 3; lane += 1) {
      for (let side = -1; side <= 1; side += 2) {
        const x = TRACK.laneX[lane] + side * halfGauge;
        this.groundQuad(
          x - baseHalf,
          x + baseHalf,
          zN,
          zF,
          TRACK.railTopY - 0.028,
          COLORS.railBase,
        );
      }
    }

    for (let lane = 0; lane < 3; lane += 1) {
      for (let side = -1; side <= 1; side += 2) {
        const x = TRACK.laneX[lane] + side * halfGauge;
        this.groundQuad(
          x - topHalf,
          x + topHalf,
          zN,
          zF,
          TRACK.railTopY,
          COLORS.railTop,
        );
      }
    }
  }

  drawRailings(distance) {
    const y = RAILING.height;
    const beamHalf = RAILING.beamWidth / 2;
    const leftX = -(TRACK.deckHalf - RAILING.inset);
    const rightX = -leftX;

    this.groundQuad(
      leftX - beamHalf,
      leftX + beamHalf,
      TRACK.geometryNearZ,
      TRACK.farZ,
      y,
      COLORS.railingBeam,
    );
    this.groundQuad(
      rightX - beamHalf,
      rightX + beamHalf,
      TRACK.geometryNearZ,
      TRACK.farZ,
      y,
      COLORS.railingBeam,
    );

    const spacing = RAILING.postSpacing;
    const first = RAILING.postNearZ + mod(-distance, spacing);
    const maxK = Math.floor((RAILING.postMaxZ - first) / spacing);
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.railingPost;

    for (let k = maxK; k >= 0; k -= 1) {
      const z = first + k * spacing;
      const s = this.focal / z;
      const top = this.horizonY + (this.cameraHeight - y) * s;
      const base = this.horizonY + this.cameraHeight * s;
      const postW = Math.max(1, RAILING.postWidth * s);
      const leftPx = this.cx + leftX * s;
      const rightPx = this.cx + rightX * s;
      ctx.fillRect(leftPx - postW / 2, top, postW, base - top + 1);
      ctx.fillRect(rightPx - postW / 2, top, postW, base - top + 1);
    }
  }

  drawMasts(distance) {
    const spacing = MASTS.spacing;
    const first = MASTS.nearZ + mod(-distance, spacing);
    const maxK = Math.floor((MASTS.maxZ - first) / spacing);
    const edgeX = TRACK.deckHalf - MASTS.inset;
    const ctx = this.ctx;
    const fadeStart = MASTS.maxZ - 26;

    for (let k = maxK; k >= 0; k -= 1) {
      const z = first + k * spacing;
      const s = this.focal / z;
      const alpha = 1 - smoothstep(fadeStart, MASTS.maxZ, z);
      if (alpha <= 0.01) continue;

      const baseY = this.horizonY + this.cameraHeight * s;
      const topY = this.horizonY + (this.cameraHeight - MASTS.height) * s;
      const poleW = Math.max(1.1, MASTS.poleWidth * s);
      const armLen = Math.max(2, MASTS.armLength * s);
      const armH = Math.max(1.1, MASTS.armThickness * s);

      ctx.globalAlpha = alpha;

      for (let side = -1; side <= 1; side += 2) {
        const poleX = this.cx + side * edgeX * s;
        const armX = side === 1 ? poleX - armLen : poleX;
        const lampX = side === 1 ? poleX - armLen : poleX + armLen;
        const lampY = topY + armH * 1.25;

        ctx.fillStyle = COLORS.mast;
        ctx.fillRect(poleX - poleW / 2, topY, poleW, baseY - topY + 1);
        ctx.fillRect(armX, topY - armH / 2, armLen, armH);

        ctx.fillStyle = COLORS.mastGlow;
        ctx.beginPath();
        ctx.arc(lampX, lampY, Math.max(1.5, MASTS.lampRadius * s * 2.5), 0, TAU);
        ctx.fill();

        ctx.fillStyle = COLORS.mastLight;
        ctx.beginPath();
        ctx.arc(lampX, lampY, Math.max(0.8, MASTS.lampRadius * s), 0, TAU);
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }

  drawFog() {
    if (!this.fog) return;
    this.ctx.fillStyle = this.fog;
    this.ctx.fillRect(0, this.horizonY - 1, this.width, this.height * 0.15 + 1);
  }

  /** Step-3 debug beacons: one lane-coloured diamond drifting down each lane. */
  drawMarkers(distance) {
    const ctx = this.ctx;
    const spacing = MARKERS.spacing;
    const count = MARKERS.count;
    const maxZ = MARKERS.nearZ + spacing * count;
    const fadeStart = maxZ - 20;

    for (let lane = 0; lane < 3; lane += 1) {
      const color = COLORS.laneMarkers[lane];
      const laneX = TRACK.laneX[lane];
      const rem = mod(lane * MARKERS.laneStagger - distance, spacing);

      for (let k = count - 1; k >= 0; k -= 1) {
        const z = MARKERS.nearZ + rem + k * spacing;
        const s = this.focal / z;
        const radius = MARKERS.size * s;
        if (radius < 0.9) continue;

        const alpha = clamp((maxZ - z) / (maxZ - fadeStart), 0, 1);
        if (alpha <= 0.01) continue;

        const sx = this.cx + laneX * s;
        const groundY = this.horizonY + this.cameraHeight * s;
        const screenY = this.horizonY + (this.cameraHeight - MARKERS.y) * s;

        ctx.globalAlpha = alpha;
        ctx.fillStyle = COLORS.markerShadow;
        ctx.beginPath();
        ctx.ellipse(sx, groundY, radius * 0.95, radius * 0.27, 0, 0, TAU);
        ctx.fill();

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(sx, screenY - radius * 1.25);
        ctx.lineTo(sx + radius, screenY);
        ctx.lineTo(sx, screenY + radius * 1.25);
        ctx.lineTo(sx - radius, screenY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = COLORS.markerCore;
        ctx.beginPath();
        ctx.moveTo(sx, screenY - radius * 0.58);
        ctx.lineTo(sx + radius * 0.48, screenY);
        ctx.lineTo(sx, screenY + radius * 0.58);
        ctx.lineTo(sx - radius * 0.48, screenY);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(sx, screenY - radius * 0.24);
        ctx.lineTo(sx + radius * 0.2, screenY);
        ctx.lineTo(sx, screenY + radius * 0.24);
        ctx.lineTo(sx - radius * 0.2, screenY);
        ctx.closePath();
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;
  }

  /** Original commuter: yellow jacket, teal backpack, coral scarf. Back view. */
  drawPlayer(player, showHitbox) {
    const ctx = this.ctx;
    const s = this.focal / PLAYER.z;
    const baseX = this.cx + player.x * s;
    const groundY = this.horizonY + this.cameraHeight * s;
    const feetY = groundY - player.y * s;
    const shadowScale = clamp(1 - player.y * 0.3, 0.46, 1);

    ctx.fillStyle = COLORS.runnerShadow;
    ctx.beginPath();
    ctx.ellipse(
      baseX,
      groundY,
      0.38 * s * shadowScale,
      0.105 * s * (0.7 + 0.3 * shadowScale),
      0,
      0,
      TAU,
    );
    ctx.fill();

    ctx.save();
    ctx.translate(baseX, feetY);
    ctx.scale(s, s);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (player.state === 'slide') this.drawSlidePose(ctx);
    else this.drawUprightPose(ctx, player);
    ctx.restore();

    if (showHitbox) this.drawHitbox(player, baseX, groundY, s);
  }

  paintShoe(ctx, x, y) {
    ctx.fillStyle = COLORS.runnerShoe;
    ctx.beginPath();
    ctx.ellipse(x, y, 0.105, 0.05, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerShoeSole;
    ctx.beginPath();
    ctx.ellipse(x, y + 0.028, 0.095, 0.022, 0, 0, TAU);
    ctx.fill();
  }

  paintLeg(ctx, hipX, hipY, kneeX, kneeY, footX, footY, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.155;
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(kneeX, kneeY);
    ctx.lineTo(footX, footY);
    ctx.stroke();
    this.paintShoe(ctx, footX, footY - 0.02);
  }

  paintArm(ctx, shoulderX, shoulderY, elbowX, elbowY, handX, handY) {
    ctx.strokeStyle = COLORS.runnerJacket;
    ctx.lineWidth = 0.112;
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(elbowX, elbowY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    ctx.fillStyle = COLORS.runnerSkin;
    ctx.beginPath();
    ctx.arc(handX, handY, 0.056, 0, TAU);
    ctx.fill();
  }

  drawUprightPose(ctx, player) {
    const air = player.airborne;
    const fast = player.fastFall;
    const phase = player.runPhase;
    const stride = air ? 0 : Math.sin(phase);
    const bob = air ? 0 : -Math.abs(Math.cos(phase)) * 0.022;
    const tailLift = air ? 0.12 : 0;
    const tailSway = Math.sin(phase + 0.8) * 0.035;
    const headY = -1.31 + bob;

    // Scarf tails flutter behind the body.
    ctx.strokeStyle = COLORS.runnerScarfShade;
    ctx.lineWidth = 0.075;
    ctx.beginPath();
    ctx.moveTo(-0.07, -1.12 + bob);
    ctx.quadraticCurveTo(-0.26, -1.15 + bob - tailLift - tailSway, -0.4, -0.98 + bob - tailLift + tailSway);
    ctx.stroke();
    ctx.strokeStyle = COLORS.runnerScarf;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(-0.06, -1.09 + bob);
    ctx.quadraticCurveTo(-0.23, -1.05 + bob - tailLift * 0.6 + tailSway, -0.34, -0.9 + bob - tailLift * 0.5 - tailSway);
    ctx.stroke();

    // Arms swing together with the torso twist while running.
    if (air && !fast) {
      this.paintArm(ctx, -0.2, -1.04 + bob, -0.34, -0.95 + bob, -0.39, -1.13 + bob);
      this.paintArm(ctx, 0.2, -1.04 + bob, 0.34, -0.95 + bob, 0.39, -1.13 + bob);
    } else if (fast) {
      this.paintArm(ctx, -0.2, -1.04 + bob, -0.35, -1.1 + bob, -0.36, -1.29 + bob);
      this.paintArm(ctx, 0.2, -1.04 + bob, 0.35, -1.1 + bob, 0.36, -1.29 + bob);
    } else {
      const shift = stride * 0.06;
      const handY = -0.68 + bob - Math.abs(stride) * 0.025;
      this.paintArm(ctx, -0.2, -1.04 + bob, -0.31 + shift * 0.25, -0.86 + bob, -0.32 + shift, handY);
      this.paintArm(ctx, 0.2, -1.04 + bob, 0.31 + shift * 0.25, -0.86 + bob, 0.32 + shift, handY);
    }

    // Legs and shoes.
    if (!air) {
      const swingL = stride * 0.2;
      const swingR = -stride * 0.2;
      const liftL = Math.max(0, stride) * 0.095;
      const liftR = Math.max(0, -stride) * 0.095;
      this.paintLeg(
        ctx,
        -0.105,
        -0.6 + bob,
        -0.12 + swingL * 0.45,
        -0.32 - liftL * 0.55,
        -0.13 + swingL,
        -0.045 - liftL,
        COLORS.runnerPantsShade,
      );
      this.paintLeg(
        ctx,
        0.105,
        -0.6 + bob,
        0.12 + swingR * 0.45,
        -0.32 - liftR * 0.55,
        0.13 + swingR,
        -0.045 - liftR,
        COLORS.runnerPants,
      );
    } else if (!fast) {
      this.paintLeg(ctx, -0.105, -0.6, -0.2, -0.46, -0.13, -0.25, COLORS.runnerPantsShade);
      this.paintLeg(ctx, 0.105, -0.6, 0.21, -0.39, 0.17, -0.22, COLORS.runnerPants);
    } else {
      this.paintLeg(ctx, -0.105, -0.6, -0.16, -0.34, -0.18, -0.12, COLORS.runnerPantsShade);
      this.paintLeg(ctx, 0.105, -0.6, 0.16, -0.33, 0.18, -0.1, COLORS.runnerPants);
    }

    // Jacket with a reflective hem band.
    ctx.fillStyle = COLORS.runnerJacket;
    ctx.beginPath();
    ctx.roundRect(-0.24, -1.14 + bob, 0.48, 0.61, 0.16);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerJacketShade;
    ctx.beginPath();
    ctx.roundRect(-0.24, -1.14 + bob, 0.075, 0.57, 0.035);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerBand;
    ctx.beginPath();
    ctx.roundRect(-0.225, -0.77 + bob, 0.45, 0.055, 0.0275);
    ctx.fill();

    // Teal backpack.
    ctx.fillStyle = COLORS.runnerBackpackShade;
    ctx.beginPath();
    ctx.roundRect(-0.185, -1.105 + bob, 0.37, 0.465, 0.11);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerBackpack;
    ctx.beginPath();
    ctx.roundRect(-0.17, -1.12 + bob, 0.34, 0.45, 0.1);
    ctx.fill();
    ctx.strokeStyle = COLORS.runnerBackpackShade;
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(0, -1.115 + bob, 0.062, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = COLORS.runnerBackpackShade;
    ctx.beginPath();
    ctx.roundRect(-0.115, -0.86 + bob, 0.23, 0.13, 0.055);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerBackpackLight;
    ctx.beginPath();
    ctx.roundRect(-0.135, -1.04 + bob, 0.045, 0.27, 0.022);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerBand;
    ctx.beginPath();
    ctx.roundRect(-0.107, -0.842 + bob, 0.214, 0.015, 0.0075);
    ctx.fill();

    // Neck, scarf collar, and hair bun (back view).
    ctx.fillStyle = COLORS.runnerSkin;
    ctx.beginPath();
    ctx.roundRect(-0.055, -1.24 + bob, 0.11, 0.13, 0.04);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerScarf;
    ctx.beginPath();
    ctx.roundRect(-0.185, -1.165 + bob, 0.37, 0.095, 0.047);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerScarfShade;
    ctx.beginPath();
    ctx.roundRect(0.095, -1.16 + bob, 0.08, 0.085, 0.04);
    ctx.fill();

    ctx.fillStyle = COLORS.runnerSkinShade;
    ctx.beginPath();
    ctx.arc(-0.148, headY + 0.025, 0.038, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.148, headY + 0.025, 0.038, 0, TAU);
    ctx.fill();

    ctx.fillStyle = COLORS.runnerHair;
    ctx.beginPath();
    ctx.arc(0, headY - 0.165, 0.066, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, headY, 0.158, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = COLORS.runnerScarf;
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.moveTo(-0.05, headY - 0.118);
    ctx.lineTo(0.05, headY - 0.118);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.arc(0, headY, 0.108, Math.PI * 1.1, Math.PI * 1.55);
    ctx.stroke();
  }

  drawSlidePose(ctx) {
    const headY = -0.63;

    // Scarf streaming left.
    ctx.strokeStyle = COLORS.runnerScarfShade;
    ctx.lineWidth = 0.075;
    ctx.beginPath();
    ctx.moveTo(-0.07, -0.56);
    ctx.quadraticCurveTo(-0.26, -0.62, -0.39, -0.55);
    ctx.stroke();
    ctx.strokeStyle = COLORS.runnerScarf;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(-0.06, -0.54);
    ctx.quadraticCurveTo(-0.22, -0.53, -0.34, -0.42);
    ctx.stroke();

    // Arms swept back low.
    this.paintArm(ctx, -0.19, -0.43, -0.32, -0.36, -0.39, -0.21);
    this.paintArm(ctx, 0.19, -0.43, 0.32, -0.36, 0.39, -0.21);

    // Folded legs planted wide.
    this.paintLeg(ctx, -0.11, -0.22, -0.25, -0.15, -0.32, -0.055, COLORS.runnerPantsShade);
    this.paintLeg(ctx, 0.11, -0.22, 0.25, -0.15, 0.32, -0.055, COLORS.runnerPants);

    // Low jacket body.
    ctx.fillStyle = COLORS.runnerJacket;
    ctx.beginPath();
    ctx.roundRect(-0.26, -0.53, 0.52, 0.38, 0.15);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerJacketShade;
    ctx.beginPath();
    ctx.roundRect(-0.26, -0.53, 0.075, 0.35, 0.035);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerBand;
    ctx.beginPath();
    ctx.roundRect(-0.245, -0.255, 0.49, 0.05, 0.025);
    ctx.fill();

    // Backpack pressed low on the back.
    ctx.fillStyle = COLORS.runnerBackpackShade;
    ctx.beginPath();
    ctx.roundRect(-0.2, -0.515, 0.4, 0.33, 0.11);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerBackpack;
    ctx.beginPath();
    ctx.roundRect(-0.185, -0.53, 0.37, 0.32, 0.1);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerBackpackShade;
    ctx.beginPath();
    ctx.roundRect(-0.12, -0.35, 0.24, 0.105, 0.045);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerBackpackLight;
    ctx.beginPath();
    ctx.roundRect(-0.15, -0.47, 0.045, 0.2, 0.022);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerBand;
    ctx.beginPath();
    ctx.roundRect(-0.112, -0.333, 0.224, 0.015, 0.0075);
    ctx.fill();

    // Neck, scarf, head.
    ctx.fillStyle = COLORS.runnerSkin;
    ctx.beginPath();
    ctx.roundRect(-0.052, -0.57, 0.104, 0.11, 0.038);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerScarf;
    ctx.beginPath();
    ctx.roundRect(-0.18, -0.585, 0.36, 0.09, 0.045);
    ctx.fill();
    ctx.fillStyle = COLORS.runnerScarfShade;
    ctx.beginPath();
    ctx.roundRect(0.09, -0.58, 0.08, 0.08, 0.04);
    ctx.fill();

    ctx.fillStyle = COLORS.runnerSkinShade;
    ctx.beginPath();
    ctx.arc(-0.125, headY + 0.02, 0.032, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.125, headY + 0.02, 0.032, 0, TAU);
    ctx.fill();

    ctx.fillStyle = COLORS.runnerHair;
    ctx.beginPath();
    ctx.arc(0.082, headY - 0.078, 0.048, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, headY, 0.132, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.arc(0, headY, 0.09, Math.PI * 1.1, Math.PI * 1.55);
    ctx.stroke();
  }

  drawHitbox(player, baseX, groundY, s) {
    const sliding = player.state === 'slide';
    const width = PLAYER[(sliding ? 'slideWidth' : 'standWidth')] * s;
    const height = (sliding ? PLAYER.slideHeight : player.airborne ? PLAYER.airHeight : PLAYER.standHeight) * s;
    const bottom = groundY - player.y * s;
    const ctx = this.ctx;

    ctx.save();
    ctx.strokeStyle = COLORS.hitbox;
    ctx.lineWidth = 2;
    ctx.setLineDash(HITBOX_DASH);
    ctx.strokeRect(baseX - width / 2, bottom - height, width, height);
    ctx.setLineDash([]);
    ctx.fillStyle = COLORS.hitbox;
    ctx.fillRect(baseX - width / 2 - 4, bottom - 1, 8, 2);
    ctx.restore();
  }
}
