import type {
  QuestDefinition,
  SkillBranchMeta,
  SkillNodeDefinition,
  SkillNodeId,
} from './contracts';

export const QUEST_CATALOG: QuestDefinition[] = [
  {
    id: 'first_drink',
    title: 'Quench at the Basin',
    description: 'Walk to the central lagoon or river and drink water [E].',
    target: 1,
    rewardDna: 45,
    type: 'drink',
  },
  {
    id: 'first_meal',
    title: 'Blood & Sustenance',
    description: 'Hunt prey for meat or forage berry bushes [LMB / E] twice.',
    target: 2,
    rewardDna: 65,
    type: 'eat',
  },
  {
    id: 'hunt_rival_quest',
    title: 'Cull the Wilds',
    description: 'Slay 2 rival dinosaurs using combos & Fury finishers.',
    target: 2,
    rewardDna: 90,
    type: 'hunt_rival',
  },
  {
    id: 'reach_juvenile',
    title: 'Outgrow the Nest',
    description: 'Reach 25% growth to ascend to a Juvenile hunter.',
    target: 25,
    rewardDna: 80,
    type: 'stage_juvenile',
  },
  {
    id: 'build_nest_quest',
    title: 'Claim Sanctuary',
    description: 'Build your own nest on dry ground [N] (requires Juvenile).',
    target: 1,
    rewardDna: 70,
    type: 'build_nest',
  },
  {
    id: 'hatch_clan',
    title: 'Raise a War Pack',
    description: 'Lay an egg at your nest [N] and hatch a loyal pack mate.',
    target: 1,
    rewardDna: 95,
    type: 'hatch_pack',
  },
  {
    id: 'roar_ridge_quest',
    title: 'Voice of the Ridge',
    description: 'Climb the volcanic Basalt Ridge (northeast) and War Cry [R].',
    target: 1,
    rewardDna: 110,
    type: 'roar_ridge',
  },
  {
    id: 'reach_adult',
    title: 'Apex Ascension',
    description: 'Grow to 85% to become an Alpha Adult of the island.',
    target: 85,
    rewardDna: 160,
    type: 'stage_adult',
  },
];

export const SKILL_BRANCHES: SkillBranchMeta[] = [
  {
    id: 'ferocity',
    name: 'Ferocity',
    subtitle: 'Crimson Crit & Execution',
    accentHex: '#DC2626',
    glowRgba: 'rgba(220, 38, 38, 0.35)',
  },
  {
    id: 'cataclysm',
    name: 'Cataclysm',
    subtitle: 'Molten Fury & Seismic AoE',
    accentHex: '#F59E0B',
    glowRgba: 'rgba(245, 158, 11, 0.35)',
  },
  {
    id: 'bastion',
    name: 'Bastion',
    subtitle: 'Ironhide Guard & War Pack',
    accentHex: '#10B981',
    glowRgba: 'rgba(16, 185, 129, 0.32)',
  },
];

export const SKILL_TREE_CATALOG: SkillNodeDefinition[] = [
  // FEROCITY BRANCH
  {
    id: 'ferocity_fangs',
    branch: 'ferocity',
    tier: 1,
    name: 'Razor Fangs',
    shortTag: '+12% Melee Damage / Rank',
    maxRank: 3,
    description:
      'Hones fangs and talons to shred armor, amplifying all melee combos and active combat skills.',
    rankSummaries: [
      '+12% all melee & skill damage',
      '+24% all melee & skill damage',
      '+36% all melee & skill damage',
    ],
  },
  {
    id: 'ferocity_precision',
    branch: 'ferocity',
    tier: 2,
    name: 'Apex Precision',
    shortTag: '+8% Crit & +20% Crit Dmg / Rank',
    maxRank: 3,
    requires: 'ferocity_fangs',
    description:
      'Targets vital arteries for devastating critical strikes and heightened critical multipliers.',
    rankSummaries: [
      '+8% Crit Chance · +20% Crit Damage',
      '+16% Crit Chance · +40% Crit Damage',
      '+24% Crit Chance · +60% Crit Damage',
    ],
  },
  {
    id: 'ferocity_barrage',
    branch: 'ferocity',
    tier: 3,
    name: 'Frenzy Barrage',
    shortTag: 'Active Skill [V] · 4-Hit Flurry',
    isActiveSkill: true,
    keybind: 'V',
    maxRank: 3,
    requires: 'ferocity_precision',
    description:
      'Unleashes a rapid 4-strike alternating jaw and claw flurry with twin cross-slashes and deep bleed wounds. Costs 22 Fury (6.5s CD).',
    rankSummaries: [
      'Unlock [V]: 4 rapid strikes (68% dmg each) + Bleed',
      'Rank 2: 86% dmg per strike · +10% Crit on Barrage',
      'Rank 3: 105% dmg per strike · Final hit guarantees Crit',
    ],
  },
  {
    id: 'ferocity_executioner',
    branch: 'ferocity',
    tier: 4,
    name: 'Execution Thrash',
    shortTag: 'Capstone · Execute <35% HP',
    maxRank: 1,
    requires: 'ferocity_barrage',
    description:
      'Strikes against enemies below 35% Health deal +60% bonus damage and trigger a violent jaw-rip Execution animation. Slaying any foe restores 12% Max Health.',
    rankSummaries: [
      '+60% execute damage (<35% HP) · Jaw-Rip Thrash · 12% Heal on Kill',
    ],
  },

  // CATACLYSM BRANCH
  {
    id: 'cataclysm_fury',
    branch: 'cataclysm',
    tier: 1,
    name: 'Seismic Fury',
    shortTag: '+25% Fury Generation / Rank',
    maxRank: 3,
    description:
      'Every primary strike, roar, and takedown surges with primal wrath, filling your Fury orb rapidly.',
    rankSummaries: [
      '+25% Fury generated from all sources',
      '+50% Fury generated from all sources',
      '+75% Fury generated from all sources',
    ],
  },
  {
    id: 'cataclysm_aftershock',
    branch: 'cataclysm',
    tier: 2,
    name: 'Tectonic Aftershock',
    shortTag: '+20% AoE & +0.5s Stun / Rank',
    maxRank: 3,
    requires: 'cataclysm_fury',
    description:
      'Expands the shockwave radius of Heavy Finishers, Tail Shatter, and Cataclysm Leap while extending stun duration.',
    rankSummaries: [
      '+20% AoE radius · +0.5s Stun duration',
      '+40% AoE radius · +1.0s Stun duration',
      '+60% AoE radius · +1.5s Stun duration',
    ],
  },
  {
    id: 'cataclysm_leap',
    branch: 'cataclysm',
    tier: 3,
    name: 'Cataclysm Leap',
    shortTag: 'Active Skill [T] · Meteor Slam',
    isActiveSkill: true,
    keybind: 'T',
    maxRank: 3,
    requires: 'cataclysm_aftershock',
    description:
      'Vault high into the prehistoric sky and crash down in a molten meteor pillar, obliterating and stunning all foes in a massive crater. Costs 35 Fury (10s CD).',
    rankSummaries: [
      'Unlock [T]: Airborne Meteor Slam (290% dmg) + 2.2s Stun',
      'Rank 2: 350% dmg · Wider molten crater & knockback',
      'Rank 3: 420% dmg · Double shockwave + 3.0s Stun',
    ],
  },
  {
    id: 'cataclysm_wrath',
    branch: 'cataclysm',
    tier: 4,
    name: 'Wrath of the Primal',
    shortTag: 'Capstone · Blazing War Cry Aura',
    maxRank: 1,
    requires: 'cataclysm_leap',
    description:
      'War Cry Frenzy lasts 9 seconds, reduces all Fury skill costs by 25%, and unleashes a fiery shockwave pulse around you every 1.5 seconds.',
    rankSummaries: [
      '9s Frenzy · -25% Fury Costs · Periodic Blazing AoE Pulse',
    ],
  },

  // BASTION BRANCH
  {
    id: 'bastion_scales',
    branch: 'bastion',
    tier: 1,
    name: 'Obsidian Scales',
    shortTag: '+15% Max HP & +10% Armor / Rank',
    maxRank: 3,
    description:
      'Hardens dorsal plates into volcanic armor, expanding maximum vitality and mitigating incoming strikes.',
    rankSummaries: [
      '+15% Max Health · 10% Damage Reduction',
      '+30% Max Health · 20% Damage Reduction',
      '+45% Max Health · 30% Damage Reduction',
    ],
  },
  {
    id: 'bastion_reflexes',
    branch: 'bastion',
    tier: 2,
    name: 'Stalker Reflexes',
    shortTag: '-0.3s Dash CD & Heal on Dodge',
    maxRank: 3,
    requires: 'bastion_scales',
    description:
      'Sharpens evasive instincts, reducing Dash cooldown and rewarding Perfect Dodges with Vitality and extra Fury.',
    rankSummaries: [
      '-0.3s Dash CD · Perfect Dodge heals +12 HP & +10 Fury',
      '-0.6s Dash CD · Perfect Dodge heals +24 HP & +18 Fury',
      '-0.9s Dash CD · Perfect Dodge heals +36 HP & +26 Fury',
    ],
  },
  {
    id: 'bastion_aegis',
    branch: 'bastion',
    tier: 3,
    name: 'Ironhide Aegis',
    shortTag: 'Active Skill [G] · Guard & Counter',
    isActiveSkill: true,
    keybind: 'G',
    maxRank: 3,
    requires: 'bastion_reflexes',
    description:
      'Brace in a fortified runic shield halo for 3.2s, reducing damage taken by 65%. Absorbing a hit triggers a Thorns Counter Shockwave that stuns and damages attackers (9s CD).',
    rankSummaries: [
      'Unlock [G]: 65% Dmg Reduction · Counter Shockwave (140% dmg)',
      'Rank 2: 72% Dmg Reduction · Counter deals 195% dmg + 1.8s Stun',
      'Rank 3: 80% Dmg Reduction · Counter deals 255% dmg & heals 10% HP',
    ],
  },
  {
    id: 'bastion_sovereign',
    branch: 'bastion',
    tier: 4,
    name: 'Alpha Sovereign',
    shortTag: 'Capstone · 4-Pack & Sovereign Heal',
    maxRank: 1,
    requires: 'bastion_aegis',
    description:
      'Increases maximum War Pack size to 4, boosts Pack Warrior attack damage by +75%, and Primal Surge Potion also heals your pack and grants 3s of Vigor.',
    rankSummaries: [
      'Max Pack 4 · +75% Pack Damage · Potion Heals Pack + 3s Vigor',
    ],
  },
];

export function createEmptySkillRanks(): Record<SkillNodeId, number> {
  return {
    ferocity_fangs: 0,
    ferocity_precision: 0,
    ferocity_barrage: 0,
    ferocity_executioner: 0,
    cataclysm_fury: 0,
    cataclysm_aftershock: 0,
    cataclysm_leap: 0,
    cataclysm_wrath: 0,
    bastion_scales: 0,
    bastion_reflexes: 0,
    bastion_aegis: 0,
    bastion_sovereign: 0,
  };
}
