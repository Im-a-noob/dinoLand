'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  Activity,
  Bone,
  Box,
  Compass,
  ExternalLink,
  Eye,
  Flame,
  Layers,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sliders,
  Sparkles,
  Swords,
  Trash2,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import {
  MartialStanceId,
  PhysicsIkConfig,
  PhysicsTelemetrySnapshot,
} from '@/lib/dino/types';

type LabTab = 'ik' | 'physics' | 'gizmos';

const MARTIAL_STANCE_LABELS: Record<MartialStanceId, string> = {
  neutral: 'Ma Bu · Horse Guard',
  dragon_claw: 'Long Trảo · Dragon Claw',
  whirlwind_kick: 'Phi Long · Flying Kick IK',
  qinggong_vault: 'Khinh Công · Sky Vault',
  tai_chi_deflect: 'Thái Cực · Tai Chi Parry',
};

interface PhysicsLabDrawerProps {
  config: PhysicsIkConfig;
  telemetry: PhysicsTelemetrySnapshot;
  onUpdate: (patch: Partial<PhysicsIkConfig>) => void;
  onReset: () => void;
  onStepFrame: () => void;
  onLaunchBoulder: () => void;
  onDropCascade: () => void;
  onImpulseBlast: () => void;
  onSpawnRagdoll: () => void;
  onSpawnWuxiaDuel: () => void;
  onClearSandbox: () => void;
  onClose: () => void;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  disabled = false,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (val: number) => void;
  disabled?: boolean;
}) {
  const safeValue = Number.isFinite(value) ? value : min;
  return (
    <div className={`space-y-1 ${disabled ? 'opacity-40 pointer-events-none' : ''}`}>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#C7B8A5] font-medium">{label}</span>
        <span className="font-mono tabular-nums text-[#E5B869]">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={safeValue}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="w-full h-1.5 bg-[#241B16] accent-[#E5B869] cursor-pointer"
      />
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  swatch,
  onToggle,
}: {
  label: string;
  checked: boolean;
  swatch?: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className="w-full flex items-center justify-between py-1.5 text-left group border-b border-[#A8814C]/15 last:border-b-0"
    >
      <span className="flex items-center gap-2 text-[12px] text-[#EDE3D5] group-hover:text-[#F5D692] transition-colors">
        {swatch && (
          <span
            className="w-2.5 h-2.5 shrink-0 border border-black/50"
            style={{ backgroundColor: swatch }}
          />
        )}
        {label}
      </span>
      <span
        className={`w-9 h-4.5 relative border transition-colors ${
          checked
            ? 'bg-[#E5B869]/25 border-[#E5B869]'
            : 'bg-[#1D1512] border-[#A8814C]/35'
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

export default function PhysicsLabDrawer({
  config,
  telemetry,
  onUpdate,
  onReset,
  onStepFrame,
  onLaunchBoulder,
  onDropCascade,
  onImpulseBlast,
  onSpawnRagdoll,
  onSpawnWuxiaDuel,
  onClearSandbox,
  onClose,
}: PhysicsLabDrawerProps) {
  const [tab, setTab] = useState<LabTab>('ik');

  const allGizmosOn =
    config.gizmoFootTargets &&
    config.gizmoIkChains &&
    config.gizmoTailAndLookAt &&
    config.gizmoForceVectors &&
    config.gizmoColliders;

  const setAllGizmos = (enabled: boolean) => {
    onUpdate({
      gizmoFootTargets: enabled,
      gizmoIkChains: enabled,
      gizmoTailAndLookAt: enabled,
      gizmoForceVectors: enabled,
      gizmoColliders: enabled,
    });
  };

  return (
    <motion.aside
      initial={{ y: 24, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      exit={{ y: 24, opacity: 0 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-x-2 bottom-2 top-auto z-30 max-h-[68dvh] rounded-t-[8px] sm:top-3 sm:right-3 sm:left-auto sm:bottom-20 sm:max-h-none sm:w-[368px] sm:rounded-none bg-[#0E0A09] border border-[#A8814C]/40 shadow-[0_18px_42px_rgba(0,0,0,0.78)] flex flex-col pointer-events-auto select-none text-[#F2E9DC] overflow-hidden"
    >
      {/* Mobile Bottom-Sheet Drag Indicator */}
      <div className="flex justify-center pt-2 pb-0.5 sm:hidden bg-[#150F0D]">
        <div className="h-1 w-10 rounded-full bg-[#A8814C]/45" />
      </div>

      {/* Header */}
      <div className="px-3.5 py-2.5 sm:px-4 sm:py-3 border-b border-[#A8814C]/30 bg-[#150F0D] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Bone className="w-4 h-4 text-[#E5B869] shrink-0" />
          <div className="truncate">
            <h2 className="font-serif text-[14px] tracking-[0.1em] uppercase text-[#F5D692] leading-tight">
              IK &amp; Physics Lab
            </h2>
            <p className="text-[11px] text-[#A99783] leading-tight truncate">
              Procedural kinematics &amp; rigid-body engine
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onReset}
            title="Reset IK & Physics Defaults"
            className="min-h-[38px] sm:min-h-0 sm:h-7 px-2.5 border border-[#A8814C]/35 bg-[#1D1512] hover:border-[#E5B869] text-[#C7B8A5] hover:text-[#F5D692] flex items-center gap-1 text-[11px] whitespace-nowrap transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Physics Lab"
            className="min-w-[38px] min-h-[38px] sm:min-w-0 sm:min-h-0 sm:w-7 sm:h-7 border border-[#A8814C]/35 bg-[#1D1512] hover:border-[#E5B869] text-[#C7B8A5] hover:text-[#F5D692] flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Unboxed Tabular Telemetry Strip */}
      <div className="px-3.5 py-2 sm:px-4 border-b border-[#A8814C]/25 bg-[#120D0B] font-mono tabular-nums text-[10.5px] text-[#BFB09E] space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span>
            Speed <strong className="text-[#E5B869]">{telemetry.playerSpeedMs.toFixed(1)}</strong> m/s
            {' · '}
            Slope <strong className="text-[#E5B869]">{telemetry.playerSlopeDeg}°</strong>
            {' · '}
            Feet{' '}
            <strong className="text-[#4ADE80]">
              {telemetry.groundedFeet}/{telemetry.totalFeet}
            </strong>
          </span>
          <span className="text-[#8E7D6B]">{telemetry.solverTimeMs.toFixed(2)} ms</span>
        </div>
        <div className="flex items-center justify-between gap-2 text-[#9F8F7D]">
          <span>
            Bodies <strong className="text-[#E2D6C5]">{telemetry.activeBodies}</strong>
            {' · '}
            Rocks <strong className="text-[#E2D6C5]">{telemetry.activeBoulders}</strong>
            {' · '}
            Ragdolls <strong className="text-[#E2D6C5]">{telemetry.activeRagdolls}</strong>
          </span>
          <span>
            Submerged <strong className="text-[#38BDF8]">{telemetry.submergedPct}%</strong>
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 pt-0.5 border-t border-[#A8814C]/15 text-[#C7B8A5]">
          <span className="truncate">
            Stance{' '}
            <strong className="text-[#38BDF8]">
              {MARTIAL_STANCE_LABELS[telemetry.martialStance]}
            </strong>
          </span>
          <span className="shrink-0">
            Shatter <strong className="text-[#F97316]">{telemetry.wallCrashCount}</strong>
            {' · '}
            Parry <strong className="text-[#34D399]">{telemetry.deflectCount}</strong>
            {' · '}
            Vault <strong className="text-[#38BDF8]">{telemetry.qinggongVaultCount}</strong>
          </span>
        </div>
      </div>

      {/* Simulation Transport Bar (Play / Pause / Step / Time Scale) */}
      <div className="px-3.5 py-2 sm:px-4 border-b border-[#A8814C]/25 bg-[#16100E] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdate({ paused: !config.paused })}
            className={`min-h-[36px] sm:min-h-0 sm:h-7 px-2.5 border text-[11px] font-medium flex items-center gap-1.5 whitespace-nowrap transition-colors ${
              config.paused
                ? 'border-[#E5B869] bg-[#E5B869]/20 text-[#F5D692]'
                : 'border-[#A8814C]/35 bg-[#1F1713] text-[#E2D6C5] hover:border-[#E5B869]/70'
            }`}
          >
            {config.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
            {config.paused ? 'Resume' : 'Pause'}
          </button>
          <button
            type="button"
            onClick={onStepFrame}
            title="Advance simulation by exactly 1/60s"
            className="min-h-[36px] sm:min-h-0 sm:h-7 px-2.5 border border-[#A8814C]/35 bg-[#1F1713] hover:border-[#E5B869] text-[#E2D6C5] hover:text-[#F5D692] text-[11px] font-medium flex items-center gap-1 whitespace-nowrap transition-colors"
          >
            <SkipForward className="w-3 h-3" />
            Step 1/60s
          </button>
        </div>
        <div className="flex items-center gap-1 font-mono text-[10.5px]">
          {[0.25, 0.5, 1.0].map((ts) => (
            <button
              key={ts}
              type="button"
              onClick={() => onUpdate({ timeScale: ts, paused: false })}
              className={`min-h-[34px] sm:min-h-0 sm:h-6 px-2 sm:px-1.5 border transition-colors ${
                Math.abs(config.timeScale - ts) < 0.03 && !config.paused
                  ? 'border-[#E5B869] bg-[#E5B869]/20 text-[#F5D692]'
                  : 'border-[#A8814C]/25 bg-[#1A1310] text-[#9F8F7D] hover:text-[#E2D6C5]'
              }`}
            >
              {ts}x
            </button>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-[#A8814C]/30 bg-[#130E0C]">
        {(
          [
            { id: 'ik', label: 'IK Solvers', icon: Bone },
            { id: 'physics', label: 'Physics', icon: Activity },
            { id: 'gizmos', label: 'Lab & Gizmos', icon: Eye },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`min-h-[42px] sm:min-h-0 py-2.5 px-2 text-[11.5px] font-medium flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
                active
                  ? 'border-[#E5B869] text-[#F5D692] bg-[#1B1411]'
                  : 'border-transparent text-[#9F8F7D] hover:text-[#EDE3D5]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {tab === 'ik' && (
          <>
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] uppercase tracking-[0.12em] text-[#E5B869] font-semibold flex items-center gap-1.5">
                  <Compass className="w-3.5 h-3.5" />
                  Foot Grounding &amp; Slope IK
                </h3>
                <button
                  type="button"
                  onClick={() => onUpdate({ ikEnabled: !config.ikEnabled })}
                  className={`h-6 px-2 border text-[10.5px] font-medium transition-colors ${
                    config.ikEnabled
                      ? 'border-[#E5B869] bg-[#E5B869]/20 text-[#F5D692]'
                      : 'border-[#A8814C]/35 bg-[#1B1411] text-[#8E7D6B]'
                  }`}
                >
                  {config.ikEnabled ? 'IK Active' : 'IK Off'}
                </button>
              </div>
              <SliderRow
                label="2-Bone Foot IK Weight"
                value={config.footIkWeight}
                min={0}
                max={1}
                step={0.05}
                display={`${Math.round(config.footIkWeight * 100)}%`}
                disabled={!config.ikEnabled}
                onChange={(v) => onUpdate({ footIkWeight: v })}
              />
              <SliderRow
                label="Terrain Slope Alignment"
                value={config.slopeAlignmentWeight}
                min={0}
                max={1}
                step={0.05}
                display={`${Math.round(config.slopeAlignmentWeight * 100)}%`}
                disabled={!config.ikEnabled}
                onChange={(v) => onUpdate({ slopeAlignmentWeight: v })}
              />
              <SliderRow
                label="Stride Step Arc Height"
                value={config.stepHeight}
                min={0.1}
                max={0.85}
                step={0.05}
                display={`${config.stepHeight.toFixed(2)} m`}
                disabled={!config.ikEnabled}
                onChange={(v) => onUpdate({ stepHeight: v })}
              />
            </section>

            <div className="h-px bg-[#A8814C]/20" />

            <section className="space-y-2.5">
              <h3 className="text-[11px] uppercase tracking-[0.12em] text-[#E5B869] font-semibold flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                Head Look-At &amp; Combat Reach
              </h3>
              <ToggleRow
                label="Dynamic Head & Neck Target Look-At"
                checked={config.lookAtEnabled}
                onToggle={() => onUpdate({ lookAtEnabled: !config.lookAtEnabled })}
              />
              <SliderRow
                label="Look-At Tracking Weight"
                value={config.lookAtWeight}
                min={0}
                max={1}
                step={0.05}
                display={`${Math.round(config.lookAtWeight * 100)}%`}
                disabled={!config.ikEnabled || !config.lookAtEnabled}
                onChange={(v) => onUpdate({ lookAtWeight: v })}
              />
              <SliderRow
                label="Combat Strike & Bite Reach"
                value={config.combatIkWeight}
                min={0}
                max={1}
                step={0.05}
                display={`${Math.round(config.combatIkWeight * 100)}%`}
                disabled={!config.ikEnabled}
                onChange={(v) => onUpdate({ combatIkWeight: v })}
              />
            </section>

            <div className="h-px bg-[#A8814C]/20" />

            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] uppercase tracking-[0.12em] text-[#38BDF8] font-semibold flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5 text-[#38BDF8]" />
                  Wuxia Martial Arts IK &amp; Qi Physics
                </h3>
                <button
                  type="button"
                  onClick={onSpawnWuxiaDuel}
                  className="h-6 px-2 border border-[#F59E0B] bg-gradient-to-r from-[#7C2D12] to-[#9A3412] hover:brightness-115 text-[10px] font-bold text-[#FEF08A] flex items-center gap-1 transition-all"
                >
                  <Swords className="w-3 h-3 text-[#FDE047]" />
                  Kung-Fu Duel
                </button>
              </div>
              <ToggleRow
                label="Wuxia Kung-Fu Choreography & Qi Rings"
                swatch="#38BDF8"
                checked={config.wuxiaCombatEnabled}
                onToggle={() =>
                  onUpdate({ wuxiaCombatEnabled: !config.wuxiaCombatEnabled })
                }
              />
              <ToggleRow
                label="Cinematic Bullet-Time Slow-Mo on Climax"
                swatch="#F59E0B"
                checked={config.qinggongSlowMoEnabled}
                onToggle={() =>
                  onUpdate({
                    qinggongSlowMoEnabled: !config.qinggongSlowMoEnabled,
                  })
                }
              />
              <SliderRow
                label="2-Bone High Flying Kick IK Weight"
                value={config.martialKickIkWeight}
                min={0}
                max={1.5}
                step={0.05}
                display={`${Math.round(config.martialKickIkWeight * 100)}%`}
                disabled={!config.ikEnabled || !config.wuxiaCombatEnabled}
                onChange={(v) => onUpdate({ martialKickIkWeight: v })}
              />
              <SliderRow
                label="Qi Shockwave & Wall-Shatter Impulse"
                value={config.qiImpulseScale}
                min={0.5}
                max={2.5}
                step={0.1}
                display={`${config.qiImpulseScale.toFixed(1)}x`}
                disabled={!config.wuxiaCombatEnabled}
                onChange={(v) => onUpdate({ qiImpulseScale: v })}
              />
            </section>

            <div className="h-px bg-[#A8814C]/20" />

            <section className="space-y-2.5">
              <h3 className="text-[11px] uppercase tracking-[0.12em] text-[#E5B869] font-semibold flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" />
                FABRIK Tail &amp; Spine Spring
              </h3>
              <ToggleRow
                label="4-Node FABRIK + Verlet Tail Chain"
                checked={config.tailIkEnabled}
                onToggle={() => onUpdate({ tailIkEnabled: !config.tailIkEnabled })}
              />
              <SliderRow
                label="Tail Spring Stiffness"
                value={config.tailStiffness}
                min={4}
                max={42}
                step={1}
                display={`${config.tailStiffness.toFixed(0)}`}
                disabled={!config.ikEnabled || !config.tailIkEnabled}
                onChange={(v) => onUpdate({ tailStiffness: v })}
              />
              <SliderRow
                label="Tail Inertia Damping"
                value={config.tailDamping}
                min={0.5}
                max={10}
                step={0.5}
                display={`${config.tailDamping.toFixed(1)}`}
                disabled={!config.ikEnabled || !config.tailIkEnabled}
                onChange={(v) => onUpdate({ tailDamping: v })}
              />
            </section>
          </>
        )}

        {tab === 'physics' && (
          <>
            <section className="space-y-2.5">
              <h3 className="text-[11px] uppercase tracking-[0.12em] text-[#E5B869] font-semibold flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5" />
                Rigid-Body Dynamics &amp; Slope Gravity
              </h3>
              <SliderRow
                label="Simulation Time Scale"
                value={config.timeScale}
                min={0.1}
                max={1.5}
                step={0.05}
                display={`${config.timeScale.toFixed(2)}x`}
                onChange={(v) => onUpdate({ timeScale: v })}
              />
              <SliderRow
                label="Gravity"
                value={config.gravity}
                min={6}
                max={48}
                step={1}
                display={`${config.gravity.toFixed(0)} m/s²`}
                onChange={(v) => onUpdate({ gravity: v })}
              />
              <SliderRow
                label="Ground Friction"
                value={config.groundFriction}
                min={1}
                max={14}
                step={0.5}
                display={`${config.groundFriction.toFixed(1)}`}
                onChange={(v) => onUpdate({ groundFriction: v })}
              />
              <SliderRow
                label="Downhill Slope Gravity"
                value={config.slopeSlideStrength}
                min={0}
                max={1.6}
                step={0.05}
                display={`${Math.round(config.slopeSlideStrength * 100)}%`}
                onChange={(v) => onUpdate({ slopeSlideStrength: v })}
              />
              <SliderRow
                label="Combat Knockback Scale"
                value={config.knockbackScale}
                min={0.3}
                max={2.6}
                step={0.1}
                display={`${config.knockbackScale.toFixed(1)}x`}
                onChange={(v) => onUpdate({ knockbackScale: v })}
              />
              <SliderRow
                label="Bounce Restitution"
                value={config.restitution}
                min={0}
                max={0.9}
                step={0.05}
                display={`${Math.round(config.restitution * 100)}%`}
                onChange={(v) => onUpdate({ restitution: v })}
              />
            </section>

            <div className="h-px bg-[#A8814C]/20" />

            <section className="space-y-2.5">
              <h3 className="text-[11px] uppercase tracking-[0.12em] text-[#38BDF8] font-semibold flex items-center gap-1.5">
                <Waves className="w-3.5 h-3.5" />
                Water Buoyancy &amp; Fluid Drag
              </h3>
              <SliderRow
                label="Archimedes Buoyancy Lift"
                value={config.waterBuoyancy}
                min={0.2}
                max={2.2}
                step={0.05}
                display={`${config.waterBuoyancy.toFixed(2)}x`}
                onChange={(v) => onUpdate({ waterBuoyancy: v })}
              />
              <SliderRow
                label="Hydrodynamic Water Drag"
                value={config.waterDrag}
                min={0.5}
                max={6}
                step={0.25}
                display={`${config.waterDrag.toFixed(2)}`}
                onChange={(v) => onUpdate({ waterDrag: v })}
              />
            </section>

            <div className="h-px bg-[#A8814C]/20" />

            <section className="space-y-2.5">
              <h3 className="text-[11px] uppercase tracking-[0.12em] text-[#E5B869] font-semibold flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5" />
                Articulated Verlet Ragdolls
              </h3>
              <ToggleRow
                label="Enable Ragdoll Physics on Defeat"
                checked={config.ragdollEnabled}
                onToggle={() => onUpdate({ ragdollEnabled: !config.ragdollEnabled })}
              />
              <SliderRow
                label="Constraint Stiffness"
                value={config.ragdollStiffness}
                min={0.25}
                max={1}
                step={0.05}
                display={`${Math.round(config.ragdollStiffness * 100)}%`}
                disabled={!config.ragdollEnabled}
                onChange={(v) => onUpdate({ ragdollStiffness: v })}
              />
            </section>
          </>
        )}

        {tab === 'gizmos' && (
          <>
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[11px] uppercase tracking-[0.12em] text-[#E5B869] font-semibold flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" />
                  3D IK &amp; Force Gizmos
                </h3>
                <button
                  type="button"
                  onClick={() => setAllGizmos(!allGizmosOn)}
                  className="h-6 px-2 border border-[#A8814C]/35 bg-[#1D1512] hover:border-[#E5B869] text-[10.5px] text-[#E2D6C5] hover:text-[#F5D692] transition-colors"
                >
                  {allGizmosOn ? 'Hide All' : 'Show All'}
                </button>
              </div>
              <div className="pt-0.5">
                <ToggleRow
                  label="Foot Targets & Knee Poles"
                  swatch="#38E28A"
                  checked={config.gizmoFootTargets}
                  onToggle={() =>
                    onUpdate({ gizmoFootTargets: !config.gizmoFootTargets })
                  }
                />
                <ToggleRow
                  label="2-Bone IK Chains & Ragdoll Graph"
                  swatch="#F5C757"
                  checked={config.gizmoIkChains}
                  onToggle={() =>
                    onUpdate({ gizmoIkChains: !config.gizmoIkChains })
                  }
                />
                <ToggleRow
                  label="FABRIK Tail, Look-At & Strike Rays"
                  swatch="#EB6BD9"
                  checked={config.gizmoTailAndLookAt}
                  onToggle={() =>
                    onUpdate({ gizmoTailAndLookAt: !config.gizmoTailAndLookAt })
                  }
                />
                <ToggleRow
                  label="Velocity, Buoyancy & Impulse Vectors"
                  swatch="#38BDF8"
                  checked={config.gizmoForceVectors}
                  onToggle={() =>
                    onUpdate({ gizmoForceVectors: !config.gizmoForceVectors })
                  }
                />
                <ToggleRow
                  label="Rigid-Body Collider Wireframes"
                  swatch="#D6A954"
                  checked={config.gizmoColliders}
                  onToggle={() =>
                    onUpdate({ gizmoColliders: !config.gizmoColliders })
                  }
                />
              </div>
            </section>

            <div className="h-px bg-[#A8814C]/20" />

            <section className="space-y-2.5">
              <h3 className="text-[11px] uppercase tracking-[0.12em] text-[#E5B869] font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Live Physics Sandbox Tools
              </h3>
              <p className="text-[11px] text-[#A99783] leading-relaxed">
                Launch boulders into hills or enemies for kinetic crush damage, detonate radial impulses, or drop Verlet ragdoll test bodies.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onLaunchBoulder}
                  className="h-9 px-2.5 border border-[#A8814C]/45 bg-[#1D1512] hover:border-[#E5B869] hover:bg-[#271C16] text-[11.5px] font-medium text-[#F2E9DC] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Box className="w-3.5 h-3.5 text-[#E5B869] shrink-0" />
                  Launch Rock
                </button>
                <button
                  type="button"
                  onClick={onDropCascade}
                  className="h-9 px-2.5 border border-[#A8814C]/45 bg-[#1D1512] hover:border-[#E5B869] hover:bg-[#271C16] text-[11.5px] font-medium text-[#F2E9DC] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Flame className="w-3.5 h-3.5 text-[#F97316] shrink-0" />
                  Rock Cascade
                </button>
                <button
                  type="button"
                  onClick={onImpulseBlast}
                  className="h-9 px-2.5 border border-[#38BDF8]/45 bg-[#111A21] hover:border-[#38BDF8] hover:bg-[#162530] text-[11.5px] font-medium text-[#E0F2FE] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Zap className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                  Impulse Blast
                </button>
                <button
                  type="button"
                  onClick={onSpawnRagdoll}
                  className="h-9 px-2.5 border border-[#DC2626]/45 bg-[#211212] hover:border-[#EF4444] hover:bg-[#2C1616] text-[11.5px] font-medium text-[#FEE2E2] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Bone className="w-3.5 h-3.5 text-[#F87171] shrink-0" />
                  Drop Ragdoll
                </button>
              </div>
              <button
                type="button"
                onClick={onSpawnWuxiaDuel}
                className="w-full h-9 px-3 border border-[#F59E0B] bg-gradient-to-r from-[#7C2D12] via-[#9A3412] to-[#78350F] hover:brightness-115 text-[11.5px] font-bold text-[#FEF08A] flex items-center justify-center gap-1.5 transition-all shadow-[0_4px_14px_rgba(245,158,11,0.28)]"
              >
                <Swords className="w-3.5 h-3.5 text-[#FDE047]" />
                Summon Wuxia Kung-Fu Duel Arena
              </button>
              <button
                type="button"
                onClick={onClearSandbox}
                className="w-full h-8 px-3 border border-[#A8814C]/30 bg-[#150F0D] hover:border-[#E5B869]/70 text-[11.5px] text-[#BFB09E] hover:text-[#F5D692] flex items-center justify-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Sandbox Rocks &amp; Ragdolls
              </button>
              <Link
                href="/canvas-physics"
                className="w-full h-9 px-3 border border-[#E5B869]/65 bg-[#221811] hover:border-[#E5B869] hover:bg-[#2C1F16] text-[11.5px] font-semibold text-[#F5D692] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                Open HTML5 2D Canvas Physics Loop
              </Link>
            </section>
          </>
        )}
      </div>
    </motion.aside>
  );
}
