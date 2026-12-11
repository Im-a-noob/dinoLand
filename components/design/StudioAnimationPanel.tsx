'use client';

import React, { useMemo, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  FlipHorizontal2,
  KeyRound,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { SpeciesId } from '@/lib/dino/types';
import {
  AnimBoneGroupId,
  DinoAnimClip,
  DinoBonePose,
  exportClipToJson,
  GAME_PREVIEW_ANIMS,
  GamePreviewAnimId,
  getBoneChannelSpecs,
  getForelimbGroupLabel,
  MotionWeightProfile,
  parseImportedClipJson,
  ZERO_BONE_POSE,
} from '@/lib/dino/studio/animationStudio';
import type { StudioAnimMode } from '@/lib/dino/studio/StudioViewportController';

interface StudioAnimationPanelProps {
  species: SpeciesId;
  mode: StudioAnimMode;
  onModeChange: (mode: StudioAnimMode) => void;
  clips: DinoAnimClip[];
  activeClipId: string;
  onSelectClip: (clipId: string) => void;
  onCreateClip: () => void;
  onDuplicateClip: () => void;
  onDeleteClip: (clipId: string) => void;
  onImportClip: (clip: DinoAnimClip) => void;
  onUpdateClipMeta: (
    patch: Partial<
      Pick<
        DinoAnimClip,
        'name' | 'duration' | 'loop' | 'muscleSpring' | 'overlapLag' | 'weightProfile'
      >
    >,
  ) => void;
  onRetimeClip: (strategy: 'even' | 'snappy_action' | 'cinematic_slow') => void;
  activeBoneGroup: AnimBoneGroupId;
  onBoneGroupChange: (group: AnimBoneGroupId) => void;
  currentPose: DinoBonePose;
  onChangeBoneChannel: (key: keyof DinoBonePose, value: number) => void;
  onResetBoneGroup: (group: AnimBoneGroupId) => void;
  onZeroAllPose: () => void;
  onMirrorPose: () => void;
  onCopyPose: () => void;
  onPastePose: () => void;
  hasCopiedPose: boolean;
  autoKey: boolean;
  onToggleAutoKey: () => void;
  onCaptureKeyframe: () => void;
  isOnKeyframe: boolean;
  onSaveClips: () => void;
  onResetClips: () => void;
  animSavedNotice: boolean;
  // Game preview mode
  gameAnimId: GamePreviewAnimId;
  onSelectGameAnim: (id: GamePreviewAnimId) => void;
  gameMuscleSim: number;
  onGameMuscleSimChange: (val: number) => void;
  onBakeGameAnim: (id: GamePreviewAnimId) => void;
}

export default function StudioAnimationPanel({
  species,
  mode,
  onModeChange,
  clips,
  activeClipId,
  onSelectClip,
  onCreateClip,
  onDuplicateClip,
  onDeleteClip,
  onImportClip,
  onUpdateClipMeta,
  onRetimeClip,
  activeBoneGroup,
  onBoneGroupChange,
  currentPose,
  onChangeBoneChannel,
  onResetBoneGroup,
  onZeroAllPose,
  onMirrorPose,
  onCopyPose,
  onPastePose,
  hasCopiedPose,
  autoKey,
  onToggleAutoKey,
  onCaptureKeyframe,
  isOnKeyframe,
  onSaveClips,
  onResetClips,
  animSavedNotice,
  gameAnimId,
  onSelectGameAnim,
  gameMuscleSim,
  onGameMuscleSimChange,
  onBakeGameAnim,
}: StudioAnimationPanelProps) {
  const [ioPanelOpen, setIoPanelOpen] = useState<'export' | 'import' | null>(null);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);

  const activeClip = useMemo(
    () => clips.find((c) => c.id === activeClipId) ?? clips[0] ?? null,
    [clips, activeClipId],
  );

  const channelSpecs = useMemo(() => getBoneChannelSpecs(species), [species]);
  const groupSpecs = useMemo(
    () => channelSpecs.filter((s) => s.group === activeBoneGroup),
    [channelSpecs, activeBoneGroup],
  );

  const boneGroups: { id: AnimBoneGroupId; label: string }[] = useMemo(
    () => [
      { id: 'body', label: 'Body' },
      { id: 'head', label: 'Head' },
      { id: 'tail', label: 'Tail' },
      { id: 'legs', label: 'Legs' },
      { id: 'forelimbs', label: getForelimbGroupLabel(species) },
    ],
    [species],
  );

  const exportedJson = useMemo(() => {
    if (!activeClip || ioPanelOpen !== 'export') return '';
    return exportClipToJson(activeClip, species);
  }, [activeClip, species, ioPanelOpen]);

  const handleCopyJson = async () => {
    if (!exportedJson) return;
    try {
      await navigator.clipboard.writeText(exportedJson);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1600);
    } catch {
      // Fallback: user can copy manually from textarea
    }
  };

  const handleApplyImport = () => {
    const parsed = parseImportedClipJson(importText, species);
    if (!parsed) {
      setImportError('Invalid clip JSON format.');
      return;
    }
    setImportError(null);
    onImportClip(parsed);
    setImportText('');
    setIoPanelOpen(null);
  };

  return (
    <div className="space-y-4">
      {/* Mode Switcher: Keyframe Designer vs Game Procedural Actions */}
      <section className="space-y-1.5">
        <div className="grid grid-cols-2 gap-1 rounded-[4px] border border-[#262A32] bg-[#121418] p-0.5">
          <button
            type="button"
            onClick={() => onModeChange('keyframe')}
            className={`rounded-[3px] py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              mode === 'keyframe'
                ? 'bg-[#1D283A] text-[#F3F5F8]'
                : 'text-[#8F96A3] hover:text-[#DCE1EA]'
            }`}
          >
            Keyframe Studio
          </button>
          <button
            type="button"
            onClick={() => onModeChange('game_preview')}
            className={`rounded-[3px] py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
              mode === 'game_preview'
                ? 'bg-[#1D283A] text-[#F3F5F8]'
                : 'text-[#8F96A3] hover:text-[#DCE1EA]'
            }`}
          >
            Game Actions
          </button>
        </div>
      </section>

      {mode === 'keyframe' && activeClip && (
        <>
          {/* Clip Library */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                Animation Clips
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onCreateClip}
                  title="New animation clip"
                  className="flex items-center gap-1 rounded-[3px] border border-[#2C3038] bg-[#1D2026] px-1.5 py-0.5 text-[10px] font-medium text-[#DCE1EA] hover:border-[#3B82F6] hover:text-white transition-colors"
                >
                  <Plus className="h-3 w-3" />
                  New
                </button>
                <button
                  type="button"
                  onClick={onDuplicateClip}
                  title="Duplicate current clip"
                  className="flex h-5 w-5 items-center justify-center rounded-[3px] border border-[#2C3038] bg-[#1D2026] text-[#9AA1AE] hover:border-[#3B82F6] hover:text-white transition-colors"
                >
                  <Copy className="h-2.5 w-2.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setIoPanelOpen((prev) => (prev === 'export' ? null : 'export'))
                  }
                  title="Export clip JSON"
                  className={`flex h-5 w-5 items-center justify-center rounded-[3px] border transition-colors ${
                    ioPanelOpen === 'export'
                      ? 'border-[#3B82F6] bg-[#1D283A] text-white'
                      : 'border-[#2C3038] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                  }`}
                >
                  <Download className="h-2.5 w-2.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setIoPanelOpen((prev) => (prev === 'import' ? null : 'import'))
                  }
                  title="Import clip JSON"
                  className={`flex h-5 w-5 items-center justify-center rounded-[3px] border transition-colors ${
                    ioPanelOpen === 'import'
                      ? 'border-[#3B82F6] bg-[#1D283A] text-white'
                      : 'border-[#2C3038] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                  }`}
                >
                  <Upload className="h-2.5 w-2.5" />
                </button>
              </div>
            </div>

            {ioPanelOpen === 'export' && (
              <div className="space-y-1.5 rounded-[4px] border border-[#2C3038] bg-[#121418] p-2">
                <div className="flex items-center justify-between text-[10px] text-[#8F96A3]">
                  <span>Clip JSON ({activeClip.keyframes.length} keys)</span>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="text-[#60A5FA] hover:text-white"
                  >
                    {copiedJson ? 'Copied' : 'Copy JSON'}
                  </button>
                </div>
                <textarea
                  readOnly
                  value={exportedJson}
                  rows={4}
                  className="w-full rounded-[3px] border border-[#262A32] bg-[#16181C] p-1.5 font-mono text-[10px] text-[#B0B7C3] focus:outline-none"
                />
              </div>
            )}

            {ioPanelOpen === 'import' && (
              <div className="space-y-1.5 rounded-[4px] border border-[#2C3038] bg-[#121418] p-2">
                <span className="block text-[10px] text-[#8F96A3]">
                  Paste Clip JSON
                </span>
                <textarea
                  value={importText}
                  onChange={(e) => {
                    setImportText(e.target.value);
                    setImportError(null);
                  }}
                  placeholder='{"format":"dino-studio-anim-v1", ...}'
                  rows={4}
                  className="w-full rounded-[3px] border border-[#262A32] bg-[#16181C] p-1.5 font-mono text-[10px] text-[#E6E9EF] focus:border-[#3B82F6] focus:outline-none"
                />
                {importError && (
                  <p className="text-[10px] text-[#F87171]">{importError}</p>
                )}
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIoPanelOpen(null)}
                    className="rounded-[3px] border border-[#2C3038] bg-[#1D2026] px-2 py-1 text-[10px] text-[#9AA1AE] hover:text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyImport}
                    className="rounded-[3px] border border-[#3B82F6] bg-[#2563EB] px-2 py-1 text-[10px] font-medium text-white hover:bg-[#1D4ED8]"
                  >
                    Import Clip
                  </button>
                </div>
              </div>
            )}

            <div className="max-h-[144px] space-y-1 overflow-y-auto pr-0.5">
              {clips.map((clip) => {
                const selected = clip.id === activeClip.id;
                return (
                  <div
                    key={clip.id}
                    className={`flex items-center rounded-[4px] border transition-colors ${
                      selected
                        ? 'border-[#3B82F6] bg-[#1D283A]'
                        : 'border-[#242830] bg-[#1B1E24] hover:border-[#383E4A]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectClip(clip.id)}
                      className="flex flex-1 items-center justify-between gap-2 px-2 py-1.5 text-left min-w-0"
                    >
                      <span
                        className={`truncate text-[11px] ${
                          selected ? 'font-medium text-[#F3F5F8]' : 'text-[#C2C8D2]'
                        }`}
                      >
                        {clip.name}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-[#7F8794] tabular-nums">
                        {clip.duration.toFixed(1)}s · {clip.keyframes.length}k
                      </span>
                    </button>
                    {clips.length > 1 && (
                      <button
                        type="button"
                        title="Delete clip"
                        onClick={() => onDeleteClip(clip.id)}
                        className="flex h-7 w-6 shrink-0 items-center justify-center border-l border-[#262A32] text-[#7F8794] hover:text-[#F87171]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Clip Motion Timing & Weight Settings */}
          <section className="space-y-2.5 border-t border-[#262A32] pt-3">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
              Motion Timing & Weight
            </span>
            <input
              type="text"
              value={activeClip.name}
              onChange={(e) => onUpdateClipMeta({ name: e.target.value })}
              aria-label="Clip Name"
              className="w-full rounded-[4px] border border-[#262A32] bg-[#121418] px-2 py-1.5 text-[11px] text-[#F3F5F8] focus:border-[#3B82F6] focus:outline-none"
            />
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-[#A4ACB9]">Duration</span>
                  <span className="font-mono text-[#8F96A3] tabular-nums">
                    {activeClip.duration.toFixed(2)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={5.0}
                  step={0.05}
                  value={activeClip.duration}
                  onChange={(e) =>
                    onUpdateClipMeta({ duration: parseFloat(e.target.value) })
                  }
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-[#A4ACB9]">Overlap Lag</span>
                  <span className="font-mono text-[#38BDF8] tabular-nums">
                    {Math.round((activeClip.overlapLag ?? 0) * 1000)}ms
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.18}
                  step={0.005}
                  value={activeClip.overlapLag ?? 0}
                  onChange={(e) =>
                    onUpdateClipMeta({ overlapLag: parseFloat(e.target.value) })
                  }
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#38BDF8]"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-[#A4ACB9]">Breath & Squash Spring</span>
                <span className="font-mono text-[#8F96A3] tabular-nums">
                  {Math.round(activeClip.muscleSpring * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={activeClip.muscleSpring}
                onChange={(e) =>
                  onUpdateClipMeta({ muscleSpring: parseFloat(e.target.value) })
                }
                className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
              />
            </div>

            {/* Mass / Weight Profile */}
            <div className="space-y-1">
              <span className="block text-[10px] text-[#A4ACB9]">
                Mass & Inertia Feel
              </span>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { id: 'agile', label: 'Agile' },
                    { id: 'balanced', label: 'Balanced' },
                    { id: 'colossal', label: 'Colossal' },
                  ] as { id: MotionWeightProfile; label: string }[]
                ).map((wp) => {
                  const active = (activeClip.weightProfile ?? 'balanced') === wp.id;
                  return (
                    <button
                      key={wp.id}
                      type="button"
                      onClick={() => onUpdateClipMeta({ weightProfile: wp.id })}
                      className={`rounded-[3px] border py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                          : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                      }`}
                    >
                      {wp.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* One-Click Rhythm Retiming */}
            <div className="space-y-1">
              <span className="block text-[10px] text-[#A4ACB9]">
                Retime Keyframe Rhythm
              </span>
              <div className="grid grid-cols-3 gap-1">
                <button
                  type="button"
                  onClick={() => onRetimeClip('even')}
                  title="Space all keyframes evenly"
                  className="rounded-[3px] border border-[#262A32] bg-[#1D2026] py-1 text-[10px] text-[#C2C8D2] hover:border-[#3B82F6] hover:text-white transition-colors"
                >
                  Even
                </button>
                <button
                  type="button"
                  onClick={() => onRetimeClip('snappy_action')}
                  title="Asymmetric combat timing: coiled windup, explosive mid-snap, overshoot settle"
                  className="rounded-[3px] border border-[#262A32] bg-[#1D2026] py-1 text-[10px] text-[#C2C8D2] hover:border-[#3B82F6] hover:text-white transition-colors"
                >
                  Snappy
                </button>
                <button
                  type="button"
                  onClick={() => onRetimeClip('cinematic_slow')}
                  title="Heavy dramatic timing with lingering apex holds"
                  className="rounded-[3px] border border-[#262A32] bg-[#1D2026] py-1 text-[10px] text-[#C2C8D2] hover:border-[#3B82F6] hover:text-white transition-colors"
                >
                  Cinematic
                </button>
              </div>
            </div>
          </section>

          {/* Bone Group Pose Rigging */}
          <section className="space-y-2 border-t border-[#262A32] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                Joint Pose Rig
              </span>
              <button
                type="button"
                onClick={onToggleAutoKey}
                title="Automatically update or insert keyframe when dragging bone sliders"
                className={`flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  autoKey
                    ? 'border-[#F59E0B] bg-[#2E2414] text-[#FEF3C7]'
                    : 'border-[#262A32] bg-[#1D2026] text-[#8F96A3] hover:text-white'
                }`}
              >
                <KeyRound className="h-2.5 w-2.5" />
                Auto-Key {autoKey ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* 5 Bone Group Tabs */}
            <div className="grid grid-cols-5 gap-1">
              {boneGroups.map((g) => {
                const active = activeBoneGroup === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onBoneGroupChange(g.id)}
                    className={`truncate rounded-[3px] border py-1 text-[10px] font-medium transition-colors ${
                      active
                        ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                        : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                    }`}
                  >
                    {g.label}
                  </button>
                );
              })}
            </div>

            {/* Pose Utilities Row */}
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={onMirrorPose}
                title="Mirror left/right joints and flip yaw/roll"
                className="flex items-center justify-center gap-1 rounded-[3px] border border-[#262A32] bg-[#1D2026] py-1 text-[10px] text-[#C2C8D2] hover:border-[#3B82F6] hover:text-white transition-colors"
              >
                <FlipHorizontal2 className="h-3 w-3" />
                Mirror
              </button>
              <button
                type="button"
                onClick={onCopyPose}
                title="Copy current joint pose"
                className="flex items-center justify-center gap-1 rounded-[3px] border border-[#262A32] bg-[#1D2026] py-1 text-[10px] text-[#C2C8D2] hover:border-[#3B82F6] hover:text-white transition-colors"
              >
                <ClipboardCopy className="h-3 w-3" />
                Copy
              </button>
              <button
                type="button"
                disabled={!hasCopiedPose}
                onClick={onPastePose}
                title="Paste copied pose"
                className="flex items-center justify-center gap-1 rounded-[3px] border border-[#262A32] bg-[#1D2026] py-1 text-[10px] text-[#C2C8D2] hover:border-[#3B82F6] hover:text-white disabled:opacity-35 transition-colors"
              >
                <ClipboardPaste className="h-3 w-3" />
                Paste
              </button>
              <button
                type="button"
                onClick={onZeroAllPose}
                title="Reset all joints to neutral stance"
                className="flex items-center justify-center gap-1 rounded-[3px] border border-[#262A32] bg-[#1D2026] py-1 text-[10px] text-[#C2C8D2] hover:border-[#3B82F6] hover:text-white transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                Zero
              </button>
            </div>

            {/* Bone Sliders for Selected Group */}
            <div className="space-y-2 pt-1">
              {groupSpecs.map((spec) => {
                const val = currentPose[spec.key];
                const isModified = Math.abs(val - ZERO_BONE_POSE[spec.key]) > 0.01;
                return (
                  <div key={spec.key} className="space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span
                        className={isModified ? 'text-[#93C5FD]' : 'text-[#C2C8D2]'}
                      >
                        {spec.label}
                      </span>
                      <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                        {spec.unit === 'm'
                          ? `${val >= 0 ? '+' : ''}${val.toFixed(2)}m`
                          : `${Math.round(val)}°`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={spec.min}
                      max={spec.max}
                      step={spec.step}
                      value={val}
                      onChange={(e) =>
                        onChangeBoneChannel(spec.key, parseFloat(e.target.value))
                      }
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                    />
                  </div>
                );
              })}

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => onResetBoneGroup(activeBoneGroup)}
                  className="text-[10px] text-[#8F96A3] hover:text-white"
                >
                  Reset Group
                </button>
                <button
                  type="button"
                  onClick={onCaptureKeyframe}
                  className="flex items-center gap-1 rounded-[3px] border border-[#F59E0B]/70 bg-[#2E2414] px-2 py-1 text-[10px] font-medium text-[#FEF3C7] hover:border-[#F59E0B] transition-colors"
                >
                  <KeyRound className="h-3 w-3" />
                  {isOnKeyframe ? 'Update Keyframe' : 'Insert Keyframe [K]'}
                </button>
              </div>
            </div>
          </section>

          {/* Save / Reset Library */}
          <div className="flex items-center gap-1.5 border-t border-[#262A32] pt-3">
            <button
              type="button"
              onClick={onSaveClips}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-[4px] border border-[#3B82F6] bg-[#2563EB] px-2.5 py-2 text-[11px] font-medium text-white whitespace-nowrap hover:bg-[#1D4ED8] transition-colors"
            >
              {animSavedNotice ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Clips Saved
                </>
              ) : (
                <>
                  <Save className="h-3.5 w-3.5" />
                  Save Animation Library
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onResetClips}
              title="Restore default species animation clips"
              className="flex items-center justify-center gap-1 rounded-[4px] border border-[#2C3038] bg-[#1D2026] px-2.5 py-2 text-[11px] font-medium text-[#B0B7C3] whitespace-nowrap hover:border-[#454C59] hover:text-white transition-colors"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
          </div>
        </>
      )}

      {mode === 'game_preview' && (
        <>
          {/* Built-in Procedural Game Rig Actions */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                In-Game Procedural Actions
              </span>
              <span className="font-mono text-[10px] text-[#7F8794]">
                {GAME_PREVIEW_ANIMS.length} actions
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1">
              {GAME_PREVIEW_ANIMS.map((anim) => {
                const active = gameAnimId === anim.id;
                return (
                  <button
                    key={anim.id}
                    type="button"
                    onClick={() => onSelectGameAnim(anim.id)}
                    className={`flex flex-col rounded-[4px] border px-2 py-1.5 text-left transition-colors ${
                      active
                        ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                        : 'border-[#262A32] bg-[#1D2026] text-[#B0B7C3] hover:border-[#3A404C] hover:text-white'
                    }`}
                  >
                    <span className="truncate text-[11px] font-medium">
                      {anim.label}
                    </span>
                    <span className="font-mono text-[9px] text-[#7F8794] tabular-nums">
                      {anim.category} · {anim.duration.toFixed(2)}s
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Procedural Secondary Physics Tuning */}
          <section className="space-y-2 border-t border-[#262A32] pt-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#C2C8D2]">Bio-Mech Spring Physics</span>
              <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                {Math.round(gameMuscleSim * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={gameMuscleSim}
              onChange={(e) => onGameMuscleSimChange(parseFloat(e.target.value))}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
            />
          </section>

          {/* Bake Procedural Action into Editable Keyframe Clip */}
          <section className="space-y-2 border-t border-[#262A32] pt-3">
            <p className="text-[11px] leading-relaxed text-[#8F96A3]">
              Sample this procedural game action into editable keyframes to customize joint angles, timing, and easing on the timeline.
            </p>
            <button
              type="button"
              onClick={() => onBakeGameAnim(gameAnimId)}
              className="flex w-full items-center justify-center gap-1.5 rounded-[4px] border border-[#3B82F6] bg-[#2563EB] px-3 py-2 text-[11px] font-medium text-white hover:bg-[#1D4ED8] transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Bake to Editable Keyframes
            </button>
          </section>
        </>
      )}
    </div>
  );
}
