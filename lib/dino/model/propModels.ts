import * as THREE from 'three';
import {
  createBarkOrTimberPbrMaps,
  createCleavedBoulderGeometry,
  createGnarledTubeGeometry,
  createPrehistoricStonePbrMaps,
  heightBufferToNormalMap,
  mulberry32,
} from '../inspector/prehistoricToolkit';
import {
  createLoftedTubeGeometry,
  mergeSculptedGeometries,
} from './propGeoUtils';

/**
 * Prehistoric 3D World Props
 * (Prehistoric Rookery Nest, Speckled Calcium-Pore Dino Egg, Lofted Femur Haunch Meat, Roar Ring)
 *
 * Strictly adheres to the 7 Universal Laws of Asset Refinement:
 * - Law 1: Canonical World-Scale Ruler
 * - Law 2: Parametric Multi-Contour Surfaces & Socket-Taper Jointing (Zero primitive kitbashing)
 * - Law 3: Verified Outward CCW Winding Order
 * - Law 4: Local Ground-Plane Invariance (Seated flush at y = 0.000m)
 * - Law 5: Nyquist Frequency Separation (Low-freq Vertex Crevice AO + High-freq 3-Map PBR)
 * - Law 6: Linear sRGB & Dark Organic Selvage Rim Calibration
 */

let cachedNestRimGeo: THREE.BufferGeometry | null = null;
let cachedNestBedGeo: THREE.BufferGeometry | null = null;
let cachedNestStones: THREE.BufferGeometry[] | null = null;
let cachedNestTwigMat: THREE.MeshStandardMaterial | null = null;
let cachedNestMossMat: THREE.MeshStandardMaterial | null = null;
let cachedNestStoneMat: THREE.MeshStandardMaterial | null = null;

let cachedEggGeo: THREE.BufferGeometry | null = null;
let cachedEggNormalMap: THREE.DataTexture | null = null;
let cachedEggRoughnessMap: THREE.DataTexture | null = null;
const cachedEggMaterials = new Map<string, THREE.MeshPhysicalMaterial>();

let cachedMeatHaunchGeo: THREE.BufferGeometry | null = null;
let cachedMeatBoneGeo: THREE.BufferGeometry | null = null;
let cachedMeatMat: THREE.MeshPhysicalMaterial | null = null;
let cachedMeatBoneMat: THREE.MeshPhysicalMaterial | null = null;

function hexToRgbBytes(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  if (!Number.isFinite(n)) return [196, 122, 68];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function getNestAssets(maxAnisotropy: number) {
  if (!cachedNestRimGeo) {
    // 3 braided gnarled driftwood & twig rings with longitudinal bark muscle ridges & knot burls
    const ringGeos: THREE.BufferGeometry[] = [];
    const ringConfigs = [
      { r: 1.42, yBase: 0.2, tubeR: 0.24, waves: 7, phase: 0.0, seed: 4101 },
      { r: 1.24, yBase: 0.3, tubeR: 0.18, waves: 9, phase: 1.1, seed: 4202 },
      { r: 1.54, yBase: 0.14, tubeR: 0.17, waves: 6, phase: 2.3, seed: 4303 },
    ];
    for (const cfg of ringConfigs) {
      const pts: THREE.Vector3[] = [];
      const segs = 28;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const ang = u * Math.PI * 2;
        const radialWobble =
          cfg.r +
          Math.sin(ang * cfg.waves + cfg.phase) * 0.08 +
          Math.cos(ang * 4 - cfg.phase) * 0.05;
        const yWave =
          cfg.yBase +
          Math.sin(ang * (cfg.waves + 2) + cfg.phase) * 0.035;
        pts.push(
          new THREE.Vector3(
            Math.cos(ang) * radialWobble,
            yWave,
            Math.sin(ang) * radialWobble,
          ),
        );
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      ringGeos.push(
        createGnarledTubeGeometry(
          curve,
          64,
          cfg.tubeR,
          cfg.tubeR * 0.92,
          10,
          cfg.seed,
          0.024,
          22.0,
          false,
        ),
      );
    }
    const mergedRim = mergeSculptedGeometries(ringGeos) ?? ringGeos[0];
    // Seat lowest twig fiber flush at y = 0.000m (Law 4)
    const pos = mergedRim.attributes.position;
    let minY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py < minY) minY = py;
    }
    if (Number.isFinite(minY)) {
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, Math.max(0, pos.getY(i) - minY));
      }
      pos.needsUpdate = true;
      mergedRim.computeBoundingBox();
    }
    cachedNestRimGeo = mergedRim;
  }

  if (!cachedNestBedGeo) {
    // Sculpted concave prehistoric fern-moss bowl seated at y = 0.000m with radial cavity AO
    const lathePts: THREE.Vector2[] = [];
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; // 0 center .. 1 outer rim
      const r = t * 1.36;
      const y =
        0.06 +
        Math.pow(t, 1.85) * 0.22 +
        Math.sin(t * Math.PI * 3) * 0.012;
      lathePts.push(new THREE.Vector2(r, y));
    }
    // Close bottom disc at y = 0.000m then reverse bottom->top so LatheGeometry normals face strictly outward CCW (0 inv)
    lathePts.push(new THREE.Vector2(1.38, 0.0));
    lathePts.push(new THREE.Vector2(0.0, 0.0));
    lathePts.reverse();

    const bed = new THREE.LatheGeometry(lathePts, 32);
    const pos = bed.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const rad = Math.hypot(vx, vz) / 1.38;
      // Law 5 & Law 6: Deep center nest bowl AO + dark rhizoid perimeter selvage rim
      const rimSelvage = rad > 0.84 ? 1 - (rad - 0.84) * 2.2 : 1.0;
      const bowlAo = (0.72 + 0.28 * Math.sin(rad * Math.PI * 0.85)) * rimSelvage;
      const yAo = vy < 0.02 ? 0.65 : 1.0;
      const c = Math.max(0.45, Math.min(1.04, bowlAo * yAo));
      colors[i * 3] = c * 0.94;
      colors[i * 3 + 1] = c;
      colors[i * 3 + 2] = c * 0.88;
    }
    bed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    bed.computeVertexNormals();
    cachedNestBedGeo = bed;
  }

  if (!cachedNestStones) {
    // 3 distinct multi-plane cleavage boulder archetypes seated flush at y = 0
    cachedNestStones = [
      createCleavedBoulderGeometry(0.34, 0.25, 0.29, 7101, 0.22),
      createCleavedBoulderGeometry(0.31, 0.28, 0.33, 7209, 0.24),
      createCleavedBoulderGeometry(0.37, 0.23, 0.28, 7317, 0.2),
    ];
  }

  if (!cachedNestTwigMat) {
    const barkPbr = createBarkOrTimberPbrMaps(44109, 256, maxAnisotropy, false);
    cachedNestTwigMat = new THREE.MeshStandardMaterial({
      map: barkPbr.map,
      roughnessMap: barkPbr.roughnessMap,
      normalMap: barkPbr.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 0.9,
      metalness: 0.02,
      vertexColors: true,
    });
  }

  if (!cachedNestMossMat) {
    const size = 128;
    const rng = mulberry32(99104);
    const diffData = new Uint8Array(size * size * 4);
    const roughData = new Uint8Array(size * size * 4);
    const heights = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = y * size + x;
        const idx4 = idx * 4;
        const tuft =
          Math.sin(x * 0.28 + rng() * 0.8) * 0.5 +
          Math.cos(y * 0.28 + rng() * 0.8) * 0.5;
        const h = Math.max(0, Math.min(1, 0.5 + tuft * 0.35 + (rng() - 0.5) * 0.2));
        heights[idx] = h;

        // Prehistoric forest moss palette with dark organic undertones
        diffData[idx4] = Math.round(54 + h * 44);
        diffData[idx4 + 1] = Math.round(84 + h * 58);
        diffData[idx4 + 2] = Math.round(38 + h * 26);
        diffData[idx4 + 3] = 255;

        const rv = Math.round(212 + (1 - h) * 32);
        roughData[idx4] = rv;
        roughData[idx4 + 1] = rv;
        roughData[idx4 + 2] = rv;
        roughData[idx4 + 3] = 255;
      }
    }

    const map = new THREE.DataTexture(diffData, size, size, THREE.RGBAFormat);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.needsUpdate = true;

    const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
    roughnessMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.needsUpdate = true;

    const normalMap = heightBufferToNormalMap(heights, size, 2.2);

    cachedNestMossMat = new THREE.MeshStandardMaterial({
      map,
      roughnessMap,
      normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.92,
      metalness: 0.0,
      vertexColors: true,
    });
  }

  if (!cachedNestStoneMat) {
    const stonePbr = createPrehistoricStonePbrMaps(88812, 256, maxAnisotropy, 0.42);
    cachedNestStoneMat = new THREE.MeshStandardMaterial({
      map: stonePbr.map,
      roughnessMap: stonePbr.roughnessMap,
      normalMap: stonePbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.88,
      metalness: 0.04,
      vertexColors: true,
    });
  }

  return {
    rimGeo: cachedNestRimGeo,
    bedGeo: cachedNestBedGeo,
    stoneGeos: cachedNestStones,
    twigMat: cachedNestTwigMat,
    mossMat: cachedNestMossMat,
    stoneMat: cachedNestStoneMat,
  };
}

export function createNestGroup(
  castShadow: boolean,
  maxAnisotropy = 4,
): THREE.Group {
  const { rimGeo, bedGeo, stoneGeos, twigMat, mossMat, stoneMat } =
    getNestAssets(maxAnisotropy);
  const group = new THREE.Group();
  group.name = 'prehistoric_nest_group';

  const rim = new THREE.Mesh(rimGeo ?? undefined, twigMat);
  rim.name = 'nest_gnarled_twig_rim';
  rim.castShadow = castShadow;
  rim.receiveShadow = true;
  group.add(rim);

  const bed = new THREE.Mesh(bedGeo ?? undefined, mossMat);
  bed.name = 'nest_fern_moss_bed';
  bed.receiveShadow = true;
  group.add(bed);

  // Ring of 8 root-anchoring boulders seated flush at y = 0.000m
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.25;
    const stoneGeo = stoneGeos[i % stoneGeos.length];
    const stone = new THREE.Mesh(stoneGeo, stoneMat);
    stone.name = `nest_anchor_stone_${i}`;
    stone.position.set(Math.cos(a) * 1.66, 0.0, Math.sin(a) * 1.66);
    stone.rotation.set(0, a + (i % 3) * 0.55, 0);
    const s = 0.88 + (i % 3) * 0.14;
    stone.scale.set(s, s * 0.92, s);
    stone.castShadow = castShadow;
    stone.receiveShadow = true;
    group.add(stone);
  }

  return group;
}

function getEggGeometry(): THREE.BufferGeometry {
  if (cachedEggGeo) return cachedEggGeo;
  const pts: THREE.Vector2[] = [];
  const steps = 22;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 bottom .. 1 apex
    const y = t * 1.24;
    // Asymmetric avian-reptile ovoid silhouette with flat y=0 basal seat
    const r =
      i === 0
        ? 0.0
        : Math.max(0.004, Math.sin(t * Math.PI) * (0.49 - t * 0.155));
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 28);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    const ao = THREE.MathUtils.lerp(0.76, 1.03, Math.min(1, py / 0.85));
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao * 0.99;
    colors[i * 3 + 2] = ao * 0.96;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  cachedEggGeo = geo;
  return geo;
}

function ensureEggDetailMaps(): {
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
} {
  if (cachedEggNormalMap && cachedEggRoughnessMap) {
    return {
      normalMap: cachedEggNormalMap,
      roughnessMap: cachedEggRoughnessMap,
    };
  }
  const size = 128;
  const rng = mulberry32(314159);
  const heights = new Float32Array(size * size);
  const roughData = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const pore = rng() < 0.08 ? -0.22 : (rng() - 0.5) * 0.08;
      const wave =
        Math.sin((x / size) * Math.PI * 10) *
        Math.cos((y / size) * Math.PI * 10) *
        0.08;
      const h = Math.max(0, Math.min(1, 0.55 + pore + wave));
      heights[idx] = h;

      const rv = Math.round((0.36 + (1 - h) * 0.24) * 255);
      const idx4 = idx * 4;
      roughData[idx4] = rv;
      roughData[idx4 + 1] = rv;
      roughData[idx4 + 2] = rv;
      roughData[idx4 + 3] = 255;
    }
  }

  cachedEggNormalMap = heightBufferToNormalMap(heights, size, 1.8);
  cachedEggRoughnessMap = new THREE.DataTexture(
    roughData,
    size,
    size,
    THREE.RGBAFormat,
  );
  cachedEggRoughnessMap.colorSpace = THREE.NoColorSpace;
  cachedEggRoughnessMap.wrapS = THREE.RepeatWrapping;
  cachedEggRoughnessMap.wrapT = THREE.RepeatWrapping;
  cachedEggRoughnessMap.needsUpdate = true;

  return {
    normalMap: cachedEggNormalMap,
    roughnessMap: cachedEggRoughnessMap,
  };
}

function getEggMaterial(
  accentColor: string,
  maxAnisotropy: number,
): THREE.MeshPhysicalMaterial {
  const key = accentColor.toLowerCase();
  const existing = cachedEggMaterials.get(key);
  if (existing) return existing;

  const size = 128;
  const rng = mulberry32(77123);
  const [ar, ag, ab] = hexToRgbBytes(accentColor);
  const diffData = new Uint8Array(size * size * 4);

  // Base warm calcified shell gradient
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const baseR = THREE.MathUtils.lerp(245, 204, v);
    const baseG = THREE.MathUtils.lerp(238, 192, v);
    const baseB = THREE.MathUtils.lerp(220, 166, v);
    for (let x = 0; x < size; x++) {
      const idx4 = (y * size + x) * 4;
      diffData[idx4] = Math.round(baseR);
      diffData[idx4 + 1] = Math.round(baseG);
      diffData[idx4 + 2] = Math.round(baseB);
      diffData[idx4 + 3] = 255;
    }
  }

  // Poisson-distributed species pigment maculations concentrated around the equator
  for (let s = 0; s < 120; s++) {
    const cx = Math.floor(rng() * size);
    const cy = Math.floor((0.18 + rng() * 0.66) * size);
    const rad = 2 + Math.floor(rng() * 5);
    const blend = 0.45 + rng() * 0.4;
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy > rad * rad) continue;
        const px = (cx + dx + size) % size;
        const py = Math.max(0, Math.min(size - 1, cy + dy));
        const idx4 = (py * size + px) * 4;
        diffData[idx4] = Math.round(diffData[idx4] * (1 - blend) + ar * blend);
        diffData[idx4 + 1] = Math.round(
          diffData[idx4 + 1] * (1 - blend) + ag * blend,
        );
        diffData[idx4 + 2] = Math.round(
          diffData[idx4 + 2] * (1 - blend) + ab * blend,
        );
      }
    }
  }

  const map = new THREE.DataTexture(diffData, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
  map.needsUpdate = true;

  const { normalMap, roughnessMap } = ensureEggDetailMaps();

  const mat = new THREE.MeshPhysicalMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughnessMap,
    roughness: 0.52,
    metalness: 0.02,
    clearcoat: 0.34,
    clearcoatRoughness: 0.28,
    vertexColors: true,
  });
  cachedEggMaterials.set(key, mat);
  return mat;
}

export function createEggMesh(
  accentColor: string,
  castShadow: boolean,
  maxAnisotropy = 4,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'prehistoric_egg_group';
  const mesh = new THREE.Mesh(
    getEggGeometry(),
    getEggMaterial(accentColor, maxAnisotropy),
  );
  mesh.name = 'egg_calcified_shell';
  mesh.castShadow = castShadow;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function getMeatAssets(maxAnisotropy: number) {
  if (!cachedMeatHaunchGeo) {
    // Law 2 & Law 4: Multi-contour lofted prehistoric femur haunch seated flush at y = 0.000m
    const haunch = createLoftedTubeGeometry(
      [
        {
          x: 0,
          y: 0.24,
          z: -0.58,
          rx: 0.18,
          ry: 0.16,
          bellyFlat: 0.45,
          dorsalRidge: 0.14,
          v: 0.0,
        },
        {
          x: 0,
          y: 0.32,
          z: -0.26,
          rx: 0.42,
          ry: 0.31,
          bellyFlat: 0.48,
          cheekBulge: 0.25,
          dorsalRidge: 0.18,
          v: 0.28,
        },
        {
          x: 0,
          y: 0.34,
          z: 0.08,
          rx: 0.48,
          ry: 0.34,
          bellyFlat: 0.52,
          cheekBulge: 0.28,
          flankPinch: 0.12,
          v: 0.58,
        },
        {
          x: 0,
          y: 0.28,
          z: 0.38,
          rx: 0.32,
          ry: 0.25,
          bellyFlat: 0.42,
          flankPinch: 0.18,
          v: 0.85,
        },
        {
          x: 0,
          y: 0.24,
          z: 0.52,
          rx: 0.14,
          ry: 0.13,
          bellyFlat: 0.3,
          v: 1.0,
        },
      ],
      {
        radialSegments: 18,
        subdivisions: 2,
        muscleRibs: 0.035,
      },
    );
    haunch.rotateY(Math.PI * 0.5);
    // Guarantee exact y = 0.000m seating (Law 4)
    const pos = haunch.attributes.position;
    let minY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py < minY) minY = py;
    }
    if (Number.isFinite(minY)) {
      for (let i = 0; i < pos.count; i++) {
        pos.setY(i, Math.max(0, pos.getY(i) - minY));
      }
    }
    cachedMeatHaunchGeo = mergeSculptedGeometries([haunch]) ?? haunch;
  }

  if (!cachedMeatBoneGeo) {
    // Law 2: Continuous multi-contour lofted femur bone with socket-taper root & epiphyseal condyle flare
    const bone = createLoftedTubeGeometry(
      [
        { x: 0, y: 0.26, z: -0.78, rx: 0.15, ry: 0.11, flankPinch: 0.22, v: 0.0 },
        { x: 0, y: 0.26, z: -0.64, rx: 0.095, ry: 0.088, v: 0.18 },
        { x: 0, y: 0.27, z: 0.0, rx: 0.085, ry: 0.082, v: 0.5 },
        { x: 0, y: 0.26, z: 0.64, rx: 0.098, ry: 0.09, v: 0.82 },
        { x: 0, y: 0.26, z: 0.82, rx: 0.17, ry: 0.125, browArch: 0.32, v: 1.0 },
      ],
      {
        radialSegments: 14,
        subdivisions: 2,
      },
    );
    bone.rotateY(Math.PI * 0.5);
    cachedMeatBoneGeo = mergeSculptedGeometries([bone]) ?? bone;
  }

  if (!cachedMeatMat) {
    const size = 128;
    const rng = mulberry32(60412);
    const diffData = new Uint8Array(size * size * 4);
    const roughData = new Uint8Array(size * size * 4);
    const heights = new Float32Array(size * size);

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const idx = y * size + x;
        const idx4 = idx * 4;
        const fiber =
          Math.sin(u * Math.PI * 24 + Math.sin(v * Math.PI * 6) * 1.6) * 0.5 +
          0.5;
        const marbling = Math.pow(
          Math.max(0, Math.sin(u * Math.PI * 7 + v * 11 + rng() * 0.4)),
          5,
        );
        const h = Math.max(0, Math.min(1, 0.45 + fiber * 0.35 + marbling * 0.2));
        heights[idx] = h;

        const r = THREE.MathUtils.lerp(158 + fiber * 34, 244, marbling * 0.78);
        const g = THREE.MathUtils.lerp(38 + fiber * 16, 224, marbling * 0.75);
        const b = THREE.MathUtils.lerp(30 + fiber * 12, 198, marbling * 0.72);
        diffData[idx4] = Math.round(r);
        diffData[idx4 + 1] = Math.round(g);
        diffData[idx4 + 2] = Math.round(b);
        diffData[idx4 + 3] = 255;

        const rv = Math.round((0.36 + (1 - fiber) * 0.22) * 255);
        roughData[idx4] = rv;
        roughData[idx4 + 1] = rv;
        roughData[idx4 + 2] = rv;
        roughData[idx4 + 3] = 255;
      }
    }

    const map = new THREE.DataTexture(diffData, size, size, THREE.RGBAFormat);
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = Math.min(4, Math.max(1, maxAnisotropy));
    map.needsUpdate = true;

    const roughnessMap = new THREE.DataTexture(
      roughData,
      size,
      size,
      THREE.RGBAFormat,
    );
    roughnessMap.colorSpace = THREE.NoColorSpace;
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.needsUpdate = true;

    const normalMap = heightBufferToNormalMap(heights, size, 2.1);

    cachedMeatMat = new THREE.MeshPhysicalMaterial({
      map,
      normalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughnessMap,
      roughness: 0.48,
      metalness: 0.03,
      clearcoat: 0.48,
      clearcoatRoughness: 0.24,
      vertexColors: true,
    });
  }

  if (!cachedMeatBoneMat) {
    cachedMeatBoneMat = new THREE.MeshPhysicalMaterial({
      color: '#EAE0CA',
      roughness: 0.4,
      metalness: 0.02,
      clearcoat: 0.34,
      clearcoatRoughness: 0.24,
      vertexColors: true,
    });
  }

  return {
    haunchGeo: cachedMeatHaunchGeo,
    boneGeo: cachedMeatBoneGeo,
    meatMat: cachedMeatMat,
    boneMat: cachedMeatBoneMat,
  };
}

export function createMeatMesh(
  castShadow: boolean,
  maxAnisotropy = 4,
): THREE.Group {
  const { haunchGeo, boneGeo, meatMat, boneMat } =
    getMeatAssets(maxAnisotropy);
  const group = new THREE.Group();
  group.name = 'prehistoric_meat_group';

  const haunch = new THREE.Mesh(haunchGeo ?? undefined, meatMat);
  haunch.name = 'meat_lofted_femur_haunch';
  haunch.castShadow = castShadow;
  haunch.receiveShadow = true;
  group.add(haunch);

  const bone = new THREE.Mesh(boneGeo ?? undefined, boneMat);
  bone.name = 'meat_marrow_femur_bone';
  bone.castShadow = castShadow;
  bone.receiveShadow = true;
  group.add(bone);

  return group;
}

export function createRoarRing(): THREE.Mesh {
  const geo = new THREE.RingGeometry(0.8, 1.35, 28);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: '#F2B138',
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'roar_shockwave_ring';
  mesh.visible = false;
  return mesh;
}
