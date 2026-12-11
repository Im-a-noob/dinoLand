import type {
  BiomeSmartId,
  DepthOfFieldConfig,
  EcologyPresetDefinition,
  EcologyPresetId,
  PhysicsIkConfig,
  SmartMaterialConfig,
  SpeciesId,
  VoxelOperatorPresetDefinition,
  VoxelOperatorPresetId,
} from './contracts';

export function createDefaultDepthOfFieldConfig(): DepthOfFieldConfig {
  return {
    enabled: true,
    autoFocus: true,
    focusDistance: 12.0,
    aperture: 0.00038,
    maxBlur: 0.009,
  };
}

export const ECOLOGY_PRESETS: Record<EcologyPresetId, EcologyPresetDefinition> = {
  volcanic_ridge: {
    id: 'volcanic_ridge',
    name: 'Volcanic Basalt',
    habitatTag: 'Basalt Ridge · Heavy Armor',
    rationale:
      'Thick osteoderm plating sheds volcanic heat; dark ash settles in foot crevices while scorched bronze edge-wear exposes dense bone ridges.',
    dustHex: '#433A36',
    wearHex: '#D8A26A',
    cavityHex: '#18110E',
    roughness: 0.72,
    metalness: 0.12,
    recommendedFor: ['trex', 'quetzalcoatlus'],
  },
  arid_dune: {
    id: 'arid_dune',
    name: 'Arid Dune',
    habitatTag: 'Sun-Baked Flats · Athletic Efficiency',
    rationale:
      'Stripped-back agile profile reduces desert heat retention; windblown ochre sand clings to lower limbs while sun-bleached scale peaks reflect glare.',
    dustHex: '#C7A26B',
    wearHex: '#EDE0C4',
    cavityHex: '#2E2115',
    roughness: 0.84,
    metalness: 0.03,
    recommendedFor: ['raptor', 'pteranodon'],
  },
  lagoon_silt: {
    id: 'lagoon_silt',
    name: 'Lagoon Silt',
    habitatTag: 'River Basin · Hydro-Dynamic Sheen',
    rationale:
      'Low-roughness wet hide cuts aquatic drag; dark estuarine silt coats belly and ankles while specular rim-wear highlights sail ribs.',
    dustHex: '#2C494B',
    wearHex: '#B6D4D0',
    cavityHex: '#102126',
    roughness: 0.36,
    metalness: 0.14,
    recommendedFor: ['spinosaurus', 'mosasaurus', 'plesiosaurus'],
  },
  highland_moss: {
    id: 'highland_moss',
    name: 'Highland Lichen',
    habitatTag: 'Mossy Bluffs · Armored Camouflage',
    rationale:
      'Overlapping VDM shield plating catches damp highland moss along upward-facing ridges and deep peat shadow in armor seams.',
    dustHex: '#4D6B43',
    wearHex: '#D9C9A6',
    cavityHex: '#182419',
    roughness: 0.76,
    metalness: 0.05,
    recommendedFor: ['triceratops', 'titanosaurus', 'stegosaurus', 'ankylosaurus', 'parasaurolophus'],
  },
  obsidian_construct: {
    id: 'obsidian_construct',
    name: 'Obsidian Construct',
    habitatTag: 'Artificial Relic · Cold Mechanical',
    rationale:
      'Purpose-built artificial predator featuring cold anisotropic steel-obsidian plating, sharp chamfered specular edges, and cryo-patina seams.',
    dustHex: '#566A7D',
    wearHex: '#CFE3F5',
    cavityHex: '#0C1219',
    roughness: 0.3,
    metalness: 0.64,
    recommendedFor: [
      'trex',
      'raptor',
      'triceratops',
      'spinosaurus',
      'titanosaurus',
      'stegosaurus',
      'ankylosaurus',
      'parasaurolophus',
      'pteranodon',
      'quetzalcoatlus',
      'mosasaurus',
      'plesiosaurus',
    ],
  },
};

export const ECOLOGY_PRESET_LIST: EcologyPresetDefinition[] = [
  ECOLOGY_PRESETS.volcanic_ridge,
  ECOLOGY_PRESETS.arid_dune,
  ECOLOGY_PRESETS.lagoon_silt,
  ECOLOGY_PRESETS.highland_moss,
  ECOLOGY_PRESETS.obsidian_construct,
];

export const SPECIES_DEFAULT_ECOLOGY: Record<SpeciesId, EcologyPresetId> = {
  trex: 'volcanic_ridge',
  raptor: 'arid_dune',
  triceratops: 'highland_moss',
  spinosaurus: 'lagoon_silt',
  pteranodon: 'arid_dune',
  quetzalcoatlus: 'volcanic_ridge',
  mosasaurus: 'lagoon_silt',
  plesiosaurus: 'lagoon_silt',
  titanosaurus: 'highland_moss',
  stegosaurus: 'highland_moss',
  ankylosaurus: 'volcanic_ridge',
  parasaurolophus: 'highland_moss',
};

export const SPECIES_DEFAULT_BIOME: Record<SpeciesId, BiomeSmartId> = {
  trex: 'basalt_ridge',
  raptor: 'golden_coast',
  triceratops: 'mossy_bluffs',
  spinosaurus: 'central_lagoon',
  pteranodon: 'golden_coast',
  quetzalcoatlus: 'basalt_ridge',
  mosasaurus: 'central_lagoon',
  plesiosaurus: 'central_lagoon',
  titanosaurus: 'fern_valley',
  stegosaurus: 'mossy_bluffs',
  ankylosaurus: 'basalt_ridge',
  parasaurolophus: 'fern_valley',
};

export const VOXEL_OPERATOR_PRESETS: Record<
  VoxelOperatorPresetId,
  VoxelOperatorPresetDefinition
> = {
  sculpted_3d: {
    id: 'sculpted_3d',
    name: 'Sculpted 3D Mesh + PBR Skin',
    tagline:
      'Code-built anatomical 3D meshes · 512px procedural scale, normal & roughness maps',
    surfaceMode: 'sculpted_3d',
    bevelAmount: 0,
    taubinSmooth: 0.75,
    terraceLock: 0,
    smoothNormals: 1.0,
    rimLightStrength: 0.56,
    outlineCrispness: 0.0,
  },
  smooth_skin: {
    id: 'smooth_skin',
    name: 'Smooth Voxel Skin',
    tagline:
      'Organic Surface Nets skin · 3D voxel-projected colors · triplanar reptilian scales',
    surfaceMode: 'smooth_skin',
    bevelAmount: 0,
    taubinSmooth: 0.68,
    terraceLock: 0.12,
    smoothNormals: 1.0,
    rimLightStrength: 0.56,
    outlineCrispness: 0.18,
  },
  pure_voxel: {
    id: 'pure_voxel',
    name: 'Pure Cubic Voxel',
    tagline: 'Crisp 1:1:1 voxel blocks · baked 3D corner AO · clean PBR lighting',
    surfaceMode: 'voxel',
    bevelAmount: 0,
    taubinSmooth: 0,
    terraceLock: 1,
    smoothNormals: 0,
    rimLightStrength: 0.38,
    outlineCrispness: 0.1,
  },
  diorama_bevel: {
    id: 'diorama_bevel',
    name: 'Beveled Voxel',
    tagline: 'Chamfered voxel cubes · velvety corner AO · sunlit rim',
    surfaceMode: 'voxel',
    bevelAmount: 0.48,
    taubinSmooth: 0.18,
    terraceLock: 0.85,
    smoothNormals: 0.42,
    rimLightStrength: 0.54,
    outlineCrispness: 0.12,
  },
  sculpted_terrace: {
    id: 'sculpted_terrace',
    name: 'Sculpted Terrace',
    tagline: 'Silky X-Z curves · crisp stepped voxel strata',
    surfaceMode: 'voxel',
    bevelAmount: 0.68,
    taubinSmooth: 0.72,
    terraceLock: 0.92,
    smoothNormals: 0.62,
    rimLightStrength: 0.65,
    outlineCrispness: 0.16,
  },
  organic_clay: {
    id: 'organic_clay',
    name: 'Organic Sculpt',
    tagline: 'Full 3D Taubin relaxation · smooth anatomical figurine',
    surfaceMode: 'voxel',
    bevelAmount: 0.36,
    taubinSmooth: 0.88,
    terraceLock: 0.12,
    smoothNormals: 0.9,
    rimLightStrength: 0.76,
    outlineCrispness: 0.06,
  },
  crystal_facet: {
    id: 'crystal_facet',
    name: 'Crystal Facet',
    tagline: 'Wide 45° gem-cut chamfers · razor planar reflections',
    surfaceMode: 'voxel',
    bevelAmount: 0.86,
    taubinSmooth: 0.16,
    terraceLock: 0.65,
    smoothNormals: 0.14,
    rimLightStrength: 0.84,
    outlineCrispness: 0.14,
  },
  retro_pixel: {
    id: 'retro_pixel',
    name: 'Outlined Voxel',
    tagline: 'Sharp 90° voxel cubes · bold comic ink edge outlines',
    surfaceMode: 'voxel',
    bevelAmount: 0,
    taubinSmooth: 0,
    terraceLock: 1,
    smoothNormals: 0,
    rimLightStrength: 0.18,
    outlineCrispness: 1,
  },
};

export const VOXEL_OPERATOR_PRESET_LIST: VoxelOperatorPresetDefinition[] = [
  VOXEL_OPERATOR_PRESETS.sculpted_3d,
  VOXEL_OPERATOR_PRESETS.pure_voxel,
  VOXEL_OPERATOR_PRESETS.diorama_bevel,
  VOXEL_OPERATOR_PRESETS.smooth_skin,
  VOXEL_OPERATOR_PRESETS.sculpted_terrace,
  VOXEL_OPERATOR_PRESETS.organic_clay,
  VOXEL_OPERATOR_PRESETS.crystal_facet,
  VOXEL_OPERATOR_PRESETS.retro_pixel,
];

export const CURRENT_VOXEL_MODEL_VERSION = 4;

export function createDefaultSmartMaterial(
  species: SpeciesId = 'trex',
): SmartMaterialConfig {
  const op = VOXEL_OPERATOR_PRESETS.sculpted_3d;
  return {
    pipelineStage: 'final',
    inspectMode: 'final',
    ecologyPreset: SPECIES_DEFAULT_ECOLOGY[species],
    autoBiomeSync: true,
    activeBiome: SPECIES_DEFAULT_BIOME[species],
    strategicSubtraction: true,
    vdmPlating: true,
    slashErosion: true,
    surfaceMode: op.surfaceMode,
    voxelPreset: op.id,
    voxelModelVersion: CURRENT_VOXEL_MODEL_VERSION,
    bevelAmount: op.bevelAmount,
    taubinSmooth: op.taubinSmooth,
    terraceLock: op.terraceLock,
    smoothNormals: op.smoothNormals,
    rimLightStrength: op.rimLightStrength,
    outlineCrispness: op.outlineCrispness,
    dirtIntensity: 0.52,
    mossIntensity: 0.44,
    erosionIntensity: 0.54,
    wearIntensity: 0.58,
    dustIntensity: 0.52,
    aoStrength: 0.82,
    muscleSimIntensity: 0.85,
    showSkeleton: false,
  };
}

export function createDefaultPhysicsIkConfig(): PhysicsIkConfig {
  return {
    ikEnabled: true,
    footIkWeight: 0.92,
    slopeAlignmentWeight: 0.85,
    stepHeight: 0.45,
    lookAtEnabled: true,
    lookAtWeight: 0.82,
    tailIkEnabled: true,
    tailStiffness: 18,
    tailDamping: 3.5,
    combatIkWeight: 0.85,

    wuxiaCombatEnabled: true,
    martialKickIkWeight: 1.0,
    qinggongSlowMoEnabled: true,
    qiImpulseScale: 1.35,

    gravity: 26,
    timeScale: 1.0,
    paused: false,
    groundFriction: 7.5,
    slopeSlideStrength: 0.8,
    knockbackScale: 1.0,
    restitution: 0.36,
    waterBuoyancy: 1.15,
    waterDrag: 2.2,
    ragdollEnabled: true,
    ragdollStiffness: 0.78,

    gizmoFootTargets: false,
    gizmoIkChains: false,
    gizmoTailAndLookAt: false,
    gizmoForceVectors: false,
    gizmoColliders: false,
  };
}
