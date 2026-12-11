import type { SpeciesId } from '../types';

/**
 * Live parametric anatomy tuning sliders shared between the dedicated
 * /design 3D Mesh Studio and the main prehistoric island game.
 *
 * All ratios default to 1.0 (canonical museum-grade proportions) so every
 * species renders cleanly out of the box and updates in real time when tuned.
 */
export interface AnatomyTuningParams {
  /** Overall cranium & neck transition mass (0.75..1.35) */
  headScale: number;
  /** Rostrum / snout / beak forward extension (0.75..1.35) */
  snoutLength: number;
  /** Mandible & cheek muscular depth (0.75..1.35) */
  jawDepth: number;
  /** Torso ribcage, shoulder & pelvic muscle volume (0.75..1.35) */
  muscleBulk: number;
  /** Thigh, calf, arm & flipper thickness/reach emphasis (0.80..1.25) */
  limbBulk: number;
  /** Tail extension & taper fullness (0.75..1.35) */
  tailLength: number;
  /** Species signature feature scale: sail, frill, wings, crest, or flukes (0.65..1.45) */
  featureScale: number;
  /** Dorsal spine ridge & osteoderm prominence (0.0..1.6) */
  dorsalRidge: number;
  /** Teeth, fangs, claws, talons & horn prominence (0.70..1.50) */
  clawToothScale: number;
  /** Spline mesh subdivision smoothness tier: 1 (fast), 2 (balanced), 3 (sculpt) */
  subdivisionDetail: 1 | 2 | 3;
}

export const DEFAULT_ANATOMY_TUNING: AnatomyTuningParams = {
  headScale: 1.0,
  snoutLength: 1.0,
  jawDepth: 1.0,
  muscleBulk: 1.0,
  limbBulk: 1.0,
  tailLength: 1.0,
  featureScale: 1.0,
  dorsalRidge: 1.0,
  clawToothScale: 1.0,
  subdivisionDetail: 2,
};

/**
 * Species-specific canonical spline & anatomy profiles calibrated via the
 * Universal 3D Mesh Inspector Reference Bridge & 7 Universal Laws.
 */
export const SPECIES_CANONICAL_ANATOMY_TUNING: Record<
  SpeciesId,
  AnatomyTuningParams
> = {
  trex: {
    headScale: 1.08,
    snoutLength: 1.04,
    jawDepth: 1.14,
    muscleBulk: 1.08,
    limbBulk: 1.06,
    tailLength: 1.06,
    featureScale: 1.08,
    dorsalRidge: 1.12,
    clawToothScale: 1.14,
    subdivisionDetail: 2,
  },
  raptor: {
    headScale: 1.02,
    snoutLength: 1.12,
    jawDepth: 0.96,
    muscleBulk: 0.96,
    limbBulk: 1.04,
    tailLength: 1.14,
    featureScale: 1.18,
    dorsalRidge: 1.05,
    clawToothScale: 1.24,
    subdivisionDetail: 2,
  },
  triceratops: {
    headScale: 1.1,
    snoutLength: 1.06,
    jawDepth: 1.08,
    muscleBulk: 1.12,
    limbBulk: 1.1,
    tailLength: 0.98,
    featureScale: 1.2,
    dorsalRidge: 1.16,
    clawToothScale: 1.22,
    subdivisionDetail: 2,
  },
  spinosaurus: {
    headScale: 1.04,
    snoutLength: 1.22,
    jawDepth: 0.98,
    muscleBulk: 1.06,
    limbBulk: 1.04,
    tailLength: 1.16,
    featureScale: 1.24,
    dorsalRidge: 1.22,
    clawToothScale: 1.16,
    subdivisionDetail: 2,
  },
  pteranodon: {
    headScale: 1.06,
    snoutLength: 1.18,
    jawDepth: 0.92,
    muscleBulk: 0.96,
    limbBulk: 0.96,
    tailLength: 0.96,
    featureScale: 1.18,
    dorsalRidge: 0.95,
    clawToothScale: 1.05,
    subdivisionDetail: 2,
  },
  quetzalcoatlus: {
    headScale: 1.12,
    snoutLength: 1.24,
    jawDepth: 0.96,
    muscleBulk: 1.04,
    limbBulk: 1.08,
    tailLength: 0.96,
    featureScale: 1.22,
    dorsalRidge: 1.04,
    clawToothScale: 1.1,
    subdivisionDetail: 2,
  },
  mosasaurus: {
    headScale: 1.08,
    snoutLength: 1.12,
    jawDepth: 1.12,
    muscleBulk: 1.12,
    limbBulk: 1.1,
    tailLength: 1.16,
    featureScale: 1.18,
    dorsalRidge: 1.14,
    clawToothScale: 1.16,
    subdivisionDetail: 2,
  },
  plesiosaurus: {
    headScale: 1.04,
    snoutLength: 1.14,
    jawDepth: 0.96,
    muscleBulk: 1.06,
    limbBulk: 1.14,
    tailLength: 1.06,
    featureScale: 1.16,
    dorsalRidge: 1.02,
    clawToothScale: 1.18,
    subdivisionDetail: 2,
  },
  titanosaurus: {
    headScale: 0.95,
    snoutLength: 1.02,
    jawDepth: 0.98,
    muscleBulk: 1.14,
    limbBulk: 1.18,
    tailLength: 1.18,
    featureScale: 1.12,
    dorsalRidge: 1.0,
    clawToothScale: 1.0,
    subdivisionDetail: 2,
  },
  stegosaurus: {
    headScale: 0.9,
    snoutLength: 1.04,
    jawDepth: 0.95,
    muscleBulk: 1.08,
    limbBulk: 1.06,
    tailLength: 1.06,
    featureScale: 1.24,
    dorsalRidge: 1.28,
    clawToothScale: 1.2,
    subdivisionDetail: 2,
  },
  ankylosaurus: {
    headScale: 1.06,
    snoutLength: 0.92,
    jawDepth: 1.04,
    muscleBulk: 1.18,
    limbBulk: 1.1,
    tailLength: 1.08,
    featureScale: 1.22,
    dorsalRidge: 1.18,
    clawToothScale: 1.18,
    subdivisionDetail: 2,
  },
  parasaurolophus: {
    headScale: 1.02,
    snoutLength: 1.06,
    jawDepth: 0.98,
    muscleBulk: 1.02,
    limbBulk: 1.02,
    tailLength: 1.06,
    featureScale: 1.16,
    dorsalRidge: 1.04,
    clawToothScale: 1.0,
    subdivisionDetail: 2,
  },
};

export function getSpeciesDefaultAnatomyTuning(
  species?: SpeciesId,
): AnatomyTuningParams {
  if (species && SPECIES_CANONICAL_ANATOMY_TUNING[species]) {
    return { ...SPECIES_CANONICAL_ANATOMY_TUNING[species] };
  }
  return { ...DEFAULT_ANATOMY_TUNING };
}

export interface AnatomySliderMeta {
  key: Exclude<keyof AnatomyTuningParams, 'subdivisionDetail'>;
  label: string;
  group: 'Head & Jaws' | 'Body & Limbs' | 'Signature Detail';
  min: number;
  max: number;
  step: number;
}

export const ANATOMY_SLIDER_SPECS: AnatomySliderMeta[] = [
  { key: 'headScale', label: 'Head & Cranium', group: 'Head & Jaws', min: 0.75, max: 1.35, step: 0.02 },
  { key: 'snoutLength', label: 'Snout / Beak Length', group: 'Head & Jaws', min: 0.75, max: 1.35, step: 0.02 },
  { key: 'jawDepth', label: 'Jaw & Cheek Depth', group: 'Head & Jaws', min: 0.75, max: 1.35, step: 0.02 },
  { key: 'muscleBulk', label: 'Torso Muscle Bulk', group: 'Body & Limbs', min: 0.75, max: 1.35, step: 0.02 },
  { key: 'limbBulk', label: 'Limb & Thigh Mass', group: 'Body & Limbs', min: 0.8, max: 1.25, step: 0.02 },
  { key: 'tailLength', label: 'Tail Extension', group: 'Body & Limbs', min: 0.75, max: 1.35, step: 0.02 },
  { key: 'featureScale', label: 'Sail / Frill / Wing', group: 'Signature Detail', min: 0.65, max: 1.45, step: 0.02 },
  { key: 'dorsalRidge', label: 'Dorsal Spine Ridge', group: 'Signature Detail', min: 0.0, max: 1.6, step: 0.05 },
  { key: 'clawToothScale', label: 'Fangs, Horns & Claws', group: 'Signature Detail', min: 0.7, max: 1.5, step: 0.02 },
];

const STORAGE_KEY = 'dino_sim_anatomy_tuning_v2';

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < min ? min : v > max ? max : v;
}

export function normalizeAnatomyTuning(
  raw?: Partial<AnatomyTuningParams> | null,
  species?: SpeciesId,
): AnatomyTuningParams {
  const base = getSpeciesDefaultAnatomyTuning(species);
  if (!raw) return base;
  const rawSub = raw.subdivisionDetail;
  const subdivisionDetail: 1 | 2 | 3 =
    rawSub === 1 || rawSub === 2 || rawSub === 3 ? rawSub : base.subdivisionDetail;
  return {
    headScale: clampNum(raw.headScale, 0.75, 1.35, base.headScale),
    snoutLength: clampNum(raw.snoutLength, 0.75, 1.35, base.snoutLength),
    jawDepth: clampNum(raw.jawDepth, 0.75, 1.35, base.jawDepth),
    muscleBulk: clampNum(raw.muscleBulk, 0.75, 1.35, base.muscleBulk),
    limbBulk: clampNum(raw.limbBulk, 0.8, 1.25, base.limbBulk),
    tailLength: clampNum(raw.tailLength, 0.75, 1.35, base.tailLength),
    featureScale: clampNum(raw.featureScale, 0.65, 1.45, base.featureScale),
    dorsalRidge: clampNum(raw.dorsalRidge, 0.0, 1.6, base.dorsalRidge),
    clawToothScale: clampNum(raw.clawToothScale, 0.7, 1.5, base.clawToothScale),
    subdivisionDetail,
  };
}

export function isDefaultAnatomyTuning(
  t: AnatomyTuningParams,
  species?: SpeciesId,
): boolean {
  const def = getSpeciesDefaultAnatomyTuning(species);
  return (
    Math.abs(t.headScale - def.headScale) < 0.005 &&
    Math.abs(t.snoutLength - def.snoutLength) < 0.005 &&
    Math.abs(t.jawDepth - def.jawDepth) < 0.005 &&
    Math.abs(t.muscleBulk - def.muscleBulk) < 0.005 &&
    Math.abs(t.limbBulk - def.limbBulk) < 0.005 &&
    Math.abs(t.tailLength - def.tailLength) < 0.005 &&
    Math.abs(t.featureScale - def.featureScale) < 0.005 &&
    Math.abs(t.dorsalRidge - def.dorsalRidge) < 0.005 &&
    Math.abs(t.clawToothScale - def.clawToothScale) < 0.005 &&
    t.subdivisionDetail === def.subdivisionDetail
  );
}

export function getAnatomyTuningHash(t?: AnatomyTuningParams): string {
  if (!t) return 'canon';
  const q = (n: number) => Math.round(n * 50);
  return `h${q(t.headScale)}_s${q(t.snoutLength)}_j${q(t.jawDepth)}_m${q(t.muscleBulk)}_l${q(t.limbBulk)}_t${q(t.tailLength)}_f${q(t.featureScale)}_r${q(t.dorsalRidge)}_c${q(t.clawToothScale)}_d${t.subdivisionDetail}`;
}

export function loadAllAnatomyTuning(): Partial<
  Record<SpeciesId, AnatomyTuningParams>
> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<AnatomyTuningParams>>;
    const out: Partial<Record<SpeciesId, AnatomyTuningParams>> = {};
    for (const key of Object.keys(parsed)) {
      const sp = key as SpeciesId;
      out[sp] = normalizeAnatomyTuning(parsed[key], sp);
    }
    return out;
  } catch {
    return {};
  }
}

export function loadSpeciesAnatomyTuning(species: SpeciesId): AnatomyTuningParams {
  const all = loadAllAnatomyTuning();
  return all[species]
    ? normalizeAnatomyTuning(all[species], species)
    : getSpeciesDefaultAnatomyTuning(species);
}

export function saveSpeciesAnatomyTuning(
  species: SpeciesId,
  params: AnatomyTuningParams,
): void {
  if (typeof window === 'undefined') return;
  try {
    const all = loadAllAnatomyTuning();
    const norm = normalizeAnatomyTuning(params, species);
    if (isDefaultAnatomyTuning(norm, species)) {
      delete all[species];
    } else {
      all[species] = norm;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage errors in sandboxed iframes
  }
}

export function resetSpeciesAnatomyTuning(species: SpeciesId): AnatomyTuningParams {
  const def = getSpeciesDefaultAnatomyTuning(species);
  saveSpeciesAnatomyTuning(species, def);
  return def;
}
