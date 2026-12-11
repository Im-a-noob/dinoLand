import * as THREE from 'three';

/**
 * Prop-only lofted tube & merge helpers (used by propModels.ts for Nest, Egg, and Meat Haunch).
 */

export interface LoftSection {
  x?: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  dorsalRidge?: number;
  bellyFlat?: number;
  cheekBulge?: number;
  flankPinch?: number;
  browArch?: number;
  throatDewlap?: number;
  eyeSocket?: number;
  snoutFlute?: number;
  nostrilDip?: number;
  squareBox?: number;
  keelDepth?: number;
  ribCage?: number;
  v?: number;
}

export interface LoftOptions {
  radialSegments?: number;
  subdivisions?: number;
  capStart?: boolean;
  capEnd?: boolean;
  muscleRibs?: number;
  uvUScale?: number;
  uvVScale?: number;
}

function catmullScalar(p0: number, p1: number, p2: number, p3: number, t: number): number {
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

function sampleCrossSectionRadius(
  theta: number,
  rx: number,
  ry: number,
  sec: LoftSection,
  muscleRibs = 0,
  vNorm = 0,
): { ox: number; oy: number } {
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);
  const absSin = Math.abs(sinT);

  let baseSin = sinT;
  let baseCos = cosT;
  if (sec.squareBox && sec.squareBox > 0.001) {
    const p = Math.max(0.58, 1.0 - 0.36 * Math.min(1, sec.squareBox));
    baseSin = Math.sign(sinT) * Math.pow(absSin, p);
    baseCos = Math.sign(cosT) * Math.pow(Math.abs(cosT), p);
  }

  let rModX = 1.0;
  let rModY = 1.0;

  if (sec.dorsalRidge && cosT > 0.35) {
    const crest = Math.pow((cosT - 0.35) / 0.65, 2.2);
    rModY += crest * sec.dorsalRidge;
    rModX -= crest * Math.min(0.28, sec.dorsalRidge * 0.18);
  }
  if (sec.bellyFlat && cosT < -0.2) {
    const vent = (-cosT - 0.2) / 0.8;
    rModY -= vent * sec.bellyFlat * 0.26;
    rModX += vent * sec.bellyFlat * 0.08;
  }
  if (sec.flankPinch) {
    const midSide = Math.pow(absSin, 2.0) * (1 - Math.abs(cosT) * 0.6);
    rModX -= midSide * sec.flankPinch;
  }
  const combinedRib = muscleRibs + (sec.ribCage ?? 0) * 0.085;
  if (combinedRib > 0.001) {
    const rib = Math.sin(vNorm * Math.PI * 12 + absSin * 2.4) * absSin;
    rModX += rib * combinedRib;
  }

  return {
    ox: baseSin * rx * Math.max(0.24, rModX),
    oy: baseCos * ry * Math.max(0.24, rModY),
  };
}

function interpolateAxialSections(
  sections: LoftSection[],
  subdivisions: number,
): LoftSection[] {
  if (sections.length < 2 || subdivisions <= 1) return sections;
  const out: LoftSection[] = [];
  const n = sections.length;

  for (let i = 0; i < n - 1; i++) {
    const s0 = sections[Math.max(0, i - 1)];
    const s1 = sections[i];
    const s2 = sections[i + 1];
    const s3 = sections[Math.min(n - 1, i + 2)];

    for (let k = 0; k < subdivisions; k++) {
      const t = k / subdivisions;
      out.push({
        x: catmullScalar(s0.x ?? 0, s1.x ?? 0, s2.x ?? 0, s3.x ?? 0, t),
        y: catmullScalar(s0.y, s1.y, s2.y, s3.y, t),
        z: catmullScalar(s0.z, s1.z, s2.z, s3.z, t),
        rx: Math.max(0.004, catmullScalar(s0.rx, s1.rx, s2.rx, s3.rx, t)),
        ry: Math.max(0.004, catmullScalar(s0.ry, s1.ry, s2.ry, s3.ry, t)),
        dorsalRidge: THREE.MathUtils.lerp(s1.dorsalRidge ?? 0, s2.dorsalRidge ?? 0, t),
        bellyFlat: THREE.MathUtils.lerp(s1.bellyFlat ?? 0, s2.bellyFlat ?? 0, t),
        flankPinch: THREE.MathUtils.lerp(s1.flankPinch ?? 0, s2.flankPinch ?? 0, t),
        squareBox: THREE.MathUtils.lerp(s1.squareBox ?? 0, s2.squareBox ?? 0, t),
        ribCage: THREE.MathUtils.lerp(s1.ribCage ?? 0, s2.ribCage ?? 0, t),
        v: s1.v !== undefined && s2.v !== undefined ? THREE.MathUtils.lerp(s1.v, s2.v, t) : undefined,
      });
    }
  }
  out.push(sections[n - 1]);
  return out;
}

function computeCurvatureSafeLoftFrame(
  centers: THREE.Vector3[],
  sections: LoftSection[],
  r: number,
  worldUp: THREE.Vector3,
  fallbackUp: THREE.Vector3,
  dampThickPitch: boolean,
): { right: THREE.Vector3; up: THREE.Vector3 } {
  const n = centers.length;
  const p1 = centers[Math.max(0, r - 1)];
  const n1 = centers[Math.min(n - 1, r + 1)];
  const localT = new THREE.Vector3().subVectors(n1, p1);
  if (localT.lengthSq() < 1e-6) localT.set(0, 0, 1);
  localT.normalize();

  const p2 = centers[Math.max(0, r - 2)];
  const n2 = centers[Math.min(n - 1, r + 2)];
  const wideT = new THREE.Vector3().subVectors(n2, p2);
  if (wideT.lengthSq() < 1e-6) wideT.copy(localT);
  else wideT.normalize();

  const tangent = localT.multiplyScalar(0.38).add(wideT.multiplyScalar(0.62));
  if (tangent.lengthSq() < 1e-6) tangent.set(0, 0, 1);
  tangent.normalize();

  if (dampThickPitch && tangent.z > 0.22) {
    const sec = sections[r];
    const effRy = Math.max(0.18, sec.ry * (1 + (sec.dorsalRidge ?? 0) * 0.85));
    const maxPitch = THREE.MathUtils.clamp(0.22 / effRy, 0.08, 0.58);
    tangent.y = THREE.MathUtils.clamp(tangent.y, -maxPitch, maxPitch);
    tangent.normalize();
  }

  const refUp = Math.abs(tangent.dot(worldUp)) > 0.94 ? fallbackUp : worldUp;
  const right = new THREE.Vector3().crossVectors(refUp, tangent).normalize();
  const up = new THREE.Vector3().crossVectors(tangent, right).normalize();
  return { right, up };
}

export function createLoftedTubeGeometry(
  rawSections: LoftSection[],
  opts: LoftOptions = {},
): THREE.BufferGeometry {
  const radialSegs = opts.radialSegments ?? 16;
  const subdivisions = opts.subdivisions ?? 2;
  const capStart = opts.capStart ?? true;
  const capEnd = opts.capEnd ?? true;
  const muscleRibs = opts.muscleRibs ?? 0;
  const uvUScale = opts.uvUScale ?? 1;
  const uvVScale = opts.uvVScale ?? 1;

  const sections = interpolateAxialSections(rawSections, subdivisions);
  const ringCount = sections.length;

  const arcLen = new Float32Array(ringCount);
  let totalLen = 0;
  for (let i = 1; i < ringCount; i++) {
    const dx = (sections[i].x ?? 0) - (sections[i - 1].x ?? 0);
    const dy = sections[i].y - sections[i - 1].y;
    const dz = sections[i].z - sections[i - 1].z;
    totalLen += Math.hypot(dx, dy, dz);
    arcLen[i] = totalLen;
  }
  totalLen = Math.max(0.001, totalLen);

  const centers = sections.map((s) => new THREE.Vector3(s.x ?? 0, s.y, s.z));
  const worldUp = new THREE.Vector3(0, 1, 0);
  const fallbackUp = new THREE.Vector3(0, 0, 1);

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const dampThickPitch =
    subdivisions >= 2 && Math.abs(centers[ringCount - 1].z - centers[0].z) > 0.25;

  for (let r = 0; r < ringCount; r++) {
    const { right, up } = computeCurvatureSafeLoftFrame(
      centers,
      sections,
      r,
      worldUp,
      fallbackUp,
      dampThickPitch,
    );

    const sec = sections[r];
    const vCoord = sec.v !== undefined ? sec.v * uvVScale : (arcLen[r] / totalLen) * uvVScale;

    for (let j = 0; j <= radialSegs; j++) {
      const uFrac = j / radialSegs;
      const theta = uFrac * Math.PI * 2;
      const { ox, oy } = sampleCrossSectionRadius(
        theta,
        sec.rx,
        sec.ry,
        sec,
        muscleRibs,
        arcLen[r] / totalLen,
      );

      const vx = centers[r].x + right.x * ox + up.x * oy;
      const vy = centers[r].y + right.y * ox + up.y * oy;
      const vz = centers[r].z + right.z * ox + up.z * oy;

      positions.push(vx, vy, vz);
      uvs.push(uFrac * uvUScale, vCoord);

      const bellyDark = Math.cos(theta) < -0.3 ? 0.86 : 1.0;
      colors.push(bellyDark, bellyDark, bellyDark);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < ringCount - 1; r++) {
    const r0 = r * stride;
    const r1 = (r + 1) * stride;
    for (let j = 0; j < radialSegs; j++) {
      const a = r0 + j;
      const b = r0 + j + 1;
      const c = r1 + j + 1;
      const d = r1 + j;
      indices.push(a, d, c, a, c, b);
    }
  }

  if (capStart) {
    const s0 = centers[0];
    const t0 = new THREE.Vector3().subVectors(centers[Math.min(ringCount - 1, 1)], s0);
    if (t0.lengthSq() < 1e-6) t0.set(0, 0, 1);
    t0.normalize();
    const maxR = Math.max(0.008, Math.max(sections[0].rx, sections[0].ry));
    const pushDist = Math.min(0.055, Math.max(0.008, maxR * 0.42));
    const cIdx = positions.length / 3;
    positions.push(s0.x - t0.x * pushDist, s0.y - t0.y * pushDist, s0.z - t0.z * pushDist);
    uvs.push(0.14, 0);
    colors.push(0.9, 0.9, 0.9);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(cIdx, j, j + 1);
    }
  }

  if (capEnd) {
    const baseRing = (ringCount - 1) * stride;
    const sLast = centers[ringCount - 1];
    const tLast = new THREE.Vector3().subVectors(sLast, centers[Math.max(0, ringCount - 2)]);
    if (tLast.lengthSq() < 1e-6) tLast.set(0, 0, 1);
    tLast.normalize();
    const maxR = Math.max(0.008, Math.max(sections[ringCount - 1].rx, sections[ringCount - 1].ry));
    const pushDist = Math.min(0.055, Math.max(0.008, maxR * 0.42));
    const cIdx = positions.length / 3;
    positions.push(sLast.x + tLast.x * pushDist, sLast.y + tLast.y * pushDist, sLast.z + tLast.z * pushDist);
    uvs.push(0.14, uvVScale);
    colors.push(0.9, 0.9, 0.9);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(cIdx, baseRing + j + 1, baseRing + j);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('uv2', new THREE.Float32BufferAttribute(uvs.slice(), 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function mergeSculptedGeometries(
  parts: THREE.BufferGeometry[],
): THREE.BufferGeometry | null {
  const valid = parts.filter((p) => p && p.attributes.position);
  if (valid.length === 0) return null;

  const nonIndexed = valid.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    return g;
  });

  let totalVerts = 0;
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (const g of nonIndexed) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute | undefined;
    const c = g.attributes.color as THREE.BufferAttribute | undefined;

    positions.set(p.array as Float32Array, offset * 3);
    normals.set(n.array as Float32Array, offset * 3);
    if (u && u.count === p.count) {
      uvs.set(u.array as Float32Array, offset * 2);
    } else {
      for (let i = 0; i < p.count; i++) {
        uvs[(offset + i) * 2] = 0.5;
        uvs[(offset + i) * 2 + 1] = 0.5;
      }
    }
    if (c && c.count === p.count) {
      colors.set(c.array as Float32Array, offset * 3);
    } else {
      for (let i = 0; i < p.count * 3; i++) {
        colors[offset * 3 + i] = 1.0;
      }
    }
    offset += p.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('uv2', new THREE.BufferAttribute(uvs.slice(), 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
