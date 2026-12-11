'use client';

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  AnimEasing,
  CubicBezierTuple,
  DinoKeyframe,
  EASING_PRESETS,
  evaluateTimingCurve,
  getKeyframeBezier,
} from '@/lib/dino/studio/animationStudio';

interface MotionCurveEditorProps {
  keyframe: DinoKeyframe;
  /** Local segment progress 0..1 if playhead is currently inside this segment, else null */
  activeSegmentU: number | null;
  onChangeEasing: (easing: AnimEasing, bezier?: CubicBezierTuple) => void;
  onChangeHold: (hold: number) => void;
}

// SVG plot bounds: x in [0, 1], y in [-0.45, 1.45] to reveal anticipation & overshoot
const PAD_X = 16;
const PAD_Y = 12;
const PLOT_W = 168;
const PLOT_H = 88;
const SVG_W = PLOT_W + PAD_X * 2;
const SVG_H = PLOT_H + PAD_Y * 2;
const Y_MIN = -0.45;
const Y_MAX = 1.45;

function toSvgX(nx: number): number {
  return PAD_X + Math.max(0, Math.min(1, nx)) * PLOT_W;
}

function toSvgY(ny: number): number {
  const norm = (ny - Y_MIN) / (Y_MAX - Y_MIN);
  return PAD_Y + (1 - norm) * PLOT_H;
}

function fromSvgX(px: number): number {
  return Math.max(0, Math.min(1, (px - PAD_X) / PLOT_W));
}

function fromSvgY(py: number): number {
  const norm = 1 - (py - PAD_Y) / PLOT_H;
  const val = Y_MIN + norm * (Y_MAX - Y_MIN);
  return Math.max(-0.6, Math.min(1.6, Math.round(val * 100) / 100));
}

export default function MotionCurveEditor({
  keyframe,
  activeSegmentU,
  onChangeEasing,
  onChangeHold,
}: MotionCurveEditorProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null);

  const hold = keyframe.hold ?? 0;
  const bezier = useMemo(() => getKeyframeBezier(keyframe), [keyframe]);
  const supportsHandles =
    keyframe.easing !== 'flow' &&
    keyframe.easing !== 'bounce' &&
    keyframe.easing !== 'step';

  const curvePath = useMemo(() => {
    const steps = 44;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const y = evaluateTimingCurve(u, keyframe.easing, keyframe.bezier, hold);
      const sx = toSvgX(u);
      const sy = toSvgY(Math.max(Y_MIN, Math.min(Y_MAX, y)));
      pts.push(`${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [keyframe.easing, keyframe.bezier, hold]);

  const activeDot = useMemo(() => {
    if (activeSegmentU === null) return null;
    const y = evaluateTimingCurve(
      activeSegmentU,
      keyframe.easing,
      keyframe.bezier,
      hold,
    );
    return {
      x: toSvgX(activeSegmentU),
      y: toSvgY(Math.max(Y_MIN, Math.min(Y_MAX, y))),
    };
  }, [activeSegmentU, keyframe.easing, keyframe.bezier, hold]);

  const activePresetMeta = useMemo(
    () => EASING_PRESETS.find((p) => p.id === keyframe.easing),
    [keyframe.easing],
  );

  const updateHandleFromEvent = useCallback(
    (clientX: number, clientY: number, handle: 'p1' | 'p2') => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const px = ((clientX - rect.left) / rect.width) * SVG_W;
      const py = ((clientY - rect.top) / rect.height) * SVG_H;

      // Remap X relative to post-hold active motion region
      const rawX = fromSvgX(px);
      const motionSpan = Math.max(0.15, 1 - hold);
      const nx = Math.max(
        0,
        Math.min(1, Math.round(((rawX - hold) / motionSpan) * 100) / 100),
      );
      const ny = fromSvgY(py);

      const next: CubicBezierTuple =
        handle === 'p1'
          ? [nx, ny, bezier[2], bezier[3]]
          : [bezier[0], bezier[1], nx, ny];
      onChangeEasing('custom', next);
    },
    [bezier, hold, onChangeEasing],
  );

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle) return;
    updateHandleFromEvent(e.clientX, e.clientY, draggingHandle);
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingHandle && e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDraggingHandle(null);
  };

  // Visual coordinates for P0 (end of hold), P1, P2, P3
  const p0x = toSvgX(hold);
  const p0y = toSvgY(0);
  const p3x = toSvgX(1);
  const p3y = toSvgY(1);
  const p1x = toSvgX(hold + bezier[0] * (1 - hold));
  const p1y = toSvgY(Math.max(Y_MIN, Math.min(Y_MAX, bezier[1])));
  const p2x = toSvgX(hold + bezier[2] * (1 - hold));
  const p2y = toSvgY(Math.max(Y_MIN, Math.min(Y_MAX, bezier[3])));

  return (
    <div className="flex flex-wrap items-stretch gap-3 rounded-[4px] border border-[#262A32] bg-[#111317] p-2.5">
      {/* Interactive Cubic Bezier Graph */}
      <div className="flex flex-col items-center justify-between gap-1 shrink-0">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          className="h-[112px] w-[200px] rounded-[3px] border border-[#22262E] bg-[#0D0F13] touch-none"
        >
          {/* Overshoot & Anticipation subtle zones */}
          <rect
            x={PAD_X}
            y={PAD_Y}
            width={PLOT_W}
            height={toSvgY(1) - PAD_Y}
            fill="#1D283A"
            opacity={0.22}
          />
          <rect
            x={PAD_X}
            y={toSvgY(0)}
            width={PLOT_W}
            height={PAD_Y + PLOT_H - toSvgY(0)}
            fill="#2E2414"
            opacity={0.22}
          />

          {/* Hold flat region shading */}
          {hold > 0.005 && (
            <rect
              x={PAD_X}
              y={toSvgY(1)}
              width={toSvgX(hold) - PAD_X}
              height={toSvgY(0) - toSvgY(1)}
              fill="#F59E0B"
              opacity={0.14}
            />
          )}

          {/* Reference box (0..1) */}
          <line
            x1={PAD_X}
            y1={toSvgY(0)}
            x2={PAD_X + PLOT_W}
            y2={toSvgY(0)}
            stroke="#2B313C"
            strokeWidth={1}
          />
          <line
            x1={PAD_X}
            y1={toSvgY(1)}
            x2={PAD_X + PLOT_W}
            y2={toSvgY(1)}
            stroke="#2B313C"
            strokeWidth={1}
          />
          <line
            x1={toSvgX(0.5)}
            y1={toSvgY(0)}
            x2={toSvgX(0.5)}
            y2={toSvgY(1)}
            stroke="#1F242D"
            strokeDasharray="2 2"
            strokeWidth={1}
          />
          {/* Linear diagonal guide */}
          <line
            x1={p0x}
            y1={p0y}
            x2={p3x}
            y2={p3y}
            stroke="#262C36"
            strokeDasharray="3 3"
            strokeWidth={1}
          />

          {/* Motion Curve */}
          <path
            d={curvePath}
            fill="none"
            stroke="#38BDF8"
            strokeWidth={2}
            strokeLinecap="round"
          />

          {/* Bezier Tangent Lines & Draggable Handles */}
          {supportsHandles && (
            <>
              <line
                x1={p0x}
                y1={p0y}
                x2={p1x}
                y2={p1y}
                stroke="#3B82F6"
                strokeWidth={1}
                opacity={0.85}
              />
              <line
                x1={p3x}
                y1={p3y}
                x2={p2x}
                y2={p2y}
                stroke="#F59E0B"
                strokeWidth={1}
                opacity={0.85}
              />
              <circle
                cx={p1x}
                cy={p1y}
                r={5}
                fill="#3B82F6"
                stroke="#F8FAFC"
                strokeWidth={1.2}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  svgRef.current?.setPointerCapture(e.pointerId);
                  setDraggingHandle('p1');
                }}
              />
              <circle
                cx={p2x}
                cy={p2y}
                r={5}
                fill="#F59E0B"
                stroke="#F8FAFC"
                strokeWidth={1.2}
                className="cursor-grab active:cursor-grabbing"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  svgRef.current?.setPointerCapture(e.pointerId);
                  setDraggingHandle('p2');
                }}
              />
            </>
          )}

          {/* Live Playhead Position on Curve */}
          {activeDot && (
            <circle
              cx={activeDot.x}
              cy={activeDot.y}
              r={3.5}
              fill="#F8FAFC"
              stroke="#0EA5E9"
              strokeWidth={1.5}
            />
          )}
        </svg>

        <div className="flex w-full items-center justify-between font-mono text-[9px] text-[#7F8794] tabular-nums">
          <span>
            {keyframe.easing === 'flow'
              ? 'Catmull-Rom Spline'
              : keyframe.easing === 'bounce'
                ? 'Damped Impact Bounce'
                : keyframe.easing === 'step'
                  ? 'Pose Hold Step'
                  : `(${bezier[0].toFixed(2)}, ${bezier[1].toFixed(2)}, ${bezier[2].toFixed(2)}, ${bezier[3].toFixed(2)})`}
          </span>
        </div>
      </div>

      {/* Right Side: Presets + Hold Slider */}
      <div className="flex flex-1 min-w-[230px] flex-col justify-between gap-2">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
              Motion Timing Curve
            </span>
            <span className="text-[10px] text-[#7F8794]">
              {keyframe.easing === 'custom'
                ? 'Custom Bezier'
                : activePresetMeta?.label ?? keyframe.easing}
            </span>
          </div>

          <div className="grid grid-cols-5 gap-1">
            {EASING_PRESETS.map((preset) => {
              const active = keyframe.easing === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => onChangeEasing(preset.id, preset.bezier)}
                  className={`rounded-[3px] border px-1.5 py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                      : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:border-[#3A404C] hover:text-white'
                  }`}
                >
                  {preset.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        {/* Pose Hold / Impact Hit-Stop Control */}
        <div className="space-y-1 border-t border-[#22262E] pt-2">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-[#C2C8D2]">
              Pose Hold / Impact Pause
            </span>
            <span className="font-mono text-[#F59E0B] tabular-nums">
              {Math.round(hold * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={0.35}
            step={0.01}
            value={hold}
            onChange={(e) => onChangeHold(parseFloat(e.target.value))}
            className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#F59E0B]"
          />
          <p className="text-[10px] text-[#7F8794]">
            {activePresetMeta?.description ??
              'Drag the blue and amber handles to sculpt acceleration, anticipation, or overshoot.'}
          </p>
        </div>
      </div>
    </div>
  );
}
