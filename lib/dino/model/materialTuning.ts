import type { SpeciesId } from '../types';

/**
 * Live Cinematic PBR Material Tuning Parameters shared between the
 * /design 3D Material Studio and the playable prehistoric island (/).
 *
 * All values update Three.js MeshPhysicalMaterial properties and custom
 * onBeforeCompile shader uniforms in real time with zero geometry rebuilds.
 */
export interface MaterialTuningParams {
  /** Scale & osteoderm tangent-space normal relief multiplier (0.2..2.0) */
  normalDepth: number;
  /** Roughness offset applied over procedural roughness map (-0.35..0.35) */
  roughnessBias: number;
  /** Dynamic wet / glossy clearcoat layer strength (0.0..1.0) */
  wetClearcoat: number;
  /** Organic velvet grazing sheen for dusty scales & plumage (0.0..1.0) */
  sheenStrength: number;
  /** Pearlescent reptile / aquatic scale iridescence intensity (0.0..1.0) */
  iridescence: number;
  /** Warm wrap subsurface scattering (SSS) strength on skin (0.0..1.5) */
  subsurfaceStrength: number;
  /** Directional backlit translucency through sails, wings & fins (0.0..1.6) */
  membraneTranslucency: number;
  /** View-dependent silhouette rim backlight strength (0.0..1.5) */
  rimIntensity: number;
  /** Corneal eye & wet mouth specular polish multiplier (0.4..1.4) */
  eyeGloss: number;
}

export const DEFAULT_MATERIAL_TUNING: MaterialTuningParams = {
  normalDepth: 0.42,
  roughnessBias: 0.0,
  wetClearcoat: 0.24,
  sheenStrength: 0.44,
  iridescence: 0.16,
  subsurfaceStrength: 0.78,
  membraneTranslucency: 0.92,
  rimIntensity: 0.74,
  eyeGloss: 1.0,
};

/**
 * Species-calibrated physical defaults so aquatic predators shimmer with wet
 * pearlescence, pterosaurs have luminous sunlit wing membranes, and feathered
 * raptors carry rich organic velvet sheen right out of the box.
 */
const SPECIES_MATERIAL_DEFAULTS: Record<SpeciesId, Partial<MaterialTuningParams>> = {
  trex: {
    normalDepth: 0.46,
    roughnessBias: 0.0,
    wetClearcoat: 0.22,
    sheenStrength: 0.42,
    iridescence: 0.14,
    subsurfaceStrength: 0.76,
    membraneTranslucency: 0.78,
    rimIntensity: 0.76,
  },
  raptor: {
    normalDepth: 0.38,
    roughnessBias: -0.02,
    wetClearcoat: 0.22,
    sheenStrength: 0.56,
    iridescence: 0.28,
    subsurfaceStrength: 0.82,
    membraneTranslucency: 0.9,
    rimIntensity: 0.78,
  },
  triceratops: {
    normalDepth: 0.48,
    roughnessBias: 0.03,
    wetClearcoat: 0.2,
    sheenStrength: 0.44,
    iridescence: 0.12,
    subsurfaceStrength: 0.72,
    membraneTranslucency: 0.82,
    rimIntensity: 0.72,
  },
  spinosaurus: {
    normalDepth: 0.44,
    roughnessBias: -0.06,
    wetClearcoat: 0.48,
    sheenStrength: 0.38,
    iridescence: 0.32,
    subsurfaceStrength: 0.84,
    membraneTranslucency: 1.15,
    rimIntensity: 0.78,
  },
  pteranodon: {
    normalDepth: 0.36,
    roughnessBias: -0.02,
    wetClearcoat: 0.22,
    sheenStrength: 0.48,
    iridescence: 0.24,
    subsurfaceStrength: 0.86,
    membraneTranslucency: 1.2,
    rimIntensity: 0.76,
  },
  quetzalcoatlus: {
    normalDepth: 0.38,
    roughnessBias: -0.01,
    wetClearcoat: 0.24,
    sheenStrength: 0.52,
    iridescence: 0.26,
    subsurfaceStrength: 0.88,
    membraneTranslucency: 1.24,
    rimIntensity: 0.8,
  },
  mosasaurus: {
    normalDepth: 0.38,
    roughnessBias: -0.14,
    wetClearcoat: 0.76,
    sheenStrength: 0.38,
    iridescence: 0.48,
    subsurfaceStrength: 0.76,
    membraneTranslucency: 0.98,
    rimIntensity: 0.84,
  },
  plesiosaurus: {
    normalDepth: 0.34,
    roughnessBias: -0.14,
    wetClearcoat: 0.72,
    sheenStrength: 0.38,
    iridescence: 0.44,
    subsurfaceStrength: 0.78,
    membraneTranslucency: 0.96,
    rimIntensity: 0.82,
  },
  titanosaurus: {
    normalDepth: 0.38,
    roughnessBias: 0.02,
    wetClearcoat: 0.14,
    sheenStrength: 0.4,
    iridescence: 0.12,
    subsurfaceStrength: 0.74,
    membraneTranslucency: 0.72,
    rimIntensity: 0.72,
  },
  stegosaurus: {
    normalDepth: 0.44,
    roughnessBias: 0.0,
    wetClearcoat: 0.18,
    sheenStrength: 0.42,
    iridescence: 0.22,
    subsurfaceStrength: 0.78,
    membraneTranslucency: 0.9,
    rimIntensity: 0.74,
  },
  ankylosaurus: {
    normalDepth: 0.52,
    roughnessBias: -0.02,
    wetClearcoat: 0.24,
    sheenStrength: 0.38,
    iridescence: 0.2,
    subsurfaceStrength: 0.72,
    membraneTranslucency: 0.72,
    rimIntensity: 0.76,
  },
  parasaurolophus: {
    normalDepth: 0.38,
    roughnessBias: 0.0,
    wetClearcoat: 0.2,
    sheenStrength: 0.44,
    iridescence: 0.22,
    subsurfaceStrength: 0.8,
    membraneTranslucency: 1.04,
    rimIntensity: 0.76,
  },
};

export function getSpeciesDefaultMaterialTuning(
  species: SpeciesId,
): MaterialTuningParams {
  return {
    ...DEFAULT_MATERIAL_TUNING,
    ...(SPECIES_MATERIAL_DEFAULTS[species] ?? {}),
  };
}

export type MaterialFinishPresetId =
  | 'natural_hide'
  | 'lagoon_wet'
  | 'iridescent_apex'
  | 'volcanic_obsidian'
  | 'sunlit_membrane';

export interface MaterialFinishPreset {
  id: MaterialFinishPresetId;
  label: string;
  swatch: string;
  params: MaterialTuningParams;
}

export const MATERIAL_FINISH_PRESETS: MaterialFinishPreset[] = [
  {
    id: 'natural_hide',
    label: 'Natural Hide',
    swatch: '#7B8A68',
    params: { ...DEFAULT_MATERIAL_TUNING },
  },
  {
    id: 'lagoon_wet',
    label: 'Lagoon Wet',
    swatch: '#2FA4A9',
    params: {
      normalDepth: 1.08,
      roughnessBias: -0.22,
      wetClearcoat: 0.88,
      sheenStrength: 0.2,
      iridescence: 0.44,
      subsurfaceStrength: 0.68,
      membraneTranslucency: 1.05,
      rimIntensity: 0.78,
      eyeGloss: 1.25,
    },
  },
  {
    id: 'iridescent_apex',
    label: 'Iridescent Apex',
    swatch: '#8B5CF6',
    params: {
      normalDepth: 1.26,
      roughnessBias: -0.1,
      wetClearcoat: 0.56,
      sheenStrength: 0.62,
      iridescence: 0.86,
      subsurfaceStrength: 0.72,
      membraneTranslucency: 1.1,
      rimIntensity: 0.88,
      eyeGloss: 1.3,
    },
  },
  {
    id: 'volcanic_obsidian',
    label: 'Volcanic Basalt',
    swatch: '#D97706',
    params: {
      normalDepth: 1.48,
      roughnessBias: 0.1,
      wetClearcoat: 0.36,
      sheenStrength: 0.24,
      iridescence: 0.22,
      subsurfaceStrength: 0.44,
      membraneTranslucency: 0.82,
      rimIntensity: 0.95,
      eyeGloss: 1.35,
    },
  },
  {
    id: 'sunlit_membrane',
    label: 'Sunlit Sail',
    swatch: '#EA580C',
    params: {
      normalDepth: 1.02,
      roughnessBias: -0.04,
      wetClearcoat: 0.32,
      sheenStrength: 0.54,
      iridescence: 0.26,
      subsurfaceStrength: 1.12,
      membraneTranslucency: 1.48,
      rimIntensity: 0.82,
      eyeGloss: 1.1,
    },
  },
];

export interface MaterialSliderMeta {
  key: keyof MaterialTuningParams;
  label: string;
  group: 'Surface & Micro-Relief' | 'Physical Coatings' | 'Scattering & Backlight';
  min: number;
  max: number;
  step: number;
  format: 'percent' | 'signed_percent' | 'multiplier';
}

export const MATERIAL_SLIDER_SPECS: MaterialSliderMeta[] = [
  {
    key: 'normalDepth',
    label: 'Scale Normal Depth',
    group: 'Surface & Micro-Relief',
    min: 0.2,
    max: 2.0,
    step: 0.05,
    format: 'multiplier',
  },
  {
    key: 'roughnessBias',
    label: 'Surface Roughness',
    group: 'Surface & Micro-Relief',
    min: -0.35,
    max: 0.35,
    step: 0.02,
    format: 'signed_percent',
  },
  {
    key: 'wetClearcoat',
    label: 'Wet Clearcoat',
    group: 'Physical Coatings',
    min: 0.0,
    max: 1.0,
    step: 0.02,
    format: 'percent',
  },
  {
    key: 'sheenStrength',
    label: 'Organic Velvet Sheen',
    group: 'Physical Coatings',
    min: 0.0,
    max: 1.0,
    step: 0.02,
    format: 'percent',
  },
  {
    key: 'iridescence',
    label: 'Scale Iridescence',
    group: 'Physical Coatings',
    min: 0.0,
    max: 1.0,
    step: 0.02,
    format: 'percent',
  },
  {
    key: 'eyeGloss',
    label: 'Eye & Mouth Polish',
    group: 'Physical Coatings',
    min: 0.4,
    max: 1.4,
    step: 0.05,
    format: 'multiplier',
  },
  {
    key: 'subsurfaceStrength',
    label: 'Skin Subsurface (SSS)',
    group: 'Scattering & Backlight',
    min: 0.0,
    max: 1.5,
    step: 0.05,
    format: 'percent',
  },
  {
    key: 'membraneTranslucency',
    label: 'Sail & Wing Backlight',
    group: 'Scattering & Backlight',
    min: 0.0,
    max: 1.6,
    step: 0.05,
    format: 'percent',
  },
  {
    key: 'rimIntensity',
    label: 'Silhouette Rim Light',
    group: 'Scattering & Backlight',
    min: 0.0,
    max: 1.5,
    step: 0.05,
    format: 'percent',
  },
];

const STORAGE_KEY = 'dino_sim_material_tuning_v1';

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return v < min ? min : v > max ? max : v;
}

export function normalizeMaterialTuning(
  raw?: Partial<MaterialTuningParams> | null,
  fallback: MaterialTuningParams = DEFAULT_MATERIAL_TUNING,
): MaterialTuningParams {
  if (!raw) return { ...fallback };
  return {
    normalDepth: clampNum(raw.normalDepth, 0.2, 2.0, fallback.normalDepth),
    roughnessBias: clampNum(raw.roughnessBias, -0.35, 0.35, fallback.roughnessBias),
    wetClearcoat: clampNum(raw.wetClearcoat, 0.0, 1.0, fallback.wetClearcoat),
    sheenStrength: clampNum(raw.sheenStrength, 0.0, 1.0, fallback.sheenStrength),
    iridescence: clampNum(raw.iridescence, 0.0, 1.0, fallback.iridescence),
    subsurfaceStrength: clampNum(
      raw.subsurfaceStrength,
      0.0,
      1.5,
      fallback.subsurfaceStrength,
    ),
    membraneTranslucency: clampNum(
      raw.membraneTranslucency,
      0.0,
      1.6,
      fallback.membraneTranslucency,
    ),
    rimIntensity: clampNum(raw.rimIntensity, 0.0, 1.5, fallback.rimIntensity),
    eyeGloss: clampNum(raw.eyeGloss, 0.4, 1.4, fallback.eyeGloss),
  };
}

export function isDefaultSpeciesMaterialTuning(
  species: SpeciesId,
  t: MaterialTuningParams,
): boolean {
  const def = getSpeciesDefaultMaterialTuning(species);
  return (
    Math.abs(t.normalDepth - def.normalDepth) < 0.01 &&
    Math.abs(t.roughnessBias - def.roughnessBias) < 0.01 &&
    Math.abs(t.wetClearcoat - def.wetClearcoat) < 0.01 &&
    Math.abs(t.sheenStrength - def.sheenStrength) < 0.01 &&
    Math.abs(t.iridescence - def.iridescence) < 0.01 &&
    Math.abs(t.subsurfaceStrength - def.subsurfaceStrength) < 0.01 &&
    Math.abs(t.membraneTranslucency - def.membraneTranslucency) < 0.01 &&
    Math.abs(t.rimIntensity - def.rimIntensity) < 0.01 &&
    Math.abs(t.eyeGloss - def.eyeGloss) < 0.01
  );
}

export function loadAllMaterialTuning(): Partial<
  Record<SpeciesId, MaterialTuningParams>
> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Partial<MaterialTuningParams>>;
    const out: Partial<Record<SpeciesId, MaterialTuningParams>> = {};
    for (const key of Object.keys(parsed)) {
      const sp = key as SpeciesId;
      out[sp] = normalizeMaterialTuning(parsed[key], getSpeciesDefaultMaterialTuning(sp));
    }
    return out;
  } catch {
    return {};
  }
}

export function loadSpeciesMaterialTuning(
  species: SpeciesId,
): MaterialTuningParams {
  const all = loadAllMaterialTuning();
  const def = getSpeciesDefaultMaterialTuning(species);
  return all[species] ? normalizeMaterialTuning(all[species], def) : def;
}

export function saveSpeciesMaterialTuning(
  species: SpeciesId,
  params: MaterialTuningParams,
): void {
  if (typeof window === 'undefined') return;
  try {
    const all = loadAllMaterialTuning();
    const norm = normalizeMaterialTuning(
      params,
      getSpeciesDefaultMaterialTuning(species),
    );
    if (isDefaultSpeciesMaterialTuning(species, norm)) {
      delete all[species];
    } else {
      all[species] = norm;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage errors in sandboxed iframes
  }
}

export function resetSpeciesMaterialTuning(
  species: SpeciesId,
): MaterialTuningParams {
  const def = getSpeciesDefaultMaterialTuning(species);
  saveSpeciesMaterialTuning(species, def);
  return def;
}
