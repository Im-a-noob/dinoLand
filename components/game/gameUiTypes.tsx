'use client';

import React from 'react';
import { Lock } from 'lucide-react';

export type ActiveDrawer =
  | null
  | 'settings'
  | 'skills'
  | 'forge'
  | 'physics';

export type SettingsTab =
  | 'general'
  | 'graphics'
  | 'wardrobe'
  | 'bounties'
  | 'studios';

export type PerfTab = 'runtime' | 'assets';

export function formatKb(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function MobileSkillButton({
  icon,
  label,
  cooldown,
  maxCooldown,
  furyCost,
  currentFury,
  highlighted = false,
  locked = false,
  size = 'md',
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  cooldown: number;
  maxCooldown: number;
  furyCost?: number;
  currentFury?: number;
  highlighted?: boolean;
  locked?: boolean;
  size?: 'sm' | 'md';
  onClick: () => void;
}) {
  const onCooldown = cooldown > 0.05;
  const cdFraction =
    maxCooldown > 0 ? Math.min(1, Math.max(0, cooldown / maxCooldown)) : 0;
  const needFury =
    typeof furyCost === 'number' &&
    typeof currentFury === 'number' &&
    currentFury < furyCost;

  const dimClass =
    size === 'sm' ? 'h-11 w-11 rounded-[6px]' : 'h-12 w-12 rounded-full';

  return (
    <button
      type="button"
      data-hud-interactive="true"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      aria-label={label}
      className={`d3-bevel-slot relative flex flex-col items-center justify-center overflow-hidden border transition-transform active:scale-92 ${dimClass} ${
        highlighted
          ? 'border-[#FDE047] bg-[#2B1F11]/95 shadow-[0_0_12px_rgba(250,204,21,0.45)]'
          : locked
            ? 'border-[#574534]/55 bg-[#120D0B]/80 opacity-70'
            : needFury
              ? 'border-[#7A5E3D]/45 bg-[#130E0C]/85 opacity-75'
              : 'border-[#B8894A]/75 bg-[#16100D]/90'
      }`}
    >
      <div className={onCooldown ? 'opacity-35' : ''}>{icon}</div>
      <span className="mt-0.5 font-display text-[8.5px] font-bold tracking-tight text-[#E8D6B9] leading-none">
        {label}
      </span>

      {/* Fury Cost Tag */}
      {typeof furyCost === 'number' && furyCost > 0 && !locked && (
        <span
          className={`pointer-events-none absolute top-0.5 right-1 font-mono text-[8px] font-bold leading-none ${
            needFury ? 'text-[#F87171]' : 'text-[#FBBF24]'
          }`}
        >
          {furyCost}
        </span>
      )}

      {/* Locked Overlay */}
      {locked && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#090706]/55">
          <Lock className="h-3 w-3 text-[#C2B097]" />
        </div>
      )}

      {/* Cooldown Sweep & Countdown */}
      {onCooldown && !locked && (
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#080605]/78"
          style={{
            clipPath: `inset(${(1 - cdFraction) * 100}% 0 0 0)`,
          }}
        >
          <span className="font-mono text-[10px] font-bold tabular-nums text-[#F5C16C]">
            {cooldown >= 1 ? Math.ceil(cooldown) : cooldown.toFixed(1)}
          </span>
        </div>
      )}
    </button>
  );
}

export function MiniVitalBar({
  icon,
  label,
  value,
  barClass,
  compact = false,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  barClass: string;
  compact?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const low = pct <= 25;
  return (
    <div
      className="flex items-center gap-1 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
      title={`${label}: ${pct}%`}
    >
      <span className="inline-flex items-center gap-0.5 text-[10px] text-[#E6D5BC]">
        {icon}
        {!compact && <span className="hidden sm:inline">{label}</span>}
      </span>
      <div
        className={`overflow-hidden rounded-[2px] border border-[#8E6D43]/45 bg-[#0B0807]/65 ${
          compact ? 'h-1 w-9' : 'h-1.5 w-14 sm:w-16'
        }`}
      >
        <div
          className={`h-full transition-all duration-150 ${barClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span
        className={`font-mono text-[9.5px] tabular-nums ${
          low ? 'font-bold text-[#F87171]' : 'text-[#DFCEB5]'
        }`}
      >
        {pct}
      </span>
    </div>
  );
}
