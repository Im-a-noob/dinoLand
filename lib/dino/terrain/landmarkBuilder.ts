import * as THREE from 'three';
import {
  DEFAULT_ISLAND_SEED,
  type ExoticFoodKind,
  type ExoticFoodNode,
  type IslandBananaTreeLandmark,
  type IslandBoneYardLandmark,
  type IslandBounceMushroomLandmark,
  type IslandBridgeLandmark,
  type IslandFlowerGateLandmark,
  type IslandLandmarks,
  type IslandMapConfig,
  type IslandMudpoolLandmark,
  type IslandPassageArchLandmark,
  type IslandSecretRockLandmark,
  type IslandSharpenRockLandmark,
  type IslandWaterfallLandmark,
  type IslandWildEggLandmark,
  type PropPlacement,
  type WorldCollider,
  WATER_LEVEL,
} from './terrainTypes';
import {
  classifyZoneForPoint,
  getActiveIslandLayout,
  getIslandConfig,
  getTerrainHeight,
  hash2,
  setIslandConfig,
} from './heightfield';

function mergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  });
  let totalVerts = 0;
  for (const g of normalized) {
    totalVerts += g.attributes.position.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  let offset = 0;
  for (const g of normalized) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute | undefined;
    positions.set(p.array as Float32Array, offset * 3);
    normals.set(n.array as Float32Array, offset * 3);
    if (u && u.count === p.count) {
      uvs.set(u.array as Float32Array, offset * 2);
    } else {
      for (let i = 0; i < p.count; i++) {
        uvs[(offset + i) * 2] = Math.atan2(p.getZ(i), p.getX(i)) / (Math.PI * 2) + 0.5;
        uvs[(offset + i) * 2 + 1] = p.getY(i) * 0.45;
      }
    }
    offset += p.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

function bakeVertexColors(
  geo: THREE.BufferGeometry,
  baseHex: string,
  cavityHex: string,
  topHex: string,
  minY: number,
  maxY: number,
): void {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const colors = new Float32Array(pos.count * 3);
  const cBase = new THREE.Color(baseHex);
  const cCav = new THREE.Color(cavityHex);
  const cTop = new THREE.Color(topHex);
  const cOut = new THREE.Color();
  const spanY = Math.max(0.01, maxY - minY);

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ny = nrm.getY(i);
    const hT = THREE.MathUtils.clamp((vy - minY) / spanY, 0, 1);
    const downMask = THREE.MathUtils.clamp(-ny * 0.65 + (1 - hT) * 0.55, 0, 1);
    const upMask = THREE.MathUtils.clamp(ny * 0.6 + hT * 0.45, 0, 1);
    const grain = (hash2(vx * 2.7 + vy * 1.4, vz * 2.7) - 0.5) * 0.05;

    cOut.copy(cBase);
    cOut.lerp(cCav, downMask * 0.5);
    cOut.lerp(cTop, upMask * 0.35);
    cOut.offsetHSL(0, 0, grain);
    colors[i * 3] = cOut.r;
    colors[i * 3 + 1] = cOut.g;
    colors[i * 3 + 2] = cOut.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

function createSeededRand(seed: number): () => number {
  let s = Math.abs(Math.floor(seed)) % 2147483647;
  if (s <= 0) s = DEFAULT_ISLAND_SEED;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Pure deterministic landmark layout calculator (zero DOM/Canvas usage so
 * browser runtime and Node.js CLI map exporter produce identical placements).
 */
export function computeIslandLandmarks(config?: IslandMapConfig): IslandLandmarks {
  const prev = getIslandConfig();
  if (config) {
    setIslandConfig(config);
  }
  const layout = getActiveIslandLayout();
  const rand = createSeededRand(layout.config.seed + 9173);

  const mudpools: IslandMudpoolLandmark[] = layout.mudpools.map((mp) => ({
    x: mp.x,
    y: getTerrainHeight(mp.x, mp.z),
    z: mp.z,
    radius: mp.radius,
    rot: mp.rot,
  }));

  const bridge: IslandBridgeLandmark = {
    ...layout.bridge,
    y: Math.max(WATER_LEVEL + 1.05, layout.bridge.y),
  };

  // Fossil Bone Yards (Giant Ribcage Arch, Bleached Skull, Spine)
  const boneAngles = [0.62, -2.15, 2.25, -0.55, 1.35];
  const boneYards: IslandBoneYardLandmark[] = [];
  const boneKinds: Array<'ribcage' | 'skull' | 'spine'> = ['ribcage', 'skull', 'spine'];
  for (let i = 0; i < boneAngles.length; i++) {
    const ba = boneAngles[i] + (rand() - 0.5) * 0.25;
    const br = i === 0 ? 152 : 98 + rand() * 38;
    const bx = Math.cos(ba) * br;
    const bz = Math.sin(ba) * br;
    const by = getTerrainHeight(bx, bz);
    if (by > WATER_LEVEL + 0.35) {
      boneYards.push({
        x: bx,
        y: by,
        z: bz,
        scale: i === 0 ? 1.35 : 0.98 + rand() * 0.28,
        rotY: ba + Math.PI * 0.5,
        kind: boneKinds[i % boneKinds.length],
      });
    }
  }

  // Stone Passage Rock Arches framing trails toward Basalt Ridge & Mossy Bluffs
  const archX = (layout.nestPos.x + layout.ridgeCenter.x) * 0.5 + 8;
  const archZ = (layout.nestPos.z + layout.ridgeCenter.z) * 0.5 + 4;
  const archRot = Math.atan2(
    layout.ridgeCenter.x - layout.nestPos.x,
    layout.ridgeCenter.z - layout.nestPos.z,
  );
  const arch2X = (layout.lagoonCenter.x + layout.bluffCenter.x) * 0.5 - 4;
  const arch2Z = (layout.lagoonCenter.z + layout.bluffCenter.z) * 0.5 + 6;
  const arch2Rot = Math.atan2(
    layout.bluffCenter.x - layout.lagoonCenter.x,
    layout.bluffCenter.z - layout.lagoonCenter.z,
  );
  const passageArches: IslandPassageArchLandmark[] = [
    {
      x: archX,
      y: getTerrainHeight(archX, archZ),
      z: archZ,
      scale: 1.25,
      rotY: archRot,
    },
    {
      x: arch2X,
      y: getTerrainHeight(arch2X, arch2Z),
      z: arch2Z,
      scale: 1.2,
      rotY: arch2Rot,
    },
  ];

  // Coastal & Riverbank Driftwood
  const driftwood: PropPlacement[] = [];
  for (let i = 0; i < 32 && driftwood.length < 20; i++) {
    const a = (i / 32) * Math.PI * 2 + rand() * 0.28;
    const r = 152 + rand() * 44;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y >= WATER_LEVEL + 0.08 && y <= WATER_LEVEL + 1.55) {
      driftwood.push({ x, y, z, scale: 0.9 + rand() * 0.6, rot: rand() * Math.PI * 2 });
    }
  }

  // Exotic Magenta/Coral Spiky Bromeliad Plants (Dino Simulator visual pop near nest & valley)
  const exoticPlants: PropPlacement[] = [];
  for (let i = 0; i < 130 && exoticPlants.length < 56; i++) {
    const nearNest = i < 20;
    const a = rand() * Math.PI * 2;
    const r = nearNest ? 5.0 + rand() * 13 : 20 + Math.sqrt(rand()) * 130;
    const cx = nearNest ? layout.nestPos.x : 0;
    const cz = nearNest ? layout.nestPos.z : 0;
    const x = cx + Math.cos(a) * r;
    const z = cz + Math.sin(a) * r;
    const y = getTerrainHeight(x, z);
    if (y < 0.75 || y > 7.5) continue;
    if (Math.hypot(x - layout.nestPos.x, z - layout.nestPos.z) < 4.2) continue;
    exoticPlants.push({ x, y, z, scale: 0.85 + rand() * 0.55, rot: rand() * Math.PI * 2 });
  }

  // Glowing Prehistoric Mushrooms near Mossy Bluffs & Mudpools
  const mushrooms: PropPlacement[] = [];
  for (let i = 0; i < 95 && mushrooms.length < 44; i++) {
    const anchor =
      i < 24 && mudpools.length > 0
        ? mudpools[i % mudpools.length]
        : layout.bluffCenter;
    const a = rand() * Math.PI * 2;
    const rad = i < 24 ? 5.0 + rand() * 6.5 : 10 + rand() * 38;
    const x = anchor.x + Math.cos(a) * rad;
    const z = anchor.z + Math.sin(a) * rad;
    const y = getTerrainHeight(x, z);
    if (y < 0.4 || y > 9.5) continue;
    mushrooms.push({ x, y, z, scale: 0.8 + rand() * 0.65, rot: rand() * Math.PI * 2 });
  }

  // Underwater Seaweed & Kelp in Shallow Lagoon & Coastal Seabed
  const seaweed: PropPlacement[] = [];
  for (let i = 0; i < 180 && seaweed.length < 72; i++) {
    const inLagoon = i < 36;
    const a = rand() * Math.PI * 2;
    const x = inLagoon
      ? layout.lagoonCenter.x + Math.cos(a) * (6 + rand() * 28)
      : Math.cos(a) * (174 + rand() * 42);
    const z = inLagoon
      ? layout.lagoonCenter.z + Math.sin(a) * (6 + rand() * 28)
      : Math.sin(a) * (174 + rand() * 42);
    const y = getTerrainHeight(x, z);
    if (y < -4.2 || y > WATER_LEVEL - 0.35) continue;
    seaweed.push({ x, y, z, scale: 0.85 + rand() * 0.75, rot: rand() * Math.PI * 2 });
  }

  // Claw-Sharpening Whetstone Boulders near Nest clearing, Basalt Foothills & Mossy Bluffs
  const sharpenRocks: IslandSharpenRockLandmark[] = [];
  const sharpenCandidates: Array<[number, number]> = [
    [layout.nestPos.x + 11.0, layout.nestPos.z - 7.0],
    [layout.ridgeCenter.x - 30.0, layout.ridgeCenter.z + 32.0],
    [layout.bluffCenter.x + 28.0, layout.bluffCenter.z + 22.0],
  ];
  for (let i = 0; i < sharpenCandidates.length; i++) {
    const [sx, sz] = sharpenCandidates[i];
    const sy = getTerrainHeight(sx, sz);
    if (sy > WATER_LEVEL + 0.8) {
      sharpenRocks.push({
        x: sx,
        y: sy,
        z: sz,
        scale: 1.08 + i * 0.1,
        rotY: rand() * Math.PI * 2,
      });
    }
  }

  // Diverse Prehistoric Exotic Foods (Pineapples, Melons, Glow Shrooms, Radiant Superfruits, Super Steaks)
  const exoticFoods: IslandLandmarks['exoticFoods'] = [];
  const foodLabels: Record<ExoticFoodKind, string> = {
    pineapple: 'Golden Pineapple',
    melon: 'Jungle Melon',
    shroom: 'Glow Shroom',
    superfruit: 'Radiant Superfruit',
    supersteak: 'Prime Super Steak',
    banana: 'Sweet Banana Bunch',
  };
  const addFood = (kind: ExoticFoodKind, x: number, z: number, scale = 1.0) => {
    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 0.32) return;
    if (Math.hypot(x - layout.nestPos.x, z - layout.nestPos.z) < 4.2) return;
    exoticFoods.push({
      kind,
      label: foodLabels[kind],
      x,
      y,
      z,
      scale,
      rotY: rand() * Math.PI * 2,
    });
  };
  // Coastal & lagoon pineapples
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.35;
    const rad = i < 6 ? 28 + rand() * 10 : 148 + rand() * 30;
    const cx = i < 6 ? layout.lagoonCenter.x : 0;
    const cz = i < 6 ? layout.lagoonCenter.z : 0;
    addFood('pineapple', cx + Math.cos(a) * rad, cz + Math.sin(a) * rad, 1.08);
  }
  // Valley & hillside melons
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rand() * 0.4;
    const rad = 16 + rand() * 46;
    addFood('melon', layout.nestPos.x + Math.cos(a) * rad, layout.nestPos.z + Math.sin(a) * rad, 1.08);
  }
  // Bluff & mudpool glow shrooms
  for (let i = 0; i < 8; i++) {
    const anchor = i < 4 && mudpools.length > 0 ? mudpools[i % mudpools.length] : layout.bluffCenter;
    const a = rand() * Math.PI * 2;
    addFood('shroom', anchor.x + Math.cos(a) * (6.5 + rand() * 12), anchor.z + Math.sin(a) * (6.5 + rand() * 12), 1.05);
  }
  // Plateau & passage arch superfruits
  addFood('superfruit', layout.plateau.x + 2.5, layout.plateau.z - 2.5, 1.3);
  for (const arch of passageArches) {
    addFood('superfruit', arch.x, arch.z, 1.22);
  }
  // Prime Super Steaks near bone yard, ridge foothills & south cove hill
  if (boneYards.length > 0) {
    addFood('supersteak', boneYards[0].x + 3.4, boneYards[0].z + 2.4, 1.25);
  }
  addFood('supersteak', layout.ridgeCenter.x - 34, layout.ridgeCenter.z + 44, 1.25);
  if (layout.extraHills.length > 0) {
    addFood('supersteak', layout.extraHills[0].x + 14, layout.extraHills[0].z - 16, 1.22);
  }

  // Banana Trees (shake/bump to drop sweet bananas!)
  const bananaTrees: IslandLandmarks['bananaTrees'] = [];
  for (let i = 0; i < 32 && bananaTrees.length < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + rand() * 0.4;
    const r = 24 + rand() * 88;
    const bx = layout.nestPos.x * 0.35 + Math.cos(a) * r;
    const bz = layout.nestPos.z * 0.35 + Math.sin(a) * r;
    const by = getTerrainHeight(bx, bz);
    if (by < WATER_LEVEL + 0.9 || by > 9.5) continue;
    if (Math.hypot(bx - layout.nestPos.x, bz - layout.nestPos.z) < 10) continue;
    if (bananaTrees.some((bt) => Math.hypot(bt.x - bx, bt.z - bz) < 14)) continue;
    bananaTrees.push({
      x: bx,
      y: by,
      z: bz,
      scale: 1.0 + rand() * 0.32,
      rotY: rand() * Math.PI * 2,
    });
  }

  // Giant Bounce Mushrooms along valleys, lagoon shore, plateau approach & foothills
  const bounceMushrooms: IslandLandmarks['bounceMushrooms'] = [];
  const bounceSpots: Array<[number, number]> = [
    [layout.nestPos.x - 10, layout.nestPos.z + 14],
    [layout.plateau.x + 20, layout.plateau.z + 14],
    [layout.lagoonCenter.x + 34, layout.lagoonCenter.z - 18],
    [layout.bluffCenter.x + 34, layout.bluffCenter.z + 12],
    [layout.ridgeCenter.x - 42, layout.ridgeCenter.z + 24],
    [-44, -32],
    [54, -14],
    [-16, 76],
    [76, 56],
  ];
  for (const [bmx, bmz] of bounceSpots) {
    const bmy = getTerrainHeight(bmx, bmz);
    if (bmy > WATER_LEVEL + 0.5) {
      bounceMushrooms.push({ x: bmx, y: bmy, z: bmz, radius: 1.85 });
    }
  }

  // Scenic Flower Gates linking major island routes
  const fgX = (layout.nestPos.x + layout.lagoonCenter.x) * 0.5 + 3;
  const fgZ = (layout.nestPos.z + layout.lagoonCenter.z) * 0.5 - 6;
  const gateCandidates: Array<{ x: number; z: number; rotY: number; scale: number }> = [
    {
      x: fgX,
      z: fgZ,
      rotY: Math.atan2(layout.lagoonCenter.x - layout.nestPos.x, layout.lagoonCenter.z - layout.nestPos.z),
      scale: 1.15,
    },
    {
      x: (layout.nestPos.x + layout.ridgeCenter.x) * 0.45 - 6,
      z: (layout.nestPos.z + layout.ridgeCenter.z) * 0.45 + 10,
      rotY: archRot,
      scale: 1.18,
    },
    {
      x: (layout.lagoonCenter.x + layout.bluffCenter.x) * 0.48 + 8,
      z: (layout.lagoonCenter.z + layout.bluffCenter.z) * 0.48 - 6,
      rotY: arch2Rot,
      scale: 1.15,
    },
  ];
  const flowerGates: IslandLandmarks['flowerGates'] = [];
  for (const gc of gateCandidates) {
    const gy = getTerrainHeight(gc.x, gc.z);
    if (gy > WATER_LEVEL + 0.5) {
      flowerGates.push({ x: gc.x, y: gy, z: gc.z, rotY: gc.rotY, scale: gc.scale });
    }
  }

  // Destructible Secret Rocks guarding Superfruit/Supersteak treasures
  const secretRocks: IslandLandmarks['secretRocks'] = [];
  const secretSpots: Array<[number, number]> = [
    [layout.bluffCenter.x + 32, layout.bluffCenter.z + 20],
    [layout.ridgeCenter.x - 44, layout.ridgeCenter.z - 12],
    [layout.extraHills[1]?.x ?? 110, (layout.extraHills[1]?.z ?? 44) - 24],
    [layout.extraHills[0]?.x ?? -18, (layout.extraHills[0]?.z ?? 116) - 26],
  ];
  for (let i = 0; i < secretSpots.length; i++) {
    const [srx, srz] = secretSpots[i];
    const sry = getTerrainHeight(srx, srz);
    if (sry > WATER_LEVEL + 0.7) {
      secretRocks.push({
        x: srx,
        y: sry,
        z: srz,
        scale: 1.2,
        rotY: rand() * Math.PI * 2,
      });
      addFood(i % 2 === 0 ? 'superfruit' : 'supersteak', srx + 3.2, srz + 2.4, 1.28);
    }
  }

  // 5 Collectible Wild Spotted Eggs hidden across iconic island spots
  const eggPalette: Array<[string, string]> = [
    ['#FDE047', '#EA580C'],
    ['#67E8F9', '#0284C7'],
    ['#F9A8D4', '#BE185D'],
    ['#86EFAC', '#15803D'],
    ['#DDD6FE', '#7C3AED'],
  ];
  const gateAnchor = flowerGates[1] ?? flowerGates[0] ?? { x: fgX, z: fgZ };
  const eggCoords: Array<[number, number]> = [
    [layout.plateau.x - 2.6, layout.plateau.z + 2.8],
    [layout.waterfall.bottomX + 9.5, layout.waterfall.bottomZ + 7.5],
    [boneYards[0]?.x ?? 110, (boneYards[0]?.z ?? 90) - 4.0],
    [gateAnchor.x - 4.2, gateAnchor.z + 3.4],
    [(layout.extraHills[1]?.x ?? 118) - 18, (layout.extraHills[1]?.z ?? 42) - 12],
  ];
  const wildEggs: IslandLandmarks['wildEggs'] = [];
  for (let i = 0; i < eggCoords.length; i++) {
    const [ex, ez] = eggCoords[i];
    const ey = getTerrainHeight(ex, ez);
    if (ey > WATER_LEVEL + 0.25) {
      wildEggs.push({
        x: ex,
        y: ey,
        z: ez,
        colorHex: eggPalette[i][0],
        spotHex: eggPalette[i][1],
      });
    }
  }

  const waterfall: IslandWaterfallLandmark = {
    ...layout.waterfall,
    topY: Math.max(layout.waterfall.topY, getTerrainHeight(layout.waterfall.topX, layout.waterfall.topZ)),
  };

  if (config) {
    setIslandConfig(prev);
  }

  return {
    plateau: layout.plateau,
    waterfall,
    mudpools,
    bridges: [bridge],
    boneYards,
    passageArches,
    sharpenRocks,
    bananaTrees,
    bounceMushrooms,
    flowerGates,
    secretRocks,
    wildEggs,
    exoticFoods,
    driftwood,
    exoticPlants,
    mushrooms,
    seaweed,
  };
}

// ============================================================================
// SHARED PROCEDURAL GEOMETRY BUILDERS FOR LANDMARKS (Browser & GLB Exporter)
// ============================================================================

export function createBridgeGeometry(bridge: IslandBridgeLandmark): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const halfLen = bridge.length * 0.5;
  const halfW = bridge.width * 0.5;

  // Two arched side runner logs
  for (const side of [-1, 1]) {
    const segs = 10;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs;
      const t1 = (s + 1) / segs;
      const z0 = (t0 - 0.5) * bridge.length;
      const z1 = (t1 - 0.5) * bridge.length;
      const y0 = Math.cos((z0 / halfLen) * (Math.PI * 0.5)) * 0.52;
      const y1 = Math.cos((z1 / halfLen) * (Math.PI * 0.5)) * 0.52;
      const segLen = Math.hypot(z1 - z0, y1 - y0) + 0.08;
      const log = new THREE.CylinderGeometry(0.16, 0.17, segLen, 7);
      log.rotateX(Math.PI * 0.5 - Math.atan2(y1 - y0, z1 - z0));
      log.translate(side * (halfW - 0.18), (y0 + y1) * 0.5 - 0.08, (z0 + z1) * 0.5);
      parts.push(log);
    }
  }

  // Timber deck planks following the bridge arch
  const plankCount = 16;
  for (let p = 0; p < plankCount; p++) {
    const t = (p + 0.5) / plankCount - 0.5;
    const pz = t * (bridge.length - 0.5);
    const py = Math.cos((pz / halfLen) * (Math.PI * 0.5)) * 0.52;
    const plank = new THREE.BoxGeometry(bridge.width, 0.14, 0.62);
    plank.rotateY((hash2(p * 3.1, bridge.x) - 0.5) * 0.06);
    plank.translate(0, py + 0.02, pz);
    parts.push(plank);
  }

  // Stone anchor abutments + 4 corner timber posts
  for (const end of [-1, 1]) {
    const abutment = new THREE.BoxGeometry(bridge.width + 0.9, 1.35, 1.55);
    abutment.translate(0, -0.45, end * (halfLen - 0.25));
    parts.push(abutment);
    for (const side of [-1, 1]) {
      const post = new THREE.CylinderGeometry(0.14, 0.18, 1.45, 6);
      post.translate(side * (halfW + 0.05), 0.35, end * (halfLen - 0.8));
      parts.push(post);
    }
  }

  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#8A6240', '#4A3320', '#B3895E', -0.9, 1.1);
  return geo;
}

export function createBoneYardGeometry(kind: IslandBoneYardLandmark['kind']): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  if (kind === 'ribcage') {
    // 5 pairs of towering curved prehistoric ribs + central spine beam
    const spine = new THREE.CylinderGeometry(0.28, 0.34, 6.2, 7);
    spine.rotateX(Math.PI * 0.5);
    spine.translate(0, 0.4, 0);
    parts.push(spine);
    for (let r = 0; r < 5; r++) {
      const zOff = (r - 2) * 1.18;
      const archR = 2.1 - Math.abs(r - 2) * 0.28;
      for (const side of [-1, 1]) {
        const rib = new THREE.TorusGeometry(archR, 0.16, 6, 12, Math.PI * 0.72);
        rib.rotateY(side > 0 ? 0 : Math.PI);
        rib.rotateZ(-0.22 * side);
        rib.translate(side * 0.15, 0.45, zOff);
        parts.push(rib);
      }
    }
  } else if (kind === 'skull') {
    const cranium = new THREE.DodecahedronGeometry(1.15, 1);
    cranium.scale(0.95, 0.85, 1.35);
    cranium.translate(0, 0.95, -0.35);
    parts.push(cranium);
    const snout = new THREE.CylinderGeometry(0.42, 0.82, 1.9, 7);
    snout.rotateX(Math.PI * 0.44);
    snout.translate(0, 0.72, 1.05);
    parts.push(snout);
    for (const side of [-1, 1]) {
      const horn = new THREE.ConeGeometry(0.2, 1.05, 6);
      horn.rotateX(-0.55);
      horn.rotateZ(-0.25 * side);
      horn.translate(side * 0.65, 1.65, -0.45);
      parts.push(horn);
    }
  } else {
    // Segmented fossil spine
    for (let v = 0; v < 7; v++) {
      const seg = new THREE.CylinderGeometry(0.32, 0.36, 0.58, 7);
      seg.rotateX(Math.PI * 0.5);
      seg.translate(Math.sin(v * 0.45) * 0.35, 0.34, (v - 3) * 0.72);
      parts.push(seg);
      const fin = new THREE.BoxGeometry(0.14, 0.72, 0.28);
      fin.translate(Math.sin(v * 0.45) * 0.35, 0.72, (v - 3) * 0.72);
      parts.push(fin);
    }
  }
  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#E4DAC2', '#8D8069', '#F7F1E1', 0, 2.8);
  return geo;
}

export function createPassageArchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const pillar = new THREE.DodecahedronGeometry(1.45, 1);
    pillar.scale(0.85, 2.35, 0.95);
    pillar.rotateZ(side * 0.14);
    pillar.translate(side * 2.55, 2.1, 0);
    parts.push(pillar);
  }
  const lintel = new THREE.DodecahedronGeometry(1.7, 1);
  lintel.scale(2.45, 0.72, 0.9);
  lintel.translate(0, 4.75, 0);
  parts.push(lintel);

  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#6F6A62', '#3A3733', '#999286', 0, 5.4);
  return geo;
}

export function createTraverseSteppingRocks(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stepCount = 5;
  for (let i = 0; i < stepCount; i++) {
    const slab = new THREE.DodecahedronGeometry(1.05 - i * 0.08, 1);
    slab.scale(1.45, 0.48, 1.15);
    slab.translate((i % 2 === 0 ? 1 : -1) * 0.45, 0.22, i * 2.1);
    parts.push(slab);
  }
  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#78726A', '#413D39', '#A39B8F', 0, 1.2);
  return geo;
}

export function createExoticPlantGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const spikes = 9;
  for (let i = 0; i < spikes; i++) {
    const a = (i / spikes) * Math.PI * 2 + (i % 2) * 0.18;
    const h = 1.25 + (i % 3) * 0.38;
    const spike = new THREE.ConeGeometry(0.18, h, 5);
    spike.translate(0, h * 0.5, 0);
    spike.rotateX(0.32 + (i % 2) * 0.22);
    spike.rotateY(a);
    parts.push(spike);
  }
  const core = new THREE.IcosahedronGeometry(0.32, 0);
  core.translate(0, 0.28, 0);
  parts.push(core);
  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#D9268B', '#6E1349', '#FF6EC7', 0, 1.65);
  return geo;
}

export function createMushroomGeometry(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.11, 0.17, 0.72, 6);
  stem.translate(0, 0.36, 0);
  const cap = new THREE.ConeGeometry(0.55, 0.42, 8);
  cap.translate(0, 0.82, 0);
  const geo = mergeGeometries([stem, cap]);
  bakeVertexColors(geo, '#4FD1C5', '#274847', '#99F6E4', 0, 1.1);
  return geo;
}

export function createDriftwoodGeometry(): THREE.BufferGeometry {
  const log = new THREE.CylinderGeometry(0.18, 0.28, 3.2, 6);
  log.rotateZ(Math.PI * 0.47);
  log.translate(0, 0.2, 0);
  const branch = new THREE.CylinderGeometry(0.08, 0.14, 1.2, 5);
  branch.rotateZ(0.85);
  branch.rotateY(0.4);
  branch.translate(0.5, 0.52, 0.2);
  const geo = mergeGeometries([log, branch]);
  bakeVertexColors(geo, '#9D8A74', '#52463A', '#C9B8A3', 0, 1.0);
  return geo;
}

export function createSeaweedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let b = 0; b < 4; b++) {
    const blade = new THREE.PlaneGeometry(0.36, 1.85, 1, 4);
    const p = blade.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) + 0.92;
      const t = y / 1.85;
      p.setY(i, y);
      p.setX(i, p.getX(i) * (1 - t * 0.68) + Math.sin(t * Math.PI * 2 + b) * 0.14);
    }
    blade.rotateY((b / 4) * Math.PI);
    blade.translate((b - 1.5) * 0.14, 0, ((b % 2) - 0.5) * 0.14);
    blade.computeVertexNormals();
    parts.push(blade);
  }
  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#1E7A5F', '#0C3B31', '#4ADE80', 0, 1.85);
  return geo;
}

export function createMudpoolRimGeometry(radius: number): THREE.BufferGeometry {
  const rim = new THREE.TorusGeometry(radius * 0.92, 0.36, 6, 18);
  rim.rotateX(Math.PI * 0.5);
  const pos = rim.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const wob = (hash2(x * 0.7, z * 0.7) - 0.5) * 0.45;
    pos.setX(i, x + wob * 0.4);
    pos.setZ(i, z + wob * 0.4);
  }
  rim.computeVertexNormals();
  bakeVertexColors(rim, '#523F2E', '#2A1F16', '#6E5640', -0.4, 0.4);
  return rim;
}

export function createWaterfallCascadeGeometry(wf: IslandWaterfallLandmark): THREE.BufferGeometry {
  const dx = wf.bottomX - wf.topX;
  const dz = wf.bottomZ - wf.topZ;
  const horizLen = Math.max(1, Math.hypot(dx, dz));
  const dropH = Math.max(2, wf.topY - wf.bottomY);
  const geo = new THREE.PlaneGeometry(wf.width, horizLen, 6, 14);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const rawZ = pos.getY(i); // -horizLen/2 .. +horizLen/2
    const t = THREE.MathUtils.clamp((rawZ + horizLen * 0.5) / horizLen, 0, 1);
    // Natural ballistic water cascade curve
    const forward = Math.pow(t, 0.72) * horizLen;
    const y = wf.topY - Math.pow(t, 1.55) * dropH;
    pos.setXYZ(i, px, y, forward);
    uv.setXY(i, px / wf.width + 0.5, t * 2.5);
  }
  geo.rotateY(wf.facingAngle);
  geo.translate(wf.topX, 0, wf.topZ);
  geo.computeVertexNormals();
  return geo;
}

export function createSharpenRockGeometry(): THREE.BufferGeometry {
  const base = new THREE.DodecahedronGeometry(1.15, 1);
  base.scale(1.25, 0.92, 0.85);
  base.rotateX(-0.28);
  base.translate(0, 0.65, 0);
  const slash1 = new THREE.BoxGeometry(0.08, 0.72, 0.25);
  slash1.rotateZ(0.24);
  slash1.translate(-0.22, 0.92, 0.56);
  const slash2 = new THREE.BoxGeometry(0.08, 0.78, 0.25);
  slash2.rotateZ(0.24);
  slash2.translate(0.04, 0.98, 0.59);
  const slash3 = new THREE.BoxGeometry(0.08, 0.68, 0.25);
  slash3.rotateZ(0.24);
  slash3.translate(0.28, 0.9, 0.54);
  const geo = mergeGeometries([base, slash1, slash2, slash3]);
  bakeVertexColors(geo, '#64748B', '#334155', '#CBD5E1', 0, 1.5);
  return geo;
}

export function createExoticFoodGeometry(kind: ExoticFoodKind): THREE.BufferGeometry {
  if (kind === 'pineapple') {
    const body = new THREE.DodecahedronGeometry(0.42, 1);
    body.scale(0.85, 1.25, 0.85);
    body.translate(0, 0.52, 0);
    const crownParts: THREE.BufferGeometry[] = [body];
    for (let i = 0; i < 5; i++) {
      const leaf = new THREE.ConeGeometry(0.14, 0.48, 4);
      leaf.translate(0, 0.24, 0);
      leaf.rotateX(0.32);
      leaf.rotateY((i / 5) * Math.PI * 2);
      leaf.translate(0, 0.98, 0);
      crownParts.push(leaf);
    }
    const geo = mergeGeometries(crownParts);
    bakeVertexColors(geo, '#F59E0B', '#92400E', '#22C55E', 0.1, 1.45);
    return geo;
  }
  if (kind === 'melon') {
    const melon = new THREE.SphereGeometry(0.48, 10, 8);
    melon.scale(1.18, 0.88, 1.0);
    melon.translate(0, 0.44, 0);
    bakeVertexColors(melon, '#16A34A', '#14532D', '#BEF264', 0, 0.9);
    return melon;
  }
  if (kind === 'shroom') {
    const stem = new THREE.CylinderGeometry(0.14, 0.2, 0.55, 7);
    stem.translate(0, 0.28, 0);
    const cap = new THREE.SphereGeometry(0.46, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
    cap.translate(0, 0.52, 0);
    const geo = mergeGeometries([stem, cap]);
    bakeVertexColors(geo, '#A855F7', '#3B0764', '#2DD4BF', 0, 1.0);
    return geo;
  }
  if (kind === 'supersteak') {
    const slab = new THREE.CylinderGeometry(0.46, 0.48, 0.24, 9);
    slab.scale(1.25, 1.0, 0.85);
    slab.translate(0, 0.48, 0);
    const bone = new THREE.CylinderGeometry(0.11, 0.13, 0.72, 6);
    bone.rotateZ(Math.PI * 0.5);
    bone.translate(0.38, 0.48, 0);
    const geo = mergeGeometries([slab, bone]);
    bakeVertexColors(geo, '#EF4444', '#991B1B', '#FEE2E2', 0.3, 0.65);
    return geo;
  }
  if (kind === 'banana') {
    const parts: THREE.BufferGeometry[] = [];
    for (let b = -1; b <= 1; b++) {
      const ban = new THREE.CylinderGeometry(0.08, 0.11, 0.64, 6);
      ban.rotateZ(0.45);
      ban.rotateY(b * 0.35);
      ban.translate(b * 0.12, 0.42, 0);
      parts.push(ban);
    }
    const geo = mergeGeometries(parts);
    bakeVertexColors(geo, '#FACC15', '#A16207', '#FEF08A', 0.1, 0.75);
    return geo;
  }
  // Radiant superfruit
  const orb = new THREE.IcosahedronGeometry(0.46, 1);
  orb.translate(0, 0.62, 0);
  const ring = new THREE.TorusGeometry(0.56, 0.07, 5, 12);
  ring.rotateX(Math.PI * 0.42);
  ring.translate(0, 0.62, 0);
  const geo = mergeGeometries([orb, ring]);
  bakeVertexColors(geo, '#FB7185', '#9F1239', '#FDE047', 0.15, 1.15);
  return geo;
}

export function createBananaTreeGeometry(): THREE.BufferGeometry {
  const trunk = new THREE.CylinderGeometry(0.2, 0.32, 3.4, 7);
  trunk.translate(0, 1.7, 0);
  const parts: THREE.BufferGeometry[] = [trunk];
  for (let i = 0; i < 6; i++) {
    const leaf = new THREE.PlaneGeometry(0.85, 2.3, 2, 3);
    const p = leaf.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) {
      const t = (p.getY(k) + 1.15) / 2.3;
      p.setZ(k, t * 2.1);
      p.setY(k, Math.sin(t * Math.PI * 0.75) * 0.7 - t * t * 0.65);
    }
    leaf.rotateY((i / 6) * Math.PI * 2);
    leaf.translate(0, 3.35, 0);
    leaf.computeVertexNormals();
    parts.push(leaf);
  }
  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#65A30D', '#3F6212', '#BEF264', 0, 4.2);
  return geo;
}

export function createBounceMushroomGeometry(): THREE.BufferGeometry {
  const stem = new THREE.CylinderGeometry(0.42, 0.56, 1.15, 8);
  stem.translate(0, 0.55, 0);
  const cap = new THREE.SphereGeometry(1.55, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52);
  cap.scale(1.0, 0.65, 1.0);
  cap.translate(0, 1.05, 0);
  const parts: THREE.BufferGeometry[] = [stem, cap];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spot = new THREE.SphereGeometry(0.24, 6, 5);
    spot.translate(Math.cos(a) * 0.95, 1.48, Math.sin(a) * 0.95);
    parts.push(spot);
  }
  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#EC4899', '#831843', '#FDE047', 0, 2.0);
  return geo;
}

export function createFlowerGateGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const post = new THREE.CylinderGeometry(0.26, 0.34, 4.4, 7);
    post.translate(side * 2.6, 2.2, 0);
    parts.push(post);
  }
  const arch = new THREE.TorusGeometry(2.6, 0.32, 7, 16, Math.PI);
  arch.translate(0, 4.2, 0);
  parts.push(arch);
  for (let f = 0; f < 9; f++) {
    const a = (f / 8) * Math.PI;
    const blossom = new THREE.IcosahedronGeometry(0.38, 0);
    blossom.translate(Math.cos(a) * 2.65, 4.25 + Math.sin(a) * 2.65, 0.25);
    parts.push(blossom);
  }
  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#F472B6', '#15803D', '#FDE047', 0, 7.2);
  return geo;
}

export function createSecretRockGeometry(): THREE.BufferGeometry {
  const main = new THREE.DodecahedronGeometry(2.15, 1);
  main.scale(1.25, 1.15, 0.92);
  main.translate(0, 1.75, 0);
  const crystal = new THREE.OctahedronGeometry(0.62, 0);
  crystal.translate(0.5, 2.95, 0.6);
  const geo = mergeGeometries([main, crystal]);
  bakeVertexColors(geo, '#8B5CF6', '#334155', '#38BDF8', 0, 3.6);
  return geo;
}

export function createWildEggGeometry(colorHex: string, spotHex: string): THREE.BufferGeometry {
  const shell = new THREE.SphereGeometry(0.52, 12, 10);
  shell.scale(0.84, 1.22, 0.84);
  shell.translate(0, 0.56, 0);
  const geo = mergeGeometries([shell]);
  bakeVertexColors(geo, colorHex, spotHex, '#FFFFFF', 0, 1.2);
  return geo;
}

export function createTortoiseGeometry(): THREE.BufferGeometry {
  const shell = new THREE.SphereGeometry(0.45, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  shell.scale(1.0, 0.72, 1.24);
  shell.translate(0, 0.16, 0);
  const head = new THREE.SphereGeometry(0.14, 6, 6);
  head.translate(0, 0.22, 0.62);
  const parts: THREE.BufferGeometry[] = [shell, head];
  for (const sx of [-0.28, 0.28]) {
    for (const sz of [-0.3, 0.3]) {
      const leg = new THREE.CylinderGeometry(0.08, 0.09, 0.2, 5);
      leg.translate(sx, 0.1, sz);
      parts.push(leg);
    }
  }
  const geo = mergeGeometries(parts);
  bakeVertexColors(geo, '#65A30D', '#365314', '#D9F99D', 0, 0.55);
  return geo;
}

export function createCompyGeometry(): THREE.BufferGeometry {
  const body = new THREE.SphereGeometry(0.2, 7, 6);
  body.scale(0.8, 0.85, 1.5);
  body.translate(0, 0.36, 0);
  const neck = new THREE.CylinderGeometry(0.06, 0.1, 0.36, 5);
  neck.rotateX(0.45);
  neck.translate(0, 0.55, 0.26);
  const head = new THREE.ConeGeometry(0.09, 0.26, 5);
  head.rotateX(Math.PI * 0.5);
  head.translate(0, 0.68, 0.42);
  const tail = new THREE.ConeGeometry(0.08, 0.65, 5);
  tail.rotateX(-Math.PI * 0.5);
  tail.translate(0, 0.38, -0.52);
  const geo = mergeGeometries([body, neck, head, tail]);
  bakeVertexColors(geo, '#22C55E', '#14532D', '#FDE047', 0.15, 0.78);
  return geo;
}

export function updateExoticFoodNode(node: ExoticFoodNode): void {
  if (!node.mesh) return;
  node.mesh.visible = node.available;
  node.mesh.scale.setScalar(node.available ? node.scale : 0.001);
}

export interface IslandLandmarksRuntimeBundle {
  group: THREE.Group;
  colliders: WorldCollider[];
  exoticFoodNodes: ExoticFoodNode[];
  bananaTreeNodes: IslandBananaTreeLandmark[];
  bounceMushrooms: IslandBounceMushroomLandmark[];
  flowerGates: IslandFlowerGateLandmark[];
  secretRocks: IslandSecretRockLandmark[];
  wildEggs: IslandWildEggLandmark[];
  spawnDroppedBanana: (x: number, y: number, z: number) => void;
  update: (elapsed: number, dt?: number) => void;
}

/**
 * Builds the interactive, animated Three.js landmark group for the active island.
 */
export function buildIslandLandmarksGroup(
  landmarks: IslandLandmarks,
  shadowsEnabled: boolean,
  disposables: Array<{ dispose: () => void }>,
): IslandLandmarksRuntimeBundle {
  const group = new THREE.Group();
  group.name = 'island_landmarks_group';
  const colliders: WorldCollider[] = [];
  const uTime = { value: 0 };

  const stdVertexMat = (roughness = 0.88, metalness = 0.04) => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness,
      metalness,
      flatShading: false,
    });
    disposables.push(m);
    return m;
  };

  // 1. Timber River Bridges
  const bridgeMat = stdVertexMat(0.86, 0.04);
  for (const br of landmarks.bridges) {
    const geo = createBridgeGeometry(br);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, bridgeMat);
    mesh.name = 'landmark_river_bridge';
    mesh.position.set(br.x, br.y, br.z);
    mesh.rotation.y = br.rotY;
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // 2. Mudpools (Glossy Clay Rim + Bubbling Dark Mud Basin)
  const mudSurfaceMat = new THREE.MeshPhysicalMaterial({
    color: '#3D2B1F',
    roughness: 0.16,
    metalness: 0.06,
    clearcoat: 0.92,
    clearcoatRoughness: 0.12,
  });
  const mudRimMat = stdVertexMat(0.92, 0.02);
  disposables.push(mudSurfaceMat);

  for (let i = 0; i < landmarks.mudpools.length; i++) {
    const mp = landmarks.mudpools[i];
    const rimGeo = createMudpoolRimGeometry(mp.radius);
    const discGeo = new THREE.CircleGeometry(mp.radius * 0.9, 18);
    discGeo.rotateX(-Math.PI * 0.5);
    disposables.push(rimGeo, discGeo);

    const rim = new THREE.Mesh(rimGeo, mudRimMat);
    rim.position.set(mp.x, mp.y + 0.08, mp.z);
    rim.rotation.y = mp.rot;
    rim.receiveShadow = true;
    group.add(rim);

    const disc = new THREE.Mesh(discGeo, mudSurfaceMat);
    disc.name = `landmark_mudpool_${i}`;
    disc.position.set(mp.x, mp.y + 0.1, mp.z);
    disc.receiveShadow = true;
    group.add(disc);
  }

  // 3. Waterfall Cascade + Animated Scrolling Foam Shader + Plunge Mist Ring
  const wf = landmarks.waterfall;
  const wfGeo = createWaterfallCascadeGeometry(wf);
  const wfMat = new THREE.MeshPhysicalMaterial({
    color: '#8CE8F5',
    emissive: '#1D6B82',
    emissiveIntensity: 0.35,
    roughness: 0.12,
    metalness: 0.05,
    transparent: true,
    opacity: 0.84,
    side: THREE.DoubleSide,
  });
  wfMat.customProgramCacheKey = () => 'prehistoric_waterfall_cascade_v2';
  wfMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWfTime = uTime;
    shader.vertexShader =
      `varying vec2 vWfUv;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vWfUv = uv;
      `,
    );
    shader.fragmentShader =
      `uniform float uWfTime;\nvarying vec2 vWfUv;\n` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float flow = fract(vWfUv.y - uWfTime * 1.45);
      float streak1 = sin(vWfUv.x * 24.0 + sin(vWfUv.y * 8.0 - uWfTime * 6.0)) * 0.5 + 0.5;
      float streak2 = sin((vWfUv.y - uWfTime * 2.1) * 18.0 + vWfUv.x * 9.0) * 0.5 + 0.5;
      float foam = smoothstep(0.55, 0.95, streak1 * 0.6 + streak2 * 0.5) + smoothstep(0.76, 1.0, vWfUv.y * 0.4) * 0.55;
      diffuseColor.rgb = mix(vec3(0.22, 0.68, 0.82), vec3(0.92, 0.98, 1.0), clamp(foam, 0.0, 1.0));
      diffuseColor.a = clamp(0.68 + foam * 0.28 + (1.0 - flow) * 0.05, 0.65, 0.96);
      `,
    );
  };
  const wfMesh = new THREE.Mesh(wfGeo, wfMat);
  wfMesh.name = 'landmark_waterfall_cascade';
  group.add(wfMesh);

  const mistGeo = new THREE.TorusGeometry(wf.width * 0.65, 0.45, 6, 18);
  mistGeo.rotateX(Math.PI * 0.5);
  const mistMat = new THREE.MeshBasicMaterial({
    color: '#E6FAFF',
    transparent: true,
    opacity: 0.52,
  });
  const mistMesh = new THREE.Mesh(mistGeo, mistMat);
  mistMesh.position.set(wf.bottomX, WATER_LEVEL + 0.14, wf.bottomZ);
  group.add(mistMesh);
  disposables.push(wfGeo, wfMat, mistGeo, mistMat);

  // 4. Fossil Bone Yards (Giant Ribcage, Skull, Spine)
  const boneMat = stdVertexMat(0.84, 0.02);
  for (let i = 0; i < landmarks.boneYards.length; i++) {
    const by = landmarks.boneYards[i];
    const geo = createBoneYardGeometry(by.kind);
    disposables.push(geo);
    const mesh = new THREE.Mesh(geo, boneMat);
    mesh.name = `landmark_bone_${by.kind}_${i}`;
    mesh.position.set(by.x, by.y - 0.1, by.z);
    mesh.rotation.y = by.rotY;
    mesh.scale.setScalar(by.scale);
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (by.kind === 'skull') {
      colliders.push({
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

  // 5. Stone Passage Rock Arch + Plateau Traverse Stepping Stones
  const stoneMat = stdVertexMat(0.92, 0.04);
  const archGeo = createPassageArchGeometry();
  disposables.push(archGeo);
  for (let i = 0; i < landmarks.passageArches.length; i++) {
    const arch = landmarks.passageArches[i];
    const mesh = new THREE.Mesh(archGeo, stoneMat);
    mesh.name = `landmark_passage_arch_${i}`;
    mesh.position.set(arch.x, arch.y - 0.25, arch.z);
    mesh.rotation.y = arch.rotY;
    mesh.scale.setScalar(arch.scale);
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;
    group.add(mesh);

    // Side pillar colliders leave the center archway open to walk through!
    const cos = Math.cos(arch.rotY);
    const sin = Math.sin(arch.rotY);
    for (const side of [-1, 1]) {
      const px = arch.x + cos * side * 2.55 * arch.scale;
      const pz = arch.z - sin * side * 2.55 * arch.scale;
      colliders.push({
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

  // Traverse stepping stones along the plateau ramp
  const travGeo = createTraverseSteppingRocks();
  disposables.push(travGeo);
  const travMesh = new THREE.Mesh(travGeo, stoneMat);
  const p = landmarks.plateau;
  const rampStartDist = p.radius * 0.72;
  const rx = p.x + Math.cos(p.rampAngle) * rampStartDist;
  const rz = p.z + Math.sin(p.rampAngle) * rampStartDist;
  travMesh.position.set(rx, getTerrainHeight(rx, rz) - 0.15, rz);
  travMesh.rotation.y = Math.atan2(p.x - rx, p.z - rz);
  travMesh.castShadow = shadowsEnabled;
  travMesh.receiveShadow = true;
  group.add(travMesh);

  // 6. Instanced Stylized Props: Exotic Magenta Plants, Glowing Mushrooms, Driftwood & Seaweed
  const addInstancedGroup = (
    name: string,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    items: PropPlacement[],
    cast: boolean,
  ) => {
    if (items.length === 0) return null;
    disposables.push(geo);
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    im.name = name;
    im.castShadow = cast && shadowsEnabled;
    im.receiveShadow = true;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      dummy.position.set(it.x, it.y, it.z);
      dummy.rotation.set(0, it.rot, 0);
      dummy.scale.setScalar(it.scale);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    group.add(im);
    return im;
  };

  const exoticMat = stdVertexMat(0.62, 0.02);
  addInstancedGroup(
    'landmark_exotic_plants',
    createExoticPlantGeometry(),
    exoticMat,
    landmarks.exoticPlants,
    true,
  );

  const mushroomMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: '#14B8A6',
    emissiveIntensity: 0.45,
    roughness: 0.48,
    metalness: 0.02,
  });
  disposables.push(mushroomMat);
  addInstancedGroup(
    'landmark_glow_mushrooms',
    createMushroomGeometry(),
    mushroomMat,
    landmarks.mushrooms,
    false,
  );

  addInstancedGroup(
    'landmark_driftwood',
    createDriftwoodGeometry(),
    bridgeMat,
    landmarks.driftwood,
    true,
  );

  const seaweedMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    roughness: 0.65,
    metalness: 0.02,
  });
  disposables.push(seaweedMat);
  addInstancedGroup(
    'landmark_underwater_seaweed',
    createSeaweedGeometry(),
    seaweedMat,
    landmarks.seaweed,
    false,
  );

  // 7. Claw-Sharpening Whetstone Rocks
  const sharpenGeo = createSharpenRockGeometry();
  const sharpenMat = stdVertexMat(0.74, 0.14);
  disposables.push(sharpenGeo);
  for (let i = 0; i < landmarks.sharpenRocks.length; i++) {
    const sr = landmarks.sharpenRocks[i];
    const m = new THREE.Mesh(sharpenGeo, sharpenMat);
    m.name = `landmark_sharpen_rock_${i}`;
    m.position.set(sr.x, sr.y - 0.12, sr.z);
    m.rotation.y = sr.rotY;
    m.scale.setScalar(sr.scale);
    m.castShadow = shadowsEnabled;
    m.receiveShadow = true;
    group.add(m);
    colliders.push({
      x: sr.x,
      y: sr.y,
      z: sr.z,
      radius: 1.3 * sr.scale,
      kind: 'rock',
      zoneId: classifyZoneForPoint(sr.x, sr.z),
      propIndex: 940 + i,
    });
  }

  // 8. Diverse Collectible Exotic Foods (Bobbing Pickups)
  const foodMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    emissive: '#451A03',
    emissiveIntensity: 0.25,
    roughness: 0.36,
    metalness: 0.04,
  });
  disposables.push(foodMat);
  const foodGeoCache: Record<ExoticFoodKind, THREE.BufferGeometry> = {
    pineapple: createExoticFoodGeometry('pineapple'),
    melon: createExoticFoodGeometry('melon'),
    shroom: createExoticFoodGeometry('shroom'),
    superfruit: createExoticFoodGeometry('superfruit'),
    supersteak: createExoticFoodGeometry('supersteak'),
    banana: createExoticFoodGeometry('banana'),
  };
  disposables.push(
    foodGeoCache.pineapple,
    foodGeoCache.melon,
    foodGeoCache.shroom,
    foodGeoCache.superfruit,
    foodGeoCache.supersteak,
    foodGeoCache.banana,
  );

  const exoticFoodNodes: ExoticFoodNode[] = landmarks.exoticFoods.map((ef, idx) => {
    const mesh = new THREE.Mesh(foodGeoCache[ef.kind], foodMat);
    mesh.name = `exotic_food_${ef.kind}_${idx}`;
    mesh.position.set(ef.x, ef.y + 0.16, ef.z);
    mesh.rotation.y = ef.rotY;
    mesh.scale.setScalar(ef.scale);
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;
    group.add(mesh);
    return {
      index: idx,
      kind: ef.kind,
      label: ef.label,
      x: ef.x,
      y: ef.y,
      z: ef.z,
      scale: ef.scale,
      rotY: ef.rotY,
      available: true,
      regrowTimer: 0,
      mesh,
    };
  });

  // 9. Shakeable Banana Trees
  const bananaTreeGeo = createBananaTreeGeometry();
  const bananaBunchGeo = createExoticFoodGeometry('banana');
  const treeMat = stdVertexMat(0.75, 0.02);
  disposables.push(bananaTreeGeo, bananaBunchGeo);
  const bananaTreeNodes: IslandBananaTreeLandmark[] = landmarks.bananaTrees.map((bt, idx) => {
    const holder = new THREE.Group();
    holder.name = `landmark_banana_tree_${idx}`;
    holder.position.set(bt.x, bt.y - 0.1, bt.z);
    holder.rotation.y = bt.rotY;
    holder.scale.setScalar(bt.scale);
    const tMesh = new THREE.Mesh(bananaTreeGeo, treeMat);
    tMesh.castShadow = shadowsEnabled;
    tMesh.receiveShadow = true;
    holder.add(tMesh);

    const fMesh = new THREE.Mesh(bananaBunchGeo, foodMat);
    fMesh.position.set(0.35, 2.55, 0.32);
    fMesh.scale.setScalar(1.35);
    holder.add(fMesh);
    group.add(holder);

    colliders.push({
      x: bt.x,
      y: bt.y,
      z: bt.z,
      radius: 0.65 * bt.scale,
      kind: 'palm',
      zoneId: classifyZoneForPoint(bt.x, bt.z),
      propIndex: 960 + idx,
    });
    return {
      index: idx,
      x: bt.x,
      y: bt.y,
      z: bt.z,
      scale: bt.scale,
      rotY: bt.rotY,
      hasFruit: true,
      regrowTimer: 0,
      shakeTimer: 0,
      mesh: holder,
      fruitMesh: fMesh,
    };
  });

  // 10. Giant Bounce Mushrooms
  const bounceGeo = createBounceMushroomGeometry();
  const bounceMat = stdVertexMat(0.45, 0.04);
  disposables.push(bounceGeo);
  const bounceMushrooms: IslandBounceMushroomLandmark[] = landmarks.bounceMushrooms.map((bm, idx) => {
    const m = new THREE.Mesh(bounceGeo, bounceMat);
    m.name = `landmark_bounce_mushroom_${idx}`;
    m.position.set(bm.x, bm.y - 0.08, bm.z);
    m.castShadow = shadowsEnabled;
    m.receiveShadow = true;
    group.add(m);
    return {
      index: idx,
      x: bm.x,
      y: bm.y,
      z: bm.z,
      radius: bm.radius,
      bounceAnim: 0,
      mesh: m,
    };
  });

  // 11. Flower Gate Landmark
  const flowerGateGeo = createFlowerGateGeometry();
  const flowerGateMat = stdVertexMat(0.6, 0.02);
  disposables.push(flowerGateGeo);
  const flowerGates: IslandFlowerGateLandmark[] = landmarks.flowerGates.map((fg, idx) => {
    const m = new THREE.Mesh(flowerGateGeo, flowerGateMat);
    m.name = `landmark_flower_gate_${idx}`;
    m.position.set(fg.x, fg.y - 0.15, fg.z);
    m.rotation.y = fg.rotY;
    m.scale.setScalar(fg.scale);
    m.castShadow = shadowsEnabled;
    m.receiveShadow = true;
    group.add(m);
    return { ...fg, cooldown: 0 };
  });

  // 12. Destructible Secret Rocks
  const secretRockGeo = createSecretRockGeometry();
  const secretRockMat = stdVertexMat(0.68, 0.12);
  disposables.push(secretRockGeo);
  const secretRocks: IslandSecretRockLandmark[] = landmarks.secretRocks.map((sr, idx) => {
    const m = new THREE.Mesh(secretRockGeo, secretRockMat);
    m.name = `landmark_secret_rock_${idx}`;
    m.position.set(sr.x, sr.y - 0.18, sr.z);
    m.rotation.y = sr.rotY;
    m.scale.setScalar(sr.scale);
    m.castShadow = shadowsEnabled;
    m.receiveShadow = true;
    group.add(m);
    const collider: WorldCollider = {
      x: sr.x,
      y: sr.y,
      z: sr.z,
      radius: 2.35 * sr.scale,
      kind: 'rock',
      zoneId: classifyZoneForPoint(sr.x, sr.z),
      propIndex: 980 + idx,
      disabled: false,
    };
    colliders.push(collider);
    return {
      index: idx,
      x: sr.x,
      y: sr.y,
      z: sr.z,
      scale: sr.scale,
      rotY: sr.rotY,
      hitsRemaining: 2,
      broken: false,
      mesh: m,
      collider,
    };
  });

  // 13. 5 Collectible Wild Spotted Eggs
  const wildEggs: IslandWildEggLandmark[] = landmarks.wildEggs.map((we, idx) => {
    const geo = createWildEggGeometry(we.colorHex, we.spotHex);
    disposables.push(geo);
    const m = new THREE.Mesh(geo, foodMat);
    m.name = `landmark_wild_egg_${idx}`;
    m.position.set(we.x, we.y + 0.12, we.z);
    m.castShadow = shadowsEnabled;
    m.receiveShadow = true;
    group.add(m);
    return {
      index: idx,
      x: we.x,
      y: we.y,
      z: we.z,
      colorHex: we.colorHex,
      spotHex: we.spotHex,
      collected: false,
      mesh: m,
    };
  });

  // 14. Soft Valley & Waterfall Mist Clouds (translucent vertex-free discs)
  const mistCloudGeo = new THREE.SphereGeometry(8.0, 10, 6);
  mistCloudGeo.scale(1.75, 0.26, 1.35);
  const mistCloudMat = new THREE.MeshBasicMaterial({
    color: '#F0F9FF',
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  });
  disposables.push(mistCloudGeo, mistCloudMat);
  const mistClouds: Array<{ mesh: THREE.Mesh; baseX: number; baseZ: number; phase: number }> = [];
  const mistAnchors: Array<[number, number, number]> = [
    [wf.bottomX, WATER_LEVEL + 1.4, wf.bottomZ],
    [landmarks.plateau.x - 24, landmarks.plateau.height * 0.55, landmarks.plateau.z + 18],
    [-46, 5.2, -32],
    [66, 8.0, -48],
    [-72, 7.2, -52],
    [-12, 4.8, 68],
  ];
  for (let i = 0; i < mistAnchors.length; i++) {
    const [mx, my, mz] = mistAnchors[i];
    const mc = new THREE.Mesh(mistCloudGeo, mistCloudMat);
    mc.position.set(mx, my, mz);
    mc.rotation.y = i * 0.9;
    group.add(mc);
    mistClouds.push({ mesh: mc, baseX: mx, baseZ: mz, phase: i * 1.6 });
  }

  // 15. Ambient Island Critters (Waddling Tortoises + Hopping Compies)
  const tortGeo = createTortoiseGeometry();
  const compyGeo = createCompyGeometry();
  const critterMat = stdVertexMat(0.68, 0.02);
  disposables.push(tortGeo, compyGeo);
  const layout = getActiveIslandLayout();
  const critters: Array<{
    mesh: THREE.Mesh;
    cx: number;
    cz: number;
    radius: number;
    speed: number;
    phase: number;
    isCompy: boolean;
  }> = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(tortGeo, critterMat);
    m.name = `ambient_tortoise_${i}`;
    m.castShadow = shadowsEnabled;
    group.add(m);
    critters.push({
      mesh: m,
      cx: layout.lagoonCenter.x + (i - 2.5) * 12,
      cz: layout.lagoonCenter.z + ((i % 2) * 2 - 1) * (18 + (i % 3) * 5),
      radius: 5.5 + i * 1.0,
      speed: 0.22 + i * 0.04,
      phase: i * 1.7,
      isCompy: false,
    });
  }
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(compyGeo, critterMat);
    m.name = `ambient_compy_${i}`;
    m.castShadow = shadowsEnabled;
    group.add(m);
    critters.push({
      mesh: m,
      cx: layout.nestPos.x + (i - 3.5) * 16,
      cz: layout.nestPos.z + ((i % 2) * 2 - 1) * (18 + (i % 3) * 8),
      radius: 6.5 + i * 1.2,
      speed: 0.72 + i * 0.07,
      phase: i * 1.3,
      isCompy: true,
    });
  }

  const spawnDroppedBanana = (x: number, y: number, z: number) => {
    const idx = exoticFoodNodes.length;
    const mesh = new THREE.Mesh(foodGeoCache.banana, foodMat);
    mesh.name = `dropped_banana_${idx}`;
    mesh.position.set(x, y + 0.16, z);
    mesh.scale.setScalar(1.1);
    mesh.castShadow = shadowsEnabled;
    mesh.receiveShadow = true;
    group.add(mesh);
    exoticFoodNodes.push({
      index: idx,
      kind: 'banana',
      label: 'Sweet Banana Bunch',
      x,
      y,
      z,
      scale: 1.1,
      rotY: 0,
      available: true,
      regrowTimer: 0,
      temporary: true,
      mesh,
    });
  };

  return {
    group,
    colliders,
    exoticFoodNodes,
    bananaTreeNodes,
    bounceMushrooms,
    flowerGates,
    secretRocks,
    wildEggs,
    spawnDroppedBanana,
    update: (elapsed: number, dt = 0.016) => {
      uTime.value = elapsed;
      const pulse = 1 + Math.sin(elapsed * 3.4) * 0.07;
      mistMesh.scale.set(pulse, 1, pulse);
      mistMat.opacity = 0.42 + Math.sin(elapsed * 2.8) * 0.12;
      mushroomMat.emissiveIntensity = 0.36 + Math.sin(elapsed * 2.1) * 0.14;

      for (let i = 0; i < exoticFoodNodes.length; i++) {
        const fn = exoticFoodNodes[i];
        if (!fn.available || !fn.mesh) continue;
        fn.mesh.position.y = fn.y + 0.18 + Math.sin(elapsed * 2.3 + i * 0.8) * 0.1;
        fn.mesh.rotation.y = fn.rotY + elapsed * 0.55;
      }

      for (let i = 0; i < bananaTreeNodes.length; i++) {
        const bt = bananaTreeNodes[i];
        if (!bt.hasFruit) {
          bt.regrowTimer -= dt;
          if (bt.regrowTimer <= 0) {
            bt.hasFruit = true;
            if (bt.fruitMesh) bt.fruitMesh.visible = true;
          }
        }
        if (bt.shakeTimer > 0 && bt.mesh) {
          bt.shakeTimer = Math.max(0, bt.shakeTimer - dt);
          bt.mesh.rotation.z = Math.sin(elapsed * 38) * 0.12 * bt.shakeTimer;
        } else if (bt.mesh) {
          bt.mesh.rotation.z = 0;
        }
      }

      for (let i = 0; i < bounceMushrooms.length; i++) {
        const bm = bounceMushrooms[i];
        if (bm.bounceAnim > 0 && bm.mesh) {
          bm.bounceAnim = Math.max(0, bm.bounceAnim - dt * 3.2);
          const sY = 1 - Math.sin(bm.bounceAnim * Math.PI) * 0.34;
          const sXZ = 1 + Math.sin(bm.bounceAnim * Math.PI) * 0.24;
          bm.mesh.scale.set(sXZ, sY, sXZ);
        } else if (bm.mesh) {
          bm.mesh.scale.set(1, 1, 1);
        }
      }

      for (let i = 0; i < flowerGates.length; i++) {
        if (flowerGates[i].cooldown > 0) {
          flowerGates[i].cooldown = Math.max(0, flowerGates[i].cooldown - dt);
        }
      }

      for (let i = 0; i < wildEggs.length; i++) {
        const we = wildEggs[i];
        if (!we.collected && we.mesh) {
          we.mesh.position.y = we.y + 0.14 + Math.sin(elapsed * 2.1 + i) * 0.08;
          we.mesh.rotation.y = elapsed * 0.7 + i;
        }
      }

      for (let i = 0; i < mistClouds.length; i++) {
        const mc = mistClouds[i];
        mc.mesh.position.x = mc.baseX + Math.sin(elapsed * 0.18 + mc.phase) * 3.8;
        mc.mesh.position.z = mc.baseZ + Math.cos(elapsed * 0.14 + mc.phase) * 3.2;
      }

      for (let i = 0; i < critters.length; i++) {
        const cr = critters[i];
        const ang = elapsed * cr.speed + cr.phase;
        const wx = cr.cx + Math.cos(ang) * cr.radius;
        const wz = cr.cz + Math.sin(ang) * cr.radius;
        const wy = Math.max(WATER_LEVEL + 0.08, getTerrainHeight(wx, wz));
        const hop = cr.isCompy ? Math.abs(Math.sin(elapsed * 6.5 + cr.phase)) * 0.22 : 0;
        cr.mesh.position.set(wx, wy + hop, wz);
        cr.mesh.rotation.y = -ang;
      }
    },
  };
}
