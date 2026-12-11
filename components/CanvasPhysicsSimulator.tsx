'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ChevronRight,
  Compass,
  Grid3X3,
  Layers,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  SlidersHorizontal,
  Trees,
  Waves,
  Wind,
} from 'lucide-react';
import {
  CANVAS_SPECIES_CATALOG,
  CanvasDebugOptions,
  CanvasDinoSpeciesId,
  CanvasInteractionTool,
  CanvasPhysicsConfig,
  CanvasPhysicsTelemetry,
  DinoCanvasPhysicsEngine,
} from '@/lib/dino/canvasPhysicsLoop';

const SPECIES_ORDER: CanvasDinoSpeciesId[] = [
  'trex',
  'raptor',
  'triceratops',
  'spinosaurus',
];

const TOOL_OPTIONS: Array<{
  id: CanvasInteractionTool;
  label: string;
  hint: string;
}> = [
  { id: 'move', label: 'Click Move', hint: 'Click arena to steer dinosaur' },
  { id: 'boulder', label: 'Boulder', hint: 'Place solid circle collider' },
  { id: 'cliff_wall', label: 'Cliff Wall', hint: 'Place solid AABB collider' },
  { id: 'pine_tree', label: 'Pine Tree', hint: 'Place trunk collider + canopy' },
  { id: 'fallen_log', label: 'Fallen Log', hint: 'Place vaultable AABB log' },
  { id: 'water_pond', label: 'Lagoon', hint: 'Place fluid drag water zone' },
];

const INITIAL_TELEMETRY: CanvasPhysicsTelemetry = {
  fps: 60,
  frameMs: 16.6,
  physicsMs: 0.15,
  renderMs: 1.2,
  fixedSteps: 0,
  broadPhaseChecks: 0,
  narrowPhaseChecks: 0,
  activeCollisions: 0,
  totalObjects: 95,
  visibleObjects: 0,
  aiDinoCount: 18,
  visibleAiDinos: 0,
  gridDinoPairChecks: 0,
  naiveDinoPairs: 171,
  broadPhaseReductionPct: 0,
  occupiedDinoCells: 0,
  speedPx: 0,
  frictionDecel: 0,
  brakingIntensity: 0,
  motionPhase: 'stopped',
  posX: 1200,
  posY: 900,
  altitude: 0,
  stamina: 100,
  grounded: true,
  inWater: false,
  species: 'trex',
  paused: false,
};

function SliderField({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-[#C7B8A5]">{label}</span>
        <span className="font-mono tabular-nums text-[#E5B869]">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 bg-[#241B16] accent-[#E5B869] cursor-pointer"
      />
    </label>
  );
}

function OverlayToggle({
  label,
  checked,
  swatch,
  onToggle,
}: {
  label: string;
  checked: boolean;
  swatch: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full flex items-center justify-between py-2 text-left border-b border-[#8E6D43]/15 last:border-b-0 group"
    >
      <span className="flex items-center gap-2 text-xs text-[#EAE0D0] group-hover:text-[#F5D692] transition-colors">
        <span
          className="w-2.5 h-2.5 shrink-0 border border-black/60"
          style={{ backgroundColor: swatch }}
        />
        {label}
      </span>
      <span
        className={`relative w-9 h-4.5 border transition-colors ${
          checked
            ? 'border-[#E5B869] bg-[#E5B869]/25'
            : 'border-[#8E6D43]/35 bg-[#1B1410]'
        }`}
      >
        <span
          className={`absolute top-0.5 w-3 h-3 transition-transform ${
            checked ? 'translate-x-4.5 bg-[#E5B869]' : 'translate-x-0.5 bg-[#7E6E5E]'
          }`}
        />
      </span>
    </button>
  );
}

export default function CanvasPhysicsSimulator({
  initialSpecies = 'trex',
}: {
  initialSpecies?: CanvasDinoSpeciesId;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<DinoCanvasPhysicsEngine | null>(null);

  const [species, setSpecies] = useState<CanvasDinoSpeciesId>(initialSpecies);
  const [telemetry, setTelemetry] = useState<CanvasPhysicsTelemetry>(INITIAL_TELEMETRY);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [tool, setTool] = useState<CanvasInteractionTool>('move');
  const [config, setConfig] = useState<CanvasPhysicsConfig>({
    friction: 7.4,
    staticFriction: 1.35,
    inertiaWeight: 1.0,
    restitution: 0.28,
    gravityZ: 1120,
    waterDrag: 3.4,
    timeScale: 1.0,
    paused: false,
    obstacleCount: 95,
    aiDinoCount: 18,
  });
  const [debug, setDebug] = useState<CanvasDebugOptions>({
    showColliders: true,
    showSpatialGrid: true,
    showVectors: true,
  });

  // Mobile virtual thumbstick state
  const joyOriginRef = useRef<{ x: number; y: number } | null>(null);
  const joyIdRef = useRef<number | null>(null);
  const [joyKnob, setJoyKnob] = useState({ x: 0, y: 0 });
  const [touchSprint, setTouchSprint] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new DinoCanvasPhysicsEngine(
      canvas,
      initialSpecies,
      (snapshot) => setTelemetry(snapshot),
    );
    engineRef.current = engine;
    engine.start();

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [initialSpecies]);

  const handleSelectSpecies = useCallback((id: CanvasDinoSpeciesId) => {
    setSpecies(id);
    engineRef.current?.setSpecies(id);
  }, []);

  const updateConfig = useCallback((patch: Partial<CanvasPhysicsConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      engineRef.current?.setConfig(patch);
      return next;
    });
  }, []);

  const updateDebug = useCallback((patch: Partial<CanvasDebugOptions>) => {
    setDebug((prev) => {
      const next = { ...prev, ...patch };
      engineRef.current?.setDebugOptions(patch);
      return next;
    });
  }, []);

  const handleSelectTool = useCallback((nextTool: CanvasInteractionTool) => {
    setTool(nextTool);
    engineRef.current?.setTool(nextTool);
  }, []);

  const handleStepFrame = useCallback(() => {
    setConfig((prev) => ({ ...prev, paused: true }));
    engineRef.current?.stepOnce();
  }, []);

  const handleResetArena = useCallback(() => {
    engineRef.current?.resetArena();
  }, []);

  // Touch joystick handlers for mobile testing
  const handleJoyStart = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const t = e.changedTouches[0];
    if (!t) return;
    joyIdRef.current = t.identifier;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    joyOriginRef.current = { x: cx, y: cy };
    const maxR = 38;
    const dx = t.clientX - cx;
    const dy = t.clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const ang = Math.atan2(dy, dx);
    const kx = dist > 3 ? Math.cos(ang) * clamped : 0;
    const ky = dist > 3 ? Math.sin(ang) * clamped : 0;
    setJoyKnob({ x: kx, y: ky });
    engineRef.current?.setVirtualInput(kx / maxR, ky / maxR, touchSprint || dist > maxR * 0.8);
  };

  const handleJoyMove = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const origin = joyOriginRef.current;
    const activeId = joyIdRef.current;
    if (!origin || activeId === null) return;
    let matched: React.Touch | null = null;
    for (let i = 0; i < e.touches.length; i++) {
      if (e.touches[i].identifier === activeId) {
        matched = e.touches[i];
        break;
      }
    }
    if (!matched) return;
    const maxR = 38;
    const dx = matched.clientX - origin.x;
    const dy = matched.clientY - origin.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const ang = Math.atan2(dy, dx);
    const kx = Math.cos(ang) * clamped;
    const ky = Math.sin(ang) * clamped;
    setJoyKnob({ x: kx, y: ky });
    engineRef.current?.setVirtualInput(kx / maxR, ky / maxR, touchSprint || dist > maxR * 0.8);
  };

  const handleJoyEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyIdRef.current = null;
    joyOriginRef.current = null;
    setJoyKnob({ x: 0, y: 0 });
    engineRef.current?.setVirtualInput(0, 0, false);
  };

  const activeSpec = CANVAS_SPECIES_CATALOG[species];
  const activeToolInfo = TOOL_OPTIONS.find((item) => item.id === tool) ?? TOOL_OPTIONS[0];

  return (
    <div className="flex h-[100dvh] w-screen flex-col overflow-hidden bg-[#0D0A09] text-[#EFE4D1] select-none">
      {/* Clean 3-Zone Top Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-8 border-b border-[#8E6D43]/30 bg-[#120D0B] px-4 sm:px-6">
        <span className="font-display text-base font-bold tracking-wide text-[#F5E6CC] whitespace-nowrap shrink-0">
          Dino Physics Canvas
        </span>

        <nav
          aria-label="Playable dinosaur species"
          className="hidden md:flex items-center gap-6 text-xs font-medium"
        >
          {SPECIES_ORDER.map((id) => {
            const spec = CANVAS_SPECIES_CATALOG[id];
            const active = species === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectSpecies(id)}
                className={`py-1.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#E5B869] text-[#F5E6CC]'
                    : 'border-transparent text-[#A8967E] hover:text-[#EFE4D1]'
                }`}
              >
                {spec.name.split(' ')[0]}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#A8814C]/60 bg-[#1C1410] px-3.5 py-1.5 text-xs font-semibold text-[#F5D692] transition-colors hover:border-[#E5B869] hover:bg-[#271C16] whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            3D Island
          </Link>
        </div>
      </header>

      {/* Main Split Workspace: Dominant HTML5 Canvas Viewport + Collapsible Inspector */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* Dominant Interactive HTML5 Canvas */}
        <div className="relative flex-1 min-w-0 h-full overflow-hidden bg-[#252B1E]">
          <canvas
            ref={canvasRef}
            aria-label="HTML5 2D Canvas Dino Physics Simulator Viewport"
            className={`block h-full w-full ${
              tool === 'move' ? 'cursor-crosshair' : 'cursor-cell'
            }`}
          />

          {/* Compact Unboxed Top-Left Live Status Strip */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#0D0A09]/78 border border-[#8E6D43]/30 px-3 py-1.5 text-[11px] font-mono tabular-nums text-[#E5D6BE]">
            <span className="font-sans font-semibold text-[#F5E6CC]">
              {activeSpec.name}
            </span>
            <span className="text-[#7A6752]" aria-hidden="true">·</span>
            <span>
              <strong className="text-[#E5B869]">{telemetry.fps}</strong> FPS
            </span>
            <span className="text-[#7A6752]" aria-hidden="true">·</span>
            <span>
              Speed <strong className="text-[#F5E6CC]">{Math.round(telemetry.speedPx)}</strong> u/s
            </span>
            <span className="text-[#7A6752]" aria-hidden="true">·</span>
            <span>
              State{' '}
              <strong
                className={
                  telemetry.activeCollisions > 0
                    ? 'text-[#F97316]'
                    : telemetry.motionPhase === 'braking'
                      ? 'text-[#F59E0B]'
                      : telemetry.motionPhase === 'coasting'
                        ? 'text-[#FDE047]'
                        : telemetry.inWater
                          ? 'text-[#38BDF8]'
                          : !telemetry.grounded
                            ? 'text-[#FDE047]'
                            : 'text-[#4ADE80]'
                }
              >
                {telemetry.activeCollisions > 0
                  ? `Contact (${telemetry.activeCollisions})`
                  : !telemetry.grounded
                    ? `Airborne +${telemetry.altitude}`
                    : telemetry.motionPhase === 'braking'
                      ? 'Braking'
                      : telemetry.motionPhase === 'coasting'
                        ? 'Coasting'
                        : telemetry.inWater
                          ? 'Swimming'
                          : telemetry.motionPhase === 'accelerating'
                            ? 'Moving'
                            : 'Planted'}
              </strong>
            </span>
            <span className="text-[#7A6752]" aria-hidden="true">·</span>
            <span>
              Grid Pairs{' '}
              <strong className="text-[#34D399]">
                {telemetry.gridDinoPairChecks}
              </strong>
              <span className="text-[#8E7D6A]">/{telemetry.naiveDinoPairs}</span>
            </span>
          </div>

          {/* Toggle Inspector Button when collapsed */}
          {!inspectorOpen && (
            <button
              type="button"
              onClick={() => setInspectorOpen(true)}
              className="absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-[3px] border border-[#A8814C]/50 bg-[#120D0B]/92 px-3 py-1.5 text-xs font-semibold text-[#F5D692] hover:border-[#E5B869] transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Physics Inspector
            </button>
          )}

          {/* Unobtrusive Bottom-Left Controls Legend (Desktop) */}
          <div className="pointer-events-none hidden md:flex absolute bottom-3 left-3 z-10 items-center gap-3 bg-[#0D0A09]/78 border border-[#8E6D43]/25 px-3 py-1.5 text-[11px] text-[#C8B79E]">
            <span>
              <strong className="font-mono text-[#F5D692]">WASD / Arrows</strong> Move
            </span>
            <span className="text-[#6E5C49]" aria-hidden="true">·</span>
            <span>
              <strong className="font-mono text-[#F5D692]">Shift</strong> Sprint
            </span>
            <span className="text-[#6E5C49]" aria-hidden="true">·</span>
            <span>
              <strong className="font-mono text-[#F5D692]">Space</strong> Jump / Vault Logs
            </span>
            <span className="text-[#6E5C49]" aria-hidden="true">·</span>
            <span>
              <strong className="font-mono text-[#F5D692]">Click</strong> {activeToolInfo.hint}
            </span>
          </div>

          {/* Mobile Touch Controls (< md) */}
          <div className="md:hidden pointer-events-none absolute inset-x-3 bottom-3 z-10 flex items-end justify-between">
            <div
              onTouchStart={handleJoyStart}
              onTouchMove={handleJoyMove}
              onTouchEnd={handleJoyEnd}
              onTouchCancel={handleJoyEnd}
              className="pointer-events-auto relative flex h-24 w-24 items-center justify-center rounded-full border border-[#A8814C]/55 bg-[#0D0A09]/70 touch-none"
            >
              <div
                className="h-10 w-10 rounded-full border border-[#E5B869] bg-[#2B1F16]"
                style={{
                  transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)`,
                }}
              />
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTouchSprint((s) => !s)}
                className={`h-11 px-3.5 rounded-[4px] border text-xs font-semibold transition-colors ${
                  touchSprint
                    ? 'border-[#E5B869] bg-[#E5B869]/25 text-[#FFF3DB]'
                    : 'border-[#8E6D43]/50 bg-[#0D0A09]/80 text-[#D9C7AE]'
                }`}
              >
                Sprint
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerJump()}
                className="h-11 px-4 rounded-[4px] border border-[#E5B869] bg-[#7C2D12]/90 text-xs font-semibold text-[#FFF3DB] active:scale-95 transition-transform"
              >
                Jump
              </button>
            </div>
          </div>
        </div>

        {/* Right Collapsible Physics Inspector Panel */}
        {inspectorOpen && (
          <aside className="flex w-[320px] shrink-0 flex-col border-l border-[#8E6D43]/30 bg-[#120D0B] overflow-hidden">
            {/* Inspector Header */}
            <div className="flex items-center justify-between gap-2 border-b border-[#8E6D43]/25 px-4 py-3">
              <div className="min-w-0">
                <h2 className="font-display text-sm font-bold text-[#F5D692]">
                  Core Physics Loop
                </h2>
                <p className="text-[11px] text-[#A8967E] truncate">
                  Fixed 60 Hz · Spatial Hash Broad-Phase
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectorOpen(false)}
                aria-label="Collapse physics inspector"
                className="flex h-8 w-8 items-center justify-center border border-[#8E6D43]/35 bg-[#1B1410] text-[#C7B8A5] hover:border-[#E5B869] hover:text-[#F5D692] transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <div className="d3-scroll flex-1 overflow-y-auto px-4 py-3.5 space-y-5">
              {/* Mobile Species Selector (shown inside inspector on < md) */}
              <div className="md:hidden space-y-2">
                <div className="text-xs font-semibold text-[#E5B869]">Species</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SPECIES_ORDER.map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleSelectSpecies(id)}
                      className={`py-2 px-2.5 text-xs font-medium border text-left transition-colors ${
                        species === id
                          ? 'border-[#E5B869] bg-[#241A13] text-[#F5E6CC]'
                          : 'border-[#8E6D43]/30 bg-[#17110E] text-[#A8967E]'
                      }`}
                    >
                      {CANVAS_SPECIES_CATALOG[id].name.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Section 1: Live Loop & Collision Telemetry (Unboxed Tabular Grid) */}
              <section className="space-y-2">
                <h3 className="text-xs font-semibold text-[#E5B869]">
                  Loop &amp; Collision Telemetry
                </h3>
                <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-y border-[#8E6D43]/20 py-2.5 font-mono text-[11px] tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">Physics</span>
                    <span className="text-[#F5E6CC]">{telemetry.physicsMs.toFixed(2)} ms</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">Render</span>
                    <span className="text-[#F5E6CC]">{telemetry.renderMs.toFixed(2)} ms</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">Dino Pairs</span>
                    <span className="text-[#34D399]">
                      {telemetry.gridDinoPairChecks} / {telemetry.naiveDinoPairs}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">Grid Saved</span>
                    <span className="text-[#4ADE80]">
                      -{telemetry.broadPhaseReductionPct}%
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">AI Dinos</span>
                    <span className="text-[#F5E6CC]">
                      {telemetry.visibleAiDinos} / {telemetry.aiDinoCount}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">Grid Cells</span>
                    <span className="text-[#38BDF8]">{telemetry.occupiedDinoCells} active</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">Env Query</span>
                    <span className="text-[#38BDF8]">
                      {telemetry.broadPhaseChecks} / {telemetry.totalObjects}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">Culled Draw</span>
                    <span className="text-[#4ADE80]">
                      {telemetry.visibleObjects} / {telemetry.totalObjects}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">Friction</span>
                    <span className="text-[#F59E0B]">{telemetry.frictionDecel} u/s²</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9E8E7A]">Motion</span>
                    <span className="text-[#F5E6CC] capitalize">{telemetry.motionPhase}</span>
                  </div>
                </div>
              </section>

              {/* Section 2: Simulation Transport */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-semibold text-[#E5B869]">
                  Simulation Transport
                </h3>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateConfig({ paused: !config.paused })}
                    className={`h-8 px-2 border text-xs font-medium flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                      config.paused
                        ? 'border-[#E5B869] bg-[#E5B869]/20 text-[#F5D692]'
                        : 'border-[#8E6D43]/35 bg-[#1B1410] text-[#E8DAC5] hover:border-[#E5B869]'
                    }`}
                  >
                    {config.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    {config.paused ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    type="button"
                    onClick={handleStepFrame}
                    className="h-8 px-2 border border-[#8E6D43]/35 bg-[#1B1410] hover:border-[#E5B869] text-xs font-medium text-[#E8DAC5] flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    Step
                  </button>
                  <button
                    type="button"
                    onClick={handleResetArena}
                    className="h-8 px-2 border border-[#8E6D43]/35 bg-[#1B1410] hover:border-[#E5B869] text-xs font-medium text-[#E8DAC5] flex items-center justify-center gap-1 whitespace-nowrap transition-colors"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Reset
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="text-xs text-[#C7B8A5]">Time Scale</span>
                  <div className="flex items-center gap-1 font-mono text-[11px]">
                    {[0.25, 0.5, 1.0].map((ts) => (
                      <button
                        key={ts}
                        type="button"
                        onClick={() => updateConfig({ timeScale: ts, paused: false })}
                        className={`h-7 px-2 border transition-colors ${
                          Math.abs(config.timeScale - ts) < 0.02 && !config.paused
                            ? 'border-[#E5B869] bg-[#E5B869]/20 text-[#F5D692]'
                            : 'border-[#8E6D43]/30 bg-[#17110E] text-[#9E8E7A] hover:text-[#EFE4D1]'
                        }`}
                      >
                        {ts}x
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Section 3: Canvas Interaction Tool (Move or Place Obstacles) */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-[#E5B869] flex items-center gap-1.5">
                    <MousePointerClick className="h-3.5 w-3.5" />
                    Canvas Click Tool
                  </h3>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {TOOL_OPTIONS.map((item) => {
                    const active = tool === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectTool(item.id)}
                        className={`h-8 px-2.5 border text-xs font-medium text-left truncate transition-colors ${
                          active
                            ? 'border-[#E5B869] bg-[#261B13] text-[#F5E6CC]'
                            : 'border-[#8E6D43]/28 bg-[#17110E] text-[#B5A38D] hover:border-[#8E6D43]/65 hover:text-[#EFE4D1]'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-[#9E8E7A] leading-relaxed">
                  {activeToolInfo.hint}. Fallen logs can be vaulted cleanly by pressing Space while sprinting.
                </p>
              </section>

              {/* Section 4: Collision & Broad-Phase Overlays */}
              <section className="space-y-1">
                <h3 className="text-xs font-semibold text-[#E5B869] flex items-center gap-1.5 mb-1">
                  <Grid3X3 className="h-3.5 w-3.5" />
                  Debug Visualizers
                </h3>
                <OverlayToggle
                  label="Circle & AABB Colliders"
                  swatch="#E5B869"
                  checked={debug.showColliders}
                  onToggle={() => updateDebug({ showColliders: !debug.showColliders })}
                />
                <OverlayToggle
                  label="Spatial Hash Grid Cells"
                  swatch="#38BDF8"
                  checked={debug.showSpatialGrid}
                  onToggle={() => updateDebug({ showSpatialGrid: !debug.showSpatialGrid })}
                />
                <OverlayToggle
                  label="Velocity & Contact Normals"
                  swatch="#F97316"
                  checked={debug.showVectors}
                  onToggle={() => updateDebug({ showVectors: !debug.showVectors })}
                />
              </section>

              {/* Section 5: Physics & Stress-Test Tuning */}
              <section className="space-y-3">
                <h3 className="text-xs font-semibold text-[#E5B869] flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5" />
                  Physics Tuning
                </h3>
                <SliderField
                  label="Ground Friction"
                  value={config.friction}
                  min={2}
                  max={14}
                  step={0.4}
                  display={config.friction.toFixed(1)}
                  onChange={(v) => updateConfig({ friction: v })}
                />
                <SliderField
                  label="Stopping Grip"
                  value={config.staticFriction}
                  min={0.6}
                  max={2.2}
                  step={0.05}
                  display={`${config.staticFriction.toFixed(2)}x`}
                  onChange={(v) => updateConfig({ staticFriction: v })}
                />
                <SliderField
                  label="Mass Weight"
                  value={config.inertiaWeight}
                  min={0.5}
                  max={1.8}
                  step={0.05}
                  display={`${config.inertiaWeight.toFixed(2)}x`}
                  onChange={(v) => updateConfig({ inertiaWeight: v })}
                />
                <SliderField
                  label="Collision Restitution"
                  value={config.restitution}
                  min={0}
                  max={0.85}
                  step={0.05}
                  display={`${Math.round(config.restitution * 100)}%`}
                  onChange={(v) => updateConfig({ restitution: v })}
                />
                <SliderField
                  label="AI Dinosaurs"
                  value={config.aiDinoCount}
                  min={0}
                  max={80}
                  step={2}
                  display={`${config.aiDinoCount} dinos`}
                  onChange={(v) => updateConfig({ aiDinoCount: v })}
                />
                <SliderField
                  label="Environment Objects"
                  value={config.obstacleCount}
                  min={40}
                  max={240}
                  step={10}
                  display={`${config.obstacleCount} props`}
                  onChange={(v) => updateConfig({ obstacleCount: v })}
                />
              </section>

              {/* Quiet Species Physics Profile Summary */}
              <section className="border-t border-[#8E6D43]/20 pt-3 text-[11px] text-[#A8967E] space-y-1">
                <div className="flex items-center justify-between text-[#E5D6BE]">
                  <span className="font-semibold">{activeSpec.role}</span>
                  <span className="font-mono tabular-nums">Mass {activeSpec.mass}t</span>
                </div>
                <div className="flex items-center gap-2 font-mono tabular-nums text-[10.5px]">
                  <span className="inline-flex items-center gap-1">
                    <Compass className="h-3 w-3 text-[#E5B869]" />
                    R {activeSpec.radius}px
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Wind className="h-3 w-3 text-[#E5B869]" />
                    Max {activeSpec.maxSpeed}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Waves className="h-3 w-3 text-[#38BDF8]" />
                    Swim {Math.round(activeSpec.waterSpeedMult * 100)}%
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Trees className="h-3 w-3 text-[#4ADE80]" />
                    60Hz
                  </span>
                </div>
              </section>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
