import * as THREE from 'three';
import { SpeciesId } from '../types';
import { AnatomyTuningParams } from './anatomyTuning';
import { BONE_IDX, SculptOptions, UnifiedSpeciesGeometryBuild } from './modelTypes';
import { computeAutoSkinWeights } from './scultaAutoSkinner';
import {
  SCULTA_DINO_DATA,
  SCULTA_DINO_POS_SCALE,
  type ScultaCompiledPartData,
} from './scultaDinoData';
import type {
  ScultaBoneTarget,
  ScultaFeatureTag,
  ScultaMaterialSlot,
  ScultaParsedPart,
} from './scultaGlbParser';
import {
  SCULTA_SPECIES_SKELETONS,
  type ScultaSpeciesSkeletonMeta,
} from './scultaSkeletonCatalog';

const LAND_SPECIES_SET = new Set<SpeciesId>([
  'trex',
  'raptor',
  'triceratops',
  'spinosaurus',
  'titanosaurus',
  'stegosaurus',
  'ankylosaurus',
  'parasaurolophus',
]);

interface SkinnedSourcePart {
  name: string;
  bone: ScultaBoneTarget;
  slot: ScultaMaterialSlot;
  tag: ScultaFeatureTag;
  positions: Float32Array;
  indices: Uint32Array;
  skinIndices: Uint8Array;
  skinWeights: Uint8Array;
}

const runtimeOverrideStore = new Map<SpeciesId, SkinnedSourcePart[]>();
const baseCompiledCache = new Map<SpeciesId, SkinnedSourcePart[]>();

function decodeBase64Bytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    const buf = Buffer.from(b64, 'base64');
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  }
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function decodeCompiledPart(
  part: ScultaCompiledPartData,
  meta: ScultaSpeciesSkeletonMeta,
): SkinnedSourcePart {
  const posBytes = decodeBase64Bytes(part.posI16B64);
  const posI16 = new Int16Array(
    posBytes.buffer,
    posBytes.byteOffset,
    Math.floor(posBytes.byteLength / 2),
  );
  const positions = new Float32Array(posI16.length);
  const invScale = 1 / SCULTA_DINO_POS_SCALE;
  for (let i = 0; i < posI16.length; i++) {
    positions[i] = posI16[i] * invScale;
  }

  const idxBytes = decodeBase64Bytes(part.indicesU16B64);
  const idxU16 = new Uint16Array(
    idxBytes.buffer,
    idxBytes.byteOffset,
    Math.floor(idxBytes.byteLength / 2),
  );
  const indices = new Uint32Array(idxU16.length);
  for (let i = 0; i < idxU16.length; i++) {
    indices[i] = idxU16[i];
  }

  const { skinIndices, skinWeights } = computeAutoSkinWeights(
    positions,
    { bone: part.bone, slot: part.slot, tag: part.tag },
    meta,
  );

  return {
    name: part.name,
    bone: part.bone,
    slot: part.slot,
    tag: part.tag,
    positions,
    indices,
    skinIndices,
    skinWeights,
  };
}

function getBaseCompiledParts(species: SpeciesId): SkinnedSourcePart[] {
  let cached = baseCompiledCache.get(species);
  if (cached) return cached;

  const data = SCULTA_DINO_DATA[species];
  const meta = SCULTA_SPECIES_SKELETONS[species];
  cached = data.parts.map((p) => decodeCompiledPart(p, meta));
  baseCompiledCache.set(species, cached);
  return cached;
}

/**
 * Installs or clears a live WASM-evaluated full-body Sculta override for any species.
 * Passing null removes the override and restores the compiled build-time asset.
 */
export function setRuntimeScultaDinoOverride(
  species: SpeciesId,
  parts: ScultaParsedPart[] | null,
): void {
  if (!parts || parts.length === 0) {
    runtimeOverrideStore.delete(species);
    return;
  }

  const meta = SCULTA_SPECIES_SKELETONS[species];
  let yShift = 0;
  if (LAND_SPECIES_SET.has(species)) {
    let minY = Infinity;
    for (const part of parts) {
      for (let i = 1; i < part.positions.length; i += 3) {
        if (part.positions[i] < minY) minY = part.positions[i];
      }
    }
    if (Number.isFinite(minY) && Math.abs(minY) > 1e-4) {
      yShift = -minY;
    }
  }

  const prepared: SkinnedSourcePart[] = parts.map((part) => {
    const pos = new Float32Array(part.positions);
    if (yShift !== 0) {
      for (let i = 1; i < pos.length; i += 3) {
        pos[i] += yShift;
      }
    }
    const indices = new Uint32Array(part.indices);
    const { skinIndices, skinWeights } = computeAutoSkinWeights(
      pos,
      { bone: part.bone, slot: part.slot, tag: part.tag },
      meta,
    );
    return {
      name: part.name,
      bone: part.bone,
      slot: part.slot,
      tag: part.tag,
      positions: pos,
      indices,
      skinIndices,
      skinWeights,
    };
  });

  runtimeOverrideStore.set(species, prepared);
}

export function getRuntimeScultaDinoOverride(
  species: SpeciesId,
): SkinnedSourcePart[] | null {
  return runtimeOverrideStore.get(species) ?? null;
}

function getBoneGroupWeights(
  skinIndices: Uint8Array,
  skinWeights: Uint8Array,
  vIdx: number,
): {
  headW: number;
  jawW: number;
  neckW: number;
  torsoW: number;
  tailW: number;
  limbW: number;
} {
  let headW = 0;
  let jawW = 0;
  let neckW = 0;
  let torsoW = 0;
  let tailW = 0;
  let limbW = 0;
  const o = vIdx * 4;
  for (let k = 0; k < 4; k++) {
    const b = skinIndices[o + k];
    const w = skinWeights[o + k] / 255;
    if (w <= 0) continue;
    if (b === BONE_IDX.HEAD) headW += w;
    else if (b === BONE_IDX.JAW) jawW += w;
    else if (b === BONE_IDX.NECK) neckW += w;
    else if (b === BONE_IDX.ROOT || b === BONE_IDX.CHEST) torsoW += w;
    else if (b === BONE_IDX.TAIL_BASE || b === BONE_IDX.TAIL_MID || b === BONE_IDX.TAIL_TIP) {
      tailW += w;
    } else {
      limbW += w;
    }
  }
  return { headW, jawW, neckW, torsoW, tailW, limbW };
}

function applyAnatomyDeformation(
  basePos: Float32Array,
  part: SkinnedSourcePart,
  meta: ScultaSpeciesSkeletonMeta,
  tuning: AnatomyTuningParams,
): Float32Array {
  const out = new Float32Array(basePos);
  const vCount = basePos.length / 3;
  const bw = meta.bonesWorld;

  const isDefaultTuning =
    Math.abs(tuning.headScale - 1) < 1e-4 &&
    Math.abs(tuning.snoutLength - 1) < 1e-4 &&
    Math.abs(tuning.jawDepth - 1) < 1e-4 &&
    Math.abs(tuning.muscleBulk - 1) < 1e-4 &&
    Math.abs(tuning.limbBulk - 1) < 1e-4 &&
    Math.abs(tuning.tailLength - 1) < 1e-4 &&
    Math.abs(tuning.featureScale - 1) < 1e-4 &&
    Math.abs(tuning.dorsalRidge - 1) < 1e-4 &&
    Math.abs(tuning.clawToothScale - 1) < 1e-4;
  if (isDefaultTuning) return out;

  const isFeatureTag =
    part.tag === 'horn' ||
    part.tag === 'frill' ||
    part.tag === 'crest' ||
    part.tag === 'sail' ||
    part.tag === 'plates' ||
    part.tag === 'armor' ||
    part.tag === 'patagium' ||
    part.tag === 'fluke' ||
    part.tag === 'club';
  const isClawOrTeeth = part.tag === 'claws' || part.tag === 'teeth' || part.tag === 'beak';

  const headPivotY = bw.head[1];
  const headPivotZ = bw.head[2];
  const tailPivotZ = bw.tailBase[2];
  const hipY = bw.root[1];

  for (let i = 0; i < vCount; i++) {
    let x = out[i * 3];
    let y = out[i * 3 + 1];
    let z = out[i * 3 + 2];

    const { headW, jawW, neckW, torsoW, tailW, limbW } = getBoneGroupWeights(
      part.skinIndices,
      part.skinWeights,
      i,
    );

    // 1. Muscle / torso bulk (expands cross-section laterally & vertically around torso center)
    if (torsoW + tailW * 0.25 > 0.01 && Math.abs(tuning.muscleBulk - 1) > 1e-4) {
      const mFactor = 1 + (tuning.muscleBulk - 1) * Math.min(1, torsoW + tailW * 0.25);
      x *= mFactor;
      y = hipY + (y - hipY) * (1 + (mFactor - 1) * 0.72);
    }

    // 2. Limb bulk / wing span (thickens limbs laterally or widens pterosaur/marine wings)
    if (limbW > 0.01 && Math.abs(tuning.limbBulk - 1) > 1e-4) {
      const sideSign = x >= 0 ? 1 : -1;
      const limbRefX = sideSign * (Math.abs(bw.legL[0]) + Math.abs(bw.frontL[0])) * 0.5;
      if (meta.domain === 'sky' || meta.domain === 'aquatic') {
        x *= 1 + (tuning.limbBulk - 1) * limbW;
      } else {
        const dx = x - limbRefX;
        const lFactor = 1 + (tuning.limbBulk - 1) * limbW * 0.85;
        x = limbRefX + dx * lFactor;
      }
    }

    // 3. Tail length extension along -Z behind tailBase
    if (tailW > 0.01 && z < tailPivotZ && Math.abs(tuning.tailLength - 1) > 1e-4) {
      const span = z - tailPivotZ;
      z = tailPivotZ + span * (1 + (tuning.tailLength - 1) * Math.min(1, tailW * 1.15));
    }

    // 4. Head scale + snout elongation + jaw depth
    const cranialW = Math.min(1, headW + jawW + neckW * 0.25);
    if (cranialW > 0.01) {
      if (Math.abs(tuning.headScale - 1) > 1e-4) {
        const hs = 1 + (tuning.headScale - 1) * cranialW;
        x *= hs;
        y = headPivotY + (y - headPivotY) * hs;
        z = headPivotZ + (z - headPivotZ) * hs;
      }
      if (z > headPivotZ + 0.06 && Math.abs(tuning.snoutLength - 1) > 1e-4) {
        const snoutFactor = 1 + (tuning.snoutLength - 1) * Math.min(1, headW + jawW);
        z = headPivotZ + (z - headPivotZ) * snoutFactor;
      }
      if (jawW > 0.05 && Math.abs(tuning.jawDepth - 1) > 1e-4) {
        const dy = y - bw.jaw[1];
        if (dy < 0.04) {
          y = bw.jaw[1] + dy * (1 + (tuning.jawDepth - 1) * jawW);
        }
      }
    }

    // 5. Dorsal ridge / sail / plates / armor height
    if (
      (part.tag === 'sail' || part.tag === 'plates' || part.tag === 'crest' || part.tag === 'armor') &&
      Math.abs(tuning.dorsalRidge - 1) > 1e-4
    ) {
      const anchorY = part.bone === 'head' ? headPivotY : hipY;
      if (y > anchorY) {
        y = anchorY + (y - anchorY) * tuning.dorsalRidge;
      }
    }

    // 6. Display feature scale (horns, frills, clubs, patagium, tail flukes)
    if (isFeatureTag && Math.abs(tuning.featureScale - 1) > 1e-4) {
      const fs = tuning.featureScale;
      if (part.bone === 'head') {
        x *= 1 + (fs - 1) * 0.7;
        y = headPivotY + (y - headPivotY) * fs;
      } else if (part.bone === 'wing') {
        z *= 1 + (fs - 1) * 0.45;
      } else if (part.tag === 'club' || part.tag === 'fluke') {
        x *= fs;
        y = hipY * 0.55 + (y - hipY * 0.55) * fs;
      }
    }

    // 7. Claws & teeth exaggeration
    if (isClawOrTeeth && Math.abs(tuning.clawToothScale - 1) > 1e-4) {
      const ct = tuning.clawToothScale;
      if (part.tag === 'teeth') {
        const rimY = part.bone === 'jaw' ? bw.jaw[1] : bw.head[1] - 0.05;
        y = rimY + (y - rimY) * ct;
      } else if (part.tag === 'claws') {
        y = y * (0.35 + 0.65 * ct);
      }
    }

    out[i * 3] = x;
    out[i * 3 + 1] = y;
    out[i * 3 + 2] = z;
  }

  return out;
}

function buildPartAttributes(
  positions: Float32Array,
  part: SkinnedSourcePart,
  meta: ScultaSpeciesSkeletonMeta,
  tuning: AnatomyTuningParams,
): THREE.BufferGeometry {
  const indexed = new THREE.BufferGeometry();
  indexed.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  indexed.setIndex(new THREE.BufferAttribute(part.indices, 1));
  indexed.computeVertexNormals();

  const vCount = positions.length / 3;
  const bw = meta.bonesWorld;
  const uvs = new Float32Array(vCount * 2);
  const softRegion = new Float32Array(vCount * 4);
  const cavityAo = new Float32Array(vCount);
  const skinIndexU16 = new Uint16Array(vCount * 4);
  const skinWeightF32 = new Float32Array(vCount * 4);

  const bodyLen = Math.max(0.5, bw.headEnd[2] - bw.tailTip[2]);
  const zMin = bw.tailTip[2];
  const rootY = Math.max(0.15, bw.root[1]);
  const jawY = bw.jaw[1];

  const normals = indexed.attributes.normal as THREE.BufferAttribute;

  for (let i = 0; i < vCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const nx = normals.getX(i);
    const ny = normals.getY(i);

    const o4 = i * 4;
    for (let k = 0; k < 4; k++) {
      skinIndexU16[o4 + k] = part.skinIndices[o4 + k];
      skinWeightF32[o4 + k] = part.skinWeights[o4 + k] / 255;
    }

    // Continuous axial + dorsal/ventral UV mapping matching proceduralTextures.ts scaly bands
    const axialV = ((z - zMin) / bodyLen) * 3.5;
    const nyNorm = Math.max(-1, Math.min(1, ny));
    const latFrac = 0.5 - 0.5 * nyNorm; // 0 = dorsal top, 0.5 = lateral flank, 1 = belly/chin
    let bandU = 0.25;
    if (part.slot === 'skin') {
      bandU = 0.035 + latFrac * (0.49 - 0.035);
    } else if (part.slot === 'bone') {
      bandU = 0.53 + Math.min(1, Math.abs(nx) * 0.5 + (1 - Math.abs(nyNorm)) * 0.5) * 0.16;
    } else if (part.slot === 'membrane') {
      bandU = 0.72 + Math.min(1, Math.abs(x) * 0.45) * 0.16;
    } else if (part.slot === 'eye') {
      bandU = 0.89 + (0.5 + 0.5 * Math.atan2(nx, Math.max(1e-4, Math.abs(nyNorm))) / Math.PI) * 0.06;
    } else {
      bandU = 0.94 + Math.max(0, Math.min(1, (y - jawY + 0.15) * 2.5)) * 0.04;
    }

    uvs[i * 2] = bandU;
    uvs[i * 2 + 1] = axialV;

    // Soft-body regions (belly jiggle, throat breathing, limb muscle flex, inertial lag)
    const { headW, jawW, neckW, torsoW, tailW, limbW } = getBoneGroupWeights(
      part.skinIndices,
      part.skinWeights,
      i,
    );
    const ventral = Math.max(0, -nyNorm);
    const bellyW = part.slot === 'skin' ? torsoW * (0.2 + 0.8 * ventral) : 0;
    const breathW =
      part.slot === 'skin'
        ? Math.min(1, (torsoW * 0.65 + neckW * 0.85) * (0.35 + 0.65 * Math.max(0, 0.4 - nyNorm)))
        : 0;
    const muscleW = part.slot === 'skin' ? limbW * (0.4 + 0.6 * Math.min(1, y / rootY)) : 0;
    const lagW = Math.min(
      1,
      tailW * 0.85 +
        (part.tag === 'crest' || part.tag === 'frill' || part.tag === 'patagium' || part.tag === 'fluke'
          ? 0.9
          : jawW * 0.3 + headW * 0.15),
    );

    softRegion[o4] = bellyW;
    softRegion[o4 + 1] = breathW;
    softRegion[o4 + 2] = muscleW;
    softRegion[o4 + 3] = lagW;

    // Ambient occlusion scalar: bright crests/back, deep underbelly/armpit/oral crevices
    let ao = 0.86 + 0.22 * nyNorm;
    if (part.slot === 'mouth') ao = 0.42;
    else if (part.slot === 'bone' || part.tag === 'sail') ao = 0.95 + 0.15 * Math.max(0, nyNorm);
    else if (limbW > 0.35 && torsoW > 0.2) ao = 0.62;
    cavityAo[i] = Math.max(0.25, Math.min(1.15, ao));
  }

  indexed.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  indexed.setAttribute('uv2', new THREE.BufferAttribute(uvs.slice(), 2));
  indexed.setAttribute('aSoftRegion', new THREE.BufferAttribute(softRegion, 4));
  indexed.setAttribute('aCavityAo', new THREE.BufferAttribute(cavityAo, 1));
  indexed.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndexU16, 4));
  indexed.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeightF32, 4));

  const nonIndexed = indexed.toNonIndexed();
  indexed.dispose();

  if (tuning.subdivisionDetail < 0.35) {
    nonIndexed.computeVertexNormals();
  }
  return nonIndexed;
}

function mergeSkinnedGeometries(
  parts: THREE.BufferGeometry[],
): THREE.BufferGeometry | null {
  if (parts.length === 0) return null;

  let totalVerts = 0;
  for (const p of parts) totalVerts += p.attributes.position.count;
  if (totalVerts === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const uv2s = new Float32Array(totalVerts * 2);
  const softRegion = new Float32Array(totalVerts * 4);
  const cavityAo = new Float32Array(totalVerts);
  const skinIndex = new Uint16Array(totalVerts * 4);
  const skinWeight = new Float32Array(totalVerts * 4);

  let offset = 0;
  for (const g of parts) {
    const count = g.attributes.position.count;
    positions.set(g.attributes.position.array as Float32Array, offset * 3);
    normals.set(g.attributes.normal.array as Float32Array, offset * 3);
    uvs.set(g.attributes.uv.array as Float32Array, offset * 2);
    uv2s.set(g.attributes.uv2.array as Float32Array, offset * 2);
    softRegion.set(g.attributes.aSoftRegion.array as Float32Array, offset * 4);
    cavityAo.set(g.attributes.aCavityAo.array as Float32Array, offset);
    skinIndex.set(g.attributes.skinIndex.array as Uint16Array, offset * 4);
    skinWeight.set(g.attributes.skinWeight.array as Float32Array, offset * 4);
    offset += count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  merged.setAttribute('uv2', new THREE.BufferAttribute(uv2s, 2));
  merged.setAttribute('aSoftRegion', new THREE.BufferAttribute(softRegion, 4));
  merged.setAttribute('aCavityAo', new THREE.BufferAttribute(cavityAo, 1));
  merged.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  merged.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeight, 4));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

function createEmptySkinnedGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(0), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(0), 2));
  geo.setAttribute('uv2', new THREE.BufferAttribute(new Float32Array(0), 2));
  geo.setAttribute('aSoftRegion', new THREE.BufferAttribute(new Float32Array(0), 4));
  geo.setAttribute('aCavityAo', new THREE.BufferAttribute(new Float32Array(0), 1));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(0), 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(0), 4));
  return geo;
}

/**
 * Builds the 5-slot 16-bone skinned UnifiedSpeciesGeometryBuild for any dinosaur species
 * from compiled Sculta CAD data (or an active runtime WASM override).
 */
export function buildScultaSpeciesGeometry(
  species: SpeciesId,
  tuning: AnatomyTuningParams,
  _opts: SculptOptions,
): UnifiedSpeciesGeometryBuild {
  const meta = SCULTA_SPECIES_SKELETONS[species];
  const sourceParts = getRuntimeScultaDinoOverride(species) ?? getBaseCompiledParts(species);

  const bySlot: Record<ScultaMaterialSlot, THREE.BufferGeometry[]> = {
    skin: [],
    bone: [],
    membrane: [],
    eye: [],
    mouth: [],
  };

  const deformedParts = sourceParts.map((part) => ({
    part,
    positions: applyAnatomyDeformation(part.positions, part, meta, tuning),
  }));

  if (LAND_SPECIES_SET.has(species)) {
    let globalMinY = Infinity;
    for (const { positions } of deformedParts) {
      for (let i = 1; i < positions.length; i += 3) {
        if (positions[i] < globalMinY) globalMinY = positions[i];
      }
    }
    if (Number.isFinite(globalMinY) && Math.abs(globalMinY) > 1e-4) {
      for (const { positions } of deformedParts) {
        for (let i = 1; i < positions.length; i += 3) {
          positions[i] -= globalMinY;
        }
      }
    }
  }

  for (const { part, positions } of deformedParts) {
    const geo = buildPartAttributes(positions, part, meta, tuning);
    bySlot[part.slot].push(geo);
  }

  return {
    skinGeo: mergeSkinnedGeometries(bySlot.skin) ?? createEmptySkinnedGeometry(),
    boneGeo: mergeSkinnedGeometries(bySlot.bone),
    membraneGeo: mergeSkinnedGeometries(bySlot.membrane),
    eyeGeo: mergeSkinnedGeometries(bySlot.eye),
    mouthGeo: mergeSkinnedGeometries(bySlot.mouth),
  };
}
