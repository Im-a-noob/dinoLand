import type { BiomeZoneId } from '../types';
import {
  LAGOON_CENTER,
  NEST_SPAWN_POS,
  RIDGE_CENTER,
  type ZoneManifest,
} from './terrainTypes';
import { classifyZoneForPoint, getTerrainHeight } from './heightfield';

export const ZONE_ORDER: BiomeZoneId[] = [
  'core_valley',
  'lagoon_basin',
  'basalt_ridge',
  'mossy_bluffs',
  'golden_coast',
];

export function createEmptyZoneManifests(): Record<BiomeZoneId, ZoneManifest> {
  return {
    core_valley: {
      id: 'core_valley',
      label: 'Fern Valley (Spawn)',
      essential: true,
      centerX: NEST_SPAWN_POS.x,
      centerZ: NEST_SPAWN_POS.z,
      triggerRadius: 56,
      conifers: [],
      palms: [],
      ferns: [],
      rocks: [],
      monoliths: [],
      berries: [],
      colliders: [],
    },
    lagoon_basin: {
      id: 'lagoon_basin',
      label: 'Central Lagoon',
      essential: false,
      centerX: LAGOON_CENTER.x,
      centerZ: LAGOON_CENTER.z,
      triggerRadius: 58,
      conifers: [],
      palms: [],
      ferns: [],
      rocks: [],
      monoliths: [],
      berries: [],
      colliders: [],
    },
    basalt_ridge: {
      id: 'basalt_ridge',
      label: 'Basalt Ridge',
      essential: false,
      centerX: RIDGE_CENTER.x,
      centerZ: RIDGE_CENTER.z,
      triggerRadius: 62,
      conifers: [],
      palms: [],
      ferns: [],
      rocks: [],
      monoliths: [],
      berries: [],
      colliders: [],
    },
    mossy_bluffs: {
      id: 'mossy_bluffs',
      label: 'Mossy Bluffs',
      essential: false,
      centerX: -48,
      centerZ: -34,
      triggerRadius: 62,
      conifers: [],
      palms: [],
      ferns: [],
      rocks: [],
      monoliths: [],
      berries: [],
      colliders: [],
    },
    golden_coast: {
      id: 'golden_coast',
      label: 'Golden Coast',
      essential: false,
      centerX: 0,
      centerZ: 0,
      triggerRadius: 54,
      isOuterRing: true,
      conifers: [],
      palms: [],
      ferns: [],
      rocks: [],
      monoliths: [],
      berries: [],
      colliders: [],
    },
  };
}

export function buildIslandZoneManifests(): Record<BiomeZoneId, ZoneManifest> {
  const manifests = createEmptyZoneManifests();

  let seed = 133742;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const tooCloseToNestOrRidge = (x: number, z: number) => {
    if (Math.hypot(x - NEST_SPAWN_POS.x, z - NEST_SPAWN_POS.z) < 9.5) return true;
    if (Math.hypot(x - RIDGE_CENTER.x, z - RIDGE_CENTER.z) < 7.5) return true;
    return false;
  };

  let totalConifers = 0;
  for (let attempt = 0; attempt < 420 && totalConifers < 115; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 14 + Math.sqrt(rand()) * 78;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y < 2.2 || y > 9.5 || tooCloseToNestOrRidge(x, z)) continue;
    const scale = 0.85 + rand() * 0.45;
    const zId = classifyZoneForPoint(x, z);
    const propIndex = manifests[zId].conifers.length;
    manifests[zId].conifers.push({ x, y, z, scale, rot: rand() * Math.PI * 2 });
    manifests[zId].colliders.push({
      x,
      y,
      z,
      radius: 0.78 * scale,
      kind: 'conifer',
      zoneId: zId,
      propIndex,
      disabled: false,
    });
    totalConifers++;
  }

  let totalPalms = 0;
  for (let attempt = 0; attempt < 360 && totalPalms < 68; attempt++) {
    const a = rand() * Math.PI * 2;
    const nearLagoon = rand() < 0.42;
    const x = nearLagoon
      ? LAGOON_CENTER.x + Math.cos(a) * (15 + rand() * 14)
      : Math.cos(a) * (72 + rand() * 24);
    const z = nearLagoon
      ? LAGOON_CENTER.z + Math.sin(a) * (15 + rand() * 14)
      : Math.sin(a) * (72 + rand() * 24);
    const y = getTerrainHeight(x, z);
    if (y < 0.45 || y > 2.8 || tooCloseToNestOrRidge(x, z)) continue;
    const scale = 0.85 + rand() * 0.38;
    const zId = classifyZoneForPoint(x, z);
    const propIndex = manifests[zId].palms.length;
    manifests[zId].palms.push({ x, y, z, scale, rot: rand() * Math.PI * 2 });
    manifests[zId].colliders.push({
      x,
      y,
      z,
      radius: 0.68 * scale,
      kind: 'palm',
      zoneId: zId,
      propIndex,
      disabled: false,
    });
    totalPalms++;
  }

  let totalFerns = 0;
  for (let attempt = 0; attempt < 450 && totalFerns < 165; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 6 + Math.sqrt(rand()) * 82;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y < 0.8 || y > 7.2) continue;
    const zId = classifyZoneForPoint(x, z);
    manifests[zId].ferns.push({
      x,
      y,
      z,
      scale: 0.82 + rand() * 0.46,
      rot: rand() * Math.PI * 2,
    });
    totalFerns++;
  }

  let totalRocks = 0;
  for (let attempt = 0; attempt < 320 && totalRocks < 95; attempt++) {
    const a = rand() * Math.PI * 2;
    const nearRidge = rand() < 0.48;
    const x = nearRidge
      ? RIDGE_CENTER.x + (rand() - 0.5) * 62
      : Math.cos(a) * (12 + rand() * 82);
    const z = nearRidge
      ? RIDGE_CENTER.z + (rand() - 0.5) * 62
      : Math.sin(a) * (12 + rand() * 82);
    const y = getTerrainHeight(x, z);
    if (y < 0.3 || tooCloseToNestOrRidge(x, z)) continue;
    const scale = 0.75 + rand() * 1.15;
    const zId = classifyZoneForPoint(x, z);
    const propIndex = manifests[zId].rocks.length;
    manifests[zId].rocks.push({ x, y, z, scale, rot: rand() * Math.PI * 2 });
    manifests[zId].colliders.push({
      x,
      y,
      z,
      radius: 0.94 * scale,
      kind: 'rock',
      zoneId: zId,
      propIndex,
      disabled: false,
    });
    totalRocks++;
  }

  let totalBerries = 0;
  for (let attempt = 0; attempt < 260 && totalBerries < 44; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 10 + Math.sqrt(rand()) * 72;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y < 1.1 || y > 6.8 || tooCloseToNestOrRidge(x, z)) continue;
    const zId = classifyZoneForPoint(x, z);
    manifests[zId].berries.push({
      x,
      y,
      z,
      baseScale: 0.9 + rand() * 0.28,
      rotY: rand() * Math.PI * 2,
    });
    totalBerries++;
  }

  let totalMonoliths = 0;
  for (let attempt = 0; attempt < 160 && totalMonoliths < 24; attempt++) {
    const a = rand() * Math.PI * 2;
    const atRidge = attempt % 3 !== 0;
    const cx = atRidge ? RIDGE_CENTER.x : -48;
    const cz = atRidge ? RIDGE_CENTER.z : -34;
    const rad = atRidge ? 9.5 + rand() * 26 : 8 + rand() * 22;
    const x = cx + Math.cos(a) * rad;
    const z = cz + Math.sin(a) * rad;
    const y = getTerrainHeight(x, z);
    if (y < 4.2 || tooCloseToNestOrRidge(x, z)) continue;
    const scale = 0.85 + rand() * 0.72;
    const zId = classifyZoneForPoint(x, z);
    const propIndex = manifests[zId].monoliths.length;
    manifests[zId].monoliths.push({ x, y, z, scale, rot: rand() * Math.PI * 2 });
    manifests[zId].colliders.push({
      x,
      y,
      z,
      radius: 1.15 * scale,
      kind: 'monolith',
      zoneId: zId,
      propIndex,
      disabled: false,
    });
    totalMonoliths++;
  }

  return manifests;
}
