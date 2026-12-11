import * as THREE from 'three';

/**
 * Procedural 3D Anatomical Mesh Sculpting Library (v2 — Multi-Contour Edition)
 *
 * Builds smooth, UV-mapped, watertight organic dinosaur geometry entirely in
 * code using multi-contour lofted cross-section splines (ribcage sculpting,
 * flank pinch, cranial brow arches, ventral flattening, dorsal spine keels),
 * recessed orbital eyelid collars, curved keratin blades/horns/claws, ribbed
 * organic membranes, and gaze-aligned reptile eyeballs.
 *
 * UV Convention for all lofted body parts:
 *   u = 0.0 / 1.0 -> Dorsal ridge (top spine)
 *   u = 0.25 / 0.75 -> Left / Right flanks
 *   u = 0.5 -> Ventral belly / underside
 *   v = 0.0 .. 1.0 -> Longitudinal flow from base to tip
 */

export interface LoftSection {
  x: number;
  y: number;
  z: number;
  /** Half-width along local right axis (X) */
  rx: number;
  /** Half-height along local up axis (Y) */
  ry: number;
  /** 0..1 flattens lower belly arc for realistic ribcage/foot pads/jawline */
  bellyFlat?: number;
  /** 0..1.6 sharpens dorsal spine crest along u=0 */
  dorsalRidge?: number;
  /** -0.5..0.5 shifts widest point upward (+) or downward (-) */
  pearBias?: number;
  /** 0..0.45 carves subtle anatomical mid-flank indentation (cheeks, waist, temporals) */
  flankPinch?: number;
  /** 0..0.45 raises twin lateral superciliary brow arches at +/- 45 deg */
  browArch?: number;
  /** 0..0.35 adds subtle ventral sternum/keel ridge along belly centerline */
  ventralKeel?: number;
  /** 0..0.5 adds lower-lateral musculature flare (jaw adductors, extra-oral lips, caudofemoralis tail-base, rib belly) */
  cheekBulge?: number;
  /** 0..0.5 adds soft rounded ventral throat dewlap / gastralia pouch */
  gularPouch?: number;
  /** 0..0.35 carves subtle dorsal epaxial twin-muscle groove along spine */
  dorsalGroove?: number;
  /** Explicit V texture coordinate override (0..1) */
  v?: number;
}

export interface LoftOptions {
  /** Number of vertices around each cross-section ring */
  radialSegments?: number;
  /** Subdivisions interpolated between each pair of control sections */
  subdivisions?: number;
  /** Close start cap */
  capStart?: boolean;
  /** Close end cap */
  capEnd?: boolean;
  /** Longitudinal V tiling multiplier */
  vScale?: number;
  /** Longitudinal V offset */
  vOffset?: number;
  /** Custom primary up-axis reference for tubes running vertically (like legs) */
  verticalMode?: boolean;
  /** Optional subtle anatomical rib/muscle-band undulation along V */
  muscleRibs?: number;
}

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function sampleSections(sections: LoftSection[], subdivisions: number): LoftSection[] {
  if (sections.length < 2 || subdivisions <= 1) return sections;
  const out: LoftSection[] = [];
  const n = sections.length;

  for (let i = 0; i < n - 1; i++) {
    const s0 = sections[Math.max(0, i - 1)];
    const s1 = sections[i];
    const s2 = sections[i + 1];
    const s3 = sections[Math.min(n - 1, i + 2)];

    const steps = subdivisions;
    const endJ = i === n - 2 ? steps : steps - 1;

    for (let j = 0; j <= endJ; j++) {
      const t = j / steps;
      const rx = Math.max(0.004, catmullRom(s0.rx, s1.rx, s2.rx, s3.rx, t));
      const ry = Math.max(0.004, catmullRom(s0.ry, s1.ry, s2.ry, s3.ry, t));
      const bf1 = s1.bellyFlat ?? 0;
      const bf2 = s2.bellyFlat ?? 0;
      const dr1 = s1.dorsalRidge ?? 0;
      const dr2 = s2.dorsalRidge ?? 0;
      const pb1 = s1.pearBias ?? 0;
      const pb2 = s2.pearBias ?? 0;
      const fp1 = s1.flankPinch ?? 0;
      const fp2 = s2.flankPinch ?? 0;
      const ba1 = s1.browArch ?? 0;
      const ba2 = s2.browArch ?? 0;
      const vk1 = s1.ventralKeel ?? 0;
      const vk2 = s2.ventralKeel ?? 0;
      const cb1 = s1.cheekBulge ?? 0;
      const cb2 = s2.cheekBulge ?? 0;
      const gp1 = s1.gularPouch ?? 0;
      const gp2 = s2.gularPouch ?? 0;
      const dg1 = s1.dorsalGroove ?? 0;
      const dg2 = s2.dorsalGroove ?? 0;
      const v1 = s1.v ?? i / (n - 1);
      const v2 = s2.v ?? (i + 1) / (n - 1);

      out.push({
        x: catmullRom(s0.x, s1.x, s2.x, s3.x, t),
        y: catmullRom(s0.y, s1.y, s2.y, s3.y, t),
        z: catmullRom(s0.z, s1.z, s2.z, s3.z, t),
        rx,
        ry,
        bellyFlat: bf1 + (bf2 - bf1) * t,
        dorsalRidge: dr1 + (dr2 - dr1) * t,
        pearBias: pb1 + (pb2 - pb1) * t,
        flankPinch: fp1 + (fp2 - fp1) * t,
        browArch: ba1 + (ba2 - ba1) * t,
        ventralKeel: vk1 + (vk2 - vk1) * t,
        cheekBulge: cb1 + (cb2 - cb1) * t,
        gularPouch: gp1 + (gp2 - gp1) * t,
        dorsalGroove: dg1 + (dg2 - dg1) * t,
        v: v1 + (v2 - v1) * t,
      });
    }
  }
  return out;
}

/**
 * Builds a smooth, multi-contour organic lofted anatomical mesh along a 3D spine
 * with countershading-aligned UVs (u=0/1 dorsal ridge, u=0.5 belly).
 */
export function createLoftedTubeGeometry(
  rawSections: LoftSection[],
  opts: LoftOptions = {},
): THREE.BufferGeometry {
  const radial = opts.radialSegments ?? 16;
  const subs = opts.subdivisions ?? 2;
  const capStart = opts.capStart ?? true;
  const capEnd = opts.capEnd ?? true;
  const vScale = opts.vScale ?? 1.0;
  const vOffset = opts.vOffset ?? 0.0;
  const verticalMode = opts.verticalMode ?? false;
  const muscleRibs = opts.muscleRibs ?? 0;

  const rings = sampleSections(rawSections, subs);
  const ringCount = rings.length;
  const cols = radial + 1;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const tangent = new THREE.Vector3();
  const upRef = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const prevSide = new THREE.Vector3(1, 0, 0);

  for (let i = 0; i < ringCount; i++) {
    const cur = rings[i];
    const prev = rings[Math.max(0, i - 1)];
    const next = rings[Math.min(ringCount - 1, i + 1)];

    tangent.set(next.x - prev.x, next.y - prev.y, next.z - prev.z);
    if (tangent.lengthSq() < 1e-8) {
      tangent.set(0, verticalMode ? -1 : 0, verticalMode ? 0 : 1);
    } else {
      tangent.normalize();
    }

    if (verticalMode) {
      upRef.set(0, 0, 1);
      if (Math.abs(tangent.dot(upRef)) > 0.96) {
        upRef.set(0, 1, 0);
      }
      side.crossVectors(upRef, tangent);
      if (side.lengthSq() < 1e-6) {
        side.copy(prevSide);
      } else {
        side.normalize();
        if (side.x < 0) side.negate();
      }
      up.crossVectors(tangent, side).normalize();
    } else {
      upRef.set(0, 1, 0);
      if (Math.abs(tangent.dot(upRef)) > 0.95) {
        upRef.set(0, 0, tangent.y >= 0 ? -1 : 1);
      }
      side.crossVectors(upRef, tangent);
      if (side.lengthSq() < 1e-6) {
        side.copy(prevSide);
      } else {
        side.normalize();
      }
      if (i > 0 && side.dot(prevSide) < 0) {
        side.negate();
      }
      up.crossVectors(tangent, side).normalize();
      if (up.y < 0 && Math.abs(tangent.y) < 0.85) {
        up.negate();
        side.negate();
      }
    }
    prevSide.copy(side);

    const bf = cur.bellyFlat ?? 0;
    const dr = cur.dorsalRidge ?? 0;
    const pb = cur.pearBias ?? 0;
    const fp = cur.flankPinch ?? 0;
    const ba = cur.browArch ?? 0;
    const vk = cur.ventralKeel ?? 0;
    const cb = cur.cheekBulge ?? 0;
    const gp = cur.gularPouch ?? 0;
    const dg = cur.dorsalGroove ?? 0;
    const tRing = cur.v ?? i / Math.max(1, ringCount - 1);
    const vCoord = vOffset + tRing * vScale;

    // Subtle anatomical ribcage / muscle wave along mid-body flanks
    const ribPulse =
      muscleRibs > 0
        ? Math.sin(tRing * Math.PI * 12) *
          Math.sin(tRing * Math.PI) *
          muscleRibs
        : 0;

    for (let j = 0; j < cols; j++) {
      const u = j / radial;
      // theta = 0 at dorsal ridge (+up), PI/2 at +side, PI at ventral belly (-up)
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const absSin = Math.abs(sinT);

      let lx = sinT * cur.rx;
      let ly = cosT * cur.ry;

      // Pear bias: broadens upper ribcage/shoulders (+pb) or lower abdomen (-pb)
      if (pb !== 0) {
        lx *= 1 + cosT * pb;
      }

      // Flank pinch: carves crisp lateral muscle/cheek/waist contours
      if (fp > 0) {
        const midFlank = Math.pow(absSin, 2.2) * Math.max(0, 1 - Math.abs(cosT) * 1.4);
        lx *= 1 - fp * midFlank;
      }

      // Lower-lateral anatomical musculature flare (jaw adductor cheeks, extra-oral lip shelves, caudofemoralis bridge)
      if (cb > 0 && cosT < 0.25 && cosT > -0.88) {
        const cheekMask = Math.pow(absSin, 1.45) * Math.max(0, 1 - Math.abs(cosT + 0.34) * 1.65);
        lx *= 1 + cb * 0.36 * cheekMask;
        ly -= cur.ry * cb * 0.08 * cheekMask;
      }

      // Twin dorsal-lateral brow arches / scapular ridges around +/- 42 deg
      if (ba > 0 && cosT > 0.15) {
        const archLobe = Math.pow(Math.sin(2 * Math.acos(Math.min(1, cosT))), 2);
        ly += cur.ry * ba * 0.28 * archLobe;
        lx *= 1 + ba * 0.14 * archLobe;
      }

      // Subtle dorsal epaxial twin-muscle groove flanking the vertebral spine
      if (dg > 0 && cosT > 0.45) {
        const spinePinch = Math.pow((cosT - 0.45) / 0.55, 2.2);
        const epaxialLobe = Math.sin(Math.min(1, (cosT - 0.45) / 0.55) * Math.PI);
        ly += cur.ry * dg * (0.14 * epaxialLobe - 0.1 * spinePinch);
      }

      // Subtle ribcage lateral ripples
      if (ribPulse !== 0) {
        const flankMask = Math.pow(absSin, 1.8) * Math.max(0, 0.7 - Math.abs(cosT));
        lx *= 1 + ribPulse * flankMask;
      }

      // Belly flattening on underside (cosT < 0)
      if (bf > 0 && cosT < 0) {
        ly *= 1 - bf * 0.38 * Math.pow(-cosT, 1.4);
        lx *= 1 + bf * 0.1 * Math.pow(-cosT, 1.2);
      }

      // Soft rounded ventral throat dewlap / gastralia pouch along underside
      if (gp > 0 && cosT < -0.15) {
        const pouch = Math.pow((-cosT - 0.15) / 0.85, 1.35);
        ly -= cur.ry * gp * 0.38 * pouch;
        lx *= 1 - gp * 0.12 * pouch;
      }

      // Ventral keel / sternum crest on bottom centerline (cosT < -0.5)
      if (vk > 0 && cosT < -0.5) {
        const keel = (-cosT - 0.5) / 0.5;
        ly -= cur.ry * vk * 0.32 * keel * keel;
        lx *= 1 - vk * 0.18 * keel;
      }

      // Dorsal ridge pinch at top spine (cosT > 0.45)
      if (dr > 0 && cosT > 0.45) {
        const crest = (cosT - 0.45) / 0.55;
        ly += cur.ry * dr * 0.28 * crest * crest;
        lx *= 1 - Math.min(0.45, dr * 0.22) * crest;
      }

      const px = cur.x + side.x * lx + up.x * ly;
      const py = cur.y + side.y * lx + up.y * ly;
      const pz = cur.z + side.z * lx + up.z * ly;

      positions.push(px, py, pz);
      uvs.push(u, vCoord);
    }
  }

  // Ensure outward-facing CCW winding by testing the first mid-ring normal vs radial outward vector
  let flipWinding = false;
  if (ringCount >= 2) {
    const mid = Math.floor((ringCount - 1) * 0.5);
    const a = mid * cols;
    const b = (mid + 1) * cols;
    const c = (mid + 1) * cols + 1;
    const vA = new THREE.Vector3(positions[a * 3], positions[a * 3 + 1], positions[a * 3 + 2]);
    const vB = new THREE.Vector3(positions[b * 3], positions[b * 3 + 1], positions[b * 3 + 2]);
    const vC = new THREE.Vector3(positions[c * 3], positions[c * 3 + 1], positions[c * 3 + 2]);
    const n = new THREE.Vector3().subVectors(vB, vA).cross(new THREE.Vector3().subVectors(vC, vA));
    const center = new THREE.Vector3(rings[mid].x, rings[mid].y, rings[mid].z);
    const outDir = new THREE.Vector3().subVectors(vA, center);
    if (n.dot(outDir) < 0) {
      flipWinding = true;
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    const row0 = i * cols;
    const row1 = (i + 1) * cols;
    for (let j = 0; j < radial; j++) {
      const a = row0 + j;
      const b = row1 + j;
      const c = row1 + j + 1;
      const d = row0 + j + 1;
      if (!flipWinding) {
        indices.push(a, b, c, a, c, d);
      } else {
        indices.push(a, c, b, a, d, c);
      }
    }
  }

  if (capStart && ringCount > 0) {
    const s = rings[0];
    const centerIdx = positions.length / 3;
    positions.push(s.x, s.y, s.z);
    uvs.push(0.5, vOffset);
    for (let j = 0; j < radial; j++) {
      const a = j;
      const b = j + 1;
      if (!flipWinding) {
        indices.push(centerIdx, a, b);
      } else {
        indices.push(centerIdx, b, a);
      }
    }
  }

  if (capEnd && ringCount > 0) {
    const e = rings[ringCount - 1];
    const base = (ringCount - 1) * cols;
    const centerIdx = positions.length / 3;
    positions.push(e.x, e.y, e.z);
    uvs.push(0.5, vOffset + vScale);
    for (let j = 0; j < radial; j++) {
      const a = base + j;
      const b = base + j + 1;
      if (!flipWinding) {
        indices.push(centerIdx, b, a);
      } else {
        indices.push(centerIdx, a, b);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an overlapping row of sculpted, cambered avian pennaceous feathers
 * (primary/secondary wing vanes, raptor tail chevrons, and crest plumes) so
 * feathered dinosaurs read with authentic organic plumage silhouettes rather
 * than flat ribbons.
 */
export function createLayeredPlumageGeometry(
  rootCurve: [number, number, number][],
  tipCurve: [number, number, number][],
  featherCount = 8,
  vaneWidth = 0.055,
  camber = 0.025,
  thickness = 0.012,
): THREE.BufferGeometry {
  const n = Math.min(rootCurve.length, tipCurve.length);
  if (n < 2 || featherCount < 1) {
    return new THREE.BufferGeometry();
  }

  const sampleCurve = (pts: [number, number, number][], t: number, out: THREE.Vector3) => {
    const f = Math.max(0, Math.min(1, t)) * (pts.length - 1);
    const i0 = Math.floor(f);
    const i1 = Math.min(pts.length - 1, i0 + 1);
    const a = f - i0;
    out.set(
      pts[i0][0] + (pts[i1][0] - pts[i0][0]) * a,
      pts[i0][1] + (pts[i1][1] - pts[i0][1]) * a,
      pts[i0][2] + (pts[i1][2] - pts[i0][2]) * a,
    );
  };

  const parts: THREE.BufferGeometry[] = [];
  const pRoot = new THREE.Vector3();
  const pTip = new THREE.Vector3();
  const pRootNext = new THREE.Vector3();
  const spanDir = new THREE.Vector3();
  const bladeDir = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const widthDir = new THREE.Vector3();

  for (let i = 0; i < featherCount; i++) {
    const u = featherCount === 1 ? 0.5 : i / (featherCount - 1);
    sampleCurve(rootCurve, u, pRoot);
    sampleCurve(tipCurve, u, pTip);
    const uNext = Math.min(1, u + 0.08);
    const uPrev = Math.max(0, u - 0.08);
    sampleCurve(rootCurve, uNext, pRootNext);
    if (uNext === u) {
      sampleCurve(rootCurve, uPrev, pRootNext);
      spanDir.subVectors(pRoot, pRootNext);
    } else {
      spanDir.subVectors(pRootNext, pRoot);
    }
    if (spanDir.lengthSq() < 1e-6) spanDir.set(0, 0, -1);
    spanDir.normalize();

    bladeDir.subVectors(pTip, pRoot);
    const bladeLen = Math.max(0.03, bladeDir.length());
    bladeDir.divideScalar(bladeLen);

    normal.crossVectors(spanDir, bladeDir);
    if (normal.lengthSq() < 1e-6) normal.set(1, 0, 0);
    else normal.normalize();

    widthDir.crossVectors(bladeDir, normal).normalize();

    // Slight natural shingle offset so adjacent feathers overlap cleanly without Z-fighting
    const shingleOffset = ((i % 2) * 2 - 1) * thickness * 0.45;
    const mid = pRoot
      .clone()
      .lerp(pTip, 0.52)
      .addScaledVector(normal, camber + shingleOffset);
    const tip = pTip.clone().addScaledVector(normal, shingleOffset * 0.5);
    const root = pRoot.clone().addScaledVector(normal, shingleOffset * 0.3);

    const w0 = vaneWidth * 0.42;
    const w1 = vaneWidth * 0.65;
    const w2 = vaneWidth * 0.16;

    const innerEdge: [number, number, number][] = [
      [root.x - widthDir.x * w0, root.y - widthDir.y * w0, root.z - widthDir.z * w0],
      [mid.x - widthDir.x * w1, mid.y - widthDir.y * w1, mid.z - widthDir.z * w1],
      [tip.x - widthDir.x * w2, tip.y - widthDir.y * w2, tip.z - widthDir.z * w2],
    ];
    const outerEdge: [number, number, number][] = [
      [root.x + widthDir.x * w0, root.y + widthDir.y * w0, root.z + widthDir.z * w0],
      [mid.x + widthDir.x * w1, mid.y + widthDir.y * w1, mid.z + widthDir.z * w1],
      [tip.x + widthDir.x * w2, tip.y + widthDir.y * w2, tip.z + widthDir.z * w2],
    ];

    parts.push(createMembraneGeometry(innerEdge, outerEdge, thickness, thickness * 0.35, 2, 1, thickness * 0.25));
  }

  return mergeSculptedGeometries(parts) ?? new THREE.BufferGeometry();
}

/**
 * Builds a gracefully curved, needle-tapered tooth, claw, talon, horn, or
 * dorsal osteoderm spike along a 3-point quadratic Bezier curve.
 */
export function createCurvedSpikeGeometry(
  basePos: [number, number, number],
  midPos: [number, number, number],
  tipPos: [number, number, number],
  baseRx: number,
  baseRz: number,
  radialSegments = 8,
  lengthSegments = 6,
): THREE.BufferGeometry {
  const p0 = new THREE.Vector3(...basePos);
  const p1 = new THREE.Vector3(...midPos);
  const p2 = new THREE.Vector3(...tipPos);

  const sections: LoftSection[] = [];
  for (let i = 0; i <= lengthSegments; i++) {
    const t = i / lengthSegments;
    const omt = 1 - t;
    const x = omt * omt * p0.x + 2 * omt * t * p1.x + t * t * p2.x;
    const y = omt * omt * p0.y + 2 * omt * t * p1.y + t * t * p2.y;
    const z = omt * omt * p0.z + 2 * omt * t * p1.z + t * t * p2.z;
    const taper = Math.max(0.035, Math.pow(1 - t, 0.85));
    sections.push({
      x,
      y,
      z,
      rx: Math.max(0.003, baseRx * taper),
      ry: Math.max(0.003, baseRz * taper),
      v: t,
    });
  }
  const dy = Math.abs(p2.y - p0.y);
  const horiz = Math.hypot(p2.x - p0.x, p2.z - p0.z);
  return createLoftedTubeGeometry(sections, {
    radialSegments,
    subdivisions: 1,
    capStart: true,
    capEnd: true,
    verticalMode: dy > horiz * 1.15,
  });
}

/**
 * Builds a thick, double-sided organic membrane fin (Spinosaurus sail,
 * Pterosaur patagium wing, Mosasaurus caudal fluke, Plesiosaur tail fin,
 * Raptor feather fan, Triceratops domed bone frill) with anatomical rib corrugation.
 */
export function createMembraneGeometry(
  innerCurve: [number, number, number][],
  outerCurve: [number, number, number][],
  thicknessBase: number,
  thicknessTip: number,
  chordSegments = 5,
  ribCount = 6,
  ribHeight = 0.015,
): THREE.BufferGeometry {
  const spanCount = Math.min(innerCurve.length, outerCurve.length);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rows = spanCount;
  const cols = chordSegments + 1;

  const gridPos: THREE.Vector3[][] = [];
  for (let i = 0; i < rows; i++) {
    const row: THREE.Vector3[] = [];
    const a = innerCurve[i];
    const b = outerCurve[i];
    for (let j = 0; j < cols; j++) {
      const s = j / chordSegments;
      row.push(
        new THREE.Vector3(
          a[0] + (b[0] - a[0]) * s,
          a[1] + (b[1] - a[1]) * s,
          a[2] + (b[2] - a[2]) * s,
        ),
      );
    }
    gridPos.push(row);
  }

  const gridNorm: THREE.Vector3[][] = [];
  const dU = new THREE.Vector3();
  const dV = new THREE.Vector3();
  for (let i = 0; i < rows; i++) {
    const rowN: THREE.Vector3[] = [];
    const i0 = Math.max(0, i - 1);
    const i1 = Math.min(rows - 1, i + 1);
    for (let j = 0; j < cols; j++) {
      const j0 = Math.max(0, j - 1);
      const j1 = Math.min(cols - 1, j + 1);
      dU.subVectors(gridPos[i1][j], gridPos[i0][j]);
      dV.subVectors(gridPos[i][j1], gridPos[i][j0]);
      const n = new THREE.Vector3().crossVectors(dU, dV);
      if (n.lengthSq() < 1e-8) {
        n.set(1, 0, 0);
      } else {
        n.normalize();
      }
      rowN.push(n);
    }
    gridNorm.push(rowN);
  }

  for (const sideSign of [1, -1]) {
    const baseOffset = positions.length / 3;
    for (let i = 0; i < rows; i++) {
      const u = i / Math.max(1, rows - 1);
      const ribWave =
        ribCount > 0 ? Math.pow(Math.abs(Math.sin(u * Math.PI * ribCount)), 3) : 0;
      for (let j = 0; j < cols; j++) {
        const v = j / Math.max(1, cols - 1);
        const p = gridPos[i][j];
        const n = gridNorm[i][j];
        const thick =
          (thicknessBase * (1 - v) + thicknessTip * v) * 0.5 +
          ribHeight * ribWave * (1 - v * 0.35);
        positions.push(
          p.x + n.x * thick * sideSign,
          p.y + n.y * thick * sideSign,
          p.z + n.z * thick * sideSign,
        );
        uvs.push(u, v);
      }
    }

    for (let i = 0; i < rows - 1; i++) {
      for (let j = 0; j < cols - 1; j++) {
        const a = baseOffset + i * cols + j;
        const b = baseOffset + (i + 1) * cols + j;
        const c = baseOffset + (i + 1) * cols + j + 1;
        const d = baseOffset + i * cols + j + 1;
        if (sideSign > 0) {
          indices.push(a, b, c, a, c, d);
        } else {
          indices.push(a, c, b, a, d, c);
        }
      }
    }
  }

  const backOffset = rows * cols;
  for (let i = 0; i < rows - 1; i++) {
    const f0 = i * cols + (cols - 1);
    const f1 = (i + 1) * cols + (cols - 1);
    const b0 = backOffset + f0;
    const b1 = backOffset + f1;
    indices.push(f0, f1, b1, f0, b1, b0);
  }
  for (let j = 0; j < cols - 1; j++) {
    const f0 = j;
    const f1 = j + 1;
    const b0 = backOffset + f0;
    const b1 = backOffset + f1;
    indices.push(f0, f1, b1, f0, b1, b0);
    const tf0 = (rows - 1) * cols + j;
    const tf1 = (rows - 1) * cols + j + 1;
    const tb0 = backOffset + tf0;
    const tb1 = backOffset + tf1;
    indices.push(tf0, tb0, tb1, tf0, tb1, tf1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a realistic sculpted eyeball oriented so its UV center (0.5, 0.5)
 * faces directly along `lookDir` — ensuring the vertical predator slit-pupil
 * iris texture stares fiercely in the exact outward direction!
 */
export function createSculptedEyeGeometry(
  cx: number,
  cy: number,
  cz: number,
  radius: number,
  lookDir: [number, number, number],
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(radius, 16, 12);
  const target = new THREE.Vector3(...lookDir).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(1, 0, 0),
    target,
  );
  geo.applyQuaternion(quat);
  geo.translate(cx, cy, cz);
  return geo;
}

/**
 * Builds a sculpted protective orbital eyelid / brow socket ring surrounding an
 * eyeball so eyes look deeply recessed into the dinosaur skull rather than pasted on.
 */
export function createSculptedEyelidRingGeometry(
  cx: number,
  cy: number,
  cz: number,
  eyeRadius: number,
  lookDir: [number, number, number],
  tubularSegments = 16,
): THREE.BufferGeometry {
  const geo = new THREE.TorusGeometry(
    eyeRadius * 0.96,
    eyeRadius * 0.34,
    8,
    tubularSegments,
  );
  // Orient torus hole (+Z) along lookDir and slightly compress horizontally for fierce brow
  const target = new THREE.Vector3(...lookDir).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    target,
  );
  geo.scale(1.12, 0.88, 0.85);
  geo.applyQuaternion(quat);
  geo.translate(
    cx - target.x * eyeRadius * 0.16,
    cy - target.y * eyeRadius * 0.12,
    cz - target.z * eyeRadius * 0.16,
  );
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, 0.14 + uv.getX(i) * 0.18, 0.25 + uv.getY(i) * 0.22);
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Creates a rounded organic brow ridge, muscle pad, nostril boss, or osteoderm
 * dome with clean UVs mapped to the dorsal/flank region.
 */
export function createSculptedEllipsoidGeometry(
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
  widthSegs = 14,
  heightSegs = 10,
  uvVOffset = 0.25,
): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, widthSegs, heightSegs);
  const mat = new THREE.Matrix4();
  const euler = new THREE.Euler(rotX, rotY, rotZ, 'XYZ');
  const quat = new THREE.Quaternion().setFromEuler(euler);
  mat.compose(
    new THREE.Vector3(cx, cy, cz),
    quat,
    new THREE.Vector3(rx, ry, rz),
  );
  geo.applyMatrix4(mat);

  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, 0.08 + u * 0.26, uvVOffset + v * 0.35);
  }
  uv.needsUpdate = true;
  return geo;
}

const sculptedGeoStats = {
  compiledParts: 0,
  totalVertices: 0,
  totalTriangles: 0,
  uncompressedBytes: 0,
  compressedBytes: 0,
};

export function getSculptedGeometryMetrics() {
  const savingsPercent =
    sculptedGeoStats.uncompressedBytes > 0
      ? Number(
          (
            ((sculptedGeoStats.uncompressedBytes -
              sculptedGeoStats.compressedBytes) /
              sculptedGeoStats.uncompressedBytes) *
            100
          ).toFixed(1),
        )
      : 0;
  return {
    ...sculptedGeoStats,
    savingsPercent,
    encoding: 'Float32 pos + Int8 norm + Uint16 uv + Uint8 ao',
  };
}

/**
 * Merges multiple indexed/non-indexed BufferGeometries (position, normal, uv)
 * into a single clean indexed BufferGeometry with quantized normalized Int8
 * normals, normalized Uint16 UVs, Law 3 outward triangle-winding auto-repair,
 * and Law 5 low-frequency vertex crevice AO (~41% GPU buffer VRAM reduction).
 */
export function mergeSculptedGeometries(
  geos: THREE.BufferGeometry[],
): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;

  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < geos.length; i++) {
    const g = geos[i];
    const pos = g.attributes.position;
    if (!pos) continue;
    totalVerts += pos.count;
    totalIndices += g.index ? g.index.count : pos.count;
  }
  if (totalVerts === 0 || totalIndices === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const qNormals = new Int8Array(totalVerts * 3);
  const qUvs = new Uint16Array(totalVerts * 2);
  const qColors = new Uint8Array(totalVerts * 3);
  const useUint16Idx = totalVerts <= 65535;
  const indices = useUint16Idx
    ? new Uint16Array(totalIndices)
    : new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let gIdx = 0; gIdx < geos.length; gIdx++) {
    const g = geos[gIdx];
    const pos = g.attributes.position;
    if (!pos) continue;
    if (!g.attributes.normal) g.computeVertexNormals();
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    const count = pos.count;

    for (let i = 0; i < count; i++) {
      const dst3 = (vOffset + i) * 3;
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      positions[dst3] = px;
      positions[dst3 + 1] = py;
      positions[dst3 + 2] = pz;

      const nx = norm.getX(i);
      const ny = norm.getY(i);
      const nz = norm.getZ(i);
      qNormals[dst3] = Math.max(-127, Math.min(127, Math.round(nx * 127)));
      qNormals[dst3 + 1] = Math.max(-127, Math.min(127, Math.round(ny * 127)));
      qNormals[dst3 + 2] = Math.max(-127, Math.min(127, Math.round(nz * 127)));

      const dst2 = (vOffset + i) * 2;
      const uVal = uv ? uv.getX(i) : 0.25;
      const vVal = uv ? uv.getY(i) : 0.5;
      qUvs[dst2] = Math.max(0, Math.min(65535, Math.round(uVal * 65535)));
      qUvs[dst2 + 1] = Math.max(0, Math.min(65535, Math.round(vVal * 65535)));

      // Law 5: Low-frequency structural & ventral cavity AO attribute
      const ao = Math.max(
        0.58,
        Math.min(1.0, 0.84 + ny * 0.12 + (1 - Math.abs(uVal - 0.5) * 0.25) * 0.04),
      );
      const aoByte = Math.round(ao * 255);
      qColors[dst3] = aoByte;
      qColors[dst3 + 1] = aoByte;
      qColors[dst3 + 2] = aoByte;
    }

    if (g.index) {
      const idxAttr = g.index;
      for (let i = 0; i < idxAttr.count; i++) {
        indices[iOffset++] = idxAttr.getX(i) + vOffset;
      }
    } else {
      for (let i = 0; i < count; i++) {
        indices[iOffset++] = vOffset + i;
      }
    }

    vOffset += count;
    g.dispose();
  }

  // Law 3: Verify outward triangle winding against vertex normals and auto-flip any inverted triangle
  for (let t = 0; t + 2 < iOffset; t += 3) {
    const i0 = indices[t];
    const i1 = indices[t + 1];
    const i2 = indices[t + 2];
    const ax = positions[i0 * 3];
    const ay = positions[i0 * 3 + 1];
    const az = positions[i0 * 3 + 2];
    const e1x = positions[i1 * 3] - ax;
    const e1y = positions[i1 * 3 + 1] - ay;
    const e1z = positions[i1 * 3 + 2] - az;
    const e2x = positions[i2 * 3] - ax;
    const e2y = positions[i2 * 3 + 1] - ay;
    const e2z = positions[i2 * 3 + 2] - az;
    const fnx = e1y * e2z - e1z * e2y;
    const fny = e1z * e2x - e1x * e2z;
    const fnz = e1x * e2y - e1y * e2x;
    const vnx = qNormals[i0 * 3] + qNormals[i1 * 3] + qNormals[i2 * 3];
    const vny = qNormals[i0 * 3 + 1] + qNormals[i1 * 3 + 1] + qNormals[i2 * 3 + 1];
    const vnz = qNormals[i0 * 3 + 2] + qNormals[i1 * 3 + 2] + qNormals[i2 * 3 + 2];
    if (fnx * vnx + fny * vny + fnz * vnz < -1e-4) {
      indices[t + 1] = i2;
      indices[t + 2] = i1;
    }
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Int8BufferAttribute(qNormals, 3, true));
  merged.setAttribute('uv', new THREE.Uint16BufferAttribute(qUvs, 2, true));
  merged.setAttribute('color', new THREE.Uint8BufferAttribute(qColors, 3, true));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  // Track exact quantized vs uncompressed Float32 buffer bytes
  const uncompressedBytes = totalVerts * (12 + 12 + 8) + totalIndices * 4;
  const compressedBytes =
    positions.byteLength +
    qNormals.byteLength +
    qUvs.byteLength +
    indices.byteLength;
  sculptedGeoStats.compiledParts++;
  sculptedGeoStats.totalVertices += totalVerts;
  sculptedGeoStats.totalTriangles += Math.round(totalIndices / 3);
  sculptedGeoStats.uncompressedBytes += uncompressedBytes;
  sculptedGeoStats.compressedBytes += compressedBytes;

  return merged;
}
