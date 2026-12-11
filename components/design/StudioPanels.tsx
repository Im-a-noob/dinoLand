'use client';

import React from 'react';
import {
  ANATOMY_SLIDER_SPECS,
  AnatomyTuningParams,
} from '@/lib/dino/model/anatomyTuning';
import {
  MATERIAL_SLIDER_SPECS,
  MaterialTuningParams,
} from '@/lib/dino/model/materialTuning';
import {
  STUDIO_LIGHTING_PRESETS,
  StudioLightingPresetId,
} from '@/lib/dino/studio/hdrEnvironments';
import {
  MaterialChannelKey,
  StudioChannelsState,
  StudioDofState,
  StudioLightingState,
  StudioPartSummary,
  StudioPoseState,
} from '@/lib/dino/studio/StudioViewportController';
import { RotateCcw } from 'lucide-react';

interface StudioSculptPanelProps {
  isDinoSpecies: boolean;
  tuning: AnatomyTuningParams;
  onChangeTuning: (patch: Partial<AnatomyTuningParams>) => void;
  onResetTuning: () => void;
  pose: StudioPoseState;
  onChangePose: (patch: Partial<StudioPoseState>) => void;
  parts: StudioPartSummary[];
  selectedInstanceId: string | null;
  onSelectPart: (id: string | null) => void;
}

export function StudioSculptPanel({
  isDinoSpecies,
  tuning,
  onChangeTuning,
  onResetTuning,
  pose,
  onChangePose,
  parts,
  selectedInstanceId,
  onSelectPart,
}: StudioSculptPanelProps) {
  const groups = ['Head & Jaws', 'Body & Limbs', 'Signature Detail'] as const;

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
      {isDinoSpecies ? (
        <>
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-300">
              Parametric Anatomy &amp; Mesh Detail
            </span>
            <button
              type="button"
              onClick={onResetTuning}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-[10px] font-semibold"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>

          {/* Subdivision Tier */}
          <div className="rounded-lg border border-stone-800 bg-stone-900/50 p-2.5 space-y-1.5">
            <span className="block text-[10px] uppercase tracking-wider text-stone-400">
              Loft Subdivision Quality
            </span>
            <div className="grid grid-cols-3 gap-1">
              {([1, 2, 3] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() => onChangeTuning({ subdivisionDetail: tier })}
                  className={`py-1 rounded text-[10px] font-mono font-bold transition-colors ${
                    tuning.subdivisionDetail === tier
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-stone-950 text-stone-400 border border-stone-800 hover:text-stone-200'
                  }`}
                >
                  {tier === 1 ? '1 · Fast' : tier === 2 ? '2 · Balanced' : '3 · Sculpt'}
                </button>
              ))}
            </div>
          </div>

          {groups.map((grp) => (
            <div
              key={grp}
              className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-2.5"
            >
              <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                {grp}
              </span>
              {ANATOMY_SLIDER_SPECS.filter((s) => s.group === grp).map((s) => (
                <div key={s.key} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-stone-300">{s.label}</span>
                    <span className="font-mono tabular-nums text-amber-300">
                      {tuning[s.key].toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    step={s.step}
                    value={tuning[s.key]}
                    onChange={(e) =>
                      onChangeTuning({ [s.key]: parseFloat(e.target.value) })
                    }
                    className="w-full accent-amber-500 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
                  />
                </div>
              ))}
            </div>
          ))}

          {/* Quick Static Pose Rigging Test */}
          <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-2.5">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-sky-300">
              Live Rigging &amp; Cheek/Joint Deformation Test
            </span>
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-stone-300">Jaw Open (Mandible Hinge)</span>
                <span className="font-mono tabular-nums text-sky-300">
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
                  onChangePose({ jawOpen: parseFloat(e.target.value) })
                }
                className="w-full accent-sky-400 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-stone-300">Tail S-Wave Swing</span>
                <span className="font-mono tabular-nums text-sky-300">
                  {pose.tailSwing.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={pose.tailSwing}
                onChange={(e) =>
                  onChangePose({ tailSwing: parseFloat(e.target.value) })
                }
                className="w-full accent-sky-400 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[11px]">
                <span className="text-stone-300">Limb / Wing Flex</span>
                <span className="font-mono tabular-nums text-sky-300">
                  {pose.limbFlex.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={-1}
                max={1}
                step={0.02}
                value={pose.limbFlex}
                onChange={(e) =>
                  onChangePose({ limbFlex: parseFloat(e.target.value) })
                }
                className="w-full accent-sky-400 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
              />
            </div>
          </div>
        </>
      ) : (
        <div className="rounded-lg border border-stone-800 bg-stone-900/50 p-3 space-y-2">
          <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
            Mesh Layers ({parts.length})
          </span>
          <div className="space-y-1">
            {parts.map((p) => (
              <button
                key={p.instanceId}
                type="button"
                onClick={() =>
                  onSelectPart(
                    selectedInstanceId === p.instanceId ? null : p.instanceId,
                  )
                }
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs border transition-colors ${
                  selectedInstanceId === p.instanceId
                    ? 'bg-sky-500/20 border-sky-500/40 text-sky-200'
                    : 'bg-stone-950 border-stone-800 text-stone-300 hover:bg-stone-800/60'
                }`}
              >
                <span className="truncate">{p.label}</span>
                <span className="font-mono tabular-nums text-[10px] text-stone-400">
                  {p.triangles.toLocaleString()} tris
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface StudioMaterialPanelProps {
  materialTuning: MaterialTuningParams;
  onChangeMaterialTuning: (patch: Partial<MaterialTuningParams>) => void;
  onResetMaterialTuning: () => void;
  channels: StudioChannelsState;
  onChangeChannels: (patch: Partial<StudioChannelsState>) => void;
  lighting: StudioLightingState;
  onChangeLighting: (patch: Partial<StudioLightingState>) => void;
  dof: StudioDofState;
  onChangeDof: (patch: Partial<StudioDofState>) => void;
}

export function StudioMaterialPanel({
  materialTuning,
  onChangeMaterialTuning,
  onResetMaterialTuning,
  channels,
  onChangeChannels,
  lighting,
  onChangeLighting,
  dof,
  onChangeDof,
}: StudioMaterialPanelProps) {
  const channelKeys: Array<{ key: MaterialChannelKey; label: string }> = [
    { key: 'skin', label: 'Unified Skin' },
    { key: 'bone', label: 'Keratin & Teeth' },
    { key: 'membrane', label: 'Sail / Wing' },
    { key: 'eye', label: 'Eyes' },
    { key: 'mouth', label: 'Mouth Cavity' },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
      {/* Visibility Channels */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-2">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-stone-300">
          Surface Channels
        </span>
        <div className="flex flex-wrap gap-1.5">
          {channelKeys.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => onChangeChannels({ [c.key]: !channels[c.key] })}
              className={`px-2 py-1 rounded text-[10px] font-semibold border transition-colors ${
                channels[c.key]
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                  : 'bg-stone-950 border-stone-800 text-stone-500'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {/* Live PBR Skin & SSS Tuning */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
            PBR Skin &amp; Subsurface Shader
          </span>
          <button
            type="button"
            onClick={onResetMaterialTuning}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-stone-800 hover:bg-stone-700 text-stone-300 text-[10px]"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        </div>

        {MATERIAL_SLIDER_SPECS.map((s) => (
          <div key={s.key} className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-stone-300">{s.label}</span>
              <span className="font-mono tabular-nums text-amber-300">
                {materialTuning[s.key].toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={materialTuning[s.key]}
              onChange={(e) =>
                onChangeMaterialTuning({ [s.key]: parseFloat(e.target.value) })
              }
              className="w-full accent-amber-500 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
            />
          </div>
        ))}
      </div>

      {/* Studio HDR Lighting */}
      <div className="rounded-lg border border-stone-800/90 bg-stone-900/50 p-3 space-y-2.5">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-sky-300">
          HDR Studio Lighting Rig
        </span>
        <select
          value={lighting.presetId}
          onChange={(e) =>
            onChangeLighting({
              presetId: e.target.value as StudioLightingPresetId,
            })
          }
          className="w-full rounded bg-stone-950 border border-stone-800 px-2.5 py-1.5 text-xs text-stone-200"
        >
          {Object.values(STUDIO_LIGHTING_PRESETS).map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>

        <div>
          <div className="flex justify-between text-[11px]">
            <span className="text-stone-300">Light Turntable Angle</span>
            <span className="font-mono tabular-nums text-sky-300">
              {lighting.lightRotationDeg}°
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={360}
            step={5}
            value={lighting.lightRotationDeg}
            onChange={(e) =>
              onChangeLighting({ lightRotationDeg: parseInt(e.target.value, 10) })
            }
            className="w-full accent-sky-400 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
          />
        </div>

        <div>
          <div className="flex justify-between text-[11px]">
            <span className="text-stone-300">Exposure</span>
            <span className="font-mono tabular-nums text-sky-300">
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
              onChangeLighting({ exposure: parseFloat(e.target.value) })
            }
            className="w-full accent-sky-400 h-1.5 bg-stone-800 rounded-lg cursor-pointer"
          />
        </div>

        <label className="flex items-center justify-between pt-1 text-xs text-stone-300 cursor-pointer">
          <span>Depth of Field (Bokeh)</span>
          <input
            type="checkbox"
            checked={dof.enabled}
            onChange={(e) => onChangeDof({ enabled: e.target.checked })}
            className="accent-sky-400"
          />
        </label>
      </div>
    </div>
  );
}
