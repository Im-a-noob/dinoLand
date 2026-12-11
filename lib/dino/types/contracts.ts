export type SpeciesId =
  | 'trex'
  | 'raptor'
  | 'triceratops'
  | 'spinosaurus'
  | 'pteranodon'
  | 'quetzalcoatlus'
  | 'mosasaurus'
  | 'plesiosaurus'
  | 'titanosaurus'
  | 'stegosaurus'
  | 'ankylosaurus'
  | 'parasaurolophus';
export type LocomotionDomain = 'land' | 'sky' | 'aquatic';
export type DietType = 'carnivore' | 'herbivore';
export type LifeStageId = 'hatchling' | 'juvenile' | 'subadult' | 'adult';
export type QualityTier = 'ultra' | 'balanced' | 'lite';
export type GameMode = 'menu' | 'hatching' | 'playing' | 'fainted';
export type WorldTimePhase = 'dawn' | 'day' | 'dusk' | 'night';
export type WeatherKind = 'clear' | 'rain';

export interface SpeciesCombatKit {
  primaryName: string;
  primaryDesc: string;
  heavyName: string;
  heavyDesc: string;
  heavyFuryCost: number;
  heavyCooldown: number;
  whirlName: string;
  whirlDesc: string;
  whirlFuryCost: number;
  whirlCooldown: number;
  roarName: string;
  roarDesc: string;
  dashName: string;
  dashDesc: string;
}

export interface SpeciesConfig {
  id: SpeciesId;
  name: string;
  subtitle: string;
  archetype: string;
  domain: LocomotionDomain;
  diet: DietType;
  maxHealth: number;
  baseSpeed: number;
  sprintMultiplier: number;
  swimSpeedMultiplier: number;
  attackDamage: number;
  attackRange: number;
  baseScale: number;
  adultScale: number;
  roarPitchHz: number;
  quadruped: boolean;
  stats: {
    power: number; // 1-100
    speed: number; // 1-100
    defense: number; // 1-100
    aquatic: number; // 1-100
  };
  defaultSkinId: string;
  combatKit: SpeciesCombatKit;
}

export type SkinPackId = 'primal' | 'marvel_heroes';

export type SkinPatternId =
  | 'stripes'
  | 'spots'
  | 'ridge'
  | 'mottled'
  | 'web_grid'
  | 'arc_armor'
  | 'symbiote_veins'
  | 'vibranium_weave'
  | 'star_shield'
  | 'gamma_surge';

export type HeroAttachmentId =
  | 'spider_emblem'
  | 'arc_reactor'
  | 'symbiote_crest'
  | 'adamantium_claws'
  | 'vibranium_necklace'
  | 'star_crest'
  | 'gamma_veins'
  | 'mjolnir_runes';

export interface SkinPalette {
  id: string;
  name: string;
  packId: SkinPackId;
  heroTitle?: string;
  heroGadgetLabel?: string;
  heroAttachment?: HeroAttachmentId;
  costDna: number;
  primary: string;
  secondary: string;
  accent: string;
  belly: string;
  eye: string;
  bone?: string;
  dark?: string;
  highlight?: string;
  metalnessOverride?: number;
  roughnessOverride?: number;
  clearcoatOverride?: number;
  pattern: SkinPatternId;
}

export interface SkinPackMeta {
  id: SkinPackId;
  name: string;
  subtitle: string;
  badge: string;
  accentHex: string;
}

export interface LifeStageInfo {
  id: LifeStageId;
  label: string;
  minGrowth: number;
  scaleFactor: number;
  healthMultiplier: number;
  damageMultiplier: number;
}

export interface QuestDefinition {
  id: string;
  title: string;
  description: string;
  target: number;
  rewardDna: number;
  type:
    | 'drink'
    | 'eat'
    | 'roar_ridge'
    | 'stage_juvenile'
    | 'build_nest'
    | 'hatch_pack'
    | 'stage_adult'
    | 'hunt_rival';
}

export interface ActiveQuestState {
  definition: QuestDefinition;
  progress: number;
  completedCount: number;
  totalQuests: number;
}

export interface TargetInfo {
  id: number;
  name: string;
  species: SpeciesId;
  health: number;
  maxHealth: number;
  isPackMate: boolean;
  isHostile: boolean;
  isElite: boolean;
  eliteTitle?: string;
  affixes: string[];
  isStunned: boolean;
  isBleeding: boolean;
  isFeared: boolean;
  level: number;
}

export type CameraMode = 'orbit' | 'isometric';
export type PrimalShrineType = 'conduit' | 'frenzy' | 'protection';
export type EliteAffixKind = 'molten' | 'frozen' | 'electrified';

export type PipelineStageId = 'blockout' | 'silhouette' | 'final';
export type ViewportInspectMode = 'final' | 'silhouette' | 'clay_ao' | 'biomech';
export type EcologyPresetId =
  | 'volcanic_ridge'
  | 'arid_dune'
  | 'lagoon_silt'
  | 'highland_moss'
  | 'obsidian_construct';
export type BiomeSmartId =
  | 'fern_valley'
  | 'central_lagoon'
  | 'basalt_ridge'
  | 'mossy_bluffs'
  | 'river_shallows'
  | 'golden_coast'
  | 'obsidian_construct';
export type ErosionPatternKind =
  | 'flaked'
  | 'pitted'
  | 'cracked'
  | 'striation'
  | 'machined';
export type PrototypeAnimId =
  | 'idle'
  | 'sprint'
  | 'combo'
  | 'heavy'
  | 'roar'
  | 'leap';
export type ReviewDisciplineId =
  | 'art_direction'
  | 'combat_design'
  | 'tech_art'
  | 'ecology_lore';

export type VoxelSurfaceMode = 'sculpted_3d' | 'smooth_skin' | 'voxel';

export type VoxelOperatorPresetId =
  | 'sculpted_3d'
  | 'smooth_skin'
  | 'pure_voxel'
  | 'diorama_bevel'
  | 'sculpted_terrace'
  | 'organic_clay'
  | 'crystal_facet'
  | 'retro_pixel';

export interface VoxelOperatorPresetDefinition {
  id: VoxelOperatorPresetId;
  name: string;
  tagline: string;
  surfaceMode: VoxelSurfaceMode;
  bevelAmount: number;
  taubinSmooth: number;
  terraceLock: number;
  smoothNormals: number;
  rimLightStrength: number;
  outlineCrispness: number;
}

export interface SmartMaterialConfig {
  pipelineStage: PipelineStageId;
  inspectMode: ViewportInspectMode;
  ecologyPreset: EcologyPresetId;
  /** When true, walking across island biomes dynamically updates dirt/moss/erosion texture layers */
  autoBiomeSync: boolean;
  /** Active biome profile driving procedural dirt, moss, and erosion textures */
  activeBiome: BiomeSmartId;
  strategicSubtraction: boolean;
  vdmPlating: boolean;
  slashErosion: boolean;
  /** Voxel surface extraction mode: smooth organic Surface Nets skin or cubic voxel blocks */
  surfaceMode?: VoxelSurfaceMode;
  /** 3D Voxel Geometry & Shading Operator Stack */
  voxelPreset: VoxelOperatorPresetId;
  /** Schema version for migrating legacy saves to current voxel-skin defaults */
  voxelModelVersion?: number;
  /** Watertight 3D convex-edge chamfer / micro-bevel strength (0..1) */
  bevelAmount: number;
  /** Taubin lambda/mu volume-preserving surface relaxation (0..1) */
  taubinSmooth: number;
  /** Locks horizontal Y voxel layers while smoothing X-Z curves (0..1) */
  terraceLock: number;
  /** Blender-style weighted normal blend for sculptural specular roll-off (0..1) */
  smoothNormals: number;
  /** Fresnel silhouette rim-backlight & warm subsurface wrap (0..1) */
  rimLightStrength: number;
  /** Voxel edge seam / ink outline opacity (0.10 = clean cubic micro-seam, 1 = crisp comic ink) */
  outlineCrispness: number;
  /** Dynamic procedural dirt/mud/silt/ash layer intensity (0..1) */
  dirtIntensity: number;
  /** Dynamic procedural moss/lichen/algae layer intensity (0..1) */
  mossIntensity: number;
  /** Dynamic procedural erosion/fissure/striation pattern intensity (0..1) */
  erosionIntensity: number;
  wearIntensity: number; // 0..1
  dustIntensity: number; // 0..1 (kept synced with dirtIntensity for backward compatibility)
  aoStrength: number; // 0..1
  muscleSimIntensity: number; // 0..1
  showSkeleton: boolean;
}

export interface EcologyPresetDefinition {
  id: EcologyPresetId;
  name: string;
  habitatTag: string;
  rationale: string;
  dustHex: string;
  wearHex: string;
  cavityHex: string;
  roughness: number;
  metalness: number;
  recommendedFor: SpeciesId[];
}

export interface CharacterAuditSnapshot {
  activeVoxels: number;
  subtractedVoxels: number;
  vdmPlatesCount: number;
  slashScarsCount: number;
  avgCavityAo: number; // 0..100 %
  avgEdgeCurvature: number; // 0..100 %
  silhouetteAspect: string; // e.g. "1.82:1"
  skeletalJoints: number;
  springChains: number;
  ecologyAligned: boolean;
  ecologyRationale: string;
}

export interface PhysicsIkConfig {
  // Inverse Kinematics
  ikEnabled: boolean;
  footIkWeight: number; // 0..1
  slopeAlignmentWeight: number; // 0..1
  stepHeight: number; // 0.1..0.85
  lookAtEnabled: boolean;
  lookAtWeight: number; // 0..1
  tailIkEnabled: boolean;
  tailStiffness: number; // 4..42
  tailDamping: number; // 0.5..10
  combatIkWeight: number; // 0..1

  // Wuxia Kung-Fu & Martial Arts IK
  wuxiaCombatEnabled: boolean;
  martialKickIkWeight: number; // 0..1.5
  qinggongSlowMoEnabled: boolean;
  qiImpulseScale: number; // 0.5..2.5

  // Physics Engine
  gravity: number; // 6..48 m/s^2
  timeScale: number; // 0.1..1.5
  paused: boolean;
  groundFriction: number; // 1..14
  slopeSlideStrength: number; // 0..1.6
  knockbackScale: number; // 0.3..2.6
  restitution: number; // 0..0.9
  waterBuoyancy: number; // 0.2..2.2
  waterDrag: number; // 0.5..6.0
  ragdollEnabled: boolean;
  ragdollStiffness: number; // 0.25..1.0

  // 3D Debug Gizmos
  gizmoFootTargets: boolean;
  gizmoIkChains: boolean;
  gizmoTailAndLookAt: boolean;
  gizmoForceVectors: boolean;
  gizmoColliders: boolean;
}

export type MartialStanceId =
  | 'neutral'
  | 'dragon_claw'
  | 'whirlwind_kick'
  | 'qinggong_vault'
  | 'tai_chi_deflect';

export interface PhysicsTelemetrySnapshot {
  activeBodies: number;
  activeBoulders: number;
  activeRagdolls: number;
  playerSpeedMs: number;
  playerSlopeDeg: number;
  submergedPct: number;
  groundedFeet: number;
  totalFeet: number;
  solverTimeMs: number;
  stepCount: number;
  martialStance: MartialStanceId;
  wallCrashCount: number;
  deflectCount: number;
  qinggongVaultCount: number;
}

export interface ActiveBuff {
  id: string;
  label: string;
  remaining: number;
  duration: number;
  tone: 'fury' | 'speed' | 'shield' | 'heal' | 'conduit' | 'glory' | 'chill';
}

export type FloatingTextKind =
  | 'normal'
  | 'crit'
  | 'heavy'
  | 'bleed'
  | 'heal'
  | 'fury'
  | 'player_hit'
  | 'dodge'
  | 'dna';

export interface CombatFloatingText {
  id: number;
  text: string;
  subtext?: string;
  screenX: number; // 0..100 viewport %
  screenY: number; // 0..100 viewport %
  kind: FloatingTextKind;
  progress: number; // 0..1
}

export interface WuxiaBannerPayload {
  title: string;
  subtitle: string;
  accentColor: string;
  progress: number;
}

export interface CombatOverlayFrame {
  floatingTexts: CombatFloatingText[];
  hurtFlash: number; // 0..1
  killStreak: number;
  killStreakProgress: number; // 0..1 remaining time
  comboStep: number; // 0..3
  comboProgress: number; // 0..1
  wuxiaBanner?: WuxiaBannerPayload | null;
  bulletTimeActive?: boolean;
}

export interface MinimapBlip {
  dx: number; // world offset X relative to player
  dz: number; // world offset Z relative to player
  kind: 'enemy' | 'elite' | 'pack' | 'nest' | 'loot' | 'lagoon' | 'shrine' | 'orb' | 'friend';
}

export type CoopTransportMode = 'auto' | 'lan' | 'p2p';

export type CoopActiveTransport = 'lan' | 'p2p' | null;

export interface CoopHudSnapshot {
  connected: boolean;
  roomCode: string | null;
  peerCount: number;
  peerNames: string[];
  playerName: string;
  status: 'idle' | 'connecting' | 'connected' | 'error';
  error: string | null;
  transport: CoopActiveTransport;
  lanHost: string | null;
}

export interface ToastNotice {
  id: number;
  title: string;
  detail?: string;
  tone: 'info' | 'reward' | 'warning';
}

export type TextureScale = 1 | 0.5 | 0.25;

export type BiomeZoneId =
  | 'core_valley'
  | 'lagoon_basin'
  | 'basalt_ridge'
  | 'mossy_bluffs'
  | 'golden_coast';

export interface BiomeZoneStatus {
  id: BiomeZoneId;
  label: string;
  essential: boolean;
  state: 'unloaded' | 'loading' | 'loaded' | 'evicted';
  distanceToPlayer: number;
  triggerRadius: number;
  loadTimeMs: number;
  propCount: number;
  dinoCount: number;
}

export interface CacheTelemetrySnapshot {
  memoryHits: number;
  idbHits: number;
  httpHits: number;
  workerBakes: number;
  activeWorkerJobs: number;
  idbBytes: number;
  idbEntryCount: number;
  idbBudgetBytes: number;
  idbAvailable: boolean;
  hitRatePercent: number;
  ormSavingsPercent: number;
}

export interface GeometryCompressionMetrics {
  compiledParts: number;
  totalVertices: number;
  totalTriangles: number;
  uncompressedBytes: number;
  compressedBytes: number;
  savingsPercent: number;
  encoding: string;
}

export interface TextureOptimizationMetrics {
  scale: TextureScale;
  groundSize: number;
  shadowDiscSize: number;
  shadowMapSize: number;
  anisotropy: number;
  fullResBytes: number;
  activeBytes: number;
  savingsPercent: number;
}

export interface AssetOptimizationReport {
  bootTimeMs: number;
  compiledSpecies: SpeciesId[];
  geometry: GeometryCompressionMetrics;
  textures: TextureOptimizationMetrics;
  cache: CacheTelemetrySnapshot;
  zones: BiomeZoneStatus[];
}

export interface CdpMetricsSnapshot {
  Timestamp: number;
  WebGLVersion: string;
  FramesPerSecond: number;
  FrameTimeMs: number;
  P95FrameTimeMs: number;
  GpuTimeMs: number | null;
  SimTimeMs: number;
  CullTimeMs: number;
  RenderTimeMs: number;
  LongTaskCount: number;
  BootTimeMs: number;
  JSHeapUsedSizeMB: number | null;
  WebGLDrawCalls: number;
  WebGLTriangles: number;
  WebGLGeometries: number;
  WebGLTextures: number;
  CulledEntities: number;
  TotalAiEntities: number;
  LoadedZones: number;
  TotalZones: number;
  GeometrySavingsPercent: number;
  TextureSavingsPercent: number;
  CacheHitRatePercent: number;
  IdbCacheMB: number;
  QualityTier: QualityTier;
  TextureScale: TextureScale;
}

export interface PerfMetricsSnapshot {
  fps: number;
  frameTimeMs: number;
  p95FrameTimeMs: number;
  simTimeMs: number;
  cullTimeMs: number;
  renderTimeMs: number;
  gpuTimeMs: number | null;
  longTaskCount: number;
  bootTimeMs: number;
  jsHeapUsedMb: number | null;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  culledEntities: number;
  totalAiEntities: number;
  pixelRatio: number;
  webglVersion: string;
  qualityTier: QualityTier;
  textureScale: TextureScale;
  isSoftwareGl: boolean;
  gpuRenderer: string;
  benchmarkRunning: boolean;
  benchmarkProgress: number;
  lastBenchmarkSummary: BenchmarkSummary | null;
  geometryStats: GeometryCompressionMetrics;
  textureStats: TextureOptimizationMetrics;
  cacheStats: CacheTelemetrySnapshot;
  zones: BiomeZoneStatus[];
}

export interface BenchmarkSummary {
  durationSec: number;
  frames: number;
  avgFps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  maxDrawCalls: number;
  qualityTier: QualityTier;
  timestamp: string;
}

export type SkillBranchId = 'ferocity' | 'cataclysm' | 'bastion';

export type SkillNodeId =
  | 'ferocity_fangs'
  | 'ferocity_precision'
  | 'ferocity_barrage'
  | 'ferocity_executioner'
  | 'cataclysm_fury'
  | 'cataclysm_aftershock'
  | 'cataclysm_leap'
  | 'cataclysm_wrath'
  | 'bastion_scales'
  | 'bastion_reflexes'
  | 'bastion_aegis'
  | 'bastion_sovereign';

export interface SkillNodeDefinition {
  id: SkillNodeId;
  branch: SkillBranchId;
  tier: 1 | 2 | 3 | 4;
  name: string;
  shortTag: string;
  isActiveSkill?: boolean;
  keybind?: string;
  maxRank: number;
  requires?: SkillNodeId;
  description: string;
  rankSummaries: string[];
}

export interface SkillBranchMeta {
  id: SkillBranchId;
  name: string;
  subtitle: string;
  accentHex: string;
  glowRgba: string;
}

export interface DepthOfFieldConfig {
  enabled: boolean;
  autoFocus: boolean;
  focusDistance: number; // 2..60 meters
  aperture: number; // 0.0001..0.0012 bokeh strength
  maxBlur: number; // 0.002..0.020 max blur radius
}

export type DesktopControlScheme = 'moba_qwer' | 'wasd_1234';
export type UltimateSkillId =
  | 'cataclysm_leap'
  | 'ferocity_barrage'
  | 'bastion_aegis';
export type AimableSkillId = 'heavy' | 'whirl' | 'roar' | 'ultimate' | 'dash';
export type SkillAimShape = 'cone' | 'aoe' | 'leap' | 'dash';

export interface SkillAimState {
  skillId: AimableSkillId;
  shape: SkillAimShape;
  dirX: number;
  dirZ: number;
  distanceNorm: number; // 0..1
  range: number;
  radius: number;
  cancelled: boolean;
}

export interface HudSnapshot {
  mode: GameMode;
  species: SpeciesId;
  domain: LocomotionDomain;
  isFlying: boolean;
  isSubmerged: boolean;
  altitudeMeters: number;
  depthMeters: number;
  skinId: string;
  stage: LifeStageInfo;
  growth: number; // 0..100
  health: number;
  maxHealth: number;
  fury: number; // 0..100
  maxFury: number;
  hunger: number; // 0..100
  thirst: number; // 0..100
  stamina: number; // 0..100
  dna: number;
  biome: string;
  packCount: number;
  maxPack: number;
  hasNest: boolean;
  eggCount: number;
  eggIncubation: number; // 0..100
  canDrink: boolean;
  canEat: boolean;
  canForage: boolean;
  canLayEgg: boolean;
  canBuildNest: boolean;
  canActivateShrine: boolean;
  nearbyShrineLabel: string | null;
  hatchTaps: number;
  hatchTapsRequired: number;
  canMudBath: boolean;
  canSharpenClaws: boolean;
  canEatExoticFruit: boolean;
  nearbyExoticFruitLabel: string | null;
  mudBathTimer: number;
  sharpenBuffTimer: number;
  timeOfDay: number;
  timePhase: WorldTimePhase;
  weather: WeatherKind;
  peacefulMode: boolean;
  isSleeping: boolean;
  sniffActive: boolean;
  sniffTargetLabel: string | null;
  collectedWildEggs: number;
  totalWildEggs: number;
  flowerSpeedTimer: number;
  canShakeTree: boolean;
  canCollectWildEgg: boolean;
  cameraMode: CameraMode;
  desktopControlScheme: DesktopControlScheme;
  activeUltimateId: UltimateSkillId;
  nephalemGloryStacks: number;
  nephalemGloryTimer: number;
  chilledTimer: number;
  chaseTargetName: string | null;
  inWater: boolean;
  attackCooldown: number;
  attackMaxCooldown: number;
  heavyCooldown: number;
  heavyMaxCooldown: number;
  whirlCooldown: number;
  whirlMaxCooldown: number;
  roarCooldown: number;
  roarMaxCooldown: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  potionCooldown: number;
  potionMaxCooldown: number;
  barrageCooldown: number;
  barrageMaxCooldown: number;
  leapCooldown: number;
  leapMaxCooldown: number;
  aegisCooldown: number;
  aegisMaxCooldown: number;
  aegisActive: boolean;
  skillPoints: number;
  totalSkillPointsEarned: number;
  skillRanks: Record<SkillNodeId, number>;
  comboStep: number;
  totalKills: number;
  eliteKills: number;
  buffs: ActiveBuff[];
  activeQuest: ActiveQuestState | null;
  completedQuestIds: string[];
  targetInfo: TargetInfo | null;
  minimapBlips: MinimapBlip[];
  playerHeading: number;
  perf: PerfMetricsSnapshot;
  playerPos: { x: number; z: number };
  characterForge: SmartMaterialConfig;
  characterAudit: CharacterAuditSnapshot;
  prototypeAnim: PrototypeAnimId;
  physicsIk: PhysicsIkConfig;
  physicsTelemetry: PhysicsTelemetrySnapshot;
  dof: DepthOfFieldConfig;
  coop: CoopHudSnapshot;
}

export interface SavedProgress {
  dna: number;
  unlockedSkins: string[];
  selectedSpecies: SpeciesId;
  selectedSkin: string;
  qualityTier: QualityTier;
  muted: boolean;
  peacefulMode?: boolean;
  completedQuests: string[];
  bestGrowthBySpecies: Record<SpeciesId, number>;
  skillPointsEarned: number;
  skillRanks: Partial<Record<SkillNodeId, number>>;
  desktopControlScheme?: DesktopControlScheme;
  activeUltimateId?: UltimateSkillId;
  smartMaterial?: Partial<SmartMaterialConfig>;
  physicsIk?: Partial<PhysicsIkConfig>;
  dof?: Partial<DepthOfFieldConfig>;
}

export interface DinoPerfBridge {
  getMetrics: () => PerfMetricsSnapshot;
  getCdpSnapshot: () => CdpMetricsSnapshot;
  getAssetReport: () => AssetOptimizationReport;
  setQuality: (tier: QualityTier) => void;
  setTextureScale: (scale: TextureScale) => void;
  loadZone: (zoneId: BiomeZoneId) => Promise<void>;
  evictZone: (zoneId: BiomeZoneId) => boolean;
  loadAllZones: () => Promise<void>;
  clearAssetCache: () => Promise<void>;
  runBenchmark: (durationSec?: number) => Promise<BenchmarkSummary>;
  stopBenchmark: () => void;
  teleport: (x: number, z: number) => void;
  spawnSpecies: (species: SpeciesId) => void;
  setGrowth: (percent: number) => void;
  triggerRoar: () => void;
}

declare global {
  interface Window {
    __DINO_PERF__?: DinoPerfBridge;
  }
}
