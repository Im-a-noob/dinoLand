import { SavedProgress, SKIN_CATALOG } from './types';

const STORAGE_KEY = 'dino_sim_prehistoric_save_v1';

const DEFAULT_UNLOCKED = SKIN_CATALOG.filter((s) => s.costDna === 0).map(
  (s) => s.id,
);

export function getDefaultProgress(): SavedProgress {
  return {
    dna: 60,
    unlockedSkins: [...DEFAULT_UNLOCKED],
    selectedSpecies: 'trex',
    selectedSkin: 'mossback',
    qualityTier: 'balanced',
    muted: false,
    peacefulMode: true,
    completedQuests: [],
    bestGrowthBySpecies: {
      trex: 0,
      raptor: 0,
      triceratops: 0,
      spinosaurus: 0,
      pteranodon: 0,
      quetzalcoatlus: 0,
      mosasaurus: 0,
      plesiosaurus: 0,
      titanosaurus: 0,
      stegosaurus: 0,
      ankylosaurus: 0,
      parasaurolophus: 0,
    },
    skillPointsEarned: 3, // Start with 3 skill points so players can immediately customize a build & unlock an active skill!
    skillRanks: {},
    desktopControlScheme: 'moba_qwer',
    activeUltimateId: 'cataclysm_leap',
  };
}

export function loadProgress(): SavedProgress {
  if (typeof window === 'undefined') return getDefaultProgress();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultProgress();
    const parsed = JSON.parse(raw) as Partial<SavedProgress>;
    const defaults = getDefaultProgress();
    const unlocked = Array.from(
      new Set([...DEFAULT_UNLOCKED, ...(parsed.unlockedSkins ?? [])]),
    );
    return {
      dna: typeof parsed.dna === 'number' ? Math.max(0, parsed.dna) : defaults.dna,
      unlockedSkins: unlocked,
      selectedSpecies: parsed.selectedSpecies ?? defaults.selectedSpecies,
      selectedSkin: parsed.selectedSkin ?? defaults.selectedSkin,
      qualityTier: parsed.qualityTier ?? defaults.qualityTier,
      muted: Boolean(parsed.muted),
      peacefulMode:
        typeof parsed.peacefulMode === 'boolean'
          ? parsed.peacefulMode
          : defaults.peacefulMode,
      completedQuests: Array.isArray(parsed.completedQuests)
        ? parsed.completedQuests
        : [],
      bestGrowthBySpecies: {
        ...defaults.bestGrowthBySpecies,
        ...(parsed.bestGrowthBySpecies ?? {}),
      },
      skillPointsEarned:
        typeof parsed.skillPointsEarned === 'number'
          ? Math.max(3, parsed.skillPointsEarned)
          : defaults.skillPointsEarned,
      skillRanks:
        parsed.skillRanks && typeof parsed.skillRanks === 'object'
          ? parsed.skillRanks
          : {},
      desktopControlScheme:
        parsed.desktopControlScheme === 'wasd_1234' ||
        parsed.desktopControlScheme === 'moba_qwer'
          ? parsed.desktopControlScheme
          : defaults.desktopControlScheme,
      activeUltimateId:
        parsed.activeUltimateId === 'cataclysm_leap' ||
        parsed.activeUltimateId === 'ferocity_barrage' ||
        parsed.activeUltimateId === 'bastion_aegis'
          ? parsed.activeUltimateId
          : defaults.activeUltimateId,
      smartMaterial:
        parsed.smartMaterial && typeof parsed.smartMaterial === 'object'
          ? parsed.smartMaterial
          : undefined,
      physicsIk:
        parsed.physicsIk && typeof parsed.physicsIk === 'object'
          ? parsed.physicsIk
          : undefined,
      dof:
        parsed.dof && typeof parsed.dof === 'object'
          ? parsed.dof
          : undefined,
    };
  } catch {
    return getDefaultProgress();
  }
}

export function saveProgress(progress: SavedProgress): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota errors in restricted frames
  }
}
