import * as THREE from 'three';
import type {
  SmartMaterialConfig,
  ViewportInspectMode,
  VoxelSurfaceMode,
} from '../types';
import { smartMaterialUtility } from '../smartMaterial';
import { updateSculptedTexturesAnisotropy } from '../model/proceduralTextures';

let sharedOutlineTexture: THREE.CanvasTexture | null = null;
let sharedMicroBumpTexture: THREE.CanvasTexture | null = null;
let sharedBodyMaterial: THREE.MeshStandardMaterial | null = null;
let sharedSilhouetteMaterial: THREE.MeshBasicMaterial | null = null;
let sharedClayMaterial: THREE.MeshStandardMaterial | null = null;
let sharedSmoothClayMaterial: THREE.MeshStandardMaterial | null = null;
let sharedBioMechShellMaterial: THREE.MeshStandardMaterial | null = null;
const sharedEyeMaterialCache = new Map<string, THREE.MeshStandardMaterial>();

export const TILE_PX = 6;
export const TILE_COLS = 16;
export const TILE_ROWS = 2;

function getMicroBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (sharedMicroBumpTexture) return sharedMicroBumpTexture;
  const width = TILE_COLS * TILE_PX;
  const height = TILE_ROWS * TILE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  for (let row = 0; row < TILE_ROWS; row++) {
    const isSideWall = row === 1;
    for (let mask = 0; mask < TILE_COLS; mask++) {
      const ox = mask * TILE_PX;
      const oy = row * TILE_PX;
      const outlineTop = (mask & 1) !== 0;
      const outlineRight = (mask & 2) !== 0;
      const outlineBottom = (mask & 4) !== 0;
      const outlineLeft = (mask & 8) !== 0;

      for (let py = 0; py < TILE_PX; py++) {
        for (let px = 0; px < TILE_PX; px++) {
          const isEdge =
            (outlineTop && py === 0) ||
            (outlineBottom && py === TILE_PX - 1) ||
            (outlineLeft && px === 0) ||
            (outlineRight && px === TILE_PX - 1);
          const slashGrain = (px * 3 + py * 2 + mask) % 5 === 0 ? -18 : 12;
          const v = isEdge
            ? 84
            : Math.max(
                110,
                Math.min(245, (isSideWall ? 168 : 196) + slashGrain),
              );
          ctx.fillStyle = `rgb(${v},${v},${v})`;
          ctx.fillRect(ox + px, oy + py, 1, 1);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  sharedMicroBumpTexture = tex;
  return tex;
}

function getOutlineSliceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  if (sharedOutlineTexture) return sharedOutlineTexture;

  const width = TILE_COLS * TILE_PX;
  const height = TILE_ROWS * TILE_PX;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  for (let row = 0; row < TILE_ROWS; row++) {
    const isSideWall = row === 1;
    for (let mask = 0; mask < TILE_COLS; mask++) {
      const ox = mask * TILE_PX;
      const oy = row * TILE_PX;
      const outlineTop = (mask & 1) !== 0;
      const outlineRight = (mask & 2) !== 0;
      const outlineBottom = (mask & 4) !== 0;
      const outlineLeft = (mask & 8) !== 0;

      for (let py = 0; py < TILE_PX; py++) {
        for (let px = 0; px < TILE_PX; px++) {
          const isTopPx = py === 0;
          const isBottomPx = py === TILE_PX - 1;
          const isLeftPx = px === 0;
          const isRightPx = px === TILE_PX - 1;

          const isEdgeOutline =
            (outlineTop && isTopPx) ||
            (outlineBottom && isBottomPx) ||
            (outlineLeft && isLeftPx) ||
            (outlineRight && isRightPx);

          if (isEdgeOutline) {
            ctx.fillStyle = 'rgb(228, 226, 232)';
          } else {
            const checker = (px + py) % 2 === 0;
            const v = isSideWall ? (checker ? 250 : 244) : checker ? 255 : 250;
            ctx.fillStyle = `rgb(${v},${v},${v})`;
          }
          ctx.fillRect(ox + px, oy + py, 1, 1);
        }
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.anisotropy = Math.min(4, maxAnisotropy);
  tex.needsUpdate = true;
  sharedOutlineTexture = tex;
  return tex;
}

export function updateSpriteStackAnisotropy(anisotropy: number): void {
  const clamped = Math.max(1, Math.min(4, anisotropy));
  if (sharedOutlineTexture) {
    sharedOutlineTexture.anisotropy = clamped;
    sharedOutlineTexture.needsUpdate = true;
  }
  if (sharedMicroBumpTexture) {
    sharedMicroBumpTexture.anisotropy = clamped;
    sharedMicroBumpTexture.needsUpdate = true;
  }
  smartMaterialUtility.updateAnisotropy(clamped);
  updateSculptedTexturesAnisotropy(clamped);
}

export function getSharedSpriteStackMaterial(
  maxAnisotropy: number,
): THREE.MeshStandardMaterial {
  if (sharedBodyMaterial) return sharedBodyMaterial;
  const mat = new THREE.MeshStandardMaterial({
    map: getOutlineSliceTexture(maxAnisotropy),
    bumpMap: getMicroBumpTexture(maxAnisotropy),
    bumpScale: 0.018,
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.06,
  });
  sharedBodyMaterial = mat;
  return mat;
}

export function getSmartSpriteStackMaterial(
  smartCfg: SmartMaterialConfig,
  maxAnisotropy: number,
  inWater = false,
): THREE.Material {
  const inspectMode = smartCfg.inspectMode;
  if (inspectMode === 'silhouette') {
    if (!sharedSilhouetteMaterial) {
      sharedSilhouetteMaterial = new THREE.MeshBasicMaterial({
        color: '#0A090C',
      });
    }
    return sharedSilhouetteMaterial;
  }

  if (inspectMode === 'clay_ao') {
    const isSmooth =
      smartCfg.surfaceMode === 'smooth_skin' ||
      (smartCfg.surfaceMode === undefined &&
        smartCfg.voxelPreset === 'smooth_skin');
    if (isSmooth) {
      if (!sharedSmoothClayMaterial) {
        sharedSmoothClayMaterial = new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.86,
          metalness: 0.02,
        });
      }
      return sharedSmoothClayMaterial;
    }
    if (!sharedClayMaterial) {
      sharedClayMaterial = new THREE.MeshStandardMaterial({
        bumpMap: getMicroBumpTexture(maxAnisotropy),
        bumpScale: 0.028,
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.02,
      });
    }
    return sharedClayMaterial;
  }

  if (inspectMode === 'biomech') {
    if (!sharedBioMechShellMaterial) {
      sharedBioMechShellMaterial = new THREE.MeshStandardMaterial({
        color: '#1E293B',
        vertexColors: false,
        roughness: 0.4,
        metalness: 0.25,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
    }
    return sharedBioMechShellMaterial;
  }

  return smartMaterialUtility.getMaterial(smartCfg, maxAnisotropy, inWater);
}

export function getSharedEyeMaterial(
  eyeHex: string,
  inspectMode: ViewportInspectMode = 'final',
): THREE.Material {
  if (inspectMode === 'silhouette') {
    if (!sharedSilhouetteMaterial) {
      sharedSilhouetteMaterial = new THREE.MeshBasicMaterial({
        color: '#0A090C',
      });
    }
    return sharedSilhouetteMaterial;
  }
  const key = `${eyeHex.toLowerCase()}::${inspectMode}`;
  const existing = sharedEyeMaterialCache.get(key);
  if (existing) return existing;
  const mat = new THREE.MeshStandardMaterial({
    color: inspectMode === 'clay_ao' ? '#7E7267' : eyeHex,
    emissive: inspectMode === 'clay_ao' ? '#000000' : eyeHex,
    emissiveIntensity: inspectMode === 'clay_ao' ? 0 : 0.65,
    roughness: inspectMode === 'clay_ao' ? 0.88 : 0.16,
    metalness: 0.08,
  });
  sharedEyeMaterialCache.set(key, mat);
  return mat;
}

export interface VoxelOperatorOptions {
  surfaceMode: VoxelSurfaceMode;
  bevelAmount: number;
  taubinSmooth: number;
  terraceLock: number;
  smoothNormals: number;
}

export const DEFAULT_VOXEL_OPERATORS: VoxelOperatorOptions = {
  surfaceMode: 'sculpted_3d',
  bevelAmount: 0.0,
  taubinSmooth: 0.75,
  terraceLock: 0.0,
  smoothNormals: 1.0,
};

export function smartConfigToVoxelOperators(
  cfg?: SmartMaterialConfig,
): VoxelOperatorOptions {
  if (!cfg) return DEFAULT_VOXEL_OPERATORS;
  const surfaceMode: VoxelSurfaceMode =
    cfg.surfaceMode ??
    (cfg.voxelPreset === 'sculpted_3d'
      ? 'sculpted_3d'
      : cfg.voxelPreset === 'smooth_skin'
        ? 'smooth_skin'
        : 'voxel');
  return {
    surfaceMode,
    bevelAmount: Math.max(
      0,
      Math.min(1, cfg.bevelAmount ?? DEFAULT_VOXEL_OPERATORS.bevelAmount),
    ),
    taubinSmooth: Math.max(
      0,
      Math.min(1, cfg.taubinSmooth ?? DEFAULT_VOXEL_OPERATORS.taubinSmooth),
    ),
    terraceLock: Math.max(
      0,
      Math.min(1, cfg.terraceLock ?? DEFAULT_VOXEL_OPERATORS.terraceLock),
    ),
    smoothNormals: Math.max(
      0,
      Math.min(1, cfg.smoothNormals ?? DEFAULT_VOXEL_OPERATORS.smoothNormals),
    ),
  };
}

function quantOpStep(v: number): number {
  return Math.round(Math.max(0, Math.min(1, v)) * 10);
}

export function getVoxelOperatorKey(ops: VoxelOperatorOptions): string {
  if (ops.surfaceMode === 'sculpted_3d') return 'sc3d';
  const modeTag = ops.surfaceMode === 'smooth_skin' ? 'skin' : 'vox';
  return `${modeTag}_b${quantOpStep(ops.bevelAmount)}_t${quantOpStep(ops.taubinSmooth)}_l${quantOpStep(ops.terraceLock)}_n${quantOpStep(ops.smoothNormals)}`;
}
