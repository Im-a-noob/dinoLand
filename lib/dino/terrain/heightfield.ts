import * as THREE from 'three';
import type { BiomeZoneId } from '../types';
import {
  DEFAULT_ISLAND_CONFIG,
  DEFAULT_ISLAND_SEED,
  ISLAND_RADIUS,
  type IslandBridgeLandmark,
  type IslandMapConfig,
  type IslandMudpoolLandmark,
  type IslandPlateauLandmark,
  type IslandPresetId,
  type IslandWaterfallLandmark,
  LAGOON_CENTER,
  NEST_SPAWN_POS,
  RIDGE_CENTER,
  WATER_LEVEL,
} from './terrainTypes';

export interface ActiveIslandLayout {
  config: IslandMapConfig;
  nestPos: { x: number; z: number };
  lagoonCenter: { x: number; z: number };
  ridgeCenter: { x: number; z: number };
  bluffCenter: { x: number; z: number };
  extraHills: Array<{ x: number; z: number; radius: number; height: number }>;
  shrineSpots: Array<[number, number, number]>;
  plateau: IslandPlateauLandmark;
  waterfall: IslandWaterfallLandmark;
  mudpools: Array<{ x: number; z: number; radius: number; rot: number }>;
  bridge: IslandBridgeLandmark;
  noiseOffsetX: number;
  noiseOffsetZ: number;
  coastPhaseA: number;
  coastPhaseB: number;
  coastPhaseC: number;
  coastAmpScale: number;
  ridgeHeightScale: number;
  lagoonRadiusScale: number;
  riverOffset: number;
  riverAmp: number;
}

function createSeededRand(seed: number): () => number {
  let s = Math.abs(Math.floor(seed)) % 2147483647;
  if (s <= 0) s = DEFAULT_ISLAND_SEED;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function rotatePoint(x: number, z: number, angle: number): { x: number; z: number } {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return {
    x: x * c - z * s,
    z: x * s + z * c,
  };
}

function normalizeConfig(partial?: Partial<IslandMapConfig>): IslandMapConfig {
  const rawSeed = partial?.seed ?? DEFAULT_ISLAND_SEED;
  const seed = Number.isFinite(rawSeed)
    ? Math.max(1, Math.min(2147483646, Math.round(Math.abs(rawSeed))))
    : DEFAULT_ISLAND_SEED;
  const preset: IslandPresetId =
    partial?.preset === 'archipelago' || partial?.preset === 'volcanic_basin'
      ? partial.preset
      : 'classic';
  return { seed, preset };
}

function computeRiverZForLayout(
  x: number,
  lagoonCenter: { x: number; z: number },
  riverSlope: number,
  riverOffset: number,
  riverAmp: number,
): number {
  return (
    lagoonCenter.z +
    (x - lagoonCenter.x) * riverSlope +
    Math.sin(x * 0.042 + riverOffset) * riverAmp
  );
}

export function isPointInRiverChannel(x: number, z: number): boolean {
  const layout = activeLayout;
  const riverRefX =
    layout.config.seed === DEFAULT_ISLAND_SEED && layout.config.preset === 'classic'
      ? x
      : (x - layout.lagoonCenter.x) + LAGOON_CENTER.x;
  const riverRefZ =
    layout.config.seed === DEFAULT_ISLAND_SEED && layout.config.preset === 'classic'
      ? z
      : (z - layout.lagoonCenter.z) + LAGOON_CENTER.z;
  if (riverRefX >= LAGOON_CENTER.x + 4 || riverRefX <= -192) return false;
  const riverZ = computeRiverZForLayout(
    riverRefX,
    LAGOON_CENTER,
    -0.55,
    layout.riverOffset,
    layout.riverAmp,
  );
  return Math.abs(riverRefZ - riverZ) < 9.5;
}

function buildIslandLayout(config: IslandMapConfig): ActiveIslandLayout {
  const isCanonicalClassic =
    config.seed === DEFAULT_ISLAND_SEED && config.preset === 'classic';
  const rand = createSeededRand(config.seed + (config.preset === 'archipelago' ? 7919 : config.preset === 'volcanic_basin' ? 15485 : 0));

  const rotAngle = isCanonicalClassic ? 0 : (rand() - 0.5) * Math.PI * 1.4;
  const nestPos = isCanonicalClassic
    ? { ...NEST_SPAWN_POS }
    : rotatePoint(NEST_SPAWN_POS.x + (rand() - 0.5) * 12, NEST_SPAWN_POS.z + (rand() - 0.5) * 12, rotAngle);
  const lagoonCenter = isCanonicalClassic
    ? { ...LAGOON_CENTER }
    : rotatePoint(LAGOON_CENTER.x + (rand() - 0.5) * 16, LAGOON_CENTER.z + (rand() - 0.5) * 16, rotAngle);
  const ridgeCenter = isCanonicalClassic
    ? { ...RIDGE_CENTER }
    : rotatePoint(RIDGE_CENTER.x + (rand() - 0.5) * 16, RIDGE_CENTER.z + (rand() - 0.5) * 16, rotAngle);
  const bluffCenter = isCanonicalClassic
    ? { x: -98, z: -68 }
    : rotatePoint(-98 + (rand() - 0.5) * 16, -68 + (rand() - 0.5) * 16, rotAngle);

  const canonicalShrines: Array<[number, number, number]> = [
    [44, 40, 2.5],
    [-34, 48, 1.5],
    [-76, -38, 4.4],
    [74, -52, 6.8],
  ];
  const shrineSpots: Array<[number, number, number]> = canonicalShrines.map(([sx, sz, sh]) => {
    if (isCanonicalClassic) return [sx, sz, sh];
    const pt = rotatePoint(sx, sz, rotAngle);
    return [pt.x, pt.z, sh];
  });

  const plateauBase = isCanonicalClassic
    ? { x: -22, z: -78, rampAngle: 1.32 }
    : (() => {
        const pt = rotatePoint(-22 + (rand() - 0.5) * 16, -78 + (rand() - 0.5) * 16, rotAngle);
        return { x: pt.x, z: pt.z, rampAngle: 1.32 + rotAngle };
      })();

  const plateau: IslandPlateauLandmark = {
    x: plateauBase.x,
    z: plateauBase.z,
    radius: config.preset === 'archipelago' ? 19.0 : 22.0,
    height: config.preset === 'volcanic_basin' ? 14.5 : 12.5,
    rampAngle: plateauBase.rampAngle,
  };

  // Waterfall pours off the northwest shoulder of Grand Mountain into a plunge pool
  const toLagoonAngle = Math.atan2(
    lagoonCenter.z - ridgeCenter.z,
    lagoonCenter.x - ridgeCenter.x,
  );
  const wfAngle = toLagoonAngle - 0.68;
  const wfDirX = Math.cos(wfAngle);
  const wfDirZ = Math.sin(wfAngle);
  const topX = ridgeCenter.x + wfDirX * 30;
  const topZ = ridgeCenter.z + wfDirZ * 30;
  const bottomX = ridgeCenter.x + wfDirX * 48;
  const bottomZ = ridgeCenter.z + wfDirZ * 48;

  const waterfall: IslandWaterfallLandmark = {
    topX,
    topY: config.preset === 'volcanic_basin' ? 23.0 : 19.5,
    topZ,
    bottomX,
    bottomY: WATER_LEVEL - 0.35,
    bottomZ,
    width: 7.4,
    facingAngle: Math.atan2(wfDirX, wfDirZ),
  };

  const extraHillDefs: Array<[number, number, number, number]> = [
    [-18, 128, 52, 22],
    [128, 44, 54, 25],
    [-132, 26, 48, 20],
    [18, -134, 50, 23],
    [98, 108, 44, 17],
    [-96, 104, 42, 16],
  ];
  const extraHills = extraHillDefs.map(([hx, hz, hr, hh]) => {
    const pt = isCanonicalClassic
      ? { x: hx, z: hz }
      : rotatePoint(hx + (rand() - 0.5) * 12, hz + (rand() - 0.5) * 12, rotAngle);
    return {
      x: pt.x,
      z: pt.z,
      radius: hr,
      height: hh * (config.preset === 'archipelago' ? 0.85 : config.preset === 'volcanic_basin' ? 1.18 : 1.0),
    };
  });

  const mudpoolOffsets: Array<[number, number, number]> = [
    [-6, 56, 6.2],
    [-58, -4, 5.4],
    [64, 14, 5.6],
    [-46, -86, 5.2],
  ];
  const mudpools = mudpoolOffsets.map(([mx, mz, mr], idx) => {
    const pt = isCanonicalClassic ? { x: mx, z: mz } : rotatePoint(mx, mz, rotAngle);
    return {
      x: pt.x,
      z: pt.z,
      radius: mr + (isCanonicalClassic ? 0 : rand() * 1.1),
      rot: isCanonicalClassic ? idx * 1.15 : rand() * Math.PI * 2,
    };
  });

  // River bridge: crosses the outflow channel west of the central lagoon
  const riverOffset = isCanonicalClassic ? 0 : rand() * Math.PI * 2;
  const riverAmp = config.preset === 'archipelago' ? 10.5 : 9.0;
  const bridgeLocalX = -76;
  const bridgeLocalZ = computeRiverZForLayout(
    bridgeLocalX,
    LAGOON_CENTER,
    -0.55,
    riverOffset,
    riverAmp,
  );
  const riverDzDx = -0.55 + 0.042 * riverAmp * Math.cos(bridgeLocalX * 0.042 + riverOffset);
  const bridgeWorld = isCanonicalClassic
    ? { x: bridgeLocalX, z: bridgeLocalZ }
    : rotatePoint(bridgeLocalX, bridgeLocalZ, rotAngle);
  // Span perpendicular to river tangent
  const riverAngle = Math.atan2(riverDzDx, 1);
  const bridgeRotY = -(riverAngle + Math.PI * 0.5) - rotAngle;

  const bridge: IslandBridgeLandmark = {
    x: bridgeWorld.x,
    y: 1.25,
    z: bridgeWorld.z,
    length: 18.5,
    width: 4.0,
    rotY: bridgeRotY,
  };

  return {
    config,
    nestPos,
    lagoonCenter,
    ridgeCenter,
    bluffCenter,
    extraHills,
    shrineSpots,
    plateau,
    waterfall,
    mudpools,
    bridge,
    noiseOffsetX: isCanonicalClassic ? 4.3 : (rand() - 0.5) * 40,
    noiseOffsetZ: isCanonicalClassic ? -2.1 : (rand() - 0.5) * 40,
    coastPhaseA: isCanonicalClassic ? 0.5 : rand() * Math.PI * 2,
    coastPhaseB: isCanonicalClassic ? -1.1 : rand() * Math.PI * 2,
    coastPhaseC: isCanonicalClassic ? 1.9 : rand() * Math.PI * 2,
    coastAmpScale:
      config.preset === 'archipelago'
        ? 1.85
        : config.preset === 'volcanic_basin'
          ? 0.72
          : 1.0,
    ridgeHeightScale:
      config.preset === 'volcanic_basin'
        ? 1.28
        : config.preset === 'archipelago'
          ? 0.85
          : 1.0,
    lagoonRadiusScale:
      config.preset === 'volcanic_basin'
        ? 1.18
        : config.preset === 'archipelago'
          ? 1.24
          : 1.0,
    riverOffset,
    riverAmp,
  };
}

let activeConfig: IslandMapConfig = { ...DEFAULT_ISLAND_CONFIG };
let activeLayout: ActiveIslandLayout = buildIslandLayout(activeConfig);

export function getIslandConfig(): IslandMapConfig {
  return { ...activeConfig };
}

export function setIslandConfig(partial: Partial<IslandMapConfig>): IslandMapConfig {
  activeConfig = normalizeConfig({ ...activeConfig, ...partial });
  activeLayout = buildIslandLayout(activeConfig);
  return { ...activeConfig };
}

export function getActiveIslandLayout(): ActiveIslandLayout {
  return activeLayout;
}

export function hash2(x: number, z: number): number {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

export function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm(x: number, z: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < 4; i++) {
    v += smoothNoise(x * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return v / norm;
}

export function getTerrainHeight(x: number, z: number): number {
  const layout = activeLayout;
  const dist = Math.hypot(x, z);
  const angle = Math.atan2(z, x);

  const coastMod =
    (Math.sin(angle * 3 + layout.coastPhaseA) * 7.8 +
      Math.cos(angle * 5 + layout.coastPhaseB) * 4.6 +
      Math.sin(angle * 2 - 0.8 + layout.coastPhaseA * 0.4) * 5.2 +
      Math.sin(angle * 7 + layout.coastPhaseC) * 2.4) *
    1.9 *
    layout.coastAmpScale;

  const effectiveRadius = ISLAND_RADIUS + coastMod;
  const edgeT = dist / effectiveRadius;

  let islandMask =
    edgeT >= 1.12
      ? 0
      : edgeT <= 0.72
        ? 1
        : 1 - THREE.MathUtils.smoothstep(edgeT, 0.72, 1.12);

  // Archipelago adds low sandy sea-stacks / outer reef islets around perimeter
  if (layout.config.preset === 'archipelago' && dist > 135 && dist < 224) {
    const isletSignal = fbm(x * 0.024 + layout.noiseOffsetX, z * 0.024 + layout.noiseOffsetZ);
    if (isletSignal > 0.62) {
      islandMask = Math.max(islandMask, THREE.MathUtils.smoothstep(isletSignal, 0.62, 0.78) * 0.65);
    }
  }

  const n = fbm(x * 0.0135 + layout.noiseOffsetX, z * 0.0135 + layout.noiseOffsetZ);
  const ridgeDetail =
    1.0 -
    Math.abs(
      smoothNoise(
        x * 0.032 - 1.7 + layout.noiseOffsetX * 0.3,
        z * 0.032 + 3.4 + layout.noiseOffsetZ * 0.3,
      ) *
        2 -
        1,
    );
  let h = (n * 7.2 + ridgeDetail * 1.6 + 1.1) * islandMask - (1 - islandMask) * 6.4;

  // Grand Summit Mountain (Basalt Ridge) — tall scenic alpine peak
  const ridgeDist = Math.hypot(x - layout.ridgeCenter.x, z - layout.ridgeCenter.z);
  if (ridgeDist < 92) {
    const t = 1 - ridgeDist / 92;
    const ridgeCrag =
      1.0 - Math.abs(smoothNoise(x * 0.05 + 2.2, z * 0.05 - 4.1) * 2 - 1);
    const ridgeHeight =
      Math.pow(t, 1.48) * (31.0 + ridgeCrag * 6.5) * layout.ridgeHeightScale;
    const maxCap = 35.0 * layout.ridgeHeightScale;
    const plateau = ridgeDist < 12 ? Math.min(ridgeHeight, maxCap) : ridgeHeight;
    h += plateau * islandMask;
  }

  // Mossy Twin Bluffs — tall emerald mountain massif
  const bluffDist = Math.hypot(x - layout.bluffCenter.x, z - layout.bluffCenter.z);
  if (bluffDist < 78) {
    const t = 1 - bluffDist / 78;
    const bluffCrag =
      1.0 - Math.abs(smoothNoise(x * 0.045 - 3.1, z * 0.045 + 1.5) * 2 - 1);
    h += Math.pow(t, 1.55) * (22.5 + bluffCrag * 4.5) * islandMask;
  }

  // Secondary Scenic Emerald Hills around the island perimeter
  for (let i = 0; i < layout.extraHills.length; i++) {
    const eh = layout.extraHills[i];
    const ehDist = Math.hypot(x - eh.x, z - eh.z);
    if (ehDist < eh.radius) {
      const t = 1 - ehDist / eh.radius;
      const crag =
        1.0 - Math.abs(smoothNoise(x * 0.04 + i * 2.1, z * 0.04 - i * 1.4) * 2 - 1);
      h += Math.pow(t, 1.62) * (eh.height + crag * 2.6) * islandMask;
    }
  }

  // Terraced Plateau with Walkable Ramp (Dino Simulator landmark mesa)
  {
    const pdx = x - layout.plateau.x;
    const pdz = z - layout.plateau.z;
    const pDist = Math.hypot(pdx, pdz);
    const outerR = layout.plateau.radius + 15.0;
    if (pDist < outerR) {
      const topR = layout.plateau.radius * 0.56;
      if (pDist <= topR) {
        h = THREE.MathUtils.lerp(h, layout.plateau.height, 0.92);
      } else {
        const slopeT = 1 - THREE.MathUtils.smoothstep(pDist, topR, outerR);
        // Subtle terraced rock step + generous walkable ramp corridor
        const angleToP = Math.atan2(pdz, pdx);
        const angleDiff = Math.abs(Math.atan2(Math.sin(angleToP - layout.plateau.rampAngle), Math.cos(angleToP - layout.plateau.rampAngle)));
        const rampMask = 1 - THREE.MathUtils.smoothstep(angleDiff, 0.25, 0.72);
        const terraced = Math.round(slopeT * 4) / 4;
        const blendedSlope = THREE.MathUtils.lerp(slopeT * 0.65 + terraced * 0.35, slopeT, rampMask);
        h = THREE.MathUtils.lerp(h, layout.plateau.height, blendedSlope * 0.9);
      }
    }
  }

  // Central Lagoon Basin
  const lagRadius = 46 * layout.lagoonRadiusScale;
  const lagDist = Math.hypot(
    (x - layout.lagoonCenter.x) * 0.92,
    (z - layout.lagoonCenter.z) * 1.08,
  );
  if (lagDist < lagRadius) {
    const basin = Math.cos((lagDist / lagRadius) * (Math.PI * 0.5));
    h -= basin * basin * 8.0;
  }

  // Outflow River Channel (invariant under canonical rotation using local basis)
  const riverRefX =
    layout.config.seed === DEFAULT_ISLAND_SEED && layout.config.preset === 'classic'
      ? x
      : (x - layout.lagoonCenter.x) + LAGOON_CENTER.x;
  const riverRefZ =
    layout.config.seed === DEFAULT_ISLAND_SEED && layout.config.preset === 'classic'
      ? z
      : (z - layout.lagoonCenter.z) + LAGOON_CENTER.z;
  const riverZ = computeRiverZForLayout(
    riverRefX,
    LAGOON_CENTER,
    -0.55,
    layout.riverOffset,
    layout.riverAmp,
  );
  if (riverRefX < LAGOON_CENTER.x + 4 && riverRefX > -192) {
    const rDist = Math.abs(riverRefZ - riverZ);
    if (rDist < 14.5) {
      const carve = Math.cos((rDist / 14.5) * (Math.PI * 0.5));
      h -= carve * carve * 4.8;
    }
  }

  // Waterfall Cliff Notch & Plunge Pool Basin
  {
    const wfTopDist = Math.hypot(x - layout.waterfall.topX, z - layout.waterfall.topZ);
    if (wfTopDist < 7.5) {
      const lipT = 1 - THREE.MathUtils.smoothstep(wfTopDist, 2.0, 7.5);
      h = THREE.MathUtils.lerp(h, layout.waterfall.topY, lipT * 0.72);
    }
    const wfPoolDist = Math.hypot(x - layout.waterfall.bottomX, z - layout.waterfall.bottomZ);
    if (wfPoolDist < 13.5) {
      const poolT = Math.cos((wfPoolDist / 13.5) * (Math.PI * 0.5));
      h -= poolT * poolT * 5.2;
      if (wfPoolDist < 6.2) {
        h = Math.min(h, WATER_LEVEL - 0.55);
      }
    }
  }

  // Mudpool Shallow Basins
  for (let i = 0; i < layout.mudpools.length; i++) {
    const mp = layout.mudpools[i];
    const md = Math.hypot(x - mp.x, z - mp.z);
    if (md < mp.radius + 2.6) {
      const mt = 1 - THREE.MathUtils.smoothstep(md, mp.radius * 0.55, mp.radius + 2.6);
      h = THREE.MathUtils.lerp(h, Math.max(0.22, h - 0.52), mt);
    }
  }

  // Scenic Nest Overlook Terrace (elevated clearing looking toward valley & lagoon)
  const nestDist = Math.hypot(x - layout.nestPos.x, z - layout.nestPos.z);
  if (nestDist < 18.0) {
    const flatT = 1 - THREE.MathUtils.smoothstep(nestDist, 6.5, 18.0);
    h = THREE.MathUtils.lerp(h, 3.1, flatT * 0.86);
  }

  // Gentle natural clearing terraces under the 4 Primal Shrines so altars seat level
  for (let i = 0; i < layout.shrineSpots.length; i++) {
    const [sx, sz, targetH] = layout.shrineSpots[i];
    const sd = Math.hypot(x - sx, z - sz);
    if (sd < 9.5) {
      const st = 1 - THREE.MathUtils.smoothstep(sd, 3.4, 9.5);
      h = THREE.MathUtils.lerp(h, Math.max(targetH, h * 0.35 + targetH * 0.65), st * 0.72);
    }
  }

  return h;
}

/**
 * Returns the effective walkable Y height including solid landmark decks
 * (such as the timber river bridge) so creatures traverse cleanly over water.
 */
export function getWalkableSurfaceHeight(x: number, z: number): number {
  const terrainY = getTerrainHeight(x, z);
  const br = activeLayout.bridge;
  const dx = x - br.x;
  const dz = z - br.z;
  const cos = Math.cos(-br.rotY);
  const sin = Math.sin(-br.rotY);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  if (Math.abs(localX) <= br.width * 0.55 && Math.abs(localZ) <= br.length * 0.52) {
    const arch = Math.cos((localZ / (br.length * 0.5)) * (Math.PI * 0.5)) * 0.52;
    return Math.max(terrainY, br.y + Math.max(0, arch));
  }
  return terrainY;
}

export function getTerrainNormal(
  x: number,
  z: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const e = 0.6;
  const hL = getTerrainHeight(x - e, z);
  const hR = getTerrainHeight(x + e, z);
  const hD = getTerrainHeight(x, z - e);
  const hU = getTerrainHeight(x, z + e);
  return out.set(hL - hR, 2 * e, hD - hU).normalize();
}

export function isNearFreshWater(x: number, z: number): boolean {
  const distFromCenter = Math.hypot(x, z);
  if (distFromCenter > 158) return false;
  const h = getTerrainHeight(x, z);
  if (h <= WATER_LEVEL + 0.85) return true;
  const lc = activeLayout.lagoonCenter;
  const dx = lc.x - x;
  const dz = lc.z - z;
  const len = Math.hypot(dx, dz) || 1;
  return (
    getTerrainHeight(x + (dx / len) * 2.4, z + (dz / len) * 2.4) <=
    WATER_LEVEL + 0.3
  );
}

export function getBiomeAt(x: number, z: number): string {
  const layout = activeLayout;
  const h = getTerrainHeight(x, z);
  const distCenter = Math.hypot(x, z);
  const ridgeDist = Math.hypot(x - layout.ridgeCenter.x, z - layout.ridgeCenter.z);
  const lagDist = Math.hypot(x - layout.lagoonCenter.x, z - layout.lagoonCenter.z);
  const bluffDist = Math.hypot(x - layout.bluffCenter.x, z - layout.bluffCenter.z);

  if (distCenter > 172 && h < 1.8) return 'Golden Coast';
  if (lagDist < 42 && h <= 1.4) return 'Central Lagoon';
  if (ridgeDist < 58 && h > 6.5) return 'Basalt Ridge';
  if (h < WATER_LEVEL + 0.4 && distCenter <= 160) return 'River Shallows';
  if (bluffDist < 68 || Math.hypot(x - layout.plateau.x, z - layout.plateau.z) < 24) {
    return 'Mossy Bluffs';
  }
  return 'Fern Valley';
}

export function classifyZoneForPoint(x: number, z: number): BiomeZoneId {
  const layout = activeLayout;
  const distCenter = Math.hypot(x, z);
  if (distCenter >= 138) return 'golden_coast';

  const dCore = Math.hypot(x - layout.nestPos.x, z - layout.nestPos.z);
  if (dCore < 58) return 'core_valley';

  const dLagoon = Math.hypot(x - layout.lagoonCenter.x, z - layout.lagoonCenter.z);
  if (dLagoon < 56) return 'lagoon_basin';

  const dRidge = Math.hypot(x - layout.ridgeCenter.x, z - layout.ridgeCenter.z);
  if (dRidge < 78) return 'basalt_ridge';

  const dBluff = Math.hypot(x - layout.bluffCenter.x, z - layout.bluffCenter.z);
  if (dBluff < 82) return 'mossy_bluffs';

  const candidates: Array<{ id: BiomeZoneId; d: number }> = [
    { id: 'core_valley', d: dCore },
    { id: 'lagoon_basin', d: dLagoon },
    { id: 'basalt_ridge', d: dRidge },
    { id: 'mossy_bluffs', d: dBluff },
  ];
  candidates.sort((a, b) => a.d - b.d);
  return candidates[0].id;
}
