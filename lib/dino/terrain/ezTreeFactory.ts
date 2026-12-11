import * as THREE from 'three';
import type { QualityTier } from '../types';
import {
  applyFoliageTranslucencyShader,
  createWindFoliageDepthMaterial,
  type WorldPropPbrTextures,
} from './worldMaterials';

/**
 * Client-Safe Procedural Tree Factory powered by @dgreenheck/ez-tree
 *
 * Dynamically loads `@dgreenheck/ez-tree` strictly in the browser (preventing
 * Next.js SSR TextureLoader crashes), generates lightweight normalized branching
 * geometries with organic flared roots, and wraps the library's 1K bark & leaf
 * cutout textures into InstancedMesh-safe PBR materials with GPU wind flutter
 * and backlit sun translucency.
 */

type EzTreeModule = typeof import('@dgreenheck/ez-tree');

let cachedEzTreeModule: EzTreeModule | null = null;
let loadingPromise: Promise<EzTreeModule | null> | null = null;

/**
 * Preloads `@dgreenheck/ez-tree` in the browser so synchronous world hydration
 * immediately builds real branching trees with zero pop-in and zero SSR errors.
 */
export async function ensureTreeLibraryReady(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (cachedEzTreeModule) return true;
  if (!loadingPromise) {
    loadingPromise = import('@dgreenheck/ez-tree')
      .then((mod) => {
        cachedEzTreeModule = mod;
        return mod;
      })
      .catch(() => null);
  }
  const mod = await loadingPromise;
  return mod !== null;
}

export interface TreeArchetypeAsset {
  trunkGeo: THREE.BufferGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  canopyGeo: THREE.BufferGeometry;
  canopyMat: THREE.MeshStandardMaterial;
  canopyDepthMat: THREE.MeshDepthMaterial;
  usedEzTree: boolean;
}

/**
 * Normalizes a tree's branch + leaf geometries so the base sits flush at Y = 0
 * with total canopy height = `targetHeight`, and adds organic 5-lobe root flare
 * at the lower trunk so every tree feels deeply anchored into sloped earth.
 */
function normalizeAndFlareTree(
  branchGeo: THREE.BufferGeometry,
  leafGeo: THREE.BufferGeometry,
  targetHeight: number,
  rootFlareRadius = 0.24,
  trunkScaleXZ = 1.0,
): { minY: number; maxY: number } {
  branchGeo.computeBoundingBox();
  leafGeo.computeBoundingBox();

  const bBox = branchGeo.boundingBox!;
  const lBox = leafGeo.boundingBox!;
  const rawMinY = Math.min(bBox.min.y, lBox.min.y);
  const rawMaxY = Math.max(bBox.max.y, lBox.max.y);
  const rawH = Math.max(0.1, rawMaxY - rawMinY);
  const scale = targetHeight / rawH;

  // Center X/Z around trunk base (origin is already at 0,0,0 in ez-tree) and ground Y=0
  branchGeo.translate(0, -rawMinY, 0);
  leafGeo.translate(0, -rawMinY, 0);
  branchGeo.scale(scale * trunkScaleXZ, scale, scale * trunkScaleXZ);
  leafGeo.scale(scale * trunkScaleXZ, scale, scale * trunkScaleXZ);

  // Add subtle 5-buttress organic root flare on lowest 1.15m of trunk
  const pos = branchGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    if (vy < 1.25) {
      const t = THREE.MathUtils.clamp(1 - vy / 1.25, 0, 1);
      const flareT = t * t;
      const rad = Math.hypot(vx, vz);
      if (rad > 0.005) {
        const ang = Math.atan2(vz, vx);
        const buttress = 1 + 0.36 * Math.sin(ang * 5 + 0.4) + 0.16 * Math.cos(ang * 3 - 0.7);
        const extra = rootFlareRadius * flareT * buttress;
        const mult = (rad + extra) / rad;
        pos.setX(i, vx * mult);
        pos.setZ(i, vz * mult);
      }
      // Gently push very lowest ring slightly below 0 so hillsides never expose a gap
      if (vy < 0.08) {
        pos.setY(i, vy - 0.18 * flareT);
      }
    }
  }
  branchGeo.computeVertexNormals();
  branchGeo.computeBoundingBox();
  leafGeo.computeBoundingBox();
  branchGeo.computeBoundingSphere();
  leafGeo.computeBoundingSphere();

  return {
    minY: 0,
    maxY: targetHeight,
  };
}

/**
 * Bakes vertical root-to-crown ambient occlusion into vertex colors so
 * lower trunks and interior canopy cards feel naturally shaded & grounded.
 */
function bakeTreeVerticalAO(
  geo: THREE.BufferGeometry,
  bottomHex: string,
  topHex: string,
  minY: number,
  maxY: number,
  radialShadowStrength = 0,
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const col = new Uint8Array(pos.count * 3);
  const cBot = new THREE.Color(bottomHex);
  const cTop = new THREE.Color(topHex);
  const cOut = new THREE.Color();
  const span = Math.max(0.1, maxY - minY);

  let maxRad = 0.01;
  if (radialShadowStrength > 0) {
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (r > maxRad) maxRad = r;
    }
  }

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const hT = THREE.MathUtils.clamp((vy - minY) / span, 0, 1);

    let mixT = Math.pow(hT, 0.72);
    if (radialShadowStrength > 0) {
      const rT = THREE.MathUtils.clamp(Math.hypot(vx, vz) / maxRad, 0, 1);
      // Interior leaves closer to trunk are shaded darker; outer sunlit crown is brighter
      mixT = THREE.MathUtils.clamp(
        mixT * (1 - radialShadowStrength) + rT * radialShadowStrength + hT * 0.22,
        0,
        1,
      );
    }

    cOut.copy(cBot).lerp(cTop, mixT);
    col[i * 3] = Math.max(0, Math.min(255, Math.round(cOut.r * 255)));
    col[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(cOut.g * 255)));
    col[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(cOut.b * 255)));
  }

  geo.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
}

function extractPhongMaps(mat: THREE.Material | THREE.Material[]) {
  const m = (Array.isArray(mat) ? mat[0] : mat) as THREE.MeshPhongMaterial & {
    roughnessMap?: THREE.Texture | null;
  };
  return {
    map: m?.map ?? null,
    normalMap: m?.normalMap ?? null,
    roughnessMap: m?.roughnessMap ?? null,
  };
}

function downscaleTreeTextureForTier(
  source: THREE.Texture | null,
  tier: QualityTier,
  isSrgb: boolean,
  disposables: Array<{ dispose: () => void }>,
): THREE.Texture | null {
  if (!source) return null;
  if (tier === 'ultra' || typeof document === 'undefined') {
    source.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    source.anisotropy = 4;
    return source;
  }

  const maxDim = tier === 'balanced' ? 512 : 256;
  const canvas = document.createElement('canvas');
  canvas.width = maxDim;
  canvas.height = maxDim;
  const ctx = canvas.getContext('2d');
  if (!ctx) return source;

  const downscaled = new THREE.CanvasTexture(canvas);
  downscaled.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  downscaled.wrapS = source.wrapS;
  downscaled.wrapT = source.wrapT;
  downscaled.repeat.copy(source.repeat);
  downscaled.anisotropy = tier === 'balanced' ? 4 : 1;
  disposables.push(downscaled);

  const drawFromImg = (img: CanvasImageSource) => {
    ctx.clearRect(0, 0, maxDim, maxDim);
    ctx.drawImage(img, 0, 0, maxDim, maxDim);
    downscaled.needsUpdate = true;
  };

  const img = source.image as HTMLImageElement | HTMLCanvasElement | undefined;
  if (img instanceof HTMLImageElement) {
    if (img.complete && img.naturalWidth > 0) {
      drawFromImg(img);
    } else {
      img.addEventListener(
        'load',
        () => {
          drawFromImg(img);
        },
        { once: true },
      );
    }
  } else if (img) {
    drawFromImg(img);
  }

  return downscaled;
}

/**
 * Builds a lightweight, realistic InstancedMesh-ready tree archetype using `@dgreenheck/ez-tree`.
 * Falls back cleanly to a multi-branch procedural tree if called without browser preload.
 */
export function buildEzTreeArchetype(
  kind: 'conifer' | 'broadleaf',
  pbrTex: WorldPropPbrTextures,
  disposables: Array<{ dispose: () => void }>,
  qualityTier: QualityTier = 'balanced',
): TreeArchetypeAsset {
  const mod = cachedEzTreeModule;

  if (mod) {
    const tree = new mod.Tree();
    const o = tree.options;

    if (kind === 'conifer') {
      // Lightweight Prehistoric Ancient Pine / Conifer (~2,450 tris total, instanced)
      o.seed = 42191;
      o.type = mod.TreeType.Evergreen;
      o.bark.type = mod.BarkType.Pine;
      o.bark.textured = true;
      o.bark.flatShading = false;
      o.bark.tint = 0xffffff;
      o.bark.textureScale = { x: 1, y: 1.4 };

      o.branch.levels = 1;
      o.branch.children = { 0: 32, 1: 4, 2: 0 };
      o.branch.angle = { 1: 108, 2: 60, 3: 60 };
      o.branch.start = { 1: 0.24, 2: 0.3, 3: 0.3 };
      o.branch.length = { 0: 36, 1: 12.8, 2: 6, 3: 1 };
      o.branch.radius = { 0: 1.45, 1: 0.42, 2: 0.65, 3: 0.6 };
      o.branch.sections = { 0: 10, 1: 5, 2: 4, 3: 3 };
      o.branch.segments = { 0: 7, 1: 4, 2: 3, 3: 3 };
      o.branch.taper = { 0: 0.72, 1: 0.78, 2: 0.7, 3: 0.7 };
      o.branch.gnarliness = { 0: 0.045, 1: 0.09, 2: 0.04, 3: 0 };
      o.branch.twist = { 0: 0.04, 1: 0.02, 2: 0, 3: 0 };
      o.branch.force = { direction: { x: 0, y: 1, z: 0 }, strength: 0.008 };

      o.leaves.type = 'pine';
      o.leaves.billboard = mod.Billboard.Double;
      o.leaves.angle = 14;
      o.leaves.count = 11;
      o.leaves.start = 0.08;
      o.leaves.size = 3.25;
      o.leaves.sizeVariance = 0.55;
      o.leaves.tint = 0xffffff;
      o.leaves.alphaTest = 0.36;
    } else {
      // Lightweight Prehistoric Ancient Broadleaf / Oak (~2,300 tris total, instanced)
      o.seed = 77315;
      o.type = mod.TreeType.Deciduous;
      o.bark.type = mod.BarkType.Oak;
      o.bark.textured = true;
      o.bark.flatShading = false;
      o.bark.tint = 0xffffff;
      o.bark.textureScale = { x: 1, y: 3.2 };

      o.branch.levels = 2;
      o.branch.children = { 0: 5, 1: 4, 2: 0 };
      o.branch.angle = { 1: 50, 2: 52, 3: 34 };
      o.branch.start = { 1: 0.46, 2: 0.22, 3: 0.2 };
      o.branch.length = { 0: 20, 1: 11.5, 2: 8.8, 3: 4 };
      o.branch.radius = { 0: 1.55, 1: 0.72, 2: 0.58, 3: 0.55 };
      o.branch.sections = { 0: 9, 1: 5, 2: 4, 3: 2 };
      o.branch.segments = { 0: 7, 1: 5, 2: 4, 3: 3 };
      o.branch.taper = { 0: 0.62, 1: 0.55, 2: 0.72, 3: 0.75 };
      o.branch.gnarliness = { 0: 0.085, 1: 0.11, 2: 0.12, 3: 0.08 };
      o.branch.twist = { 0: -0.14, 1: 0.18, 2: 0.08, 3: 0 };
      o.branch.force = { direction: { x: 0, y: 1, z: 0 }, strength: 0.012 };

      o.leaves.type = 'oak';
      o.leaves.billboard = mod.Billboard.Double;
      o.leaves.angle = 36;
      o.leaves.count = 15;
      o.leaves.start = 0.12;
      o.leaves.size = 4.6;
      o.leaves.sizeVariance = 0.52;
      o.leaves.tint = 0xffffff;
      o.leaves.alphaTest = 0.42;
    }

    tree.generate();

    const trunkGeo = tree.branchesMesh.geometry.clone();
    const canopyGeo = tree.leavesMesh.geometry.clone();

    const barkMaps = extractPhongMaps(tree.branchesMesh.material);
    const leafMaps = extractPhongMaps(tree.leavesMesh.material);

    // Dispose ez-tree's default Phong geometries & materials (we keep its cached textures safely)
    tree.branchesMesh.geometry.dispose();
    tree.leavesMesh.geometry.dispose();
    if (!Array.isArray(tree.branchesMesh.material)) {
      tree.branchesMesh.material.dispose();
    }
    if (!Array.isArray(tree.leavesMesh.material)) {
      tree.leavesMesh.material.dispose();
    }

    const targetH = kind === 'conifer' ? 9.6 : 8.9;
    normalizeAndFlareTree(
      trunkGeo,
      canopyGeo,
      targetH,
      kind === 'conifer' ? 0.24 : 0.3,
      kind === 'conifer' ? 1.04 : 1.08,
    );

    bakeTreeVerticalAO(
      trunkGeo,
      '#786E65',
      '#FFFFFF',
      0,
      targetH * 0.75,
      0,
    );
    bakeTreeVerticalAO(
      canopyGeo,
      '#7E8B78',
      '#FFFFFF',
      targetH * 0.16,
      targetH,
      0.42,
    );

    // Downscale embedded 1K ez-tree textures to match quality tier VRAM budget
    const scaledBarkMap = downscaleTreeTextureForTier(
      barkMaps.map,
      qualityTier,
      true,
      disposables,
    );
    const scaledBarkNormal = downscaleTreeTextureForTier(
      barkMaps.normalMap,
      qualityTier,
      false,
      disposables,
    );
    const scaledLeafMap = downscaleTreeTextureForTier(
      leafMaps.map,
      qualityTier,
      true,
      disposables,
    );

    // InstancedMesh-safe PBR Bark Material
    const trunkMat = new THREE.MeshStandardMaterial({
      color: kind === 'conifer' ? '#D6C2AF' : '#C9B9A7',
      vertexColors: true,
      map: scaledBarkMap ?? undefined,
      normalMap: scaledBarkNormal ?? pbrTex.barkNormal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: pbrTex.barkOrm,
      aoMap: pbrTex.barkOrm,
      aoMapIntensity: 0.42,
      roughness: 0.94,
      metalness: 0.02,
      flatShading: false,
    });

    // InstancedMesh-safe PBR Alpha-Cutout Foliage Material + Wind + Sun Backlight
    const alphaCut = kind === 'conifer' ? 0.36 : 0.42;
    const windAmp = kind === 'conifer' ? 0.065 : 0.085;
    const canopyMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      map: scaledLeafMap ?? undefined,
      alphaTest: alphaCut,
      transparent: false,
      side: THREE.DoubleSide,
      roughness: 0.68,
      metalness: 0.02,
      flatShading: false,
    });
    applyFoliageTranslucencyShader(
      canopyMat,
      kind === 'conifer' ? 0.44 : 0.56,
      kind === 'conifer' ? '#9EE068' : '#C8EE6E',
      pbrTex.windTimeUniform,
      windAmp,
    );
    const canopyDepthMat = createWindFoliageDepthMaterial(
      scaledLeafMap,
      alphaCut,
      pbrTex.windTimeUniform,
      windAmp,
    );

    disposables.push(trunkGeo, trunkMat, canopyGeo, canopyMat, canopyDepthMat);
    return {
      trunkGeo,
      trunkMat,
      canopyGeo,
      canopyMat,
      canopyDepthMat,
      usedEzTree: true,
    };
  }

  // Fallback procedural branching tree (only if SSR or preload skipped)
  return buildFallbackProceduralTree(kind, pbrTex, disposables);
}

function buildFallbackProceduralTree(
  kind: 'conifer' | 'broadleaf',
  pbrTex: WorldPropPbrTextures,
  disposables: Array<{ dispose: () => void }>,
): TreeArchetypeAsset {
  const trunkProfile = [
    new THREE.Vector2(0.56, -0.15),
    new THREE.Vector2(0.4, 0.55),
    new THREE.Vector2(0.3, 1.8),
    new THREE.Vector2(0.22, 3.6),
    new THREE.Vector2(0.08, 5.4),
  ];
  const trunkGeo = new THREE.LatheGeometry(trunkProfile, 8);
  bakeTreeVerticalAO(trunkGeo, '#4B3627', '#947458', 0, 5.4, 0);

  const trunkMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    normalMap: pbrTex.barkNormal,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: pbrTex.barkRough,
    roughness: 0.95,
    metalness: 0.02,
  });

  const canopyGeo =
    kind === 'conifer'
      ? new THREE.ConeGeometry(2.3, 6.2, 8, 3).translate(0, 5.5, 0)
      : new THREE.IcosahedronGeometry(2.5, 2).scale(1.15, 0.82, 1.15).translate(0, 5.6, 0);
  bakeTreeVerticalAO(canopyGeo, '#6E826A', '#FFFFFF', 2.4, 8.6, 0.35);

  const canopyMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    normalMap: pbrTex.leafNormal,
    roughness: 0.72,
    metalness: 0.02,
  });
  applyFoliageTranslucencyShader(
    canopyMat,
    0.45,
    '#A9E268',
    pbrTex.windTimeUniform,
    0.06,
  );

  const canopyDepthMat = createWindFoliageDepthMaterial(
    null,
    0.0,
    pbrTex.windTimeUniform,
    0.06,
  );

  disposables.push(trunkGeo, trunkMat, canopyGeo, canopyMat, canopyDepthMat);
  return {
    trunkGeo,
    trunkMat,
    canopyGeo,
    canopyMat,
    canopyDepthMat,
    usedEzTree: false,
  };
}
