import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  createDefaultPhysicsIkConfig,
  createDefaultSmartMaterial,
  SKIN_CATALOG,
  SkinPalette,
  SmartMaterialConfig,
  SpeciesId,
} from '../types';
import {
  createDinoIkState,
  DinoIkState,
  resetDinoIkState,
  solveDinosaurIk,
} from '../ikEngine';
import {
  AnatomyTuningParams,
  DEFAULT_ANATOMY_TUNING,
} from '../model/anatomyTuning';
import {
  DEFAULT_MATERIAL_TUNING,
  MaterialTuningParams,
} from '../model/materialTuning';
import {
  applyLiveMaterialTuningToRig,
  getSoftBodyHeatmapMaterial,
  getUvCheckerMaterial,
} from '../model/proceduralTextures';
import { DinosaurRig, ProceduralPartBinding } from '../model/modelTypes';
import {
  applySkinToRig,
  createDinosaurRig,
  disposeSculptedPartCache,
} from '../model/rigAssembler';
import { setRuntimeScultaDinoOverride } from '../model/scultaDinoBuilder';
import {
  disposeScultaAccessoryThreeGroup,
  type ScultaParsedPart,
} from '../model/scultaGlbParser';
import type {
  ScultaAccessoryMountTransform,
  ScultaAccessoryPivot,
} from './scultaPresets';
import {
  createStudioHdrEnvironment,
  STUDIO_LIGHTING_PRESETS,
  StudioLightingPresetId,
} from './hdrEnvironments';
import {
  applyBonePoseToRig,
  bakeGameAnimToClip,
  buildGameAnimParams,
  DinoAnimClip,
  DinoBonePose,
  evaluateClipWithMotionTiming,
  GAME_PREVIEW_ANIMS,
  GamePreviewAnimId,
  resetRigToNeutral,
  ZERO_BONE_POSE,
} from './animationStudio';
import { animateDinosaurRig } from '../model/rigAnimator';
import {
  ALL_INSPECTOR_TARGETS,
  applySplinePointToDinoTuning,
  buildDinoSplineControlPoints,
  getInspectorTarget,
} from '../inspector/registry';
import {
  evaluateCanvasSilhouetteIoU,
  exportSplinePointsToTypeScript,
  getBlueprintDataUrl,
} from '../inspector/referenceBridge';
import { runSevenUniversalLawsAudit } from '../inspector/sevenLawsAudit';
import {
  DinoBridgeAPI,
  InspectorTarget,
  MeshRefinementAuditReport,
  OverlayConfig,
  QaSnapshotFrame,
  SilhouetteEvaluationResult,
  SplineControlPoint,
  SplinePointCategory,
  TargetInstance,
} from '../inspector/types';

export type StudioIsolationMode = 'assembly' | 'ghost_context' | 'solo_isolated';
export type StudioShadingMode =
  | 'pbr'
  | 'uv_checker'
  | 'soft_regions'
  | 'clay'
  | 'normals'
  | 'silhouette';
export type StudioCameraPreset =
  | 'three_quarter'
  | 'front'
  | 'side'
  | 'top'
  | 'back'
  | 'frame';

export type MaterialChannelKey = 'skin' | 'bone' | 'membrane' | 'eye' | 'mouth';

export interface StudioChannelsState {
  skin: boolean;
  bone: boolean;
  membrane: boolean;
  eye: boolean;
  mouth: boolean;
}

export interface StudioOverlaysState {
  wireframe: boolean;
  normals: boolean;
  pivots: boolean;
  bounds: boolean;
  grid: boolean;
  skeleton: boolean;
}

export interface StudioPoseState {
  jawOpen: number; // 0..1
  tailSwing: number; // -1..1
  limbFlex: number; // -1..1
  turntable: boolean;
}

export interface StudioDofState {
  enabled: boolean;
  autoFocus: boolean;
  focusDistance: number;
  aperture: number;
  maxBlur: number;
}

export const DEFAULT_STUDIO_DOF: StudioDofState = {
  enabled: false,
  autoFocus: true,
  focusDistance: 6.2,
  aperture: 0.00055,
  maxBlur: 0.01,
};

export type StudioAnimMode = 'keyframe' | 'game_preview';

export interface StudioAnimationPlaybackConfig {
  active: boolean;
  mode: StudioAnimMode;
  playing: boolean;
  speed: number;
  normalizedTime: number;
  clip: DinoAnimClip | null;
  livePoseOverride: DinoBonePose | null;
  gameAnimId: GamePreviewAnimId;
  gameMuscleSim: number;
}

export interface StudioLightingState {
  presetId: StudioLightingPresetId;
  lightRotationDeg: number; // 0..360
  envIntensity: number; // 0.2..2.0
  exposure: number; // 0.7..1.6
}

export const DEFAULT_STUDIO_LIGHTING: StudioLightingState = {
  presetId: 'neutral_studio',
  lightRotationDeg: 0,
  envIntensity: STUDIO_LIGHTING_PRESETS.neutral_studio.defaultEnvIntensity,
  exposure: STUDIO_LIGHTING_PRESETS.neutral_studio.defaultExposure,
};

export interface StudioPartSummary {
  instanceId: string;
  partKey: string;
  label: string;
  side: 'center' | 'left' | 'right';
  triangles: number;
  vertices: number;
  extentX: number;
  extentY: number;
  extentZ: number;
  channels: MaterialChannelKey[];
}

export interface StudioTelemetry {
  species: SpeciesId;
  targetId: string;
  targetName: string;
  targetCategory: string;
  variant: string;
  isDinoSpecies: boolean;
  totalParts: number;
  totalTriangles: number;
  totalVertices: number;
  selectedInstanceId: string | null;
  activeLabel: string;
  activeTriangles: number;
  activeVertices: number;
  extentX: number;
  extentY: number;
  extentZ: number;
  parts: StudioPartSummary[];
  controlPoints: SplineControlPoint[];
  auditReport: MeshRefinementAuditReport | null;
  contextLost: boolean;
}

const SPLINE_GIZMO_COLORS: Record<SplinePointCategory, number> = {
  width: 0x38bdf8,
  height: 0x34d399,
  camber: 0xfbbf24,
  dorsal_crest: 0xf43f5e,
  anal_crest: 0xa855f7,
};

interface PivotRecord {
  group: THREE.Group;
  basePos: THREE.Vector3;
  explodeDir: THREE.Vector3;
  gizmo: THREE.Group;
}

function makeStudioSmartConfig(species: SpeciesId): SmartMaterialConfig {
  return {
    ...createDefaultSmartMaterial(species),
    surfaceMode: 'sculpted_3d',
    inspectMode: 'final',
    pipelineStage: 'final',
    showSkeleton: false,
  };
}

const BG_COLOR = 0x1b1e23;

export class StudioViewportController {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private pmremGenerator: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget;
  private hemiLight: THREE.HemisphereLight;
  private lightRigGroup: THREE.Group;
  private keyLight: THREE.DirectionalLight;
  private fillLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private composer: EffectComposer | null = null;
  private bokehPass: BokehPass | null = null;
  private dof: StudioDofState = { ...DEFAULT_STUDIO_DOF };
  private activeTouchPointers = new Set<number>();
  private multiTouchGesture = false;

  private isSoftwareGl = false;
  private maxAnisotropy = 4;
  private contextLost = false;
  private disposed = false;
  private rafId: number | null = null;
  private swTimer: ReturnType<typeof setTimeout> | null = null;
  private lastFrameTime = 0;

  private gridGroup: THREE.Group;
  private shadowFloor: THREE.Mesh;
  private rigHolder: THREE.Group;
  private rig: DinosaurRig | null = null;
  private customInstance: TargetInstance | null = null;
  private activeTarget: InspectorTarget;
  private activeVariant: string;
  private pivotRecords: PivotRecord[] = [];
  private wireframeOverlayGroup: THREE.Group;
  private normalNeedlesGroup: THREE.Group;
  private boundsHelper: THREE.Box3Helper;
  private scultaAccessoryGroup: THREE.Group | null = null;
  private scultaAccessoryPivot: ScultaAccessoryPivot = 'headPivot';
  private scultaAccessoryTransform: ScultaAccessoryMountTransform = {
    pos: [0, 0, 0],
    rotDeg: [0, 0, 0],
    scale: 1,
  };

  // 3D Spline Control Handles & Realtime Reference Bridge
  private splineGizmoGroup: THREE.Group;
  private splineGizmoSphereGeo: THREE.SphereGeometry;
  private splineHandlesVisible = false;
  private activeControlPoints: SplineControlPoint[] = [];
  private draggingSplinePointId: string | null = null;
  private dragStartClientY = 0;
  private dragStartClientX = 0;
  private dragStartValue = 1.0;
  private overlayConfig: OverlayConfig = {
    enabled: false,
    imageUrl: '',
    blueprintId: 'trex_side',
    opacity: 0.5,
    view: 'side',
    scale: 1.0,
    offsetX: 0,
    offsetY: 0,
    showDiffHeatmap: false,
  };
  private capturedQaAnglesCount = 0;
  private latestAuditReport: MeshRefinementAuditReport | null = null;

  // Shared diagnostic materials
  private clayMat: THREE.MeshStandardMaterial;
  private normalMat: THREE.MeshNormalMaterial;
  private silhouetteMat: THREE.MeshBasicMaterial;
  private ghostMat: THREE.MeshStandardMaterial;
  private wireMat: THREE.MeshBasicMaterial;
  private wireSelectedMat: THREE.MeshBasicMaterial;
  private normalLineMat: THREE.LineBasicMaterial;
  private pivotSphereGeo: THREE.SphereGeometry;
  private pivotSphereMat: THREE.MeshBasicMaterial;
  private pivotAxisMats: {
    x: THREE.LineBasicMaterial;
    y: THREE.LineBasicMaterial;
    z: THREE.LineBasicMaterial;
  };
  private pivotAxisGeos: {
    x: THREE.BufferGeometry;
    y: THREE.BufferGeometry;
    z: THREE.BufferGeometry;
  };

  // Current design state
  private species: SpeciesId = 'trex';
  private skin!: SkinPalette;
  private tuning: AnatomyTuningParams = { ...DEFAULT_ANATOMY_TUNING };
  private materialTuning: MaterialTuningParams = { ...DEFAULT_MATERIAL_TUNING };
  private lighting: StudioLightingState = { ...DEFAULT_STUDIO_LIGHTING };
  private selectedInstanceId: string | null = null;
  private isolationMode: StudioIsolationMode = 'assembly';
  private shadingMode: StudioShadingMode = 'pbr';
  private explodeTarget = 0;
  private explodeCurrent = 0;
  private channels: StudioChannelsState = {
    skin: true,
    bone: true,
    membrane: true,
    eye: true,
    mouth: true,
  };
  private overlays: StudioOverlaysState = {
    wireframe: false,
    normals: false,
    pivots: false,
    bounds: false,
    grid: true,
    skeleton: false,
  };
  private pose: StudioPoseState = {
    jawOpen: 0.14,
    tailSwing: 0,
    limbFlex: 0,
    turntable: false,
  };
  private animConfig: StudioAnimationPlaybackConfig = {
    active: false,
    mode: 'keyframe',
    playing: false,
    speed: 1,
    normalizedTime: 0,
    clip: null,
    livePoseOverride: null,
    gameAnimId: 'idle',
    gameMuscleSim: 0.72,
  };
  private animElapsedSec = 0;
  private animEvalPose: DinoBonePose = { ...ZERO_BONE_POSE };
  private lastAnimUiEmit = 0;
  private studioIkState: DinoIkState | null = null;
  private studioIkConfig = {
    ...createDefaultPhysicsIkConfig(),
    lookAtEnabled: false,
    wuxiaCombatEnabled: false,
  };
  private lastStudioDt = 1 / 60;
  private studioFlatHeight = () => 0;
  private studioFlatNormal = (_x: number, _z: number, out: THREE.Vector3) =>
    out.set(0, 1, 0);

  // Smooth damped camera & solo-centering transitions
  private camAnimActive = false;
  private camDesiredPos = new THREE.Vector3(5.2, 3.0, 5.4);
  private camDesiredTarget = new THREE.Vector3(0, 1.5, 0);
  private rigOffsetTarget = new THREE.Vector3(0, 0, 0);
  private rigOffsetCurrent = new THREE.Vector3(0, 0, 0);
  private keyLightWorldDir = new THREE.Vector3(0.54, 0.72, 0.43).normalize();

  // Reusable scratch objects (zero GC in loop)
  private scratchBox = new THREE.Box3();
  private scratchSize = new THREE.Vector3();
  private scratchCenter = new THREE.Vector3();
  private scratchRaycaster = new THREE.Raycaster();
  private scratchPointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private lastHoverCheck = 0;

  // Callbacks
  private onTelemetry: (t: StudioTelemetry) => void;
  private onPartSelect: (instanceId: string | null) => void;
  private onAnimTimeUpdate?: (normalizedTime: number, playing: boolean) => void;
  private onBridgeStateSync?: (state: {
    targetId?: string;
    variant?: string;
    tuning?: AnatomyTuningParams;
    overlay?: OverlayConfig;
    handlesVisible?: boolean;
  }) => void;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    initialSpecies: SpeciesId,
    initialSkin: SkinPalette,
    initialTuning: AnatomyTuningParams,
    initialMaterialTuning: MaterialTuningParams,
    callbacks: {
      onTelemetry: (t: StudioTelemetry) => void;
      onPartSelect: (instanceId: string | null) => void;
      onAnimTimeUpdate?: (normalizedTime: number, playing: boolean) => void;
      onBridgeStateSync?: (state: {
        targetId?: string;
        variant?: string;
        tuning?: AnatomyTuningParams;
        overlay?: OverlayConfig;
        handlesVisible?: boolean;
      }) => void;
    },
    initialTargetId?: string,
    initialVariant?: string,
  ) {
    this.container = container;
    this.species = initialSpecies;
    this.skin = initialSkin;
    this.activeTarget = getInspectorTarget(initialTargetId ?? initialSpecies);
    this.activeVariant =
      initialVariant ||
      (this.activeTarget.isDinoSpecies
        ? initialSkin.id
        : this.activeTarget.variants[0]?.id ?? 'default');
    this.overlayConfig.blueprintId = this.activeTarget.defaultBlueprintId;
    this.tuning = { ...initialTuning };
    this.materialTuning = { ...initialMaterialTuning };
    this.onTelemetry = callbacks.onTelemetry;
    this.onPartSelect = callbacks.onPartSelect;
    this.onAnimTimeUpdate = callbacks.onAnimTimeUpdate;
    this.onBridgeStateSync = callbacks.onBridgeStateSync;

    // Detect software WebGL safely before configuring renderer
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const glRenderer = dbg
      ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '')
      : '';
    this.isSoftwareGl = /SwiftShader|llvmpipe|SoftPipe|Software/i.test(glRenderer);

    const dpr = Math.min(window.devicePixelRatio || 1, this.isSoftwareGl ? 1 : 2);
    const initW = Math.max(1, container.clientWidth);
    const initH = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(dpr);
    renderer.setSize(initW, initH);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !this.isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.renderer = renderer;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.outline = 'none';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    // Scene & Procedural HDR Studio IBL
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(BG_COLOR);
    this.scene = scene;

    this.pmremGenerator = new THREE.PMREMGenerator(renderer);
    this.envRT = createStudioHdrEnvironment(
      this.pmremGenerator,
      this.lighting.presetId,
    );
    scene.environment = this.envRT.texture;
    scene.environmentIntensity = this.lighting.envIntensity;

    // Camera & OrbitControls (with mobile two-finger pinch-to-zoom enabled)
    const aspect = initW / initH;
    this.camera = new THREE.PerspectiveCamera(40, aspect, 0.08, 120);
    this.camera.position.set(5.4, 2.9, 5.2);

    const controls = new OrbitControls(this.camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.085;
    controls.enableZoom = true;
    controls.zoomSpeed = 1.15;
    controls.minDistance = 0.55;
    controls.maxDistance = 24;
    controls.maxPolarAngle = Math.PI * 0.94;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.target.set(0, 1.45, 0);
    controls.addEventListener('start', () => {
      this.camAnimActive = false;
    });
    this.controls = controls;

    // Hardware Depth of Field (BokehPass) pipeline
    if (!this.isSoftwareGl) {
      try {
        const composer = new EffectComposer(renderer);
        composer.setPixelRatio(dpr);
        composer.setSize(initW, initH);
        const renderPass = new RenderPass(scene, this.camera);
        composer.addPass(renderPass);

        const bokehPass = new BokehPass(scene, this.camera, {
          focus: this.dof.focusDistance,
          aperture: this.dof.aperture,
          maxblur: this.dof.maxBlur,
        });
        composer.addPass(bokehPass);
        const outputPass = new OutputPass();
        composer.addPass(outputPass);

        this.composer = composer;
        this.bokehPass = bokehPass;
      } catch {
        this.composer = null;
        this.bokehPass = null;
      }
    }

    // Rotatable 3-point Blender-style studio lighting rig + hemisphere fill
    this.hemiLight = new THREE.HemisphereLight(0xdce6f5, 0x262a33, 0.56);
    scene.add(this.hemiLight);

    this.lightRigGroup = new THREE.Group();
    scene.add(this.lightRigGroup);

    this.keyLight = new THREE.DirectionalLight(0xfff7ed, 2.05);
    this.keyLight.position.set(7.5, 11.0, 7.2);
    if (!this.isSoftwareGl) {
      this.keyLight.castShadow = true;
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 32;
      const d = 6.5;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0005;
      this.keyLight.shadow.normalBias = 0.025;
    }
    this.lightRigGroup.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0x9cc2eb, 0.72);
    this.fillLight.position.set(-8.2, 4.6, 4.4);
    this.lightRigGroup.add(this.fillLight);

    this.rimLight = new THREE.DirectionalLight(0xf6dcb8, 1.05);
    this.rimLight.position.set(-3.5, 6.8, -8.6);
    this.lightRigGroup.add(this.rimLight);

    this.applyLightingRigImmediate(false);

    // Calibrated Blender-style metric studio floor grid + X/Z origin axes
    this.gridGroup = this.createStudioGrid();
    scene.add(this.gridGroup);

    const floorGeo = new THREE.PlaneGeometry(24, 24);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.ShadowMaterial({ opacity: 0.34 });
    this.shadowFloor = new THREE.Mesh(floorGeo, floorMat);
    this.shadowFloor.position.y = -0.002;
    this.shadowFloor.receiveShadow = !this.isSoftwareGl;
    scene.add(this.shadowFloor);

    // Shared diagnostic materials
    this.clayMat = new THREE.MeshStandardMaterial({
      color: 0xbcb4aa,
      roughness: 0.56,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    this.normalMat = new THREE.MeshNormalMaterial({
      side: THREE.DoubleSide,
    });
    this.silhouetteMat = new THREE.MeshBasicMaterial({
      color: 0x090b0f,
      side: THREE.DoubleSide,
    });
    this.ghostMat = new THREE.MeshStandardMaterial({
      color: 0x7a90ad,
      roughness: 0.65,
      metalness: 0.05,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.wireMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.38,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.wireSelectedMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      wireframe: true,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.normalLineMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.82,
    });
    this.pivotSphereGeo = new THREE.SphereGeometry(0.055, 12, 10);
    this.pivotSphereMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    });
    this.pivotAxisMats = {
      x: new THREE.LineBasicMaterial({ color: 0xef4444, depthTest: false }),
      y: new THREE.LineBasicMaterial({ color: 0x22c55e, depthTest: false }),
      z: new THREE.LineBasicMaterial({ color: 0x3b82f6, depthTest: false }),
    };
    const mkAxis = (x: number, y: number, z: number) =>
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(x, y, z),
      ]);
    this.pivotAxisGeos = {
      x: mkAxis(0.28, 0, 0),
      y: mkAxis(0, 0.28, 0),
      z: mkAxis(0, 0, 0.28),
    };

    // Rig holder & overlay groups
    this.rigHolder = new THREE.Group();
    scene.add(this.rigHolder);

    this.wireframeOverlayGroup = new THREE.Group();
    this.wireframeOverlayGroup.visible = false;
    scene.add(this.wireframeOverlayGroup);

    this.normalNeedlesGroup = new THREE.Group();
    this.normalNeedlesGroup.visible = false;
    scene.add(this.normalNeedlesGroup);

    this.boundsHelper = new THREE.Box3Helper(new THREE.Box3(), 0x60a5fa);
    this.boundsHelper.visible = false;
    scene.add(this.boundsHelper);

    this.splineGizmoGroup = new THREE.Group();
    this.splineGizmoGroup.visible = false;
    this.rigHolder.add(this.splineGizmoGroup);
    this.splineGizmoSphereGeo = new THREE.SphereGeometry(0.085, 16, 12);

    // Build initial rig / target
    this.rebuildRig(true);
    this.registerGlobalBridge();

    // Events
    renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    renderer.domElement.addEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
    );

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);
    }
    window.addEventListener('resize', this.handleResize);

    // Start loop
    this.lastFrameTime = performance.now();
    this.scheduleNextFrame();
  }

  private getActiveRootObject(): THREE.Object3D | null {
    if (this.rig) return this.rig.root;
    if (this.customInstance) return this.customInstance.group;
    return null;
  }

  private createStudioGrid(): THREE.Group {
    const g = new THREE.Group();
    const major = new THREE.GridHelper(16, 16, 0x3a404d, 0x262a33);
    major.position.y = 0;
    g.add(major);

    // Blender-style red X axis and blue Z axis centerlines
    const xGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-8, 0.002, 0),
      new THREE.Vector3(8, 0.002, 0),
    ]);
    const zGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.002, -8),
      new THREE.Vector3(0, 0.002, 8),
    ]);
    const xLine = new THREE.Line(
      xGeo,
      new THREE.LineBasicMaterial({ color: 0x993e44, transparent: true, opacity: 0.72 }),
    );
    const zLine = new THREE.Line(
      zGeo,
      new THREE.LineBasicMaterial({ color: 0x3b6ca8, transparent: true, opacity: 0.72 }),
    );
    g.add(xLine, zLine);
    return g;
  }

  private createPivotGizmo(): THREE.Group {
    const g = new THREE.Group();
    g.visible = this.overlays.pivots;
    g.userData.isStudioOverlay = true;
    const sphere = new THREE.Mesh(this.pivotSphereGeo, this.pivotSphereMat);
    sphere.renderOrder = 20;
    const lx = new THREE.Line(this.pivotAxisGeos.x, this.pivotAxisMats.x);
    const ly = new THREE.Line(this.pivotAxisGeos.y, this.pivotAxisMats.y);
    const lz = new THREE.Line(this.pivotAxisGeos.z, this.pivotAxisMats.z);
    lx.renderOrder = 21;
    ly.renderOrder = 21;
    lz.renderOrder = 21;
    g.add(sphere, lx, ly, lz);
    return g;
  }

  private clearRig(): void {
    if (this.scultaAccessoryGroup && this.scultaAccessoryGroup.parent) {
      this.scultaAccessoryGroup.parent.remove(this.scultaAccessoryGroup);
    }
    if (this.rig) {
      this.rigHolder.remove(this.rig.root);
      this.rig.dispose();
      this.rig = null;
    }
    this.studioIkState = null;
    if (this.customInstance) {
      this.rigHolder.remove(this.customInstance.group);
      this.customInstance.dispose();
      this.customInstance = null;
    }
    this.pivotRecords = [];
    this.clearOverlayGroup(this.wireframeOverlayGroup, false);
    this.clearOverlayGroup(this.normalNeedlesGroup, true);
    this.clearSplineGizmos();
  }

  private clearSplineGizmos(): void {
    while (this.splineGizmoGroup.children.length > 0) {
      const child = this.splineGizmoGroup.children[
        this.splineGizmoGroup.children.length - 1
      ] as THREE.Mesh;
      this.splineGizmoGroup.remove(child);
      if (child.material) {
        (child.material as THREE.Material).dispose();
      }
    }
  }

  private rebuildSplineGizmos(): void {
    this.clearSplineGizmos();
    const root = this.getActiveRootObject();
    if (!root) {
      this.activeControlPoints = [];
      return;
    }

    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);

    if (this.rig && this.activeTarget.isDinoSpecies) {
      this.activeControlPoints = buildDinoSplineControlPoints(
        this.species,
        this.tuning,
        box,
      );
    } else if (this.customInstance) {
      this.activeControlPoints = this.customInstance.controlPoints;
    } else {
      this.activeControlPoints = [];
    }

    for (const pt of this.activeControlPoints) {
      const colorHex = SPLINE_GIZMO_COLORS[pt.category] ?? 0x38bdf8;
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        depthTest: false,
        transparent: true,
        opacity: 0.94,
      });
      const sphere = new THREE.Mesh(this.splineGizmoSphereGeo, mat);
      sphere.position.copy(pt.worldPos);
      sphere.renderOrder = 30;
      sphere.userData.splinePointId = pt.id;
      this.splineGizmoGroup.add(sphere);
    }

    this.splineGizmoGroup.visible = this.splineHandlesVisible;
  }

  private clearOverlayGroup(group: THREE.Group, disposeGeo: boolean): void {
    while (group.children.length > 0) {
      const child = group.children[group.children.length - 1];
      group.remove(child);
      if (disposeGeo && (child as THREE.LineSegments).geometry) {
        (child as THREE.LineSegments).geometry.dispose();
      }
    }
  }

  private rebuildRig(frameCamera = false): void {
    this.clearRig();

    if (this.activeTarget.isDinoSpecies) {
      const rig = createDinosaurRig(
        this.species,
        this.skin,
        this.maxAnisotropy,
        !this.isSoftwareGl,
        makeStudioSmartConfig(this.species),
        false,
        this.tuning,
        true,
        this.materialTuning,
      );
      rig.contactShadow.visible = false;
      this.rig = rig;
      this.studioIkState = createDinoIkState(rig);
      this.rigHolder.add(rig.root);

      if (
        this.selectedInstanceId &&
        !rig.proceduralBindings.some(
          (b) => b.instanceId === this.selectedInstanceId,
        )
      ) {
        this.selectedInstanceId = null;
        this.onPartSelect(null);
      }

      const seenPivots = new Set<THREE.Group>();
      for (const pb of rig.proceduralBindings) {
        if (seenPivots.has(pb.pivotGroup)) continue;
        seenPivots.add(pb.pivotGroup);
        const gizmo = this.createPivotGizmo();
        pb.pivotGroup.add(gizmo);
        this.pivotRecords.push({
          group: pb.pivotGroup,
          basePos: pb.pivotGroup.position.clone(),
          explodeDir: new THREE.Vector3(
            pb.explodeDir[0],
            pb.explodeDir[1],
            pb.explodeDir[2],
          ),
          gizmo,
        });
      }

      if (this.animConfig.active) {
        this.applyAnimationFrame();
      } else {
        this.applyPoseImmediate();
      }
    } else if (this.activeTarget.create) {
      const inst = this.activeTarget.create(
        this.activeVariant,
        this.maxAnisotropy,
        !this.isSoftwareGl,
      );
      this.customInstance = inst;
      this.rigHolder.add(inst.group);

      // Build pivot records for each custom layer so Explode View & Pivots work across botanical/lithic targets too
      const layerGroups = inst.group.children.filter(
        (c): c is THREE.Group => c instanceof THREE.Group,
      );
      layerGroups.forEach((lg, idx) => {
        const gizmo = this.createPivotGizmo();
        lg.add(gizmo);
        const ang = (idx / Math.max(1, layerGroups.length)) * Math.PI * 2;
        this.pivotRecords.push({
          group: lg,
          basePos: lg.position.clone(),
          explodeDir: new THREE.Vector3(
            Math.cos(ang) * 0.45,
            idx * 0.25,
            Math.sin(ang) * 0.45,
          ),
          gizmo,
        });
      });
    }

    this.applyExplodeImmediate(this.explodeCurrent);
    this.applyMaterialsAndVisibility();
    this.attachScultaAccessoryToActiveRig();
    this.rebuildDiagnosticOverlays();
    this.rebuildSplineGizmos();
    this.updateSoloCenteringTarget();
    this.emitTelemetry();

    if (frameCamera) {
      this.applyCameraPreset('three_quarter', true);
    }
  }

  private getPartMeshes(pb: ProceduralPartBinding): {
    channel: MaterialChannelKey;
    mesh: THREE.Mesh;
  }[] {
    const list: { channel: MaterialChannelKey; mesh: THREE.Mesh }[] = [];
    if (pb.skinMesh) list.push({ channel: 'skin', mesh: pb.skinMesh });
    if (pb.boneMesh) list.push({ channel: 'bone', mesh: pb.boneMesh });
    if (pb.membraneMesh) list.push({ channel: 'membrane', mesh: pb.membraneMesh });
    if (pb.eyeMesh) list.push({ channel: 'eye', mesh: pb.eyeMesh });
    if (pb.mouthMesh) list.push({ channel: 'mouth', mesh: pb.mouthMesh });
    return list;
  }

  private applyMaterialsAndVisibility(): void {
    const hasSelection = Boolean(this.selectedInstanceId);

    if (this.rig) {
      applySkinToRig(
        this.rig,
        this.skin,
        this.maxAnisotropy,
        makeStudioSmartConfig(this.species),
        false,
        this.materialTuning,
        this.keyLightWorldDir,
      );

      for (const pb of this.rig.proceduralBindings) {
        const isSelected = pb.instanceId === this.selectedInstanceId;
        const soloHidden =
          this.isolationMode === 'solo_isolated' && hasSelection && !isSelected;
        const isGhosted =
          this.isolationMode === 'ghost_context' && hasSelection && !isSelected;

        pb.partGroup.visible = !soloHidden;

        for (const { channel, mesh } of this.getPartMeshes(pb)) {
          mesh.visible = this.channels[channel];
          if (isGhosted) {
            mesh.material = this.ghostMat;
            mesh.castShadow = false;
            mesh.receiveShadow = false;
          } else {
            if (this.shadingMode === 'clay') {
              mesh.material = this.clayMat;
            } else if (this.shadingMode === 'normals') {
              mesh.material = this.normalMat;
            } else if (this.shadingMode === 'silhouette') {
              mesh.material = this.silhouetteMat;
            } else if (this.shadingMode === 'uv_checker') {
              mesh.material = getUvCheckerMaterial();
            } else if (this.shadingMode === 'soft_regions') {
              mesh.material =
                channel === 'skin'
                  ? getSoftBodyHeatmapMaterial()
                  : this.clayMat;
            }
            const shouldShadow =
              !this.isSoftwareGl &&
              !soloHidden &&
              this.shadingMode !== 'silhouette' &&
              channel !== 'eye' &&
              channel !== 'mouth';
            mesh.castShadow = shouldShadow;
            mesh.receiveShadow = shouldShadow;
          }
        }
      }

      for (const sg of this.rig.skeletonGroups) {
        sg.visible = this.overlays.skeleton;
      }

      for (const rec of this.pivotRecords) {
        const related = this.rig.proceduralBindings.find(
          (b) => b.pivotGroup === rec.group,
        );
        const hiddenBySolo =
          this.isolationMode === 'solo_isolated' &&
          hasSelection &&
          related &&
          related.instanceId !== this.selectedInstanceId;
        rec.gizmo.visible = this.overlays.pivots && !hiddenBySolo;
      }
    } else if (this.customInstance) {
      for (const layerObj of this.customInstance.group.children) {
        const isSelected = layerObj.name === this.selectedInstanceId;
        const soloHidden =
          this.isolationMode === 'solo_isolated' && hasSelection && !isSelected;
        const isGhosted =
          this.isolationMode === 'ghost_context' && hasSelection && !isSelected;
        layerObj.visible = !soloHidden;

        layerObj.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          if (!mesh.userData.originalMaterial) {
            mesh.userData.originalMaterial = mesh.material;
          }
          if (isGhosted) {
            mesh.material = this.ghostMat;
          } else if (this.shadingMode === 'clay') {
            mesh.material = this.clayMat;
          } else if (this.shadingMode === 'normals') {
            mesh.material = this.normalMat;
          } else if (this.shadingMode === 'silhouette') {
            mesh.material = this.silhouetteMat;
          } else {
            mesh.material = mesh.userData.originalMaterial;
          }
        });
      }

      for (const rec of this.pivotRecords) {
        rec.gizmo.visible = this.overlays.pivots && rec.group.visible;
      }
    }

    this.shadowFloor.visible =
      !this.isSoftwareGl &&
      this.shadingMode !== 'silhouette' &&
      !(this.isolationMode === 'solo_isolated' && hasSelection);
  }

  private getActiveVisibleMeshes(): Array<{
    mesh: THREE.Mesh;
    isSelected: boolean;
  }> {
    const out: Array<{ mesh: THREE.Mesh; isSelected: boolean }> = [];
    if (this.rig) {
      for (const pb of this.rig.proceduralBindings) {
        if (!pb.partGroup.visible) continue;
        const isSelected = pb.instanceId === this.selectedInstanceId;
        for (const { mesh } of this.getPartMeshes(pb)) {
          if (mesh.visible) out.push({ mesh, isSelected });
        }
      }
    } else if (this.customInstance) {
      for (const layerObj of this.customInstance.group.children) {
        if (!layerObj.visible) continue;
        const isSelected = layerObj.name === this.selectedInstanceId;
        layerObj.traverse((c) => {
          const m = c as THREE.Mesh;
          if (m.isMesh && m.visible && m.geometry) {
            out.push({ mesh: m, isSelected });
          }
        });
      }
    }
    return out;
  }

  private rebuildDiagnosticOverlays(): void {
    this.clearOverlayGroup(this.wireframeOverlayGroup, false);
    this.clearOverlayGroup(this.normalNeedlesGroup, true);
    const root = this.getActiveRootObject();
    if (!root) return;

    root.updateMatrixWorld(true);
    const hasSelection = Boolean(this.selectedInstanceId);
    const visibleMeshes = this.getActiveVisibleMeshes();

    this.wireframeOverlayGroup.visible = this.overlays.wireframe;
    if (this.overlays.wireframe) {
      for (const { mesh, isSelected } of visibleMeshes) {
        if (
          this.isolationMode === 'ghost_context' &&
          hasSelection &&
          !isSelected
        ) {
          continue;
        }
        const mat =
          hasSelection && isSelected ? this.wireSelectedMat : this.wireMat;
        let wireMesh: THREE.Mesh;
        if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) {
          const sk = mesh as THREE.SkinnedMesh;
          const sw = new THREE.SkinnedMesh(mesh.geometry, mat);
          sw.bind(sk.skeleton, sk.bindMatrix);
          sw.frustumCulled = false;
          wireMesh = sw;
        } else {
          wireMesh = new THREE.Mesh(mesh.geometry, mat);
        }
        wireMesh.matrixAutoUpdate = false;
        wireMesh.userData.sourceMesh = mesh;
        wireMesh.matrix.copy(mesh.matrixWorld);
        this.wireframeOverlayGroup.add(wireMesh);
      }
    }

    this.normalNeedlesGroup.visible = this.overlays.normals;
    if (this.overlays.normals) {
      const needleLen =
        hasSelection && this.isolationMode === 'solo_isolated' ? 0.085 : 0.07;
      for (const { mesh, isSelected } of visibleMeshes) {
        if (hasSelection && !isSelected && this.isolationMode !== 'assembly') {
          continue;
        }
        const pos = mesh.geometry.attributes.position;
        const norm = mesh.geometry.attributes.normal;
        if (!pos || !norm) continue;
        const stride = Math.max(1, Math.floor(pos.count / 240));
        const pts: number[] = [];
        for (let i = 0; i < pos.count; i += stride) {
          const px = pos.getX(i);
          const py = pos.getY(i);
          const pz = pos.getZ(i);
          const nx = norm.getX(i);
          const ny = norm.getY(i);
          const nz = norm.getZ(i);
          pts.push(
            px,
            py,
            pz,
            px + nx * needleLen,
            py + ny * needleLen,
            pz + nz * needleLen,
          );
        }
        const lineGeo = new THREE.BufferGeometry();
        lineGeo.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(pts, 3),
        );
        const lines = new THREE.LineSegments(lineGeo, this.normalLineMat);
        lines.matrixAutoUpdate = false;
        lines.userData.sourceMesh = mesh;
        lines.matrix.copy(mesh.matrixWorld);
        this.normalNeedlesGroup.add(lines);
      }
    }

    this.updateBoundsHelper();
  }

  private syncOverlayWorldMatrices(): void {
    const root = this.getActiveRootObject();
    if (!root) return;
    if (this.wireframeOverlayGroup.visible) {
      for (let i = 0; i < this.wireframeOverlayGroup.children.length; i++) {
        const child = this.wireframeOverlayGroup.children[i];
        const src = child.userData.sourceMesh as THREE.Mesh | undefined;
        if (src) child.matrix.copy(src.matrixWorld);
      }
    }
    if (this.normalNeedlesGroup.visible) {
      for (let i = 0; i < this.normalNeedlesGroup.children.length; i++) {
        const child = this.normalNeedlesGroup.children[i];
        const src = child.userData.sourceMesh as THREE.Mesh | undefined;
        if (src) child.matrix.copy(src.matrixWorld);
      }
    }
  }

  private computeActiveBounds(targetBox: THREE.Box3): void {
    targetBox.makeEmpty();
    const root = this.getActiveRootObject();
    if (!root) return;
    root.updateMatrixWorld(true);
    const hasSelection = Boolean(this.selectedInstanceId);
    for (const { mesh, isSelected } of this.getActiveVisibleMeshes()) {
      if (hasSelection && !isSelected) continue;
      const b = new THREE.Box3().setFromObject(mesh);
      targetBox.union(b);
    }
    if (targetBox.isEmpty()) {
      targetBox.setFromObject(root);
    }
  }

  private updateBoundsHelper(): void {
    this.boundsHelper.visible = this.overlays.bounds;
    if (!this.overlays.bounds || !this.getActiveRootObject()) return;
    this.computeActiveBounds(this.scratchBox);
    this.boundsHelper.box.copy(this.scratchBox);
    this.boundsHelper.updateMatrixWorld(true);
  }

  private updateSoloCenteringTarget(): void {
    const root = this.getActiveRootObject();
    if (
      !root ||
      this.isolationMode !== 'solo_isolated' ||
      !this.selectedInstanceId
    ) {
      this.rigOffsetTarget.set(0, 0, 0);
      return;
    }

    const prevPos = this.rigHolder.position.clone();
    this.rigHolder.position.set(0, 0, 0);
    root.updateMatrixWorld(true);
    this.computeActiveBounds(this.scratchBox);
    this.rigHolder.position.copy(prevPos);
    root.updateMatrixWorld(true);

    if (!this.scratchBox.isEmpty()) {
      this.scratchBox.getCenter(this.scratchCenter);
      this.scratchBox.getSize(this.scratchSize);
      const liftY = Math.max(0.85, this.scratchSize.y * 0.55 + 0.35);
      this.rigOffsetTarget.set(
        -this.scratchCenter.x,
        liftY - this.scratchCenter.y,
        -this.scratchCenter.z,
      );
    }
  }

  private applyPoseImmediate(): void {
    if (!this.rig) return;
    this.rig.jawPivot.rotation.x = this.pose.jawOpen * 0.62;
    this.rig.tailPivot.rotation.y = this.pose.tailSwing * 0.45;
    this.rig.tailTipPivot.rotation.y = this.pose.tailSwing * 0.52;
    const flex = this.pose.limbFlex;
    if (this.species === 'pteranodon' || this.species === 'quetzalcoatlus') {
      if (this.rig.frontLegL) this.rig.frontLegL.rotation.z = flex * 0.45;
      if (this.rig.frontLegR) this.rig.frontLegR.rotation.z = -flex * 0.45;
      if (this.rig.frontLegKneeL) this.rig.frontLegKneeL.rotation.z = flex * 0.32;
      if (this.rig.frontLegKneeR) this.rig.frontLegKneeR.rotation.z = -flex * 0.32;
    } else if (this.species === 'mosasaurus' || this.species === 'plesiosaurus') {
      if (this.rig.frontLegL) this.rig.frontLegL.rotation.z = flex * 0.38;
      if (this.rig.frontLegR) this.rig.frontLegR.rotation.z = -flex * 0.38;
      this.rig.legL.rotation.z = -flex * 0.3;
      this.rig.legR.rotation.z = flex * 0.3;
    } else {
      this.rig.legL.rotation.x = flex * 0.36;
      this.rig.legR.rotation.x = -flex * 0.36;
      this.rig.legKneeL.rotation.x = Math.max(0, -flex * 0.35);
      this.rig.legKneeR.rotation.x = Math.max(0, flex * 0.35);
      if (this.rig.frontLegL) this.rig.frontLegL.rotation.x = -flex * 0.32;
      if (this.rig.frontLegR) this.rig.frontLegR.rotation.x = flex * 0.32;
      if (this.rig.armL) this.rig.armL.rotation.x = flex * 0.35;
      if (this.rig.armR) this.rig.armR.rotation.x = -flex * 0.35;
    }
    this.rig.syncSkeletonAndSoftBody?.(0.016, 0, 0.5);
  }

  private applyExplodeImmediate(amount: number): void {
    const scale = amount * 0.92;
    for (let i = 0; i < this.pivotRecords.length; i++) {
      const rec = this.pivotRecords[i];
      if (this.animConfig.active && this.rig && rec.group === this.rig.bodyPivot) {
        continue;
      }
      rec.group.position.set(
        rec.basePos.x + rec.explodeDir.x * scale,
        rec.basePos.y + rec.explodeDir.y * scale,
        rec.basePos.z + rec.explodeDir.z * scale,
      );
    }
  }

  private getActiveAnimDuration(): number {
    if (this.animConfig.mode === 'keyframe' && this.animConfig.clip) {
      return Math.max(0.3, this.animConfig.clip.duration);
    }
    const meta = GAME_PREVIEW_ANIMS.find((a) => a.id === this.animConfig.gameAnimId);
    return meta ? meta.duration : 1.5;
  }

  private applyAnimationFrame(): void {
    if (!this.rig || !this.animConfig.active) return;

    if (this.animConfig.mode === 'keyframe') {
      const weight = this.animConfig.clip?.weightProfile ?? 'balanced';
      if (this.animConfig.livePoseOverride) {
        applyBonePoseToRig(
          this.rig,
          this.animConfig.livePoseOverride,
          this.animElapsedSec,
          this.animConfig.playing ? (this.animConfig.clip?.muscleSpring ?? 0.35) : 0,
          weight,
        );
        this.rig.syncSkeletonAndSoftBody?.(0.016, this.animElapsedSec, 0.85);
      } else if (this.animConfig.clip) {
        evaluateClipWithMotionTiming(
          this.animConfig.clip,
          this.animConfig.normalizedTime,
          this.animEvalPose,
        );
        applyBonePoseToRig(
          this.rig,
          this.animEvalPose,
          this.animElapsedSec,
          this.animConfig.playing ? this.animConfig.clip.muscleSpring : 0,
          weight,
        );
        this.rig.syncSkeletonAndSoftBody?.(0.016, this.animElapsedSec, 0.85);
      }
    } else {
      const duration = this.getActiveAnimDuration();
      const isStudioGroundedIk =
        (this.animConfig.gameAnimId === 'walk' ||
          this.animConfig.gameAnimId === 'sprint' ||
          this.animConfig.gameAnimId === 'idle') &&
        (this.species === 'trex' ||
          this.species === 'raptor' ||
          this.species === 'triceratops' ||
          this.species === 'spinosaurus');
      const params = buildGameAnimParams(
        this.animConfig.gameAnimId,
        this.species,
        this.animConfig.normalizedTime,
        this.animConfig.playing
          ? this.animElapsedSec
          : this.animConfig.normalizedTime * duration,
        this.animConfig.playing ? this.animConfig.gameMuscleSim : 0,
      );
      if (isStudioGroundedIk) {
        params.ikLocomotionWeight = this.studioIkConfig.footIkWeight;
      }
      animateDinosaurRig(this.rig, params);
      if (isStudioGroundedIk && this.studioIkState) {
        solveDinosaurIk(this.rig, this.studioIkState, {
          dt: this.animConfig.playing
            ? this.lastStudioDt * this.animConfig.speed
            : 0.016,
          heading: 0,
          scale: this.rig.root.scale.x || 1,
          vx: 0,
          vy: 0,
          vz: 0,
          animSpeedRatio: params.speedRatio,
          grounded: true,
          submergedRatio: 0,
          airborneAnim: false,
          tailWhipActive: false,
          lookTarget: null,
          combatTarget: null,
          combatReachStrength: 0,
          sampleGroundHeight: this.studioFlatHeight,
          sampleGroundNormal: this.studioFlatNormal,
          config: this.studioIkConfig,
        });
        this.studioIkState.footContacts.length = 0;
      }
    }
  }

  private emitTelemetry(): void {
    const root = this.getActiveRootObject();
    if (!root) return;

    let totalTriangles = 0;
    let totalVertices = 0;
    let parts: StudioPartSummary[] = [];

    if (this.rig) {
      parts = this.rig.proceduralBindings.map((pb) => {
        totalTriangles += pb.triangleCount;
        totalVertices += pb.vertexCount;
        const channels: MaterialChannelKey[] = [];
        if (pb.skinMesh) channels.push('skin');
        if (pb.boneMesh) channels.push('bone');
        if (pb.membraneMesh) channels.push('membrane');
        if (pb.eyeMesh) channels.push('eye');
        if (pb.mouthMesh) channels.push('mouth');
        return {
          instanceId: pb.instanceId,
          partKey: pb.partKey,
          label: pb.label,
          side: pb.side,
          triangles: pb.triangleCount,
          vertices: pb.vertexCount,
          extentX: pb.extentX,
          extentY: pb.extentY,
          extentZ: pb.extentZ,
          channels,
        };
      });
    } else if (this.customInstance) {
      parts = this.customInstance.layers.map((layer) => {
        totalTriangles += layer.triangles;
        totalVertices += layer.vertices;
        return {
          instanceId: layer.id,
          partKey: layer.id,
          label: layer.name,
          side: 'center',
          triangles: layer.triangles,
          vertices: layer.vertices,
          extentX: 1,
          extentY: 1,
          extentZ: 1,
          channels: ['skin'],
        };
      });
    }

    const active = this.selectedInstanceId
      ? parts.find((p) => p.instanceId === this.selectedInstanceId) ?? null
      : null;

    this.computeActiveBounds(this.scratchBox);
    if (!this.scratchBox.isEmpty()) {
      this.scratchBox.getSize(this.scratchSize);
    } else {
      this.scratchSize.set(0, 0, 0);
    }

    this.latestAuditReport = runSevenUniversalLawsAudit(
      root,
      this.activeTarget,
      this.activeVariant,
      this.capturedQaAnglesCount,
    );

    this.onTelemetry({
      species: this.species,
      targetId: this.activeTarget.id,
      targetName: this.activeTarget.name,
      targetCategory: this.activeTarget.category,
      variant: this.activeVariant,
      isDinoSpecies: Boolean(this.activeTarget.isDinoSpecies),
      totalParts: parts.length,
      totalTriangles,
      totalVertices,
      selectedInstanceId: this.selectedInstanceId,
      activeLabel: active ? active.label : 'Full Assembly',
      activeTriangles: active ? active.triangles : totalTriangles,
      activeVertices: active ? active.vertices : totalVertices,
      extentX: Number(this.scratchSize.x.toFixed(2)),
      extentY: Number(this.scratchSize.y.toFixed(2)),
      extentZ: Number(this.scratchSize.z.toFixed(2)),
      parts,
      controlPoints: this.activeControlPoints,
      auditReport: this.latestAuditReport,
      contextLost: this.contextLost,
    });
  }

  // ============================================================================
  // PUBLIC STUDIO API
  // ============================================================================

  private applyLightingRigImmediate(rebuildHdr: boolean): void {
    const spec =
      STUDIO_LIGHTING_PRESETS[this.lighting.presetId] ??
      STUDIO_LIGHTING_PRESETS.neutral_studio;

    if (rebuildHdr) {
      const prevEnv = this.envRT;
      this.envRT = createStudioHdrEnvironment(
        this.pmremGenerator,
        this.lighting.presetId,
      );
      this.scene.environment = this.envRT.texture;
      prevEnv.dispose();
    }

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.set(spec.backgroundHex);
    }
    this.scene.environmentIntensity = this.lighting.envIntensity;
    this.renderer.toneMappingExposure = this.lighting.exposure;

    this.hemiLight.color.set(spec.hemiSky);
    this.hemiLight.groundColor.set(spec.hemiGround);
    this.hemiLight.intensity = spec.hemiIntensity;

    this.keyLight.color.set(spec.keyColor);
    this.keyLight.intensity = spec.keyIntensity;
    this.keyLight.position.set(spec.keyPos[0], spec.keyPos[1], spec.keyPos[2]);

    this.fillLight.color.set(spec.fillColor);
    this.fillLight.intensity = spec.fillIntensity;
    this.fillLight.position.set(spec.fillPos[0], spec.fillPos[1], spec.fillPos[2]);

    this.rimLight.color.set(spec.rimColor);
    this.rimLight.intensity = spec.rimIntensity;
    this.rimLight.position.set(spec.rimPos[0], spec.rimPos[1], spec.rimPos[2]);

    const rotRad = THREE.MathUtils.degToRad(this.lighting.lightRotationDeg);
    this.lightRigGroup.rotation.y = rotRad;
    this.lightRigGroup.updateMatrixWorld(true);

    // Sync environment rotation when supported by Three.js scene
    if ('environmentRotation' in this.scene && this.scene.environmentRotation) {
      this.scene.environmentRotation.y = rotRad;
    }

    // Compute world-space normalized key light direction for live backlit SSS & sail glow
    this.keyLight.getWorldPosition(this.keyLightWorldDir);
    if (this.keyLightWorldDir.lengthSq() > 0.001) {
      this.keyLightWorldDir.normalize();
    }

    if (this.rig && this.shadingMode === 'pbr') {
      applyLiveMaterialTuningToRig(
        this.rig,
        this.materialTuning,
        false,
        this.keyLightWorldDir,
      );
    }
  }

  public setSpeciesAndTuning(
    species: SpeciesId,
    skin: SkinPalette,
    tuning: AnatomyTuningParams,
    materialTuning: MaterialTuningParams,
  ): void {
    const speciesChanged = species !== this.species;
    this.species = species;
    this.skin = skin;
    this.tuning = { ...tuning };
    this.materialTuning = { ...materialTuning };
    if (speciesChanged) {
      this.selectedInstanceId = null;
      this.onPartSelect(null);
      this.rigHolder.rotation.y = 0;
    }
    this.rebuildRig(speciesChanged);
  }

  public setSkin(skin: SkinPalette): void {
    this.skin = skin;
    this.applyMaterialsAndVisibility();
  }

  public setTuning(tuning: AnatomyTuningParams): void {
    this.tuning = { ...tuning };
    this.rebuildRig(false);
  }

  public setMaterialTuning(materialTuning: MaterialTuningParams): void {
    this.materialTuning = { ...materialTuning };
    if (!this.rig) return;
    if (this.shadingMode !== 'pbr') {
      this.shadingMode = 'pbr';
      this.applyMaterialsAndVisibility();
      return;
    }
    applyLiveMaterialTuningToRig(
      this.rig,
      this.materialTuning,
      false,
      this.keyLightWorldDir,
    );
  }

  private attachScultaAccessoryToActiveRig(): void {
    if (!this.scultaAccessoryGroup) return;
    if (this.scultaAccessoryGroup.parent) {
      this.scultaAccessoryGroup.parent.remove(this.scultaAccessoryGroup);
    }
    if (!this.rig || !this.activeTarget.isDinoSpecies) return;
    const targetPivot =
      this.scultaAccessoryPivot === 'headPivot'
        ? this.rig.headPivot
        : this.scultaAccessoryPivot === 'tailTipPivot'
          ? this.rig.tailTipPivot
          : this.rig.bodyPivot;

    const { pos, rotDeg, scale } = this.scultaAccessoryTransform;
    this.scultaAccessoryGroup.position.set(pos[0], pos[1], pos[2]);
    this.scultaAccessoryGroup.rotation.set(
      THREE.MathUtils.degToRad(rotDeg[0]),
      THREE.MathUtils.degToRad(rotDeg[1]),
      THREE.MathUtils.degToRad(rotDeg[2]),
    );
    this.scultaAccessoryGroup.scale.setScalar(scale);
    targetPivot.add(this.scultaAccessoryGroup);
  }

  public setScultaDinoOverride(parts: ScultaParsedPart[] | null): void {
    setRuntimeScultaDinoOverride(this.species, parts);
    disposeSculptedPartCache();
    this.rebuildRig(false);
  }

  public setScultaAccessory(
    group: THREE.Group | null,
    pivot: ScultaAccessoryPivot,
    transform: ScultaAccessoryMountTransform,
  ): void {
    if (this.scultaAccessoryGroup && this.scultaAccessoryGroup !== group) {
      if (this.scultaAccessoryGroup.parent) {
        this.scultaAccessoryGroup.parent.remove(this.scultaAccessoryGroup);
      }
      disposeScultaAccessoryThreeGroup(this.scultaAccessoryGroup);
    }
    this.scultaAccessoryGroup = group;
    this.scultaAccessoryPivot = pivot;
    this.scultaAccessoryTransform = {
      pos: [...transform.pos] as [number, number, number],
      rotDeg: [...transform.rotDeg] as [number, number, number],
      scale: transform.scale,
    };
    this.attachScultaAccessoryToActiveRig();
  }

  public clearScultaAccessory(): void {
    if (this.scultaAccessoryGroup) {
      if (this.scultaAccessoryGroup.parent) {
        this.scultaAccessoryGroup.parent.remove(this.scultaAccessoryGroup);
      }
      disposeScultaAccessoryThreeGroup(this.scultaAccessoryGroup);
      this.scultaAccessoryGroup = null;
    }
  }

  public setLightingState(next: StudioLightingState): void {
    const presetChanged = next.presetId !== this.lighting.presetId;
    this.lighting = { ...next };
    this.applyLightingRigImmediate(presetChanged);
  }

  public selectPart(instanceId: string | null, frameSelection = false): void {
    this.selectedInstanceId = instanceId;
    this.applyMaterialsAndVisibility();
    this.rebuildDiagnosticOverlays();
    this.updateSoloCenteringTarget();
    this.emitTelemetry();
    if (frameSelection) {
      this.applyCameraPreset('frame', false);
    }
  }

  public setIsolationMode(mode: StudioIsolationMode): void {
    this.isolationMode = mode;
    this.applyMaterialsAndVisibility();
    this.rebuildDiagnosticOverlays();
    this.updateSoloCenteringTarget();
    this.emitTelemetry();
    if (mode === 'solo_isolated' && this.selectedInstanceId) {
      this.applyCameraPreset('frame', false);
    } else if (mode === 'assembly') {
      this.applyCameraPreset('three_quarter', false);
    }
  }

  public setShadingMode(mode: StudioShadingMode): void {
    this.shadingMode = mode;
    this.applyMaterialsAndVisibility();
  }

  public setExplodeAmount(amount: number): void {
    this.explodeTarget = Math.max(0, Math.min(1, amount));
  }

  public setChannels(channels: StudioChannelsState): void {
    this.channels = { ...channels };
    this.applyMaterialsAndVisibility();
    this.rebuildDiagnosticOverlays();
  }

  public setOverlays(overlays: StudioOverlaysState): void {
    this.overlays = { ...overlays };
    this.gridGroup.visible = overlays.grid;
    this.boundsHelper.visible = overlays.bounds;
    if (this.rig) {
      for (const sg of this.rig.skeletonGroups) {
        sg.visible = overlays.skeleton;
      }
    }
    this.applyMaterialsAndVisibility();
    this.rebuildDiagnosticOverlays();
  }

  public setPose(pose: StudioPoseState): void {
    this.pose = { ...pose };
    if (!this.animConfig.active) {
      this.applyPoseImmediate();
      if (this.rig) {
        this.rig.root.updateMatrixWorld(true);
        this.syncOverlayWorldMatrices();
        this.updateBoundsHelper();
      }
    }
  }

  public setDofState(next: StudioDofState): void {
    this.dof = {
      ...next,
      focusDistance: Math.max(0.5, Math.min(35, next.focusDistance)),
      aperture: Math.max(0.00005, Math.min(0.003, next.aperture)),
      maxBlur: Math.max(0.001, Math.min(0.025, next.maxBlur)),
    };
    this.syncBokehUniforms();
  }

  private syncBokehUniforms(): void {
    if (!this.bokehPass) return;
    const uniforms = this.bokehPass.uniforms as Record<
      string,
      { value: number }
    >;
    if (uniforms.focus) uniforms.focus.value = this.dof.focusDistance;
    if (uniforms.aperture) uniforms.aperture.value = this.dof.aperture;
    if (uniforms.maxblur) uniforms.maxblur.value = this.dof.maxBlur;
  }

  public setAnimationConfig(
    next: StudioAnimationPlaybackConfig,
    seekNormalizedTime?: number,
  ): void {
    const wasActive = this.animConfig.active;
    const prevGameAnimId = this.animConfig.gameAnimId;
    const prevTime = this.animConfig.normalizedTime;
    this.animConfig = {
      ...next,
      normalizedTime:
        seekNormalizedTime !== undefined
          ? Math.max(0, Math.min(1, seekNormalizedTime))
          : next.playing
            ? prevTime
            : Math.max(0, Math.min(1, next.normalizedTime)),
    };

    if (next.gameAnimId !== prevGameAnimId && this.studioIkState) {
      resetDinoIkState(this.studioIkState);
    }

    if (seekNormalizedTime !== undefined) {
      this.animElapsedSec = this.animConfig.normalizedTime * this.getActiveAnimDuration();
    }

    if (!this.rig) return;

    if (!next.active && wasActive) {
      resetRigToNeutral(this.rig);
      this.applyPoseImmediate();
      this.applyExplodeImmediate(this.explodeCurrent);
    } else if (next.active) {
      this.applyAnimationFrame();
      if (this.explodeCurrent > 0.001) {
        this.applyExplodeImmediate(this.explodeCurrent);
      }
    }

    this.rig.root.updateMatrixWorld(true);
    this.syncOverlayWorldMatrices();
    this.updateBoundsHelper();
  }

  public bakeGameAnimation(animId: GamePreviewAnimId): DinoAnimClip | null {
    if (!this.rig) return null;
    const clip = bakeGameAnimToClip(this.rig, animId);
    if (this.animConfig.active) {
      this.applyAnimationFrame();
    } else {
      resetRigToNeutral(this.rig);
      this.applyPoseImmediate();
    }
    this.rig.root.updateMatrixWorld(true);
    this.syncOverlayWorldMatrices();
    this.updateBoundsHelper();
    return clip;
  }

  public applyCameraPreset(
    preset: StudioCameraPreset,
    immediate = false,
  ): void {
    const root = this.getActiveRootObject();
    if (!root) return;

    // Predict final centered bounds if solo_isolated is active
    const savedPos = this.rigHolder.position.clone();
    this.rigHolder.position.copy(this.rigOffsetTarget);
    root.updateMatrixWorld(true);
    this.computeActiveBounds(this.scratchBox);
    this.rigHolder.position.copy(savedPos);
    root.updateMatrixWorld(true);

    if (this.scratchBox.isEmpty()) return;
    this.scratchBox.getCenter(this.scratchCenter);
    this.scratchBox.getSize(this.scratchSize);

    const maxDim = Math.max(
      0.55,
      this.scratchSize.x,
      this.scratchSize.y,
      this.scratchSize.z,
    );
    const fovRad = THREE.MathUtils.degToRad(this.camera.fov);
    const dist = Math.max(1.25, (maxDim * 0.72) / Math.tan(fovRad * 0.5) * 1.18);

    const dir = new THREE.Vector3();
    if (preset === 'front') {
      dir.set(0.08, 0.16, 1).normalize();
    } else if (preset === 'back') {
      dir.set(-0.08, 0.2, -1).normalize();
    } else if (preset === 'side') {
      dir.set(1, 0.12, 0.04).normalize();
    } else if (preset === 'top') {
      dir.set(0.01, 1, 0.14).normalize();
    } else if (preset === 'frame') {
      dir
        .subVectors(this.camera.position, this.controls.target)
        .normalize();
      if (dir.lengthSq() < 0.01) dir.set(0.75, 0.36, 0.75).normalize();
    } else {
      dir.set(0.76, 0.34, 0.78).normalize();
    }

    this.camDesiredTarget.copy(this.scratchCenter);
    this.camDesiredPos.copy(this.scratchCenter).addScaledVector(dir, dist);

    if (immediate) {
      this.rigOffsetCurrent.copy(this.rigOffsetTarget);
      this.rigHolder.position.copy(this.rigOffsetCurrent);
      this.camera.position.copy(this.camDesiredPos);
      this.controls.target.copy(this.camDesiredTarget);
      this.controls.update();
      this.camAnimActive = false;
    } else {
      this.camAnimActive = true;
    }
  }

  public applyTargetNamedCameraPreset(presetId: string, immediate = false): boolean {
    const presets = this.customInstance?.cameraPresets ?? [];
    const camDef = presets.find(
      (c) => c.id === presetId || c.name.toLowerCase() === presetId.toLowerCase(),
    );
    if (camDef) {
      this.camDesiredPos.copy(camDef.position);
      this.camDesiredTarget.copy(camDef.target);
      if (immediate) {
        this.camera.position.copy(this.camDesiredPos);
        this.controls.target.copy(this.camDesiredTarget);
        this.controls.update();
        this.camAnimActive = false;
      } else {
        this.camAnimActive = true;
      }
      return true;
    }

    // Fallback to standard studio presets
    const fallbackMap: Record<string, StudioCameraPreset> = {
      overview: 'three_quarter',
      three_quarter: 'three_quarter',
      front: 'front',
      side: 'side',
      top: 'top',
      back: 'back',
      closeup: 'frame',
      frame: 'frame',
    };
    const mapped = fallbackMap[presetId.toLowerCase()];
    if (mapped) {
      this.applyCameraPreset(mapped, immediate);
      return true;
    }
    return false;
  }

  // ============================================================================
  // UNIVERSAL TARGET REGISTRY, REALTIME REFERENCE BRIDGE & QA/MCP API
  // ============================================================================

  public setTargetAndVariant(targetId: string, variant?: string): boolean {
    const target = getInspectorTarget(targetId);
    const targetChanged = target.id !== this.activeTarget.id;
    const validVar =
      variant && target.variants.some((v) => v.id === variant)
        ? variant
        : target.variants[0]?.id ?? 'default';
    const variantChanged = validVar !== this.activeVariant;

    this.activeTarget = target;
    this.activeVariant = validVar;
    if (target.isDinoSpecies && target.speciesId) {
      this.species = target.speciesId;
      const matchedSkin = SKIN_CATALOG.find((s) => s.id === validVar);
      if (matchedSkin) {
        this.skin = matchedSkin;
      }
    }

    if (targetChanged || variantChanged) {
      this.selectedInstanceId = null;
      this.onPartSelect(null);
      this.rigHolder.rotation.y = 0;
      this.capturedQaAnglesCount = 0;
    }
    this.rebuildRig(targetChanged || variantChanged);
    return true;
  }

  public getActiveTarget(): InspectorTarget {
    return this.activeTarget;
  }

  public getActiveVariant(): string {
    return this.activeVariant;
  }

  public setOverlayConfig(patch: Partial<OverlayConfig>): OverlayConfig {
    this.overlayConfig = {
      ...this.overlayConfig,
      ...patch,
    };
    if (patch.view && patch.view !== 'custom') {
      if (patch.view === 'side') this.applyCameraPreset('side', false);
      else if (patch.view === 'top') this.applyCameraPreset('top', false);
      else if (patch.view === 'front') this.applyCameraPreset('front', false);
    }
    return { ...this.overlayConfig };
  }

  public getOverlayConfig(): OverlayConfig {
    return { ...this.overlayConfig };
  }

  public toggleSplineHandles(visible?: boolean): boolean {
    this.splineHandlesVisible =
      visible !== undefined ? visible : !this.splineHandlesVisible;
    this.rebuildSplineGizmos();
    return this.splineHandlesVisible;
  }

  public getSplineHandlesVisible(): boolean {
    return this.splineHandlesVisible;
  }

  public getControlPoints(): SplineControlPoint[] {
    return this.activeControlPoints.map((pt) => ({
      ...pt,
      worldPos: pt.worldPos.clone(),
    }));
  }

  public updateSplineControlPoint(pointId: string, value: number): boolean {
    const pt = this.activeControlPoints.find((p) => p.id === pointId);
    if (!pt) return false;
    const clamped = Number(Math.max(pt.min, Math.min(pt.max, value)).toFixed(3));
    pt.value = clamped;

    if (this.activeTarget.isDinoSpecies) {
      const updated = applySplinePointToDinoTuning(this.tuning, pointId, clamped);
      if (updated) {
        this.tuning = updated;
        this.rebuildRig(false);
      }
    } else if (this.customInstance?.updateControlPoint) {
      this.customInstance.updateControlPoint(pointId, clamped);
      this.rebuildSplineGizmos();
      this.emitTelemetry();
    } else {
      this.rebuildSplineGizmos();
      this.emitTelemetry();
    }
    return true;
  }

  public setAllSplineControlPoints(pts: { id: string; value: number }[]): void {
    for (const item of pts) {
      this.updateSplineControlPoint(item.id, item.value);
    }
  }

  public async evaluateSilhouetteMatch(): Promise<SilhouetteEvaluationResult> {
    this.renderer.render(this.scene, this.camera);
    const cfg: OverlayConfig = {
      ...this.overlayConfig,
      imageUrl:
        this.overlayConfig.imageUrl ||
        getBlueprintDataUrl(
          this.overlayConfig.blueprintId ||
            this.activeTarget.defaultBlueprintId ||
            'trex_side',
        ),
    };
    return evaluateCanvasSilhouetteIoU(this.renderer.domElement, cfg, BG_COLOR);
  }

  public exportSplineCode(): string {
    return exportSplinePointsToTypeScript(
      this.activeTarget.id,
      this.activeVariant,
      this.activeControlPoints,
    );
  }

  public async captureViewportSnapshot(
    presetId?: string,
    filename?: string,
  ): Promise<{ filename: string; dataUrl: string }> {
    const savedPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();
    const savedFov = this.camera.fov;

    if (presetId) {
      this.applyTargetNamedCameraPreset(presetId, true);
    }

    this.renderer.render(this.scene, this.camera);
    const dataUrl = this.renderer.domElement.toDataURL('image/png');

    if (presetId) {
      this.camera.position.copy(savedPos);
      this.controls.target.copy(savedTarget);
      this.camera.fov = savedFov;
      this.camera.updateProjectionMatrix();
      this.controls.update();
    }

    const outName =
      filename ||
      `${this.activeTarget.id}-${this.activeVariant}-${presetId || 'view'}.png`;
    return { filename: outName, dataUrl };
  }

  public async captureFourAngleQaStrip(): Promise<QaSnapshotFrame[]> {
    const savedPos = this.camera.position.clone();
    const savedTarget = this.controls.target.clone();
    const savedFov = this.camera.fov;
    const savedAnim = this.camAnimActive;

    const presetsToCapture: Array<{ id: string; label: string; fallback: StudioCameraPreset }> = [
      { id: 'overview', label: '1. Overview (3/4)', fallback: 'three_quarter' },
      { id: 'front', label: '2. Front Elevation', fallback: 'front' },
      { id: 'side', label: '3. Side Profile', fallback: 'side' },
      { id: 'top', label: '4. Top Dorsal', fallback: 'top' },
    ];

    const frames: QaSnapshotFrame[] = [];
    for (let i = 0; i < presetsToCapture.length; i++) {
      const p = presetsToCapture[i];
      const applied = this.applyTargetNamedCameraPreset(p.id, true);
      if (!applied) {
        this.applyCameraPreset(p.fallback, true);
      }
      this.renderer.render(this.scene, this.camera);
      frames.push({
        id: p.id,
        label: p.label,
        presetId: p.id,
        dataUrl: this.renderer.domElement.toDataURL('image/png'),
        timestamp: Date.now(),
      });
    }

    this.camera.position.copy(savedPos);
    this.controls.target.copy(savedTarget);
    this.camera.fov = savedFov;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.camAnimActive = savedAnim;

    this.capturedQaAnglesCount = 4;
    this.emitTelemetry();
    return frames;
  }

  public async captureEightFrameAnimStrip(): Promise<QaSnapshotFrame[]> {
    const savedTime = this.animConfig.normalizedTime;
    const savedActive = this.animConfig.active;
    const savedPlaying = this.animConfig.playing;

    const frames: QaSnapshotFrame[] = [];
    for (let i = 0; i < 8; i++) {
      const normT = i / 8;
      if (this.rig) {
        this.animConfig.active = true;
        this.animConfig.playing = false;
        this.animConfig.normalizedTime = normT;
        this.animElapsedSec = normT * this.getActiveAnimDuration();
        this.applyAnimationFrame();
        this.rig.root.updateMatrixWorld(true);
      } else if (this.customInstance?.update) {
        this.customInstance.update(normT * Math.PI * 2, 0.125);
        this.customInstance.group.updateMatrixWorld(true);
      }
      this.renderer.render(this.scene, this.camera);
      frames.push({
        id: `frame_${i}`,
        label: `Frame ${i + 1}/8 (${Math.round(normT * 100)}%)`,
        presetId: `t=${normT.toFixed(2)}`,
        dataUrl: this.renderer.domElement.toDataURL('image/png'),
        timestamp: Date.now(),
      });
    }

    this.animConfig.active = savedActive;
    this.animConfig.playing = savedPlaying;
    this.animConfig.normalizedTime = savedTime;
    if (this.rig) {
      if (savedActive) {
        this.applyAnimationFrame();
      } else {
        resetRigToNeutral(this.rig);
        this.applyPoseImmediate();
      }
      this.rig.root.updateMatrixWorld(true);
    }
    this.renderer.render(this.scene, this.camera);
    return frames;
  }

  public autoFixGroundAndNormals(): void {
    const root = this.getActiveRootObject();
    if (!root) return;
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    if (!box.isEmpty() && Math.abs(box.min.y) > 0.0001) {
      root.position.y -= box.min.y;
      root.updateMatrixWorld(true);
    }
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) {
        mesh.geometry.computeVertexNormals();
      }
    });
    this.updateBoundsHelper();
    this.emitTelemetry();
  }

  public getMcpSceneInfo(): Record<string, unknown> {
    const root = this.getActiveRootObject();
    const box = new THREE.Box3();
    if (root) box.setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    if (!box.isEmpty()) {
      box.getSize(size);
      box.getCenter(center);
    }

    return {
      targetId: this.activeTarget.id,
      targetName: this.activeTarget.name,
      category: this.activeTarget.category,
      variant: this.activeVariant,
      availableVariants: this.activeTarget.variants.map((v) => v.id),
      camera: {
        position: this.camera.position.toArray().map((n) => Number(n.toFixed(3))),
        target: this.controls.target.toArray().map((n) => Number(n.toFixed(3))),
        fov: this.camera.fov,
      },
      boundingBox: {
        min: box.min.toArray().map((n) => Number(n.toFixed(3))),
        max: box.max.toArray().map((n) => Number(n.toFixed(3))),
        size: size.toArray().map((n) => Number(n.toFixed(3))),
        center: center.toArray().map((n) => Number(n.toFixed(3))),
      },
      diagnostics: {
        shadingMode: this.shadingMode,
        wireframe: this.overlays.wireframe,
        normals: this.overlays.normals,
        pivots: this.overlays.pivots,
        bounds: this.overlays.bounds,
        grid: this.overlays.grid,
        splineHandlesVisible: this.splineHandlesVisible,
      },
      splineControlPoints: this.getControlPoints(),
      sevenLawsAudit: this.latestAuditReport,
    };
  }

  public async executeMcpCode(code: string): Promise<unknown> {
    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
    const fn = new AsyncFunction(
      'THREE',
      'scene',
      'camera',
      'renderer',
      'instance',
      'controls',
      'bridge',
      'applyCameraPreset',
      'applyLighting',
      'takeSnapshot',
      code,
    );
    const activeRoot = this.getActiveRootObject() ?? this.rigHolder;
    const activeInstance = {
      root: activeRoot,
      group: activeRoot,
      layers: this.customInstance?.layers ?? [],
      dispose: () => {},
    };
    const bridge = (typeof window !== 'undefined' && window.__dino_bridge) || null;
    const result = await fn(
      THREE,
      this.scene,
      this.camera,
      this.renderer,
      activeInstance,
      this.controls,
      bridge,
      (presetId: string) => this.applyTargetNamedCameraPreset(presetId, true),
      (presetId: StudioLightingPresetId) =>
        this.setLightingState({ ...this.lighting, presetId }),
      (presetId?: string) => this.captureViewportSnapshot(presetId),
    );
    this.updateBoundsHelper();
    this.emitTelemetry();
    return result ?? 'Executed successfully.';
  }

  private registerGlobalBridge(): void {
    if (typeof window === 'undefined') return;
    const bridgeApi: DinoBridgeAPI = {
      setOverlay: (config) => this.setOverlayConfig(config),
      getOverlayConfig: () => this.getOverlayConfig(),
      getControlPoints: () => this.getControlPoints(),
      updatePoint: (id, value) => this.updateSplineControlPoint(id, value),
      setAllPoints: (points) => this.setAllSplineControlPoints(points),
      toggleControlHandles: (visible) => this.toggleSplineHandles(visible),
      evaluateSilhouetteMatch: () => this.evaluateSilhouetteMatch(),
      exportToCode: () => this.exportSplineCode(),
      getSceneInfo: () => this.getMcpSceneInfo(),
      switchTarget: (targetId, variant) =>
        this.setTargetAndVariant(targetId, variant),
      listTargets: () =>
        ALL_INSPECTOR_TARGETS.map((t) => ({
          id: t.id,
          name: t.name,
          category: t.category,
          variants: t.variants.map((v) => v.id),
        })),
      captureViewport: (presetId, filename) =>
        this.captureViewportSnapshot(presetId, filename),
      setDiagnostics: (opts) => {
        const nextOverlays = { ...this.overlays };
        if (opts.wireframe !== undefined) nextOverlays.wireframe = opts.wireframe;
        if (opts.normals !== undefined) nextOverlays.normals = opts.normals;
        if (opts.grid !== undefined) nextOverlays.grid = opts.grid;
        if (opts.skeleton !== undefined) nextOverlays.skeleton = opts.skeleton;
        this.setOverlays(nextOverlays);
        if (opts.shadingMode) {
          this.setShadingMode(opts.shadingMode as StudioShadingMode);
        }
        if (opts.rotate !== undefined) {
          this.setPose({ ...this.pose, turntable: opts.rotate });
        }
        return this.getMcpSceneInfo();
      },
      executeCode: (code) => this.executeMcpCode(code),
      runSevenLawsAudit: () =>
        runSevenUniversalLawsAudit(
          this.getActiveRootObject() ?? this.rigHolder,
          this.activeTarget,
          this.activeVariant,
          this.capturedQaAnglesCount,
        ),
    };

    window.__dino_bridge = bridgeApi;

    const inspectorCtx = {
      THREE,
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      controls: this.controls,
      get instance() {
        return bridgeApi;
      },
      applyCameraPreset: (id: string) => this.applyTargetNamedCameraPreset(id, true),
      takeSnapshot: (id?: string, name?: string) =>
        this.captureViewportSnapshot(id, name),
    };
    window.__dino_inspector = inspectorCtx;
  }

  // ============================================================================
  // POINTER PICKING, 3D SPLINE GIZMO DRAGGING & RESIZE
  // ============================================================================

  private getRaycastMeshes(): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    if (this.rig) {
      for (const pb of this.rig.proceduralBindings) {
        if (!pb.partGroup.visible) continue;
        for (const { mesh } of this.getPartMeshes(pb)) {
          if (mesh.visible) out.push(mesh);
        }
      }
    } else if (this.customInstance) {
      this.customInstance.group.traverse((child) => {
        const m = child as THREE.Mesh;
        if (m.isMesh && m.visible) {
          out.push(m);
        }
      });
    }
    return out;
  }

  private pickSplineGizmoAtClientPos(
    clientX: number,
    clientY: number,
  ): THREE.Mesh | null {
    if (!this.splineHandlesVisible || this.splineGizmoGroup.children.length === 0) {
      return null;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.scratchPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.scratchPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.scratchRaycaster.setFromCamera(this.scratchPointer, this.camera);
    const hits = this.scratchRaycaster.intersectObjects(
      this.splineGizmoGroup.children,
      false,
    );
    if (hits.length === 0) return null;
    return hits[0].object as THREE.Mesh;
  }

  private pickAtClientPos(clientX: number, clientY: number): string | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.scratchPointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.scratchPointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.scratchRaycaster.setFromCamera(this.scratchPointer, this.camera);
    const hits = this.scratchRaycaster.intersectObjects(
      this.getRaycastMeshes(),
      false,
    );
    if (hits.length === 0) return null;
    return (hits[0].object.userData.instanceId as string | undefined) ?? null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    this.activeTouchPointers.add(e.pointerId);
    if (this.activeTouchPointers.size >= 2) {
      this.multiTouchGesture = true;
      return;
    }
    this.multiTouchGesture = false;
    this.pointerDownPos.x = e.clientX;
    this.pointerDownPos.y = e.clientY;

    // Check if user clicked on a 3D Spline Control Point gizmo handle
    if (e.button === 0 && this.splineHandlesVisible) {
      const gizmoHit = this.pickSplineGizmoAtClientPos(e.clientX, e.clientY);
      if (gizmoHit && gizmoHit.userData.splinePointId) {
        const ptId = gizmoHit.userData.splinePointId as string;
        const pt = this.activeControlPoints.find((p) => p.id === ptId);
        if (pt) {
          this.draggingSplinePointId = ptId;
          this.dragStartClientY = e.clientY;
          this.dragStartValue = pt.value;
          this.controls.enabled = false;
          this.renderer.domElement.style.cursor = 'ns-resize';
          return;
        }
      }
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.draggingSplinePointId) {
      this.draggingSplinePointId = null;
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = 'grab';
      return;
    }

    const wasMultiTouch = this.multiTouchGesture;
    this.activeTouchPointers.delete(e.pointerId);
    if (this.activeTouchPointers.size === 0) {
      this.multiTouchGesture = false;
    }
    if (wasMultiTouch || e.button !== 0) return;

    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (dx * dx + dy * dy > 36) return; // User orbited, not clicked

    const hitId = this.pickAtClientPos(e.clientX, e.clientY);
    if (hitId !== this.selectedInstanceId) {
      this.selectPart(hitId, false);
      this.onPartSelect(hitId);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.draggingSplinePointId) {
      const pt = this.activeControlPoints.find(
        (p) => p.id === this.draggingSplinePointId,
      );
      if (pt) {
        const deltaY = this.dragStartClientY - e.clientY;
        const range = Math.max(0.1, pt.max - pt.min);
        const nextVal = this.dragStartValue + (deltaY / 160) * range;
        this.updateSplineControlPoint(pt.id, nextVal);
      }
      return;
    }

    const now = performance.now();
    if (now - this.lastHoverCheck < 55) return;
    this.lastHoverCheck = now;
    if (e.buttons !== 0) return;

    if (this.splineHandlesVisible) {
      const gizmoHit = this.pickSplineGizmoAtClientPos(e.clientX, e.clientY);
      if (gizmoHit) {
        this.renderer.domElement.style.cursor = 'ns-resize';
        return;
      }
    }

    const hit = this.pickAtClientPos(e.clientX, e.clientY);
    this.renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.emitTelemetry();
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.rebuildRig(false);
  };

  // ============================================================================
  // ANIMATION LOOP (WITH SOFTWARE WEBGL PACING)
  // ============================================================================

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.swTimer = setTimeout(() => {
        this.swTimer = null;
        this.tick();
      }, 65);
    } else {
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (): void => {
    this.rafId = null;
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.lastStudioDt = dt;

    if (!this.contextLost) {
      const damp = 1 - Math.exp(-dt * 9.5);
      let rigMoved = false;

      // Active Animation Studio playback (keyframe clip or procedural game action)
      if (this.animConfig.active && this.rig) {
        if (this.animConfig.playing) {
          const duration = this.getActiveAnimDuration();
          const stepT = (dt * this.animConfig.speed) / duration;
          this.animElapsedSec += dt * this.animConfig.speed;
          const isLoop =
            this.animConfig.mode === 'keyframe'
              ? Boolean(this.animConfig.clip?.loop ?? true)
              : this.animConfig.gameAnimId !== 'death';

          let nextT = this.animConfig.normalizedTime + stepT;
          let stillPlaying = true;
          if (nextT >= 1) {
            if (isLoop) {
              nextT = nextT % 1;
            } else {
              nextT = 1;
              stillPlaying = false;
              this.animConfig.playing = false;
            }
          }
          this.animConfig.normalizedTime = nextT;
          this.applyAnimationFrame();
          rigMoved = true;

          if (
            this.onAnimTimeUpdate &&
            (!stillPlaying || now - this.lastAnimUiEmit >= 32)
          ) {
            this.lastAnimUiEmit = now;
            this.onAnimTimeUpdate(nextT, stillPlaying);
          }
        }
      } else if (this.customInstance?.update) {
        // Botanical / Lithic harmonic wind, water cascade & firelight physics
        this.customInstance.update(now * 0.001, dt);
        rigMoved = true;
      }

      // Ambient breathing & soft-body micro-life when idle
      if (!this.animConfig.active && this.rig) {
        this.rig.syncSkeletonAndSoftBody?.(dt, now * 0.001, 0.55);
      }

      // Smooth damped exploded view
      if (Math.abs(this.explodeTarget - this.explodeCurrent) > 0.0008) {
        this.explodeCurrent += (this.explodeTarget - this.explodeCurrent) * damp;
        this.applyExplodeImmediate(this.explodeCurrent);
        rigMoved = true;
      }

      // Smooth damped solo-isolation recentering
      if (this.rigOffsetCurrent.distanceToSquared(this.rigOffsetTarget) > 0.00004) {
        this.rigOffsetCurrent.lerp(this.rigOffsetTarget, damp);
        this.rigHolder.position.copy(this.rigOffsetCurrent);
        rigMoved = true;
      }

      // Turntable rotation
      if (this.pose.turntable) {
        this.rigHolder.rotation.y += dt * 0.48;
        rigMoved = true;
      }

      const activeRoot = this.getActiveRootObject();
      if (rigMoved && activeRoot) {
        activeRoot.updateMatrixWorld(true);
        this.syncOverlayWorldMatrices();
        this.updateBoundsHelper();
      }

      // Smooth damped camera preset transitions
      if (this.camAnimActive) {
        const camDamp = 1 - Math.exp(-dt * 8.0);
        this.camera.position.lerp(this.camDesiredPos, camDamp);
        this.controls.target.lerp(this.camDesiredTarget, camDamp);
        if (
          this.camera.position.distanceToSquared(this.camDesiredPos) < 0.0004 &&
          this.controls.target.distanceToSquared(this.camDesiredTarget) < 0.0004
        ) {
          this.camAnimActive = false;
        }
      }

      this.controls.update();

      if (
        !this.isSoftwareGl &&
        this.dof.enabled &&
        this.composer &&
        this.bokehPass
      ) {
        if (this.dof.autoFocus) {
          const dist = this.camera.position.distanceTo(this.controls.target);
          this.dof.focusDistance +=
            (Math.max(0.5, Math.min(35, dist)) - this.dof.focusDistance) *
            Math.min(1, dt * 12);
          this.syncBokehUniforms();
        }
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    this.scheduleNextFrame();
  };

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.swTimer !== null) clearTimeout(this.swTimer);

    this.renderer.domElement.removeEventListener(
      'pointerdown',
      this.handlePointerDown,
    );
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener(
      'pointermove',
      this.handlePointerMove,
    );
    this.renderer.domElement.removeEventListener(
      'webglcontextlost',
      this.handleContextLost,
    );
    this.renderer.domElement.removeEventListener(
      'webglcontextrestored',
      this.handleContextRestored,
    );
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();

    this.clearScultaAccessory();
    this.clearRig();
    this.clearSplineGizmos();
    this.splineGizmoSphereGeo.dispose();
    this.controls.dispose();
    this.envRT.dispose();
    this.pmremGenerator.dispose();

    this.clayMat.dispose();
    this.normalMat.dispose();
    this.silhouetteMat.dispose();
    this.ghostMat.dispose();
    this.wireMat.dispose();
    this.wireSelectedMat.dispose();
    this.normalLineMat.dispose();
    this.pivotSphereGeo.dispose();
    this.pivotSphereMat.dispose();
    this.pivotAxisMats.x.dispose();
    this.pivotAxisMats.y.dispose();
    this.pivotAxisMats.z.dispose();
    this.pivotAxisGeos.x.dispose();
    this.pivotAxisGeos.y.dispose();
    this.pivotAxisGeos.z.dispose();
    this.shadowFloor.geometry.dispose();
    (this.shadowFloor.material as THREE.Material).dispose();
    this.boundsHelper.dispose();

    this.gridGroup.traverse((obj) => {
      const m = obj as THREE.Line;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((x) => x.dispose());
        else m.material.dispose();
      }
    });

    if (this.bokehPass) {
      this.bokehPass.dispose();
      this.bokehPass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

