import * as THREE from 'three';
import { SKIN_CATALOG, SPECIES_CATALOG, SPECIES_LIST, SpeciesId } from '../types';
import { AnatomyTuningParams } from '../model/anatomyTuning';
import { BOTANICAL_AND_LITHIC_TARGETS } from './botanicalTargets';
import {
  InspectorTarget,
  InspectorTargetCategory,
  SplineControlPoint,
} from './types';

/**
 * Generates all 8 Dinosaur Fauna InspectorTargets + 4 Prehistoric Flora, Lithic & Architecture Targets
 * (12 total targets with multiple variants).
 */
const DINO_TARGETS: InspectorTarget[] = SPECIES_LIST.map((def) => ({
  id: def.id,
  name: `${def.name} (${def.domain.toUpperCase()})`,
  category: 'Fauna' as InspectorTargetCategory,
  description: `Procedural multi-contour lofted dinosaur rig with ${def.domain} locomotion and articulated skeletal joints.`,
  isDinoSpecies: true,
  speciesId: def.id,
  variants: SKIN_CATALOG.map((s) => ({
    id: s.id,
    name: s.name,
    swatch: s.primary,
  })),
  canonicalScaleRange:
    def.domain === 'sky'
      ? [2.2, 8.8]
      : def.domain === 'aquatic'
        ? [3.0, 9.5]
        : [2.2, 8.2],
  defaultBlueprintId: `${def.id}_side`,
}));

export { BOTANICAL_AND_LITHIC_TARGETS };

export const ALL_INSPECTOR_TARGETS: InspectorTarget[] = [
  ...DINO_TARGETS,
  ...BOTANICAL_AND_LITHIC_TARGETS,
];

export const INSPECTOR_TARGET_MAP: Record<string, InspectorTarget> =
  Object.fromEntries(ALL_INSPECTOR_TARGETS.map((t) => [t.id, t]));

export function getInspectorTarget(id?: string | null): InspectorTarget {
  if (id && INSPECTOR_TARGET_MAP[id]) {
    return INSPECTOR_TARGET_MAP[id];
  }
  return INSPECTOR_TARGET_MAP.trex ?? ALL_INSPECTOR_TARGETS[0];
}

export const getInspectorTargetById = getInspectorTarget;

/**
 * Maps a DinosaurRig's AnatomyTuningParams to the 9 standardized 3D SplineControlPoints
 * (matching REALTIME_3D_REFERENCE_BRIDGE.md color-coded schema:
 *  Blue = width, Green = height, Amber = camber, Rose = dorsal_crest, Purple = anal_crest)
 */
export function buildDinoSplineControlPoints(
  species: SpeciesId,
  tuning: AnatomyTuningParams,
  boundsBox: THREE.Box3,
): SplineControlPoint[] {
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  if (!boundsBox.isEmpty()) {
    boundsBox.getSize(size);
    boundsBox.getCenter(center);
  } else {
    size.set(2.0, 2.4, 4.5);
    center.set(0, 1.2, 0);
  }

  const minZ = center.z - size.z * 0.45;
  const maxZ = center.z + size.z * 0.45;
  const topY = center.y + size.y * 0.42;
  const midY = center.y;
  const botY = Math.max(0.15, center.y - size.y * 0.35);
  const flankX = Math.max(0.35, size.x * 0.45);

  const zAt = (t: number) => THREE.MathUtils.lerp(maxZ, minZ, t); // t=0 snout (+Z), t=1 tail tip (-Z)

  return [
    {
      id: 'height_1',
      name: 'Snout & Rostrum Extension (t=0.05)',
      category: 'height',
      t: 0.05,
      value: tuning.snoutLength,
      min: 0.75,
      max: 1.35,
      step: 0.02,
      worldPos: new THREE.Vector3(0, midY + size.y * 0.14, zAt(0.04)),
    },
    {
      id: 'height_2',
      name: 'Cranium & Head Volume (t=0.14)',
      category: 'height',
      t: 0.14,
      value: tuning.headScale,
      min: 0.75,
      max: 1.35,
      step: 0.02,
      worldPos: new THREE.Vector3(0, topY * 0.94, zAt(0.14)),
    },
    {
      id: 'anal_crest_3',
      name: 'Mandible & Jaw Adductor Depth (t=0.18)',
      category: 'anal_crest',
      t: 0.18,
      value: tuning.jawDepth,
      min: 0.75,
      max: 1.35,
      step: 0.02,
      worldPos: new THREE.Vector3(0, midY - size.y * 0.08, zAt(0.18)),
    },
    {
      id: 'dorsal_crest_4',
      name: 'Fangs, Horns & Keratin Claws (t=0.22)',
      category: 'dorsal_crest',
      t: 0.22,
      value: tuning.clawToothScale,
      min: 0.7,
      max: 1.5,
      step: 0.02,
      worldPos: new THREE.Vector3(flankX * 0.55, midY + size.y * 0.05, zAt(0.1)),
    },
    {
      id: 'width_5',
      name: 'Ribcage & Torso Muscle Bulk (t=0.45)',
      category: 'width',
      t: 0.45,
      value: tuning.muscleBulk,
      min: 0.75,
      max: 1.35,
      step: 0.02,
      worldPos: new THREE.Vector3(flankX, midY + size.y * 0.04, zAt(0.45)),
    },
    {
      id: 'dorsal_crest_6',
      name: `Signature Crest / Sail / Wing (${SPECIES_CATALOG[species].name.split(' ')[0]} t=0.50)`,
      category: 'dorsal_crest',
      t: 0.5,
      value: tuning.featureScale,
      min: 0.65,
      max: 1.45,
      step: 0.02,
      worldPos: new THREE.Vector3(0, topY * 1.02, zAt(0.48)),
    },
    {
      id: 'camber_7',
      name: 'Dorsal Spine Keel & Osteoderms (t=0.58)',
      category: 'camber',
      t: 0.58,
      value: tuning.dorsalRidge,
      min: 0.0,
      max: 1.6,
      step: 0.05,
      worldPos: new THREE.Vector3(0, topY * 0.88, zAt(0.6)),
    },
    {
      id: 'width_8',
      name: 'Thigh & Hindlimb Mass (t=0.64)',
      category: 'width',
      t: 0.64,
      value: tuning.limbBulk,
      min: 0.8,
      max: 1.25,
      step: 0.02,
      worldPos: new THREE.Vector3(flankX * 0.92, botY + size.y * 0.18, zAt(0.56)),
    },
    {
      id: 'camber_9',
      name: 'Caudal Tail Extension & Taper (t=0.92)',
      category: 'camber',
      t: 0.92,
      value: tuning.tailLength,
      min: 0.75,
      max: 1.35,
      step: 0.02,
      worldPos: new THREE.Vector3(0, midY + size.y * 0.02, zAt(0.92)),
    },
  ];
}

export function applySplinePointToDinoTuning(
  tuning: AnatomyTuningParams,
  pointId: string,
  value: number,
): AnatomyTuningParams | null {
  const next = { ...tuning };
  switch (pointId) {
    case 'height_1':
      next.snoutLength = Math.max(0.75, Math.min(1.35, value));
      return next;
    case 'height_2':
      next.headScale = Math.max(0.75, Math.min(1.35, value));
      return next;
    case 'anal_crest_3':
      next.jawDepth = Math.max(0.75, Math.min(1.35, value));
      return next;
    case 'dorsal_crest_4':
      next.clawToothScale = Math.max(0.7, Math.min(1.5, value));
      return next;
    case 'width_5':
    case 'height_6':
    case 'height_7':
      next.muscleBulk = Math.max(0.75, Math.min(1.35, value));
      return next;
    case 'dorsal_crest_6':
      next.featureScale = Math.max(0.65, Math.min(1.45, value));
      return next;
    case 'camber_7':
      next.dorsalRidge = Math.max(0.0, Math.min(1.6, value));
      return next;
    case 'width_8':
      next.limbBulk = Math.max(0.8, Math.min(1.25, value));
      return next;
    case 'camber_9':
    case 'width_11':
    case 'width_12':
    case 'height_11':
    case 'height_12':
      next.tailLength = Math.max(0.75, Math.min(1.35, value));
      return next;
    default:
      return null;
  }
}
