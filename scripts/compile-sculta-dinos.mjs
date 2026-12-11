#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadSculta } from 'sculta-3d';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const DINOS_DIR = path.join(ROOT, 'assets', 'sculta', 'dinos');
const ACCESSORIES_DIR = path.join(ROOT, 'assets', 'sculta', 'accessories');
const OUT_DATA_TS = path.join(ROOT, 'lib', 'dino', 'model', 'scultaDinoData.ts');
const OUT_PRESETS_TS = path.join(ROOT, 'lib', 'dino', 'studio', 'scultaPresets.ts');
const WASM_SRC = path.join(ROOT, 'node_modules', 'sculta-3d', 'wasm', 'sculta.wasm');
const WASM_DEST_DIR = path.join(ROOT, 'public', 'wasm');
const WASM_DEST = path.join(WASM_DEST_DIR, 'sculta.wasm');

const POS_SCALE = 5000;

const SPECIES_ORDER = [
  'trex',
  'raptor',
  'triceratops',
  'spinosaurus',
  'titanosaurus',
  'stegosaurus',
  'ankylosaurus',
  'parasaurolophus',
  'pteranodon',
  'quetzalcoatlus',
  'mosasaurus',
  'plesiosaurus',
];

const LAND_SPECIES = new Set([
  'trex',
  'raptor',
  'triceratops',
  'spinosaurus',
  'titanosaurus',
  'stegosaurus',
  'ankylosaurus',
  'parasaurolophus',
]);

const SPECIES_LABELS = {
  trex: 'T-Rex',
  raptor: 'Raptor',
  triceratops: 'Triceratops',
  spinosaurus: 'Spinosaurus',
  titanosaurus: 'Titanosaurus',
  stegosaurus: 'Stegosaurus',
  ankylosaurus: 'Ankylosaurus',
  parasaurolophus: 'Parasaurolophus',
  pteranodon: 'Pteranodon',
  quetzalcoatlus: 'Quetzalcoatlus',
  mosasaurus: 'Mosasaurus',
  plesiosaurus: 'Plesiosaurus',
};

const DINO_SLIDERS = [
  { key: 'hs', label: 'Head Scale', min: 0.75, max: 1.35, step: 0.02, defaultValue: 1.0 },
  { key: 'sn', label: 'Snout Length', min: 0.75, max: 1.4, step: 0.02, defaultValue: 1.0 },
  { key: 'jd', label: 'Jaw Depth', min: 0.75, max: 1.35, step: 0.02, defaultValue: 1.0 },
  { key: 'mb', label: 'Body Bulk', min: 0.75, max: 1.35, step: 0.02, defaultValue: 1.0 },
  { key: 'lb', label: 'Limb / Span', min: 0.75, max: 1.35, step: 0.02, defaultValue: 1.0 },
  { key: 'tl', label: 'Tail Length', min: 0.75, max: 1.35, step: 0.02, defaultValue: 1.0 },
  { key: 'fs', label: 'Crest / Sail / Horn', min: 0.65, max: 1.45, step: 0.02, defaultValue: 1.0 },
  { key: 'ct', label: 'Claw / Teeth', min: 0.7, max: 1.5, step: 0.02, defaultValue: 1.0 },
];

const ACCESSORY_SPECS = [
  {
    id: 'war_helm',
    label: 'War Helm',
    description: 'Beveled armored cranial war-helm with swept horns and gold crest',
    defaultPivot: 'headPivot',
    defaultTransform: { pos: [0, 0.04, 0.06], rotDeg: [0, 0, 0], scale: 1.0 },
    params: [
      { key: 'width', label: 'Helm Width', min: 0.65, max: 1.45, step: 0.02, defaultValue: 1.0 },
      { key: 'length', label: 'Helm Length', min: 0.65, max: 1.45, step: 0.02, defaultValue: 1.0 },
      { key: 'horn_len', label: 'Horn Sweep', min: 0.5, max: 1.6, step: 0.05, defaultValue: 1.0 },
      { key: 'crest_h', label: 'Crest Height', min: 0.5, max: 1.6, step: 0.05, defaultValue: 1.0 },
    ],
  },
  {
    id: 'arc_harness',
    label: 'Arc Reactor Harness',
    description: 'Hard-surface titanium chest plate with hexagonal glowing core & thruster pods',
    defaultPivot: 'bodyPivot',
    defaultTransform: { pos: [0, 0.02, 0], rotDeg: [0, 0, 0], scale: 1.0 },
    params: [
      { key: 'chest_span', label: 'Chest Width', min: 0.7, max: 1.4, step: 0.02, defaultValue: 1.0 },
      { key: 'core_radius', label: 'Core Radius', min: 0.6, max: 1.5, step: 0.02, defaultValue: 1.0 },
      { key: 'pod_spread', label: 'Pod Spread', min: 0.7, max: 1.4, step: 0.02, defaultValue: 1.0 },
      { key: 'armor_thick', label: 'Plate Thickness', min: 0.6, max: 1.5, step: 0.05, defaultValue: 1.0 },
    ],
  },
  {
    id: 'battle_saddle',
    label: 'Battle Saddle',
    description: 'Contoured war-saddle with beveled cantle, steel stirrups & flank canisters',
    defaultPivot: 'bodyPivot',
    defaultTransform: { pos: [0, 0.05, 0.05], rotDeg: [0, 0, 0], scale: 1.0 },
    params: [
      { key: 'seat_width', label: 'Seat Width', min: 0.7, max: 1.45, step: 0.02, defaultValue: 1.0 },
      { key: 'seat_length', label: 'Seat Length', min: 0.7, max: 1.4, step: 0.02, defaultValue: 1.0 },
      { key: 'cantle_h', label: 'Cantle Height', min: 0.6, max: 1.5, step: 0.05, defaultValue: 1.0 },
      { key: 'pack_size', label: 'Canister Size', min: 0.6, max: 1.5, step: 0.05, defaultValue: 1.0 },
    ],
  },
  {
    id: 'tail_mace',
    label: 'Spiked Tail Mace',
    description: 'Forged octagonal collar with radial steel war-spikes',
    defaultPivot: 'tailTipPivot',
    defaultTransform: { pos: [0, 0, -0.18], rotDeg: [0, 0, 0], scale: 1.0 },
    params: [
      { key: 'mace_radius', label: 'Collar Radius', min: 0.6, max: 1.5, step: 0.02, defaultValue: 1.0 },
      { key: 'spike_len', label: 'Spike Length', min: 0.5, max: 1.8, step: 0.05, defaultValue: 1.0 },
      { key: 'spike_count', label: 'Spike Count', min: 4, max: 10, step: 1, defaultValue: 6 },
      { key: 'ring_width', label: 'Collar Width', min: 0.6, max: 1.6, step: 0.05, defaultValue: 1.0 },
    ],
  },
];

function classifyPart(rawName) {
  const lower = rawName.toLowerCase();
  const segments = lower.split('__');

  let bone = 'body';
  if (segments[0] === 'jaw' || lower.startsWith('jaw_')) bone = 'jaw';
  else if (segments[0] === 'head' || lower.startsWith('head_')) bone = 'head';
  else if (segments[0] === 'neck' || lower.startsWith('neck_')) bone = 'neck';
  else if (segments[0] === 'tail' || lower.startsWith('tail_')) bone = 'tail';
  else if (segments[0] === 'wing' || lower.startsWith('wing_')) bone = 'wing';
  else if (segments[0] === 'leg' || lower.startsWith('leg_')) bone = 'leg';
  else if (segments[0] === 'arm' || lower.startsWith('arm_')) bone = 'arm';

  let slot = 'skin';
  const slotSeg = segments[1] ?? '';
  if (slotSeg === 'bone' || lower.includes('__bone__')) slot = 'bone';
  else if (slotSeg === 'membrane' || lower.includes('__membrane__')) slot = 'membrane';
  else if (slotSeg === 'eye' || lower.includes('__eye__')) slot = 'eye';
  else if (slotSeg === 'mouth' || lower.includes('__mouth__')) slot = 'mouth';

  let tag = 'generic';
  const partSeg = segments.slice(2).join('_') || lower;
  if (partSeg.includes('hull')) tag = 'hull';
  else if (partSeg.includes('cranium') || partSeg.includes('skull')) tag = 'cranium';
  else if (partSeg.includes('mandible')) tag = 'mandible';
  else if (partSeg.includes('horn')) tag = 'horn';
  else if (partSeg.includes('frill')) tag = 'frill';
  else if (partSeg.includes('crest')) tag = 'crest';
  else if (partSeg.includes('sail')) tag = 'sail';
  else if (partSeg.includes('plate')) tag = 'plates';
  else if (partSeg.includes('armor')) tag = 'armor';
  else if (partSeg.includes('club')) tag = 'club';
  else if (partSeg.includes('claw')) tag = 'claws';
  else if (partSeg.includes('teeth') || partSeg.includes('tooth')) tag = 'teeth';
  else if (partSeg.includes('beak')) tag = 'beak';
  else if (partSeg.includes('patagium') || partSeg.includes('wing')) tag = 'patagium';
  else if (partSeg.includes('fluke')) tag = 'fluke';
  else if (partSeg.includes('eye')) tag = 'eye';
  else if (partSeg.includes('palate') || partSeg.includes('tongue') || slot === 'mouth') tag = 'mouth';

  return { bone, slot, tag };
}

function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function mulMat4(a, b) {
  const out = new Array(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3];
    }
  }
  return out;
}

function nodeLocalMatrix(node) {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix;
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];
  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2;
  const yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function parseGlbMeshes(glbBytes) {
  const buf = glbBytes.buffer.slice(glbBytes.byteOffset, glbBytes.byteOffset + glbBytes.byteLength);
  const view = new DataView(buf);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) throw new Error('Invalid GLB magic');

  let offset = 12;
  let gltf = null;
  let bin = null;
  while (offset < view.byteLength) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const chunkData = buf.slice(offset + 8, offset + 8 + chunkLen);
    if (chunkType === 0x4e4f534a) gltf = JSON.parse(Buffer.from(chunkData).toString('utf8'));
    else if (chunkType === 0x004e4942) bin = new DataView(chunkData);
    offset += 8 + chunkLen;
  }
  if (!gltf || !bin) throw new Error('Incomplete GLB');

  function readAccessor(accIdx) {
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const comps = acc.type === 'VEC3' ? 3 : acc.type === 'VEC2' ? 2 : acc.type === 'VEC4' ? 4 : 1;
    const baseOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const defaultStride =
      comps *
      (acc.componentType === 5126 || acc.componentType === 5125
        ? 4
        : acc.componentType === 5123
          ? 2
          : 1);
    const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : defaultStride;
    const out = acc.componentType === 5126 ? new Float32Array(acc.count * comps) : new Uint32Array(acc.count * comps);
    for (let i = 0; i < acc.count; i++) {
      const p = baseOffset + i * stride;
      for (let c = 0; c < comps; c++) {
        if (acc.componentType === 5126) out[i * comps + c] = bin.getFloat32(p + c * 4, true);
        else if (acc.componentType === 5123) out[i * comps + c] = bin.getUint16(p + c * 2, true);
        else if (acc.componentType === 5125) out[i * comps + c] = bin.getUint32(p + c * 4, true);
        else out[i * comps + c] = bin.getUint8(p + c);
      }
    }
    return out;
  }

  const meshes = gltf.meshes ?? [];
  const nodes = gltf.nodes ?? [];
  const nodeMatrices = new Map();
  const rootNodes = gltf.scenes?.[gltf.scene ?? 0]?.nodes ?? nodes.map((_, i) => i);

  function traverse(nodeIdx, parentM) {
    const node = nodes[nodeIdx];
    if (!node) return;
    const worldM = mulMat4(parentM, nodeLocalMatrix(node));
    if (node.mesh !== undefined && !nodeMatrices.has(node.mesh)) {
      nodeMatrices.set(node.mesh, { name: node.name || meshes[node.mesh]?.name || `part_${node.mesh}`, m: worldM });
    }
    for (const child of node.children ?? []) traverse(child, worldM);
  }
  for (const r of rootNodes) traverse(r, mat4Identity());

  const parts = [];
  for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
    const mesh = meshes[mIdx];
    const info = nodeMatrices.get(mIdx) ?? { name: mesh.name || `part_${mIdx}`, m: mat4Identity() };
    const { bone, slot, tag } = classifyPart(info.name);
    const m = info.m;

    for (const prim of mesh.primitives ?? []) {
      const rawPos = readAccessor(prim.attributes.POSITION);
      const rawIdx =
        prim.indices !== undefined
          ? readAccessor(prim.indices)
          : Uint32Array.from({ length: rawPos.length / 3 }, (_, i) => i);

      const vertCount = rawPos.length / 3;
      const positions = new Float32Array(rawPos.length);
      for (let i = 0; i < vertCount; i++) {
        const vx = rawPos[i * 3];
        const vy = rawPos[i * 3 + 1];
        const vz = rawPos[i * 3 + 2];
        positions[i * 3] = m[0] * vx + m[4] * vy + m[8] * vz + m[12];
        positions[i * 3 + 1] = m[1] * vx + m[5] * vy + m[9] * vz + m[13];
        positions[i * 3 + 2] = m[2] * vx + m[6] * vy + m[10] * vz + m[14];
      }
      parts.push({
        name: info.name,
        bone,
        slot,
        tag,
        positions,
        indices: rawIdx,
      });
    }
  }
  return parts;
}

function quantizePositionsI16(positions, speciesId, partName) {
  const out = new Int16Array(positions.length);
  for (let i = 0; i < positions.length; i++) {
    const v = positions[i];
    if (Math.abs(v) > 6.5) {
      throw new Error(
        `[${speciesId}/${partName}] Coordinate ${v.toFixed(4)}m exceeds ±6.5m Int16 scale limit (scale=${POS_SCALE}). Reduce scale.`,
      );
    }
    const q = Math.round(v * POS_SCALE);
    out[i] = Math.max(-32767, Math.min(32767, q));
  }
  return out;
}

function toBase64(typedArray) {
  return Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength).toString('base64');
}

async function main() {
  if (!fs.existsSync(WASM_SRC)) {
    throw new Error(`Missing sculta.wasm at ${WASM_SRC}`);
  }
  fs.mkdirSync(WASM_DEST_DIR, { recursive: true });
  fs.copyFileSync(WASM_SRC, WASM_DEST);
  console.log(`Synced WASM -> ${path.relative(ROOT, WASM_DEST)} (${fs.statSync(WASM_DEST).size} bytes)`);

  const engine = await loadSculta();
  const compiledDinos = {};
  const dinoPresets = {};

  for (const speciesId of SPECIES_ORDER) {
    const filePath = path.join(DINOS_DIR, `${speciesId}.sculta`);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing .sculta file: ${filePath}`);
    }
    const source = fs.readFileSync(filePath, 'utf8');
    const session = engine.createSession();
    let parsedParts;
    try {
      const obs = session.eval(source, { strict: true });
      if (!obs.ok) {
        throw new Error(`Strict eval failed for ${speciesId}.sculta:\n${obs.text}`);
      }
      for (const [partName, inv] of Object.entries(obs.parts ?? {})) {
        if (!inv.watertight || inv.non_manifold_edges > 0 || inv.degenerate_faces > 0 || inv.nan_verts > 0) {
          throw new Error(
            `Invariant violation on ${speciesId}/${partName}: WT=${inv.watertight} NM=${inv.non_manifold_edges} degen=${inv.degenerate_faces} nan=${inv.nan_verts}`,
          );
        }
      }
      const glbBytes = session.exportSceneBytes('glb');
      parsedParts = parseGlbMeshes(glbBytes);
    } finally {
      session.free();
    }

    // Ground land species cleanly onto Y = 0
    let yShift = 0;
    if (LAND_SPECIES.has(speciesId)) {
      let minY = Infinity;
      for (const part of parsedParts) {
        for (let i = 1; i < part.positions.length; i += 3) {
          if (part.positions[i] < minY) minY = part.positions[i];
        }
      }
      if (Number.isFinite(minY) && Math.abs(minY) > 1e-4) {
        yShift = -minY;
        for (const part of parsedParts) {
          for (let i = 1; i < part.positions.length; i += 3) {
            part.positions[i] += yShift;
          }
        }
      }
    }

    const encodedParts = [];
    let totalVerts = 0;
    let totalTris = 0;
    for (const part of parsedParts) {
      const vCount = part.positions.length / 3;
      if (vCount >= 65535) {
        throw new Error(`[${speciesId}/${part.name}] Vertex count ${vCount} exceeds Uint16 index limit (65534).`);
      }
      const posI16 = quantizePositionsI16(part.positions, speciesId, part.name);
      const idxU16 = Uint16Array.from(part.indices);
      totalVerts += vCount;
      totalTris += idxU16.length / 3;
      encodedParts.push({
        name: part.name,
        bone: part.bone,
        slot: part.slot,
        tag: part.tag,
        vertexCount: vCount,
        triCount: idxU16.length / 3,
        posI16B64: toBase64(posI16),
        indicesU16B64: toBase64(idxU16),
      });
    }

    compiledDinos[speciesId] = {
      species: speciesId,
      yShift: Number(yShift.toFixed(5)),
      parts: encodedParts,
    };

    dinoPresets[speciesId] = {
      id: speciesId,
      label: SPECIES_LABELS[speciesId],
      code: source,
      params: DINO_SLIDERS,
    };

    console.log(
      `Compiled ${speciesId.padEnd(16)} parts=${encodedParts.length} verts=${totalVerts} tris=${totalTris} yShift=${yShift.toFixed(4)}m`,
    );
  }

  // Write lib/dino/model/scultaDinoData.ts
  const dataTs = `// AUTO-GENERATED by scripts/compile-sculta-dinos.mjs — DO NOT EDIT MANUALLY
import type { SpeciesId } from '../types';
import type { ScultaBoneTarget, ScultaFeatureTag, ScultaMaterialSlot } from './scultaGlbParser';

export const SCULTA_DINO_POS_SCALE = ${POS_SCALE};

export interface ScultaCompiledPartData {
  name: string;
  bone: ScultaBoneTarget;
  slot: ScultaMaterialSlot;
  tag: ScultaFeatureTag;
  vertexCount: number;
  triCount: number;
  posI16B64: string;
  indicesU16B64: string;
}

export interface ScultaCompiledSpeciesData {
  species: SpeciesId;
  yShift: number;
  parts: ScultaCompiledPartData[];
}

export const SCULTA_DINO_DATA: Record<SpeciesId, ScultaCompiledSpeciesData> = ${JSON.stringify(compiledDinos, null, 2)} as Record<SpeciesId, ScultaCompiledSpeciesData>;
`;
  fs.writeFileSync(OUT_DATA_TS, dataTs, 'utf8');
  console.log(`Wrote ${path.relative(ROOT, OUT_DATA_TS)} (${(dataTs.length / 1024).toFixed(1)} KB)`);

  // Write lib/dino/studio/scultaPresets.ts
  const accessoryPresets = ACCESSORY_SPECS.map((spec) => {
    const filePath = path.join(ACCESSORIES_DIR, `${spec.id}.sculta`);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Missing accessory script: ${filePath}`);
    }
    return {
      ...spec,
      code: fs.readFileSync(filePath, 'utf8'),
    };
  });

  const presetsTs = `// AUTO-GENERATED by scripts/compile-sculta-dinos.mjs — DO NOT EDIT MANUALLY
// Bundles parametric Sculta-Pipe sources from assets/sculta/ for runtime WASM editing

import type { SpeciesId } from '../types';

export type ScultaAccessoryPivot = 'headPivot' | 'bodyPivot' | 'tailTipPivot';

export interface ScultaParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface ScultaDinoPreset {
  id: SpeciesId;
  label: string;
  code: string;
  params: ScultaParamSpec[];
}

export interface ScultaAccessoryMountTransform {
  pos: [number, number, number];
  rotDeg: [number, number, number];
  scale: number;
}

export interface ScultaAccessoryPreset {
  id: string;
  label: string;
  description: string;
  defaultPivot: ScultaAccessoryPivot;
  defaultTransform: ScultaAccessoryMountTransform;
  code: string;
  params: ScultaParamSpec[];
}

export const SCULTA_DINO_PRESETS: Record<SpeciesId, ScultaDinoPreset> = ${JSON.stringify(dinoPresets, null, 2)} as Record<SpeciesId, ScultaDinoPreset>;

export const SCULTA_ACCESSORY_PRESETS: ScultaAccessoryPreset[] = ${JSON.stringify(accessoryPresets, null, 2)};
`;
  fs.writeFileSync(OUT_PRESETS_TS, presetsTs, 'utf8');
  console.log(`Wrote ${path.relative(ROOT, OUT_PRESETS_TS)} (${(presetsTs.length / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
