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

export function selectSpecies(this: DinoSimEngine, species: SpeciesId): void {
    if (this.species === species) return;
    const prevSpecies = this.species;
    this.species = species;
    const specCfg = SPECIES_CATALOG[species];
    if (this.progress.unlockedSkins.includes(specCfg.defaultSkinId)) {
      this.skinId = specCfg.defaultSkinId;
    }
    // Purpose-driven ecology alignment when user is still on previous species' default habitat
    if (
      this.smartMaterial.ecologyPreset === SPECIES_DEFAULT_ECOLOGY[prevSpecies]
    ) {
      this.smartMaterial = {
        ...this.smartMaterial,
        ecologyPreset: SPECIES_DEFAULT_ECOLOGY[species],
      };
      this.progress.smartMaterial = { ...this.smartMaterial };
    }
    this.progress.selectedSpecies = species;
    this.progress.selectedSkin = this.skinId;
    saveProgress(this.progress);

    this.isFlying = false;
    this.targetFlightAltitude = 7.5;
    this.targetSwimDepth = 0;
    this.playerBody.isFlying = false;
    this.playerBody.isAquaticDiving = false;
    this.playerBody.targetVerticalY = undefined;

    this.rebuildPlayerRig();
    this.syncPlayerStatsForGrowth(true);
    this.pushHudSnapshot();
  }

export function setSmartMaterialConfig(this: DinoSimEngine, patch: Partial<SmartMaterialConfig>): void {
    const prevSculptKey = getSculptKey(
      smartConfigToSculptOptions(this.smartMaterial),
    );
    const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

    // Synchronize biome profile & auto-sync intent cleanly
    let nextAutoSync =
      patch.autoBiomeSync ?? this.smartMaterial.autoBiomeSync;
    let nextActiveBiome =
      patch.activeBiome ?? this.smartMaterial.activeBiome;

    if (patch.ecologyPreset && !patch.activeBiome) {
      nextActiveBiome = ecologyToBiomeSmartId(patch.ecologyPreset);
      if (patch.ecologyPreset === 'obsidian_construct') {
        nextAutoSync = false;
      }
    } else if (patch.activeBiome && patch.autoBiomeSync === undefined) {
      // Manual biome selection in the Forge pauses auto-sync so the preview holds
      nextAutoSync = false;
    }

    if (patch.autoBiomeSync === true) {
      nextActiveBiome = biomeNameToSmartId(getBiomeAt(this.px, this.pz));
    }

    const nextDirt = clamp01(
      patch.dirtIntensity ??
        patch.dustIntensity ??
        this.smartMaterial.dirtIntensity,
    );

    const next: SmartMaterialConfig = {
      ...this.smartMaterial,
      ...patch,
      surfaceMode: patch.surfaceMode ?? this.smartMaterial.surfaceMode ?? 'sculpted_3d',
      autoBiomeSync: nextAutoSync,
      activeBiome: nextActiveBiome,
      bevelAmount: clamp01(
        patch.bevelAmount ?? this.smartMaterial.bevelAmount,
      ),
      taubinSmooth: clamp01(
        patch.taubinSmooth ?? this.smartMaterial.taubinSmooth,
      ),
      terraceLock: clamp01(
        patch.terraceLock ?? this.smartMaterial.terraceLock,
      ),
      smoothNormals: clamp01(
        patch.smoothNormals ?? this.smartMaterial.smoothNormals,
      ),
      rimLightStrength: clamp01(
        patch.rimLightStrength ?? this.smartMaterial.rimLightStrength,
      ),
      outlineCrispness: clamp01(
        patch.outlineCrispness ?? this.smartMaterial.outlineCrispness,
      ),
      dirtIntensity: nextDirt,
      dustIntensity: nextDirt,
      mossIntensity: clamp01(
        patch.mossIntensity ?? this.smartMaterial.mossIntensity,
      ),
      erosionIntensity: clamp01(
        patch.erosionIntensity ?? this.smartMaterial.erosionIntensity,
      ),
      wearIntensity: clamp01(
        patch.wearIntensity ?? this.smartMaterial.wearIntensity,
      ),
      aoStrength: clamp01(patch.aoStrength ?? this.smartMaterial.aoStrength),
      muscleSimIntensity: clamp01(
        patch.muscleSimIntensity ?? this.smartMaterial.muscleSimIntensity,
      ),
    };
    const nextSculptKey = getSculptKey(smartConfigToSculptOptions(next));
    this.smartMaterial = next;
    this.lastAppliedBiome = next.activeBiome;
    this.lastAppliedWet = this.inWater;
    this.progress.smartMaterial = { ...next };
    saveProgress(this.progress);

    const aniso = this.core.getActiveAnisotropy();
    const skin = getSkinById(this.skinId);

    if (prevSculptKey !== nextSculptKey) {
      this.rebuildPlayerRig();
      this.syncPlayerStatsForGrowth(false);
    } else {
      applySkinToRig(this.playerRig, skin, aniso, this.smartMaterial, this.inWater);
    }

    // Keep pack mates visually aligned with player's biome weathering & material stack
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
  }

export function setPrototypeAnim(this: DinoSimEngine, anim: PrototypeAnimId): void {
    this.prototypeAnim = anim;
    this.prototypeTimer = 0;
    if (anim === 'roar') {
      this.audio.unlock();
      this.audio.playRoar(
        SPECIES_CATALOG[this.species].roarPitchHz,
        this.growth / 100,
      );
    } else if (anim === 'combo' || anim === 'heavy') {
      this.audio.unlock();
      this.audio.playBite(false);
    }
    this.pushHudSnapshot();
  }

export function setForgeTurntableMode(this: DinoSimEngine, active: boolean): void {
    this.forgeTurntableActive = active;
    if (!active && this.prototypeAnim !== 'idle') {
      this.prototypeAnim = 'idle';
      this.prototypeTimer = 0;
    }
    this.pushHudSnapshot();
  }

  // --- IK & Physics Engine Lab Controls ---

export function setPhysicsIkConfig(this: DinoSimEngine, patch: Partial<PhysicsIkConfig>): void {
    const next: PhysicsIkConfig = {
      ...this.physicsIk,
      ...patch,
      footIkWeight: THREE.MathUtils.clamp(
        patch.footIkWeight ?? this.physicsIk.footIkWeight,
        0,
        1,
      ),
      slopeAlignmentWeight: THREE.MathUtils.clamp(
        patch.slopeAlignmentWeight ?? this.physicsIk.slopeAlignmentWeight,
        0,
        1,
      ),
      stepHeight: THREE.MathUtils.clamp(
        patch.stepHeight ?? this.physicsIk.stepHeight,
        0.1,
        0.85,
      ),
      lookAtWeight: THREE.MathUtils.clamp(
        patch.lookAtWeight ?? this.physicsIk.lookAtWeight,
        0,
        1,
      ),
      tailStiffness: THREE.MathUtils.clamp(
        patch.tailStiffness ?? this.physicsIk.tailStiffness,
        4,
        42,
      ),
      tailDamping: THREE.MathUtils.clamp(
        patch.tailDamping ?? this.physicsIk.tailDamping,
        0.5,
        10,
      ),
      combatIkWeight: THREE.MathUtils.clamp(
        patch.combatIkWeight ?? this.physicsIk.combatIkWeight,
        0,
        1,
      ),
      timeScale: THREE.MathUtils.clamp(
        patch.timeScale ?? this.physicsIk.timeScale,
        0.1,
        1.5,
      ),
      gravity: THREE.MathUtils.clamp(
        patch.gravity ?? this.physicsIk.gravity,
        6,
        48,
      ),
      groundFriction: THREE.MathUtils.clamp(
        patch.groundFriction ?? this.physicsIk.groundFriction,
        1,
        14,
      ),
      slopeSlideStrength: THREE.MathUtils.clamp(
        patch.slopeSlideStrength ?? this.physicsIk.slopeSlideStrength,
        0,
        1.6,
      ),
      knockbackScale: THREE.MathUtils.clamp(
        patch.knockbackScale ?? this.physicsIk.knockbackScale,
        0.3,
        2.6,
      ),
      restitution: THREE.MathUtils.clamp(
        patch.restitution ?? this.physicsIk.restitution,
        0,
        0.9,
      ),
      waterBuoyancy: THREE.MathUtils.clamp(
        patch.waterBuoyancy ?? this.physicsIk.waterBuoyancy,
        0.2,
        2.2,
      ),
      waterDrag: THREE.MathUtils.clamp(
        patch.waterDrag ?? this.physicsIk.waterDrag,
        0.5,
        6,
      ),
      ragdollStiffness: THREE.MathUtils.clamp(
        patch.ragdollStiffness ?? this.physicsIk.ragdollStiffness,
        0.25,
        1,
      ),
      martialKickIkWeight: THREE.MathUtils.clamp(
        patch.martialKickIkWeight ?? this.physicsIk.martialKickIkWeight,
        0,
        1.5,
      ),
      qiImpulseScale: THREE.MathUtils.clamp(
        patch.qiImpulseScale ?? this.physicsIk.qiImpulseScale,
        0.5,
        2.5,
      ),
    };
    this.physicsIk = next;
    this.progress.physicsIk = { ...next, paused: false };
    saveProgress(this.progress);
    this.pushHudSnapshot();
  }

export function resetPhysicsIkConfig(this: DinoSimEngine): void {
    this.physicsIk = createDefaultPhysicsIkConfig();
    this.progress.physicsIk = { ...this.physicsIk };
    saveProgress(this.progress);
    this.emitToast(
      'IK & Physics Reset',
      'Restored default solver weights, gravity, buoyancy & gizmos.',
      'info',
    );
    this.pushHudSnapshot();
  }

export function stepPhysicsFrame(this: DinoSimEngine): void {
    if (!this.physicsIk.paused) {
      this.physicsIk = { ...this.physicsIk, paused: true };
    }
    this.singleStepRequested = true;
    this.physicsWorld.requestSingleStep();
    this.pushHudSnapshot();
  }

export function launchBoulder(this: DinoSimEngine): void {
    const dirX = Math.sin(this.pHeading);
    const dirZ = Math.cos(this.pHeading);
    const spawnX = this.px + dirX * 3.1;
    const spawnZ = this.pz + dirZ * 3.1;
    const spawnY = Math.max(this.py + 1.8, getTerrainHeight(spawnX, spawnZ) + 1.5);
    const kinds: Array<'basalt' | 'moss_rock' | 'obsidian'> = [
      'basalt',
      'obsidian',
      'moss_rock',
    ];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const radius = 0.85 + Math.random() * 0.48;
    const speed = 18 + Math.random() * 6;
    this.physicsWorld.spawnBoulder(
      spawnX,
      spawnY,
      spawnZ,
      dirX * speed,
      6.5 + Math.random() * 2.5,
      dirZ * speed,
      radius,
      kind,
      true,
      true,
    );
    this.audio.playHeavyImpact();
    this.vfx.spawnBurst({
      x: spawnX,
      y: spawnY,
      z: spawnZ,
      color: '#D97706',
      secondaryColor: '#FDE68A',
      count: 10,
      speed: 4.5,
      upwardBias: 3.0,
      size: 0.85,
    });
    this.pushHudSnapshot();
  }

export function dropBoulderCascade(this: DinoSimEngine): void {
    const dirX = Math.sin(this.pHeading);
    const dirZ = Math.cos(this.pHeading);
    const cx = this.px + dirX * 9.5;
    const cz = this.pz + dirZ * 9.5;
    const kinds: Array<'basalt' | 'moss_rock' | 'obsidian'> = [
      'basalt',
      'moss_rock',
      'obsidian',
    ];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 1.2 + Math.random() * 3.8;
      const bx = THREE.MathUtils.clamp(cx + Math.cos(ang) * dist, -ISLAND_RADIUS + 5, ISLAND_RADIUS - 5);
      const bz = THREE.MathUtils.clamp(cz + Math.sin(ang) * dist, -ISLAND_RADIUS + 5, ISLAND_RADIUS - 5);
      const by = getTerrainHeight(bx, bz) + 9.5 + i * 1.6;
      const r = 0.78 + Math.random() * 0.58;
      this.physicsWorld.spawnBoulder(
        bx,
        by,
        bz,
        (Math.random() - 0.5) * 4,
        -2 - Math.random() * 3,
        (Math.random() - 0.5) * 4,
        r,
        kinds[i % kinds.length],
        true,
        true,
      );
    }
    this.emitToast(
      'Boulder Cascade Dropped',
      '6 rigid-body rocks released — watch slope gravity & crush collisions.',
      'info',
    );
    this.pushHudSnapshot();
  }

export function triggerImpulseBlast(this: DinoSimEngine): void {
    this.collectAiBodiesScratch();
    this.physicsWorld.applyRadialImpulse(
      this.px,
      this.py + 0.8,
      this.pz,
      16,
      105,
      54,
      this.physicsIk,
      this.aiBodiesScratch,
      true,
    );
    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py + 0.15,
      z: this.pz,
      color: '#38BDF8',
      startScale: 1.2,
      endScale: 15.5,
      duration: 0.52,
    });
    this.vfx.spawnBurst({
      x: this.px,
      y: this.py + 1.4,
      z: this.pz,
      color: '#38BDF8',
      secondaryColor: '#FDE047',
      count: 24,
      speed: 11,
      upwardBias: 6,
      size: 1.15,
    });
    this.world.applyPropImpactInRadius(
      this.px,
      this.pz,
      14,
      Math.sin(this.pHeading),
      Math.cos(this.pHeading),
      1.35,
      true,
      (evt) => this.handlePropImpact(evt),
    );
    if (this.inWater || getTerrainHeight(this.px, this.pz) < WATER_LEVEL + 0.8) {
      this.world.addWaterRipple(this.px, this.pz, 0.45, 18);
    }
    this.camShake = Math.max(this.camShake, 0.52);
    this.audio.playHeavyImpact();
    this.pushHudSnapshot();
  }

export function spawnRagdollDummy(this: DinoSimEngine): void {
    const speciesPool: SpeciesId[] = [
      'raptor',
      'trex',
      'triceratops',
      'spinosaurus',
      'pteranodon',
      'quetzalcoatlus',
      'mosasaurus',
      'plesiosaurus',
    ];
    const sp = speciesPool[Math.floor(Math.random() * speciesPool.length)];
    const dirX = Math.sin(this.pHeading);
    const dirZ = Math.cos(this.pHeading);
    const sx = THREE.MathUtils.clamp(this.px + dirX * 6.5, -ISLAND_RADIUS + 6, ISLAND_RADIUS - 6);
    const sz = THREE.MathUtils.clamp(this.pz + dirZ * 6.5, -ISLAND_RADIUS + 6, ISLAND_RADIUS - 6);
    const sy = getTerrainHeight(sx, sz) + 4.8;

    const rig = createDinosaurRig(
      sp,
      SKIN_CATALOG[Math.floor(Math.random() * 4)],
      this.core.getActiveAnisotropy(),
      this.core.getShadowsEnabled(),
      { ...createDefaultSmartMaterial(sp), showSkeleton: false },
      false,
    );
    const scale = SPECIES_CATALOG[sp].adultScale * 0.82;
    rig.root.scale.setScalar(scale);
    rig.root.position.set(sx, sy, sz);
    rig.root.rotation.y = this.pHeading + Math.PI;
    this.core.scene.add(rig.root);

    const rd = createRagdollForRig(
      this.nextRagdollId++,
      rig,
      scale,
      dirX * 6.5,
      3.5,
      dirZ * 6.5,
      dirX * 8.5,
      5.2,
      dirZ * 8.5,
      14.0,
      true,
    );
    this.physicsWorld.addRagdoll(rd);
    this.emitToast(
      `Ragdoll Spawned: ${SPECIES_CATALOG[sp].name}`,
      '9-node Verlet ragdoll active — hit with Impulse Blast or Boulders!',
      'info',
    );
    this.pushHudSnapshot();
  }

export function clearSandboxObjects(this: DinoSimEngine): void {
    this.physicsWorld.clearSandboxObjects();
    this.emitToast(
      'Sandbox Debris Cleared',
      'Removed spawned boulders and test ragdolls.',
      'info',
    );
    this.pushHudSnapshot();
  }

export function triggerWuxiaBanner(
    this: DinoSimEngine,
    title: string,
    subtitle: string,
    accentColor: string,
    triggerSlowMo = false,
  ): void {
    if (!this.physicsIk.wuxiaCombatEnabled) return;
    this.wuxiaBanner = {
      title,
      subtitle,
      accentColor,
      timer: 1.85,
      duration: 1.85,
    };
    if (triggerSlowMo && this.physicsIk.qinggongSlowMoEnabled) {
      this.wuxiaSlowMoTimer = Math.max(this.wuxiaSlowMoTimer, 0.38);
    }
  }

  /**
   * Spawns an interactive Wuxia Kung-Fu Duel Arena around the player:
   * 3 aggressive martial challenger dinosaurs + 4 dynamic boulders for
   * high-flying IK kicks, Tai Chi boulder deflection, and tree/rock wall shatters.
   */
export function spawnWuxiaKungFuDuel(this: DinoSimEngine): void {
    this.audio.unlock();
    if (!this.physicsIk.wuxiaCombatEnabled) {
      this.setPhysicsIkConfig({
        wuxiaCombatEnabled: true,
        qinggongSlowMoEnabled: true,
      });
    }
    this.fury = this.maxFury;
    this.health = this.maxHealth;

    const challengerSpecies: SpeciesId[] = ['raptor', 'trex', 'spinosaurus'];
    for (let i = 0; i < 3; i++) {
      const ang = this.pHeading + (i - 1) * 0.95;
      const dist = 6.2 + (i === 1 ? 0.8 : 0);
      const sx = THREE.MathUtils.clamp(
        this.px + Math.sin(ang) * dist,
        -ISLAND_RADIUS + 8,
        ISLAND_RADIUS - 8,
      );
      const sz = THREE.MathUtils.clamp(
        this.pz + Math.cos(ang) * dist,
        -ISLAND_RADIUS + 8,
        ISLAND_RADIUS - 8,
      );
      this.spawnAiDino(
        challengerSpecies[i % challengerSpecies.length],
        false,
        0,
        { x: sx, z: sz },
        'core_valley',
        i === 1,
      );
      const spawned = this.aiDinos[this.aiDinos.length - 1];
      if (spawned) {
        spawned.state = 'chase';
        spawned.stateTimer = 14.0;
        spawned.heading = Math.atan2(this.px - sx, this.pz - sz);
      }
    }

    const boulderKinds: Array<'basalt' | 'obsidian' | 'moss_rock'> = [
      'obsidian',
      'basalt',
      'moss_rock',
      'obsidian',
    ];
    for (let b = 0; b < 4; b++) {
      const ang = this.pHeading + Math.PI * 0.25 + (b / 4) * Math.PI * 2;
      const bx = THREE.MathUtils.clamp(
        this.px + Math.sin(ang) * 4.8,
        -ISLAND_RADIUS + 6,
        ISLAND_RADIUS - 6,
      );
      const bz = THREE.MathUtils.clamp(
        this.pz + Math.cos(ang) * 4.8,
        -ISLAND_RADIUS + 6,
        ISLAND_RADIUS - 6,
      );
      const by = getTerrainHeight(bx, bz) + 2.8;
      this.physicsWorld.spawnBoulder(
        bx,
        by,
        bz,
        -Math.sin(ang) * 3.5,
        2.0,
        -Math.cos(ang) * 3.5,
        0.95,
        boulderKinds[b],
        true,
        true,
      );
    }

    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py + 0.15,
      z: this.pz,
      color: '#F59E0B',
      startScale: 0.9,
      endScale: 11.5,
      duration: 0.55,
    });
    this.triggerWuxiaBanner(
      'VÕ LÂM ĐẠI HỘI · KUNG FU DUEL!',
      '3 Martial Challengers & Qi Boulders Summoned · Fury Full',
      '#F59E0B',
      false,
    );
    this.emitToast(
      'Wuxia Kung-Fu Duel Arena',
      'Use Combo 3 Flying Kick, [Space] Qinggong Vault, [1] Dragon Palm & [G] Tai Chi Deflect!',
      'reward',
    );
    this.pushHudSnapshot();
  }

export function collectAiBodiesScratch(this: DinoSimEngine): void {
    this.aiBodiesScratch.length = 0;
    this.aiBodyOwnersScratch.length = 0;
    for (let i = 0; i < this.aiDinos.length; i++) {
      const d = this.aiDinos[i];
      if (d.state !== 'dying') {
        this.aiBodiesScratch.push(d.body);
        this.aiBodyOwnersScratch.push(d);
      }
    }
  }

export function collectFoliageActorsScratch(this: DinoSimEngine): void {
    this.foliageActorsScratch.length = 0;
    this.foliageActorsScratch.push({
      x: this.px,
      z: this.pz,
      vx: this.playerBody.vx,
      vz: this.playerBody.vz,
      radius: this.playerBody.radius,
    });

    for (let i = 0; i < this.aiDinos.length; i++) {
      const d = this.aiDinos[i];
      if (d.state === 'dying') continue;
      if (Math.hypot(d.x - this.px, d.z - this.pz) > 36) continue;
      this.foliageActorsScratch.push({
        x: d.x,
        z: d.z,
        vx: d.body.vx,
        vz: d.body.vz,
        radius: d.body.radius,
      });
    }

    for (let i = 0; i < this.physicsWorld.boulders.length; i++) {
      const b = this.physicsWorld.boulders[i];
      const bSpeed = Math.hypot(b.body.vx, b.body.vz);
      if (bSpeed < 0.8) continue;
      this.foliageActorsScratch.push({
        x: b.body.x,
        z: b.body.z,
        vx: b.body.vx,
        vz: b.body.vz,
        radius: b.body.radius,
      });
    }
  }

export function handlePropImpact(this: DinoSimEngine, evt: PropImpactEvent): void {
    const scale = Math.max(0.7, Math.min(1.6, evt.intensity));
    if (evt.kind === 'conifer' || evt.kind === 'palm') {
      const leafColor = evt.kind === 'palm' ? '#568B3C' : '#3C7A3D';
      this.vfx.spawnBurst({
        x: evt.x,
        y: evt.y + (evt.felled ? 2.4 : 2.8) * scale,
        z: evt.z,
        color: leafColor,
        secondaryColor: '#7A5A3E',
        count: evt.felled ? 22 : 9,
        speed: evt.felled ? 7.2 : 4.2,
        upwardBias: evt.felled ? 4.8 : 2.5,
        size: evt.felled ? 1.25 : 0.9,
      });
      if (evt.felled) {
        this.vfx.spawnShockwave({
          x: evt.x,
          y: evt.y + 0.12,
          z: evt.z,
          color: '#A3E635',
          startScale: 0.6,
          endScale: 3.8 * scale,
          duration: 0.38,
        });
        if (Math.hypot(evt.x - this.px, evt.z - this.pz) < 22) {
          this.camShake = Math.max(this.camShake, 0.28);
          this.audio.playHeavyImpact();
        }
      }
    } else if (evt.kind === 'rock' || evt.kind === 'monolith') {
      this.vfx.spawnBurst({
        x: evt.x,
        y: evt.y + 0.9 * scale,
        z: evt.z,
        color: evt.kind === 'monolith' ? '#38BDF8' : '#F59E0B',
        secondaryColor: '#94A3B8',
        count: 10,
        speed: 5.8,
        upwardBias: 3.8,
        size: 0.85,
      });
    }
  }

export function handleWaterSplash(this: DinoSimEngine, evt: WaterSplashEvent): void {
    this.world.addWaterRipple(
      evt.x,
      evt.z,
      0.24 * evt.intensity,
      Math.max(8.0, evt.radius * 5.2),
    );
    if (Math.hypot(evt.x - this.px, evt.z - this.pz) > 48) return;
    this.vfx.spawnShockwave({
      x: evt.x,
      y: WATER_LEVEL + 0.08,
      z: evt.z,
      color: '#7DD3FC',
      startScale: Math.max(0.6, evt.radius * 0.6),
      endScale: Math.max(3.4, evt.radius * 3.6 * evt.intensity),
      duration: 0.48,
    });
    this.vfx.spawnBurst({
      x: evt.x,
      y: WATER_LEVEL + 0.25,
      z: evt.z,
      color: '#38BDF8',
      secondaryColor: '#E0F2FE',
      count: Math.round(12 + evt.intensity * 10),
      speed: 4.8 + evt.intensity * 3.2,
      upwardBias: 5.5 + evt.intensity * 2.5,
      size: 0.95,
    });
    this.audio.playFootstep(evt.intensity, true);
  }

export function handleBoulderHitDino(this: DinoSimEngine, evt: BoulderDinoHitEvent): void {
    const target = this.aiBodyOwnersScratch[evt.dinoIndex];
    if (!target || target.state === 'dying' || target.isPackMate) return;
    this.vfx.spawnBurst({
      x: evt.x,
      y: evt.y,
      z: evt.z,
      color: '#F59E0B',
      secondaryColor: '#EF4444',
      count: 14,
      speed: 6.5,
      upwardBias: 4.2,
      size: 1.05,
    });
    this.audio.playHeavyImpact();
    this.camShake = Math.max(this.camShake, 0.34);
    this.applyDamageToTarget(target, evt.damage, {
      isCrit: evt.impactSpeed > 11,
      isHeavy: true,
      knockback: Math.min(22, evt.impactSpeed * 1.4),
      stunSec: 1.1,
      sourceX: evt.boulder.body.x,
      sourceZ: evt.boulder.body.z,
      kindOverride: 'heavy',
    });
  }

  /**
   * Handles Wuxia Pinball Wall/Tree Shatter when a knocked-back enemy dinosaur
   * slams into a static tree, rock, or monolith collider at high velocity.
   */
export function handleWallCrashDino(this: DinoSimEngine, evt: WallCrashImpactEvent): void {
    if (evt.dinoIndex < 0) return;
    const target = this.aiBodyOwnersScratch[evt.dinoIndex];
    if (!target || target.state === 'dying' || target.isPackMate) return;

    this.wallCrashCount++;
    const bonusDmg = Math.max(
      14,
      Math.round(evt.impactSpeed * 4.2 * this.getDamageMultiplier()),
    );

    // Fell or violently shake the tree/rock prop that was struck
    this.world.applyPropImpactInRadius(
      evt.colliderX,
      evt.colliderZ,
      evt.colliderRadius + 2.2,
      -evt.normalX,
      -evt.normalZ,
      1.35,
      true,
      (propEvt) => this.handlePropImpact(propEvt),
    );

    // Vertical Sonic Qi Ring at the wall collision point
    this.vfx.spawnSonicAirRing({
      x: evt.x,
      y: evt.y + target.scale * 1.1,
      z: evt.z,
      dirX: evt.normalX,
      dirY: 0.15,
      dirZ: evt.normalZ,
      color: '#F97316',
      startScale: 0.65,
      endScale: 4.8 * target.scale,
      duration: 0.42,
    });
    this.vfx.spawnBurst({
      x: evt.x,
      y: evt.y + target.scale * 1.2,
      z: evt.z,
      color: '#F97316',
      secondaryColor: '#FEF08A',
      count: 22,
      speed: 8.8,
      upwardBias: 5.5,
      size: 1.35,
    });

    target.health -= bonusDmg;
    target.hitReactAnim = 1.0;
    target.stunTimer = Math.max(target.stunTimer, 1.65);
    this.camShake = Math.max(this.camShake, 0.52);
    this.audio.playHeavyImpact();

    this.spawnFloatingText(
      target.x,
      target.y + target.scale * 2.8,
      target.z,
      `${bonusDmg}!`,
      'crit',
      'WALL SHATTER!',
    );
    this.triggerWuxiaBanner(
      'BÁCH BỘ XUYÊN DƯƠNG · WALL SHATTER!',
      `Enemy Slammed Into Terrain Collider (+${bonusDmg} Shatter Dmg)`,
      '#F97316',
      true,
    );

    if (target.health <= 0) {
      this.triggerAiDeath(target);
    }
  }
