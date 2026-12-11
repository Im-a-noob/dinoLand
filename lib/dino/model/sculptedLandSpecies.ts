import * as THREE from 'three';
import type { QualityTier } from '../types';
import { assetCacheTelemetry, BoundedLruCache } from '../cache';
import {
  AnatomyTuningParams,
  DEFAULT_ANATOMY_TUNING,
  getAnatomyTuningHash,
} from './anatomyTuning';
import {
  createCurvedSpikeGeometry,
  createLayeredPlumageGeometry,
  createLoftedTubeGeometry,
  createMembraneGeometry,
  createSculptedEllipsoidGeometry,
  createSculptedEyeGeometry,
  createSculptedEyelidRingGeometry,
  mergeSculptedGeometries,
} from './proceduralMesh';

/**
 * Shared container for a single anatomically sculpted 3D dinosaur body part.
 * Split into up to 5 clean PBR material channels (skin, keratin bone/teeth/claws,
 * veined organic membrane, fierce predator eyeballs, and wet inner mouth) so
 * every part renders in 1–4 draw calls and shares GPU buffers across all dinos.
 */
export interface SculptedPartGeo {
  skinGeo: THREE.BufferGeometry | null;
  boneGeo: THREE.BufferGeometry | null;
  membraneGeo: THREE.BufferGeometry | null;
  eyeGeo: THREE.BufferGeometry | null;
  mouthGeo: THREE.BufferGeometry | null;
  vertexCount: number;
  triangleCount: number;
  extentX: number;
  extentY: number;
  extentZ: number;
}

export function disposeSculptedPartGeo(part: SculptedPartGeo): void {
  part.skinGeo?.dispose();
  part.boneGeo?.dispose();
  part.membraneGeo?.dispose();
  part.eyeGeo?.dispose();
  part.mouthGeo?.dispose();
}

const sculptedPartCache = new BoundedLruCache<string, SculptedPartGeo>({
  maxEntries: 120,
  onEvict: (_key, part) => disposeSculptedPartGeo(part),
});

export function setSculptedPartCacheTier(tier: QualityTier): void {
  const cap = tier === 'ultra' ? 180 : tier === 'balanced' ? 120 : 72;
  sculptedPartCache.setMaxEntries(cap);
}

export function disposeSculptedPartCache(): void {
  sculptedPartCache.clear();
}

export function getDetailMetrics(tuning: AnatomyTuningParams): {
  radialMult: number;
  subDelta: number;
  spikeRadial: number;
  spikeSteps: number;
} {
  if (tuning.subdivisionDetail === 1) {
    return { radialMult: 0.78, subDelta: -1, spikeRadial: 5, spikeSteps: 3 };
  }
  if (tuning.subdivisionDetail === 3) {
    return { radialMult: 1.32, subDelta: 1, spikeRadial: 9, spikeSteps: 6 };
  }
  return { radialMult: 1.0, subDelta: 0, spikeRadial: 7, spikeSteps: 4 };
}

export function radSeg(base: number, tuning: AnatomyTuningParams): number {
  const { radialMult } = getDetailMetrics(tuning);
  return Math.max(8, Math.round(base * radialMult));
}

export function subSeg(base: number, tuning: AnatomyTuningParams): number {
  const { subDelta } = getDetailMetrics(tuning);
  return Math.max(1, base + subDelta);
}

export function buildCachedSculptedPart(
  key: string,
  tuning: AnatomyTuningParams,
  skipCache: boolean,
  builder: () => {
    skin?: THREE.BufferGeometry[];
    bone?: THREE.BufferGeometry[];
    membrane?: THREE.BufferGeometry[];
    eye?: THREE.BufferGeometry[];
    mouth?: THREE.BufferGeometry[];
  },
): SculptedPartGeo {
  const cacheKey = `${key}::${getAnatomyTuningHash(tuning)}`;
  if (!skipCache) {
    const existing = sculptedPartCache.get(cacheKey);
    if (existing) {
      assetCacheTelemetry.memoryHits++;
      return existing;
    }
  }

  const raw = builder();
  const skinGeo = raw.skin?.length ? mergeSculptedGeometries(raw.skin) : null;
  const boneGeo = raw.bone?.length ? mergeSculptedGeometries(raw.bone) : null;
  const membraneGeo = raw.membrane?.length
    ? mergeSculptedGeometries(raw.membrane)
    : null;
  const eyeGeo = raw.eye?.length ? mergeSculptedGeometries(raw.eye) : null;
  const mouthGeo = raw.mouth?.length
    ? mergeSculptedGeometries(raw.mouth)
    : null;

  const box = new THREE.Box3();
  let vertexCount = 0;
  let triangleCount = 0;
  for (const g of [skinGeo, boneGeo, membraneGeo, eyeGeo, mouthGeo]) {
    if (!g) continue;
    const pos = g.attributes.position;
    if (pos) vertexCount += pos.count;
    triangleCount += g.index ? g.index.count / 3 : pos ? pos.count / 3 : 0;
    if (!g.boundingBox) g.computeBoundingBox();
    if (g.boundingBox) box.union(g.boundingBox);
  }
  const size = new THREE.Vector3();
  if (!box.isEmpty()) box.getSize(size);

  const compiled: SculptedPartGeo = {
    skinGeo,
    boneGeo,
    membraneGeo,
    eyeGeo,
    mouthGeo,
    vertexCount,
    triangleCount: Math.round(triangleCount),
    extentX: size.x,
    extentY: size.y,
    extentZ: size.z,
  };

  if (!skipCache) {
    sculptedPartCache.set(cacheKey, compiled);
  }
  return compiled;
}

// Helper to create a curved serrated tooth row along both sides of a jaw/snout
function addToothRow(
  out: THREE.BufferGeometry[],
  zPositions: number[],
  halfWidths: number[],
  baseY: number,
  toothLen: number,
  pointDown: boolean,
  baseRadius: number,
  curveBack = 0.035,
  scale = 1.0,
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
): void {
  const dirY = pointDown ? -1 : 1;
  const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);
  for (let i = 0; i < zPositions.length; i++) {
    const z = zPositions[i];
    const w = halfWidths[i];
    const lenScale =
      (0.78 + 0.36 * Math.sin((i / Math.max(1, zPositions.length - 1)) * Math.PI)) *
      scale;
    const len = toothLen * lenScale;
    const rad = baseRadius * (0.82 + 0.25 * lenScale);
    for (const s of [-1, 1]) {
      out.push(
        createCurvedSpikeGeometry(
          [s * w, baseY, z],
          [s * (w * 0.96), baseY + dirY * len * 0.55, z - curveBack * 0.5],
          [s * (w * 0.88), baseY + dirY * len, z - curveBack],
          rad,
          rad * 1.22,
          Math.max(5, spikeRadial - 1),
          Math.max(3, spikeSteps),
        ),
      );
    }
  }
}

// ============================================================================
// 1. TYRANNOSAURUS REX — APEX THEROPOD (DEEP ANATOMY PASS)
// ============================================================================

export function getSculptedTrexBody(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trex_body', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const dr = tuning.dorsalRidge;
    const cs = tuning.clawToothScale;

    // Massive Prehistoric-Planet-inspired barrel ribcage, deep gastralia belly, dorsal epaxial groove & broad caudofemoral pelvis
    skin.push(
      createLoftedTubeGeometry(
        [
          {
            x: 0,
            y: 0.06,
            z: -1.2,
            rx: 0.45 * mb,
            ry: 0.48 * mb,
            dorsalRidge: 0.24 * dr,
            dorsalGroove: 0.14,
            bellyFlat: 0.16,
            cheekBulge: 0.28,
            gularPouch: 0.12,
            v: 0.0,
          },
          {
            x: 0,
            y: 0.05,
            z: -0.66,
            rx: 0.62 * mb,
            ry: 0.67 * mb,
            dorsalRidge: 0.22 * dr,
            dorsalGroove: 0.18,
            bellyFlat: 0.18,
            pearBias: 0.12,
            cheekBulge: 0.22,
            gularPouch: 0.18,
            v: 0.24,
          },
          {
            x: 0,
            y: 0.04,
            z: -0.02,
            rx: 0.72 * mb,
            ry: 0.79 * mb,
            dorsalRidge: 0.18 * dr,
            dorsalGroove: 0.2,
            bellyFlat: 0.2,
            pearBias: 0.16,
            cheekBulge: 0.18,
            gularPouch: 0.22,
            v: 0.52,
          },
          {
            x: 0,
            y: 0.16,
            z: 0.6,
            rx: 0.66 * mb,
            ry: 0.74 * mb,
            dorsalRidge: 0.2 * dr,
            dorsalGroove: 0.16,
            bellyFlat: 0.18,
            pearBias: 0.2,
            gularPouch: 0.18,
            ventralKeel: 0.08,
            v: 0.78,
          },
          {
            x: 0,
            y: 0.4,
            z: 1.2,
            rx: 0.49 * mb,
            ry: 0.52 * mb,
            dorsalRidge: 0.22 * dr,
            gularPouch: 0.16,
            v: 1.0,
          },
        ],
        {
          radialSegments: radSeg(24, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 1.38,
          muscleRibs: 0.028 * mb,
        },
      ),
    );

    // Sculpted scapular shoulder blades, powerhouse pelvic haunches & caudofemoral hip bridge
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(
          s * 0.46 * mb,
          0.25,
          0.58,
          0.26 * mb,
          0.38 * mb,
          0.46,
          0.22,
          s * 0.18,
          -s * 0.22,
          12,
          8,
        ),
        createSculptedEllipsoidGeometry(
          s * 0.5 * mb,
          0.08,
          -0.24,
          0.32 * mb,
          0.46 * mb,
          0.54,
          -0.14,
          0,
          s * 0.14,
          12,
          8,
        ),
        // Caudofemoralis muscle transition into tail base
        createSculptedEllipsoidGeometry(
          s * 0.34 * mb,
          0.02,
          -0.88,
          0.24 * mb,
          0.32 * mb,
          0.46,
          -0.08,
          -s * 0.14,
          s * 0.08,
          10,
          7,
        ),
        // Broad gastralia/chest pectoral swell
        createSculptedEllipsoidGeometry(
          s * 0.3 * mb,
          -0.28 * mb,
          0.58,
          0.26 * mb,
          0.24 * mb,
          0.42,
          0.16,
          s * 0.1,
          0,
          10,
          7,
        ),
      );
    }

    // Subtle low-profile osteoderm scale bosses along dorsal spine (paleo-accurate, not dragon spikes)
    if (dr > 0.12) {
      const scuteCount = 10;
      for (let i = 0; i < scuteCount; i++) {
        const t = i / (scuteCount - 1);
        const z = -0.96 + t * 1.94;
        const y =
          (0.68 + Math.sin(t * Math.PI) * 0.15 + (t > 0.72 ? (t - 0.72) * 0.36 : 0)) *
          (0.45 + 0.55 * mb);
        const h = (0.045 + Math.sin(t * Math.PI) * 0.028) * dr * cs;
        bone.push(
          createSculptedEllipsoidGeometry(0, y, z, 0.055 * dr, h, 0.105, -0.1, 0, 0, 8, 6),
        );
      }
    }

    return { skin, bone };
  });
}

export function getSculptedTrexHead(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trex_head', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const eye: THREE.BufferGeometry[] = [];
    const mouth: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const dr = tuning.dorsalRidge;
    const cs = tuning.clawToothScale;
    const sz = (z: number) => 0.52 + (z - 0.52) * sl;

    // Thick muscular S-curved neck + heavy fleshy throat dewlap (Prehistoric Planet bulk)
    skin.push(
      createLoftedTubeGeometry(
        [
          {
            x: 0,
            y: -0.18,
            z: -0.24,
            rx: 0.49 * hs,
            ry: 0.52 * hs,
            dorsalRidge: 0.24 * dr,
            dorsalGroove: 0.12,
            gularPouch: 0.26,
            cheekBulge: 0.14,
            v: 0.0,
          },
          {
            x: 0,
            y: 0.16,
            z: 0.14,
            rx: 0.44 * hs,
            ry: 0.47 * hs,
            dorsalRidge: 0.26 * dr,
            gularPouch: 0.28,
            cheekBulge: 0.16,
            v: 0.5,
          },
          {
            x: 0,
            y: 0.54,
            z: 0.46,
            rx: 0.45 * hs,
            ry: 0.44 * hs,
            dorsalRidge: 0.2 * dr,
            gularPouch: 0.16,
            v: 1.0,
          },
        ],
        {
          radialSegments: radSeg(20, tuning),
          subdivisions: subSeg(2, tuning),
          vScale: 0.82,
        },
      ),
    );

    // Deep binocular Tyrannosaur cranium with broad jaw adductors, rugose nasal bridge & extra-oral lip contours
    skin.push(
      createLoftedTubeGeometry(
        [
          {
            x: 0,
            y: 0.63,
            z: 0.22,
            rx: 0.48 * hs,
            ry: 0.41 * hs,
            bellyFlat: 0.34,
            dorsalRidge: 0.14 * dr,
            browArch: 0.22,
            cheekBulge: 0.28,
            flankPinch: 0.08,
            v: 0.0,
          },
          {
            x: 0,
            y: 0.67,
            z: sz(0.58),
            rx: 0.49 * hs,
            ry: 0.41 * hs * jd,
            bellyFlat: 0.48,
            dorsalRidge: 0.12 * dr,
            pearBias: -0.1,
            browArch: 0.36,
            cheekBulge: 0.26,
            flankPinch: 0.14,
            v: 0.28,
          },
          {
            x: 0,
            y: 0.61,
            z: sz(0.96),
            rx: 0.37 * hs,
            ry: 0.34 * hs * jd,
            bellyFlat: 0.56,
            dorsalRidge: 0.2 * dr,
            browArch: 0.22,
            cheekBulge: 0.22,
            flankPinch: 0.1,
            v: 0.62,
          },
          {
            x: 0,
            y: 0.56,
            z: sz(1.36),
            rx: 0.29 * hs,
            ry: 0.27 * hs * jd,
            bellyFlat: 0.6,
            dorsalRidge: 0.2 * dr,
            cheekBulge: 0.16,
            v: 0.88,
          },
          {
            x: 0,
            y: 0.52,
            z: sz(1.59),
            rx: 0.2 * hs,
            ry: 0.18 * hs * jd,
            bellyFlat: 0.56,
            v: 1.0,
          },
        ],
        {
          radialSegments: radSeg(22, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 0.9,
        },
      ),
    );

    // Heavy lacrimal brow bosses, adductor cheeks, extra-oral fleshy lips & forward-facing binocular orbits
    const eyeX = 0.37 * hs;
    const eyeY = 0.79 + (hs - 1) * 0.16;
    const eyeZ = sz(0.71);
    const eyeRad = 0.092 * hs;

    for (const s of [-1, 1]) {
      // Rugose lacrimal supraorbital brow boss
      skin.push(
        createSculptedEllipsoidGeometry(
          s * 0.34 * hs,
          0.94 + (hs - 1) * 0.22,
          sz(0.68),
          0.14 * hs,
          0.12 * hs,
          0.32 * sl,
          -0.16,
          s * 0.2,
          -s * 0.14,
          12,
          8,
        ),
        // Postorbital & pterygoid jaw adductor cheek mass
        createSculptedEllipsoidGeometry(
          s * 0.45 * hs,
          0.51,
          0.4,
          0.17 * hs,
          0.22 * hs * jd,
          0.28,
          0,
          s * 0.14,
          0,
          11,
          7,
        ),
        // Flared nostril nares ridge
        createSculptedEllipsoidGeometry(
          s * 0.17 * hs,
          0.69 + (hs - 1) * 0.1,
          sz(1.38),
          0.085 * hs,
          0.072 * hs,
          0.14 * sl,
          0.12,
          s * 0.22,
          0,
          10,
          7,
        ),
        // Fleshy extra-oral maxillary lip margin (partially sheathes upper fangs like Prehistoric Planet T. rex)
        createLoftedTubeGeometry(
          [
            { x: s * 0.4 * hs, y: 0.415, z: sz(0.54), rx: 0.068 * hs, ry: 0.072 * hs, v: 0 },
            { x: s * 0.34 * hs, y: 0.405, z: sz(0.98), rx: 0.062 * hs, ry: 0.066 * hs, v: 0.5 },
            { x: s * 0.22 * hs, y: 0.415, z: sz(1.46), rx: 0.052 * hs, ry: 0.054 * hs, v: 1 },
          ],
          { radialSegments: 10, subdivisions: 2, vScale: 0.42 },
        ),
        // Recessed protective eyelid collar hugging each binocular eye
        createSculptedEyelidRingGeometry(
          s * eyeX,
          eyeY,
          eyeZ,
          eyeRad,
          [s * 0.68, 0.05, 0.72],
          14,
        ),
      );

      // Subtle keratinous brow boss ridge
      bone.push(
        createCurvedSpikeGeometry(
          [s * 0.35 * hs, 0.94 + (hs - 1) * 0.22, sz(0.7)],
          [s * 0.38 * hs, 1.01 + (hs - 1) * 0.24, sz(0.62)],
          [s * 0.36 * hs, 1.04 + (hs - 1) * 0.25, sz(0.54)],
          0.044 * hs * cs,
          0.064 * hs,
          6,
          3,
        ),
      );

      // Fierce forward-angled binocular amber predator eyes
      eye.push(
        createSculptedEyeGeometry(s * eyeX, eyeY, eyeZ, eyeRad, [s * 0.68, 0.05, 0.72]),
      );
    }

    // Wet sculpted upper palate & gumline ridge
    mouth.push(
      createSculptedEllipsoidGeometry(
        0,
        0.435,
        sz(0.98),
        0.25 * hs,
        0.062 * hs,
        0.5 * sl,
        0,
        0,
        0,
        12,
        7,
      ),
    );

    // Thick railroad-spike ivory upper teeth nestled neatly inside extra-oral lip line (7 pairs)
    addToothRow(
      bone,
      [0.68, 0.81, 0.94, 1.08, 1.22, 1.35, 1.47].map(sz),
      [0.295, 0.28, 0.26, 0.24, 0.215, 0.185, 0.14].map((w) => w * hs),
      0.41,
      0.145,
      true,
      0.032,
      0.032,
      cs,
      tuning,
    );

    return { skin, bone, eye, mouth };
  });
}

export function getSculptedTrexJaw(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trex_jaw', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const mouth: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const cs = tuning.clawToothScale;

    // Hinged at (0, 0.34, 0.52) in head local space; extends +Z cleanly beneath snout
    skin.push(
      createLoftedTubeGeometry(
        [
          {
            x: 0,
            y: -0.04 * jd,
            z: -0.1,
            rx: 0.36 * hs,
            ry: 0.19 * hs * jd,
            bellyFlat: 0.34,
            flankPinch: 0.1,
            v: 0.0,
          },
          {
            x: 0,
            y: -0.08 * jd,
            z: 0.25 * sl,
            rx: 0.32 * hs,
            ry: 0.17 * hs * jd,
            bellyFlat: 0.38,
            flankPinch: 0.12,
            v: 0.35,
          },
          {
            x: 0,
            y: -0.05 * jd,
            z: 0.64 * sl,
            rx: 0.25 * hs,
            ry: 0.14 * hs * jd,
            bellyFlat: 0.34,
            v: 0.72,
          },
          {
            x: 0,
            y: -0.02 * jd,
            z: 0.96 * sl,
            rx: 0.16 * hs,
            ry: 0.105 * hs * jd,
            bellyFlat: 0.28,
            v: 1.0,
          },
        ],
        {
          radialSegments: radSeg(16, tuning),
          subdivisions: subSeg(2, tuning),
          vScale: 0.68,
        },
      ),
    );

    // Sculpted jaw-angle pterygoid cheek muscles & fleshy jaw curtain
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(
          s * 0.29 * hs,
          -0.02 * jd,
          0.02,
          0.11 * hs,
          0.14 * hs * jd,
          0.22,
          -0.12,
          s * 0.12,
          0,
          9,
          6,
        ),
      );
      mouth.push(
        createSculptedEllipsoidGeometry(
          s * 0.22 * hs,
          0.09 * jd,
          0.1,
          0.04 * hs,
          0.12 * hs * jd,
          0.18,
          0.35,
          0,
          0,
          8,
          5,
        ),
      );
    }

    // Muscular crimson tongue with forked tip resting inside mandible
    mouth.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.01, z: 0.08, rx: 0.17 * hs, ry: 0.065, bellyFlat: 0.4, v: 0 },
          { x: 0, y: 0.045, z: 0.42 * sl, rx: 0.14 * hs, ry: 0.055, bellyFlat: 0.45, v: 0.6 },
          { x: 0, y: 0.035, z: 0.74 * sl, rx: 0.075 * hs, ry: 0.032, bellyFlat: 0.4, v: 1 },
        ],
        { radialSegments: 10, subdivisions: 2, vScale: 0.45 },
      ),
    );

    // Curved lower fangs interlocking cleanly with upper teeth
    addToothRow(
      bone,
      [0.2, 0.34, 0.48, 0.62, 0.75, 0.86].map((z) => z * sl),
      [0.25, 0.23, 0.21, 0.185, 0.155, 0.12].map((w) => w * hs),
      0.035,
      0.115,
      false,
      0.024,
      0.028,
      cs,
      tuning,
    );

    return { skin, bone, mouth };
  });
}

export function getSculptedTrexArm(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trex_arm', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    const cs = tuning.clawToothScale;
    const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);

    // Compact muscular T-Rex forelimb (bicep, elbow joint, forearm, 2-fingered manus)
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.05, z: 0.0, rx: 0.13 * lb, ry: 0.14 * lb, v: 0.0 },
          { x: 0, y: -0.18, z: 0.05, rx: 0.095 * lb, ry: 0.105 * lb, v: 0.42 },
          { x: 0, y: -0.34, z: 0.25, rx: 0.078 * lb, ry: 0.08 * lb, v: 0.8 },
          { x: 0, y: -0.38, z: 0.38, rx: 0.068 * lb, ry: 0.056 * lb, v: 1.0 },
        ],
        {
          radialSegments: radSeg(12, tuning),
          subdivisions: subSeg(2, tuning),
          verticalMode: true,
          vScale: 0.55,
        },
      ),
      // Elbow condyle & bicep swell
      createSculptedEllipsoidGeometry(0, -0.18, 0.02, 0.095 * lb, 0.09 * lb, 0.11 * lb, 0.2, 0, 0, 9, 6),
    );

    for (const ox of [-0.036, 0.036]) {
      bone.push(
        createCurvedSpikeGeometry(
          [ox * lb, -0.38, 0.38],
          [ox * lb, -0.43 - 0.02 * cs, 0.48 + 0.03 * cs],
          [ox * lb, -0.52 - 0.04 * cs, 0.5 + 0.04 * cs],
          0.024 * cs,
          0.03 * cs,
          spikeRadial,
          spikeSteps,
        ),
      );
    }

    return { skin, bone };
  });
}

export function getSculptedTrexLegUpper(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trex_leg_upper', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;

    // Massive powerhouse thigh running from hip (0,0,0) down to knee (0, -0.737, 0.114)
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.15, z: -0.02, rx: 0.32 * lb, ry: 0.39 * lb, flankPinch: 0.08, v: 0.0 },
          { x: 0, y: -0.22, z: 0.03, rx: 0.29 * lb, ry: 0.36 * lb, flankPinch: 0.1, v: 0.38 },
          { x: 0, y: -0.56, z: 0.09, rx: 0.21 * lb, ry: 0.25 * lb, v: 0.76 },
          { x: 0, y: -0.78, z: 0.12, rx: 0.175 * lb, ry: 0.19 * lb, v: 1.0 },
        ],
        {
          radialSegments: radSeg(16, tuning),
          subdivisions: subSeg(2, tuning),
          verticalMode: true,
          vScale: 0.78,
        },
      ),
      // Quadriceps front swell & patellar knee cap
      createSculptedEllipsoidGeometry(0, -0.26, 0.22 * lb, 0.17 * lb, 0.28, 0.14 * lb, 0.14, 0, 0, 10, 7),
      createSculptedEllipsoidGeometry(0, -0.73, 0.16, 0.15 * lb, 0.14 * lb, 0.15 * lb, 0, 0, 0, 10, 7),
    );

    return { skin };
  });
}

export function getSculptedTrexLegLower(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trex_leg_lower', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    const cs = tuning.clawToothScale;
    const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);

    // Crisp 3-segment digitigrade silhouette: muscular tibia -> elevated mesotarsal ankle -> slender forward-sloped metatarsus -> grounded EXACTLY at y = -1.013
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.08, z: 0.0, rx: 0.185 * lb, ry: 0.21 * lb, v: 0.0 },
          { x: 0, y: -0.24, z: -0.09, rx: 0.165 * lb, ry: 0.19 * lb, flankPinch: 0.08, v: 0.3 },
          { x: 0, y: -0.56, z: -0.23, rx: 0.118 * lb, ry: 0.135 * lb, v: 0.62 },
          { x: 0, y: -0.82, z: -0.08, rx: 0.115 * lb, ry: 0.125 * lb, v: 0.86 },
          { x: 0, y: -0.945, z: 0.03, rx: 0.195 * lb, ry: 0.145 * lb, v: 1.0 },
        ],
        {
          radialSegments: radSeg(15, tuning),
          subdivisions: subSeg(2, tuning),
          verticalMode: true,
          vScale: 0.86,
        },
      ),
      // Distinct gastrocnemius drumstick calf muscle + elevated mesotarsal ankle joint boss
      createSculptedEllipsoidGeometry(0, -0.2, -0.17, 0.125 * lb, 0.23, 0.125 * lb, -0.22, 0, 0, 10, 7),
      createSculptedEllipsoidGeometry(0, -0.56, -0.24, 0.11 * lb, 0.1 * lb, 0.11 * lb, 0, 0, 0, 9, 6),
      // Broad cushioned plantar fat-pad sitting flush on y = -1.013
      createSculptedEllipsoidGeometry(0, -0.92, 0.04, 0.235 * lb, 0.093, 0.24, 0, 0, 0, 12, 8),
    );

    // 3 powerful splayed forward toes with thick digital fat-pads + curved talons resting on ground plane
    const toes: { x: number; len: number; r: number }[] = [
      { x: -0.155, len: 0.36, r: 0.072 },
      { x: 0.0, len: 0.44, r: 0.08 },
      { x: 0.155, len: 0.36, r: 0.072 },
    ];
    for (const toe of toes) {
      skin.push(
        createLoftedTubeGeometry(
          [
            { x: toe.x * 0.55, y: -0.94, z: 0.06, rx: toe.r * lb, ry: toe.r * 0.95, bellyFlat: 0.58, v: 0.0 },
            { x: toe.x, y: -0.945, z: 0.06 + toe.len * 0.58, rx: toe.r * 0.9 * lb, ry: toe.r * 0.86, bellyFlat: 0.65, v: 0.6 },
            { x: toe.x * 1.15, y: -0.955, z: 0.06 + toe.len, rx: toe.r * 0.68 * lb, ry: toe.r * 0.66, bellyFlat: 0.58, v: 1.0 },
          ],
          { radialSegments: radSeg(10, tuning), subdivisions: subSeg(2, tuning), vScale: 0.36 },
        ),
        // Digital cushion pad
        createSculptedEllipsoidGeometry(
          toe.x * 0.96,
          -0.95,
          0.06 + toe.len * 0.52,
          toe.r * 0.98 * lb,
          0.06,
          0.08,
          0,
          0,
          0,
          8,
          6,
        ),
      );
      bone.push(
        createCurvedSpikeGeometry(
          [toe.x * 1.15, -0.945, 0.04 + toe.len],
          [toe.x * 1.2, -0.932, 0.14 + toe.len + 0.03 * (cs - 1)],
          [toe.x * 1.22, -1.01, 0.21 + toe.len + 0.07 * (cs - 1)],
          0.037 * cs,
          0.048 * cs,
          spikeRadial,
          spikeSteps,
        ),
      );
    }

    // Rear elevated hallux dewclaw spur
    bone.push(
      createCurvedSpikeGeometry(
        [0, -0.82, -0.12],
        [0, -0.87, -0.23],
        [0, -0.94, -0.27 - 0.04 * (cs - 1)],
        0.026 * cs,
        0.032 * cs,
        6,
        3,
      ),
    );

    return { skin, bone };
  });
}

export function getSculptedTrexTailBase(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trex_tail_base', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const dr = tuning.dorsalRidge;
    const cs = tuning.clawToothScale;

    // Heavy caudofemoralis muscle bellies tapering smoothly into cantilevered tail beam
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.02, z: 0.22, rx: 0.48 * mb, ry: 0.51 * mb, dorsalRidge: 0.26 * dr, dorsalGroove: 0.14, bellyFlat: 0.18, cheekBulge: 0.34, gularPouch: 0.14, v: 0.0 },
          { x: 0, y: 0.04, z: -0.52 * tl, rx: 0.37 * mb, ry: 0.4 * mb, dorsalRidge: 0.3 * dr, bellyFlat: 0.15, cheekBulge: 0.22, v: 0.38 },
          { x: 0, y: 0.03, z: -1.24 * tl, rx: 0.25 * mb, ry: 0.28 * mb, dorsalRidge: 0.34 * dr, v: 0.72 },
          { x: 0, y: 0.02, z: -1.88 * tl, rx: 0.18 * mb, ry: 0.2 * mb, dorsalRidge: 0.32 * dr, v: 1.0 },
        ],
        {
          radialSegments: radSeg(18, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 1.15,
          muscleRibs: 0.02 * mb,
        },
      ),
    );

    if (dr > 0.12) {
      for (let i = 0; i < 5; i++) {
        const z = (-0.2 - i * 0.4) * tl;
        const y = (0.43 - i * 0.052) * (0.45 + 0.55 * mb);
        bone.push(
          createSculptedEllipsoidGeometry(0, y, z, 0.036 * dr, 0.034 * dr * cs, 0.075, -0.08, 0, 0, 7, 5),
        );
      }
    }

    return { skin, bone };
  });
}

export function getSculptedTrexTailTip(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trex_tail_tip', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const dr = tuning.dorsalRidge;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: 0.12, rx: 0.18 * mb, ry: 0.195 * mb, dorsalRidge: 0.4 * dr, v: 0.0 },
          { x: 0, y: 0.01, z: -0.56 * tl, rx: 0.12 * mb, ry: 0.135 * mb, dorsalRidge: 0.34 * dr, v: 0.42 },
          { x: 0, y: 0.02, z: -1.24 * tl, rx: 0.068 * mb, ry: 0.074 * mb, dorsalRidge: 0.22 * dr, v: 0.8 },
          { x: 0, y: 0.03, z: -1.78 * tl, rx: 0.022, ry: 0.024, v: 1.0 },
        ],
        {
          radialSegments: radSeg(12, tuning),
          subdivisions: subSeg(2, tuning),
          vScale: 0.92,
        },
      ),
    );
    return { skin };
  });
}

// ============================================================================
// 2. VELOCIRAPTOR — AGILE PACK HUNTER WITH FEATHER PLUMES & SICKLE CLAW
// ============================================================================

export function getSculptedRaptorBody(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_raptor_body', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const dr = tuning.dorsalRidge;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.06, z: -0.96, rx: 0.24 * mb, ry: 0.27 * mb, dorsalRidge: 0.38 * dr, flankPinch: 0.08, v: 0.0 },
          { x: 0, y: 0.04, z: -0.4, rx: 0.35 * mb, ry: 0.4 * mb, dorsalRidge: 0.34 * dr, bellyFlat: 0.2, flankPinch: 0.12, v: 0.32 },
          { x: 0, y: 0.03, z: 0.22, rx: 0.38 * mb, ry: 0.43 * mb, dorsalRidge: 0.3 * dr, bellyFlat: 0.24, pearBias: 0.16, ventralKeel: 0.12, v: 0.66 },
          { x: 0, y: 0.17, z: 0.88, rx: 0.24 * mb, ry: 0.27 * mb, dorsalRidge: 0.34 * dr, v: 1.0 },
        ],
        {
          radialSegments: radSeg(18, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 1.18,
          muscleRibs: 0.028 * mb,
        },
      ),
    );
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(s * 0.26 * mb, 0.06, -0.14, 0.19 * mb, 0.29 * mb, 0.35, -0.14, 0, s * 0.12, 10, 7),
        createSculptedEllipsoidGeometry(s * 0.22 * mb, 0.12, 0.46, 0.14 * mb, 0.22 * mb, 0.24, 0.22, s * 0.14, -s * 0.16, 10, 7),
      );
    }
    return { skin };
  });
}

export function getSculptedRaptorHead(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_raptor_head', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const eye: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const mouth: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;
    const cs = tuning.clawToothScale;
    const sz = (z: number) => 0.42 + (z - 0.42) * sl;

    // Graceful S-curved predatory neck rising to jawPivot (0, 0.58, 0.42)
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: -0.12, z: -0.14, rx: 0.23 * hs, ry: 0.25 * hs, dorsalRidge: 0.36 * dr, v: 0.0 },
          { x: 0, y: 0.22, z: 0.04, rx: 0.19 * hs, ry: 0.21 * hs, dorsalRidge: 0.4 * dr, flankPinch: 0.08, v: 0.42 },
          { x: 0, y: 0.56, z: 0.24, rx: 0.18 * hs, ry: 0.195 * hs, dorsalRidge: 0.34 * dr, v: 0.8 },
          { x: 0, y: 0.7, z: 0.42, rx: 0.22 * hs, ry: 0.21 * hs, v: 1.0 },
        ],
        { radialSegments: radSeg(16, tuning), subdivisions: subSeg(2, tuning), vScale: 0.85 },
      ),
    );

    // Sleek razor-narrow dromaeosaur skull with twin brow arches & tapered predatory snout
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.72, z: 0.24, rx: 0.23 * hs, ry: 0.205 * hs, bellyFlat: 0.32, browArch: 0.2, flankPinch: 0.1, v: 0.0 },
          { x: 0, y: 0.73, z: sz(0.56), rx: 0.22 * hs, ry: 0.195 * hs * jd, bellyFlat: 0.54, dorsalRidge: 0.26 * dr, browArch: 0.28, flankPinch: 0.16, v: 0.35 },
          { x: 0, y: 0.69, z: sz(0.94), rx: 0.15 * hs, ry: 0.135 * hs * jd, bellyFlat: 0.6, dorsalRidge: 0.3 * dr, flankPinch: 0.12, v: 0.74 },
          { x: 0, y: 0.66, z: sz(1.28), rx: 0.092 * hs, ry: 0.082 * hs * jd, bellyFlat: 0.56, v: 1.0 },
        ],
        { radialSegments: radSeg(16, tuning), subdivisions: subSeg(3, tuning), vScale: 0.78 },
      ),
    );

    const eyeX = 0.19 * hs;
    const eyeY = 0.78 + (hs - 1) * 0.09;
    const eyeZ = sz(0.62);
    const eyeRad = 0.064 * hs;

    // Sharp lacrimal brow ridges, eyelid collars, nostril bosses & piercing forward-facing eyes
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(
          s * 0.175 * hs,
          0.87 + (hs - 1) * 0.1,
          sz(0.58),
          0.078 * hs,
          0.062 * hs,
          0.2 * sl,
          -0.12,
          s * 0.15,
          0,
          10,
          7,
        ),
        createSculptedEllipsoidGeometry(
          s * 0.085 * hs,
          0.72,
          sz(1.12),
          0.04 * hs,
          0.036 * hs,
          0.075 * sl,
          0.08,
          s * 0.18,
          0,
          8,
          6,
        ),
        createSculptedEyelidRingGeometry(
          s * eyeX,
          eyeY,
          eyeZ,
          eyeRad,
          [s * 0.72, 0.05, 0.66],
          14,
        ),
      );
      eye.push(
        createSculptedEyeGeometry(s * eyeX, eyeY, eyeZ, eyeRad, [s * 0.72, 0.05, 0.66]),
      );
    }

    // Layered swept avian head-crest display plumes & feathered neck mantle!
    membrane.push(
      createLayeredPlumageGeometry(
        [
          [0, 0.88, 0.46],
          [0, 0.85, 0.32],
          [0, 0.76, 0.18],
          [0, 0.52, 0.06],
        ],
        [
          [0, 0.88 + 0.22 * fs, 0.46 - 0.2 * fs],
          [0, 0.85 + 0.28 * fs, 0.32 - 0.34 * fs],
          [0, 0.76 + 0.22 * fs, 0.18 - 0.4 * fs],
          [0, 0.52 + 0.12 * fs, 0.06 - 0.34 * fs],
        ],
        7,
        0.042 * fs,
        0.018,
        0.014,
      ),
    );
    // Lateral cheek & neck ruff feather tufts
    for (const s of [-1, 1]) {
      membrane.push(
        createLayeredPlumageGeometry(
          [
            [s * 0.16 * hs, 0.78, 0.34],
            [s * 0.16 * hs, 0.64, 0.22],
            [s * 0.15 * hs, 0.44, 0.1],
          ],
          [
            [s * (0.22 * hs + 0.06 * fs), 0.84, 0.12 - 0.16 * fs],
            [s * (0.22 * hs + 0.06 * fs), 0.68, 0.0 - 0.18 * fs],
            [s * (0.2 * hs + 0.05 * fs), 0.46, -0.1 - 0.16 * fs],
          ],
          5,
          0.038 * fs,
          s * 0.016,
          0.011,
        ),
      );
    }

    mouth.push(
      createSculptedEllipsoidGeometry(0, 0.62, sz(0.8), 0.12 * hs, 0.036, 0.38 * sl, 0, 0, 0, 10, 6),
    );

    addToothRow(
      bone,
      [0.62, 0.74, 0.86, 0.98, 1.1, 1.2].map(sz),
      [0.145, 0.135, 0.12, 0.105, 0.088, 0.068].map((w) => w * hs),
      0.61,
      0.095,
      true,
      0.017,
      0.026,
      cs,
      tuning,
    );

    return { skin, bone, eye, membrane, mouth };
  });
}

export function getSculptedRaptorJaw(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_raptor_jaw', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const mouth: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const cs = tuning.clawToothScale;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: -0.02 * jd, z: -0.08, rx: 0.175 * hs, ry: 0.098 * hs * jd, bellyFlat: 0.28, v: 0.0 },
          { x: 0, y: -0.03 * jd, z: 0.28 * sl, rx: 0.145 * hs, ry: 0.078 * hs * jd, bellyFlat: 0.34, v: 0.45 },
          { x: 0, y: -0.01 * jd, z: 0.8 * sl, rx: 0.076 * hs, ry: 0.048 * hs * jd, bellyFlat: 0.28, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), vScale: 0.58 },
      ),
    );

    mouth.push(
      createSculptedEllipsoidGeometry(0, 0.02, 0.36 * sl, 0.088 * hs, 0.036, 0.32 * sl, 0.04, 0, 0, 9, 6),
    );

    addToothRow(
      bone,
      [0.22, 0.34, 0.46, 0.58, 0.7].map((z) => z * sl),
      [0.118, 0.108, 0.094, 0.08, 0.06].map((w) => w * hs),
      0.018,
      0.068,
      false,
      0.014,
      0.02,
      cs,
      tuning,
    );

    return { skin, bone, mouth };
  });
}

export function getSculptedRaptorArm(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_raptor_arm', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    const fs = tuning.featureScale;
    const cs = tuning.clawToothScale;
    const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);

    // Agile slashing feathered raptor arm + elbow bulge + 3 razor hook claws
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.04, z: 0.0, rx: 0.095 * lb, ry: 0.1 * lb, v: 0.0 },
          { x: 0, y: -0.24, z: 0.04, rx: 0.074 * lb, ry: 0.078 * lb, v: 0.4 },
          { x: 0, y: -0.36, z: 0.34, rx: 0.06 * lb, ry: 0.062 * lb, v: 0.78 },
          { x: 0, y: -0.44, z: 0.5, rx: 0.052 * lb, ry: 0.044 * lb, v: 1.0 },
        ],
        { radialSegments: radSeg(12, tuning), subdivisions: subSeg(2, tuning), verticalMode: true, vScale: 0.62 },
      ),
    );

    // Dual-layer avian pennaceous winglet plumage (primary + secondary feathers sweeping off forearm & manus!)
    membrane.push(
      createLayeredPlumageGeometry(
        [
          [0, -0.22, 0.04],
          [0, -0.29, 0.2],
          [0, -0.36, 0.35],
          [0, -0.42, 0.47],
        ],
        [
          [0, -0.22 - 0.28 * fs, 0.04 - 0.22 * fs],
          [0, -0.29 - 0.36 * fs, 0.2 - 0.22 * fs],
          [0, -0.36 - 0.38 * fs, 0.35 - 0.18 * fs],
          [0, -0.42 - 0.28 * fs, 0.47 - 0.1 * fs],
        ],
        9,
        0.046 * fs,
        0.016,
        0.011,
      ),
      // Upper covert shingle layer
      createLayeredPlumageGeometry(
        [
          [0, -0.2, 0.05],
          [0, -0.27, 0.22],
          [0, -0.34, 0.38],
        ],
        [
          [0, -0.2 - 0.16 * fs, 0.05 - 0.12 * fs],
          [0, -0.27 - 0.2 * fs, 0.22 - 0.12 * fs],
          [0, -0.34 - 0.18 * fs, 0.38 - 0.1 * fs],
        ],
        6,
        0.042 * fs,
        0.012,
        0.012,
      ),
    );

    for (const ox of [-0.04, 0, 0.04]) {
      bone.push(
        createCurvedSpikeGeometry(
          [ox * lb, -0.43, 0.49],
          [ox * lb, -0.48 - 0.02 * cs, 0.62 + 0.04 * cs],
          [ox * lb, -0.62 - 0.06 * cs, 0.64 + 0.05 * cs],
          0.019 * cs,
          0.026 * cs,
          spikeRadial,
          spikeSteps,
        ),
      );
    }

    return { skin, bone, membrane };
  });
}

export function getSculptedRaptorLegUpper(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_raptor_leg_upper', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    // Spring-loaded leaping thigh from hip (0,0,0) to knee (0, -0.595, 0.107)
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.1, z: -0.02, rx: 0.195 * lb, ry: 0.26 * lb, flankPinch: 0.08, v: 0.0 },
          { x: 0, y: -0.22, z: 0.03, rx: 0.165 * lb, ry: 0.22 * lb, v: 0.42 },
          { x: 0, y: -0.62, z: 0.11, rx: 0.115 * lb, ry: 0.135 * lb, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), verticalMode: true, vScale: 0.68 },
      ),
      createSculptedEllipsoidGeometry(0, -0.18, 0.14 * lb, 0.11 * lb, 0.2, 0.1 * lb, 0.15, 0, 0, 9, 6),
    );
    return { skin };
  });
}

export function getSculptedRaptorLegLower(
  isRight: boolean,
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart(
    `sc_raptor_leg_lower_${isRight ? 'r' : 'l'}`,
    tuning,
    skipCache,
    () => {
      const skin: THREE.BufferGeometry[] = [];
      const bone: THREE.BufferGeometry[] = [];
      const innerSign = isRight ? 1 : -1;
      const lb = tuning.limbBulk;
      const cs = tuning.clawToothScale;
      const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);

      // Crisp avian 3-segment digitigrade shin -> elevated ankle -> slender metatarsus grounded EXACTLY at y = -0.805
      skin.push(
        createLoftedTubeGeometry(
          [
            { x: 0, y: 0.06, z: 0.0, rx: 0.12 * lb, ry: 0.135 * lb, v: 0.0 },
            { x: 0, y: -0.24, z: -0.09, rx: 0.094 * lb, ry: 0.108 * lb, v: 0.32 },
            { x: 0, y: -0.48, z: -0.18, rx: 0.072 * lb, ry: 0.082 * lb, v: 0.64 },
            { x: 0, y: -0.66, z: -0.05, rx: 0.068 * lb, ry: 0.075 * lb, v: 0.85 },
            { x: 0, y: -0.755, z: 0.04, rx: 0.102 * lb, ry: 0.076 * lb, v: 1.0 },
          ],
          { radialSegments: radSeg(13, tuning), subdivisions: subSeg(2, tuning), verticalMode: true, vScale: 0.76 },
        ),
        // Calf muscle, elevated mesotarsal ankle joint & foot pad sitting flush at y = -0.805
        createSculptedEllipsoidGeometry(0, -0.19, -0.14, 0.072 * lb, 0.155, 0.075 * lb, -0.18, 0, 0, 8, 6),
        createSculptedEllipsoidGeometry(0, -0.48, -0.185, 0.068 * lb, 0.062 * lb, 0.068 * lb, 0, 0, 0, 8, 5),
        createSculptedEllipsoidGeometry(0, -0.755, 0.04, 0.118 * lb, 0.05, 0.14, 0, 0, 0, 10, 7),
      );

      // Outer & middle running toes + curved talons
      const outerSign = -innerSign;
      for (const toe of [
        { x: 0.0, len: 0.31, r: 0.044 },
        { x: outerSign * 0.095, len: 0.26, r: 0.039 },
      ]) {
        skin.push(
          createLoftedTubeGeometry(
            [
              { x: toe.x * 0.5, y: -0.765, z: 0.06, rx: toe.r * lb, ry: toe.r, bellyFlat: 0.55, v: 0 },
              { x: toe.x, y: -0.77, z: 0.06 + toe.len, rx: toe.r * 0.72 * lb, ry: toe.r * 0.7, bellyFlat: 0.55, v: 1 },
            ],
            { radialSegments: radSeg(9, tuning), subdivisions: subSeg(1, tuning), vScale: 0.3 },
          ),
        );
        bone.push(
          createCurvedSpikeGeometry(
            [toe.x, -0.765, 0.05 + toe.len],
            [toe.x, -0.755, 0.13 + toe.len + 0.02 * (cs - 1)],
            [toe.x, -0.803, 0.17 + toe.len + 0.04 * (cs - 1)],
            0.023 * cs,
            0.03 * cs,
            spikeRadial,
            spikeSteps,
          ),
        );
      }

      // ICONIC VELOCIRAPTOR RETRACTED SICKLE KILLER CLAW + elevated phalanx housing on inner medial toe!
      skin.push(
        createLoftedTubeGeometry(
          [
            { x: innerSign * 0.05, y: -0.73, z: 0.06, rx: 0.042 * lb, ry: 0.042, v: 0 },
            { x: innerSign * 0.105, y: -0.635, z: 0.195, rx: 0.038 * lb, ry: 0.042, v: 1 },
          ],
          { radialSegments: radSeg(9, tuning), subdivisions: subSeg(1, tuning), vScale: 0.26 },
        ),
        createSculptedEllipsoidGeometry(innerSign * 0.105, -0.635, 0.19, 0.046 * lb, 0.046, 0.052, 0, 0, 0, 8, 6),
      );
      bone.push(
        createCurvedSpikeGeometry(
          [innerSign * 0.105, -0.635, 0.185],
          [innerSign * 0.12, -0.51 + 0.03 * (cs - 1), 0.36 + 0.05 * (cs - 1)],
          [innerSign * 0.12, -0.77 - 0.02 * (cs - 1), 0.43 + 0.08 * (cs - 1)],
          0.03 * cs,
          0.056 * cs,
          Math.max(7, spikeRadial),
          Math.max(6, spikeSteps + 1),
        ),
      );

      return { skin, bone };
    },
  );
}

export function getSculptedRaptorTailBase(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_raptor_tail_base', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const dr = tuning.dorsalRidge;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: 0.14, rx: 0.235 * mb, ry: 0.255 * mb, dorsalRidge: 0.38 * dr, v: 0.0 },
          { x: 0, y: 0.03, z: -0.68 * tl, rx: 0.145 * mb, ry: 0.155 * mb, dorsalRidge: 0.34 * dr, v: 0.5 },
          { x: 0, y: 0.02, z: -1.52 * tl, rx: 0.086 * mb, ry: 0.092 * mb, dorsalRidge: 0.26 * dr, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), vScale: 1.0 },
      ),
    );
    return { skin };
  });
}

export function getSculptedRaptorTailTip(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_raptor_tail_tip', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const fs = tuning.featureScale;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: 0.1, rx: 0.088 * mb, ry: 0.094 * mb, v: 0.0 },
          { x: 0, y: 0.01, z: -0.74 * tl, rx: 0.052 * mb, ry: 0.056 * mb, v: 0.5 },
          { x: 0, y: 0.02, z: -1.52 * tl, rx: 0.02, ry: 0.022, v: 1.0 },
        ],
        { radialSegments: radSeg(11, tuning), subdivisions: subSeg(2, tuning), vScale: 0.86 },
      ),
    );

    // Broad layered avian rudder chevron tail-fan on both sides of the stiffened tail tip
    for (const s of [-1, 1]) {
      membrane.push(
        createLayeredPlumageGeometry(
          [
            [s * 0.032, 0.01, -0.52 * tl],
            [s * 0.03, 0.015, -0.9 * tl],
            [s * 0.025, 0.02, -1.26 * tl],
            [s * 0.014, 0.02, -1.54 * tl],
          ],
          [
            [s * 0.21 * fs, 0.02, -0.72 * tl],
            [s * 0.36 * fs, 0.028, -1.12 * tl],
            [s * 0.32 * fs, 0.028, -1.52 * tl],
            [s * 0.09 * fs, 0.02, -1.84 * tl],
          ],
          9,
          0.054 * fs,
          0.014,
          0.012,
        ),
      );
    }

    return { skin, membrane };
  });
}

// ============================================================================
// 3. TRICERATOPS — ARMORED HORNS & SCALLOPED FRILL TITAN
// ============================================================================

export function getSculptedTrikeBody(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trike_body', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const dr = tuning.dorsalRidge;

    // Rhinoceros-like heavily muscled barrel ribcage, nuchal shoulder hump & deep sacral dome
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.02, z: -1.24, rx: 0.54 * mb, ry: 0.52 * mb, bellyFlat: 0.24, dorsalRidge: 0.22 * dr, cheekBulge: 0.22, gularPouch: 0.14, v: 0.0 },
          { x: 0, y: 0.14, z: -0.62, rx: 0.82 * mb, ry: 0.77 * mb, bellyFlat: 0.28, dorsalRidge: 0.18 * dr, dorsalGroove: 0.14, cheekBulge: 0.18, gularPouch: 0.2, v: 0.28 },
          { x: 0, y: 0.18, z: 0.12, rx: 0.88 * mb, ry: 0.83 * mb, bellyFlat: 0.32, dorsalRidge: 0.16 * dr, dorsalGroove: 0.16, pearBias: -0.08, cheekBulge: 0.18, gularPouch: 0.24, v: 0.58 },
          { x: 0, y: 0.12, z: 0.74, rx: 0.78 * mb, ry: 0.74 * mb, bellyFlat: 0.28, dorsalRidge: 0.22 * dr, gularPouch: 0.2, v: 0.82 },
          { x: 0, y: 0.14, z: 1.18, rx: 0.58 * mb, ry: 0.56 * mb, gularPouch: 0.18, v: 1.0 },
        ],
        {
          radialSegments: radSeg(24, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 1.35,
          muscleRibs: 0.024 * mb,
        },
      ),
    );

    // Massive scapular shoulders, deltoid folds & muscular rump haunches
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(s * 0.58 * mb, 0.12, 0.58, 0.34 * mb, 0.44 * mb, 0.46, 0.16, s * 0.14, -s * 0.14, 12, 8),
        createSculptedEllipsoidGeometry(s * 0.56 * mb, 0.1, -0.58, 0.34 * mb, 0.46 * mb, 0.5, -0.14, 0, s * 0.12, 12, 8),
      );
    }

    // Armored dorsal osteoderm scute rosettes along the spine and sacral flanks
    if (dr > 0.08) {
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const z = -0.94 + t * 1.84;
        const y = (0.82 + Math.sin(t * Math.PI) * 0.14) * (0.45 + 0.55 * mb);
        bone.push(
          createSculptedEllipsoidGeometry(0, y, z, 0.08 * dr, 0.055 * dr, 0.12, 0, 0, 0, 9, 6),
        );
      }
    }

    return { skin, bone };
  });
}

export function getSculptedTrikeHead(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trike_head', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const eye: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const fs = tuning.featureScale;
    const cs = tuning.clawToothScale;
    const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);
    const sz = (z: number) => 0.72 + (z - 0.72) * sl;

    // Massive ball-and-socket occipital neck collar + broad ceratopsian skull + deep rostral nasal bridge
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: -0.04, z: -0.24, rx: 0.54 * hs, ry: 0.52 * hs, gularPouch: 0.24, cheekBulge: 0.18, v: 0.0 },
          { x: 0, y: 0.06, z: 0.36, rx: 0.51 * hs, ry: 0.47 * hs * jd, bellyFlat: 0.3, browArch: 0.18, cheekBulge: 0.24, gularPouch: 0.18, v: 0.32 },
          { x: 0, y: 0.09, z: sz(0.84), rx: 0.4 * hs, ry: 0.38 * hs * jd, bellyFlat: 0.46, dorsalRidge: 0.3, cheekBulge: 0.2, flankPinch: 0.12, v: 0.66 },
          { x: 0, y: 0.05, z: sz(1.24), rx: 0.28 * hs, ry: 0.28 * hs * jd, bellyFlat: 0.54, dorsalRidge: 0.4, v: 0.88 },
          { x: 0, y: -0.06, z: sz(1.48), rx: 0.15 * hs, ry: 0.19 * hs * jd, bellyFlat: 0.5, v: 1.0 },
        ],
        { radialSegments: radSeg(20, tuning), subdivisions: subSeg(3, tuning), vScale: 0.94 },
      ),
    );

    // Sweeping iconic domed armored bone frill with raised radial ribs & parietal shield contour
    const innerFrill: [number, number, number][] = [];
    const outerFrill: [number, number, number][] = [];
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const a = -Math.PI * 0.64 + (i / steps) * Math.PI * 1.28;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      innerFrill.push([sinA * 0.36 * hs, 0.14 + cosA * 0.29 * hs, 0.46 - cosA * 0.06]);
      outerFrill.push([
        sinA * 1.0 * hs * fs,
        0.35 + cosA * 0.86 * hs * fs,
        0.15 - cosA * 0.39 * fs + Math.abs(sinA) * 0.15,
      ]);
    }
    membrane.push(
      createMembraneGeometry(innerFrill, outerFrill, 0.175, 0.082, 4, 11, 0.028),
    );

    // Sculpted parietal frill shield bosses & 13 scalloped ivory epoccipital hornlets ringing the outer edge
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(
          s * 0.38 * hs * fs,
          0.54 * hs * fs,
          0.16,
          0.22 * hs * fs,
          0.24 * hs * fs,
          0.075,
          -0.38,
          s * 0.24,
          0,
          10,
          7,
        ),
      );
    }

    const epCount = 12;
    for (let i = 0; i <= epCount; i++) {
      const a = -Math.PI * 0.6 + (i / epCount) * Math.PI * 1.2;
      const sinA = Math.sin(a);
      const cosA = Math.cos(a);
      const bx = sinA * 0.96 * hs * fs;
      const by = 0.35 + cosA * 0.83 * hs * fs;
      const bz = 0.15 - cosA * 0.38 * fs + Math.abs(sinA) * 0.15;
      bone.push(
        createCurvedSpikeGeometry(
          [bx, by, bz],
          [bx + sinA * 0.09 * cs, by + cosA * 0.09 * cs, bz - 0.04],
          [bx + sinA * 0.165 * cs, by + cosA * 0.155 * cs, bz - 0.095],
          0.058 * cs,
          0.052 * cs,
          6,
          3,
        ),
      );
    }

    const eyeX = 0.4 * hs;
    const eyeY = 0.18 + (hs - 1) * 0.06;
    const eyeZ = sz(0.76);
    const eyeRad = 0.074 * hs;

    // Twin monumental forward-swept curved brow horns + keratin basal cuffs + cheek jugal spikes + eyelid collars
    for (const s of [-1, 1]) {
      // Sculpted basal horn sheath collar
      skin.push(
        createSculptedEllipsoidGeometry(
          s * 0.28 * hs,
          0.44 * hs,
          0.62,
          0.145 * hs,
          0.145 * hs,
          0.18,
          -0.25,
          s * 0.15,
          0,
          10,
          7,
        ),
        // Heavy brow sockets & eyelid ring
        createSculptedEllipsoidGeometry(s * 0.39 * hs, 0.29 * hs, sz(0.72), 0.11 * hs, 0.085 * hs, 0.18, 0, s * 0.12, 0, 10, 7),
        createSculptedEyelidRingGeometry(
          s * eyeX,
          eyeY,
          eyeZ,
          eyeRad,
          [s * 0.85, 0.04, 0.45],
          14,
        ),
      );

      // Fluted forward-curved supraorbital horn
      bone.push(
        createCurvedSpikeGeometry(
          [s * 0.28 * hs, 0.44 * hs, 0.62],
          [s * 0.38 * hs, 0.58 * hs + 0.06 * (cs - 1), 0.62 + 0.58 * cs * fs],
          [s * 0.34 * hs, 0.7 * hs + 0.12 * (cs - 1), 0.62 + 1.2 * cs * fs],
          0.12 * hs * (0.7 + 0.3 * cs),
          0.125 * hs * (0.7 + 0.3 * cs),
          Math.max(9, spikeRadial + 2),
          Math.max(6, spikeSteps + 2),
        ),
        // Epijugal cheek horn spur
        createCurvedSpikeGeometry(
          [s * 0.42 * hs, -0.02, 0.52],
          [s * 0.54 * hs, -0.08, 0.5],
          [s * 0.62 * hs, -0.14, 0.48],
          0.065 * cs,
          0.07 * cs,
          6,
          3,
        ),
      );
      eye.push(
        createSculptedEyeGeometry(s * eyeX, eyeY, eyeZ, eyeRad, [s * 0.85, 0.04, 0.45]),
      );
    }

    // Sharp nasal horn on snout bridge
    bone.push(
      createCurvedSpikeGeometry(
        [0, 0.26 * hs, sz(1.18)],
        [0, 0.45 * hs + 0.08 * (cs - 1), sz(1.32)],
        [0, 0.6 * hs + 0.16 * (cs - 1), sz(1.44)],
        0.088 * cs,
        0.105 * cs,
        Math.max(8, spikeRadial),
        Math.max(5, spikeSteps),
      ),
      // Hooked keratin parrot upper beak tip
      createCurvedSpikeGeometry(
        [0, 0.06, sz(1.36)],
        [0, -0.02, sz(1.56)],
        [0, -0.19, sz(1.59)],
        0.135 * hs,
        0.155 * hs,
        8,
        4,
      ),
    );

    return { skin, bone, eye, membrane };
  });
}

export function getSculptedTrikeJaw(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trike_jaw', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: -0.08, rx: 0.27 * hs, ry: 0.15 * hs * jd, bellyFlat: 0.36, v: 0.0 },
          { x: 0, y: -0.02 * jd, z: 0.34 * sl, rx: 0.21 * hs, ry: 0.12 * hs * jd, bellyFlat: 0.42, v: 0.55 },
          { x: 0, y: -0.01 * jd, z: 0.66 * sl, rx: 0.125 * hs, ry: 0.095 * hs * jd, bellyFlat: 0.32, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), vScale: 0.52 },
      ),
    );
    bone.push(
      createCurvedSpikeGeometry(
        [0, -0.02, 0.56 * sl],
        [0, 0.01, 0.72 * sl],
        [0, 0.08, 0.79 * sl],
        0.115 * hs,
        0.095 * hs,
        8,
        4,
      ),
    );

    return { skin, bone };
  });
}

export function getSculptedTrikeLegUpper(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trike_leg_upper', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    // Heavy columnar armored upper leg from hip (0,0,0) to knee (0, -0.60, -0.02)
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.14, z: 0.0, rx: 0.3 * lb, ry: 0.33 * lb, v: 0.0 },
          { x: 0, y: -0.24, z: -0.01, rx: 0.26 * lb, ry: 0.28 * lb, flankPinch: 0.06, v: 0.48 },
          { x: 0, y: -0.64, z: -0.02, rx: 0.215 * lb, ry: 0.225 * lb, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), verticalMode: true, vScale: 0.68 },
      ),
      createSculptedEllipsoidGeometry(0, -0.58, 0.04, 0.18 * lb, 0.15 * lb, 0.16 * lb, 0, 0, 0, 9, 6),
    );
    return { skin };
  });
}

export function getSculptedTrikeLegLower(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trike_leg_lower', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    const cs = tuning.clawToothScale;

    // Sturdy elephantine/rhino pillar lower leg with digital fat pad grounded EXACTLY at y = -0.60
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.06, z: 0.0, rx: 0.22 * lb, ry: 0.23 * lb, v: 0.0 },
          { x: 0, y: -0.26, z: 0.015, rx: 0.2 * lb, ry: 0.21 * lb, flankPinch: 0.06, v: 0.5 },
          { x: 0, y: -0.52, z: 0.035, rx: 0.24 * lb, ry: 0.24 * lb, bellyFlat: 0.35, v: 0.9 },
          { x: 0, y: -0.6, z: 0.04, rx: 0.25 * lb, ry: 0.25 * lb, bellyFlat: 0.45, v: 1.0 },
        ],
        { radialSegments: radSeg(15, tuning), subdivisions: subSeg(2, tuning), verticalMode: true, vScale: 0.64 },
      ),
      // Thick plantar digital cushion pad
      createSculptedEllipsoidGeometry(0, -0.54, 0.04, 0.24 * lb, 0.06, 0.24 * lb, 0, 0, 0, 11, 7),
    );

    // 4 broad ivory hoof-claws splayed around the front arc of the ceratopsian foot
    for (const ang of [-0.72, -0.24, 0.24, 0.72]) {
      const hx = Math.sin(ang) * 0.23 * lb;
      const hz = 0.04 + Math.cos(ang) * 0.23 * lb;
      bone.push(
        createSculptedEllipsoidGeometry(
          hx,
          -0.545,
          hz,
          0.068 * cs,
          0.054,
          0.078 * cs,
          0,
          ang,
          0,
          9,
          6,
        ),
      );
    }

    return { skin, bone };
  });
}

export function getSculptedTrikeTailBase(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trike_tail_base', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const dr = tuning.dorsalRidge;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.04, z: 0.18, rx: 0.47 * mb, ry: 0.45 * mb, dorsalRidge: 0.24 * dr, v: 0.0 },
          { x: 0, y: -0.02, z: -0.46 * tl, rx: 0.32 * mb, ry: 0.31 * mb, dorsalRidge: 0.26 * dr, v: 0.5 },
          { x: 0, y: -0.06, z: -1.14 * tl, rx: 0.205 * mb, ry: 0.205 * mb, dorsalRidge: 0.22 * dr, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), vScale: 0.88 },
      ),
    );
    return { skin };
  });
}

export function getSculptedTrikeTailTip(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_trike_tail_tip', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: 0.1, rx: 0.205 * mb, ry: 0.205 * mb, v: 0.0 },
          { x: 0, y: -0.04, z: -0.52 * tl, rx: 0.115 * mb, ry: 0.115 * mb, v: 0.52 },
          { x: 0, y: -0.08, z: -1.08 * tl, rx: 0.032, ry: 0.032, v: 1.0 },
        ],
        { radialSegments: radSeg(11, tuning), subdivisions: subSeg(2, tuning), vScale: 0.72 },
      ),
    );
    return { skin };
  });
}

// ============================================================================
// 4. SPINOSAURUS — MONUMENTAL NEURAL-SPINE SAIL & AQUATIC PADDLE TAIL
// ============================================================================

export function getSculptedSpinoBody(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_spino_body', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];

    const mb = tuning.muscleBulk;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;

    // Long, low-slung streamlined amphibious carnivore torso with dense ribcage & caudofemoral hip transition
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.05, z: -1.3, rx: 0.41 * mb, ry: 0.44 * mb, dorsalRidge: 0.4 * dr, cheekBulge: 0.26, gularPouch: 0.12, v: 0.0 },
          { x: 0, y: 0.03, z: -0.56, rx: 0.59 * mb, ry: 0.65 * mb, dorsalRidge: 0.34 * dr, bellyFlat: 0.22, cheekBulge: 0.18, gularPouch: 0.16, v: 0.3 },
          { x: 0, y: 0.06, z: 0.24, rx: 0.63 * mb, ry: 0.69 * mb, dorsalRidge: 0.32 * dr, bellyFlat: 0.24, pearBias: 0.14, gularPouch: 0.18, ventralKeel: 0.1, v: 0.64 },
          { x: 0, y: 0.3, z: 1.26, rx: 0.39 * mb, ry: 0.43 * mb, dorsalRidge: 0.36 * dr, gularPouch: 0.14, v: 1.0 },
        ],
        {
          radialSegments: radSeg(22, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 1.44,
          muscleRibs: 0.028 * mb,
        },
      ),
    );

    // Muscular grappling shoulders & amphibious hip haunches
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(s * 0.43 * mb, 0.18, 0.62, 0.24 * mb, 0.35 * mb, 0.4, 0.2, s * 0.16, -s * 0.18, 10, 7),
        createSculptedEllipsoidGeometry(s * 0.45 * mb, 0.04, -0.24, 0.28 * mb, 0.4 * mb, 0.46, -0.15, 0, s * 0.12, 10, 7),
      );
    }

    // Monumental M-notched ribbed Spinosaurus aegyptiacus dorsal sail with 13 sculpted neural-spine bone rays!
    const sailInner: [number, number, number][] = [];
    const sailOuter: [number, number, number][] = [];
    const spineCount = 14;
    for (let i = 0; i <= spineCount; i++) {
      const t = i / spineCount;
      const z = -1.24 + t * 2.3;
      const arc = Math.sin(t * Math.PI);
      // Characteristic M-shaped twin-peak profile from modern Ibrahim et al. reconstructions
      const dip = 1 - 0.18 * Math.exp(-Math.pow((t - 0.46) * 5.8, 2));
      const rearPeak = 1 + 0.08 * Math.exp(-Math.pow((t - 0.25) * 6.0, 2));
      const baseY = (0.48 + arc * 0.16) * (0.5 + 0.5 * mb);
      const topY = baseY + (0.28 + arc * 1.56) * dip * rearPeak * fs;
      sailInner.push([0, baseY, z]);
      sailOuter.push([0, topY, z]);

      if (i > 0 && i < spineCount) {
        bone.push(
          createCurvedSpikeGeometry(
            [0, baseY + 0.02, z],
            [0, (baseY + topY) * 0.54, z - 0.03],
            [0, topY + 0.065 * fs, z - 0.05],
            0.035,
            0.048,
            6,
            4,
          ),
        );
      }
    }
    membrane.push(
      createMembraneGeometry(sailInner, sailOuter, 0.155, 0.038, 5, 14, 0.034),
    );

    return { skin, bone, membrane };
  });
}

export function getSculptedSpinoHead(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_spino_head', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const eye: THREE.BufferGeometry[] = [];
    const mouth: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;
    const cs = tuning.clawToothScale;
    const sz = (z: number) => 0.8 + (z - 0.8) * sl;

    // Long muscular heron/pelican-like S-curved neck with throat gular pouch rising to jawPivot (0, 0.36, 0.80)
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: -0.14, z: -0.18, rx: 0.38 * hs, ry: 0.41 * hs, dorsalRidge: 0.36 * dr, gularPouch: 0.22, v: 0.0 },
          { x: 0, y: 0.18, z: 0.3, rx: 0.32 * hs, ry: 0.36 * hs, dorsalRidge: 0.38 * dr, gularPouch: 0.24, flankPinch: 0.08, v: 0.5 },
          { x: 0, y: 0.48, z: 0.76, rx: 0.31 * hs, ry: 0.32 * hs, dorsalRidge: 0.32 * dr, gularPouch: 0.14, v: 1.0 },
        ],
        { radialSegments: radSeg(18, tuning), subdivisions: subSeg(2, tuning), vScale: 0.9 },
      ),
    );

    // Iconic elongated narrow piscivorous Spinosaur skull with sub-terminal notch & flared terminal fish-trap rosette!
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.52, z: 0.62, rx: 0.33 * hs, ry: 0.3 * hs * jd, bellyFlat: 0.36, dorsalRidge: 0.32 * dr, browArch: 0.24, cheekBulge: 0.18, flankPinch: 0.12, v: 0.0 },
          { x: 0, y: 0.53, z: sz(1.02), rx: 0.23 * hs, ry: 0.22 * hs * jd, bellyFlat: 0.56, dorsalRidge: 0.48 * dr, browArch: 0.24, flankPinch: 0.16, v: 0.3 },
          { x: 0, y: 0.47, z: sz(1.48), rx: 0.155 * hs, ry: 0.15 * hs * jd, bellyFlat: 0.66, dorsalRidge: 0.38 * dr, flankPinch: 0.14, v: 0.65 },
          { x: 0, y: 0.46, z: sz(1.9), rx: 0.2 * hs, ry: 0.158 * hs * jd, bellyFlat: 0.62, cheekBulge: 0.18, v: 0.9 },
          { x: 0, y: 0.43, z: sz(2.1), rx: 0.128 * hs, ry: 0.108 * hs * jd, bellyFlat: 0.56, v: 1.0 },
        ],
        { radialSegments: radSeg(18, tuning), subdivisions: subSeg(3, tuning), vScale: 1.08 },
      ),
    );

    // Iconic fluted midline nasal crest just ahead of the orbits
    bone.push(
      createCurvedSpikeGeometry(
        [0, 0.72 * hs, sz(1.0)],
        [0, (0.72 + 0.24 * fs) * hs, sz(1.08)],
        [0, (0.72 + 0.18 * fs) * hs, sz(1.28)],
        0.044 * hs,
        0.15 * fs,
        6,
        4,
      ),
    );

    const eyeX = 0.255 * hs;
    const eyeY = 0.64 + (hs - 1) * 0.1;
    const eyeZ = sz(0.95);
    const eyeRad = 0.074 * hs;

    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(s * 0.23 * hs, 0.73, sz(0.95), 0.078 * hs, 0.062 * hs, 0.19, -0.1, s * 0.16, 0, 9, 6),
        // High retracted nostrils positioned mid-snout (allows breathing while snout is submerged!)
        createSculptedEllipsoidGeometry(s * 0.115 * hs, 0.57, sz(1.28), 0.038 * hs, 0.036 * hs, 0.085, 0.08, s * 0.15, 0, 8, 5),
        createSculptedEyelidRingGeometry(
          s * eyeX,
          eyeY,
          eyeZ,
          eyeRad,
          [s * 0.76, 0.12, 0.62],
          14,
        ),
      );
      eye.push(
        createSculptedEyeGeometry(s * eyeX, eyeY, eyeZ, eyeRad, [s * 0.76, 0.12, 0.62]),
      );
    }

    mouth.push(
      createSculptedEllipsoidGeometry(0, 0.41, sz(1.42), 0.135 * hs, 0.042, 0.58 * sl, 0, 0, 0, 10, 6),
    );

    // Conical interlocking fish-catching fangs along the crocodilian snout & enlarged terminal rosette fangs
    addToothRow(
      bone,
      [1.04, 1.18, 1.32, 1.46, 1.6, 1.76, 1.92].map(sz),
      [0.185, 0.165, 0.145, 0.135, 0.14, 0.165, 0.138].map((w) => w * hs),
      0.39,
      0.14,
      true,
      0.023,
      0.015,
      cs,
      tuning,
    );

    return { skin, bone, eye, mouth };
  });
}

export function getSculptedSpinoJaw(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_spino_jaw', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const mouth: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const cs = tuning.clawToothScale;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: -0.02 * jd, z: -0.08, rx: 0.245 * hs, ry: 0.135 * hs * jd, bellyFlat: 0.32, v: 0.0 },
          { x: 0, y: -0.04 * jd, z: 0.42 * sl, rx: 0.165 * hs, ry: 0.105 * hs * jd, bellyFlat: 0.38, v: 0.4 },
          { x: 0, y: -0.02 * jd, z: 0.94 * sl, rx: 0.135 * hs, ry: 0.088 * hs * jd, bellyFlat: 0.32, v: 0.8 },
          { x: 0, y: -0.01 * jd, z: 1.2 * sl, rx: 0.115 * hs, ry: 0.072 * hs * jd, bellyFlat: 0.28, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), vScale: 0.78 },
      ),
    );

    mouth.push(
      createSculptedEllipsoidGeometry(0, 0.03, 0.56 * sl, 0.105 * hs, 0.042, 0.5 * sl, 0, 0, 0, 9, 6),
    );

    addToothRow(
      bone,
      [0.3, 0.46, 0.62, 0.78, 0.94, 1.1].map((z) => z * sl),
      [0.145, 0.128, 0.118, 0.112, 0.114, 0.095].map((w) => w * hs),
      0.022,
      0.098,
      false,
      0.019,
      0.012,
      cs,
      tuning,
    );

    return { skin, bone, mouth };
  });
}

export function getSculptedSpinoArm(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_spino_arm', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    const cs = tuning.clawToothScale;
    const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);

    // Long heavy fish-grappling arms with muscular elbow & 3 oversized sickle hook claws
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.06, z: 0.0, rx: 0.145 * lb, ry: 0.155 * lb, v: 0.0 },
          { x: 0, y: -0.32, z: 0.06, rx: 0.115 * lb, ry: 0.125 * lb, v: 0.42 },
          { x: 0, y: -0.52, z: 0.4, rx: 0.094 * lb, ry: 0.098 * lb, v: 0.8 },
          { x: 0, y: -0.58, z: 0.56, rx: 0.084 * lb, ry: 0.068 * lb, v: 1.0 },
        ],
        { radialSegments: radSeg(12, tuning), subdivisions: subSeg(2, tuning), verticalMode: true, vScale: 0.68 },
      ),
      createSculptedEllipsoidGeometry(0, -0.3, 0.03, 0.11 * lb, 0.12 * lb, 0.12 * lb, 0.18, 0, 0, 9, 6),
    );

    for (const ox of [-0.058, 0, 0.058]) {
      bone.push(
        createCurvedSpikeGeometry(
          [ox * lb, -0.57, 0.55],
          [ox * lb, -0.63 - 0.03 * cs, 0.74 + 0.05 * cs],
          [ox * lb, -0.8 - 0.07 * cs, 0.76 + 0.06 * cs],
          0.029 * cs,
          0.038 * cs,
          spikeRadial,
          spikeSteps,
        ),
      );
    }

    return { skin, bone };
  });
}

export function getSculptedSpinoLegUpper(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_spino_leg_upper', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.14, z: -0.02, rx: 0.285 * lb, ry: 0.36 * lb, flankPinch: 0.08, v: 0.0 },
          { x: 0, y: -0.32, z: 0.03, rx: 0.235 * lb, ry: 0.29 * lb, v: 0.46 },
          { x: 0, y: -0.8, z: 0.1, rx: 0.165 * lb, ry: 0.185 * lb, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), verticalMode: true, vScale: 0.76 },
      ),
      createSculptedEllipsoidGeometry(0, -0.24, 0.18 * lb, 0.15 * lb, 0.26, 0.13 * lb, 0.14, 0, 0, 9, 6),
    );
    return { skin };
  });
}

export function getSculptedSpinoLegLower(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_spino_leg_lower', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    const cs = tuning.clawToothScale;
    const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);

    // Grounded EXACTLY at y = -0.99
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.08, z: 0.0, rx: 0.165 * lb, ry: 0.185 * lb, v: 0.0 },
          { x: 0, y: -0.34, z: -0.09, rx: 0.135 * lb, ry: 0.155 * lb, v: 0.38 },
          { x: 0, y: -0.68, z: -0.14, rx: 0.112 * lb, ry: 0.125 * lb, v: 0.74 },
          { x: 0, y: -0.92, z: -0.01, rx: 0.175 * lb, ry: 0.135 * lb, v: 1.0 },
        ],
        { radialSegments: radSeg(13, tuning), subdivisions: subSeg(2, tuning), verticalMode: true, vScale: 0.82 },
      ),
      createSculptedEllipsoidGeometry(0, -0.24, -0.15, 0.095 * lb, 0.2, 0.095 * lb, -0.15, 0, 0, 9, 6),
      createSculptedEllipsoidGeometry(0, -0.9, 0.04, 0.225 * lb, 0.09, 0.245, 0, 0, 0, 12, 8),
    );

    const toes = [
      { x: -0.15, len: 0.35, r: 0.065 },
      { x: 0.0, len: 0.41, r: 0.072 },
      { x: 0.15, len: 0.35, r: 0.065 },
    ];
    for (const toe of toes) {
      skin.push(
        createLoftedTubeGeometry(
          [
            { x: toe.x * 0.55, y: -0.92, z: 0.06, rx: toe.r * lb, ry: toe.r * 0.9, bellyFlat: 0.55, v: 0 },
            { x: toe.x * 1.15, y: -0.935, z: 0.06 + toe.len, rx: toe.r * 0.66 * lb, ry: toe.r * 0.6, bellyFlat: 0.55, v: 1 },
          ],
          { radialSegments: radSeg(9, tuning), subdivisions: subSeg(1, tuning), vScale: 0.35 },
        ),
      );
      bone.push(
        createCurvedSpikeGeometry(
          [toe.x * 1.15, -0.925, 0.05 + toe.len],
          [toe.x * 1.2, -0.915, 0.14 + toe.len + 0.02 * (cs - 1)],
          [toe.x * 1.22, -0.988, 0.2 + toe.len + 0.05 * (cs - 1)],
          0.033 * cs,
          0.042 * cs,
          spikeRadial,
          spikeSteps,
        ),
      );
    }

    // Subtle amphibious inter-toe webbing between splayed digits
    for (const s of [-1, 1]) {
      membrane.push(
        createMembraneGeometry(
          [
            [0, -0.955, 0.12],
            [0, -0.96, 0.32],
          ],
          [
            [s * 0.09, -0.955, 0.12],
            [s * 0.15, -0.96, 0.3],
          ],
          0.018,
          0.01,
          2,
          2,
          0.004,
        ),
      );
    }

    return { skin, bone, membrane };
  });
}

export function getSculptedSpinoTailBase(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_spino_tail_base', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;

    // Tall laterally-compressed caudofemoral tail base supporting the aquatic neural-spine paddle
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.02, z: 0.2, rx: 0.4 * mb, ry: 0.45 * mb, dorsalRidge: 0.42 * dr, cheekBulge: 0.28, v: 0.0 },
          { x: 0, y: 0.02, z: -0.64 * tl, rx: 0.27 * mb, ry: 0.37 * mb, dorsalRidge: 0.48 * dr, cheekBulge: 0.16, v: 0.5 },
          { x: 0, y: 0.02, z: -1.54 * tl, rx: 0.18 * mb, ry: 0.31 * mb, dorsalRidge: 0.52 * dr, v: 1.0 },
        ],
        { radialSegments: radSeg(16, tuning), subdivisions: subSeg(2, tuning), vScale: 1.04 },
      ),
    );

    // Tall dorsal + ventral paddle fin beginning on tail base (Ibrahim et al. 2020 newt-like caudal fin!)
    membrane.push(
      createMembraneGeometry(
        [
          [0, 0.36, 0.04],
          [0, 0.32, -0.52 * tl],
          [0, 0.27, -1.04 * tl],
          [0, 0.24, -1.52 * tl],
        ],
        [
          [0, 0.36 + 0.26 * fs, 0.02],
          [0, 0.32 + 0.46 * fs, -0.52 * tl],
          [0, 0.27 + 0.58 * fs, -1.04 * tl],
          [0, 0.24 + 0.58 * fs, -1.52 * tl],
        ],
        0.095,
        0.028,
        3,
        9,
        0.02,
      ),
      createMembraneGeometry(
        [
          [0, -0.26, -0.32 * tl],
          [0, -0.24, -0.92 * tl],
          [0, -0.22, -1.52 * tl],
        ],
        [
          [0, -0.26 - 0.12 * fs, -0.34 * tl],
          [0, -0.24 - 0.22 * fs, -0.94 * tl],
          [0, -0.22 - 0.28 * fs, -1.52 * tl],
        ],
        0.072,
        0.022,
        2,
        6,
        0.014,
      ),
    );

    return { skin, membrane };
  });
}

export function getSculptedSpinoTailTip(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_spino_tail_tip', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: 0.12, rx: 0.18 * mb, ry: 0.29 * mb, dorsalRidge: 0.5 * dr, v: 0.0 },
          { x: 0, y: 0.0, z: -0.78 * tl, rx: 0.105 * mb, ry: 0.2 * mb, dorsalRidge: 0.44 * dr, v: 0.5 },
          { x: 0, y: 0.0, z: -1.78 * tl, rx: 0.03, ry: 0.055, v: 1.0 },
        ],
        { radialSegments: radSeg(13, tuning), subdivisions: subSeg(2, tuning), vScale: 1.0 },
      ),
    );

    // Iconic Spinosaurus eel/newt-like continuous aquatic sculling paddle fin (dorsal + ventral lobes!)
    membrane.push(
      createMembraneGeometry(
        [
          [0, 0.22, 0.04],
          [0, 0.17, -0.58 * tl],
          [0, 0.11, -1.24 * tl],
          [0, 0.03, -1.76 * tl],
        ],
        [
          [0, 0.22 + 0.58 * fs, 0.02],
          [0, 0.17 + 0.6 * fs, -0.62 * tl],
          [0, 0.11 + 0.44 * fs, -1.32 * tl],
          [0, 0.07, -1.96 * tl],
        ],
        0.082,
        0.022,
        3,
        9,
        0.02,
      ),
      createMembraneGeometry(
        [
          [0, -0.2, 0.04],
          [0, -0.15, -0.58 * tl],
          [0, -0.09, -1.24 * tl],
          [0, -0.03, -1.76 * tl],
        ],
        [
          [0, -0.2 - 0.3 * fs, 0.02],
          [0, -0.15 - 0.34 * fs, -0.62 * tl],
          [0, -0.09 - 0.28 * fs, -1.32 * tl],
          [0, -0.06, -1.94 * tl],
        ],
        0.07,
        0.018,
        3,
        8,
        0.015,
      ),
    );

    return { skin, membrane };
  });
}
