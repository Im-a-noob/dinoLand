import * as THREE from 'three';

/**
 * In-Browser Procedural Texture Extractor for Dino Simulator
 *
 * Because Dino Simulator synthesizes PBR maps procedurally onto HTML5 Canvases
 * (Skin Albedo, Sobel Normal, Roughness, Cavity AO, Terrain Albedo/Normal,
 * Membrane Veins, Keratin, Iris), this module lets developers inspect and extract
 * live textures directly from a Three.js scene into `.webp` (for immediate web
 * delivery) or lossless `.png` (to feed into `scripts/extract-and-compress-assets.mjs`
 * for `.ktx2` Basis Universal UASTC/ETC1S transcoding).
 */

export type ExtractedMapRole = 'albedo' | 'normal' | 'roughness' | 'ao' | 'data';

export interface ExtractedTextureArtifact {
  key: string;
  slot: string;
  role: ExtractedMapRole;
  colorSpace: 'srgb' | 'linear';
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/png';
  blob: Blob;
  bytes: number;
  estimatedRgbaVramBytes: number;
  estimatedKtx2VramBytes: number;
}

export interface SceneExtractionReport {
  textures: ExtractedTextureArtifact[];
  totalCompressedBytes: number;
  totalRgbaVramBytes: number;
  totalKtx2VramBytes: number;
  estimatedVramSavingsPct: number;
}

const SLOT_METADATA: ReadonlyArray<{
  slot: string;
  role: ExtractedMapRole;
  colorSpace: 'srgb' | 'linear';
}> = [
  { slot: 'map', role: 'albedo', colorSpace: 'srgb' },
  { slot: 'emissiveMap', role: 'albedo', colorSpace: 'srgb' },
  { slot: 'normalMap', role: 'normal', colorSpace: 'linear' },
  { slot: 'roughnessMap', role: 'roughness', colorSpace: 'linear' },
  { slot: 'metalnessMap', role: 'data', colorSpace: 'linear' },
  { slot: 'aoMap', role: 'ao', colorSpace: 'linear' },
  { slot: 'alphaMap', role: 'data', colorSpace: 'linear' },
  { slot: 'bumpMap', role: 'normal', colorSpace: 'linear' },
];

function sanitizeFileKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

/**
 * Draws any HTMLCanvasElement, HTMLImageElement, ImageBitmap, or DataTexture
 * onto a 2D canvas and encodes it as `.webp` or lossless `.png`.
 */
export async function encodeTextureToBlob(
  texture: THREE.Texture,
  format: 'webp' | 'png' = 'webp',
  quality = 0.85,
  maxSize = 1024,
): Promise<{ blob: Blob; width: number; height: number } | null> {
  if (typeof document === 'undefined') return null;

  const img = texture.image as
    | HTMLCanvasElement
    | HTMLImageElement
    | ImageBitmap
    | { width?: number; height?: number; data?: Uint8Array | Uint8ClampedArray }
    | null
    | undefined;

  if (!img) return null;

  const rawW =
    'naturalWidth' in img && img.naturalWidth
      ? img.naturalWidth
      : img.width ?? 0;
  const rawH =
    'naturalHeight' in img && img.naturalHeight
      ? img.naturalHeight
      : img.height ?? 0;

  if (rawW <= 0 || rawH <= 0) return null;

  const scale = Math.min(1, maxSize / Math.max(rawW, rawH));
  const width = Math.max(1, Math.round(rawW * scale));
  const height = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (
    img instanceof HTMLCanvasElement ||
    (typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) ||
    (typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap)
  ) {
    ctx.drawImage(img, 0, 0, width, height);
  } else if (
    'data' in img &&
    img.data &&
    (img.data instanceof Uint8Array || img.data instanceof Uint8ClampedArray) &&
    img.data.length >= rawW * rawH * 4
  ) {
    const tmpCanvas = document.createElement('canvas');
    tmpCanvas.width = rawW;
    tmpCanvas.height = rawH;
    const tmpCtx = tmpCanvas.getContext('2d');
    if (!tmpCtx) return null;
    const clamped = new Uint8ClampedArray(rawW * rawH * 4);
    clamped.set(img.data.subarray(0, rawW * rawH * 4));
    tmpCtx.putImageData(new ImageData(clamped, rawW, rawH), 0, 0);
    ctx.drawImage(tmpCanvas, 0, 0, width, height);
  } else {
    return null;
  }

  const mimeType = format === 'webp' ? 'image/webp' : 'image/png';
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, mimeType, format === 'webp' ? quality : undefined),
  );
  if (!blob) return null;
  return { blob, width, height };
}

/**
 * Traverses a Three.js scene or DinosaurRig group, extracts every unique PBR
 * texture into `.webp` (or lossless `.png` for KTX2 encoding), and returns a
 * complete VRAM & compression audit report.
 */
export async function extractSceneTextures(
  root: THREE.Object3D,
  options?: {
    /** 'webp' for direct browser use, 'png' for feeding into toktx -> .ktx2 */
    format?: 'webp' | 'png';
    /** Lossy quality (0..1) applied to sRGB albedo maps when format='webp' */
    albedoWebpQuality?: number;
    /** Max texture edge dimension */
    maxSize?: number;
  },
): Promise<SceneExtractionReport> {
  const format = options?.format ?? 'webp';
  const albedoQuality = options?.albedoWebpQuality ?? 0.85;
  const maxSize = options?.maxSize ?? 1024;

  const seen = new Map<
    string,
    {
      texture: THREE.Texture;
      slot: string;
      role: ExtractedMapRole;
      colorSpace: 'srgb' | 'linear';
      ownerName: string;
    }
  >();

  const inspectMat = (mat: THREE.Material | null | undefined, ownerName: string) => {
    if (!mat) return;
    const rec = mat as unknown as Record<string, unknown>;
    for (let i = 0; i < SLOT_METADATA.length; i++) {
      const meta = SLOT_METADATA[i];
      const tex = rec[meta.slot];
      if (tex instanceof THREE.Texture && !seen.has(tex.uuid)) {
        seen.set(tex.uuid, {
          texture: tex,
          slot: meta.slot,
          role: meta.role,
          colorSpace: meta.colorSpace,
          ownerName: mat.name || ownerName || 'mesh',
        });
      }
    }
  };

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.material) return;
    if (Array.isArray(mesh.material)) {
      for (let i = 0; i < mesh.material.length; i++) {
        inspectMat(mesh.material[i], obj.name);
      }
    } else {
      inspectMat(mesh.material, obj.name);
    }
  });

  const textures: ExtractedTextureArtifact[] = [];
  let totalCompressedBytes = 0;
  let totalRgbaVramBytes = 0;
  let totalKtx2VramBytes = 0;
  let idx = 0;

  for (const item of seen.values()) {
    idx++;
    // Use lossless PNG/high-precision WebP for normal/data maps so tangent lighting stays crisp
    const effectiveFormat =
      format === 'png' || item.role === 'normal' ? 'png' : 'webp';
    const encoded = await encodeTextureToBlob(
      item.texture,
      effectiveFormat,
      item.role === 'albedo' ? albedoQuality : 0.96,
      maxSize,
    );
    if (!encoded) continue;

    const rgbaVram = Math.round(encoded.width * encoded.height * 4 * 1.333);
    const ktxBpp = item.role === 'albedo' ? 0.5 : 1.0;
    const ktx2Vram = Math.round(encoded.width * encoded.height * ktxBpp * 1.333);

    const key = `${sanitizeFileKey(item.ownerName)}_${item.role}_${String(idx).padStart(2, '0')}`;
    textures.push({
      key,
      slot: item.slot,
      role: item.role,
      colorSpace: item.colorSpace,
      width: encoded.width,
      height: encoded.height,
      mimeType: effectiveFormat === 'webp' ? 'image/webp' : 'image/png',
      blob: encoded.blob,
      bytes: encoded.blob.size,
      estimatedRgbaVramBytes: rgbaVram,
      estimatedKtx2VramBytes: ktx2Vram,
    });

    totalCompressedBytes += encoded.blob.size;
    totalRgbaVramBytes += rgbaVram;
    totalKtx2VramBytes += ktx2Vram;
  }

  const estimatedVramSavingsPct =
    totalRgbaVramBytes > 0
      ? Number(
          (((totalRgbaVramBytes - totalKtx2VramBytes) / totalRgbaVramBytes) * 100).toFixed(1),
        )
      : 0;

  return {
    textures,
    totalCompressedBytes,
    totalRgbaVramBytes,
    totalKtx2VramBytes,
    estimatedVramSavingsPct,
  };
}

/**
 * Triggers a clean browser download for an extracted texture artifact.
 */
export function downloadExtractedTexture(artifact: ExtractedTextureArtifact): void {
  if (typeof document === 'undefined') return;
  const ext = artifact.mimeType === 'image/webp' ? 'webp' : 'png';
  const url = URL.createObjectURL(artifact.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${artifact.key}.${ext}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
