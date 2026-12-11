import * as THREE from 'three';
import { createPrimalShrineMesh } from '../diabloWorld';
import { createEggMesh, createNestGroup } from '../model/propModels';
import {
  createColumnarBasaltMonolithGeometry,
  createGeologicalRockVariants,
} from '../terrain/rockSculptor';
import {
  createBarkOrTimberPbrMaps,
  createCleavedBoulderGeometry,
  createGnarledTubeGeometry,
  createPrehistoricStonePbrMaps,
} from './prehistoricToolkit';
import {
  InspectorCameraPreset,
  InspectorLayer,
  InspectorTarget,
  SplineControlPoint,
  TargetInstance,
} from './types';

function disposeObjectSubtree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.geometry) geos.add(m.geometry);
    if (m.material) {
      if (Array.isArray(m.material)) m.material.forEach((mt) => mats.add(mt));
      else mats.add(m.material);
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((mt) => mt.dispose());
}

function buildLayerList(group: THREE.Group): InspectorLayer[] {
  return group.children
    .filter((c) => c instanceof THREE.Group || c instanceof THREE.Mesh)
    .map((child, idx) => {
      let triangles = 0;
      let vertices = 0;
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.geometry) {
          const pos = m.geometry.attributes.position;
          if (pos) vertices += pos.count;
          if (m.geometry.index) triangles += m.geometry.index.count / 3;
          else if (pos) triangles += pos.count / 3;
        }
      });
      return {
        id: child.name || `layer_${idx}`,
        name: child.name || `Part ${idx + 1}`,
        visible: child.visible,
        triangles: Math.round(triangles),
        vertices,
      };
    });
}

function makeStandardPresets(
  height: number,
  radius: number,
): InspectorCameraPreset[] {
  const cy = Math.max(0.4, height * 0.48);
  const d = Math.max(2.6, radius * 2.4);
  return [
    {
      id: 'overview',
      name: 'Hero 3/4',
      position: new THREE.Vector3(d * 0.85, cy + d * 0.42, d * 0.92),
      target: new THREE.Vector3(0, cy, 0),
    },
    {
      id: 'front',
      name: 'Front',
      position: new THREE.Vector3(0, cy + 0.15, d * 1.15),
      target: new THREE.Vector3(0, cy, 0),
    },
    {
      id: 'side',
      name: 'Side',
      position: new THREE.Vector3(d * 1.15, cy + 0.15, 0),
      target: new THREE.Vector3(0, cy, 0),
    },
    {
      id: 'top',
      name: 'Top',
      position: new THREE.Vector3(0.01, cy + d * 1.3, 0.01),
      target: new THREE.Vector3(0, cy, 0),
    },
  ];
}

function createPrehistoricFernTarget(
  variant: string,
  maxAnisotropy: number,
  castShadow: boolean,
): TargetInstance {
  const group = new THREE.Group();
  group.name = 'prehistoric_fern_cluster';

  const isGiant = variant === 'giant_tree_fern';
  let trunkHeight = isGiant ? 2.6 : 1.15;
  let canopySpread = isGiant ? 1.55 : 1.1;
  let frondArc = 0.72;

  const barkPbr = createBarkOrTimberPbrMaps(50112, 256, maxAnisotropy, false);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkPbr.map,
    roughnessMap: barkPbr.roughnessMap,
    normalMap: barkPbr.normalMap,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.9,
    metalness: 0.02,
    vertexColors: true,
  });

  const frondMat = new THREE.MeshPhysicalMaterial({
    color: isGiant ? '#3f7634' : '#4a853c',
    roughness: 0.56,
    metalness: 0.02,
    sheen: 0.45,
    sheenColor: new THREE.Color('#97d66b'),
    sheenRoughness: 0.62,
    side: THREE.DoubleSide,
  });

  const trunkGroup = new THREE.Group();
  trunkGroup.name = 'fern_fibrous_trunk';
  const crownGroup = new THREE.Group();
  crownGroup.name = 'fern_frond_crown';
  const fronds: THREE.Mesh[] = [];

  const buildGeometry = () => {
    while (trunkGroup.children.length > 0) {
      const c = trunkGroup.children.pop()!;
      disposeObjectSubtree(c);
    }
    while (crownGroup.children.length > 0) {
      const c = crownGroup.children.pop()!;
      disposeObjectSubtree(c);
    }
    fronds.length = 0;

    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.06, trunkHeight * 0.35, 0.04),
      new THREE.Vector3(-0.04, trunkHeight * 0.72, 0.06),
      new THREE.Vector3(0, trunkHeight, 0),
    ]);
    const trunkGeo = createGnarledTubeGeometry(
      trunkCurve,
      18,
      isGiant ? 0.24 : 0.16,
      isGiant ? 0.14 : 0.1,
      10,
      921,
      0.018,
      16.0,
      false,
    );
    const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
    trunkMesh.castShadow = castShadow;
    trunkMesh.receiveShadow = true;
    trunkGroup.add(trunkMesh);

    const tiers = isGiant ? 2 : 1;
    const frondCount = isGiant ? 12 : 9;
    for (let tier = 0; tier < tiers; tier++) {
      const count = tier === 0 ? frondCount : Math.max(6, frondCount - 4);
      const scaleMul = tier === 0 ? 1.0 : 0.68;
      const baseLift = tier === 0 ? 0.0 : 0.14;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + tier * 0.4;
        const len = canopySpread * scaleMul;
        const w = 0.34 * scaleMul;
        const segs = 10;
        const pos: number[] = [];
        const uvs: number[] = [];
        const idx: number[] = [];
        for (let s = 0; s <= segs; s++) {
          const t = s / segs;
          const dist = t * len;
          const archY =
            Math.sin(t * Math.PI * 0.75) * (0.45 * frondArc) -
            t * t * (0.62 * frondArc) +
            baseLift;
          const halfW = w * Math.sin(Math.pow(t, 0.65) * Math.PI) * (1 - t * 0.25);
          pos.push(-halfW, archY, dist);
          pos.push(0, archY + 0.04 * (1 - t), dist);
          pos.push(halfW, archY, dist);
          uvs.push(0, t, 0.5, t, 1, t);
        }
        for (let s = 0; s < segs; s++) {
          const r0 = s * 3;
          const r1 = (s + 1) * 3;
          idx.push(r0, r1, r1 + 1, r0, r1 + 1, r0 + 1);
          idx.push(r0 + 1, r1 + 1, r1 + 2, r0 + 1, r1 + 2, r0 + 2);
        }
        const fg = new THREE.BufferGeometry();
        fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        fg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        fg.setIndex(idx);
        fg.computeVertexNormals();
        const fm = new THREE.Mesh(fg, frondMat);
        fm.name = `fern_frond_${tier}_${i}`;
        fm.position.set(0, trunkHeight - 0.05, 0);
        fm.rotation.y = ang;
        fm.userData.baseAngle = ang;
        fm.castShadow = castShadow;
        fm.receiveShadow = true;
        crownGroup.add(fm);
        fronds.push(fm);
      }
    }
  };

  buildGeometry();
  group.add(trunkGroup, crownGroup);

  const controlPoints: SplineControlPoint[] = [
    {
      id: 'height_1',
      name: 'Trunk Height (m)',
      category: 'height',
      t: 0.35,
      value: trunkHeight,
      min: 0.7,
      max: 3.6,
      step: 0.05,
      worldPos: new THREE.Vector3(0, trunkHeight * 0.6, 0),
    },
    {
      id: 'width_2',
      name: 'Canopy Spread (m)',
      category: 'width',
      t: 0.7,
      value: canopySpread,
      min: 0.7,
      max: 2.3,
      step: 0.05,
      worldPos: new THREE.Vector3(canopySpread * 0.75, trunkHeight, 0),
    },
    {
      id: 'camber_3',
      name: 'Frond Droop Arch',
      category: 'camber',
      t: 0.9,
      value: frondArc,
      min: 0.25,
      max: 1.35,
      step: 0.05,
      worldPos: new THREE.Vector3(0, trunkHeight + 0.25, canopySpread * 0.6),
    },
  ];

  const layers = buildLayerList(group);

  return {
    targetId: 'prehistoric_fern_cluster',
    variant,
    group,
    cameraPresets: makeStandardPresets(trunkHeight + 0.8, canopySpread + 0.5),
    layers,
    setLayerVisible: (layerId, visible) => {
      const target = group.children.find((c) => c.name === layerId);
      if (target) target.visible = visible;
    },
    controlPoints,
    updateControlPoint: (pointId, val) => {
      if (pointId === 'height_1') trunkHeight = val;
      else if (pointId === 'width_2') canopySpread = val;
      else if (pointId === 'camber_3') frondArc = val;
      else return false;
      buildGeometry();
      controlPoints[0].value = trunkHeight;
      controlPoints[0].worldPos.set(0, trunkHeight * 0.6, 0);
      controlPoints[1].value = canopySpread;
      controlPoints[1].worldPos.set(canopySpread * 0.75, trunkHeight, 0);
      controlPoints[2].value = frondArc;
      controlPoints[2].worldPos.set(0, trunkHeight + 0.25, canopySpread * 0.6);
      return true;
    },
    update: (elapsedTime) => {
      for (let i = 0; i < fronds.length; i++) {
        const f = fronds[i];
        f.rotation.x = Math.sin(elapsedTime * 1.45 + i * 0.7) * 0.045;
      }
    },
    dispose: () => {
      disposeObjectSubtree(group);
    },
  };
}

function createBasaltMonolithTarget(
  variant: string,
  maxAnisotropy: number,
  castShadow: boolean,
): TargetInstance {
  const group = new THREE.Group();
  group.name = 'basalt_monolith_formation';

  const isCluster = variant === 'volcanic_cluster';
  let spireScale = isCluster ? 1.15 : 1.0;
  let boulderSpread = isCluster ? 1.2 : 0.9;

  const stonePbr = createPrehistoricStonePbrMaps(77401, 256, maxAnisotropy, 0.36);
  const basaltMat = new THREE.MeshStandardMaterial({
    map: stonePbr.map,
    roughnessMap: stonePbr.roughnessMap,
    normalMap: stonePbr.normalMap,
    normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.86,
    metalness: 0.08,
    vertexColors: true,
  });

  const spireGroup = new THREE.Group();
  spireGroup.name = 'columnar_basalt_spire';
  const boulderGroup = new THREE.Group();
  boulderGroup.name = 'cleaved_flank_boulders';

  const buildFormation = () => {
    while (spireGroup.children.length > 0) {
      disposeObjectSubtree(spireGroup.children.pop()!);
    }
    while (boulderGroup.children.length > 0) {
      disposeObjectSubtree(boulderGroup.children.pop()!);
    }

    const monoGeo = createColumnarBasaltMonolithGeometry();
    const monoMesh = new THREE.Mesh(monoGeo, basaltMat);
    monoMesh.scale.setScalar(spireScale);
    monoMesh.castShadow = castShadow;
    monoMesh.receiveShadow = true;
    spireGroup.add(monoMesh);

    const rockVariants = createGeologicalRockVariants();
    const rockCount = isCluster ? 5 : 3;
    for (let i = 0; i < rockCount; i++) {
      const ang = (i / rockCount) * Math.PI * 2 + 0.35;
      const g =
        i % 2 === 0
          ? rockVariants[i % rockVariants.length].clone()
          : createCleavedBoulderGeometry(0.55, 0.42, 0.5, 4100 + i * 73, 0.22);
      const rMesh = new THREE.Mesh(g, basaltMat);
      rMesh.position.set(
        Math.cos(ang) * boulderSpread,
        0,
        Math.sin(ang) * boulderSpread,
      );
      rMesh.rotation.y = ang;
      rMesh.scale.setScalar(0.85 + (i % 3) * 0.22);
      rMesh.castShadow = castShadow;
      rMesh.receiveShadow = true;
      boulderGroup.add(rMesh);
    }
    rockVariants.forEach((rg) => rg.dispose());
  };

  buildFormation();
  group.add(spireGroup, boulderGroup);

  const controlPoints: SplineControlPoint[] = [
    {
      id: 'height_1',
      name: 'Spire Scale',
      category: 'height',
      t: 0.5,
      value: spireScale,
      min: 0.65,
      max: 1.75,
      step: 0.05,
      worldPos: new THREE.Vector3(0, 2.2 * spireScale, 0),
    },
    {
      id: 'width_2',
      name: 'Boulder Spread (m)',
      category: 'width',
      t: 0.8,
      value: boulderSpread,
      min: 0.55,
      max: 1.9,
      step: 0.05,
      worldPos: new THREE.Vector3(boulderSpread, 0.4, 0),
    },
  ];

  return {
    targetId: 'basalt_monolith',
    variant,
    group,
    cameraPresets: makeStandardPresets(3.2 * spireScale, 2.1),
    layers: buildLayerList(group),
    setLayerVisible: (layerId, visible) => {
      const target = group.children.find((c) => c.name === layerId);
      if (target) target.visible = visible;
    },
    controlPoints,
    updateControlPoint: (pointId, val) => {
      if (pointId === 'height_1') spireScale = val;
      else if (pointId === 'width_2') boulderSpread = val;
      else return false;
      buildFormation();
      controlPoints[0].value = spireScale;
      controlPoints[0].worldPos.set(0, 2.2 * spireScale, 0);
      controlPoints[1].value = boulderSpread;
      controlPoints[1].worldPos.set(boulderSpread, 0.4, 0);
      return true;
    },
    dispose: () => {
      disposeObjectSubtree(group);
    },
  };
}

function createDinoNestEggsTarget(
  variant: string,
  maxAnisotropy: number,
  castShadow: boolean,
): TargetInstance {
  const group = new THREE.Group();
  group.name = 'dino_nest_eggs_assembly';

  const accentMap: Record<string, string> = {
    jungle_clutch: '#84cc16',
    volcanic_clutch: '#ef4444',
    coastal_clutch: '#38bdf8',
  };
  const accentHex = accentMap[variant] ?? '#84cc16';

  const nestGroup = createNestGroup(castShadow, maxAnisotropy);
  nestGroup.name = 'rookery_nest_ring';
  group.add(nestGroup);

  const eggsGroup = new THREE.Group();
  eggsGroup.name = 'calcified_egg_clutch';
  const eggOffsets: Array<[number, number, number, number, number]> = [
    [0.0, 0.08, 0.08, 0.62, 0.1],
    [-0.36, 0.07, -0.22, 0.56, -0.18],
    [0.38, 0.07, -0.18, 0.58, 0.16],
  ];
  eggOffsets.forEach(([ex, ey, ez, s, tilt], idx) => {
    const egg = createEggMesh(accentHex, castShadow, maxAnisotropy);
    egg.name = `dino_egg_${idx}`;
    egg.position.set(ex, ey, ez);
    egg.scale.setScalar(s);
    egg.rotation.set(tilt, idx * 1.1, tilt * 0.7);
    eggsGroup.add(egg);
  });
  group.add(eggsGroup);

  let clutchScale = 1.0;
  const controlPoints: SplineControlPoint[] = [
    {
      id: 'width_1',
      name: 'Egg Clutch Scale',
      category: 'width',
      t: 0.5,
      value: clutchScale,
      min: 0.7,
      max: 1.45,
      step: 0.05,
      worldPos: new THREE.Vector3(0, 0.65, 0),
    },
  ];

  return {
    targetId: 'dino_nest_eggs',
    variant,
    group,
    cameraPresets: makeStandardPresets(1.2, 1.9),
    layers: buildLayerList(group),
    setLayerVisible: (layerId, visible) => {
      const target = group.children.find((c) => c.name === layerId);
      if (target) target.visible = visible;
    },
    controlPoints,
    updateControlPoint: (pointId, val) => {
      if (pointId !== 'width_1') return false;
      clutchScale = val;
      eggsGroup.scale.setScalar(clutchScale);
      controlPoints[0].value = clutchScale;
      return true;
    },
    dispose: () => {
      disposeObjectSubtree(group);
    },
  };
}

function createPrimalShrineTarget(
  variant: string,
  _maxAnisotropy: number,
  castShadow: boolean,
): TargetInstance {
  const shrineType =
    variant === 'frenzy' || variant === 'protection' ? variant : 'conduit';
  const rig = createPrimalShrineMesh(shrineType, castShadow);
  rig.group.name = `primal_shrine_${shrineType}`;

  const controlPoints: SplineControlPoint[] = [
    {
      id: 'height_1',
      name: 'Altar Scale',
      category: 'height',
      t: 0.5,
      value: 1.0,
      min: 0.7,
      max: 1.4,
      step: 0.05,
      worldPos: new THREE.Vector3(0, 2.4, 0),
    },
  ];

  return {
    targetId: 'primal_shrine',
    variant: shrineType,
    group: rig.group,
    cameraPresets: makeStandardPresets(3.8, 2.4),
    layers: buildLayerList(rig.group),
    setLayerVisible: (layerId, visible) => {
      const target = rig.group.children.find((c) => c.name === layerId);
      if (target) target.visible = visible;
    },
    controlPoints,
    updateControlPoint: (pointId, val) => {
      if (pointId !== 'height_1') return false;
      rig.group.scale.setScalar(val);
      controlPoints[0].value = val;
      return true;
    },
    update: (elapsedTime) => {
      rig.update(elapsedTime, true);
    },
    dispose: () => {
      rig.dispose();
    },
  };
}

export const BOTANICAL_AND_LITHIC_TARGETS: InspectorTarget[] = [
  {
    id: 'prehistoric_fern_cluster',
    name: 'Cretaceous Tree Fern (FLORA)',
    category: 'Flora',
    description:
      'Prehistoric tree fern with gnarled fibrous trunk and arched pinnate fronds.',
    variants: [
      { id: 'giant_tree_fern', name: 'Giant Tree Fern', swatch: '#3f7634' },
      { id: 'understory_cycad', name: 'Understory Fern', swatch: '#4a853c' },
    ],
    canonicalScaleRange: [1.2, 4.2],
    defaultBlueprintId: 'prehistoric_fern_side',
    create: createPrehistoricFernTarget,
  },
  {
    id: 'basalt_monolith',
    name: 'Volcanic Basalt Monolith (LITHIC)',
    category: 'Lithic',
    description:
      'Columnar volcanic basalt spire surrounded by multi-plane cleaved boulders.',
    variants: [
      { id: 'ridge_spire', name: 'Ridge Spire', swatch: '#595550' },
      { id: 'volcanic_cluster', name: 'Volcanic Cluster', swatch: '#433f3b' },
    ],
    canonicalScaleRange: [1.8, 6.2],
    defaultBlueprintId: 'basalt_monolith_side',
    create: createBasaltMonolithTarget,
  },
  {
    id: 'dino_nest_eggs',
    name: 'Prehistoric Rookery Nest & Eggs',
    category: 'Architecture',
    description:
      'Braided driftwood twig nest, moss bowl, cleaved anchor stones, and calcified dino eggs.',
    variants: [
      { id: 'jungle_clutch', name: 'Jungle Clutch', swatch: '#84cc16' },
      { id: 'volcanic_clutch', name: 'Volcanic Clutch', swatch: '#ef4444' },
      { id: 'coastal_clutch', name: 'Coastal Clutch', swatch: '#38bdf8' },
    ],
    canonicalScaleRange: [1.0, 3.8],
    defaultBlueprintId: 'dino_nest_side',
    create: createDinoNestEggsTarget,
  },
  {
    id: 'primal_shrine',
    name: 'Primal Obsidian & Bronze Shrine',
    category: 'Architecture',
    description:
      'Prehistoric stepped obsidian altar with forged bronze gimbal rings and elemental crystal.',
    variants: [
      { id: 'conduit', name: 'Conduit (Lightning)', swatch: '#38bdf8' },
      { id: 'frenzy', name: 'Frenzy (Magma)', swatch: '#f97316' },
      { id: 'protection', name: 'Protection (Emerald)', swatch: '#34d399' },
    ],
    canonicalScaleRange: [2.2, 5.2],
    defaultBlueprintId: 'primal_shrine_side',
    create: createPrimalShrineTarget,
  },
];
