'use client';

import React, { useState } from 'react';
import {
  Box,
  Check,
  Crosshair,
  Droplets,
  Eye,
  EyeOff,
  Film,
  Layers,
  RotateCcw,
  Save,
  Scan,
  ShieldCheck,
  Sliders,
  Sun,
} from 'lucide-react';
import {
  SKIN_CATALOG,
  SPECIES_CATALOG,
  SPECIES_LIST,
  SpeciesId,
} from '@/lib/dino/types';
import {
  ANATOMY_SLIDER_SPECS,
  AnatomyTuningParams,
  isDefaultAnatomyTuning,
} from '@/lib/dino/model/anatomyTuning';
import {
  isDefaultSpeciesMaterialTuning,
  MATERIAL_FINISH_PRESETS,
  MATERIAL_SLIDER_SPECS,
  MaterialTuningParams,
} from '@/lib/dino/model/materialTuning';
import {
  STUDIO_LIGHTING_PRESET_LIST,
  STUDIO_LIGHTING_PRESETS,
  StudioLightingPresetId,
} from '@/lib/dino/studio/hdrEnvironments';
import type {
  MaterialChannelKey,
  StudioChannelsState,
  StudioDofState,
  StudioLightingState,
  StudioOverlaysState,
  StudioPoseState,
  StudioShadingMode,
  StudioTelemetry,
} from '@/lib/dino/studio/StudioViewportController';
import {
  ALL_INSPECTOR_TARGETS,
  BOTANICAL_AND_LITHIC_TARGETS,
} from '@/lib/dino/inspector/registry';

export type StudioInspectorTab =
  | 'parts'
  | 'sculpt'
  | 'material'
  | 'animation'
  | 'bridge'
  | 'qa_mcp'
  | 'display';

interface StudioInspectorProps {
  activeTab: StudioInspectorTab;
  onTabChange: (tab: StudioInspectorTab) => void;
  species: SpeciesId;
  onSpeciesChange: (species: SpeciesId) => void;
  activeTargetId: string;
  activeVariant: string;
  onTargetAndVariantChange: (targetId: string, variant?: string) => void;
  onApplyNamedCameraPreset?: (presetId: string) => void;
  skinId: string;
  onSkinChange: (skinId: string) => void;
  telemetry: StudioTelemetry | null;
  selectedInstanceId: string | null;
  onSelectPart: (instanceId: string | null, frame?: boolean) => void;
  tuning: AnatomyTuningParams;
  onTuningChange: (next: AnatomyTuningParams) => void;
  onSaveTuning: () => void;
  onResetTuning: () => void;
  savedNotice: boolean;
  materialTuning: MaterialTuningParams;
  onMaterialTuningChange: (next: MaterialTuningParams) => void;
  onSaveMaterial: () => void;
  onResetMaterial: () => void;
  materialSavedNotice: boolean;
  lighting: StudioLightingState;
  onLightingChange: (next: StudioLightingState) => void;
  shadingMode: StudioShadingMode;
  onShadingModeChange: (mode: StudioShadingMode) => void;
  channels: StudioChannelsState;
  onToggleChannel: (ch: MaterialChannelKey) => void;
  overlays: StudioOverlaysState;
  onToggleOverlay: (key: keyof StudioOverlaysState) => void;
  pose: StudioPoseState;
  onPoseChange: (next: StudioPoseState) => void;
  dof: StudioDofState;
  onDofChange: (next: StudioDofState) => void;
  animationTabContent?: React.ReactNode;
  bridgeTabContent?: React.ReactNode;
  qaMcpTabContent?: React.ReactNode;
}

const CHANNEL_META: { key: MaterialChannelKey; label: string; swatch: string }[] = [
  { key: 'skin', label: 'Skin & Scales', swatch: '#6B8E5E' },
  { key: 'bone', label: 'Teeth, Horns & Claws', swatch: '#DFD2B8' },
  { key: 'membrane', label: 'Sail, Frill & Wings', swatch: '#C96A42' },
  { key: 'eye', label: 'Eyes & Irises', swatch: '#F59E0B' },
  { key: 'mouth', label: 'Inner Mouth & Tongue', swatch: '#A64652' },
];

const SHADING_OPTIONS: { id: StudioShadingMode; label: string }[] = [
  { id: 'pbr', label: 'Final PBR' },
  { id: 'clay', label: 'Sculpt Clay' },
  { id: 'normals', label: 'Normals' },
  { id: 'silhouette', label: 'Silhouette' },
];

const OVERLAY_OPTIONS: { key: keyof StudioOverlaysState; label: string; accent: string }[] = [
  { key: 'wireframe', label: 'Wireframe Topology', accent: '#38BDF8' },
  { key: 'normals', label: 'Vertex Normal Needles', accent: '#22D3EE' },
  { key: 'pivots', label: 'Joint Pivot Axes (XYZ)', accent: '#F59E0B' },
  { key: 'bounds', label: 'Metric Bounding Box', accent: '#60A5FA' },
  { key: 'grid', label: 'Floor Metric Grid', accent: '#64748B' },
];

const SLIDER_GROUPS: ('Head & Jaws' | 'Body & Limbs' | 'Signature Detail')[] = [
  'Head & Jaws',
  'Body & Limbs',
  'Signature Detail',
];

const MATERIAL_SLIDER_GROUPS: (
  | 'Surface & Micro-Relief'
  | 'Physical Coatings'
  | 'Scattering & Backlight'
)[] = [
  'Surface & Micro-Relief',
  'Physical Coatings',
  'Scattering & Backlight',
];

function formatMaterialValue(
  val: number,
  format: 'percent' | 'signed_percent' | 'multiplier',
): string {
  if (format === 'multiplier') return `${val.toFixed(2)}×`;
  if (format === 'signed_percent') {
    const pct = Math.round(val * 100);
    return `${pct >= 0 ? '+' : ''}${pct}%`;
  }
  return `${Math.round(val * 100)}%`;
}

export default function StudioInspector({
  activeTab,
  onTabChange,
  species,
  onSpeciesChange,
  activeTargetId,
  activeVariant,
  onTargetAndVariantChange,
  onApplyNamedCameraPreset,
  skinId,
  onSkinChange,
  telemetry,
  selectedInstanceId,
  onSelectPart,
  tuning,
  onTuningChange,
  onSaveTuning,
  onResetTuning,
  savedNotice,
  materialTuning,
  onMaterialTuningChange,
  onSaveMaterial,
  onResetMaterial,
  materialSavedNotice,
  lighting,
  onLightingChange,
  shadingMode,
  onShadingModeChange,
  channels,
  onToggleChannel,
  overlays,
  onToggleOverlay,
  pose,
  onPoseChange,
  dof,
  onDofChange,
  animationTabContent,
  bridgeTabContent,
  qaMcpTabContent,
}: StudioInspectorProps) {
  const [registryFilter, setRegistryFilter] = useState<'fauna' | 'environment'>(
    () =>
      BOTANICAL_AND_LITHIC_TARGETS.some((t) => t.id === activeTargetId)
        ? 'environment'
        : 'fauna',
  );

  const currentTargetDef =
    ALL_INSPECTOR_TARGETS.find((t) => t.id === activeTargetId) ??
    ALL_INSPECTOR_TARGETS[0];

  const isDefaultAnatomy = isDefaultAnatomyTuning(tuning);
  const isDefaultMaterial = isDefaultSpeciesMaterialTuning(
    species,
    materialTuning,
  );

  const handleSelectHdrPreset = (presetId: StudioLightingPresetId) => {
    const spec = STUDIO_LIGHTING_PRESETS[presetId];
    onLightingChange({
      ...lighting,
      presetId,
      envIntensity: spec.defaultEnvIntensity,
      exposure: spec.defaultExposure,
    });
  };

  return (
    <aside className="flex h-full w-[352px] max-w-[90vw] flex-col border-r border-[#2C3038] bg-[#16181C] text-[#E6E9EF] select-none">
      {/* 7-Tab Studio Strip */}
      <div className="grid grid-cols-7 border-b border-[#2C3038] bg-[#121418]">
        {(
          [
            { id: 'parts', label: 'Target', icon: Layers },
            { id: 'sculpt', label: 'Sculpt', icon: Sliders },
            { id: 'material', label: 'Mat', icon: Droplets },
            { id: 'animation', label: 'Anim', icon: Film },
            { id: 'bridge', label: 'Bridge', icon: Scan },
            { id: 'qa_mcp', label: '7-Law', icon: ShieldCheck },
            { id: 'display', label: 'View', icon: Box },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 border-b-2 py-2 text-[10px] font-medium tracking-wide whitespace-nowrap transition-colors ${
                active
                  ? 'border-[#3B82F6] bg-[#16181C] text-[#F3F5F8]'
                  : 'border-transparent text-[#8F96A3] hover:text-[#CFD5DF]'
              }`}
            >
              <Icon className="h-3 w-3 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'bridge' && bridgeTabContent}
      {activeTab === 'qa_mcp' && qaMcpTabContent}

      {/* Tab Body */}
      {activeTab !== 'bridge' && activeTab !== 'qa_mcp' && (
        <div className="flex-1 overflow-y-auto px-3 py-3 space-y-4">
          {activeTab === 'parts' && (
            <>
              {/* Universal 3D Target Registry Mode Switcher */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                    Universal 3D Target Registry
                  </span>
                  <span className="font-mono text-[10px] text-[#6B7280] tabular-nums">
                    {ALL_INSPECTOR_TARGETS.length} targets
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1 rounded-[4px] bg-[#121418] p-1 border border-[#262A32]">
                  <button
                    type="button"
                    onClick={() => setRegistryFilter('fauna')}
                    className={`rounded-[3px] py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                      registryFilter === 'fauna'
                        ? 'bg-[#1D283A] text-[#93C5FD] border border-[#3B82F6]/50'
                        : 'text-[#8F96A3] hover:text-white'
                    }`}
                  >
                    Fauna (14 Dinos)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRegistryFilter('environment')}
                    className={`rounded-[3px] py-1 text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                      registryFilter === 'environment'
                        ? 'bg-[#1D283A] text-[#FCD34D] border border-[#F59E0B]/50'
                        : 'text-[#8F96A3] hover:text-white'
                    }`}
                  >
                    Wabi-Sabi &amp; Lithic (4)
                  </button>
                </div>

                {registryFilter === 'fauna' ? (
                  <div className="grid grid-cols-2 gap-1">
                    {SPECIES_LIST.map((def) => {
                      const active =
                        activeTargetId === def.id &&
                        Boolean(currentTargetDef.isDinoSpecies);
                      return (
                        <button
                          key={def.id}
                          type="button"
                          onClick={() => onSpeciesChange(def.id)}
                          className={`flex items-center justify-between rounded-[4px] border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                              : 'border-[#262A32] bg-[#1D2026] text-[#B0B7C3] hover:border-[#3A404C] hover:text-[#E6E9EF]'
                          }`}
                        >
                          <span className="truncate">{def.name}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {BOTANICAL_AND_LITHIC_TARGETS.map((target) => {
                      const active = activeTargetId === target.id;
                      return (
                        <button
                          key={target.id}
                          type="button"
                          onClick={() =>
                            onTargetAndVariantChange(
                              target.id,
                              target.variants[0]?.id,
                            )
                          }
                          className={`w-full rounded-[4px] border p-2 text-left transition-colors ${
                            active
                              ? 'border-[#F59E0B] bg-[#292116] text-[#FEF3C7]'
                              : 'border-[#262A32] bg-[#1D2026] text-[#C2C8D2] hover:border-[#3A404C]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-semibold">
                              {target.name}
                            </span>
                            <span className="font-mono text-[9px] uppercase text-[#F59E0B]">
                              {target.category}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[10px] text-[#8F96A3] line-clamp-2">
                            {target.description}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Multi-Variant Switcher (e.g. Kasuga vs Yukimi, Taki-gumi vs Gogan) */}
                {!currentTargetDef.isDinoSpecies &&
                  currentTargetDef.variants &&
                  currentTargetDef.variants.length > 1 && (
                    <div className="pt-1 space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                        Target Variant ({currentTargetDef.variants.length})
                      </span>
                      <div className="grid grid-cols-2 gap-1">
                        {currentTargetDef.variants.map((v) => {
                          const isVarActive = activeVariant === v.id;
                          return (
                            <button
                              key={v.id}
                              type="button"
                              onClick={() =>
                                onTargetAndVariantChange(
                                  currentTargetDef.id,
                                  v.id,
                                )
                              }
                              className={`rounded-[4px] border px-2 py-1 text-[10px] font-mono transition-colors ${
                                isVarActive
                                  ? 'border-[#F59E0B] bg-[#292116] text-[#FDE68A]'
                                  : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-white'
                              }`}
                            >
                              {v.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                {/* Target Camera Presets */}
                {!currentTargetDef.isDinoSpecies &&
                  onApplyNamedCameraPreset && (
                    <div className="pt-1 space-y-1">
                      <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                        Target Camera Bookmarks
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {(
                          [
                            { id: 'overview', name: 'Hero 3/4' },
                            { id: 'front', name: 'Front' },
                            { id: 'side', name: 'Side' },
                            { id: 'top', name: 'Top' },
                            { id: 'closeup', name: 'Macro Detail' },
                          ] as const
                        ).map((cam) => (
                          <button
                            key={cam.id}
                            type="button"
                            onClick={() => onApplyNamedCameraPreset(cam.id)}
                            className="rounded-[3px] border border-[#262A32] bg-[#1D2026] px-2 py-1 text-[10px] text-[#B0B7C3] hover:border-[#3B82F6] hover:text-white"
                          >
                            {cam.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
              </section>

            {/* Skin Palette Strip */}
            <section className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                  Skin Palette
                </span>
                <span className="text-[10px] text-[#8F96A3] truncate max-w-[140px]">
                  {SKIN_CATALOG.find((s) => s.id === skinId)?.name ?? 'Custom'}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {SKIN_CATALOG.map((pal) => {
                  const active = pal.id === skinId;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      title={pal.name}
                      onClick={() => onSkinChange(pal.id)}
                      className={`group flex h-6 items-center justify-center rounded-[3px] border p-0.5 transition-colors ${
                        active
                          ? 'border-[#3B82F6] bg-[#1D283A]'
                          : 'border-[#2C3038] bg-[#1D2026] hover:border-[#4B5262]'
                      }`}
                    >
                      <span
                        className="h-full w-full rounded-[2px]"
                        style={{
                          background: `linear-gradient(135deg, ${pal.primary} 0%, ${pal.primary} 55%, ${pal.accent} 55%, ${pal.accent} 100%)`,
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Anatomical Part Hierarchy */}
            <section className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                  Anatomy Hierarchy
                </span>
                <span className="font-mono text-[10px] text-[#6B7280] tabular-nums">
                  {telemetry ? `${telemetry.totalParts} parts` : '—'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => onSelectPart(null, true)}
                className={`flex w-full items-center justify-between rounded-[4px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  selectedInstanceId === null
                    ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                    : 'border-[#262A32] bg-[#1D2026] text-[#C2C8D2] hover:border-[#3A404C]'
                }`}
              >
                <span>Full Assembly</span>
                <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                  {telemetry ? `${telemetry.totalTriangles.toLocaleString()} △` : ''}
                </span>
              </button>

              <div className="space-y-1">
                {telemetry?.parts.map((part) => {
                  const selected = selectedInstanceId === part.instanceId;
                  return (
                    <div
                      key={part.instanceId}
                      className={`flex items-center rounded-[4px] border transition-colors ${
                        selected
                          ? 'border-[#3B82F6] bg-[#1D283A]'
                          : 'border-[#242830] bg-[#1B1E24] hover:border-[#383E4A]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectPart(part.instanceId, false)}
                        className="flex flex-1 items-center justify-between gap-2 px-2.5 py-1.5 text-left"
                      >
                        <span
                          className={`truncate text-[11px] ${
                            selected
                              ? 'font-medium text-[#F3F5F8]'
                              : 'text-[#C2C8D2]'
                          }`}
                        >
                          {part.label}
                        </span>
                        <span className="font-mono text-[10px] text-[#7F8794] tabular-nums shrink-0">
                          {part.triangles.toLocaleString()} △
                        </span>
                      </button>
                      <button
                        type="button"
                        title="Frame this part"
                        onClick={() => onSelectPart(part.instanceId, true)}
                        className="flex h-7 w-7 items-center justify-center border-l border-[#262A32] text-[#8F96A3] hover:text-[#60A5FA]"
                      >
                        <Crosshair className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}

        {activeTab === 'sculpt' && (
          <>
            {/* Subdivision Quality Tier */}
            <section className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                  Mesh Subdivision
                </span>
                <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                  {telemetry ? `${telemetry.totalTriangles.toLocaleString()} tris` : ''}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    { level: 1, label: 'Draft (1x)' },
                    { level: 2, label: 'Standard (2x)' },
                    { level: 3, label: 'Sculpt (3x)' },
                  ] as const
                ).map((opt) => {
                  const active = tuning.subdivisionDetail === opt.level;
                  return (
                    <button
                      key={opt.level}
                      type="button"
                      onClick={() =>
                        onTuningChange({ ...tuning, subdivisionDetail: opt.level })
                      }
                      className={`rounded-[4px] border py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                          : 'border-[#262A32] bg-[#1D2026] text-[#9AA1AE] hover:text-[#E6E9EF]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Grouped Parametric Proportions */}
            {SLIDER_GROUPS.map((groupName) => {
              const specs = ANATOMY_SLIDER_SPECS.filter(
                (s) => s.group === groupName,
              );
              return (
                <section
                  key={groupName}
                  className="space-y-2 border-t border-[#262A32] pt-3"
                >
                  <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                    {groupName}
                  </span>
                  <div className="space-y-2.5">
                    {specs.map((spec) => {
                      const val = tuning[spec.key];
                      const modified = Math.abs(val - 1) > 0.005;
                      return (
                        <div key={spec.key} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span
                              className={
                                modified ? 'text-[#93C5FD]' : 'text-[#C2C8D2]'
                              }
                            >
                              {spec.label}
                            </span>
                            <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                              {Math.round(val * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={spec.min}
                            max={spec.max}
                            step={spec.step}
                            value={val}
                            onChange={(e) =>
                              onTuningChange({
                                ...tuning,
                                [spec.key]: parseFloat(e.target.value),
                              })
                            }
                            className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                          />
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}

            {/* Save / Reset Actions */}
            <div className="flex items-center gap-1.5 border-t border-[#262A32] pt-3">
              <button
                type="button"
                onClick={onSaveTuning}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-[4px] border border-[#3B82F6] bg-[#2563EB] px-2.5 py-2 text-[11px] font-medium text-white whitespace-nowrap hover:bg-[#1D4ED8] transition-colors"
              >
                {savedNotice ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Saved to Game
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    Save to Game
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isDefaultAnatomy}
                onClick={onResetTuning}
                title="Reset to canonical proportions"
                className="flex items-center justify-center gap-1 rounded-[4px] border border-[#2C3038] bg-[#1D2026] px-2.5 py-2 text-[11px] font-medium text-[#B0B7C3] whitespace-nowrap hover:border-[#454C59] hover:text-white disabled:opacity-40 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </>
        )}

        {activeTab === 'material' && (
          <>
            {/* Procedural HDR Studio Lighting Presets */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                  <Sun className="h-3 w-3 text-[#F59E0B]" />
                  HDR Studio Lighting
                </span>
                <span className="font-mono text-[10px] text-[#7F8794]">
                  PMREM
                </span>
              </div>
              <div className="grid grid-cols-2 gap-1">
                {STUDIO_LIGHTING_PRESET_LIST.map((preset) => {
                  const active = lighting.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectHdrPreset(preset.id)}
                      className={`flex items-center gap-1.5 rounded-[4px] border px-2 py-1.5 text-left text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                          : 'border-[#262A32] bg-[#1D2026] text-[#A4ACB9] hover:border-[#3A404C] hover:text-[#E6E9EF]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-white/15"
                        style={{ backgroundColor: preset.swatch }}
                      />
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Live Light Rig Rotation, IBL Intensity & Exposure */}
              <div className="space-y-2 pt-1">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-[#C2C8D2]">Light Rig Rotation</span>
                    <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                      {Math.round(lighting.lightRotationDeg)}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={2}
                    value={lighting.lightRotationDeg}
                    onChange={(e) =>
                      onLightingChange({
                        ...lighting,
                        lightRotationDeg: parseFloat(e.target.value),
                      })
                    }
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#A4ACB9]">IBL Intensity</span>
                      <span className="font-mono text-[#8F96A3] tabular-nums">
                        {lighting.envIntensity.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={2.0}
                      step={0.05}
                      value={lighting.envIntensity}
                      onChange={(e) =>
                        onLightingChange({
                          ...lighting,
                          envIntensity: parseFloat(e.target.value),
                        })
                      }
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#A4ACB9]">Exposure</span>
                      <span className="font-mono text-[#8F96A3] tabular-nums">
                        {lighting.exposure.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.7}
                      max={1.6}
                      step={0.02}
                      value={lighting.exposure}
                      onChange={(e) =>
                        onLightingChange({
                          ...lighting,
                          exposure: parseFloat(e.target.value),
                        })
                      }
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* One-Click Material Finish Presets */}
            <section className="space-y-1.5 border-t border-[#262A32] pt-3">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                Material Finish Presets
              </span>
              <div className="grid grid-cols-2 gap-1">
                {MATERIAL_FINISH_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onMaterialTuningChange({ ...preset.params })}
                    className="flex items-center gap-1.5 rounded-[4px] border border-[#262A32] bg-[#1D2026] px-2 py-1.5 text-left text-[11px] font-medium text-[#C2C8D2] hover:border-[#3B82F6] hover:text-white transition-colors"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-white/15"
                      style={{ backgroundColor: preset.swatch }}
                    />
                    <span className="truncate">{preset.label}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Live Cinematic PBR Sliders */}
            {MATERIAL_SLIDER_GROUPS.map((groupName) => {
              const specs = MATERIAL_SLIDER_SPECS.filter(
                (s) => s.group === groupName,
              );
              return (
                <section
                  key={groupName}
                  className="space-y-2 border-t border-[#262A32] pt-3"
                >
                  <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                    {groupName}
                  </span>
                  <div className="space-y-2.5">
                    {specs.map((spec) => {
                      const val = materialTuning[spec.key];
                      return (
                        <div key={spec.key} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#C2C8D2]">{spec.label}</span>
                            <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                              {formatMaterialValue(val, spec.format)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={spec.min}
                            max={spec.max}
                            step={spec.step}
                            value={val}
                            onChange={(e) =>
                              onMaterialTuningChange({
                                ...materialTuning,
                                [spec.key]: parseFloat(e.target.value),
                              })
                            }
                            className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                          />
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}

            {/* Save / Reset Material Actions */}
            <div className="flex items-center gap-1.5 border-t border-[#262A32] pt-3">
              <button
                type="button"
                onClick={onSaveMaterial}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-[4px] border border-[#3B82F6] bg-[#2563EB] px-2.5 py-2 text-[11px] font-medium text-white whitespace-nowrap hover:bg-[#1D4ED8] transition-colors"
              >
                {materialSavedNotice ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Saved to Game
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    Save Material
                  </>
                )}
              </button>
              <button
                type="button"
                disabled={isDefaultMaterial}
                onClick={onResetMaterial}
                title="Reset material to species default"
                className="flex items-center justify-center gap-1 rounded-[4px] border border-[#2C3038] bg-[#1D2026] px-2.5 py-2 text-[11px] font-medium text-[#B0B7C3] whitespace-nowrap hover:border-[#454C59] hover:text-white disabled:opacity-40 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset
              </button>
            </div>
          </>
        )}

        {activeTab === 'animation' && animationTabContent}

        {activeTab === 'display' && (
          <>
            {/* Viewport Shading Modes */}
            <section className="space-y-1.5">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                Viewport Shading
              </span>
              <div className="grid grid-cols-2 gap-1">
                {SHADING_OPTIONS.map((opt) => {
                  const active = shadingMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onShadingModeChange(opt.id)}
                      className={`rounded-[4px] border px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                          : 'border-[#262A32] bg-[#1D2026] text-[#A4ACB9] hover:text-[#E6E9EF]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Camera Optics: Depth of Field (Bokeh) */}
            <section className="space-y-2 border-t border-[#262A32] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                  Depth of Field (Bokeh)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onDofChange({ ...dof, enabled: !dof.enabled })
                    }
                    className={`rounded-[3px] border px-2 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                      dof.enabled
                        ? 'border-[#3B82F6] bg-[#1D283A] text-[#93C5FD]'
                        : 'border-[#262A32] bg-[#1D2026] text-[#8F96A3] hover:text-white'
                    }`}
                  >
                    {dof.enabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    disabled={!dof.enabled}
                    onClick={() =>
                      onDofChange({ ...dof, autoFocus: !dof.autoFocus })
                    }
                    className={`rounded-[3px] border px-2 py-0.5 font-mono text-[10px] font-medium transition-colors disabled:opacity-40 ${
                      dof.autoFocus
                        ? 'border-[#38BDF8]/60 bg-[#162836] text-[#7DD3FC]'
                        : 'border-[#262A32] bg-[#1D2026] text-[#8F96A3] hover:text-white'
                    }`}
                  >
                    {dof.autoFocus ? 'Auto' : 'Manual'}
                  </button>
                </div>
              </div>

              {dof.enabled && (
                <div className="space-y-2 pt-0.5">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#C2C8D2]">Focus Distance</span>
                      <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                        {dof.focusDistance.toFixed(1)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={20}
                      step={0.2}
                      disabled={dof.autoFocus}
                      value={dof.focusDistance}
                      onChange={(e) =>
                        onDofChange({
                          ...dof,
                          focusDistance: parseFloat(e.target.value),
                        })
                      }
                      className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6] disabled:opacity-40"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-[#A4ACB9]">Aperture</span>
                        <span className="font-mono text-[#8F96A3] tabular-nums">
                          {(dof.aperture * 10000).toFixed(1)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={20}
                        step={0.5}
                        value={dof.aperture * 10000}
                        onChange={(e) =>
                          onDofChange({
                            ...dof,
                            aperture: parseFloat(e.target.value) / 10000,
                          })
                        }
                        className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                      />
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-[#A4ACB9]">Max Blur</span>
                        <span className="font-mono text-[#8F96A3] tabular-nums">
                          {(dof.maxBlur * 1000).toFixed(1)}‰
                        </span>
                      </div>
                      <input
                        type="range"
                        min={2}
                        max={22}
                        step={0.5}
                        value={dof.maxBlur * 1000}
                        onChange={(e) =>
                          onDofChange({
                            ...dof,
                            maxBlur: parseFloat(e.target.value) / 1000,
                          })
                        }
                        className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                      />
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Diagnostic Overlays */}
            <section className="space-y-1.5 border-t border-[#262A32] pt-3">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                Diagnostic Overlays
              </span>
              <div className="space-y-1">
                {OVERLAY_OPTIONS.map((opt) => {
                  const enabled = overlays[opt.key];
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => onToggleOverlay(opt.key)}
                      className={`flex w-full items-center justify-between rounded-[4px] border px-2.5 py-1.5 text-[11px] transition-colors ${
                        enabled
                          ? 'border-[#3B82F6]/60 bg-[#1B2330] text-[#F3F5F8]'
                          : 'border-[#242830] bg-[#1B1E24] text-[#9AA1AE] hover:text-[#E6E9EF]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-[2px]"
                          style={{
                            backgroundColor: enabled ? opt.accent : '#3F4552',
                          }}
                        />
                        {opt.label}
                      </span>
                      <span className="font-mono text-[10px] text-[#7F8794]">
                        {enabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Material Channels */}
            <section className="space-y-1.5 border-t border-[#262A32] pt-3">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                Material Channels
              </span>
              <div className="space-y-1">
                {CHANNEL_META.map((ch) => {
                  const visible = channels[ch.key];
                  return (
                    <button
                      key={ch.key}
                      type="button"
                      onClick={() => onToggleChannel(ch.key)}
                      className={`flex w-full items-center justify-between rounded-[4px] border px-2.5 py-1.5 text-[11px] transition-colors ${
                        visible
                          ? 'border-[#2A2F38] bg-[#1D2026] text-[#DCE1EA]'
                          : 'border-[#22252C] bg-[#16181C] text-[#6B7280]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-[2px] border border-white/15"
                          style={{
                            backgroundColor: visible ? ch.swatch : '#2C3038',
                          }}
                        />
                        {ch.label}
                      </span>
                      {visible ? (
                        <Eye className="h-3.5 w-3.5 text-[#8F96A3]" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5 text-[#525866]" />
                      )}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Rig Pose Articulation */}
            <section className="space-y-2.5 border-t border-[#262A32] pt-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[#8F96A3]">
                  Pose Articulation
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onPoseChange({
                      jawOpen: 0.14,
                      tailSwing: 0,
                      limbFlex: 0,
                      turntable: false,
                    })
                  }
                  className="text-[10px] text-[#8F96A3] hover:text-[#F3F5F8]"
                >
                  Zero Pose
                </button>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C2C8D2]">Jaw Open</span>
                  <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                    {Math.round(pose.jawOpen * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={pose.jawOpen}
                  onChange={(e) =>
                    onPoseChange({ ...pose, jawOpen: parseFloat(e.target.value) })
                  }
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C2C8D2]">Tail Swing</span>
                  <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                    {Math.round(pose.tailSwing * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.04}
                  value={pose.tailSwing}
                  onChange={(e) =>
                    onPoseChange({
                      ...pose,
                      tailSwing: parseFloat(e.target.value),
                    })
                  }
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#C2C8D2]">Limb / Wing Flex</span>
                  <span className="font-mono text-[10px] text-[#8F96A3] tabular-nums">
                    {Math.round(pose.limbFlex * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.04}
                  value={pose.limbFlex}
                  onChange={(e) =>
                    onPoseChange({ ...pose, limbFlex: parseFloat(e.target.value) })
                  }
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#262A32] accent-[#3B82F6]"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  onPoseChange({ ...pose, turntable: !pose.turntable })
                }
                className={`flex w-full items-center justify-between rounded-[4px] border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  pose.turntable
                    ? 'border-[#3B82F6] bg-[#1D283A] text-[#F3F5F8]'
                    : 'border-[#262A32] bg-[#1D2026] text-[#A4ACB9] hover:text-[#E6E9EF]'
                }`}
              >
                <span>Slow Studio Turntable</span>
                <span className="font-mono text-[10px]">
                  {pose.turntable ? 'ON' : 'OFF'}
                </span>
              </button>
            </section>
          </>
        )}
      </div>
      )}
    </aside>
  );
}
