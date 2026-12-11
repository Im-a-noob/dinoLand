'use client';

import React from 'react';
import { Bone, Eye, Play, Scissors, Shield, Swords } from 'lucide-react';
import {
  CharacterAuditSnapshot,
  PrototypeAnimId,
  SmartMaterialConfig,
} from '@/lib/dino/types';
import {
  INSPECT_MODES,
  PIPELINE_STAGES,
  PROTOTYPE_MOTIONS,
  ToggleRow,
} from './ForgeControls';

export function ForgePipelineTab({
  config,
  audit,
  prototypeAnim,
  onUpdateConfig,
  onSetPrototypeAnim,
}: {
  config: SmartMaterialConfig;
  audit: CharacterAuditSnapshot;
  prototypeAnim: PrototypeAnimId;
  onUpdateConfig: (patch: Partial<SmartMaterialConfig>) => void;
  onSetPrototypeAnim: (anim: PrototypeAnimId) => void;
}) {
  return (
          <>
            {/* 1. Structured Iteration Pipeline */}
            <section>
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold tracking-wide text-[#EED9B7]">
                  Structured Iteration Pipeline
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#B8A68E]">
                  {audit.activeVoxels} voxels
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {PIPELINE_STAGES.map((st) => {
                  const selected = config.pipelineStage === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() =>
                        onUpdateConfig({ pipelineStage: st.id })
                      }
                      className={`rounded-[3px] border px-2.5 py-2 text-left transition-all ${
                        selected
                          ? 'border-[#E5B869] bg-gradient-to-b from-[#2B1D16] to-[#1A110D] text-[#FFF3DB]'
                          : 'border-[#7A5E3D]/35 bg-[#140E0C] text-[#C2B097] hover:border-[#B58C52]/65'
                      }`}
                    >
                      <div className="font-mono text-[10px] tabular-nums text-[#F5C16C]">
                        {st.step}
                      </div>
                      <div className="mt-0.5 font-display text-xs font-bold whitespace-nowrap">
                        {st.label}
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#BFA98E]">
                {
                  PIPELINE_STAGES.find((s) => s.id === config.pipelineStage)
                    ?.summary
                }
              </p>
            </section>

            {/* 2. Viewport Inspection & Silhouette Readability */}
            <section className="border-t border-[#9A7544]/25 pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-display font-bold tracking-wide text-[#EED9B7]">
                  <Eye className="h-3.5 w-3.5 text-[#F5C16C]" />
                  Viewport Inspection Mode
                </span>
                <span className="text-[11px] text-[#A8967E]">
                  {
                    INSPECT_MODES.find((m) => m.id === config.inspectMode)
                      ?.hint
                  }
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {INSPECT_MODES.map((m) => {
                  const active = config.inspectMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        onUpdateConfig({
                          inspectMode: m.id,
                          showSkeleton:
                            m.id === 'biomech' ? true : config.showSkeleton,
                        })
                      }
                      className={`rounded-[3px] border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#E5B869] bg-[#2B1D16] text-[#FFF3DB]'
                          : 'border-[#7A5E3D]/35 bg-[#140E0C] text-[#C2B097] hover:border-[#B58C52]/60 hover:text-[#F5E6CC]'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3. Sculpting Brushes & Strategic Subtraction */}
            <section className="border-t border-[#9A7544]/25 pt-3.5">
              <div className="font-display text-xs font-bold tracking-wide text-[#EED9B7]">
                Sculpting Passes &amp; Bio-Mechanical Rig
              </div>
              <div className="mt-2 space-y-2">
                <ToggleRow
                  icon={<Scissors className="h-3.5 w-3.5 text-[#F5C16C]" />}
                  title="Strategic Subtraction"
                  detail={`Strips stray noise for iconic silhouette (${audit.subtractedVoxels} removed)`}
                  enabled={config.strategicSubtraction}
                  onToggle={() =>
                    onUpdateConfig({
                      strategicSubtraction: !config.strategicSubtraction,
                    })
                  }
                />
                <ToggleRow
                  icon={<Shield className="h-3.5 w-3.5 text-[#F5C16C]" />}
                  title="VDM Armor Plating Brush"
                  detail={`Repetitive structural osteoderms & brow plates (${audit.vdmPlatesCount} stamped)`}
                  enabled={config.vdmPlating}
                  onToggle={() =>
                    onUpdateConfig({ vdmPlating: !config.vdmPlating })
                  }
                />
                <ToggleRow
                  icon={<Swords className="h-3.5 w-3.5 text-[#F5C16C]" />}
                  title="Slash Erosion Brush"
                  detail={`Directional surface scars, weathering & flank grooves (${audit.slashScarsCount} carved)`}
                  enabled={config.slashErosion}
                  onToggle={() =>
                    onUpdateConfig({ slashErosion: !config.slashErosion })
                  }
                />
                <ToggleRow
                  icon={<Bone className="h-3.5 w-3.5 text-[#38BDF8]" />}
                  title="3D Skeletal & Tendon Overlay"
                  detail={`Live articulated spine, ribs, femur-tibia pivots (${audit.skeletalJoints} joints)`}
                  enabled={
                    config.showSkeleton || config.inspectMode === 'biomech'
                  }
                  onToggle={() =>
                    onUpdateConfig({
                      showSkeleton: !config.showSkeleton,
                      inspectMode:
                        config.showSkeleton && config.inspectMode === 'biomech'
                          ? 'final'
                          : config.inspectMode,
                    })
                  }
                />
              </div>
            </section>

            {/* 4. Early-Stage Dynamic Motion Simulation */}
            <section className="border-t border-[#9A7544]/25 pt-3.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-display font-bold tracking-wide text-[#EED9B7]">
                  <Play className="h-3.5 w-3.5 text-[#F5C16C]" />
                  Prototyping Motion Simulation
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#F5C16C]">
                  {Math.round(config.muscleSimIntensity * 100)}% Flex
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#A8967E]">
                Test neck spring lag, tail counter-torque, ribcage breathing,
                and stride thigh flex live on the turntable.
              </p>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {PROTOTYPE_MOTIONS.map((m) => {
                  const active = prototypeAnim === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onSetPrototypeAnim(m.id)}
                      className={`rounded-[3px] border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#E5B869] bg-[#2B1D16] text-[#FDE68A]'
                          : 'border-[#7A5E3D]/35 bg-[#140E0C] text-[#C2B097] hover:border-[#B58C52]/60'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </section>
          </>
  );
}
