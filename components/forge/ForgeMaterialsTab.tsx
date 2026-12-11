'use client';

import React, { useEffect, useRef } from 'react';
import { Compass, Droplets, Layers, Lock, Mountain, Sprout } from 'lucide-react';
import {
  BiomeSmartId,
  ECOLOGY_PRESET_LIST,
  ECOLOGY_PRESETS,
  EcologyPresetId,
  SKIN_CATALOG,
  SmartMaterialConfig,
  SPECIES_DEFAULT_ECOLOGY,
  SPECIES_LIST,
  SpeciesId,
} from '@/lib/dino/types';
import {
  BIOME_SMART_PROFILE_LIST,
  renderSmartMaterialPreview,
  resolveSmartMaterialLayers,
} from '@/lib/dino/smartMaterial';
import { MaterialSlider } from './ForgeControls';

export function ForgeMaterialsTab({
  species,
  skinId,
  currentBiome,
  unlockedSkins,
  config,
  onUpdateConfig,
  onSelectSpecies,
  onSelectSkin,
}: {
  species: SpeciesId;
  skinId: string;
  currentBiome: string;
  unlockedSkins: string[];
  config: SmartMaterialConfig;
  onUpdateConfig: (patch: Partial<SmartMaterialConfig>) => void;
  onSelectSpecies: (species: SpeciesId) => void;
  onSelectSkin: (skinId: string) => void;
}) {
  const albedoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const bumpCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const roughCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const naturalEcologyId = SPECIES_DEFAULT_ECOLOGY[species];
  const naturalEcology = ECOLOGY_PRESETS[naturalEcologyId];
  const activeSkin =
    SKIN_CATALOG.find((s) => s.id === skinId) ?? SKIN_CATALOG[0];
  const resolvedLayers = resolveSmartMaterialLayers(config, false);
  const activeBiomeProfile = resolvedLayers.profile;

  useEffect(() => {
    const cfgSlice = {
      activeBiome: config.activeBiome,
      ecologyPreset: config.ecologyPreset,
      dirtIntensity: config.dirtIntensity,
      mossIntensity: config.mossIntensity,
      erosionIntensity: config.erosionIntensity,
      pipelineStage: config.pipelineStage,
    };
    if (albedoCanvasRef.current) {
      renderSmartMaterialPreview(
        albedoCanvasRef.current,
        cfgSlice,
        activeSkin.primary,
        'albedo',
      );
    }
    if (bumpCanvasRef.current) {
      renderSmartMaterialPreview(
        bumpCanvasRef.current,
        cfgSlice,
        activeSkin.primary,
        'bump',
      );
    }
    if (roughCanvasRef.current) {
      renderSmartMaterialPreview(
        roughCanvasRef.current,
        cfgSlice,
        activeSkin.primary,
        'roughness',
      );
    }
  }, [
    config.activeBiome,
    config.ecologyPreset,
    config.dirtIntensity,
    config.mossIntensity,
    config.erosionIntensity,
    config.pipelineStage,
    activeSkin.primary,
  ]);

  return (
          <>
            {/* 1. Live Biome-Driven Procedural Layer Stack */}
            <section>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-display font-bold tracking-wide text-[#EED9B7]">
                  <Layers className="h-3.5 w-3.5 text-[#F5C16C]" />
                  Biome Smart Material Stack
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateConfig({ autoBiomeSync: !config.autoBiomeSync })
                  }
                  className={`rounded-[2px] border px-2 py-0.5 font-mono text-[10px] font-semibold transition-colors whitespace-nowrap ${
                    config.autoBiomeSync
                      ? 'border-[#4ADE80]/70 bg-[#122618] text-[#86EFAC]'
                      : 'border-[#7A5E3D]/45 bg-[#16100E] text-[#B8A68E] hover:text-[#F5E6CC]'
                  }`}
                >
                  {config.autoBiomeSync
                    ? `AUTO: ${currentBiome.toUpperCase()}`
                    : 'MANUAL LOCK'}
                </button>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#A8967E]">
                {activeBiomeProfile.description}
              </p>

              {/* Live Procedural PBR Channel Previews */}
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                <div className="overflow-hidden rounded-[3px] border border-[#8E6D43]/40 bg-[#120D0B]">
                  <canvas
                    ref={albedoCanvasRef}
                    width={96}
                    height={56}
                    className="block h-14 w-full"
                  />
                  <div className="flex items-center justify-between border-t border-[#8E6D43]/25 px-1.5 py-1 text-[10px] font-mono text-[#D6C5AD]">
                    <span>Albedo</span>
                    <span className="text-[#9A8872]">sRGB</span>
                  </div>
                </div>
                <div className="overflow-hidden rounded-[3px] border border-[#8E6D43]/40 bg-[#120D0B]">
                  <canvas
                    ref={bumpCanvasRef}
                    width={96}
                    height={56}
                    className="block h-14 w-full"
                  />
                  <div className="flex items-center justify-between border-t border-[#8E6D43]/25 px-1.5 py-1 text-[10px] font-mono text-[#D6C5AD]">
                    <span>Bump</span>
                    <span className="text-[#9A8872] uppercase">
                      {activeBiomeProfile.erosionPattern}
                    </span>
                  </div>
                </div>
                <div className="overflow-hidden rounded-[3px] border border-[#8E6D43]/40 bg-[#120D0B]">
                  <canvas
                    ref={roughCanvasRef}
                    width={96}
                    height={56}
                    className="block h-14 w-full"
                  />
                  <div className="flex items-center justify-between border-t border-[#8E6D43]/25 px-1.5 py-1 text-[10px] font-mono text-[#D6C5AD]">
                    <span>Rough</span>
                    <span className="text-[#9A8872]">
                      {resolvedLayers.roughness.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Audition Any Island Biome Recipe */}
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {BIOME_SMART_PROFILE_LIST.map((b) => {
                  const active = activeBiomeProfile.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          activeBiome: b.id as BiomeSmartId,
                          ecologyPreset: b.matchedEcology,
                          inspectMode:
                            config.inspectMode === 'silhouette'
                              ? 'final'
                              : config.inspectMode,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-[3px] border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#E5B869] bg-[#2B1D16] text-[#FDE68A]'
                          : 'border-[#7A5E3D]/35 bg-[#140E0C] text-[#C2B097] hover:border-[#B58C52]/60 hover:text-[#FFF3DB]'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-[2px] border border-black/40"
                        style={{ backgroundColor: b.mossHex }}
                      />
                      <span>{b.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 2. Dynamic Dirt, Moss & Erosion Layer Controls */}
            <section className="space-y-3 border-t border-[#9A7544]/25 pt-3.5">
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-bold tracking-wide text-[#EED9B7]">
                  Dynamic Procedural Texture Layers
                </span>
                <span className="font-mono text-[10px] text-[#9A8872]">
                  {activeBiomeProfile.shortTag}
                </span>
              </div>

              <MaterialSlider
                label={`Dirt Layer · ${activeBiomeProfile.dirtLabel}`}
                swatchHex={activeBiomeProfile.dirtHex}
                icon={<Droplets className="h-3 w-3 text-[#C8A36A]" />}
                value={config.dirtIntensity}
                onChange={(v) =>
                  onUpdateConfig({ dirtIntensity: v, dustIntensity: v })
                }
              />
              <MaterialSlider
                label={`Moss Layer · ${activeBiomeProfile.mossLabel}`}
                swatchHex={activeBiomeProfile.mossHex}
                icon={<Sprout className="h-3 w-3 text-[#76A352]" />}
                value={config.mossIntensity}
                onChange={(v) => onUpdateConfig({ mossIntensity: v })}
              />
              <MaterialSlider
                label={`Erosion Layer · ${activeBiomeProfile.erosionLabel}`}
                swatchHex={activeBiomeProfile.erosionEdgeHex}
                icon={<Mountain className="h-3 w-3 text-[#E5B869]" />}
                value={config.erosionIntensity}
                onChange={(v) => onUpdateConfig({ erosionIntensity: v })}
              />
              <div className="d3-brass-rule" />
              <MaterialSlider
                label="Curvature Edge Wear & Peeling"
                value={config.wearIntensity}
                onChange={(v) => onUpdateConfig({ wearIntensity: v })}
              />
              <MaterialSlider
                label="Baked Cavity Ambient Occlusion"
                value={config.aoStrength}
                onChange={(v) => onUpdateConfig({ aoStrength: v })}
              />
              <MaterialSlider
                label="Muscle, Ribcage & Spring Simulation"
                value={config.muscleSimIntensity}
                onChange={(v) => onUpdateConfig({ muscleSimIntensity: v })}
              />
            </section>

            {/* 3. Purpose-Driven Ecology Presets */}
            <section className="border-t border-[#9A7544]/25 pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-display font-bold tracking-wide text-[#EED9B7]">
                  <Compass className="h-3.5 w-3.5 text-[#F5C16C]" />
                  Purpose-Driven Ecology Presets
                </span>
                <span className="text-[11px] text-[#A8967E]">
                  Native: {naturalEcology.name}
                </span>
              </div>
              <div className="mt-2 space-y-1.5">
                {ECOLOGY_PRESET_LIST.map((preset) => {
                  const active = config.ecologyPreset === preset.id;
                  const isNative = preset.id === naturalEcologyId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          ecologyPreset: preset.id as EcologyPresetId,
                          inspectMode:
                            config.inspectMode === 'silhouette'
                              ? 'final'
                              : config.inspectMode,
                        })
                      }
                      className={`w-full rounded-[3px] border p-2.5 text-left transition-colors ${
                        active
                          ? 'border-[#E5B869] bg-[#261B15]'
                          : 'border-[#7A5E3D]/35 bg-[#140E0C] hover:border-[#B58C52]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-3.5 w-3.5 shrink-0 rounded-[2px] border border-[#E5B869]/50"
                            style={{ backgroundColor: preset.wearHex }}
                          />
                          <span className="truncate font-display text-xs font-bold text-[#F5E6CC]">
                            {preset.name}
                          </span>
                        </div>
                        <span className="shrink-0 text-[10px] font-mono text-[#B8A68E]">
                          {isNative
                            ? `Native · ${preset.habitatTag}`
                            : preset.habitatTag}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] leading-snug text-[#BCA990]">
                        {preset.rationale}
                      </p>
                      <div className="mt-1 text-[10px] font-mono tabular-nums text-[#9A8872]">
                        Rough {preset.roughness.toFixed(2)} · Metal{' '}
                        {preset.metalness.toFixed(2)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Quick Species & Scale Pattern Selector */}
            <section className="border-t border-[#9A7544]/25 pt-3.5">
              <div className="font-display text-xs font-bold tracking-wide text-[#EED9B7]">
                Test Material Across Species &amp; Palettes
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                {SPECIES_LIST.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    onClick={() => onSelectSpecies(sp.id)}
                    className={`rounded-[3px] border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      species === sp.id
                        ? 'border-[#E5B869] bg-[#2B1D16] text-[#FFF3DB]'
                        : 'border-[#7A5E3D]/35 bg-[#140E0C] text-[#C2B097] hover:text-[#FFF3DB]'
                    }`}
                  >
                    {sp.name.split(' ')[0]}
                  </button>
                ))}
              </div>
              <div className="mt-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#7DD3FC]">
                    Marvel Multiverse Suits (3D Gadgets)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SKIN_CATALOG.filter((s) => s.packId === 'marvel_heroes').map(
                      (sk) => {
                        const isUnlocked = unlockedSkins.includes(sk.id);
                        const isActive = skinId === sk.id;
                        return (
                          <button
                            key={sk.id}
                            type="button"
                            onClick={() => onSelectSkin(sk.id)}
                            title={
                              isUnlocked
                                ? `${sk.name} · ${sk.heroGadgetLabel ?? ''}`
                                : `${sk.name} (${sk.costDna} DNA)`
                            }
                            className={`flex h-6 w-6 items-center justify-center overflow-hidden rounded-full border-2 transition-transform hover:scale-110 ${
                              isActive
                                ? 'border-[#38BDF8] scale-110 shadow-[0_0_8px_rgba(56,189,248,0.65)]'
                                : 'border-[#2E2218]'
                            }`}
                            style={{
                              background: `linear-gradient(135deg, ${sk.primary} 52%, ${sk.secondary} 52%, ${sk.accent} 95%)`,
                            }}
                          >
                            {!isUnlocked && (
                              <Lock className="h-2.5 w-2.5 text-[#F5E6CC]" />
                            )}
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#A8967E]">
                    Primal Scale Palettes
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SKIN_CATALOG.filter((s) => s.packId === 'primal').map(
                      (sk) => {
                        const isUnlocked = unlockedSkins.includes(sk.id);
                        const isActive = skinId === sk.id;
                        return (
                          <button
                            key={sk.id}
                            type="button"
                            onClick={() => onSelectSkin(sk.id)}
                            title={
                              isUnlocked
                                ? sk.name
                                : `${sk.name} (${sk.costDna} DNA)`
                            }
                            className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition-transform hover:scale-110 ${
                              isActive
                                ? 'border-[#F5C16C] scale-110'
                                : 'border-[#2E2218]'
                            }`}
                            style={{ backgroundColor: sk.primary }}
                          >
                            {!isUnlocked && (
                              <Lock className="h-2.5 w-2.5 text-[#F5E6CC]" />
                            )}
                          </button>
                        );
                      },
                    )}
                  </div>
                </div>
              </div>
            </section>
          </>
  );
}
