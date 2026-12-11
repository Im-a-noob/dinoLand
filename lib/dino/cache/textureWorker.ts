import { assetCacheTelemetry } from './idbTextureCache';

/**
 * Off-Thread Procedural PBR Texture Synthesis Web Worker Pool
 *
 * Moves heavy Voronoi + fBm + Sobel normal + ORM channel-packing loops off the
 * main thread into a lightweight pool of up to 2 Blob Web Workers with zero-copy
 * ArrayBuffer transfers. Falls back transparently to async main-thread execution
 * if Workers are unavailable in the current environment.
 */

export type WorldBakeKind =
  | 'terrain'
  | 'water'
  | 'bark'
  | 'palm_bark'
  | 'leaf'
  | 'rock';

export interface WorldBakeResult {
  size: number;
  albedo?: Uint8ClampedArray;
  normal?: Uint8ClampedArray;
  /** Packed ORM linear map: R = AO/Cavity, G = Roughness, B = Metalness/Mask, A = 255 */
  orm?: Uint8ClampedArray;
}

export interface SkinBakeRequest {
  size: number;
  pattern: string;
  primaryRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  accentRgb: [number, number, number];
  bellyRgb: [number, number, number];
  darkRgb: [number, number, number];
  dirtRgb: [number, number, number];
  mossRgb: [number, number, number];
  wearRgb: [number, number, number];
  dirtWeight: number;
  mossWeight: number;
  erosionWeight: number;
  baseRoughness: number;
  isConstruct: boolean;
  isHero: boolean;
  inWater: boolean;
  blockoutStage: boolean;
}

export interface SkinBakeResult {
  size: number;
  albedo: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  /** Packed ORM linear map: R = Cavity AO, G = Roughness, B = Micro-Mask, A = 255 */
  orm: Uint8ClampedArray;
}

// Self-contained Worker script string (Next.js / Turbopack / Webpack safe with zero bundler URL issues)
const WORKER_SOURCE = /* js */ `
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function clamp255(v) { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  var t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}
function hash2D(ix, iy, seed) {
  var n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}
function valueNoise2D(x, y, seed) {
  var ix = Math.floor(x), iy = Math.floor(y);
  var fx = x - ix, fy = y - iy;
  var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  var a = hash2D(ix, iy, seed), b = hash2D(ix + 1, iy, seed);
  var c = hash2D(ix, iy + 1, seed), d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function fbm2D(x, y, seed, octaves) {
  var sum = 0, amp = 0.54, freq = 1, norm = 0;
  for (var i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 19.3) * amp;
    norm += amp; freq *= 2.05; amp *= 0.48;
  }
  return sum / norm;
}
function periodicNoise(u, v, period, seed) {
  var x = (((u % 1) + 1) % 1) * period;
  var y = (((v % 1) + 1) % 1) * period;
  var ix = Math.floor(x), iy = Math.floor(y);
  var fx = x - ix, fy = y - iy;
  var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  var x1 = (ix + 1) % period, y1 = (iy + 1) % period;
  var a = hash2D(ix, iy, seed), b = hash2D(x1, iy, seed);
  var c = hash2D(ix, y1, seed), d = hash2D(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}
function periodicFbm(u, v, basePeriod, seed, octaves) {
  var sum = 0, amp = 0.55, norm = 0, p = basePeriod;
  for (var i = 0; i < octaves; i++) {
    sum += periodicNoise(u, v, p, seed + i * 23.1) * amp;
    norm += amp; p *= 2; amp *= 0.48;
  }
  return sum / norm;
}
function buildSobelNormal(heightBuf, size, strength) {
  var out = new Uint8ClampedArray(size * size * 4);
  for (var py = 0; py < size; py++) {
    var ym = (py - 1 + size) % size;
    var yp = (py + 1) % size;
    for (var px = 0; px < size; px++) {
      var xm = (px - 1 + size) % size;
      var xp = (px + 1) % size;
      var tl = heightBuf[ym * size + xm], tc = heightBuf[ym * size + px], tr = heightBuf[ym * size + xp];
      var ml = heightBuf[py * size + xm], mr = heightBuf[py * size + xp];
      var bl = heightBuf[yp * size + xm], bc = heightBuf[yp * size + px], br = heightBuf[yp * size + xp];
      var dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      var dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
      var invLen = 1 / Math.hypot(dx, dy, 1.0);
      var idx4 = (py * size + px) * 4;
      out[idx4] = clamp255((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx4 + 1] = clamp255((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx4 + 2] = clamp255((invLen * 0.5 + 0.5) * 255);
      out[idx4 + 3] = 255;
    }
  }
  return out;
}

function createVoronoi(cells, jitter, seed, stagger) {
  var ptsX = new Float32Array(cells * cells);
  var ptsY = new Float32Array(cells * cells);
  for (var cy = 0; cy < cells; cy++) {
    for (var cx = 0; cx < cells; cx++) {
      var idx = cy * cells + cx;
      var hx = hash2D(cx, cy, seed);
      var hy = hash2D(cx, cy, seed + 37.1);
      ptsX[idx] = (cx + 0.5 + (cy & 1) * stagger + (hx - 0.5) * jitter) % cells;
      ptsY[idx] = cy + 0.5 + (hy - 0.5) * jitter;
    }
  }
  return { cells: cells, ptsX: ptsX, ptsY: ptsY };
}
var GRID_LARGE = createVoronoi(22, 0.72, 11.3, 0.4);
var GRID_FINE = createVoronoi(42, 0.78, 59.7, 0.35);

function sampleVoronoi(u, v, grid) {
  var cells = grid.cells, ptsX = grid.ptsX, ptsY = grid.ptsY;
  var gx = (((u % 1) + 1) % 1) * cells;
  var gy = (((v % 1) + 1) % 1) * cells;
  var ix = Math.floor(gx), iy = Math.floor(gy);
  var d1 = 999, d2 = 999, bestId = 0;
  for (var oy = -1; oy <= 1; oy++) {
    var cy = (iy + oy + cells) % cells;
    for (var ox = -1; ox <= 1; ox++) {
      var cx = (ix + ox + cells) % cells;
      var idx = cy * cells + cx;
      var px = ptsX[idx], py = ptsY[idx];
      var dx = px - gx, dy = py - gy;
      if (dx > cells * 0.5) dx -= cells;
      if (dx < -cells * 0.5) dx += cells;
      if (dy > cells * 0.5) dy -= cells;
      if (dy < -cells * 0.5) dy += cells;
      var d = Math.hypot(dx, dy);
      if (d < d1) { d2 = d1; d1 = d; bestId = idx; }
      else if (d < d2) { d2 = d; }
    }
  }
  return { edge: d2 - d1, cellId: bestId };
}

function bakeWorld(kind, size) {
  var count = size * size;
  if (kind === 'terrain') {
    var h = new Float32Array(count);
    var orm = new Uint8ClampedArray(count * 4);
    for (var py = 0; py < size; py++) {
      var v = py / size;
      for (var px = 0; px < size; px++) {
        var u = px / size;
        var macro = periodicFbm(u, v, 6, 13.7, 3);
        var pebble = periodicFbm(u, v, 24, 57.3, 2);
        var hv = macro * 0.65 + pebble * 0.35;
        var i = py * size + px;
        h[i] = hv;
        var ao = clamp255(clamp(0.76 + hv * 0.24, 0.55, 1.0) * 255);
        var rough = clamp255(clamp(0.76 + (1 - hv) * 0.2, 0.58, 0.96) * 255);
        var idx4 = i * 4;
        orm[idx4] = ao; orm[idx4 + 1] = rough; orm[idx4 + 2] = 6; orm[idx4 + 3] = 255;
      }
    }
    return { size: size, normal: buildSobelNormal(h, size, 2.8), orm: orm };
  }
  if (kind === 'water') {
    var h = new Float32Array(count);
    for (var py = 0; py < size; py++) {
      var v = py / size;
      for (var px = 0; px < size; px++) {
        var u = px / size;
        var w1 = Math.sin((u * 3 + v * 2) * Math.PI * 2) * 0.22;
        var w2 = Math.cos((u * 5 - v * 4) * Math.PI * 2) * 0.16;
        var f = periodicFbm(u, v, 8, 99.4, 3) * 0.62;
        h[py * size + px] = clamp(0.5 + w1 + w2 + (f - 0.5) * 0.9, 0, 1);
      }
    }
    return { size: size, normal: buildSobelNormal(h, size, 3.2) };
  }
  if (kind === 'bark') {
    var h = new Float32Array(count);
    var orm = new Uint8ClampedArray(count * 4);
    for (var py = 0; py < size; py++) {
      var v = py / size;
      for (var px = 0; px < size; px++) {
        var u = px / size;
        var furrow = Math.sin(u * Math.PI * 2 * 10 + periodicNoise(u, v, 4, 5.1) * 2.2) * 0.5 + 0.5;
        var flake = periodicFbm(u, v, 8, 17.8, 3);
        var hv = furrow * 0.58 + flake * 0.42;
        var i = py * size + px;
        h[i] = hv;
        var idx4 = i * 4;
        orm[idx4] = clamp255(clamp(0.62 + hv * 0.38, 0.48, 1.0) * 255);
        orm[idx4 + 1] = clamp255(clamp(0.78 + (1 - hv) * 0.2, 0.66, 0.98) * 255);
        orm[idx4 + 2] = 6;
        orm[idx4 + 3] = 255;
      }
    }
    return { size: size, normal: buildSobelNormal(h, size, 3.6), orm: orm };
  }
  if (kind === 'palm_bark') {
    var h = new Float32Array(count);
    var alb = new Uint8ClampedArray(count * 4);
    for (var py = 0; py < size; py++) {
      var v = py / size;
      for (var px = 0; px < size; px++) {
        var u = px / size;
        var ringWave = (v * 10 + periodicNoise(u, v, 4, 41.2) * 0.35) % 1;
        var scarRidge = Math.pow(ringWave, 0.55) * (1 - Math.pow(ringWave, 6));
        var fiber = periodicFbm(u * 2, v, 12, 77.1, 2);
        var hv = clamp(scarRidge * 0.68 + fiber * 0.32, 0, 1);
        var i = py * size + px;
        h[i] = hv;
        var baseLum = 0.58 + hv * 0.36;
        var darkRing = ringWave > 0.84 ? 0.68 : 1.0;
        var idx4 = i * 4;
        alb[idx4] = clamp255(168 * baseLum * darkRing);
        alb[idx4 + 1] = clamp255(138 * baseLum * darkRing);
        alb[idx4 + 2] = clamp255(106 * baseLum * darkRing);
        alb[idx4 + 3] = 255;
      }
    }
    return { size: size, albedo: alb, normal: buildSobelNormal(h, size, 4.2) };
  }
  if (kind === 'leaf') {
    var h = new Float32Array(count);
    for (var py = 0; py < size; py++) {
      var v = py / size;
      for (var px = 0; px < size; px++) {
        var u = px / size;
        var midrib = Math.exp(-Math.pow((u - 0.5) * 14, 2));
        var ribWave = Math.sin((v * 14 + Math.abs(u - 0.5) * 8) * Math.PI * 2) * 0.5 + 0.5;
        var micro = periodicFbm(u, v, 12, 31.4, 2);
        h[py * size + px] = clamp(midrib * 0.4 + ribWave * 0.32 + micro * 0.28, 0, 1);
      }
    }
    return { size: size, normal: buildSobelNormal(h, size, 2.4) };
  }
  // rock
  var h = new Float32Array(count);
  var alb = new Uint8ClampedArray(count * 4);
  var orm = new Uint8ClampedArray(count * 4);
  for (var py = 0; py < size; py++) {
    var v = py / size;
    for (var px = 0; px < size; px++) {
      var u = px / size;
      var warp = periodicNoise(u, v, 4, 62.3) * 0.18;
      var strata = Math.sin((v * 7 + warp * 4) * Math.PI * 2) * 0.5 + 0.5;
      var macroChip = periodicFbm(u + warp * 0.3, v, 8, 88.1, 3);
      var microGrain = periodicFbm(u, v, 28, 141.7, 2);
      var crackField = Math.abs(periodicFbm(u, v, 6, 203.9, 3) - 0.5);
      var crackMask = clamp(1 - crackField * 15, 0, 1);
      var fleck = hash2D(px, py, 91.2) > 0.93 ? 0.12 : 0;
      var hv = clamp(strata * 0.26 + macroChip * 0.5 + microGrain * 0.24 - crackMask * 0.36, 0, 1);
      var i = py * size + px;
      h[i] = hv;
      var tone = clamp(0.72 + hv * 0.26 - crackMask * 0.32 + fleck, 0.36, 1.0);
      var warmTint = (macroChip - 0.5) * 14;
      var idx4 = i * 4;
      alb[idx4] = clamp255(234 * tone + warmTint);
      alb[idx4 + 1] = clamp255(232 * tone + warmTint * 0.5);
      alb[idx4 + 2] = clamp255(227 * tone - warmTint * 0.6);
      alb[idx4 + 3] = 255;
      var ao = clamp255(clamp(0.55 + hv * 0.45 - crackMask * 0.28, 0.25, 1.0) * 255);
      var rough = clamp255(clamp(0.58 + (1 - hv) * 0.34 + crackMask * 0.14 - fleck * 0.8, 0.38, 0.96) * 255);
      orm[idx4] = ao; orm[idx4 + 1] = rough; orm[idx4 + 2] = 12; orm[idx4 + 3] = 255;
    }
  }
  return { size: size, albedo: alb, normal: buildSobelNormal(h, size, 3.8), orm: orm };
}

function bakeSkin(req) {
  var size = req.size;
  var count = size * size;
  var alb = new Uint8ClampedArray(count * 4);
  var orm = new Uint8ClampedArray(count * 4);
  var heightBuf = new Float32Array(count);

  var cPrim = req.primaryRgb, cSec = req.secondaryRgb, cAcc = req.accentRgb;
  var cBel = req.bellyRgb, cDark = req.darkRgb;
  var cDirt = req.dirtRgb, cMoss = req.mossRgb, cWear = req.wearRgb;
  var pattern = req.pattern;
  var isConstruct = req.isConstruct, isHero = req.isHero, inWater = req.inWater;
  var baseRough = req.baseRoughness;
  var dirtW = req.dirtWeight, mossW = req.mossWeight, erosW = req.erosionWeight;
  var isBlockout = req.blockoutStage;

  for (var py = 0; py < size; py++) {
    var v = py / size;
    for (var px = 0; px < size; px++) {
      var u = px / size;
      var dorsalDist = Math.abs(u - 0.5) * 2;
      var bellyMask = smoothstep(0.55, 0.16, dorsalDist);
      var dorsalMask = smoothstep(0.68, 0.96, dorsalDist);
      var flankMask = clamp(1 - bellyMask - dorsalMask * 0.7, 0, 1);

      var warpN = fbm2D(u * 6.5, v * 6.5, 13.4, 3);
      var fineN = fbm2D(u * 26.0, v * 26.0, 91.7, 2);

      var vLarge = sampleVoronoi(u, v, GRID_LARGE);
      var vFine = sampleVoronoi(u, v, GRID_FINE);
      var domeLarge = smoothstep(0.03, 0.24, vLarge.edge);
      var domeFine = smoothstep(0.02, 0.2, vFine.edge);
      var cellTint = (hash2D(vLarge.cellId, 3, 29.1) - 0.5) * 0.16;

      var scaleMask = lerp(domeFine, domeLarge, dorsalMask * 0.85 + 0.15);
      var scuteGroove = 1 - scaleMask;

      var bellyRow = Math.sin(v * Math.PI * 36) * 0.5 + 0.5;
      var bellyPlate = smoothstep(0.14, 0.42, bellyRow);
      var organicHeight = lerp(scaleMask, bellyPlate, bellyMask * 0.82);

      var foldNoise = Math.sin(v * Math.PI * 12 + warpN * 2.8) * 0.5 + 0.5;
      var skinFold = smoothstep(0.62, 0.96, foldNoise) * flankMask * 0.18;

      var r = lerp(cPrim[0], cSec[0], warpN * 0.45);
      var g = lerp(cPrim[1], cSec[1], warpN * 0.45);
      var b = lerp(cPrim[2], cSec[2], warpN * 0.45);

      var patternMask = 0, accentMask = 0;
      if (pattern === 'stripes') {
        var band = Math.sin((v * 9.5 + warpN * 1.15) * Math.PI * 2);
        patternMask = smoothstep(0.12, 0.62, band) * (1 - bellyMask * 0.88);
        accentMask = smoothstep(0.75, 0.96, band) * dorsalMask;
      } else if (pattern === 'spots') {
        var sp = fbm2D(u * 14 + warpN, v * 14 - warpN, 41.2, 2);
        patternMask = smoothstep(0.56, 0.72, sp) * (1 - bellyMask * 0.85);
        accentMask = smoothstep(0.74, 0.86, sp) * flankMask;
      } else if (pattern === 'ridge') {
        patternMask = dorsalMask * (0.65 + 0.35 * warpN);
        accentMask = smoothstep(0.84, 0.98, dorsalDist);
      } else if (pattern === 'web_grid') {
        var wx = Math.abs(((u * 14 + warpN * 0.12) % 1) - 0.5);
        var wy = Math.abs(((v * 14 + warpN * 0.12) % 1) - 0.5);
        var web = smoothstep(0.06, 0.015, Math.min(wx, wy));
        patternMask = web * 0.88;
        accentMask = smoothstep(0.86, 0.98, dorsalDist) * 0.65;
      } else if (pattern === 'arc_armor') {
        var pxTile = Math.abs(((u * 6) % 1) - 0.5);
        var pyTile = Math.abs(((v * 8) % 1) - 0.5);
        var seam = smoothstep(0.045, 0.012, Math.min(pxTile, pyTile));
        patternMask = seam * 0.82 + smoothstep(0.45, 0.7, dorsalDist) * 0.35;
        accentMask = smoothstep(0.85, 0.97, dorsalDist) * 0.8;
      } else if (pattern === 'symbiote_veins' || pattern === 'gamma_surge') {
        var veinField = Math.abs(fbm2D(u * 12, v * 12, 77.7, 3) - 0.5);
        var vein = smoothstep(0.06, 0.01, veinField);
        patternMask = vein * 0.65;
        accentMask = vein * (0.45 + dorsalMask * 0.55);
      } else if (pattern === 'vibranium_weave' || pattern === 'star_shield') {
        var diag = Math.sin((u + v) * Math.PI * 24) * Math.sin((u - v) * Math.PI * 24);
        patternMask = smoothstep(0.2, 0.75, diag) * 0.55;
        accentMask = smoothstep(0.8, 0.95, dorsalDist) * 0.7;
      } else {
        patternMask = smoothstep(0.45, 0.76, warpN) * (1 - bellyMask * 0.7);
        accentMask = dorsalMask * smoothstep(0.55, 0.85, fineN);
      }

      if (!isBlockout) {
        r = lerp(r, cSec[0], patternMask * 0.82);
        g = lerp(g, cSec[1], patternMask * 0.82);
        b = lerp(b, cSec[2], patternMask * 0.82);
        r = lerp(r, cAcc[0], accentMask * 0.86);
        g = lerp(g, cAcc[1], accentMask * 0.86);
        b = lerp(b, cAcc[2], accentMask * 0.86);
      }

      r = lerp(r, cBel[0], bellyMask * 0.92);
      g = lerp(g, cBel[1], bellyMask * 0.92);
      b = lerp(b, cBel[2], bellyMask * 0.92);

      var shadeMult = 1 + cellTint * (1 - bellyMask * 0.6) - scuteGroove * (isHero ? 0.14 : 0.28) - skinFold * 0.25;
      r *= shadeMult; g *= shadeMult; b *= shadeMult;

      var dirtMask = clamp(bellyMask * 0.65 + (1 - dorsalMask) * 0.35, 0, 1) * smoothstep(0.35, 0.85, warpN) * dirtW;
      var mossMask = dorsalMask * smoothstep(0.42, 0.84, fbm2D(u * 10, v * 10, 123.5, 2)) * mossW;
      var erosMask = smoothstep(0.62, 0.92, fineN) * erosW * (0.45 + dorsalMask * 0.55);

      r = lerp(r, cDirt[0], dirtMask * 0.52);
      g = lerp(g, cDirt[1], dirtMask * 0.52);
      b = lerp(b, cDirt[2], dirtMask * 0.52);

      r = lerp(r, cMoss[0], mossMask * 0.55);
      g = lerp(g, cMoss[1], mossMask * 0.55);
      b = lerp(b, cMoss[2], mossMask * 0.55);

      r = lerp(r, cWear[0], erosMask * 0.4);
      g = lerp(g, cWear[1], erosMask * 0.4);
      b = lerp(b, cWear[2], erosMask * 0.4);

      if (inWater) { r *= 0.82; g *= 0.84; b *= 0.88; }

      var i = py * size + px;
      var idx4 = i * 4;
      alb[idx4] = clamp255(r);
      alb[idx4 + 1] = clamp255(g);
      alb[idx4 + 2] = clamp255(b);
      alb[idx4 + 3] = 255;

      var hVal = clamp(organicHeight * 0.72 + fineN * 0.18 + (isConstruct ? 0.05 : -skinFold * 0.35) - erosMask * 0.18, 0, 1);
      heightBuf[i] = hVal;

      // Packed ORM linear map: R = Cavity AO, G = Roughness, B = Metalness/Mask, A = 255
      var cavityVal = clamp(0.46 + organicHeight * 0.54 - skinFold * 0.38 - dirtMask * 0.15, 0.24, 1.0);
      var roughVal = clamp(
        baseRough + scuteGroove * 0.22 + dirtMask * 0.24 + mossMask * 0.18 - (inWater ? 0.36 : 0) - dorsalMask * 0.06,
        inWater ? 0.12 : 0.22,
        0.96
      );
      orm[idx4] = clamp255(cavityVal * 255);
      orm[idx4 + 1] = clamp255(roughVal * 255);
      orm[idx4 + 2] = clamp255((isConstruct ? 0.65 : isHero ? 0.35 : 0.08) * 255);
      orm[idx4 + 3] = 255;
    }
  }

  var normal = buildSobelNormal(heightBuf, size, isHero ? 2.2 : 3.4);
  return { size: size, albedo: alb, normal: normal, orm: orm };
}

self.onmessage = function(e) {
  var msg = e.data;
  try {
    if (msg.type === 'world') {
      var res = bakeWorld(msg.kind, msg.size);
      var transfers = [];
      if (res.albedo) transfers.push(res.albedo.buffer);
      if (res.normal) transfers.push(res.normal.buffer);
      if (res.orm) transfers.push(res.orm.buffer);
      self.postMessage({ id: msg.id, ok: true, result: res }, transfers);
    } else if (msg.type === 'skin') {
      var res = bakeSkin(msg.req);
      self.postMessage(
        { id: msg.id, ok: true, result: res },
        [res.albedo.buffer, res.normal.buffer, res.orm.buffer]
      );
    }
  } catch (err) {
    self.postMessage({ id: msg.id, ok: false, error: String(err) });
  }
};
`;

interface PendingJob<T> {
  id: number;
  payload: unknown;
  resolve: (val: T) => void;
  reject: (err: unknown) => void;
}

class TextureWorkerPool {
  private workers: Worker[] = [];
  private busy = new Set<Worker>();
  private inFlight = new Map<
    number,
    {
      worker: Worker;
      resolve: (val: unknown) => void;
      reject: (err: unknown) => void;
    }
  >();
  private queue: PendingJob<unknown>[] = [];
  private nextId = 1;
  private workerUrl: string | null = null;
  private initialized = false;
  private supported = true;

  private ensureInitialized(): boolean {
    if (this.initialized) return this.supported;
    this.initialized = true;

    if (
      typeof window === 'undefined' ||
      typeof Worker === 'undefined' ||
      typeof Blob === 'undefined' ||
      typeof URL === 'undefined'
    ) {
      this.supported = false;
      return false;
    }

    try {
      const blob = new Blob([WORKER_SOURCE], {
        type: 'application/javascript',
      });
      this.workerUrl = URL.createObjectURL(blob);
      const count = Math.min(
        2,
        Math.max(1, (navigator.hardwareConcurrency || 2) > 2 ? 2 : 1),
      );
      for (let i = 0; i < count; i++) {
        const w = new Worker(this.workerUrl);
        w.onmessage = (e: MessageEvent) => {
          const { id, ok, result, error } = e.data as {
            id: number;
            ok: boolean;
            result?: unknown;
            error?: string;
          };
          const job = this.inFlight.get(id);
          if (job) {
            this.inFlight.delete(id);
            this.busy.delete(job.worker);
            assetCacheTelemetry.activeWorkerJobs = Math.max(
              0,
              this.inFlight.size + this.queue.length,
            );
            if (ok) {
              job.resolve(result);
            } else {
              job.reject(new Error(error || 'Texture worker error'));
            }
            this.pump();
          }
        };
        w.onerror = () => {
          this.busy.delete(w);
          this.pump();
        };
        this.workers.push(w);
      }
      this.supported = this.workers.length > 0;
    } catch {
      this.supported = false;
    }
    return this.supported;
  }

  private pump(): void {
    if (this.queue.length === 0) return;
    for (let i = 0; i < this.workers.length; i++) {
      const w = this.workers[i];
      if (this.busy.has(w)) continue;
      const next = this.queue.shift();
      if (!next) break;
      this.busy.add(w);
      this.inFlight.set(next.id, {
        worker: w,
        resolve: next.resolve,
        reject: next.reject,
      });
      assetCacheTelemetry.activeWorkerJobs =
        this.inFlight.size + this.queue.length;
      w.postMessage(next.payload);
    }
  }

  public isAvailable(): boolean {
    return this.ensureInitialized();
  }

  public bakeWorldTextures(
    kind: WorldBakeKind,
    size: number,
  ): Promise<WorldBakeResult | null> {
    if (!this.ensureInitialized()) return Promise.resolve(null);
    assetCacheTelemetry.workerBakes++;
    return new Promise<WorldBakeResult | null>((resolve) => {
      const id = this.nextId++;
      this.queue.push({
        id,
        payload: { id, type: 'world', kind, size },
        resolve: (val) => resolve(val as WorldBakeResult),
        reject: () => resolve(null),
      });
      assetCacheTelemetry.activeWorkerJobs =
        this.inFlight.size + this.queue.length;
      this.pump();
    });
  }

  public bakeSkinTextures(req: SkinBakeRequest): Promise<SkinBakeResult | null> {
    if (!this.ensureInitialized()) return Promise.resolve(null);
    assetCacheTelemetry.workerBakes++;
    return new Promise<SkinBakeResult | null>((resolve) => {
      const id = this.nextId++;
      this.queue.push({
        id,
        payload: { id, type: 'skin', req },
        resolve: (val) => resolve(val as SkinBakeResult),
        reject: () => resolve(null),
      });
      assetCacheTelemetry.activeWorkerJobs =
        this.inFlight.size + this.queue.length;
      this.pump();
    });
  }

  public dispose(): void {
    this.workers.forEach((w) => w.terminate());
    this.workers = [];
    this.busy.clear();
    this.inFlight.clear();
    this.queue.length = 0;
    assetCacheTelemetry.activeWorkerJobs = 0;
    if (this.workerUrl) {
      URL.revokeObjectURL(this.workerUrl);
      this.workerUrl = null;
    }
    this.initialized = false;
  }
}

export const textureWorkerPool = new TextureWorkerPool();
