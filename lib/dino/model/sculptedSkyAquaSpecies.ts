import * as THREE from 'three';
import { AnatomyTuningParams, DEFAULT_ANATOMY_TUNING } from './anatomyTuning';
import {
  createCurvedSpikeGeometry,
  createLoftedTubeGeometry,
  createMembraneGeometry,
  createSculptedEllipsoidGeometry,
  createSculptedEyeGeometry,
  createSculptedEyelidRingGeometry,
} from './proceduralMesh';
import {
  buildCachedSculptedPart,
  getDetailMetrics,
  radSeg,
  SculptedPartGeo,
  subSeg,
} from './sculptedLandSpecies';

function addAquaTeeth(
  out: THREE.BufferGeometry[],
  zPositions: number[],
  halfWidths: number[],
  baseY: number,
  toothLen: number,
  pointDown: boolean,
  baseRadius: number,
  scale = 1.0,
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
): void {
  const dirY = pointDown ? -1 : 1;
  const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);
  for (let i = 0; i < zPositions.length; i++) {
    const z = zPositions[i];
    const w = halfWidths[i];
    const len = toothLen * scale;
    const rad = baseRadius * (0.8 + 0.22 * scale);
    for (const s of [-1, 1]) {
      out.push(
        createCurvedSpikeGeometry(
          [s * w, baseY, z],
          [s * w * 0.96, baseY + dirY * len * 0.55, z - 0.018],
          [s * w * 0.88, baseY + dirY * len, z - 0.032],
          rad,
          rad * 1.18,
          Math.max(5, spikeRadial - 1),
          Math.max(3, spikeSteps),
        ),
      );
    }
  }
}

// ============================================================================
// 5. PTERANODON — AERODYNAMIC SKY SOVEREIGN WITH VEINED PATAGIUM WINGS
// ============================================================================

export function getSculptedPteraBody(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_ptera_body', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const dr = tuning.dorsalRidge;

    // Streamlined pycnofiber-insulated flight torso with deep avian sternum keel & narrow pelvis
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.04, z: -0.74, rx: 0.21 * mb, ry: 0.21 * mb, dorsalRidge: 0.24 * dr, v: 0.0 },
          { x: 0, y: 0.02, z: -0.18, rx: 0.38 * mb, ry: 0.37 * mb, dorsalRidge: 0.22 * dr, pearBias: 0.18, gularPouch: 0.14, ventralKeel: 0.22, v: 0.38 },
          { x: 0, y: 0.06, z: 0.34, rx: 0.45 * mb, ry: 0.42 * mb, dorsalRidge: 0.2 * dr, pearBias: 0.24, gularPouch: 0.18, ventralKeel: 0.28, v: 0.72 },
          { x: 0, y: 0.2, z: 0.78, rx: 0.26 * mb, ry: 0.26 * mb, dorsalRidge: 0.26 * dr, gularPouch: 0.12, v: 1.0 },
        ],
        {
          radialSegments: radSeg(18, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 1.14,
          muscleRibs: 0.018 * mb,
        },
      ),
    );
    // Flight pectoral wing-root muscle girdles & supracoracoideus chest bosses
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(s * 0.29 * mb, 0.04, 0.34, 0.19 * mb, 0.22 * mb, 0.28, 0.15, s * 0.18, -s * 0.18, 10, 7),
      );
    }
    return { skin };
  });
}

export function getSculptedPteraHead(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_ptera_head', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const eye: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;
    const sz = (z: number) => 0.48 + (z - 0.48) * sl;

    // Aerodynamic neck rising to jawPivot (0, 0.16, 0.48)
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: -0.08, z: -0.14, rx: 0.225 * hs, ry: 0.225 * hs, dorsalRidge: 0.24 * dr, v: 0.0 },
          { x: 0, y: 0.1, z: 0.18, rx: 0.195 * hs, ry: 0.205 * hs, dorsalRidge: 0.28 * dr, v: 0.5 },
          { x: 0, y: 0.28, z: 0.46, rx: 0.215 * hs, ry: 0.225 * hs, v: 1.0 },
        ],
        { radialSegments: radSeg(15, tuning), subdivisions: subSeg(2, tuning), vScale: 0.72 },
      ),
    );

    // Sleek skull tapering into razor-sharp keratin sky-beak
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.32, z: 0.26, rx: 0.215 * hs, ry: 0.215 * hs, dorsalRidge: 0.48 * dr, browArch: 0.18, v: 0.0 },
          { x: 0, y: 0.31, z: sz(0.62), rx: 0.175 * hs, ry: 0.175 * hs * jd, dorsalRidge: 0.52 * dr, bellyFlat: 0.52, flankPinch: 0.14, v: 0.6 },
          { x: 0, y: 0.26, z: sz(0.92), rx: 0.115 * hs, ry: 0.125 * hs * jd, dorsalRidge: 0.48 * dr, bellyFlat: 0.62, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), vScale: 0.58 },
      ),
    );

    // Long razor-sharp keratin upper beak
    bone.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.27, z: sz(0.84), rx: 0.118 * hs, ry: 0.12 * hs * jd, dorsalRidge: 0.55, bellyFlat: 0.68, v: 0.0 },
          { x: 0, y: 0.24, z: sz(1.38), rx: 0.07 * hs, ry: 0.076 * hs * jd, dorsalRidge: 0.6, bellyFlat: 0.72, v: 0.55 },
          { x: 0, y: 0.22, z: sz(1.94), rx: 0.015, ry: 0.018, v: 1.0 },
        ],
        { radialSegments: radSeg(12, tuning), subdivisions: subSeg(2, tuning), vScale: 0.82 },
      ),
    );

    // Iconic swept-back Pteranodon blade cranial crest!
    membrane.push(
      createMembraneGeometry(
        [
          [0, 0.34, 0.62],
          [0, 0.4, 0.34],
          [0, 0.38, 0.14],
          [0, 0.34, -0.02],
        ],
        [
          [0, 0.34 + 0.22 * fs, 0.62 - 0.26 * fs],
          [0, 0.4 + 0.32 * fs, 0.34 - 0.56 * fs],
          [0, 0.38 + 0.48 * fs, 0.14 - 0.96 * fs],
          [0, 0.34 + 0.36 * fs, -0.02 - 0.86 * fs],
        ],
        0.105,
        0.026,
        3,
        6,
        0.012,
      ),
    );

    const eyeX = 0.175 * hs;
    const eyeY = 0.35 + (hs - 1) * 0.06;
    const eyeZ = sz(0.62);
    const eyeRad = 0.066 * hs;

    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEyelidRingGeometry(
          s * eyeX,
          eyeY,
          eyeZ,
          eyeRad,
          [s * 0.8, 0.08, 0.56],
          14,
        ),
      );
      eye.push(
        createSculptedEyeGeometry(s * eyeX, eyeY, eyeZ, eyeRad, [s * 0.8, 0.08, 0.56]),
      );
    }

    return { skin, bone, eye, membrane };
  });
}

export function getSculptedPteraJaw(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_ptera_jaw', tuning, skipCache, () => {
    const bone: THREE.BufferGeometry[] = [];
    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;

    bone.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.01, z: -0.06, rx: 0.145 * hs, ry: 0.082 * hs * jd, bellyFlat: 0.32, v: 0.0 },
          { x: 0, y: 0.01, z: 0.48 * sl, rx: 0.088 * hs, ry: 0.062 * hs * jd, bellyFlat: 0.42, v: 0.42 },
          { x: 0, y: 0.02, z: 1.04 * sl, rx: 0.044 * hs, ry: 0.038 * hs * jd, v: 0.82 },
          { x: 0, y: 0.04, z: 1.4 * sl, rx: 0.012, ry: 0.014, v: 1.0 },
        ],
        { radialSegments: radSeg(11, tuning), subdivisions: subSeg(2, tuning), vScale: 0.72 },
      ),
    );
    return { bone };
  });
}

export function getSculptedPteraWingInner(
  isRight: boolean,
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart(
    `sc_ptera_wing_inner_${isRight ? 'r' : 'l'}`,
    tuning,
    skipCache,
    () => {
      const skin: THREE.BufferGeometry[] = [];
      const bone: THREE.BufferGeometry[] = [];
      const membrane: THREE.BufferGeometry[] = [];
      const s = isRight ? -1 : 1;
      const lb = tuning.limbBulk;
      const fs = tuning.featureScale;
      const cs = tuning.clawToothScale;
      const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);

      // Muscular cambered leading-edge wing arm spar + pteroid propatagium spanning x = 0 -> s * 1.54
      skin.push(
        createLoftedTubeGeometry(
          [
            { x: -s * 0.1, y: 0.0, z: 0.02, rx: 0.135 * lb, ry: 0.125 * lb, v: 0.0 },
            { x: s * 0.55, y: 0.05, z: 0.04, rx: 0.115 * lb, ry: 0.102 * lb, v: 0.38 },
            { x: s * 1.15, y: 0.025, z: -0.03, rx: 0.094 * lb, ry: 0.082 * lb, v: 0.76 },
            { x: s * 1.54, y: 0.0, z: -0.12, rx: 0.088 * lb, ry: 0.075 * lb, v: 1.0 },
          ],
          { radialSegments: radSeg(13, tuning), subdivisions: subSeg(2, tuning), vScale: 0.94 },
        ),
        // Sculpted elbow & carpal wrist knuckle joints
        createSculptedEllipsoidGeometry(s * 0.62, 0.035, 0.01, 0.115 * lb, 0.1 * lb, 0.11 * lb, 0, 0, 0, 9, 6),
        createSculptedEllipsoidGeometry(s * 1.48, 0.0, -0.1, 0.1 * lb, 0.085 * lb, 0.095 * lb, 0, 0, 0, 9, 6),
      );

      // Taut actinofibril-ribbed brachiopatagium flight membrane curving smoothly back toward the flank/ankle
      membrane.push(
        createMembraneGeometry(
          [
            [0, 0.01, 0.02],
            [s * 0.5, 0.04, 0.02],
            [s * 1.02, 0.025, -0.03],
            [s * 1.52, 0.0, -0.12],
          ],
          [
            [0, -0.05, -1.08 * fs],
            [s * 0.48, -0.035, -1.14 * fs],
            [s * 0.98, -0.02, -0.98 * fs],
            [s * 1.48, -0.01, -0.86 * fs],
          ],
          0.052,
          0.016,
          4,
          11,
          0.016,
        ),
        // Leading-edge propatagium airfoil web between shoulder and carpal wrist
        createMembraneGeometry(
          [
            [s * 0.08, 0.01, 0.04],
            [s * 0.68, 0.045, 0.04],
            [s * 1.42, 0.01, -0.08],
          ],
          [
            [s * 0.14, 0.0, 0.16 * fs],
            [s * 0.72, 0.03, 0.22 * fs],
            [s * 1.44, 0.0, -0.02],
          ],
          0.036,
          0.01,
          2,
          4,
          0.008,
        ),
      );

      // 3 forward-facing wrist wing-claws at the carpal knuckle (used in quadrupedal vault takeoff!)
      for (const oz of [-0.044, 0.0, 0.044]) {
        bone.push(
          createCurvedSpikeGeometry(
            [s * 1.46, 0.02, -0.05 + oz],
            [s * 1.52, 0.04, 0.1 + oz + 0.03 * (cs - 1)],
            [s * 1.5, -0.045, 0.19 + oz + 0.05 * (cs - 1)],
            0.02 * cs,
            0.025 * cs,
            spikeRadial,
            spikeSteps,
          ),
        );
      }

      return { skin, bone, membrane };
    },
  );
}

export function getSculptedPteraWingOuter(
  isRight: boolean,
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart(
    `sc_ptera_wing_outer_${isRight ? 'r' : 'l'}`,
    tuning,
    skipCache,
    () => {
      const skin: THREE.BufferGeometry[] = [];
      const membrane: THREE.BufferGeometry[] = [];
      const s = isRight ? -1 : 1;
      const lb = tuning.limbBulk;
      const fs = tuning.featureScale;

      // Elongated 4th wing finger spar sweeping outward & slightly aft to a sleek tip
      skin.push(
        createLoftedTubeGeometry(
          [
            { x: -s * 0.06, y: 0.0, z: 0.0, rx: 0.078 * lb, ry: 0.07 * lb, v: 0.0 },
            { x: s * 0.62 * fs, y: 0.03, z: -0.08 * fs, rx: 0.06 * lb, ry: 0.054 * lb, v: 0.36 },
            { x: s * 1.28 * fs, y: 0.04, z: -0.22 * fs, rx: 0.04 * lb, ry: 0.038 * lb, v: 0.74 },
            { x: s * 1.86 * fs, y: 0.06, z: -0.45 * fs, rx: 0.014, ry: 0.014, v: 1.0 },
          ],
          { radialSegments: radSeg(10, tuning), subdivisions: subSeg(2, tuning), vScale: 0.92 },
        ),
      );

      // Outer swept glider patagium wingtip membrane
      membrane.push(
        createMembraneGeometry(
          [
            [0, 0.0, 0.0],
            [s * 0.58 * fs, 0.02, -0.08 * fs],
            [s * 1.22 * fs, 0.03, -0.22 * fs],
            [s * 1.84 * fs, 0.05, -0.45 * fs],
          ],
          [
            [0, -0.01, -0.74 * fs],
            [s * 0.5 * fs, -0.01, -0.72 * fs],
            [s * 1.06 * fs, 0.01, -0.64 * fs],
            [s * 1.75 * fs, 0.04, -0.55 * fs],
          ],
          0.036,
          0.012,
          4,
          7,
          0.012,
        ),
      );

      return { skin, membrane };
    },
  );
}

export function getSculptedPteraLegLower(
  lengthScale = 1.0,
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  const key = lengthScale > 1.1 ? 'sc_quetzal_leg_lower' : 'sc_ptera_leg_lower';
  return buildCachedSculptedPart(key, tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const lb = tuning.limbBulk;
    const cs = tuning.clawToothScale;
    const { spikeRadial, spikeSteps } = getDetailMetrics(tuning);
    const footY = lengthScale > 1.1 ? -0.94 : -0.64;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.05, z: 0.0, rx: 0.088 * lb, ry: 0.098 * lb, v: 0.0 },
          { x: 0, y: footY * 0.45, z: -0.06, rx: 0.068 * lb, ry: 0.075 * lb, v: 0.45 },
          { x: 0, y: footY + 0.05, z: 0.01, rx: 0.082 * lb, ry: 0.068 * lb, v: 1.0 },
        ],
        { radialSegments: radSeg(10, tuning), subdivisions: subSeg(2, tuning), verticalMode: true, vScale: 0.68 },
      ),
      createSculptedEllipsoidGeometry(0, footY + 0.04, 0.03, 0.1 * lb, 0.04, 0.115, 0, 0, 0, 10, 6),
    );

    for (const ox of [-0.075, 0, 0.075]) {
      bone.push(
        createCurvedSpikeGeometry(
          [ox * lb, footY + 0.035, 0.1],
          [ox * lb, footY + 0.045, 0.2 + 0.02 * (cs - 1)],
          [ox * lb, footY + 0.004, 0.26 + 0.04 * (cs - 1)],
          0.021 * cs,
          0.026 * cs,
          spikeRadial,
          spikeSteps,
        ),
      );
    }

    return { skin, bone };
  });
}

export function getSculptedPteraTail(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_ptera_tail', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const tl = tuning.tailLength;
    const fs = tuning.featureScale;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: 0.1, rx: 0.16, ry: 0.145, v: 0.0 },
          { x: 0, y: 0.0, z: -0.44 * tl, rx: 0.045, ry: 0.04, v: 1.0 },
        ],
        { radialSegments: radSeg(10, tuning), subdivisions: subSeg(1, tuning), vScale: 0.45 },
      ),
    );
    // Diamond tail rudder vane
    for (const s of [-1, 1]) {
      membrane.push(
        createMembraneGeometry(
          [
            [s * 0.03, 0, -0.14 * tl],
            [s * 0.025, 0, -0.32 * tl],
            [s * 0.01, 0, -0.48 * tl],
          ],
          [
            [s * 0.15 * fs, 0.01, -0.26 * tl],
            [s * 0.2 * fs, 0.012, -0.4 * tl],
            [s * 0.02, 0.0, -0.6 * tl],
          ],
          0.022,
          0.008,
          2,
          4,
          0.007,
        ),
      );
    }

    return { skin, membrane };
  });
}

// ============================================================================
// 6. QUETZALCOATLUS — COLOSSAL AZHDARCHID TITAN
// ============================================================================

export function getSculptedQuetzalBody(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_quetzal_body', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const dr = tuning.dorsalRidge;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.06, z: -0.9, rx: 0.29 * mb, ry: 0.27 * mb, dorsalRidge: 0.3 * dr, v: 0.0 },
          { x: 0, y: 0.06, z: -0.18, rx: 0.45 * mb, ry: 0.45 * mb, dorsalRidge: 0.26 * dr, pearBias: 0.2, ventralKeel: 0.16, v: 0.42 },
          { x: 0, y: 0.14, z: 0.48, rx: 0.51 * mb, ry: 0.49 * mb, dorsalRidge: 0.26 * dr, pearBias: 0.24, ventralKeel: 0.22, v: 0.78 },
          { x: 0, y: 0.34, z: 0.94, rx: 0.29 * mb, ry: 0.29 * mb, dorsalRidge: 0.32 * dr, v: 1.0 },
        ],
        {
          radialSegments: radSeg(18, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 1.28,
          muscleRibs: 0.022 * mb,
        },
      ),
    );
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(s * 0.34 * mb, 0.14, 0.44, 0.22 * mb, 0.24 * mb, 0.32, 0.16, s * 0.16, -s * 0.18, 10, 7),
      );
    }
    return { skin };
  });
}

export function getSculptedQuetzalHead(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_quetzal_head', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const eye: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;
    const sz = (z: number) => 0.98 + (z - 0.98) * sl;

    // Iconic towering stiff azhdarchid neck rising gracefully to jawPivot (0, 0.76, 0.98)
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: -0.1, z: -0.14, rx: 0.275 * hs, ry: 0.285 * hs, dorsalRidge: 0.32 * dr, v: 0.0 },
          { x: 0, y: 0.28, z: 0.26, rx: 0.215 * hs, ry: 0.235 * hs, dorsalRidge: 0.36 * dr, flankPinch: 0.08, v: 0.38 },
          { x: 0, y: 0.66, z: 0.64, rx: 0.185 * hs, ry: 0.215 * hs, dorsalRidge: 0.38 * dr, v: 0.74 },
          { x: 0, y: 0.88, z: 0.96, rx: 0.225 * hs, ry: 0.235 * hs, v: 1.0 },
        ],
        { radialSegments: radSeg(16, tuning), subdivisions: subSeg(2, tuning), vScale: 1.12 },
      ),
    );

    // Tall skull base
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.9, z: 0.74, rx: 0.225 * hs, ry: 0.245 * hs, dorsalRidge: 0.52 * dr, browArch: 0.2, v: 0.0 },
          { x: 0, y: 0.9, z: sz(1.2), rx: 0.165 * hs, ry: 0.205 * hs * jd, dorsalRidge: 0.58 * dr, bellyFlat: 0.56, flankPinch: 0.14, v: 0.65 },
          { x: 0, y: 0.86, z: sz(1.48), rx: 0.115 * hs, ry: 0.155 * hs * jd, dorsalRidge: 0.52 * dr, bellyFlat: 0.66, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), vScale: 0.62 },
      ),
    );

    // Colossal spear-like keratin upper beak
    bone.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.87, z: sz(1.38), rx: 0.115 * hs, ry: 0.145 * hs * jd, dorsalRidge: 0.58, bellyFlat: 0.7, v: 0.0 },
          { x: 0, y: 0.85, z: sz(2.02), rx: 0.07 * hs, ry: 0.092 * hs * jd, dorsalRidge: 0.62, bellyFlat: 0.74, v: 0.56 },
          { x: 0, y: 0.83, z: sz(2.66), rx: 0.014, ry: 0.018, v: 1.0 },
        ],
        { radialSegments: radSeg(12, tuning), subdivisions: subSeg(2, tuning), vScale: 0.92 },
      ),
    );

    // Iconic sagittal Quetzalcoatlus beak-crest keel!
    membrane.push(
      createMembraneGeometry(
        [
          [0, 1.04, sz(0.88)],
          [0, 1.02, sz(1.24)],
          [0, 0.96, sz(1.66)],
          [0, 0.9, sz(2.08)],
        ],
        [
          [0, 1.04 + 0.3 * fs, sz(0.76)],
          [0, 1.02 + 0.42 * fs, sz(1.18)],
          [0, 0.96 + 0.32 * fs, sz(1.62)],
          [0, 0.9 + 0.09 * fs, sz(2.04)],
        ],
        0.078,
        0.02,
        3,
        6,
        0.012,
      ),
    );

    const eyeX = 0.175 * hs;
    const eyeY = 0.94 + (hs - 1) * 0.06;
    const eyeZ = sz(1.12);
    const eyeRad = 0.07 * hs;

    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEyelidRingGeometry(
          s * eyeX,
          eyeY,
          eyeZ,
          eyeRad,
          [s * 0.8, 0.06, 0.56],
          14,
        ),
      );
      eye.push(
        createSculptedEyeGeometry(s * eyeX, eyeY, eyeZ, eyeRad, [s * 0.8, 0.06, 0.56]),
      );
    }

    return { skin, bone, eye, membrane };
  });
}

export function getSculptedQuetzalJaw(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_quetzal_jaw', tuning, skipCache, () => {
    const bone: THREE.BufferGeometry[] = [];
    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;

    bone.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: -0.06, rx: 0.155 * hs, ry: 0.098 * hs * jd, bellyFlat: 0.32, v: 0.0 },
          { x: 0, y: 0.01, z: 0.54 * sl, rx: 0.098 * hs, ry: 0.078 * hs * jd, bellyFlat: 0.42, v: 0.38 },
          { x: 0, y: 0.03, z: 1.16 * sl, rx: 0.05 * hs, ry: 0.048 * hs * jd, v: 0.78 },
          { x: 0, y: 0.06, z: 1.6 * sl, rx: 0.012, ry: 0.015, v: 1.0 },
        ],
        { radialSegments: radSeg(11, tuning), subdivisions: subSeg(2, tuning), vScale: 0.82 },
      ),
    );
    return { bone };
  });
}

// ============================================================================
// 7. MOSASAURUS — APEX ABYSSAL SEA LEVIATHAN
// ============================================================================

export function getSculptedMosaBody(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_mosa_body', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;

    // Sleek hydrodynamic marine monitor-lizard-meets-orca torso with muscular lateral caudal keel
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.04, z: -1.34, rx: 0.47 * mb, ry: 0.45 * mb, dorsalRidge: 0.36 * dr, bellyFlat: 0.22, cheekBulge: 0.22, gularPouch: 0.12, v: 0.0 },
          { x: 0, y: 0.04, z: -0.58, rx: 0.72 * mb, ry: 0.6 * mb, dorsalRidge: 0.3 * dr, bellyFlat: 0.26, cheekBulge: 0.18, gularPouch: 0.18, v: 0.3 },
          { x: 0, y: 0.04, z: 0.28, rx: 0.79 * mb, ry: 0.64 * mb, dorsalRidge: 0.26 * dr, bellyFlat: 0.28, cheekBulge: 0.16, gularPouch: 0.2, ventralKeel: 0.08, v: 0.65 },
          { x: 0, y: 0.06, z: 1.26, rx: 0.56 * mb, ry: 0.48 * mb, dorsalRidge: 0.28 * dr, bellyFlat: 0.24, gularPouch: 0.16, v: 1.0 },
        ],
        {
          radialSegments: radSeg(24, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 1.4,
          muscleRibs: 0.022 * mb,
        },
      ),
    );

    // Subtle serrated marine dorsal ridge along upper spine
    if (dr > 0.05) {
      membrane.push(
        createMembraneGeometry(
          [
            [0, 0.43 * mb, -1.2],
            [0, 0.56 * mb, -0.42],
            [0, 0.6 * mb, 0.34],
            [0, 0.48 * mb, 0.96],
          ],
          [
            [0, 0.43 * mb + 0.2 * fs * dr, -1.24],
            [0, 0.56 * mb + 0.24 * fs * dr, -0.46],
            [0, 0.6 * mb + 0.22 * fs * dr, 0.28],
            [0, 0.48 * mb + 0.11 * fs * dr, 0.92],
          ],
          0.095,
          0.022,
          3,
          10,
          0.02,
        ),
      );
    }

    return { skin, membrane };
  });
}

export function getSculptedMosaHead(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_mosa_head', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const eye: THREE.BufferGeometry[] = [];
    const mouth: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const dr = tuning.dorsalRidge;
    const cs = tuning.clawToothScale;
    const sz = (z: number) => 0.28 + (z - 0.28) * sl;

    // Massive streamlined varanoid sea-predator skull with smooth neck fairing & extra-oral lip shelves
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.01, z: -0.24, rx: 0.55 * hs, ry: 0.46 * hs, bellyFlat: 0.28, cheekBulge: 0.22, gularPouch: 0.16, v: 0.0 },
          { x: 0, y: 0.1, z: sz(0.3), rx: 0.51 * hs, ry: 0.37 * hs * jd, bellyFlat: 0.52, dorsalRidge: 0.24 * dr, browArch: 0.26, cheekBulge: 0.24, flankPinch: 0.1, v: 0.28 },
          { x: 0, y: 0.08, z: sz(0.9), rx: 0.36 * hs, ry: 0.26 * hs * jd, bellyFlat: 0.62, dorsalRidge: 0.28 * dr, cheekBulge: 0.18, flankPinch: 0.12, v: 0.6 },
          { x: 0, y: 0.04, z: sz(1.52), rx: 0.215 * hs, ry: 0.165 * hs * jd, bellyFlat: 0.66, cheekBulge: 0.12, v: 0.9 },
          { x: 0, y: 0.02, z: sz(1.8), rx: 0.13 * hs, ry: 0.11 * hs * jd, bellyFlat: 0.58, v: 1.0 },
        ],
        { radialSegments: radSeg(20, tuning), subdivisions: subSeg(3, tuning), vScale: 1.0 },
      ),
    );

    const eyeX = 0.4 * hs;
    const eyeY = 0.16 + (hs - 1) * 0.08;
    const eyeZ = sz(0.58);
    const eyeRad = 0.084 * hs;

    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(s * 0.36 * hs, 0.27 * hs, sz(0.52), 0.12 * hs, 0.095 * hs, 0.28 * sl, 0, s * 0.18, 0, 10, 7),
        createSculptedEyelidRingGeometry(
          s * eyeX,
          eyeY,
          eyeZ,
          eyeRad,
          [s * 0.8, 0.08, 0.56],
          14,
        ),
      );
      eye.push(
        createSculptedEyeGeometry(s * eyeX, eyeY, eyeZ, eyeRad, [s * 0.8, 0.08, 0.56]),
      );
    }

    mouth.push(
      createSculptedEllipsoidGeometry(0, -0.02, sz(0.98), 0.25 * hs, 0.055, 0.62 * sl, 0, 0, 0, 10, 6),
    );

    // Marginal upper tooth row + characteristic mosasaurid pterygoid palatal teeth
    addAquaTeeth(
      bone,
      [0.54, 0.72, 0.9, 1.08, 1.26, 1.44, 1.62].map(sz),
      [0.325, 0.295, 0.265, 0.235, 0.205, 0.165, 0.122].map((w) => w * hs),
      -0.05,
      0.14,
      true,
      0.028,
      cs,
      tuning,
    );

    return { skin, bone, eye, mouth };
  });
}

export function getSculptedMosaJaw(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_mosa_jaw', tuning, skipCache, () => {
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
          { x: 0, y: -0.04 * jd, z: -0.12, rx: 0.43 * hs, ry: 0.195 * hs * jd, bellyFlat: 0.36, v: 0.0 },
          { x: 0, y: -0.06 * jd, z: 0.44 * sl, rx: 0.33 * hs, ry: 0.155 * hs * jd, bellyFlat: 0.42, v: 0.4 },
          { x: 0, y: -0.02 * jd, z: 1.04 * sl, rx: 0.215 * hs, ry: 0.115 * hs * jd, bellyFlat: 0.36, v: 0.78 },
          { x: 0, y: 0.01 * jd, z: 1.44 * sl, rx: 0.125 * hs, ry: 0.078 * hs * jd, bellyFlat: 0.3, v: 1.0 },
        ],
        { radialSegments: radSeg(15, tuning), subdivisions: subSeg(2, tuning), vScale: 0.82 },
      ),
    );

    mouth.push(
      createSculptedEllipsoidGeometry(0, 0.04, 0.64 * sl, 0.205 * hs, 0.062, 0.54 * sl, 0, 0, 0, 9, 6),
    );

    addAquaTeeth(
      bone,
      [0.28, 0.46, 0.64, 0.82, 1.0, 1.18, 1.34].map((z) => z * sl),
      [0.275, 0.255, 0.225, 0.195, 0.165, 0.132, 0.102].map((w) => w * hs),
      0.032,
      0.115,
      false,
      0.022,
      cs,
      tuning,
    );

    return { skin, bone, mouth };
  });
}

export function getSculptedAquaFlipperUpper(
  isRight: boolean,
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart(
    `sc_aqua_flipper_upper_${isRight ? 'r' : 'l'}`,
    tuning,
    skipCache,
    () => {
      const skin: THREE.BufferGeometry[] = [];
      const s = isRight ? -1 : 1;
      const lb = tuning.limbBulk;

      // Sleek hydrofoil upper paddle spanning shoulder (0,0,0) -> knee (±0.52, -0.22, -0.14)
      skin.push(
        createLoftedTubeGeometry(
          [
            { x: -s * 0.08, y: 0.04, z: 0.04, rx: 0.19 * lb, ry: 0.125 * lb, v: 0.0 },
            { x: s * 0.24, y: -0.1, z: -0.04, rx: 0.27 * lb, ry: 0.088 * lb, v: 0.5 },
            { x: s * 0.56, y: -0.24, z: -0.15, rx: 0.29 * lb, ry: 0.068 * lb, v: 1.0 },
          ],
          { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), vScale: 0.68 },
        ),
        // Shoulder cuff muscle bulge
        createSculptedEllipsoidGeometry(0, 0.02, 0.02, 0.16 * lb, 0.13 * lb, 0.19 * lb, 0, 0, 0, 9, 6),
      );

      return { skin };
    },
  );
}

export function getSculptedAquaFlipperLower(
  isRight: boolean,
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart(
    `sc_aqua_flipper_lower_${isRight ? 'r' : 'l'}`,
    tuning,
    skipCache,
    () => {
      const skin: THREE.BufferGeometry[] = [];
      const membrane: THREE.BufferGeometry[] = [];
      const s = isRight ? -1 : 1;
      const lb = tuning.limbBulk;
      const fs = tuning.featureScale;

      // Tapered airfoil flipper blade sweeping outward & aft
      skin.push(
        createLoftedTubeGeometry(
          [
            { x: -s * 0.06, y: 0.02, z: 0.02, rx: 0.28 * lb, ry: 0.064 * lb, v: 0.0 },
            { x: s * 0.34 * fs, y: -0.12, z: -0.14 * fs, rx: 0.23 * lb, ry: 0.046 * lb, v: 0.45 },
            { x: s * 0.72 * fs, y: -0.22, z: -0.34 * fs, rx: 0.125 * lb, ry: 0.03 * lb, v: 0.84 },
            { x: s * 0.94 * fs, y: -0.26, z: -0.49 * fs, rx: 0.03, ry: 0.012, v: 1.0 },
          ],
          { radialSegments: radSeg(12, tuning), subdivisions: subSeg(2, tuning), vScale: 0.72 },
        ),
      );

      // Sleek trailing edge hydro-fin trim
      membrane.push(
        createMembraneGeometry(
          [
            [0, 0.0, -0.14],
            [s * 0.36 * fs, -0.12, -0.26 * fs],
            [s * 0.78 * fs, -0.23, -0.42 * fs],
          ],
          [
            [0, -0.02, -0.36 * fs],
            [s * 0.32 * fs, -0.14, -0.5 * fs],
            [s * 0.72 * fs, -0.24, -0.58 * fs],
          ],
          0.03,
          0.01,
          2,
          5,
          0.007,
        ),
      );

      return { skin, membrane };
    },
  );
}

export function getSculptedMosaTailBase(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_mosa_tail_base', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.02, z: 0.18, rx: 0.445 * mb, ry: 0.425 * mb, dorsalRidge: 0.44 * dr, v: 0.0 },
          { x: 0, y: 0.02, z: -0.72 * tl, rx: 0.285 * mb, ry: 0.345 * mb, dorsalRidge: 0.5 * dr, v: 0.5 },
          { x: 0, y: 0.02, z: -1.64 * tl, rx: 0.165 * mb, ry: 0.245 * mb, dorsalRidge: 0.54 * dr, v: 1.0 },
        ],
        { radialSegments: radSeg(15, tuning), subdivisions: subSeg(2, tuning), vScale: 1.08 },
      ),
    );

    if (dr > 0.05) {
      membrane.push(
        createMembraneGeometry(
          [
            [0, 0.36 * mb, 0.04],
            [0, 0.3 * mb, -0.78 * tl],
            [0, 0.22 * mb, -1.6 * tl],
          ],
          [
            [0, 0.36 * mb + 0.22 * fs * dr, 0.02],
            [0, 0.3 * mb + 0.22 * fs * dr, -0.78 * tl],
            [0, 0.22 * mb + 0.24 * fs * dr, -1.6 * tl],
          ],
          0.072,
          0.02,
          2,
          7,
          0.014,
        ),
      );
    }

    return { skin, membrane };
  });
}

export function getSculptedMosaTailTip(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_mosa_tail_tip', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const fs = tuning.featureScale;
    const dr = tuning.dorsalRidge;

    // Downward-angled mosasaur caudal spine supporting crescent shark-like fluke!
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: 0.12, rx: 0.165 * mb, ry: 0.235 * mb, dorsalRidge: 0.52 * dr, v: 0.0 },
          { x: 0, y: -0.08, z: -0.78 * tl, rx: 0.105 * mb, ry: 0.165 * mb, dorsalRidge: 0.46 * dr, v: 0.48 },
          { x: 0, y: -0.34, z: -1.56 * tl, rx: 0.055 * mb, ry: 0.088 * mb, v: 0.85 },
          { x: 0, y: -0.64, z: -1.94 * tl, rx: 0.02, ry: 0.025, v: 1.0 },
        ],
        { radialSegments: radSeg(12, tuning), subdivisions: subSeg(2, tuning), vScale: 0.96 },
      ),
    );

    // Tall crescent vertical tail fluke (upper + lower lobes!)
    membrane.push(
      createMembraneGeometry(
        [
          [0, 0.18, -0.36 * tl],
          [0, 0.06, -0.84 * tl],
          [0, -0.1, -1.26 * tl],
          [0, -0.26, -1.56 * tl],
        ],
        [
          [0, 0.18 + 0.4 * fs, -0.78 * tl],
          [0, 0.06 + 0.98 * fs, -1.48 * tl],
          [0, -0.1 + 0.74 * fs, -1.52 * tl],
          [0, -0.26 + 0.34 * fs, -1.64 * tl],
        ],
        0.082,
        0.02,
        3,
        7,
        0.016,
      ),
      createMembraneGeometry(
        [
          [0, -0.14, -0.56 * tl],
          [0, -0.24, -1.04 * tl],
          [0, -0.44, -1.52 * tl],
          [0, -0.64, -1.94 * tl],
        ],
        [
          [0, -0.14 - 0.34 * fs, -0.92 * tl],
          [0, -0.24 - 0.52 * fs, -1.46 * tl],
          [0, -0.44 - 0.54 * fs, -1.92 * tl],
          [0, -0.64 - 0.18 * fs, -2.08 * tl],
        ],
        0.076,
        0.018,
        3,
        6,
        0.014,
      ),
    );

    return { skin, membrane };
  });
}

// ============================================================================
// 8. PLESIOSAURUS — GRACEFUL LONG-NECKED DEEP-SEA GLIDER
// ============================================================================

export function getSculptedPlesioBody(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_plesio_body', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const dr = tuning.dorsalRidge;

    // Broad rigid sea-turtle/penguin-like hydrodynamic carapace with powerful pectoral & pelvic flipper girdles
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.02, z: -0.96, rx: 0.42 * mb, ry: 0.33 * mb, bellyFlat: 0.38, dorsalRidge: 0.12 * dr, cheekBulge: 0.18, v: 0.0 },
          { x: 0, y: 0.04, z: -0.36, rx: 0.83 * mb, ry: 0.52 * mb, bellyFlat: 0.44, dorsalRidge: 0.1 * dr, cheekBulge: 0.22, gularPouch: 0.14, v: 0.34 },
          { x: 0, y: 0.06, z: 0.28, rx: 0.85 * mb, ry: 0.54 * mb, bellyFlat: 0.44, dorsalRidge: 0.1 * dr, cheekBulge: 0.22, gularPouch: 0.16, v: 0.68 },
          { x: 0, y: 0.12, z: 0.92, rx: 0.4 * mb, ry: 0.34 * mb, bellyFlat: 0.3, gularPouch: 0.12, v: 1.0 },
        ],
        {
          radialSegments: radSeg(22, tuning),
          subdivisions: subSeg(3, tuning),
          vScale: 1.24,
          muscleRibs: 0.016 * mb,
        },
      ),
    );
    // Pectoral & pelvic hydrofoil wing-root muscle bosses
    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEllipsoidGeometry(s * 0.58 * mb, -0.04, 0.44, 0.26 * mb, 0.18 * mb, 0.34, 0, s * 0.14, 0, 10, 7),
        createSculptedEllipsoidGeometry(s * 0.54 * mb, -0.04, -0.44, 0.24 * mb, 0.17 * mb, 0.32, 0, -s * 0.14, 0, 10, 7),
      );
    }
    return { skin };
  });
}

export function getSculptedPlesioHead(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_plesio_head', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const eye: THREE.BufferGeometry[] = [];
    const mouth: THREE.BufferGeometry[] = [];

    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const cs = tuning.clawToothScale;
    const sz = (z: number) => 1.38 + (z - 1.38) * sl;

    // Iconic graceful long S-curved swan neck rising to jawPivot (0, 0.58, 1.38)
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: -0.06, z: -0.16, rx: 0.345 * hs, ry: 0.285 * hs, v: 0.0 },
          { x: 0, y: 0.06, z: 0.36, rx: 0.245 * hs, ry: 0.225 * hs, v: 0.3 },
          { x: 0, y: 0.36, z: 0.88, rx: 0.185 * hs, ry: 0.185 * hs, v: 0.65 },
          { x: 0, y: 0.66, z: 1.34, rx: 0.195 * hs, ry: 0.185 * hs, v: 1.0 },
        ],
        { radialSegments: radSeg(16, tuning), subdivisions: subSeg(3, tuning), vScale: 1.32 },
      ),
    );

    // Compact sleek plesiosaur skull & rounded fish-snatching snout
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.68, z: 1.24, rx: 0.205 * hs, ry: 0.185 * hs, bellyFlat: 0.36, browArch: 0.16, v: 0.0 },
          { x: 0, y: 0.68, z: sz(1.62), rx: 0.175 * hs, ry: 0.145 * hs * jd, bellyFlat: 0.56, flankPinch: 0.1, v: 0.5 },
          { x: 0, y: 0.65, z: sz(1.98), rx: 0.125 * hs, ry: 0.105 * hs * jd, bellyFlat: 0.62, v: 0.9 },
          { x: 0, y: 0.63, z: sz(2.1), rx: 0.078 * hs, ry: 0.068 * hs * jd, v: 1.0 },
        ],
        { radialSegments: radSeg(14, tuning), subdivisions: subSeg(2, tuning), vScale: 0.68 },
      ),
    );

    const eyeX = 0.165 * hs;
    const eyeY = 0.74 + (hs - 1) * 0.05;
    const eyeZ = sz(1.54);
    const eyeRad = 0.058 * hs;

    for (const s of [-1, 1]) {
      skin.push(
        createSculptedEyelidRingGeometry(
          s * eyeX,
          eyeY,
          eyeZ,
          eyeRad,
          [s * 0.78, 0.14, 0.58],
          14,
        ),
      );
      eye.push(
        createSculptedEyeGeometry(s * eyeX, eyeY, eyeZ, eyeRad, [s * 0.78, 0.14, 0.58]),
      );
    }

    mouth.push(
      createSculptedEllipsoidGeometry(0, 0.61, sz(1.72), 0.115 * hs, 0.032, 0.28 * sl, 0, 0, 0, 9, 6),
    );

    // Interlocking needle-sharp fish-trap fangs
    addAquaTeeth(
      bone,
      [1.56, 1.68, 1.8, 1.94].map(sz),
      [0.145, 0.132, 0.118, 0.098].map((w) => w * hs),
      0.6,
      0.088,
      true,
      0.015,
      cs,
      tuning,
    );

    return { skin, bone, eye, mouth };
  });
}

export function getSculptedPlesioJaw(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_plesio_jaw', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const bone: THREE.BufferGeometry[] = [];
    const hs = tuning.headScale;
    const sl = tuning.snoutLength;
    const jd = tuning.jawDepth;
    const cs = tuning.clawToothScale;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: -0.01, z: -0.06, rx: 0.165 * hs, ry: 0.088 * hs * jd, bellyFlat: 0.36, v: 0.0 },
          { x: 0, y: -0.01, z: 0.32 * sl, rx: 0.135 * hs, ry: 0.074 * hs * jd, bellyFlat: 0.42, v: 0.55 },
          { x: 0, y: 0.0, z: 0.66 * sl, rx: 0.082 * hs, ry: 0.052 * hs * jd, v: 1.0 },
        ],
        { radialSegments: radSeg(12, tuning), subdivisions: subSeg(2, tuning), vScale: 0.52 },
      ),
    );

    addAquaTeeth(
      bone,
      [0.2, 0.32, 0.44, 0.56].map((z) => z * sl),
      [0.118, 0.108, 0.096, 0.08].map((w) => w * hs),
      0.02,
      0.07,
      false,
      0.013,
      cs,
      tuning,
    );

    return { skin, bone };
  });
}

export function getSculptedPlesioTailBase(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_plesio_tail_base', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: 0.14, rx: 0.355 * mb, ry: 0.285 * mb, v: 0.0 },
          { x: 0, y: 0.0, z: -0.42 * tl, rx: 0.225 * mb, ry: 0.195 * mb, v: 0.5 },
          { x: 0, y: 0.0, z: -0.92 * tl, rx: 0.125 * mb, ry: 0.125 * mb, v: 1.0 },
        ],
        { radialSegments: radSeg(13, tuning), subdivisions: subSeg(2, tuning), vScale: 0.78 },
      ),
    );
    return { skin };
  });
}

export function getSculptedPlesioTailTip(
  tuning: AnatomyTuningParams = DEFAULT_ANATOMY_TUNING,
  skipCache = false,
): SculptedPartGeo {
  return buildCachedSculptedPart('sc_plesio_tail_tip', tuning, skipCache, () => {
    const skin: THREE.BufferGeometry[] = [];
    const membrane: THREE.BufferGeometry[] = [];
    const mb = tuning.muscleBulk;
    const tl = tuning.tailLength;
    const fs = tuning.featureScale;

    skin.push(
      createLoftedTubeGeometry(
        [
          { x: 0, y: 0.0, z: 0.1, rx: 0.125 * mb, ry: 0.125 * mb, v: 0.0 },
          { x: 0, y: 0.0, z: -0.48 * tl, rx: 0.062 * mb, ry: 0.068 * mb, v: 0.55 },
          { x: 0, y: 0.0, z: -0.94 * tl, rx: 0.02, ry: 0.025, v: 1.0 },
        ],
        { radialSegments: radSeg(11, tuning), subdivisions: subSeg(2, tuning), vScale: 0.68 },
      ),
    );

    // Diamond vertical steering rudder fin on plesiosaur tail tip
    membrane.push(
      createMembraneGeometry(
        [
          [0, 0.06, -0.26 * tl],
          [0, 0.04, -0.62 * tl],
          [0, 0.02, -0.94 * tl],
        ],
        [
          [0, 0.06 + 0.24 * fs, -0.52 * tl],
          [0, 0.04 + 0.3 * fs, -0.84 * tl],
          [0, 0.04, -1.16 * tl],
        ],
        0.046,
        0.014,
        2,
        5,
        0.009,
      ),
      createMembraneGeometry(
        [
          [0, -0.06, -0.26 * tl],
          [0, -0.04, -0.62 * tl],
          [0, -0.02, -0.94 * tl],
        ],
        [
          [0, -0.06 - 0.2 * fs, -0.52 * tl],
          [0, -0.04 - 0.24 * fs, -0.84 * tl],
          [0, -0.04, -1.14 * tl],
        ],
        0.044,
        0.014,
        2,
        5,
        0.009,
      ),
    );

    return { skin, membrane };
  });
}
