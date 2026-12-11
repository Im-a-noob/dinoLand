import * as THREE from 'three';
import {
  ActiveBuff,
  AssetOptimizationReport,
  BenchmarkSummary,
  BiomeSmartId,
  BiomeZoneId,
  CameraMode,
  CdpMetricsSnapshot,
  CombatFloatingText,
  CombatOverlayFrame,
  createDefaultPhysicsIkConfig,
  createDefaultSmartMaterial,
  createEmptySkillRanks,
  EliteAffixKind,
  FloatingTextKind,
  GameMode,
  getLifeStageForGrowth,
  getSkinById,
  HudSnapshot,
  LifeStageId,
  MinimapBlip,
  PerfMetricsSnapshot,
  PhysicsIkConfig,
  PhysicsTelemetrySnapshot,
  PrimalShrineType,
  PrototypeAnimId,
  QualityTier,
  QUEST_CATALOG,
  SavedProgress,
  SKILL_TREE_CATALOG,
  SkillNodeId,
  SKIN_CATALOG,
  SmartMaterialConfig,
  SPECIES_CATALOG,
  SPECIES_DEFAULT_ECOLOGY,
  SpeciesId,
  TargetInfo,
  TextureScale,
  ToastNotice,
} from '../types';
import {
  buildPrehistoricWorld,
  FoliageContactActor,
  getBiomeAt,
  getTerrainHeight,
  ISLAND_RADIUS,
  isNearFreshWater,
  LAGOON_CENTER,
  NEST_SPAWN_POS,
  PropImpactEvent,
  RIDGE_CENTER,
  WATER_LEVEL,
  WorldEnvironment,
  ZoneLoadResult,
} from '../terrain';
import {
  animateDinosaurRig,
  applySkinToRig,
  computeRigAudit,
  createDinosaurRig,
  createEggMesh,
  createMeatMesh,
  createNestGroup,
  createRoarRing,
  DinosaurRig,
  getCompiledSpeciesList,
  getSculptKey,
  setRigLod,
  setSharedContactShadowTexture,
  smartConfigToSculptOptions,
} from '../dinoModel';
import {
  biomeNameToSmartId,
  ecologyToBiomeSmartId,
} from '../smartMaterial';
import {
  CombatVfxSystem,
  createAegisShieldMesh,
  createEliteAuraRing,
  createLootBeam,
  createTelegraphRing,
} from '../combatVfx';
import {
  createEnemySelectionHalo,
  createGloryOrbMesh,
  createGroundCursorReticle,
  createLeapLandingMarker,
  createPrimalShrineMesh,
  CursorReticleRig,
  EliteHazardSystem,
  EnemyHaloRig,
  GloryOrbVisual,
  LeapMarkerRig,
  LightningArcPool,
  PrimalShrineRig,
} from '../diabloWorld';
import { getGeometryCompressionMetrics } from '../spriteStack';
import { WebGLRenderCore } from '../webglCore';
import { DinoAudioEngine } from '../audio';
import { saveProgress } from '../storage';
import {
  createDinoIkState,
  DinoIkState,
  resetDinoIkState,
  solveDinosaurIk,
} from '../ikEngine';
import {
  applyImpulse,
  BoulderDinoHitEvent,
  createRagdollForRig,
  createRigidBody,
  DinoRagdoll,
  FIXED_DT,
  PhysicsWorld,
  RigidBodyState,
  WallCrashImpactEvent,
  WaterSplashEvent,
} from '../physicsEngine';
import { GizmoDinoEntry, PhysicsGizmoRenderer } from '../physicsGizmos';
import type { AssetLoadProgress } from '../assetManager';

export const ELITE_TITLES = [
  'Bloodfang',
  'Ashmaw',
  'Ironhide',
  'Bonecrusher',
  'Dreadscale',
  'Stormclaw',
  'Cinderjaw',
  'Wraithspine',
];

export const ELEMENTAL_AFFIX_POOL: EliteAffixKind[] = [
  'molten',
  'frozen',
  'electrified',
];

export const AFFIX_DISPLAY_LABEL: Record<EliteAffixKind, string> = {
  molten: 'Molten',
  frozen: 'Frozen',
  electrified: 'Electrified',
};

export const SHRINE_LABELS: Record<PrimalShrineType, string> = {
  conduit: 'Conduit Shrine',
  frenzy: 'Frenzy Shrine',
  protection: 'Protection Shrine',
};

export interface AiDinosaur {
  id: number;
  species: SpeciesId;
  rig: DinosaurRig;
  x: number;
  y: number;
  z: number;
  heading: number;
  speed: number;
  scale: number;
  health: number;
  maxHealth: number;
  level: number;
  isElite: boolean;
  eliteTitle?: string;
  affixes: string[];
  elementalAffixes: EliteAffixKind[];
  moltenTrailTimer: number;
  frozenCastTimer: number;
  electrifiedCd: number;
  droppedHalfHpOrb: boolean;
  eliteAura?: THREE.Mesh;
  telegraphRing?: THREE.Mesh;
  state: 'wander' | 'graze' | 'flee' | 'chase' | 'windup' | 'follow_pack' | 'dying';
  stateTimer: number;
  windupTimer: number;
  windupDuration: number;
  targetX: number;
  targetZ: number;
  attackCooldown: number;
  attackAnim: number;
  roarAnim: number;
  hitReactAnim: number;
  stunTimer: number;
  bleedTimer: number;
  bleedTickAccum: number;
  bleedDps: number;
  deathTimer: number;
  kbX: number;
  kbZ: number;
  isPackMate: boolean;
  packSlot: number;
  homeX: number;
  homeZ: number;
  homeZone: BiomeZoneId;
  inWater: boolean;
  animOffset: number;
  body: RigidBodyState;
  ik: DinoIkState;
  ragdoll: DinoRagdoll | null;
  lastHitVx: number;
  lastHitVy: number;
  lastHitVz: number;
  navPath?: Array<{ x: number; y: number; z: number }>;
  navPathIndex?: number;
  navRepathTimer?: number;
}

export interface PrimalShrineEntity {
  id: string;
  type: PrimalShrineType;
  label: string;
  x: number;
  y: number;
  z: number;
  cooldown: number;
  rig: PrimalShrineRig;
}

export interface GloryOrbEntity {
  visual: GloryOrbVisual;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

export interface MeatPickup {
  mesh: THREE.Group;
  beam: THREE.Group;
  x: number;
  z: number;
  age: number;
  isEliteLoot: boolean;
}

export interface ActiveEgg {
  mesh: THREE.Group;
  progress: number; // 0..100
  offsetX: number;
  offsetZ: number;
}

export interface WorldFloatingText {
  id: number;
  text: string;
  subtext?: string;
  kind: FloatingTextKind;
  wx: number;
  wy: number;
  wz: number;
  vx: number;
  vy: number;
  age: number;
  duration: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onCombatOverlayUpdate: (frame: CombatOverlayFrame) => void;
  onToast: (toast: ToastNotice) => void;
  onContextLost: (lost: boolean) => void;
  onAssetProgress?: (progress: AssetLoadProgress) => void;
}

export const ZONE_CENTERS: Record<BiomeZoneId, { x: number; z: number; spread: number }> = {
  core_valley: { x: NEST_SPAWN_POS.x, z: NEST_SPAWN_POS.z, spread: 54 },
  lagoon_basin: { x: LAGOON_CENTER.x, z: LAGOON_CENTER.z, spread: 44 },
  basalt_ridge: { x: RIDGE_CENTER.x, z: RIDGE_CENTER.z, spread: 52 },
  mossy_bluffs: { x: -98, z: -68, spread: 54 },
  golden_coast: { x: 0, z: 0, spread: 158 },
};

export const ZONE_ECOSYSTEM_PLAN: Record<
  BiomeZoneId,
  Array<{ species: SpeciesId; count: number }>
> = {
  core_valley: [
    { species: 'triceratops', count: 2 },
    { species: 'titanosaurus', count: 1 },
    { species: 'stegosaurus', count: 1 },
    { species: 'raptor', count: 2 },
    { species: 'pteranodon', count: 1 },
  ],
  lagoon_basin: [
    { species: 'spinosaurus', count: 2 },
    { species: 'mosasaurus', count: 2 },
    { species: 'plesiosaurus', count: 2 },
    { species: 'titanosaurus', count: 1 },
  ],
  basalt_ridge: [
    { species: 'trex', count: 2 },
    { species: 'ankylosaurus', count: 2 },
    { species: 'quetzalcoatlus', count: 2 },
    { species: 'raptor', count: 1 },
  ],
  mossy_bluffs: [
    { species: 'stegosaurus', count: 2 },
    { species: 'triceratops', count: 1 },
    { species: 'raptor', count: 2 },
    { species: 'pteranodon', count: 2 },
  ],
  golden_coast: [
    { species: 'ankylosaurus', count: 1 },
    { species: 'titanosaurus', count: 1 },
    { species: 'plesiosaurus', count: 2 },
    { species: 'mosasaurus', count: 1 },
    { species: 'quetzalcoatlus', count: 1 },
  ],
};

// Module-scope scratch objects for zero-GC per-frame math
export const _camGoal = new THREE.Vector3();
export const _camLook = new THREE.Vector3();
export const _moveDir = new THREE.Vector3();
export const _forward = new THREE.Vector3();
export const _right = new THREE.Vector3();
export const _projVec = new THREE.Vector3();
export const _raycaster = new THREE.Raycaster();
export const _mouseNdc = new THREE.Vector2();
export const _rayPt = new THREE.Vector3();
export const _ikLookTarget = new THREE.Vector3();
export const _ikCombatTarget = new THREE.Vector3();
export const _aiLookTarget = new THREE.Vector3();

export const POTION_COOLDOWN = 8.0;
export const DASH_COOLDOWN = 2.1;
export const ROAR_COOLDOWN = 5.2;
export const BARRAGE_COOLDOWN = 6.5;
export const LEAP_COOLDOWN = 10.0;
export const AEGIS_COOLDOWN = 9.0;
export const COMBO_WINDOW = 1.65;
export const STREAK_WINDOW = 7.5;
export const SHRINE_DURATION = 25.0;
export const SHRINE_RESPAWN = 75.0;
export const GLORY_DURATION = 22.0;

