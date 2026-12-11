import * as THREE from 'three';

/**
 * 100% Procedural HDR PMREM Environment & Studio Lighting Rig Factory
 *
 * Generates HDR-intensity emissive softboxes, solar disks, horizon bounce
 * bands, and atmospheric domes into Three.js PMREMGenerator render targets —
 * zero external .hdr files, zero network 404s, instant startup, and crisp
 * physical specular reflections on wet scales, eyes, horns, and animated water.
 */

export type StudioLightingPresetId =
  | 'neutral_studio'
  | 'golden_hour'
  | 'volcanic_forge'
  | 'lagoon_overcast'
  | 'moonlit_hunt';

export interface StudioLightingPresetSpec {
  id: StudioLightingPresetId;
  label: string;
  swatch: string;
  backgroundHex: string;
  defaultEnvIntensity: number;
  defaultExposure: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  keyPos: [number, number, number];
  fillColor: string;
  fillIntensity: number;
  fillPos: [number, number, number];
  rimColor: string;
  rimIntensity: number;
  rimPos: [number, number, number];
  /** Emissive HDR panel specs for PMREM reflection synthesis */
  hdrDomeTop: string;
  hdrDomeHorizon: string;
  hdrDomeBottom: string;
  hdrPanels: Array<{
    pos: [number, number, number];
    lookAt?: [number, number, number];
    size: [number, number];
    color: string;
    intensity: number;
    shape?: 'plane' | 'circle';
  }>;
}

export const STUDIO_LIGHTING_PRESETS: Record<
  StudioLightingPresetId,
  StudioLightingPresetSpec
> = {
  neutral_studio: {
    id: 'neutral_studio',
    label: 'Neutral Studio',
    swatch: '#94A3B8',
    backgroundHex: '#1B1E23',
    defaultEnvIntensity: 0.85,
    defaultExposure: 1.08,
    hemiSky: '#DCE6F5',
    hemiGround: '#272C35',
    hemiIntensity: 0.56,
    keyColor: '#FFF7ED',
    keyIntensity: 2.05,
    keyPos: [7.5, 11.0, 7.2],
    fillColor: '#9CC2EB',
    fillIntensity: 0.72,
    fillPos: [-8.2, 4.6, 4.4],
    rimColor: '#F6DCB8',
    rimIntensity: 1.05,
    rimPos: [-3.5, 6.8, -8.6],
    hdrDomeTop: '#364152',
    hdrDomeHorizon: '#232833',
    hdrDomeBottom: '#14171D',
    hdrPanels: [
      { pos: [7, 10, 7], size: [8, 6], color: '#FFF5E6', intensity: 7.5 },
      { pos: [-9, 5, 4], size: [9, 6], color: '#A5CCF5', intensity: 3.4 },
      { pos: [-2, 7, -10], size: [10, 4.5], color: '#FDE2BE', intensity: 5.5 },
      { pos: [0, 14, 0], size: [12, 12], color: '#E8F0FA', intensity: 2.6 },
    ],
  },
  golden_hour: {
    id: 'golden_hour',
    label: 'Golden Hour',
    swatch: '#F59E0B',
    backgroundHex: '#201B1B',
    defaultEnvIntensity: 0.95,
    defaultExposure: 1.12,
    hemiSky: '#FDBA74',
    hemiGround: '#322628',
    hemiIntensity: 0.52,
    keyColor: '#FFB85C',
    keyIntensity: 2.55,
    keyPos: [9.5, 6.2, 6.5],
    fillColor: '#6EA8D9',
    fillIntensity: 0.72,
    fillPos: [-8.5, 5.2, 3.8],
    rimColor: '#FF9045',
    rimIntensity: 1.45,
    rimPos: [-6.0, 4.8, -9.2],
    hdrDomeTop: '#2E436E',
    hdrDomeHorizon: '#C96F3C',
    hdrDomeBottom: '#1E1818',
    hdrPanels: [
      { pos: [10, 5.5, 6], size: [4.5, 4.5], color: '#FFD08A', intensity: 14.0, shape: 'circle' },
      { pos: [-9, 6, 4], size: [11, 7], color: '#78B2E6', intensity: 3.8 },
      { pos: [-5, 4.5, -10], size: [12, 5], color: '#FF8A3D', intensity: 6.5 },
      { pos: [0, 13, 0], size: [12, 12], color: '#6E89B8', intensity: 2.0 },
    ],
  },
  volcanic_forge: {
    id: 'volcanic_forge',
    label: 'Volcanic Forge',
    swatch: '#EA580C',
    backgroundHex: '#171416',
    defaultEnvIntensity: 0.9,
    defaultExposure: 1.1,
    hemiSky: '#8F9BB0',
    hemiGround: '#4A1F14',
    hemiIntensity: 0.48,
    keyColor: '#FFE0C2',
    keyIntensity: 1.85,
    keyPos: [6.2, 10.5, 6.8],
    fillColor: '#FF6B2B',
    fillIntensity: 1.05,
    fillPos: [-7.5, -1.5, 5.5],
    rimColor: '#FF7D3B',
    rimIntensity: 1.65,
    rimPos: [-4.0, 5.5, -9.2],
    hdrDomeTop: '#252834',
    hdrDomeHorizon: '#42231C',
    hdrDomeBottom: '#3A140B',
    hdrPanels: [
      { pos: [6, 11, 6], size: [7, 6], color: '#FFE6CE', intensity: 7.0 },
      { pos: [-8, -2, 6], size: [12, 5], color: '#FF571A', intensity: 8.5 },
      { pos: [-4, 5, -10], size: [10, 5], color: '#FF8A38', intensity: 9.0 },
      { pos: [0, -7, 0], size: [14, 14], color: '#D93E14', intensity: 3.2 },
    ],
  },
  lagoon_overcast: {
    id: 'lagoon_overcast',
    label: 'Lagoon Sky',
    swatch: '#38BDF8',
    backgroundHex: '#182229',
    defaultEnvIntensity: 1.05,
    defaultExposure: 1.06,
    hemiSky: '#CBEBF7',
    hemiGround: '#244A4D',
    hemiIntensity: 0.76,
    keyColor: '#EEF8FF',
    keyIntensity: 1.9,
    keyPos: [6.8, 12.2, 6.4],
    fillColor: '#5CC4C4',
    fillIntensity: 0.92,
    fillPos: [-8.4, 3.2, 5.0],
    rimColor: '#B5EEFF',
    rimIntensity: 1.15,
    rimPos: [-2.8, 7.6, -8.8],
    hdrDomeTop: '#6BA7C9',
    hdrDomeHorizon: '#8CC9D9',
    hdrDomeBottom: '#1C4B4F',
    hdrPanels: [
      { pos: [5, 12, 5], size: [13, 9], color: '#F2FAFF', intensity: 7.2 },
      { pos: [-9, 4, 5], size: [11, 6], color: '#6AD2D2', intensity: 4.8 },
      { pos: [-2, 8, -10], size: [12, 5], color: '#CCF2FF', intensity: 6.2 },
      { pos: [0, -6, 0], size: [14, 14], color: '#298A87', intensity: 2.5 },
    ],
  },
  moonlit_hunt: {
    id: 'moonlit_hunt',
    label: 'Moonlit Hunt',
    swatch: '#6366F1',
    backgroundHex: '#10141E',
    defaultEnvIntensity: 0.82,
    defaultExposure: 1.14,
    hemiSky: '#6D88C4',
    hemiGround: '#141B29',
    hemiIntensity: 0.45,
    keyColor: '#BBD6FF',
    keyIntensity: 1.75,
    keyPos: [6.5, 11.2, 5.2],
    fillColor: '#3B5998',
    fillIntensity: 0.62,
    fillPos: [-8.5, 4.0, 5.0],
    rimColor: '#93C5FD',
    rimIntensity: 1.75,
    rimPos: [-4.2, 6.2, -9.2],
    hdrDomeTop: '#13203E',
    hdrDomeHorizon: '#1D2F57',
    hdrDomeBottom: '#0B101B',
    hdrPanels: [
      { pos: [7, 11, 5], size: [4.2, 4.2], color: '#D6E8FF', intensity: 11.0, shape: 'circle' },
      { pos: [-9, 5, 4], size: [10, 6], color: '#4568B0', intensity: 3.2 },
      { pos: [-4, 6, -10], size: [11, 5], color: '#9BD0FF', intensity: 9.2 },
    ],
  },
};

export const STUDIO_LIGHTING_PRESET_LIST: StudioLightingPresetSpec[] = [
  STUDIO_LIGHTING_PRESETS.neutral_studio,
  STUDIO_LIGHTING_PRESETS.golden_hour,
  STUDIO_LIGHTING_PRESETS.volcanic_forge,
  STUDIO_LIGHTING_PRESETS.lagoon_overcast,
  STUDIO_LIGHTING_PRESETS.moonlit_hunt,
];

function createGradientDomeTexture(
  topHex: string,
  horizonHex: string,
  bottomHex: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, topHex);
  grad.addColorStop(0.47, horizonHex);
  grad.addColorStop(0.54, horizonHex);
  grad.addColorStop(1.0, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 16, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildHdrEnvFromSpec(
  pmremGenerator: THREE.PMREMGenerator,
  domeTop: string,
  domeHorizon: string,
  domeBottom: string,
  panels: StudioLightingPresetSpec['hdrPanels'],
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];

  const domeTex = createGradientDomeTexture(domeTop, domeHorizon, domeBottom);
  const domeGeo = new THREE.SphereGeometry(28, 24, 16);
  const domeMat = new THREE.MeshBasicMaterial({
    map: domeTex,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  disposables.push(domeTex, domeGeo, domeMat);

  for (const p of panels) {
    const geo =
      p.shape === 'circle'
        ? new THREE.CircleGeometry(p.size[0] * 0.5, 24)
        : new THREE.PlaneGeometry(p.size[0], p.size[1]);
    const col = new THREE.Color(p.color).multiplyScalar(p.intensity);
    const mat = new THREE.MeshBasicMaterial({
      color: col,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
    const target = p.lookAt ?? [0, 0, 0];
    mesh.lookAt(target[0], target[1], target[2]);
    envScene.add(mesh);
    disposables.push(geo, mat);
  }

  const rt = pmremGenerator.fromScene(envScene, 0.035);
  disposables.forEach((d) => d.dispose());
  return rt;
}

/**
 * Generates a procedural HDR studio reflection environment for /design.
 * Caller owns disposal of the returned WebGLRenderTarget.
 */
export function createStudioHdrEnvironment(
  pmremGenerator: THREE.PMREMGenerator,
  presetId: StudioLightingPresetId,
): THREE.WebGLRenderTarget {
  const spec =
    STUDIO_LIGHTING_PRESETS[presetId] ?? STUDIO_LIGHTING_PRESETS.neutral_studio;
  return buildHdrEnvFromSpec(
    pmremGenerator,
    spec.hdrDomeTop,
    spec.hdrDomeHorizon,
    spec.hdrDomeBottom,
    spec.hdrPanels,
  );
}

/**
 * Generates a rich sunlit Prehistoric Island Sky-Dome PMREM for the main game (/)
 * so water, wet dinosaur scales, obsidian monoliths, and predator eyes reflect
 * a golden sun, azure zenith, and lush turquoise-emerald horizon instead of a
 * sterile grey room.
 */
export function createPrehistoricSkyEnvironment(
  pmremGenerator: THREE.PMREMGenerator,
): THREE.WebGLRenderTarget {
  return buildHdrEnvFromSpec(
    pmremGenerator,
    '#326EB8',
    '#DAE8EE',
    '#34503B',
    [
      // Crisp golden-afternoon solar disk aligned with WORLD_SUN_DIRECTION (58, 52, 34)
      {
        pos: [15.4, 13.8, 9.0],
        size: [5.2, 5.2],
        color: '#FFF0C2',
        intensity: 19.0,
        shape: 'circle',
      },
      // Warm amber-gold Mie atmospheric solar halo around the sun
      {
        pos: [14.2, 12.2, 8.2],
        size: [16, 11],
        color: '#FFDFA4',
        intensity: 4.2,
      },
      // Sunward warm golden horizon scatter band
      {
        pos: [16, 3.5, 9],
        size: [22, 7.5],
        color: '#FBE0B8',
        intensity: 2.35,
      },
      // Cool azure opposite sky-bounce rim for shadow-side separation
      {
        pos: [-15, 10, -10],
        size: [20, 10],
        color: '#88C8F2',
        intensity: 3.4,
      },
      // Soft zenith cerulean sky skylight
      {
        pos: [0, 18, 0],
        size: [18, 18],
        color: '#7BB6E8',
        intensity: 1.9,
      },
      // Vibrant turquoise lagoon specular bounce from below-front
      {
        pos: [0, -10, 6],
        size: [24, 24],
        color: '#2F9492',
        intensity: 1.6,
      },
      // Lush emerald valley foliage bounce from below
      {
        pos: [0, -12, -5],
        size: [22, 20],
        color: '#466A3E',
        intensity: 1.25,
      },
    ],
  );
}
