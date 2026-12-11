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
  SkillAimShape,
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

export function registerPerfBridge(this: DinoSimEngine): void {
    if (typeof window === 'undefined') return;
    window.__DINO_PERF__ = {
      getMetrics: () => this.buildPerfSnapshot(),
      getCdpSnapshot: () => this.getCdpSnapshot(),
      getAssetReport: () => this.getAssetReport(),
      setQuality: (tier: QualityTier) => this.setQualityTier(tier),
      setTextureScale: (scale: TextureScale) => this.setTextureScale(scale),
      loadZone: (zoneId: BiomeZoneId) => this.loadZone(zoneId),
      evictZone: (zoneId: BiomeZoneId) => this.evictZone(zoneId),
      loadAllZones: () => this.loadAllZones(),
      clearAssetCache: () => this.clearAssetCache(),
      runBenchmark: (durationSec = 8) => this.runBenchmark(durationSec),
      stopBenchmark: () => this.stopBenchmark(),
      teleport: (x: number, z: number) => {
        this.px = THREE.MathUtils.clamp(x, -95, 95);
        this.pz = THREE.MathUtils.clamp(z, -95, 95);
        this.py = Math.max(WATER_LEVEL - 0.5, getTerrainHeight(this.px, this.pz));
        this.playerBody.x = this.px;
        this.playerBody.y = this.py;
        this.playerBody.z = this.pz;
        this.playerBody.vx = 0;
        this.playerBody.vy = 0;
        this.playerBody.vz = 0;
        resetDinoIkState(this.playerIk);
        this.world.checkProximityZones(
          this.px,
          this.pz,
          (res) => this.onBiomeZoneLoaded(res),
          (ev) => this.onBiomeZoneEvicted(ev),
        );
      },
      spawnSpecies: (species: SpeciesId) => {
        this.selectSpecies(species);
      },
      setGrowth: (percent: number) => {
        this.growth = THREE.MathUtils.clamp(percent, 0, 100);
        this.syncPlayerStatsForGrowth(false);
        this.pushHudSnapshot();
      },
      triggerRoar: () => this.triggerRoar(),
    };
  }

export function toggleCameraMode(this: DinoSimEngine, explicit?: CameraMode): void {
    const next: CameraMode =
      explicit ?? (this.cameraMode === 'orbit' ? 'isometric' : 'orbit');
    if (this.cameraMode === next) return;
    if (this.cameraMode === 'orbit') {
      this.savedOrbitPitch = this.camPitch;
      this.savedOrbitDistance = this.camDistance;
    }
    this.cameraMode = next;
    this.isDragging = false;
    if (next === 'isometric') {
      this.camDistance = THREE.MathUtils.clamp(
        Math.max(this.camDistance, 17.5),
        12.0,
        26.0,
      );
      this.emitToast(
        'Isometric ARPG Camera',
        'Elevated Diablo view active · Click to attack/chase · [C] to switch back',
        'info',
      );
    } else {
      this.camDistance = this.savedOrbitDistance;
      this.emitToast(
        'Free-Orbit Camera',
        'Drag to rotate camera · Cursor auto-aim remains active · [C] Isometric',
        'info',
      );
    }
    this.pushHudSnapshot();
  }

export function clearAutoChase(this: DinoSimEngine): void {
    this.chaseTarget = null;
    this.chaseShrine = null;
    this.chaseLootIndex = -1;
    this.moveTargetPos = null;
  }

export function resolveCursorRay(
    this: DinoSimEngine,
    clientX: number,
    clientY: number,
    forceImmediate: boolean,
  ): void {
    const canvas = this.core.renderer.domElement;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    _mouseNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _mouseNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_mouseNdc, this.core.camera);

    const origin = _raycaster.ray.origin;
    const dir = _raycaster.ray.direction;

    // 1. Proxy sphere test against active hostile AI dinosaurs
    let bestEnemy: AiDinosaur | null = null;
    let bestEnemyT = Infinity;
    for (let i = 0; i < this.aiDinos.length; i++) {
      const d = this.aiDinos[i];
      if (d.isPackMate || d.state === 'dying') continue;
      const cx = d.x;
      const cy = d.y + 1.15 * d.scale;
      const cz = d.z;
      const radius = 1.65 * d.scale + 0.55;
      const ocx = cx - origin.x;
      const ocy = cy - origin.y;
      const ocz = cz - origin.z;
      const proj = ocx * dir.x + ocy * dir.y + ocz * dir.z;
      if (proj < 0 || proj > 95) continue;
      const perpSq =
        ocx * ocx + ocy * ocy + ocz * ocz - proj * proj;
      if (perpSq <= radius * radius && proj < bestEnemyT) {
        bestEnemyT = proj;
        bestEnemy = d;
      }
    }
    this.hoveredEnemy = bestEnemy;

    // 2. Proxy sphere test against available Primal Shrines
    let bestShrine: PrimalShrineEntity | null = null;
    if (!bestEnemy) {
      let bestT = Infinity;
      for (let i = 0; i < this.shrines.length; i++) {
        const s = this.shrines[i];
        if (s.cooldown > 0) continue;
        const ocx = s.x - origin.x;
        const ocy = s.y + 2.2 - origin.y;
        const ocz = s.z - origin.z;
        const proj = ocx * dir.x + ocy * dir.y + ocz * dir.z;
        if (proj < 0 || proj > 90) continue;
        const perpSq = ocx * ocx + ocy * ocy + ocz * ocz - proj * proj;
        if (perpSq <= 2.35 * 2.35 && proj < bestT) {
          bestT = proj;
          bestShrine = s;
        }
      }
    }
    this.hoveredShrine = bestShrine;

    // 3. Proxy sphere test against Glowing Loot Beams
    let bestLootIdx = -1;
    if (!bestEnemy && !bestShrine) {
      let bestT = Infinity;
      for (let i = 0; i < this.meatPickups.length; i++) {
        const m = this.meatPickups[i];
        const my = getTerrainHeight(m.x, m.z) + 1.2;
        const ocx = m.x - origin.x;
        const ocy = my - origin.y;
        const ocz = m.z - origin.z;
        const proj = ocx * dir.x + ocy * dir.y + ocz * dir.z;
        if (proj < 0 || proj > 85) continue;
        const perpSq = ocx * ocx + ocy * ocy + ocz * ocz - proj * proj;
        const rad = m.isEliteLoot ? 1.85 : 1.35;
        if (perpSq <= rad * rad && proj < bestT) {
          bestT = proj;
          bestLootIdx = i;
        }
      }
    }
    this.hoveredLootIndex = bestLootIdx;

    // 4. Deterministic heightfield ray march onto island terrain
    let hitFound = false;
    if (bestEnemy) {
      this.cursorWorldX = bestEnemy.x;
      this.cursorWorldY = bestEnemy.y;
      this.cursorWorldZ = bestEnemy.z;
      hitFound = true;
    } else if (bestShrine) {
      this.cursorWorldX = bestShrine.x;
      this.cursorWorldY = bestShrine.y;
      this.cursorWorldZ = bestShrine.z;
      hitFound = true;
    } else if (bestLootIdx >= 0) {
      const m = this.meatPickups[bestLootIdx];
      this.cursorWorldX = m.x;
      this.cursorWorldY = getTerrainHeight(m.x, m.z);
      this.cursorWorldZ = m.z;
      hitFound = true;
    } else {
      let prevT = 2.0;
      let prevAbove = true;
      for (let t = 2.0; t <= 115; t += 2.2) {
        _rayPt.copy(origin).addScaledVector(dir, t);
        const h = Math.max(WATER_LEVEL - 0.5, getTerrainHeight(_rayPt.x, _rayPt.z));
        const above = _rayPt.y > h;
        if (!above && prevAbove) {
          // Binary refine 5 steps for crisp ground placement
          let lo = prevT;
          let hi = t;
          for (let step = 0; step < 5; step++) {
            const mid = (lo + hi) * 0.5;
            _rayPt.copy(origin).addScaledVector(dir, mid);
            const mh = Math.max(
              WATER_LEVEL - 0.5,
              getTerrainHeight(_rayPt.x, _rayPt.z),
            );
            if (_rayPt.y > mh) lo = mid;
            else hi = mid;
          }
          _rayPt.copy(origin).addScaledVector(dir, hi);
          this.cursorWorldX = THREE.MathUtils.clamp(_rayPt.x, -ISLAND_RADIUS - 4, ISLAND_RADIUS + 4);
          this.cursorWorldZ = THREE.MathUtils.clamp(_rayPt.z, -ISLAND_RADIUS - 4, ISLAND_RADIUS + 4);
          this.cursorWorldY = Math.max(
            WATER_LEVEL - 0.45,
            getTerrainHeight(this.cursorWorldX, this.cursorWorldZ),
          );
          hitFound = true;
          break;
        }
        prevT = t;
        prevAbove = above;
      }
      // Fallback plane intersection at player Y if aiming near horizon
      if (!hitFound && Math.abs(dir.y) > 0.02) {
        const tPlane = (this.py - origin.y) / dir.y;
        if (tPlane > 1 && tPlane < 130) {
          _rayPt.copy(origin).addScaledVector(dir, tPlane);
          this.cursorWorldX = THREE.MathUtils.clamp(_rayPt.x, -ISLAND_RADIUS - 4, ISLAND_RADIUS + 4);
          this.cursorWorldZ = THREE.MathUtils.clamp(_rayPt.z, -ISLAND_RADIUS - 4, ISLAND_RADIUS + 4);
          this.cursorWorldY = Math.max(
            WATER_LEVEL - 0.45,
            getTerrainHeight(this.cursorWorldX, this.cursorWorldZ),
          );
          hitFound = true;
        }
      }
    }

    this.hasCursorHit = hitFound;

    if (forceImmediate && this.hoveredEnemy) {
      this.pushHudSnapshot();
    }
  }

  /**
   * Immediately turns the player dinosaur toward the hovered enemy or 3D ground cursor
   * before firing any attack or combat skill (Diablo ARPG responsiveness).
   */
export function faceCursorForCombat(this: DinoSimEngine, preferHoveredTarget = true): void {
    if (this.pointerOnCanvas) {
      this.resolveCursorRay(this.pointerClientX, this.pointerClientY, false);
    }

    let aimX: number | null = null;
    let aimZ: number | null = null;

    if (
      preferHoveredTarget &&
      this.hoveredEnemy &&
      this.hoveredEnemy.state !== 'dying'
    ) {
      aimX = this.hoveredEnemy.x;
      aimZ = this.hoveredEnemy.z;
    } else if (
      this.chaseTarget &&
      this.chaseTarget.state !== 'dying'
    ) {
      aimX = this.chaseTarget.x;
      aimZ = this.chaseTarget.z;
    } else if (this.hasCursorHit) {
      aimX = this.cursorWorldX;
      aimZ = this.cursorWorldZ;
    }

    if (aimX !== null && aimZ !== null) {
      const dx = aimX - this.px;
      const dz = aimZ - this.pz;
      if (dx * dx + dz * dz > 0.04) {
        this.pHeading = Math.atan2(dx, dz);
        this.playerRig.root.rotation.y = this.pHeading;
        this.combatTurnLockTimer = 0.28;
      }
    }
  }

export function getEffectiveMeleeReach(this: DinoSimEngine): number {
    const spec = SPECIES_CATALOG[this.species];
    const stage = getLifeStageForGrowth(this.growth);
    return spec.attackRange * (0.78 + stage.scaleFactor * 0.48);
  }

export function handlePrimaryCursorClick(this: DinoSimEngine, shiftStandGround: boolean): void {
    // 1. Clicking an available Primal Shrine
    if (!shiftStandGround && this.hoveredShrine && this.hoveredShrine.cooldown <= 0) {
      const dist = Math.hypot(
        this.hoveredShrine.x - this.px,
        this.hoveredShrine.z - this.pz,
      );
      if (dist <= 5.8) {
        this.clearAutoChase();
        this.activateShrine(this.hoveredShrine);
      } else {
        this.chaseTarget = null;
        this.chaseLootIndex = -1;
        this.chaseShrine = this.hoveredShrine;
      }
      return;
    }

    // 2. Clicking a glowing Loot / Elite Spoils drop
    if (
      !shiftStandGround &&
      this.hoveredLootIndex >= 0 &&
      this.hoveredLootIndex < this.meatPickups.length
    ) {
      const m = this.meatPickups[this.hoveredLootIndex];
      const dist = Math.hypot(m.x - this.px, m.z - this.pz);
      if (dist <= 5.2) {
        this.clearAutoChase();
        this.collectMeatAtIndex(this.hoveredLootIndex);
      } else {
        this.chaseTarget = null;
        this.chaseShrine = null;
        this.chaseLootIndex = this.hoveredLootIndex;
      }
      return;
    }

    // 3. Clicking an enemy dinosaur — strike if in range, else Click-to-Chase!
    if (this.hoveredEnemy && this.hoveredEnemy.state !== 'dying') {
      const target = this.hoveredEnemy;
      const dist = Math.hypot(target.x - this.px, target.z - this.pz);
      const reach = this.getEffectiveMeleeReach() + target.scale * 1.3;
      if (shiftStandGround || dist <= reach) {
        this.clearAutoChase();
        this.pHeading = Math.atan2(target.x - this.px, target.z - this.pz);
        this.playerRig.root.rotation.y = this.pHeading;
        this.combatTurnLockTimer = 0.28;
        this.triggerAttack();
      } else {
        this.chaseShrine = null;
        this.chaseLootIndex = -1;
        this.chaseTarget = target;
        this.lastHitTarget = target;
        this.targetDisplayTimer = 5.0;
        this.pushHudSnapshot();
      }
      return;
    }

    // 4. Neutral ground click — auto-turn to cursor and swing immediately
    this.clearAutoChase();
    this.triggerAttack();
  }

export function triggerVerticalAscend(this: DinoSimEngine): void {
    if (this.mode !== 'playing') return;
    const spec = SPECIES_CATALOG[this.species];
    if (spec.domain === 'sky') {
      if (!this.isFlying) {
        this.isFlying = true;
        this.targetFlightAltitude = 7.5;
        this.playerBody.isFlying = true;
        this.playerBody.vy = Math.max(this.playerBody.vy, 7.2);
        this.vfx.spawnShockwave({
          x: this.px,
          y: this.py + 0.15,
          z: this.pz,
          color: '#38BDF8',
          startScale: 0.7,
          endScale: 5.4,
          duration: 0.4,
        });
        this.audio.playDash();
        this.spawnFloatingText(
          this.px,
          this.py + 2.4,
          this.pz,
          'SKY TAKEOFF!',
          'dodge',
          'ALTITUDE +7.5m',
        );
      } else {
        this.targetFlightAltitude = Math.min(22, this.targetFlightAltitude + 3.2);
        this.playerBody.vy = Math.max(this.playerBody.vy, 5.2);
        this.audio.playDash();
      }
      this.pushHudSnapshot();
    } else if (spec.domain === 'aquatic') {
      if (this.inWater) {
        const wasDeep = this.targetSwimDepth > 0.6;
        this.targetSwimDepth = Math.max(0, this.targetSwimDepth - 2.4);
        if (this.targetSwimDepth <= 0.2) {
          this.targetSwimDepth = 0;
          this.playerBody.vy = Math.max(this.playerBody.vy, wasDeep ? 7.8 : 5.5);
          this.world.addWaterRipple(this.px, this.pz, 0.38, 12.5);
          this.vfx.spawnBurst({
            x: this.px,
            y: WATER_LEVEL + 0.2,
            z: this.pz,
            color: '#38BDF8',
            secondaryColor: '#E0F2FE',
            count: 16,
            speed: 6.2,
            upwardBias: 6.5,
            size: 1.05,
          });
          this.audio.playFootstep(1.1, true);
          this.spawnFloatingText(
            this.px,
            WATER_LEVEL + 2.0,
            this.pz,
            'SURFACE BREACH!',
            'dodge',
          );
        }
        this.pushHudSnapshot();
      } else {
        this.triggerDash();
      }
    } else {
      this.triggerDash();
    }
  }

export function triggerVerticalDescend(this: DinoSimEngine): void {
    if (this.mode !== 'playing') return;
    const spec = SPECIES_CATALOG[this.species];
    if (spec.domain === 'sky') {
      if (this.isFlying) {
        this.targetFlightAltitude = Math.max(0, this.targetFlightAltitude - 3.6);
        this.playerBody.vy = Math.min(this.playerBody.vy, -5.5);
        if (this.targetFlightAltitude <= 2.0) {
          this.isFlying = false;
          this.targetFlightAltitude = 0;
          this.playerBody.isFlying = false;
          this.playerBody.targetVerticalY = undefined;
          this.spawnFloatingText(
            this.px,
            this.py + 2.1,
            this.pz,
            'TOUCHDOWN',
            'dodge',
          );
        }
        this.pushHudSnapshot();
      }
    } else if (spec.domain === 'aquatic') {
      if (this.inWater) {
        this.targetSwimDepth = Math.min(6.4, Math.max(1.8, this.targetSwimDepth + 1.8));
        this.playerBody.isAquaticDiving = true;
        this.world.addWaterRipple(this.px, this.pz, 0.25, 9.5);
        this.audio.playFootstep(0.85, true);
        this.spawnFloatingText(
          this.px,
          this.py + 1.8,
          this.pz,
          `SUBMERGE -${this.targetSwimDepth.toFixed(1)}m`,
          'dodge',
        );
        this.pushHudSnapshot();
      }
    }
  }

export function toggleFlightOrSubmerge(this: DinoSimEngine): void {
    if (this.mode !== 'playing') return;
    const spec = SPECIES_CATALOG[this.species];
    if (spec.domain === 'sky') {
      if (!this.isFlying) {
        this.triggerVerticalAscend();
      } else {
        this.isFlying = false;
        this.targetFlightAltitude = 0;
        this.playerBody.isFlying = false;
        this.playerBody.targetVerticalY = undefined;
        this.spawnFloatingText(this.px, this.py + 2.2, this.pz, 'LANDING', 'dodge');
        this.pushHudSnapshot();
      }
    } else if (spec.domain === 'aquatic') {
      if (this.inWater) {
        if (this.targetSwimDepth < 1.2) {
          this.triggerVerticalDescend();
        } else {
          this.targetSwimDepth = 0;
          this.triggerVerticalAscend();
        }
      } else {
        this.emitToast(
          'Enter Lagoon or Ocean Waters',
          'Swim into the Central Lagoon or Golden Coast to submerge in 3D depth.',
          'info',
        );
      }
    }
  }

export function setTouchVerticalInput(this: DinoSimEngine, dir: -1 | 0 | 1): void {
    this.touchVerticalDir = dir;
    if (dir > 0) {
      const spec = SPECIES_CATALOG[this.species];
      if (spec.domain === 'sky' && !this.isFlying) {
        this.triggerVerticalAscend();
      }
    }
  }

export function setDesktopControlScheme(
    this: DinoSimEngine,
    scheme: DesktopControlScheme,
  ): void {
    if (this.desktopControlScheme === scheme) return;
    this.desktopControlScheme = scheme;
    this.progress.desktopControlScheme = scheme;
    this.moveTargetPos = null;
    saveProgress(this.progress);
    this.emitToast(
      scheme === 'moba_qwer'
        ? 'LoL MOBA Controls Active'
        : 'WASD Action Controls Active',
      scheme === 'moba_qwer'
        ? 'Q/W/E/R Skills · D/F Spells · Right-Click Move'
        : 'WASD Move · 1/2/3/4 Skills · Space Dash · Q Heal',
      'info',
    );
    this.pushHudSnapshot();
  }

export function setActiveUltimate(
    this: DinoSimEngine,
    id: UltimateSkillId,
  ): void {
    this.activeUltimateId = id;
    this.progress.activeUltimateId = id;
    saveProgress(this.progress);
    this.pushHudSnapshot();
  }

export function getEffectiveUltimateId(this: DinoSimEngine): UltimateSkillId {
    const unlocked: UltimateSkillId[] = [];
    if ((this.skillRanks.cataclysm_leap ?? 0) > 0) unlocked.push('cataclysm_leap');
    if ((this.skillRanks.ferocity_barrage ?? 0) > 0) unlocked.push('ferocity_barrage');
    if ((this.skillRanks.bastion_aegis ?? 0) > 0) unlocked.push('bastion_aegis');

    if (unlocked.includes(this.activeUltimateId)) {
      return this.activeUltimateId;
    }
    if (unlocked.length > 0) {
      return unlocked[0];
    }
    if (this.physicsIk.wuxiaCombatEnabled) {
      return 'bastion_aegis';
    }
    return this.activeUltimateId;
  }

export function faceNearestEnemyForAutoAim(
    this: DinoSimEngine,
    maxRange: number,
  ): AiDinosaur | null {
    // Prefer currently locked chase/last-hit target if still close, else closest hostile dinosaur
    let best: AiDinosaur | null = null;
    let bestScore = Infinity;

    for (let i = 0; i < this.aiDinos.length; i++) {
      const d = this.aiDinos[i];
      if (d.isPackMate || d.state === 'dying' || d.health <= 0) continue;
      const dist = Math.hypot(d.x - this.px, d.z - this.pz);
      if (dist > maxRange + d.scale * 1.4) continue;
      const lockedBonus =
        d === this.chaseTarget || d === this.lastHitTarget ? 0.72 : 1.0;
      const eliteBonus = d.isElite ? 0.88 : 1.0;
      const score = dist * lockedBonus * eliteBonus;
      if (score < bestScore) {
        bestScore = score;
        best = d;
      }
    }

    if (best) {
      const dx = best.x - this.px;
      const dz = best.z - this.pz;
      if (dx * dx + dz * dz > 0.04) {
        this.pHeading = Math.atan2(dx, dz);
        this.playerRig.root.rotation.y = this.pHeading;
        this.combatTurnLockTimer = 0.3;
      }
      this.lastHitTarget = best;
      this.targetDisplayTimer = 5.0;
    }
    return best;
  }

export function beginOrUpdateSkillAim(
    this: DinoSimEngine,
    skillId: AimableSkillId,
    stickX: number,
    stickY: number,
    cancelled: boolean,
  ): void {
    if (this.mode !== 'playing') {
      this.activeSkillAim = null;
      return;
    }

    const spec = SPECIES_CATALOG[this.species];
    const stage = getLifeStageForGrowth(this.growth);
    const aoeMult = this.getAoeMult();
    const ultId = this.getEffectiveUltimateId();

    let shape: SkillAimShape = 'cone';
    let range = (spec.attackRange + 3.4) * (0.85 + stage.scaleFactor * 0.4);
    let radius = (spec.attackRange + 2.2) * (0.85 + stage.scaleFactor * 0.4) * aoeMult;

    if (skillId === 'heavy') {
      shape = 'cone';
      range = (spec.attackRange + 4.4) * (0.85 + stage.scaleFactor * 0.35);
      radius = (spec.attackRange + 2.4) * aoeMult;
    } else if (skillId === 'whirl') {
      shape = 'aoe';
      radius = (spec.attackRange + 1.8) * (0.85 + stage.scaleFactor * 0.4) * aoeMult;
      range = radius;
    } else if (skillId === 'roar') {
      shape = 'aoe';
      radius = 11.0;
      range = 11.0;
    } else if (skillId === 'dash') {
      shape = 'dash';
      range = Math.max(7.2, spec.baseSpeed * 0.72);
      radius = 1.6;
    } else if (skillId === 'ultimate') {
      if (ultId === 'cataclysm_leap') {
        shape = 'leap';
        range = 14.5;
        radius = 4.6 * aoeMult;
      } else if (ultId === 'ferocity_barrage') {
        shape = 'cone';
        range = (spec.attackRange + 3.6) * (0.85 + stage.scaleFactor * 0.4);
        radius = 3.2;
      } else {
        shape = 'aoe';
        radius = (spec.attackRange + 3.6) * aoeMult;
        range = radius;
      }
    }

    const mag = Math.hypot(stickX, stickY);
    let dirX = Math.sin(this.pHeading);
    let dirZ = Math.cos(this.pHeading);
    let distanceNorm = 0.62;

    if (mag > 0.08) {
      // Map screen-space right-thumb drag into camera-relative world plane
      _forward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
      _right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
      _moveDir
        .set(0, 0, 0)
        .addScaledVector(_forward, stickY)
        .addScaledVector(_right, stickX);
      const len = _moveDir.length();
      if (len > 0.001) {
        dirX = _moveDir.x / len;
        dirZ = _moveDir.z / len;
      }
      distanceNorm = THREE.MathUtils.clamp(mag, 0.18, 1.0);
    } else {
      // No thumb deflection yet: preview auto-aim direction toward nearest enemy if present
      let nearest: AiDinosaur | null = null;
      let nearestDist = range + 4;
      for (let i = 0; i < this.aiDinos.length; i++) {
        const d = this.aiDinos[i];
        if (d.isPackMate || d.state === 'dying' || d.health <= 0) continue;
        const dist = Math.hypot(d.x - this.px, d.z - this.pz);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearest = d;
        }
      }
      if (nearest && nearestDist > 0.2) {
        dirX = (nearest.x - this.px) / nearestDist;
        dirZ = (nearest.z - this.pz) / nearestDist;
        distanceNorm = THREE.MathUtils.clamp(nearestDist / Math.max(1, range), 0.2, 1.0);
      }
    }

    this.activeSkillAim = {
      skillId,
      shape,
      dirX,
      dirZ,
      distanceNorm,
      range,
      radius,
      cancelled,
    };
  }

export function clearSkillAim(this: DinoSimEngine): void {
    this.activeSkillAim = null;
    this.skillAimIndicator.group.visible = false;
  }

export function handleMobaMoveClick(this: DinoSimEngine): void {
    if (this.mode !== 'playing') return;

    // 1. Right-click on available Shrine -> walk over and activate
    if (this.hoveredShrine && this.hoveredShrine.cooldown <= 0) {
      const dist = Math.hypot(
        this.hoveredShrine.x - this.px,
        this.hoveredShrine.z - this.pz,
      );
      if (dist <= 5.8) {
        this.clearAutoChase();
        this.activateShrine(this.hoveredShrine);
      } else {
        this.clearAutoChase();
        this.chaseShrine = this.hoveredShrine;
      }
      return;
    }

    // 2. Right-click on Loot spoils -> walk over and feast
    if (
      this.hoveredLootIndex >= 0 &&
      this.hoveredLootIndex < this.meatPickups.length
    ) {
      const m = this.meatPickups[this.hoveredLootIndex];
      const dist = Math.hypot(m.x - this.px, m.z - this.pz);
      if (dist <= 5.2) {
        this.clearAutoChase();
        this.collectMeatAtIndex(this.hoveredLootIndex);
      } else {
        this.clearAutoChase();
        this.chaseLootIndex = this.hoveredLootIndex;
      }
      return;
    }

    // 3. Right-click on enemy -> LoL-style move-and-attack target!
    if (this.hoveredEnemy && this.hoveredEnemy.state !== 'dying') {
      const target = this.hoveredEnemy;
      const dist = Math.hypot(target.x - this.px, target.z - this.pz);
      const reach = this.getEffectiveMeleeReach() + target.scale * 1.3;
      if (dist <= reach) {
        this.clearAutoChase();
        this.pHeading = Math.atan2(target.x - this.px, target.z - this.pz);
        this.playerRig.root.rotation.y = this.pHeading;
        this.combatTurnLockTimer = 0.28;
        this.triggerAttack();
      } else {
        this.clearAutoChase();
        this.chaseTarget = target;
        this.lastHitTarget = target;
        this.targetDisplayTimer = 5.0;
        this.pushHudSnapshot();
      }
      return;
    }

    // 4. Right-click on terrain -> smooth LoL click-to-move waypoint!
    if (this.hasCursorHit) {
      this.chaseTarget = null;
      this.chaseShrine = null;
      this.chaseLootIndex = -1;
      this.moveTargetPos = {
        x: THREE.MathUtils.clamp(this.cursorWorldX, -ISLAND_RADIUS + 2, ISLAND_RADIUS - 2),
        z: THREE.MathUtils.clamp(this.cursorWorldZ, -ISLAND_RADIUS + 2, ISLAND_RADIUS - 2),
      };
    }
  }


