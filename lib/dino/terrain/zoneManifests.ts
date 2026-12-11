import type { BiomeZoneId } from '../types';
import {
  DEFAULT_ISLAND_SEED,
  type ZoneManifest,
} from './terrainTypes';
import {
  classifyZoneForPoint,
  getActiveIslandLayout,
  getIslandConfig,
  getTerrainHeight,
  isPointInRiverChannel,
} from './heightfield';

export const ZONE_ORDER: BiomeZoneId[] = [
  'core_valley',
  'lagoon_basin',
  'basalt_ridge',
  'mossy_bluffs',
  'golden_coast',
];

export function createEmptyZoneManifests(): Record<BiomeZoneId, ZoneManifest> {
  const layout = getActiveIslandLayout();
  return {
    core_valley: {
      id: 'core_valley',
      label: 'Fern Valley (Spawn)',
      essential: true,
      centerX: layout.nestPos.x,
      centerZ: layout.nestPos.z,
      triggerRadius: 135,
      conifers: [],
      broadleafs: [],
      palms: [],
      ferns: [],
      grassTufts: [],
      rocks: [],
      monoliths: [],
      berries: [],
      colliders: [],
    },
    lagoon_basin: {
      id: 'lagoon_basin',
      label: 'Central Lagoon',
      essential: false,
      centerX: layout.lagoonCenter.x,
      centerZ: layout.lagoonCenter.z,
      triggerRadius: 155,
      conifers: [],
      broadleafs: [],
      palms: [],
      ferns: [],
      grassTufts: [],
      rocks: [],
      monoliths: [],
      berries: [],
      colliders: [],
    },
    basalt_ridge: {
      id: 'basalt_ridge',
      label: 'Basalt Ridge',
      essential: false,
      centerX: layout.ridgeCenter.x,
      centerZ: layout.ridgeCenter.z,
      triggerRadius: 175,
      conifers: [],
      broadleafs: [],
      palms: [],
      ferns: [],
      grassTufts: [],
      rocks: [],
      monoliths: [],
      berries: [],
      colliders: [],
    },
    mossy_bluffs: {
      id: 'mossy_bluffs',
      label: 'Mossy Bluffs',
      essential: false,
      centerX: layout.bluffCenter.x,
      centerZ: layout.bluffCenter.z,
      triggerRadius: 175,
      conifers: [],
      broadleafs: [],
      palms: [],
      ferns: [],
      grassTufts: [],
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
      triggerRadius: 145,
      isOuterRing: true,
      conifers: [],
      broadleafs: [],
      palms: [],
      ferns: [],
      grassTufts: [],
      rocks: [],
      monoliths: [],
      berries: [],
      colliders: [],
    },
  };
}

export function buildIslandZoneManifests(
  seedOverride?: number,
): Record<BiomeZoneId, ZoneManifest> {
  const manifests = createEmptyZoneManifests();
  const layout = getActiveIslandLayout();

  let seed = Math.abs(Math.floor(seedOverride ?? getIslandConfig().seed)) % 2147483647;
  if (seed <= 0) seed = DEFAULT_ISLAND_SEED;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const shrineSpots = layout.shrineSpots;

  const tooCloseToImportantLandmark = (x: number, z: number) => {
    if (Math.hypot(x - layout.nestPos.x, z - layout.nestPos.z) < 9.5) return true;
    if (Math.hypot(x - layout.ridgeCenter.x, z - layout.ridgeCenter.z) < 7.5) return true;
    if (Math.hypot(x - layout.waterfall.bottomX, z - layout.waterfall.bottomZ) < 7.5) return true;
    if (Math.hypot(x - layout.waterfall.topX, z - layout.waterfall.topZ) < 6.0) return true;
    if (Math.hypot(x - layout.bridge.x, z - layout.bridge.z) < 9.5) return true;
    if (Math.hypot(x - layout.plateau.x, z - layout.plateau.z) < layout.plateau.radius * 0.6) {
      return true;
    }
    for (let i = 0; i < layout.mudpools.length; i++) {
      const mp = layout.mudpools[i];
      if (Math.hypot(x - mp.x, z - mp.z) < mp.radius + 2.2) return true;
    }
    for (let i = 0; i < shrineSpots.length; i++) {
      if (Math.hypot(x - shrineSpots[i][0], z - shrineSpots[i][1]) < 6.5) {
        return true;
      }
    }
    return false;
  };

  // Spatial grid/list rejection so large solid obstacles never overlap each other
  const solidSpots: Array<{ x: number; z: number; r: number }> = [];
  const canPlaceSolid = (x: number, z: number, minGap: number): boolean => {
    for (let i = 0; i < solidSpots.length; i++) {
      const s = solidSpots[i];
      const d = minGap + s.r;
      const dx = x - s.x;
      const dz = z - s.z;
      if (dx * dx + dz * dz < d * d) return false;
    }
    return true;
  };

  const inRiverChannel = (x: number, z: number): boolean => isPointInRiverChannel(x, z);

  // 1. Prehistoric Conifers (Highlands, Alpine Mountain slopes, Mossy Bluffs & Valley perimeter)
  let totalConifers = 0;
  for (let attempt = 0; attempt < 1300 && totalConifers < 240; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 22 + Math.sqrt(rand()) * 160;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y < 2.2 || y > 24.5 || tooCloseToImportantLandmark(x, z) || inRiverChannel(x, z)) {
      continue;
    }
    if (!canPlaceSolid(x, z, 3.0)) continue;
    const scale = 0.86 + rand() * 0.44;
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
    solidSpots.push({ x, z, r: 2.2 * scale });
    totalConifers++;
  }

  // 2. Ancient Broadleaf Trees (Lush Fern Valley, Mossy Bluffs & Lagoon inland groves)
  let totalBroadleafs = 0;
  for (let attempt = 0; attempt < 950 && totalBroadleafs < 145; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 18 + Math.sqrt(rand()) * 145;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y < 1.35 || y > 13.0 || tooCloseToImportantLandmark(x, z) || inRiverChannel(x, z)) {
      continue;
    }
    if (!canPlaceSolid(x, z, 3.4)) continue;
    const scale = 0.85 + rand() * 0.42;
    const zId = classifyZoneForPoint(x, z);
    const propIndex = manifests[zId].broadleafs.length;
    manifests[zId].broadleafs.push({ x, y, z, scale, rot: rand() * Math.PI * 2 });
    manifests[zId].colliders.push({
      x,
      y,
      z,
      radius: 0.82 * scale,
      kind: 'conifer',
      zoneId: zId,
      propIndex,
      disabled: false,
    });
    solidSpots.push({ x, z, r: 2.5 * scale });
    totalBroadleafs++;
  }

  // 3. Coastal & Lagoon Palms
  let totalPalms = 0;
  for (let attempt = 0; attempt < 950 && totalPalms < 165; attempt++) {
    const a = rand() * Math.PI * 2;
    const nearLagoon = rand() < 0.42;
    const x = nearLagoon
      ? layout.lagoonCenter.x + Math.cos(a) * (24 + rand() * 24)
      : Math.cos(a) * (146 + rand() * 48);
    const z = nearLagoon
      ? layout.lagoonCenter.z + Math.sin(a) * (24 + rand() * 24)
      : Math.sin(a) * (146 + rand() * 48);
    const y = getTerrainHeight(x, z);
    if (y < 0.42 || y > 3.2 || tooCloseToImportantLandmark(x, z) || inRiverChannel(x, z)) {
      continue;
    }
    if (!canPlaceSolid(x, z, 2.6)) continue;
    const scale = 0.85 + rand() * 0.4;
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
    solidSpots.push({ x, z, r: 1.9 * scale });
    totalPalms++;
  }

  // 4. Layered Prehistoric Ferns (free understory foliage, clustered naturally near groves & lagoon)
  let totalFerns = 0;
  for (let attempt = 0; attempt < 1300 && totalFerns < 440; attempt++) {
    let x = 0;
    let z = 0;
    if (attempt < 180 && solidSpots.length > 0 && rand() < 0.55) {
      const host = solidSpots[Math.floor(rand() * solidSpots.length)];
      const fa = rand() * Math.PI * 2;
      const fd = 1.6 + rand() * 2.8;
      x = host.x + Math.cos(fa) * fd;
      z = host.z + Math.sin(fa) * fd;
    } else {
      const a = rand() * Math.PI * 2;
      const r = 10 + Math.sqrt(rand()) * 168;
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    }
    const y = getTerrainHeight(x, z);
    if (y < 0.72 || y > 14.0 || tooCloseToImportantLandmark(x, z)) continue;
    const zId = classifyZoneForPoint(x, z);
    manifests[zId].ferns.push({
      x,
      y,
      z,
      scale: 0.82 + rand() * 0.5,
      rot: rand() * Math.PI * 2,
    });
    totalFerns++;
  }

  // 5. 3D Meadow Grass & Shoreline Reed Tufts
  let totalGrass = 0;
  for (let attempt = 0; attempt < 1900 && totalGrass < 720; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 8 + Math.sqrt(rand()) * 168;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y < 0.28 || y > 14.0) continue;
    const nearShrine = shrineSpots.some(
      ([sx, sz]) => Math.hypot(x - sx, z - sz) < 3.4,
    );
    if (nearShrine || Math.hypot(x - layout.nestPos.x, z - layout.nestPos.z) < 4.8) {
      continue;
    }
    const zId = classifyZoneForPoint(x, z);
    manifests[zId].grassTufts.push({
      x,
      y,
      z,
      scale: 0.75 + rand() * 0.58,
      rot: rand() * Math.PI * 2,
    });
    totalGrass++;
  }

  // 6. Geological Boulders & Outcrops (Coastal, cliff slopes & valley outcrops)
  let totalRocks = 0;
  for (let attempt = 0; attempt < 950 && totalRocks < 230; attempt++) {
    const a = rand() * Math.PI * 2;
    const nearRidge = rand() < 0.42;
    const x = nearRidge
      ? layout.ridgeCenter.x + (rand() - 0.5) * 115
      : Math.cos(a) * (20 + rand() * 172);
    const z = nearRidge
      ? layout.ridgeCenter.z + (rand() - 0.5) * 115
      : Math.sin(a) * (20 + rand() * 172);
    const y = getTerrainHeight(x, z);
    if (y < 0.22 || y > 32.0 || tooCloseToImportantLandmark(x, z)) continue;
    if (!canPlaceSolid(x, z, 2.4)) continue;
    const scale = 0.78 + rand() * 1.12;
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
    solidSpots.push({ x, z, r: 1.7 * scale });
    totalRocks++;
  }

  // 7. Forage Berry Bushes
  let totalBerries = 0;
  for (let attempt = 0; attempt < 600 && totalBerries < 96; attempt++) {
    const a = rand() * Math.PI * 2;
    const r = 16 + Math.sqrt(rand()) * 150;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y < 1.1 || y > 8.5 || tooCloseToImportantLandmark(x, z)) continue;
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

  // 8. Columnar Basalt Monoliths (Crowning Basalt Ridge & Mossy Bluffs)
  let totalMonoliths = 0;
  for (let attempt = 0; attempt < 420 && totalMonoliths < 52; attempt++) {
    const a = rand() * Math.PI * 2;
    const atRidge = attempt % 3 !== 0;
    const cx = atRidge ? layout.ridgeCenter.x : layout.bluffCenter.x;
    const cz = atRidge ? layout.ridgeCenter.z : layout.bluffCenter.z;
    const rad = atRidge ? 16 + rand() * 52 : 14 + rand() * 44;
    const x = cx + Math.cos(a) * rad;
    const z = cz + Math.sin(a) * rad;
    const y = getTerrainHeight(x, z);
    if (y < 4.0 || y > 32.0 || tooCloseToImportantLandmark(x, z)) continue;
    if (!canPlaceSolid(x, z, 3.0)) continue;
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
    solidSpots.push({ x, z, r: 2.2 * scale });
    totalMonoliths++;
  }

  return manifests;
}
