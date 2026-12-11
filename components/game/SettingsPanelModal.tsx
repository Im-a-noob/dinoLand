'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Award,
  Bone,
  Camera,
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Hammer,
  Home,
  Lock,
  Map as MapIcon,
  Palette,
  RefreshCw,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { DinoSimEngine } from '@/lib/dino/engine';
import type { IslandExportTarget, IslandPresetId } from '@/lib/dino/terrain';
import {
  BiomeZoneId,
  HudSnapshot,
  PhysicsIkConfig,
  QualityTier,
  QUEST_CATALOG,
  SKIN_CATALOG,
  SkinPackId,
  SkinPalette,
  SPECIES_LIST,
  SpeciesConfig,
  SpeciesId,
  TextureScale,
} from '@/lib/dino/types';
import { ActiveDrawer, formatKb, SettingsTab } from './gameUiTypes';

const SETTINGS_TABS: Array<{
  id: SettingsTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'general', label: 'General', icon: SlidersHorizontal },
  { id: 'graphics', label: 'Graphics', icon: Gauge },
  { id: 'wardrobe', label: 'Wardrobe', icon: Palette },
  { id: 'bounties', label: 'Bounties', icon: Award },
  { id: 'studios', label: 'Studios', icon: Sparkles },
];

const MOBA_KEYBIND_REFERENCE: Array<[string, string]> = [
  ['Right-Click / Arrows', 'Move, chase, or interact'],
  ['Left-Click / A', 'Primary attack combo'],
  ['Q / W / E', 'Heavy · Tail Whip · Apex Roar'],
  ['R', 'Equipped Ultimate mastery'],
  ['D / F', 'Evade Dash · Primal Heal'],
  ['G / N', 'Contextual Interact · Nest'],
  ['Mobile Skills', 'Tap auto-aim · Drag to aim or ×'],
  ['C / H', 'Camera mode · Hide HUD'],
  ['O / K / B / P', 'Settings · Skills · Forge · Physics'],
];

const WASD_KEYBIND_REFERENCE: Array<[string, string]> = [
  ['WASD / Arrows', 'Move, fly, or swim'],
  ['Left-Click / F', 'Primary attack combo'],
  ['1 / 2 / 3', 'Heavy · Tail Whip · Apex Roar'],
  ['4 / R', 'Equipped Ultimate mastery'],
  ['Space / Q', 'Evade Dash · Primal Heal'],
  ['E / N', 'Contextual Interact · Nest'],
  ['Mobile Skills', 'Tap auto-aim · Drag to aim or ×'],
  ['C / H', 'Camera mode · Hide HUD'],
  ['O / K / B / P', 'Settings · Skills · Forge · Physics'],
];

export function SettingsPanelModal({
  hud,
  activeSpecies,
  drawer,
  setDrawer,
  settingsTab,
  setSettingsTab,
  dockCollapsed,
  setDockCollapsed,
  muted,
  handleToggleMute,
  copiedMetrics,
  unlockedSkins,
  marvelSkins,
  primalSkins,
  unlockedMarvelCount,
  allMarvelUnlocked,
  wardrobeFilter,
  setWardrobeFilter,
  visibleWardrobeSkins,
  handleSelectSpecies,
  handleSelectSkin,
  handleUnlockAllMarvelSkins,
  handleCopyMetrics,
  handleRunBenchmark,
  handleSetQuality,
  handleSetTextureScale,
  handleLoadZone,
  handleEvictZone,
  handleLoadAllZones,
  handleClearAssetCache,
  handleUpdatePhysicsIk,
  engineRef,
}: {
  hud: HudSnapshot | null;
  activeSpecies: SpeciesConfig;
  drawer: ActiveDrawer;
  setDrawer: React.Dispatch<React.SetStateAction<ActiveDrawer>>;
  settingsTab: SettingsTab;
  setSettingsTab: React.Dispatch<React.SetStateAction<SettingsTab>>;
  dockCollapsed: boolean;
  setDockCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  muted: boolean;
  handleToggleMute: () => void;
  copiedMetrics: boolean;
  unlockedSkins: string[];
  marvelSkins: SkinPalette[];
  primalSkins: SkinPalette[];
  unlockedMarvelCount: number;
  allMarvelUnlocked: boolean;
  wardrobeFilter: 'all' | SkinPackId;
  setWardrobeFilter: React.Dispatch<React.SetStateAction<'all' | SkinPackId>>;
  visibleWardrobeSkins: SkinPalette[];
  handleSelectSpecies: (id: SpeciesId) => void;
  handleSelectSkin: (skinId: string) => void;
  handleUnlockAllMarvelSkins: () => void;
  handleCopyMetrics: () => void;
  handleRunBenchmark: () => void;
  handleSetQuality: (tier: QualityTier) => void;
  handleSetTextureScale: (scale: TextureScale) => void;
  handleLoadZone: (zoneId: BiomeZoneId) => void;
  handleEvictZone: (zoneId: BiomeZoneId) => void;
  handleLoadAllZones: () => void;
  handleClearAssetCache: () => Promise<void>;
  handleUpdatePhysicsIk: (patch: Partial<PhysicsIkConfig>) => void;
  engineRef: React.MutableRefObject<DinoSimEngine | null>;
}) {
  const isOpen = Boolean(hud && drawer === 'settings');
  const [clearingCache, setClearingCache] = useState(false);
  const [cacheCleared, setCacheCleared] = useState(false);
  const [mapSeed, setMapSeed] = useState<number>(133742);
  const [mapPreset, setMapPreset] = useState<IslandPresetId>('classic');
  const [exportingMap, setExportingMap] = useState<IslandExportTarget | null>(null);
  const [mapStatusNote, setMapStatusNote] = useState<string | null>(null);

  const onClickGenerateMap = (nextSeed = mapSeed, nextPreset = mapPreset) => {
    const applied = engineRef.current?.regenerateIslandMap({
      seed: nextSeed,
      preset: nextPreset,
    });
    if (applied) {
      setMapSeed(applied.seed);
      setMapPreset(applied.preset);
      setMapStatusNote(`Live island rebuilt · Seed #${applied.seed} (${applied.preset})`);
    }
  };

  const onClickExportMap = async (which: IslandExportTarget) => {
    if (!engineRef.current || exportingMap) return;
    setExportingMap(which);
    try {
      const stats = await engineRef.current.exportIslandMapBundle(which);
      const glbKb = Math.round(stats.islandGlbBytes / 1024);
      setMapStatusNote(
        `Exported ${which === 'all' ? '4 map files' : which} · ${glbKb} KB GLB · ${stats.walkableCells} nav cells`,
      );
    } finally {
      setExportingMap(null);
    }
  };

  const onClickClearCache = async () => {
    if (clearingCache) return;
    setClearingCache(true);
    try {
      await handleClearAssetCache();
      setCacheCleared(true);
      window.setTimeout(() => setCacheCleared(false), 2000);
    } finally {
      setClearingCache(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && hud && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) {
              setDrawer(null);
            }
          }}
          className="fixed inset-0 z-30 flex items-end sm:items-center justify-center bg-[#060403]/72 p-0 sm:p-4"
        >
          <motion.section
            initial={{ opacity: 0, y: 18, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label="Game Settings and Command Panel"
            className="d3-stone-panel flex w-full sm:w-[min(740px,94vw)] max-h-[84dvh] sm:max-h-[82dvh] flex-col overflow-hidden rounded-t-[10px] sm:rounded-[6px]"
          >
            {/* Mobile Drag Indicator */}
            <div className="flex justify-center pt-2 pb-1 sm:hidden">
              <div className="h-1 w-10 rounded-full bg-[#9A7544]/45" />
            </div>

            {/* Panel Header */}
            <div className="flex items-center justify-between gap-3 border-b border-[#9A7544]/30 px-4 py-3 sm:px-5 sm:py-3.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Settings className="h-4 w-4 shrink-0 text-[#F5C16C]" />
                  <h2 className="font-display text-sm sm:text-base font-bold tracking-wide text-[#F5E6CC]">
                    Settings
                  </h2>
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#B8A68E] font-mono tabular-nums truncate">
                  <span className="truncate font-sans text-[#D4C3AA]">
                    {activeSpecies.name}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{hud.perf.fps} FPS</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#F5C16C]">{hud.dna} DNA</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawer(null)}
                aria-label="Close settings panel"
                className="flex h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded-[4px] border border-[#8E6D43]/35 bg-[#150F0D] text-[#C5B39A] transition-colors hover:border-[#E5B869] hover:text-[#FFF3DB]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tab Navigation Bar */}
            <nav
              aria-label="Settings sections"
              className="flex items-center gap-1 overflow-x-auto border-b border-[#9A7544]/25 bg-[#0D0908]/80 px-3 py-2 sm:px-5"
            >
              {SETTINGS_TABS.map(({ id, label, icon: Icon }) => {
                const active = settingsTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSettingsTab(id)}
                    className={`inline-flex min-h-[36px] sm:min-h-0 shrink-0 items-center gap-1.5 rounded-[4px] px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#B45309] text-[#FFF7E8] shadow-[inset_0_1px_0_rgba(255,235,190,0.28)]'
                        : 'text-[#BFA98E] hover:bg-[#1C1410] hover:text-[#FFF3DB]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{label}</span>
                    {id === 'studios' && hud.skillPoints > 0 && (
                      <span
                        className={`font-mono text-[10px] tabular-nums ${
                          active ? 'text-[#FEF08A]' : 'text-[#F5C16C]'
                        }`}
                      >
                        ({hud.skillPoints})
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Scrollable Tab Content */}
            <div className="d3-scroll flex-1 overflow-y-auto px-4 py-4 sm:px-5 sm:py-5">
              {/* TAB 1: GENERAL SETTINGS */}
              {settingsTab === 'general' && (
                <div className="space-y-5">
                  {/* View, Camera & Audio Controls */}
                  <div className="divide-y divide-[#8E6D43]/20 rounded-[4px] border border-[#8E6D43]/30 bg-[#140E0C]">
                    {/* Camera Perspective */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <div className="text-xs font-semibold text-[#F5E6CC]">
                          Camera Perspective
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#A8967E]">
                          Switch between tactical isometric view and free orbit camera [C]
                        </p>
                      </div>
                      <div className="flex items-center gap-1 rounded-[3px] border border-[#7A5E3D]/35 bg-[#0D0908] p-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (hud.cameraMode !== 'isometric') {
                              engineRef.current?.toggleCameraMode();
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-[2px] px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            hud.cameraMode === 'isometric'
                              ? 'bg-[#B45309] text-[#FFF7E8]'
                              : 'text-[#BFA98E] hover:text-[#FFF3DB]'
                          }`}
                        >
                          <Camera className="h-3 w-3" />
                          Isometric
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (hud.cameraMode === 'isometric') {
                              engineRef.current?.toggleCameraMode();
                            }
                          }}
                          className={`inline-flex items-center gap-1 rounded-[2px] px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            hud.cameraMode !== 'isometric'
                              ? 'bg-[#B45309] text-[#FFF7E8]'
                              : 'text-[#BFA98E] hover:text-[#FFF3DB]'
                          }`}
                        >
                          <Camera className="h-3 w-3" />
                          Orbit
                        </button>
                      </div>
                    </div>

                    {/* Desktop Control Preset (LoL QWER vs Classic WASD + 1234) */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <div className="text-xs font-semibold text-[#F5E6CC]">
                          Desktop Control Layout
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#A8967E]">
                          {hud.desktopControlScheme === 'moba_qwer'
                            ? 'Q/W/E/R skills · D/F spells · Right-click to move or chase'
                            : 'WASD movement · 1/2/3/4 skills · Space dash · Q heal'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 rounded-[3px] border border-[#7A5E3D]/35 bg-[#0D0908] p-1">
                        <button
                          type="button"
                          onClick={() =>
                            engineRef.current?.setDesktopControlScheme('moba_qwer')
                          }
                          className={`inline-flex items-center gap-1 rounded-[2px] px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            hud.desktopControlScheme === 'moba_qwer'
                              ? 'bg-[#B45309] text-[#FFF7E8]'
                              : 'text-[#BFA98E] hover:text-[#FFF3DB]'
                          }`}
                        >
                          LoL QWER
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            engineRef.current?.setDesktopControlScheme('wasd_1234')
                          }
                          className={`inline-flex items-center gap-1 rounded-[2px] px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                            hud.desktopControlScheme === 'wasd_1234'
                              ? 'bg-[#B45309] text-[#FFF7E8]'
                              : 'text-[#BFA98E] hover:text-[#FFF3DB]'
                          }`}
                        >
                          WASD 1234
                        </button>
                      </div>
                    </div>

                    {/* Sound Toggle */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <div className="text-xs font-semibold text-[#F5E6CC]">
                          Sound &amp; Ambience
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#A8967E]">
                          Combat impacts, dinosaur roars, and prehistoric soundscape
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleToggleMute}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[3px] border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          muted
                            ? 'border-[#8E6D43]/40 bg-[#1B1310] text-[#C8B7A0] hover:text-[#FFF3DB]'
                            : 'border-[#E5B869]/70 bg-[#261B13] text-[#FDE68A]'
                        }`}
                      >
                        {muted ? (
                          <>
                            <VolumeX className="h-3.5 w-3.5 text-[#F87171]" />
                            Muted
                          </>
                        ) : (
                          <>
                            <Volume2 className="h-3.5 w-3.5 text-[#F5C16C]" />
                            Sound On
                          </>
                        )}
                      </button>
                    </div>

                    {/* Bottom HUD Visibility */}
                    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <div>
                        <div className="text-xs font-semibold text-[#F5E6CC]">
                          Bottom Action HUD
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#A8967E]">
                          Toggle compact bottom orbs and skill slots for cinema view [H]
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDockCollapsed((v) => !v)}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[3px] border px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                          dockCollapsed
                            ? 'border-[#8E6D43]/40 bg-[#1B1310] text-[#C8B7A0] hover:text-[#FFF3DB]'
                            : 'border-[#E5B869]/70 bg-[#261B13] text-[#FDE68A]'
                        }`}
                      >
                        {dockCollapsed ? (
                          <>
                            <EyeOff className="h-3.5 w-3.5 text-[#A8967E]" />
                            Hidden
                          </>
                        ) : (
                          <>
                            <Eye className="h-3.5 w-3.5 text-[#F5C16C]" />
                            Visible
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* World & Session Actions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        engineRef.current?.spawnWuxiaKungFuDuel();
                        setDrawer(null);
                      }}
                      className="flex items-center justify-between gap-3 rounded-[4px] border border-[#F59E0B]/55 bg-[#22130B] px-4 py-3 text-left transition-all hover:border-[#FDE047] hover:brightness-110"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#FDE68A]">
                          Launch Wuxia Duel
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#C8B296]">
                          Summon 3 martial challengers &amp; Qi boulders
                        </div>
                      </div>
                      <Swords className="h-4 w-4 shrink-0 text-[#38BDF8]" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDrawer(null);
                        engineRef.current?.returnToMenu();
                      }}
                      className="flex items-center justify-between gap-3 rounded-[4px] border border-[#8E6D43]/40 bg-[#17110E] px-4 py-3 text-left transition-colors hover:border-[#E5B869] hover:bg-[#221914]"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#F5E6CC]">
                          Champion Selection
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#A8967E]">
                          Return to the main title &amp; hatching screen
                        </div>
                      </div>
                      <Home className="h-4 w-4 shrink-0 text-[#F5C16C]" />
                    </button>
                  </div>

                  {/* Controls & Keybind Reference */}
                  <div className="rounded-[4px] border border-[#8E6D43]/25 bg-[#110C0A] p-4">
                    <div className="font-display text-xs font-bold tracking-wide text-[#E6D3B3]">
                      Controls &amp; Shortcuts
                    </div>
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[11.5px]">
                      {(hud.desktopControlScheme === 'moba_qwer'
                        ? MOBA_KEYBIND_REFERENCE
                        : WASD_KEYBIND_REFERENCE
                      ).map(([keys, desc]) => (
                        <div
                          key={keys}
                          className="flex items-center justify-between gap-2 border-b border-[#8E6D43]/15 pb-1.5"
                        >
                          <span className="text-[#C7B69E]">{desc}</span>
                          <span className="font-mono text-[10.5px] font-semibold text-[#F5C16C] whitespace-nowrap">
                            {keys}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: GRAPHICS, PERFORMANCE & BIOMES */}
              {settingsTab === 'graphics' && (
                <div className="space-y-4">
                  {/* Quality Preset & Texture Scale */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-[4px] border border-[#8E6D43]/30 bg-[#140E0C] p-3.5">
                      <div className="text-xs font-semibold text-[#F5E6CC]">
                        Graphics Quality
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#A8967E]">
                        Shadows, draw distance, and pixel ratio
                      </p>
                      <div className="mt-2.5 flex items-center gap-1 rounded-[3px] border border-[#7A5E3D]/35 bg-[#0D0A08] p-1">
                        {(
                          [
                            ['ultra', 'Ultra'],
                            ['balanced', 'Balanced'],
                            ['lite', 'Lite'],
                          ] as const
                        ).map(([tier, label]) => (
                          <button
                            key={tier}
                            type="button"
                            onClick={() => handleSetQuality(tier)}
                            className={`flex-1 rounded-[2px] px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                              hud.perf.qualityTier === tier
                                ? 'bg-[#B45309] text-[#FFF7E8]'
                                : 'text-[#C2B097] hover:text-[#FFF3DB]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-[4px] border border-[#8E6D43]/30 bg-[#140E0C] p-3.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#F5E6CC]">
                          Texture Resolution
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-[#4ADE80]">
                          -{hud.perf.textureStats.savingsPercent}% VRAM
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 rounded-[3px] border border-[#7A5E3D]/35 bg-[#0D0A08] p-1">
                          {([1, 0.5, 0.25] as const).map((s) => (
                            <button
                              key={s}
                              type="button"
                              onClick={() => handleSetTextureScale(s)}
                              className={`rounded-[2px] px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                                hud.perf.textureScale === s
                                  ? 'bg-[#B45309] text-[#FFF7E8]'
                                  : 'text-[#C2B097] hover:text-[#FFF3DB]'
                              }`}
                            >
                              {s}x
                            </button>
                          ))}
                        </div>
                        <span className="font-mono text-xs tabular-nums text-[#F5E6CC]">
                          {formatKb(hud.perf.textureStats.activeBytes)}
                        </span>
                      </div>
                      <div className="mt-1.5 text-[10.5px] text-[#A8967E] font-mono tabular-nums">
                        Ground {hud.perf.textureStats.groundSize}px · Shadow{' '}
                        {hud.perf.textureStats.shadowMapSize > 0
                          ? `${hud.perf.textureStats.shadowMapSize}px`
                          : 'Off'}{' '}
                        · {hud.perf.textureStats.anisotropy}x Aniso
                      </div>
                    </div>
                  </div>

                  {/* Depth of Field (Bokeh Lens Optical Focus) */}
                  <div className="rounded-[4px] border border-[#8E6D43]/30 bg-[#140E0C] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#F5E6CC]">
                          <Camera className="h-3.5 w-3.5 text-[#F5C16C]" />
                          <span>Depth of Field (Bokeh Optics)</span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#A8967E]">
                          {hud.perf.isSoftwareGl
                            ? 'Automatically bypassed on Software WebGL to preserve frame rate'
                            : 'Optical background/foreground defocus with automatic champion tracking'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            engineRef.current?.setDepthOfFieldConfig({
                              enabled: !hud.dof.enabled,
                            })
                          }
                          disabled={hud.perf.isSoftwareGl}
                          className={`rounded-[3px] border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-45 ${
                            hud.dof.enabled && !hud.perf.isSoftwareGl
                              ? 'border-[#E5B869]/75 bg-[#B45309] text-[#FFF7E8]'
                              : 'border-[#8E6D43]/40 bg-[#0D0A08] text-[#BFA98E] hover:text-[#FFF3DB]'
                          }`}
                        >
                          {hud.dof.enabled && !hud.perf.isSoftwareGl
                            ? 'DoF Active'
                            : 'DoF Off'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            engineRef.current?.setDepthOfFieldConfig({
                              autoFocus: !hud.dof.autoFocus,
                            })
                          }
                          disabled={hud.perf.isSoftwareGl || !hud.dof.enabled}
                          className={`rounded-[3px] border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-45 ${
                            hud.dof.autoFocus
                              ? 'border-[#38BDF8]/65 bg-[#0C2338] text-[#7DD3FC]'
                              : 'border-[#8E6D43]/40 bg-[#0D0A08] text-[#BFA98E] hover:text-[#FFF3DB]'
                          }`}
                        >
                          {hud.dof.autoFocus ? 'Auto-Focus' : 'Manual Focus'}
                        </button>
                      </div>
                    </div>

                    {hud.dof.enabled && !hud.perf.isSoftwareGl && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[#8E6D43]/20">
                        <div>
                          <div className="flex items-center justify-between text-[11px] text-[#C7B69E]">
                            <span>Focus Distance</span>
                            <span className="font-mono text-[#F5C16C] tabular-nums">
                              {(Number.isFinite(hud.dof.focusDistance)
                                ? hud.dof.focusDistance
                                : 12
                              ).toFixed(1)}
                              m
                            </span>
                          </div>
                          <input
                            type="range"
                            min={2}
                            max={60}
                            step={0.5}
                            disabled={hud.dof.autoFocus}
                            value={
                              Number.isFinite(hud.dof.focusDistance)
                                ? hud.dof.focusDistance
                                : 12
                            }
                            onChange={(e) =>
                              engineRef.current?.setDepthOfFieldConfig({
                                focusDistance: parseFloat(e.target.value),
                              })
                            }
                            className="mt-1.5 w-full accent-[#D97706] disabled:opacity-45"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[11px] text-[#C7B69E]">
                            <span>Aperture (Bokeh)</span>
                            <span className="font-mono text-[#F5C16C] tabular-nums">
                              {(
                                (Number.isFinite(hud.dof.aperture)
                                  ? hud.dof.aperture
                                  : 0.00028) * 10000
                              ).toFixed(1)}
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={15}
                            step={0.5}
                            value={
                              (Number.isFinite(hud.dof.aperture)
                                ? hud.dof.aperture
                                : 0.00028) * 10000
                            }
                            onChange={(e) =>
                              engineRef.current?.setDepthOfFieldConfig({
                                aperture: parseFloat(e.target.value) / 10000,
                              })
                            }
                            className="mt-1.5 w-full accent-[#D97706]"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between text-[11px] text-[#C7B69E]">
                            <span>Max Blur Radius</span>
                            <span className="font-mono text-[#F5C16C] tabular-nums">
                              {(
                                (Number.isFinite(hud.dof.maxBlur)
                                  ? hud.dof.maxBlur
                                  : 0.008) * 1000
                              ).toFixed(1)}
                              ‰
                            </span>
                          </div>
                          <input
                            type="range"
                            min={2}
                            max={22}
                            step={0.5}
                            value={
                              (Number.isFinite(hud.dof.maxBlur)
                                ? hud.dof.maxBlur
                                : 0.008) * 1000
                            }
                            onChange={(e) =>
                              engineRef.current?.setDepthOfFieldConfig({
                                maxBlur: parseFloat(e.target.value) / 1000,
                              })
                            }
                            className="mt-1.5 w-full accent-[#D97706]"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Live Performance Telemetry */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="rounded-[3px] border border-[#8E6D43]/30 bg-[#140E0C] p-3">
                      <div className="text-[11px] text-[#B39F86]">Frame Rate</div>
                      <div className="mt-1 font-mono text-base sm:text-lg font-semibold tabular-nums text-[#F5E6CC]">
                        {hud.perf.fps} FPS
                      </div>
                    </div>
                    <div className="rounded-[3px] border border-[#8E6D43]/30 bg-[#140E0C] p-3">
                      <div className="text-[11px] text-[#B39F86]">
                        Avg / P95 ms
                      </div>
                      <div className="mt-1 font-mono text-base sm:text-lg font-semibold tabular-nums text-[#F5C16C]">
                        {hud.perf.frameTimeMs} / {hud.perf.p95FrameTimeMs}
                      </div>
                    </div>
                    <div className="rounded-[3px] border border-[#8E6D43]/30 bg-[#140E0C] p-3">
                      <div className="text-[11px] text-[#B39F86]">
                        {hud.perf.gpuTimeMs !== null
                          ? 'WebGL2 GPU ms'
                          : 'Render CPU ms'}
                      </div>
                      <div className="mt-1 font-mono text-base sm:text-lg font-semibold tabular-nums text-[#F5E6CC]">
                        {hud.perf.gpuTimeMs !== null
                          ? `${hud.perf.gpuTimeMs} ms`
                          : `${hud.perf.renderTimeMs} ms`}
                      </div>
                    </div>
                    <div className="rounded-[3px] border border-[#8E6D43]/30 bg-[#140E0C] p-3">
                      <div className="text-[11px] text-[#B39F86]">
                        Draws · Culled
                      </div>
                      <div className="mt-1 font-mono text-base sm:text-lg font-semibold tabular-nums text-[#F5E6CC]">
                        {hud.perf.drawCalls}{' '}
                        <span className="text-xs font-normal text-[#A8967E]">
                          ({hud.perf.culledEntities}/{hud.perf.totalAiEntities})
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Renderer & Mesh Compression Metadata + Benchmark */}
                  <div className="rounded-[4px] border border-[#8E6D43]/30 bg-[#140E0C] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#B39F86]">
                      <span className="truncate">
                        {hud.perf.webglVersion} ·{' '}
                        <span className="font-mono text-[#E8D6B9]">
                          {hud.perf.isSoftwareGl ? 'Software WebGL' : 'Hardware GPU'}{' '}
                          ({hud.perf.pixelRatio}x DPR)
                        </span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#4ADE80]">
                        Mesh VRAM -{hud.perf.geometryStats.savingsPercent}% (
                        {formatKb(hud.perf.geometryStats.compressedBytes)})
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#A8967E]">
                      <span>
                        Sim {hud.perf.simTimeMs}ms · Cull {hud.perf.cullTimeMs}ms ·
                        Render {hud.perf.renderTimeMs}ms
                      </span>
                      <span>
                        {hud.perf.triangles.toLocaleString()} tris ·{' '}
                        {hud.perf.geometries} geos · {hud.perf.textures} tex
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[#8E6D43]/20">
                      <button
                        type="button"
                        onClick={handleRunBenchmark}
                        className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#D4A75A]/60 bg-[#261B13] px-3 py-1.5 text-xs font-semibold text-[#F5DCA8] transition-colors hover:bg-[#332419] whitespace-nowrap"
                      >
                        <Activity className="h-3.5 w-3.5" />
                        {hud.perf.benchmarkRunning
                          ? `Running (${hud.perf.benchmarkProgress}%)`
                          : 'Run 8s Benchmark'}
                      </button>
                      <button
                        type="button"
                        onClick={handleCopyMetrics}
                        className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#8E6D43]/40 bg-[#17110E] px-3 py-1.5 text-xs font-medium text-[#E8D6B9] hover:bg-[#221A15] whitespace-nowrap"
                      >
                        {copiedMetrics ? (
                          <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedMetrics ? 'Copied' : 'Copy CDP JSON'}
                      </button>
                    </div>

                    {hud.perf.lastBenchmarkSummary && (
                      <div className="rounded-[3px] border border-[#3F7A4D]/45 bg-[#121D15] px-3 py-2 text-xs text-[#D3E5D6] font-mono tabular-nums">
                        Last Run ({hud.perf.lastBenchmarkSummary.qualityTier}):{' '}
                        {hud.perf.lastBenchmarkSummary.avgFps} FPS avg · P95{' '}
                        {hud.perf.lastBenchmarkSummary.p95FrameMs}ms · Max{' '}
                        {hud.perf.lastBenchmarkSummary.maxDrawCalls} draws (
                        {hud.perf.lastBenchmarkSummary.frames} frames)
                      </div>
                    )}
                  </div>

                  {/* Persistent Texture Cache & Off-Thread Worker Telemetry */}
                  <div className="rounded-[4px] border border-[#8E6D43]/30 bg-[#140E0C] p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F5E6CC]">
                          <Database className="h-3.5 w-3.5 text-[#F5C16C]" />
                          <span>Asset Cache &amp; Persistence</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#A8967E]">
                          IndexedDB WebP/ORM texture cache with off-thread Worker synthesis
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={onClickClearCache}
                        disabled={clearingCache}
                        className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#8E6D43]/45 bg-[#221914] px-2.5 py-1 text-xs font-medium text-[#E8D6B9] transition-colors hover:border-[#E5B869] hover:bg-[#2F231B] disabled:opacity-50 whitespace-nowrap"
                      >
                        {cacheCleared ? (
                          <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5 text-[#F5C16C]" />
                        )}
                        {cacheCleared
                          ? 'Cache Cleared'
                          : clearingCache
                            ? 'Clearing...'
                            : 'Clear Asset Cache'}
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                      <div className="rounded-[3px] border border-[#8E6D43]/20 bg-[#0F0B09] px-2.5 py-1.5">
                        <div className="text-[10px] text-[#A8967E]">Cache Hit Rate</div>
                        <div className="mt-0.5 font-semibold text-[#4ADE80]">
                          {hud.perf.cacheStats.hitRatePercent}%
                        </div>
                      </div>
                      <div className="rounded-[3px] border border-[#8E6D43]/20 bg-[#0F0B09] px-2.5 py-1.5">
                        <div className="text-[10px] text-[#A8967E]">IndexedDB Used</div>
                        <div className="mt-0.5 font-semibold text-[#F5E6CC]">
                          {(hud.perf.cacheStats.idbBytes / (1024 * 1024)).toFixed(2)} /{' '}
                          {Math.round(hud.perf.cacheStats.idbBudgetBytes / (1024 * 1024))} MB
                        </div>
                      </div>
                      <div className="rounded-[3px] border border-[#8E6D43]/20 bg-[#0F0B09] px-2.5 py-1.5">
                        <div className="text-[10px] text-[#A8967E]">ORM Packing</div>
                        <div className="mt-0.5 font-semibold text-[#F5C16C]">
                          -{hud.perf.cacheStats.ormSavingsPercent}% Maps
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono tabular-nums text-[#A8967E]">
                      <span>
                        Mem {hud.perf.cacheStats.memoryHits} · IDB{' '}
                        {hud.perf.cacheStats.idbHits} · Worker{' '}
                        {hud.perf.cacheStats.workerBakes} · HTTP{' '}
                        {hud.perf.cacheStats.httpHits}
                      </span>
                      <span>
                        {hud.perf.cacheStats.idbEntryCount} cached maps
                        {hud.perf.cacheStats.activeWorkerJobs > 0
                          ? ` · ${hud.perf.cacheStats.activeWorkerJobs} baking`
                          : ''}
                      </span>
                    </div>
                  </div>

                  {/* Proximity Lazy-Loaded & Auto-Evicted Biomes */}
                  <div className="rounded-[4px] border border-[#8E6D43]/30 bg-[#140E0C] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-[#F5E6CC]">
                          Biome Streaming (
                          {hud.perf.zones.filter((z) => z.state === 'loaded').length}/
                          {hud.perf.zones.length} Active)
                        </div>
                        <div className="text-[11px] text-[#A8967E]">
                          Distant biomes stream in on approach and evict automatically to reclaim VRAM
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleLoadAllZones}
                        disabled={hud.perf.zones.every((z) => z.state === 'loaded')}
                        className="rounded-[3px] border border-[#8E6D43]/45 bg-[#221914] px-2.5 py-1 text-xs font-medium text-[#E8D6B9] transition-colors hover:bg-[#2F231B] disabled:opacity-45 whitespace-nowrap"
                      >
                        Stream All
                      </button>
                    </div>

                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {hud.perf.zones.map((zone) => (
                        <div
                          key={zone.id}
                          className="flex items-center justify-between gap-2 rounded-[3px] border border-[#8E6D43]/25 bg-[#0F0B09] px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium text-[#F5E6CC]">
                              {zone.label}
                            </div>
                            <div className="font-mono text-[10px] tabular-nums text-[#A8967E]">
                              {zone.state === 'loaded'
                                ? `${zone.propCount} props · ${zone.dinoCount} dinos · ${zone.loadTimeMs}ms`
                                : zone.state === 'evicted'
                                  ? `Evicted · ${zone.distanceToPlayer}m away`
                                  : `${zone.distanceToPlayer}m away · triggers <${zone.triggerRadius}m`}
                            </div>
                          </div>
                          <div className="shrink-0 flex items-center gap-1.5">
                            {zone.state === 'loaded' ? (
                              <>
                                <span className="font-mono text-[11px] font-semibold text-[#4ADE80]">
                                  Active
                                </span>
                                {zone.id !== 'core_valley' && (
                                  <button
                                    type="button"
                                    onClick={() => handleEvictZone(zone.id)}
                                    className="rounded-[2px] border border-[#8E6D43]/45 bg-[#1B1310] px-1.5 py-0.5 text-[10px] font-medium text-[#C8B7A0] hover:border-[#E5B869] hover:text-[#FFF3DB]"
                                  >
                                    Unload
                                  </button>
                                )}
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleLoadZone(zone.id)}
                                disabled={zone.state === 'loading'}
                                className="rounded-[2px] border border-[#D4A75A]/55 bg-[#261B13] px-2 py-0.5 text-[11px] font-medium text-[#F5DCA8] hover:bg-[#332419] disabled:opacity-50"
                              >
                                Stream
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: WARDROBE & CHAMPIONS */}
              {settingsTab === 'wardrobe' && (
                <div className="space-y-4">
                  {/* Switch Playable Champion */}
                  <div>
                    <div className="font-display text-xs font-bold tracking-wide text-[#E6D3B3]">
                      Playable Champion
                    </div>
                    <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {SPECIES_LIST.map((sp) => (
                        <button
                          key={sp.id}
                          type="button"
                          onClick={() => handleSelectSpecies(sp.id)}
                          className={`min-h-[40px] flex items-center justify-between gap-1.5 rounded-[3px] border px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                            hud.species === sp.id
                              ? 'border-[#E5B869] bg-[#2B1D16] text-[#FFF3DB]'
                              : 'border-[#8E6D43]/30 bg-[#140E0C] text-[#C2B097] hover:text-[#FFF3DB]'
                          }`}
                        >
                          <span className="truncate">{sp.name.split(' ')[0]}</span>
                          <span
                            className={`font-mono text-[9px] font-semibold uppercase ${
                              sp.domain === 'sky'
                                ? 'text-[#7DD3FC]'
                                : sp.domain === 'aquatic'
                                  ? 'text-[#5EEAD4]'
                                  : 'text-[#F5C16C]'
                            }`}
                          >
                            {sp.domain}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Marvel Multiverse Hero Pack Showcase Banner */}
                  <div className="rounded-[4px] border border-[#38BDF8]/40 bg-gradient-to-r from-[#220B0E] via-[#121629] to-[#1A1026] p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 font-display font-bold text-[#FEF08A]">
                            <Zap className="h-3.5 w-3.5 text-[#FACC15]" />
                            Marvel Multiverse Pack
                          </span>
                          <span className="font-mono text-[11px] tabular-nums text-[#7DD3FC]">
                            {unlockedMarvelCount}/{marvelSkins.length} Unlocked
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#D5E3F0]">
                          Custom 3D armor patterns &amp; gadgets (Arc Reactor, Spider
                          Emblem, Adamantium Claws, Vibranium Shield) for any species.
                        </p>
                      </div>

                      {!allMarvelUnlocked && (
                        <button
                          type="button"
                          onClick={handleUnlockAllMarvelSkins}
                          className="shrink-0 inline-flex items-center gap-1.5 rounded-[3px] border border-[#FACC15] bg-gradient-to-b from-[#DC2626] to-[#991B1B] px-3 py-2 font-display text-xs font-bold text-[#FEF08A] transition-all hover:brightness-115 active:scale-[0.98]"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-[#FACC15]" />
                          Unlock All 8 Suits (Free)
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Pack Filter Tabs + DNA Bank */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1 rounded-[3px] border border-[#7A5E3D]/40 bg-[#120D0B] p-1">
                      {(
                        [
                          ['all', `All Suits (${SKIN_CATALOG.length})`],
                          ['marvel_heroes', `Marvel (${marvelSkins.length})`],
                          ['primal', `Primal (${primalSkins.length})`],
                        ] as const
                      ).map(([tabId, label]) => (
                        <button
                          key={tabId}
                          type="button"
                          onClick={() => setWardrobeFilter(tabId)}
                          className={`rounded-[2px] px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                            wardrobeFilter === tabId
                              ? tabId === 'marvel_heroes'
                                ? 'bg-gradient-to-r from-[#B91C1C] to-[#1D4ED8] text-[#FFF7E8]'
                                : 'bg-[#B45309] text-[#FFF7E8]'
                              : 'text-[#BFA98E] hover:text-[#FFF3DB]'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#F5C16C]">
                      {hud.dna} DNA Available
                    </span>
                  </div>

                  {/* Skin Catalog Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                    {visibleWardrobeSkins.map((sk) => {
                      const isUnlocked = unlockedSkins.includes(sk.id);
                      const isActive = hud.skinId === sk.id;
                      const isMarvel = sk.packId === 'marvel_heroes';
                      return (
                        <button
                          key={sk.id}
                          type="button"
                          onClick={() => handleSelectSkin(sk.id)}
                          className={`flex items-start gap-3 rounded-[3px] border p-3 text-left transition-all ${
                            isActive
                              ? isMarvel
                                ? 'border-[#38BDF8] bg-gradient-to-br from-[#1E152A] to-[#121D2B]'
                                : 'border-[#E5B869] bg-[#261B15]'
                              : isMarvel
                                ? 'border-[#38BDF8]/30 bg-[#13111C] hover:border-[#38BDF8]/75'
                                : 'border-[#8E6D43]/30 bg-[#140E0C] hover:border-[#C89B54]/60'
                          }`}
                        >
                          <div className="relative flex h-10 w-10 shrink-0 flex-col overflow-hidden rounded-[3px] border border-[#9A7544]/60">
                            <div
                              className="h-1/2 w-full"
                              style={{ backgroundColor: sk.primary }}
                            />
                            <div className="flex h-1/2 w-full">
                              <div
                                className="w-1/2"
                                style={{ backgroundColor: sk.secondary }}
                              />
                              <div
                                className="w-1/2"
                                style={{ backgroundColor: sk.accent }}
                              />
                            </div>
                            {!isUnlocked && (
                              <div className="absolute inset-0 flex items-center justify-center bg-[#090706]/60">
                                <Lock className="h-3.5 w-3.5 text-[#F5E6CC]" />
                              </div>
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-bold text-[#F5E6CC]">
                              {sk.name}
                            </div>
                            {sk.heroTitle && (
                              <div className="truncate text-[10.5px] font-medium text-[#7DD3FC]">
                                {sk.heroTitle}
                              </div>
                            )}
                            {sk.heroGadgetLabel && (
                              <div className="mt-0.5 truncate font-mono text-[9.5px] text-[#C084FC]">
                                + {sk.heroGadgetLabel}
                              </div>
                            )}
                            <div className="mt-1 text-[10.5px]">
                              <span
                                className={
                                  isActive
                                    ? 'font-semibold text-[#4ADE80]'
                                    : isUnlocked
                                      ? 'text-[#B39F86]'
                                      : 'font-mono text-[#F5C16C]'
                                }
                              >
                                {isActive
                                  ? 'Equipped'
                                  : isUnlocked
                                    ? 'Equip'
                                    : `Unlock · ${sk.costDna} DNA`}
                              </span>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* TAB 4: SANCTUARY BOUNTIES */}
              {settingsTab === 'bounties' && (
                <div className="space-y-2">
                  {QUEST_CATALOG.map((q) => {
                    const done = hud.completedQuestIds.includes(q.id);
                    const isCurrent = hud.activeQuest?.definition.id === q.id;
                    return (
                      <div
                        key={q.id}
                        className={`flex items-center justify-between gap-4 rounded-[3px] border px-3.5 py-2.5 ${
                          done
                            ? 'border-[#3F7A4D]/45 bg-[#121D15]'
                            : isCurrent
                              ? 'border-[#E5B869]/65 bg-[#231912]'
                              : 'border-[#8E6D43]/25 bg-[#140E0C]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 font-display text-xs font-bold text-[#F5E6CC]">
                            {done && (
                              <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                            )}
                            <span>{q.title}</span>
                          </div>
                          <p className="mt-0.5 text-xs text-[#BCA990]">
                            {q.description}
                          </p>
                        </div>
                        <div className="shrink-0 text-right font-mono text-xs tabular-nums">
                          <div
                            className={done ? 'text-[#4ADE80]' : 'text-[#F5C16C]'}
                          >
                            +{q.rewardDna} DNA
                          </div>
                          <div className="text-[11px] text-[#9A8872]">
                            {done ? 'Complete' : isCurrent ? 'Active' : 'Queued'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* TAB 5: STUDIOS & INTERACTIVE LABS */}
              {settingsTab === 'studios' && (
                <div className="space-y-3">
                  {/* Skill Tree Card */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#8E6D43]/35 bg-[#140E0C] p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[#F5C16C]" />
                        <span className="font-display text-sm font-bold text-[#F5E6CC]">
                          Primal Skill Tree
                        </span>
                        <span className="font-mono text-[11px] text-[#A8967E]">
                          [K]
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#BFA98E]">
                        Unlock active combat masteries and passive combat upgrades.{' '}
                        <span className="font-mono text-[#F5C16C]">
                          {hud.skillPoints} points available
                        </span>
                        .
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDrawer('skills')}
                      className="rounded-[3px] border border-[#E5B869] bg-gradient-to-b from-[#9A3412] to-[#7C2D12] px-3.5 py-2 text-xs font-semibold text-[#FFF7E8] transition-all hover:brightness-115 whitespace-nowrap"
                    >
                      Open Skill Tree
                    </button>
                  </div>

                  {/* Character Forge Card */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[#8E6D43]/35 bg-[#140E0C] p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <Hammer className="h-4 w-4 text-[#F5C16C]" />
                        <span className="font-display text-sm font-bold text-[#F5E6CC]">
                          Character Forge Studio
                        </span>
                        <span className="font-mono text-[11px] text-[#A8967E]">
                          [B]
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#BFA98E]">
                        Sculpt anatomy operators, smart materials, and preview animations
                        on the live 3D turntable.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/design?species=${hud.species}&skin=${hud.skinId}`}
                        className="inline-flex items-center gap-1 rounded-[3px] border border-[#8E6D43]/45 bg-[#1B1310] px-3 py-2 text-xs font-semibold text-[#E8D6B9] hover:border-[#E5B869] hover:text-[#FFF3DB] whitespace-nowrap"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        3D Studio
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDrawer('forge')}
                        className="rounded-[3px] border border-[#D4A75A]/75 bg-[#261B13] px-3.5 py-2 text-xs font-semibold text-[#FDE68A] transition-colors hover:bg-[#332419] whitespace-nowrap"
                      >
                        Open Forge
                      </button>
                    </div>
                  </div>

                  {/* Physics & IK Lab Card with Quick Toggles */}
                  <div className="rounded-[4px] border border-[#8E6D43]/35 bg-[#140E0C] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <Bone className="h-4 w-4 text-[#F5C16C]" />
                          <span className="font-display text-sm font-bold text-[#F5E6CC]">
                            IK &amp; Physics Lab
                          </span>
                          <span className="font-mono text-[11px] text-[#A8967E]">
                            [P]
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#BFA98E]">
                          Tune procedural leg IK, rigid-body physics, Wuxia martial
                          stances, and debug gizmos in a live side drawer.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/three-boilerplate?species=${hud.species}&skin=${hud.skinId}`}
                          className="inline-flex items-center gap-1 rounded-[3px] border border-[#8E6D43]/45 bg-[#1B1310] px-3 py-2 text-xs font-semibold text-[#E8D6B9] hover:border-[#E5B869] hover:text-[#FFF3DB] whitespace-nowrap"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          3D Boilerplate
                        </Link>
                        <Link
                          href={`/canvas-physics?species=${hud.species}`}
                          className="inline-flex items-center gap-1 rounded-[3px] border border-[#8E6D43]/45 bg-[#1B1310] px-3 py-2 text-xs font-semibold text-[#E8D6B9] hover:border-[#E5B869] hover:text-[#FFF3DB] whitespace-nowrap"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          2D Canvas
                        </Link>
                        <button
                          type="button"
                          onClick={() => setDrawer('physics')}
                          className="rounded-[3px] border border-[#D4A75A]/75 bg-[#261B13] px-3.5 py-2 text-xs font-semibold text-[#FDE68A] transition-colors hover:bg-[#332419] whitespace-nowrap"
                        >
                          Open Physics Lab
                        </button>
                      </div>
                    </div>

                    {/* Quick Physics Toggles Directly Inside Settings */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-[#8E6D43]/20 pt-3">
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdatePhysicsIk({
                            ikEnabled: !hud.physicsIk.ikEnabled,
                          })
                        }
                        className={`rounded-[3px] border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          hud.physicsIk.ikEnabled
                            ? 'border-[#E5B869]/75 bg-[#261B13] text-[#FDE68A]'
                            : 'border-[#8E6D43]/30 bg-[#0F0B09] text-[#A8967E]'
                        }`}
                      >
                        Procedural IK: {hud.physicsIk.ikEnabled ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdatePhysicsIk({
                            wuxiaCombatEnabled: !hud.physicsIk.wuxiaCombatEnabled,
                          })
                        }
                        className={`rounded-[3px] border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          hud.physicsIk.wuxiaCombatEnabled
                            ? 'border-[#38BDF8]/75 bg-[#0C2133] text-[#BAE6FD]'
                            : 'border-[#8E6D43]/30 bg-[#0F0B09] text-[#A8967E]'
                        }`}
                      >
                        Wuxia Combat:{' '}
                        {hud.physicsIk.wuxiaCombatEnabled ? 'On' : 'Off'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const anyOn =
                            hud.physicsIk.gizmoFootTargets ||
                            hud.physicsIk.gizmoIkChains ||
                            hud.physicsIk.gizmoColliders;
                          handleUpdatePhysicsIk({
                            gizmoFootTargets: !anyOn,
                            gizmoIkChains: !anyOn,
                            gizmoTailAndLookAt: !anyOn,
                            gizmoForceVectors: !anyOn,
                            gizmoColliders: !anyOn,
                          });
                        }}
                        className={`rounded-[3px] border px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          hud.physicsIk.gizmoFootTargets ||
                          hud.physicsIk.gizmoIkChains
                            ? 'border-[#4ADE80]/70 bg-[#102418] text-[#BBF7D0]'
                            : 'border-[#8E6D43]/30 bg-[#0F0B09] text-[#A8967E]'
                        }`}
                      >
                        Debug Gizmos:{' '}
                        {hud.physicsIk.gizmoFootTargets ||
                        hud.physicsIk.gizmoIkChains
                          ? 'On'
                          : 'Off'}
                      </button>
                    </div>
                  </div>

                  {/* Procedural Island Map Studio & GLB/Tile/Navmesh Exporter */}
                  <div className="rounded-[4px] border border-[#8E6D43]/35 bg-[#140E0C] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <MapIcon className="h-4 w-4 text-[#F5C16C]" />
                          <span className="font-display text-sm font-bold text-[#F5E6CC]">
                            Island Map Studio &amp; GLB Exporter
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#BFA98E]">
                          Regenerate the island heightfield &amp; landmarks from any seed/preset, or export{' '}
                          <span className="font-mono text-[#E8D6B9]">island.glb</span>,{' '}
                          <span className="font-mono text-[#E8D6B9]">island_shadow.glb</span>,{' '}
                          <span className="font-mono text-[#E8D6B9]">tile.json</span> &amp;{' '}
                          <span className="font-mono text-[#E8D6B9]">tile.navmesh.start.txt</span>.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onClickGenerateMap(mapSeed, mapPreset)}
                        className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#E5B869] bg-gradient-to-b from-[#9A3412] to-[#7C2D12] px-3.5 py-2 text-xs font-semibold text-[#FFF7E8] transition-all hover:brightness-115 whitespace-nowrap"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Generate Live Map
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t border-[#8E6D43]/20 pt-3">
                      <div className="flex items-center gap-2">
                        <label className="text-[11px] font-semibold text-[#C7B69E] whitespace-nowrap">
                          Seed
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={2147483646}
                          value={mapSeed}
                          onChange={(e) => {
                            const val = Math.max(1, parseInt(e.target.value, 10) || 133742);
                            setMapSeed(val);
                          }}
                          className="w-full rounded-[3px] border border-[#8E6D43]/45 bg-[#0F0B09] px-2.5 py-1.5 font-mono text-xs text-[#F5E6CC] focus:border-[#E5B869] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const next = Math.floor(10000 + Math.random() * 900000);
                            setMapSeed(next);
                            onClickGenerateMap(next, mapPreset);
                          }}
                          className="rounded-[3px] border border-[#8E6D43]/45 bg-[#1B1310] px-2.5 py-1.5 text-[11px] font-semibold text-[#E8D6B9] hover:border-[#E5B869] hover:text-[#FFF3DB] whitespace-nowrap"
                        >
                          Randomize
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            ['classic', 'Classic'],
                            ['archipelago', 'Archipelago'],
                            ['volcanic_basin', 'Volcanic'],
                          ] as const
                        ).map(([pid, label]) => (
                          <button
                            key={pid}
                            type="button"
                            onClick={() => {
                              setMapPreset(pid);
                              onClickGenerateMap(mapSeed, pid);
                            }}
                            className={`flex-1 rounded-[3px] border px-2 py-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                              mapPreset === pid
                                ? 'border-[#E5B869] bg-[#2B1D16] text-[#FFF3DB]'
                                : 'border-[#8E6D43]/30 bg-[#0F0B09] text-[#A8967E] hover:text-[#F5E6CC]'
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-[#8E6D43]/20 pt-3">
                      <button
                        type="button"
                        disabled={exportingMap !== null}
                        onClick={() => void onClickExportMap('all')}
                        className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#D4A75A]/75 bg-[#261B13] px-3 py-1.5 text-xs font-semibold text-[#FDE68A] transition-colors hover:bg-[#332419] disabled:opacity-50 whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {exportingMap === 'all' ? 'Exporting...' : 'Export All (4 Files)'}
                      </button>
                      {(
                        [
                          ['island_glb', 'island.glb'],
                          ['shadow_glb', 'island_shadow.glb'],
                          ['tile_json', 'tile.json'],
                          ['navmesh', 'navmesh.txt'],
                        ] as const
                      ).map(([target, label]) => (
                        <button
                          key={target}
                          type="button"
                          disabled={exportingMap !== null}
                          onClick={() => void onClickExportMap(target)}
                          className="rounded-[3px] border border-[#8E6D43]/40 bg-[#1B1310] px-2.5 py-1.5 font-mono text-[11px] text-[#E8D6B9] transition-colors hover:border-[#E5B869] hover:text-[#FFF3DB] disabled:opacity-50 whitespace-nowrap"
                        >
                          {exportingMap === target ? '...' : label}
                        </button>
                      ))}
                    </div>

                    {mapStatusNote && (
                      <div className="rounded-[3px] border border-[#3F7A4D]/45 bg-[#121D15] px-3 py-1.5 font-mono text-[11px] text-[#D3E5D6]">
                        {mapStatusNote}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
