import * as THREE from 'three';
import { createNoise3D, type NoiseFunction3D } from 'simplex-noise';

/**
 * Geological Procedural Rock & Basalt Monolith Sculptor (powered by simplex-noise)
 *
 * Uses Voronoi-style crystallographic cleavage planes + 3-octave ridged 3D Simplex FBM
 * + sedimentary strata terracing + crease-angle weighted normals + zero-pinch cubic UVs
 * to build ultra-lightweight (~320-620 tri), realistic geological formations.
 */

function createSeededPrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface CleavagePlane {
  nx: number;
  ny: number;
  nz: number;
  dist: number;
  sharpness: number;
}

function generateCleavagePlanes(
  rng: () => number,
  count: number,
  minDist: number,
  maxDist: number,
  flattenTopBias = 0,
): CleavagePlane[] {
  const planes: CleavagePlane[] = [];
  for (let i = 0; i < count; i++) {
    // Fibonacci-jittered unit sphere directions for well-distributed rock facets
    const u = rng() * 2 - 1;
    const theta = rng() * Math.PI * 2;
    const r = Math.sqrt(Math.max(0, 1 - u * u));
    let nx = r * Math.cos(theta);
    let ny = u;
    let nz = r * Math.sin(theta);

    if (i === 0 && flattenTopBias > 0) {
      nx *= 0.28;
      nz *= 0.28;
      ny = Math.abs(ny) * 0.45 + 0.85;
    }
    const inv = 1 / Math.hypot(nx, ny, nz);
    planes.push({
      nx: nx * inv,
      ny: ny * inv,
      nz: nz * inv,
      dist:
        i === 0 && flattenTopBias > 0
          ? minDist * (1 - flattenTopBias * 0.22)
          : minDist + rng() * (maxDist - minDist),
      sharpness: 0.14 + rng() * 0.16,
    });
  }
  return planes;
}

function ridgedFbm3D(
  noise3D: NoiseFunction3D,
  x: number,
  y: number,
  z: number,
  octaves = 3,
): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = noise3D(x * freq, y * freq, z * freq);
    const ridge = 1.0 - Math.abs(n);
    sum += ridge * ridge * amp;
    norm += amp;
    freq *= 2.12;
    amp *= 0.46;
  }
  return sum / norm;
}

function smoothFbm3D(
  noise3D: NoiseFunction3D,
  x: number,
  y: number,
  z: number,
  octaves = 3,
): number {
  let sum = 0;
  let amp = 0.55;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise3D(x * freq, y * freq, z * freq) * amp;
    norm += amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return sum / norm;
}

/**
 * Assigns zero-pinch triplanar cubic UVs per triangle based on face normal,
 * and computes crease-angle normals (hard edges > creaseDeg, smooth curves <= creaseDeg).
 */
function applyCubicUvsAndCreaseNormals(
  geo: THREE.BufferGeometry,
  uvScale = 0.65,
  creaseDeg = 46,
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const vertCount = pos.count;
  const uvs = new Float32Array(vertCount * 2);
  const faceNormals = new Float32Array(vertCount * 3);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const fn = new THREE.Vector3();

  // Pass 1: Face normals + cubic box UV projection
  for (let i = 0; i < vertCount; i += 3) {
    vA.fromBufferAttribute(pos, i);
    vB.fromBufferAttribute(pos, i + 1);
    vC.fromBufferAttribute(pos, i + 2);
    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    fn.crossVectors(e1, e2).normalize();

    const ax = Math.abs(fn.x);
    const ay = Math.abs(fn.y);
    const az = Math.abs(fn.z);

    for (let k = 0; k < 3; k++) {
      const idx = i + k;
      faceNormals[idx * 3] = fn.x;
      faceNormals[idx * 3 + 1] = fn.y;
      faceNormals[idx * 3 + 2] = fn.z;

      const px = pos.getX(idx);
      const py = pos.getY(idx);
      const pz = pos.getZ(idx);

      if (ay >= ax && ay >= az) {
        uvs[idx * 2] = px * uvScale;
        uvs[idx * 2 + 1] = pz * uvScale;
      } else if (ax >= ay && ax >= az) {
        uvs[idx * 2] = pz * uvScale;
        uvs[idx * 2 + 1] = py * uvScale;
      } else {
        uvs[idx * 2] = px * uvScale;
        uvs[idx * 2 + 1] = py * uvScale;
      }
    }
  }

  // Pass 2: Spatial weld buckets for crease-angle smooth normals
  const buckets = new Map<string, number[]>();
  for (let i = 0; i < vertCount; i++) {
    const key = `${Math.round(pos.getX(i) * 500)},${Math.round(
      pos.getY(i) * 500,
    )},${Math.round(pos.getZ(i) * 500)}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(i);
  }

  const cosThresh = Math.cos(THREE.MathUtils.degToRad(creaseDeg));
  const outNormals = new Float32Array(vertCount * 3);

  for (const list of buckets.values()) {
    for (let a = 0; a < list.length; a++) {
      const ia = list[a];
      const nax = faceNormals[ia * 3];
      const nay = faceNormals[ia * 3 + 1];
      const naz = faceNormals[ia * 3 + 2];

      let sx = nax;
      let sy = nay;
      let sz = naz;
      for (let b = 0; b < list.length; b++) {
        if (a === b) continue;
        const ib = list[b];
        const nbx = faceNormals[ib * 3];
        const nby = faceNormals[ib * 3 + 1];
        const nbz = faceNormals[ib * 3 + 2];
        const dot = nax * nbx + nay * nby + naz * nbz;
        if (dot >= cosThresh) {
          sx += nbx;
          sy += nby;
          sz += nbz;
        }
      }
      const len = Math.hypot(sx, sy, sz) || 1;
      outNormals[ia * 3] = sx / len;
      outNormals[ia * 3 + 1] = sy / len;
      outNormals[ia * 3 + 2] = sz / len;
    }
  }

  geo.setAttribute('normal', new THREE.BufferAttribute(outNormals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function mergeNonIndexedRockParts(
  parts: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  const normalized = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  let totalVerts = 0;
  for (const g of normalized) {
    totalVerts += g.attributes.position.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Uint8Array(totalVerts * 3);
  let offset = 0;

  for (const g of normalized) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute;
    const c = g.attributes.color as THREE.BufferAttribute | undefined;

    positions.set(p.array as Float32Array, offset * 3);
    normals.set(n.array as Float32Array, offset * 3);
    uvs.set(u.array as Float32Array, offset * 2);
    if (c) {
      colors.set(c.array as Uint8Array, offset * 3);
    } else {
      colors.fill(220, offset * 3, (offset + p.count) * 3);
    }
    offset += p.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  return merged;
}

interface RockSculptOpts {
  seed: number;
  radius: number;
  detail: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  planeCount: number;
  flattenTopBias: number;
  ridgeAmp: number;
  strataAmp: number;
  strataFreq: number;
  groundEmbedY: number;
  baseHex: string;
  creviceHex: string;
  edgeHex: string;
  mossHex: string;
  mossStrength: number;
  uvScale?: number;
  creaseDeg?: number;
}

function buildSingleSculptedRock(opts: RockSculptOpts): THREE.BufferGeometry {
  const rng = createSeededPrng(opts.seed);
  const noise3D = createNoise3D(rng);
  const planes = generateCleavagePlanes(
    rng,
    opts.planeCount,
    opts.radius * 0.66,
    opts.radius * 0.94,
    opts.flattenTopBias,
  );

  const raw = new THREE.IcosahedronGeometry(opts.radius, opts.detail);
  const geo = raw.index ? raw.toNonIndexed() : raw;
  const pos = geo.attributes.position as THREE.BufferAttribute;

  const vertCavity = new Float32Array(pos.count);
  const vertRidgeEdge = new Float32Array(pos.count);

  const dir = new THREE.Vector3();
  const pt = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    pt.fromBufferAttribute(pos, i);
    dir.copy(pt).normalize();

    // 1. Macro asymmetrical boulder silhouette via 3D Simplex FBM
    const macro = smoothFbm3D(noise3D, dir.x * 1.15, dir.y * 1.15, dir.z * 1.15, 2);
    let r = opts.radius * (0.94 + macro * 0.24);
    pt.copy(dir).multiplyScalar(r);

    // 2. Crystallographic cleavage plane slicing (creates authentic flat rock faces & sharp edges)
    let cutAmount = 0;
    let maxPlaneRatio = 0;
    for (let p = 0; p < planes.length; p++) {
      const pl = planes[p];
      const proj = pt.x * pl.nx + pt.y * pl.ny + pt.z * pl.nz;
      const ratio = proj / pl.dist;
      if (ratio > maxPlaneRatio) maxPlaneRatio = ratio;
      if (proj > pl.dist) {
        const excess = proj - pl.dist;
        // Soft-beveled cut so cleavage ridges stay realistic, never razor-thin artifacts
        const push = excess * (0.72 + 0.22 * Math.tanh(excess / pl.sharpness));
        pt.x -= pl.nx * push;
        pt.y -= pl.ny * push;
        pt.z -= pl.nz * push;
        cutAmount += push;
      }
    }

    // 3. Ridged multifractal 3D Simplex crags & micro-fractures
    const ridge = ridgedFbm3D(noise3D, pt.x * 1.35, pt.y * 1.35, pt.z * 1.35, 3);
    const fine = noise3D(pt.x * 3.2, pt.y * 3.2, pt.z * 3.2);
    const cragOffset = (ridge - 0.42) * opts.ridgeAmp + fine * (opts.ridgeAmp * 0.22);
    pt.addScaledVector(dir, cragOffset);

    // 4. Tilted sedimentary strata ledges
    const strataPhase =
      (pt.y * 0.92 + pt.x * 0.22 - pt.z * 0.16 + fine * 0.28) * opts.strataFreq;
    const strataStep = (Math.sin(strataPhase) + 0.35 * Math.sin(strataPhase * 2.0)) * opts.strataAmp;
    pt.x += dir.x * strataStep;
    pt.z += dir.z * strataStep;

    // 5. Non-uniform geological proportions + grounded flared bottom skirt
    pt.x *= opts.scaleX;
    pt.y *= opts.scaleY;
    pt.z *= opts.scaleZ;

    // Ground the rock bottom-center so it sits solidly embedded in sloped terrain
    const liftedY = pt.y + opts.radius * opts.scaleY * 0.56;
    if (liftedY < 0.22) {
      // Gently flare base outward for seated earth-hugging silhouette
      const baseT = THREE.MathUtils.clamp((0.22 - liftedY) / 0.55, 0, 1);
      pt.x *= 1 + baseT * 0.14;
      pt.z *= 1 + baseT * 0.14;
    }
    pt.y = Math.max(opts.groundEmbedY, liftedY);

    pos.setXYZ(i, pt.x, pt.y, pt.z);
    vertCavity[i] = THREE.MathUtils.clamp(
      (0.58 - ridge) * 1.15 + Math.max(0, 0.35 - pt.y * 0.55) * 0.7,
      0,
      1,
    );
    vertRidgeEdge[i] = THREE.MathUtils.clamp(
      cutAmount * 1.35 + (ridge > 0.65 ? (ridge - 0.65) * 1.9 : 0),
      0,
      1,
    );
  }

  // Compute zero-pinch cubic UVs and crisp crease-angle normals
  applyCubicUvsAndCreaseNormals(geo, opts.uvScale ?? 0.62, opts.creaseDeg ?? 44);

  // Bake geological vertex colors: crevice AO, weathered mineral edge wear, moss/lichen cap, damp soil base
  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const col = new Uint8Array(pos.count * 3);
  const cBase = new THREE.Color(opts.baseHex);
  const cCrevice = new THREE.Color(opts.creviceHex);
  const cEdge = new THREE.Color(opts.edgeHex);
  const cMoss = new THREE.Color(opts.mossHex);
  const cOut = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ny = nrm.getY(i);

    const mineralNoise = noise3D(vx * 2.4 + 9.1, vy * 2.4, vz * 2.4 - 4.7);
    const downMask = THREE.MathUtils.clamp(
      -ny * 0.65 + vertCavity[i] * 0.75 + (vy < 0.25 ? (0.25 - vy) * 1.4 : 0),
      0,
      1,
    );
    const mossMask =
      THREE.MathUtils.clamp((ny - 0.42) / 0.48, 0, 1) *
      THREE.MathUtils.clamp(0.6 + mineralNoise * 0.55, 0, 1) *
      opts.mossStrength;
    const edgeMask = THREE.MathUtils.clamp(
      vertRidgeEdge[i] * 0.58 + Math.max(0, ny) * 0.16,
      0,
      0.72,
    );

    cOut.copy(cBase);
    cOut.lerp(cCrevice, downMask * 0.68);
    cOut.lerp(cEdge, edgeMask * 0.42);
    cOut.lerp(cMoss, mossMask);
    cOut.offsetHSL(0, 0, mineralNoise * 0.045);

    col[i * 3] = Math.max(0, Math.min(255, Math.round(cOut.r * 255)));
    col[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(cOut.g * 255)));
    col[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(cOut.b * 255)));
  }

  geo.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Generates 3 distinct, ultra-lightweight geological boulder/outcrop variants
 * for multi-archetype instancing across all island biomes.
 */
export function createGeologicalRockVariants(): [
  THREE.BufferGeometry,
  THREE.BufferGeometry,
  THREE.BufferGeometry,
] {
  // Variant 0: Clustered Weathered Boulder Outcrop (Hero fractured boulder + 2 nested companion scree stones)
  const heroBoulder = buildSingleSculptedRock({
    seed: 4109,
    radius: 1.18,
    detail: 2,
    scaleX: 1.28,
    scaleY: 0.86,
    scaleZ: 1.08,
    planeCount: 8,
    flattenTopBias: 0.35,
    ridgeAmp: 0.22,
    strataAmp: 0.06,
    strataFreq: 5.5,
    groundEmbedY: -0.06,
    baseHex: '#8C9089',
    creviceHex: '#2F3338',
    edgeHex: '#BDBCB2',
    mossHex: '#4E6E3B',
    mossStrength: 0.44,
    uvScale: 0.58,
    creaseDeg: 42,
  });

  const screeA = buildSingleSculptedRock({
    seed: 4177,
    radius: 0.56,
    detail: 1,
    scaleX: 1.15,
    scaleY: 0.72,
    scaleZ: 0.96,
    planeCount: 6,
    flattenTopBias: 0.2,
    ridgeAmp: 0.14,
    strataAmp: 0.04,
    strataFreq: 6.2,
    groundEmbedY: -0.05,
    baseHex: '#848881',
    creviceHex: '#2D3035',
    edgeHex: '#B5B4AA',
    mossHex: '#4B6A39',
    mossStrength: 0.4,
    uvScale: 0.78,
    creaseDeg: 40,
  });
  screeA.rotateY(1.1);
  screeA.translate(0.95, -0.01, 0.52);

  const screeB = buildSingleSculptedRock({
    seed: 4219,
    radius: 0.44,
    detail: 1,
    scaleX: 1.08,
    scaleY: 0.65,
    scaleZ: 1.22,
    planeCount: 6,
    flattenTopBias: 0.15,
    ridgeAmp: 0.12,
    strataAmp: 0.03,
    strataFreq: 6.8,
    groundEmbedY: -0.05,
    baseHex: '#7E827C',
    creviceHex: '#2A2D32',
    edgeHex: '#AEADA3',
    mossHex: '#466436',
    mossStrength: 0.36,
    uvScale: 0.85,
    creaseDeg: 40,
  });
  screeB.rotateY(-0.85);
  screeB.translate(-0.88, -0.02, -0.46);

  const variantCluster = mergeNonIndexedRockParts([heroBoulder, screeA, screeB]);
  variantCluster.computeBoundingSphere();

  // Variant 1: Stratified Flat-Topped Sedimentary Slab (wide terraced mossy outcrop)
  const mainSlab = buildSingleSculptedRock({
    seed: 7823,
    radius: 1.24,
    detail: 2,
    scaleX: 1.44,
    scaleY: 0.62,
    scaleZ: 1.18,
    planeCount: 9,
    flattenTopBias: 0.85,
    ridgeAmp: 0.18,
    strataAmp: 0.11,
    strataFreq: 7.4,
    groundEmbedY: -0.06,
    baseHex: '#948F84',
    creviceHex: '#35373A',
    edgeHex: '#C2BCB0',
    mossHex: '#52743F',
    mossStrength: 0.56,
    uvScale: 0.54,
    creaseDeg: 38,
  });

  const upperLedge = buildSingleSculptedRock({
    seed: 7879,
    radius: 0.68,
    detail: 1,
    scaleX: 1.22,
    scaleY: 0.52,
    scaleZ: 0.94,
    planeCount: 7,
    flattenTopBias: 0.9,
    ridgeAmp: 0.12,
    strataAmp: 0.07,
    strataFreq: 8.2,
    groundEmbedY: -0.04,
    baseHex: '#9B968B',
    creviceHex: '#383A3E',
    edgeHex: '#C9C3B7',
    mossHex: '#587A44',
    mossStrength: 0.56,
    uvScale: 0.72,
    creaseDeg: 38,
  });
  upperLedge.rotateY(0.65);
  upperLedge.translate(-0.28, 0.58, 0.14);

  const variantSlab = mergeNonIndexedRockParts([mainSlab, upperLedge]);
  variantSlab.computeBoundingSphere();

  // Variant 2: Angular Fractured Cliff Crag (taller dark volcanic/slate cleavage spire)
  const variantCrag = buildSingleSculptedRock({
    seed: 9511,
    radius: 1.15,
    detail: 2,
    scaleX: 1.04,
    scaleY: 1.32,
    scaleZ: 0.96,
    planeCount: 10,
    flattenTopBias: 0.1,
    ridgeAmp: 0.28,
    strataAmp: 0.07,
    strataFreq: 5.0,
    groundEmbedY: -0.06,
    baseHex: '#7B8084',
    creviceHex: '#282C32',
    edgeHex: '#B2B5B8',
    mossHex: '#466238',
    mossStrength: 0.34,
    uvScale: 0.56,
    creaseDeg: 36,
  });

  return [variantCluster, variantSlab, variantCrag];
}

/**
 * Generates a realistic volcanic Columnar Basalt Monolith cluster:
 * 7 interlocked hexagonal basalt prisms with stepped fractured tops,
 * simplex-noise surface cleavage, and a skirt of fractured talus stones.
 */
export function createColumnarBasaltMonolithGeometry(): THREE.BufferGeometry {
  const rng = createSeededPrng(88317);
  const noise3D = createNoise3D(rng);
  const parts: THREE.BufferGeometry[] = [];

  // 7 hexagonal columns packed like real Giant's Causeway / volcanic dike formations
  const columns: Array<{
    ox: number;
    oz: number;
    rBot: number;
    rTop: number;
    h: number;
    tiltX: number;
    tiltZ: number;
    capSlopeX: number;
    capSlopeZ: number;
    rotY: number;
  }> = [
    { ox: 0.0, oz: 0.0, rBot: 0.78, rTop: 0.58, h: 4.85, tiltX: 0.03, tiltZ: 0.05, capSlopeX: 0.36, capSlopeZ: -0.18, rotY: 0.1 },
    { ox: 0.88, oz: 0.32, rBot: 0.62, rTop: 0.48, h: 3.55, tiltX: -0.05, tiltZ: -0.11, capSlopeX: -0.28, capSlopeZ: 0.22, rotY: 0.52 },
    { ox: -0.82, oz: -0.36, rBot: 0.6, rTop: 0.44, h: 2.95, tiltX: 0.06, tiltZ: 0.12, capSlopeX: 0.32, capSlopeZ: 0.24, rotY: 0.95 },
    { ox: 0.24, oz: -0.86, rBot: 0.56, rTop: 0.42, h: 2.35, tiltX: -0.09, tiltZ: 0.04, capSlopeX: -0.22, capSlopeZ: -0.34, rotY: 0.32 },
    { ox: -0.44, oz: 0.78, rBot: 0.54, rTop: 0.42, h: 1.85, tiltX: 0.08, tiltZ: -0.05, capSlopeX: 0.24, capSlopeZ: 0.28, rotY: 0.74 },
    { ox: 1.18, oz: -0.52, rBot: 0.48, rTop: 0.38, h: 1.38, tiltX: -0.08, tiltZ: -0.14, capSlopeX: -0.3, capSlopeZ: -0.15, rotY: 0.18 },
    { ox: -1.12, oz: 0.42, rBot: 0.46, rTop: 0.36, h: 1.12, tiltX: 0.09, tiltZ: 0.15, capSlopeX: 0.26, capSlopeZ: 0.18, rotY: 0.6 },
  ];

  const cBase = new THREE.Color('#3C414A');
  const cCav = new THREE.Color('#181B21');
  const cEdge = new THREE.Color('#77746E');
  const cEmberSoot = new THREE.Color('#4A3229');
  const cOut = new THREE.Color();

  for (let cIdx = 0; cIdx < columns.length; cIdx++) {
    const col = columns[cIdx];
    const raw = new THREE.CylinderGeometry(col.rTop, col.rBot, col.h, 6, 6, false);
    const geo = raw.toNonIndexed();
    const pos = geo.attributes.position as THREE.BufferAttribute;

    for (let i = 0; i < pos.count; i++) {
      let vx = pos.getX(i);
      let vy = pos.getY(i) + col.h * 0.5; // shift bottom to Y=0
      let vz = pos.getZ(i);

      const hT = THREE.MathUtils.clamp(vy / col.h, 0, 1);

      // Angled crystalline fractured top face
      if (hT > 0.78) {
        const capW = (hT - 0.78) / 0.22;
        vy += (vx * col.capSlopeX + vz * col.capSlopeZ) * capW;
      }

      // Stepped columnar jointing notches + subtle 3D simplex edge chipping
      const jointStep =
        Math.sin(vy * 3.4 + cIdx * 1.7) * 0.032 +
        noise3D((vx + col.ox) * 1.8, vy * 1.2, (vz + col.oz) * 1.8) * 0.075;
      const rad = Math.hypot(vx, vz);
      if (rad > 0.02) {
        const scaleR = (rad + jointStep) / rad;
        vx *= scaleR;
        vz *= scaleR;
      }

      pos.setXYZ(i, vx, vy, vz);
    }

    geo.rotateY(col.rotY);
    geo.rotateX(col.tiltX);
    geo.rotateZ(col.tiltZ);
    geo.translate(col.ox, -0.04, col.oz);

    applyCubicUvsAndCreaseNormals(geo, 0.55, 28);

    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    const colAttr = new Uint8Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const ny = nrm.getY(i);
      const hT = THREE.MathUtils.clamp(vy / 4.8, 0, 1);
      const nVal = noise3D(vx * 2.1, vy * 1.5, vz * 2.1);

      cOut.copy(cBase);
      // Dark volcanic cavity occlusion at column seams & base
      const seamAO = THREE.MathUtils.clamp((1 - hT) * 0.65 + Math.max(0, -ny) * 0.5, 0, 1);
      cOut.lerp(cCav, seamAO * 0.78);
      // Warm ash-weathered fracture highlights on angled top caps
      const topMask = THREE.MathUtils.clamp((ny - 0.5) * 1.8 + hT * 0.35, 0, 1);
      cOut.lerp(cEdge, topMask * 0.52);
      // Subtle iron-oxide scorch warmth near volcanic fissures at the base
      const scorchMask = THREE.MathUtils.clamp((1 - vy * 0.85) * (0.5 + nVal * 0.5), 0, 1);
      cOut.lerp(cEmberSoot, scorchMask * 0.34);
      cOut.offsetHSL(0, 0, nVal * 0.035);

      colAttr[i * 3] = Math.max(0, Math.min(255, Math.round(cOut.r * 255)));
      colAttr[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(cOut.g * 255)));
      colAttr[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(cOut.b * 255)));
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colAttr, 3, true));
    parts.push(geo);
  }

  // Add 3 angular fractured basalt scree wedges grounding the monolith collar
  const screeSpecs: Array<[number, number, number, number]> = [
    [1.25, 0.78, 0.44, 511],
    [-1.18, -0.74, 0.4, 523],
    [0.12, 1.24, 0.38, 541],
  ];
  for (const [sx, sz, rad, seed] of screeSpecs) {
    const wedge = buildSingleSculptedRock({
      seed,
      radius: rad,
      detail: 1,
      scaleX: 1.25,
      scaleY: 0.72,
      scaleZ: 1.05,
      planeCount: 6,
      flattenTopBias: 0.3,
      ridgeAmp: 0.14,
      strataAmp: 0.03,
      strataFreq: 6.0,
      groundEmbedY: -0.04,
      baseHex: '#353A42',
      creviceHex: '#17191E',
      edgeHex: '#6A6965',
      mossHex: '#484942',
      mossStrength: 0.14,
      uvScale: 0.85,
      creaseDeg: 32,
    });
    wedge.translate(sx, 0, sz);
    parts.push(wedge);
  }

  const merged = mergeNonIndexedRockParts(parts);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Generates a realistic centered rolling physics boulder (radius ~1.0, origin at center of mass)
 * using cleavage planes + ridged 3D simplex noise for `physicsEngine.ts`.
 */
export function createSimplexDynamicBoulderGeometry(
  seed: number,
  kind: 'basalt' | 'moss_rock' | 'obsidian',
): THREE.BufferGeometry {
  const rng = createSeededPrng(Math.floor(seed * 9973) + 137);
  const noise3D = createNoise3D(rng);
  const planes = generateCleavagePlanes(
    rng,
    kind === 'obsidian' ? 10 : 8,
    kind === 'obsidian' ? 0.76 : 0.82,
    0.98,
    0,
  );

  const raw = new THREE.IcosahedronGeometry(1.0, 2);
  const geo = raw.index ? raw.toNonIndexed() : raw;
  const pos = geo.attributes.position as THREE.BufferAttribute;

  const pt = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const cavity = new Float32Array(pos.count);
  const edge = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    pt.fromBufferAttribute(pos, i);
    dir.copy(pt).normalize();

    const macro = smoothFbm3D(noise3D, dir.x * 1.2, dir.y * 1.2, dir.z * 1.2, 2);
    pt.copy(dir).multiplyScalar(0.98 + macro * 0.14);

    let cut = 0;
    for (let p = 0; p < planes.length; p++) {
      const pl = planes[p];
      const proj = pt.x * pl.nx + pt.y * pl.ny + pt.z * pl.nz;
      if (proj > pl.dist) {
        const excess = proj - pl.dist;
        const push = excess * (0.68 + 0.24 * Math.tanh(excess / pl.sharpness));
        pt.x -= pl.nx * push;
        pt.y -= pl.ny * push;
        pt.z -= pl.nz * push;
        cut += push;
      }
    }

    const ridge = ridgedFbm3D(noise3D, pt.x * 1.6, pt.y * 1.6, pt.z * 1.6, 3);
    const amp = kind === 'obsidian' ? 0.14 : 0.11;
    pt.addScaledVector(dir, (ridge - 0.45) * amp);

    // Keep roughly spherical envelope so rolling collision radius stays accurate
    const len = pt.length();
    const clampedLen = THREE.MathUtils.clamp(len, 0.78, 1.08);
    pt.multiplyScalar(clampedLen / Math.max(0.001, len));

    pos.setXYZ(i, pt.x, pt.y, pt.z);
    cavity[i] = THREE.MathUtils.clamp((0.55 - ridge) * 1.25, 0, 1);
    edge[i] = THREE.MathUtils.clamp(cut * 1.5, 0, 1);
  }

  applyCubicUvsAndCreaseNormals(geo, 0.72, kind === 'obsidian' ? 30 : 42);

  const nrm = geo.attributes.normal as THREE.BufferAttribute;
  const colors = new Uint8Array(pos.count * 3);
  const cBase = new THREE.Color(
    kind === 'obsidian' ? '#2B2830' : kind === 'moss_rock' ? '#63685C' : '#6D6862',
  );
  const cCrev = new THREE.Color(
    kind === 'obsidian' ? '#131118' : kind === 'moss_rock' ? '#363C32' : '#3A3734',
  );
  const cHi = new THREE.Color(
    kind === 'obsidian' ? '#5E5664' : kind === 'moss_rock' ? '#6F8B53' : '#9B948A',
  );
  const cOut = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const ny = nrm.getY(i);
    const grain = noise3D(vx * 3.1, vy * 3.1, vz * 3.1);

    cOut.copy(cBase);
    cOut.lerp(cCrev, cavity[i] * 0.65);
    const hiMask =
      kind === 'moss_rock'
        ? THREE.MathUtils.clamp((ny * 0.5 + 0.5) * (0.55 + grain * 0.5), 0, 1) * 0.65
        : THREE.MathUtils.clamp(edge[i] * 0.55 + Math.max(0, ny) * 0.25, 0, 0.7);
    cOut.lerp(cHi, hiMask);
    cOut.offsetHSL(0, 0, grain * 0.04);

    colors[i * 3] = Math.max(0, Math.min(255, Math.round(cOut.r * 255)));
    colors[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(cOut.g * 255)));
    colors[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(cOut.b * 255)));
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  geo.computeBoundingSphere();
  return geo;
}
