import * as THREE from 'three';
import type { SpeciesId } from '../types';
import type { AnatomyTuningParams } from './anatomyTuning';
import type { SpeciesSkeletonSpec } from './modelTypes';

export interface ScultaWorldBones {
  root: [number, number, number];
  chest: [number, number, number];
  neck: [number, number, number];
  head: [number, number, number];
  headEnd: [number, number, number];
  jaw: [number, number, number];
  tailBase: [number, number, number];
  tailMid: [number, number, number];
  tailTip: [number, number, number];
  legL: [number, number, number];
  legKneeL: [number, number, number];
  legFootL: [number, number, number];
  frontL: [number, number, number];
  frontKneeL: [number, number, number];
  frontFootL: [number, number, number];
}

export interface ScultaSpeciesSkeletonMeta {
  id: SpeciesId;
  domain: 'land' | 'sky' | 'aquatic';
  quadruped: boolean;
  bodyMass: number;
  buoyancyFactor: number;
  hipWidth: number;
  headLength: number;
  /** Minimum |X| threshold for hind/fore limb capsule assignment */
  limbSplitX: number;
  /** Reference world-space 16-bone landmarks matching the .sculta model coordinates */
  bonesWorld: ScultaWorldBones;
}

export const SCULTA_SPECIES_SKELETONS: Record<SpeciesId, ScultaSpeciesSkeletonMeta> = {
  trex: {
    id: 'trex',
    domain: 'land',
    quadruped: false,
    bodyMass: 1.38,
    buoyancyFactor: 0.72,
    hipWidth: 0.92,
    headLength: 1.14,
    limbSplitX: 0.20,
    bonesWorld: {
      root: [0, 1.50, 0],
      chest: [0, 1.58, 0.45],
      neck: [0, 1.98, 1.24],
      head: [0, 2.24, 1.56],
      headEnd: [0, 2.14, 2.68],
      jaw: [0, 2.02, 1.56],
      tailBase: [0, 1.44, -0.60],
      tailMid: [0, 1.18, -1.75],
      tailTip: [0, 0.90, -2.72],
      legL: [0.38, 1.54, -0.08],
      legKneeL: [0.45, 0.96, 0.40],
      legFootL: [0.44, 0.08, 0.24],
      frontL: [0.32, 1.56, 0.86],
      frontKneeL: [0.37, 1.32, 0.74],
      frontFootL: [0.35, 1.16, 1.04],
    },
  },
  raptor: {
    id: 'raptor',
    domain: 'land',
    quadruped: false,
    bodyMass: 0.85,
    buoyancyFactor: 0.78,
    hipWidth: 0.62,
    headLength: 0.82,
    limbSplitX: 0.14,
    bonesWorld: {
      root: [0, 1.04, 0],
      chest: [0, 0.98, 0.32],
      neck: [0, 1.26, 0.96],
      head: [0, 1.50, 1.22],
      headEnd: [0, 1.43, 2.04],
      jaw: [0, 1.355, 1.24],
      tailBase: [0, 1.12, -0.50],
      tailMid: [0, 1.46, -1.35],
      tailTip: [0, 1.88, -2.06],
      legL: [0.24, 1.04, -0.10],
      legKneeL: [0.30, 0.60, 0.34],
      legFootL: [0.29, 0.06, 0.22],
      frontL: [0.20, 0.98, 0.60],
      frontKneeL: [0.24, 0.74, 0.42],
      frontFootL: [0.23, 0.62, 0.78],
    },
  },
  spinosaurus: {
    id: 'spinosaurus',
    domain: 'land',
    quadruped: false,
    bodyMass: 1.44,
    buoyancyFactor: 1.08,
    hipWidth: 0.86,
    headLength: 1.24,
    limbSplitX: 0.18,
    bonesWorld: {
      root: [0, 1.54, 0],
      chest: [0, 1.58, 0.45],
      neck: [0, 2.04, 1.36],
      head: [0, 2.18, 1.66],
      headEnd: [0, 2.08, 2.84],
      jaw: [0, 2.00, 1.62],
      tailBase: [0, 1.52, -0.70],
      tailMid: [0, 1.42, -2.05],
      tailTip: [0, 1.38, -3.18],
      legL: [0.34, 1.56, -0.12],
      legKneeL: [0.41, 0.96, 0.24],
      legFootL: [0.40, 0.08, 0.14],
      frontL: [0.30, 1.52, 0.82],
      frontKneeL: [0.37, 1.14, 0.66],
      frontFootL: [0.35, 0.86, 1.10],
    },
  },
  triceratops: {
    id: 'triceratops',
    domain: 'land',
    quadruped: true,
    bodyMass: 1.55,
    buoyancyFactor: 0.62,
    hipWidth: 0.96,
    headLength: 0.82,
    limbSplitX: 0.22,
    bonesWorld: {
      root: [0, 1.10, 0],
      chest: [0, 1.08, 0.55],
      neck: [0, 1.04, 1.12],
      head: [0, 1.12, 1.48],
      headEnd: [0, 1.02, 2.24],
      jaw: [0, 0.94, 1.54],
      tailBase: [0, 0.98, -0.65],
      tailMid: [0, 0.68, -1.45],
      tailTip: [0, 0.72, -2.20],
      legL: [0.38, 1.12, -0.45],
      legKneeL: [0.46, 0.68, -0.18],
      legFootL: [0.45, 0.08, -0.34],
      frontL: [0.38, 1.04, 0.78],
      frontKneeL: [0.46, 0.58, 0.66],
      frontFootL: [0.44, 0.08, 0.82],
    },
  },
  stegosaurus: {
    id: 'stegosaurus',
    domain: 'land',
    quadruped: true,
    bodyMass: 1.48,
    buoyancyFactor: 0.62,
    hipWidth: 0.78,
    headLength: 0.54,
    limbSplitX: 0.16,
    bonesWorld: {
      root: [0, 1.14, 0],
      chest: [0, 1.02, 0.48],
      neck: [0, 0.76, 1.26],
      head: [0, 0.72, 1.64],
      headEnd: [0, 0.64, 2.18],
      jaw: [0, 0.59, 1.62],
      tailBase: [0, 0.98, -0.60],
      tailMid: [0, 0.64, -1.50],
      tailTip: [0, 0.74, -2.28],
      legL: [0.30, 1.12, -0.22],
      legKneeL: [0.36, 0.64, -0.04],
      legFootL: [0.36, 0.07, -0.12],
      frontL: [0.27, 0.86, 0.78],
      frontKneeL: [0.34, 0.48, 0.68],
      frontFootL: [0.32, 0.06, 0.80],
    },
  },
  ankylosaurus: {
    id: 'ankylosaurus',
    domain: 'land',
    quadruped: true,
    bodyMass: 1.66,
    buoyancyFactor: 0.58,
    hipWidth: 1.06,
    headLength: 0.64,
    limbSplitX: 0.26,
    bonesWorld: {
      root: [0, 1.00, 0],
      chest: [0, 0.98, 0.56],
      neck: [0, 0.92, 1.14],
      head: [0, 0.90, 1.56],
      headEnd: [0, 0.82, 2.16],
      jaw: [0, 0.77, 1.52],
      tailBase: [0, 0.92, -0.60],
      tailMid: [0, 0.76, -1.35],
      tailTip: [0, 0.68, -2.18],
      legL: [0.48, 0.86, -0.34],
      legKneeL: [0.56, 0.48, -0.16],
      legFootL: [0.54, 0.07, -0.28],
      frontL: [0.44, 0.80, 0.80],
      frontKneeL: [0.52, 0.42, 0.68],
      frontFootL: [0.50, 0.07, 0.84],
    },
  },
  titanosaurus: {
    id: 'titanosaurus',
    domain: 'land',
    quadruped: true,
    bodyMass: 2.1,
    buoyancyFactor: 0.68,
    hipWidth: 0.90,
    headLength: 0.62,
    limbSplitX: 0.20,
    bonesWorld: {
      root: [0, 1.38, 0],
      chest: [0, 1.34, 0.76],
      neck: [0, 1.62, 2.05],
      head: [0, 2.16, 3.04],
      headEnd: [0, 2.12, 3.66],
      jaw: [0, 2.06, 3.06],
      tailBase: [0, 1.12, -0.75],
      tailMid: [0, 0.48, -2.10],
      tailTip: [0, 0.72, -3.45],
      legL: [0.34, 1.28, -0.34],
      legKneeL: [0.40, 0.68, -0.14],
      legFootL: [0.39, 0.10, -0.20],
      frontL: [0.32, 1.18, 0.82],
      frontKneeL: [0.38, 0.62, 0.74],
      frontFootL: [0.37, 0.10, 0.82],
    },
  },
  parasaurolophus: {
    id: 'parasaurolophus',
    domain: 'land',
    quadruped: false,
    bodyMass: 1.1,
    buoyancyFactor: 0.76,
    hipWidth: 0.62,
    headLength: 0.68,
    limbSplitX: 0.14,
    bonesWorld: {
      root: [0, 1.14, 0],
      chest: [0, 1.12, 0.42],
      neck: [0, 1.54, 1.06],
      head: [0, 1.92, 1.56],
      headEnd: [0, 1.82, 2.20],
      jaw: [0, 1.74, 1.54],
      tailBase: [0, 1.24, -0.50],
      tailMid: [0, 1.62, -1.45],
      tailTip: [0, 2.12, -2.25],
      legL: [0.22, 1.14, -0.14],
      legKneeL: [0.28, 0.72, 0.12],
      legFootL: [0.28, 0.06, 0.10],
      frontL: [0.22, 1.06, 0.70],
      frontKneeL: [0.26, 0.76, 0.58],
      frontFootL: [0.24, 0.56, 0.84],
    },
  },
  pteranodon: {
    id: 'pteranodon',
    domain: 'sky',
    quadruped: true,
    bodyMass: 0.68,
    buoyancyFactor: 1.12,
    hipWidth: 0.48,
    headLength: 1.25,
    limbSplitX: 0.14,
    bonesWorld: {
      root: [0, 1.38, 0],
      chest: [0, 1.42, 0.28],
      neck: [0, 1.54, 0.56],
      head: [0, 1.64, 0.76],
      headEnd: [0, 1.62, 1.82],
      jaw: [0, 1.56, 0.82],
      tailBase: [0, 1.36, -0.44],
      tailMid: [0, 1.36, -0.68],
      tailTip: [0, 1.36, -0.92],
      legL: [0.18, 1.30, -0.38],
      legKneeL: [0.20, 1.14, -0.66],
      legFootL: [0.20, 1.02, -0.92],
      frontL: [0.28, 1.44, 0.36],
      frontKneeL: [0.95, 1.44, 0.44],
      frontFootL: [1.88, 1.42, 0.06],
    },
  },
  quetzalcoatlus: {
    id: 'quetzalcoatlus',
    domain: 'sky',
    quadruped: true,
    bodyMass: 0.92,
    buoyancyFactor: 1.12,
    hipWidth: 0.54,
    headLength: 1.65,
    limbSplitX: 0.16,
    bonesWorld: {
      root: [0, 1.54, 0],
      chest: [0, 1.58, 0.32],
      neck: [0, 1.76, 0.92],
      head: [0, 1.94, 1.42],
      headEnd: [0, 1.92, 2.86],
      jaw: [0, 1.86, 1.48],
      tailBase: [0, 1.52, -0.48],
      tailMid: [0, 1.52, -0.74],
      tailTip: [0, 1.52, -0.98],
      legL: [0.20, 1.46, -0.42],
      legKneeL: [0.22, 1.26, -0.74],
      legFootL: [0.22, 1.12, -1.04],
      frontL: [0.32, 1.60, 0.42],
      frontKneeL: [1.26, 1.60, 0.50],
      frontFootL: [2.52, 1.58, 0.08],
    },
  },
  mosasaurus: {
    id: 'mosasaurus',
    domain: 'aquatic',
    quadruped: true,
    bodyMass: 1.48,
    buoyancyFactor: 1.28,
    hipWidth: 0.96,
    headLength: 1.38,
    limbSplitX: 0.22,
    bonesWorld: {
      root: [0, 0.84, 0],
      chest: [0, 0.84, 0.56],
      neck: [0, 0.84, 1.04],
      head: [0, 0.84, 1.32],
      headEnd: [0, 0.80, 2.66],
      jaw: [0, 0.72, 1.38],
      tailBase: [0, 0.84, -0.82],
      tailMid: [0, 0.84, -1.95],
      tailTip: [0, 0.86, -3.28],
      legL: [0.38, 0.70, -0.52],
      legKneeL: [0.68, 0.62, -0.68],
      legFootL: [0.92, 0.56, -0.84],
      frontL: [0.46, 0.70, 0.58],
      frontKneeL: [0.84, 0.60, 0.36],
      frontFootL: [1.14, 0.52, 0.14],
    },
  },
  plesiosaurus: {
    id: 'plesiosaurus',
    domain: 'aquatic',
    quadruped: true,
    bodyMass: 1.15,
    buoyancyFactor: 1.25,
    hipWidth: 1.04,
    headLength: 0.64,
    limbSplitX: 0.22,
    bonesWorld: {
      root: [0, 1.12, 0],
      chest: [0, 1.14, 0.44],
      neck: [0, 1.48, 1.38],
      head: [0, 1.84, 2.26],
      headEnd: [0, 1.80, 2.88],
      jaw: [0, 1.76, 2.30],
      tailBase: [0, 1.10, -0.68],
      tailMid: [0, 1.08, -1.42],
      tailTip: [0, 1.08, -2.14],
      legL: [0.42, 0.96, -0.44],
      legKneeL: [0.82, 0.86, -0.62],
      legFootL: [1.16, 0.78, -0.78],
      frontL: [0.46, 0.96, 0.48],
      frontKneeL: [0.92, 0.84, 0.28],
      frontFootL: [1.34, 0.74, 0.08],
    },
  },
};

export function getScultaSpeciesSkeletonSpec(
  species: SpeciesId,
  tuning: AnatomyTuningParams,
): SpeciesSkeletonSpec {
  const meta = SCULTA_SPECIES_SKELETONS[species];
  const b = meta.bonesWorld;
  const lb = tuning.limbBulk;
  const tl = tuning.tailLength;
  const hs = tuning.headScale;
  const sn = tuning.snoutLength;
  const fs = tuning.featureScale;

  const isSky = meta.domain === 'sky';
  const baseBodyY = b.root[1] * (meta.domain === 'land' ? lb : 1.0);
  const rootY = b.root[1];
  const rootZ = b.root[2];

  const chestPos: [number, number, number] = [0, b.chest[1] - rootY, b.chest[2] - rootZ];
  const neckPos: [number, number, number] = [0, b.neck[1] - b.chest[1], b.neck[2] - b.chest[2]];
  const headBonePos: [number, number, number] = [0, b.head[1] - b.neck[1], b.head[2] - b.neck[2]];
  const headPivotPos: [number, number, number] = [0, b.head[1] - rootY, b.head[2] - rootZ];
  const jawPivotPos: [number, number, number] = [
    0,
    (b.jaw[1] - b.head[1]) * hs,
    (b.jaw[2] - b.head[2]) * hs,
  ];

  const tailPivotPos: [number, number, number] = [0, b.tailBase[1] - rootY, b.tailBase[2] - rootZ];
  const tailMidPos: [number, number, number] = [
    0,
    b.tailMid[1] - b.tailBase[1],
    (b.tailMid[2] - b.tailBase[2]) * tl,
  ];
  const tailTipLocalPos: [number, number, number] = [
    0,
    b.tailTip[1] - b.tailMid[1],
    (b.tailTip[2] - b.tailMid[2]) * tl,
  ];
  const tailTipPivotPos: [number, number, number] = [
    0,
    tailMidPos[1] + tailTipLocalPos[1],
    tailMidPos[2] + tailTipLocalPos[2],
  ];

  const legLPos: [number, number, number] = [
    b.legL[0] * lb,
    b.legL[1] - rootY,
    b.legL[2] - rootZ,
  ];
  const legKneeLPos: [number, number, number] = [
    (b.legKneeL[0] - b.legL[0]) * lb,
    (b.legKneeL[1] - b.legL[1]) * (meta.domain === 'land' ? lb : 1.0),
    b.legKneeL[2] - b.legL[2],
  ];
  const legRPos: [number, number, number] = [-legLPos[0], legLPos[1], legLPos[2]];
  const legKneeRPos: [number, number, number] = [-legKneeLPos[0], legKneeLPos[1], legKneeLPos[2]];

  const wingStretch = isSky ? fs * lb : lb;
  let frontLegLPos: [number, number, number] | undefined;
  let frontLegKneeLPos: [number, number, number] | undefined;
  let frontLegRPos: [number, number, number] | undefined;
  let frontLegKneeRPos: [number, number, number] | undefined;
  let armLPos: [number, number, number] | undefined;
  let armRPos: [number, number, number] | undefined;

  if (meta.quadruped) {
    frontLegLPos = [
      b.frontL[0] * lb,
      b.frontL[1] - rootY,
      b.frontL[2] - rootZ,
    ];
    frontLegKneeLPos = [
      (b.frontKneeL[0] - b.frontL[0]) * wingStretch,
      (b.frontKneeL[1] - b.frontL[1]) * (meta.domain === 'land' ? lb : 1.0),
      b.frontKneeL[2] - b.frontL[2],
    ];
    frontLegRPos = [-frontLegLPos[0], frontLegLPos[1], frontLegLPos[2]];
    frontLegKneeRPos = [-frontLegKneeLPos[0], frontLegKneeLPos[1], frontLegKneeLPos[2]];
  } else {
    armLPos = [b.frontL[0] * lb, b.frontL[1] - rootY, b.frontL[2] - rootZ];
    armRPos = [-armLPos[0], armLPos[1], armLPos[2]];
  }

  const upperLegLen = Math.max(0.25, Math.hypot(legKneeLPos[1], legKneeLPos[2]));
  const lowerLegLen = Math.max(
    0.25,
    Math.hypot(
      (b.legFootL[1] - b.legKneeL[1]) * (meta.domain === 'land' ? lb : 1.0),
      b.legFootL[2] - b.legKneeL[2],
    ),
  );

  return {
    baseBodyY,
    quadruped: meta.quadruped,
    bodyPivotPos: [0, baseBodyY, 0],
    headPivotPos,
    jawPivotPos,
    tailPivotPos,
    tailTipPivotPos,
    chestPos,
    neckPos,
    headBonePos,
    tailMidPos,
    tailTipLocalPos,
    legLPos,
    legKneeLPos,
    legRPos,
    legKneeRPos,
    frontLegLPos,
    frontLegKneeLPos,
    frontLegRPos,
    frontLegKneeRPos,
    armLPos,
    armRPos,
    ikMetrics: {
      upperLegLen,
      lowerLegLen,
      kneeOffsetY: legKneeLPos[1],
      kneeOffsetZ: legKneeLPos[2],
      kneeBendSign: meta.quadruped ? -1 : 1,
      tailBaseLen: Math.max(0.25, Math.abs(tailMidPos[2])),
      tailTipLen: Math.max(0.25, Math.abs(tailTipLocalPos[2])),
      headLength: meta.headLength * hs * sn,
      hipWidth: meta.hipWidth * lb,
      bodyMass: meta.bodyMass,
      buoyancyFactor: meta.buoyancyFactor,
    },
  };
}
