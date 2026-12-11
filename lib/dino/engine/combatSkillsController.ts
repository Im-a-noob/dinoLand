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
  UltimateSkillId,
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

export interface SkillCastOverride {
  aimDirX?: number;
  aimDirZ?: number;
  aimDistNorm?: number;
  autoAim?: boolean;
}

function applySkillAimFacing(
  engine: DinoSimEngine,
  override?: SkillCastOverride,
  autoAimRange = 14,
): AiDinosaur | null {
  if (override?.aimDirX !== undefined && override?.aimDirZ !== undefined) {
    const len = Math.hypot(override.aimDirX, override.aimDirZ);
    if (len > 0.01) {
      engine.pHeading = Math.atan2(override.aimDirX / len, override.aimDirZ / len);
      engine.playerRig.root.rotation.y = engine.pHeading;
      engine.combatTurnLockTimer = 0.3;
    }
    return null;
  }
  if (override?.autoAim) {
    return engine.faceNearestEnemyForAutoAim(autoAimRange);
  }
  engine.faceCursorForCombat(true);
  return null;
}

function collectWildEggAt(
  engine: DinoSimEngine,
  egg: NonNullable<WorldEnvironment['wildEggs']>[number],
): void {
  const wildEggs = engine.world.wildEggs ?? [];
  egg.collected = true;
  if (egg.mesh) egg.mesh.visible = false;
  engine.collectedWildEggs = wildEggs.filter((e) => e.collected).length;
  const totalEggs = wildEggs.length || 5;
  engine.addDna(30);
  engine.addGrowth(8);
  engine.health = Math.min(engine.maxHealth, engine.health + 25);
  engine.audio.playWildEggFound();
  engine.vfx.spawnBurst({
    x: egg.x,
    y: egg.y + 0.8,
    z: egg.z,
    color: '#FDE047',
    secondaryColor: '#A855F7',
    count: 20,
    speed: 6.4,
    upwardBias: 4.8,
  });
  engine.spawnFloatingText(
    egg.x,
    egg.y + 2.2,
    egg.z,
    `TRỨNG BÍ MẬT ${engine.collectedWildEggs}/${totalEggs}!`,
    'dna',
  );
  if (engine.collectedWildEggs >= totalEggs) {
    engine.addDna(50);
    engine.emitToast(
      `Sưu tập đủ ${totalEggs}/${totalEggs} Trứng Bí Mật!`,
      'Thưởng lớn +80 DNA · +8% Trưởng thành!',
      'reward',
    );
  } else {
    engine.emitToast(
      `Tìm thấy Trứng Bí Mật (${engine.collectedWildEggs}/${totalEggs})`,
      '+30 DNA · +8% Trưởng thành · +25 Máu',
      'reward',
    );
  }
  if (
    engine.sniffTargetPos &&
    Math.hypot(engine.sniffTargetPos.x - egg.x, engine.sniffTargetPos.z - egg.z) < 3.0
  ) {
    engine.sniffTargetPos = null;
    engine.sniffTimer = 0;
  }
  engine.coop.broadcastEvent({ kind: 'egg_found', eggIndex: egg.index });
  engine.pushHudSnapshot();
}

function shakeBananaTree(
  engine: DinoSimEngine,
  tree: NonNullable<WorldEnvironment['bananaTreeNodes']>[number],
): boolean {
  if (!tree.hasFruit) return false;
  tree.hasFruit = false;
  tree.regrowTimer = 35;
  tree.shakeTimer = 1.0;
  if (tree.fruitMesh) tree.fruitMesh.visible = false;
  const dropAng = Math.atan2(engine.pz - tree.z, engine.px - tree.x) + 0.5;
  const bx = tree.x + Math.cos(dropAng) * 2.2;
  const bz = tree.z + Math.sin(dropAng) * 2.2;
  const by = Math.max(WATER_LEVEL + 0.15, getTerrainHeight(bx, bz) + 0.15);
  engine.world.spawnDroppedBanana?.(bx, by, bz);
  engine.audio.playTreeShake();
  engine.vfx.spawnBurst({
    x: tree.x,
    y: tree.y + 3.2,
    z: tree.z,
    color: '#FACC15',
    secondaryColor: '#4ADE80',
    count: 14,
    speed: 4.8,
    upwardBias: 3.0,
  });
  engine.spawnFloatingText(tree.x, tree.y + 2.6, tree.z, 'CHUỐI RƠI!', 'heal');
  engine.coop.broadcastEvent({ kind: 'tree_shake', treeIndex: tree.index });
  engine.pushHudSnapshot();
  return true;
}

function hitNearbyInteractiveProps(
  engine: DinoSimEngine,
  cx: number,
  cz: number,
  radius: number,
  power: number,
): boolean {
  let hit = false;
  const rocks = engine.world.secretRocks ?? [];
  for (let i = 0; i < rocks.length; i++) {
    const rock = rocks[i];
    if (rock.broken) continue;
    if (Math.hypot(rock.x - cx, rock.z - cz) < radius + 1.8 * rock.scale) {
      hit = true;
      rock.hitsRemaining -= power;
      engine.audio.playRockSmash();
      engine.vfx.spawnBurst({
        x: rock.x,
        y: rock.y + 1.0,
        z: rock.z,
        color: '#D6D3D1',
        secondaryColor: '#F59E0B',
        count: 16,
        speed: 6.2,
        upwardBias: 3.5,
      });
      if (rock.hitsRemaining <= 0) {
        rock.broken = true;
        if (rock.mesh) rock.mesh.visible = false;
        if (rock.collider) rock.collider.disabled = true;
        engine.addDna(25);
        engine.spawnFloatingText(
          rock.x,
          rock.y + 2.2,
          rock.z,
          'PHÁ ĐÁ KHO BÁU! +25 DNA',
          'dna',
        );
        engine.emitToast(
          'Phát hiện kho báu bí mật!',
          'Đập vỡ đá chắn mở đường và nhận +25 DNA!',
          'reward',
        );
        engine.coop.broadcastEvent({ kind: 'rock_break', rockIndex: rock.index });
        engine.pushHudSnapshot();
      } else {
        engine.spawnFloatingText(rock.x, rock.y + 1.8, rock.z, 'NỨT ĐÁ!', 'crit');
      }
    }
  }

  const trees = engine.world.bananaTreeNodes ?? [];
  for (let i = 0; i < trees.length; i++) {
    const tree = trees[i];
    if (!tree.hasFruit) continue;
    if (Math.hypot(tree.x - cx, tree.z - cz) < radius + 1.4) {
      if (shakeBananaTree(engine, tree)) {
        hit = true;
      }
    }
  }
  return hit;
}

export function spawnPrimalShrines(this: DinoSimEngine): void {
    const spots = getActiveIslandLayout().shrineSpots;
    const configs: Array<{
      id: string;
      type: PrimalShrineType;
      x: number;
      z: number;
    }> = [
      { id: 'shrine_valley_conduit', type: 'conduit', x: spots[0]?.[0] ?? 44, z: spots[0]?.[1] ?? 40 },
      { id: 'shrine_lagoon_frenzy', type: 'frenzy', x: spots[1]?.[0] ?? -34, z: spots[1]?.[1] ?? 48 },
      { id: 'shrine_bluffs_protection', type: 'protection', x: spots[2]?.[0] ?? -76, z: spots[2]?.[1] ?? -38 },
      { id: 'shrine_ridge_conduit', type: 'conduit', x: spots[3]?.[0] ?? 74, z: spots[3]?.[1] ?? -52 },
    ];

    const shadows = this.core.getShadowsEnabled();
    for (const cfg of configs) {
      let sx = cfg.x;
      let sz = cfg.z;
      let sy = getTerrainHeight(sx, sz);
      if (sy < WATER_LEVEL + 0.6) {
        sx *= 0.85;
        sz *= 0.85;
        sy = Math.max(WATER_LEVEL + 0.6, getTerrainHeight(sx, sz));
      }
      const rig = createPrimalShrineMesh(cfg.type, shadows);
      rig.group.position.set(sx, sy, sz);
      this.core.scene.add(rig.group);
      this.shrines.push({
        id: cfg.id,
        type: cfg.type,
        label: SHRINE_LABELS[cfg.type],
        x: sx,
        y: sy,
        z: sz,
        cooldown: 0,
        rig,
      });
    }
  }

export function activateShrine(this: DinoSimEngine, shrine: PrimalShrineEntity): void {
    if (shrine.cooldown > 0) return;
    shrine.cooldown = SHRINE_RESPAWN;
    shrine.rig.setAvailable(false);
    this.activeShrineType = shrine.type;
    this.activeShrineTimer = SHRINE_DURATION;
    this.conduitZapAccum = 0.25;

    if (shrine.type === 'protection') {
      this.chilledTimer = 0;
    }

    const color =
      shrine.type === 'conduit'
        ? '#38BDF8'
        : shrine.type === 'frenzy'
          ? '#F97316'
          : '#34D399';
    this.vfx.spawnShockwave({
      x: shrine.x,
      y: shrine.y + 0.15,
      z: shrine.z,
      color,
      startScale: 1.2,
      endScale: 11.5,
      duration: 0.65,
    });
    this.vfx.spawnBurst({
      x: shrine.x,
      y: shrine.y + 2.6,
      z: shrine.z,
      color,
      secondaryColor: '#FEF08A',
      count: 26,
      speed: 7.5,
      upwardBias: 6.5,
      size: 1.35,
    });
    this.audio.playShrineActivate(shrine.type);
    this.camShake = Math.max(this.camShake, 0.35);

    const effectSummary =
      shrine.type === 'conduit'
        ? '25s Storm Lightning zaps nearby foes automatically!'
        : shrine.type === 'frenzy'
          ? '25s +45% Attack/CD Speed, +26% Move Speed & Double Fury!'
          : '25s 70% Damage Reduction & Frozen Immunity!';

    this.spawnFloatingText(
      this.px,
      this.py + 2.8,
      this.pz,
      shrine.label.toUpperCase(),
      'fury',
      'EMPOWERED',
    );
    this.emitToast(`${shrine.label} Activated`, effectSummary, 'reward');
    this.pushHudSnapshot();
  }

export function spawnGloryOrb(this: DinoSimEngine, x: number, y: number, z: number): void {
    if (this.gloryOrbs.length >= 12) return;
    const visual = createGloryOrbMesh();
    const angle = Math.random() * Math.PI * 2;
    const speed = 3.2 + Math.random() * 2.6;
    visual.group.position.set(x, y + 1.1, z);
    this.core.scene.add(visual.group);
    this.gloryOrbs.push({
      visual,
      x,
      y: y + 1.1,
      z,
      vx: Math.cos(angle) * speed,
      vy: 6.5 + Math.random() * 2.2,
      vz: Math.sin(angle) * speed,
      age: 0,
    });
  }

export function collectMeatAtIndex(this: DinoSimEngine, index: number): void {
    const m = this.meatPickups[index];
    if (!m) return;
    this.core.scene.remove(m.mesh);
    this.core.scene.remove(m.beam);
    this.meatPickups.splice(index, 1);
    if (this.chaseLootIndex === index) this.chaseLootIndex = -1;
    else if (this.chaseLootIndex > index) this.chaseLootIndex--;

    const isCarn = SPECIES_CATALOG[this.species].diet === 'carnivore';
    const dnaBonus = m.isEliteLoot ? 40 : 15;
    const healAmt = m.isEliteLoot ? 36 : 18;
    this.hunger = Math.min(100, this.hunger + (isCarn ? 42 : 22));
    this.health = Math.min(this.maxHealth, this.health + healAmt);
    this.gainFury(m.isEliteLoot ? 28 : 16);
    this.drinkAnim = 0.55;
    this.addGrowth(m.isEliteLoot ? 14 : isCarn ? 10 : 6);
    this.addDna(dnaBonus);
    this.audio.playEat();
    this.advanceQuest('eat', 1);

    if (m.isEliteLoot) {
      this.vfx.spawnShockwave({
        x: this.px,
        y: this.py + 0.1,
        z: this.pz,
        color: '#FBBF24',
        startScale: 0.7,
        endScale: 5.5,
        duration: 0.45,
      });
    }

    this.spawnFloatingText(
      this.px,
      this.py + 2.4,
      this.pz,
      `+${dnaBonus} DNA`,
      'dna',
      m.isEliteLoot ? 'ELITE SPOILS' : undefined,
    );
    this.emitToast(
      m.isEliteLoot ? 'Claimed Elite Spoils' : 'Fed on Prey',
      `+${healAmt} HP · +${dnaBonus} DNA`,
      'reward',
    );
    this.pushHudSnapshot();
  }

export function applyDamageToPlayer(
    this: DinoSimEngine,
    rawDmg: number,
    opts: {
      sourceHeading?: number;
      sourceTarget?: AiDinosaur;
      isElemental?: boolean;
      chillSec?: number;
      flashColor?: string;
    } = {},
  ): void {
    if (this.mode !== 'playing') return;

    if (this.dashInvulnTimer > 0) {
      // Perfect Evade Dodge!
      const refRank = this.skillRanks.bastion_reflexes;
      const bonusFury =
        refRank === 1 ? 10 : refRank === 2 ? 18 : refRank >= 3 ? 26 : 0;
      const gained = this.gainFury(18 + bonusFury);
      if (refRank > 0) {
        const heal = refRank * 12;
        this.health = Math.min(this.maxHealth, this.health + heal);
        this.spawnFloatingText(this.px, this.py + 2.0, this.pz, `+${heal} HP`, 'heal');
      }
      this.spawnFloatingText(
        this.px,
        this.py + 2.5,
        this.pz,
        'DODGED!',
        'dodge',
        `+${gained} FURY`,
      );
      this.audio.playDodge();
      return;
    }

    let armorMult =
      this.species === 'triceratops'
        ? 0.78
        : this.frenzyTimer > 0
          ? 0.88
          : 1.0;
    armorMult *= Math.max(0.55, 1 - this.skillRanks.bastion_scales * 0.1);

    const aegisRank = this.skillRanks.bastion_aegis;
    if (this.aegisTimer > 0 && aegisRank > 0) {
      const aegisMit = aegisRank === 1 ? 0.35 : aegisRank === 2 ? 0.28 : 0.2;
      armorMult *= aegisMit;
    }
    // Protection Shrine grants 70% damage reduction & Chill immunity
    if (this.activeShrineType === 'protection' && this.activeShrineTimer > 0) {
      armorMult *= 0.3;
    }

    const dmg = Math.max(2, Math.round(rawDmg * armorMult));
    this.health = Math.max(0, this.health - dmg);
    this.gainFury(opts.isElemental ? 5 : 8);
    this.playerHitReactAnim = this.aegisTimer > 0 ? 0.35 : 0.9;
    this.hurtFlash = this.aegisTimer > 0 ? 0.28 : 0.82;
    this.camShake = Math.max(this.camShake, opts.sourceTarget?.isElite ? 0.45 : 0.3);

    if (
      opts.chillSec &&
      opts.chillSec > 0 &&
      !(this.activeShrineType === 'protection' && this.activeShrineTimer > 0)
    ) {
      this.chilledTimer = Math.max(this.chilledTimer, opts.chillSec);
    }

    if (opts.sourceTarget) {
      this.lastHitTarget = opts.sourceTarget;
      this.targetDisplayTimer = 5.0;
    }

    if (opts.sourceHeading !== undefined) {
      this.vfx.spawnSlash({
        x: this.px,
        y: this.py + 1.3,
        z: this.pz,
        heading: opts.sourceHeading,
        color: this.aegisTimer > 0 ? '#34D399' : opts.flashColor ?? '#DC2626',
        scale: 1.75,
        comboStep: 1,
      });
    }

    this.spawnFloatingText(
      this.px,
      this.py + 2.4,
      this.pz,
      this.aegisTimer > 0 ? `-${dmg} BLOCKED` : `-${dmg}`,
      this.aegisTimer > 0 ? 'dodge' : 'player_hit',
      opts.chillSec && this.chilledTimer > 0 ? 'CHILLED' : undefined,
    );
    this.audio.playHitTaken();

    if (this.aegisTimer > 0 && this.aegisCounterCd <= 0) {
      this.triggerAegisCounterBlast();
    }
  }

  // --- Public UI & Asset Optimization Controls ---

export function getSpentSkillPoints(this: DinoSimEngine): number {
    let spent = 0;
    for (const def of SKILL_TREE_CATALOG) {
      spent += this.skillRanks[def.id] ?? 0;
    }
    return spent;
  }

export function getAvailableSkillPoints(this: DinoSimEngine): number {
    return Math.max(0, this.skillPointsEarned - this.getSpentSkillPoints());
  }

export function awardSkillPoint(this: DinoSimEngine, reason: string): void {
    this.skillPointsEarned += 1;
    this.progress.skillPointsEarned = this.skillPointsEarned;
    saveProgress(this.progress);
    this.audio.playSkillUnlock();
    this.spawnFloatingText(
      this.px,
      this.py + 3.0,
      this.pz,
      '+1 SKILL PT',
      'dodge',
      reason,
    );
    this.emitToast(
      'Skill Point Earned!',
      `${reason} · Press [K] to open the Skill Tree.`,
      'reward',
    );
  }

export function upgradeSkillNode(this: DinoSimEngine, id: SkillNodeId): boolean {
    const def = SKILL_TREE_CATALOG.find((n) => n.id === id);
    if (!def) return false;
    const current = this.skillRanks[id] ?? 0;
    if (current >= def.maxRank) return false;
    if (this.getAvailableSkillPoints() <= 0) {
      this.emitToast(
        'No Skill Points Available',
        'Slay rivals, defeat Elites, grow, or finish Bounties to earn points.',
        'warning',
      );
      return false;
    }
    if (def.requires && (this.skillRanks[def.requires] ?? 0) <= 0) {
      const reqDef = SKILL_TREE_CATALOG.find((n) => n.id === def.requires);
      this.emitToast(
        'Prerequisite Locked',
        `Invest at least 1 rank in ${reqDef?.name ?? 'the previous tier'} first.`,
        'warning',
      );
      return false;
    }

    this.skillRanks[id] = current + 1;
    this.progress.skillRanks = { ...this.skillRanks };
    const isUltimateNode =
      id === 'cataclysm_leap' ||
      id === 'ferocity_barrage' ||
      id === 'bastion_aegis';
    if (isUltimateNode && current === 0) {
      this.activeUltimateId = id;
      this.progress.activeUltimateId = id;
    }
    saveProgress(this.progress);

    this.syncPlayerStatsForGrowth(false);
    this.audio.playSkillUnlock();
    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py,
      z: this.pz,
      color:
        def.branch === 'ferocity'
          ? '#DC2626'
          : def.branch === 'cataclysm'
            ? '#F59E0B'
            : '#10B981',
      startScale: 0.8,
      endScale: 6.2,
      duration: 0.48,
    });
    this.emitToast(
      `${def.name} (Rank ${this.skillRanks[id]}/${def.maxRank})`,
      isUltimateNode && current === 0
        ? `Equipped in your Ultimate Slot [${this.desktopControlScheme === 'moba_qwer' ? 'R' : '4'}]!`
        : def.rankSummaries[this.skillRanks[id] - 1],
      'reward',
    );
    this.pushHudSnapshot();
    return true;
  }

export function resetSkillTree(this: DinoSimEngine): void {
    if (this.getSpentSkillPoints() === 0) return;
    this.skillRanks = createEmptySkillRanks();
    this.progress.skillRanks = { ...this.skillRanks };
    saveProgress(this.progress);
    this.aegisTimer = 0;
    this.syncPlayerStatsForGrowth(false);
    this.audio.playChime('quest');
    this.emitToast(
      'Skill Tree Reset',
      `All ${this.skillPointsEarned} Skill Points refunded.`,
      'info',
    );
    this.pushHudSnapshot();
  }

export function getMaxPackSize(this: DinoSimEngine): number {
    return this.skillRanks.bastion_sovereign > 0 ? 4 : 3;
  }

export function getDashMaxCooldown(this: DinoSimEngine): number {
    return Math.max(0.85, DASH_COOLDOWN - this.skillRanks.bastion_reflexes * 0.3);
  }

export function getFuryCostMult(this: DinoSimEngine): number {
    return this.skillRanks.cataclysm_wrath > 0 && this.frenzyTimer > 0
      ? 0.75
      : 1.0;
  }

export function gainFury(this: DinoSimEngine, baseAmount: number): number {
    let mult = 1 + this.skillRanks.cataclysm_fury * 0.25;
    if (this.activeShrineType === 'frenzy' && this.activeShrineTimer > 0) {
      mult *= 2.0;
    }
    const total = Math.round(baseAmount * mult);
    this.fury = Math.min(this.maxFury, this.fury + total);
    return total;
  }

export function getAoeMult(this: DinoSimEngine): number {
    return 1 + this.skillRanks.cataclysm_aftershock * 0.2;
  }

export function getBonusStunSec(this: DinoSimEngine): number {
    return this.skillRanks.cataclysm_aftershock * 0.5;
  }

export function getCritChance(this: DinoSimEngine, bonus = 0): number {
    let chance = this.species === 'raptor' ? 0.28 : 0.18;
    chance += this.skillRanks.ferocity_precision * 0.08;
    if (this.frenzyTimer > 0) chance += 0.22;
    if (this.activeShrineType === 'frenzy' && this.activeShrineTimer > 0) {
      chance += 0.15;
    }
    return Math.min(0.95, chance + bonus);
  }

export function getCritMultiplier(this: DinoSimEngine, base = 1.85): number {
    return base + this.skillRanks.ferocity_precision * 0.2;
  }

export function getDamageMultiplier(this: DinoSimEngine): number {
    const stage = getLifeStageForGrowth(this.growth);
    const frenzyMult = this.frenzyTimer > 0 ? 1.32 : 1.0;
    const fangMult = 1 + this.skillRanks.ferocity_fangs * 0.12;
    const vigorMult = this.vigorTimer > 0 ? 1.15 : 1.0;
    const gloryMult =
      this.nephalemGloryStacks > 0 ? 1 + this.nephalemGloryStacks * 0.14 : 1.0;
    const sharpenMult = this.sharpenBuffTimer > 0 ? 1.25 : 1.0;
    return stage.damageMultiplier * frenzyMult * fangMult * vigorMult * gloryMult * sharpenMult;
  }

export function applyDamageToTarget(
    this: DinoSimEngine,
    target: AiDinosaur,
    rawDmg: number,
    opts: {
      isCrit: boolean;
      isHeavy?: boolean;
      knockback?: number;
      stunSec?: number;
      bleedSec?: number;
      bleedDps?: number;
      sourceX: number;
      sourceZ: number;
      kindOverride?: FloatingTextKind;
    },
  ): void {
    if (target.state === 'dying') return;

    let effectiveDmg = rawDmg;
    let isExecute = false;
    if (
      this.skillRanks.ferocity_executioner > 0 &&
      target.health / Math.max(1, target.maxHealth) < 0.35
    ) {
      effectiveDmg *= 1.6;
      isExecute = true;
      this.executeAnim = Math.max(this.executeAnim, 1.0);
      this.vfx.spawnCrossSlash({
        x: target.x,
        y: target.y + target.scale * 1.35,
        z: target.z,
        heading: this.pHeading,
        color: '#DC2626',
        scale: 2.35 * target.scale,
      });
    }

    const finalDmg = Math.max(1, Math.round(effectiveDmg));
    target.health -= finalDmg;
    target.hitReactAnim = 1.0;

    // Real mass-scaled rigid-body knockback impulse
    if (opts.knockback && opts.knockback > 0) {
      const dx = target.x - opts.sourceX;
      const dz = target.z - opts.sourceZ;
      const dist = Math.hypot(dx, dz) || 1;
      const resist = target.isElite ? 0.65 : 1.0;
      const wuxiaQiMult = this.physicsIk.wuxiaCombatEnabled
        ? this.physicsIk.qiImpulseScale
        : 1.0;
      const impScale =
        opts.knockback * resist * target.body.mass * 0.92 * wuxiaQiMult;
      const upLift =
        (opts.isHeavy || opts.isCrit ? 6.8 : 2.4) *
        target.body.mass *
        resist *
        Math.sqrt(wuxiaQiMult);
      applyImpulse(
        target.body,
        (dx / dist) * impScale,
        upLift,
        (dz / dist) * impScale,
        this.physicsIk.knockbackScale,
      );
      target.lastHitVx = target.body.vx;
      target.lastHitVy = Math.max(3.5, target.body.vy);
      target.lastHitVz = target.body.vz;
      target.kbX = (dx / dist) * opts.knockback * resist * 0.4;
      target.kbZ = (dz / dist) * opts.knockback * resist * 0.4;
    }

    // Status ailments
    if (opts.stunSec && opts.stunSec > 0) {
      target.stunTimer = Math.max(
        target.stunTimer,
        target.isElite ? opts.stunSec * 0.65 : opts.stunSec,
      );
      if (target.state === 'windup') {
        target.state = 'chase';
        target.windupTimer = 0;
        if (target.telegraphRing) target.telegraphRing.visible = false;
      }
    }
    if (opts.bleedSec && opts.bleedSec > 0) {
      target.bleedTimer = Math.max(target.bleedTimer, opts.bleedSec);
      target.bleedDps = Math.max(target.bleedDps, opts.bleedDps ?? 8);
    }

    this.lastHitTarget = target;
    this.targetDisplayTimer = 6.0;

    // Floating 3D-projected damage number
    const kind: FloatingTextKind =
      opts.kindOverride ??
      (isExecute || opts.isCrit ? 'crit' : opts.isHeavy ? 'heavy' : 'normal');
    this.spawnFloatingText(
      target.x,
      target.y + target.scale * 2.5,
      target.z,
      opts.isCrit || isExecute ? `${finalDmg}!` : `${finalDmg}`,
      kind,
      isExecute ? 'EXECUTE' : opts.isCrit ? 'CRIT' : opts.stunSec ? 'STUN' : undefined,
    );

    // 3D Impact Spark / Blood Ember Burst
    this.vfx.spawnBurst({
      x: target.x,
      y: target.y + target.scale * 1.4,
      z: target.z,
      color: opts.isCrit ? '#FBBF24' : '#EF4444',
      secondaryColor: opts.isCrit ? '#FEF08A' : '#F97316',
      count: opts.isCrit ? 18 : opts.isHeavy ? 14 : 9,
      speed: opts.isCrit ? 7.8 : 5.4,
      upwardBias: opts.isCrit ? 5.8 : 4.2,
      size: opts.isCrit ? 1.35 : 0.95,
    });

    if (opts.isCrit || opts.isHeavy) {
      this.hitStopTimer = Math.max(this.hitStopTimer, opts.isCrit ? 0.048 : 0.036);
    }

    // Rally pack mates to focus target
    this.aiDinos.forEach((ally) => {
      if (ally.isPackMate && ally.state !== 'dying') {
        ally.state = 'chase';
        ally.targetX = target.x;
        ally.targetZ = target.z;
        ally.stateTimer = 5.5;
      }
    });

    // Elite Half-HP Nephalem Glory Orb Drop
    if (
      target.isElite &&
      !target.droppedHalfHpOrb &&
      target.health > 0 &&
      target.health <= target.maxHealth * 0.5
    ) {
      target.droppedHalfHpOrb = true;
      this.spawnGloryOrb(target.x, target.y, target.z);
    }

    // Electrified Elite Affix: radiating lightning spark orbs when struck!
    if (
      target.isElite &&
      target.health > 0 &&
      target.elementalAffixes.includes('electrified') &&
      target.electrifiedCd <= 0
    ) {
      target.electrifiedCd = 1.15;
      const sparkCount = 4;
      const baseAngle = Math.random() * Math.PI * 2;
      for (let s = 0; s < sparkCount; s++) {
        const a = baseAngle + (s / sparkCount) * Math.PI * 2;
        const spd = 7.4;
        this.hazardSystem.spawn({
          kind: 'electric_spark',
          x: target.x + Math.cos(a) * 1.1,
          y: target.y,
          z: target.z + Math.sin(a) * 1.1,
          vx: Math.cos(a) * spd,
          vz: Math.sin(a) * spd,
          radius: 1.05,
          duration: 2.3,
          damage: Math.round(SPECIES_CATALOG[target.species].attackDamage * 0.34),
        });
      }
      this.audio.playConduitZap();
    }

    // Nephalem Glory Golden Chain Shockwave on Attack
    if (
      this.nephalemGloryStacks > 0 &&
      this.gloryProcCd <= 0 &&
      opts.kindOverride !== 'fury'
    ) {
      this.gloryProcCd = 0.65;
      const chainRadius = 5.5 + this.nephalemGloryStacks * 1.1;
      this.vfx.spawnShockwave({
        x: target.x,
        y: target.y + 0.15,
        z: target.z,
        color: '#FDE047',
        startScale: 0.7,
        endScale: chainRadius * 0.8,
        duration: 0.32,
      });
      for (let j = this.aiDinos.length - 1; j >= 0; j--) {
        const other = this.aiDinos[j];
        if (
          other === target ||
          other.isPackMate ||
          other.state === 'dying'
        ) {
          continue;
        }
        if (Math.hypot(other.x - target.x, other.z - target.z) <= chainRadius) {
          const bonusDmg = Math.max(
            4,
            Math.round(finalDmg * (0.28 + this.nephalemGloryStacks * 0.08)),
          );
          other.health -= bonusDmg;
          other.hitReactAnim = 0.7;
          this.lightningPool.spawnArc(
            target.x,
            target.y + 1.3,
            target.z,
            other.x,
            other.y + 1.3,
            other.z,
            '#FDE047',
            0.22,
          );
          this.spawnFloatingText(
            other.x,
            other.y + other.scale * 2.1,
            other.z,
            `${bonusDmg}`,
            'dna',
            'GLORY',
          );
          if (other.health <= 0) {
            this.triggerAiDeath(other);
          }
        }
      }
    }

    if (target.health <= 0) {
      this.triggerAiDeath(target);
    } else if (target.state !== 'windup') {
      const targetSpec = SPECIES_CATALOG[target.species];
      target.state =
        targetSpec.diet === 'herbivore' && !target.isElite ? 'flee' : 'chase';
      target.stateTimer = 7.0;
    }
  }

  /**
   * LMB / [F]: 3-Hit Primary Melee Combo generating Fury
   */
export function triggerAttack(this: DinoSimEngine, override?: SkillCastOverride): void {
    if (this.mode !== 'playing' || this.attackCooldown > 0) return;
    if (this.isSleeping) this.isSleeping = false;
    this.audio.unlock();
    applySkillAimFacing(this, override, 12);
    const spec = SPECIES_CATALOG[this.species];
    const stage = getLifeStageForGrowth(this.growth);

    // Advance 3-hit combo chain
    this.comboStep = this.comboResetTimer > 0 ? (this.comboStep % 3) + 1 : 1;
    this.comboResetTimer = COMBO_WINDOW;

    let speedFactor = this.frenzyTimer > 0 ? 0.8 : 1.0;
    if (this.activeShrineType === 'frenzy' && this.activeShrineTimer > 0) {
      speedFactor *= 0.68;
    }
    const baseCd =
      this.species === 'raptor'
        ? 0.34
        : this.comboStep === 3
          ? 0.56
          : 0.42;
    this.attackMaxCooldown = baseCd * speedFactor;
    this.attackCooldown = this.attackMaxCooldown;
    this.attackAnim = 1.0;
    if (this.comboStep === 3) {
      this.martialKickSide = this.martialKickSide === 1 ? -1 : 1;
    }

    // Slight forward combat step on attack
    const fx = Math.sin(this.pHeading);
    const fz = Math.cos(this.pHeading);
    this.heavyLungeVel = Math.max(this.heavyLungeVel, this.comboStep === 3 ? 11.5 : 5.4);

    // Spawn Crescent Slash Arc VFX + Wuxia Directional Sonic Qi Ring on Combo 3
    const slashColor =
      this.comboStep === 3
        ? '#F97316'
        : this.frenzyTimer > 0
          ? '#FBBF24'
          : '#F59E0B';
    this.vfx.spawnSlash({
      x: this.px + fx * (1.35 * stage.scaleFactor),
      y: this.py + 1.35 * stage.scaleFactor,
      z: this.pz + fz * (1.35 * stage.scaleFactor),
      heading: this.pHeading,
      color: slashColor,
      scale: (this.comboStep === 3 ? 2.15 : 1.65) * stage.scaleFactor,
      comboStep: this.comboStep,
    });
    if (this.comboStep === 3 && this.physicsIk.wuxiaCombatEnabled) {
      this.vfx.spawnSonicAirRing({
        x: this.px + fx * (1.85 * stage.scaleFactor),
        y: this.py + 1.45 * stage.scaleFactor,
        z: this.pz + fz * (1.85 * stage.scaleFactor),
        dirX: fx,
        dirY: 0.18,
        dirZ: fz,
        color: '#38BDF8',
        startScale: 0.55,
        endScale: 3.8 * stage.scaleFactor,
        duration: 0.34,
      });
    }

    const comboMult =
      this.comboStep === 1 ? 1.0 : this.comboStep === 2 ? 1.16 : 1.52;
    const reach =
      spec.attackRange *
      (0.78 + stage.scaleFactor * 0.48) *
      (this.comboStep === 3 ? 1.18 : 1.0);

    let hitSomething = false;
    let landedCrit = false;

    for (let i = this.aiDinos.length - 1; i >= 0; i--) {
      const target = this.aiDinos[i];
      if (target.isPackMate || target.state === 'dying') continue;
      const dx = target.x - this.px;
      const dz = target.z - this.pz;
      const dist = Math.hypot(dx, dz);
      if (dist > reach + target.scale * 1.45) continue;
      const dot = (dx * fx + dz * fz) / (dist || 1);
      if (dot < 0.05 && dist > 2.4) continue;

      hitSomething = true;
      const guaranteedCrit = this.comboStep === 3 && target.stunTimer > 0;
      const isCrit =
        guaranteedCrit ||
        Math.random() < this.getCritChance(this.comboStep === 3 ? 0.14 : 0);
      if (isCrit) landedCrit = true;

      const dmg =
        spec.attackDamage *
        this.getDamageMultiplier() *
        comboMult *
        (isCrit ? this.getCritMultiplier(1.85) : 1.0);

      this.applyDamageToTarget(target, dmg, {
        isCrit,
        isHeavy: this.comboStep === 3,
        knockback: this.comboStep === 3 ? 14.5 : 4.6,
        bleedSec: this.species === 'raptor' && this.comboStep >= 2 ? 3.5 : 0,
        bleedDps: Math.round(spec.attackDamage * 0.32),
        sourceX: this.px,
        sourceZ: this.pz,
      });

      // Combo 3 cleaves up to 3 targets; Combo 1-2 cleave up to 2 close targets
      if (this.comboStep < 3) break;
    }

    if (hitSomething) {
      const furyGain = this.comboStep === 3 ? 22 : 14;
      this.gainFury(furyGain);
      this.camShake = Math.max(
        this.camShake,
        landedCrit ? 0.48 : this.comboStep === 3 ? 0.36 : 0.22,
      );
      if (this.comboStep === 3) {
        this.vfx.spawnShockwave({
          x: this.px + fx * 2.0,
          y: this.py,
          z: this.pz + fz * 2.0,
          color: '#F97316',
          startScale: 0.7,
          endScale: 4.5,
          duration: 0.32,
        });
        this.triggerWuxiaBanner(
          'PHI LONG TẠI THIÊN · FLYING KICK!',
          '2-Bone IK High Roundhouse Finisher + Qi Knockback',
          '#38BDF8',
          landedCrit,
        );
      }
    } else {
      const foraged = this.tryForageNearestBerry();
      if (foraged) hitSomething = true;
    }

    // Physical melee interaction with dynamic boulders, trees & rocks
    const hitBoulders = this.physicsWorld.hitBouldersInCone(
      this.px,
      this.pz,
      fx,
      fz,
      reach + 1.2,
      0.1,
      this.comboStep === 3 ? 58 : 34,
      this.comboStep === 3 ? 20 : 10,
      this.physicsIk,
    );
    if (hitBoulders > 0) hitSomething = true;

    const hitProps = this.world.applyPropImpactInRadius(
      this.px + fx * (1.8 * stage.scaleFactor),
      this.pz + fz * (1.8 * stage.scaleFactor),
      reach * 0.85,
      fx,
      fz,
      this.comboStep === 3 ? 0.95 : 0.48,
      this.comboStep === 3,
      (evt) => this.handlePropImpact(evt),
    );
    if (hitProps > 0) hitSomething = true;

    const hitSpecial = hitNearbyInteractiveProps(
      this,
      this.px + fx * (1.8 * stage.scaleFactor),
      this.pz + fz * (1.8 * stage.scaleFactor),
      reach * 0.95,
      this.comboStep === 3 ? 2 : 1,
    );
    if (hitSpecial) hitSomething = true;

    if (this.inWater) {
      this.world.addWaterRipple(
        this.px + fx * 1.6,
        this.pz + fz * 1.6,
        this.comboStep === 3 ? 0.28 : 0.16,
        this.comboStep === 3 ? 11 : 7.5,
      );
    }

    this.audio.playSlash(this.comboStep, hitSomething, landedCrit);
    this.pushHudSnapshot();
  }

  /**
   * RMB / [1]: Species-Specific Heavy Fury Finisher (Crushing Jaws / Pounce Rend / Horn Gore / Tidal Rupture)
   */
export function triggerHeavySkill(this: DinoSimEngine, override?: SkillCastOverride): void {
    if (this.mode !== 'playing' || this.heavyCooldown > 0) return;
    if (this.isSleeping) this.isSleeping = false;
    const spec = SPECIES_CATALOG[this.species];
    const cost = Math.round(spec.combatKit.heavyFuryCost * this.getFuryCostMult());
    if (this.fury < cost) {
      this.emitToast(
        'Not Enough Fury',
        `${spec.combatKit.heavyName} requires ${cost} Fury. Land primary strikes to build Fury.`,
        'warning',
      );
      return;
    }
    this.audio.unlock();
    this.clearAutoChase();
    applySkillAimFacing(this, override, 15);
    this.fury = Math.max(0, this.fury - cost);
    this.heavyCooldown = spec.combatKit.heavyCooldown;
    this.heavyAnim = 1.0;
    this.heavyImpactPending = true;
    this.heavyImpactDelay = 0.22; // Lands right on the slam peak!
    this.heavyLungeVel =
      this.species === 'raptor' || this.species === 'pteranodon'
        ? 23
        : this.species === 'triceratops' || this.species === 'quetzalcoatlus'
          ? 24
          : 16;

    if (spec.domain === 'sky' && this.isFlying) {
      this.targetFlightAltitude = Math.max(1.8, this.targetFlightAltitude * 0.28);
      this.playerBody.vy = -12.5;
    } else if (spec.domain === 'aquatic' && this.inWater) {
      this.targetSwimDepth = 0;
      this.playerBody.vy = 9.2;
      this.world.addWaterRipple(this.px, this.pz, 0.42, 14);
    }

    this.audio.playDash();
    this.pushHudSnapshot();
  }

export function resolveHeavySkillImpact(this: DinoSimEngine): void {
    const spec = SPECIES_CATALOG[this.species];
    const stage = getLifeStageForGrowth(this.growth);
    const aoeMult = this.getAoeMult();
    const fx = Math.sin(this.pHeading);
    const fz = Math.cos(this.pHeading);
    const impactX = this.px + fx * (2.6 * stage.scaleFactor);
    const impactZ = this.pz + fz * (2.6 * stage.scaleFactor);
    const groundAtImpact = getTerrainHeight(impactX, impactZ);
    const impactY = this.isFlying
      ? Math.max(groundAtImpact, this.py - 0.5)
      : Math.max(WATER_LEVEL - 0.3, groundAtImpact);

    // Big fiery overhead slash + molten ground shockwave + debris burst
    this.vfx.spawnSlash({
      x: impactX,
      y: impactY + 1.45 * stage.scaleFactor,
      z: impactZ,
      heading: this.pHeading,
      color: '#EF4444',
      scale: 2.8 * stage.scaleFactor * aoeMult,
      comboStep: 3,
      duration: 0.32,
    });
    this.vfx.spawnShockwave({
      x: impactX,
      y: impactY,
      z: impactZ,
      color: '#F59E0B',
      startScale: 1.0,
      endScale: 7.4 * stage.scaleFactor * aoeMult,
      duration: 0.48,
    });
    if (this.physicsIk.wuxiaCombatEnabled) {
      this.vfx.spawnSonicAirRing({
        x: impactX,
        y: impactY + 1.35 * stage.scaleFactor,
        z: impactZ,
        dirX: fx,
        dirY: 0.12,
        dirZ: fz,
        color: '#FBBF24',
        startScale: 0.8,
        endScale: 5.8 * stage.scaleFactor * aoeMult,
        duration: 0.42,
      });
      this.triggerWuxiaBanner(
        'GIÁNG LONG THẬP BÁT CHƯỞNG · DRAGON PALM!',
        'Explosive Qi Shockwave & Rigid-Body Launch',
        '#F59E0B',
        true,
      );
    }
    this.vfx.spawnBurst({
      x: impactX,
      y: impactY + 0.6,
      z: impactZ,
      color: '#F97316',
      secondaryColor: '#FDE047',
      count: 24,
      speed: 8.5,
      upwardBias: 6.4,
      size: 1.4,
    });

    this.camShake = 0.62;
    this.audio.playHeavyImpact();

    const aoeRadius =
      (spec.attackRange + 2.4) * (0.85 + stage.scaleFactor * 0.45) * aoeMult;
    for (let i = this.aiDinos.length - 1; i >= 0; i--) {
      const target = this.aiDinos[i];
      if (target.isPackMate || target.state === 'dying') continue;
      const dist = Math.hypot(target.x - impactX, target.z - impactZ);
      if (dist > aoeRadius + target.scale * 1.3) continue;

      const isCrit = Math.random() < this.getCritChance(0.18);
      const dmg =
        spec.attackDamage *
        this.getDamageMultiplier() *
        2.15 *
        (isCrit ? this.getCritMultiplier(1.8) : 1.0);

      this.applyDamageToTarget(target, dmg, {
        isCrit,
        isHeavy: true,
        knockback: 18,
        stunSec: 1.9 + this.getBonusStunSec(),
        bleedSec: this.species === 'raptor' ? 5.0 : 0,
        bleedDps: Math.round(spec.attackDamage * 0.42),
        sourceX: this.px,
        sourceZ: this.pz,
      });
    }
    // Launch nearby boulders & ragdolls with heavy kinetic shockwave + fell trees & spark rocks
    this.physicsWorld.applyRadialImpulse(
      impactX,
      impactY + 0.6,
      impactZ,
      aoeRadius * 1.35,
      82,
      36,
      this.physicsIk,
      [],
      true,
    );
    this.world.applyPropImpactInRadius(
      impactX,
      impactZ,
      aoeRadius * 1.15,
      fx,
      fz,
      1.15,
      true,
      (evt) => this.handlePropImpact(evt),
    );
    hitNearbyInteractiveProps(this, impactX, impactZ, aoeRadius * 1.15, 3);
    if (this.inWater || impactY < WATER_LEVEL + 0.6) {
      this.world.addWaterRipple(impactX, impactZ, 0.38, 15);
    }
    this.pushHudSnapshot();
  }

  /**
   * [2]: 360° Tail Shatter / Whirlwind Sweep (AoE Knockback & Bleed)
   */
export function triggerTailWhip(this: DinoSimEngine, override?: SkillCastOverride): void {
    if (this.mode !== 'playing' || this.whirlCooldown > 0) return;
    if (this.isSleeping) this.isSleeping = false;
    const spec = SPECIES_CATALOG[this.species];
    const cost = Math.round(spec.combatKit.whirlFuryCost * this.getFuryCostMult());
    if (this.fury < cost) {
      this.emitToast(
        'Not Enough Fury',
        `${spec.combatKit.whirlName} requires ${cost} Fury.`,
        'warning',
      );
      return;
    }
    this.audio.unlock();
    applySkillAimFacing(this, override, 11);
    const stage = getLifeStageForGrowth(this.growth);
    const aoeMult = this.getAoeMult();
    this.fury = Math.max(0, this.fury - cost);
    this.whirlCooldown = spec.combatKit.whirlCooldown;
    this.whirlAnim = 1.0;

    // 360 spinning slash ring + wind shockwave
    this.vfx.spawnSlash({
      x: this.px,
      y: this.py + 1.15 * stage.scaleFactor,
      z: this.pz,
      heading: this.pHeading,
      color: '#FBBF24',
      scale: 3.1 * stage.scaleFactor * aoeMult,
      comboStep: 3,
      fullCircle: true,
      duration: 0.36,
    });
    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py,
      z: this.pz,
      color: '#EA580C',
      startScale: 1.2,
      endScale: 6.4 * stage.scaleFactor * aoeMult,
      duration: 0.4,
    });
    if (this.physicsIk.wuxiaCombatEnabled) {
      this.vfx.spawnSonicAirRing({
        x: this.px,
        y: this.py + 1.2 * stage.scaleFactor,
        z: this.pz,
        dirX: Math.sin(this.pHeading),
        dirY: 0.25,
        dirZ: Math.cos(this.pHeading),
        color: '#FBBF24',
        startScale: 0.9,
        endScale: 5.4 * stage.scaleFactor * aoeMult,
        duration: 0.38,
      });
      this.triggerWuxiaBanner(
        'THẦN LONG BÁI VĨ · DRAGON TAIL SWEEP!',
        '4-Node FABRIK Tail Whip & 360° Cyclone Impulse',
        '#FBBF24',
        false,
      );
    }
    this.audio.playTailWhip();
    this.camShake = 0.38;

    const radius =
      (spec.attackRange + 1.8) * (0.85 + stage.scaleFactor * 0.4) * aoeMult;
    for (let i = this.aiDinos.length - 1; i >= 0; i--) {
      const target = this.aiDinos[i];
      if (target.isPackMate || target.state === 'dying') continue;
      const dist = Math.hypot(target.x - this.px, target.z - this.pz);
      if (dist > radius + target.scale * 1.2) continue;

      const isCrit = Math.random() < this.getCritChance(0.08);
      const dmg =
        spec.attackDamage *
        this.getDamageMultiplier() *
        1.42 *
        (isCrit ? this.getCritMultiplier(1.75) : 1.0);
      this.applyDamageToTarget(target, dmg, {
        isCrit,
        isHeavy: true,
        knockback: 16.5,
        stunSec: this.getBonusStunSec() > 0 ? 0.7 + this.getBonusStunSec() : 0,
        bleedSec: 4.5,
        bleedDps: Math.round(spec.attackDamage * 0.36),
        sourceX: this.px,
        sourceZ: this.pz,
      });
    }
    // Spin-launch nearby boulders outward & knock down surrounding trees
    this.physicsWorld.applyRadialImpulse(
      this.px,
      this.py + 0.8,
      this.pz,
      radius * 1.4,
      78,
      30,
      this.physicsIk,
      [],
      true,
    );
    this.world.applyPropImpactInRadius(
      this.px,
      this.pz,
      radius * 1.15,
      Math.sin(this.pHeading),
      Math.cos(this.pHeading),
      1.05,
      true,
      (evt) => this.handlePropImpact(evt),
    );
    hitNearbyInteractiveProps(this, this.px, this.pz, radius * 1.15, 2);
    if (this.inWater) {
      this.world.addWaterRipple(this.px, this.pz, 0.34, 14);
    }
    this.pushHudSnapshot();
  }

  /**
   * [3] / [R]: Apex War Cry — Grants Frenzy Buff, +25 Fury, Fears Prey, Rallies Pack
   */
export function triggerRoar(this: DinoSimEngine, override?: SkillCastOverride): void {
    if (this.mode !== 'playing' || this.roarCooldown > 0) return;
    if (this.isSleeping) this.isSleeping = false;
    this.audio.unlock();
    applySkillAimFacing(this, override, 14);
    const spec = SPECIES_CATALOG[this.species];
    this.roarCooldown = ROAR_COOLDOWN;
    this.roarAnim = 1.0;
    this.roarRingTimer = 1.0;
    this.frenzyTimer = this.skillRanks.cataclysm_wrath > 0 ? 9.0 : 6.0;
    this.wrathPulseAccum = 0;
    const gained = this.gainFury(25);
    this.camShake = 0.34;

    this.roarRing.visible = true;
    this.roarRing.position.set(this.px, this.py + 0.35, this.pz);
    this.roarRing.scale.setScalar(1);

    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py,
      z: this.pz,
      color: '#DC2626',
      startScale: 1.0,
      endScale: 12.5,
      duration: 0.65,
    });
    this.vfx.spawnBurst({
      x: this.px,
      y: this.py + 1.8,
      z: this.pz,
      color: '#F59E0B',
      secondaryColor: '#EF4444',
      count: 16,
      speed: 5.2,
      upwardBias: 5.5,
      size: 1.05,
    });
    this.spawnFloatingText(
      this.px,
      this.py + 2.6,
      this.pz,
      `+${gained} FURY`,
      'fury',
      this.skillRanks.cataclysm_wrath > 0 ? 'PRIMAL WRATH' : 'FRENZY',
    );

    this.audio.playRoar(spec.roarPitchHz, this.growth / 100);
    this.coop.broadcastEvent({ kind: 'roar' });

    this.aiDinos.forEach((d) => {
      if (d.state === 'dying') return;
      const dist = Math.hypot(d.x - this.px, d.z - this.pz);
      if (d.isPackMate && dist < 35) {
        d.roarAnim = 0.9;
      } else if (!d.isPackMate && dist < 24) {
        if (SPECIES_CATALOG[d.species].diet === 'herbivore' && !d.isElite) {
          d.state = 'flee';
          d.stateTimer = 5.5;
        } else if (dist < 11) {
          // Interrupt nearby enemy windup & stagger briefly!
          d.stunTimer = Math.max(d.stunTimer, d.isElite ? 0.65 : 1.15);
          if (d.state === 'windup') {
            d.state = 'chase';
            d.windupTimer = 0;
            if (d.telegraphRing) d.telegraphRing.visible = false;
          }
        }
      }
    });
    // Acoustic roar shockwave nudges boulders & ragdolls
    this.physicsWorld.applyRadialImpulse(
      this.px,
      this.py + 1.0,
      this.pz,
      14,
      46,
      18,
      this.physicsIk,
      [],
      true,
    );

    const ridgeDist = Math.hypot(
      this.px - RIDGE_CENTER.x,
      this.pz - RIDGE_CENTER.z,
    );
    if (ridgeDist < 54 && this.py > 7.5) {
      this.advanceQuest('roar_ridge', 1);
    }
    this.pushHudSnapshot();
  }

  /**
   * [4] / [Space]: Primal Evade Dash with Invulnerability Frames
   */
export function triggerDash(this: DinoSimEngine, override?: SkillCastOverride): void {
    if (this.mode !== 'playing' || this.dashCooldown > 0) return;
    if (this.isSleeping) this.isSleeping = false;
    this.audio.unlock();
    this.clearAutoChase();
    this.dashCooldown = this.getDashMaxCooldown();
    this.dashAnim = 1.0;
    this.dashInvulnTimer = 0.38;
    this.stamina = Math.max(0, this.stamina - 14);

    if (override?.aimDirX !== undefined && override?.aimDirZ !== undefined) {
      const len = Math.hypot(override.aimDirX, override.aimDirZ) || 1;
      this.dashDirX = override.aimDirX / len;
      this.dashDirZ = override.aimDirZ / len;
      this.pHeading = Math.atan2(this.dashDirX, this.dashDirZ);
      this.playerRig.root.rotation.y = this.pHeading;
    } else {
      // Dash along movement stick / WASD (when active) if held; else toward cursor or current heading
      let inputX = this.touchMoveX;
      let inputZ = this.touchMoveY;
      const allowWasd = this.desktopControlScheme === 'wasd_1234';
      if ((allowWasd && this.keys.has('KeyW')) || this.keys.has('ArrowUp')) inputZ += 1;
      if ((allowWasd && this.keys.has('KeyS')) || this.keys.has('ArrowDown')) inputZ -= 1;
      if ((allowWasd && this.keys.has('KeyA')) || this.keys.has('ArrowLeft')) inputX -= 1;
      if ((allowWasd && this.keys.has('KeyD')) || this.keys.has('ArrowRight')) inputX += 1;

      if (Math.hypot(inputX, inputZ) > 0.1) {
        _forward.set(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
        _right.set(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));
        _moveDir
          .set(0, 0, 0)
          .addScaledVector(_forward, inputZ)
          .addScaledVector(_right, inputX)
          .normalize();
        this.dashDirX = _moveDir.x;
        this.dashDirZ = _moveDir.z;
        this.pHeading = Math.atan2(this.dashDirX, this.dashDirZ);
      } else {
        if (!override?.autoAim) {
          this.faceCursorForCombat(false);
        }
        this.dashDirX = Math.sin(this.pHeading);
        this.dashDirZ = Math.cos(this.pHeading);
      }
    }

    this.vfx.spawnBurst({
      x: this.px,
      y: this.py + 0.5,
      z: this.pz,
      color: '#D6B88C',
      secondaryColor: '#F59E0B',
      count: 14,
      speed: 5.5,
      upwardBias: 3.0,
      size: 1.0,
      duration: 0.35,
    });

    // Wuxia Khinh Công (Qinggong Sky Vault) when dashing in combat or near enemies/boulders
    if (this.physicsIk.wuxiaCombatEnabled && !this.inWater) {
      const nearEnemy = this.aiDinos.some(
        (d) =>
          !d.isPackMate &&
          d.state !== 'dying' &&
          Math.hypot(d.x - this.px, d.z - this.pz) < 11.5,
      );
      const nearBoulder = this.physicsWorld.boulders.some(
        (b) => Math.hypot(b.body.x - this.px, b.body.z - this.pz) < 8.5,
      );
      if (nearEnemy || nearBoulder || this.comboResetTimer > 0) {
        this.qinggongVaultCount++;
        this.qinggongAirTimer = 0.52;
        this.martialKickSide = this.martialKickSide === 1 ? -1 : 1;
        this.playerBody.vy = Math.max(this.playerBody.vy, 11.8);
        this.playerBody.grounded = false;
        this.vfx.spawnSonicAirRing({
          x: this.px,
          y: this.py + 0.45,
          z: this.pz,
          dirX: 0,
          dirY: 1,
          dirZ: 0,
          color: '#38BDF8',
          startScale: 0.65,
          endScale: 4.6,
          duration: 0.4,
        });
        this.triggerWuxiaBanner(
          'LĂNG KHÔNG HƯ ĐỘ · QINGGONG SKY VAULT!',
          'Weightless Mid-Air Leap & Aerial Flying Kick Stance',
          '#38BDF8',
          false,
        );
      }
    }

    hitNearbyInteractiveProps(
      this,
      this.px + this.dashDirX * 1.8,
      this.pz + this.dashDirZ * 1.8,
      2.8,
      2,
    );
    this.audio.playDash();
    this.pushHudSnapshot();
  }

  /**
   * [Q]: Bottomless Primal Healing Potion (Diablo III Q-slot)
   */
export function triggerPotion(this: DinoSimEngine): void {
    if (this.mode !== 'playing' || this.potionCooldown > 0) return;
    if (this.health >= this.maxHealth) {
      this.emitToast('Full Health', 'Your vitality orb is already full.', 'info');
      return;
    }
    this.audio.unlock();
    this.potionCooldown = POTION_COOLDOWN;
    const healAmt = Math.round(this.maxHealth * 0.45);
    this.health = Math.min(this.maxHealth, this.health + healAmt);
    this.hurtFlash = 0;

    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py,
      z: this.pz,
      color: '#22C55E',
      startScale: 0.6,
      endScale: 4.8,
      duration: 0.45,
    });
    this.vfx.spawnBurst({
      x: this.px,
      y: this.py + 0.7,
      z: this.pz,
      color: '#4ADE80',
      secondaryColor: '#EF4444',
      count: 18,
      speed: 2.8,
      upwardBias: 7.2,
      gravity: 4.0,
      size: 1.0,
      duration: 0.62,
    });
    this.spawnFloatingText(
      this.px,
      this.py + 2.4,
      this.pz,
      `+${healAmt} HP`,
      'heal',
      this.skillRanks.bastion_sovereign > 0 ? 'SOVEREIGN VIGOR' : undefined,
    );

    // Alpha Sovereign Capstone: Potion also heals War Pack & grants 3s Vigor
    if (this.skillRanks.bastion_sovereign > 0) {
      this.vigorTimer = 3.0;
      this.aiDinos.forEach((ally) => {
        if (ally.isPackMate && ally.state !== 'dying') {
          ally.health = Math.min(
            ally.maxHealth,
            ally.health + Math.round(ally.maxHealth * 0.5),
          );
        }
      });
    }

    this.audio.playPotion();
    this.pushHudSnapshot();
  }

  /**
   * [V]: Frenzy Barrage (Ferocity Tier 3 Active) — 4-Hit Rapid Alternating Flurry
   */
export function triggerBarrage(this: DinoSimEngine, override?: SkillCastOverride): void {
    if (this.mode !== 'playing' || this.barrageCooldown > 0) return;
    const rank = this.skillRanks.ferocity_barrage;
    if (rank <= 0) {
      this.emitToast(
        'Frenzy Barrage Locked',
        'Open the Skill Tree [K] and unlock Ferocity Tier 3.',
        'info',
      );
      return;
    }
    const cost = Math.round(22 * this.getFuryCostMult());
    if (this.fury < cost) {
      this.emitToast(
        'Not Enough Fury',
        `Frenzy Barrage requires ${cost} Fury.`,
        'warning',
      );
      return;
    }
    this.audio.unlock();
    this.clearAutoChase();
    applySkillAimFacing(this, override, 13);
    this.fury = Math.max(0, this.fury - cost);
    this.barrageCooldown = BARRAGE_COOLDOWN;
    this.flurryAnim = 1.0;
    this.barrageHitsRemaining = 4;
    this.barrageHitTimer = 0.04;
    this.barrageHitIndex = 0;
    this.heavyLungeVel = Math.max(this.heavyLungeVel, 12);
    this.pushHudSnapshot();
  }

export function resolveBarrageStrike(this: DinoSimEngine): void {
    const rank = Math.max(1, this.skillRanks.ferocity_barrage);
    const spec = SPECIES_CATALOG[this.species];
    const stage = getLifeStageForGrowth(this.growth);
    const step = this.barrageHitIndex + 1; // 1..4
    const fx = Math.sin(this.pHeading);
    const fz = Math.cos(this.pHeading);

    this.heavyLungeVel = Math.max(this.heavyLungeVel, 7.5);
    const sx = this.px + fx * (1.8 * stage.scaleFactor);
    const sz = this.pz + fz * (1.8 * stage.scaleFactor);
    if (step === 4) {
      this.vfx.spawnCrossSlash({
        x: sx,
        y: this.py + 1.35 * stage.scaleFactor,
        z: sz,
        heading: this.pHeading,
        color: '#DC2626',
        scale: 2.55 * stage.scaleFactor,
      });
    } else {
      this.vfx.spawnSlash({
        x: sx,
        y: this.py + 1.3 * stage.scaleFactor,
        z: sz,
        heading: this.pHeading,
        color: step % 2 === 1 ? '#EF4444' : '#F59E0B',
        scale: 2.0 * stage.scaleFactor,
        comboStep: step % 2 === 1 ? 1 : 2,
        duration: 0.2,
      });
    }

    const dmgScale = rank === 1 ? 0.68 : rank === 2 ? 0.86 : 1.05;
    const critBonus = rank >= 2 ? 0.1 : 0;
    const forceCrit = rank >= 3 && step === 4;
    const reach = (spec.attackRange + 1.4) * (0.82 + stage.scaleFactor * 0.45);
    let anyCrit = false;

    for (let i = this.aiDinos.length - 1; i >= 0; i--) {
      const target = this.aiDinos[i];
      if (target.isPackMate || target.state === 'dying') continue;
      const dx = target.x - this.px;
      const dz = target.z - this.pz;
      const dist = Math.hypot(dx, dz);
      if (dist > reach + target.scale * 1.4) continue;
      const dot = (dx * fx + dz * fz) / (dist || 1);
      if (dot < -0.1 && dist > 2.6) continue;

      const isCrit = forceCrit || Math.random() < this.getCritChance(critBonus);
      if (isCrit) anyCrit = true;
      const dmg =
        spec.attackDamage *
        this.getDamageMultiplier() *
        dmgScale *
        (isCrit ? this.getCritMultiplier(1.85) : 1.0);

      this.applyDamageToTarget(target, dmg, {
        isCrit,
        isHeavy: step === 4,
        knockback: step === 4 ? 14 : 3.5,
        bleedSec: 4.5,
        bleedDps: Math.round(spec.attackDamage * 0.4),
        sourceX: this.px,
        sourceZ: this.pz,
      });
    }

    this.camShake = Math.max(this.camShake, step === 4 ? 0.44 : 0.2);
    this.audio.playFlurryHit(step, anyCrit || step === 4);
  }

  /**
   * [T]: Cataclysm Leap (Cataclysm Tier 3 Active) — Airborne Meteor Crater Slam
   */
export function triggerCataclysmLeap(this: DinoSimEngine, override?: SkillCastOverride): void {
    if (this.mode !== 'playing' || this.leapCooldown > 0) return;
    const rank = this.skillRanks.cataclysm_leap;
    if (rank <= 0) {
      this.emitToast(
        'Cataclysm Leap Locked',
        'Open the Skill Tree [K] and unlock Cataclysm Tier 3.',
        'info',
      );
      return;
    }
    const cost = Math.round(35 * this.getFuryCostMult());
    if (this.fury < cost) {
      this.emitToast(
        'Not Enough Fury',
        `Cataclysm Leap requires ${cost} Fury.`,
        'warning',
      );
      return;
    }
    this.audio.unlock();
    this.clearAutoChase();
    const autoTarget = applySkillAimFacing(this, override, 16);
    this.fury = Math.max(0, this.fury - cost);
    this.leapCooldown = LEAP_COOLDOWN;
    this.ultimateAnim = 1.0;
    this.dashInvulnTimer = Math.max(this.dashInvulnTimer, 0.72);
    this.leapImpactPending = true;
    this.leapTotalDuration = 0.62;
    this.leapImpactDelay = this.leapTotalDuration; // Lands right on Phase 3 Crater Slam
    this.leapStartX = this.px;
    this.leapStartZ = this.pz;

    // Aimable Cataclysm Leap: honor Wild Rift drag vector, auto-aim target, or cursor coordinate (2.5..14.5u)
    let targetX = this.px + Math.sin(this.pHeading) * 9.5;
    let targetZ = this.pz + Math.cos(this.pHeading) * 9.5;
    if (override?.aimDirX !== undefined && override?.aimDirZ !== undefined) {
      const len = Math.hypot(override.aimDirX, override.aimDirZ) || 1;
      const dist = THREE.MathUtils.clamp((override.aimDistNorm ?? 0.65) * 14.5, 2.5, 14.5);
      targetX = this.px + (override.aimDirX / len) * dist;
      targetZ = this.pz + (override.aimDirZ / len) * dist;
    } else if (override?.autoAim) {
      if (autoTarget) {
        targetX = autoTarget.x;
        targetZ = autoTarget.z;
      }
    } else if (this.hoveredEnemy && this.hoveredEnemy.state !== 'dying') {
      targetX = this.hoveredEnemy.x;
      targetZ = this.hoveredEnemy.z;
    } else if (this.hasCursorHit) {
      targetX = this.cursorWorldX;
      targetZ = this.cursorWorldZ;
    }
    const ldx = targetX - this.px;
    const ldz = targetZ - this.pz;
    const lDist = Math.hypot(ldx, ldz);
    const clampedDist = THREE.MathUtils.clamp(lDist, 2.5, 14.5);
    const dirX = lDist > 0.05 ? ldx / lDist : Math.sin(this.pHeading);
    const dirZ = lDist > 0.05 ? ldz / lDist : Math.cos(this.pHeading);
    this.leapTargetX = THREE.MathUtils.clamp(
      this.px + dirX * clampedDist,
      -ISLAND_RADIUS + 2,
      ISLAND_RADIUS - 2,
    );
    this.leapTargetZ = THREE.MathUtils.clamp(
      this.pz + dirZ * clampedDist,
      -ISLAND_RADIUS + 2,
      ISLAND_RADIUS - 2,
    );
    this.pHeading = Math.atan2(dirX, dirZ);
    this.playerRig.root.rotation.y = this.pHeading;
    this.heavyLungeVel = 0;

    // Project fiery landing reticle onto the exact cursor destination
    const landY = Math.max(
      WATER_LEVEL - 0.35,
      getTerrainHeight(this.leapTargetX, this.leapTargetZ),
    );
    this.leapMarker.group.position.set(this.leapTargetX, landY, this.leapTargetZ);
    this.leapMarker.group.visible = true;

    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py,
      z: this.pz,
      color: '#F59E0B',
      startScale: 0.7,
      endScale: 4.5,
      duration: 0.32,
    });
    if (this.physicsIk.wuxiaCombatEnabled) {
      this.qinggongVaultCount++;
      this.vfx.spawnSonicAirRing({
        x: this.px,
        y: this.py + 0.8,
        z: this.pz,
        dirX: dirX,
        dirY: 0.65,
        dirZ: dirZ,
        color: '#F59E0B',
        startScale: 0.75,
        endScale: 5.5,
        duration: 0.45,
      });
      this.triggerWuxiaBanner(
        'THIÊN NGOẠI PHI TIÊN · METEOR QINGGONG!',
        'Soaring Heavens Vault -> Crater Shatter Drop',
        '#F59E0B',
        true,
      );
    }
    this.audio.playDash();
    this.pushHudSnapshot();
  }

export function resolveCataclysmLeapImpact(this: DinoSimEngine): void {
    this.leapMarker.group.visible = false;
    const rank = Math.max(1, this.skillRanks.cataclysm_leap);
    const spec = SPECIES_CATALOG[this.species];
    const stage = getLifeStageForGrowth(this.growth);
    const aoeMult = this.getAoeMult() * (1 + (rank - 1) * 0.14);
    const impactY = getTerrainHeight(this.px, this.pz);

    // Blazing Meteor Pillar + Double Crater Shockwave + 40 Ember Shards
    this.vfx.spawnMeteorPillar({
      x: this.px,
      y: impactY,
      z: this.pz,
      color: '#F97316',
      scale: 1.25 * stage.scaleFactor * aoeMult,
      duration: 0.75,
    });
    this.vfx.spawnShockwave({
      x: this.px,
      y: impactY,
      z: this.pz,
      color: '#EF4444',
      startScale: 1.4,
      endScale: 10.5 * stage.scaleFactor * aoeMult,
      duration: 0.62,
    });
    this.vfx.spawnShockwave({
      x: this.px,
      y: impactY + 0.12,
      z: this.pz,
      color: '#FDE047',
      startScale: 0.8,
      endScale: 7.8 * stage.scaleFactor * aoeMult,
      duration: 0.45,
    });
    this.vfx.spawnBurst({
      x: this.px,
      y: impactY + 0.9,
      z: this.pz,
      color: '#F97316',
      secondaryColor: '#FEF08A',
      count: 40,
      speed: 11.5,
      upwardBias: 8.5,
      size: 1.65,
      duration: 0.68,
    });

    this.camShake = 0.92;
    this.hitStopTimer = Math.max(this.hitStopTimer, 0.055);
    this.audio.playMeteorSlam();

    const dmgScale = rank === 1 ? 2.9 : rank === 2 ? 3.5 : 4.2;
    const stunBase = rank >= 3 ? 3.0 : 2.2;
    const radius = (spec.attackRange + 5.2) * (0.85 + stage.scaleFactor * 0.4) * aoeMult;

    for (let i = this.aiDinos.length - 1; i >= 0; i--) {
      const target = this.aiDinos[i];
      if (target.isPackMate || target.state === 'dying') continue;
      const dist = Math.hypot(target.x - this.px, target.z - this.pz);
      if (dist > radius + target.scale * 1.4) continue;

      const isCrit = Math.random() < this.getCritChance(0.25);
      const dmg =
        spec.attackDamage *
        this.getDamageMultiplier() *
        dmgScale *
        (isCrit ? this.getCritMultiplier(1.9) : 1.0);

      this.applyDamageToTarget(target, dmg, {
        isCrit,
        isHeavy: true,
        knockback: 24,
        stunSec: stunBase + this.getBonusStunSec(),
        sourceX: this.px,
        sourceZ: this.pz,
      });
    }
    // Massive crater kinetic blast on boulders, ragdolls, trees & water
    this.physicsWorld.applyRadialImpulse(
      this.px,
      impactY + 0.8,
      this.pz,
      radius * 1.5,
      135,
      62,
      this.physicsIk,
      [],
      true,
    );
    this.world.applyPropImpactInRadius(
      this.px,
      this.pz,
      radius * 1.25,
      Math.sin(this.pHeading),
      Math.cos(this.pHeading),
      1.45,
      true,
      (evt) => this.handlePropImpact(evt),
    );
    if (this.inWater || impactY < WATER_LEVEL + 0.8) {
      this.world.addWaterRipple(this.px, this.pz, 0.48, 19);
    }
    this.pushHudSnapshot();
  }

  /**
   * [G]: Ironhide Aegis (Bastion Tier 3 Active) — Fortified Guard & Thorns Counter
   */
export function triggerIronhideAegis(this: DinoSimEngine, override?: SkillCastOverride): void {
    if (this.mode !== 'playing' || this.aegisCooldown > 0) return;
    const rank = this.skillRanks.bastion_aegis;
    if (rank <= 0 && !this.physicsIk.wuxiaCombatEnabled) {
      this.emitToast(
        'Ironhide Aegis Locked',
        'Open the Skill Tree [K] and unlock Bastion Tier 3.',
        'info',
      );
      return;
    }
    this.audio.unlock();
    applySkillAimFacing(this, override, 11);
    this.aegisCooldown = AEGIS_COOLDOWN;
    this.aegisTimer = 3.2;
    this.aegisCounterCd = 0;

    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py,
      z: this.pz,
      color: '#34D399',
      startScale: 0.9,
      endScale: 5.5,
      duration: 0.45,
    });
    this.spawnFloatingText(
      this.px,
      this.py + 2.5,
      this.pz,
      this.physicsIk.wuxiaCombatEnabled ? 'TAI CHI GUARD' : 'IRONHIDE AEGIS',
      'heal',
    );
    this.audio.playAegisActivate();

    // Wuxia Tai Chi Force Redirect (Tả Lực Đả Lực): immediately deflect nearby boulders & encroaching enemies!
    if (this.physicsIk.wuxiaCombatEnabled) {
      this.triggerAegisCounterBlast();
    }
    this.pushHudSnapshot();
  }

export function triggerAegisCounterBlast(this: DinoSimEngine): void {
    const rank = Math.max(1, this.skillRanks.bastion_aegis);
    const spec = SPECIES_CATALOG[this.species];
    const stage = getLifeStageForGrowth(this.growth);
    this.aegisCounterCd = 0.65;
    this.deflectCount++;

    this.vfx.spawnShockwave({
      x: this.px,
      y: this.py,
      z: this.pz,
      color: '#34D399',
      startScale: 1.0,
      endScale: 8.2 * stage.scaleFactor,
      duration: 0.45,
    });
    if (this.physicsIk.wuxiaCombatEnabled) {
      this.vfx.spawnSonicAirRing({
        x: this.px,
        y: this.py + 1.25 * stage.scaleFactor,
        z: this.pz,
        dirX: Math.sin(this.pHeading),
        dirY: 0.2,
        dirZ: Math.cos(this.pHeading),
        color: '#34D399',
        startScale: 0.85,
        endScale: 6.4 * stage.scaleFactor,
        duration: 0.42,
      });
      this.triggerWuxiaBanner(
        'TẢ LỰC ĐẢ LỰC · TAI CHI DEFLECT!',
        'Circular Qi Guard Redirects Boulders & Attackers',
        '#34D399',
        true,
      );
    }
    this.vfx.spawnBurst({
      x: this.px,
      y: this.py + 1.3,
      z: this.pz,
      color: '#34D399',
      secondaryColor: '#F5C16C',
      count: 22,
      speed: 7.5,
      upwardBias: 5.2,
      size: 1.25,
    });
    this.spawnFloatingText(
      this.px,
      this.py + 2.8,
      this.pz,
      this.physicsIk.wuxiaCombatEnabled ? 'TAI CHI DEFLECT!' : 'COUNTER!',
      'dodge',
      'THORNS BLAST',
    );
    this.audio.playAegisCounter();
    this.camShake = Math.max(this.camShake, 0.42);

    const dmgScale = rank === 1 ? 1.4 : rank === 2 ? 1.95 : 2.55;
    const stunSec = (rank >= 2 ? 1.8 : 1.1) + this.getBonusStunSec();
    const radius = (spec.attackRange + 3.6) * this.getAoeMult();

    for (let i = this.aiDinos.length - 1; i >= 0; i--) {
      const target = this.aiDinos[i];
      if (target.isPackMate || target.state === 'dying') continue;
      if (Math.hypot(target.x - this.px, target.z - this.pz) > radius) continue;

      const isCrit = Math.random() < this.getCritChance(0.12);
      const dmg =
        spec.attackDamage *
        this.getDamageMultiplier() *
        dmgScale *
        (isCrit ? this.getCritMultiplier(1.75) : 1.0);
      this.applyDamageToTarget(target, dmg, {
        isCrit,
        isHeavy: true,
        knockback: 20,
        stunSec,
        sourceX: this.px,
        sourceZ: this.pz,
      });
    }

    // Redirect & launch nearby dynamic boulders outward like Tai Chi masters deflecting cannonballs
    this.physicsWorld.applyRadialImpulse(
      this.px,
      this.py + 0.9,
      this.pz,
      radius * 1.45,
      96,
      38,
      this.physicsIk,
      [],
      true,
    );

    if (rank >= 3) {
      const heal = Math.round(this.maxHealth * 0.1);
      this.health = Math.min(this.maxHealth, this.health + heal);
      this.spawnFloatingText(this.px, this.py + 2.1, this.pz, `+${heal} HP`, 'heal');
    }
  }

export function triggerInteract(this: DinoSimEngine): void {
    if (this.mode !== 'playing') return;
    this.audio.unlock();

    // 1. Activate nearby Primal Shrine
    for (let i = 0; i < this.shrines.length; i++) {
      const s = this.shrines[i];
      if (s.cooldown <= 0 && Math.hypot(s.x - this.px, s.z - this.pz) < 6.0) {
        this.activateShrine(s);
        return;
      }
    }

    // 1a. Collect nearby Wild Secret Egg
    const wildEggs = this.world.wildEggs ?? [];
    for (let i = 0; i < wildEggs.length; i++) {
      const egg = wildEggs[i];
      if (!egg.collected && Math.hypot(egg.x - this.px, egg.z - this.pz) < 4.2) {
        collectWildEggAt(this, egg);
        return;
      }
    }

    // 1b. Eat nearby Exotic Fruit / Glow Shroom / Radiant Superfruit / Supersteak / Banana
    if (this.world.exoticFoodNodes) {
      for (let i = 0; i < this.world.exoticFoodNodes.length; i++) {
        const fn = this.world.exoticFoodNodes[i];
        if (!fn.available) continue;
        if (Math.hypot(fn.x - this.px, fn.z - this.pz) < 4.6) {
          fn.available = false;
          fn.regrowTimer = fn.temporary ? 999999 : 38;
          this.world.updateExoticFoodNode?.(fn);
          const isSuper = fn.kind === 'superfruit' || fn.kind === 'supersteak';
          const isBanana = fn.kind === 'banana';
          const hungerGain = isSuper ? 48 : isBanana ? 24 : 30;
          const thirstGain = fn.kind === 'melon' ? 24 : isBanana ? 10 : 12;
          const healGain = isSuper ? 35 : isBanana ? 14 : 18;
          const growthGain = isSuper ? 12 : isBanana ? 5 : 6.5;
          const dnaGain = isSuper ? 18 : 8;
          this.hunger = Math.min(100, this.hunger + hungerGain);
          this.thirst = Math.min(100, this.thirst + thirstGain);
          this.health = Math.min(this.maxHealth, this.health + healGain);
          this.addGrowth(growthGain);
          this.addDna(dnaGain);
          this.audio.playFruitChomp();
          this.advanceQuest('eat', 1);
          this.vfx.spawnBurst({
            x: fn.x,
            y: fn.y + 0.6,
            z: fn.z,
            color: isSuper ? '#FDE047' : isBanana ? '#FACC15' : '#4ADE80',
            count: 12,
            speed: 4.8,
          });
          this.spawnFloatingText(fn.x, fn.y + 2.0, fn.z, `+${hungerGain} ${fn.label.toUpperCase()}`, 'heal');
          this.emitToast(
            `Đã ăn ${fn.label}`,
            `+${hungerGain} No · +${thirstGain} Nước · +${growthGain}% Lớn · +${dnaGain} DNA`,
            'reward',
          );
          this.pushHudSnapshot();
          return;
        }
      }
    }

    // 1b2. Shake nearby Banana Tree to drop fruit
    const bananaTrees = this.world.bananaTreeNodes ?? [];
    for (let i = 0; i < bananaTrees.length; i++) {
      const tree = bananaTrees[i];
      if (tree.hasFruit && Math.hypot(tree.x - this.px, tree.z - this.pz) < 4.4) {
        if (shakeBananaTree(this, tree)) {
          return;
        }
      }
    }

    // 1c. Mud Bath at Mudpool (Camouflage + Stamina + Cool Down)
    const mudpools = this.world.landmarks?.mudpools ?? [];
    for (let i = 0; i < mudpools.length; i++) {
      const mp = mudpools[i];
      if (Math.hypot(mp.x - this.px, mp.z - this.pz) < mp.radius + 2.4) {
        this.mudBathTimer = 25;
        this.stamina = Math.min(100, this.stamina + 45);
        this.health = Math.min(this.maxHealth, this.health + 22);
        this.audio.playMudSplash();
        this.vfx.spawnBurst({
          x: this.px,
          y: this.py + 0.4,
          z: this.pz,
          color: '#6B4C35',
          count: 14,
          speed: 5.2,
        });
        this.spawnFloatingText(this.px, this.py + 2.2, this.pz, 'MUD CAMOUFLAGE!', 'heal');
        this.emitToast(
          'Mud Bath',
          'Camouflage active (25s) · +45 Stamina · +22 Health',
          'info',
        );
        this.pushHudSnapshot();
        return;
      }
    }

    // 1d. Sharpen Claws on Whetstone Rock (+25% Damage Buff)
    const sharpenRocks = this.world.landmarks?.sharpenRocks ?? [];
    for (let i = 0; i < sharpenRocks.length; i++) {
      const sr = sharpenRocks[i];
      if (Math.hypot(sr.x - this.px, sr.z - this.pz) < 5.0) {
        this.sharpenBuffTimer = 30;
        this.attackAnim = 1.0;
        this.audio.playClawSharpen();
        this.vfx.spawnBurst({
          x: sr.x,
          y: sr.y + 1.0,
          z: sr.z,
          color: '#FBBF24',
          count: 12,
          speed: 5.0,
        });
        this.spawnFloatingText(this.px, this.py + 2.2, this.pz, 'RAZOR CLAWS +25%!', 'crit');
        this.emitToast(
          'Claws Sharpened',
          '+25% Attack Damage for 30 seconds',
          'reward',
        );
        this.pushHudSnapshot();
        return;
      }
    }

    if (isNearFreshWater(this.px, this.pz)) {
      this.thirst = Math.min(100, this.thirst + 34);
      this.health = Math.min(this.maxHealth, this.health + 12);
      this.drinkAnim = 0.85;
      this.addGrowth(4.5);
      this.audio.playDrink();
      this.advanceQuest('drink', 1);
      this.spawnFloatingText(this.px, this.py + 2.2, this.pz, '+34 WATER', 'heal');
      this.emitToast('Hydrated', '+34 Thirst · +4.5% Growth', 'info');
      this.pushHudSnapshot();
      return;
    }

    for (let i = this.meatPickups.length - 1; i >= 0; i--) {
      const m = this.meatPickups[i];
      if (Math.hypot(m.x - this.px, m.z - this.pz) < 5.2) {
        this.collectMeatAtIndex(i);
        return;
      }
    }

    if (this.tryForageNearestBerry()) {
      this.pushHudSnapshot();
      return;
    }

    this.emitToast(
      'Nothing Nearby',
      'Move near lagoon water, red berry bushes, or glowing meat spoils.',
      'info',
    );
  }

export function triggerNestOrEgg(this: DinoSimEngine): void {
    if (this.mode !== 'playing') return;
    this.audio.unlock();

    const packCount = this.aiDinos.filter(
      (d) => d.isPackMate && d.state !== 'dying',
    ).length;
    const aniso = this.core.getActiveAnisotropy();
    const shadows = this.core.getShadowsEnabled();

    if (!this.playerNest) {
      if (this.growth < 25) {
        this.emitToast(
          'Too Young to Nest',
          'Reach Juvenile (25% growth) to claim Sanctuary and build a nest.',
          'warning',
        );
        return;
      }
      if (this.py < WATER_LEVEL + 0.9) {
        this.emitToast(
          'Dry Land Required',
          'Move onto dry valley or ridge terrain to build a nest.',
          'warning',
        );
        return;
      }
      this.playerNest = createNestGroup(shadows, aniso);
      this.playerNest.position.set(this.px, this.py, this.pz);
      this.playerNestPos = { x: this.px, y: this.py, z: this.pz };
      this.core.scene.add(this.playerNest);
      this.audio.playChime('quest');
      this.advanceQuest('build_nest', 1);
      this.emitToast(
        'Sanctuary Nest Built',
        'Press [N] again near your nest to lay an egg for your pack.',
        'reward',
      );
      this.pushHudSnapshot();
      return;
    }

    if (!this.playerNestPos) return;
    const dist = Math.hypot(
      this.px - this.playerNestPos.x,
      this.pz - this.playerNestPos.z,
    );
    if (dist > 8) {
      this.emitToast(
        'Return to Nest',
        'Stand close to your nest to lay a clan egg.',
        'warning',
      );
      return;
    }
    const maxPack = this.getMaxPackSize();
    if (packCount + this.activeEggs.length >= maxPack) {
      this.emitToast(
        'Pack Full',
        `You already have the maximum of ${maxPack} pack mates or incubating eggs.`,
        'info',
      );
      return;
    }
    const eggCost = 20;
    if (this.dna < eggCost) {
      this.emitToast(
        'Need 20 DNA',
        'Slay rivals, forage, or complete bounties for DNA.',
        'warning',
      );
      return;
    }
    this.dna -= eggCost;
    this.progress.dna = this.dna;
    saveProgress(this.progress);

    const slot = this.activeEggs.length;
    const angle = slot * 2.1;
    const offsetX = Math.cos(angle) * 0.65;
    const offsetZ = Math.sin(angle) * 0.65;
    const eggMesh = createEggMesh(
      getSkinById(this.skinId).accent,
      shadows,
      aniso,
    );
    eggMesh.scale.setScalar(0.75);
    eggMesh.position.set(
      this.playerNestPos.x + offsetX,
      this.playerNestPos.y + 0.14,
      this.playerNestPos.z + offsetZ,
    );
    this.core.scene.add(eggMesh);
    this.activeEggs.push({
      mesh: eggMesh,
      progress: 0,
      offsetX,
      offsetZ,
    });
    this.audio.playChime('hatch');
    this.emitToast(
      'Egg Laid',
      'Incubating — your pack warrior will hatch shortly!',
      'reward',
    );
    this.pushHudSnapshot();
  }

export function triggerAttackAutoAim(this: DinoSimEngine): void {
    this.triggerAttack({ autoAim: true });
  }

export function triggerActiveUltimate(
    this: DinoSimEngine,
    override?: SkillCastOverride,
  ): void {
    const ultId: UltimateSkillId = this.getEffectiveUltimateId();
    if (ultId === 'cataclysm_leap') {
      this.triggerCataclysmLeap(override);
    } else if (ultId === 'ferocity_barrage') {
      this.triggerBarrage(override);
    } else {
      this.triggerIronhideAegis(override);
    }
  }

export function triggerContextualAction(this: DinoSimEngine): void {
    if (this.mode !== 'playing') return;
    const hasShrine = this.shrines.some(
      (s) => s.cooldown <= 0 && Math.hypot(s.x - this.px, s.z - this.pz) < 6.0,
    );
    const hasWildEgg =
      this.world.wildEggs?.some(
        (egg) => !egg.collected && Math.hypot(egg.x - this.px, egg.z - this.pz) < 4.2,
      ) ?? false;
    const hasExoticFood =
      this.world.exoticFoodNodes?.some(
        (fn) => fn.available && Math.hypot(fn.x - this.px, fn.z - this.pz) < 4.6,
      ) ?? false;
    const hasBananaTree =
      this.world.bananaTreeNodes?.some(
        (tree) => tree.hasFruit && Math.hypot(tree.x - this.px, tree.z - this.pz) < 4.4,
      ) ?? false;
    const nearMudpool =
      this.world.landmarks?.mudpools.some(
        (mp) => Math.hypot(mp.x - this.px, mp.z - this.pz) < mp.radius + 2.4,
      ) ?? false;
    const nearSharpenRock =
      this.world.landmarks?.sharpenRocks.some(
        (sr) => Math.hypot(sr.x - this.px, sr.z - this.pz) < 5.0,
      ) ?? false;
    const hasMeat = this.meatPickups.some(
      (m) => Math.hypot(m.x - this.px, m.z - this.pz) < 5.2,
    );
    const hasBerry = this.world.berryNodes.some(
      (b) => b.available && Math.hypot(b.x - this.px, b.z - this.pz) < 4.2,
    );
    const nearWater = isNearFreshWater(this.px, this.pz);

    if (
      hasShrine ||
      hasWildEgg ||
      hasExoticFood ||
      hasBananaTree ||
      nearMudpool ||
      nearSharpenRock ||
      hasMeat ||
      hasBerry ||
      nearWater
    ) {
      this.triggerInteract();
      return;
    }

    const packCount = this.aiDinos.filter(
      (d) => d.isPackMate && d.state !== 'dying',
    ).length;
    const nearNest =
      this.playerNestPos !== null &&
      Math.hypot(this.px - this.playerNestPos.x, this.pz - this.playerNestPos.z) < 8;
    const canBuildNest =
      !this.playerNest && this.growth >= 25 && this.py >= WATER_LEVEL + 0.9;
    const canLayEgg =
      this.playerNest !== null &&
      nearNest &&
      packCount + this.activeEggs.length < this.getMaxPackSize() &&
      this.dna >= 20;

    if (canBuildNest || canLayEgg) {
      this.triggerNestOrEgg();
      return;
    }

    this.triggerInteract();
  }

export function commitSkillAimCast(
    this: DinoSimEngine,
    skillId: AimableSkillId,
    useAutoAim: boolean,
  ): void {
    const aim = this.activeSkillAim;
    this.clearSkillAim();
    if (aim && aim.cancelled) {
      return;
    }

    const override: SkillCastOverride =
      !useAutoAim && aim && aim.skillId === skillId
        ? {
            aimDirX: aim.dirX,
            aimDirZ: aim.dirZ,
            aimDistNorm: aim.distanceNorm,
            autoAim: false,
          }
        : { autoAim: true };

    if (skillId === 'heavy') {
      this.triggerHeavySkill(override);
    } else if (skillId === 'whirl') {
      this.triggerTailWhip(override);
    } else if (skillId === 'roar') {
      this.triggerRoar(override);
    } else if (skillId === 'dash') {
      this.triggerDash(override);
    } else if (skillId === 'ultimate') {
      this.triggerActiveUltimate(override);
    }
  }
