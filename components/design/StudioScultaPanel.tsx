'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  CheckCircle2,
  Code2,
  Copy,
  Cpu,
  Download,
  Eye,
  Play,
  RotateCcw,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import type { SpeciesId } from '@/lib/dino/types';
import {
  buildScultaAccessoryThreeGroup,
  type ScultaParsedPart,
} from '@/lib/dino/model/scultaGlbParser';
import {
  SCULTA_ACCESSORY_PRESETS,
  SCULTA_DINO_PRESETS,
  type ScultaAccessoryMountTransform,
  type ScultaAccessoryPivot,
  type ScultaParamSpec,
} from '@/lib/dino/studio/scultaPresets';
import {
  applyScultaParamsToScript,
  evaluateScultaInBrowser,
  getBrowserScultaEngine,
  type ScultaEvalResult,
} from '@/lib/dino/studio/scultaRuntime';

export interface StudioScultaPanelProps {
  species: SpeciesId;
  isDinoSpecies: boolean;
  onApplyScultaDinoOverride: (parts: ScultaParsedPart[] | null) => void;
  onApplyScultaAccessory: (
    group: THREE.Group | null,
    pivot: ScultaAccessoryPivot,
    transform: ScultaAccessoryMountTransform,
  ) => void;
  onClearScultaAccessory: () => void;
}

type ScultaMode = 'dino' | 'accessory';

function buildDefaultParamMap(specs: ScultaParamSpec[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of specs) out[s.key] = s.defaultValue;
  return out;
}

export function StudioScultaPanel({
  species,
  isDinoSpecies,
  onApplyScultaDinoOverride,
  onApplyScultaAccessory,
  onClearScultaAccessory,
}: StudioScultaPanelProps) {
  const activeDinoSpecies: SpeciesId = isDinoSpecies ? species : 'trex';

  const [mode, setMode] = useState<ScultaMode>('dino');
  const [accessoryId, setAccessoryId] = useState<string>(
    SCULTA_ACCESSORY_PRESETS[0].id,
  );
  const [engineStatus, setEngineStatus] = useState<
    'idle' | 'loading' | 'ready' | 'error'
  >('idle');
  const [engineError, setEngineError] = useState<string | null>(null);

  const activeDinoPreset = SCULTA_DINO_PRESETS[activeDinoSpecies];
  const activeAccessoryPreset = useMemo(
    () =>
      SCULTA_ACCESSORY_PRESETS.find((p) => p.id === accessoryId) ??
      SCULTA_ACCESSORY_PRESETS[0],
    [accessoryId],
  );

  const activeSpecs =
    mode === 'dino' ? activeDinoPreset.params : activeAccessoryPreset.params;
  const baseScript =
    mode === 'dino' ? activeDinoPreset.code : activeAccessoryPreset.code;

  const [params, setParams] = useState<Record<string, number>>(() =>
    buildDefaultParamMap(activeSpecs),
  );
  const [scriptText, setScriptText] = useState<string>(baseScript);
  const [showCodeEditor, setShowCodeEditor] = useState<boolean>(false);
  const [renderPreview, setRenderPreview] = useState<boolean>(false);

  const [pivot, setPivot] = useState<ScultaAccessoryPivot>(
    activeAccessoryPreset.defaultPivot,
  );
  const [mountTransform, setMountTransform] =
    useState<ScultaAccessoryMountTransform>(
      activeAccessoryPreset.defaultTransform,
    );

  const [evaluating, setEvaluating] = useState<boolean>(false);
  const [evalResult, setEvalResult] = useState<ScultaEvalResult | null>(null);
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  const [hasLiveDinoOverride, setHasLiveDinoOverride] = useState<boolean>(false);
  const [hasLiveAccessory, setHasLiveAccessory] = useState<boolean>(false);

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const evalSeqRef = useRef(0);

  // Lazy-init WASM engine on panel mount
  useEffect(() => {
    let cancelled = false;
    setEngineStatus('loading');
    getBrowserScultaEngine()
      .then(() => {
        if (!cancelled) {
          setEngineStatus('ready');
          setEngineError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setEngineStatus('error');
          setEngineError(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync preset script & sliders when mode, species, or accessory preset changes
  useEffect(() => {
    const nextSpecs =
      mode === 'dino' ? activeDinoPreset.params : activeAccessoryPreset.params;
    const nextCode =
      mode === 'dino' ? activeDinoPreset.code : activeAccessoryPreset.code;
    setParams(buildDefaultParamMap(nextSpecs));
    setScriptText(nextCode);
    if (mode === 'accessory') {
      setPivot(activeAccessoryPreset.defaultPivot);
      setMountTransform({
        pos: [...activeAccessoryPreset.defaultTransform.pos] as [
          number,
          number,
          number,
        ],
        rotDeg: [...activeAccessoryPreset.defaultTransform.rotDeg] as [
          number,
          number,
          number,
        ],
        scale: activeAccessoryPreset.defaultTransform.scale,
      });
    }
  }, [mode, activeDinoPreset, activeAccessoryPreset]);

  const runScultaEvaluation = useCallback(
    async (
      source: string,
      paramValues: Record<string, number>,
      applyToViewport: boolean,
      targetMode: ScultaMode,
      targetPivot: ScultaAccessoryPivot,
      targetTransform: ScultaAccessoryMountTransform,
      wantPreview: boolean,
    ) => {
      const seq = ++evalSeqRef.current;
      setEvaluating(true);
      const res = await evaluateScultaInBrowser(source, paramValues, {
        renderPreview: wantPreview,
        previewSize: 440,
      });
      if (seq !== evalSeqRef.current) return;
      setEvaluating(false);
      setEvalResult(res);
      if (res.ok) {
        setEngineStatus('ready');
        setEngineError(null);
      }

      if (!applyToViewport || !res.ok || !res.parts) return;

      if (targetMode === 'dino') {
        if (isDinoSpecies) {
          onApplyScultaDinoOverride(res.parts);
          setHasLiveDinoOverride(true);
        }
      } else {
        const group = buildScultaAccessoryThreeGroup(res.parts);
        onApplyScultaAccessory(group, targetPivot, targetTransform);
        setHasLiveAccessory(true);
      }
    },
    [isDinoSpecies, onApplyScultaAccessory, onApplyScultaDinoOverride],
  );

  const scheduleEval = useCallback(
    (
      nextScript: string,
      nextParams: Record<string, number>,
      nextPivot: ScultaAccessoryPivot,
      nextTransform: ScultaAccessoryMountTransform,
    ) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        void runScultaEvaluation(
          nextScript,
          nextParams,
          true,
          mode,
          nextPivot,
          nextTransform,
          renderPreview,
        );
      }, 110);
    },
    [mode, renderPreview, runScultaEvaluation],
  );

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const handleParamChange = (key: string, value: number) => {
    const nextParams = { ...params, [key]: value };
    const nextScript = applyScultaParamsToScript(scriptText, nextParams);
    setParams(nextParams);
    setScriptText(nextScript);
    scheduleEval(nextScript, nextParams, pivot, mountTransform);
  };

  const handleResetPreset = () => {
    const nextParams = buildDefaultParamMap(activeSpecs);
    setParams(nextParams);
    setScriptText(baseScript);
    if (mode === 'accessory') {
      setPivot(activeAccessoryPreset.defaultPivot);
      const defT: ScultaAccessoryMountTransform = {
        pos: [...activeAccessoryPreset.defaultTransform.pos] as [
          number,
          number,
          number,
        ],
        rotDeg: [...activeAccessoryPreset.defaultTransform.rotDeg] as [
          number,
          number,
          number,
        ],
        scale: activeAccessoryPreset.defaultTransform.scale,
      };
      setMountTransform(defT);
      void runScultaEvaluation(
        baseScript,
        nextParams,
        true,
        mode,
        activeAccessoryPreset.defaultPivot,
        defT,
        renderPreview,
      );
    } else {
      void runScultaEvaluation(
        baseScript,
        nextParams,
        true,
        mode,
        pivot,
        mountTransform,
        renderPreview,
      );
    }
  };

  const handleMountTransformChange = (
    patch: Partial<ScultaAccessoryMountTransform>,
    nextPivot: ScultaAccessoryPivot = pivot,
  ) => {
    const nextTransform: ScultaAccessoryMountTransform = {
      pos: patch.pos ?? mountTransform.pos,
      rotDeg: patch.rotDeg ?? mountTransform.rotDeg,
      scale: patch.scale ?? mountTransform.scale,
    };
    setPivot(nextPivot);
    setMountTransform(nextTransform);
    if (evalResult?.ok && evalResult.parts && mode === 'accessory') {
      const group = buildScultaAccessoryThreeGroup(evalResult.parts);
      onApplyScultaAccessory(group, nextPivot, nextTransform);
      setHasLiveAccessory(true);
    }
  };

  const handleDownloadGlb = () => {
    if (!evalResult?.glbBytes) return;
    const copy = new Uint8Array(evalResult.glbBytes.byteLength);
    copy.set(evalResult.glbBytes);
    const blob = new Blob([copy.buffer], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mode === 'dino' ? activeDinoSpecies + '_full' : activeAccessoryPreset.id}.glb`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptText);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 1500);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
      {/* Engine Header & WASM Status */}
      <div className="flex items-center justify-between gap-2 rounded-lg border border-stone-800 bg-stone-900/60 px-2.5 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Cpu className="w-4 h-4 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-stone-100 truncate">
              Sculta CAD Kernel
            </div>
            <div className="text-[10px] text-stone-400 truncate">
              Pure-Rust B-rep &amp; Manifold WASM
            </div>
          </div>
        </div>
        <span
          className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold shrink-0 ${
            engineStatus === 'ready'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
              : engineStatus === 'loading'
                ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                : engineStatus === 'error'
                  ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                  : 'bg-stone-800 text-stone-400'
          }`}
        >
          {evaluating
            ? 'EVAL...'
            : engineStatus === 'ready'
              ? 'WASM READY'
              : engineStatus === 'loading'
                ? 'LOADING'
                : engineStatus === 'error'
                  ? 'ERROR'
                  : 'IDLE'}
        </span>
      </div>

      {engineError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-2 text-[10px] text-rose-200 font-mono">
          {engineError}
        </div>
      )}

      {/* Mode Switcher */}
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-stone-900 p-1 border border-stone-800">
        <button
          type="button"
          onClick={() => setMode('accessory')}
          className={`py-1.5 rounded text-[10px] font-bold transition-colors ${
            mode === 'accessory'
              ? 'bg-sky-500 text-stone-950'
              : 'text-stone-400 hover:text-stone-200'
          }`}
        >
          CAD Accessory
        </button>
        <button
          type="button"
          onClick={() => setMode('dino')}
          className={`py-1.5 rounded text-[10px] font-bold transition-colors ${
            mode === 'dino'
              ? 'bg-sky-500 text-stone-950'
              : 'text-stone-400 hover:text-stone-200'
          }`}
        >
          Full Dino (16-Bone)
        </button>
      </div>

      {/* Preset Selection */}
      {mode === 'accessory' ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Parametric Accessory
            </span>
            {hasLiveAccessory && (
              <button
                type="button"
                onClick={() => {
                  onClearScultaAccessory();
                  setHasLiveAccessory(false);
                }}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-800 hover:bg-rose-950/60 text-stone-300 hover:text-rose-200 text-[10px]"
              >
                <Trash2 className="w-3 h-3" /> Detach
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {SCULTA_ACCESSORY_PRESETS.map((preset) => {
              const active = preset.id === accessoryId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setAccessoryId(preset.id)}
                  className={`rounded-md border px-2 py-1.5 text-left transition-colors ${
                    active
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                      : 'border-stone-800 bg-stone-900/50 text-stone-300 hover:border-stone-700'
                  }`}
                >
                  <div className="text-[11px] font-semibold truncate">
                    {preset.label}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-stone-400 leading-relaxed">
            {activeAccessoryPreset.description}
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-stone-800 bg-stone-900/50 p-2.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Active Dino: {activeDinoPreset.label}
            </span>
            {hasLiveDinoOverride && (
              <button
                type="button"
                onClick={() => {
                  onApplyScultaDinoOverride(null);
                  setHasLiveDinoOverride(false);
                }}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-[10px]"
              >
                <RotateCcw className="w-3 h-3" /> Baked Dino
              </button>
            )}
          </div>
          {!isDinoSpecies && (
            <p className="text-[10px] text-amber-300">
              Select a dinosaur species in the Target dropdown to live-override
              its 16-bone Sculta CAD mesh.
            </p>
          )}
        </div>
      )}

      {/* Primary Action Row */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() =>
            void runScultaEvaluation(
              scriptText,
              params,
              true,
              mode,
              pivot,
              mountTransform,
              renderPreview,
            )
          }
          disabled={evaluating || engineStatus === 'loading'}
          className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md bg-sky-500 hover:bg-sky-400 disabled:opacity-50 px-3 py-1.5 text-[11px] font-bold text-stone-950 transition-colors"
        >
          <Play className="w-3.5 h-3.5" />
          {mode === 'accessory' ? 'Build & Mount' : 'Eval & Apply Dino'}
        </button>
        <button
          type="button"
          onClick={handleResetPreset}
          title="Reset parameters and script"
          className="inline-flex items-center justify-center rounded-md border border-stone-700 bg-stone-800 hover:bg-stone-700 p-1.5 text-stone-200"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setRenderPreview((v) => !v)}
          title="Toggle 4-view Sculta PNG preview"
          className={`inline-flex items-center justify-center rounded-md border p-1.5 transition-colors ${
            renderPreview
              ? 'border-sky-500/60 bg-sky-500/20 text-sky-300'
              : 'border-stone-700 bg-stone-800 text-stone-300 hover:bg-stone-700'
          }`}
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Parametric Sliders */}
      <div className="rounded-lg border border-stone-800 bg-stone-900/40 p-2.5 space-y-2.5">
        <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
          Parametric Dimensions
        </div>
        {activeSpecs.map((spec) => {
          const val = params[spec.key] ?? spec.defaultValue;
          return (
            <div key={spec.key} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-stone-300">{spec.label}</span>
                <span className="font-mono text-sky-300 tabular-nums">
                  {Number.isInteger(spec.step) ? val.toFixed(0) : val.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={spec.min}
                max={spec.max}
                step={spec.step}
                value={val}
                onChange={(e) =>
                  handleParamChange(spec.key, parseFloat(e.target.value))
                }
                className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-stone-800 accent-sky-400"
              />
            </div>
          );
        })}
      </div>

      {/* Bone Mount Controls (Accessory Mode) */}
      {mode === 'accessory' && (
        <div className="rounded-lg border border-stone-800 bg-stone-900/40 p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
              Bone Mount &amp; Transform
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { id: 'headPivot', label: 'Head' },
                { id: 'bodyPivot', label: 'Body' },
                { id: 'tailTipPivot', label: 'Tail Tip' },
              ] as const
            ).map((pv) => (
              <button
                key={pv.id}
                type="button"
                onClick={() => handleMountTransformChange({}, pv.id)}
                className={`py-1 rounded text-[10px] font-semibold border transition-colors ${
                  pivot === pv.id
                    ? 'border-sky-500/50 bg-sky-500/20 text-sky-200'
                    : 'border-stone-800 bg-stone-950 text-stone-400 hover:text-stone-200'
                }`}
              >
                {pv.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            {(
              [
                {
                  label: 'Offset Y',
                  val: mountTransform.pos[1],
                  min: -1.2,
                  max: 1.2,
                  step: 0.02,
                  onChange: (v: number) =>
                    handleMountTransformChange({
                      pos: [mountTransform.pos[0], v, mountTransform.pos[2]],
                    }),
                },
                {
                  label: 'Offset Z',
                  val: mountTransform.pos[2],
                  min: -1.5,
                  max: 1.5,
                  step: 0.02,
                  onChange: (v: number) =>
                    handleMountTransformChange({
                      pos: [mountTransform.pos[0], mountTransform.pos[1], v],
                    }),
                },
                {
                  label: 'Scale',
                  val: mountTransform.scale,
                  min: 0.4,
                  max: 1.8,
                  step: 0.02,
                  onChange: (v: number) =>
                    handleMountTransformChange({ scale: v }),
                },
                {
                  label: 'Pitch X°',
                  val: mountTransform.rotDeg[0],
                  min: -60,
                  max: 60,
                  step: 1,
                  onChange: (v: number) =>
                    handleMountTransformChange({
                      rotDeg: [
                        v,
                        mountTransform.rotDeg[1],
                        mountTransform.rotDeg[2],
                      ],
                    }),
                },
              ] as const
            ).map((ctrl) => (
              <div key={ctrl.label} className="space-y-0.5">
                <div className="flex justify-between text-[10px] text-stone-400">
                  <span>{ctrl.label}</span>
                  <span className="font-mono text-stone-200">
                    {ctrl.val.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={ctrl.min}
                  max={ctrl.max}
                  step={ctrl.step}
                  value={ctrl.val}
                  onChange={(e) => ctrl.onChange(parseFloat(e.target.value))}
                  className="w-full h-1 rounded-lg appearance-none cursor-pointer bg-stone-800 accent-sky-400"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Diagnostics & Exports */}
      {evalResult && (
        <div className="rounded-lg border border-stone-800 bg-stone-900/60 p-2.5 space-y-2">
          <div className="flex items-center justify-between text-[10px]">
            <span className="inline-flex items-center gap-1 font-bold">
              {evalResult.ok && evalResult.watertight ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">
                    WT=ok · NM={evalResult.nonManifold}
                  </span>
                </>
              ) : (
                <>
                  <TriangleAlert className="w-3.5 h-3.5 text-rose-400" />
                  <span className="text-rose-300">Eval Error</span>
                </>
              )}
            </span>
            <span className="font-mono text-stone-400">
              {evalResult.elapsedMs}ms
            </span>
          </div>

          {evalResult.error ? (
            <div className="text-[10px] font-mono text-rose-300 whitespace-pre-wrap break-words">
              {evalResult.error}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
              <div className="rounded bg-stone-950 py-1 border border-stone-800">
                <div className="text-stone-400">Parts</div>
                <div className="text-stone-100 font-bold">
                  {evalResult.partSummaries.length}
                </div>
              </div>
              <div className="rounded bg-stone-950 py-1 border border-stone-800">
                <div className="text-stone-400">Verts</div>
                <div className="text-stone-100 font-bold">
                  {evalResult.totalVerts}
                </div>
              </div>
              <div className="rounded bg-stone-950 py-1 border border-stone-800">
                <div className="text-stone-400">Faces</div>
                <div className="text-stone-100 font-bold">
                  {evalResult.totalFaces}
                </div>
              </div>
            </div>
          )}

          {evalResult.previewPngUrl && (
            <div className="rounded border border-stone-800 overflow-hidden bg-stone-950">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={evalResult.previewPngUrl}
                alt="Sculta 4-view studio preview"
                className="w-full h-auto"
              />
            </div>
          )}

          {evalResult.ok && evalResult.glbBytes && (
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={handleDownloadGlb}
                className="inline-flex items-center justify-center gap-1 rounded border border-stone-700 bg-stone-800 hover:bg-stone-700 py-1 text-[10px] font-semibold text-stone-200"
              >
                <Download className="w-3 h-3" /> Export .glb
              </button>
              <button
                type="button"
                onClick={() => void handleCopyScript()}
                className="inline-flex items-center justify-center gap-1 rounded border border-stone-700 bg-stone-800 hover:bg-stone-700 py-1 text-[10px] font-semibold text-stone-200"
              >
                <Copy className="w-3 h-3" />
                {copiedNotice ? 'Copied!' : 'Copy .sculta'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Collapsible Sculta-Pipe Source Editor */}
      <div className="rounded-lg border border-stone-800 bg-stone-900/40 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowCodeEditor((v) => !v)}
          className="w-full flex items-center justify-between px-2.5 py-2 text-[10px] font-bold uppercase tracking-wider text-stone-300 hover:bg-stone-800/60"
        >
          <span className="inline-flex items-center gap-1.5">
            <Code2 className="w-3.5 h-3.5 text-sky-400" />
            Sculta-Pipe Script
          </span>
          <span className="text-stone-500">
            {showCodeEditor ? 'Hide' : 'Edit'}
          </span>
        </button>

        {showCodeEditor && (
          <div className="p-2.5 pt-0 space-y-2">
            <textarea
              value={scriptText}
              onChange={(e) => setScriptText(e.target.value)}
              spellCheck={false}
              rows={12}
              className="w-full rounded border border-stone-800 bg-[#0D0F13] p-2 font-mono text-[10px] leading-relaxed text-emerald-200 focus:outline-none focus:border-sky-500"
            />
            <button
              type="button"
              onClick={() =>
                void runScultaEvaluation(
                  scriptText,
                  {},
                  true,
                  mode,
                  pivot,
                  mountTransform,
                  renderPreview,
                )
              }
              disabled={evaluating}
              className="w-full rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 py-1.5 text-[10px] font-bold text-emerald-200"
            >
              Run Custom Sculta-Pipe
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
