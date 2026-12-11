import * as THREE from 'three';
import {
  CharacterAuditSnapshot,
  ECOLOGY_PRESETS,
  SkinPalette,
  SmartMaterialConfig,
  SPECIES_DEFAULT_ECOLOGY,
  SpeciesId,
} from '../types';
import {
  createSpriteStackMesh,
  getVoxelOperatorKey,
  rebindSpriteStackPalette,
  skinToSlicePalette,
  SliceGrid,
  SpriteStackPartBinding,
} from '../spriteStack';
import {
  AnatomyTuningParams,
  loadSpeciesAnatomyTuning,
  normalizeAnatomyTuning,
} from './anatomyTuning';
import {
  compiledSpeciesSet,
  DinosaurRig,
  getSculptKey,
  getSharedContactShadowMaterial,
  ProceduralPartBinding,
  RigIkMetrics,
  smartConfigToSculptOptions,
} from './modelTypes';
import {
  applyLiveMaterialTuningToRig,
  getSculptedBoneMaterial,
  getSculptedEyeMaterial,
  getSculptedMembraneMaterial,
  getSculptedMouthMaterial,
  getSculptedSkinMaterial,
} from './proceduralTextures';
import {
  loadSpeciesMaterialTuning,
  MaterialTuningParams,
  normalizeMaterialTuning,
} from './materialTuning';
import {
  disposeSculptedPartGeo,
  getSculptedRaptorArm,
  getSculptedRaptorBody,
  getSculptedRaptorHead,
  getSculptedRaptorJaw,
  getSculptedRaptorLegLower,
  getSculptedRaptorLegUpper,
  getSculptedRaptorTailBase,
  getSculptedRaptorTailTip,
  getSculptedSpinoArm,
  getSculptedSpinoBody,
  getSculptedSpinoHead,
  getSculptedSpinoJaw,
  getSculptedSpinoLegLower,
  getSculptedSpinoLegUpper,
  getSculptedSpinoTailBase,
  getSculptedSpinoTailTip,
  getSculptedTrexArm,
  getSculptedTrexBody,
  getSculptedTrexHead,
  getSculptedTrexJaw,
  getSculptedTrexLegLower,
  getSculptedTrexLegUpper,
  getSculptedTrexTailBase,
  getSculptedTrexTailTip,
  getSculptedTrikeBody,
  getSculptedTrikeHead,
  getSculptedTrikeJaw,
  getSculptedTrikeLegLower,
  getSculptedTrikeLegUpper,
  getSculptedTrikeTailBase,
  getSculptedTrikeTailTip,
  SculptedPartGeo,
} from './sculptedLandSpecies';
import {
  getSculptedAquaFlipperLower,
  getSculptedAquaFlipperUpper,
  getSculptedMosaBody,
  getSculptedMosaHead,
  getSculptedMosaJaw,
  getSculptedMosaTailBase,
  getSculptedMosaTailTip,
  getSculptedPlesioBody,
  getSculptedPlesioHead,
  getSculptedPlesioJaw,
  getSculptedPlesioTailBase,
  getSculptedPlesioTailTip,
  getSculptedPteraBody,
  getSculptedPteraHead,
  getSculptedPteraJaw,
  getSculptedPteraLegLower,
  getSculptedPteraTail,
  getSculptedPteraWingInner,
  getSculptedPteraWingOuter,
  getSculptedQuetzalBody,
  getSculptedQuetzalHead,
  getSculptedQuetzalJaw,
} from './sculptedSkyAquaSpecies';
import {
  buildRaptorArm,
  buildRaptorBody,
  buildRaptorHead,
  buildRaptorJaw,
  buildRaptorLegLower,
  buildRaptorLegUpper,
  buildRaptorTailBase,
  buildRaptorTailTip,
  buildTrexArm,
  buildTrexBody,
  buildTrexHead,
  buildTrexJaw,
  buildTrexLegLower,
  buildTrexLegUpper,
  buildTrexTailBase,
  buildTrexTailTip,
} from './speciesBipeds';
import {
  buildSpinoArm,
  buildSpinoBody,
  buildSpinoHead,
  buildSpinoJaw,
  buildSpinoLegLower,
  buildSpinoLegUpper,
  buildSpinoTailBase,
  buildSpinoTailTip,
  buildTriceratopsBody,
  buildTriceratopsHead,
  buildTriceratopsJaw,
  buildTriceratopsLegLower,
  buildTriceratopsLegUpper,
  buildTriceratopsTailBase,
  buildTriceratopsTailTip,
} from './speciesHeavy';
import {
  buildPteranodonBody,
  buildPteranodonHead,
  buildPteranodonJaw,
  buildPteranodonLegLower,
  buildPteranodonTail,
  buildPteranodonWingInner,
  buildPteranodonWingOuter,
  buildQuetzalBody,
  buildQuetzalHead,
  buildQuetzalJaw,
} from './speciesSky';
import {
  buildAquaticFlipperLower,
  buildAquaticFlipperUpper,
  buildMosasaurusBody,
  buildMosasaurusHead,
  buildMosasaurusJaw,
  buildMosasaurusTailBase,
  buildMosasaurusTailTip,
  buildPlesiosaurusBody,
  buildPlesiosaurusHead,
  buildPlesiosaurusJaw,
  buildPlesiosaurusTailBase,
  buildPlesiosaurusTailTip,
} from './speciesAquatic';
import {
  attachBioMechSkeleton,
  setRigSkeletonVisible,
  syncHeroSkinAttachment,
} from './heroAndSkeleton';

type SculptedBuilderFn = (
  tuning: AnatomyTuningParams,
  skipCache: boolean,
) => SculptedPartGeo;

const SCULPTED_PART_BUILDERS: Record<string, SculptedBuilderFn> = {
  trex_body: getSculptedTrexBody,
  trex_head: getSculptedTrexHead,
  trex_jaw: getSculptedTrexJaw,
  trex_arm: getSculptedTrexArm,
  trex_leg_upper: getSculptedTrexLegUpper,
  trex_leg_lower: getSculptedTrexLegLower,
  trex_tail_base: getSculptedTrexTailBase,
  trex_tail_tip: getSculptedTrexTailTip,
  raptor_body: getSculptedRaptorBody,
  raptor_head: getSculptedRaptorHead,
  raptor_jaw: getSculptedRaptorJaw,
  raptor_arm: getSculptedRaptorArm,
  raptor_leg_upper: getSculptedRaptorLegUpper,
  raptor_leg_lower_l: (t, s) => getSculptedRaptorLegLower(false, t, s),
  raptor_leg_lower_r: (t, s) => getSculptedRaptorLegLower(true, t, s),
  raptor_tail_base: getSculptedRaptorTailBase,
  raptor_tail_tip: getSculptedRaptorTailTip,
  trike_body: getSculptedTrikeBody,
  trike_head: getSculptedTrikeHead,
  trike_jaw: getSculptedTrikeJaw,
  trike_leg_upper: getSculptedTrikeLegUpper,
  trike_leg_lower: getSculptedTrikeLegLower,
  trike_tail_base: getSculptedTrikeTailBase,
  trike_tail_tip: getSculptedTrikeTailTip,
  spino_body: getSculptedSpinoBody,
  spino_head: getSculptedSpinoHead,
  spino_jaw: getSculptedSpinoJaw,
  spino_arm: getSculptedSpinoArm,
  spino_leg_upper: getSculptedSpinoLegUpper,
  spino_leg_lower: getSculptedSpinoLegLower,
  spino_tail_base: getSculptedSpinoTailBase,
  spino_tail_tip: getSculptedSpinoTailTip,
  ptera_body: getSculptedPteraBody,
  ptera_head: getSculptedPteraHead,
  ptera_jaw: getSculptedPteraJaw,
  ptera_wing_inner_l: (t, s) => getSculptedPteraWingInner(false, t, s),
  ptera_wing_inner_r: (t, s) => getSculptedPteraWingInner(true, t, s),
  ptera_wing_outer_l: (t, s) => getSculptedPteraWingOuter(false, t, s),
  ptera_wing_outer_r: (t, s) => getSculptedPteraWingOuter(true, t, s),
  ptera_leg_lower: (t, s) => getSculptedPteraLegLower(1.0, t, s),
  quetzal_leg_lower: (t, s) => getSculptedPteraLegLower(1.4, t, s),
  ptera_tail: getSculptedPteraTail,
  quetzal_body: getSculptedQuetzalBody,
  quetzal_head: getSculptedQuetzalHead,
  quetzal_jaw: getSculptedQuetzalJaw,
  mosa_body: getSculptedMosaBody,
  mosa_head: getSculptedMosaHead,
  mosa_jaw: getSculptedMosaJaw,
  aqua_flipper_upper_l: (t, s) => getSculptedAquaFlipperUpper(false, t, s),
  aqua_flipper_upper_r: (t, s) => getSculptedAquaFlipperUpper(true, t, s),
  aqua_flipper_lower_l: (t, s) => getSculptedAquaFlipperLower(false, t, s),
  aqua_flipper_lower_r: (t, s) => getSculptedAquaFlipperLower(true, t, s),
  mosa_tail_base: getSculptedMosaTailBase,
  mosa_tail_tip: getSculptedMosaTailTip,
  plesio_body: getSculptedPlesioBody,
  plesio_head: getSculptedPlesioHead,
  plesio_jaw: getSculptedPlesioJaw,
  plesio_tail_base: getSculptedPlesioTailBase,
  plesio_tail_tip: getSculptedPlesioTailTip,
};

interface PartAttachMeta {
  instanceId: string;
  label: string;
  side: 'center' | 'left' | 'right';
  explodeDir: [number, number, number];
}

export function applySkinToRig(
  rig: DinosaurRig,
  skin: SkinPalette,
  maxAnisotropy: number,
  smartCfg?: SmartMaterialConfig,
  inWater = false,
  materialOverride?: MaterialTuningParams,
  keyLightDir?: THREE.Vector3,
): void {
  if (rig.proceduralBindings.length > 0) {
    const inspect = smartCfg?.inspectMode ?? 'final';
    const skinMat = getSculptedSkinMaterial(skin, smartCfg, maxAnisotropy, inWater);
    const boneMat = getSculptedBoneMaterial(
      skin.bone ?? '#E6DAC2',
      inspect,
      maxAnisotropy,
    );
    const membraneMat = getSculptedMembraneMaterial(skin, inspect, inWater);
    const eyeMat = getSculptedEyeMaterial(skin.eye, inspect);
    const mouthMat = getSculptedMouthMaterial(inspect);

    for (let i = 0; i < rig.proceduralBindings.length; i++) {
      const pb = rig.proceduralBindings[i];
      if (pb.skinMesh) pb.skinMesh.material = skinMat;
      if (pb.boneMesh) pb.boneMesh.material = boneMat;
      if (pb.membraneMesh) pb.membraneMesh.material = membraneMat;
      if (pb.eyeMesh) pb.eyeMesh.material = eyeMat;
      if (pb.mouthMesh) pb.mouthMesh.material = mouthMat;
    }

    if (inspect === 'final') {
      const matTuning = materialOverride
        ? normalizeMaterialTuning(materialOverride)
        : loadSpeciesMaterialTuning(rig.species);
      applyLiveMaterialTuningToRig(rig, matTuning, inWater, keyLightDir);
    }
  }
  if (rig.bindings.length > 0) {
    rebindSpriteStackPalette(
      rig.bindings,
      skinToSlicePalette(skin),
      smartCfg,
      maxAnisotropy,
      inWater,
    );
  }
  syncHeroSkinAttachment(rig, skin);
  if (smartCfg) {
    setRigSkeletonVisible(
      rig,
      smartCfg.showSkeleton || smartCfg.inspectMode === 'biomech',
    );
  }
}

export function computeRigAudit(
  rig: DinosaurRig,
  smartCfg: SmartMaterialConfig,
): CharacterAuditSnapshot {
  let activeVoxels = 0;
  let subtractedVoxels = 0;
  let vdmPlatesCount = 0;
  let slashScarsCount = 0;
  let aoSum = 0;
  let curvSum = 0;
  let partCount = 0;
  let maxY = 0.01;
  let totalLen = 0.01;

  if (rig.proceduralBindings.length > 0) {
    for (let i = 0; i < rig.proceduralBindings.length; i++) {
      const pb = rig.proceduralBindings[i];
      activeVoxels += pb.triangleCount;
      partCount++;
      if (pb.extentY > maxY) maxY = pb.extentY;
      if (
        pb.partKey.includes('body') ||
        pb.partKey.includes('head') ||
        pb.partKey.includes('tail')
      ) {
        totalLen += pb.extentZ * 0.78;
      }
    }
    vdmPlatesCount = Math.max(8, partCount * 2);
    aoSum = 0.86 * partCount;
    curvSum = 0.8 * partCount;
  } else {
    for (let i = 0; i < rig.bindings.length; i++) {
      const c = rig.bindings[i].compiled;
      activeVoxels += c.voxelCount;
      subtractedVoxels += c.subtractedVoxels;
      vdmPlatesCount += c.vdmPlates;
      slashScarsCount += c.slashScars;
      aoSum += c.avgAo;
      curvSum += c.avgCurvature;
      partCount++;
      if (c.worldExtentY > maxY) maxY = c.worldExtentY;
      if (
        rig.bindings[i].partKey.includes('body') ||
        rig.bindings[i].partKey.includes('head') ||
        rig.bindings[i].partKey.includes('tail')
      ) {
        totalLen += c.worldExtentZ * 0.72;
      }
    }
  }

  const ecoDef = ECOLOGY_PRESETS[smartCfg.ecologyPreset];
  const recommendedEco = SPECIES_DEFAULT_ECOLOGY[rig.species];
  const ecologyAligned =
    ecoDef.recommendedFor.includes(rig.species) ||
    smartCfg.ecologyPreset === recommendedEco;

  return {
    activeVoxels,
    subtractedVoxels,
    vdmPlatesCount,
    slashScarsCount,
    avgCavityAo: Math.round((aoSum / Math.max(1, partCount)) * 100),
    avgEdgeCurvature: Math.round((curvSum / Math.max(1, partCount)) * 100),
    silhouetteAspect: `${(totalLen / Math.max(0.8, maxY + rig.baseBodyY * 0.6)).toFixed(2)}:1`,
    skeletalJoints: rig.skeletalJointCount,
    springChains: 3,
    ecologyAligned,
    ecologyRationale: ecoDef.rationale,
  };
}

export function createDinosaurRig(
  species: SpeciesId,
  skin: SkinPalette,
  maxAnisotropy: number,
  castShadow: boolean,
  smartCfg?: SmartMaterialConfig,
  includeSkeleton = true,
  anatomyOverride?: AnatomyTuningParams,
  uncachedStudioGeos = false,
  materialOverride?: MaterialTuningParams,
): DinosaurRig {
  compiledSpeciesSet.add(species);
  const root = new THREE.Group();
  const palette = skinToSlicePalette(skin);
  const bindings: SpriteStackPartBinding[] = [];
  const proceduralBindings: ProceduralPartBinding[] = [];
  const ownedStudioParts: SculptedPartGeo[] = [];
  const sculptOpts = smartConfigToSculptOptions(smartCfg);
  const useSculpted3D = sculptOpts.voxelOps.surfaceMode === 'sculpted_3d';
  const tuning = anatomyOverride
    ? normalizeAnatomyTuning(anatomyOverride, species)
    : loadSpeciesAnatomyTuning(species);
  const sculptSuffix = smartCfg ? `__${getSculptKey(sculptOpts)}` : '';
  const opSuffix = smartCfg
    ? `__${getVoxelOperatorKey(sculptOpts.voxelOps)}`
    : '';

  const inspect = smartCfg?.inspectMode ?? 'final';
  const sculptedMats = useSculpted3D
    ? {
        skin: getSculptedSkinMaterial(skin, smartCfg, maxAnisotropy, false),
        bone: getSculptedBoneMaterial(
          skin.bone ?? '#E6DAC2',
          inspect,
          maxAnisotropy,
        ),
        membrane: getSculptedMembraneMaterial(skin, inspect, false),
        eye: getSculptedEyeMaterial(skin.eye, inspect),
        mouth: getSculptedMouthMaterial(inspect),
      }
    : null;

  const attachPart = (
    parent: THREE.Group,
    partKey: string,
    builder: () => SliceGrid,
    meta: PartAttachMeta,
    usesSculptOpts = false,
  ): void => {
    if (useSculpted3D && sculptedMats) {
      const sculptedBuilder = SCULPTED_PART_BUILDERS[partKey];
      if (sculptedBuilder) {
        const part = sculptedBuilder(tuning, uncachedStudioGeos);
        if (uncachedStudioGeos) ownedStudioParts.push(part);
        const partGroup = new THREE.Group();
        partGroup.name = `part_${meta.instanceId}`;
        const pb: ProceduralPartBinding = {
          partKey,
          instanceId: meta.instanceId,
          label: meta.label,
          side: meta.side,
          partGroup,
          pivotGroup: parent,
          explodeDir: meta.explodeDir,
          vertexCount: part.vertexCount,
          triangleCount: part.triangleCount,
          extentX: part.extentX,
          extentY: part.extentY,
          extentZ: part.extentZ,
        };
        const registerMesh = (
          geo: THREE.BufferGeometry,
          mat: THREE.Material,
          channel: 'skin' | 'bone' | 'membrane' | 'eye' | 'mouth',
          shadows: boolean,
        ): THREE.Mesh => {
          const m = new THREE.Mesh(geo, mat);
          m.castShadow = shadows;
          m.receiveShadow = shadows;
          m.userData.instanceId = meta.instanceId;
          m.userData.partKey = partKey;
          m.userData.channel = channel;
          partGroup.add(m);
          return m;
        };

        if (part.skinGeo) {
          pb.skinMesh = registerMesh(part.skinGeo, sculptedMats.skin, 'skin', castShadow);
        }
        if (part.boneGeo) {
          pb.boneMesh = registerMesh(part.boneGeo, sculptedMats.bone, 'bone', castShadow);
        }
        if (part.membraneGeo) {
          pb.membraneMesh = registerMesh(
            part.membraneGeo,
            sculptedMats.membrane,
            'membrane',
            castShadow,
          );
        }
        if (part.eyeGeo) {
          pb.eyeMesh = registerMesh(part.eyeGeo, sculptedMats.eye, 'eye', false);
        }
        if (part.mouthGeo) {
          pb.mouthMesh = registerMesh(part.mouthGeo, sculptedMats.mouth, 'mouth', false);
        }
        parent.add(partGroup);
        proceduralBindings.push(pb);
        return;
      }
    }

    const key = usesSculptOpts
      ? `${partKey}${sculptSuffix}`
      : `${partKey}${opSuffix}`;
    const { group, binding } = createSpriteStackMesh(
      key,
      builder,
      palette,
      maxAnisotropy,
      castShadow,
      smartCfg,
    );
    parent.add(group);
    bindings.push(binding);
  };

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'pivot_body';
  const headPivot = new THREE.Group();
  headPivot.name = 'pivot_head';
  const jawPivot = new THREE.Group();
  jawPivot.name = 'pivot_jaw';
  const tailPivot = new THREE.Group();
  tailPivot.name = 'pivot_tail_base';
  const tailTipPivot = new THREE.Group();
  tailTipPivot.name = 'pivot_tail_tip';
  const legL = new THREE.Group();
  legL.name = 'pivot_leg_l';
  const legR = new THREE.Group();
  legR.name = 'pivot_leg_r';
  const legKneeL = new THREE.Group();
  legKneeL.name = 'pivot_knee_l';
  const legKneeR = new THREE.Group();
  legKneeR.name = 'pivot_knee_r';

  let frontLegL: THREE.Group | undefined;
  let frontLegR: THREE.Group | undefined;
  let frontLegKneeL: THREE.Group | undefined;
  let frontLegKneeR: THREE.Group | undefined;
  let armL: THREE.Group | undefined;
  let armR: THREE.Group | undefined;
  let quadruped = false;
  let baseBodyY = 1.85;
  let shadowScale = 3.0;
  let ikMetrics: RigIkMetrics;
  const tl = tuning.tailLength;

  // Forward direction is +Z so lookAt / heading math matches engine.ts
  if (species === 'trex') {
    baseBodyY = 1.85;
    shadowScale = 3.0;
    ikMetrics = {
      upperLegLen: 0.746,
      lowerLegLen: 1.013,
      kneeOffsetY: -0.737,
      kneeOffsetZ: 0.114,
      kneeBendSign: 1,
      tailBaseLen: 1.82 * tl,
      tailTipLen: 1.65 * tl,
      headLength: 1.55,
      hipWidth: 0.58,
      bodyMass: 5.5,
      buoyancyFactor: 0.92,
    };
    bodyPivot.position.set(0, baseBodyY, 0);

    attachPart(
      bodyPivot,
      'trex_body',
      () => buildTrexBody(sculptOpts),
      { instanceId: 'body', label: 'Torso & Ribcage', side: 'center', explodeDir: [0, 0.12, 0] },
      true,
    );

    headPivot.position.set(0, 0.56, 1.12);
    attachPart(
      headPivot,
      'trex_head',
      () => buildTrexHead(sculptOpts),
      { instanceId: 'head', label: 'Cranium & Neck', side: 'center', explodeDir: [0, 0.36, 0.92] },
      true,
    );

    jawPivot.position.set(0, 0.34, 0.52);
    attachPart(jawPivot, 'trex_jaw', buildTrexJaw, {
      instanceId: 'jaw',
      label: 'Lower Jaw & Teeth',
      side: 'center',
      explodeDir: [0, -0.45, 0.45],
    });
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    armL = new THREE.Group();
    armR = new THREE.Group();
    armL.name = 'pivot_arm_l';
    armR.name = 'pivot_arm_r';
    armL.position.set(0.54, -0.06, 0.88);
    armR.position.set(-0.54, -0.06, 0.88);
    attachPart(armL, 'trex_arm', buildTrexArm, {
      instanceId: 'arm_l',
      label: 'Left Forelimb',
      side: 'left',
      explodeDir: [0.75, -0.18, 0.42],
    });
    attachPart(armR, 'trex_arm', buildTrexArm, {
      instanceId: 'arm_r',
      label: 'Right Forelimb',
      side: 'right',
      explodeDir: [-0.75, -0.18, 0.42],
    });
    bodyPivot.add(armL, armR);

    legL.position.set(0.58, -0.1, -0.18);
    legR.position.set(-0.58, -0.1, -0.18);
    legKneeL.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    legKneeR.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    attachPart(legL, 'trex_leg_upper', buildTrexLegUpper, {
      instanceId: 'leg_upper_l',
      label: 'Left Thigh',
      side: 'left',
      explodeDir: [0.85, -0.15, -0.08],
    });
    attachPart(legR, 'trex_leg_upper', buildTrexLegUpper, {
      instanceId: 'leg_upper_r',
      label: 'Right Thigh',
      side: 'right',
      explodeDir: [-0.85, -0.15, -0.08],
    });
    attachPart(legKneeL, 'trex_leg_lower', buildTrexLegLower, {
      instanceId: 'leg_lower_l',
      label: 'Left Shin & Foot',
      side: 'left',
      explodeDir: [0.42, -0.55, 0.08],
    });
    attachPart(legKneeR, 'trex_leg_lower', buildTrexLegLower, {
      instanceId: 'leg_lower_r',
      label: 'Right Shin & Foot',
      side: 'right',
      explodeDir: [-0.42, -0.55, 0.08],
    });
    legL.add(legKneeL);
    legR.add(legKneeR);
    bodyPivot.add(legL, legR);

    tailPivot.position.set(0, 0.08, -1.04);
    attachPart(tailPivot, 'trex_tail_base', buildTrexTailBase, {
      instanceId: 'tail_base',
      label: 'Tail Base',
      side: 'center',
      explodeDir: [0, 0.08, -0.95],
    });
    tailTipPivot.position.set(0, 0.02, -1.82 * tl);
    attachPart(tailTipPivot, 'trex_tail_tip', buildTrexTailTip, {
      instanceId: 'tail_tip',
      label: 'Tail Tip',
      side: 'center',
      explodeDir: [0, 0.08, -0.85],
    });
    tailPivot.add(tailTipPivot);
    bodyPivot.add(tailPivot);
  } else if (species === 'raptor') {
    baseBodyY = 1.48;
    shadowScale = 2.1;
    ikMetrics = {
      upperLegLen: 0.605,
      lowerLegLen: 0.805,
      kneeOffsetY: -0.595,
      kneeOffsetZ: 0.107,
      kneeBendSign: 1,
      tailBaseLen: 1.46 * tl,
      tailTipLen: 1.45 * tl,
      headLength: 1.25,
      hipWidth: 0.36,
      bodyMass: 1.4,
      buoyancyFactor: 1.08,
    };
    bodyPivot.position.set(0, baseBodyY, 0);

    attachPart(
      bodyPivot,
      'raptor_body',
      () => buildRaptorBody(sculptOpts),
      { instanceId: 'body', label: 'Torso & Ribcage', side: 'center', explodeDir: [0, 0.1, 0] },
      true,
    );

    headPivot.position.set(0, 0.24, 0.84);
    attachPart(
      headPivot,
      'raptor_head',
      () => buildRaptorHead(sculptOpts),
      { instanceId: 'head', label: 'Cranium, Neck & Plumes', side: 'center', explodeDir: [0, 0.32, 0.85] },
      true,
    );

    jawPivot.position.set(0, 0.58, 0.42);
    attachPart(jawPivot, 'raptor_jaw', buildRaptorJaw, {
      instanceId: 'jaw',
      label: 'Lower Jaw & Teeth',
      side: 'center',
      explodeDir: [0, -0.35, 0.4],
    });
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    armL = new THREE.Group();
    armR = new THREE.Group();
    armL.name = 'pivot_arm_l';
    armR.name = 'pivot_arm_r';
    armL.position.set(0.36, -0.06, 0.56);
    armR.position.set(-0.36, -0.06, 0.56);
    attachPart(armL, 'raptor_arm', buildRaptorArm, {
      instanceId: 'arm_l',
      label: 'Left Feathered Arm',
      side: 'left',
      explodeDir: [0.7, -0.15, 0.38],
    });
    attachPart(armR, 'raptor_arm', buildRaptorArm, {
      instanceId: 'arm_r',
      label: 'Right Feathered Arm',
      side: 'right',
      explodeDir: [-0.7, -0.15, 0.38],
    });
    bodyPivot.add(armL, armR);

    legL.position.set(0.36, -0.08, -0.12);
    legR.position.set(-0.36, -0.08, -0.12);
    legKneeL.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    legKneeR.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    attachPart(legL, 'raptor_leg_upper', buildRaptorLegUpper, {
      instanceId: 'leg_upper_l',
      label: 'Left Thigh',
      side: 'left',
      explodeDir: [0.75, -0.12, -0.08],
    });
    attachPart(legR, 'raptor_leg_upper', buildRaptorLegUpper, {
      instanceId: 'leg_upper_r',
      label: 'Right Thigh',
      side: 'right',
      explodeDir: [-0.75, -0.12, -0.08],
    });
    attachPart(legKneeL, 'raptor_leg_lower_l', () => buildRaptorLegLower(false), {
      instanceId: 'leg_lower_l',
      label: 'Left Shin & Sickle Claw',
      side: 'left',
      explodeDir: [0.38, -0.48, 0.08],
    });
    attachPart(legKneeR, 'raptor_leg_lower_r', () => buildRaptorLegLower(true), {
      instanceId: 'leg_lower_r',
      label: 'Right Shin & Sickle Claw',
      side: 'right',
      explodeDir: [-0.38, -0.48, 0.08],
    });
    legL.add(legKneeL);
    legR.add(legKneeR);
    bodyPivot.add(legL, legR);

    tailPivot.position.set(0, 0.08, -0.88);
    attachPart(tailPivot, 'raptor_tail_base', buildRaptorTailBase, {
      instanceId: 'tail_base',
      label: 'Tail Base',
      side: 'center',
      explodeDir: [0, 0.06, -0.85],
    });
    tailTipPivot.position.set(0, 0.02, -1.46 * tl);
    attachPart(tailTipPivot, 'raptor_tail_tip', buildRaptorTailTip, {
      instanceId: 'tail_tip',
      label: 'Tail Feather Fan',
      side: 'center',
      explodeDir: [0, 0.06, -0.8],
    });
    tailPivot.add(tailTipPivot);
    bodyPivot.add(tailPivot);
  } else if (species === 'triceratops') {
    quadruped = true;
    baseBodyY = 1.38;
    shadowScale = 3.0;
    ikMetrics = {
      upperLegLen: 0.6,
      lowerLegLen: 0.6,
      kneeOffsetY: -0.6,
      kneeOffsetZ: -0.02,
      kneeBendSign: 1,
      tailBaseLen: 1.08 * tl,
      tailTipLen: 0.98 * tl,
      headLength: 1.65,
      hipWidth: 0.68,
      bodyMass: 6.8,
      buoyancyFactor: 0.84,
    };
    bodyPivot.position.set(0, baseBodyY, 0);

    attachPart(
      bodyPivot,
      'trike_body',
      () => buildTriceratopsBody(sculptOpts),
      { instanceId: 'body', label: 'Armored Barrel Torso', side: 'center', explodeDir: [0, 0.14, 0] },
      true,
    );

    headPivot.position.set(0, 0.22, 1.06);
    attachPart(
      headPivot,
      'trike_head',
      () => buildTriceratopsHead(sculptOpts),
      { instanceId: 'head', label: 'Frill, Horns & Cranium', side: 'center', explodeDir: [0, 0.25, 1.0] },
      true,
    );

    jawPivot.position.set(0, -0.12, 0.72);
    attachPart(jawPivot, 'trike_jaw', buildTriceratopsJaw, {
      instanceId: 'jaw',
      label: 'Lower Beak & Jaw',
      side: 'center',
      explodeDir: [0, -0.35, 0.42],
    });
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    frontLegL = new THREE.Group();
    frontLegR = new THREE.Group();
    frontLegKneeL = new THREE.Group();
    frontLegKneeR = new THREE.Group();
    frontLegL.name = 'pivot_front_leg_l';
    frontLegR.name = 'pivot_front_leg_r';
    frontLegKneeL.name = 'pivot_front_knee_l';
    frontLegKneeR.name = 'pivot_front_knee_r';
    frontLegL.position.set(0.68, -0.18, 0.72);
    frontLegR.position.set(-0.68, -0.18, 0.72);
    legL.position.set(0.68, -0.18, -0.74);
    legR.position.set(-0.68, -0.18, -0.74);

    const legSpecs: {
      upper: THREE.Group;
      lower: THREE.Group;
      idPrefix: string;
      labelPrefix: string;
      side: 'left' | 'right';
      sx: number;
      sz: number;
    }[] = [
      { upper: frontLegL, lower: frontLegKneeL, idPrefix: 'front_leg_l', labelPrefix: 'Front Left', side: 'left', sx: 1, sz: 0.35 },
      { upper: frontLegR, lower: frontLegKneeR, idPrefix: 'front_leg_r', labelPrefix: 'Front Right', side: 'right', sx: -1, sz: 0.35 },
      { upper: legL, lower: legKneeL, idPrefix: 'hind_leg_l', labelPrefix: 'Hind Left', side: 'left', sx: 1, sz: -0.35 },
      { upper: legR, lower: legKneeR, idPrefix: 'hind_leg_r', labelPrefix: 'Hind Right', side: 'right', sx: -1, sz: -0.35 },
    ];
    for (const ls of legSpecs) {
      ls.lower.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
      attachPart(ls.upper, 'trike_leg_upper', buildTriceratopsLegUpper, {
        instanceId: `${ls.idPrefix}_upper`,
        label: `${ls.labelPrefix} Upper Leg`,
        side: ls.side,
        explodeDir: [ls.sx * 0.8, -0.15, ls.sz],
      });
      attachPart(ls.lower, 'trike_leg_lower', buildTriceratopsLegLower, {
        instanceId: `${ls.idPrefix}_lower`,
        label: `${ls.labelPrefix} Hoof & Shin`,
        side: ls.side,
        explodeDir: [ls.sx * 0.35, -0.48, ls.sz * 0.4],
      });
      ls.upper.add(ls.lower);
      bodyPivot.add(ls.upper);
    }

    tailPivot.position.set(0, 0.02, -1.16);
    attachPart(tailPivot, 'trike_tail_base', buildTriceratopsTailBase, {
      instanceId: 'tail_base',
      label: 'Tail Base',
      side: 'center',
      explodeDir: [0, 0.04, -0.88],
    });
    tailTipPivot.position.set(0, -0.06, -1.08 * tl);
    attachPart(tailTipPivot, 'trike_tail_tip', buildTriceratopsTailTip, {
      instanceId: 'tail_tip',
      label: 'Tail Tip',
      side: 'center',
      explodeDir: [0, -0.02, -0.78],
    });
    tailPivot.add(tailTipPivot);
    bodyPivot.add(tailPivot);
  } else if (species === 'pteranodon') {
    baseBodyY = 1.42;
    shadowScale = 2.7;
    ikMetrics = {
      upperLegLen: 0.48,
      lowerLegLen: 0.62,
      kneeOffsetY: -0.46,
      kneeOffsetZ: 0.06,
      kneeBendSign: 1,
      tailBaseLen: 0.55 * tl,
      tailTipLen: 0.45 * tl,
      headLength: 1.65,
      hipWidth: 0.34,
      bodyMass: 1.2,
      buoyancyFactor: 1.25,
    };
    bodyPivot.position.set(0, baseBodyY, 0);

    attachPart(
      bodyPivot,
      'ptera_body',
      () => buildPteranodonBody(sculptOpts),
      { instanceId: 'body', label: 'Keeled Flight Torso', side: 'center', explodeDir: [0, 0.1, 0] },
      true,
    );

    headPivot.position.set(0, 0.24, 0.72);
    attachPart(
      headPivot,
      'ptera_head',
      () => buildPteranodonHead(sculptOpts),
      { instanceId: 'head', label: 'Crest, Skull & Beak', side: 'center', explodeDir: [0, 0.28, 0.9] },
      true,
    );

    jawPivot.position.set(0, 0.16, 0.48);
    attachPart(jawPivot, 'ptera_jaw', buildPteranodonJaw, {
      instanceId: 'jaw',
      label: 'Lower Beak',
      side: 'center',
      explodeDir: [0, -0.35, 0.45],
    });
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    frontLegL = new THREE.Group();
    frontLegR = new THREE.Group();
    frontLegKneeL = new THREE.Group();
    frontLegKneeR = new THREE.Group();
    frontLegL.name = 'pivot_wing_inner_l';
    frontLegR.name = 'pivot_wing_inner_r';
    frontLegKneeL.name = 'pivot_wing_outer_l';
    frontLegKneeR.name = 'pivot_wing_outer_r';
    frontLegL.position.set(0.36, 0.14, 0.36);
    frontLegR.position.set(-0.36, 0.14, 0.36);
    frontLegKneeL.position.set(1.48, 0, -0.12);
    frontLegKneeR.position.set(-1.48, 0, -0.12);
    attachPart(frontLegL, 'ptera_wing_inner_l', () => buildPteranodonWingInner(false), {
      instanceId: 'wing_inner_l',
      label: 'Left Inner Wing',
      side: 'left',
      explodeDir: [0.95, 0.18, 0.05],
    });
    attachPart(frontLegR, 'ptera_wing_inner_r', () => buildPteranodonWingInner(true), {
      instanceId: 'wing_inner_r',
      label: 'Right Inner Wing',
      side: 'right',
      explodeDir: [-0.95, 0.18, 0.05],
    });
    attachPart(frontLegKneeL, 'ptera_wing_outer_l', () => buildPteranodonWingOuter(false), {
      instanceId: 'wing_outer_l',
      label: 'Left Outer Wingtip',
      side: 'left',
      explodeDir: [0.9, 0.12, -0.15],
    });
    attachPart(frontLegKneeR, 'ptera_wing_outer_r', () => buildPteranodonWingOuter(true), {
      instanceId: 'wing_outer_r',
      label: 'Right Outer Wingtip',
      side: 'right',
      explodeDir: [-0.9, 0.12, -0.15],
    });
    frontLegL.add(frontLegKneeL);
    frontLegR.add(frontLegKneeR);
    bodyPivot.add(frontLegL, frontLegR);

    legL.position.set(0.3, -0.12, -0.38);
    legR.position.set(-0.3, -0.12, -0.38);
    legKneeL.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    legKneeR.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    attachPart(legL, 'raptor_leg_upper', buildRaptorLegUpper, {
      instanceId: 'leg_upper_l',
      label: 'Left Thigh',
      side: 'left',
      explodeDir: [0.65, -0.18, -0.2],
    });
    attachPart(legR, 'raptor_leg_upper', buildRaptorLegUpper, {
      instanceId: 'leg_upper_r',
      label: 'Right Thigh',
      side: 'right',
      explodeDir: [-0.65, -0.18, -0.2],
    });
    attachPart(legKneeL, 'ptera_leg_lower', buildPteranodonLegLower, {
      instanceId: 'leg_lower_l',
      label: 'Left Talon & Shin',
      side: 'left',
      explodeDir: [0.32, -0.45, -0.05],
    });
    attachPart(legKneeR, 'ptera_leg_lower', buildPteranodonLegLower, {
      instanceId: 'leg_lower_r',
      label: 'Right Talon & Shin',
      side: 'right',
      explodeDir: [-0.32, -0.45, -0.05],
    });
    legL.add(legKneeL);
    legR.add(legKneeR);
    bodyPivot.add(legL, legR);

    tailPivot.position.set(0, 0.04, -0.68);
    attachPart(tailPivot, 'ptera_tail', buildPteranodonTail, {
      instanceId: 'tail_base',
      label: 'Tail Rudder Vane',
      side: 'center',
      explodeDir: [0, 0.06, -0.8],
    });
    tailTipPivot.position.set(0, 0, -0.45 * tl);
    tailPivot.add(tailTipPivot);
    bodyPivot.add(tailPivot);
  } else if (species === 'quetzalcoatlus') {
    baseBodyY = 1.88;
    shadowScale = 3.4;
    ikMetrics = {
      upperLegLen: 0.72,
      lowerLegLen: 0.94,
      kneeOffsetY: -0.7,
      kneeOffsetZ: 0.08,
      kneeBendSign: 1,
      tailBaseLen: 0.65 * tl,
      tailTipLen: 0.5 * tl,
      headLength: 2.15,
      hipWidth: 0.44,
      bodyMass: 2.8,
      buoyancyFactor: 1.18,
    };
    bodyPivot.position.set(0, baseBodyY, 0);

    attachPart(
      bodyPivot,
      'quetzal_body',
      () => buildQuetzalBody(sculptOpts),
      { instanceId: 'body', label: 'Azhdarchid Flight Torso', side: 'center', explodeDir: [0, 0.12, 0] },
      true,
    );

    headPivot.position.set(0, 0.36, 0.88);
    attachPart(
      headPivot,
      'quetzal_head',
      () => buildQuetzalHead(sculptOpts),
      { instanceId: 'head', label: 'Towering Neck & Spear-Beak', side: 'center', explodeDir: [0, 0.38, 1.0] },
      true,
    );

    jawPivot.position.set(0, 0.76, 0.98);
    attachPart(jawPivot, 'quetzal_jaw', buildQuetzalJaw, {
      instanceId: 'jaw',
      label: 'Lower Spear-Beak',
      side: 'center',
      explodeDir: [0, -0.4, 0.5],
    });
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    frontLegL = new THREE.Group();
    frontLegR = new THREE.Group();
    frontLegKneeL = new THREE.Group();
    frontLegKneeR = new THREE.Group();
    frontLegL.name = 'pivot_wing_inner_l';
    frontLegR.name = 'pivot_wing_inner_r';
    frontLegKneeL.name = 'pivot_wing_outer_l';
    frontLegKneeR.name = 'pivot_wing_outer_r';
    frontLegL.position.set(0.46, 0.22, 0.44);
    frontLegR.position.set(-0.46, 0.22, 0.44);
    frontLegL.scale.set(1.24, 1.12, 1.18);
    frontLegR.scale.set(1.24, 1.12, 1.18);
    frontLegKneeL.position.set(1.48, 0, -0.12);
    frontLegKneeR.position.set(-1.48, 0, -0.12);
    attachPart(frontLegL, 'ptera_wing_inner_l', () => buildPteranodonWingInner(false), {
      instanceId: 'wing_inner_l',
      label: 'Left Inner Wing',
      side: 'left',
      explodeDir: [1.05, 0.22, 0.06],
    });
    attachPart(frontLegR, 'ptera_wing_inner_r', () => buildPteranodonWingInner(true), {
      instanceId: 'wing_inner_r',
      label: 'Right Inner Wing',
      side: 'right',
      explodeDir: [-1.05, 0.22, 0.06],
    });
    attachPart(frontLegKneeL, 'ptera_wing_outer_l', () => buildPteranodonWingOuter(false), {
      instanceId: 'wing_outer_l',
      label: 'Left Outer Wingtip',
      side: 'left',
      explodeDir: [0.95, 0.14, -0.16],
    });
    attachPart(frontLegKneeR, 'ptera_wing_outer_r', () => buildPteranodonWingOuter(true), {
      instanceId: 'wing_outer_r',
      label: 'Right Outer Wingtip',
      side: 'right',
      explodeDir: [-0.95, 0.14, -0.16],
    });
    frontLegL.add(frontLegKneeL);
    frontLegR.add(frontLegKneeR);
    bodyPivot.add(frontLegL, frontLegR);

    legL.position.set(0.42, -0.14, -0.44);
    legR.position.set(-0.42, -0.14, -0.44);
    legKneeL.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    legKneeR.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    attachPart(legL, 'trex_leg_upper', buildTrexLegUpper, {
      instanceId: 'leg_upper_l',
      label: 'Left Thigh',
      side: 'left',
      explodeDir: [0.75, -0.18, -0.22],
    });
    attachPart(legR, 'trex_leg_upper', buildTrexLegUpper, {
      instanceId: 'leg_upper_r',
      label: 'Right Thigh',
      side: 'right',
      explodeDir: [-0.75, -0.18, -0.22],
    });
    attachPart(legKneeL, 'quetzal_leg_lower', buildPteranodonLegLower, {
      instanceId: 'leg_lower_l',
      label: 'Left Stalking Leg & Foot',
      side: 'left',
      explodeDir: [0.36, -0.52, -0.05],
    });
    attachPart(legKneeR, 'quetzal_leg_lower', buildPteranodonLegLower, {
      instanceId: 'leg_lower_r',
      label: 'Right Stalking Leg & Foot',
      side: 'right',
      explodeDir: [-0.36, -0.52, -0.05],
    });
    legL.add(legKneeL);
    legR.add(legKneeR);
    bodyPivot.add(legL, legR);

    tailPivot.position.set(0, 0.06, -0.82);
    attachPart(tailPivot, 'ptera_tail', buildPteranodonTail, {
      instanceId: 'tail_base',
      label: 'Tail Rudder Vane',
      side: 'center',
      explodeDir: [0, 0.06, -0.85],
    });
    tailTipPivot.position.set(0, 0, -0.5 * tl);
    tailPivot.add(tailTipPivot);
    bodyPivot.add(tailPivot);
  } else if (species === 'mosasaurus') {
    quadruped = true;
    baseBodyY = 0.96;
    shadowScale = 3.5;
    ikMetrics = {
      upperLegLen: 0.45,
      lowerLegLen: 0.52,
      kneeOffsetY: -0.32,
      kneeOffsetZ: -0.12,
      kneeBendSign: -1,
      tailBaseLen: 1.65 * tl,
      tailTipLen: 1.75 * tl,
      headLength: 1.85,
      hipWidth: 0.72,
      bodyMass: 7.4,
      buoyancyFactor: 1.35,
    };
    bodyPivot.position.set(0, baseBodyY, 0);

    attachPart(
      bodyPivot,
      'mosa_body',
      () => buildMosasaurusBody(sculptOpts),
      { instanceId: 'body', label: 'Torpedo Torso & Dorsal Fin', side: 'center', explodeDir: [0, 0.14, 0] },
      true,
    );

    headPivot.position.set(0, 0.08, 1.18);
    attachPart(
      headPivot,
      'mosa_head',
      () => buildMosasaurusHead(sculptOpts),
      { instanceId: 'head', label: 'Abyssal Skull & Snout', side: 'center', explodeDir: [0, 0.18, 1.05] },
      true,
    );

    jawPivot.position.set(0, -0.12, 0.28);
    attachPart(jawPivot, 'mosa_jaw', buildMosasaurusJaw, {
      instanceId: 'jaw',
      label: 'Mandible & Fangs',
      side: 'center',
      explodeDir: [0, -0.4, 0.45],
    });
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    frontLegL = new THREE.Group();
    frontLegR = new THREE.Group();
    frontLegKneeL = new THREE.Group();
    frontLegKneeR = new THREE.Group();
    frontLegL.name = 'pivot_front_flipper_l';
    frontLegR.name = 'pivot_front_flipper_r';
    frontLegKneeL.name = 'pivot_front_flipper_tip_l';
    frontLegKneeR.name = 'pivot_front_flipper_tip_r';
    frontLegL.position.set(0.68, -0.18, 0.62);
    frontLegR.position.set(-0.68, -0.18, 0.62);
    legL.position.set(0.58, -0.2, -0.68);
    legR.position.set(-0.58, -0.2, -0.68);
    legL.scale.setScalar(0.84);
    legR.scale.setScalar(0.84);

    frontLegKneeL.position.set(0.52, -0.22, -0.14);
    frontLegKneeR.position.set(-0.52, -0.22, -0.14);
    legKneeL.position.set(0.46, -0.2, -0.12);
    legKneeR.position.set(-0.46, -0.2, -0.12);

    attachPart(frontLegL, 'aqua_flipper_upper_l', () => buildAquaticFlipperUpper(false), {
      instanceId: 'front_flipper_upper_l',
      label: 'Front Left Flipper Root',
      side: 'left',
      explodeDir: [0.85, -0.2, 0.25],
    });
    attachPart(frontLegR, 'aqua_flipper_upper_r', () => buildAquaticFlipperUpper(true), {
      instanceId: 'front_flipper_upper_r',
      label: 'Front Right Flipper Root',
      side: 'right',
      explodeDir: [-0.85, -0.2, 0.25],
    });
    attachPart(frontLegKneeL, 'aqua_flipper_lower_l', () => buildAquaticFlipperLower(false), {
      instanceId: 'front_flipper_lower_l',
      label: 'Front Left Flipper Blade',
      side: 'left',
      explodeDir: [0.75, -0.24, -0.15],
    });
    attachPart(frontLegKneeR, 'aqua_flipper_lower_r', () => buildAquaticFlipperLower(true), {
      instanceId: 'front_flipper_lower_r',
      label: 'Front Right Flipper Blade',
      side: 'right',
      explodeDir: [-0.75, -0.24, -0.15],
    });
    frontLegL.add(frontLegKneeL);
    frontLegR.add(frontLegKneeR);

    attachPart(legL, 'aqua_flipper_upper_l', () => buildAquaticFlipperUpper(false), {
      instanceId: 'rear_flipper_upper_l',
      label: 'Rear Left Flipper Root',
      side: 'left',
      explodeDir: [0.8, -0.2, -0.28],
    });
    attachPart(legR, 'aqua_flipper_upper_r', () => buildAquaticFlipperUpper(true), {
      instanceId: 'rear_flipper_upper_r',
      label: 'Rear Right Flipper Root',
      side: 'right',
      explodeDir: [-0.8, -0.2, -0.28],
    });
    attachPart(legKneeL, 'aqua_flipper_lower_l', () => buildAquaticFlipperLower(false), {
      instanceId: 'rear_flipper_lower_l',
      label: 'Rear Left Flipper Blade',
      side: 'left',
      explodeDir: [0.7, -0.22, -0.25],
    });
    attachPart(legKneeR, 'aqua_flipper_lower_r', () => buildAquaticFlipperLower(true), {
      instanceId: 'rear_flipper_lower_r',
      label: 'Rear Right Flipper Blade',
      side: 'right',
      explodeDir: [-0.7, -0.22, -0.25],
    });
    legL.add(legKneeL);
    legR.add(legKneeR);
    bodyPivot.add(frontLegL, frontLegR, legL, legR);

    tailPivot.position.set(0, 0.04, -1.24);
    attachPart(tailPivot, 'mosa_tail_base', buildMosasaurusTailBase, {
      instanceId: 'tail_base',
      label: 'Tail Base & Dorsal Keel',
      side: 'center',
      explodeDir: [0, 0.05, -0.95],
    });
    tailTipPivot.position.set(0, 0.02, -1.58 * tl);
    attachPart(tailTipPivot, 'mosa_tail_tip', buildMosasaurusTailTip, {
      instanceId: 'tail_tip',
      label: 'Crescent Caudal Fluke',
      side: 'center',
      explodeDir: [0, -0.05, -0.95],
    });
    tailPivot.add(tailTipPivot);
    bodyPivot.add(tailPivot);
  } else if (species === 'plesiosaurus') {
    quadruped = true;
    baseBodyY = 0.88;
    shadowScale = 3.0;
    ikMetrics = {
      upperLegLen: 0.46,
      lowerLegLen: 0.56,
      kneeOffsetY: -0.28,
      kneeOffsetZ: -0.1,
      kneeBendSign: -1,
      tailBaseLen: 0.92 * tl,
      tailTipLen: 0.88 * tl,
      headLength: 2.1,
      hipWidth: 0.68,
      bodyMass: 4.2,
      buoyancyFactor: 1.38,
    };
    bodyPivot.position.set(0, baseBodyY, 0);

    attachPart(
      bodyPivot,
      'plesio_body',
      () => buildPlesiosaurusBody(sculptOpts),
      { instanceId: 'body', label: 'Hydrodynamic Carapace', side: 'center', explodeDir: [0, 0.12, 0] },
      true,
    );

    headPivot.position.set(0, 0.14, 0.82);
    attachPart(
      headPivot,
      'plesio_head',
      () => buildPlesiosaurusHead(sculptOpts),
      { instanceId: 'head', label: 'Swan Neck & Skull', side: 'center', explodeDir: [0, 0.34, 0.98] },
      true,
    );

    jawPivot.position.set(0, 0.58, 1.38);
    attachPart(jawPivot, 'plesio_jaw', buildPlesiosaurusJaw, {
      instanceId: 'jaw',
      label: 'Lower Jaw & Needle Fangs',
      side: 'center',
      explodeDir: [0, -0.3, 0.42],
    });
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    frontLegL = new THREE.Group();
    frontLegR = new THREE.Group();
    frontLegKneeL = new THREE.Group();
    frontLegKneeR = new THREE.Group();
    frontLegL.name = 'pivot_front_flipper_l';
    frontLegR.name = 'pivot_front_flipper_r';
    frontLegKneeL.name = 'pivot_front_flipper_tip_l';
    frontLegKneeR.name = 'pivot_front_flipper_tip_r';
    frontLegL.position.set(0.64, -0.14, 0.52);
    frontLegR.position.set(-0.64, -0.14, 0.52);
    frontLegL.scale.set(1.16, 1.0, 1.12);
    frontLegR.scale.set(1.16, 1.0, 1.12);
    legL.position.set(0.6, -0.16, -0.54);
    legR.position.set(-0.6, -0.16, -0.54);
    legL.scale.set(1.06, 1.0, 1.04);
    legR.scale.set(1.06, 1.0, 1.04);

    frontLegKneeL.position.set(0.52, -0.22, -0.14);
    frontLegKneeR.position.set(-0.52, -0.22, -0.14);
    legKneeL.position.set(0.48, -0.2, -0.12);
    legKneeR.position.set(-0.48, -0.2, -0.12);

    attachPart(frontLegL, 'aqua_flipper_upper_l', () => buildAquaticFlipperUpper(false), {
      instanceId: 'front_flipper_upper_l',
      label: 'Front Left Flipper Root',
      side: 'left',
      explodeDir: [0.85, -0.18, 0.25],
    });
    attachPart(frontLegR, 'aqua_flipper_upper_r', () => buildAquaticFlipperUpper(true), {
      instanceId: 'front_flipper_upper_r',
      label: 'Front Right Flipper Root',
      side: 'right',
      explodeDir: [-0.85, -0.18, 0.25],
    });
    attachPart(frontLegKneeL, 'aqua_flipper_lower_l', () => buildAquaticFlipperLower(false), {
      instanceId: 'front_flipper_lower_l',
      label: 'Front Left Flipper Blade',
      side: 'left',
      explodeDir: [0.75, -0.22, -0.15],
    });
    attachPart(frontLegKneeR, 'aqua_flipper_lower_r', () => buildAquaticFlipperLower(true), {
      instanceId: 'front_flipper_lower_r',
      label: 'Front Right Flipper Blade',
      side: 'right',
      explodeDir: [-0.75, -0.22, -0.15],
    });
    frontLegL.add(frontLegKneeL);
    frontLegR.add(frontLegKneeR);

    attachPart(legL, 'aqua_flipper_upper_l', () => buildAquaticFlipperUpper(false), {
      instanceId: 'rear_flipper_upper_l',
      label: 'Rear Left Flipper Root',
      side: 'left',
      explodeDir: [0.8, -0.18, -0.25],
    });
    attachPart(legR, 'aqua_flipper_upper_r', () => buildAquaticFlipperUpper(true), {
      instanceId: 'rear_flipper_upper_r',
      label: 'Rear Right Flipper Root',
      side: 'right',
      explodeDir: [-0.8, -0.18, -0.25],
    });
    attachPart(legKneeL, 'aqua_flipper_lower_l', () => buildAquaticFlipperLower(false), {
      instanceId: 'rear_flipper_lower_l',
      label: 'Rear Left Flipper Blade',
      side: 'left',
      explodeDir: [0.7, -0.22, -0.2],
    });
    attachPart(legKneeR, 'aqua_flipper_lower_r', () => buildAquaticFlipperLower(true), {
      instanceId: 'rear_flipper_lower_r',
      label: 'Rear Right Flipper Blade',
      side: 'right',
      explodeDir: [-0.7, -0.22, -0.2],
    });
    legL.add(legKneeL);
    legR.add(legKneeR);
    bodyPivot.add(frontLegL, frontLegR, legL, legR);

    tailPivot.position.set(0, 0.02, -0.88);
    attachPart(tailPivot, 'plesio_tail_base', buildPlesiosaurusTailBase, {
      instanceId: 'tail_base',
      label: 'Tail Base',
      side: 'center',
      explodeDir: [0, 0.02, -0.85],
    });
    tailTipPivot.position.set(0, 0, -0.86 * tl);
    attachPart(tailTipPivot, 'plesio_tail_tip', buildPlesiosaurusTailTip, {
      instanceId: 'tail_tip',
      label: 'Tail Steering Fin',
      side: 'center',
      explodeDir: [0, 0.02, -0.8],
    });
    tailPivot.add(tailTipPivot);
    bodyPivot.add(tailPivot);
  } else {
    // Spinosaurus — monumental dorsal sail & aquatic paddle tail
    baseBodyY = 1.9;
    shadowScale = 3.2;
    ikMetrics = {
      upperLegLen: 0.766,
      lowerLegLen: 0.99,
      kneeOffsetY: -0.76,
      kneeOffsetZ: 0.095,
      kneeBendSign: 1,
      tailBaseLen: 1.48 * tl,
      tailTipLen: 1.72 * tl,
      headLength: 1.85,
      hipWidth: 0.54,
      bodyMass: 5.8,
      buoyancyFactor: 1.24,
    };
    bodyPivot.position.set(0, baseBodyY, 0);

    attachPart(
      bodyPivot,
      'spino_body',
      () => buildSpinoBody(sculptOpts),
      { instanceId: 'body', label: 'Torso & Neural-Spine Sail', side: 'center', explodeDir: [0, 0.16, 0] },
      true,
    );

    headPivot.position.set(0, 0.44, 1.18);
    attachPart(
      headPivot,
      'spino_head',
      buildSpinoHead,
      {
        instanceId: 'head',
        label: 'Gharial Skull & Neck',
        side: 'center',
        explodeDir: [0, 0.34, 0.96],
      },
    );

    jawPivot.position.set(0, 0.36, 0.8);
    attachPart(jawPivot, 'spino_jaw', buildSpinoJaw, {
      instanceId: 'jaw',
      label: 'Lower Jaw & Fangs',
      side: 'center',
      explodeDir: [0, -0.4, 0.48],
    });
    headPivot.add(jawPivot);
    bodyPivot.add(headPivot);

    armL = new THREE.Group();
    armR = new THREE.Group();
    armL.name = 'pivot_arm_l';
    armR.name = 'pivot_arm_r';
    armL.position.set(0.52, -0.12, 0.92);
    armR.position.set(-0.52, -0.12, 0.92);
    attachPart(armL, 'spino_arm', buildSpinoArm, {
      instanceId: 'arm_l',
      label: 'Left Grappling Arm',
      side: 'left',
      explodeDir: [0.8, -0.2, 0.44],
    });
    attachPart(armR, 'spino_arm', buildSpinoArm, {
      instanceId: 'arm_r',
      label: 'Right Grappling Arm',
      side: 'right',
      explodeDir: [-0.8, -0.2, 0.44],
    });
    bodyPivot.add(armL, armR);

    legL.position.set(0.54, -0.15, -0.22);
    legR.position.set(-0.54, -0.15, -0.22);
    legKneeL.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    legKneeR.position.set(0, ikMetrics.kneeOffsetY, ikMetrics.kneeOffsetZ);
    attachPart(legL, 'spino_leg_upper', buildSpinoLegUpper, {
      instanceId: 'leg_upper_l',
      label: 'Left Thigh',
      side: 'left',
      explodeDir: [0.85, -0.15, -0.1],
    });
    attachPart(legR, 'spino_leg_upper', buildSpinoLegUpper, {
      instanceId: 'leg_upper_r',
      label: 'Right Thigh',
      side: 'right',
      explodeDir: [-0.85, -0.15, -0.1],
    });
    attachPart(legKneeL, 'spino_leg_lower', buildSpinoLegLower, {
      instanceId: 'leg_lower_l',
      label: 'Left Webbed Foot & Shin',
      side: 'left',
      explodeDir: [0.42, -0.55, 0.08],
    });
    attachPart(legKneeR, 'spino_leg_lower', buildSpinoLegLower, {
      instanceId: 'leg_lower_r',
      label: 'Right Webbed Foot & Shin',
      side: 'right',
      explodeDir: [-0.42, -0.55, 0.08],
    });
    legL.add(legKneeL);
    legR.add(legKneeR);
    bodyPivot.add(legL, legR);

    tailPivot.position.set(0, 0.08, -1.2);
    attachPart(tailPivot, 'spino_tail_base', buildSpinoTailBase, {
      instanceId: 'tail_base',
      label: 'Tail Base & Fin',
      side: 'center',
      explodeDir: [0, 0.08, -0.95],
    });
    tailTipPivot.position.set(0, 0.02, -1.48 * tl);
    attachPart(tailTipPivot, 'spino_tail_tip', buildSpinoTailTip, {
      instanceId: 'tail_tip',
      label: 'Aquatic Paddle Fin',
      side: 'center',
      explodeDir: [0, 0.08, -0.9],
    });
    tailPivot.add(tailTipPivot);
    bodyPivot.add(tailPivot);
  }

  // Attach real-time articulated 3D Bio-Mechanical Skeletal Rig for player/inspection rigs only
  const showSkelInitially = Boolean(
    includeSkeleton &&
      smartCfg &&
      (smartCfg.showSkeleton || smartCfg.inspectMode === 'biomech'),
  );
  const { skeletonGroups, jointCount } =
    includeSkeleton && smartCfg
      ? attachBioMechSkeleton(
          {
            species,
            quadruped,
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
            ikMetrics,
          },
          showSkelInitially,
        )
      : { skeletonGroups: [], jointCount: 22 };

  // Law 4 (Local Ground-Plane Invariance): Seat terrestrial and perched sky species flush at y = 0.000m
  if (species !== 'mosasaurus' && species !== 'plesiosaurus') {
    bodyPivot.updateMatrixWorld(true);
    const bodyBox = new THREE.Box3().setFromObject(bodyPivot);
    if (!bodyBox.isEmpty() && Number.isFinite(bodyBox.min.y)) {
      const groundDelta = bodyBox.min.y;
      if (Math.abs(groundDelta) > 0.001 && Math.abs(groundDelta) < 0.65) {
        baseBodyY = Number((baseBodyY - groundDelta).toFixed(4));
        bodyPivot.position.y = baseBodyY;
      }
    }
  }

  // Soft contact shadow disc grounded flush on y = 0.002
  const shadowGeo = new THREE.PlaneGeometry(shadowScale, shadowScale * 1.25);
  shadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(shadowGeo, getSharedContactShadowMaterial());
  contactShadow.name = 'contact_shadow_ring';
  contactShadow.position.y = 0.002;
  root.add(contactShadow);
  root.add(bodyPivot);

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
    bindings,
    proceduralBindings,
    skeletonGroups,
    skeletalJointCount: jointCount,
    biomech: {
      lastTime: 0,
      neckLag: 0,
      neckVel: 0,
      tailLag: 0,
      tailVel: 0,
      impactSquash: 0,
      impactVel: 0,
      wasAirborne: false,
    },
    ikMetrics,
    quadruped,
    baseBodyY,
    lodState: 'high',
    shadowState: castShadow,
    dispose: () => {
      shadowGeo.dispose();
      for (let i = 0; i < ownedStudioParts.length; i++) {
        disposeSculptedPartGeo(ownedStudioParts[i]);
      }
      ownedStudioParts.length = 0;
    },
  };

  if (useSculpted3D && inspect === 'final') {
    const matTuning = materialOverride
      ? normalizeMaterialTuning(materialOverride)
      : loadSpeciesMaterialTuning(species);
    applyLiveMaterialTuningToRig(rig, matTuning, false);
  }

  syncHeroSkinAttachment(rig, skin);
  return rig;
}
