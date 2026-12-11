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
  DepthOfFieldConfig,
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
  WorldTimePhase,
} from '../types';
import {
  buildPrehistoricWorld,
  FoliageContactActor,
  getActiveIslandLayout,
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
  disposeAllProceduralMaterialPools,
  disposeSculptedPartCache,
  getCompiledSpeciesList,
  getSculptedGeometryMetrics,
  getSculptKey,
  setRigLod,
  setSharedContactShadowTexture,
  smartConfigToSculptOptions,
} from '../dinoModel';
import { assetCacheTelemetry, idbTextureCache } from '../cache';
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
import type { DinoSimEngine } from './DinoSimEngine';

export function selectOrUnlockSkin(this: DinoSimEngine, skinId: string): boolean {
    const skin = getSkinById(skinId);
    const unlocked = this.progress.unlockedSkins.includes(skin.id);
    if (!unlocked) {
      if (this.dna < skin.costDna) {
        this.emitToast(
          'Insufficient DNA',
          `Requires ${skin.costDna} DNA to unlock ${skin.name}.`,
          'warning',
        );
        return false;
      }
      this.dna -= skin.costDna;
      this.progress.dna = this.dna;
      this.progress.unlockedSkins = [...this.progress.unlockedSkins, skin.id];
      this.audio.playChime('quest');
      this.emitToast(
        'Scale Pattern Unlocked',
        `${skin.name} added to your Wardrobe.`,
        'reward',
      );
    }

    const aniso = this.core.getActiveAnisotropy();
    const shadows = this.core.getShadowsEnabled();

    this.skinId = skin.id;
    this.progress.selectedSkin = skin.id;
    saveProgress(this.progress);
    applySkinToRig(
      this.playerRig,
      skin,
      aniso,
      this.smartMaterial,
      this.inWater,
    );

    const eggPos = this.introEgg.position.clone();
    const eggVis = this.introEgg.visible;
    this.core.scene.remove(this.introEgg);
    this.introEgg = createEggMesh(skin.accent, shadows, aniso);
    this.introEgg.position.copy(eggPos);
    this.introEgg.visible = eggVis;
    this.core.scene.add(this.introEgg);

    const packSmartCfg: SmartMaterialConfig = {
      ...this.smartMaterial,
      inspectMode: 'final',
      showSkeleton: false,
    };
    this.aiDinos.forEach((d) => {
      if (d.isPackMate) {
        applySkinToRig(d.rig, skin, aniso, packSmartCfg, d.inWater);
      }
    });
    this.pushHudSnapshot();
    return true;
  }

export function unlockAllMarvelSkins(this: DinoSimEngine): void {
    const marvelSkins = SKIN_CATALOG.filter((s) => s.packId === 'marvel_heroes');
    const unlockedSet = new Set(this.progress.unlockedSkins);
    let newlyUnlocked = 0;
    for (let i = 0; i < marvelSkins.length; i++) {
      const id = marvelSkins[i].id;
      if (!unlockedSet.has(id)) {
        unlockedSet.add(id);
        newlyUnlocked++;
      }
    }
    this.progress.unlockedSkins = Array.from(unlockedSet);
    saveProgress(this.progress);

    const activeSkin = getSkinById(this.skinId);
    const nextHeroSkin =
      activeSkin.packId === 'marvel_heroes'
        ? activeSkin
        : (marvelSkins[0] ?? activeSkin);

    this.selectOrUnlockSkin(nextHeroSkin.id);
    this.audio.playChime('quest');
    this.emitToast(
      'Marvel Multiverse Pack Unlocked!',
      newlyUnlocked > 0
        ? `All ${marvelSkins.length} Marvel Superhero suits & 3D gadgets unlocked in your Wardrobe.`
        : `All ${marvelSkins.length} Marvel Superhero suits are ready to equip.`,
      'reward',
    );
  }

export function startHatchAndPlay(this: DinoSimEngine): void {
    this.audio.unlock();
    const layout = getActiveIslandLayout();
    this.mode = 'hatching';
    this.hatchTimer = 0;
    this.hatchTaps = 0;
    this.hatchBounce = 0;
    this.mudBathTimer = 0;
    this.sharpenBuffTimer = 0;
    this.isSleeping = false;
    this.sniffTimer = 0;
    this.sniffTargetPos = null;
    this.flowerSpeedTimer = 0;
    this.collectedWildEggs = (this.world.wildEggs ?? []).filter((e) => e.collected).length;
    this.growth = 0;
    this.growthMilestonesAwarded = 0;
    this.lastStageId = 'hatchling';
    this.hunger = 92;
    this.thirst = 92;
    this.stamina = 100;
    this.fury = 35;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.killStreak = 0;
    this.killStreakTimer = 0;
    this.frenzyTimer = 0;
    this.aegisTimer = 0;
    this.vigorTimer = 0;
    this.barrageHitsRemaining = 0;
    this.leapImpactPending = false;
    this.clearSkillAim();
    this.clearAutoChase();
    this.isFlying = false;
    this.targetFlightAltitude = 7.5;
    this.targetSwimDepth = 0;
    this.px = layout.nestPos.x;
    this.pz = layout.nestPos.z;
    this.py = getTerrainHeight(this.px, this.pz);
    this.playerBody.x = this.px;
    this.playerBody.y = this.py;
    this.playerBody.z = this.pz;
    this.playerBody.vx = 0;
    this.playerBody.vy = 0;
    this.playerBody.vz = 0;
    this.playerBody.isFlying = false;
    this.playerBody.isAquaticDiving = false;
    this.playerBody.targetVerticalY = undefined;
    resetDinoIkState(this.playerIk);
    this.pHeading = -Math.PI * 0.72;
    this.camYaw = this.pHeading;
    this.camDistance = 11.2;
    this.syncPlayerStatsForGrowth(true);

    this.playerRig.root.visible = false;
    this.introEgg.visible = true;
    this.introEgg.scale.setScalar(1);
    this.introEgg.rotation.set(0, 0, 0);
    this.audio.playChime('hatch');
    this.pushHudSnapshot();
  }

export function respawnAtNest(this: DinoSimEngine): void {
    this.audio.unlock();
    const targetPos = this.playerNestPos ?? {
      x: NEST_SPAWN_POS.x,
      y: getTerrainHeight(NEST_SPAWN_POS.x, NEST_SPAWN_POS.z),
      z: NEST_SPAWN_POS.z,
    };
    this.px = targetPos.x;
    this.pz = targetPos.z;
    this.py = targetPos.y;
    this.playerBody.x = this.px;
    this.playerBody.y = this.py;
    this.playerBody.z = this.pz;
    this.playerBody.vx = 0;
    this.playerBody.vy = 0;
    this.playerBody.vz = 0;
    resetDinoIkState(this.playerIk);
    this.growth = Math.max(0, this.growth - 8);
    this.hunger = 80;
    this.thirst = 80;
    this.stamina = 100;
    this.fury = 40;
    this.hurtFlash = 0;
    this.syncPlayerStatsForGrowth(true);
    this.mode = 'playing';
    this.playerRig.root.visible = true;
    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py,
      z: this.pz,
      color: '#F59E0B',
      startScale: 0.8,
      endScale: 6.5,
      duration: 0.55,
    });
    this.emitToast(
      'Risen at Sanctuary Nest',
      'Your wounds have mended. Hunt again.',
      'info',
    );
    this.pushHudSnapshot();
  }

export function returnToMenu(this: DinoSimEngine): void {
    const layout = getActiveIslandLayout();
    this.mode = 'menu';
    this.clearSkillAim();
    this.clearAutoChase();
    this.playerRig.root.visible = true;
    this.introEgg.visible = false;
    this.px = layout.nestPos.x;
    this.pz = layout.nestPos.z;
    this.py = getTerrainHeight(this.px, this.pz);
    this.hurtFlash = 0;
    this.syncPlayerStatsForGrowth(false);
    this.pushHudSnapshot();
  }

export function setTouchInput(this: DinoSimEngine, moveX: number, moveY: number, sprint: boolean): void {
    this.touchMoveX = moveX;
    this.touchMoveY = moveY;
    this.touchSprint = sprint;
  }

export function setMuted(this: DinoSimEngine, muted: boolean): void {
    this.audio.setMuted(muted);
    this.progress.muted = muted;
    saveProgress(this.progress);
  }

export function setQualityTier(this: DinoSimEngine, tier: QualityTier): void {
    this.core.applyQualityTier(tier, true);
    const shadows = this.core.getShadowsEnabled();
    this.world.setShadowsEnabled(shadows);
    setRigLod(this.playerRig, 'high', shadows, this.inWater);

    this.progress.qualityTier = tier;
    saveProgress(this.progress);
    this.emitToast(
      'Graphics Updated',
      `Preset set to ${tier === 'ultra' ? 'Ultra' : tier === 'balanced' ? 'Balanced 60 FPS' : 'Lite'}.`,
      'info',
    );
    this.pushHudSnapshot();
  }

export function setTextureScale(this: DinoSimEngine, scale: TextureScale): void {
    this.core.setTextureScale(scale);
    this.emitToast(
      'Texture Resolution Scaled',
      `Dynamic textures set to ${scale}x resolution.`,
      'info',
    );
    this.pushHudSnapshot();
  }

export function setDepthOfFieldConfig(
    this: DinoSimEngine,
    patch: Partial<DepthOfFieldConfig>,
  ): void {
    const updated = this.core.setDepthOfFieldConfig(patch);
    this.progress.dof = updated;
    saveProgress(this.progress);
    this.pushHudSnapshot();
  }

function computeCombinedGeometryMetrics() {
  const spriteMetrics = getGeometryCompressionMetrics();
  const sculptMetrics = getSculptedGeometryMetrics();
  const uncompressedBytes =
    spriteMetrics.uncompressedBytes + sculptMetrics.uncompressedBytes;
  const compressedBytes =
    spriteMetrics.compressedBytes + sculptMetrics.compressedBytes;
  const savingsPercent =
    uncompressedBytes > 0
      ? Number(
          (((uncompressedBytes - compressedBytes) / uncompressedBytes) * 100).toFixed(1),
        )
      : 0;
  return {
    compiledParts: spriteMetrics.compiledParts + sculptMetrics.compiledParts,
    totalVertices: spriteMetrics.totalVertices + sculptMetrics.totalVertices,
    totalTriangles: spriteMetrics.totalTriangles + sculptMetrics.totalTriangles,
    uncompressedBytes,
    compressedBytes,
    savingsPercent,
    encoding:
      sculptMetrics.compiledParts > 0
        ? sculptMetrics.encoding
        : spriteMetrics.encoding,
  };
}

export async function loadZone(this: DinoSimEngine, zoneId: BiomeZoneId): Promise<void> {
    const res = await this.world.loadZone(zoneId, true);
    if (res.loadedNow) {
      this.onBiomeZoneLoaded(res);
    }
    this.pushHudSnapshot();
  }

export function evictZone(this: DinoSimEngine, zoneId: BiomeZoneId): boolean {
    const res = this.world.evictZone(zoneId, true);
    if (res.evictedNow) {
      this.onBiomeZoneEvicted(res);
      const statuses = this.world.getZoneStatuses(
        this.px,
        this.pz,
        this.computeDinoCountsByZone(),
      );
      const info = statuses.find((z) => z.id === zoneId);
      this.emitToast(
        `Biome Unloaded: ${info?.label ?? zoneId}`,
        `Reclaimed ${res.reclaimedProps} instanced props & freed GPU memory`,
        'info',
      );
      this.pushHudSnapshot();
    }
    return res.evictedNow;
  }

export async function loadAllZones(this: DinoSimEngine): Promise<void> {
    const order: BiomeZoneId[] = [
      'lagoon_basin',
      'basalt_ridge',
      'mossy_bluffs',
      'golden_coast',
    ];
    for (const id of order) {
      const res = await this.world.loadZone(id, true);
      if (res.loadedNow) {
        this.onBiomeZoneLoaded(res, false);
      }
    }
    this.emitToast(
      'All Biomes Streamed',
      'All 5 island zones & elite herds are now active.',
      'info',
    );
    this.pushHudSnapshot();
  }

export async function clearAssetCache(this: DinoSimEngine): Promise<void> {
    await idbTextureCache.clearAll();
    assetCacheTelemetry.resetCounters();
    this.emitToast(
      'Asset Cache Cleared',
      'IndexedDB texture cache purged; textures will re-bake off-thread as needed.',
      'info',
    );
    this.pushHudSnapshot();
  }

export function getAssetReport(this: DinoSimEngine): AssetOptimizationReport {
    return {
      bootTimeMs: this.bootTimeMs,
      compiledSpecies: getCompiledSpeciesList(),
      geometry: computeCombinedGeometryMetrics(),
      textures: this.core.getTextureOptimizationMetrics(),
      cache: assetCacheTelemetry.getSnapshot(),
      zones: this.world.getZoneStatuses(
        this.px,
        this.pz,
        this.computeDinoCountsByZone(),
      ),
    };
  }

export function getCdpSnapshot(this: DinoSimEngine): CdpMetricsSnapshot {
    const perf = this.buildPerfSnapshot();
    const loadedZones = perf.zones.filter((z) => z.state === 'loaded').length;
    return {
      Timestamp: Number((performance.now() / 1000).toFixed(3)),
      WebGLVersion: perf.webglVersion,
      FramesPerSecond: perf.fps,
      FrameTimeMs: perf.frameTimeMs,
      P95FrameTimeMs: perf.p95FrameTimeMs,
      GpuTimeMs: perf.gpuTimeMs,
      SimTimeMs: perf.simTimeMs,
      CullTimeMs: perf.cullTimeMs,
      RenderTimeMs: perf.renderTimeMs,
      LongTaskCount: perf.longTaskCount,
      BootTimeMs: perf.bootTimeMs,
      JSHeapUsedSizeMB: perf.jsHeapUsedMb,
      WebGLDrawCalls: perf.drawCalls,
      WebGLTriangles: perf.triangles,
      WebGLGeometries: perf.geometries,
      WebGLTextures: perf.textures,
      CulledEntities: perf.culledEntities,
      TotalAiEntities: perf.totalAiEntities,
      LoadedZones: loadedZones,
      TotalZones: perf.zones.length,
      GeometrySavingsPercent: perf.geometryStats.savingsPercent,
      TextureSavingsPercent: perf.textureStats.savingsPercent,
      CacheHitRatePercent: perf.cacheStats.hitRatePercent,
      IdbCacheMB: Number((perf.cacheStats.idbBytes / (1024 * 1024)).toFixed(2)),
      QualityTier: perf.qualityTier,
      TextureScale: perf.textureScale,
    };
  }

  // ============================================================================
  // DIABLO III ARPG COMBAT ENGINE — SKILLS, COMBOS, CRITS, KNOCKBACK & VFX
  // ============================================================================

export function spawnFloatingText(
    this: DinoSimEngine,
    wx: number,
    wy: number,
    wz: number,
    text: string,
    kind: FloatingTextKind,
    subtext?: string,
  ): void {
    const spread = kind === 'crit' || kind === 'heavy' ? 1.8 : 1.2;
    this.floatingTexts.push({
      id: this.nextTextId++,
      text,
      subtext,
      kind,
      wx: wx + (Math.random() - 0.5) * 0.9,
      wy,
      wz: wz + (Math.random() - 0.5) * 0.9,
      vx: (Math.random() - 0.5) * spread,
      vy: kind === 'crit' ? 4.2 : kind === 'heavy' ? 3.8 : 2.9,
      age: 0,
      duration: kind === 'crit' || kind === 'heavy' ? 1.05 : 0.82,
    });
    if (this.floatingTexts.length > 26) {
      this.floatingTexts.shift();
    }
  }

  // ============================================================================
  // SKILL TREE ENGINE — RANKS, POINTS, RESPEC & BONUS CALCULATORS
  // ============================================================================

export function runBenchmark(this: DinoSimEngine, durationSec = 8): Promise<BenchmarkSummary> {
    if (this.benchmarkRunning) {
      this.stopBenchmark();
    }
    this.benchmarkRunning = true;
    this.benchmarkDuration = Math.max(2, Math.min(20, durationSec));
    this.benchmarkElapsed = 0;
    this.benchmarkFrames = [];
    this.benchmarkMaxDrawCalls = 0;

    this.core.mark('dino-bench-start');

    this.emitToast(
      'CDP Benchmark Started',
      `Running ${this.benchmarkDuration}s deterministic island flyover...`,
      'info',
    );
    this.pushHudSnapshot();

    return new Promise((resolve) => {
      this.benchmarkResolve = resolve;
    });
  }

export function stopBenchmark(this: DinoSimEngine): void {
    if (!this.benchmarkRunning) return;
    this.finishBenchmark();
  }

export function finishBenchmark(this: DinoSimEngine): void {
    this.benchmarkRunning = false;
    this.core.mark('dino-bench-end');
    this.core.measure('dino-benchmark', 'dino-bench-start', 'dino-bench-end');

    const sorted = [...this.benchmarkFrames].sort((a, b) => a - b);
    const avgFrameMs =
      sorted.length > 0
        ? sorted.reduce((acc, v) => acc + v, 0) / sorted.length
        : 16.6;
    const p95Idx = Math.min(
      sorted.length - 1,
      Math.floor(sorted.length * 0.95),
    );
    const p95FrameMs = sorted[p95Idx] ?? avgFrameMs;
    const avgFps = avgFrameMs > 0 ? 1000 / avgFrameMs : 60;

    const summary: BenchmarkSummary = {
      durationSec: Number(this.benchmarkElapsed.toFixed(1)),
      frames: sorted.length,
      avgFps: Number(avgFps.toFixed(1)),
      avgFrameMs: Number(avgFrameMs.toFixed(2)),
      p95FrameMs: Number(p95FrameMs.toFixed(2)),
      maxDrawCalls: this.benchmarkMaxDrawCalls,
      qualityTier: this.core.getQualityTier(),
      timestamp: new Date().toISOString(),
    };
    this.lastBenchmarkSummary = summary;
    if (this.benchmarkResolve) {
      this.benchmarkResolve(summary);
      this.benchmarkResolve = null;
    }
    this.emitToast(
      'Benchmark Complete',
      `${summary.avgFps} FPS avg · P95 ${summary.p95FrameMs}ms · ${summary.maxDrawCalls} draw calls`,
      'reward',
    );
    this.pushHudSnapshot();
  }

  // --- Internal World & Ecosystem Helpers ---

export function updateFollowCamera(this: DinoSimEngine, dt: number): void {
    const stage = getLifeStageForGrowth(this.growth);

    // When Character Forge is open in gameplay, frame the dinosaur in a clean studio turntable offset right of the drawer
    if (this.forgeTurntableActive && this.mode === 'playing') {
      const orbitYaw = this.camYaw + dt * 0.28;
      this.camYaw = orbitYaw;
      const dist = 8.2 * (0.78 + stage.scaleFactor * 0.34);
      const goalX = this.px + Math.sin(orbitYaw) * dist;
      const goalZ = this.pz + Math.cos(orbitYaw) * dist;
      const terrainAtCam = getTerrainHeight(goalX, goalZ);
      const goalY = Math.max(
        this.py + 2.85 * (0.85 + stage.scaleFactor * 0.25),
        terrainAtCam + 1.4,
        WATER_LEVEL + 1.2,
      );
      _camGoal.set(goalX, goalY, goalZ);
      this.core.camera.position.lerp(_camGoal, 1 - Math.exp(-7 * dt));

      // Offset look target slightly camera-left so the dinosaur sits cleanly to the right of the left-docked Forge panel
      const rightX = Math.cos(orbitYaw);
      const rightZ = -Math.sin(orbitYaw);
      const shift = 1.65 * (0.78 + stage.scaleFactor * 0.25);
      _camLook.set(
        this.px - rightX * shift,
        this.py + 1.55 * stage.scaleFactor,
        this.pz - rightZ * shift,
      );
      this.core.camera.lookAt(_camLook);
      return;
    }

    // Smooth exponential damping when toggling between Free-Orbit & Isometric ARPG camera
    const targetPitch =
      this.cameraMode === 'isometric' ? 0.88 : this.savedOrbitPitch;
    this.camPitch = THREE.MathUtils.damp(this.camPitch, targetPitch, 7.5, dt);
    if (this.cameraMode === 'isometric') {
      const isoYaw = -Math.PI * 0.75;
      let yDiff = isoYaw - this.camYaw;
      while (yDiff > Math.PI) yDiff -= Math.PI * 2;
      while (yDiff < -Math.PI) yDiff += Math.PI * 2;
      this.camYaw += yDiff * (1 - Math.exp(-6.5 * dt));
    }

    const dist = this.camDistance * (0.76 + stage.scaleFactor * 0.34);
    const horizDist = Math.cos(this.camPitch) * dist;
    const vertOffset = Math.sin(this.camPitch) * dist + 1.45 * stage.scaleFactor;

    const goalX = this.px + Math.sin(this.camYaw) * horizDist;
    const goalZ = this.pz + Math.cos(this.camYaw) * horizDist;
    const terrainAtCam = getTerrainHeight(goalX, goalZ);
    const goalY = Math.max(
      this.py + vertOffset,
      terrainAtCam + 1.4,
      WATER_LEVEL + 1.2,
    );

    _camGoal.set(goalX, goalY, goalZ);
    if (this.camShake > 0.01) {
      _camGoal.x += (Math.random() - 0.5) * this.camShake;
      _camGoal.y += (Math.random() - 0.5) * this.camShake;
    }
    this.core.camera.position.lerp(_camGoal, 1 - Math.exp(-9 * dt));

    _camLook.set(this.px, this.py + 1.45 * stage.scaleFactor, this.pz);
    this.core.camera.lookAt(_camLook);
  }

export function updateBenchmarkCamera(this: DinoSimEngine): void {
    const t = this.benchmarkElapsed / Math.max(1, this.benchmarkDuration);
    const angle = t * Math.PI * 2;
    const r = 46;
    const cx = Math.cos(angle) * r;
    const cz = Math.sin(angle) * r;
    const cy = Math.max(getTerrainHeight(cx, cz) + 14, 18);
    this.core.camera.position.set(cx, cy, cz);
    this.core.camera.lookAt(0, 3, 0);
  }

export function buildPerfSnapshot(this: DinoSimEngine): PerfMetricsSnapshot {
    let sum = 0;
    const copy: number[] = [];
    for (let i = 0; i < this.frameSampleCount; i++) {
      const v = this.frameTimes[i];
      sum += v;
      copy.push(v);
    }
    copy.sort((a, b) => a - b);
    const avgMs =
      this.frameSampleCount > 0 ? sum / this.frameSampleCount : 16.6;
    const p95Ms =
      copy[Math.min(copy.length - 1, Math.floor(copy.length * 0.95))] ?? avgMs;

    const info = this.core.renderer.info;

    return {
      fps: Math.round(avgMs > 0 ? 1000 / avgMs : 60),
      frameTimeMs: Number(avgMs.toFixed(1)),
      p95FrameTimeMs: Number(p95Ms.toFixed(1)),
      simTimeMs: Number(this.lastSimMs.toFixed(2)),
      cullTimeMs: Number(this.lastCullMs.toFixed(2)),
      renderTimeMs: Number(this.lastRenderMs.toFixed(2)),
      gpuTimeMs: this.core.getGpuTimeMs(),
      longTaskCount: this.core.getLongTaskCount(),
      bootTimeMs: this.bootTimeMs,
      jsHeapUsedMb: this.core.getJsHeapUsedMb(),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
      textures: info.memory.textures,
      culledEntities: this.culledEntities,
      totalAiEntities: this.aiDinos.length,
      pixelRatio: Number(this.core.renderer.getPixelRatio().toFixed(2)),
      webglVersion: this.core.capabilities.webglVersion,
      qualityTier: this.core.getQualityTier(),
      textureScale: this.core.getTextureScale(),
      isSoftwareGl: this.core.capabilities.isSoftwareGl,
      gpuRenderer: this.core.capabilities.gpuRenderer,
      benchmarkRunning: this.benchmarkRunning,
      benchmarkProgress: this.benchmarkRunning
        ? Math.min(
            100,
            Math.round((this.benchmarkElapsed / this.benchmarkDuration) * 100),
          )
        : 0,
      lastBenchmarkSummary: this.lastBenchmarkSummary,
      geometryStats: computeCombinedGeometryMetrics(),
      textureStats: this.core.getTextureOptimizationMetrics(),
      cacheStats: assetCacheTelemetry.getSnapshot(),
      zones: this.world.getZoneStatuses(
        this.px,
        this.pz,
        this.computeDinoCountsByZone(),
      ),
    };
  }

export function buildMinimapBlips(this: DinoSimEngine): MinimapBlip[] {
    const blips: MinimapBlip[] = [];
    const maxR = 110;

    // Lagoon water landmark
    const ldx = LAGOON_CENTER.x - this.px;
    const ldz = LAGOON_CENTER.z - this.pz;
    if (Math.hypot(ldx, ldz) < maxR) {
      blips.push({ dx: ldx, dz: ldz, kind: 'lagoon' });
    }

    // Player Nest
    if (this.playerNestPos) {
      const ndx = this.playerNestPos.x - this.px;
      const ndz = this.playerNestPos.z - this.pz;
      if (Math.hypot(ndx, ndz) < maxR) {
        blips.push({ dx: ndx, dz: ndz, kind: 'nest' });
      }
    }

    // Primal Shrines
    for (let i = 0; i < this.shrines.length; i++) {
      const s = this.shrines[i];
      if (s.cooldown > 0) continue;
      const dx = s.x - this.px;
      const dz = s.z - this.pz;
      if (Math.hypot(dx, dz) < maxR) {
        blips.push({ dx, dz, kind: 'shrine' });
      }
    }

    // Nephalem Glory Gold Orbs
    for (let i = 0; i < this.gloryOrbs.length; i++) {
      const orb = this.gloryOrbs[i];
      const dx = orb.x - this.px;
      const dz = orb.z - this.pz;
      if (Math.hypot(dx, dz) < maxR) {
        blips.push({ dx, dz, kind: 'orb' });
      }
    }

    // Loot drops
    for (let i = 0; i < this.meatPickups.length; i++) {
      const m = this.meatPickups[i];
      const dx = m.x - this.px;
      const dz = m.z - this.pz;
      if (Math.hypot(dx, dz) < maxR) {
        blips.push({ dx, dz, kind: 'loot' });
      }
    }

    // Co-op Friends
    const friendBlips = this.coop.getMinimapBlips(this.px, this.pz, maxR);
    for (let i = 0; i < friendBlips.length; i++) {
      blips.push(friendBlips[i]);
    }

    // Dinosaurs
    for (let i = 0; i < this.aiDinos.length; i++) {
      const d = this.aiDinos[i];
      if (d.state === 'dying') continue;
      const dx = d.x - this.px;
      const dz = d.z - this.pz;
      if (Math.hypot(dx, dz) < maxR) {
        blips.push({
          dx,
          dz,
          kind: d.isPackMate ? 'pack' : d.isElite ? 'elite' : 'enemy',
        });
      }
    }

    return blips;
  }

export function pushHudSnapshot(this: DinoSimEngine): void {
    const spec = SPECIES_CATALOG[this.species];
    const activeQuestDef = this.getCurrentActiveQuest();
    const canDrink = isNearFreshWater(this.px, this.pz);
    const canEat = this.meatPickups.some(
      (m) => Math.hypot(m.x - this.px, m.z - this.pz) < 5.2,
    );
    const canForage = this.world.berryNodes.some(
      (b) => b.available && Math.hypot(b.x - this.px, b.z - this.pz) < 4.2,
    );
    const nearbyShrine =
      this.shrines.find(
        (s) => s.cooldown <= 0 && Math.hypot(s.x - this.px, s.z - this.pz) < 6.0,
      ) ?? null;
    const nearbyExoticFood =
      this.world.exoticFoodNodes?.find(
        (fn) => fn.available && Math.hypot(fn.x - this.px, fn.z - this.pz) < 4.6,
      ) ?? null;
    const canMudBath =
      this.world.landmarks?.mudpools.some(
        (mp) => Math.hypot(mp.x - this.px, mp.z - this.pz) < mp.radius + 2.4,
      ) ?? false;
    const canSharpenClaws =
      this.world.landmarks?.sharpenRocks.some(
        (sr) => Math.hypot(sr.x - this.px, sr.z - this.pz) < 5.0,
      ) ?? false;
    const canShakeTree =
      this.world.bananaTreeNodes?.some(
        (tree) => tree.hasFruit && Math.hypot(tree.x - this.px, tree.z - this.pz) < 4.4,
      ) ?? false;
    const canCollectWildEgg =
      this.world.wildEggs?.some(
        (egg) => !egg.collected && Math.hypot(egg.x - this.px, egg.z - this.pz) < 4.2,
      ) ?? false;
    const timePhase: WorldTimePhase =
      this.timeOfDay >= 0.2 && this.timeOfDay < 0.32
        ? 'dawn'
        : this.timeOfDay >= 0.32 && this.timeOfDay < 0.68
          ? 'day'
          : this.timeOfDay >= 0.68 && this.timeOfDay < 0.82
            ? 'dusk'
            : 'night';
    const packCount = this.aiDinos.filter(
      (d) => d.isPackMate && d.state !== 'dying',
    ).length;
    const nearNest =
      this.playerNestPos !== null &&
      Math.hypot(this.px - this.playerNestPos.x, this.pz - this.playerNestPos.z) <
        8;

    // Diablo Top Enemy Plate: prioritize hovered enemy immediately, else active chase/combat target
    const displayTarget =
      this.hoveredEnemy &&
      this.hoveredEnemy.health > 0 &&
      this.hoveredEnemy.state !== 'dying'
        ? this.hoveredEnemy
        : this.chaseTarget &&
            this.chaseTarget.health > 0 &&
            this.chaseTarget.state !== 'dying'
          ? this.chaseTarget
          : this.lastHitTarget &&
              this.lastHitTarget.health > 0 &&
              this.lastHitTarget.state !== 'dying'
            ? this.lastHitTarget
            : null;

    let targetInfo: TargetInfo | null = null;
    if (displayTarget) {
      const t = displayTarget;
      targetInfo = {
        id: t.id,
        name: SPECIES_CATALOG[t.species].name,
        species: t.species,
        health: Math.max(0, Math.round(t.health)),
        maxHealth: t.maxHealth,
        isPackMate: t.isPackMate,
        isHostile:
          t.isElite || SPECIES_CATALOG[t.species].diet === 'carnivore',
        isElite: t.isElite,
        eliteTitle: t.eliteTitle,
        affixes: t.affixes,
        isStunned: t.stunTimer > 0,
        isBleeding: t.bleedTimer > 0,
        isFeared: t.state === 'flee',
        level: t.level,
      };
    }

    const buffs: ActiveBuff[] = [];
    if (this.activeShrineType && this.activeShrineTimer > 0) {
      buffs.push({
        id: 'shrine',
        label: SHRINE_LABELS[this.activeShrineType],
        remaining: Number(this.activeShrineTimer.toFixed(1)),
        duration: SHRINE_DURATION,
        tone:
          this.activeShrineType === 'conduit'
            ? 'conduit'
            : this.activeShrineType === 'frenzy'
              ? 'fury'
              : 'shield',
      });
    }
    if (this.nephalemGloryStacks > 0 && this.nephalemGloryTimer > 0) {
      buffs.push({
        id: 'glory',
        label: `Nephalem Glory ×${this.nephalemGloryStacks}`,
        remaining: Number(this.nephalemGloryTimer.toFixed(1)),
        duration: GLORY_DURATION,
        tone: 'glory',
      });
    }
    if (this.frenzyTimer > 0) {
      buffs.push({
        id: 'frenzy',
        label:
          this.skillRanks.cataclysm_wrath > 0
            ? 'Primal Wrath'
            : 'War Cry Frenzy',
        remaining: Number(this.frenzyTimer.toFixed(1)),
        duration: this.skillRanks.cataclysm_wrath > 0 ? 9.0 : 6.0,
        tone: 'fury',
      });
    }
    if (this.aegisTimer > 0) {
      buffs.push({
        id: 'aegis',
        label: 'Ironhide Aegis',
        remaining: Number(this.aegisTimer.toFixed(1)),
        duration: 3.2,
        tone: 'shield',
      });
    }
    if (this.vigorTimer > 0) {
      buffs.push({
        id: 'vigor',
        label: 'Sovereign Vigor',
        remaining: Number(this.vigorTimer.toFixed(1)),
        duration: 3.0,
        tone: 'heal',
      });
    }
    if (this.chilledTimer > 0) {
      buffs.push({
        id: 'chill',
        label: 'Chilled (-35% Spd)',
        remaining: Number(this.chilledTimer.toFixed(1)),
        duration: 2.8,
        tone: 'chill',
      });
    }
    if (this.dashInvulnTimer > 0) {
      buffs.push({
        id: 'evade',
        label: 'Evade',
        remaining: Number(this.dashInvulnTimer.toFixed(1)),
        duration: 0.38,
        tone: 'speed',
      });
    }
    if (this.mudBathTimer > 0) {
      buffs.push({
        id: 'mud_camo',
        label: 'Mud Camouflage',
        remaining: Number(this.mudBathTimer.toFixed(1)),
        duration: 25,
        tone: 'shield',
      });
    }
    if (this.sharpenBuffTimer > 0) {
      buffs.push({
        id: 'razor_claws',
        label: 'Razor Claws (+25%)',
        remaining: Number(this.sharpenBuffTimer.toFixed(1)),
        duration: 30,
        tone: 'fury',
      });
    }
    if (this.flowerSpeedTimer > 0) {
      buffs.push({
        id: 'flower_breeze',
        label: 'Flower Breeze (+30%)',
        remaining: Number(this.flowerSpeedTimer.toFixed(1)),
        duration: 10,
        tone: 'speed',
      });
    }

    const maxPack = this.getMaxPackSize();
    const snapshot: HudSnapshot = {
      mode: this.mode,
      species: this.species,
      skinId: this.skinId,
      stage: getLifeStageForGrowth(this.growth),
      growth: Math.round(this.growth),
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      fury: Math.round(this.fury),
      maxFury: this.maxFury,
      hunger: Math.round(this.hunger),
      thirst: Math.round(this.thirst),
      stamina: Math.round(this.stamina),
      dna: this.dna,
      biome: getBiomeAt(this.px, this.pz),
      packCount,
      maxPack,
      hasNest: this.playerNest !== null,
      eggCount: this.activeEggs.length,
      eggIncubation:
        this.activeEggs.length > 0 ? Math.round(this.activeEggs[0].progress) : 0,
      canDrink,
      canEat,
      canForage,
      canBuildNest:
        !this.playerNest && this.growth >= 25 && this.py >= WATER_LEVEL + 0.9,
      canLayEgg:
        this.playerNest !== null &&
        nearNest &&
        packCount + this.activeEggs.length < maxPack &&
        this.dna >= 20,
      canActivateShrine: nearbyShrine !== null,
      nearbyShrineLabel: nearbyShrine?.label ?? null,
      hatchTaps: this.hatchTaps,
      hatchTapsRequired: this.hatchTapsRequired,
      canMudBath,
      canSharpenClaws,
      canEatExoticFruit: nearbyExoticFood !== null,
      nearbyExoticFruitLabel: nearbyExoticFood?.label ?? null,
      mudBathTimer: Number(this.mudBathTimer.toFixed(1)),
      sharpenBuffTimer: Number(this.sharpenBuffTimer.toFixed(1)),
      peacefulMode: this.peacefulMode,
      isSleeping: this.isSleeping,
      sniffActive: this.sniffTimer > 0,
      sniffTargetLabel: this.sniffTargetPos?.label ?? null,
      collectedWildEggs: this.collectedWildEggs,
      totalWildEggs: this.world.wildEggs?.length ?? 5,
      flowerSpeedTimer: Number(this.flowerSpeedTimer.toFixed(1)),
      canShakeTree,
      canCollectWildEgg,
      timeOfDay: Number(this.timeOfDay.toFixed(3)),
      timePhase,
      weather: this.weather,
      cameraMode: this.cameraMode,
      desktopControlScheme: this.desktopControlScheme,
      activeUltimateId: this.getEffectiveUltimateId(),
      nephalemGloryStacks: this.nephalemGloryStacks,
      nephalemGloryTimer: Number(this.nephalemGloryTimer.toFixed(1)),
      chilledTimer: Number(this.chilledTimer.toFixed(1)),
      chaseTargetName:
        this.chaseTarget && this.chaseTarget.state !== 'dying'
          ? this.chaseTarget.isElite
            ? `${this.chaseTarget.eliteTitle} ${SPECIES_CATALOG[this.chaseTarget.species].name}`
            : SPECIES_CATALOG[this.chaseTarget.species].name
          : null,
      inWater: this.inWater,
      domain: spec.domain,
      isFlying: Boolean(this.isFlying && spec.domain === 'sky'),
      isSubmerged: Boolean(
        this.inWater &&
          (this.targetSwimDepth > 0.45 || this.py < WATER_LEVEL - 0.65),
      ),
      altitudeMeters: Number(
        Math.max(
          0,
          this.py - Math.max(WATER_LEVEL, getTerrainHeight(this.px, this.pz)),
        ).toFixed(1),
      ),
      depthMeters: Number(Math.max(0, WATER_LEVEL - this.py).toFixed(1)),
      attackCooldown: Number(this.attackCooldown.toFixed(2)),
      attackMaxCooldown: this.attackMaxCooldown,
      heavyCooldown: Number(this.heavyCooldown.toFixed(1)),
      heavyMaxCooldown: spec.combatKit.heavyCooldown,
      whirlCooldown: Number(this.whirlCooldown.toFixed(1)),
      whirlMaxCooldown: spec.combatKit.whirlCooldown,
      roarCooldown: Number(this.roarCooldown.toFixed(1)),
      roarMaxCooldown: ROAR_COOLDOWN,
      dashCooldown: Number(this.dashCooldown.toFixed(1)),
      dashMaxCooldown: this.getDashMaxCooldown(),
      potionCooldown: Number(this.potionCooldown.toFixed(1)),
      potionMaxCooldown: POTION_COOLDOWN,
      barrageCooldown: Number(this.barrageCooldown.toFixed(1)),
      barrageMaxCooldown: BARRAGE_COOLDOWN,
      leapCooldown: Number(this.leapCooldown.toFixed(1)),
      leapMaxCooldown: LEAP_COOLDOWN,
      aegisCooldown: Number(this.aegisCooldown.toFixed(1)),
      aegisMaxCooldown: AEGIS_COOLDOWN,
      aegisActive: this.aegisTimer > 0,
      skillPoints: this.getAvailableSkillPoints(),
      totalSkillPointsEarned: this.skillPointsEarned,
      skillRanks: { ...this.skillRanks },
      comboStep: this.comboStep,
      totalKills: this.totalKills,
      eliteKills: this.eliteKills,
      buffs,
      activeQuest: activeQuestDef
        ? {
            definition: activeQuestDef,
            progress: this.questProgressMap[activeQuestDef.id] ?? 0,
            completedCount: this.completedQuestIds.size,
            totalQuests: QUEST_CATALOG.length,
          }
        : null,
      completedQuestIds: Array.from(this.completedQuestIds),
      targetInfo,
      minimapBlips: this.buildMinimapBlips(),
      playerHeading: this.pHeading,
      perf: this.buildPerfSnapshot(),
      playerPos: { x: Math.round(this.px), z: Math.round(this.pz) },
      characterForge: { ...this.smartMaterial },
      characterAudit: computeRigAudit(this.playerRig, this.smartMaterial),
      prototypeAnim: this.prototypeAnim,
      physicsIk: { ...this.physicsIk },
      physicsTelemetry: {
        activeBodies: 1 + this.aiDinos.filter((d) => d.state !== 'dying').length + this.physicsWorld.boulders.length,
        activeBoulders: this.physicsWorld.boulders.length,
        activeRagdolls: this.physicsWorld.ragdolls.length,
        playerSpeedMs: Number(Math.hypot(this.playerBody.vx, this.playerBody.vz).toFixed(1)),
        playerSlopeDeg: Math.round(this.playerBody.slopeAngleDeg),
        submergedPct: Math.round(this.playerBody.submergedRatio * 100),
        groundedFeet: this.playerIk.groundedCount,
        totalFeet: this.playerIk.totalFeet,
        solverTimeMs: Number(this.physicsWorld.lastSolverMs.toFixed(2)),
        stepCount: this.physicsWorld.stepCount,
        martialStance: this.playerIk.martialStance,
        wallCrashCount: this.wallCrashCount,
        deflectCount: this.deflectCount,
        qinggongVaultCount: this.qinggongVaultCount,
      },
      dof: this.core.getDepthOfFieldConfig(),
      coop: this.coop.getHudSnapshot(),
    };

    this.callbacks.onHudUpdate(snapshot);
  }

export function dispose(this: DinoSimEngine): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);

    const canvas = this.core.renderer.domElement;
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('pointerleave', this.handlePointerLeave);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);
    canvas.removeEventListener('wheel', this.handleWheel);

    if (typeof window !== 'undefined' && window.__DINO_PERF__) {
      delete window.__DINO_PERF__;
    }

    this.coop.dispose();
    this.gizmoRenderer.dispose(this.core.scene);
    this.physicsWorld.dispose();
    this.cursorReticle.dispose();
    this.enemyHalo.dispose();
    this.leapMarker.dispose();
    this.skillAimIndicator.dispose();
    this.lightningPool.dispose();
    this.hazardSystem.dispose();
    this.shrines.forEach((s) => s.rig.dispose());
    this.gloryOrbs.forEach((o) => o.visual.dispose());
    this.vfx.dispose();
    this.playerRig.dispose();
    this.aiDinos.forEach((d) => d.rig.dispose());
    this.world.dispose();
    this.audio.dispose();
    this.assetManager.dispose();
    disposeAllProceduralMaterialPools();
    disposeSculptedPartCache();
    this.core.dispose();
  }
