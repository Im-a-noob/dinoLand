'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { AnimatePresence, motion } from 'motion/react';
import {
  BedDouble,
  CloudRain,
  Compass,
  Egg,
  Moon,
  RotateCcw,
  ScrollText,
  Search,
  Shield,
  Sun,
  Swords,
  Users,
} from 'lucide-react';
import {
  createPreloadedGameAssetManager,
  DinoSimEngine,
} from '@/lib/dino/engine';
import type { AssetLoadProgress } from '@/lib/dino/assetManager';
import { loadProgress } from '@/lib/dino/storage';
import {
  BiomeZoneId,
  CombatOverlayFrame,
  getSkinById,
  HudSnapshot,
  PhysicsIkConfig,
  QualityTier,
  SavedProgress,
  SKIN_CATALOG,
  SkinPackId,
  SPECIES_CATALOG,
  SpeciesId,
  TextureScale,
  ToastNotice,
} from '@/lib/dino/types';
import {
  BossTargetBar,
  CombatOverlay,
  SanctuaryMinimap,
} from '@/components/DiabloHud';
import {
  ActiveDrawer,
  ChampionSelectionOverlay,
  CoopRoomModal,
  DesktopActionDock,
  MobileControlDeck,
  MobileTopCombatHud,
  SettingsTab,
  TopLeftHeroStrip,
} from '@/components/game';

const SkillTreeModal = dynamic(
  () => import('@/components/SkillTreeModal').then((m) => m.SkillTreeModal),
  { ssr: false },
);
const CharacterForgeModal = dynamic(
  () =>
    import('@/components/CharacterForgeModal').then(
      (m) => m.CharacterForgeModal,
    ),
  { ssr: false },
);
const PhysicsLabDrawer = dynamic(() => import('@/components/PhysicsLabDrawer'), {
  ssr: false,
});
const SettingsPanelModal = dynamic(
  () =>
    import('@/components/game/SettingsPanelModal').then(
      (m) => m.SettingsPanelModal,
    ),
  { ssr: false },
);

export default function DinoGame() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DinoSimEngine | null>(null);

  const [saved, setSaved] = useState<SavedProgress>(() => loadProgress());
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [combatFrame, setCombatFrame] = useState<CombatOverlayFrame | null>(
    null,
  );
  const [drawer, setDrawer] = useState<ActiveDrawer>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('general');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [contextLost, setContextLost] = useState(false);
  const [assetLoad, setAssetLoad] = useState<AssetLoadProgress>({
    loaded: 0,
    total: 7,
    progress: 0,
    currentAsset: 'Preparing Prehistoric Assets',
    phase: 'loading',
    ready: false,
    elapsedMs: 0,
    failedAssets: [],
  });
  const [copiedMetrics, setCopiedMetrics] = useState(false);
  const [coopOpen, setCoopOpen] = useState(false);
  const [initialRoomCode, setInitialRoomCode] = useState<string | null>(null);
  const [menuSkinPack, setMenuSkinPack] =
    useState<SkinPackId>('marvel_heroes');
  const [wardrobeFilter, setWardrobeFilter] = useState<'all' | SkinPackId>(
    'all',
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const roomParam = new URLSearchParams(window.location.search).get('room');
    if (roomParam) {
      setInitialRoomCode(roomParam.toUpperCase());
      setCoopOpen(true);
    }
  }, []);

  // Mobile virtual joystick & touch combat state
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const joyTouchIdRef = useRef<number | null>(null);
  const holdAttackTimerRef = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);
  const [joySprinting, setJoySprinting] = useState(false);

  const pushToast = useCallback((notice: ToastNotice) => {
    setToasts((prev) => [...prev.slice(-2), notice]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== notice.id));
    }, 3600);
  }, []);

  // Mount Three.js WebGL Engine once in isolated ref container after preloading assets
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    let cancelled = false;
    let engine: DinoSimEngine | null = null;
    let syncTimer: number | null = null;

    const initial = loadProgress();
    void createPreloadedGameAssetManager(initial.qualityTier, (progress) => {
      if (cancelled) return;
      setAssetLoad({
        ...progress,
        progress: Math.min(0.84, progress.progress * 0.84),
        ready: false,
      });
    }).then((assetManager) => {
      if (cancelled) {
        assetManager.dispose();
        return;
      }
      engine = new DinoSimEngine(
        mount,
        initial,
        {
          onHudUpdate: (snapshot) => {
            setHud(snapshot);
          },
          onCombatOverlayUpdate: (frame) => {
            setCombatFrame(frame);
          },
          onToast: (notice) => {
            pushToast(notice);
          },
          onContextLost: (lost) => {
            setContextLost(lost);
          },
          onAssetProgress: (progress) => {
            if (!cancelled) {
              setAssetLoad(progress);
            }
          },
        },
        assetManager,
      );
      engineRef.current = engine;
      syncTimer = window.setTimeout(() => {
        setSaved(initial);
        setMuted(initial.muted);
      }, 0);
    });

    return () => {
      cancelled = true;
      if (syncTimer !== null) {
        window.clearTimeout(syncTimer);
      }
      if (holdAttackTimerRef.current !== null) {
        window.clearInterval(holdAttackTimerRef.current);
      }
      if (engine) {
        engine.dispose();
      }
      engineRef.current = null;
    };
  }, [pushToast]);

  // Global keyboard shortcuts: O Settings, H Cinema Mode, K Skill Tree, B Character Forge, P Physics Lab, Escape Close
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
      ) {
        return;
      }
      if (e.code === 'KeyO') {
        setDrawer((prev) => (prev === 'settings' ? null : 'settings'));
      } else if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      } else if (e.code === 'KeyK') {
        setDrawer((prev) => (prev === 'skills' ? null : 'skills'));
      } else if (e.code === 'KeyB') {
        setDrawer((prev) => (prev === 'forge' ? null : 'forge'));
      } else if (e.code === 'KeyP') {
        setDrawer((prev) => (prev === 'physics' ? null : 'physics'));
      } else if (e.code === 'Escape') {
        setDrawer(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Sync live turntable studio camera when Character Forge drawer opens/closes
  useEffect(() => {
    engineRef.current?.setForgeTurntableMode(drawer === 'forge');
  }, [drawer]);

  const handleOpenSettings = useCallback(
    (tab?: SettingsTab) => {
      if (tab) {
        if (drawer === 'settings' && settingsTab === tab) {
          setDrawer(null);
        } else {
          setSettingsTab(tab);
          setDrawer('settings');
        }
      } else {
        setDrawer((prev) => (prev === 'settings' ? null : 'settings'));
      }
    },
    [drawer, settingsTab],
  );

  const handleUpdatePhysicsIk = useCallback(
    (patch: Partial<PhysicsIkConfig>) => {
      engineRef.current?.setPhysicsIkConfig(patch);
      setSaved(loadProgress());
    },
    [],
  );

  const handleSelectSpecies = (id: SpeciesId) => {
    engineRef.current?.selectSpecies(id);
    setSaved(loadProgress());
  };

  const handleSelectSkin = (skinId: string) => {
    engineRef.current?.selectOrUnlockSkin(skinId);
    setSaved(loadProgress());
  };

  const handleUnlockAllMarvelSkins = () => {
    engineRef.current?.unlockAllMarvelSkins();
    setSaved(loadProgress());
  };

  const handleStartPlay = () => {
    setDrawer(null);
    engineRef.current?.startHatchAndPlay();
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.setMuted(next);
  };

  const handleSetQuality = (tier: QualityTier) => {
    engineRef.current?.setQualityTier(tier);
    setSaved(loadProgress());
  };

  const handleRunBenchmark = () => {
    if (hud?.perf.benchmarkRunning) {
      engineRef.current?.stopBenchmark();
    } else {
      engineRef.current?.runBenchmark(8);
    }
  };

  const handleCopyMetrics = () => {
    const engine = engineRef.current;
    if (!engine) return;
    const payload = JSON.stringify(
      {
        cdp: engine.getCdpSnapshot(),
        assets: engine.getAssetReport(),
      },
      null,
      2,
    );
    navigator.clipboard?.writeText(payload).catch(() => {});
    setCopiedMetrics(true);
    window.setTimeout(() => setCopiedMetrics(false), 1800);
  };

  const handleSetTextureScale = (scale: TextureScale) => {
    engineRef.current?.setTextureScale(scale);
  };

  const handleLoadZone = (zoneId: BiomeZoneId) => {
    engineRef.current?.loadZone(zoneId);
  };

  const handleEvictZone = (zoneId: BiomeZoneId) => {
    engineRef.current?.evictZone(zoneId);
  };

  const handleLoadAllZones = () => {
    engineRef.current?.loadAllZones();
  };

  const handleClearAssetCache = async () => {
    await engineRef.current?.clearAssetCache();
  };

  // Multi-touch virtual thumbstick handlers (tracks dedicated touch.identifier)
  const handleJoyStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const touch = e.changedTouches[0];
    if (!touch) return;
    joyTouchIdRef.current = touch.identifier;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    joyOriginRef.current = { x: cx, y: cy };
    setJoyActive(true);

    // Immediately compute initial deflection from center
    const maxR = 40;
    const dx = touch.clientX - cx;
    const dy = touch.clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 3 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 3 ? Math.sin(angle) * clamped : 0;
    const sprinting = dist > maxR * 0.78;
    setJoyKnob({ x: kx, y: ky });
    setJoySprinting(sprinting);
    engineRef.current?.setTouchInput(kx / maxR, -ky / maxR, sprinting);
  };

  const handleJoyMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const origin = joyOriginRef.current;
    const activeId = joyTouchIdRef.current;
    if (!origin || activeId === null) return;

    let matchedTouch: React.Touch | null = null;
    for (let i = 0; i < e.touches.length; i++) {
      if (e.touches[i].identifier === activeId) {
        matchedTouch = e.touches[i];
        break;
      }
    }
    if (!matchedTouch) return;

    const maxR = 40;
    const dx = matchedTouch.clientX - origin.x;
    const dy = matchedTouch.clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    const sprinting = dist > maxR * 0.78;
    setJoyKnob({ x: kx, y: ky });
    setJoySprinting(sprinting);
    engineRef.current?.setTouchInput(kx / maxR, -ky / maxR, sprinting);
  };

  const handleJoyEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const activeId = joyTouchIdRef.current;
    if (activeId !== null) {
      let ended = false;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === activeId) {
          ended = true;
          break;
        }
      }
      if (!ended && e.touches.length > 0) return;
    }
    joyTouchIdRef.current = null;
    joyOriginRef.current = null;
    setJoyActive(false);
    setJoySprinting(false);
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setTouchInput(0, 0, false);
  };

  // Continuous hold-to-combo with Wild Rift auto-aim on mobile Primary Attack button
  const startMobileAttackHold = (e: React.PointerEvent) => {
    e.stopPropagation();
    engineRef.current?.triggerAttackAutoAim();
    if (holdAttackTimerRef.current !== null) {
      window.clearInterval(holdAttackTimerRef.current);
    }
    holdAttackTimerRef.current = window.setInterval(() => {
      engineRef.current?.triggerAttackAutoAim();
    }, 180);
  };

  const stopMobileAttackHold = (e?: React.PointerEvent) => {
    e?.stopPropagation();
    if (holdAttackTimerRef.current !== null) {
      window.clearInterval(holdAttackTimerRef.current);
      holdAttackTimerRef.current = null;
    }
  };

  const activeSpecies = hud ? SPECIES_CATALOG[hud.species] : SPECIES_CATALOG.trex;
  const kit = activeSpecies.combatKit;
  const unlockedSkins = saved.unlockedSkins;
  const lowHealth = hud ? hud.health / Math.max(1, hud.maxHealth) <= 0.28 : false;

  const activeSkin = getSkinById(hud ? hud.skinId : saved.selectedSkin);
  const menuPackSkins = SKIN_CATALOG.filter((s) => s.packId === menuSkinPack);
  const marvelSkins = SKIN_CATALOG.filter((s) => s.packId === 'marvel_heroes');
  const primalSkins = SKIN_CATALOG.filter((s) => s.packId === 'primal');
  const unlockedMarvelCount = marvelSkins.filter((s) =>
    unlockedSkins.includes(s.id),
  ).length;
  const allMarvelUnlocked = unlockedMarvelCount === marvelSkins.length;
  const visibleWardrobeSkins =
    wardrobeFilter === 'all'
      ? SKIN_CATALOG
      : SKIN_CATALOG.filter((s) => s.packId === wardrobeFilter);

  const handleTogglePeaceful = () => {
    const next = !(hud?.peacefulMode ?? saved.peacefulMode ?? true);
    engineRef.current?.setPeacefulMode(next);
    setSaved((prev) => ({ ...prev, peacefulMode: next }));
  };

  const handleContextualTrigger = () => {
    engineRef.current?.triggerContextualAction();
  };

  const interactKey =
    hud?.desktopControlScheme === 'moba_qwer' ? 'G' : 'E';
  const nestKey =
    hud?.desktopControlScheme === 'moba_qwer' ? 'G' : 'N';

  const contextualPrompt = hud
    ? hud.canActivateShrine
      ? {
          label: `Activate ${hud.nearbyShrineLabel ?? 'Primal Shrine'}`,
          key: interactKey,
          clickable: true,
        }
      : hud.canCollectWildEgg
        ? {
            label: 'Nhặt Trứng Bí Mật',
            key: interactKey,
            clickable: true,
          }
        : hud.canEatExoticFruit
          ? {
              label: `Eat ${hud.nearbyExoticFruitLabel ?? 'Exotic Fruit'}`,
              key: interactKey,
              clickable: true,
            }
          : hud.canShakeTree
            ? {
                label: 'Húc Cây Chuối',
                key: interactKey,
                clickable: true,
              }
            : hud.canMudBath
              ? { label: 'Mud Bath (Camouflage)', key: interactKey, clickable: true }
              : hud.canSharpenClaws
                ? { label: 'Sharpen Claws (+25% DMG)', key: interactKey, clickable: true }
                : hud.canDrink
                  ? { label: 'Drink Water', key: interactKey, clickable: true }
                  : hud.canEat
                    ? { label: 'Feast on Spoils', key: interactKey, clickable: true }
                    : hud.canForage
                      ? { label: 'Forage Berries', key: interactKey, clickable: true }
                      : hud.canLayEgg
                        ? { label: 'Lay Pack Egg (20 DNA)', key: nestKey, clickable: true }
                        : hud.canBuildNest
                          ? { label: 'Build Sanctuary Nest', key: nestKey, clickable: true }
                          : hud.chaseTargetName
                            ? { label: `Pursuing ${hud.chaseTargetName}`, key: null, clickable: false }
                            : null
    : null;

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#0D0A09] touch-none select-none">
      {/* Dedicated Isolated WebGL Canvas Host */}
      <div
        ref={canvasMountRef}
        className="fixed inset-0 w-full h-full cursor-crosshair active:cursor-grabbing"
        aria-label="3D Prehistoric Dinosaur World Viewport"
      />

      {/* Asset Preload Gate Overlay (hides canvas until textures, audio & shaders are ready) */}
      <AnimatePresence>
        {!assetLoad.ready && (
          <motion.div
            key="asset-preload-gate"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0D0A09] px-6 text-center"
          >
            <div className="w-full max-w-sm rounded-[4px] border border-[#8E6D43]/45 bg-[#140F0D] px-6 py-5 shadow-[0_20px_50px_rgba(0,0,0,0.85)]">
              <div className="font-display text-lg font-bold tracking-wide text-[#F5C16C]">
                Loading Prehistoric Island
              </div>
              <div className="mt-1.5 flex items-center justify-between text-xs text-[#C7B69E]">
                <span className="truncate pr-3">{assetLoad.currentAsset}</span>
                <span className="shrink-0 font-mono tabular-nums text-[#F5C16C]">
                  {Math.round(Math.max(0, Math.min(1, assetLoad.progress)) * 100)}%
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-[2px] border border-[#8E6D43]/40 bg-[#0B0807]">
                <div
                  className="h-full bg-gradient-to-r from-[#92400E] via-[#D97706] to-[#F5C16C] transition-[width] duration-150"
                  style={{
                    width: `${Math.round(Math.max(4, Math.min(100, assetLoad.progress * 100)))}%`,
                  }}
                />
              </div>
              <div className="mt-2 text-[11px] text-[#8E7D6B]">
                Preloading textures, foliage maps &amp; audio buffers
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 60 FPS Combat Overlay: Floating Damage Numbers, Blood Vignette, Massacre Streak */}
      {hud && hud.mode === 'playing' && (
        <CombatOverlay frame={combatFrame} lowHealth={lowHealth} />
      )}

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D0A09]/95 p-6">
          <div className="d3-stone-panel max-w-md rounded-[4px] p-6 text-center">
            <h2 className="font-display text-2xl font-bold text-[#F5C16C]">
              WebGL Context Interrupted
            </h2>
            <p className="mt-2 text-sm text-[#C7B8A2]">
              Your browser temporarily paused 3D hardware acceleration. Reload
              the viewport to restore the island.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center gap-2 rounded-[3px] border border-[#D4A75A] bg-gradient-to-b from-[#A31D1D] to-[#6B1111] px-5 py-2.5 font-display text-sm font-bold text-[#FFF3DB] transition-all hover:brightness-115 active:scale-[0.98]"
            >
              <RotateCcw className="h-4 w-4" />
              Restore 3D Viewport
            </button>
          </div>
        </div>
      )}


      <ChampionSelectionOverlay
        hud={hud}
        saved={saved}
        drawer={drawer}
        setDrawer={setDrawer}
        onOpenSettings={handleOpenSettings}
        activeSpecies={activeSpecies}
        kit={kit}
        activeSkin={activeSkin}
        unlockedSkins={unlockedSkins}
        menuSkinPack={menuSkinPack}
        setMenuSkinPack={setMenuSkinPack}
        menuPackSkins={menuPackSkins}
        marvelSkins={marvelSkins}
        primalSkins={primalSkins}
        unlockedMarvelCount={unlockedMarvelCount}
        allMarvelUnlocked={allMarvelUnlocked}
        peacefulMode={hud?.peacefulMode ?? saved.peacefulMode ?? true}
        handleTogglePeaceful={handleTogglePeaceful}
        onOpenCoop={() => setCoopOpen(true)}
        handleSelectSpecies={handleSelectSpecies}
        handleSelectSkin={handleSelectSkin}
        handleUnlockAllMarvelSkins={handleUnlockAllMarvelSkins}
        handleStartPlay={handleStartPlay}
        muted={muted}
        handleToggleMute={handleToggleMute}
      />

      {/* KID-FRIENDLY INTERACTIVE EGG HATCH PROMPT */}
      <AnimatePresence>
        {hud && hud.mode === 'hatching' && (
          <motion.div
            key="egg-hatch-prompt"
            initial={{ opacity: 0, y: 18, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.94 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-auto fixed bottom-12 left-1/2 z-30 -translate-x-1/2 flex flex-col items-center gap-2.5"
          >
            <button
              type="button"
              data-hud-interactive="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                engineRef.current?.tapHatchEgg();
              }}
              className="rounded-full border-2 border-[#FDE047] bg-gradient-to-b from-[#D97706] to-[#92400E] px-6 py-3 font-display text-sm sm:text-base font-bold text-[#FFFBEB] shadow-[0_10px_28px_rgba(0,0,0,0.75)] transition-transform hover:scale-105 active:scale-95 whitespace-nowrap"
            >
              Tap the Egg to Hatch! ({hud.hatchTaps}/{hud.hatchTapsRequired})
            </button>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: hud.hatchTapsRequired }).map((_, idx) => (
                <span
                  key={idx}
                  className={`h-2.5 w-6 rounded-full border transition-colors ${
                    idx < hud.hatchTaps
                      ? 'border-[#FDE047] bg-[#FACC15]'
                      : 'border-[#8E6D43]/60 bg-[#1B130E]/85'
                  }`}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* UNIFIED NON-OVERLAPPING MOBILE TOP COMBAT HUD (< md) */}
      <MobileTopCombatHud
        hud={hud}
        combatFrame={combatFrame}
        toasts={toasts}
        drawer={drawer}
        onOpenSettings={handleOpenSettings}
        activeSpecies={activeSpecies}
        engineRef={engineRef}
      />

      {/* DESKTOP TOP-LEFT HERO STRIP (>= md) */}
      <TopLeftHeroStrip
        hud={hud}
        drawer={drawer}
        onOpenSettings={handleOpenSettings}
        activeSpecies={activeSpecies}
        engineRef={engineRef}
      />

      {/* AUTO-POPUP CONTEXTUAL INTERACT PROMPT (Hidden Until Near Shrine / Water / Spoils / Berries / Nest) */}
      <AnimatePresence>
        {hud && hud.mode === 'playing' && !drawer && contextualPrompt && (
          <motion.button
            key={contextualPrompt.label}
            type="button"
            initial={{ opacity: 0, y: 10, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.94 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            data-hud-interactive="true"
            disabled={!contextualPrompt.clickable}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (contextualPrompt.clickable) {
                handleContextualTrigger();
              }
            }}
            className="pointer-events-auto fixed bottom-[166px] md:bottom-[88px] left-1/2 z-20 -translate-x-1/2 inline-flex min-h-[40px] md:min-h-0 items-center gap-2 rounded-full border border-[#E5B869]/85 bg-[#0B0807]/92 px-3.5 py-1.5 text-xs font-semibold text-[#FFF2D6] shadow-[0_6px_18px_rgba(0,0,0,0.82)] active:scale-95 transition-transform whitespace-nowrap"
          >
            <Compass className="h-3.5 w-3.5 shrink-0 text-[#F5C16C]" />
            <span>{contextualPrompt.label}</span>
            {contextualPrompt.key && (
              <span className="hidden md:inline rounded-[3px] border border-[#9A7544]/70 bg-[#1B130E] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#F5C16C]">
                {contextualPrompt.key}
              </span>
            )}
          </motion.button>
        )}
      </AnimatePresence>

      {/* TOP-CENTER DIABLO III BOSS / TARGET NAMEPLATE (Desktop >= md; Mobile renders inline in MobileTopCombatHud) */}
      {hud && hud.mode === 'playing' && hud.targetInfo && (
        <BossTargetBar target={hud.targetInfo} />
      )}

      {/* TOP-RIGHT SANCTUARY MINIMAP & COMPACT 1-LINE BOUNTY TRACKER (Desktop >= md; Mobile renders in MobileTopCombatHud) */}
      {hud && hud.mode === 'playing' && drawer !== 'physics' && (
        <aside className="pointer-events-none hidden md:flex fixed top-2.5 right-3 z-20 flex-col items-end gap-1.5 max-w-[175px]">
          <SanctuaryMinimap
            biome={hud.biome}
            coords={hud.playerPos}
            heading={hud.playerHeading}
            blips={hud.minimapBlips}
          />

          {/* Compact Ad-Free Day/Night & Rain Controls */}
          <div className="pointer-events-auto flex items-center gap-1 rounded-[3px] border border-[#8E6D43]/45 bg-[#0B0807]/85 px-1.5 py-1 text-[10.5px] font-medium text-[#E8D6B9]">
            <button
              type="button"
              data-hud-interactive="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                engineRef.current?.cycleTimeOfDay();
              }}
              title="Switch Dawn / Day / Sunset / Night"
              className="inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 capitalize hover:bg-[#221914] hover:text-[#F5C16C]"
            >
              {hud.timePhase === 'night' ? (
                <Moon className="h-3 w-3 text-[#93C5FD]" />
              ) : (
                <Sun className="h-3 w-3 text-[#FBBF24]" />
              )}
              <span>{hud.timePhase}</span>
            </button>
            <span className="h-3 w-px bg-[#8E6D43]/35" />
            <button
              type="button"
              data-hud-interactive="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                engineRef.current?.toggleRainWeather();
              }}
              title="Toggle Tropical Rain"
              className={`inline-flex items-center gap-1 rounded-[2px] px-1.5 py-0.5 capitalize transition-colors ${
                hud.weather === 'rain'
                  ? 'bg-[#163145] text-[#7DD3FC]'
                  : 'hover:bg-[#221914] hover:text-[#F5C16C]'
              }`}
            >
              <CloudRain className="h-3 w-3" />
              <span>{hud.weather === 'rain' ? 'Rain' : 'Clear'}</span>
            </button>
          </div>

          {/* Kid-Friendly Quick Fun Bar: Wild Egg Counter, Sniff [U], Sleep [L], Peaceful Mode */}
          <div className="pointer-events-auto flex flex-col items-end gap-1 rounded-[3px] border border-[#8E6D43]/45 bg-[#0B0807]/88 px-2 py-1.5 text-[10.5px] font-medium text-[#E8D6B9] w-full">
            <div className="flex w-full items-center justify-between gap-1.5 text-[10px]">
              <span className="inline-flex items-center gap-1 text-[#FDE047] font-semibold">
                <Egg className="h-3 w-3" />
                Trứng: {hud.collectedWildEggs}/{hud.totalWildEggs}
              </span>
              <button
                type="button"
                data-hud-interactive="true"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleTogglePeaceful();
                }}
                title="Bật/Tắt Chế độ Bé Chơi an toàn"
                className={`inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[9.5px] font-semibold transition-colors ${
                  hud.peacefulMode
                    ? 'border-[#34D399]/55 bg-[#064E3B]/75 text-[#6EE7B7]'
                    : 'border-[#F59E0B]/55 bg-[#451A03]/75 text-[#FDE68A]'
                }`}
              >
                {hud.peacefulMode ? (
                  <Shield className="h-2.5 w-2.5" />
                ) : (
                  <Swords className="h-2.5 w-2.5" />
                )}
                <span>{hud.peacefulMode ? 'Bé chơi' : 'Chiến đấu'}</span>
              </button>
            </div>
            <div className="flex w-full items-center gap-1">
              <button
                type="button"
                data-hud-interactive="true"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  engineRef.current?.triggerSniffSense();
                }}
                title="Đánh hơi tìm trứng & quả ngọt [U]"
                className={`flex-1 inline-flex items-center justify-center gap-1 rounded-[2px] border px-1.5 py-1 transition-colors ${
                  hud.sniffActive
                    ? 'border-[#FDE047]/70 bg-[#422006]/85 text-[#FDE047]'
                    : 'border-[#8E6D43]/40 bg-[#18110D] hover:bg-[#221914] hover:text-[#F5C16C]'
                }`}
              >
                <Search className="h-3 w-3" />
                <span>Đánh hơi [U]</span>
              </button>
              <button
                type="button"
                data-hud-interactive="true"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  engineRef.current?.toggleSleep();
                }}
                title="Ngủ nghỉ hồi máu [L]"
                className={`inline-flex items-center justify-center gap-1 rounded-[2px] border px-1.5 py-1 transition-colors ${
                  hud.isSleeping
                    ? 'border-[#818CF8]/70 bg-[#1E1B4B]/85 text-[#C7D2FE]'
                    : 'border-[#8E6D43]/40 bg-[#18110D] hover:bg-[#221914] hover:text-[#F5C16C]'
                }`}
              >
                <BedDouble className="h-3 w-3" />
                <span>{hud.isSleeping ? 'Dậy' : 'Ngủ [L]'}</span>
              </button>
            </div>
            <button
              type="button"
              data-hud-interactive="true"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setCoopOpen(true);
              }}
              title="Mở phòng chơi chung Co-op (P2P)"
              className={`flex w-full items-center justify-center gap-1.5 rounded-[2px] border px-1.5 py-1 text-[10px] font-semibold transition-colors ${
                hud.coop.connected
                  ? 'border-[#38BDF8]/70 bg-[#0C2A44]/90 text-[#7DD3FC]'
                  : 'border-[#8E6D43]/40 bg-[#18110D] text-[#D7C7B0] hover:border-[#38BDF8]/65 hover:text-[#7DD3FC]'
              }`}
            >
              <Users className="h-3 w-3" />
              <span>
                {hud.coop.connected
                  ? `Co-op · ${hud.coop.roomCode} (${hud.coop.peerCount} bạn)`
                  : 'Chơi chung (Co-op)'}
              </span>
            </button>
          </div>

          {/* Compact Right-Side Bounty Objective */}
          {hud.activeQuest && (
            <div className="w-full rounded-[2px] bg-gradient-to-l from-[#0B0807]/80 via-[#0B0807]/55 to-transparent px-2 py-1 text-right">
              <div className="flex items-center justify-end gap-1 text-[11px] font-display font-bold text-[#F5C16C]">
                <span className="truncate">{hud.activeQuest.definition.title}</span>
                <ScrollText className="h-3 w-3 shrink-0 text-[#D4A75A]" />
              </div>
              <div className="mt-1 flex items-center justify-end gap-1.5">
                <div className="h-1 flex-1 overflow-hidden rounded-[1px] bg-[#241B15]">
                  <div
                    className="h-full bg-gradient-to-r from-[#B45309] to-[#F5C16C] transition-all duration-200"
                    style={{
                      width: `${Math.min(
                        100,
                        (hud.activeQuest.progress /
                          hud.activeQuest.definition.target) *
                          100,
                      )}%`,
                    }}
                  />
                </div>
                <span className="font-mono text-[9.5px] tabular-nums text-[#F5C16C]">
                  {hud.activeQuest.progress}/{hud.activeQuest.definition.target}
                </span>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* COMPACT TOAST NOTIFICATIONS (Desktop always; Mobile only when MobileTopCombatHud is inactive) */}
      <div
        className={`pointer-events-none fixed left-1/2 z-30 -translate-x-1/2 flex-col items-center gap-1 transition-all ${
          hud?.mode === 'playing' && drawer !== 'forge'
            ? 'hidden md:flex'
            : 'flex'
        } ${hud?.targetInfo ? 'top-16' : 'top-3'}`}
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
              className={`rounded-[3px] border bg-[#0B0807]/92 px-3 py-1 text-center shadow-lg ${
                t.tone === 'reward'
                  ? 'border-[#E5B869]/75 text-[#FFF2D6]'
                  : t.tone === 'warning'
                    ? 'border-[#DC2626]/75 text-[#FECACA]'
                    : 'border-[#9A7544]/55 text-[#EFE4D1]'
              }`}
            >
              <div className="font-display text-[11px] font-bold tracking-wide">
                {t.title}
                {t.detail ? (
                  <span className="ml-1.5 font-sans font-normal text-[#C8B8A2]">
                    · {t.detail}
                  </span>
                ) : null}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* DIABLO III PRIMAL MASTERY SKILL TREE MODAL [K] */}
      <AnimatePresence>
        {hud && drawer === 'skills' && (
          <SkillTreeModal
            skillPoints={hud.skillPoints}
            totalSkillPointsEarned={hud.totalSkillPointsEarned}
            skillRanks={hud.skillRanks}
            activeUltimateId={hud.activeUltimateId}
            desktopControlScheme={hud.desktopControlScheme}
            onSelectUltimate={(ultId) => {
              engineRef.current?.setActiveUltimate(ultId);
              setSaved(loadProgress());
            }}
            onUpgrade={(id) => {
              engineRef.current?.upgradeSkillNode(id);
              setSaved(loadProgress());
            }}
            onReset={() => {
              engineRef.current?.resetSkillTree();
              setSaved(loadProgress());
            }}
            onClose={() => setDrawer(null)}
          />
        )}
      </AnimatePresence>

      {/* CHARACTER DEVELOPMENT FORGE STUDIO [B] */}
      <AnimatePresence>
        {hud && drawer === 'forge' && (
          <CharacterForgeModal
            species={hud.species}
            skinId={hud.skinId}
            currentBiome={hud.biome}
            unlockedSkins={unlockedSkins}
            config={hud.characterForge}
            audit={hud.characterAudit}
            prototypeAnim={hud.prototypeAnim}
            onUpdateConfig={(patch) => {
              engineRef.current?.setSmartMaterialConfig(patch);
              setSaved(loadProgress());
            }}
            onSetPrototypeAnim={(anim) => {
              engineRef.current?.setPrototypeAnim(anim);
            }}
            onSelectSpecies={handleSelectSpecies}
            onSelectSkin={handleSelectSkin}
            onClose={() => setDrawer(null)}
          />
        )}
      </AnimatePresence>

      {/* IK & PHYSICS LAB DRAWER [P] */}
      <AnimatePresence>
        {hud && drawer === 'physics' && (
          <PhysicsLabDrawer
            config={hud.physicsIk}
            telemetry={hud.physicsTelemetry}
            onUpdate={(patch) => {
              engineRef.current?.setPhysicsIkConfig(patch);
              setSaved(loadProgress());
            }}
            onReset={() => {
              engineRef.current?.resetPhysicsIkConfig();
              setSaved(loadProgress());
            }}
            onStepFrame={() => engineRef.current?.stepPhysicsFrame()}
            onLaunchBoulder={() => engineRef.current?.launchBoulder()}
            onDropCascade={() => engineRef.current?.dropBoulderCascade()}
            onImpulseBlast={() => engineRef.current?.triggerImpulseBlast()}
            onSpawnRagdoll={() => engineRef.current?.spawnRagdollDummy()}
            onSpawnWuxiaDuel={() => engineRef.current?.spawnWuxiaKungFuDuel()}
            onClearSandbox={() => engineRef.current?.clearSandboxObjects()}
            onClose={() => setDrawer(null)}
          />
        )}
      </AnimatePresence>

      {hud && drawer === 'settings' && (
        <SettingsPanelModal
          hud={hud}
          activeSpecies={activeSpecies}
          drawer={drawer}
          setDrawer={setDrawer}
          settingsTab={settingsTab}
          setSettingsTab={setSettingsTab}
          dockCollapsed={dockCollapsed}
          setDockCollapsed={setDockCollapsed}
          muted={muted}
          handleToggleMute={handleToggleMute}
          copiedMetrics={copiedMetrics}
          unlockedSkins={unlockedSkins}
          marvelSkins={marvelSkins}
          primalSkins={primalSkins}
          unlockedMarvelCount={unlockedMarvelCount}
          allMarvelUnlocked={allMarvelUnlocked}
          wardrobeFilter={wardrobeFilter}
          setWardrobeFilter={setWardrobeFilter}
          visibleWardrobeSkins={visibleWardrobeSkins}
          handleSelectSpecies={handleSelectSpecies}
          handleSelectSkin={handleSelectSkin}
          handleUnlockAllMarvelSkins={handleUnlockAllMarvelSkins}
          handleCopyMetrics={handleCopyMetrics}
          handleRunBenchmark={handleRunBenchmark}
          handleSetQuality={handleSetQuality}
          handleSetTextureScale={handleSetTextureScale}
          handleLoadZone={handleLoadZone}
          handleEvictZone={handleEvictZone}
          handleLoadAllZones={handleLoadAllZones}
          handleClearAssetCache={handleClearAssetCache}
          handleUpdatePhysicsIk={handleUpdatePhysicsIk}
          engineRef={engineRef}
        />
      )}

      <DesktopActionDock
        hud={hud}
        setDrawer={setDrawer}
        dockCollapsed={dockCollapsed}
        setDockCollapsed={setDockCollapsed}
        kit={kit}
        engineRef={engineRef}
      />

      <MobileControlDeck
        hud={hud}
        drawer={drawer}
        setDrawer={setDrawer}
        activeSpecies={activeSpecies}
        kit={kit}
        joyKnob={joyKnob}
        joyActive={joyActive}
        joySprinting={joySprinting}
        handleJoyStart={handleJoyStart}
        handleJoyMove={handleJoyMove}
        handleJoyEnd={handleJoyEnd}
        startMobileAttackHold={startMobileAttackHold}
        stopMobileAttackHold={stopMobileAttackHold}
        engineRef={engineRef}
      />

      {hud && hud.mode === 'playing' && !drawer && (
        <button
          type="button"
          data-hud-interactive="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            setCoopOpen(true);
          }}
          className={`md:hidden fixed top-[58px] right-2.5 z-20 inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-bold shadow-[0_4px_12px_rgba(0,0,0,0.7)] ${
            hud.coop.connected
              ? 'border-[#38BDF8]/80 bg-[#0C2A44]/95 text-[#7DD3FC]'
              : 'border-[#8E6D43]/65 bg-[#0B0807]/90 text-[#F5E6CC]'
          }`}
        >
          <Users className="h-3 w-3" />
          <span>{hud.coop.connected ? `${hud.coop.roomCode} (${hud.coop.peerCount})` : 'Co-op'}</span>
        </button>
      )}

      {hud && (
        <CoopRoomModal
          open={coopOpen}
          coop={hud.coop}
          initialRoomCode={initialRoomCode}
          onJoinRoom={(code, name, mode) => {
            void engineRef.current?.joinCoopRoom(code, name, mode);
          }}
          onLeaveRoom={() => engineRef.current?.leaveCoopRoom()}
          onSendEmote={(text) => engineRef.current?.sendCoopEmote(text)}
          onTeleportToFriend={() => engineRef.current?.teleportToCoopFriend()}
          onClose={() => setCoopOpen(false)}
        />
      )}
    </main>
  );
}
