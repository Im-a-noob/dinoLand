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
  findNavPath,
  FoliageContactActor,
  getActiveIslandLayout,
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
  ZoneEvictResult,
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

export function onBiomeZoneLoaded(this: DinoSimEngine, result: ZoneLoadResult, showToast = true): void {
    this.spawnZoneEcosystem(result.zoneId);
    if (showToast && !this.benchmarkRunning) {
      const statuses = this.world.getZoneStatuses(
        this.px,
        this.pz,
        this.computeDinoCountsByZone(),
      );
      const info = statuses.find((z) => z.id === result.zoneId);
      this.emitToast(
        `Region Discovered: ${info?.label ?? result.zoneId}`,
        `${result.propCount} props streamed in ${result.loadTimeMs}ms`,
        'info',
      );
    }
  }

export function onBiomeZoneEvicted(
    this: DinoSimEngine,
    result: ZoneEvictResult,
  ): void {
    if (!result.evictedNow) return;
    let removedCount = 0;
    for (let i = this.aiDinos.length - 1; i >= 0; i--) {
      const d = this.aiDinos[i];
      if (d.homeZone !== result.zoneId) continue;
      if (d.isPackMate) continue;
      // Preserve active combat / hovered / chased targets so fights never vanish mid-swing
      if (
        d === this.lastHitTarget ||
        d === this.chaseTarget ||
        d === this.hoveredEnemy
      ) {
        continue;
      }
      if (d.ragdoll) {
        d.ragdoll.active = false;
        d.ragdoll = null;
      }
      this.core.scene.remove(d.rig.root);
      d.rig.dispose();
      this.aiDinos.splice(i, 1);
      removedCount++;
    }
    this.spawnedZones.delete(result.zoneId);
    if (removedCount > 0 || result.reclaimedProps > 0) {
      this.pushHudSnapshot();
    }
  }

export function spawnZoneEcosystem(this: DinoSimEngine, zoneId: BiomeZoneId): void {
    if (this.spawnedZones.has(zoneId)) return;
    this.spawnedZones.add(zoneId);
    const plan = ZONE_ECOSYSTEM_PLAN[zoneId];
    if (!plan) return;
    plan.forEach(({ species, count }) => {
      for (let i = 0; i < count; i++) {
        const forceElite =
          (zoneId === 'basalt_ridge' &&
            (species === 'trex' || species === 'quetzalcoatlus') &&
            i === 0) ||
          (zoneId === 'lagoon_basin' &&
            (species === 'spinosaurus' || species === 'mosasaurus') &&
            i === 0);
        this.spawnAiDino(species, false, 0, undefined, zoneId, forceElite);
      }
    });
  }

export function computeDinoCountsByZone(this: DinoSimEngine): Record<BiomeZoneId, number> {
    const counts: Record<BiomeZoneId, number> = {
      core_valley: 0,
      lagoon_basin: 0,
      basalt_ridge: 0,
      mossy_bluffs: 0,
      golden_coast: 0,
    };
    for (let i = 0; i < this.aiDinos.length; i++) {
      const z = this.aiDinos[i].homeZone;
      counts[z] = (counts[z] ?? 0) + 1;
    }
    return counts;
  }

export function rebuildPlayerRig(this: DinoSimEngine): void {
    this.core.scene.remove(this.playerRig.root);
    this.playerRig.dispose();
    this.playerRig = createDinosaurRig(
      this.species,
      getSkinById(this.skinId),
      this.core.getActiveAnisotropy(),
      this.core.getShadowsEnabled(),
      this.smartMaterial,
    );
    this.playerRig.root.position.set(this.px, this.py, this.pz);
    this.playerRig.root.rotation.y = this.pHeading;
    this.playerRig.root.add(this.aegisMesh);
    this.core.scene.add(this.playerRig.root);

    this.playerIk = createDinoIkState(this.playerRig);
    this.playerBody.mass = this.playerRig.ikMetrics.bodyMass;
    this.playerBody.invMass = 1 / this.playerBody.mass;
    this.playerBody.buoyancyFactor = this.playerRig.ikMetrics.buoyancyFactor;
    this.playerBody.height = this.playerRig.baseBodyY * 1.45;
  }

export function syncPlayerStatsForGrowth(this: DinoSimEngine, refillHealth: boolean): void {
    const spec = SPECIES_CATALOG[this.species];
    const stage = getLifeStageForGrowth(this.growth);
    const growthT = this.growth / 100;
    const visualScale =
      this.mode === 'menu'
        ? spec.adultScale * 0.86
        : THREE.MathUtils.lerp(spec.baseScale, spec.adultScale, growthT);

    this.playerRig.root.scale.setScalar(visualScale);
    this.playerBody.radius = Math.max(0.65, 0.85 * visualScale);
    this.playerBody.height = Math.max(1.2, this.playerRig.baseBodyY * 1.45 * visualScale);
    this.playerBody.mass = Math.max(1.0, this.playerRig.ikMetrics.bodyMass * visualScale);
    this.playerBody.invMass = 1 / this.playerBody.mass;

    const scaleHpBonus = 1 + this.skillRanks.bastion_scales * 0.15;
    const newMaxHp = Math.round(
      spec.maxHealth * stage.healthMultiplier * scaleHpBonus,
    );
    if (refillHealth) {
      this.maxHealth = newMaxHp;
      this.health = newMaxHp;
    } else {
      const ratio = this.maxHealth > 0 ? this.health / this.maxHealth : 1;
      this.maxHealth = newMaxHp;
      this.health = Math.min(
        newMaxHp,
        Math.max(1, Math.round(ratio * newMaxHp)),
      );
    }

    if (stage.id !== this.lastStageId && this.mode === 'playing') {
      this.lastStageId = stage.id;
      this.audio.playChime('evolve');
      this.addDna(35);
      this.vfx.spawnShockwave({
        x: this.px,
        y: this.py,
        z: this.pz,
        color: '#F59E0B',
        startScale: 1.0,
        endScale: 10,
        duration: 0.7,
      });
      this.emitToast(
        `Ascended: ${stage.label}`,
        `Max Health ${this.maxHealth} · +35 DNA`,
        'reward',
      );
    }

    if (this.growth > (this.progress.bestGrowthBySpecies[this.species] ?? 0)) {
      this.progress.bestGrowthBySpecies[this.species] = Math.round(this.growth);
    }

    this.advanceQuest('stage_juvenile', Math.floor(this.growth), true);
    this.advanceQuest('stage_adult', Math.floor(this.growth), true);
  }

export function addGrowth(this: DinoSimEngine, amount: number): void {
    if (this.growth >= 100) return;
    this.growth = Math.min(100, this.growth + amount);
    const milestone = Math.floor(this.growth / 20);
    if (milestone > this.growthMilestonesAwarded && this.mode === 'playing') {
      const gained = milestone - this.growthMilestonesAwarded;
      this.growthMilestonesAwarded = milestone;
      for (let m = 0; m < gained; m++) {
        this.awardSkillPoint(`Growth ${milestone * 20}%`);
      }
    }
    this.syncPlayerStatsForGrowth(false);
    saveProgress(this.progress);
  }

export function addDna(this: DinoSimEngine, amount: number): void {
    this.dna += amount;
    this.progress.dna = this.dna;
    saveProgress(this.progress);
  }

export function tryForageNearestBerry(this: DinoSimEngine): boolean {
    let bestIdx = -1;
    let bestDist = 4.2;
    for (let i = 0; i < this.world.berryNodes.length; i++) {
      const node = this.world.berryNodes[i];
      if (!node.available) continue;
      const d = Math.hypot(node.x - this.px, node.z - this.pz);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return false;
    const node = this.world.berryNodes[bestIdx];
    node.available = false;
    node.regrowTimer = 38;
    this.world.updateBerryInstance(node);

    const isHerb = SPECIES_CATALOG[this.species].diet === 'herbivore';
    this.hunger = Math.min(100, this.hunger + (isHerb ? 30 : 18));
    this.thirst = Math.min(100, this.thirst + 6);
    this.health = Math.min(this.maxHealth, this.health + 12);
    this.drinkAnim = 0.65;
    this.addGrowth(isHerb ? 9.5 : 5.5);
    this.addDna(12);
    this.audio.playEat();
    this.advanceQuest('eat', 1);
    this.spawnFloatingText(this.px, this.py + 2.2, this.pz, '+12 DNA', 'dna');
    this.emitToast(
      'Foraged Crimson Berries',
      `+${isHerb ? 30 : 18} Hunger · +12 DNA`,
      'reward',
    );
    return true;
  }

export function triggerAiDeath(this: DinoSimEngine, target: AiDinosaur): void {
    if (target.state === 'dying') return;
    target.state = 'dying';
    target.speed = 0;
    if (target.telegraphRing) target.telegraphRing.visible = false;
    if (target.eliteAura) target.eliteAura.visible = false;

    if (this.physicsIk.ragdollEnabled) {
      target.deathTimer = 2.6;
      const rd = createRagdollForRig(
        this.nextRagdollId++,
        target.rig,
        target.scale,
        target.body.vx,
        Math.max(2.2, target.body.vy),
        target.body.vz,
        target.lastHitVx * 0.65,
        Math.max(3.5, target.lastHitVy * 0.6),
        target.lastHitVz * 0.65,
        2.65,
        false,
      );
      target.ragdoll = rd;
      this.physicsWorld.addRagdoll(rd);
    } else {
      target.deathTimer = 0.78;
      target.ragdoll = null;
    }

    // Kill Streak / Massacre logic
    this.totalKills++;
    if (target.isElite) this.eliteKills++;
    this.killStreak = this.killStreakTimer > 0 ? this.killStreak + 1 : 1;
    this.killStreakTimer = STREAK_WINDOW;

    // Drop Meat + Diablo III Vertical Loot Beam
    const meatY = getTerrainHeight(target.x, target.z);
    const meat = createMeatMesh(
      this.core.getShadowsEnabled(),
      this.core.getActiveAnisotropy(),
    );
    meat.position.set(target.x, meatY, target.z);
    this.core.scene.add(meat);

    const beam = createLootBeam(target.isElite);
    beam.position.set(target.x, meatY, target.z);
    this.core.scene.add(beam);

    this.meatPickups.push({
      mesh: meat,
      beam,
      x: target.x,
      z: target.z,
      age: 0,
      isEliteLoot: target.isElite,
    });

    const streakBonus = this.killStreak > 1 ? this.killStreak * 8 : 0;
    const dnaReward = (target.isElite ? 65 : 25) + streakBonus;
    this.addDna(dnaReward);
    this.addGrowth(target.isElite ? 12 : 6.5);
    this.gainFury(target.isElite ? 35 : 18);
    this.advanceQuest('hunt_rival', 1);

    // Ferocity Capstone: 12% Max HP Heal on Kill
    if (this.skillRanks.ferocity_executioner > 0) {
      const heal = Math.round(this.maxHealth * 0.12);
      this.health = Math.min(this.maxHealth, this.health + heal);
      this.spawnFloatingText(this.px, this.py + 2.2, this.pz, `+${heal} HP`, 'heal');
    }

    // Clear chase lock if target died
    if (this.chaseTarget === target) this.chaseTarget = null;
    if (this.hoveredEnemy === target) this.hoveredEnemy = null;

    // Molten Elite Death Explosion Telegraph (2.1s warning ring!)
    if (target.isElite && target.elementalAffixes.includes('molten')) {
      this.hazardSystem.spawn({
        kind: 'molten_bomb',
        x: target.x,
        y: meatY,
        z: target.z,
        radius: 5.4,
        duration: 2.1,
        damage: Math.round(SPECIES_CATALOG[target.species].attackDamage * 0.95),
      });
      this.spawnFloatingText(
        target.x,
        target.y + 3.6,
        target.z,
        'MOLTEN EXPLOSION!',
        'heavy',
        'EVADE!',
      );
    }

    // Nephalem Glory Gold Orbs on Elite kills & every 3rd kill streak!
    if (target.isElite) {
      this.spawnGloryOrb(target.x, meatY, target.z);
      this.spawnGloryOrb(target.x + 0.8, meatY, target.z - 0.6);
    } else if (this.killStreak > 0 && this.killStreak % 3 === 0) {
      this.spawnGloryOrb(target.x, meatY, target.z);
    }

    // Skill Point Progression: +1 per Elite Kill, +1 every 3 Total Kills
    if (target.isElite) {
      this.awardSkillPoint('Elite Vanquished');
    } else if (this.totalKills > 0 && this.totalKills % 3 === 0) {
      this.awardSkillPoint(`${this.totalKills} Rivals Slain`);
    }

    this.vfx.spawnShockwave({
      x: target.x,
      y: meatY,
      z: target.z,
      color: target.isElite ? '#FBBF24' : '#DC2626',
      startScale: 0.8,
      endScale: target.isElite ? 8.5 : 5.2,
      duration: 0.55,
    });
    this.audio.playLegendaryDrop(target.isElite);

    const label = target.isElite
      ? `${target.eliteTitle} ${SPECIES_CATALOG[target.species].name}`
      : SPECIES_CATALOG[target.species].name;

    this.spawnFloatingText(
      target.x,
      target.y + 3.0,
      target.z,
      `+${dnaReward} DNA`,
      'dna',
      target.isElite ? 'ELITE SLAIN' : undefined,
    );

    this.emitToast(
      target.isElite ? `Elite Slain: ${label}` : `Slain: ${label}`,
      `Walk over or click glowing spoils · +${dnaReward} DNA`,
      'reward',
    );
  }

export function finalizeDeadAiDino(this: DinoSimEngine, target: AiDinosaur, index: number): void {
    if (target.ragdoll) {
      target.ragdoll.active = false;
      target.ragdoll = null;
    }
    this.core.scene.remove(target.rig.root);
    target.rig.dispose();
    this.aiDinos.splice(index, 1);

    if (this.lastHitTarget === target) {
      this.lastHitTarget = null;
    }

    // Schedule ecosystem replacement inside the same zone
    if (!target.isPackMate) {
      this.spawnAiDino(target.species, false, 0, undefined, target.homeZone);
    }
  }

export function spawnAiDino(
    this: DinoSimEngine,
    species: SpeciesId,
    isPackMate: boolean,
    packSlot: number,
    spawnPos?: { x: number; z: number },
    homeZone: BiomeZoneId = 'core_valley',
    forceElite = false,
  ): void {
    const zCfg = ZONE_CENTERS[homeZone];
    let sx = spawnPos?.x ?? zCfg.x;
    let sz = spawnPos?.z ?? zCfg.z;

    const isElite = !isPackMate && (forceElite || Math.random() < 0.28);
    const spec = SPECIES_CATALOG[species];

    if (!spawnPos) {
      if (spec.domain === 'aquatic') {
        // Spawn aquatic predators inside Central Lagoon basin or Golden Coast waters
        for (let attempt = 0; attempt < 45; attempt++) {
          const a = Math.random() * Math.PI * 2;
          const cx =
            homeZone === 'golden_coast'
              ? Math.cos(a) * (158 + Math.random() * 34)
              : LAGOON_CENTER.x + Math.cos(a) * (6 + Math.random() * 28);
          const cz =
            homeZone === 'golden_coast'
              ? Math.sin(a) * (158 + Math.random() * 34)
              : LAGOON_CENTER.z + Math.sin(a) * (6 + Math.random() * 28);
          const h = getTerrainHeight(cx, cz);
          if (
            h < WATER_LEVEL - 0.8 &&
            Math.hypot(cx - this.px, cz - this.pz) > 14
          ) {
            sx = cx;
            sz = cz;
            break;
          }
        }
      } else {
        for (let attempt = 0; attempt < 40; attempt++) {
          const a = Math.random() * Math.PI * 2;
          const cx =
            homeZone === 'golden_coast'
              ? Math.cos(a) * (142 + Math.random() * 36)
              : zCfg.x + Math.cos(a) * (14 + Math.random() * zCfg.spread);
          const cz =
            homeZone === 'golden_coast'
              ? Math.sin(a) * (142 + Math.random() * 36)
              : zCfg.z + Math.sin(a) * (14 + Math.random() * zCfg.spread);
          const h = getTerrainHeight(cx, cz);
          const minPlayerGap = homeZone === 'core_valley' ? 16 : 22;
          if (
            (spec.domain === 'sky' || h > 0.5) &&
            Math.hypot(cx, cz) < ISLAND_RADIUS - 6 &&
            Math.hypot(cx - this.px, cz - this.pz) > minPlayerGap
          ) {
            sx = cx;
            sz = cz;
            break;
          }
        }
      }
    }
    const skin = isPackMate
      ? getSkinById(this.skinId)
      : isElite
        ? SKIN_CATALOG[4] // Obsidian Alpha dark-gold scales for Elites!
        : SKIN_CATALOG[Math.floor(Math.random() * 4)];
    const spawnBiomeId = biomeNameToSmartId(getBiomeAt(sx, sz));
    const aiSmartCfg: SmartMaterialConfig = isPackMate
      ? { ...this.smartMaterial, inspectMode: 'final', showSkeleton: false }
      : isElite
        ? {
            ...createDefaultSmartMaterial(species),
            ecologyPreset: 'obsidian_construct',
            activeBiome: 'obsidian_construct',
            autoBiomeSync: false,
            dirtIntensity: 0.48,
            mossIntensity: 0.34,
            erosionIntensity: 0.85,
            wearIntensity: 0.72,
            aoStrength: 0.82,
            showSkeleton: false,
          }
        : {
            ...createDefaultSmartMaterial(species),
            activeBiome: spawnBiomeId,
            autoBiomeSync: false,
            showSkeleton: false,
          };
    const rig = createDinosaurRig(
      species,
      skin,
      this.core.getActiveAnisotropy(),
      this.core.getShadowsEnabled(),
      aiSmartCfg,
      false,
    );

    const baseScale = isPackMate
      ? spec.baseScale * 1.15
      : THREE.MathUtils.lerp(
          spec.baseScale * 1.15,
          spec.adultScale * 0.96,
          Math.random(),
        );
    const scale = isElite ? baseScale * 1.16 : baseScale;
    rig.root.scale.setScalar(scale);

    let eliteAura: THREE.Mesh | undefined;
    if (isElite) {
      eliteAura = createEliteAuraRing();
      rig.root.add(eliteAura);
    }
    let telegraphRing: THREE.Mesh | undefined;
    if (!isPackMate) {
      telegraphRing = createTelegraphRing();
      rig.root.add(telegraphRing);
    }

    const groundH = getTerrainHeight(sx, sz);
    const inWater = spec.domain !== 'sky' && groundH < WATER_LEVEL - 0.35;
    const sy =
      spec.domain === 'sky'
        ? Math.max(WATER_LEVEL, groundH) + 6.5 + Math.random() * 5.0
        : spec.domain === 'aquatic' && inWater
          ? Math.max(groundH + 0.35, WATER_LEVEL - 0.9 - Math.random() * 2.2)
          : Math.max(WATER_LEVEL - 0.5, groundH);
    rig.root.position.set(sx, sy, sz);
    const heading = Math.random() * Math.PI * 2;
    rig.root.rotation.y = heading;
    this.core.scene.add(rig.root);

    const maxHp = Math.round(
      spec.maxHealth * (isPackMate ? 0.9 : isElite ? 1.48 : 0.72),
    );
    const eliteTitle = isElite
      ? ELITE_TITLES[Math.floor(Math.random() * ELITE_TITLES.length)]
      : undefined;
    const elementalAffixes: EliteAffixKind[] = [];
    const affixes: string[] = [];
    if (isElite) {
      const shuffled = [...ELEMENTAL_AFFIX_POOL].sort(() => Math.random() - 0.5);
      const count = Math.random() < 0.65 ? 2 : 1;
      for (let k = 0; k < count; k++) {
        elementalAffixes.push(shuffled[k]);
        affixes.push(AFFIX_DISPLAY_LABEL[shuffled[k]]);
      }
    }

    const zoneLevel =
      homeZone === 'core_valley'
        ? 1
        : homeZone === 'lagoon_basin'
          ? 3
          : homeZone === 'mossy_bluffs'
            ? 4
            : homeZone === 'golden_coast'
              ? 5
              : 7;

    this.aiDinos.push({
      id: this.nextAiId++,
      species,
      rig,
      x: sx,
      y: sy,
      z: sz,
      heading,
      speed: 0,
      scale,
      health: maxHp,
      maxHealth: maxHp,
      level: zoneLevel + (isElite ? 2 : 0),
      isElite,
      eliteTitle,
      affixes,
      elementalAffixes,
      moltenTrailTimer: 1.0,
      frozenCastTimer: 3.5 + Math.random() * 2.0,
      electrifiedCd: 0,
      droppedHalfHpOrb: false,
      eliteAura,
      telegraphRing,
      state: isPackMate ? 'follow_pack' : 'wander',
      stateTimer: 3 + Math.random() * 4,
      windupTimer: 0,
      windupDuration: isElite ? 0.48 : 0.44,
      targetX: sx,
      targetZ: sz,
      attackCooldown: 0,
      attackAnim: 0,
      roarAnim: 0,
      hitReactAnim: 0,
      stunTimer: 0,
      bleedTimer: 0,
      bleedTickAccum: 0,
      bleedDps: 0,
      deathTimer: 0,
      kbX: 0,
      kbZ: 0,
      isPackMate,
      packSlot,
      homeX: sx,
      homeZ: sz,
      homeZone,
      inWater,
      animOffset: Math.random() * 12,
      body: Object.assign(
        createRigidBody({
          x: sx,
          y: sy,
          z: sz,
          mass: Math.max(1.0, rig.ikMetrics.bodyMass * scale * (isElite ? 1.35 : 1.0)),
          radius: Math.max(0.65, 0.85 * scale),
          height: Math.max(1.2, rig.baseBodyY * 1.45 * scale),
          restitution: 0.2,
          friction: 1.0,
          buoyancyFactor: rig.ikMetrics.buoyancyFactor,
        }),
        {
          isFlying: spec.domain === 'sky',
          isAquaticDiving: spec.domain === 'aquatic' && inWater,
          targetVerticalY: sy,
        },
      ),
      ik: createDinoIkState(rig),
      ragdoll: null,
      lastHitVx: 0,
      lastHitVy: 0,
      lastHitVz: 0,
    });
  }

export function getCurrentActiveQuest(this: DinoSimEngine) {
    for (const q of QUEST_CATALOG) {
      if (!this.completedQuestIds.has(q.id)) {
        return q;
      }
    }
    return null;
  }

export function advanceQuest(
    this: DinoSimEngine,
    type: (typeof QUEST_CATALOG)[number]['type'],
    deltaOrAbsolute: number,
    absolute = false,
  ): void {
    const active = this.getCurrentActiveQuest();
    if (!active || active.type !== type) return;

    const prev = this.questProgressMap[active.id] ?? 0;
    const next = absolute
      ? Math.max(prev, deltaOrAbsolute)
      : prev + deltaOrAbsolute;
    this.questProgressMap[active.id] = Math.min(active.target, next);

    if (this.questProgressMap[active.id] >= active.target) {
      this.completedQuestIds.add(active.id);
      this.progress.completedQuests = Array.from(this.completedQuestIds);
      this.addDna(active.rewardDna);
      this.awardSkillPoint(`Bounty: ${active.title}`);
      this.audio.playChime('quest');
      this.emitToast(
        `Bounty Complete: ${active.title}`,
        `+${active.rewardDna} DNA · +1 Skill Point`,
        'reward',
      );
    }
  }

export function emitToast(
    this: DinoSimEngine,
    title: string,
    detail: string | undefined,
    tone: ToastNotice['tone'],
  ): void {
    this.callbacks.onToast({
      id: this.toastIdCounter++,
      title,
      detail,
      tone,
    });
  }

  // --- Main Simulation, Frustum/LOD Cull, & WebGL2 Render Loop ---

export function updateAiDinosaurs(this: DinoSimEngine, dt: number): void {
    let navSolvesThisFrame = 0;
    const layout = getActiveIslandLayout();

    for (let i = this.aiDinos.length - 1; i >= 0; i--) {
      const d = this.aiDinos[i];

      // 1. Handle Dying Collapse Sequence
      if (d.state === 'dying') {
        d.deathTimer -= dt;
        if (d.deathTimer <= 0) {
          this.finalizeDeadAiDino(d, i);
        }
        continue;
      }

      const spec = SPECIES_CATALOG[d.species];
      d.attackCooldown = Math.max(0, d.attackCooldown - dt);
      d.attackAnim = Math.max(0, d.attackAnim - dt * 2.8);
      d.roarAnim = Math.max(0, d.roarAnim - dt * 1.2);
      d.hitReactAnim = Math.max(0, d.hitReactAnim - dt * 3.8);
      d.navRepathTimer = Math.max(0, (d.navRepathTimer ?? 0) - dt);
      d.stateTimer -= dt;

      // 2. Bleed DoT processing
      if (d.bleedTimer > 0) {
        d.bleedTimer = Math.max(0, d.bleedTimer - dt);
        d.bleedTickAccum += dt;
        if (d.bleedTickAccum >= 0.75) {
          d.bleedTickAccum = 0;
          const tickDmg = Math.max(3, Math.round(d.bleedDps * 0.75));
          d.health -= tickDmg;
          this.spawnFloatingText(
            d.x,
            d.y + d.scale * 2.2,
            d.z,
            `${tickDmg}`,
            'bleed',
          );
          if (d.health <= 0) {
            this.triggerAiDeath(d);
            continue;
          }
        }
      }

      // 3. Apply Knockback Displacement
      if (Math.hypot(d.kbX, d.kbZ) > 0.15) {
        const kx = d.x + d.kbX * dt;
        const kz = d.z + d.kbZ * dt;
        if (
          getTerrainHeight(kx, kz) > WATER_LEVEL - 0.6 &&
          Math.hypot(kx, kz) < ISLAND_RADIUS - 4
        ) {
          d.x = kx;
          d.z = kz;
        }
        d.kbX = THREE.MathUtils.damp(d.kbX, 0, 9, dt);
        d.kbZ = THREE.MathUtils.damp(d.kbZ, 0, 9, dt);
      }

      // 4. Stun Freeze
      if (d.stunTimer > 0) {
        d.stunTimer = Math.max(0, d.stunTimer - dt);
        d.speed = THREE.MathUtils.damp(d.speed, 0, 10, dt);
        const groundY = getTerrainHeight(d.x, d.z);
        d.y = groundY < WATER_LEVEL - 0.35 ? WATER_LEVEL - 0.5 : groundY;
        d.rig.root.position.set(d.x, d.y, d.z);
        continue;
      }

      const distToPlayer = Math.hypot(this.px - d.x, this.pz - d.z);
      let desiredSpeed = spec.baseSpeed * 0.45;
      let moveX = 0;
      let moveZ = 0;

      if (d.isPackMate) {
        const slotAngle = this.pHeading + Math.PI + (d.packSlot - 1) * 0.68;
        const followDist = 4.6 + d.packSlot * 1.1;
        const goalX = this.px + Math.sin(slotAngle) * followDist;
        const goalZ = this.pz + Math.cos(slotAngle) * followDist;

        if (
          d.state === 'chase' &&
          this.lastHitTarget &&
          this.lastHitTarget.health > 0 &&
          this.lastHitTarget.state !== 'dying'
        ) {
          const tx = this.lastHitTarget.x - d.x;
          const tz = this.lastHitTarget.z - d.z;
          const td = Math.hypot(tx, tz) || 1;
          if (td < 3.6 && d.attackCooldown <= 0) {
            d.attackCooldown = 1.05;
            d.attackAnim = 1;
            const packDmgMult =
              this.skillRanks.bastion_sovereign > 0 ? 1.75 : 1.0;
            const dmg = Math.round(spec.attackDamage * 0.52 * packDmgMult);
            this.applyDamageToTarget(this.lastHitTarget, dmg, {
              isCrit: false,
              sourceX: d.x,
              sourceZ: d.z,
            });
            if (this.lastHitTarget.health <= 0) {
              d.state = 'follow_pack';
            }
          } else {
            moveX = tx / td;
            moveZ = tz / td;
            desiredSpeed = spec.baseSpeed * 1.08;
          }
        } else {
          const gx = goalX - d.x;
          const gz = goalZ - d.z;
          const gd = Math.hypot(gx, gz);
          if (gd > 1.8) {
            moveX = gx / gd;
            moveZ = gz / gd;
            desiredSpeed =
              gd > 9 ? spec.baseSpeed * 1.25 : spec.baseSpeed * 0.78;
          } else {
            desiredSpeed = 0;
          }
        }
      } else {
        // Hostile / Wild AI logic with Telegraph Windup!
        if (d.state === 'windup') {
          desiredSpeed = 0;
          // Track player heading during windup
          const tx = this.px - d.x;
          const tz = this.pz - d.z;
          const targetH = Math.atan2(tx, tz);
          let diff = targetH - d.heading;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          d.heading += diff * (1 - Math.exp(-8 * dt));

          d.windupTimer -= dt;
          if (d.telegraphRing) {
            d.telegraphRing.visible = true;
            const prog = 1 - Math.max(0, d.windupTimer) / d.windupDuration;
            d.telegraphRing.scale.setScalar(0.65 + prog * 1.05);
            (d.telegraphRing.material as THREE.MeshBasicMaterial).opacity =
              0.38 + prog * 0.52;
          }

          if (d.windupTimer <= 0) {
            if (d.telegraphRing) d.telegraphRing.visible = false;
            d.state = 'chase';
            d.attackCooldown = d.isElite ? 1.35 : 1.55;
            d.attackAnim = 1.0;

            const strikeReach = 3.6 + d.scale * 1.25;
            if (this.mode === 'playing' && distToPlayer <= strikeReach) {
              const rawDmg = spec.attackDamage * (d.isElite ? 0.56 : 0.38);
              this.applyDamageToPlayer(rawDmg, {
                sourceHeading: d.heading,
                sourceTarget: d,
              });
            }
          }
        } else {
          if (d.telegraphRing) d.telegraphRing.visible = false;

          // Elite Elemental Affix Tickers (Molten trail & Frozen orb casts)
          if (d.isElite && this.mode === 'playing') {
            d.electrifiedCd = Math.max(0, d.electrifiedCd - dt);
            if (d.state === 'chase' && distToPlayer < 24) {
              if (d.elementalAffixes.includes('molten')) {
                d.moltenTrailTimer -= dt;
                if (d.moltenTrailTimer <= 0 && d.speed > 1.8) {
                  d.moltenTrailTimer = 1.35;
                  this.hazardSystem.spawn({
                    kind: 'molten_pool',
                    x: d.x,
                    y: getTerrainHeight(d.x, d.z),
                    z: d.z,
                    radius: 2.35,
                    duration: 4.5,
                    damage: Math.round(spec.attackDamage * 0.22),
                  });
                }
              }
              if (d.elementalAffixes.includes('frozen')) {
                d.frozenCastTimer -= dt;
                if (d.frozenCastTimer <= 0 && distToPlayer < 18) {
                  d.frozenCastTimer = 6.2;
                  for (let k = 0; k < 3; k++) {
                    const ang = (k / 3) * Math.PI * 2 + Math.random() * 0.6;
                    const rad = 2.6 + Math.random() * 2.2;
                    const fx = THREE.MathUtils.clamp(
                      this.px + Math.cos(ang) * rad,
                      -ISLAND_RADIUS + 3,
                      ISLAND_RADIUS - 3,
                    );
                    const fz = THREE.MathUtils.clamp(
                      this.pz + Math.sin(ang) * rad,
                      -ISLAND_RADIUS + 3,
                      ISLAND_RADIUS - 3,
                    );
                    this.hazardSystem.spawn({
                      kind: 'frozen_orb',
                      x: fx,
                      y: Math.max(WATER_LEVEL - 0.3, getTerrainHeight(fx, fz)),
                      z: fz,
                      radius: 2.75,
                      duration: 1.85,
                      damage: Math.round(spec.attackDamage * 0.42),
                    });
                  }
                  this.spawnFloatingText(
                    d.x,
                    d.y + 2.6,
                    d.z,
                    'FROZEN ORBS!',
                    'dodge',
                  );
                }
              }
            }
          }

          if (this.mode === 'playing') {
            const mudStealthScale = this.mudBathTimer > 0 && !d.isElite ? 0.52 : 1.0;
            const aggroDist = (d.isElite ? 19 : 15) * mudStealthScale;
            if (this.peacefulMode) {
              if (!d.isPackMate && d.state === 'chase') {
                d.state = 'wander';
                d.stateTimer = 4;
              }
            } else if (
              (spec.diet === 'carnivore' || d.isElite) &&
              distToPlayer < aggroDist &&
              d.state !== 'flee'
            ) {
              if (d.isElite || d.species !== this.species || this.growth > 35) {
                d.state = 'chase';
                d.stateTimer = 5;
              }
            } else if (
              spec.diet === 'herbivore' &&
              !d.isElite &&
              SPECIES_CATALOG[this.species].diet === 'carnivore' &&
              distToPlayer < 14 * mudStealthScale
            ) {
              d.state = 'flee';
              d.stateTimer = 4.5;
            }
          }

          if (d.state === 'flee') {
            const fx = d.x - this.px;
            const fz = d.z - this.pz;
            const fd = Math.hypot(fx, fz) || 1;
            moveX = fx / fd;
            moveZ = fz / fd;
            desiredSpeed = spec.baseSpeed * 0.96;
            if (d.stateTimer <= 0 || distToPlayer > 34) {
              d.state = 'wander';
              d.stateTimer = 4;
            }
          } else if (d.state === 'chase' && this.mode === 'playing') {
            const tx = this.px - d.x;
            const tz = this.pz - d.z;
            const td = Math.hypot(tx, tz) || 1;
            if (td < 3.4 + d.scale * 0.85) {
              desiredSpeed = 0;
              if (d.attackCooldown <= 0) {
                // Begin Telegraphed Windup!
                d.state = 'windup';
                d.windupTimer = d.windupDuration;
              }
            } else {
              let steerX = this.px;
              let steerZ = this.pz;
              if (spec.domain === 'land' && td > 8.5 && this.navmesh) {
                if ((d.navRepathTimer ?? 0) <= 0 && navSolvesThisFrame < 3) {
                  d.navPath = findNavPath(this.navmesh, d.x, d.z, this.px, this.pz);
                  d.navPathIndex = 1;
                  d.navRepathTimer = 1.6 + Math.random() * 0.8;
                  navSolvesThisFrame++;
                }
                if (d.navPath && d.navPath.length > 1) {
                  let idx = Math.min(d.navPathIndex ?? 1, d.navPath.length - 1);
                  while (
                    idx < d.navPath.length - 1 &&
                    Math.hypot(d.navPath[idx].x - d.x, d.navPath[idx].z - d.z) < 2.6
                  ) {
                    idx++;
                  }
                  d.navPathIndex = idx;
                  steerX = d.navPath[idx].x;
                  steerZ = d.navPath[idx].z;
                }
              }
              const sx = steerX - d.x;
              const sz = steerZ - d.z;
              const sd = Math.hypot(sx, sz) || 1;
              moveX = sx / sd;
              moveZ = sz / sd;
              desiredSpeed = spec.baseSpeed * (d.isElite ? 0.95 : 0.86);
            }
            if (distToPlayer > 30 || d.stateTimer <= 0) {
              d.state = 'wander';
              d.stateTimer = 4;
            }
          } else {
            if (d.stateTimer <= 0) {
              d.state = Math.random() < 0.32 ? 'graze' : 'wander';
              d.stateTimer = 3.8 + Math.random() * 5;
              if (spec.domain === 'land' && Math.random() < 0.28) {
                // Occasional scenic cross-island patrol (bridge, plateau, lagoon shore)
                const scenicTargets: Array<[number, number]> = [
                  [layout.bridge.x, layout.bridge.z],
                  [layout.plateau.x, layout.plateau.z],
                  [layout.lagoonCenter.x + 16, layout.lagoonCenter.z - 8],
                ];
                const pick = scenicTargets[Math.floor(Math.random() * scenicTargets.length)];
                d.targetX = pick[0] + (Math.random() - 0.5) * 6;
                d.targetZ = pick[1] + (Math.random() - 0.5) * 6;
              } else {
                const a = Math.random() * Math.PI * 2;
                const r = 8 + Math.random() * 20;
                d.targetX = THREE.MathUtils.clamp(
                  d.homeX + Math.cos(a) * r,
                  -84,
                  84,
                );
                d.targetZ = THREE.MathUtils.clamp(
                  d.homeZ + Math.sin(a) * r,
                  -84,
                  84,
                );
              }
              d.navRepathTimer = 0;
            }
            if (d.state === 'graze') {
              desiredSpeed = 0;
            } else {
              let steerX = d.targetX;
              let steerZ = d.targetZ;
              const rawDist = Math.hypot(d.targetX - d.x, d.targetZ - d.z);
              if (spec.domain === 'land' && rawDist > 7.0 && this.navmesh) {
                if ((d.navRepathTimer ?? 0) <= 0 && navSolvesThisFrame < 3) {
                  d.navPath = findNavPath(this.navmesh, d.x, d.z, d.targetX, d.targetZ);
                  d.navPathIndex = 1;
                  d.navRepathTimer = 2.4 + Math.random() * 1.2;
                  navSolvesThisFrame++;
                }
                if (d.navPath && d.navPath.length > 1) {
                  let idx = Math.min(d.navPathIndex ?? 1, d.navPath.length - 1);
                  while (
                    idx < d.navPath.length - 1 &&
                    Math.hypot(d.navPath[idx].x - d.x, d.navPath[idx].z - d.z) < 2.6
                  ) {
                    idx++;
                  }
                  d.navPathIndex = idx;
                  steerX = d.navPath[idx].x;
                  steerZ = d.navPath[idx].z;
                }
              }
              const dx = steerX - d.x;
              const dz = steerZ - d.z;
              const dd = Math.hypot(dx, dz);
              if (dd > 1.5) {
                moveX = dx / dd;
                moveZ = dz / dd;
                desiredSpeed = spec.baseSpeed * 0.42;
              } else {
                desiredSpeed = 0;
              }
            }
          }
        }
      }

      // 3D Vertical AI Navigation for Sky & Aquatic Species
      const groundAtAi = getTerrainHeight(d.x, d.z);
      if (spec.domain === 'sky') {
        d.body.isFlying = true;
        d.body.isAquaticDiving = false;
        const baseSurf = Math.max(WATER_LEVEL, groundAtAi);
        if (
          this.mode === 'playing' &&
          (d.state === 'chase' || d.state === 'windup')
        ) {
          // Swoop down to player elevation to strike
          d.body.targetVerticalY = Math.max(baseSurf + 1.3, this.py + 0.75);
        } else if (d.isPackMate && this.isFlying) {
          d.body.targetVerticalY = Math.max(baseSurf + 2.5, this.py + 0.5);
        } else {
          const soarWave =
            Math.sin(this.simTimeSec * 0.75 + d.animOffset) * 2.2;
          d.body.targetVerticalY = baseSurf + 6.8 + soarWave;
        }
      } else if (spec.domain === 'aquatic') {
        d.body.isFlying = false;
        d.body.isAquaticDiving = d.inWater;
        if (d.inWater) {
          if (
            this.mode === 'playing' &&
            (d.state === 'chase' || d.state === 'windup')
          ) {
            d.body.targetVerticalY = Math.min(
              WATER_LEVEL - 0.2,
              Math.max(groundAtAi + 0.35, this.py),
            );
          } else {
            const depthWave =
              1.1 +
              (Math.sin(this.simTimeSec * 0.65 + d.animOffset) * 0.5 + 0.5) *
                2.2;
            d.body.targetVerticalY = Math.max(
              groundAtAi + 0.35,
              WATER_LEVEL - depthWave,
            );
          }
        } else {
          d.body.targetVerticalY = undefined;
        }
      }

      if (desiredSpeed > 0.1 && (moveX !== 0 || moveZ !== 0)) {
        const targetH = Math.atan2(moveX, moveZ);
        let diff = targetH - d.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        d.heading += diff * (1 - Math.exp(-6 * dt));

        // Habitat-aware water/shore boundary checks (using bridge deck height too)
        const lookAheadX = d.x + moveX * 2.4;
        const lookAheadZ = d.z + moveZ * 2.4;
        const nh =
          spec.domain === 'land'
            ? getWalkableSurfaceHeight(lookAheadX, lookAheadZ)
            : getTerrainHeight(lookAheadX, lookAheadZ);
        const canEnterWater =
          spec.domain === 'sky' ||
          spec.domain === 'aquatic' ||
          d.species === 'spinosaurus' ||
          nh > WATER_LEVEL - 0.45;
        const aquaticStayInWater =
          spec.domain !== 'aquatic' ||
          d.isPackMate ||
          d.state === 'chase' ||
          nh < WATER_LEVEL + 0.15;
        const maxRadius =
          spec.domain === 'aquatic' && d.homeZone === 'golden_coast'
            ? ISLAND_RADIUS + 2
            : ISLAND_RADIUS - 4;
        if (
          canEnterWater &&
          aquaticStayInWater &&
          Math.hypot(lookAheadX, lookAheadZ) < maxRadius
        ) {
          d.body.vx = THREE.MathUtils.damp(d.body.vx, moveX * desiredSpeed, 6.2, dt);
          d.body.vz = THREE.MathUtils.damp(d.body.vz, moveZ * desiredSpeed, 6.2, dt);
        } else {
          d.targetX =
            spec.domain === 'aquatic' && d.homeZone === 'lagoon_basin'
              ? LAGOON_CENTER.x + (Math.random() - 0.5) * 10
              : -d.x * 0.4;
          d.targetZ =
            spec.domain === 'aquatic' && d.homeZone === 'lagoon_basin'
              ? LAGOON_CENTER.z + (Math.random() - 0.5) * 10
              : -d.z * 0.4;
          d.body.vx = THREE.MathUtils.damp(d.body.vx, 0, 7, dt);
          d.body.vz = THREE.MathUtils.damp(d.body.vz, 0, 7, dt);
        }
      } else if (d.body.lastImpulseTimer <= 0.05) {
        d.body.vx = THREE.MathUtils.damp(d.body.vx, 0, 6.5, dt);
        d.body.vz = THREE.MathUtils.damp(d.body.vz, 0, 6.5, dt);
      }

      d.rig.root.rotation.y = d.heading;
    }
  }

export function updateCursorVisuals(this: DinoSimEngine, dt: number, elapsed: number): void {
    const showReticle = this.mode === 'playing' && this.pointerOnCanvas && this.hasCursorHit;
    if (showReticle) {
      this.cursorReticle.group.visible = true;
      this.cursorReticle.group.position.set(
        this.cursorWorldX,
        this.cursorWorldY,
        this.cursorWorldZ,
      );
      if (this.hoveredEnemy) {
        this.cursorReticle.setMode('enemy');
      } else if (this.hoveredShrine || this.hoveredLootIndex >= 0) {
        this.cursorReticle.setMode('interact');
      } else {
        this.cursorReticle.setMode('ground');
      }
      this.cursorReticle.update(dt, elapsed);
    } else if (this.mode === 'playing' && this.moveTargetPos) {
      const my = Math.max(
        WATER_LEVEL - 0.35,
        getTerrainHeight(this.moveTargetPos.x, this.moveTargetPos.z),
      );
      this.cursorReticle.group.visible = true;
      this.cursorReticle.group.position.set(
        this.moveTargetPos.x,
        my,
        this.moveTargetPos.z,
      );
      this.cursorReticle.setMode('interact');
      this.cursorReticle.update(dt, elapsed);
    } else {
      this.cursorReticle.group.visible = false;
    }

    // Enemy Hover / Chase Lock Ground Halo (never mutates shared sprite-stack material)
    const lockTarget =
      this.chaseTarget && this.chaseTarget.state !== 'dying'
        ? this.chaseTarget
        : this.hoveredEnemy && this.hoveredEnemy.state !== 'dying'
          ? this.hoveredEnemy
          : null;
    this.enemyHalo.group.visible = this.mode === 'playing' && lockTarget !== null;
    if (lockTarget) {
      this.enemyHalo.group.position.set(lockTarget.x, lockTarget.y, lockTarget.z);
      this.enemyHalo.group.scale.setScalar(0.85 + lockTarget.scale * 0.72);
      this.enemyHalo.setLocked(this.chaseTarget === lockTarget);
      this.enemyHalo.update(elapsed);
    }

    if (this.leapMarker.group.visible) {
      this.leapMarker.update(elapsed);
    }

    // Wild Rift 3D Ground Skillshot Aim Indicator
    const aim = this.mode === 'playing' ? this.activeSkillAim : null;
    if (aim) {
      const baseY = Math.max(WATER_LEVEL - 0.35, getTerrainHeight(this.px, this.pz));
      let leapX = this.px;
      let leapY = baseY;
      let leapZ = this.pz;
      if (aim.shape === 'leap') {
        const dist = THREE.MathUtils.clamp(aim.distanceNorm * aim.range, 2.5, aim.range);
        leapX = THREE.MathUtils.clamp(
          this.px + aim.dirX * dist,
          -ISLAND_RADIUS + 2,
          ISLAND_RADIUS - 2,
        );
        leapZ = THREE.MathUtils.clamp(
          this.pz + aim.dirZ * dist,
          -ISLAND_RADIUS + 2,
          ISLAND_RADIUS - 2,
        );
        leapY = Math.max(WATER_LEVEL - 0.35, getTerrainHeight(leapX, leapZ));
      }
      this.skillAimIndicator.updateState({
        visible: true,
        px: this.px,
        py: baseY,
        pz: this.pz,
        shape: aim.shape,
        dirX: aim.dirX,
        dirZ: aim.dirZ,
        range: aim.range,
        radius: aim.radius,
        leapX,
        leapY,
        leapZ,
        isUltimate: aim.skillId === 'ultimate',
        cancelled: aim.cancelled,
        time: elapsed,
      });
    } else if (this.skillAimIndicator.group.visible) {
      this.skillAimIndicator.group.visible = false;
    }
  }

export function updateShrines(this: DinoSimEngine, dt: number, elapsed: number): void {
    for (let i = 0; i < this.shrines.length; i++) {
      const s = this.shrines[i];
      if (s.cooldown > 0) {
        s.cooldown = Math.max(0, s.cooldown - dt);
        if (s.cooldown <= 0) {
          s.rig.setAvailable(true);
        }
      }
      s.rig.update(elapsed, s.cooldown <= 0);
    }

    if (this.activeShrineTimer > 0 && this.activeShrineType) {
      this.activeShrineTimer = Math.max(0, this.activeShrineTimer - dt);

      // Conduit Shrine: periodically zap up to 3 nearby enemies with 3D lightning arcs!
      if (this.activeShrineType === 'conduit' && this.mode === 'playing') {
        this.conduitZapAccum -= dt;
        if (this.conduitZapAccum <= 0) {
          this.conduitZapAccum = 0.72;
          const spec = SPECIES_CATALOG[this.species];
          let zapped = 0;
          for (let i = this.aiDinos.length - 1; i >= 0 && zapped < 3; i--) {
            const d = this.aiDinos[i];
            if (d.isPackMate || d.state === 'dying') continue;
            if (Math.hypot(d.x - this.px, d.z - this.pz) > 14.5) continue;
            zapped++;
            this.lightningPool.spawnArc(
              this.px,
              this.py + 2.2,
              this.pz,
              d.x,
              d.y + 1.4 * d.scale,
              d.z,
              '#7DD3FC',
              0.26,
            );
            this.vfx.spawnBurst({
              x: d.x,
              y: d.y + 1.4,
              z: d.z,
              color: '#38BDF8',
              secondaryColor: '#E0F2FE',
              count: 8,
              speed: 5.5,
              upwardBias: 3.5,
              size: 0.9,
              duration: 0.32,
            });
            const zapDmg = spec.attackDamage * this.getDamageMultiplier() * 1.15;
            this.applyDamageToTarget(d, zapDmg, {
              isCrit: false,
              isHeavy: false,
              knockback: 3.0,
              sourceX: this.px,
              sourceZ: this.pz,
              kindOverride: 'dodge',
            });
          }
          if (zapped > 0) {
            this.audio.playConduitZap();
          }
        }
      }

      if (this.activeShrineTimer <= 0) {
        this.activeShrineType = null;
      }
    }
  }

export function updateGloryOrbs(this: DinoSimEngine, dt: number, elapsed: number): void {
    for (let i = this.gloryOrbs.length - 1; i >= 0; i--) {
      const orb = this.gloryOrbs[i];
      orb.age += dt;
      if (orb.age > 35) {
        this.core.scene.remove(orb.visual.group);
        orb.visual.dispose();
        this.gloryOrbs.splice(i, 1);
        continue;
      }

      const groundY =
        Math.max(WATER_LEVEL - 0.25, getTerrainHeight(orb.x, orb.z)) + 0.55;
      if (orb.y > groundY || orb.vy > 0) {
        orb.vy -= 18 * dt;
        orb.x += orb.vx * dt;
        orb.z += orb.vz * dt;
        orb.y += orb.vy * dt;
        if (orb.y <= groundY) {
          orb.y = groundY;
          orb.vy = Math.abs(orb.vy) > 1.8 ? Math.abs(orb.vy) * 0.42 : 0;
          orb.vx *= 0.45;
          orb.vz *= 0.45;
        }
      }

      // Magnetize toward player within 6.2u!
      if (this.mode === 'playing' && orb.age > 0.32) {
        const dx = this.px - orb.x;
        const dz = this.pz - orb.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 6.2) {
          const pull = (1 - dist / 6.2) * 18 + 7;
          orb.x += (dx / (dist || 1)) * pull * dt;
          orb.z += (dz / (dist || 1)) * pull * dt;
        }
        if (dist < 1.85) {
          this.core.scene.remove(orb.visual.group);
          orb.visual.dispose();
          this.gloryOrbs.splice(i, 1);

          this.nephalemGloryStacks = Math.min(3, this.nephalemGloryStacks + 1);
          this.nephalemGloryTimer = GLORY_DURATION;
          this.gainFury(15);
          this.vfx.spawnShockwave({
            x: this.px,
            y: this.py + 0.15,
            z: this.pz,
            color: '#FDE047',
            startScale: 0.6,
            endScale: 5.2,
            duration: 0.38,
          });
          this.audio.playGloryOrbPickup(this.nephalemGloryStacks);
          this.spawnFloatingText(
            this.px,
            this.py + 2.6,
            this.pz,
            `NEPHALEM GLORY ×${this.nephalemGloryStacks}`,
            'dna',
            'CHAIN POWER',
          );
          this.pushHudSnapshot();
          continue;
        }
      }

      const bob = Math.sin(elapsed * 4.5 + i) * 0.12;
      orb.visual.group.position.set(orb.x, orb.y + bob, orb.z);
      orb.visual.core.rotation.y = elapsed * 2.8;
      orb.visual.halo.rotation.y = -elapsed * 1.9;
    }
  }

export function updateEliteHazards(this: DinoSimEngine, dt: number, elapsed: number): void {
    for (let i = 0; i < this.hazardSystem.items.length; i++) {
      const h = this.hazardSystem.items[i];
      if (!h.active) continue;
      h.age += dt;
      const frac = Math.min(1, h.age / Math.max(0.05, h.duration));

      if (h.kind === 'electric_spark') {
        h.x += h.vx * dt;
        h.z += h.vz * dt;
        h.y = Math.max(WATER_LEVEL - 0.25, getTerrainHeight(h.x, h.z));
        h.mesh.position.set(h.x, h.y, h.z);
        h.coreMesh.rotation.y = elapsed * 8;

        if (
          this.mode === 'playing' &&
          Math.hypot(this.px - h.x, this.pz - h.z) <= h.radius + 0.85
        ) {
          this.applyDamageToPlayer(h.damage, {
            isElemental: true,
            flashColor: '#38BDF8',
          });
          h.active = false;
          h.mesh.visible = false;
          continue;
        }
      } else if (h.kind === 'molten_pool') {
        h.ringMesh.rotation.y = elapsed * 1.1;
        h.coreMat.opacity = (1 - frac * 0.65) * 0.52;
        h.ringMat.opacity = (1 - frac * 0.65) * 0.78;
        h.tickTimer -= dt;
        if (
          h.tickTimer <= 0 &&
          this.mode === 'playing' &&
          Math.hypot(this.px - h.x, this.pz - h.z) <= h.radius
        ) {
          h.tickTimer = 0.65;
          this.applyDamageToPlayer(h.damage, {
            isElemental: true,
            flashColor: '#F97316',
          });
        }
      } else if (h.kind === 'molten_bomb') {
        // Expanding fiery core inside warning ring until detonation!
        h.coreMesh.scale.setScalar(Math.max(0.15, h.radius * frac));
        h.ringMesh.rotation.y = elapsed * 3.2;
        h.coreMat.opacity = 0.35 + frac * 0.55;
      } else if (h.kind === 'frozen_orb') {
        h.coreMesh.rotation.y = elapsed * 3.5;
        h.coreMesh.scale.setScalar(0.85 + frac * 0.75);
        h.ringMat.opacity = 0.45 + Math.sin(elapsed * 12) * 0.25;
      }

      if (h.age >= h.duration) {
        if (h.kind === 'molten_bomb') {
          this.vfx.spawnShockwave({
            x: h.x,
            y: h.y + 0.1,
            z: h.z,
            color: '#F97316',
            startScale: 1.0,
            endScale: h.radius * 1.65,
            duration: 0.48,
          });
          this.vfx.spawnBurst({
            x: h.x,
            y: h.y + 0.6,
            z: h.z,
            color: '#EF4444',
            secondaryColor: '#FDE047',
            count: 28,
            speed: 9.5,
            upwardBias: 7.5,
            size: 1.5,
          });
          this.audio.playMoltenDetonate();
          this.camShake = Math.max(this.camShake, 0.55);
          if (
            this.mode === 'playing' &&
            Math.hypot(this.px - h.x, this.pz - h.z) <= h.radius + 0.6
          ) {
            this.applyDamageToPlayer(h.damage, {
              isElemental: true,
              flashColor: '#F97316',
            });
          }
        } else if (h.kind === 'frozen_orb') {
          this.vfx.spawnShockwave({
            x: h.x,
            y: h.y + 0.1,
            z: h.z,
            color: '#7DD3FC',
            startScale: 0.7,
            endScale: h.radius * 1.4,
            duration: 0.4,
          });
          this.vfx.spawnBurst({
            x: h.x,
            y: h.y + 0.8,
            z: h.z,
            color: '#93C5FD',
            secondaryColor: '#FFFFFF',
            count: 16,
            speed: 6.5,
            upwardBias: 5.0,
            size: 1.15,
          });
          this.audio.playFrozenShatter();
          if (
            this.mode === 'playing' &&
            Math.hypot(this.px - h.x, this.pz - h.z) <= h.radius + 0.4
          ) {
            this.applyDamageToPlayer(h.damage, {
              isElemental: true,
              chillSec: 2.8,
              flashColor: '#7DD3FC',
            });
          }
        }
        h.active = false;
        h.mesh.visible = false;
      }
    }
  }
