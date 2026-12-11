import * as THREE from 'three';
import { HeroAttachmentId, SkinPalette, SpeciesId } from '../types';
import { DinosaurRig, RigIkMetrics } from './modelTypes';

// ============================================================================
// BIO-MECHANICAL 3D SKELETAL & MUSCLE TENSION OVERLAY
// ============================================================================

let sharedBoneMat: THREE.MeshBasicMaterial | null = null;
let sharedJointMat: THREE.MeshBasicMaterial | null = null;
let sharedTendonMat: THREE.MeshBasicMaterial | null = null;
let sharedJointGeo: THREE.SphereGeometry | null = null;
let sharedBoneCylGeo: THREE.CylinderGeometry | null = null;

function getBioMechAssets(): {
  boneMat: THREE.MeshBasicMaterial;
  jointMat: THREE.MeshBasicMaterial;
  tendonMat: THREE.MeshBasicMaterial;
  jointGeo: THREE.SphereGeometry;
  boneGeo: THREE.CylinderGeometry;
} {
  if (!sharedBoneMat) {
    sharedBoneMat = new THREE.MeshBasicMaterial({
      color: '#F5E6C8',
      depthTest: true,
    });
  }
  if (!sharedJointMat) {
    sharedJointMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      depthTest: true,
    });
  }
  if (!sharedTendonMat) {
    sharedTendonMat = new THREE.MeshBasicMaterial({
      color: '#FB923C',
      transparent: true,
      opacity: 0.85,
      depthTest: true,
    });
  }
  if (!sharedJointGeo) {
    sharedJointGeo = new THREE.SphereGeometry(0.11, 8, 6);
  }
  if (!sharedBoneCylGeo) {
    sharedBoneCylGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 6);
  }
  return {
    boneMat: sharedBoneMat,
    jointMat: sharedJointMat,
    tendonMat: sharedTendonMat,
    jointGeo: sharedJointGeo,
    boneGeo: sharedBoneCylGeo,
  };
}

const _skelA = new THREE.Vector3();
const _skelB = new THREE.Vector3();
const _skelDir = new THREE.Vector3();
const _skelUp = new THREE.Vector3(0, 1, 0);

function addBoneSegment(
  parent: THREE.Group,
  a: [number, number, number],
  b: [number, number, number],
  radiusScale: number,
  isTendon = false,
): void {
  const { boneMat, tendonMat, boneGeo } = getBioMechAssets();
  _skelA.set(a[0], a[1], a[2]);
  _skelB.set(b[0], b[1], b[2]);
  _skelDir.subVectors(_skelB, _skelA);
  const len = _skelDir.length();
  if (len < 0.01) return;
  const mesh = new THREE.Mesh(boneGeo, isTendon ? tendonMat : boneMat);
  mesh.position.copy(_skelA).addScaledVector(_skelDir, 0.5);
  mesh.quaternion.setFromUnitVectors(_skelUp, _skelDir.normalize());
  mesh.scale.set(radiusScale, len, radiusScale);
  mesh.renderOrder = 3;
  parent.add(mesh);
}

function addJointNode(
  parent: THREE.Group,
  pos: [number, number, number],
  scale = 1,
): void {
  const { jointMat, jointGeo } = getBioMechAssets();
  const m = new THREE.Mesh(jointGeo, jointMat);
  m.position.set(pos[0], pos[1], pos[2]);
  m.scale.setScalar(scale);
  m.renderOrder = 4;
  parent.add(m);
}

export function attachBioMechSkeleton(
  rigParts: {
    species: SpeciesId;
    quadruped: boolean;
    bodyPivot: THREE.Group;
    headPivot: THREE.Group;
    jawPivot: THREE.Group;
    tailPivot: THREE.Group;
    tailTipPivot: THREE.Group;
    legL: THREE.Group;
    legR: THREE.Group;
    legKneeL: THREE.Group;
    legKneeR: THREE.Group;
    frontLegL?: THREE.Group;
    frontLegR?: THREE.Group;
    frontLegKneeL?: THREE.Group;
    frontLegKneeR?: THREE.Group;
    armL?: THREE.Group;
    armR?: THREE.Group;
    ikMetrics: RigIkMetrics;
  },
  initiallyVisible: boolean,
): { skeletonGroups: THREE.Group[]; jointCount: number } {
  const skeletonGroups: THREE.Group[] = [];
  let jointCount = 0;

  const makeGroup = (parent: THREE.Group): THREE.Group => {
    const g = new THREE.Group();
    g.visible = initiallyVisible;
    parent.add(g);
    skeletonGroups.push(g);
    return g;
  };

  // 1. Spine, Ribcage & Pelvis inside bodyPivot
  const bodySkel = makeGroup(rigParts.bodyPivot);
  const bodyLen = rigParts.species === 'raptor' ? 0.85 : 1.05;
  addJointNode(bodySkel, [0, 0.12, -bodyLen], 1.15);
  addJointNode(bodySkel, [0, 0.22, 0], 1.25);
  addJointNode(bodySkel, [0, 0.28, bodyLen * 0.92], 1.15);
  jointCount += 3;
  addBoneSegment(bodySkel, [0, 0.12, -bodyLen], [0, 0.22, 0], 1.35);
  addBoneSegment(bodySkel, [0, 0.22, 0], [0, 0.28, bodyLen * 0.92], 1.35);
  // Ribcage pairs + muscle tension dorsal tendon
  for (let r = -1; r <= 2; r++) {
    const rz = r * 0.34;
    const rw = rigParts.species === 'raptor' ? 0.26 : 0.44;
    const rh = rigParts.species === 'raptor' ? 0.22 : 0.36;
    addBoneSegment(bodySkel, [0, 0.24, rz], [rw, -rh * 0.45, rz], 0.58);
    addBoneSegment(bodySkel, [0, 0.24, rz], [-rw, -rh * 0.45, rz], 0.58);
  }
  addBoneSegment(bodySkel, [0, 0.36, -bodyLen * 0.7], [0, 0.42, bodyLen * 0.85], 0.55, true);

  // 2. Cervical Neck & Cranium inside headPivot
  const headSkel = makeGroup(rigParts.headPivot);
  addJointNode(headSkel, [0, 0.05, 0], 0.95);
  addJointNode(headSkel, [0, 0.48, 0.46], 1.05);
  addJointNode(headSkel, [0, 0.46, 1.18], 0.85);
  jointCount += 3;
  addBoneSegment(headSkel, [0, 0.05, 0], [0, 0.48, 0.46], 1.1);
  addBoneSegment(headSkel, [0, 0.48, 0.46], [0, 0.46, 1.18], 1.05);
  addBoneSegment(headSkel, [0, 0.56, 0.25], [0, 0.62, 0.98], 0.5, true);

  // 3. Mandible inside jawPivot
  const jawSkel = makeGroup(rigParts.jawPivot);
  addJointNode(jawSkel, [0, 0, 0], 0.75);
  addBoneSegment(jawSkel, [0, 0, 0], [0, -0.04, 0.75], 0.75);
  jointCount += 1;

  // 4. Caudal Tail Chain inside tailPivot & tailTipPivot
  const tailSkel = makeGroup(rigParts.tailPivot);
  addJointNode(tailSkel, [0, 0, 0], 0.95);
  addJointNode(tailSkel, [0, -0.02, -0.75], 0.8);
  addJointNode(tailSkel, [0, -0.04, -1.42], 0.65);
  jointCount += 3;
  addBoneSegment(tailSkel, [0, 0, 0], [0, -0.02, -0.75], 1.0);
  addBoneSegment(tailSkel, [0, -0.02, -0.75], [0, -0.04, -1.42], 0.8);
  addBoneSegment(tailSkel, [0, 0.14, 0], [0, 0.06, -1.3], 0.45, true);

  const tailTipSkel = makeGroup(rigParts.tailTipPivot);
  addJointNode(tailTipSkel, [0, 0, 0], 0.65);
  addJointNode(tailTipSkel, [0, -0.04, -1.2], 0.5);
  jointCount += 2;
  addBoneSegment(tailTipSkel, [0, 0, 0], [0, -0.04, -1.2], 0.65);

  // 5. Digitigrade / Columnar Articulated 2-Bone Legs (Hip -> Knee -> Ankle -> Foot)
  const addArticulatedLegBones = (
    upperGroup: THREE.Group,
    lowerGroup: THREE.Group,
    upperDrop: number,
    lowerDrop: number,
    kneeZ: number,
    isQuadruped: boolean,
  ) => {
    const us = makeGroup(upperGroup);
    addJointNode(us, [0, 0, 0], 0.95);
    addJointNode(us, [0, -upperDrop, kneeZ], 0.85);
    addBoneSegment(us, [0, 0, 0], [0, -upperDrop, kneeZ], 1.05);
    jointCount += 2;

    const ls = makeGroup(lowerGroup);
    const ankleZ = isQuadruped ? -0.02 : -0.22;
    addJointNode(ls, [0, -lowerDrop * 0.65, ankleZ], 0.75);
    addJointNode(ls, [0, -lowerDrop * 0.96, 0.08], 0.7);
    addBoneSegment(ls, [0, 0, 0], [0, -lowerDrop * 0.65, ankleZ], 0.85);
    addBoneSegment(ls, [0, -lowerDrop * 0.65, ankleZ], [0, -lowerDrop * 0.96, 0.08], 0.75);
    // Achilles tendon tension line
    addBoneSegment(ls, [0, -0.04, -0.14], [0, -lowerDrop * 0.68, ankleZ - 0.06], 0.45, true);
    jointCount += 2;
  };

  const upperDrop = Math.abs(rigParts.ikMetrics.kneeOffsetY);
  const lowerDrop = rigParts.ikMetrics.lowerLegLen;
  const kneeZ = rigParts.ikMetrics.kneeOffsetZ;
  addArticulatedLegBones(rigParts.legL, rigParts.legKneeL, upperDrop, lowerDrop, kneeZ, rigParts.quadruped);
  addArticulatedLegBones(rigParts.legR, rigParts.legKneeR, upperDrop, lowerDrop, kneeZ, rigParts.quadruped);
  if (
    rigParts.frontLegL &&
    rigParts.frontLegR &&
    rigParts.frontLegKneeL &&
    rigParts.frontLegKneeR
  ) {
    addArticulatedLegBones(rigParts.frontLegL, rigParts.frontLegKneeL, upperDrop, lowerDrop, kneeZ, true);
    addArticulatedLegBones(rigParts.frontLegR, rigParts.frontLegKneeR, upperDrop, lowerDrop, kneeZ, true);
  }
  if (rigParts.armL && rigParts.armR) {
    for (const arm of [rigParts.armL, rigParts.armR]) {
      const as = makeGroup(arm);
      addJointNode(as, [0, 0, 0], 0.65);
      addJointNode(as, [0, -0.32, 0.16], 0.55);
      jointCount += 2;
      addBoneSegment(as, [0, 0, 0], [0, -0.32, 0.16], 0.65);
    }
  }

  return { skeletonGroups, jointCount };
}

// ============================================================================
// MARVEL SUPERHERO 3D GADGET & EMBLEM ATTACHMENTS
// ============================================================================

function clearHeroSkinAttachments(rig: DinosaurRig): void {
  const parents: (THREE.Group | undefined)[] = [
    rig.bodyPivot,
    rig.headPivot,
    rig.armL,
    rig.armR,
    rig.frontLegL,
    rig.frontLegR,
  ];
  for (let p = 0; p < parents.length; p++) {
    const parent = parents[p];
    if (!parent) continue;
    for (let i = parent.children.length - 1; i >= 0; i--) {
      const child = parent.children[i];
      if (child.userData?.isHeroAttachment) {
        parent.remove(child);
      }
    }
  }
}

function makeHeroTagGroup(): THREE.Group {
  const g = new THREE.Group();
  g.userData.isHeroAttachment = true;
  return g;
}

export function syncHeroSkinAttachment(
  rig: DinosaurRig,
  skin: SkinPalette,
): void {
  clearHeroSkinAttachments(rig);
  const kind: HeroAttachmentId | undefined = skin.heroAttachment;
  if (!kind) return;

  const isRaptor = rig.species === 'raptor';
  const isTrike = rig.species === 'triceratops';
  const isSpino = rig.species === 'spinosaurus';

  // Species-adaptive chest/dorsal anchor offsets on bodyPivot
  const chestY = isRaptor ? -0.05 : isTrike ? -0.14 : 0.04;
  const chestZ = isRaptor ? 0.64 : isTrike ? 0.88 : isSpino ? 0.96 : 0.88;
  const flankX = isRaptor ? 0.36 : isTrike ? 0.74 : isSpino ? 0.48 : 0.54;
  const dorsalY = isRaptor ? 0.36 : isTrike ? 0.56 : isSpino ? 0.52 : 0.48;
  const scaleMult = isRaptor ? 0.78 : isTrike ? 1.08 : 1.0;

  if (kind === 'arc_reactor') {
    // IRON MAN MARK LXXXV: Glowing Cyan Chest Arc Reactor + Twin Shoulder Nano-Thrusters
    const chestGroup = makeHeroTagGroup();
    chestGroup.position.set(0, chestY, chestZ);
    chestGroup.scale.setScalar(scaleMult);

    const goldMat = new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      metalness: 0.78,
      roughness: 0.22,
    });
    const cyanGlowMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
    });
    const coreWhiteMat = new THREE.MeshBasicMaterial({
      color: '#E0F2FE',
    });

    // Outer gold armored housing ring
    const bezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.12, 6),
      goldMat,
    );
    bezel.rotation.x = Math.PI * 0.56;
    chestGroup.add(bezel);

    // Triangular/hex glowing Arc Reactor core
    const arcCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.17, 0.19, 0.15, 6),
      cyanGlowMat,
    );
    arcCore.rotation.x = Math.PI * 0.56;
    chestGroup.add(arcCore);

    const innerStar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.09, 0.17, 3),
      coreWhiteMat,
    );
    innerStar.rotation.x = Math.PI * 0.56;
    chestGroup.add(innerStar);

    // Twin Shoulder Nano-Repulsor Pods
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(
        new THREE.BoxGeometry(0.18, 0.16, 0.34),
        goldMat,
      );
      pod.position.set(side * (flankX * 0.92), dorsalY * 0.78, 0.25);
      pod.rotation.z = -side * 0.25;
      const nozzle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.055, 0.36, 8),
        cyanGlowMat,
      );
      nozzle.rotation.x = Math.PI / 2;
      pod.add(nozzle);
      chestGroup.add(pod);
    }

    rig.bodyPivot.add(chestGroup);
  } else if (kind === 'spider_emblem') {
    // SPIDER-MAN IRON-SPIDER: 3D Metallic Gold/Black Spider Crest + Wrist Web-Shooters
    const spiderGroup = makeHeroTagGroup();
    spiderGroup.position.set(0, chestY + 0.05, chestZ);
    spiderGroup.scale.setScalar(scaleMult);

    const blackCarbonMat = new THREE.MeshStandardMaterial({
      color: '#0F172A',
      metalness: 0.45,
      roughness: 0.28,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: '#FACC15',
      metalness: 0.75,
      roughness: 0.22,
    });
    const eyeGlowMat = new THREE.MeshBasicMaterial({ color: '#F8FAFC' });

    // Spider thorax & abdomen on front chest
    const thorax = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      blackCarbonMat,
    );
    thorax.position.set(0, 0.08, 0.04);
    thorax.scale.set(0.85, 1.15, 0.55);
    spiderGroup.add(thorax);

    const abdomen = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 10, 8),
      blackCarbonMat,
    );
    abdomen.position.set(0, -0.11, 0.02);
    abdomen.scale.set(0.82, 1.3, 0.52);
    spiderGroup.add(abdomen);

    // Gold spider border emblem plate
    const goldDiamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      goldTrimMat,
    );
    goldDiamond.scale.set(0.75, 1.35, 0.35);
    spiderGroup.add(goldDiamond);

    // 8 articulated spider legs wrapping chest
    const legAngles = [-0.85, -0.35, 0.25, 0.78];
    for (const side of [-1, 1]) {
      for (let i = 0; i < legAngles.length; i++) {
        const leg = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.036, 0.04),
          i === 0 || i === 3 ? goldTrimMat : blackCarbonMat,
        );
        leg.position.set(side * 0.14, 0.04 - i * 0.065, 0.02);
        leg.rotation.z = side * legAngles[i];
        spiderGroup.add(leg);
      }
    }

    rig.bodyPivot.add(spiderGroup);

    // Wrist Web-Shooter gauntlets on forearms / front legs
    const limbs = [rig.armL ?? rig.frontLegL, rig.armR ?? rig.frontLegR];
    for (let i = 0; i < limbs.length; i++) {
      const limb = limbs[i];
      if (!limb) continue;
      const shooter = makeHeroTagGroup();
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.1, 0.12, 10),
        blackCarbonMat,
      );
      band.position.set(0, -0.26, 0.08);
      const spinneret = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.05, 0.09),
        eyeGlowMat,
      );
      spinneret.position.set(0, 0.02, 0.1);
      band.add(spinneret);
      shooter.add(band);
      limb.add(shooter);
    }
  } else if (kind === 'symbiote_crest') {
    // VENOM SYMBIOTE: Jagged White Symbiote Spider Crest + Bio-Tendril Spines
    const venomGroup = makeHeroTagGroup();
    venomGroup.position.set(0, chestY + 0.04, chestZ);
    venomGroup.scale.setScalar(scaleMult);

    const symbioteWhiteMat = new THREE.MeshBasicMaterial({
      color: '#F8FAFC',
    });

    // Jagged white spider core
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      symbioteWhiteMat,
    );
    core.scale.set(0.85, 1.5, 0.42);
    venomGroup.add(core);

    // Long sweeping white symbiote spider legs wrapping around ribs
    const angles = [-0.95, -0.45, 0.35, 0.9];
    for (const side of [-1, 1]) {
      for (let i = 0; i < angles.length; i++) {
        const seg = new THREE.Mesh(
          new THREE.ConeGeometry(0.042, 0.42, 4),
          symbioteWhiteMat,
        );
        seg.position.set(side * 0.22, 0.08 - i * 0.08, -0.06);
        seg.rotation.z = side * (Math.PI * 0.5 + angles[i] * 0.55);
        seg.rotation.y = -side * 0.35;
        venomGroup.add(seg);
      }
    }

    rig.bodyPivot.add(venomGroup);
  } else if (kind === 'adamantium_claws') {
    // WOLVERINE ADAMANTIUM X: Triple Chrome Adamantium Fore-Claws + Red/Gold X-Belt Crest
    const xBeltGroup = makeHeroTagGroup();
    xBeltGroup.position.set(0, chestY - 0.05, chestZ);
    xBeltGroup.scale.setScalar(scaleMult);

    const chromeMat = new THREE.MeshStandardMaterial({
      color: '#F1F5F9',
      metalness: 0.92,
      roughness: 0.12,
    });
    const crimsonMat = new THREE.MeshStandardMaterial({
      color: '#DC2626',
      metalness: 0.35,
      roughness: 0.35,
    });
    const darkBlueMat = new THREE.MeshStandardMaterial({
      color: '#0F172A',
      metalness: 0.5,
      roughness: 0.3,
    });

    // Iconic X-Men Belt Buckle on Chest
    const buckleDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.2, 0.1, 16),
      crimsonMat,
    );
    buckleDisc.rotation.x = Math.PI * 0.55;
    xBeltGroup.add(buckleDisc);

    for (const rotZ of [Math.PI * 0.25, -Math.PI * 0.25]) {
      const bar = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.055, 0.12),
        darkBlueMat,
      );
      bar.rotation.z = rotZ;
      bar.rotation.x = 0.15;
      xBeltGroup.add(bar);
    }
    rig.bodyPivot.add(xBeltGroup);

    // Triple Gleaming Adamantium Blades on both Forelimbs
    const limbs = [rig.armL ?? rig.frontLegL, rig.armR ?? rig.frontLegR];
    for (let l = 0; l < limbs.length; l++) {
      const limb = limbs[l];
      if (!limb) continue;
      const clawHolder = makeHeroTagGroup();
      const baseY = rig.quadruped ? -0.45 : -0.34;
      const baseZ = rig.quadruped ? 0.18 : 0.22;

      for (const offset of [-0.07, 0, 0.07]) {
        const blade = new THREE.Mesh(
          new THREE.ConeGeometry(0.028, 0.56, 4),
          chromeMat,
        );
        blade.position.set(offset, baseY, baseZ + 0.18);
        blade.rotation.x = Math.PI * 0.42;
        clawHolder.add(blade);
      }
      limb.add(clawHolder);
    }
  } else if (kind === 'vibranium_necklace') {
    // BLACK PANTHER: Royal Wakandan Vibranium Claw Necklace & Kinetic Purple Nodes
    const pantherGroup = makeHeroTagGroup();
    pantherGroup.position.set(0, chestY + 0.16, chestZ - 0.06);
    pantherGroup.scale.setScalar(scaleMult);

    const silverMat = new THREE.MeshStandardMaterial({
      color: '#E2E8F0',
      metalness: 0.88,
      roughness: 0.18,
    });
    const kineticVioletMat = new THREE.MeshBasicMaterial({
      color: '#C084FC',
    });

    const numTeeth = 9;
    for (let i = 0; i < numTeeth; i++) {
      const u = (i / (numTeeth - 1)) * 2 - 1; // -1..+1
      const angle = u * 1.15;
      const radius = 0.44;
      const tooth = new THREE.Mesh(
        new THREE.ConeGeometry(0.042, 0.22, 5),
        i % 2 === 0 ? silverMat : kineticVioletMat,
      );
      tooth.position.set(
        Math.sin(angle) * radius,
        -Math.cos(angle) * 0.14,
        Math.cos(angle) * radius * 0.55,
      );
      tooth.rotation.x = Math.PI * 0.72;
      tooth.rotation.z = -angle * 0.65;
      pantherGroup.add(tooth);
    }

    rig.bodyPivot.add(pantherGroup);
  } else if (kind === 'star_crest') {
    // CAPTAIN AMERICA: Concentric Red-White-Blue Vibranium Star Shield + Chest Star
    const capGroup = makeHeroTagGroup();
    capGroup.scale.setScalar(scaleMult);

    const crimsonMat = new THREE.MeshStandardMaterial({
      color: '#DC2626',
      metalness: 0.68,
      roughness: 0.24,
    });
    const silverWhiteMat = new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      metalness: 0.65,
      roughness: 0.22,
    });
    const cobaltBlueMat = new THREE.MeshStandardMaterial({
      color: '#1D4ED8',
      metalness: 0.68,
      roughness: 0.25,
    });

    // Build Iconic Circular Shield mounted on Dinosaur Back/Shoulder
    const buildShield = (radiusScale: number): THREE.Group => {
      const shield = new THREE.Group();
      const outerRed = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.46 * radiusScale,
          0.46 * radiusScale,
          0.06,
          24,
        ),
        crimsonMat,
      );
      const midWhite = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.34 * radiusScale,
          0.34 * radiusScale,
          0.072,
          24,
        ),
        silverWhiteMat,
      );
      const innerRed = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.23 * radiusScale,
          0.23 * radiusScale,
          0.084,
          24,
        ),
        crimsonMat,
      );
      const centerBlue = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.14 * radiusScale,
          0.14 * radiusScale,
          0.096,
          24,
        ),
        cobaltBlueMat,
      );
      const star = new THREE.Mesh(
        new THREE.CylinderGeometry(
          0.11 * radiusScale,
          0.11 * radiusScale,
          0.11,
          5,
        ),
        silverWhiteMat,
      );
      shield.add(outerRed, midWhite, innerRed, centerBlue, star);
      return shield;
    };

    // Mount primary Vibranium Shield on right shoulder flank and smaller Star emblem on chest
    const flankShield = buildShield(1.0);
    flankShield.position.set(flankX + 0.05, 0.14, 0.15);
    flankShield.rotation.z = -Math.PI * 0.44;
    flankShield.rotation.y = 0.22;
    capGroup.add(flankShield);

    const chestStar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.12, 5),
      silverWhiteMat,
    );
    chestStar.position.set(0, chestY + 0.05, chestZ);
    chestStar.rotation.x = Math.PI * 0.55;
    capGroup.add(chestStar);

    rig.bodyPivot.add(capGroup);
  } else if (kind === 'gamma_veins') {
    // HULK GAMMA TITAN: Glowing Neon-Green Radioactive Gamma Crystal Spines
    const hulkGroup = makeHeroTagGroup();
    hulkGroup.scale.setScalar(scaleMult);

    const gammaGlowMat = new THREE.MeshBasicMaterial({
      color: '#A3E635',
    });
    const deepGammaMat = new THREE.MeshStandardMaterial({
      color: '#22C55E',
      emissive: '#4ADE80',
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });

    const zPositions = [-0.55, -0.1, 0.35, 0.72];
    for (let i = 0; i < zPositions.length; i++) {
      const z = zPositions[i];
      for (const side of [-1, 1]) {
        const crystal = new THREE.Mesh(
          new THREE.ConeGeometry(0.085, 0.36, 5),
          i % 2 === 0 ? gammaGlowMat : deepGammaMat,
        );
        crystal.position.set(
          side * (flankX * 0.62),
          dorsalY * 0.85,
          z,
        );
        crystal.rotation.z = -side * 0.48;
        crystal.rotation.x = -0.22;
        hulkGroup.add(crystal);
      }
    }

    rig.bodyPivot.add(hulkGroup);
  } else if (kind === 'mjolnir_runes') {
    // THOR GOD OF THUNDER: 4 Asgardian Silver/Gold Thunder Discs + Crimson Mantle Pauldrons
    const thorGroup = makeHeroTagGroup();
    thorGroup.scale.setScalar(scaleMult);

    const silverDiscMat = new THREE.MeshStandardMaterial({
      color: '#E2E8F0',
      metalness: 0.88,
      roughness: 0.18,
    });
    const lightningCyanMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
    });
    const crimsonCapeMat = new THREE.MeshStandardMaterial({
      color: '#B91C1C',
      roughness: 0.45,
      metalness: 0.15,
    });

    // 4 Iconic Asgardian Armor Discs on chest & flanks
    const discCoords: [number, number, number][] = [
      [-flankX * 0.88, 0.22, 0.52],
      [flankX * 0.88, 0.22, 0.52],
      [-flankX * 0.92, -0.06, 0.22],
      [flankX * 0.92, -0.06, 0.22],
    ];
    for (let i = 0; i < discCoords.length; i++) {
      const [dx, dy, dz] = discCoords[i];
      const side = dx >= 0 ? 1 : -1;
      const disc = new THREE.Mesh(
        new THREE.CylinderGeometry(0.16, 0.16, 0.08, 16),
        silverDiscMat,
      );
      disc.position.set(dx, dy, dz);
      disc.rotation.z = -side * Math.PI * 0.46;

      const sparkCore = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.1, 8),
        lightningCyanMat,
      );
      disc.add(sparkCore);
      thorGroup.add(disc);
    }

    // Royal Asgardian Crimson Mantle Shoulder Clasps
    for (const side of [-1, 1]) {
      const mantle = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.14, 0.68),
        crimsonCapeMat,
      );
      mantle.position.set(side * (flankX * 0.72), dorsalY * 0.82, 0.18);
      mantle.rotation.z = -side * 0.28;
      thorGroup.add(mantle);
    }

    rig.bodyPivot.add(thorGroup);
  }
}

// ============================================================================
// PUBLIC RIG & PROP FACTORIES
// ============================================================================

export function setRigSkeletonVisible(rig: DinosaurRig, visible: boolean): void {
  for (let i = 0; i < rig.skeletonGroups.length; i++) {
    rig.skeletonGroups[i].visible = visible;
  }
}
