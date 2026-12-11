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
  // Regional soft-body deformation uniforms (updated per-rig in onBeforeRender)
  uSoftBreath: { value: number };
  uSoftBellyJiggle: { value: number };
  uSoftMuscleL: { value: number };
  uSoftMuscleR: { value: number };
  uSoftInertialLag: { value: THREE.Vector2 };
  uSoftTime: { value: number };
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
    uSoftBreath: { value: 0.0 },
    uSoftBellyJiggle: { value: 0.0 },
    uSoftMuscleL: { value: 0.0 },
    uSoftMuscleR: { value: 0.0 },
    uSoftInertialLag: { value: new THREE.Vector2(0, 0) },
    uSoftTime: { value: 0.0 },
  };

  material.userData.dinoSkinUniforms = uniforms;
  material.userData.baseRimStrength = baseRimStrength;
  material.userData.baseNormalScale = material.normalScale.x;
  material.userData.baseClearcoat = material.clearcoat;
  material.userData.baseClearcoatRoughness = material.clearcoatRoughness;
  material.userData.baseSheen = material.sheen;
  material.userData.baseIridescence = material.iridescence;

  material.customProgramCacheKey = () => 'sculpted_dino_storybook_pbr_v5';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uDinoRimStrength = uniforms.uDinoRimStrength;
    shader.uniforms.uDinoSssStrength = uniforms.uDinoSssStrength;
    shader.uniforms.uDinoKeyLightDir = uniforms.uDinoKeyLightDir;
    shader.uniforms.uDinoRimColor = uniforms.uDinoRimColor;
    shader.uniforms.uDinoSssColor = uniforms.uDinoSssColor;
    shader.uniforms.uDinoRoughBias = uniforms.uDinoRoughBias;
    shader.uniforms.uSoftBreath = uniforms.uSoftBreath;
    shader.uniforms.uSoftBellyJiggle = uniforms.uSoftBellyJiggle;
    shader.uniforms.uSoftMuscleL = uniforms.uSoftMuscleL;
    shader.uniforms.uSoftMuscleR = uniforms.uSoftMuscleR;
    shader.uniforms.uSoftInertialLag = uniforms.uSoftInertialLag;
    shader.uniforms.uSoftTime = uniforms.uSoftTime;

    shader.vertexShader =
      `attribute vec4 aSoftRegion;\nattribute float aCavityAo;\nuniform vec3 uDinoKeyLightDir;\nuniform float uSoftBreath;\nuniform float uSoftBellyJiggle;\nuniform float uSoftMuscleL;\nuniform float uSoftMuscleR;\nuniform vec2 uSoftInertialLag;\nuniform float uSoftTime;\nvarying vec3 vDinoKeyDirView;\nvarying float vCavityAo;\n` +
      shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <beginnormal_vertex>',
      `
      #include <beginnormal_vertex>
      {
        float sideSelN = position.x >= 0.0 ? uSoftMuscleL : uSoftMuscleR;
        float musclePulse = aSoftRegion.z * sideSelN * 0.24 + aSoftRegion.y * uSoftBreath * 0.16;
        float ribGrad = cos( position.z * 5.0 ) * ( aSoftRegion.y + aSoftRegion.x * 0.6 ) * 0.12;
        objectNormal.z += musclePulse * sign( objectNormal.z + 0.001 ) + ribGrad;
        objectNormal.y += ( aSoftRegion.x * uSoftBellyJiggle * 0.16 ) - musclePulse * 0.2;
        objectNormal = normalize( objectNormal );
      }
      `,
    );
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      vCavityAo = clamp( aCavityAo, 0.25, 1.15 );
      vDinoKeyDirView = normalize( ( viewMatrix * vec4( uDinoKeyLightDir, 0.0 ) ).xyz );
      {
        vec3 sNorm = normalize( objectNormal );
        // 1. Ventral belly & flank soft-body spring bounce (volume-preserving)
        float bellyW = aSoftRegion.x;
        transformed.y += bellyW * uSoftBellyJiggle * 0.085;
        transformed += sNorm * ( bellyW * -uSoftBellyJiggle * 0.048 );
        // 2. Throat/dewlap & ribcage breathing expansion
        float breathW = aSoftRegion.y;
        transformed += sNorm * ( breathW * uSoftBreath * 0.055 );
        // 3. Left/Right caudofemoral thigh & deltoid muscle flex on stride push-off
        float sideSel = position.x >= 0.0 ? uSoftMuscleL : uSoftMuscleR;
        float muscleW = aSoftRegion.z;
        transformed += sNorm * ( muscleW * sideSel * 0.068 );
        // 4. Secondary soft-tissue harmonic ripple & inertial lag (jowls, dewlap, tail underside)
        float lagW = aSoftRegion.w;
        float microRipple = sin( uSoftTime * 4.5 + position.z * 3.2 ) * 0.008;
        transformed.x += lagW * ( uSoftInertialLag.x * 0.065 + microRipple * 0.35 );
        transformed.y += lagW * ( uSoftInertialLag.y * 0.055 + microRipple * 0.45 );
      }
      `,
    );

    shader.fragmentShader =
      `uniform float uDinoRimStrength;\nuniform float uDinoSssStrength;\nuniform vec3 uDinoRimColor;\nuniform vec3 uDinoSssColor;\nuniform float uDinoRoughBias;\nvarying vec3 vDinoKeyDirView;\nvarying float vCavityAo;\n` +
      shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      diffuseColor.rgb *= mix( 0.78, 1.06, clamp( vCavityAo, 0.0, 1.0 ) );
      `,
    );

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
          float dFresnel = pow( 1.0 - dNdotV, 2.5 );
          float dUpBias = clamp( dNorm.y * 0.42 + 0.66, 0.25, 1.0 );
          float dBackMask = clamp( -dNdotL * 0.35 + 0.72, 0.35, 1.0 );
          vec3 dRimTint = mix( diffuseColor.rgb * 1.32 + vec3( 0.1, 0.09, 0.07 ), uDinoRimColor, 0.54 );
          outgoingLight += dRimTint * dFresnel * dUpBias * dBackMask * uDinoRimStrength * 0.48;
        }

        // Warm organic wrap Subsurface Scattering around the terminator
        if ( uDinoSssStrength > 0.005 ) {
          float dWrapBand = smoothstep( -0.35, 0.42, dNdotL ) * smoothstep( 0.85, 0.05, dNdotL );
          float dGraze = smoothstep( 0.12, 0.85, 1.0 - dNdotV );
          float dSss = ( dWrapBand * 0.68 + dGraze * 0.32 ) * 0.18 * uDinoSssStrength;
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
      ? 256
      : activeTextureTier === 'balanced'
        ? 256
        : 128;
  const scaled = Math.round(256 * Math.min(1, activeTextureScale * 1.25));
  const clamped = Math.max(64, Math.min(tierMax, scaled));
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

function samplePolkaSpotDist(u: number, v: number, grid: number): number {
  const gx = u * grid;
  const gy = v * grid;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  let best = 999.0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = (ix + dx + grid) % grid;
      const cy = (iy + dy + grid) % grid;
      const jx = 0.25 + hash2D(cx, cy, 41.2) * 0.5;
      const jy = 0.25 + hash2D(cx, cy, 97.5) * 0.5;
      const ddx = gx - (ix + dx + jx);
      const ddy = gy - (iy + dy + jy);
      const d = Math.hypot(ddx, ddy);
      if (d < best) best = d;
    }
  }
  return best;
}

function bakeSkinSyncFallback(
  skin: SkinPalette,
  size: number,
  biomeId: string,
  stage: string,
  _dirtW: number,
  _mossW: number,
  _eroW: number,
  baseRough: number,
  inWater: boolean,
  _cDirt: RGB,
  _cMoss: RGB,
  _cMossHi: RGB,
  _cWear: RGB,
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
  const isHero = skin.packId === 'marvel_heroes';
  const isConstruct = biomeId === 'obsidian_construct';

  for (let py = 0; py < size; py++) {
    const v = py / size;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const dorsalDist = Math.abs(u - 0.5) * 2;
      const bellyMask = smoothstep(0.56, 0.18, dorsalDist);
      const dorsalMask = smoothstep(0.66, 0.95, dorsalDist);

      const warpN = fbm2D(u * 3.5, v * 3.5, 13.4, 2);
      const bellyBand = Math.sin(v * Math.PI * 22) * 0.5 + 0.5;

      let r = lerp(cPrim.r, cSec.r, dorsalMask * 0.24 + (warpN - 0.5) * 0.12);
      let g = lerp(cPrim.g, cSec.g, dorsalMask * 0.24 + (warpN - 0.5) * 0.12);
      let b = lerp(cPrim.b, cSec.b, dorsalMask * 0.24 + (warpN - 0.5) * 0.12);

      let patternMask = 0;
      let accentMask = 0;
      if (stage !== 'blockout') {
        const pat = skin.pattern;
        if (pat === 'stripes') {
          const band = Math.sin((v * 7.5 + (warpN - 0.5) * 0.45) * Math.PI * 2);
          patternMask = smoothstep(0.22, 0.56, band) * (1 - bellyMask * 0.9);
          accentMask = smoothstep(0.72, 0.94, band) * dorsalMask;
        } else if (pat === 'spots') {
          const spotDist = samplePolkaSpotDist(u, v, 7);
          patternMask = smoothstep(0.28, 0.16, spotDist) * (1 - bellyMask * 0.88);
          accentMask = smoothstep(0.14, 0.06, spotDist) * (1 - bellyMask * 0.88);
        } else if (pat === 'ridge') {
          const flankStripe =
            smoothstep(0.52, 0.72, dorsalDist) *
            (1 - smoothstep(0.78, 0.94, dorsalDist));
          patternMask = flankStripe * 0.85;
          accentMask = smoothstep(0.74, 0.94, dorsalDist);
        } else if (pat === 'web_grid') {
          const wx = Math.abs(((u * 14 + (warpN - 0.5) * 0.06) % 1) - 0.5);
          const wy = Math.abs(((v * 14 + (warpN - 0.5) * 0.06) % 1) - 0.5);
          const web = smoothstep(0.06, 0.015, Math.min(wx, wy));
          patternMask = web * 0.88;
          accentMask = smoothstep(0.86, 0.98, dorsalDist) * 0.65;
        } else if (pat === 'arc_armor') {
          const pxTile = Math.abs(((u * 6) % 1) - 0.5);
          const pyTile = Math.abs(((v * 8) % 1) - 0.5);
          const seam = smoothstep(0.045, 0.012, Math.min(pxTile, pyTile));
          patternMask = seam * 0.82 + smoothstep(0.45, 0.7, dorsalDist) * 0.35;
          accentMask = smoothstep(0.85, 0.97, dorsalDist) * 0.8;
        } else if (pat === 'symbiote_veins' || pat === 'gamma_surge') {
          const veinField = Math.abs(fbm2D(u * 9, v * 9, 77.7, 2) - 0.5);
          const vein = smoothstep(0.065, 0.015, veinField);
          patternMask = vein * 0.65;
          accentMask = vein * (0.45 + dorsalMask * 0.55);
        } else if (pat === 'vibranium_weave' || pat === 'star_shield') {
          const diag =
            Math.sin((u + v) * Math.PI * 20) * Math.sin((u - v) * Math.PI * 20);
          patternMask = smoothstep(0.2, 0.75, diag) * 0.55;
          accentMask = smoothstep(0.8, 0.95, dorsalDist) * 0.7;
        } else {
          patternMask = smoothstep(0.46, 0.72, warpN) * (1 - bellyMask * 0.8);
          accentMask = dorsalMask * 0.45;
        }

        r = lerp(r, cSec.r, patternMask * 0.86);
        g = lerp(g, cSec.g, patternMask * 0.86);
        b = lerp(b, cSec.b, patternMask * 0.86);
        r = lerp(r, cAcc.r, accentMask * 0.88);
        g = lerp(g, cAcc.g, accentMask * 0.88);
        b = lerp(b, cAcc.b, accentMask * 0.88);
      } else {
        r = 165;
        g = 152;
        b = 140;
      }

      const bellyTone = 0.96 + bellyBand * 0.06;
      r = lerp(r, clamp255(cBelly.r * bellyTone), bellyMask * 0.94);
      g = lerp(g, clamp255(cBelly.g * bellyTone), bellyMask * 0.94);
      b = lerp(b, clamp255(cBelly.b * bellyTone), bellyMask * 0.94);

      const softShade = 0.97 + dorsalMask * 0.05 + (warpN - 0.5) * 0.04;
      r *= softShade;
      g *= softShade;
      b *= softShade;

      if (inWater) {
        r *= 0.92;
        g *= 0.94;
        b *= 0.96;
      }

      const idx4 = (py * size + px) * 4;
      albedo[idx4] = clamp255(r);
      albedo[idx4 + 1] = clamp255(g);
      albedo[idx4 + 2] = clamp255(b);
      albedo[idx4 + 3] = 255;

      const hVal = clamp(
        0.55 + (warpN - 0.5) * 0.18 + patternMask * 0.08 + bellyMask * bellyBand * 0.06,
        0,
        1,
      );
      heightBuf[py * size + px] = hVal;

      const aoVal = clamp(0.84 + hVal * 0.16, 0.82, 1.0);
      const roughVal = clamp(
        baseRough * 0.85 - dorsalMask * 0.05 - (inWater ? 0.28 : 0),
        inWater ? 0.16 : 0.36,
        0.74,
      );
      orm[idx4] = clamp255(aoVal * 255);
      orm[idx4 + 1] = clamp255(roughVal * 255);
      orm[idx4 + 2] = clamp255((isConstruct ? 0.65 : isHero ? 0.35 : 0.06) * 255);
      orm[idx4 + 3] = 255;
    }
  }

  // Soft storybook Sobel normal
  const normal = new Uint8ClampedArray(size * size * 4);
  const strength = isHero ? 0.65 : 0.85;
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
    (inWater ? 0.22 : resolved ? resolved.roughness * 0.8 : 0.52);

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
    (inWater ? 0.78 : isHero ? 0.44 : resolved ? resolved.clearcoat + 0.12 : 0.24);
  const baseIridescence = isHero ? 0.34 : inWater ? 0.42 : 0.16;
  const sheenTint = new THREE.Color(skin.highlight ?? skin.accent).lerp(
    new THREE.Color('#FFF4DE'),
    0.45,
  );

  const material = new THREE.MeshPhysicalMaterial({
    map: starter.albedoMap,
    normalMap: starter.normalMap,
    normalScale: new THREE.Vector2(isHero ? 0.32 : 0.38, isHero ? 0.32 : 0.38),
    roughnessMap: starter.ormMap,
    roughness: 1.0,
    aoMap: starter.ormMap,
    aoMapIntensity: 0.26,
    metalness,
    clearcoat: clamp(clearcoat, 0, 1),
    clearcoatRoughness: inWater ? 0.12 : 0.26,
    clearcoatNormalMap: starter.normalMap,
    clearcoatNormalScale: new THREE.Vector2(0.14, 0.14),
    sheen: isHero ? 0.26 : 0.44,
    sheenColor: sheenTint,
    sheenRoughness: 0.62,
    iridescence: baseIridescence,
    iridescenceIOR: 1.38,
    iridescenceThicknessRange: [130, 420],
    specularIntensity: 0.9,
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
    const v = py / size; // 0 = warm keratin root, 1 = glossy creamy ivory tip
    const rootGrad = smoothstep(0.0, 0.45, v);
    const ringBand = Math.sin(v * 18) * 0.5 + 0.5;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const flute = Math.sin(u * Math.PI * 2 * 10) * 0.5 + 0.5;
      const ridge = flute * 0.55 + ringBand * 0.45;

      const r = lerp(rootDark.r, tipLight.r, rootGrad) * (0.93 + ridge * 0.12);
      const g = lerp(rootDark.g, tipLight.g, rootGrad) * (0.93 + ridge * 0.12);
      const b = lerp(rootDark.b, tipLight.b, rootGrad) * (0.93 + ridge * 0.12);

      const idx4 = (py * size + px) * 4;
      imgData[idx4] = clamp255(r);
      imgData[idx4 + 1] = clamp255(g);
      imgData[idx4 + 2] = clamp255(b);
      imgData[idx4 + 3] = 255;

      const roughVal = clamp(lerp(0.62, 0.2, rootGrad) + (1 - ridge) * 0.08, 0.18, 0.72);
      const rv = clamp255(roughVal * 255);
      rImgData[idx4] = rv;
      rImgData[idx4 + 1] = rv;
      rImgData[idx4 + 2] = rv;
      rImgData[idx4 + 3] = 255;

      heightBuf[py * size + px] = clamp(0.4 + ridge * 0.35, 0, 1);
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
    0.9,
    clampedAniso,
    THREE.ClampToEdgeWrapping,
  );

  const mat = new THREE.MeshPhysicalMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.25, 0.25),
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
  // Warm friendly creamy-white sclera (with subtle soft upper shading)
  const scleraGrad = ctx.createLinearGradient(0, 0, 0, size);
  scleraGrad.addColorStop(0, '#E8E3D8');
  scleraGrad.addColorStop(0.28, '#FAF7F0');
  scleraGrad.addColorStop(1, '#FFFDF9');
  ctx.fillStyle = scleraGrad;
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const irisR = size * 0.36;

  // Soft outer iris ring
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 1.05, 0, Math.PI * 2);
  ctx.fillStyle = `rgb(${clamp255(irisRgb.r * 0.45)},${clamp255(irisRgb.g * 0.42)},${clamp255(irisRgb.b * 0.38)})`;
  ctx.fill();

  // Luminous radial storybook iris
  const grad = ctx.createRadialGradient(cx, cy, irisR * 0.14, cx, cy, irisR);
  grad.addColorStop(
    0,
    `rgb(${clamp255(irisRgb.r * 1.42)},${clamp255(irisRgb.g * 1.38)},${clamp255(irisRgb.b * 1.18)})`,
  );
  grad.addColorStop(0.55, eyeHex);
  grad.addColorStop(
    0.9,
    `rgb(${clamp255(irisRgb.r * 0.62)},${clamp255(irisRgb.g * 0.56)},${clamp255(irisRgb.b * 0.48)})`,
  );
  grad.addColorStop(
    1,
    `rgb(${clamp255(irisRgb.r * 0.38)},${clamp255(irisRgb.g * 0.34)},${clamp255(irisRgb.b * 0.28)})`,
  );

  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Cute glossy round cartoon pupil
  ctx.fillStyle = '#12101A';
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.52, 0, Math.PI * 2);
  ctx.fill();

  // Twin bright playful eye sparkles
  ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
  ctx.beginPath();
  ctx.ellipse(
    cx - irisR * 0.3,
    cy - irisR * 0.32,
    irisR * 0.22,
    irisR * 0.16,
    -0.45,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(cx + irisR * 0.26, cy + irisR * 0.3, irisR * 0.1, 0, Math.PI * 2);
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
    1.1,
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
    normalScale: new THREE.Vector2(0.34, 0.34),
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
let sharedUvCheckerMat: THREE.MeshStandardMaterial | null = null;
let sharedSoftHeatmapMat: THREE.ShaderMaterial | null = null;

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
 * Diagnostic UV Checker Material for Mesh Inspector:
 * - 8x8 macro tiles + 32x32 micro grid
 * - Magenta dorsal spine stripe at u ≈ 0 / 1, Cyan ventral belly stripe at u ≈ 0.5
 * - Directional chevron arrows along +V to verify continuous head-to-tail UV flow
 */
export function getUvCheckerMaterial(): THREE.MeshStandardMaterial {
  if (sharedUvCheckerMat) return sharedUvCheckerMat;

  let tex: THREE.Texture;
  if (typeof document === 'undefined') {
    const data = new Uint8Array([220, 220, 220, 255]);
    const dt = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    dt.colorSpace = THREE.SRGBColorSpace;
    dt.needsUpdate = true;
    tex = dt;
  } else {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    const cells = 8;
    const cellPx = size / cells;
    for (let cy = 0; cy < cells; cy++) {
      for (let cx = 0; cx < cells; cx++) {
        const even = (cx + cy) % 2 === 0;
        ctx.fillStyle = even ? '#e2e8f0' : '#334155';
        ctx.fillRect(cx * cellPx, cy * cellPx, cellPx, cellPx);

        // Micro 2x2 sub-grid inside each tile
        const sub = cellPx * 0.5;
        ctx.fillStyle = even ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.1)';
        ctx.fillRect(cx * cellPx, cy * cellPx, sub, sub);
        ctx.fillRect(cx * cellPx + sub, cy * cellPx + sub, sub, sub);

        // Tile coordinate + direction arrow
        ctx.fillStyle = even ? '#0f172a' : '#f8fafc';
        ctx.font = 'bold 14px monospace';
        ctx.fillText(`${cx},${cy}`, cx * cellPx + 6, cy * cellPx + 18);
      }
    }

    // Dorsal spine seam marker at u=0 / u=1 (Magenta)
    ctx.fillStyle = 'rgba(244, 63, 94, 0.85)';
    ctx.fillRect(0, 0, 10, size);
    ctx.fillRect(size - 10, 0, 10, size);

    // Ventral belly center marker at u=0.5 (Cyan)
    ctx.fillStyle = 'rgba(34, 211, 238, 0.85)';
    ctx.fillRect(size * 0.5 - 6, 0, 12, size);

    const ct = new THREE.CanvasTexture(canvas);
    ct.colorSpace = THREE.SRGBColorSpace;
    ct.wrapS = THREE.RepeatWrapping;
    ct.wrapT = THREE.RepeatWrapping;
    ct.anisotropy = 4;
    tex = ct;
  }

  sharedUvCheckerMat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.62,
    metalness: 0.04,
  });
  return sharedUvCheckerMat;
}

/**
 * Diagnostic Regional Soft-Body Heatmap Material (supports GPU Skinning):
 * - Emerald = Belly & Flank Jiggle (aSoftRegion.x)
 * - Cyan    = Throat & Ribcage Breathing (aSoftRegion.y)
 * - Amber   = Thigh & Shoulder Muscle Flex (aSoftRegion.z)
 * - Rose    = Secondary Soft Tissue & Inertial Lag (aSoftRegion.w)
 * - Slate   = Rigid Skull / Spine / Horn Zone
 */
export function getSoftBodyHeatmapMaterial(): THREE.ShaderMaterial {
  if (sharedSoftHeatmapMat) return sharedSoftHeatmapMat;
  sharedSoftHeatmapMat = new THREE.ShaderMaterial({
    vertexShader: `
      attribute vec4 aSoftRegion;
      varying vec4 vSoftRegion;
      varying vec3 vNormalView;
      #include <skinning_pars_vertex>
      void main() {
        vSoftRegion = aSoftRegion;
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        vNormalView = normalize( normalMatrix * objectNormal );
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
      }
    `,
    fragmentShader: `
      varying vec4 vSoftRegion;
      varying vec3 vNormalView;
      void main() {
        vec3 baseSlate = vec3( 0.14, 0.17, 0.22 );
        vec3 bellyCol  = vec3( 0.16, 0.84, 0.52 );
        vec3 breathCol = vec3( 0.18, 0.78, 0.96 );
        vec3 muscleCol = vec3( 0.96, 0.68, 0.14 );
        vec3 lagCol    = vec3( 0.96, 0.28, 0.52 );

        vec3 col = baseSlate;
        col = mix( col, bellyCol,  clamp( vSoftRegion.x, 0.0, 1.0 ) );
        col = mix( col, breathCol, clamp( vSoftRegion.y, 0.0, 1.0 ) * 0.85 );
        col = mix( col, muscleCol, clamp( vSoftRegion.z, 0.0, 1.0 ) );
        col = mix( col, lagCol,    clamp( vSoftRegion.w, 0.0, 1.0 ) * 0.85 );

        float ndl = clamp( dot( normalize( vNormalView ), normalize( vec3( 0.4, 0.75, 0.55 ) ) ), 0.18, 1.0 );
        gl_FragColor = vec4( col * ndl, 1.0 );
      }
    `,
  });
  return sharedSoftHeatmapMat;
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
      if (!geo.attributes.aSoftRegion) {
        const count = geo.attributes.position.count;
        geo.setAttribute(
          'aSoftRegion',
          new THREE.BufferAttribute(new Float32Array(count * 4), 4),
        );
      }
      if (!geo.attributes.aCavityAo) {
        const count = geo.attributes.position.count;
        const aoArr = new Float32Array(count);
        aoArr.fill(1.0);
        geo.setAttribute('aCavityAo', new THREE.BufferAttribute(aoArr, 1));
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
