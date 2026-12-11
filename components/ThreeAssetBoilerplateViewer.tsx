'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Camera,
  ChevronDown,
  ChevronUp,
  Layers,
  Palette,
  SlidersHorizontal,
} from 'lucide-react';
import {
  type BoilerplateCameraPreset,
  DinoThreeAssetBoilerplate,
  type ThreeBoilerplateStats,
} from '@/lib/dino/threeAssetBoilerplate';
import {
  type QualityTier,
  SKIN_CATALOG,
  SPECIES_CATALOG,
  type SpeciesId,
} from '@/lib/dino/types';

const SHOWCASE_SPECIES: SpeciesId[] = [
  'trex',
  'raptor',
  'triceratops',
  'spinosaurus',
  'stegosaurus',
  'parasaurolophus',
];

const SHOWCASE_SKINS = SKIN_CATALOG.filter((s) => s.packId === 'primal').slice(
  0,
  5,
);

const QUALITY_TIERS: Array<{ id: QualityTier; label: string }> = [
  { id: 'lite', label: 'Lite 0.25x' },
  { id: 'balanced', label: 'Balanced 0.5x' },
  { id: 'ultra', label: 'Ultra 1x' },
];

const CAMERA_VIEWS: Array<{ id: BoilerplateCameraPreset; label: string }> = [
  { id: 'hero', label: 'Hero' },
  { id: 'closeup', label: 'Close-Up' },
  { id: 'overview', label: 'Overview' },
];

const INITIAL_STATS: ThreeBoilerplateStats = {
  fps: 60,
  drawCalls: 0,
  triangles: 0,
  texturesInGpu: 0,
  geometriesInGpu: 0,
  anisotropy: 4,
  isSoftwareGl: false,
  qualityTier: 'balanced',
  textureScale: 0.5,
  species: 'trex',
  skinName: SHOWCASE_SKINS[0]?.name ?? 'Mossback Forest',
};

export default function ThreeAssetBoilerplateViewer({
  initialSpecies = 'trex',
  initialSkinId,
}: {
  initialSpecies?: SpeciesId;
  initialSkinId?: string;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DinoThreeAssetBoilerplate | null>(null);

  const [species, setSpecies] = useState<SpeciesId>(initialSpecies);
  const [skinId, setSkinId] = useState<string>(
    initialSkinId ?? SHOWCASE_SKINS[0]?.id ?? 'mossback',
  );
  const [quality, setQuality] = useState<QualityTier>('balanced');
  const [cameraPreset, setCameraPreset] =
    useState<BoilerplateCameraPreset>('hero');
  const [dockOpen, setDockOpen] = useState(true);
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [stats, setStats] = useState<ThreeBoilerplateStats>(INITIAL_STATS);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new DinoThreeAssetBoilerplate({
      container,
      initialSpecies,
      initialSkinId: initialSkinId ?? SHOWCASE_SKINS[0]?.id ?? 'mossback',
      initialQuality: 'balanced',
      onStats: (next) => setStats(next),
    });
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [initialSpecies, initialSkinId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSpecies = useCallback((id: SpeciesId) => {
    setSpecies(id);
    engineRef.current?.setSpecies(id);
  }, []);

  const handleSkin = useCallback((id: string) => {
    setSkinId(id);
    engineRef.current?.setSkin(id);
  }, []);

  const handleQuality = useCallback((tier: QualityTier) => {
    setQuality(tier);
    engineRef.current?.setQualityTier(tier);
  }, []);

  const handleCamera = useCallback((preset: BoilerplateCameraPreset) => {
    setCameraPreset(preset);
    engineRef.current?.focusCameraPreset(preset);
  }, []);

  const activeSpecies = SPECIES_CATALOG[species];

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#120D0B] text-[#EFE4D1] select-none">
      {/* Isolated WebGL Canvas Mount Container (never re-created on React UI updates) */}
      <div
        ref={mountRef}
        aria-label="Three.js 3D Asset Boilerplate WebGL Viewport"
        className="absolute inset-0"
      />

      {/* Minimal Top-Left Title & Return Link (Zero Viewport Obstruction) */}
      <header className="pointer-events-none absolute top-4 left-4 right-4 z-10 flex items-center justify-between gap-4">
        <div className="pointer-events-auto flex items-center gap-3 border border-[#8E6D43]/40 bg-[#120D0B]/92 px-3.5 py-2">
          <div>
            <h1 className="font-display text-sm font-bold tracking-wide text-[#F5E6CC] whitespace-nowrap">
              Three.js 3D Asset Boilerplate
            </h1>
            <p className="font-mono text-[11px] tabular-nums text-[#B8A58D] whitespace-nowrap">
              {activeSpecies.name} · {stats.fps} FPS · {stats.drawCalls} calls ·{' '}
              {stats.texturesInGpu} GPU textures
            </p>
          </div>
        </div>

        <Link
          href="/"
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-[3px] border border-[#A8814C]/60 bg-[#120D0B]/92 px-3.5 py-2 text-xs font-semibold text-[#F5D692] transition-colors hover:border-[#E5B869] hover:bg-[#1E1612] whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
          3D Island
        </Link>
      </header>

      {/* Unified Collapsible Bottom Control Dock (Zero Mid-Screen Side Clutter) */}
      <div className="pointer-events-none fixed bottom-5 left-1/2 z-20 flex w-[min(940px,94vw)] -translate-x-1/2 flex-col items-center">
        {/* Optional Expandable Texture Mapping Architecture Reference */}
        {dockOpen && pipelineOpen && (
          <div className="pointer-events-auto mb-2 w-full border border-[#8E6D43]/45 bg-[#120D0B]/96 p-3.5 text-xs text-[#D9C8B2]">
            <div className="mb-2 flex items-center justify-between border-b border-[#8E6D43]/25 pb-2">
              <span className="font-display text-xs font-bold tracking-wide text-[#F5D692]">
                Optimized WebGL Texture Mapping Pipeline
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#A8967E]">
                Scale {stats.textureScale}x · Anisotropy {stats.anisotropy}x ·{' '}
                {stats.triangles.toLocaleString()} tris
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-[11px] leading-relaxed">
              <div>
                <div className="font-semibold text-[#E5B869]">
                  1. Color Space Separation
                </div>
                <p className="text-[#B8A58D]">
                  Albedo maps use <code className="font-mono text-[#F5E6CC]">SRGBColorSpace</code>;
                  normal &amp; ORM data maps stay linear (<code className="font-mono text-[#F5E6CC]">NoColorSpace</code>).
                </p>
              </div>
              <div>
                <div className="font-semibold text-[#E5B869]">
                  2. ORM Channel Packing
                </div>
                <p className="text-[#B8A58D]">
                  One texture packs AO (R), Roughness (G), and Mask (B) into both{' '}
                  <code className="font-mono text-[#F5E6CC]">aoMap</code> and{' '}
                  <code className="font-mono text-[#F5E6CC]">roughnessMap</code>.
                </p>
              </div>
              <div>
                <div className="font-semibold text-[#E5B869]">
                  3. Shared Instanced Materials
                </div>
                <p className="text-[#B8A58D]">
                  44 sculpted rocks &amp; monoliths share 1 PBR material and 3 GPU textures via{' '}
                  <code className="font-mono text-[#F5E6CC]">InstancedMesh</code>.
                </p>
              </div>
              <div>
                <div className="font-semibold text-[#E5B869]">
                  4. Pre-Upload &amp; Mipmaps
                </div>
                <p className="text-[#B8A58D]">
                  Power-of-2 mipmaps, clamped anisotropy, and{' '}
                  <code className="font-mono text-[#F5E6CC]">initTexture()</code> prevent first-frame stalls.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Collapse / Expand Toggle Tab */}
        <button
          type="button"
          onClick={() => setDockOpen((open) => !open)}
          aria-expanded={dockOpen}
          className="pointer-events-auto inline-flex items-center gap-1.5 border border-b-0 border-[#8E6D43]/45 bg-[#120D0B]/95 px-3 py-1 text-[11px] font-medium text-[#E5B869] hover:text-[#FFF3DB] transition-colors whitespace-nowrap"
        >
          {dockOpen ? (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Hide Controls (H)
            </>
          ) : (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Show Controls (H)
            </>
          )}
        </button>

        {/* Main Horizontal Control Dock */}
        {dockOpen && (
          <div className="pointer-events-auto w-full border border-[#8E6D43]/45 bg-[#120D0B]/95 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2.5">
              {/* Species Selector */}
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] text-[#A8967E] mr-1 whitespace-nowrap">
                  <Layers className="h-3.5 w-3.5 text-[#E5B869]" />
                  Asset
                </span>
                {SHOWCASE_SPECIES.map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSpecies(id)}
                    className={`h-7 px-2.5 border text-xs font-medium transition-colors whitespace-nowrap ${
                      species === id
                        ? 'border-[#E5B869] bg-[#261B13] text-[#FFF3DB]'
                        : 'border-[#8E6D43]/30 bg-[#18110E] text-[#B8A58D] hover:border-[#8E6D43]/70 hover:text-[#EFE4D1]'
                    }`}
                  >
                    {SPECIES_CATALOG[id].name.split(' ')[0]}
                  </button>
                ))}
              </div>

              {/* Skin Swatches */}
              <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] text-[#A8967E] mr-0.5 whitespace-nowrap">
                  <Palette className="h-3.5 w-3.5 text-[#E5B869]" />
                  Skin
                </span>
                {SHOWCASE_SKINS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.name}
                    aria-label={`Select ${s.name} texture palette`}
                    onClick={() => handleSkin(s.id)}
                    className={`h-6 w-6 border transition-transform ${
                      skinId === s.id
                        ? 'border-[#F5D692] scale-110'
                        : 'border-[#8E6D43]/45 opacity-80 hover:opacity-100'
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${s.primary} 55%, ${s.accent} 55%)`,
                    }}
                  />
                ))}
              </div>

              {/* Texture Tier */}
              <div className="flex items-center gap-1">
                {QUALITY_TIERS.map((tier) => (
                  <button
                    key={tier.id}
                    type="button"
                    onClick={() => handleQuality(tier.id)}
                    className={`h-7 px-2 border font-mono text-[11px] transition-colors whitespace-nowrap ${
                      quality === tier.id
                        ? 'border-[#E5B869] bg-[#261B13] text-[#F5D692]'
                        : 'border-[#8E6D43]/30 bg-[#18110E] text-[#9E8E7A] hover:text-[#EFE4D1]'
                    }`}
                  >
                    {tier.label}
                  </button>
                ))}
              </div>

              {/* Camera Presets & Pipeline Info Toggle */}
              <div className="flex items-center gap-1">
                <Camera className="h-3.5 w-3.5 text-[#E5B869] mr-0.5 shrink-0" />
                {CAMERA_VIEWS.map((view) => (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => handleCamera(view.id)}
                    className={`h-7 px-2 border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      cameraPreset === view.id
                        ? 'border-[#E5B869] bg-[#261B13] text-[#FFF3DB]'
                        : 'border-[#8E6D43]/30 bg-[#18110E] text-[#B8A58D] hover:text-[#EFE4D1]'
                    }`}
                  >
                    {view.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setPipelineOpen((v) => !v)}
                  className={`ml-1 inline-flex h-7 items-center gap-1 border px-2.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    pipelineOpen
                      ? 'border-[#E5B869] bg-[#E5B869]/20 text-[#F5D692]'
                      : 'border-[#8E6D43]/40 bg-[#18110E] text-[#D9C8B2] hover:border-[#E5B869]'
                  }`}
                >
                  <SlidersHorizontal className="h-3 w-3 shrink-0" />
                  Texture Map
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
