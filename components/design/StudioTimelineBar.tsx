'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Axis3D,
  ChevronDown,
  ChevronUp,
  EyeOff,
  KeyRound,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Trash2,
} from 'lucide-react';
import {
  AnimEasing,
  CubicBezierTuple,
  DinoAnimClip,
  EASING_PRESETS,
  GAME_PREVIEW_ANIMS,
  GamePreviewAnimId,
  sampleSegmentSpacingTicks,
  sortKeyframes,
} from '@/lib/dino/studio/animationStudio';
import type { StudioAnimMode } from '@/lib/dino/studio/StudioViewportController';
import MotionCurveEditor from './MotionCurveEditor';

interface StudioTimelineBarProps {
  mode: StudioAnimMode;
  clip: DinoAnimClip | null;
  gameAnimId: GamePreviewAnimId;
  playing: boolean;
  onTogglePlay: () => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  normalizedTime: number;
  onScrubTime: (t: number) => void;
  loop: boolean;
  onToggleLoop: () => void;
  selectedKeyframeId: string | null;
  onSelectKeyframe: (id: string) => void;
  onInsertOrUpdateKeyframe: () => void;
  onDeleteKeyframe: (id: string) => void;
  onMoveKeyframeTime: (id: string, nextTime: number) => void;
  onChangeKeyframeEasing: (
    id: string,
    easing: AnimEasing,
    bezier?: CubicBezierTuple,
  ) => void;
  onChangeKeyframeHold: (id: string, hold: number) => void;
  onChangeKeyframeLabel: (id: string, label: string) => void;
  onStepKeyframe: (dir: -1 | 1) => void;
  pivotsVisible: boolean;
  onTogglePivots: () => void;
  onHideUi: () => void;
}

const SPEED_OPTIONS = [0.25, 0.5, 1, 1.5, 2];

export default function StudioTimelineBar({
  mode,
  clip,
  gameAnimId,
  playing,
  onTogglePlay,
  speed,
  onSpeedChange,
  normalizedTime,
  onScrubTime,
  loop,
  onToggleLoop,
  selectedKeyframeId,
  onSelectKeyframe,
  onInsertOrUpdateKeyframe,
  onDeleteKeyframe,
  onMoveKeyframeTime,
  onChangeKeyframeEasing,
  onChangeKeyframeHold,
  onChangeKeyframeLabel,
  onStepKeyframe,
  pivotsVisible,
  onTogglePivots,
  onHideUi,
}: StudioTimelineBarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [curveOpen, setCurveOpen] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingKeyIdRef = useRef<string | null>(null);
  const scrubbingRef = useRef(false);

  const sortedKeys = useMemo(
    () => (clip ? sortKeyframes(clip.keyframes) : []),
    [clip],
  );

  const selectedKeyIndex = useMemo(
    () => sortedKeys.findIndex((k) => k.id === selectedKeyframeId),
    [sortedKeys, selectedKeyframeId],
  );

  const selectedKey =
    selectedKeyIndex >= 0 ? sortedKeys[selectedKeyIndex] : null;

  // Compute local segment u in [0, 1] if playhead is currently inside the selected keyframe's outgoing segment
  const activeSegmentU = useMemo(() => {
    if (!selectedKey || selectedKeyIndex < 0 || selectedKeyIndex >= sortedKeys.length - 1) {
      return null;
    }
    const nextKey = sortedKeys[selectedKeyIndex + 1];
    const span = nextKey.time - selectedKey.time;
    if (span <= 1e-5) return null;
    if (normalizedTime < selectedKey.time || normalizedTime > nextKey.time) {
      return null;
    }
    return (normalizedTime - selectedKey.time) / span;
  }, [selectedKey, selectedKeyIndex, sortedKeys, normalizedTime]);

  // Precompute Animator Timing & Spacing Chart ticks for every segment
  const segmentCharts = useMemo(() => {
    if (mode !== 'keyframe' || sortedKeys.length < 2) return [];
    const charts: {
      keyId: string;
      startPct: number;
      spanPct: number;
      holdWidthPct: number;
      ticksPct: number[];
      isSelected: boolean;
    }[] = [];

    for (let i = 0; i < sortedKeys.length - 1; i++) {
      const k1 = sortedKeys[i];
      const k2 = sortedKeys[i + 1];
      const span = k2.time - k1.time;
      if (span <= 0.005) continue;
      const ticks = sampleSegmentSpacingTicks(k1, 6);
      charts.push({
        keyId: k1.id,
        startPct: k1.time * 100,
        spanPct: span * 100,
        holdWidthPct: (k1.hold ?? 0) * span * 100,
        ticksPct: ticks.map((p) => (k1.time + p * span) * 100),
        isSelected: k1.id === selectedKeyframeId,
      });
    }
    return charts;
  }, [mode, sortedKeys, selectedKeyframeId]);

  const duration = useMemo(() => {
    if (mode === 'keyframe' && clip) return clip.duration;
    const meta = GAME_PREVIEW_ANIMS.find((a) => a.id === gameAnimId);
    return meta ? meta.duration : 1.5;
  }, [mode, clip, gameAnimId]);

  const computeTimeFromClientX = useCallback((clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const raw = (clientX - rect.left) / rect.width;
    return Math.max(0, Math.min(1, Math.round(raw * 200) / 200));
  }, []);

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbingRef.current = true;
    draggingKeyIdRef.current = null;
    onScrubTime(computeTimeFromClientX(e.clientX));
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingKeyIdRef.current) {
      const nextT = computeTimeFromClientX(e.clientX);
      onMoveKeyframeTime(draggingKeyIdRef.current, nextT);
      onScrubTime(nextT);
      return;
    }
    if (scrubbingRef.current) {
      onScrubTime(computeTimeFromClientX(e.clientX));
    }
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    scrubbingRef.current = false;
    draggingKeyIdRef.current = null;
  };

  const handleKeyDiamondPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    keyId: string,
    keyTime: number,
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    onSelectKeyframe(keyId);
    onScrubTime(keyTime);
    draggingKeyIdRef.current = keyId;
    trackRef.current?.setPointerCapture(e.pointerId);
  };

  const currentSec = normalizedTime * duration;
  const currentFrame = Math.round(currentSec * 30);
  const totalFrames = Math.round(duration * 30);

  return (
    <div className="absolute right-3 bottom-3 left-3 z-10 rounded-[4px] border border-[#2C3038] bg-[#16181C] text-[#E6E9EF] select-none">
      {/* Expandable Interactive Timing Curve Graph Panel */}
      {!collapsed && curveOpen && mode === 'keyframe' && selectedKey && (
        <div className="border-b border-[#262A32] p-2.5 bg-[#14161A]">
          <MotionCurveEditor
            keyframe={selectedKey}
            activeSegmentU={activeSegmentU}
            onChangeEasing={(easing, bezier) =>
              onChangeKeyframeEasing(selectedKey.id, easing, bezier)
            }
            onChangeHold={(hold) => onChangeKeyframeHold(selectedKey.id, hold)}
          />
        </div>
      )}

      {/* Compact Transport Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5">
        {/* Left: Playback Transport */}
        <div className="flex items-center gap-1">
          {mode === 'keyframe' && (
            <button
              type="button"
              onClick={() => onStepKeyframe(-1)}
              title="Previous keyframe (,)"
              className="flex h-7 w-7 items-center justify-center rounded-[3px] border border-[#262A32] bg-[#1D2026] text-[#B0B7C3] hover:text-white transition-colors"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePlay}
            title={playing ? 'Pause (Space)' : 'Play (Space)'}
            className={`flex h-7 items-center gap-1.5 rounded-[3px] border px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              playing
                ? 'border-[#3B82F6] bg-[#2563EB] text-white'
                : 'border-[#2E3440] bg-[#1D2026] text-[#E6E9EF] hover:border-[#3B82F6]'
            }`}
          >
            {playing ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                Play
              </>
            )}
          </button>
          {mode === 'keyframe' && (
            <button
              type="button"
              onClick={() => onStepKeyframe(1)}
              title="Next keyframe (.)"
              className="flex h-7 w-7 items-center justify-center rounded-[3px] border border-[#262A32] bg-[#1D2026] text-[#B0B7C3] hover:text-white transition-colors"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
          )}

          {mode === 'keyframe' && (
            <button
              type="button"
              onClick={onToggleLoop}
              title="Toggle loop playback"
              className={`flex h-7 items-center gap-1 rounded-[3px] border px-2 text-[11px] font-medium whitespace-nowrap transition-colors ${
                loop
                  ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                  : 'border-[#262A32] bg-[#1D2026] text-[#8F96A3] hover:text-white'
              }`}
            >
              <Repeat className="h-3 w-3" />
              Loop
            </button>
          )}

          {/* Playback Speed Selector */}
          <div className="hidden sm:flex items-center gap-0.5 rounded-[3px] border border-[#262A32] bg-[#121418] p-0.5">
            {SPEED_OPTIONS.map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => onSpeedChange(sp)}
                className={`rounded-[2px] px-1.5 py-0.5 font-mono text-[10px] tabular-nums transition-colors ${
                  speed === sp
                    ? 'bg-[#2563EB] text-white'
                    : 'text-[#8F96A3] hover:text-white'
                }`}
              >
                {sp}x
              </button>
            ))}
          </div>
        </div>

        {/* Center: Clean Timecode Readout */}
        <div className="flex items-center gap-2 font-mono text-[11px] text-[#C2C8D2] tabular-nums">
          <span>
            {currentSec.toFixed(2)}s / {duration.toFixed(2)}s
          </span>
          <span className="text-[#4B5262]">·</span>
          <span className="text-[10px] text-[#8F96A3]">
            F{String(currentFrame).padStart(2, '0')}/{totalFrames}
          </span>
        </div>

        {/* Right: Curve Editor, Keyframe Actions & Collapse */}
        <div className="flex items-center gap-1">
          {mode === 'keyframe' && (
            <>
              <button
                type="button"
                disabled={!selectedKey}
                onClick={() => {
                  setCollapsed(false);
                  setCurveOpen((v) => !v);
                }}
                title="Open Motion Timing Curve & Bezier Graph Editor"
                className={`flex h-7 items-center gap-1 rounded-[3px] border px-2 text-[11px] font-medium whitespace-nowrap transition-colors disabled:opacity-40 ${
                  curveOpen
                    ? 'border-[#38BDF8] bg-[#162836] text-[#E0F2FE]'
                    : 'border-[#262A32] bg-[#1D2026] text-[#B0B7C3] hover:text-white'
                }`}
              >
                <Activity className="h-3 w-3" />
                Curve
              </button>
              <button
                type="button"
                onClick={onInsertOrUpdateKeyframe}
                title="Insert or update keyframe at playhead (K)"
                className="flex h-7 items-center gap-1 rounded-[3px] border border-[#F59E0B]/70 bg-[#2E2414] px-2 text-[11px] font-medium text-[#FEF3C7] whitespace-nowrap hover:border-[#F59E0B] transition-colors"
              >
                <KeyRound className="h-3 w-3" />
                + Key
              </button>
              <button
                type="button"
                disabled={!selectedKey || sortedKeys.length <= 2}
                onClick={() => selectedKey && onDeleteKeyframe(selectedKey.id)}
                title="Delete selected keyframe"
                className="flex h-7 w-7 items-center justify-center rounded-[3px] border border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:border-[#EF4444]/60 hover:text-[#F87171] disabled:opacity-35 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onTogglePivots}
            title="Toggle Joint Pivot Axes"
            className={`hidden md:flex h-7 items-center gap-1 rounded-[3px] border px-2 text-[11px] font-medium whitespace-nowrap transition-colors ${
              pivotsVisible
                ? 'border-[#F59E0B] bg-[#2E2414] text-[#FEF3C7]'
                : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
            }`}
          >
            <Axis3D className="h-3 w-3" />
            Pivots
          </button>
          <button
            type="button"
            onClick={onHideUi}
            title="Hide UI (H)"
            className="hidden lg:flex h-7 items-center gap-1 rounded-[3px] border border-[#262A32] bg-[#1D2026] px-2 text-[11px] font-medium text-[#9AA1AE] whitespace-nowrap hover:text-white transition-colors"
          >
            <EyeOff className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            title={collapsed ? 'Expand Timeline' : 'Collapse Timeline'}
            className="flex h-7 w-7 items-center justify-center rounded-[3px] border border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white transition-colors"
          >
            {collapsed ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Interactive Dope Sheet Track with Animator Timing & Spacing Chart */}
      {!collapsed && (
        <div className="border-t border-[#262A32] px-3 pt-2 pb-2.5 space-y-2">
          <div
            ref={trackRef}
            onPointerDown={handleTrackPointerDown}
            onPointerMove={handleTrackPointerMove}
            onPointerUp={handleTrackPointerUp}
            className="relative h-11 cursor-ew-resize rounded-[3px] border border-[#262A32] bg-[#111317]"
          >
            {/* Time Ruler Ticks */}
            {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
              <div
                key={tick}
                className="pointer-events-none absolute top-0 bottom-0 border-l border-[#20242C]"
                style={{ left: `${tick * 100}%` }}
              >
                <span className="ml-1 font-mono text-[9px] text-[#646B78] tabular-nums">
                  {(tick * duration).toFixed(2)}s
                </span>
              </div>
            ))}

            {/* Center Timing Baseline */}
            <div className="pointer-events-none absolute right-0 left-0 top-[64%] h-px bg-[#2A2F3A]" />

            {/* Animator Timing & Spacing Chart: Hold Bars + Acceleration Ticks */}
            {segmentCharts.map((seg) => (
              <React.Fragment key={seg.keyId}>
                {seg.holdWidthPct > 0.2 && (
                  <div
                    className="pointer-events-none absolute top-[54%] h-[9px] rounded-[1px] bg-[#F59E0B]/35 border border-[#F59E0B]/60"
                    style={{
                      left: `${seg.startPct}%`,
                      width: `${seg.holdWidthPct}%`,
                    }}
                  />
                )}
                {seg.ticksPct.map((tickPct, ti) => (
                  <div
                    key={`${seg.keyId}_t${ti}`}
                    className={`pointer-events-none absolute top-[56%] h-[7px] w-px ${
                      seg.isSelected ? 'bg-[#38BDF8]' : 'bg-[#4B5568]'
                    }`}
                    style={{ left: `${tickPct}%` }}
                  />
                ))}
              </React.Fragment>
            ))}

            {/* Playhead Fill + Needle */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 left-0 bg-[#3B82F6]/10"
              style={{ width: `${normalizedTime * 100}%` }}
            />
            <div
              className="pointer-events-none absolute top-0 bottom-0 z-10 w-[2px] -translate-x-1/2 bg-[#3B82F6]"
              style={{ left: `${normalizedTime * 100}%` }}
            >
              <div className="h-2 w-2.5 -translate-x-[4px] bg-[#3B82F6]" />
            </div>

            {/* Keyframe Diamonds (Draggable) */}
            {mode === 'keyframe' &&
              sortedKeys.map((kf) => {
                const isSelected = kf.id === selectedKeyframeId;
                return (
                  <button
                    key={kf.id}
                    type="button"
                    onPointerDown={(e) =>
                      handleKeyDiamondPointerDown(e, kf.id, kf.time)
                    }
                    title={`${kf.label || 'Keyframe'} (${(kf.time * duration).toFixed(2)}s · ${kf.easing}) — Drag to re-time`}
                    className={`absolute top-[64%] z-20 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border transition-transform hover:scale-125 ${
                      isSelected
                        ? 'border-white bg-[#F59E0B]'
                        : 'border-[#F59E0B] bg-[#2E2414] hover:bg-[#D97706]'
                    }`}
                    style={{ left: `${kf.time * 100}%` }}
                  />
                );
              })}
          </div>

          {/* Inline Selected Keyframe Quick Timing Bar */}
          {mode === 'keyframe' && selectedKey && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[#F59E0B] tabular-nums">
                  KEY @ {(selectedKey.time * duration).toFixed(2)}s
                </span>
                <input
                  type="text"
                  value={selectedKey.label ?? ''}
                  placeholder="Keyframe label..."
                  onChange={(e) =>
                    onChangeKeyframeLabel(selectedKey.id, e.target.value)
                  }
                  className="w-32 rounded-[3px] border border-[#262A32] bg-[#121418] px-1.5 py-0.5 text-[10px] text-[#E6E9EF] focus:border-[#3B82F6] focus:outline-none"
                />
                {(selectedKey.hold ?? 0) > 0.005 && (
                  <span className="font-mono text-[#8F96A3] tabular-nums">
                    Hold {Math.round((selectedKey.hold ?? 0) * 100)}%
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {EASING_PRESETS.slice(0, 6).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.description}
                    onClick={() =>
                      onChangeKeyframeEasing(selectedKey.id, opt.id, opt.bezier)
                    }
                    className={`rounded-[3px] border px-1.5 py-0.5 text-[10px] whitespace-nowrap transition-colors ${
                      selectedKey.easing === opt.id
                        ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                        : 'border-[#262A32] bg-[#1D2026] text-[#8F96A3] hover:text-white'
                    }`}
                  >
                    {opt.shortLabel}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setCurveOpen((v) => !v)}
                  className={`rounded-[3px] border px-1.5 py-0.5 text-[10px] whitespace-nowrap transition-colors ${
                    curveOpen || selectedKey.easing === 'custom'
                      ? 'border-[#38BDF8] bg-[#162836] text-[#E0F2FE]'
                      : 'border-[#262A32] bg-[#1D2026] text-[#93C5FD] hover:text-white'
                  }`}
                >
                  {curveOpen ? 'Hide Graph' : 'Edit Curve…'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
