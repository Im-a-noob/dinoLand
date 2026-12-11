'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import {
  Box,
  ExternalLink,
  Hammer,
  Layers,
  RotateCcw,
  SlidersHorizontal,
  Users,
  X,
} from 'lucide-react';
import {
  createDefaultSmartMaterial,
  SPECIES_CATALOG,
} from '@/lib/dino/types';
import { CharacterForgeModalProps, ForgeTab } from './forge/ForgeControls';
import { ForgeOperatorsTab } from './forge/ForgeOperatorsTab';
import { ForgePipelineTab } from './forge/ForgePipelineTab';
import { ForgeMaterialsTab } from './forge/ForgeMaterialsTab';
import { ForgeReviewTab } from './forge/ForgeReviewTab';

export function CharacterForgeModal({
  species,
  skinId,
  currentBiome,
  unlockedSkins,
  config,
  audit,
  prototypeAnim,
  onUpdateConfig,
  onSetPrototypeAnim,
  onSelectSpecies,
  onSelectSkin,
  onClose,
}: CharacterForgeModalProps) {
  const [tab, setTab] = useState<ForgeTab>('operators');
  const specCfg = SPECIES_CATALOG[species];
  const activeStageLabel =
    config.pipelineStage === 'blockout'
      ? '01 · Rough Blockout'
      : config.pipelineStage === 'silhouette'
        ? '02 · Silhouette Refinement'
        : '03 · Final Fixation';

  return (
    <motion.aside
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      onPointerDown={(e) => e.stopPropagation()}
      className="d3-stone-panel fixed inset-x-2 bottom-2 top-auto z-30 flex max-h-[66dvh] flex-col overflow-hidden rounded-t-[8px] sm:top-4 sm:left-4 sm:right-auto sm:bottom-4 sm:max-h-none sm:w-[436px] sm:rounded-[4px]"
      aria-label="Character Forge Studio"
    >
      {/* Mobile Bottom-Sheet Drag Handle */}
      <div className="flex justify-center pt-2 pb-0.5 sm:hidden">
        <div className="h-1 w-10 rounded-full bg-[#9A7544]/45" />
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-b border-[#9A7544]/35 px-4 py-3 sm:py-3.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Hammer className="h-4 w-4 shrink-0 text-[#F5C16C]" />
            <h2 className="truncate font-display text-base font-bold tracking-wide text-[#F5E6CC]">
              Character Forge
            </h2>
          </div>
          <p className="mt-0.5 truncate text-xs text-[#BFA98E]">
            {specCfg.name} · {activeStageLabel}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <Link
            href={`/design?species=${species}&skin=${skinId}`}
            title="Open dedicated 3D Mesh Design Studio"
            className="flex h-10 sm:h-8 items-center gap-1 rounded-[3px] border border-[#E5B869]/50 bg-[#1B130F] px-2.5 text-[11px] font-semibold text-[#FDE68A] transition-colors hover:border-[#E5B869] hover:text-white whitespace-nowrap"
          >
            <ExternalLink className="h-3 w-3 shrink-0" />
            3D Studio
          </Link>
          <button
            type="button"
            onClick={() =>
              onUpdateConfig(createDefaultSmartMaterial(species))
            }
            title="Reset Forge settings to species default"
            className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-[3px] border border-[#8E6D43]/35 bg-[#140E0C] text-[#C8B7A0] transition-colors hover:border-[#E5B869] hover:text-[#FFF3DB]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Character Forge"
            className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-[3px] border border-[#8E6D43]/35 bg-[#140E0C] text-[#C8B7A0] transition-colors hover:border-[#E5B869] hover:text-[#FFF3DB]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Primary Studio Tabs (Subtracted Hairline Underline Bar) */}
      <div className="grid grid-cols-4 border-b border-[#9A7544]/25 bg-[#0E0A08] px-1.5">
        {(
          [
            ['operators', '3D Ops', Box],
            ['pipeline', 'Pipeline', Layers],
            ['materials', 'Materials', SlidersHorizontal],
            ['review', 'Review', Users],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`relative min-h-[42px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-1.5 py-2.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                active
                  ? 'text-[#FDE68A]'
                  : 'text-[#A8967E] hover:text-[#F5E6CC]'
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${
                  active ? 'text-[#F5C16C]' : 'text-[#8F7B63]'
                }`}
              />
              {label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-[#E5B869] to-transparent"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Studio Body */}
      <div className="d3-scroll flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
        {tab === 'operators' && (
          <ForgeOperatorsTab
            config={config}
            audit={audit}
            onUpdateConfig={onUpdateConfig}
          />
        )}
        {tab === 'pipeline' && (
          <ForgePipelineTab
            config={config}
            audit={audit}
            prototypeAnim={prototypeAnim}
            onUpdateConfig={onUpdateConfig}
            onSetPrototypeAnim={onSetPrototypeAnim}
          />
        )}
        {tab === 'materials' && (
          <ForgeMaterialsTab
            species={species}
            skinId={skinId}
            currentBiome={currentBiome}
            unlockedSkins={unlockedSkins}
            config={config}
            onUpdateConfig={onUpdateConfig}
            onSelectSpecies={onSelectSpecies}
            onSelectSkin={onSelectSkin}
          />
        )}
        {tab === 'review' && (
          <ForgeReviewTab
            species={species}
            config={config}
            audit={audit}
            prototypeAnim={prototypeAnim}
            onUpdateConfig={onUpdateConfig}
            onSetPrototypeAnim={onSetPrototypeAnim}
          />
        )}
      </div>

      {/* Footer Shortcut Hint */}
      <div className="flex items-center justify-between border-t border-[#9A7544]/25 bg-[#110C0A] px-4 py-2 text-[11px] text-[#9A8872]">
        <span>Live 3D turntable · Drag viewport to inspect</span>
        <span className="font-mono text-[#C8B7A0]">[B] Toggle</span>
      </div>
    </motion.aside>
  );
}
