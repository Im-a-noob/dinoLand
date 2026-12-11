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
  getWalkableSurfaceHeight,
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
  stepPlayerLocomotionControls,
  triggerPlayerJumpImpulse,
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

export function startLoop(this: DinoSimEngine): void {
    if (this.disposed || !this.assetsReady || this.loopStarted) return;
    this.loopStarted = true;

    const tick = () => {
      if (this.disposed) return;

      const rawDelta = this.clock.getDelta();
      const dt = Math.min(rawDelta, 0.05);
      const elapsed = this.clock.elapsedTime;

      const frameStart = performance.now();
      if (this.benchmarkRunning) {
        this.core.mark('dino-sim-start');
      }

      // Tick Wuxia slow-motion climax & technique callout banner in real wall time
      if (this.wuxiaSlowMoTimer > 0) {
        this.wuxiaSlowMoTimer = Math.max(0, this.wuxiaSlowMoTimer - dt);
      }
      if (this.wuxiaBanner) {
        this.wuxiaBanner.timer -= dt;
        if (this.wuxiaBanner.timer <= 0) {
          this.wuxiaBanner = null;
        }
      }

      // Micro hit-stop freeze for weighty crits & heavy finishers
      if (this.hitStopTimer > 0) {
        this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
        this.camShake = Math.max(0, this.camShake - dt * 0.6);
        this.vfx.update(dt * 0.25);
        this.updateFollowCamera(dt);
      } else if (this.physicsIk.paused && this.mode === 'playing') {
        if (this.singleStepRequested) {
          this.singleStepRequested = false;
          this.simTimeSec += FIXED_DT;
          this.updateSimulation(FIXED_DT, this.simTimeSec);
        } else {
          this.updateFollowCamera(dt);
        }
      } else {
        const wuxiaBulletScale =
          this.wuxiaSlowMoTimer > 0 &&
          this.physicsIk.wuxiaCombatEnabled &&
          this.physicsIk.qinggongSlowMoEnabled
            ? 0.32
            : 1.0;
        const simDt =
          this.mode === 'playing'
            ? dt *
              THREE.MathUtils.clamp(this.physicsIk.timeScale, 0.1, 1.5) *
              wuxiaBulletScale
            : dt;
        this.simTimeSec += simDt;
        this.updateSimulation(simDt, this.simTimeSec);
      }

      const simEnd = performance.now();
      this.lastSimMs = simEnd - frameStart;
      if (this.benchmarkRunning) {
        this.core.mark('dino-sim-end');
        this.core.mark('dino-cull-start');
      }

      this.runFrustumAndLodCullPass(this.simTimeSec, dt);

      const cullEnd = performance.now();
      this.lastCullMs = cullEnd - simEnd;
      if (this.benchmarkRunning) {
        this.core.mark('dino-cull-end');
        this.core.mark('dino-render-start');
      }

      this.core.renderFrame();

      // Update projected 3D combat overlay every frame for buttery floating damage numbers
      this.updateAndEmitCombatOverlay(dt);

      const renderEnd = performance.now();
      this.lastRenderMs = renderEnd - cullEnd;
      if (this.benchmarkRunning) {
        this.core.mark('dino-render-end');
        this.core.measure('dino-sim', 'dino-sim-start', 'dino-sim-end');
        this.core.measure('dino-cull', 'dino-cull-start', 'dino-cull-end');
        this.core.measure('dino-render', 'dino-render-start', 'dino-render-end');
      }

      const wallMs = Math.max(1, rawDelta * 1000);
      this.frameTimes[this.frameCursor] = wallMs;
      this.frameCursor = (this.frameCursor + 1) % this.frameTimes.length;
      if (this.frameSampleCount < this.frameTimes.length) {
        this.frameSampleCount++;
      }

      if (this.benchmarkRunning) {
        this.benchmarkElapsed += Math.min(rawDelta, 0.1);
        this.benchmarkFrames.push(wallMs);
        this.benchmarkMaxDrawCalls = Math.max(
          this.benchmarkMaxDrawCalls,
          this.core.renderer.info.render.calls,
        );
        if (this.benchmarkElapsed >= this.benchmarkDuration) {
          this.finishBenchmark();
        }
      }

      if (elapsed - this.lastHudPush >= 0.085) {
        this.lastHudPush = elapsed;
        this.pushHudSnapshot();
      }

      if (this.core.capabilities.isSoftwareGl) {
        this.core.scheduleSoftwareNextFrame(tick, (id) => {
          this.frameId = id;
        });
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

export function updateAndEmitCombatOverlay(this: DinoSimEngine, dt: number): void {
    const projected: CombatFloatingText[] = [];
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.age += dt;
      if (ft.age >= ft.duration) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      ft.wx += ft.vx * dt;
      ft.wy += ft.vy * dt;
      ft.vy = Math.max(0.5, ft.vy - 4.8 * dt);

      _projVec.set(ft.wx, ft.wy, ft.wz);
      _projVec.project(this.core.camera);
      // Only show if in front of camera
      if (_projVec.z < 1) {
        const sx = (_projVec.x * 0.5 + 0.5) * 100;
        const sy = (-_projVec.y * 0.5 + 0.5) * 100;
        if (sx >= -5 && sx <= 105 && sy >= -5 && sy <= 105) {
          projected.push({
            id: ft.id,
            text: ft.text,
            subtext: ft.subtext,
            kind: ft.kind,
            screenX: sx,
            screenY: sy,
            progress: ft.age / ft.duration,
          });
        }
      }
    }

    const bulletTimeActive =
      this.wuxiaSlowMoTimer > 0 &&
      this.physicsIk.wuxiaCombatEnabled &&
      this.physicsIk.qinggongSlowMoEnabled;

    const hasContent =
      projected.length > 0 ||
      this.hurtFlash > 0.01 ||
      this.killStreak > 0 ||
      this.comboStep > 0 ||
      this.wuxiaBanner !== null ||
      bulletTimeActive;

    if (hasContent || this.lastOverlayHadContent) {
      this.lastOverlayHadContent = hasContent;
      this.callbacks.onCombatOverlayUpdate({
        floatingTexts: projected,
        hurtFlash: this.hurtFlash,
        killStreak: this.killStreak,
        killStreakProgress:
          this.killStreak > 0 ? this.killStreakTimer / STREAK_WINDOW : 0,
        comboStep: this.comboStep,
        comboProgress:
          this.comboStep > 0 ? this.comboResetTimer / COMBO_WINDOW : 0,
        wuxiaBanner: this.wuxiaBanner
          ? {
              title: this.wuxiaBanner.title,
              subtitle: this.wuxiaBanner.subtitle,
              accentColor: this.wuxiaBanner.accentColor,
              progress:
                1 -
                this.wuxiaBanner.timer /
                  Math.max(0.1, this.wuxiaBanner.duration),
            }
          : null,
        bulletTimeActive,
      });
    }
  }

export function runFrustumAndLodCullPass(this: DinoSimEngine, elapsed: number, frameDt: number): void {
    this.core.beginFrameCull();
    const camX = this.core.camera.position.x;
    const camZ = this.core.camera.position.z;
    let culled = 0;
    const ikDt = this.physicsIk.paused
      ? FIXED_DT
      : Math.max(0.004, frameDt * THREE.MathUtils.clamp(this.physicsIk.timeScale, 0.1, 1.5));

    this.gizmoEntriesScratch.length = 0;

    for (let i = 0; i < this.aiDinos.length; i++) {
      const d = this.aiDinos[i];
      const res = this.core.evaluateEntityVisibility(
        d.x,
        d.y,
        d.z,
        d.scale * 2.8,
        camX,
        camZ,
      );
      if (!res.visible) {
        d.rig.root.visible = false;
        culled++;
        continue;
      }
      d.rig.root.visible = true;
      setRigLod(d.rig, res.lod, res.castShadow, d.inWater);

      // Active Verlet ragdoll owns the dying rig pose completely
      if (d.state === 'dying' && d.ragdoll && d.ragdoll.active) {
        continue;
      }

      const spec = SPECIES_CATALOG[d.species];
      const windupFrac =
        d.state === 'windup'
          ? Math.min(1, 1 - d.windupTimer / Math.max(0.1, d.windupDuration))
          : 0;
      const deathFrac =
        d.state === 'dying' ? Math.min(1, 1 - d.deathTimer / 0.78) : 0;

      if (d.eliteAura && d.state !== 'dying') {
        const pulse = 1 + Math.sin(elapsed * 4.2 + d.animOffset) * 0.08;
        d.eliteAura.scale.setScalar(pulse);
      }

      if (!this.physicsIk.paused || this.mode !== 'playing') {
        const distToPlayer = Math.hypot(d.x - this.px, d.z - this.pz);
        const isAiAirOrAqua =
          spec.domain === 'aquatic' ||
          Boolean(d.body.isFlying) ||
          d.inWater ||
          !d.body.grounded;
        const aiIkFade =
          d.state !== 'dying' && distToPlayer < 42
            ? THREE.MathUtils.clamp((44 - distToPlayer) / 6, 0, 1)
            : 0;
        const aiIkWeight =
          this.physicsIk.ikEnabled && !isAiAirOrAqua
            ? this.physicsIk.footIkWeight * aiIkFade
            : 0;

        animateDinosaurRig(d.rig, {
          time: elapsed + d.animOffset,
          speedRatio: d.speed / Math.max(1, spec.baseSpeed),
          attackAnim: d.attackAnim,
          attackComboStep: 1,
          hitReactAnim: d.hitReactAnim,
          windupAnim: windupFrac,
          stunnedAnim: d.stunTimer,
          deathAnim: deathFrac,
          roarAnim: d.roarAnim,
          drinkAnim: d.state === 'graze' ? 0.45 : 0,
          inWater: d.inWater,
          isFlying: Boolean(d.body.isFlying),
          verticalSpeed: d.body.vy,
          ikLocomotionWeight: aiIkWeight,
        });

        // Procedural IK post-pass for visible nearby alive AI dinosaurs
        if (d.state !== 'dying') {
          if (distToPlayer < 42) {
            const lookAtPlayer =
              this.mode === 'playing' &&
              (d.state === 'chase' || d.state === 'windup' || distToPlayer < 16);
            if (lookAtPlayer) {
              _aiLookTarget.set(this.px, this.py + 1.45, this.pz);
            }
            const strikeReach =
              d.attackAnim > 0.05 && distToPlayer < 8
                ? Math.sin((1 - d.attackAnim) * Math.PI)
                : 0;
            solveDinosaurIk(d.rig, d.ik, {
              dt: ikDt,
              heading: d.heading,
              scale: d.scale,
              vx: d.body.vx,
              vy: d.body.vy,
              vz: d.body.vz,
              brakingIntensity: d.body.brakingIntensity ?? 0,
              grounded: d.body.grounded,
              submergedRatio: d.body.submergedRatio,
              airborneAnim: !d.body.grounded,
              tailWhipActive: false,
              lookTarget: lookAtPlayer ? _aiLookTarget : null,
              combatTarget: strikeReach > 0.02 ? _aiLookTarget : null,
              combatReachStrength: strikeReach,
              martialKickProgress:
                this.physicsIk.wuxiaCombatEnabled &&
                d.species === 'raptor' &&
                d.attackAnim > 0.05
                  ? 1 - d.attackAnim
                  : 0,
              martialKickSide: d.id % 2 === 0 ? 1 : -1,
              parryDeflectProgress: 0,
              hitReactStrength: d.hitReactAnim,
              config: this.physicsIk,
            });
            d.ik.footContacts.length = 0;
          }
        }
      }

      this.gizmoEntriesScratch.push({
        body: d.body,
        ik: d.ik,
        alive: d.state !== 'dying',
      });
    }

    // Update 3D IK & Physics Force Gizmo Lines (zero draw calls if all disabled)
    this.gizmoRenderer.update(
      this.physicsIk,
      {
        body: this.playerBody,
        ik: this.playerIk,
        alive: this.mode === 'playing' || this.mode === 'menu',
      },
      this.gizmoEntriesScratch,
      this.physicsWorld.boulders,
      this.physicsWorld.ragdolls,
    );

    this.culledEntities = culled;
  }

export function updateSimulation(this: DinoSimEngine, dt: number, elapsed: number): void {
    // Advance Day/Night cycle (full cycle ~240s) & natural clear/rain weather
    if (!this.dayNightPaused) {
      this.timeOfDay = (this.timeOfDay + dt / 240) % 1;
    }
    this.weatherTimer -= dt;
    if (this.weatherTimer <= 0) {
      this.weather = this.weather === 'rain' ? 'clear' : 'rain';
      this.weatherTimer =
        this.weather === 'rain' ? 45 + Math.random() * 20 : 95 + Math.random() * 40;
    }
    const targetRain = this.weather === 'rain' ? 1 : 0;
    this.rainIntensity = THREE.MathUtils.damp(this.rainIntensity, targetRain, 0.9, dt);

    const wf = this.world.landmarks?.waterfall;
    const wfDist = wf
      ? Math.hypot(this.px - wf.bottomX, this.pz - wf.bottomZ)
      : 999;
    const waterfallProx = THREE.MathUtils.clamp(1 - (wfDist - 6) / 30, 0, 1);
    const isNight = this.timeOfDay < 0.21 || this.timeOfDay > 0.79;
    this.audio.updateAmbience(dt, {
      isNight,
      rainIntensity: this.rainIntensity,
      waterfallProx,
      active: this.mode === 'playing' || this.mode === 'hatching',
    });

    this.world.updateWater(elapsed, dt);
    this.vfx.update(dt);
    this.lightningPool.update(dt);
    this.updateShrines(dt, elapsed);
    this.updateGloryOrbs(dt, elapsed);
    this.updateEliteHazards(dt, elapsed);
    this.updateCursorVisuals(dt, elapsed);

    const coopSpec = SPECIES_CATALOG[this.species];
    this.coop.update(dt, elapsed, {
      name: '',
      species: this.species,
      skinId: this.skinId,
      growth: this.growth,
      x: this.px,
      y: this.py,
      z: this.pz,
      heading: this.pHeading,
      speedRatio: this.pSpeed / Math.max(1, coopSpec.baseSpeed),
      inWater: this.inWater,
      isFlying: this.isFlying && coopSpec.domain === 'sky',
      isSleeping: this.isSleeping,
      attackAnim: this.attackAnim,
      roarAnim: this.roarAnim,
      dashAnim: this.dashAnim,
      seed: this.world.config?.seed ?? 133742,
      preset: this.world.config?.preset ?? 'classic',
    });

    for (let i = 0; i < this.world.berryNodes.length; i++) {
      const node = this.world.berryNodes[i];
      if (!node.available) {
        node.regrowTimer -= dt;
        if (node.regrowTimer <= 0) {
          node.available = true;
          this.world.updateBerryInstance(node);
        }
      }
    }

    if (this.world.exoticFoodNodes) {
      for (let i = this.world.exoticFoodNodes.length - 1; i >= 0; i--) {
        const fn = this.world.exoticFoodNodes[i];
        if (!fn.available) {
          if (fn.temporary) {
            if (fn.mesh) {
              this.world.group.remove(fn.mesh);
            }
            this.world.exoticFoodNodes.splice(i, 1);
            continue;
          }
          fn.regrowTimer -= dt;
          if (fn.regrowTimer <= 0) {
            fn.available = true;
            this.world.updateExoticFoodNode?.(fn);
          }
        }
      }
    }

    for (let i = this.meatPickups.length - 1; i >= 0; i--) {
      const m = this.meatPickups[i];
      m.age += dt;
      m.beam.rotation.y = elapsed * 1.4;
      // Diablo walk-over auto-loot magnet for smooth flow
      if (
        this.mode === 'playing' &&
        m.age > 0.45 &&
        Math.hypot(m.x - this.px, m.z - this.pz) < 3.1
      ) {
        this.collectMeatAtIndex(i);
        continue;
      }
      if (m.age > 90) {
        this.core.scene.remove(m.mesh);
        this.core.scene.remove(m.beam);
        this.meatPickups.splice(i, 1);
      }
    }

    if (this.roarRingTimer > 0) {
      this.roarRingTimer = Math.max(0, this.roarRingTimer - dt * 1.4);
      const t = 1 - this.roarRingTimer;
      this.roarRing.scale.setScalar(1 + t * 14);
      (this.roarRing.material as THREE.MeshBasicMaterial).opacity =
        this.roarRingTimer * 0.75;
      if (this.roarRingTimer <= 0) {
        this.roarRing.visible = false;
      }
    }

    if (this.activeEggs.length > 0 && this.playerNestPos) {
      for (let i = this.activeEggs.length - 1; i >= 0; i--) {
        const egg = this.activeEggs[i];
        egg.progress += dt * 8.5;
        const wobble = Math.sin(elapsed * (6 + egg.progress * 0.12)) * 0.14;
        egg.mesh.rotation.z = wobble;
        if (egg.progress >= 100) {
          this.core.scene.remove(egg.mesh);
          this.activeEggs.splice(i, 1);
          const slot = this.aiDinos.filter((d) => d.isPackMate).length;
          this.spawnAiDino(
            this.species,
            true,
            slot,
            {
              x: this.playerNestPos.x + egg.offsetX * 1.6,
              z: this.playerNestPos.z + egg.offsetZ * 1.6,
            },
            'core_valley',
          );
          this.audio.playChime('hatch');
          this.advanceQuest('hatch_pack', 1);
          this.emitToast(
            'Pack Warrior Hatched!',
            `A loyal ${SPECIES_CATALOG[this.species].name} joined your war pack.`,
            'reward',
          );
        }
      }
    }

    if (this.mode === 'menu') {
      this.updateMenuShowcase(dt, elapsed);
    } else if (this.mode === 'hatching') {
      this.updateHatchSequence(dt, elapsed);
    } else if (this.mode === 'playing') {
      this.updatePlayerPlaying(dt, elapsed);
    }

    if (this.mode === 'playing') {
      this.world.checkProximityZones(
        this.px,
        this.pz,
        (res) => this.onBiomeZoneLoaded(res),
        (ev) => this.onBiomeZoneEvicted(ev),
      );
    } else if (this.benchmarkRunning) {
      this.world.checkProximityZones(
        this.core.camera.position.x,
        this.core.camera.position.z,
        (res) => this.onBiomeZoneLoaded(res, false),
        (ev) => this.onBiomeZoneEvicted(ev),
      );
    }

    this.updateAiDinosaurs(dt);

    // Advance Fixed-Timestep Rigid-Body, Buoyancy, Boulder & Ragdoll Physics World
    this.collectAiBodiesScratch();
    const physicsSteps = this.physicsWorld.advance(
      dt / Math.max(0.1, this.mode === 'playing' ? this.physicsIk.timeScale : 1),
      elapsed,
      this.physicsIk,
      this.playerBody,
      this.aiBodiesScratch,
      (evt) => this.handleBoulderHitDino(evt),
      (splash) => this.handleWaterSplash(splash),
      (crash) => this.handleWallCrashDino(crash),
    );

    // Update interactive trees, palms & valley ferns reacting to dinosaurs and boulders
    this.collectFoliageActorsScratch();
    this.world.updateInteractiveFoliage(
      dt,
      elapsed,
      this.px,
      this.pz,
      this.foliageActorsScratch,
      (evt) => this.handlePropImpact(evt),
    );

    if (physicsSteps > 0) {
      if (this.mode === 'playing' && !this.leapImpactPending) {
        this.px = this.playerBody.x;
        this.py = this.playerBody.y;
        this.pz = this.playerBody.z;
        this.isGrounded = this.playerBody.grounded;
        this.inWater =
          this.playerBody.submergedRatio > 0.22 ||
          getWalkableSurfaceHeight(this.px, this.pz) < WATER_LEVEL - 0.35;
        this.pSpeed = Math.hypot(this.playerBody.vx, this.playerBody.vz);
        this.playerRig.root.position.set(this.px, this.py, this.pz);
        this.playerRig.contactShadow.visible = !this.inWater;
      }

      for (let i = 0; i < this.aiDinos.length; i++) {
        const d = this.aiDinos[i];
        if (d.state === 'dying') continue;
        d.x = d.body.x;
        d.y = d.body.y;
        d.z = d.body.z;
        d.inWater =
          d.body.submergedRatio > 0.22 ||
          getTerrainHeight(d.x, d.z) < WATER_LEVEL - 0.35;
        d.speed = Math.hypot(d.body.vx, d.body.vz);
        d.rig.root.position.set(d.x, d.y, d.z);
        d.rig.root.rotation.y = d.heading;
      }
    }

    // Solve Procedural IK for Player Dinosaur in Menu / Playing states
    if (this.mode === 'playing' || this.mode === 'menu') {
      this.applyPlayerIkPass(dt);
    }

    if (this.benchmarkRunning) {
      this.updateBenchmarkCamera();
    } else if (this.mode !== 'menu') {
      this.updateFollowCamera(dt);
    }

    // Texel-snapped shimmer-free sun shadow frustum, sky dome tracking & biome atmosphere
    this.core.updateSunAndAtmosphere(
      this.px,
      this.py,
      this.pz,
      this.core.camera.position.x,
      this.core.camera.position.z,
      elapsed,
      dt,
      { timeOfDay: this.timeOfDay, rainIntensity: this.rainIntensity },
    );
  }

export function applyPlayerIkPass(this: DinoSimEngine, dt: number): void {
    const visualScale = this.playerRig.root.scale.x || 1;
    // Choose dynamic Head Look-At target: hovered enemy -> chase target -> last hit -> cursor point
    let lookTarget: THREE.Vector3 | null = null;
    if (this.hoveredEnemy && this.hoveredEnemy.state !== 'dying') {
      _ikLookTarget.set(
        this.hoveredEnemy.x,
        this.hoveredEnemy.y + 1.35 * this.hoveredEnemy.scale,
        this.hoveredEnemy.z,
      );
      lookTarget = _ikLookTarget;
    } else if (this.chaseTarget && this.chaseTarget.state !== 'dying') {
      _ikLookTarget.set(
        this.chaseTarget.x,
        this.chaseTarget.y + 1.35 * this.chaseTarget.scale,
        this.chaseTarget.z,
      );
      lookTarget = _ikLookTarget;
    } else if (this.lastHitTarget && this.lastHitTarget.state !== 'dying' && this.targetDisplayTimer > 0) {
      _ikLookTarget.set(
        this.lastHitTarget.x,
        this.lastHitTarget.y + 1.35 * this.lastHitTarget.scale,
        this.lastHitTarget.z,
      );
      lookTarget = _ikLookTarget;
    } else if (this.hasCursorHit && this.mode === 'playing') {
      _ikLookTarget.set(
        this.cursorWorldX,
        this.cursorWorldY + 1.15,
        this.cursorWorldZ,
      );
      lookTarget = _ikLookTarget;
    }

    // Choose Combat Strike / Bite Reach target when attacking
    let combatTarget: THREE.Vector3 | null = null;
    let combatStrength = 0;
    const rawCombatEnv = Math.max(
      this.attackAnim > 0.05 ? Math.sin((1 - this.attackAnim) * Math.PI) : 0,
      this.heavyAnim > 0.05 ? Math.sin((1 - this.heavyAnim) * Math.PI) : 0,
      this.flurryAnim > 0.05 ? Math.sin((1 - this.flurryAnim) * Math.PI) : 0,
      this.executeAnim > 0.05 ? Math.sin((1 - this.executeAnim) * Math.PI) : 0,
    );
    if (rawCombatEnv > 0.04) {
      const candidate =
        this.hoveredEnemy && this.hoveredEnemy.state !== 'dying'
          ? this.hoveredEnemy
          : this.chaseTarget && this.chaseTarget.state !== 'dying'
            ? this.chaseTarget
            : this.lastHitTarget && this.lastHitTarget.state !== 'dying'
              ? this.lastHitTarget
              : null;
      if (candidate && Math.hypot(candidate.x - this.px, candidate.z - this.pz) < 10.5) {
        _ikCombatTarget.set(
          candidate.x,
          candidate.y + 1.25 * candidate.scale,
          candidate.z,
        );
        combatTarget = _ikCombatTarget;
        combatStrength = rawCombatEnv;
      }
    }

    const airborneAnim =
      this.leapImpactPending ||
      this.ultimateAnim > 0.22 ||
      this.qinggongAirTimer > 0.05 ||
      (this.heavyAnim > 0.15 && this.species === 'raptor') ||
      !this.playerBody.grounded;

    const spec = SPECIES_CATALOG[this.species];
    let animSpeedRatio = this.pSpeed / Math.max(1, spec.baseSpeed);
    if (
      (this.mode === 'menu' || this.forgeTurntableActive) &&
      this.pSpeed < 0.4 &&
      this.prototypeAnim !== 'idle'
    ) {
      if (this.prototypeAnim === 'sprint') animSpeedRatio = 1.28;
      else if (this.prototypeAnim === 'leap') animSpeedRatio = 0.65;
      else if (this.prototypeAnim === 'combo') animSpeedRatio = 0.25;
    }

    // Compute Wuxia 2-Bone High Flying/Roundhouse Kick IK progress
    let martialKickProgress = 0;
    if (this.physicsIk.wuxiaCombatEnabled) {
      if (this.attackAnim > 0.04 && this.comboStep === 3) {
        martialKickProgress = 1 - this.attackAnim;
      } else if (this.heavyAnim > 0.04) {
        martialKickProgress = 1 - this.heavyAnim;
      } else if (this.qinggongAirTimer > 0.04) {
        martialKickProgress = 1 - this.qinggongAirTimer / 0.52;
      } else if (this.flurryAnim > 0.05 && this.barrageHitIndex >= 2) {
        martialKickProgress = 1 - this.flurryAnim;
      }
    }

    const parryDeflectProgress =
      this.aegisTimer > 0 ? Math.min(1, this.aegisTimer * 1.5) : 0;

    solveDinosaurIk(this.playerRig, this.playerIk, {
      dt,
      heading: this.pHeading,
      scale: visualScale,
      vx: this.playerBody.vx,
      vy: this.playerBody.vy,
      vz: this.playerBody.vz,
      animSpeedRatio,
      brakingIntensity: this.playerBody.brakingIntensity ?? 0,
      grounded: this.playerBody.grounded,
      submergedRatio: this.playerBody.submergedRatio,
      airborneAnim,
      tailWhipActive: this.whirlAnim > 0.05,
      lookTarget,
      combatTarget,
      combatReachStrength: combatStrength,
      martialKickProgress,
      martialKickSide: this.martialKickSide,
      parryDeflectProgress,
      hitReactStrength: this.playerHitReactAnim,
      config: this.physicsIk,
    });

    if (this.isSleeping && this.mode === 'playing') {
      const breath = Math.sin(this.simTimeSec * 1.6);
      this.playerRig.root.position.y = this.py - 0.34 * visualScale;
      const bones = this.playerRig.bones;
      if (bones) {
        bones.chest.rotation.x += 0.14 + breath * 0.02;
        bones.neck.rotation.x += 0.38;
        bones.head.rotation.x += 0.32 + breath * 0.03;
        bones.head.rotation.y += 0.42;
        bones.tailBase.rotation.y += 0.45;
        bones.tailMid.rotation.y += 0.38;
      }
    }

    if (this.playerIk.footContacts.length > 0) {
      if (this.mode === 'playing') {
        const stage = getLifeStageForGrowth(this.growth);
        for (let i = 0; i < this.playerIk.footContacts.length; i++) {
          const c = this.playerIk.footContacts[i];
          const footInWater = c.y < WATER_LEVEL - 0.05;
          const stepIntensity = THREE.MathUtils.clamp(
            0.45 + c.impactIntensity * 0.08,
            0.45,
            1.05,
          );
          this.audio.playFootstep(stage.scaleFactor * stepIntensity, footInWater);
          if (footInWater) {
            this.world.addWaterRipple(c.x, c.z, 0.14, 7.2);
            this.vfx.spawnBurst({
              x: c.x,
              y: WATER_LEVEL + 0.12,
              z: c.z,
              color: '#38BDF8',
              secondaryColor: '#E0F2FE',
              count: 5,
              speed: 3.0,
              upwardBias: 3.2,
              size: 0.65,
            });
          } else if (c.impactIntensity > 2.2) {
            this.vfx.spawnBurst({
              x: c.x,
              y: c.y + 0.06,
              z: c.z,
              color: '#A69274',
              secondaryColor: '#7C6A54',
              count: 3,
              speed: 1.4,
              upwardBias: 1.0,
              size: 0.42,
            });
          }
        }
      }
      this.playerIk.footContacts.length = 0;
    }
  }

export function animatePrototypePreview(this: DinoSimEngine, dt: number, elapsed: number): void {
    this.prototypeTimer += dt;
    const mode = this.prototypeAnim;
    let speedRatio = 0;
    let attackAnim = 0;
    let attackComboStep = 1;
    let heavySkillAnim = 0;
    let roarAnim = 0;
    let ultimateAnim = 0;

    if (mode === 'sprint') {
      speedRatio = 1.28;
    } else if (mode === 'combo') {
      const cycle = this.prototypeTimer % 2.1;
      attackComboStep = Math.floor(cycle / 0.7) + 1;
      const stepT = (cycle % 0.7) / 0.7;
      attackAnim = Math.max(0, 1 - stepT * 1.15);
      speedRatio = 0.25;
    } else if (mode === 'heavy') {
      const stepT = (this.prototypeTimer % 1.45) / 1.45;
      heavySkillAnim = Math.max(0, 1 - stepT * 1.05);
    } else if (mode === 'roar') {
      const stepT = (this.prototypeTimer % 1.8) / 1.8;
      roarAnim = Math.max(0, 1 - stepT * 1.1);
    } else if (mode === 'leap') {
      const stepT = (this.prototypeTimer % 1.65) / 1.65;
      ultimateAnim = Math.max(0, 1 - stepT * 1.05);
      speedRatio = 0.65;
    }

    const spec = SPECIES_CATALOG[this.species];
    const isPrototypeGroundedIk =
      this.physicsIk.ikEnabled && spec.domain === 'land' && mode !== 'leap';
    animateDinosaurRig(this.playerRig, {
      time: elapsed,
      speedRatio,
      attackAnim,
      attackComboStep,
      heavySkillAnim,
      roarAnim,
      ultimateAnim,
      inCombat: mode !== 'idle',
      drinkAnim: 0,
      inWater: spec.domain === 'aquatic' && mode !== 'idle',
      isFlying: spec.domain === 'sky' && mode !== 'idle',
      verticalSpeed: mode === 'leap' ? 4.5 : mode === 'heavy' ? -4.5 : 0,
      muscleSimIntensity: this.smartMaterial.muscleSimIntensity,
      ikLocomotionWeight: isPrototypeGroundedIk ? this.physicsIk.footIkWeight : 0,
    });
  }

export function updateMenuShowcase(this: DinoSimEngine, dt: number, elapsed: number): void {
    const orbitAngle = elapsed * (this.forgeTurntableActive ? 0.34 : 0.22);
    const radius = this.forgeTurntableActive ? 8.1 : 9.0;
    _camGoal.set(
      this.px + Math.sin(orbitAngle) * radius,
      this.py + (this.forgeTurntableActive ? 3.25 : 3.65),
      this.pz + Math.cos(orbitAngle) * radius,
    );
    this.core.camera.position.lerp(_camGoal, 1 - Math.exp(-4.5 * dt));
    _camLook.set(this.px - 1.65, this.py + 1.8, this.pz);
    this.core.camera.lookAt(_camLook);

    this.animatePrototypePreview(dt, elapsed);
  }

export function updateHatchSequence(this: DinoSimEngine, dt: number, elapsed: number): void {
    this.hatchTimer += dt;
    this.hatchBounce = Math.max(0, this.hatchBounce - dt * 3.8);
    const crackRatio = this.hatchTaps / Math.max(1, this.hatchTapsRequired);
    const wobbleAmp = 0.05 + crackRatio * 0.14 + this.hatchBounce * 0.26;
    this.introEgg.rotation.z = Math.sin(elapsed * (6 + crackRatio * 14)) * wobbleAmp;
    this.introEgg.rotation.x = Math.cos(elapsed * (5 + crackRatio * 11)) * wobbleAmp * 0.6;
    const bounceScaleY = 1 - this.hatchBounce * 0.16;
    const bounceScaleXZ = 1 + this.hatchBounce * 0.12;
    this.introEgg.scale.set(bounceScaleXZ, bounceScaleY, bounceScaleXZ);
  }

export function updatePlayerPlaying(this: DinoSimEngine, dt: number, elapsed: number): void {
    const spec = SPECIES_CATALOG[this.species];
    const stage = getLifeStageForGrowth(this.growth);

    // Cooldowns & ARPG combat timers (Frenzy Shrine accelerates cooldowns by 45%!)
    const cdDt =
      this.activeShrineType === 'frenzy' && this.activeShrineTimer > 0
        ? dt * 1.45
        : dt;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.heavyCooldown = Math.max(0, this.heavyCooldown - cdDt);
    this.whirlCooldown = Math.max(0, this.whirlCooldown - cdDt);
    this.roarCooldown = Math.max(0, this.roarCooldown - cdDt);
    this.dashCooldown = Math.max(0, this.dashCooldown - cdDt);
    this.potionCooldown = Math.max(0, this.potionCooldown - dt);
    this.barrageCooldown = Math.max(0, this.barrageCooldown - cdDt);
    this.leapCooldown = Math.max(0, this.leapCooldown - cdDt);
    this.aegisCooldown = Math.max(0, this.aegisCooldown - cdDt);
    this.aegisCounterCd = Math.max(0, this.aegisCounterCd - dt);
    this.gloryProcCd = Math.max(0, this.gloryProcCd - dt);
    this.combatTurnLockTimer = Math.max(0, this.combatTurnLockTimer - dt);
    this.chilledTimer = Math.max(0, this.chilledTimer - dt);
    this.flowerSpeedTimer = Math.max(0, this.flowerSpeedTimer - dt);
    this.bounceCooldown = Math.max(0, this.bounceCooldown - dt);

    if (this.sniffTimer > 0) {
      this.sniffTimer = Math.max(0, this.sniffTimer - dt);
      this.sniffPulseAccum -= dt;
      if (this.sniffPulseAccum <= 0 && this.sniffTargetPos) {
        this.sniffPulseAccum = 0.28;
        const tdx = this.sniffTargetPos.x - this.px;
        const tdz = this.sniffTargetPos.z - this.pz;
        const dist = Math.hypot(tdx, tdz);
        if (dist > 2.2) {
          const steps = 3;
          const span = Math.min(dist, 12.5);
          for (let s = 1; s <= steps; s++) {
            const frac = (s / steps) * (span / dist);
            const sx = this.px + tdx * frac;
            const sz = this.pz + tdz * frac;
            const sy = Math.max(getTerrainHeight(sx, sz), WATER_LEVEL) + 0.75 + s * 0.14;
            this.vfx.spawnBurst({
              x: sx,
              y: sy,
              z: sz,
              color: '#FDE047',
              secondaryColor: '#34D399',
              count: 3,
              speed: 0.9,
              upwardBias: 1.4,
              size: 0.75,
              duration: 0.65,
            });
          }
        }
      }
      if (this.sniffTimer <= 0) {
        this.sniffTargetPos = null;
      }
    }

    if (this.nephalemGloryTimer > 0) {
      this.nephalemGloryTimer = Math.max(0, this.nephalemGloryTimer - dt);
      if (this.nephalemGloryTimer <= 0) {
        this.nephalemGloryStacks = 0;
      }
    }

    // Hold-to-Attack continuous cursor-tracking combat!
    if (this.isLeftPointerDown && !this.dragMoved) {
      this.leftHoldTimer += dt;
      const holdReady =
        this.cameraMode === 'isometric'
          ? this.leftHoldTimer >= 0.08
          : this.leftHoldTimer >= 0.16;
      if (holdReady && this.attackCooldown <= 0 && !this.chaseTarget) {
        this.isDragging = false;
        this.triggerAttack();
      }
    }

    this.attackAnim = Math.max(0, this.attackAnim - dt * 2.9);
    this.heavyAnim = Math.max(0, this.heavyAnim - dt * 1.9);
    this.whirlAnim = Math.max(0, this.whirlAnim - dt * 2.75);
    this.roarAnim = Math.max(0, this.roarAnim - dt * 1.15);
    this.dashAnim = Math.max(0, this.dashAnim - dt * 3.1);
    this.flurryAnim = Math.max(0, this.flurryAnim - dt * 1.18);
    this.ultimateAnim = Math.max(0, this.ultimateAnim - dt * 0.92);
    this.executeAnim = Math.max(0, this.executeAnim - dt * 1.95);
    this.dashInvulnTimer = Math.max(0, this.dashInvulnTimer - dt);
    this.playerHitReactAnim = Math.max(0, this.playerHitReactAnim - dt * 4.0);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.2);
    this.drinkAnim = Math.max(0, this.drinkAnim - dt * 1.4);
    this.camShake = Math.max(0, this.camShake - dt * 2.1);

    if (this.aegisTimer > 0) {
      this.aegisTimer = Math.max(0, this.aegisTimer - dt);
    }
    if (this.vigorTimer > 0) {
      this.vigorTimer = Math.max(0, this.vigorTimer - dt);
    }
    this.qinggongAirTimer = Math.max(0, this.qinggongAirTimer - dt);
    this.mudBathTimer = Math.max(0, this.mudBathTimer - dt);
    this.sharpenBuffTimer = Math.max(0, this.sharpenBuffTimer - dt);

    // Rotate 3D Ironhide Aegis shield halo around player
    this.aegisMesh.visible = this.aegisTimer > 0;
    if (this.aegisTimer > 0) {
      this.aegisMesh.rotation.y = elapsed * 2.6;
      const pulse = 1 + Math.sin(elapsed * 8) * 0.04;
      this.aegisMesh.scale.setScalar(pulse);
    }

    if (this.frenzyTimer > 0) {
      this.frenzyTimer = Math.max(0, this.frenzyTimer - dt);
      // Cataclysm Capstone: Blazing War Cry AoE Pulse every 1.5s
      if (this.skillRanks.cataclysm_wrath > 0) {
        this.wrathPulseAccum += dt;
        if (this.wrathPulseAccum >= 1.5) {
          this.wrathPulseAccum = 0;
          this.vfx.spawnShockwave({
            x: this.px,
            y: this.py,
            z: this.pz,
            color: '#F97316',
            startScale: 0.9,
            endScale: 6.5 * this.getAoeMult(),
            duration: 0.42,
          });
          const pulseRadius = 6.8 * this.getAoeMult();
          for (let i = this.aiDinos.length - 1; i >= 0; i--) {
            const target = this.aiDinos[i];
            if (target.isPackMate || target.state === 'dying') continue;
            if (Math.hypot(target.x - this.px, target.z - this.pz) > pulseRadius) {
              continue;
            }
            const dmg = spec.attackDamage * this.getDamageMultiplier() * 0.65;
            this.applyDamageToTarget(target, dmg, {
              isCrit: false,
              isHeavy: true,
              knockback: 7.5,
              sourceX: this.px,
              sourceZ: this.pz,
              kindOverride: 'fury',
            });
          }
        }
      }
    }

    // Frenzy Barrage 4-hit rapid sequence ticker
    if (this.barrageHitsRemaining > 0) {
      this.barrageHitTimer -= dt;
      if (this.barrageHitTimer <= 0) {
        this.resolveBarrageStrike();
        this.barrageHitIndex++;
        this.barrageHitsRemaining--;
        this.barrageHitTimer = 0.19;
      }
    }

    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }

    if (this.killStreakTimer > 0) {
      this.killStreakTimer = Math.max(0, this.killStreakTimer - dt);
      if (this.killStreakTimer <= 0) this.killStreak = 0;
    }

    // Delayed heavy finisher slam resolution right at animation peak
    if (this.heavyImpactPending) {
      this.heavyImpactDelay -= dt;
      if (this.heavyImpactDelay <= 0) {
        this.heavyImpactPending = false;
        this.resolveHeavySkillImpact();
      }
    }

    // Delayed Cataclysm Meteor Leap crater slam resolution + cursor parabolic travel
    if (this.leapImpactPending) {
      this.leapImpactDelay -= dt;
      const frac = THREE.MathUtils.clamp(
        1 - this.leapImpactDelay / Math.max(0.05, this.leapTotalDuration),
        0,
        1,
      );
      this.px = THREE.MathUtils.lerp(this.leapStartX, this.leapTargetX, frac);
      this.pz = THREE.MathUtils.lerp(this.leapStartZ, this.leapTargetZ, frac);
      if (this.leapImpactDelay <= 0) {
        this.leapImpactPending = false;
        this.px = this.leapTargetX;
        this.pz = this.leapTargetZ;
        this.resolveCataclysmLeapImpact();
      }
    }

    // Slow out-of-combat Fury decay above 20
    if (this.comboResetTimer <= 0 && this.fury > 20) {
      this.fury = Math.max(20, this.fury - dt * 2.5);
    }

    this.targetDisplayTimer = Math.max(0, this.targetDisplayTimer - dt);
    if (this.targetDisplayTimer <= 0) this.lastHitTarget = null;

    // Movement input (respect desktopControlScheme so Q/W/E/R skills never trigger WASD walk in LoL mode)
    let inputX = this.touchMoveX;
    let inputZ = this.touchMoveY;
    const allowWasd = this.desktopControlScheme === 'wasd_1234';
    if ((allowWasd && this.keys.has('KeyW')) || this.keys.has('ArrowUp')) inputZ += 1;
    if ((allowWasd && this.keys.has('KeyS')) || this.keys.has('ArrowDown')) inputZ -= 1;
    if ((allowWasd && this.keys.has('KeyA')) || this.keys.has('ArrowLeft')) inputX -= 1;
    if ((allowWasd && this.keys.has('KeyD')) || this.keys.has('ArrowRight')) inputX += 1;

    const inputLen = Math.hypot(inputX, inputZ);
    const wantsMove = inputLen > 0.05;
    if (
      this.isSleeping &&
      (wantsMove ||
        this.dashAnim > 0.08 ||
        this.attackAnim > 0.08 ||
        this.heavyAnim > 0.08 ||
        this.whirlAnim > 0.08 ||
        this.roarAnim > 0.08 ||
        this.isRightPointerDown)
    ) {
      this.isSleeping = false;
      this.pushHudSnapshot();
    }
    if (wantsMove) {
      this.clearAutoChase();
    } else if (
      this.isRightPointerDown &&
      this.desktopControlScheme === 'moba_qwer' &&
      this.pointerOnCanvas &&
      this.hasCursorHit &&
      !this.chaseTarget &&
      !this.chaseShrine &&
      this.chaseLootIndex < 0
    ) {
      this.moveTargetPos = {
        x: THREE.MathUtils.clamp(this.cursorWorldX, -ISLAND_RADIUS + 2, ISLAND_RADIUS - 2),
        z: THREE.MathUtils.clamp(this.cursorWorldZ, -ISLAND_RADIUS + 2, ISLAND_RADIUS - 2),
      };
    }

    const wantsSprint =
      (this.keys.has('ShiftLeft') ||
        this.keys.has('ShiftRight') ||
        this.touchSprint) &&
      this.stamina > 4 &&
      wantsMove;

    const groundH = getWalkableSurfaceHeight(this.px, this.pz);
    this.inWater =
      !this.isFlying &&
      (groundH < WATER_LEVEL - 0.35 || this.playerBody.submergedRatio > 0.22);

    // 3D Vertical Locomotion (Aerial Flight Altitude & Aquatic Submersion Depth)
    const wantsAscendHold =
      this.keys.has('Space') ||
      this.keys.has('PageUp') ||
      this.touchVerticalDir > 0;
    const wantsDescendHold =
      this.keys.has('KeyX') ||
      this.keys.has('KeyZ') ||
      this.keys.has('ControlLeft') ||
      this.keys.has('PageDown') ||
      this.touchVerticalDir < 0;

    if (spec.domain === 'sky') {
      this.playerBody.isAquaticDiving = false;
      if (this.isFlying) {
        if (wantsAscendHold) {
          this.targetFlightAltitude = Math.min(
            22.0,
            this.targetFlightAltitude + dt * 7.5,
          );
        } else if (wantsDescendHold) {
          this.targetFlightAltitude = Math.max(
            0,
            this.targetFlightAltitude - dt * 8.5,
          );
          if (this.targetFlightAltitude <= 1.25) {
            this.isFlying = false;
            this.targetFlightAltitude = 0;
          }
        } else if (this.chaseTarget && this.chaseTarget.state !== 'dying') {
          // Swoop smoothly to target elevation during click-to-chase
          const baseRef = Math.max(groundH, WATER_LEVEL);
          const desiredAlt = Math.max(1.4, this.chaseTarget.y - baseRef + 0.8);
          this.targetFlightAltitude = THREE.MathUtils.damp(
            this.targetFlightAltitude,
            desiredAlt,
            4.5,
            dt,
          );
        }
      }
      if (this.isFlying) {
        this.playerBody.isFlying = true;
        const baseSurface = Math.max(groundH, WATER_LEVEL);
        this.playerBody.targetVerticalY =
          baseSurface + Math.max(1.6, this.targetFlightAltitude);
      } else {
        this.playerBody.isFlying = false;
        this.playerBody.targetVerticalY = undefined;
      }
    } else if (spec.domain === 'aquatic') {
      this.isFlying = false;
      this.playerBody.isFlying = false;
      if (this.inWater) {
        this.playerBody.isAquaticDiving = true;
        if (wantsDescendHold) {
          this.targetSwimDepth = Math.min(
            6.4,
            this.targetSwimDepth + dt * 4.2,
          );
        } else if (wantsAscendHold) {
          this.targetSwimDepth = Math.max(
            0,
            this.targetSwimDepth - dt * 4.8,
          );
        }
        const maxLocalDepth = Math.max(0, WATER_LEVEL - (groundH + 0.3));
        const clampedDepth = Math.min(this.targetSwimDepth, maxLocalDepth);
        this.playerBody.targetVerticalY =
          WATER_LEVEL - 0.22 - clampedDepth;
      } else {
        this.playerBody.isAquaticDiving = false;
        this.targetSwimDepth = 0;
        this.playerBody.targetVerticalY = undefined;
      }
    } else {
      this.isFlying = false;
      this.playerBody.isFlying = false;
      this.playerBody.isAquaticDiving = false;
      this.playerBody.targetVerticalY = undefined;
      if (wantsAscendHold && this.isGrounded && !this.inWater) {
        if (triggerPlayerJumpImpulse(this.playerBody, this.physicsIk.gravity / 24)) {
          this.isGrounded = false;
        }
      }
    }

    // Live biome-driven Smart Material layering (auto-updates Dirt, Moss, Erosion & Wetness)
    this.biomeSmartSyncTimer += dt;
    if (this.biomeSmartSyncTimer >= 0.25) {
      this.biomeSmartSyncTimer = 0;
      const liveBiomeId = biomeNameToSmartId(getBiomeAt(this.px, this.pz));
      const biomeChanged =
        this.smartMaterial.autoBiomeSync &&
        this.smartMaterial.ecologyPreset !== 'obsidian_construct' &&
        liveBiomeId !== this.lastAppliedBiome;
      const wetChanged = this.inWater !== this.lastAppliedWet;

      if (
        (biomeChanged || wetChanged) &&
        this.smartMaterial.inspectMode === 'final'
      ) {
        if (biomeChanged) {
          this.smartMaterial = {
            ...this.smartMaterial,
            activeBiome: liveBiomeId,
          };
          this.lastAppliedBiome = liveBiomeId;
        }
        this.lastAppliedWet = this.inWater;
        const aniso = this.core.getActiveAnisotropy();
        const skin = getSkinById(this.skinId);
        applySkinToRig(
          this.playerRig,
          skin,
          aniso,
          this.smartMaterial,
          this.inWater,
        );
        if (biomeChanged) {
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
        }
      }
    }

    const stageSpeedBoost = 0.86 + stage.scaleFactor * 0.24;
    let speedBuffMult = this.frenzyTimer > 0 ? 1.15 : 1.0;
    if (this.activeShrineType === 'frenzy' && this.activeShrineTimer > 0) {
      speedBuffMult *= 1.26;
    }
    if (this.nephalemGloryStacks > 0) {
      speedBuffMult *= 1 + this.nephalemGloryStacks * 0.08;
    }
    if (this.chilledTimer > 0) {
      speedBuffMult *= 0.65;
    }
    if (this.flowerSpeedTimer > 0) {
      speedBuffMult *= 1.3;
    }

    let maxMoveSpeed = spec.baseSpeed * stageSpeedBoost * speedBuffMult;
    if (wantsSprint) {
      maxMoveSpeed *= spec.sprintMultiplier;
      this.stamina = Math.max(0, this.stamina - dt * 18);
    } else {
      this.stamina = Math.min(100, this.stamina + dt * (wantsMove ? 11 : 20));
    }
    if (this.inWater) {
      maxMoveSpeed *= spec.swimSpeedMultiplier;
    }

    // Rigid-body steering forces feed playerBody velocity (PhysicsWorld integrates momentum, slope gravity, water buoyancy & collisions!)
    let steerVx = 0;
    let steerVz = 0;
    let hasSteer = false;

    if (this.leapImpactPending) {
      // Parabolic cursor-aimed leap overrides ground steering while soaring
      this.playerBody.x = this.px;
      this.playerBody.z = this.pz;
      this.playerBody.y = Math.max(this.py, getTerrainHeight(this.px, this.pz));
      this.playerBody.vx = (this.leapTargetX - this.leapStartX) / Math.max(0.1, this.leapTotalDuration);
      this.playerBody.vz = (this.leapTargetZ - this.leapStartZ) / Math.max(0.1, this.leapTotalDuration);
      this.playerBody.vy = 0;
      this.pSpeed = maxMoveSpeed * 1.1;
    } else if (this.dashAnim > 0.05) {
      const dashSpeed = spec.baseSpeed * 2.75 * (0.4 + this.dashAnim * 0.8);
      steerVx = this.dashDirX * dashSpeed;
      steerVz = this.dashDirZ * dashSpeed;
      hasSteer = true;
      this.playerBody.vx = THREE.MathUtils.damp(this.playerBody.vx, steerVx, 18, dt);
      this.playerBody.vz = THREE.MathUtils.damp(this.playerBody.vz, steerVz, 18, dt);
      this.dashPropHitAccum += dt;
      if (this.dashPropHitAccum >= 0.07) {
        this.dashPropHitAccum = 0;
        this.physicsWorld.hitBouldersInCone(
          this.px,
          this.pz,
          this.dashDirX,
          this.dashDirZ,
          3.4,
          0.15,
          62,
          18,
          this.physicsIk,
        );
        this.world.applyPropImpactInRadius(
          this.px + this.dashDirX * 1.5,
          this.pz + this.dashDirZ * 1.5,
          2.35,
          this.dashDirX,
          this.dashDirZ,
          1.05,
          true,
          (evt) => this.handlePropImpact(evt),
        );
      }
    } else if (wantsMove) {
      const locoStep = stepPlayerLocomotionControls(
        this.playerBody,
        this.pHeading,
        {
          moveX: inputX,
          moveZ: inputZ,
          wantsSprint,
          wantsAscendOrJump: wantsAscendHold,
          wantsDescend: wantsDescendHold,
          cameraYaw: this.camYaw,
          combatTurnLock: this.combatTurnLockTimer > 0,
        },
        {
          domain: spec.domain,
          baseSpeed: spec.baseSpeed,
          sprintMultiplier: spec.sprintMultiplier,
          swimSpeedMultiplier: spec.swimSpeedMultiplier,
          turnSpeed: 3.4 + (spec.stats.speed / 100) * 2.2,
          scaleFactor: stage.scaleFactor,
          externalSpeedMult: speedBuffMult,
        },
        dt,
      );

      this.pHeading = locoStep.heading;
      this.pSpeed = locoStep.horizontalSpeed;
      hasSteer = locoStep.hasActiveSteering;

      const useIkFootContacts =
        this.physicsIk.ikEnabled &&
        this.physicsIk.footIkWeight >= 0.15 &&
        !this.inWater &&
        !this.isFlying &&
        spec.domain !== 'aquatic' &&
        this.isGrounded;
      if (!useIkFootContacts) {
        this.stepAccum += locoStep.stepDistanceDelta;
        if (this.stepAccum > 3.6 && (this.isGrounded || this.inWater)) {
          this.stepAccum = 0;
          this.audio.playFootstep(stage.scaleFactor * 0.7, this.inWater);
          if (this.inWater) {
            this.world.addWaterRipple(this.px, this.pz, 0.16, 8.2);
            this.vfx.spawnBurst({
              x: this.px,
              y: WATER_LEVEL + 0.15,
              z: this.pz,
              color: '#38BDF8',
              secondaryColor: '#E0F2FE',
              count: 6,
              speed: 3.4,
              upwardBias: 3.6,
              size: 0.75,
            });
          }
        }
      }
    } else if (
      this.chaseTarget ||
      this.chaseShrine ||
      this.chaseLootIndex >= 0 ||
      this.moveTargetPos
    ) {
      // Diablo / LoL Click-to-Chase & Right-Click Move auto-steering!
      let goalX: number | null = null;
      let goalZ: number | null = null;
      let arrivalDist = 3.2;

      if (this.chaseTarget) {
        if (this.chaseTarget.state === 'dying' || this.chaseTarget.health <= 0) {
          this.chaseTarget = null;
        } else {
          goalX = this.chaseTarget.x;
          goalZ = this.chaseTarget.z;
          arrivalDist =
            this.getEffectiveMeleeReach() + this.chaseTarget.scale * 1.05;
        }
      } else if (this.chaseShrine) {
        if (this.chaseShrine.cooldown > 0) {
          this.chaseShrine = null;
        } else {
          goalX = this.chaseShrine.x;
          goalZ = this.chaseShrine.z;
          arrivalDist = 4.6;
        }
      } else if (this.chaseLootIndex >= 0) {
        const m = this.meatPickups[this.chaseLootIndex];
        if (!m) {
          this.chaseLootIndex = -1;
        } else {
          goalX = m.x;
          goalZ = m.z;
          arrivalDist = 3.6;
        }
      } else if (this.moveTargetPos) {
        goalX = this.moveTargetPos.x;
        goalZ = this.moveTargetPos.z;
        arrivalDist = 1.15;
      }

      if (goalX !== null && goalZ !== null) {
        const cdx = goalX - this.px;
        const cdz = goalZ - this.pz;
        const cDist = Math.hypot(cdx, cdz);
        if (cDist <= arrivalDist) {
          this.playerBody.vx = THREE.MathUtils.damp(this.playerBody.vx, 0, 12, dt);
          this.playerBody.vz = THREE.MathUtils.damp(this.playerBody.vz, 0, 12, dt);
          if (this.chaseTarget) {
            const target = this.chaseTarget;
            this.pHeading = Math.atan2(target.x - this.px, target.z - this.pz);
            this.playerRig.root.rotation.y = this.pHeading;
            this.combatTurnLockTimer = 0.28;
            if (this.attackCooldown <= 0) {
              this.triggerAttack();
              if (!this.isLeftPointerDown) {
                this.chaseTarget = null;
              }
            }
          } else if (this.chaseShrine) {
            const s = this.chaseShrine;
            this.chaseShrine = null;
            this.activateShrine(s);
          } else if (this.chaseLootIndex >= 0) {
            const idx = this.chaseLootIndex;
            this.chaseLootIndex = -1;
            this.collectMeatAtIndex(idx);
          } else if (this.moveTargetPos) {
            this.moveTargetPos = null;
          }
        } else {
          const dirX = cdx / cDist;
          const dirZ = cdz / cDist;
          const targetHeading = Math.atan2(dirX, dirZ);
          let angleDiff = targetHeading - this.pHeading;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
          this.pHeading += angleDiff * (1 - Math.exp(-13 * dt));

          const chaseSpeed = maxMoveSpeed * 1.18;
          hasSteer = true;
          this.playerBody.vx = THREE.MathUtils.damp(this.playerBody.vx, dirX * chaseSpeed, 11, dt);
          this.playerBody.vz = THREE.MathUtils.damp(this.playerBody.vz, dirZ * chaseSpeed, 11, dt);

          const useIkFootContacts =
            this.physicsIk.ikEnabled &&
            this.physicsIk.footIkWeight >= 0.15 &&
            !this.inWater &&
            !this.isFlying &&
            spec.domain !== 'aquatic' &&
            this.isGrounded;
          if (!useIkFootContacts) {
            this.stepAccum += Math.hypot(this.playerBody.vx, this.playerBody.vz) * dt;
            if (this.stepAccum > 3.5 && this.isGrounded) {
              this.stepAccum = 0;
              this.audio.playFootstep(stage.scaleFactor * 0.7, this.inWater);
            }
          }
        }
      }
    }

    // Forward combat lunge impulse (on combo / heavy skill)
    if (this.heavyLungeVel > 0.1 && !this.leapImpactPending) {
      this.playerBody.vx += Math.sin(this.pHeading) * this.heavyLungeVel * dt * 5.2;
      this.playerBody.vz += Math.cos(this.pHeading) * this.heavyLungeVel * dt * 5.2;
      this.heavyLungeVel = THREE.MathUtils.damp(this.heavyLungeVel, 0, 9.5, dt);
    }

    this.playerBody.isActivelySteering = hasSteer && !this.leapImpactPending;

    if (!hasSteer && !this.leapImpactPending) {
      // Let PhysicsWorld hybrid Coulomb & viscous ground friction govern weighted stopping
      this.pSpeed = Math.hypot(this.playerBody.vx, this.playerBody.vz);
    }

    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.playerRig.contactShadow.visible = !this.inWater && !this.isFlying;

    const inCombat =
      this.comboResetTimer > 0 ||
      this.frenzyTimer > 0 ||
      this.aegisTimer > 0 ||
      this.targetDisplayTimer > 0;

    if (
      this.forgeTurntableActive &&
      this.prototypeAnim !== 'idle' &&
      this.pSpeed < 0.4 &&
      this.attackAnim <= 0 &&
      this.heavyAnim <= 0 &&
      this.whirlAnim <= 0 &&
      this.roarAnim <= 0 &&
      this.ultimateAnim <= 0
    ) {
      this.animatePrototypePreview(dt, elapsed);
    } else {
      const playerIkLocoWeight =
        this.physicsIk.ikEnabled &&
        spec.domain !== 'aquatic' &&
        !(this.isFlying && spec.domain === 'sky') &&
        this.isGrounded &&
        !this.inWater
          ? this.physicsIk.footIkWeight
          : 0;
      animateDinosaurRig(this.playerRig, {
        time: elapsed,
        speedRatio: this.pSpeed / Math.max(1, spec.baseSpeed),
        attackAnim: this.attackAnim,
        attackComboStep: Math.max(1, this.comboStep),
        heavySkillAnim: this.heavyAnim,
        tailWhipAnim: this.whirlAnim,
        dashAnim: this.dashAnim,
        ultimateAnim: this.ultimateAnim,
        flurryAnim: this.flurryAnim,
        executeAnim: this.executeAnim,
        blockAnim: this.aegisTimer > 0 ? Math.min(1, this.aegisTimer * 2.5) : 0,
        inCombat,
        hitReactAnim: this.playerHitReactAnim,
        roarAnim: this.roarAnim,
        drinkAnim: this.drinkAnim,
        inWater: this.inWater,
        isFlying: this.isFlying && spec.domain === 'sky',
        verticalSpeed: this.playerBody.vy,
        muscleSimIntensity: this.smartMaterial.muscleSimIntensity,
        ikLocomotionWeight: playerIkLocoWeight,
      });
    }

    // Kid-Friendly Island Toys & Collectibles (Bounce Mushrooms, Flower Gates, Wild Eggs, Banana Trees)
    if (this.world.bounceMushrooms && this.bounceCooldown <= 0) {
      for (let i = 0; i < this.world.bounceMushrooms.length; i++) {
        const bm = this.world.bounceMushrooms[i];
        if (
          Math.hypot(bm.x - this.px, bm.z - this.pz) < bm.radius + 0.75 &&
          Math.abs(this.py - bm.y) < 2.2
        ) {
          this.playerBody.vy = 17.5;
          this.playerBody.grounded = false;
          this.isGrounded = false;
          bm.bounceAnim = 1.0;
          this.bounceCooldown = 0.65;
          this.audio.playBounceBoing();
          this.vfx.spawnBurst({
            x: bm.x,
            y: bm.y + 0.85,
            z: bm.z,
            color: '#F472B6',
            secondaryColor: '#FDE047',
            count: 14,
            speed: 5.5,
            upwardBias: 4.5,
          });
          this.spawnFloatingText(bm.x, bm.y + 2.2, bm.z, 'BOING!!', 'crit');
          break;
        }
      }
    }

    if (this.world.flowerGates) {
      for (let i = 0; i < this.world.flowerGates.length; i++) {
        const fg = this.world.flowerGates[i];
        if (fg.cooldown > 0) {
          fg.cooldown = Math.max(0, fg.cooldown - dt);
        } else if (
          Math.hypot(fg.x - this.px, fg.z - this.pz) < 3.0 * fg.scale &&
          Math.abs(this.py - fg.y) < 3.6
        ) {
          fg.cooldown = 16;
          this.flowerSpeedTimer = 10;
          this.addDna(15);
          this.stamina = Math.min(100, this.stamina + 35);
          this.audio.playFlowerGateChime();
          this.vfx.spawnBurst({
            x: fg.x,
            y: fg.y + 1.4,
            z: fg.z,
            color: '#F472B6',
            secondaryColor: '#34D399',
            count: 16,
            speed: 5.2,
            upwardBias: 4.2,
          });
          this.spawnFloatingText(
            fg.x,
            fg.y + 2.4,
            fg.z,
            '+15 DNA · TĂNG TỐC!',
            'dna',
          );
          this.emitToast(
            'Cổng Hoa Thần Kỳ',
            'Chạy nhanh +30% trong 10 giây · +15 DNA!',
            'reward',
          );
          this.pushHudSnapshot();
        }
      }
    }

    if (this.world.wildEggs) {
      for (let i = 0; i < this.world.wildEggs.length; i++) {
        const egg = this.world.wildEggs[i];
        if (egg.collected) continue;
        if (Math.hypot(egg.x - this.px, egg.z - this.pz) < 2.6) {
          egg.collected = true;
          if (egg.mesh) egg.mesh.visible = false;
          this.collectedWildEggs = this.world.wildEggs.filter((e) => e.collected).length;
          const totalEggs = this.world.wildEggs.length;
          this.addDna(30);
          this.addGrowth(8);
          this.health = Math.min(this.maxHealth, this.health + 25);
          this.audio.playWildEggFound();
          this.vfx.spawnBurst({
            x: egg.x,
            y: egg.y + 0.8,
            z: egg.z,
            color: '#FDE047',
            secondaryColor: '#A855F7',
            count: 20,
            speed: 6.4,
            upwardBias: 4.8,
          });
          this.spawnFloatingText(
            egg.x,
            egg.y + 2.2,
            egg.z,
            `TRỨNG BÍ MẬT ${this.collectedWildEggs}/${totalEggs}!`,
            'dna',
          );
          if (this.collectedWildEggs >= totalEggs) {
            this.addDna(50);
            this.emitToast(
              `Sưu tập đủ ${totalEggs}/${totalEggs} Trứng Bí Mật!`,
              'Thưởng lớn +80 DNA · +8% Trưởng thành!',
              'reward',
            );
          } else {
            this.emitToast(
              `Tìm thấy Trứng Bí Mật (${this.collectedWildEggs}/${totalEggs})`,
              '+30 DNA · +8% Trưởng thành · +25 Máu',
              'reward',
            );
          }
          if (
            this.sniffTargetPos &&
            Math.hypot(this.sniffTargetPos.x - egg.x, this.sniffTargetPos.z - egg.z) < 3.0
          ) {
            this.sniffTargetPos = null;
            this.sniffTimer = 0;
          }
          this.coop.broadcastEvent({ kind: 'egg_found', eggIndex: egg.index });
          this.pushHudSnapshot();
        }
      }
    }

    if (this.world.bananaTreeNodes) {
      for (let i = 0; i < this.world.bananaTreeNodes.length; i++) {
        const tree = this.world.bananaTreeNodes[i];
        if (!tree.hasFruit) {
          tree.regrowTimer -= dt;
          if (tree.regrowTimer <= 0) {
            tree.hasFruit = true;
            if (tree.fruitMesh) tree.fruitMesh.visible = true;
          }
        } else if (
          ((wantsSprint && this.pSpeed > 3.5) || this.dashAnim > 0.1) &&
          Math.hypot(tree.x - this.px, tree.z - this.pz) < 2.8
        ) {
          tree.hasFruit = false;
          tree.regrowTimer = 35;
          tree.shakeTimer = 1.0;
          if (tree.fruitMesh) tree.fruitMesh.visible = false;
          const dropAng = Math.atan2(this.pz - tree.z, this.px - tree.x) + 0.5;
          const bx = tree.x + Math.cos(dropAng) * 2.2;
          const bz = tree.z + Math.sin(dropAng) * 2.2;
          const by = Math.max(WATER_LEVEL + 0.15, getTerrainHeight(bx, bz) + 0.15);
          this.world.spawnDroppedBanana?.(bx, by, bz);
          this.audio.playTreeShake();
          this.vfx.spawnBurst({
            x: tree.x,
            y: tree.y + 3.2,
            z: tree.z,
            color: '#FACC15',
            secondaryColor: '#4ADE80',
            count: 14,
            speed: 4.8,
            upwardBias: 3.0,
          });
          this.spawnFloatingText(tree.x, tree.y + 2.6, tree.z, 'CHUỐI RƠI!', 'heal');
          this.coop.broadcastEvent({ kind: 'tree_shake', treeIndex: tree.index });
        }
      }
    }

    if (this.isSleeping) {
      this.playerBody.vx = THREE.MathUtils.damp(this.playerBody.vx, 0, 14, dt);
      this.playerBody.vz = THREE.MathUtils.damp(this.playerBody.vz, 0, 14, dt);
      this.health = Math.min(this.maxHealth, this.health + dt * 7.5);
      this.stamina = Math.min(100, this.stamina + dt * 12);
      this.sleepZzzAccum += dt;
      if (this.sleepZzzAccum >= 1.35) {
        this.sleepZzzAccum = 0;
        this.spawnFloatingText(this.px, this.py + 2.0, this.pz, 'Zzz...', 'heal');
      }
    }

    const burnMult = this.isSleeping ? 0.35 : wantsSprint ? 1.4 : 1.0;
    this.hunger = Math.max(0, this.hunger - dt * 0.48 * burnMult);
    this.thirst = Math.max(0, this.thirst - dt * 0.58 * burnMult);

    if (this.peacefulMode) {
      this.hunger = Math.max(20, this.hunger);
      this.thirst = Math.max(20, this.thirst);
    }

    if (this.hunger > 35 && this.thirst > 35) {
      this.health = Math.min(this.maxHealth, this.health + dt * 1.6);
      this.addGrowth(dt * 0.34);
    } else if ((this.hunger <= 0 || this.thirst <= 0) && !this.peacefulMode) {
      this.health = Math.max(0, this.health - dt * 4.0);
    }

    if (this.peacefulMode) {
      const floorHealth = Math.min(this.maxHealth, Math.max(20, this.maxHealth * 0.25));
      if (this.health < floorHealth) {
        this.health = floorHealth;
      }
    }

    const targetFov = this.dashAnim > 0.1 ? 66 : wantsSprint ? 62 : 56;
    if (Math.abs(this.core.camera.fov - targetFov) > 0.05) {
      this.core.camera.fov = THREE.MathUtils.damp(
        this.core.camera.fov,
        targetFov,
        8,
        dt,
      );
      this.core.camera.updateProjectionMatrix();
    }

    if (this.health <= 0) {
      this.mode = 'fainted';
      this.hurtFlash = 0;
      this.emitToast(
        'You Have Fallen',
        'Rise again at your Sanctuary Nest or choose another champion.',
        'warning',
      );
      this.pushHudSnapshot();
    }
  }
