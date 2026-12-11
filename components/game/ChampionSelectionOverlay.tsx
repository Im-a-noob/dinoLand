'use client';

import React from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Award,
  Bone,
  Box,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  Crown,
  Droplets,
  Egg,
  Flame,
  FlaskConical,
  Footprints,
  Gauge,
  Hammer,
  Home,
  Lock,
  Palette,
  Play,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Shield,
  Skull,
  Snowflake,
  Sparkles,
  Swords,
  Users,
  Volume2,
  VolumeX,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import type { DinoSimEngine } from '@/lib/dino/engine';
import {
  BiomeZoneId,
  HudSnapshot,
  QualityTier,
  QUEST_CATALOG,
  SKIN_CATALOG,
  SKIN_PACKS,
  SkinPackId,
  SkinPalette,
  SPECIES_CATALOG,
  SPECIES_LIST,
  SpeciesConfig,
  SpeciesId,
  SavedProgress,
  TextureScale,
} from '@/lib/dino/types';
import {
  ActionSkillSlot,
  LiquidOrb,
} from '@/components/DiabloHud';

import { ActiveDrawer, SettingsTab } from './gameUiTypes';

const SPECIES_EGG_THEMES: Record<
  SpeciesId,
  { shell: string; shade: string; spot: string }
> = {
  trex: { shell: '#F97316', shade: '#9A3412', spot: '#FDE047' },
  raptor: { shell: '#EF4444', shade: '#7F1D1D', spot: '#FCA5A5' },
  triceratops: { shell: '#84CC16', shade: '#3F6212', spot: '#FEF08A' },
  spinosaurus: { shell: '#06B6D4', shade: '#155E75', spot: '#A5F3FC' },
  pteranodon: { shell: '#38BDF8', shade: '#075985', spot: '#E0F2FE' },
  quetzalcoatlus: { shell: '#F59E0B', shade: '#92400E', spot: '#FEF3C7' },
  mosasaurus: { shell: '#0EA5E9', shade: '#0C4A6E', spot: '#7DD3FC' },
  plesiosaurus: { shell: '#2DD4BF', shade: '#115E59', spot: '#CCFBF1' },
  titanosaurus: { shell: '#34D399', shade: '#065F46', spot: '#D1FAE5' },
  stegosaurus: { shell: '#A855F7', shade: '#581C87', spot: '#FDE047' },
  ankylosaurus: { shell: '#FBBF24', shade: '#78350F', spot: '#EA580C' },
  parasaurolophus: { shell: '#22C55E', shade: '#14532D', spot: '#FDE047' },
};

function SpottedEggIcon({ speciesId }: { speciesId: SpeciesId }) {
  const theme = SPECIES_EGG_THEMES[speciesId];
  return (
    <svg
      viewBox="0 0 28 34"
      className="h-7 w-6 shrink-0 drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`egg-${speciesId}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={theme.shell} />
          <stop offset="100%" stopColor={theme.shade} />
        </linearGradient>
      </defs>
      <path
        d="M14 2C8.4 2 3.5 11.2 3.5 19.6C3.5 26.8 8.1 32 14 32C19.9 32 24.5 26.8 24.5 19.6C24.5 11.2 19.6 2 14 2Z"
        fill={`url(#egg-${speciesId})`}
        stroke="#FFF7ED"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />
      <circle cx="10.2" cy="12.5" r="2.2" fill={theme.spot} fillOpacity="0.88" />
      <circle cx="17.8" cy="17" r="2.6" fill={theme.spot} fillOpacity="0.85" />
      <circle cx="10.8" cy="24.2" r="2.1" fill={theme.spot} fillOpacity="0.82" />
      <ellipse cx="10" cy="8.5" rx="2.1" ry="3.4" transform="rotate(-18 10 8.5)" fill="#FFFFFF" fillOpacity="0.32" />
    </svg>
  );
}

export function ChampionSelectionOverlay({
  hud,
  saved,
  drawer,
  setDrawer,
  onOpenSettings,
  activeSpecies,
  kit,
  activeSkin,
  unlockedSkins,
  menuSkinPack,
  setMenuSkinPack,
  menuPackSkins,
  marvelSkins,
  primalSkins,
  unlockedMarvelCount,
  allMarvelUnlocked,
  peacefulMode,
  handleTogglePeaceful,
  onOpenCoop,
  handleSelectSpecies,
  handleSelectSkin,
  handleUnlockAllMarvelSkins,
  handleStartPlay,
  muted,
  handleToggleMute,
}: {
  hud: HudSnapshot | null;
  saved: SavedProgress;
  drawer: ActiveDrawer;
  setDrawer: React.Dispatch<React.SetStateAction<ActiveDrawer>>;
  onOpenSettings: (tab?: SettingsTab) => void;
  activeSpecies: SpeciesConfig;
  kit: SpeciesConfig['combatKit'];
  activeSkin: SkinPalette;
  unlockedSkins: string[];
  menuSkinPack: SkinPackId;
  setMenuSkinPack: React.Dispatch<React.SetStateAction<SkinPackId>>;
  menuPackSkins: SkinPalette[];
  marvelSkins: SkinPalette[];
  primalSkins: SkinPalette[];
  unlockedMarvelCount: number;
  allMarvelUnlocked: boolean;
  peacefulMode: boolean;
  handleTogglePeaceful: () => void;
  onOpenCoop: () => void;
  handleSelectSpecies: (id: SpeciesId) => void;
  handleSelectSkin: (skinId: string) => void;
  handleUnlockAllMarvelSkins: () => void;
  handleStartPlay: () => void;
  muted: boolean;
  handleToggleMute: () => void;
}) {
  return (
    <>
      {/* DIABLO III HERO / CHAMPION SELECTION OVERLAY (Bottom Sheet on Mobile so 3D Turntable Stays Visible) */}
      <AnimatePresence>
        {hud && hud.mode === 'menu' && drawer !== 'forge' && (
          <motion.section
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 18 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none fixed inset-0 z-20 flex items-end md:items-center p-2.5 sm:p-8"
          >
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="d3-stone-panel d3-scroll pointer-events-auto w-full max-w-[450px] max-h-[62dvh] md:max-h-[90dvh] overflow-y-auto rounded-t-[8px] md:rounded-[4px] p-4 sm:p-6"
            >
              {/* Mobile Bottom-Sheet Drag Handle */}
              <div className="flex justify-center pb-2 md:hidden">
                <div className="h-1 w-10 rounded-full bg-[#9A7544]/45" />
              </div>

              <div className="flex items-start justify-between gap-3 border-b border-[#9A7544]/30 pb-2.5 sm:pb-3.5">
                <div>
                  <p className="text-[11px] sm:text-xs font-medium text-[#B8A182]">
                    Prehistoric Sanctuary · Action RPG 3D
                  </p>
                  <h1 className="mt-0.5 sm:mt-1 font-display text-xl sm:text-3xl font-extrabold tracking-wide text-[#F5E6CC]">
                    Dino Simulator
                  </h1>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onOpenCoop}
                    title="Chơi chung Co-op với Bố/Mẹ hoặc Bạn bè"
                    className={`flex h-11 sm:h-10 items-center gap-1.5 rounded-[3px] border px-2.5 text-xs font-bold transition-colors ${
                      hud.coop.connected
                        ? 'border-[#38BDF8]/75 bg-[#0C2A44] text-[#7DD3FC]'
                        : 'border-[#9A7544]/55 bg-[#19110D] text-[#E6D3B3] hover:border-[#38BDF8]/75 hover:text-[#7DD3FC]'
                    }`}
                  >
                    <Users className="h-4 w-4" />
                    <span>
                      {hud.coop.connected
                        ? `Phòng ${hud.coop.roomCode}`
                        : 'Chơi chung'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                    className="d3-bevel-slot flex h-11 w-11 sm:h-10 sm:w-10 items-center justify-center rounded-[3px] text-[#E6D3B3] transition-colors hover:border-[#E5B869]"
                  >
                    {muted ? (
                      <VolumeX className="h-4 w-4" />
                    ) : (
                      <Volume2 className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <p className="hidden sm:block mt-3 text-sm leading-relaxed text-[#C9B9A3]">
                Unleash 3-hit combos, build Fury for devastating finishers, slay
                Elite predators for glowing spoils, and ascend to Alpha Adult.
              </p>

              <div className="hidden sm:block d3-brass-rule mt-3.5" />

              {/* Kid-Friendly Peaceful Mode Toggle */}
              <button
                type="button"
                onClick={handleTogglePeaceful}
                className={`mt-2.5 sm:mt-3.5 flex w-full items-center justify-between gap-2.5 rounded-[4px] border px-3 py-2 text-left transition-all ${
                  peacefulMode
                    ? 'border-[#34D399]/65 bg-gradient-to-r from-[#064E3B]/70 via-[#065F46]/45 to-[#0D1A16] text-[#D1FAE5]'
                    : 'border-[#F59E0B]/55 bg-gradient-to-r from-[#451A03]/70 via-[#29130A] to-[#140C09] text-[#FDE68A]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                      peacefulMode
                        ? 'border-[#34D399]/70 bg-[#059669]/30 text-[#6EE7B7]'
                        : 'border-[#F59E0B]/60 bg-[#D97706]/25 text-[#FBBF24]'
                    }`}
                  >
                    {peacefulMode ? (
                      <Shield className="h-3.5 w-3.5" />
                    ) : (
                      <Swords className="h-3.5 w-3.5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div className="font-display text-xs sm:text-[13px] font-bold truncate">
                      {peacefulMode
                        ? 'Chế độ Bé Chơi: BẬT (An toàn)'
                        : 'Chế độ Chiến Đấu: BẬT'}
                    </div>
                    <div className="text-[10px] opacity-85 truncate">
                      {peacefulMode
                        ? 'Khủng long quanh đảo hiền hòa, không cắn bé'
                        : 'Thú săn mồi hoang dã chủ động tấn công'}
                    </div>
                  </div>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                    peacefulMode
                      ? 'border-[#6EE7B7]/60 bg-[#10B981]/25 text-[#A7F3D0]'
                      : 'border-[#FBBF24]/50 bg-[#F59E0B]/20 text-[#FDE68A]'
                  }`}
                >
                  {peacefulMode ? 'BẬT' : 'TẮT'}
                </span>
              </button>

              {/* Champion Species Grid */}
              <div className="mt-2.5 sm:mt-3.5">
                <div className="flex items-center justify-between text-xs text-[#A9957B]">
                  <span className="font-display font-bold tracking-wide text-[#EED9B7]">
                    Chọn Trứng Khủng Long ({SPECIES_LIST.length})
                  </span>
                  <span className="font-mono tabular-nums text-[#F5C16C]">
                    {hud.dna} DNA Banked
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5 sm:gap-2">
                  {SPECIES_LIST.map((sp) => {
                    const selected = hud.species === sp.id;
                    const domainBadge =
                      sp.domain === 'sky'
                        ? {
                            label: 'SKY',
                            cls: 'border-[#38BDF8]/55 bg-[#0C2338] text-[#7DD3FC]',
                          }
                        : sp.domain === 'aquatic'
                          ? {
                              label: 'AQUATIC',
                              cls: 'border-[#2DD4BF]/55 bg-[#0A2624] text-[#5EEAD4]',
                            }
                          : {
                              label: 'LAND',
                              cls: 'border-[#D97706]/45 bg-[#22150D] text-[#F5C16C]',
                            };
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() => handleSelectSpecies(sp.id)}
                        className={`min-h-[52px] flex items-center gap-2 rounded-[3px] border px-2 py-2 sm:px-2.5 sm:py-2 text-left transition-all ${
                          selected
                            ? 'border-[#E5B869] bg-gradient-to-b from-[#2B1D16] to-[#1A110D] shadow-[inset_0_0_14px_rgba(245,158,11,0.16)]'
                            : 'border-[#7A5E3D]/30 bg-[#120D0B] hover:border-[#B58C52]/65'
                        }`}
                      >
                        <SpottedEggIcon speciesId={sp.id} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <div className="truncate font-display text-xs sm:text-sm font-bold text-[#F5E6CC]">
                              {sp.name}
                            </div>
                            <span
                              className={`shrink-0 rounded-[2px] border px-1 py-0.2 font-mono text-[8px] font-bold tracking-wider ${domainBadge.cls}`}
                            >
                              {domainBadge.label}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate text-[10px] sm:text-[10.5px] text-[#B69F80]">
                            {sp.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="d3-brass-rule mt-3 sm:mt-4" />

              {/* Active Champion Combat Kit & Attributes (Unboxed Hairline Section) */}
              <div className="mt-2.5 sm:mt-3.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-display font-bold text-[#F5C16C]">
                    {activeSpecies.archetype}
                  </span>
                  <span className="text-[#B8A68E] capitalize">
                    {activeSpecies.diet} · Best{' '}
                    <span className="font-mono tabular-nums text-[#F5C16C]">
                      {saved.bestGrowthBySpecies[activeSpecies.id] ?? 0}%
                    </span>
                  </span>
                </div>

                {/* Signature Skills Preview */}
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#D7C7B0]">
                  <span className="font-semibold text-[#F5E6CC]">
                    {kit.primaryName}
                  </span>
                  <span className="text-[#7A6650]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#F59E0B]">{kit.heavyName}</span>
                  <span className="text-[#7A6650]" aria-hidden="true">
                    ·
                  </span>
                  <span>{kit.whirlName}</span>
                </div>

                <div className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  {(
                    [
                      ['Power', activeSpecies.stats.power],
                      ['Speed', activeSpecies.stats.speed],
                      ['Defense', activeSpecies.stats.defense],
                      ['Aquatic', activeSpecies.stats.aquatic],
                    ] as const
                  ).map(([label, val]) => (
                    <div key={label}>
                      <div className="flex justify-between text-[11px] text-[#B3A086]">
                        <span>{label}</span>
                        <span className="font-mono tabular-nums text-[#F5E6CC]">
                          {val}
                        </span>
                      </div>
                      <div className="mt-1 h-1 w-full overflow-hidden rounded-[1px] bg-[#241914]">
                        <div
                          className="h-full bg-gradient-to-r from-[#991B1B] via-[#DC2626] to-[#F59E0B]"
                          style={{ width: `${val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Skin Pack & Superhero Suit Selector */}
              <div className="mt-3 rounded-[3px] border border-[#8E6D43]/35 bg-[#120D0B] p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1 rounded-[2px] border border-[#7A5E3D]/40 bg-[#0B0807] p-0.5">
                    {(['marvel_heroes', 'primal'] as const).map((packId) => {
                      const pk = SKIN_PACKS[packId];
                      const selected = menuSkinPack === pk.id;
                      const isMarvel = pk.id === 'marvel_heroes';
                      return (
                        <button
                          key={pk.id}
                          type="button"
                          onClick={() => setMenuSkinPack(pk.id)}
                          className={`flex items-center gap-1 rounded-[2px] px-2 py-1 text-[10.5px] font-display font-bold tracking-wide transition-colors ${
                            selected
                              ? isMarvel
                                ? 'bg-gradient-to-r from-[#B91C1C] to-[#1D4ED8] text-[#FFF7E8] shadow-[0_0_10px_rgba(220,38,38,0.4)]'
                                : 'bg-[#9A6B2F] text-[#FFF7E8]'
                              : 'text-[#BFA98E] hover:text-[#FFF3DB]'
                          }`}
                        >
                          {isMarvel ? (
                            <Zap className="h-3 w-3 text-[#FACC15]" />
                          ) : (
                            <Palette className="h-3 w-3 text-[#E5B869]" />
                          )}
                          <span>
                            {isMarvel ? 'Marvel Heroes' : 'Primal Wilds'}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {menuSkinPack === 'marvel_heroes' && !allMarvelUnlocked ? (
                    <button
                      type="button"
                      onClick={handleUnlockAllMarvelSkins}
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[#FACC15]/70 bg-gradient-to-r from-[#991B1B] to-[#B45309] px-2 py-0.5 text-[10px] font-bold text-[#FEF08A] transition-all hover:brightness-115"
                    >
                      <Sparkles className="h-2.5 w-2.5" />
                      Unlock All Heroes
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenSettings('wardrobe')}
                      className="text-[10.5px] font-semibold text-[#E5B869] hover:underline"
                    >
                      Wardrobe ({unlockedSkins.length}/{SKIN_CATALOG.length})
                    </button>
                  )}
                </div>

                {/* Active Skin Metadata Bar */}
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px]">
                  <div className="min-w-0 truncate">
                    <span className="font-semibold text-[#F5E6CC]">
                      {activeSkin.name}
                    </span>
                    {activeSkin.heroTitle && (
                      <span className="ml-1.5 text-[#38BDF8]">
                        · {activeSkin.heroTitle}
                      </span>
                    )}
                  </div>
                  {activeSkin.heroGadgetLabel && (
                    <span className="shrink-0 rounded-[2px] border border-[#38BDF8]/40 bg-[#0C1928] px-1.5 py-0.5 font-mono text-[9.5px] text-[#7DD3FC]">
                      3D: {activeSkin.heroGadgetLabel}
                    </span>
                  )}
                </div>

                {/* Swatch Row for Selected Skin Pack */}
                <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {menuPackSkins.map((sk) => {
                    const isUnlocked = unlockedSkins.includes(sk.id);
                    const isActive = hud.skinId === sk.id;
                    return (
                      <button
                        key={sk.id}
                        type="button"
                        onClick={() => handleSelectSkin(sk.id)}
                        title={
                          isUnlocked
                            ? `${sk.name}${sk.heroGadgetLabel ? ` · ${sk.heroGadgetLabel}` : ''}`
                            : `${sk.name} (${sk.costDna} DNA)`
                        }
                        className={`relative flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center overflow-hidden rounded-full border-2 transition-transform hover:scale-110 ${
                          isActive
                            ? 'border-[#FACC15] scale-110 shadow-[0_0_10px_rgba(250,204,21,0.75)]'
                            : 'border-[#3A2B1E]'
                        }`}
                        style={{
                          background: `linear-gradient(135deg, ${sk.primary} 52%, ${sk.secondary} 52%, ${sk.accent} 95%)`,
                        }}
                      >
                        {!isUnlocked && (
                          <div className="flex h-full w-full items-center justify-center bg-[#090706]/55">
                            <Lock className="h-3 w-3 text-[#F5E6CC]" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Diablo Crimson CTA + Studio / Lab Navigation Grid */}
              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleStartPlay}
                  className="min-h-[48px] w-full flex items-center justify-center gap-2 rounded-[3px] border border-[#E5B869] bg-gradient-to-b from-[#A81C1C] via-[#861313] to-[#5C0A0A] px-4 py-3 font-display text-sm font-bold tracking-wider text-[#FFF3DB] shadow-[0_6px_18px_rgba(139,18,18,0.5),inset_0_1px_0_rgba(255,220,168,0.3)] transition-all hover:brightness-115 active:scale-[0.98] whitespace-nowrap"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Hatch &amp; Play
                </button>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  <Link
                    href={`/canvas-physics?species=${hud.species}`}
                    title="Open standalone HTML5 2D Canvas core physics loop"
                    className="d3-bevel-slot min-h-[40px] flex items-center justify-center gap-1.5 rounded-[3px] px-2.5 py-2 text-xs font-semibold text-[#FDE68A] transition-colors hover:border-[#E5B869] whitespace-nowrap"
                  >
                    <Activity className="h-3.5 w-3.5 text-[#F5C16C] shrink-0" />
                    2D Canvas
                  </Link>
                  <Link
                    href={`/design?species=${hud.species}&skin=${hud.skinId}`}
                    title="Open dedicated 3D Mesh Design Studio"
                    className="d3-bevel-slot min-h-[40px] flex items-center justify-center gap-1.5 rounded-[3px] px-2.5 py-2 text-xs font-semibold text-[#FDE68A] transition-colors hover:border-[#E5B869] whitespace-nowrap"
                  >
                    <Box className="h-3.5 w-3.5 text-[#F5C16C] shrink-0" />
                    Studio
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      setDrawer((d) => (d === 'forge' ? null : 'forge'))
                    }
                    className="d3-bevel-slot min-h-[40px] flex items-center justify-center gap-1.5 rounded-[3px] px-2.5 py-2 text-xs font-semibold text-[#E8D6B9] transition-colors hover:border-[#E5B869] whitespace-nowrap"
                  >
                    <Hammer className="h-3.5 w-3.5 text-[#F5C16C] shrink-0" />
                    Forge
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDrawer((d) => (d === 'physics' ? null : 'physics'))
                    }
                    className="d3-bevel-slot min-h-[40px] flex items-center justify-center gap-1.5 rounded-[3px] px-2.5 py-2 text-xs font-semibold text-[#E8D6B9] transition-colors hover:border-[#E5B869] whitespace-nowrap"
                  >
                    <Bone className="h-3.5 w-3.5 text-[#F5C16C] shrink-0" />
                    Physics
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDrawer((d) => (d === 'skills' ? null : 'skills'))
                    }
                    className={`d3-bevel-slot min-h-[40px] flex items-center justify-center gap-1.5 rounded-[3px] px-2.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                      hud.skillPoints > 0
                        ? 'border-[#F5C16C] text-[#FDE68A]'
                        : 'text-[#E8D6B9] hover:border-[#E5B869]'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#F5C16C] shrink-0" />
                    Skills{hud.skillPoints > 0 ? ` (${hud.skillPoints})` : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenSettings('graphics')}
                    aria-label="Settings and Graphics"
                    className="d3-bevel-slot min-h-[40px] flex items-center justify-center gap-1.5 rounded-[3px] px-2.5 py-2 text-xs font-semibold text-[#E8D6B9] transition-colors hover:border-[#E5B869] whitespace-nowrap"
                  >
                    <Gauge className="h-3.5 w-3.5 text-[#F5C16C] shrink-0" />
                    Settings
                  </button>
                </div>
              </div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* HATCHING SEQUENCE CAPTION */}
      <AnimatePresence>
        {hud && hud.mode === 'hatching' && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="d3-stone-panel pointer-events-none fixed bottom-12 left-1/2 z-20 -translate-x-1/2 rounded-[4px] px-6 py-3 text-center"
          >
            <div className="font-display text-lg font-bold tracking-wide text-[#F5C16C]">
              Awakening {activeSpecies.name}...
            </div>
            <div className="text-xs text-[#C7B69E]">
              Breaking out of the valley sanctuary egg
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
