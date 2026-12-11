import * as THREE from 'three';
import {
  ActiveBuff,
  AimableSkillId,
  AssetOptimizationReport,
  BenchmarkSummary,
  BiomeSmartId,
  BiomeZoneId,
  CameraMode,
  CdpMetricsSnapshot,
  CombatFloatingText,
  CombatOverlayFrame,
  CoopTransportMode,
  createDefaultPhysicsIkConfig,
  createDefaultSmartMaterial,
  createEmptySkillRanks,
  DesktopControlScheme,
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
  SkillAimState,
  SkillNodeId,
  SKIN_CATALOG,
  SmartMaterialConfig,
  SPECIES_CATALOG,
  SPECIES_DEFAULT_ECOLOGY,
  SpeciesId,
  TargetInfo,
  TextureScale,
  ToastNotice,
  UltimateSkillId,
  WeatherKind,
} from '../types';
import {
  buildPrehistoricWorld,
  downloadIslandMapBundle,
  ensureTreeLibraryReady,
  FoliageContactActor,
  generateIslandNavmesh,
  getActiveIslandLayout,
  getBiomeAt,
  getIslandConfig,
  getTerrainHeight,
  ISLAND_RADIUS,
  type IslandExportTarget,
  type IslandMapConfig,
  type IslandNavmeshGrid,
  isNearFreshWater,
  LAGOON_CENTER,
  NEST_SPAWN_POS,
  PropImpactEvent,
  RIDGE_CENTER,
  setIslandConfig,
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
  setProceduralTextureQuality,
  setRigLod,
  setSculptedPartCacheTier,
  setSharedContactShadowTexture,
  smartConfigToSculptOptions,
} from '../dinoModel';
import { idbTextureCache } from '../cache';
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
  createSkillAimIndicator,
  CursorReticleRig,
  EliteHazardSystem,
  EnemyHaloRig,
  GloryOrbVisual,
  LeapMarkerRig,
  LightningArcPool,
  PrimalShrineRig,
  SkillAimIndicatorRig,
} from '../diabloWorld';
import { getGeometryCompressionMetrics } from '../spriteStack';
import {
  createDownscaledContactShadowTexture,
  createDownscaledGroundTexture,
  WebGLRenderCore,
} from '../webglCore';
import { createPreloadedAudioSpecs, DinoAudioEngine } from '../audio';
import { DinoCoopManager, type CoopEventPayload } from '../coop/coopManager';
import {
  AssetLoadProgress,
  GameAssetManager,
} from '../assetManager';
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
import {
  ELITE_TITLES,
  ELEMENTAL_AFFIX_POOL,
  AFFIX_DISPLAY_LABEL,
  SHRINE_LABELS,
  AiDinosaur,
  PrimalShrineEntity,
  GloryOrbEntity,
  MeatPickup,
  ActiveEgg,
  WorldFloatingText,
  EngineCallbacks,
  ZONE_CENTERS,
  ZONE_ECOSYSTEM_PLAN,
  _camGoal,
  _camLook,
  _moveDir,
  _forward,
  _right,
  _projVec,
  _raycaster,
  _mouseNdc,
  _rayPt,
  _ikLookTarget,
  _ikCombatTarget,
  _aiLookTarget,
  POTION_COOLDOWN,
  DASH_COOLDOWN,
  ROAR_COOLDOWN,
  BARRAGE_COOLDOWN,
  LEAP_COOLDOWN,
  AEGIS_COOLDOWN,
  COMBO_WINDOW,
  STREAK_WINDOW,
  SHRINE_DURATION,
  SHRINE_RESPAWN,
  GLORY_DURATION,
} from './engineTypes';
import * as inputCursorController from './inputCursorController';
import * as physicsSandboxController from './physicsSandboxController';
import * as combatSkillsController from './combatSkillsController';
import * as ecosystemAiController from './ecosystemAiController';
import * as simulationLoopController from './simulationLoopController';
import * as cameraTelemetryController from './cameraTelemetryController';

/**
 * Creates and runs a lightweight GameAssetManager that preloads core textures,
 * procedural Web Audio buffers, and the botanical tree library before
 * DinoSimEngine mounts and starts its render loop.
 */
export async function createPreloadedGameAssetManager(
  qualityTier: QualityTier,
  onProgress?: (progress: AssetLoadProgress) => void,
): Promise<GameAssetManager> {
  const manager = new GameAssetManager();
  const textureScale: TextureScale =
    qualityTier === 'ultra' ? 1 : qualityTier === 'balanced' ? 0.5 : 0.25;

  setProceduralTextureQuality(qualityTier, textureScale);
  setSculptedPartCacheTier(qualityTier);

  manager.registerTask({
    key: 'idb_cache_warmup',
    label: 'Persistent Texture Cache',
    run: () => idbTextureCache.warmup(),
  });

  manager.registerTask({
    key: 'ez_tree_library',
    label: 'Botanical Foliage Library',
    run: () => ensureTreeLibraryReady(),
  });

  manager.registerTexture({
    key: 'ground_albedo',
    label: 'Prehistoric Terrain Albedo',
    factory: () => createDownscaledGroundTexture(textureScale, 4),
    options: {
      colorSpace: THREE.SRGBColorSpace,
      ownedByManager: true,
    },
  });

  manager.registerTexture({
    key: 'contact_shadow',
    label: 'Contact Grounding Shadow Map',
    factory: () => createDownscaledContactShadowTexture(textureScale),
    options: {
      ownedByManager: true,
    },
  });

  const audioSpecs = createPreloadedAudioSpecs();
  for (let i = 0; i < audioSpecs.length; i++) {
    const spec = audioSpecs[i];
    manager.registerAudio({
      key: spec.key,
      label: spec.label,
      factory: spec.factory,
    });
  }

  await manager.preloadAll(onProgress);
  return manager;
}

export class DinoSimEngine {
  public callbacks: EngineCallbacks;
  public progress: SavedProgress;
  public audio: DinoAudioEngine;
  public assetManager: GameAssetManager;
  public assetsReady = false;
  public loopStarted = false;
  public readyPromise: Promise<AssetLoadProgress>;

  // Dedicated WebGL2 rendering & profiling core
  public core: WebGLRenderCore;
  public world: WorldEnvironment;
  public vfx: CombatVfxSystem;
  public cursorReticle: CursorReticleRig;
  public enemyHalo: EnemyHaloRig;
  public leapMarker: LeapMarkerRig;
  public skillAimIndicator: SkillAimIndicatorRig;
  public lightningPool: LightningArcPool;
  public hazardSystem: EliteHazardSystem;
  public physicsWorld: PhysicsWorld;
  public gizmoRenderer: PhysicsGizmoRenderer;
  public spawnedZones = new Set<BiomeZoneId>();

  public playerRig: DinosaurRig;
  public playerBody: RigidBodyState;
  public playerIk: DinoIkState;
  public aegisMesh: THREE.Group;
  public roarRing: THREE.Mesh;
  public roarRingTimer = 0;

  public introNest: THREE.Group;
  public introEgg: THREE.Group;
  public playerNest: THREE.Group | null = null;
  public playerNestPos: { x: number; y: number; z: number } | null = null;
  public activeEggs: ActiveEgg[] = [];

  public aiDinos: AiDinosaur[] = [];
  public nextAiId = 1;
  public meatPickups: MeatPickup[] = [];
  public shrines: PrimalShrineEntity[] = [];
  public gloryOrbs: GloryOrbEntity[] = [];

  // Game & Player state
  public mode: GameMode = 'menu';
  public hatchTimer = 0;
  public hatchTaps = 0;
  public hatchTapsRequired = 4;
  public hatchBounce = 0;
  public mudBathTimer = 0;
  public sharpenBuffTimer = 0;
  public timeOfDay = 0.34;
  public weather: WeatherKind = 'clear';
  public rainIntensity = 0;
  public weatherTimer = 95;
  public dayNightPaused = false;
  public navmesh!: IslandNavmeshGrid;
  public coop!: DinoCoopManager;
  public peacefulMode = true;
  public isSleeping = false;
  public sleepZzzAccum = 0;
  public sniffTimer = 0;
  public sniffPulseAccum = 0;
  public sniffTargetPos: { x: number; y: number; z: number; label: string } | null = null;
  public flowerSpeedTimer = 0;
  public collectedWildEggs = 0;
  public bounceCooldown = 0;
  public species: SpeciesId;
  public skinId: string;
  public growth = 0;
  public lastStageId: LifeStageId = 'hatchling';
  public health = 100;
  public maxHealth = 100;
  public fury = 35;
  public maxFury = 100;
  public hunger = 88;
  public thirst = 88;
  public stamina = 100;
  public dna = 60;

  public px = NEST_SPAWN_POS.x;
  public py = 0;
  public pz = NEST_SPAWN_POS.z;
  public pHeading = -Math.PI * 0.72;
  public pVelY = 0;
  public pSpeed = 0;
  public isGrounded = true;
  public inWater = false;
  public isFlying = false;
  public targetFlightAltitude = 7.5;
  public targetSwimDepth = 0;
  public touchVerticalDir: -1 | 0 | 1 = 0;
  public stepAccum = 0;

  // ARPG Combat State
  public attackCooldown = 0;
  public attackMaxCooldown = 0.44;
  public attackAnim = 0;
  public comboStep = 0; // 0..3
  public comboResetTimer = 0;

  public heavyCooldown = 0;
  public heavyAnim = 0;
  public heavyImpactPending = false;
  public heavyImpactDelay = 0;
  public heavyLungeVel = 0;

  public whirlCooldown = 0;
  public whirlAnim = 0;

  public roarCooldown = 0;
  public roarAnim = 0;
  public frenzyTimer = 0; // War Cry Frenzy buff duration

  public dashCooldown = 0;
  public dashAnim = 0;
  public dashInvulnTimer = 0;
  public dashDirX = 0;
  public dashDirZ = 0;

  public potionCooldown = 0;
  public drinkAnim = 0;
  public playerHitReactAnim = 0;
  public hurtFlash = 0;
  public hitStopTimer = 0;

  // Skill Tree Progression & Active Tier-3 Combat Skills
  public skillRanks: Record<SkillNodeId, number> = createEmptySkillRanks();
  public skillPointsEarned = 3;
  public growthMilestonesAwarded = 0;

  public barrageCooldown = 0;
  public flurryAnim = 0;
  public barrageHitsRemaining = 0;
  public barrageHitTimer = 0;
  public barrageHitIndex = 0;

  public leapCooldown = 0;
  public ultimateAnim = 0;
  public leapImpactPending = false;
  public leapImpactDelay = 0;
  public leapTotalDuration = 0.62;
  public leapStartX = 0;
  public leapStartZ = 0;
  public leapTargetX = 0;
  public leapTargetZ = 0;

  public aegisCooldown = 0;
  public aegisTimer = 0;
  public aegisCounterCd = 0;
  public vigorTimer = 0;

  // Diablo World Buffs: Primal Shrines, Nephalem Glory & Elemental Chill
  public activeShrineType: PrimalShrineType | null = null;
  public activeShrineTimer = 0;
  public conduitZapAccum = 0;
  public nephalemGloryStacks = 0;
  public nephalemGloryTimer = 0;
  public gloryProcCd = 0;
  public chilledTimer = 0;

  public executeAnim = 0;
  public wrathPulseAccum = 0;

  public killStreak = 0;
  public killStreakTimer = 0;
  public totalKills = 0;
  public eliteKills = 0;

  // Projected 3D floating combat text
  public floatingTexts: WorldFloatingText[] = [];
  public nextTextId = 1;
  public lastOverlayHadContent = false;

  // Camera state (Free-Orbit + Diablo Isometric Toggle)
  public cameraMode: CameraMode = 'orbit';
  public camYaw = -Math.PI * 0.72;
  public camPitch = 0.36;
  public camDistance = 12.8;
  public savedOrbitPitch = 0.36;
  public savedOrbitDistance = 12.8;
  public camShake = 0;
  public isDragging = false;
  public dragMoved = false;
  public pointerDownX = 0;
  public pointerDownY = 0;
  public lastPointerX = 0;
  public lastPointerY = 0;

  // Multi-touch pinch-to-zoom & pointer isolation (prevents mobile UI buttons from triggering ground clicks)
  public activeCanvasPointers = new Map<number, { x: number; y: number }>();
  public primaryCanvasPointerId: number | null = null;
  public isPinching = false;
  public pinchPrevDistance = 0;

  // Diablo Cursor Aiming, Hover & Click-to-Chase State
  public pointerOnCanvas = false;
  public pointerClientX = 0;
  public pointerClientY = 0;
  public hasCursorHit = false;
  public cursorWorldX = 0;
  public cursorWorldY = 0;
  public cursorWorldZ = 0;
  public hoveredEnemy: AiDinosaur | null = null;
  public hoveredShrine: PrimalShrineEntity | null = null;
  public hoveredLootIndex = -1;
  public chaseTarget: AiDinosaur | null = null;
  public chaseShrine: PrimalShrineEntity | null = null;
  public chaseLootIndex = -1;
  public moveTargetPos: { x: number; z: number } | null = null;
  public isLeftPointerDown = false;
  public isRightPointerDown = false;
  public leftHoldTimer = 0;
  public combatTurnLockTimer = 0;
  public lastHoverRaycastTime = 0;

  // Wild Rift / MOBA Control Scheme, Active Ultimate & Live Aiming State
  public desktopControlScheme: DesktopControlScheme = 'moba_qwer';
  public activeUltimateId: UltimateSkillId = 'cataclysm_leap';
  public activeSkillAim: SkillAimState | null = null;

  // Input state
  public keys = new Set<string>();
  public touchMoveX = 0;
  public touchMoveY = 0;
  public touchSprint = false;

  // Quests & target state
  public completedQuestIds: Set<string>;
  public questProgressMap: Record<string, number> = {};
  public lastHitTarget: AiDinosaur | null = null;
  public targetDisplayTimer = 0;
  public toastIdCounter = 1;

  // Loop & CDP Performance Telemetry
  public clock = new THREE.Clock();
  public frameId = 0;
  public disposed = false;
  public lastHudPush = 0;
  public frameTimes = new Float32Array(60);
  public frameCursor = 0;
  public frameSampleCount = 0;
  public lastSimMs = 0;
  public lastCullMs = 0;
  public lastRenderMs = 0;
  public culledEntities = 0;
  public bootTimeMs = 0;

  // CDP Benchmark state
  public benchmarkRunning = false;
  public benchmarkDuration = 8;
  public benchmarkElapsed = 0;
  public benchmarkFrames: number[] = [];
  public benchmarkMaxDrawCalls = 0;
  public benchmarkResolve: ((summary: BenchmarkSummary) => void) | null = null;
  public lastBenchmarkSummary: BenchmarkSummary | null = null;

  // Character Forge: Structured Iteration, Smart Materials & Prototype Motion state
  public smartMaterial: SmartMaterialConfig;
  public prototypeAnim: PrototypeAnimId = 'idle';
  public prototypeTimer = 0;
  public forgeTurntableActive = false;
  public biomeSmartSyncTimer = 0;
  public lastAppliedBiome: BiomeSmartId = 'fern_valley';
  public lastAppliedWet = false;

  // IK & Physics Engine Configuration + Zero-GC Scratch Buffers
  public physicsIk: PhysicsIkConfig;
  public simTimeSec = 0;
  public singleStepRequested = false;
  public nextRagdollId = 1;
  public aiBodiesScratch: RigidBodyState[] = [];
  public aiBodyOwnersScratch: AiDinosaur[] = [];
  public gizmoEntriesScratch: GizmoDinoEntry[] = [];
  public foliageActorsScratch: FoliageContactActor[] = [];
  public dashPropHitAccum = 0;

  // Wuxia Martial Arts Physics & IK Choreography State
  public wuxiaSlowMoTimer = 0;
  public wuxiaBanner: {
    title: string;
    subtitle: string;
    accentColor: string;
    timer: number;
    duration: number;
  } | null = null;
  public martialKickSide: 1 | -1 = 1;
  public wallCrashCount = 0;
  public deflectCount = 0;
  public qinggongVaultCount = 0;
  public qinggongAirTimer = 0;

  constructor(
    container: HTMLElement,
    initialProgress: SavedProgress,
    callbacks: EngineCallbacks,
    preloadedAssets?: GameAssetManager,
  ) {
    const bootStart = performance.now();
    this.callbacks = callbacks;
    this.assetManager = preloadedAssets ?? new GameAssetManager();
    this.progress = { ...initialProgress };
    this.peacefulMode = initialProgress.peacefulMode ?? true;
    this.species = initialProgress.selectedSpecies;
    this.skinId = initialProgress.selectedSkin;
    this.dna = initialProgress.dna;
    this.completedQuestIds = new Set(initialProgress.completedQuests);
    this.skillPointsEarned = Math.max(3, initialProgress.skillPointsEarned ?? 3);
    this.skillRanks = {
      ...createEmptySkillRanks(),
      ...(initialProgress.skillRanks ?? {}),
    };
    this.desktopControlScheme =
      initialProgress.desktopControlScheme === 'wasd_1234'
        ? 'wasd_1234'
        : 'moba_qwer';
    this.activeUltimateId =
      initialProgress.activeUltimateId === 'ferocity_barrage' ||
      initialProgress.activeUltimateId === 'bastion_aegis'
        ? initialProgress.activeUltimateId
        : 'cataclysm_leap';
    const clampInit01 = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.max(0, Math.min(1, v))
        : fallback;
    const defaultSmart = createDefaultSmartMaterial(this.species);
    const savedSmart = initialProgress.smartMaterial ?? {};
    const hasLatestVoxelMigration =
      savedSmart.voxelModelVersion === defaultSmart.voxelModelVersion;
    const initialDirt =
      typeof savedSmart.dirtIntensity === 'number'
        ? savedSmart.dirtIntensity
        : typeof savedSmart.dustIntensity === 'number'
          ? savedSmart.dustIntensity
          : defaultSmart.dirtIntensity;
    this.smartMaterial = {
      ...defaultSmart,
      ...savedSmart,
      voxelModelVersion: defaultSmart.voxelModelVersion,
      surfaceMode: hasLatestVoxelMigration
        ? (savedSmart.surfaceMode ?? defaultSmart.surfaceMode)
        : defaultSmart.surfaceMode,
      voxelPreset: hasLatestVoxelMigration
        ? (savedSmart.voxelPreset ?? defaultSmart.voxelPreset)
        : defaultSmart.voxelPreset,
      bevelAmount: hasLatestVoxelMigration
        ? clampInit01(savedSmart.bevelAmount, defaultSmart.bevelAmount)
        : defaultSmart.bevelAmount,
      taubinSmooth: hasLatestVoxelMigration
        ? clampInit01(savedSmart.taubinSmooth, defaultSmart.taubinSmooth)
        : defaultSmart.taubinSmooth,
      terraceLock: hasLatestVoxelMigration
        ? clampInit01(savedSmart.terraceLock, defaultSmart.terraceLock)
        : defaultSmart.terraceLock,
      smoothNormals: hasLatestVoxelMigration
        ? clampInit01(savedSmart.smoothNormals, defaultSmart.smoothNormals)
        : defaultSmart.smoothNormals,
      rimLightStrength: hasLatestVoxelMigration
        ? clampInit01(savedSmart.rimLightStrength, defaultSmart.rimLightStrength)
        : defaultSmart.rimLightStrength,
      outlineCrispness: hasLatestVoxelMigration
        ? clampInit01(savedSmart.outlineCrispness, defaultSmart.outlineCrispness)
        : defaultSmart.outlineCrispness,
      dirtIntensity: initialDirt,
      dustIntensity: initialDirt,
    };
    if (this.smartMaterial.autoBiomeSync) {
      const spawnBiome = biomeNameToSmartId(
        getBiomeAt(NEST_SPAWN_POS.x, NEST_SPAWN_POS.z),
      );
      this.smartMaterial.activeBiome = spawnBiome;
    }
    this.lastAppliedBiome = this.smartMaterial.activeBiome;
    this.physicsIk = {
      ...createDefaultPhysicsIkConfig(),
      ...(initialProgress.physicsIk ?? {}),
      paused: false,
    };
    this.audio = new DinoAudioEngine(initialProgress.muted);
    if (this.assetManager.getAllAudioBuffers().size > 0) {
      this.audio.attachPreloadedBuffers(this.assetManager.getAllAudioBuffers());
    }

    const preloadedGround =
      this.assetManager.getTexture<THREE.CanvasTexture>('ground_albedo');
    const preloadedShadow =
      this.assetManager.getTexture<THREE.CanvasTexture>('contact_shadow');
    if (preloadedGround) {
      this.assetManager.releaseTextureOwnership('ground_albedo');
    }
    if (preloadedShadow) {
      this.assetManager.releaseTextureOwnership('contact_shadow');
    }

    // 1. Initialize dedicated WebGL2 Render Core (reusing preloaded textures when ready)
    this.core = new WebGLRenderCore(
      container,
      initialProgress.qualityTier,
      callbacks.onContextLost,
      initialProgress.dof,
      preloadedGround || preloadedShadow
        ? {
            groundTexture: preloadedGround,
            contactShadowTexture: preloadedShadow,
          }
        : undefined,
    );
    this.core.mark('dino-boot-start');

    setSharedContactShadowTexture(this.core.getContactShadowTexture());

    // 2. Build Prehistoric Island World
    this.world = buildPrehistoricWorld(
      this.core.getGroundTexture(),
      this.core.getShadowsEnabled(),
      initialProgress.qualityTier,
    );
    this.core.scene.add(this.world.group);
    if (this.world.landmarks) {
      this.navmesh = generateIslandNavmesh(
        getIslandConfig(),
        this.world.colliders,
        this.world.landmarks,
        5.0,
      );
    }

    // 3. Dedicated Pooled Combat VFX & Diablo World Systems
    this.vfx = new CombatVfxSystem();
    this.core.scene.add(this.vfx.group);

    this.cursorReticle = createGroundCursorReticle();
    this.core.scene.add(this.cursorReticle.group);

    this.enemyHalo = createEnemySelectionHalo();
    this.core.scene.add(this.enemyHalo.group);

    this.leapMarker = createLeapLandingMarker();
    this.core.scene.add(this.leapMarker.group);

    this.skillAimIndicator = createSkillAimIndicator();
    this.core.scene.add(this.skillAimIndicator.group);

    this.lightningPool = new LightningArcPool();
    this.core.scene.add(this.lightningPool.group);

    this.hazardSystem = new EliteHazardSystem();
    this.core.scene.add(this.hazardSystem.group);

    // 3b. Fixed-Timestep Physics World & 3D IK/Force Gizmo Renderer
    this.physicsWorld = new PhysicsWorld(this.core.scene, this.world.colliders);
    this.physicsWorld.spawnInitialWorldBoulders();
    this.gizmoRenderer = new PhysicsGizmoRenderer(this.core.scene);

    this.core.bindTextureSwapHooks({
      onGroundTextureSwap: (tex) => this.world.updateGroundTexture(tex),
      onContactShadowTextureSwap: (tex) => setSharedContactShadowTexture(tex),
    });

    const aniso = this.core.getActiveAnisotropy();
    const shadows = this.core.getShadowsEnabled();

    // 4. Build Intro Nest & Egg at valley clearing
    const nestY = getTerrainHeight(NEST_SPAWN_POS.x, NEST_SPAWN_POS.z);
    this.introNest = createNestGroup(shadows, aniso);
    this.introNest.position.set(NEST_SPAWN_POS.x, nestY, NEST_SPAWN_POS.z);
    this.core.scene.add(this.introNest);

    this.introEgg = createEggMesh(getSkinById(this.skinId).accent, shadows, aniso);
    this.introEgg.position.set(NEST_SPAWN_POS.x, nestY + 0.14, NEST_SPAWN_POS.z);
    this.introEgg.visible = false;
    this.core.scene.add(this.introEgg);

    // 5. Create Player Dinosaur Rig, Rigid Body & IK State
    this.playerRig = createDinosaurRig(
      this.species,
      getSkinById(this.skinId),
      aniso,
      shadows,
      this.smartMaterial,
    );
    this.py = nestY;
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.playerBody = createRigidBody({
      x: this.px,
      y: this.py,
      z: this.pz,
      mass: this.playerRig.ikMetrics.bodyMass,
      radius: 0.9,
      height: this.playerRig.baseBodyY * 1.45,
      restitution: 0.18,
      friction: 1.0,
      buoyancyFactor: this.playerRig.ikMetrics.buoyancyFactor,
    });
    this.playerIk = createDinoIkState(this.playerRig);
    this.aegisMesh = createAegisShieldMesh();
    this.playerRig.root.add(this.aegisMesh);
    this.syncPlayerStatsForGrowth(true);
    this.core.scene.add(this.playerRig.root);

    // Roar Shockwave Ring
    this.roarRing = createRoarRing();
    this.core.scene.add(this.roarRing);

    // Spawn 4 Ancient Primal Shrines across island landmarks
    this.spawnPrimalShrines();

    // 6. Populate ONLY core_valley ecosystem on boot; distant biome herds lazy-load on proximity
    this.spawnZoneEcosystem('core_valley');

    this.coop = new DinoCoopManager({
      scene: this.core.scene,
      getAnisotropy: () => this.core.getActiveAnisotropy(),
      getShadows: () => this.core.getShadowsEnabled(),
      vfx: this.vfx,
      audio: this.audio,
      spawnFloatingText: (wx, wy, wz, text, kind, subtext) =>
        this.spawnFloatingText(wx, wy, wz, text, kind ?? 'normal', subtext),
      emitToast: (title, detail, tone) => this.emitToast(title, detail, tone ?? 'info'),
      onStatusChange: () => {
        if (!this.disposed) this.pushHudSnapshot();
      },
      onPeerEvent: (_peerId, peerName, evt) =>
        this.handleRemoteCoopEvent(peerName, evt),
    });

    this.attachEvents();
    this.registerPerfBridge();
    this.pushHudSnapshot();

    // Gate the game loop: wait for all textures (including async bark/foliage images)
    // and preloaded Web Audio buffers to finish before rendering frame 1.
    this.readyPromise = this.finalizeAssetsAndStartLoop(bootStart);
  }

  private async finalizeAssetsAndStartLoop(
    bootStart: number,
  ): Promise<AssetLoadProgress> {
    // If engine was constructed without calling createPreloadedGameAssetManager first,
    // ensure audio buffers are preloaded before starting the loop.
    if (this.audio.getPreloadedBufferCount() === 0) {
      const audioSpecs = createPreloadedAudioSpecs();
      for (let i = 0; i < audioSpecs.length; i++) {
        const spec = audioSpecs[i];
        this.assetManager.registerAudio({
          key: spec.key,
          label: spec.label,
          factory: spec.factory,
        });
      }
      await this.assetManager.preloadAll((p) => {
        this.callbacks.onAssetProgress?.({
          ...p,
          progress: Math.min(0.85, p.progress * 0.85),
          ready: false,
        });
      });
      if (!this.disposed) {
        this.audio.attachPreloadedBuffers(this.assetManager.getAllAudioBuffers());
      }
    }

    if (this.disposed) {
      return this.assetManager.getProgress();
    }

    this.callbacks.onAssetProgress?.({
      ...this.assetManager.getProgress(),
      currentAsset: 'Uploading World & Foliage Textures to GPU',
      progress: 0.9,
      phase: 'loading',
      ready: false,
    });

    await this.assetManager.awaitSceneTexturesReady(
      this.core.scene,
      this.core.renderer,
      this.core.capabilities.isSoftwareGl,
    );

    if (this.disposed) {
      return this.assetManager.getProgress();
    }

    this.callbacks.onAssetProgress?.({
      ...this.assetManager.getProgress(),
      currentAsset: 'Compiling WebGL Shaders',
      progress: 0.96,
      phase: 'loading',
      ready: false,
    });

    this.core.prewarmShaders();

    this.core.mark('dino-boot-end');
    this.core.measure('dino-boot', 'dino-boot-start', 'dino-boot-end');
    this.bootTimeMs = Number((performance.now() - bootStart).toFixed(1));

    this.assetsReady = true;
    const finalProgress: AssetLoadProgress = {
      ...this.assetManager.getProgress(),
      progress: 1,
      phase: 'ready',
      ready: true,
      currentAsset: 'Ready',
      elapsedMs: this.bootTimeMs,
    };
    this.callbacks.onAssetProgress?.(finalProgress);
    this.pushHudSnapshot();

    this.clock.start();
    this.startLoop();
    return finalProgress;
  }

  public attachEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const canvas = this.core.renderer.domElement;
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('pointerleave', this.handlePointerLeave);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
    canvas.addEventListener('wheel', this.handleWheel, { passive: true });
  }

  public isInteractiveUiTarget(target: EventTarget | null): boolean {
    if (!target || !(target instanceof Element)) return false;
    if (target === this.core.renderer.domElement) return false;
    return Boolean(
      target.closest(
        'button, a, input, select, textarea, label, [role="button"], [data-hud-interactive]',
      ),
    );
  }

  private computeActivePinchDistance(): number {
    if (this.activeCanvasPointers.size < 2) return 0;
    const pts = Array.from(this.activeCanvasPointers.values());
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  public handleResize = () => {
    this.core.resize();
  };

  public handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  public handlePointerLeave = () => {
    this.pointerOnCanvas = false;
    this.cursorReticle.group.visible = false;
  };

  public handleKeyDown = (e: KeyboardEvent) => {
    if (
      document.activeElement &&
      ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
    ) {
      return;
    }
    const code = e.code;
    this.keys.add(code);

    if (this.mode === 'hatching') {
      if (
        code === 'Space' ||
        code === 'Enter' ||
        code === 'KeyE' ||
        code === 'KeyG'
      ) {
        e.preventDefault();
        this.tapHatchEgg();
      }
      return;
    }

    if (this.mode !== 'playing') return;
    this.audio.unlock();

    const isMoba = this.desktopControlScheme === 'moba_qwer';
    const isMoveKey =
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      (!isMoba &&
        (code === 'KeyW' ||
          code === 'KeyA' ||
          code === 'KeyS' ||
          code === 'KeyD'));
    if (isMoveKey) {
      this.clearAutoChase();
    }

    if (isMoba) {
      // League of Legends / Wild Rift Desktop Scheme: Q/W/E/R skills, D/F spells, G interact
      if (code === 'KeyQ') {
        this.triggerHeavySkill();
      } else if (code === 'KeyW') {
        this.triggerTailWhip();
      } else if (code === 'KeyE') {
        this.triggerRoar();
      } else if (code === 'KeyR') {
        this.triggerActiveUltimate();
      } else if (code === 'KeyD') {
        this.triggerDash();
      } else if (code === 'KeyF') {
        this.triggerPotion();
      } else if (code === 'KeyG') {
        this.triggerContextualAction();
      } else if (code === 'KeyA') {
        this.triggerAttack();
      } else if (code === 'Space') {
        e.preventDefault();
        const domain = SPECIES_CATALOG[this.species].domain;
        if (domain === 'sky') {
          this.triggerVerticalAscend();
        } else if (domain === 'aquatic' && this.inWater && this.targetSwimDepth > 0.4) {
          this.triggerVerticalAscend();
        } else {
          this.triggerDash();
        }
      } else if (code === 'KeyX' || code === 'KeyZ') {
        e.preventDefault();
        this.triggerVerticalDescend();
      } else if (code === 'KeyC') {
        this.toggleCameraMode();
      } else if (code === 'KeyN') {
        this.triggerNestOrEgg();
      } else if (code === 'KeyL') {
        this.toggleSleep();
      } else if (code === 'KeyU') {
        this.triggerSniffSense();
      }
      return;
    }

    // Classic WASD + 1234 Action Scheme
    if (code === 'KeyF') {
      this.triggerAttack();
    } else if (code === 'Digit1') {
      this.triggerHeavySkill();
    } else if (code === 'Digit2') {
      this.triggerTailWhip();
    } else if (code === 'Digit3') {
      this.triggerRoar();
    } else if (code === 'Digit4' || code === 'KeyR') {
      this.triggerActiveUltimate();
    } else if (code === 'Space') {
      e.preventDefault();
      const domain = SPECIES_CATALOG[this.species].domain;
      if (domain === 'sky') {
        this.triggerVerticalAscend();
      } else if (domain === 'aquatic' && this.inWater && this.targetSwimDepth > 0.4) {
        this.triggerVerticalAscend();
      } else {
        this.triggerDash();
      }
    } else if (code === 'KeyX' || code === 'KeyZ') {
      e.preventDefault();
      this.triggerVerticalDescend();
    } else if (code === 'KeyQ') {
      this.triggerPotion();
    } else if (code === 'KeyV') {
      this.triggerBarrage();
    } else if (code === 'KeyT') {
      this.triggerCataclysmLeap();
    } else if (code === 'KeyG') {
      this.triggerIronhideAegis();
    } else if (code === 'KeyC') {
      this.toggleCameraMode();
    } else if (code === 'KeyE') {
      this.triggerContextualAction();
    } else if (code === 'KeyN') {
      this.triggerNestOrEgg();
    } else if (code === 'KeyL') {
      this.toggleSleep();
    } else if (code === 'KeyU') {
      this.triggerSniffSense();
    }
  };

  public handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  public handlePointerDown = (e: PointerEvent) => {
    const canvas = this.core.renderer.domElement;
    // Strict guard: never trigger ground clicks/attacks when tapping HUD buttons or overlays
    if (e.target !== canvas || this.isInteractiveUiTarget(e.target)) {
      return;
    }

    this.audio.unlock();
    this.activeCanvasPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // 2-Finger Pinch-to-Zoom on Mobile / Touchscreens
    if (this.activeCanvasPointers.size >= 2) {
      this.isPinching = true;
      this.pinchPrevDistance = this.computeActivePinchDistance();
      this.isDragging = false;
      this.isLeftPointerDown = false;
      this.dragMoved = true;
      this.primaryCanvasPointerId = null;
      return;
    }

    this.isPinching = false;
    this.pointerClientX = e.clientX;
    this.pointerClientY = e.clientY;
    this.pointerOnCanvas = true;

    if (this.mode === 'playing') {
      this.resolveCursorRay(e.clientX, e.clientY, true);
    }

    if (e.button === 0) {
      this.primaryCanvasPointerId = e.pointerId;
      this.isLeftPointerDown = true;
      this.leftHoldTimer = 0;
      this.dragMoved = false;
      this.pointerDownX = e.clientX;
      this.pointerDownY = e.clientY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;

      if (this.mode === 'hatching') {
        this.tapHatchEgg();
        return;
      }

      if (this.mode === 'playing') {
        const shiftStand =
          this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        if (this.cameraMode === 'isometric' || shiftStand) {
          // On touch devices in isometric mode, wait slightly or allow pinch; for mouse click immediately
          if (e.pointerType === 'touch') {
            this.isDragging = true;
          } else {
            this.isDragging = false;
            this.handlePrimaryCursorClick(shiftStand);
          }
        } else {
          // Free-orbit mode allows camera drag if moved > 7px
          this.isDragging = true;
        }
      } else {
        this.isDragging = true;
      }
    } else if (e.button === 2 && this.mode === 'playing') {
      if (this.desktopControlScheme === 'moba_qwer') {
        this.isRightPointerDown = true;
        this.handleMobaMoveClick();
      } else {
        this.clearAutoChase();
        this.faceCursorForCombat(true);
        this.triggerHeavySkill();
      }
    }
  };

  public handlePointerMove = (e: PointerEvent) => {
    // Update tracked canvas touch pointer if present
    if (this.activeCanvasPointers.has(e.pointerId)) {
      this.activeCanvasPointers.set(e.pointerId, {
        x: e.clientX,
        y: e.clientY,
      });
    }

    // Handle 2-finger pinch-to-zoom smoothly on mobile
    if (this.activeCanvasPointers.size >= 2) {
      this.isPinching = true;
      this.isDragging = false;
      this.isLeftPointerDown = false;
      this.dragMoved = true;

      const dist = this.computeActivePinchDistance();
      if (this.pinchPrevDistance > 8 && dist > 8) {
        const delta = this.pinchPrevDistance - dist;
        const minD = this.cameraMode === 'isometric' ? 8.5 : 5.2;
        const maxD = this.cameraMode === 'isometric' ? 28.0 : 25.0;
        const zoomScale = this.camDistance * 0.0042;
        this.camDistance = THREE.MathUtils.clamp(
          this.camDistance + delta * zoomScale,
          minD,
          maxD,
        );
        if (this.cameraMode === 'orbit') {
          this.savedOrbitDistance = this.camDistance;
        }
      }
      this.pinchPrevDistance = dist;
      return;
    }

    // Ignore hover/drag events from non-primary pointers (e.g. thumbstick or HUD buttons)
    if (
      this.primaryCanvasPointerId !== null &&
      e.pointerId !== this.primaryCanvasPointerId
    ) {
      return;
    }
    if (
      this.primaryCanvasPointerId === null &&
      e.pointerType === 'touch'
    ) {
      return;
    }

    this.pointerClientX = e.clientX;
    this.pointerClientY = e.clientY;
    const canvas = this.core.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    this.pointerOnCanvas =
      e.clientX >= rect.left &&
      e.clientX <= rect.right &&
      e.clientY >= rect.top &&
      e.clientY <= rect.bottom &&
      !this.isInteractiveUiTarget(e.target);

    if (this.mode === 'playing' && this.pointerOnCanvas) {
      const now = performance.now();
      if (now - this.lastHoverRaycastTime >= 22) {
        this.lastHoverRaycastTime = now;
        this.resolveCursorRay(e.clientX, e.clientY, false);
      }
    }

    if (!this.isDragging || e.pointerId !== this.primaryCanvasPointerId) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (
      !this.dragMoved &&
      Math.hypot(e.clientX - this.pointerDownX, e.clientY - this.pointerDownY) >
        8
    ) {
      this.dragMoved = true;
    }

    if (this.cameraMode === 'orbit') {
      this.camYaw -= dx * 0.0065;
      this.camPitch = THREE.MathUtils.clamp(
        this.camPitch + dy * 0.0055,
        0.12,
        1.08,
      );
      this.savedOrbitPitch = this.camPitch;
    }
  };

  public handlePointerUp = (e: PointerEvent) => {
    const wasTrackedOnCanvas = this.activeCanvasPointers.has(e.pointerId);
    this.activeCanvasPointers.delete(e.pointerId);

    if (this.isPinching) {
      if (this.activeCanvasPointers.size < 2) {
        this.pinchPrevDistance = 0;
      }
      if (this.activeCanvasPointers.size === 0) {
        this.isPinching = false;
      }
      this.isDragging = false;
      this.isLeftPointerDown = false;
      if (e.pointerId === this.primaryCanvasPointerId) {
        this.primaryCanvasPointerId = null;
      }
      return;
    }

    if (e.button === 2) {
      this.isRightPointerDown = false;
    }

    // Only process primary canvas pointer release — never let a HUD button release trigger a ground click!
    if (
      !wasTrackedOnCanvas ||
      e.pointerId !== this.primaryCanvasPointerId ||
      this.isInteractiveUiTarget(e.target)
    ) {
      return;
    }

    this.primaryCanvasPointerId = null;

    if (e.button === 0) {
      const wasClick =
        this.isDragging && !this.dragMoved && this.leftHoldTimer < 0.24;
      this.isDragging = false;
      this.isLeftPointerDown = false;
      if (wasClick && this.mode === 'playing') {
        const shiftStand =
          this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
        this.resolveCursorRay(e.clientX, e.clientY, true);
        this.handlePrimaryCursorClick(shiftStand);
      }
    }
  };

  public handlePointerCancel = (e: PointerEvent) => {
    this.isRightPointerDown = false;
    this.activeCanvasPointers.delete(e.pointerId);
    if (this.activeCanvasPointers.size === 0) {
      this.isPinching = false;
      this.pinchPrevDistance = 0;
    }
    if (e.pointerId === this.primaryCanvasPointerId) {
      this.primaryCanvasPointerId = null;
      this.isDragging = false;
      this.isLeftPointerDown = false;
    }
  };

  public handleWheel = (e: WheelEvent) => {
    if (this.isInteractiveUiTarget(e.target)) return;
    const minD = this.cameraMode === 'isometric' ? 8.5 : 5.2;
    const maxD = this.cameraMode === 'isometric' ? 28.0 : 25.0;
    this.camDistance = THREE.MathUtils.clamp(
      this.camDistance + e.deltaY * 0.012,
      minD,
      maxD,
    );
    if (this.cameraMode === 'orbit') {
      this.savedOrbitDistance = this.camDistance;
    }
  };


  // --- inputCursorController ---
  declare public registerPerfBridge: typeof inputCursorController.registerPerfBridge;
  declare public toggleCameraMode: typeof inputCursorController.toggleCameraMode;
  declare public clearAutoChase: typeof inputCursorController.clearAutoChase;
  declare public resolveCursorRay: typeof inputCursorController.resolveCursorRay;
  declare public faceCursorForCombat: typeof inputCursorController.faceCursorForCombat;
  declare public getEffectiveMeleeReach: typeof inputCursorController.getEffectiveMeleeReach;
  declare public handlePrimaryCursorClick: typeof inputCursorController.handlePrimaryCursorClick;
  declare public triggerVerticalAscend: typeof inputCursorController.triggerVerticalAscend;
  declare public triggerVerticalDescend: typeof inputCursorController.triggerVerticalDescend;
  declare public toggleFlightOrSubmerge: typeof inputCursorController.toggleFlightOrSubmerge;
  declare public setTouchVerticalInput: typeof inputCursorController.setTouchVerticalInput;
  declare public setDesktopControlScheme: typeof inputCursorController.setDesktopControlScheme;
  declare public setActiveUltimate: typeof inputCursorController.setActiveUltimate;
  declare public getEffectiveUltimateId: typeof inputCursorController.getEffectiveUltimateId;
  declare public faceNearestEnemyForAutoAim: typeof inputCursorController.faceNearestEnemyForAutoAim;
  declare public beginOrUpdateSkillAim: typeof inputCursorController.beginOrUpdateSkillAim;
  declare public clearSkillAim: typeof inputCursorController.clearSkillAim;
  declare public handleMobaMoveClick: typeof inputCursorController.handleMobaMoveClick;
  // --- physicsSandboxController ---
  declare public selectSpecies: typeof physicsSandboxController.selectSpecies;
  declare public setSmartMaterialConfig: typeof physicsSandboxController.setSmartMaterialConfig;
  declare public setPrototypeAnim: typeof physicsSandboxController.setPrototypeAnim;
  declare public setForgeTurntableMode: typeof physicsSandboxController.setForgeTurntableMode;
  declare public setPhysicsIkConfig: typeof physicsSandboxController.setPhysicsIkConfig;
  declare public resetPhysicsIkConfig: typeof physicsSandboxController.resetPhysicsIkConfig;
  declare public stepPhysicsFrame: typeof physicsSandboxController.stepPhysicsFrame;
  declare public launchBoulder: typeof physicsSandboxController.launchBoulder;
  declare public dropBoulderCascade: typeof physicsSandboxController.dropBoulderCascade;
  declare public triggerImpulseBlast: typeof physicsSandboxController.triggerImpulseBlast;
  declare public spawnRagdollDummy: typeof physicsSandboxController.spawnRagdollDummy;
  declare public clearSandboxObjects: typeof physicsSandboxController.clearSandboxObjects;
  declare public triggerWuxiaBanner: typeof physicsSandboxController.triggerWuxiaBanner;
  declare public spawnWuxiaKungFuDuel: typeof physicsSandboxController.spawnWuxiaKungFuDuel;
  declare public collectAiBodiesScratch: typeof physicsSandboxController.collectAiBodiesScratch;
  declare public collectFoliageActorsScratch: typeof physicsSandboxController.collectFoliageActorsScratch;
  declare public handlePropImpact: typeof physicsSandboxController.handlePropImpact;
  declare public handleWaterSplash: typeof physicsSandboxController.handleWaterSplash;
  declare public handleBoulderHitDino: typeof physicsSandboxController.handleBoulderHitDino;
  declare public handleWallCrashDino: typeof physicsSandboxController.handleWallCrashDino;
  // --- combatSkillsController ---
  declare public spawnPrimalShrines: typeof combatSkillsController.spawnPrimalShrines;
  declare public activateShrine: typeof combatSkillsController.activateShrine;
  declare public spawnGloryOrb: typeof combatSkillsController.spawnGloryOrb;
  declare public collectMeatAtIndex: typeof combatSkillsController.collectMeatAtIndex;
  declare public applyDamageToPlayer: typeof combatSkillsController.applyDamageToPlayer;
  declare public getSpentSkillPoints: typeof combatSkillsController.getSpentSkillPoints;
  declare public getAvailableSkillPoints: typeof combatSkillsController.getAvailableSkillPoints;
  declare public awardSkillPoint: typeof combatSkillsController.awardSkillPoint;
  declare public upgradeSkillNode: typeof combatSkillsController.upgradeSkillNode;
  declare public resetSkillTree: typeof combatSkillsController.resetSkillTree;
  declare public getMaxPackSize: typeof combatSkillsController.getMaxPackSize;
  declare public getDashMaxCooldown: typeof combatSkillsController.getDashMaxCooldown;
  declare public getFuryCostMult: typeof combatSkillsController.getFuryCostMult;
  declare public gainFury: typeof combatSkillsController.gainFury;
  declare public getAoeMult: typeof combatSkillsController.getAoeMult;
  declare public getBonusStunSec: typeof combatSkillsController.getBonusStunSec;
  declare public getCritChance: typeof combatSkillsController.getCritChance;
  declare public getCritMultiplier: typeof combatSkillsController.getCritMultiplier;
  declare public getDamageMultiplier: typeof combatSkillsController.getDamageMultiplier;
  declare public applyDamageToTarget: typeof combatSkillsController.applyDamageToTarget;
  declare public triggerAttack: typeof combatSkillsController.triggerAttack;
  declare public triggerHeavySkill: typeof combatSkillsController.triggerHeavySkill;
  declare public resolveHeavySkillImpact: typeof combatSkillsController.resolveHeavySkillImpact;
  declare public triggerTailWhip: typeof combatSkillsController.triggerTailWhip;
  declare public triggerRoar: typeof combatSkillsController.triggerRoar;
  declare public triggerDash: typeof combatSkillsController.triggerDash;
  declare public triggerPotion: typeof combatSkillsController.triggerPotion;
  declare public triggerBarrage: typeof combatSkillsController.triggerBarrage;
  declare public resolveBarrageStrike: typeof combatSkillsController.resolveBarrageStrike;
  declare public triggerCataclysmLeap: typeof combatSkillsController.triggerCataclysmLeap;
  declare public resolveCataclysmLeapImpact: typeof combatSkillsController.resolveCataclysmLeapImpact;
  declare public triggerIronhideAegis: typeof combatSkillsController.triggerIronhideAegis;
  declare public triggerAegisCounterBlast: typeof combatSkillsController.triggerAegisCounterBlast;
  declare public triggerInteract: typeof combatSkillsController.triggerInteract;
  declare public triggerNestOrEgg: typeof combatSkillsController.triggerNestOrEgg;
  declare public triggerAttackAutoAim: typeof combatSkillsController.triggerAttackAutoAim;
  declare public triggerActiveUltimate: typeof combatSkillsController.triggerActiveUltimate;
  declare public triggerContextualAction: typeof combatSkillsController.triggerContextualAction;
  declare public commitSkillAimCast: typeof combatSkillsController.commitSkillAimCast;
  // --- ecosystemAiController ---
  declare public onBiomeZoneLoaded: typeof ecosystemAiController.onBiomeZoneLoaded;
  declare public onBiomeZoneEvicted: typeof ecosystemAiController.onBiomeZoneEvicted;
  declare public spawnZoneEcosystem: typeof ecosystemAiController.spawnZoneEcosystem;
  declare public computeDinoCountsByZone: typeof ecosystemAiController.computeDinoCountsByZone;
  declare public rebuildPlayerRig: typeof ecosystemAiController.rebuildPlayerRig;
  declare public syncPlayerStatsForGrowth: typeof ecosystemAiController.syncPlayerStatsForGrowth;
  declare public addGrowth: typeof ecosystemAiController.addGrowth;
  declare public addDna: typeof ecosystemAiController.addDna;
  declare public tryForageNearestBerry: typeof ecosystemAiController.tryForageNearestBerry;
  declare public triggerAiDeath: typeof ecosystemAiController.triggerAiDeath;
  declare public finalizeDeadAiDino: typeof ecosystemAiController.finalizeDeadAiDino;
  declare public spawnAiDino: typeof ecosystemAiController.spawnAiDino;
  declare public getCurrentActiveQuest: typeof ecosystemAiController.getCurrentActiveQuest;
  declare public advanceQuest: typeof ecosystemAiController.advanceQuest;
  declare public emitToast: typeof ecosystemAiController.emitToast;
  declare public updateAiDinosaurs: typeof ecosystemAiController.updateAiDinosaurs;
  declare public updateCursorVisuals: typeof ecosystemAiController.updateCursorVisuals;
  declare public updateShrines: typeof ecosystemAiController.updateShrines;
  declare public updateGloryOrbs: typeof ecosystemAiController.updateGloryOrbs;
  declare public updateEliteHazards: typeof ecosystemAiController.updateEliteHazards;
  // --- simulationLoopController ---
  declare public startLoop: typeof simulationLoopController.startLoop;
  declare public updateAndEmitCombatOverlay: typeof simulationLoopController.updateAndEmitCombatOverlay;
  declare public runFrustumAndLodCullPass: typeof simulationLoopController.runFrustumAndLodCullPass;
  declare public updateSimulation: typeof simulationLoopController.updateSimulation;
  declare public applyPlayerIkPass: typeof simulationLoopController.applyPlayerIkPass;
  declare public animatePrototypePreview: typeof simulationLoopController.animatePrototypePreview;
  declare public updateMenuShowcase: typeof simulationLoopController.updateMenuShowcase;
  declare public updateHatchSequence: typeof simulationLoopController.updateHatchSequence;
  declare public updatePlayerPlaying: typeof simulationLoopController.updatePlayerPlaying;
  // --- cameraTelemetryController ---
  declare public selectOrUnlockSkin: typeof cameraTelemetryController.selectOrUnlockSkin;
  declare public unlockAllMarvelSkins: typeof cameraTelemetryController.unlockAllMarvelSkins;
  declare public startHatchAndPlay: typeof cameraTelemetryController.startHatchAndPlay;
  declare public respawnAtNest: typeof cameraTelemetryController.respawnAtNest;
  declare public returnToMenu: typeof cameraTelemetryController.returnToMenu;
  declare public setTouchInput: typeof cameraTelemetryController.setTouchInput;
  declare public setMuted: typeof cameraTelemetryController.setMuted;
  declare public setQualityTier: typeof cameraTelemetryController.setQualityTier;
  declare public setTextureScale: typeof cameraTelemetryController.setTextureScale;
  declare public setDepthOfFieldConfig: typeof cameraTelemetryController.setDepthOfFieldConfig;
  declare public loadZone: typeof cameraTelemetryController.loadZone;
  declare public evictZone: typeof cameraTelemetryController.evictZone;
  declare public loadAllZones: typeof cameraTelemetryController.loadAllZones;
  declare public clearAssetCache: typeof cameraTelemetryController.clearAssetCache;
  declare public getAssetReport: typeof cameraTelemetryController.getAssetReport;
  declare public getCdpSnapshot: typeof cameraTelemetryController.getCdpSnapshot;
  declare public spawnFloatingText: typeof cameraTelemetryController.spawnFloatingText;
  declare public runBenchmark: typeof cameraTelemetryController.runBenchmark;
  declare public stopBenchmark: typeof cameraTelemetryController.stopBenchmark;
  declare public finishBenchmark: typeof cameraTelemetryController.finishBenchmark;
  declare public updateFollowCamera: typeof cameraTelemetryController.updateFollowCamera;
  declare public updateBenchmarkCamera: typeof cameraTelemetryController.updateBenchmarkCamera;
  declare public buildPerfSnapshot: typeof cameraTelemetryController.buildPerfSnapshot;
  declare public buildMinimapBlips: typeof cameraTelemetryController.buildMinimapBlips;
  declare public pushHudSnapshot: typeof cameraTelemetryController.pushHudSnapshot;
  declare public dispose: typeof cameraTelemetryController.dispose;

  public getIslandMapConfig(): IslandMapConfig {
    return getIslandConfig();
  }

  public regenerateIslandMap(config: Partial<IslandMapConfig>): IslandMapConfig {
    const nextConfig = setIslandConfig(config);
    const layout = getActiveIslandLayout();

    this.core.scene.remove(this.world.group);
    this.world.dispose();

    this.world = buildPrehistoricWorld(
      this.core.getGroundTexture(),
      this.core.getShadowsEnabled(),
      this.core.getQualityTier(),
      nextConfig,
    );
    this.core.scene.add(this.world.group);
    this.isSleeping = false;
    this.sniffTimer = 0;
    this.sniffTargetPos = null;
    this.flowerSpeedTimer = 0;
    this.collectedWildEggs = 0;
    this.physicsWorld.setStaticColliders(this.world.colliders);
    if (this.world.landmarks) {
      this.navmesh = generateIslandNavmesh(
        nextConfig,
        this.world.colliders,
        this.world.landmarks,
        5.0,
      );
    }

    const nestY = getTerrainHeight(layout.nestPos.x, layout.nestPos.z);
    this.introNest.position.set(layout.nestPos.x, nestY, layout.nestPos.z);
    this.introEgg.position.set(layout.nestPos.x, nestY + 0.14, layout.nestPos.z);

    for (let i = 0; i < this.shrines.length; i++) {
      const shrine = this.shrines[i];
      const spot = layout.shrineSpots[i];
      if (!spot) continue;
      let sx = spot[0];
      let sz = spot[1];
      let sy = getTerrainHeight(sx, sz);
      if (sy < WATER_LEVEL + 0.6) {
        sx *= 0.85;
        sz *= 0.85;
        sy = Math.max(WATER_LEVEL + 0.6, getTerrainHeight(sx, sz));
      }
      shrine.x = sx;
      shrine.y = sy;
      shrine.z = sz;
      shrine.rig.group.position.set(sx, sy, sz);
    }

    if (this.mode === 'menu' || this.mode === 'hatching') {
      this.px = layout.nestPos.x;
      this.pz = layout.nestPos.z;
    }
    const groundY = getTerrainHeight(this.px, this.pz);
    this.py = Math.max(groundY, WATER_LEVEL + 0.25);
    this.playerBody.x = this.px;
    this.playerBody.y = this.py;
    this.playerBody.z = this.pz;
    this.playerBody.vy = 0;
    this.playerRig.root.position.set(this.px, this.py, this.pz);

    for (let i = 0; i < this.aiDinos.length; i++) {
      const ai = this.aiDinos[i];
      const aiGround = getTerrainHeight(ai.x, ai.z);
      ai.y = ai.species === 'pteranodon' || ai.species === 'quetzalcoatlus'
        ? Math.max(ai.y, aiGround + 4)
        : Math.max(aiGround, WATER_LEVEL - 0.5);
      ai.body.x = ai.x;
      ai.body.y = ai.y;
      ai.body.z = ai.z;
      ai.body.vy = 0;
      ai.rig.root.position.set(ai.x, ai.y, ai.z);
    }

    this.emitToast(
      `Generated ${nextConfig.preset} map`,
      `Seed #${nextConfig.seed} · Live terrain & landmarks rebuilt`,
      'info',
    );
    this.pushHudSnapshot();
    return nextConfig;
  }

  public async exportIslandMapBundle(
    which: IslandExportTarget = 'all',
  ) {
    const cfg = getIslandConfig();
    const stats = await downloadIslandMapBundle(cfg, which, 112);
    this.emitToast(
      `Exported ${which === 'all' ? '4 map assets' : which}`,
      `Seed #${cfg.seed} (${cfg.preset}) · ${Math.round(stats.islandGlbBytes / 1024)} KB GLB`,
      'info',
    );
    return stats;
  }

  public tapHatchEgg(): void {
    if (this.mode !== 'hatching') return;
    this.audio.unlock();
    this.hatchTaps++;
    this.hatchBounce = 1.0;
    const progress01 = Math.min(1, this.hatchTaps / this.hatchTapsRequired);
    this.audio.playEggTap(progress01);

    const ex = this.introEgg.position.x;
    const ey = this.introEgg.position.y;
    const ez = this.introEgg.position.z;
    this.vfx.spawnBurst({
      x: ex,
      y: ey + 0.45,
      z: ez,
      color: '#FDE68A',
      count: 8,
      speed: 4.2,
    });

    if (this.hatchTaps < this.hatchTapsRequired) {
      const left = this.hatchTapsRequired - this.hatchTaps;
      this.spawnFloatingText(ex, ey + 1.5, ez, `CRACK! (${left} left)`, 'crit');
      this.pushHudSnapshot();
      return;
    }

    this.introEgg.visible = false;
    this.playerRig.root.visible = true;
    this.mode = 'playing';
    this.vfx.spawnBurst({
      x: ex,
      y: ey + 0.7,
      z: ez,
      color: '#F59E0B',
      count: 20,
      speed: 7.2,
    });
    this.triggerRoar();

    const spec = SPECIES_CATALOG[this.species];
    const domainHint =
      spec.domain === 'sky'
        ? '[Space] Takeoff / Ascend · [X] Dive / Land · Q/W/E/R Skills'
        : spec.domain === 'aquatic'
          ? '[X] Submerge Deep · [Space] Surface Breach · Q/W/E/R Skills'
          : this.desktopControlScheme === 'moba_qwer'
            ? 'Right-Click Move · Q/W/E/R Skills · D/F Spells · Tap/Drag on Mobile'
            : 'WASD Move · 1/2/3/4 Skills · Space Dash · Q Heal';
    this.emitToast(`Awakened as ${spec.name}`, domainHint, 'reward');
    this.pushHudSnapshot();
  }

  public cycleTimeOfDay(): void {
    if (this.timeOfDay < 0.22 || this.timeOfDay >= 0.84) {
      this.timeOfDay = 0.25;
    } else if (this.timeOfDay < 0.48) {
      this.timeOfDay = 0.5;
    } else if (this.timeOfDay < 0.72) {
      this.timeOfDay = 0.75;
    } else {
      this.timeOfDay = 0.96;
    }
    this.pushHudSnapshot();
  }

  public toggleRainWeather(): void {
    this.weather = this.weather === 'rain' ? 'clear' : 'rain';
    this.weatherTimer = this.weather === 'rain' ? 55 : 105;
    this.emitToast(
      this.weather === 'rain' ? 'Tropical Rain' : 'Clear Skies',
      this.weather === 'rain'
        ? 'Refreshingly cool prehistoric shower across the island'
        : 'Warm sunlight returns over the valley',
      'info',
    );
    this.pushHudSnapshot();
  }

  public setPeacefulMode(enabled: boolean): void {
    this.peacefulMode = enabled;
    this.progress = {
      ...this.progress,
      peacefulMode: enabled,
    };
    saveProgress(this.progress);
    if (enabled) {
      for (const d of this.aiDinos) {
        if (!d.isPackMate && (d.state === 'chase' || d.state === 'windup')) {
          d.state = 'wander';
          d.stateTimer = 4;
        }
      }
    }
    this.emitToast(
      enabled ? 'Chế độ Bé Chơi: BẬT' : 'Chế độ Chiến Đấu: BẬT',
      enabled
        ? 'Khủng long quanh đảo hiền hòa, không tấn công bé.'
        : 'Khủng long săn mồi hoang dã đã sẵn sàng thử thách!',
      'info',
    );
    this.pushHudSnapshot();
  }

  public toggleSleep(): void {
    if (this.mode !== 'playing') return;
    if (this.inWater || this.isFlying) {
      this.emitToast(
        'Lên bờ để nghỉ ngơi',
        'Hãy đáp xuống đất khô ráo trước khi nằm ngủ nhé.',
        'info',
      );
      return;
    }
    this.isSleeping = !this.isSleeping;
    if (this.isSleeping) {
      this.clearAutoChase();
      this.sleepZzzAccum = 0;
      this.playerBody.vx = 0;
      this.playerBody.vz = 0;
      this.audio.playChime('quest');
      this.spawnFloatingText(this.px, this.py + 2.2, this.pz, 'Zzz...', 'heal');
      this.emitToast(
        'Ngủ nghỉ dưỡng sức',
        'Bé khủng long đang cuộn tròn ngủ ngon để hồi máu & thể lực.',
        'info',
      );
    } else {
      this.spawnFloatingText(this.px, this.py + 2.1, this.pz, 'Dậy rồi!', 'normal');
    }
    this.pushHudSnapshot();
  }

  public triggerSniffSense(): void {
    if (this.mode !== 'playing') return;
    this.audio.unlock();
    if (this.isSleeping) {
      this.isSleeping = false;
    }

    let bestDist = Infinity;
    let bestTarget: { x: number; y: number; z: number; label: string } | null = null;

    const wildEggs = this.world.wildEggs ?? [];
    for (const egg of wildEggs) {
      if (egg.collected) continue;
      const d = Math.hypot(egg.x - this.px, egg.z - this.pz);
      if (d < bestDist) {
        bestDist = d;
        bestTarget = {
          x: egg.x,
          y: egg.y + 0.9,
          z: egg.z,
          label: `Trứng bí mật (${Math.round(d)}m)`,
        };
      }
    }

    if (!bestTarget) {
      for (const fn of this.world.exoticFoodNodes ?? []) {
        if (!fn.available) continue;
        const d = Math.hypot(fn.x - this.px, fn.z - this.pz);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = {
            x: fn.x,
            y: fn.y + 0.8,
            z: fn.z,
            label: `${fn.label} (${Math.round(d)}m)`,
          };
        }
      }
    }

    if (!bestTarget) {
      const trees = this.world.bananaTreeNodes ?? [];
      for (const tree of trees) {
        if (!tree.hasFruit) continue;
        const d = Math.hypot(tree.x - this.px, tree.z - this.pz);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = {
            x: tree.x,
            y: tree.y + 1.8,
            z: tree.z,
            label: `Cây chuối chín (${Math.round(d)}m)`,
          };
        }
      }
    }

    if (!bestTarget) {
      for (const node of this.world.berryNodes) {
        if (!node.available) continue;
        const d = Math.hypot(node.x - this.px, node.z - this.pz);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = {
            x: node.x,
            y: node.y + 0.7,
            z: node.z,
            label: `Bụi quả ngọt (${Math.round(d)}m)`,
          };
        }
      }
    }

    if (!bestTarget) {
      const rocks = this.world.secretRocks ?? [];
      for (const rock of rocks) {
        if (rock.broken || rock.hitsRemaining <= 0) continue;
        const d = Math.hypot(rock.x - this.px, rock.z - this.pz);
        if (d < bestDist) {
          bestDist = d;
          bestTarget = {
            x: rock.x,
            y: rock.y + 1.1,
            z: rock.z,
            label: `Đá kho báu (${Math.round(d)}m)`,
          };
        }
      }
    }

    this.audio.playSniff();
    this.sniffTimer = 7.0;
    this.sniffPulseAccum = 0;
    this.sniffTargetPos = bestTarget;

    if (bestTarget) {
      this.spawnFloatingText(
        this.px,
        this.py + 2.3,
        this.pz,
        `Đánh hơi: ${bestTarget.label}`,
        'dna',
      );
      this.emitToast(
        'Đánh hơi dẫn đường',
        `Đi theo vệt sáng vàng để tới ${bestTarget.label}`,
        'info',
      );
    } else {
      this.emitToast(
        'Đánh hơi hoàn tất',
        'Bạn đã tìm hết trứng bí mật quanh đảo rồi!',
        'reward',
      );
    }
    this.pushHudSnapshot();
  }

  public joinCoopRoom(
    roomCode: string,
    playerName: string,
    mode: CoopTransportMode = 'auto',
  ): Promise<void> {
    return this.coop.joinRoom(roomCode, playerName, mode);
  }

  public leaveCoopRoom(): void {
    this.coop.leaveRoom(false);
  }

  public sendCoopEmote(text: string): void {
    this.coop.broadcastEvent({ kind: 'emote', text });
    this.spawnFloatingText(this.px, this.py + 2.5, this.pz, text, 'dna');
  }

  public teleportToCoopFriend(): void {
    if (this.mode !== 'playing') {
      this.startHatchAndPlay();
    }
    const friend = this.coop.getFirstPeerPosition();
    if (!friend) {
      this.emitToast(
        'Chưa có bạn trong phòng',
        'Hãy đợi bạn bè vào phòng cùng mã rồi thử lại nhé.',
        'info',
      );
      return;
    }
    const tx = THREE.MathUtils.clamp(friend.x + 4.5, -ISLAND_RADIUS + 6, ISLAND_RADIUS - 6);
    const tz = THREE.MathUtils.clamp(friend.z + 4.5, -ISLAND_RADIUS + 6, ISLAND_RADIUS - 6);
    const ty = Math.max(WATER_LEVEL + 0.35, getTerrainHeight(tx, tz));
    this.px = tx;
    this.py = ty;
    this.pz = tz;
    this.playerBody.x = tx;
    this.playerBody.y = ty;
    this.playerBody.z = tz;
    this.playerBody.vx = 0;
    this.playerBody.vy = 0;
    this.playerBody.vz = 0;
    this.playerRig.root.position.set(tx, ty, tz);
    this.vfx.spawnBurst({
      x: tx,
      y: ty + 1.0,
      z: tz,
      color: '#38BDF8',
      secondaryColor: '#FDE047',
      count: 16,
      speed: 5.5,
    });
    this.emitToast('Đã dịch chuyển!', `Bé đang đứng cạnh ${friend.name}.`, 'reward');
    this.pushHudSnapshot();
  }

  private handleRemoteCoopEvent(peerName: string, evt: CoopEventPayload): void {
    if (evt.kind === 'egg_found') {
      const egg = this.world.wildEggs?.[evt.eggIndex];
      if (egg && !egg.collected) {
        egg.collected = true;
        if (egg.mesh) egg.mesh.visible = false;
        this.collectedWildEggs = (this.world.wildEggs ?? []).filter((e) => e.collected).length;
        this.addDna(20);
        this.audio.playWildEggFound();
        this.emitToast(
          `${peerName} đã tìm thấy Trứng Bí Mật!`,
          `Cả hai cùng được thưởng +20 DNA (${this.collectedWildEggs}/${this.world.wildEggs?.length ?? 5}).`,
          'reward',
        );
        this.pushHudSnapshot();
      }
    } else if (evt.kind === 'tree_shake') {
      const tree = this.world.bananaTreeNodes?.[evt.treeIndex];
      if (tree && tree.hasFruit) {
        tree.hasFruit = false;
        tree.regrowTimer = 35;
        tree.shakeTimer = 1.0;
        if (tree.fruitMesh) tree.fruitMesh.visible = false;
        const bx = tree.x + 2.0;
        const bz = tree.z + 1.5;
        const by = Math.max(WATER_LEVEL + 0.15, getTerrainHeight(bx, bz) + 0.15);
        this.world.spawnDroppedBanana?.(bx, by, bz);
        this.audio.playTreeShake();
      }
    } else if (evt.kind === 'rock_break') {
      const rock = this.world.secretRocks?.[evt.rockIndex];
      if (rock && !rock.broken) {
        rock.hitsRemaining = 0;
        rock.broken = true;
        if (rock.mesh) rock.mesh.visible = false;
        if (rock.collider) rock.collider.disabled = true;
        this.addDna(15);
        this.audio.playRockSmash();
        this.emitToast(`${peerName} đã đập vỡ đá kho báu!`, '+15 DNA thưởng chung!', 'reward');
        this.pushHudSnapshot();
      }
    }
  }
}

Object.assign(
  DinoSimEngine.prototype,
  inputCursorController,
  physicsSandboxController,
  combatSkillsController,
  ecosystemAiController,
  simulationLoopController,
  cameraTelemetryController,
);
