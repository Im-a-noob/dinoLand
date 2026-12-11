import {
  OverlayConfig,
  SilhouetteEvaluationResult,
  SplineControlPoint,
} from './types';

export interface BlueprintPreset {
  id: string;
  name: string;
  view: 'side' | 'top' | 'front';
  description: string;
  /** Draws the canonical 2D anatomical/architectural reference silhouette onto a 2D canvas */
  drawSilhouette: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
}

function drawPolygonPath(
  ctx: CanvasRenderingContext2D,
  pts: Array<[number, number]>,
  w: number,
  h: number,
) {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0] * w, pts[i][1] * h);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

export const REFERENCE_BLUEPRINT_PRESETS: BlueprintPreset[] = [
  {
    id: 'trex_side',
    name: 'Theropod Apex Profile (Side)',
    view: 'side',
    description:
      'Canonical lateral silhouette for Tyrannosaurus, Allosaurus & Carnotaurus with deep box skull, S-neck, and counterbalanced caudofemoralis tail.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.82, 0.34], // Snout tip
          [0.84, 0.27], // Nasal ridge
          [0.72, 0.23], // Brow crest
          [0.64, 0.28], // Neck nape
          [0.54, 0.27], // Dorsal shoulder
          [0.41, 0.26], // Pelvic peak
          [0.24, 0.32], // Mid tail
          [0.08, 0.39], // Tail tip
          [0.24, 0.41], // Under tail
          [0.39, 0.48], // Caudofemoralis base
          [0.43, 0.78], // Hind ankle
          [0.49, 0.82], // Hind toes
          [0.52, 0.56], // Belly arch
          [0.62, 0.55], // Chest keel
          [0.65, 0.64], // Forearm tip
          [0.68, 0.46], // Throat
          [0.81, 0.43], // Lower jaw chin
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'spinosaurus_side',
    name: 'Spinosaurus Dorsal Sail Blueprint (Side)',
    view: 'side',
    description:
      'Elongated crocodile-rostrum profile with towering neural spine sail and paddle fluke tail.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.88, 0.38],
          [0.75, 0.32],
          [0.64, 0.33],
          [0.56, 0.14], // Front of dorsal sail
          [0.44, 0.12], // Sail apex
          [0.34, 0.28], // Sail rear
          [0.18, 0.31], // Caudal fin top
          [0.06, 0.39],
          [0.2, 0.45],
          [0.41, 0.5],
          [0.45, 0.79],
          [0.51, 0.81],
          [0.54, 0.56],
          [0.66, 0.55],
          [0.71, 0.44],
          [0.87, 0.43],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'triceratops_side',
    name: 'Ceratopsian Frill & Brow Horns (Side)',
    view: 'side',
    description:
      'Quadruped herbivore silhouette with parrot rostral beak, twin brow horns, parietal fenestra frill, and heavy barrel ribs.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.85, 0.52], // Beak tip
          [0.81, 0.4], // Nasal horn
          [0.88, 0.25], // Brow horn tip
          [0.74, 0.3],
          [0.62, 0.18], // Frill crown
          [0.56, 0.31],
          [0.42, 0.28], // Arching back
          [0.24, 0.38],
          [0.12, 0.54], // Drooping tail tip
          [0.25, 0.52],
          [0.35, 0.79], // Hind foot
          [0.42, 0.79],
          [0.46, 0.58], // Barrel belly
          [0.61, 0.59],
          [0.64, 0.79], // Front foot
          [0.7, 0.79],
          [0.73, 0.56],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'lantern_side',
    name: 'Sakuteiki Kasuga/Yukimi Tōrō Elevation',
    view: 'front',
    description:
      'Architectural elevation for Japanese granite lantern: Kiso base, Sao column, Chūdai lotus seat, Hibukuro fire chamber, Kasa Sori roof & Hōju finial.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.5, 0.12], // Hoju apex
          [0.55, 0.19],
          [0.78, 0.32], // Right Warabite scroll eave
          [0.63, 0.36],
          [0.62, 0.52], // Hibukuro right
          [0.67, 0.58], // Chudai right
          [0.59, 0.62],
          [0.61, 0.82], // Kiso right
          [0.68, 0.87],
          [0.32, 0.87], // Kiso left seated on y=0
          [0.39, 0.82],
          [0.41, 0.62],
          [0.33, 0.58], // Chudai left
          [0.38, 0.52],
          [0.37, 0.36],
          [0.22, 0.32], // Left Warabite scroll eave
          [0.45, 0.19],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'raptor_side',
    name: 'Dromaeosaur Sickle-Claw & Plumage (Side)',
    view: 'side',
    description:
      'Sleek Velociraptor silhouette with elongated snout, occipital crest plumes, pennaceous forearm wings, sickle claw, and caudal feather fan.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.86, 0.36], // Slender snout tip
          [0.74, 0.28], // Brow & crown plumes
          [0.64, 0.33], // S-neck
          [0.52, 0.31], // Lean dorsal back
          [0.38, 0.3], // Pelvis
          [0.18, 0.33], // Stiffened tail
          [0.06, 0.36], // Tail feather fan tip
          [0.18, 0.42],
          [0.37, 0.46],
          [0.42, 0.78], // Ankle
          [0.5, 0.81], // Sickle claw & toes
          [0.52, 0.52], // Tucked abdomen
          [0.63, 0.51],
          [0.66, 0.65], // Feathered wing arm
          [0.7, 0.44],
          [0.85, 0.41],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'pteranodon_side',
    name: 'Pteranodon Cranial Crest & Wing (Side)',
    view: 'side',
    description:
      'Swept-back cranial counterbalance crest, toothless spear-beak, keeled flight torso, and folded actinofibril wing patagium.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.9, 0.36], // Spear-beak tip
          [0.7, 0.28], // Orbit
          [0.52, 0.16], // Swept cranial crest apex
          [0.61, 0.34], // Neck base
          [0.48, 0.35], // Flight shoulder
          [0.34, 0.44], // Pelvis & tail vane
          [0.24, 0.48],
          [0.35, 0.54],
          [0.39, 0.78], // Perched hind talon
          [0.45, 0.79],
          [0.48, 0.58],
          [0.56, 0.74], // Wing knuckle
          [0.62, 0.54],
          [0.72, 0.42],
          [0.88, 0.4],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'quetzalcoatlus_side',
    name: 'Azhdarchid Quetzalcoatlus Monarch (Side)',
    view: 'side',
    description:
      'Towering giraffe-like cervical neck, colossal javelin beak with sagittal crest, and 11-meter wing-walk posture.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.92, 0.28], // Javelin beak tip
          [0.74, 0.16], // Sagittal skull crest
          [0.64, 0.19],
          [0.58, 0.36], // Towering neck base
          [0.44, 0.38],
          [0.3, 0.48], // Short tail
          [0.36, 0.56],
          [0.4, 0.82], // Long stalking hind leg
          [0.46, 0.82],
          [0.49, 0.56],
          [0.58, 0.82], // Quadrupedal wing-walk forelimb
          [0.64, 0.82],
          [0.65, 0.46],
          [0.72, 0.28],
          [0.9, 0.33],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'mosasaurus_side',
    name: 'Mosasaurus Marine Leviathan & Fluke (Side)',
    view: 'side',
    description:
      'Streamlined marine apex predator with double-hinged skull, hydrofoil steering paddles, and hypocercal crescent tail fluke.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.9, 0.46], // Rostrum tip
          [0.76, 0.38], // Skull roof
          [0.54, 0.36], // Dorsal ridge
          [0.28, 0.39], // Caudal peduncle
          [0.1, 0.24], // Upper lunate fluke lobe
          [0.14, 0.45], // Fluke notch
          [0.06, 0.64], // Lower hypocercal fluke lobe
          [0.26, 0.52],
          [0.35, 0.66], // Rear steering flipper
          [0.42, 0.54],
          [0.58, 0.56],
          [0.64, 0.74], // Front hydrofoil paddle
          [0.71, 0.55],
          [0.88, 0.52],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'plesiosaurus_side',
    name: 'Plesiosaurus Swan-Neck & Hydrofoils (Side)',
    view: 'side',
    description:
      'Hydrodynamic tear-drop carapace, 40-vertebra sinuous neck, needle-fanged head, and four high-aspect wing flippers.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.92, 0.32], // Small skull snout
          [0.84, 0.28],
          [0.72, 0.34], // Sinuous swan neck arch
          [0.62, 0.44], // Neck base
          [0.44, 0.38], // Domed dorsal carapace
          [0.24, 0.44],
          [0.08, 0.48], // Diamond tail fin
          [0.24, 0.53],
          [0.33, 0.72], // Hind flipper blade
          [0.41, 0.56],
          [0.54, 0.57],
          [0.6, 0.76], // Front flipper blade
          [0.66, 0.53],
          [0.76, 0.41],
          [0.9, 0.36],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'arbor_side',
    name: 'Fujidana Wisteria Arbor Elevation',
    view: 'front',
    description:
      'Symmetrical/asymmetric trellis elevation showing foundation boulders, cedar posts, arched rafters, and hanging bloom cascades.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.14, 0.24],
          [0.5, 0.18], // Arched canopy top
          [0.86, 0.24],
          [0.82, 0.48], // Right cascade tips
          [0.74, 0.45],
          [0.76, 0.86], // Right post base
          [0.67, 0.86],
          [0.67, 0.52],
          [0.5, 0.58], // Grand central cascade tip
          [0.33, 0.52],
          [0.33, 0.86], // Left post base
          [0.24, 0.86],
          [0.26, 0.45],
          [0.18, 0.48],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'waterfall_side',
    name: 'Taki-gumi Waterfall & Gogan-ishi Profile',
    view: 'front',
    description:
      'Sakuteiki Horai-zan peak monolith flanked by Mizu-wakare-ishi stones and grounded Gogan-ishi shoreline boulders.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.5, 0.16], // Horai-zan peak
          [0.68, 0.27],
          [0.82, 0.48], // Right Mizu-wakare
          [0.88, 0.72], // Right Gogan-ishi
          [0.86, 0.86],
          [0.14, 0.86], // Seated flat at y=0
          [0.12, 0.72],
          [0.18, 0.48],
          [0.32, 0.27],
        ],
        w,
        h,
      );
    },
  },
  {
    id: 'nest_top',
    name: 'Rookery Nest & Clutch Blueprint (Top)',
    view: 'top',
    description:
      'Circular woven twig ring with 8 perimeter anchor stones and central ovoid egg triad.',
    drawSilhouette: (ctx, w, h) => {
      ctx.beginPath();
      ctx.arc(w * 0.5, h * 0.5, Math.min(w, h) * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    },
  },
  {
    id: 'tree_side',
    name: 'Wabi-Sabi Prehistoric Tree & Canopy Elevation',
    view: 'front',
    description:
      'Flared buttress root bole seated at y=0, gnarled trunk taper, and multi-tiered foliage crown.',
    drawSilhouette: (ctx, w, h) => {
      drawPolygonPath(
        ctx,
        [
          [0.5, 0.12], // Crown apex
          [0.74, 0.26],
          [0.82, 0.46],
          [0.58, 0.54],
          [0.56, 0.78],
          [0.64, 0.86], // Flared right root
          [0.36, 0.86], // Flared left root
          [0.44, 0.78],
          [0.42, 0.54],
          [0.18, 0.46],
          [0.26, 0.26],
        ],
        w,
        h,
      );
    },
  },
];

const blueprintDataUrlCache = new Map<string, string>();

/**
 * Renders a crisp blueprint reference sheet (with technical grid + cyan silhouette fill)
 * as a DataURL for overlay and pixel-level IoU silhouette comparison.
 */
export function getBlueprintDataUrl(blueprintId: string): string {
  const cached = blueprintDataUrlCache.get(blueprintId);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';

  const preset =
    REFERENCE_BLUEPRINT_PRESETS.find((b) => b.id === blueprintId) ??
    REFERENCE_BLUEPRINT_PRESETS[0];

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, size, size);

  // Subtle blueprint crosshair guides
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(0, size * 0.86);
  ctx.lineTo(size, size * 0.86);
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();
  ctx.setLineDash([]);

  // Filled reference silhouette (Alpha > 80 used by IoU evaluator)
  ctx.fillStyle = 'rgba(56, 189, 248, 0.42)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.95)';
  ctx.lineWidth = 2.5;
  preset.drawSilhouette(ctx, size, size);

  const url = canvas.toDataURL('image/png');
  blueprintDataUrlCache.set(blueprintId, url);
  return url;
}

/**
 * Evaluates exact Intersection-over-Union (IoU %) between the live Three.js WebGL canvas
 * and the active reference blueprint/image on a 256x256 analysis buffer.
 * Also produces a visual Diff Heatmap DataURL:
 * - Emerald Green (#10b981): Intersection (Matched volume)
 * - Cyan (#38bdf8): Reference-only (Under-filled / needs expansion)
 * - Rose Red (#f43f5e): Render-only (Over-filled / needs trimming)
 */
export async function evaluateCanvasSilhouetteIoU(
  webglCanvas: HTMLCanvasElement,
  overlay: OverlayConfig,
  bgHexColor = 0x1b1e23,
): Promise<SilhouetteEvaluationResult> {
  const evalSize = 256;
  const renderCanvas = document.createElement('canvas');
  renderCanvas.width = evalSize;
  renderCanvas.height = evalSize;
  const rCtx = renderCanvas.getContext('2d')!;
  rCtx.drawImage(webglCanvas, 0, 0, evalSize, evalSize);
  const renderData = rCtx.getImageData(0, 0, evalSize, evalSize).data;

  const refCanvas = document.createElement('canvas');
  refCanvas.width = evalSize;
  refCanvas.height = evalSize;
  const refCtx = refCanvas.getContext('2d')!;

  const imgSrc =
    overlay.imageUrl || getBlueprintDataUrl(overlay.blueprintId || 'trex_side');

  if (imgSrc) {
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const s = overlay.scale || 1;
        const ox = (overlay.offsetX || 0) * (evalSize / Math.max(1, webglCanvas.clientWidth));
        const oy = (overlay.offsetY || 0) * (evalSize / Math.max(1, webglCanvas.clientHeight));
        const dw = evalSize * s;
        const dh = evalSize * s;
        const dx = (evalSize - dw) * 0.5 + ox;
        const dy = (evalSize - dh) * 0.5 + oy;
        refCtx.drawImage(img, dx, dy, dw, dh);
        resolve();
      };
      img.onerror = () => resolve();
      img.src = imgSrc;
    });
  }

  const refData = refCtx.getImageData(0, 0, evalSize, evalSize).data;

  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = evalSize;
  diffCanvas.height = evalSize;
  const diffCtx = diffCanvas.getContext('2d')!;
  const diffImg = diffCtx.createImageData(evalSize, evalSize);
  const dOut = diffImg.data;

  const bgR = (bgHexColor >> 16) & 0xff;
  const bgG = (bgHexColor >> 8) & 0xff;
  const bgB = bgHexColor & 0xff;

  let renderPixelCount = 0;
  let referencePixelCount = 0;
  let intersectionCount = 0;

  for (let i = 0; i < renderData.length; i += 4) {
    const r = renderData[i];
    const g = renderData[i + 1];
    const b = renderData[i + 2];

    // Distinguish 3D object pixels from studio background
    const colorDist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
    const isRenderFg = colorDist > 26;

    // Reference foreground detection (either alpha > 55 or high cyan/contrast luminance)
    const refA = refData[i + 3];
    const refLum = (refData[i] + refData[i + 1] + refData[i + 2]) / 3;
    const isRefFg = refA > 55 && refLum > 25;

    if (isRenderFg) renderPixelCount++;
    if (isRefFg) referencePixelCount++;

    if (isRenderFg && isRefFg) {
      intersectionCount++;
      // Emerald green match
      dOut[i] = 16;
      dOut[i + 1] = 185;
      dOut[i + 2] = 129;
      dOut[i + 3] = 195;
    } else if (isRefFg && !isRenderFg) {
      // Cyan: under-filled reference zone
      dOut[i] = 56;
      dOut[i + 1] = 189;
      dOut[i + 2] = 248;
      dOut[i + 3] = 165;
    } else if (isRenderFg && !isRefFg) {
      // Rose red: over-filled 3D zone
      dOut[i] = 244;
      dOut[i + 1] = 63;
      dOut[i + 2] = 94;
      dOut[i + 3] = 165;
    } else {
      dOut[i + 3] = 0;
    }
  }

  diffCtx.putImageData(diffImg, 0, 0);

  const union = renderPixelCount + referencePixelCount - intersectionCount;
  const iou = union > 0 ? Number((intersectionCount / union).toFixed(4)) : 0;
  const matchPercentage = `${(iou * 100).toFixed(1)}%`;

  return {
    iou,
    matchPercentage,
    renderPixelCount,
    referencePixelCount,
    intersectionCount,
    diffDataUrl: diffCanvas.toDataURL('image/png'),
  };
}

/**
 * Generates clean TypeScript code for the current spline control points
 * (matching REALTIME_3D_REFERENCE_BRIDGE.md `exportToCode()` specification).
 */
export function exportSplinePointsToTypeScript(
  targetId: string,
  variant: string,
  points: SplineControlPoint[],
): string {
  const byCat = (cat: SplineControlPoint['category']) =>
    points.filter((p) => p.category === cat);

  const fmtPts = (list: SplineControlPoint[]) =>
    list.map((p) => `[${p.t.toFixed(2)}, ${p.value.toFixed(3)}]`).join(', ');

  const lines: string[] = [
    `// Exported from Universal 3D Mesh Inspector & Realtime Reference Bridge`,
    `// Target: "${targetId}" (Variant: "${variant}")`,
    `export const ${targetId.toUpperCase()}_SPLINE_PROFILE = {`,
  ];

  const widthPts = byCat('width');
  const heightPts = byCat('height');
  const camberPts = byCat('camber');
  const dorsalPts = byCat('dorsal_crest');
  const analPts = byCat('anal_crest');

  if (widthPts.length > 0) {
    lines.push(`  widthCurve: makeMonotoneCurve([${fmtPts(widthPts)}]),`);
  }
  if (heightPts.length > 0) {
    lines.push(`  heightCurve: makeMonotoneCurve([${fmtPts(heightPts)}]),`);
  }
  if (camberPts.length > 0) {
    lines.push(`  camberCurve: makeMonotoneCurve([${fmtPts(camberPts)}]),`);
  }
  if (dorsalPts.length > 0) {
    lines.push(`  dorsalCrest: makeMonotoneCurve([${fmtPts(dorsalPts)}]),`);
  }
  if (analPts.length > 0) {
    lines.push(`  ventralCrest: makeMonotoneCurve([${fmtPts(analPts)}]),`);
  }

  lines.push(`  rawControlPoints: {`);
  for (const pt of points) {
    lines.push(`    ${pt.id}: ${pt.value.toFixed(3)}, // ${pt.name}`);
  }
  lines.push(`  },`);
  lines.push(`} as const;`);

  return lines.join('\n');
}
