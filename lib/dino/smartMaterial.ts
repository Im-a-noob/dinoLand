import * as THREE from 'three';
import {
  BiomeSmartId,
  EcologyPresetId,
  ErosionPatternKind,
  SmartMaterialConfig,
  VoxelSurfaceMode,
} from './types';

/**
 * Procedural "Smart Materials" Utility for Prehistoric Dinosaur Meshes
 *
 * Inspired by Substance Painter's Smart Material stack:
 * Combines biome-specific environmental profiles (Dirt/Silt/Ash, Moss/Lichen/Algae,
 * and Erosion/Weathering patterns) into dynamically layered PBR CanvasTextures
 * (`albedoMap`, `roughnessMap`, `bumpMap`) paired with 3D mesh-baked masks
 * (AO, Curvature, Height, Up-Normal) in `spriteStack.ts`.
 */

export interface BiomeSmartProfile {
  id: BiomeSmartId;
  label: string;
  shortTag: string;
  matchedEcology: EcologyPresetId;
  description: string;
  // Layer 1: Dirt / Mud / Silt / Sand / Ash
  dirtLabel: string;
  dirtHex: string;
  dirtDarkHex: string;
  dirtBaseWeight: number; // 0..1 biome propensity
  dirtRoughness: number; // 0..1 (wet mud ~0.26, dry sand ~0.94)
  // Layer 2: Moss / Lichen / Algae / Sulphur Crust
  mossLabel: string;
  mossHex: string;
  mossHighlightHex: string;
  mossBaseWeight: number; // 0..1 biome propensity
  mossRoughness: number;
  // Layer 3: Erosion / Weathering / Striation / Cracks
  erosionLabel: string;
  erosionPattern: ErosionPatternKind;
  erosionEdgeHex: string;
  erosionGrooveHex: string;
  erosionBaseWeight: number; // 0..1 biome propensity
  erosionRoughness: number;
  // Base PBR surface tuning
  cavityHex: string;
  baseRoughness: number;
  baseMetalness: number;
  bumpScale: number;
}

export const BIOME_SMART_PROFILES: Record<BiomeSmartId, BiomeSmartProfile> = {
  fern_valley: {
    id: 'fern_valley',
    label: 'Fern Valley',
    shortTag: 'Loam · Forest Moss · Flaked Bark',
    matchedEcology: 'highland_moss',
    description:
      'Rich forest loam splatters the ankles and flanks while dappled emerald moss collects across dorsal ridges.',
    dirtLabel: 'Forest Loam',
    dirtHex: '#59422E',
    dirtDarkHex: '#2E2116',
    dirtBaseWeight: 0.68,
    dirtRoughness: 0.86,
    mossLabel: 'Canopy Moss',
    mossHex: '#466E36',
    mossHighlightHex: '#76A352',
    mossBaseWeight: 0.62,
    mossRoughness: 0.9,
    erosionLabel: 'Flaked Scale Erosion',
    erosionPattern: 'flaked',
    erosionEdgeHex: '#D8C7A5',
    erosionGrooveHex: '#231D17',
    erosionBaseWeight: 0.52,
    erosionRoughness: 0.74,
    cavityHex: '#1A1B14',
    baseRoughness: 0.74,
    baseMetalness: 0.05,
    bumpScale: 0.024,
  },
  mossy_bluffs: {
    id: 'mossy_bluffs',
    label: 'Mossy Bluffs',
    shortTag: 'Peat Mud · Dense Lichen · Flaked Stone',
    matchedEcology: 'highland_moss',
    description:
      'Damp highland peat clings to claws and belly while thick velvet lichen blankets every upward-facing osteoderm.',
    dirtLabel: 'Highland Peat',
    dirtHex: '#3B3D2C',
    dirtDarkHex: '#1F2218',
    dirtBaseWeight: 0.74,
    dirtRoughness: 0.78,
    mossLabel: 'Highland Lichen',
    mossHex: '#3E7538',
    mossHighlightHex: '#82B960',
    mossBaseWeight: 0.94,
    mossRoughness: 0.92,
    erosionLabel: 'Weathered Lichen Peel',
    erosionPattern: 'flaked',
    erosionEdgeHex: '#CFC5A9',
    erosionGrooveHex: '#192218',
    erosionBaseWeight: 0.64,
    erosionRoughness: 0.8,
    cavityHex: '#141E15',
    baseRoughness: 0.78,
    baseMetalness: 0.04,
    bumpScale: 0.028,
  },
  basalt_ridge: {
    id: 'basalt_ridge',
    label: 'Basalt Ridge',
    shortTag: 'Volcanic Ash · Ember Crust · Cracked Rock',
    matchedEcology: 'volcanic_ridge',
    description:
      'Charred volcanic soot settles deep in seams, scorched amber mineral crust flecks crests, and thermal cracks fissure the hide.',
    dirtLabel: 'Volcanic Ash',
    dirtHex: '#38312E',
    dirtDarkHex: '#181412',
    dirtBaseWeight: 0.88,
    dirtRoughness: 0.94,
    mossLabel: 'Sulphur Lichen',
    mossHex: '#7A592A',
    mossHighlightHex: '#B68438',
    mossBaseWeight: 0.24,
    mossRoughness: 0.86,
    erosionLabel: 'Thermal Crack Fissures',
    erosionPattern: 'cracked',
    erosionEdgeHex: '#E0A86C',
    erosionGrooveHex: '#140E0C',
    erosionBaseWeight: 0.95,
    erosionRoughness: 0.68,
    cavityHex: '#140E0B',
    baseRoughness: 0.72,
    baseMetalness: 0.13,
    bumpScale: 0.034,
  },
  central_lagoon: {
    id: 'central_lagoon',
    label: 'Central Lagoon',
    shortTag: 'Wet Silt · River Algae · Water Pitting',
    matchedEcology: 'lagoon_silt',
    description:
      'Glossy estuarine silt coats lower limbs with hydro-dynamic wetness, aquatic algae clings to top crests, and mineral water pits scale margins.',
    dirtLabel: 'Estuarine Silt',
    dirtHex: '#2A4546',
    dirtDarkHex: '#142628',
    dirtBaseWeight: 0.8,
    dirtRoughness: 0.26,
    mossLabel: 'Wet River Algae',
    mossHex: '#2D6B59',
    mossHighlightHex: '#5CA88E',
    mossBaseWeight: 0.78,
    mossRoughness: 0.38,
    erosionLabel: 'Hydro-Pitted Erosion',
    erosionPattern: 'pitted',
    erosionEdgeHex: '#B9D6D2',
    erosionGrooveHex: '#102124',
    erosionBaseWeight: 0.66,
    erosionRoughness: 0.34,
    cavityHex: '#0E1F23',
    baseRoughness: 0.34,
    baseMetalness: 0.15,
    bumpScale: 0.024,
  },
  river_shallows: {
    id: 'river_shallows',
    label: 'River Shallows',
    shortTag: 'River Clay · Stream Moss · Pitted Scale',
    matchedEcology: 'lagoon_silt',
    description:
      'Slick river-bank clay streaks legs and tail while cool emerald stream moss thrives along damp dorsal plates.',
    dirtLabel: 'River Clay',
    dirtHex: '#4C4A3B',
    dirtDarkHex: '#25261E',
    dirtBaseWeight: 0.76,
    dirtRoughness: 0.34,
    mossLabel: 'Stream Moss',
    mossHex: '#356E4C',
    mossHighlightHex: '#68AB76',
    mossBaseWeight: 0.72,
    mossRoughness: 0.48,
    erosionLabel: 'Current-Pitted Wear',
    erosionPattern: 'pitted',
    erosionEdgeHex: '#C6D4C2',
    erosionGrooveHex: '#17221E',
    erosionBaseWeight: 0.58,
    erosionRoughness: 0.42,
    cavityHex: '#12201C',
    baseRoughness: 0.44,
    baseMetalness: 0.1,
    bumpScale: 0.024,
  },
  golden_coast: {
    id: 'golden_coast',
    label: 'Golden Coast',
    shortTag: 'Dune Sand · Sea Kelp · Wind Striations',
    matchedEcology: 'arid_dune',
    description:
      'Windblown ochre sand cakes dry matte hide while abrasive coastal gusts carve crisp horizontal striations across sun-bleached edges.',
    dirtLabel: 'Windblown Sand',
    dirtHex: '#C8A36A',
    dirtDarkHex: '#846539',
    dirtBaseWeight: 0.86,
    dirtRoughness: 0.94,
    mossLabel: 'Salt-Spray Lichen',
    mossHex: '#6F8256',
    mossHighlightHex: '#A7B882',
    mossBaseWeight: 0.18,
    mossRoughness: 0.88,
    erosionLabel: 'Wind-Scoured Striations',
    erosionPattern: 'striation',
    erosionEdgeHex: '#F0E4C8',
    erosionGrooveHex: '#3B2B1B',
    erosionBaseWeight: 0.88,
    erosionRoughness: 0.78,
    cavityHex: '#2B1F13',
    baseRoughness: 0.84,
    baseMetalness: 0.03,
    bumpScale: 0.029,
  },
  obsidian_construct: {
    id: 'obsidian_construct',
    label: 'Obsidian Construct',
    shortTag: 'Cryo Dust · Patina · Machined Bevels',
    matchedEcology: 'obsidian_construct',
    description:
      'Cold synthetic alloy plating with brushed directional machining marks, subtle cryo-oxide seams, and high-contrast metallic edge wear.',
    dirtLabel: 'Carbon Grit',
    dirtHex: '#4E5F72',
    dirtDarkHex: '#1C2530',
    dirtBaseWeight: 0.54,
    dirtRoughness: 0.62,
    mossLabel: 'Cryo-Oxide Patina',
    mossHex: '#3B6F7D',
    mossHighlightHex: '#7CC7D9',
    mossBaseWeight: 0.36,
    mossRoughness: 0.48,
    erosionLabel: 'Machined Panel Seams',
    erosionPattern: 'machined',
    erosionEdgeHex: '#D8ECFF',
    erosionGrooveHex: '#0A1018',
    erosionBaseWeight: 0.92,
    erosionRoughness: 0.24,
    cavityHex: '#0A1017',
    baseRoughness: 0.3,
    baseMetalness: 0.66,
    bumpScale: 0.034,
  },
};

export const BIOME_SMART_PROFILE_LIST: BiomeSmartProfile[] = [
  BIOME_SMART_PROFILES.fern_valley,
  BIOME_SMART_PROFILES.mossy_bluffs,
  BIOME_SMART_PROFILES.basalt_ridge,
  BIOME_SMART_PROFILES.central_lagoon,
  BIOME_SMART_PROFILES.river_shallows,
  BIOME_SMART_PROFILES.golden_coast,
  BIOME_SMART_PROFILES.obsidian_construct,
];

/** Map terrain `getBiomeAt(x, z)` label strings to typed BiomeSmartId keys. */
export function biomeNameToSmartId(biomeName: string): BiomeSmartId {
  switch (biomeName) {
    case 'Central Lagoon':
      return 'central_lagoon';
    case 'Basalt Ridge':
      return 'basalt_ridge';
    case 'Mossy Bluffs':
      return 'mossy_bluffs';
    case 'River Shallows':
      return 'river_shallows';
    case 'Golden Coast':
      return 'golden_coast';
    case 'Fern Valley':
    default:
      return 'fern_valley';
  }
}

/** Map an EcologyPresetId from the Character Forge to its matching BiomeSmartId. */
export function ecologyToBiomeSmartId(eco: EcologyPresetId): BiomeSmartId {
  switch (eco) {
    case 'volcanic_ridge':
      return 'basalt_ridge';
    case 'arid_dune':
      return 'golden_coast';
    case 'lagoon_silt':
      return 'central_lagoon';
    case 'highland_moss':
      return 'mossy_bluffs';
    case 'obsidian_construct':
      return 'obsidian_construct';
  }
}

export interface ResolvedSmartLayers {
  profile: BiomeSmartProfile;
  dirtWeight: number; // 0..1 effective strength
  mossWeight: number; // 0..1 effective strength
  erosionWeight: number; // 0..1 effective strength
  roughness: number;
  metalness: number;
  bumpScale: number;
  clearcoat: number;
  clearcoatRoughness: number;
  outlineCrispness: number;
  rimLightStrength: number;
}

/**
 * Resolves effective Dirt, Moss, Erosion, and 3D Shading Operator weights by blending
 * the active biome's environmental propensity with the user's Smart Material controls.
 */
export function resolveSmartMaterialLayers(
  cfg: Pick<
    SmartMaterialConfig,
    | 'activeBiome'
    | 'ecologyPreset'
    | 'dirtIntensity'
    | 'mossIntensity'
    | 'erosionIntensity'
    | 'pipelineStage'
  > &
    Partial<Pick<SmartMaterialConfig, 'outlineCrispness' | 'rimLightStrength'>>,
  inWater = false,
): ResolvedSmartLayers {
  const biomeId: BiomeSmartId =
    cfg.ecologyPreset === 'obsidian_construct'
      ? 'obsidian_construct'
      : cfg.activeBiome || ecologyToBiomeSmartId(cfg.ecologyPreset);
  const profile =
    BIOME_SMART_PROFILES[biomeId] ?? BIOME_SMART_PROFILES.fern_valley;

  const stageScale =
    cfg.pipelineStage === 'blockout'
      ? 0.0
      : cfg.pipelineStage === 'silhouette'
        ? 0.35
        : 1.0;

  const dirtRaw = Math.max(0, Math.min(1, cfg.dirtIntensity));
  const mossRaw = Math.max(0, Math.min(1, cfg.mossIntensity));
  const erosionRaw = Math.max(0, Math.min(1, cfg.erosionIntensity));

  // Biome base propensity modulates how strongly each natural layer manifests
  // while still letting sliders reach 0% (off) or 100% (heavy showcase)
  const dirtWeight =
    dirtRaw * (0.45 + profile.dirtBaseWeight * 0.65) * stageScale;
  const mossWeight =
    mossRaw * (0.35 + profile.mossBaseWeight * 0.75) * stageScale;
  const erosionWeight =
    erosionRaw * (0.4 + profile.erosionBaseWeight * 0.7) * stageScale;

  // Swimming/wading dynamically drops surface roughness for glistening wet hide
  const roughness = inWater
    ? Math.min(profile.baseRoughness, 0.28)
    : profile.baseRoughness;

  const isConstruct = profile.id === 'obsidian_construct';
  const isAquatic =
    inWater ||
    profile.id === 'central_lagoon' ||
    profile.id === 'river_shallows';
  const clearcoat = isConstruct ? 0.58 : isAquatic ? 0.46 : 0.16;
  const clearcoatRoughness = isConstruct ? 0.2 : isAquatic ? 0.18 : 0.42;
  const outlineCrispness = Math.max(
    0,
    Math.min(1, cfg.outlineCrispness ?? 0.1),
  );
  const rimLightStrength = Math.max(
    0,
    Math.min(1, cfg.rimLightStrength ?? 0.38),
  );

  return {
    profile,
    dirtWeight: Math.min(1, dirtWeight),
    mossWeight: Math.min(1, mossWeight),
    erosionWeight: Math.min(1, erosionWeight),
    roughness,
    metalness: profile.baseMetalness,
    bumpScale: profile.bumpScale * (0.65 + erosionWeight * 0.55),
    clearcoat,
    clearcoatRoughness,
    outlineCrispness,
    rimLightStrength,
  };
}

// ============================================================================
// DETERMINISTIC 2D PROCEDURAL NOISE & EROSION PATTERN GENERATORS
// ============================================================================

function hash2D(ix: number, iy: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x: number, y: number, seed: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.54;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 19.3) * amp;
    norm += amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return sum / norm;
}

/**
 * Evaluates a biome-specific procedural erosion height & mask sample.
 * Returns:
 * - `groove` (0..1): deep eroded crack/pit/scar depression
 * - `ridge` (0..1): chipped/bleached high-contrast erosion margin
 */
function sampleErosionPattern(
  u: number,
  v: number,
  pattern: ErosionPatternKind,
  seed: number,
): { groove: number; ridge: number } {
  if (pattern === 'cracked') {
    // Sharp volcanic ridged fissures (inverted ridge noise)
    const n1 = Math.abs(fbm2D(u * 4.4, v * 4.4, seed + 3.1, 3) * 2 - 1);
    const n2 = Math.abs(fbm2D(u * 7.2 + 2.1, v * 7.2 - 1.4, seed + 11.7, 2) * 2 - 1);
    const crack = Math.min(n1, n2 * 1.15);
    const groove = Math.max(0, 1 - crack * 5.2);
    const ridge = Math.max(0, 1 - Math.abs(crack - 0.22) * 5.0);
    return { groove, ridge };
  }

  if (pattern === 'striation') {
    // Wind-carved directional strata bands across flanks
    const warp = (fbm2D(u * 2.5, v * 2.5, seed + 5.4, 2) - 0.5) * 0.6;
    const band = Math.sin((v * 11.5 + warp * 4.0) * Math.PI) * 0.5 + 0.5;
    const fine = fbm2D(u * 2.2, v * 9.5, seed + 8.8, 2);
    const groove = Math.max(0, (1 - band) * 0.72 + (1 - fine) * 0.28 - 0.35) * 1.4;
    const ridge = Math.max(0, band * fine - 0.42) * 1.7;
    return { groove: Math.min(1, groove), ridge: Math.min(1, ridge) };
  }

  if (pattern === 'pitted') {
    // Water-carved mineral pores & pitted depressions
    const p1 = fbm2D(u * 6.5, v * 6.5, seed + 17.2, 3);
    const p2 = valueNoise2D(u * 13.0, v * 13.0, seed + 29.1);
    const pit = Math.max(0, 0.36 - p1 * 0.7 - p2 * 0.3) * 3.4;
    const rim = Math.max(0, 1 - Math.abs(p1 - 0.48) * 6.0) * 0.75;
    return { groove: Math.min(1, pit), ridge: Math.min(1, rim) };
  }

  if (pattern === 'machined') {
    // Cold artificial chamfered micro-bevels & brushed steel grain
    const brush = fbm2D(u * 14.0, v * 2.4, seed + 41.3, 2);
    const gridU = Math.min(u, 1 - u);
    const gridV = Math.min(v, 1 - v);
    const seam = gridU < 0.14 || gridV < 0.14 ? 0.85 : 0;
    const groove = Math.min(1, seam * 0.8 + (1 - brush) * 0.24);
    const ridge = Math.min(1, (gridU < 0.24 || gridV < 0.24 ? 0.5 : 0) + brush * 0.45);
    return { groove, ridge };
  }

  // Default: 'flaked' (natural reptilian scale & lichen peeling)
  const flake = fbm2D(u * 5.2, v * 5.2, seed + 23.5, 3);
  const edge = Math.abs(flake - 0.52);
  const groove = Math.max(0, 0.38 - flake) * 2.4;
  const ridge = Math.max(0, 1 - edge * 7.5) * 0.9;
  return { groove: Math.min(1, groove), ridge: Math.min(1, ridge) };
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

// ============================================================================
// PROCEDURAL PBR TEXTURE ATLAS GENERATOR (16-MASK SPRITE-STACK COMPATIBLE)
// ============================================================================

export const SMART_TILE_COLS = 16;
export const SMART_TILE_ROWS = 2;
/** 16px per mask tile => 256 x 32 px PBR atlas (crisp procedural detail, ~32KB/map) */
export const SMART_TILE_PX = 16;

export interface SmartTextureSet {
  albedoMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
}

/**
 * Generates a complete, synchronized 3-map procedural PBR texture atlas
 * (Albedo sRGB, Roughness Linear, Bump Linear) tailored to the 16-mask
 * sprite-stack UV layout (`row 0` = dorsal/horizontal faces, `row 1` = sidewalls).
 */
export function synthesizeSmartTextureSet(
  layers: ResolvedSmartLayers,
  maxAnisotropy: number,
): SmartTextureSet {
  const {
    profile,
    dirtWeight,
    mossWeight,
    erosionWeight,
    roughness,
    outlineCrispness,
  } = layers;
  const width = SMART_TILE_COLS * SMART_TILE_PX;
  const height = SMART_TILE_ROWS * SMART_TILE_PX;

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = width;
  albedoCanvas.height = height;
  const albedoCtx = albedoCanvas.getContext('2d')!;
  const albedoImg = albedoCtx.createImageData(width, height);

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = width;
  roughCanvas.height = height;
  const roughCtx = roughCanvas.getContext('2d')!;
  const roughImg = roughCtx.createImageData(width, height);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = width;
  bumpCanvas.height = height;
  const bumpCtx = bumpCanvas.getContext('2d')!;
  const bumpImg = bumpCtx.createImageData(width, height);

  const dirtRgb = hexToRgb(profile.dirtHex);
  const dirtDarkRgb = hexToRgb(profile.dirtDarkHex);
  const mossRgb = hexToRgb(profile.mossHex);
  const mossHiRgb = hexToRgb(profile.mossHighlightHex);
  const eroEdgeRgb = hexToRgb(profile.erosionEdgeHex);
  const eroGrooveRgb = hexToRgb(profile.erosionGrooveHex);

  const invTile = 1 / (SMART_TILE_PX - 1);

  for (let row = 0; row < SMART_TILE_ROWS; row++) {
    const isSideWall = row === 1;
    for (let mask = 0; mask < SMART_TILE_COLS; mask++) {
      const ox = mask * SMART_TILE_PX;
      const oy = row * SMART_TILE_PX;
      const outlineTop = (mask & 1) !== 0;
      const outlineRight = (mask & 2) !== 0;
      const outlineBottom = (mask & 4) !== 0;
      const outlineLeft = (mask & 8) !== 0;
      const seed = mask * 3.17 + row * 17.9;

      for (let py = 0; py < SMART_TILE_PX; py++) {
        const v = py * invTile; // 0 = top of tile, 1 = bottom of tile
        const isTopBorder = py <= 1;
        const isBottomBorder = py >= SMART_TILE_PX - 2;
        const isTopRim = py === 0;
        const isBottomRim = py === SMART_TILE_PX - 1;

        for (let px = 0; px < SMART_TILE_PX; px++) {
          const u = px * invTile;
          const isLeftBorder = px <= 1;
          const isRightBorder = px >= SMART_TILE_PX - 2;
          const isEdgeOutline =
            (outlineTop && isTopRim) ||
            (outlineBottom && isBottomRim) ||
            (outlineLeft && px === 0) ||
            (outlineRight && px === SMART_TILE_PX - 1);
          const isEdgeBevel =
            (outlineTop && isTopBorder) ||
            (outlineBottom && isBottomBorder) ||
            (outlineLeft && isLeftBorder) ||
            (outlineRight && isRightBorder);

          const idx = ((oy + py) * width + (ox + px)) * 4;

          // Base neutral multiplier albedo (multiplied by vertex color on GPU!)
          let r = isSideWall ? 248 : 254;
          let g = isSideWall ? 247 : 253;
          let b = isSideWall ? 249 : 252;

          // Subtle micro-grain so cubic voxel faces have tactile studio material richness
          const scaleNoise = fbm2D(u * 5.5, v * 5.5, seed + 1.1, 2);
          const scaleDelta = (scaleNoise - 0.5) * 10;
          r += scaleDelta;
          g += scaleDelta;
          b += scaleDelta;

          let roughVal = roughness + (scaleNoise - 0.5) * 0.06;
          let bumpVal = (isSideWall ? 176 : 192) + (scaleNoise - 0.5) * 18;

          // Subtle MagicaVoxel-style micro-edge highlight on convex cube borders
          if (isEdgeBevel && !isEdgeOutline) {
            r = Math.min(255, r + 6);
            g = Math.min(255, g + 6);
            b = Math.min(255, b + 5);
            bumpVal = Math.min(255, bumpVal + 14);
          }

          if (isEdgeOutline && outlineCrispness > 0.25) {
            // Optional bold ink outline when user raises outlineCrispness (e.g. Retro Pixel preset)
            const inkMix = Math.min(1, (outlineCrispness - 0.2) * 1.1) * 0.86;
            r = lerp(r, 44, inkMix);
            g = lerp(g, 40, inkMix);
            b = lerp(b, 50, inkMix);
            roughVal = Math.min(1, roughness + 0.14 * outlineCrispness);
            bumpVal = lerp(bumpVal, 86, 0.45 + outlineCrispness * 0.55);
          } else {
            // Crisp subtle voxel block edge bevel when outlineCrispness is low
            if (isEdgeOutline && outlineCrispness > 0.02) {
              const seamMix = outlineCrispness * 0.55;
              r *= 1 - seamMix * 0.18;
              g *= 1 - seamMix * 0.18;
              b *= 1 - seamMix * 0.16;
              bumpVal -= 22 * seamMix;
            }
            // ------------------------------------------------------------
            // LAYER 1: EROSION & WEATHERING PATTERN
            // ------------------------------------------------------------
            if (erosionWeight > 0.01) {
              const ero = sampleErosionPattern(
                u,
                v,
                profile.erosionPattern,
                seed + 7.3,
              );
              const edgeBoost = isEdgeBevel ? 0.35 : 0;
              const grooveAmt = Math.min(1, ero.groove * erosionWeight * 0.95);
              const ridgeAmt = Math.min(
                1,
                (ero.ridge + edgeBoost) * erosionWeight * 0.72,
              );

              if (grooveAmt > 0.02) {
                r = lerp(r, eroGrooveRgb.r * 1.45, grooveAmt * 0.65);
                g = lerp(g, eroGrooveRgb.g * 1.45, grooveAmt * 0.65);
                b = lerp(b, eroGrooveRgb.b * 1.45, grooveAmt * 0.65);
                bumpVal -= grooveAmt * 72;
                roughVal = lerp(roughVal, Math.min(1, profile.erosionRoughness + 0.18), grooveAmt);
              }
              if (ridgeAmt > 0.02) {
                r = lerp(r, Math.min(255, eroEdgeRgb.r * 1.08), ridgeAmt * 0.5);
                g = lerp(g, Math.min(255, eroEdgeRgb.g * 1.08), ridgeAmt * 0.5);
                b = lerp(b, Math.min(255, eroEdgeRgb.b * 1.08), ridgeAmt * 0.5);
                bumpVal += ridgeAmt * 26;
                roughVal = lerp(roughVal, Math.max(0.16, profile.erosionRoughness - 0.18), ridgeAmt);
              }
            }

            // ------------------------------------------------------------
            // LAYER 2: DIRT / MUD / SILT / VOLCANIC ASH
            // ------------------------------------------------------------
            if (dirtWeight > 0.01) {
              const dirtNoise = fbm2D(u * 4.2, v * 4.8, seed + 31.7, 3);
              const grit = valueNoise2D(u * 12.0, v * 12.0, seed + 53.1);
              // Sidewalls accumulate dirt from bottom upward; top faces collect dirt near seams
              const spatialMask = isSideWall
                ? Math.pow(v, 1.25) * 0.82 + (isEdgeBevel ? 0.32 : 0.1)
                : (isEdgeBevel ? 0.45 : 0.16) * dirtNoise;
              const dirtMask = Math.max(
                0,
                Math.min(
                  1,
                  (spatialMask * 0.72 + dirtNoise * 0.46 - 0.24) *
                    1.55 *
                    dirtWeight,
                ),
              );

              if (dirtMask > 0.03) {
                // Blend bright/dark dirt speckles while staying bright enough to tint cleanly over vertex colors
                const dr = lerp(dirtDarkRgb.r, dirtRgb.r, grit) * 1.28;
                const dg = lerp(dirtDarkRgb.g, dirtRgb.g, grit) * 1.28;
                const db = lerp(dirtDarkRgb.b, dirtRgb.b, grit) * 1.28;
                r = lerp(r, Math.min(255, dr), dirtMask * 0.72);
                g = lerp(g, Math.min(255, dg), dirtMask * 0.72);
                b = lerp(b, Math.min(255, db), dirtMask * 0.72);
                roughVal = lerp(roughVal, profile.dirtRoughness, dirtMask * 0.88);
                bumpVal += (grit - 0.35) * 32 * dirtMask;
              }
            }

            // ------------------------------------------------------------
            // LAYER 3: MOSS / LICHEN / RIVER ALGAE
            // ------------------------------------------------------------
            if (mossWeight > 0.01) {
              const mossCluster = fbm2D(u * 3.8, v * 3.8, seed + 71.4, 3);
              const mossTuft = valueNoise2D(u * 10.5, v * 10.5, seed + 97.2);
              // Top faces catch lush moss patches; sidewalls grow overhanging moss at the top lip!
              const topCatch = isSideWall
                ? Math.pow(1 - v, 2.2) * 0.85
                : 0.92;
              const mossMask = Math.max(
                0,
                Math.min(
                  1,
                  (mossCluster * topCatch * 1.35 - 0.28) * 2.1 * mossWeight,
                ),
              );

              if (mossMask > 0.03) {
                const mr = lerp(mossRgb.r, mossHiRgb.r, mossTuft) * 1.26;
                const mg = lerp(mossRgb.g, mossHiRgb.g, mossTuft) * 1.3;
                const mb = lerp(mossRgb.b, mossHiRgb.b, mossTuft) * 1.22;
                r = lerp(r, Math.min(255, mr), mossMask * 0.78);
                g = lerp(g, Math.min(255, mg), mossMask * 0.78);
                b = lerp(b, Math.min(255, mb), mossMask * 0.78);
                roughVal = lerp(roughVal, profile.mossRoughness, mossMask * 0.9);
                bumpVal += (16 + mossTuft * 26) * mossMask;
              }
            }
          }

          albedoImg.data[idx] = clamp255(r);
          albedoImg.data[idx + 1] = clamp255(g);
          albedoImg.data[idx + 2] = clamp255(b);
          albedoImg.data[idx + 3] = 255;

          const rv = clamp255(Math.max(0.08, Math.min(1, roughVal)) * 255);
          roughImg.data[idx] = rv;
          roughImg.data[idx + 1] = rv;
          roughImg.data[idx + 2] = rv;
          roughImg.data[idx + 3] = 255;

          const bv = clamp255(bumpVal);
          bumpImg.data[idx] = bv;
          bumpImg.data[idx + 1] = bv;
          bumpImg.data[idx + 2] = bv;
          bumpImg.data[idx + 3] = 255;
        }
      }
    }
  }

  albedoCtx.putImageData(albedoImg, 0, 0);
  roughCtx.putImageData(roughImg, 0, 0);
  bumpCtx.putImageData(bumpImg, 0, 0);

  const clampedAniso = Math.max(1, Math.min(4, maxAnisotropy));

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.magFilter = THREE.NearestFilter;
  albedoMap.minFilter = THREE.LinearFilter;
  albedoMap.generateMipmaps = false;
  albedoMap.anisotropy = clampedAniso;
  albedoMap.needsUpdate = true;

  // Data maps (roughness & bump) MUST remain in Linear / NoColorSpace
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.minFilter = THREE.LinearFilter;
  roughnessMap.generateMipmaps = false;
  roughnessMap.anisotropy = clampedAniso;
  roughnessMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.magFilter = THREE.LinearFilter;
  bumpMap.minFilter = THREE.LinearFilter;
  bumpMap.generateMipmaps = false;
  bumpMap.anisotropy = clampedAniso;
  bumpMap.needsUpdate = true;

  return {
    albedoMap,
    roughnessMap,
    bumpMap,
    dispose: () => {
      albedoMap.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

// ============================================================================
// SEAMLESS TRIPLANAR REPTILIAN SCALE PBR TEXTURE + SHADER (SMOOTH VOXEL SKIN)
// ============================================================================

const TRIPLANAR_TEX_SIZE = 192;

/**
 * Generates a seamless, tileable periodic Voronoi reptilian pebble-scale texture
 * packed into 3 linear channels for GPU object-space triplanar mapping:
 * - R: Scale dome height (0 = dermal crease, 1 = raised scale crown)
 * - G: Micro-occlusion albedo contrast (creases subtly shaded, crowns lifted)
 * - B: Per-pixel physical roughness (glossier crowns, rougher creases/dirt/moss)
 */
export function synthesizeTriplanarScaleTexture(
  layers: ResolvedSmartLayers,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const size = TRIPLANAR_TEX_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  const { profile, dirtWeight, mossWeight, erosionWeight, roughness } = layers;
  const isConstruct = profile.id === 'obsidian_construct';

  // Primary reptilian scale grid (14x14 periodic Voronoi cells) & fine pebble sub-grid (28x28)
  const cellsA = isConstruct ? 12 : 14;
  const cellsB = 28;
  const jitterA = isConstruct ? 0.14 : 0.72;
  const jitterB = 0.78;

  const ptsAx = new Float32Array(cellsA * cellsA);
  const ptsAy = new Float32Array(cellsA * cellsA);
  for (let cy = 0; cy < cellsA; cy++) {
    for (let cx = 0; cx < cellsA; cx++) {
      const idx = cy * cellsA + cx;
      const hx = hash2D(cx, cy, 13.7);
      const hy = hash2D(cx, cy, 41.3);
      // Slight alternating brick stagger for organic reptile scale rows
      const rowShift = (cy & 1) * 0.35;
      ptsAx[idx] = (cx + 0.5 + rowShift + (hx - 0.5) * jitterA) % cellsA;
      ptsAy[idx] = cy + 0.5 + (hy - 0.5) * jitterA;
    }
  }

  const ptsBx = new Float32Array(cellsB * cellsB);
  const ptsBy = new Float32Array(cellsB * cellsB);
  for (let cy = 0; cy < cellsB; cy++) {
    for (let cx = 0; cx < cellsB; cx++) {
      const idx = cy * cellsB + cx;
      ptsBx[idx] = cx + 0.5 + (hash2D(cx, cy, 71.1) - 0.5) * jitterB;
      ptsBy[idx] = cy + 0.5 + (hash2D(cx, cy, 97.9) - 0.5) * jitterB;
    }
  }

  const evalPeriodicVoronoi = (
    u: number,
    v: number,
    cells: number,
    ptsX: Float32Array,
    ptsY: Float32Array,
  ): { edgeDist: number; cellId: number } => {
    const gx = u * cells;
    const gy = v * cells;
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    let d1 = 99;
    let d2 = 99;
    let bestId = 0;

    for (let oy = -1; oy <= 1; oy++) {
      const ny = (iy + oy + cells) % cells;
      const wrapY = Math.floor((iy + oy) / cells) * cells;
      for (let ox = -1; ox <= 1; ox++) {
        const nx = (ix + ox + cells) % cells;
        const wrapX = Math.floor((ix + ox) / cells) * cells;
        const ci = ny * cells + nx;
        const dx = ptsX[ci] + wrapX - gx;
        const dy = ptsY[ci] + wrapY - gy;
        const dist = Math.hypot(dx, dy);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
          bestId = ci;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
    }
    return { edgeDist: Math.max(0, d2 - d1), cellId: bestId };
  };

  for (let py = 0; py < size; py++) {
    const v = py / size;
    const angV = v * Math.PI * 2;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const angU = u * Math.PI * 2;
      const idx = (py * size + px) * 4;

      // Primary Voronoi reptilian scales
      const vA = evalPeriodicVoronoi(u, v, cellsA, ptsAx, ptsAy);
      // Secondary finer skin pebble grain
      const vB = evalPeriodicVoronoi(u, v, cellsB, ptsBx, ptsBy);

      // Smooth rounded scale dome profile (0 at crease -> 1 at raised scale crown)
      const domeA = Math.min(1, Math.pow(vA.edgeDist * 2.35, 0.58));
      const domeB = Math.min(1, Math.pow(vB.edgeDist * 2.5, 0.65));
      const cellTint = (hash2D(vA.cellId, 3, 5.2) - 0.5) * 0.14;

      // Periodic trigonometric dermal fold & micro-pore modulation (100% seamless)
      const waveA =
        Math.sin(angU * 3 + Math.cos(angV * 2) * 0.9) * 0.5 + 0.5;
      const waveB =
        Math.sin(angV * 5 - Math.sin(angU * 4) * 0.7) * 0.5 + 0.5;
      const dermalFold = waveA * 0.55 + waveB * 0.45;

      let heightVal = isConstruct
        ? domeA * 0.76 + domeB * 0.14 + 0.1
        : domeA * 0.68 + domeB * 0.22 + dermalFold * 0.1;

      // Biome-aware surface erosion modulation
      if (erosionWeight > 0.02) {
        if (profile.erosionPattern === 'cracked') {
          const fissure = vA.edgeDist < 0.085 ? 1 - vA.edgeDist / 0.085 : 0;
          heightVal -= fissure * 0.36 * erosionWeight;
        } else if (profile.erosionPattern === 'striation') {
          const stria = Math.sin(angV * 14 + waveA * 2.2) * 0.5 + 0.5;
          heightVal = lerp(heightVal, heightVal * 0.72 + stria * 0.28, erosionWeight * 0.55);
        } else if (profile.erosionPattern === 'pitted') {
          const pit = vB.edgeDist < 0.07 ? 0.25 : 0;
          heightVal -= pit * erosionWeight;
        } else {
          heightVal += (dermalFold - 0.5) * 0.16 * erosionWeight;
        }
      }

      heightVal = Math.max(0, Math.min(1, heightVal));

      // Channel G: Albedo contrast (creases softly darkened, scale crowns lifted)
      const creaseShade = isConstruct
        ? 0.62 + domeA * 0.38
        : 0.54 + domeA * 0.36 + domeB * 0.1 + cellTint;
      const albedoMod = Math.max(0.2, Math.min(1, creaseShade));

      // Channel B: Per-pixel physical roughness
      const creaseMask = 1 - domeA;
      let roughVal =
        roughness -
        (domeA - 0.5) * 0.16 +
        creaseMask * 0.16 +
        (dermalFold - 0.5) * 0.06;
      if (dirtWeight > 0.02) {
        roughVal = lerp(
          roughVal,
          profile.dirtRoughness,
          creaseMask * dirtWeight * 0.55,
        );
      }
      if (mossWeight > 0.02) {
        roughVal = lerp(
          roughVal,
          profile.mossRoughness,
          Math.max(0, dermalFold - 0.45) * mossWeight * 0.45,
        );
      }
      roughVal = Math.max(0.12, Math.min(0.96, roughVal));

      img.data[idx] = clamp255(heightVal * 255);
      img.data[idx + 1] = clamp255(albedoMod * 255);
      img.data[idx + 2] = clamp255(roughVal * 255);
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const clampedAniso = Math.max(1, Math.min(4, maxAnisotropy));
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = clampedAniso;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Attaches an Object-Space Triplanar Reptilian Scale PBR + Derivative Bump +
 * Fresnel Rim-Backlight & Warm SSS shader onto MeshPhysicalMaterial for smooth
 * Surface Nets voxel skin meshes.
 */
function applySmoothSkinTriplanarShader(
  material: THREE.MeshPhysicalMaterial,
  scaleTex: THREE.CanvasTexture,
  resolved: ResolvedSmartLayers,
  isConstruct: boolean,
): void {
  const rimColor = isConstruct
    ? new THREE.Color('#B8E3FF')
    : new THREE.Color('#FFE2A8');
  const sssColor = isConstruct
    ? new THREE.Color('#5EA8D6')
    : new THREE.Color('#FF9F5A');

  // Physical scale frequency (repeats per meter) and millimeter-scale bump depth
  const triFreq = isConstruct ? 2.4 : 2.85;
  const bumpStrength = Math.max(
    0.008,
    Math.min(0.032, resolved.bumpScale * 0.68),
  );
  const albedoStrength = isConstruct
    ? 0.46
    : 0.56 + resolved.erosionWeight * 0.22;

  material.customProgramCacheKey = () => 'voxel_smooth_skin_triplanar_pbr_v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTriScaleTex = { value: scaleTex };
    shader.uniforms.uTriFreq = { value: triFreq };
    shader.uniforms.uTriBumpStrength = { value: bumpStrength };
    shader.uniforms.uTriAlbedoStrength = { value: albedoStrength };
    shader.uniforms.uVoxRimStrength = { value: resolved.rimLightStrength };
    shader.uniforms.uVoxRimColor = { value: rimColor };
    shader.uniforms.uVoxSssColor = { value: sssColor };

    shader.vertexShader =
      `varying vec3 vTriPos;\nvarying vec3 vTriNorm;\n` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec3 triAxisScale = vec3(
        length( modelMatrix[0].xyz ),
        length( modelMatrix[1].xyz ),
        length( modelMatrix[2].xyz )
      );
      vTriPos = position * triAxisScale;
      vTriNorm = normalize( objectNormal );
      `,
    );

    shader.fragmentShader =
      `
      uniform sampler2D uTriScaleTex;
      uniform float uTriFreq;
      uniform float uTriBumpStrength;
      uniform float uTriAlbedoStrength;
      uniform float uVoxRimStrength;
      uniform vec3 uVoxRimColor;
      uniform vec3 uVoxSssColor;
      varying vec3 vTriPos;
      varying vec3 vTriNorm;

      vec3 perturbSmoothSkinNormal( vec3 surfPos, vec3 surfNorm, float heightVal, float bumpStrength ) {
        vec3 dPosX = dFdx( surfPos );
        vec3 dPosY = dFdy( surfPos );
        float dHx = dFdx( heightVal );
        float dHy = dFdy( heightVal );
        vec3 vR1 = cross( dPosY, surfNorm );
        vec3 vR2 = cross( surfNorm, dPosX );
        float fDet = dot( dPosX, vR1 );
        float absDet = abs( fDet );
        if ( absDet < 1e-6 ) return surfNorm;
        vec3 surfGrad = sign( fDet ) * ( dHx * vR1 + dHy * vR2 );
        return normalize( absDet * surfNorm - bumpStrength * surfGrad );
      }
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec3 triW = pow( abs( normalize( vTriNorm ) ), vec3( 4.0 ) );
      triW /= max( 0.0001, triW.x + triW.y + triW.z );
      vec3 triCoord = vTriPos * uTriFreq;
      vec3 triSample =
        texture2D( uTriScaleTex, triCoord.yz ).rgb * triW.x +
        texture2D( uTriScaleTex, triCoord.xz ).rgb * triW.y +
        texture2D( uTriScaleTex, triCoord.xy ).rgb * triW.z;
      float triScaleTint = mix( 1.0, 0.72 + triSample.g * 0.36, uTriAlbedoStrength );
      diffuseColor.rgb *= triScaleTint;
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp( mix( roughnessFactor, triSample.b, 0.74 ), 0.12, 0.98 );
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      if ( uTriBumpStrength > 0.0005 ) {
        normal = perturbSmoothSkinNormal( -vViewPosition, normal, triSample.r, uTriBumpStrength );
      }
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      if ( uVoxRimStrength > 0.005 ) {
        vec3 voxViewDir = normalize( vViewPosition );
        vec3 voxNorm = normalize( normal );
        float voxNdotV = clamp( dot( voxNorm, voxViewDir ), 0.0, 1.0 );
        float voxFresnel = pow( 1.0 - voxNdotV, 2.65 );
        float voxUpBias = clamp( voxNorm.y * 0.52 + 0.58, 0.18, 1.0 );
        vec3 voxRimTint = mix( diffuseColor.rgb * 1.38 + vec3( 0.10, 0.09, 0.06 ), uVoxRimColor, 0.54 );
        outgoingLight += voxRimTint * voxFresnel * voxUpBias * uVoxRimStrength * 0.44;
        float voxWrap = smoothstep( 0.05, 0.72, 1.0 - voxNdotV ) * 0.09 * uVoxRimStrength;
        outgoingLight += diffuseColor.rgb * uVoxSssColor * voxWrap;
      }
      #include <opaque_fragment>
      `,
    );
  };
}

// ============================================================================
// BOUNDED LRU SMART MATERIAL POOL (ZERO VRAM LEAK ON SLIDER SCRUB / BIOME WALK)
// ============================================================================

interface CachedSmartMaterialEntry {
  material: THREE.MeshPhysicalMaterial;
  textures?: SmartTextureSet;
  triplanarTex?: THREE.CanvasTexture;
}

function quantBucket(v: number): number {
  return Math.round(Math.max(0, Math.min(1, v)) * 12);
}

/**
 * Attaches a lightweight Fresnel Rim-Backlight + Warm Subsurface Scattering wrap
 * shader operator onto MeshPhysicalMaterial while preserving full PBR, shadows,
 * clearcoat, and RoomEnvironment IBL reflections.
 */
function applyVoxelBeautyShader(
  material: THREE.MeshPhysicalMaterial,
  rimStrength: number,
  isConstruct: boolean,
): void {
  const rimColor = isConstruct
    ? new THREE.Color('#B8E3FF')
    : new THREE.Color('#FFE2A8');
  const sssColor = isConstruct
    ? new THREE.Color('#5EA8D6')
    : new THREE.Color('#FF9F5A');

  material.customProgramCacheKey = () => 'voxel_stack_beauty_pbr_v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uVoxRimStrength = { value: rimStrength };
    shader.uniforms.uVoxRimColor = { value: rimColor };
    shader.uniforms.uVoxSssColor = { value: sssColor };

    shader.fragmentShader =
      `uniform float uVoxRimStrength;\nuniform vec3 uVoxRimColor;\nuniform vec3 uVoxSssColor;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      if ( uVoxRimStrength > 0.005 ) {
        vec3 voxViewDir = normalize( vViewPosition );
        vec3 voxNorm = normalize( normal );
        float voxNdotV = clamp( dot( voxNorm, voxViewDir ), 0.0, 1.0 );
        float voxFresnel = pow( 1.0 - voxNdotV, 2.75 );
        float voxUpBias = clamp( voxNorm.y * 0.52 + 0.58, 0.18, 1.0 );
        vec3 voxRimTint = mix( diffuseColor.rgb * 1.38 + vec3( 0.10, 0.09, 0.06 ), uVoxRimColor, 0.54 );
        outgoingLight += voxRimTint * voxFresnel * voxUpBias * uVoxRimStrength * 0.44;
        float voxWrap = smoothstep( 0.05, 0.72, 1.0 - voxNdotV ) * 0.075 * uVoxRimStrength;
        outgoingLight += diffuseColor.rgb * uVoxSssColor * voxWrap;
      }
      #include <opaque_fragment>
      `,
    );
  };
}

type SmartMaterialQuery = Pick<
  SmartMaterialConfig,
  | 'activeBiome'
  | 'ecologyPreset'
  | 'dirtIntensity'
  | 'mossIntensity'
  | 'erosionIntensity'
  | 'pipelineStage'
> &
  Partial<
    Pick<
      SmartMaterialConfig,
      'outlineCrispness' | 'rimLightStrength' | 'surfaceMode' | 'voxelPreset'
    >
  >;

function isSmoothSkinQuery(cfg: SmartMaterialQuery): boolean {
  const mode: VoxelSurfaceMode =
    cfg.surfaceMode ??
    (cfg.voxelPreset === 'smooth_skin' ? 'smooth_skin' : 'voxel');
  return mode === 'smooth_skin';
}

export class SmartMaterialUtility {
  private readonly cache = new Map<string, CachedSmartMaterialEntry>();
  private readonly maxEntries: number;
  private activeAnisotropy = 4;

  constructor(maxEntries = 48) {
    this.maxEntries = maxEntries;
  }

  public getCacheKey(cfg: SmartMaterialQuery, inWater = false): string {
    const resolved = resolveSmartMaterialLayers(cfg, inWater);
    const modeTag = isSmoothSkinQuery(cfg) ? 'skin' : 'vox';
    return `${modeTag}::${resolved.profile.id}::${cfg.pipelineStage}::d${quantBucket(resolved.dirtWeight)}::m${quantBucket(resolved.mossWeight)}::e${quantBucket(resolved.erosionWeight)}::o${quantBucket(resolved.outlineCrispness)}::r${quantBucket(resolved.rimLightStrength)}::w${inWater ? 1 : 0}`;
  }

  /**
   * Returns a pooled PBR `MeshPhysicalMaterial` backed either by:
   * - Object-space Triplanar Voronoi Reptilian Scale PBR shader (Smooth Voxel Skin), or
   * - Dynamically synthesized 16-mask Albedo/Roughness/Bump maps (Cubic Voxels).
   */
  public getMaterial(
    cfg: SmartMaterialQuery,
    maxAnisotropy = 4,
    inWater = false,
  ): THREE.MeshPhysicalMaterial {
    this.activeAnisotropy = Math.max(1, Math.min(4, maxAnisotropy));
    const key = this.getCacheKey(cfg, inWater);
    const existing = this.cache.get(key);
    if (existing) {
      // Refresh LRU position
      this.cache.delete(key);
      this.cache.set(key, existing);
      return existing.material;
    }

    if (this.cache.size >= this.maxEntries) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey) {
        const victim = this.cache.get(oldestKey);
        if (victim) {
          victim.textures?.dispose();
          victim.triplanarTex?.dispose();
          victim.material.dispose();
        }
        this.cache.delete(oldestKey);
      }
    }

    const resolved = resolveSmartMaterialLayers(cfg, inWater);
    const isConstruct = resolved.profile.id === 'obsidian_construct';

    if (isSmoothSkinQuery(cfg)) {
      const triplanarTex = synthesizeTriplanarScaleTexture(
        resolved,
        this.activeAnisotropy,
      );
      const material = new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        roughness: resolved.roughness,
        metalness: resolved.metalness,
        clearcoat: Math.min(1, resolved.clearcoat + 0.08),
        clearcoatRoughness: resolved.clearcoatRoughness,
        reflectivity: 0.6,
      });
      applySmoothSkinTriplanarShader(
        material,
        triplanarTex,
        resolved,
        isConstruct,
      );
      this.cache.set(key, { material, triplanarTex });
      return material;
    }

    const textures = synthesizeSmartTextureSet(resolved, this.activeAnisotropy);
    const material = new THREE.MeshPhysicalMaterial({
      map: textures.albedoMap,
      roughnessMap: textures.roughnessMap,
      bumpMap: textures.bumpMap,
      bumpScale: resolved.bumpScale,
      vertexColors: true,
      // roughness = 1.0 so roughnessMap drives exact per-pixel physical roughness!
      roughness: 1.0,
      metalness: resolved.metalness,
      clearcoat: resolved.clearcoat,
      clearcoatRoughness: resolved.clearcoatRoughness,
      reflectivity: 0.55,
    });
    applyVoxelBeautyShader(material, resolved.rimLightStrength, isConstruct);

    this.cache.set(key, { material, textures });
    return material;
  }

  public updateAnisotropy(anisotropy: number): void {
    const clamped = Math.max(1, Math.min(4, anisotropy));
    this.activeAnisotropy = clamped;
    this.cache.forEach(({ textures, triplanarTex }) => {
      if (textures) {
        textures.albedoMap.anisotropy = clamped;
        textures.roughnessMap.anisotropy = clamped;
        textures.bumpMap.anisotropy = clamped;
        textures.albedoMap.needsUpdate = true;
        textures.roughnessMap.needsUpdate = true;
        textures.bumpMap.needsUpdate = true;
      }
      if (triplanarTex) {
        triplanarTex.anisotropy = clamped;
        triplanarTex.needsUpdate = true;
      }
    });
  }

  public getCachedMaterialCount(): number {
    return this.cache.size;
  }

  public disposeAll(): void {
    this.cache.forEach(({ material, textures, triplanarTex }) => {
      textures?.dispose();
      triplanarTex?.dispose();
      material.dispose();
    });
    this.cache.clear();
  }
}

export const smartMaterialUtility = new SmartMaterialUtility(48);

// ============================================================================
// 2D LAYER PREVIEW RENDERER FOR THE CHARACTER FORGE MATERIAL INSPECTOR
// ============================================================================

export type PreviewChannel = 'albedo' | 'bump' | 'roughness';

/**
 * Renders a crisp real-time procedural preview swatch showing the current biome's
 * Dirt (bottom-up), Moss (top-down), and Erosion texture pattern on a 2D canvas.
 */
export function renderSmartMaterialPreview(
  canvas: HTMLCanvasElement,
  cfg: Pick<
    SmartMaterialConfig,
    | 'activeBiome'
    | 'ecologyPreset'
    | 'dirtIntensity'
    | 'mossIntensity'
    | 'erosionIntensity'
    | 'pipelineStage'
  >,
  baseScaleHex: string,
  channel: PreviewChannel,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  const img = ctx.createImageData(w, h);
  const resolved = resolveSmartMaterialLayers(cfg, false);
  const { profile, dirtWeight, mossWeight, erosionWeight, roughness } = resolved;

  const baseRgb = hexToRgb(baseScaleHex);
  const dirtRgb = hexToRgb(profile.dirtHex);
  const dirtDarkRgb = hexToRgb(profile.dirtDarkHex);
  const mossRgb = hexToRgb(profile.mossHex);
  const mossHiRgb = hexToRgb(profile.mossHighlightHex);
  const eroEdgeRgb = hexToRgb(profile.erosionEdgeHex);
  const eroGrooveRgb = hexToRgb(profile.erosionGrooveHex);

  for (let py = 0; py < h; py++) {
    const v = py / Math.max(1, h - 1); // 0 = dorsal top, 1 = ground/ankle bottom
    for (let px = 0; px < w; px++) {
      const u = px / Math.max(1, w - 1);
      const idx = (py * w + px) * 4;

      const scaleN = fbm2D(u * 8.0, v * 8.0, 2.4, 2);
      let r = baseRgb.r * (0.88 + scaleN * 0.24);
      let g = baseRgb.g * (0.88 + scaleN * 0.24);
      let b = baseRgb.b * (0.88 + scaleN * 0.24);

      if (profile.id === 'obsidian_construct') {
        r = lerp(r, 42, 0.58);
        g = lerp(g, 54, 0.58);
        b = lerp(b, 68, 0.58);
      }

      let roughVal = roughness + (scaleN - 0.5) * 0.08;
      let bumpVal = 152 + (scaleN - 0.5) * 44;

      // 1. Erosion Layer
      if (erosionWeight > 0.01) {
        const ero = sampleErosionPattern(u * 1.4, v * 1.4, profile.erosionPattern, 9.1);
        const gAmt = Math.min(1, ero.groove * erosionWeight);
        const rAmt = Math.min(1, ero.ridge * erosionWeight * 0.8);
        if (gAmt > 0.02) {
          r = lerp(r, eroGrooveRgb.r, gAmt * 0.78);
          g = lerp(g, eroGrooveRgb.g, gAmt * 0.78);
          b = lerp(b, eroGrooveRgb.b, gAmt * 0.78);
          bumpVal -= gAmt * 96;
          roughVal = lerp(roughVal, Math.min(1, profile.erosionRoughness + 0.16), gAmt);
        }
        if (rAmt > 0.02) {
          r = lerp(r, eroEdgeRgb.r, rAmt * 0.72);
          g = lerp(g, eroEdgeRgb.g, rAmt * 0.72);
          b = lerp(b, eroEdgeRgb.b, rAmt * 0.72);
          bumpVal += rAmt * 42;
          roughVal = lerp(roughVal, Math.max(0.14, profile.erosionRoughness - 0.2), rAmt);
        }
      }

      // 2. Dirt / Silt / Ash Layer (rises from bottom v=1)
      if (dirtWeight > 0.01) {
        const dN = fbm2D(u * 5.2, v * 5.8, 31.7, 3);
        const grit = valueNoise2D(u * 15.0, v * 15.0, 53.1);
        const lowMask = Math.pow(v, 1.35);
        const dirtMask = Math.max(
          0,
          Math.min(1, (lowMask * 0.85 + dN * 0.48 - 0.34) * 1.7 * dirtWeight),
        );
        if (dirtMask > 0.02) {
          r = lerp(r, lerp(dirtDarkRgb.r, dirtRgb.r, grit), dirtMask * 0.88);
          g = lerp(g, lerp(dirtDarkRgb.g, dirtRgb.g, grit), dirtMask * 0.88);
          b = lerp(b, lerp(dirtDarkRgb.b, dirtRgb.b, grit), dirtMask * 0.88);
          roughVal = lerp(roughVal, profile.dirtRoughness, dirtMask * 0.9);
          bumpVal += (grit - 0.35) * 42 * dirtMask;
        }
      }

      // 3. Moss / Lichen / Algae Layer (grows from top dorsal v=0)
      if (mossWeight > 0.01) {
        const mN = fbm2D(u * 4.8, v * 4.8, 71.4, 3);
        const tuft = valueNoise2D(u * 13.0, v * 13.0, 97.2);
        const topMask = Math.pow(1 - v, 1.25);
        const mossMask = Math.max(
          0,
          Math.min(1, (topMask * 0.88 + mN * 0.52 - 0.42) * 1.85 * mossWeight),
        );
        if (mossMask > 0.02) {
          r = lerp(r, lerp(mossRgb.r, mossHiRgb.r, tuft), mossMask * 0.9);
          g = lerp(g, lerp(mossRgb.g, mossHiRgb.g, tuft), mossMask * 0.9);
          b = lerp(b, lerp(mossRgb.b, mossHiRgb.b, tuft), mossMask * 0.9);
          roughVal = lerp(roughVal, profile.mossRoughness, mossMask * 0.9);
          bumpVal += (18 + tuft * 34) * mossMask;
        }
      }

      if (channel === 'albedo') {
        img.data[idx] = clamp255(r);
        img.data[idx + 1] = clamp255(g);
        img.data[idx + 2] = clamp255(b);
      } else if (channel === 'bump') {
        const bv = clamp255(bumpVal);
        img.data[idx] = bv;
        img.data[idx + 1] = bv;
        img.data[idx + 2] = clamp255(bv * 1.06);
      } else {
        const rv = clamp255(Math.max(0.05, Math.min(1, roughVal)) * 255);
        img.data[idx] = rv;
        img.data[idx + 1] = rv;
        img.data[idx + 2] = rv;
      }
      img.data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
}
