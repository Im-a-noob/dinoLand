import type * as THREE from 'three';
import type { BiomeZoneId, BiomeZoneStatus } from '../types';

export const ISLAND_SIZE = 480;
export const ISLAND_RADIUS = 210;
export const WATER_LEVEL = 0.0;
export const LAGOON_CENTER = { x: -28, z: 24 };
export const RIDGE_CENTER = { x: 96, z: -86 };
export const NEST_SPAWN_POS = { x: 26, z: 24 };

export type IslandPresetId = 'classic' | 'archipelago' | 'volcanic_basin';

export interface IslandMapConfig {
  seed: number;
  preset: IslandPresetId;
}

export const DEFAULT_ISLAND_SEED = 133742;
export const DEFAULT_ISLAND_CONFIG: IslandMapConfig = {
  seed: DEFAULT_ISLAND_SEED,
  preset: 'classic',
};

export interface IslandPlateauLandmark {
  x: number;
  z: number;
  radius: number;
  height: number;
  rampAngle: number;
}

export interface IslandWaterfallLandmark {
  topX: number;
  topY: number;
  topZ: number;
  bottomX: number;
  bottomY: number;
  bottomZ: number;
  width: number;
  facingAngle: number;
}

export interface IslandMudpoolLandmark {
  x: number;
  y: number;
  z: number;
  radius: number;
  rot: number;
}

export interface IslandBridgeLandmark {
  x: number;
  y: number;
  z: number;
  length: number;
  width: number;
  rotY: number;
}

export interface IslandBoneYardLandmark {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  kind: 'ribcage' | 'skull' | 'spine';
}

export interface IslandPassageArchLandmark {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
}

export interface IslandSharpenRockLandmark {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
}

export type ExoticFoodKind =
  | 'pineapple'
  | 'melon'
  | 'shroom'
  | 'superfruit'
  | 'supersteak'
  | 'banana';

export interface ExoticFoodNode {
  index: number;
  kind: ExoticFoodKind;
  label: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  available: boolean;
  regrowTimer: number;
  temporary?: boolean;
  mesh?: THREE.Object3D;
}

export interface IslandBananaTreeLandmark {
  index: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  hasFruit: boolean;
  regrowTimer: number;
  shakeTimer: number;
  mesh?: THREE.Object3D;
  fruitMesh?: THREE.Object3D;
}

export interface IslandBounceMushroomLandmark {
  index: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  bounceAnim: number;
  mesh?: THREE.Object3D;
}

export interface IslandFlowerGateLandmark {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  cooldown: number;
}

export interface IslandSecretRockLandmark {
  index: number;
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  hitsRemaining: number;
  broken: boolean;
  mesh?: THREE.Object3D;
  collider?: WorldCollider;
}

export interface IslandWildEggLandmark {
  index: number;
  x: number;
  y: number;
  z: number;
  colorHex: string;
  spotHex: string;
  collected: boolean;
  mesh?: THREE.Object3D;
}

export interface IslandLandmarks {
  plateau: IslandPlateauLandmark;
  waterfall: IslandWaterfallLandmark;
  mudpools: IslandMudpoolLandmark[];
  bridges: IslandBridgeLandmark[];
  boneYards: IslandBoneYardLandmark[];
  passageArches: IslandPassageArchLandmark[];
  sharpenRocks: IslandSharpenRockLandmark[];
  bananaTrees: Array<{ x: number; y: number; z: number; scale: number; rotY: number }>;
  bounceMushrooms: Array<{ x: number; y: number; z: number; radius: number }>;
  flowerGates: Array<{ x: number; y: number; z: number; rotY: number; scale: number }>;
  secretRocks: Array<{ x: number; y: number; z: number; scale: number; rotY: number }>;
  wildEggs: Array<{ x: number; y: number; z: number; colorHex: string; spotHex: string }>;
  exoticFoods: Array<{
    kind: ExoticFoodKind;
    label: string;
    x: number;
    y: number;
    z: number;
    scale: number;
    rotY: number;
  }>;
  driftwood: PropPlacement[];
  exoticPlants: PropPlacement[];
  mushrooms: PropPlacement[];
  seaweed: PropPlacement[];
}

export interface IslandTileManifest {
  version: number;
  generatedAt: string;
  config: IslandMapConfig;
  islandSize: number;
  islandRadius: number;
  waterLevel: number;
  spawn: { x: number; y: number; z: number };
  biomes: {
    lagoonCenter: { x: number; z: number };
    ridgeCenter: { x: number; z: number };
    bluffCenter: { x: number; z: number };
  };
  shrines: Array<{ x: number; y: number; z: number }>;
  landmarks: IslandLandmarks;
  zones: Record<BiomeZoneId, ZoneManifest>;
  stats: {
    totalProps: number;
    totalColliders: number;
    walkableCells: number;
    gridSize: number;
    cellSize: number;
  };
}

export interface IslandNavmeshGrid {
  version: number;
  seed: number;
  preset: IslandPresetId;
  gridSize: number;
  cellSize: number;
  originX: number;
  originZ: number;
  walkableCount: number;
  cells: Uint8Array;
  heights: Float32Array;
}

export interface BerryNode {
  index: number;
  zoneId: BiomeZoneId;
  x: number;
  y: number;
  z: number;
  baseScale: number;
  rotY: number;
  available: boolean;
  regrowTimer: number;
  bushMesh?: THREE.InstancedMesh;
  fruitMesh?: THREE.InstancedMesh;
}

export interface ZoneLoadResult {
  zoneId: BiomeZoneId;
  loadedNow: boolean;
  loadTimeMs: number;
  propCount: number;
}

export interface ZoneEvictResult {
  zoneId: BiomeZoneId;
  evictedNow: boolean;
  reclaimedProps: number;
}

export type WorldColliderKind = 'conifer' | 'palm' | 'rock' | 'monolith';

export interface WorldCollider {
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: WorldColliderKind;
  zoneId: BiomeZoneId;
  propIndex: number;
  disabled?: boolean;
}

export interface FoliageContactActor {
  x: number;
  z: number;
  vx: number;
  vz: number;
  radius: number;
}

export interface PropImpactEvent {
  kind: WorldColliderKind;
  x: number;
  y: number;
  z: number;
  felled: boolean;
  intensity: number;
}

export interface WorldEnvironment {
  group: THREE.Group;
  waterMesh: THREE.Mesh;
  berryNodes: BerryNode[];
  exoticFoodNodes?: ExoticFoodNode[];
  bananaTreeNodes?: IslandBananaTreeLandmark[];
  bounceMushrooms?: IslandBounceMushroomLandmark[];
  flowerGates?: IslandFlowerGateLandmark[];
  secretRocks?: IslandSecretRockLandmark[];
  wildEggs?: IslandWildEggLandmark[];
  colliders: WorldCollider[];
  landmarks?: IslandLandmarks;
  config?: IslandMapConfig;
  updateExoticFoodNode?: (node: ExoticFoodNode) => void;
  spawnDroppedBanana?: (x: number, y: number, z: number) => void;
  updateWater: (elapsed: number, dt?: number) => void;
  addWaterRipple: (
    x: number,
    z: number,
    amplitude?: number,
    maxRadius?: number,
  ) => void;
  updateInteractiveFoliage: (
    dt: number,
    elapsed: number,
    focusX: number,
    focusZ: number,
    actors: FoliageContactActor[],
    onImpact?: (evt: PropImpactEvent) => void,
  ) => void;
  applyPropImpactInRadius: (
    cx: number,
    cz: number,
    radius: number,
    dirX: number,
    dirZ: number,
    force: number,
    canFellTrees: boolean,
    onImpact?: (evt: PropImpactEvent) => void,
  ) => number;
  updateBerryInstance: (node: BerryNode) => void;
  updateGroundTexture: (tex: THREE.CanvasTexture) => void;
  setShadowsEnabled: (enabled: boolean) => void;
  loadZone: (zoneId: BiomeZoneId, pinByUser?: boolean) => Promise<ZoneLoadResult>;
  evictZone: (zoneId: BiomeZoneId, force?: boolean) => ZoneEvictResult;
  checkProximityZones: (
    px: number,
    pz: number,
    onZoneLoaded: (result: ZoneLoadResult) => void,
    onZoneEvicted?: (result: ZoneEvictResult) => void,
  ) => void;
  getZoneStatuses: (
    px: number,
    pz: number,
    dinoCounts: Record<BiomeZoneId, number>,
  ) => BiomeZoneStatus[];
  dispose: () => void;
}

export interface PropPlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
}

export interface DynamicTreeState {
  tiltX: number;
  tiltZ: number;
  velX: number;
  velZ: number;
  felled: boolean;
  fallAngle: number;
  fallVel: number;
  fallDirX: number;
  fallDirZ: number;
  regrowTimer: number;
  dirty: boolean;
  collider: WorldCollider;
}

export interface DynamicFernState {
  tiltX: number;
  tiltZ: number;
  velX: number;
  velZ: number;
  squash: number;
  dirty: boolean;
}

export interface WaterWaveRipple {
  x: number;
  z: number;
  age: number;
  maxAge: number;
  amplitude: number;
  maxRadius: number;
  active: boolean;
}

export interface ZoneManifest {
  id: BiomeZoneId;
  label: string;
  essential: boolean;
  centerX: number;
  centerZ: number;
  triggerRadius: number;
  isOuterRing?: boolean;
  conifers: PropPlacement[];
  broadleafs: PropPlacement[];
  palms: PropPlacement[];
  ferns: PropPlacement[];
  grassTufts: PropPlacement[];
  rocks: PropPlacement[];
  monoliths: PropPlacement[];
  berries: Array<{
    x: number;
    y: number;
    z: number;
    baseScale: number;
    rotY: number;
  }>;
  colliders: WorldCollider[];
}

export interface ZoneRuntimeState {
  manifest: ZoneManifest;
  state: 'unloaded' | 'loading' | 'loaded' | 'evicted';
  pinnedByUser: boolean;
  loadTimeMs: number;
  group: THREE.Group | null;
  ownedMeshes: THREE.InstancedMesh[];
  shadowCasters: THREE.InstancedMesh[];
  shadowReceivers: THREE.InstancedMesh[];
  loadPromise: Promise<ZoneLoadResult> | null;
  coniferTrunksMesh: THREE.InstancedMesh | null;
  coniferCanopyMesh: THREE.InstancedMesh | null;
  coniferPlacements: PropPlacement[];
  coniferStates: DynamicTreeState[];
  broadleafTrunksMesh: THREE.InstancedMesh | null;
  broadleafCanopyMesh: THREE.InstancedMesh | null;
  broadleafPlacements: PropPlacement[];
  broadleafStates: DynamicTreeState[];
  palmTrunksMesh: THREE.InstancedMesh | null;
  palmCrownsMesh: THREE.InstancedMesh | null;
  palmStates: DynamicTreeState[];
  fernMesh: THREE.InstancedMesh | null;
  fernStates: DynamicFernState[];
}
