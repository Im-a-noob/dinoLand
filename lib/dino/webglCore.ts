import * as THREE from 'three';
import type { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import type { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import {
  createDefaultDepthOfFieldConfig,
  DepthOfFieldConfig,
  QualityTier,
  TextureOptimizationMetrics,
  TextureScale,
} from './types';
import { updateSpriteStackAnisotropy } from './spriteStack';
import {
  getProceduralTextureVramBytes,
  setProceduralTextureQuality,
  setSculptedPartCacheTier,
  updateSculptedTexturesAnisotropy,
} from './dinoModel';
import { createPrehistoricSkyEnvironment } from './studio/hdrEnvironments';
import { LAGOON_CENTER, RIDGE_CENTER } from './terrain';

interface WebGL2TimerQueryExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

interface ChromePerformanceMemory {
  usedJSHeapSize: number;
  totalJSHeapSize: number;
  jsHeapSizeLimit: number;
}

export interface WebGLCapabilitiesReport {
  webglVersion: string;
  isSoftwareGl: boolean;
  gpuRenderer: string;
  maxAnisotropy: number;
  maxTextureSize: number;
  hasGpuTimerQuery: boolean;
}

export interface EntityCullResult {
  visible: boolean;
  lod: 'high' | 'low';
  castShadow: boolean;
}

const _projScreenMatrix = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _cullSphere = new THREE.Sphere();

/**
 * Canonical golden-afternoon sun offset (~37.5° elevation) shared across
 * WebGLRenderCore shadows, sky dome, PMREM IBL, foliage SSS, and water glints.
 */
export const WORLD_SUN_OFFSET = new THREE.Vector3(58, 52, 34);
export const WORLD_SUN_DIRECTION = WORLD_SUN_OFFSET.clone().normalize();
const WORLD_SUN_DISTANCE = WORLD_SUN_OFFSET.length();

// Pre-computed orthonormal light-space basis for texel-snapped shadow stabilization
const _sunUpWorld = new THREE.Vector3(0, 1, 0);
const _sunRight = new THREE.Vector3()
  .crossVectors(_sunUpWorld, WORLD_SUN_DIRECTION)
  .normalize();
const _sunUp = new THREE.Vector3()
  .crossVectors(WORLD_SUN_DIRECTION, _sunRight)
  .normalize();
const _snappedFocus = new THREE.Vector3();

// Biome atmosphere color targets (bright kid-friendly storybook palette)
const _baseFogColor = new THREE.Color('#CBEBF7');
const _coastFogColor = new THREE.Color('#C4F0F7');
const _ridgeFogColor = new THREE.Color('#D4C6BA');
const _baseZenithColor = new THREE.Color('#2589E6');
const _coastZenithColor = new THREE.Color('#1E96E8');
const _ridgeZenithColor = new THREE.Color('#426B9E');
const _baseHorizonColor = new THREE.Color('#D6F3FF');
const _coastHorizonColor = new THREE.Color('#D2F7FA');
const _ridgeHorizonColor = new THREE.Color('#E8D3BE');
const _baseSunColor = new THREE.Color('#FFF0CC');
const _ridgeSunColor = new THREE.Color('#FFE0B8');
const _baseHemiSky = new THREE.Color('#BEE6FF');
const _ridgeHemiSky = new THREE.Color('#D6E0EB');
const _baseHemiGround = new THREE.Color('#699C58');
const _ridgeHemiGround = new THREE.Color('#756654');

const _targetFog = new THREE.Color();
const _targetZenith = new THREE.Color();
const _targetHorizon = new THREE.Color();
const _targetSunCol = new THREE.Color();
const _targetHemiSky = new THREE.Color();
const _targetHemiGround = new THREE.Color();

const _dawnFogColor = new THREE.Color('#E8BFB2');
const _dawnZenithColor = new THREE.Color('#47629E');
const _dawnHorizonColor = new THREE.Color('#F5C6A5');
const _dawnSunColor = new THREE.Color('#FFC692');
const _dawnHemiSky = new THREE.Color('#E8B8A8');

const _duskFogColor = new THREE.Color('#DF9D85');
const _duskZenithColor = new THREE.Color('#344178');
const _duskHorizonColor = new THREE.Color('#F49E72');
const _duskSunColor = new THREE.Color('#FFA26B');
const _duskHemiSky = new THREE.Color('#C88884');

const _nightFogColor = new THREE.Color('#132238');
const _nightZenithColor = new THREE.Color('#091326');
const _nightHorizonColor = new THREE.Color('#1B3252');
const _nightMoonColor = new THREE.Color('#A8CCFA');
const _nightHemiSky = new THREE.Color('#4A6F9E');
const _nightHemiGround = new THREE.Color('#192422');

const _rainFogColor = new THREE.Color('#8CA0AD');
const _rainZenithColor = new THREE.Color('#4F6475');
const _rainHorizonColor = new THREE.Color('#9FB2BE');
const _rainHemiSky = new THREE.Color('#8BA2B2');

const _dynSunDir = new THREE.Vector3();
const _dynMoonDir = new THREE.Vector3();
const _activeLightDir = new THREE.Vector3();
const _dynSunRight = new THREE.Vector3();
const _dynSunUp = new THREE.Vector3();

interface SkyDomeBundle {
  mesh: THREE.Mesh;
  geometry: THREE.SphereGeometry;
  material: THREE.ShaderMaterial;
  uniforms: {
    uSunDir: { value: THREE.Vector3 };
    uMoonDir: { value: THREE.Vector3 };
    uZenithColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uGroundColor: { value: THREE.Color };
    uSunColor: { value: THREE.Color };
    uTime: { value: number };
    uNightFactor: { value: number };
    uRainFactor: { value: number };
  };
}

function createPrehistoricSkyDome(): SkyDomeBundle {
  const uniforms = {
    uSunDir: { value: WORLD_SUN_DIRECTION.clone() },
    uMoonDir: { value: WORLD_SUN_DIRECTION.clone().negate() },
    uZenithColor: { value: _baseZenithColor.clone() },
    uHorizonColor: { value: _baseHorizonColor.clone() },
    uGroundColor: { value: new THREE.Color('#3C5745') },
    uSunColor: { value: new THREE.Color('#FFF0C8') },
    uTime: { value: 0 },
    uNightFactor: { value: 0 },
    uRainFactor: { value: 0 },
  };

  const geometry = new THREE.SphereGeometry(520, 28, 18);
  const material = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vSkyDir;
      void main() {
        vSkyDir = normalize(position);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      uniform float uTime;
      uniform float uNightFactor;
      uniform float uRainFactor;
      varying vec3 vSkyDir;

      // Lightweight procedural 2-octave cirrus wisp field (zero texture fetches)
      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
          mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 dir = normalize(vSkyDir);
        float elev = dir.y;

        // Rayleigh zenith-to-horizon atmospheric gradient
        float upT = pow(clamp(elev, 0.0, 1.0), 0.56);
        vec3 sky = mix(uHorizonColor, uZenithColor, upT);

        // Warm atmospheric horizon band matching scene fog cleanly
        float horizonGlow = pow(1.0 - clamp(abs(elev), 0.0, 1.0), 5.0);
        sky = mix(sky, uHorizonColor * vec3(1.03, 1.01, 0.98), horizonGlow * 0.55);

        // Below horizon smoothly transitions to ground/ocean scatter tone
        if (elev < 0.0) {
          float downT = smoothstep(0.0, -0.22, elev);
          sky = mix(uHorizonColor, uGroundColor, downT);
        }

        // Physical Mie forward-scattering golden glow + soft solar disc
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float mieWide = pow(sunDot, 5.0) * 0.24;
        float mieTight = pow(sunDot, 48.0) * 0.42;
        float sunDisc = smoothstep(0.9972, 0.9993, sunDot) * 2.1;
        float sunVis = (1.0 - uNightFactor * 0.88) * (1.0 - uRainFactor * 0.75);
        sky += uSunColor * (mieWide + mieTight) * smoothstep(-0.08, 0.14, elev) * sunVis;
        sky += vec3(1.0, 0.97, 0.88) * sunDisc * smoothstep(-0.02, 0.06, elev) * sunVis;

        // Moonlight disc & soft silver halo + gentle stars at night
        float moonVis = uNightFactor * (1.0 - uRainFactor * 0.82);
        if (moonVis > 0.01) {
          float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
          float moonHalo = pow(moonDot, 14.0) * 0.24;
          float moonDisc = smoothstep(0.9978, 0.9992, moonDot) * 1.45;
          sky += vec3(0.76, 0.88, 1.0) * (moonHalo + moonDisc) * smoothstep(-0.04, 0.10, elev) * moonVis;

          if (elev > 0.08) {
            vec2 starCell = floor(dir.xz / (elev + 0.22) * 52.0);
            float starSeed = hash21(starCell);
            if (starSeed > 0.986) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.2 + starSeed * 62.0);
              sky += vec3(0.88, 0.94, 1.0) * twinkle * smoothstep(0.08, 0.35, elev) * moonVis * 0.85;
            }
          }
        }

        // Subtle high-altitude drifting cirrus clouds catching golden-hour / moonlit edges
        if (elev > 0.04) {
          vec2 cloudUv = dir.xz / (elev + 0.16) * 0.85;
          cloudUv += vec2(uTime * 0.0085, uTime * 0.0042);
          float c1 = vnoise(cloudUv * 2.2);
          float c2 = vnoise(cloudUv * 4.8 + vec2(3.1, -1.7));
          float cloudField = c1 * 0.65 + c2 * 0.35;
          float cloudMask = smoothstep(0.56 - uRainFactor * 0.18, 0.84 - uRainFactor * 0.14, cloudField)
            * smoothstep(0.04, 0.24, elev)
            * smoothstep(0.96, 0.52, elev);
          vec3 dayCloudLit = mix(
            vec3(0.95, 0.97, 1.0),
            vec3(1.0, 0.92, 0.78),
            pow(sunDot, 2.2) * 0.72 + 0.18
          );
          vec3 cloudLit = mix(dayCloudLit, vec3(0.24, 0.32, 0.45), uNightFactor * 0.82);
          cloudLit = mix(cloudLit, vec3(0.46, 0.53, 0.60), uRainFactor * 0.65);
          sky = mix(sky, cloudLit, cloudMask * (0.48 + uRainFactor * 0.22));
        }

        gl_FragColor = vec4(sky, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  mesh.name = 'prehistoric_sky_dome';

  return { mesh, geometry, material, uniforms };
}

function probeWebGLCapabilities(): WebGLCapabilitiesReport {
  if (typeof document === 'undefined') {
    return {
      webglVersion: 'SSR',
      isSoftwareGl: true,
      gpuRenderer: 'SSR',
      maxAnisotropy: 1,
      maxTextureSize: 1024,
      hasGpuTimerQuery: false,
    };
  }
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) {
    return {
      webglVersion: 'WebGL 1.0 Fallback',
      isSoftwareGl: true,
      gpuRenderer: 'WebGL2 Unavailable',
      maxAnisotropy: 1,
      maxTextureSize: 1024,
      hasGpuTimerQuery: false,
    };
  }

  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpuRenderer = String(gl.getParameter(param) || 'Unknown GPU');
  const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
  const anisoExt =
    gl.getExtension('EXT_texture_filter_anisotropic') ||
    gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
  const maxAnisotropy = anisoExt
    ? Math.min(8, Number(gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4))
    : 1;
  const isSoftwareGl =
    /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
  const hasGpuTimerQuery =
    !isSoftwareGl && Boolean(gl.getExtension('EXT_disjoint_timer_query_webgl2'));

  gl.getExtension('WEBGL_lose_context')?.loseContext();

  return {
    webglVersion: 'WebGL 2.0',
    isSoftwareGl,
    gpuRenderer,
    maxAnisotropy,
    maxTextureSize,
    hasGpuTimerQuery,
  };
}

export function createDownscaledGroundTexture(
  scale: TextureScale,
  anisotropy: number,
): THREE.CanvasTexture {
  const size = scale === 1 ? 512 : scale === 0.5 ? 256 : 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  // Bright warm-neutral painterly base so vertex & biome colors look crisp and joyful
  ctx.fillStyle = '#F4F7EC';
  ctx.fillRect(0, 0, size, size);

  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Soft seamless radial watercolor meadow clouds (zero harsh pixel noise)
  const cloudCount = Math.round(42 * (size / 256));
  for (let i = 0; i < cloudCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (18 + rand() * 34) * (size / 256);
    const warm = rand() > 0.48;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * size;
        const py = y + oy * size;
        if (px < -r || px > size + r || py < -r || py > size + r) continue;
        const grad = ctx.createRadialGradient(px, py, 0, px, py, r);
        if (warm) {
          grad.addColorStop(0, 'rgba(248, 246, 224, 0.28)');
          grad.addColorStop(1, 'rgba(248, 246, 224, 0)');
        } else {
          grad.addColorStop(0, 'rgba(218, 238, 198, 0.28)');
          grad.addColorStop(1, 'rgba(218, 238, 198, 0)');
        }
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Stylized curved painterly grass tuft brushstrokes (wrapped seamlessly)
  const tuftCount = Math.round(160 * (size / 256));
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(1.2, 2.0 * (size / 256));
  for (let i = 0; i < tuftCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const h = (5 + rand() * 7) * (size / 256);
    const lightStroke = rand() > 0.4;
    ctx.strokeStyle = lightStroke
      ? 'rgba(252, 255, 236, 0.38)'
      : 'rgba(182, 214, 152, 0.34)';
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const px = x + ox * size;
        const py = y + oy * size;
        if (px < -h || px > size + h || py < -h || py > size + h) continue;
        for (let b = -1; b <= 1; b++) {
          ctx.beginPath();
          ctx.moveTo(px + b * (2.2 * (size / 256)), py);
          ctx.quadraticCurveTo(
            px + b * (3.6 * (size / 256)),
            py - h * 0.65,
            px + b * (4.8 * (size / 256)),
            py - h,
          );
          ctx.stroke();
        }
      }
    }
  }

  // Subtle storybook wildflower & clover dots for friendly close-up charm
  const flowerCount = Math.round(28 * (size / 256));
  const flowerPalette = [
    'rgba(255, 252, 240, 0.55)',
    'rgba(254, 240, 138, 0.52)',
    'rgba(253, 186, 196, 0.42)',
  ];
  for (let i = 0; i < flowerCount; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = (1.1 + rand() * 1.1) * (size / 256);
    ctx.fillStyle = flowerPalette[i % flowerPalette.length];
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(44, 44);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

export function createDownscaledContactShadowTexture(
  scale: TextureScale,
): THREE.CanvasTexture {
  const size = scale === 1 ? 128 : scale === 0.5 ? 64 : 32;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.05,
    size / 2,
    size / 2,
    size * 0.5,
  );
  // Multi-stop ambient-occlusion core + soft sky-tinted penumbra for strong grounding
  grad.addColorStop(0, 'rgba(8, 15, 18, 0.68)');
  grad.addColorStop(0.36, 'rgba(10, 17, 20, 0.42)');
  grad.addColorStop(0.7, 'rgba(12, 18, 22, 0.15)');
  grad.addColorStop(1, 'rgba(12, 18, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export class WebGLRenderCore {
  public readonly capabilities: WebGLCapabilitiesReport;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly volcanicGlowLight: THREE.PointLight;

  private container: HTMLElement;
  private qualityTier: QualityTier;
  private textureScale: TextureScale;
  private cullDistance = 130;
  private lodDistance = 54;
  private activeAnisotropy = 4;
  private activeShadowMapSize = 2048;
  private activeShadowFrustumHalf = 38;
  private baseFogDensity = 0.0018;

  // Dynamic downscalable textures, sky dome & procedural HDR IBL owned by WebGLRenderCore
  private envRT: THREE.WebGLRenderTarget;
  private skyDome: SkyDomeBundle;
  private rainLines: THREE.LineSegments;
  private rainGeo: THREE.BufferGeometry;
  private rainMat: THREE.LineBasicMaterial;
  private rainOffsets: Float32Array;
  private rainCount: number;
  private groundTexture: THREE.CanvasTexture;
  private contactShadowTexture: THREE.CanvasTexture;
  private onGroundTextureSwap?: (tex: THREE.CanvasTexture) => void;
  private onContactShadowTextureSwap?: (tex: THREE.CanvasTexture) => void;

  // Depth of Field (DoF) Post-Processing Pipeline (Hardware WebGL Only — Lazy-Loaded on Demand)
  private dofConfig: DepthOfFieldConfig = createDefaultDepthOfFieldConfig();
  private composer: EffectComposer | null = null;
  private bokehPass: BokehPass | null = null;
  private dofLoading = false;
  private currentFocusDistance = 12.0;

  // CDP Long-Task & WebGL2 GPU Timer Query Telemetry
  private longTaskObserver: PerformanceObserver | null = null;
  private longTaskCount = 0;
  private timerExt: WebGL2TimerQueryExt | null = null;
  private pendingQueries: WebGLQuery[] = [];
  private lastGpuTimeMs: number | null = null;
  private disposed = false;

  constructor(
    container: HTMLElement,
    initialQuality: QualityTier,
    onContextLost: (lost: boolean) => void,
    initialDof?: Partial<DepthOfFieldConfig>,
    preloadedTextures?: {
      groundTexture?: THREE.CanvasTexture;
      contactShadowTexture?: THREE.CanvasTexture;
    },
  ) {
    this.container = container;
    this.qualityTier = initialQuality;
    this.textureScale =
      initialQuality === 'ultra' ? 1 : initialQuality === 'balanced' ? 0.5 : 0.25;
    if (initialDof) {
      this.dofConfig = {
        enabled:
          typeof initialDof.enabled === 'boolean'
            ? initialDof.enabled
            : this.dofConfig.enabled,
        autoFocus:
          typeof initialDof.autoFocus === 'boolean'
            ? initialDof.autoFocus
            : this.dofConfig.autoFocus,
        focusDistance:
          typeof initialDof.focusDistance === 'number' &&
          Number.isFinite(initialDof.focusDistance)
            ? initialDof.focusDistance
            : this.dofConfig.focusDistance,
        aperture:
          typeof initialDof.aperture === 'number' &&
          Number.isFinite(initialDof.aperture)
            ? initialDof.aperture
            : this.dofConfig.aperture,
        maxBlur:
          typeof initialDof.maxBlur === 'number' &&
          Number.isFinite(initialDof.maxBlur)
            ? initialDof.maxBlur
            : this.dofConfig.maxBlur,
      };
    }
    this.currentFocusDistance = Number.isFinite(this.dofConfig.focusDistance)
      ? this.dofConfig.focusDistance
      : 12.0;

    this.capabilities = probeWebGLCapabilities();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.capabilities.isSoftwareGl && initialQuality !== 'lite',
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled =
      !this.capabilities.isSoftwareGl && initialQuality !== 'lite';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    // WebGL2 Disjoint GPU Timer Query setup (hardware GPUs only)
    if (this.capabilities.hasGpuTimerQuery) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      this.timerExt = gl.getExtension(
        'EXT_disjoint_timer_query_webgl2',
      ) as WebGL2TimerQueryExt | null;
    }

    // Scene, Procedural Atmospheric Sky Dome & Horizon-Matched Fog
    this.scene = new THREE.Scene();
    this.scene.background = _baseFogColor.clone();
    this.scene.fog = new THREE.FogExp2(_baseFogColor.getHex(), this.baseFogDensity);

    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.25, 640);

    this.skyDome = createPrehistoricSkyDome();
    this.scene.add(this.skyDome.mesh);

    // Lightweight 3D Rain Streak System (toggled smoothly when raining)
    this.rainCount = initialQuality === 'lite' ? 180 : 380;
    this.rainOffsets = new Float32Array(this.rainCount * 3);
    const rainPos = new Float32Array(this.rainCount * 6);
    for (let i = 0; i < this.rainCount; i++) {
      const rx = (Math.random() - 0.5) * 44;
      const ry = Math.random() * 24;
      const rz = (Math.random() - 0.5) * 44;
      this.rainOffsets[i * 3] = rx;
      this.rainOffsets[i * 3 + 1] = ry;
      this.rainOffsets[i * 3 + 2] = rz;
      rainPos[i * 6] = rx;
      rainPos[i * 6 + 1] = ry;
      rainPos[i * 6 + 2] = rz;
      rainPos[i * 6 + 3] = rx - 0.14;
      rainPos[i * 6 + 4] = ry - 0.95;
      rainPos[i * 6 + 5] = rz - 0.08;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
    this.rainMat = new THREE.LineBasicMaterial({
      color: '#D8ECFA',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.rainLines.name = 'prehistoric_rain_streaks';
    this.scene.add(this.rainLines);

    // Procedural sunlit Prehistoric Sky-Dome PMREM IBL (consistent on hardware & software WebGL)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = createPrehistoricSkyEnvironment(pmrem);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.92;
    pmrem.dispose();

    // Cinematic 4-Light Outdoor Rig (1 shadow caster for crisp performance):
    // 1. Sky-to-Forest Hemisphere Fill (calibrated for strong warm/cool shadow contrast)
    this.hemiLight = new THREE.HemisphereLight('#A8D8F8', '#465C3A', 0.78);
    this.hemiLight.position.set(0, 64, 0);
    this.scene.add(this.hemiLight);

    // 2. Golden-Afternoon Primary Key Sun (Texel-Snapped Soft Shadows)
    this.sunLight = new THREE.DirectionalLight('#FFE7BD', 2.48);
    this.sunLight.position.copy(WORLD_SUN_OFFSET);
    const d = this.activeShadowFrustumHalf;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 12;
    this.sunLight.shadow.camera.far = 185;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.032;
    this.sunLight.shadow.radius = 2.2;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 3. Cool Opposite Sky-Bounce Rim Light (carves dinosaur & cliff silhouettes in shadow)
    this.rimLight = new THREE.DirectionalLight('#86C6F4', 0.58);
    this.rimLight.position.set(-58, 26, -34);
    this.scene.add(this.rimLight);

    // 4. Local Volcanic Ember Glow over Basalt Ridge (non-shadow-casting, zero shadow pass cost)
    this.volcanicGlowLight = new THREE.PointLight('#FF6B24', 3.6, 105, 1.45);
    this.volcanicGlowLight.position.set(RIDGE_CENTER.x, 19.5, RIDGE_CENTER.z);
    this.scene.add(this.volcanicGlowLight);

    // Create or reuse preloaded downscaled procedural textures
    this.activeAnisotropy = this.resolveAnisotropy(initialQuality);
    if (preloadedTextures?.groundTexture) {
      this.groundTexture = preloadedTextures.groundTexture;
      this.groundTexture.anisotropy = Math.max(1, this.activeAnisotropy);
      this.groundTexture.needsUpdate = true;
    } else {
      this.groundTexture = createDownscaledGroundTexture(
        this.textureScale,
        this.activeAnisotropy,
      );
    }
    if (preloadedTextures?.contactShadowTexture) {
      this.contactShadowTexture = preloadedTextures.contactShadowTexture;
    } else {
      this.contactShadowTexture = createDownscaledContactShadowTexture(
        this.textureScale,
      );
    }

    // Sync procedural PBR texture & sculpted geometry cache budgets before scene creation
    setProceduralTextureQuality(this.qualityTier, this.textureScale);
    setSculptedPartCacheTier(this.qualityTier);

    this.applyQualityTier(initialQuality, false);

    // Only load DoF post-processing modules & FBOs when explicitly enabled on hardware WebGL
    if (
      this.dofConfig.enabled &&
      !this.capabilities.isSoftwareGl &&
      this.qualityTier !== 'lite'
    ) {
      void this.ensureDofComposer();
    }

    // WebGL context loss/restoration resilience
    const canvas = this.renderer.domElement;
    canvas.addEventListener(
      'webglcontextlost',
      (e) => {
        e.preventDefault();
        onContextLost(true);
      },
      false,
    );
    canvas.addEventListener(
      'webglcontextrestored',
      () => {
        onContextLost(false);
      },
      false,
    );

    this.attachLongTaskObserver();
  }

  private attachLongTaskObserver(): void {
    if (typeof PerformanceObserver === 'undefined') return;
    try {
      const supported = PerformanceObserver.supportedEntryTypes ?? [];
      if (!supported.includes('longtask')) return;
      this.longTaskObserver = new PerformanceObserver((list) => {
        this.longTaskCount += list.getEntries().length;
      });
      this.longTaskObserver.observe({ type: 'longtask', buffered: true });
    } catch {
      this.longTaskObserver = null;
    }
  }

  private resolveAnisotropy(tier: QualityTier): number {
    if (this.capabilities.isSoftwareGl) return 1;
    const maxA = this.capabilities.maxAnisotropy;
    if (tier === 'ultra') return Math.min(8, maxA);
    if (tier === 'balanced') return Math.min(4, maxA);
    return 1;
  }

  public bindTextureSwapHooks(hooks: {
    onGroundTextureSwap: (tex: THREE.CanvasTexture) => void;
    onContactShadowTextureSwap: (tex: THREE.CanvasTexture) => void;
  }): void {
    this.onGroundTextureSwap = hooks.onGroundTextureSwap;
    this.onContactShadowTextureSwap = hooks.onContactShadowTextureSwap;
  }

  public getGroundTexture(): THREE.CanvasTexture {
    return this.groundTexture;
  }

  public getContactShadowTexture(): THREE.CanvasTexture {
    return this.contactShadowTexture;
  }

  public getQualityTier(): QualityTier {
    return this.qualityTier;
  }

  public getTextureScale(): TextureScale {
    return this.textureScale;
  }

  public getActiveAnisotropy(): number {
    return this.activeAnisotropy;
  }

  public getShadowsEnabled(): boolean {
    return !this.capabilities.isSoftwareGl && this.qualityTier !== 'lite';
  }

  public getDepthOfFieldConfig(): DepthOfFieldConfig {
    return {
      ...this.dofConfig,
      focusDistance: Number(this.currentFocusDistance.toFixed(1)),
    };
  }

  public setDepthOfFieldConfig(patch: Partial<DepthOfFieldConfig>): DepthOfFieldConfig {
    this.dofConfig = {
      ...this.dofConfig,
      ...patch,
    };
    if (!this.dofConfig.autoFocus && typeof patch.focusDistance === 'number') {
      this.currentFocusDistance = THREE.MathUtils.clamp(patch.focusDistance, 2, 80);
    }
    if (
      this.dofConfig.enabled &&
      !this.capabilities.isSoftwareGl &&
      this.qualityTier !== 'lite'
    ) {
      void this.ensureDofComposer();
    } else {
      this.disposeDofComposer();
    }
    this.syncBokehUniforms();
    return this.getDepthOfFieldConfig();
  }

  private async ensureDofComposer(): Promise<void> {
    if (
      this.disposed ||
      this.capabilities.isSoftwareGl ||
      this.qualityTier === 'lite' ||
      !this.dofConfig.enabled ||
      this.composer ||
      this.dofLoading
    ) {
      return;
    }
    this.dofLoading = true;
    try {
      const [
        { EffectComposer },
        { RenderPass },
        { BokehPass },
        { OutputPass },
      ] = await Promise.all([
        import('three/examples/jsm/postprocessing/EffectComposer.js'),
        import('three/examples/jsm/postprocessing/RenderPass.js'),
        import('three/examples/jsm/postprocessing/BokehPass.js'),
        import('three/examples/jsm/postprocessing/OutputPass.js'),
      ]);
      if (
        this.disposed ||
        !this.dofConfig.enabled ||
        this.getQualityTier() === 'lite'
      ) {
        return;
      }
      const composer = new EffectComposer(this.renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bokehPass = new BokehPass(this.scene, this.camera, {
        focus: this.currentFocusDistance,
        aperture: this.dofConfig.aperture,
        maxblur: this.dofConfig.maxBlur,
      });
      composer.addPass(bokehPass);
      composer.addPass(new OutputPass());
      const dpr = this.renderer.getPixelRatio();
      composer.setPixelRatio(dpr);
      const w = Math.max(this.container.clientWidth, 1);
      const h = Math.max(this.container.clientHeight, 1);
      composer.setSize(w, h);
      this.composer = composer;
      this.bokehPass = bokehPass;
      this.syncBokehUniforms();
    } finally {
      this.dofLoading = false;
    }
  }

  private disposeDofComposer(): void {
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bokehPass = null;
    }
  }

  private syncBokehUniforms(): void {
    if (!this.bokehPass) return;
    const uniforms = this.bokehPass.uniforms as Record<
      string,
      { value: number }
    >;
    if (uniforms.focus) {
      uniforms.focus.value = this.currentFocusDistance;
    }
    if (uniforms.aperture) {
      uniforms.aperture.value = this.dofConfig.aperture;
    }
    if (uniforms.maxblur) {
      uniforms.maxblur.value = this.dofConfig.maxBlur;
    }
  }

  /**
   * Smoothly updates Depth of Field focus distance toward the focal subject
   * (player dinosaur, active target, or studio turntable subject) when autoFocus is active.
   */
  public updateDepthOfFieldFocus(
    subjectX: number,
    subjectY: number,
    subjectZ: number,
    dt: number,
  ): void {
    if (this.capabilities.isSoftwareGl || !this.bokehPass || !this.dofConfig.enabled) {
      return;
    }
    if (this.dofConfig.autoFocus) {
      const dx = this.camera.position.x - subjectX;
      const dy = this.camera.position.y - subjectY;
      const dz = this.camera.position.z - subjectZ;
      const targetDist = THREE.MathUtils.clamp(Math.hypot(dx, dy, dz), 2.5, 65.0);
      this.currentFocusDistance = THREE.MathUtils.damp(
        this.currentFocusDistance,
        targetDist,
        9.0,
        Math.min(0.1, dt),
      );
      this.dofConfig.focusDistance = Number(this.currentFocusDistance.toFixed(1));
    } else {
      this.currentFocusDistance = this.dofConfig.focusDistance;
    }
    this.syncBokehUniforms();
  }

  /**
   * Updates texel-snapped directional sun shadow frustum (eliminating shadow
   * crawling/shimmering during movement), centers the procedural atmospheric
   * sky dome on the camera, and smoothly modulates biome atmosphere & volcanic glow.
   */
  public updateSunAndAtmosphere(
    focusX: number,
    focusY: number,
    focusZ: number,
    camX: number,
    camZ: number,
    elapsed: number,
    dt: number,
    envState?: { timeOfDay: number; rainIntensity: number },
  ): void {
    const timeOfDay = envState?.timeOfDay ?? 0.34;
    const rainIntensity = THREE.MathUtils.clamp(envState?.rainIntensity ?? 0, 0, 1);

    // Sun angle across sky: 0.0=midnight, 0.25=dawn, 0.5=noon, 0.75=dusk
    const sunAngle = (timeOfDay - 0.25) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle) * 0.84;
    const sunZ = 0.46;
    _dynSunDir.set(sunX, sunY, sunZ).normalize();
    _dynMoonDir.set(-sunX, -sunY, -sunZ * 0.75).normalize();

    const nightFactor = THREE.MathUtils.smoothstep(-sunY, -0.05, 0.22);
    const dawnFactor = Math.exp(-Math.pow((timeOfDay - 0.25) / 0.08, 2));
    const duskFactor = Math.exp(-Math.pow((timeOfDay - 0.75) / 0.08, 2));

    // Active shadow-casting directional vector follows sun by day and moon by night
    if (sunY >= -0.04) {
      _activeLightDir.copy(_dynSunDir);
      if (_activeLightDir.y < 0.2) {
        _activeLightDir.y = 0.2;
        _activeLightDir.normalize();
      }
    } else {
      _activeLightDir.copy(_dynMoonDir);
      if (_activeLightDir.y < 0.28) {
        _activeLightDir.y = 0.28;
        _activeLightDir.normalize();
      }
    }

    // 1. Texel-snapped sun/moon shadow focus in orthographic light space
    if (this.activeShadowMapSize > 0) {
      _dynSunRight.crossVectors(_sunUpWorld, _activeLightDir).normalize();
      _dynSunUp.crossVectors(_activeLightDir, _dynSunRight).normalize();
      const texelWorldSize =
        (this.activeShadowFrustumHalf * 2) / this.activeShadowMapSize;
      const u = focusX * _dynSunRight.x + focusY * _dynSunRight.y + focusZ * _dynSunRight.z;
      const v = focusX * _dynSunUp.x + focusY * _dynSunUp.y + focusZ * _dynSunUp.z;
      const w =
        focusX * _activeLightDir.x +
        focusY * _activeLightDir.y +
        focusZ * _activeLightDir.z;
      const snappedU = Math.round(u / texelWorldSize) * texelWorldSize;
      const snappedV = Math.round(v / texelWorldSize) * texelWorldSize;

      _snappedFocus
        .set(0, 0, 0)
        .addScaledVector(_dynSunRight, snappedU)
        .addScaledVector(_dynSunUp, snappedV)
        .addScaledVector(_activeLightDir, w);
    } else {
      _snappedFocus.set(focusX, focusY, focusZ);
    }

    this.sunLight.target.position.copy(_snappedFocus);
    this.sunLight.position
      .copy(_snappedFocus)
      .addScaledVector(_activeLightDir, WORLD_SUN_DISTANCE);
    this.sunLight.target.updateMatrixWorld();

    // 2. Keep sky dome centered around camera XZ & advance slow cirrus cloud drift
    this.skyDome.mesh.position.set(camX, 0, camZ);
    this.skyDome.uniforms.uTime.value = elapsed;
    this.skyDome.uniforms.uSunDir.value.copy(_dynSunDir);
    this.skyDome.uniforms.uMoonDir.value.copy(_dynMoonDir);
    this.skyDome.uniforms.uNightFactor.value = nightFactor;
    this.skyDome.uniforms.uRainFactor.value = rainIntensity;

    // 3. Organic volcanic ember pulse over Basalt Ridge (brighter at night)
    this.volcanicGlowLight.intensity =
      (3.1 + nightFactor * 1.4) +
      Math.sin(elapsed * 2.15) * 0.65 +
      Math.sin(elapsed * 5.4) * 0.25;

    // 4. Smooth biome + time-of-day + weather atmospheric modulation
    const ridgeDist = Math.hypot(focusX - RIDGE_CENTER.x, focusZ - RIDGE_CENTER.z);
    const ridgeWeight = THREE.MathUtils.clamp(1 - (ridgeDist - 32) / 68, 0, 1);

    const lagDist = Math.hypot(focusX - LAGOON_CENTER.x, focusZ - LAGOON_CENTER.z);
    const coastDist = Math.hypot(focusX, focusZ);
    const waterWeight = Math.max(
      THREE.MathUtils.clamp(1 - (lagDist - 24) / 48, 0, 1),
      THREE.MathUtils.clamp((coastDist - 138) / 52, 0, 1),
    );

    _targetFog
      .copy(_baseFogColor)
      .lerp(_coastFogColor, waterWeight * 0.7)
      .lerp(_ridgeFogColor, ridgeWeight * 0.85)
      .lerp(_dawnFogColor, dawnFactor * 0.75)
      .lerp(_duskFogColor, duskFactor * 0.82)
      .lerp(_nightFogColor, nightFactor * 0.92)
      .lerp(_rainFogColor, rainIntensity * 0.58 * (1 - nightFactor * 0.45));
    _targetZenith
      .copy(_baseZenithColor)
      .lerp(_coastZenithColor, waterWeight * 0.65)
      .lerp(_ridgeZenithColor, ridgeWeight * 0.8)
      .lerp(_dawnZenithColor, dawnFactor * 0.75)
      .lerp(_duskZenithColor, duskFactor * 0.8)
      .lerp(_nightZenithColor, nightFactor * 0.95)
      .lerp(_rainZenithColor, rainIntensity * 0.55 * (1 - nightFactor * 0.4));
    _targetHorizon
      .copy(_baseHorizonColor)
      .lerp(_coastHorizonColor, waterWeight * 0.7)
      .lerp(_ridgeHorizonColor, ridgeWeight * 0.85)
      .lerp(_dawnHorizonColor, dawnFactor * 0.78)
      .lerp(_duskHorizonColor, duskFactor * 0.84)
      .lerp(_nightHorizonColor, nightFactor * 0.94)
      .lerp(_rainHorizonColor, rainIntensity * 0.58 * (1 - nightFactor * 0.4));
    _targetSunCol
      .copy(_baseSunColor)
      .lerp(_ridgeSunColor, ridgeWeight * 0.72)
      .lerp(_dawnSunColor, dawnFactor * 0.8)
      .lerp(_duskSunColor, duskFactor * 0.85)
      .lerp(_nightMoonColor, nightFactor);
    _targetHemiSky
      .copy(_baseHemiSky)
      .lerp(_ridgeHemiSky, ridgeWeight * 0.65)
      .lerp(_dawnHemiSky, dawnFactor * 0.65)
      .lerp(_duskHemiSky, duskFactor * 0.7)
      .lerp(_nightHemiSky, nightFactor * 0.9)
      .lerp(_rainHemiSky, rainIntensity * 0.5 * (1 - nightFactor * 0.4));
    _targetHemiGround
      .copy(_baseHemiGround)
      .lerp(_ridgeHemiGround, ridgeWeight * 0.7)
      .lerp(_nightHemiGround, nightFactor * 0.88);

    const blend = 1 - Math.exp(-Math.min(0.1, dt) * 2.4);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(_targetFog, blend);
      const desiredDensity =
        this.baseFogDensity +
        ridgeWeight * 0.0018 -
        waterWeight * 0.0005 +
        rainIntensity * 0.0034 +
        nightFactor * 0.0012;
      this.scene.fog.density += (desiredDensity - this.scene.fog.density) * blend;
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(_targetFog, blend);
    }
    this.skyDome.uniforms.uZenithColor.value.lerp(_targetZenith, blend);
    this.skyDome.uniforms.uHorizonColor.value.lerp(_targetHorizon, blend);
    this.skyDome.uniforms.uSunColor.value.lerp(_targetSunCol, blend);
    this.sunLight.color.lerp(_targetSunCol, blend);
    this.sunLight.intensity = THREE.MathUtils.lerp(
      this.sunLight.intensity,
      THREE.MathUtils.lerp(2.48, 0.96, nightFactor) * (1 - rainIntensity * 0.36),
      blend,
    );
    this.hemiLight.color.lerp(_targetHemiSky, blend);
    this.hemiLight.groundColor.lerp(_targetHemiGround, blend);
    this.hemiLight.intensity = THREE.MathUtils.lerp(
      this.hemiLight.intensity,
      THREE.MathUtils.lerp(0.78, 0.48, nightFactor) + rainIntensity * 0.1,
      blend,
    );
    this.scene.environmentIntensity = THREE.MathUtils.lerp(
      this.scene.environmentIntensity,
      THREE.MathUtils.lerp(0.92, 0.44, nightFactor) * (1 - rainIntensity * 0.25),
      blend,
    );

    // 4b. Animate 3D Rain Streaks around camera focus
    if (rainIntensity > 0.02) {
      this.rainLines.visible = true;
      this.rainMat.opacity = rainIntensity * 0.46;
      const posAttr = this.rainGeo.attributes.position as THREE.BufferAttribute;
      const fallSpeed = 28 * dt;
      for (let i = 0; i < this.rainCount; i++) {
        let ry = this.rainOffsets[i * 3 + 1] - fallSpeed;
        if (ry < -2) ry += 24;
        this.rainOffsets[i * 3 + 1] = ry;
        const wx = camX + this.rainOffsets[i * 3];
        const wy = focusY + ry;
        const wz = camZ + this.rainOffsets[i * 3 + 2];
        posAttr.setXYZ(i * 2, wx, wy, wz);
        posAttr.setXYZ(i * 2 + 1, wx - 0.14, wy - 0.95, wz - 0.08);
      }
      posAttr.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    // 5. Update Depth of Field auto-focus distance
    this.updateDepthOfFieldFocus(focusX, focusY + 1.35, focusZ, dt);
  }

  public applyQualityTier(tier: QualityTier, syncTextureScale = true): void {
    this.qualityTier = tier;
    this.activeAnisotropy = this.resolveAnisotropy(tier);
    updateSpriteStackAnisotropy(this.activeAnisotropy);
    updateSculptedTexturesAnisotropy(this.activeAnisotropy);
    setSculptedPartCacheTier(tier);

    this.cullDistance = tier === 'ultra' ? 175 : tier === 'balanced' ? 130 : 92;
    this.lodDistance = tier === 'ultra' ? 72 : tier === 'balanced' ? 54 : 38;
    this.baseFogDensity = tier === 'lite' ? 0.0028 : 0.0018;

    if (this.capabilities.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
      this.activeShadowMapSize = 0;
      this.disposeDofComposer();
    } else {
      const maxDpr = tier === 'ultra' ? 2 : tier === 'balanced' ? 1.5 : 1;
      const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      this.renderer.setPixelRatio(dpr);
      if (tier === 'lite' || !this.dofConfig.enabled) {
        this.disposeDofComposer();
      } else if (this.composer) {
        this.composer.setPixelRatio(dpr);
        const w = Math.max(this.container.clientWidth, 1);
        const h = Math.max(this.container.clientHeight, 1);
        this.composer.setSize(w, h);
      } else if (this.dofConfig.enabled) {
        void this.ensureDofComposer();
      }

      const shadowsOn = tier !== 'lite';
      this.renderer.shadowMap.enabled = shadowsOn;
      this.sunLight.castShadow = shadowsOn;
      const maxTex = this.capabilities.maxTextureSize;
      // Tightened VRAM shadow budget: Ultra 2048px (8 MB), Balanced 1024px (2 MB), Lite Off
      const mapSize =
        tier === 'ultra'
          ? Math.min(2048, maxTex)
          : tier === 'balanced'
            ? Math.min(1024, maxTex)
            : 0;
      const frustumHalf = tier === 'ultra' ? 42 : 36;
      this.activeShadowMapSize = mapSize;
      this.activeShadowFrustumHalf = frustumHalf;

      this.sunLight.shadow.camera.left = -frustumHalf;
      this.sunLight.shadow.camera.right = frustumHalf;
      this.sunLight.shadow.camera.top = frustumHalf;
      this.sunLight.shadow.camera.bottom = -frustumHalf;
      this.sunLight.shadow.camera.updateProjectionMatrix();

      if (shadowsOn && this.sunLight.shadow.mapSize.width !== mapSize) {
        this.sunLight.shadow.mapSize.set(mapSize, mapSize);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      } else if (!shadowsOn && this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
    }

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.density = this.baseFogDensity;
    }

    if (syncTextureScale) {
      const defaultScale: TextureScale =
        tier === 'ultra' ? 1 : tier === 'balanced' ? 0.5 : 0.25;
      this.setTextureScale(defaultScale);
    } else {
      setProceduralTextureQuality(this.qualityTier, this.textureScale);
    }
  }

  public setTextureScale(scale: TextureScale): void {
    this.textureScale = scale;
    setProceduralTextureQuality(this.qualityTier, this.textureScale);
    updateSculptedTexturesAnisotropy(this.activeAnisotropy);

    const prevGround = this.groundTexture;
    this.groundTexture = createDownscaledGroundTexture(
      scale,
      this.activeAnisotropy,
    );
    this.onGroundTextureSwap?.(this.groundTexture);
    prevGround.dispose();

    const prevShadow = this.contactShadowTexture;
    this.contactShadowTexture = createDownscaledContactShadowTexture(scale);
    this.onContactShadowTextureSwap?.(this.contactShadowTexture);
    prevShadow.dispose();
  }

  public getTextureOptimizationMetrics(): TextureOptimizationMetrics {
    const groundSize =
      this.textureScale === 1 ? 256 : this.textureScale === 0.5 ? 128 : 64;
    const shadowDiscSize =
      this.textureScale === 1 ? 128 : this.textureScale === 0.5 ? 64 : 32;
    const outlineBytes = 96 * 12 * 4; // shared 16-mask crisp pixel outline sheet
    const procVram = getProceduralTextureVramBytes();

    // Full-res baseline: 256px ground + 128px contact shadow + 4096px 16-bit depth shadow map + unoptimized procedural maps
    const baselineShadowSize = Math.min(4096, Math.max(2048, this.capabilities.maxTextureSize));
    const fullResGround = Math.round(256 * 256 * 4 * 1.333);
    const fullResShadowDisc = 128 * 128 * 4;
    const fullResShadowMap = baselineShadowSize * baselineShadowSize * 2;
    const fullResBytes =
      fullResGround +
      fullResShadowDisc +
      fullResShadowMap +
      outlineBytes +
      procVram.fullResBytes;

    const activeGround = Math.round(groundSize * groundSize * 4 * 1.333);
    const activeShadowDisc = shadowDiscSize * shadowDiscSize * 4;
    const activeShadowMap =
      this.activeShadowMapSize > 0
        ? this.activeShadowMapSize * this.activeShadowMapSize * 2
        : 0;
    const activeBytes =
      activeGround +
      activeShadowDisc +
      activeShadowMap +
      outlineBytes +
      procVram.activeBytes;

    const savingsPercent =
      fullResBytes > 0
        ? Number((((fullResBytes - activeBytes) / fullResBytes) * 100).toFixed(1))
        : 0;

    return {
      scale: this.textureScale,
      groundSize,
      shadowDiscSize,
      shadowMapSize: this.activeShadowMapSize,
      anisotropy: this.activeAnisotropy,
      fullResBytes,
      activeBytes,
      savingsPercent,
    };
  }

  public prewarmShaders(): void {
    if (!this.capabilities.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  public resize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
  }

  public beginFrameCull(): void {
    this.camera.updateMatrixWorld();
    _projScreenMatrix.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse,
    );
    _frustum.setFromProjectionMatrix(_projScreenMatrix);
  }

  public evaluateEntityVisibility(
    x: number,
    y: number,
    z: number,
    boundingRadius: number,
    camX: number,
    camZ: number,
  ): EntityCullResult {
    const distSq = (x - camX) * (x - camX) + (z - camZ) * (z - camZ);
    if (distSq > this.cullDistance * this.cullDistance) {
      return { visible: false, lod: 'low', castShadow: false };
    }
    _cullSphere.center.set(x, y + boundingRadius * 0.5, z);
    _cullSphere.radius = boundingRadius;
    if (!_frustum.intersectsSphere(_cullSphere)) {
      return { visible: false, lod: 'low', castShadow: false };
    }
    const lod: 'high' | 'low' =
      distSq <= this.lodDistance * this.lodDistance ? 'high' : 'low';
    const castShadow =
      this.getShadowsEnabled() && distSq <= 44 * 44;
    return { visible: true, lod, castShadow };
  }

  public renderFrame(): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    let activeQuery: WebGLQuery | null = null;

    // Poll previously completed GPU timer queries without blocking
    if (this.timerExt && this.pendingQueries.length > 0) {
      const disjoint = gl.getParameter(this.timerExt.GPU_DISJOINT_EXT);
      while (this.pendingQueries.length > 0) {
        const q = this.pendingQueries[0];
        const available = gl.getQueryParameter(
          q,
          gl.QUERY_RESULT_AVAILABLE,
        ) as boolean;
        if (!available) break;
        this.pendingQueries.shift();
        if (!disjoint) {
          const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
          this.lastGpuTimeMs = Number((ns / 1_000_000).toFixed(2));
        }
        gl.deleteQuery(q);
      }
    }

    if (this.timerExt && this.pendingQueries.length < 4) {
      activeQuery = gl.createQuery();
      if (activeQuery) {
        gl.beginQuery(this.timerExt.TIME_ELAPSED_EXT, activeQuery);
      }
    }

    const useDof =
      !this.capabilities.isSoftwareGl &&
      this.qualityTier !== 'lite' &&
      this.dofConfig.enabled &&
      this.composer !== null;

    if (useDof && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.timerExt && activeQuery) {
      gl.endQuery(this.timerExt.TIME_ELAPSED_EXT);
      this.pendingQueries.push(activeQuery);
    }
  }

  public scheduleSoftwareNextFrame(
    cb: () => void,
    onFrameId: (id: number) => void,
  ): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        onFrameId(window.setTimeout(poll, 5));
      } else {
        if (sync) gl.deleteSync(sync);
        onFrameId(window.setTimeout(cb, 80));
      }
    };
    onFrameId(window.setTimeout(poll, 5));
  }

  public mark(name: string): void {
    if (typeof performance !== 'undefined' && performance.mark) {
      performance.mark(name);
    }
  }

  public measure(name: string, startMark: string, endMark: string): void {
    if (typeof performance !== 'undefined' && performance.measure) {
      try {
        performance.measure(name, startMark, endMark);
      } catch {
        // ignore missing marks
      }
    }
  }

  public getGpuTimeMs(): number | null {
    return this.lastGpuTimeMs;
  }

  public getLongTaskCount(): number {
    return this.longTaskCount;
  }

  public getJsHeapUsedMb(): number | null {
    if (typeof performance === 'undefined') return null;
    const mem = (performance as unknown as { memory?: ChromePerformanceMemory })
      .memory;
    if (!mem || typeof mem.usedJSHeapSize !== 'number') return null;
    return Number((mem.usedJSHeapSize / (1024 * 1024)).toFixed(1));
  }

  public dispose(): void {
    this.disposed = true;
    this.longTaskObserver?.disconnect();
    this.longTaskObserver = null;

    if (this.pendingQueries.length > 0) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      this.pendingQueries.forEach((q) => gl.deleteQuery(q));
      this.pendingQueries = [];
    }

    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
      this.bokehPass = null;
    }

    this.envRT.dispose();
    this.skyDome.geometry.dispose();
    this.skyDome.material.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.groundTexture.dispose();
    this.contactShadowTexture.dispose();
    this.renderer.dispose();
    const canvas = this.renderer.domElement;
    if (canvas.parentElement) {
      canvas.parentElement.removeChild(canvas);
    }
  }
}
