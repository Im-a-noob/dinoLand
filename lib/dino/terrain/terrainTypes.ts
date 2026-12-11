import type * as THREE from 'three';
import type { BiomeZoneId, BiomeZoneStatus } from '../types';

export const ISLAND_SIZE = 240;
export const ISLAND_RADIUS = 104;
export const WATER_LEVEL = 0.0;
export const LAGOON_CENTER = { x: -14, z: 12 };
export const RIDGE_CENTER = { x: 46, z: -42 };
export const NEST_SPAWN_POS = { x: 16, z: 14 };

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
  colliders: WorldCollider[];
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
  palms: PropPlacement[];
  ferns: PropPlacement[];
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
