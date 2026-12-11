'use client';

import React, { useState } from 'react';
import { Activity, Check, Sparkles } from 'lucide-react';
import {
  CharacterAuditSnapshot,
  ECOLOGY_PRESETS,
  PrototypeAnimId,
  ReviewDisciplineId,
  SmartMaterialConfig,
  SPECIES_DEFAULT_ECOLOGY,
  SpeciesId,
} from '@/lib/dino/types';
import { MetricTile, ReviewNote } from './ForgeControls';

export function ForgeReviewTab({
  species,
  config,
  audit,
  prototypeAnim,
  onUpdateConfig,
  onSetPrototypeAnim,
}: {
  species: SpeciesId;
  config: SmartMaterialConfig;
  audit: CharacterAuditSnapshot;
  prototypeAnim: PrototypeAnimId;
  onUpdateConfig: (patch: Partial<SmartMaterialConfig>) => void;
  onSetPrototypeAnim: (anim: PrototypeAnimId) => void;
}) {
  const [discipline, setDiscipline] =
    useState<ReviewDisciplineId>('art_direction');
  const naturalEcologyId = SPECIES_DEFAULT_ECOLOGY[species];
  const naturalEcology = ECOLOGY_PRESETS[naturalEcologyId];
  const activeEcology = ECOLOGY_PRESETS[config.ecologyPreset];
  const aspectNumeric = parseFloat(audit.silhouetteAspect.split(':')[0] ?? '1.5');

  // Objective interdisciplinary review notes derived directly from live 3D rig telemetry
  const reviewNotesByDiscipline: Record<ReviewDisciplineId, ReviewNote[]> = {
    art_direction: [
      config.strategicSubtraction && audit.subtractedVoxels > 0
        ? {
            id: 'ad-sub-ok',
            status: 'aligned',
            headline: `Silhouette Subtraction Active (${audit.subtractedVoxels} noise voxels stripped)`,
            rationale:
              'Unnecessary surface clutter is carved away around the waist, brow, and dorsal flank for an iconic read at combat distance.',
            actionLabel:
              config.inspectMode === 'silhouette'
                ? 'Exit Silhouette View'
                : 'Verify in Silhouette View',
            onAction: () =>
              onUpdateConfig({
                inspectMode:
                  config.inspectMode === 'silhouette' ? 'final' : 'silhouette',
              }),
          }
        : {
            id: 'ad-sub-fix',
            status: 'action',
            headline: 'Silhouette Contains Unfiltered Surface Noise',
            rationale:
              'Apply Strategic Subtraction to remove stray edge voxels and tighten the core silhouette before adding surface details.',
            actionLabel: 'Enable Strategic Subtraction',
            onAction: () =>
              onUpdateConfig({
                strategicSubtraction: true,
                pipelineStage:
                  config.pipelineStage === 'blockout'
                    ? 'silhouette'
                    : config.pipelineStage,
              }),
          },
      config.pipelineStage === 'final'
        ? {
            id: 'ad-stage-ok',
            status: 'aligned',
            headline: 'Design Fixation Reached',
            rationale: `Mesh is locked at Final stage with ${audit.avgEdgeCurvature}% convex edge highlight and ${audit.avgCavityAo}% baked cavity contrast.`,
          }
        : {
            id: 'ad-stage-next',
            status: 'action',
            headline: `Currently in ${config.pipelineStage === 'blockout' ? 'Blockout' : 'Silhouette'} Iteration`,
            rationale:
              'Advance to Final Fixation once macro proportions and contour rhythm pass the silhouette readability test.',
            actionLabel: 'Advance to Final Stage',
            onAction: () =>
              onUpdateConfig({
                pipelineStage: 'final',
                inspectMode: 'final',
              }),
          },
      {
        id: 'ad-clay',
        status: config.inspectMode === 'clay_ao' ? 'aligned' : 'action',
        headline: 'Form & Cavity Occlusion Audit',
        rationale:
          'Detach from color palettes momentarily using Clay + AO mode to evaluate pure sculptural volume and shadow depth.',
        actionLabel:
          config.inspectMode === 'clay_ao'
            ? 'Return to Lit PBR'
            : 'Inspect Clay + Baked AO',
        onAction: () =>
          onUpdateConfig({
            inspectMode: config.inspectMode === 'clay_ao' ? 'final' : 'clay_ao',
          }),
      },
    ],
    combat_design: [
      aspectNumeric >= 1.45
        ? {
            id: 'cd-read-ok',
            status: 'aligned',
            headline: `Readable Attack Axis (${audit.silhouetteAspect} profile ratio)`,
            rationale:
              'Forward snout-to-tail length clearly telegraphs bite lunge vectors and tail-whip sweep arcs under isometric camera angles.',
            actionLabel:
              prototypeAnim === 'combo'
                ? 'Return to Idle'
                : 'Stress-Test 3-Hit Combo',
            onAction: () =>
              onSetPrototypeAnim(prototypeAnim === 'combo' ? 'idle' : 'combo'),
          }
        : {
            id: 'cd-read-warn',
            status: 'action',
            headline: `Compact Profile (${audit.silhouetteAspect} aspect)`,
            rationale:
              'Verify heavy attack telegraphing from high isometric angles so wind-up anticipation remains unmistakable.',
            actionLabel: 'Preview Heavy Slam',
            onAction: () => onSetPrototypeAnim('heavy'),
          },
      config.muscleSimIntensity >= 0.45
        ? {
            id: 'cd-sim-ok',
            status: 'aligned',
            headline: `Secondary Momentum Active (${Math.round(config.muscleSimIntensity * 100)}% spring flex)`,
            rationale:
              'Neck spring lag, tail counter-torque, and impact squash-stretch sell kinetic weight during leaps and finishers.',
            actionLabel:
              prototypeAnim === 'leap' ? 'Stop Leap Loop' : 'Test Leap Impact',
            onAction: () =>
              onSetPrototypeAnim(prototypeAnim === 'leap' ? 'idle' : 'leap'),
          }
        : {
            id: 'cd-sim-low',
            status: 'action',
            headline: 'Low Bio-Mechanical Follow-Through',
            rationale:
              'Increase Muscle & Spring Simulation so ribcage breathing, neck follow-through, and stride flex visibly register in motion.',
            actionLabel: 'Set Muscle Sim to 85%',
            onAction: () => onUpdateConfig({ muscleSimIntensity: 0.85 }),
          },
    ],
    tech_art: [
      config.vdmPlating && config.slashErosion && config.pipelineStage === 'final'
        ? {
            id: 'ta-sculpt-ok',
            status: 'aligned',
            headline: `Sculpt Brushes Baked (${audit.vdmPlatesCount} VDM plates · ${audit.slashScarsCount} slash scars)`,
            rationale:
              'Procedural VDM armor stamps and directional erosion strokes are compiled into shared zero-GC indexed buffers with baked vertex AO.',
          }
        : {
            id: 'ta-sculpt-fix',
            status: 'action',
            headline: 'Sculpting Brush Passes Incomplete',
            rationale:
              'Enable VDM Armor Plating and Slash Erosion at Final stage to bake repetitive plating and natural surface wear without extra draw calls.',
            actionLabel: 'Enable VDM + Slash Brushes',
            onAction: () =>
              onUpdateConfig({
                pipelineStage: 'final',
                vdmPlating: true,
                slashErosion: true,
              }),
          },
      config.showSkeleton || config.inspectMode === 'biomech'
        ? {
            id: 'ta-rig-ok',
            status: 'aligned',
            headline: `Skeletal Hierarchy Exposed (${audit.skeletalJoints} joints · ${audit.springChains} spring chains)`,
            rationale:
              'Cervical, spinal, caudal, and femur-tibia-ankle bones plus orange tendon lines are live-driven by the kinematic animation loop.',
            actionLabel: 'Hide X-Ray Rig',
            onAction: () =>
              onUpdateConfig({
                showSkeleton: false,
                inspectMode:
                  config.inspectMode === 'biomech'
                    ? 'final'
                    : config.inspectMode,
              }),
          }
        : {
            id: 'ta-rig-check',
            status: 'action',
            headline: 'Inspect Bio-Mechanical Joint Alignment',
            rationale:
              'Switch to Bio-Mech X-Ray mode to verify femur/knee pivots, ribcage breathing expansion, and cervical spring continuity.',
            actionLabel: 'Open Bio-Mech X-Ray',
            onAction: () =>
              onUpdateConfig({
                inspectMode: 'biomech',
                showSkeleton: true,
              }),
          },
      {
        id: 'ta-maps',
        status:
          config.aoStrength >= 0.4 && config.wearIntensity >= 0.35
            ? 'aligned'
            : 'action',
        headline: `Smart Mesh Maps (${Math.round(config.aoStrength * 100)}% AO · ${Math.round(config.wearIntensity * 100)}% Wear)`,
        rationale:
          'Curvature-driven edge peeling and hemisphere AO automatically adapt whenever species, scale pattern, or habitat changes.',
        actionLabel: 'Balance Smart Material Bake',
        onAction: () =>
          onUpdateConfig({
            aoStrength: 0.72,
            wearIntensity: 0.58,
            dustIntensity: 0.45,
          }),
      },
    ],
    ecology_lore: [
      audit.ecologyAligned
        ? {
            id: 'el-match-ok',
            status: 'aligned',
            headline: `Habitat Aligned: ${activeEcology.name}`,
            rationale: audit.ecologyRationale,
          }
        : {
            id: 'el-match-alt',
            status: 'action',
            headline:
              config.ecologyPreset === 'obsidian_construct'
                ? 'Artificial Construct Override Active'
                : `Cross-Biome Adaptation (${activeEcology.name})`,
            rationale: audit.ecologyRationale,
            actionLabel: `Match ${naturalEcology.name}`,
            onAction: () =>
              onUpdateConfig({ ecologyPreset: naturalEcologyId }),
          },
      {
        id: 'el-construct',
        status:
          config.ecologyPreset === 'obsidian_construct' ? 'aligned' : 'action',
        headline: 'Compare Organic vs. Artificial Logic',
        rationale:
          'Test how sharp, cold, low-roughness mechanical plating transforms silhouette perception compared to organic desert or volcanic wear.',
        actionLabel:
          config.ecologyPreset === 'obsidian_construct'
            ? `Restore ${naturalEcology.name}`
            : 'Test Obsidian Construct',
        onAction: () =>
          onUpdateConfig({
            ecologyPreset:
              config.ecologyPreset === 'obsidian_construct'
                ? naturalEcologyId
                : 'obsidian_construct',
            pipelineStage: 'final',
            inspectMode: 'final',
          }),
      },
    ],
  };

  return (
          <>
            {/* Real Computed 3D Rig Telemetry */}
            <section>
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-display font-bold tracking-wide text-[#EED9B7]">
                  <Activity className="h-3.5 w-3.5 text-[#F5C16C]" />
                  Objective 3D Rig Telemetry
                </span>
                <span className="font-mono text-[11px] tabular-nums text-[#B8A68E]">
                  {audit.silhouetteAspect} profile
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <MetricTile
                  label="Active / Subtracted"
                  value={`${audit.activeVoxels} / -${audit.subtractedVoxels}`}
                />
                <MetricTile
                  label="VDM Plates · Slash Scars"
                  value={`${audit.vdmPlatesCount} · ${audit.slashScarsCount}`}
                />
                <MetricTile
                  label="Baked AO · Curvature"
                  value={`${audit.avgCavityAo}% · ${audit.avgEdgeCurvature}%`}
                />
                <MetricTile
                  label="Joints · Spring Chains"
                  value={`${audit.skeletalJoints} · ${audit.springChains}`}
                />
              </div>
            </section>

            {/* Interdisciplinary Review Perspectives */}
            <section className="border-t border-[#9A7544]/25 pt-3.5">
              <div className="font-display text-xs font-bold tracking-wide text-[#EED9B7]">
                Interdisciplinary Review Cycle
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#A8967E]">
                Evaluate the current rig objectively from four studio roles and
                apply non-destructive iterations directly.
              </p>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                {(
                  [
                    ['art_direction', 'Art Direction'],
                    ['combat_design', 'Combat Design'],
                    ['tech_art', 'Tech Art'],
                    ['ecology_lore', 'Ecology & Lore'],
                  ] as const
                ).map(([id, label]) => {
                  const active = discipline === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setDiscipline(id)}
                      className={`rounded-[3px] border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                        active
                          ? 'border-[#E5B869] bg-[#2B1D16] text-[#FFF3DB]'
                          : 'border-[#7A5E3D]/35 bg-[#140E0C] text-[#C2B097] hover:border-[#B58C52]/60'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 space-y-2.5">
                {reviewNotesByDiscipline[discipline].map((note) => (
                  <div
                    key={note.id}
                    className={`rounded-[3px] border p-3 ${
                      note.status === 'aligned'
                        ? 'border-[#3F7A4D]/55 bg-[#111A14]'
                        : 'border-[#B45309]/55 bg-[#1C130D]'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {note.status === 'aligned' ? (
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4ADE80]" />
                      ) : (
                        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F5C16C]" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="font-display text-xs font-bold text-[#F5E6CC]">
                          {note.headline}
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-[#C7B8A2]">
                          {note.rationale}
                        </p>
                        {note.actionLabel && note.onAction && (
                          <button
                            type="button"
                            onClick={note.onAction}
                            className="mt-2 inline-flex items-center gap-1.5 rounded-[3px] border border-[#E5B869]/70 bg-[#2A1D15] px-2.5 py-1 text-[11px] font-semibold text-[#FDE68A] transition-colors hover:brightness-115 whitespace-nowrap"
                          >
                            {note.actionLabel}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="d3-brass-rule mt-4" />
              <div className="mt-3 text-[11px] leading-relaxed text-[#A8967E]">
                <span className="font-display font-bold text-[#EED9B7]">
                  Studio Handbook
                </span>{' '}
                · Codified in{' '}
                <span className="font-mono text-[#D4A75A]">
                  docs/CHARACTER_DEVELOPMENT_SKILLS.md
                </span>{' '}
                and{' '}
                <span className="font-mono text-[#D4A75A]">
                  docs/UI_UX_AND_WORLD_DESIGN_SYSTEM.md
                </span>
                —governing dinosaurs, shrines, terrain props, and HUD restraint.
              </div>
            </section>
          </>
  );
}
