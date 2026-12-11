'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Crown, Flame, Lock, Skull, Swords } from 'lucide-react';
import {
  CombatOverlayFrame,
  MinimapBlip,
  TargetInfo,
} from '@/lib/dino/types';
import {
  getTerrainHeight,
  ISLAND_RADIUS,
  RIDGE_CENTER,
  WATER_LEVEL,
} from '@/lib/dino/terrain';

export function LiquidOrb({
  variant,
  value,
  max,
  label,
  compact = false,
  onClick,
}: {
  variant: 'health' | 'fury';
  value: number;
  max: number;
  label: string;
  compact?: boolean;
  onClick?: () => void;
}) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  const isHealth = variant === 'health';
  const lowAlert = isHealth && pct <= 28;

  const liquidGrad = isHealth
    ? 'linear-gradient(180deg, #ef4444 0%, #b91c1c 45%, #5c0a0a 100%)'
    : 'linear-gradient(180deg, #fbbf24 0%, #d97706 48%, #7c2d12 100%)';

  const waveFillBack = isHealth ? '#991b1b' : '#b45309';
  const waveFillFront = isHealth ? '#dc2626' : '#f59e0b';
  const innerGlow = isHealth
    ? 'radial-gradient(circle at 35% 28%, rgba(254,202,202,0.38) 0%, rgba(185,28,28,0.12) 45%, rgba(0,0,0,0.68) 100%)'
    : 'radial-gradient(circle at 35% 28%, rgba(254,243,199,0.42) 0%, rgba(217,119,6,0.14) 45%, rgba(0,0,0,0.68) 100%)';

  const sizeClass = compact
    ? 'h-[52px] w-[52px] sm:h-[58px] sm:w-[58px] border-[1.5px] p-[2px]'
    : 'h-[78px] w-[78px] sm:h-[96px] sm:w-[96px] border-2 p-1';
  const rivetSize = compact ? 'h-1 w-1' : 'h-1.5 w-1.5';

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${value} of ${max}`}
      className={`group relative flex shrink-0 items-center justify-center rounded-full border-[#9A7544]/90 bg-[#0B0807]/85 shadow-[0_6px_18px_rgba(0,0,0,0.78),inset_0_0_10px_rgba(0,0,0,0.88)] transition-transform active:scale-95 ${sizeClass} ${
        lowAlert ? 'orb-low-alert border-[#EF4444]' : 'hover:border-[#D4A75A]'
      }`}
    >
      {/* Forged outer bezel ring & 4 cardinal brass rivets */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -inset-[2px] rounded-full border border-[#E5C17B]/25"
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -top-[2px] left-1/2 ${rivetSize} -translate-x-1/2 rotate-45 bg-[#D4A75A]`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -bottom-[2px] left-1/2 ${rivetSize} -translate-x-1/2 rotate-45 bg-[#D4A75A]`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -left-[2px] ${rivetSize} -translate-y-1/2 rotate-45 bg-[#D4A75A]`}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 -right-[2px] ${rivetSize} -translate-y-1/2 rotate-45 bg-[#D4A75A]`}
      />

      {/* Inner glass sphere */}
      <div className="relative h-full w-full overflow-hidden rounded-full bg-[#120C0A]">
        {/* Rising liquid volume */}
        <div
          className="absolute inset-x-0 bottom-0 transition-[height] duration-200 ease-out"
          style={{
            height: `${pct}%`,
            background: liquidGrad,
          }}
        >
          {/* Animated wave surface */}
          {pct > 2 && pct < 99 && (
            <>
              <svg
                viewBox="0 0 200 20"
                preserveAspectRatio="none"
                className="orb-wave-reverse pointer-events-none absolute -top-2.5 left-0 h-3.5 w-[200%] opacity-60"
              >
                <path
                  d="M0,10 Q25,2 50,10 T100,10 T150,10 T200,10 L200,20 L0,20 Z"
                  fill={waveFillBack}
                />
              </svg>
              <svg
                viewBox="0 0 200 20"
                preserveAspectRatio="none"
                className="orb-wave pointer-events-none absolute -top-2 left-0 h-3 w-[200%] opacity-85"
              >
                <path
                  d="M0,10 Q25,18 50,10 T100,10 T150,10 T200,10 L200,20 L0,20 Z"
                  fill={waveFillFront}
                />
              </svg>
            </>
          )}
        </div>

        {/* Specular glass reflection & dark rim shading */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{ background: innerGlow }}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute -rotate-25 rounded-full bg-white/25 blur-[1px] ${
            compact ? 'top-1 left-2 h-2.5 w-4' : 'top-2 left-3 h-4 w-7'
          }`}
        />

        {/* Crisp numeric readout */}
        <div className="relative z-10 flex h-full w-full flex-col items-center justify-center text-center drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
          <span
            className={`font-mono font-bold tabular-nums text-[#FFF7E8] leading-tight ${
              compact ? 'text-[11px] sm:text-xs' : 'text-xs sm:text-sm'
            }`}
          >
            {value}
          </span>
          <span
            className={`font-display font-semibold tracking-wider text-[#E7D5B8]/90 leading-none ${
              compact ? 'text-[7.5px] sm:text-[8px]' : 'text-[9px] sm:text-[10px]'
            }`}
          >
            {label}
          </span>
        </div>
      </div>
    </button>
  );
}

export function ActionSkillSlot({
  icon,
  keybind,
  name,
  description,
  cooldown,
  maxCooldown,
  furyCost,
  currentFury,
  highlighted,
  locked,
  compact = false,
  accentTone = 'amber',
  onClick,
}: {
  icon: React.ReactNode;
  keybind: string;
  name: string;
  description: string;
  cooldown: number;
  maxCooldown: number;
  furyCost?: number;
  currentFury?: number;
  highlighted?: boolean;
  locked?: boolean;
  compact?: boolean;
  accentTone?: 'amber' | 'crimson' | 'emerald' | 'steel';
  onClick: () => void;
}) {
  const onCd = !locked && cooldown > 0.05;
  const cdPct = onCd
    ? Math.min(100, Math.max(0, (cooldown / Math.max(0.1, maxCooldown)) * 100))
    : 0;
  const lacksFury =
    !locked &&
    furyCost !== undefined &&
    currentFury !== undefined &&
    currentFury < furyCost;
  const disabled = locked || onCd || lacksFury;

  const activeBorder = locked
    ? 'border-[#574534]/50 hover:border-[#C89B54]/80'
    : highlighted
      ? 'border-[#F5C16C] shadow-[0_0_12px_rgba(245,158,11,0.5)]'
      : accentTone === 'crimson'
        ? 'border-[#B9382C]/75 hover:border-[#EF4444]'
        : accentTone === 'emerald'
          ? 'border-[#3E8E5A]/75 hover:border-[#4ADE80]'
          : accentTone === 'steel'
            ? 'border-[#7E6B55]/55 hover:border-[#C89B54]'
            : 'border-[#9A7544]/75 hover:border-[#E5B869]';

  const slotSurface = compact
    ? 'h-10 w-10 sm:h-11 sm:w-11 rounded-[4px] bg-[#0B0807]/88 shadow-[0_3px_10px_rgba(0,0,0,0.78),inset_0_1px_0_rgba(245,206,137,0.16)]'
    : 'd3-bevel-slot h-11 w-11 sm:h-[50px] sm:w-[50px] rounded-[4px]';

  return (
    <div className="group relative">
      <button
        type="button"
        onClick={onClick}
        aria-label={`${name} [${keybind}]${locked ? ' (Locked)' : ''}`}
        className={`relative flex items-center justify-center overflow-hidden border transition-all active:scale-95 ${slotSurface} ${activeBorder} ${
          locked ? 'opacity-55 hover:opacity-90' : disabled ? 'opacity-70' : 'hover:brightness-115'
        }`}
      >
        <div
          className={`transition-transform ${
            locked || lacksFury ? 'text-[#6A5A4B]' : 'text-[#F5E5C9]'
          }`}
        >
          {icon}
        </div>

        {/* Locked Overlay */}
        {locked && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#080605]/55">
            <Lock className={compact ? 'h-3 w-3 text-[#C89B54]' : 'h-3.5 w-3.5 text-[#C89B54]'} />
          </div>
        )}

        {/* Cooldown dark vertical curtain */}
        {onCd && (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 bg-[#080605]/82 transition-[height] duration-75"
            style={{ height: `${cdPct}%` }}
          />
        )}

        {/* Cooldown countdown */}
        {onCd && (
          <span
            className={`pointer-events-none absolute inset-0 flex items-center justify-center font-mono font-bold tabular-nums text-[#FDE68A] drop-shadow-[0_1px_2px_rgba(0,0,0,1)] ${
              compact ? 'text-[10.5px]' : 'text-xs'
            }`}
          >
            {cooldown.toFixed(1)}
          </span>
        )}

        {/* Fury cost corner tag */}
        {!locked && furyCost !== undefined && furyCost > 0 && (
          <span
            className={`pointer-events-none absolute top-0.5 right-0.5 font-mono font-bold tabular-nums leading-none ${
              compact ? 'text-[8px]' : 'text-[9px] right-1'
            } ${lacksFury ? 'text-[#A85348]' : 'text-[#FBBF24]'}`}
          >
            {furyCost}
          </span>
        )}

        {/* Keybind corner tag */}
        <span
          className={`pointer-events-none absolute bottom-0.5 left-0.5 hidden sm:inline font-mono font-semibold leading-none text-[#D8C5A8] drop-shadow-[0_1px_2px_rgba(0,0,0,1)] ${
            compact ? 'text-[8px]' : 'text-[9px] left-1'
          }`}
        >
          {keybind}
        </span>
      </button>

      {/* Hover Gothic Tooltip (Desktop Only) */}
      <div className="pointer-events-none absolute bottom-full left-1/2 z-40 mb-2 hidden w-56 -translate-x-1/2 rounded-[4px] border border-[#9A7544]/75 bg-[#0E0A08]/98 p-2.5 text-left shadow-2xl md:group-hover:block">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-xs font-bold text-[#F5C16C]">
            {name}
          </span>
          <span className="font-mono text-[10px] text-[#A8967E]">
            [{keybind}]
          </span>
        </div>
        {locked ? (
          <div className="mt-0.5 text-[11px] font-medium text-[#F5C16C]">
            Click to unlock in Skill Tree [K]
          </div>
        ) : (
          furyCost !== undefined &&
          furyCost > 0 && (
            <div className="mt-0.5 text-[11px] font-medium text-[#F59E0B]">
              Cost: {furyCost} Fury · {maxCooldown}s cooldown
            </div>
          )
        )}
        <p className="mt-1 text-[11px] leading-snug text-[#D6C7B2]">
          {description}
        </p>
      </div>
    </div>
  );
}

export function BossTargetBar({
  target,
  layout = 'floating',
}: {
  target: TargetInfo;
  layout?: 'floating' | 'inline';
}) {
  const pct = Math.max(
    0,
    Math.min(100, (target.health / Math.max(1, target.maxHealth)) * 100),
  );
  const [ghostPct, setGhostPct] = useState(pct);
  const prevTargetIdRef = useRef(target.id);

  useEffect(() => {
    if (prevTargetIdRef.current !== target.id) {
      prevTargetIdRef.current = target.id;
      const t = window.setTimeout(() => setGhostPct(pct), 0);
      return () => window.clearTimeout(t);
    }
    const timer = window.setTimeout(() => {
      setGhostPct(pct);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [pct, target.id]);

  const title = target.isElite
    ? `${target.eliteTitle} ${target.name}`
    : target.name;

  const activeDebuffs = [
    target.isStunned ? 'Stun' : null,
    target.isBleeding ? 'Bleed' : null,
    target.isFeared ? 'Fear' : null,
  ].filter(Boolean);

  const isInline = layout === 'inline';

  const wrapperClass = isInline
    ? 'pointer-events-none w-full'
    : 'pointer-events-none hidden md:block fixed top-2.5 left-1/2 z-20 w-[310px] -translate-x-1/2 transition-all';

  return (
    <div className={wrapperClass}>
      <div
        className={`rounded-[4px] border bg-[#0B0807]/84 shadow-[0_6px_16px_rgba(0,0,0,0.7)] backdrop-blur-[3px] ${
          target.isElite ? 'border-[#D4A75A]/70' : 'border-[#8E6D43]/50'
        } ${isInline ? 'px-2 py-1' : 'px-2.5 py-1'}`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1 min-w-0">
            {target.isElite ? (
              <Crown className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 text-[#F5C16C]" />
            ) : (
              <Skull className="h-3 w-3 shrink-0 text-[#DC2626]" />
            )}
            <span
              className={`truncate font-display text-[11px] sm:text-xs font-bold tracking-wide ${
                target.isElite ? 'text-[#F5C16C]' : 'text-[#F5E9D6]'
              }`}
            >
              {title}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isInline && activeDebuffs.length > 0 && (
              <span className="font-mono text-[9px] font-bold uppercase text-[#F87171]">
                {activeDebuffs.join('·')}
              </span>
            )}
            <span className="font-mono text-[9.5px] sm:text-[10px] tabular-nums text-[#C9B79C]">
              Lv.{target.level} · {target.health}/{target.maxHealth}
            </span>
          </div>
        </div>

        {/* Forged Crimson Health Bar + Trailing Ghost + 25% Divisions & 35% Execute Tick */}
        <div className="relative mt-1 h-2 w-full overflow-hidden rounded-[2px] border border-[#7C5E3B]/80 bg-[#140A09]">
          <div
            className="absolute inset-y-0 left-0 bg-[#F5C16C]/70 transition-[width] duration-500 ease-out"
            style={{ width: `${Math.max(pct, ghostPct)}%` }}
          />
          <div
            className={`absolute inset-y-0 left-0 transition-[width] duration-100 ${
              target.isElite
                ? 'bg-gradient-to-r from-[#991B1B] via-[#DC2626] to-[#F59E0B]'
                : 'bg-gradient-to-r from-[#7F1D1D] via-[#B91C1C] to-[#DC2626]'
            }`}
            style={{ width: `${pct}%` }}
          />
          {/* Purpose-driven 25% tactical notches */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 grid grid-cols-4"
          >
            <div className="border-r border-[#0B0706]/55" />
            <div className="border-r border-[#0B0706]/55" />
            <div className="border-r border-[#0B0706]/55" />
            <div />
          </div>
          {/* 35% Execute Threshold Marker */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-[35%] w-px bg-[#FDE68A]/75"
          />
        </div>

        {/* Elite Affixes (and Debuffs on Desktop) */}
        {(target.affixes.length > 0 ||
          (!isInline && activeDebuffs.length > 0)) && (
          <div className="mt-0.5 flex items-center justify-between gap-1.5 truncate text-[9.5px] sm:text-[10px]">
            <span className="flex items-center gap-x-1 truncate font-medium">
              {target.affixes.map((affix, idx) => {
                const affixColor =
                  affix === 'Molten'
                    ? 'text-[#FB923C]'
                    : affix === 'Frozen'
                      ? 'text-[#7DD3FC]'
                      : affix === 'Electrified'
                        ? 'text-[#38BDF8]'
                        : 'text-[#C79E5C]';
                return (
                  <React.Fragment key={`${affix}-${idx}`}>
                    {idx > 0 && (
                      <span className="text-[#6F5A45]" aria-hidden="true">
                        ·
                      </span>
                    )}
                    <span className={affixColor}>{affix}</span>
                  </React.Fragment>
                );
              })}
            </span>
            {!isInline && activeDebuffs.length > 0 && (
              <span className="shrink-0 font-mono font-semibold text-[#F87171]">
                {activeDebuffs.join('·')}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const TOPO_MAP_HALF_M = Math.round(ISLAND_RADIUS * 1.12);
const TOPO_MAP_PX = 256;
let cachedTopoMapCanvas: HTMLCanvasElement | null = null;

function getIslandTopoCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (cachedTopoMapCanvas) return cachedTopoMapCanvas;

  const canvas = document.createElement('canvas');
  canvas.width = TOPO_MAP_PX;
  canvas.height = TOPO_MAP_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(TOPO_MAP_PX, TOPO_MAP_PX);
  const data = img.data;
  const stepM = (TOPO_MAP_HALF_M * 2) / TOPO_MAP_PX;

  for (let py = 0; py < TOPO_MAP_PX; py++) {
    const wz = -TOPO_MAP_HALF_M + (py + 0.5) * stepM;
    for (let px = 0; px < TOPO_MAP_PX; px++) {
      const wx = -TOPO_MAP_HALF_M + (px + 0.5) * stepM;
      const h = getTerrainHeight(wx, wz);
      const hDx = getTerrainHeight(wx + 1.2, wz);
      const hDz = getTerrainHeight(wx, wz + 1.2);
      const shade = Math.max(-0.22, Math.min(0.22, ((h - hDx) + (h - hDz)) * 0.16));

      let r = 16;
      let g = 62;
      let b = 82;

      if (h < WATER_LEVEL - 1.2) {
        r = 14;
        g = 54;
        b = 76;
      } else if (h < WATER_LEVEL + 0.08) {
        const t = Math.max(0, Math.min(1, (h + 1.2) / 1.28));
        r = Math.round(22 + t * 22);
        g = Math.round(88 + t * 44);
        b = Math.round(108 + t * 24);
      } else if (h < 0.95) {
        r = 168;
        g = 152;
        b = 110;
      } else if (h < 5.6) {
        const t = (h - 0.95) / 4.65;
        r = Math.round(58 + t * 14);
        g = Math.round(104 - t * 14);
        b = Math.round(48 + t * 8);
      } else {
        const t = Math.min(1, (h - 5.6) / 6.0);
        r = Math.round(82 - t * 12);
        g = Math.round(86 - t * 18);
        b = Math.round(68 - t * 6);
      }

      // Volcanic Basalt Ridge dark stone tint
      const ridgeDist = Math.hypot(wx - RIDGE_CENTER.x, wz - RIDGE_CENTER.z);
      if (ridgeDist < 68 && h > 5.0) {
        const rw = Math.min(0.75, (1 - ridgeDist / 68) * 0.9);
        r = Math.round(r * (1 - rw) + 56 * rw);
        g = Math.round(g * (1 - rw) + 46 * rw);
        b = Math.round(b * (1 - rw) + 44 * rw);
      }

      // Subtle topographic contour rings every 2.5m elevation
      const contour = h > 0.2 ? Math.abs(((h / 2.5) % 1) - 0.5) : 1;
      const contourDark = contour < 0.05 ? 0.84 : 1.0;

      const light = Math.max(0.72, Math.min(1.24, (1 + shade) * contourDark));
      const idx4 = (py * TOPO_MAP_PX + px) * 4;
      data[idx4] = Math.max(0, Math.min(255, Math.round(r * light)));
      data[idx4 + 1] = Math.max(0, Math.min(255, Math.round(g * light)));
      data[idx4 + 2] = Math.max(0, Math.min(255, Math.round(b * light)));
      data[idx4 + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  cachedTopoMapCanvas = canvas;
  return canvas;
}

export function SanctuaryMinimap({
  biome,
  coords,
  heading,
  blips,
  compact = false,
  hideBiomeLabel = false,
}: {
  biome: string;
  coords: { x: number; z: number };
  heading: number;
  blips: MinimapBlip[];
  compact?: boolean;
  hideBiomeLabel?: boolean;
}) {
  const radarRadius = 110;
  // Convert heading (+Z forward) into CSS clockwise degrees (0deg = North / -Z up)
  const arrowDeg = ((-heading + Math.PI) * 180) / Math.PI;
  const mapCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = mapCanvasRef.current;
    const topo = getIslandTopoCanvas();
    if (!canvas || !topo) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cSize = canvas.width;
    const worldSpanVisible = (radarRadius * 2) / 0.88;
    const scale = cSize / worldSpanVisible;
    const dx = cSize * 0.5 - (coords.x + TOPO_MAP_HALF_M) * scale;
    const dy = cSize * 0.5 - (coords.z + TOPO_MAP_HALF_M) * scale;
    const drawSize = TOPO_MAP_HALF_M * 2 * scale;

    ctx.fillStyle = '#0D3346';
    ctx.fillRect(0, 0, cSize, cSize);
    ctx.globalAlpha = 0.86;
    ctx.drawImage(topo, dx, dy, drawSize, drawSize);
    ctx.globalAlpha = 1.0;

    // Soft dark vignette around dial rim for sharp contrast under blips
    const vig = ctx.createRadialGradient(
      cSize * 0.5,
      cSize * 0.5,
      cSize * 0.25,
      cSize * 0.5,
      cSize * 0.5,
      cSize * 0.5,
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(8,6,5,0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, cSize, cSize);
  }, [coords.x, coords.z, radarRadius]);

  const dialSizeClass = compact
    ? 'h-[46px] w-[46px]'
    : 'h-[56px] w-[56px] sm:h-[92px] sm:w-[92px]';

  return (
    <div className="pointer-events-none flex flex-col items-end">
      <div
        className={`relative rounded-full border border-[#8E6D43]/85 bg-[#0B0807]/84 shadow-[0_6px_18px_rgba(0,0,0,0.75),inset_0_0_18px_rgba(0,0,0,0.88)] ${dialSizeClass}`}
      >
        {/* Topographic island relief canvas clipped cleanly inside radar dial */}
        <canvas
          ref={mapCanvasRef}
          width={96}
          height={96}
          className="pointer-events-none absolute inset-0 h-full w-full rounded-full"
        />
        {/* Subtle concentric range rings & astrolabe crosshair */}
        <div
          className={`absolute rounded-full border border-[#9A7544]/20 ${
            compact ? 'inset-1' : 'inset-1.5 sm:inset-2'
          }`}
        />
        <div
          className={`absolute rounded-full border border-[#9A7544]/12 ${
            compact ? 'inset-3' : 'inset-4 sm:inset-5'
          }`}
        />
        <div className="absolute inset-x-1.5 top-1/2 h-px bg-[#9A7544]/14" />
        <div className="absolute inset-y-1.5 left-1/2 w-px bg-[#9A7544]/14" />

        {/* Astrolabe Cardinal Markers */}
        <span
          className={`absolute left-1/2 -translate-x-1/2 bg-[#0B0807] px-0.5 font-display font-bold text-[#E5B869] ${
            compact
              ? '-top-1.5 text-[7.5px]'
              : '-top-1.5 sm:-top-2 px-1 text-[8px] sm:text-[9px]'
          }`}
        >
          N
        </span>

        {/* Blips */}
        {blips.map((b, idx) => {
          const nx = (b.dx / radarRadius) * 44;
          const nz = (b.dz / radarRadius) * 44;
          const left = 50 + nx;
          const top = 50 + nz;
          if (b.kind === 'lagoon') {
            return (
              <span
                key={`lag-${idx}`}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2E7D87]/35 border border-[#49B6B0]/40 ${
                  compact ? 'h-2 w-2' : 'h-2.5 w-2.5 sm:h-3.5 sm:w-3.5'
                }`}
                style={{ left: `${left}%`, top: `${top}%` }}
              />
            );
          }
          const cls =
            b.kind === 'friend'
              ? 'h-2 w-2 rounded-full bg-[#38BDF8] ring-1 ring-white shadow-[0_0_8px_#38BDF8]'
              : b.kind === 'elite'
                ? compact
                  ? 'h-1.5 w-1.5 rotate-45 bg-[#F5C16C] shadow-[0_0_5px_#F59E0B]'
                  : 'h-1.5 w-1.5 sm:h-2 sm:w-2 rotate-45 bg-[#F5C16C] shadow-[0_0_5px_#F59E0B]'
              : b.kind === 'shrine'
                ? compact
                  ? 'h-1.5 w-1.5 rotate-45 border border-[#FDE68A] bg-[#38BDF8]'
                  : 'h-1.5 w-1.5 sm:h-2 sm:w-2 rotate-45 border border-[#FDE68A] bg-[#38BDF8]'
                : b.kind === 'orb'
                  ? compact
                    ? 'h-1 w-1 rounded-full bg-[#FDE047]'
                    : 'h-1 w-1 sm:h-1.5 sm:w-1.5 rounded-full bg-[#FDE047]'
                  : b.kind === 'enemy'
                    ? compact
                      ? 'h-1 w-1 rounded-full bg-[#DC2626]'
                      : 'h-1 w-1 sm:h-1.5 sm:w-1.5 rounded-full bg-[#DC2626]'
                    : b.kind === 'pack'
                      ? 'h-1.5 w-1.5 rounded-full bg-[#4ADE80]'
                      : b.kind === 'nest'
                        ? compact
                          ? 'h-1.5 w-1.5 rounded-[2px] border border-[#F5C16C] bg-[#92400E]'
                          : 'h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-[2px] border border-[#F5C16C] bg-[#92400E]'
                        : 'h-1.5 w-1.5 rounded-full bg-[#FDE047]';
          return (
            <span
              key={`${b.kind}-${idx}`}
              className={`absolute -translate-x-1/2 -translate-y-1/2 ${cls}`}
              style={{ left: `${left}%`, top: `${top}%` }}
            />
          );
        })}

        {/* Player Directional Arrow */}
        <div
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ transform: `translate(-50%, -50%) rotate(${arrowDeg}deg)` }}
        >
          <div
            className={`h-0 w-0 border-r-transparent border-b-[#FFF4DC] border-l-transparent drop-shadow-[0_0_3px_rgba(245,193,108,0.85)] ${
              compact
                ? 'border-r-[2.5px] border-b-[6px] border-l-[2.5px]'
                : 'border-r-[3px] border-b-[7px] border-l-[3px] sm:border-r-[3.5px] sm:border-b-[8px] sm:border-l-[3.5px]'
            }`}
          />
        </div>
      </div>

      {/* Compact Biome Label (hidden in mobile high combat) */}
      {!hideBiomeLabel && (
        <div className="mt-0.5 text-right drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
          <div
            className={`font-display font-bold tracking-wide text-[#F0D9B5]/90 ${
              compact ? 'text-[9px] max-w-[78px] truncate' : 'text-[10px] sm:text-[11px]'
            }`}
          >
            {biome}
          </div>
        </div>
      )}
    </div>
  );
}

export function CombatOverlay({
  frame,
  lowHealth,
}: {
  frame: CombatOverlayFrame | null;
  lowHealth: boolean;
}) {
  const hurtOpacity = Math.max(
    frame?.hurtFlash ?? 0,
    lowHealth ? 0.36 : 0,
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-15 overflow-hidden">
      {/* Screen-edge Crimson Blood Vignette on Damage or Low Vitality */}
      {hurtOpacity > 0.01 && (
        <div
          className="absolute inset-0 transition-opacity duration-100"
          style={{
            opacity: Math.min(0.85, hurtOpacity),
            background:
              'radial-gradient(ellipse at center, rgba(0,0,0,0) 52%, rgba(153,27,27,0.72) 100%)',
          }}
        />
      )}

      {/* 3D-Projected Floating Combat Numbers */}
      {frame?.floatingTexts.map((ft) => {
        const opacity =
          ft.progress < 0.72
            ? 1
            : Math.max(0, 1 - (ft.progress - 0.72) / 0.28);
        const popScale =
          ft.progress < 0.14
            ? 0.7 + (ft.progress / 0.14) * 0.45
            : ft.kind === 'crit'
              ? 1.12
              : 1.0;

        const styleClass =
          ft.kind === 'crit'
            ? 'font-display text-xl sm:text-3xl font-extrabold text-[#FDE047] drop-shadow-[0_2px_6px_rgba(180,83,9,0.95)]'
            : ft.kind === 'heavy'
              ? 'font-display text-lg sm:text-2xl font-bold text-[#FB923C] drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]'
              : ft.kind === 'bleed'
                ? 'font-mono text-xs sm:text-sm font-bold text-[#F87171] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
                : ft.kind === 'player_hit'
                  ? 'font-mono text-base sm:text-lg font-extrabold text-[#EF4444] drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]'
                  : ft.kind === 'heal'
                    ? 'font-mono text-xs sm:text-sm font-bold text-[#4ADE80] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
                    : ft.kind === 'dodge'
                      ? 'font-display text-sm sm:text-base font-bold text-[#F5C16C] tracking-wider drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]'
                      : ft.kind === 'dna'
                        ? 'font-mono text-xs sm:text-sm font-bold text-[#FBBF24] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
                        : ft.kind === 'fury'
                          ? 'font-display text-xs sm:text-sm font-bold text-[#F97316] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]'
                          : 'font-mono text-sm sm:text-base font-bold text-[#FAF2E4] drop-shadow-[0_2px_3px_rgba(0,0,0,0.95)]';

        return (
          <div
            key={ft.id}
            className="absolute flex flex-col items-center whitespace-nowrap tabular-nums"
            style={{
              left: `${ft.screenX}%`,
              top: `${ft.screenY}%`,
              opacity,
              transform: `translate(-50%, -50%) scale(${popScale})`,
            }}
          >
            {ft.subtext && (
              <span className="font-display text-[9px] sm:text-[10px] font-bold tracking-widest text-[#FDE68A] drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                {ft.subtext}
              </span>
            )}
            <span className={styleClass}>{ft.text}</span>
          </div>
        );
      })}

      {/* Diablo III Massacre / Kill Streak Counter (Desktop Mid-Right; Mobile renders inline in MobileTopCombatHud) */}
      {frame && frame.killStreak >= 2 && (
        <div className="hidden md:flex fixed top-1/3 right-5 z-20 flex-col items-end">
          <div className="d3-stone-panel rounded-[4px] border-[#D97706]/70 px-3.5 py-2 text-right">
            <div className="flex items-center justify-end gap-1 font-display text-xs font-bold tracking-wider text-[#F5C16C]">
              <Flame className="h-3.5 w-3.5 text-[#F97316]" />
              <span>MASSACRE</span>
            </div>
            <div className="font-display text-2xl font-extrabold tabular-nums text-[#FFF4DC]">
              {frame.killStreak} Slain
            </div>
            <div className="mt-1 h-1 w-28 overflow-hidden rounded-full bg-[#241812]">
              <div
                className="h-full bg-gradient-to-r from-[#DC2626] to-[#FBBF24]"
                style={{
                  width: `${Math.max(0, frame.killStreakProgress * 100)}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Wuxia Bullet-Time Slow-Motion Golden-Jade Screen Vignette */}
      {frame?.bulletTimeActive && (
        <div
          className="absolute inset-0 transition-opacity duration-150"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(0,0,0,0) 56%, rgba(56,189,248,0.22) 82%, rgba(245,158,11,0.34) 100%)',
          }}
        />
      )}

      {/* Wuxia Martial Arts Technique Callout Banner (Desktop Top-Center; Mobile renders in MobileTopCombatHud) */}
      {frame?.wuxiaBanner && (
        <div className="hidden md:flex fixed top-24 left-1/2 z-25 -translate-x-1/2 flex-col items-center">
          <div
            className="rounded-[4px] border bg-[#0A0706]/90 px-5 py-2 text-center shadow-[0_12px_32px_rgba(0,0,0,0.85)] backdrop-blur-[2px]"
            style={{
              borderColor: frame.wuxiaBanner.accentColor,
              opacity:
                frame.wuxiaBanner.progress > 0.78
                  ? Math.max(0, 1 - (frame.wuxiaBanner.progress - 0.78) / 0.22)
                  : 1,
            }}
          >
            <div className="flex items-center justify-center gap-1.5">
              <Swords
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: frame.wuxiaBanner.accentColor }}
              />
              <span
                className="font-display text-sm font-extrabold tracking-widest uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]"
                style={{ color: frame.wuxiaBanner.accentColor }}
              >
                {frame.wuxiaBanner.title}
              </span>
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-[#E8D8C0]">
              {frame.wuxiaBanner.subtitle}
            </div>
          </div>
        </div>
      )}

      {/* Subtle Combo Chain Indicator above Action Bar (Desktop) */}
      {frame && frame.comboStep > 0 && (
        <div className="hidden md:block fixed bottom-[88px] left-1/2 z-20 -translate-x-1/2">
          <div className="flex items-center gap-2 rounded-[3px] border border-[#9A7544]/65 bg-[#0E0A08]/88 px-3 py-1">
            <Swords className="h-3.5 w-3.5 text-[#F5C16C]" />
            <span className="font-display text-xs font-bold tracking-wide text-[#F5E5C9]">
              {frame.comboStep === 3
                ? 'Wuxia Flying Kick Finisher!'
                : `Combo Chain ${frame.comboStep}/3`}
            </span>
            <div className="h-1 w-14 overflow-hidden rounded-full bg-[#261B15]">
              <div
                className="h-full bg-[#F59E0B]"
                style={{
                  width: `${Math.max(0, frame.comboProgress * 100)}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
