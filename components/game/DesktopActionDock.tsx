'use client';

import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Droplets,
  Flame,
  FlaskConical,
  Hammer,
  RefreshCw,
  Shield,
  Sparkles,
  Wind,
  Zap,
} from 'lucide-react';
import type { DinoSimEngine } from '@/lib/dino/engine';
import type {
  HudSnapshot,
  SpeciesConfig,
  UltimateSkillId,
} from '@/lib/dino/types';
import { ActionSkillSlot, LiquidOrb } from '@/components/DiabloHud';
import { ActiveDrawer, MiniVitalBar } from './gameUiTypes';

function getDesktopUltimateMeta(hud: HudSnapshot) {
  const activeId = hud.activeUltimateId;
  const wuxia = hud.physicsIk.wuxiaCombatEnabled;

  const unlocked: UltimateSkillId[] = [];
  if ((hud.skillRanks.cataclysm_leap ?? 0) > 0) unlocked.push('cataclysm_leap');
  if ((hud.skillRanks.ferocity_barrage ?? 0) > 0) unlocked.push('ferocity_barrage');
  if ((hud.skillRanks.bastion_aegis ?? 0) > 0 || wuxia) unlocked.push('bastion_aegis');

  if (activeId === 'ferocity_barrage') {
    return {
      id: activeId,
      name: 'Frenzy Barrage',
      description:
        '4-hit rapid alternating jaw & claw flurry inflicting deep Bleed wounds.',
      icon: <Zap className="h-4 w-4 text-[#F87171]" />,
      cooldown: hud.barrageCooldown,
      maxCooldown: hud.barrageMaxCooldown,
      furyCost: 22,
      locked: (hud.skillRanks.ferocity_barrage ?? 0) <= 0,
      highlighted: false,
      accentTone: 'crimson' as const,
      unlocked,
    };
  }
  if (activeId === 'bastion_aegis') {
    return {
      id: activeId,
      name: wuxia ? 'Tai Chi Deflect' : 'Ironhide Aegis',
      description: wuxia
        ? 'Wuxia circular Qi guard redirecting nearby enemies & boulders with a sonic shockwave.'
        : 'Fortified 3.2s runic guard reducing damage taken & blasting attackers with Thorns Counter.',
      icon: <Shield className="h-4 w-4 text-[#34D399]" />,
      cooldown: hud.aegisCooldown,
      maxCooldown: hud.aegisMaxCooldown,
      furyCost: undefined,
      locked: !wuxia && (hud.skillRanks.bastion_aegis ?? 0) <= 0,
      highlighted: hud.aegisActive,
      accentTone: 'emerald' as const,
      unlocked,
    };
  }
  return {
    id: 'cataclysm_leap' as UltimateSkillId,
    name: 'Cataclysm Leap',
    description:
      'Soaring airborne meteor vault crashing down in a fiery crater pillar & stun.',
    icon: <Sparkles className="h-4 w-4 text-[#FDE047]" />,
    cooldown: hud.leapCooldown,
    maxCooldown: hud.leapMaxCooldown,
    furyCost: 35,
    locked: (hud.skillRanks.cataclysm_leap ?? 0) <= 0,
    highlighted: false,
    accentTone: 'amber' as const,
    unlocked,
  };
}

export function DesktopActionDock({
  hud,
  setDrawer,
  dockCollapsed,
  setDockCollapsed,
  kit,
  engineRef,
}: {
  hud: HudSnapshot | null;
  setDrawer: React.Dispatch<React.SetStateAction<ActiveDrawer>>;
  dockCollapsed: boolean;
  setDockCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  kit: SpeciesConfig['combatKit'];
  engineRef: React.MutableRefObject<DinoSimEngine | null>;
}) {
  if (!hud || hud.mode !== 'playing') {
    return null;
  }

  const lowHealth = hud.health / Math.max(1, hud.maxHealth) <= 0.28;
  const isMoba = hud.desktopControlScheme === 'moba_qwer';
  const ult = getDesktopUltimateMeta(hud);

  const keys = isMoba
    ? { heavy: 'Q', whirl: 'W', roar: 'E', ult: 'R', dash: 'D', heal: 'F' }
    : { heavy: '1', whirl: '2', roar: '3', ult: '4', dash: 'SPC', heal: 'Q' };

  const handleCycleUltimate = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (ult.unlocked.length < 2) return;
    const idx = ult.unlocked.indexOf(ult.id);
    const nextId = ult.unlocked[(idx + 1) % ult.unlocked.length];
    engineRef.current?.setActiveUltimate(nextId);
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-none hidden md:flex fixed bottom-2.5 left-1/2 z-20 -translate-x-1/2 flex-col items-center"
    >
      <AnimatePresence mode="wait" initial={false}>
        {dockCollapsed ? (
          <motion.button
            key="hud-restore"
            type="button"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => setDockCollapsed(false)}
            className="pointer-events-auto inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#E5D5BC]/85 drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] transition-colors hover:text-[#FFF3DB] whitespace-nowrap"
          >
            <ChevronUp className="h-3.5 w-3.5 text-[#F5C16C]" />
            <span>Show HUD [H]</span>
          </motion.button>
        ) : (
          <motion.div
            key="hud-dock"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto flex items-end justify-center gap-2.5"
          >
            {/* LEFT COMPACT CRIMSON HEALTH ORB */}
            <LiquidOrb
              variant="health"
              value={hud.health}
              max={hud.maxHealth}
              label="HP"
              compact
              onClick={() => engineRef.current?.triggerPotion()}
            />

            {/* CENTER STREAMLINED 6-SLOT QWER / 1234 BAR */}
            <div className="flex flex-col items-center gap-1.5">
              {/* Ultra-Slim Survival & Growth Hairline */}
              <div className="flex w-full items-center gap-2.5 px-0.5">
                <div className="flex items-center gap-2 shrink-0">
                  <MiniVitalBar
                    icon={<Flame className="h-2.5 w-2.5 text-[#F59E0B]" />}
                    label="Food"
                    value={hud.hunger}
                    barClass="bg-gradient-to-r from-[#B45309] to-[#F59E0B]"
                    compact
                  />
                  <MiniVitalBar
                    icon={<Droplets className="h-2.5 w-2.5 text-[#38BDF8]" />}
                    label="Water"
                    value={hud.thirst}
                    barClass="bg-gradient-to-r from-[#0369A1] to-[#38BDF8]"
                    compact
                  />
                </div>

                {/* 10-Tick Growth / XP Hairline */}
                <div className="relative h-1.5 flex-1 min-w-[78px] overflow-hidden rounded-[2px] border border-[#8E6D43]/50 bg-[#0B0807]/75 shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                  <div
                    className="h-full bg-gradient-to-r from-[#92400E] via-[#D97706] to-[#FDE047] transition-[width] duration-300"
                    style={{ width: `${hud.growth}%` }}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 grid grid-cols-10"
                  >
                    {Array.from({ length: 10 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="border-r border-[#0D0A09]/70 last:border-r-0"
                      />
                    ))}
                  </div>
                </div>

                <span className="shrink-0 font-mono text-[9.5px] font-semibold tabular-nums text-[#F5C16C] drop-shadow-[0_1px_3px_rgba(0,0,0,0.98)] whitespace-nowrap">
                  {hud.growth}%
                  {hud.domain === 'sky' && hud.isFlying
                    ? ` · +${hud.altitudeMeters}m`
                    : hud.domain === 'aquatic' && hud.inWater
                      ? ` · -${hud.depthMeters}m`
                      : ''}
                </span>
              </div>

              {/* Clean 4-Skill + 2-Spell Action Row */}
              <div className="flex items-center justify-center gap-1.5">
                {/* 4 CORE SKILLS: Q / W / E / R (or 1 / 2 / 3 / 4) */}
                <ActionSkillSlot
                  compact
                  icon={<Hammer className="h-4 w-4 text-[#FB923C]" />}
                  keybind={keys.heavy}
                  name={kit.heavyName}
                  description={`${kit.heavyDesc} (Key [${keys.heavy}])`}
                  cooldown={hud.heavyCooldown}
                  maxCooldown={hud.heavyMaxCooldown}
                  furyCost={kit.heavyFuryCost}
                  currentFury={hud.fury}
                  accentTone="crimson"
                  onClick={() => engineRef.current?.triggerHeavySkill()}
                />
                <ActionSkillSlot
                  compact
                  icon={<RefreshCw className="h-4 w-4 text-[#FBBF24]" />}
                  keybind={keys.whirl}
                  name={kit.whirlName}
                  description={`${kit.whirlDesc} (Key [${keys.whirl}])`}
                  cooldown={hud.whirlCooldown}
                  maxCooldown={hud.whirlMaxCooldown}
                  furyCost={kit.whirlFuryCost}
                  currentFury={hud.fury}
                  accentTone="amber"
                  onClick={() => engineRef.current?.triggerTailWhip()}
                />
                <ActionSkillSlot
                  compact
                  icon={<Flame className="h-4 w-4 text-[#EF4444]" />}
                  keybind={keys.roar}
                  name={kit.roarName}
                  description={`${kit.roarDesc} (+25 Fury, Key [${keys.roar}])`}
                  cooldown={hud.roarCooldown}
                  maxCooldown={hud.roarMaxCooldown}
                  accentTone="crimson"
                  onClick={() => engineRef.current?.triggerRoar()}
                />

                {/* UNIFIED ULTIMATE SLOT (With Quick-Swap Button if 2+ Tier-3 Masteries Unlocked) */}
                <div className="relative">
                  <ActionSkillSlot
                    compact
                    icon={ult.icon}
                    keybind={keys.ult}
                    name={ult.name}
                    description={`${ult.description}${ult.unlocked.length > 1 ? ' · Click swap icon to switch Ultimate' : ''}`}
                    cooldown={ult.cooldown}
                    maxCooldown={ult.maxCooldown}
                    furyCost={ult.furyCost}
                    currentFury={hud.fury}
                    locked={ult.locked}
                    highlighted={ult.highlighted}
                    accentTone={ult.accentTone}
                    onClick={() => {
                      if (ult.locked) {
                        setDrawer('skills');
                      } else {
                        engineRef.current?.triggerActiveUltimate();
                      }
                    }}
                  />
                  {ult.unlocked.length > 1 && (
                    <button
                      type="button"
                      onClick={handleCycleUltimate}
                      title="Swap active Ultimate mastery"
                      aria-label="Swap active Ultimate mastery"
                      className="absolute -top-2 -right-1.5 z-10 flex h-4.5 w-4.5 items-center justify-center rounded-full border border-[#E5B869] bg-[#140E0B] text-[#FDE68A] shadow-md transition-transform hover:scale-110 active:scale-95"
                    >
                      <ArrowLeftRight className="h-2.5 w-2.5" />
                    </button>
                  )}
                </div>

                {/* Hairline Bronze Divider */}
                <div
                  aria-hidden="true"
                  className="mx-0.5 h-7 w-px bg-[#D4A75A]/35"
                />

                {/* 2 SUMMONER SPELLS: DASH & HEAL */}
                <ActionSkillSlot
                  compact
                  icon={<Wind className="h-4 w-4 text-[#E7D5B8]" />}
                  keybind={keys.dash}
                  name={kit.dashName}
                  description={`${kit.dashDesc} (Key [${keys.dash}])`}
                  cooldown={hud.dashCooldown}
                  maxCooldown={hud.dashMaxCooldown}
                  accentTone="steel"
                  onClick={() => engineRef.current?.triggerDash()}
                />
                <ActionSkillSlot
                  compact
                  icon={<FlaskConical className="h-4 w-4 text-[#4ADE80]" />}
                  keybind={keys.heal}
                  name="Primal Surge Potion"
                  description={`Instantly restores 45% Maximum Health. (Key [${keys.heal}])`}
                  cooldown={hud.potionCooldown}
                  maxCooldown={hud.potionMaxCooldown}
                  highlighted={lowHealth && hud.potionCooldown <= 0}
                  accentTone="emerald"
                  onClick={() => engineRef.current?.triggerPotion()}
                />

                {/* SKY / AQUATIC VERTICAL SLOTS (Only Rendered for Non-Land Species) */}
                {hud.domain === 'sky' && (
                  <>
                    <div
                      aria-hidden="true"
                      className="mx-0.5 h-7 w-px bg-[#38BDF8]/30"
                    />
                    <ActionSkillSlot
                      compact
                      icon={<ChevronUp className="h-4 w-4 text-[#38BDF8]" />}
                      keybind="SPC"
                      name={hud.isFlying ? 'Ascend Thermal' : 'Sky Takeoff'}
                      description="Launch into 3D flight or climb higher. Hold [Space] to climb."
                      cooldown={0}
                      maxCooldown={1}
                      highlighted={hud.isFlying}
                      accentTone="steel"
                      onClick={() => engineRef.current?.triggerVerticalAscend()}
                    />
                    <ActionSkillSlot
                      compact
                      icon={<ChevronDown className="h-4 w-4 text-[#FBBF24]" />}
                      keybind="X"
                      name={hud.isFlying ? 'Dive / Touchdown' : 'Grounded'}
                      description="Swoop lower or land onto terrain. Hold [X] to descend."
                      cooldown={0}
                      maxCooldown={1}
                      accentTone="amber"
                      onClick={() =>
                        engineRef.current?.triggerVerticalDescend()
                      }
                    />
                  </>
                )}

                {hud.domain === 'aquatic' && (
                  <>
                    <div
                      aria-hidden="true"
                      className="mx-0.5 h-7 w-px bg-[#2DD4BF]/30"
                    />
                    <ActionSkillSlot
                      compact
                      icon={<ChevronDown className="h-4 w-4 text-[#2DD4BF]" />}
                      keybind="X"
                      name={
                        hud.isSubmerged
                          ? `Deep Dive (-${hud.depthMeters}m)`
                          : 'Submerge Deep'
                      }
                      description="Dive below the water surface in lagoon or ocean waters."
                      cooldown={0}
                      maxCooldown={1}
                      highlighted={hud.isSubmerged}
                      accentTone="emerald"
                      onClick={() =>
                        engineRef.current?.triggerVerticalDescend()
                      }
                    />
                    <ActionSkillSlot
                      compact
                      icon={<ChevronUp className="h-4 w-4 text-[#38BDF8]" />}
                      keybind="SPC"
                      name="Surface Breach"
                      description="Ascend rapidly and breach through the water surface."
                      cooldown={0}
                      maxCooldown={1}
                      highlighted={hud.inWater && !hud.isSubmerged}
                      accentTone="steel"
                      onClick={() => engineRef.current?.triggerVerticalAscend()}
                    />
                  </>
                )}
              </div>
            </div>

            {/* RIGHT COMPACT BLAZING FURY ORB */}
            <LiquidOrb
              variant="fury"
              value={hud.fury}
              max={hud.maxFury}
              label="Fury"
              compact
              onClick={() => engineRef.current?.triggerRoar()}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
