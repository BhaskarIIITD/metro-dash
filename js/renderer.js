import { Backdrop } from './backdrop.js';
import { CAMERA, COLORS, FX, MASTS, OBSTACLE, PLAYER, PREVIEW, RAILING, RUN, TOKEN, TRACK, THEMES, POWERUP } from './config.js';
import { clamp, mod, smoothstep } from './rng.js';

const TAU = Math.PI * 2;
const HITBOX_DASH = [5, 4];
// Visual-only overhead catenary: wire height above the deck and where it starts.
const CATENARY = Object.freeze({ y: 2.36, nearZ: 2.15 });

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
    this.wireStroke = null;
    this.speedEdgeL = null;
    this.speedEdgeR = null;
    this.themeName = 'default';
    this.palette = { ...COLORS, ...(THEMES.default || {}) };
    const orderSize = RUN.obstaclePool + RUN.tokenPool + POWERUP.pool;
    this.order = new Int32Array(orderSize);
    this.orderZ = new Float64Array(orderSize);
  }

  setTheme(name = 'default') {
    this.themeName = name;
    this.palette = { ...COLORS, ...(THEMES[name] || THEMES.default || {}) };
    this.backdrop.setTheme(name);
    if (this.width > 0) this.resize(this.width, this.height, this.scale || 1);
  }

  resize(width, height, dpr) {
    this.width = width;
    this.height = height;
    this.scale = dpr;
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
    fog.addColorStop(0, this.palette.fog);
    fog.addColorStop(0.26, this.palette.fog);
    fog.addColorStop(1, 'rgba(240, 146, 124, 0)');
    this.fog = fog;

    // Overhead contact wires catch the sky near the camera and dissolve into the haze.
    const wireNearY = this.horizonY + (this.cameraHeight - CATENARY.y) * (this.focal / CATENARY.nearZ);
    const wireFarY = this.horizonY + (this.cameraHeight - CATENARY.y) * (this.focal / TRACK.farZ);
    const wire = this.ctx.createLinearGradient(0, wireNearY, 0, wireFarY);
    wire.addColorStop(0, this.palette.wire);
    wire.addColorStop(0.5, this.palette.wire);
    wire.addColorStop(0.85, 'rgba(232, 230, 250, 0.16)');
    wire.addColorStop(1, this.palette.wireFade);
    this.wireStroke = wire;

    const edgeL = this.ctx.createLinearGradient(0, 0, width * 0.18, 0);
    edgeL.addColorStop(0, 'rgba(180, 210, 255, 0.28)');
    edgeL.addColorStop(1, 'rgba(180, 210, 255, 0)');
    this.speedEdgeL = edgeL;
    const edgeR = this.ctx.createLinearGradient(width, 0, width * 0.82, 0);
    edgeR.addColorStop(0, 'rgba(180, 210, 255, 0.28)');
    edgeR.addColorStop(1, 'rgba(180, 210, 255, 0)');
    this.speedEdgeR = edgeR;
  }

  render(distance, player = null, showHitbox = false, run = null, fx = null, speed = 0) {
    const ctx = this.ctx;

    this.backdrop.draw(ctx, distance);
    this.drawDeck(distance);
    this.drawRailings(distance);
    this.drawMasts(distance);
    this.drawWires();
    this.drawFog();

    if (run && player) {
      this.drawWorldLayer(run, distance, PLAYER.z, true);
      this.drawPlayer(player, showHitbox);
      this.drawWorldLayer(run, distance, PLAYER.z, false);
    } else if (player) {
      this.drawPlayer(player, showHitbox);
    }

    if (fx) this.drawParticles(distance, fx);
    if (speed > 0) this.drawSpeedFeedback(distance, speed);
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
    this.groundQuad(-TRACK.deckHalf, TRACK.deckHalf, zN, zF, 0, this.palette.deck);
    for (let lane = 0; lane < 3; lane += 1) {
      const x = TRACK.laneX[lane];
      const tint = lane === 1 ? this.palette.deckAltDark : this.palette.deckAltLight;
      this.groundQuad(x - 0.5, x + 0.5, zN, zF, 0.003, tint);
    }

    // Curbs and the yellow platform-edge strips.
    const curbY = TRACK.curbY;
    this.groundQuad(-TRACK.curbOuter, -TRACK.edgeStripOuter, zN, zF, curbY, this.palette.curb);
    this.groundQuad(TRACK.edgeStripOuter, TRACK.curbOuter, zN, zF, curbY, this.palette.curb);
    this.groundQuad(-TRACK.edgeStripOuter, -TRACK.edgeStripInner, zN, zF, curbY, this.palette.edgeYellow);
    this.groundQuad(TRACK.edgeStripInner, TRACK.edgeStripOuter, zN, zF, curbY, this.palette.edgeYellow);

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
      const zFront = z - depth / 2;
      for (let lane = 0; lane < 3; lane += 1) {
        const x = TRACK.laneX[lane];
        this.groundQuad(x - halfLength, x + halfLength, zFront, z + depth / 2, 0.038, this.palette.sleeper);
        // A thin sunlit lip on the near edge gives each pad some depth as it passes.
        this.groundQuad(
          x - halfLength * 0.94,
          x + halfLength * 0.94,
          zFront,
          zFront + Math.min(0.045, depth * 0.3),
          0.041,
          this.palette.sleeperTop,
        );
      }
    }
  }

  drawRails() {
    const zN = TRACK.railNearZ;
    const zF = TRACK.farZ;
    const halfGauge = TRACK.railGauge / 2;
    const baseHalf = TRACK.railBaseWidth / 2;
    const topHalf = TRACK.railTopWidth / 2;

    // Soft contact shadow under each rail foot, then the rail web and polished head.
    for (let lane = 0; lane < 3; lane += 1) {
      for (let side = -1; side <= 1; side += 2) {
        const x = TRACK.laneX[lane] + side * halfGauge;
        this.groundQuad(
          x - baseHalf * 1.5,
          x + baseHalf * 1.5,
          zN,
          zF,
          TRACK.railTopY - 0.034,
          this.palette.railShadow,
        );
      }
    }

    for (let lane = 0; lane < 3; lane += 1) {
      for (let side = -1; side <= 1; side += 2) {
        const x = TRACK.laneX[lane] + side * halfGauge;
        this.groundQuad(
          x - baseHalf,
          x + baseHalf,
          zN,
          zF,
          TRACK.railTopY - 0.028,
          this.palette.railBase,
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
          this.palette.railTop,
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
      this.palette.railingBeam,
    );
    this.groundQuad(
      rightX - beamHalf,
      rightX + beamHalf,
      TRACK.geometryNearZ,
      TRACK.farZ,
      y,
      this.palette.railingBeam,
    );

    const spacing = RAILING.postSpacing;
    const first = RAILING.postNearZ + mod(-distance, spacing);
    const maxK = Math.floor((RAILING.postMaxZ - first) / spacing);
    const ctx = this.ctx;
    ctx.fillStyle = this.palette.railingPost;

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
      const leftPole = this.cx - edgeX * s;
      const rightPole = this.cx + edgeX * s;
      const beamH = Math.max(1, 0.032 * s);

      ctx.globalAlpha = alpha;

      for (let side = -1; side <= 1; side += 2) {
        const poleX = side === 1 ? rightPole : leftPole;
        const armX = side === 1 ? poleX - armLen : poleX;
        const lampX = side === 1 ? poleX - armLen : poleX + armLen;
        const lampY = topY + armH * 1.25;

        ctx.fillStyle = this.palette.mast;
        ctx.fillRect(poleX - poleW / 2, topY, poleW, baseY - topY + 1);
        ctx.fillRect(armX, topY - armH / 2, armLen, armH);

        ctx.fillStyle = this.palette.mastGlow;
        ctx.beginPath();
        ctx.arc(lampX, lampY, Math.max(1.5, MASTS.lampRadius * s * 2.5), 0, TAU);
        ctx.fill();

        ctx.fillStyle = this.palette.mastLight;
        ctx.beginPath();
        ctx.arc(lampX, lampY, Math.max(0.8, MASTS.lampRadius * s), 0, TAU);
        ctx.fill();
      }

      // Portal cross-beam joining the two masts, with droppers down to the wires.
      ctx.fillStyle = this.palette.mastBeam;
      ctx.fillRect(leftPole, topY - beamH / 2, rightPole - leftPole, beamH);
      const wireY = this.horizonY + (this.cameraHeight - CATENARY.y) * s;
      const dropperW = Math.max(1, 0.018 * s);
      const dropTop = topY + beamH / 2;
      if (wireY > dropTop + 1) {
        for (let lane = 0; lane < 3; lane += 1) {
          ctx.fillRect(this.cx + TRACK.laneX[lane] * s - dropperW / 2, dropTop, dropperW, wireY - dropTop);
        }
      }
    }

    ctx.globalAlpha = 1;
  }

  /** Three overhead contact wires run above the lanes and fade into the horizon haze. */
  drawWires() {
    if (!this.wireStroke) return;
    const ctx = this.ctx;
    const sN = this.focal / CATENARY.nearZ;
    const sF = this.focal / TRACK.farZ;
    const yN = this.horizonY + (this.cameraHeight - CATENARY.y) * sN;
    const yF = this.horizonY + (this.cameraHeight - CATENARY.y) * sF;

    ctx.strokeStyle = this.wireStroke;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let lane = 0; lane < 3; lane += 1) {
      const x = TRACK.laneX[lane];
      ctx.moveTo(this.cx + x * sN, yN);
      ctx.lineTo(this.cx + x * sF, yF);
    }
    ctx.stroke();
  }

  drawFog() {
    if (!this.fog) return;
    this.ctx.fillStyle = this.fog;
    this.ctx.fillRect(0, this.horizonY - 1, this.width, this.height * 0.15 + 1);
  }

  fillQuad(x1, y1, x2, y2, x3, y3, x4, y4, fill) {
    const ctx = this.ctx;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.lineTo(x4, y4);
    ctx.closePath();
    ctx.fill();
  }

  /**
   * Draws active obstacles and tokens on one side of the player's depth.
   * Items are sorted far-to-near into reusable scratch arrays (no allocation).
   */
  drawWorldLayer(run, distance, splitZ, farLayer) {
    const obstacles = run.obstacles;
    const tokens = run.tokens;
    const powerups = run.powerups || [];
    const obstacleCount = obstacles.length;
    const tokenCount = tokens.length;
    const order = this.order;
    const orderZ = this.orderZ;
    let count = 0;

    for (let i = 0; i < obstacleCount; i += 1) {
      const obstacle = obstacles[i];
      if (!obstacle.active) continue;
      const z = obstacle.at - distance;
      if (z <= OBSTACLE.nearCull || z >= OBSTACLE.drawFar) continue;
      if ((z > splitZ) !== farLayer) continue;

      let pos = count;
      while (pos > 0 && orderZ[pos - 1] < z) {
        order[pos] = order[pos - 1];
        orderZ[pos] = orderZ[pos - 1];
        pos -= 1;
      }
      order[pos] = i;
      orderZ[pos] = z;
      count += 1;
    }

    for (let i = 0; i < tokenCount; i += 1) {
      const token = tokens[i];
      if (!token.active) continue;
      const z = token.at - distance;
      if (z <= TOKEN.nearCull || z >= TOKEN.drawFar) continue;
      if ((z > splitZ) !== farLayer) continue;

      let pos = count;
      while (pos > 0 && orderZ[pos - 1] < z) {
        order[pos] = order[pos - 1];
        orderZ[pos] = orderZ[pos - 1];
        pos -= 1;
      }
      order[pos] = obstacleCount + i;
      orderZ[pos] = z;
      count += 1;
    }

    for (let i = 0; i < powerups.length; i += 1) {
      const p = powerups[i];
      if (!p.active) continue;
      const z = p.at - distance;
      if (z <= POWERUP.nearCull || z >= POWERUP.drawFar) continue;
      if ((z > splitZ) !== farLayer) continue;
      let pos = count;
      while (pos > 0 && orderZ[pos - 1] < z) {
        order[pos] = order[pos - 1];
        orderZ[pos] = orderZ[pos - 1];
        pos -= 1;
      }
      order[pos] = obstacleCount + tokenCount + i;
      orderZ[pos] = z;
      count += 1;
    }

    for (let i = 0; i < count; i += 1) {
      const code = order[i];
      const z = orderZ[i];
      if (code < obstacleCount) {
        const obstacle = obstacles[code];
        const fade = 1 - smoothstep(OBSTACLE.drawFar - OBSTACLE.fadeSpan, OBSTACLE.drawFar, z);
        this.drawObstacle(obstacle.type, obstacle.lane, z, fade);
      } else if (code < obstacleCount + tokenCount) {
        const token = tokens[code - obstacleCount];
        const fade = 1 - smoothstep(TOKEN.drawFar - TOKEN.fadeSpan, TOKEN.drawFar, z);
        this.drawToken(token, z, fade, distance);
      } else {
        const p = powerups[code - obstacleCount - tokenCount];
        const fade = 1 - smoothstep(POWERUP.drawFar - POWERUP.fadeSpan, POWERUP.drawFar, z);
        this.drawPowerup(p, z, fade, distance);
      }
    }

    this.ctx.globalAlpha = 1;
  }

  drawObstacle(typeName, lane, z, fade) {
    const ctx = this.ctx;
    const type = OBSTACLE[typeName];
    if (!type) return;
    const laneX = TRACK.laneX[lane];
    const zNear = z - type.halfDepth;
    const zFar = z + type.halfDepth;
    const sN = this.focal / zNear;
    const sF = this.focal / zFar;
    const xL = laneX - type.halfWidth;
    const xR = laneX + type.halfWidth;

    const frontL = this.cx + xL * sN;
    const frontR = this.cx + xR * sN;
    const backL = this.cx + xL * sF;
    const backR = this.cx + xR * sF;
    const topN = this.horizonY + (this.cameraHeight - type.top) * sN;
    const topF = this.horizonY + (this.cameraHeight - type.top) * sF;
    const bottomN = this.horizonY + (this.cameraHeight - type.bottom) * sN;
    const bottomF = this.horizonY + (this.cameraHeight - type.bottom) * sF;
    const w = frontR - frontL;
    const h = bottomN - topN;
    const groundY = this.horizonY + this.cameraHeight * sN;

    ctx.globalAlpha = fade;

    // Soft contact shadow grounds every obstacle on the deck.
    ctx.fillStyle = this.palette.obstacleShadow;
    ctx.beginPath();
    ctx.ellipse(
      (frontL + frontR) * 0.5,
      groundY + Math.max(1, h * 0.015),
      w * 0.62,
      Math.max(1.6, w * 0.15),
      0,
      0,
      TAU,
    );
    ctx.fill();

    if (typeName === 'banner' || typeName === 'beam') {
      // Slim side posts with foot pads hold the overhead board; a sliding player fits under it.
      const postW = Math.max(1.2, 0.085 * sN);
      const postOffset = type.halfWidth - 0.05;
      const baseW = Math.max(2, postW * 1.8);
      const padH = Math.max(1.5, postW * 0.8);
      for (let side = -1; side <= 1; side += 2) {
        const postX = this.cx + (laneX + side * postOffset) * sN;
        ctx.fillStyle = this.palette.bannerPost;
        ctx.fillRect(postX - postW / 2, topN, postW, groundY - topN + 1);
        // Slender shade strip down the post for a rounded metal read.
        ctx.fillStyle = this.palette.bannerPostShade;
        ctx.fillRect(postX + postW * 0.12, topN + w * 0.02, Math.max(0.8, postW * 0.24), groundY - topN - w * 0.02);
        ctx.fillRect(postX - baseW / 2, groundY - padH, baseW, padH + 1);
      }
    }

    let topColor = this.palette.blockTop;
    let sideColor = this.palette.blockSide;
    let frontColor = this.palette.blockFront;
    if (typeName === 'low') {
      topColor = this.palette.lowTop;
      sideColor = this.palette.lowSide;
      frontColor = this.palette.lowFront;
    } else if (typeName === 'crate') {
      topColor = this.palette.crateTop;
      sideColor = this.palette.crateSide;
      frontColor = this.palette.crateFront;
    } else if (typeName === 'banner') {
      topColor = this.palette.bannerTop;
      sideColor = this.palette.bannerSide;
      frontColor = this.palette.bannerFront;
    } else if (typeName === 'beam') {
      topColor = this.palette.beamTop;
      sideColor = this.palette.beamSide;
      frontColor = this.palette.beamFront;
    }

    // Top face, visible inner side face, then the camera-facing front face.
    this.fillQuad(frontL, topN, frontR, topN, backR, topF, backL, topF, topColor);
    if (xR < 0 || xL > 0) {
      const sideX = xR < 0 ? xR : xL;
      this.fillQuad(
        this.cx + sideX * sN,
        topN,
        this.cx + sideX * sF,
        topF,
        this.cx + sideX * sF,
        bottomF,
        this.cx + sideX * sN,
        bottomN,
        sideColor,
      );
    }

    ctx.fillStyle = frontColor;
    ctx.fillRect(frontL, topN, w, h);

    ctx.save();
    ctx.beginPath();
    ctx.rect(frontL, topN, w, h);
    ctx.clip();

    if (typeName === 'low') {
      // Orange barricade: navy hazard chevrons, bright top lip, heavy base and reflector studs.
      const plinthH = Math.max(2, h * 0.13);
      const bodyBottom = bottomN - plinthH;
      const bodyH = bodyBottom - topN;

      ctx.save();
      ctx.beginPath();
      ctx.rect(frontL, topN, w, bodyH);
      ctx.clip();
      ctx.fillStyle = this.palette.lowStripe;
      const stripe = Math.max(3, w * 0.15);
      const skew = Math.min(bodyH * 0.55, w * 0.58);
      for (let k = -1; k < 5; k += 1) {
        const x = frontL + k * (w * 0.3);
        ctx.beginPath();
        ctx.moveTo(x, bodyBottom);
        ctx.lineTo(x + stripe, bodyBottom);
        ctx.lineTo(x + stripe + skew, topN);
        ctx.lineTo(x + skew, topN);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      ctx.fillStyle = this.palette.lowLip;
      ctx.fillRect(frontL, topN, w, Math.max(1.5, h * 0.11));
      ctx.fillStyle = this.palette.lowTop;
      ctx.fillRect(frontL, topN, w, Math.max(0.8, h * 0.035));

      ctx.fillStyle = this.palette.lowBase;
      ctx.fillRect(frontL, bodyBottom, w, plinthH);

      // Side bevels frame the hazard board.
      ctx.fillStyle = this.palette.lowTop;
      ctx.fillRect(frontL, topN, Math.max(1, w * 0.045), h);
      ctx.fillStyle = this.palette.lowSide;
      ctx.fillRect(frontR - Math.max(1, w * 0.055), topN, Math.max(1, w * 0.055), h);

      if (w > 13) {
        const studR = Math.max(1.4, w * 0.05);
        const studY = topN + h * 0.44;
        for (let side = 0; side < 2; side += 1) {
          const studX = frontL + w * (side === 0 ? 0.14 : 0.86);
          ctx.fillStyle = this.palette.lowBase;
          ctx.beginPath();
          ctx.arc(studX, studY, studR * 1.55, 0, TAU);
          ctx.fill();
          ctx.fillStyle = this.palette.lowReflector;
          ctx.beginPath();
          ctx.arc(studX, studY, studR, 0, TAU);
          ctx.fill();
        }
      }
    } else if (typeName === 'crate') {
      // Cargo crate: jump obstacle with straps and a warning mark.
      ctx.fillStyle = this.palette.crateStripe;
      ctx.fillRect(frontL + w * 0.18, topN, w * 0.12, h);
      ctx.fillRect(frontL + w * 0.7, topN, w * 0.12, h);
      ctx.fillRect(frontL, topN + h * 0.42, w, h * 0.12);
      ctx.strokeStyle = this.palette.crateSide;
      ctx.lineWidth = Math.max(1, w * 0.03);
      ctx.strokeRect(frontL + w * 0.04, topN + h * 0.04, w * 0.92, h * 0.92);
      ctx.fillStyle = this.palette.crateMark;
      const cxm = frontL + w * 0.5;
      const cym = topN + h * 0.48;
      const ms = Math.min(w, h) * 0.18;
      ctx.beginPath();
      ctx.moveTo(cxm, cym - ms); ctx.lineTo(cxm + ms, cym); ctx.lineTo(cxm, cym + ms); ctx.lineTo(cxm - ms, cym); ctx.closePath();
      ctx.fill();
    } else if (typeName === 'banner' || typeName === 'beam') {
      // Overhead sign/beam: slide under.
      const isBeam = typeName === 'beam';
      ctx.fillStyle = isBeam ? this.palette.beamTop : this.palette.bannerTop;
      ctx.fillRect(frontL, topN, w, Math.max(1.2, h * 0.085));
      const frameW = Math.max(1.2, w * 0.06);
      ctx.fillStyle = isBeam ? this.palette.beamSide : this.palette.bannerSide;
      ctx.fillRect(frontL, topN, frameW, h);
      ctx.fillRect(frontR - frameW, topN, frameW, h);

      const signX = frontL + w * 0.11;
      const signW = w * 0.78;
      const signY = topN + h * 0.28;
      const signH = h * 0.44;
      ctx.fillStyle = isBeam ? this.palette.beamSign : this.palette.bannerSign;
      ctx.beginPath();
      ctx.roundRect(signX, signY, signW, signH, Math.min(signH * 0.28, w * 0.06));
      ctx.fill();

      // Route line / warning marks.
      ctx.fillStyle = isBeam ? this.palette.beamInk : this.palette.bannerSignInk;
      const lineY = signY + signH * 0.3;
      const dotR = Math.max(1, signH * 0.075);
      ctx.fillRect(signX + signW * 0.08, lineY - dotR * 0.45, signW * 0.84, Math.max(1, dotR * 0.9));
      for (let i = 0; i < 4; i += 1) {
        const dotX = signX + signW * (0.1 + i * 0.266);
        ctx.beginPath();
        ctx.arc(dotX, lineY, dotR, 0, TAU);
        ctx.fill();
      }

      // Three "duck under" chevrons below the line.
      const chevH = signH * 0.3;
      const chevW = Math.max(2, signW * 0.075);
      const chevTop = signY + signH * 0.5;
      ctx.strokeStyle = isBeam ? this.palette.beamInk : this.palette.bannerSignInk;
      ctx.lineWidth = Math.max(1.3, chevH * 0.36);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let i = 0; i < 3; i += 1) {
        const cx0 = signX + signW * (0.3 + i * 0.2);
        ctx.beginPath();
        ctx.moveTo(cx0 - chevW, chevTop);
        ctx.lineTo(cx0, chevTop + chevH);
        ctx.lineTo(cx0 + chevW, chevTop);
        ctx.stroke();
      }

      ctx.fillStyle = isBeam ? this.palette.beamStripe : this.palette.bannerLip;
      ctx.fillRect(frontL, bottomN - h * 0.14, w, h * 0.14);
      ctx.fillStyle = isBeam ? this.palette.beamSide : this.palette.bannerSide;
      ctx.fillRect(frontL, bottomN - h * 0.14, w, Math.max(0.8, h * 0.02));

      // Small warm sign lamps at the top corners.
      if (w > 18) {
        const lampR = Math.max(1.4, w * 0.034);
        const lampY = topN + h * 0.145;
        for (let side = 0; side < 2; side += 1) {
          const lampX = frontL + w * (side === 0 ? 0.08 : 0.92);
          ctx.fillStyle = this.palette.bannerSide;
          ctx.beginPath();
          ctx.arc(lampX, lampY, lampR * 1.6, 0, TAU);
          ctx.fill();
          ctx.fillStyle = this.palette.mastLight;
          ctx.beginPath();
          ctx.arc(lampX, lampY, lampR, 0, TAU);
          ctx.fill();
        }
      }
    } else {
      // Full-height metro gate pillar: bevels, coral cap, hazard band and a layered token-diamond emblem.
      const bevelL = Math.max(1.2, w * 0.11);
      const bevelR = Math.max(1, w * 0.085);
      ctx.fillStyle = this.palette.blockHighlight;
      ctx.fillRect(frontL, topN, bevelL, h);
      ctx.fillStyle = this.palette.blockSide;
      ctx.fillRect(frontR - bevelR, topN, bevelR, h);

      const capH = Math.max(1.5, h * 0.075);
      ctx.fillStyle = this.palette.blockCap;
      ctx.fillRect(frontL, topN, w, capH);
      ctx.globalAlpha = fade * 0.85;
      ctx.fillStyle = this.palette.blockTrim;
      ctx.fillRect(frontL, topN + capH, w, Math.max(0.8, h * 0.012));
      ctx.globalAlpha = fade;

      const bandY = topN + h * 0.33;
      const bandH = Math.max(2, h * 0.19);
      ctx.fillStyle = this.palette.blockTrim;
      ctx.fillRect(frontL, bandY - Math.max(0.8, h * 0.014), w, Math.max(0.8, h * 0.014));
      ctx.fillRect(frontL, bandY + bandH, w, Math.max(0.8, h * 0.014));
      ctx.fillStyle = this.palette.blockBand;
      ctx.fillRect(frontL, bandY, w, bandH);

      ctx.save();
      ctx.beginPath();
      ctx.rect(frontL, bandY, w, bandH);
      ctx.clip();
      ctx.fillStyle = this.palette.blockStripe;
      const stripe = Math.max(3, w * 0.14);
      for (let k = -1; k < 6; k += 1) {
        const x = frontL + k * (w * 0.25);
        ctx.beginPath();
        ctx.moveTo(x, bandY + bandH);
        ctx.lineTo(x + stripe, bandY + bandH);
        ctx.lineTo(x + stripe + bandH * 0.8, bandY);
        ctx.lineTo(x + bandH * 0.8, bandY);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      const gx = frontL + w * 0.5;
      const gy = topN + h * 0.69;
      const gs = w * 0.13;
      ctx.fillStyle = this.palette.blockGlyph;
      ctx.beginPath();
      ctx.moveTo(gx, gy - gs);
      ctx.lineTo(gx + gs, gy);
      ctx.lineTo(gx, gy + gs);
      ctx.lineTo(gx - gs, gy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = this.palette.blockFront;
      const gi = gs * 0.46;
      ctx.beginPath();
      ctx.moveTo(gx, gy - gi);
      ctx.lineTo(gx + gi, gy);
      ctx.lineTo(gx, gy + gi);
      ctx.lineTo(gx - gi, gy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = this.palette.blockBand;
      const gc = gs * 0.2;
      ctx.beginPath();
      ctx.moveTo(gx, gy - gc);
      ctx.lineTo(gx + gc, gy);
      ctx.lineTo(gx, gy + gc);
      ctx.lineTo(gx - gc, gy);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = this.palette.blockPlinth;
      const plinthH = Math.max(1.5, h * 0.055);
      ctx.fillRect(frontL, bottomN - plinthH, w, plinthH);
      ctx.fillStyle = this.palette.blockHighlight;
      ctx.fillRect(frontL, bottomN - plinthH, bevelL, plinthH);
    }

    ctx.restore();
  }

  drawToken(token, z, fade, distance) {
    const ctx = this.ctx;
    const s = this.focal / z;
    const sx = this.cx + TRACK.laneX[token.lane] * s;
    const sy = this.horizonY + (this.cameraHeight - token.y) * s;
    const r = 0.27 * s;
    if (r < 0.7) return;

    const spin = token.phase + distance * 0.24;
    const squash = Math.max(0.22, Math.abs(Math.cos(spin)));

    ctx.globalAlpha = fade * 0.9;
    ctx.fillStyle = this.palette.tokenGlow;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * 1.75, r * 1.75, 0, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = fade;
    ctx.fillStyle = this.palette.tokenGoldDark;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * squash, r, 0, 0, TAU);
    ctx.fill();

    ctx.fillStyle = this.palette.tokenGold;
    ctx.beginPath();
    ctx.ellipse(sx, sy, r * squash * 0.86, r * 0.87, 0, 0, TAU);
    ctx.fill();

    // Bright rim ring keeps the coin readable as a metro token while it spins.
    if (squash > 0.28) {
      ctx.strokeStyle = this.palette.tokenRing;
      ctx.lineWidth = Math.max(1, r * 0.06);
      ctx.beginPath();
      ctx.ellipse(sx, sy, r * squash * 0.66, r * 0.67, 0, 0, TAU);
      ctx.stroke();
    }

    ctx.fillStyle = this.palette.tokenGoldLight;
    ctx.beginPath();
    ctx.ellipse(sx - r * squash * 0.24, sy - r * 0.22, r * squash * 0.22, r * 0.32, 0, 0, TAU);
    ctx.fill();

    if (squash > 0.42) {
      // Diamond emblem with a bright inlay.
      ctx.fillStyle = this.palette.tokenCore;
      const dw = r * squash * 0.34;
      const dh = r * 0.3;
      ctx.beginPath();
      ctx.moveTo(sx, sy - dh);
      ctx.lineTo(sx + dw, sy);
      ctx.lineTo(sx, sy + dh);
      ctx.lineTo(sx - dw, sy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = this.palette.tokenGoldLight;
      const iw = dw * 0.42;
      const ih = dh * 0.42;
      ctx.beginPath();
      ctx.moveTo(sx, sy - ih);
      ctx.lineTo(sx + iw, sy);
      ctx.lineTo(sx, sy + ih);
      ctx.lineTo(sx - iw, sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawPowerup(p, z, fade, distance) {
    const ctx = this.ctx;
    const s = this.focal / z;
    const sx = this.cx + TRACK.laneX[p.lane] * s;
    const bob = Math.sin(distance * 0.18 + p.phase) * 0.08;
    const sy = this.horizonY + (this.cameraHeight - (p.y + bob)) * s;
    const r = 0.34 * s;
    if (r < 0.8) return;
    const kind = p.kind || 'shield';
    const color = kind === 'shield' ? this.palette.powerShield : kind === 'magnet' ? this.palette.powerMagnet : this.palette.powerMultiplier;
    const dark = kind === 'shield' ? this.palette.powerShieldDark : kind === 'magnet' ? this.palette.powerMagnetDark : this.palette.powerMultiplierDark;

    ctx.globalAlpha = fade * 0.25;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 1.8, 0, TAU);
    ctx.fill();

    ctx.globalAlpha = fade;
    ctx.fillStyle = dark;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(sx, sy, r * 0.78, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = '#fffaf0';
    ctx.lineWidth = Math.max(1, r * 0.12);
    ctx.lineCap = 'round';
    if (kind === 'shield') {
      ctx.beginPath();
      ctx.moveTo(sx, sy - r * 0.42);
      ctx.lineTo(sx + r * 0.36, sy - r * 0.18);
      ctx.lineTo(sx + r * 0.28, sy + r * 0.22);
      ctx.lineTo(sx, sy + r * 0.45);
      ctx.lineTo(sx - r * 0.28, sy + r * 0.22);
      ctx.lineTo(sx - r * 0.36, sy - r * 0.18);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'magnet') {
      ctx.beginPath();
      ctx.arc(sx, sy + r * 0.05, r * 0.28, Math.PI, 0);
      ctx.lineTo(sx + r * 0.28, sy + r * 0.35);
      ctx.lineTo(sx + r * 0.12, sy + r * 0.35);
      ctx.lineTo(sx + r * 0.12, sy + r * 0.05);
      ctx.arc(sx, sy + r * 0.05, r * 0.12, 0, Math.PI, true);
      ctx.lineTo(sx - r * 0.12, sy + r * 0.35);
      ctx.lineTo(sx - r * 0.28, sy + r * 0.35);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.font = `bold ${Math.max(8, r * 0.9)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('2x', sx, sy + r * 0.02);
    }
  }

  /** Original commuter: yellow jacket, teal backpack, coral scarf. Back view. */
  drawPlayer(player, showHitbox) {
    const ctx = this.ctx;
    const s = this.focal / PLAYER.z;
    const baseX = this.cx + player.x * s;
    const groundY = this.horizonY + this.cameraHeight * s;
    const feetY = groundY - player.y * s;
    const shadowScale = clamp(1 - player.y * 0.3, 0.46, 1);

    ctx.fillStyle = this.palette.runnerShadow;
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
    ctx.fillStyle = this.palette.runnerShoe;
    ctx.beginPath();
    ctx.ellipse(x, y, 0.105, 0.05, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerShoeSole;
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
    ctx.strokeStyle = this.palette.runnerJacket;
    ctx.lineWidth = 0.112;
    ctx.beginPath();
    ctx.moveTo(shoulderX, shoulderY);
    ctx.lineTo(elbowX, elbowY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    ctx.fillStyle = this.palette.runnerSkin;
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
    ctx.strokeStyle = this.palette.runnerScarfShade;
    ctx.lineWidth = 0.075;
    ctx.beginPath();
    ctx.moveTo(-0.07, -1.12 + bob);
    ctx.quadraticCurveTo(-0.26, -1.15 + bob - tailLift - tailSway, -0.4, -0.98 + bob - tailLift + tailSway);
    ctx.stroke();
    ctx.strokeStyle = this.palette.runnerScarf;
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
        this.palette.runnerPantsShade,
      );
      this.paintLeg(
        ctx,
        0.105,
        -0.6 + bob,
        0.12 + swingR * 0.45,
        -0.32 - liftR * 0.55,
        0.13 + swingR,
        -0.045 - liftR,
        this.palette.runnerPants,
      );
    } else if (!fast) {
      this.paintLeg(ctx, -0.105, -0.6, -0.2, -0.46, -0.13, -0.25, this.palette.runnerPantsShade);
      this.paintLeg(ctx, 0.105, -0.6, 0.21, -0.39, 0.17, -0.22, this.palette.runnerPants);
    } else {
      this.paintLeg(ctx, -0.105, -0.6, -0.16, -0.34, -0.18, -0.12, this.palette.runnerPantsShade);
      this.paintLeg(ctx, 0.105, -0.6, 0.16, -0.33, 0.18, -0.1, this.palette.runnerPants);
    }

    // Jacket with a reflective hem band.
    ctx.fillStyle = this.palette.runnerJacket;
    ctx.beginPath();
    ctx.roundRect(-0.24, -1.14 + bob, 0.48, 0.61, 0.16);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerJacketShade;
    ctx.beginPath();
    ctx.roundRect(-0.24, -1.14 + bob, 0.075, 0.57, 0.035);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBand;
    ctx.beginPath();
    ctx.roundRect(-0.225, -0.77 + bob, 0.45, 0.055, 0.0275);
    ctx.fill();

    // Backpack shoulder straps peeking over the jacket.
    ctx.strokeStyle = this.palette.runnerStrap;
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(-0.125, -1.095 + bob);
    ctx.quadraticCurveTo(-0.205, -1.12 + bob, -0.228, -1.055 + bob);
    ctx.moveTo(0.125, -1.095 + bob);
    ctx.quadraticCurveTo(0.205, -1.12 + bob, 0.228, -1.055 + bob);
    ctx.stroke();

    // Teal backpack.
    ctx.fillStyle = this.palette.runnerBackpackShade;
    ctx.beginPath();
    ctx.roundRect(-0.185, -1.105 + bob, 0.37, 0.465, 0.11);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBackpack;
    ctx.beginPath();
    ctx.roundRect(-0.17, -1.12 + bob, 0.34, 0.45, 0.1);
    ctx.fill();
    ctx.strokeStyle = this.palette.runnerBackpackShade;
    ctx.lineWidth = 0.04;
    ctx.beginPath();
    ctx.arc(0, -1.115 + bob, 0.062, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = this.palette.runnerBackpackShade;
    ctx.beginPath();
    ctx.roundRect(-0.115, -0.86 + bob, 0.23, 0.13, 0.055);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBackpackLight;
    ctx.beginPath();
    ctx.roundRect(-0.135, -1.04 + bob, 0.045, 0.27, 0.022);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBand;
    ctx.beginPath();
    ctx.roundRect(-0.107, -0.842 + bob, 0.214, 0.015, 0.0075);
    ctx.fill();

    // Diamond patch on the front pocket.
    const patchY = -0.792 + bob;
    ctx.fillStyle = this.palette.runnerPocketMark;
    ctx.beginPath();
    ctx.moveTo(0, patchY - 0.034);
    ctx.lineTo(0.034, patchY);
    ctx.lineTo(0, patchY + 0.034);
    ctx.lineTo(-0.034, patchY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBackpackShade;
    ctx.beginPath();
    ctx.moveTo(0, patchY - 0.015);
    ctx.lineTo(0.015, patchY);
    ctx.lineTo(0, patchY + 0.015);
    ctx.lineTo(-0.015, patchY);
    ctx.closePath();
    ctx.fill();

    // Neck, scarf collar, and hair bun (back view).
    ctx.fillStyle = this.palette.runnerSkin;
    ctx.beginPath();
    ctx.roundRect(-0.055, -1.24 + bob, 0.11, 0.13, 0.04);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerScarf;
    ctx.beginPath();
    ctx.roundRect(-0.185, -1.165 + bob, 0.37, 0.095, 0.047);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerScarfShade;
    ctx.beginPath();
    ctx.roundRect(0.095, -1.16 + bob, 0.08, 0.085, 0.04);
    ctx.fill();

    ctx.fillStyle = this.palette.runnerSkinShade;
    ctx.beginPath();
    ctx.arc(-0.148, headY + 0.025, 0.038, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.148, headY + 0.025, 0.038, 0, TAU);
    ctx.fill();

    ctx.fillStyle = this.palette.runnerHair;
    ctx.beginPath();
    ctx.arc(0, headY - 0.165, 0.066, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, headY, 0.158, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = this.palette.runnerScarf;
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

    // Over-ear headphones: band arches over the bun, cups sit over the ears.
    ctx.strokeStyle = this.palette.runnerHeadphones;
    ctx.lineWidth = 0.034;
    ctx.beginPath();
    ctx.arc(0, headY - 0.005, 0.172, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    for (let side = -1; side <= 1; side += 2) {
      const cupX = side * 0.165;
      const cupY = headY + 0.022;
      ctx.fillStyle = this.palette.runnerHeadphones;
      ctx.beginPath();
      ctx.roundRect(cupX - 0.04, cupY - 0.066, 0.08, 0.132, 0.038);
      ctx.fill();
      ctx.fillStyle = this.palette.runnerHeadphonesTrim;
      ctx.beginPath();
      ctx.roundRect(cupX - 0.016, cupY - 0.036, 0.032, 0.072, 0.016);
      ctx.fill();
    }
  }

  drawSlidePose(ctx) {
    const headY = -0.63;

    // Scarf streaming left.
    ctx.strokeStyle = this.palette.runnerScarfShade;
    ctx.lineWidth = 0.075;
    ctx.beginPath();
    ctx.moveTo(-0.07, -0.56);
    ctx.quadraticCurveTo(-0.26, -0.62, -0.39, -0.55);
    ctx.stroke();
    ctx.strokeStyle = this.palette.runnerScarf;
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    ctx.moveTo(-0.06, -0.54);
    ctx.quadraticCurveTo(-0.22, -0.53, -0.34, -0.42);
    ctx.stroke();

    // Arms swept back low.
    this.paintArm(ctx, -0.19, -0.43, -0.32, -0.36, -0.39, -0.21);
    this.paintArm(ctx, 0.19, -0.43, 0.32, -0.36, 0.39, -0.21);

    // Folded legs planted wide.
    this.paintLeg(ctx, -0.11, -0.22, -0.25, -0.15, -0.32, -0.055, this.palette.runnerPantsShade);
    this.paintLeg(ctx, 0.11, -0.22, 0.25, -0.15, 0.32, -0.055, this.palette.runnerPants);

    // Low jacket body.
    ctx.fillStyle = this.palette.runnerJacket;
    ctx.beginPath();
    ctx.roundRect(-0.26, -0.53, 0.52, 0.38, 0.15);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerJacketShade;
    ctx.beginPath();
    ctx.roundRect(-0.26, -0.53, 0.075, 0.35, 0.035);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBand;
    ctx.beginPath();
    ctx.roundRect(-0.245, -0.255, 0.49, 0.05, 0.025);
    ctx.fill();

    // Backpack straps pulled tight over the shoulders.
    ctx.strokeStyle = this.palette.runnerStrap;
    ctx.lineWidth = 0.05;
    ctx.beginPath();
    ctx.moveTo(-0.135, -0.505);
    ctx.quadraticCurveTo(-0.225, -0.525, -0.25, -0.455);
    ctx.moveTo(0.135, -0.505);
    ctx.quadraticCurveTo(0.225, -0.525, 0.25, -0.455);
    ctx.stroke();

    // Backpack pressed low on the back.
    ctx.fillStyle = this.palette.runnerBackpackShade;
    ctx.beginPath();
    ctx.roundRect(-0.2, -0.515, 0.4, 0.33, 0.11);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBackpack;
    ctx.beginPath();
    ctx.roundRect(-0.185, -0.53, 0.37, 0.32, 0.1);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBackpackShade;
    ctx.beginPath();
    ctx.roundRect(-0.12, -0.35, 0.24, 0.105, 0.045);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBackpackLight;
    ctx.beginPath();
    ctx.roundRect(-0.15, -0.47, 0.045, 0.2, 0.022);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBand;
    ctx.beginPath();
    ctx.roundRect(-0.112, -0.333, 0.224, 0.015, 0.0075);
    ctx.fill();

    // Diamond patch on the front pocket.
    const patchY = -0.288;
    ctx.fillStyle = this.palette.runnerPocketMark;
    ctx.beginPath();
    ctx.moveTo(0, patchY - 0.03);
    ctx.lineTo(0.03, patchY);
    ctx.lineTo(0, patchY + 0.03);
    ctx.lineTo(-0.03, patchY);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = this.palette.runnerBackpackShade;
    ctx.beginPath();
    ctx.moveTo(0, patchY - 0.013);
    ctx.lineTo(0.013, patchY);
    ctx.lineTo(0, patchY + 0.013);
    ctx.lineTo(-0.013, patchY);
    ctx.closePath();
    ctx.fill();

    // Neck, scarf, head.
    ctx.fillStyle = this.palette.runnerSkin;
    ctx.beginPath();
    ctx.roundRect(-0.052, -0.57, 0.104, 0.11, 0.038);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerScarf;
    ctx.beginPath();
    ctx.roundRect(-0.18, -0.585, 0.36, 0.09, 0.045);
    ctx.fill();
    ctx.fillStyle = this.palette.runnerScarfShade;
    ctx.beginPath();
    ctx.roundRect(0.09, -0.58, 0.08, 0.08, 0.04);
    ctx.fill();

    ctx.fillStyle = this.palette.runnerSkinShade;
    ctx.beginPath();
    ctx.arc(-0.125, headY + 0.02, 0.032, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0.125, headY + 0.02, 0.032, 0, TAU);
    ctx.fill();

    ctx.fillStyle = this.palette.runnerHair;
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

    // Headphones stay on through the slide.
    ctx.strokeStyle = this.palette.runnerHeadphones;
    ctx.lineWidth = 0.03;
    ctx.beginPath();
    ctx.arc(0, headY - 0.004, 0.146, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
    for (let side = -1; side <= 1; side += 2) {
      const cupX = side * 0.14;
      const cupY = headY + 0.018;
      ctx.fillStyle = this.palette.runnerHeadphones;
      ctx.beginPath();
      ctx.roundRect(cupX - 0.035, cupY - 0.056, 0.07, 0.112, 0.032);
      ctx.fill();
      ctx.fillStyle = this.palette.runnerHeadphonesTrim;
      ctx.beginPath();
      ctx.roundRect(cupX - 0.014, cupY - 0.03, 0.028, 0.06, 0.014);
      ctx.fill();
    }
  }

  drawParticles(distance, fx) {
    const list = fx.particles;
    const ctx = this.ctx;
    for (let i = 0; i < list.length; i += 1) {
      const p = list[i];
      if (!p.active) continue;
      // Particle z is camera-relative depth (like obstacle z). Skip if behind/too far.
      if (p.z <= 1.2 || p.z >= 90) continue;
      const s = this.focal / p.z;
      const sx = this.cx + p.x * s;
      const sy = this.horizonY + (this.cameraHeight - p.y) * s;
      const size = Math.max(1, p.size * s);
      const lifeT = p.life / p.maxLife;
      let alpha = p.alpha * lifeT;
      if (p.kind === 'sparkle') alpha *= 0.7 + 0.3 * Math.sin((1 - lifeT) * 18 + i);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;

      if (p.kind === 'dust') {
        ctx.beginPath();
        ctx.ellipse(sx, sy, size * 1.2, size, 0, 0, TAU);
        ctx.fill();
      } else if (p.kind === 'sparkle') {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.fillRect(-size * 0.2, -size, size * 0.4, size * 2);
        ctx.fillRect(-size, -size * 0.2, size * 2, size * 0.4);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(p.rot);
        ctx.fillRect(-size * 0.5, -size * 0.5, size, size * (0.5 + (i % 3) * 0.25));
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawSpeedFeedback(distance, speed) {
    const t = clamp((speed - RUN.speedStart) / (RUN.speedMax - RUN.speedStart), 0, 1);
    if (t <= 0.02) return;
    const ctx = this.ctx;
    const count = FX.speedLineCount;
    const alpha = 0.03 + t * 0.09;
    const halfW = this.width * 0.5;
    const top = this.height * 0.2;
    const bottom = this.height * 0.88;
    const span = bottom - top;
    const drift = distance * (1.8 + t * 2.2);

    ctx.save();
    ctx.strokeStyle = this.palette.speedLine;
    ctx.lineWidth = Math.max(1, this.width * 0.0015);
    ctx.lineCap = 'round';
    for (let i = 0; i < count; i += 1) {
      const side = i < count / 2 ? -1 : 1;
      const slot = i % (count / 2);
      const f = slot / (count / 2 - 1);
      const y = top + mod(f * span + drift * (18 + slot * 5), span);
      const x0 = this.cx + side * halfW * (0.62 + f * 0.24);
      const x1 = x0 + side * (10 + t * 24 + f * 12);
      const y1 = y + (8 + t * 18);
      ctx.globalAlpha = alpha * (0.35 + 0.65 * (1 - f * 0.35));
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    // Soft speed vignette at edges (gradients prebuilt on resize).
    ctx.globalAlpha = 0.04 + t * 0.06;
    if (this.speedEdgeL) {
      ctx.fillStyle = this.speedEdgeL;
      ctx.fillRect(0, this.horizonY, this.width * 0.18, this.height - this.horizonY);
    }
    if (this.speedEdgeR) {
      ctx.fillStyle = this.speedEdgeR;
      ctx.fillRect(this.width * 0.82, this.horizonY, this.width * 0.18, this.height - this.horizonY);
    }
    ctx.restore();
  }

  drawHitbox(player, baseX, groundY, s) {
    const sliding = player.state === 'slide';
    const width = PLAYER[(sliding ? 'slideWidth' : 'standWidth')] * s;
    const height = (sliding ? PLAYER.slideHeight : player.airborne ? PLAYER.airHeight : PLAYER.standHeight) * s;
    const bottom = groundY - player.y * s;
    const ctx = this.ctx;

    ctx.save();
    ctx.strokeStyle = this.palette.hitbox;
    ctx.lineWidth = 2;
    ctx.setLineDash(HITBOX_DASH);
    ctx.strokeRect(baseX - width / 2, bottom - height, width, height);
    ctx.setLineDash([]);
    ctx.fillStyle = this.palette.hitbox;
    ctx.fillRect(baseX - width / 2 - 4, bottom - 1, 8, 2);
    ctx.restore();
  }
}
