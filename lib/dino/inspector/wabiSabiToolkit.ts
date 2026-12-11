import * as THREE from 'three';

/**
 * Wabi-Sabi Botanical & Sakuteiki Lithic Procedural PBR Toolkit
 *
 * Implements the exact mathematical and rendering principles from
 * ASSET_REFINEMENT_PHILOSOPHY.md:
 * 1. mulberry32(seed) deterministic PRNG (zero moiré artifacts)
 * 2. Synchronized 3-map procedural PBR generator (Diffuse sRGB + Roughness Linear + Normal DataTexture)
 * 3. Wabi-Sabi ground-contact moss patina & rhizoid perimeter halo (Linear sRGB calibrated)
 * 4. createGnarledTube() with Longitudinal Muscle Ridges & Knot Burls
 * 5. Surface-Conformal Wrapping around square/polygonal timber posts
 * 6. Zero-Solid Core layered petal shells (rIn > 0) & Radial Outward Leaf Growth
 * 7. Multi-Plane Cleavage Scraping (Inada-ishi weathered granite) & Sori roof curvature
 */

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ProceduralPbrBundle {
  map: THREE.Texture;
  roughnessMap: THREE.Texture;
  normalMap: THREE.DataTexture;
}

const pbrBundleCache = new Map<string, ProceduralPbrBundle>();

function createHeadlessFallbackBundle(
  r: number,
  g: number,
  b: number,
  roughByte = 210,
): ProceduralPbrBundle {
  const diff = new Uint8Array([r, g, b, 255]);
  const map = new THREE.DataTexture(diff, 1, 1, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.needsUpdate = true;

  const rough = new Uint8Array([roughByte, roughByte, roughByte, 255]);
  const roughnessMap = new THREE.DataTexture(rough, 1, 1, THREE.RGBAFormat);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.needsUpdate = true;

  const norm = new Uint8Array([128, 128, 255, 255]);
  const normalMap = new THREE.DataTexture(norm, 1, 1, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.needsUpdate = true;

  return { map, roughnessMap, normalMap };
}

/**
 * Converts a grayscale height buffer [0..255] into a tangent-space RGBA DataTexture normal map
 */
export function heightBufferToNormalMap(
  heights: Float32Array,
  size: number,
  strength = 2.2,
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;

      const hL = heights[y * size + xPrev];
      const hR = heights[y * size + xNext];
      const hU = heights[yPrev * size + x];
      const hD = heights[yNext * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.max(0, Math.min(255, Math.round((dx * invLen * 0.5 + 0.5) * 255)));
      data[idx + 1] = Math.max(0, Math.min(255, Math.round((dy * invLen * 0.5 + 0.5) * 255)));
      data[idx + 2] = Math.max(0, Math.min(255, Math.round((dz * invLen * 0.5 + 0.5) * 255)));
      data[idx + 3] = 255;
    }
  }
  const normalTex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  normalTex.colorSpace = THREE.NoColorSpace;
  normalTex.wrapS = THREE.RepeatWrapping;
  normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.needsUpdate = true;
  return normalTex;
}

/**
 * Generates Poisson-distributed Inada-ishi Granite PBR maps with Sugigoke Kyoto velvet moss
 * and dark rhizoid perimeter selvage rim (Law 5 & Law 6).
 */
export function createGranitePbrMaps(
  seed = 88812,
  size = 256,
  anisotropy = 4,
  mossAmount = 0.32,
): ProceduralPbrBundle {
  const cacheKey = `granite:${seed}:${size}:${Math.round(mossAmount * 100)}`;
  const cached = pbrBundleCache.get(cacheKey);
  if (cached) return cached;
  if (typeof document === 'undefined') {
    const fb = createHeadlessFallbackBundle(216, 218, 212, 215);
    pbrBundleCache.set(cacheKey, fb);
    return fb;
  }
  const rng = mulberry32(seed);
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const heights = new Float32Array(size * size);
  heights.fill(0.5);

  // Warm light Inada-ishi granite base (#d8dad4 calibrated for ACESFilmic)
  dCtx.fillStyle = '#d8dad4';
  dCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#dcdcdc'; // ~0.86 base roughness
  rCtx.fillRect(0, 0, size, size);

  // 3,200 Poisson mineral grains: 40% Biotite mica, 35% Quartz crystal, 25% Feldspar ivory
  const grainCount = 3200;
  for (let s = 0; s < grainCount; s++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const sr = 0.8 + rng() * 1.9;
    const roll = rng();

    if (roll < 0.4) {
      // Biotite dark mica flake
      dCtx.fillStyle = `rgba(48, 52, 49, ${0.42 + rng() * 0.35})`;
      rCtx.fillStyle = '#b0b0b0';
    } else if (roll < 0.75) {
      // Quartz sparkling crystal (low roughness 0.55)
      dCtx.fillStyle = `rgba(246, 248, 244, ${0.55 + rng() * 0.35})`;
      rCtx.fillStyle = '#8c8c8c';
    } else {
      // Warm Feldspar
      dCtx.fillStyle = `rgba(218, 211, 198, ${0.5 + rng() * 0.3})`;
      rCtx.fillStyle = '#cccccc';
    }

    dCtx.beginPath();
    dCtx.arc(sx, sy, sr, 0, Math.PI * 2);
    dCtx.fill();

    rCtx.beginPath();
    rCtx.arc(sx, sy, sr, 0, Math.PI * 2);
    rCtx.fill();

    const ix = Math.floor(sx) % size;
    const iy = Math.floor(sy) % size;
    heights[iy * size + ix] = Math.min(1, Math.max(0, heights[iy * size + ix] + (roll < 0.4 ? -0.18 : 0.22)));
  }

  // Chisel cleavage micro-cracks
  for (let c = 0; c < 18; c++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const len = 14 + rng() * 28;
    const ang = rng() * Math.PI;
    dCtx.strokeStyle = 'rgba(72, 74, 70, 0.32)';
    dCtx.lineWidth = 1.1;
    dCtx.beginPath();
    dCtx.moveTo(cx, cy);
    dCtx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    dCtx.stroke();

    rCtx.strokeStyle = '#ffffff';
    rCtx.lineWidth = 1.5;
    rCtx.beginPath();
    rCtx.moveTo(cx, cy);
    rCtx.lineTo(cx + Math.cos(ang) * len, cy + Math.sin(ang) * len);
    rCtx.stroke();
  }

  // Wabi-Sabi organic ground-contact moss patina & dark rhizoid selvage rim
  if (mossAmount > 0.01) {
    const baseStart = size * (1 - mossAmount * 0.78);
    for (let x = 0; x < size; x += 3) {
      const wave =
        Math.sin(x * 0.045) * 14 +
        Math.cos(x * 0.095) * 9 +
        (rng() - 0.5) * 7;
      const mossY = Math.max(12, Math.min(size - 8, baseStart + wave));

      // Dark rhizoid perimeter selvage rim (#343828) preventing pastel mint wash
      dCtx.fillStyle = 'rgba(46, 52, 32, 0.72)';
      dCtx.fillRect(x, mossY - 3, 3, 5);

      const colGrad = dCtx.createLinearGradient(x, mossY, x, size);
      colGrad.addColorStop(0.0, 'rgba(65, 88, 38, 0.15)');
      colGrad.addColorStop(0.28, 'rgba(75, 116, 44, 0.78)'); // Sugigoke emerald body
      colGrad.addColorStop(0.68, 'rgba(51, 80, 33, 0.88)'); // Shaded moss base
      colGrad.addColorStop(1.0, 'rgba(28, 42, 18, 0.95)'); // Capillary wet earth base
      dCtx.fillStyle = colGrad;
      dCtx.fillRect(x, mossY, 3, size - mossY);

      // Velvet moss has high micro-roughness
      rCtx.fillStyle = 'rgba(242, 242, 242, 0.85)';
      rCtx.fillRect(x, mossY, 3, size - mossY);
    }
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;

  const normalMap = heightBufferToNormalMap(heights, size, 2.4);
  normalMap.anisotropy = anisotropy;

  const bundle = { map, roughnessMap, normalMap };
  pbrBundleCache.set(cacheKey, bundle);
  return bundle;
}

/**
 * Generates Ancient Gnarled Bark & Chōna Cedar Timber PBR maps
 * (Espresso crevices + satin amber ridges + sage lichen spots).
 */
export function createBarkOrTimberPbrMaps(
  seed = 44109,
  size = 256,
  anisotropy = 4,
  isTimber = false,
): ProceduralPbrBundle {
  const cacheKey = `bark:${seed}:${size}:${isTimber ? 1 : 0}`;
  const cached = pbrBundleCache.get(cacheKey);
  if (cached) return cached;
  if (typeof document === 'undefined') {
    const fb = createHeadlessFallbackBundle(
      isTimber ? 124 : 87,
      isTimber ? 88 : 65,
      isTimber ? 59 : 46,
      195,
    );
    pbrBundleCache.set(cacheKey, fb);
    return fb;
  }
  const rng = mulberry32(seed);
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const dCtx = diffCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  const heights = new Float32Array(size * size);

  dCtx.fillStyle = isTimber ? '#7c583b' : '#57412e';
  dCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = isTimber ? '#b8b8b8' : '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);

  // Longitudinal wood grain / bark muscle furrows
  const strandCount = isTimber ? 95 : 140;
  for (let i = 0; i < strandCount; i++) {
    const x = rng() * size;
    const w = 1.5 + rng() * (isTimber ? 3.5 : 5.2);
    const isCrevice = rng() < 0.48;
    dCtx.strokeStyle = isCrevice
      ? isTimber
        ? 'rgba(58, 39, 24, 0.55)'
        : 'rgba(34, 24, 16, 0.72)'
      : isTimber
        ? 'rgba(154, 114, 78, 0.45)'
        : 'rgba(118, 92, 65, 0.52)';
    dCtx.lineWidth = w;
    dCtx.beginPath();
    dCtx.moveTo(x, 0);
    const sway = (rng() - 0.5) * (isTimber ? 8 : 22);
    dCtx.bezierCurveTo(
      x + sway,
      size * 0.33,
      x - sway,
      size * 0.66,
      x,
      size,
    );
    dCtx.stroke();

    rCtx.strokeStyle = isCrevice ? '#f2f2f2' : '#a3a3a3';
    rCtx.lineWidth = w;
    rCtx.beginPath();
    rCtx.moveTo(x, 0);
    dCtx.bezierCurveTo(x + sway, size * 0.33, x - sway, size * 0.66, x, size);
    rCtx.stroke();
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ridge =
        Math.sin((x / size) * Math.PI * (isTimber ? 18 : 28) + Math.sin((y / size) * Math.PI * 6) * 1.4) *
        0.5 +
        0.5;
      heights[y * size + x] = ridge;
    }
  }

  // Sage lichen patches on ancient bark
  if (!isTimber) {
    for (let l = 0; l < 28; l++) {
      const lx = rng() * size;
      const ly = rng() * size;
      const lr = 3 + rng() * 7;
      dCtx.fillStyle = 'rgba(134, 152, 118, 0.42)';
      dCtx.beginPath();
      dCtx.arc(lx, ly, lr, 0, Math.PI * 2);
      dCtx.fill();
    }
  }

  // Wabi-Sabi damp base gradient
  for (let x = 0; x < size; x += 4) {
    const mossY =
      size * 0.76 +
      Math.sin(x * 0.04) * 10 +
      (rng() - 0.5) * 6;
    const grad = dCtx.createLinearGradient(x, mossY, x, size);
    grad.addColorStop(0, 'rgba(48, 62, 32, 0)');
    grad.addColorStop(0.5, 'rgba(54, 72, 34, 0.55)');
    grad.addColorStop(1, 'rgba(26, 34, 18, 0.88)');
    dCtx.fillStyle = grad;
    dCtx.fillRect(x, mossY, 4, size - mossY);
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = anisotropy;

  const normalMap = heightBufferToNormalMap(heights, size, isTimber ? 1.5 : 2.5);
  normalMap.anisotropy = anisotropy;

  const bundle = { map, roughnessMap, normalMap };
  pbrBundleCache.set(cacheKey, bundle);
  return bundle;
}

/**
 * Builds an organic gnarled woody trunk/vine geometry with:
 * - Longitudinal Muscle Ridges (4-lobe bark tendons)
 * - Knot Burls along t
 * - Optional Socket-Taper at tip (t in [0.78..1.0]) and Root-Sink at base
 */
export function createGnarledTubeGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  tubularSegments: number,
  rBase: number,
  rTip: number,
  radialSegments = 12,
  seed = 1337,
  burlAmp = 0.015,
  burlFreq = 18.0,
  socketTaperEnd = true,
): THREE.BufferGeometry {
  const frames = curve.computeFrenetFrames(tubularSegments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const B = new THREE.Vector3();
  const vertex = new THREE.Vector3();

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, P);
    N.copy(frames.normals[i]);
    B.copy(frames.binormals[i]);

    // Non-linear organic taper + optional Socket-Taper (Law 2)
    let baseR = THREE.MathUtils.lerp(rBase, rTip, Math.pow(t, 0.85));
    if (socketTaperEnd && t > 0.78) {
      const uTaper = (t - 0.78) / 0.22;
      baseR *= THREE.MathUtils.lerp(1.0, 0.68, uTaper);
    }

    const burl = Math.sin(t * burlFreq + seed) * burlAmp * (1 - t * 0.45);

    // Low-frequency Vertex AO (darker near root base & under-boughs - Law 5)
    const aoBase = THREE.MathUtils.lerp(0.76, 1.02, Math.pow(t, 0.45));

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const a = u * Math.PI * 2;
      const ridge =
        Math.cos(a * 4.0 + t * 5.0 + seed) * (baseR * 0.16);
      const r = Math.max(0.004, baseR + burl + ridge);

      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      vertex.copy(P).addScaledVector(N, cosA * r).addScaledVector(B, sinA * r);

      positions.push(vertex.x, vertex.y, vertex.z);
      uvs.push(u, t * 3.5);

      const cavityAO = ridge < 0 ? 0.88 : 1.02;
      const c = aoBase * cavityAO;
      colors.push(c, c * 0.99, c * 0.97);
    }
  }

  const cols = radialSegments + 1;
  // Verify outward winding order (Law 3)
  for (let i = 0; i < tubularSegments; i++) {
    const r0 = i * cols;
    const r1 = (i + 1) * cols;
    for (let j = 0; j < radialSegments; j++) {
      const a = r0 + j;
      const b = r1 + j;
      const c = r1 + j + 1;
      const d = r0 + j + 1;
      indices.push(a, c, b, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Surface-Conformal Wrapping trajectory around a square timber post of width `postW`
 * (Prevents 0.707*W corner clipping completely - Section II.2)
 */
export function buildSurfaceConformalVineCurve(
  px: number,
  pz: number,
  postW: number,
  yStart: number,
  yEnd: number,
  turns: number,
  rBase: number,
  rTip: number,
  phaseOffset = 0,
  steps = 36,
): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const ang = phaseOffset + u * turns * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const maxAxis = Math.max(Math.abs(cosA), Math.abs(sinA), 0.0001);
    const distToSurface = (postW * 0.5) / maxAxis;

    const rVineNow = THREE.MathUtils.lerp(rBase, rTip, Math.pow(u, 0.85));
    const bulge = Math.sin(u * Math.PI * 7 + phaseOffset) * 0.008;
    const contactDist = distToSurface + rVineNow * 0.94 + Math.max(0, bulge);

    const vx = px + cosA * contactDist;
    const vz = pz + sinA * contactDist;
    const vy = THREE.MathUtils.lerp(yStart, yEnd, u);
    pts.push(new THREE.Vector3(vx, vy, vz));
  }
  return new THREE.CatmullRomCurve3(pts);
}

/**
 * Zero-Solid Core Principle (Section II.1):
 * Builds an airy parametric floral cascade / bloom cluster where every petal shell
 * starts at rIn > 0 around a slender central stem, allowing light transmission.
 */
export function createAiryCascadeBloomGeometry(
  cascadeLen: number,
  tiers = 12,
  petalsPerTier = 5,
  scale = 1.0,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rIn = 0.015 * scale; // Strict rIn > 0 buffer from stem center
  const topColor = new THREE.Color('#6d4aff');
  const midColor = new THREE.Color('#a779ff');
  const tipColor = new THREE.Color('#efe6ff');
  const tmpColor = new THREE.Color();

  for (let tIdx = 0; tIdx < tiers; tIdx++) {
    const u = tIdx / Math.max(1, tiers - 1); // 0 top .. 1 bottom tip
    const yTier = -u * cascadeLen;
    const tierScale = (1 - u * 0.52) * scale;
    const petalL = 0.085 * tierScale;
    const petalW = 0.042 * tierScale;
    const droop = 0.048 * tierScale;

    tmpColor.copy(topColor).lerp(midColor, Math.min(1, u * 1.4));
    if (u > 0.5) tmpColor.lerp(tipColor, (u - 0.5) * 1.8);

    for (let p = 0; p < petalsPerTier; p++) {
      const ang = (p / petalsPerTier) * Math.PI * 2 + tIdx * 0.55;
      const cosA = Math.cos(ang);
      const sinA = Math.sin(ang);
      const tx = -sinA;
      const tz = cosA;

      const baseIdx = positions.length / 3;
      const rMid = rIn + petalL * 0.58;
      const rOut = rIn + petalL * 1.05;

      // 4 vertices of cupped airy petal shell
      // 0: inner root (at rIn > 0)
      positions.push(cosA * rIn, yTier, sinA * rIn);
      // 1: left wing
      positions.push(
        cosA * rMid - tx * petalW,
        yTier - droop * 0.45,
        sinA * rMid - tz * petalW,
      );
      // 2: right wing
      positions.push(
        cosA * rMid + tx * petalW,
        yTier - droop * 0.45,
        sinA * rMid + tz * petalW,
      );
      // 3: flared tip
      positions.push(cosA * rOut, yTier - droop * 1.15, sinA * rOut);

      uvs.push(0.5, 0, 0, 0.55, 1, 0.55, 0.5, 1);

      for (let k = 0; k < 4; k++) {
        const boost = k === 3 ? 1.12 : k === 0 ? 0.85 : 1.0;
        colors.push(
          Math.min(1, tmpColor.r * boost),
          Math.min(1, tmpColor.g * boost),
          Math.min(1, tmpColor.b * boost),
        );
      }

      indices.push(baseIdx, baseIdx + 1, baseIdx + 3);
      indices.push(baseIdx, baseIdx + 3, baseIdx + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Multi-Plane Cleavage Scraping (Sakuteiki Lithic Step 2.1):
 * Sculpts a monolithic weathered granite boulder with flat C1 ground seating at y = 0
 * and natural geological cleavage planes.
 */
export function createSakuteikiBoulderGeometry(
  radiusX: number,
  radiusY: number,
  radiusZ: number,
  seed = 901,
  softness = 0.24,
): THREE.BufferGeometry {
  const rng = mulberry32(seed);
  const geo = new THREE.IcosahedronGeometry(1, 3);

  // Define 5 geological cleavage planes
  const planes: Array<{ nx: number; ny: number; nz: number; d: number }> = [];
  for (let i = 0; i < 5; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = rng() * Math.PI * 0.65;
    planes.push({
      nx: Math.sin(phi) * Math.cos(theta),
      ny: Math.cos(phi),
      nz: Math.sin(phi) * Math.sin(theta),
      d: 0.58 + rng() * 0.24,
    });
  }

  const pos = geo.attributes.position;
  const colors: number[] = [];

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    // Multi-plane cleavage scraping with soft beveling
    for (const pl of planes) {
      const dot = x * pl.nx + y * pl.ny + z * pl.nz;
      if (dot > pl.d) {
        const excess = dot - pl.d;
        const scrape = excess * (1 - softness);
        x -= pl.nx * scrape;
        y -= pl.ny * scrape;
        z -= pl.nz * scrape;
      }
    }

    // Geological strata noise
    const strata =
      Math.sin(y * 7.5 + seed) * 0.05 +
      Math.cos(x * 5.2 + z * 5.8) * 0.04;
    x *= radiusX * (1 + strata);
    z *= radiusZ * (1 + strata);

    // Smooth C1 flat ground seating at y = 0 (Law 4: Local Ground-Plane Invariance)
    const normY = (y + 1) * 0.5; // 0..1
    const seatedY = Math.pow(Math.max(0, normY), 0.78) * radiusY * 1.45;
    y = seatedY;

    pos.setXYZ(i, x, y, z);
  }

  // Guarantee exact y = 0.000m seating after multi-plane cleavage scraping
  let minY = Infinity;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    if (py < minY) minY = py;
  }
  if (Number.isFinite(minY)) {
    for (let i = 0; i < pos.count; i++) {
      const py = Math.max(0, pos.getY(i) - minY);
      pos.setY(i, py);
      // Low-frequency neutral mineral Vertex Color AO (Law 5: RGB balanced)
      const ao = THREE.MathUtils.lerp(
        0.84,
        1.03,
        Math.min(1, py / Math.max(0.1, radiusY)),
      );
      colors.push(ao, ao, ao * 0.99);
    }
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Hexagonal Kasa Roof Geometry with Sori Curve & Outward Winding Order (Step 2.2):
 * Row0 (a,b) and Row1 (d,c) connected strictly as (a,c,b) and (a,d,c).
 */
export function buildHexagonalKasaRoofGeometry(
  radiusEave = 0.54,
  height = 0.36,
  soriSag = 0.045,
  cornerLiftAmp = 0.028,
): THREE.BufferGeometry {
  const ringCount = 9;
  const sides = 6;
  const segsPerSide = 4;
  const radialCols = sides * segsPerSide;

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];

  for (let rIdx = 0; rIdx <= ringCount; rIdx++) {
    const t = rIdx / ringCount; // 0 eave fascia .. 1 apex collar
    const rCurr = THREE.MathUtils.lerp(radiusEave, 0.11, Math.pow(t, 0.92));

    for (let cIdx = 0; cIdx <= radialCols; cIdx++) {
      const u = cIdx / radialCols;
      const theta = u * Math.PI * 2;

      // Hexagonal polygonal radius modulation
      const sectorAngle = ((theta + Math.PI / 6) % (Math.PI / 3)) - Math.PI / 6;
      const hexFactor = Math.cos(Math.PI / 6) / Math.max(0.5, Math.cos(sectorAngle));
      const f = (sectorAngle + Math.PI / 6) / (Math.PI / 3); // 0..1 across facet

      const cornerLift = (1 - t) * cornerLiftAmp * Math.pow(Math.abs(2 * f - 1), 1.8);
      const y =
        height * t -
        Math.sin(t * Math.PI) * soriSag +
        cornerLift;

      const rad = rCurr * THREE.MathUtils.lerp(hexFactor, 1.0, t * 0.65);
      const x = rad * Math.cos(theta);
      const z = rad * Math.sin(theta);

      positions.push(x, y, z);
      uvs.push(u * 2, t);

      // Neutral carved granite Vertex AO (Law 5)
      const ao = THREE.MathUtils.lerp(0.86, 1.03, t);
      colors.push(ao, ao, ao);
    }
  }

  const stride = radialCols + 1;
  for (let rIdx = 0; rIdx < ringCount; rIdx++) {
    const row0 = rIdx * stride;
    const row1 = (rIdx + 1) * stride;
    for (let cIdx = 0; cIdx < radialCols; cIdx++) {
      const a = row0 + cIdx;
      const b = row0 + cIdx + 1;
      const d = row1 + cIdx;
      const c = row1 + cIdx + 1;
      // Strict outward winding order (a, c, b) and (a, d, c)
      indices.push(a, c, b, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
