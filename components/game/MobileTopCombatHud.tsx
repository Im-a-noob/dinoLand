'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  Camera,
  Crown,
  Droplets,
  Flame,
  Settings,
  Shield,
  Snowflake,
  Sparkles,
  Swords,
  Wind,
  Zap,
} from 'lucide-react';
import type { DinoSimEngine } from '@/lib/dino/engine';
import {
  CombatOverlayFrame,
  HudSnapshot,
  SpeciesConfig,
  ToastNotice,
} from '@/lib/dino/types';
import { BossTargetBar, SanctuaryMinimap } from '@/components/DiabloHud';
import { ActiveDrawer, SettingsTab } from './gameUiTypes';

const COMBAT_LINGER_MS = 2600;
const MAX_MOBILE_VISIBLE_BUFFS = 3;

export function MobileTopCombatHud({
  hud,
  combatFrame,
  toasts,
  drawer,
  onOpenSettings,
  activeSpecies,
  engineRef,
}: {
  hud: HudSnapshot | null;
  combatFrame: CombatOverlayFrame | null;
  toasts: ToastNotice[];
  drawer: ActiveDrawer;
  onOpenSettings: (tab?: SettingsTab) => void;
  activeSpecies: SpeciesConfig;
  engineRef: React.MutableRefObject<DinoSimEngine | null>;
}) {
  const [combatLatched, setCombatLatched] = useState(false);
  const lingerTimerRef = useRef<number | null>(null);

  const hpPct = hud
    ? Math.max(0, Math.min(100, (hud.health / Math.max(1, hud.maxHealth)) * 100))
    : 100;
  const furyPct = hud
    ? Math.max(0, Math.min(100, (hud.fury / Math.max(1, hud.maxFury)) * 100))
    : 0;
  const lowHealth = hpPct <= 28;
  const lowHunger = hud ? hud.hunger <= 25 : false;
  const lowThirst = hud ? hud.thirst <= 25 : false;

  const hasActiveTarget = Boolean(hud?.targetInfo);
  const killStreak = combatFrame?.killStreak ?? 0;
  const comboStep = combatFrame?.comboStep ?? 0;
  const hasWuxiaBanner = Boolean(combatFrame?.wuxiaBanner);
  const takingDamage = (combatFrame?.hurtFlash ?? 0) > 0.14;

  const isCombatSignal = Boolean(
    hud?.mode === 'playing' &&
      (hasActiveTarget ||
        killStreak >= 2 ||
        comboStep > 0 ||
        hasWuxiaBanner ||
        takingDamage ||
        lowHealth),
  );

  useEffect(() => {
    if (isCombatSignal) {
      if (lingerTimerRef.current !== null) {
        window.clearTimeout(lingerTimerRef.current);
        lingerTimerRef.current = null;
      }
      if (!combatLatched) {
        const frameId = window.requestAnimationFrame(() =>
          setCombatLatched(true),
        );
        return () => window.cancelAnimationFrame(frameId);
      }
      return;
    }

    if (combatLatched && lingerTimerRef.current === null) {
      lingerTimerRef.current = window.setTimeout(() => {
        lingerTimerRef.current = null;
        setCombatLatched(false);
      }, COMBAT_LINGER_MS);
    }

    return () => {
      if (lingerTimerRef.current !== null) {
        window.clearTimeout(lingerTimerRef.current);
        lingerTimerRef.current = null;
      }
    };
  }, [isCombatSignal, combatLatched]);

  if (!hud || hud.mode !== 'playing' || drawer === 'forge') {
    return null;
  }

  const inHighCombat = isCombatSignal || combatLatched;
  const latestToast = toasts.length > 0 ? toasts[toasts.length - 1] : null;
  const visibleBuffs = hud.buffs.slice(0, MAX_MOBILE_VISIBLE_BUFFS);
  const extraBuffCount = Math.max(0, hud.buffs.length - visibleBuffs.length);
  const compactBuffLabels =
    killStreak >= 2 || visibleBuffs.length >= 3 || hud.domain !== 'land';

  const hasCombatTelemetryRow =
    !drawer &&
    (killStreak >= 2 ||
      visibleBuffs.length > 0 ||
      (hud.domain === 'sky' && hud.isFlying) ||
      (hud.domain === 'aquatic' && hud.isSubmerged));

  const borderTone = lowHealth
    ? 'border-[#DC2626]/85 shadow-[0_0_16px_rgba(220,38,38,0.35)]'
    : inHighCombat
      ? 'border-[#C89B54]/60 shadow-[0_4px_16px_rgba(0,0,0,0.75)]'
      : 'border-[#9A7544]/40 shadow-[0_4px_14px_rgba(0,0,0,0.65)]';

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex flex-col gap-1.5 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:hidden">
      {/* ROW 1: HERO VITALS + (LANDSCAPE CENTER TARGET) + COMPACT RADAR */}
      <div className="flex w-full items-start justify-between gap-2">
        {/* LEFT: STREAMLINED HERO VITALS & QUICK TOUCH CONTROLS */}
        <div
          data-hud-interactive="true"
          onPointerDown={(e) => e.stopPropagation()}
          onPointerUp={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onTouchEnd={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className={`pointer-events-auto flex min-w-0 flex-1 sm:max-w-[238px] items-center gap-1.5 rounded-[4px] border bg-[#0B0807]/84 px-2 py-1 backdrop-blur-[3px] transition-colors duration-150 ${borderTone}`}
        >
          {/* Vitals & Status Stack */}
          <div className="min-w-0 flex-1">
            {inHighCombat ? (
              /* HIGH COMBAT MODE: Clear numeric HP + Fury + Critical Alerts */
              <div className="flex items-center justify-between gap-1.5 leading-none">
                <div className="flex items-center gap-1 min-w-0 font-mono text-[10.5px] font-bold tabular-nums">
                  {lowHealth ? (
                    <span className="inline-flex items-center gap-0.5 text-[#FCA5A5]">
                      <AlertTriangle className="h-3 w-3 shrink-0 text-[#EF4444]" />
                      <span>{Math.round(hud.health)}</span>
                    </span>
                  ) : (
                    <span className="text-[#FAF0DF]">
                      {Math.round(hud.health)}
                      <span className="text-[9px] font-normal text-[#9F8B72]">
                        /{Math.round(hud.maxHealth)}
                      </span>
                    </span>
                  )}
                  <span className="text-[#6F5A45]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#FBBF24]">
                    {Math.round(hud.fury)} Fury
                  </span>
                </div>

                {/* Only surface hunger/thirst during combat when critically low */}
                {(lowHunger || lowThirst) && (
                  <div className="flex items-center gap-1 shrink-0 font-mono text-[9px] font-bold tabular-nums">
                    {lowHunger && (
                      <span className="inline-flex items-center gap-0.5 text-[#FB923C]">
                        <Flame className="h-2.5 w-2.5" />
                        {Math.round(hud.hunger)}
                      </span>
                    )}
                    {lowThirst && (
                      <span className="inline-flex items-center gap-0.5 text-[#38BDF8]">
                        <Droplets className="h-2.5 w-2.5" />
                        {Math.round(hud.thirst)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : (
              /* EXPLORATION MODE: Species · Stage · DNA + Food/Water */
              <div className="flex items-center justify-between gap-1 leading-none">
                <div className="flex items-center gap-1 min-w-0 text-[10.5px]">
                  <Crown className="h-3 w-3 shrink-0 text-[#F5C16C]" />
                  <span className="truncate font-display font-bold text-[#F5E6CC]">
                    {activeSpecies.name.split(' ')[0]}
                  </span>
                  <span className="text-[#6F5A45]" aria-hidden="true">
                    ·
                  </span>
                  <span className="shrink-0 font-mono text-[9.5px] tabular-nums text-[#F5C16C]">
                    {hud.dna} DNA
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 font-mono text-[9px] tabular-nums">
                  <span
                    className={`inline-flex items-center gap-0.5 ${
                      lowHunger ? 'font-bold text-[#FB923C]' : 'text-[#D6B06E]'
                    }`}
                  >
                    <Flame className="h-2.5 w-2.5" />
                    {Math.round(hud.hunger)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 ${
                      lowThirst ? 'font-bold text-[#38BDF8]' : 'text-[#7DD3FC]'
                    }`}
                  >
                    <Droplets className="h-2.5 w-2.5" />
                    {Math.round(hud.thirst)}
                  </span>
                </div>
              </div>
            )}

            {/* High-Contrast Dual Vital Bars (HP + Fury) */}
            <div className="mt-1.5 flex items-center gap-1.5">
              {/* HP Bar */}
              <div
                className={`relative flex-1 overflow-hidden rounded-[2px] border border-[#5E231E]/80 bg-[#180808] ${
                  inHighCombat ? 'h-2' : 'h-1.5'
                }`}
                aria-label={`Health ${Math.round(hud.health)} of ${Math.round(hud.maxHealth)}`}
              >
                <div
                  className={`h-full transition-[width] duration-150 ${
                    lowHealth
                      ? 'bg-gradient-to-r from-[#B91C1C] via-[#EF4444] to-[#FCA5A5]'
                      : 'bg-gradient-to-r from-[#991B1B] via-[#DC2626] to-[#F87171]'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              {/* Fury Bar */}
              <div
                className={`relative w-[34%] overflow-hidden rounded-[2px] border border-[#6E491B]/80 bg-[#1A1108] ${
                  inHighCombat ? 'h-2' : 'h-1.5'
                }`}
                aria-label={`Fury ${Math.round(hud.fury)} of ${Math.round(hud.maxFury)}`}
              >
                <div
                  className="h-full bg-gradient-to-r from-[#B45309] via-[#F59E0B] to-[#FDE047] transition-[width] duration-150"
                  style={{ width: `${furyPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Accessible 40x40px Touch Action Buttons */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-hud-interactive="true"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                engineRef.current?.toggleCameraMode();
              }}
              aria-label="Toggle camera mode"
              className="d3-bevel-slot flex h-10 w-10 items-center justify-center rounded-[3px] text-[#E8D6B9] active:scale-95 transition-transform"
            >
              <Camera className="h-4 w-4 text-[#F5C16C]" />
            </button>
            <button
              type="button"
              data-hud-interactive="true"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onTouchEnd={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onOpenSettings('general');
              }}
              aria-label="Open Settings"
              className={`d3-bevel-slot relative flex h-10 min-w-10 items-center justify-center gap-0.5 rounded-[3px] px-2 text-[10px] font-semibold active:scale-95 transition-transform ${
                drawer === 'settings'
                  ? 'border-[#E5B869] text-[#FDE68A]'
                  : 'text-[#E8D6B9]'
              }`}
            >
              <Settings className="h-4 w-4 text-[#F5C16C]" />
              {hud.skillPoints > 0 && (
                <span className="font-mono text-[10px] font-bold tabular-nums text-[#FDE047]">
                  {hud.skillPoints}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* CENTER (LANDSCAPE PHONES sm:max-md:): INLINE TARGET BAR INSIDE ROW 1 */}
        {hud.targetInfo && !drawer && (
          <div className="hidden sm:block min-w-0 flex-1 max-w-[260px]">
            <BossTargetBar target={hud.targetInfo} layout="inline" />
          </div>
        )}

        {/* RIGHT: COMPACT NON-OVERLAPPING RADAR MINIMAP */}
        {drawer !== 'physics' && (
          <div className="shrink-0">
            <SanctuaryMinimap
              biome={hud.biome}
              coords={hud.playerPos}
              heading={hud.playerHeading}
              blips={hud.minimapBlips}
              compact
              hideBiomeLabel={inHighCombat || Boolean(drawer)}
            />
          </div>
        )}
      </div>

      {/* ROW 2 (PORTRAIT < sm): DEDICATED NON-OVERLAPPING TARGET / BOSS BAR */}
      {hud.targetInfo && !drawer && (
        <div className="sm:hidden mx-auto w-full max-w-[360px]">
          <BossTargetBar target={hud.targetInfo} layout="inline" />
        </div>
      )}

      {/* ROW 3: SINGLE-LINE COMBAT TELEMETRY STRIP (MASSACRE + MAX 3 BUFFS + ALTITUDE/DEPTH) */}
      {hasCombatTelemetryRow && (
        <div className="mx-auto flex max-w-full items-center justify-center gap-1.5 overflow-hidden">
          {/* Compact Inline Massacre Streak */}
          {killStreak >= 2 && combatFrame && (
            <div className="relative flex h-6 shrink-0 items-center gap-1 overflow-hidden rounded-[3px] border border-[#D97706]/80 bg-[#1A0D08]/88 px-2 shadow-md">
              <Flame className="h-3 w-3 shrink-0 text-[#F97316]" />
              <span className="font-display text-[10.5px] font-extrabold tabular-nums text-[#FFF4DC] whitespace-nowrap">
                {killStreak} Slain
              </span>
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-[2px] bg-[#2D170E]"
              >
                <div
                  className="h-full bg-gradient-to-r from-[#DC2626] to-[#FBBF24]"
                  style={{
                    width: `${Math.max(0, combatFrame.killStreakProgress * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}

          {/* Sky / Aquatic Altitude or Depth Readout */}
          {hud.domain === 'sky' && hud.isFlying && (
            <div className="flex h-6 shrink-0 items-center gap-1 rounded-[3px] border border-[#38BDF8]/65 bg-[#0A1F33]/85 px-1.5 font-mono text-[10px] font-bold tabular-nums text-[#7DD3FC] whitespace-nowrap">
              <span>+{hud.altitudeMeters}m</span>
            </div>
          )}
          {hud.domain === 'aquatic' && hud.isSubmerged && (
            <div className="flex h-6 shrink-0 items-center gap-1 rounded-[3px] border border-[#2DD4BF]/65 bg-[#082422]/85 px-1.5 font-mono text-[10px] font-bold tabular-nums text-[#5EEAD4] whitespace-nowrap">
              <span>-{hud.depthMeters}m</span>
            </div>
          )}

          {/* Capped Single-Row Active Buff Timers (Never Wraps Into Multiple Rows) */}
          {visibleBuffs.map((b) => {
            const buffStyle =
              b.tone === 'conduit'
                ? {
                    border: 'border-[#38BDF8]/75',
                    text: 'text-[#BAE6FD]',
                    time: 'text-[#7DD3FC]',
                    icon: <Zap className="h-3 w-3 shrink-0 text-[#38BDF8]" />,
                  }
                : b.tone === 'glory'
                  ? {
                      border: 'border-[#FBBF24]/80',
                      text: 'text-[#FEF08A]',
                      time: 'text-[#FDE047]',
                      icon: (
                        <Sparkles className="h-3 w-3 shrink-0 text-[#FDE047]" />
                      ),
                    }
                  : b.tone === 'chill'
                    ? {
                        border: 'border-[#38BDF8]/70',
                        text: 'text-[#BAE6FD]',
                        time: 'text-[#7DD3FC]',
                        icon: (
                          <Snowflake className="h-3 w-3 shrink-0 text-[#7DD3FC]" />
                        ),
                      }
                    : b.tone === 'shield'
                      ? {
                          border: 'border-[#34D399]/75',
                          text: 'text-[#A7F3D0]',
                          time: 'text-[#6EE7B7]',
                          icon: (
                            <Shield className="h-3 w-3 shrink-0 text-[#34D399]" />
                          ),
                        }
                      : b.tone === 'speed'
                        ? {
                            border: 'border-[#F97316]/75',
                            text: 'text-[#FED7AA]',
                            time: 'text-[#FDBA74]',
                            icon: (
                              <Wind className="h-3 w-3 shrink-0 text-[#FB923C]" />
                            ),
                          }
                        : b.tone === 'heal'
                          ? {
                              border: 'border-[#4ADE80]/70',
                              text: 'text-[#BBF7D0]',
                              time: 'text-[#86EFAC]',
                              icon: (
                                <Sparkles className="h-3 w-3 shrink-0 text-[#4ADE80]" />
                              ),
                            }
                          : {
                              border: 'border-[#F59E0B]/75',
                              text: 'text-[#FDE68A]',
                              time: 'text-[#F5C16C]',
                              icon: (
                                <Flame className="h-3 w-3 shrink-0 text-[#F97316]" />
                              ),
                            };
            return (
              <div
                key={b.id}
                className={`flex h-6 shrink-0 items-center gap-1 rounded-[3px] border bg-[#0B0807]/84 px-1.5 text-[10px] whitespace-nowrap ${buffStyle.border}`}
              >
                {buffStyle.icon}
                {!compactBuffLabels && (
                  <span
                    className={`max-w-[68px] truncate font-display font-bold ${buffStyle.text}`}
                  >
                    {b.label}
                  </span>
                )}
                <span
                  className={`font-mono text-[9.5px] font-semibold tabular-nums ${buffStyle.time}`}
                >
                  {b.remaining.toFixed(0)}s
                </span>
              </div>
            );
          })}

          {extraBuffCount > 0 && (
            <span className="flex h-6 shrink-0 items-center rounded-[3px] border border-[#9A7544]/60 bg-[#0B0807]/82 px-1.5 font-mono text-[9.5px] font-bold tabular-nums text-[#E8D6B9]">
              +{extraBuffCount}
            </span>
          )}
        </div>
      )}

      {/* ROW 4: SINGLE-SLOT PRIORITY CALLOUT (WUXIA TECHNIQUE OR LATEST TOAST — NEVER BOTH OVERLAPPING) */}
      {!drawer && (combatFrame?.wuxiaBanner || latestToast) && (
        <div className="flex w-full justify-center">
          {combatFrame?.wuxiaBanner ? (
            <div
              className="flex max-w-[92vw] items-center gap-1.5 rounded-[3px] border bg-[#0A0706]/88 px-2.5 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.8)] backdrop-blur-[2px]"
              style={{
                borderColor: combatFrame.wuxiaBanner.accentColor,
                opacity:
                  combatFrame.wuxiaBanner.progress > 0.78
                    ? Math.max(
                        0,
                        1 - (combatFrame.wuxiaBanner.progress - 0.78) / 0.22,
                      )
                    : 1,
              }}
            >
              <Swords
                className="h-3 w-3 shrink-0"
                style={{ color: combatFrame.wuxiaBanner.accentColor }}
              />
              <span
                className="truncate font-display text-[11px] font-extrabold tracking-wide uppercase"
                style={{ color: combatFrame.wuxiaBanner.accentColor }}
              >
                {combatFrame.wuxiaBanner.title}
              </span>
              {combatFrame.wuxiaBanner.subtitle && (
                <span className="hidden min-[380px]:inline truncate font-mono text-[9.5px] text-[#E8D8C0]/85">
                  · {combatFrame.wuxiaBanner.subtitle}
                </span>
              )}
            </div>
          ) : latestToast ? (
            <AnimatePresence mode="wait">
              <motion.div
                key={latestToast.id}
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.14 }}
                className={`max-w-[92vw] truncate rounded-[3px] border bg-[#0B0807]/84 px-2.5 py-1 text-center shadow-lg backdrop-blur-[2px] ${
                  latestToast.tone === 'reward'
                    ? 'border-[#E5B869]/75 text-[#FFF2D6]'
                    : latestToast.tone === 'warning'
                      ? 'border-[#DC2626]/75 text-[#FECACA]'
                      : 'border-[#9A7544]/55 text-[#EFE4D1]'
                }`}
              >
                <span className="font-display text-[10.5px] font-bold tracking-wide">
                  {latestToast.title}
                </span>
                {latestToast.detail && (
                  <span className="ml-1 font-sans text-[10px] font-normal text-[#C8B8A2]">
                    · {latestToast.detail}
                  </span>
                )}
              </motion.div>
            </AnimatePresence>
          ) : null}
        </div>
      )}
    </div>
  );
}
