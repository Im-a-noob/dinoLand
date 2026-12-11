import type {
  OverlayConfig,
  SilhouetteEvaluationResult,
  SplineControlPoint,
} from './types';

export interface ReferenceBlueprintPreset {
  id: string;
  name: string;
  view: 'side' | 'top' | 'front';
  svgPath: string;
}

export const REFERENCE_BLUEPRINT_PRESETS: ReferenceBlueprintPreset[] = [
  {
    id: 'trex_side',
    name: 'Tyrannosaurus Rex Side Profile',
    view: 'side',
    svgPath:
      'M 24.4 131.1 L 29.2 128.9 L 38.9 128.0 L 53.3 126.3 L 72.6 128.7 L 91.9 127.1 L 106.3 121.2 L 120.8 114.9 L 135.2 112.3 L 149.7 109.2 L 169.0 106.3 L 178.6 103.2 L 188.2 95.2 L 197.9 92.0 L 212.3 94.0 L 231.6 98.7 L 231.6 119.3 L 212.3 122.2 L 197.9 123.5 L 188.2 128.6 L 183.4 153.7 L 178.6 156.9 L 169.0 142.3 L 159.3 145.4 L 154.5 195.4 L 130.4 195.9 L 120.8 184.3 L 116.0 153.0 L 96.7 147.6 L 72.6 140.5 L 48.5 134.1 L 24.4 135.0 Z',
  },
  {
    id: 'raptor_side',
    name: 'Velociraptor Side Profile',
    view: 'side',
    svgPath:
      'M 24.4 128.8 L 38.9 126.5 L 58.1 126.0 L 82.2 126.6 L 106.3 129.4 L 130.4 130.4 L 154.5 129.9 L 178.6 128.9 L 188.2 127.9 L 197.9 111.4 L 207.5 108.0 L 222.0 110.4 L 231.6 113.2 L 231.6 122.9 L 217.1 123.9 L 207.5 130.9 L 202.7 169.1 L 193.0 172.3 L 188.2 156.1 L 173.8 156.5 L 169.0 195.5 L 144.9 195.0 L 135.2 148.7 L 116.0 141.3 L 91.9 136.2 L 63.0 131.0 L 24.4 130.7 Z',
  },
  {
    id: 'triceratops_side',
    name: 'Triceratops Side Profile',
    view: 'side',
    svgPath:
      'M 24.4 170.3 L 38.9 165.5 L 58.1 145.8 L 77.4 123.6 L 96.7 109.5 L 120.8 108.4 L 144.9 113.1 L 164.1 119.6 L 173.8 97.7 L 188.2 112.5 L 202.7 114.6 L 222.0 102.0 L 226.8 123.9 L 231.6 120.6 L 231.6 143.7 L 212.3 150.1 L 193.0 152.1 L 183.4 159.0 L 178.6 195.0 L 164.1 195.0 L 154.5 162.8 L 125.6 161.6 L 111.1 196.0 L 96.7 195.8 L 91.9 155.0 L 72.6 159.9 L 48.5 172.7 L 24.4 176.0 Z',
  },
  {
    id: 'spinosaurus_side',
    name: 'Spinosaurus Sail Side Profile',
    view: 'side',
    svgPath:
      'M 18 118 Q 62 110 92 104 Q 102 68 130 52 Q 158 50 174 88 Q 192 84 206 72 L 244 74 L 244 84 L 212 88 L 238 94 L 204 98 Q 186 110 170 120 L 154 146 L 148 192 L 132 192 L 132 142 Q 106 138 72 126 Q 42 122 18 118 Z',
  },
  {
    id: 'titanosaurus_side',
    name: 'Titanosaurus Sauropod Side Profile',
    view: 'side',
    svgPath:
      'M 24.4 185.9 L 43.7 189.7 L 67.8 189.1 L 87.0 184.7 L 106.3 164.6 L 125.6 151.6 L 144.9 153.0 L 169.0 159.6 L 188.2 147.5 L 207.5 132.3 L 226.8 123.2 L 231.6 123.7 L 231.6 128.9 L 217.1 136.1 L 193.0 154.6 L 164.1 178.0 L 159.3 195.2 L 154.5 195.4 L 149.7 179.2 L 135.2 183.1 L 130.4 196.0 L 120.8 195.3 L 116.0 175.9 L 96.7 186.1 L 72.6 192.0 L 43.7 191.7 L 24.4 188.5 Z',
  },
  {
    id: 'stegosaurus_side',
    name: 'Stegosaurus Plated Side Profile',
    view: 'side',
    svgPath:
      'M 24.4 180.7 L 48.5 181.1 L 67.8 164.2 L 87.0 142.8 L 106.3 117.9 L 125.6 105.1 L 144.9 98.4 L 164.1 104.6 L 183.4 107.5 L 202.7 130.9 L 217.1 146.7 L 231.6 158.1 L 231.6 164.3 L 212.3 165.0 L 202.7 168.1 L 197.9 195.2 L 188.2 195.1 L 183.4 170.3 L 159.3 166.0 L 149.7 174.7 L 144.9 196.0 L 130.4 195.8 L 125.6 159.2 L 106.3 165.1 L 82.2 179.1 L 58.1 188.1 L 34.0 188.3 L 24.4 183.4 Z',
  },
  {
    id: 'ankylosaurus_side',
    name: 'Ankylosaurus Armored Side Profile',
    view: 'side',
    svgPath:
      'M 24 148 L 38 138 L 48 148 L 86 146 Q 112 118 148 118 Q 180 120 198 134 L 228 134 L 236 148 L 216 158 L 198 162 L 192 195 L 176 195 L 172 166 Q 142 168 116 166 L 110 195 L 94 195 L 90 162 L 48 158 L 38 166 L 24 156 Z',
  },
  {
    id: 'parasaurolophus_side',
    name: 'Parasaurolophus Crested Side Profile',
    view: 'side',
    svgPath:
      'M 24.4 125.1 L 53.3 124.0 L 82.2 126.7 L 111.1 130.0 L 135.2 133.1 L 154.5 124.4 L 183.4 125.2 L 188.2 98.0 L 202.7 94.4 L 222.0 99.2 L 231.6 102.8 L 231.6 110.8 L 217.1 115.5 L 212.3 121.3 L 207.5 169.5 L 197.9 158.8 L 183.4 154.6 L 164.1 170.1 L 159.3 196.0 L 144.9 190.0 L 140.0 150.9 L 116.0 144.8 L 87.0 135.4 L 58.1 129.2 L 24.4 126.8 Z',
  },
  {
    id: 'pteranodon_side',
    name: 'Pteranodon Aerial Side Profile',
    view: 'side',
    svgPath:
      'M 52 122 Q 92 118 124 114 Q 146 108 164 94 L 142 74 L 178 88 L 244 96 L 182 106 Q 160 124 128 130 Q 86 132 52 122 Z',
  },
  {
    id: 'quetzalcoatlus_side',
    name: 'Quetzalcoatlus Side Profile',
    view: 'side',
    svgPath:
      'M 54 126 Q 94 122 124 116 Q 148 100 166 72 L 154 58 L 180 68 L 246 74 L 186 84 Q 162 116 126 132 Q 86 134 54 126 Z',
  },
  {
    id: 'mosasaurus_side',
    name: 'Mosasaurus Marine Side Profile',
    view: 'side',
    svgPath:
      'M 14 116 L 34 94 L 40 112 Q 86 104 134 102 Q 178 102 204 106 L 244 112 L 212 118 L 238 126 Q 204 130 168 126 L 158 148 L 142 132 Q 112 130 88 126 L 78 144 L 68 126 Q 42 122 14 116 Z',
  },
  {
    id: 'plesiosaurus_side',
    name: 'Plesiosaurus Pelagic Side Profile',
    view: 'side',
    svgPath:
      'M 34 124 Q 68 116 96 110 Q 134 106 164 112 Q 186 92 202 68 L 232 66 L 228 76 L 204 78 Q 186 106 168 126 L 158 158 L 140 134 Q 116 134 96 132 L 88 156 L 76 130 Z',
  },
  {
    id: 'prehistoric_fern_side',
    name: 'Cretaceous Tree Fern Silhouette',
    view: 'side',
    svgPath:
      'M 118 192 L 122 92 Q 96 76 58 84 Q 90 66 120 78 Q 118 50 128 36 Q 136 52 136 78 Q 166 64 198 84 Q 160 76 134 92 L 138 192 Z',
  },
  {
    id: 'basalt_monolith_side',
    name: 'Volcanic Basalt Monolith',
    view: 'side',
    svgPath:
      'M 78 192 L 94 74 L 122 36 L 148 64 L 158 122 L 182 148 L 186 192 Z',
  },
  {
    id: 'dino_nest_side',
    name: 'Rookery Nest & Egg Clutch',
    view: 'side',
    svgPath:
      'M 48 192 Q 66 154 92 152 Q 108 118 128 118 Q 148 118 164 152 Q 190 154 208 192 Z',
  },
  {
    id: 'primal_shrine_side',
    name: 'Primal Obsidian Altar',
    view: 'side',
    svgPath:
      'M 64 192 L 74 166 L 96 166 L 106 98 L 128 46 L 150 98 L 160 166 L 182 166 L 192 192 Z',
  },
];

const blueprintUrlCache = new Map<string, string>();

export function getBlueprintDataUrl(blueprintId: string): string {
  const cached = blueprintUrlCache.get(blueprintId);
  if (cached) return cached;

  const preset =
    REFERENCE_BLUEPRINT_PRESETS.find((b) => b.id === blueprintId) ??
    REFERENCE_BLUEPRINT_PRESETS[0];

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">
    <path d="${preset.svgPath}" fill="rgba(56, 189, 248, 0.28)" stroke="#38bdf8" stroke-width="2.5" stroke-linejoin="round"/>
  </svg>`;
  const url = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  blueprintUrlCache.set(blueprintId, url);
  return url;
}

function hexToRgb(hexNum: number): [number, number, number] {
  return [(hexNum >> 16) & 255, (hexNum >> 8) & 255, hexNum & 255];
}

export async function evaluateCanvasSilhouetteIoU(
  webglCanvas: HTMLCanvasElement,
  overlayConfig: OverlayConfig,
  bgColorHex = 0x1b1e23,
): Promise<SilhouetteEvaluationResult> {
  const size = 256;
  if (typeof document === 'undefined') {
    return {
      iou: 0,
      matchPercentage: '0.0%',
      renderPixelCount: 0,
      referencePixelCount: 0,
      intersectionCount: 0,
    };
  }

  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = size;
  renderCanvas.height = size;
  const rCtx = renderCanvas.getContext('2d')!;
  rCtx.drawImage(webglCanvas, 0, 0, size, size);
  const renderData = rCtx.getImageData(0, 0, size, size).data;

  const refCanvas = document.createElement('canvas');
  refCanvas.width = size;
  refCanvas.height = size;
  const refCtx = refCanvas.getContext('2d')!;

  const refUrl =
    overlayConfig.imageUrl ||
    getBlueprintDataUrl(overlayConfig.blueprintId || 'trex_side');

  await new Promise<void>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      refCtx.clearRect(0, 0, size, size);
      refCtx.save();
      const cx = size * 0.5 + (overlayConfig.offsetX / Math.max(1, webglCanvas.clientWidth || size)) * size;
      const cy = size * 0.5 + (overlayConfig.offsetY / Math.max(1, webglCanvas.clientHeight || size)) * size;
      refCtx.translate(cx, cy);
      refCtx.scale(overlayConfig.scale, overlayConfig.scale);
      refCtx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
      refCtx.restore();
      resolve();
    };
    img.onerror = () => resolve();
    img.src = refUrl;
  });

  const refData = refCtx.getImageData(0, 0, size, size).data;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = size;
  diffCanvas.height = size;
  const diffCtx = diffCanvas.getContext('2d')!;
  const diffImg = diffCtx.createImageData(size, size);

  const [bgR, bgG, bgB] = hexToRgb(bgColorHex);
  let renderCount = 0;
  let refCount = 0;
  let interCount = 0;

  for (let i = 0; i < size * size; i++) {
    const idx4 = i * 4;
    const dr = Math.abs(renderData[idx4] - bgR);
    const dg = Math.abs(renderData[idx4 + 1] - bgG);
    const db = Math.abs(renderData[idx4 + 2] - bgB);
    const isMesh = dr + dg + db > 22;
    const isRef = refData[idx4 + 3] > 28;

    if (isMesh) renderCount++;
    if (isRef) refCount++;
    if (isMesh && isRef) {
      interCount++;
      diffImg.data[idx4] = 52;
      diffImg.data[idx4 + 1] = 211;
      diffImg.data[idx4 + 2] = 153;
      diffImg.data[idx4 + 3] = 185;
    } else if (isMesh && !isRef) {
      diffImg.data[idx4] = 244;
      diffImg.data[idx4 + 1] = 63;
      diffImg.data[idx4 + 2] = 94;
      diffImg.data[idx4 + 3] = 155;
    } else if (!isMesh && isRef) {
      diffImg.data[idx4] = 56;
      diffImg.data[idx4 + 1] = 189;
      diffImg.data[idx4 + 2] = 248;
      diffImg.data[idx4 + 3] = 140;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);
  const union = renderCount + refCount - interCount;
  const iou = union > 0 ? interCount / union : 0;

  return {
    iou,
    matchPercentage: `${(iou * 100).toFixed(1)}%`,
    renderPixelCount: renderCount,
    referencePixelCount: refCount,
    intersectionCount: interCount,
    diffDataUrl: diffCanvas.toDataURL('image/png'),
  };
}

export function exportSplinePointsToTypeScript(
  targetId: string,
  variant: string,
  points: SplineControlPoint[],
): string {
  const entries = points
    .map(
      (p) =>
        `  { id: '${p.id}', category: '${p.category}', t: ${p.t.toFixed(2)}, value: ${p.value.toFixed(3)} }, // ${p.name}`,
    )
    .join('\n');

  return `// Exported from Dino Mesh Inspector Studio (${targetId} :: ${variant})\nexport const ${targetId.toUpperCase()}_SPLINE_PROFILE = [\n${entries}\n] as const;`;
}
