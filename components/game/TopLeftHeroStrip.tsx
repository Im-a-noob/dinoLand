'use client';

import React from 'react';
import {
  Crown,
  Flame,
  Settings,
  Shield,
  Snowflake,
  Sparkles,
  Wind,
  Zap,
} from 'lucide-react';
import type { DinoSimEngine } from '@/lib/dino/engine';
import { HudSnapshot, SpeciesConfig } from '@/lib/dino/types';
import { ActiveDrawer, SettingsTab } from './gameUiTypes';

export function TopLeftHeroStrip({
  hud,
  drawer,
  onOpenSettings,
  activeSpecies,
  engineRef,
}: {
  hud: HudSnapshot | null;
  drawer: ActiveDrawer;
  onOpenSettings: (tab?: SettingsTab) => void;
  activeSpecies: SpeciesConfig;
  engineRef: React.MutableRefObject<DinoSimEngine | null>;
}) {
  if (!hud || hud.mode !== 'playing' || drawer === 'forge') {
    return null;
  }

  const settingsActive = drawer === 'settings';

  return (
    <header className="pointer-events-none hidden md:flex fixed top-2.5 left-3 z-20 flex-col gap-1.5 max-w-[330px]">
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="pointer-events-auto flex items-center gap-2 rounded-[4px] border border-[#9A7544]/35 bg-[#0B0807]/72 px-2.5 py-1.5 shadow-[0_4px_14px_rgba(0,0,0,0.62)] backdrop-blur-[3px]"
      >
        {/* Compact Species Emblem Crest */}
        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#B3884D]/80 bg-gradient-to-b from-[#2A1914] to-[#120A08]">
          <Crown className="h-3.5 w-3.5 text-[#F5C16C]" />
        </div>

        {/* Hero Identity & Progression Metadata */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-xs font-display font-bold leading-tight text-[#F5E6CC]">
            <span className="truncate">{activeSpecies.name.split(' ')[0]}</span>
            <span className="text-[#7D664D]" aria-hidden="true">
              ·
            </span>
            <span className="shrink-0 text-[11px] text-[#F5C16C]">
              {hud.stage.label}
            </span>
          </div>
          <div className="flex items-center gap-1 text-[10.5px] leading-tight text-[#BFA98E] font-mono tabular-nums">
            <span className="text-[#F5C16C]">{hud.dna} DNA</span>
            <span aria-hidden="true">·</span>
            <span>
              Pack {hud.packCount}/{hud.maxPack}
            </span>
            <span aria-hidden="true">·</span>
            <span>{hud.totalKills} Slain</span>
            {hud.domain === 'sky' && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleFlightOrSubmerge()}
                  className="text-[10px] font-bold text-[#7DD3FC] hover:underline whitespace-nowrap"
                  title="Click or press [Space] / [X] to Takeoff or Land"
                >
                  {hud.isFlying ? `+${hud.altitudeMeters}m` : 'Takeoff'}
                </button>
              </>
            )}
            {hud.domain === 'aquatic' && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleFlightOrSubmerge()}
                  className="text-[10px] font-bold text-[#5EEAD4] hover:underline whitespace-nowrap"
                  title="Click or press [X] / [Space] to Submerge or Breach"
                >
                  {hud.isSubmerged
                    ? `-${hud.depthMeters}m`
                    : hud.inWater
                      ? 'Dive'
                      : 'Swim'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Single Clean Settings Panel Trigger [O] */}
        <button
          type="button"
          onClick={() => onOpenSettings('general')}
          title="Settings, Wardrobe, Graphics & Studios [O]"
          aria-label="Open Settings Panel"
          className={`flex h-8 shrink-0 items-center gap-1.5 rounded-[3px] border px-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
            settingsActive
              ? 'border-[#F5C16C] bg-[#2B1D16] text-[#FFF3DB]'
              : 'border-[#8E6D43]/45 bg-[#150F0D]/90 text-[#DFCEB5] hover:border-[#E5B869] hover:text-[#FFF3DB]'
          }`}
        >
          <Settings className="h-3.5 w-3.5 text-[#F5C16C]" />
          <span>Settings</span>
          {hud.skillPoints > 0 && (
            <span className="font-mono text-[10px] tabular-nums text-[#FDE047]">
              ({hud.skillPoints})
            </span>
          )}
        </button>
      </div>

      {/* Active Combat Buffs & Debuffs */}
      {hud.buffs.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {hud.buffs.map((b) => {
            const buffStyle =
              b.tone === 'conduit'
                ? {
                    border: 'border-[#38BDF8]/75',
                    text: 'text-[#BAE6FD]',
                    time: 'text-[#7DD3FC]',
                    icon: <Zap className="h-2.5 w-2.5 text-[#38BDF8]" />,
                  }
                : b.tone === 'glory'
                  ? {
                      border: 'border-[#FBBF24]/80',
                      text: 'text-[#FEF08A]',
                      time: 'text-[#FDE047]',
                      icon: <Sparkles className="h-2.5 w-2.5 text-[#FDE047]" />,
                    }
                  : b.tone === 'chill'
                    ? {
                        border: 'border-[#38BDF8]/70',
                        text: 'text-[#BAE6FD]',
                        time: 'text-[#7DD3FC]',
                        icon: (
                          <Snowflake className="h-2.5 w-2.5 text-[#7DD3FC]" />
                        ),
                      }
                    : b.tone === 'shield'
                      ? {
                          border: 'border-[#34D399]/75',
                          text: 'text-[#A7F3D0]',
                          time: 'text-[#6EE7B7]',
                          icon: (
                            <Shield className="h-2.5 w-2.5 text-[#34D399]" />
                          ),
                        }
                      : b.tone === 'speed'
                        ? {
                            border: 'border-[#F97316]/75',
                            text: 'text-[#FED7AA]',
                            time: 'text-[#FDBA74]',
                            icon: (
                              <Wind className="h-2.5 w-2.5 text-[#FB923C]" />
                            ),
                          }
                        : b.tone === 'heal'
                          ? {
                              border: 'border-[#4ADE80]/70',
                              text: 'text-[#BBF7D0]',
                              time: 'text-[#86EFAC]',
                              icon: (
                                <Sparkles className="h-2.5 w-2.5 text-[#4ADE80]" />
                              ),
                            }
                          : {
                              border: 'border-[#F59E0B]/75',
                              text: 'text-[#FDE68A]',
                              time: 'text-[#F5C16C]',
                              icon: (
                                <Flame className="h-2.5 w-2.5 text-[#F97316]" />
                              ),
                            };
            return (
              <div
                key={b.id}
                className={`flex items-center gap-1 rounded-[2px] border bg-[#0B0807]/72 px-1.5 py-0.5 text-[10px] ${buffStyle.border}`}
              >
                {buffStyle.icon}
                <span className={`font-display font-bold ${buffStyle.text}`}>
                  {b.label}
                </span>
                <span
                  className={`font-mono text-[9.5px] tabular-nums ${buffStyle.time}`}
                >
                  {b.remaining.toFixed(0)}s
                </span>
              </div>
            );
          })}
        </div>
      )}
    </header>
  );
}
