import { BONE_IDX } from './modelTypes';
import type { ScultaParsedPart } from './scultaGlbParser';
import type { ScultaSpeciesSkeletonMeta } from './scultaSkeletonCatalog';

type Vec3 = [number, number, number];

interface BoneCapsule {
  boneIdx: number;
  a: Vec3;
  b: Vec3;
  radius: number;
  side?: 'left' | 'right' | 'center';
  yMax?: number;
  zMin?: number;
  zMax?: number;
}

function distSqToSegment(p: Vec3, a: Vec3, b: Vec3): { d2: number; t: number } {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const apx = p[0] - a[0];
  const apy = p[1] - a[1];
  const apz = p[2] - a[2];
  const len2 = abx * abx + aby * aby + abz * abz;
  const t = len2 > 1e-8 ? Math.max(0, Math.min(1, (apx * abx + apy * aby + apz * abz) / len2)) : 0;
  const cx = a[0] + abx * t - p[0];
  const cy = a[1] + aby * t - p[1];
  const cz = a[2] + abz * t - p[2];
  return { d2: cx * cx + cy * cy + cz * cz, t };
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function mirrorX(v: Vec3): Vec3 {
  return [-v[0], v[1], v[2]];
}

function buildSpeciesCapsules(meta: ScultaSpeciesSkeletonMeta): BoneCapsule[] {
  const bw = meta.bonesWorld;
  const isAquatic = meta.domain === 'aquatic';
  const isSky = meta.domain === 'sky';
  const rScale = isAquatic ? 1.15 : isSky ? 0.95 : 1.0;

  const caps: BoneCapsule[] = [
    // Spine chain
    { boneIdx: BONE_IDX.TAIL_TIP, a: bw.tailMid, b: bw.tailTip, radius: 0.24 * rScale, zMax: bw.tailMid[2] + 0.1 },
    { boneIdx: BONE_IDX.TAIL_MID, a: bw.tailBase, b: bw.tailMid, radius: 0.30 * rScale, zMax: bw.tailBase[2] + 0.15 },
    { boneIdx: BONE_IDX.TAIL_BASE, a: bw.root, b: bw.tailBase, radius: 0.36 * rScale, zMax: bw.root[2] + 0.1 },
    { boneIdx: BONE_IDX.ROOT, a: bw.tailBase, b: bw.chest, radius: 0.48 * rScale },
    { boneIdx: BONE_IDX.CHEST, a: bw.root, b: bw.neck, radius: 0.44 * rScale },
    { boneIdx: BONE_IDX.NECK, a: bw.chest, b: bw.head, radius: 0.26 * rScale },
    { boneIdx: BONE_IDX.HEAD, a: bw.neck, b: bw.headEnd, radius: 0.32 * rScale, zMin: bw.neck[2] - 0.12 },

    // Left & right hind limbs
    {
      boneIdx: BONE_IDX.LEG_L,
      a: bw.legL,
      b: bw.legKneeL,
      radius: 0.22 * rScale,
      side: 'left',
      yMax: bw.root[1] + 0.18,
    },
    {
      boneIdx: BONE_IDX.LEG_KNEE_L,
      a: bw.legKneeL,
      b: bw.legFootL,
      radius: 0.18 * rScale,
      side: 'left',
      yMax: bw.legL[1] + 0.08,
    },
    {
      boneIdx: BONE_IDX.LEG_R,
      a: mirrorX(bw.legL),
      b: mirrorX(bw.legKneeL),
      radius: 0.22 * rScale,
      side: 'right',
      yMax: bw.root[1] + 0.18,
    },
    {
      boneIdx: BONE_IDX.LEG_KNEE_R,
      a: mirrorX(bw.legKneeL),
      b: mirrorX(bw.legFootL),
      radius: 0.18 * rScale,
      side: 'right',
      yMax: bw.legL[1] + 0.08,
    },

    // Left & right forelimbs / wings / flippers
    {
      boneIdx: BONE_IDX.FRONT_L,
      a: bw.frontL,
      b: bw.frontKneeL,
      radius: (isSky ? 0.28 : 0.19) * rScale,
      side: 'left',
    },
    {
      boneIdx: BONE_IDX.FRONT_KNEE_L,
      a: bw.frontKneeL,
      b: bw.frontFootL,
      radius: (isSky ? 0.28 : 0.17) * rScale,
      side: 'left',
    },
    {
      boneIdx: BONE_IDX.FRONT_R,
      a: mirrorX(bw.frontL),
      b: mirrorX(bw.frontKneeL),
      radius: (isSky ? 0.28 : 0.19) * rScale,
      side: 'right',
    },
    {
      boneIdx: BONE_IDX.FRONT_KNEE_R,
      a: mirrorX(bw.frontKneeL),
      b: mirrorX(bw.frontFootL),
      radius: (isSky ? 0.28 : 0.17) * rScale,
      side: 'right',
    },
  ];

  return caps;
}

function packFourBones(
  pairs: Array<[number, number]>,
  outIdx: Uint8Array,
  outW: Uint8Array,
  vertOffset: number,
): void {
  const merged = new Map<number, number>();
  for (const [b, w] of pairs) {
    if (w <= 0) continue;
    merged.set(b, (merged.get(b) ?? 0) + w);
  }
  const sorted = Array.from(merged.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4);

  if (sorted.length === 0) {
    outIdx[vertOffset] = BONE_IDX.ROOT;
    outW[vertOffset] = 255;
    return;
  }

  let sum = 0;
  for (const [, w] of sorted) sum += w;
  const inv = sum > 1e-6 ? 255 / sum : 0;

  let quantizedSum = 0;
  for (let k = 0; k < 4; k++) {
    if (k < sorted.length) {
      outIdx[vertOffset + k] = sorted[k][0];
      const q = k === sorted.length - 1 ? Math.max(0, 255 - quantizedSum) : Math.round(sorted[k][1] * inv);
      outW[vertOffset + k] = q;
      quantizedSum += q;
    } else {
      outIdx[vertOffset + k] = 0;
      outW[vertOffset + k] = 0;
    }
  }
}

/**
 * Assigns smooth 16-bone skeletal weights for any Sculta dinosaur part (compiled or live WASM).
 */
export function computeAutoSkinWeights(
  positions: Float32Array,
  part: Pick<ScultaParsedPart, 'bone' | 'slot' | 'tag'>,
  meta: ScultaSpeciesSkeletonMeta,
): { skinIndices: Uint8Array; skinWeights: Uint8Array } {
  const vertCount = Math.floor(positions.length / 3);
  const skinIndices = new Uint8Array(vertCount * 4);
  const skinWeights = new Uint8Array(vertCount * 4);
  const bw = meta.bonesWorld;
  const capsules = buildSpeciesCapsules(meta);

  for (let i = 0; i < vertCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const i4 = i * 4;

    // 1. Mandible & lower-jaw attachments
    if (part.bone === 'jaw') {
      if (part.slot === 'skin' && z < bw.jaw[2] + 0.08) {
        const jw = smoothstep(bw.jaw[2] - 0.06, bw.jaw[2] + 0.08, z);
        const w = 0.14 + 0.86 * jw;
        packFourBones(
          [
            [BONE_IDX.JAW, w],
            [BONE_IDX.HEAD, 1 - w],
          ],
          skinIndices,
          skinWeights,
          i4,
        );
      } else {
        packFourBones([[BONE_IDX.JAW, 1]], skinIndices, skinWeights, i4);
      }
      continue;
    }

    // 2. Rigid head attachments (eyes, teeth, upper beak, horns, frill, crest, palate)
    if (part.bone === 'head') {
      if (part.slot === 'skin' && z < bw.head[2] - 0.06 && part.tag !== 'frill' && part.tag !== 'crest') {
        const hw = smoothstep(bw.neck[2], bw.head[2], z);
        packFourBones(
          [
            [BONE_IDX.HEAD, 0.45 + 0.55 * hw],
            [BONE_IDX.NECK, 1 - (0.45 + 0.55 * hw)],
          ],
          skinIndices,
          skinWeights,
          i4,
        );
      } else {
        packFourBones([[BONE_IDX.HEAD, 1]], skinIndices, skinWeights, i4);
      }
      continue;
    }

    // 3. Tail-specific attachments (thagomizer spikes, tail club, mosasaur tail fluke)
    if (part.bone === 'tail') {
      const tMid = distSqToSegment([x, y, z], bw.tailBase, bw.tailMid);
      const tTip = distSqToSegment([x, y, z], bw.tailMid, bw.tailTip);
      const wMid = Math.exp(-tMid.d2 / 0.12);
      const wTip = Math.exp(-tTip.d2 / 0.12) * (part.tag === 'club' ? 3.5 : 1.0);
      packFourBones(
        [
          [BONE_IDX.TAIL_TIP, wTip],
          [BONE_IDX.TAIL_MID, wMid],
        ],
        skinIndices,
        skinWeights,
        i4,
      );
      continue;
    }

    // 4. Pterosaur wing membrane patagium
    if (part.bone === 'wing') {
      const absX = Math.abs(x);
      const isLeft = x >= 0;
      const shoulderBone = isLeft ? BONE_IDX.FRONT_L : BONE_IDX.FRONT_R;
      const elbowBone = isLeft ? BONE_IDX.FRONT_KNEE_L : BONE_IDX.FRONT_KNEE_R;
      const innerBlend = smoothstep(0.18, bw.frontL[0] + 0.16, absX);
      const outerBlend = smoothstep(bw.frontL[0] + 0.1, bw.frontKneeL[0] + 0.25, absX);

      const torsoW = 1 - innerBlend;
      const midW = innerBlend * (1 - outerBlend);
      const tipW = innerBlend * outerBlend;
      const chestShare = smoothstep(bw.root[2], bw.chest[2], z);

      packFourBones(
        [
          [BONE_IDX.CHEST, torsoW * chestShare],
          [BONE_IDX.ROOT, torsoW * (1 - chestShare)],
          [shoulderBone, midW],
          [elbowBone, tipW],
        ],
        skinIndices,
        skinWeights,
        i4,
      );
      continue;
    }

    // 5. Whole-body capsule skinning (body__skin__hull, dorsal plates, sails, armor)
    // Lock snout & cranium forward of neck to HEAD/NECK so limbs never pull the face
    if (z > bw.head[2] - 0.04) {
      const hw = smoothstep(bw.neck[2], bw.head[2] + 0.08, z);
      const headWeight = 0.55 + 0.45 * hw;
      packFourBones(
        [
          [BONE_IDX.HEAD, headWeight],
          [BONE_IDX.NECK, 1 - headWeight],
        ],
        skinIndices,
        skinWeights,
        i4,
      );
      continue;
    }

    const pairs: Array<[number, number]> = [];
    const absX = Math.abs(x);
    const isSpineDorsalFeature =
      part.tag === 'plates' || part.tag === 'sail' || part.tag === 'armor';

    for (const cap of capsules) {
      // Dorsal armor/sails/plates belong strictly to spine bones
      if (isSpineDorsalFeature && cap.side && cap.side !== 'center') continue;
      if (cap.side === 'left' && x < meta.limbSplitX) continue;
      if (cap.side === 'right' && x > -meta.limbSplitX) continue;
      if (cap.yMax !== undefined && y > cap.yMax) continue;
      if (cap.zMin !== undefined && z < cap.zMin) continue;
      if (cap.zMax !== undefined && z > cap.zMax) continue;

      const { d2 } = distSqToSegment([x, y, z], cap.a, cap.b);
      const sigma2 = Math.max(0.02, cap.radius * cap.radius);
      let weight = Math.exp(-d2 / (2 * sigma2));

      // Strongly favor lateral limb bones once outside the torso midline
      if (cap.side === 'left' || cap.side === 'right') {
        const limbGain = smoothstep(meta.limbSplitX, meta.limbSplitX + 0.16, absX);
        weight *= 0.35 + 2.8 * limbGain;
      }

      if (weight > 1e-4) {
        pairs.push([cap.boneIdx, weight]);
      }
    }

    if (pairs.length === 0) {
      // Fallback to nearest spine capsule
      let bestBone: number = BONE_IDX.ROOT;
      let bestD2 = Infinity;
      for (const cap of capsules) {
        if (cap.side) continue;
        const { d2 } = distSqToSegment([x, y, z], cap.a, cap.b);
        if (d2 < bestD2) {
          bestD2 = d2;
          bestBone = cap.boneIdx;
        }
      }
      pairs.push([bestBone, 1]);
    }

    packFourBones(pairs, skinIndices, skinWeights, i4);
  }

  return { skinIndices, skinWeights };
}
