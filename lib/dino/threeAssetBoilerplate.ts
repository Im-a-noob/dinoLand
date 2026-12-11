import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { GameAssetManager } from './assetManager';
import {
  animateDinosaurRig,
  createDinosaurRig,
  type DinosaurRig,
  setProceduralTextureQuality,
  updateSculptedTexturesAnisotropy,
} from './model';
import {
  createColumnarBasaltMonolithGeometry,
  createGeologicalRockVariants,
} from './terrain/rockSculptor';
import {
  createPrehistoricTerrainMaterial,
  createWorldPropPbrTextures,
  type WorldPropPbrTextures,
} from './terrain/worldMaterials';
import {
  QualityTier,
  SKIN_CATALOG,
  type SkinPalette,
  type SpeciesId,
  type TextureScale,
} from './types';
import {
  createDownscaledContactShadowTexture,
  createDownscaledGroundTexture,
} from './webglCore';

/**
 * Reusable Three.js 3D Asset Renderer Boilerplate & Texture Mapping Pipeline
 *
 * Demonstrates how to bootstrap a clean, hardware/software-safe WebGL2 scene
 * in Three.js and map existing Dinosaur Simulator procedural & compressed PBR
 * textures (Albedo sRGB, Tangent Normal linear, packed ORM linear, Contact AO)
 * into the scene for optimal GPU memory and draw-call efficiency.
 */

export type BoilerplateCameraPreset = 'hero' | 'closeup' | 'overview';

export interface ThreeBoilerplateStats {
  fps: number;
  drawCalls: number;
  triangles: number;
  texturesInGpu: number;
  geometriesInGpu: number;
  anisotropy: number;
  isSoftwareGl: boolean;
  qualityTier: QualityTier;
  textureScale: TextureScale;
  species: SpeciesId;
  skinName: string;
}

export interface ThreeBoilerplateOptions {
  container: HTMLElement;
  initialSpecies?: SpeciesId;
  initialSkinId?: string;
  initialQuality?: QualityTier;
  onStats?: (stats: ThreeBoilerplateStats) => void;
}

export interface TextureSlotMappingSpec {
  texture: THREE.Texture;
  /** 'albedo' uses sRGB; 'data' (normal, ORM, roughness, AO) remains linear (NoColorSpace). */
  role: 'albedo' | 'data';
  wrap?: THREE.Wrapping;
  repeat?: [number, number];
  anisotropy?: number;
  generateMipmaps?: boolean;
}

// Pre-allocated math helpers at module scope (zero GC inside animation loop)
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();
const _upAxis = new THREE.Vector3(0, 1, 0);

const CAMERA_PRESETS: Record<
  BoilerplateCameraPreset,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { pos: [7.6, 3.8, 8.8], target: [0, 1.5, 0] },
  closeup: { pos: [4.2, 2.5, 4.4], target: [0.4, 1.75, 0.2] },
  overview: { pos: [14.5, 10.2, 15.0], target: [0, 0.8, 0] },
};

/**
 * Detects CPU/software WebGL renderers (SwiftShader, llvmpipe, WARP) via
 * WEBGL_debug_renderer_info so we scale rendering cost (DPR, AA, shadows,
 * frame pacing) without changing scene content or geometry detail.
 */
export function detectSoftwareWebGL(): {
  isSoftwareGl: boolean;
  gpuRenderer: string;
} {
  if (typeof document === 'undefined') {
    return { isSoftwareGl: true, gpuRenderer: 'SSR' };
  }
  const probe = document.createElement('canvas');
  const gl = probe.getContext('webgl2');
  if (!gl) {
    return { isSoftwareGl: true, gpuRenderer: 'WebGL2 Unavailable' };
  }
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpuRenderer = String(gl.getParameter(param) || 'Unknown GPU');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const isSoftwareGl =
    /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
  return { isSoftwareGl, gpuRenderer };
}

/**
 * Configures an existing game THREE.Texture for optimal WebGL PBR sampling:
 * - Separates sRGB albedo maps from linear data maps (normal, roughness, AO/ORM)
 * - Enables mipmapping + clamped anisotropic filtering for sharp grazing angles
 * - Shares wrapping and UV tiling cleanly without duplicating GPU textures
 */
export function configureGameTextureForWebGL(
  spec: TextureSlotMappingSpec,
  maxDeviceAnisotropy: number,
  isSoftwareGl: boolean,
): THREE.Texture {
  const { texture, role } = spec;

  // 1. Color space hygiene: only color/albedo maps decode from sRGB
  texture.colorSpace =
    role === 'albedo' ? THREE.SRGBColorSpace : THREE.NoColorSpace;

  // 2. Wrapping & UV tiling
  const wrap = spec.wrap ?? THREE.RepeatWrapping;
  texture.wrapS = wrap;
  texture.wrapT = wrap;
  if (spec.repeat) {
    texture.repeat.set(spec.repeat[0], spec.repeat[1]);
  }

  // 3. Mipmapping & hardware anisotropy (prevents shimmering on angled ground/scales)
  const useMipmaps = spec.generateMipmaps ?? true;
  texture.generateMipmaps = useMipmaps;
  texture.minFilter = useMipmaps
    ? THREE.LinearMipmapLinearFilter
    : THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = isSoftwareGl
    ? 1
    : Math.min(spec.anisotropy ?? 4, Math.max(1, maxDeviceAnisotropy));

  texture.needsUpdate = true;
  return texture;
}

/**
 * Binds an existing game ORM-packed texture set (Albedo + Normal + ORM where
 * R=AO, G=Roughness, B=Mask) onto a shared MeshStandardMaterial.
 * Sharing one material across InstancedMesh boulders keeps draw calls to 1.
 */
export function createMappedRockMaterial(
  propTextures: WorldPropPbrTextures,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): THREE.MeshStandardMaterial {
  const albedo = configureGameTextureForWebGL(
    {
      texture: propTextures.rockAlbedo,
      role: 'albedo',
      repeat: [2, 2],
      anisotropy: 4,
    },
    maxAnisotropy,
    isSoftwareGl,
  );
  const normal = configureGameTextureForWebGL(
    {
      texture: propTextures.rockNormal,
      role: 'data',
      repeat: [2, 2],
      anisotropy: 4,
    },
    maxAnisotropy,
    isSoftwareGl,
  );
  // Single ORM texture feeds BOTH aoMap (R channel) and roughnessMap (G channel)
  const orm = configureGameTextureForWebGL(
    {
      texture: propTextures.rockOrm,
      role: 'data',
      repeat: [2, 2],
      anisotropy: 4,
    },
    maxAnisotropy,
    isSoftwareGl,
  );

  return new THREE.MeshStandardMaterial({
    map: albedo,
    normalMap: normal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    aoMap: orm,
    aoMapIntensity: 0.72,
    roughnessMap: orm,
    roughness: 0.92,
    metalness: 0.04,
  });
}

function qualityToTextureScale(tier: QualityTier): TextureScale {
  if (tier === 'ultra') return 1;
  if (tier === 'balanced') return 0.5;
  return 0.25;
}

function resolveSkin(skinId?: string): SkinPalette {
  if (skinId) {
    const found = SKIN_CATALOG.find((s) => s.id === skinId);
    if (found) return found;
  }
  return SKIN_CATALOG[0];
}

export class DinoThreeAssetBoilerplate {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly controls: OrbitControls;
  public readonly assetManager: GameAssetManager;
  public readonly isSoftwareGl: boolean;

  private readonly container: HTMLElement;
  private readonly onStats?: (stats: ThreeBoilerplateStats) => void;
  private readonly clock = new THREE.Clock();
  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly keyLight: THREE.DirectionalLight;

  private qualityTier: QualityTier;
  private textureScale: TextureScale;
  private activeAnisotropy = 4;
  private species: SpeciesId;
  private skin: SkinPalette;

  // Managed scene assets & disposables
  private terrainMesh: THREE.Mesh | null = null;
  private terrainMaterial: THREE.MeshPhysicalMaterial | null = null;
  private contactShadowMesh: THREE.Mesh | null = null;
  private contactShadowMat: THREE.MeshBasicMaterial | null = null;
  private groundTexture: THREE.CanvasTexture | null = null;
  private contactShadowTexture: THREE.CanvasTexture | null = null;
  private propTextures: WorldPropPbrTextures | null = null;
  private rockMaterial: THREE.MeshStandardMaterial | null = null;
  private rockInstancedMeshes: THREE.InstancedMesh[] = [];
  private monolithMesh: THREE.InstancedMesh | null = null;
  private heroRig: DinosaurRig | null = null;
  private worldDisposables: Array<{ dispose: () => void }> = [];

  // Smooth damped camera transition state
  private cameraTargetPos: THREE.Vector3 | null = null;
  private cameraTargetLook: THREE.Vector3 | null = null;

  // Lifecycle & telemetry
  private frameId = 0;
  private running = false;
  private disposed = false;
  private elapsedSec = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private lastStatsEmit = 0;
  private resizeObserver: ResizeObserver | null = null;

  constructor(options: ThreeBoilerplateOptions) {
    this.container = options.container;
    this.onStats = options.onStats;
    this.qualityTier = options.initialQuality ?? 'balanced';
    this.textureScale = qualityToTextureScale(this.qualityTier);
    this.species = options.initialSpecies ?? 'trex';
    this.skin = resolveSkin(options.initialSkinId);

    const probe = detectSoftwareWebGL();
    this.isSoftwareGl = probe.isSoftwareGl;

    // 1. WebGLRenderer (modern color management, ACES Filmic, software-GL safe)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.renderer.setSize(width, height);
    this.container.appendChild(this.renderer.domElement);

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.activeAnisotropy = this.isSoftwareGl
      ? 1
      : this.qualityTier === 'ultra'
        ? Math.min(8, maxAniso)
        : this.qualityTier === 'balanced'
          ? Math.min(4, maxAniso)
          : 1;

    // 2. Scene, Horizon-Matched Fog & Studio Environment Map (RoomEnvironment + PMREM)
    this.scene = new THREE.Scene();
    const horizonHex = '#1A2426';
    this.scene.background = new THREE.Color(horizonHex);
    this.scene.fog = new THREE.FogExp2(horizonHex, 0.022);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.78;
    pmremGenerator.dispose();

    // 3. PerspectiveCamera & OrbitControls
    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.15, 180);
    this.camera.position.set(...CAMERA_PRESETS.hero.pos);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(...CAMERA_PRESETS.hero.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 3.2;
    this.controls.maxDistance = 26;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    // Cancel scripted camera glide immediately when the user takes manual control
    this.controls.addEventListener('start', () => {
      this.cameraTargetPos = null;
      this.cameraTargetLook = null;
    });
    this.controls.update();

    // 4. Balanced 3-Point Warm/Cool Outdoor Studio Lighting Rig (1 shadow caster)
    const hemiLight = new THREE.HemisphereLight('#9FD3F4', '#38462E', 0.85);
    hemiLight.position.set(0, 32, 0);
    this.scene.add(hemiLight);

    this.keyLight = new THREE.DirectionalLight('#FFE5B8', 2.45);
    this.keyLight.position.set(16, 22, 12);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.left = -16;
    this.keyLight.shadow.camera.right = 16;
    this.keyLight.shadow.camera.top = 16;
    this.keyLight.shadow.camera.bottom = -16;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 64;
    this.keyLight.shadow.bias = -0.0004;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    const rimLight = new THREE.DirectionalLight('#7BC0EE', 0.65);
    rimLight.position.set(-14, 10, -14);
    this.scene.add(rimLight);

    // 5. Asset Manager & Texture Mapping Bootstrap
    this.assetManager = new GameAssetManager();
    this.buildMappedWorldAssets();
    this.mountHeroDinosaur();

    // Pre-upload scene textures and pre-warm shaders on hardware GPUs
    void this.assetManager
      .awaitSceneTexturesReady(this.scene, this.renderer, this.isSoftwareGl)
      .then(() => {
        if (!this.disposed && !this.isSoftwareGl) {
          this.renderer.compile(this.scene, this.camera);
        }
        this.emitStatsNow();
      });

    // Responsive resize observer
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(this.container);
    } else {
      window.addEventListener('resize', this.handleResize);
    }
  }

  /**
   * Builds the sanctuary terrain disc, grounded contact shadow, and instanced
   * geological rock formations using existing game textures mapped via ORM
   * packing, sRGB/linear separation, and shared materials.
   */
  private buildMappedWorldAssets(): void {
    this.disposeWorldAssets();

    // Sync global procedural skin/bone texture budget with the active quality tier
    setProceduralTextureQuality(this.qualityTier, this.textureScale);
    updateSculptedTexturesAnisotropy(this.activeAnisotropy);

    // A. Terrain Ground Plane with existing multi-biome ORM-packed shader material
    this.groundTexture = createDownscaledGroundTexture(
      this.textureScale,
      this.activeAnisotropy,
    );
    configureGameTextureForWebGL(
      {
        texture: this.groundTexture,
        role: 'albedo',
        repeat: [16, 16],
        anisotropy: this.activeAnisotropy,
      },
      this.renderer.capabilities.getMaxAnisotropy(),
      this.isSoftwareGl,
    );

    const terrainGeo = new THREE.CircleGeometry(46, 64);
    terrainGeo.rotateX(-Math.PI / 2);
    // Provide uv2 channel so MeshPhysicalMaterial aoMap samples cleanly
    terrainGeo.setAttribute('uv2', terrainGeo.attributes.uv);

    // Subtle vertex-color radial biome variation (clearing -> mossy outer ring)
    const posAttr = terrainGeo.attributes.position;
    const colors = new Float32Array(posAttr.count * 3);
    const centerTint = new THREE.Color('#5E6E46');
    const midTint = new THREE.Color('#475A37');
    const edgeTint = new THREE.Color('#2E3A2C');
    for (let i = 0; i < posAttr.count; i++) {
      const dist = Math.hypot(posAttr.getX(i), posAttr.getZ(i));
      const t1 = THREE.MathUtils.clamp(dist / 14, 0, 1);
      const t2 = THREE.MathUtils.clamp((dist - 14) / 28, 0, 1);
      _color.copy(centerTint).lerp(midTint, t1).lerp(edgeTint, t2);
      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.terrainMaterial = createPrehistoricTerrainMaterial(
      this.groundTexture,
      this.worldDisposables,
      this.qualityTier,
    );
    this.terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMaterial);
    this.terrainMesh.receiveShadow = !this.isSoftwareGl;
    this.terrainMesh.name = 'boilerplate_terrain_ground';
    this.scene.add(this.terrainMesh);

    // B. Soft Contact Shadow Plane directly beneath hero dinosaur (Y = 0.025 prevents Z-fighting)
    this.contactShadowTexture = createDownscaledContactShadowTexture(
      this.textureScale,
    );
    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.62,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const shadowPlaneGeo = new THREE.PlaneGeometry(5.6, 5.6);
    shadowPlaneGeo.rotateX(-Math.PI / 2);
    this.contactShadowMesh = new THREE.Mesh(shadowPlaneGeo, this.contactShadowMat);
    this.contactShadowMesh.position.set(0, 0.025, 0);
    this.scene.add(this.contactShadowMesh);

    // C. Instanced Sculpted Rocks & Basalt Monoliths sharing 1 ORM-mapped PBR Material
    this.propTextures = createWorldPropPbrTextures(
      this.worldDisposables,
      this.qualityTier,
    );
    this.rockMaterial = createMappedRockMaterial(
      this.propTextures,
      this.renderer.capabilities.getMaxAnisotropy(),
      this.isSoftwareGl,
    );

    const rockVariants = createGeologicalRockVariants();
    const rockCountPerVariant = 10;

    rockVariants.forEach((geo, variantIdx) => {
      if (geo.attributes.uv && !geo.attributes.uv2) {
        geo.setAttribute('uv2', geo.attributes.uv);
      }
      const inst = new THREE.InstancedMesh(
        geo,
        this.rockMaterial!,
        rockCountPerVariant,
      );
      inst.castShadow = !this.isSoftwareGl;
      inst.receiveShadow = !this.isSoftwareGl;

      for (let i = 0; i < rockCountPerVariant; i++) {
        const idx = variantIdx * rockCountPerVariant + i;
        const angle = (idx / (rockVariants.length * rockCountPerVariant)) * Math.PI * 2 + variantIdx * 0.23;
        const radius = 8.2 + ((idx * 37) % 100) * 0.14;
        const sBase = 0.72 + ((idx * 53) % 100) * 0.0085;
        const sx = sBase * (0.9 + ((idx * 17) % 20) * 0.01);
        const sy = sBase * (0.75 + ((idx * 29) % 30) * 0.012);
        const sz = sBase * (0.9 + ((idx * 13) % 20) * 0.01);

        _vec3A.set(Math.cos(angle) * radius, -0.08, Math.sin(angle) * radius);
        _quat.setFromAxisAngle(_upAxis, (idx * 1.618) % (Math.PI * 2));
        _scale.set(sx, sy, sz);
        _mat4.compose(_vec3A, _quat, _scale);
        inst.setMatrixAt(i, _mat4);

        // Subtle per-instance geological tint variation
        const shade = 0.84 + ((idx * 41) % 32) * 0.01;
        _color.setRGB(shade, shade * 0.98, shade * 0.94);
        inst.setColorAt(i, _color);
      }

      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      this.scene.add(inst);
      this.rockInstancedMeshes.push(inst);
    });

    // D. Outer Basalt Monolith Ring (natural outdoor perimeter framing the horizon)
    const monolithGeo = createColumnarBasaltMonolithGeometry();
    if (monolithGeo.attributes.uv && !monolithGeo.attributes.uv2) {
      monolithGeo.setAttribute('uv2', monolithGeo.attributes.uv);
    }
    const monolithCount = 14;
    const monolithInst = new THREE.InstancedMesh(
      monolithGeo,
      this.rockMaterial,
      monolithCount,
    );
    monolithInst.castShadow = !this.isSoftwareGl;
    monolithInst.receiveShadow = !this.isSoftwareGl;

    for (let i = 0; i < monolithCount; i++) {
      const ang = (i / monolithCount) * Math.PI * 2 + 0.14;
      const dist = 21 + (i % 3) * 3.4;
      const hScale = 1.15 + ((i * 31) % 10) * 0.09;
      const wScale = 0.92 + ((i * 19) % 8) * 0.05;
      _vec3A.set(Math.cos(ang) * dist, -0.15, Math.sin(ang) * dist);
      _quat.setFromAxisAngle(_upAxis, ang + Math.PI * 0.5);
      _scale.set(wScale, hScale, wScale);
      _mat4.compose(_vec3A, _quat, _scale);
      monolithInst.setMatrixAt(i, _mat4);
      _color.setRGB(0.76, 0.78, 0.8);
      monolithInst.setColorAt(i, _color);
    }
    monolithInst.instanceMatrix.needsUpdate = true;
    if (monolithInst.instanceColor) monolithInst.instanceColor.needsUpdate = true;
    monolithInst.computeBoundingSphere();
    this.scene.add(monolithInst);
    this.monolithMesh = monolithInst;
  }

  /**
   * Instantiates the selected articulated 3D Dinosaur Rig using the game's
   * procedural PBR skin, bone, membrane, and eye texture pipeline.
   */
  private mountHeroDinosaur(): void {
    if (this.heroRig) {
      this.scene.remove(this.heroRig.root);
      this.heroRig.dispose();
      this.heroRig = null;
    }

    const rig = createDinosaurRig(
      this.species,
      this.skin,
      this.activeAnisotropy,
      !this.isSoftwareGl,
      undefined,
      false,
    );
    rig.root.position.set(0, 0, 0);
    rig.root.rotation.y = Math.PI * 0.18;
    this.scene.add(rig.root);
    this.heroRig = rig;
  }

  public setSpecies(species: SpeciesId): void {
    if (this.species === species || this.disposed) return;
    this.species = species;
    this.mountHeroDinosaur();
    this.emitStatsNow();
  }

  public setSkin(skinId: string): void {
    const next = resolveSkin(skinId);
    if (this.skin.id === next.id || this.disposed) return;
    this.skin = next;
    this.mountHeroDinosaur();
    this.emitStatsNow();
  }

  public setQualityTier(tier: QualityTier): void {
    if (this.qualityTier === tier || this.disposed) return;
    this.qualityTier = tier;
    this.textureScale = qualityToTextureScale(tier);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.activeAnisotropy = this.isSoftwareGl
      ? 1
      : tier === 'ultra'
        ? Math.min(8, maxAniso)
        : tier === 'balanced'
          ? Math.min(4, maxAniso)
          : 1;

    if (!this.isSoftwareGl) {
      const maxDpr = tier === 'ultra' ? 2 : tier === 'balanced' ? 1.5 : 1;
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      const shadowsOn = tier !== 'lite';
      this.renderer.shadowMap.enabled = shadowsOn;
      this.keyLight.castShadow = shadowsOn;
    }

    this.buildMappedWorldAssets();
    this.mountHeroDinosaur();
    this.emitStatsNow();
  }

  public focusCameraPreset(preset: BoilerplateCameraPreset): void {
    const cfg = CAMERA_PRESETS[preset];
    this.cameraTargetPos = new THREE.Vector3(...cfg.pos);
    this.cameraTargetLook = new THREE.Vector3(...cfg.target);
  }

  public start(): void {
    if (this.running || this.disposed) return;
    this.running = true;
    this.clock.start();
    this.tick();
  }

  public stop(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.frameId = 0;
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed || !this.running) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (!this.running || this.disposed) return;

    const delta = Math.min(0.05, this.clock.getDelta());
    this.elapsedSec += delta;

    // 1. Animate hero dinosaur idle breathing & subtle organic stance
    if (this.heroRig) {
      animateDinosaurRig(this.heroRig, {
        time: this.elapsedSec,
        speedRatio: 0.14,
        attackAnim: 0,
        roarAnim: 0,
        drinkAnim: 0,
        inWater: false,
      });
    }

    // 2. Advance wind/magma uniforms shared by world prop materials
    if (this.propTextures) {
      this.propTextures.windTimeUniform.value = this.elapsedSec;
      this.propTextures.magmaTimeUniform.value = this.elapsedSec;
    }

    // 3. Exponentially damped camera preset glide (cancels on arrival or user drag)
    if (this.cameraTargetPos && this.cameraTargetLook) {
      this.camera.position.x = THREE.MathUtils.damp(
        this.camera.position.x,
        this.cameraTargetPos.x,
        6.5,
        delta,
      );
      this.camera.position.y = THREE.MathUtils.damp(
        this.camera.position.y,
        this.cameraTargetPos.y,
        6.5,
        delta,
      );
      this.camera.position.z = THREE.MathUtils.damp(
        this.camera.position.z,
        this.cameraTargetPos.z,
        6.5,
        delta,
      );

      this.controls.target.x = THREE.MathUtils.damp(
        this.controls.target.x,
        this.cameraTargetLook.x,
        6.5,
        delta,
      );
      this.controls.target.y = THREE.MathUtils.damp(
        this.controls.target.y,
        this.cameraTargetLook.y,
        6.5,
        delta,
      );
      this.controls.target.z = THREE.MathUtils.damp(
        this.controls.target.z,
        this.cameraTargetLook.z,
        6.5,
        delta,
      );

      _vec3B.copy(this.camera.position).sub(this.cameraTargetPos);
      if (_vec3B.lengthSq() < 0.0025) {
        this.camera.position.copy(this.cameraTargetPos);
        this.controls.target.copy(this.cameraTargetLook);
        this.cameraTargetPos = null;
        this.cameraTargetLook = null;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    // 4. Rolling FPS & GPU stats emission
    this.fpsFrames++;
    this.fpsAccum += delta;
    if (this.fpsAccum >= 0.45) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }
    const now = performance.now();
    if (now - this.lastStatsEmit >= 250) {
      this.lastStatsEmit = now;
      this.emitStatsNow();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private emitStatsNow(): void {
    if (!this.onStats || this.disposed) return;
    this.onStats({
      fps: this.currentFps,
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      texturesInGpu: this.renderer.info.memory.textures,
      geometriesInGpu: this.renderer.info.memory.geometries,
      anisotropy: this.activeAnisotropy,
      isSoftwareGl: this.isSoftwareGl,
      qualityTier: this.qualityTier,
      textureScale: this.textureScale,
      species: this.species,
      skinName: this.skin.name,
    });
  }

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  private disposeWorldAssets(): void {
    if (this.terrainMesh) {
      this.scene.remove(this.terrainMesh);
      this.terrainMesh.geometry.dispose();
      this.terrainMesh = null;
    }
    if (this.terrainMaterial) {
      this.terrainMaterial.dispose();
      this.terrainMaterial = null;
    }
    if (this.contactShadowMesh) {
      this.scene.remove(this.contactShadowMesh);
      this.contactShadowMesh.geometry.dispose();
      this.contactShadowMesh = null;
    }
    if (this.contactShadowMat) {
      this.contactShadowMat.dispose();
      this.contactShadowMat = null;
    }
    if (this.groundTexture) {
      this.groundTexture.dispose();
      this.groundTexture = null;
    }
    if (this.contactShadowTexture) {
      this.contactShadowTexture.dispose();
      this.contactShadowTexture = null;
    }
    for (let i = 0; i < this.rockInstancedMeshes.length; i++) {
      const m = this.rockInstancedMeshes[i];
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.rockInstancedMeshes.length = 0;

    if (this.monolithMesh) {
      this.scene.remove(this.monolithMesh);
      this.monolithMesh.geometry.dispose();
      this.monolithMesh = null;
    }
    if (this.rockMaterial) {
      this.rockMaterial.dispose();
      this.rockMaterial = null;
    }
    for (let i = 0; i < this.worldDisposables.length; i++) {
      this.worldDisposables[i].dispose();
    }
    this.worldDisposables.length = 0;
    this.propTextures = null;
  }

  public dispose(): void {
    this.disposed = true;
    this.stop();

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    } else {
      window.removeEventListener('resize', this.handleResize);
    }

    if (this.heroRig) {
      this.scene.remove(this.heroRig.root);
      this.heroRig.dispose();
      this.heroRig = null;
    }

    this.disposeWorldAssets();
    this.assetManager.dispose();
    this.controls.dispose();
    this.envRT.dispose();
    this.renderer.dispose();

    const dom = this.renderer.domElement;
    if (dom.parentElement) {
      dom.parentElement.removeChild(dom);
    }
  }
}
