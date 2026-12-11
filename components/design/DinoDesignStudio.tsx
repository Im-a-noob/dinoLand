'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  Bone,
  Box,
  Cpu,
  Crosshair,
  Eye,
  Film,
  Grid3X3,
  Layers,
  Palette,
  RotateCw,
  Scan,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import {
  getSkinById,
  SKIN_CATALOG,
  SPECIES_CATALOG,
  SpeciesId,
} from '@/lib/dino/types';
import {
  AnatomyTuningParams,
  loadSpeciesAnatomyTuning,
  resetSpeciesAnatomyTuning,
  saveSpeciesAnatomyTuning,
} from '@/lib/dino/model/anatomyTuning';
import {
  DEFAULT_MATERIAL_TUNING,
  MaterialTuningParams,
} from '@/lib/dino/model/materialTuning';
import {
  ALL_INSPECTOR_TARGETS,
  getInspectorTarget,
} from '@/lib/dino/inspector/registry';
import type {
  InspectorTargetCategory,
  OverlayConfig,
  SilhouetteEvaluationResult,
} from '@/lib/dino/inspector/types';
import {
  AnimBoneGroupId,
  AnimEasing,
  createBlankAnimClip,
  CubicBezierTuple,
  DinoAnimClip,
  DinoBonePose,
  evaluateClipWithMotionTiming,
  GamePreviewAnimId,
  loadSpeciesAnimClips,
  mirrorBonePose,
  resetSpeciesAnimClips,
  retimeClipKeyframes,
  saveSpeciesAnimClips,
  sortKeyframes,
  ZERO_BONE_POSE,
} from '@/lib/dino/studio/animationStudio';
import {
  DEFAULT_STUDIO_DOF,
  DEFAULT_STUDIO_LIGHTING,
  StudioAnimMode,
  StudioCameraPreset,
  StudioChannelsState,
  StudioDofState,
  StudioLightingState,
  StudioOverlaysState,
  StudioPoseState,
  StudioShadingMode,
  StudioTelemetry,
  StudioViewportController,
} from '@/lib/dino/studio/StudioViewportController';
import { StudioMaterialPanel, StudioSculptPanel } from './StudioPanels';
import StudioAnimationPanel from './StudioAnimationPanel';
import StudioTimelineBar from './StudioTimelineBar';
import { StudioReferenceBridgePanel } from './StudioReferenceBridgePanel';
import { StudioQaMcpPanel } from './StudioQaMcpPanel';
import { StudioScultaPanel } from './StudioScultaPanel';

interface DinoDesignStudioProps {
  initialSpecies?: string | null;
  initialSkin?: string | null;
  initialTarget?: string | null;
  initialVariant?: string | null;
}

type StudioTabId = 'sculpt' | 'material' | 'animation' | 'sculta' | 'bridge' | 'qa';

export default function DinoDesignStudio({
  initialSpecies,
  initialSkin,
  initialTarget,
  initialVariant,
}: DinoDesignStudioProps) {
  const startTarget = useMemo(() => {
    const req = initialTarget ?? initialSpecies ?? 'trex';
    return getInspectorTarget(req);
  }, [initialTarget, initialSpecies]);

  const startSpecies: SpeciesId = startTarget.speciesId ?? 'trex';
  const startVariant =
    initialVariant ??
    initialSkin ??
    (startTarget.isDinoSpecies
      ? SPECIES_CATALOG[startSpecies].defaultSkinId
      : startTarget.variants[0]?.id ?? 'default');

  const viewportHostRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<StudioViewportController | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<InspectorTargetCategory | 'All'>('All');
  const [targetId, setTargetId] = useState<string>(startTarget.id);
  const [variant, setVariant] = useState<string>(startVariant);
  const [activeTab, setActiveTab] = useState<StudioTabId>('sculpt');
  const [telemetry, setTelemetry] = useState<StudioTelemetry | null>(null);

  const [tuning, setTuning] = useState<AnatomyTuningParams>(() =>
    loadSpeciesAnatomyTuning(startSpecies),
  );
  const [materialTuning, setMaterialTuning] = useState<MaterialTuningParams>({
    ...DEFAULT_MATERIAL_TUNING,
  });
  const [lighting, setLighting] = useState<StudioLightingState>({
    ...DEFAULT_STUDIO_LIGHTING,
  });
  const [dof, setDof] = useState<StudioDofState>({ ...DEFAULT_STUDIO_DOF });
  const [channels, setChannels] = useState<StudioChannelsState>({
    skin: true,
    bone: true,
    membrane: true,
    eye: true,
    mouth: true,
  });
  const [shadingMode, setShadingMode] = useState<StudioShadingMode>('pbr');
  const [overlays, setOverlays] = useState<StudioOverlaysState>({
    wireframe: false,
    normals: false,
    pivots: false,
    bounds: false,
    grid: true,
    skeleton: false,
  });
  const [pose, setPose] = useState<StudioPoseState>({
    jawOpen: 0.14,
    tailSwing: 0,
    limbFlex: 0,
    turntable: false,
  });

  // Reference Bridge & Spline Gizmo State
  const [overlayConfig, setOverlayConfig] = useState<OverlayConfig>({
    enabled: false,
    imageUrl: '',
    blueprintId: startTarget.defaultBlueprintId,
    opacity: 0.48,
    view: 'side',
    scale: 1.0,
    offsetX: 0,
    offsetY: 0,
    showDiffHeatmap: false,
  });
  const [splineHandlesVisible, setSplineHandlesVisible] = useState(false);
  const [latestIoUResult, setLatestIoUResult] =
    useState<SilhouetteEvaluationResult | null>(null);
  const [showDiffHeatmap, setShowDiffHeatmap] = useState(false);

  // Animation Studio State
  const [animMode, setAnimMode] = useState<StudioAnimMode>('game_preview');
  const [clips, setClips] = useState<DinoAnimClip[]>(() =>
    loadSpeciesAnimClips(startSpecies),
  );
  const [activeClipId, setActiveClipId] = useState<string>(
    () => loadSpeciesAnimClips(startSpecies)[0]?.id ?? '',
  );
  const [animPlaying, setAnimPlaying] = useState(false);
  const [animSpeed, setAnimSpeed] = useState(1);
  const [animTime, setAnimTime] = useState(0);
  const [selectedKeyId, setSelectedKeyId] = useState<string | null>(null);
  const [activeBoneGroup, setActiveBoneGroup] =
    useState<AnimBoneGroupId>('body');
  const [currentPose, setCurrentPose] = useState<DinoBonePose>({
    ...ZERO_BONE_POSE,
  });
  const [copiedPose, setCopiedPose] = useState<DinoBonePose | null>(null);
  const [autoKey, setAutoKey] = useState(true);
  const [animSavedNotice, setAnimSavedNotice] = useState(false);
  const [gameAnimId, setGameAnimId] = useState<GamePreviewAnimId>('walk');
  const [gameMuscleSim, setGameMuscleSim] = useState(0.78);
  const [uiHidden, setUiHidden] = useState(false);

  const activeTarget = useMemo(() => getInspectorTarget(targetId), [targetId]);
  const activeSpecies: SpeciesId = activeTarget.speciesId ?? 'trex';
  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? clips[0] ?? null,
    [clips, activeClipId],
  );

  // Mount StudioViewportController
  useEffect(() => {
    const host = viewportHostRef.current;
    if (!host) return;

    const skin = getSkinById(
      startTarget.isDinoSpecies ? startVariant : SPECIES_CATALOG[startSpecies].defaultSkinId,
    );
    const ctrl = new StudioViewportController(
      host,
      startSpecies,
      skin,
      loadSpeciesAnatomyTuning(startSpecies),
      DEFAULT_MATERIAL_TUNING,
      {
        onTelemetry: (t) => setTelemetry(t),
        onPartSelect: () => {},
        onAnimTimeUpdate: (t, playing) => {
          setAnimTime(t);
          setAnimPlaying(playing);
        },
        onBridgeStateSync: (state) => {
          if (state.targetId) setTargetId(state.targetId);
          if (state.variant) setVariant(state.variant);
          if (state.tuning) setTuning(state.tuning);
          if (state.overlay) setOverlayConfig(state.overlay);
          if (state.handlesVisible !== undefined) {
            setSplineHandlesVisible(state.handlesVisible);
          }
        },
      },
      startTarget.id,
      startVariant,
    );
    controllerRef.current = ctrl;

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, [startSpecies, startTarget.id, startTarget.isDinoSpecies, startVariant]);

  // Sync Animation Config to Viewport Controller when Animation tab is active or playing
  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    const isAnimActive = activeTab === 'animation' || animPlaying;
    ctrl.setAnimationConfig({
      active: isAnimActive && activeTarget.isDinoSpecies === true,
      mode: animMode,
      playing: animPlaying,
      speed: animSpeed,
      normalizedTime: animTime,
      clip: activeClip,
      livePoseOverride: null,
      gameAnimId,
      gameMuscleSim,
    });
  }, [
    activeTab,
    animMode,
    animPlaying,
    animSpeed,
    animTime,
    activeClip,
    gameAnimId,
    gameMuscleSim,
    activeTarget.isDinoSpecies,
  ]);

  const handleSelectTarget = useCallback((nextId: string) => {
    const nextT = getInspectorTarget(nextId);
    const nextVar = nextT.isDinoSpecies
      ? SPECIES_CATALOG[nextT.speciesId ?? 'trex'].defaultSkinId
      : nextT.variants[0]?.id ?? 'default';
    setTargetId(nextT.id);
    setVariant(nextVar);
    setLatestIoUResult(null);
    if (nextT.isDinoSpecies && nextT.speciesId) {
      const nextTuning = loadSpeciesAnatomyTuning(nextT.speciesId);
      setTuning(nextTuning);
      const nextClips = loadSpeciesAnimClips(nextT.speciesId);
      setClips(nextClips);
      setActiveClipId(nextClips[0]?.id ?? '');
    }
    controllerRef.current?.setTargetAndVariant(nextT.id, nextVar);
    controllerRef.current?.setOverlayConfig({
      blueprintId: nextT.defaultBlueprintId,
    });
  }, []);

  const handleSelectVariant = useCallback(
    (nextVar: string) => {
      setVariant(nextVar);
      controllerRef.current?.setTargetAndVariant(targetId, nextVar);
    },
    [targetId],
  );

  const handleChangeTuning = useCallback(
    (patch: Partial<AnatomyTuningParams>) => {
      setTuning((prev) => {
        const next = { ...prev, ...patch };
        saveSpeciesAnatomyTuning(activeSpecies, next);
        controllerRef.current?.setTuning(next);
        return next;
      });
    },
    [activeSpecies],
  );

  const handleResetTuning = useCallback(() => {
    const def = resetSpeciesAnatomyTuning(activeSpecies);
    setTuning(def);
    controllerRef.current?.setTuning(def);
  }, [activeSpecies]);

  const handleChangeMaterialTuning = useCallback(
    (patch: Partial<MaterialTuningParams>) => {
      setMaterialTuning((prev) => {
        const next = { ...prev, ...patch };
        controllerRef.current?.setMaterialTuning(next);
        return next;
      });
    },
    [],
  );

  const handleChangeOverlays = useCallback(
    (patch: Partial<StudioOverlaysState>) => {
      setOverlays((prev) => {
        const next = { ...prev, ...patch };
        controllerRef.current?.setOverlays(next);
        return next;
      });
    },
    [],
  );

  const handleChangeShading = useCallback((mode: StudioShadingMode) => {
    setShadingMode(mode);
    controllerRef.current?.setShadingMode(mode);
  }, []);

  const handleChangePose = useCallback((patch: Partial<StudioPoseState>) => {
    setPose((prev) => {
      const next = { ...prev, ...patch };
      controllerRef.current?.setPose(next);
      return next;
    });
  }, []);

  const handleChangeOverlayConfig = useCallback(
    (patch: Partial<OverlayConfig>) => {
      const updated = controllerRef.current?.setOverlayConfig(patch);
      if (updated) setOverlayConfig(updated);
      else setOverlayConfig((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const handleToggleSplineHandles = useCallback((vis?: boolean) => {
    const next = controllerRef.current?.toggleSplineHandles(vis);
    if (next !== undefined) setSplineHandlesVisible(next);
  }, []);

  const handleEvaluateSilhouette = useCallback(async () => {
    const res = await controllerRef.current?.evaluateSilhouetteMatch();
    if (res) setLatestIoUResult(res);
    return res ?? null;
  }, []);

  const filteredTargets = useMemo(() => {
    if (categoryFilter === 'All') return ALL_INSPECTOR_TARGETS;
    return ALL_INSPECTOR_TARGETS.filter((t) => t.category === categoryFilter);
  }, [categoryFilter]);

  const isOnKeyframe = useMemo(() => {
    if (!activeClip) return false;
    return activeClip.keyframes.some((k) => Math.abs(k.time - animTime) < 0.015);
  }, [activeClip, animTime]);

  const handleUpdateClip = useCallback(
    (updater: (clip: DinoAnimClip) => DinoAnimClip) => {
      setClips((prev) =>
        prev.map((c) => (c.id === activeClipId ? updater(c) : c)),
      );
    },
    [activeClipId],
  );

  const handleChangeBoneChannel = useCallback(
    (key: keyof DinoBonePose, value: number) => {
      setCurrentPose((prev) => {
        const next = { ...prev, [key]: value };
        if (autoKey && activeClip) {
          handleUpdateClip((clip) => {
            const existing = clip.keyframes.find(
              (k) => Math.abs(k.time - animTime) < 0.015,
            );
            if (existing) {
              return {
                ...clip,
                keyframes: clip.keyframes.map((k) =>
                  k.id === existing.id ? { ...k, pose: next } : k,
                ),
              };
            }
            const newId = `kf_${Date.now()}`;
            return {
              ...clip,
              keyframes: sortKeyframes([
                ...clip.keyframes,
                {
                  id: newId,
                  time: Number(animTime.toFixed(3)),
                  easing: 'smooth',
                  pose: next,
                },
              ]),
            };
          });
        }
        controllerRef.current?.setAnimationConfig({
          active: true,
          mode: 'keyframe',
          playing: false,
          speed: animSpeed,
          normalizedTime: animTime,
          clip: activeClip,
          livePoseOverride: next,
          gameAnimId,
          gameMuscleSim,
        });
        return next;
      });
    },
    [activeClip, animSpeed, animTime, autoKey, gameAnimId, gameMuscleSim, handleUpdateClip],
  );

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[#14161A] text-stone-100 select-none">
      {/* LEFT INSPECTOR DRAWER */}
      {!uiHidden && (
        <aside className="w-[340px] shrink-0 flex flex-col border-r border-[#2C3038] bg-[#14161A]">
          {/* Header & Return to Game */}
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[#2C3038]">
            <div className="flex items-center gap-2 min-w-0">
              <Link
                href="/"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-[11px] text-stone-200 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Game
              </Link>
              <span className="text-xs font-bold tracking-wide text-stone-100 truncate">
                Dino Mesh Inspector
              </span>
            </div>
            <span className="font-mono text-[10px] text-emerald-400 whitespace-nowrap">
              Soft-Body + UV
            </span>
          </div>

          {/* Universal Target & Variant Selector */}
          <div className="p-3 border-b border-[#2C3038] space-y-2 bg-[#16181C]">
            <div className="grid grid-cols-5 gap-1">
              {(['All', 'Fauna', 'Flora', 'Lithic', 'Architecture'] as const).map(
                (cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`py-1 rounded text-[10px] font-semibold truncate transition-colors ${
                      categoryFilter === cat
                        ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                        : 'bg-stone-950 text-stone-400 border border-stone-800 hover:text-stone-200'
                    }`}
                  >
                    {cat === 'Architecture' ? 'Props' : cat}
                  </button>
                ),
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[9px] uppercase tracking-wider text-stone-500 mb-0.5">
                  Target Asset ({filteredTargets.length})
                </label>
                <select
                  value={targetId}
                  onChange={(e) => handleSelectTarget(e.target.value)}
                  className="w-full rounded bg-stone-950 border border-stone-800 px-2 py-1.5 text-xs text-stone-200"
                >
                  {filteredTargets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[9px] uppercase tracking-wider text-stone-500 mb-0.5">
                  Variant / Skin
                </label>
                <select
                  value={variant}
                  onChange={(e) => handleSelectVariant(e.target.value)}
                  className="w-full rounded bg-stone-950 border border-stone-800 px-2 py-1.5 text-xs text-stone-200"
                >
                  {(activeTarget.isDinoSpecies
                    ? SKIN_CATALOG.map((s) => ({ id: s.id, name: s.name }))
                    : activeTarget.variants
                  ).map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Inspector Tabs */}
          <div className="grid grid-cols-6 border-b border-[#2C3038] bg-[#16181C]">
            {(
              [
                { id: 'sculpt', label: 'Sculpt', icon: Sliders },
                { id: 'material', label: 'PBR', icon: Palette },
                { id: 'animation', label: 'Anim', icon: Film },
                { id: 'sculta', label: 'CAD', icon: Cpu },
                { id: 'bridge', label: 'Bridge', icon: Crosshair },
                { id: 'qa', label: 'QA/MCP', icon: ShieldCheck },
              ] as const
            ).map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold border-b-2 transition-colors ${
                    active
                      ? 'border-sky-400 text-sky-300 bg-[#1B1E23]'
                      : 'border-transparent text-stone-400 hover:text-stone-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Active Tab Content */}
          {activeTab === 'sculpt' && (
            <StudioSculptPanel
              isDinoSpecies={Boolean(activeTarget.isDinoSpecies)}
              tuning={tuning}
              onChangeTuning={handleChangeTuning}
              onResetTuning={handleResetTuning}
              pose={pose}
              onChangePose={handleChangePose}
              parts={telemetry?.parts ?? []}
              selectedInstanceId={telemetry?.selectedInstanceId ?? null}
              onSelectPart={(id) => controllerRef.current?.selectPart(id, false)}
            />
          )}

          {activeTab === 'material' && (
            <StudioMaterialPanel
              materialTuning={materialTuning}
              onChangeMaterialTuning={handleChangeMaterialTuning}
              onResetMaterialTuning={() => {
                setMaterialTuning({ ...DEFAULT_MATERIAL_TUNING });
                controllerRef.current?.setMaterialTuning({
                  ...DEFAULT_MATERIAL_TUNING,
                });
              }}
              channels={channels}
              onChangeChannels={(patch) => {
                const next = { ...channels, ...patch };
                setChannels(next);
                controllerRef.current?.setChannels(next);
              }}
              lighting={lighting}
              onChangeLighting={(patch) => {
                const next = { ...lighting, ...patch };
                setLighting(next);
                controllerRef.current?.setLightingState(next);
              }}
              dof={dof}
              onChangeDof={(patch) => {
                const next = { ...dof, ...patch };
                setDof(next);
                controllerRef.current?.setDofState(next);
              }}
            />
          )}

          {activeTab === 'animation' && (
            <StudioAnimationPanel
              species={activeSpecies}
              mode={animMode}
              onModeChange={setAnimMode}
              clips={clips}
              activeClipId={activeClipId}
              onSelectClip={(id) => {
                setActiveClipId(id);
                setAnimTime(0);
              }}
              onCreateClip={() => {
                const c = createBlankAnimClip('Custom Motion', activeSpecies);
                setClips((p) => [...p, c]);
                setActiveClipId(c.id);
              }}
              onDuplicateClip={() => {
                if (!activeClip) return;
                const copy: DinoAnimClip = {
                  ...activeClip,
                  id: `copy_${Date.now()}`,
                  name: `${activeClip.name} Copy`,
                  builtIn: false,
                };
                setClips((p) => [...p, copy]);
                setActiveClipId(copy.id);
              }}
              onDeleteClip={(id) => {
                setClips((p) => p.filter((c) => c.id !== id));
              }}
              onImportClip={(c) => {
                setClips((p) => [...p, c]);
                setActiveClipId(c.id);
              }}
              onUpdateClipMeta={(patch) => {
                handleUpdateClip((c) => ({ ...c, ...patch }));
              }}
              onRetimeClip={(strategy) => {
                handleUpdateClip((c) => retimeClipKeyframes(c, strategy));
              }}
              activeBoneGroup={activeBoneGroup}
              onBoneGroupChange={setActiveBoneGroup}
              currentPose={currentPose}
              onChangeBoneChannel={handleChangeBoneChannel}
              onResetBoneGroup={() => setCurrentPose({ ...ZERO_BONE_POSE })}
              onZeroAllPose={() => setCurrentPose({ ...ZERO_BONE_POSE })}
              onMirrorPose={() => setCurrentPose((p) => mirrorBonePose(p))}
              onCopyPose={() => setCopiedPose({ ...currentPose })}
              onPastePose={() => {
                if (copiedPose) setCurrentPose({ ...copiedPose });
              }}
              hasCopiedPose={Boolean(copiedPose)}
              autoKey={autoKey}
              onToggleAutoKey={() => setAutoKey((v) => !v)}
              onCaptureKeyframe={() => {
                if (!activeClip) return;
                const out = { ...ZERO_BONE_POSE };
                evaluateClipWithMotionTiming(activeClip, animTime, out);
                setCurrentPose(out);
              }}
              isOnKeyframe={isOnKeyframe}
              onSaveClips={() => {
                saveSpeciesAnimClips(activeSpecies, clips);
                setAnimSavedNotice(true);
                setTimeout(() => setAnimSavedNotice(false), 1800);
              }}
              onResetClips={() => {
                const reset = resetSpeciesAnimClips(activeSpecies);
                setClips(reset);
                setActiveClipId(reset[0]?.id ?? '');
              }}
              animSavedNotice={animSavedNotice}
              gameAnimId={gameAnimId}
              onSelectGameAnim={(id) => {
                setGameAnimId(id);
                setAnimPlaying(true);
              }}
              gameMuscleSim={gameMuscleSim}
              onGameMuscleSimChange={setGameMuscleSim}
              onBakeGameAnim={(id) => {
                const baked = controllerRef.current?.bakeGameAnimation(id);
                if (baked) {
                  setClips((p) => [...p, baked]);
                  setActiveClipId(baked.id);
                  setAnimMode('keyframe');
                }
              }}
            />
          )}

          {activeTab === 'sculta' && (
            <StudioScultaPanel
              species={activeSpecies}
              isDinoSpecies={Boolean(activeTarget.isDinoSpecies)}
              onApplyScultaDinoOverride={(parts) => {
                controllerRef.current?.setScultaDinoOverride(parts);
              }}
              onApplyScultaAccessory={(group, pivot, transform) => {
                controllerRef.current?.setScultaAccessory(
                  group,
                  pivot,
                  transform,
                );
              }}
              onClearScultaAccessory={() => {
                controllerRef.current?.clearScultaAccessory();
              }}
            />
          )}

          {activeTab === 'bridge' && (
            <StudioReferenceBridgePanel
              targetId={targetId}
              variant={variant}
              overlayConfig={overlayConfig}
              onChangeOverlayConfig={handleChangeOverlayConfig}
              splineHandlesVisible={splineHandlesVisible}
              onToggleSplineHandles={handleToggleSplineHandles}
              controlPoints={telemetry?.controlPoints ?? []}
              onChangeControlPoint={(id, val) => {
                controllerRef.current?.updateSplineControlPoint(id, val);
              }}
              onEvaluateSilhouette={handleEvaluateSilhouette}
              onExportSplineCode={() =>
                controllerRef.current?.exportSplineCode() ?? ''
              }
              showDiffHeatmapOnViewport={showDiffHeatmap}
              onToggleDiffHeatmapOnViewport={setShowDiffHeatmap}
              latestIoUResult={latestIoUResult}
            />
          )}

          {activeTab === 'qa' && (
            <StudioQaMcpPanel
              auditReport={telemetry?.auditReport ?? null}
              onAutoFixGroundAndNormals={() =>
                controllerRef.current?.autoFixGroundAndNormals()
              }
              onCaptureFourAngleQa={async () =>
                (await controllerRef.current?.captureFourAngleQaStrip()) ?? []
              }
              onCaptureEightFrameAnim={async () =>
                (await controllerRef.current?.captureEightFrameAnimStrip()) ?? []
              }
              onExecuteMcpCode={async (code) =>
                controllerRef.current?.executeMcpCode(code)
              }
              onGetMcpSceneInfo={() =>
                controllerRef.current?.getMcpSceneInfo() ?? {}
              }
            />
          )}
        </aside>
      )}

      {/* RIGHT FULL-BLEED 3D VIEWPORT */}
      <main className="relative flex-1 min-w-0 bg-[#1B1E23]">
        <div ref={viewportHostRef} className="absolute inset-0" />

        {/* Reference Blueprint Overlay */}
        {overlayConfig.enabled && overlayConfig.imageUrl && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={overlayConfig.imageUrl}
              alt="Reference Blueprint"
              style={{
                opacity: overlayConfig.opacity,
                transform: `translate(${overlayConfig.offsetX}px, ${overlayConfig.offsetY}px) scale(${overlayConfig.scale})`,
              }}
              className="max-h-[78%] max-w-[78%] object-contain"
            />
          </div>
        )}

        {/* Diff Heatmap Overlay */}
        {showDiffHeatmap && latestIoUResult?.diffDataUrl && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={latestIoUResult.diffDataUrl}
              alt="IoU Diff Heatmap"
              className="w-full h-full object-fill opacity-75"
            />
          </div>
        )}

        {/* Top Viewport Diagnostic Bar */}
        <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-md border border-[#2C3038] bg-[#14161A]/90 px-2 py-1">
            {/* Shading Mode Switcher */}
            {(
              [
                { id: 'pbr', label: 'PBR' },
                { id: 'uv_checker', label: 'UV Grid' },
                { id: 'soft_regions', label: 'Soft-Body' },
                { id: 'clay', label: 'Clay' },
                { id: 'normals', label: 'Normals' },
                { id: 'silhouette', label: 'Silh' },
              ] as Array<{ id: StudioShadingMode; label: string }>
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => handleChangeShading(m.id)}
                className={`px-2 py-1 rounded text-[10px] font-semibold whitespace-nowrap transition-colors ${
                  shadingMode === m.id
                    ? 'bg-sky-500 text-stone-950 font-bold'
                    : 'text-stone-300 hover:bg-stone-800'
                }`}
              >
                {m.label}
              </button>
            ))}

            <span className="mx-1 h-4 w-px bg-[#2C3038]" />

            {/* Diagnostic Overlays */}
            <button
              type="button"
              onClick={() =>
                handleChangeOverlays({ wireframe: !overlays.wireframe })
              }
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold ${
                overlays.wireframe
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'text-stone-300 hover:bg-stone-800'
              }`}
            >
              <Layers className="w-3 h-3" /> Wire
            </button>
            <button
              type="button"
              onClick={() =>
                handleChangeOverlays({ normals: !overlays.normals })
              }
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold ${
                overlays.normals
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-stone-300 hover:bg-stone-800'
              }`}
            >
              <Scan className="w-3 h-3" /> Nrm
            </button>
            <button
              type="button"
              onClick={() =>
                handleChangeOverlays({ skeleton: !overlays.skeleton })
              }
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold ${
                overlays.skeleton
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'text-stone-300 hover:bg-stone-800'
              }`}
            >
              <Bone className="w-3 h-3" /> Bones
            </button>
            <button
              type="button"
              onClick={() => handleChangeOverlays({ bounds: !overlays.bounds })}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold ${
                overlays.bounds
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'text-stone-300 hover:bg-stone-800'
              }`}
            >
              <Box className="w-3 h-3" /> Box
            </button>
            <button
              type="button"
              onClick={() => handleChangeOverlays({ grid: !overlays.grid })}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold ${
                overlays.grid
                  ? 'bg-stone-700 text-stone-100'
                  : 'text-stone-400 hover:bg-stone-800'
              }`}
            >
              <Grid3X3 className="w-3 h-3" /> Grid
            </button>
            <button
              type="button"
              onClick={() =>
                handleChangePose({ turntable: !pose.turntable })
              }
              className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold ${
                pose.turntable
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'text-stone-300 hover:bg-stone-800'
              }`}
            >
              <RotateCw className="w-3 h-3" /> Spin
            </button>

            <span className="mx-1 h-4 w-px bg-[#2C3038]" />

            {/* Camera Presets */}
            {(
              [
                { id: 'three_quarter', label: '3/4' },
                { id: 'side', label: 'Side' },
                { id: 'front', label: 'Front' },
                { id: 'top', label: 'Top' },
                { id: 'frame', label: 'Frame' },
              ] as Array<{ id: StudioCameraPreset; label: string }>
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() =>
                  controllerRef.current?.applyCameraPreset(cam.id, false)
                }
                className="px-1.5 py-1 rounded text-[10px] font-mono text-stone-300 hover:bg-stone-800"
              >
                {cam.label}
              </button>
            ))}
          </div>

          {/* Pure Typographic Zero-Pill Telemetry */}
          {telemetry && (
            <div className="font-mono tabular-nums text-[11px] text-stone-300 bg-[#14161A]/80 px-2.5 py-1 rounded border border-[#2C3038] whitespace-nowrap">
              {telemetry.totalTriangles.toLocaleString()} tris ·{' '}
              {telemetry.totalVertices.toLocaleString()} verts ·{' '}
              {telemetry.extentX}×{telemetry.extentY}×{telemetry.extentZ}m ·{' '}
              {telemetry.auditReport
                ? `${telemetry.auditReport.passedCount}/7 laws`
                : ''}
            </div>
          )}
        </div>

        {/* Soft-Body Legend when Soft-Body shading is active */}
        {shadingMode === 'soft_regions' && (
          <div className="absolute top-14 right-3 rounded border border-[#2C3038] bg-[#14161A]/90 px-3 py-2 text-[10px] font-mono space-y-1 pointer-events-none">
            <div className="text-stone-300 font-bold uppercase">
              Regional Soft-Body Map
            </div>
            <div className="text-emerald-400">■ Belly &amp; Flank Spring</div>
            <div className="text-sky-400">■ Throat &amp; Ribcage Breath</div>
            <div className="text-amber-400">■ Thigh &amp; Shoulder Muscle</div>
            <div className="text-rose-400">■ Secondary Inertial Lag</div>
            <div className="text-stone-400">■ Rigid Skull / Spine / Horns</div>
          </div>
        )}

        {/* Restore UI button when hidden */}
        {uiHidden && (
          <button
            type="button"
            onClick={() => setUiHidden(false)}
            className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#14161A]/90 border border-[#2C3038] text-xs text-stone-200 hover:bg-stone-800"
          >
            <Eye className="w-3.5 h-3.5" /> Show Studio UI
          </button>
        )}

        {/* Bottom Animation Timeline Bar */}
        {!uiHidden && activeTarget.isDinoSpecies && (
          <div className="absolute bottom-3 left-3 right-3">
            <StudioTimelineBar
              mode={animMode}
              clip={activeClip}
              gameAnimId={gameAnimId}
              playing={animPlaying}
              onTogglePlay={() => setAnimPlaying((v) => !v)}
              speed={animSpeed}
              onSpeedChange={setAnimSpeed}
              normalizedTime={animTime}
              onScrubTime={(t) => {
                setAnimPlaying(false);
                setAnimTime(t);
              }}
              loop={activeClip?.loop ?? true}
              onToggleLoop={() =>
                handleUpdateClip((c) => ({ ...c, loop: !c.loop }))
              }
              selectedKeyframeId={selectedKeyId}
              onSelectKeyframe={setSelectedKeyId}
              onInsertOrUpdateKeyframe={() => {
                if (!activeClip) return;
                const newId = `kf_${Date.now()}`;
                handleUpdateClip((c) => ({
                  ...c,
                  keyframes: sortKeyframes([
                    ...c.keyframes,
                    {
                      id: newId,
                      time: Number(animTime.toFixed(3)),
                      easing: 'smooth',
                      pose: currentPose,
                    },
                  ]),
                }));
                setSelectedKeyId(newId);
              }}
              onDeleteKeyframe={(id) =>
                handleUpdateClip((c) => ({
                  ...c,
                  keyframes: c.keyframes.filter((k) => k.id !== id),
                }))
              }
              onMoveKeyframeTime={(id, nextTime) =>
                handleUpdateClip((c) => ({
                  ...c,
                  keyframes: sortKeyframes(
                    c.keyframes.map((k) =>
                      k.id === id ? { ...k, time: nextTime } : k,
                    ),
                  ),
                }))
              }
              onChangeKeyframeEasing={(
                id,
                easing: AnimEasing,
                bezier?: CubicBezierTuple,
              ) =>
                handleUpdateClip((c) => ({
                  ...c,
                  keyframes: c.keyframes.map((k) =>
                    k.id === id ? { ...k, easing, bezier } : k,
                  ),
                }))
              }
              onChangeKeyframeHold={(id, hold) =>
                handleUpdateClip((c) => ({
                  ...c,
                  keyframes: c.keyframes.map((k) =>
                    k.id === id ? { ...k, hold } : k,
                  ),
                }))
              }
              onChangeKeyframeLabel={(id, label) =>
                handleUpdateClip((c) => ({
                  ...c,
                  keyframes: c.keyframes.map((k) =>
                    k.id === id ? { ...k, label } : k,
                  ),
                }))
              }
              onStepKeyframe={(dir) => {
                if (!activeClip) return;
                const sorted = sortKeyframes(activeClip.keyframes);
                const idx = sorted.findIndex((k) => k.id === selectedKeyId);
                const nextIdx = Math.max(
                  0,
                  Math.min(sorted.length - 1, (idx < 0 ? 0 : idx) + dir),
                );
                const target = sorted[nextIdx];
                if (target) {
                  setSelectedKeyId(target.id);
                  setAnimTime(target.time);
                }
              }}
              pivotsVisible={overlays.pivots}
              onTogglePivots={() =>
                handleChangeOverlays({ pivots: !overlays.pivots })
              }
              onHideUi={() => setUiHidden(true)}
            />
          </div>
        )}
      </main>
    </div>
  );
}
