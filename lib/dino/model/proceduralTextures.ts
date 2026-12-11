import * as THREE from 'three';
import {
  QualityTier,
  SkinPalette,
  SmartMaterialConfig,
  TextureScale,
  ViewportInspectMode,
} from '../types';
import { resolveSmartMaterialLayers } from '../smartMaterial';
import {
  assetCacheTelemetry,
  BoundedLruCache,
  decodeCachedTextureRecord,
  encodeRgbaToCachePayload,
  idbTextureCache,
  TEXTURE_CACHE_SCHEMA_VERSION,
  textureWorkerPool,
  type SkinBakeRequest,
} from '../cache';
import {
  DEFAULT_MATERIAL_TUNING,
  MaterialTuningParams,
} from './materialTuning';
import type { DinosaurRig } from './modelTypes';

/**
 * Cinematic PBR Procedural Dinosaur Material & Texture Synthesizer
 *
 * Generates paired procedural PBR maps (512x512 Skin Albedo sRGB, Sobel Tangent
 * Normal, Physical Roughness, Cavity AO; 256x256 Veined Membrane Albedo, Vein
 * Normal, Thickness Mask; 256x256 Keratin Bone Albedo/Normal/Roughness;
 * 256x256 Fibrous Reptile Iris; Organic Wet Mucosa Normal) with single-pass
 * onBeforeCompile shaders for directional wrap-SSS, backlit translucent sails
 * & wings, and view-dependent rim lighting — 100% code-driven with live
 * zero-rebuild uniform updates.
 */

interface RGB {
  r: number;
  g: number;
  b: number;
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash2D(ix: number, iy: number, seed: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x: number, y: number, seed: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.54;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise2D(x * freq, y * freq, seed + i * 19.3) * amp;
    norm += amp;
    freq *= 2.05;
    amp *= 0.48;
  }
  return sum / norm;
}

interface PeriodicVoronoiGrid {
  cells: number;
  ptsX: Float32Array;
  ptsY: Float32Array;
}

function createPeriodicVoronoiGrid(
  cells: number,
  jitter: number,
  seed: number,
  stagger = 0.35,
): PeriodicVoronoiGrid {
  const ptsX = new Float32Array(cells * cells);
  const ptsY = new Float32Array(cells * cells);
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      const idx = cy * cells + cx;
      const hx = hash2D(cx, cy, seed);
      const hy = hash2D(cx, cy, seed + 37.1);
      const rowShift = (cy & 1) * stagger;
      ptsX[idx] = (cx + 0.5 + rowShift + (hx - 0.5) * jitter) % cells;
      ptsY[idx] = cy + 0.5 + (hy - 0.5) * jitter;
    }
  }
  return { cells, ptsX, ptsY };
}

const SCALE_GRID_LARGE = createPeriodicVoronoiGrid(22, 0.72, 11.3, 0.4);
const SCALE_GRID_FINE = createPeriodicVoronoiGrid(42, 0.78, 59.7, 0.35);

function sampleVoronoi(
  u: number,
  v: number,
  grid: PeriodicVoronoiGrid,
): { edge: number; cellId: number } {
  const { cells, ptsX, ptsY } = grid;
  const gx = (((u % 1) + 1) % 1) * cells;
  const gy = (((v % 1) + 1) % 1) * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);

  let d1 = 99;
  let d2 = 99;
  let bestId = 0;

  for (let oy = -1; oy <= 1; oy++) {
    const ny = (iy + oy + cells) % cells;
    const wrapY = Math.floor((iy + oy) / cells) * cells;
    for (let ox = -1; ox <= 1; ox++) {
      const nx = (ix + ox + cells) % cells;
      const wrapX = Math.floor((ix + ox) / cells) * cells;
      const ci = ny * cells + nx;
      const dx = ptsX[ci] + wrapX - gx;
      const dy = ptsY[ci] + wrapY - gy;
      const dist = Math.hypot(dx, dy);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
        bestId = ci;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  return { edge: Math.max(0, d2 - d1), cellId: bestId };
}

function buildSobelNormalTexture(
  heightBuf: Float32Array,
  size: number,
  strength: number,
  anisotropy: number,
  wrapT: THREE.Wrapping = THREE.RepeatWrapping,
): THREE.DataTexture {
  const normData = new Uint8Array(size * size * 4);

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
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const nx = -dx * invLen;
      const ny = -dy * invLen;
      const nz = dz * invLen;

      const idx4 = (py * size + px) * 4;
      normData[idx4] = clamp255((nx * 0.5 + 0.5) * 255);
      normData[idx4 + 1] = clamp255((ny * 0.5 + 0.5) * 255);
      normData[idx4 + 2] = clamp255((nz * 0.5 + 0.5) * 255);
      normData[idx4 + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(normData, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = wrapT;
  tex.anisotropy = clamp(anisotropy, 1, 4);
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// LIVE SHADER UNIFORM REGISTRY (ZERO-RECOMPILE REAL-TIME UPDATES)
// ============================================================================

export interface DinoSkinLiveUniforms {
  uDinoRimStrength: { value: number };
  uDinoSssStrength: { value: number };
  uDinoKeyLightDir: { value: THREE.Vector3 };
  uDinoRimColor: { value: THREE.Color };
  uDinoSssColor: { value: THREE.Color };
  uDinoRoughBias: { value: number };
}

export interface DinoMembraneLiveUniforms {
  uMembraneTranslucency: { value: number };
  uMembraneRimStrength: { value: number };
  uMembraneKeyLightDir: { value: THREE.Vector3 };
  uMembraneGlowColor: { value: THREE.Color };
  uMembraneThicknessMap: { value: THREE.Texture };
}

const DEFAULT_KEY_LIGHT_DIR = new THREE.Vector3(58, 52, 34).normalize();

/**
 * Cinematic Skin Shader Extension:
 * - Directional wrap Subsurface Scattering (SSS) aligned to key sun/studio light
 * - View-dependent grazing silhouette rim backlight
 * - Live roughness bias adjustment without regenerating canvas textures
 */
function applyDinoCinematicSkinShader(
  material: THREE.MeshPhysicalMaterial,
  baseRimStrength: number,
  isConstruct: boolean,
  sssHex: string,
): DinoSkinLiveUniforms {
  const uniforms: DinoSkinLiveUniforms = {
    uDinoRimStrength: { value: baseRimStrength },
    uDinoSssStrength: { value: DEFAULT_MATERIAL_TUNING.subsurfaceStrength },
    uDinoKeyLightDir: { value: DEFAULT_KEY_LIGHT_DIR.clone() },
    uDinoRimColor: {
      value: new THREE.Color(isConstruct ? '#B8E3FF' : '#FFE6BA'),
    },
    uDinoSssColor: {
      value: new THREE.Color(isConstruct ? '#5EA8D6' : sssHex),
    },
    uDinoRoughBias: { value: 0.0 },
  };

  material.userData.dinoSkinUniforms = uniforms;
  material.userData.baseRimStrength = baseRimStrength;
  material.userData.baseNormalScale = material.normalScale.x;
  material.userData.baseClearcoat = material.clearcoat;
  material.userData.baseClearcoatRoughness = material.clearcoatRoughness;
  material.userData.baseSheen = material.sheen;
  material.userData.baseIridescence = material.iridescence;

  material.customProgramCacheKey = () => 'sculpted_dino_cinematic_pbr_v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDinoRimStrength = uniforms.uDinoRimStrength;
    shader.uniforms.uDinoSssStrength = uniforms.uDinoSssStrength;
    shader.uniforms.uDinoKeyLightDir = uniforms.uDinoKeyLightDir;
    shader.uniforms.uDinoRimColor = uniforms.uDinoRimColor;
    shader.uniforms.uDinoSssColor = uniforms.uDinoSssColor;
    shader.uniforms.uDinoRoughBias = uniforms.uDinoRoughBias;

    shader.vertexShader =
      `uniform vec3 uDinoKeyLightDir;\nvarying vec3 vDinoKeyDirView;\n` +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vDinoKeyDirView = normalize( ( viewMatrix * vec4( uDinoKeyLightDir, 0.0 ) ).xyz );
      `,
    );

    shader.fragmentShader =
      `uniform float uDinoRimStrength;\nuniform float uDinoSssStrength;\nuniform vec3 uDinoRimColor;\nuniform vec3 uDinoSssColor;\nuniform float uDinoRoughBias;\nvarying vec3 vDinoKeyDirView;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp( roughnessFactor + uDinoRoughBias, 0.08, 0.98 );
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      {
        vec3 dViewDir = normalize( vViewPosition );
        vec3 dNorm = normalize( normal );
        vec3 dLightDir = normalize( vDinoKeyDirView );
        float dNdotV = clamp( dot( dNorm, dViewDir ), 0.0, 1.0 );
        float dNdotL = dot( dNorm, dLightDir );

        // Silhouette rim light biased toward sky & key light hemisphere
        if ( uDinoRimStrength > 0.005 ) {
          float dFresnel = pow( 1.0 - dNdotV, 2.75 );
          float dUpBias = clamp( dNorm.y * 0.42 + 0.64, 0.22, 1.0 );
          float dBackMask = clamp( -dNdotL * 0.35 + 0.72, 0.35, 1.0 );
          vec3 dRimTint = mix( diffuseColor.rgb * 1.3 + vec3( 0.09, 0.08, 0.06 ), uDinoRimColor, 0.52 );
          outgoingLight += dRimTint * dFresnel * dUpBias * dBackMask * uDinoRimStrength * 0.42;
        }

        // Warm organic wrap Subsurface Scattering around the terminator
        if ( uDinoSssStrength > 0.005 ) {
          float dWrapBand = smoothstep( -0.35, 0.42, dNdotL ) * smoothstep( 0.85, 0.05, dNdotL );
          float dGraze = smoothstep( 0.12, 0.85, 1.0 - dNdotV );
          float dSss = ( dWrapBand * 0.68 + dGraze * 0.32 ) * 0.14 * uDinoSssStrength;
          outgoingLight += diffuseColor.rgb * uDinoSssColor * dSss;
        }
      }
      #include <opaque_fragment>
      `,
    );
  };

  return uniforms;
}

/**
 * Single-Pass Backlit Subsurface Translucency Shader for Sails, Wings & Fins:
 * Uses procedural thickness map (thick bone spars = dark, thin edges = bright)
 * and directional light alignment so backlit sails & patagium wings glow warmly
 * in one fast render pass (identical across hardware GPU & software WebGL).
 */
function applyDinoMembraneTranslucencyShader(
  material: THREE.MeshPhysicalMaterial,
  thicknessMap: THREE.Texture,
  glowHex: string,
): DinoMembraneLiveUniforms {
  const uniforms: DinoMembraneLiveUniforms = {
    uMembraneTranslucency: {
      value: DEFAULT_MATERIAL_TUNING.membraneTranslucency,
    },
    uMembraneRimStrength: { value: DEFAULT_MATERIAL_TUNING.rimIntensity },
    uMembraneKeyLightDir: { value: DEFAULT_KEY_LIGHT_DIR.clone() },
    uMembraneGlowColor: { value: new THREE.Color(glowHex) },
    uMembraneThicknessMap: { value: thicknessMap },
  };

  material.userData.dinoMembraneUniforms = uniforms;
  material.userData.baseClearcoat = material.clearcoat;
  material.userData.baseSheen = material.sheen;
  material.userData.baseIridescence = material.iridescence;

  material.customProgramCacheKey = () => 'sculpted_dino_membrane_sss_v2';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uMembraneTranslucency = uniforms.uMembraneTranslucency;
    shader.uniforms.uMembraneRimStrength = uniforms.uMembraneRimStrength;
    shader.uniforms.uMembraneKeyLightDir = uniforms.uMembraneKeyLightDir;
    shader.uniforms.uMembraneGlowColor = uniforms.uMembraneGlowColor;
    shader.uniforms.uMembraneThicknessMap = uniforms.uMembraneThicknessMap;

    shader.vertexShader =
      `uniform vec3 uMembraneKeyLightDir;\nvarying vec3 vMemKeyDirView;\nvarying vec2 vMemUv;\n` +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
      #include <uv_vertex>
      vMemUv = uv;
      `,
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vMemKeyDirView = normalize( ( viewMatrix * vec4( uMembraneKeyLightDir, 0.0 ) ).xyz );
      `,
    );

    shader.fragmentShader =
      `uniform float uMembraneTranslucency;\nuniform float uMembraneRimStrength;\nuniform vec3 uMembraneGlowColor;\nuniform sampler2D uMembraneThicknessMap;\nvarying vec3 vMemKeyDirView;\nvarying vec2 vMemUv;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      {
        vec3 mView = normalize( vViewPosition );
        vec3 mNorm = normalize( normal );
        vec3 mLight = normalize( vMemKeyDirView );
        float mThin = texture2D( uMembraneThicknessMap, vMemUv ).r;

        // Forward backlit transmission glow when sun/key light sits behind wing or sail
        vec3 mBackVec = normalize( mLight + mNorm * 0.35 );
        float mBackDot = pow( clamp( dot( mView, -mBackVec ), 0.0, 1.0 ), 2.2 );
        // Ambient skylight translucency so thin membrane edges glow organically from all angles
        float mSideScatter = ( 1.0 - abs( dot( mNorm, mLight ) ) ) * 0.42 + 0.18;
        float mGlowAmt = ( mBackDot * 0.92 + mSideScatter * 0.36 ) * mThin * uMembraneTranslucency;
        vec3 mGlowCol = mix( diffuseColor.rgb * 1.45, uMembraneGlowColor, 0.58 );
        outgoingLight += mGlowCol * mGlowAmt * 0.62;

        // Subtle sunlit Fresnel edge highlight
        float mRim = pow( 1.0 - clamp( abs( dot( mNorm, mView ) ), 0.0, 1.0 ), 2.4 );
        outgoingLight += mGlowCol * mRim * mThin * uMembraneRimStrength * 0.24;
      }
      #include <opaque_fragment>
      `,
    );
  };

  return uniforms;
}

// ============================================================================
// TIER-AWARE SKIN MATERIAL POOL (ORM PACKED + IDB CACHE + WEB WORKER BAKING)
// ============================================================================

interface CachedSkinMaterial {
  material: THREE.MeshPhysicalMaterial;
  albedoMap: THREE.Texture;
  normalMap: THREE.Texture;
  /** Packed ORM map: R = Cavity AO, G = Roughness, B = Micro-Mask (channel = 0) */
  ormMap: THREE.Texture;
  size: number;
  disposed: boolean;
}

let activeTextureTier: QualityTier = 'balanced';
let activeTextureScale: TextureScale = 0.5;

function resolveSkinTexSize(): number {
  const tierMax =
    activeTextureTier === 'ultra'
      ? 512
      : activeTextureTier === 'balanced'
        ? 256
        : 128;
  const scaled = Math.round(512 * activeTextureScale);
  const clamped = Math.max(64, Math.min(tierMax, scaled));
  // Snap cleanly to power of two (64, 128, 256, 512)
  if (clamped >= 384) return 512;
  if (clamped >= 192) return 256;
  if (clamped >= 96) return 128;
  return 64;
}

function resolveDetailTexSize(): number {
  if (activeTextureTier === 'ultra' && activeTextureScale >= 1) return 256;
  if (activeTextureScale <= 0.25 || activeTextureTier === 'lite') return 64;
  return 128;
}

function disposeCachedSkinMaterial(entry: CachedSkinMaterial): void {
  if (entry.disposed) return;
  entry.disposed = true;
  entry.albedoMap.dispose();
  entry.normalMap.dispose();
  entry.ormMap.dispose();
  entry.material.dispose();
}

const skinMaterialPool = new BoundedLruCache<string, CachedSkinMaterial>({
  maxEntries: 10,
  onEvict: (_k, entry) => disposeCachedSkinMaterial(entry),
});

export function setProceduralTextureQuality(
  tier: QualityTier,
  scale: TextureScale,
): void {
  const prevSkinSize = resolveSkinTexSize();
  activeTextureTier = tier;
  activeTextureScale = scale;

  const skinCap = tier === 'ultra' ? 16 : tier === 'balanced' ? 10 : 6;
  const detailCap = tier === 'ultra' ? 14 : tier === 'balanced' ? 10 : 6;
  skinMaterialPool.setMaxEntries(skinCap);
  boneMaterialCache.setMaxEntries(detailCap);
  eyeMaterialCache.setMaxEntries(detailCap);
  membraneMaterialCache.setMaxEntries(detailCap);

  // If active skin resolution dropped, trim oversized cached skins to keep VRAM bounded
  const nextSkinSize = resolveSkinTexSize();
  if (nextSkinSize < prevSkinSize) {
    skinMaterialPool.trimToCapacity(Math.max(2, Math.floor(skinCap * 0.5)));
  }
}

function quantQ(v: number): number {
  return Math.round(clamp(v, 0, 1) * 6);
}

function createStarterSkinTextures(
  cPrim: RGB,
  cSec: RGB,
  cBelly: RGB,
  baseRough: number,
  maxAnisotropy: number,
): {
  albedoMap: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  ormMap: THREE.DataTexture;
} {
  // Ultra-fast 16x16 gradient starter (0.05ms) so skin swaps never freeze the frame
  const s = 16;
  const albedoData = new Uint8Array(s * s * 4);
  const normalData = new Uint8Array(s * s * 4);
  const ormData = new Uint8Array(s * s * 4);
  const roughByte = clamp255(clamp(baseRough, 0.14, 0.92) * 255);

  for (let py = 0; py < s; py++) {
    for (let px = 0; px < s; px++) {
      const u = px / s;
      const bellyDist = 1 - Math.abs(u * 2 - 1);
      const dorsal = smoothstep(0.35, 0.0, bellyDist);
      const belly = smoothstep(0.68, 0.94, bellyDist);
      let r = lerp(cPrim.r, cSec.r, dorsal * 0.45);
      let g = lerp(cPrim.g, cSec.g, dorsal * 0.45);
      let b = lerp(cPrim.b, cSec.b, dorsal * 0.45);
      r = lerp(r, cBelly.r, belly * 0.8);
      g = lerp(g, cBelly.g, belly * 0.8);
      b = lerp(b, cBelly.b, belly * 0.8);

      const idx4 = (py * s + px) * 4;
      albedoData[idx4] = clamp255(r);
      albedoData[idx4 + 1] = clamp255(g);
      albedoData[idx4 + 2] = clamp255(b);
      albedoData[idx4 + 3] = 255;

      normalData[idx4] = 128;
      normalData[idx4 + 1] = 128;
      normalData[idx4 + 2] = 255;
      normalData[idx4 + 3] = 255;

      ormData[idx4] = 215; // R: Cavity AO
      ormData[idx4 + 1] = roughByte; // G: Roughness
      ormData[idx4 + 2] = 128; // B: Micro-mask
      ormData[idx4 + 3] = 255;
    }
  }

  const aniso = clamp(maxAnisotropy, 1, 4);
  const albedoMap = new THREE.DataTexture(albedoData, s, s, THREE.RGBAFormat);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.magFilter = THREE.LinearFilter;
  albedoMap.minFilter = THREE.LinearMipmapLinearFilter;
  albedoMap.generateMipmaps = true;
  albedoMap.anisotropy = aniso;
  albedoMap.needsUpdate = true;

  const normalMap = new THREE.DataTexture(normalData, s, s, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.generateMipmaps = true;
  normalMap.anisotropy = aniso;
  normalMap.needsUpdate = true;

  const ormMap = new THREE.DataTexture(ormData, s, s, THREE.RGBAFormat);
  ormMap.colorSpace = THREE.NoColorSpace;
  ormMap.wrapS = THREE.RepeatWrapping;
  ormMap.wrapT = THREE.RepeatWrapping;
  ormMap.magFilter = THREE.LinearFilter;
  ormMap.minFilter = THREE.LinearMipmapLinearFilter;
  ormMap.generateMipmaps = true;
  ormMap.channel = 0;
  ormMap.anisotropy = aniso;
  ormMap.needsUpdate = true;

  return { albedoMap, normalMap, ormMap };
}

function configureSkinTexture(
  tex: THREE.Texture,
  isSrgb: boolean,
  anisotropy: number,
  isOrm = false,
): THREE.Texture {
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = clamp(anisotropy, 1, 4);
  if (isOrm) {
    tex.channel = 0;
  }
  tex.needsUpdate = true;
  return tex;
}

function buildDataTextureFromRgba(
  rgba: Uint8ClampedArray | Uint8Array,
  size: number,
  isSrgb: boolean,
  anisotropy: number,
  isOrm = false,
): THREE.DataTexture {
  const data =
    rgba instanceof Uint8Array
      ? rgba
      : new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  // Flip Y false matches Canvas/Worker top-left origin orientation on DataTexture
  tex.flipY = true;
  configureSkinTexture(tex, isSrgb, anisotropy, isOrm);
  return tex;
}

function bakeSkinSyncFallback(
  skin: SkinPalette,
  size: number,
  biomeId: string,
  stage: string,
  dirtW: number,
  mossW: number,
  eroW: number,
  baseRough: number,
  inWater: boolean,
  cDirt: RGB,
  cMoss: RGB,
  cMossHi: RGB,
  cWear: RGB,
): {
  albedo: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  orm: Uint8ClampedArray;
} {
  const albedo = new Uint8ClampedArray(size * size * 4);
  const orm = new Uint8ClampedArray(size * size * 4);
  const heightBuf = new Float32Array(size * size);

  const cPrim = hexToRgb(skin.primary);
  const cSec = hexToRgb(skin.secondary);
  const cAcc = hexToRgb(skin.accent);
  const cBelly = hexToRgb(skin.belly);
  const cDark = hexToRgb(skin.dark ?? '#1E1A18');
  const cHi = hexToRgb(skin.highlight ?? '#FFF4DF');
  const isHero = skin.packId === 'marvel_heroes';
  const isConstruct = biomeId === 'obsidian_construct';
  const weatherScale = isHero ? 0.22 : stage === 'blockout' ? 0 : 1.0;

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const bellyDist = 1 - Math.abs(u * 2 - 1);
      const dorsalMask = smoothstep(0.32, 0.0, bellyDist);
      const bellyMask = smoothstep(0.68, 0.92, bellyDist);
      const flankMask = 1 - Math.max(dorsalMask, bellyMask);

      const vLarge = sampleVoronoi(u, v, SCALE_GRID_LARGE);
      const vFine = sampleVoronoi(u, v, SCALE_GRID_FINE);
      const scaleDomeL = Math.min(1, Math.pow(vLarge.edge * 2.4, 0.56));
      const scaleDomeF = Math.min(1, Math.pow(vFine.edge * 2.5, 0.62));
      const cellVar = (hash2D(vLarge.cellId, 5, 3.1) - 0.5) * 0.14;

      const scutePhase = (v * 34 + Math.sin(u * Math.PI * 2) * 0.25) % 1;
      const scuteCrease =
        smoothstep(0.0, 0.14, scutePhase) * smoothstep(1.0, 0.86, scutePhase);
      const scuteSlope = 0.45 + 0.55 * scutePhase;

      const foldNoise = fbm2D(u * 6.0, v * 10.0, 17.4, 3);
      const microNoise = fbm2D(u * 14.0, v * 14.0, 83.2, 2);

      let hVal =
        dorsalMask * (scaleDomeL * 0.82 + scaleDomeF * 0.18) +
        flankMask * (scaleDomeL * 0.46 + scaleDomeF * 0.44 + foldNoise * 0.1) +
        bellyMask * (scuteCrease * scuteSlope * 0.78 + scaleDomeF * 0.22);

      let r = cPrim.r;
      let g = cPrim.g;
      let b = cPrim.b;

      if (stage === 'blockout') {
        r = 165;
        g = 152;
        b = 140;
      } else {
        r = lerp(r, cSec.r * 0.86 + cPrim.r * 0.14, dorsalMask * 0.45);
        g = lerp(g, cSec.g * 0.86 + cPrim.g * 0.14, dorsalMask * 0.45);
        b = lerp(b, cSec.b * 0.86 + cPrim.b * 0.14, dorsalMask * 0.45);

        const pat = skin.pattern;
        if (pat === 'stripes') {
          const warp = (foldNoise - 0.5) * 0.18;
          const band = Math.sin(
            (v * 9.5 + warp * 5.0 + bellyDist * 0.9) * Math.PI * 2,
          );
          const stripeMask = smoothstep(0.28, 0.68, band) * (1 - bellyMask * 0.9);
          r = lerp(r, cSec.r, stripeMask * 0.85);
          g = lerp(g, cSec.g, stripeMask * 0.85);
          b = lerp(b, cSec.b, stripeMask * 0.85);
          const dorsalAccent = dorsalMask * smoothstep(0.4, 0.85, -band);
          r = lerp(r, cAcc.r, dorsalAccent * 0.45);
          g = lerp(g, cAcc.g, dorsalAccent * 0.45);
          b = lerp(b, cAcc.b, dorsalAccent * 0.45);
        } else if (pat === 'spots') {
          const spotN = fbm2D(u * 9.0, v * 11.0, 29.7, 2);
          const ring = smoothstep(0.56, 0.72, spotN) * (1 - bellyMask * 0.85);
          const core = smoothstep(0.7, 0.84, spotN) * (1 - bellyMask * 0.85);
          r = lerp(r, cSec.r, ring * 0.82);
          g = lerp(g, cSec.g, ring * 0.82);
          b = lerp(b, cSec.b, ring * 0.82);
          r = lerp(r, cAcc.r, core * 0.55);
          g = lerp(g, cAcc.g, core * 0.55);
          b = lerp(b, cAcc.b, core * 0.55);
        } else if (pat === 'ridge') {
          const spineStripe = smoothstep(0.18, 0.02, bellyDist);
          const flankBand = smoothstep(0.36, 0.16, bellyDist) * (1 - spineStripe);
          r = lerp(r, cAcc.r, spineStripe * 0.9);
          g = lerp(g, cAcc.g, spineStripe * 0.9);
          b = lerp(b, cAcc.b, spineStripe * 0.9);
          r = lerp(r, cSec.r, flankBand * 0.75);
          g = lerp(g, cSec.g, flankBand * 0.75);
          b = lerp(b, cSec.b, flankBand * 0.75);
        } else if (pat === 'mottled') {
          const patch = smoothstep(0.48, 0.72, foldNoise) * (1 - bellyMask * 0.75);
          r = lerp(r, cSec.r, patch * 0.72);
          g = lerp(g, cSec.g, patch * 0.72);
          b = lerp(b, cSec.b, patch * 0.72);
        }

        if (bellyMask > 0.01 && !isHero) {
          const scuteTone = 0.88 + scuteCrease * 0.15;
          r = lerp(r, cBelly.r * scuteTone, bellyMask * 0.92);
          g = lerp(g, cBelly.g * scuteTone, bellyMask * 0.92);
          b = lerp(b, cBelly.b * scuteTone, bellyMask * 0.92);
        } else if (bellyMask > 0.01 && isHero) {
          r = lerp(r, cBelly.r, bellyMask * 0.55);
          g = lerp(g, cBelly.g, bellyMask * 0.55);
          b = lerp(b, cBelly.b, bellyMask * 0.55);
        }

        if (isConstruct && !isHero) {
          r = lerp(r, 44, 0.58);
          g = lerp(g, 56, 0.58);
          b = lerp(b, 70, 0.58);
        }

        const creaseOcc = isHero
          ? 0.88 + hVal * 0.18
          : 0.68 + hVal * 0.38 + cellVar * 0.45;
        r *= creaseOcc;
        g *= creaseOcc;
        b *= creaseOcc;

        const ridgeLift = dorsalMask * smoothstep(0.62, 0.94, scaleDomeL) * 0.2;
        if (ridgeLift > 0.005) {
          r = lerp(r, cHi.r, ridgeLift);
          g = lerp(g, cHi.g, ridgeLift);
          b = lerp(b, cHi.b, ridgeLift);
        }

        if (weatherScale > 0.01) {
          if (dirtW > 0.02) {
            const dirtMask =
              smoothstep(0.45, 0.95, bellyDist) *
              smoothstep(0.32, 0.78, foldNoise) *
              dirtW *
              weatherScale;
            r = lerp(r, cDirt.r, dirtMask * 0.58);
            g = lerp(g, cDirt.g, dirtMask * 0.58);
            b = lerp(b, cDirt.b, dirtMask * 0.58);
          }
          if (mossW > 0.02) {
            const mossMask =
              dorsalMask *
              smoothstep(0.46, 0.82, foldNoise) *
              mossW *
              weatherScale;
            const mc = microNoise > 0.55 ? cMossHi : cMoss;
            r = lerp(r, mc.r, mossMask * 0.62);
            g = lerp(g, mc.g, mossMask * 0.62);
            b = lerp(b, mc.b, mossMask * 0.62);
          }
          if (eroW > 0.02) {
            const wearMask =
              dorsalMask *
              smoothstep(0.72, 0.96, scaleDomeL) *
              eroW *
              weatherScale;
            r = lerp(r, cWear.r, wearMask * 0.32);
            g = lerp(g, cWear.g, wearMask * 0.32);
            b = lerp(b, cWear.b, wearMask * 0.32);
          }
        }

        const deepCrease = smoothstep(0.3, 0.04, hVal) * 0.4;
        r = lerp(r, cDark.r, deepCrease);
        g = lerp(g, cDark.g, deepCrease);
        b = lerp(b, cDark.b, deepCrease);
      }

      const idx4 = (py * size + px) * 4;
      albedo[idx4] = clamp255(r);
      albedo[idx4 + 1] = clamp255(g);
      albedo[idx4 + 2] = clamp255(b);
      albedo[idx4 + 3] = 255;

      let roughVal =
        baseRough -
        (hVal - 0.5) * 0.3 +
        (1 - hVal) * 0.18 +
        bellyMask * 0.06;
      if (inWater) roughVal *= 0.48;
      roughVal = clamp(roughVal, 0.12, 0.95);
      const aoVal = clamp(0.46 + hVal * 0.54, 0.36, 1.0);

      // Packed ORM: R = Cavity AO, G = Roughness, B = Micro-Mask
      orm[idx4] = clamp255(aoVal * 255);
      orm[idx4 + 1] = clamp255(roughVal * 255);
      orm[idx4 + 2] = clamp255(clamp(hVal, 0, 1) * 255);
      orm[idx4 + 3] = 255;

      heightBuf[py * size + px] = clamp(hVal, 0, 1);
    }
  }

  // Sobel normal
  const normal = new Uint8ClampedArray(size * size * 4);
  const strength = isHero ? 2.5 : 4.1;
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
      normal[idx4] = clamp255((-dx * invLen * 0.5 + 0.5) * 255);
      normal[idx4 + 1] = clamp255((-dy * invLen * 0.5 + 0.5) * 255);
      normal[idx4 + 2] = clamp255((invLen * 0.5 + 0.5) * 255);
      normal[idx4 + 3] = 255;
    }
  }

  return { albedo, normal, orm };
}

function swapHydratedSkinMaps(
  entry: CachedSkinMaterial,
  albedoMap: THREE.Texture,
  normalMap: THREE.Texture,
  ormMap: THREE.Texture,
  size: number,
): void {
  if (entry.disposed) {
    albedoMap.dispose();
    normalMap.dispose();
    ormMap.dispose();
    return;
  }
  const prevAlbedo = entry.albedoMap;
  const prevNormal = entry.normalMap;
  const prevOrm = entry.ormMap;

  entry.albedoMap = albedoMap;
  entry.normalMap = normalMap;
  entry.ormMap = ormMap;
  entry.size = size;

  entry.material.map = albedoMap;
  entry.material.normalMap = normalMap;
  entry.material.clearcoatNormalMap = normalMap;
  entry.material.roughnessMap = ormMap;
  entry.material.aoMap = ormMap;
  entry.material.needsUpdate = true;

  prevAlbedo.dispose();
  prevNormal.dispose();
  prevOrm.dispose();
}

async function hydrateSkinMaterialAsync(
  cacheKey: string,
  entry: CachedSkinMaterial,
  skin: SkinPalette,
  size: number,
  biomeId: string,
  stage: string,
  dirtW: number,
  mossW: number,
  eroW: number,
  baseRough: number,
  inWater: boolean,
  maxAnisotropy: number,
  cDirt: RGB,
  cMoss: RGB,
  cMossHi: RGB,
  cWear: RGB,
): Promise<void> {
  const idbBaseKey = `v${TEXTURE_CACHE_SCHEMA_VERSION}::skin::${cacheKey}::s${size}`;
  const albedoKey = `${idbBaseKey}::albedo`;
  const normalKey = `${idbBaseKey}::normal`;
  const ormKey = `${idbBaseKey}::orm`;

  // 1. Check IndexedDB persistent binary texture cache first
  try {
    const [recA, recN, recO] = await Promise.all([
      idbTextureCache.get(albedoKey),
      idbTextureCache.get(normalKey),
      idbTextureCache.get(ormKey),
    ]);
    if (entry.disposed) return;

    if (recA && recN && recO) {
      const [decA, decN, decO] = await Promise.all([
        decodeCachedTextureRecord(recA),
        decodeCachedTextureRecord(recN),
        decodeCachedTextureRecord(recO),
      ]);
      if (entry.disposed) {
        decA?.bitmap?.close();
        decN?.bitmap?.close();
        decO?.bitmap?.close();
        return;
      }

      if (decA && decN?.rgba && decO?.rgba) {
        const albedoMap = decA.bitmap
          ? configureSkinTexture(
              new THREE.Texture(decA.bitmap),
              true,
              maxAnisotropy,
            )
          : decA.rgba
            ? buildDataTextureFromRgba(
                decA.rgba,
                decA.width,
                true,
                maxAnisotropy,
              )
            : null;
        if (albedoMap) {
          const normalMap = buildDataTextureFromRgba(
            decN.rgba,
            decN.width,
            false,
            maxAnisotropy,
          );
          const ormMap = buildDataTextureFromRgba(
            decO.rgba,
            decO.width,
            false,
            maxAnisotropy,
            true,
          );
          swapHydratedSkinMaps(entry, albedoMap, normalMap, ormMap, decA.width);
          return;
        }
      }
    }
  } catch {
    // Fall through to Worker bake
  }

  if (entry.disposed) return;

  // 2. Bake off-thread via Blob Web Worker pool (zero main-thread jank)
  const cPrim = hexToRgb(skin.primary);
  const cSec = hexToRgb(skin.secondary);
  const cAcc = hexToRgb(skin.accent);
  const cBelly = hexToRgb(skin.belly);
  const cDark = hexToRgb(skin.dark ?? '#1E1A18');
  const isHero = skin.packId === 'marvel_heroes';
  const isConstruct = biomeId === 'obsidian_construct';

  const req: SkinBakeRequest = {
    size,
    pattern: skin.pattern,
    primaryRgb: [cPrim.r, cPrim.g, cPrim.b],
    secondaryRgb: [cSec.r, cSec.g, cSec.b],
    accentRgb: [cAcc.r, cAcc.g, cAcc.b],
    bellyRgb: [cBelly.r, cBelly.g, cBelly.b],
    darkRgb: [cDark.r, cDark.g, cDark.b],
    dirtRgb: [cDirt.r, cDirt.g, cDirt.b],
    mossRgb: [cMoss.r, cMoss.g, cMoss.b],
    wearRgb: [cWear.r, cWear.g, cWear.b],
    dirtWeight: dirtW,
    mossWeight: mossW,
    erosionWeight: eroW,
    baseRoughness: baseRough,
    isConstruct,
    isHero,
    inWater,
    blockoutStage: stage === 'blockout',
  };

  let baked = await textureWorkerPool.bakeSkinTextures(req);
  if (entry.disposed) return;

  if (!baked) {
    const syncRes = bakeSkinSyncFallback(
      skin,
      size,
      biomeId,
      stage,
      dirtW,
      mossW,
      eroW,
      baseRough,
      inWater,
      cDirt,
      cMoss,
      cMossHi,
      cWear,
    );
    baked = { size, ...syncRes };
  }

  const albedoMap = buildDataTextureFromRgba(
    baked.albedo,
    baked.size,
    true,
    maxAnisotropy,
  );
  const normalMap = buildDataTextureFromRgba(
    baked.normal,
    baked.size,
    false,
    maxAnisotropy,
  );
  const ormMap = buildDataTextureFromRgba(
    baked.orm,
    baked.size,
    false,
    maxAnisotropy,
    true,
  );

  swapHydratedSkinMaps(entry, albedoMap, normalMap, ormMap, baked.size);

  // 3. Persist compressed WebP albedo + lossless linear normal/ORM to IndexedDB
  try {
    const [encA, encN, encO] = await Promise.all([
      encodeRgbaToCachePayload(baked.albedo, baked.size, baked.size, true),
      encodeRgbaToCachePayload(baked.normal, baked.size, baked.size, false),
      encodeRgbaToCachePayload(baked.orm, baked.size, baked.size, false),
    ]);
    await Promise.all([
      idbTextureCache.put(albedoKey, encA.payload, {
        category: 'skin',
        format: encA.format,
        width: baked.size,
        height: baked.size,
      }),
      idbTextureCache.put(normalKey, encN.payload, {
        category: 'skin',
        format: encN.format,
        width: baked.size,
        height: baked.size,
      }),
      idbTextureCache.put(ormKey, encO.payload, {
        category: 'skin',
        format: encO.format,
        width: baked.size,
        height: baked.size,
      }),
    ]);
  } catch {
    // Non-fatal persistence miss
  }
}

/**
 * Returns an immediately renderable ORM-packed Cinematic PBR skin material
 * (Albedo sRGB + Sobel Tangent Normal + Single Packed ORM [R=AO, G=Roughness, B=Mask]).
 * Hydrates full-detail maps asynchronously from IndexedDB or the Web Worker pool
 * with zero main-thread stalls.
 */
export function getSculptedSkinMaterial(
  skin: SkinPalette,
  smartCfg: SmartMaterialConfig | undefined,
  maxAnisotropy: number,
  inWater = false,
): THREE.Material {
  const inspect: ViewportInspectMode = smartCfg?.inspectMode ?? 'final';
  if (inspect === 'silhouette') return getInspectSilhouetteMaterial();
  if (inspect === 'clay_ao') return getInspectClayMaterial();
  if (inspect === 'biomech') return getInspectBioMechMaterial();

  const resolved = smartCfg ? resolveSmartMaterialLayers(smartCfg, inWater) : null;
  const stage = smartCfg?.pipelineStage ?? 'final';
  const biomeId = resolved?.profile.id ?? 'fern_valley';
  const dirtW = resolved ? resolved.dirtWeight : 0.22;
  const mossW = resolved ? resolved.mossWeight : 0.14;
  const eroW = resolved ? resolved.erosionWeight : 0.24;
  const rimStr = resolved ? resolved.rimLightStrength : 0.58;
  const targetSize = resolveSkinTexSize();

  const key = `${skin.id}::${biomeId}::${stage}::d${quantQ(dirtW)}::m${quantQ(mossW)}::e${quantQ(eroW)}::r${quantQ(rimStr)}::w${inWater ? 1 : 0}::sz${targetSize}`;
  const cached = skinMaterialPool.get(key);
  if (cached) {
    assetCacheTelemetry.memoryHits++;
    return cached.material;
  }

  const cPrim = hexToRgb(skin.primary);
  const cSec = hexToRgb(skin.secondary);
  const cBelly = hexToRgb(skin.belly);
  const cDirt = hexToRgb(resolved?.profile.dirtHex ?? '#524030');
  const cMoss = hexToRgb(resolved?.profile.mossHex ?? '#456D35');
  const cMossHi = hexToRgb(resolved?.profile.mossHighlightHex ?? '#7AA655');
  const cWear = hexToRgb(resolved?.profile.erosionEdgeHex ?? '#D8C7A5');

  const isHero = skin.packId === 'marvel_heroes';
  const isConstruct = biomeId === 'obsidian_construct';
  const baseRough =
    skin.roughnessOverride ??
    (inWater ? 0.22 : resolved ? resolved.roughness * 0.86 : 0.6);

  const starter = createStarterSkinTextures(
    cPrim,
    cSec,
    cBelly,
    baseRough,
    maxAnisotropy,
  );

  const metalness =
    skin.metalnessOverride ??
    (isConstruct ? 0.58 : resolved ? resolved.metalness : 0.05);
  const clearcoat =
    skin.clearcoatOverride ??
    (inWater ? 0.82 : isHero ? 0.44 : resolved ? resolved.clearcoat + 0.14 : 0.24);
  const baseIridescence = isHero ? 0.34 : inWater ? 0.42 : 0.16;
  const sheenTint = new THREE.Color(skin.highlight ?? skin.accent).lerp(
    new THREE.Color('#E8DEC8'),
    0.45,
  );

  const material = new THREE.MeshPhysicalMaterial({
    map: starter.albedoMap,
    normalMap: starter.normalMap,
    normalScale: new THREE.Vector2(isHero ? 0.78 : 1.12, isHero ? 0.78 : 1.12),
    roughnessMap: starter.ormMap,
    roughness: 1.0,
    aoMap: starter.ormMap,
    aoMapIntensity: 0.65,
    metalness,
    clearcoat: clamp(clearcoat, 0, 1),
    clearcoatRoughness: inWater ? 0.11 : 0.28,
    clearcoatNormalMap: starter.normalMap,
    clearcoatNormalScale: new THREE.Vector2(0.32, 0.32),
    sheen: isHero ? 0.22 : 0.36,
    sheenColor: sheenTint,
    sheenRoughness: 0.68,
    iridescence: baseIridescence,
    iridescenceIOR: 1.38,
    iridescenceThicknessRange: [130, 420],
    specularIntensity: 0.92,
    envMapIntensity: 1.15,
  });

  const sssHex = isHero ? skin.accent : '#FF9A54';
  applyDinoCinematicSkinShader(material, rimStr, isConstruct, sssHex);

  const entry: CachedSkinMaterial = {
    material,
    albedoMap: starter.albedoMap,
    normalMap: starter.normalMap,
    ormMap: starter.ormMap,
    size: 16,
    disposed: false,
  };
  skinMaterialPool.set(key, entry);

  // Non-blocking async hydration from IDB cache or off-thread Web Worker pool
  void hydrateSkinMaterialAsync(
    key,
    entry,
    skin,
    targetSize,
    biomeId,
    stage,
    dirtW,
    mossW,
    eroW,
    baseRough,
    inWater,
    maxAnisotropy,
    cDirt,
    cMoss,
    cMossHi,
    cWear,
  );

  return material;
}

// ============================================================================
// KERATIN BONE / HORN / CLAW / TOOTH PBR MATERIAL (WITH ROUGHNESS GRADIENT)
// ============================================================================

function disposeMaterialWithTextures(mat: THREE.MeshPhysicalMaterial): void {
  const seen = new Set<THREE.Texture>();
  const maybeDispose = (tex: THREE.Texture | null | undefined) => {
    if (tex && !seen.has(tex)) {
      seen.add(tex);
      tex.dispose();
    }
  };
  maybeDispose(mat.map);
  maybeDispose(mat.normalMap);
  maybeDispose(mat.roughnessMap);
  maybeDispose(mat.aoMap);
  maybeDispose(mat.emissiveMap);
  maybeDispose(mat.clearcoatNormalMap);
  const memUniforms = mat.userData.dinoMembraneUniforms as
    | DinoMembraneLiveUniforms
    | undefined;
  if (memUniforms?.uMembraneThicknessMap?.value) {
    maybeDispose(memUniforms.uMembraneThicknessMap.value);
  }
  mat.dispose();
}

const boneMaterialCache = new BoundedLruCache<string, THREE.MeshPhysicalMaterial>({
  maxEntries: 10,
  onEvict: (_k, mat) => disposeMaterialWithTextures(mat),
});

export function getSculptedBoneMaterial(
  boneHex: string,
  inspectMode: ViewportInspectMode = 'final',
  maxAnisotropy = 4,
): THREE.Material {
  if (inspectMode === 'silhouette') return getInspectSilhouetteMaterial();
  if (inspectMode === 'clay_ao') return getInspectClayMaterial();
  if (inspectMode === 'biomech') return getInspectBioMechMaterial();

  const size = resolveDetailTexSize();
  const key = `${boneHex.toLowerCase()}::s${size}`;
  const cached = boneMaterialCache.get(key);
  if (cached) {
    assetCacheTelemetry.memoryHits++;
    return cached;
  }

  const imgData = new Uint8Array(size * size * 4);
  const rImgData = new Uint8Array(size * size * 4);
  const heightBuf = new Float32Array(size * size);

  const base = hexToRgb(boneHex);
  const rootDark = {
    r: base.r * 0.4,
    g: base.g * 0.35,
    b: base.b * 0.3,
  };
  const tipLight = {
    r: Math.min(255, base.r * 1.14),
    g: Math.min(255, base.g * 1.12),
    b: Math.min(255, base.b * 1.07),
  };

  for (let py = 0; py < size; py++) {
    const v = py / size; // 0 = porous keratin root, 1 = polished ivory/enamel tip
    const rootGrad = smoothstep(0.0, 0.4, v);
    const ringBand = Math.sin(v * 28) * 0.5 + 0.5;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const flute = Math.sin(u * Math.PI * 2 * 14) * 0.5 + 0.5;
      const grain = fbm2D(u * 11, v * 6, 19.2, 2);
      const ridge = flute * 0.52 + ringBand * 0.26 + grain * 0.22;

      const r = lerp(rootDark.r, tipLight.r, rootGrad) * (0.85 + ridge * 0.24);
      const g = lerp(rootDark.g, tipLight.g, rootGrad) * (0.85 + ridge * 0.24);
      const b = lerp(rootDark.b, tipLight.b, rootGrad) * (0.85 + ridge * 0.24);

      const idx4 = (py * size + px) * 4;
      imgData[idx4] = clamp255(r);
      imgData[idx4 + 1] = clamp255(g);
      imgData[idx4 + 2] = clamp255(b);
      imgData[idx4 + 3] = 255;

      // Matte porous root (0.76) -> glossy polished enamel/keratin tip (0.18)
      const roughVal = clamp(lerp(0.76, 0.18, rootGrad) + (1 - ridge) * 0.12, 0.14, 0.88);
      const rv = clamp255(roughVal * 255);
      rImgData[idx4] = rv;
      rImgData[idx4 + 1] = rv;
      rImgData[idx4 + 2] = rv;
      rImgData[idx4 + 3] = 255;

      heightBuf[py * size + px] = clamp(ridge, 0, 1);
    }
  }

  const clampedAniso = clamp(maxAnisotropy, 1, 4);
  const map = new THREE.DataTexture(imgData, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = clampedAniso;
  map.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(rImgData, size, size, THREE.RGBAFormat);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = clampedAniso;
  roughnessMap.needsUpdate = true;

  const normalMap = buildSobelNormalTexture(
    heightBuf,
    size,
    2.4,
    clampedAniso,
    THREE.ClampToEdgeWrapping,
  );

  const mat = new THREE.MeshPhysicalMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.03,
    clearcoat: 0.58,
    clearcoatRoughness: 0.16,
    sheen: 0.14,
    sheenColor: new THREE.Color('#FFF5DF'),
    sheenRoughness: 0.72,
    ior: 1.54,
    envMapIntensity: 1.2,
  });

  boneMaterialCache.set(key, mat);
  return mat;
}

// ============================================================================
// LAYERED CORNEAL PREDATOR EYE MATERIAL (256x256 FIBROUS IRIS + GLASS COAT)
// ============================================================================

const eyeMaterialCache = new BoundedLruCache<string, THREE.MeshPhysicalMaterial>({
  maxEntries: 10,
  onEvict: (_k, mat) => disposeMaterialWithTextures(mat),
});

export function getSculptedEyeMaterial(
  eyeHex: string,
  inspectMode: ViewportInspectMode = 'final',
): THREE.Material {
  if (inspectMode === 'silhouette') return getInspectSilhouetteMaterial();
  if (inspectMode === 'clay_ao') return getInspectClayMaterial();

  const size = resolveDetailTexSize();
  const key = `${eyeHex.toLowerCase()}::s${size}`;
  const cached = eyeMaterialCache.get(key);
  if (cached) {
    assetCacheTelemetry.memoryHits++;
    return cached;
  }

  const irisRgb = hexToRgb(eyeHex);
  if (typeof document === 'undefined') {
    const fallbackTex = new THREE.DataTexture(
      new Uint8Array([irisRgb.r, irisRgb.g, irisRgb.b, 255]),
      1,
      1,
      THREE.RGBAFormat,
    );
    fallbackTex.colorSpace = THREE.SRGBColorSpace;
    fallbackTex.needsUpdate = true;
    const mat = new THREE.MeshPhysicalMaterial({
      map: fallbackTex,
      emissive: new THREE.Color(eyeHex),
      emissiveMap: fallbackTex,
      emissiveIntensity: 0.48,
      roughness: 0.04,
      metalness: 0.04,
      ior: 1.54,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    });
    eyeMaterialCache.set(key, mat);
    return mat;
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  // Deep vascular reptile sclera base
  ctx.fillStyle = '#120C0A';
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const irisR = size * 0.3;

  // Outer dark limbal ring shadow
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 1.07, 0, Math.PI * 2);
  ctx.fillStyle = '#070505';
  ctx.fill();

  // Multi-stop luminous radial iris
  const grad = ctx.createRadialGradient(cx, cy, irisR * 0.12, cx, cy, irisR);
  grad.addColorStop(
    0,
    `rgb(${clamp255(irisRgb.r * 1.38)},${clamp255(irisRgb.g * 1.32)},${clamp255(irisRgb.b * 1.12)})`,
  );
  grad.addColorStop(
    0.42,
    `rgb(${clamp255(irisRgb.r * 1.12)},${clamp255(irisRgb.g * 1.04)},${clamp255(irisRgb.b * 0.92)})`,
  );
  grad.addColorStop(0.76, eyeHex);
  grad.addColorStop(
    0.93,
    `rgb(${clamp255(irisRgb.r * 0.34)},${clamp255(irisRgb.g * 0.28)},${clamp255(irisRgb.b * 0.2)})`,
  );
  grad.addColorStop(1, '#080606');

  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Fine fibrous iris crypts & golden radial collarette threads
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const jitter = hash2D(i, 7, 13.7);
    ctx.strokeStyle =
      i % 3 === 0
        ? `rgba(${clamp255(irisRgb.r * 1.4)}, ${clamp255(irisRgb.g * 1.35)}, ${clamp255(irisRgb.b * 1.1)}, 0.34)`
        : 'rgba(18, 8, 4, 0.38)';
    ctx.lineWidth = i % 2 === 0 ? 1.5 : 0.9;
    ctx.beginPath();
    ctx.moveTo(
      cx + Math.cos(a) * irisR * (0.24 + jitter * 0.08),
      cy + Math.sin(a) * irisR * (0.24 + jitter * 0.08),
    );
    ctx.lineTo(
      cx + Math.cos(a + (jitter - 0.5) * 0.06) * irisR * 0.94,
      cy + Math.sin(a + (jitter - 0.5) * 0.06) * irisR * 0.94,
    );
    ctx.stroke();
  }

  // Glowing inner pupillary rim
  ctx.strokeStyle = `rgba(${clamp255(irisRgb.r * 1.45)},${clamp255(irisRgb.g * 1.4)},${clamp255(irisRgb.b * 1.2)},0.65)`;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.ellipse(cx, cy, irisR * 0.22, irisR * 0.81, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Sharp vertical predator slit pupil
  ctx.fillStyle = '#030204';
  ctx.beginPath();
  ctx.ellipse(cx, cy, irisR * 0.18, irisR * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp upper corneal catchlight + subtle lower caustic bounce
  ctx.fillStyle = 'rgba(255, 253, 245, 0.95)';
  ctx.beginPath();
  ctx.ellipse(
    cx - irisR * 0.28,
    cy - irisR * 0.3,
    irisR * 0.14,
    irisR * 0.1,
    -0.45,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 240, 200, 0.38)';
  ctx.beginPath();
  ctx.arc(cx + irisR * 0.26, cy + irisR * 0.34, irisR * 0.08, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  const mat = new THREE.MeshPhysicalMaterial({
    map: tex,
    emissive: new THREE.Color(eyeHex),
    emissiveMap: tex,
    emissiveIntensity: 0.48,
    roughness: 0.04,
    metalness: 0.04,
    ior: 1.54,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    specularIntensity: 1.0,
    envMapIntensity: 1.5,
  });
  mat.userData.baseEmissiveIntensity = 0.48;

  eyeMaterialCache.set(key, mat);
  return mat;
}

// ============================================================================
// VEINED BACKLIT TRANSLUCENT SAIL / WING / FIN MEMBRANE MATERIAL
// ============================================================================

const membraneMaterialCache = new BoundedLruCache<string, THREE.MeshPhysicalMaterial>({
  maxEntries: 10,
  onEvict: (_k, mat) => disposeMaterialWithTextures(mat),
});

export function getSculptedMembraneMaterial(
  skin: SkinPalette,
  inspectMode: ViewportInspectMode = 'final',
  inWater = false,
): THREE.Material {
  if (inspectMode === 'silhouette') return getInspectSilhouetteMaterial();
  if (inspectMode === 'clay_ao') return getInspectClayMaterial();
  if (inspectMode === 'biomech') return getInspectBioMechMaterial();

  const size = resolveDetailTexSize();
  const key = `${skin.id}::${inWater ? 1 : 0}::s${size}`;
  const cached = membraneMaterialCache.get(key);
  if (cached) {
    assetCacheTelemetry.memoryHits++;
    return cached;
  }

  const imgData = new Uint8Array(size * size * 4);
  const thickImgData = new Uint8Array(size * size * 4);
  const roughImgData = new Uint8Array(size * size * 4);
  const heightBuf = new Float32Array(size * size);

  const cBase = hexToRgb(skin.secondary);
  const cAcc = hexToRgb(skin.accent);
  const cPrim = hexToRgb(skin.primary);

  for (let py = 0; py < size; py++) {
    const v = py / size; // 0 = thick muscular base, 1 = thin glowing trailing edge
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const n = fbm2D(u * 9, v * 7, 44.1, 3);
      const fine = fbm2D(u * 22, v * 18, 91.5, 2);
      const band =
        smoothstep(0.28, 0.78, v) * (0.65 + 0.35 * Math.sin(u * Math.PI * 7));
      const rim = smoothstep(0.72, 0.98, v);

      // Major structural veins + fine branching capillaries
      const majorVein = smoothstep(
        0.15,
        0.025,
        Math.abs(Math.sin(u * Math.PI * 10 + n * 1.35)),
      );
      const fineVein = smoothstep(
        0.12,
        0.02,
        Math.abs(Math.sin((u * 18 + v * 6) * Math.PI + fine * 1.9)),
      );
      const vein = Math.min(1, majorVein + fineVein * 0.45);

      let r = lerp(cPrim.r, cBase.r, 0.52 + band * 0.36);
      let g = lerp(cPrim.g, cBase.g, 0.52 + band * 0.36);
      let b = lerp(cPrim.b, cBase.b, 0.52 + band * 0.36);

      r = lerp(r, cAcc.r, rim * 0.86 + band * 0.34);
      g = lerp(g, cAcc.g, rim * 0.86 + band * 0.34);
      b = lerp(b, cAcc.b, rim * 0.86 + band * 0.34);

      r = lerp(r, cBase.r * 0.48, vein * 0.46);
      g = lerp(g, cBase.g * 0.48, vein * 0.46);
      b = lerp(b, cBase.b * 0.48, vein * 0.46);

      const grain = 0.88 + n * 0.24;
      const idx4 = (py * size + px) * 4;
      imgData[idx4] = clamp255(r * grain);
      imgData[idx4 + 1] = clamp255(g * grain);
      imgData[idx4 + 2] = clamp255(b * grain);
      imgData[idx4 + 3] = 255;

      // Heightfield: raised blood vessels + taut leathery ripples
      heightBuf[py * size + px] = clamp(
        0.42 + majorVein * 0.36 + fineVein * 0.14 + (fine - 0.5) * 0.18,
        0,
        1,
      );

      // Translucency thickness mask: thicker near base & veins, translucent across panels
      const thinness = clamp(
        (0.24 + v * 0.76) * (1 - majorVein * 0.58) * (0.85 + n * 0.22),
        0.08,
        1.0,
      );
      const tv = clamp255(thinness * 255);
      thickImgData[idx4] = tv;
      thickImgData[idx4 + 1] = tv;
      thickImgData[idx4 + 2] = tv;
      thickImgData[idx4 + 3] = 255;

      const roughVal = clamp(
        (inWater ? 0.2 : 0.48) - majorVein * 0.1 + (1 - fine) * 0.12,
        0.14,
        0.85,
      );
      const rv = clamp255(roughVal * 255);
      roughImgData[idx4] = rv;
      roughImgData[idx4 + 1] = rv;
      roughImgData[idx4 + 2] = rv;
      roughImgData[idx4 + 3] = 255;
    }
  }

  const map = new THREE.DataTexture(imgData, size, size, THREE.RGBAFormat);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.needsUpdate = true;

  const thicknessMap = new THREE.DataTexture(thickImgData, size, size, THREE.RGBAFormat);
  thicknessMap.colorSpace = THREE.NoColorSpace;
  thicknessMap.wrapS = THREE.RepeatWrapping;
  thicknessMap.wrapT = THREE.ClampToEdgeWrapping;
  thicknessMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughImgData, size, size, THREE.RGBAFormat);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.needsUpdate = true;

  const normalMap = buildSobelNormalTexture(
    heightBuf,
    size,
    2.8,
    4,
    THREE.ClampToEdgeWrapping,
  );

  const glowColor = new THREE.Color(skin.accent).lerp(
    new THREE.Color('#FF9B4E'),
    0.45,
  );

  const mat = new THREE.MeshPhysicalMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.82, 0.82),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.03,
    clearcoat: inWater ? 0.72 : 0.24,
    clearcoatRoughness: inWater ? 0.14 : 0.32,
    sheen: 0.56,
    sheenColor: new THREE.Color(skin.accent).lerp(new THREE.Color('#FFF0D4'), 0.3),
    sheenRoughness: 0.54,
    iridescence: inWater ? 0.34 : 0.14,
    iridescenceIOR: 1.35,
    iridescenceThicknessRange: [150, 380],
    side: THREE.DoubleSide,
    envMapIntensity: 1.1,
  });

  applyDinoMembraneTranslucencyShader(mat, thicknessMap, `#${glowColor.getHexString()}`);

  membraneMaterialCache.set(key, mat);
  return mat;
}

// ============================================================================
// WET MOUTH / PALATE / TONGUE (WITH ORGANIC MUCOSA NORMAL & SALIVA COAT)
// ============================================================================

let sharedMouthMat: THREE.MeshPhysicalMaterial | null = null;
let sharedSilhouetteMat: THREE.MeshBasicMaterial | null = null;
let sharedClayMat: THREE.MeshStandardMaterial | null = null;
let sharedBioMechMat: THREE.MeshStandardMaterial | null = null;

export function getSculptedMouthMaterial(
  inspectMode: ViewportInspectMode = 'final',
): THREE.Material {
  if (inspectMode === 'silhouette') return getInspectSilhouetteMaterial();
  if (inspectMode === 'clay_ao') return getInspectClayMaterial();
  if (inspectMode === 'biomech') return getInspectBioMechMaterial();
  if (!sharedMouthMat) {
    const size = 128;
    const hBuf = new Float32Array(size * size);
    for (let py = 0; py < size; py++) {
      const v = py / size;
      for (let px = 0; px < size; px++) {
        const u = px / size;
        // Organic palatal ridges + fine tongue papillae
        const ridge = Math.sin(v * Math.PI * 16 + Math.sin(u * Math.PI * 4) * 0.5) * 0.5 + 0.5;
        const papillae = fbm2D(u * 20, v * 20, 71.2, 2);
        hBuf[py * size + px] = clamp(ridge * 0.45 + papillae * 0.55, 0, 1);
      }
    }
    const mucosaNormal = buildSobelNormalTexture(
      hBuf,
      size,
      2.2,
      2,
      THREE.RepeatWrapping,
    );

    sharedMouthMat = new THREE.MeshPhysicalMaterial({
      color: '#732229',
      normalMap: mucosaNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.22,
      metalness: 0.02,
      clearcoat: 0.94,
      clearcoatRoughness: 0.1,
      sheen: 0.24,
      sheenColor: new THREE.Color('#D96B78'),
      sheenRoughness: 0.5,
      ior: 1.42,
      envMapIntensity: 1.25,
    });
  }
  return sharedMouthMat;
}

function getInspectSilhouetteMaterial(): THREE.MeshBasicMaterial {
  if (!sharedSilhouetteMat) {
    sharedSilhouetteMat = new THREE.MeshBasicMaterial({ color: '#0A090C' });
  }
  return sharedSilhouetteMat;
}

function getInspectClayMaterial(): THREE.MeshStandardMaterial {
  if (!sharedClayMat) {
    sharedClayMat = new THREE.MeshStandardMaterial({
      color: '#BEB0A0',
      roughness: 0.84,
      metalness: 0.04,
    });
  }
  return sharedClayMat;
}

function getInspectBioMechMaterial(): THREE.MeshStandardMaterial {
  if (!sharedBioMechMat) {
    sharedBioMechMat = new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.4,
      metalness: 0.25,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
  }
  return sharedBioMechMat;
}

/**
 * Applies live PBR MaterialTuningParams & Key Light Direction directly to a
 * DinosaurRig's MeshPhysicalMaterials and custom shader uniforms in-place
 * with zero geometry rebuilds and zero shader recompilations.
 */
export function applyLiveMaterialTuningToRig(
  rig: DinosaurRig,
  tuning: MaterialTuningParams,
  inWater = false,
  keyLightDir?: THREE.Vector3,
): void {
  const seen = new Set<THREE.Material>();

  for (let i = 0; i < rig.proceduralBindings.length; i++) {
    const pb = rig.proceduralBindings[i];

    // Ensure uv2 exists on skin geometry so aoMap works cleanly
    if (pb.skinMesh) {
      const geo = pb.skinMesh.geometry;
      if (geo.attributes.uv && !geo.attributes.uv2) {
        geo.setAttribute('uv2', geo.attributes.uv);
      }
      const mat = pb.skinMesh.material;
      if (mat instanceof THREE.MeshPhysicalMaterial && !seen.has(mat)) {
        seen.add(mat);
        const baseNorm = (mat.userData.baseNormalScale as number | undefined) ?? 1.05;
        const normVal = clamp(baseNorm * tuning.normalDepth, 0.15, 2.4);
        mat.normalScale.set(normVal, normVal);
        mat.clearcoat = clamp(inWater ? Math.max(0.8, tuning.wetClearcoat) : tuning.wetClearcoat, 0, 1);
        mat.clearcoatRoughness = clamp(
          lerp(0.36, 0.08, mat.clearcoat),
          0.06,
          0.42,
        );
        mat.sheen = clamp(tuning.sheenStrength, 0, 1);
        mat.iridescence = clamp(tuning.iridescence, 0, 1);

        const uniforms = mat.userData.dinoSkinUniforms as
          | DinoSkinLiveUniforms
          | undefined;
        if (uniforms) {
          uniforms.uDinoRimStrength.value = clamp(tuning.rimIntensity, 0, 1.8);
          uniforms.uDinoSssStrength.value = clamp(tuning.subsurfaceStrength, 0, 1.8);
          uniforms.uDinoRoughBias.value = clamp(tuning.roughnessBias, -0.35, 0.35);
          if (keyLightDir) {
            uniforms.uDinoKeyLightDir.value.copy(keyLightDir).normalize();
          }
        }
      }
    }

    if (pb.membraneMesh) {
      const mat = pb.membraneMesh.material;
      if (mat instanceof THREE.MeshPhysicalMaterial && !seen.has(mat)) {
        seen.add(mat);
        const normVal = clamp(0.8 * tuning.normalDepth, 0.2, 1.8);
        mat.normalScale.set(normVal, normVal);
        mat.clearcoat = clamp(
          inWater ? Math.max(0.72, tuning.wetClearcoat) : tuning.wetClearcoat * 0.85,
          0,
          1,
        );
        mat.sheen = clamp(tuning.sheenStrength * 1.15 + 0.15, 0, 1);
        mat.iridescence = clamp(tuning.iridescence * 0.85, 0, 1);

        const uniforms = mat.userData.dinoMembraneUniforms as
          | DinoMembraneLiveUniforms
          | undefined;
        if (uniforms) {
          uniforms.uMembraneTranslucency.value = clamp(
            tuning.membraneTranslucency,
            0,
            1.8,
          );
          uniforms.uMembraneRimStrength.value = clamp(tuning.rimIntensity, 0, 1.8);
          if (keyLightDir) {
            uniforms.uMembraneKeyLightDir.value.copy(keyLightDir).normalize();
          }
        }
      }
    }

    if (pb.boneMesh) {
      const mat = pb.boneMesh.material;
      if (mat instanceof THREE.MeshPhysicalMaterial && !seen.has(mat)) {
        seen.add(mat);
        mat.clearcoat = clamp(0.42 + tuning.eyeGloss * 0.22, 0.2, 1.0);
        mat.normalScale.set(
          clamp(0.6 * tuning.normalDepth, 0.2, 1.4),
          clamp(0.6 * tuning.normalDepth, 0.2, 1.4),
        );
      }
    }

    if (pb.eyeMesh) {
      const mat = pb.eyeMesh.material;
      if (mat instanceof THREE.MeshPhysicalMaterial && !seen.has(mat)) {
        seen.add(mat);
        const baseEm = (mat.userData.baseEmissiveIntensity as number | undefined) ?? 0.48;
        mat.emissiveIntensity = clamp(baseEm * tuning.eyeGloss, 0.15, 1.1);
        mat.clearcoat = clamp(0.65 + tuning.eyeGloss * 0.35, 0.5, 1.0);
        mat.roughness = clamp(0.08 / Math.max(0.5, tuning.eyeGloss), 0.02, 0.14);
      }
    }

    if (pb.mouthMesh) {
      const mat = pb.mouthMesh.material;
      if (mat instanceof THREE.MeshPhysicalMaterial && !seen.has(mat)) {
        seen.add(mat);
        mat.clearcoat = clamp(0.6 + tuning.eyeGloss * 0.36, 0.4, 1.0);
        mat.clearcoatRoughness = clamp(0.14 / Math.max(0.5, tuning.eyeGloss), 0.05, 0.25);
      }
    }
  }
}

export function updateSculptedTexturesAnisotropy(anisotropy: number): void {
  const clamped = clamp(anisotropy, 1, 4);
  skinMaterialPool.forEach(({ albedoMap, normalMap, ormMap }) => {
    albedoMap.anisotropy = clamped;
    normalMap.anisotropy = clamped;
    ormMap.anisotropy = clamped;
    albedoMap.needsUpdate = true;
    normalMap.needsUpdate = true;
    ormMap.needsUpdate = true;
  });
}

export function getProceduralTextureVramBytes(): {
  fullResBytes: number;
  activeBytes: number;
  skinPoolCount: number;
} {
  const mipFactor = 1.333;
  let activeBytes = 0;
  let fullResBytes = 0;

  // Each ORM-packed skin uses 3 maps (Albedo + Normal + ORM) instead of 4 full 512px maps
  skinMaterialPool.forEach(({ size }) => {
    activeBytes += Math.round(size * size * 4 * 3 * mipFactor);
    fullResBytes += Math.round(512 * 512 * 4 * 4 * mipFactor);
  });

  const detailSz = resolveDetailTexSize();
  activeBytes += Math.round(
    boneMaterialCache.size * detailSz * detailSz * 4 * 3 * mipFactor,
  );
  fullResBytes += Math.round(
    boneMaterialCache.size * 256 * 256 * 4 * 3 * mipFactor,
  );

  activeBytes += Math.round(
    eyeMaterialCache.size * detailSz * detailSz * 4 * mipFactor,
  );
  fullResBytes += Math.round(
    eyeMaterialCache.size * 256 * 256 * 4 * mipFactor,
  );

  activeBytes += Math.round(
    membraneMaterialCache.size * detailSz * detailSz * 4 * 4 * mipFactor,
  );
  fullResBytes += Math.round(
    membraneMaterialCache.size * 256 * 256 * 4 * 4 * mipFactor,
  );

  return {
    fullResBytes,
    activeBytes,
    skinPoolCount: skinMaterialPool.size,
  };
}

export function disposeAllProceduralMaterialPools(): void {
  skinMaterialPool.clear();
  boneMaterialCache.clear();
  eyeMaterialCache.clear();
  membraneMaterialCache.clear();
}
