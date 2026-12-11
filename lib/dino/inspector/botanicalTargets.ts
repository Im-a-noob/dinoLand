import * as THREE from 'three';
import {
  InspectorCameraPreset,
  InspectorLayer,
  InspectorTarget,
  SplineControlPoint,
  TargetInstance,
} from './types';
import {
  buildHexagonalKasaRoofGeometry,
  buildSurfaceConformalVineCurve,
  createAiryCascadeBloomGeometry,
  createBarkOrTimberPbrMaps,
  createGnarledTubeGeometry,
  createGranitePbrMaps,
  createSakuteikiBoulderGeometry,
  mulberry32,
} from './wabiSabiToolkit';
import {
  createEggMesh,
  createMeatMesh,
  createNestGroup,
} from '../model/propModels';

function countLayerGeometry(obj: THREE.Object3D): {
  triangles: number;
  vertices: number;
} {
  let triangles = 0;
  let vertices = 0;
  obj.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      const pos = mesh.geometry.attributes.position;
      if (pos) vertices += pos.count;
      if (mesh.geometry.index) {
        triangles += Math.round(mesh.geometry.index.count / 3);
      } else if (pos) {
        triangles += Math.round(pos.count / 3);
      }
    }
  });
  return { triangles, vertices };
}

function disposeGroupHierarchy(group: THREE.Group): void {
  group.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.isMesh) {
      if (mesh.geometry) mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const m of mats) {
        if (m) m.dispose();
      }
    }
  });
}

/**
 * Ensures every geometry in a hierarchy has a low-frequency neutral Vertex AO
 * `color` attribute (Law 5) so materials with `vertexColors: true` render accurately.
 */
function ensureNeutralVertexAoOnGroup(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const geo = mesh.geometry;
    if (geo.attributes.color) return;
    const pos = geo.attributes.position;
    if (!pos) return;
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const norm = geo.attributes.normal;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const py = pos.getY(i);
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const spanY = Math.max(0.1, maxY - minY);
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const hT = (pos.getY(i) - minY) / spanY;
      const ny = norm ? norm.getY(i) : 0.5;
      const ao = Math.max(0.72, Math.min(1.04, 0.84 + hT * 0.14 + ny * 0.06));
      colors[i * 3] = ao;
      colors[i * 3 + 1] = ao;
      colors[i * 3 + 2] = ao * 0.99;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  });
}

// ============================================================================
// 1. ANCIENT WISTERIA & PREHISTORIC FERN ARBOR (Fujidana / WisteriaArbor)
// ============================================================================
export const wisteriaArborTarget: InspectorTarget = {
  id: 'wisteria_arbor',
  name: 'Ancient Wisteria Arbor (藤棚)',
  category: 'Flora',
  description:
    'Wabi-Sabi ancient trellis with surface-conformal climbing vines, gnarled burl trunks, radial foliage, and zero-solid-core cascading blooms.',
  variants: [
    { id: 'royal_violet', name: 'Royal Violet Cascade', swatch: '#8b5cf6' },
    { id: 'alba_white', name: 'Shiro-Noda White', swatch: '#e2e8f0' },
    { id: 'prehistoric_fern', name: 'Jurassic Epiphyte Canopy', swatch: '#4ade80' },
  ],
  canonicalScaleRange: [2.2, 3.8],
  defaultBlueprintId: 'arbor_side',
  create: (variant, maxAnisotropy, castShadow): TargetInstance => {
    const group = new THREE.Group();
    const state = {
      postHeight: 2.55,
      canopySpan: 2.8,
      vineGirth: 1.0,
      cascadeLength: 1.05,
      archCamber: 0.14,
    };

    const granitePbr = createGranitePbrMaps(88812, 256, maxAnisotropy, 0.35);
    const timberPbr = createBarkOrTimberPbrMaps(51120, 256, maxAnisotropy, true);
    const barkPbr = createBarkOrTimberPbrMaps(44109, 256, maxAnisotropy, false);

    const stoneMat = new THREE.MeshStandardMaterial({
      map: granitePbr.map,
      roughnessMap: granitePbr.roughnessMap,
      normalMap: granitePbr.normalMap,
      normalScale: new THREE.Vector2(1.6, 1.6),
      roughness: 0.9,
      metalness: 0.02,
      vertexColors: true,
      side: THREE.FrontSide,
    });

    const timberMat = new THREE.MeshStandardMaterial({
      map: timberPbr.map,
      roughnessMap: timberPbr.roughnessMap,
      normalMap: timberPbr.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.FrontSide,
    });

    const barkMat = new THREE.MeshStandardMaterial({
      map: barkPbr.map,
      roughnessMap: barkPbr.roughnessMap,
      normalMap: barkPbr.normalMap,
      normalScale: new THREE.Vector2(2.2, 2.2),
      roughness: 0.82,
      metalness: 0.03,
      vertexColors: true,
      side: THREE.FrontSide,
    });

    const foliageMat = new THREE.MeshStandardMaterial({
      color: variant === 'prehistoric_fern' ? '#2f7a3e' : '#3a7d44',
      roughness: 0.68,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const bloomMat = new THREE.MeshStandardMaterial({
      color:
        variant === 'alba_white'
          ? '#f8fafc'
          : variant === 'prehistoric_fern'
            ? '#86efac'
            : '#c4b5fd',
      roughness: 0.72,
      metalness: 0.02,
      vertexColors: variant !== 'alba_white',
      side: THREE.DoubleSide,
    });

    const stoneLayer = new THREE.Group();
    stoneLayer.name = 'foundation_stones';
    const timberLayer = new THREE.Group();
    timberLayer.name = 'cedar_trellis';
    const vineLayer = new THREE.Group();
    vineLayer.name = 'gnarled_vines';
    const foliageLayer = new THREE.Group();
    foliageLayer.name = 'canopy_foliage';
    const bloomLayer = new THREE.Group();
    bloomLayer.name = 'bloom_cascades';

    group.add(stoneLayer, timberLayer, vineLayer, foliageLayer, bloomLayer);

    const swayItems: Array<{
      mesh: THREE.Object3D;
      phase: number;
      amp: number;
    }> = [];

    const rebuild = () => {
      for (const layer of [
        stoneLayer,
        timberLayer,
        vineLayer,
        foliageLayer,
        bloomLayer,
      ]) {
        while (layer.children.length > 0) {
          const c = layer.children[layer.children.length - 1] as THREE.Mesh;
          layer.remove(c);
          if (c.geometry) c.geometry.dispose();
        }
      }
      swayItems.length = 0;

      const halfSpan = state.canopySpan * 0.42;
      const postW = 0.16;
      const postH = state.postHeight;
      const corners = [
        [-halfSpan, -halfSpan],
        [halfSpan, -halfSpan],
        [-halfSpan, halfSpan],
        [halfSpan, halfSpan],
      ];

      // 1. Granite plinth bases seated at y = 0 (Law 4)
      const plinthGeo = createSakuteikiBoulderGeometry(0.19, 0.14, 0.19, 701, 0.2);
      for (let i = 0; i < corners.length; i++) {
        const [px, pz] = corners[i];
        const plinth = new THREE.Mesh(plinthGeo.clone(), stoneMat);
        plinth.position.set(px, 0, pz);
        plinth.castShadow = castShadow;
        plinth.receiveShadow = true;
        plinth.userData.instanceId = 'foundation_stones';
        stoneLayer.add(plinth);

        // Square Chōna cedar post with root-sink into stone base
        const postGeo = new THREE.BoxGeometry(postW, postH, postW);
        postGeo.translate(0, postH * 0.5 + 0.08, 0);
        const post = new THREE.Mesh(postGeo, timberMat);
        post.position.set(px, 0, pz);
        post.castShadow = castShadow;
        post.receiveShadow = true;
        post.userData.instanceId = 'cedar_trellis';
        timberLayer.add(post);

        // Surface-conformal climbing vine (Law 2 & Section II.2: zero corner clipping)
        const rBase = 0.048 * state.vineGirth;
        const rTip = 0.022 * state.vineGirth;
        const vineCurve = buildSurfaceConformalVineCurve(
          px,
          pz,
          postW,
          0.08,
          postH + 0.06,
          1.65,
          rBase,
          rTip,
          i * 1.57,
          36,
        );
        const vineGeo = createGnarledTubeGeometry(
          vineCurve,
          36,
          rBase,
          rTip,
          10,
          1337 + i * 71,
          0.01 * state.vineGirth,
          18,
          true,
        );
        const vineMesh = new THREE.Mesh(vineGeo, barkMat);
        vineMesh.castShadow = castShadow;
        vineMesh.receiveShadow = true;
        vineMesh.userData.instanceId = 'gnarled_vines';
        vineLayer.add(vineMesh);
      }
      plinthGeo.dispose();

      // 2. Overhead arched trellis beams & purlins
      const beamSpan = state.canopySpan * 1.06;
      for (const zSide of [-halfSpan, halfSpan]) {
        const beamCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-beamSpan * 0.5, postH + 0.06, zSide),
          new THREE.Vector3(0, postH + 0.06 + state.archCamber, zSide),
          new THREE.Vector3(beamSpan * 0.5, postH + 0.06, zSide),
        ]);
        const beamGeo = new THREE.TubeGeometry(beamCurve, 20, 0.065, 8, false);
        const beam = new THREE.Mesh(beamGeo, timberMat);
        beam.castShadow = castShadow;
        beam.userData.instanceId = 'cedar_trellis';
        timberLayer.add(beam);
      }

      // Cross rafters
      const rafterCount = 7;
      for (let r = 0; r < rafterCount; r++) {
        const u = r / (rafterCount - 1) - 0.5;
        const rx = u * beamSpan * 0.92;
        const archY =
          postH + 0.14 + Math.cos(u * Math.PI) * state.archCamber;
        const rafGeo = new THREE.BoxGeometry(0.055, 0.065, beamSpan);
        const raf = new THREE.Mesh(rafGeo, timberMat);
        raf.position.set(rx, archY, 0);
        raf.castShadow = castShadow;
        raf.userData.instanceId = 'cedar_trellis';
        timberLayer.add(raf);
      }

      // 3. Radial outward foliage pads (Mature + Young Sprouts - Section II.4 & II.5)
      const rng = mulberry32(9901);
      for (let f = 0; f < 28; f++) {
        const isYoung = f >= 18;
        const angle = rng() * Math.PI * 2;
        const dist = (0.15 + rng() * 0.85) * halfSpan * 1.15;
        const fx = Math.cos(angle) * dist;
        const fz = Math.sin(angle) * dist;
        const fy =
          postH +
          0.18 +
          Math.cos((dist / (halfSpan * 1.2)) * Math.PI * 0.5) *
            state.archCamber +
          (isYoung ? 0.08 : -0.02);

        const leafW = isYoung ? 0.22 : 0.38;
        const leafL = isYoung ? 0.32 : 0.54;
        const leafGeo = new THREE.PlaneGeometry(leafW, leafL, 2, 3);
        // Pivot at petiole stem (Y = 0) and orient radially outward (Law 4 & Section II.4)
        leafGeo.translate(0, leafL * 0.5, 0);
        leafGeo.rotateX(isYoung ? Math.PI * 0.36 : Math.PI * 0.52);

        const leaf = new THREE.Mesh(leafGeo, foliageMat);
        leaf.position.set(fx, fy, fz);
        leaf.rotation.y = Math.atan2(fx, fz);
        leaf.castShadow = castShadow;
        leaf.userData.instanceId = 'canopy_foliage';
        foliageLayer.add(leaf);
      }

      // 4. Heterogeneous 3-Tier Bloom Cascades (20% Grand 1.25m, 50% Standard 0.72m, 30% Bud Spikes 0.42m)
      const cascadeCount = 26;
      for (let c = 0; c < cascadeCount; c++) {
        const roll = c / cascadeCount;
        const baseLen =
          roll < 0.2
            ? 1.24 * state.cascadeLength
            : roll < 0.7
              ? 0.72 * state.cascadeLength
              : 0.42 * state.cascadeLength;
        const tiers = roll < 0.2 ? 14 : roll < 0.7 ? 10 : 6;

        const cx = (rng() - 0.5) * beamSpan * 0.84;
        const cz = (rng() - 0.5) * beamSpan * 0.84;
        const cy = postH + 0.1 + state.archCamber * 0.6;

        const bloomGeo = createAiryCascadeBloomGeometry(
          baseLen,
          tiers,
          5,
          roll < 0.2 ? 1.1 : 0.9,
        );
        const bloomMesh = new THREE.Mesh(bloomGeo, bloomMat);
        bloomMesh.position.set(cx, cy, cz);
        bloomMesh.userData.instanceId = 'bloom_cascades';
        bloomLayer.add(bloomMesh);

        // Harmonic Compound Physics (Section IV.2): phase by spatial coords, amplitude inversely proportional to mass
        swayItems.push({
          mesh: bloomMesh,
          phase: rng() * 6.28 + cx * 0.8 + cz * 1.2,
          amp: roll < 0.2 ? 0.045 : roll < 0.7 ? 0.068 : 0.095,
        });
      }

      ensureNeutralVertexAoOnGroup(group);
    };

    rebuild();

    const controlPoints: SplineControlPoint[] = [
      {
        id: 'height_1',
        name: 'Arbor Post Height',
        category: 'height',
        t: 0.2,
        value: state.postHeight,
        min: 1.8,
        max: 3.4,
        step: 0.05,
        worldPos: new THREE.Vector3(0, state.postHeight, 0),
      },
      {
        id: 'width_2',
        name: 'Trellis Canopy Span',
        category: 'width',
        t: 0.4,
        value: state.canopySpan,
        min: 1.8,
        max: 3.8,
        step: 0.05,
        worldPos: new THREE.Vector3(state.canopySpan * 0.5, state.postHeight, 0),
      },
      {
        id: 'camber_3',
        name: 'Roof Arch Camber',
        category: 'camber',
        t: 0.5,
        value: state.archCamber,
        min: 0.0,
        max: 0.45,
        step: 0.02,
        worldPos: new THREE.Vector3(0, state.postHeight + state.archCamber + 0.15, 0),
      },
      {
        id: 'dorsal_crest_4',
        name: 'Vine Trunk Girth',
        category: 'dorsal_crest',
        t: 0.7,
        value: state.vineGirth,
        min: 0.5,
        max: 1.8,
        step: 0.05,
        worldPos: new THREE.Vector3(-state.canopySpan * 0.42, state.postHeight * 0.5, state.canopySpan * 0.42),
      },
      {
        id: 'anal_crest_5',
        name: 'Bloom Cascade Length',
        category: 'anal_crest',
        t: 0.9,
        value: state.cascadeLength,
        min: 0.45,
        max: 1.65,
        step: 0.05,
        worldPos: new THREE.Vector3(0, state.postHeight - 0.85 * state.cascadeLength, 0),
      },
    ];

    const getLayers = (): InspectorLayer[] =>
      [stoneLayer, timberLayer, vineLayer, foliageLayer, bloomLayer].map((l) => {
        const stats = countLayerGeometry(l);
        return {
          id: l.name,
          name: l.name
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
          visible: l.visible,
          triangles: stats.triangles,
          vertices: stats.vertices,
        };
      });

    const cameraPresets: InspectorCameraPreset[] = [
      {
        id: 'hero_34',
        name: 'Hero 3/4 View',
        position: new THREE.Vector3(3.6, 2.2, 3.8),
        target: new THREE.Vector3(0, 1.45, 0),
      },
      {
        id: 'canopy_topdown',
        name: 'Canopy Top-Down',
        position: new THREE.Vector3(0.05, 5.2, 0.05),
        target: new THREE.Vector3(0, 1.8, 0),
      },
      {
        id: 'base_root',
        name: 'Surface-Conformal Post & Root',
        position: new THREE.Vector3(-1.85, 0.85, 1.95),
        target: new THREE.Vector3(-1.15, 0.65, 1.15),
      },
      {
        id: 'bloom_macro',
        name: 'Zero-Solid Core Bloom Macro',
        position: new THREE.Vector3(0.95, 1.85, 1.25),
        target: new THREE.Vector3(0, 1.95, 0),
      },
    ];

    return {
      targetId: 'wisteria_arbor',
      variant,
      group,
      cameraPresets,
      get layers() {
        return getLayers();
      },
      setLayerVisible: (layerId, visible) => {
        const found = group.getObjectByName(layerId);
        if (found) found.visible = visible;
      },
      controlPoints,
      updateControlPoint: (id, value) => {
        const pt = controlPoints.find((p) => p.id === id);
        if (!pt) return false;
        pt.value = Math.max(pt.min, Math.min(pt.max, value));
        if (id === 'height_1') state.postHeight = pt.value;
        if (id === 'width_2') state.canopySpan = pt.value;
        if (id === 'camber_3') state.archCamber = pt.value;
        if (id === 'dorsal_crest_4') state.vineGirth = pt.value;
        if (id === 'anal_crest_5') state.cascadeLength = pt.value;
        rebuild();
        return true;
      },
      update: (time) => {
        for (const item of swayItems) {
          item.mesh.rotation.z =
            Math.sin(time * 1.35 + item.phase) * item.amp;
          item.mesh.rotation.x =
            Math.cos(time * 0.92 + item.phase * 1.4) * (item.amp * 0.45);
        }
      },
      dispose: () => {
        disposeGroupHierarchy(group);
      },
    };
  },
};

// ============================================================================
// 2. JAPANESE STONE LANTERN (Kasuga-dōrō & Yukimi-dōrō - Section V.2)
// ============================================================================
export const stoneLanternTarget: InspectorTarget = {
  id: 'stone_lantern',
  name: 'Sakuteiki Stone Lantern (石灯籠)',
  category: 'Architecture',
  description:
    'Carved Inada-ishi granite lantern with Sori hexagonal roof, Warabite fern scrolls, extruded Sun/Moon Hibukuro chamber, and Sugigoke moss patina.',
  variants: [
    { id: 'kasuga', name: 'Kasuga-dōrō (春日灯籠 · 1.77u)', swatch: '#d8dad4' },
    { id: 'yukimi', name: 'Yukimi-dōrō (雪見灯籠 · 1.25u)', swatch: '#cbd5e1' },
  ],
  canonicalScaleRange: [1.15, 1.9],
  defaultBlueprintId: 'lantern_side',
  create: (variant, maxAnisotropy, castShadow): TargetInstance => {
    const group = new THREE.Group();
    const isYukimi = variant === 'yukimi';

    const state = {
      totalScale: isYukimi ? 1.25 : 1.77,
      kasaEaveRadius: isYukimi ? 0.62 : 0.48,
      soriSag: 0.048,
      warabiteCurl: 1.0,
      mossPatina: 0.34,
    };

    const granitePbr = createGranitePbrMaps(88812, 256, maxAnisotropy, state.mossPatina);
    const stoneMat = new THREE.MeshStandardMaterial({
      map: granitePbr.map,
      roughnessMap: granitePbr.roughnessMap,
      normalMap: granitePbr.normalMap,
      normalScale: new THREE.Vector2(1.6, 1.6),
      roughness: 0.9,
      metalness: 0.02,
      vertexColors: true,
      side: THREE.FrontSide,
    });

    const shojiMat = new THREE.MeshStandardMaterial({
      color: '#fff3d6',
      emissive: new THREE.Color('#ff9e2c'),
      emissiveIntensity: 1.35,
      roughness: 0.45,
      metalness: 0.0,
      side: THREE.FrontSide,
    });

    const baseLayer = new THREE.Group();
    baseLayer.name = 'kiso_base_and_legs';
    const chamberLayer = new THREE.Group();
    chamberLayer.name = 'hibukuro_fire_chamber';
    const roofLayer = new THREE.Group();
    roofLayer.name = 'kasa_sori_roof';
    const finialLayer = new THREE.Group();
    finialLayer.name = 'hoju_lotus_finial';

    group.add(baseLayer, chamberLayer, roofLayer, finialLayer);

    const rebuild = () => {
      for (const layer of [baseLayer, chamberLayer, roofLayer, finialLayer]) {
        while (layer.children.length > 0) {
          const c = layer.children[layer.children.length - 1] as THREE.Mesh;
          layer.remove(c);
          if (c.geometry) c.geometry.dispose();
        }
      }

      const scaleFactor = state.totalScale / (isYukimi ? 1.25 : 1.77);

      // Local Ground Seating Koke-ishi pebbles at y = 0 (Step 2.5 & Law 4)
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + 0.35;
        const dist = isYukimi ? 0.44 : 0.34;
        const pebbleGeo = createSakuteikiBoulderGeometry(
          0.08,
          0.055,
          0.07,
          300 + i * 19,
          0.25,
        );
        const pebble = new THREE.Mesh(pebbleGeo, stoneMat);
        pebble.position.set(Math.cos(ang) * dist, 0, Math.sin(ang) * dist);
        pebble.castShadow = castShadow;
        pebble.receiveShadow = true;
        pebble.userData.instanceId = 'kiso_base_and_legs';
        baseLayer.add(pebble);
      }

      let chudaiY = 0.88 * scaleFactor;

      if (isYukimi) {
        // Yukimi-dōrō: 4 arched legs with Socket-Taper into Chūdai soffit
        chudaiY = 0.48 * scaleFactor;
        for (let l = 0; l < 4; l++) {
          const ang = (l / 4) * Math.PI * 2 + Math.PI / 4;
          const cosA = Math.cos(ang);
          const sinA = Math.sin(ang);
          const legCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(cosA * 0.38, 0.0, sinA * 0.38),
            new THREE.Vector3(cosA * 0.33, chudaiY * 0.55, sinA * 0.33),
            new THREE.Vector3(cosA * 0.18, chudaiY + 0.03, sinA * 0.18),
          ]);
          const legGeo = createGnarledTubeGeometry(
            legCurve,
            18,
            0.068,
            0.055,
            8,
            900 + l,
            0.002,
            8,
            true, // Socket-taper at top joint
          );
          const leg = new THREE.Mesh(legGeo, stoneMat);
          leg.castShadow = castShadow;
          leg.receiveShadow = true;
          leg.userData.instanceId = 'kiso_base_and_legs';
          baseLayer.add(leg);
        }
      } else {
        // Kasuga-dōrō: Hexagonal Kiso plinth + Sao shaft aligned at rotation.y = 0 (Step 2.5)
        const kisoGeo = new THREE.CylinderGeometry(0.28, 0.32, 0.16, 6);
        kisoGeo.translate(0, 0.08, 0);
        const kiso = new THREE.Mesh(kisoGeo, stoneMat);
        kiso.castShadow = castShadow;
        kiso.receiveShadow = true;
        kiso.userData.instanceId = 'kiso_base_and_legs';
        baseLayer.add(kiso);

        const saoH = chudaiY - 0.14;
        const saoGeo = new THREE.CylinderGeometry(0.13, 0.15, saoH, 6);
        saoGeo.translate(0, 0.14 + saoH * 0.5, 0);
        const sao = new THREE.Mesh(saoGeo, stoneMat);
        sao.castShadow = castShadow;
        sao.receiveShadow = true;
        sao.userData.instanceId = 'kiso_base_and_legs';
        baseLayer.add(sao);
      }

      // Chūdai (Middle Lotus Platform) aligned at rotation.y = 0
      const chudaiGeo = new THREE.CylinderGeometry(0.32, 0.23, 0.14, 6);
      chudaiGeo.translate(0, chudaiY + 0.07, 0);
      const chudai = new THREE.Mesh(chudaiGeo, stoneMat);
      chudai.castShadow = castShadow;
      chudai.receiveShadow = true;
      chudai.userData.instanceId = 'kiso_base_and_legs';
      baseLayer.add(chudai);

      // Hibukuro Fire Chamber with genuine ExtrudeGeometry Sun/Moon cutouts (Step 2.4)
      const hibukuroBaseY = chudaiY + 0.14;
      const chamberH = 0.28 * scaleFactor;
      const hexR = 0.21;

      for (let side = 0; side < 6; side++) {
        const ang = (side / 6) * Math.PI * 2;
        const panelW = hexR * 0.96;
        const shape = new THREE.Shape();
        shape.moveTo(-panelW * 0.5, 0);
        shape.lineTo(panelW * 0.5, 0);
        shape.lineTo(panelW * 0.5, chamberH);
        shape.lineTo(-panelW * 0.5, chamberH);
        shape.closePath();

        // Carve Sun circle or Crescent Moon hole
        const hole = new THREE.Path();
        hole.absarc(0, chamberH * 0.52, panelW * 0.26, 0, Math.PI * 2, true);
        shape.holes.push(hole);

        const panelGeo = new THREE.ExtrudeGeometry(shape, {
          depth: 0.032,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.005,
          bevelSegments: 2,
        });
        panelGeo.translate(0, 0, -0.016);

        const panel = new THREE.Mesh(panelGeo, stoneMat);
        const dist = hexR * Math.cos(Math.PI / 6);
        panel.position.set(
          Math.sin(ang) * dist,
          hibukuroBaseY,
          Math.cos(ang) * dist,
        );
        panel.rotation.y = ang;
        panel.castShadow = castShadow;
        panel.userData.instanceId = 'hibukuro_fire_chamber';
        chamberLayer.add(panel);
      }

      // Inner Washi Shoji glowing core
      const shojiGeo = new THREE.CylinderGeometry(
        hexR * 0.72,
        hexR * 0.72,
        chamberH * 0.92,
        6,
      );
      shojiGeo.translate(0, hibukuroBaseY + chamberH * 0.5, 0);
      const shoji = new THREE.Mesh(shojiGeo, shojiMat);
      shoji.userData.instanceId = 'hibukuro_fire_chamber';
      chamberLayer.add(shoji);

      // Kasa Hexagonal Roof with Sori curvature & outward winding order (Step 2.2)
      const roofBaseY = hibukuroBaseY + chamberH - 0.01;
      const roofH = 0.34 * scaleFactor;
      const kasaGeo = buildHexagonalKasaRoofGeometry(
        state.kasaEaveRadius,
        roofH,
        state.soriSag,
        0.028 * state.warabiteCurl,
      );
      kasaGeo.translate(0, roofBaseY, 0);
      const kasa = new THREE.Mesh(kasaGeo, stoneMat);
      kasa.castShadow = castShadow;
      kasa.receiveShadow = true;
      kasa.userData.instanceId = 'kasa_sori_roof';
      roofLayer.add(kasa);

      // 6 Continuous Kudarimune Roof Ribs & Warabite Fern Scrolls (Step 2.3)
      for (let k = 0; k < 6; k++) {
        const ang = (k / 6) * Math.PI * 2 + Math.PI / 6;
        const cosA = Math.cos(ang);
        const sinA = Math.sin(ang);
        const rEave = state.kasaEaveRadius;
        const ribCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(cosA * 0.11, roofBaseY + roofH, sinA * 0.11),
          new THREE.Vector3(
            cosA * (rEave * 0.55),
            roofBaseY + roofH * 0.44 - state.soriSag * 0.8,
            sinA * (rEave * 0.55),
          ),
          new THREE.Vector3(cosA * rEave, roofBaseY + 0.02, sinA * rEave),
          new THREE.Vector3(
            cosA * (rEave + 0.045 * state.warabiteCurl),
            roofBaseY + 0.065 * state.warabiteCurl,
            sinA * (rEave + 0.045 * state.warabiteCurl),
          ),
          new THREE.Vector3(
            cosA * (rEave + 0.015 * state.warabiteCurl),
            roofBaseY + 0.085 * state.warabiteCurl,
            sinA * (rEave + 0.015 * state.warabiteCurl),
          ),
        ]);
        const ribGeo = new THREE.TubeGeometry(ribCurve, 20, 0.018, 8, false);
        const rib = new THREE.Mesh(ribGeo, stoneMat);
        rib.castShadow = castShadow;
        rib.userData.instanceId = 'kasa_sori_roof';
        roofLayer.add(rib);
      }

      // Hōju Sacred Lotus Finial on apex
      const finialY = roofBaseY + roofH;
      const pts: THREE.Vector2[] = [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(0.11, 0.03),
        new THREE.Vector2(0.07, 0.06),
        new THREE.Vector2(0.095, 0.12),
        new THREE.Vector2(0.04, 0.19),
        new THREE.Vector2(0.004, 0.24),
      ];
      const hojuGeo = new THREE.LatheGeometry(pts, 16);
      hojuGeo.translate(0, finialY - 0.01, 0);
      const hoju = new THREE.Mesh(hojuGeo, stoneMat);
      hoju.castShadow = castShadow;
      hoju.userData.instanceId = 'hoju_lotus_finial';
      finialLayer.add(hoju);

      ensureNeutralVertexAoOnGroup(group);
    };

    rebuild();

    const controlPoints: SplineControlPoint[] = [
      {
        id: 'height_1',
        name: 'Canonical Lantern Height (u)',
        category: 'height',
        t: 0.25,
        value: state.totalScale,
        min: 0.95,
        max: 2.1,
        step: 0.02,
        worldPos: new THREE.Vector3(0, state.totalScale, 0),
      },
      {
        id: 'width_2',
        name: 'Kasa Roof Eave Radius',
        category: 'width',
        t: 0.5,
        value: state.kasaEaveRadius,
        min: 0.35,
        max: 0.85,
        step: 0.02,
        worldPos: new THREE.Vector3(state.kasaEaveRadius, state.totalScale * 0.72, 0),
      },
      {
        id: 'camber_3',
        name: 'Sori Roof Sag Curvature',
        category: 'camber',
        t: 0.65,
        value: state.soriSag,
        min: 0.01,
        max: 0.12,
        step: 0.005,
        worldPos: new THREE.Vector3(state.kasaEaveRadius * 0.55, state.totalScale * 0.78, 0),
      },
      {
        id: 'dorsal_crest_4',
        name: 'Warabite Fern Scroll Curl',
        category: 'dorsal_crest',
        t: 0.85,
        value: state.warabiteCurl,
        min: 0.4,
        max: 1.6,
        step: 0.05,
        worldPos: new THREE.Vector3(0, state.totalScale * 0.72, state.kasaEaveRadius),
      },
    ];

    const getLayers = (): InspectorLayer[] =>
      [baseLayer, chamberLayer, roofLayer, finialLayer].map((l) => {
        const stats = countLayerGeometry(l);
        return {
          id: l.name,
          name: l.name
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
          visible: l.visible,
          triangles: stats.triangles,
          vertices: stats.vertices,
        };
      });

    const cameraPresets: InspectorCameraPreset[] = [
      {
        id: 'hero_34',
        name: 'Hero 3/4 Perspective',
        position: new THREE.Vector3(1.85, 1.35, 1.95),
        target: new THREE.Vector3(0, state.totalScale * 0.52, 0),
      },
      {
        id: 'kasa_roof',
        name: 'Kasa Roof & Warabite Scrolls',
        position: new THREE.Vector3(1.15, state.totalScale * 0.95, 1.15),
        target: new THREE.Vector3(0, state.totalScale * 0.75, 0),
      },
      {
        id: 'hibukuro_chamber',
        name: 'Hibukuro Sun/Moon Cutout',
        position: new THREE.Vector3(0.05, state.totalScale * 0.62, 1.25),
        target: new THREE.Vector3(0, state.totalScale * 0.6, 0),
      },
      {
        id: 'kiso_base',
        name: 'Kiso Base & Seating Joint',
        position: new THREE.Vector3(1.25, 0.45, 1.25),
        target: new THREE.Vector3(0, 0.22, 0),
      },
    ];

    return {
      targetId: 'stone_lantern',
      variant,
      group,
      cameraPresets,
      get layers() {
        return getLayers();
      },
      setLayerVisible: (layerId, visible) => {
        const found = group.getObjectByName(layerId);
        if (found) found.visible = visible;
      },
      controlPoints,
      updateControlPoint: (id, value) => {
        const pt = controlPoints.find((p) => p.id === id);
        if (!pt) return false;
        pt.value = Math.max(pt.min, Math.min(pt.max, value));
        if (id === 'height_1') state.totalScale = pt.value;
        if (id === 'width_2') state.kasaEaveRadius = pt.value;
        if (id === 'camber_3') state.soriSag = pt.value;
        if (id === 'dorsal_crest_4') state.warabiteCurl = pt.value;
        rebuild();
        return true;
      },
      dispose: () => {
        disposeGroupHierarchy(group);
      },
    };
  },
};

// ============================================================================
// 3. SAKUTEIKI WATERFALL CASCADE & STONE STACKS (Taki-gumi & Gogan-ishi)
// ============================================================================
export const waterfallCascadeTarget: InspectorTarget = {
  id: 'waterfall_cascade',
  name: 'Sakuteiki Waterfall & Gogan-ishi (滝組・石組)',
  category: 'Lithic',
  description:
    'Multi-tiered Horai-zan cliff, Mizu-wakare-ishi water-dividing rock, Mizuochi-ishi spillway, and bamboo Kakehi spout.',
  variants: [
    { id: 'taki_gumi', name: 'Three-Tier Taki-gumi Cascade', swatch: '#38bdf8' },
    { id: 'gogan_cairn', name: 'Inada-ishi Stone Stack & Moss', swatch: '#65a30d' },
  ],
  canonicalScaleRange: [1.4, 2.2],
  defaultBlueprintId: 'waterfall_side',
  create: (variant, maxAnisotropy, castShadow): TargetInstance => {
    const group = new THREE.Group();
    const state = {
      cliffHeight: 1.73, // Canonical Waterfall World Scale = 1.73u (Step 1.2)
      spreadWidth: 1.85,
      spillwayOverhang: 0.42,
      bambooAngle: 0.25,
    };

    const granitePbr = createGranitePbrMaps(99201, 256, maxAnisotropy, 0.42);
    const rockMat = new THREE.MeshStandardMaterial({
      map: granitePbr.map,
      roughnessMap: granitePbr.roughnessMap,
      normalMap: granitePbr.normalMap,
      normalScale: new THREE.Vector2(1.8, 1.8),
      roughness: 0.88,
      metalness: 0.02,
      vertexColors: true,
      side: THREE.FrontSide,
    });

    const waterMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      roughness: 0.12,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.82,
      side: THREE.FrontSide,
    });

    const bambooMat = new THREE.MeshStandardMaterial({
      color: '#658338',
      roughness: 0.46,
      metalness: 0.04,
      side: THREE.FrontSide,
    });

    const horaiLayer = new THREE.Group();
    horaiLayer.name = 'horai_zan_cliff';
    const goganLayer = new THREE.Group();
    goganLayer.name = 'gogan_ishi_boulders';
    const waterLayer = new THREE.Group();
    waterLayer.name = 'cascade_water_stream';
    const kakehiLayer = new THREE.Group();
    kakehiLayer.name = 'bamboo_kakehi_spout';

    group.add(horaiLayer, goganLayer, waterLayer, kakehiLayer);

    const waterMeshes: THREE.Mesh[] = [];

    const rebuild = () => {
      for (const layer of [horaiLayer, goganLayer, waterLayer, kakehiLayer]) {
        while (layer.children.length > 0) {
          const c = layer.children[layer.children.length - 1] as THREE.Mesh;
          layer.remove(c);
          if (c.geometry) c.geometry.dispose();
        }
      }
      waterMeshes.length = 0;

      // 1. Horai-zan Peak Monolith & Flanking Mizu-wakare-ishi stones
      const mainPeakGeo = createSakuteikiBoulderGeometry(
        0.58 * (state.spreadWidth / 1.85),
        state.cliffHeight * 0.69,
        0.52,
        101,
        0.22,
      );
      const mainPeak = new THREE.Mesh(mainPeakGeo, rockMat);
      mainPeak.position.set(0, 0, -0.32);
      mainPeak.castShadow = castShadow;
      mainPeak.receiveShadow = true;
      mainPeak.userData.instanceId = 'horai_zan_cliff';
      horaiLayer.add(mainPeak);

      // Left & Right Mizu-wakare-ishi (water-flanking stones)
      for (const side of [-1, 1]) {
        const flankGeo = createSakuteikiBoulderGeometry(
          0.46,
          state.cliffHeight * 0.52,
          0.48,
          202 + side * 31,
          0.24,
        );
        const flank = new THREE.Mesh(flankGeo, rockMat);
        flank.position.set(side * state.spreadWidth * 0.34, 0, -0.05);
        flank.rotation.y = side * 0.35;
        flank.castShadow = castShadow;
        flank.receiveShadow = true;
        flank.userData.instanceId = 'horai_zan_cliff';
        horaiLayer.add(flank);
      }

      // 2. 6 Asymmetric Hand-Carved Gogan-ishi Shoreline Boulders & Nami-wake-ishi wave-splitter
      for (let i = 0; i < 6; i++) {
        const ang = (i / 5 - 0.5) * Math.PI * 0.85;
        const rad = 0.72 + (i % 2) * 0.22;
        const goganGeo = createSakuteikiBoulderGeometry(
          0.26 + (i % 3) * 0.05,
          0.24 + (i % 2) * 0.08,
          0.24,
          600 + i * 53,
          0.26,
        );
        const gogan = new THREE.Mesh(goganGeo, rockMat);
        gogan.position.set(
          Math.sin(ang) * rad * (state.spreadWidth / 1.85),
          0,
          Math.cos(ang) * rad * 0.75 + 0.15,
        );
        gogan.rotation.y = i % 2 === 0 ? 0 : Math.PI;
        gogan.castShadow = castShadow;
        gogan.receiveShadow = true;
        gogan.userData.instanceId = 'gogan_ishi_boulders';
        goganLayer.add(gogan);
      }

      if (variant !== 'gogan_cairn') {
        // 3. Multi-tier Waterfall Ribbon & Foam Basin
        const fallCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, state.cliffHeight * 0.82, -0.25),
          new THREE.Vector3(0, state.cliffHeight * 0.55, 0.05 + state.spillwayOverhang * 0.3),
          new THREE.Vector3(0, state.cliffHeight * 0.28, 0.25 + state.spillwayOverhang * 0.6),
          new THREE.Vector3(0, 0.02, 0.48 + state.spillwayOverhang * 0.8),
        ]);
        const fallGeo = new THREE.TubeGeometry(fallCurve, 24, 0.16, 12, false);
        fallGeo.scale(1.65, 1.0, 0.45);
        const fallMesh = new THREE.Mesh(fallGeo, waterMat);
        fallMesh.userData.instanceId = 'cascade_water_stream';
        waterLayer.add(fallMesh);
        waterMeshes.push(fallMesh);

        // 4. Bamboo Kakehi Spout & Crossed Wood Support (X-frame)
        const spoutGeo = new THREE.CylinderGeometry(0.048, 0.052, 0.95, 12);
        spoutGeo.rotateX(Math.PI / 2 + state.bambooAngle);
        const spout = new THREE.Mesh(spoutGeo, bambooMat);
        spout.position.set(0.38, state.cliffHeight * 0.68, 0.15);
        spout.castShadow = castShadow;
        spout.userData.instanceId = 'bamboo_kakehi_spout';
        kakehiLayer.add(spout);
      }

      ensureNeutralVertexAoOnGroup(group);
    };

    rebuild();

    const controlPoints: SplineControlPoint[] = [
      {
        id: 'height_1',
        name: 'Horai-zan Cliff Height (1.73u Canonical)',
        category: 'height',
        t: 0.2,
        value: state.cliffHeight,
        min: 1.2,
        max: 2.3,
        step: 0.03,
        worldPos: new THREE.Vector3(0, state.cliffHeight, -0.25),
      },
      {
        id: 'width_2',
        name: 'Mizu-wakare Lateral Span',
        category: 'width',
        t: 0.5,
        value: state.spreadWidth,
        min: 1.2,
        max: 2.6,
        step: 0.05,
        worldPos: new THREE.Vector3(state.spreadWidth * 0.45, 0.65, 0),
      },
      {
        id: 'camber_3',
        name: 'Mizuochi Spillway Overhang',
        category: 'camber',
        t: 0.75,
        value: state.spillwayOverhang,
        min: 0.1,
        max: 0.85,
        step: 0.03,
        worldPos: new THREE.Vector3(0, state.cliffHeight * 0.52, 0.25 + state.spillwayOverhang),
      },
    ];

    const getLayers = (): InspectorLayer[] =>
      [horaiLayer, goganLayer, waterLayer, kakehiLayer].map((l) => {
        const stats = countLayerGeometry(l);
        return {
          id: l.name,
          name: l.name
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
          visible: l.visible,
          triangles: stats.triangles,
          vertices: stats.vertices,
        };
      });

    const cameraPresets: InspectorCameraPreset[] = [
      {
        id: 'hero_34',
        name: 'Hero 3/4 Cascade',
        position: new THREE.Vector3(2.4, 1.65, 2.55),
        target: new THREE.Vector3(0, 0.75, 0),
      },
      {
        id: 'top_cairn',
        name: 'Horai-zan Summit & Spillway',
        position: new THREE.Vector3(0.2, 2.85, 1.4),
        target: new THREE.Vector3(0, 1.15, -0.1),
      },
      {
        id: 'seating_joint',
        name: 'Gogan-ishi Ground Seating (y=0)',
        position: new THREE.Vector3(1.65, 0.45, 1.75),
        target: new THREE.Vector3(0, 0.22, 0.2),
      },
      {
        id: 'granite_texture',
        name: 'Inada-ishi & Sugigoke Moss Macro',
        position: new THREE.Vector3(0.85, 0.95, 1.1),
        target: new THREE.Vector3(0.15, 0.75, -0.1),
      },
    ];

    return {
      targetId: 'waterfall_cascade',
      variant,
      group,
      cameraPresets,
      get layers() {
        return getLayers();
      },
      setLayerVisible: (layerId, visible) => {
        const found = group.getObjectByName(layerId);
        if (found) found.visible = visible;
      },
      controlPoints,
      updateControlPoint: (id, value) => {
        const pt = controlPoints.find((p) => p.id === id);
        if (!pt) return false;
        pt.value = Math.max(pt.min, Math.min(pt.max, value));
        if (id === 'height_1') state.cliffHeight = pt.value;
        if (id === 'width_2') state.spreadWidth = pt.value;
        if (id === 'camber_3') state.spillwayOverhang = pt.value;
        rebuild();
        return true;
      },
      update: (time) => {
        for (const wm of waterMeshes) {
          wm.scale.x = 1.65 + Math.sin(time * 4.2) * 0.06;
        }
      },
      dispose: () => {
        disposeGroupHierarchy(group);
      },
    };
  },
};

// ============================================================================
// 4. PREHISTORIC NEST, SPECKLED EGGS & CARRION PROP SANDBOX
// ============================================================================
export const dinoNestPropTarget: InspectorTarget = {
  id: 'dino_nest_clutch',
  name: 'Prehistoric Nest & Egg Clutch (恐竜の巣)',
  category: 'Architecture',
  description:
    'Woven twig & moss rookery nest anchored with river stones, housing speckled lathe-sculpted dinosaur eggs.',
  variants: [
    { id: 'theropod_clutch', name: 'Theropod Crimson Clutch', swatch: '#ef4444' },
    { id: 'ceratops_emerald', name: 'Ceratops Forest Clutch', swatch: '#22c55e' },
    { id: 'sky_azure', name: 'Pterosaur Cliff Aerie', swatch: '#38bdf8' },
  ],
  canonicalScaleRange: [2.4, 4.6],
  defaultBlueprintId: 'nest_top',
  create: (variant, maxAnisotropy, castShadow): TargetInstance => {
    const group = new THREE.Group();
    const state = {
      nestRadiusScale: 1.0,
      eggHeightScale: 1.0,
      eggCount: 3,
    };

    const accent =
      variant === 'ceratops_emerald'
        ? '#2e7d32'
        : variant === 'sky_azure'
          ? '#0284c7'
          : '#b91c1c';

    const nestLayer = new THREE.Group();
    nestLayer.name = 'woven_twig_nest';
    const eggsLayer = new THREE.Group();
    eggsLayer.name = 'speckled_egg_clutch';
    const preyLayer = new THREE.Group();
    preyLayer.name = 'prehistoric_meat_offering';

    group.add(nestLayer, eggsLayer, preyLayer);

    const rebuild = () => {
      for (const layer of [nestLayer, eggsLayer, preyLayer]) {
        while (layer.children.length > 0) {
          layer.remove(layer.children[layer.children.length - 1]);
        }
      }

      const nest = createNestGroup(castShadow, maxAnisotropy);
      nest.scale.set(state.nestRadiusScale, 1.0, state.nestRadiusScale);
      nest.traverse((c) => {
        c.userData.instanceId = 'woven_twig_nest';
      });
      nestLayer.add(nest);

      const count = Math.round(state.eggCount);
      for (let i = 0; i < count; i++) {
        const ang = (i / Math.max(1, count)) * Math.PI * 2 + 0.4;
        const r = count === 1 ? 0 : 0.36;
        const egg = createEggMesh(accent, castShadow, maxAnisotropy);
        egg.position.set(Math.cos(ang) * r, 0.18, Math.sin(ang) * r);
        egg.rotation.set(Math.sin(ang) * 0.16, ang, -Math.cos(ang) * 0.14);
        egg.scale.set(0.68, 0.68 * state.eggHeightScale, 0.68);
        egg.traverse((c) => {
          c.userData.instanceId = 'speckled_egg_clutch';
        });
        eggsLayer.add(egg);
      }

      const meat = createMeatMesh(castShadow, maxAnisotropy);
      meat.position.set(1.15 * state.nestRadiusScale, 0.12, 0.45);
      meat.scale.setScalar(0.65);
      meat.traverse((c) => {
        c.userData.instanceId = 'prehistoric_meat_offering';
      });
      preyLayer.add(meat);
    };

    rebuild();

    const controlPoints: SplineControlPoint[] = [
      {
        id: 'width_1',
        name: 'Nest Rim Diameter Scale',
        category: 'width',
        t: 0.3,
        value: state.nestRadiusScale,
        min: 0.65,
        max: 1.45,
        step: 0.05,
        worldPos: new THREE.Vector3(1.42 * state.nestRadiusScale, 0.35, 0),
      },
      {
        id: 'height_2',
        name: 'Ovoid Egg Apex Elongation',
        category: 'height',
        t: 0.6,
        value: state.eggHeightScale,
        min: 0.7,
        max: 1.4,
        step: 0.04,
        worldPos: new THREE.Vector3(0, 1.05 * state.eggHeightScale, 0),
      },
      {
        id: 'dorsal_crest_3',
        name: 'Clutch Egg Count',
        category: 'dorsal_crest',
        t: 0.9,
        value: state.eggCount,
        min: 1,
        max: 5,
        step: 1,
        worldPos: new THREE.Vector3(0, 0.6, 0.45),
      },
    ];

    const getLayers = (): InspectorLayer[] =>
      [nestLayer, eggsLayer, preyLayer].map((l) => {
        const stats = countLayerGeometry(l);
        return {
          id: l.name,
          name: l.name
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
          visible: l.visible,
          triangles: stats.triangles,
          vertices: stats.vertices,
        };
      });

    const cameraPresets: InspectorCameraPreset[] = [
      {
        id: 'hero_34',
        name: 'Hero 3/4 Rookery',
        position: new THREE.Vector3(2.6, 1.85, 2.7),
        target: new THREE.Vector3(0, 0.35, 0),
      },
      {
        id: 'top_down',
        name: 'Clutch Top-Down',
        position: new THREE.Vector3(0.05, 3.8, 0.05),
        target: new THREE.Vector3(0, 0.2, 0),
      },
      {
        id: 'egg_macro',
        name: 'Speckled Shell Clearcoat Macro',
        position: new THREE.Vector3(0.95, 0.85, 1.05),
        target: new THREE.Vector3(0, 0.45, 0),
      },
      {
        id: 'rim_seating',
        name: 'River Stone Ground Seating',
        position: new THREE.Vector3(2.2, 0.42, 1.8),
        target: new THREE.Vector3(0, 0.15, 0),
      },
    ];

    return {
      targetId: 'dino_nest_clutch',
      variant,
      group,
      cameraPresets,
      get layers() {
        return getLayers();
      },
      setLayerVisible: (layerId, visible) => {
        const found = group.getObjectByName(layerId);
        if (found) found.visible = visible;
      },
      controlPoints,
      updateControlPoint: (id, value) => {
        const pt = controlPoints.find((p) => p.id === id);
        if (!pt) return false;
        pt.value = Math.max(pt.min, Math.min(pt.max, value));
        if (id === 'width_1') state.nestRadiusScale = pt.value;
        if (id === 'height_2') state.eggHeightScale = pt.value;
        if (id === 'dorsal_crest_3') state.eggCount = Math.round(pt.value);
        rebuild();
        return true;
      },
      dispose: () => {
        // Shared prop geometries are cached in propModels.ts
      },
    };
  },
};

// ============================================================================
// 5. PREHISTORIC WABI-SABI TREE & TROPICAL PALM TARGET (Flora)
// ============================================================================
export const prehistoricFloraTarget: InspectorTarget = {
  id: 'prehistoric_flora',
  name: 'Wabi-Sabi Prehistoric Trees & Palms (古生代樹木)',
  category: 'Flora',
  description:
    'Redesigned in-game trees with root-sink Sakuteiki base stones, gnarled longitudinal bark furrows, and multi-tier wind-reactive foliage crowns.',
  variants: [
    { id: 'tropical_palm', name: 'Coastal Coconut Palm (ヤシ)', swatch: '#4d9438' },
    { id: 'ancient_pine', name: 'Gnarled Redwood Conifer (古松)', swatch: '#2e6930' },
    { id: 'moss_oak', name: 'Mossy Broadleaf Canopy (広葉樹)', swatch: '#568d3c' },
  ],
  canonicalScaleRange: [3.2, 6.4],
  defaultBlueprintId: 'tree_side',
  create: (variant, maxAnisotropy, castShadow): TargetInstance => {
    const group = new THREE.Group();
    const state = {
      trunkHeight: variant === 'tropical_palm' ? 4.4 : 4.1,
      crownSpread: variant === 'tropical_palm' ? 2.4 : 2.3,
      trunkLean: variant === 'tropical_palm' ? 0.45 : 0.22,
      rootFlare: 1.0,
    };

    const barkPbr = createBarkOrTimberPbrMaps(44109, 256, maxAnisotropy, false);
    const granitePbr = createGranitePbrMaps(88812, 256, maxAnisotropy, 0.42);

    const trunkMat = new THREE.MeshStandardMaterial({
      map: barkPbr.map,
      roughnessMap: barkPbr.roughnessMap,
      normalMap: barkPbr.normalMap,
      normalScale: new THREE.Vector2(1.8, 1.8),
      roughness: 0.86,
      metalness: 0.02,
      vertexColors: true,
    });

    const stoneMat = new THREE.MeshStandardMaterial({
      map: granitePbr.map,
      roughnessMap: granitePbr.roughnessMap,
      normalMap: granitePbr.normalMap,
      normalScale: new THREE.Vector2(1.5, 1.5),
      roughness: 0.88,
      metalness: 0.03,
      vertexColors: true,
    });

    const crownColor =
      variant === 'tropical_palm'
        ? '#4e9636'
        : variant === 'ancient_pine'
          ? '#2d6a32'
          : '#498234';
    const foliageMat = new THREE.MeshStandardMaterial({
      color: crownColor,
      roughness: 0.68,
      metalness: 0.02,
      vertexColors: true,
    });

    const rootLayer = new THREE.Group();
    rootLayer.name = 'ne_ishi_root_stones';
    const trunkLayer = new THREE.Group();
    trunkLayer.name = 'gnarled_trunk_and_boughs';
    const crownLayer = new THREE.Group();
    crownLayer.name = 'foliage_canopy_crown';

    group.add(rootLayer, trunkLayer, crownLayer);

    const rebuild = () => {
      for (const layer of [rootLayer, trunkLayer, crownLayer]) {
        while (layer.children.length > 0) {
          const c = layer.children[layer.children.length - 1] as THREE.Mesh;
          layer.remove(c);
          if (c.geometry) c.geometry.dispose();
        }
      }

      // 1. Ne-ishi Root-Anchoring Stones seated flush at y = 0.000m (Law 4)
      for (let i = 0; i < 4; i++) {
        const ang = (i / 4) * Math.PI * 2 + 0.3;
        const stoneGeo = createSakuteikiBoulderGeometry(
          0.32 * state.rootFlare,
          0.22,
          0.28 * state.rootFlare,
          500 + i * 29,
          0.24,
        );
        const stone = new THREE.Mesh(stoneGeo, stoneMat);
        stone.position.set(
          Math.cos(ang) * 0.42 * state.rootFlare,
          0,
          Math.sin(ang) * 0.42 * state.rootFlare,
        );
        stone.rotation.y = ang;
        stone.castShadow = castShadow;
        stone.receiveShadow = true;
        stone.userData.instanceId = 'ne_ishi_root_stones';
        rootLayer.add(stone);
      }

      // 2. Gnarled Trunk with Buttress Root Flare & Socket-Taper Top
      const topX = state.trunkLean;
      const topY = state.trunkHeight;
      const trunkCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.0, 0),
        new THREE.Vector3(topX * 0.25, topY * 0.32, 0.06),
        new THREE.Vector3(topX * 0.68, topY * 0.68, -0.04),
        new THREE.Vector3(topX, topY, 0),
      ]);
      const trunkGeo = createGnarledTubeGeometry(
        trunkCurve,
        28,
        0.34 * state.rootFlare,
        0.14,
        12,
        7701,
        0.018,
        16,
        true,
      );
      const trunkPos = trunkGeo.attributes.position;
      for (let i = 0; i < trunkPos.count; i++) {
        if (trunkPos.getY(i) < 0) trunkPos.setY(i, 0);
      }
      const trunkMesh = new THREE.Mesh(trunkGeo, trunkMat);
      trunkMesh.castShadow = castShadow;
      trunkMesh.receiveShadow = true;
      trunkMesh.userData.instanceId = 'gnarled_trunk_and_boughs';
      trunkLayer.add(trunkMesh);

      // 3. Secondary Boughs & Foliage Crown
      if (variant === 'tropical_palm') {
        const frondCount = 12;
        for (let f = 0; f < frondCount; f++) {
          const yaw = (f / frondCount) * Math.PI * 2;
          const isUpper = f % 2 === 0;
          const len = state.crownSpread * (isUpper ? 0.92 : 1.05);
          const frondCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(topX, topY - 0.05, 0),
            new THREE.Vector3(
              topX + Math.cos(yaw) * len * 0.48,
              topY + (isUpper ? 0.55 : 0.28),
              Math.sin(yaw) * len * 0.48,
            ),
            new THREE.Vector3(
              topX + Math.cos(yaw) * len,
              topY - (isUpper ? 0.28 : 0.62),
              Math.sin(yaw) * len,
            ),
          ]);
          const frondGeo = new THREE.TubeGeometry(frondCurve, 12, 0.14, 5, false);
          frondGeo.scale(1, 0.22, 1);
          const frond = new THREE.Mesh(frondGeo, foliageMat);
          frond.castShadow = castShadow;
          frond.receiveShadow = true;
          frond.userData.instanceId = 'foliage_canopy_crown';
          crownLayer.add(frond);
        }
      } else {
        const boughCount = 5;
        for (let b = 0; b < boughCount; b++) {
          const ang = (b / boughCount) * Math.PI * 2 + 0.4;
          const bY = topY * (0.58 + (b % 3) * 0.14);
          const bX = topX * (bY / topY);
          const bSpread = state.crownSpread * (0.55 + (b % 2) * 0.22);
          const endX = bX + Math.cos(ang) * bSpread;
          const endY = bY + 0.42;
          const endZ = Math.sin(ang) * bSpread;

          const boughCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(bX, bY, 0),
            new THREE.Vector3((bX + endX) * 0.5, bY + 0.28, endZ * 0.5),
            new THREE.Vector3(endX, endY, endZ),
          ]);
          const boughGeo = createGnarledTubeGeometry(
            boughCurve,
            14,
            0.12,
            0.05,
            8,
            8800 + b,
            0.01,
            12,
            true,
          );
          const boughMesh = new THREE.Mesh(boughGeo, trunkMat);
          boughMesh.castShadow = castShadow;
          boughMesh.userData.instanceId = 'gnarled_trunk_and_boughs';
          trunkLayer.add(boughMesh);

          // Cloud-pruned Tamamono foliage pad on bough tip
          const padGeo = createSakuteikiBoulderGeometry(
            0.78,
            0.46,
            0.74,
            9100 + b * 37,
            0.35,
          );
          padGeo.translate(endX, endY - 0.12, endZ);
          const pad = new THREE.Mesh(padGeo, foliageMat);
          pad.castShadow = castShadow;
          pad.receiveShadow = true;
          pad.userData.instanceId = 'foliage_canopy_crown';
          crownLayer.add(pad);
        }

        // Apex canopy crown pad
        const apexGeo = createSakuteikiBoulderGeometry(
          state.crownSpread * 0.48,
          0.62,
          state.crownSpread * 0.46,
          9555,
          0.36,
        );
        apexGeo.translate(topX, topY - 0.15, 0);
        const apex = new THREE.Mesh(apexGeo, foliageMat);
        apex.castShadow = castShadow;
        apex.receiveShadow = true;
        apex.userData.instanceId = 'foliage_canopy_crown';
        crownLayer.add(apex);
      }

      ensureNeutralVertexAoOnGroup(group);
    };

    rebuild();

    const controlPoints: SplineControlPoint[] = [
      {
        id: 'height_1',
        name: 'Trunk Canopy Elevation (m)',
        category: 'height',
        t: 0.2,
        value: state.trunkHeight,
        min: 2.8,
        max: 5.4,
        step: 0.1,
        worldPos: new THREE.Vector3(state.trunkLean, state.trunkHeight, 0),
      },
      {
        id: 'width_2',
        name: 'Foliage Crown Spread (m)',
        category: 'width',
        t: 0.45,
        value: state.crownSpread,
        min: 1.5,
        max: 3.4,
        step: 0.1,
        worldPos: new THREE.Vector3(
          state.trunkLean + state.crownSpread * 0.65,
          state.trunkHeight * 0.85,
          0,
        ),
      },
      {
        id: 'camber_3',
        name: 'Wabi-Sabi Trunk Lean Asymmetry',
        category: 'camber',
        t: 0.65,
        value: state.trunkLean,
        min: -0.9,
        max: 0.9,
        step: 0.05,
        worldPos: new THREE.Vector3(state.trunkLean * 0.6, state.trunkHeight * 0.5, 0),
      },
      {
        id: 'dorsal_crest_4',
        name: 'Buttress Root & Ne-ishi Flare',
        category: 'dorsal_crest',
        t: 0.9,
        value: state.rootFlare,
        min: 0.7,
        max: 1.45,
        step: 0.05,
        worldPos: new THREE.Vector3(0.45 * state.rootFlare, 0.25, 0),
      },
    ];

    const getLayers = (): InspectorLayer[] =>
      [rootLayer, trunkLayer, crownLayer].map((l) => {
        const stats = countLayerGeometry(l);
        return {
          id: l.name,
          name: l.name
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()),
          visible: l.visible,
          triangles: stats.triangles,
          vertices: stats.vertices,
        };
      });

    const cameraPresets: InspectorCameraPreset[] = [
      {
        id: 'hero_34',
        name: 'Hero 3/4 Tree Elevation',
        position: new THREE.Vector3(4.5, 2.8, 4.8),
        target: new THREE.Vector3(0, 2.1, 0),
      },
      {
        id: 'root_flare',
        name: 'Ne-ishi Root Flare Seating (y=0)',
        position: new THREE.Vector3(1.8, 0.75, 1.9),
        target: new THREE.Vector3(0, 0.35, 0),
      },
      {
        id: 'crown_canopy',
        name: 'Canopy Crown & Socket-Taper',
        position: new THREE.Vector3(2.4, state.trunkHeight + 0.6, 2.6),
        target: new THREE.Vector3(state.trunkLean, state.trunkHeight * 0.85, 0),
      },
      {
        id: 'top_down',
        name: 'Canopy Top-Down',
        position: new THREE.Vector3(0.1, state.trunkHeight + 3.5, 0.1),
        target: new THREE.Vector3(state.trunkLean, state.trunkHeight * 0.7, 0),
      },
    ];

    return {
      targetId: 'prehistoric_flora',
      variant,
      group,
      cameraPresets,
      get layers() {
        return getLayers();
      },
      setLayerVisible: (layerId, visible) => {
        const found = group.getObjectByName(layerId);
        if (found) found.visible = visible;
      },
      controlPoints,
      updateControlPoint: (id, value) => {
        const pt = controlPoints.find((p) => p.id === id);
        if (!pt) return false;
        pt.value = Math.max(pt.min, Math.min(pt.max, value));
        if (id === 'height_1') state.trunkHeight = pt.value;
        if (id === 'width_2') state.crownSpread = pt.value;
        if (id === 'camber_3') state.trunkLean = pt.value;
        if (id === 'dorsal_crest_4') state.rootFlare = pt.value;
        rebuild();
        return true;
      },
      update: (time) => {
        crownLayer.rotation.z = Math.sin(time * 1.1) * 0.025;
        crownLayer.rotation.x = Math.cos(time * 0.85) * 0.018;
      },
      dispose: () => {
        disposeGroupHierarchy(group);
      },
    };
  },
};

export const BOTANICAL_AND_LITHIC_TARGETS: InspectorTarget[] = [
  wisteriaArborTarget,
  stoneLanternTarget,
  waterfallCascadeTarget,
  dinoNestPropTarget,
  prehistoricFloraTarget,
];
