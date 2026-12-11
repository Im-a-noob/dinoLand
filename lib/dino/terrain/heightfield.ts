import * as THREE from 'three';
import type { BiomeZoneId } from '../types';
import {
  ISLAND_RADIUS,
  LAGOON_CENTER,
  NEST_SPAWN_POS,
  RIDGE_CENTER,
  WATER_LEVEL,
} from './terrainTypes';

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
  for (let i = 0; i < 3; i++) {
    v += smoothNoise(x * freq, z * freq) * amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return v;
}

export function getTerrainHeight(x: number, z: number): number {
  const dist = Math.hypot(x, z);
  const angle = Math.atan2(z, x);

  const coastMod =
    Math.sin(angle * 3 + 0.5) * 7.5 +
    Math.cos(angle * 5 - 1.1) * 4.2 +
    Math.sin(angle * 2 - 0.8) * 5.0;
  const effectiveRadius = ISLAND_RADIUS + coastMod;
  const edgeT = dist / effectiveRadius;

  const islandMask =
    edgeT >= 1.12
      ? 0
      : edgeT <= 0.72
        ? 1
        : 1 - THREE.MathUtils.smoothstep(edgeT, 0.72, 1.12);

  const n = fbm(x * 0.024 + 4.3, z * 0.024 - 2.1);
  let h = (n * 5.6 + 1.2) * islandMask - (1 - islandMask) * 6.4;

  const ridgeDist = Math.hypot(x - RIDGE_CENTER.x, z - RIDGE_CENTER.z);
  if (ridgeDist < 42) {
    const t = 1 - ridgeDist / 42;
    const ridgeHeight = Math.pow(t, 1.75) * 14.5;
    const plateau = ridgeDist < 9 ? Math.min(ridgeHeight, 12.2) : ridgeHeight;
    h += plateau * islandMask;
  }

  const bluffDist = Math.hypot(x + 48, z + 34);
  if (bluffDist < 32) {
    const t = 1 - bluffDist / 32;
    h += Math.pow(t, 1.9) * 8.2 * islandMask;
  }

  const lagDist = Math.hypot(
    (x - LAGOON_CENTER.x) * 0.92,
    (z - LAGOON_CENTER.z) * 1.08,
  );
  if (lagDist < 27) {
    const basin = Math.cos((lagDist / 27) * (Math.PI * 0.5));
    h -= basin * basin * 7.2;
  }

  const riverZ =
    LAGOON_CENTER.z +
    (x - LAGOON_CENTER.x) * -0.55 +
    Math.sin(x * 0.08) * 5.5;
  if (x < LAGOON_CENTER.x + 2 && x > -95) {
    const rDist = Math.abs(z - riverZ);
    if (rDist < 10.5) {
      const carve = Math.cos((rDist / 10.5) * (Math.PI * 0.5));
      h -= carve * carve * 4.2;
    }
  }

  const nestDist = Math.hypot(x - NEST_SPAWN_POS.x, z - NEST_SPAWN_POS.z);
  if (nestDist < 12) {
    const flatT = 1 - THREE.MathUtils.smoothstep(nestDist, 4, 12);
    h = THREE.MathUtils.lerp(h, 2.3, flatT * 0.75);
  }

  return h;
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
  if (distFromCenter > 78) return false;
  const h = getTerrainHeight(x, z);
  if (h <= WATER_LEVEL + 0.85) return true;
  const dx = LAGOON_CENTER.x - x;
  const dz = LAGOON_CENTER.z - z;
  const len = Math.hypot(dx, dz) || 1;
  return (
    getTerrainHeight(x + (dx / len) * 2.4, z + (dz / len) * 2.4) <=
    WATER_LEVEL + 0.3
  );
}

export function getBiomeAt(x: number, z: number): string {
  const h = getTerrainHeight(x, z);
  const distCenter = Math.hypot(x, z);
  const ridgeDist = Math.hypot(x - RIDGE_CENTER.x, z - RIDGE_CENTER.z);
  const lagDist = Math.hypot(x - LAGOON_CENTER.x, z - LAGOON_CENTER.z);

  if (distCenter > 88 && h < 1.5) return 'Golden Coast';
  if (lagDist < 24 && h <= 1.2) return 'Central Lagoon';
  if (ridgeDist < 30 && h > 5.8) return 'Basalt Ridge';
  if (h < WATER_LEVEL + 0.35 && distCenter <= 80) return 'River Shallows';
  if (x < -18 && z > 10) return 'Mossy Bluffs';
  return 'Fern Valley';
}

export function classifyZoneForPoint(x: number, z: number): BiomeZoneId {
  const distCenter = Math.hypot(x, z);
  if (distCenter >= 68) return 'golden_coast';

  const dCore = Math.hypot(x - NEST_SPAWN_POS.x, z - NEST_SPAWN_POS.z);
  if (dCore < 32) return 'core_valley';

  const dLagoon = Math.hypot(x - LAGOON_CENTER.x, z - LAGOON_CENTER.z);
  if (dLagoon < 30) return 'lagoon_basin';

  const dRidge = Math.hypot(x - RIDGE_CENTER.x, z - RIDGE_CENTER.z);
  if (dRidge < 42) return 'basalt_ridge';

  const dBluff = Math.hypot(x + 48, z + 34);
  if (dBluff < 46 || (x < -18 && z < 8)) return 'mossy_bluffs';

  const candidates: Array<{ id: BiomeZoneId; d: number }> = [
    { id: 'core_valley', d: dCore },
    { id: 'lagoon_basin', d: dLagoon },
    { id: 'basalt_ridge', d: dRidge },
    { id: 'mossy_bluffs', d: dBluff },
  ];
  candidates.sort((a, b) => a.d - b.d);
  return candidates[0].id;
}
