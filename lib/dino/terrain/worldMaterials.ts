import * as THREE from 'three';
import type { QualityTier } from '../types';
import {
  assetCacheTelemetry,
  decodeCachedTextureRecord,
  encodeRgbaToCachePayload,
  idbTextureCache,
  TEXTURE_CACHE_SCHEMA_VERSION,
  textureWorkerPool,
  type WorldBakeKind,
} from '../cache';
import { WATER_LEVEL, type WaterWaveRipple } from './terrainTypes';

/**
 * Canonical golden-afternoon sun vector matching WebGLRenderCore (58, 52, 34).
 */
export const CANONICAL_SUN_DIR = new THREE.Vector3(58, 52, 34).normalize();

/**
 * Procedural Prehistoric World PBR Material & Texture Factory
 *
 * Uses tier-aware texture sizing, ORM channel packing (R=AO, G=Roughness, B=Mask),
 * IndexedDB binary caching, and off-thread Web Worker baking so startup is
 * instantaneous with minimal VRAM and zero main-thread noise stalls.
 */

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function hash2D(ix: number, iy: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function periodicNoise(
  u: number,
  v: number,
  period: number,
  seed: number,
): number {
  const x = (((u % 1) + 1) % 1) * period;
  const y = (((v % 1) + 1) % 1) * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const x1 = (ix + 1) % period;
  const y1 = (iy + 1) % period;
  const a = hash2D(ix, iy, seed);
  const b = hash2D(x1, iy, seed);
  const c = hash2D(ix, y1, seed);
  const d = hash2D(x1, y1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function periodicFbm(
  u: number,
  v: number,
  basePeriod: number,
  seed: number,
  octaves = 3,
): number {
  let sum = 0;
  let amp = 0.55;
  let norm = 0;
  let p = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += periodicNoise(u, v, p, seed + i * 23.1) * amp;
    norm += amp;
    p *= 2;
    amp *= 0.48;
  }
  return sum / norm;
}

function resolveWorldTexSize(tier: QualityTier, baseUltraSize: number): number {
  if (tier === 'ultra') return baseUltraSize;
  if (tier === 'balanced') return Math.max(64, Math.floor(baseUltraSize / 2));
  return Math.max(64, Math.floor(baseUltraSize / 4));
}

function createStarterCanvasTexture(
  size: number,
  fillStyle: string,
  isSrgb: boolean,
  repeatX: number,
  repeatY: number,
  anisotropy = 4,
  isOrm = false,
): { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = fillStyle;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = clamp(anisotropy, 1, 4);
  if (isOrm) {
    tex.channel = 0;
  }
  tex.needsUpdate = true;
  return { canvas, tex };
}

function writePixelsToCanvasTexture(
  canvas: HTMLCanvasElement,
  tex: THREE.CanvasTexture,
  rgba?: Uint8ClampedArray | Uint8Array,
  bitmap?: ImageBitmap,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap?.close();
    return;
  }
  if (bitmap) {
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    tex.needsUpdate = true;
    return;
  }
  if (rgba) {
    const clamped =
      rgba instanceof Uint8ClampedArray
        ? rgba
        : new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
    if (clamped.length === canvas.width * canvas.height * 4) {
      const img = new ImageData(
        new Uint8ClampedArray(clamped),
        canvas.width,
        canvas.height,
      );
      ctx.putImageData(img, 0, 0);
      tex.needsUpdate = true;
    }
  }
}

function buildSobelNormalSync(
  heightBuf: Float32Array,
  size: number,
  strength: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    const ym = (py - 1 + size) % size;
    const yp = (py + 1) % size;
    for (let px = 0; px < size; px++) {
      const xm = (px - 1 + size) % size;
      const xp = (px + 1) % size;
      const tl = heightBuf[ym * size + xm];
      const tc = heightBuf[ym * size + px];
      const tr = heightBuf[ym * size + xp];
      const ml = heightBuf[py * size + xm];
      const mr = heightBuf[py * size + xp];
      const bl = heightBuf[yp * size + xm];
      const bc = heightBuf[yp * size + px];
      const br = heightBuf[yp * size + xp];
      const dx = (tr + 2 * mr + br - (tl + 2 * ml + bl)) * strength;
      const dy = (bl + 2 * bc + br - (tl + 2 * tc + tr)) * strength;
      const invLen = 1 / Math.hypot(dx, dy, 1.0);
      const idx4 = (py * size + px) * 4;
      out[idx4] = clamp255((-dx * invLen * 0.5 + 0.5) * 255);
      out[idx4 + 1] = clamp255((-dy * invLen * 0.5 + 0.5) * 255);
      out[idx4 + 2] = clamp255((invLen * 0.5 + 0.5) * 255);
      out[idx4 + 3] = 255;
    }
  }
  return out;
}

function bakeWorldSyncFallback(
  kind: WorldBakeKind,
  size: number,
): {
  albedo?: Uint8ClampedArray;
  normal?: Uint8ClampedArray;
  orm?: Uint8ClampedArray;
} {
  const hBuf = new Float32Array(size * size);
  if (kind === 'terrain') {
    const orm = new Uint8ClampedArray(size * size * 4);
    for (let py = 0; py < size; py++) {
      const v = py / size;
      for (let px = 0; px < size; px++) {
        const u = px / size;
        const macro = periodicFbm(u, v, 6, 13.7, 3);
        const pebble = periodicFbm(u, v, 24, 57.3, 2);
        const h = macro * 0.65 + pebble * 0.35;
        hBuf[py * size + px] = h;
        const idx4 = (py * size + px) * 4;
        orm[idx4] = clamp255(clamp(0.68 + h * 0.32, 0.5, 1.0) * 255);
        orm[idx4 + 1] = clamp255(clamp(0.76 + (1 - h) * 0.2, 0.58, 0.96) * 255);
        orm[idx4 + 2] = 0;
        orm[idx4 + 3] = 255;
      }
    }
    return { normal: buildSobelNormalSync(hBuf, size, 2.8), orm };
  }

  if (kind === 'water') {
    for (let py = 0; py < size; py++) {
      const v = py / size;
      for (let px = 0; px < size; px++) {
        const u = px / size;
        const w1 = Math.sin((u * 3 + v * 2) * Math.PI * 2) * 0.22;
        const w2 = Math.cos((u * 5 - v * 4) * Math.PI * 2) * 0.16;
        const f = periodicFbm(u, v, 8, 99.4, 3) * 0.62;
        hBuf[py * size + px] = clamp(0.5 + w1 + w2 + (f - 0.5) * 0.9, 0, 1);
      }
    }
    return { normal: buildSobelNormalSync(hBuf, size, 3.2) };
  }

  if (kind === 'bark') {
    const orm = new Uint8ClampedArray(size * size * 4);
    for (let py = 0; py < size; py++) {
      const v = py / size;
      for (let px = 0; px < size; px++) {
        const u = px / size;
        const furrow =
          Math.sin(u * Math.PI * 2 * 10 + periodicNoise(u, v, 4, 5.1) * 2.2) *
            0.5 +
          0.5;
        const flake = periodicFbm(u, v, 8, 17.8, 3);
        const h = furrow * 0.58 + flake * 0.42;
        hBuf[py * size + px] = h;
        const idx4 = (py * size + px) * 4;
        orm[idx4] = clamp255(clamp(0.55 + h * 0.45, 0.45, 1.0) * 255);
        orm[idx4 + 1] = clamp255(clamp(0.78 + (1 - h) * 0.2, 0.66, 0.98) * 255);
        orm[idx4 + 2] = 0;
        orm[idx4 + 3] = 255;
      }
    }
    return { normal: buildSobelNormalSync(hBuf, size, 3.6), orm };
  }

  if (kind === 'palm_bark') {
    const albedo = new Uint8ClampedArray(size * size * 4);
    for (let py = 0; py < size; py++) {
      const v = py / size;
      for (let px = 0; px < size; px++) {
        const u = px / size;
        const ringWave = (v * 10 + periodicNoise(u, v, 4, 41.2) * 0.35) % 1;
        const scarRidge = Math.pow(ringWave, 0.55) * (1 - Math.pow(ringWave, 6));
        const fiber = periodicFbm(u * 2, v, 12, 77.1, 2);
        const h = clamp(scarRidge * 0.68 + fiber * 0.32, 0, 1);
        hBuf[py * size + px] = h;
        const idx4 = (py * size + px) * 4;
        const baseLum = 0.58 + h * 0.36;
        const darkRing = ringWave > 0.84 ? 0.68 : 1.0;
        albedo[idx4] = clamp255(168 * baseLum * darkRing);
        albedo[idx4 + 1] = clamp255(138 * baseLum * darkRing);
        albedo[idx4 + 2] = clamp255(106 * baseLum * darkRing);
        albedo[idx4 + 3] = 255;
      }
    }
    return { albedo, normal: buildSobelNormalSync(hBuf, size, 4.2) };
  }

  if (kind === 'leaf') {
    for (let py = 0; py < size; py++) {
      const v = py / size;
      for (let px = 0; px < size; px++) {
        const u = px / size;
        const midrib = Math.exp(-Math.pow((u - 0.5) * 14, 2));
        const ribWave =
          Math.sin((v * 14 + Math.abs(u - 0.5) * 8) * Math.PI * 2) * 0.5 + 0.5;
        const micro = periodicFbm(u, v, 12, 31.4, 2);
        hBuf[py * size + px] = clamp(
          midrib * 0.4 + ribWave * 0.32 + micro * 0.28,
          0,
          1,
        );
      }
    }
    return { normal: buildSobelNormalSync(hBuf, size, 2.4) };
  }

  // rock
  const albedo = new Uint8ClampedArray(size * size * 4);
  const orm = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const warp = periodicNoise(u, v, 4, 62.3) * 0.18;
      const strata = Math.sin((v * 7 + warp * 4) * Math.PI * 2) * 0.5 + 0.5;
      const macroChip = periodicFbm(u + warp * 0.3, v, 8, 88.1, 3);
      const microGrain = periodicFbm(u, v, 28, 141.7, 2);
      const crackField = Math.abs(periodicFbm(u, v, 6, 203.9, 3) - 0.5);
      const crackMask = clamp(1 - crackField * 15, 0, 1);
      const fleck = hash2D(px, py, 91.2) > 0.93 ? 0.12 : 0;
      const h = clamp(
        strata * 0.26 + macroChip * 0.5 + microGrain * 0.24 - crackMask * 0.36,
        0,
        1,
      );
      hBuf[py * size + px] = h;
      const idx4 = (py * size + px) * 4;
      const ao = clamp(0.54 + h * 0.46 - crackMask * 0.24, 0.32, 1.0);
      const rough = clamp(
        0.58 + (1 - h) * 0.34 + crackMask * 0.14 - fleck * 0.8,
        0.38,
        0.96,
      );
      orm[idx4] = clamp255(ao * 255);
      orm[idx4 + 1] = clamp255(rough * 255);
      orm[idx4 + 2] = 0;
      orm[idx4 + 3] = 255;

      const tone = clamp(0.72 + h * 0.26 - crackMask * 0.32 + fleck, 0.36, 1.0);
      const warmTint = (macroChip - 0.5) * 14;
      albedo[idx4] = clamp255(234 * tone + warmTint);
      albedo[idx4 + 1] = clamp255(232 * tone + warmTint * 0.5);
      albedo[idx4 + 2] = clamp255(227 * tone - warmTint * 0.6);
      albedo[idx4 + 3] = 255;
    }
  }
  return { albedo, normal: buildSobelNormalSync(hBuf, size, 3.8), orm };
}

async function hydrateWorldChannelSet(
  kind: WorldBakeKind,
  size: number,
  targets: {
    albedo?: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture };
    normal?: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture };
    orm?: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture };
  },
  isDisposed: () => boolean,
): Promise<void> {
  const prefix = `v${TEXTURE_CACHE_SCHEMA_VERSION}::world::${kind}::s${size}`;
  const needAlbedo = Boolean(targets.albedo);
  const needNormal = Boolean(targets.normal);
  const needOrm = Boolean(targets.orm);

  // 1. Check IndexedDB persistent cache
  try {
    const [recA, recN, recO] = await Promise.all([
      needAlbedo ? idbTextureCache.get(`${prefix}::albedo`) : Promise.resolve(null),
      needNormal ? idbTextureCache.get(`${prefix}::normal`) : Promise.resolve(null),
      needOrm ? idbTextureCache.get(`${prefix}::orm`) : Promise.resolve(null),
    ]);
    if (isDisposed()) return;

    const allHit =
      (!needAlbedo || recA !== null) &&
      (!needNormal || recN !== null) &&
      (!needOrm || recO !== null);

    if (allHit) {
      const [decA, decN, decO] = await Promise.all([
        recA ? decodeCachedTextureRecord(recA) : Promise.resolve(null),
        recN ? decodeCachedTextureRecord(recN) : Promise.resolve(null),
        recO ? decodeCachedTextureRecord(recO) : Promise.resolve(null),
      ]);
      if (isDisposed()) {
        decA?.bitmap?.close();
        decN?.bitmap?.close();
        decO?.bitmap?.close();
        return;
      }
      if (targets.albedo && decA) {
        writePixelsToCanvasTexture(
          targets.albedo.canvas,
          targets.albedo.tex,
          decA.rgba,
          decA.bitmap,
        );
      }
      if (targets.normal && decN) {
        writePixelsToCanvasTexture(
          targets.normal.canvas,
          targets.normal.tex,
          decN.rgba,
          decN.bitmap,
        );
      }
      if (targets.orm && decO) {
        writePixelsToCanvasTexture(
          targets.orm.canvas,
          targets.orm.tex,
          decO.rgba,
          decO.bitmap,
        );
      }
      return;
    }
  } catch {
    // Fall through to Worker bake
  }

  if (isDisposed()) return;

  // 2. Bake off-thread via Web Worker pool (or sync fallback if Workers unsupported)
  const baked =
    (await textureWorkerPool.bakeWorldTextures(kind, size)) ??
    { size, ...bakeWorldSyncFallback(kind, size) };
  if (isDisposed()) return;

  if (targets.albedo && baked.albedo) {
    writePixelsToCanvasTexture(
      targets.albedo.canvas,
      targets.albedo.tex,
      baked.albedo,
    );
  }
  if (targets.normal && baked.normal) {
    writePixelsToCanvasTexture(
      targets.normal.canvas,
      targets.normal.tex,
      baked.normal,
    );
  }
  if (targets.orm && baked.orm) {
    writePixelsToCanvasTexture(targets.orm.canvas, targets.orm.tex, baked.orm);
  }

  // 3. Persist compressed WebP albedo + lossless linear normal/ORM into IndexedDB
  try {
    const writes: Promise<void>[] = [];
    if (baked.albedo) {
      writes.push(
        encodeRgbaToCachePayload(baked.albedo, size, size, true).then((enc) =>
          idbTextureCache.put(`${prefix}::albedo`, enc.payload, {
            category: 'world',
            format: enc.format,
            width: size,
            height: size,
          }),
        ),
      );
    }
    if (baked.normal) {
      writes.push(
        encodeRgbaToCachePayload(baked.normal, size, size, false).then((enc) =>
          idbTextureCache.put(`${prefix}::normal`, enc.payload, {
            category: 'world',
            format: enc.format,
            width: size,
            height: size,
          }),
        ),
      );
    }
    if (baked.orm) {
      writes.push(
        encodeRgbaToCachePayload(baked.orm, size, size, false).then((enc) =>
          idbTextureCache.put(`${prefix}::orm`, enc.payload, {
            category: 'world',
            format: enc.format,
            width: size,
            height: size,
          }),
        ),
      );
    }
    await Promise.all(writes);
  } catch {
    // Non-fatal persistence miss
  }
}

// ============================================================================
// SMOOTH MULTI-BIOME PBR TERRAIN MATERIAL (ORM PACKED + WET SHORELINE + CLIFF)
// ============================================================================

export function createPrehistoricTerrainMaterial(
  initialGroundTexture: THREE.CanvasTexture,
  disposables: Array<{ dispose: () => void }>,
  qualityTier: QualityTier = 'balanced',
): THREE.MeshPhysicalMaterial {
  let disposed = false;
  disposables.push({
    dispose: () => {
      disposed = true;
    },
  });

  const size = resolveWorldTexSize(qualityTier, 256);
  const normalEntry = createStarterCanvasTexture(
    size,
    'rgb(128,128,255)',
    false,
    28,
    28,
    4,
  );
  const ormEntry = createStarterCanvasTexture(
    size,
    'rgb(220,218,0)',
    false,
    28,
    28,
    4,
    true,
  );
  disposables.push(normalEntry.tex, ormEntry.tex);

  void hydrateWorldChannelSet(
    'terrain',
    size,
    { normal: normalEntry, orm: ormEntry },
    () => disposed,
  );

  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    map: initialGroundTexture,
    normalMap: normalEntry.tex,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: ormEntry.tex,
    roughness: 1.0,
    aoMap: ormEntry.tex,
    aoMapIntensity: 0.38,
    metalness: 0.02,
    clearcoat: 0.0,
    clearcoatRoughness: 0.22,
    sheen: 0.16,
    sheenColor: new THREE.Color('#BBD69E'),
    sheenRoughness: 0.85,
    flatShading: false,
    envMapIntensity: 0.88,
  });

  mat.customProgramCacheKey = () => 'prehistoric_pbr_terrain_v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterLevel = { value: WATER_LEVEL };
    shader.uniforms.uTerrainSunDir = { value: CANONICAL_SUN_DIR };

    shader.vertexShader =
      `varying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNorm;\n` +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vTerrainWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
      vTerrainWorldNorm = normalize( mat3( modelMatrix ) * objectNormal );
      `,
    );

    shader.fragmentShader =
      `uniform float uWaterLevel;\nuniform vec3 uTerrainSunDir;\nvarying vec3 vTerrainWorldPos;\nvarying vec3 vTerrainWorldNorm;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      float shoreH = vTerrainWorldPos.y - uWaterLevel;
      float wetMask = 1.0 - smoothstep( -0.15, 0.95, shoreH );
      float cliffMask = smoothstep( 0.88, 0.62, vTerrainWorldNorm.y );
      float strata = sin( vTerrainWorldPos.y * 4.2 + sin( vTerrainWorldPos.x * 0.25 + vTerrainWorldPos.z * 0.25 ) * 1.4 ) * 0.5 + 0.5;
      diffuseColor.rgb *= mix( 1.0, 0.74, wetMask * 0.75 );
      diffuseColor.rgb *= mix( 1.0, 0.86 + strata * 0.24, cliffMask * 0.65 );

      float sunSlope = dot( normalize( vTerrainWorldNorm ), normalize( uTerrainSunDir ) );
      float warmLift = smoothstep( 0.25, 0.92, sunSlope );
      float coolShade = smoothstep( 0.15, -0.45, sunSlope );
      diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 1.06, 1.02, 0.94 ), warmLift * 0.45 );
      diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.86, 0.92, 1.02 ), coolShade * 0.35 );
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      float shoreRoughH = vTerrainWorldPos.y - uWaterLevel;
      float shoreWet = 1.0 - smoothstep( -0.1, 0.85, shoreRoughH );
      float cliffSlope = smoothstep( 0.86, 0.6, vTerrainWorldNorm.y );
      roughnessFactor = mix( roughnessFactor, 0.24, shoreWet * 0.85 );
      roughnessFactor = mix( roughnessFactor, 0.72, cliffSlope * 0.45 );
      `,
    );
  };

  return mat;
}

// ============================================================================
// CINEMATIC PBR ANIMATED WATER (GPU WAVE + SPLASH RIPPLE VERTEX SHADER)
// ============================================================================

const MAX_GPU_RIPPLES = 6;

export interface AnimatedWaterMaterialBundle {
  material: THREE.MeshPhysicalMaterial;
  updateShaderTime: (elapsed: number) => void;
  updateRipples: (ripples: WaterWaveRipple[]) => void;
}

export function createCinematicWaterMaterial(
  disposables: Array<{ dispose: () => void }>,
  qualityTier: QualityTier = 'balanced',
): AnimatedWaterMaterialBundle {
  let disposed = false;
  disposables.push({
    dispose: () => {
      disposed = true;
    },
  });

  const size = resolveWorldTexSize(qualityTier, 256);
  const normalEntry = createStarterCanvasTexture(
    size,
    'rgb(128,128,255)',
    false,
    34,
    34,
    4,
  );
  disposables.push(normalEntry.tex);

  void hydrateWorldChannelSet(
    'water',
    size,
    { normal: normalEntry },
    () => disposed,
  );

  const uTime = { value: 0 };
  const uShallowColor = { value: new THREE.Color('#34B8AE') };
  const uDeepColor = { value: new THREE.Color('#0E4E66') };
  const uFoamColor = { value: new THREE.Color('#EAF8FA') };
  const uWaterLevel = { value: WATER_LEVEL };
  // Pre-allocated uniform array: vec4(x, z, age, amplitude) — zero per-frame GC
  const rippleVecs: THREE.Vector4[] = Array.from(
    { length: MAX_GPU_RIPPLES },
    () => new THREE.Vector4(0, 0, 0, 0),
  );
  const uRipples = { value: rippleVecs };

  const mat = new THREE.MeshPhysicalMaterial({
    color: '#228B8F',
    normalMap: normalEntry.tex,
    normalScale: new THREE.Vector2(0.58, 0.58),
    roughness: 0.1,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    ior: 1.333,
    reflectivity: 0.95,
    transparent: true,
    opacity: 0.86,
    flatShading: false,
    envMapIntensity: 1.45,
  });

  mat.customProgramCacheKey = () => 'prehistoric_cinematic_water_gpu_waves_v3';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = uTime;
    shader.uniforms.uShallowColor = uShallowColor;
    shader.uniforms.uDeepColor = uDeepColor;
    shader.uniforms.uFoamColor = uFoamColor;
    shader.uniforms.uWaterLevel = uWaterLevel;
    shader.uniforms.uWaterSunDir = { value: CANONICAL_SUN_DIR };
    shader.uniforms.uRipples = uRipples;

    shader.vertexShader =
      `uniform float uWaterTime;\nuniform vec3 uWaterSunDir;\nuniform vec4 uRipples[${MAX_GPU_RIPPLES}];\nvarying vec3 vWaterWorldPos;\nvarying float vWaveHeight;\nvarying vec3 vWaterTView;\nvarying vec3 vWaterBView;\nvarying vec3 vWaterSunView;\n` +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vec3 wWorldPre = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
      float wWave = sin( wWorldPre.x * 0.08 + uWaterTime * 1.4 ) * 0.08
                  + cos( wWorldPre.z * 0.07 + uWaterTime * 1.1 ) * 0.06;
      if ( abs( wWorldPre.x ) < 120.0 && abs( wWorldPre.z ) < 120.0 ) {
        for ( int ri = 0; ri < ${MAX_GPU_RIPPLES}; ri++ ) {
          vec4 rip = uRipples[ri];
          if ( rip.w > 0.001 ) {
            float rDist = length( wWorldPre.xz - rip.xy );
            float wFront = rip.z * 6.2;
            float ringD = abs( rDist - wFront );
            if ( ringD < 3.6 && rDist < 12.5 ) {
              float lifeFade = clamp( 1.0 - rip.z / 1.65, 0.0, 1.0 );
              float spatialFade = 1.0 - ringD / 3.6;
              wWave += sin( ( rDist - wFront ) * 2.4 ) * rip.w * lifeFade * spatialFade;
            }
          }
        }
      }
      transformed.y += wWave;
      vWaveHeight = wWave;
      vWaterWorldPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
      vec3 wSurfN = normalize( mat3( modelMatrix ) * objectNormal );
      vec3 wSurfT = normalize( cross( wSurfN, vec3( 0.0, 0.0, 1.0 ) ) );
      vec3 wSurfB = normalize( cross( wSurfT, wSurfN ) );
      vWaterTView = normalize( ( viewMatrix * vec4( wSurfT, 0.0 ) ).xyz );
      vWaterBView = normalize( ( viewMatrix * vec4( wSurfB, 0.0 ) ).xyz );
      vWaterSunView = normalize( ( viewMatrix * vec4( uWaterSunDir, 0.0 ) ).xyz );
      `,
    );

    shader.fragmentShader =
      `uniform float uWaterTime;\nuniform vec3 uShallowColor;\nuniform vec3 uDeepColor;\nuniform vec3 uFoamColor;\nuniform float uWaterLevel;\nvarying vec3 vWaterWorldPos;\nvarying float vWaveHeight;\nvarying vec3 vWaterTView;\nvarying vec3 vWaterBView;\nvarying vec3 vWaterSunView;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #ifdef USE_NORMALMAP_TANGENTSPACE
        vec2 wUv1 = vWaterWorldPos.xz * 0.055 + vec2( uWaterTime * 0.032, uWaterTime * 0.018 );
        vec2 wUv2 = vWaterWorldPos.xz * 0.095 + vec2( -uWaterTime * 0.024, uWaterTime * 0.036 );
        vec3 n1 = texture2D( normalMap, wUv1 ).xyz * 2.0 - 1.0;
        vec3 n2 = texture2D( normalMap, wUv2 ).xyz * 2.0 - 1.0;
        vec2 mapXY = ( n1.xy + n2.xy ) * normalScale;
        normal = normalize( vWaterTView * mapXY.x + vWaterBView * mapXY.y + normal );
      #endif
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      {
        vec3 wView = normalize( vViewPosition );
        vec3 wNorm = normalize( normal );
        vec3 wSun = normalize( vWaterSunView );
        float wFresnel = pow( 1.0 - clamp( dot( wNorm, wView ), 0.0, 1.0 ), 3.4 );

        vec3 wHalf = normalize( wSun + wView );
        float sunGlintTight = pow( clamp( dot( wNorm, wHalf ), 0.0, 1.0 ), 180.0 );
        float sunGlintBroad = pow( clamp( dot( wNorm, wHalf ), 0.0, 1.0 ), 28.0 );

        float radialDist = length( vWaterWorldPos.xz );
        float deepT = smoothstep( 42.0, 128.0, radialDist );
        vec3 waterTint = mix( uShallowColor, uDeepColor, deepT );

        float c1 = sin( vWaterWorldPos.x * 0.55 + uWaterTime * 1.4 + cos( vWaterWorldPos.z * 0.45 ) );
        float c2 = cos( vWaterWorldPos.z * 0.62 - uWaterTime * 1.15 + sin( vWaterWorldPos.x * 0.38 ) );
        float caustic = smoothstep( 0.65, 0.98, ( c1 * c2 ) * 0.5 + 0.5 ) * ( 1.0 - deepT * 0.78 );

        float crestFoam = smoothstep( 0.13, 0.3, vWaveHeight );
        float shoreBand = smoothstep( 106.0, 82.0, radialDist ) * smoothstep( 58.0, 76.0, radialDist );
        float foamNoise = sin( vWaterWorldPos.x * 0.9 + uWaterTime * 1.6 ) * cos( vWaterWorldPos.z * 0.85 - uWaterTime * 1.3 );
        float foamMask = clamp( crestFoam * 0.75 + shoreBand * smoothstep( 0.45, 0.92, foamNoise ) * 0.25, 0.0, 0.85 );

        outgoingLight = mix( outgoingLight * 0.68 + waterTint * 0.38, outgoingLight * 1.25 + vec3( 0.16, 0.24, 0.28 ), wFresnel * 0.72 );
        outgoingLight += vec3( 0.22, 0.36, 0.34 ) * caustic * 0.32;
        outgoingLight += vec3( 1.0, 0.92, 0.72 ) * ( sunGlintTight * 1.35 + sunGlintBroad * 0.16 );
        outgoingLight = mix( outgoingLight, uFoamColor, foamMask );
        diffuseColor.a = clamp( mix( 0.76, 0.96, deepT * 0.5 + wFresnel * 0.45 + foamMask * 0.4 ), 0.72, 0.98 );
      }
      #include <opaque_fragment>
      `,
    );
  };

  return {
    material: mat,
    updateShaderTime: (elapsed: number) => {
      uTime.value = elapsed;
    },
    updateRipples: (ripples: WaterWaveRipple[]) => {
      let slot = 0;
      for (let i = 0; i < ripples.length && slot < MAX_GPU_RIPPLES; i++) {
        const r = ripples[i];
        if (!r.active) continue;
        rippleVecs[slot].set(r.x, r.z, r.age, r.amplitude);
        slot++;
      }
      while (slot < MAX_GPU_RIPPLES) {
        rippleVecs[slot].set(0, 0, 0, 0);
        slot++;
      }
    },
  };
}

// ============================================================================
// SHARED PROCEDURAL PROP TEXTURES & SHADERS (ORM PACKED + IDB + WORKER)
// ============================================================================

export interface WorldPropPbrTextures {
  barkNormal: THREE.CanvasTexture;
  /** Packed ORM (R=AO, G=Roughness, channel=0) */
  barkRough: THREE.CanvasTexture;
  barkOrm: THREE.CanvasTexture;
  palmBarkAlbedo: THREE.CanvasTexture;
  palmBarkNormal: THREE.CanvasTexture;
  palmFrondAlbedo: THREE.CanvasTexture;
  fernFrondAlbedo: THREE.CanvasTexture;
  leafNormal: THREE.CanvasTexture;
  rockAlbedo: THREE.CanvasTexture;
  rockNormal: THREE.CanvasTexture;
  /** Packed ORM (R=AO, G=Roughness, channel=0) */
  rockRough: THREE.CanvasTexture;
  rockOrm: THREE.CanvasTexture;
  magmaTimeUniform: { value: number };
  windTimeUniform: { value: number };
}

function createFeatheredPalmFrondTexture(
  qualityTier: QualityTier,
): THREE.CanvasTexture {
  const w = qualityTier === 'ultra' ? 256 : qualityTier === 'balanced' ? 192 : 128;
  const h = qualityTier === 'ultra' ? 512 : qualityTier === 'balanced' ? 384 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const scaleK = w / 256;
  const stemGrad = ctx.createLinearGradient(0, h, 0, 14 * scaleK);
  stemGrad.addColorStop(0, '#788A40');
  stemGrad.addColorStop(0.5, '#8FA84A');
  stemGrad.addColorStop(1, '#A9C45E');
  ctx.strokeStyle = stemGrad;
  ctx.lineCap = 'round';

  const pairs = 24;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const yBase = h * (0.93 - t * 0.87);
    const spanEnv = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.94 + 0.14 * (1 - t);
    const leafLen = w * 0.45 * spanEnv;
    const sweepUp = (26 + t * 30) * scaleK * (0.65 + 0.35 * spanEnv);
    const bladeW = (6.2 + (1 - Math.abs(t - 0.45)) * 4.4) * scaleK;

    for (const side of [-1, 1]) {
      const jitter = (hash2D(i, side + 5, 19.3) - 0.5) * 8 * scaleK;
      const tipX = cx + side * (leafLen + jitter * 0.4);
      const tipY = yBase - sweepUp + jitter * 0.5;
      const midX = cx + side * (leafLen * 0.54);
      const midY = yBase - sweepUp * 0.62 - 6 * scaleK;

      const grad = ctx.createLinearGradient(cx, yBase, tipX, tipY);
      const shadeShift = (hash2D(i, side + 11, 31.7) - 0.5) * 14;
      const rMid = clamp255(172 + shadeShift);
      const gMid = clamp255(212 + shadeShift);
      const bMid = clamp255(138 + shadeShift * 0.6);
      grad.addColorStop(0, '#96B56A');
      grad.addColorStop(0.45, `rgb(${rMid},${gMid},${bMid})`);
      grad.addColorStop(1, '#D8EDAF');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, yBase + bladeW * 0.35);
      ctx.quadraticCurveTo(midX, midY - bladeW * 0.55, tipX, tipY);
      ctx.quadraticCurveTo(midX, midY + bladeW * 0.55, cx, yBase - bladeW * 0.35);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = 'rgba(235, 248, 200, 0.42)';
      ctx.lineWidth = Math.max(0.8, 1.1 * scaleK);
      ctx.beginPath();
      ctx.moveTo(cx, yBase);
      ctx.quadraticCurveTo(midX, midY, tipX, tipY);
      ctx.stroke();
    }
  }

  for (let s = 0; s < 16; s++) {
    const t0 = s / 16;
    const t1 = (s + 1) / 16;
    ctx.strokeStyle = stemGrad;
    ctx.lineWidth = Math.max(1.5, 7.5 * scaleK * (1 - t0 * 0.78));
    ctx.beginPath();
    ctx.moveTo(cx, h * (0.98 - t0 * 0.92));
    ctx.lineTo(cx, h * (0.98 - t1 * 0.92));
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createPrehistoricFernFrondTexture(
  qualityTier: QualityTier,
): THREE.CanvasTexture {
  const size = qualityTier === 'ultra' ? 256 : qualityTier === 'balanced' ? 192 : 128;
  const w = size;
  const h = size;
  const scaleK = size / 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const pairs = 15;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1);
    const yBase = h * (0.9 - t * 0.82);
    const env = Math.sin(Math.pow(t, 0.65) * Math.PI) * 0.92 + 0.14 * (1 - t);
    const len = w * 0.42 * env;
    const pinnaW = (7.5 + (1 - t) * 5.2) * scaleK;

    for (const side of [-1, 1]) {
      const tipX = cx + side * len;
      const tipY = yBase - (12 + t * 10) * scaleK;
      const grad = ctx.createLinearGradient(cx, yBase, tipX, tipY);
      grad.addColorStop(0, '#85A664');
      grad.addColorStop(0.55, '#B6D68E');
      grad.addColorStop(1, '#DCEEB8');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, yBase + pinnaW * 0.42);
      ctx.quadraticCurveTo(
        cx + side * len * 0.48,
        yBase - pinnaW * 0.62,
        tipX,
        tipY,
      );
      ctx.quadraticCurveTo(
        cx + side * len * 0.52,
        yBase + pinnaW * 0.45,
        cx,
        yBase - pinnaW * 0.25,
      );
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.strokeStyle = '#73904C';
  ctx.lineWidth = Math.max(1.8, 4.2 * scaleK);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, h * 0.98);
  ctx.lineTo(cx, h * 0.08);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export function createWorldPropPbrTextures(
  disposables: Array<{ dispose: () => void }>,
  qualityTier: QualityTier = 'balanced',
): WorldPropPbrTextures {
  let disposed = false;
  disposables.push({
    dispose: () => {
      disposed = true;
    },
  });

  const propSize = resolveWorldTexSize(qualityTier, 128);
  const rockSize = resolveWorldTexSize(qualityTier, 256);

  // 1. Bark normal + packed ORM (hydrated via IDB -> Worker)
  const barkNormalEntry = createStarterCanvasTexture(
    propSize,
    'rgb(128,128,255)',
    false,
    2,
    3,
    4,
  );
  const barkOrmEntry = createStarterCanvasTexture(
    propSize,
    'rgb(200,224,0)',
    false,
    2,
    3,
    4,
    true,
  );
  void hydrateWorldChannelSet(
    'bark',
    propSize,
    { normal: barkNormalEntry, orm: barkOrmEntry },
    () => disposed,
  );

  // 2. Ringed Palm Bark Albedo + Normal
  const palmAlbedoEntry = createStarterCanvasTexture(
    propSize,
    '#8A7156',
    true,
    1,
    3,
    4,
  );
  const palmNormalEntry = createStarterCanvasTexture(
    propSize,
    'rgb(128,128,255)',
    false,
    1,
    3,
    4,
  );
  void hydrateWorldChannelSet(
    'palm_bark',
    propSize,
    { albedo: palmAlbedoEntry, normal: palmNormalEntry },
    () => disposed,
  );

  // 3. Leaf vein normal + alpha-cutout palm/fern fronds
  const leafNormalEntry = createStarterCanvasTexture(
    propSize,
    'rgb(128,128,255)',
    false,
    2,
    2,
    4,
  );
  void hydrateWorldChannelSet(
    'leaf',
    propSize,
    { normal: leafNormalEntry },
    () => disposed,
  );
  const palmFrondAlbedo = createFeatheredPalmFrondTexture(qualityTier);
  const fernFrondAlbedo = createPrehistoricFernFrondTexture(qualityTier);

  // 4. Stratified Granite & Basalt Albedo + Normal + Packed ORM
  const rockAlbedoEntry = createStarterCanvasTexture(
    rockSize,
    '#C8C4BC',
    true,
    1.5,
    1.5,
    4,
  );
  const rockNormalEntry = createStarterCanvasTexture(
    rockSize,
    'rgb(128,128,255)',
    false,
    1.5,
    1.5,
    4,
  );
  const rockOrmEntry = createStarterCanvasTexture(
    rockSize,
    'rgb(205,196,0)',
    false,
    1.5,
    1.5,
    4,
    true,
  );
  void hydrateWorldChannelSet(
    'rock',
    rockSize,
    { albedo: rockAlbedoEntry, normal: rockNormalEntry, orm: rockOrmEntry },
    () => disposed,
  );

  assetCacheTelemetry.memoryHits++;

  disposables.push(
    barkNormalEntry.tex,
    barkOrmEntry.tex,
    palmAlbedoEntry.tex,
    palmNormalEntry.tex,
    palmFrondAlbedo,
    fernFrondAlbedo,
    leafNormalEntry.tex,
    rockAlbedoEntry.tex,
    rockNormalEntry.tex,
    rockOrmEntry.tex,
  );

  return {
    barkNormal: barkNormalEntry.tex,
    barkRough: barkOrmEntry.tex,
    barkOrm: barkOrmEntry.tex,
    palmBarkAlbedo: palmAlbedoEntry.tex,
    palmBarkNormal: palmNormalEntry.tex,
    palmFrondAlbedo,
    fernFrondAlbedo,
    leafNormal: leafNormalEntry.tex,
    rockAlbedo: rockAlbedoEntry.tex,
    rockNormal: rockNormalEntry.tex,
    rockRough: rockOrmEntry.tex,
    rockOrm: rockOrmEntry.tex,
    magmaTimeUniform: { value: 0 },
    windTimeUniform: { value: 0 },
  };
}

/**
 * Adds warm backlit sun-translucency + optional InstancedMesh-safe wind flutter
 * onto foliage materials (injected at #include <begin_vertex> so instanceMatrix works!).
 */
export function applyFoliageTranslucencyShader(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  strength = 0.55,
  tintHex = '#A8E05A',
  windTimeUniform?: { value: number },
  windAmp = 0.0,
): void {
  const tint = new THREE.Color(tintHex);
  const hasWind = Boolean(windTimeUniform && windAmp > 0.001);

  material.customProgramCacheKey = () =>
    `prehistoric_foliage_sss_v3_${tintHex}_${hasWind ? windAmp.toFixed(3) : '0'}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLeafSunDir = { value: CANONICAL_SUN_DIR };
    shader.uniforms.uLeafSssTint = { value: tint };
    shader.uniforms.uLeafSssStrength = { value: strength };
    if (hasWind && windTimeUniform) {
      shader.uniforms.uWindTime = windTimeUniform;
      shader.uniforms.uWindAmp = { value: windAmp };
    }

    shader.vertexShader =
      `uniform vec3 uLeafSunDir;\nvarying vec3 vLeafSunView;\n` +
      (hasWind ? `uniform float uWindTime;\nuniform float uWindAmp;\n` : '') +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      ${
        hasWind
          ? `
      float windPhase = uWindTime * 1.85 + position.x * 0.9 + position.z * 0.85 + position.y * 0.45;
      #ifdef USE_INSTANCING
        windPhase += instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.35;
      #endif
      float leafWeight = clamp( position.y * 0.16, 0.15, 1.0 );
      float gust = sin( windPhase ) * 0.65 + sin( windPhase * 2.15 + 1.2 ) * 0.35;
      transformed.x += gust * uWindAmp * leafWeight;
      transformed.z += cos( windPhase * 0.85 ) * uWindAmp * 0.65 * leafWeight;
      `
          : ''
      }
      vLeafSunView = normalize( ( viewMatrix * vec4( uLeafSunDir, 0.0 ) ).xyz );
      `,
    );

    shader.fragmentShader =
      `uniform vec3 uLeafSssTint;\nuniform float uLeafSssStrength;\nvarying vec3 vLeafSunView;\n` +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      {
        vec3 fView = normalize( vViewPosition );
        vec3 fNorm = normalize( normal );
        vec3 fSun = normalize( vLeafSunView );
        float backGlow = pow( clamp( dot( fView, -fSun ), 0.0, 1.0 ), 2.4 );
        float wrapLight = clamp( dot( fNorm, fSun ) * 0.45 + 0.55, 0.0, 1.0 );
        outgoingLight += diffuseColor.rgb * uLeafSssTint * ( backGlow * 0.52 + wrapLight * 0.18 ) * uLeafSssStrength;
      }
      #include <opaque_fragment>
      `,
    );
  };
}

/**
 * Creates a lightweight InstancedMesh-safe customDepthMaterial for alpha-cutout
 * tree & palm foliage so dappled leaf shadows match exact leaf silhouettes AND
 * sway gently in sync with GPU wind displacement.
 */
export function createWindFoliageDepthMaterial(
  map: THREE.Texture | null | undefined,
  alphaTest: number,
  windTimeUniform: { value: number },
  windAmp: number,
): THREE.MeshDepthMaterial {
  const depthMat = new THREE.MeshDepthMaterial({
    depthPacking: THREE.RGBADepthPacking,
    map: map ?? undefined,
    alphaTest,
    side: THREE.DoubleSide,
  });

  if (windAmp > 0.001) {
    depthMat.customProgramCacheKey = () =>
      `prehistoric_foliage_depth_v1_${alphaTest.toFixed(2)}_${windAmp.toFixed(3)}`;
    depthMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windTimeUniform;
      shader.uniforms.uWindAmp = { value: windAmp };

      shader.vertexShader =
        `uniform float uWindTime;\nuniform float uWindAmp;\n` +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float windPhase = uWindTime * 1.85 + position.x * 0.9 + position.z * 0.85 + position.y * 0.45;
        #ifdef USE_INSTANCING
          windPhase += instanceMatrix[3][0] * 0.35 + instanceMatrix[3][2] * 0.35;
        #endif
        float leafWeight = clamp( position.y * 0.16, 0.15, 1.0 );
        float gust = sin( windPhase ) * 0.65 + sin( windPhase * 2.15 + 1.2 ) * 0.35;
        transformed.x += gust * uWindAmp * leafWeight;
        transformed.z += cos( windPhase * 0.85 ) * uWindAmp * 0.65 * leafWeight;
        `,
      );
    };
  }

  return depthMat;
}

/**
 * Adds animated molten pulsing emissive veins onto volcanic magma cracks.
 */
export function applyPulsingMagmaShader(
  material: THREE.MeshStandardMaterial,
  timeUniform: { value: number },
): void {
  material.customProgramCacheKey = () => 'prehistoric_magma_pulse_v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMagmaTime = timeUniform;

    shader.vertexShader =
      `varying vec3 vMagmaLocalPos;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vMagmaLocalPos = position;
      `,
    );

    shader.fragmentShader =
      `uniform float uMagmaTime;\nvarying vec3 vMagmaLocalPos;\n` +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `
      #include <emissivemap_fragment>
      float mPulse = 0.72 + 0.48 * sin( uMagmaTime * 2.4 + vMagmaLocalPos.x * 3.2 + vMagmaLocalPos.z * 2.7 );
      float mHotCore = smoothstep( 0.25, 1.0, mPulse );
      totalEmissiveRadiance *= mix( vec3( 0.9, 0.32, 0.08 ), vec3( 1.9, 1.15, 0.35 ), mHotCore );
      `,
    );
  };
}
