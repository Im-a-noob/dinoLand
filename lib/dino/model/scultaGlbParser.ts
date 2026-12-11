import * as THREE from 'three';

export type ScultaBoneTarget =
  | 'body'
  | 'head'
  | 'jaw'
  | 'neck'
  | 'tail'
  | 'wing'
  | 'leg'
  | 'arm';
export type ScultaMaterialSlot = 'skin' | 'bone' | 'membrane' | 'eye' | 'mouth';
export type ScultaFeatureTag =
  | 'hull'
  | 'cranium'
  | 'mandible'
  | 'horn'
  | 'frill'
  | 'crest'
  | 'sail'
  | 'plates'
  | 'armor'
  | 'club'
  | 'claws'
  | 'teeth'
  | 'beak'
  | 'patagium'
  | 'fluke'
  | 'eye'
  | 'mouth'
  | 'generic';

export interface ScultaPbrMaterial {
  name: string;
  color: [number, number, number, number];
  metallic: number;
  roughness: number;
  emissive: [number, number, number];
  emissiveIntensity: number;
}

export interface ScultaParsedPart {
  name: string;
  bone: ScultaBoneTarget;
  slot: ScultaMaterialSlot;
  tag: ScultaFeatureTag;
  positions: Float32Array;
  normals: Float32Array | null;
  indices: Uint32Array;
  material?: ScultaPbrMaterial;
}

interface GltfAccessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
}

interface GltfBufferView {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface GltfPrimitive {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
}

interface GltfMesh {
  name?: string;
  primitives: GltfPrimitive[];
}

interface GltfNode {
  name?: string;
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: [number, number, number];
  rotation?: [number, number, number, number];
  scale?: [number, number, number];
}

interface GltfMaterial {
  name?: string;
  pbrMetallicRoughness?: {
    baseColorFactor?: [number, number, number, number];
    metallicFactor?: number;
    roughnessFactor?: number;
  };
  emissiveFactor?: [number, number, number];
  extensions?: {
    KHR_materials_emissive_strength?: {
      emissiveStrength?: number;
    };
  };
}

interface GltfJson {
  scenes?: Array<{ nodes?: number[] }>;
  scene?: number;
  nodes?: GltfNode[];
  meshes?: GltfMesh[];
  accessors?: GltfAccessor[];
  bufferViews?: GltfBufferView[];
  materials?: GltfMaterial[];
}

function classifyScultaPartName(rawName: string): {
  bone: ScultaBoneTarget;
  slot: ScultaMaterialSlot;
  tag: ScultaFeatureTag;
} {
  const lower = rawName.toLowerCase();
  const segments = lower.split('__');

  let bone: ScultaBoneTarget = 'body';
  if (segments[0] === 'jaw' || lower.startsWith('jaw_')) bone = 'jaw';
  else if (segments[0] === 'head' || lower.startsWith('head_')) bone = 'head';
  else if (segments[0] === 'neck' || lower.startsWith('neck_')) bone = 'neck';
  else if (segments[0] === 'tail' || lower.startsWith('tail_')) bone = 'tail';
  else if (segments[0] === 'wing' || lower.startsWith('wing_')) bone = 'wing';
  else if (segments[0] === 'leg' || lower.startsWith('leg_')) bone = 'leg';
  else if (segments[0] === 'arm' || lower.startsWith('arm_')) bone = 'arm';

  let slot: ScultaMaterialSlot = 'skin';
  const slotSeg = segments[1] ?? '';
  if (slotSeg === 'bone' || lower.includes('__bone__')) slot = 'bone';
  else if (slotSeg === 'membrane' || lower.includes('__membrane__')) slot = 'membrane';
  else if (slotSeg === 'eye' || lower.includes('__eye__')) slot = 'eye';
  else if (slotSeg === 'mouth' || lower.includes('__mouth__')) slot = 'mouth';

  let tag: ScultaFeatureTag = 'generic';
  const partSeg = segments.slice(2).join('_') || lower;
  if (partSeg.includes('hull')) tag = 'hull';
  else if (partSeg.includes('cranium') || partSeg.includes('skull')) tag = 'cranium';
  else if (partSeg.includes('mandible') || partSeg.includes('jaw')) tag = 'mandible';
  else if (partSeg.includes('frill')) tag = 'frill';
  else if (partSeg.includes('sail')) tag = 'sail';
  else if (partSeg.includes('plate')) tag = 'plates';
  else if (partSeg.includes('club')) tag = 'club';
  else if (partSeg.includes('armor') || partSeg.includes('carapace')) tag = 'armor';
  else if (partSeg.includes('claw') || partSeg.includes('talon')) tag = 'claws';
  else if (partSeg.includes('horn') || partSeg.includes('spike')) tag = 'horn';
  else if (partSeg.includes('crest')) tag = 'crest';
  else if (partSeg.includes('teeth') || partSeg.includes('tooth')) tag = 'teeth';
  else if (partSeg.includes('beak')) tag = 'beak';
  else if (partSeg.includes('patagium') || partSeg.includes('wing')) tag = 'patagium';
  else if (partSeg.includes('fluke')) tag = 'fluke';
  else if (partSeg.includes('eye') || slot === 'eye') tag = 'eye';
  else if (partSeg.includes('palate') || partSeg.includes('tongue') || slot === 'mouth') {
    tag = 'mouth';
  }

  return { bone, slot, tag };
}

function readNodeLocalMatrix(node: GltfNode): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  if (node.matrix && node.matrix.length === 16) {
    m.fromArray(node.matrix);
    return m;
  }
  const pos = node.translation
    ? new THREE.Vector3(node.translation[0], node.translation[1], node.translation[2])
    : new THREE.Vector3();
  const quat = node.rotation
    ? new THREE.Quaternion(
        node.rotation[0],
        node.rotation[1],
        node.rotation[2],
        node.rotation[3],
      )
    : new THREE.Quaternion();
  const scl = node.scale
    ? new THREE.Vector3(node.scale[0], node.scale[1], node.scale[2])
    : new THREE.Vector3(1, 1, 1);
  m.compose(pos, quat, scl);
  return m;
}

function readVec3Accessor(
  json: GltfJson,
  binView: DataView,
  accessorIdx: number,
): Float32Array {
  const acc = json.accessors?.[accessorIdx];
  if (!acc || acc.bufferView == null) return new Float32Array(0);
  const bv = json.bufferViews?.[acc.bufferView];
  if (!bv) return new Float32Array(0);
  const baseOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : 12;
  const out = new Float32Array(acc.count * 3);
  for (let i = 0; i < acc.count; i++) {
    const off = baseOffset + i * stride;
    out[i * 3] = binView.getFloat32(off, true);
    out[i * 3 + 1] = binView.getFloat32(off + 4, true);
    out[i * 3 + 2] = binView.getFloat32(off + 8, true);
  }
  return out;
}

function readIndicesAccessor(
  json: GltfJson,
  binView: DataView,
  accessorIdx: number | undefined,
  vertCount: number,
): Uint32Array {
  if (accessorIdx == null) {
    const seq = new Uint32Array(vertCount);
    for (let i = 0; i < vertCount; i++) seq[i] = i;
    return seq;
  }
  const acc = json.accessors?.[accessorIdx];
  if (!acc || acc.bufferView == null) return new Uint32Array(0);
  const bv = json.bufferViews?.[acc.bufferView];
  if (!bv) return new Uint32Array(0);
  const baseOffset = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const out = new Uint32Array(acc.count);

  if (acc.componentType === 5123) {
    const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : 2;
    for (let i = 0; i < acc.count; i++) {
      out[i] = binView.getUint16(baseOffset + i * stride, true);
    }
  } else if (acc.componentType === 5125) {
    const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : 4;
    for (let i = 0; i < acc.count; i++) {
      out[i] = binView.getUint32(baseOffset + i * stride, true);
    }
  } else if (acc.componentType === 5121) {
    const stride = bv.byteStride && bv.byteStride > 0 ? bv.byteStride : 1;
    for (let i = 0; i < acc.count; i++) {
      out[i] = binView.getUint8(baseOffset + i * stride);
    }
  }
  return out;
}

/**
 * Pure zero-DOM glTF 2.0 binary (.glb) parser for Sculta multi-part scene exports.
 */
export function parseScultaGlb(bytes: Uint8Array): ScultaParsedPart[] {
  if (bytes.byteLength < 20) {
    throw new Error('Invalid GLB: buffer too small');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) {
    throw new Error('Invalid GLB: missing glTF magic header');
  }

  let offset = 12;
  let json: GltfJson | null = null;
  let binView: DataView | null = null;

  while (offset + 8 <= bytes.byteLength) {
    const chunkLen = view.getUint32(offset, true);
    const chunkType = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    const dataEnd = Math.min(bytes.byteLength, dataStart + chunkLen);
    if (chunkType === 0x4e4f534a) {
      const jsonStr = new TextDecoder('utf-8').decode(
        bytes.subarray(dataStart, dataEnd),
      );
      json = JSON.parse(jsonStr) as GltfJson;
    } else if (chunkType === 0x004e4942) {
      binView = new DataView(
        bytes.buffer,
        bytes.byteOffset + dataStart,
        dataEnd - dataStart,
      );
    }
    offset = dataStart + chunkLen;
  }

  if (!json || !binView) {
    throw new Error('Invalid GLB: missing JSON or BIN chunk');
  }

  const parts: ScultaParsedPart[] = [];
  const nodes = json.nodes ?? [];
  const meshes = json.meshes ?? [];
  const materials = json.materials ?? [];

  const rootSceneIdx = json.scene ?? 0;
  const rootNodes =
    json.scenes?.[rootSceneIdx]?.nodes ??
    (nodes.length > 0 ? nodes.map((_, idx) => idx) : []);

  const normalMat = new THREE.Matrix3();
  const tmpPos = new THREE.Vector3();
  const tmpNrm = new THREE.Vector3();

  const visitNode = (nodeIdx: number, parentWorld: THREE.Matrix4) => {
    const node = nodes[nodeIdx];
    if (!node) return;
    const localMat = readNodeLocalMatrix(node);
    const worldMat = parentWorld.clone().multiply(localMat);

    if (node.mesh != null) {
      const mesh = meshes[node.mesh];
      if (mesh) {
        const partName = node.name || mesh.name || `part_${parts.length}`;
        const meta = classifyScultaPartName(partName);
        normalMat.getNormalMatrix(worldMat);

        mesh.primitives.forEach((prim, pIdx) => {
          const posAcc = prim.attributes.POSITION;
          if (posAcc == null) return;
          const rawPos = readVec3Accessor(json!, binView!, posAcc);
          const vertCount = Math.floor(rawPos.length / 3);
          const positions = new Float32Array(rawPos.length);
          for (let i = 0; i < vertCount; i++) {
            tmpPos.set(rawPos[i * 3], rawPos[i * 3 + 1], rawPos[i * 3 + 2]);
            tmpPos.applyMatrix4(worldMat);
            positions[i * 3] = tmpPos.x;
            positions[i * 3 + 1] = tmpPos.y;
            positions[i * 3 + 2] = tmpPos.z;
          }

          let normals: Float32Array | null = null;
          if (prim.attributes.NORMAL != null) {
            const rawNrm = readVec3Accessor(json!, binView!, prim.attributes.NORMAL);
            if (rawNrm.length === rawPos.length) {
              normals = new Float32Array(rawNrm.length);
              for (let i = 0; i < vertCount; i++) {
                tmpNrm.set(rawNrm[i * 3], rawNrm[i * 3 + 1], rawNrm[i * 3 + 2]);
                tmpNrm.applyMatrix3(normalMat).normalize();
                normals[i * 3] = tmpNrm.x;
                normals[i * 3 + 1] = tmpNrm.y;
                normals[i * 3 + 2] = tmpNrm.z;
              }
            }
          }

          const indices = readIndicesAccessor(json!, binView!, prim.indices, vertCount);

          let material: ScultaPbrMaterial | undefined;
          if (prim.material != null && materials[prim.material]) {
            const m = materials[prim.material];
            const bc = m.pbrMetallicRoughness?.baseColorFactor ?? [0.75, 0.78, 0.82, 1];
            const ef = m.emissiveFactor ?? [0, 0, 0];
            const es =
              m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
            material = {
              name: m.name ?? `mat_${prim.material}`,
              color: [bc[0], bc[1], bc[2], bc[3] ?? 1],
              metallic: m.pbrMetallicRoughness?.metallicFactor ?? 0,
              roughness: m.pbrMetallicRoughness?.roughnessFactor ?? 0.5,
              emissive: [ef[0], ef[1], ef[2]],
              emissiveIntensity: es,
            };
          }

          parts.push({
            name: mesh.primitives.length > 1 ? `${partName}_${pIdx}` : partName,
            bone: meta.bone,
            slot: meta.slot,
            tag: meta.tag,
            positions,
            normals,
            indices,
            material,
          });
        });
      }
    }

    if (node.children) {
      for (const childIdx of node.children) {
        visitNode(childIdx, worldMat);
      }
    }
  };

  const identity = new THREE.Matrix4();
  for (const rIdx of rootNodes) {
    visitNode(rIdx, identity);
  }

  return parts;
}

/**
 * Converts parsed Sculta CAD parts into a shadow-casting Three.js Group with PBR materials.
 */
export function buildScultaAccessoryThreeGroup(
  parts: ScultaParsedPart[],
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'sculta_cad_accessory';
  group.userData.isScultaAccessory = true;

  for (const part of parts) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(part.positions, 3));
    if (part.normals) {
      geo.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3));
    } else {
      geo.computeVertexNormals();
    }
    geo.setIndex(new THREE.BufferAttribute(part.indices, 1));
    geo.computeBoundingSphere();

    const m = part.material;
    const baseColor = new THREE.Color(
      m?.color[0] ?? 0.65,
      m?.color[1] ?? 0.68,
      m?.color[2] ?? 0.72,
    );
    const emissiveColor = new THREE.Color(
      m?.emissive[0] ?? 0,
      m?.emissive[1] ?? 0,
      m?.emissive[2] ?? 0,
    );
    const alpha = m?.color[3] ?? 1;

    const mat = new THREE.MeshStandardMaterial({
      name: m?.name ?? part.name,
      color: baseColor,
      metalness: m?.metallic ?? 0.25,
      roughness: m?.roughness ?? 0.45,
      emissive: emissiveColor,
      emissiveIntensity: m?.emissiveIntensity ?? 1,
      transparent: alpha < 0.99,
      opacity: alpha,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = part.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  return group;
}

export function disposeScultaAccessoryThreeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) {
        mesh.material.forEach((m) => m.dispose());
      } else {
        mesh.material?.dispose();
      }
    }
  });
}
