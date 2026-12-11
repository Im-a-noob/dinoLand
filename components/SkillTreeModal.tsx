'use client';

import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Crosshair,
  Crown,
  Flame,
  Hammer,
  Lock,
  RotateCcw,
  Shield,
  Skull,
  Sparkles,
  Swords,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import {
  DesktopControlScheme,
  SKILL_BRANCHES,
  SKILL_TREE_CATALOG,
  SkillBranchId,
  SkillNodeDefinition,
  SkillNodeId,
  UltimateSkillId,
} from '@/lib/dino/types';

function getSkillNodeIcon(id: SkillNodeId): React.ReactNode {
  switch (id) {
    case 'ferocity_fangs':
      return <Swords className="h-5 w-5" />;
    case 'ferocity_precision':
      return <Crosshair className="h-5 w-5" />;
    case 'ferocity_barrage':
      return <Zap className="h-5 w-5" />;
    case 'ferocity_executioner':
      return <Skull className="h-5 w-5" />;
    case 'cataclysm_fury':
      return <Flame className="h-5 w-5" />;
    case 'cataclysm_aftershock':
      return <Hammer className="h-5 w-5" />;
    case 'cataclysm_leap':
      return <Sparkles className="h-5 w-5" />;
    case 'cataclysm_wrath':
      return <Crown className="h-5 w-5" />;
    case 'bastion_scales':
      return <Shield className="h-5 w-5" />;
    case 'bastion_reflexes':
      return <Wind className="h-5 w-5" />;
    case 'bastion_aegis':
      return <Shield className="h-5 w-5" />;
    case 'bastion_sovereign':
      return <Crown className="h-5 w-5" />;
  }
}

function getBranchIcon(branch: SkillBranchId): React.ReactNode {
  if (branch === 'ferocity') return <Swords className="h-4 w-4 text-[#EF4444]" />;
  if (branch === 'cataclysm') return <Flame className="h-4 w-4 text-[#F59E0B]" />;
  return <Shield className="h-4 w-4 text-[#34D399]" />;
}

export function SkillTreeModal({
  skillPoints,
  totalSkillPointsEarned,
  skillRanks,
  activeUltimateId = 'cataclysm_leap',
  desktopControlScheme = 'moba_qwer',
  onSelectUltimate,
  onUpgrade,
  onReset,
  onClose,
}: {
  skillPoints: number;
  totalSkillPointsEarned: number;
  skillRanks: Record<SkillNodeId, number>;
  activeUltimateId?: UltimateSkillId;
  desktopControlScheme?: DesktopControlScheme;
  onSelectUltimate?: (id: UltimateSkillId) => void;
  onUpgrade: (id: SkillNodeId) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState<SkillNodeId>('cataclysm_leap');
  const [mobileBranch, setMobileBranch] = useState<SkillBranchId>('ferocity');
  const ultKeyLabel = desktopControlScheme === 'moba_qwer' ? 'R' : '4';

  const spentPoints = useMemo(
    () =>
      SKILL_TREE_CATALOG.reduce(
        (acc, node) => acc + (skillRanks[node.id] ?? 0),
        0,
      ),
    [skillRanks],
  );

  const selectedNode = useMemo(
    () =>
      SKILL_TREE_CATALOG.find((n) => n.id === selectedId) ??
      SKILL_TREE_CATALOG[0],
    [selectedId],
  );

  const isPrereqMet = (node: SkillNodeDefinition): boolean => {
    if (!node.requires) return true;
    return (skillRanks[node.requires] ?? 0) > 0;
  };

  const canUpgrade = (node: SkillNodeDefinition): boolean => {
    const rank = skillRanks[node.id] ?? 0;
    return skillPoints > 0 && rank < node.maxRank && isPrereqMet(node);
  };

  const selectedRank = skillRanks[selectedNode.id] ?? 0;
  const selectedCanUpgrade = canUpgrade(selectedNode);
  const selectedReqNode = selectedNode.requires
    ? SKILL_TREE_CATALOG.find((n) => n.id === selectedNode.requires)
    : null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-[#080605]/78 p-2 sm:p-5"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 14, scale: 0.98 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="d3-stone-panel flex max-h-[86dvh] sm:max-h-[90vh] w-[min(940px,97vw)] flex-col overflow-hidden rounded-t-[8px] sm:rounded-[4px]"
      >
        {/* Mobile Bottom-Sheet Drag Handle */}
        <div className="flex justify-center pt-2 pb-0.5 sm:hidden bg-[#120C0A]">
          <div className="h-1 w-10 rounded-full bg-[#9A7544]/45" />
        </div>

        {/* Top Forged Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#9A7544]/40 bg-[#120C0A] px-3.5 py-2.5 sm:px-5 sm:py-3.5">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base sm:text-xl font-extrabold tracking-wide text-[#F5E6CC] truncate">
              Primal Mastery Tree
            </h2>
            <p className="hidden sm:block text-xs text-[#B5A28A]">
              Invest points to unlock devastating Tier-3 Active Skills and Apex
              Capstones · Earn points from Growth, Kills, Elites &amp; Bounties
            </p>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="text-right">
              <div className="font-mono text-xs sm:text-sm font-bold tabular-nums text-[#F5C16C]">
                {skillPoints} Available
              </div>
              <div className="font-mono text-[10px] sm:text-[11px] tabular-nums text-[#9F8C74]">
                {spentPoints}/{totalSkillPointsEarned} Invested
              </div>
            </div>

            <button
              type="button"
              onClick={onReset}
              disabled={spentPoints === 0}
              className="d3-bevel-slot min-h-[38px] sm:min-h-0 inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 text-xs font-semibold text-[#E8D6B9] transition-colors hover:border-[#E5B869] disabled:opacity-40 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#F5C16C]" />
              <span className="hidden sm:inline">Reset Points</span>
              <span className="sm:hidden">Reset</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Skill Tree"
              className="flex h-10 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-[3px] text-[#B8A68E] transition-colors hover:bg-[#241A15] hover:text-[#FFF3DB]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Branch Switcher Tab Bar (Ferocity | Cataclysm | Bastion) */}
        <div className="grid grid-cols-3 border-b border-[#9A7544]/30 bg-[#0E0A08] md:hidden">
          {SKILL_BRANCHES.map((branch) => {
            const active = mobileBranch === branch.id;
            const branchPts = SKILL_TREE_CATALOG.filter(
              (n) => n.branch === branch.id,
            ).reduce((acc, n) => acc + (skillRanks[n.id] ?? 0), 0);
            return (
              <button
                key={branch.id}
                type="button"
                onClick={() => {
                  setMobileBranch(branch.id);
                  const firstInBranch = SKILL_TREE_CATALOG.find(
                    (n) => n.branch === branch.id,
                  );
                  if (firstInBranch) setSelectedId(firstInBranch.id);
                }}
                className={`min-h-[44px] flex items-center justify-center gap-1.5 border-b-2 px-2 py-2 text-xs font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[#E5B869] bg-[#1B1410] text-[#FDE68A]'
                    : 'border-transparent text-[#A8967E]'
                }`}
              >
                {getBranchIcon(branch.id)}
                <span>{branch.name}</span>
                {branchPts > 0 && (
                  <span className="font-mono text-[10px] text-[#F5C16C]">
                    ({branchPts})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 3-Column Mastery Tree Grid (Unified Obsidian Slate with Hairline Brass Dividers) */}
        <div className="d3-scroll flex-1 overflow-y-auto px-3.5 py-3 sm:px-6 sm:py-4">
          <div className="grid grid-cols-1 md:grid-cols-3 md:divide-x md:divide-[#9A7544]/25">
            {SKILL_BRANCHES.map((branch, colIdx) => {
              const nodes = SKILL_TREE_CATALOG.filter(
                (n) => n.branch === branch.id,
              ).sort((a, b) => a.tier - b.tier);
              const branchPoints = nodes.reduce(
                (acc, n) => acc + (skillRanks[n.id] ?? 0),
                0,
              );

              return (
                <div
                  key={branch.id}
                  className={`${
                    mobileBranch === branch.id ? 'flex' : 'hidden md:flex'
                  } flex-col py-1 md:py-0 ${
                    colIdx === 0
                      ? 'md:pr-5'
                      : colIdx === 1
                        ? 'md:px-5'
                        : 'md:pl-5'
                  }`}
                >
                  {/* Branch Crest Header */}
                  <div className="mb-3 flex items-center justify-between border-b border-[#8E6D43]/25 pb-2.5">
                    <div className="flex items-center gap-2">
                      {getBranchIcon(branch.id)}
                      <div>
                        <div className="font-display text-sm font-bold tracking-wide text-[#F5E6CC]">
                          {branch.name}
                        </div>
                        <div className="text-[11px] text-[#A8967E]">
                          {branch.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#D9C4A3]">
                      {branchPoints} pts
                    </span>
                  </div>

                  {/* Vertical Tier 1 -> 4 Chain with Connector Lines */}
                  <div className="flex flex-col">
                    {nodes.map((node, idx) => {
                      const rank = skillRanks[node.id] ?? 0;
                      const unlocked = isPrereqMet(node);
                      const maxed = rank >= node.maxRank;
                      const upgradeable = canUpgrade(node);
                      const isSelected = selectedId === node.id;

                      const accentBorder =
                        rank > 0
                          ? branch.id === 'ferocity'
                            ? 'border-[#DC2626]/85 bg-[#241110]'
                            : branch.id === 'cataclysm'
                              ? 'border-[#F59E0B]/85 bg-[#24190E]'
                              : 'border-[#10B981]/85 bg-[#102119]'
                          : upgradeable
                            ? 'border-[#C89B54]/70 bg-[#1B1410] hover:border-[#F5C16C]'
                            : 'border-[#574534]/40 bg-[#140F0D] opacity-65';

                      const iconColor =
                        rank > 0
                          ? branch.id === 'ferocity'
                            ? 'text-[#F87171]'
                            : branch.id === 'cataclysm'
                              ? 'text-[#FBBF24]'
                              : 'text-[#34D399]'
                          : unlocked
                            ? 'text-[#D8C5A8]'
                            : 'text-[#6D5D4C]';

                      const connectorLit = rank > 0;

                      return (
                        <React.Fragment key={node.id}>
                          {idx > 0 && (
                            <div
                              aria-hidden="true"
                              className="flex justify-center py-0.5"
                            >
                              <div
                                className="h-4 sm:h-5 w-0.5 transition-colors"
                                style={{
                                  backgroundColor: isPrereqMet(node)
                                    ? branch.accentHex
                                    : '#423428',
                                  boxShadow: isPrereqMet(node)
                                    ? `0 0 8px ${branch.glowRgba}`
                                    : 'none',
                                }}
                              />
                            </div>
                          )}

                          <button
                            type="button"
                            onMouseEnter={() => setSelectedId(node.id)}
                            onFocus={() => setSelectedId(node.id)}
                            onClick={() => {
                              setSelectedId(node.id);
                              if (upgradeable) {
                                onUpgrade(node.id);
                              }
                            }}
                            className={`group relative flex items-center gap-3 rounded-[3px] border p-2.5 text-left transition-all ${accentBorder} ${
                              isSelected
                                ? 'ring-1 ring-[#F5C16C]/70'
                                : ''
                            }`}
                          >
                            {/* Node Emblem Slot */}
                            <div
                              className={`d3-bevel-slot relative flex h-11 w-11 shrink-0 items-center justify-center rounded-[3px] border ${
                                rank > 0
                                  ? 'border-[#E5B869]'
                                  : 'border-[#6E563B]/60'
                              } ${iconColor}`}
                              style={
                                connectorLit
                                  ? {
                                      boxShadow: `0 0 12px ${branch.glowRgba}`,
                                    }
                                  : undefined
                              }
                            >
                              {unlocked ? (
                                getSkillNodeIcon(node.id)
                              ) : (
                                <Lock className="h-4 w-4 text-[#786755]" />
                              )}
                              {node.isActiveSkill && (
                                <span
                                  className={`absolute -bottom-1 -right-1 rounded-[2px] border px-1 font-mono text-[8.5px] font-bold leading-tight ${
                                    activeUltimateId === node.id && rank > 0
                                      ? 'border-[#FDE047] bg-[#7C2D12] text-[#FEF08A]'
                                      : 'border-[#9A7544] bg-[#0E0A08] text-[#F5C16C]'
                                  }`}
                                >
                                  {activeUltimateId === node.id && rank > 0
                                    ? ultKeyLabel
                                    : 'ULT'}
                                </span>
                              )}
                            </div>

                            {/* Node Title & Rank Progress */}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span className="truncate font-display text-xs font-bold text-[#F5E6CC]">
                                  {node.name}
                                </span>
                                <span
                                  className={`shrink-0 font-mono text-[11px] font-bold tabular-nums ${
                                    maxed
                                      ? 'text-[#F5C16C]'
                                      : rank > 0
                                        ? 'text-[#F5E6CC]'
                                        : 'text-[#8F7E68]'
                                  }`}
                                >
                                  {rank}/{node.maxRank}
                                </span>
                              </div>
                              <div className="mt-0.5 truncate text-[11px] text-[#C5B39A]">
                                {node.shortTag}
                              </div>
                              {/* Crisp Rank Pips */}
                              <div className="mt-1.5 flex items-center gap-1">
                                {Array.from({ length: node.maxRank }).map(
                                  (_, pipIdx) => (
                                    <span
                                      key={pipIdx}
                                      className="h-1 flex-1 rounded-[1px]"
                                      style={{
                                        backgroundColor:
                                          pipIdx < rank
                                            ? branch.accentHex
                                            : '#2B211A',
                                      }}
                                    />
                                  ),
                                )}
                              </div>
                            </div>
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bottom Gothic Node Inspector & Explicit Upgrade Action */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 border-t border-[#9A7544]/40 bg-[#100B09] px-3.5 py-3 sm:px-5 sm:py-3.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-display text-sm font-bold text-[#F5C16C]">
                {selectedNode.name}
              </span>
              <span className="font-mono text-xs tabular-nums text-[#B8A58C]">
                Tier {selectedNode.tier} · Rank {selectedRank}/
                {selectedNode.maxRank}
              </span>
              {selectedNode.isActiveSkill && (
                <span className="font-mono text-xs font-bold text-[#FB923C]">
                  Ultimate Slot [{ultKeyLabel}]
                </span>
              )}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#D8C8B2]">
              {selectedNode.description}
            </p>
            <div className="mt-1 text-[11px] text-[#B8A58C]">
              {selectedRank > 0 ? (
                <span>
                  Current:{' '}
                  <strong className="text-[#F5E6CC]">
                    {selectedNode.rankSummaries[selectedRank - 1]}
                  </strong>
                </span>
              ) : selectedReqNode && !isPrereqMet(selectedNode) ? (
                <span className="text-[#F87171]">
                  Requires 1 rank in {selectedReqNode.name}
                </span>
              ) : (
                <span>
                  Next Rank:{' '}
                  <strong className="text-[#F5C16C]">
                    {selectedNode.rankSummaries[0]}
                  </strong>
                </span>
              )}
              {selectedRank > 0 && selectedRank < selectedNode.maxRank && (
                <span className="ml-2 text-[#F5C16C]">
                  · Next: {selectedNode.rankSummaries[selectedRank]}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {selectedNode.isActiveSkill &&
              selectedRank > 0 &&
              onSelectUltimate &&
              (selectedNode.id === 'cataclysm_leap' ||
                selectedNode.id === 'ferocity_barrage' ||
                selectedNode.id === 'bastion_aegis') && (
                <button
                  type="button"
                  disabled={activeUltimateId === selectedNode.id}
                  onClick={() =>
                    onSelectUltimate(selectedNode.id as UltimateSkillId)
                  }
                  className={`min-h-[44px] sm:min-h-0 rounded-[3px] border px-3.5 py-2.5 sm:py-2 font-display text-xs font-bold tracking-wide transition-all whitespace-nowrap ${
                    activeUltimateId === selectedNode.id
                      ? 'border-[#E5B869]/70 bg-[#261A10] text-[#FDE68A]'
                      : 'border-[#E5B869] bg-[#362211] text-[#FFF3DB] hover:brightness-115 active:scale-[0.98]'
                  }`}
                >
                  {activeUltimateId === selectedNode.id
                    ? `Equipped [${ultKeyLabel}]`
                    : `Equip [${ultKeyLabel}]`}
                </button>
              )}

            <button
              type="button"
              disabled={!selectedCanUpgrade}
              onClick={() => onUpgrade(selectedNode.id)}
              className="min-h-[44px] sm:min-h-0 flex-1 sm:flex-none shrink-0 rounded-[3px] border border-[#E5B869] bg-gradient-to-b from-[#A81C1C] via-[#861313] to-[#5C0A0A] px-4 py-2.5 sm:py-2 font-display text-xs font-bold tracking-wider text-[#FFF3DB] transition-all hover:brightness-115 active:scale-[0.98] disabled:border-[#5D4B38] disabled:from-[#261E19] disabled:via-[#1C1511] disabled:to-[#15100D] disabled:text-[#8E7D68] whitespace-nowrap"
            >
              {selectedRank >= selectedNode.maxRank
                ? 'Mastered'
                : selectedCanUpgrade
                  ? `Invest Point (${selectedRank + 1}/${selectedNode.maxRank})`
                  : !isPrereqMet(selectedNode)
                    ? 'Locked'
                    : 'No Points'}
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
