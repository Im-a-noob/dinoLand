import * as THREE from 'three';
import { SpeciesId } from '../types';

export type InspectorTargetCategory =
  | 'Fauna'
  | 'Flora'
  | 'Lithic'
  | 'Architecture';

export type SplinePointCategory =
  | 'width'
  | 'height'
  | 'camber'
  | 'dorsal_crest'
  | 'anal_crest';

export interface SplineControlPoint {
  id: string;
  name: string;
  category: SplinePointCategory;
  /** Normalized longitudinal or structural coordinate [0..1] */
  t: number;
  /** Current multiplier / amplitude value */
  value: number;
  min: number;
  max: number;
  step: number;
  /** 3D position in local rig/target space for interactive gizmo handle */
  worldPos: THREE.Vector3;
}

export interface InspectorCameraPreset {
  id: string;
  name: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
}

export interface InspectorLayer {
  id: string;
  name: string;
  visible: boolean;
  triangles: number;
  vertices: number;
}

export interface TargetVariantSpec {
  id: string;
  name: string;
  swatch?: string;
}

export interface TargetInstance {
  targetId: string;
  variant: string;
  group: THREE.Group;
  cameraPresets: InspectorCameraPreset[];
  layers: InspectorLayer[];
  setLayerVisible: (layerId: string, visible: boolean) => void;
  controlPoints: SplineControlPoint[];
  updateControlPoint: (pointId: string, value: number) => boolean;
  update?: (elapsedTime: number, dt: number) => void;
  dispose: () => void;
}

export interface InspectorTarget {
  id: string;
  name: string;
  category: InspectorTargetCategory;
  description: string;
  /** Whether this target uses the full 14-species DinosaurRig pipeline */
  isDinoSpecies?: boolean;
  speciesId?: SpeciesId;
  variants: TargetVariantSpec[];
  /** Canonical world-scale height/length range in meters [min, max] for Law 1 Audit */
  canonicalScaleRange: [number, number];
  /** Reference blueprint presets available for this target */
  defaultBlueprintId: string;
  create?: (
    variant: string,
    maxAnisotropy: number,
    castShadow: boolean,
  ) => TargetInstance;
}

export interface OverlayConfig {
  enabled: boolean;
  imageUrl: string;
  blueprintId: string;
  opacity: number;
  view: 'side' | 'top' | 'front' | 'custom';
  scale: number;
  offsetX: number;
  offsetY: number;
  showDiffHeatmap: boolean;
}

export interface SilhouetteEvaluationResult {
  iou: number;
  matchPercentage: string;
  renderPixelCount: number;
  referencePixelCount: number;
  intersectionCount: number;
  diffDataUrl?: string;
}

export interface LawCheckResult {
  lawNumber: 1 | 2 | 3 | 4 | 5 | 6 | 7;
  title: string;
  shortName: string;
  passed: boolean;
  score: number; // 0..100
  metricLabel: string;
  detail: string;
}

export interface MeshRefinementAuditReport {
  targetId: string;
  variant: string;
  overallScore: number;
  passedCount: number;
  totalLaws: 7;
  laws: LawCheckResult[];
  dimensions: { width: number; height: number; depth: number };
  minY: number;
  invertedNormalTriangles: number;
  doubleSideSolidMeshes: number;
}

export interface QaSnapshotFrame {
  id: string;
  label: string;
  presetId: string;
  dataUrl: string;
  timestamp: number;
}

/**
 * Global window.__koi_bridge & window.__dino_bridge API contract
 * matching REALTIME_3D_REFERENCE_BRIDGE.md & MCP_FOR_MESH_INSPECTOR.md
 */
export interface KoiBridgeAPI {
  setOverlay: (config: Partial<OverlayConfig>) => OverlayConfig;
  getOverlayConfig: () => OverlayConfig;
  getControlPoints: () => SplineControlPoint[];
  updatePoint: (id: string, value: number) => boolean;
  setAllPoints: (points: { id: string; value: number }[]) => void;
  toggleControlHandles: (visible?: boolean) => boolean;
  evaluateSilhouetteMatch: () => Promise<SilhouetteEvaluationResult>;
  exportToCode: () => string;
  getSceneInfo: () => Record<string, unknown>;
  switchTarget: (targetId: string, variant?: string) => boolean;
  listTargets: () => Array<{
    id: string;
    name: string;
    category: InspectorTargetCategory;
    variants: string[];
  }>;
  captureViewport: (
    preset?: string,
    filename?: string,
  ) => Promise<{ filename: string; dataUrl: string }>;
  setDiagnostics: (opts: {
    wireframe?: boolean;
    normals?: boolean;
    grid?: boolean;
    rotate?: boolean;
    lighting?: string;
  }) => Record<string, unknown>;
  executeCode: (code: string) => Promise<unknown>;
  runSevenLawsAudit: () => MeshRefinementAuditReport;
}

declare global {
  interface Window {
    __koi_bridge?: KoiBridgeAPI;
    __dino_bridge?: KoiBridgeAPI;
    __koi_inspector?: Record<string, unknown>;
    __dino_inspector?: Record<string, unknown>;
  }
}

