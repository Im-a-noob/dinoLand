import * as THREE from 'three';
import type { BiomeZoneId } from '../types';
import {
  DEFAULT_ISLAND_CONFIG,
  ISLAND_RADIUS,
  ISLAND_SIZE,
  type IslandLandmarks,
  type IslandMapConfig,
  type IslandNavmeshGrid,
  type IslandPresetId,
  type IslandTileManifest,
  WATER_LEVEL,
  type WorldCollider,
} from './terrainTypes';
import {
  classifyZoneForPoint,
  getActiveIslandLayout,
  getTerrainHeight,
  getTerrainNormal,
  getWalkableSurfaceHeight,
  setIslandConfig,
} from './heightfield';
import {
  buildIslandLandmarksGroup,
  computeIslandLandmarks,
  createBananaTreeGeometry,
  createBoneYardGeometry,
  createBounceMushroomGeometry,
  createBridgeGeometry,
  createDriftwoodGeometry,
  createExoticPlantGeometry,
  createFlowerGateGeometry,
  createMudpoolRimGeometry,
  createMushroomGeometry,
  createPassageArchGeometry,
  createSecretRockGeometry,
  createSharpenRockGeometry,
  createTraverseSteppingRocks,
} from './landmarkBuilder';
import { buildIslandZoneManifests, ZONE_ORDER } from './zoneManifests';

export interface TerrainGeometryPair {
  terrainGeometry: THREE.BufferGeometry;
  shadowGeometry: THREE.BufferGeometry;
}

/**
 * Builds the vertex-colored island terrain BufferGeometry and a lighter
 * shadow-proxy BufferGeometry (mirroring Dino Simulator's island_shadow.glb).
 */
export function buildTerrainGeometryData(
  config: IslandMapConfig = DEFAULT_ISLAND_CONFIG,
  segments = 136,
): TerrainGeometryPair {
  setIslandConfig(config);
  const layout = getActiveIslandLayout();

  const terrainGeometry = new THREE.PlaneGeometry(
    ISLAND_SIZE,
    ISLAND_SIZE,
    segments,
    segments,
  );
  terrainGeometry.rotateX(-Math.PI / 2);
  const pos = terrainGeometry.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const cDeepSand = new THREE.Color('#8CC9B8');
  const cSand = new THREE.Color('#F6DF9F');
  const cLagoonSilt = new THREE.Color('#9BD97E');
  const cGrass = new THREE.Color('#59BA44');
  const cMossBluff = new THREE.Color('#3EA858');
  const cHighland = new THREE.Color('#7AC44D');
  const cMountainRock = new THREE.Color('#9B9287');
  const cSnowPeak = new THREE.Color('#F2F7FC');
  const tmpCol = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    if (y < -0.3) {
      tmpCol.copy(cDeepSand);
    } else if (y < 1.1) {
      tmpCol.copy(cSand).lerp(cGrass, THREE.MathUtils.clamp((y - 0.1) / 1.0, 0, 1));
    } else if (y < 13.5) {
      tmpCol.copy(cGrass).lerp(cHighland, THREE.MathUtils.clamp((y - 1.5) / 12.0, 0, 1));
    } else if (y < 26.0) {
      tmpCol.copy(cHighland).lerp(cMountainRock, THREE.MathUtils.clamp((y - 13.5) / 10.5, 0, 1));
    } else {
      tmpCol.copy(cMountainRock).lerp(cSnowPeak, THREE.MathUtils.clamp((y - 26.0) / 6.5, 0, 1));
    }

    const lagDist = Math.hypot(x - layout.lagoonCenter.x, z - layout.lagoonCenter.z);
    if (lagDist < 48 && y >= 0.05 && y < 2.5) {
      const lagT = (1 - lagDist / 48) * (1 - Math.abs(y - 0.8) / 1.6);
      if (lagT > 0) {
        tmpCol.lerp(cLagoonSilt, THREE.MathUtils.clamp(lagT * 0.55, 0, 0.55));
      }
    }
    const bluffDist = Math.hypot(x - layout.bluffCenter.x, z - layout.bluffCenter.z);
    if (bluffDist < 68 && y > 1.8 && y < 18.0) {
      tmpCol.lerp(cMossBluff, THREE.MathUtils.clamp((1 - bluffDist / 68) * 0.42, 0, 0.42));
    }
    const ridgeDist = Math.hypot(x - layout.ridgeCenter.x, z - layout.ridgeCenter.z);
    if (ridgeDist < 72 && y > 10.0 && y < 26.0) {
      tmpCol.lerp(cMountainRock, THREE.MathUtils.clamp((1 - ridgeDist / 72) * 0.55, 0, 0.55));
    }

    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;
  }
  terrainGeometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeometry.computeVertexNormals();

  // Lightweight shadow proxy mesh (about 1/4 the triangle count)
  const shadowSegs = Math.max(32, Math.floor(segments / 2));
  const shadowGeometry = new THREE.PlaneGeometry(
    ISLAND_SIZE,
    ISLAND_SIZE,
    shadowSegs,
    shadowSegs,
  );
  shadowGeometry.rotateX(-Math.PI / 2);
  const sPos = shadowGeometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    sPos.setY(i, getTerrainHeight(sPos.getX(i), sPos.getZ(i)));
  }
  shadowGeometry.computeVertexNormals();

  return { terrainGeometry, shadowGeometry };
}

function isPointOnBridgeDeck(
  x: number,
  z: number,
  landmarks: IslandLandmarks,
): boolean {
  for (let i = 0; i < landmarks.bridges.length; i++) {
    const br = landmarks.bridges[i];
    const dx = x - br.x;
    const dz = z - br.z;
    const cos = Math.cos(-br.rotY);
    const sin = Math.sin(-br.rotY);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= br.width * 0.46 && Math.abs(lz) <= br.length * 0.52) {
      return true;
    }
  }
  return false;
}

/**
 * Generates a connected 2D navigation grid (with terrain heights and bridge links)
 * suitable for AI pathfinding and export as `tile.navmesh.start.txt`.
 */
export function generateIslandNavmesh(
  config: IslandMapConfig,
  colliders: WorldCollider[],
  landmarks: IslandLandmarks,
  cellSize = 5.0,
): IslandNavmeshGrid {
  setIslandConfig(config);
  const layout = getActiveIslandLayout();
  const originX = -ISLAND_RADIUS;
  const originZ = -ISLAND_RADIUS;
  const gridSize = Math.ceil((ISLAND_RADIUS * 2) / cellSize) + 1;
  const cells = new Uint8Array(gridSize * gridSize);
  const heights = new Float32Array(gridSize * gridSize);
  const normal = new THREE.Vector3();
  const maxWalkSlopeCos = Math.cos(THREE.MathUtils.degToRad(39));

  for (let gz = 0; gz < gridSize; gz++) {
    const wz = originZ + gz * cellSize;
    for (let gx = 0; gx < gridSize; gx++) {
      const wx = originX + gx * cellSize;
      const idx = gz * gridSize + gx;
      const onBridge = isPointOnBridgeDeck(wx, wz, landmarks);
      const h = onBridge ? getWalkableSurfaceHeight(wx, wz) : getTerrainHeight(wx, wz);
      heights[idx] = h;

      if (onBridge) {
        cells[idx] = 2;
        continue;
      }

      if (h <= WATER_LEVEL + 0.16) {
        cells[idx] = 0;
        continue;
      }

      getTerrainNormal(wx, wz, normal);
      if (normal.y < maxWalkSlopeCos) {
        cells[idx] = 0;
        continue;
      }

      let blocked = false;
      for (let c = 0; c < colliders.length; c++) {
        const col = colliders[c];
        if (col.disabled) continue;
        const dx = wx - col.x;
        const dz = wz - col.z;
        const minR = col.radius + 0.65;
        if (dx * dx + dz * dz < minR * minR) {
          blocked = true;
          break;
        }
      }
      cells[idx] = blocked ? 0 : 1;
    }
  }

  // Flood-fill from Spawn Nest so disconnected outer rocks/islets are pruned
  const startGx = THREE.MathUtils.clamp(
    Math.round((layout.nestPos.x - originX) / cellSize),
    0,
    gridSize - 1,
  );
  const startGz = THREE.MathUtils.clamp(
    Math.round((layout.nestPos.z - originZ) / cellSize),
    0,
    gridSize - 1,
  );

  // Locate nearest walkable seed cell around nest
  let seedIdx = -1;
  outer: for (let rad = 0; rad <= 5; rad++) {
    for (let dz = -rad; dz <= rad; dz++) {
      for (let dx = -rad; dx <= rad; dx++) {
        const nx = startGx + dx;
        const nz = startGz + dz;
        if (nx < 0 || nz < 0 || nx >= gridSize || nz >= gridSize) continue;
        const i = nz * gridSize + nx;
        if (cells[i] > 0) {
          seedIdx = i;
          break outer;
        }
      }
    }
  }

  let walkableCount = 0;
  if (seedIdx >= 0) {
    const visited = new Uint8Array(gridSize * gridSize);
    const queue = new Int32Array(gridSize * gridSize);
    let head = 0;
    let tail = 0;
    queue[tail++] = seedIdx;
    visited[seedIdx] = 1;

    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % gridSize;
      const cz = Math.floor(cur / gridSize);
      walkableCount++;
      for (let oz = -1; oz <= 1; oz++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (ox === 0 && oz === 0) continue;
          const nx = cx + ox;
          const nz = cz + oz;
          if (nx < 0 || nz < 0 || nx >= gridSize || nz >= gridSize) continue;
          const ni = nz * gridSize + nx;
          if (!visited[ni] && cells[ni] > 0) {
            visited[ni] = 1;
            queue[tail++] = ni;
          }
        }
      }
    }

    for (let i = 0; i < cells.length; i++) {
      if (!visited[i]) cells[i] = 0;
    }
  }

  return {
    version: 1,
    seed: layout.config.seed,
    preset: layout.config.preset,
    gridSize,
    cellSize,
    originX,
    originZ,
    walkableCount,
    cells,
    heights,
  };
}

export function serializeNavmeshTxt(nav: IslandNavmeshGrid): string {
  const lines: string[] = [
    '# DINO3D_NAVMESH_V1',
    `VERSION=${nav.version}`,
    `SEED=${nav.seed}`,
    `PRESET=${nav.preset}`,
    `GRID_SIZE=${nav.gridSize}`,
    `CELL_SIZE=${nav.cellSize}`,
    `ORIGIN_X=${nav.originX}`,
    `ORIGIN_Z=${nav.originZ}`,
    `WALKABLE=${nav.walkableCount}`,
    'CELLS_BEGIN',
  ];

  for (let gz = 0; gz < nav.gridSize; gz++) {
    let row = '';
    for (let gx = 0; gx < nav.gridSize; gx++) {
      const v = nav.cells[gz * nav.gridSize + gx];
      row += v === 2 ? '=' : v === 1 ? '#' : '.';
    }
    lines.push(row);
  }
  lines.push('CELLS_END');
  lines.push('HEIGHTS_BEGIN');
  for (let gz = 0; gz < nav.gridSize; gz++) {
    const hRow: string[] = [];
    for (let gx = 0; gx < nav.gridSize; gx++) {
      hRow.push(nav.heights[gz * nav.gridSize + gx].toFixed(2));
    }
    lines.push(hRow.join(','));
  }
  lines.push('HEIGHTS_END');
  return lines.join('\n');
}

export function parseNavmeshTxt(text: string): IslandNavmeshGrid {
  const lines = text.split(/\r?\n/);
  const meta = new Map<string, string>();
  let mode: 'meta' | 'cells' | 'heights' = 'meta';
  const cellRows: string[] = [];
  const heightRows: string[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line === 'CELLS_BEGIN') {
      mode = 'cells';
      continue;
    }
    if (line === 'CELLS_END') {
      mode = 'meta';
      continue;
    }
    if (line === 'HEIGHTS_BEGIN') {
      mode = 'heights';
      continue;
    }
    if (line === 'HEIGHTS_END') {
      mode = 'meta';
      continue;
    }
    if (mode === 'cells') {
      cellRows.push(line);
    } else if (mode === 'heights') {
      heightRows.push(line);
    } else {
      const eq = line.indexOf('=');
      if (eq > 0) {
        meta.set(line.slice(0, eq), line.slice(eq + 1));
      }
    }
  }

  const gridSize = Number(meta.get('GRID_SIZE') ?? cellRows.length);
  const cellSize = Number(meta.get('CELL_SIZE') ?? 3);
  const originX = Number(meta.get('ORIGIN_X') ?? -ISLAND_RADIUS);
  const originZ = Number(meta.get('ORIGIN_Z') ?? -ISLAND_RADIUS);
  const seed = Number(meta.get('SEED') ?? DEFAULT_ISLAND_CONFIG.seed);
  const rawPreset = meta.get('PRESET');
  const preset: IslandPresetId =
    rawPreset === 'archipelago' || rawPreset === 'volcanic_basin'
      ? rawPreset
      : 'classic';

  const cells = new Uint8Array(gridSize * gridSize);
  const heights = new Float32Array(gridSize * gridSize);
  let walkableCount = 0;

  for (let gz = 0; gz < gridSize; gz++) {
    const row = cellRows[gz] ?? '';
    const hVals = (heightRows[gz] ?? '').split(',');
    for (let gx = 0; gx < gridSize; gx++) {
      const ch = row[gx] ?? '.';
      const val = ch === '=' ? 2 : ch === '#' ? 1 : 0;
      const idx = gz * gridSize + gx;
      cells[idx] = val;
      if (val > 0) walkableCount++;
      heights[idx] = Number(hVals[gx] ?? 0) || 0;
    }
  }

  return {
    version: Number(meta.get('VERSION') ?? 1),
    seed,
    preset,
    gridSize,
    cellSize,
    originX,
    originZ,
    walkableCount,
    cells,
    heights,
  };
}

/**
 * 8-directional A* pathfinder on the generated IslandNavmeshGrid.
 */
export function findNavPath(
  nav: IslandNavmeshGrid,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
): Array<{ x: number; y: number; z: number }> {
  const toGrid = (wx: number, wz: number): [number, number] => [
    THREE.MathUtils.clamp(Math.round((wx - nav.originX) / nav.cellSize), 0, nav.gridSize - 1),
    THREE.MathUtils.clamp(Math.round((wz - nav.originZ) / nav.cellSize), 0, nav.gridSize - 1),
  ];

  const findNearestWalkable = (gx0: number, gz0: number): number => {
    for (let r = 0; r <= 6; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          const nx = gx0 + dx;
          const nz = gz0 + dz;
          if (nx < 0 || nz < 0 || nx >= nav.gridSize || nz >= nav.gridSize) continue;
          const idx = nz * nav.gridSize + nx;
          if (nav.cells[idx] > 0) return idx;
        }
      }
    }
    return -1;
  };

  const [sx0, sz0] = toGrid(startX, startZ);
  const [gx0, gz0] = toGrid(goalX, goalZ);
  const startIdx = findNearestWalkable(sx0, sz0);
  const goalIdx = findNearestWalkable(gx0, gz0);
  if (startIdx < 0 || goalIdx < 0) return [];
  if (startIdx === goalIdx) {
    const gx = startIdx % nav.gridSize;
    const gz = Math.floor(startIdx / nav.gridSize);
    return [
      {
        x: nav.originX + gx * nav.cellSize,
        y: nav.heights[startIdx],
        z: nav.originZ + gz * nav.cellSize,
      },
    ];
  }

  const n = nav.gridSize * nav.gridSize;
  const gScore = new Float32Array(n).fill(Infinity);
  const fScore = new Float32Array(n).fill(Infinity);
  const cameFrom = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const inOpen = new Uint8Array(n);
  const open: number[] = [startIdx];

  const goalGx = goalIdx % nav.gridSize;
  const goalGz = Math.floor(goalIdx / nav.gridSize);
  const heuristic = (idx: number) => {
    const dx = Math.abs((idx % nav.gridSize) - goalGx);
    const dz = Math.abs(Math.floor(idx / nav.gridSize) - goalGz);
    return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz);
  };

  gScore[startIdx] = 0;
  fScore[startIdx] = heuristic(startIdx);
  inOpen[startIdx] = 1;

  while (open.length > 0) {
    let bestPos = 0;
    for (let i = 1; i < open.length; i++) {
      if (fScore[open[i]] < fScore[open[bestPos]]) bestPos = i;
    }
    const cur = open[bestPos];
    open[bestPos] = open[open.length - 1];
    open.pop();
    inOpen[cur] = 0;

    if (cur === goalIdx) {
      const path: Array<{ x: number; y: number; z: number }> = [];
      let p = cur;
      while (p !== -1) {
        const px = p % nav.gridSize;
        const pz = Math.floor(p / nav.gridSize);
        path.push({
          x: nav.originX + px * nav.cellSize,
          y: nav.heights[p],
          z: nav.originZ + pz * nav.cellSize,
        });
        p = cameFrom[p];
      }
      path.reverse();
      return path;
    }

    closed[cur] = 1;
    const cx = cur % nav.gridSize;
    const cz = Math.floor(cur / nav.gridSize);

    for (let oz = -1; oz <= 1; oz++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (ox === 0 && oz === 0) continue;
        const nx = cx + ox;
        const nz = cz + oz;
        if (nx < 0 || nz < 0 || nx >= nav.gridSize || nz >= nav.gridSize) continue;
        const ni = nz * nav.gridSize + nx;
        if (closed[ni] || nav.cells[ni] === 0) continue;
        const stepCost = ox !== 0 && oz !== 0 ? 1.4142 : 1;
        const tentative = gScore[cur] + stepCost;
        if (tentative < gScore[ni]) {
          cameFrom[ni] = cur;
          gScore[ni] = tentative;
          fScore[ni] = tentative + heuristic(ni);
          if (!inOpen[ni]) {
            open.push(ni);
            inOpen[ni] = 1;
          }
        }
      }
    }
  }

  return [];
}

/**
 * Generates the complete `tile.json` manifest and `tile.navmesh.start.txt`
 * for the given island seed & preset.
 */
export function generateTileManifest(
  config: IslandMapConfig = DEFAULT_ISLAND_CONFIG,
): {
  manifest: IslandTileManifest;
  navmesh: IslandNavmeshGrid;
  navmeshTxt: string;
} {
  const normalized = setIslandConfig(config);
  const layout = getActiveIslandLayout();
  const landmarks = computeIslandLandmarks(normalized);
  const zones = buildIslandZoneManifests(normalized.seed);

  const allColliders: WorldCollider[] = [];
  let totalProps = 0;
  for (const zId of ZONE_ORDER) {
    const zm = zones[zId];
    allColliders.push(...zm.colliders);
    totalProps +=
      zm.conifers.length +
      zm.broadleafs.length +
      zm.palms.length +
      zm.ferns.length +
      zm.grassTufts.length +
      zm.rocks.length +
      zm.monoliths.length +
      zm.berries.length;
  }

  for (let i = 0; i < landmarks.boneYards.length; i++) {
    const by = landmarks.boneYards[i];
    if (by.kind === 'skull') {
      allColliders.push({
        x: by.x,
        y: by.y,
        z: by.z,
        radius: 1.35 * by.scale,
        kind: 'rock',
        zoneId: classifyZoneForPoint(by.x, by.z),
        propIndex: 900 + i,
      });
    }
  }
  for (let i = 0; i < landmarks.passageArches.length; i++) {
    const arch = landmarks.passageArches[i];
    const cos = Math.cos(arch.rotY);
    const sin = Math.sin(arch.rotY);
    for (const side of [-1, 1]) {
      const px = arch.x + cos * side * 2.55 * arch.scale;
      const pz = arch.z - sin * side * 2.55 * arch.scale;
      allColliders.push({
        x: px,
        y: arch.y,
        z: pz,
        radius: 1.2 * arch.scale,
        kind: 'rock',
        zoneId: classifyZoneForPoint(px, pz),
        propIndex: 920 + i * 2 + (side > 0 ? 1 : 0),
      });
    }
  }

  for (let i = 0; i < landmarks.sharpenRocks.length; i++) {
    const sr = landmarks.sharpenRocks[i];
    allColliders.push({
      x: sr.x,
      y: sr.y,
      z: sr.z,
      radius: 1.3 * sr.scale,
      kind: 'rock',
      zoneId: classifyZoneForPoint(sr.x, sr.z),
      propIndex: 940 + i,
    });
  }

  const navmesh = generateIslandNavmesh(normalized, allColliders, landmarks, 5.0);
  const navmeshTxt = serializeNavmeshTxt(navmesh);

  const spawnY = getTerrainHeight(layout.nestPos.x, layout.nestPos.z);
  const manifest: IslandTileManifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    config: normalized,
    islandSize: ISLAND_SIZE,
    islandRadius: ISLAND_RADIUS,
    waterLevel: WATER_LEVEL,
    spawn: { x: layout.nestPos.x, y: spawnY, z: layout.nestPos.z },
    biomes: {
      lagoonCenter: { ...layout.lagoonCenter },
      ridgeCenter: { ...layout.ridgeCenter },
      bluffCenter: { ...layout.bluffCenter },
    },
    shrines: layout.shrineSpots.map(([x, z]) => ({
      x,
      y: getTerrainHeight(x, z),
      z,
    })),
    landmarks,
    zones: zones as Record<BiomeZoneId, typeof zones[BiomeZoneId]>,
    stats: {
      totalProps,
      totalColliders: allColliders.length,
      walkableCells: navmesh.walkableCount,
      gridSize: navmesh.gridSize,
      cellSize: navmesh.cellSize,
    },
  };

  return { manifest, navmesh, navmeshTxt };
}

/**
 * Builds clean, texture-free vertex-colored Three.js Scenes for exporting
 * `island.glb` and `island_shadow.glb` in either the Browser or Node.js CLI.
 */
export function buildExportableIslandScene(
  config: IslandMapConfig = DEFAULT_ISLAND_CONFIG,
  segments = 112,
): {
  islandScene: THREE.Group;
  shadowScene: THREE.Group;
  landmarks: IslandLandmarks;
  dispose: () => void;
} {
  const disposables: Array<{ dispose: () => void }> = [];
  const { terrainGeometry, shadowGeometry } = buildTerrainGeometryData(config, segments);
  const landmarks = computeIslandLandmarks(config);
  disposables.push(terrainGeometry, shadowGeometry);

  const islandScene = new THREE.Group();
  islandScene.name = 'dino3d_island_root';

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0.02,
  });
  disposables.push(terrainMat);
  const terrainMesh = new THREE.Mesh(terrainGeometry, terrainMat);
  terrainMesh.name = 'island_terrain';
  islandScene.add(terrainMesh);

  const lmGroup = new THREE.Group();
  lmGroup.name = 'island_landmarks';
  const lmMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    metalness: 0.04,
  });
  disposables.push(lmMat);

  for (const br of landmarks.bridges) {
    const g = createBridgeGeometry(br);
    disposables.push(g);
    const m = new THREE.Mesh(g, lmMat);
    m.name = 'bridge';
    m.position.set(br.x, br.y, br.z);
    m.rotation.y = br.rotY;
    lmGroup.add(m);
  }
  for (let i = 0; i < landmarks.mudpools.length; i++) {
    const mp = landmarks.mudpools[i];
    const g = createMudpoolRimGeometry(mp.radius);
    disposables.push(g);
    const m = new THREE.Mesh(g, lmMat);
    m.name = `mudpool_${i}`;
    m.position.set(mp.x, mp.y + 0.08, mp.z);
    m.rotation.y = mp.rot;
    lmGroup.add(m);
  }
  for (let i = 0; i < landmarks.boneYards.length; i++) {
    const by = landmarks.boneYards[i];
    const g = createBoneYardGeometry(by.kind);
    disposables.push(g);
    const m = new THREE.Mesh(g, lmMat);
    m.name = `bone_${by.kind}_${i}`;
    m.position.set(by.x, by.y - 0.1, by.z);
    m.rotation.y = by.rotY;
    m.scale.setScalar(by.scale);
    lmGroup.add(m);
  }
  for (let i = 0; i < landmarks.passageArches.length; i++) {
    const arch = landmarks.passageArches[i];
    const g = createPassageArchGeometry();
    disposables.push(g);
    const m = new THREE.Mesh(g, lmMat);
    m.name = `passage_arch_${i}`;
    m.position.set(arch.x, arch.y - 0.25, arch.z);
    m.rotation.y = arch.rotY;
    m.scale.setScalar(arch.scale);
    lmGroup.add(m);
  }
  {
    const travG = createTraverseSteppingRocks();
    disposables.push(travG);
    const p = landmarks.plateau;
    const rx = p.x + Math.cos(p.rampAngle) * (p.radius * 0.72);
    const rz = p.z + Math.sin(p.rampAngle) * (p.radius * 0.72);
    const travM = new THREE.Mesh(travG, lmMat);
    travM.name = 'plateau_traverse_rocks';
    travM.position.set(rx, getTerrainHeight(rx, rz) - 0.15, rz);
    travM.rotation.y = Math.atan2(p.x - rx, p.z - rz);
    lmGroup.add(travM);
  }

  const addBakedMeshBatch = (
    prefix: string,
    geo: THREE.BufferGeometry,
    items: Array<{ x: number; y: number; z: number; scale: number; rot: number }>,
  ) => {
    disposables.push(geo);
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const m = new THREE.Mesh(geo, lmMat);
      m.name = `${prefix}_${i}`;
      m.position.set(it.x, it.y, it.z);
      m.rotation.y = it.rot;
      m.scale.setScalar(it.scale);
      lmGroup.add(m);
    }
  };
  addBakedMeshBatch('exotic_plant', createExoticPlantGeometry(), landmarks.exoticPlants);
  addBakedMeshBatch('mushroom', createMushroomGeometry(), landmarks.mushrooms);
  addBakedMeshBatch('driftwood', createDriftwoodGeometry(), landmarks.driftwood);
  {
    const srGeo = createSharpenRockGeometry();
    disposables.push(srGeo);
    for (let i = 0; i < landmarks.sharpenRocks.length; i++) {
      const sr = landmarks.sharpenRocks[i];
      const m = new THREE.Mesh(srGeo, lmMat);
      m.name = `sharpen_rock_${i}`;
      m.position.set(sr.x, sr.y - 0.12, sr.z);
      m.rotation.y = sr.rotY;
      m.scale.setScalar(sr.scale);
      lmGroup.add(m);
    }
  }

  {
    const fgGeo = createFlowerGateGeometry();
    const bmGeo = createBounceMushroomGeometry();
    const secGeo = createSecretRockGeometry();
    const btGeo = createBananaTreeGeometry();
    disposables.push(fgGeo, bmGeo, secGeo, btGeo);
    for (let i = 0; i < landmarks.flowerGates.length; i++) {
      const fg = landmarks.flowerGates[i];
      const m = new THREE.Mesh(fgGeo, lmMat);
      m.name = `flower_gate_${i}`;
      m.position.set(fg.x, fg.y - 0.15, fg.z);
      m.rotation.y = fg.rotY;
      m.scale.setScalar(fg.scale);
      lmGroup.add(m);
    }
    for (let i = 0; i < landmarks.bounceMushrooms.length; i++) {
      const bm = landmarks.bounceMushrooms[i];
      const m = new THREE.Mesh(bmGeo, lmMat);
      m.name = `bounce_mushroom_${i}`;
      m.position.set(bm.x, bm.y - 0.08, bm.z);
      lmGroup.add(m);
    }
    for (let i = 0; i < landmarks.secretRocks.length; i++) {
      const sr = landmarks.secretRocks[i];
      const m = new THREE.Mesh(secGeo, lmMat);
      m.name = `secret_rock_${i}`;
      m.position.set(sr.x, sr.y - 0.18, sr.z);
      m.rotation.y = sr.rotY;
      m.scale.setScalar(sr.scale);
      lmGroup.add(m);
    }
    for (let i = 0; i < landmarks.bananaTrees.length; i++) {
      const bt = landmarks.bananaTrees[i];
      const m = new THREE.Mesh(btGeo, lmMat);
      m.name = `banana_tree_${i}`;
      m.position.set(bt.x, bt.y - 0.1, bt.z);
      m.rotation.y = bt.rotY;
      m.scale.setScalar(bt.scale);
      lmGroup.add(m);
    }
  }

  islandScene.add(lmGroup);

  const shadowScene = new THREE.Group();
  shadowScene.name = 'dino3d_island_shadow_root';
  const shadowMat = new THREE.MeshBasicMaterial({ color: '#111111' });
  disposables.push(shadowMat);
  const shadowMesh = new THREE.Mesh(shadowGeometry, shadowMat);
  shadowMesh.name = 'island_shadow';
  shadowScene.add(shadowMesh);

  return {
    islandScene,
    shadowScene,
    landmarks,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export { buildIslandLandmarksGroup };
