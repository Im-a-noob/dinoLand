import * as THREE from 'three';
import type { QualityTier } from '../types';
import { hash2 } from './heightfield';
import { buildEzTreeArchetype } from './ezTreeFactory';
import {
  createColumnarBasaltMonolithGeometry,
  createGeologicalRockVariants,
} from './rockSculptor';
import {
  applyFoliageTranslucencyShader,
  applyPulsingMagmaShader,
  createWindFoliageDepthMaterial,
  createWorldPropPbrTextures,
} from './worldMaterials';

export interface WorldPropAssets {
  trunkGeo: THREE.BufferGeometry;
  trunkMat: THREE.MeshStandardMaterial;
  canopyGeo: THREE.BufferGeometry;
  canopyMat: THREE.MeshStandardMaterial;
  canopyDepthMat: THREE.MeshDepthMaterial;
  broadleafTrunkGeo: THREE.BufferGeometry;
  broadleafTrunkMat: THREE.MeshStandardMaterial;
  broadleafCanopyGeo: THREE.BufferGeometry;
  broadleafCanopyMat: THREE.MeshStandardMaterial;
  broadleafCanopyDepthMat: THREE.MeshDepthMaterial;
  palmTrunkGeo: THREE.BufferGeometry;
  palmTrunkMat: THREE.MeshStandardMaterial;
  palmCrownGeo: THREE.BufferGeometry;
  palmCrownMat: THREE.MeshStandardMaterial;
  palmCrownDepthMat: THREE.MeshDepthMaterial;
  fernGeo: THREE.BufferGeometry;
  fernMat: THREE.MeshStandardMaterial;
  grassGeo: THREE.BufferGeometry;
  grassMat: THREE.MeshStandardMaterial;
  rockGeo: THREE.BufferGeometry;
  rockGeos: [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry];
  rockMat: THREE.MeshStandardMaterial;
  monolithGeo: THREE.BufferGeometry;
  monolithMat: THREE.MeshPhysicalMaterial;
  magmaCrackGeo: THREE.BufferGeometry;
  magmaCrackMat: THREE.MeshStandardMaterial;
  bushGeo: THREE.BufferGeometry;
  bushMat: THREE.MeshPhysicalMaterial;
  fruitGeo: THREE.BufferGeometry;
  fruitMat: THREE.MeshPhysicalMaterial;
  updatePropShaders: (elapsed: number) => void;
}

export function mergeStaticGeos(
  parts: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  const normalized = parts.map((raw) => {
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    return g;
  });
  let totalVerts = 0;
  for (const g of normalized) {
    totalVerts += g.attributes.position.count;
  }
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  let offset = 0;
  for (const g of normalized) {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute | undefined;
    positions.set(p.array as Float32Array, offset * 3);
    normals.set(n.array as Float32Array, offset * 3);
    if (u && u.count === p.count) {
      uvs.set(u.array as Float32Array, offset * 2);
    } else {
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i);
        const vy = p.getY(i);
        const vz = p.getZ(i);
        uvs[(offset + i) * 2] = Math.atan2(vz, vx) / (Math.PI * 2) + 0.5;
        uvs[(offset + i) * 2 + 1] = vy * 0.45;
      }
    }
    offset += p.count;
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return merged;
}

export function bakeSmartPropColors(
  geo: THREE.BufferGeometry,
  opts: {
    baseHex: string;
    cavityHex: string;
    topHex: string;
    minY: number;
    maxY: number;
    cavityStrength?: number;
    topStrength?: number;
  },
): void {
  geo.computeVertexNormals();
  const posAttr = geo.attributes.position;
  const nrmAttr = geo.attributes.normal;
  const col = new Uint8Array(posAttr.count * 3);
  const cBase = new THREE.Color(opts.baseHex);
  const cCav = new THREE.Color(opts.cavityHex);
  const cTop = new THREE.Color(opts.topHex);
  const cOut = new THREE.Color();
  const spanY = Math.max(0.01, opts.maxY - opts.minY);
  const cavW = opts.cavityStrength ?? 0.55;
  const topW = opts.topStrength ?? 0.36;

  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vy = posAttr.getY(i);
    const vz = posAttr.getZ(i);
    const ny = nrmAttr.getY(i);
    const hT = THREE.MathUtils.clamp((vy - opts.minY) / spanY, 0, 1);

    const downMask = THREE.MathUtils.clamp(-ny * 0.75 + (1 - hT) * 0.65, 0, 1);
    const upMask = THREE.MathUtils.clamp(ny * 0.65 + hT * 0.45, 0, 1);
    const grain = (hash2(vx * 3.1 + vy * 1.7, vz * 3.1) - 0.5) * 0.06;

    cOut.copy(cBase);
    cOut.lerp(cCav, downMask * cavW);
    cOut.lerp(cTop, upMask * topW);
    cOut.offsetHSL(0, 0, grain);

    col[i * 3] = Math.max(0, Math.min(255, Math.round(cOut.r * 255)));
    col[i * 3 + 1] = Math.max(0, Math.min(255, Math.round(cOut.g * 255)));
    col[i * 3 + 2] = Math.max(0, Math.min(255, Math.round(cOut.b * 255)));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3, true));
}

/**
 * Builds a single arched, V-folded pinnate palm frond card (lightweight 2x6 grid)
 * mapped cleanly to the procedural alpha-cutout palm frond texture.
 */
function buildArchedPalmFrondCard(
  length: number,
  width: number,
  pitchLift: number,
  droopStrength: number,
  yaw: number,
  originX: number,
  originY: number,
  originZ: number,
): THREE.BufferGeometry {
  const segW = 2;
  const segL = 6;
  const plane = new THREE.PlaneGeometry(width, length, segW, segL);
  const pos = plane.attributes.position as THREE.BufferAttribute;
  const uv = plane.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const rawX = pos.getX(i); // -width/2 .. +width/2
    const rawY = pos.getY(i); // -length/2 .. +length/2
    const t = THREE.MathUtils.clamp((rawY + length * 0.5) / length, 0, 1);
    const sideFrac = Math.abs(rawX) / (width * 0.5); // 0 along central rachis, 1 at tips

    // Natural graceful palm parabola + central V-fold so leaflets angle downward realistically
    const forwardZ = t * length;
    const archY =
      Math.sin(t * Math.PI * 0.68) * pitchLift -
      t * t * droopStrength -
      sideFrac * (0.14 + t * 0.14);

    // Slight natural twist & taper at extreme tip
    const twistRoll = Math.sin(t * Math.PI) * 0.08;
    const xOut = rawX * Math.cos(twistRoll);
    const yOut = archY + rawX * Math.sin(twistRoll);

    pos.setXYZ(i, xOut, yOut, forwardZ);
    // PlaneGeometry UVs: u = 0..1 across width, v = 0 at base -> 1 at tip
    uv.setXY(i, (rawX / width) + 0.5, t);
  }

  plane.rotateY(yaw);
  plane.translate(originX, originY, originZ);
  plane.computeVertexNormals();
  return plane;
}

/**
 * Builds a curved alpha-cutout understory prehistoric fern frond card.
 */
function buildCurvedFernCard(
  length: number,
  width: number,
  lift: number,
  droop: number,
  yaw: number,
  baseY: number,
): THREE.BufferGeometry {
  const plane = new THREE.PlaneGeometry(width, length, 2, 4);
  const pos = plane.attributes.position as THREE.BufferAttribute;
  const uv = plane.attributes.uv as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const rawX = pos.getX(i);
    const rawY = pos.getY(i);
    const t = THREE.MathUtils.clamp((rawY + length * 0.5) / length, 0, 1);
    const sideFrac = Math.abs(rawX) / (width * 0.5);

    const z = t * length;
    const y =
      baseY +
      Math.sin(t * Math.PI * 0.76) * lift -
      t * t * droop -
      sideFrac * 0.06;

    pos.setXYZ(i, rawX, y, z);
    uv.setXY(i, rawX / width + 0.5, t);
  }

  plane.rotateY(yaw);
  plane.computeVertexNormals();
  return plane;
}

export function createSharedWorldPropAssets(
  disposables: Array<{ dispose: () => void }>,
  qualityTier: QualityTier = 'balanced',
): WorldPropAssets {
  const pbrTex = createWorldPropPbrTextures(disposables, qualityTier);

  // 1 & 2. Realistic Branching Trees powered by @dgreenheck/ez-tree
  const coniferAsset = buildEzTreeArchetype(
    'conifer',
    pbrTex,
    disposables,
    qualityTier,
  );
  const broadleafAsset = buildEzTreeArchetype(
    'broadleaf',
    pbrTex,
    disposables,
    qualityTier,
  );

  // 3. Redesigned Tropical Palm Trunk (Ringed Leaf-Scar Bark + Root Bole + Crownshaft + Coconuts)
  const palmProfile: THREE.Vector2[] = [];
  const palmH = 5.65;
  const ringSteps = 22;
  for (let s = 0; s <= ringSteps; s++) {
    const t = s / ringSteps;
    const y = -0.18 + t * (palmH + 0.18);
    // Flared root bole at bottom, slender ringed waist, subtle green crownshaft swell at top
    let baseR = 0.27 - t * 0.08;
    if (t < 0.14) {
      const rootT = 1 - t / 0.14;
      baseR += rootT * rootT * 0.26;
    } else if (t > 0.86) {
      const neckT = (t - 0.86) / 0.14;
      baseR += Math.sin(neckT * Math.PI) * 0.075;
    } else {
      // Subtle botanical leaf-scar growth ring terraces
      baseR += Math.sin(t * Math.PI * 22) * 0.016;
    }
    palmProfile.push(new THREE.Vector2(baseR, y));
  }
  const palmTrunkMain = new THREE.LatheGeometry(palmProfile, 9);
  {
    const p = palmTrunkMain.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const t = THREE.MathUtils.clamp(vy / palmH, 0, 1);
      // Graceful coastal wind-swept S-bend lean
      const bendX = Math.sin(t * Math.PI * 0.78) * 0.88 + t * t * 0.24;
      const bendZ = Math.sin(t * Math.PI * 0.65) * 0.18;
      p.setXYZ(i, vx + bendX, vy, vz + bendZ);
    }
    palmTrunkMain.computeVertexNormals();
  }

  // Merge 5 rich roasted-brown coconuts tucked directly beneath the crownshaft
  const crownTopX = Math.sin(Math.PI * 0.78) * 0.88 + 0.24;
  const crownTopZ = Math.sin(Math.PI * 0.65) * 0.18;
  const palmTrunkParts: THREE.BufferGeometry[] = [palmTrunkMain];
  for (let c = 0; c < 5; c++) {
    const ca = (c / 5) * Math.PI * 2 + 0.35;
    const nut = new THREE.IcosahedronGeometry(0.19, 1);
    nut.scale(0.92, 1.15, 0.92);
    nut.translate(
      crownTopX + Math.cos(ca) * 0.26,
      palmH - 0.34 - (c % 2) * 0.1,
      crownTopZ + Math.sin(ca) * 0.26,
    );
    palmTrunkParts.push(nut);
  }
  const palmTrunkGeo = mergeStaticGeos(palmTrunkParts);
  bakeSmartPropColors(palmTrunkGeo, {
    baseHex: '#D8C8B4',
    cavityHex: '#6F5B48',
    topHex: '#EFE4D2',
    minY: 0,
    maxY: palmH,
    cavityStrength: 0.52,
    topStrength: 0.24,
  });
  const palmTrunkMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: pbrTex.palmBarkAlbedo,
    normalMap: pbrTex.palmBarkNormal,
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: pbrTex.barkOrm,
    aoMap: pbrTex.barkOrm,
    aoMapIntensity: 0.42,
    roughness: 0.94,
    metalness: 0.02,
    flatShading: false,
  });

  // 4. Redesigned Tropical Palm Crown (12 Feathered Pinnate Alpha-Cutout Fronds in 2 Whorls)
  const palmFrondParts: THREE.BufferGeometry[] = [];
  // Lower sweeping outer whorl (7 wide arching fronds)
  for (let f = 0; f < 7; f++) {
    const yaw = (f / 7) * Math.PI * 2 + 0.12;
    const len = 3.05 + (f % 2) * 0.26;
    palmFrondParts.push(
      buildArchedPalmFrondCard(
        len,
        1.32,
        1.15 + (f % 3) * 0.12,
        1.65 + (f % 2) * 0.18,
        yaw,
        crownTopX,
        palmH - 0.08,
        crownTopZ,
      ),
    );
  }
  // Upper ascending sun-catching whorl (5 upright fronds)
  for (let f = 0; f < 5; f++) {
    const yaw = (f / 5) * Math.PI * 2 + 0.45;
    palmFrondParts.push(
      buildArchedPalmFrondCard(
        2.35,
        1.08,
        1.55 + (f % 2) * 0.18,
        0.95,
        yaw,
        crownTopX,
        palmH + 0.06,
        crownTopZ,
      ),
    );
  }
  const palmCrownGeo = mergeStaticGeos(palmFrondParts);
  bakeSmartPropColors(palmCrownGeo, {
    baseHex: '#DCEAD0',
    cavityHex: '#7A966C',
    topHex: '#FFFFFF',
    minY: palmH - 1.2,
    maxY: palmH + 1.5,
    cavityStrength: 0.55,
    topStrength: 0.36,
  });
  const palmCrownMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: pbrTex.palmFrondAlbedo,
    alphaTest: 0.36,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.56,
    metalness: 0.02,
    flatShading: false,
  });
  applyFoliageTranslucencyShader(
    palmCrownMat,
    0.66,
    '#C4F268',
    pbrTex.windTimeUniform,
    0.1,
  );
  const palmCrownDepthMat = createWindFoliageDepthMaterial(
    pbrTex.palmFrondAlbedo,
    0.36,
    pbrTex.windTimeUniform,
    0.1,
  );

  // 5. Redesigned Prehistoric Ferns (11 Layered Pinnate Alpha-Cutout Fronds in 2 Whorls)
  const fernParts: THREE.BufferGeometry[] = [];
  for (let f = 0; f < 7; f++) {
    const yaw = (f / 7) * Math.PI * 2 + 0.1;
    fernParts.push(buildCurvedFernCard(1.48, 0.78, 0.52, 0.36, yaw, 0.06));
  }
  for (let f = 0; f < 4; f++) {
    const yaw = (f / 4) * Math.PI * 2 + 0.45;
    fernParts.push(buildCurvedFernCard(1.06, 0.58, 0.72, 0.24, yaw, 0.12));
  }
  const fernGeo = mergeStaticGeos(fernParts);
  bakeSmartPropColors(fernGeo, {
    baseHex: '#D8EBD0',
    cavityHex: '#5D8052',
    topHex: '#FFFFFF',
    minY: 0,
    maxY: 0.85,
    cavityStrength: 0.62,
    topStrength: 0.34,
  });
  const fernMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: pbrTex.fernFrondAlbedo,
    alphaTest: 0.32,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.58,
    metalness: 0.01,
    flatShading: false,
  });
  applyFoliageTranslucencyShader(
    fernMat,
    0.72,
    '#A8EA42',
    pbrTex.windTimeUniform,
    0.045,
  );

  // 5b. Prehistoric Meadow Grass & Shoreline Reed Tufts (3 crossed arched cards)
  const grassParts: THREE.BufferGeometry[] = [];
  for (let gIdx = 0; gIdx < 3; gIdx++) {
    const plane = new THREE.PlaneGeometry(0.95, 0.88, 2, 2);
    const gPos = plane.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < gPos.count; i++) {
      const py = gPos.getY(i) + 0.44; // bottom at y = 0
      const topT = py / 0.88;
      gPos.setY(i, Math.max(-0.04, py - 0.03));
      gPos.setZ(i, gPos.getZ(i) + topT * topT * 0.14);
    }
    plane.rotateY((gIdx / 3) * Math.PI + 0.25);
    plane.computeVertexNormals();
    grassParts.push(plane);
  }
  const grassGeo = mergeStaticGeos(grassParts);
  bakeSmartPropColors(grassGeo, {
    baseHex: '#D0E4B8',
    cavityHex: '#557A40',
    topHex: '#F4FAD8',
    minY: 0,
    maxY: 0.88,
    cavityStrength: 0.62,
    topStrength: 0.3,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: pbrTex.grassTuftAlbedo,
    alphaTest: 0.32,
    transparent: false,
    side: THREE.DoubleSide,
    roughness: 0.68,
    metalness: 0.01,
    flatShading: false,
  });
  applyFoliageTranslucencyShader(
    grassMat,
    0.6,
    '#B8F060',
    pbrTex.windTimeUniform,
    0.055,
  );

  // 6. Redesigned Multi-Variant Geological Boulders & Outcrops (simplex-noise cleavage planes)
  const rockGeos = createGeologicalRockVariants();
  const rockGeo = rockGeos[0];
  const rockMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: pbrTex.rockAlbedo,
    normalMap: pbrTex.rockNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughnessMap: pbrTex.rockOrm,
    aoMap: pbrTex.rockOrm,
    aoMapIntensity: 0.48,
    roughness: 0.96,
    metalness: 0.06,
    flatShading: false,
  });

  // 7. Redesigned Volcanic Columnar Basalt Monoliths (7-Column Hexagonal Cluster + Talus Scree)
  const monolithGeo = createColumnarBasaltMonolithGeometry();
  const monolithMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    vertexColors: true,
    map: pbrTex.rockAlbedo,
    normalMap: pbrTex.rockNormal,
    normalScale: new THREE.Vector2(1.18, 1.18),
    roughnessMap: pbrTex.rockOrm,
    aoMap: pbrTex.rockOrm,
    aoMapIntensity: 0.5,
    roughness: 0.76,
    metalness: 0.22,
    clearcoat: 0.32,
    clearcoatRoughness: 0.34,
    iridescence: 0.16,
    iridescenceIOR: 1.5,
    flatShading: false,
  });

  // 8. Volcanic Magma Cracks (Animated Molten Pulse Shader wrapping basalt base)
  const magmaCrackGeo = new THREE.TorusGeometry(1.08, 0.09, 6, 14);
  magmaCrackGeo.rotateX(Math.PI / 2);
  magmaCrackGeo.translate(0, 0.14, 0);
  const magmaCrackMat = new THREE.MeshStandardMaterial({
    color: '#FB923C',
    emissive: '#EA580C',
    emissiveIntensity: 1.45,
    roughness: 0.24,
    metalness: 0.12,
    flatShading: false,
  });
  applyPulsingMagmaShader(magmaCrackMat, pbrTex.magmaTimeUniform);

  // 9. Forage Berry Bushes (Velvet Sheen + Backlit Foliage)
  const bushParts: THREE.BufferGeometry[] = [
    new THREE.IcosahedronGeometry(0.76, 1).translate(0, 0.56, 0),
    new THREE.IcosahedronGeometry(0.56, 1).translate(0.54, 0.44, 0.28),
    new THREE.IcosahedronGeometry(0.54, 1).translate(-0.5, 0.46, -0.24),
    new THREE.IcosahedronGeometry(0.48, 1).translate(0.12, 0.42, -0.52),
  ];
  const bushGeo = mergeStaticGeos(bushParts);
  bakeSmartPropColors(bushGeo, {
    baseHex: '#4FA84B',
    cavityHex: '#286432',
    topHex: '#8AE06C',
    minY: 0,
    maxY: 1.35,
    cavityStrength: 0.55,
    topStrength: 0.42,
  });
  const bushMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    normalMap: pbrTex.leafNormal,
    normalScale: new THREE.Vector2(0.6, 0.6),
    roughness: 0.72,
    metalness: 0.01,
    sheen: 0.42,
    sheenColor: new THREE.Color('#9ED972'),
    sheenRoughness: 0.72,
    flatShading: false,
  });
  applyFoliageTranslucencyShader(
    bushMat,
    0.52,
    '#86EFAC',
    pbrTex.windTimeUniform,
    0.03,
  );

  // 10. Dew-Coated Glossy Berries (Clearcoat Physical Material)
  const berryOffsets: Array<[number, number, number]> = [
    [0.0, 1.18, 0.12],
    [0.52, 0.86, 0.34],
    [-0.48, 0.88, -0.18],
    [0.24, 0.92, -0.46],
    [-0.22, 1.02, 0.44],
  ];
  const fruitGeo = mergeStaticGeos(
    berryOffsets.map(([bx, by, bz]) =>
      new THREE.IcosahedronGeometry(0.18, 1).translate(bx, by, bz),
    ),
  );
  const fruitMat = new THREE.MeshPhysicalMaterial({
    color: '#E63E2E',
    emissive: '#781409',
    emissiveIntensity: 0.42,
    roughness: 0.16,
    metalness: 0.04,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    ior: 1.48,
    flatShading: false,
  });

  disposables.push(
    palmTrunkGeo,
    palmTrunkMat,
    palmCrownGeo,
    palmCrownMat,
    palmCrownDepthMat,
    fernGeo,
    fernMat,
    grassGeo,
    grassMat,
    rockGeos[0],
    rockGeos[1],
    rockGeos[2],
    rockMat,
    monolithGeo,
    monolithMat,
    magmaCrackGeo,
    magmaCrackMat,
    bushGeo,
    bushMat,
    fruitGeo,
    fruitMat,
  );

  return {
    trunkGeo: coniferAsset.trunkGeo,
    trunkMat: coniferAsset.trunkMat,
    canopyGeo: coniferAsset.canopyGeo,
    canopyMat: coniferAsset.canopyMat,
    canopyDepthMat: coniferAsset.canopyDepthMat,
    broadleafTrunkGeo: broadleafAsset.trunkGeo,
    broadleafTrunkMat: broadleafAsset.trunkMat,
    broadleafCanopyGeo: broadleafAsset.canopyGeo,
    broadleafCanopyMat: broadleafAsset.canopyMat,
    broadleafCanopyDepthMat: broadleafAsset.canopyDepthMat,
    palmTrunkGeo,
    palmTrunkMat,
    palmCrownGeo,
    palmCrownMat,
    palmCrownDepthMat,
    fernGeo,
    fernMat,
    grassGeo,
    grassMat,
    rockGeo,
    rockGeos,
    rockMat,
    monolithGeo,
    monolithMat,
    magmaCrackGeo,
    magmaCrackMat,
    bushGeo,
    bushMat,
    fruitGeo,
    fruitMat,
    updatePropShaders: (elapsed: number) => {
      pbrTex.magmaTimeUniform.value = elapsed;
      pbrTex.windTimeUniform.value = elapsed;
    },
  };
}
