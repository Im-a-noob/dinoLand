'use client';

import React from 'react';
import {
  CharacterAuditSnapshot,
  PipelineStageId,
  PrototypeAnimId,
  SmartMaterialConfig,
  SpeciesId,
  ViewportInspectMode,
} from '@/lib/dino/types';

export type ForgeTab = 'operators' | 'pipeline' | 'materials' | 'review';

export interface CharacterForgeModalProps {
  species: SpeciesId;
  skinId: string;
  currentBiome: string;
  unlockedSkins: string[];
  config: SmartMaterialConfig;
  audit: CharacterAuditSnapshot;
  prototypeAnim: PrototypeAnimId;
  onUpdateConfig: (patch: Partial<SmartMaterialConfig>) => void;
  onSetPrototypeAnim: (anim: PrototypeAnimId) => void;
  onSelectSpecies: (species: SpeciesId) => void;
  onSelectSkin: (skinId: string) => void;
  onClose: () => void;
}

export const PIPELINE_STAGES: {
  id: PipelineStageId;
  step: string;
  label: string;
  summary: string;
}[] = [
  {
    id: 'blockout',
    step: '01',
    label: 'Blockout',
    summary:
      'Rough sculptural massing for proportion checks before plating or surface weathering.',
  },
  {
    id: 'silhouette',
    step: '02',
    label: 'Silhouette',
    summary:
      'Strategic subtraction & anatomical rhythm to sharpen iconic readable contours.',
  },
  {
    id: 'final',
    step: '03',
    label: 'Final',
    summary:
      'Locked sculpt with VDM armor plating, slash erosion, and baked smart PBR materials.',
  },
];

export const INSPECT_MODES: {
  id: ViewportInspectMode;
  label: string;
  hint: string;
}[] = [
  { id: 'final', label: 'Final PBR', hint: 'Lit smart materials + micro-erosion' },
  {
    id: 'silhouette',
    label: 'Silhouette',
    hint: 'Flat ink contour readability check',
  },
  { id: 'clay_ao', label: 'Clay + AO', hint: 'ZBrush clay & baked cavity occlusion' },
  { id: 'biomech', label: 'Bio-Mech', hint: 'X-ray carapace + skeletal tendons' },
];

export const PROTOTYPE_MOTIONS: { id: PrototypeAnimId; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'sprint', label: 'Sprint' },
  { id: 'combo', label: 'Combo' },
  { id: 'heavy', label: 'Heavy' },
  { id: 'roar', label: 'Roar' },
  { id: 'leap', label: 'Leap' },
];

export interface ReviewNote {
  id: string;
  status: 'aligned' | 'action';
  headline: string;
  rationale: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function ToggleRow({
  icon,
  title,
  detail,
  enabled,
  onToggle,
}: {
  icon: React.ReactNode;
  title: string;
  detail: string;
  enabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`flex w-full items-center justify-between gap-3 rounded-[3px] border px-3 py-2 text-left transition-colors ${
        enabled
          ? 'border-[#E5B869]/75 bg-[#231912]'
          : 'border-[#7A5E3D]/30 bg-[#140E0C] hover:border-[#B58C52]/55'
      }`}
    >
      <div className="flex items-start gap-2 min-w-0">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div className="min-w-0">
          <div className="font-display text-xs font-bold text-[#F5E6CC]">
            {title}
          </div>
          <div className="mt-0.5 text-[11px] leading-snug text-[#B39F86]">
            {detail}
          </div>
        </div>
      </div>
      <span
        className={`shrink-0 rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-semibold ${
          enabled
            ? 'border-[#E5B869] bg-[#B45309]/40 text-[#FEF3C7]'
            : 'border-[#6E5336]/50 bg-[#1A130F] text-[#9A8872]'
        }`}
      >
        {enabled ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}

export function MaterialSlider({
  label,
  value,
  onChange,
  swatchHex,
  icon,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  swatchHex?: string;
  icon?: React.ReactNode;
}) {
  const safeVal = Number.isFinite(value) ? value : 0;
  const pct = Math.round(safeVal * 100);
  return (
    <div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 text-[#D3C3AB] min-w-0">
          {icon && <span className="shrink-0">{icon}</span>}
          {swatchHex && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-[#E5B869]/40"
              style={{ backgroundColor: swatchHex }}
            />
          )}
          <span className="truncate">{label}</span>
        </span>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#F5C16C]">
          {pct}%
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={pct}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded-[2px] bg-[#241914] accent-[#E5B869]"
      />
    </div>
  );
}

export function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[3px] border border-[#8E6D43]/30 bg-[#140E0C] px-3 py-2">
      <div className="text-[10px] text-[#A8967E]">{label}</div>
      <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#F5E6CC]">
        {value}
      </div>
    </div>
  );
}
