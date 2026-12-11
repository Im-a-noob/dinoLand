'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Axis3D,
  Box,
  Crosshair,
  Eye,
  EyeOff,
  FileImage,
  Grid3X3,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Scan,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  getSkinById,
  SPECIES_CATALOG,
  SPECIES_LIST,
  SpeciesId,
} from '@/lib/dino/types';
import {
  AnatomyTuningParams,
  DEFAULT_ANATOMY_TUNING,
  loadSpeciesAnatomyTuning,
  resetSpeciesAnatomyTuning,
  saveSpeciesAnatomyTuning,
} from '@/lib/dino/model/anatomyTuning';
import {
  getSpeciesDefaultMaterialTuning,
  loadSpeciesMaterialTuning,
  MaterialTuningParams,
  resetSpeciesMaterialTuning,
  saveSpeciesMaterialTuning,
} from '@/lib/dino/model/materialTuning';
import {
  DEFAULT_STUDIO_DOF,
  DEFAULT_STUDIO_LIGHTING,
  MaterialChannelKey,
  StudioAnimMode,
  StudioCameraPreset,
  StudioChannelsState,
  StudioDofState,
  StudioIsolationMode,
  StudioLightingState,
  StudioOverlaysState,
  StudioPoseState,
  StudioShadingMode,
  StudioTelemetry,
  StudioViewportController,
} from '@/lib/dino/studio/StudioViewportController';
import {
  AnimBoneGroupId,
  AnimEasing,
  createBlankAnimClip,
  CubicBezierTuple,
  DinoAnimClip,
  DinoBonePose,
  DinoKeyframe,
  evaluateClipWithMotionTiming,
  GamePreviewAnimId,
  getBoneChannelSpecs,
  getBuiltInClipsForSpecies,
  loadSpeciesAnimClips,
  mirrorBonePose,
  partInstanceIdToBoneGroup,
  resetSpeciesAnimClips,
  retimeClipKeyframes,
  saveSpeciesAnimClips,
  sortKeyframes,
  ZERO_BONE_POSE,
} from '@/lib/dino/studio/animationStudio';
import type {
  OverlayConfig,
  SilhouetteEvaluationResult,
} from '@/lib/dino/inspector/types';
import { getInspectorTargetById } from '@/lib/dino/inspector/registry';
import StudioInspector, { StudioInspectorTab } from './StudioPanels';
import StudioAnimationPanel from './StudioAnimationPanel';
import StudioTimelineBar from './StudioTimelineBar';
import { StudioReferenceBridgePanel } from './StudioReferenceBridgePanel';
import { StudioQaMcpPanel } from './StudioQaMcpPanel';

interface DinoDesignStudioProps {
  initialSpecies?: string | null;
  initialSkin?: string | null;
  initialTarget?: string | null;
  initialVariant?: string | null;
}

function resolveInitialSpecies(raw?: string | null): SpeciesId {
  if (raw && SPECIES_LIST.some((s) => s.id === raw)) {
    return raw as SpeciesId;
  }
  return 'trex';
}

export default function DinoDesignStudio({
  initialSpecies,
  initialSkin,
  initialTarget,
  initialVariant,
}: DinoDesignStudioProps) {
  const startSpecies = useMemo(
    () => resolveInitialSpecies(initialSpecies || initialTarget),
    [initialSpecies, initialTarget],
  );
  const startTargetDef = useMemo(
    () => getInspectorTargetById(initialTarget || initialSpecies || startSpecies),
    [initialTarget, initialSpecies, startSpecies],
  );
  const [species, setSpecies] = useState<SpeciesId>(startSpecies);
  const [activeTargetId, setActiveTargetId] = useState<string>(startTargetDef.id);
  const [activeVariant, setActiveVariant] = useState<string>(
    () =>
      (initialVariant &&
        startTargetDef.variants.some((v) => v.id === initialVariant) &&
        initialVariant) ||
      startTargetDef.variants[0]?.id ||
      'default',
  );
  const [skinId, setSkinId] = useState<string>(
    () => initialSkin || SPECIES_CATALOG[startSpecies].defaultSkinId,
  );
  const [tuning, setTuning] = useState<AnatomyTuningParams>(() => ({
    ...DEFAULT_ANATOMY_TUNING,
  }));
  const [materialTuning, setMaterialTuning] = useState<MaterialTuningParams>(
    () => getSpeciesDefaultMaterialTuning(startSpecies),
  );
  const [lighting, setLighting] = useState<StudioLightingState>(() => ({
    ...DEFAULT_STUDIO_LIGHTING,
  }));
  const [dof, setDof] = useState<StudioDofState>(() => ({
    ...DEFAULT_STUDIO_DOF,
  }));

  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [zenHidden, setZenHidden] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioInspectorTab>('parts');
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(
    null,
  );
  const [isolationMode, setIsolationMode] =
    useState<StudioIsolationMode>('assembly');
  const [shadingMode, setShadingMode] = useState<StudioShadingMode>('pbr');
  const [explodeAmount, setExplodeAmount] = useState(0);
  const [channels, setChannels] = useState<StudioChannelsState>({
    skin: true,
    bone: true,
    membrane: true,
    eye: true,
    mouth: true,
  });
  const [overlays, setOverlays] = useState<StudioOverlaysState>({
    wireframe: false,
    normals: false,
    pivots: false,
    bounds: false,
    grid: true,
  });
  const [pose, setPose] = useState<StudioPoseState>({
    jawOpen: 0.14,
    tailSwing: 0,
    limbFlex: 0,
    turntable: false,
  });
  const [telemetry, setTelemetry] = useState<StudioTelemetry | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [materialSavedNotice, setMaterialSavedNotice] = useState(false);

  // Realtime 3D Reference Bridge & Spline Gizmo State
  const [overlayConfig, setOverlayConfig] = useState<OverlayConfig>({
    enabled: false,
    imageUrl: '',
    blueprintId: 'trex_side',
    opacity: 0.42,
    scale: 1.0,
    offsetX: 0,
    offsetY: 0,
    showDiffHeatmap: false,
    view: 'side',
  });
  const [splineHandlesVisible, setSplineHandlesVisible] = useState(false);
  const [latestIoUResult, setLatestIoUResult] =
    useState<SilhouetteEvaluationResult | null>(null);
  const [showDiffHeatmapOnViewport, setShowDiffHeatmapOnViewport] =
    useState(false);

  // ============================================================================
  // ANIMATION STUDIO STATE
  // ============================================================================
  const [animMode, setAnimMode] = useState<StudioAnimMode>('keyframe');
  const [animClips, setAnimClips] = useState<DinoAnimClip[]>(() =>
    getBuiltInClipsForSpecies(startSpecies),
  );
  const [activeClipId, setActiveClipId] = useState<string>(
    () => getBuiltInClipsForSpecies(startSpecies)[0]?.id ?? '',
  );
  const [animPlaying, setAnimPlaying] = useState<boolean>(true);
  const [animSpeed, setAnimSpeed] = useState<number>(1);
  const [animTime, setAnimTime] = useState<number>(0);
  const [selectedKeyframeId, setSelectedKeyframeId] = useState<string | null>(
    () => getBuiltInClipsForSpecies(startSpecies)[0]?.keyframes[0]?.id ?? null,
  );
  const [activeBoneGroup, setActiveBoneGroup] = useState<AnimBoneGroupId>('body');
  const [autoKey, setAutoKey] = useState<boolean>(true);
  const [livePoseDraft, setLivePoseDraft] = useState<DinoBonePose | null>(null);
  const [copiedPose, setCopiedPose] = useState<DinoBonePose | null>(null);
  const [animSavedNotice, setAnimSavedNotice] = useState<boolean>(false);
  const [gameAnimId, setGameAnimId] = useState<GamePreviewAnimId>('sprint');
  const [gameMuscleSim, setGameMuscleSim] = useState<number>(0.72);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<StudioViewportController | null>(null);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const matSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const animSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeTabRef = useRef<StudioInspectorTab>(activeTab);
  const animTimeRef = useRef<number>(animTime);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    animTimeRef.current = animTime;
  }, [animTime]);

  const activeClip = useMemo(
    () => animClips.find((c) => c.id === activeClipId) ?? animClips[0] ?? null,
    [animClips, activeClipId],
  );

  const nearbyKeyframe = useMemo<DinoKeyframe | null>(() => {
    if (!activeClip) return null;
    for (const k of activeClip.keyframes) {
      if (Math.abs(k.time - animTime) <= 0.015) return k;
    }
    return null;
  }, [activeClip, animTime]);

  // Current pose evaluated at playhead (exact keyframe pose when paused on a key, live overlap-timed pose otherwise)
  const currentPose = useMemo<DinoBonePose>(() => {
    if (livePoseDraft) return livePoseDraft;
    if (!animPlaying && nearbyKeyframe) return nearbyKeyframe.pose;
    if (!activeClip) return ZERO_BONE_POSE;
    return evaluateClipWithMotionTiming(activeClip, animTime);
  }, [livePoseDraft, animPlaying, nearbyKeyframe, activeClip, animTime]);

  // Initialize Three.js Studio Viewport once on mount
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    const loadedTuning = loadSpeciesAnatomyTuning(startSpecies);
    const loadedMaterial = loadSpeciesMaterialTuning(startSpecies);
    const loadedClips = loadSpeciesAnimClips(startSpecies);
    setTuning(loadedTuning);
    setMaterialTuning(loadedMaterial);
    setAnimClips(loadedClips);
    setActiveClipId(loadedClips[0]?.id ?? '');
    setSelectedKeyframeId(loadedClips[0]?.keyframes[0]?.id ?? null);

    const startSkin = getSkinById(
      initialSkin || SPECIES_CATALOG[startSpecies].defaultSkinId,
    );

    const ctrl = new StudioViewportController(
      container,
      startSpecies,
      startSkin,
      loadedTuning,
      loadedMaterial,
      {
        onTelemetry: (next) => {
          setTelemetry(next);
          setActiveTargetId(next.targetId);
          setActiveVariant(next.variant);
        },
        onPartSelect: (id) => {
          setSelectedInstanceId(id);
          if (activeTabRef.current === 'animation') {
            const group = partInstanceIdToBoneGroup(id);
            if (group) setActiveBoneGroup(group);
          }
        },
        onAnimTimeUpdate: (t, stillPlaying) => {
          setAnimTime(t);
          if (!stillPlaying) setAnimPlaying(false);
        },
      },
    );
    controllerRef.current = ctrl;

    // If URL specified a non-dino target or specific variant, activate it immediately
    if (startTargetDef.id !== startSpecies || initialVariant) {
      ctrl.setTargetAndVariant(startTargetDef.id, initialVariant || undefined);
    }

    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (matSaveTimerRef.current) clearTimeout(matSaveTimerRef.current);
      if (animSaveTimerRef.current) clearTimeout(animSaveTimerRef.current);
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, [startSpecies, initialSkin, startTargetDef, initialVariant]);

  // Sync Animation Studio playback config directly to Three.js controller
  useEffect(() => {
    const isAnimActive = activeTab === 'animation';
    controllerRef.current?.setAnimationConfig({
      active: isAnimActive,
      mode: animMode,
      playing: isAnimActive && animPlaying,
      speed: animSpeed,
      normalizedTime: animTimeRef.current,
      clip: activeClip,
      livePoseOverride: livePoseDraft,
      gameAnimId,
      gameMuscleSim,
    });
  }, [
    activeTab,
    animMode,
    animPlaying,
    animSpeed,
    activeClip,
    livePoseDraft,
    gameAnimId,
    gameMuscleSim,
  ]);

  // Mutate active clip helper
  const updateActiveClip = useCallback(
    (updater: (clip: DinoAnimClip) => DinoAnimClip) => {
      setAnimClips((prev) =>
        prev.map((c) => (c.id === activeClipId ? updater(c) : c)),
      );
    },
    [activeClipId],
  );

  // Keyframe insertion / update at current playhead
  const handleInsertOrUpdateKeyframe = useCallback(
    (poseOverride?: DinoBonePose) => {
      if (!activeClip) return;
      const poseToStore = poseOverride ?? currentPose;
      const clampedT = Math.max(0, Math.min(1, Math.round(animTime * 200) / 200));

      const existing = activeClip.keyframes.find(
        (k) => Math.abs(k.time - clampedT) <= 0.015,
      );

      if (existing) {
        updateActiveClip((clip) => ({
          ...clip,
          keyframes: clip.keyframes.map((k) =>
            k.id === existing.id ? { ...k, pose: { ...poseToStore } } : k,
          ),
        }));
        setSelectedKeyframeId(existing.id);
      } else {
        const newId = `kf_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
        const newKf: DinoKeyframe = {
          id: newId,
          time: clampedT,
          label: `Key ${(clampedT * activeClip.duration).toFixed(2)}s`,
          easing: 'smooth',
          pose: { ...poseToStore },
        };
        updateActiveClip((clip) => ({
          ...clip,
          keyframes: sortKeyframes([...clip.keyframes, newKf]),
        }));
        setSelectedKeyframeId(newId);
      }
      setLivePoseDraft(null);
    },
    [activeClip, animTime, currentPose, updateActiveClip],
  );

  const handleStepKeyframe = useCallback(
    (dir: -1 | 1) => {
      if (!activeClip || activeClip.keyframes.length === 0) return;
      const sorted = sortKeyframes(activeClip.keyframes);
      setAnimPlaying(false);
      setLivePoseDraft(null);
      if (dir > 0) {
        const next =
          sorted.find((k) => k.time > animTime + 0.008) ?? sorted[0];
        setAnimTime(next.time);
        setSelectedKeyframeId(next.id);
        controllerRef.current?.setAnimationConfig(
          {
            active: true,
            mode: animMode,
            playing: false,
            speed: animSpeed,
            normalizedTime: next.time,
            clip: activeClip,
            livePoseOverride: null,
            gameAnimId,
            gameMuscleSim,
          },
          next.time,
        );
      } else {
        const prevList = sorted.filter((k) => k.time < animTime - 0.008);
        const target =
          prevList.length > 0
            ? prevList[prevList.length - 1]
            : sorted[sorted.length - 1];
        setAnimTime(target.time);
        setSelectedKeyframeId(target.id);
        controllerRef.current?.setAnimationConfig(
          {
            active: true,
            mode: animMode,
            playing: false,
            speed: animSpeed,
            normalizedTime: target.time,
            clip: activeClip,
            livePoseOverride: null,
            gameAnimId,
            gameMuscleSim,
          },
          target.time,
        );
      }
    },
    [activeClip, animTime, animMode, animSpeed, gameAnimId, gameMuscleSim],
  );

  // Keyboard shortcuts (H = hide UI, F = frame, Esc = deselect, Space = Play/Pause, K = Keyframe, ,/. = Step keys)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setZenHidden((v) => !v);
      } else if (e.key === 'f' || e.key === 'F') {
        controllerRef.current?.applyCameraPreset('frame');
      } else if (e.key === 'Escape') {
        setSelectedInstanceId(null);
        controllerRef.current?.selectPart(null, false);
        setIsolationMode('assembly');
        controllerRef.current?.setIsolationMode('assembly');
      } else if (activeTabRef.current === 'animation') {
        if (e.code === 'Space') {
          e.preventDefault();
          setLivePoseDraft(null);
          setAnimPlaying((p) => !p);
        } else if (e.key === 'k' || e.key === 'K') {
          e.preventDefault();
          handleInsertOrUpdateKeyframe();
        } else if (e.key === ',') {
          e.preventDefault();
          handleStepKeyframe(-1);
        } else if (e.key === '.') {
          e.preventDefault();
          handleStepKeyframe(1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleInsertOrUpdateKeyframe, handleStepKeyframe]);

  const handleSpeciesChange = useCallback((nextSpecies: SpeciesId) => {
    const nextTuning = loadSpeciesAnatomyTuning(nextSpecies);
    const nextMaterial = loadSpeciesMaterialTuning(nextSpecies);
    const nextClips = loadSpeciesAnimClips(nextSpecies);
    const nextSkinId = SPECIES_CATALOG[nextSpecies].defaultSkinId;
    setSpecies(nextSpecies);
    setActiveTargetId(nextSpecies);
    setActiveVariant('default');
    setSkinId(nextSkinId);
    setTuning(nextTuning);
    setMaterialTuning(nextMaterial);
    setAnimClips(nextClips);
    setActiveClipId(nextClips[0]?.id ?? '');
    setSelectedKeyframeId(nextClips[0]?.keyframes[0]?.id ?? null);
    setAnimTime(0);
    setLivePoseDraft(null);
    setSelectedInstanceId(null);
    setIsolationMode('assembly');
    controllerRef.current?.setIsolationMode('assembly');
    controllerRef.current?.setTargetAndVariant(nextSpecies, 'default');
    controllerRef.current?.setSpeciesAndTuning(
      nextSpecies,
      getSkinById(nextSkinId),
      nextTuning,
      nextMaterial,
    );
  }, []);

  const handleTargetAndVariantChange = useCallback(
    (targetId: string, variant?: string) => {
      const targetDef = getInspectorTargetById(targetId);
      if (targetDef.isDinoSpecies && targetDef.speciesId) {
        handleSpeciesChange(targetDef.speciesId);
        return;
      }
      const nextVar =
        variant && targetDef.variants.some((v) => v.id === variant)
          ? variant
          : targetDef.variants[0]?.id ?? 'default';
      setActiveTargetId(targetDef.id);
      setActiveVariant(nextVar);
      setSelectedInstanceId(null);
      setIsolationMode('assembly');
      controllerRef.current?.setIsolationMode('assembly');
      controllerRef.current?.setTargetAndVariant(targetDef.id, nextVar);
    },
    [handleSpeciesChange],
  );

  const handleChangeOverlayConfig = useCallback(
    (patch: Partial<OverlayConfig>) => {
      const next = controllerRef.current?.setOverlayConfig(patch);
      if (next) {
        setOverlayConfig(next);
      } else {
        setOverlayConfig((prev) => ({ ...prev, ...patch }));
      }
    },
    [],
  );

  const handleToggleSplineHandles = useCallback((visible?: boolean) => {
    const next = controllerRef.current?.toggleSplineHandles(visible);
    if (next !== undefined) {
      setSplineHandlesVisible(next);
    }
  }, []);

  const handleChangeControlPoint = useCallback(
    (pointId: string, value: number) => {
      controllerRef.current?.updateSplineControlPoint(pointId, value);
    },
    [],
  );

  const handleEvaluateSilhouette = useCallback(async () => {
    const res = await controllerRef.current?.evaluateSilhouetteMatch();
    if (res) {
      setLatestIoUResult(res);
      return res;
    }
    return null;
  }, []);

  const handleExportSplineCode = useCallback(() => {
    return controllerRef.current?.exportSplineCode() ?? '';
  }, []);

  const handleSkinChange = useCallback((nextSkinId: string) => {
    setSkinId(nextSkinId);
    controllerRef.current?.setSkin(getSkinById(nextSkinId));
  }, []);

  const handleSelectPart = useCallback(
    (instanceId: string | null, frame = false) => {
      setSelectedInstanceId(instanceId);
      controllerRef.current?.selectPart(instanceId, frame);
      if (instanceId === null && isolationMode !== 'assembly') {
        setIsolationMode('assembly');
        controllerRef.current?.setIsolationMode('assembly');
      }
      if (activeTab === 'animation') {
        const g = partInstanceIdToBoneGroup(instanceId);
        if (g) setActiveBoneGroup(g);
      }
    },
    [isolationMode, activeTab],
  );

  const handleIsolationChange = useCallback(
    (mode: StudioIsolationMode) => {
      let activeId = selectedInstanceId;
      if (mode !== 'assembly' && !activeId && telemetry?.parts.length) {
        activeId =
          telemetry.parts.find((p) => p.instanceId === 'head')?.instanceId ??
          telemetry.parts[0].instanceId;
        setSelectedInstanceId(activeId);
        controllerRef.current?.selectPart(activeId, false);
      }
      setIsolationMode(mode);
      controllerRef.current?.setIsolationMode(mode);
    },
    [selectedInstanceId, telemetry],
  );

  const handleTuningChange = useCallback((next: AnatomyTuningParams) => {
    setTuning(next);
    controllerRef.current?.setTuning(next);
  }, []);

  const handleSaveTuning = useCallback(() => {
    saveSpeciesAnatomyTuning(species, tuning);
    setSavedNotice(true);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => setSavedNotice(false), 1800);
  }, [species, tuning]);

  const handleResetTuning = useCallback(() => {
    const canon = resetSpeciesAnatomyTuning(species);
    setTuning(canon);
    controllerRef.current?.setTuning(canon);
  }, [species]);

  const handleMaterialTuningChange = useCallback(
    (next: MaterialTuningParams) => {
      setMaterialTuning(next);
      if (shadingMode !== 'pbr') setShadingMode('pbr');
      controllerRef.current?.setMaterialTuning(next);
    },
    [shadingMode],
  );

  const handleSaveMaterial = useCallback(() => {
    saveSpeciesMaterialTuning(species, materialTuning);
    setMaterialSavedNotice(true);
    if (matSaveTimerRef.current) clearTimeout(matSaveTimerRef.current);
    matSaveTimerRef.current = setTimeout(
      () => setMaterialSavedNotice(false),
      1800,
    );
  }, [species, materialTuning]);

  const handleResetMaterial = useCallback(() => {
    const def = resetSpeciesMaterialTuning(species);
    setMaterialTuning(def);
    controllerRef.current?.setMaterialTuning(def);
  }, [species]);

  const handleLightingChange = useCallback((next: StudioLightingState) => {
    setLighting(next);
    controllerRef.current?.setLightingState(next);
  }, []);

  const handleShadingChange = useCallback((mode: StudioShadingMode) => {
    setShadingMode(mode);
    controllerRef.current?.setShadingMode(mode);
  }, []);

  const handleToggleChannel = useCallback((ch: MaterialChannelKey) => {
    setChannels((prev) => {
      const next = { ...prev, [ch]: !prev[ch] };
      controllerRef.current?.setChannels(next);
      return next;
    });
  }, []);

  const handleToggleOverlay = useCallback((key: keyof StudioOverlaysState) => {
    setOverlays((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      controllerRef.current?.setOverlays(next);
      return next;
    });
  }, []);

  const handlePoseChange = useCallback((next: StudioPoseState) => {
    setPose(next);
    controllerRef.current?.setPose(next);
  }, []);

  const handleDofChange = useCallback((next: StudioDofState) => {
    setDof(next);
    controllerRef.current?.setDofState(next);
  }, []);

  const handleExplodeChange = useCallback((val: number) => {
    setExplodeAmount(val);
    controllerRef.current?.setExplodeAmount(val);
  }, []);

  const handleCameraPreset = useCallback((preset: StudioCameraPreset) => {
    controllerRef.current?.applyCameraPreset(preset);
  }, []);

  // ============================================================================
  // ANIMATION STUDIO HANDLERS
  // ============================================================================

  const handleScrubTime = useCallback(
    (nextT: number) => {
      setAnimPlaying(false);
      setLivePoseDraft(null);
      setAnimTime(nextT);
      if (activeClip) {
        const hit = activeClip.keyframes.find(
          (k) => Math.abs(k.time - nextT) <= 0.015,
        );
        if (hit) setSelectedKeyframeId(hit.id);
      }
      controllerRef.current?.setAnimationConfig(
        {
          active: true,
          mode: animMode,
          playing: false,
          speed: animSpeed,
          normalizedTime: nextT,
          clip: activeClip,
          livePoseOverride: null,
          gameAnimId,
          gameMuscleSim,
        },
        nextT,
      );
    },
    [activeClip, animMode, animSpeed, gameAnimId, gameMuscleSim],
  );

  const handleSelectClip = useCallback(
    (clipId: string) => {
      const target = animClips.find((c) => c.id === clipId);
      setActiveClipId(clipId);
      setSelectedKeyframeId(target?.keyframes[0]?.id ?? null);
      setAnimTime(0);
      setLivePoseDraft(null);
      controllerRef.current?.setAnimationConfig(
        {
          active: true,
          mode: 'keyframe',
          playing: animPlaying,
          speed: animSpeed,
          normalizedTime: 0,
          clip: target ?? null,
          livePoseOverride: null,
          gameAnimId,
          gameMuscleSim,
        },
        0,
      );
    },
    [animClips, animPlaying, animSpeed, gameAnimId, gameMuscleSim],
  );

  const handleCreateClip = useCallback(() => {
    const customCount = animClips.filter((c) => !c.builtIn).length + 1;
    const clip = createBlankAnimClip(`Custom Anim ${customCount}`, species);
    setAnimClips((prev) => [clip, ...prev]);
    setActiveClipId(clip.id);
    setSelectedKeyframeId(clip.keyframes[0]?.id ?? null);
    setAnimTime(0);
    setLivePoseDraft(null);
    setAnimPlaying(true);
  }, [animClips, species]);

  const handleDuplicateClip = useCallback(() => {
    if (!activeClip) return;
    const now = Date.now();
    const copy: DinoAnimClip = {
      ...activeClip,
      id: `custom_copy_${now}`,
      name: `${activeClip.name} Copy`,
      builtIn: false,
      category: 'custom',
      keyframes: activeClip.keyframes.map((k, idx) => ({
        ...k,
        id: `kf_copy_${now}_${idx}`,
        pose: { ...k.pose },
      })),
    };
    setAnimClips((prev) => [copy, ...prev]);
    setActiveClipId(copy.id);
    setSelectedKeyframeId(copy.keyframes[0]?.id ?? null);
    setAnimTime(0);
    setLivePoseDraft(null);
  }, [activeClip]);

  const handleDeleteClip = useCallback(
    (clipId: string) => {
      setAnimClips((prev) => {
        if (prev.length <= 1) return prev;
        const remaining = prev.filter((c) => c.id !== clipId);
        if (activeClipId === clipId && remaining[0]) {
          setActiveClipId(remaining[0].id);
          setSelectedKeyframeId(remaining[0].keyframes[0]?.id ?? null);
          setAnimTime(0);
          setLivePoseDraft(null);
        }
        return remaining;
      });
    },
    [activeClipId],
  );

  const handleImportClip = useCallback((clip: DinoAnimClip) => {
    setAnimClips((prev) => [clip, ...prev]);
    setActiveClipId(clip.id);
    setSelectedKeyframeId(clip.keyframes[0]?.id ?? null);
    setAnimTime(0);
    setLivePoseDraft(null);
    setAnimMode('keyframe');
    setAnimPlaying(true);
  }, []);

  const handleUpdateClipMeta = useCallback(
    (
      patch: Partial<
        Pick<
          DinoAnimClip,
          'name' | 'duration' | 'loop' | 'muscleSpring' | 'overlapLag' | 'weightProfile'
        >
      >,
    ) => {
      updateActiveClip((clip) => ({ ...clip, ...patch }));
    },
    [updateActiveClip],
  );

  const handleRetimeClip = useCallback(
    (strategy: 'even' | 'snappy_action' | 'cinematic_slow') => {
      updateActiveClip((clip) => retimeClipKeyframes(clip, strategy));
    },
    [updateActiveClip],
  );

  const applyEditedPose = useCallback(
    (nextPose: DinoBonePose) => {
      setAnimPlaying(false);
      if (autoKey) {
        handleInsertOrUpdateKeyframe(nextPose);
      } else {
        setLivePoseDraft(nextPose);
      }
    },
    [autoKey, handleInsertOrUpdateKeyframe],
  );

  const handleChangeBoneChannel = useCallback(
    (key: keyof DinoBonePose, value: number) => {
      const nextPose: DinoBonePose = { ...currentPose, [key]: value };
      applyEditedPose(nextPose);
    },
    [currentPose, applyEditedPose],
  );

  const handleResetBoneGroup = useCallback(
    (group: AnimBoneGroupId) => {
      const specs = getBoneChannelSpecs(species).filter((s) => s.group === group);
      const nextPose: DinoBonePose = { ...currentPose };
      for (const s of specs) {
        nextPose[s.key] = ZERO_BONE_POSE[s.key];
      }
      applyEditedPose(nextPose);
    },
    [species, currentPose, applyEditedPose],
  );

  const handleZeroAllPose = useCallback(() => {
    applyEditedPose({ ...ZERO_BONE_POSE });
  }, [applyEditedPose]);

  const handleMirrorPose = useCallback(() => {
    applyEditedPose(mirrorBonePose(currentPose));
  }, [currentPose, applyEditedPose]);

  const handleCopyPose = useCallback(() => {
    setCopiedPose({ ...currentPose });
  }, [currentPose]);

  const handlePastePose = useCallback(() => {
    if (!copiedPose) return;
    applyEditedPose({ ...copiedPose });
  }, [copiedPose, applyEditedPose]);

  const handleDeleteKeyframe = useCallback(
    (id: string) => {
      if (!activeClip || activeClip.keyframes.length <= 2) return;
      updateActiveClip((clip) => {
        const nextKeys = clip.keyframes.filter((k) => k.id !== id);
        setSelectedKeyframeId(nextKeys[0]?.id ?? null);
        return { ...clip, keyframes: nextKeys };
      });
    },
    [activeClip, updateActiveClip],
  );

  const handleMoveKeyframeTime = useCallback(
    (id: string, nextTime: number) => {
      const clamped = Math.max(0, Math.min(1, Math.round(nextTime * 200) / 200));
      updateActiveClip((clip) => ({
        ...clip,
        keyframes: sortKeyframes(
          clip.keyframes.map((k) => (k.id === id ? { ...k, time: clamped } : k)),
        ),
      }));
    },
    [updateActiveClip],
  );

  const handleChangeKeyframeEasing = useCallback(
    (id: string, easing: AnimEasing, bezier?: CubicBezierTuple) => {
      updateActiveClip((clip) => ({
        ...clip,
        keyframes: clip.keyframes.map((k) =>
          k.id === id ? { ...k, easing, bezier: bezier ?? k.bezier } : k,
        ),
      }));
    },
    [updateActiveClip],
  );

  const handleChangeKeyframeHold = useCallback(
    (id: string, hold: number) => {
      const clamped = Math.max(0, Math.min(0.35, hold));
      updateActiveClip((clip) => ({
        ...clip,
        keyframes: clip.keyframes.map((k) =>
          k.id === id ? { ...k, hold: clamped } : k,
        ),
      }));
    },
    [updateActiveClip],
  );

  const handleChangeKeyframeLabel = useCallback(
    (id: string, label: string) => {
      updateActiveClip((clip) => ({
        ...clip,
        keyframes: clip.keyframes.map((k) => (k.id === id ? { ...k, label } : k)),
      }));
    },
    [updateActiveClip],
  );

  const handleSaveAnimClips = useCallback(() => {
    saveSpeciesAnimClips(species, animClips);
    setAnimSavedNotice(true);
    if (animSaveTimerRef.current) clearTimeout(animSaveTimerRef.current);
    animSaveTimerRef.current = setTimeout(() => setAnimSavedNotice(false), 1800);
  }, [species, animClips]);

  const handleResetAnimClips = useCallback(() => {
    const defaults = resetSpeciesAnimClips(species);
    setAnimClips(defaults);
    setActiveClipId(defaults[0]?.id ?? '');
    setSelectedKeyframeId(defaults[0]?.keyframes[0]?.id ?? null);
    setAnimTime(0);
    setLivePoseDraft(null);
  }, [species]);

  const handleBakeGameAnim = useCallback((id: GamePreviewAnimId) => {
    const baked = controllerRef.current?.bakeGameAnimation(id);
    if (!baked) return;
    setAnimClips((prev) => [baked, ...prev]);
    setActiveClipId(baked.id);
    setSelectedKeyframeId(baked.keyframes[0]?.id ?? null);
    setAnimMode('keyframe');
    setAnimTime(0);
    setLivePoseDraft(null);
    setAnimPlaying(true);
  }, []);

  const speciesDef = SPECIES_CATALOG[species];

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#1B1E23] text-[#E6E9EF]">
      {/* 3-Zone Top Bar Contract */}
      {!zenHidden && (
        <header className="z-20 flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[#2C3038] bg-[#14161A] px-3">
          {/* Left Zone: Brand + Drawer Toggle */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              title={inspectorOpen ? 'Collapse Inspector' : 'Open Inspector'}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] border border-[#2C3038] bg-[#1D2026] text-[#B0B7C3] hover:text-white transition-colors"
            >
              {inspectorOpen ? (
                <PanelLeftClose className="h-3.5 w-3.5" />
              ) : (
                <PanelLeftOpen className="h-3.5 w-3.5" />
              )}
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[12px] font-semibold tracking-tight text-[#F3F5F8] whitespace-nowrap">
                Dino &amp; Wabi-Sabi Mesh Studio
              </span>
              <span className="hidden sm:inline text-[#4B5262]">·</span>
              <span className="hidden sm:inline truncate text-[11px] text-[#8F96A3]">
                {telemetry?.targetName ?? speciesDef.name}
                {activeVariant !== 'default' ? ` (${activeVariant})` : ''}
              </span>
            </div>
          </div>

          {/* Center Zone: Camera Angle Presets */}
          <div className="hidden md:flex items-center gap-1">
            {(
              [
                { id: 'three_quarter', label: '3/4' },
                { id: 'front', label: 'Front' },
                { id: 'side', label: 'Side' },
                { id: 'top', label: 'Top' },
                { id: 'back', label: 'Back' },
              ] as const
            ).map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => handleCameraPreset(cam.id)}
                className="rounded-[4px] border border-[#282C34] bg-[#1C1F25] px-2.5 py-1 text-[11px] font-medium text-[#B0B7C3] whitespace-nowrap shrink-0 hover:border-[#3D4452] hover:text-white transition-colors"
              >
                {cam.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleCameraPreset('frame')}
              title="Frame selection (F)"
              className="flex items-center gap-1 rounded-[4px] border border-[#282C34] bg-[#1C1F25] px-2.5 py-1 text-[11px] font-medium text-[#93C5FD] whitespace-nowrap shrink-0 hover:border-[#3B82F6] transition-colors"
            >
              <Crosshair className="h-3 w-3" />
              Frame
            </button>
          </div>

          {/* Right Zone: 7-Law Score + Back to Game Link */}
          <div className="flex items-center gap-2 shrink-0">
            {telemetry?.auditReport && (
              <button
                type="button"
                onClick={() => {
                  setInspectorOpen(true);
                  setActiveTab('qa_mcp');
                }}
                title="Open 7 Universal Laws Audit & MCP Console"
                className="hidden sm:flex items-center gap-1.5 rounded-[4px] border border-[#2E3440] bg-[#1D2026] px-2.5 py-1 font-mono text-[10px] tabular-nums text-[#A7F3D0] hover:border-[#10B981] transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#10B981]" />
                {telemetry.auditReport.passedCount}/7 Laws (
                {telemetry.auditReport.overallScore}%)
              </button>
            )}
            <Link
              href="/"
              className="flex items-center gap-1.5 rounded-[4px] border border-[#2E3440] bg-[#1D2026] px-2.5 py-1 text-[11px] font-medium text-[#DCE1EA] whitespace-nowrap shrink-0 hover:border-[#3B82F6] hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Game
            </Link>
          </div>
        </header>
      )}

      {/* Main Split Workspace: Collapsible Left Inspector + Full-Bleed 3D Viewport */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {!zenHidden && inspectorOpen && (
          <div className="z-10 h-full shrink-0">
            <StudioInspector
              activeTab={activeTab}
              onTabChange={setActiveTab}
              species={species}
              onSpeciesChange={handleSpeciesChange}
              activeTargetId={activeTargetId}
              activeVariant={activeVariant}
              onTargetAndVariantChange={handleTargetAndVariantChange}
              onApplyNamedCameraPreset={(presetId) => {
                controllerRef.current?.applyTargetNamedCameraPreset(
                  presetId,
                  false,
                );
              }}
              skinId={skinId}
              onSkinChange={handleSkinChange}
              telemetry={telemetry}
              selectedInstanceId={selectedInstanceId}
              onSelectPart={handleSelectPart}
              tuning={tuning}
              onTuningChange={handleTuningChange}
              onSaveTuning={handleSaveTuning}
              onResetTuning={handleResetTuning}
              savedNotice={savedNotice}
              materialTuning={materialTuning}
              onMaterialTuningChange={handleMaterialTuningChange}
              onSaveMaterial={handleSaveMaterial}
              onResetMaterial={handleResetMaterial}
              materialSavedNotice={materialSavedNotice}
              lighting={lighting}
              onLightingChange={handleLightingChange}
              shadingMode={shadingMode}
              onShadingModeChange={handleShadingChange}
              channels={channels}
              onToggleChannel={handleToggleChannel}
              overlays={overlays}
              onToggleOverlay={handleToggleOverlay}
              pose={pose}
              onPoseChange={handlePoseChange}
              dof={dof}
              onDofChange={handleDofChange}
              animationTabContent={
                <StudioAnimationPanel
                  species={species}
                  mode={animMode}
                  onModeChange={(nextMode) => {
                    setAnimMode(nextMode);
                    setLivePoseDraft(null);
                    setAnimTime(0);
                    setAnimPlaying(true);
                  }}
                  clips={animClips}
                  activeClipId={activeClipId}
                  onSelectClip={handleSelectClip}
                  onCreateClip={handleCreateClip}
                  onDuplicateClip={handleDuplicateClip}
                  onDeleteClip={handleDeleteClip}
                  onImportClip={handleImportClip}
                  onUpdateClipMeta={handleUpdateClipMeta}
                  onRetimeClip={handleRetimeClip}
                  activeBoneGroup={activeBoneGroup}
                  onBoneGroupChange={setActiveBoneGroup}
                  currentPose={currentPose}
                  onChangeBoneChannel={handleChangeBoneChannel}
                  onResetBoneGroup={handleResetBoneGroup}
                  onZeroAllPose={handleZeroAllPose}
                  onMirrorPose={handleMirrorPose}
                  onCopyPose={handleCopyPose}
                  onPastePose={handlePastePose}
                  hasCopiedPose={copiedPose !== null}
                  autoKey={autoKey}
                  onToggleAutoKey={() => setAutoKey((v) => !v)}
                  onCaptureKeyframe={() => handleInsertOrUpdateKeyframe()}
                  isOnKeyframe={nearbyKeyframe !== null}
                  onSaveClips={handleSaveAnimClips}
                  onResetClips={handleResetAnimClips}
                  animSavedNotice={animSavedNotice}
                  gameAnimId={gameAnimId}
                  onSelectGameAnim={(id) => {
                    setGameAnimId(id);
                    setAnimTime(0);
                    setAnimPlaying(true);
                  }}
                  gameMuscleSim={gameMuscleSim}
                  onGameMuscleSimChange={setGameMuscleSim}
                  onBakeGameAnim={handleBakeGameAnim}
                />
              }
              bridgeTabContent={
                <StudioReferenceBridgePanel
                  targetId={activeTargetId}
                  variant={activeVariant}
                  overlayConfig={overlayConfig}
                  onChangeOverlayConfig={handleChangeOverlayConfig}
                  splineHandlesVisible={splineHandlesVisible}
                  onToggleSplineHandles={handleToggleSplineHandles}
                  controlPoints={telemetry?.controlPoints ?? []}
                  onChangeControlPoint={handleChangeControlPoint}
                  onEvaluateSilhouette={handleEvaluateSilhouette}
                  onExportSplineCode={handleExportSplineCode}
                  showDiffHeatmapOnViewport={showDiffHeatmapOnViewport}
                  onToggleDiffHeatmapOnViewport={setShowDiffHeatmapOnViewport}
                  latestIoUResult={latestIoUResult}
                />
              }
              qaMcpTabContent={
                <StudioQaMcpPanel
                  auditReport={telemetry?.auditReport ?? null}
                  onAutoFixGroundAndNormals={() =>
                    controllerRef.current?.autoFixGroundAndNormals()
                  }
                  onCaptureFourAngleQa={async () =>
                    (await controllerRef.current?.captureFourAngleQaStrip()) ??
                    []
                  }
                  onCaptureEightFrameAnim={async () =>
                    (await controllerRef.current?.captureEightFrameAnimStrip()) ??
                    []
                  }
                  onExecuteMcpCode={async (code) =>
                    controllerRef.current?.executeMcpCode(code)
                  }
                  onGetMcpSceneInfo={() =>
                    controllerRef.current?.getMcpSceneInfo() ?? {}
                  }
                />
              }
            />
          </div>
        )}

        {/* Full-Bleed Blender-Style 3D WebGL Viewport */}
        <main className="relative flex-1 min-w-0 bg-[#1B1E23]">
          <div ref={viewportRef} className="h-full w-full" />

          {/* Realtime 3D Reference Blueprint Overlay Layer */}
          {overlayConfig.enabled && overlayConfig.imageUrl && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={overlayConfig.imageUrl}
                alt="Reference Blueprint Overlay"
                style={{
                  opacity: overlayConfig.opacity,
                  transform: `translate(${overlayConfig.offsetX}px, ${overlayConfig.offsetY}px) scale(${overlayConfig.scale})`,
                }}
                className="max-h-[82%] max-w-[82%] object-contain select-none transition-transform duration-75"
              />
            </div>
          )}

          {/* Silhouette IoU Diff Heatmap Projection Layer */}
          {showDiffHeatmapOnViewport && latestIoUResult?.diffDataUrl && (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={latestIoUResult.diffDataUrl}
                alt="Silhouette IoU Diff Heatmap"
                className="h-full w-full object-contain opacity-65 select-none"
              />
            </div>
          )}

          {/* Clean Top-Right Metric Readout (Zero-Pill Typography) */}
          {!zenHidden && telemetry && (
            <div className="pointer-events-none absolute top-3 right-3 z-10 text-right">
              <div className="text-[11px] font-medium text-[#DCE1EA]">
                {activeTab === 'animation'
                  ? animMode === 'keyframe'
                    ? activeClip?.name ?? 'Animation Studio'
                    : `Game Action · ${gameAnimId.replace('_', ' ')}`
                  : `${telemetry.targetName} · ${telemetry.activeLabel}`}
              </div>
              <div className="mt-0.5 font-mono text-[10px] text-[#8F96A3] tabular-nums">
                {telemetry.activeTriangles.toLocaleString()} tris ·{' '}
                {telemetry.activeVertices.toLocaleString()} verts ·{' '}
                {telemetry.extentX}×{telemetry.extentY}×{telemetry.extentZ}m
              </div>
              {latestIoUResult && (
                <div className="mt-0.5 font-mono text-[10px] text-[#34D399] tabular-nums">
                  Silhouette IoU: {latestIoUResult.matchPercentage}
                </div>
              )}
              {telemetry.contextLost && (
                <div className="mt-1 font-mono text-[10px] text-[#F59E0B]">
                  WebGL context lost — restoring…
                </div>
              )}
            </div>
          )}

          {/* Subtle Viewport Hint */}
          {!zenHidden && !selectedInstanceId && (
            <div className="pointer-events-none absolute top-3 left-3 z-10 font-mono text-[10px] text-[#7D8593]">
              {activeTab === 'animation'
                ? 'Space: Play/Pause · K: Keyframe · Drag diamonds to re-time · Pinch/Scroll to zoom'
                : splineHandlesVisible
                  ? 'Drag 3D colored spline spheres up/down to reshape mesh · Drag background to orbit'
                  : 'Click any component to isolate · Drag to orbit · window.__dino_bridge active'}
            </div>
          )}

          {/* Zen Mode Restore Button */}
          {zenHidden && (
            <button
              type="button"
              onClick={() => setZenHidden(false)}
              className="absolute bottom-3 right-3 z-20 flex items-center gap-1.5 rounded-[4px] border border-[#2C3038] bg-[#16181C] px-2.5 py-1.5 text-[11px] font-medium text-[#DCE1EA] hover:border-[#3B82F6] transition-colors"
            >
              <Eye className="h-3.5 w-3.5" />
              Show UI [H]
            </button>
          )}

          {/* Bottom Dock: Animation Timeline when in Anim tab, or standard Mesh Control Strip */}
          {!zenHidden && activeTab === 'animation' && (
            <StudioTimelineBar
              mode={animMode}
              clip={activeClip}
              gameAnimId={gameAnimId}
              playing={animPlaying}
              onTogglePlay={() => {
                setLivePoseDraft(null);
                setAnimPlaying((p) => !p);
              }}
              speed={animSpeed}
              onSpeedChange={setAnimSpeed}
              normalizedTime={animTime}
              onScrubTime={handleScrubTime}
              loop={activeClip?.loop ?? true}
              onToggleLoop={() =>
                activeClip && handleUpdateClipMeta({ loop: !activeClip.loop })
              }
              selectedKeyframeId={selectedKeyframeId}
              onSelectKeyframe={setSelectedKeyframeId}
              onInsertOrUpdateKeyframe={() => handleInsertOrUpdateKeyframe()}
              onDeleteKeyframe={handleDeleteKeyframe}
              onMoveKeyframeTime={handleMoveKeyframeTime}
              onChangeKeyframeEasing={handleChangeKeyframeEasing}
              onChangeKeyframeHold={handleChangeKeyframeHold}
              onChangeKeyframeLabel={handleChangeKeyframeLabel}
              onStepKeyframe={handleStepKeyframe}
              pivotsVisible={overlays.pivots}
              onTogglePivots={() => handleToggleOverlay('pivots')}
              onHideUi={() => setZenHidden(true)}
            />
          )}

          {!zenHidden && activeTab !== 'animation' && (
            <div className="absolute right-3 bottom-3 left-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#2C3038] bg-[#16181C] px-2.5 py-1.5">
              {/* Isolation Mode Switcher */}
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: 'assembly', label: 'Assembly' },
                    { id: 'ghost_context', label: 'Ghost' },
                    { id: 'solo_isolated', label: 'Solo' },
                  ] as const
                ).map((mode) => {
                  const active = isolationMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => handleIsolationChange(mode.id)}
                      className={`rounded-[3px] border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                          : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                      }`}
                    >
                      {mode.label}
                    </button>
                  );
                })}
              </div>

              {/* Exploded View Scrubber */}
              <div className="flex items-center gap-2 min-w-[155px] flex-1 max-w-[240px]">
                <Layers className="h-3.5 w-3.5 shrink-0 text-[#8F96A3]" />
                <span className="text-[11px] text-[#A4ACB9] whitespace-nowrap">
                  Explode
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={explodeAmount}
                  onChange={(e) => handleExplodeChange(parseFloat(e.target.value))}
                  className="h-1.5 flex-1 cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                />
                <span className="w-8 text-right font-mono text-[10px] text-[#8F96A3] tabular-nums">
                  {Math.round(explodeAmount * 100)}%
                </span>
              </div>

              {/* Quick Overlay, Reference Bridge & Shading Toggles */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    handleToggleSplineHandles(!splineHandlesVisible);
                  }}
                  title="Toggle 3D Interactive Spline Control Gizmos"
                  className={`flex items-center gap-1 rounded-[3px] border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    splineHandlesVisible
                      ? 'border-[#38BDF8] bg-[#162836] text-[#E0F2FE]'
                      : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                  }`}
                >
                  <Scan className="h-3 w-3" />
                  Points
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectorOpen(true);
                    setActiveTab('bridge');
                  }}
                  title="Open Realtime Reference Blueprint & Silhouette IoU Bridge"
                  className={`flex items-center gap-1 rounded-[3px] border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    overlayConfig.enabled
                      ? 'border-[#F59E0B] bg-[#2E2414] text-[#FEF3C7]'
                      : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                  }`}
                >
                  <FileImage className="h-3 w-3" />
                  Overlay
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleOverlay('wireframe')}
                  title="Toggle Wireframe Overlay"
                  className={`flex items-center gap-1 rounded-[3px] border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    overlays.wireframe
                      ? 'border-[#38BDF8] bg-[#162836] text-[#E0F2FE]'
                      : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                  }`}
                >
                  <Grid3X3 className="h-3 w-3" />
                  Wire
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleOverlay('normals')}
                  title="Toggle Vertex Normal Needles"
                  className={`flex items-center gap-1 rounded-[3px] border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    overlays.normals
                      ? 'border-[#22D3EE] bg-[#152B31] text-[#CFFAFE]'
                      : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                  }`}
                >
                  <Sparkles className="h-3 w-3" />
                  Normals
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleOverlay('pivots')}
                  title="Toggle Joint Pivot Axes"
                  className={`flex items-center gap-1 rounded-[3px] border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    overlays.pivots
                      ? 'border-[#F59E0B] bg-[#2E2414] text-[#FEF3C7]'
                      : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                  }`}
                >
                  <Axis3D className="h-3 w-3" />
                  Pivots
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleShadingChange(shadingMode === 'clay' ? 'pbr' : 'clay')
                  }
                  title="Toggle Sculpt Clay Shading"
                  className={`hidden sm:flex items-center gap-1 rounded-[3px] border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    shadingMode === 'clay'
                      ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                      : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                  }`}
                >
                  <Box className="h-3 w-3" />
                  Clay
                </button>
                <button
                  type="button"
                  onClick={() => setZenHidden(true)}
                  title="Hide UI (H)"
                  className="flex items-center gap-1 rounded-[3px] border border-[#262A32] bg-[#1D2026] px-2 py-1 text-[11px] font-medium text-[#9AA1AE] whitespace-nowrap hover:text-white transition-colors"
                >
                  <EyeOff className="h-3 w-3" />
                  <span className="hidden lg:inline">Hide UI</span>
                </button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
