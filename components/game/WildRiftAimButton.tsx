'use client';

import React, { useRef, useState } from 'react';
import { Crown, Lock } from 'lucide-react';
import type { AimableSkillId } from '@/lib/dino/types';

export interface WildRiftAimButtonProps {
  skillId: AimableSkillId;
  icon: React.ReactNode;
  label: string;
  cooldown: number;
  maxCooldown: number;
  furyCost?: number;
  currentFury?: number;
  locked?: boolean;
  highlighted?: boolean;
  variant?: 'skill' | 'ultimate' | 'spell';
  cancelZoneRef: React.RefObject<HTMLDivElement | null>;
  onAimUpdate: (
    skillId: AimableSkillId,
    stickX: number,
    stickY: number,
    inCancel: boolean,
  ) => void;
  onAimCancel: () => void;
  onCommitCast: (skillId: AimableSkillId, useAutoAim: boolean) => void;
  onLockedTap?: () => void;
  style?: React.CSSProperties;
}

const DRAG_ACTIVATION_PX = 10;
const HOLD_ACTIVATION_MS = 160;
const MAX_AIM_RADIUS_PX = 42;
const CANCEL_HIT_PADDING_PX = 16;

export function WildRiftAimButton({
  skillId,
  icon,
  label,
  cooldown,
  maxCooldown,
  furyCost,
  currentFury,
  locked = false,
  highlighted = false,
  variant = 'skill',
  cancelZoneRef,
  onAimUpdate,
  onAimCancel,
  onCommitCast,
  onLockedTap,
  style,
}: WildRiftAimButtonProps) {
  const pointerIdRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const holdTimerRef = useRef<number | null>(null);
  const isAimingRef = useRef(false);
  const inCancelRef = useRef(false);

  const [aimingVisual, setAimingVisual] = useState(false);
  const [nubOffset, setNubOffset] = useState({ x: 0, y: 0 });
  const [inCancelVisual, setInCancelVisual] = useState(false);

  const onCd = !locked && cooldown > 0.05;
  const cdPct = onCd
    ? Math.min(100, Math.max(0, (cooldown / Math.max(0.1, maxCooldown)) * 100))
    : 0;
  const lacksFury =
    !locked &&
    furyCost !== undefined &&
    currentFury !== undefined &&
    currentFury < furyCost;

  const clearHoldTimer = () => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  const resetAimState = () => {
    clearHoldTimer();
    pointerIdRef.current = null;
    isAimingRef.current = false;
    inCancelRef.current = false;
    setAimingVisual(false);
    setInCancelVisual(false);
    setNubOffset({ x: 0, y: 0 });
  };

  const hitTestCancelZone = (clientX: number, clientY: number): boolean => {
    const el = cancelZoneRef.current;
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return (
      clientX >= rect.left - CANCEL_HIT_PADDING_PX &&
      clientX <= rect.right + CANCEL_HIT_PADDING_PX &&
      clientY >= rect.top - CANCEL_HIT_PADDING_PX &&
      clientY <= rect.bottom + CANCEL_HIT_PADDING_PX
    );
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (pointerIdRef.current !== null) return;

    if (locked) {
      onLockedTap?.();
      return;
    }

    if (onCd || lacksFury) {
      // Allow tapping to emit helpful "Not enough Fury" toast via auto-aim cast
      onCommitCast(skillId, true);
      return;
    }

    pointerIdRef.current = e.pointerId;
    startPosRef.current = { x: e.clientX, y: e.clientY };
    isAimingRef.current = false;
    inCancelRef.current = false;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture may not be supported on synthetic events
    }

    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      if (pointerIdRef.current === null || isAimingRef.current) return;
      isAimingRef.current = true;
      setAimingVisual(true);
      onAimUpdate(skillId, 0, 0, false);
    }, HOLD_ACTIVATION_MS);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();

    const dx = e.clientX - startPosRef.current.x;
    const dy = e.clientY - startPosRef.current.y;
    const dist = Math.hypot(dx, dy);

    if (!isAimingRef.current && dist >= DRAG_ACTIVATION_PX) {
      clearHoldTimer();
      isAimingRef.current = true;
      setAimingVisual(true);
    }

    if (!isAimingRef.current) return;

    const clamped = Math.min(dist, MAX_AIM_RADIUS_PX);
    const nx = dist > 0.5 ? (dx / dist) * clamped : 0;
    const ny = dist > 0.5 ? (dy / dist) * clamped : 0;
    const stickX = nx / MAX_AIM_RADIUS_PX;
    const stickY = -ny / MAX_AIM_RADIUS_PX;

    const inCancel = hitTestCancelZone(e.clientX, e.clientY);
    inCancelRef.current = inCancel;
    setNubOffset({ x: nx, y: ny });
    setInCancelVisual(inCancel);
    onAimUpdate(skillId, stickX, stickY, inCancel);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }

    const wasAiming = isAimingRef.current;
    const wasCancelled = inCancelRef.current;
    resetAimState();

    if (wasCancelled) {
      onAimCancel();
      return;
    }

    onCommitCast(skillId, !wasAiming);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    resetAimState();
    onAimCancel();
  };

  const sizeClass =
    variant === 'ultimate'
      ? 'h-[56px] w-[56px]'
      : variant === 'spell'
        ? 'h-[44px] w-[44px]'
        : 'h-[52px] w-[52px]';

  const borderClass = locked
    ? 'border-[#5A4735]/75 bg-[#0C0908]/88 text-[#7C6A58]'
    : aimingVisual
      ? inCancelVisual
        ? 'border-[#EF4444] bg-[#2B0C0C]/94 ring-2 ring-[#EF4444]/60'
        : 'border-[#38BDF8] bg-[#0B1C2B]/92 ring-2 ring-[#38BDF8]/55'
      : highlighted
        ? 'border-[#FDE047] bg-[#1F150B]/92 shadow-[0_0_16px_rgba(245,158,11,0.48)]'
        : variant === 'ultimate'
          ? 'border-[#E5B869] bg-gradient-to-b from-[#2A170D]/95 to-[#120A07]/95 shadow-[0_4px_16px_rgba(217,119,6,0.34)]'
          : variant === 'spell'
            ? 'border-[#9A7544]/80 bg-[#0D0A08]/90'
            : 'border-[#B88B4A]/85 bg-[#0E0A08]/92';

  return (
    <div
      style={style}
      className="pointer-events-auto absolute touch-none select-none"
    >
      {/* Miniature Wild Rift Radial Aiming Pad (visible only while dragging/holding) */}
      {aimingVisual && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[96px] w-[96px] rounded-full border-2 ${
            inCancelVisual
              ? 'border-[#EF4444]/85 bg-[#3B0A0A]/30'
              : 'border-[#38BDF8]/80 bg-[#081929]/35'
          }`}
        >
          <div
            className={`absolute top-1/2 left-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${
              inCancelVisual
                ? 'border-[#FCA5A5] bg-[#DC2626]'
                : 'border-[#E0F2FE] bg-[#38BDF8]'
            }`}
            style={{
              transform: `translate(${nubOffset.x}px, ${nubOffset.y}px)`,
            }}
          />
        </div>
      )}

      <button
        type="button"
        data-hud-interactive="true"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        aria-label={`${label}${locked ? ' (Locked — tap to open Skill Tree)' : ' (Tap to auto-aim, hold and drag to aim)'}`}
        className={`relative flex flex-col items-center justify-center rounded-full border-[1.75px] shadow-[0_4px_14px_rgba(0,0,0,0.75)] transition-transform active:scale-95 touch-none select-none ${sizeClass} ${borderClass} ${
          onCd || lacksFury ? 'opacity-72' : ''
        }`}
      >
        {/* Subtle Ultimate Crown Accent */}
        {variant === 'ultimate' && !locked && (
          <Crown
            aria-hidden="true"
            className="pointer-events-none absolute -top-2.5 h-3.5 w-3.5 text-[#FDE047] drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
          />
        )}

        <div className={locked || lacksFury ? 'opacity-45' : ''}>{icon}</div>

        <span className="mt-0.5 font-display text-[8.5px] font-bold leading-none tracking-wide text-[#F3E2C6] whitespace-nowrap">
          {label}
        </span>

        {/* Locked Overlay */}
        {locked && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-full bg-[#090605]/58">
            <Lock className="h-3.5 w-3.5 text-[#D4A75A]" />
          </div>
        )}

        {/* Cooldown Curtain & Numeric Timer */}
        {onCd && (
          <>
            <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-full">
              <div
                className="absolute inset-x-0 bottom-0 bg-[#070504]/84 transition-[height] duration-75"
                style={{ height: `${cdPct}%` }}
              />
            </div>
            <span className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-[11px] font-bold tabular-nums text-[#FDE68A] drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
              {cooldown.toFixed(1)}
            </span>
          </>
        )}

        {/* Fury Cost Corner Badge */}
        {!locked && furyCost !== undefined && furyCost > 0 && !onCd && (
          <span
            className={`pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full border border-[#0B0807] px-1 font-mono text-[8.5px] font-bold tabular-nums leading-none ${
              lacksFury
                ? 'bg-[#3A1614] text-[#F87171]'
                : 'bg-[#2A1B0E] text-[#FBBF24]'
            }`}
          >
            {furyCost}
          </span>
        )}
      </button>
    </div>
  );
}
