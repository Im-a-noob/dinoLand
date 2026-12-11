import * as THREE from 'three';
import { DinosaurRig } from './dinoModel';
import { getTerrainHeight, getTerrainNormal, WATER_LEVEL } from './terrain';
import { MartialStanceId, PhysicsIkConfig, SpeciesId } from './types';

export interface FootContactEvent {
  footId: FootIkChannel['id'];
  x: number;
  y: number;
  z: number;
  impactIntensity: number;
  isHind: boolean;
}

export interface FootIkChannel {
  id: 'legL' | 'legR' | 'frontLegL' | 'frontLegR';
  upper: THREE.Group;
  lower: THREE.Group;
  bendSign: 1 | -1;
  phaseOffset: number;
  restLocalX: number;
  restLocalZ: number;
  upperLen: number;
  lowerLen: number;
  restKneeOffY: number;
  restKneeOffZ: number;
  restSoleOffY: number;
  restSoleOffZ: number;
  phi1Rest: number;
  restRel2: number;
  restExtRatio: number;
  plantedWorld: THREE.Vector3;
  stepStartWorld: THREE.Vector3;
  stepGoalWorld: THREE.Vector3;
  currentWorld: THREE.Vector3;
  stepProgress: number; // 0..1
  activeStepDuration: number;
  stepLength: number;
  supportWeight: number; // 1 = planted, 0..1 = airborne swing transition
  swingPhaseT: number; // 0..1 during airborne swing, 0 during stance
  swingArcLift: number;
  isStepping: boolean;
  grounded: boolean;
  initialized: boolean;
  // Gizmo diagnostic outputs (updated in world space each solve)
  debugHipWorld: THREE.Vector3;
  debugKneeWorld: THREE.Vector3;
  debugFootWorld: THREE.Vector3;
  debugPoleWorld: THREE.Vector3;
  debugTargetWorld: THREE.Vector3;
}

export interface DinoIkState {
  feet: FootIkChannel[];
  gaitPhase: number;
  lastHeading: number;
  pelvisOffsetY: number;
  slopePitch: number;
  slopeRoll: number;
  // Second-order physics CoM & weight-transfer dynamics
  comPosY: number;
  comVelY: number;
  comSwayX: number;
  comRollZ: number;
  comPitchX: number;
  comYawY: number;
  prevVx: number;
  prevVz: number;
  smoothedFwdAccel: number;
  smoothedLatAccel: number;
  smoothedYawRate: number;
  timeSinceLastStep: number;
  lastSteppedSide: 1 | -1;
  wasGrounded: boolean;
  footContacts: FootContactEvent[];
  lookYaw: number;
  lookPitch: number;
  lookActive: boolean;
  lookOriginWorld: THREE.Vector3;
  lookTargetWorld: THREE.Vector3;
  combatReachActive: boolean;
  combatOriginWorld: THREE.Vector3;
  combatTargetWorld: THREE.Vector3;
  martialStance: MartialStanceId;
  martialKickActive: boolean;
  martialKickFootWorld: THREE.Vector3;
  // 4-node world-space FABRIK + Verlet tail chain
  tailNodes: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  tailPrev: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  tailSegLens: [number, number, number];
  tailInitialized: boolean;
  groundedCount: number;
  totalFeet: number;
}

export interface DinoIkSolveInput {
  dt: number;
  heading: number;
  scale: number;
  vx: number;
  vy: number;
  vz: number;
  animSpeedRatio?: number;
  brakingIntensity?: number;
  grounded: boolean;
  submergedRatio: number;
  airborneAnim: boolean;
  tailWhipActive: boolean;
  lookTarget: THREE.Vector3 | null;
  combatTarget: THREE.Vector3 | null;
  combatReachStrength: number; // 0..1 envelope during strike/heavy/flurry/execute
  martialKickProgress?: number; // 0..1 active Wuxia flying kick / claw strike arc
  martialKickSide?: 1 | -1; // +1 right leg kick, -1 left leg kick
  parryDeflectProgress?: number; // 0..1 Tai Chi Ironhide parry brace & redirect
  hitReactStrength?: number; // 0..1 physical impact whiplash
  sampleGroundHeight?: (x: number, z: number) => number;
  sampleGroundNormal?: (x: number, z: number, out: THREE.Vector3) => THREE.Vector3;
  config: PhysicsIkConfig;
}

interface SpeciesGaitProfile {
  strideLengthScale: number;
  stepDurationMin: number;
  stepDurationMax: number;
  stepLiftBase: number;
  comSpringFreq: number;
  comDamping: number;
  impactStrength: number;
  lateralShift: number;
  rollAmp: number;
  yawAmp: number;
  bankAmp: number;
  headStab: number;
  minDutyFactor: number;
}

const SPECIES_GAIT_PROFILES: Record<SpeciesId, SpeciesGaitProfile> = {
  trex: {
    strideLengthScale: 1.0,
    stepDurationMin: 0.23,
    stepDurationMax: 0.42,
    stepLiftBase: 0.96,
    comSpringFreq: 13.5,
    comDamping: 0.72,
    impactStrength: 1.25,
    lateralShift: 0.085,
    rollAmp: 0.055,
    yawAmp: 0.068,
    bankAmp: 0.14,
    headStab: 0.78,
    minDutyFactor: 0.62,
  },
  raptor: {
    strideLengthScale: 1.14,
    stepDurationMin: 0.16,
    stepDurationMax: 0.31,
    stepLiftBase: 1.1,
    comSpringFreq: 17.5,
    comDamping: 0.66,
    impactStrength: 0.85,
    lateralShift: 0.055,
    rollAmp: 0.042,
    yawAmp: 0.054,
    bankAmp: 0.2,
    headStab: 0.88,
    minDutyFactor: 0.48,
  },
  spinosaurus: {
    strideLengthScale: 1.02,
    stepDurationMin: 0.22,
    stepDurationMax: 0.4,
    stepLiftBase: 0.94,
    comSpringFreq: 14.0,
    comDamping: 0.74,
    impactStrength: 1.15,
    lateralShift: 0.075,
    rollAmp: 0.05,
    yawAmp: 0.064,
    bankAmp: 0.14,
    headStab: 0.74,
    minDutyFactor: 0.6,
  },
  triceratops: {
    strideLengthScale: 0.84,
    stepDurationMin: 0.22,
    stepDurationMax: 0.42,
    stepLiftBase: 0.74,
    comSpringFreq: 12.0,
    comDamping: 0.82,
    impactStrength: 1.35,
    lateralShift: 0.045,
    rollAmp: 0.035,
    yawAmp: 0.032,
    bankAmp: 0.1,
    headStab: 0.45,
    minDutyFactor: 0.72,
  },
  pteranodon: {
    strideLengthScale: 0.85,
    stepDurationMin: 0.2,
    stepDurationMax: 0.36,
    stepLiftBase: 0.85,
    comSpringFreq: 15.0,
    comDamping: 0.7,
    impactStrength: 0.8,
    lateralShift: 0.05,
    rollAmp: 0.04,
    yawAmp: 0.045,
    bankAmp: 0.12,
    headStab: 0.78,
    minDutyFactor: 0.6,
  },
  quetzalcoatlus: {
    strideLengthScale: 0.88,
    stepDurationMin: 0.22,
    stepDurationMax: 0.38,
    stepLiftBase: 0.88,
    comSpringFreq: 14.0,
    comDamping: 0.72,
    impactStrength: 0.9,
    lateralShift: 0.055,
    rollAmp: 0.042,
    yawAmp: 0.045,
    bankAmp: 0.12,
    headStab: 0.76,
    minDutyFactor: 0.62,
  },
  mosasaurus: {
    strideLengthScale: 0.8,
    stepDurationMin: 0.25,
    stepDurationMax: 0.44,
    stepLiftBase: 0.6,
    comSpringFreq: 12.0,
    comDamping: 0.8,
    impactStrength: 1.0,
    lateralShift: 0.04,
    rollAmp: 0.03,
    yawAmp: 0.03,
    bankAmp: 0.08,
    headStab: 0.68,
    minDutyFactor: 0.7,
  },
  plesiosaurus: {
    strideLengthScale: 0.8,
    stepDurationMin: 0.25,
    stepDurationMax: 0.44,
    stepLiftBase: 0.6,
    comSpringFreq: 12.0,
    comDamping: 0.8,
    impactStrength: 1.0,
    lateralShift: 0.04,
    rollAmp: 0.03,
    yawAmp: 0.03,
    bankAmp: 0.08,
    headStab: 0.8,
    minDutyFactor: 0.7,
  },
  titanosaurus: {
    strideLengthScale: 1.15,
    stepDurationMin: 0.34,
    stepDurationMax: 0.56,
    stepLiftBase: 0.62,
    comSpringFreq: 11.0,
    comDamping: 0.86,
    impactStrength: 1.45,
    lateralShift: 0.055,
    rollAmp: 0.035,
    yawAmp: 0.025,
    bankAmp: 0.03,
    headStab: 0.75,
    minDutyFactor: 0.76,
  },
  stegosaurus: {
    strideLengthScale: 0.94,
    stepDurationMin: 0.28,
    stepDurationMax: 0.48,
    stepLiftBase: 0.68,
    comSpringFreq: 14.0,
    comDamping: 0.82,
    impactStrength: 1.15,
    lateralShift: 0.065,
    rollAmp: 0.045,
    yawAmp: 0.035,
    bankAmp: 0.04,
    headStab: 0.55,
    minDutyFactor: 0.72,
  },
  ankylosaurus: {
    strideLengthScale: 0.88,
    stepDurationMin: 0.26,
    stepDurationMax: 0.46,
    stepLiftBase: 0.58,
    comSpringFreq: 15.0,
    comDamping: 0.85,
    impactStrength: 1.25,
    lateralShift: 0.07,
    rollAmp: 0.05,
    yawAmp: 0.04,
    bankAmp: 0.03,
    headStab: 0.5,
    minDutyFactor: 0.74,
  },
  parasaurolophus: {
    strideLengthScale: 1.06,
    stepDurationMin: 0.2,
    stepDurationMax: 0.36,
    stepLiftBase: 0.92,
    comSpringFreq: 16.0,
    comDamping: 0.72,
    impactStrength: 0.96,
    lateralShift: 0.058,
    rollAmp: 0.044,
    yawAmp: 0.052,
    bankAmp: 0.16,
    headStab: 0.82,
    minDutyFactor: 0.54,
  },
};

function getSpeciesGaitProfile(rig: DinosaurRig): SpeciesGaitProfile {
  return SPECIES_GAIT_PROFILES[rig.species] ?? SPECIES_GAIT_PROFILES.trex;
}

// ============================================================================
// ZERO-GC MODULE SCRATCH OBJECTS
// ============================================================================

const _normal = new THREE.Vector3();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vD = new THREE.Vector3();
const _localTarget = new THREE.Vector3();
const _invBodyMatrix = new THREE.Matrix4();
const _invParentMatrix = new THREE.Matrix4();
const _invTailMatrix = new THREE.Matrix4();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function makeFootChannel(
  rig: DinosaurRig,
  id: FootIkChannel['id'],
  upper: THREE.Group,
  lower: THREE.Group,
  bendSign: 1 | -1,
  phaseOffset: number,
): FootIkChannel {
  const hipRestY = rig.baseBodyY + upper.position.y;
  const kneeRestY = hipRestY + lower.position.y;
  const restKneeOffY = lower.position.y;
  const restKneeOffZ = lower.position.z;
  const restSoleOffY = -Math.max(0.22, kneeRestY);
  const restSoleOffZ = -lower.position.z;

  const upperLen = Math.max(0.2, Math.hypot(restKneeOffY, restKneeOffZ));
  const lowerLen = Math.max(0.2, Math.hypot(restSoleOffY, restSoleOffZ));
  const phi1Rest = Math.atan2(restKneeOffZ, Math.max(0.05, -restKneeOffY));
  const phi2Rest = Math.atan2(restSoleOffZ, Math.max(0.05, -restSoleOffY));
  const restRel2 = phi2Rest - phi1Rest;
  const restExtRatio = clamp(hipRestY / (upperLen + lowerLen), 0.85, 0.992);

  return {
    id,
    upper,
    lower,
    bendSign,
    phaseOffset,
    restLocalX: upper.position.x + lower.position.x,
    restLocalZ: upper.position.z,
    upperLen,
    lowerLen,
    restKneeOffY,
    restKneeOffZ,
    restSoleOffY,
    restSoleOffZ,
    phi1Rest,
    restRel2,
    restExtRatio,
    plantedWorld: new THREE.Vector3(),
    stepStartWorld: new THREE.Vector3(),
    stepGoalWorld: new THREE.Vector3(),
    currentWorld: new THREE.Vector3(),
    stepProgress: 1,
    activeStepDuration: 0.32,
    stepLength: 0,
    supportWeight: 1,
    swingPhaseT: 0,
    swingArcLift: 0,
    isStepping: false,
    grounded: true,
    initialized: false,
    debugHipWorld: new THREE.Vector3(),
    debugKneeWorld: new THREE.Vector3(),
    debugFootWorld: new THREE.Vector3(),
    debugPoleWorld: new THREE.Vector3(),
    debugTargetWorld: new THREE.Vector3(),
  };
}

export function createDinoIkState(rig: DinosaurRig): DinoIkState {
  const m = rig.ikMetrics;
  const feet: FootIkChannel[] = [
    makeFootChannel(rig, 'legL', rig.legL, rig.legKneeL, m.kneeBendSign, 0),
    makeFootChannel(rig, 'legR', rig.legR, rig.legKneeR, m.kneeBendSign, Math.PI),
  ];

  // Only true land quadrupeds (Triceratops) use 4-leg ground IK; sky pterosaurs fold wings via rigAnimator
  const isLandQuad =
    rig.quadruped &&
    rig.species !== 'pteranodon' &&
    rig.species !== 'quetzalcoatlus' &&
    rig.species !== 'mosasaurus' &&
    rig.species !== 'plesiosaurus';

  if (
    isLandQuad &&
    rig.frontLegL &&
    rig.frontLegR &&
    rig.frontLegKneeL &&
    rig.frontLegKneeR
  ) {
    feet.push(
      makeFootChannel(rig, 'frontLegL', rig.frontLegL, rig.frontLegKneeL, -1, Math.PI * 0.55),
      makeFootChannel(rig, 'frontLegR', rig.frontLegR, rig.frontLegKneeR, -1, Math.PI * 1.55),
    );
  }

  const baseHalf = Math.max(0.35, m.tailBaseLen * 0.5);
  return {
    feet,
    gaitPhase: 0,
    lastHeading: 0,
    pelvisOffsetY: 0,
    slopePitch: 0,
    slopeRoll: 0,
    comPosY: 0,
    comVelY: 0,
    comSwayX: 0,
    comRollZ: 0,
    comPitchX: 0,
    comYawY: 0,
    prevVx: 0,
    prevVz: 0,
    smoothedFwdAccel: 0,
    smoothedLatAccel: 0,
    smoothedYawRate: 0,
    timeSinceLastStep: 0.5,
    lastSteppedSide: 1,
    wasGrounded: true,
    footContacts: [],
    lookYaw: 0,
    lookPitch: 0,
    lookActive: false,
    lookOriginWorld: new THREE.Vector3(),
    lookTargetWorld: new THREE.Vector3(),
    combatReachActive: false,
    combatOriginWorld: new THREE.Vector3(),
    combatTargetWorld: new THREE.Vector3(),
    martialStance: 'neutral',
    martialKickActive: false,
    martialKickFootWorld: new THREE.Vector3(),
    tailNodes: [
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ],
    tailPrev: [
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ],
    tailSegLens: [baseHalf, baseHalf, Math.max(0.4, m.tailTipLen)],
    tailInitialized: false,
    groundedCount: feet.length,
    totalFeet: feet.length,
  };
}

export function resetDinoIkState(state: DinoIkState): void {
  for (let i = 0; i < state.feet.length; i++) {
    const f = state.feet[i];
    f.initialized = false;
    f.isStepping = false;
    f.stepProgress = 1;
    f.supportWeight = 1;
    f.stepLength = 0;
    f.swingPhaseT = 0;
    f.swingArcLift = 0;
  }
  state.tailInitialized = false;
  state.pelvisOffsetY = 0;
  state.slopePitch = 0;
  state.slopeRoll = 0;
  state.comPosY = 0;
  state.comVelY = 0;
  state.comSwayX = 0;
  state.comRollZ = 0;
  state.comPitchX = 0;
  state.comYawY = 0;
  state.prevVx = 0;
  state.prevVz = 0;
  state.smoothedFwdAccel = 0;
  state.smoothedLatAccel = 0;
  state.smoothedYawRate = 0;
  state.timeSinceLastStep = 0.5;
  state.wasGrounded = true;
  state.footContacts.length = 0;
  state.lookYaw = 0;
  state.lookPitch = 0;
  state.lookActive = false;
  state.combatReachActive = false;
}

// ============================================================================
// 2-BONE ANALYTIC SOFT-IK SOLVER (EXACT PARENT-BONE SPACE, ZERO KNEE POP)
// ============================================================================

function solveTwoBoneLegChannel(
  rig: DinosaurRig,
  channel: FootIkChannel,
  footTargetWorld: THREE.Vector3,
  blendWeight: number,
  invBodyMatrix: THREE.Matrix4,
): void {
  const isFrontQuad = channel.id === 'frontLegL' || channel.id === 'frontLegR';
  const L1 = channel.upperLen;
  const L2 = channel.lowerLen;

  // Solve in exact parent bone space (bones.root for hind legs, bones.chest for front legs)
  let hipOriginX = channel.upper.position.x;
  let hipOriginY = channel.upper.position.y;
  let hipOriginZ = channel.upper.position.z;

  if (rig.bones) {
    const parentBone = isFrontQuad ? rig.bones.chest : rig.bones.root;
    const upperBone =
      channel.id === 'legL'
        ? rig.bones.legL
        : channel.id === 'legR'
          ? rig.bones.legR
          : channel.id === 'frontLegL'
            ? rig.bones.frontL
            : rig.bones.frontR;
    _invParentMatrix.copy(parentBone.matrixWorld).invert();
    _localTarget.copy(footTargetWorld).applyMatrix4(_invParentMatrix);
    hipOriginX = upperBone.position.x;
    hipOriginY = upperBone.position.y;
    hipOriginZ = upperBone.position.z;
  } else {
    _localTarget.copy(footTargetWorld).applyMatrix4(invBodyMatrix);
  }

  const dx = _localTarget.x - hipOriginX;
  const dy = _localTarget.y - hipOriginY;
  const dz = _localTarget.z - hipOriginZ;

  // Lateral splay around Z (allows wide kung-fu hip abduction during high aerial kicks)
  const isHighKick = dy > -0.25 * (L1 + L2);
  const downClamped = Math.max(0.18, -dy);
  const rollLimit = isHighKick ? 0.82 : 0.28;
  const targetRollZ = clamp(
    Math.atan2(dx, downClamped) * (isHighKick ? 0.88 : 0.72),
    -rollLimit,
    rollLimit,
  );

  // Use abduction-plane vertical distance so lateral splay doesn't foreshorten leg reach
  const down = -dy;
  const planeDown = down > 0 ? Math.hypot(dx, down) : down;
  const fwd = dz;
  const rawDist = Math.hypot(fwd, planeDown);

  const minDist = Math.abs(L1 - L2) + 0.12;
  const sumLen = L1 + L2;
  const softStart =
    sumLen * (isHighKick ? 0.94 : Math.min(0.975, channel.restExtRatio));
  const softMax =
    sumLen * (isHighKick ? 0.994 : Math.min(0.994, Math.max(0.978, channel.restExtRatio + 0.012)));

  let d: number;
  if (rawDist <= minDist) {
    d = minDist;
  } else if (rawDist <= softStart) {
    d = rawDist;
  } else {
    const headroom = Math.max(0.005, softMax - softStart);
    const excess = rawDist - softStart;
    d = softStart + headroom * (1 - Math.exp(-excess / headroom));
  }

  const phiTarget = isHighKick
    ? Math.atan2(fwd, Math.max(-0.65, planeDown))
    : Math.atan2(fwd, Math.max(0.08, planeDown));

  const cosBeta = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const beta = Math.acos(cosBeta);

  const cosPsi = clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const psi = Math.acos(cosPsi);

  const bendSign = channel.bendSign;
  const phi1 = phiTarget + bendSign * beta;
  const deltaPhi2 = -bendSign * (Math.PI - psi);

  // Three.js rotation.x = -phi (right-hand rule around +X maps (0,-1,0) -> (0,-cos,-sin))
  const hipLimit = isHighKick ? 1.65 : channel.isStepping ? 1.65 : 1.38;
  const solvedHipX = clamp(-(phi1 - channel.phi1Rest), -hipLimit, hipLimit);
  const solvedKneeX = clamp(-(deltaPhi2 - channel.restRel2), -1.52, 1.52);

  // Blend solved IK angles cleanly without post-IK swing corruption
  const w = clamp(blendWeight, 0, 1);
  channel.upper.rotation.x = channel.upper.rotation.x * (1 - w) + solvedHipX * w;
  channel.upper.rotation.z = channel.upper.rotation.z * (1 - w) + targetRollZ * w;
  channel.lower.rotation.x = channel.lower.rotation.x * (1 - w) + solvedKneeX * w;
}

// ============================================================================
// FOOT STEPPING COORDINATION HELPERS
// ============================================================================

function getOppositeFootIdx(feet: FootIkChannel[], idx: number): number {
  if (idx === 0) return 1;
  if (idx === 1) return 0;
  if (idx === 2 && feet.length > 3) return 3;
  if (idx === 3) return 2;
  return -1;
}

function getIpsilateralFootIdx(feet: FootIkChannel[], idx: number): number {
  if (feet.length < 4) return -1;
  if (idx === 0) return 2; // legL <-> frontLegL
  if (idx === 1) return 3; // legR <-> frontLegR
  if (idx === 2) return 0;
  if (idx === 3) return 1;
  return -1;
}

// ============================================================================
// MAIN PHYSICS-BASED PROCEDURAL IK SOLVER POST-PASS
// ============================================================================

export function solveDinosaurIk(
  rig: DinosaurRig,
  state: DinoIkState,
  input: DinoIkSolveInput,
): void {
  const cfg = input.config;
  const dt = clamp(input.dt, 0.001, 0.05);
  const scale = Math.max(0.35, input.scale);
  const sampleH = input.sampleGroundHeight ?? getTerrainHeight;
  const sampleN = input.sampleGroundNormal ?? getTerrainNormal;

  state.footContacts.length = 0;

  if (!cfg.ikEnabled) {
    state.pelvisOffsetY = damp(state.pelvisOffsetY, 0, 10, dt);
    state.comPosY = damp(state.comPosY, 0, 10, dt);
    state.comVelY = 0;
    state.comSwayX = damp(state.comSwayX, 0, 10, dt);
    state.comRollZ = damp(state.comRollZ, 0, 10, dt);
    state.comPitchX = damp(state.comPitchX, 0, 10, dt);
    state.comYawY = damp(state.comYawY, 0, 10, dt);
    state.slopePitch = damp(state.slopePitch, 0, 10, dt);
    state.slopeRoll = damp(state.slopeRoll, 0, 10, dt);
    state.lookActive = false;
    state.combatReachActive = false;
    state.martialKickActive = false;
    state.martialStance = 'neutral';
    state.groundedCount = input.grounded ? state.totalFeet : 0;
    rig.syncSkeletonPose?.();
    return;
  }

  const profile = getSpeciesGaitProfile(rig);
  const rootPos = rig.root.position;
  const sinH = Math.sin(input.heading);
  const cosH = Math.cos(input.heading);
  _forward.set(sinH, 0, cosH);
  _right.set(cosH, 0, -sinH);

  const wuxiaEnabled = cfg.wuxiaCombatEnabled !== false;
  const kickWeightCfg = clamp(cfg.martialKickIkWeight ?? 1.0, 0, 1.5);
  const rawKickProg = wuxiaEnabled ? clamp(input.martialKickProgress ?? 0, 0, 1) : 0;
  const kickEnv = rawKickProg > 0.02 && !rig.quadruped ? Math.sin(rawKickProg * Math.PI) : 0;
  const kickSide: 1 | -1 = input.martialKickSide ?? 1;
  const kickFootId: FootIkChannel['id'] = kickSide > 0 ? 'legR' : 'legL';
  const parryEnv = wuxiaEnabled ? clamp(input.parryDeflectProgress ?? 0, 0, 1) : 0;
  const hitReactEnv = clamp(input.hitReactStrength ?? 0, 0, 1);

  if (parryEnv > 0.15) {
    state.martialStance = 'tai_chi_deflect';
  } else if (input.airborneAnim && (kickEnv > 0.1 || input.combatReachStrength > 0.1)) {
    state.martialStance = 'qinggong_vault';
  } else if (input.tailWhipActive || kickEnv > 0.2) {
    state.martialStance = 'whirlwind_kick';
  } else if (input.combatReachStrength > 0.12) {
    state.martialStance = 'dragon_claw';
  } else {
    state.martialStance = 'neutral';
  }

  // --------------------------------------------------------------------------
  // 1. KINEMATICS, TURN ANGULAR VELOCITY & INERTIAL ACCELERATION
  // --------------------------------------------------------------------------
  const speedHoriz = Math.hypot(input.vx, input.vz);
  let yawDelta = input.heading - state.lastHeading;
  while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
  while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
  state.lastHeading = input.heading;

  const rawYawRate = clamp(yawDelta / dt, -8, 8);
  state.smoothedYawRate = damp(state.smoothedYawRate, rawYawRate, 12, dt);

  const rawAx = clamp((input.vx - state.prevVx) / dt, -28, 28);
  const rawAz = clamp((input.vz - state.prevVz) / dt, -28, 28);
  state.prevVx = input.vx;
  state.prevVz = input.vz;

  const rawFwdAccel = rawAx * _forward.x + rawAz * _forward.z;
  const rawLatAccel = rawAx * _right.x + rawAz * _right.z;
  state.smoothedFwdAccel = damp(state.smoothedFwdAccel, rawFwdAccel, 9, dt);
  state.smoothedLatAccel = damp(state.smoothedLatAccel, rawLatAccel, 9, dt);

  const refSpeed = Math.max(3.5, 7.8 * scale);
  const previewSpeedRatio = input.animSpeedRatio ?? 0;
  const inPlacePreview = speedHoriz <= 0.18 && previewSpeedRatio > 0.14;
  const virtSpeed = inPlacePreview ? previewSpeedRatio * refSpeed : 0;

  const effVx = inPlacePreview ? _forward.x * virtSpeed : input.vx;
  const effVz = inPlacePreview ? _forward.z * virtSpeed : input.vz;
  const effSpeed = Math.hypot(effVx, effVz);
  const turnFootSpeed = Math.abs(state.smoothedYawRate) * 0.55 * scale;
  const activeSpeedRatio = clamp((effSpeed + turnFootSpeed) / refSpeed, 0, 1.45);
  const isMovingOrTurning = effSpeed > 0.14 || Math.abs(state.smoothedYawRate) > 0.18;

  const inDeepWater = input.submergedRatio > 0.35;
  const isAquaticFlipperRig =
    rig.species === 'mosasaurus' || rig.species === 'plesiosaurus';
  const isSkyRig =
    rig.species === 'pteranodon' || rig.species === 'quetzalcoatlus';
  const footActiveWeight = isAquaticFlipperRig
    ? 0
    : isSkyRig && input.airborneAnim
      ? 0
      : cfg.footIkWeight *
        (input.grounded && !input.airborneAnim && !inDeepWater ? 1 : 0.12);

  // Terrain slope alignment
  if (cfg.slopeAlignmentWeight > 0.01 && input.grounded && !inDeepWater) {
    sampleN(rootPos.x, rootPos.z, _normal);
    const fwdDot = _normal.dot(_forward);
    const rightDot = _normal.dot(_right);
    const rawSlopePitch = clamp(Math.asin(clamp(fwdDot, -0.65, 0.65)), -0.44, 0.44);
    const rawSlopeRoll = clamp(-Math.asin(clamp(rightDot, -0.55, 0.55)), -0.34, 0.34);

    state.slopePitch = damp(state.slopePitch, rawSlopePitch * cfg.slopeAlignmentWeight, 11, dt);
    state.slopeRoll = damp(state.slopeRoll, rawSlopeRoll * cfg.slopeAlignmentWeight, 11, dt);
  } else {
    state.slopePitch = damp(state.slopePitch, 0, 8, dt);
    state.slopeRoll = damp(state.slopeRoll, 0, 8, dt);
  }

  // --------------------------------------------------------------------------
  // 2. VELOCITY-COUPLED FOOT-LOCKING & RAIBERT PREDICTIVE STEPPER
  // --------------------------------------------------------------------------
  state.timeSinceLastStep += dt;
  const brakingIntensity = clamp(input.brakingIntensity ?? 0, 0, 1);

  const baseStepDuration = THREE.MathUtils.lerp(
    profile.stepDurationMax,
    profile.stepDurationMin,
    clamp(activeSpeedRatio / 1.25, 0, 1),
  );
  // Couple step duration to actual leg length / world speed so the body never outruns a planted foot
  let minLegTotal = 2.0 * scale;
  for (let i = 0; i < state.feet.length; i++) {
    const lt = (state.feet[i].upperLen + state.feet[i].lowerLen) * scale;
    if (lt < minLegTotal) minLegTotal = lt;
  }
  const safeHalfStride = minLegTotal * 0.44 * profile.strideLengthScale;
  const kinematicStepDuration = isMovingOrTurning
    ? (safeHalfStride * 1.55) / Math.max(0.4, effSpeed + turnFootSpeed)
    : profile.stepDurationMax;
  const stepDuration = clamp(
    Math.min(baseStepDuration, kinematicStepDuration),
    0.13,
    profile.stepDurationMax,
  );
  const stanceWidener =
    (parryEnv > 0.05 ? 1 + parryEnv * 0.36 : 1.0) +
    clamp(Math.abs(state.smoothedYawRate) * 0.06, 0, 0.16);

  // Precompute per-foot rest world projection, per-hip velocity, and ideal Raibert foothold
  let minFootGroundDelta = 0;
  let groundedFeet = 0;
  let steppingCount = 0;
  let kickFootWorldValid = false;
  state.martialKickActive = false;

  // Store per-foot rest coords and ideal errors in stack arrays (max 4 feet -> zero GC)
  const restXs = [0, 0, 0, 0];
  const restYs = [0, 0, 0, 0];
  const restZs = [0, 0, 0, 0];
  const idealXs = [0, 0, 0, 0];
  const idealYs = [0, 0, 0, 0];
  const idealZs = [0, 0, 0, 0];
  const idealErrors = [0, 0, 0, 0];
  const restDists = [0, 0, 0, 0];
  const legTotals = [1, 1, 1, 1];
  const hipVxs = [0, 0, 0, 0];
  const hipVzs = [0, 0, 0, 0];
  const maxStepReaches = [0.5, 0.5, 0.5, 0.5];

  for (let i = 0; i < state.feet.length; i++) {
    const f = state.feet[i];
    const localX = f.restLocalX * scale * stanceWidener;
    const localZ = f.restLocalZ * scale;

    const restX = rootPos.x + _right.x * localX + _forward.x * localZ;
    const restZ = rootPos.z + _right.z * localX + _forward.z * localZ;
    const restY = sampleH(restX, restZ);
    restXs[i] = restX;
    restYs[i] = restY;
    restZs[i] = restZ;

    if (!f.initialized) {
      f.plantedWorld.set(restX, restY, restZ);
      f.stepStartWorld.copy(f.plantedWorld);
      f.stepGoalWorld.copy(f.plantedWorld);
      f.currentWorld.copy(f.plantedWorld);
      f.stepProgress = 1;
      f.activeStepDuration = stepDuration;
      f.stepLength = 0;
      f.supportWeight = 1;
      f.swingPhaseT = 0;
      f.swingArcLift = 0;
      f.isStepping = false;
      f.grounded = true;
      f.initialized = true;
    }

    // Virtual treadmill belt translation during stationary Studio / Menu preview
    if (inPlacePreview && !f.isStepping) {
      f.plantedWorld.x -= _forward.x * virtSpeed * dt;
      f.plantedWorld.z -= _forward.z * virtSpeed * dt;
    }

    // Teleport snap safety
    const dxRest = f.plantedWorld.x - restX;
    const dzRest = f.plantedWorld.z - restZ;
    const distFromRestSq = dxRest * dxRest + dzRest * dzRest;
    if (distFromRestSq > 22 * scale * scale) {
      f.plantedWorld.set(restX, restY, restZ);
      f.stepStartWorld.copy(f.plantedWorld);
      f.stepGoalWorld.copy(f.plantedWorld);
      f.currentWorld.copy(f.plantedWorld);
      f.isStepping = false;
      f.stepProgress = 1;
      f.supportWeight = 1;
      f.swingPhaseT = 0;
      f.swingArcLift = 0;
    }

    // Per-hip world velocity including rotational velocity from heading yaw rate:
    // v_hip = v_root + omega_y x r_hip; r_hip = _right * localX + _forward * localZ
    const hipVx = effVx + state.smoothedYawRate * (localZ * _right.x - localX * _forward.x);
    const hipVz = effVz + state.smoothedYawRate * (localZ * _right.z - localX * _forward.z);
    hipVxs[i] = hipVx;
    hipVzs[i] = hipVz;

    const legTotal = (f.upperLen + f.lowerLen) * scale;
    legTotals[i] = legTotal;
    const maxStepReach = legTotal * 0.44 * profile.strideLengthScale;
    maxStepReaches[i] = maxStepReach;

    // Symmetric stance target: landing goal should be +0.48 * stepDuration ahead of hip AT LANDING,
    // which at step start (t=0) is hipV * (1.48 * stepDuration) ahead of rest_now!
    const stanceHalfDur = stepDuration * 0.48;
    let leadX = hipVx * stanceHalfDur + _forward.x * (brakingIntensity * 0.16 * scale);
    let leadZ = hipVz * stanceHalfDur + _forward.z * (brakingIntensity * 0.16 * scale);
    const leadLen = Math.hypot(leadX, leadZ);
    if (leadLen > maxStepReach && leadLen > 0.0001) {
      const s = maxStepReach / leadLen;
      leadX *= s;
      leadZ *= s;
    }

    // idealX/Z is the landing-compensated foothold when starting a full step from rest_now
    const swingTravel = inPlacePreview ? 0 : stepDuration;
    const idealX = restX + hipVx * swingTravel + leadX;
    const idealZ = restZ + hipVz * swingTravel + leadZ;
    const idealY = sampleH(idealX, idealZ);
    idealXs[i] = idealX;
    idealYs[i] = idealY;
    idealZs[i] = idealZ;

    // Stance trigger error measures how far the planted foot has fallen behind its neutral/trailing threshold
    idealErrors[i] = Math.hypot(f.plantedWorld.x - (restX + leadX), f.plantedWorld.z - (restZ + leadZ));
    restDists[i] = Math.hypot(f.plantedWorld.x - restX, f.plantedWorld.z - restZ);
  }

  // Decide stepping & advance stance/swing per foot
  const canGroundStep =
    input.grounded && !input.airborneAnim && !inDeepWater && footActiveWeight > 0.05;

  for (let i = 0; i < state.feet.length; i++) {
    const f = state.feet[i];
    const isFrontQuad = f.id === 'frontLegL' || f.id === 'frontLegR';
    const isRightSide = f.id === 'legR' || f.id === 'frontLegR';
    const restX = restXs[i];
    const restY = restYs[i];
    const restZ = restZs[i];
    const idealX = idealXs[i];
    const idealY = idealYs[i];
    const idealZ = idealZs[i];
    const legTotal = legTotals[i];

    // Check Wuxia Roundhouse / Flying Dragon Kick override
    const isMartialKickFoot =
      kickEnv > 0.06 && kickWeightCfg > 0.05 && f.id === kickFootId;

    if (isMartialKickFoot) {
      const kickArcAngle = (rawKickProg - 0.5) * Math.PI * 0.85 * kickSide;
      const maxLegReach =
        (f.upperLen + f.lowerLen) * 0.92 * scale;
      let goalX =
        rootPos.x +
        (_forward.x * Math.cos(kickArcAngle) + _right.x * Math.sin(kickArcAngle)) *
          maxLegReach *
          1.05;
      let goalZ =
        rootPos.z +
        (_forward.z * Math.cos(kickArcAngle) + _right.z * Math.sin(kickArcAngle)) *
          maxLegReach *
          1.05;
      let goalY = rootPos.y + (0.85 + kickEnv * 0.65) * scale;

      if (input.combatTarget) {
        const tdx = input.combatTarget.x - rootPos.x;
        const tdz = input.combatTarget.z - rootPos.z;
        const tDist = Math.hypot(tdx, tdz) || 1;
        const reachClamp = Math.min(tDist, maxLegReach * 1.12);
        const sideSweep = Math.cos(rawKickProg * Math.PI) * 0.42 * scale * kickSide;
        goalX = rootPos.x + (tdx / tDist) * reachClamp + _right.x * sideSweep;
        goalZ = rootPos.z + (tdz / tDist) * reachClamp + _right.z * sideSweep;
        goalY = THREE.MathUtils.lerp(
          restY + 0.35 * scale,
          Math.min(rootPos.y + 1.75 * scale, input.combatTarget.y + 0.15 * scale),
          kickEnv,
        );
      }

      const w = Math.min(1, kickEnv * kickWeightCfg);
      f.currentWorld.set(
        THREE.MathUtils.lerp(restX, goalX, w),
        THREE.MathUtils.lerp(restY, goalY, w),
        THREE.MathUtils.lerp(restZ, goalZ, w),
      );
      f.isStepping = true;
      f.supportWeight = 0;
      f.swingPhaseT = rawKickProg;
      f.swingArcLift = f.currentWorld.y - restY;
      f.grounded = false;
      f.debugTargetWorld.copy(f.currentWorld);
      state.martialKickActive = true;
      state.martialKickFootWorld.copy(f.currentWorld);
      kickFootWorldValid = true;
      continue;
    }

    if (!f.isStepping && canGroundStep && kickEnv < 0.25) {
      const oppIdx = getOppositeFootIdx(state.feet, i);
      const oppFoot = oppIdx >= 0 ? state.feet[oppIdx] : undefined;
      const ipsiIdx = getIpsilateralFootIdx(state.feet, i);
      const ipsiFoot = ipsiIdx >= 0 ? state.feet[ipsiIdx] : undefined;

      const oppClear =
        !oppFoot ||
        !oppFoot.isStepping ||
        (activeSpeedRatio >= 0.85 && oppFoot.stepProgress >= profile.minDutyFactor);

      const ipsiClear =
        !ipsiFoot ||
        !ipsiFoot.isStepping ||
        (activeSpeedRatio >= 0.9 && ipsiFoot.stepProgress >= 0.72);

      const doubleSupportCooldownOk =
        activeSpeedRatio >= 0.85 || state.timeSinceLastStep >= stepDuration * 0.12;

      // Dynamic trigger radius: tight when settling to idle, wide at full sprint
      const triggerDist = isMovingOrTurning
        ? clamp(
            legTotal * (0.24 + activeSpeedRatio * 0.16) * profile.strideLengthScale,
            0.22 * scale,
            legTotal * 0.54,
          )
        : 0.15 * scale;

      const emergencyStretch = restDists[i] > legTotal * 0.72;
      const wantsStep =
        emergencyStretch ||
        (isMovingOrTurning ? idealErrors[i] > triggerDist : restDists[i] > triggerDist);

      // Standstill tie-breaker: when both legs trigger on the same frame, pick the one with larger error
      // (or alternate relative to lastSteppedSide, favoring hind legs slightly on quadrupeds)
      let hasPriority = true;
      if (wantsStep && !emergencyStretch && oppFoot && !oppFoot.isStepping) {
        const oppErr = isMovingOrTurning ? idealErrors[oppIdx] : restDists[oppIdx];
        const myErr = isMovingOrTurning ? idealErrors[i] : restDists[i];
        if (oppErr > myErr + 0.04 * scale) {
          hasPriority = false;
        } else if (Math.abs(oppErr - myErr) <= 0.04 * scale) {
          const mySide: 1 | -1 = isRightSide ? 1 : -1;
          if (mySide === state.lastSteppedSide) {
            hasPriority = false;
          }
        }
      }

      if (
        wantsStep &&
        hasPriority &&
        (emergencyStretch || (oppClear && ipsiClear && doubleSupportCooldownOk))
      ) {
        const isFirstHalfStep =
          oppFoot && !oppFoot.isStepping && restDists[oppIdx] < 0.16 * scale;
        f.isStepping = true;
        f.stepProgress = 0;
        f.activeStepDuration = isFirstHalfStep ? Math.max(0.11, stepDuration * 0.76) : stepDuration;
        f.stepStartWorld.copy(f.currentWorld);
        f.stepGoalWorld.set(idealX, idealY, idealZ);
        f.stepLength = Math.hypot(idealX - f.stepStartWorld.x, idealZ - f.stepStartWorld.z);
        state.timeSinceLastStep = 0;
        state.lastSteppedSide = isRightSide ? 1 : -1;
      }
    }

    if (f.isStepping) {
      steppingCount++;
      const dur = Math.max(0.11, f.activeStepDuration);
      f.stepProgress = Math.min(1, f.stepProgress + dt / dur);
      const t = f.stepProgress;

      // Update landing-time Raibert goal smoothly during the first 70% of swing so turning/braking curves naturally
      if (t < 0.7 && canGroundStep) {
        const remTime = inPlacePreview ? 0 : (1 - t) * dur;
        const stanceHalfDur = dur * 0.48;
        let lX = hipVxs[i] * stanceHalfDur + _forward.x * (brakingIntensity * 0.16 * scale);
        let lZ = hipVzs[i] * stanceHalfDur + _forward.z * (brakingIntensity * 0.16 * scale);
        const lLen = Math.hypot(lX, lZ);
        if (lLen > maxStepReaches[i] && lLen > 0.0001) {
          const s = maxStepReaches[i] / lLen;
          lX *= s;
          lZ *= s;
        }
        const liveGoalX = restX + hipVxs[i] * remTime + lX;
        const liveGoalZ = restZ + hipVzs[i] * remTime + lZ;
        const goalBlend = 1 - Math.exp(-16 * dt);
        f.stepGoalWorld.x += (liveGoalX - f.stepGoalWorld.x) * goalBlend;
        f.stepGoalWorld.z += (liveGoalZ - f.stepGoalWorld.z) * goalBlend;
        f.stepGoalWorld.y = sampleH(f.stepGoalWorld.x, f.stepGoalWorld.z);
        f.stepLength = Math.hypot(
          f.stepGoalWorld.x - f.stepStartWorld.x,
          f.stepGoalWorld.z - f.stepStartWorld.z,
        );
      }

      // Smooth front-loaded horizontal ease
      const horizT = t * t * (3 - 2 * t);
      const cx =
        f.stepStartWorld.x + (f.stepGoalWorld.x - f.stepStartWorld.x) * horizT;
      const cz =
        f.stepStartWorld.z + (f.stepGoalWorld.z - f.stepStartWorld.z) * horizT;
      const groundUnder = sampleH(cx, cz);

      // Asymmetric ballistic swing arc: peaks early (~40%) to clear obstacles, descends firmly to heel-strike
      const stepLenRatio = clamp(f.stepLength / Math.max(0.25, legTotal * 0.62), 0.32, 1.25);
      const liftScale =
        cfg.stepHeight *
        profile.stepLiftBase *
        scale *
        stepLenRatio;
      const arcLift = Math.sin(Math.pow(t, 0.78) * Math.PI) * liftScale;
      const baseY = Math.max(
        THREE.MathUtils.lerp(f.stepStartWorld.y, f.stepGoalWorld.y, horizT),
        groundUnder,
      );

      f.currentWorld.set(cx, baseY + arcLift, cz);
      f.swingPhaseT = t;
      f.swingArcLift = arcLift;
      f.supportWeight = t < 0.15 ? 1 - t / 0.15 : t > 0.85 ? (t - 0.85) / 0.15 : 0;
      f.grounded = t >= 0.92 && canGroundStep;

      if (t >= 1) {
        f.isStepping = false;
        f.stepProgress = 1;
        f.supportWeight = 1;
        f.swingPhaseT = 0;
        f.swingArcLift = 0;
        f.plantedWorld.set(cx, groundUnder, cz);
        f.currentWorld.copy(f.plantedWorld);
        f.grounded = canGroundStep;

        if (canGroundStep) {
          const impactIntensity = clamp(
            f.stepLength / Math.max(0.14, f.activeStepDuration),
            0.5,
            14,
          );
          state.footContacts.push({
            footId: f.id,
            x: cx,
            y: groundUnder,
            z: cz,
            impactIntensity,
            isHind: !isFrontQuad,
          });

          // Inject physical heel-strike impulse into pelvis vertical spring & soft-body belly
          const heelImpulse =
            clamp(0.42 + impactIntensity * 0.11, 0.35, 1.85) *
            profile.impactStrength *
            (isFrontQuad ? 0.62 : 1.0);
          state.comVelY -= heelImpulse;

          if (rig.softBodyState) {
            rig.softBodyState.bellyVel -=
              clamp(impactIntensity * 0.35, 0.4, 3.2) * profile.impactStrength;
          }
        }
      }
    } else {
      // Stance phase: foot stays LOCKED in world XZ (only tracks terrain height under planted sole)
      // Emergency leash only if extreme over-stretch occurs while all other feet are mid-air
      const maxTether = legTotal * 0.84;
      const offX = f.plantedWorld.x - restX;
      const offZ = f.plantedWorld.z - restZ;
      const offDist = Math.hypot(offX, offZ);
      if (offDist > maxTether && offDist > 0.0001) {
        const pull = maxTether / offDist;
        f.plantedWorld.x = restX + offX * pull;
        f.plantedWorld.z = restZ + offZ * pull;
      }

      f.plantedWorld.y = sampleH(f.plantedWorld.x, f.plantedWorld.z);
      f.currentWorld.copy(f.plantedWorld);
      f.supportWeight = 1;
      f.swingPhaseT = 0;
      f.swingArcLift = 0;
      f.grounded = canGroundStep;
    }

    if (f.grounded) groundedFeet++;
    const footDelta = f.currentWorld.y - rootPos.y;
    if (footDelta < minFootGroundDelta) {
      minFootGroundDelta = footDelta;
    }
    f.debugTargetWorld.copy(f.currentWorld);
  }
  state.groundedCount = groundedFeet;

  // --------------------------------------------------------------------------
  // 3. SECOND-ORDER SPRING-DAMPER PELVIS / CoM & WEIGHT-TRANSFER DYNAMICS
  // --------------------------------------------------------------------------
  if (!state.wasGrounded && input.grounded && !inDeepWater) {
    // Airborne landing squash impulse proportional to downward landing velocity
    const landImpulse = clamp(-input.vy * 0.24, 0.45, 3.2) * profile.impactStrength;
    state.comVelY -= landImpulse;
  }
  state.wasGrounded = input.grounded;

  // Compute geometric vault / stride-spread & stance balance directly from actual foot positions
  let leftSupportSum = 0;
  let rightSupportSum = 0;
  let leftFootLocalZSum = 0;
  let rightFootLocalZSum = 0;
  let leftCount = 0;
  let rightCount = 0;
  let maxLegExtensionSpread = 0;
  let midStanceCentricity = 0;
  let stanceSamples = 0;

  for (let i = 0; i < state.feet.length; i++) {
    const f = state.feet[i];
    if (state.martialKickActive && f.id === kickFootId) continue;

    const dxRoot = f.currentWorld.x - rootPos.x;
    const dzRoot = f.currentWorld.z - rootPos.z;
    const footLocalZ = dxRoot * _forward.x + dzRoot * _forward.z;
    const footRelRestZ = footLocalZ - f.restLocalZ * scale;

    const dxRest = f.currentWorld.x - restXs[i];
    const dzRest = f.currentWorld.z - restZs[i];
    const spreadNorm = Math.hypot(dxRest, dzRest) / Math.max(0.4, legTotals[i]);
    if (spreadNorm > maxLegExtensionSpread) {
      maxLegExtensionSpread = spreadNorm;
    }

    if (f.supportWeight > 0.05) {
      stanceSamples++;
      const centricity = clamp(1 - Math.abs(footRelRestZ) / Math.max(0.2, 0.38 * scale), 0, 1);
      midStanceCentricity += centricity * f.supportWeight;
    }

    const isRight = f.id === 'legR' || f.id === 'frontLegR';
    if (isRight) {
      rightSupportSum += f.supportWeight;
      rightFootLocalZSum += footRelRestZ;
      rightCount++;
    } else {
      leftSupportSum += f.supportWeight;
      leftFootLocalZSum += footRelRestZ;
      leftCount++;
    }
  }

  const slopeDrop = clamp((minFootGroundDelta * 0.78) / scale, -0.44, 0.06);
  const avgCentricity = stanceSamples > 0 ? midStanceCentricity / stanceSamples : 0;
  const vaultLift =
    isMovingOrTurning && !inDeepWater
      ? avgCentricity * clamp(activeSpeedRatio * 0.055, 0, 0.075)
      : 0;
  const strideSpreadCrouch = -clamp(maxLegExtensionSpread * 0.2, 0, 0.15);
  const speedCrouch = -clamp(activeSpeedRatio * 0.052, 0, 0.08);
  const brakingCrouch = -brakingIntensity * 0.095;
  const martialHorseStanceCrouch =
    -(parryEnv * 0.22 + input.combatReachStrength * 0.11 + hitReactEnv * 0.12);

  const targetComY =
    footActiveWeight > 0.25 || parryEnv > 0.1
      ? clamp(
          slopeDrop +
            vaultLift +
            strideSpreadCrouch +
            speedCrouch +
            brakingCrouch +
            martialHorseStanceCrouch,
          -0.56,
          0.12,
        )
      : 0;

  // Damped harmonic oscillator: a = omega^2 * (target - pos) - 2 * zeta * omega * vel
  const omega = profile.comSpringFreq;
  const springAccel =
    omega * omega * (targetComY - state.comPosY) -
    2 * profile.comDamping * omega * state.comVelY;
  state.comVelY = clamp(state.comVelY + springAccel * dt, -5.5, 5.5);
  state.comPosY = clamp(state.comPosY + state.comVelY * dt, -0.58, 0.22);
  state.pelvisOffsetY = state.comPosY;

  // Lateral CoM weight shift toward planted support side (+X in rig space is Left leg)
  const supportBalance =
    (leftSupportSum / Math.max(1, leftCount)) -
    (rightSupportSum / Math.max(1, rightCount));
  const targetSwayX =
    supportBalance * profile.lateralShift * scale * (0.45 + 0.55 * clamp(activeSpeedRatio, 0, 1));

  // Trendelenburg hip roll + centripetal turn banking
  const centripetalBank = clamp(state.smoothedYawRate * activeSpeedRatio * profile.bankAmp * 0.45, -0.18, 0.18);
  const latAccelBank = clamp(-state.smoothedLatAccel * 0.012, -0.14, 0.14);
  const targetRollZ =
    -supportBalance * profile.rollAmp * (0.35 + 0.65 * clamp(activeSpeedRatio, 0, 1)) +
    centripetalBank +
    latAccelBank;

  // Pelvic scissor yaw from actual left vs right foot anterior-posterior separation
  const avgLeftZ = leftCount > 0 ? leftFootLocalZSum / leftCount : 0;
  const avgRightZ = rightCount > 0 ? rightFootLocalZSum / rightCount : 0;
  const scissorZ = (avgLeftZ - avgRightZ) / scale;
  const targetYawY = clamp(scissorZ * profile.yawAmp * 1.45, -0.16, 0.16);

  // Inertial pitch from forward acceleration/braking + subtle dynamic sprint lean
  const accelPitch = clamp(state.smoothedFwdAccel * 0.012, -0.15, 0.15);
  const sprintLean = clamp(activeSpeedRatio * (rig.species === 'raptor' ? 0.12 : 0.08), 0, 0.16);
  const targetPitchX = sprintLean + accelPitch - brakingIntensity * 0.08;

  state.comSwayX = damp(state.comSwayX, targetSwayX, 13, dt);
  state.comRollZ = damp(state.comRollZ, targetRollZ, 12, dt);
  state.comYawY = damp(state.comYawY, targetYawY, 14, dt);
  state.comPitchX = damp(state.comPitchX, targetPitchX, 10, dt);

  // Apply slope orientation, CoM physics & Wuxia counter-lean to bodyPivot
  const martialCounterPitch =
    -kickEnv * 0.28 * kickWeightCfg - parryEnv * 0.14 - hitReactEnv * 0.24;
  const martialCounterRoll =
    -kickSide * kickEnv * 0.22 * kickWeightCfg + parryEnv * 0.12;
  const martialCounterYaw =
    -kickSide * kickEnv * 0.36 * kickWeightCfg + parryEnv * 0.28;

  rig.bodyPivot.position.x += state.comSwayX * footActiveWeight;
  rig.bodyPivot.position.y += state.comPosY;
  rig.bodyPivot.rotation.x +=
    state.slopePitch + state.comPitchX * footActiveWeight + martialCounterPitch;
  rig.bodyPivot.rotation.z +=
    state.slopeRoll + state.comRollZ * footActiveWeight + martialCounterRoll;
  rig.bodyPivot.rotation.y += state.comYawY * footActiveWeight + martialCounterYaw;

  // Avian/Theropod horizon head stabilization against IK pelvis roll/yaw/pitch
  const combatHeadBusy = clamp(
    input.combatReachStrength * 1.2 + parryEnv + hitReactEnv + (kickEnv > 0.1 ? 0.6 : 0),
    0,
    1,
  );
  const ikHeadStab = profile.headStab * footActiveWeight * (1 - combatHeadBusy);
  if (ikHeadStab > 0.01) {
    rig.headPivot.rotation.x -= (state.comPitchX + state.slopePitch * 0.45) * 0.58 * ikHeadStab;
    rig.headPivot.rotation.y -= state.comYawY * 0.72 * ikHeadStab;
    rig.headPivot.rotation.z -= (state.comRollZ + state.slopeRoll * 0.45) * 0.68 * ikHeadStab;
  }

  // --------------------------------------------------------------------------
  // 4. HEAD & NECK TARGET LOOK-AT + COMBAT REACH IK (BEFORE LEG IK SO LEGS ANCHOR!)
  // --------------------------------------------------------------------------
  rig.root.updateMatrixWorld(true);
  _invBodyMatrix.copy(rig.bodyPivot.matrixWorld).invert();
  rig.headPivot.getWorldPosition(state.lookOriginWorld);

  if (cfg.lookAtEnabled && cfg.lookAtWeight > 0.01 && input.lookTarget) {
    _localTarget.copy(input.lookTarget).applyMatrix4(_invBodyMatrix);
    const dx = _localTarget.x - rig.headPivot.position.x;
    const dy = _localTarget.y - rig.headPivot.position.y;
    const dz = _localTarget.z - rig.headPivot.position.z;
    const horiz = Math.hypot(dx, dz);

    if (horiz > 0.25 && dz > -horiz * 0.45) {
      const desiredYaw = clamp(Math.atan2(dx, Math.max(0.25, dz)), -0.88, 0.88);
      const desiredPitch = clamp(-Math.atan2(dy, Math.max(0.5, horiz)), -0.46, 0.56);
      state.lookYaw = damp(state.lookYaw, desiredYaw, 9.5, dt);
      state.lookPitch = damp(state.lookPitch, desiredPitch, 9.5, dt);
      state.lookActive = true;
      state.lookTargetWorld.copy(input.lookTarget);
    } else {
      state.lookYaw = damp(state.lookYaw, 0, 7, dt);
      state.lookPitch = damp(state.lookPitch, 0, 7, dt);
      state.lookActive = false;
    }
  } else {
    state.lookYaw = damp(state.lookYaw, 0, 7, dt);
    state.lookPitch = damp(state.lookPitch, 0, 7, dt);
    state.lookActive = false;
  }

  if (Math.abs(state.lookYaw) > 0.001 || Math.abs(state.lookPitch) > 0.001) {
    rig.headPivot.rotation.y += state.lookYaw * cfg.lookAtWeight;
    rig.headPivot.rotation.x += state.lookPitch * cfg.lookAtWeight;
    rig.bodyPivot.rotation.y += state.lookYaw * 0.14 * cfg.lookAtWeight;
  }

  // Combat Strike, Dragon-Claw & Tai Chi Parry Fore-Limb IK
  const reachW = clamp(input.combatReachStrength * cfg.combatIkWeight, 0, 1);
  if (reachW > 0.02 && input.combatTarget) {
    _localTarget.copy(input.combatTarget).applyMatrix4(_invBodyMatrix);
    const dx = _localTarget.x - rig.headPivot.position.x;
    const dy = _localTarget.y - rig.headPivot.position.y;
    const dz = _localTarget.z - rig.headPivot.position.z;
    const horiz = Math.max(0.35, Math.hypot(dx, dz));
    const strikeYaw = clamp(Math.atan2(dx, Math.max(0.2, dz)), -0.95, 0.95);
    const strikePitch = clamp(-Math.atan2(dy, horiz), -0.62, 0.68);
    const reachLunge = clamp((horiz - 1.4) * 0.19, 0, 0.48);

    rig.headPivot.rotation.y += strikeYaw * 0.62 * reachW;
    rig.headPivot.rotation.x += strikePitch * 0.68 * reachW;
    rig.bodyPivot.position.z += reachLunge * reachW;

    if (rig.armL && rig.armR) {
      const armAim = clamp(strikePitch * 0.85 - 0.52, -1.35, 0.55) * reachW;
      rig.armL.rotation.x += armAim;
      rig.armR.rotation.x += armAim;
      rig.armL.rotation.y = clamp((strikeYaw * 0.55 + 0.18) * reachW, -0.65, 0.65);
      rig.armR.rotation.y = clamp((strikeYaw * 0.55 - 0.18) * reachW, -0.65, 0.65);
    }

    state.combatReachActive = true;
    state.combatOriginWorld.copy(
      kickFootWorldValid ? state.martialKickFootWorld : state.lookOriginWorld,
    );
    state.combatTargetWorld.copy(input.combatTarget);
  } else if (parryEnv > 0.05 && rig.armL && rig.armR) {
    rig.armL.rotation.x = damp(rig.armL.rotation.x, -1.05 * parryEnv, 14, dt);
    rig.armR.rotation.x = damp(rig.armR.rotation.x, -0.82 * parryEnv, 14, dt);
    rig.armL.rotation.y = damp(rig.armL.rotation.y, 0.42 * parryEnv, 14, dt);
    rig.armR.rotation.y = damp(rig.armR.rotation.y, -0.42 * parryEnv, 14, dt);
    state.combatReachActive = false;
  } else {
    state.combatReachActive = false;
    if (rig.armL && rig.armR) {
      rig.armL.rotation.y = damp(rig.armL.rotation.y, 0, 10, dt);
      rig.armR.rotation.y = damp(rig.armR.rotation.y, 0, 10, dt);
    }
  }

  // --------------------------------------------------------------------------
  // 5. SYNC SKELETON & SOLVE 2-BONE LEGS IN EXACT PARENT-BONE SPACE
  // --------------------------------------------------------------------------
  rig.syncSkeletonPose?.();
  rig.root.updateMatrixWorld(true);
  _invBodyMatrix.copy(rig.bodyPivot.matrixWorld).invert();

  for (let i = 0; i < state.feet.length; i++) {
    const f = state.feet[i];
    const isKickingLeg = state.martialKickActive && f.id === kickFootId;
    const legBlend = isKickingLeg
      ? Math.min(1, cfg.footIkWeight * Math.max(0.85, kickWeightCfg))
      : footActiveWeight;
    if (legBlend > 0.02) {
      solveTwoBoneLegChannel(rig, f, f.currentWorld, legBlend, _invBodyMatrix);
    }
  }

  // Sync leg rotations to skeleton bones before tail solve & gizmos
  rig.syncSkeletonPose?.();
  rig.root.updateMatrixWorld(true);

  // --------------------------------------------------------------------------
  // 6. MULTI-LINK FABRIK + VERLET TAIL & DRAGON-TAIL WHIP IK
  // --------------------------------------------------------------------------
  if (cfg.tailIkEnabled) {
    if (rig.bones) {
      rig.bones.tailBase.getWorldPosition(_vA);
    } else {
      rig.tailPivot.getWorldPosition(_vA);
    }

    const seg0 = state.tailSegLens[0] * scale;
    const seg1 = state.tailSegLens[1] * scale;
    const seg2 = state.tailSegLens[2] * scale;
    const totalTailLen = seg0 + seg1 + seg2;

    if (!state.tailInitialized) {
      state.tailNodes[0].copy(_vA);
      state.tailNodes[1].copy(_vA).addScaledVector(_forward, -seg0);
      state.tailNodes[2].copy(_vA).addScaledVector(_forward, -(seg0 + seg1));
      state.tailNodes[3].copy(_vA).addScaledVector(_forward, -totalTailLen);
      for (let i = 0; i < 4; i++) {
        state.tailPrev[i].copy(state.tailNodes[i]);
      }
      state.tailInitialized = true;
    }

    const animTailYaw = rig.tailPivot.rotation.y;
    const animTailPitch = rig.tailPivot.rotation.x;
    const animTipYaw = rig.tailTipPivot.rotation.y;
    const animTipPitch = rig.tailTipPivot.rotation.x;
    const whipBlend = input.tailWhipActive ? 0.82 : 0.76;

    const dampingFactor = clamp(1 - cfg.tailDamping * 0.06, 0.72, 0.96);
    const stiffness = cfg.tailStiffness * (input.tailWhipActive ? 3.2 : 1.15);
    const gravY = inDeepWater ? 0.45 : -2.8;

    state.tailNodes[0].copy(_vA);
    state.tailPrev[0].copy(_vA);

    const cumLens = [0, seg0, seg0 + seg1, totalTailLen];
    for (let i = 1; i < 4; i++) {
      const cur = state.tailNodes[i];
      const prev = state.tailPrev[i];

      const velX = (cur.x - prev.x) * dampingFactor;
      const velY = (cur.y - prev.y) * dampingFactor;
      const velZ = (cur.z - prev.z) * dampingFactor;
      prev.copy(cur);

      const tipWeight = i === 3 ? 0.42 : i === 2 ? 0.16 : 0;
      let swayAng =
        input.heading +
        animTailYaw * (0.55 + i * 0.16) +
        animTipYaw * tipWeight -
        state.comYawY * (0.85 + i * 0.25) * footActiveWeight;
      if (kickEnv > 0.08) {
        swayAng += kickSide * kickEnv * (0.65 + i * 0.22);
      }
      const pitchAng =
        animTailPitch * (0.65 + i * 0.12) + animTipPitch * tipWeight;
      let restDirX = -Math.sin(swayAng);
      let restDirZ = -Math.cos(swayAng);
      let restX = _vA.x + restDirX * cumLens[i];
      let restY =
        _vA.y +
        Math.sin(pitchAng) * cumLens[i] -
        0.028 * i * scale +
        kickEnv * 0.16 * i * scale;
      let restZ = _vA.z + restDirZ * cumLens[i];

      if (wuxiaEnabled && input.tailWhipActive && input.combatTarget && i >= 2) {
        const tdx = input.combatTarget.x - _vA.x;
        const tdz = input.combatTarget.z - _vA.z;
        const tDist = Math.hypot(tdx, tdz) || 1;
        restDirX = tdx / tDist;
        restDirZ = tdz / tDist;
        restX = _vA.x + restDirX * cumLens[i];
        restZ = _vA.z + restDirZ * cumLens[i];
        restY = THREE.MathUtils.lerp(_vA.y, input.combatTarget.y, i / 3);
      }

      const pull = clamp(stiffness * dt * dt * (1.3 - i * 0.18), 0.04, 0.52);
      cur.x += velX + (restX - cur.x) * pull;
      cur.y += velY + (restY - cur.y) * pull + gravY * dt * dt * (i * 0.35);
      cur.z += velZ + (restZ - cur.z) * pull;

      const minH = sampleH(cur.x, cur.z) + 0.28 * scale;
      if (cur.y < minH) cur.y = minH;
      if (cur.y < WATER_LEVEL - 0.1) {
        cur.y += (WATER_LEVEL - 0.1 - cur.y) * 0.18;
      }
    }

    // 3 FABRIK iterations
    const segs = [seg0, seg1, seg2];
    for (let iter = 0; iter < 3; iter++) {
      state.tailNodes[0].copy(_vA);
      for (let i = 0; i < 3; i++) {
        _vB.subVectors(state.tailNodes[i + 1], state.tailNodes[i]);
        const len = _vB.length();
        if (len > 0.0001) {
          _vB.multiplyScalar(segs[i] / len);
          state.tailNodes[i + 1].copy(state.tailNodes[i]).add(_vB);
        } else {
          state.tailNodes[i + 1]
            .copy(state.tailNodes[i])
            .addScaledVector(_forward, -segs[i]);
        }
        const gy = sampleH(state.tailNodes[i + 1].x, state.tailNodes[i + 1].z) + 0.26 * scale;
        if (state.tailNodes[i + 1].y < gy) state.tailNodes[i + 1].y = gy;
      }
    }

    _invBodyMatrix.copy(rig.bodyPivot.matrixWorld).invert();
    _vB.copy(state.tailNodes[0]).applyMatrix4(_invBodyMatrix);
    _vC.copy(state.tailNodes[2]).applyMatrix4(_invBodyMatrix);
    _vD.subVectors(_vC, _vB);

    const horizBase = Math.max(0.15, Math.hypot(_vD.x, -_vD.z));
    const solvedTailYaw = clamp(Math.atan2(-_vD.x, Math.max(0.15, -_vD.z)), -1.15, 1.15);
    const solvedTailPitch = clamp(Math.atan2(_vD.y, horizBase), -0.58, 0.65);

    rig.tailPivot.rotation.y =
      rig.tailPivot.rotation.y * (1 - whipBlend) + solvedTailYaw * whipBlend;
    rig.tailPivot.rotation.x =
      rig.tailPivot.rotation.x * (1 - whipBlend) + solvedTailPitch * whipBlend;

    rig.tailPivot.updateMatrixWorld(true);
    _invTailMatrix.copy(rig.tailPivot.matrixWorld).invert();
    _vB.copy(state.tailNodes[2]).applyMatrix4(_invTailMatrix);
    _vC.copy(state.tailNodes[3]).applyMatrix4(_invTailMatrix);
    _vD.subVectors(_vC, _vB);

    const horizTip = Math.max(0.15, Math.hypot(_vD.x, -_vD.z));
    const solvedTipYaw = clamp(Math.atan2(-_vD.x, Math.max(0.15, -_vD.z)), -1.25, 1.25);
    const solvedTipPitch = clamp(Math.atan2(_vD.y, horizTip), -0.68, 0.68);

    rig.tailTipPivot.rotation.y =
      rig.tailTipPivot.rotation.y * (1 - whipBlend) + solvedTipYaw * whipBlend;
    rig.tailTipPivot.rotation.x =
      rig.tailTipPivot.rotation.x * (1 - whipBlend) + solvedTipPitch * whipBlend;
  } else {
    state.tailInitialized = false;
  }

  // Final skeleton sync so THREE.SkinnedMesh renders 100% of solved IK (legs, pelvis, head, tail)
  rig.syncSkeletonPose?.();
  rig.root.updateMatrixWorld(true);

  // Cache exact world joint diagnostics from the synced skeleton bones for gizmos
  for (let i = 0; i < state.feet.length; i++) {
    const f = state.feet[i];
    if (rig.bones) {
      const upperBone =
        f.id === 'legL'
          ? rig.bones.legL
          : f.id === 'legR'
            ? rig.bones.legR
            : f.id === 'frontLegL'
              ? rig.bones.frontL
              : rig.bones.frontR;
      const lowerBone =
        f.id === 'legL'
          ? rig.bones.legKneeL
          : f.id === 'legR'
            ? rig.bones.legKneeR
            : f.id === 'frontLegL'
              ? rig.bones.frontKneeL
              : rig.bones.frontKneeR;
      upperBone.getWorldPosition(f.debugHipWorld);
      lowerBone.getWorldPosition(f.debugKneeWorld);
      f.debugFootWorld
        .set(0, f.restSoleOffY, f.restSoleOffZ)
        .applyMatrix4(lowerBone.matrixWorld);
      f.debugPoleWorld
        .set(0, 0, f.bendSign * 0.65)
        .applyMatrix4(lowerBone.matrixWorld);
    } else {
      f.upper.getWorldPosition(f.debugHipWorld);
      f.lower.getWorldPosition(f.debugKneeWorld);
      f.debugFootWorld
        .set(0, f.restSoleOffY, f.restSoleOffZ)
        .applyMatrix4(f.lower.matrixWorld);
      f.debugPoleWorld
        .set(0, 0, f.bendSign * 0.65)
        .applyMatrix4(f.lower.matrixWorld);
    }
  }
  void steppingCount;
}
