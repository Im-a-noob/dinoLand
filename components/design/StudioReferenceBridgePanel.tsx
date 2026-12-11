'use client';

import React, { useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  FileImage,
  Layers,
  RefreshCw,
  Scan,
  Upload,
} from 'lucide-react';
import type {
  OverlayConfig,
  SilhouetteEvaluationResult,
  SplineControlPoint,
  SplinePointCategory,
} from '@/lib/dino/inspector/types';
import {
  getBlueprintDataUrl,
  REFERENCE_BLUEPRINT_PRESETS,
} from '@/lib/dino/inspector/referenceBridge';

interface StudioReferenceBridgePanelProps {
  targetId: string;
  variant: string;
  overlayConfig: OverlayConfig;
  onChangeOverlayConfig: (patch: Partial<OverlayConfig>) => void;
  splineHandlesVisible: boolean;
  onToggleSplineHandles: (visible?: boolean) => void;
  controlPoints: SplineControlPoint[];
  onChangeControlPoint: (pointId: string, value: number) => void;
  onEvaluateSilhouette: () => Promise<SilhouetteEvaluationResult | null>;
  onExportSplineCode: () => string;
  showDiffHeatmapOnViewport: boolean;
  onToggleDiffHeatmapOnViewport: (show: boolean) => void;
  latestIoUResult: SilhouetteEvaluationResult | null;
}

const CATEGORY_COLOR_BADGES: Record<
  SplinePointCategory,
  { label: string; dotClass: string; textClass: string }
> = {
  width: {
    label: 'WIDTH / Z',
    dotClass: 'bg-sky-400',
    textClass: 'text-sky-300',
  },
  height: {
    label: 'HEIGHT / Y',
    dotClass: 'bg-emerald-400',
    textClass: 'text-emerald-300',
  },
  camber: {
    label: 'CAMBER / CURVE',
    dotClass: 'bg-amber-400',
    textClass: 'text-amber-300',
  },
  dorsal_crest: {
    label: 'DORSAL / CREST',
    dotClass: 'bg-rose-400',
    textClass: 'text-rose-300',
  },
  anal_crest: {
    label: 'VENTRAL / TAIL',
    dotClass: 'bg-purple-400',
    textClass: 'text-purple-300',
  },
};

export function StudioReferenceBridgePanel({
  targetId,
  variant,
  overlayConfig,
  onChangeOverlayConfig,
  splineHandlesVisible,
  onToggleSplineHandles,
  controlPoints,
  onChangeControlPoint,
  onEvaluateSilhouette,
  onExportSplineCode,
  showDiffHeatmapOnViewport,
  onToggleDiffHeatmapOnViewport,
  latestIoUResult,
}: StudioReferenceBridgePanelProps) {
  const [selectedPresetId, setSelectedPresetId] = useState<string>(
    overlayConfig.blueprintId || 'trex_side',
  );
  const [customUrlInput, setCustomUrlInput] = useState<string>('');
  const [evaluating, setEvaluating] = useState<boolean>(false);
  const [exportedCode, setExportedCode] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  const handleSelectBlueprintPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = REFERENCE_BLUEPRINT_PRESETS.find((p) => p.id === presetId);
    const url = getBlueprintDataUrl(presetId);
    onChangeOverlayConfig({
      enabled: true,
      blueprintId: presetId,
      imageUrl: url,
      view: preset?.view ?? 'side',
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeOverlayConfig({
          enabled: true,
          imageUrl: reader.result,
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRunIoU = async () => {
    setEvaluating(true);
    try {
      await onEvaluateSilhouette();
    } finally {
      setEvaluating(false);
    }
  };

  const handleGenerateCode = () => {
    const code = onExportSplineCode();
    setExportedCode(code);
  };

  const handleCopyCode = () => {
    if (!exportedCode) return;
    navigator.clipboard.writeText(exportedCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const iouPercent = latestIoUResult ? latestIoUResult.iou * 100 : 0;
  const meshOnlyPixels = latestIoUResult
    ? Math.max(
        0,
        latestIoUResult.renderPixelCount - latestIoUResult.intersectionCount,
      )
    : 0;
  const refOnlyPixels = latestIoUResult
    ? Math.max(
        0,
        latestIoUResult.referencePixelCount - latestIoUResult.intersectionCount,
      )
    : 0;

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
      {/* Header Banner */}
      <div className="rounded-lg border border-amber-500/25 bg-amber-950/15 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
            Realtime 3D Reference Bridge
          </span>
          <span className="font-mono tabular-nums text-[10px] text-stone-400">
            window.__dino_bridge
          </span>
        </div>
        <p className="mt-1 text-[11px] text-stone-400 leading-relaxed">
          Align 2D reference blueprints over the live WebGL viewport, drag 3D
          spline control gizmos, and compute pixel-level Silhouette IoU %.
        </p>
      </div>

      {/* Section 1: Reference Blueprint Overlay */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <FileImage className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-300">
              1. Reference Blueprint Overlay
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const nextEnabled = !overlayConfig.enabled;
              const nextUrl =
                overlayConfig.imageUrl || getBlueprintDataUrl(selectedPresetId);
              onChangeOverlayConfig({
                enabled: nextEnabled,
                blueprintId: selectedPresetId,
                imageUrl: nextUrl,
              });
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors ${
              overlayConfig.enabled
                ? 'bg-amber-500 text-stone-950'
                : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
            }`}
          >
            {overlayConfig.enabled ? (
              <>
                <Eye className="w-3 h-3" /> Overlay Active
              </>
            ) : (
              <>
                <EyeOff className="w-3 h-3" /> Enable Overlay
              </>
            )}
          </button>
        </div>

        {/* Built-in Blueprint Selector */}
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-stone-400 mb-1">
            Built-in Anatomical / Architectural Blueprints
          </label>
          <select
            value={selectedPresetId}
            onChange={(e) => handleSelectBlueprintPreset(e.target.value)}
            className="w-full rounded bg-stone-950 border border-stone-800 px-2.5 py-1.5 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
          >
            {REFERENCE_BLUEPRINT_PRESETS.map((bp) => (
              <option key={bp.id} value={bp.id}>
                {bp.name} ({bp.view.toUpperCase()})
              </option>
            ))}
          </select>
        </div>

        {/* Custom Image URL or Local Upload */}
        <div className="grid grid-cols-1 gap-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={customUrlInput}
              onChange={(e) => setCustomUrlInput(e.target.value)}
              placeholder="Paste custom reference image URL or DataURL..."
              className="flex-1 rounded bg-stone-950 border border-stone-800 px-2.5 py-1 text-[11px] text-stone-200 placeholder:text-stone-600 focus:outline-none focus:border-amber-500/60"
            />
            <button
              type="button"
              onClick={() => {
                if (!customUrlInput.trim()) return;
                onChangeOverlayConfig({
                  enabled: true,
                  imageUrl: customUrlInput.trim(),
                });
              }}
              className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[10px] font-bold uppercase text-stone-200 whitespace-nowrap shrink-0"
            >
              Load URL
            </button>
          </div>
          <label className="flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded border border-dashed border-stone-700 hover:border-amber-500/50 bg-stone-950/60 cursor-pointer text-[11px] text-stone-300 transition-colors">
            <Upload className="w-3.5 h-3.5 text-amber-400" />
            <span>Upload Local Reference PNG / SVG Blueprint</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              className="hidden"
            />
          </label>
        </div>

        {/* View Lock Preset */}
        <div>
          <span className="block text-[10px] uppercase tracking-wider text-stone-400 mb-1">
            Camera Orthographic Alignment Lock
          </span>
          <div className="grid grid-cols-4 gap-1">
            {(['side', 'top', 'front', 'custom'] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onChangeOverlayConfig({ view: v })}
                className={`py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-colors ${
                  overlayConfig.view === v
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-stone-950 text-stone-400 border border-stone-800 hover:text-stone-200'
                }`}
              >
                {v}
              </button>
            ))}
          </div>
        </div>

        {/* Opacity, Scale, Offset X/Y */}
        <div className="space-y-2 pt-1">
          <div>
            <div className="flex justify-between text-[11px]">
              <span className="text-stone-400">Blueprint Opacity</span>
              <span className="font-mono tabular-nums text-amber-300">
                {Math.round(overlayConfig.opacity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={0.95}
              step={0.01}
              value={overlayConfig.opacity}
              onChange={(e) =>
                onChangeOverlayConfig({ opacity: parseFloat(e.target.value) })
              }
              className="w-full accent-amber-500 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-[11px]">
              <span className="text-stone-400">Scale Multiplier</span>
              <span className="font-mono tabular-nums text-stone-300">
                {overlayConfig.scale.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.02}
              value={overlayConfig.scale}
              onChange={(e) =>
                onChangeOverlayConfig({ scale: parseFloat(e.target.value) })
              }
              className="w-full accent-amber-500 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="flex justify-between text-[10px]">
                <span className="text-stone-400">Offset X</span>
                <span className="font-mono tabular-nums text-stone-300">
                  {overlayConfig.offsetX}px
                </span>
              </div>
              <input
                type="range"
                min={-240}
                max={240}
                step={2}
                value={overlayConfig.offsetX}
                onChange={(e) =>
                  onChangeOverlayConfig({
                    offsetX: parseInt(e.target.value, 10),
                  })
                }
                className="w-full accent-amber-500 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-[10px]">
                <span className="text-stone-400">Offset Y</span>
                <span className="font-mono tabular-nums text-stone-300">
                  {overlayConfig.offsetY}px
                </span>
              </div>
              <input
                type="range"
                min={-240}
                max={240}
                step={2}
                value={overlayConfig.offsetY}
                onChange={(e) =>
                  onChangeOverlayConfig({
                    offsetY: parseInt(e.target.value, 10),
                  })
                }
                className="w-full accent-amber-500 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Silhouette Match Evaluator (IoU %) */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Scan className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-300">
              2. Silhouette Match (IoU %)
            </span>
          </div>
          <button
            type="button"
            disabled={evaluating}
            onClick={handleRunIoU}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw
              className={`w-3 h-3 ${evaluating ? 'animate-spin' : ''}`}
            />
            {evaluating ? 'Scanning 256×256...' : 'Evaluate IoU'}
          </button>
        </div>

        {latestIoUResult ? (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-baseline justify-between">
              <span className="text-xs text-stone-400">
                Intersection over Union
              </span>
              <span
                className={`font-mono tabular-nums text-lg font-bold ${
                  iouPercent >= 70
                    ? 'text-emerald-400'
                    : iouPercent >= 45
                      ? 'text-amber-400'
                      : 'text-rose-400'
                }`}
              >
                {latestIoUResult.matchPercentage}
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-stone-950 overflow-hidden border border-stone-800">
              <div
                className={`h-full transition-all duration-300 ${
                  iouPercent >= 70
                    ? 'bg-emerald-500'
                    : iouPercent >= 45
                      ? 'bg-amber-500'
                      : 'bg-rose-500'
                }`}
                style={{
                  width: `${Math.min(100, Math.max(4, iouPercent))}%`,
                }}
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums">
              <div className="rounded bg-stone-950/90 p-1.5 border border-stone-800">
                <div className="text-emerald-400 font-bold">MATCH (GREEN)</div>
                <div className="text-stone-300 mt-0.5">
                  {latestIoUResult.intersectionCount.toLocaleString()} px
                </div>
              </div>
              <div className="rounded bg-stone-950/90 p-1.5 border border-stone-800">
                <div className="text-rose-400 font-bold">OVERFLOW (RED)</div>
                <div className="text-stone-300 mt-0.5">
                  {meshOnlyPixels.toLocaleString()} px
                </div>
              </div>
              <div className="rounded bg-stone-950/90 p-1.5 border border-stone-800">
                <div className="text-sky-400 font-bold">MISSING (BLUE)</div>
                <div className="text-stone-300 mt-0.5">
                  {refOnlyPixels.toLocaleString()} px
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-stone-400">
                Project Diff Heatmap on Viewport
              </span>
              <button
                type="button"
                onClick={() =>
                  onToggleDiffHeatmapOnViewport(!showDiffHeatmapOnViewport)
                }
                className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-colors ${
                  showDiffHeatmapOnViewport
                    ? 'bg-emerald-500 text-stone-950'
                    : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
                }`}
              >
                {showDiffHeatmapOnViewport ? 'Showing Diff' : 'Show Diff Map'}
              </button>
            </div>
          </div>
        ) : (
          <p className="text-[11px] text-stone-500">
            Click &ldquo;Evaluate IoU&rdquo; to compare the live 3D mesh
            silhouette against the reference blueprint on a 256×256 grid.
          </p>
        )}
      </div>

      {/* Section 3: In-Memory 3D Spline Control Points & Interactive Gizmos */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Crosshair className="w-3.5 h-3.5 text-sky-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-300">
              3. 3D Spline Control Points ({controlPoints.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => onToggleSplineHandles(!splineHandlesVisible)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0 transition-colors ${
              splineHandlesVisible
                ? 'bg-sky-400 text-stone-950'
                : 'bg-stone-800 text-stone-300 hover:bg-stone-700'
            }`}
          >
            <Layers className="w-3 h-3" />
            {splineHandlesVisible ? '3D Gizmos: ON' : '3D Gizmos: OFF'}
          </button>
        </div>

        <p className="text-[11px] text-stone-400">
          Drag sliders below or enable <strong>3D Gizmos</strong> to drag
          color-coded spheres directly in the 3D viewport.
        </p>

        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {controlPoints.map((pt) => {
            const badge =
              CATEGORY_COLOR_BADGES[pt.category] ?? CATEGORY_COLOR_BADGES.width;
            return (
              <div
                key={pt.id}
                className="rounded bg-stone-950/75 border border-stone-800/80 p-2 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${badge.dotClass}`}
                    />
                    <span className="text-[11px] font-semibold text-stone-200">
                      {pt.name}
                    </span>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-amber-300">
                    {pt.value.toFixed(2)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[9px] font-mono text-stone-500">
                  <span>id: {pt.id}</span>
                  <span className={badge.textClass}>{badge.label}</span>
                </div>
                <input
                  type="range"
                  min={pt.min}
                  max={pt.max}
                  step={pt.step}
                  value={pt.value}
                  onChange={(e) =>
                    onChangeControlPoint(pt.id, parseFloat(e.target.value))
                  }
                  className="w-full accent-amber-500 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 4: Export Tuned Spline Points to TypeScript */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-300">
              4. Export Spline Constants (TS)
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleGenerateCode}
              className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-[10px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0"
            >
              Generate TS
            </button>
            {exportedCode && (
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 text-[10px] font-bold uppercase whitespace-nowrap shrink-0"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" /> Copy
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {exportedCode ? (
          <pre className="rounded bg-stone-950 border border-stone-800 p-2.5 text-[10px] font-mono text-emerald-300 overflow-x-auto max-h-44">
            {exportedCode}
          </pre>
        ) : (
          <p className="text-[11px] text-stone-500">
            Export current spline coordinates for{' '}
            <span className="font-mono text-stone-300">
              {targetId} ({variant})
            </span>{' '}
            to paste directly into your procedural geometry builders.
          </p>
        )}
      </div>
    </div>
  );
}
