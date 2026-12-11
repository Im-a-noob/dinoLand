'use client';

import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Flame,
  FlaskConical,
  Hammer,
  RefreshCw,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import type { DinoSimEngine } from '@/lib/dino/engine';
import type {
  AimableSkillId,
  HudSnapshot,
  SpeciesConfig,
  UltimateSkillId,
} from '@/lib/dino/types';
import { ActiveDrawer } from './gameUiTypes';
import { WildRiftAimButton } from './WildRiftAimButton';

function getUltimateConfig(hud: HudSnapshot) {
  const activeId = hud.activeUltimateId;
  const wuxia = hud.physicsIk.wuxiaCombatEnabled;

  const unlocked: UltimateSkillId[] = [];
  if ((hud.skillRanks.cataclysm_leap ?? 0) > 0) unlocked.push('cataclysm_leap');
  if ((hud.skillRanks.ferocity_barrage ?? 0) > 0) unlocked.push('ferocity_barrage');
  if ((hud.skillRanks.bastion_aegis ?? 0) > 0 || wuxia) unlocked.push('bastion_aegis');

  if (activeId === 'ferocity_barrage') {
    return {
      id: activeId,
      label: 'Flurry',
      icon: <Zap className="h-5 w-5 text-[#F87171]" />,
      cooldown: hud.barrageCooldown,
      maxCooldown: hud.barrageMaxCooldown,
      furyCost: 22,
      locked: (hud.skillRanks.ferocity_barrage ?? 0) <= 0,
      highlighted: false,
      unlocked,
    };
  }
  if (activeId === 'bastion_aegis') {
    return {
      id: activeId,
      label: wuxia ? 'Deflect' : 'Aegis',
      icon: <Shield className="h-5 w-5 text-[#34D399]" />,
      cooldown: hud.aegisCooldown,
      maxCooldown: hud.aegisMaxCooldown,
      furyCost: undefined,
      locked: !wuxia && (hud.skillRanks.bastion_aegis ?? 0) <= 0,
      highlighted: hud.aegisActive,
      unlocked,
    };
  }
  return {
    id: 'cataclysm_leap' as UltimateSkillId,
    label: 'Leap',
    icon: <Sparkles className="h-5 w-5 text-[#FDE047]" />,
    cooldown: hud.leapCooldown,
    maxCooldown: hud.leapMaxCooldown,
    furyCost: 35,
    locked: (hud.skillRanks.cataclysm_leap ?? 0) <= 0,
    highlighted: false,
    unlocked,
  };
}

export function MobileControlDeck({
  hud,
  drawer,
  setDrawer,
  activeSpecies,
  kit,
  joyKnob,
  joyActive,
  joySprinting,
  handleJoyStart,
  handleJoyMove,
  handleJoyEnd,
  startMobileAttackHold,
  stopMobileAttackHold,
  engineRef,
}: {
  hud: HudSnapshot | null;
  drawer: ActiveDrawer;
  setDrawer: React.Dispatch<React.SetStateAction<ActiveDrawer>>;
  activeSpecies: SpeciesConfig;
  kit: SpeciesConfig['combatKit'];
  joyKnob: { x: number; y: number };
  joyActive: boolean;
  joySprinting: boolean;
  handleJoyStart: (e: React.TouchEvent<HTMLDivElement>) => void;
  handleJoyMove: (e: React.TouchEvent<HTMLDivElement>) => void;
  handleJoyEnd: (e: React.TouchEvent<HTMLDivElement>) => void;
  startMobileAttackHold: (e: React.PointerEvent) => void;
  stopMobileAttackHold: (e?: React.PointerEvent) => void;
  engineRef: React.MutableRefObject<DinoSimEngine | null>;
}) {
  const cancelZoneRef = useRef<HTMLDivElement | null>(null);
  const [aimingState, setAimingState] = useState<{
    skillId: AimableSkillId;
    inCancel: boolean;
  } | null>(null);

  const lowHealth = hud ? hud.health / Math.max(1, hud.maxHealth) <= 0.28 : false;
  const ultimate = useMemo(() => (hud ? getUltimateConfig(hud) : null), [hud]);

  const handleAimUpdate = (
    skillId: AimableSkillId,
    stickX: number,
    stickY: number,
    inCancel: boolean,
  ) => {
    engineRef.current?.beginOrUpdateSkillAim(skillId, stickX, stickY, inCancel);
    setAimingState((prev) =>
      prev && prev.skillId === skillId && prev.inCancel === inCancel
        ? prev
        : { skillId, inCancel },
    );
  };

  const handleAimCancel = () => {
    engineRef.current?.clearSkillAim();
    setAimingState(null);
  };

  const handleCommitCast = (skillId: AimableSkillId, useAutoAim: boolean) => {
    engineRef.current?.commitSkillAimCast(skillId, useAutoAim);
    setAimingState(null);
  };

  const handleCycleUltimate = (e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
    if (!ultimate || ultimate.unlocked.length < 2) return;
    const idx = ultimate.unlocked.indexOf(ultimate.id);
    const nextId = ultimate.unlocked[(idx + 1) % ultimate.unlocked.length];
    engineRef.current?.setActiveUltimate(nextId);
  };

  const healOnCd = hud ? hud.potionCooldown > 0.05 : false;
  const healCdPct =
    hud && healOnCd
      ? Math.min(
          100,
          Math.max(
            0,
            (hud.potionCooldown / Math.max(0.1, hud.potionMaxCooldown)) * 100,
          ),
        )
      : 0;

  return (
    <>
      {/* WILD RIFT DUAL-THUMB MOBILE CONTROL DECK (< md, Hidden When Modal/Drawer Open) */}
      {hud && hud.mode === 'playing' && !drawer && ultimate && (
        <>
          {/* LEFT THUMB ZONE: Virtual Movement & Sprint Thumbstick */}
          <div
            data-hud-interactive="true"
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onTouchStart={handleJoyStart}
            onTouchMove={handleJoyMove}
            onTouchEnd={handleJoyEnd}
            onTouchCancel={handleJoyEnd}
            onClick={(e) => e.stopPropagation()}
            className={`fixed bottom-5 left-3.5 z-20 flex h-28 w-28 items-center justify-center rounded-full border-2 transition-colors md:hidden ${
              joySprinting
                ? 'border-[#F59E0B] bg-[#180E0A]/82 shadow-[0_0_20px_rgba(245,158,11,0.35)]'
                : joyActive
                  ? 'border-[#E5B869]/85 bg-[#120C0A]/80'
                  : 'border-[#9A7544]/55 bg-[#0D0A08]/68'
            }`}
            aria-label="Movement and sprint thumbstick"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-2 rounded-full border border-dashed border-[#9A7544]/30"
            />
            {joySprinting && (
              <span className="pointer-events-none absolute -top-5 rounded-[2px] border border-[#F59E0B]/70 bg-[#1B100A]/92 px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-wider text-[#FDE047]">
                SPRINT
              </span>
            )}
            <div
              className={`flex h-12 w-12 items-center justify-center rounded-full border-2 transition-shadow ${
                joySprinting
                  ? 'border-[#FDE047] bg-gradient-to-b from-[#D97706] to-[#991B1B] shadow-[0_0_14px_rgba(245,158,11,0.65)]'
                  : 'border-[#F5C16C] bg-gradient-to-b from-[#B91C1C] to-[#6B1111] shadow-[0_4px_12px_rgba(0,0,0,0.65)]'
              }`}
              style={{
                transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
              }}
            >
              <Compass className="h-4 w-4 text-[#FFF3DB]/85" />
            </div>
          </div>

          {/* SKY / AQUATIC 3D VERTICAL ROCKER (Shown Only for Flying & Aquatic Species) */}
          {hud.domain !== 'land' && (
            <div
              data-hud-interactive="true"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              className="fixed bottom-36 left-3.5 z-20 flex items-center gap-1.5 md:hidden"
            >
              <button
                type="button"
                data-hud-interactive="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchVerticalInput(1);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchVerticalInput(0);
                }}
                onPointerCancel={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchVerticalInput(0);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  engineRef.current?.triggerVerticalAscend();
                }}
                className={`flex min-h-[44px] items-center gap-1 rounded-[4px] border px-2.5 text-[10px] font-display font-bold shadow-md active:scale-95 whitespace-nowrap ${
                  hud.isFlying
                    ? 'border-[#38BDF8] bg-[#0C2338]/92 text-[#7DD3FC]'
                    : 'border-[#E5B869]/75 bg-[#120D0B]/92 text-[#F5E6CC]'
                }`}
              >
                <ChevronUp className="h-3.5 w-3.5 text-[#38BDF8]" />
                <span>
                  {hud.domain === 'sky'
                    ? hud.isFlying
                      ? 'Climb'
                      : 'Takeoff'
                    : 'Breach'}
                </span>
              </button>
              <button
                type="button"
                data-hud-interactive="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchVerticalInput(-1);
                }}
                onPointerUp={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchVerticalInput(0);
                }}
                onPointerCancel={(e) => {
                  e.stopPropagation();
                  engineRef.current?.setTouchVerticalInput(0);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  engineRef.current?.triggerVerticalDescend();
                }}
                className={`flex min-h-[44px] items-center gap-1 rounded-[4px] border px-2.5 text-[10px] font-display font-bold shadow-md active:scale-95 whitespace-nowrap ${
                  hud.isSubmerged
                    ? 'border-[#2DD4BF] bg-[#0A2624]/92 text-[#5EEAD4]'
                    : 'border-[#E5B869]/75 bg-[#120D0B]/92 text-[#F5E6CC]'
                }`}
              >
                <ChevronDown className="h-3.5 w-3.5 text-[#2DD4BF]" />
                <span>
                  {hud.domain === 'sky' ? 'Dive' : 'Dive'}
                </span>
              </button>
            </div>
          )}

          {/* FLOATING RED CANCEL ZONE (Visible Only While Drag-Aiming a Skill) */}
          <AnimatePresence>
            {aimingState && (
              <motion.div
                ref={cancelZoneRef}
                key="skill-cancel-zone"
                initial={{ opacity: 0, scale: 0.78 }}
                animate={{
                  opacity: 1,
                  scale: aimingState.inCancel ? 1.15 : 1,
                }}
                exit={{ opacity: 0, scale: 0.78 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className={`pointer-events-none fixed bottom-[214px] right-4 z-30 flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 shadow-[0_6px_24px_rgba(0,0,0,0.85)] md:hidden ${
                  aimingState.inCancel
                    ? 'border-[#FCA5A5] bg-[#DC2626] text-[#FFF7ED]'
                    : 'border-[#EF4444]/85 bg-[#2A0B0B]/92 text-[#FCA5A5]'
                }`}
              >
                <X className="h-6 w-6 stroke-[2.5]" />
                <span className="font-mono text-[8px] font-bold uppercase tracking-wider leading-none">
                  Cancel
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* RIGHT THUMB ZONE: League of Legends: Wild Rift Radial Arc */}
          <div
            className="pointer-events-none fixed bottom-3 right-3 z-20 h-[204px] w-[236px] md:hidden"
            aria-label="Combat skill arc"
          >
            {/* SUMMONER SPELL 1: EVADE DASH (Aimable, 44x44px) */}
            <WildRiftAimButton
              skillId="dash"
              variant="spell"
              icon={<Wind className="h-4 w-4 text-[#E7D5B8]" />}
              label="Dash"
              cooldown={hud.dashCooldown}
              maxCooldown={hud.dashMaxCooldown}
              cancelZoneRef={cancelZoneRef}
              onAimUpdate={handleAimUpdate}
              onAimCancel={handleAimCancel}
              onCommitCast={handleCommitCast}
              style={{ right: 186, bottom: 12 }}
            />

            {/* SUMMONER SPELL 2: PRIMAL HEAL POTION (Instant Tap, 44x44px) */}
            <div
              style={{ right: 172, bottom: 64 }}
              className="pointer-events-auto absolute touch-none select-none"
            >
              <button
                type="button"
                data-hud-interactive="true"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.triggerPotion();
                }}
                onPointerUp={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                aria-label="Primal Heal Potion"
                className={`relative flex h-[44px] w-[44px] flex-col items-center justify-center rounded-full border-[1.75px] shadow-[0_4px_14px_rgba(0,0,0,0.75)] transition-transform active:scale-95 ${
                  lowHealth && !healOnCd
                    ? 'border-[#4ADE80] bg-[#0D2417]/94 ring-2 ring-[#4ADE80]/55'
                    : 'border-[#3E8E5A]/85 bg-[#0D0A08]/90'
                } ${healOnCd ? 'opacity-72' : ''}`}
              >
                <FlaskConical className="h-4 w-4 text-[#4ADE80]" />
                <span className="mt-0.5 font-display text-[8px] font-bold leading-none text-[#DCFCE7]">
                  Heal
                </span>
                {healOnCd && (
                  <>
                    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
                      <div
                        className="absolute inset-x-0 bottom-0 bg-[#070504]/84 transition-[height] duration-75"
                        style={{ height: `${healCdPct}%` }}
                      />
                    </div>
                    <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[10.5px] font-bold tabular-nums text-[#FDE68A]">
                      {hud.potionCooldown.toFixed(1)}
                    </span>
                  </>
                )}
              </button>
            </div>

            {/* SKILL 1 (ARC LEFT): HEAVY FINISHER (52x52px) */}
            <WildRiftAimButton
              skillId="heavy"
              variant="skill"
              icon={<Hammer className="h-5 w-5 text-[#FB923C]" />}
              label="Heavy"
              cooldown={hud.heavyCooldown}
              maxCooldown={hud.heavyMaxCooldown}
              furyCost={kit.heavyFuryCost}
              currentFury={hud.fury}
              cancelZoneRef={cancelZoneRef}
              onAimUpdate={handleAimUpdate}
              onAimCancel={handleAimCancel}
              onCommitCast={handleCommitCast}
              style={{ right: 126, bottom: 10 }}
            />

            {/* SKILL 2 (ARC LOWER-DIAGONAL): TAIL WHIP (52x52px) */}
            <WildRiftAimButton
              skillId="whirl"
              variant="skill"
              icon={<RefreshCw className="h-5 w-5 text-[#FBBF24]" />}
              label="Whip"
              cooldown={hud.whirlCooldown}
              maxCooldown={hud.whirlMaxCooldown}
              furyCost={kit.whirlFuryCost}
              currentFury={hud.fury}
              cancelZoneRef={cancelZoneRef}
              onAimUpdate={handleAimUpdate}
              onAimCancel={handleAimCancel}
              onCommitCast={handleCommitCast}
              style={{ right: 111, bottom: 71 }}
            />

            {/* SKILL 3 (ARC UPPER-DIAGONAL): APEX ROAR (52x52px) */}
            <WildRiftAimButton
              skillId="roar"
              variant="skill"
              icon={<Flame className="h-5 w-5 text-[#EF4444]" />}
              label="Roar"
              cooldown={hud.roarCooldown}
              maxCooldown={hud.roarMaxCooldown}
              cancelZoneRef={cancelZoneRef}
              onAimUpdate={handleAimUpdate}
              onAimCancel={handleAimCancel}
              onCommitCast={handleCommitCast}
              style={{ right: 66, bottom: 114 }}
            />

            {/* SKILL 4 (ARC TOP): UNIFIED ULTIMATE MASTERY (56x56px, Gold-Rimmed) */}
            <WildRiftAimButton
              skillId="ultimate"
              variant="ultimate"
              icon={ultimate.icon}
              label={ultimate.label}
              cooldown={ultimate.cooldown}
              maxCooldown={ultimate.maxCooldown}
              furyCost={ultimate.furyCost}
              currentFury={hud.fury}
              locked={ultimate.locked}
              highlighted={ultimate.highlighted}
              cancelZoneRef={cancelZoneRef}
              onAimUpdate={handleAimUpdate}
              onAimCancel={handleAimCancel}
              onCommitCast={handleCommitCast}
              onLockedTap={() => setDrawer('skills')}
              style={{ right: 2, bottom: 124 }}
            />

            {/* COMPACT ULTIMATE SWAP BUTTON (Only Shown When 2+ Tier-3 Masteries Unlocked) */}
            {ultimate.unlocked.length > 1 && (
              <button
                type="button"
                data-hud-interactive="true"
                onPointerDown={handleCycleUltimate}
                onTouchStart={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                aria-label="Swap active ultimate mastery"
                style={{ right: 48, bottom: 174 }}
                className="pointer-events-auto absolute flex h-7 w-7 items-center justify-center rounded-full border border-[#E5B869]/85 bg-[#19110D]/95 text-[#FDE68A] shadow-md active:scale-90"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" />
              </button>
            )}

            {/* ANCHOR CENTER: DOMINANT PRIMARY ATTACK BUTTON (72x72px, Auto-Aim Hold-to-Combo) */}
            <div
              style={{ right: 6, bottom: 6 }}
              className="pointer-events-auto absolute touch-none select-none"
            >
              <button
                type="button"
                data-hud-interactive="true"
                onPointerDown={startMobileAttackHold}
                onPointerUp={stopMobileAttackHold}
                onPointerCancel={stopMobileAttackHold}
                onPointerLeave={stopMobileAttackHold}
                onTouchStart={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                onClick={(e) => e.stopPropagation()}
                aria-label={`${kit.primaryName} Primary Attack (Tap or hold for auto-aim 3-hit combo)`}
                className={`relative flex h-[72px] w-[72px] flex-col items-center justify-center rounded-full border-2 bg-gradient-to-b from-[#A81C1C] via-[#7F1313] to-[#4C0909] text-[#FFF3DB] shadow-[0_6px_22px_rgba(153,27,27,0.68),inset_0_1px_0_rgba(255,228,186,0.42)] active:scale-95 transition-transform ${
                  hud.comboStep > 0
                    ? 'border-[#FDE047] ring-2 ring-[#F59E0B]/60'
                    : 'border-[#E5B869]'
                }`}
              >
                <Swords className="h-7 w-7 text-[#FDE68A]" />
                <span className="mt-0.5 font-display text-[10px] font-extrabold uppercase tracking-wider text-[#FFF3DB]">
                  {hud.comboStep > 0 ? `Hit ${hud.comboStep}/3` : 'Attack'}
                </span>
                {hud.comboStep === 3 && (
                  <span className="absolute -top-2 rounded-[2px] border border-[#FDE047] bg-[#7C2D12] px-1 font-mono text-[8px] font-bold text-[#FEF08A]">
                    CRIT
                  </span>
                )}
              </button>
            </div>
          </div>
        </>
      )}

      {/* DIABLO III "YOU HAVE FALLEN" RECOVERY MODAL */}
      <AnimatePresence>
        {hud && hud.mode === 'fainted' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed inset-0 z-40 flex items-center justify-center bg-[#090605]/86 p-6"
          >
            <div className="d3-stone-panel w-full max-w-sm rounded-[4px] border-[#991B1B]/75 p-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[#DC2626]/70 bg-[#260C0C]">
                <Skull className="h-6 w-6 text-[#EF4444]" />
              </div>
              <h2 className="font-display text-2xl font-extrabold tracking-wide text-[#EF4444]">
                You Have Fallen
              </h2>
              <p className="mt-2 text-sm text-[#C7B69E]">
                Your {activeSpecies.name} was overcome at {hud.growth}% growth.
                Rise at your Sanctuary Nest to continue the hunt.
              </p>
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={() => engineRef.current?.respawnAtNest()}
                  className="min-h-[46px] inline-flex items-center justify-center gap-2 rounded-[3px] border border-[#E5B869] bg-gradient-to-b from-[#A81C1C] to-[#6B1111] px-5 py-2.5 font-display text-sm font-bold text-[#FFF3DB] transition-all hover:brightness-115"
                >
                  <RotateCcw className="h-4 w-4" />
                  Rise at Sanctuary Nest
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.returnToMenu()}
                  className="d3-bevel-slot min-h-[46px] rounded-[3px] px-5 py-2.5 text-sm font-medium text-[#E8D6B9] hover:border-[#E5B869]"
                >
                  Choose Another Champion
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
