import { CAMERA, COLORS, PREVIEW, THEMES } from './config.js';
import { mod, mulberry32 } from './rng.js';

const TAU = Math.PI * 2;

function clamp01(value) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function createLayer(width, height, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width * scale));
  canvas.height = Math.max(1, Math.ceil(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  return { canvas, ctx, width, height };
}

function drawWindows(ctx, x, baseY, w, h, tileW, tileH, rand, color, near) {
  const rows = Math.max(2, Math.floor(h / (tileH * (near ? 0.085 : 0.1))));
  const cols = Math.max(1, Math.floor(w / (tileW * (near ? 0.021 : 0.027))));
  const padX = w * 0.16;
  const padY = h * 0.1;
  const cellW = (w - padX * 2) / cols;
  const cellH = (h - padY * 1.5) / rows;
  const ww = Math.max(1, cellW * 0.34);
  const wh = Math.max(1, cellH * 0.34);
  const chance = near ? 0.28 : 0.22;
  ctx.fillStyle = color;
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (rand() < chance) {
        ctx.fillRect(
          x + padX + col * cellW + (cellW - ww) / 2,
          baseY - h + padY + row * cellH,
          ww,
          wh,
        );
      }
    }
  }
}

let _P = COLORS;
function drawBuilding(ctx, x, baseY, w, h, tileW, tileH, rand, color, windowColor, near) {
  const COLORS = _P;
  ctx.fillStyle = color;
  ctx.fillRect(x, baseY - h, w, h + 1);

  const roofH = tileH * 0.045;
  const style = rand();

  if (style < 0.28) {
    const stepW = w * (0.42 + rand() * 0.22);
    const stepX = x + (w - stepW) / 2;
    ctx.fillRect(stepX, baseY - h - roofH, stepW, roofH + 1);
    if (near) {
      const domeW = stepW * 0.68;
      ctx.beginPath();
      ctx.arc(x + w / 2, baseY - h - roofH, domeW / 2, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(x + w / 2 - 1, baseY - h - roofH - domeW / 2 - tileH * 0.022, 2, tileH * 0.024);
    }
  } else if (style < 0.45) {
    // Rooftop water tank on a short stand.
    const tankW = w * 0.3;
    const tankH = roofH * 0.78;
    const tankX = x + w * 0.18;
    const standH = roofH * 0.45;
    ctx.fillRect(tankX + tankW * 0.12, baseY - h - standH, Math.max(1, tankW * 0.1), standH + 1);
    ctx.fillRect(tankX + tankW * 0.78, baseY - h - standH, Math.max(1, tankW * 0.1), standH + 1);
    ctx.fillRect(tankX, baseY - h - standH - tankH, tankW, tankH + 1);
  } else if (style < 0.58) {
    ctx.fillRect(x + w * 0.58, baseY - h - roofH, Math.max(1, tileW * 0.0016), roofH + 1);
    ctx.fillRect(x + w * 0.48, baseY - h - roofH * 0.62, w * 0.12, Math.max(1, tileW * 0.0015));
  } else if (style < 0.73 && h > tileH * 0.24) {
    const stepW = w * 0.56;
    ctx.fillRect(x + (w - stepW) / 2, baseY - h - roofH * 0.6, stepW, roofH * 0.6 + 1);
    ctx.fillRect(x + (w - stepW * 0.6) / 2, baseY - h - roofH, stepW * 0.6, roofH * 0.45);
  } else if (style < 0.86 && near) {
    // Rooftop hoarding on two thin posts.
    const boardW = w * 0.64;
    const boardH = roofH * 1.55;
    const boardX = x + (w - boardW) / 2;
    const postW = Math.max(1, tileW * 0.0014);
    ctx.fillRect(x + w * 0.24, baseY - h - roofH, postW, roofH + 1);
    ctx.fillRect(x + w * 0.76 - postW, baseY - h - roofH, postW, roofH + 1);
    ctx.fillRect(boardX, baseY - h - roofH - boardH, boardW, boardH);
  }

  // Warm rim light catching the top edge from the low sun.
  ctx.fillStyle = COLORS.skylineRim;
  const rimH = Math.max(1, tileH * (near ? 0.007 : 0.005));
  ctx.globalAlpha = near ? 0.6 : 0.5;
  ctx.fillRect(x, baseY - h, w, rimH);
  ctx.globalAlpha = 1;

  drawWindows(ctx, x, baseY, w, h, tileW, tileH, rand, windowColor, near);
}

function drawQutubTower(ctx, cx, baseY, tileH, color) {
  const COLORS = _P;
  ctx.fillStyle = color;

  const towerH = tileH * 0.95;
  const baseW = tileH * 0.135;
  const topW = tileH * 0.075;
  const bottomY = baseY - tileH * 0.02;

  ctx.fillRect(cx - baseW * 0.82, bottomY - tileH * 0.055, baseW * 1.64, tileH * 0.06);

  let y = bottomY - tileH * 0.05;
  const segmentH = (towerH - tileH * 0.12) / 5;

  for (let i = 0; i < 5; i += 1) {
    const t0 = i / 5;
    const t1 = (i + 1) / 5;
    const w0 = baseW + (topW - baseW) * t0;
    const w1 = baseW + (topW - baseW) * t1;
    ctx.beginPath();
    ctx.moveTo(cx - w0 / 2, y);
    ctx.lineTo(cx + w0 / 2, y);
    ctx.lineTo(cx + w1 / 2, y - segmentH);
    ctx.lineTo(cx - w1 / 2, y - segmentH);
    ctx.closePath();
    ctx.fill();

    y -= segmentH;
    ctx.fillRect(cx - w1 * 0.72, y - 1.4, w1 * 1.44, Math.max(1.8, tileH * 0.011));
  }

  const capW = topW * 0.86;
  ctx.beginPath();
  ctx.arc(cx, y, capW / 2, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(cx - capW * 0.62, y - 1, capW * 1.24, 2);
  ctx.fillRect(
    cx - Math.max(0.8, capW * 0.07),
    y - capW * 0.5 - tileH * 0.058,
    Math.max(1.6, capW * 0.14),
    tileH * 0.062,
  );

  // Sunlit edge down the left side of the minaret.
  ctx.fillStyle = COLORS.skylineRim;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(cx - baseW * 0.44, bottomY - tileH * 0.055 - towerH * 0.86, Math.max(1, baseW * 0.05), towerH * 0.86);
  ctx.globalAlpha = 1;
}

function drawDomeTomb(ctx, cx, baseY, tileH, color, windowColor) {
  const COLORS = _P;
  ctx.fillStyle = color;

  const h = tileH * 0.88;
  const w = tileH * 0.64;
  const baseTop = baseY - h * 0.42;

  ctx.fillRect(cx - w * 0.46, baseTop, w * 0.92, baseY - baseTop + 1);
  ctx.fillRect(cx - w * 0.4, baseTop - h * 0.035, w * 0.8, h * 0.04);

  const domeR = w * 0.33;
  const domeBase = baseTop - h * 0.035;
  ctx.fillRect(cx - domeR * 0.95, domeBase - h * 0.03, domeR * 1.9, h * 0.034);
  ctx.beginPath();
  ctx.ellipse(cx, domeBase - h * 0.03, domeR, domeR * 0.82, 0, Math.PI, 0);
  ctx.fill();

  const domeTop = domeBase - h * 0.03 - domeR * 0.82;
  ctx.fillRect(cx - Math.max(0.9, w * 0.009), domeTop - h * 0.06, Math.max(1.8, w * 0.018), h * 0.064);

  const minaretH = h * 0.62;
  for (const side of [-1, 1]) {
    const mx = cx + side * w * 0.55;
    const mw = Math.max(2.4, w * 0.038);
    ctx.fillRect(mx - mw / 2, baseY - minaretH, mw, minaretH + 1);
    const cap = Math.max(1.8, w * 0.032);
    ctx.beginPath();
    ctx.arc(mx, baseY - minaretH, cap, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(mx - Math.max(0.7, mw * 0.2), baseY - minaretH - cap - h * 0.035, Math.max(1.4, mw * 0.4), h * 0.036);
  }

  // Sunlit left edge of the dome.
  ctx.strokeStyle = COLORS.skylineRim;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = Math.max(1.2, w * 0.012);
  ctx.beginPath();
  ctx.ellipse(cx, domeBase - h * 0.03, domeR * 0.98, domeR * 0.8, 0, Math.PI * 0.72, Math.PI * 1.36);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = windowColor;
  const dw = w * 0.15;
  const dh = h * 0.17;
  ctx.beginPath();
  ctx.moveTo(cx - dw / 2, baseY);
  ctx.lineTo(cx - dw / 2, baseY - dh * 0.55);
  ctx.quadraticCurveTo(cx - dw / 2, baseY - dh, cx, baseY - dh);
  ctx.quadraticCurveTo(cx + dw / 2, baseY - dh, cx + dw / 2, baseY - dh * 0.55);
  ctx.lineTo(cx + dw / 2, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(cx - w * 0.32, baseY - h * 0.31, w * 0.06, h * 0.075);
  ctx.fillRect(cx + w * 0.26, baseY - h * 0.31, w * 0.06, h * 0.075);
}

function drawIndiaGate(ctx, cx, baseY, height, color, highlight) {
  const w = height * 0.62;
  const topY = baseY - height;
  const leg = w * 0.25;
  const innerHalf = (w - leg * 2) / 2;
  const innerSpring = topY + height * 0.38;
  const innerApex = topY + height * 0.23;

  ctx.fillStyle = color;
  ctx.beginPath();

  ctx.moveTo(cx - w / 2, baseY);
  ctx.lineTo(cx - w / 2, topY + w * 0.34);
  ctx.quadraticCurveTo(cx - w / 2, topY, cx, topY);
  ctx.quadraticCurveTo(cx + w / 2, topY, cx + w / 2, topY + w * 0.34);
  ctx.lineTo(cx + w / 2, baseY);
  ctx.closePath();

  ctx.moveTo(cx - innerHalf, baseY);
  ctx.lineTo(cx - innerHalf, innerSpring);
  ctx.quadraticCurveTo(cx - innerHalf, innerApex, cx, innerApex);
  ctx.quadraticCurveTo(cx + innerHalf, innerApex, cx + innerHalf, innerSpring);
  ctx.lineTo(cx + innerHalf, baseY);
  ctx.closePath();

  ctx.fill('evenodd');

  ctx.fillStyle = highlight;
  ctx.fillRect(cx - w / 2 - 1.5, topY + w * 0.27, w + 3, Math.max(1.2, height * 0.018));
  ctx.fillRect(cx - w / 2 - 4, baseY - Math.max(2, height * 0.026), w + 8, Math.max(2, height * 0.026));
}

function drawTree(ctx, x, baseY, height, color, rand) {
  ctx.fillStyle = color;
  const trunkW = Math.max(2, height * 0.085);
  ctx.fillRect(x - trunkW / 2, baseY - height * 0.46, trunkW, height * 0.46 + 1);

  const blobs = 4;
  for (let i = 0; i < blobs; i += 1) {
    const radius = height * (0.2 + rand() * 0.12);
    const offsetX = height * (rand() - 0.5) * 0.42;
    const offsetY = -height * (0.42 + rand() * 0.3);
    ctx.beginPath();
    ctx.arc(x + offsetX, baseY + offsetY, radius, 0, TAU);
    ctx.fill();
  }
}

function drawPeople(ctx, cx, baseY, tileW, color) {
  ctx.fillStyle = color;
  const count = 5;
  for (let i = 0; i < count; i += 1) {
    const x = cx + (i - 2) * tileW * 0.0085 + (i % 2) * tileW * 0.003;
    const h = tileW * (i % 2 === 0 ? 0.027 : 0.022);
    const w = h * 0.2;
    ctx.beginPath();
    ctx.arc(x, baseY - h + w * 0.9, w * 0.82, 0, TAU);
    ctx.fill();
    ctx.fillRect(x - w * 0.62, baseY - h + w * 1.7, w * 1.24, h - w * 1.5);
  }
}

/** Soft, sun-warmed cloud band built from overlapping translucent puffs (resize only). */
function drawCloudBank(ctx, x, y, rx, ry, alpha) {
  // Puff layout: [offsetX, offsetY, radiusX, radiusY] in units of the cloud bank.
  const puffs = [
    [-0.58, 0.16, 0.3, 0.55],
    [-0.24, -0.12, 0.4, 0.82],
    [0.14, -0.22, 0.36, 0.78],
    [0.5, 0.06, 0.34, 0.62],
    [0.04, 0.2, 0.52, 0.5],
  ];
  for (const [px, py, prx, pry] of puffs) {
    const cx = x + px * rx;
    const cy = y + py * ry;
    const radius = prx * rx;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, (pry * ry) / radius);
    // Lit from below by the setting sun: warm core, dusky violet fringe.
    const g = ctx.createRadialGradient(0, radius * 0.34, 0, 0, radius * 0.34, radius);
    g.addColorStop(0, `rgba(255, 196, 152, ${(alpha * 0.72).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(238, 140, 132, ${(alpha * 0.46).toFixed(3)})`);
    g.addColorStop(0.78, `rgba(150, 96, 140, ${(alpha * 0.16).toFixed(3)})`);
    g.addColorStop(1, 'rgba(110, 78, 138, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

/** A few birds gliding across the warm part of the dusk sky (resize only). */
function drawBirds(ctx, W, H) {
  const flock = [
    [0.36, 0.152, 0.9],
    [0.41, 0.128, 0.72],
    [0.465, 0.168, 0.78],
    [0.325, 0.205, 0.6],
    [0.515, 0.112, 0.52],
  ];
  ctx.strokeStyle = 'rgba(28, 20, 52, 0.72)';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [bx, by, bs] of flock) {
    const span = W * 0.013 * bs;
    const x = W * bx;
    const y = H * by;
    ctx.lineWidth = Math.max(0.8, W * 0.0026 * bs);
    ctx.beginPath();
    ctx.moveTo(x - span, y - span * 0.3);
    ctx.quadraticCurveTo(x - span * 0.45, y - span * 0.58, x, y + span * 0.12);
    ctx.quadraticCurveTo(x + span * 0.45, y - span * 0.58, x + span, y - span * 0.26);
    ctx.stroke();
  }
}

/** Rooftop lamp beside the tracks; adds warm punctuation to the near skyline. */
function drawStreetLamp(ctx, x, baseY, tileH, color, glow) {
  const h = tileH * 0.21;
  const w = Math.max(1.5, tileH * 0.012);
  ctx.fillStyle = color;
  ctx.fillRect(x - w / 2, baseY - h, w, h + 1);
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, baseY - h);
  ctx.quadraticCurveTo(x + tileH * 0.008, baseY - h - tileH * 0.05, x + tileH * 0.058, baseY - h - tileH * 0.045);
  ctx.stroke();
  const lx = x + tileH * 0.058;
  const ly = baseY - h - tileH * 0.034;
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(lx, ly, tileH * 0.034, 0, TAU);
  ctx.fill();
  ctx.fillStyle = '#ffe3a0';
  ctx.beginPath();
  ctx.arc(lx, ly, tileH * 0.0125, 0, TAU);
  ctx.fill();
}

/** Small original auto-rickshaw silhouette seen along the skyline street. */
function drawAutoRickshaw(ctx, cx, baseY, tileW, color, lamp) {
  const w = tileW * 0.052;
  const h = tileW * 0.03;
  const x = cx - w / 2;
  const y = baseY - h;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.lineTo(x + w * 0.05, y + h * 0.44);
  ctx.quadraticCurveTo(x + w * 0.12, y, x + w * 0.5, y);
  ctx.quadraticCurveTo(x + w * 0.88, y, x + w * 0.95, y + h * 0.46);
  ctx.lineTo(x + w, baseY);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = lamp;
  ctx.beginPath();
  ctx.arc(x + w * 0.2, y + h * 0.62, Math.max(1, w * 0.028), 0, TAU);
  ctx.fill();
}

/**
 * Distant elevated metro corridor: a low guideway on piers with a lit train
 * crossing in front of the far skyline (resize only, scrolls with the layer).
 */
function drawMetroLine(ctx, tileW, tileH, baseY, color, trainColor, lightColor, glowColor) {
  const COLORS = _P;
  const deckY = baseY - tileH * 0.275;
  const deckH = Math.max(2, tileH * 0.032);
  const deckBottom = deckY + deckH;

  ctx.fillStyle = color;
  const pierGap = tileW * 0.052;
  const pierW = Math.max(1.1, tileW * 0.004);
  const capW = pierW * 2.8;
  const capH = Math.max(1, tileH * 0.011);
  for (let x = 0; x <= tileW + pierGap; x += pierGap) {
    ctx.fillRect(x - pierW / 2, deckBottom, pierW, baseY - deckBottom + 1);
    ctx.fillRect(x - capW / 2, deckBottom, capW, capH);
  }
  ctx.fillRect(0, deckY, tileW, deckH);

  ctx.fillStyle = COLORS.skylineRim;
  ctx.fillRect(0, deckY, tileW, Math.max(1, tileH * 0.006));

  // Six-car train with a rounded leading car and warm lit windows.
  const carW = tileW * 0.021;
  const gap = tileW * 0.0036;
  const cars = 6;
  const trainW = cars * carW + (cars - 1) * gap;
  const trainH = tileH * 0.074;
  const tx = tileW * 0.385;
  const ty = deckY - trainH;

  ctx.fillStyle = glowColor;
  ctx.beginPath();
  ctx.ellipse(tx + trainW * 0.5, ty + trainH * 0.55, trainW * 0.62, trainH * 0.95, 0, 0, TAU);
  ctx.fill();

  ctx.fillStyle = trainColor;
  for (let i = 0; i < cars; i += 1) {
    const x = tx + i * (carW + gap);
    const r = i === 0 ? carW * 0.44 : carW * 0.16;
    ctx.beginPath();
    ctx.roundRect(x, ty, carW, trainH, r);
    ctx.fill();
  }

  ctx.fillStyle = lightColor;
  const winH = Math.max(1, trainH * 0.24);
  const winY = ty + trainH * 0.3;
  for (let i = 0; i < cars; i += 1) {
    const x = tx + i * (carW + gap);
    const inset = carW * 0.14;
    const slot = (carW - inset * 2) / 3;
    for (let k = 0; k < 3; k += 1) {
      ctx.fillRect(x + inset + k * slot, winY, slot * 0.62, winH);
    }
  }

  ctx.fillStyle = COLORS.skylineRim;
  ctx.fillRect(tx + carW * 0.2, ty + Math.max(1, trainH * 0.1), trainW - carW * 0.4, Math.max(1, trainH * 0.085));

  // Headlight at the nose.
  ctx.fillStyle = lightColor;
  ctx.beginPath();
  ctx.arc(tx + carW * 0.16, ty + trainH * 0.68, Math.max(1, trainH * 0.075), 0, TAU);
  ctx.fill();
}

export class Backdrop {
  constructor(seed = PREVIEW.rngSeed) {
    this.seed = seed;
    this.width = 0;
    this.height = 0;
    this.scale = 1;
    this.horizonY = 0;
    this.sky = null;
    this.far = null;
    this.near = null;
    this.themeName = 'default';
    this.palette = { ...COLORS, ...(THEMES.default || {}) };
  }

  setTheme(name = 'default') {
    if (this.themeName === name && this.sky) return;
    this.themeName = name;
    this.palette = { ...COLORS, ...(THEMES[name] || THEMES.default || {}) };
    if (this.width > 0) this.resize(this.width, this.height, this.scale);
  }

  resize(width, height, scale) {
    this.width = width;
    this.height = height;
    this.scale = scale;
    this.horizonY = height * CAMERA.horizonY;
    this.sky = this.createSky();
    this.far = this.createSkyline(width * 1.28, height * 0.25, false);
    this.near = this.createSkyline(width * 1.42, height * 0.31, true);
  }

  draw(ctx, distance) {
    ctx.drawImage(this.sky.canvas, 0, 0, this.width, this.height);

    const far = this.far;
    const farOffset = mod(distance * this.width * 0.006, far.width);
    const farTop = this.horizonY + this.height * 0.034 - far.height;
    ctx.drawImage(far.canvas, -farOffset, farTop, far.width, far.height);
    if (far.width - farOffset < this.width) {
      ctx.drawImage(far.canvas, far.width - farOffset, farTop, far.width, far.height);
    }

    const near = this.near;
    const nearOffset = mod(distance * this.width * 0.0105, near.width);
    const nearTop = this.horizonY + this.height * 0.058 - near.height;
    ctx.drawImage(near.canvas, -nearOffset, nearTop, near.width, near.height);
    if (near.width - nearOffset < this.width) {
      ctx.drawImage(near.canvas, near.width - nearOffset, nearTop, near.width, near.height);
    }
  }

  createSky() {
    const COLORS = this.palette;
    _P = this.palette;
    const { width: W, height: H } = this;
    const layer = createLayer(W, H, this.scale);
    const { ctx } = layer;
    const horizon = this.horizonY;
    const rand = mulberry32(this.seed ^ 0xa341316c);

    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, COLORS.skyTop);
    sky.addColorStop(0.38, COLORS.skyMid);
    sky.addColorStop(0.7, COLORS.skyLow);
    sky.addColorStop(0.93, COLORS.skyHorizon);
    sky.addColorStop(1, '#ffd99b');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, horizon + 1);

    // Stars: faint pinpricks up high, plus a few brighter ones with a soft glint.
    const starCount = Math.max(46, Math.round(96 * (W / 450)));
    ctx.fillStyle = COLORS.star;
    for (let i = 0; i < starCount; i += 1) {
      const x = rand() * W;
      const y = rand() * horizon * 0.8;
      const radius = Math.max(0.4, (0.3 + rand() * 0.95) * (W / 450));
      const bright = rand();
      const fade = clamp01(1 - y / (horizon * 0.86));
      ctx.globalAlpha = (0.22 + bright * 0.66) * fade;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, TAU);
      ctx.fill();
      if (bright > 0.92 && y < horizon * 0.45) {
        const reach = radius * 3.2;
        ctx.globalAlpha *= 0.5;
        ctx.fillRect(x - reach, y - 0.35, reach * 2, 0.7);
        ctx.fillRect(x - 0.35, y - reach, 0.7, reach * 2);
      }
    }
    ctx.globalAlpha = 1;

    // Setting sun: broad glow, warm disc, then thin haze bands across its face.
    const sunX = W * 0.24;
    const sunY = horizon - H * 0.075;
    const sunR = W * 0.108;
    const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, W * 0.66);
    glow.addColorStop(0, 'rgba(255, 214, 142, 0.58)');
    glow.addColorStop(0.24, 'rgba(255, 170, 108, 0.3)');
    glow.addColorStop(0.56, 'rgba(255, 122, 112, 0.1)');
    glow.addColorStop(1, 'rgba(255, 122, 112, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(sunX, sunY, W * 0.66, 0, TAU);
    ctx.fill();

    const disc = ctx.createLinearGradient(0, sunY - sunR, 0, sunY + sunR * 0.4);
    disc.addColorStop(0, COLORS.sunHigh);
    disc.addColorStop(0.55, '#ffd28a');
    disc.addColorStop(1, COLORS.sunLow);
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, TAU);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 150, 112, 0.3)';
    ctx.fillRect(sunX - sunR, sunY + sunR * 0.06, sunR * 2, sunR * 0.1);
    ctx.fillStyle = 'rgba(255, 128, 104, 0.34)';
    ctx.fillRect(sunX - sunR, sunY + sunR * 0.32, sunR * 2, sunR * 0.14);
    ctx.fillStyle = 'rgba(255, 112, 100, 0.34)';
    ctx.fillRect(sunX - sunR, sunY + sunR * 0.62, sunR * 2, sunR * 0.22);
    ctx.restore();

    // Layered cloud banks drifting through the dusk colours.
    const clouds = [
      [0.56, 0.1, 0.185, 0.026, 0.4],
      [0.84, 0.15, 0.14, 0.02, 0.34],
      [0.385, 0.172, 0.115, 0.018, 0.3],
      [0.7, 0.238, 0.2, 0.026, 0.42],
      [0.17, 0.27, 0.16, 0.02, 0.38],
      [0.95, 0.29, 0.12, 0.018, 0.28],
    ];
    for (const [cx, cy, rx, ry, alpha] of clouds) {
      drawCloudBank(ctx, W * cx, H * cy, W * rx, H * ry, alpha);
    }

    drawBirds(ctx, W, H);

    const ground = ctx.createLinearGradient(0, horizon, 0, H);
    ground.addColorStop(0, COLORS.hazeTop);
    ground.addColorStop(0.045, COLORS.hazeMid);
    ground.addColorStop(0.14, COLORS.hazeDeep);
    ground.addColorStop(0.36, COLORS.hazeBottom);
    ground.addColorStop(1, '#050814');
    ctx.fillStyle = ground;
    ctx.fillRect(0, horizon, W, H - horizon);

    // Warm reflection of the sun smeared into the haze below the skyline.
    ctx.save();
    ctx.translate(sunX, horizon + H * 0.03);
    ctx.scale(1, 0.42);
    const bounce = ctx.createRadialGradient(0, 0, 0, 0, 0, W * 0.42);
    bounce.addColorStop(0, 'rgba(255, 200, 144, 0.44)');
    bounce.addColorStop(0.42, 'rgba(255, 152, 122, 0.16)');
    bounce.addColorStop(1, 'rgba(255, 152, 122, 0)');
    ctx.fillStyle = bounce;
    ctx.beginPath();
    ctx.arc(0, 0, W * 0.42, 0, TAU);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = 'rgba(255, 226, 172, 0.24)';
    ctx.fillRect(0, horizon - 1, W, 1.5);

    return layer;
  }

  createSkyline(tileW, tileH, near) {
    const COLORS = this.palette;
    _P = this.palette;
    const layer = createLayer(tileW, tileH, this.scale);
    const { ctx } = layer;
    const color = near ? COLORS.skylineNear : COLORS.skylineFar;
    const windowColor = near ? COLORS.skylineNearWindow : COLORS.skylineFarWindow;
    const rand = mulberry32(this.seed ^ (near ? 0x2f6e2b1 : 0x51f15e));
    const baseY = tileH - 1;

    const keepLow = near
      ? [[0.22, 0.085], [0.49, 0.06], [0.82, 0.055]]
      : [[0.23, 0.06], [0.72, 0.085], [0.45, 0.13]];

    let x = 0;
    while (x < tileW - 1) {
      const width = tileW * (near ? 0.055 + rand() * 0.075 : 0.045 + rand() * 0.07);
      const w = Math.min(width, tileW - x);
      if (w < tileW * 0.018) break;

      let h = tileH * (near ? 0.18 + rand() * 0.34 : 0.18 + rand() * 0.38);
      const center = (x + w / 2) / tileW;
      for (const [landmarkX, half] of keepLow) {
        if (center + w / tileW / 2 > landmarkX - half && center - w / tileW / 2 < landmarkX + half) {
          h = Math.min(h, tileH * (0.16 + rand() * 0.15));
        }
      }

      drawBuilding(ctx, x, baseY, w, h, tileW, tileH, rand, color, windowColor, near);
      x += w + tileW * (rand() < 0.25 ? 0.012 : 0.002);
    }

    ctx.fillStyle = color;
    ctx.fillRect(0, baseY - tileH * 0.028, tileW, tileH * 0.028 + 1);

    if (near) {
      drawQutubRooftops(ctx, tileW, baseY, tileH, color);
      drawIndiaGate(ctx, tileW * 0.22, baseY, tileH * 0.66, color, windowColor);
      drawTree(ctx, tileW * 0.37, baseY, tileH * 0.3, color, rand);
      drawTree(ctx, tileW * 0.47, baseY, tileH * 0.34, color, rand);
      drawAutoRickshaw(ctx, tileW * 0.545, baseY, tileW, color, windowColor);
      drawPeople(ctx, tileW * 0.62, baseY, tileW, color);
      drawStreetLamp(ctx, tileW * 0.705, baseY, tileH, color, 'rgba(255, 196, 108, 0.28)');
      drawTree(ctx, tileW * 0.91, baseY, tileH * 0.27, color, rand);
      drawStreetLamp(ctx, tileW * 0.145, baseY, tileH, color, 'rgba(255, 196, 108, 0.28)');
    } else {
      drawMetroLine(
        ctx,
        tileW,
        tileH,
        baseY,
        COLORS.skylineMetro,
        COLORS.skylineTrain,
        COLORS.skylineTrainWindow,
        'rgba(255, 220, 164, 0.16)',
      );
      drawQutubTower(ctx, tileW * 0.23, baseY, tileH, color);
      drawDomeTomb(ctx, tileW * 0.72, baseY, tileH, color, windowColor);
    }

    // Let the skyline bases dissolve into the horizon haze instead of ending on a hard line.
    const fade = ctx.createLinearGradient(0, tileH * 0.72, 0, tileH);
    fade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    fade.addColorStop(0.5, 'rgba(0, 0, 0, 0.34)');
    fade.addColorStop(0.85, 'rgba(0, 0, 0, 0.78)');
    fade.addColorStop(1, 'rgba(0, 0, 0, 1)');
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = fade;
    ctx.fillRect(0, tileH * 0.72, tileW, tileH * 0.28 + 2);
    ctx.globalCompositeOperation = 'source-over';

    return layer;
  }
}

function drawQutubRooftops(ctx, tileW, baseY, tileH, color) {
  ctx.fillStyle = color;
  const cx = tileW * 0.84;
  const w = tileH * 0.5;
  ctx.fillRect(cx - w * 0.42, baseY - tileH * 0.2, w * 0.84, tileH * 0.2 + 1);
  const domeR = w * 0.26;
  ctx.beginPath();
  ctx.ellipse(cx, baseY - tileH * 0.2, domeR, domeR * 0.85, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillRect(cx - 1, baseY - tileH * 0.2 - domeR * 0.85 - tileH * 0.035, 2, tileH * 0.04);
}
