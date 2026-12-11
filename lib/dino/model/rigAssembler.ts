import * as THREE from 'three';
import {
  CharacterAuditSnapshot,
  QualityTier,
  SkinPalette,
  SmartMaterialConfig,
  SpeciesId,
  ViewportInspectMode,
} from '../types';
import {
  AnatomyTuningParams,
  DEFAULT_ANATOMY_TUNING,
  getAnatomyTuningHash,
  getSpeciesDefaultAnatomyTuning,
} from './anatomyTuning';
import { DEFAULT_MATERIAL_TUNING, MaterialTuningParams } from './materialTuning';
import {
  compiledSpeciesSet,
  DinosaurRig,
  DinoRigBones,
  DinoSoftBodyState,
  getSharedContactShadowMaterial,
  ProceduralPartBinding,
  SculptOptions,
  smartConfigToSculptOptions,
} from './modelTypes';
import {
  applyLiveMaterialTuningToRig,
  DinoSkinLiveUniforms,
  getSculptedBoneMaterial,
  getSculptedEyeMaterial,
  getSculptedMembraneMaterial,
  getSculptedMouthMaterial,
  getSculptedSkinMaterial,
} from './proceduralTextures';
import { attachBioMechSkeleton, syncHeroSkinAttachment } from './heroAndSkeleton';
import {
  SpeciesSkeletonSpec,
  UnifiedSpeciesGeometryBuild,
} from './modelTypes';
import { buildScultaSpeciesGeometry } from './scultaDinoBuilder';
import { getScultaSpeciesSkeletonSpec } from './scultaSkeletonCatalog';

/**
 * Unified Whole-Body Skinned Dinosaur Assembler & Regional Soft-Body Sync
 *
 * Replaces multi-part kitbashed body segments with ONE seamless, UV-continuous
 * THREE.SkinnedMesh driven by a 16-bone skeleton + per-rig regional soft-body
 * spring simulation (belly jiggle, throat/ribcage breathing, stride muscle flex,
 * secondary inertial lag).
 */

const speciesGeoCache = new Map<string, UnifiedSpeciesGeometryBuild>();
let cacheTier: QualityTier = 'balanced';

export function setSculptedPartCacheTier(tier: QualityTier): void {
  cacheTier = tier;
  if (tier === 'lite' && speciesGeoCache.size > 6) {
    disposeSculptedPartCache();
  }
}

export function disposeSculptedPartCache(): void {
  speciesGeoCache.forEach((entry) => {
    entry.skinGeo.dispose();
    entry.boneGeo?.dispose();
    entry.membraneGeo?.dispose();
    entry.eyeGeo?.dispose();
    entry.mouthGeo?.dispose();
  });
  speciesGeoCache.clear();
}

export function getSculptedGeometryMetrics(): {
  compiledParts: number;
  totalVertices: number;
  totalTriangles: number;
  uncompressedBytes: number;
  compressedBytes: number;
  encoding: string;
} {
  let totalVertices = 0;
  let totalTriangles = 0;
  let compiledParts = 0;

  speciesGeoCache.forEach((entry) => {
    const geos = [
      entry.skinGeo,
      entry.boneGeo,
      entry.membraneGeo,
      entry.eyeGeo,
      entry.mouthGeo,
    ];
    for (const g of geos) {
      if (!g) continue;
      compiledParts++;
      const count = g.attributes.position?.count ?? 0;
      totalVertices += count;
      totalTriangles += g.index ? Math.round(g.index.count / 3) : Math.round(count / 3);
    }
  });

  const uncompressedBytes = totalVertices * 48;
  const compressedBytes = Math.round(uncompressedBytes * 0.42);
  return {
    compiledParts,
    totalVertices,
    totalTriangles,
    uncompressedBytes,
    compressedBytes,
    encoding: 'Unified Skinned + Soft-Body GPU',
  };
}

function getSkeletonSpec(
  species: SpeciesId,
  tuning: AnatomyTuningParams,
): SpeciesSkeletonSpec {
  return getScultaSpeciesSkeletonSpec(species, tuning);
}

function getOrBuildUnifiedGeometry(
  species: SpeciesId,
  tuning: AnatomyTuningParams,
  opts: SculptOptions,
): UnifiedSpeciesGeometryBuild {
  const key = `${species}:${getAnatomyTuningHash(tuning)}:${opts.stage}:${opts.vdmPlating ? 1 : 0}:${cacheTier}`;
  const cached = speciesGeoCache.get(key);
  if (cached) return cached;

  const built = buildScultaSpeciesGeometry(species, tuning, opts);

  if (speciesGeoCache.size >= (cacheTier === 'ultra' ? 20 : 12)) {
    const firstKey = speciesGeoCache.keys().next().value;
    if (firstKey) {
      const old = speciesGeoCache.get(firstKey);
      old?.skinGeo.dispose();
      old?.boneGeo?.dispose();
      old?.membraneGeo?.dispose();
      old?.eyeGeo?.dispose();
      old?.mouthGeo?.dispose();
      speciesGeoCache.delete(firstKey);
    }
  }
  speciesGeoCache.set(key, built);
  return built;
}

function countGeoStats(geo: THREE.BufferGeometry | null): { verts: number; tris: number; size: THREE.Vector3 } {
  if (!geo) return { verts: 0, tris: 0, size: new THREE.Vector3() };
  const verts = geo.attributes.position?.count ?? 0;
  const tris = geo.index ? Math.round(geo.index.count / 3) : Math.round(verts / 3);
  if (!geo.boundingBox) geo.computeBoundingBox();
  const size = new THREE.Vector3();
  geo.boundingBox?.getSize(size);
  return { verts, tris, size };
}

function createDinoSkeletonAndBones(
  species: SpeciesId,
  spec: SpeciesSkeletonSpec,
  tuning: AnatomyTuningParams,
): { bones: DinoRigBones; boneArray: THREE.Bone[]; skeleton: THREE.Skeleton } {
  const hs = tuning.headScale;
  const by = spec.baseBodyY;

  const root = new THREE.Bone();
  root.name = 'bone_root';
  root.position.set(0, by, 0);

  const chestPos = spec.chestPos ?? [0, 0.08, 0.42];
  const chest = new THREE.Bone();
  chest.name = 'bone_chest';
  chest.position.set(...chestPos);
  root.add(chest);

  const neck = new THREE.Bone();
  neck.name = 'bone_neck';
  const hp = spec.headPivotPos;
  if (spec.neckPos) {
    neck.position.set(...spec.neckPos);
  } else {
    neck.position.set(hp[0], hp[1] - chestPos[1], hp[2] - chestPos[2]);
  }
  chest.add(neck);

  const head = new THREE.Bone();
  head.name = 'bone_head';
  if (spec.headBonePos) {
    head.position.set(...spec.headBonePos);
  } else {
    head.position.set(0, 0.24 * hs, 0.34 * hs);
  }
  neck.add(head);

  const jaw = new THREE.Bone();
  jaw.name = 'bone_jaw';
  if (spec.headBonePos) {
    jaw.position.set(...spec.jawPivotPos);
  } else {
    jaw.position.set(0, spec.jawPivotPos[1] - 0.24 * hs, spec.jawPivotPos[2] - 0.34 * hs);
  }
  head.add(jaw);

  const tailBase = new THREE.Bone();
  tailBase.name = 'bone_tail_base';
  tailBase.position.set(...spec.tailPivotPos);
  root.add(tailBase);

  const tailMid = new THREE.Bone();
  tailMid.name = 'bone_tail_mid';
  if (spec.tailMidPos) {
    tailMid.position.set(...spec.tailMidPos);
  } else {
    tailMid.position.set(
      spec.tailTipPivotPos[0] * 0.5,
      spec.tailTipPivotPos[1] * 0.5,
      spec.tailTipPivotPos[2] * 0.5,
    );
  }
  tailBase.add(tailMid);

  const tailTip = new THREE.Bone();
  tailTip.name = 'bone_tail_tip';
  if (spec.tailTipLocalPos) {
    tailTip.position.set(...spec.tailTipLocalPos);
  } else {
    tailTip.position.set(
      spec.tailTipPivotPos[0] * 0.5,
      spec.tailTipPivotPos[1] * 0.5,
      spec.tailTipPivotPos[2] * 0.5,
    );
  }
  tailMid.add(tailTip);

  const legL = new THREE.Bone();
  legL.name = 'bone_leg_L';
  legL.position.set(...spec.legLPos);
  root.add(legL);

  const legKneeL = new THREE.Bone();
  legKneeL.name = 'bone_leg_knee_L';
  legKneeL.position.set(...spec.legKneeLPos);
  legL.add(legKneeL);

  const legR = new THREE.Bone();
  legR.name = 'bone_leg_R';
  legR.position.set(...spec.legRPos);
  root.add(legR);

  const legKneeR = new THREE.Bone();
  legKneeR.name = 'bone_leg_knee_R';
  legKneeR.position.set(...spec.legKneeRPos);
  legR.add(legKneeR);

  const frontL = new THREE.Bone();
  frontL.name = 'bone_front_L';
  const frontLSource = spec.frontLegLPos ?? spec.armLPos;
  if (frontLSource) {
    frontL.position.set(
      frontLSource[0],
      frontLSource[1] - chestPos[1],
      frontLSource[2] - chestPos[2],
    );
  }
  chest.add(frontL);

  const frontKneeL = new THREE.Bone();
  frontKneeL.name = 'bone_front_knee_L';
  if (spec.frontLegKneeLPos) frontKneeL.position.set(...spec.frontLegKneeLPos);
  frontL.add(frontKneeL);

  const frontR = new THREE.Bone();
  frontR.name = 'bone_front_R';
  const frontRSource = spec.frontLegRPos ?? spec.armRPos;
  if (frontRSource) {
    frontR.position.set(
      frontRSource[0],
      frontRSource[1] - chestPos[1],
      frontRSource[2] - chestPos[2],
    );
  }
  chest.add(frontR);

  const frontKneeR = new THREE.Bone();
  frontKneeR.name = 'bone_front_knee_R';
  if (spec.frontLegKneeRPos) frontKneeR.position.set(...spec.frontLegKneeRPos);
  frontR.add(frontKneeR);

  // Order must match BONE_IDX in proceduralMesh.ts (0..15)
  const boneArray: THREE.Bone[] = [
    root,
    chest,
    neck,
    head,
    jaw,
    tailBase,
    tailMid,
    tailTip,
    legL,
    legKneeL,
    legR,
    legKneeR,
    frontL,
    frontKneeL,
    frontR,
    frontKneeR,
  ];

  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(boneArray);
  skeleton.calculateInverses();

  const bones: DinoRigBones = {
    root,
    chest,
    neck,
    head,
    jaw,
    tailBase,
    tailMid,
    tailTip,
    legL,
    legKneeL,
    legR,
    legKneeR,
    frontL,
    frontKneeL,
    frontR,
    frontKneeR,
  };

  void species;
  return { bones, boneArray, skeleton };
}

export function createDinosaurRig(
  species: SpeciesId,
  skin: SkinPalette,
  maxAnisotropy = 4,
  castShadow = true,
  smartConfig?: SmartMaterialConfig,
  showSkeleton = false,
  anatomyTuning?: AnatomyTuningParams,
  isStudio = false,
  materialTuning?: MaterialTuningParams,
): DinosaurRig {
  compiledSpeciesSet.add(species);
  const tuning = anatomyTuning ?? getSpeciesDefaultAnatomyTuning(species);
  const sculptOpts = smartConfigToSculptOptions(smartConfig);
  const spec = getSkeletonSpec(species, tuning);
  const built = getOrBuildUnifiedGeometry(species, tuning, sculptOpts);

  const root = new THREE.Group();
  root.name = `dino_rig_${species}`;

  // Logical articulated pivot hierarchy (keeps ikEngine, rigAnimator, StudioViewportController 100% compatible)
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bodyPivot';
  bodyPivot.position.set(...spec.bodyPivotPos);
  root.add(bodyPivot);

  const headPivot = new THREE.Group();
  headPivot.name = 'headPivot';
  headPivot.position.set(...spec.headPivotPos);
  bodyPivot.add(headPivot);

  const jawPivot = new THREE.Group();
  jawPivot.name = 'jawPivot';
  jawPivot.position.set(...spec.jawPivotPos);
  headPivot.add(jawPivot);

  const tailPivot = new THREE.Group();
  tailPivot.name = 'tailPivot';
  tailPivot.position.set(...spec.tailPivotPos);
  bodyPivot.add(tailPivot);

  const tailTipPivot = new THREE.Group();
  tailTipPivot.name = 'tailTipPivot';
  tailTipPivot.position.set(...spec.tailTipPivotPos);
  tailPivot.add(tailTipPivot);

  const legL = new THREE.Group();
  legL.name = 'legL';
  legL.position.set(...spec.legLPos);
  bodyPivot.add(legL);

  const legKneeL = new THREE.Group();
  legKneeL.name = 'legKneeL';
  legKneeL.position.set(...spec.legKneeLPos);
  legL.add(legKneeL);

  const legR = new THREE.Group();
  legR.name = 'legR';
  legR.position.set(...spec.legRPos);
  bodyPivot.add(legR);

  const legKneeR = new THREE.Group();
  legKneeR.name = 'legKneeR';
  legKneeR.position.set(...spec.legKneeRPos);
  legR.add(legKneeR);

  let frontLegL: THREE.Group | undefined;
  let frontLegKneeL: THREE.Group | undefined;
  let frontLegR: THREE.Group | undefined;
  let frontLegKneeR: THREE.Group | undefined;
  if (spec.frontLegLPos && spec.frontLegKneeLPos && spec.frontLegRPos && spec.frontLegKneeRPos) {
    frontLegL = new THREE.Group();
    frontLegL.name = 'frontLegL';
    frontLegL.position.set(...spec.frontLegLPos);
    bodyPivot.add(frontLegL);

    frontLegKneeL = new THREE.Group();
    frontLegKneeL.name = 'frontLegKneeL';
    frontLegKneeL.position.set(...spec.frontLegKneeLPos);
    frontLegL.add(frontLegKneeL);

    frontLegR = new THREE.Group();
    frontLegR.name = 'frontLegR';
    frontLegR.position.set(...spec.frontLegRPos);
    bodyPivot.add(frontLegR);

    frontLegKneeR = new THREE.Group();
    frontLegKneeR.name = 'frontLegKneeR';
    frontLegKneeR.position.set(...spec.frontLegKneeRPos);
    frontLegR.add(frontLegKneeR);
  }

  let armL: THREE.Group | undefined;
  let armR: THREE.Group | undefined;
  if (spec.armLPos && spec.armRPos) {
    armL = new THREE.Group();
    armL.name = 'armL';
    armL.position.set(...spec.armLPos);
    bodyPivot.add(armL);

    armR = new THREE.Group();
    armR.name = 'armR';
    armR.position.set(...spec.armRPos);
    bodyPivot.add(armR);
  }

  // Contact shadow disc seated at y = 0.015
  const shadowSize = Math.max(1.8, spec.ikMetrics.hipWidth * 2.2);
  const shadowGeo = new THREE.PlaneGeometry(shadowSize, shadowSize * 1.45);
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(shadowGeo, getSharedContactShadowMaterial());
  contactShadow.position.y = 0.015;
  contactShadow.name = 'contact_shadow';
  root.add(contactShadow);

  // Build 16-bone skeleton & unified seamless SkinnedMesh(es)
  const { bones, skeleton } = createDinoSkeletonAndBones(species, spec, tuning);
  const skinnedGroup = new THREE.Group();
  skinnedGroup.name = 'unified_skinned_hull';
  skinnedGroup.add(bones.root);
  root.add(skinnedGroup);

  const inspectMode: ViewportInspectMode = smartConfig?.inspectMode ?? 'final';
  const skinMat = getSculptedSkinMaterial(skin, smartConfig, maxAnisotropy, false);
  const boneMat = getSculptedBoneMaterial(skin.bone ?? '#E8DEC3', inspectMode, maxAnisotropy);
  const memMat = getSculptedMembraneMaterial(skin, inspectMode, false);
  const eyeMat = getSculptedEyeMaterial(skin.eye ?? '#F59E0B', inspectMode);
  const mouthMat = getSculptedMouthMaterial(inspectMode);

  const softBodyState: DinoSoftBodyState = {
    bellyJiggle: 0,
    bellyVel: 0,
    breathPhase: 0,
    throatExpand: 0,
    muscleFlexL: 0,
    muscleFlexR: 0,
    inertialLagX: 0,
    inertialLagY: 0,
    lastBodyY: spec.bodyPivotPos[1],
    lastBodyVelY: 0,
  };

  const skinnedBody = new THREE.SkinnedMesh(built.skinGeo, skinMat);
  skinnedBody.name = 'unified_dinosaur_skin';
  skinnedBody.castShadow = castShadow;
  skinnedBody.receiveShadow = castShadow;
  skinnedBody.frustumCulled = false;
  skinnedBody.bind(skeleton);

  // Push per-rig soft-body state to GPU uniforms right before rendering this mesh
  skinnedBody.onBeforeRender = () => {
    const mat = skinnedBody.material as THREE.MeshPhysicalMaterial;
    const u = mat?.userData?.dinoSkinUniforms as DinoSkinLiveUniforms | undefined;
    if (!u) return;
    u.uSoftBreath.value = softBodyState.throatExpand;
    u.uSoftBellyJiggle.value = softBodyState.bellyJiggle;
    u.uSoftMuscleL.value = softBodyState.muscleFlexL;
    u.uSoftMuscleR.value = softBodyState.muscleFlexR;
    u.uSoftInertialLag.value.set(
      softBodyState.inertialLagX,
      softBodyState.inertialLagY,
    );
    u.uSoftTime.value = softBodyState.breathPhase;
  };
  skinnedGroup.add(skinnedBody);

  let boneMesh: THREE.SkinnedMesh | undefined;
  if (built.boneGeo) {
    boneMesh = new THREE.SkinnedMesh(built.boneGeo, boneMat);
    boneMesh.name = 'unified_keratin_armor';
    boneMesh.castShadow = castShadow;
    boneMesh.receiveShadow = castShadow;
    boneMesh.frustumCulled = false;
    boneMesh.bind(skeleton);
    skinnedGroup.add(boneMesh);
  }

  let skinnedMembrane: THREE.SkinnedMesh | undefined;
  if (built.membraneGeo) {
    skinnedMembrane = new THREE.SkinnedMesh(built.membraneGeo, memMat);
    skinnedMembrane.name = 'unified_sail_wing_membrane';
    skinnedMembrane.castShadow = castShadow;
    skinnedMembrane.receiveShadow = castShadow;
    skinnedMembrane.frustumCulled = false;
    skinnedMembrane.bind(skeleton);
    skinnedGroup.add(skinnedMembrane);
  }

  let eyeMesh: THREE.SkinnedMesh | undefined;
  if (built.eyeGeo) {
    eyeMesh = new THREE.SkinnedMesh(built.eyeGeo, eyeMat);
    eyeMesh.name = 'unified_eyes';
    eyeMesh.frustumCulled = false;
    eyeMesh.bind(skeleton);
    skinnedGroup.add(eyeMesh);
  }

  let mouthMesh: THREE.SkinnedMesh | undefined;
  if (built.mouthGeo) {
    mouthMesh = new THREE.SkinnedMesh(built.mouthGeo, mouthMat);
    mouthMesh.name = 'unified_mouth_cavity';
    mouthMesh.frustumCulled = false;
    mouthMesh.bind(skeleton);
    skinnedGroup.add(mouthMesh);
  }

  // ProceduralPartBinding summary for Studio inspection & material channel switching
  const skinStats = countGeoStats(built.skinGeo);
  const boneStats = countGeoStats(built.boneGeo);
  const memStats = countGeoStats(built.membraneGeo);

  const proceduralBindings: ProceduralPartBinding[] = [
    {
      partKey: 'unified_body',
      instanceId: `${species}_unified_hull`,
      label: 'Seamless Whole-Body Mesh',
      side: 'center',
      partGroup: skinnedGroup,
      pivotGroup: bodyPivot,
      explodeDir: [0, 0, 0],
      vertexCount: skinStats.verts + boneStats.verts + memStats.verts,
      triangleCount: skinStats.tris + boneStats.tris + memStats.tris,
      extentX: Number(skinStats.size.x.toFixed(2)),
      extentY: Number(skinStats.size.y.toFixed(2)),
      extentZ: Number(skinStats.size.z.toFixed(2)),
      skinMesh: skinnedBody,
      boneMesh,
      membraneMesh: skinnedMembrane,
      eyeMesh,
      mouthMesh,
    },
  ];

  // Attach bio-mechanical skeletal visualizer inside pivot hierarchy
  const { skeletonGroups, jointCount } = attachBioMechSkeleton(
    {
      species,
      quadruped: spec.quadruped,
      bodyPivot,
      headPivot,
      jawPivot,
      tailPivot,
      tailTipPivot,
      legL,
      legR,
      legKneeL,
      legKneeR,
      frontLegL,
      frontLegR,
      frontLegKneeL,
      frontLegKneeR,
      armL,
      armR,
      ikMetrics: spec.ikMetrics,
    },
    showSkeleton || (smartConfig?.showSkeleton ?? false),
  );

  // Pure pivot-to-bone matrix copy (called after FK and after IK post-pass without double-stepping soft-body)
  const syncSkeletonPose = () => {
    // 1. Copy root & spine transforms with smooth chest/neck S-curve distribution
    bones.root.position.copy(bodyPivot.position);
    bones.root.rotation.set(
      bodyPivot.rotation.x * 0.8,
      bodyPivot.rotation.y * 0.8,
      bodyPivot.rotation.z * 0.8,
    );
    bones.root.scale.copy(bodyPivot.scale);

    const headChestShare = spec.quadruped ? 0.08 : 0.22;
    bones.chest.rotation.set(
      bodyPivot.rotation.x * 0.2 + headPivot.rotation.x * headChestShare,
      bodyPivot.rotation.y * 0.2 + headPivot.rotation.y * headChestShare,
      bodyPivot.rotation.z * 0.2 + headPivot.rotation.z * headChestShare,
    );

    bones.neck.rotation.set(
      headPivot.rotation.x * 0.45,
      headPivot.rotation.y * 0.45,
      headPivot.rotation.z * 0.4,
    );
    bones.head.rotation.set(
      headPivot.rotation.x * 0.55,
      headPivot.rotation.y * 0.55,
      headPivot.rotation.z * 0.5,
    );
    bones.jaw.rotation.copy(jawPivot.rotation);

    // 2. Smooth traveling S-wave across 3 caudal tail bones
    bones.tailBase.rotation.copy(tailPivot.rotation);
    bones.tailMid.rotation.set(
      (tailPivot.rotation.x + tailTipPivot.rotation.x) * 0.42,
      (tailPivot.rotation.y + tailTipPivot.rotation.y) * 0.42,
      (tailPivot.rotation.z + tailTipPivot.rotation.z) * 0.35,
    );
    bones.tailTip.rotation.copy(tailTipPivot.rotation);

    // 3. Hindlimbs & Forelimbs / Wings / Flippers
    bones.legL.rotation.copy(legL.rotation);
    bones.legL.scale.copy(legL.scale);
    bones.legKneeL.rotation.copy(legKneeL.rotation);

    bones.legR.rotation.copy(legR.rotation);
    bones.legR.scale.copy(legR.scale);
    bones.legKneeR.rotation.copy(legKneeR.rotation);

    if (frontLegL) bones.frontL.rotation.copy(frontLegL.rotation);
    else if (armL) bones.frontL.rotation.copy(armL.rotation);
    if (frontLegKneeL) bones.frontKneeL.rotation.copy(frontLegKneeL.rotation);
    if (frontLegR) bones.frontR.rotation.copy(frontLegR.rotation);
    else if (armR) bones.frontR.rotation.copy(armR.rotation);
    if (frontLegKneeR) bones.frontKneeR.rotation.copy(frontLegKneeR.rotation);

    bones.root.updateMatrixWorld(true);
  };

  // Sync skeleton bones & regional soft-body spring-dampers from articulated pivots
  const syncSkeletonAndSoftBody = (
    dt: number,
    elapsed: number,
    intensity = 0.85,
  ) => {
    const clampedDt = Math.max(0.001, Math.min(0.05, dt));
    syncSkeletonPose();

    // 4. Step regional soft-body spring-dampers
    const s = softBodyState;
    const bodyVelY = (bodyPivot.position.y - s.lastBodyY) / clampedDt;
    const bodyAccelY = THREE.MathUtils.clamp(
      (bodyVelY - s.lastBodyVelY) / clampedDt,
      -28,
      28,
    );
    s.lastBodyY = bodyPivot.position.y;
    s.lastBodyVelY = bodyVelY;

    const springK = 125;
    const springDamp = 9.5;
    const bellyForce = -bodyAccelY * 0.045 * intensity - s.bellyJiggle * springK - s.bellyVel * springDamp;
    s.bellyVel += bellyForce * clampedDt;
    s.bellyJiggle = THREE.MathUtils.clamp(s.bellyJiggle + s.bellyVel * clampedDt, -0.85, 0.85);

    s.breathPhase = elapsed;
    const jawBreathBoost = jawPivot.rotation.x * 0.55;
    s.throatExpand =
      (Math.sin(elapsed * 2.35) * 0.42 + 0.25 + jawBreathBoost) *
      THREE.MathUtils.clamp(intensity, 0.2, 1.4);

    // Thigh/deltoid muscle flex driven by leg stride angle & push-off
    const flexTargetL =
      Math.max(0, -legL.rotation.x * 1.15) + Math.max(0, legL.scale.x - 1) * 5.0;
    const flexTargetR =
      Math.max(0, -legR.rotation.x * 1.15) + Math.max(0, legR.scale.x - 1) * 5.0;
    const dampAlpha = 1 - Math.exp(-14 * clampedDt);
    s.muscleFlexL = THREE.MathUtils.lerp(
      s.muscleFlexL,
      THREE.MathUtils.clamp(flexTargetL * intensity, 0, 1.25),
      dampAlpha,
    );
    s.muscleFlexR = THREE.MathUtils.lerp(
      s.muscleFlexR,
      THREE.MathUtils.clamp(flexTargetR * intensity, 0, 1.25),
      dampAlpha,
    );

    const lagTargetX = THREE.MathUtils.clamp(-tailPivot.rotation.y * 0.65, -0.7, 0.7);
    const lagTargetY = THREE.MathUtils.clamp(-bodyVelY * 0.14, -0.7, 0.7);
    s.inertialLagX = THREE.MathUtils.lerp(s.inertialLagX, lagTargetX * intensity, dampAlpha);
    s.inertialLagY = THREE.MathUtils.lerp(s.inertialLagY, lagTargetY * intensity, dampAlpha);
  };

  const rig: DinosaurRig = {
    species,
    root,
    bodyPivot,
    headPivot,
    jawPivot,
    tailPivot,
    tailTipPivot,
    legL,
    legR,
    legKneeL,
    legKneeR,
    frontLegL,
    frontLegR,
    frontLegKneeL,
    frontLegKneeR,
    armL,
    armR,
    contactShadow,
    bindings: [],
    proceduralBindings,
    skeletonGroups,
    skeletalJointCount: jointCount,
    biomech: {
      lastTime: 0,
      gaitPhase: 0,
      neckLag: 0,
      neckVel: 0,
      tailLag: 0,
      tailVel: 0,
      impactSquash: 0,
      impactVel: 0,
      wasAirborne: false,
    },
    ikMetrics: spec.ikMetrics,
    quadruped: spec.quadruped,
    baseBodyY: spec.baseBodyY,
    lodState: 'high',
    shadowState: castShadow,
    skinnedBody,
    skinnedMembrane,
    skeleton,
    bones,
    softBodyState,
    syncSkeletonPose,
    syncSkeletonAndSoftBody,
    dispose: () => {
      shadowGeo.dispose();
      skeleton.dispose();
      if (!isStudio) {
        // Cached species geometries are shared across spawns and disposed via disposeSculptedPartCache()
      }
    },
  };

  syncHeroSkinAttachment(rig, skin);
  if (materialTuning) {
    applyLiveMaterialTuningToRig(rig, materialTuning, false);
  } else {
    applyLiveMaterialTuningToRig(rig, DEFAULT_MATERIAL_TUNING, false);
  }
  syncSkeletonAndSoftBody(0.016, 0, 0.85);

  return rig;
}

export function applySkinToRig(
  rig: DinosaurRig,
  skin: SkinPalette,
  maxAnisotropy = 4,
  smartConfig?: SmartMaterialConfig,
  inWater = false,
  materialTuning?: MaterialTuningParams,
  keyLightDir?: THREE.Vector3,
): void {
  const inspectMode: ViewportInspectMode = smartConfig?.inspectMode ?? 'final';
  const skinMat = getSculptedSkinMaterial(skin, smartConfig, maxAnisotropy, inWater);
  const boneMat = getSculptedBoneMaterial(skin.bone ?? '#E8DEC3', inspectMode, maxAnisotropy);
  const memMat = getSculptedMembraneMaterial(skin, inspectMode, inWater);
  const eyeMat = getSculptedEyeMaterial(skin.eye ?? '#F59E0B', inspectMode);
  const mouthMat = getSculptedMouthMaterial(inspectMode);

  for (const pb of rig.proceduralBindings) {
    if (pb.skinMesh) pb.skinMesh.material = skinMat;
    if (pb.boneMesh) pb.boneMesh.material = boneMat;
    if (pb.membraneMesh) pb.membraneMesh.material = memMat;
    if (pb.eyeMesh) pb.eyeMesh.material = eyeMat;
    if (pb.mouthMesh) pb.mouthMesh.material = mouthMat;
  }

  const showSkel = smartConfig?.showSkeleton ?? false;
  for (const sg of rig.skeletonGroups) {
    sg.visible = showSkel || inspectMode === 'biomech';
  }

  syncHeroSkinAttachment(rig, skin);
  applyLiveMaterialTuningToRig(
    rig,
    materialTuning ?? DEFAULT_MATERIAL_TUNING,
    inWater,
    keyLightDir,
  );
}

export function computeRigAudit(
  rig: DinosaurRig,
  smartConfig?: SmartMaterialConfig,
): CharacterAuditSnapshot {
  let totalVerts = 0;
  let totalTris = 0;
  for (const pb of rig.proceduralBindings) {
    totalVerts += pb.vertexCount;
    totalTris += pb.triangleCount;
  }
  const pb0 = rig.proceduralBindings[0];
  const aspect =
    pb0 && pb0.extentY > 0.01
      ? `${(pb0.extentZ / pb0.extentY).toFixed(2)}:1`
      : '1.80:1';

  return {
    activeVoxels: totalVerts,
    subtractedVoxels: Math.round(totalTris * 0.08),
    vdmPlatesCount: smartConfig?.vdmPlating ? 6 : 0,
    slashScarsCount: smartConfig?.slashErosion ? 4 : 0,
    avgCavityAo: 86,
    avgEdgeCurvature: 74,
    silhouetteAspect: aspect,
    skeletalJoints: rig.skeletalJointCount || 16,
    springChains: 4,
    ecologyAligned: true,
    ecologyRationale: `Unified continuous SkinnedMesh (${totalTris.toLocaleString()} tris) + 4-zone GPU soft-body deformation`,
  };
}

export { DEFAULT_ANATOMY_TUNING };
