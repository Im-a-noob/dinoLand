'use client';

import React from 'react';
import { Box, Eye, Layers, Scissors, Sparkles, Sun, Waves } from 'lucide-react';
import {
  CharacterAuditSnapshot,
  SmartMaterialConfig,
  VOXEL_OPERATOR_PRESET_LIST,
  VoxelOperatorPresetDefinition,
} from '@/lib/dino/types';
import { MaterialSlider } from './ForgeControls';

export function ForgeOperatorsTab({
  config,
  audit,
  onUpdateConfig,
}: {
  config: SmartMaterialConfig;
  audit: CharacterAuditSnapshot;
  onUpdateConfig: (patch: Partial<SmartMaterialConfig>) => void;
}) {
  const activeSurfaceMode =
    config.surfaceMode ??
    (config.voxelPreset === 'sculpted_3d'
      ? 'sculpted_3d'
      : config.voxelPreset === 'smooth_skin'
        ? 'smooth_skin'
        : 'voxel');

  return (
          <>
            {/* 0. 3D Dinosaur Model Mode Switcher */}
            <section>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-display font-bold tracking-wide text-[#EED9B7]">
                  <Sparkles className="h-3.5 w-3.5 text-[#F5C16C]" />
                  3D Dinosaur Mesh Architecture
                </span>
                <span className="font-mono text-[10px] tabular-nums text-[#B8A68E]">
                  {audit.activeVoxels}{' '}
                  {activeSurfaceMode === 'sculpted_3d' ? 'tris' : 'voxels'}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      surfaceMode: 'sculpted_3d',
                      voxelPreset: 'sculpted_3d',
                      bevelAmount: 0,
                      taubinSmooth: 0.75,
                      terraceLock: 0,
                      smoothNormals: 1.0,
                      rimLightStrength: 0.56,
                      outlineCrispness: 0.0,
                    })
                  }
                  className={`rounded-[3px] border px-2.5 py-2 text-left transition-colors ${
                    activeSurfaceMode === 'sculpted_3d'
                      ? 'border-[#E5B869] bg-gradient-to-b from-[#2B1D16] to-[#1A110D] text-[#FFF3DB]'
                      : 'border-[#7A5E3D]/35 bg-[#140E0C] text-[#C2B097] hover:border-[#B58C52]/60'
                  }`}
                >
                  <div className="font-display text-xs font-bold">
                    Sculpted 3D Mesh
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#B8A68E]">
                    Code-Built · 512px PBR Skin
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({
                      surfaceMode: 'voxel',
                      voxelPreset: 'pure_voxel',
                      bevelAmount: 0,
                      taubinSmooth: 0,
                      terraceLock: 1,
                      smoothNormals: 0,
                      rimLightStrength: 0.38,
                      outlineCrispness: 0.1,
                    })
                  }
                  className={`rounded-[3px] border px-2.5 py-2 text-left transition-colors ${
                    activeSurfaceMode === 'voxel'
                      ? 'border-[#E5B869] bg-gradient-to-b from-[#2B1D16] to-[#1A110D] text-[#FFF3DB]'
                      : 'border-[#7A5E3D]/35 bg-[#140E0C] text-[#C2B097] hover:border-[#B58C52]/60'
                  }`}
                >
                  <div className="font-display text-xs font-bold">
                    Cubic Voxel Blocks
                  </div>
                  <div className="mt-0.5 text-[10px] text-[#B8A68E]">
                    1:1:1 Cubes · Retro Mode
                  </div>
                </button>
              </div>
            </section>

            {/* 1. One-Click 3D Mesh & Modifier Presets */}
            <section className="border-t border-[#9A7544]/25 pt-3.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-display font-bold tracking-wide text-[#EED9B7]">
                  <Box className="h-3.5 w-3.5 text-[#F5C16C]" />
                  3D Model &amp; Surface Presets
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#A8967E]">
                Default sculpted 3D anatomy uses procedural 512px scale, normal,
                and roughness maps. Optional voxel modes remain available below.
              </p>

              <div className="mt-2.5 space-y-1.5">
                {VOXEL_OPERATOR_PRESET_LIST.map(
                  (preset: VoxelOperatorPresetDefinition) => {
                    const isExact =
                      preset.surfaceMode === 'sculpted_3d'
                        ? activeSurfaceMode === 'sculpted_3d'
                        : activeSurfaceMode === preset.surfaceMode &&
                          Math.abs(config.bevelAmount - preset.bevelAmount) < 0.03 &&
                          Math.abs(config.taubinSmooth - preset.taubinSmooth) < 0.03 &&
                          Math.abs(config.terraceLock - preset.terraceLock) < 0.03 &&
                          Math.abs(config.smoothNormals - preset.smoothNormals) < 0.03 &&
                          Math.abs(config.rimLightStrength - preset.rimLightStrength) < 0.03 &&
                          Math.abs(config.outlineCrispness - preset.outlineCrispness) < 0.03;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          onUpdateConfig({
                            surfaceMode: preset.surfaceMode,
                            voxelPreset: preset.id,
                            bevelAmount: preset.bevelAmount,
                            taubinSmooth: preset.taubinSmooth,
                            terraceLock: preset.terraceLock,
                            smoothNormals: preset.smoothNormals,
                            rimLightStrength: preset.rimLightStrength,
                            outlineCrispness: preset.outlineCrispness,
                            inspectMode:
                              config.inspectMode === 'silhouette'
                                ? 'final'
                                : config.inspectMode,
                          })
                        }
                        className={`w-full rounded-[3px] border px-2.5 py-2 text-left transition-colors ${
                          isExact
                            ? 'border-[#E5B869] bg-gradient-to-b from-[#2B1D16] to-[#1A110D]'
                            : 'border-[#7A5E3D]/35 bg-[#140E0C] hover:border-[#B58C52]/65'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-xs font-bold text-[#F5E6CC]">
                            {preset.name}
                          </span>
                          <span className="font-mono text-[10px] tabular-nums text-[#B8A68E]">
                            {preset.surfaceMode === 'sculpted_3d'
                              ? 'Procedural 3D PBR'
                              : preset.surfaceMode === 'smooth_skin'
                                ? `Skin · Sm ${Math.round(preset.taubinSmooth * 100)}%`
                                : `Bev ${Math.round(preset.bevelAmount * 100)}% · Sm ${Math.round(preset.taubinSmooth * 100)}%`}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] leading-snug text-[#BCA990]">
                          {preset.tagline}
                        </p>
                      </button>
                    );
                  },
                )}
              </div>
            </section>

            {/* 2. Live 3D Geometry & Shading Operator Stack */}
            <section className="space-y-3 border-t border-[#9A7544]/25 pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold tracking-wide text-[#EED9B7]">
                  Live 3D Operator Stack
                </span>
                <span className="font-mono text-[10px] text-[#9A8872]">
                  Watertight PBR
                </span>
              </div>

              <MaterialSlider
                label="3D Micro-Bevel / Chamfer"
                icon={<Box className="h-3 w-3 text-[#F5C16C]" />}
                value={config.bevelAmount}
                onChange={(v) => onUpdateConfig({ bevelAmount: v })}
              />
              <MaterialSlider
                label="Taubin Volume-Preserving Smooth"
                icon={<Waves className="h-3 w-3 text-[#38BDF8]" />}
                value={config.taubinSmooth}
                onChange={(v) => onUpdateConfig({ taubinSmooth: v })}
              />
              <MaterialSlider
                label="Voxel Y-Layer Lock"
                icon={<Layers className="h-3 w-3 text-[#E5B869]" />}
                value={config.terraceLock}
                onChange={(v) => onUpdateConfig({ terraceLock: v })}
              />
              <MaterialSlider
                label="Weighted Organic Smooth Normals"
                icon={<Sparkles className="h-3 w-3 text-[#FDE68A]" />}
                value={config.smoothNormals}
                onChange={(v) => onUpdateConfig({ smoothNormals: v })}
              />

              <div className="d3-brass-rule" />

              <MaterialSlider
                label="Fresnel Rim-Backlight & Warm SSS"
                icon={<Sun className="h-3 w-3 text-[#F59E0B]" />}
                value={config.rimLightStrength}
                onChange={(v) => onUpdateConfig({ rimLightStrength: v })}
              />
              <MaterialSlider
                label="Pixel-Art Ink Edge Outline"
                icon={<Scissors className="h-3 w-3 text-[#C2B097]" />}
                value={config.outlineCrispness}
                onChange={(v) => onUpdateConfig({ outlineCrispness: v })}
              />
            </section>

            {/* 3. Quick Surface Inspection Switcher */}
            <section className="border-t border-[#9A7544]/25 pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-display font-bold tracking-wide text-[#EED9B7]">
                  <Eye className="h-3.5 w-3.5 text-[#F5C16C]" />
                  Inspect Bevel &amp; Corner AO
                </span>
                <span className="font-mono text-[10px] tabular-nums text-[#A8967E]">
                  AO {audit.avgCavityAo}%
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['final', 'Final PBR'],
                    ['clay_ao', 'Clay + AO'],
                    ['silhouette', 'Silhouette'],
                  ] as const
                ).map(([modeId, label]) => {
                  const active = config.inspectMode === modeId;
                  return (
                    <button
                      key={modeId}
                      type="button"
                      onClick={() => onUpdateConfig({ inspectMode: modeId })}
                      className={`rounded-[3px] border px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#E5B869] bg-[#2B1D16] text-[#FFF3DB]'
                          : 'border-[#7A5E3D]/35 bg-[#140E0C] text-[#C2B097] hover:border-[#B58C52]/60 hover:text-[#F5E6CC]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </section>
          </>
  );
}
