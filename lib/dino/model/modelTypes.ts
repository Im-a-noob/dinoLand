import * as THREE from 'three';
import {
  PipelineStageId,
  SmartMaterialConfig,
  SpeciesId,
} from '../types';
import {
  DEFAULT_VOXEL_OPERATORS,
  getVoxelOperatorKey,
  smartConfigToVoxelOperators,
  SpriteStackPartBinding,
  VoxelOperatorOptions,
} from '../spriteStack';

export const BONE_IDX = {
  ROOT: 0,
  CHEST: 1,
  NECK: 2,
  HEAD: 3,
  JAW: 4,
  TAIL_BASE: 5,
  TAIL_MID: 6,
  TAIL_TIP: 7,
  LEG_L: 8,
  LEG_KNEE_L: 9,
  LEG_R: 10,
  LEG_KNEE_R: 11,
  FRONT_L: 12,
  FRONT_KNEE_L: 13,
  FRONT_R: 14,
  FRONT_KNEE_R: 15,
} as const;

export interface UnifiedSpeciesGeometryBuild {
  skinGeo: THREE.BufferGeometry;
  boneGeo: THREE.BufferGeometry | null;
  membraneGeo: THREE.BufferGeometry | null;
  eyeGeo: THREE.BufferGeometry | null;
  mouthGeo: THREE.BufferGeometry | null;
}

export interface SpeciesSkeletonSpec {
  baseBodyY: number;
  quadruped: boolean;
  bodyPivotPos: [number, number, number];
  headPivotPos: [number, number, number];
  jawPivotPos: [number, number, number];
  tailPivotPos: [number, number, number];
  tailTipPivotPos: [number, number, number];
  chestPos?: [number, number, number];
  neckPos?: [number, number, number];
  headBonePos?: [number, number, number];
  tailMidPos?: [number, number, number];
  tailTipLocalPos?: [number, number, number];
  legLPos: [number, number, number];
  legKneeLPos: [number, number, number];
  legRPos: [number, number, number];
  legKneeRPos: [number, number, number];
  frontLegLPos?: [number, number, number];
  frontLegKneeLPos?: [number, number, number];
  frontLegRPos?: [number, number, number];
  frontLegKneeRPos?: [number, number, number];
  armLPos?: [number, number, number];
  armRPos?: [number, number, number];
  ikMetrics: RigIkMetrics;
}

export interface SculptOptions {
  stage: PipelineStageId;
  vdmPlating: boolean;
  slashErosion: boolean;
  strategicSubtraction: boolean;
  voxelOps: VoxelOperatorOptions;
}

export const DEFAULT_SCULPT: SculptOptions = {
  stage: 'final',
  vdmPlating: true,
  slashErosion: true,
  strategicSubtraction: true,
  voxelOps: DEFAULT_VOXEL_OPERATORS,
};

export function smartConfigToSculptOptions(
  cfg?: SmartMaterialConfig,
): SculptOptions {
  if (!cfg) return DEFAULT_SCULPT;
  return {
    stage: cfg.pipelineStage,
    vdmPlating: cfg.pipelineStage !== 'blockout' && cfg.vdmPlating,
    slashErosion: cfg.pipelineStage !== 'blockout' && cfg.slashErosion,
    strategicSubtraction:
      cfg.pipelineStage !== 'blockout' && cfg.strategicSubtraction,
    voxelOps: smartConfigToVoxelOperators(cfg),
  };
}

export function getSculptKey(opts: SculptOptions): string {
  return `${opts.stage}_v${opts.vdmPlating ? 1 : 0}_s${opts.slashErosion ? 1 : 0}_sub${opts.strategicSubtraction ? 1 : 0}_${getVoxelOperatorKey(opts.voxelOps)}`;
}

export interface BioMechState {
  lastTime: number;
  gaitPhase: number;
  neckLag: number;
  neckVel: number;
  tailLag: number;
  tailVel: number;
  impactSquash: number;
  impactVel: number;
  wasAirborne: boolean;
}

export interface RigIkMetrics {
  upperLegLen: number;
  lowerLegLen: number;
  kneeOffsetY: number;
  kneeOffsetZ: number;
  kneeBendSign: 1 | -1; // +1 = knee bends forward (+Z, bipedal/hind), -1 = elbow bends backward (-Z, front quadruped)
  tailBaseLen: number;
  tailTipLen: number;
  headLength: number;
  hipWidth: number;
  bodyMass: number;
  buoyancyFactor: number;
}

export interface ProceduralPartBinding {
  partKey: string;
  instanceId: string;
  label: string;
  side: 'center' | 'left' | 'right';
  partGroup: THREE.Group;
  pivotGroup: THREE.Group;
  explodeDir: [number, number, number];
  vertexCount: number;
  triangleCount: number;
  extentX: number;
  extentY: number;
  extentZ: number;
  skinMesh?: THREE.Mesh;
  boneMesh?: THREE.Mesh;
  membraneMesh?: THREE.Mesh;
  eyeMesh?: THREE.Mesh;
  mouthMesh?: THREE.Mesh;
}

export interface DinoSoftBodyState {
  bellyJiggle: number;
  bellyVel: number;
  breathPhase: number;
  throatExpand: number;
  muscleFlexL: number;
  muscleFlexR: number;
  inertialLagX: number;
  inertialLagY: number;
  lastBodyY: number;
  lastBodyVelY: number;
}

export interface DinoRigBones {
  root: THREE.Bone;
  chest: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  jaw: THREE.Bone;
  tailBase: THREE.Bone;
  tailMid: THREE.Bone;
  tailTip: THREE.Bone;
  legL: THREE.Bone;
  legKneeL: THREE.Bone;
  legR: THREE.Bone;
  legKneeR: THREE.Bone;
  frontL: THREE.Bone;
  frontKneeL: THREE.Bone;
  frontR: THREE.Bone;
  frontKneeR: THREE.Bone;
}

export interface DinosaurRig {
  species: SpeciesId;
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headPivot: THREE.Group;
  jawPivot: THREE.Group;
  tailPivot: THREE.Group;
  tailTipPivot: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  legKneeL: THREE.Group;
  legKneeR: THREE.Group;
  frontLegL?: THREE.Group;
  frontLegR?: THREE.Group;
  frontLegKneeL?: THREE.Group;
  frontLegKneeR?: THREE.Group;
  armL?: THREE.Group;
  armR?: THREE.Group;
  contactShadow: THREE.Mesh;
  bindings: SpriteStackPartBinding[];
  proceduralBindings: ProceduralPartBinding[];
  skeletonGroups: THREE.Group[];
  skeletalJointCount: number;
  biomech: BioMechState;
  ikMetrics: RigIkMetrics;
  quadruped: boolean;
  baseBodyY: number;
  lodState: 'high' | 'low';
  shadowState: boolean;
  skinnedBody?: THREE.SkinnedMesh;
  skinnedMembrane?: THREE.SkinnedMesh;
  skeleton?: THREE.Skeleton;
  bones?: DinoRigBones;
  softBodyState?: DinoSoftBodyState;
  syncSkeletonPose?: () => void;
  syncSkeletonAndSoftBody?: (
    dt: number,
    elapsed: number,
    intensity?: number,
  ) => void;
  dispose: () => void;
}

export const compiledSpeciesSet = new Set<SpeciesId>();

export function getCompiledSpeciesList(): SpeciesId[] {
  return Array.from(compiledSpeciesSet);
}

let sharedContactShadowTex: THREE.Texture | null = null;
let sharedContactShadowMat: THREE.MeshBasicMaterial | null = null;

function getFallbackContactShadowTexture(): THREE.Texture {
  if (sharedContactShadowTex) return sharedContactShadowTex;
  const size = 64;
  if (typeof document === 'undefined') {
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x - size / 2) / (size * 0.5);
        const dy = (y - size / 2) / (size * 0.5);
        const r = Math.min(1, Math.hypot(dx, dy));
        const a = Math.round((1 - r) * (1 - r) * 132);
        const idx = (y * size + x) * 4;
        data[idx] = 12;
        data[idx + 1] = 18;
        data[idx + 2] = 14;
        data[idx + 3] = a;
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    sharedContactShadowTex = tex;
    return tex;
  }
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(12, 18, 14, 0.52)');
  grad.addColorStop(0.6, 'rgba(12, 18, 14, 0.24)');
  grad.addColorStop(1, 'rgba(12, 18, 14, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedContactShadowTex = tex;
  return tex;
}

export function getSharedContactShadowMaterial(): THREE.MeshBasicMaterial {
  if (!sharedContactShadowMat) {
    sharedContactShadowMat = new THREE.MeshBasicMaterial({
      map: sharedContactShadowTex ?? getFallbackContactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.56,
    });
  }
  return sharedContactShadowMat;
}

export function setSharedContactShadowTexture(tex: THREE.CanvasTexture): void {
  sharedContactShadowTex = tex;
  if (sharedContactShadowMat) {
    sharedContactShadowMat.map = tex;
    sharedContactShadowMat.needsUpdate = true;
  }
}

export function setRigLod(
  rig: DinosaurRig,
  lod: 'high' | 'low',
  castShadow: boolean,
  inWater = false,
): void {
  if (rig.lodState !== lod) {
    rig.lodState = lod;
    const isHigh = lod === 'high';
    rig.jawPivot.visible = isHigh;
    if (rig.armL) rig.armL.visible = isHigh;
    if (rig.armR) rig.armR.visible = isHigh;
  }
  rig.contactShadow.visible = lod === 'high' && !inWater;
  if (rig.shadowState !== castShadow) {
    rig.shadowState = castShadow;
    for (let i = 0; i < rig.bindings.length; i++) {
      const m = rig.bindings[i].mesh;
      m.castShadow = castShadow;
      m.receiveShadow = castShadow;
    }
    for (let i = 0; i < rig.proceduralBindings.length; i++) {
      const pb = rig.proceduralBindings[i];
      if (pb.skinMesh) {
        pb.skinMesh.castShadow = castShadow;
        pb.skinMesh.receiveShadow = castShadow;
      }
      if (pb.boneMesh) {
        pb.boneMesh.castShadow = castShadow;
        pb.boneMesh.receiveShadow = castShadow;
      }
      if (pb.membraneMesh) {
        pb.membraneMesh.castShadow = castShadow;
        pb.membraneMesh.receiveShadow = castShadow;
      }
    }
  }
}

