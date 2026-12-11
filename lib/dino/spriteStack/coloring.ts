import * as THREE from 'three';
import type { SmartMaterialConfig } from '../types';
import { resolveSmartMaterialLayers } from '../smartMaterial';
import { SliceGrid, type SlicePalette, VoxelToken } from './sliceGrid';
import {
  getSharedEyeMaterial,
  getSharedSpriteStackMaterial,
  getSmartSpriteStackMaterial,
  smartConfigToVoxelOperators,
} from './materials';
import { type CompiledSpritePart, getOrCompilePart } from './compiler';

const coloredGeometryCache = new Map<string, THREE.BufferGeometry>();
const dynamicForgeGeometryCache = new Map<string, THREE.BufferGeometry>();

function pixelHash(x: number, y: number, z: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
}

const _cPrimary = new THREE.Color();
const _cSecondary = new THREE.Color();
const _cAccent = new THREE.Color();
const _cBelly = new THREE.Color();
const _cBone = new THREE.Color();
const _cDark = new THREE.Color();
const _cHighlight = new THREE.Color();
const _cDirt = new THREE.Color();
const _cMoss = new THREE.Color();
const _cMossHi = new THREE.Color();
const _cWear = new THREE.Color();
const _cEroGroove = new THREE.Color();
const _cCavity = new THREE.Color();
const _cClay = new THREE.Color('#B7A899');
const _cBlockout = new THREE.Color('#9F8F81');
const _cConstructBase = new THREE.Color('#27323F');
const _cConstructEdge = new THREE.Color('#9EC5E6');
const _cOut = new THREE.Color();

function quantStep(v: number): number {
  return Math.round(Math.max(0, Math.min(1, v)) * 16);
}

export function getColoredGeometryForPalette(
  partKey: string,
  compiled: CompiledSpritePart,
  palette: SlicePalette,
  smartCfg?: SmartMaterialConfig,
): THREE.BufferGeometry {
  const isCustomSmart = Boolean(smartCfg);
  const resolved = smartCfg ? resolveSmartMaterialLayers(smartCfg) : null;
  const cacheKey =
    smartCfg && resolved
      ? `${partKey}::${palette.id}::${smartCfg.pipelineStage}::${smartCfg.inspectMode}::${resolved.profile.id}::w${quantStep(smartCfg.wearIntensity)}::di${quantStep(resolved.dirtWeight)}::mo${quantStep(resolved.mossWeight)}::er${quantStep(resolved.erosionWeight)}::a${quantStep(smartCfg.aoStrength)}`
      : `${partKey}::${palette.id}`;

  const cacheMap = isCustomSmart
    ? dynamicForgeGeometryCache
    : coloredGeometryCache;
  const cached = cacheMap.get(cacheKey);
  if (cached) return cached;

  if (isCustomSmart && dynamicForgeGeometryCache.size > 220) {
    const oldestKey = dynamicForgeGeometryCache.keys().next().value;
    if (oldestKey) {
      dynamicForgeGeometryCache.get(oldestKey)?.dispose();
      dynamicForgeGeometryCache.delete(oldestKey);
    }
  }

  _cPrimary.set(palette.primary);
  _cSecondary.set(palette.secondary);
  _cAccent.set(palette.accent);
  _cBelly.set(palette.belly);
  _cBone.set(palette.bone ?? '#F2EAD7');
  _cDark.set(palette.dark ?? '#231F22');
  _cHighlight.set(palette.highlight ?? '#FFF6E3');

  if (resolved) {
    _cDirt.set(resolved.profile.dirtHex);
    _cMoss.set(resolved.profile.mossHex);
    _cMossHi.set(resolved.profile.mossHighlightHex);
    _cWear.set(resolved.profile.erosionEdgeHex);
    _cEroGroove.set(resolved.profile.erosionGrooveHex);
    _cCavity.set(resolved.profile.cavityHex);
  } else {
    _cDirt.set('#4D4438');
    _cMoss.set('#466E36');
    _cMossHi.set('#76A352');
    _cWear.set('#E6D6B8');
    _cEroGroove.set('#221B15');
    _cCavity.set('#1C1612');
  }

  const stage = smartCfg?.pipelineStage ?? 'final';
  const inspect = smartCfg?.inspectMode ?? 'final';
  const aoStrength = smartCfg ? smartCfg.aoStrength : 0.62;
  const wearIntensity = smartCfg ? smartCfg.wearIntensity : 0.36;
  const dirtWeight = resolved ? resolved.dirtWeight : 0.24;
  const mossWeight = resolved ? resolved.mossWeight : 0.14;
  const erosionWeight = resolved ? resolved.erosionWeight : 0.25;
  const isConstruct =
    smartCfg?.ecologyPreset === 'obsidian_construct' ||
    smartCfg?.activeBiome === 'obsidian_construct';

  const faceCount = compiled.faces.length;
  const invY = compiled.ny > 1 ? 1 / (compiled.ny - 1) : 0;
  const halfX = (compiled.nx - 1) * 0.5;
  const smartWeight = stage === 'final' ? 1.0 : 0.32;

  const faceRgb = new Float32Array(faceCount * 3);

  for (let i = 0; i < faceCount; i++) {
    const f = compiled.faces[i];
    const yNorm = f.y * invY;

    if (inspect === 'clay_ao') {
      _cOut.copy(_cClay);
      if (f.curvature > 0.35) {
        _cOut.lerp(_cHighlight, (f.curvature - 0.35) * 0.38);
      }
    } else if (stage === 'blockout') {
      _cOut.copy(_cBlockout);
      if (f.token === VoxelToken.BELLY) _cOut.multiplyScalar(1.08);
      if (f.token === VoxelToken.SECONDARY) _cOut.multiplyScalar(0.92);
    } else {
      if (f.token === VoxelToken.PRIMARY) {
        _cOut.copy(_cPrimary);
        if (stage === 'final') {
          if (palette.pattern === 'stripes') {
            const band = Math.floor((f.z * 0.72 + f.y * 0.34) % 5);
            if (band === 0 && yNorm > 0.28) {
              _cOut.copy(_cSecondary);
            } else if (
              band === 1 &&
              yNorm > 0.72 &&
              Math.abs(f.x - halfX) <= 1.2
            ) {
              _cOut.lerp(_cAccent, 0.35);
            }
          } else if (palette.pattern === 'spots') {
            const cellX = Math.floor(f.x / 2);
            const cellY = Math.floor(f.y / 2);
            const cellZ = Math.floor(f.z / 2);
            const h = pixelHash(cellX, cellY, cellZ);
            if (h > 0.74 && yNorm > 0.2) {
              _cOut.copy(_cSecondary);
            } else if (h > 0.66 && yNorm > 0.62) {
              _cOut.lerp(_cAccent, 0.42);
            }
          } else if (palette.pattern === 'ridge') {
            const distCenter = Math.abs(f.x - halfX);
            if (distCenter <= 1.1 && yNorm > 0.68) {
              _cOut.copy(_cAccent);
            } else if (distCenter <= 2.4 && yNorm > 0.55) {
              _cOut.copy(_cSecondary);
            } else if ((f.z + f.y) % 4 === 0 && yNorm > 0.38) {
              _cOut.lerp(_cSecondary, 0.5);
            }
          } else if (palette.pattern === 'mottled') {
            const h = pixelHash(
              Math.floor(f.x * 0.7),
              f.y,
              Math.floor(f.z * 0.7),
            );
            if (h > 0.68) {
              _cOut.lerp(_cSecondary, 0.68);
            } else if (h < 0.16 && yNorm > 0.45) {
              _cOut.lerp(_cAccent, 0.25);
            }
          } else if (palette.pattern === 'web_grid') {
            const distCenter = Math.abs(f.x - halfX);
            const isBlueFlank =
              distCenter > halfX * 0.44 && yNorm > 0.24 && yNorm < 0.68;
            if (isBlueFlank) {
              _cOut.copy(_cSecondary);
            } else {
              const isWebLine =
                f.z % 2 === 0 || (f.x + f.y) % 3 === 0 || f.curvature > 0.52;
              if (isWebLine) {
                _cOut.lerp(_cAccent, 0.72);
              }
            }
          } else if (palette.pattern === 'arc_armor') {
            const distCenter = Math.abs(f.x - halfX);
            const isGoldPanel =
              (distCenter > halfX * 0.42 && (f.z % 5 === 1 || f.z % 5 === 2)) ||
              (yNorm > 0.42 && yNorm < 0.62 && f.z > compiled.nz * 0.58);
            const isArcNode =
              distCenter <= 1.2 &&
              f.z % 4 === 0 &&
              (yNorm > 0.72 || (yNorm > 0.36 && yNorm < 0.56));
            if (isArcNode) {
              _cOut.copy(_cAccent);
            } else if (isGoldPanel) {
              _cOut.copy(_cSecondary);
            } else if (f.curvature > 0.48) {
              _cOut.lerp(_cSecondary, 0.35);
            }
          } else if (palette.pattern === 'symbiote_veins') {
            const distCenter = Math.abs(f.x - halfX);
            const veinWave = Math.abs(
              Math.sin(f.z * 0.85 + distCenter * 1.15) +
                Math.cos(f.y * 0.9 - f.z * 0.5),
            );
            const isWhiteSpiderRib =
              distCenter <= 2.3 &&
              yNorm > 0.45 &&
              (f.z % 3 === 0 || Math.abs(distCenter - (f.z % 4)) < 0.75);
            if (isWhiteSpiderRib || veinWave < 0.24) {
              _cOut.copy(_cAccent);
            } else if (f.curvature > 0.42) {
              _cOut.lerp(_cSecondary, 0.65);
            }
          } else if (palette.pattern === 'vibranium_weave') {
            const isKineticSeam =
              f.curvature > 0.44 ||
              (Math.abs(f.x - halfX) <= 1.1 && (f.z + f.y) % 3 === 0) ||
              ((f.x + f.z) % 4 === 0 && yNorm > 0.52);
            if (isKineticSeam) {
              _cOut.lerp(_cAccent, 0.82);
            } else if ((f.x + f.y + f.z) % 2 === 0) {
              _cOut.copy(_cSecondary);
            }
          } else if (palette.pattern === 'star_shield') {
            const distCenter = Math.abs(f.x - halfX);
            if (yNorm >= 0.25 && yNorm <= 0.58 && distCenter > 1.0) {
              _cOut.copy(f.z % 2 === 0 ? _cSecondary : _cAccent);
            } else if (distCenter <= 1.2 && f.z % 4 === 0 && yNorm > 0.65) {
              _cOut.copy(_cAccent);
            }
          } else if (palette.pattern === 'gamma_surge') {
            if (yNorm >= 0.22 && yNorm <= 0.5 && f.z < compiled.nz * 0.58) {
              _cOut.copy(_cSecondary);
            } else {
              const gammaVein =
                ((f.x * 3 + f.z * 2 + f.y) % 7 === 0 && yNorm > 0.48) ||
                f.curvature > 0.55;
              if (gammaVein) {
                _cOut.lerp(_cAccent, 0.78);
              }
            }
          }
        }
      } else if (f.token === VoxelToken.SECONDARY) {
        _cOut.copy(_cSecondary);
      } else if (f.token === VoxelToken.ACCENT) {
        _cOut.copy(_cAccent);
      } else if (f.token === VoxelToken.BELLY) {
        _cOut.copy(_cBelly);
      } else if (f.token === VoxelToken.BONE) {
        _cOut.copy(_cBone);
      } else if (f.token === VoxelToken.DARK) {
        _cOut.copy(_cDark);
      } else {
        _cOut.copy(_cHighlight);
      }

      if (isConstruct && stage === 'final' && !palette.isHeroSkin) {
        if (f.token === VoxelToken.BONE || f.token === VoxelToken.ACCENT) {
          _cOut.lerp(_cConstructEdge, 0.68);
        } else {
          _cOut.lerp(_cConstructBase, 0.62);
        }
      }

      const cellNoise = pixelHash(f.x * 1.7, f.y * 1.3, f.z * 1.7);
      const patchNoise = pixelHash(
        Math.floor(f.x * 0.55),
        Math.floor(f.y * 0.55),
        Math.floor(f.z * 0.55),
      );
      const heroWeatherScale = palette.isHeroSkin ? 0.28 : 1.0;

      const edgeWearMask =
        Math.max(0, f.curvature - 0.22) *
        (wearIntensity * 0.62 + erosionWeight * 0.52) *
        smartWeight *
        heroWeatherScale *
        (0.68 + cellNoise * 0.62);
      if (edgeWearMask > 0.01) {
        _cOut.lerp(_cWear, Math.min(0.68, edgeWearMask * 0.92));
      }
      if (erosionWeight > 0.05 && f.token !== VoxelToken.BONE) {
        const eroGrooveMask =
          Math.max(0, 1 - f.ao * 0.85 - cellNoise * 0.45) *
          erosionWeight *
          smartWeight *
          heroWeatherScale;
        if (eroGrooveMask > 0.08) {
          _cOut.lerp(_cEroGroove, Math.min(0.45, eroGrooveMask * 0.55));
        }
      }

      const lowHeightMask = Math.max(0, 1 - yNorm * 1.85);
      const creviceDirt = (1 - f.ao) * (1 - yNorm * 0.65) * 0.45;
      const dirtMask =
        Math.min(1, lowHeightMask * 0.82 + creviceDirt) *
        (0.74 + cellNoise * 0.45) *
        dirtWeight *
        smartWeight *
        heroWeatherScale;
      if (dirtMask > 0.015 && f.token !== VoxelToken.BONE) {
        _cOut.lerp(_cDirt, Math.min(0.68, dirtMask * 0.78));
      }

      if (mossWeight > 0.015 && f.token !== VoxelToken.BONE) {
        const dorsalMask = f.upMask * Math.max(0.18, yNorm * 1.15);
        const mossCluster = Math.max(
          0,
          patchNoise * 0.65 + cellNoise * 0.35 - 0.16,
        );
        const mossMask =
          Math.min(1, dorsalMask * mossCluster * 1.65) *
          mossWeight *
          smartWeight *
          heroWeatherScale;
        if (mossMask > 0.02) {
          _cOut.lerp(
            cellNoise > 0.62 ? _cMossHi : _cMoss,
            Math.min(0.7, mossMask * 0.84),
          );
        }
      }
    }

    const isSmooth = Boolean(compiled.isSmoothSkin);
    const sliceShade = isSmooth ? 0.91 + yNorm * 0.12 : 0.88 + yNorm * 0.16;
    const dirShade = isSmooth
      ? f.dirIdx === 0
        ? 1.04
        : f.dirIdx === 1
          ? 0.86
          : 0.98
      : f.dirIdx === 0
        ? 1.08
        : f.dirIdx === 1
          ? 0.74
          : f.dirIdx === 4 || f.dirIdx === 5
            ? 0.97
            : 0.9;
    const dither =
      isSmooth || inspect === 'clay_ao' || stage === 'blockout'
        ? 0
        : (pixelHash(f.x, f.y, f.z) - 0.5) * 0.04;
    const mult = Math.max(0.54, Math.min(1.18, sliceShade * dirShade + dither));

    const fi3 = i * 3;
    faceRgb[fi3] = _cOut.r * mult;
    faceRgb[fi3 + 1] = _cOut.g * mult;
    faceRgb[fi3 + 2] = _cOut.b * mult;
  }

  const { primaryFace, secondaryFace, cornerAo, bevelLift } =
    compiled.vertexBindings;
  const totalVerts = primaryFace.length;
  const colors = new Uint8Array(totalVerts * 3);
  const cavR = _cCavity.r;
  const cavG = _cCavity.g;
  const cavB = _cCavity.b;

  for (let vi = 0; vi < totalVerts; vi++) {
    const fA = primaryFace[vi] * 3;
    let r = faceRgb[fA];
    let g = faceRgb[fA + 1];
    let b = faceRgb[fA + 2];

    const sFace = secondaryFace[vi];
    if (sFace >= 0) {
      const fB = sFace * 3;
      const wPrimary = compiled.isSmoothSkin ? 0.62 : 0.64;
      const wSecondary = 1 - wPrimary;
      r = r * wPrimary + faceRgb[fB] * wSecondary;
      g = g * wPrimary + faceRgb[fB + 1] * wSecondary;
      b = b * wPrimary + faceRgb[fB + 2] * wSecondary;
    }

    const ao = cornerAo[vi];
    if (inspect === 'clay_ao') {
      const clayAo = 1 - (1 - ao) * (0.5 + aoStrength * 0.5);
      r *= clayAo;
      g *= clayAo;
      b *= clayAo;
    } else if (stage === 'blockout') {
      const blockAo = 1 - (1 - ao) * 0.58;
      r *= blockAo;
      g *= blockAo;
      b *= blockAo;
    } else {
      const cavityFactor = Math.min(
        0.78,
        (1 - ao) * aoStrength * smartWeight * 0.92,
      );
      if (cavityFactor > 0.005) {
        r += (cavR - r) * cavityFactor;
        g += (cavG - g) * cavityFactor;
        b += (cavB - b) * cavityFactor;
      }
    }

    const lift = bevelLift[vi];
    if (lift > 0.001) {
      r += lift * (1.0 - r * 0.35);
      g += lift * (1.0 - g * 0.35);
      b += lift * (0.94 - b * 0.35);
    }

    const v3 = vi * 3;
    colors[v3] = Math.min(255, Math.max(0, Math.round(r * 255)));
    colors[v3 + 1] = Math.min(255, Math.max(0, Math.round(g * 255)));
    colors[v3 + 2] = Math.min(255, Math.max(0, Math.round(b * 255)));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', compiled.baseGeo.attributes.position);
  geo.setAttribute('normal', compiled.baseGeo.attributes.normal);
  geo.setAttribute('uv', compiled.baseGeo.attributes.uv);
  geo.setIndex(compiled.baseGeo.index);
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3, true));
  geo.boundingBox = compiled.baseGeo.boundingBox;
  geo.boundingSphere = compiled.baseGeo.boundingSphere;

  cacheMap.set(cacheKey, geo);
  return geo;
}

export interface SpriteStackPartBinding {
  partKey: string;
  compiled: CompiledSpritePart;
  mesh: THREE.Mesh;
  eyeMesh?: THREE.Mesh;
}

export function createSpriteStackMesh(
  partKey: string,
  builder: () => SliceGrid,
  palette: SlicePalette,
  maxAnisotropy: number,
  castShadow: boolean,
  smartCfg?: SmartMaterialConfig,
  inWater = false,
): { group: THREE.Group; binding: SpriteStackPartBinding } {
  const voxelOps = smartConfigToVoxelOperators(smartCfg);
  const compiled = getOrCompilePart(partKey, builder, voxelOps);
  const geo = getColoredGeometryForPalette(
    partKey,
    compiled,
    palette,
    smartCfg,
  );
  const mat = smartCfg
    ? getSmartSpriteStackMaterial(smartCfg, maxAnisotropy, inWater)
    : getSharedSpriteStackMaterial(maxAnisotropy);

  const group = new THREE.Group();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.scale.setScalar(compiled.quantExtent);
  mesh.castShadow = castShadow && smartCfg?.inspectMode !== 'biomech';
  mesh.receiveShadow = castShadow && smartCfg?.inspectMode !== 'biomech';
  group.add(mesh);

  let eyeMesh: THREE.Mesh | undefined;
  if (compiled.eyeGeo) {
    eyeMesh = new THREE.Mesh(
      compiled.eyeGeo,
      getSharedEyeMaterial(palette.eye, smartCfg?.inspectMode ?? 'final'),
    );
    eyeMesh.scale.setScalar(compiled.eyeQuantExtent);
    eyeMesh.castShadow = false;
    eyeMesh.receiveShadow = false;
    group.add(eyeMesh);
  }

  return {
    group,
    binding: { partKey, compiled, mesh, eyeMesh },
  };
}

export function rebindSpriteStackPalette(
  bindings: SpriteStackPartBinding[],
  palette: SlicePalette,
  smartCfg?: SmartMaterialConfig,
  maxAnisotropy = 4,
  inWater = false,
): void {
  const eyeMat = getSharedEyeMaterial(
    palette.eye,
    smartCfg?.inspectMode ?? 'final',
  );
  let smoothBodyMat: THREE.Material | null = null;
  let voxelBodyMat: THREE.Material | null = null;
  for (let i = 0; i < bindings.length; i++) {
    const b = bindings[i];
    b.mesh.geometry = getColoredGeometryForPalette(
      b.partKey,
      b.compiled,
      palette,
      smartCfg,
    );
    if (smartCfg) {
      let bodyMat: THREE.Material;
      if (b.compiled.isSmoothSkin) {
        if (!smoothBodyMat) {
          smoothBodyMat = getSmartSpriteStackMaterial(
            smartCfg.surfaceMode === 'smooth_skin'
              ? smartCfg
              : { ...smartCfg, surfaceMode: 'smooth_skin' },
            maxAnisotropy,
            inWater,
          );
        }
        bodyMat = smoothBodyMat;
      } else {
        if (!voxelBodyMat) {
          voxelBodyMat = getSmartSpriteStackMaterial(
            smartCfg.surfaceMode === 'voxel'
              ? smartCfg
              : { ...smartCfg, surfaceMode: 'voxel' },
            maxAnisotropy,
            inWater,
          );
        }
        bodyMat = voxelBodyMat;
      }
      b.mesh.material = bodyMat;
      const transparentBio = smartCfg.inspectMode === 'biomech';
      b.mesh.renderOrder = transparentBio ? 2 : 0;
    }
    if (b.eyeMesh) {
      b.eyeMesh.material = eyeMat;
    }
  }
}
